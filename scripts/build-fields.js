// 从 schema/cv-superset.schema.json 生成 schema/fields.json
// fields.json 是下游项目(如 CV)的唯一上游接口:点路径 key + platforms + tier + 版本戳
// 本项目只维护平台事实(字段存不存在/几个平台要/评分分层),不维护下游实现状态——
// "下游是否已吸收某字段"由下游自己 diff fields.json 得出,接口里不放 status,永不滞后
// tier 规则: core=≥3 平台必填, common=≥2 平台出现, longtail=单平台
//   必填性取自 labels.json;schema 的 x-tier 仅作人工 override(与计算值不同时保留并告警)
// 规则: fields.json 是生成物,从不手改;schema 变了跑一遍本脚本,git diff 即变更审查
// 用法: node scripts/build-fields.js
const fs = require('fs');
const path = require('path');

const SCHEMA_PATH = path.join(__dirname, '../schema/cv-superset.schema.json');
const LABELS_PATH = path.join(__dirname, '../schema/labels.json');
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
  family: 'familyItem',
  award: 'awardItem',
  computer: 'computerItem',
  socialPractice: 'socialPracticeItem',
  paper: 'paperItem',
  research: 'researchItem',
};

function computeTier(dotKey, platforms, labels) {
  if (platforms.length <= 1) return 'longtail';
  const entry = labels[dotKey] || {};
  const requiredCount = platforms.filter((p) => entry[p] && entry[p].required).length;
  return requiredCount >= 3 ? 'core' : 'common';
}

function buildFields(schema, labels) {
  const fields = {};
  const overrides = []; // x-tier 与计算值不一致的人工判断,列出来供审查

  const put = (dotKey, def) => {
    const platforms = def['x-platforms'];
    // x-platforms: [] = 平台无此字段(纯下游自有,如 timeline),不进 fields.json
    if (!Array.isArray(platforms) || platforms.length === 0) return;
    const computed = computeTier(dotKey, platforms, labels || {});
    const manual = def['x-tier'];
    if (manual && manual !== computed) overrides.push({ key: dotKey, manual, computed });
    fields[dotKey] = {
      platforms,
      tier: manual || computed,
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
  return { version: schema.version, fields: sorted, _overrides: overrides };
}

function render(data) {
  return JSON.stringify(data, null, 2) + '\n';
}

if (require.main === module) {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const labels = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf8'));
  if (!schema.version) {
    console.error('❌ schema 缺顶层 version 字段');
    process.exit(1);
  }
  const out = buildFields(schema, labels);
  const overrides = out._overrides;
  delete out._overrides;
  fs.writeFileSync(OUT_PATH, render(out));
  const n = Object.keys(out.fields).length;
  console.log(`✅ 生成 ${path.relative(process.cwd(), OUT_PATH)}: ${n} 个字段, version ${out.version}`);
  if (overrides.length) {
    console.log(`⚠️  ${overrides.length} 个 x-tier 人工 override 与计算值不同(保留人工值):`);
    for (const o of overrides) console.log(`   ${o.key}: schema=${o.manual} 计算=${o.computed}`);
  }
}

module.exports = { buildFields, render };
