const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');

function loadCookiesFile(filename) {
  const file = path.join(COOKIES_DIR, filename);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
    // 删除 storeId，Playwright 不支持
    delete c.storeId;
    // expirationDate 是秒级浮点数，Playwright 期望 expires 为秒级整数或 -1
    const expires = c.expirationDate ? Math.floor(c.expirationDate) : -1;
    // Playwright 对 domain 有要求：必须以 . 开头或等于 host
    let domain = c.domain;
    if (domain && !domain.startsWith('.')) {
      domain = '.' + domain;
    }
    return {
      name: c.name,
      value: c.value,
      domain,
      path: c.path || '/',
      expires,
      httpOnly: !!c.httpOnly,
      secure: !!c.secure,
      sameSite,
    };
  });
}

// 关键修复：用 url 方式设置所有 cookies，避免 domain 匹配问题
// at/rt 需要在 i.zhaopin.com 域也设置一份
async function setAllCookies(context, cookies, url) {
  const urlCookies = [];
  for (const c of cookies) {
    const targetUrl = c.domain.includes('i.zhaopin.com') ? 'https://i.zhaopin.com' : url;
    const cookie = {
      name: c.name,
      value: c.value,
      url: targetUrl,
    };
    if (c.sameSite) cookie.sameSite = c.sameSite;
    if (c.secure !== undefined) cookie.secure = c.secure;
    if (c.httpOnly !== undefined) cookie.httpOnly = c.httpOnly;
    if (c.expires !== -1) cookie.expires = c.expires;
    urlCookies.push(cookie);

    // 对登录态关键 cookie，也在 i.zhaopin.com 域设置一份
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

  const cookies = loadCookiesFile('zhaopin-v2.json');
  console.log('cookies to load:', cookies.length);

  // 用 url 方式设置所有 cookies
  await setAllCookies(context, cookies, 'https://www.zhaopin.com');
  console.log(`addCookies succeeded`);

  // 验证 cookies 是否被正确设置
  const cookieJar = await context.cookies('https://www.zhaopin.com');
  const atCookie = cookieJar.find((c) => c.name === 'at');
  console.log('at cookie in jar:', atCookie ? 'FOUND (len=' + atCookie.value.length + ')' : 'NOT FOUND');
  const rtCookie = cookieJar.find((c) => c.name === 'rt');
  console.log('rt cookie in jar:', rtCookie ? 'FOUND (len=' + rtCookie.value.length + ')' : 'NOT FOUND');

  const cookieJarI = await context.cookies('https://i.zhaopin.com');
  const atCookieI = cookieJarI.find((c) => c.name === 'at');
  console.log('at cookie in i.zhaopin.com jar:', atCookieI ? 'FOUND' : 'NOT FOUND');

  const page = await context.newPage();

  // 先访问首页，确认登录态
  await page.goto('https://www.zhaopin.com/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  console.log('\n首页:');
  console.log('URL:', page.url());
  console.log('Title:', await page.title());

  // 检查是否有登录相关元素
  const loginState = await page.evaluate(() => {
    return {
      bodyTextSnippet: document.body.innerText.slice(0, 300),
      hasLoginForm: !!document.querySelector('[class*="login"], [class*="passport"]'),
      hasUserAvatar: !!document.querySelector('[class*="avatar"], [class*="user"]'),
      cookies: document.cookie.split(';').map((c) => c.trim().split('=')[0]),
    };
  });
  console.log('loginState:', JSON.stringify(loginState, null, 2));

  // 再访问简历页
  await page.goto('https://i.zhaopin.com/resume/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  console.log('\n简历页:');
  console.log('URL:', page.url());
  console.log('Title:', await page.title());

  await page.screenshot({ path: path.join(__dirname, 'zhaopin-resume-v2.png'), fullPage: true });
  console.log('Screenshot saved');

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

  // 查找编辑/添加按钮
  const editButtons = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('span, button, a'))
      .filter((el) => {
        const text = el.innerText?.trim();
        return text && /^(编辑|添加|修改|新增)$/i.test(text);
      })
      .map((el) => ({
        text: el.innerText.trim().slice(0, 20),
        tag: el.tagName.toLowerCase(),
        className: el.className?.slice(0, 50) || '',
      }))
      .slice(0, 20);
  });
  console.log('\nedit buttons found:', JSON.stringify(editButtons, null, 2));

  // 尝试点击编辑按钮
  for (const btn of editButtons.slice(0, 5)) {
    try {
      // 先滚动到元素位置，确保可见
      const selector = `.${btn.className.split(' ')[0]}:has-text("${btn.text}")`;
      await page.locator(selector).first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await page.click(selector, { timeout: 3000 });
      await page.waitForTimeout(2000);
      console.log(`\nAfter clicking "${btn.text}" (${btn.className}):`);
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
      await page.screenshot({ path: path.join(__dirname, `zhaopin-edit-${Date.now()}.png`), fullPage: false });
    } catch (err) {
      console.log(`Failed to click "${btn.text}": ${err.message}`);
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});