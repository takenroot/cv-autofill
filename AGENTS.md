# AGENTS.md

> 本文件供 AI coding agent 阅读。如果你刚拿到这个项目，请先看此文件再改代码。

## 项目概述

**CV Auto-Fill** 是一个用结构化 JSON 简历自动填充国内招聘网站申请表单的工具。核心形态是 **Chrome Manifest V3 扩展**，另有一个 **Tampermonkey 原型**作为引擎的单一事实源。

设计原则：

- **只填已知字段**，未知字段标黄留人工处理。
- **永不自动提交表单**，最后一步永远留给用户人工确认。
- **不自动上传文件**（简历附件只占位，不静默上传）。
- **不采集、不上传任何用户数据**；CV JSON 只存在浏览器本地存储或用户本地运行时的临时变量中。

当前已支持扩展填充的平台：Boss 直聘、猎聘、智联招聘、国聘（iguopin.com，只填教育/工作实习/项目三模块）。国家电网招聘平台（zhaopin.sgcc.com.cn）通过独立的 CDP 脚本填充。国家能源集团招聘、公考雷达等平台已做字段探测，尚未接填充。

## 技术栈

- **Node.js**：脚本、构建、测试全部用 Node 跑。
- **Playwright**：E2E 测试、真实站点回归、字段探测（probe）。
- **Chrome MV3 扩展**：`extension/` 目录，可直接加载已解压扩展。
- **原生 JavaScript**：无前端框架；content script / popup / userscript 都是原生 DOM 操作。
- **JSON Schema**：`schema/cv-superset.schema.json` 定义六平台字段超集。

## 目录结构与代码组织

```
project/cv-autofill/
├── extension/                    # Chrome MV3 扩展（主形态）
│   ├── manifest.json
│   ├── popup/                    # 上传 CV JSON + 校验 + 预览
│   │   ├── popup.html
│   │   └── popup.js
│   └── content/content.js        # ⚠️ 生成物，勿手改
├── prototype/
│   └── cv-autofill.user.js       # 引擎单一事实源（Tampermonkey 原型）
├── scripts/                      # 构建与工具脚本
│   ├── build-extension.js        # 从 userscript 生成 content.js
│   ├── build-fields.js           # 从 schema 生成 fields.json（tier 按规则计算）
│   ├── build-matrix.js           # 从 schema+labels.json 生成 PLATFORM_FIELDS.md 表格
│   ├── probe.js                  # 通用平台字段转储（配置驱动）
│   ├── suggest-fields.js         # 转储 → 词典查表 → 字段归纳报告
│   ├── fill-sgcc.js              # 国家电网招聘平台 CDP 一键填充
│   └── lib/value-setter.js       # 通用 DOM 值写入器（input/select/radio/checkbox/datepicker）
├── schema/                       # 字段事实源
│   ├── cv-superset.schema.json   # 六平台字段超集 JSON Schema（含 x-platforms 元数据）
│   ├── labels.json               # 别名词典 + 每平台事实（必填/备注/输入类型）
│   └── fields.json               # ⚠️ 生成物，勿手改
├── platforms.config.json         # 各平台 probe 配置（模块 URL/cookies/夹具）
├── docs/                         # 项目文档
│   ├── PLATFORM_FIELDS.md        # 字段×平台矩阵（表格区为生成物）
│   ├── KNOWN_ISSUES.md           # 实测问题清单与修复状态
│   ├── CHANGELOG.md              # 逐日变更记录（项目根目录也有此文件）
│   └── ...
├── test/                         # 测试、夹具、probe 产物
│   ├── *.test.js                 # 数据链测试 + E2E
│   ├── test-form.html            # 本地回归测试表单
│   ├── fixtures/cv-sample.json   # 示例 CV
│   ├── probes/                   # 通用 probe 输出（只含字段结构，可提交）
│   ├── probe-archive/            # 旧散装 probe 脚本备份
│   ├── cookies/                  # 登录态 cookies（gitignored）
│   └── dom/                      # 离线 DOM 夹具（gitignored）
└── package.json
```

### 单一事实源规则

- **引擎事实源**：`prototype/cv-autofill.user.js`。所有核心填充逻辑、字段匹配规则、平台覆盖选择器都在这里。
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

# 数据链回归测试（4 个测试，无需浏览器）
npm test
# 等价于:
# node test/fields-json.test.js
# node test/labels-json.test.js
# node test/build-matrix.test.js
# node test/suggest-fields.test.js

# 构建扩展 content.js（userscript 改动后必须跑）
node scripts/build-extension.js

# schema 或 labels.json 改动后必须跑
node scripts/build-fields.js
node scripts/build-matrix.js

# 字段采集工作流
npm run probe <platform>      # 例：npm run probe gp
npm run suggest <platform>    # 例：npm run suggest gp
npm run suggest <platform> -- --apply   # 把新平台别名安全写回 schema/labels.json
```

### E2E / 真实站点测试

需要先启动一个**禁缓存**的静态服务器（`python3 -m http.server` 不带 `no-store`，推荐用 `npx serve -l 8765 .`）：

```bash
npx serve -l 8765 . &
node test/e2e.test.js            # 本地表单回归
node test/e2e-boss.test.js       # Boss 离线 DOM 夹具（10 场景）
node test/e2e-gp.test.js         # 国聘弹层/内联编辑夹具
node test/e2e-extension.test.js  # 扩展 content script 全链路
node test/e2e-popup.test.js      # popup 上传/校验

# 真实站点回归（需 test/cookies/ 下有有效登录态）
node test/e2e-zhaopin.test.js
node test/e2e-liepin.test.js     # 猎聘可能对自动化实例 IP 级封控
```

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

- **数据链测试（必过）**：`npm test` 四个测试保证 schema、labels.json、fields.json、PLATFORM_FIELDS.md 四者一致。
- **夹具 E2E**：`test/test-form.html` + `e2e.test.js` 做本地回归；Boss/国聘用离线 DOM 夹具跑多场景。
- **真实站点回归**：需要 `test/cookies/` 下的登录态；猎聘可能因 IP 封控整组跳过。
- **SGCC**：用 CDP 连接已登录浏览器，脚本只填充不提交，验证靠 `scripts/fill-sgcc.js` 运行后的页面状态。

## 安全与行为约束

- **不自动提交**：任何路径都不会点保存/提交按钮。
- **不静默上传文件**：遇到 `<input type="file">` 直接跳过。
- **两种填充模式**：
  - **手动模式**（点悬浮按钮）：覆盖重填，报告会标注“已覆盖：旧值”。
  - **自动模式**（popup 开启）：面板打开时自动填充；已有不同内容不覆盖、面板归属不符整段跳过。
- ** Checkbox / radio 不参与文本匹配**，避免把文本填进布尔控件。
- **antd 只读日期控件不写字**（国聘等站点只读日期写值会假成功）。
- **URL 过滤**：悬浮按钮和自动填充只在在线简历页注入（Boss `/web/geek/resume`、猎聘 `/resume`、智联 `i.zhaopin.com/resume`、国聘 `c.iguopin.com/resume`）。

## 常见修改入口

| 想做什么 | 应该改的文件 |
|---|---|
| 改填充逻辑 / 字段匹配规则 | `prototype/cv-autofill.user.js`，然后 `node scripts/build-extension.js` |
| 新增/修改字段 | `schema/cv-superset.schema.json` + `schema/labels.json`，然后 build-fields/build-matrix |
| 加新平台探测 | `platforms.config.json` + `npm run probe/suggest` |
| 改 SGCC 填充 | `scripts/fill-sgcc.js`（含页面端 `fillEngine`）和 `schema/labels.json` 的 sgcc 别名 |
| 改 DOM 值写入底层 | `scripts/lib/value-setter.js` |
| 改 popup 上传/校验 | `extension/popup/popup.js`、`extension/popup/popup.html` |

## 注意事项

- `extension/content/content.js` 是生成物，不要直接编辑；编辑 `prototype/cv-autofill.user.js` 后重新构建。
- 修改 `schema/cv-superset.schema.json` 或 `schema/labels.json` 后，必须跑 `build-fields.js` 和 `build-matrix.js`，否则 `npm test` 会失败。
- `test/cookies/`、`test/dom/`、`test/resume/`、`logs/` 都是 gitignored 的本地数据，不要把真实登录态或个人简历提交到仓库。
- 本项目不是通用表单填充器，而是面向中国招聘网站简历页的高度特化方案；很多选择器来自真实页面实测或离线 DOM 分析，不要假设通用规则能覆盖新平台。
