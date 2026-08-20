# 阶段性总结（2026-08-12,v0.3.0)

> ⚠️ 本文是 2026-08-12 的快照。最新状态见 README「当前状态」、实测问题与修复见 `docs/KNOWN_ISSUES.md`、逐日变更见 CHANGELOG.md。

## 目标

用 `project/cv/site/data.json` 的结构化简历自动填充国内招聘网站申请表单。
原则：填已知字段、自定义问题留空标黄、**永不自动提交**。

## 已完成

### 核心引擎(prototype/cv-autofill.user.js,Tampermonkey 原型)

| 能力 | 说明 |
|---|---|
| 字段检测 | autocomplete > label > aria > name/id > placeholder > DOM 上下文,优先级打分 |
| 框架安全填充 | 原生 prototype setter 绕过 React/Vue 受控组件 + focus/input/change/blur 事件链 |
| antd Select | 搜索型: 清空重输→触发服务端搜索→轮询点选,三级降级重试(全称→去括号→品牌前缀);静态 readOnly 型: mousedown 打开→匹配选项 |
| 时间段 | `2023.09 - 2025.07` 拆成两个中文年月日期框;"至今"自动勾 checkbox(先读已勾选状态) |
| 模块门控 | 猎聘按 editType URL 参数,智联按可见锚点字段,防止跨模块误填 |
| 平台覆盖 | rc_select_* 等零文本信号字段按 host+editType 直接命中(MV3 迁移时由 platforms/*.js 取代) |

### 真实站点验证(登录 cookies,真实页面,从未点保存)

| 站点 | 成果 |
|---|---|
| 猎聘 | 7 个编辑模块全部摸清(basicInfo/selfAssess/jobWant/workExp/eduExp/labels/language);eduExp 5/5、workExp 5/5 端到端通过 |
| 智联 | url 模式 cookie 双域注入;work-experience 5/5(纯通用匹配)+ 至今 checkbox 联动 |
| Boss直聘 | 二次安全验证阻断,待用户手动过验证后重新导 cookies |
| 51job | 用户排除,不做 |

### 测试

- 本地 E2E 回归(`test/e2e.test.js` + `test/test-form.html`): 18/18 持续通过
- 每个真实模块有 probe 脚本可复跑: `test/probe-liepin-fill.js`、`test/probe-zhaopin-fill.js`

## 沉淀的踩坑知识(GitHub 同类项目均未覆盖)

1. **Playwright addCookies domain 模式静默丢 cookie** → 必须用 url 模式;智联 at/rt/sts_sid/HMACCOUNT 需 www + i 双域复制
2. **猎聘编辑页** `?editType=<type>&editId=<id>`,editId 必填,缺省回退 basicInfo;从 `span.action-edit` 点击获得
3. **隐藏编辑按钮**(智联 hover 才显示)Playwright click/hover 全失败 → `dispatchEvent(MouseEvent)` 绕过
4. **antd Select mousedown 会关掉已打开的下拉**;搜索型必须先清空+input 事件重置组件状态,否则新搜索不触发
5. **React 受控组件**直接 `.value=` 会被框架状态覆盖 → 原生 prototype setter
6. **iview checkbox 文本在祖父节点**,getFieldText 需放宽一层
7. **"请输入学校名称"含"入学"二字** → 日期框识别必须同时要求"时间/日期"字样
8. **已保存数据的表单有初始状态**(至今已勾选)→ checkbox 操作前必须先读 `checked`,否则二次填充会把已勾的项点掉

## GitHub 调研结论

- `testones/auto-form-filler`: 按 UI 框架分层适配器的思路值得借鉴(已采纳 native setter/EventSimulator);但其平台选择器全是未验证的猜测,不如我们实测的准
- `FormFilla`(闭源): Hungarian 二分图匹配解决多段经历字段冲突,留到多段填充阶段参考
- `easy_resume`: 国企网申字段词表(籍贯/户口/政治面貌/四六级)可作 FIELD_RULES 扩充备选
- **没有任何项目做过 zhipin/liepin/zhaopin 真实表单验证**,本项目探测成果是独有积累

## 下一步方向(用户已定:Boss直聘优先,将作为主力平台)

> 2026-08-20 状态更新:以下方向已大幅收敛或完成,本文作为 08-12 快照保留。

1. **Boss直聘**(当前优先): 已用离线 DOM 夹具 + MV3 扩展路径跑通 10 场景;真实页面需用户手动过验证后导 cookies 再验证。
2. MV3 扩展迁移: ✅ 已完成。`extension/` 目录可直接加载,popup 上传 JSON + 填充报告。
3. 真实使用一次: ✅ 已完成多轮国聘/Boss 真站验证(未点保存)。
4. 猎聘小模块扫尾(selfAssess/jobWant/labels/language): ❌ 2026-08-20 决策#5 收窄为只填 教育/工作/项目 三模块;profile/求职意向/技能语言等全部停填,标黄处理。
5. 多段经历批量填充: ✅ pickEntry + 手动选段箭头已落地;手动模式可覆盖重填。
