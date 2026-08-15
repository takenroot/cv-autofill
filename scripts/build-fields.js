// 从 schema/cv-superset.schema.json 生成 schema/fields.json
// fields.json 是 CV 项目的唯一上游接口(点路径 key + platforms + tier + status + 版本戳)
// 规则: fields.json 是生成物,从不手改;schema 变了跑一遍本脚本,git diff 即变更审查
// 用法: node scripts/build-fields.js
const fs = require('fs');
const path = require('path');

const SCHEMA_PATH = path.join(__dirname, '../schema/cv-superset.schema.json');
const OUT_PATH = path.join(__dirname, '../schema/fields.json');

// section type → $defs 里的 item 定义
const SECTION_DEFS = {
  experience: 'experienceItem',
  education: 'educationItem',
  projects: 'projectItem',
  skills: 'skillItem',
  certificate: 'certificateItem',
  language: 'languageItem',
  training: 'trainingItem',
  summary: 'summaryItem',
};

// x-status → fields.json status。merged = 已并入其他字段(历史,不是候选),不输出
const STATUS_MAP = { current: 'current', proposed: 'proposed' };

function buildFields(schema) {
  const fields = {};

  const put = (dotKey, def) => {
    const status = STATUS_MAP[def['x-status']];
    const platforms = def['x-platforms'];
    // x-platforms: [] = CV 自有字段(如 timeline),平台无此字段,不进 fields.json(归 CV 侧白名单管)
    if (!status || !Array.isArray(platforms) || platforms.length === 0) return;
    fields[dotKey] = {
      platforms,
      tier: def['x-tier'] || 'longtail',
      status,
    };
  };

  for (const [name, def] of Object.entries(schema.properties.profile.properties)) {
    if (name.startsWith('_')) continue;
    put(`profile.${name}`, def);
  }

  for (const [section, defName] of Object.entries(SECTION_DEFS)) {
    const itemDef = schema.$defs[defName];
    if (!itemDef) throw new Error(`$defs.${defName} 缺失,section ${section} 无法展开`);
    for (const [name, def] of Object.entries(itemDef.properties || {})) {
      if (name.startsWith('_')) continue;
      put(`${section}.${name}`, def);
    }
  }

  const sorted = Object.fromEntries(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)));
  return { version: schema.version, fields: sorted };
}

function render(data) {
  return JSON.stringify(data, null, 2) + '\n';
}

if (require.main === module) {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  if (!schema.version) {
    console.error('❌ schema 缺顶层 version 字段');
    process.exit(1);
  }
  const out = buildFields(schema);
  fs.writeFileSync(OUT_PATH, render(out));
  const n = Object.keys(out.fields).length;
  console.log(`✅ 生成 ${path.relative(process.cwd(), OUT_PATH)}: ${n} 个字段, version ${out.version}`);
}

module.exports = { buildFields, render };
