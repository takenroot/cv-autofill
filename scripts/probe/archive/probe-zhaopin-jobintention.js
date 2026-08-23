// 智联求职意向弹层专项探测:关同步弹窗 → 转储意向表单字段 → 逐个点开下拉抓选项
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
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

async function setAllCookies(context, cookies, url) {
  const urlCookies = [];
  for (const c of cookies) {
    const targetUrl = c.domain.includes('i.zhaopin.com') ? 'https://i.zhaopin.com' : url;
    const cookie = { name: c.name, value: c.value, url: targetUrl };
    if (c.sameSite) cookie.sameSite = c.sameSite;
    if (c.secure !== undefined) cookie.secure = c.secure;
    if (c.httpOnly !== undefined) cookie.httpOnly = c.httpOnly;
    if (c.expires !== -1) cookie.expires = c.expires;
    urlCookies.push(cookie);
    if (['at', 'rt', 'sts_sid', 'HMACCOUNT'].includes(c.name)) {
      urlCookies.push({ ...cookie, url: 'https://i.zhaopin.com' });
    }
  }
  await context.addCookies(urlCookies);
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await setAllCookies(context, loadCookiesFile('zhaopin-v2.json'), 'https://www.zhaopin.com');
  const page = await context.newPage();

  await page.goto('https://i.zhaopin.com/resume/', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  // 关掉同步弹窗(可能在编辑按钮点击前就存在)
  await page.evaluate(() => {
    document.querySelectorAll('[class*="close"], .zp-dialog-close, [aria-label="关闭"]').forEach((el) => {
      if (el.offsetParent) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
  });
  await page.waitForTimeout(800);

  // 打开求职意向编辑
  await page.evaluate(() => {
    const el = document.querySelector('.wanna-edit');
    if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(2000);

  // 再关一次(同步弹窗可能此时才弹)
  await page.evaluate(() => {
    document.querySelectorAll('[class*="close"], .zp-dialog-close').forEach((el) => {
      if (el.offsetParent) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
  });
  await page.waitForTimeout(800);

  // 1. 转储意向表单的结构化文本(label + 控件类型)
  const formDump = await page.evaluate(() => {
    const rows = [];
    // 找包含"期望职位"等关键字的表单容器
    const all = document.querySelectorAll('div, section, form');
    let form = null;
    for (const el of all) {
      const t = el.innerText || '';
      if (t.includes('期望职位') && t.includes('薪资') && t.length < 3000 && el.querySelector('input, [class*="select"], [class*="Select"]')) {
        if (!form || el.innerText.length < form.innerText.length) form = el;
      }
    }
    if (!form) return '(form not found)';
    // 逐行输出: 文本行 + 该行的控件
    const walker = form.querySelectorAll('[class*="item"], [class*="row"], [class*="field"], li');
    const seen = new Set();
    for (const row of walker) {
      const text = (row.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const controls = [];
      row.querySelectorAll('input').forEach((i) => controls.push(`input:${i.type}:${i.placeholder || i.value || ''}`));
      row.querySelectorAll('[class*="select"], [class*="Select"], [class*="dropdown"]').forEach((s) => {
        if (s.querySelector('input')) return; // 已计入
        controls.push(`div-select:"${(s.innerText || '').trim().slice(0, 30)}"`);
      });
      rows.push(text + (controls.length ? '  << ' + controls.join(' ; ') : ''));
    }
    return rows.slice(0, 40).join('\n');
  });
  console.log('=== 求职意向表单结构 ===');
  console.log(formDump);

  // 2. 逐个点开下拉,抓选项列表
  console.log('\n=== 下拉选项 ===');
  const dropdowns = await page.evaluate(() => {
    const sels = [];
    document.querySelectorAll('[class*="select"], [class*="Select"]').forEach((el, i) => {
      const t = (el.innerText || '').trim();
      if (el.offsetParent && t.length > 0 && t.length < 40 && /千|全职|兼职|城市|行业|职位|状态/.test(t)) {
        sels.push({ index: i, text: t.replace(/\n/g, ' ') });
      }
    });
    return sels;
  });
  for (const d of dropdowns.slice(0, 8)) {
    await page.evaluate((idx) => {
      const els = document.querySelectorAll('[class*="select"], [class*="Select"]');
      const el = els[idx];
      if (el) el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, d.index);
    await page.waitForTimeout(1200);
    const options = await page.evaluate(() => {
      const popups = document.querySelectorAll('[class*="dropdown"]:not([class*="hidden"]), [class*="option"], [class*="pop"], ul[class*="list"]');
      const texts = new Set();
      popups.forEach((p) => {
        if (p.offsetParent && p.innerText.length < 500) texts.add(p.innerText.replace(/\n+/g, ' / ').trim());
      });
      return [...texts].slice(0, 5);
    });
    console.log(`[${d.index}] "${d.text}" →`, JSON.stringify(options));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }

  await page.screenshot({ path: path.join(__dirname, 'zhaopin-job-intention-v2.png') });
  await browser.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
