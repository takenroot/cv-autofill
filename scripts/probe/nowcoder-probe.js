// scripts/probe/nowcoder-probe.js
// (迁移自 test/cdp-nowcoder-probe.js,2026-08-23)
//
// 通过 CDP 连接用户已登录的 Chrome，注入 nowcoder cookies（如需），
// 然后跳转到 zhiyeapp 简历编辑页（如果有 UUID）或 nowcoder 首页（兜底），
// 探查字段结构。
//
// 用法：
//   1. 启动 Chrome: chrome.exe --remote-debugging-port=9222 --remote-debugging-protocol-version=1.2
//   2. node scripts/probe/nowcoder-probe.js [--uuid <UUID>] [--inject-cookies]
//
// 设计要点：
//   - 直接用 Playwright chromium.connectOverCDP，连用户 Chrome 实例
//   - 不动 user Chrome profile，只新建一个 context 拿新 page（隔离 cookies）
//   - 注入 cookies 走 context.addCookies，避免污染 user 浏览器

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CDP_URL = 'http://localhost:9222';
const COOKIES_PATH = path.join(__dirname, 'cookies', 'nowcoder.json');
const PROBE_OUT = path.join(__dirname, 'probes', 'nowcoder-cdp.json');

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { uuid: null, injectCookies: false, target: 'zhiyeapp' };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--uuid') out.uuid = args[++i];
    else if (args[i] === '--inject-cookies') out.injectCookies = true;
    else if (args[i] === '--target') out.target = args[++i]; // nowcoder | zhiyeapp
  }
  return out;
}

async function dumpFields(page, label) {
  const data = await page.evaluate(() => {
    const fields = [];
    const seen = new Set();

    // 1) 标准输入控件
    document.querySelectorAll('input, textarea, select').forEach((el, i) => {
      const tag = el.tagName.toLowerCase();
      const type = el.getAttribute('type') || '';
      const name = el.getAttribute('name') || '';
      const id = el.id || '';
      const ph = el.getAttribute('placeholder') || '';
      const value = el.value || '';
      const ariaLabel = el.getAttribute('aria-label') || '';
      const visible = el.offsetParent !== null;
      const sig = `${tag}|${type}|${name}|${id}|${ph}`;
      if (!seen.has(sig)) {
        seen.add(sig);
        fields.push({ kind: 'control', tag, type, name, id, placeholder: ph, ariaLabel, value, visible, index: i });
      }
    });

    // 2) contenteditable
    document.querySelectorAll('[contenteditable="true"]').forEach((el, i) => {
      const ph = el.getAttribute('data-placeholder') || el.getAttribute('placeholder') || '';
      fields.push({ kind: 'contenteditable', text: (el.innerText || '').slice(0, 80), placeholder: ph, tag: el.tagName.toLowerCase(), index: i });
    });

    // 3) 找出所有看起来像 label/标题的元素（h1-h6 + .title + [class*="title"]）
    const titles = [];
    document.querySelectorAll('h1, h2, h3, h4, h5, h6, [class*="title"], [class*="Title"]').forEach((el, i) => {
      const txt = (el.innerText || '').trim();
      if (txt && txt.length < 50) {
        titles.push({ tag: el.tagName.toLowerCase(), class: el.className.toString().slice(0, 80), text: txt });
      }
    });

    // 4) 候选"简历 UUID 链接"
    const resumeLinks = [];
    document.querySelectorAll('a[href*="/cv"], a[href*="resume"], a[href*="zhiyeapp"]').forEach((a, i) => {
      resumeLinks.push({ href: a.href, text: (a.innerText || '').trim().slice(0, 60) });
    });

    // 5) 按钮文字（找"我的简历" / "新建" / "编辑" 等）
    const buttons = [];
    document.querySelectorAll('button, [role="button"], .btn, [class*="button"]').forEach((b, i) => {
      const txt = (b.innerText || '').trim();
      if (txt && txt.length < 30) buttons.push({ tag: b.tagName.toLowerCase(), text: txt });
    });

    // 6) URL + title
    return {
      url: location.href,
      title: document.title,
      fields,
      titles: titles.slice(0, 50),
      resumeLinks: resumeLinks.slice(0, 30),
      buttons: buttons.slice(0, 50),
      viewport: { w: window.innerWidth, h: window.innerHeight }
    };
  });
  console.log(`[${label}] ${data.url} (title=${data.title})`);
  console.log(`  fields=${data.fields.length}, titles=${data.titles.length}, links=${data.resumeLinks.length}, buttons=${data.buttons.length}`);
  if (data.resumeLinks.length) {
    console.log('  resumeLinks:');
    for (const l of data.resumeLinks) console.log(`    ${l.text} → ${l.href}`);
  }
  if (data.buttons.length) {
    console.log('  buttons[head]:', data.buttons.slice(0, 10).map(b => b.text).join(' | '));
  }
  return data;
}

async function injectNowcoderCookies(context) {
  const cookies = JSON.parse(fs.readFileSync(COOKIES_PATH, 'utf8'));
  // Playwright expects cookie name+value+domain; normalize the JSON
  const normalized = cookies.map(c => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path || '/',
    expires: c.expirationDate || -1,
    httpOnly: !!c.httpOnly,
    secure: !!c.secure,
    sameSite: c.sameSite && ['Strict', 'Lax', 'None'].includes(c.sameSite) ? c.sameSite : undefined
  }));
  await context.addCookies(normalized);
  console.log(`[cdp] injected ${normalized.length} nowcoder cookies`);
}

(async () => {
  const args = parseArgs();

  console.log('[cdp] connecting to', CDP_URL);
  const browser = await chromium.connectOverCDP(CDP_URL);
  console.log('[cdp] connected');

  // 用 browser 第一个 context（user 正在用的），不要新建（避免污染 profile）
  let context = browser.contexts()[0];
  let contextIsFresh = false;
  if (!context) {
    console.log('[cdp] no context found, creating one');
    context = await browser.newContext();
    contextIsFresh = true;
  }

  if (args.injectCookies) {
    await injectNowcoderCookies(context);
  } else {
    console.log('[cdp] skip cookies injection (use --inject-cookies to add)');
  }

  // 新建一个 page（不要在 user 现有 page 操作）
  const page = await context.newPage();
  console.log('[cdp] new page created');

  // 决定 URL
  let targetUrl;
  if (args.uuid) {
    targetUrl = `https://www.zhiyeapp.com/cv/edit?uuid=${args.uuid}`;
  } else if (args.target === 'nowcoder') {
    targetUrl = 'https://www.nowcoder.com/';
  } else {
    targetUrl = 'https://www.zhiyeapp.com/';
  }
  console.log('[cdp] navigating', targetUrl);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

  // 给 SPA 时间 hydration
  await page.waitForTimeout(3000);

  // dump 字段
  let data = await dumpFields(page, 'init');
  const allDumps = { init: data };

  // 如果没有 UUID，尝试点击"简历"或"我的简历"链接进入 zhiyeapp
  if (!args.uuid) {
    // 找"我的简历"或者指向 zhiyeapp/cv 的链接
    const candidate = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a, [role="link"]'));
      for (const l of links) {
        const t = (l.innerText || '').trim();
        if (/我的简历|我的|简历$/.test(t)) {
          const href = l.href || l.getAttribute('href');
          if (href) return { text: t, href };
        }
      }
      // 兜底：找 zhiyeapp 域的 link
      for (const l of links) {
        const h = l.href || l.getAttribute('href') || '';
        if (/zhiyeapp\.com\/cv/.test(h)) return { text: (l.innerText || '').trim(), href: h };
      }
      return null;
    });
    if (candidate) {
      console.log(`[cdp] candidate link found: "${candidate.text}" → ${candidate.href}`);
      try {
        await page.goto(candidate.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(4000);
        const data2 = await dumpFields(page, 'zhiyeapp-after-click');
        allDumps.afterClick = data2;
      } catch (e) {
        console.log('[cdp] goto failed:', e.message);
      }
    }
  }

  // 兜底：直接访问 zhiyeapp.com 首页（已登录态下应该看到"我的简历"卡片）
  if (!args.uuid) {
    console.log('[cdp] fallback: visiting zhiyeapp.com root');
    try {
      await page.goto('https://www.zhiyeapp.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(4000);
      const data3 = await dumpFields(page, 'zhiyeapp-root');
      allDumps.zhiyeappRoot = data3;

      // 再找一次 uuid 链接
      const uuidLink = data3.resumeLinks.find(l => /uuid=/.test(l.href));
      if (uuidLink) {
        const m = uuidLink.href.match(/uuid=([^&]+)/);
        if (m) args.uuid = m[1];
      }
    } catch (e) {
      console.log('[cdp] zhiyeapp root failed:', e.message);
    }
  }

  // 如果有 UUID，跳到编辑页 dump 完整字段
  if (args.uuid) {
    console.log('[cdp] navigating to cv/edit?uuid=', args.uuid);
    try {
      await page.goto(`https://www.zhiyeapp.com/cv/edit?uuid=${args.uuid}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(5000);
      const data4 = await dumpFields(page, 'cv-edit');
      allDumps.cvEdit = data4;
    } catch (e) {
      console.log('[cdp] cv/edit failed:', e.message);
    }
  } else {
    console.log('[cdp] no UUID detected, stopping');
  }

  // 持久化所有 dump
  fs.mkdirSync(path.dirname(PROBE_OUT), { recursive: true });
  fs.writeFileSync(PROBE_OUT, JSON.stringify(allDumps, null, 2));
  console.log('[cdp] wrote', PROBE_OUT);

  await page.close();
  await browser.close();
  console.log('[cdp] done. UUID =', args.uuid || '(none)');
})().catch(e => { console.error('[cdp] FATAL:', e); process.exit(1); });
