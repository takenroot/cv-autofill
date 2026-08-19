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
// onlyNew: 只转储未打 data-probe-old 标记的字段(弹层转储用, 调用前先给页面已有字段打标)
function dumpPage(page, onlyNew) {
  return page.evaluate((newOnly) => {
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const ITEM_SEL = '[class*="form-item"], [class*="formItem"], [class*="el-form-item"], tr, li, [class*="row"], [class*="field"], [class*="item"]';
    // item 容器链: 从内向外逐层(antd 级联/select 内部还有多层无 label 的 form-item 包装)
    const itemChain = (el) => {
      const chain = [];
      let node = el.parentElement;
      for (let i = 0; i < 12 && node; i++) {
        const item = node.closest(ITEM_SEL);
        if (!item || chain.includes(item)) break;
        chain.push(item);
        node = item.parentElement;
      }
      return chain;
    };
    // 反值泄漏: 已选值展示(ant-select-selection-item 等)和含控件的元素都不是 label
    const usable = (c) => c && c.innerText.trim()
      && !c.closest('[class*="selection-item"], [class*="selection-choice"]')
      && !c.querySelector('input, textarea, select');
    const labelOf = (el) => {
      const texts = [];
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (usable(l)) texts.push(l.innerText.trim());
      }
      for (const item of itemChain(el)) {
        // 容器里控件太多 = 已上到大区块, 归属不可信
        if (item.querySelectorAll('input, textarea, select').length > 3) break;
        // 不用 [class*=title]: 会命中条目卡片的已存数据标题, 把值泄进 label
        const lab = item.querySelector('[class*="label"] label, [class*="label"], label, th');
        if (usable(lab)) { texts.push(lab.innerText.trim()); break; }
      }
      const td = el.closest('td');
      const prev = td && td.previousElementSibling;
      if (prev) texts.push(prev.innerText.trim());
      return (texts.filter(Boolean)[0] || '').replace(/\s+/g, ' ').slice(0, 50);
    };
    const placeholderOf = (el) => {
      if (el.placeholder) return el.placeholder;
      // antd 静态 select/级联的 placeholder 不在 input 上, 在同级 span 里
      for (const item of itemChain(el)) {
        if (item.querySelectorAll('input, textarea, select').length > 3) break;
        const ph = item.querySelector('.ant-select-selection-placeholder, [class*="placeholder"]');
        if (usable(ph)) return ph.innerText.trim().slice(0, 50);
      }
      return '';
    };
    const requiredOf = (el, label) => {
      if (el.required || el.getAttribute('aria-required') === 'true') return true;
      if (label.includes('*')) return true;
      for (const item of itemChain(el)) {
        if ((item.className || '').includes('required')) return true;
        if (item.querySelector('[class*="required"], .ant-form-item-required')) return true;
      }
      return false;
    };
    const fields = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => !['hidden', 'submit', 'button', 'image'].includes(el.type) && isVisible(el))
      .filter((el) => !newOnly || !el.dataset.probeOld)
      .map((el) => {
        const label = labelOf(el);
        return {
          tag: el.tagName.toLowerCase(),
          type: el.type || '',
          id: el.id || '',
          name: el.name || '',
          placeholder: placeholderOf(el),
          label,
          required: requiredOf(el, label),
        };
      });
    const ths = Array.from(document.querySelectorAll('th'))
      .filter((t) => !newOnly || !t.dataset.probeOld)
      .map((t) => t.innerText.trim())
      .filter(Boolean)
      .slice(0, 20)
      .map((label) => ({ tag: 'th', type: '', id: '', name: '', placeholder: '', label, required: null }));
    return fields.concat(ths);
  }, onlyNew);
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
    // pageFields:false: 单页多模块站点(如国聘)页面字段与模块无关, 只采弹层
    const fields = plat.pageFields === false ? [] : await dumpPage(page);
    const mod = { name: t.name, url: t.fullUrl, section: t.section || null, fields };

    if (t.dialog) {
      // 列表页字段常在"新增/添加"弹层里: 点开再转储一次
      // dialog 为字符串时按模块标题定位该模块自己的按钮(单页多模块站点, 如国聘)
      const scopeTitle = typeof t.dialog === 'string' ? t.dialog : null;
      // 给页面已有字段打标, 弹层转储只收新增字段(弹层容器类名各异, 打标比猜容器稳)
      await page.evaluate(() => {
        document.querySelectorAll('input, textarea, select, th').forEach((e) => { e.dataset.probeOld = '1'; });
      });
      const clicked = await page.evaluate((scope) => {
        const visible = (e) => e.offsetParent !== null;
        const textOf = (e) => (e.innerText || e.value || '').trim();
        if (!scope) {
          const btn = Array.from(document.querySelectorAll('a, button, input'))
            .find((e) => visible(e) && /新增|添加/.test(textOf(e)));
          if (btn) { btn.click(); return true; }
          return false;
        }
        const key = scope.replace(/\s+/g, '');
        // 找文本以模块标题开头的最短元素(标题本体), 向上找含操作按钮的容器
        const heads = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,span,p'))
          .filter(visible)
          .filter((e) => textOf(e).replace(/\s+/g, '').startsWith(key))
          .sort((a, b) => textOf(a).length - textOf(b).length);
        for (const head of heads) {
          let node = head;
          for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
            const btn = Array.from(node.querySelectorAll('a, button, input, span'))
              .find((b) => visible(b) && /^(新增|添加|编辑)$/.test(textOf(b)));
            if (btn) { btn.click(); return true; }
          }
        }
        return false;
      }, scopeTitle);
      if (clicked) {
        await page.waitForTimeout(2000);
        mod.dialogFields = await dumpPage(page, true);
        // 关掉弹层, 避免遮挡下一个模块的按钮
        await page.keyboard.press('Escape').catch(() => {});
        await page.evaluate(() => {
          const c = Array.from(document.querySelectorAll('button, a, span, [class*=close]'))
            .find((e) => e.offsetParent && /^(取消|关闭|×)$/i.test((e.innerText || '').trim()));
          if (c) c.click();
        });
        await page.waitForTimeout(500);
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
