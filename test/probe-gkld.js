// 公考雷达简历字段抽取:登录态打开 profile 页 → 遍历模块 → 转储字段
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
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

// 抽取当前页所有可见表单字段(label + 控件类型)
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
      const formItem = el.closest('[class*="form-item"], [class*="formItem"], li, [class*="field"], [class*="row"]');
      if (formItem) {
        const lab = formItem.querySelector('[class*="label"], label, [class*="title"]');
        if (lab) texts.push(lab.innerText.trim());
        if (!lab) {
          const first = Array.from(formItem.children).find((c) => c !== el && !c.contains(el) && c.innerText?.trim());
          if (first) texts.push(first.innerText.trim().slice(0, 30));
        }
      }
      return texts.filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 60);
    };
    return Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.type,
        id: el.id || '',
        name: el.name || '',
        placeholder: el.placeholder || '',
        label: labelOf(el),
      }));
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
  await context.addCookies(loadCookiesFile('leida.json'));
  const page = await context.newPage();

  await page.goto('https://www.gongkaoleida.com/user/profile/index', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000); // WAF reload + SPA render
  console.log('url:', page.url(), '| title:', await page.title());

  // 页面正文文本(看模块结构)
  const bodyText = await page.evaluate(() => document.body?.innerText || '');
  console.log('--- 页面文本(前2000字) ---');
  console.log(bodyText.slice(0, 2000));

  console.log('\n--- 当前可见表单字段 ---');
  const fields = await extractFields(page);
  fields.forEach((f) => console.log([f.tag + ':' + f.type, f.id, f.name, f.placeholder, f.label].filter(Boolean).join(' | ')));

  // 找所有"编辑/添加"入口
  console.log('\n--- 编辑/添加入口 ---');
  const buttons = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('button, a, span, div'))
      .filter((e) => e.offsetParent && /^(编辑|添加|新增|完善|\+)/.test((e.innerText || '').trim()) && (e.innerText || '').trim().length < 12)
      .map((e) => ({
        text: e.innerText.trim().replace(/\n/g, ''),
        cls: String(e.className).slice(0, 50),
        sec: (e.closest('section, [class*=module], [class*=card], [class*=block]')?.innerText || '').replace(/\s+/g, ' ').slice(0, 25),
      }))
      .slice(0, 30);
  });
  buttons.forEach((b) => console.log(`"${b.text}" cls="${b.cls}" @ ${b.sec}`));

  await page.screenshot({ path: path.join(__dirname, 'gkld-profile.png'), fullPage: true });
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
