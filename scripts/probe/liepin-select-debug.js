// 调试 antd Select：逐步操作 rc_select_0（学校），dump 下拉 DOM
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const COOKIES_DIR = path.join(__dirname, 'cookies');

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(COOKIES_DIR, filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
    delete c.storeId;
    let domain = c.domain;
    if (domain && !domain.startsWith('.')) domain = '.' + domain;
    return {
      name: c.name, value: c.value, domain, path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly, secure: !!c.secure, sameSite,
    };
  });
}

async function clickSectionEdit(page, editType) {
  await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const count = await page.evaluate(() => document.querySelectorAll('span.action-edit').length);
  for (let i = 0; i < count; i++) {
    await page.evaluate((index) => {
      const btns = document.querySelectorAll('span.action-edit');
      btns[index].scrollIntoView({ block: 'center' });
      btns[index].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, i);
    await page.waitForTimeout(2500);
    if (page.url().includes(`editType=${editType}`)) return true;
    await page.goto('https://c.liepin.com/resume/edit', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
  }
  return false;
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('liepin.json'));
  const page = await context.newPage();

  await clickSectionEdit(page, 'eduExp');
  console.log('已进入:', page.url());

  // Step 1: 检查 rc_select_0 的 DOM 结构
  const structure = await page.evaluate(() => {
    const el = document.querySelector('#rc_select_0');
    const wrapper = el?.closest('.ant-select');
    return {
      found: !!el,
      inputType: el?.type,
      wrapperClass: wrapper?.className,
      wrapperHTML: wrapper?.outerHTML?.slice(0, 500),
    };
  });
  console.log('\n=== Step 1: 结构 ===');
  console.log(JSON.stringify(structure, null, 2));

  // Step 2: mousedown 打开下拉，dump body 末尾新增的 DOM
  await page.evaluate(() => {
    const el = document.querySelector('#rc_select_0');
    const wrapper = el.closest('.ant-select');
    wrapper.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.focus();
  });
  await page.waitForTimeout(800);
  const afterOpen = await page.evaluate(() => {
    const dropdowns = Array.from(document.querySelectorAll('.ant-select-dropdown'));
    return {
      dropdownCount: dropdowns.length,
      dropdowns: dropdowns.map((d) => ({
        className: d.className,
        visible: d.getBoundingClientRect().height > 0,
        html: d.innerHTML.slice(0, 600),
      })),
    };
  });
  console.log('\n=== Step 2: mousedown 后 ===');
  console.log(JSON.stringify(afterOpen, null, 2));

  // Step 3: 输入关键词，看选项是否出现
  await page.evaluate(() => {
    const el = document.querySelector('#rc_select_0');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, '内蒙古');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(1500);
  const afterType = await page.evaluate(() => {
    const dropdowns = Array.from(document.querySelectorAll('.ant-select-dropdown'));
    const options = Array.from(document.querySelectorAll('.ant-select-item-option, .ant-select-item'));
    return {
      inputValue: document.querySelector('#rc_select_0')?.value,
      dropdownCount: dropdowns.length,
      visibleDropdowns: dropdowns.filter((d) => d.getBoundingClientRect().height > 0).length,
      optionCount: options.length,
      optionTexts: options.slice(0, 8).map((o) => ({ class: o.className.slice(0, 50), text: o.textContent?.slice(0, 30) })),
      bodyTailHTML: document.body.innerHTML.slice(-1500),
    };
  });
  console.log('\n=== Step 3: 输入"内蒙古"后 ===');
  console.log(JSON.stringify(afterType, null, 2));

  // Step 4: 复现 fillForm 前置步骤（先填日期），再 fillAntSelect
  const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../prototype/cv-autofill.user.js'), 'utf8');
  const step4 = await page.evaluate(async (scriptSource) => {
    window.GM_getValue = () => '';
    window.GM_setValue = () => {};
    window.GM_registerMenuCommand = () => {};
    eval(scriptSource);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;

    // 模拟 fillForm 先填开始/结束时间
    const dateInputs = Array.from(document.querySelectorAll('input[type="text"]')).filter((e) =>
      /时间/.test(e.placeholder || '')
    );
    const dateLog = [];
    for (const [i, d] of dateInputs.entries()) {
      d.focus();
      setter.call(d, i === 0 ? '2023年09月' : '2025年07月');
      d.dispatchEvent(new Event('input', { bubbles: true }));
      d.dispatchEvent(new Event('change', { bubbles: true }));
      d.blur();
      dateLog.push({ placeholder: d.placeholder, value: d.value });
      await sleep(200);
    }

    // 再填学校
    const el = document.querySelector('#rc_select_0');
    const ok = await window.__cvAutofill.fillAntSelect(el, '河套学院');
    const options = Array.from(document.querySelectorAll('.ant-select-item-option'));
    const pickerPanels = Array.from(document.querySelectorAll('.ant-picker-dropdown')).map((p) => ({
      class: p.className.slice(0, 60),
      visible: p.getBoundingClientRect().height > 0,
    }));
    return {
      dateLog,
      fillResult: ok,
      optionCount: options.length,
      optionTexts: options.slice(0, 6).map((o) => o.textContent?.slice(0, 40)),
      pickerPanels,
      selectedText: el.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent ?? null,
      inputValue: el.value,
    };
  }, USERSCRIPT);
  console.log('\n=== Step 4: 日期→fillAntSelect("河套学院") ===');
  console.log(JSON.stringify(step4, null, 2));

  await page.screenshot({ path: path.join(__dirname, 'liepin-select-debug.png') });
  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
