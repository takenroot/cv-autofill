// SGCC 国家电网招聘平台简历页字段探测脚本
// 通过 CDP 连接已登录的专用浏览器，读取 resumeWrite.html 的表单字段结构
// 输出格式对齐项目通用 probe: test/probes/sgcc.json
// 隐私红线: 只采集 tag/type/name/id/placeholder/label/required，不采字段当前值

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..', '..');
const CDP_HOST = process.env.CDP_HOST || 'localhost';
const CDP_PORT = process.env.CDP_PORT || '9222';
const OUT_PATH = path.join(ROOT, 'test', 'probes', 'sgcc.json');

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
        ws,
        send: (method, params = {}) => {
          const mid = ++id;
          return new Promise((res, rej) => {
            pending.set(mid, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id: mid, method, params }));
          });
        },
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

// 页面内探测函数，会序列化后通过 CDP 注入
const pageProbe = {
  moduleKeywords: [
    '基本信息', '联系方式', '教育经历', '主要家庭成员', '外语能力', '计算机能力',
    '资格证书', '主要社会实践/工作经历', '学术成果-论文', '学术成果-科研',
    '获奖情况', '上传电子附件', '其他情况说明'
  ],

  isVisibleEl(el) {
    return el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
  },

  // 展开一个可添加模块，以触发全部表单模板渲染
  expandAnyModule() {
    const head = Array.from(document.querySelectorAll('span')).find((el) => {
      return (el.childNodes[0]?.nodeValue || '').trim() === '教育经历';
    });
    if (!head) return { ok: false, reason: '未找到教育经历标题' };
    const title = head.parentElement;
    const btn = Array.from(title.querySelectorAll('span')).find((b) => {
      if (!this.isVisibleEl(b)) return false;
      return (b.innerText || '').trim() === '添加';
    });
    if (!btn) return { ok: false, reason: '未找到可见添加按钮' };
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return { ok: true, className: btn.className };
  },

  labelOf(el) {
    const texts = [];
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) texts.push(l.innerText.trim());
    }
    const aria = el.getAttribute('aria-label');
    if (aria) texts.push(aria.trim());
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const t = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.innerText.trim())
        .filter(Boolean)
        .join(' ');
      if (t) texts.push(t);
    }
    const parentLabel = el.closest('label');
    if (parentLabel) texts.push(parentLabel.innerText.trim());

    // SGCC 常见布局：label 是 input 父级或祖父级的前一个兄弟
    let node = el.parentElement;
    for (let i = 0; i < 4 && node; i++, node = node.parentElement) {
      const prev = node.previousElementSibling;
      if (prev && prev.innerText && !prev.querySelector('input, textarea, select')) {
        texts.push(prev.innerText.trim());
        break;
      }
    }

    // label/for 或容器内 label
    node = el.parentElement;
    for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
      const lab = node.querySelector(':scope > .label, :scope > .form-label, :scope > label, :scope > th, :scope > .layui-form-label');
      if (lab && !lab.querySelector('input, textarea, select')) {
        texts.push(lab.innerText.trim());
        break;
      }
    }

    const prev = el.previousElementSibling;
    if (prev && prev.innerText) texts.push(prev.innerText.trim());

    return texts.filter(Boolean)[0] || '';
  },

  requiredOf(el, label) {
    if (el.required || el.getAttribute('aria-required') === 'true') return true;
    if (label.includes('*')) return true;
    let node = el.parentElement;
    for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
      const cls = (node.className || '').toLowerCase();
      if (cls.includes('required') || cls.includes('must')) return true;
    }
    return false;
  },

  scanAllFields() {
    const moduleMap = {
      'base-form': '基本信息',
      'nub-form': '联系方式',
      'edu-form': '教育经历',
      'fam-form': '主要家庭成员',
      'lang-form': '外语能力',
      'computer-form': '计算机能力',
      'cert-form': '资格证书',
      'sociPrac-form': '主要社会实践/工作经历',
      'achiev-form': '学术成果-论文',
      'achiev1-form': '学术成果-科研',
      'prize-form': '获奖情况',
      'file-form': '上传电子附件',
      'explain-form': '其他情况说明',
    };
    const sectionMap = {
      '基本信息': null,
      '联系方式': null,
      '教育经历': 'education',
      '主要家庭成员': 'family',
      '外语能力': 'language',
      '计算机能力': 'computer',
      '资格证书': 'certificate',
      '主要社会实践/工作经历': 'socialPractice',
      '学术成果-论文': 'paper',
      '学术成果-科研': 'research',
      '获奖情况': 'award',
      '上传电子附件': null,
      '其他情况说明': null,
    };

    const modules = [];
    Array.from(document.querySelectorAll('form')).forEach((form) => {
      const formName = typeof form.name === 'string' ? form.name : (form.getAttribute('name') || '');
      const moduleName = moduleMap[formName] || formName || '其他';

      const fields = Array.from(form.querySelectorAll('input, textarea, select'))
        .filter((el) => {
          const type = el.type;
          return !['hidden', 'submit', 'button', 'image', 'reset'].includes(type);
        })
        .map((el) => {
          const label = this.labelOf(el);
          return {
            tag: el.tagName.toLowerCase(),
            type: el.type || '',
            id: el.id || '',
            name: el.name || '',
            placeholder: el.placeholder || '',
            label,
            required: this.requiredOf(el, label),
          };
        })
        .filter((f) => {
          // 过滤掉说明性长文本（非字段）
          if (f.label.length > 50 && f.label.includes('教育经历请从高往低填写')) return false;
          return true;
        });

      if (fields.length) {
        modules.push({ name: moduleName, section: sectionMap[moduleName] || null, fields });
      }
    });

    return modules;
  },
};

function injectProbeScript() {
  const src = Object.entries(pageProbe)
    .map(([key, val]) => {
      if (typeof val === 'function') {
        const body = val.toString().replace(/^([A-Za-z_$][\w$]*)\s*\(/, 'function $1(');
        return `${key}: ${body}`;
      }
      return `${key}: ${JSON.stringify(val)}`;
    })
    .join(',');
  return `window.__sgccProbe = { ${src} }; 'injected';`;
}

(async () => {
  const list = await fetchJsonList();
  const page = findResumePage(list);
  if (!page) {
    console.error('未找到 SGCC resumeWrite.html 标签页。请先在专用浏览器打开该页面并保持登录。');
    list.filter((p) => p.type === 'page').forEach((p) => console.error(' -', p.title, '|', p.url));
    process.exit(1);
  }

  console.log('Attach to:', page.title, '|', page.url);
  const cdp = await connectCDP(page.webSocketDebuggerUrl);

  try {
    // 注入探测函数
    await cdp.evaluate(injectProbeScript());

    // 触发全部表单渲染
    const expanded = (await cdp.evaluate('window.__sgccProbe.expandAnyModule()')).result.value;
    console.log('展开触发:', expanded);
    await sleep(1200);

    // 扫描所有 form 字段
    const modules = (await cdp.evaluate('window.__sgccProbe.scanAllFields()')).result.value;

    const data = {
      platform: 'sgcc',
      probedAt: new Date().toISOString(),
      modules: modules.map((m) => ({
        name: m.name,
        url: page.url,
        section: m.section,
        fields: m.fields,
      })),
    };

    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, JSON.stringify(data, null, 2) + '\n');

    const totalFields = modules.reduce((n, m) => n + m.fields.length, 0);
    console.log(`\n✅ 已保存: ${OUT_PATH}`);
    console.log(`   模块数: ${modules.length}`);
    console.log(`   字段总数: ${totalFields}`);
    modules.forEach((m) => {
      console.log(`   - ${m.name}: ${m.fields.length} 字段`);
    });
  } finally {
    cdp.close();
  }
})().catch((e) => {
  console.error('❌ probe 失败:', e.message);
  process.exit(1);
});
