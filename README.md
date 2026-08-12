# CV Auto-Fill

用 `project/cv/site/data.json` 的 JSON 简历自动填充国内招聘网站申请表单。

## 结构

```
project/cv-autofill/
├── prototype/
│   └── cv-autofill.user.js   # Tampermonkey 原型脚本
├── test/
│   ├── test-form.html        # 本地回归测试表单
│   └── e2e.test.js           # Playwright E2E 测试
└── package.json
```

## 快速开始

1. 安装 Tampermonkey 扩展。
2. 新建用户脚本，把 `prototype/cv-autofill.user.js` 的内容粘贴进去。
3. 打开任意招聘网站的申请表单，点击右下角「自动填充简历」按钮。
4. 粘贴 `project/cv/site/data.json` 的内容，确认后脚本会自动填充已知字段。
5. 标黄的字段是没有对应 CV 数据的自定义问题，需要手动填写。
6. **脚本不会自动提交表单**，填完后请人工检查再提交。

## 本地测试

```bash
cd project/cv-autofill
python3 -m http.server 8765 &
npm install
node test/e2e.test.js
```

测试会用 Playwright 打开 `test/test-form.html`，注入 userscript，验证字段是否正确填充。

## 目标平台

- Boss 直聘： https://www.zhipin.com/ （暂缓）
- 猎聘： https://www.liepin.com/
- 智联招聘： https://www.zhaopin.com/

> 前程无忧（51job.com）已从目标中移除；Boss 直聘因二次验证暂缓。

## 当前状态

- ✅ 本地测试表单通过（18/18 字段正确填充）
- ✅ 填充器：原生 setter 注入（绕过 React/Vue 受控组件）+ antd Select 虚拟下拉填充 + 时间段自动拆分
- ✅ **猎聘 eduExp 端到端验证通过（5/5）**：学校/专业/学历/起止时间，真实登录页面（未提交保存）
- ✅ **智联 work-experience 端到端验证通过（5/5）**：公司/职位/在职时间/工作描述，纯通用匹配
- ✅ 已用你提供的 cookies 探测目标网站
  - 猎聘：7 个简历编辑模块全部摸清（basicInfo / selfAssess / jobWant / workExp / eduExp / labels / language），详见 `extension/content/platforms/liepin.js`
  - 智联招聘：主要字段选择器已验证，详见 `extension/content/platforms/zhaopin.js`
  - Boss 直聘：cookies 触发二次安全验证，暂缓（用户决定）

## 后续计划

- [x] 实现 antd Select 虚拟下拉（`rc_select_*`）填充
- [x] 猎聘端到端填充验证（eduExp）
- [x] 智联填充验证（work-experience）
- [x] "至今" checkbox 联动（end 为至今时勾选而非填日期）
- [x] 猎聘 workExp 模块端到端验证（5/5，公司名走降级重试命中）
- [ ] 猎聘 selfAssess / jobWant 模块端到端验证
- [ ] 迁移为 Chrome Manifest V3 扩展
- [ ] 支持多段工作经历和教育经历批量填充（可考虑 Hungarian 二分图匹配）
- [ ] 简历文件上传提示（不静默上传）

## 如何提供登录态

见 `test/LOGIN_COOKIES.md`。你只需导出 zhipin / liepin / zhaopin 任意一个网站的 cookies，我就能继续探测该站的申请表单。

## 安全说明

- 不收集、不上传任何数据。
- CV JSON 仅保存在浏览器本地存储或用户粘贴时临时使用。
- 不自动提交表单，避免误操作。
