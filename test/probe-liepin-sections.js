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

async function probeSection(page, sectionName, url) {
  try {
    await page.goto(url, { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);

    // 检查是否为空态（没有字段时尝试点击"添加"按钮）
    const fields = await extractFields(page);
    if (fields.length === 0) {
      // 尝试用 evaluate 直接点击添加按钮，绕过 visibility 检查
      const clicked = await page.evaluate(() => {
        const addTexts = ['添加', '新增', '添加工作经历', '添加项目经历', '添加教育经历', '添加技能', '添加语言能力'];
        for (const text of addTexts) {
          const el = Array.from(document.querySelectorAll('span, button, a, div'))
            .find((el) => el.innerText?.trim().includes(text));
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            return true;
          }
        }
        return false;
      });
      if (clicked) {
        await page.waitForTimeout(2000);
      }
    }

    // 再次检查字段
    const fields2 = await extractFields(page);

    // 如果还是没有字段，尝试点击已有的"编辑"按钮
    if (fields2.length === 0) {
      const editClicked = await page.evaluate(() => {
        // 尝试找到并点击右侧的"编辑"文本
        const allElements = Array.from(document.querySelectorAll('*'));
        for (const el of allElements) {
          if (el.innerText?.trim() === '编辑' && el.children.length === 0) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            return true;
          }
        }
        return false;
      });
      if (editClicked) {
        await page.waitForTimeout(2000);
      }
    }

    const fields3 = await extractFields(page);
    console.log(`\n=== ${sectionName} ===`);
    console.log('URL:', page.url());
    console.log('fields:', JSON.stringify(fields3, null, 2));
    await page.screenshot({ path: path.join(__dirname, `liepin-${sectionName}.png`), fullPage: false });
    return fields3;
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

  await context.addCookies(loadCookiesFile('liepin.json'));

  const page = await context.newPage();

  const sections = [
    { name: 'basicInfo', url: 'https://c.liepin.com/resume/edit?editType=basicInfo' },
    { name: 'jobIntention', url: 'https://c.liepin.com/resume/edit?editType=jobIntention' },
    { name: 'experience', url: 'https://c.liepin.com/resume/edit?editType=experience' },
    { name: 'project', url: 'https://c.liepin.com/resume/edit?editType=project' },
    { name: 'education', url: 'https://c.liepin.com/resume/edit?editType=education' },
    { name: 'language', url: 'https://c.liepin.com/resume/edit?editType=language' },
    { name: 'skill', url: 'https://c.liepin.com/resume/edit?editType=skill' },
  ];

  for (const s of sections) {
    await probeSection(page, s.name, s.url);
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});