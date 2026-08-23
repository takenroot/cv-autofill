# CV Auto-Fill 项目路线图

> **目的**: 一份总览文件,汇总项目当前状态 + 未来路径。详细设计 / 待执行计划散落在 `docs/` 子目录,本文档给出**索引**和**优先级**。
>
> **状态**: 项目当前已完成 MVP + 多平台适配器 + 平台规则层改造。`docs/PLATFORM_RULES_ROADMAP.md` 5 阶段全部完成。
>
> **下一步重点**: SGCC 接入扩展主路径(详见 §三);test/ 公开化(详见 §四)。

---

## 一、项目当前快照

| 维度 | 现状 |
|---|---|
| 引擎 | `prototype/cv-autofill.user.js` (1714 行,平台无关) + 7 方法适配器 |
| 平台适配器 | Boss 直聘、猎聘、智联招聘、国聘、牛客网 5 个(已接入扩展主路径);chn 国家能源代码在但雪藏(总计 6 个) |
| SGCC | 独立 CDP 脚本 (`scripts/fill-sgcc.js`),见 §三 |
| 字段事实源 | schema v2: 178 字段,跨 7 平台(Boss / 猎聘 / 智联 / 国聘 / 国能 / 牛客 / SGCC) |
| 数据链测试 | 4/4 通过(fields/labels/matrix/suggest) |
| 文档 | docs/ 6 篇(docs/README.md + PLATFORM_FIELDS + PLATFORM_RULES + PLATFORM_RULES_ROADMAP + KNOWN_ISSUES + SGCC_ADAPTER_PLAN)+ CHANGELOG + README + AGENTS + ROADMAP(本文) |
| 公开范围 | 代码 + docs + schema + manifest(无 key) + scripts/{validate,e2e,probe}/ 脚本代码,test/ 数据 gitignore |

## 二、已完成的工作(回望)

- ✅ **Boss 直聘** 主力适配器:offline DOM 分析 + 10 场景夹具 E2E
- ✅ **猎聘** 真实页面 e2e 5/5(IP 封控后改为手测)
- ✅ **智联招聘** 真实页面 e2e(work/project)
- ✅ **国聘** 三模块弹层(教育/工作实习/项目)
- ✅ **牛客网简历** (zhiyeapp.com) 第七平台,含 TinyMCE 富文本写入
- ✅ **SGCC** CDP 脚本(13 模块 88 字段)
- ✅ **平台规则层 5 阶段改造**:PLATFORM_RULES.md 设计 → 4 平台迁移 → 引擎无特例 → chn 雪藏 → 牛客网接入
- ✅ **2026-08-20 功能决策**: 手动/自动模式分流 + 三模块收窄 + URL 过滤
- ✅ **2026-08-23 SGCC 错误结论更正**: 实测推翻"扩展无法借用",5 处文档同步修订

详细里程碑见 `CHANGELOG.md`。

## 三、SGCC 接入扩展主路径(主路径)

**当前状态**: SGCC 仍走 CDP 脚本 (`scripts/fill-sgcc.js`)。2026-08-23 CDP 实测推翻"后台标签页无法借用"的旧结论,确认**扩展可以借用 SGCC 后台标签页**,SGCC 当前是单页应用。

**维持 CDP 路径的工程理由**(不是技术限制):
1. 多步前置流程(要先选招聘单位)
2. 88 字段 13 模块,远超其它平台
3. 央企业务模型与本项目核心目标("低成本接入私营招聘网站")不同轨道
4. 已有 700+ 行投入保护(`fill-sgcc.js` + `value-setter.js` + `probe-sgcc.js` + `sgcc.json`)

**6 阶段路线图**(详见 `docs/SGCC_ADAPTER_PLAN.md`):

| 阶段 | 工作量 | 状态 | commit |
|---|---|---|---|
| 阶段 1:基础设施(manifest + 适配器脚手架) | 0.5 天 | 📋 待启动 | — |
| 阶段 2:URL 过滤 + 简历页识别 | 1 天 | 📋 待启动 | — |
| 阶段 3:13 模块门控 + 占位填充 | 1.5 天 | 📋 待启动 | — |
| 阶段 4:88 字段 selector + 日期点选(My97) | 2 天 | 📋 待启动 | — |
| 阶段 5:多段经历 + 选段 | 1.5 天 | 📋 待启动 | — |
| 阶段 6:决策点 + 退役 fill-sgcc.js | 1 天 | 📋 待启动 | — |

**待用户决策**(详见 `docs/SGCC_ADAPTER_PLAN.md §六`):
- 决策 1: 是否启动?(推荐 A 启动)
- 决策 2: 阶段 6 退役策略?(推荐 A 双轨保留)
- 决策 3: 阶段 4 日期控件策略?(推荐 A click-picker)

## 四、test/ 公开化(基础设施)

**当前状态 (2026-08-23)**:
- `test/` 整个目录已 gitignore(从 `.gitignore` 走 `test/` 整目录规则)
- 0 个 tracked test 文件
- **42 个脚本型文件已迁出**: 5 个 `*.test.js` → `scripts/validate/`,8 个 e2e → `scripts/e2e/`,5 个 CDP/verify/debug → `scripts/probe/`,23 个老探针 → `scripts/probe/archive/` + README
- 公开仓库包含脚本代码 + probe archive README,但**不含任何 test 数据**(probe 输出/fixtures/cookies/dom/resume)

**理由**:
1. 含真实简历 PII(姓名/身份证/手机/QQ/家庭地址/毕业证号)
2. 临时探针产物过多(CDP 脚本、SingleFile HTML 夹具、调试截图)
3. e2e/probe 数据以后再说,公开反而增加维护负担

**未来路径**(低优先级,以后再说):
- 阶段 A(可选): 从 git 历史提取脱敏版 test/ → 新分支 `feat/test-public`
- 阶段 B(可选): 把 fixture 数据替换为合成 sample → 抽离出 `tests/` 子目录
- 阶段 C(可选): 集成 CI(GitHub Actions)跑 `npm run validate:all`

## 五、其它路线图(按优先级)

### 高优先级(影响用户日常使用)

| 路线 | 描述 | 状态 |
|---|---|---|
| Boss 直聘真站手测验证 fillCompositeDegree | 阶段 4 的学历组合选择器"本科 / 全日制",夹具无 JS,只验证"尝试+不静默"路径 | 📋 待真站 |
| 牛客网真站手测 | 第五阶段,getNotes 列了 13 条手测要点 | 📋 待用户 |
| TinyMCE 填充后校验问题 #12 | 填充后需手动点击 textarea 才能保存,P2 | 📋 待方案 |

### 中优先级(架构/质量)

| 路线 | 描述 | 状态 |
|---|---|---|
| 引擎拆分重构 | 把 user.js 拆成 cv-normalizer / field-detector / value-setter / fill-engine / ui(ROADMAP 推迟到平台规则层改造完成后) | 📋 远期 |
| engine.js 公共库抽取 | 让 CDP 脚本和扩展共用 FIELD_RULES / normalizeCv(选项 C 工程化) | 📋 远期 |
| CI 集成(GitHub Actions) | 数据链测试 + 适配器 smoke test 跑自动化 | 📋 远期 |

### 低优先级(已调研/搁置)

| 路线 | 决策 | 依据 |
|---|---|---|
| Boss DevTools 检测绕过 | ❌ 不做 | 成本高/UX 不友好;loks666 调研结论 |
| Boss F12/console 检测新发现 | ❌ 不做 | warlock 抢在脚本运行前 |
| chn (国家能源集团) 接入 | ❌ 雪藏 | 业务模型不匹配(央企/校招 vs 私营招聘) |
| gkld (公考雷达) 接入 | ❌ 不做 | 用户决策 |
| xpath 字段 + 用户自定义 selector | ❌ 留未来 | 调研搁置 |

## 六、文档索引

| 文档 | 角色 | 受众 |
|---|---|---|
| `README.md` | 项目入口(快速开始 + 当前状态) | 新用户 |
| `AGENTS.md` | AI agent 工作约定 + 修改入口 | AI / 长期维护者 |
| `ROADMAP.md`(本文) | 项目路线图 + 优先级 | 维护者 / 决策者 |
| `CHANGELOG.md` | 逐日变更记录 | 历史追溯 |
| `docs/SGCC_ADAPTER_PLAN.md` | SGCC 接入计划(6 阶段) | 执行 SGCC 工作时 |
| `docs/PLATFORM_RULES.md` | 平台适配器 7 方法接口规范 | 加新平台时 |
| `docs/PLATFORM_RULES_ROADMAP.md` | 平台规则改造 5 阶段(已全部完成) | 历史追溯 |
| `docs/PLATFORM_FIELDS.md` | 字段 × 平台矩阵(生成物) | 字段映射时 |
| `docs/KNOWN_ISSUES.md` | 实测问题清单(已修/待修) | bug 排查时 |

## 七、决策流程

新工作启动前,问 3 个问题:
1. 是否在当前路线图里?(查 §三 / §四 / §五)
2. 是否需要用户决策?(查 §三 待用户决策 / §五 高优先级)
3. 是否需要更新文档?(完成 → 更新 ROADMAP + CHANGELOG + 相关 docs)

不在这 3 步内的工作,需要先更新 ROADMAP 再启动。

---

**最后更新**: 2026-08-23