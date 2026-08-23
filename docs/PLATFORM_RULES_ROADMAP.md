# 平台规则描述层改造路线图

> 优先级：**最高**
>
> 目标：把当前散落在扩展引擎里的平台特例，沉淀成可维护的"平台规则"；新网站接入时只需按规范写适配器，不需要改动引擎核心。
>
> 设计文档：`docs/PLATFORM_RULES.md`
>
> 工作分支：`feature/platform-adapter-refactor`

---

## 关键结论

1. **不做全新引擎重写**：现有引擎虽然庞大，但已验证 Boss / 猎聘 / 智联 / 国聘 的真实场景（warlock、IP 封控、antd 虚拟下拉、hover 按钮、内联编辑快照等）。完全重写会丢失这些已验证细节。
2. **本次不做引擎模块化拆分**：引擎拆分（拆成 cv-normalizer / field-detector / value-setter / fill-engine / ui 等）和平台规则改造同时进行，风险叠加。本次只把**适配器读取机制**单独抽出；等平台逻辑全部外置、测试稳定后，再单独做引擎拆分重构。
3. **渐进式替换，不长期背负旧逻辑**：旧逻辑不会永久兼容。本次改造会新增适配器机制作为唯一入口，旧的 `PLATFORM_OVERRIDES` 仅作为临时 fallback；第二阶段全部迁移完成后，第三阶段彻底移除旧 fallback。

---

## 阶段计划

### 第一阶段：基础设施 ✅ 已完成

新增 `PlatformRegistry` + `getPlatformAdapter()` / `getPlatformConfig()` + 新 `getPlatformOverride()`（优先读适配器，fallback 旧 `PLATFORM_OVERRIDES`）。`build-extension.js` 支持读取 `platforms/*.js` 注入 `content.js`。

**验证**：npm test 通过、build-extension.js 生成成功、e2e 回归通过。

### 第二阶段：迁移现有平台适配器 ✅ 已完成

重写 Boss / 猎聘 / 智联 / 国聘 4 个适配器，每个实现 7 方法（`detect / getPlatformInfo / getOverrides / getModuleRules / getControlStrategies / getFieldTransformers / getNotes`）。保留 `generic.js` 作为 fallback。

**验证**：e2e-boss 10 场景、e2e-gp 14 场景、npm test 通过。

### 第三阶段：迁移引擎内平台特例 ✅ 已完成（5 个 Phase commit）

| Phase | commit | 关键改动 |
|---|---|---|
| 1 | `f51beca` | `getPlatformConfig(adapter)` 聚合函数；`formatCnDate` 删除 host 硬编码 |
| 2 | `22a2c7a` | `fillCompositeDegree` 外置到 zhipin.js；`isSplitContent` 改读 adapter |
| 3 | `247725e` | `detectGpDialog` 外置到 guopin.js；`isGp` 改读 adapter 能力 |
| 4 | `4428efb` | 适配器 `getPlatformInfo().host` + `resumePath`；删除 `RESUME_PAGE_RULES` |
| 5 | (本次) | 删除 `PLATFORM_OVERRIDES` 整块；`getPlatformOverride` 简化 |

**关键踩坑**：SLOTS 白名单需同步加新导出函数、`init()` 需 `setTimeout(0)` 让适配器 IIFE 先注册、host 正则需精确匹配避免 www 子域误匹配。

**验证**：全部 E2E 重新通过、引擎无硬编码平台 host 判断、npm test 通过。

### 第四阶段：验证"低成本接入" ✅ 已完成（chn 雪藏）

- chn 写真实 selector（commit 344263c）+ probe 数据（68 字段）
- 真站手测发现日期拆分问题，用户决策**雪藏**（chn 是央企/校招，非私营招聘业务模型）
- gkld 经评估不需要做
- 类似项目借鉴调研完成（loks666 架构根本不同，确认本项目第三阶段决策正确）
- `adapter-smoke.test.js` 5 平台 + generic 全部接口 OK

---

### 第五阶段：接入牛客网 ✅ 已完成（2026-08-21~22, 含 fillRichText 探索）

**目标**：按 SOP 完整走一遍新网站接入流程，作为新流程的首个案例。

**具体工作**：
1. ~~写 `test/probe-archive/probe-niuke.js`~~ → 改为 CDP 探针 `scripts/probe/nowcoder-modules.js`（用户 Chrome 实例 + cookies 注入,2026-08-23 迁自 `test/cdp-nowcoder-modules.js`）
2. ~~`npm run suggest niuke`~~ → `node scripts/suggest-fields.js nowcoder --apply`（**踩坑**：suggest 只补 labels 不补 schema，对部分 key 如 `award.name` / `expectCities` / `expectSalary` 需要手动补 schema x-platforms；build-matrix.js / labels-json.test.js 也需加 nowcoder 到 known platform 列表）
3. ✅ 写 `extension/content/platforms/nowcoder.js`（156 行，第七平台适配器）
4. ✅ 更新 `extension/manifest.json` 增加 `zhiyeapp.com`
5. ✅ fillRichText TinyMCE 写入探索（5 次尝试，最终 iframe DOM 方案成功）
6. ⏳ 用户人工真站验证，迭代修复

**架构变化**：
- `host: /(?:^|\.)zhiyeapp\.com$/`（简历编辑页在 zhiyeapp.com，不是 nowcoder.com；SSO 跨域 cookies）
- `resumePath: /^\/cv\/edit/`（只匹配编辑页，不在 zhiyeapp.com 首页触发）
- **zhiyeapp 用 element-plus inline edit，不是 dialog 弹窗**：dump 不依赖 dialog wrapper
- 模块容器 class 模式 `.module.{key}`（base/edu/edu-experience/work/project/skill/target）
- selector 靠 placeholder 定位（zhiyeapp 的 input 无 id/name）
- 控制策略 datepicker/select 都 manual（element-plus 需点开 dropdown）

**fillRichText TinyMCE 写入探索（2026-08-22）**：

zhiyeapp 的项目/工作经历"详细内容"用 TinyMCE v6，外层 textarea 只是空壳，真正内容在 iframe body 里。MV3 content script 隔离世界无法访问页面 JS 对象（`window.tinymce` 不可见），需要特殊处理。

| 尝试 | 方案 | 失败原因 |
|---|---|---|
| 1 | `window.tinymce` 直接调用 | MV3 隔离世界，content script 的 window 与页面 window 是不同对象 |
| 2 | `document.defaultView?.tinymce` | 同上，隔离世界无法穿透 |
| 3 | `<script>` 注入 + CustomEvent 桥接 | zhiyeapp.com CSP 拦截（`script-src` 无 `unsafe-inline`） |
| 4 | `chrome.scripting.executeScript({ world: 'MAIN' })` | `chrome.tabs` 在 content script 中不可用（需 background 中转） |
| 5 | **iframe DOM 直接操作** ✅ | Content script 与页面共享 DOM，直接访问同源 iframe 的 `contentDocument.body.innerHTML` |

最终方案：iframe DOM 直接操作。已知遗留问题：填充后需手动点击 textarea 才能保存（Vue/element-plus 表单校验 dirty 状态检测），见 `docs/KNOWN_ISSUES.md` #12。

**CDP 兼容性踩坑**：
- Chrome 151 默认 CDP 1.3 与 Playwright 1.49 握手挂在 capability negotiation
- 解法：启动 Chrome 时加 `--remote-debugging-protocol-version=1.2` 强制降级协议

**commit 列表**：
- `f18e75b` schema/labels/fields/matrix 加 nowcoder 平台（43 字段覆盖）
- `819cff2` nowcoder 适配器接入（第七平台，156 行）
- `be0c0c4` CDP 探针脚本 + probe 数据
- `5dea7c0` ~ `ea43576` fillRichText outer 同步探索（4 commit）
- `8f815eb` isGp 误判修复 + CustomEvent 桥接方案（CSP 拦截）
- `468fc58` chrome.scripting.executeScript 方案（chrome.tabs 不可用）
- `ed893e1` iframe DOM 直接操作方案（成功）
- `cae7d9c` 表单校验 focus 尝试 + KNOWN_ISSUES 记录

**验收状态**：
- ✅ adapter-smoke: nowcoder 7+2 方法接口契约 OK
- ✅ detect('www.zhiyeapp.com') = true（无误匹配）
- ✅ 详细内容 TinyMCE 填充成功（iframe DOM 方案）
- ⚠️ 填充后需手动点击 textarea 才能保存（P2，见 KNOWN_ISSUES #12）

**待完成 TODO（不影响架构）**：
- [ ] select dropdown 点击逻辑（element-plus `.el-select-dropdown__item`）
- [ ] date picker 点击逻辑（element-plus `.el-date-editor`）
- [ ] 在校经历字段映射（schema 没有 campus 段，暂跳过；用户拍板后映射到 socialPractice/award）
- [ ] 居住地 3 级联动（province → city → district）

---

## 分支策略

- **主分支 `main`**：保持可发布状态，只接收已验证的合并。
- **改造分支 `feature/platform-adapter-refactor`**：承载第一到第四阶段的所有改动。
- **牛客网分支 `feature/platform-niuke`**：在第四阶段完成后，基于 `feature/platform-adapter-refactor` 开出，专门接入牛客网。避免牛客网的未知问题阻塞平台规则层改造。

---

## 类似项目借鉴调研（2026-08-21）

调研对象：loks666/get_jobs（8126 stars，Java + Playwright）、vvvsrx/get_jobs（5 stars）、cuongnbms/smart-fill-extension（2 stars）、friuns2/cdp-autofill（1 star）、garynks/job-app-autofill（1 star）。

**核心结论**：
- loks666 架构（Java 桌面应用启动 Chromium）与本项目（Chrome MV3 寄生扩展）根本不同
- loks666 Boss 反爬：用 Playwright 避开主页走 API 拦截，**不是真正过 warlock**
- 本项目 0 痕迹（不启动 Chromium、不自动化），Boss 反爬跟我们无关
- loks666 4 平台架构不一致（3 种结构），不如本项目 PlatformAdapter 7 方法结构化
- **本次调研确认第三阶段决策正确，没引入新功能也没改变架构**

**决策**：不借鉴 loks666 架构/Locators/anti-detection.js；Boss DevTools 检测绕过暂不做（成本高/UX 不友好）；`xpath` 字段和用户自定义 selector 覆盖留未来。

### Boss DevTools 检测 MVP 验证

Warlock 检测的是 Chromium 自动化痕迹（`navigator.webdriver`、CDP 痕迹等），不是 DevTools 本身。loks666 的 anti-detection.js 思路不够用（race condition 失败，location.href 被锁死）。

**决策**：不做绕过。原因：本项目是 MV3 扩展不启动 Chromium，Warlock 探查逻辑跟我们无关；boss e2e 用离线 DOM 夹具覆盖 10 场景。

### CDP 连接指南（Boss 直聘测试用）

Boss 直聘 warlock 反爬 SDK 会把 Playwright 启动的浏览器实例直接重定向到 `about:blank`。**解法：attach 你日常使用的真实 Chrome**。

1. Windows 上启动带调试端口的 Chrome：`chrome.exe --remote-debugging-port=9222`（先完全退出所有 Chrome 窗口）
2. 在这个 Chrome 里登录 Boss 直聘，打开简历编辑页
3. 告诉 Claude "Chrome 已就绪"，从 WSL 通过 `http://<Windows主机IP>:9222` attach

备选方案：patchright（patched Playwright）或手动复制 DOM 外部分析。

> 2026-08-20 注：当前主力路径是 MV3 浏览器扩展，CDP 仍保留用于国聘等 SPA 内联编辑页的真站验证。

### SGCC（国家电网招聘平台）状态

> **状态修订(2026-08-23)**: 此前此段对 SGCC 的描述有几个过时/不准确结论,本次一并修订。

**当前实现**: SGCC 通过独立 CDP 脚本 `scripts/fill-sgcc.js` 填充,不走 MV3 扩展路径。

**与扩展主路径的架构差异**:
- 独立 CDP 脚本 + 自定义 `fillEngine`,未复用 userscript 通用引擎(`FIELD_RULES` / `normalizeCv` / 占用保护)
- probe 输出已改为标准格式
- 直接读原始 CV JSON,未复用 `normalizeCv()`
- 只填充每个模块的第一条经历

**已完成的改造**:
- probe 输出已改为标准格式,`suggest-fields.js sgcc` 已跑通(80 字段命中)
- 提取 `scripts/lib/value-setter.js` 作为通用值写入器
- schema/labels.json 已同步

**修订前的错误结论 → 修订后的事实**:

| 旧结论 | 来源 | 实测结论 | 依据 |
|---|---|---|---|
| "SGCC 后台标签页无法被常规扩展借用" | README.md L89 | ❌ **不成立**。SGCC 当前是单页应用,content script 注入、DOM 注入、长驻 timer 全部正常 | `scripts/probe/sgcc-feasibility.js` (240 行 CDP 验证脚本) + `test/sgcc-extension-feasibility.json`(本地工作目录) |
| "无法直接用 Tampermonkey/MV3 扩展注入 content script" | 已删除的 `SGCC_ARCHITECTURE_GAP.md` §四(差异点 3) | ❌ **不成立**。技术层面完全可行 | 同上 |
| "SGCC 是 archived 平台" | ROADMAP 旧版 | ⚠️ 表述模糊。SGCC 代码、数据、文档均活跃维护;只是当前不在 npm test / e2e 自动化回归范围(因 CDP 路径依赖用户已登录浏览器) | `git log -- scripts/fill-sgcc.js scripts/lib/value-setter.js` 显示 2026-08-20 仍在更新 |
| "绕过引擎自己重写一套" | PLATFORM_RULES.md §1 | ⚠️ 隐含 SGCC 是"因为引擎不通用所以必须独立"的案例 | ❌ SGCC 业务模型(13 模块 88 字段、央企业务流程)与本项目核心目标("低成本接入私营招聘网站")**不在同一轨道**,这是工程权衡而非技术限制 |

**维持 CDP 路径的工程理由**(不是技术限制):
1. **多步前置流程**: SGCC 简历填写前要先选招聘单位(北京市电力公司/国网信通等),不像 Boss/猎聘直接进入简历页;扩展主路径的 URL 过滤和按钮注入逻辑需要重写
2. **88 字段 13 模块**: 远超其它平台(国聘 54、Boss 17),独立路径的 fillEngine 控制更精确
3. **业务模型差异**: 央企校招有身份证/学籍验证码/高考成绩/学分/委培单位/科研论文等字段,跟私营招聘不通约
4. **已有投入保护**: fill-sgcc.js (561 行) + value-setter.js (118 行) + probe-sgcc.js (309 行) + sgcc.json (889 行) 已成熟运转,重构风险大于收益

**待办**:
- ~~接入扩展主路径~~ ⏸ **暂缓**: 见 `docs/SGCC_ADAPTER_PLAN.md` 第六阶段决策表
- 多段经历循环填充(只填每模块第一条)
- 本地 E2E 回归测试
- FIELD_RULES / normalizeCv 抽成公共库供 CDP 脚本和扩展共同使用(选项 C 的工程化版本)

> 详细分析见 `docs/SGCC_ADAPTER_PLAN.md`,archived 平台不在 `npm test` / e2e 回归范围。

---

## 风险与应对

| 风险 | 应对 |
|---|---|
| 适配器注入机制在 content script 里有兼容问题 | 第一阶段先验证 build-extension.js 生成产物，再推进后续 |
| 迁移过程中某平台 E2E 挂了 | 每个阶段结束后跑全量 E2E，阶段内不合并 |
| 适配器接口表达能力不足 | 第一阶段预留扩展点，第三阶段根据实际迁移情况调整接口 |
| 牛客网反爬/交互复杂 | 单独分支处理，不影响平台规则层主线 |

---

## 待决策事项

1. ~~第一阶段完成后，是否立即进入第二阶段，还是先合并到 `main` 再开新分支？~~ ✅ 已决定:渐进式推进,每阶段 commit 在 `feature/platform-adapter-refactor` 分支,第三阶段完工后一并合 main
2. 第四阶段 chn / gkld 验证，是否需要用户提前准备 cookies？⏸ 已搁置:chn 雪藏,gkld 不做
3. 第五阶段牛客网，cookies 文件名是否确定为 `test/cookies/nowcoder.json`？⏸ 待用户决定何时启动第五阶段
