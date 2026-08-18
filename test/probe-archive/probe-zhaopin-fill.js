// 智联简历编辑页端到端填充验证：注入 userscript → fillForm → 报告 + 截图
// 用法: node probe-zhaopin-fill.js [section]  (section: basic-info|job-intention|work-experience|project-experience|education|certificate|all)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../prototype/cv-autofill.user.js'), 'utf8');
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, 'resume/resume-data.json'), 'utf8'));
// 测试"至今"checkbox: PERIOD_OVERRIDE="2025.08 - 至今" 覆盖第一段工作经历的时间段
if (process.env.PERIOD_OVERRIDE) {
  const exp = RESUME.sections.find((s) => s.type === 'experience');
  if (exp?.items?.[0]) exp.items[0].period = process.env.PERIOD_OVERRIDE;
}

const SECTIONS = {
  'basic-info': '.profile-pre-edit',
  'job-intention': '.wanna-edit',
  'work-experience': '.job-exp-pre-item-edit',
  'project-experience': '.project-exp-pre-item-edit',
  education: '.zp-edit-icon.icon-resume-edit',
  certificate: '.certificate-edit',
};

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(COOKIES_DIR, filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
    delete c.storeId;
    return {
      name: c.name,
      value: c.value,
      domain: c.domain,
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      sameSite,
    };
  });
}

async function setAllCookies(context, cookies, url) {
  const urlCookies = [];
  for (const c of cookies) {
    const targetUrl = c.domain.includes('i.zhaopin.com') ? 'https://i.zhaopin.com' : url;
    const cookie = { name: c.name, value: c.value, url: targetUrl };
    if (c.sameSite) cookie.sameSite = c.sameSite;
    if (c.expires !== -1) cookie.expires = c.expires;
    urlCookies.push(cookie);
    if (['at', 'rt', 'sts_sid', 'HMACCOUNT'].includes(c.name)) {
      urlCookies.push({ ...cookie, url: 'https://i.zhaopin.com' });
    }
  }
  await context.addCookies(urlCookies);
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
  await setAllCookies(context, loadCookiesFile('zhaopin-v2.json'), 'https://www.zhaopin.com');
  const page = await context.newPage();
  page.on('console', (m) => m.text().includes('[CV Auto-Fill]') && console.log('page:', m.text()));

  const target = process.argv[2] || 'work-experience';
  const names = target === 'all' ? Object.keys(SECTIONS) : [target];

  for (const name of names) {
    const selector = SECTIONS[name];
    await page.goto('https://i.zhaopin.com/resume/', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);

    const clicked = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return true;
    }, selector);
    if (!clicked) {
      console.log(`\n=== ${name}: 编辑按钮未找到 ===`);
      continue;
    }
    await page.waitForTimeout(2500);

    const report = await page.evaluate(
      async ({ scriptSource, resume }) => {
        window.GM_getValue = () => '';
        window.GM_setValue = () => {};
        window.GM_registerMenuCommand = () => {};
        eval(scriptSource);
        const cv = window.__cvAutofill.normalizeCv(resume);
        const r = await window.__cvAutofill.fillForm(cv);
        // 读出所有非空输入做验证
        const values = Array.from(document.querySelectorAll('input, textarea'))
          .filter((e) => e.value && e.type !== 'hidden')
          .map((e) => ({
            placeholder: (e.placeholder || '').slice(0, 15),
            id: e.id,
            value: e.value.slice(0, 30),
          }));
        return { report: r, values };
      },
      { scriptSource: USERSCRIPT, resume: RESUME }
    );

    console.log(`\n=== ${name} 填充报告 ===`);
    console.log('filled:', JSON.stringify(report.report.filled));
    console.log('skipped:', JSON.stringify(report.report.skipped));
    console.log('非空字段值:', JSON.stringify(report.values, null, 1));
    await page.screenshot({ path: path.join(__dirname, `zhaopin-fill-${name}.png`), fullPage: false });
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
