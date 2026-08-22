// 从 schema + labels.json 重新生成 docs/PLATFORM_FIELDS.md 的表格(标记区间内的内容)
// 表间散文(命名陷阱/数据来源/分层结论)不动 —— 只替换 <!-- matrix:xxx --> ... <!-- /matrix --> 之间
// 用法: node scripts/build-matrix.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SCHEMA_PATH = path.join(ROOT, 'schema/cv-superset.schema.json');
const LABELS_PATH = path.join(ROOT, 'schema/labels.json');
const DOC_PATH = path.join(ROOT, 'docs/PLATFORM_FIELDS.md');

const PLATFORMS = [
  ['boss', 'Boss'],
  ['liepin', '猎聘'],
  ['zhaopin', '智联'],
  ['gkld', '雷达'],
  ['chn', '国能'],
  ['gp', '国聘'],
  ['nowcoder', '牛客'],
];
const META_KEYS = new Set(['inputType']);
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
};
const ARRAY_SECTIONS = new Set(['experience', 'education', 'projects', 'skills', 'certificate', 'language', 'training', 'family', 'award']);

// 别名展示: 过滤示例文案类 label(Boss 的 "例如:..." / 首行示例 / 组合选择器值 "本科 / 全日制"), 只留术语
function displayAliases(entry) {
  const all = [];
  for (const [plat, pe] of Object.entries(entry)) {
    if (META_KEYS.has(plat)) continue;
    for (const l of pe.labels || []) all.push(l);
  }
  const terms = all.filter((l) => !l.includes('例如') && !/^\d、/.test(l) && !l.includes('\n') && l.length <= 15 && !l.includes('…') && !l.includes(' / '));
  const uniq = [...new Set(terms.length ? terms : all.slice(0, 1))];
  return uniq.join('/');
}

// 混合区(第四节)的 key 展示: skills.name → skills[].name, language → languages[], summary.items → summary.items[]
function displayKey(dotKey, prefixed) {
  const [section, field] = dotKey.split('.');
  if (!prefixed) return `\`${field}\``;
  if (section === 'summary') return '`summary.items[]`';
  const plural = section === 'language' ? 'languages' : section;
  return `\`${plural}[].${field}\``;
}

function sectionKeys(schema, section) {
  const def = schema.$defs[SECTION_DEFS[section]];
  return Object.keys(def.properties || {}).filter((n) => !n.startsWith('_')).map((n) => `${section}.${n}`);
}

function profileKeys(schema) {
  return Object.keys(schema.properties.profile.properties)
    .filter((n) => !n.startsWith('_') && Array.isArray(schema.properties.profile.properties[n]['x-platforms']) && schema.properties.profile.properties[n]['x-platforms'].length > 0)
    .map((n) => `profile.${n}`);
}

function table(keys, labels, { prefixed = false, onlyPlatforms = null } = {}) {
  const plats = onlyPlatforms ? PLATFORMS.filter(([id]) => onlyPlatforms.includes(id)) : PLATFORMS;
  const header = `| canonical 字段 | 平台别名 | ${plats.map(([, n]) => n).join(' | ')} | 输入类型 |`;
  const sep = `|---|---|${plats.map(() => '---').join('|')}|---|`;
  const rows = keys.map((dotKey) => {
    const entry = labels[dotKey];
    if (!entry) throw new Error(`labels.json 缺 ${dotKey}, build-matrix 无法生成`);
    const cells = plats.map(([id]) => {
      const pe = entry[id];
      if (!pe) return '—';
      const mark = pe.required ? '✅' : '○';
      return pe.note ? `${mark}(${pe.note})` : mark;
    });
    return `| ${displayKey(dotKey, prefixed)} | ${displayAliases(entry)} | ${cells.join(' | ')} | ${entry.inputType || ''} |`;
  });
  return [header, sep, ...rows].join('\n');
}

// 标记区间定义: 第四节是混合区, 按固定顺序拼五个 section
function regions(schema, labels) {
  const mixedKeys = ['skills', 'summary', 'certificate', 'language', 'training'].flatMap((s) => sectionKeys(schema, s));
  return {
    experience: table(sectionKeys(schema, 'experience'), labels),
    education: table(sectionKeys(schema, 'education'), labels),
    projects: table(sectionKeys(schema, 'projects'), labels),
    mixed: table(mixedKeys, labels, { prefixed: true }),
    family: table(sectionKeys(schema, 'family'), labels, { prefixed: true, onlyPlatforms: ['chn', 'gp'] }),
    award: table(sectionKeys(schema, 'award'), labels, { prefixed: true, onlyPlatforms: ['gp'] }),
    profile: table(profileKeys(schema), labels),
  };
}

function buildMatrix(schema, labels, docText) {
  const regs = regions(schema, labels);
  let out = docText;
  for (const [id, content] of Object.entries(regs)) {
    const re = new RegExp(`(<!-- matrix:${id} -->\n)[\\s\\S]*?(\n<!-- /matrix -->)`);
    if (!re.test(out)) throw new Error(`文档缺标记 <!-- matrix:${id} -->`);
    out = out.replace(re, `$1${content}$2`);
  }
  return out;
}

if (require.main === module) {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const labels = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf8'));
  const doc = fs.readFileSync(DOC_PATH, 'utf8');
  fs.writeFileSync(DOC_PATH, buildMatrix(schema, labels, doc));
  console.log(`✅ 生成 ${path.relative(process.cwd(), DOC_PATH)} 的 7 个表格区间`);
}

module.exports = { buildMatrix };
