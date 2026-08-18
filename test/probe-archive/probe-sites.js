const { chromium } = require('playwright');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

const sites = [
  {
    name: 'zhipin',
    url: 'https://www.zhipin.com/',
  },
  {
    name: 'liepin',
    url: 'https://www.liepin.com/',
  },
  {
    name: 'zhaopin',
    url: 'https://www.zhaopin.com/',
  },
];

async function probeSite(browser, site) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  try {
    const res = await page.goto(site.url, {
      timeout: 15000,
      waitUntil: 'domcontentloaded',
    });

    // 滚动到底部触发 lazy load
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(1000);

    const title = await page.title();
    const finalUrl = page.url();

    const fields = await page.evaluate(() => {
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
        const parent = el.parentElement?.parentElement;
        if (parent) {
          const heading = parent.querySelector('h1,h2,h3,h4,h5,h6,legend,.title,.header');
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

    return {
      ok: true,
      name: site.name,
      url: site.url,
      status: res.status(),
      title,
      finalUrl,
      fields,
    };
  } catch (err) {
    return {
      ok: false,
      name: site.name,
      url: site.url,
      error: err.message,
    };
  } finally {
    await page.close();
    await context.close();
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
      '--window-size=1280,800',
      '--lang=zh-CN,zh',
    ],
  });

  const results = [];
  for (const site of sites) {
    const result = await probeSite(browser, site);
    results.push(result);
  }

  await browser.close();

  console.log(JSON.stringify(results, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
