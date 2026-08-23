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
│   ├── cv-superset.schema.json # 六平台字段超集(JSON Schema,含 x-platforms 元数据)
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
4. 打开 Boss/猎聘/智联/国聘**简历页**任意模块的编辑页(如工作经历→编辑;只在简历页显示按钮,同域名其它页面不出现)
5. **多段经历先在选段条上拨 ‹ › 选段**(悬浮按钮上方,如"工作 2/3 运维开发工程师 · 某公司";不拨则自动选"页面上还没有的第一段")
6. 点页面右下角「手动填充简历」→ **只填当前模块**(全平台只填 教育/工作/项目),标黄的是需手动填的
7. **扩展不会自动提交表单**,填完人工检查再提交

安全模型(2026-08-20 决策):**占用保护只在自动填充生效**——自动填充(默认关,popup 开启)遇到已有内容不覆盖、面板归属不符整段跳过;手动点按钮=覆盖重填(报告注明"已覆盖: 旧值"),拨选段箭头换段即可重填。两模式都不会:自动提交、写 antd 只读日期控件、把值填进 checkbox。解析过程日志在控制台(过滤 `[CV Auto-Fill]`)。选段记录存 sessionStorage,刷新不丢。

## 本地测试

```bash
cd project/cv-autofill
npm install
npm test                       # 数据链四个测试(fields/labels/matrix/suggest)
# 静态服务器必须禁缓存,否则验证的是旧文件;python3 -m http.server 不带 no-store,用:
npx serve -l 8765 . &          # 或任意带 Cache-Control: no-store 的服务
node test/e2e.test.js            # 基础回归
node test/e2e-boss.test.js       # Boss 夹具(10 场景:占用保护/空面板/多段/快照/手动选段)
node test/e2e-gp.test.js         # 国聘弹层(14 场景:模块门控/三弹层填充/家庭成员防串/占用/多段/真站回归/手动覆盖/URL过滤)
node test/e2e-extension.test.js  # 扩展 content
node test/e2e-popup.test.js      # popup
# 真实站点回归(需 test/cookies/ 有效登录态):
node test/e2e-zhaopin.test.js    # 智联工作/项目
node test/e2e-liepin.test.js     # 猎聘三模块(⚠️ 猎聘对自动化实例有 IP 级封控,可能整组跳过)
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

填充支持(扩展 host 权限): Boss 直聘(主力) / 猎聘 / 智联招聘 / 国聘(iguopin.com,仅 教育/工作实习/项目 三个弹层) / **国家电网招聘平台(zhaopin.sgcc.com.cn,当前走 CDP 脚本路径,接入扩展主路径的计划见 `docs/SGCC_ADAPTER_PLAN.md`)** / **牛客网简历(zhiyeapp.com)**。
字段超集另覆盖: 公考雷达(gongkaoleida.com) / 国家能源集团招聘(zhaopin.chnenergy.com.cn) —— 已采集未接填充(chn 雪藏,见 AGENTS.md 注意事项)。

## 国家电网招聘平台(SGCC)

> **修订说明(2026-08-23)**: 旧文档"SGCC 后台标签页无法被常规扩展借用"的说法来自 2026-08-20 决策时点,经 CDP 实地验证(`test/verify-sgcc-extension-possible.js` + `test/sgcc-extension-feasibility.json`)**已被推翻**:SGCC 当前已是单页应用(`window === window.top`,无 iframe 嵌套),content script 注入、DOM 注入、长驻 timer 全部正常,无 sandboxed iframe / opener 校验 / CSP meta,URL 不会被切到 `about:blank`。**扩展技术层面完全可以借用 SGCC 后台标签页**。
>
> SGCC 仍维持 CDP 脚本路径的原因从"技术不可行"改为"工程权衡":13 模块 88 字段、央企业务模型跟私营招聘差异大、需要先选单位再填简历的多步前置流程。详见 `docs/SGCC_ADAPTER_PLAN.md`(2026-08-23 新增,6 阶段路线图)。

SGCC 招聘平台结构特殊(13 个模块/88 个字段),与私营招聘平台的业务模型差异较大(基本信息含身份证/学籍验证码/健康状况/参军情况,教育含高考成绩/学分/委培单位等)。它走项目标准字段工作流:probe 输出标准格式 → suggest-fields 查表 → schema/labels 同步 → fill 脚本按字段翻译层填充。

**当前使用方式**(CDP 路径):

```bash
# 1. 在专用浏览器登录并打开简历页
#    https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html

# 2. 字段探测(只采集结构,不采值),输出标准格式 test/probes/sgcc.json
node test/probe-archive/probe-sgcc.js

# 3. 字段映射查表(新平台/新字段时跑)
node scripts/suggest-fields.js sgcc

# 4. 一键填充(不自动保存/提交,最后一步留给人)
node scripts/fill-sgcc.js --cv=test/fixtures/cv-sample.json
```

**未来**(按 `docs/SGCC_ADAPTER_PLAN.md` 推进): 扩展主路径接入,默认用悬浮按钮(跟 Boss/猎聘/智联/国聘/牛客网一致)。CDP 路径作为 e2e 回归工具保留。

当前 SGCC 填充覆盖:
- ✅ 基本信息(姓名/身份证/预计毕业时间/出生日期/身高/体重/学籍验证码/健康状况/参军情况)
- ✅ 联系方式(手机/座机/邮箱/通信地址/邮编/微信/QQ)
- ✅ 教育经历(学校/专业/学历/入学-毕业时间/研究方向/毕业论文/学历证书号/学位证书号/高考成绩/绩点/委培单位)
- ✅ 主要家庭成员
- ✅ 外语能力
- ✅ 计算机能力
- ✅ 资格证书
- ✅ 主要社会实践/工作经历
- ✅ 学术成果-论文
- ✅ 学术成果-科研
- ✅ 获奖情况
- ✅ 其他情况说明

待完善:
- ⚠️ 多段经历自动追加(目前只填充每模块第一条)
- ⚠️ 文件上传(电子附件)仅留字段位,不静默上传
- ⚠️ 学历/学位等 select 型字段的精确点选(目前依赖 input 占位,select 逻辑待补充)
- ⚠️ SGCC 家庭成员页面无"与本人关系"字段,该字段会报失败(页面事实)

> 前程无忧（51job.com）已从目标中移除。

## 当前状态

- ✅ 本地测试表单通过（18/18 字段正确填充）
- ✅ 填充器：原生 setter 注入 + antd Select 虚拟下拉填充 + 时间段拆分（YYYY-MM 与中文年月双格式）
- ✅ **2026-08-18 三平台真实页面实测 + 当晚修复轮**(详见 `docs/KNOWN_ISSUES.md`,11 个问题全部处置):日期垃圾值回读拦截、跨模块串扰门控、Boss 内容/业绩拆框、项目页字段组、智联项目面板覆盖
- ✅ **多段经历**:页面已有条目快照识别(Boss 内联编辑会隐藏列表,必须提前快照) + 已有内容不覆盖 + **手动选段箭头**兜底
- ✅ **Boss 直聘工作/教育/项目编辑页选择器全部摸清**（离线 DOM 分析），本地夹具 E2E 10 场景通过；反爬对抗记录见 CHANGELOG
- ✅ **猎聘 eduExp / workExp 端到端验证通过（各 5/5）**，真实登录页面（未提交保存）;⚠️ 08-18 起猎聘对自动化实例 IP 级封控，后续只能手动验证
- ✅ **智联 work/project 端到端验证通过**，真实登录页面(08-18 复测)
- ⚠️ Boss 学历组合选择器(本科/全日制)已实现,待真站验证(夹具无面板 JS)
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
- [x] **真实使用一轮**:三平台真实页面实测(2026-08-18),问题清单见 `docs/KNOWN_ISSUES.md`
- [x] Boss 学历组合选择器("本科 / 全日制"点选,缺学制默认全日制;待真站复验)
- [x] 迁移为 Chrome Manifest V3 扩展(popup 上传+校验,content 由 userscript 构建)
- [x] 多段经历填充(快照识别已存条目 + 手动选段箭头;未采用 Hungarian——数据源问题更根本)
- [ ] 简历文件上传提示（不静默上传）

## 如何提供登录态

见 `test/LOGIN_COOKIES.md`。你只需导出 zhipin / liepin / zhaopin 任意一个网站的 cookies，我就能继续探测该站的申请表单。

## 安全说明

- 不收集、不上传任何数据。
- CV JSON 仅保存在浏览器本地存储或用户粘贴时临时使用。
- 不自动提交表单，避免误操作。
