// 通用平台 probe: 读 platforms.config.json, 转储表单字段到 test/probes/<platform>.json
// 替代 test/probe-archive/ 里的散装脚本 —— 新平台只需在配置里加条目, 不写新脚本
// 隐私红线: 只采集 tag/type/name/id/placeholder/label/required, 绝不采 el.value
// 用法: node scripts/probe.js <platform>   (platform 为 platforms.config.json 里的 key)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/cookies', filename), 'utf8'));
  return raw
    .filter((c) => c.name) // 过滤导出产生的空名 cookie
    .map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain && !c.domain.startsWith('.') ? '.' + c.domain : c.domain,
      path: c.path || '/',
      expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
      httpOnly: !!c.httpOnly,
      secure: !!c.secure,
      sameSite: ['Strict', 'Lax', 'None'].includes(c.sameSite) ? c.sameSite : 'Lax',
    }));
}

// 页面内转储: 只读结构信息, 不读值
function dumpPage(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const labelOf = (el) => {
      const texts = [];
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) texts.push(l.innerText.trim());
      }
      const item = el.closest('[class*="form-item"], [class*="formItem"], [class*="el-form-item"], tr, li, [class*="row"], [class*="field"], [class*="item"]');
      if (item) {
        const lab = item.querySelector('[class*="label"], label, th, [class*="title"]');
        if (lab) texts.push(lab.innerText.trim());
      }
      const td = el.closest('td');
      const prev = td && td.previousElementSibling;
      if (prev) texts.push(prev.innerText.trim());
      return (texts.filter(Boolean)[0] || '').replace(/\s+/g, ' ').slice(0, 50);
    };
    const requiredOf = (el, label) => {
      if (el.required || el.getAttribute('aria-required') === 'true') return true;
      if (label.includes('*')) return true;
      const item = el.closest('[class*="form-item"], [class*="formItem"], tr, li, [class*="row"], [class*="item"]');
      if (item && (item.className || '').includes('required')) return true;
      if (item && item.querySelector('[class*="required"], .ant-form-item-required')) return true;
      return false;
    };
    const fields = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .map((el) => {
        const label = labelOf(el);
        return {
          tag: el.tagName.toLowerCase(),
          type: el.type || '',
          id: el.id || '',
          name: el.name || '',
          placeholder: el.placeholder || '',
          label,
          required: requiredOf(el, label),
        };
      });
    const ths = Array.from(document.querySelectorAll('th'))
      .map((t) => t.innerText.trim())
      .filter(Boolean)
      .slice(0, 20)
      .map((label) => ({ tag: 'th', type: '', id: '', name: '', placeholder: '', label, required: null }));
    return fields.concat(ths);
  });
}

(async () => {
  const platformId = process.argv[2];
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'platforms.config.json'), 'utf8'));
  const plat = config.platforms[platformId];
  if (!plat) {
    console.error(`未知平台 "${platformId}"。可选: ${Object.keys(config.platforms).join(', ')}`);
    process.exit(1);
  }
  if (plat.archived) {
    console.error(`${platformId} 通用 probe 覆盖不了: ${plat.reason}\n用归档脚本: node ${plat.archived}`);
    process.exit(1);
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });

  const result = { platform: platformId, probedAt: new Date().toISOString(), modules: [] };

  if (plat.cookies) {
    await context.addCookies(loadCookiesFile(plat.cookies));
  }
  const page = await context.newPage();

  const targets = (plat.modules || []).map((m) => ({ ...m, fullUrl: plat.base + m.url }));
  for (const f of plat.fixtures || []) {
    targets.push({ name: path.basename(f.path, '.html'), fullUrl: 'file://' + path.join(ROOT, f.path), section: f.section });
  }

  for (const t of targets) {
    console.log(`→ ${t.name} ${t.fullUrl}`);
    await page.goto(t.fullUrl, { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    const fields = await dumpPage(page);
    const mod = { name: t.name, url: t.fullUrl, section: t.section || null, fields };

    if (t.dialog) {
      // 列表页字段常在"新增"弹层里: 点开再转储一次
      const clicked = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('a, button, input'))
          .find((e) => e.offsetParent && /新增|添加/.test((e.innerText || e.value || '').trim()));
        if (btn) { btn.click(); return true; }
        return false;
      });
      if (clicked) {
        await page.waitForTimeout(2000);
        mod.dialogFields = await dumpPage(page);
      }
    }
    result.modules.push(mod);
    console.log(`  ${fields.length} 字段${mod.dialogFields ? ` + 弹层 ${mod.dialogFields.length}` : ''}`);
  }

  await browser.close();
  const outDir = path.join(ROOT, 'test/probes');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${platformId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
  const total = result.modules.reduce((n, m) => n + m.fields.length + (m.dialogFields ? m.dialogFields.length : 0), 0);
  console.log(`✅ ${outPath}: ${result.modules.length} 模块 ${total} 字段(不含任何字段值)`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
