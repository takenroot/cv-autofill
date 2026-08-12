# 为真实招聘网站测试提供登录态

由于招聘网站的申请表单都在登录后，要让自动化工具测试填充流程，需要提供已登录的 cookies。

## 方法：从 Chrome 导出 cookies

### 1. 安装 EditThisCookie 扩展

Chrome 应用商店搜索 "EditThisCookie" 并安装。

### 2. 登录招聘网站

用 Chrome 正常登录：
- https://www.zhipin.com/  (Boss 直聘)
- https://www.liepin.com/  (猎聘)
- https://www.zhaopin.com/ (智联招聘)

### 3. 导出 cookies

1. 打开目标网站首页（保持登录状态）。
2. 点击 EditThisCookie 图标。
3. 选择 **Export** → **Netscape format** 或 **JSON**。
4. 保存为文件，例如：
   - `project/cv-autofill/test/cookies/zhipin.json`
   - `project/cv-autofill/test/cookies/liepin.json`
   - `project/cv-autofill/test/cookies/zhaopin.json`

### 4. 我将继续探测

提供 cookies 后，我会分别用 Playwright 和 agent-browser 加载登录态，进入真实的职位申请页，识别表单字段并验证 userscript 的映射效果。

## 安全提示

- cookies 包含登录态，**不要提交到 git**。
- 建议导出后设置文件权限：`chmod 600 project/cv-autofill/test/cookies/*.json`。
- 测试完成后可以清空 cookies 或重新登录让旧 cookies 失效。
