// 国能招聘(chnenergy)简历字段抽取:登录态打开 editResume → 转储各 Tab/模块字段
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw
    .filter((c) => c.name) // 过滤导出产生的空名 cookie
    .map((c) => {
      const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'Lax';
      delete c.storeId;
      let domain = c.domain;
      if (domain && !domain.startsWith('.')) domain = '.' + domain;
      return {
        name: c.name, value: c.value, domain, path: c.path || '/',
        expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
        httpOnly: !!c.httpOnly, secure: !!c.secure, sameSite,
      };
    });
}

async function extractFields(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const labelOf = (el) => {
      const texts = [];
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) texts.push(l.innerText.trim());
      }
      const item = el.closest('[class*="form-item"], [class*="formItem"], [class*="el-form-item"], tr, li, [class*="row"], [class*="field"]');
      if (item) {
        const lab = item.querySelector('[class*="label"], label, th, [class*="title"]');
        if (lab) texts.push(lab.innerText.trim());
      }
      return texts.filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 50);
    };
    return Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .map((el) => [el.tagName.toLowerCase() + ':' + el.type, el.id, el.name, el.placeholder, labelOf(el)].filter(Boolean).join(' | '));
  });
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('chenergy.json'));
  const page = await context.newPage();

  await page.goto('https://zhaopin.chnenergy.com.cn/resume/editResume?type=1', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  console.log('url:', page.url(), '| title:', await page.title());

  // 页面结构文本
  const bodyText = await page.evaluate(() => document.body?.innerText || '');
  console.log('--- 页面文本(前1500字) ---');
  console.log(bodyText.slice(0, 1500));

  // Tab/模块导航
  console.log('\n--- Tab/模块入口 ---');
  const tabs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('[class*="tab"], [class*="Tab"], [class*="menu"] li, [class*="nav"] a, [class*="step"]'))
      .filter((e) => e.offsetParent && (e.innerText || '').trim().length > 0 && (e.innerText || '').trim().length < 15)
      .map((e) => e.innerText.trim().replace(/\n/g, ' '))
      .filter((v, i, a) => a.indexOf(v) === i)
      .slice(0, 30);
  });
  console.log(tabs.join(' | '));

  console.log('\n--- 当前可见字段 ---');
  const fields = await extractFields(page);
  fields.forEach((f) => console.log('  ' + f));

  await page.screenshot({ path: path.join(__dirname, 'chenergy-resume.png'), fullPage: true });
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
