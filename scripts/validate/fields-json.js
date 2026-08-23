// fields.json 新鲜度测试:内存重新生成 vs 已提交文件,不一致即红
// 防"手改 schema 忘跑 build-fields.js"——和 CV 侧 fields-sync.mjs 用同一条命名规则,两端同规则才抓得住分歧
//
// 2026-08-23 迁移自 test/fields-json.test.js。
// 用法: node scripts/validate/fields-json.js
const fs = require('fs');
const path = require('path');
const { buildFields, render } = require('../../scripts/build-fields.js');

const SCHEMA_PATH = path.join(__dirname, '..', '..', 'schema', 'cv-superset.schema.json');
const LABELS_PATH = path.join(__dirname, '..', '..', 'schema', 'labels.json');
const FIELDS_PATH = path.join(__dirname, '..', '..', 'schema', 'fields.json');

const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
const labels = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf8'));
const out = buildFields(schema, labels);
delete out._overrides; // 仅 CLI 展示用,不进 fields.json
const expected = render(out);
const actual = fs.existsSync(FIELDS_PATH) ? fs.readFileSync(FIELDS_PATH, 'utf8') : '';

let failed = false;

if (expected !== actual) {
  failed = true;
  console.error('❌ fields.json 过时:schema 有改动但没重新生成。跑 node scripts/build-fields.js');
  const e = JSON.parse(expected).fields;
  const a = actual ? JSON.parse(actual).fields : {};
  for (const k of Object.keys(e)) if (!a[k]) console.error(`   + 缺 ${k}`);
  for (const k of Object.keys(a)) if (!e[k]) console.error(`   - 多余 ${k}`);
  for (const k of Object.keys(e)) {
    if (a[k] && JSON.stringify(e[k]) !== JSON.stringify(a[k])) console.error(`   ~ 不一致 ${k}`);
  }
}

// 命名规则机检(与 CV fields-sync 同一条):点路径 camelCase,中文 key 物理不可回归
const KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
const fields = JSON.parse(expected).fields;
for (const key of Object.keys(fields)) {
  if (!KEY_RE.test(key)) {
    failed = true;
    console.error(`❌ key 不符合命名规则: ${key}`);
  }
}

// tier 只许三态(core/common/longtail)——这是本项目对字段的唯一判断,实现状态不归我们管
for (const [key, def] of Object.entries(fields)) {
  if (!['core', 'common', 'longtail'].includes(def.tier)) {
    failed = true;
    console.error(`❌ ${key} tier 非法: ${def.tier}`);
  }
}

if (failed) process.exit(1);
console.log(`✅ fields.json 与 schema 同步,${Object.keys(fields).length} 个字段,命名/分层规则全过`);
