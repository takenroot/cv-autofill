// 扩展 content script 全链路测试:mock chrome.storage → 注入 content.js → 点浮动按钮 → 验证填充
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const CONTENT_JS = fs.readFileSync(path.join(__dirname, '../extension/content/content.js'), 'utf8');
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, 'resume/resume-data.json'), 'utf8'));
const DOM_FILE = path.join(__dirname, 'dom/boss/BOSS直聘_工作经历(2026_8_12 18：47：32).html');

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const page = await browser.newPage();
  await page.goto('file://' + DOM_FILE);
  await page.waitForTimeout(1200);

  // mock chrome.storage(扩展环境里这是原生 API)
  await page.evaluate((resume) => {
    window.chrome = {
      storage: {
        local: {
          get: async (key) => ({ [key]: JSON.stringify(resume) }),
          set: async () => {},
          remove: async () => {},
        },
      },
    };
    window.__cvAutofillHostname = 'www.zhipin.com';
  }, RESUME);

  let alertText = '';
  page.on('dialog', async (d) => {
    alertText = d.message();
    await d.accept();
  });

  await page.addScriptTag({ content: CONTENT_JS });
  await page.waitForTimeout(500);

  // 点真实浮动按钮(完整 UI 路径)
  await page.click('#cv-autofill-btn');
  await page.waitForTimeout(3000);

  const values = await page.evaluate(() => ({
    company: document.querySelector('input[placeholder*="华品博睿"]')?.value,
    dates: Array.from(document.querySelectorAll('input[placeholder="选择在职时间"]')).map((e) => e.value),
  }));

  console.log('alert:', alertText);
  console.log('values:', JSON.stringify(values));

  const ok =
    alertText.includes('已填充') &&
    values.company?.includes('乾岳驭空') &&
    values.dates[0] === '2025-08';
  if (!ok) {
    console.log('❌ Extension content test failed');
    process.exit(1);
  }
  console.log('✅ Extension content test passed');
  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
