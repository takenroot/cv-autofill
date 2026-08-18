# CV Auto-Fill

用 `project/cv/site/data.json` 的 JSON 简历自动填充国内招聘网站申请表单。

## 结构

```
project/cv-autofill/
├── extension/                # Chrome MV3 扩展(主形态)
│   ├── manifest.json
│   ├── popup/                # 上传 CV JSON + 校验 + 预览
│   └── content/content.js    # ⚠️ 生成物,勿手改(见 scripts/build-extension.js)
├── prototype/
│   └── cv-autofill.user.js   # 引擎单一事实源(Tampermonkey 原型)
├── scripts/
│   ├── build-extension.js    # 从 userscript 生成 content.js
│   ├── build-fields.js       # 从 schema 生成 fields.json(tier 按规则计算)
│   ├── build-matrix.js       # 从 schema+labels.json 生成 PLATFORM_FIELDS.md 表格
│   ├── probe.js              # 通用平台字段转储(配置驱动)
│   └── suggest-fields.js     # 转储→词典查表→字段归纳报告
├── schema/
│   ├── cv-superset.schema.json # 五平台字段超集(JSON Schema,含 x-platforms 元数据)
│   ├── labels.json             # 别名词典+每平台事实(必填/备注/输入类型)
│   └── fields.json             # ⚠️ 生成物,勿手改(scripts/build-fields.js);CV 项目的上游字段接口
├── platforms.config.json     # 各平台 probe 配置(模块 URL/cookies/夹具)
├── docs/
│   ├── PLATFORM_FIELDS.md    # 字段×平台矩阵(表格区生成物,勿手改标记内内容)
│   ├── CV_SCHEMA_FEEDBACK.md # CV schema 缺口与优先级建议
│   └── STAGE_SUMMARY.md      # 阶段性总结
├── test/
│   ├── test-form.html        # 本地回归测试表单
│   ├── e2e.test.js           # 基础 E2E
│   ├── e2e-boss.test.js      # Boss 真实 DOM 夹具 E2E
│   ├── e2e-extension.test.js # 扩展 content script 全链路
│   ├── e2e-popup.test.js     # popup 上传/校验
│   ├── probes/               # probe.js 转储(只含字段结构,不含值,可提交)
│   └── probe-archive/        # 旧散装 probe 脚本备份(liepin/zhaopin 特异逻辑在此)
└── package.json
```

## 快速开始(扩展)

1. `node scripts/build-extension.js`(如 userscript 有改动)
2. Edge/Chrome 打开 `edge://extensions` 或 `chrome://extensions`,开"开发人员模式",**加载已解压的扩展** → 选 `extension/` 目录
3. 点工具栏 CV Auto-Fill 图标 → **上传 CV JSON 文件**(自动校验+预览)
4. 打开 Boss/猎聘/智联任意模块的编辑页(如工作经历→编辑)
5. 点页面右下角「自动填充简历」→ **只填当前模块**,标黄的是需手动填的
6. **扩展不会自动提交表单**,填完人工检查再提交

## 本地测试

```bash
cd project/cv-autofill
npm install
npm test                       # 数据链四个测试(fields/labels/matrix/suggest)
python3 -m http.server 8765 &
node test/e2e.test.js            # 基础回归
node test/e2e-boss.test.js       # Boss 夹具
node test/e2e-extension.test.js  # 扩展 content
node test/e2e-popup.test.js      # popup
```

## 加新平台(字段采集,无需 AI)

```bash
# 1. 手动登录目标站,导出 cookies 到 test/cookies/<平台>.json(见 test/LOGIN_COOKIES.md)
# 2. platforms.config.json 加条目: base + cookies + modules(URL 列表,可标 section/dialog)
npm run probe <平台>      # 转储字段结构(不采值) → test/probes/<平台>.json
npm run suggest <平台>    # 词典查表: ✅已知 / 🆕新平台 / ❓待起名 / 📈tier 变化
# 3. ❓ 的 label 起 camelCase 名加进 schema+labels.json;或确认不收录加进 _ignore
# 4. suggest --apply 可把 🆕 安全并入;然后 build:fields / build:matrix / npm test
```

## 目标平台

填充支持(扩展 host 权限): Boss 直聘(主力) / 猎聘 / 智联招聘。
字段超集另覆盖: 公考雷达(gongkaoleida.com) / 国家能源集团招聘(zhaopin.chnenergy.com.cn) —— 已采集未接填充。

> 前程无忧（51job.com）已从目标中移除。

## 当前状态

- ✅ 本地测试表单通过（18/18 字段正确填充）
- ✅ 填充器：原生 setter 注入 + antd Select 虚拟下拉填充 + 时间段拆分（YYYY-MM 与中文年月双格式）
- ✅ **Boss 直聘工作/教育/项目编辑页选择器全部摸清**（离线 DOM 分析），本地夹具 E2E 5/5 通过；反爬对抗记录见 CHANGELOG
- ✅ **猎聘 eduExp / workExp 端到端验证通过（各 5/5）**，真实登录页面（未提交保存）
- ✅ **智联 work-experience 端到端验证通过（5/5）** + 至今 checkbox 联动，纯通用匹配
- ✅ 已用你提供的 cookies 探测目标网站
  - 猎聘：7 个简历编辑模块全部摸清，详见 `extension/content/platforms/liepin.js`
  - 智联招聘：主要字段选择器已验证，详见 `extension/content/platforms/zhaopin.js`
  - Boss 直聘：warlock 反爬挡死自动化实例，改走离线 DOM 分析（SingleFile 夹具）；API 备用通道已发现（baseinfo query curl 直连已验证）

## 后续计划

- [x] 实现 antd Select 虚拟下拉（`rc_select_*`）填充
- [x] 猎聘端到端填充验证（eduExp / workExp）
- [x] 智联填充验证（work-experience + 至今）
- [x] "至今" checkbox 联动
- [x] Boss 直聘编辑页选择器离线分析 + 夹具 E2E
- [ ] **真实使用一次**：userscript 装进你浏览器的 Tampermonkey，在真实页面上验证（Boss 必须走这条路 —— 自动化实例进不去）
- [ ] Boss 学历组合选择器（"本科 / 全日制"点选）
- [x] 迁移为 Chrome Manifest V3 扩展(popup 上传+校验,content 由 userscript 构建)
- [ ] 支持多段工作经历和教育经历批量填充（可考虑 Hungarian 二分图匹配）
- [ ] 简历文件上传提示（不静默上传）

## 如何提供登录态

见 `test/LOGIN_COOKIES.md`。你只需导出 zhipin / liepin / zhaopin 任意一个网站的 cookies，我就能继续探测该站的申请表单。

## 安全说明

- 不收集、不上传任何数据。
- CV JSON 仅保存在浏览器本地存储或用户粘贴时临时使用。
- 不自动提交表单，避免误操作。
