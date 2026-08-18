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

      // ant-design / 常见表单结构
      const formItem = el.closest('.ant-form-item, .form-item, [class*="form-item"]');
      if (formItem) {
        const label = formItem.querySelector('.ant-form-item-label, .form-label, [class*="label"]');
        if (label) texts.push(label.innerText.trim());
      }

      let prev = el.previousElementSibling;
      if (prev) texts.push(prev.innerText?.trim());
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
  await context.addCookies(loadCookies('liepin'));

  const page = await context.newPage();
  await page.goto('https://c.liepin.com/resume/edit?editType=basicInfo', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const fields = await extractFields(page);
  console.log('URL:', page.url());
  console.log('Title:', await page.title());
  console.log('Fields:', JSON.stringify(fields, null, 2));
  await page.screenshot({ path: path.join(__dirname, 'liepin-edit-basic.png'), fullPage: true });

  // 也尝试其他 editType
  const types = ['jobIntention', 'experience', 'project', 'education', 'language', 'skill'];
  for (const type of types) {
    try {
      await page.goto(`https://c.liepin.com/resume/edit?editType=${type}`, { timeout: 30000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2000);
      const fields = await extractFields(page);
      console.log(`\nEditType ${type}: ${fields.length} fields`);
      if (fields.length > 0) {
        console.log(JSON.stringify(fields.slice(0, 5), null, 2));
      }
    } catch (err) {
      console.log(`\nEditType ${type} failed: ${err.message}`);
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
