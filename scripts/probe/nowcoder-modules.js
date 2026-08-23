// scripts/probe/nowcoder-modules.js
// (迁移自 test/cdp-nowcoder-modules.js,2026-08-23)
//
// dump 牛客简历编辑页 7 个模块的字段结构
// 关键观察：zhiyeapp 使用 inline edit（不是 dialog）—— 点"编辑"后卡片变成可编辑状态
// 所以 dump 直接读卡片内的 input/textarea/select，不依赖 dialog wrapper

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CDP_URL = 'http://localhost:9222';
const EDIT_URL = 'https://www.zhiyeapp.com/cv/edit?uuid=QmB_8H5EgrAnhPKGlSqWng%3D%3D';
// test/cookies/ 和 test/probes/ 是本地工作目录(公开仓库不含,见 AGENTS.md §公开仓库 vs 本地工作目录)
// ROOT 从 scripts/probe/ 上溯两级到仓库根
const ROOT = path.join(__dirname, '..', '..');
const COOKIES_PATH = path.join(ROOT, 'test/cookies/nowcoder.json');
const PROBE_OUT = path.join(ROOT, 'test/probes/nowcoder-cdp-modules.json');

const MODULES = [
  { name: '基本信息', cls: '.base.module', mode: 'edit' },
  { name: '教育背景', cls: '.edu.module', mode: 'edit' },
  { name: '在校经历', cls: '.edu-experience.module', mode: 'add' },
  { name: '工作经历', cls: '.work.module', mode: 'add' },
  { name: '项目经历', cls: '.project.module', mode: 'add' },
  { name: '技能熟练度', cls: '.skill.module', mode: 'edit' },
  { name: '求职意向', cls: '.target.module', mode: 'edit' }
];

async function dumpCard(page, cls) {
  return await page.evaluate((sel) => {
    const card = document.querySelector(sel);
    if (!card) return { error: 'no-card' };
    // 找卡片内的 form-item 单元（一个字段对应一个 form-item）
    const items = Array.from(card.querySelectorAll('.el-form-item, .form-item, [class*=form-item]'));
    const fields = items.map(item => {
      const labelEl = item.querySelector('.el-form-item__label, [class*=label]:not([class*=placeholder])');
      const input = item.querySelector('input, textarea, select');
      const label = labelEl ? labelEl.innerText.trim() : '';
      return {
        label,
        tag: input ? input.tagName.toLowerCase() : '',
        type: input ? (input.getAttribute('type') || '') : '',
        placeholder: input ? (input.getAttribute('placeholder') || '') : '',
        visible: input ? (getComputedStyle(input).display !== 'none') : false
      };
    });
    // 兜底：直接收集 input（即使没 form-item 包装）
    const inputs = Array.from(card.querySelectorAll('input, textarea, select'))
      .filter(el => el.type !== 'hidden' && el.type !== 'file' && getComputedStyle(el).display !== 'none')
      .filter(el => !fields.some(f => f.placeholder === (el.getAttribute('placeholder') || '')));
    for (const inp of inputs) {
      fields.push({
        label: '',
        tag: inp.tagName.toLowerCase(),
        type: inp.getAttribute('type') || '',
        placeholder: inp.getAttribute('placeholder') || '',
        visible: true
      });
    }
    // 卡片内 buttons（识别"保存"/"取消"/"添加"等）
    const buttons = Array.from(card.querySelectorAll('button.el-button')).map(b => (b.innerText || '').trim());
    return { fields, buttons, itemCount: items.length };
  }, cls);
}

async function clickBtn(page, cls, mode) {
  // hover 让按钮可见
  await page.hover(cls);
  await page.waitForTimeout(800);

  // 找按钮坐标 + mouse click
  const rect = await page.evaluate(({ sel, mode }) => {
    const card = document.querySelector(sel);
    if (!card) return null;
    const btns = Array.from(card.querySelectorAll('button.el-button')).filter(b => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    const target = mode === 'edit' ? btns.find(b => (b.innerText || '').trim() === '编辑') : btns.find(b => (b.innerText || '').trim() === '新增');
    if (!target) return null;
    const r = target.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, { sel: cls, mode });

  if (!rect) return { ok: false, reason: 'no-btn' };
  await page.mouse.move(rect.x, rect.y);
  await page.waitForTimeout(200);
  await page.mouse.click(rect.x, rect.y);
  await page.waitForTimeout(3000);
  return { ok: true, rect };
}

(async () => {
  const injectCookies = process.argv.includes('--inject-cookies');

  const browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  const page = await ctx.newPage();

  if (injectCookies && fs.existsSync(COOKIES_PATH)) {
    const cookies = JSON.parse(fs.readFileSync(COOKIES_PATH, 'utf8'));
    const normalized = cookies.map(c => ({
      name: c.name, value: c.value, domain: c.domain, path: c.path || '/',
      expires: c.expirationDate || -1, httpOnly: !!c.httpOnly, secure: !!c.secure
    }));
    await ctx.addCookies(normalized);
    console.log('[probe] injected', normalized.length, 'cookies');
  }

  await page.goto(EDIT_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(4000);
  console.log('[probe] page loaded');

  const allDumps = {};
  for (const modInfo of MODULES) {
    console.log('\n=== ' + modInfo.name + ' (' + modInfo.mode + ') ===');
    const clickResult = await clickBtn(page, modInfo.cls, modInfo.mode);
    console.log('  click:', JSON.stringify(clickResult));

    // dump 卡片内字段
    const dump = await dumpCard(page, modInfo.cls);
    console.log('  fields=' + (dump.fields ? dump.fields.length : 'err') + ' buttons=' + (dump.buttons ? dump.buttons.join('/') : ''));
    if (dump.fields) {
      for (const f of dump.fields) {
        console.log('    [' + f.tag + ':' + f.type + '] label="' + f.label + '" ph="' + f.placeholder + '"');
      }
    } else {
      console.log('  err:', JSON.stringify(dump));
    }
    allDumps[modInfo.name] = dump;

    // 关闭 / 还原（点取消）
    await page.evaluate((sel) => {
      const card = document.querySelector(sel);
      if (!card) return;
      const btns = Array.from(card.querySelectorAll('button.el-button')).filter(b => {
        const t = (b.innerText || '').trim();
        return /^(取消|取消编辑|关闭|完成|保存)$/.test(t);
      });
      if (btns.length) btns[0].click();
    }, modInfo.cls);
    await page.waitForTimeout(1500);
  }

  // 持久化（剥除 value，仅结构）
  const structure = {};
  for (const [mod, dump] of Object.entries(allDumps)) {
    if (dump && dump.fields) {
      structure[mod] = {
        fields: dump.fields,
        buttons: dump.buttons || []
      };
    } else {
      structure[mod] = dump;
    }
  }
  fs.mkdirSync(path.dirname(PROBE_OUT), { recursive: true });
  fs.writeFileSync(PROBE_OUT, JSON.stringify(structure, null, 2));
  console.log('\n[saved]', PROBE_OUT);

  await page.close();
  await browser.close();
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
