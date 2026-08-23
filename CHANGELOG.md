# Changelog

本项目所有重要变更记录于此。

## [Unreleased]

### 修订(SGCC 错误结论更正 + 接入扩展主路径计划, 2026-08-23)

- **实测推翻"SGCC 后台标签页无法被常规扩展借用"**: 通过 CDP attach 到用户 Chrome 中已打开的 SGCC 简历页(`https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html`)跑了 8 项实测(`test/verify-sgcc-extension-possible.js` 240 行 + `test/sgcc-extension-feasibility.json` 输出)。结论: **SGCC 当前是单页应用**(`window === window.top`,无 iframe 嵌套),content script 注入、DOM 注入、`<script>` 注入、DOM 修改 + input 事件、MutationObserver、长驻 timer(3 秒跑 5/6 次)全部正常,无 sandboxed iframe、无 opener 校验、无 CSP meta,URL 不会被切到 `about:blank`。**扩展技术层面完全可以借用 SGCC 后台标签页**。commit `22964f2`。
- **文档修订**: `README.md` §目标平台 / §国家电网招聘平台(SGCC)、`docs/PLATFORM_RULES.md` §1 背景 / §9 升级计划、`docs/PLATFORM_RULES_ROADMAP.md` §SGCC 特殊实现 段、`AGENTS.md` §项目概述中关于 SGCC 的描述全部按实测结论修订;每处修订都加了"来源 / 实测 / 依据"三栏对照表,避免后续读者再被旧结论误导。
- **新增 `docs/SGCC_ADAPTER_PLAN.md`**: SGCC 接入扩展主路径的完整计划文档——前置可行性验证、6 阶段实施路线图、风险与回滚方案、决策矩阵。计划把 SGCC 从"独立 CDP 脚本"逐步迁移到"通用引擎驱动的 7 方法适配器 + 主路径 UI",保留 CDP 路径作为可选入口。

### 新增(牛客网简历 zhiyeapp.com 支持, 第五阶段 — 3 个 commit + fillRichText 探索 7 个 commit)

- **schema/labels/fields/matrix 加 nowcoder 平台**: 43 个 schema key 的 x-platforms 加 nowcoder,labels.json 补 43 条别名 + 新增 award.name "奖学金名称" 别名,profile.expectCities/expectSalary 新增 nowcoder 平台。`scripts/build-matrix.js` PLATFORMS 列表加 `['nowcoder', '牛客']`,docs/PLATFORM_FIELDS.md 7 个表格区间自动多出"牛客"列。`test/labels-json.test.js` KNOWN_PLATFORMS 加 nowcoder。`npm test` 4 个测试全绿。commit `f18e75b`。
- **第七平台适配器 nowcoder.js**: `extension/content/platforms/nowcoder.js`(156 行),实现 7 方法接口 + `getPlatformInfo().host = /(?:^|\.)zhiyeapp\.com$/` + `resumePath = /^\/cv\/edit/`(只匹配编辑页)。selector 靠 `.module.{key}` 收窄 + placeholder 定位(zhiyeapp 的 input 无 id/name);控制策略 datepicker/select 都 manual(element-plus 需点开 dropdown,直接写 input.value 不生效)。`extension/manifest.json` 加 `https://www.zhiyeapp.com/*` host 权限。`platforms.config.json` 加 nowcoder 条目(UUID 暂硬编码,后续改成 profile 注入)。`test/adapter-smoke.test.js` 加 nowcoder 7 方法 + detect 测试 + 误匹配检查。**真站手测待用户验证**(getNotes 列了 13 条手测要点)。commit `819cff2`。
- **CDP 探针脚本 + probe 数据**: `test/cdp-nowcoder-modules.js`(通过 CDP 连接用户 Chrome + hover 模块卡片 + mouse.click 触发 inline edit + dump 卡片内 form-item)+ `test/cdp-nowcoder-probe.js`(早期 UUID 探测)+ `test/probes/nowcoder.json`(7 模块 52 字段,probe.js 兼容格式)+ `test/probes/nowcoder-cdp-modules.json`(dump 过程数据)+ `test/probes/nowcoder-cdp.json`(init dump)。**CDP 协议兼容性踩坑**: Chrome 151 默认 CDP 1.3 与 Playwright 1.49 握手挂在 capability negotiation;解法 `--remote-debugging-protocol-version=1.2`。commit `be0c0c4`。
- **关键发现 — zhiyeapp 用 element-plus inline edit**(不是 dialog 弹窗):点"编辑"按钮后 `.module` 卡片整体进入编辑态,"取消"按钮还原。dump 不依赖 dialog wrapper,直接读卡片内 input/textarea/select。
- **关键发现 — 探针遇到"知页简历"授权弹窗**:首次进入简历编辑页会弹"授权同步知页简历数据至牛客"确认框,用户手动同意后下次不再出现(cookies 状态持久化)。
- **isGp 误判修复**(engine `cv-autofill.user.js`):原来用 `detectEditSection` 判定 `isGp`,牛客也导出此方法导致误走 GP 分支。改为 `getPlatformInfo()?.name === '国聘'` 精确判定;else 分支补上 `projectRole` 字段。commit `8f815eb`。
- **fillRichText TinyMCE 写入探索**(5 次尝试):zhiyeapp 项目/工作经历"详细内容"用 TinyMCE v6,MV3 content script 隔离世界无法访问 `window.tinymce`。依次尝试:①直接调用(隔离世界不可见) ②`document.defaultView` (同上) ③`<script>` 注入+CustomEvent 桥接(CSP 拦截) ④`chrome.scripting.executeScript({world:'MAIN'})` (chrome.tabs 在 content script 不可用) ⑤**iframe DOM 直接操作(成功)**。最终方案:content script 共享 DOM,直接访问同源 iframe 的 `contentDocument.body.innerHTML`。commit `8f815eb`/`468fc58`/`ed893e1`。
- **表单校验 focus 尝试**:fillRichText 末尾添加 `el.focus()→input→change→blur` 事件序列,未能解决 Vue/element-plus 表单校验 dirty 状态检测。已知遗留问题:填充后需手动点击 textarea 才能保存(P2,见 `docs/KNOWN_ISSUES.md` #12)。commit `cae7d9c`。

### 变更(2026-08-21 功能决策,用户拍板 — Boss DevTools 检测绕过调研)

- **结论:不做绕过**。理由见 `docs/PLATFORM_RULES_ROADMAP.md §Boss DevTools 检测 MVP 验证`。摘要:
  1. 绕过成本高:loks666/get_jobs 的 anti-detection.js(109 行)只能"打补丁"——`Function.prototype.toString`伪装 + `console.log`对象过滤。但 Warlock 检测时机早于 hooks 安装(location.href race condition),伪装方案无效。
  2. 架构不需要:CV Auto-Fill 引擎作为 MV3 扩展 content script 寄生在用户真实浏览器内,已通过"非自动化实例"的最严格检测(用户本人操作)。
  3. 已有离线夹具兜底:`test/e2e-boss.test.js` 用 SingleFile 保存的离线 DOM 跑 10 场景,真实 e2e 回归不阻塞。
- **MVP 验证脚本**: `test/probe-archive/boss-detect-probe.js`(200+ 行),实际验证结论"location.href 在 domcontentloaded 后已切到 about:blank,warlock 抢在脚本运行前"。commit `9139e79`。

### 文档(2026-08-21 调研 + chn 状态 + ROADMAP 同步)

- **借鉴调研**(commit `d937337`):5 个 GitHub 项目评估,结论只有 [loks666/get_jobs](https://github.com/loks666/get_jobs)(8126 stars)值得借鉴,但 Java + Playwright 架构与本项目 Node + MV3 不兼容。记录在 `docs/PLATFORM_RULES_ROADMAP.md §借鉴调研`。
- **chn 雪藏状态同步**(commit `ec8446c`):用户决策 chn(央企/校招)跟项目"私营招聘"业务模型不匹配。`chn.js` 写真实 selector 和 `test/probes/chn.json` 真实数据保留,不在回归范围。AGENTS.md 注意事项加 chn 雪藏说明。
- **ROADMAP 第五阶段状态更新**: Phase 1-5 推进到 §五(牛客网接入)已完成 3 个 commit;§四 chn 雪藏状态写明。

### 新增(国家电网招聘平台 SGCC 支持)

- **SGCC 字段探测**: `test/probe-archive/probe-sgcc.js` 通过 CDP WebSocket 直连专用浏览器,读取 `resumeWrite.html` 13 个模块共 88 个字段结构(不采值),输出**标准格式** `test/probes/sgcc.json`(platform/modules/fields),可直接被 `suggest-fields.js` 消费。
- **SGCC 字段映射工作流打通**: `node scripts/suggest-fields.js sgcc` 跑通,80 字段命中/76 个不同 key,零 ❓ 未知 label;新增字段通过 `--apply` 自动同步 schema/labels.json。
- **SGCC 一键填充**: `scripts/fill-sgcc.js` 通过 CDP 操作已登录页面,覆盖 基本信息/联系方式/教育经历/主要家庭成员/外语能力/计算机能力/资格证书/主要社会实践/学术成果-论文/学术成果-科研/获奖情况/其他情况说明;字段定位优先走 `schema/labels.json` 的 sgcc 别名,平台特异覆盖集中在 `resolveFieldOverride`;通用值写入复用新抽的 `scripts/lib/value-setter.js`。
- **通用值写入器**: `scripts/lib/value-setter.js`,支持 text/textarea、select、radio/checkbox、datepicker;不处理字段定位,不静默上传文件。
- **Schema 扩展 SGCC 字段集**: 新增 section 类型 `computer`/`socialPractice`/`paper`/`research`;扩展 `family`/`language`/`certificate`/`award` item;`profile` 新增 `idCard`/`workStartDate`/`studentStatusCode`/`health`/`height`/`weight`/`landline`/`zipCode`/`attachments`/`remarks`;`education` 新增 `researchDirection`/`thesisTitle`(合并 boss+sgcc)/`diplomaNumber`/`degreeCertNumber`/`gaokaoScore`/`gpa`/`cultivationUnit`。生成 `fields.json` 178 字段。
- **`scripts/build-fields.js`**: SECTION_DEFS 增加 `computer`/`socialPractice`/`paper`/`research`。
- **`scripts/suggest-fields.js`**: SECTION_DEFS 增加 `computer`/`socialPractice`/`paper`/`research`,支持 SGCC 新 section 的 section 内消歧。
- **`test/labels-json.test.js`**: 已知平台集合加入 `sgcc`。
- **`platforms.config.json` 加 `sgcc` 条目**: 标记为 archived 复杂平台,使用专用 probe/fill 脚本。
- **示例 CV**: `test/fixtures/cv-sample.json` 更新为含 SGCC 全模块示例数据。
- **架构差距文档**: `docs/SGCC_ARCHITECTURE_GAP.md` 记录 SGCC 与项目既有工作流的差异及重构方向。

### 变更(2026-08-20 功能决策,用户拍板)

六项功能调整,逐条决策与理由:

1. **按钮文案**:不再叫「自动填充简历」。自动填充开关关(默认)时显示「手动填充简历」;开时显示「自动填充·已开启」,按钮仍可点击重填。popup 切换开关即时刷新(chrome.storage.onChanged)
2. **DOM 解析日志**:关键决策点全打 `console.log('[CV Auto-Fill]', ...)`(fillForm 入口/mode、detectFields 匹配汇总、选段结果、整段保护命中、字段匹配得分、setValue 失败的元素身份);报告面板底部提示去控制台看日志。定位线上填错不再靠猜
3. **安全行为只在自动填充生效(行为反转)**:`fillForm(cv, mode)`,按钮=manual、面板监听=auto。手动模式下:清上轮标绿、已有不同内容直接覆盖(报告注"已覆盖: 旧值")、跳过整段绑定保护、全部已存在时按选中段覆盖填入。理由:用户场景"填错了换一段重填填不上"。自动模式行为不变。两模式共有的防填错安全网保留(checkbox 不参与文本匹配、antd 只读日期不写字、setValue 失败必报、永不自动提交)
4. **URL 过滤**:只在在线简历页显示按钮和自动填充(`RESUME_PAGE_RULES`:Boss `/web/geek/resume`、猎聘 `/resume`、智联 `i.zhaopin.com/resume`、国聘 `c.iguopin.com/resume`);同域名其它页面不显示。SPA pushState/replaceState/popstate 监听路由切换。manifest matches 保持域名级(SPA 需要 content script 常驻)
5. **全平台只填 教育/工作/项目 三模块**:fillForm 的 profile 映射块(姓名/邮箱/电话/籍贯/性别/生日/工作年限/头衔/github/自我介绍)整组删除,猎聘 selfAssess override 同步删除;其它模块(基本信息/求职意向/证书/荣誉/家庭成员/自我评价)一律标黄留人工,之后有需要再做
6. **选段重填可用**:配合 #3,拨选段箭头换段后点按钮即可覆盖重填(此前被占用保护挡住)

连带修复:**position 规则加 avoid 负向词**("期望")——profile 停填后"期望职位"框(expectPosition)与工作经历职位同分 100,DOM 靠前抢走了 position 值(e2e 基础回归实测暴露);matchScore 新增 `avoid` 机制(命中 -60)

### 重构(2026-08-21 PLATFORM_RULES 第二/三阶段)

按 `docs/PLATFORM_RULES_ROADMAP.md` 落地平台规则层改造,**第一/二/三阶段合计 9 个 commit**。引擎 `prototype/cv-autofill.user.js` 净减约 100 行,平台规则全部外置到 `extension/content/platforms/*.js`;`user.js` 中不再有任何代码层面的 `host.includes(...)` 平台判断(grep 验证 8 处命中全为注释和文档说明)。

#### 新增 — 第二阶段(平台适配器迁移)

- **`scripts/lib/platform-adapter-iife.js`**(新模块):把 ESM 适配器文件(`.js`)包成 IIFE 字符串,供 `scripts/build-extension.js` 和 `test/e2e-*.test.js` 共享。ESM → IIFE 转换:剥 `export function` 关键字,generic 必须排最后(否则 `detect()` 永远返回 true 抢占第一命中位)。SLOTS 列表 = 9 个白名单 (`detect` / `getOverrides` / `getNotes` / `getPlatformInfo` / `getModuleRules` / `getControlStrategies` / `getFieldTransformers` / `fillCompositeDegree` / `detectEditSection`),**新增适配器方法必须同步加**(踩坑记录见 ROADMAP)。
- **用户脚本暴露 `registerPlatformAdapter`**: `window.__cvAutofill.registerPlatformAdapter` 暴露,让 e2e 测试通过 `eval(USERSCRIPT + ADAPTER_IIFE)` 注入适配器(e2e 测试直接读 `user.js` 原文件不走 build,需手动注入)。
- **4 个平台适配器迁移**(`extension/content/platforms/{zhipin,liepin,zhaopin,guopin}.js`):selector 事实源从 user.js `PLATFORM_OVERRIDES` 迁出;每个适配器实现 7 方法(`detect` / `getOverrides` / `getNotes` / `getPlatformInfo` / `getModuleRules` / `getControlStrategies` / `getFieldTransformers`),第三阶段消费。
  - **zhipin.js** 重写:11 条 selector 与 user.js 旧值完全一致;补 `fillCompositeDegree` 异步方法(Boss 学历"本科 / 全日制"组合选择器 #9)。
  - **liepin.js** 按 section 分组:`getOverrides()` 返回 `{ education: { ... }, experience: { ... } }`,引擎 `lookupAdapterOverride` 按 section 命中(适配猎聘特有 editType URL 参数语义)。
  - **zhaopin.js**:2 条 override(智联项目面板容器级覆盖,带 `.project-exp-edit-wrapper` 限定)。
  - **guopin.js**:1 条 override(`degree: '#education'` 学历框消歧);其它字段靠编辑区门控 + 容器内扫描。
  - 推测 selector(Boss 9 / 猎聘 32 / 智联 20+ 个)迁移时即清理,适配器只放事实。
- **`scripts/diff-platform-overrides.js`**(后续 Phase 5 已删):对比 user.js PLATFORM_OVERRIDES 与适配器 getOverrides() 的差异,作为迁移完成的验收工具(第二阶段末一次性工具,第三阶段完成退役)。
- **测试适配器注入**: 4 个 e2e 测试文件(`e2e-boss` / `e2e-gp` / `e2e-liepin` / `e2e-zhaopin`)全部加 `buildAdapterIIFE` 注入,e2e 测试本身不再依赖 user.js 内嵌的事实源。

#### 变更 — 第三阶段(引擎平台无关化,5 个 Phase)

- **Phase 1 — `getPlatformConfig(adapter)` 聚合函数**: user.js 新增,聚合适配器 7 方法为 `{ platform, overrides, notes, moduleRules, controlStrategies, transformers }` 规范化对象;每个字段 `typeof` 守卫 + 安全默认值,generic.js(只 3 方法)调用不抛错。`formatCnDate` 删除 `host.includes('zhipin.com')` 分支,改为读 `config.transformers.date(year, month)`;fallback 中文年月保持原"猎聘/智联/其它"路径。4 个适配器各自声明 `date` 转换。
- **Phase 2 — `fillBossDegree` 外置 + `isSplitContent` 下沉**: zhipin.js 导出 `fillCompositeDegree(el, degree, degreeType)`,只依赖标准 DOM API(`click` + `MouseEvent` + `setTimeout` + `querySelectorAll`),不调 user.js IIFE 内部 `dbg` / `setNativeValue` — 适配器代码在 IIFE 外注入,作用域隔离。user.js `fillBossDegree` 整函数删除(33 行);特例分支触发改为读 `config.controlStrategies.compositeSelect && typeof adapter.fillCompositeDegree === 'function'`。`isSplitContent` 从 `host.includes('zhipin.com')` 改为读 `config.controlStrategies.textarea === 'split'`(zhipin.js 设 `'split'`,其它不设)。
- **Phase 3 — `detectGpDialog` 外置到 guopin.js**: 整函数(70 行)外置,内部分解为 `GP_MODULE_TITLES` 数据 + `CLASS_SECTION_PATTERNS` 数据 + `detectEditSection()` 算法。`isGp` 从 `host.includes('iguopin')` 改为读 `adapter.detectEditSection !== undefined`。
- **Phase 4 — `RESUME_PAGE_RULES` 动态化 + 缓存**: 4 个适配器 `getPlatformInfo()` 加 `resumePath: RegExp` 字段;liepin / zhaopin / guopin 的 host 正则收紧为精确匹配(`/c\.liepin\.com/` / `/i\.zhaopin\.com/` / `/c\.iguopin\.com/`,与原 `RESUME_PAGE_RULES` 子串键一致,排除 www 误匹配);zhipin 保留 `/zhipin\.com/`(原 host key 为 `'zhipin.com'`,www/m 子域均覆盖)。user.js 删 `RESUME_PAGE_RULES` 数组,`collectResumePageRules()` 遍历 `PlatformRegistry.candidates` 非 generic 适配器收集并缓存到 `resumePageRulesCache`(首次调用构建);generic.js 不声明 `resumePath`,自然不在规则列表(决策 L)。`init()` 调用包 `setTimeout(0)` 让适配器 IIFE 先注册(踩坑:首次同步调用时 `PlatformRegistry.candidates` 仍为空)。
- **Phase 5 — 清理**: 删除 `const PLATFORM_OVERRIDES = {}` 整块(已空对象,事实源全部在适配器);`getPlatformOverride(key, section)` 简化,直接 `getPlatformAdapter().getOverrides()` → `lookupAdapterOverride`,函数签名保留作为"通用 selector 查询入口"语义抽象;删除 `scripts/diff-platform-overrides.js`(第三阶段完成即退役,grep 验证替代)。

#### 文档

- **`docs/PLATFORM_RULES_ROADMAP.md`** 追加"第三阶段实际执行情况"段:5 commit 摘要表 + 3 个关键踩坑(SLOTS 白名单 / init 时机 / host 正则精确性)+ A2 通用 click-picker / composite-select 工具第四阶段后评估备注。
- **`AGENTS.md`** 加入 git(原本是入口文档但未跟踪):项目概述、技术栈、目录结构、单一事实源规则、构建与测试命令、字段治理流程、平台适配器开发入口(详见 AGENTS.md 内"目录结构与代码组织"和"常见修改入口"两节)。

#### 踩坑记录(详细见 ROADMAP)

1. **SLOTS 列表白名单**: platform-adapter-iife.js 的 SLOTS 是 iife 注入白名单,新增适配器导出方法必须同步加,否则 `__adapter.methodName` 是 undefined,`typeof` 检查误判为"未实现"。
2. **init() 调用时机**: user.js IIFE 末尾同步调 `init()` 时,适配器 IIFE 块还未执行,`PlatformRegistry.candidates` 为空,`isResumePage()` 返回 false,按钮不创建。修复 `setTimeout(init, 0)` 让出栈。
3. **host 正则精确性**: 原 `RESUME_PAGE_RULES` 用子串匹配(`'i.zhaopin.com'`),改为正则匹配后若不收紧,`/zhaopin\.com/` 会误匹配 `www.zhaopin.com`。3 个平台 host 加 `i.` / `c.` 前缀。

#### 验收

- `npm test` 4/4 通过(数据链: fields-json / labels-json / build-matrix / suggest-fields)
- 本地 e2e: basic + boss(10) + gp(14) + extension + auto-fill + popup 全过
- 真实站点回归(e2e-zhaopin / e2e-liepin)需 test/cookies/ 有效登录态,猎聘 IP 封控可能整组跳过
- 第三阶段后 `user.js` 中无任何代码层面的 `host.includes(...)` 平台判断(grep 验证)

#### 下一步

- **第四阶段(chn / gkld 低成本接入验证)**: 基于 `feature/platform-adapter-refactor` 开新分支,写 `platforms/{chn,gkld}.js`,manifest 加 host 权限,验证"只需写适配器 + 更新 manifest"目标。
- **第五阶段(牛客网接入)**: 完整 SOP 演练,作为新流程首例。`scripts/probe-archive/probe-niuke.js` → `npm run suggest niuke` → 适配器 → e2e → 用户真站验证。
- **A2 通用 click-picker / composite-select 工具提取**(ROADMAP 备注): 第四阶段评估,若牛客网 / chn / gkld 遇到类似组合选择器,提取通用工具到 `scripts/lib/click-composite.js`,Boss `fillCompositeDegree` 实现可作模板。

### 修复(国聘真站验证,2026-08-20)

- **弹层形态纠正**:真站点"添加/编辑"不是弹层,是模块内联展开的 `.edit-section.<模块key>-edit-section`;页面上的 `.ant-modal` 只是"确定退出编辑吗"确认框。`detectGpDialog()` 改为优先识别可见内联编辑区(类名映射 work_experience→experience 等),保留弹层候选+结构化兜底
- **company 静默消失**:工作编辑区 `#block_company`("对这家公司隐藏我的信息"checkbox)id 含 company 得分 130 压过真 `company_name`(100),setValue 打到 checkbox 静默失败。修:best-score 匹配跳过 checkbox/radio/file;setValue 失败一律进 skipped(原静默吞)
- **antd 日期框假成功**:gp 日期是 `.ant-picker`/`ant-input-affix-wrapper-readonly` 包裹的只读控件,原生写值组件层不认(报 filled 保存时丢)。修:此类控件不写字,报"日期控件为只读选择器,请手动点选"。不能用 readOnly 判断(Boss 日期框也 readonly 但写入有效)
- **splitPeriod "至今"误杀 start**:"2026-08 - 至今" 不切分,整段含"至今"被 formatCnDate 判 null → start/end 全丢报 "start/end setValue failed"。修:先剥离"至今"再解析;页面无"至今"勾选框时补 skipped 提示(原静默)

### 新增(国聘填充支持)

- **扩展支持国聘(iguopin.com)**:只填 教育/工作实习/项目 三个模块(用户决策,其余标黄不填)。
  - **模块门控 + 容器收窄**:gp 是单页 SPA,9 模块共享 /resume,无 editType 可门控;且模块间 id 撞名(家庭成员 `#name/#birthdate/#company_name`)。`detectGpDialog()` 识别当前编辑区模块,profile 映射在 gp 整站跳过,`detectFields`/`fillRepeatedSection`/`panelBoundToOther`/`highlightUnknown` 全部加容器参数收窄到编辑区内
  - 项目弹层三框:介绍←summary、角色←role、职责←highlights("项目职责"别名);"项目成果"框无数据留黄
  - manifest 加 `*.iguopin.com`;`test/e2e-gp.test.js` 11 场景(合成夹具结构照抄 test/probes/gp.json):三弹层填充/家庭成员防串(#3 回归)/无弹层不填/占用保护/多段匹配/拒绝背景容器/内联编辑区/真站 bug 回归
  - `test/verify-gp-live.js`:真站 CDP 验证脚本(裸 WebSocket 直连 localhost:9222,绕过 Playwright connectOverCDP 对 Edge 的握手超时);只点添加/编辑,填完一律放弃修改退出,数据不落库
- **PLATFORM_FIELDS.md 补国聘列**:build-matrix PLATFORMS +gp、新增 award 表格区间(六、荣誉奖励,gp 独有);家庭成员表改 国能/国聘 双平台

### 修复(v2 同步遗留)

- **splitPeriod 破折号日期误切**:v2 resume 用 `2025-08` 格式,旧正则在日期内部的 `-` 上切开 → start/end 全 null 静默丢失;"分隔符后必须跟 4 位年份"才切。影响所有平台的 period 填充
- **fillRepeatedSection 通用匹配改最高分优先**(原是"DOM 第一个过 30 分"):gp 教育弹层"专业分类"排在"专业名称"前,同分先到先得会填错框;degree 同名冲突(学历框 id=`education` vs 学位细分 id=`degree-fe-*` 被 /degree/i 抢)用 gp override `#education` 消歧
- major placeholders 加"请选择专业名称"、projectAchievements placeholders 加"项目职责"(label 文本会把 placeholder 关键词也命中,+30 分差能压过同窗近似字段)

### 变更(schema v2 同步)

- **对接 cv 项目 schema v2**(契约 `cv/docs/SCHEMA_V2.md`,schemaVersion 2026-08-19):
  - `schema/cv-superset.schema.json`:`period` 拆 `startDate`/`endDate`(experience/education/projects/training;endDate 省略=至今)、`certificate.period`→单点 `date`、`achievements`→`highlights`、`skillTags`→`tags`、`profile.experience`→`workYears`、`expectJobs` 去 wrap1 数组包装、`degreeType`/`jobStatus` 改存码、删 `profile.timeline` 僵尸字段;courses/campus 字符串改数组
  - **`profile.location` 语义修正**:超集里它一直是平台事实"现居地"(boss/liepin/zhaopin),cv v1 的同名键实为籍贯——v2 后籍贯归 `nativePlace`,location 保留为纯平台字段(cv 不存储,YAGNI)
  - `labels.json` 锁步改键;period 对框共享 label(在职时间/起止时间/项目时间/培训时间/就读年月)按撞车规则归 startDate,endDate 只留 结束时间/至今/毕业时间
  - 引擎 `normalizeCv`:v2 主读 + v1 双读兼容;startDate/endDate 合成 period 复用现有日期拆分管线;新增 CODE_LABELS 码→中文映射(与 cv config.js 一致,degreeType/jobStatus);籍贯只填籍贯框,停填"现居地"
  - 生成 `fields.json` v2026-08-19(109 字段)已 vendor 进 cv 仓库,`fields-sync.mjs` 252 项对账通过

### 新增

- **多段经历填充(#5,用户指出的大头)**:
  - `pickEntry`:按 公司+职位/学校+专业/项目名 识别页面已有条目,自动填"CV 有而页面没有"的第一段;全已存在则整段报告跳过
  - **提前快照数据源**(96d3dc5):Boss 是内联编辑,点开面板后该段已存列表从 DOM 消失——填充瞬间扫页面永远扫不到。改为面板未开时 MutationObserver 持续快照主页文本(内存 + sessionStorage 双层,后者覆盖猎聘主页→editType 跨导航),填充时读 快照∪当前文本
  - **占用保护**:非空输入框一律不覆盖——同值报"已是该值,未改动",异值进 skipped;radio/checkbox 不参与(value 是固有属性)
  - **面板绑定检查**:编辑面板身份框+内容框已有≠CV 选中段的内容 → 整段跳过,防止把下一段串进旧条目(智联编辑面板公司/职位是自定义组件读不到 value,只看身份框会漏)
  - **手动选段箭头**(69ae53a):悬浮按钮上方选段条,工作/教育/项目多段各一行 ‹ › 切换,实时显示当前将填段;默认=自动选段结果,拨过即手动指定(蓝字),sessionStorage 持久。定位:自动选段不智能时的用户补救通道
  - 有值但全场找不到输入框的字段报 skipped,不静默丢(如 Boss 教育时间段仅年份选择器)
- **真实站点回归测试**(需 cookies):`test/e2e-zhaopin.test.js`(智联工作/项目)、`test/e2e-liepin.test.js`(猎聘三模块,直达 editType URL 避开逐个点编辑按钮触发的滑块)
- `docs/KNOWN_ISSUES.md`:三平台真实页面实测问题清单(11 个,P0-P3 分级)及修复状态

### 修复(2026-08-18 实测问题修复轮,均进 5444311)

- **#1 猎聘日期垃圾值**:日期控件写入后回读校验,出现 Invalid/凌晨 类垃圾 → 清空并进失败报告(填错不如不填)
- **#2/#3 猎聘跨模块串扰**:editType 独立模块页整组跳过 profile 映射(姓名不再进项目页 #name、工作年限不再进教育页 #experience);projectName 规则去掉裸 `/^name$/`
- **#4 Boss 内容/业绩合并错误**:Boss 拆框(工作内容←summary、业绩←achievements),猎聘/智联保持合并一块
- **#6 Boss 项目页零填充**:projects section 进入 fillForm(Boss 6 字段拆分/其他平台 3 字段合并)
- **#8 智联项目页只填上时间**:项目面板 placeholder 无信号("必填"),改容器级覆盖选择器 + `.project-exp-edit-wrapper` 锚点门控,修复 EXPERIENCE 误填进项目搜索框
- **#9 Boss 学历组合选择器**:fillBossDegree 点开双列面板依次点"学历/学制",缺学制默认全日制(用户决策);夹具无面板 JS,真站复验待定
- **猎聘实测路线报废记录**:猎聘安全中心对 HeadlessChrome UA+IP 做行为验证(captchaPage_ip_PC),自动化实例整组被拦;猎聘后续只能用户手动验证

### 新增(字段采集自动化)

- **国聘(gp)字段抽取**(3b240e5):第六平台,体制内公共就业服务(iguopin)。单页简历 9 模块全弹层,9 模块 88 字段入 `test/probes/gp.json`;54 个 ❓ 已全部命名并入(schema v2 词汇):25 处既有 key 加 gp 别名、21 个新 key(qq/address/companyNature/reportTo/teamSize 等)、新 `award` section(荣誉奖励多条目:名称/时间/级别/等级/机构/描述),fields.json 109→130 字段,`suggest gp` 零 ❓ 零 🆕。probe 两处通用修复:弹层按钮按模块标题定位(单页多模块站点)、label 按 item 容器链逐层上爬(antd 级联 label 在 6 层外);反值泄漏收口——label 候选排除已选值展示/含控件元素,弹层转储只收打标后新增字段
- **字段采集工作流自动化(去 AI 依赖)**:加新平台从"AI 读输出归纳"变成"词典查表 + 人审 diff"。
  - `schema/labels.json`:别名词典 + 每平台事实(必填/备注/输入类型),从矩阵播种 105 keys;`_ignore` 收不收录的平台噪音字段
  - `scripts/probe.js` + `platforms.config.json`:通用 probe 取代散装脚本(配置驱动 URL/夹具列表,支持新增弹层转储);**转储只采结构不采字段值**,可提交为回归夹具(test/probes/boss.json)
  - `scripts/suggest-fields.js`:probe 转储 → 命中/🆕新平台/❓待起名/📈tier 变化四段报告;section 内优先匹配消歧(Boss "技能标签"同名两字段);"本科 / 全日制"组合选择器一对多命中;`--apply` 只做增量安全操作,新 key 永不自动创建
  - `scripts/build-matrix.js`:PLATFORM_FIELDS.md 六个表格区间(`<!-- matrix:* -->` 标记)从 schema+labels.json 生成,散文不动
  - 旧 probe 脚本 git mv 至 test/probe-archive/ 备份(liepin 动态 editId、zhaopin 双域 cookie 等特异逻辑保留可查)
- 三个新测试:labels-json(词典↔schema 一致性/label 撞车)、suggest-fields(boss 夹具全命中回归)、build-matrix(文档新鲜度 byte-diff);`npm test` 一把跑
- **tier 改为规则计算**(build-fields.js):core=≥3 平台必填/common=≥2 出现/longtail=单平台,必填性取自 labels.json;x-tier 仅作人工 override(与计算值不同会告警)。7 处历史 tier 纠偏:expectJobs→core,github/courses/projects.tags/skills.detail→common,languages 听说/读写→longtail;`experience.achievements` 保留 core override(重要性,见 schema comment)
- 顺带修 schema 三处漏标:certificate.name +chn、language.level/proficiency +boss
- **国家能源集团招聘(chn)字段抽取**:第五平台,央企校招/社招。实扫 11 个模块 URL(服务端渲染多页应用)+ 4 个新增弹层 + 社招变体。29 个新字段,含**家庭成员 family[] 全新模块**(姓名/关系/单位/职务/是否集团职工,国企背调特色)和深度个人信息组(证件号码/婚姻/身高体重/健康/紧急联系人/亲属回避/对口支援县/入党时间/籍贯)。校招/社招两套表单差异已记录。fields.json 76→105 字段。
- 探测脚本 test/probe-archive/probe-chenergy*.js(JSESSIONID 多页应用,模块=独立 URL)。
- **公考雷达(gkld)字段抽取**:第四平台,央国企/公务员/事业单位向。实扫登录态简历全页(整页内联表单)。体制内字段组 14 个新字段:examRegion/ethnicity/hukou/originPlace/specialIdentity/grassrootsProject/honors(profile)、degreeLevel(学位,与学历分离!)/majorCatalog/admissionBatch/freshGraduateStatus(education)、practitionerType/yearsText(experience,无起止日期用年限 select)、certificate.category(资格/职称拆分)。结构性差异:雷达砍掉 projects/自我评价/languages/薪资/求职意向,姓名电话邮箱账号绑定不在表单。tier 规则改为 core=≥3 平台;degreeType/politicalStatus/gender/birthDate 升 common。fields.json 62→76 字段。
- 探测脚本 test/probe-archive/probe-gkld.js / probe-gkld-dialogs.js(阿里云 WAF JS 挑战 headless 可过)。

### 变更

- schema version → 2026-08-18;title 更正为五平台
- **fields.json 接口去下游耦合(定位纠偏)**:删除 status 字段与 schema 全部 `x-status`(66 处)。"下游项目是否已吸收某字段"是下游侧知识,写进上游接口必然滞后(CV 已实现的 expectJobs/language.* 还标 proposed 即为例证)。现在 fields.json 只含平台事实(platforms + tier),吸收状态由下游自己 diff 得出,永不滞后。expectSalary/expectCities 作为平台事实回归字段全集(62 个字段)。
- **docs 去下游评估**:PLATFORM_FIELDS.md 删除"CV 状态"列与相关措辞(矩阵回归纯平台事实);CV_SCHEMA_FEEDBACK.md 加范围声明转为打分快照(评分是我们的,实现状态不跟踪)。

### 新增

- **`schema/fields.json` + `scripts/build-fields.js`**:CV 项目字段治理方案的上游接口。从 cv-superset.schema.json 拍平生成点路径字段全集(key + platforms + tier + status + version),CV 侧 vendor 拷贝即用,取代"手工转换"。状态映射 current/proposed;`merged`(已并入他字段)与 `x-platforms: []`(CV 自有)不输出。
- **`test/fields-json.test.js`**:fields.json 新鲜度测试(内存重生成 vs 已提交文件)+ 命名规则机检(与 CV fields-sync 同一条 camelCase 点路径正则)+ status 两态校验。
- schema 补 `skillItem`/`summaryItem` $defs + 顶层 `version` 字段。
- **页面内填充报告浮层**(`#cv-autofill-report`):填充结束后在页面右下角列出 已填字段/需手动处理(标黄)项/填入失败项/CV 有数据但页面无框项,替代 alert + console 明细。动机:Boss 开 DevTools 即杀标签页,console 报告在主力平台上不可见。按钮填充与自动填充两条路径都展示。

### 修复

- **e2e-extension 自动填充场景空转**:Boss 夹具自带已保存数据,锚点门控正确跳过 → 测试此前一直空转假通过。现在先清空夹具字段 + 注入后人为触发 DOM 变动,自动填充路径首次被真实测试。

### 变更

- **schema key 全量英文化**: `所在地`→`location`、`求职状态`→`jobStatus`(cv-superset.schema.json + PLATFORM_FIELDS.md). adapter(content.js / cv-autofill.user.js)迁移期双读中文老 key 兜底. 命名规则确立: schema key 一律英文 camelCase, 中文只属于平台 label/UI 展示层.
- **experience/projects `highlights`→`achievements`**: 对齐 CV canonical (CV 侧早已改名, adapter 还在读 highlights → 真实数据工作业绩丢失). schema 里原 highlights 块与 P0 提议的 achievements 块合并为单个 current/core 块; adapter + e2e 测试迁移期双读老 key 兜底.

## [0.5.0] - 2026-08-13

MV3 扩展落地，取代 userscript 成为主形态。动机：Boss 反爬要求执行层寄生在真实浏览器内，且用户反馈粘贴 JSON 的 UX 不可接受。

### 新增

- **`extension/manifest.json`**(MV3)：仅 `storage` 权限 + 三平台 host 权限，content script 自动注入
- **popup 上传流程**(`extension/popup/`)：
  - 文件选择器上传 CV JSON（取代粘贴）
  - 结构化校验：JSON 语法 → profile.name → sections[].type/items，错误中文逐条报
  - 解析预览：姓名·头衔 + 各模块条数（工作经历 × 2 等）
  - 存 `chrome.storage.local`，一次上传全站通用
- **`scripts/build-extension.js`**：从 userscript 生成 `extension/content/content.js` —— 引擎保持单一事实源，构建只做剥头 + UI 层替换（GM/prompt → chrome.storage）。**content.js 是生成物，勿手改**
- 浮动按钮点击 → 读 storage → 只填当前打开模块（锚点门控）→ alert 汇报

### 测试（4 套全绿）

- `e2e.test.js` 本地表单回归 18/18
- `e2e-boss.test.js` Boss 真实 DOM 夹具 5/5
- `e2e-extension.test.js` content script 全链路：mock storage → 点真实浮动按钮 → 填充 + alert 验证
- `e2e-popup.test.js` popup 三场景：有效 JSON 保存+预览 / 损坏 JSON 报解析失败 / 结构错误逐条报错

### UX 流程（回答"全量数据 vs 单个模块"）

上传一次完整 CV → 打开任意模块编辑页 → 点按钮只填当前模块，其他部分不动。永不自动提交。

## [0.4.0] - 2026-08-12

Boss直聘突破：离线 DOM 分析 + 本地夹具 E2E 通过（全程未触真站反爬）。

### 反爬对抗记录（为什么走离线路线）

- warlock SDK 把 Playwright 实例（headless/headful+xvfb/webdriver 补丁均无效）和 **CDP 驱动的导航**重定向到 about:blank
- 用户真实浏览器手动打开会触发 `_security_check` 挑战页（风险评分制，非二元封禁）
- F12、Ctrl+S 均会杀标签；SingleFile 扩展保存 DOM 成功（扩展行为不受页面 JS 管辖）

### 新增

- **Boss 三模块 DOM 夹具**（`test/dom/boss/`，SingleFile 保存，已 gitignore）：工作/教育/项目经历编辑页
- **Boss 平台覆盖选择器**：字段无 id/name，全靠独特 placeholder（公司"华品博睿"、学校"例如：北京大学"等）
- **日期处理两个泛化**：
  - YYYY-MM 格式（Boss）vs 中文年月（猎聘/智联），按 hostname 区分
  - 共用 placeholder 日期对（"选择在职时间"/"选择年月"）按 DOM 顺序分开始/结束
- **测试钩子** `window.__cvAutofillHostname`：file:// 夹具测试可强制平台身份
- **`test/e2e-boss.test.js`**：真实 DOM 夹具 E2E，5/5 通过（公司/职位/起止日期/工作内容）—— 校验含"必须是我们填的"反蒙混断言
- **API 备用通道发现**：`/wapi/zpgeek/resume/{baseinfo,workexp,eduexp,projectexp}/{query,save}.json`;baseinfo query 已用 curl+新 cookie 验证可读完整档案；其余 query 缺未知参数（200016),save 预计需 warlock 运行时签名

### Boss 表单特点（与另两站的关键差异）

- 字段零 id/name，纯 placeholder 匹配
- 日期 YYYY-MM，两框共用 placeholder
- 工作/项目均有"内容+业绩"双 textarea(3000/1000 字上限）
- 学历是"本科 / 全日制"组合选择器，纯文本填入可能不生效（已知未做）

## [0.3.0] - 2026-08-12

猎聘 workExp（最复杂模块）攻克 + "至今"checkbox 联动。

### 新增

- **搜索型 select 降级重试**：公司全称搜不到时按 `全称 → 去括号 → 前 6 字品牌前缀` 依次重试；匹配始终以"去括号全称"为严标准，缩短查询后仅接受唯一选项兜底。实测"乾岳驭空低空飞行科技有限责任公司（内蒙古）"经前缀"乾岳驭空低空"命中
- **"至今"checkbox 联动**：period 原文含"至今"时勾选至今 checkbox 而非留空结束时间；已勾选则报告"已勾选"不重复点击
- **内联面板锚点门控**：智联等无 URL 参数的站点，按可见锚点字段（公司名称/学校名称/项目名称）推断当前打开的模块，只填对应 section

### 修复

- **教育经历误填工作面板**：无门控时 `education[0].period.end` 会把毕业时间填进工作面板的"离职时间"框（真误填，已被锚点门控根除）
- 单段 period（如"2023.09"无结束）不再误触至今勾选 —— 以原文是否含"至今"为准

### 端到端验证（真实登录页面，未提交保存）

- **猎聘 workExp 5/5**：公司（降级重试命中）/职位/起止时间/职责业绩 ✓
- **智联 work-experience + 至今 5/5**：公司/职位/开始时间/至今 checkbox（检测到已勾选）/工作描述 ✓
- 本地 E2E 回归 18/18 通过

### 踩坑记录

- iview 的 checkbox 文本在**祖父节点** innerText 上（`<label><span><input></span>至今</label>`），getFieldText 需放宽一层
- 智联编辑面板会带着已保存数据的初始状态（至今已勾选），checkbox 操作前必须先读 `checked`

## [0.2.0] - 2026-08-12

antd Select 攻克 + 双平台端到端填充验证通过。

### 新增

- **antd Select 虚拟下拉通用填充** (`fillAntSelect`)：
  - 搜索型（AutoComplete，如公司/学校/专业）：focus → 清空重置搜索状态 → 输入触发服务端搜索 → 轮询选项 → 点击匹配项
  - readOnly 静态型（如学历）：mousedown 打开 → 匹配静态选项
  - 选项不匹配时持续轮询（旧搜索结果会短暂残留），超时 8s
- **时间段拆分填充**：`"2023.09 - 2025.07"` 自动拆为 `2023年09月` / `2025年07月` 分别填开始/结束框；"至今" 返回 null（对应 checkbox，暂不处理）
- **平台覆盖选择器** (`PLATFORM_OVERRIDES`)：按 host + editType 直接命中 rc_select_* 等零文本信号字段；MV3 迁移时由 platforms/*.js 取代
- **模块页门控**：猎聘 eduExp 页只填 education、workExp 页只填 experience（否则 experience 会抢走日期框）

### 端到端验证（真实登录页面，未提交保存）

- **猎聘 eduExp 5/5**：河套学院（搜索型 select）、物联网工程、本科（静态 select）、2023年09月/2025年07月 ✓
- **智联 work-experience 5/5**：公司名称、职位名称、在职时间起止、工作描述（~3000 字）✓ —— 纯通用打分匹配，无需覆盖
- 本地 E2E 回归 18/18 通过

### 踩坑记录

- antd Select 的 mousedown 会**关掉**已打开的下拉：搜索型绝对不能 dispatch mousedown，只能靠输入事件触发搜索
- 第一次搜索后组件状态被"污染"，必须清空 + input 事件重置再输入新词，否则新搜索不触发
- "请输入学校名称" 包含"入学"二字 —— 日期框识别正则必须同时要求"时间/日期"字样

### 已知未做

- 猎聘保存按钮不点击，填充后下拉面板可能保持展开（截图时可见，无实际影响）
- 智联公司名称填充后 DOM 被 React 重渲染，绿色填充标记丢失（值为真，仅样式）
- 猎聘"所属行业"下拉（选项为固定分类树，CV 数据无直接对应）
- "实习经历"checkbox 推断（CV 数据未标注是否实习，默认不勾）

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
