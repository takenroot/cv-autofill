const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');

const sites = [
  {
    name: 'zhipin',
    urls: [
      'https://www.zhipin.com/',
      'https://www.zhipin.com/web/geek/resume',
      'https://www.zhipin.com/web/geek/jobs',
    ],
  },
  {
    name: 'liepin',
    urls: [
      'https://www.liepin.com/',
      'https://www.liepin.com/cresume/',
      'https://www.liepin.com/zhaopin/',
    ],
  },
  {
    name: 'zhaopin',
    urls: [
      'https://www.zhaopin.com/',
      'https://www.zhaopin.com/my/',
      'https://www.zhaopin.com/resume/',
    ],
  },
];

function loadCookies(name) {
  const file = path.join(COOKIES_DIR, `${name}.json`);
  if (!fs.existsSync(file)) return null;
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

    const getLabel = (el) => {
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) return l.innerText.trim();
      }
      const l = el.closest('label');
      if (l) return l.innerText.trim();
      return '';
    };

    const getGroup = (el) => {
      const fieldset = el.closest('fieldset');
      if (fieldset) {
        const legend = fieldset.querySelector('legend');
        return legend?.innerText.trim() || '';
      }
      const section = el.closest('section, .section, [class*="section"], [class*="block"]');
      if (section) {
        const heading = section.querySelector('h1,h2,h3,h4,h5,h6,.title,.header');
        return heading?.innerText.trim() || '';
      }
      return '';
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
        placeholder: el.placeholder,
        autocomplete: el.getAttribute('autocomplete') || '',
        ariaLabel: el.getAttribute('aria-label') || '',
        label: getLabel(el),
        group: getGroup(el),
        value: el.value?.slice(0, 30) || '',
      }));
  });
}

async function probeSite(browser, site) {
  const cookies = loadCookies(site.name);
  if (!cookies) {
    return { ok: false, name: site.name, error: 'cookies not found' };
  }

  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(cookies);

  const result = { ok: true, name: site.name, pages: [] };

  for (const url of site.urls) {
    const page = await context.newPage();
    try {
      const res = await page.goto(url, { timeout: 20000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2000);
      const fields = await extractFields(page);
      result.pages.push({
        url,
        status: res.status(),
        title: await page.title(),
        finalUrl: page.url(),
        fieldCount: fields.length,
        fields,
      });
    } catch (err) {
      result.pages.push({ url, error: err.message });
    } finally {
      await page.close();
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

  const results = [];
  for (const site of sites) {
    const result = await probeSite(browser, site);
    results.push(result);
  }

  await browser.close();

  const outFile = path.join(__dirname, 'probe-cookies-result.json');
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`Results saved to ${outFile}`);

  // 打印摘要
  for (const r of results) {
    console.log(`\n${r.name}`);
    if (!r.ok) {
      console.log(`  error: ${r.error}`);
      continue;
    }
    for (const p of r.pages) {
      if (p.error) {
        console.log(`  ❌ ${p.url}: ${p.error}`);
      } else {
        console.log(`  ✅ ${p.url} -> ${p.finalUrl} (${p.fieldCount} fields)`);
      }
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
