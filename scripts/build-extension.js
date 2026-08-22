// 从 prototype/cv-autofill.user.js 生成 extension/content/content.js
// 引擎单一事实源在 userscript,此处只做:剥头 + 替换 UI 层(GM/prompt → chrome.storage)
// 用法: node scripts/build-extension.js
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { buildAdapterIIFE } = require('./lib/platform-adapter-iife');

// 构建前自动 bump manifest.version_name = dev-YYYY-MM-DD-<sha>
// 让 popup 显示具体哪个 commit 在跑(用户手测反馈 2026-08-21 加)
try {
  execSync('node "' + path.join(__dirname, 'bump-dev-version.js') + '"', { stdio: 'inherit' });
} catch (e) {
  console.warn('bump-dev-version failed,继续构建(可能不在 git 仓库):', e.message.split('\n')[0]);
}

const SRC = path.join(__dirname, '../prototype/cv-autofill.user.js');
const OUT = path.join(__dirname, '../extension/content/content.js');

let src = fs.readFileSync(SRC, 'utf8');

// 1. 剥掉 userscript 元数据头
src = src.replace(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, '');

// 2. 替换 onFillClick:GM + prompt/粘贴 → chrome.storage 读取
const UI_START = '  async function onFillClick() {';
const UI_END = '  function init() {';
const startIdx = src.indexOf(UI_START);
const endIdx = src.indexOf(UI_END);
if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
  console.error('❌ 找不到 onFillClick/init 边界,userscript 结构变了,构建脚本需要同步');
  process.exit(1);
}

const extensionUI = `  async function loadCv() {
    const { cv_json } = await chrome.storage.local.get('cv_json');
    if (!cv_json) return null;
    try {
      return normalizeCv(JSON.parse(cv_json));
    } catch {
      return null;
    }
  }

  async function getAutoFillEnabled() {
    const { cv_autofill_auto } = await chrome.storage.local.get('cv_autofill_auto');
    return !!cv_autofill_auto;
  }

  async function onFillClick() {
    const cv = await loadCv();
    if (!cv) {
      alert('还没有简历数据。\\n请点击浏览器工具栏的 CV Auto-Fill 图标,上传 CV JSON 文件。');
      return;
    }

    const report = await fillForm(cv, 'manual');
    showReportPanel(report);
  }

`;

src = src.slice(0, startIdx) + extensionUI + src.slice(endIdx);

// 3. init 去掉 GM_registerMenuCommand
src = src.replace(/\s*GM_registerMenuCommand\('CV Auto-Fill: 填充当前页面', onFillClick\);/, '');

// 4. 加生成标记头
const header = `// ⚠️ 本文件由 scripts/build-extension.js 自动生成,请勿手改。
// 引擎事实源: prototype/cv-autofill.user.js
// 生成时间标记见 git 提交。
`;
src = header + src;

// 5. 拼接 platforms/*.js → 适配器注册代码块(第一阶段基础设施,见 docs/PLATFORM_RULES_ROADMAP.md)
// 见 scripts/lib/platform-adapter-iife.js;e2e 测试也用同一份逻辑
const platformRegistrations = buildAdapterIIFE();
if (platformRegistrations) {
  src += '\n\n// ===== 平台适配器(由 build-extension.js 注入;勿手改)=====\n' + platformRegistrations;
}

fs.writeFileSync(OUT, src);
console.log('✅ 生成', path.relative(process.cwd(), OUT), `(${(src.length / 1024).toFixed(1)}KB)`);
