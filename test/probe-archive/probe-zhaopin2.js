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

async function extractFields(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const getNearbyText = (el) => {
      const texts = [];
      const labelFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
      if (labelFor) texts.push(labelFor.innerText.trim());
      const parentLabel = el.closest('label');
      if (parentLabel) texts.push(parentLabel.innerText.trim());

      const formItem = el.closest('.ant-form-item, .form-item, [class*="form-item"], [class*="formItem"]');
      if (formItem) {
        const label = formItem.querySelector('.ant-form-item-label, .form-label, [class*="label"]');
        if (label) texts.push(label.innerText.trim());
      }

      const parent = el.parentElement;
      if (parent) {
        const first = Array.from(parent.children).find((c) => c !== el && c.innerText?.trim());
        if (first) texts.push(first.innerText.trim());
      }
      return texts.filter(Boolean).join(' | ').slice(0, 80);
    };

    return Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => {
        const type = el.type;
        return type !== 'hidden' && type !== 'submit' && type !== 'button' && type !== 'image' && isVisible(el);
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.type,
        name: el.name,
        id: el.id,
        className: el.className,
        placeholder: el.placeholder,
        value: el.value?.slice(0, 30) || '',
        nearbyText: getNearbyText(el),
      }));
  });
}

async function findResumeLinks(page) {
  return page.evaluate(() => {
    const links = [];
    document.querySelectorAll('a, button').forEach((el) => {
      const text = el.innerText?.trim();
      if (text && /简历|个人中心|我的|resume|profile|投递/i.test(text)) {
        links.push({ text: text.slice(0, 40), href: el.href || '', tag: el.tagName.toLowerCase() });
      }
    });
    return links.slice(0, 20);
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
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(`[console.error] ${msg.text()}`);
  });

  // 访问首页，从导航栏找简历入口
  await page.goto('https://www.zhaopin.com/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  console.log('首页:', page.url(), await page.title());
  console.log('简历相关链接:');
  const links = await findResumeLinks(page);
  for (const l of links) {
    console.log(`  ${l.tag}: "${l.text}" -> ${l.href}`);
  }

  await page.screenshot({ path: path.join(__dirname, 'zhaopin-home.png'), fullPage: true });

  // 尝试点击前几个链接
  for (const link of links.slice(0, 5)) {
    if (!link.href) continue;
    try {
      await page.goto(link.href, { timeout: 20000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2000);
      const fields = await extractFields(page);
      console.log(`\n访问 ${link.href}:`);
      console.log(`  finalUrl: ${page.url()}, title: ${await page.title()}, fields: ${fields.length}`);
      if (fields.length > 0 && fields.length < 50) {
        console.log(JSON.stringify(fields, null, 2));
      }
      await page.screenshot({ path: path.join(__dirname, `zhaopin-${Date.now()}.png`), fullPage: false });
    } catch (err) {
      console.log(`访问 ${link.href} 失败: ${err.message}`);
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});