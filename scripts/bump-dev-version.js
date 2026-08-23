// scripts/bump-dev-version.js
// 把 git HEAD 的 short SHA + 日期写入 manifest 的 version_name 字段,
// 让 popup 显示具体哪个 commit 在跑(便于本地多 worktree / 多构建版本区分)。
//
// 2026-08-23: 支持双 manifest (公开版 / 本地版)。
// - extension/manifest.json (公开,git tracked,无 key 字段) → 不修改 version_name
// - extension/manifest.local.json (本地,gitignored,含 key 字段) → 写入 version_name
//
// 用法:
//   node scripts/bump-dev-version.js                    # 读 git HEAD 自动填 (写入 manifest.local.json)
//   node scripts/bump-dev-version.js --print            # 只打印当前 version_name, 不改文件
//   node scripts/bump-dev-version.js --commit <sha>     # 用指定 sha(用于构建产物校验)
//
// 输出格式: dev-YYYY-MM-DD-<short_sha>  例如 dev-2026-08-21-5dea7c0

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
// 双 manifest: 公开版 (git tracked, 不改) + 本地版 (gitignored, 修改)
// 写入本地版,公开版保持 'dev-public' 标记
const LOCAL_MANIFEST_PATH = path.join(ROOT, 'extension', 'manifest.local.json');

const args = process.argv.slice(2);
const printOnly = args.includes('--print');
const shaIdx = args.indexOf('--commit');
const explicitSha = shaIdx >= 0 ? args[shaIdx + 1] : null;

function git(args) {
  try {
    return execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch (e) {
    return null;
  }
}

function getDevVersion() {
  const sha = explicitSha || git('rev-parse --short HEAD');
  if (!sha) return null;
  const date = git('log -1 --format=%cd --date=short') || new Date().toISOString().slice(0, 10);
  return `dev-${date}-${sha}`;
}

if (printOnly) {
  // 优先读本地版(真实工作版本),fallback 公开版
  const targetPath = fs.existsSync(LOCAL_MANIFEST_PATH) ? LOCAL_MANIFEST_PATH : path.join(ROOT, 'extension', 'manifest.json');
  const m = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
  console.log(m.version_name || '(unset)');
  process.exit(0);
}

const newVersion = getDevVersion();
if (!newVersion) {
  console.error('bump-dev-version: 无法获取 git HEAD (不在 git 仓库?)');
  process.exit(1);
}

// 只修改本地版(本地开发用);公开版保持 'dev-public'
if (!fs.existsSync(LOCAL_MANIFEST_PATH)) {
  console.log('bump-dev-version: 无 manifest.local.json,跳过(公开版 manifest.json 保持 dev-public)');
  process.exit(0);
}
const manifest = JSON.parse(fs.readFileSync(LOCAL_MANIFEST_PATH, 'utf8'));
if (manifest.version_name === newVersion) {
  console.log(`bump-dev-version: 无需更新 (已是 ${newVersion})`);
  process.exit(0);
}
manifest.version_name = newVersion;
fs.writeFileSync(LOCAL_MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
console.log(`bump-dev-version: → ${newVersion} (写入 manifest.local.json)`);
