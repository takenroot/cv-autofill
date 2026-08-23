# AGENTS.md

> 本文件供 AI coding agent 阅读。如果你刚拿到这个项目，请先看此文件再改代码。

## 项目概述

**CV Auto-Fill** 是一个用结构化 JSON 简历自动填充国内招聘网站申请表单的工具。核心形态是 **Chrome Manifest V3 扩展**，另有一个 **Tampermonkey 原型**作为引擎的单一事实源。

设计原则：

- **只填已知字段**，未知字段标黄留人工处理。
- **永不自动提交表单**，最后一步永远留给用户人工确认。
- **不自动上传文件**（简历附件只占位，不静默上传）。
- **不采集、不上传任何用户数据**；CV JSON 只存在浏览器本地存储或用户本地运行时的临时变量中。

当前已支持扩展填充的平台：Boss 直聘、猎聘、智联招聘、国聘（iguopin.com，只填教育/工作实习/项目三模块）、**牛客网简历**（zhiyeapp.com，2026-08-21 接入）。**国家电网招聘平台**（zhaopin.sgcc.com.cn）当前通过独立 CDP 脚本填充（架构上独立于扩展主路径；接入扩展主路径的可行性已通过 `scripts/probe/sgcc-feasibility.js` 验证，详见 `docs/SGCC_ADAPTER_PLAN.md`）。国家能源集团招聘、公考雷达等平台已做字段探测，尚未接填充（chn 雪藏，见末尾注意事项）。

## 技术栈

- **Node.js**：脚本、构建、测试全部用 Node 跑。
- **Playwright**：E2E 测试、真实站点回归、字段探测（probe）。
- **Chrome MV3 扩展**：`extension/` 目录，可直接加载已解压扩展。
- **原生 JavaScript**：无前端框架；content script / popup / userscript 都是原生 DOM 操作。
- **JSON Schema**：`schema/cv-superset.schema.json` 定义六平台字段超集。

## 目录结构与代码组织

```
project/cv-autofill/
├── extension/                          # Chrome MV3 扩展（主形态）
│   ├── manifest.json
│   ├── popup/                          # 上传 CV JSON + 校验 + 预览
│   │   ├── popup.html
│   │   └── popup.js
│   ├── content/
│   │   ├── content.js                  # ⚠️ 生成物，勿手改（build-extension.js 产出）
│   │   └── platforms/                  # 平台适配器（事实源之一，每个平台一个文件）
│   │       ├── generic.js              # 兜底适配器（detect 永远 true）
│   │       ├── zhipin.js               # Boss 直聘
│   │       ├── liepin.js               # 猎聘（getOverrides 按 section 分组）
│   │       ├── zhaopin.js              # 智联招聘
│   │       └── guopin.js               # 国聘（detectEditSection 整函数内置）
├── prototype/
│   └── cv-autofill.user.js             # 引擎单一事实源（Tampermonkey 原型，引擎层无平台特例）
├── scripts/                            # 构建与工具脚本
│   ├── build-extension.js              # 从 userscript 生成 content.js（注入适配器 IIFE 块）
│   ├── build-fields.js                 # 从 schema 生成 fields.json（tier 按规则计算）
│   ├── build-matrix.js                 # 从 schema+labels.json 生成 PLATFORM_FIELDS.md 表格
│   ├── probe.js                        # 通用平台字段转储（配置驱动）
│   ├── suggest-fields.js               # 转储 → 词典查表 → 字段归纳报告
│   ├── fill-sgcc.js                    # 国家电网招聘平台 CDP 一键填充
│   └── lib/
│       ├── value-setter.js             # 通用 DOM 值写入器（input/select/radio/checkbox/datepicker）
│       └── platform-adapter-iife.js    # 适配器 ESM → IIFE 注入（build-extension 和 e2e 共用）
├── schema/                             # 字段事实源
│   ├── cv-superset.schema.json         # 六平台字段超集 JSON Schema（含 x-platforms 元数据）
│   ├── labels.json                     # 别名词典 + 每平台事实（必填/备注/输入类型）
│   └── fields.json                     # ⚠️ 生成物，勿手改
├── platforms.config.json               # 各平台 probe 配置（模块 URL/cookies/夹具）
├── docs/                               # 项目文档
│   ├── README.md                       # docs/ 索引
│   ├── PLATFORM_FIELDS.md              # 字段×平台矩阵（表格区为生成物）
│   ├── PLATFORM_RULES.md               # 平台适配器接口规范（草案）
│   ├── PLATFORM_RULES_ROADMAP.md       # 平台规则改造路线图（5 阶段进度）
│   ├── KNOWN_ISSUES.md                 # 实测问题清单与修复状态
│   ├── SGCC_ADAPTER_PLAN.md            # SGCC 接入扩展主路径计划（6 阶段）
│   └── ...
├── scripts/                            # 构建 / 工具 / 测试脚本
│   ├── build-extension.js              # 从 userscript 生成 content.js
│   ├── build-fields.js                 # 从 schema 生成 fields.json
│   ├── build-matrix.js                 # 生成 PLATFORM_FIELDS.md 表格
│   ├── probe.js                        # 通用平台字段转储（配置驱动）
│   ├── suggest-fields.js               # 转储 → 词典查表
│   ├── fill-sgcc.js                    # 国家电网 CDP 一键填充
│   ├── bump-dev-version.js             # 写 version_name 到 manifest.local.json
│   ├── lib/
│   │   ├── value-setter.js             # 通用 DOM 值写入器
│   │   └── platform-adapter-iife.js    # 适配器 ESM → IIFE 注入
│   ├── validate/                       # 数据链 / 接口验证（原 test/*.test.js）
│   │   ├── adapter-smoke.js            # 适配器 7 方法接口冒烟
│   │   ├── fields-json.js              # fields.json 新鲜度
│   │   ├── labels-json.js              # labels.json 一致性
│   │   ├── build-matrix.js             # PLATFORM_FIELDS.md 新鲜度
│   │   └── suggest-fields.js           # suggest-fields 夹具回归
│   ├── e2e/                            # e2e / playwright（原 test/e2e-*.js）
│   │   ├── local.js                    # 本地表单回归
│   │   ├── boss.js                     # Boss 离线 DOM 夹具（10 场景）
│   │   ├── gp.js                       # 国聘弹层（14 场景）
│   │   ├── liepin.js                   # 猎聘真实页面
│   │   ├── zhaopin.js                  # 智联真实页面
│   │   ├── extension.js                # 扩展 content script 全链路
│   │   ├── popup.js                    # popup 上传/校验
│   │   ├── reachable.js                # 可达性测试
│   │   └── test-form.html              # 本地回归表单
│   └── probe/                          # CDP 探针 / 调试（原 test/{cdp,verify,debug}-*）
│       ├── nowcoder-modules.js         # 牛客 7 模块 dump
│       ├── nowcoder-probe.js           # 牛客 UUID 探测
│       ├── gp-live.js                  # 国聘真站验证
│       ├── sgcc-feasibility.js         # SGCC 扩展可行性验证（CDP 实地测试）
│       ├── liepin-select-debug.js      # 猎聘 antd Select 调试
│       └── archive/                    # 历史散装探针（原 test/probe-archive/）
│           ├── README.md               # 历史说明
│           └── probe-*.js              # 23 个老探针脚本
├── test/                               # 测试 / 探针数据 / 夹具（gitignore,公开仓库不含）
│   ├── fixtures/cv-sample.json         # 示例 CV
│   ├── probes/                         # 通用 probe 输出（只含字段结构，可提交）
│   ├── probe-archive/                  # 旧散装 probe 脚本备份
│   ├── cookies/                        # 登录态 cookies（gitignored）
│   └── dom/                            # 离线 DOM 夹具（gitignored）
└── package.json
```

### 单一事实源规则

- **引擎事实源**：`prototype/cv-autofill.user.js`。所有核心填充逻辑、字段匹配规则、通用打分算法、`detectFields` / `fillForm` / `setValue` 等流程都在这里。**引擎层不包含任何平台特例**（如日期格式 / 拆框行为 / 编辑区识别 / URL 过滤规则均通过 `getPlatformConfig(adapter)` 读适配器声明）。
- **平台规则事实源**：`extension/content/platforms/*.js`。每个平台一个文件,导出 7 方法 (`detect` / `getOverrides` / `getNotes` / `getPlatformInfo` / `getModuleRules` / `getControlStrategies` / `getFieldTransformers`) + 可选平台特异方法(`fillCompositeDegree` / `detectEditSection`)。
- **字段事实源**：`schema/cv-superset.schema.json` + `schema/labels.json`。字段有哪些、哪些平台出现、是否必填，以这里为准。
- **生成物（严禁手改）**：
  - `extension/content/content.js`（由 `build-extension.js` 生成）
  - `schema/fields.json`（由 `build-fields.js` 生成）
  - `docs/PLATFORM_FIELDS.md` 中 `<!-- matrix:* -->` 与 `<!-- /matrix -->` 之间的表格区间（由 `build-matrix.js` 生成）

修改生成物会导致下次构建时被覆盖，且 `npm test` 会红。

## 构建与测试命令

```bash
# 安装依赖
npm install

# 数据链回归（4 个验证脚本，无需浏览器）
npm run validate:all
# 等价于:
# npm run validate:fields     # node scripts/validate/fields-json.js
# npm run validate:labels     # node scripts/validate/labels-json.js
# npm run validate:matrix     # node scripts/validate/build-matrix.js
# npm run validate:suggest    # node scripts/validate/suggest-fields.js

# 适配器接口冒烟
npm run validate:smoke          # node scripts/validate/adapter-smoke.js

# 构建扩展 content.js（userscript 改动后必须跑）
node scripts/build-extension.js
# 或 npm run build:extension

# schema 或 labels.json 改动后必须跑
npm run build:fields
npm run build:matrix

# 字段采集工作流
npm run probe <platform>      # 例：npm run probe gp
npm run suggest <platform>    # 例：npm run suggest gp
npm run suggest <platform> -- --apply   # 把新平台别名安全写回 schema/labels.json

# 其它工具脚本
npm run bump:dev               # 更新 manifest.local.json 的 version_name
npm run sgcc:fill              # SGCC CDP 一键填充
```

### E2E / 真实站点测试

> **注意(2026-08-23)**: e2e 脚本已从 `test/e2e-*.test.js` 迁移到 `scripts/e2e/*.js`,入口更名。命令见下。

需要先启动一个**禁缓存**的静态服务器（`python3 -m http.server` 不带 `no-store`，推荐用 `npx serve -l 8765 .`）：

```bash
npx serve -l 8765 . &
npm run e2e:local              # scripts/e2e/local.js 本地表单回归
npm run e2e:boss               # scripts/e2e/boss.js Boss 离线 DOM 夹具（10 场景）
npm run e2e:gp                 # scripts/e2e/gp.js 国聘弹层/内联编辑夹具（14 场景）
npm run e2e:extension          # scripts/e2e/extension.js 扩展 content script 全链路
npm run e2e:popup              # scripts/e2e/popup.js popup 上传/校验

# 真实站点回归（需 test/cookies/ 下有有效登录态,本地工作目录）
npm run e2e:zhaopin            # scripts/e2e/zhaopin.js 智联
npm run e2e:liepin             # scripts/e2e/liepin.js 猎聘（可能 IP 封控）
```

**前置条件**: e2e 脚本读 `test/cookies/`、`test/resume/`、`test/dom/` 等本地工作目录。公开仓库不含 test/。本地用户需:
- `test/cookies/<平台>.json` 有效登录态(本地 export)
- `test/resume/resume-data.json` 真实 CV JSON(本地 export)
- `test/dom/<平台>/*.html` 离线 DOM 夹具(本地 SingleFile 保存)
- 或自行 mock 替代

## 代码风格与开发约定

- **注释语言**：代码注释和文档主要使用中文，与现有风格保持一致。
- **Schema key 命名**：一律使用英文 `camelCase` 点路径，例如 `experience.company`、`education.startDate`。中文只应出现在平台 label/UI 展示层。
- **CV Schema v2 兼容**：引擎 `normalizeCv` 同时支持 v2（`startDate`/`endDate`）和 v1（`period`、`achievements` 等旧键）双读兼容，但新代码应面向 v2。
- **最小修改原则**：只做任务需要的改动，不借机大重构、不清理无关代码、不改测试逻辑（除非测试本身因接口变化而失效）。
- **生成物必须有源**：如果你改了生成物对应的上游文件，必须跑对应的 build 脚本，让 `npm test` 通过。
- **日志前缀**：引擎内所有调试日志统一用 `console.log('[CV Auto-Fill]', ...)`，方便控制台过滤。

## 字段治理与加新平台流程

项目把“字段采集”做成了一条**无需 AI 依赖**的流水线：

1. 在 `platforms.config.json` 里加平台条目（base URL、cookies 文件名、modules 列表）。
2. 手动登录目标站，导出 cookies 到 `test/cookies/<平台>.json`（见 `test/LOGIN_COOKIES.md`）。
3. `npm run probe <平台>`：转储字段结构（**只采结构，不采值**）到 `test/probes/<平台>.json`。
4. `npm run suggest <平台>`：查词典，输出四类结果：
   - ✅ 已知字段命中
   - 🆕 已有字段在该平台首次出现
   - ❓ 未见过的 label（需要人起 camelCase 名）
   - 📈 tier 变化建议
5. 对 ❓ 的 label 起好名，加进 `schema/cv-superset.schema.json` 和 `schema/labels.json`；确认不收录的加进 `labels.json` 的 `_ignore` 块。
6. 跑 `npm run suggest <平台> -- --apply` 把 🆕 安全并入。
7. 跑 `node scripts/build-fields.js`、`node scripts/build-matrix.js`、`npm test`。

注意：新 key 永不自动创建，必须由人审后写入 schema。

## 测试策略

- **数据链测试（必过）**：`npm run validate:all`（原 `npm test`）跑 4 个 `scripts/validate/*.js` 验证脚本，保证 schema、labels.json、fields.json、PLATFORM_FIELDS.md 四者一致。
- **适配器接口冒烟**：`npm run validate:smoke` 验证 7 方法 + 平台特异方法（`fillCompositeDegree` / `detectEditSection`）的契约正确性。
- **夹具 E2E**：`scripts/e2e/test-form.html` + `scripts/e2e/local.js` 做本地回归；Boss/国聘用离线 DOM 夹具跑多场景(`scripts/e2e/boss.js` 10 场景 / `scripts/e2e/gp.js` 14 场景)。
- **真实站点回归**：需要 `test/cookies/`（本地工作目录）下的登录态；猎聘可能因 IP 封控整组跳过。
- **SGCC**：用 CDP 连接已登录浏览器，脚本只填充不提交，验证靠 `scripts/fill-sgcc.js` 运行后的页面状态。

## 安全与行为约束

- **不自动提交**：任何路径都不会点保存/提交按钮。
- **不静默上传文件**：遇到 `<input type="file">` 直接跳过。
- **两种填充模式**：
  - **手动模式**（点悬浮按钮）：覆盖重填，报告会标注“已覆盖：旧值”。
  - **自动模式**（popup 开启）：面板打开时自动填充；已有不同内容不覆盖、面板归属不符整段跳过。
- ** Checkbox / radio 不参与文本匹配**，避免把文本填进布尔控件。
- **antd 只读日期控件不写字**（国聘等站点只读日期写值会假成功）。
- **URL 过滤**：悬浮按钮和自动填充只在在线简历页注入。URL 路径规则现在由各适配器的 `getPlatformInfo().resumePath` 声明（见 `extension/content/platforms/*.js`），引擎 `isResumePage()` 在首次调用时遍历非 generic 适配器收集并缓存。SPA pushState/replaceState/popstate 监听路由切换。manifest matches 保持域名级（SPA 需要 content script 常驻）。

## 常见修改入口

| 想做什么 | 应该改的文件 |
|---|---|
| 改填充逻辑 / 字段匹配规则 | `prototype/cv-autofill.user.js`，然后 `node scripts/build-extension.js` |
| 新增/修改字段 | `schema/cv-superset.schema.json` + `schema/labels.json`，然后 build-fields/build-matrix |
| 加新平台探测 | `platforms.config.json` + `npm run probe/suggest` |
| **加新平台适配器（事实源外置）** | `extension/content/platforms/<platform>.js`（实现 7 方法；详见 `docs/PLATFORM_RULES.md`）|
| **改已有平台 selector / 模块门控** | `extension/content/platforms/<platform>.js`（不要回写 `user.js`）|
| **新增适配器导出方法**（如 `fillCompositeDegree`/`detectEditSection`） | 1) 在适配器 `export function`；2) 同步加进 `scripts/lib/platform-adapter-iife.js` 的 `SLOTS` 白名单；3) 引擎调用点 `typeof adapter.methodName === 'function'` 守卫 |
| **富文本编辑器写入**（TinyMCE/UEditor，如牛客网详细内容） | 适配器导出 `fillRichText(el, value)`，已在 SLOTS 白名单中。MV3 content script 隔离世界无法访问 `window.tinymce`，需通过 iframe DOM 直接操作（`contentDocument.body.innerHTML`）或 `chrome.scripting.executeScript({ world: 'MAIN' })` 绕过 |
| 改 SGCC 填充 | `scripts/fill-sgcc.js`（含页面端 `fillEngine`）和 `schema/labels.json` 的 sgcc 别名 |
| 改 DOM 值写入底层 | `scripts/lib/value-setter.js` |
| 改 iife 注入机制 | `scripts/lib/platform-adapter-iife.js`（被 build-extension 和所有 e2e 测试共用）|
| 改 popup 上传/校验 | `extension/popup/popup.js`、`extension/popup/popup.html` |
| 引擎是否真在调用适配器某能力 | `prototype/cv-autofill.user.js` 里的 `getPlatformConfig(adapter).xxx`，看 type guard 和默认值 |

## 注意事项

- `extension/content/content.js` 是生成物，不要直接编辑；编辑 `prototype/cv-autofill.user.js` 后重新构建。
- 修改 `schema/cv-superset.schema.json` 或 `schema/labels.json` 后，必须跑 `build-fields.js` 和 `build-matrix.js`，否则 `npm test` 会失败。
- **平台适配器事实源已外置**：selector / 模块门控 / URL 过滤 / 日期格式 / 编辑区识别等"平台特异"逻辑全部在 `extension/content/platforms/*.js` 里。**不要回写到 `prototype/cv-autofill.user.js`**——引擎层应保持平台无关。第三阶段后 grep `host.includes('zhipin.com|liepin.com|iguopin.com|zhaopin.com')` 应为零代码命中（注释除外）。
- **`scripts/lib/platform-adapter-iife.js` 的 `SLOTS` 列表是 iife 注入白名单**：每加一个新导出的平台特异方法（不在 7 方法草案内的），必须同步加进 `SLOTS`，否则 `__adapter.methodName` 是 undefined，`typeof adapter.methodName === 'function'` 守卫误判为"未实现"。第三阶段踩坑记录见 `docs/PLATFORM_RULES_ROADMAP.md`。
- **新增 e2e 测试需注入适配器**：e2e 测试直接读 `prototype/cv-autofill.user.js` 裸文件不走 build，必须在 evaluate 内追加 `buildAdapterIIFE()` 注入（参考 `scripts/e2e/boss.js` 等已有模式）。
- `test/cookies/`、`test/dom/`、`test/resume/`、`logs/` 都是 gitignored 的本地数据，不要把真实登录态或个人简历提交到仓库。
- 本项目不是通用表单填充器，而是面向中国招聘网站简历页的高度特化方案；很多选择器来自真实页面实测或离线 DOM 分析，不要假设通用规则能覆盖新平台。
- **chn (国家能源集团) 当前雪藏**（2026-08-21 用户决策）：`extension/content/platforms/chn.js` 有写真实 selector 和 `test/probes/chn.json` 真实数据（用户 2026-08-21 提供 cookies 后跑补充 probe 写入），但 **chn 不在当前回归测试范围**。原因：chn 是央企/校招网站，跟 Boss/猎聘/智联/国聘（私营招聘）业务形态完全不同（无"项目"模块、profile 字段 30+ 中文枚举），不是"低成本接入"的典型代表。详情见 `chn.js` 顶部注释 + `docs/PLATFORM_RULES_ROADMAP.md §四` 状态更新。**未来若决定正式接入 chn，可基于现有数据继续，但不要把它当成"加一个平台适配器"对待**——它是新业务模型。

## 公开仓库 vs 本地工作目录(2026-08-23)

公开仓库(takenroot/cv-autofill)与本地工作目录**有意分裂**:

| 类别 | 公开仓库 | 本地工作目录 |
|---|---|---|
| 代码 (`extension/`、`prototype/`、`scripts/`、`schema/`、`platforms.config.json`) | ✅ 跟踪 | ✅ 跟踪 |
| 文档 (`README.md`、`AGENTS.md`、`CHANGELOG.md`、`docs/`、`ROADMAP.md`) | ✅ 跟踪 | ✅ 跟踪 |
| 顶层 `manifest.json`(无 key 字段) | ✅ 跟踪 | ✅ 工作版 |
| `manifest.local.json`(含固定 key) | ❌ gitignore | ✅ 本地用,Chrome 扩展 ID 固定 |
| `scripts/validate/` `scripts/e2e/` `scripts/probe/` | ✅ 跟踪(脚本代码公开) | ✅ 跑(读本地 test/ 工作目录) |
| `test/` 整个目录(probe 数据 / fixtures / cookies / dom / resume) | ❌ gitignore | ✅ 本地保留(从 git 历史可恢复) |

**test/ 不公开的原因**:
1. **隐私数据**: `test/cookies/`、`test/resume/resume-data.json` 含真实登录态和个人简历(PII)
2. **真实页面夹具**: `test/dom/{boss,gp,nowcoder}/*.html` 是 SingleFile 保存的整页 HTML,可能含用户已输入字段 value
3. **临时探针产物**: CDP dump 输出、调试截图、log 文件等
4. **历史沉淀**: 大量过期的 cookie dump / probe 输出,价值低但占空间

**脚本型代码已迁出** (2026-08-23):
- `test/*.test.js` (5 个数据链验证) → `scripts/validate/*.js`
- `test/e2e-*.js` + `test/reachable.test.js` (8 个 e2e) → `scripts/e2e/*.js`
- `test/cdp-*` + `test/verify-*` + `test/debug-*` (5 个探针) → `scripts/probe/*.js`
- `test/probe-archive/*.js` (23 个老探针) → `scripts/probe/archive/*.js` + README

**结果**: 公开仓库包含 42 个脚本文件(e2e + validate + probe),加 probe archive README,本地用户跑这些脚本时需要自己 export test/cookies、test/resume、test/dom 数据。

**本地用户如何恢复 test/ 数据**:
- `git checkout <历史 commit> -- test/` 拉回
- 或自行 export cookies / 简历 / SingleFile DOM

**修改 manifest**: 本地开发用 `manifest.local.json`,带固定 RSA key(Chrome 扩展 ID 不变)。公开仓库用 `manifest.json`,无 key 字段(每次加载生成新 ID)。`scripts/bump-dev-version.js` 已改为只写本地版,不污染公开版。

**示例 CV 数据**:`test/fixtures/cv-sample.json` 已被 git 移除。本地调试用自己 export 的 CV JSON;文档示例不再依赖该 fixture。
