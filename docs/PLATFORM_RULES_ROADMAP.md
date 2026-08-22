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

### 第一阶段：基础设施（优先级：最高，当前阶段）

**目标**：让引擎能读到 `platforms/*.js` 的适配器，但现有逻辑完全不变，只增加一层读取机制。

**具体工作**：
1. 在 `prototype/cv-autofill.user.js` 中新增：
   - `PlatformRegistry` 注册表
   - `registerPlatformAdapter(adapter)`
   - `getPlatformAdapter()` / `getPlatformConfig()`
   - 新的 `getPlatformOverride(key, section)`，优先读适配器，fallback 到旧的 `PLATFORM_OVERRIDES`
2. 修改 `scripts/build-extension.js`：
   - 读取 `extension/content/platforms/*.js`
   - 把适配器代码包裹后注入 `content.js`
   - 在引擎初始化前调用 `registerPlatformAdapter` 注册
3. 跑 `npm test` + `node scripts/build-extension.js` + 基础回归，确保不破坏。

**验收标准**：
- `npm test` 通过
- `node scripts/build-extension.js` 成功生成 `extension/content/content.js`
- `node test/e2e.test.js` 通过
- 现有平台行为无变化

---

### 第二阶段：迁移现有平台适配器

**目标**：把硬编码的 `PLATFORM_OVERRIDES` 和各个平台选择器，迁移到按新接口的适配器文件中。

**具体工作**：
1. 重写 `extension/content/platforms/zhipin.js`（Boss）。
2. 重写 `extension/content/platforms/liepin.js`（猎聘）。
3. 重写 `extension/content/platforms/zhaopin.js`（智联）。
4. 新增 `extension/content/platforms/guopin.js`（国聘）。
5. 保留 `extension/content/platforms/generic.js` 作为 fallback。
6. 每个适配器实现 `detect / getPlatformInfo / getOverrides / getModuleRules / getControlStrategies / getFieldTransformers / getNotes`。

**验收标准**：
- `node test/e2e-boss.test.js` 10 场景通过
- `node test/e2e-gp.test.js` 14 场景通过
- `node test/e2e.test.js` 基础回归通过
- `npm test` 通过

---

### 第三阶段：迁移引擎内的平台特例

**目标**：把引擎里散落的 `host.includes(...)` 判断下沉到适配器，彻底移除旧 `PLATFORM_OVERRIDES`。

**迁移点**：
1. `formatCnDate` 里的 Boss `YYYY-MM` vs 猎聘/智联中文年月 → 适配器 `transformers.date`。
2. `fillForm` 里的 `isSplitContent = host.includes('zhipin.com')` → 适配器 `controlStrategies.textarea = 'split'`。
3. 国聘 `detectGpDialog` 的模块标题列表 → 适配器 `getModuleRules`。
4. `fillBossDegree` 等 Boss 特例 → 适配器 `transformers.degree`。
5. 引擎中的 `RESUME_PAGE_RULES` → 由适配器 `getPlatformInfo().host` 动态生成。
6. 删除旧的 `PLATFORM_OVERRIDES`。

**验收标准**：
- 全部 E2E 测试重新跑一遍并通过
- 引擎中不再出现硬编码的平台 host 判断
- `npm test` 通过

---

### 第四阶段：验证"低成本接入"（chn / gkld）

**目标**：验证新平台只需写适配器 + 更新 manifest host 权限即可接入。

**实际执行情况**（2026-08-21 骨架版 commit 42de329 + 写真实 commit 344263c + 雪藏决策）：

- **范围**：只做了 chn，**gkld 经评估不需要做**（用户决策）。
- **chn 写真实 selector（commit 344263c）**：用户提供 chenergy.json cookies 后跑了 `probe-chenergy*.js` 三个补充脚本，写入 `getOverrides()` 17 个真实 selector（教育/工作/家庭/资格证书/自我评价 5 模块）+ `defaultModules` 扩展到 5 模块。
- **chn 真站手测反馈（2026-08-21）**：发现 `'2023.07 - 2025.09'` 整段填到 `#sdate` 起始日期框（`splitPeriod` 拆日期逻辑未生效或 chn 的 sdate 不在 fillRepeatedSection 的 period 拆分管线）。**用户决策暂停 chn 真站手测**。
- **chn 当前状态：雪藏（数据保留，代码不动）**：
  - `extension/content/platforms/chn.js`：写真实 selector 全部保留，注释明确标注"当前阶段雪藏"
  - `test/probes/chn.json`：写真实 10 模块 68 字段全部保留
  - commit 344263c 保留（不撤回，花了时间的产出）
  - **chn 不在 `npm test` / adapter-smoke / e2e 回归范围**（e2e-boss / gp / extension 不依赖 chn）
- **雪藏原因（2026-08-21 用户决策）**：chn 是央企/校招网站，跟 Boss/猎聘/智联/国聘（私营招聘）业务形态完全不同——
  - 无"项目经历"模块（私营招聘的标准模块）
  - profile 类有 30+ 字段，其中大量中文枚举（政治面貌/籍贯/民族/婚否 等）CV 没存
  - 字段语义差异大（chn 跟 Boss 的"业绩"语义完全不同）
  - **chn 不是"低成本接入"的典型代表**——它是"新业务模型"，不是"加一个平台适配器"
- **未来若用户决定正式接入 chn**：基于现有数据继续，**不要把它当成"加一个平台适配器"对待**——chn 需要适配器业务模型重新设计（可能需要 profile 字段中文枚举映射、cn 特有模块门控等）。
- **manifest host 权限**：`https://zhaopin.chnenergy.com.cn/*` 仍保留（manifest 改了回滚成本低，且 chn 真要接入时省事）。
- **`test/adapter-smoke.test.js`**：保留，5 平台（zhipin/liepin/zhaopin/guopin/chn）+ generic 全部接口 OK。chn smoke test 跟其它 4 个平台一起跑，但**e2e 测试不包含 chn**。
- **顺带修复 Phase 4 bug**：Phase 4 commit `4428efb` 声称"host 正则收紧为精确匹配"，但**只改了 getPlatformInfo().host，未改 detect 函数内的 inline 正则**。导致 liepin / zhaopin / guopin 仍误匹配 www 子域（如 `/zhaopin\.com/.test('www.zhaopin.com')` = true）。Phase 4 冒烟测试误匹配负例直接发现，修复方式：5 个适配器 detect() 统一复用 `getPlatformInfo().host` 作唯一来源，避免双源不一致。
- **类似项目借鉴（2026-08-21 用户决策）**：用户认为当前阶段从 GitHub 找类似项目（form-autofill / resume-bot / 浏览器自动化填充类）借鉴**值得做**。后续可能基于借鉴结果决定架构调整。chn 雪藏不影响借鉴工作。

**具体工作**（更新版，按用户 2026-08-21 决策）：
1. ~~写真实 selector 到 chn.js~~ ✅ 已完成（commit 344263c）
2. ~~写真实 probe 数据到 test/probes/chn.json~~ ✅ 已完成
3. ~~chn 真站手测~~ ⚠️ 已发现日期问题（commit 后用户决策暂停）
4. chn 当前阶段不纳入回归范围；类似项目借鉴待用户后续决策
5. gkld 经评估不需要做

**验收标准**：
- chn / gkld 的适配器文件存在且接口规范 ✅（chn 完成；gkld 不做）
- `npm test` 通过 ✅
- 本地填充测试能正确识别字段并写入（不点保存）— chn 真站手测发现日期问题，chn 雪藏
- 类似项目借鉴决策（待定）

---

### 第五阶段：接入牛客网 ✅ 已完成（2026-08-21~22, 含 fillRichText 探索）

**目标**：按 SOP 完整走一遍新网站接入流程，作为新流程的首个案例。

**具体工作**：
1. ~~写 `test/probe-archive/probe-niuke.js`~~ → 改为 CDP 探针 `test/cdp-nowcoder-modules.js`（用户 Chrome 实例 + cookies 注入）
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

## 第三阶段实际执行情况（2026-08-21 落地）

第三阶段共 5 个 commit,按 Phase 1 → 5 顺序,每个 commit 后跑全量 e2e:

| Phase | commit | 关键改动 |
|---|---|---|
| 1 | `f51beca` | user.js 新增 `getPlatformConfig(adapter)` 聚合函数(每个方法 typeof 守卫 + 默认值);`formatCnDate` 删除 `host.includes('zhipin.com')` 分支,改为读 `config.transformers.date`;4 个适配器各自声明 `date` |
| 2 | `22a2c7a` | zhipin.js 新增导出 `fillCompositeDegree`(只依赖标准 DOM API);`fillBossDegree` 整函数从 user.js 删(33 行);`isSplitContent` 改为读 `config.controlStrategies.textarea === 'split'`;`platform-adapter-iife.js` SLOTS 列表同步加 `fillCompositeDegree`(踩坑记录:SLOTS 是白名单,新增导出函数必须同步) |
| 3 | `247725e` | guopin.js 新增导出 `detectEditSection`(70 行 `detectGpDialog` 整函数外置,内部分解为 `GP_MODULE_TITLES` 数据 + `CLASS_SECTION_PATTERNS` 数据 + 算法);`isGp` 改为读 adapter 能力 `typeof adapter.detectEditSection === 'function'` |
| 4 | `4428efb` | 4 个适配器 `getPlatformInfo()` 加 `resumePath: RegExp` 字段;liepin/zhaopin/guopin 的 host 正则收紧为精确匹配(`/c\.liepin\.com/` 等);user.js 删 `RESUME_PAGE_RULES` 数组,`collectResumePageRules()` 遍历非 generic 适配器收集并缓存;`init()` 包 `setTimeout(0)` 让适配器 IIFE 先注册(踩坑:首次同步调用时 PlatformRegistry.candidates 仍为空) |
| 5 | (本次) | 删除 `const PLATFORM_OVERRIDES = {}` 整块;`getPlatformOverride` 简化,直接走 `lookupAdapterOverride`;删除 `scripts/diff-platform-overrides.js`(第三阶段完成即退役,grep 验证替代) |

**关键踩坑**:
1. **SLOTS 列表白名单**(Phase 2):platform-adapter-iife.js 的 SLOTS 是适配器对外导出白名单,新增导出函数必须同步加 — 否则 iife 注入的 `__adapter` 对象上看不到该函数,typeof 检查误判为 not function
2. **init() 调用时机**(Phase 4):user.js IIFE 末尾同步调 `init()` 时,末尾的适配器 IIFE 块还未执行,`PlatformRegistry.candidates` 为空 → `isResumePage()` 返回 false → 按钮不创建。修复:`setTimeout(init, 0)` 让出栈
3. **host 正则精确性**(Phase 4):原 `RESUME_PAGE_RULES` 用子串匹配(`'i.zhaopin.com'`),改为正则匹配后若不收紧,`/zhaopin\.com/` 会误匹配 `www.zhaopin.com`。修复:3 个平台 host 正则加 `i.`/`c.` 前缀

**A2 通用 click-picker/composite-select 工具 — 第四阶段后评估**:
Boss 学历组合选择器(#9)目前只在 zhipin.js 内 `fillCompositeDegree` 实现,模式是"click 打开 → 等 600ms → 找 li/div/span 选项 → click → 等 400ms → 第二个选项"。如果第四阶段接入牛客网/chn/gkld 时遇到类似组合选择器(强 antd 站点常见模式),应提取通用 `clickCompositeSelect(el, segments, options)` 工具,放在 `scripts/lib/click-composite.js` 由适配器 import 复用。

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

---

## 类似项目借鉴调研（2026-08-21）

按用户 2026-08-21 决策做借鉴调研（找 mode 不同的开源项目做对照），结论如下：

### 调研对象

- **loks666/get_jobs**（8126 stars，Java + Spring Boot + Playwright + Vue）：覆盖 Boss/前程无忧/猎聘/智联，与本项目策略范围最接近
- **vvvsrx/get_jobs**（5 stars，Python + FastAPI）：同上但用户量少
- **cuongnbms/smart-fill-extension**（2 stars，Chrome MV3 + jQuery + faker）：用 jQuery + faker 填假数据测试表单，**不是真简历投递**
- **friuns2/cdp-autofill**（1 stars）：名字误导，实际是 AI 驱动（OpenRouter + Grok-4）推断填充
- **garynks/job-app-autofill**（1 stars，Chrome MV3）：12 KB 极简扩展，通用 regex 匹配（`full[_ -]?name` 这种）

**结论**：3 个 1-2 stars 项目不值得借鉴。loks666 是唯一值得看的（8000+ stars，用户量大），但其架构（Java + Playwright 启动 Chromium）与本项目（Chrome MV3 寄生扩展）根本不同。

### 调研的具体技术点

**loks666 平台代码组织**（src/main/java/com/getjobs/worker/）：

```
boss/      Boss.java (52K) + BossConfig.java + Locators.java (3K)
liepin/    Liepin.java (28K) + LiepinConfig.java + Locators.java (881B)
job51/     Job51.java (38K) + Job51Config.java          ← 无 Locators.java
zhilian/   ZhiLian.java (25K) + ZhilianConfig.java     ← 无 Locators.java
```

- **每个平台一个目录**（含 Locators.java + Config.java + 主逻辑）
- **Locators.java 集中 selector**（仅 Boss/liepin 有，job51/zhilian 直接 inline）
- **CSS selector + xpath 混合**
- **无平台配置文件**（selector 全部硬编码 Java 源码里）

**与本项目对比**：

| 维度 | 我们 | loks666 |
|---|---|---|
| 形态 | Chrome MV3 扩展寄生 | Java 桌面应用启动 Chromium |
| Selector 维护 | `platforms/<name>.js` 单文件按 7 方法分类 | `Locators.java` 单文件按页面区域分类 |
| 配置 vs 代码 | selector 在 `getOverrides()`（代码） | selector 在 `Locators.java`（代码） |
| 平台代码组织 | 一文件 = 一平台 | 一目录 = 一平台 |

**结论**：loks666 4 平台架构不一致（3 种结构），不如我们第三阶段 `PlatformAdapter` 7 方法结构化。

### 借鉴价值判断

| 借鉴方向 | 价值 | 原因 |
|---|---|---|
| Locators.java 单独文件 | **低** | 我们的 `platforms/<name>.js` 已经结构化（100-180 行），再抽反而过度 |
| 按页面区域分类 selector | **低（未来）** | 我们当前只填编辑页，按字段 key 分类够用；未来支持聊天/详情页时才有价值 |
| CSS + xpath 混合 | **中（未来）** | 一些场景（国聘 `-fe-1601-customization` 动态后缀）CSS 不好表达，可加 `xpath` 字段 |
| 用户自定义 selector 覆盖 | **中（未来）** | 让用户在不修改引擎的情况下覆盖适配器 selector |

**直接借鉴结论**：**我们的 `PlatformAdapter` 7 方法设计比 loks666 更结构化**。本次调研证实了第三阶段决策正确。

### Boss 反爬：loks666 怎么处理的（关键发现）

**问题**：loks666 做 Boss 自动投递，Boss 的 warlock 反爬极严。他怎么过的？

**答案**：**他没过**。他用 Playwright 启动 Chromium + **避开 Boss 主页** + 走 API 拦截：

- `page.navigate("https://www.zhipin.com/web/geek/chat")` — 打开聊天页（但实际不用）
- `page.navigate(url)` 直接访问 **搜索结果页 URL**（带关键词、城市码）
- **不访问 Boss 主页**（warlock 在主页检测 Playwright 痕迹）
- 在 `attachJobDetailResponseListener()` 里 **拦截 XHR 响应**（`processJobDetailJsonAndInsert(body)`）—— 直接读后端 JSON 数据
- `anti-detection.js` 是 `addInitScript`，**只在 `location.origin === "https://www.zhipin.com"` 时执行**，做 console.toString + Function.prototype.toString 劫持

**anti-detection.js 实际效果**：
- 它只针对**间接检测**（防止 DevTools 检测、CDP 考察包装函数）
- **不针对 Boss 主反爬**（warlock 直接检测 navigator.webdriver、CDP 痕迹等）
- 对 Boss 真站反爬**不太有效**—— loks666 实际是避开主页走 API

**与本项目对比**：

| 维度 | 我们 | loks666 |
|---|---|---|
| 启动浏览器 | **不启动**（用户真实浏览器） | Playwright 启动（自带痕迹） |
| Boss 主页 | **不访问**（用户在真站手动） | **不访问**（避开） |
| Boss 搜索 | **不访问**（用户手动搜） | **避开走 API** |
| 真站反爬 | **0 痕迹**（无自动化） | 中等痕迹（Playwright/CDP） |

**结论**：我们对 Boss 没反爬问题，**因为我们不自动化浏览器**。loks666 有反爬问题，**但他用避开而非对抗**。两边都不真正过 warlock。

### Boss 真站 console / DevTools 检测（2026-08-21 用户新发现）

**用户反馈**：Boss 直聘对 F12 / 浏览器开发者工具的检测**极其严格**。在 Boss 相关页面打开 console（DevTools），会**立刻重定向到 about:blank**。

**这个发现的潜在价值**：

- loks666 的 anti-detection.js 只针对 `console.log` 输出过滤（防止 DevTools 检测 console 行为）
- **Boss 真实检测范围更大**：F12/console 打开本身就被检测（不是检测 console 输出，是检测 DevTools 工具）
- **如果能绕过 DevTools 检测**，自动填充工作的**链路更完整**：
  - 当前：boss e2e 必须用离线 DOM 夹具（真站会被 warlock 重定向）
  - 未来：真站也能跑自动化填充测试（避免 about:blank 重定向）

**绕过 DevTools 检测的可能方向**（待评估，未实现）：

1. **检测目标**：DevTools 打开后 `window.outerHeight - window.innerHeight` 变化、debugger 语句被触发、`console.log` 调用栈深度、performance API
2. **绕过思路**：
   - 用 CDP `Network.setBlockedURLs` 拦截 warlock 检测脚本（Playwright 路径）
   - 重写 `outerWidth/innerWidth/console.log` 等 API（anti-detection.js 思路，但需更完整）
   - 给 Boss 主页添加 URL 参数绕过检测（如果存在）
3. **本项目视角**：
   - 我们是 Chrome MV3 扩展，**DevTools 打开不归我们管**（用户自己操作）
   - **但如果用户开了 DevTools，扩展的 content script 仍在 Boss 页面跑**——Boss 检测到 DevTools 后整页重定向 about:blank，**扩展也跟着死**
   - **绕过思路**：扩展 content script 在 `MutationObserver` 检测到 body 内容变化为 about:blank 时，**自动恢复 Boss 页面**（不太可行，因为浏览器已经导航走了）
   - **更现实思路**：**让用户在**"隐身窗口"**（无 DevTools 打开）下使用扩展，但这要求用户行为改变，**UX 不友好**

**当前建议**（2026-08-21）：
- **不立即做** Boss F12/console 检测绕过（绕过成本高、UX 不友好）
- boss e2e 继续用离线 DOM 夹具（test/dom/boss/）—— 已验证 10 场景
- **如果未来手动验证表明扩展在真站 DevTools 关闭状态下工作良好**，再考虑是否值得研究 DevTools 检测绕过
- **保留调研结论在本文件**，作为后续决策参考

### 借鉴调研总结

| 决策 | 结论 |
|---|---|
| 是否借鉴 loks666 架构 | **不** —— 架构根本不同 |
| 是否借鉴 loks666 Locators 模式 | **不** —— 我们的 7 方法更好 |
| 是否借鉴 anti-detection.js | **不**（Playwright 路径专属） |
| 是否研究 Boss DevTools 检测绕过 | **暂不**（成本高/UX 不友好，boss e2e 用离线夹具够用） |
| 是否加 `xpath` 字段到 `getOverrides()` | **未来**（等真有场景） |
| 是否加"用户自定义 selector 覆盖" | **未来**（等用户提需求） |

**这次调研的本质**：**确认我们的第三阶段决策正确**（平台适配器接口、引擎平台无关、渐进式迁移），**没引入新功能也没改变架构**。

### Boss DevTools 检测 MVP 验证（2026-08-21）

#### 用户新发现

**F12 / console 检测**：Boss 直聘对 DevTools 打开本身检测极其严格，**打开 DevTools 立刻跳 about:blank**。用户期望绕过检测后能做更好的自动填充工作（从离线 DOM 夹具升级到真站）。

#### MVP 探查目标

非做"完整绕过"，而是**小 MVP 验证"绕过成本/收益"**：
1. 探查 Boss 实际用了哪些 DevTools 检测 API（console.log / outerHeight / RegExp.toString / navigator.webdriver / Debug / window.chrome.devtools）
2. 验证 loks666 `anti-detection.js` 思路能否借鉴
3. 决定是否值得做"绕过 DevTools 检测"工作

#### 探查方法

写 `test/boss-stay.js` + `test/boss-stay2.js`：
- 用 Playwright 启动 chromium + 加 zhipin-v2 cookies + 访问 jobs 页面
- 注入 hooks（借 loks666 思路：`Function.prototype.toString` 伪装 + `console.log` 过滤 + `location` 重定向拦截）
- 监听所有跳转 + 关键 API 调用 + WAF 请求

#### 关键发现

**Warlock 检测的不是 DevTools，是 Chromium 自动化痕迹**：

| 探查场景 | 期望 | 实际 |
|---|---|---|
| Playwright headless + zhipin-v2 cookies + jobs URL | 加载成功 | **3 秒内跳 about:blank** |
| hooks 注入 location.href 拦截 | 拦截重定向 | `Cannot redefine property: href` — Boss **先于我们的 hooks 跑**，锁死了 location.href |
| console.log 钩子 | 拦截日志 | Boss 加载后页面就 about:blank，**hooks 实际没运行** |
| 模拟 resize / console.trace 触发 DevTools | 触发检测 | 页面已 about:blank，**无法触发** |

#### 关键结论

1. **Boss 自动化痕迹检测在 hooks 加载之前就完成**（即使 hooks 抢先加载，warlock 的 location.href 锁定是 race condition 失败）
2. **loks666 的 anti-detection.js 思路不够用** —— 它主要防 Playwright/Chromium 痕迹（`navigator.webdriver` / `Function.prototype.toString` 伪装），但对 Boss 实际的检测链路不构成有效防御
3. **绕过 DevTools 检测是次要问题** —— 我们的项目架构（Chrome MV3 寄生扩展）**不依赖 DevTools 打开、不启动 Chromium、不走自动化**，所以**没有 WarLock 探查的入口**

#### 决策与结论

**不做"Boss DevTools 检测绕过"工作**。理由：

1. **架构不需要**：我们是 Chrome MV3 扩展，content script 寄生在用户的真实浏览器，**不启动 Chromium、不自动化**，Warlock 探查逻辑跟我们无关
2. **绕过成本高**：
   - 必须绕过 warlock 在 hooks 加载之前的检测（race condition 失败）
   - 得绕过 location.href 锁定（前面 loks666 也没解决）
   - 得绕过 navigator.webdriver / Debug / window.chrome.devtools 等多重检测
3. **绕过收益低**：
   - boss e2e 已用离线 DOM 夹具（test/dom/boss/）覆盖 10 场景
   - 真站使用：用户浏览器不开 DevTools 时，扩展正常运行；开了 DevTools 跳 about:blank 后，**扩展只在该页面失效**，不影响其它页面
4. **loks666 也没真正过 warlock** —— 他用 Playwright 启动 Chromium + 避开主页 + 走 API 拦截，**本质是"避开"而非"对抗"**

**未来触发的时机**（如果重新评估）：
- 用户提出"扩展需要支持在 DevTools 打开状态下调试"—— 再调研绕过成本
- 用户提出"真站自动化测试"—— 评估用 loks666 风格（避开主页 + API 拦截）
- 第三方绕路工具出现（puppeteer-extra-plugin-stealth 的等价物）—— 评估集成

#### 报告产物

- `test/boss-detect-probe.js` - 已知有 race condition（location.href 锁定），保留作为参考
- `test/boss-stay.js` / `test/boss-stay2.js` - keep-alive 模式参考

**这次探查本身的价值**：**避免了 5-10 小时的"绕过实现"投入**（基于"绕过成本高/收益低"结论），同时 loks666 调研的"他的 anti-detection.js 不够用"也通过这次实际验证得到证实。
