// Boss直聘编辑页填充测试：用 SingleFile 保存的真实 DOM 做夹具
// 不触真站。四组场景:
//   占用保护(#5): 三个夹具都是"已存条目的编辑面板",值全预填 —— 身份不符整段跳过/相同值报未改动
//   空面板填充: 清空值后走"添加"路径 —— 工作内容/业绩双框拆分(#4)、项目字段组(#6)、学历组合(#9)
//   多段匹配(#5): 页面已有第 1 段 → 填 CV 第 2 段;全已存在 → 整段跳过
//   教育: 学历组合选择器(#9) —— 夹具无面板 JS,应"尝试后进 skipped",绝不静默
// 2026-08-23: 迁移自 test/e2e-boss.test.js。require 路径从 ../scripts/lib/ → ../lib/
// (从 scripts/e2e/ 上溯一级到 scripts/)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { buildAdapterIIFE } = require('../lib/platform-adapter-iife');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../../prototype/cv-autofill.user.js'), 'utf8');
// 第二阶段起:platforms/*.js 是事实源,user.js 裸文件不带适配器代码 → eval 后追加适配器 IIFE 注入
const ADAPTER_IIFE = buildAdapterIIFE();
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/resume/resume-data.json'), 'utf8'));
const DOM = (name) => path.join(__dirname, '../../test/dom/boss', name);

const EXPS = RESUME.sections.find((s) => s.type === 'experience').items;
const EXP = EXPS[0];
const EDU = RESUME.sections.find((s) => s.type === 'education').items[0];
const PROJ = RESUME.sections.find((s) => s.type === 'projects').items[0];

// clearValues=true 模拟"添加新条目"的空面板;injectText 模拟页面背景里已存条目列表(#5)
async function fillOn(page, domFile, { clearValues = false, injectText = '' } = {}) {
  await page.goto('file://' + domFile);
  await page.waitForTimeout(1200);
  return page.evaluate(
    ({ scriptSource, resume, clearValues, injectText, adapterIIFE }) => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      window.__cvAutofillHostname = 'www.zhipin.com'; // file:// 无 hostname，强制走 Boss 覆盖选择器 + 日期格式
      if (clearValues) {
        document.querySelectorAll('input, textarea').forEach((e) => {
          if (['hidden', 'submit', 'button', 'checkbox'].includes(e.type)) return;
          e.value = '';
        });
      }
      if (injectText) {
        const div = document.createElement('div');
        div.textContent = injectText;
        document.body.appendChild(div);
      }
      eval(scriptSource + '\n' + adapterIIFE);
      const cv = window.__cvAutofill.normalizeCv(resume);
      return window.__cvAutofill.fillForm(cv).then((report) => {
        const val = (sel) => document.querySelector(sel)?.value ?? null;
        return {
          report,
          values: {
            company: val('input[placeholder*="华品博睿"]'),
            position: val('input[placeholder*="选择职位名称"]'),
            dates: Array.from(document.querySelectorAll('input[placeholder="选择在职时间"]')).map((e) => e.value),
            workContent: val('textarea[placeholder*="新员工入职培训"]'),
            achievements: val('textarea[placeholder*="工作业绩"]'),
            school: val('input[placeholder*="例如：北京大学"]'),
            major: val('input[placeholder*="例如：计算机科学与技术"]'),
            degree: val('input[placeholder*="选择学历/学制类型"]'),
            projectName: val('input[placeholder*="直聘网"]'),
            projectRole: val('input[placeholder*="UI 设计师"]'),
            projectSummary: val('textarea[placeholder*="描述该项目"]'),
            projectAchievements: val('textarea[placeholder="请填写内容"]'),
          },
        };
      });
    },
    { scriptSource: USERSCRIPT, resume: RESUME, clearValues, injectText, adapterIIFE: ADAPTER_IIFE }
  );
}

let ok = true;
function check(name, checks, r) {
  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    console.log(`❌ Boss E2E failed (${name}):`, failed.map(([k]) => k).join(', '));
    console.log('   filled:', JSON.stringify(r.report.filled.map((f) => `${f.key}=${String(f.value).slice(0, 18)}`)));
    console.log('   skipped:', JSON.stringify(r.report.skipped.map((f) => `${f.key}(${f.reason})`)));
    ok = false;
  } else {
    console.log(`✅ Boss E2E passed (${name})`);
  }
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const page = await browser.newPage();

  // --- 场景 A: 占用保护(#5) —— 编辑面板预填值绝不被覆盖 ---
  // 工作夹具: 面板绑定"运维工程师"条目(不在 CV),公司框被占用且≠CV 第 1 段 → 整段跳过
  let r = await fillOn(page, DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'));
  check('占用保护.工作', [
    ['experience.boundSkipped', r.report.skipped.some((f) => f.key === 'experience' && f.reason.includes('面板已有'))],
    ['company.untouched', r.values.company === '乾岳驭空低空飞行科技有限责任公司'],
    ['position.untouched', r.values.position === '运维工程师'],
    ['workContent.untouched', (r.values.workContent || '').startsWith('负责共享无人机机柜运维')],
  ], r);

  // 教育夹具: 面板就是 CV 第 1 段(河套学院/物联网工程/本科) → 同值报"未改动";
  // 教育时间段是仅年份选择器(夹具无日期文本框,已知陷阱) → 必须报 skipped,不静默丢
  r = await fillOn(page, DOM('BOSS直聘_教育经历(2026_8_12 18：48：06).html'));
  check('占用保护.教育', [
    ['school.same', r.report.filled.some((f) => f.key === 'education[0].school' && f.value.includes('未改动'))],
    ['major.same', r.report.filled.some((f) => f.key === 'education[0].major' && f.value.includes('未改动'))],
    ['degree.same', r.report.filled.some((f) => f.key === 'education[0].degree' && f.value.includes('未改动'))],
    ['period.reported', r.report.skipped.some((f) => f.key === 'education[0].period')],
  ], r);

  // 项目夹具: 面板绑定"大疆无人机视频分析工具"(CV 第 3 段),pickEntry 选中第 1 段 → 身份不符整段跳过
  r = await fillOn(page, DOM('BOSS直聘_项目经历 (2026_8_12 18：48：48).html'));
  check('占用保护.项目', [
    ['projects.boundSkipped', r.report.skipped.some((f) => f.key === 'projects' && f.reason.includes('面板已有'))],
    ['projectName.untouched', r.values.projectName === '大疆无人机视频分析工具'],
  ], r);

  // --- 场景 B: 空面板填充(清空夹具值 → 模拟"添加新条目") ---
  r = await fillOn(page, DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'), { clearValues: true });
  check('空面板.工作', [
    ['company', r.values.company === EXP.company],
    ['position', r.values.position === EXP.position],
    ['date.start', r.values.dates[0] === '2025-08'],
    ['date.end', r.values.dates[1] === '2026-08'],
    // #4: 工作内容 ← summary(不是 highlights),业绩 ← highlights,两框不同文本
    ['workContent.isSummary', (r.values.workContent || '').startsWith(EXP.summary.slice(0, 10))],
    ['achievements.isAchievements', (r.values.achievements || '').startsWith(EXP.highlights[0].slice(0, 10))],
    ['split.notSame', r.values.workContent !== r.values.achievements],
  ], r);

  r = await fillOn(page, DOM('BOSS直聘_教育经历(2026_8_12 18：48：06).html'), { clearValues: true });
  check('空面板.教育', [
    ['school', (r.values.school || '').includes(EDU.school.slice(0, 4))],
    ['major', (r.values.major || '').includes(EDU.major.slice(0, 4))],
    // #9: 夹具里没有选择器面板 JS,应进 skipped 并说明,不允许静默丢
    ['degree.attempted', r.report.filled.some((f) => f.key === 'education[0].degree') || r.report.skipped.some((f) => f.key === 'education[0].degree')],
  ], r);

  r = await fillOn(page, DOM('BOSS直聘_项目经历 (2026_8_12 18：48：48).html'), { clearValues: true });
  check('空面板.项目(#6)', [
    ['projectName.value', (r.values.projectName || '').includes(PROJ.name.slice(0, 4))],
    ['projectRole.value', (r.values.projectRole || '') === PROJ.role],
    ['projectSummary.isSummary', (r.values.projectSummary || '').startsWith(PROJ.summary.slice(0, 10))],
    ['projectAchievements.isAchievements', (r.values.projectAchievements || '').startsWith(PROJ.highlights[0].slice(0, 10))],
  ], r);

  // --- 场景 C: 多段匹配(#5) —— 页面已有第 1 段 → 填第 2 段;全已存在 → 跳过 ---
  r = await fillOn(page, DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'), {
    clearValues: true,
    injectText: `${EXPS[0].company} ${EXPS[0].position}`,
  });
  check('多段.填下一段', [
    ['pick.notice', r.report.filled.some((f) => f.key === 'experience' && f.value.includes('填第 2 段'))],
    ['company.isExp1', r.values.company === EXPS[1].company],
    ['position.isExp1', r.values.position === EXPS[1].position],
  ], r);

  r = await fillOn(page, DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'), {
    clearValues: true,
    injectText: EXPS.map((e) => `${e.company} ${e.position}`).join('\n'),
  });
  check('多段.全部已存在', [
    ['experience.skipAll', r.report.filled.some((f) => f.key === 'experience' && f.value.includes('都已存在'))],
    ['company.empty', !r.values.company],
  ], r);

  // --- 场景 D: 快照数据源(#5 修正) —— Boss 打开面板后条目列表从 DOM 消失,
  // 必须在主页(面板未开)提前快照;填充时靠快照识别"第 1 段已存在" ---
  {
    const homepage = fs.readFileSync(DOM('BOSS直聘 (2026_8_18 18：10：48).html'), 'utf8');
    const panel = fs.readFileSync(DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'), 'utf8');
    // SingleFile 不写 </body>,从 <body> 截到 </html> 前
    const panelBody = panel.split(/<body[^>]*>/)[1].replace(/<\/html>\s*$/, '');
    await page.goto('file://' + DOM('BOSS直聘 (2026_8_18 18：10：48).html'));
    await page.waitForTimeout(1200);
    r = await page.evaluate(
      ({ scriptSource, resume, panelBody, adapterIIFE }) => {
        window.GM_getValue = () => '';
        window.GM_setValue = () => {};
        window.GM_registerMenuCommand = () => {};
        window.__cvAutofillHostname = 'www.zhipin.com';
        eval(scriptSource + '\n' + adapterIIFE);
        // 1) 主页状态(面板未开)快照条目列表
        window.__cvAutofill.snapshotVisibleText();
        const snapHasExp0 = window.__cvAutofill.seenText().includes('运维开发工程师');
        // 2) 模拟 Boss 打开"添加工作经历":条目列表从 DOM 消失,换成空白面板
        document.body.innerHTML = panelBody;
        document.querySelectorAll('input, textarea').forEach((e) => {
          if (!['hidden', 'submit', 'button', 'checkbox'].includes(e.type)) e.value = '';
        });
        const cv = window.__cvAutofill.normalizeCv(resume);
        return window.__cvAutofill.fillForm(cv).then((report) => ({
          snapHasExp0,
          report,
          company: document.querySelector('input[placeholder*="华品博睿"]')?.value ?? null,
          position: document.querySelector('input[placeholder*="选择职位名称"]')?.value ?? null,
        }));
      },
      { scriptSource: USERSCRIPT, resume: RESUME, panelBody, adapterIIFE: ADAPTER_IIFE }
    );
    check('快照.面板开后列表消失仍能识别', [
      ['snapshot.captured', r.snapHasExp0],
      ['pick.notice', r.report.filled.some((f) => f.key === 'experience' && f.value.includes('填第 2 段'))],
      ['company.isExp1', r.company === EXPS[1].company],
      ['position.isExp1', r.position === EXPS[1].position],
    ], r);
  }

  // --- 场景 E: 手动选段(箭头选择器) —— 拨箭头指定填第 2 段;越界下标回退自动 ---
  {
    await page.goto('file://' + DOM('BOSS直聘_工作经历(2026_8_12 18：47：32).html'));
    await page.waitForTimeout(1200);
    r = await page.evaluate(
      ({ scriptSource, resume, adapterIIFE }) => {
        window.GM_getValue = () => '';
        window.GM_setValue = () => {};
        window.GM_registerMenuCommand = () => {};
        window.__cvAutofillHostname = 'www.zhipin.com';
        eval(scriptSource + '\n' + adapterIIFE);
        const api = window.__cvAutofill;
        const cv = api.normalizeCv(resume);
        // 选段条: 三个多段 section 各一行;工作行点 › 切到第 2 段
        api.renderPickBar(cv);
        const rows = Array.from(document.querySelectorAll('.cv-pick-row')).map((r) => r.dataset.section);
        const expRow = document.querySelector('.cv-pick-row[data-section="experience"]');
        expRow.querySelectorAll('.cv-pick-arrow')[1].click(); // ›
        const picksAfterClick = api.getPicks();
        const labelText = expRow.querySelector('.cv-pick-label').textContent;
        // 清空面板 → 填充,应走手动指定的第 2 段
        document.querySelectorAll('input, textarea').forEach((e) => {
          if (!['hidden', 'submit', 'button', 'checkbox'].includes(e.type)) e.value = '';
        });
        return api.fillForm(cv).then((report) => ({
          rows,
          picksAfterClick,
          labelText,
          report,
          company: document.querySelector('input[placeholder*="华品博睿"]')?.value ?? null,
        }));
      },
      { scriptSource: USERSCRIPT, resume: RESUME, adapterIIFE: ADAPTER_IIFE }
    );
    check('手动选段', [
      ['bar.rows', r.rows.join(',') === 'experience,education,projects'],
      ['click.pick1', r.picksAfterClick.experience === 1],
      ['label.isExp1', r.labelText.includes('2/2') && r.labelText.includes(EXPS[1].position.slice(0, 4))],
      ['report.manual', r.report.filled.some((f) => f.key === 'experience' && f.value.includes('手动选择第 2 段'))],
      ['company.isExp1', r.company === EXPS[1].company],
    ], r);
  }

  await browser.close();
  if (!ok) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
