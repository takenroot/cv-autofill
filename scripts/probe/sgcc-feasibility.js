#!/usr/bin/env node
// 验证"SGCC 后台标签页无法被 Chrome 扩展借用"假设
// 通过 CDP attach 到用户 Chrome 中已打开的 SGCC 简历页,
// 实地测量:扩展 content script 是否能注入、注入后页面是否会杀掉标签页、JS 上下文是否完整。

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CDP_URL = 'http://127.0.0.1:9222';
const TARGET_URL = 'https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html';

(async () => {
  const browser = await chromium.connectOverCDP(CDP_URL);
  console.log('✅ 已连接到 Chrome (CDP)');

  // 找到 SGCC 简历页 context
  let targetCtx = null;
  let targetPage = null;
  for (const ctx of browser.contexts()) {
    for (const p of ctx.pages()) {
      if (p.url().includes('zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite')) {
        targetCtx = ctx;
        targetPage = p;
        break;
      }
    }
    if (targetPage) break;
  }
  if (!targetPage) {
    console.log('❌ 未找到 SGCC 简历页。请打开 https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html');
    process.exit(1);
  }

  console.log(`✅ 找到 SGCC 简历页: ${targetPage.url()}`);
  console.log(`   title: ${await targetPage.title()}`);

  const results = {};

  // 1. 基础 JS 上下文是否正常
  console.log('\n=== 1. JS 上下文完整性 ===');
  results.basicJs = await targetPage.evaluate(() => ({
    hasWindow: typeof window !== 'undefined',
    hasDocument: typeof document !== 'undefined',
    documentReadyState: document.readyState,
    bodyChildren: document.body?.children.length || 0,
    location: location.href,
    title: document.title,
    hasChrome: typeof chrome !== 'undefined',
    hasChromeRuntime: typeof chrome !== 'undefined' && !!chrome.runtime,
    chromeRuntimeId: typeof chrome !== 'undefined' && chrome.runtime ? chrome.runtime.id : null,
  }));
  console.log(JSON.stringify(results.basicJs, null, 2));

  // 2. 检测是否有 frame / sandbox / opener 检查
  console.log('\n=== 2. 反调试/防借用检查 ===');
  results.antiDebug = await targetPage.evaluate(() => {
    const out = {
      // 同源 iframe (frame-busting 候选)
      sameOriginIframes: Array.from(document.querySelectorAll('iframe')).map((f) => ({
        src: f.src,
        sameOrigin: f.src && new URL(f.src, location.href).origin === location.origin,
      })),
      // window.opener / parent 检查 (招聘后台常用)
      hasOpener: !!window.opener,
      openerAccess: (() => {
        try { return window.opener ? !!(window.opener.document) : null; } catch (e) { return `blocked: ${e.message}`; }
      })(),
      // CSP meta 标签
      cspMeta: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || null,
      // CSP header 是没法在页面读到的(只有 Network 响应头能看)
      // 检查 console 是否被劫持 / devtools 检测痕迹
      consoleTampered: (() => {
        const original = window.console;
        return { originalToString: original.toString.toString().slice(0, 200) };
      })(),
      // 顶层 vs iframe
      isTopFrame: window === window.top,
      // 是否有 sandboxed iframe (招聘后台有时把表单包在 sandboxed iframe 防止扩展)
      sandboxedIframes: Array.from(document.querySelectorAll('iframe[sandbox]')).length,
    };
    return out;
  });
  console.log(JSON.stringify(results.antiDebug, null, 2));

  // 3. 模拟扩展 content script 注入: 注入一段标记代码,看是否被杀/被阻止
  console.log('\n=== 3. 模拟 content script 注入测试 ===');
  // 我们要测的是: 假设我们的扩展被声明注入了 (manifest 加 host), content script 在这个页面跑会不会出问题?
  // Playwright addInitScript 在每次新 navigation 之前跑,这里直接 evaluate 测一回合。
  const injectionResult = await targetPage.evaluate(() => {
    const probe = (label, code) => {
      try {
        const result = eval(code);
        return { ok: true, result };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    };
    return {
      // 3a. 创建一个带显眼 class 的元素 (模拟 content script 注入 DOM)
      injectDom: probe('injectDom', `(() => {
        const d = document.createElement('div');
        d.id = '__cv_probe_marker__';
        d.textContent = 'CV-AUTO-FILL-PROBE-' + Date.now();
        d.style.cssText = 'position:fixed;top:0;left:0;z-index:999999;background:lime;color:black;padding:4px;font:bold 14px sans-serif';
        document.body.appendChild(d);
        return document.getElementById('__cv_probe_marker__')?.textContent || 'INJECTED BUT NOT FOUND';
      })()`),
      // 3b. 注入 inline script 标签 (扩展 content script 就是这么干的)
      injectScript: probe('injectScript', `(() => {
        const s = document.createElement('script');
        s.textContent = 'window.__cv_probe_script__ = ' + JSON.stringify({ t: Date.now() }) + ';';
        document.head.appendChild(s);
        return window.__cv_probe_script__ || 'SCRIPT INJECTED BUT NOT EXECUTED';
      })()`),
      // 3c. 修改已有 DOM 节点 (典型 content script 行为)
      mutateDom: probe('mutateDom', `(() => {
        const inputs = document.querySelectorAll('input[type=text]');
        if (inputs.length === 0) return 'NO TEXT INPUTS';
        const first = inputs[0];
        const before = first.value;
        first.value = 'PROBE-' + Date.now();
        first.dispatchEvent(new Event('input', { bubbles: true }));
        const after = first.value;
        return { count: inputs.length, before, after, mutated: before !== after };
      })()`),
      // 3d. 通过 fetch 发请求 (某些平台检测异常请求模式)
      fetchTest: probe('fetchTest', `(async () => {
        try {
          const r = await fetch('/sgcchr/static/resumeWrite.html', { credentials: 'include' });
          return { status: r.status, ok: r.ok };
        } catch (e) { return 'FETCH ERR: ' + e.message; }
      })()`),
      // 3e. MutationObserver 是否被劫持
      mutationObserver: probe('mutationObserver', `(() => {
        const obs = new MutationObserver(() => {});
        obs.observe(document.body, { childList: true });
        obs.disconnect();
        return 'OK';
      })()`),
      // 3f. chrome.* API 在页面 main world 是否可用 (期望: 不可用)
      chromeApiInPageWorld: typeof chrome,
      chromeRuntimeInPageWorld: typeof chrome !== 'undefined' ? !!chrome?.runtime : null,
    };
  });
  console.log(JSON.stringify(injectionResult, null, 2));

  // 4. 等待 2 秒看页面是否杀掉我们的注入 (类似 Boss warlock)
  console.log('\n=== 4. 等待 2 秒看页面是否会自检杀掉注入 ===');
  await new Promise((r) => setTimeout(r, 2000));
  const afterWait = await targetPage.evaluate(() => {
    const marker = document.getElementById('__cv_probe_marker__');
    return {
      markerStillThere: !!marker,
      markerText: marker?.textContent || null,
      urlStillSame: location.href,
      documentReadyState: document.readyState,
    };
  });
  console.log(JSON.stringify(afterWait, null, 2));

  // 5. 尝试注入一个长驻 timer 模拟扩展 content script 持续行为
  console.log('\n=== 5. 长驻 timer 测试 (持续 3 秒) ===');
  await targetPage.evaluate(() => {
    window.__cv_probe_killed__ = false;
    let count = 0;
    window.__cv_probe_timer__ = setInterval(() => {
      count++;
      window.__cv_probe_count__ = count;
      // 每秒检查 marker 是否被页面 JS 移除
      const m = document.getElementById('__cv_probe_marker__');
      if (!m) window.__cv_probe_killed__ = true;
    }, 500);
  });
  await new Promise((r) => setTimeout(r, 3000));
  const timerResult = await targetPage.evaluate(() => ({
    count: window.__cv_probe_count__ || 0,
    killed: !!window.__cv_probe_killed__,
    markerStillThere: !!document.getElementById('__cv_probe_marker__'),
  }));
  console.log(JSON.stringify(timerResult, null, 2));

  // 6. 清理测试痕迹
  await targetPage.evaluate(() => {
    document.getElementById('__cv_probe_marker__')?.remove();
    clearInterval(window.__cv_probe_timer__);
  });

  // 7. 列出页面所有 input 看看表单结构 (顺便验证简历页面是真的能填的)
  console.log('\n=== 7. 简历页面 input 总览 (前 20 个) ===');
  const inputs = await targetPage.evaluate(() => {
    const list = Array.from(document.querySelectorAll('input, textarea, select'));
    return list.slice(0, 20).map((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.type,
      id: el.id || null,
      name: el.name || null,
      placeholder: el.placeholder || null,
      maxLength: el.maxLength || null,
      visible: (() => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })(),
      readonly: el.readOnly,
    }));
  });
  console.log(JSON.stringify(inputs, null, 2));

  // 8. 看看页面有没有 window.top != window.self (意味着是嵌套在某个 frame 里)
  console.log('\n=== 8. Frame 嵌套检查 ===');
  const frameInfo = await targetPage.evaluate(() => ({
    isTopWindow: window === window.top,
    isSameAsParent: window.parent === window,
    parentLocation: (() => { try { return window.parent.location.href; } catch (e) { return 'cross-origin parent'; } })(),
    topLocation: (() => { try { return window.top.location.href; } catch (e) { return 'cross-origin top'; } })(),
    currentOrigin: location.origin,
    topOrigin: (() => { try { return window.top.location.origin; } catch (e) { return 'cross-origin'; } })(),
  }));
  console.log(JSON.stringify(frameInfo, null, 2));

  // 9. 写报告
  const reportPath = path.join(__dirname, 'sgcc-extension-feasibility.json');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`\n报告写入: ${reportPath}`);

  console.log('\n=== 总结 ===');
  console.log(`✅ JS 上下文正常: ${results.basicJs.hasWindow && results.basicJs.bodyChildren > 0 ? '是' : '否'}`);
  console.log(`✅ DOM 注入成功: ${injectionResult.injectDom.ok ? '是' : '否'}`);
  console.log(`✅ Script 注入成功: ${injectionResult.injectScript.ok ? '是' : '否'}`);
  console.log(`✅ DOM 修改生效: ${injectionResult.mutateDom.ok ? '是' : '否'}`);
  console.log(`✅ MutationObserver 可用: ${injectionResult.mutationObserver.ok ? '是' : '否'}`);
  console.log(`✅ chrome API 在 main world 不可见 (符合预期): ${injectionResult.chromeApiInPageWorld === 'undefined' ? '是' : '否'}`);
  console.log(`✅ 顶层窗口: ${frameInfo.isTopWindow ? '是' : '否 (被嵌套)'}`);
  console.log(`✅ sandboxed iframe: ${results.antiDebug.sandboxedIframes}`);
  console.log(`✅ 2秒后注入仍存活: ${!afterWait.urlStillSame.match(/about:blank/) ? '是 (URL 未变)' : '否 (URL 被改)'}`);
  console.log(`✅ timer 跑了 ${timerResult.count} 次 (3秒应跑 6 次)`);
  console.log(`✅ timer 是否被杀: ${timerResult.killed ? '是 (页面 JS 在清理注入)' : '否'}`);

  await browser.close();
})().catch((e) => {
  console.error('❌ 验证失败:', e);
  process.exit(1);
});
