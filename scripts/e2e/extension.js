// 扩展 content script 全链路测试:mock chrome.storage → 注入 content.js → 点浮动按钮 → 验证填充
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const CONTENT_JS = fs.readFileSync(path.join(__dirname, '../../extension/content/content.js'), 'utf8');
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/resume/resume-data.json'), 'utf8'));
const DOM_FILE = path.join(__dirname, '../../test/dom/boss/BOSS直聘_工作经历(2026_8_12 18：47：32).html');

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
    window.__cvAutofillPath = '/web/geek/resume'; // file:// 页面 pathname 不是简历页,伪装绕过 URL 过滤(决策#4)
  }, RESUME);

  await page.addScriptTag({ content: CONTENT_JS });
  await page.waitForTimeout(500);

  // 点真实浮动按钮(完整 UI 路径)
  await page.click('#cv-autofill-btn');
  await page.waitForTimeout(3000);

  const values = await page.evaluate(() => ({
    company: document.querySelector('input[placeholder*="华品博睿"]')?.value,
    dates: Array.from(document.querySelectorAll('input[placeholder="选择在职时间"]')).map((e) => e.value),
  }));

  // 报告浮层(替代 alert,Boss 杀 DevTools 后页面内唯一可见报告)
  const panel = await page.evaluate(() => {
    const el = document.getElementById('cv-autofill-report');
    return el ? el.innerText : null;
  });

  console.log('panel:', panel ? panel.slice(0, 120).replace(/\n/g, ' | ') : '(missing)');
  console.log('values:', JSON.stringify(values));

  const ok =
    panel?.includes('已填充') &&
    panel?.includes('手动处理') &&
    values.company?.includes('乾岳驭空') &&
    values.dates[0] === '2025-08';
  console.log(ok ? '✅ Extension content test passed' : '❌ Extension content test failed');

  // 场景 2:自动填充开关打开时,不点按钮也应自动填
  const page2 = await browser.newPage();
  await page2.goto('file://' + DOM_FILE);
  await page2.waitForTimeout(1200);
  await page2.evaluate((resume) => {
    window.chrome = {
      storage: {
        local: {
          get: async (key) => {
            if (key === 'cv_json') return { cv_json: JSON.stringify(resume) };
            if (key === 'cv_autofill_auto') return { cv_autofill_auto: true };
            return { [key]: undefined };
          },
          set: async () => {},
          remove: async () => {},
        },
      },
    };
    window.__cvAutofillHostname = 'www.zhipin.com';
    window.__cvAutofillPath = '/web/geek/resume'; // file:// 页面 pathname 不是简历页,伪装绕过 URL 过滤(决策#4)
    // 夹具自带用户已保存的数据,先清空才能模拟"空表单等填充"(否则门控正确跳过,测试空转)
    document.querySelectorAll('input, textarea').forEach((el) => {
      if (el.type !== 'hidden' && el.type !== 'checkbox') el.value = '';
    });
  }, RESUME);
  await page2.addScriptTag({ content: CONTENT_JS });
  // 夹具是静态页面,注入后没有 DOM 变化,MutationObserver 不会触发 —— 人为制造一次变动模拟"面板打开"
  await page2.evaluate(() => {
    const bump = document.createElement('div');
    document.body.appendChild(bump);
    bump.remove();
  });
  await page2.waitForTimeout(4500); // 等 MutationObserver debounce + 填充
  const auto = await page2.evaluate(() => ({
    company: document.querySelector('input[placeholder*="华品博睿"]')?.value,
    panel: !!document.getElementById('cv-autofill-report'),
  }));
  console.log('auto-fill company:', auto.company, '| panel:', auto.panel);
  const ok2 = auto.company?.includes('乾岳驭空') && auto.panel;
  console.log(ok2 ? '✅ Auto-fill test passed' : '❌ Auto-fill test failed');

  await browser.close();
  process.exit(ok && ok2 ? 0 : 1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
