// 公考雷达:点开各模块的编辑/新增弹层,转储字段
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw.map((c) => {
    const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'Lax';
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

async function dumpVisibleForm(page, tag) {
  const dump = await page.evaluate(() => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    // 找最后出现的可见弹层;没有就用全页
    const dlgs = Array.from(document.querySelectorAll('[class*="dialog"], [class*="modal"], [class*="pop"], [class*="layer"]')).filter((e) => isVisible(e) && e.innerText.length < 3000);
    const root = dlgs[dlgs.length - 1] || document.body;
    const rows = [];
    root.querySelectorAll('input, textarea, select').forEach((el) => {
      if (['hidden', 'submit', 'button', 'image'].includes(el.type) || !isVisible(el)) return;
      const item = el.closest('[class*="item"], [class*="row"], li, [class*="field"]');
      const lab = item?.querySelector('[class*="label"], label')?.innerText?.trim();
      rows.push([el.tagName.toLowerCase() + ':' + el.type, el.placeholder || '', (lab || '').replace(/\s+/g, ' ').slice(0, 25)].filter(Boolean).join(' | '));
    });
    // div 型下拉
    const sels = new Set();
    root.querySelectorAll('[class*="select"], [class*="Select"]').forEach((s) => {
      const t = (s.innerText || '').replace(/\s+/g, ' ').trim();
      if (t && t.length < 30 && !s.querySelector('input')) sels.add('div-select: ' + t);
    });
    return { dlgFound: dlgs.length > 0, rows, sels: [...sels].slice(0, 12), text: root.innerText.replace(/\s+/g, ' ').slice(0, 400) };
  });
  console.log(`\n### ${tag} (dialog: ${dump.dlgFound})`);
  console.log('text:', dump.text);
  dump.rows.forEach((r) => console.log('  ' + r));
  if (dump.sels.length) console.log('  selects: ' + dump.sels.join(' ; '));
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await context.addCookies(loadCookiesFile('leida.json'));
  const page = await context.newPage();

  await page.goto('https://www.gongkaoleida.com/user/profile/index', { timeout: 30000, waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);

  // 1. 工作经验 新增
  await page.evaluate(() => {
    const btn = document.querySelector('.work-experience-add-btn');
    if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(2000);
  await dumpVisibleForm(page, '工作经验-新增');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);

  // 2. 教育经历 切换(看能否新增/编辑)
  await page.evaluate(() => {
    const sw = Array.from(document.querySelectorAll('span, a, div')).find((e) => e.innerText?.trim() === '切换 >' && e.offsetParent);
    if (sw) sw.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(2000);
  await dumpVisibleForm(page, '教育经历-切换');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);

  // 3. 资格证书 picker
  await page.evaluate(() => {
    const cert = Array.from(document.querySelectorAll('[class*="select"], [class*="picker"], input')).find((e) => e.offsetParent && (e.closest('[class*="item"], [class*="row"]')?.innerText || '').includes('资格证书'));
    if (cert) cert.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    if (cert) cert.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(1500);
  const certOpts = await page.evaluate(() => {
    const pop = Array.from(document.querySelectorAll('[class*="pop"], [class*="dropdown"], [class*="panel"]')).filter((e) => e.offsetParent && e.innerText.length < 2000);
    return pop.map((p) => p.innerText.replace(/\s+/g, ' ').slice(0, 300));
  });
  console.log('\n### 资格证书 options-ish:', JSON.stringify(certOpts.slice(0, 3)));
  await page.keyboard.press('Escape');

  await page.screenshot({ path: path.join(__dirname, 'gkld-dialogs.png'), fullPage: false });
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
