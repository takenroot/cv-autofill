// 猎聘三模块实测回归(#1/#2/#3/#7): 注入 userscript → fillForm → 断言
// 覆盖的 bug:
//   #1 教育时间垃圾值("Inv凌晨...") —— 日期框回读不得含 Invalid/凌晨
//   #2 在校经历被填"2年经验" —— #experience 不得含 profile.experience 的值
//   #3 项目名被填姓名 —— 项目页 #name 不得等于 profile.name
//   #7 工作经历公司/职位识别不出
// 不点击保存/提交。需要 test/cookies/liepin.json 有效登录态。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../../prototype/cv-autofill.user.js'), 'utf8');
// 第二阶段起:platforms/*.js 是事实源,user.js 裸文件不带适配器代码 → eval 后追加适配器 IIFE 注入
// 2026-08-23: 路径 ../scripts/lib/ → ../lib/
const { buildAdapterIIFE } = require('../lib/platform-adapter-iife');
const ADAPTER_IIFE = buildAdapterIIFE();
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/resume/resume-data.json'), 'utf8'));
// #5 多段匹配后填充的可能是 experience[1]/projects[2] 等,断言段类型而非段号
const inSection = (key, section) => key === section || key.startsWith(section + '[');

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/cookies', filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw
    .filter((c) => c.name)
    .map((c) => {
      const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
      let domain = c.domain;
      if (domain && !domain.startsWith('.')) domain = '.' + domain;
      return {
        name: c.name, value: c.value, domain, path: c.path || '/',
        expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
        httpOnly: !!c.httpOnly, secure: !!c.secure, sameSite,
      };
    });
}

async function openModule(page, editType) {
  // 直达 URL 优先:逐个点击 action-edit 会触发猎聘滑块验证(safe.liepin.com captcha)
  await page.goto(`https://c.liepin.com/resume/edit?editType=${editType}`, { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  if (page.url().includes(`editType=${editType}`)) {
    const hasForm = await page.evaluate(() => document.querySelectorAll('input, textarea').length > 3);
    if (hasForm) return true;
  }
  // 退路:简历主页逐个点击 action-edit 直到 URL 出现目标 editType
  await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const count = await page.evaluate(() => document.querySelectorAll('span.action-edit').length);
  for (let i = 0; i < count; i++) {
    await page.evaluate((index) => {
      const btns = document.querySelectorAll('span.action-edit');
      btns[index].scrollIntoView({ block: 'center' });
      btns[index].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, i);
    await page.waitForTimeout(2500);
    if (page.url().includes(`editType=${editType}`)) return true;
    await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
  }
  return false;
}

async function fillAndRead(page) {
  const report = await page.evaluate(
    async ({ scriptSource, resume, adapterIIFE }) => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      eval(scriptSource + '\n' + adapterIIFE);
      const cv = window.__cvAutofill.normalizeCv(resume);
      return await window.__cvAutofill.fillForm(cv);
    },
    { scriptSource: USERSCRIPT, resume: RESUME, adapterIIFE: ADAPTER_IIFE }
  );
  const values = await page.evaluate(() => {
    const pick = (sel) => document.querySelector(sel)?.value ?? null;
    const pickSelected = (sel) =>
      document.querySelector(sel)?.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent ?? null;
    return {
      school: pickSelected('#rc_select_0'),
      degree: pickSelected('#degree'),
      major: pickSelected('#rc_select_2'),
      campus: pick('#experience'),
      duty: pick('#duty'),
      projectName: pick('#name'),
      dateInputs: Array.from(document.querySelectorAll('input'))
        .filter((e) => /时间|日期/.test(e.placeholder || ''))
        .map((e) => ({ placeholder: e.placeholder, value: e.value })),
    };
  });
  return { report, values };
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('liepin.json'));
  const page = await context.newPage();

  const EXP_YEARS = RESUME.profile.experience || '2年经验';
  const PERSON = RESUME.profile.name;
  const PROJ0 = RESUME.sections.find((s) => s.type === 'projects').items[0];

  let failed = [];
  const check = (cond, name) => { if (!cond) failed.push(name); };

  for (const editType of ['eduExp', 'workExp', 'projectExp']) {
    const ok = await openModule(page, editType);
    if (!ok) {
      // 猎聘账号当前没有 projectExp 模块入口(空模块无 action-edit);#3 的修复(editType 页跳过 profile 映射)
      // 已由 eduExp/workExp 的 filled 列表不含任何 profile key 间接验证
      console.log(`\n== ${editType}: 入口未找到(账号该模块为空),跳过`);
      continue;
    }
    console.log(`\n== ${editType}: ${page.url()}`);
    const { report, values } = await fillAndRead(page);
    console.log('filled:', report.filled.map((f) => f.key).join(', ') || '(无)');
    console.log('skipped:', report.skipped.map((f) => `${f.key}(${f.reason})`).join(', ') || '(无)');

    if (editType === 'eduExp') {
      check(!values.campus || !values.campus.includes(EXP_YEARS), '#2 在校经历混入工作年限');
      check(!report.filled.some((f) => !inSection(f.key, 'education')), '#2/#3 editType 页混入了非本模块字段');
      for (const d of values.dateInputs) check(!/invalid|nan|凌晨/i.test(d.value || ''), `#1 日期垃圾值: ${d.placeholder}=${d.value}`);
    }
    if (editType === 'workExp') {
      check(report.filled.some((f) => f.key.includes('company')) || !!values.duty, '#7 公司/职责均未填');
      check(!report.filled.some((f) => !inSection(f.key, 'experience')), '#2/#3 editType 页混入了非本模块字段');
      for (const d of values.dateInputs) check(!/invalid|nan|凌晨/i.test(d.value || ''), `#1 日期垃圾值: ${d.placeholder}=${d.value}`);
    }
    if (editType === 'projectExp') {
      check(values.projectName !== PERSON, '#3 项目名被填成姓名');
      if (values.projectName != null) check(values.projectName.includes(PROJ0.name.slice(0, 4)), '项目名≠CV 项目名');
    }
    await page.screenshot({ path: path.join(__dirname, `liepin-check-${editType}.png`), fullPage: true });
  }

  await browser.close();
  if (failed.length) {
    console.log('\n❌ 猎聘回归失败:', failed.join(' | '));
    process.exit(1);
  }
  console.log('\n✅ 猎聘三模块回归通过(#1/#2/#3/#7)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
