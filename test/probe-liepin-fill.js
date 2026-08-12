// 猎聘 eduExp 模块端到端填充验证：注入 userscript → fillForm → 报告 + 截图
// 不点击保存/提交，只填充并高亮
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../prototype/cv-autofill.user.js'), 'utf8');
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, 'resume/resume-data.json'), 'utf8'));

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(COOKIES_DIR, filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
    delete c.storeId;
    let domain = c.domain;
    if (domain && !domain.startsWith('.')) domain = '.' + domain;
    return {
      name: c.name,
      value: c.value,
      domain,
      path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly,
      secure: !!c.secure,
      sameSite,
    };
  });
}

async function clickSectionEdit(page, editType) {
  // 回到主页，逐个点击 action-edit 直到 URL 出现目标 editType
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

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('liepin.json'));
  const page = await context.newPage();
  page.on('console', (m) => m.text().includes('[CV Auto-Fill]') && console.log('page:', m.text()));

  const target = process.argv[2] || 'eduExp';
  const ok = await clickSectionEdit(page, target);
  if (!ok) {
    console.log(`未找到 ${target} 编辑入口`);
    await browser.close();
    process.exit(1);
  }
  console.log('已进入:', page.url());

  // 注入 userscript 并执行填充
  const report = await page.evaluate(
    async ({ scriptSource, resume }) => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      eval(scriptSource);
      const cv = window.__cvAutofill.normalizeCv(resume);
      return await window.__cvAutofill.fillForm(cv);
    },
    { scriptSource: USERSCRIPT, resume: RESUME }
  );

  console.log('\n=== 填充报告 ===');
  console.log('filled:', JSON.stringify(report.filled, null, 2));
  console.log('skipped:', JSON.stringify(report.skipped, null, 2));
  console.log('unknown:', JSON.stringify(report.unknown, null, 2));

  // 读出关键字段当前值做验证
  const values = await page.evaluate(() => {
    const pick = (sel) => document.querySelector(sel)?.value ?? null;
    const pickSelected = (sel) => {
      const w = document.querySelector(sel);
      return w?.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent ?? null;
    };
    return {
      school_selected: pickSelected('#rc_select_0'),
      degree_selected: pickSelected('#degree'),
      major_selected: pickSelected('#rc_select_2'),
      experience_textarea: pick('#experience'),
      date_inputs: Array.from(document.querySelectorAll('input[type="text"]'))
        .filter((e) => /时间/.test(e.placeholder || ''))
        .map((e) => ({ placeholder: e.placeholder, value: e.value })),
    };
  });
  console.log('\n=== 字段当前值 ===');
  console.log(JSON.stringify(values, null, 2));

  await page.screenshot({ path: path.join(__dirname, `liepin-fill-${target}.png`), fullPage: true });
  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
