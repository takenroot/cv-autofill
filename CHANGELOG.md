# Changelog

本项目所有重要变更记录于此。

## [0.1.0] - 2026-08-12

首次提交。完成 Tampermonkey 原型 + 两大平台真实页面探测。

### 原型 (prototype/cv-autofill.user.js)

- 字段检测优先级打分：autocomplete > label[for] > aria-label > name/id 正则 > placeholder > DOM 上下文（.ant-form-item-label）
- 安全填充：focus → **原生 prototype setter 设值**（绕过 React/Vue 受控组件拦截）→ 依次 dispatch input/change/blur
- select 文本/映射表匹配（工作年限、学历）、radio 组性别处理、自定义问题留空并高亮
- 浮动按钮 UI + GM_setValue 存储；暴露 `window.__cvAutofill` 供测试直调

### 测试

- `test/test-form.html` 本地回归表单（18 字段 + 2 自定义问题）
- `test/e2e.test.js` Playwright E2E：18/18 字段正确填充，3 个未知字段正确高亮

### 真实站点探测（Playwright + 用户导出 cookies）

**猎聘 (c.liepin.com)** — 登录态可用，7 个编辑模块全部验证：
- URL 模式：`/resume/edit?editType=<type>&editId=<id>`（editId 必填，缺省回退 basicInfo；从 `span.action-edit` 点击获取）
- basicInfo: `#realName` `#birthday` `#workStatusCode` `#politicalStatusCode` `#nowSalary` `#nowSalaryMonths` `#wechat`
- selfAssess: `textarea#selfAssess`
- jobWant: `#wantSalaryLow/High/Months` + rc_select_0/1/2
- workExp: rc_select_0（公司）、textarea#duty（职责业绩）、`#workType`（实习）、`#shieldComp`（屏蔽）
- eduExp: rc_select_0（学校）、`#degree`、`#experience`（在校经历）
- labels（技能）、language（`#code`/`#degreeCode`/`#levelCode`）
- 关键结论：核心字段多为 antd Select 虚拟下拉，需 click→选项→click 流程（尚未实现）

**智联 (i.zhaopin.com)** — 登录态可用：
- 坑：Playwright `addCookies` 用 domain 模式会静默丢 cookie，须用 url 模式且 at/rt/sts_sid/HMACCOUNT 双域（www + i）复制
- 已验证：真实姓名、生日、参加工作时间、公司名称、工作内容、项目名称/描述、学校/专业名称、入学/毕业时间、证书名称
- 编辑按钮隐藏至悬停，Playwright click 失败，须 `dispatchEvent(MouseEvent)` 绕过

**Boss 直聘** — cookies 触发二次安全验证，用户决定暂缓。

### 平台适配器 (extension/content/platforms/)

- liepin.js / zhaopin.js 已写入上述全部实测选择器与备注；zhipin.js / generic.js 为 stub

### 调研

GitHub 同类项目：FormFilla（Hungarian 二分图匹配、闭源）、testones/auto-form-filler（按 UI 框架分层适配器、EventSimulator）、easy_resume（国企字段词表）。采纳：native setter 注入；待采纳：antd Select 填充流程、Hungarian 匹配（多段经历时）。

## 下一步可选方向

1. **antd Select 通用填充**（推荐）—— 猎聘公司/学校/专业/职位全是虚拟下拉，不解决这个问题猎聘填不了核心字段；实现后在 eduExp 模块端到端验证
2. **Chrome MV3 扩展迁移** —— 把 userscript 的 resolver/filler 拆成 content modules + popup JSON 导入
3. **智联填充验证** —— 智联字段多为普通 input/textarea，现有 filler 即可覆盖大半，可能比猎聘更快出成果
4. **多段经历批量填充** —— 重复块检测 + Hungarian 匹配（Phase 2）
5. **Boss 直聘** —— 需用户手动通过二次验证后重新导出 cookies
