// schema/labels.json 一致性测试
// labels.json = 别名词典 + 每平台事实(必填/备注), 是 suggest-fields 查表和 build-matrix 生成的数据源
// 规则:
//   1. 每个 key 必须存在于 fields.json(即 schema)且命名过 camelCase 点路径正则
//   2. key 的平台集合必须与 fields.json platforms 完全一致(schema 是平台事实源,词典不得漂移)
//   3. 同平台同 section 内一个 label 不得映射到两个 key(跨 section 允许,由 probe 模块上下文消歧)
//   4. 平台 id 必须在已知集合内;labels 非空;required 为布尔
//
// 2026-08-23 迁移自 test/labels-json.test.js。
// 用法: node scripts/validate/labels-json.js
const fs = require('fs');
const path = require('path');

// scripts/validate/ 上溯两级到仓库根
const ROOT = path.join(__dirname, '..', '..');
const labels = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/labels.json'), 'utf8'));
const fields = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/fields.json'), 'utf8')).fields;

const KNOWN_PLATFORMS = new Set(['boss', 'liepin', 'zhaopin', 'gkld', 'chn', 'gp', 'sgcc', 'nowcoder']);
const KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
const META_KEYS = new Set(['inputType']);

let errors = 0;
const fail = (msg) => { errors++; console.error('❌ ' + msg); };

for (const [key, entry] of Object.entries(labels)) {
  if (key.startsWith('_')) continue; // _ignore 等元数据块
  if (!KEY_RE.test(key)) fail(`key 命名违规: ${key}`);
  if (!fields[key]) fail(`key 不在 fields.json: ${key}`);
  else {
    const lp = Object.keys(entry).filter((k) => !META_KEYS.has(k)).sort();
    const fp = [...fields[key].platforms].sort();
    if (JSON.stringify(lp) !== JSON.stringify(fp)) {
      fail(`平台集合不一致 ${key}: labels.json [${lp}] vs fields.json [${fp}]`);
    }
  }
  for (const [plat, pe] of Object.entries(entry)) {
    if (META_KEYS.has(plat)) continue;
    if (!KNOWN_PLATFORMS.has(plat)) fail(`未知平台 id: ${key}.${plat}`);
    if (!Array.isArray(pe.labels) || pe.labels.length === 0) fail(`labels 为空: ${key}.${plat}`);
    if (typeof pe.required !== 'boolean') fail(`required 非布尔: ${key}.${plat}`);
  }
}

// 同平台同 section label 撞车检查
// 白名单: 平台真实的"一格填两字段"组合选择器(Boss 学历="本科 / 全日制" → degree+degreeType)
const COLLISION_WHITELIST = new Set(['boss|education|本科/全日制']);
const seen = new Map(); // `${plat}|${section}|${label}` → key
for (const [key, entry] of Object.entries(labels)) {
  if (key.startsWith('_')) continue;
  const section = key.split('.')[0];
  for (const [plat, pe] of Object.entries(entry)) {
    if (META_KEYS.has(plat)) continue;
    for (const raw of pe.labels || []) {
      const label = raw.replace(/[\s*:*：]/g, '');
      const sig = `${plat}|${section}|${label}`;
      if (seen.has(sig) && seen.get(sig) !== key && !COLLISION_WHITELIST.has(sig)) {
        fail(`label 撞车: ${plat} "${label}" → ${seen.get(sig)} 与 ${key}`);
      } else {
        seen.set(sig, key);
      }
    }
  }
}

if (errors) {
  console.error(`\n${errors} 个错误`);
  process.exit(1);
}
console.log(`✅ labels.json ${Object.keys(labels).filter((k) => !k.startsWith('_')).length} keys, 与 fields.json 一致, 命名/撞车检查全过`);
