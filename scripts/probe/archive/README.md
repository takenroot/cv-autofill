# scripts/probe/archive/

> **历史探针归档**(2026-08-23 迁移自 `test/probe-archive/`)

## 这是什么

这些是项目早期(2026-08-12 ~ 2026-08-20)针对特定招聘平台写的**散装探针脚本**,每个平台 1 个或多个 `.js` 文件。它们的设计前提是"每个目标网站结构都不同,通用 probe 覆盖不了",所以写 platform-specific 脚本。

## 为什么归档

`scripts/probe.js`(2026-08-20 起主导)是**通用 probe**:
- 配置驱动:`platforms.config.json` 加条目就能跑新平台
- 输出标准格式(可被 `scripts/suggest-fields.js` 消费)
- 不再需要每个平台写脚本

archive/ 下的脚本**保留作为历史参考**,但不推荐用于新平台(除非通用 probe 真的覆盖不了)。

## 当前归档清单

| 平台 | 脚本数 | 状态 |
|---|---|---|
| chenergy (国能) | probe-chenergy.js / -add.js / -tabs.js | ⚠️ 平台雪藏(chn),脚本保留 |
| gkld (公考雷达) | probe-gkld.js / -dialogs.js | ⚠️ 平台不做,脚本保留 |
| liepin (猎聘) | probe-liepin-*.js (7 个) | 📜 早期 7 模块探针,`scripts/probe.js` 已替代 |
| sgcc (国家电网) | probe-sgcc.js | ✅ 标准格式 probe,仍可用(对比 `scripts/probe.js` 通用版的输出) |
| zhaopin (智联招聘) | probe-zhaopin-*.js (9 个) | 📜 早期 9 模块探针,`scripts/probe.js` 已替代 |
| zhipin (Boss直聘) | probe-zhipin-cdp.js | 📜 Boss 反爬,warlock 挡死自动化;此脚本尝试过,失败,弃用 |
| 通用 | probe-cookies.js / probe-resume-links.js / probe-sites.js | 📜 工具脚本 |

## 使用建议

**新平台**: 用 `scripts/probe.js` + `platforms.config.json` 条目。

**老平台 debug**: 如果 `scripts/probe.js` 输出不全,可以参考 archive/ 下对应平台的旧脚本看当时怎么写的。

**迁移新平台适配器**: 通常不需要动 archive/。但若遇到 select 组件特殊 / SPA pushState / iframe 嵌套等通用 probe 解决不了的问题,看 archive/ 里类似平台的实现。

## 已知问题

- archive/ 脚本保留原样,**未跟随 2026-08-23 项目重构**(包括 SCHEMA v2、labels.json 平台集合等更新)
- 部分脚本依赖 `test/cookies/`(本地 cookies,gitignore),需要本地有 cookies 才能跑
- 部分脚本依赖 `test/dom/` 或 `test/probes/`(本地工作目录)

如果需要跑 archive/ 里的脚本,确保:
1. `test/cookies/<平台>.json` 存在
2. Chrome 启动带 `--remote-debugging-port=9222`(如果是 CDP 脚本)
3. 已登录目标网站

## 相关

- `scripts/probe.js` — 通用 probe(替代品)
- `platforms.config.json` — 平台配置
- `docs/PLATFORM_RULES_ROADMAP.md` §四 — chn 雪藏决策
- `docs/KNOWN_ISSUES.md` — Boss 反爬记录