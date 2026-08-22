// 共享：把 extension/content/platforms/*.js 拼成 IIFE 字符串。
// scripts/build-extension.js (扩展构建) 和 test/e2e-*.test.js (本地回归) 都用它。
//
// 输出形如:
//   (function () {
//     const __adapter = (function () { /* zhipin.js IIFE body */ })();
//     __adapter.isGeneric = false;
//     registerPlatformAdapter(__adapter);
//   })();
//   ...
// generic.js 标记 isGeneric=true 作兜底;其它平台按文件名排序后注册。
//
// generic 之外的文件按 detect(host) 命中;都不命中时 generic 兜底。

const fs = require('fs');
const path = require('path');

const DEFAULT_PLATFORMS_DIR = path.join(__dirname, '../../extension/content/platforms');

function buildAdapterIIFE(platformsDir = DEFAULT_PLATFORMS_DIR) {
  if (!fs.existsSync(platformsDir)) return '';
  // generic 必须最后注册,否则 generic.detect() 永远返回 true 会抢占第一个匹配的位
  // (specific 适配器按字母序注册在前,detect 不命中再轮到 generic)
  const files = fs.readdirSync(platformsDir)
    .filter((f) => f.endsWith('.js'))
    .sort((a, b) => {
      if (a === 'generic.js') return 1;
      if (b === 'generic.js') return -1;
      return a.localeCompare(b);
    });
  // 第二阶段草案接口(见 docs/PLATFORM_RULES.md)。legacy 适配器只有前三项,
  // 用 typeof 守卫;缺失方法返回 undefined,调用方按"未实现"处理。
  // 第三阶段 Phase 2 起加入 fillCompositeDegree — zhipin.js 导出,user.js 通过适配器调用
  // (Boss 学历"本科 / 全日制"组合选择器 #9)。
  // 第三阶段 Phase 3 起加入 detectEditSection — guopin.js 导出,user.js fillForm 入口调用
  // (国聘"内联编辑区 / 弹层"识别,原 detectGpDialog 整函数外置)。
  const SLOTS = ['detect', 'getOverrides', 'getNotes', 'getPlatformInfo', 'getModuleRules', 'getControlStrategies', 'getFieldTransformers', 'fillCompositeDegree', 'detectEditSection', 'fillRichText'];
  return files.map((f) => {
    const code = fs.readFileSync(path.join(platformsDir, f), 'utf8');
    const mod = path.basename(f, '.js');
    const body = code.replace(/^\s*export\s+/gm, '');
    const returns = SLOTS.map((s) => `    ${s}: typeof ${s} === 'function' ? ${s} : undefined`).join(',\n');
    return `(function () {
  var __adapter = (function () {
${body}
return {
${returns}
};
  })();
  __adapter.isGeneric = ${mod === 'generic' ? 'true' : 'false'};
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();`;
  }).join('\n\n');
}

module.exports = { buildAdapterIIFE };
