// suggest-fields: probe 转储 → 词典查表 → 字段归纳报告(替代"AI 读输出做归纳")
// 输入: test/probes/<platform>.json + schema/labels.json + schema/cv-superset.schema.json
// 输出: ✅ 已知字段确认 / 🆕 已有字段在新平台出现 / ❓ 未见过的 label(等人起名) / 📈 tier 变化建议
// --apply: 只做增量安全操作(🆕 的 x-platforms 加平台 id + labels.json 补别名); 新 key 永不自动创建
// 用法: node scripts/suggest-fields.js <platform> [--apply]
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const META_KEYS = new Set(['inputType']);
const KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;

// label 规范化: 与 labels-json.test.js 同一条规则
const norm = (s) => (s || '').replace(/[\s*:*：　]/g, '');
// placeholder 提示语 → 裸 label: "请输入公司名称" → "公司名称"
const denoise = (s) => norm(s).replace(/^(请输入|请选择|请填写|请选|点击选择|选择)/, '');

function buildIndex(labels) {
  const global = new Map(); // normLabel → Set<key>
  const bySection = new Map(); // section → normLabel → Set<key>
  for (const [key, entry] of Object.entries(labels)) {
    if (key.startsWith('_')) continue;
    const section = key.split('.')[0];
    for (const [plat, pe] of Object.entries(entry)) {
      if (META_KEYS.has(plat)) continue;
      for (const raw of pe.labels || []) {
        for (const nl of [norm(raw), denoise(raw)]) {
          if (!nl) continue;
          if (!global.has(nl)) global.set(nl, new Set());
          global.get(nl).add(key);
          if (!bySection.has(section)) bySection.set(section, new Map());
          const sm = bySection.get(section);
          if (!sm.has(nl)) sm.set(nl, new Set());
          sm.get(nl).add(key);
        }
      }
    }
  }
  return { global, bySection };
}

function suggest(platformId, apply) {
  const probe = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/probes', `${platformId}.json`), 'utf8'));
  const labels = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/labels.json'), 'utf8'));
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/cv-superset.schema.json'), 'utf8'));
  const { global, bySection } = buildIndex(labels);
  const ignore = new Set(((labels._ignore || {})[platformId] || []).map(norm));

  const matched = []; // {label, key, module}
  const newPlatform = []; // {label, key, module} 已有字段, 该平台首次出现
  const unknown = []; // {label, module, field}
  const seenKey = new Set();

  for (const mod of probe.modules) {
    const all = [...mod.fields, ...(mod.dialogFields || [])];
    for (const f of all) {
      // 候选文本: label / placeholder / 多行文本的首行(Boss 无 label, 示例文案首行是稳定标识)
      const cands = [];
      for (const raw of [f.label, f.placeholder]) {
        if (!raw) continue;
        cands.push(raw);
        const firstLine = raw.split('\n')[0].trim();
        if (firstLine && firstLine !== raw) cands.push(firstLine);
      }
      let key = null, multi = null;
      for (const c of cands) {
        for (const nl of [norm(c), denoise(c)]) {
          if (!nl || ignore.has(nl)) continue;
          // section 内优先(消歧: boss "技能标签" 同时是 experience.skillTags 和 projects.tags 的别名)
          const sm = mod.section ? bySection.get(mod.section) : null;
          const hit = (sm && sm.get(nl)) || global.get(nl);
          if (hit && hit.size === 1) { key = [...hit][0]; break; }
          if (hit && hit.size > 1) {
            const keys = [...hit];
            // 一对多是平台特性(Boss "本科 / 全日制" 组合选择器 → degree+degreeType): 全部已知则算多重命中
            multi = keys;
            key = keys[0];
          }
        }
        if (key) break;
      }
      const label = f.label || f.placeholder || f.name || f.id || '(无标识)';
      if (!key) {
        const n = norm(label);
        if (!ignore.has(n) && label !== '(无标识)') unknown.push({ label, module: mod.name, field: f });
      } else {
        const keys = multi || [key];
        for (const k of keys) {
          matched.push({ label, key: k, module: mod.name, field: f });
          if (!seenKey.has(k)) {
            seenKey.add(k);
            const entry = labels[k];
            if (entry && !entry[platformId]) newPlatform.push({ label, key: k, module: mod.name, field: f });
          }
        }
      }
    }
  }

  // tier 建议: core=≥3 平台必填, common=≥2 平台出现, longtail=单平台(含 🆕 建议后)
  const schemaFields = {};
  for (const [name, def] of Object.entries(schema.properties.profile.properties)) {
    if (!name.startsWith('_')) schemaFields[`profile.${name}`] = def;
  }
  const SECTION_DEFS = { experience: 'experienceItem', education: 'educationItem', projects: 'projectItem', skills: 'skillItem', certificate: 'certificateItem', language: 'languageItem', training: 'trainingItem', summary: 'summaryItem', family: 'familyItem', computer: 'computerItem', socialPractice: 'socialPracticeItem', paper: 'paperItem', research: 'researchItem' };
  for (const [section, defName] of Object.entries(SECTION_DEFS)) {
    for (const [name, def] of Object.entries(schema.$defs[defName].properties || {})) {
      if (!name.startsWith('_')) schemaFields[`${section}.${name}`] = def;
    }
  }
  const tierChanges = [];
  const affected = new Set(newPlatform.map((x) => x.key));
  for (const key of affected) {
    const def = schemaFields[key];
    if (!def || !Array.isArray(def['x-platforms'])) continue;
    const plats = new Set(def['x-platforms']);
    plats.add(platformId);
    const requiredCount = [...plats].filter((p) => (labels[key] && labels[key][p] && labels[key][p].required) || p === platformId).length;
    const tier = plats.size === 1 ? 'longtail' : requiredCount >= 3 ? 'core' : 'common';
    if (tier !== (def['x-tier'] || 'longtail')) tierChanges.push({ key, from: def['x-tier'] || 'longtail', to: tier, platforms: plats.size });
  }

  // 报告
  console.log(`## ${platformId} 字段归纳报告\n`);
  console.log(`✅ 命中已知字段 ${matched.length} 处(${seenKey.size} 个不同 key)`);
  if (newPlatform.length) {
    console.log(`\n🆕 已有字段在该平台首次出现 ${newPlatform.length} 个:`);
    for (const x of newPlatform) console.log(`   ${x.label} → ${x.key} (${x.module})`);
  }
  if (unknown.length) {
    console.log(`\n❓ 未见过的 label ${unknown.length} 个(起 camelCase 名后加进 schema + labels.json, 或确认不收录加进 _ignore):`);
    for (const x of unknown) console.log(`   "${x.label}" (${x.module}, ${x.field.tag}:${x.field.type || '-'})`);
  }
  if (tierChanges.length) {
    console.log(`\n📈 tier 变化建议:`);
    for (const t of tierChanges) console.log(`   ${t.key}: ${t.from} → ${t.to} (${t.platforms} 平台)`);
  }

  if (apply && newPlatform.length) {
    for (const x of newPlatform) {
      const def = schemaFields[x.key];
      if (def && !def['x-platforms'].includes(platformId)) def['x-platforms'].push(platformId);
      const entry = labels[x.key];
      entry[platformId] = { labels: [x.label], required: x.field ? !!x.field.required : true };
    }
    fs.writeFileSync(path.join(ROOT, 'schema/cv-superset.schema.json'), JSON.stringify(schema, null, 2) + '\n');
    fs.writeFileSync(path.join(ROOT, 'schema/labels.json'), JSON.stringify(labels, null, 2) + '\n');
    console.log(`\n--apply: schema x-platforms +${newPlatform.length} 处, labels.json 已补别名。tier 变化请人工审查后调 x-tier。`);
  }
  return { matched, newPlatform, unknown, tierChanges };
}

if (require.main === module) {
  const platformId = process.argv[2];
  if (!platformId) {
    console.error('用法: node scripts/suggest-fields.js <platform> [--apply]');
    process.exit(1);
  }
  const apply = process.argv.includes('--apply');
  const r = suggest(platformId, apply);
  if (!apply && r.newPlatform.length) console.log(`\n(加 --apply 可把 🆕 增量写进 schema/labels.json)`);
}

module.exports = { suggest, buildIndex, norm, denoise };
