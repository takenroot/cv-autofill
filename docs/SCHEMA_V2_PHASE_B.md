# Schema v2 — Phase B (cv-autofill 侧升级)

> 交接文档 (2026-08-19). cv 侧 Phase A 已完成并合入 main。
> **状态 (2026-08-20): 本文动作清单已全部完成并合入 main。** 当前引擎已读 `startDate`/`endDate`、`workYears`、`nativePlace`、degreeType/jobStatus 码映射;`schema/fields.json` 已同步;扩展 content.js 已重建。本文作为历史记录保留。

## v2 变更摘要 (相对 cv-autofill 现有字典)

- `period` 文本 → `startDate`/`endDate` 双字段 (YYYY-MM 月精度, endDate 省略=至今); `certificate.period` → 单点 `date`
- `achievements`/`honors` → `highlights`; `skillTags` → `tags`; `courses` 字符串 → 数组
- `profile.experience` → `workYears`; `profile.location` → `nativePlace` (名实合一: 这字段一直是**籍贯**)
- `degreeType` 存码 `fulltime/parttime/selftaught`; `jobStatus` 存码 `available/open/passive/unavailable` — 中文展示映射表在 cv `config.js CODE_LABELS`
- `expectJobs` 去掉单元素数组包装 (wrap1) → 单对象 `{title, jobType, salary:{low,high}, cities[]}`
- `profile.timeline` 僵尸字段删除
- 空值省略: `""`/`[]`/纯空格串不落数据
- 完整 schemaVersion: `2026-08-19`

## 动作清单

1. `schema/cv-superset.schema.json`: 属性名改 v2; degreeType enum 改码; version bump。`labels.json` 锁步改键 (labels-json.test.js 强制集合相等)。跑 `build-fields.js` + `build-matrix.js` 重新生成。
2. 引擎 `prototype/cv-autofill.user.js` 的 `normalizeCv`:
   - 读 `startDate`/`endDate` (沿用现有 dual-read 惯例兼容 period)
   - `workYears` 改名跟上
   - **`nativePlace` 修语义错位**: 籍贯填籍贯框, 平台的「现居地/所在地」框停填 (v1 一直拿它填所在地是错的)
   - degreeType/jobStatus 加 码→中文 label 映射 (fillBossDegree 等按中文点选平台选项)
   - 跑 `build-extension.js` 重新生成 content.js
3. fixtures 和 e2e 测试更新。
4. 产出新 `fields.json` → 给 cv 仓库重新 vendor (替换 `cv/site/fields.json`), 应和 cv 侧 Phase A 手改版逐字节一致, 不一致以 autofill 生成物为准。cv 侧跑 `node test/fields-sync.mjs` 对账。

## 不做的事

- cv-autofill 原字典数据保持不动 (全部在新分支)
- 不新增「所在地」等 cv 没有的字段进 cv schema (YAGNI, 有需求再加)
- JSON Resume 导出转换器是独立 feature, 不在本 Phase
