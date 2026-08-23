// 国聘(gp)弹层填充测试:弹层标题门控 + 容器收窄 + 三 section 填充
// 不触真站。夹具是按 test/probes/gp.json 采集的字段结构合成的 antd modal DOM
// (label[for=id] + placeholder + 业务语义 id);search 型选择器在夹具里是普通文本框,
// 本测试只验证"认对弹层、填对字段、不串不抢",下拉点选机制由 fillAntSelect 既有覆盖负责。
// 场景:
//   A/B/C: 教育/工作/项目弹层 → 对应 section 字段命中
//   D: 家庭成员弹层 → 什么都不填(#3 跨模块串扰回归: 姓名/生日/公司 id 撞名)
//   E: 无弹层 → 只标黄不填
//   F: 占用保护(#5) → 同值报未改动,异值不覆盖
//   G: 多段匹配(#5) → 背景列表(gp 弹层不撤背景 DOM)已有第 1 段 → 填第 2 段
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../../prototype/cv-autofill.user.js'), 'utf8');
// 第二阶段起:platforms/*.js 是事实源,user.js 裸文件不带适配器代码 → eval 后追加适配器 IIFE 注入
// 2026-08-23: 路径从 ../scripts/lib/ → ../lib/
const { buildAdapterIIFE } = require('../lib/platform-adapter-iife');
const ADAPTER_IIFE = buildAdapterIIFE();
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/resume/resume-data.json'), 'utf8'));

const EXPS = RESUME.sections.find((s) => s.type === 'experience').items;
const EXP = EXPS[0];
const EDU = RESUME.sections.find((s) => s.type === 'education').items[0];
const PROJ = RESUME.sections.find((s) => s.type === 'projects').items[0];

// ---- 合成夹具:字段结构照抄 test/probes/gp.json ----
// field: { tag, id, label, ph }
function buildPage(dialogTitle, fields, bgText = '', modalClass = 'ant-modal') {
  const rows = fields
    .map((f) => {
      const control =
        f.tag === 'textarea'
          ? `<textarea id="${f.id}" placeholder="${f.ph || ''}"></textarea>`
          : `<input type="text" id="${f.id}" placeholder="${f.ph || ''}">`;
      return `<div class="ant-form-item"><label${f.id ? ` for="${f.id}"` : ''}>${f.label || ''}</label>${control}</div>`;
    })
    .join('\n');
  const modal = dialogTitle
    ? `<div class="${modalClass}"><div class="ant-modal-title">${dialogTitle}</div><div class="ant-modal-body">${rows}</div></div>`
    : '';
  return `<!DOCTYPE html><html><body><div id="bg">${bgText}</div>${modal}</body></html>`;
}

// 背景模块列表(真站简历页九个模块标题都在背景里 —— 弹层识别必须拒绝这种容器)
const GP_BG_MODULES = ['基本信息', '求职意向', '教育经历', '工作/实习经历', '项目经历', '资格证书', '荣誉奖励', '家庭成员', '自我评价']
  .map((t) => `<div class="module-card"><span>${t}</span><button>添加</button></div>`)
  .join('\n');

const EDU_FIELDS = [
  { tag: 'input', id: 'education', label: '学历', ph: '请选择学历' },
  { tag: 'input', id: 'degree-fe-1601-customization', label: '学位细分', ph: '请选择学位细分' },
  { tag: 'input', id: 'period', label: '就读年月', ph: '开始时间' },
  { tag: 'input', id: '', label: '就读年月', ph: '结束时间' },
  { tag: 'input', id: 'school-fe-1601-customization', label: '学校名称（此处仅填写完整学校名称，方便用人单位搜索）', ph: '请输入学校名称' },
  { tag: 'input', id: 'major_category', label: '专业分类', ph: '请选择专业分类' }, // 故意排在专业名称前(与真站一致):消歧回归
  { tag: 'input', id: 'major-fe-1601-customization', label: '专业名称', ph: '请选择专业名称' },
  { tag: 'textarea', id: 'experience', label: '在校经历', ph: '1.在校担任职务…' },
  { tag: 'input', id: 'school_system', label: '学制', ph: '请选择学制' },
  { tag: 'input', id: 'edu_cert_no', label: '学历证书编号', ph: '请填写学历证书编号' },
];

const EXP_FIELDS = [
  { tag: 'input', id: 'company_name', label: '单位名称', ph: '请填写单位名称' },
  { tag: 'input', id: 'company_nature', label: '单位性质', ph: '请选择单位性质' },
  { tag: 'input', id: 'job_name', label: '职位名称', ph: '请填写职位名称' },
  { tag: 'input', id: 'period_start', label: '', ph: '开始时间' },
  { tag: 'input', id: 'period_end_input-fe-1601-customization', label: '', ph: '结束时间' },
  { tag: 'textarea', id: 'introduction', label: '工作内容', ph: '请清晰、简单的描述您的工作内容，重点突出工作业绩' },
  { tag: 'input', id: 'industry-fe-1601-customization', label: '所属行业', ph: '请选择所属行业' },
  { tag: 'input', id: 'department', label: '部门', ph: '请填写部门' },
  { tag: 'input', id: 'monthly_salary', label: '税前月薪', ph: '请填写税前月薪' },
];

const PROJ_FIELDS = [
  { tag: 'input', id: 'project_name', label: '项目名称', ph: '请填写项目名称' },
  { tag: 'input', id: 'period_start', label: '', ph: '开始时间' },
  { tag: 'input', id: 'period_end_input-fe-1601-customization', label: '', ph: '结束时间' },
  { tag: 'input', id: 'role', label: '项目角色', ph: '在项目中担任什么角色/职务' },
  { tag: 'input', id: 'company_name', label: '所在单位', ph: '请填写所在单位' },
  { tag: 'textarea', id: 'introduction', label: '项目介绍', ph: '简要描述项目概况、背景意义、人员分工等' },
  { tag: 'textarea', id: 'duty', label: '项目职责', ph: '本人在项目中承担的具体职责和工作' },
  { tag: 'textarea', id: 'achievement', label: '项目成果', ph: '1. 项目收益…' },
];

// 家庭成员:姓名/出生日期/工作单位/职务 —— id 与基本信息/工作经历完全撞名(#3 预演)
const FAMILY_FIELDS = [
  { tag: 'input', id: 'relation', label: '关系', ph: '请选择关系' },
  { tag: 'input', id: 'name', label: '姓名', ph: '请填写姓名' },
  { tag: 'input', id: 'birthdate', label: '出生日期', ph: '请选择出生日期' },
  { tag: 'input', id: 'company_name', label: '工作单位/就读院校', ph: '工作单位或就读院校' },
  { tag: 'input', id: 'position', label: '职务', ph: '请填写职务' },
];

async function fillOn(page, html, { prefill = {}, mode = 'auto' } = {}) {
  await page.setContent(html);
  return page.evaluate(
    ({ scriptSource, resume, prefill, mode, adapterIIFE }) => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      window.__cvAutofillHostname = 'c.iguopin.com';
      eval(scriptSource + '\n' + adapterIIFE);
      for (const [id, v] of Object.entries(prefill)) {
        const el = document.getElementById(id);
        if (el) el.value = v;
      }
      const cv = window.__cvAutofill.normalizeCv(resume);
      return window.__cvAutofill.fillForm(cv, mode).then((report) => {
        const val = (id) => document.getElementById(id)?.value ?? null;
        const byPh = (ph) => Array.from(document.querySelectorAll(`[placeholder="${ph}"]`)).map((e) => e.value);
        return {
          report,
          values: {
            education: val('education'),
            school: val('school-fe-1601-customization'),
            majorCategory: val('major_category'),
            major: val('major-fe-1601-customization'),
            campus: val('experience'),
            company: val('company_name'),
            companyNature: val('company_nature'),
            position: val('job_name'),
            workContent: val('introduction'),
            projectName: val('project_name'),
            projectRole: val('role'),
            projectSummary: val('introduction'),
            projectDuty: val('duty'),
            projectAchievement: val('achievement'),
            familyName: val('name'),
            familyBirth: val('birthdate'),
            eduStart: byPh('开始时间'),
            eduEnd: byPh('结束时间'),
          },
        };
      });
    },
    { scriptSource: USERSCRIPT, resume: RESUME, prefill, mode, adapterIIFE: ADAPTER_IIFE }
  );
}

let ok = true;
function check(name, checks, r) {
  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    console.log(`❌ gp E2E failed (${name}):`, failed.map(([k]) => k).join(', '));
    console.log('   filled:', JSON.stringify(r.report.filled.map((f) => `${f.key}=${String(f.value).slice(0, 18)}`)));
    console.log('   skipped:', JSON.stringify(r.report.skipped.map((f) => `${f.key}(${f.reason})`)));
    ok = false;
  } else {
    console.log(`✅ gp E2E passed (${name})`);
  }
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const page = await browser.newPage();

  // --- A: 教育弹层 ---
  let r = await fillOn(page, buildPage('教育经历', EDU_FIELDS));
  check('教育弹层', [
    ['degree', (r.values.education || '').includes(EDU.degree)],
    ['school', (r.values.school || '').includes(EDU.school.slice(0, 4))],
    ['major.notCategory', !(r.values.majorCategory || '').includes(EDU.major.slice(0, 4))], // 专业分类不能被抢填
    ['major', (r.values.major || '').includes(EDU.major.slice(0, 4))],
    ['period.start', !!r.values.eduStart[0]],
    ['period.end', !!r.values.eduEnd[0]],
    // 在校经历: cv education 无 campus 数据,正确不填(标黄)
    ['report.section', r.report.filled.some((f) => f.key.startsWith('education[0]'))],
  ], r);

  // --- B: 工作弹层("单位名称"别名命中) ---
  r = await fillOn(page, buildPage('添加工作/实习经历', EXP_FIELDS));
  check('工作弹层', [
    ['company', r.values.company === EXP.company],
    ['position', r.values.position === EXP.position],
    ['period.start', !!r.values.eduStart[0]],
    ['period.end', !!r.values.eduEnd[0]],
    ['workContent.merged', (r.values.workContent || '').includes(EXP.summary.slice(0, 10))],
    // 长尾字段(单位性质/部门/月薪)无数据 → 不填
    ['nature.empty', !r.values.companyNature],
  ], r);

  // --- C: 项目弹层(三框: 介绍←summary、角色←role、职责←highlights;成果留空) ---
  r = await fillOn(page, buildPage('项目经历', PROJ_FIELDS));
  check('项目弹层', [
    ['projectName', (r.values.projectName || '').includes(PROJ.name.slice(0, 4))],
    ['projectRole', r.values.projectRole === PROJ.role],
    ['period.start', !!r.values.eduStart[0]],
    ['summary.isSummary', (r.values.projectSummary || '').startsWith(PROJ.summary.slice(0, 10))],
    ['duty.isHighlights', (r.values.projectDuty || '').startsWith(PROJ.highlights[0].slice(0, 10))],
    ['achievement.leftEmpty', !r.values.projectAchievement], // 成果框无数据,留黄
    ['unit.notFilled', !r.values.company], // 所在单位: cv 无数据;且不能被 company 规则填成本段公司
  ], r);

  // --- D: 家庭成员弹层 → 整轮不填(#3 回归: id 撞名绝不能把本人数据填进来) ---
  r = await fillOn(page, buildPage('家庭成员', FAMILY_FIELDS));
  check('家庭成员弹层(不填)', [
    ['name.empty', !r.values.familyName],
    ['birth.empty', !r.values.familyBirth],
    ['company.empty', !r.values.company],
    ['report.noFilled', r.report.filled.length === 0],
  ], r);

  // --- E: 无弹层(简历主页) → 只标黄不填 ---
  r = await fillOn(page, buildPage(null, [], '简历主页背景'));
  check('无弹层(不填)', [
    ['report.noFilled', r.report.filled.length === 0],
  ], r);

  // --- F: 占用保护(#5): 学校已填同值 → 未改动;已填异值 → 不覆盖 ---
  r = await fillOn(page, buildPage('教育经历', EDU_FIELDS), { prefill: { 'school-fe-1601-customization': EDU.school } });
  check('占用保护.同值', [
    ['school.same', r.report.filled.some((f) => f.key === 'education[0].school' && f.value.includes('未改动'))],
  ], r);

  r = await fillOn(page, buildPage('教育经历', EDU_FIELDS), { prefill: { 'school-fe-1601-customization': '别的大学' } });
  check('占用保护.异值整段跳过', [
    ['edu.boundSkipped', r.report.skipped.some((f) => f.key === 'education' && f.reason.includes('面板已有'))],
    ['school.untouched', r.values.school === '别的大学'],
  ], r);

  // --- G: 多段匹配(#5): gp 弹层不撤背景 DOM,背景列表含第 1 段 → 填第 2 段 ---
  r = await fillOn(page, buildPage('工作/实习经历', EXP_FIELDS, `${EXPS[0].company} ${EXPS[0].position}`));
  check('多段.填下一段', [
    ['pick.notice', r.report.filled.some((f) => f.key === 'experience' && f.value.includes('填第 2 段'))],
    ['company.isExp1', r.values.company === EXPS[1].company],
    ['position.isExp1', r.values.position === EXPS[1].position],
  ], r);

  // --- H: 弹层识别回归(2026-08-20 实测 bug): 弹层是非标类名,背景有九个模块卡片标题。
  // 旧实现从短标题(背景"项目经历")上爬到整页容器 → 全文先撞"教育经历"认错模块 ---
  r = await fillOn(page, buildPage('添加项目经历', PROJ_FIELDS, GP_BG_MODULES, 'form-layer-x9'));
  check('弹层识别.拒绝背景容器', [
    ['section.isProjects', r.report.filled.some((f) => f.key.startsWith('projects['))],
    ['edu.notRun', !r.report.filled.some((f) => f.key === 'education')],
    ['projectName', (r.values.projectName || '').includes(PROJ.name.slice(0, 4))],
    ['duty.isHighlights', (r.values.projectDuty || '').startsWith(PROJ.highlights[0].slice(0, 10))],
  ], r);

  // --- I: 内联编辑区(2026-08-20 真站实测的真实形态): .edit-section.<模块key>-edit-section ---
  r = await fillOn(page, buildPage('工作/实习经历', EXP_FIELDS, GP_BG_MODULES, 'edit-section work_experience-edit-section'));
  check('内联编辑区.工作', [
    ['company', r.values.company === EXP.company],
    ['position', r.values.position === EXP.position],
    ['workContent.merged', (r.values.workContent || '').includes(EXP.summary.slice(0, 10))],
  ], r);

  // --- J: 真站 bug 回归(2026-08-20): id=block_company 的"对这家公司隐藏我的信息"checkbox
  // 得分比真 company_name 高,setValue 打到 checkbox 上静默失败;日期框是 ant-picker/
  // affix-wrapper-readonly 的只读控件,写入是假成功 → 都必须进 skipped 而不是填错/静默 ---
  const realWorkSection = `<div class="edit-section work_experience-edit-section">
    <div class="ant-form-item"><label for="company_name">单位名称</label><span class="ant-input-affix-wrapper"><input id="company_name" class="ant-input" placeholder="请填写单位名称"></span></div>
    <div class="ant-form-item"><label class="ant-checkbox-wrapper"><span class="ant-checkbox"><input type="checkbox" id="block_company" class="ant-checkbox-input"></span><span>对这家公司隐藏我的信息</span></label></div>
    <div class="ant-form-item"><label for="job_name">职位名称</label><input id="job_name" class="ant-input" placeholder="请填写职位名称"></div>
    <div class="ant-form-item"><div class="ant-picker"><div class="ant-picker-input"><input id="period_start" readonly placeholder="开始时间"></div></div></div>
    <div class="ant-form-item"><span class="ant-input-affix-wrapper ant-input-affix-wrapper-readonly"><input readonly placeholder="结束时间" id="period_end_input-x1" class="ant-input"></span></div>
    <div class="ant-form-item"><label for="introduction">工作内容</label><textarea id="introduction" placeholder="请清晰、简单的描述您的工作内容，重点突出工作业绩"></textarea></div>
  </div>`;
  r = await fillOn(page, `<!DOCTYPE html><html><body>${GP_BG_MODULES}${realWorkSection}</body></html>`);
  check('真站回归.checkbox误匹配+只读日期', [
    ['company.realInput', r.values.company === EXP.company],
    ['checkbox.untouched', r.report.filled.every((f) => !String(f.value).includes('block_company'))],
    ['period.start.skipped', r.report.skipped.some((f) => f.key.endsWith('period.start') && f.reason.includes('只读选择器'))],
    ['period.end.skipped', r.report.skipped.some((f) => f.key.endsWith('period.end') && f.reason.includes('只读选择器'))],
  ], r);

  // --- K: 手动模式(2026-08-20 决策#3): 占用保护只在自动模式生效,手动=覆盖重填 ---
  // 自动对照: 面板已有别条目内容 → 整段保护跳过
  r = await fillOn(page, buildPage('添加工作/实习经历', EXP_FIELDS), { prefill: { company_name: '别的公司', job_name: '别的职位' } });
  check('手动覆盖.auto对照(整段保护)', [
    ['auto.boundSkipped', r.report.skipped.some((f) => f.key === 'experience' && f.reason.includes('面板已有'))],
    ['auto.untouched', r.values.company === '别的公司'],
  ], r);
  // 手动: 同页面重填 → 覆盖旧值,报告注明"已覆盖"
  r = await fillOn(page, buildPage('添加工作/实习经历', EXP_FIELDS), { prefill: { company_name: '别的公司', job_name: '别的职位' }, mode: 'manual' });
  check('手动覆盖.重填', [
    ['manual.overwrote', r.values.company === EXP.company],
    ['manual.position', r.values.position === EXP.position],
    ['manual.reportCover', r.report.filled.some((f) => String(f.value).includes('已覆盖'))],
  ], r);

  // --- L: URL 过滤(决策#4): 只在简历页认页面(上一场景的页面里 __cvAutofill 还在,直接用) ---
  const urlChecks = await page.evaluate(() => {
    const api = window.__cvAutofill;
    const t = (host, path) => {
      window.__cvAutofillHostname = host;
      window.__cvAutofillPath = path;
      return api.isResumePage();
    };
    return {
      bossResume: t('www.zhipin.com', '/web/geek/resume'),
      bossHome: t('www.zhipin.com', '/'),
      liepinResume: t('c.liepin.com', '/resume/edit'),
      zhaopinResume: t('i.zhaopin.com', '/resume/'),
      zhaopinWww: t('www.zhaopin.com', '/resume/'), // www 子域不是简历域
      gpResume: t('c.iguopin.com', '/resume'),
      gpOther: t('c.iguopin.com', '/jobs'),
    };
  });
  check('URL过滤.只认简历页', [
    ['boss.resume', urlChecks.bossResume === true],
    ['boss.home', urlChecks.bossHome === false],
    ['liepin.resume', urlChecks.liepinResume === true],
    ['zhaopin.i', urlChecks.zhaopinResume === true],
    ['zhaopin.www', urlChecks.zhaopinWww === false],
    ['gp.resume', urlChecks.gpResume === true],
    ['gp.other', urlChecks.gpOther === false],
  ], { report: { filled: [], skipped: [] } });

  await browser.close();
  if (!ok) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
