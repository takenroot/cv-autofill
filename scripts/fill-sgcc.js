// SGCC 国家电网招聘平台简历一键填充脚本
// 通过 CDP 连接已登录的专用浏览器，将 CV JSON 填入 resumeWrite.html
// 架构：Node 端只负责连接/注入；页面端 fillEngine 负责字段定位与写入。
// 字段定位依赖 schema/labels.json 中的 sgcc 别名，平台特定覆盖写在 SGCC_OVERRIDES 中。
// 安全红线：不自动点击保存/提交，不自动上传文件，最后一步留给用户人工确认。

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const CDP_HOST = process.env.CDP_HOST || 'localhost';
const CDP_PORT = process.env.CDP_PORT || '9222';

// 通用值写入器（页面端也会通过 fillEngine 序列化注入）
const valueSetter = require('./lib/value-setter.js');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function fetchJsonList() {
  return new Promise((resolve, reject) => {
    http.get(`http://${CDP_HOST}:${CDP_PORT}/json/list`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('解析 /json/list 失败: ' + e.message));
        }
      });
    }).on('error', reject);
  });
}

function findResumePage(list) {
  return list.find(
    (p) => p.type === 'page' && p.url && p.url.includes('/sgcchr/static/resumeWrite.html')
  );
}

function connectCDP(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let id = 0;

    ws.onopen = () => {
      resolve({
        evaluate: (expression) =>
          new Promise((res, rej) => {
            const mid = ++id;
            pending.set(mid, { resolve: res, reject: rej });
            ws.send(
              JSON.stringify({
                id: mid,
                method: 'Runtime.evaluate',
                params: { expression, returnByValue: true, awaitPromise: true },
              })
            );
          }),
        close: () => ws.close(),
      });
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      }
    };

    ws.onerror = (err) => reject(err);
    ws.onclose = () => {
      pending.forEach(({ reject: rej }) => rej(new Error('CDP WebSocket 提前关闭')));
    };
  });
}

function loadCv(cvPath) {
  const p = path.isAbsolute(cvPath) ? cvPath : path.join(ROOT, cvPath);
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  const profile = raw.profile || {};
  const sections = raw.sections || [];
  const getSection = (type) => sections.find((s) => s.type === type)?.items || [];
  return {
    profile,
    sections: {
      education: getSection('education'),
      family: getSection('family'),
      language: getSection('language'),
      computer: getSection('computer'),
      certificate: getSection('certificate'),
      socialPractice: getSection('socialPractice'),
      paper: getSection('paper'),
      research: getSection('research'),
      award: getSection('award'),
    },
  };
}

function loadSgccLabels() {
  const labels = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/labels.json'), 'utf8'));
  const sgcc = {};
  for (const [key, entry] of Object.entries(labels)) {
    if (key.startsWith('_')) continue;
    if (entry.sgcc) sgcc[key] = entry.sgcc;
  }
  return sgcc;
}

// 页面内填充函数，序列化后注入
// 注意：所有方法必须是纯函数，不能引用外部闭包变量（Node 环境变量除外）
const fillEngine = {
  report: { filled: [], skipped: [], failed: [] },
  sgccLabels: {},

  // 注意：dispatchEvents / setNativeValue / setValue 来自注入时 precede 的 value-setter 全局函数，
  // 不在 fillEngine 对象中定义，以允许复用外部通用写入器。

  labelTextOf(el) {
    const texts = [];
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) texts.push(label.innerText.trim());
    }
    const aria = el.getAttribute('aria-label');
    if (aria) texts.push(aria.trim());

    // 在父级链路上找 label/th/div 等文本，但排除包含其它控件的容器
    let node = el.parentElement;
    for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
      const lab = node.querySelector(':scope > .label, :scope > label, :scope > th, :scope > .layui-form-label');
      if (lab && !lab.querySelector('input, textarea, select')) {
        texts.push(lab.innerText.trim());
        break;
      }
      const prev = node.previousElementSibling;
      if (prev && prev.innerText && !prev.querySelector('input, textarea, select')) {
        texts.push(prev.innerText.trim());
        break;
      }
    }

    const prev = el.previousElementSibling;
    if (prev && prev.innerText) texts.push(prev.innerText.trim());

    return texts.filter(Boolean)[0] || '';
  },

  // SGCC 平台特定字段定位覆盖
  resolveFieldOverride(container, fieldKey, value) {
    const byId = (id) => container.querySelector(`#${CSS.escape(id)}`) || document.getElementById(id);
    const byName = (name) => container.querySelector(`[name="${CSS.escape(name)}"]`) || document.querySelector(`[name="${CSS.escape(name)}"]`);
    const byPlaceholder = (text) => {
      const inputs = Array.from(container.querySelectorAll('input, textarea, select'));
      return inputs.find((el) => el.placeholder.includes(text));
    };
    const byClass = (cls) => container.querySelector(`.${CSS.escape(cls)}`);

    const overrides = {
      'profile.name': () => byName('name') || byPlaceholder('姓名'),
      'profile.idCard': () => byPlaceholder('有效证件号'),
      'profile.workStartDate': () => byClass('mindatepicker'),
      'profile.birthDate': () => {
        const inputs = Array.from(container.querySelectorAll('input.datepicker'));
        return inputs.find((el) => !el.classList.contains('mindatepicker'));
      },
      'profile.height': () => byPlaceholder('身高') || byPlaceholder('188'),
      'profile.weight': () => byPlaceholder('体重') || byPlaceholder('70'),
      'profile.studentStatusCode': () => byPlaceholder('学籍验证码'),
      'profile.health': () => byName('health'),
      'profile.militaryService': () => byName('jonArmyFlag'),
      'profile.phone': () => byPlaceholder('手机号码'),
      'profile.landline': () => byPlaceholder('座机'),
      'profile.email': () => byPlaceholder('电子邮箱'),
      'profile.address': () => byPlaceholder('通信地址'),
      'profile.zipCode': () => byPlaceholder('邮政编码'),
      'profile.wechat': () => byPlaceholder('微信号'),
      'profile.qq': () => byPlaceholder('QQ号'),
      'profile.remarks': () => {
        return Array.from(document.querySelectorAll('textarea')).find((el) =>
          el.placeholder.includes('其他需要说明的信息')
        );
      },
      'education.degree': () => byId('edu_education'),
      'education.startDate': () => byId('maxdatepicker'),
      'education.endDate': () => byId('mindatepicker'),
      'education.researchDirection': () => byId('researchDirection'),
      'education.school': () => byPlaceholder('学校名称'),
      'education.major': () => byPlaceholder('专业名称'),
      'education.thesisTitle': () => byPlaceholder('毕业论文'),
      'education.diplomaNumber': () => byPlaceholder('学历证书号'),
      'education.degreeCertNumber': () => byPlaceholder('学位证书号'),
      'education.gaokaoScore': () => byPlaceholder('高考成绩'),
      'education.gpa': () => byPlaceholder('绩点'),
      'education.cultivationUnit': () => byPlaceholder('委培单位'),
      'family.name': () => byPlaceholder('姓名'),
      'family.birthDate': () => container.querySelector('input.datepicker'),
      'family.position': () => byPlaceholder('职务'),
      'family.unit': () => byPlaceholder('工作单位'),
      'family.phone': () => byPlaceholder('手机号码'),
      'family.address': () => byPlaceholder('家庭住址'),
      'language.name': () => byPlaceholder('语种'),
      'language.proficiency': () => byName('btns1') || byPlaceholder('熟练'),
      'language.date': () => container.querySelector('input.max-datepicker'),
      'language.issuer': () => byPlaceholder('认证机构') || byPlaceholder('机构'),
      'language.score': () => byPlaceholder('成绩'),
      'language.certNumber': () => byPlaceholder('证书编号'),
      'language.note': () => container.querySelector('textarea'),
      'socialPractice.startDate': () => byId('sociPracStartdatepicker'),
      'socialPractice.endDate': () => byId('sociPracEnddatepicker'),
      'socialPractice.position': () => byPlaceholder('职务'),
      'socialPractice.company': () => byPlaceholder('单位'),
      'socialPractice.witness': () => byPlaceholder('证明人'),
      'socialPractice.summary': () => container.querySelector('textarea'),
      'paper.publisher': () => this.findInputByLabel(['期刊', '收录机构']),
      'paper.index': () => this.findInputByLabel(['索引号']),
      'paper.title': () => this.findInputByLabel(['论文名称']),
      'paper.issue': () => this.findInputByLabel(['年度', '期次']),
      'paper.date': () => this.findInputByLabel(['发表时间']),
      'paper.authorOrder': () => this.findInputByLabel(['作者排序']),
      'research.name': () => byPlaceholder('项目名称'),
      'research.unit': () => byPlaceholder('项目所属单位'),
      'research.startDate': () => container.querySelector('input.startdatepicker'),
      'research.endDate': () => container.querySelector('input.enddatepicker'),
      'research.projectNumber': () => byPlaceholder('项目编号'),
      'research.summary': () => container.querySelector('textarea'),
      'award.name': () => byPlaceholder('获奖名称'),
      'award.issuer': () => this.findInputByLabel(['发证单位', '发证机构']),
      'award.certNumber': () => byPlaceholder('证书编号'),
      'award.date': () => container.querySelector('input.max-datepicker'),
      'award.note': () => container.querySelector('textarea'),
    };

    // computer/certificate 结构与 certificateItem 一致，按 label 通用匹配即可
    if (overrides[fieldKey]) {
      return overrides[fieldKey].call(this);
    }
    return null;
  },

  findInputByLabel(keywords) {
    const labels = Array.from(document.querySelectorAll('label, span, div, td')).filter((el) => {
      return keywords.some((kw) => (el.innerText || '').includes(kw));
    });
    for (const label of labels) {
      if (label.tagName === 'LABEL' && label.htmlFor) {
        const el = document.getElementById(label.htmlFor);
        if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return el;
      }
      const container = label.closest('.form-group, .row, .part, .editble, td, div');
      if (container) {
        const el = container.querySelector('input, textarea, select');
        if (el) return el;
      }
    }
    return null;
  },

  normLabel(s) {
    return (s || '').replace(/[\s*:*：　]/g, '');
  },

  findFieldByLabels(container, labels) {
    const inputs = Array.from(container.querySelectorAll('input, textarea, select')).filter((el) => {
      return !['hidden', 'submit', 'button', 'image', 'reset', 'file'].includes(el.type);
    });
    for (const raw of labels) {
      const want = this.normLabel(String(raw));
      if (!want) continue;
      const el = inputs.find((input) => {
        const texts = [
          input.placeholder,
          input.getAttribute('title'),
          this.labelTextOf(input),
        ].join(' ');
        return this.normLabel(texts).includes(want);
      });
      if (el) return el;
    }
    return null;
  },

  findSectionContainer(titleText) {
    const heads = Array.from(document.querySelectorAll('span')).filter((el) => {
      return (el.childNodes[0]?.nodeValue || '').trim() === titleText;
    });
    for (const head of heads) {
      const root = head.parentElement;
      if (!root) continue;
      if (root.querySelectorAll('input, textarea, select').length > head.querySelectorAll('input, textarea, select').length) {
        return root;
      }
      let sibling = head.nextElementSibling || root.nextElementSibling;
      let guard = 0;
      while (sibling && guard < 10) {
        const inputs = sibling.querySelectorAll('input, textarea, select');
        if (inputs.length > 0) return sibling;
        const nested = sibling.querySelector(':scope > *');
        sibling = nested || sibling.nextElementSibling;
        guard++;
      }
      const walk = (node, exclude) => {
        if (node.nodeType !== 1) return null;
        if (node !== root && node !== head) {
          const inputs = node.querySelectorAll('input, textarea, select');
          if (inputs.length > 0) return node;
        }
        for (const child of node.children) {
          if (exclude && exclude.contains(child)) continue;
          const found = walk(child, exclude);
          if (found) return found;
        }
        return null;
      };
      const found = walk(root, head);
      if (found) return found;
      let p = root.parentElement;
      let depth = 0;
      while (p && depth < 4) {
        const inputs = p.querySelectorAll('input, textarea, select');
        if (inputs.length > 0) return p;
        p = p.parentElement;
        depth++;
      }
    }
    return null;
  },

  clickAddByTitle(titleText) {
    const heads = Array.from(document.querySelectorAll('span')).filter((el) => {
      return (el.childNodes[0]?.nodeValue || '').trim() === titleText;
    });
    for (const head of heads) {
      const title = head.parentElement;
      if (!title) continue;
      const btn = Array.from(title.querySelectorAll('span, button, a, i')).find((b) => {
        if (b.getBoundingClientRect().width === 0) return false;
        return (b.innerText || '').trim() === '添加';
      });
      if (btn) {
        btn.scrollIntoView({ block: 'center' });
        btn.click();
        return { ok: true, title: titleText };
      }
    }
    return { ok: false, reason: '未找到 ' + titleText + ' 的添加按钮' };
  },

  expandForms() {
    const titles = [
      '教育经历', '主要家庭成员', '外语能力', '计算机能力', '资格证书',
      '主要社会实践/工作经历', '学术成果-论文', '学术成果-科研', '获奖情况'
    ];
    return titles.map((t) => this.clickAddByTitle(t));
  },

  fillField(container, fieldKey, value) {
    if (value === undefined || value === null || value === '') {
      this.report.skipped.push({ key: fieldKey, reason: 'CV 值为空' });
      return false;
    }

    let el = this.resolveFieldOverride(container, fieldKey, value);
    if (!el && this.sgccLabels[fieldKey]) {
      el = this.findFieldByLabels(container, this.sgccLabels[fieldKey].labels);
    }
    if (!el) {
      const candidates = Array.from(container.querySelectorAll('input, textarea, select'))
        .filter((input) => !['hidden', 'submit', 'button', 'image', 'reset', 'file'].includes(input.type))
        .map((input) => ({ ph: input.placeholder, lab: this.labelTextOf(input) }));
      this.report.failed.push({ key: fieldKey, value: String(value).slice(0, 40), reason: '未找到字段', candidates });
      return false;
    }

    const options = {};
    if (el.classList.contains('hasDatepicker') || el.id.startsWith('dp') || el.className.includes('datepicker')) {
      options.datepicker = true;
    }
    if (el.classList.contains('max-datepicker')) options.datepicker = true;

    const ok = setValue(el, value, options);
    if (!ok) {
      this.report.failed.push({ key: fieldKey, value: String(value).slice(0, 40), reason: 'setValue 失败' });
      return false;
    }

    this.report.filled.push({ key: fieldKey, value: String(value).slice(0, 30) });
    return true;
  },

  fillProfile(cv) {
    const profileModuleMap = {
      '基本信息': ['profile.name', 'profile.idCard', 'profile.workStartDate', 'profile.birthDate', 'profile.height', 'profile.weight', 'profile.studentStatusCode', 'profile.health', 'profile.militaryService'],
      '联系方式': ['profile.phone', 'profile.landline', 'profile.email', 'profile.address', 'profile.zipCode', 'profile.wechat', 'profile.qq'],
    };
    for (const [title, keys] of Object.entries(profileModuleMap)) {
      const container = this.findSectionContainer(title);
      if (!container) {
        this.report.failed.push({ section: title, reason: '未找到模块容器' });
        continue;
      }
      for (const key of keys) {
        const fieldName = key.split('.')[1];
        this.fillField(container, key, cv.profile[fieldName]);
      }
    }
    this.fillField(document.body, 'profile.remarks', cv.profile.remarks);
  },

  fillSection(container, sectionType, item) {
    if (!item) return;
    for (const [fieldName, value] of Object.entries(item)) {
      this.fillField(container, `${sectionType}.${fieldName}`, value);
    }
  },

  fillAll(cv, sgccLabels) {
    this.report = { filled: [], skipped: [], failed: [] };
    this.sgccLabels = sgccLabels || {};

    this.fillProfile(cv);

    const sectionToModule = {
      education: '教育经历',
      family: '主要家庭成员',
      language: '外语能力',
      computer: '计算机能力',
      certificate: '资格证书',
      socialPractice: '主要社会实践/工作经历',
      paper: '学术成果-论文',
      research: '学术成果-科研',
      award: '获奖情况',
    };

    for (const [sectionType, moduleTitle] of Object.entries(sectionToModule)) {
      const items = cv.sections[sectionType];
      if (!items || !items.length) continue;
      const container = this.findSectionContainer(moduleTitle);
      if (!container) {
        this.report.failed.push({ section: moduleTitle, reason: '未找到模块容器' });
        continue;
      }
      // 当前只填充第一条；多段经历后续扩展
      this.fillSection(container, sectionType, items[0]);
    }

    return this.report;
  },
};

function injectFillEngine() {
  // 把通用 value-setter 作为全局函数注入页面，供 fillEngine 调用
  const valueSetterSrc = fs
    .readFileSync(path.join(__dirname, 'lib', 'value-setter.js'), 'utf8')
    .replace(/module\.exports\s*=\s*\{[^}]*\};?\s*$/s, '');

  const engineSrc = Object.entries(fillEngine)
    .map(([key, val]) => {
      if (typeof val === 'function') {
        const body = val.toString().replace(/^([A-Za-z_$][\w$]*)\s*\(/, 'function $1(');
        return `${key}: ${body}`;
      }
      return `${key}: ${JSON.stringify(val)}`;
    })
    .join(',');
  return `${valueSetterSrc}\nwindow.__sgccFill = { ${engineSrc} }; 'injected';`;
}

function buildFieldMappingReport(sgccLabels) {
  console.log('\n📋 SGCC 字段映射报告');
  console.log(`   已注册 sgcc 别名字段: ${Object.keys(sgccLabels).length} 个`);
  for (const [key, entry] of Object.entries(sgccLabels).slice(0, 10)) {
    console.log(`   - ${key}: ${entry.labels.join(' / ')}`);
  }
  if (Object.keys(sgccLabels).length > 10) {
    console.log(`   ... 共 ${Object.keys(sgccLabels).length} 个`);
  }
}

async function main() {
  const cvPath = process.argv.find((a) => a.startsWith('--cv='))?.slice(5) || 'project/cv/data.json';
  const dryRun = process.argv.includes('--dry-run');

  if (!fs.existsSync(path.isAbsolute(cvPath) ? cvPath : path.join(ROOT, cvPath))) {
    console.error(`未找到 CV 文件: ${cvPath}`);
    process.exit(1);
  }

  const cv = loadCv(cvPath);
  const sgccLabels = loadSgccLabels();

  console.log('CV 摘要:', cv.profile.name || '(未填写姓名)');
  console.log('profile 字段:', Object.keys(cv.profile).filter((k) => cv.profile[k]).join(', '));
  for (const [type, items] of Object.entries(cv.sections)) {
    if (items.length) console.log(`${type}: ${items.length} 条`);
  }

  buildFieldMappingReport(sgccLabels);

  if (dryRun) {
    console.log('\n--dry-run 模式：仅展示字段映射，不操作浏览器');
    return;
  }

  const list = await fetchJsonList();
  const page = findResumePage(list);
  if (!page) {
    console.error('未找到 SGCC resumeWrite.html 标签页。请先在专用浏览器打开该页面并保持登录。');
    process.exit(1);
  }

  console.log('\nAttach to:', page.title);
  const cdp = await connectCDP(page.webSocketDebuggerUrl);

  try {
    await cdp.evaluate(injectFillEngine());

    const expanded = (await cdp.evaluate('window.__sgccFill.expandForms()')).result.value;
    console.log('展开表单:', expanded);
    await sleep(1500);

    const report = (await cdp.evaluate(
      `window.__sgccFill.fillAll(${JSON.stringify(cv)}, ${JSON.stringify(sgccLabels)})`
    )).result.value;

    console.log('\n✅ 填充报告');
    console.log('  成功:', report.filled.length);
    console.log('  跳过:', report.skipped.length);
    console.log('  失败:', report.failed.length);

    if (report.filled.length) {
      console.log('\n  已填字段示例:');
      report.filled.slice(0, 20).forEach((f) => console.log(`    - ${f.key}: ${f.value}`));
      if (report.filled.length > 20) console.log(`    ... 共 ${report.filled.length} 个字段`);
    }
    if (report.failed.length) {
      console.log('\n  失败/未匹配:');
      report.failed.forEach((f) => {
        console.log(`    - ${f.key || f.section}: ${f.reason}`);
        if (f.candidates) {
          console.log('      candidates:', JSON.stringify(f.candidates).slice(0, 400));
        }
      });
    }
    console.log('\n⚠️  脚本未点击保存，请人工核对后手动提交。');
  } finally {
    cdp.close();
  }
}

main().catch((e) => {
  console.error('❌ fill 失败:', e.message);
  process.exit(1);
});
