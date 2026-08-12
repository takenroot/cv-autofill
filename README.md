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

- Boss 直聘： https://www.zhipin.com/ （主力平台）
- 猎聘： https://www.liepin.com/
- 智联招聘： https://www.zhaopin.com/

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
- [ ] 迁移为 Chrome Manifest V3 扩展
- [ ] 支持多段工作经历和教育经历批量填充（可考虑 Hungarian 二分图匹配）
- [ ] 简历文件上传提示（不静默上传）

## 如何提供登录态

见 `test/LOGIN_COOKIES.md`。你只需导出 zhipin / liepin / zhaopin 任意一个网站的 cookies，我就能继续探测该站的申请表单。

## 安全说明

- 不收集、不上传任何数据。
- CV JSON 仅保存在浏览器本地存储或用户粘贴时临时使用。
- 不自动提交表单，避免误操作。
