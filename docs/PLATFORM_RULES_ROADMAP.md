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

### 第五阶段：接入牛客网

**目标**：按 SOP 完整走一遍新网站接入流程，作为新流程的首个案例。

**具体工作**：
1. 写 `test/probe-archive/probe-niuke.js`，用用户提供的 cookies 输出 `test/probes/niuke.json`。
2. `npm run suggest niuke`，更新 `schema/labels.json`。
3. 写 `extension/content/platforms/niuke.js`。
4. 更新 `extension/manifest.json` 增加 `zhiyeapp.com`。
5. 本地 Playwright + cookies 跑自动填充（不点保存），生成报告。
6. 用户人工真站验证，迭代修复。

**验收标准**：
- 牛客网简历页教育/工作/项目三模块能正确填充
- 失败字段进入报告面板，提示用户手动处理
- 用户真站验证通过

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
2. 第四阶段 chn / gkld 验证，是否需要用户提前准备 cookies？
3. 第五阶段牛客网，cookies 文件名是否确定为 `test/cookies/nowcoder.json`？
