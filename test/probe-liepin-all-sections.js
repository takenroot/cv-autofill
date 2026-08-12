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
    if (domain && !domain.startsWith('.')) domain = '.' + domain;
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
      const formItem = el.closest('.ant-form-item, [class*="form-item"], [class*="formItem"]');
      if (formItem) {
        const label = formItem.querySelector('.ant-form-item-label, [class*="label"]');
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
        const t = el.type;
        return t !== 'hidden' && t !== 'submit' && t !== 'button' && t !== 'image' && isVisible(el);
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.type,
        id: el.id,
        name: el.name,
        placeholder: el.placeholder,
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
  await context.addCookies(loadCookiesFile('liepin.json'));
  const page = await context.newPage();

  await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  // 收集所有编辑按钮及其所在模块名
  const editButtons = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('span.action-edit'))
      .map((el) => {
        const section = el.closest('[class*="section"], [class*="block"], [class*="item"], [class*="card"], [class*="wrapper"]');
        return {
          sectionText: section?.innerText?.slice(0, 30) || '',
          text: el.innerText?.trim(),
        };
      });
  });
  console.log(`共找到 ${editButtons.length} 个 action-edit 按钮`);
  editButtons.forEach((b, i) => console.log(`  [${i}] "${b.text}" @ ${b.sectionText.replace(/\n/g, ' ')}`));

  const seen = new Set();
  for (let i = 0; i < editButtons.length; i++) {
    await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);

    await page.evaluate((index) => {
      const btns = document.querySelectorAll('span.action-edit');
      if (btns[index]) {
        btns[index].scrollIntoView({ block: 'center' });
        btns[index].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    }, i);
    await page.waitForTimeout(2500);

    const url = page.url();
    const editType = new URL(url).searchParams.get('editType') || '(none)';
    if (seen.has(editType)) continue; // 同类型多段经历只探第一段
    seen.add(editType);

    const fields = await extractFields(page);
    console.log(`\n=== [${i}] ${editButtons[i].sectionText.split('\n')[0]} ===`);
    console.log('URL:', url);
    console.log('fields:', JSON.stringify(fields, null, 2));
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
