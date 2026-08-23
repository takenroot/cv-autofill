// 国聘真站验证: 裸 CDP 直连用户浏览器页面级 websocket(localhost:9222)。
// (Playwright connectOverCDP 对这台 Edge 握手必超时, 裸 CDP 绕过; 只需要 Runtime.evaluate)
// 逐个点开 工作/实习经历、项目经历、教育经历 弹层, 跑填充引擎, 回读结果。
// 安全红线: 绝不点 保存/确定/提交; 填完 Escape/取消 关闭弹层, 数据不落库。
// 产物: test/dom/gp/<模块>.html(真实 DOM, gitignored) + test/gp-<模块>.png + test/gp-live-result.json
//
// 用法:
//   node scripts/probe/gp-live.js
//
// 注意:此脚本是本地真站验证工具,公开仓库不带 test/。本地用户需:
//   1. 自己 export 真实 CV → test/resume/resume-data.json
//   2. Chrome 启动带 --remote-debugging-port=9222
//   3. 在浏览器里登录 https://c.iguopin.com/resume
//   4. 运行本脚本
//
// 2026-08-23 迁移自 test/verify-gp-live.js,test/ 路径保留指向本地工作目录。
const fs = require('fs');
const path = require('path');

const CDP_HTTP = process.env.GP_CDP_URL || 'http://localhost:9222';
// ROOT 从 scripts/probe/ 上溯两级到仓库根
const ROOT = path.join(__dirname, '..', '..');
const USERSCRIPT = fs.readFileSync(path.join(ROOT, 'prototype/cv-autofill.user.js'), 'utf8');
// test/ 是本地工作目录,公开仓库不含(见 AGENTS.md §公开仓库 vs 本地工作目录)
const RESUME = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/resume/resume-data.json'), 'utf8'));
const OUT_DOM = path.join(ROOT, 'test/dom/gp');

// 只碰这三个模块(用户指定)
const MODULES = ['工作/实习经历', '项目经历', '教育经历'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 极简 CDP 客户端 ----
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  // expression 在页面里执行; awaitPromise 支持 async IIFE
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error('页面执行出错: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
    }
    return r.result.value;
  }
}

async function connect() {
  const targets = await fetch(`${CDP_HTTP}/json/list`).then((r) => r.json());
  const page = targets.find((t) => t.type === 'page' && t.url.includes('c.iguopin.com'));
  if (!page) throw new Error('没找到国聘标签页, 请在 CDP 浏览器里打开 https://c.iguopin.com/resume');
  console.log('✅ 找到标签页:', page.url);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const cdp = new Cdp(ws);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  return cdp;
}

async function waitFor(cdp, expr, timeout = 15000, label = expr) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await cdp.eval(expr)) return true;
    await sleep(500);
  }
  throw new Error('等待超时: ' + label);
}

async function openDialog(cdp, title) {
  const clicked = await cdp.eval(`(() => {
    const visible = (e) => e.offsetParent !== null;
    const textOf = (e) => (e.innerText || e.value || '').trim();
    const key = ${JSON.stringify(title)}.replace(/\\s+/g, '');
    const heads = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,span,p'))
      .filter(visible)
      .filter((e) => textOf(e).replace(/\\s+/g, '').startsWith(key))
      .sort((a, b) => textOf(a).length - textOf(b).length);
    for (const head of heads) {
      let node = head;
      for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
        // 优先 添加/新增(空表单路径), 没有再退 编辑
        const btns = Array.from(node.querySelectorAll('a, button, input, span'))
          .filter((b) => visible(b) && /^(新增|添加|编辑)$/.test(textOf(b)));
        const btn = btns.find((b) => /添加|新增/.test(textOf(b))) || btns[0];
        if (btn) { btn.click(); return textOf(btn) + '|' + textOf(head).slice(0, 20); }
      }
    }
    return null;
  })()`);
  if (!clicked) return null;
  await sleep(2500);
  return clicked;
}

// 退出确认框("有内容没有保存,确定退出编辑吗?"): 按钮文本带空格("取 消"/"确 定"), 先去空白再匹配。
// 确定 = 放弃修改退出;取消 = 继续编辑。只在 .ant-modal-confirm 作用域内点, 绝不碰页面其他 确定/保存。
async function dismissConfirm(cdp) {
  return cdp.eval(`(() => {
    const norm = (s) => (s || '').replace(/\\s+/g, '');
    const confirm = Array.from(document.querySelectorAll('.ant-modal-confirm'))
      .find((e) => e.getBoundingClientRect().width > 0);
    if (!confirm) return false;
    const btn = Array.from(confirm.querySelectorAll('button'))
      .find((b) => norm(b.innerText) === '确定');
    if (btn) { btn.click(); return true; }
    return false;
  })()`);
}

async function closeDialog(cdp) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).catch(() => {});
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).catch(() => {});
  await sleep(600);
  await dismissConfirm(cdp); // 放弃未保存的填充
  await sleep(600);
  // 兜底: 编辑区里的 取消/关闭 按钮(文本可能带空格)
  await cdp.eval(`(() => {
    const norm = (s) => (s || '').replace(/\\s+/g, '');
    const edit = Array.from(document.querySelectorAll('[class*="-edit-section"]'))
      .find((e) => e.getBoundingClientRect().width > 0);
    if (!edit) return false;
    const c = Array.from(edit.querySelectorAll('button, a, span'))
      .find((e) => e.offsetParent && /^(取消|关闭)$/.test(norm(e.innerText)));
    if (c) { c.click(); return true; }
    return false;
  })()`);
  await sleep(600);
  await dismissConfirm(cdp); // 点取消同样可能弹确认
  await sleep(800);
}

async function run() {
  const cdp = await connect();

  // 确保在简历页且已登录
  const state = await cdp.eval(`({ url: location.href, text: document.body.innerText.slice(0, 300), ready: document.readyState })`);
  if (!state.url.includes('/resume')) {
    await cdp.send('Page.navigate', { url: 'https://c.iguopin.com/resume' });
    await sleep(4000);
  }
  const check = await cdp.eval(`({ url: location.href, text: document.body.innerText.slice(0, 300) })`);
  if (/请先登录|扫码登录|登录注册/.test(check.text) && !/教育经历|工作/.test(check.text)) {
    console.log('❌ 未登录, 页面开头:', check.text.slice(0, 120));
    process.exit(1);
  }
  console.log('✅ 页面就绪:', check.url);

  // 初始清理: 上次可能残留 确认框/开着的编辑区 → 放弃修改退出, 恢复干净状态
  await dismissConfirm(cdp);
  await sleep(500);
  await cdp.eval(`(() => {
    const norm = (s) => (s || '').replace(/\\s+/g, '');
    const edit = Array.from(document.querySelectorAll('[class*="-edit-section"]'))
      .find((e) => e.getBoundingClientRect().width > 0);
    if (!edit) return false;
    const c = Array.from(edit.querySelectorAll('button, a, span'))
      .find((e) => e.offsetParent && /^(取消|关闭)$/.test(norm(e.innerText)));
    if (c) { c.click(); return true; }
    return false;
  })()`);
  await sleep(500);
  await dismissConfirm(cdp);
  await sleep(800);

  fs.mkdirSync(OUT_DOM, { recursive: true });
  const summary = [];

  for (const title of MODULES) {
    console.log(`\n===== ${title} =====`);
    const clicked = await openDialog(cdp, title);
    if (!clicked) {
      console.log('❌ 没找到添加按钮, 跳过');
      summary.push({ module: title, error: 'no add button' });
      continue;
    }
    console.log('点开按钮:', clicked);

    // 存真实 DOM + 截图(test/dom 和 test/*.png 都 gitignored)
    const safe = title.replace(/\//g, '_');
    const html = await cdp.eval('document.documentElement.outerHTML');
    fs.writeFileSync(path.join(OUT_DOM, `${safe}.html`), html);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
    if (shot) fs.writeFileSync(path.join(ROOT, 'test', `gp-${safe}.png`), Buffer.from(shot.data, 'base64'));

    // 跑填充引擎并回读
    const result = await cdp.eval(`(async () => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      // 强制重新 eval: 页面里可能残留上次注入的旧引擎/扩展 content.js, 必须覆盖为当前文件版本
      eval(${JSON.stringify(USERSCRIPT)});
      const api = window.__cvAutofill;
      const cv = api.normalizeCv(${JSON.stringify(RESUME)});
      const report = await api.fillForm(cv, 'manual'); // 模拟用户点按钮的真实路径(决策#3 手动模式)
      const inputs = Array.from(document.querySelectorAll('input, textarea'))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && !['hidden','submit','button','image','checkbox'].includes(el.type);
        })
        .map((el) => ({
          id: el.id || null,
          ph: (el.placeholder || '').slice(0, 30),
          value: (el.value || '').slice(0, 40),
          filled: el.classList.contains('cv-autofill-filled'),
          inAntSelect: !!el.closest('.ant-select'),
          wrapClass: String(el.closest('[class]')?.className || '').slice(0, 60),
        }));
      return { report, inputs };
    })()`);

    const { report, inputs } = result;
    console.log('filled:', JSON.stringify(report.filled.map((f) => `${f.key}=${String(f.value).slice(0, 16)}`)));
    console.log('skipped:', JSON.stringify(report.skipped.map((f) => `${f.key}(${String(f.reason).slice(0, 34)})`)));
    for (const i of inputs) {
      console.log(`  ${i.filled ? '🟢' : '⚪'} id=${i.id} ph=${i.ph} val=${JSON.stringify(i.value)}${i.inAntSelect ? ' [ant-select]' : ''}`);
    }
    summary.push({ module: title, filled: report.filled.length, skipped: report.skipped, inputs });

    await closeDialog(cdp);
  }

  fs.writeFileSync(path.join(ROOT, 'test', 'gp-live-result.json'), JSON.stringify(summary, null, 1));
  console.log('\n✅ 完成, 明细在 test/gp-live-result.json, 真实 DOM 在 test/dom/gp/');
  process.exit(0);
}

run().catch((err) => {
  console.error('❌', err.message || err);
  process.exit(1);
});
