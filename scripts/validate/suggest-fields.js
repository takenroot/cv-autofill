// suggest-fields 夹具回归: 用已提交的 test/probes/boss.json(Boss 离线 DOM 转储)验证词典查表
// boss 的字段数据已完整播种进 labels.json, 所以应全命中、零 ❓、零 🆕
// 若 probe.js 转储格式变化或 labels.json 播种缺失, 此测试会变红
// 用法: node scripts/validate/suggest-fields.js
//
// 2026-08-23: 迁移自 test/suggest-fields.test.js。test/probes/ 是本地工作目录(公开仓库不含),
// 本地用户需从历史 commit 恢复 test/probes/boss.json 才能跑。
const { suggest } = require('../../scripts/suggest-fields.js');

const r = suggest('boss', false);

let errors = 0;
const fail = (msg) => { errors++; console.error('❌ ' + msg); };

if (r.unknown.length) fail(`boss 应零 ❓, 实际 ${r.unknown.length}: ${r.unknown.map((x) => x.label).slice(0, 5).join(' | ')}`);
if (r.newPlatform.length) fail(`boss 应零 🆕, 实际: ${r.newPlatform.map((x) => x.key).join(', ')}`);

const keys = new Set(r.matched.map((x) => x.key));
for (const k of ['experience.company', 'experience.summary', 'education.school', 'education.degree', 'education.degreeType', 'projects.name', 'projects.summary']) {
  if (!keys.has(k)) fail(`boss 应命中 ${k}`);
}

if (errors) {
  console.error(`\n${errors} 个错误`);
  process.exit(1);
}
console.log(`\n✅ suggest-fields 夹具回归通过: ${r.matched.length} 处命中, ${keys.size} 个 key, 零 ❓ 零 🆕`);
