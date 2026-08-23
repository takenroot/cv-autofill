const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');

function loadCookies(name) {
  const file = path.join(COOKIES_DIR, `${name}.json`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
    return {
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly,
      secure: !!c.secure,
      sameSite,
    };
  });
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--window-size=1280,900',
      '--lang=zh-CN,zh',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookies('zhaopin'));

  const page = await context.newPage();
  await page.goto('https://passport.zhaopin.com/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  console.log('登录态检查页:', page.url(), await page.title());
  await page.screenshot({ path: path.join(__dirname, 'zhaopin-passport.png'), fullPage: true });

  // 检查登录态
  const loginStatus = await page.evaluate(() => {
    return {
      username: document.querySelector('[class*="userName"], [class*="username"]')?.innerText || '',
      bodyText: document.body.innerText.slice(0, 500),
      logoutLinks: Array.from(document.querySelectorAll('a, button'))
        .filter((el) => /退出|登录|登出|logout/i.test(el.innerText))
        .map((el) => ({ text: el.innerText, href: el.href || '' })),
    };
  });
  console.log('登录状态:', JSON.stringify(loginStatus, null, 2));

  // 尝试访问简历页（点击简历相关链接）
  await page.goto('https://i.zhaopin.com/resume/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  console.log('\n访问 i.zhaopin.com/resume/:', page.url(), await page.title());
  await page.screenshot({ path: path.join(__dirname, 'zhaopin-i-resume.png'), fullPage: true });

  const fields = await page.evaluate(() => {
    const isVisible = (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    return Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => {
        const type = el.type;
        return type !== 'hidden' && type !== 'submit' && type !== 'button' && type !== 'image' && isVisible(el);
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.type,
        id: el.id,
        name: el.name,
        placeholder: el.placeholder,
        value: el.value?.slice(0, 30) || '',
      }));
  });
  console.log('fields:', JSON.stringify(fields, null, 2));

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});