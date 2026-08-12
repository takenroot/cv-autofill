const { chromium } = require('playwright');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

const urls = [
  'https://www.zhipin.com/',
  'https://www.liepin.com/',
  'https://www.zhaopin.com/',
  'https://www.51job.com/',
];

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
  });

  for (const url of urls) {
    const page = await browser.newPage();
    try {
      const res = await page.goto(url, { timeout: 15000, waitUntil: 'domcontentloaded' });
      const title = await page.title();
      const finalUrl = page.url();
      const inputs = await page.$$eval('input, textarea, select', (els) =>
        els.slice(0, 30).map((el) => ({
          tag: el.tagName.toLowerCase(),
          type: el.type,
          name: el.name,
          id: el.id,
          placeholder: el.placeholder,
          autocomplete: el.getAttribute('autocomplete'),
          label: document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText?.slice(0, 40) || '',
        }))
      );
      console.log(`\n✅ ${url}`);
      console.log(`   status: ${res.status()}, title: ${title}`);
      console.log(`   finalUrl: ${finalUrl}`);
      console.log(`   visible inputs: ${inputs.length}`);
      if (inputs.length > 0) {
        console.log('   samples:', JSON.stringify(inputs.slice(0, 5), null, 2));
      }
    } catch (err) {
      console.log(`\n❌ ${url}`);
      console.log(`   error: ${err.message}`);
    } finally {
      await page.close();
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
