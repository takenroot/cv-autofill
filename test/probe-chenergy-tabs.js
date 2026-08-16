// 国能招聘:逐模块 URL 转储字段(服务端渲染多页应用)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const BASE = 'https://zhaopin.chnenergy.com.cn';

const MODULES = [
  ['教育经历', '/resume/eduList'],
  ['资格证书', '/resume/qualiList'],
  ['工作经历', '/resume/workList'],
  ['家庭成员', '/resume/familyList'],
  ['取得成果', '/resume/eidtAchiev'],
  ['奖惩情况', '/resume/eidtReward'],
  ['爱好特长', '/resume/eidtHobby'],
  ['自我评价', '/resume/eidtSelfEvaluate'],
  ['电子附件', '/resume/certList'],
  ['首选考试城市', '/resume/editFacePlace'],
];

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'cookies', filename), 'utf8'));
  return raw
    .filter((c) => c.name)
    .map((c) => ({
      name: c.name, value: c.value,
      domain: c.domain?.startsWith('.') ? c.domain : '.' + c.domain,
      path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly, secure: !!c.secure,
      sameSite: ['Strict', 'Lax', 'None'].includes(c.sameSite) ? c.sameSite : 'Lax',
    }));
}

async function dump(page, tag) {
  const d = await page.evaluate(() => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const labelOf = (el) => {
      const item = el.closest('tr, li, [class*="row"], [class*="field"], [class*="item"]');
      const lab = item?.querySelector('[class*="label"], label, th')?.innerText?.trim();
      if (lab) return lab.replace(/\s+/g, ' ').slice(0, 30);
      // 表格布局:label 常在前一个 td
      const td = el.closest('td');
      const prev = td?.previousElementSibling;
      return (prev?.innerText || '').replace(/\s+/g, ' ').slice(0, 30);
    };
    const rows = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .map((el) => [el.tagName.toLowerCase() + ':' + el.type, el.id || el.name, el.placeholder, labelOf(el)].filter(Boolean).join(' | '));
    // 列表页的"新增/添加"按钮 + 表格头(已有条目的列名也是字段信息)
    const ths = Array.from(document.querySelectorAll('th')).map((t) => t.innerText.trim()).filter(Boolean).slice(0, 15);
    const addBtns = Array.from(document.querySelectorAll('a, button, input[type="button"]'))
      .filter((e) => e.offsetParent && /添加|新增/.test(e.innerText || e.value || ''))
      .map((e) => (e.innerText || e.value || '').trim()).slice(0, 5);
    return { rows, ths, addBtns };
  });
  console.log(`\n### ${tag}`);
  if (d.ths.length) console.log('  表头: ' + d.ths.join(' | '));
  if (d.addBtns.length) console.log('  按钮: ' + d.addBtns.join(' | '));
  d.rows.forEach((r) => console.log('  ' + r));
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
  await context.addCookies(loadCookiesFile('chenergy.json'));
  const page = await context.newPage();

  for (const [name, url] of MODULES) {
    await page.goto(BASE + url, { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await dump(page, name);
  }

  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
