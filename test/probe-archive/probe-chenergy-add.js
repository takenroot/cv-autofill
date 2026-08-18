// 国能招聘:点开各列表页"新增"弹层转储输入字段 + 社招个人信息变体
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const BASE = 'https://zhaopin.chnenergy.com.cn';

const PAGES = [
  ['教育经历-新增', '/resume/eduList'],
  ['资格证书-新增', '/resume/qualiList'],
  ['工作经历-新增', '/resume/workList'],
  ['家庭成员-新增', '/resume/familyList'],
];

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
  return raw
    .filter((c) => c.name)
    .map((c) => ({
      name: c.name, value: c.value,
      domain: c.domain?.startsWith('.') ? c.domain : '.' + c.domain,
      path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly, secure: !!c.secure,
      sameSite: ['Strict', 'Lax', 'None'].includes(c.sameSite) ? c.sameSite : 'Lax',
    }));
}

async function dumpDialog(page, tag) {
  const d = await page.evaluate(() => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    // 弹层通常是最后出现的可见 div 层
    const layers = Array.from(document.querySelectorAll('[class*="layer"], [class*="dialog"], [class*="pop"], [class*="modal"], form'))
      .filter((e) => isVisible(e) && e.querySelectorAll('input, select, textarea').length > 0);
    const root = layers[layers.length - 1] || document.body;
    const labelOf = (el) => {
      const item = el.closest('tr, li, [class*="row"], [class*="item"], p, div');
      const lab = item?.querySelector('[class*="label"], label, th, span')?.innerText?.trim();
      const td = el.closest('td');
      const prev = td?.previousElementSibling;
      return ((lab || prev?.innerText || '') + '').replace(/\s+/g, ' ').slice(0, 30);
    };
    return Array.from(root.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .map((el) => [el.tagName.toLowerCase() + ':' + el.type, el.id || el.name, el.placeholder, labelOf(el)].filter(Boolean).join(' | '));
  });
  console.log(`\n### ${tag}`);
  d.forEach((r) => console.log('  ' + r));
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

  for (const [name, url] of PAGES) {
    await page.goto(BASE + url, { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('a, button, input')).find((e) => e.offsetParent && /^(新增|添加)/.test((e.innerText || e.value || '').trim()));
      if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(2000);
    await dumpDialog(page, name);
  }

  // 社招个人信息变体
  await page.goto(BASE + '/resume/editResume?type=1#resume_base3', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('a')).find((e) => (e.innerText || '').trim() === '社招');
    if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(2500);
  await dumpDialog(page, '个人信息-社招');

  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
