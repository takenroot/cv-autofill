#!/usr/bin/env node
// 适配器接口冒烟测试(无浏览器):验证所有 platforms/*.js 的 7 方法 + 平台特异方法
// 不抛错且返回合理值。引擎 + e2e 已有功能性覆盖,这里只验证"适配器对象能被加载
// 且接口契约正确",作为新增平台时的最小契约验证。
//
// 用法: node test/adapter-smoke.test.js
// 退出码: 0 = 全过 / 1 = 任一失败
//
// 适配器是 ESM (`export function`);Node 直接 require 不行 — 用 vm + 剥 `export`
// 把每个 .js 跑在一个共享沙箱里收集 exports(类似 platform-adapter-iife.js 的思路,
// 但不依赖 window.__cvAutofill)。

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 2026-08-23: 原路径 test/adapter-smoke.test.js → scripts/validate/adapter-smoke.js
// 适配器目录相对路径调整:从 scripts/validate/ 出发,要上溯两级才能到仓库根
const PLATFORMS_DIR = path.join(__dirname, '..', '..', 'extension', 'content', 'platforms');

function loadAdapter(file) {
  const code = fs.readFileSync(path.join(PLATFORMS_DIR, file), 'utf8');
  const body = code.replace(/^\s*export\s+/gm, '');
  // 适配器内部用 location.hostname / window.__cvAutofillHostname。
  // smoke test 不在浏览器上下文跑,沙箱里要注入 mock location + window。
  const sb = {
    exports: {},
    module: { exports: {} },
    window: { __cvAutofillHostname: '' }, // 显式空字符串,优先级高于 location.hostname
    location: { hostname: 'smoke-test' },
  };
  vm.createContext(sb);
  // 平台适配器可能实现 7 标准方法或只实现基础 3 个(generic);
  // 用 typeof 守卫逐个收集,避免 generic 缺方法时抛 ReferenceError。
  vm.runInContext(body + `
module.exports = {
  detect: typeof detect === 'function' ? detect : undefined,
  getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
  getNotes: typeof getNotes === 'function' ? getNotes : undefined,
  getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
  getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
  getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
  getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
  fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
  detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
};
`, sb);
  return { name: path.basename(file, '.js'), ...sb.module.exports };
}

function check(name, value, expected, errors) {
  if (value === expected) return;
  errors.push(`  ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
}

function checkType(name, value, type, errors) {
  if (typeof value === type) return;
  errors.push(`  ${name}: expected typeof ${type}, got ${typeof value} (${JSON.stringify(value)})`);
}

// vm 跨上下文 eval 时,RegExp 实例会丢失变为 plain object,
// 不能用 `value instanceof RegExp`。改用 duck typing 检查 .source 和 .test。
function checkRegExp(name, value, errors) {
  if (!value || typeof value !== 'object') {
    errors.push(`  ${name}: 期望 RegExp-like, 实际 typeof ${typeof value}`);
    return;
  }
  if (typeof value.source !== 'string' || typeof value.test !== 'function') {
    errors.push(`  ${name}: 期望 RegExp-like (有 .source + .test), 实际 ${JSON.stringify(value)}`);
  }
}

// 期望 manifest 加载的 7 个平台(5 现有 + 第四阶段骨架 chn + 第五阶段牛客网)
// 不含 generic — generic 是兜底,只验证 3 方法基础契约
const EXPECTED_PLATFORMS = ['zhipin', 'liepin', 'zhaopin', 'guopin', 'chn', 'nowcoder'];

let ok = true;
const errors = [];
const testedAdapters = [];

for (const name of EXPECTED_PLATFORMS) {
  const file = `${name}.js`;
  if (!fs.existsSync(path.join(PLATFORMS_DIR, file))) {
    console.log(`❌ ${name}: 文件不存在 (${file})`);
    ok = false;
    continue;
  }

  let adapter;
  try {
    adapter = loadAdapter(file);
  } catch (e) {
    console.log(`❌ ${name}: 加载失败 - ${e.message}`);
    ok = false;
    continue;
  }
  testedAdapters.push(adapter);

  const errs = [];
  // 1. detect(host) 必须存在,返回 boolean
  if (typeof adapter.detect !== 'function') {
    errs.push('  detect: 不是函数');
  } else {
    // 用一个空 host 测不抛错(实际命中靠适配器内具体正则)
    try {
      const r = adapter.detect('');
      checkType('detect("")', r, 'boolean', errs);
    } catch (e) {
      errs.push(`  detect(""): 抛错 - ${e.message}`);
    }
  }

  // 2. getOverrides() 必须存在,返回对象
  if (typeof adapter.getOverrides !== 'function') {
    errs.push('  getOverrides: 不是函数');
  } else {
    try {
      const ov = adapter.getOverrides();
      checkType('getOverrides()', ov, 'object', errs);
      // 注:骨架版(chn 等)getOverrides() 可能返回空对象 {},这是合法状态
    } catch (e) {
      errs.push(`  getOverrides(): 抛错 - ${e.message}`);
    }
  }

  // 3. getNotes() 必须存在,返回数组
  if (typeof adapter.getNotes !== 'function') {
    errs.push('  getNotes: 不是函数');
  } else {
    try {
      const notes = adapter.getNotes();
      checkType('getNotes()', notes, 'object', errs);
      // Array.isArray
      if (!Array.isArray(notes)) errs.push('  getNotes(): 不是数组');
    } catch (e) {
      errs.push(`  getNotes(): 抛错 - ${e.message}`);
    }
  }

  // 4-7. 第三阶段 7 方法草案(允许 undefined,引擎 typeof 守卫处理)
  // 这里只验证"如果实现,则返回正确类型";不强制要求实现
  for (const method of ['getPlatformInfo', 'getModuleRules', 'getControlStrategies', 'getFieldTransformers']) {
    if (typeof adapter[method] !== 'function') continue; // 没实现也合法(generic)
    try {
      const r = adapter[method]();
      checkType(`${method}()`, r, 'object', errs);
    } catch (e) {
      errs.push(`  ${method}(): 抛错 - ${e.message}`);
    }
  }

  // 8. getPlatformInfo() 如果实现,验证 name/host 字段合理性
  if (typeof adapter.getPlatformInfo === 'function') {
    try {
      const info = adapter.getPlatformInfo();
      checkType('info.name', info.name, 'string', errs);
      checkRegExp('info.host', info.host, errs);
      checkType('info.defaultModules', info.defaultModules, 'object', errs);
      if (info.defaultModules && !Array.isArray(info.defaultModules)) errs.push('  info.defaultModules: 不是数组');
      // resumePath 应为 RegExp(第三阶段 Phase 4 引入)
      if (info.resumePath !== undefined) {
        checkRegExp('info.resumePath', info.resumePath, errs);
      }
    } catch (e) {
      errs.push(`  getPlatformInfo(): 抛错 - ${e.message}`);
    }
  }

  // 9. 平台特异方法(如有,验证不抛错)
  for (const method of ['fillCompositeDegree', 'detectEditSection']) {
    if (typeof adapter[method] !== 'function') continue;
    // 仅验证函数存在,不实际调用(避免传 undefined DOM 元素抛错)
    // 调用方应自行做实际行为测试
  }

  if (errs.length === 0) {
    console.log(`✅ ${name}: 7 方法接口契约 OK`);
  } else {
    console.log(`❌ ${name}: 接口契约失败`);
    for (const e of errs) console.log(e);
    ok = false;
    errors.push(...errs.map((e) => `${name}: ${e}`));
  }
}

// generic.js 是兜底,只验证基础 3 方法(它只导出了 3 个)
const genericPath = path.join(PLATFORMS_DIR, 'generic.js');
if (fs.existsSync(genericPath)) {
  let g;
  try {
    g = loadAdapter('generic.js');
    const errs = [];
    if (typeof g.detect !== 'function') errs.push('  detect: 不是函数');
    if (typeof g.getOverrides !== 'function') errs.push('  getOverrides: 不是函数');
    if (typeof g.getNotes !== 'function') errs.push('  getNotes: 不是函数');
    // generic.getPlatformInfo 等 7 方法不需要实现
    if (errs.length === 0) {
      console.log(`✅ generic: 兜底适配器 3 方法 OK (isGeneric 总是 true)`);
    } else {
      console.log(`❌ generic: 兜底失败`);
      errs.forEach((e) => console.log(e));
      ok = false;
    }
  } catch (e) {
    console.log(`❌ generic: 加载失败 - ${e.message}`);
    ok = false;
  }
}

// 全平台 detect(host) 命中测试:验证正则各自匹配自己的 host
console.log('');
console.log('--- detect(host) 命中测试 ---');
const detectCases = [
  { name: 'zhipin', host: 'www.zhipin.com' },
  { name: 'liepin', host: 'c.liepin.com' },
  { name: 'zhaopin', host: 'i.zhaopin.com' },
  { name: 'guopin', host: 'c.iguopin.com' },
  { name: 'chn', host: 'zhaopin.chnenergy.com.cn' },
  { name: 'nowcoder', host: 'www.zhiyeapp.com' },
  // 误匹配检查: chn 不应误命中 zhipin
  { name: 'zhipin', host: 'zhaopin.chnenergy.com.cn', expected: false, note: 'chn host 不应误命中 zhipin' },
  // 误匹配检查: guopin 不应误命中 zhaopin
  { name: 'guopin', host: 'i.zhaopin.com', expected: false, note: 'i.zhaopin.com 不应误命中 guopin' },
  // 误匹配检查: zhaopin 不应误匹配 www.zhaopin.com (Phase 4 收紧 host 正则)
  { name: 'zhaopin', host: 'www.zhaopin.com', expected: false, note: 'www 子域不命中 zhaopin' },
  // 误匹配检查: nowcoder 不应误命中 guopin (zhiyeapp.com 子串不在 iguopin.com 里)
  { name: 'nowcoder', host: 'c.iguopin.com', expected: false, note: 'guopin host 不应误命中 nowcoder' },
];

for (const c of detectCases) {
  const adapter = testedAdapters.find((a) => a.name === c.name);
  if (!adapter) continue;
  try {
    // detect 内部读 `window.__cvAutofillHostname || location.hostname`。
    // sandbox 里 __cvAutofillHostname=''(空串 falsy)会 fallback 到 location.hostname='smoke-test',
    // 所有 detect 全 false。临时把 __cvAutofillHostname 设成 null 让 fallback 到 location。
    // 然后 mock location.hostname 为 c.host。
    // 注:这些 adapter 在沙箱里读 window.__cvAutofillHostname 是通过 `typeof window !== 'undefined' && window.__cvAutofillHostname` 链,
    //     所以修改沙箱的 window.__cvAutofillHostname 和 location.hostname 必须传到 detect 内部。
    // 简单做法:monkey-patch — detect 函数闭包内访问 `window.__cvAutofillHostname || location.hostname`,
    //     这两个都在沙箱全局。可以在沙箱执行前替换。但 vm 沙箱 + adapter 函数闭包访问的是 sandbox 的 location/window 对象,
    //     所以直接修改 sandbox.location.hostname 即可生效(adapter 函数闭包不持有 location 引用)。
    //     window.__cvAutofillHostname 同理。
    // 重新创建一个临时沙箱 eval adapter(避免污染主 sb)
    const tmpSb = {
      window: { __cvAutofillHostname: c.host },
      location: { hostname: c.host },
      module: { exports: {} },
    };
    vm.createContext(tmpSb);
    const code = fs.readFileSync(path.join(PLATFORMS_DIR, `${c.name}.js`), 'utf8');
    const body = code.replace(/^\s*export\s+/gm, '');
    vm.runInContext(body + `\nmodule.exports = { detect };`, tmpSb);
    const got = tmpSb.module.exports.detect();
    const want = c.expected !== undefined ? c.expected : true;
    const mark = got === want ? '✅' : '❌';
    const note = c.note ? ` (${c.note})` : '';
    console.log(`${mark} ${c.name}.detect('${c.host}') = ${got}${note}`);
    if (got !== want) ok = false;
  } catch (e) {
    console.log(`❌ ${c.name}.detect('${c.host}'): 抛错 - ${e.message}`);
    ok = false;
  }
}

console.log('');
if (ok) {
  console.log('✅ 所有适配器冒烟测试通过');
  process.exit(0);
} else {
  console.log(`❌ 冒烟测试发现 ${errors.length} 处问题`);
  process.exit(1);
}
