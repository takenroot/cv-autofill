# docs/ 目录索引

> 本目录下的文档按"角色"分类。每篇文档都有明确的受众和用途,避免后续维护时混淆。

## 文档分类

| 文档 | 角色 | 受众 |
|---|---|---|
| [`README.md`](./README.md) | **本目录索引** — 文档分类 + 更新规则 | 维护者(本目录 source of truth) |
| [`PLATFORM_FIELDS.md`](./PLATFORM_FIELDS.md) | **生成物/事实源** — 字段 × 平台矩阵(由 `scripts/build-matrix.js` 从 schema 生成,表格区间为生成物) | 字段映射、新平台字段查表 |
| [`PLATFORM_RULES.md`](./PLATFORM_RULES.md) | **设计规范** — 平台适配器 7 方法接口规范 + 控件策略 + 字段转换规范 + 新平台 SOP | 加新平台、写适配器时 |
| [`PLATFORM_RULES_ROADMAP.md`](./PLATFORM_RULES_ROADMAP.md) | **历史档案** — 平台规则改造 5 阶段(基础设施/迁移/引擎无特例/chn 雪藏/牛客网)的执行记录(全部完成 ✅) | 历史追溯、决策依据 |
| [`SGCC_ADAPTER_PLAN.md`](./SGCC_ADAPTER_PLAN.md) | **待执行计划** — SGCC 接入扩展主路径的 6 阶段路线图 | 启动 SGCC 工作时 |
| [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) | **已修复问题归档** — 2026-08-18 实测 12 个问题的清单(已全部处置,P0/P1 全修) | bug 排查、回归参考 |
| [`../ROADMAP.md`](../ROADMAP.md) | **项目总览路线图** — 状态快照 + 优先级排序 + 文档索引 | 维护者、决策者 |

## 与顶层文件的关系

```
README.md          ← 项目入口
AGENTS.md          ← AI agent 工作约定(本目录的 source of truth)
ROADMAP.md         ← 项目路线图(本文档的 source of truth)
CHANGELOG.md       ← 变更日志(本文档的历史依据)
docs/
├── README.md      ← docs/ 索引(本文件)
└── *.md           ← 6 个 markdown 文档(本 README.md + 5 篇专项)
```

## 文档更新规则

- 修改任何 docs/ 文档 → 检查是否需要同步更新 ROADMAP.md / CHANGELOG.md / AGENTS.md
- 新增 docs/ 文档 → 在本 README.md 加索引 + 在 ROADMAP.md §六 文档索引加链接
- 删除 docs/ 文档 → 先把内容转 GitHub Issue,再软档为 `docs/archive/` (当前没有 archive 目录)

## docs/ 当前状态(2026-08-23)

- ✅ 6 个 markdown 文档全部活跃维护中(本 README.md + 5 篇专项)
- ✅ 不在 docs/ 内的内容(如 test/ 数据)已 gitignore,见 `AGENTS.md` §公开仓库 vs 本地工作目录
- ✅ 已知问题已转 GitHub Issue 跟踪(详见仓库 Issues 页)
- ✅ PLATFORM_FIELDS.md 是 build-matrix 生成物,严禁手改表格区间(由 `<!-- matrix:* -->` / `<!-- /matrix -->` 标记包裹的部分)