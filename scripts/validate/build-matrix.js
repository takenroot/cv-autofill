// PLATFORM_FIELDS.md 新鲜度测试: 内存重生成 vs 已提交文件 byte-diff
// 表格区间的唯一事实源是 schema + labels.json —— 改了它们必须跑 node scripts/build-matrix.js
// 用法: node scripts/validate/build-matrix.js
//
// 2026-08-23 迁移自 test/build-matrix.test.js。
const fs = require('fs');
const path = require('path');
const { buildMatrix } = require('../../scripts/build-matrix.js');

// scripts/validate/ 上溯两级到仓库根
const ROOT = path.join(__dirname, '..', '..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/cv-superset.schema.json'), 'utf8'));
const labels = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/labels.json'), 'utf8'));
const committed = fs.readFileSync(path.join(ROOT, 'docs/PLATFORM_FIELDS.md'), 'utf8');

const regenerated = buildMatrix(schema, labels, committed);
if (regenerated === committed) {
  console.log('✅ PLATFORM_FIELDS.md 与 schema+labels.json 同步');
  process.exit(0);
}

// 找第一个差异行帮人定位
const a = committed.split('\n');
const b = regenerated.split('\n');
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  if (a[i] !== b[i]) {
    console.error(`❌ PLATFORM_FIELDS.md 过时(第 ${i + 1} 行起不一致)。跑: node scripts/build-matrix.js`);
    console.error(`  已提交: ${a[i]}`);
    console.error(`  应生成: ${b[i]}`);
    break;
  }
}
process.exit(1);
