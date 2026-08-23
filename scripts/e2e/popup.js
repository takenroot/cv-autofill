// popup 上传/校验流程测试:有效 JSON、损坏 JSON、结构错误 JSON 三种情况
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const POPUP = path.join(__dirname, '../../extension/popup/popup.html');
const RESUME = path.join(__dirname, '../../test/resume/resume-data.json');

async function run() {
  fs.writeFileSync('/tmp/cv-broken.json', '{ "profile": ');
  fs.writeFileSync('/tmp/cv-badstruct.json', JSON.stringify({ hello: 'world' }));

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();

  // mock chrome.storage(内存版,记录写入)
  await page.addInitScript(() => {
    window.__store = {};
    window.chrome = {
      storage: {
        local: {
          get: async (key) => ({ [key]: window.__store[key] }),
          set: async (obj) => Object.assign(window.__store, obj),
          remove: async (key) => delete window.__store[key],
        },
      },
    };
  });
  await page.goto('file://' + POPUP);

  const results = {};
  // 1. 有效 JSON
  await page.setInputFiles('#file-input', RESUME);
  await page.waitForTimeout(400);
  results.valid = {
    status: await page.textContent('#status'),
    previewVisible: await page.$eval('#preview', (el) => el.classList.contains('show')),
    saved: await page.evaluate(() => !!window.__store.cv_json),
  };
  // 2. 损坏 JSON
  await page.setInputFiles('#file-input', '/tmp/cv-broken.json');
  await page.waitForTimeout(400);
  results.broken = { status: await page.textContent('#status') };
  // 3. 结构错误
  await page.setInputFiles('#file-input', '/tmp/cv-badstruct.json');
  await page.waitForTimeout(400);
  results.badstruct = { status: await page.textContent('#status') };

  console.log(JSON.stringify(results, null, 1));
  const ok =
    results.valid.status.includes('已保存') &&
    results.valid.previewVisible &&
    results.valid.saved &&
    results.broken.status.includes('解析失败') &&
    results.badstruct.status.includes('结构无效');
  console.log(ok ? '✅ Popup test passed' : '❌ Popup test failed');
  await browser.close();
  process.exit(ok ? 0 : 1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
