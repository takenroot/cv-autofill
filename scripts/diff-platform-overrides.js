#!/usr/bin/env node
// 对比 prototype/cv-autofill.user.js 的 PLATFORM_OVERRIDES（旧事实源）与
// extension/content/platforms/*.js 适配器的 getOverrides()（新事实源）。
//
// 输出三段:
//   ✅ 已迁移（适配器 selector 与 user.js 一致）
//   ⚠️  selector 不一致（key 在两边都有但 selector 不同）
//   ❌  user.js 仍有遗留（key 只在 user.js，适配器没有）
//
// 用法: node scripts/diff-platform-overrides.js
// 退出码: 0 = 完全一致 / 1 = 有遗留或不一致
// 第三阶段 PLATFORM_OVERRIDES 删除后,此脚本会自然报"全部遗留",届时退役。

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../prototype/cv-autofill.user.js');
const PLATFORMS_DIR = path.join(__dirname, '../extension/content/platforms');

function loadPlatformOverrides() {
  const src = fs.readFileSync(SRC, 'utf8');
  // 抠出 const PLATFORM_OVERRIDES = { ... }; 字面量
  const m = src.match(/const PLATFORM_OVERRIDES = (\{[\s\S]*?\n  \};)/);
  if (!m) throw new Error('找不到 PLATFORM_OVERRIDES 字面量,user.js 结构变了');
  // 把捕获的 object literal 包装成 IIFE 求值
  const literal = m[1].replace(/\n  \};[\s\S]*$/, '\n}');
  return eval('(' + literal + ')');
}

function loadAdapterOverrides(file) {
  // 适配器是 ESM,Node 里用 vm + 去 export 关键字执行
  const code = fs.readFileSync(path.join(PLATFORMS_DIR, file), 'utf8');
  const body = code.replace(/^\s*export\s+/gm, '');
  const vm = require('vm');
  const sandbox = { module: { exports: {} }, exports: {} };
  vm.createContext(sandbox);
  // 把 export 后的函数定义暴露到 sandbox,模拟 ESM 默认导出
  vm.runInContext(
    body + '\nmodule.exports = { detect, getOverrides, getNotes };',
    sandbox
  );
  const getOverrides = sandbox.module.exports.getOverrides;
  return typeof getOverrides === 'function' ? getOverrides() : {};
}

function flatten(byHost) {
  // byHost[host][editType|*][key] = selector
  // 展平为 [{ host, editType, key, selector }]
  const out = [];
  for (const [host, sections] of Object.entries(byHost)) {
    for (const [editType, keys] of Object.entries(sections)) {
      if (!keys || typeof keys !== 'object') continue;
      for (const [key, sel] of Object.entries(keys)) {
        out.push({ host, editType, key, selector: sel });
      }
    }
  }
  return out;
}

function normalizeAdapterValue(v) {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && typeof v.selector === 'string') return v.selector;
  return null;
}

function flattenAdapter(overrides) {
  // 支持平铺或按 section 分组;带 '*' 的也展开
  const out = [];
  if (!overrides) return out;
  // 判定是否按 section 分组
  const values = Object.values(overrides);
  const isGrouped = values.some((v) => v && typeof v === 'object' && !v.selector && !(v instanceof RegExp));
  if (!isGrouped) {
    for (const [key, v] of Object.entries(overrides)) {
      const sel = normalizeAdapterValue(v);
      if (sel) out.push({ section: '*', key, selector: sel });
    }
    return out;
  }
  for (const [section, keys] of Object.entries(overrides)) {
    if (!keys || typeof keys !== 'object' || keys.selector) continue;
    for (const [key, v] of Object.entries(keys)) {
      const sel = normalizeAdapterValue(v);
      if (sel) out.push({ section, key, selector: sel });
    }
  }
  return out;
}

// 第二阶段只迁移 education / experience / projects 三模块相关 override。
// 其它(基本信息/求职意向/语言能力/技能标签/家庭成员等)不在第二阶段范围内,
// user.js 里仍保留为 fallback,脚本不报遗留。
const MIGRATABLE_KEYS = new Set([
  // education
  'school', 'major', 'degree', 'campus',
  // experience
  'company', 'position', 'highlights', 'achievements', 'workContent', 'workAchievement',
  // projects
  'projectName', 'projectRole', 'projectLink', 'projectSummary', 'projectAchievement',
  'projectAchievements', 'projectDesc', 'projectAchievement',
]);

function isMigratable(entry) {
  // editType 是 eduExp / workExp 的一律迁移(整段归属教育/工作)
  if (entry.editType === 'eduExp' || entry.editType === 'workExp') return true;
  // editType 是 * 的按 key 名筛
  return MIGRATABLE_KEYS.has(entry.key);
}

function main() {
  const platformFiles = fs.readdirSync(PLATFORMS_DIR).filter((f) => f.endsWith('.js')).sort();
  const oldByHost = loadPlatformOverrides();
  const oldFlat = flatten(oldByHost);

  // 把旧的按 host → 按平台文件映射
  const hostToFile = {
    'www.zhipin.com': 'zhipin.js',
    'c.liepin.com': 'liepin.js',
    'i.zhaopin.com': 'zhaopin.js',
    'c.iguopin.com': 'guopin.js',
  };

  let totalIssues = 0;

  for (const file of platformFiles) {
    const host = Object.keys(hostToFile).find((h) => hostToFile[h] === file);
    if (!host) continue; // generic.js 等不参与对比
    const allOldEntries = oldFlat.filter((e) => e.host === host);
    const oldEntries = allOldEntries.filter(isMigratable);
    const outOfScope = allOldEntries.filter((e) => !isMigratable(e));
    if (oldEntries.length === 0 && outOfScope.length === 0) {
      console.log(`\n## ${file} (${host}): user.js 无遗留,跳过`);
      continue;
    }

    let adapterOverrides;
    try {
      adapterOverrides = loadAdapterOverrides(file);
    } catch (e) {
      console.log(`\n## ${file} (${host}): ❌ 适配器加载失败 - ${e.message}`);
      totalIssues++;
      continue;
    }
    const newFlat = flattenAdapter(adapterOverrides);

    console.log(`\n## ${file} (${host})`);

    // 已迁移且一致
    const matched = [];
    // selector 不一致
    const conflicts = [];
    // 适配器有但 user.js 没有（额外补充,不算违规）
    const extras = [];
    // user.js 有但适配器没有
    const missing = [];

    for (const old of oldEntries) {
      // 适配器可能有 section 分组;按 editType 推断 section
      const sectionHint = { eduExp: 'education', workExp: 'experience' }[old.editType] || '*';
      const candidate = newFlat.find((n) => n.key === old.key && (n.section === sectionHint || n.section === '*'));
      if (!candidate) {
        missing.push(old);
      } else if (candidate.selector === old.selector) {
        matched.push({ ...old, section: candidate.section });
      } else {
        conflicts.push({ ...old, adapterSelector: candidate.selector, adapterSection: candidate.section });
      }
    }
    const matchedKeys = new Set(matched.map((m) => `${m.section}.${m.key}`));
    for (const n of newFlat) {
      if (!matchedKeys.has(`${n.section}.${n.key}`)) extras.push(n);
    }

    if (matched.length) {
      console.log(`  ✅ 已迁移 ${matched.length} 个 key (selector 一致)`);
      for (const m of matched) console.log(`     - ${m.section === '*' ? '*' : m.section}.${m.key}`);
    }
    if (conflicts.length) {
      console.log(`  ⚠️  selector 不一致 ${conflicts.length} 个`);
      for (const c of conflicts) {
        console.log(`     - ${c.key}: user.js="${c.selector}" vs 适配器=${c.adapterSection}."${c.adapterSelector}"`);
      }
      totalIssues += conflicts.length;
    }
    if (missing.length) {
      console.log(`  ❌ user.js 仍有遗留 ${missing.length} 个`);
      for (const m of missing) console.log(`     - ${m.editType === '*' ? '*' : m.editType}.${m.key} = "${m.selector}"`);
      totalIssues += missing.length;
    }
    if (extras.length) {
      console.log(`  ℹ️  适配器额外补充 ${extras.length} 个（推测/通用 selector,不算违规）`);
      for (const e of extras) console.log(`     - ${e.section === '*' ? '*' : e.section}.${e.key}`);
    }
    if (outOfScope.length) {
      console.log(`  ⏭️  迁移范围外 ${outOfScope.length} 个（基本信息/求职意向/语言等,保留 user.js fallback）`);
      for (const o of outOfScope) console.log(`     - ${o.editType === '*' ? '*' : o.editType}.${o.key}`);
    }
  }

  console.log('');
  if (totalIssues === 0) {
    console.log('✅ user.js PLATFORM_OVERRIDES 已全部迁移到适配器,零遗留零冲突');
    process.exit(0);
  } else {
    console.log(`❌ 发现 ${totalIssues} 处问题:user.js 还有遗留或 selector 不一致`);
    process.exit(1);
  }
}

main();
