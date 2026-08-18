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

function loadCookiesFile(filename) {
  const file = path.join(COOKIES_DIR, filename);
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

      const formItem = el.closest('.ant-form-item, .form-item, [class*="form-item"]');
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

async function probeZhaopin(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('zhaopin-v2.json'));

  const page = await context.newPage();
  const result = { pages: [] };

  const urls = [
    'https://www.zhaopin.com/',
    'https://i.zhaopin.com/resume',
    'https://i.zhaopin.com/resume/',
  ];

  for (const url of urls) {
    try {
      const res = await page.goto(url, { timeout: 20000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
      const fields = await extractFields(page);
      result.pages.push({
        url,
        status: res.status(),
        finalUrl: page.url(),
        title: await page.title(),
        fieldCount: fields.length,
        fields,
      });
    } catch (err) {
      result.pages.push({ url, error: err.message });
    }
  }

  await context.close();
  return result;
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

  const result = await probeZhaopin(browser);
  await browser.close();

  const outFile = path.join(__dirname, 'probe-zhaopin-result.json');
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2));

  for (const p of result.pages) {
    if (p.error) {
      console.log(`❌ ${p.url}: ${p.error}`);
    } else {
      console.log(`✅ ${p.url} -> ${p.finalUrl} (${p.status}, "${p.title}", ${p.fieldCount} fields)`);
      if (p.fieldCount > 0 && p.fieldCount < 30) {
        console.log(JSON.stringify(p.fields, null, 2));
      }
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});