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

async function findEditLinks(page) {
  return page.evaluate(() => {
    const links = [];
    const allElements = Array.from(document.querySelectorAll('a, span, button, div'));
    for (const el of allElements) {
      const text = el.innerText?.trim();
      if (text === '编辑' && el.children.length === 0) {
        const parent = el.closest('[class*="section"], [class*="block"], [class*="item"], [class*="wrapper"]');
        const parentText = parent?.innerText?.slice(0, 40) || '';
        links.push({
          text,
          parentText,
          className: el.className,
          tag: el.tagName.toLowerCase(),
        });
      }
    }
    return links;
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

  await context.addCookies(loadCookiesFile('liepin.json'));

  const page = await context.newPage();

  // 先打开简历主页
  await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  console.log('=== 简历主页 ===');
  console.log('URL:', page.url());
  console.log('Title:', await page.title());

  // 找到所有"编辑"链接
  const editLinks = await findEditLinks(page);
  console.log('\n编辑链接:', JSON.stringify(editLinks, null, 2));

  // 尝试点击每个编辑链接，看能否进入对应模块
  for (let i = 0; i < Math.min(editLinks.length, 5); i++) {
    const link = editLinks[i];
    try {
      // 回到主页
      await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2000);

      // 用 evaluate 点击
      const clicked = await page.evaluate((index) => {
        const allElements = Array.from(document.querySelectorAll('a, span, button, div'));
        const editButtons = allElements.filter((el) => el.innerText?.trim() === '编辑' && el.children.length === 0);
        if (editButtons[index]) {
          editButtons[index].scrollIntoView({ behavior: 'smooth', block: 'center' });
          editButtons[index].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          return true;
        }
        return false;
      }, i);

      if (!clicked) {
        console.log(`\nEdit ${i}: not found`);
        continue;
      }

      await page.waitForTimeout(2000);

      const fields = await extractFields(page);
      console.log(`\n=== Edit ${i}: ${link.parentText.slice(0, 20)} ===`);
      console.log('URL:', page.url());
      console.log('fields:', JSON.stringify(fields, null, 2));
      await page.screenshot({ path: path.join(__dirname, `liepin-edit-${i}.png`), fullPage: false });
    } catch (err) {
      console.log(`\nEdit ${i} failed: ${err.message}`);
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});