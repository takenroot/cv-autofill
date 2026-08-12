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
    delete c.storeId;
    const expires = c.expirationDate ? Math.floor(c.expirationDate) : -1;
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

    if (['at', 'rt', 'sts_sid', 'HMACCOUNT'].includes(c.name)) {
      urlCookies.push({ ...cookie, url: 'https://i.zhaopin.com' });
    }
  }
  await context.addCookies(urlCookies);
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
        id: el.id,
        name: el.name,
        className: el.className?.slice(0, 60) || '',
        placeholder: el.placeholder,
        value: el.value?.slice(0, 30) || '',
        nearbyText: getNearbyText(el),
      }));
  });
}

async function probeSection(page, sectionName, editSelector) {
  try {
    // 先回到简历页
    await page.goto('https://i.zhaopin.com/resume/', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    // 用 evaluate 直接触发 click，绕过 visibility 检查
    const clicked = await page.evaluate((selector) => {
      const el = document.querySelector(selector);
      if (!el) return false;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return true;
    }, editSelector);

    if (!clicked) {
      console.log(`\n=== ${sectionName} FAILED ===`);
      console.log('Element not found');
      return [];
    }

    await page.waitForTimeout(2000);

    const fields = await extractFields(page);
    console.log(`\n=== ${sectionName} ===`);
    console.log('fields:', JSON.stringify(fields, null, 2));
    await page.screenshot({ path: path.join(__dirname, `zhaopin-${sectionName}.png`), fullPage: false });
    return fields;
  } catch (err) {
    console.log(`\n=== ${sectionName} FAILED ===`);
    console.log(err.message);
    return [];
  }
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
  await setAllCookies(context, cookies, 'https://www.zhaopin.com');

  const page = await context.newPage();

  const sections = [
    { name: 'basic-info', selector: '.profile-pre-edit' },
    { name: 'job-intention', selector: '.wanna-edit' },
    { name: 'work-experience', selector: '.job-exp-pre-item-edit' },
    { name: 'project-experience', selector: '.project-exp-pre-item-edit' },
    { name: 'education', selector: '.zp-edit-icon.icon-resume-edit' },
    { name: 'certificate', selector: '.certificate-edit' },
  ];

  for (const s of sections) {
    await probeSection(page, s.name, s.selector);
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});