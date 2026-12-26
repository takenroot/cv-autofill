# CV Auto-Fill

用结构化 JSON 简历自动填充国内招聘网站简历表单(Boss 直聘 / 猎聘 / 智联招聘 / 国聘 / 牛客网 / 国家电网 SGCC)。
**Chrome MV3 扩展**为主形态,**Tampermonkey 原型**为引擎单一事实源。

> ⚠️ **重要提示 (2026-08-23)**: 本仓库的 `test/` 目录(隐私数据、SingleFile 真实页面夹具、临时探针产物)全部 **gitignore 不在公开仓库中**。
> - 理由:隐私数据(PII) + 真实页面夹具(可能含用户已输入字段 value) + 临时产物过多
> - 脚本型 .js 已迁到 `scripts/{validate,e2e,probe,probe/archive}/`(公开)
> - 本地开发:`git clone` 后从历史 commit 拉回 test/,或自行 export 数据
> - 详见 [`AGENTS.md` §公开仓库 vs 本地工作目录 (2026-08-23)](./AGENTS.md)

## 目录结构

```
cv-autofill/
├── extension/                         # Chrome MV3 扩展(主形态)
│   ├── manifest.json                  # 公开版(无 RSA key)
│   ├── manifest.local.json            # 本地版(含 RSA key,gitignore)
│   ├── popup/                         # 上传 CV JSON + 校验 + 预览
│   └── content/
│       ├── content.js                 # ⚠️ 生成物,勿手改(build-extension.js 产出)
│       └── platforms/                 # 平台适配器(事实源,每个平台一个文件)
│           ├── generic.js
│           ├── zhipin.js              # Boss 直聘
│           ├── liepin.js              # 猎聘
│           ├── zhaopin.js             # 智联招聘
│           ├── guopin.js              # 国聘
│           ├── nowcoder.js            # 牛客网简历
│           └── chn.js                 # 国家能源集团(雪藏,见 AGENTS.md)
├── prototype/
│   └── cv-autofill.user.js            # 引擎单一事实源(Tampermonkey 原型,1714 行)
├── scripts/                           # 构建 + 工具脚本
│   ├── build-extension.js             # 从 userscript 生成 content.js
│   ├── build-fields.js                # 从 schema 生成 fields.json
│   ├── build-matrix.js                # 从 schema+labels 生成 PLATFORM_FIELDS.md 表格
│   ├── probe.js                       # 通用平台字段转储(配置驱动)
│   ├── suggest-fields.js              # 转储 → 词典查表 → 字段归纳
│   ├── fill-sgcc.js                   # 国家电网 CDP 一键填充(独立路径)
│   ├── bump-dev-version.js            # 写 version_name 到 manifest.local.json
│   └── lib/
│       ├── value-setter.js            # 通用 DOM 值写入器
│       └── platform-adapter-iife.js   # 适配器 ESM → IIFE 注入
├── schema/                            # 字段事实源
│   ├── cv-superset.schema.json        # 七平台字段超集 JSON Schema
│   ├── labels.json                    # 别名词典 + 每平台事实
│   └── fields.json                    # ⚠️ 生成物,勿手改
├── docs/                              # 项目文档(详见 docs/README.md)
│   ├── README.md                      # docs/ 索引
│   ├── PLATFORM_FIELDS.md             # 字段 × 平台矩阵(生成物)
│   ├── PLATFORM_RULES.md              # 平台适配器 7 方法接口规范
│   ├── PLATFORM_RULES_ROADMAP.md      # 平台规则改造 5 阶段(已完成)
│   ├── SGCC_ADAPTER_PLAN.md           # SGCC 接入扩展主路径计划(6 阶段)
│   └── KNOWN_ISSUES.md                # 实测问题清单(已修复)
├── platforms.config.json              # 各平台 probe 配置
├── ROADMAP.md                         # 项目总览路线图
├── AGENTS.md                          # AI agent 工作约定
├── CHANGELOG.md                       # 逐日变更记录
└── package.json
```

> `test/` 目录不在公开仓库中,详见顶部说明 + `AGENTS.md §公开仓库 vs 本地工作目录 (2026-08-23)`。

## 快速开始(扩展)

1. `npm install`
2. `node scripts/build-extension.js`(从 `prototype/cv-autofill.user.js` 生成 `extension/content/content.js`)
3. Edge/Chrome 打开 `edge://extensions` 或 `chrome://extensions`,开"开发人员模式",**加载已解压的扩展** → 选 `extension/` 目录
4. 点工具栏 CV Auto-Fill 图标 → **上传 CV JSON 文件**(自动校验+预览)
5. 打开 Boss/猎聘/智联/国聘/牛客网**简历页**任意模块的编辑页(如工作经历→编辑;只在简历页显示按钮,同域名其它页面不出现)
6. **多段经历先在选段条上拨 ‹ › 选段**(悬浮按钮上方,如"工作 2/3 运维开发工程师 · 某公司";不拨则自动选"页面上还没有的第一段")
7. 点页面右下角「手动填充简历」→ **只填当前模块**(全平台只填 教育/工作/项目),标黄的是需手动填的
8. **扩展不会自动提交表单**,填完人工检查再提交

**安全模型 (2026-08-20 决策)**:
- **占用保护只在自动填充生效**——自动填充(popup 开启)遇到已有内容不覆盖、面板归属不符整段跳过
- **手动点按钮 = 覆盖重填**(报告注明"已覆盖: 旧值"),拨选段箭头换段即可重填
- 两模式都不会:自动提交 / 写 antd 只读日期控件 / 把值填进 checkbox
- 解析过程日志在控制台(过滤 `[CV Auto-Fill]`)。选段记录存 sessionStorage,刷新不丢

## 本地开发命令(公开仓库可用)

```bash
# 数据链验证(4 个,无需浏览器)
npm run validate:all          # 等价于跑 fields/labels/matrix/suggest 验证

# 适配器接口冒烟(无需浏览器)
npm run validate:smoke

# 单个 e2e(需 Playwright + 本地 test/ 数据)
npm run e2e:boss               # Boss 10 场景
npm run e2e:gp                 # 国聘 14 场景
npm run e2e:extension          # 扩展 content script 全链路
npm run e2e:popup              # popup 上传/校验

# 真实站点回归(需 test/cookies/ + test/dom/ 本地数据)
npm run e2e:liepin             # 猎聘(可能 IP 封控)
npm run e2e:zhaopin            # 智联

# 工具
npm run bump:dev               # 更新 manifest.local.json 的 version_name
npm run sgcc:fill              # SGCC CDP 一键填充
```

详见 [`AGENTS.md` §构建与测试命令](./AGENTS.md) 与 `test/` 数据本地恢复说明。

## 目标平台

| 平台 | host | 状态 | 接入方式 |
|---|---|---|---|
| Boss 直聘 | www.zhipin.com | ✅ 主力 | 扩展 |
| 猎聘 | *.liepin.com | ✅ 已验证(IP 封控后改手测) | 扩展 |
| 智联招聘 | i.zhaopin.com | ✅ 已验证 | 扩展 |
| 国聘 | c.iguopin.com | ✅ 三模块弹层 | 扩展 |
| 牛客网简历 | www.zhiyeapp.com | ✅ 第七平台(2026-08-21) | 扩展 |
| 国家电网 SGCC | zhaopin.sgcc.com.cn | ⚠️ CDP 脚本独立路径 | `scripts/fill-sgcc.js` |
| 国家能源 chn | zhaopin.chnenergy.com.cn | ❌ 雪藏 | (数据保留) |
| 公考雷达 | gongkaoleida.com | ❌ 采集未填 | (probe 数据保留) |

## 国家电网招聘平台 (SGCC)

SGCC 招聘平台结构特殊(13 模块/88 字段),与私营招聘平台业务模型差异较大。**当前走 CDP 脚本路径**(`scripts/fill-sgcc.js`),不走扩展主路径。

> **2026-08-23 修订**: 旧文档"SGCC 后台标签页无法被常规扩展借用"的说法已被 CDP 实地验证推翻。SGCC 当前是单页应用,扩展可以借用。维持 CDP 路径是**工程权衡**(详见 `docs/SGCC_ADAPTER_PLAN.md`),不是技术限制。**未来接入扩展主路径的计划见 [`docs/SGCC_ADAPTER_PLAN.md`](./docs/SGCC_ADAPTER_PLAN.md)**。

**CDP 路径使用方式**:

```bash
# 1. 在专用浏览器登录并打开简历页
#    https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html

# 2. 字段探测(只采结构)
node scripts/probe/archive/probe-sgcc.js

# 3. 字段映射查表
node scripts/suggest-fields.js sgcc

# 4. 一键填充(不自动保存/提交,最后一步留给人)
node scripts/fill-sgcc.js --cv=<path-to-your-cv.json>
```

## 加新平台(字段采集,无需 AI)

```bash
# 1. platforms.config.json 加平台条目(base + cookies + modules)
# 2. 手动登录目标站,导出 cookies 到 test/cookies/<平台>.json (本地工作目录)
npm run probe <平台>      # 转储字段结构 → test/probes/<平台>.json (本地工作目录)
npm run suggest <平台>    # 词典查表: ✅已知 / 🆕新平台 / ❓待起名 / 📈tier 变化
# 3. ❓ 的 label 起 camelCase 名加进 schema + labels.json
# 4. npm run suggest <平台> -- --apply 把 🆕 安全并入
# 5. node scripts/build-fields.js && node scripts/build-matrix.js
# 6. 写 extension/content/platforms/<平台>.js(7 方法 + 可选特异方法)
```

详细 SOP 见 [`docs/PLATFORM_RULES.md §7 新网站接入 SOP`](./docs/PLATFORM_RULES.md)。

## 当前状态

- ✅ **数据链 4 个测试**(fields/labels/matrix/suggest)— 在本地包含 `test/` 时通过
- ✅ **填充器**:原生 setter 注入 + antd Select 虚拟下拉填充 + 时间段拆分(YYYY-MM 与中文年月双格式)
- ✅ **2026-08-18 三平台真实页面实测 + 当晚修复轮**:11 个问题全部处置,详见 `docs/KNOWN_ISSUES.md`
- ✅ **多段经历**:页面已有条目快照识别 + 已有内容不覆盖 + 手动选段箭头兜底
- ✅ **平台规则层 5 阶段改造**:基础设施 → 4 平台迁移 → 引擎无特例 → chn 雪藏 → 牛客网接入
- ✅ **牛客网简历(zhiyeapp.com)接入**:第七平台,含 TinyMCE 富文本写入
- ⚠️ **猎聘 IP+UA 封控**(safe.liepin.com):自动化实例 2026-08-18 起被拦截,只能手动验证
- ⚠️ **Boss 学历组合选择器**("本科 / 全日制")已实现,夹具无面板 JS,待真站验证
- ⚠️ **TinyMCE 填充后需手动点击 textarea 才能保存**(`docs/KNOWN_ISSUES.md` #12)

## 后续路线

详见 [`ROADMAP.md`](./ROADMAP.md):

- **高优先级**: Boss 直聘 fillCompositeDegree 真站手测 / 牛客网真站手测 / TinyMCE 校验问题 #12
- **中优先级**: SGCC 接入扩展主路径(6 阶段,`docs/SGCC_ADAPTER_PLAN.md`)
- **低优先级**: test/ 公开化 / engine.js 公共库抽取 / CI 集成

## 安全说明

- **不收集、不上传任何数据**。CV JSON 仅保存在浏览器本地存储或用户粘贴时临时使用
- **不自动提交表单**,避免误操作
- **不静默上传文件**,遇到 `<input type="file">` 直接跳过
- 详情见 `AGENTS.md §安全与行为约束`

## 贡献

公开仓库(takenroot/cv-autofill)的 `test/` 目录有意 gitignore。本地开发请自行拉回测试套件或实现 e2e 测试,详见 `AGENTS.md §公开仓库 vs 本地工作目录 (2026-08-23)`。

## 许可证

本项目采用 [MITNC-1.1](LICENSE)（MIT + No Capture；属于 source-available，不是 OSI 定义的开源许可证）：

- 除许可证第 2 条界定的 Excluded Party（特定 AI 实验室集团及其关联实体）外，个人、公司与研究者对代码的使用、复制、修改、分发、商用、fork 和转售权限与 MIT 一致；
- 对 Excluded Party 保留全部权利，包括文本与数据挖掘（TDM）权利（含欧盟指令 2019/790 Art. 4(3)）。
