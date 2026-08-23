# SGCC 接入扩展主路径计划

> **目标**: 把国家电网招聘平台(zhaopin.sgcc.com.cn)从独立 CDP 脚本(`scripts/fill-sgcc.js`)逐步迁移到扩展主路径(7 方法适配器 + `prototype/cv-autofill.user.js` 通用引擎 + 悬浮按钮 UI),保留 CDP 路径作为可选入口。
>
> **优先级**: 中(不影响当前 SGCC 填充可用性,只是把"独立技术栈"收敛到主路径)
>
> **预计工作量**: 6 阶段,每阶段独立可发布,共约 6-8 天专门工作(含真站手测)
>
> **状态**: 📋 计划阶段,等待用户决策

---

## 一、前置可行性验证(已完成)

2026-08-23 通过 CDP 实测验证了"SGCC 后台标签页无法被常规扩展借用"这一旧结论**不成立**。详见 `scripts/probe/sgcc-feasibility.js`(240 行) 和 `test/sgcc-extension-feasibility.json`(本地工作目录)。

### 实测结论摘要

| 验证项 | 实测结果 |
|---|---|
| JS 上下文完整 | ✅ `document.readyState=complete`,31 个 body 子元素 |
| DOM 注入 | ✅ 成功创建 + read back 找到 |
| `<script>` 注入 | ✅ inline script 不被拦截 |
| DOM 修改 + input 事件 | ✅ input.value 被改 + dispatch + 回读 = 新值 |
| MutationObserver 可用 | ✅ |
| 长驻 timer(3 秒) | ✅ 跑了 5/6 次,marker 未被清 |
| URL 没变 | ✅ 没切 `about:blank`(不像 Boss/F12) |
| 反调试 | ✅ 无 iframe / 无 opener / 无 sandboxed iframe / 无 CSP meta |
| Frame 嵌套 | ✅ `window === window.top`,顶层窗口 |
| 同源 fetch | ✅ 200 OK,credentials 正常 |

**结论**: SGCC 当前是单页应用,**content script 可以注入、可以读写 DOM、可以长驻 timer、不被杀标签页**。技术层面零阻碍。

---

## 二、SGCC 的特殊性盘点

为什么这个迁移不像牛客网接入那么直接?盘点 SGCC 跟项目其它 7 个已接入平台的具体差异:

### 2.1 业务模型差异(最大障碍)

| 维度 | SGCC | 项目其它平台(Boss/猎聘/智联/国聘/牛客) |
|---|---|---|
| 字段数 | **88** | 17-54 |
| 模块数 | **13** | 3-5 |
| 模块类型 | profile / contact / education / family / language / computer / certificate / socialPractice / paper / research / award / attachments / remarks | education / experience / projects + profile |
| 业务场景 | 央企校招 | 私营招聘 |
| 必填字段数 | **~50** | 5-15 |
| 央企特有字段 | 身份证/学籍验证码/健康/参军/高考成绩/学分/委培单位/科研论文 | 无 |
| 简历前序流程 | **先选单位**(国网北京/国网信通/国网电商等 80+ 单位) | 直接进入简历页 |

### 2.2 技术栈差异(可克服)

| 维度 | SGCC | 项目其它平台 |
|---|---|---|
| UI 框架 | 自研 SPA + My97 DatePicker | antd / iview / element-plus / rc_select |
| 日期控件 | `id="dp..."`(动态生成) / `id="maxdatepicker"` / `id="mindatepicker"` | antd `.ant-picker`(只读) / placeholder |
| File input | 6 个 | 1-3 个 |
| 多段经历 | 每模块"添加 N 条"型 | 快照+选段箭头型 |
| 字段 id/name | 多数缺失,靠 placeholder | id/name 跟 placeholder 都有 |
| 表单分组 | 13 个独立 `<div class="row">` 块 | 单页滚动或弹层 |

### 2.3 当前 CDP 路径的投入保护

如果走"接入扩展主路径"路线,以下已有代码**不能扔掉**(可作为参考实现 / 回归对照):

| 文件 | 行数 | 价值 |
|---|---|---|
| `scripts/fill-sgcc.js` | 561 | CDP 客户端 + 自定义 fillEngine,可作为对照参考 |
| `scripts/lib/value-setter.js` | 118 | 通用 DOM 值写入器,扩展主路径的引擎内已有等价实现;**两份重复代码可考虑统一** |
| `scripts/probe/archive/probe-sgcc.js` | 309 | 标准格式 probe,可继续用 |
| `test/probes/sgcc.json` | 889 | 88 字段结构(本地工作目录),可作为适配器 override 数据源 |
| `test/fixtures/cv-sample.json` | (部分) | SGCC 全模块示例数据(本地工作目录),可作为测试输入 |

---

## 三、6 阶段实施路线图

> **每阶段独立可发布**——即使中间阶段停顿,主分支仍可工作。
> **每阶段结束后跑全量回归**(`npm test` + 现有 7 个平台的 e2e)。
> **回滚成本低**: 任何阶段产出的适配器都可单独 revert,不污染其它平台。

### 阶段 1:基础设施(0.5 天)

**目标**: 把 manifest 准备好,适配器脚手架到位。

**步骤**:
1. `extension/manifest.json` 加 SGCC host 权限:
   ```json
   "host_permissions": [
     ...现有,
     "https://zhaopin.sgcc.com.cn/*"
   ],
   "content_scripts.matches": [
     ...现有,
     "https://zhaopin.sgcc.com.cn/*"
   ]
   ```
2. 新建 `extension/content/platforms/sgcc.js` 骨架,导出 7 方法 + 占位实现
3. `scripts/lib/platform-adapter-iife.js` 的 SLOTS 不需要改(7 方法已在白名单)
4. `platforms.config.json` 加 sgcc 条目标注 `archived: false`(移除 archived 标记)
5. `scripts/validate/adapter-smoke.js` EXPECTED_PLATFORMS 加 sgcc

**验收**:
- `npm test` 4/4 通过
- `node scripts/validate/adapter-smoke.js` 通过(7 方法接口契约 OK,detect 命中 www.zhaopin.sgcc.com.cn)
- 加载扩展后,Chrome 扩展页面能看到 SGCC host 权限

**风险**: 低。无运行时行为变化,纯注册。

### 阶段 2:URL 过滤 + 简历页识别(1 天)

**目标**: 引擎能识别 SGCC 在线简历页 URL,只在该页注入按钮。

**前置调研**:
- SGCC 简历填写页:`https://zhaopin.sgcc.com.cn/sgcchr/static/resumeWrite.html`
- 单位选择页:`https://zhaopin.sgcc.com.cn/sgcchr/static/...`(待实测确认)
- 登录页:`https://zhaopin.sgcc.com.cn/...`

**步骤**:
1. `sgcc.js` 的 `getPlatformInfo()` 完善:
   ```js
   return {
     name: '国家电网招聘平台',
     host: /(?:^|\.)zhaopin\.sgcc\.com\.cn$/,
     supportAutoFill: true,
     defaultModules: ['profile', 'contact', 'education', 'family', ...],
     resumePath: /\/sgcchr\/static\/resumeWrite/,
   };
   ```
2. 引擎自动消费 `resumePath` —— `isResumePage()` 已支持动态收集,无需改 user.js
3. **关键决策点**: SGCC 单位选择页是否也注入按钮?默认不注入(只在简历填写页注入),如需要可在 adapter 加扩展方法

**验收**:
- Chrome 加载扩展 → 打开 SGCC 登录页/单位选择页 → 按钮**不出现**
- Chrome 加载扩展 → 打开 `resumeWrite.html` → 按钮**出现**
- Chrome 控制台看到 `[CV Auto-Fill] SGCC 适配器命中`

**风险**: 中。需要用户在真站确认 resumePath 正则。

### 阶段 3:模块门控 + 占位填充(1.5 天)

**目标**: SGCC 简历页的 13 个模块都能被识别,空字段能被命中但不写入(等阶段 4 接入 value-setter)。

**步骤**:
1. `sgcc.js` 的 `getModuleRules()` 完整定义 13 个模块:
   ```js
   return {
     profile: { title: '基本信息', section: 'profile', isDialog: false },
     contact: { title: '联系方式', section: 'profile', isDialog: false },
     education: { title: '教育经历', section: 'education', isDialog: false, entryMarker: { field: 'school' } },
     family: { title: '主要家庭成员', section: 'family', isDialog: false, entryMarker: { field: 'name' } },
     language: { title: '外语能力', section: 'language', isDialog: false },
     computer: { title: '计算机能力', section: 'computer', isDialog: false },
     certificate: { title: '资格证书', section: 'certificate', isDialog: false },
     socialPractice: { title: '主要社会实践/工作经历', section: 'socialPractice', isDialog: false, entryMarker: { field: 'company' } },
     paper: { title: '学术成果-论文', section: 'paper', isDialog: false },
     research: { title: '学术成果-科研', section: 'research', isDialog: false },
     award: { title: '获奖情况', section: 'award', isDialog: false },
     // attachments / remarks 不填(策略:manual)
   };
   ```
2. `getOverrides()` 暂时返回 `{}`,靠 FIELD_RULES + labels.json 通用匹配
3. `getFieldTransformers()` 不实现(用 fallback)
4. 用户真站手测 13 模块: 点按钮 → 报告面板显示哪些字段被命中 / 哪些未匹配 → 用 `[CV Auto-Fill]` 日志诊断

**验收**:
- 13 个模块标题都能在页面里找到
- `report.skipped` 中"未找到匹配输入框"的字段都是合理的(比如附件上传、备注等非结构化字段)
- `report.filled` 中至少 60+ 字段能命中(基于现有 FIELD_RULES + labels)

**风险**: 高。这是第一阶段需要真站验证的,如果有字段未被 labels.json 覆盖,需要手动补。

### 阶段 4:selector 覆盖 + 特殊控件(2 天)

**目标**: 把 sgcc.json 里的 88 字段映射到 selector,处理日期 / select / radio 等特殊控件。

**步骤**:
1. `getOverrides()` 填充真实 selector,基于 sgcc.json 数据:
   ```js
   return {
     // 基本信息
     name: { selector: '.row input[name="name"]' },
     idCard: { selector: '.row input[placeholder="请填写有效证件号"]' },
     // 日期(动态生成的 dp* id,需用 placeholder 定位)
     birthDate: { selector: '.row input[placeholder="请选择"]:has(+ label:contains("出生日期"))' },
     // ... 等等
   };
   ```
2. `getControlStrategies()`:
   ```js
   return {
     datepicker: 'click-picker',  // SGCC 是 My97 DatePicker,需点开日历面板选日期
     select: 'native',             // SGCC 没看到复杂 select
     radio: 'native',              // 健康/参军情况是标准 radio
     textarea: 'native',
   };
   ```
3. 新增平台特异方法 `fillDatePicker(el, year, month)`:
   - 点击 input 触发 My97 日历面板
   - 在面板里点选年份/月份/日期
   - 关闭面板 + 验证 input.value

**验收**:
- 13 模块的 88 字段中,至少 80 个能被正确匹配并写入(剩余 ~8 个:6 file + 1 备注 + 1 已存在内容)
- 日期控件通过点选日历写入,而非 setter 假成功
- 报告面板零错误(填入失败项全部是合理的"控件特殊")

**风险**: 高。日期点选需要真站反复调试。

### 阶段 5:多段经历 + 选段(1.5 天)

**目标**: SGCC 的多段经历(家庭成员 / 教育经历 / 外语能力 / 计算机能力 / 资格证书 / 工作经历 / 论文 / 科研 / 获奖)都能正确处理"已存在条目 + 手动选段"。

**步骤**:
1. 引擎层 `fillRepeatedSection` 已支持 `entryMarker` 模式,无需改 user.js
2. `getModuleRules()` 的 `entryMarker` 字段按 sgcc.json 实际数据补全:
   - education: `school`
   - family: `name`
   - language: `language`
   - certificate: `name`
   - socialPractice: `company`
   - paper: `title`
   - research: `title`
   - award: `name`
3. 真站手测:每添加一条新条目,扩展能识别已有条目并填充下一条;选段箭头可手动切换

**验收**:
- CV 有 N 段教育经历,页面已存 M 段 → 自动填充剩余 N-M 段(无重复)
- 手动拨选段箭头 → 报告面板显示选中段索引

**风险**: 中。`entryMarker` 模式跟 Boss 直聘有差异,需要适配。

### 阶段 6:决策点 + 退役 fill-sgcc.js(1 天)

**目标**: 用户决策 SGCC 是 100% 走扩展主路径,还是双轨(扩展 + CDP 都可用)。

**决策矩阵**:

| 选项 | 描述 | 优点 | 缺点 |
|---|---|---|---|
| **A. 全量切主路径** | 删 fill-sgcc.js + value-sgger.js,SGCC 只走扩展 | 架构统一,代码少 700 行 | 失去 CDP 真站回放能力,新平台调试变难 |
| **B. 双轨保留** | 扩展适配器为主,fill-sgcc.js 作为 e2e 回归工具 | 扩展是默认形态,CDP 作为兜底 | 两份代码维护 |
| **C. value-setter 库化** | 把 scripts/lib/value-setter.js 抽到 scripts/lib/,扩展主路径也复用 | 引擎和 CDP 共享值写入底层 | 需要改引擎 setValue 实现 |

**默认建议**: 选项 B(双轨保留)——理由:
1. `value-setter.js` 是有用的通用工具,可以独立留在 `scripts/lib/`,扩展主路径不需要复用(因为引擎已有等价实现)
2. `fill-sgcc.js` 可以重命名为 `e2e-sgcc-cdp.js`,作为 SGCC 自动化 e2e 工具,而不是用户手动跑的填充脚本
3. 扩展是默认形态,符合用户场景("填错了换段重填填不上"决策#3)
4. 后续若需要把 CDP 路径彻底退役,只需删 1 个文件

**验收**:
- 用户在简历页默认用扩展(悬浮按钮)填充
- 高级用户/开发仍可用 `node scripts/fill-sgcc.js --cv=...` 走 CDP
- `npm test` 全过
- `node scripts/validate/adapter-smoke.js` 全过
- 真站手测报告:13 模块 / 88 字段全部可填,无 P0/P1 问题

**风险**: 取决于用户决策。选项 B 风险最低。

---

## 四、风险与回滚方案

### 4.1 风险矩阵

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| SGCC 页面改版,selectors 失效 | 高 | 中 | `getOverrides()` 集中维护,改一处即可;有 sgcc.json 兜底 |
| 日期控件(My97)无法点开 | 中 | 高 | 阶段 4 验证,失败时策略改为 manual(标黄提示用户手点) |
| 多段经历选段逻辑不兼容 | 中 | 中 | 引擎 fillRepeatedSection 已支持,可 fallback 到手动模式 |
| SGCC 反爬监控发现扩展注入 | 低 | 高 | 不修改 SGCC 已有登录态,只读写用户自己的简历;最差情况 fallback 到 CDP 路径 |
| SGCC 字段超出 schema 范围 | 中 | 低 | schema v2 已支持 SGCC 全字段集(178 字段),增量字段加进 schema + labels 即可 |

### 4.2 回滚方案

**单阶段回滚**: 每个阶段产出的 commit 都独立,可用 `git revert <commit>` 回退,不污染其它阶段。

**整体回滚**:
1. `git revert` 所有 sgcc 相关 commit
2. `extension/manifest.json` 移除 SGCC host 权限
3. `extension/content/platforms/sgcc.js` 删除
4. `npm test` 验证通过
5. 用户继续走 CDP 路径(`node scripts/fill-sgcc.js`)

回滚后状态 = 当前 main 状态,SGCC 仍可用,只是没有扩展形态。

---

## 五、与现有平台的兼容性

### 5.1 引擎侧改动

**预估: 0 行**。

理由:
- 引擎已支持动态适配器收集(`isResumePage()` / `getPlatformAdapter()` / `getPlatformConfig()`)
- 引擎已有 FIELD_RULES / normalizeCv / fillForm / setValue / matchScore 等通用能力
- 引擎已有 entryMarker 多段处理逻辑
- 引擎的占位/保护/选段 UI 都已可用

唯一可能需要加的是 SGCC 特有的 `fillDatePicker(el, year, month)`,但这个走适配器导出 + SLOTS 白名单,不污染引擎。

### 5.2 schema / labels 改动

**预估: 0-2 行**。

理由:
- schema v2 已支持 SGCC 全字段集(178 字段,见 `schema/cv-superset.schema.json`)
- labels.json 已有 sgcc 别名(80 字段命中)
- 增量字段(如 SGCC 改版新增的字段)按现有流程补即可

### 5.3 测试改动

**预估**:
- `scripts/validate/adapter-smoke.js` 加 sgcc(5 行)
- 新增 `scripts/e2e/sgcc-extension.js`(待评估:是否能采 SGCC 离线 DOM 夹具? SGCC 改版后夹具可能很快过期)

---

## 六、待用户决策

### 决策 1: 是否启动这个计划?

| 选项 | 含义 |
|---|---|
| **A. 启动** | 按 6 阶段路线图执行,预计 6-8 天 |
| **B. 部分启动** | 只做阶段 1-2(基础设施 + URL 过滤),不进入实际填充;为未来留口子 |
| **C. 不启动** | 维持 CDP 路径,只在文档里标注"未来可接入扩展" |
| **D. 选项 C 工程化** | 把 scripts/lib/value-setter.js 抽到 scripts/lib/ 共用,不接入扩展 |

**默认建议**: 选项 A(分阶段渐进推进,跟 Boss/猎聘/智联/国聘/牛客网保持同一架构)

### 决策 2: 阶段 6 退役策略?

| 选项 | 含义 |
|---|---|
| **A. 双轨保留** | 扩展为主,CDP 作为 e2e 工具(默认) |
| **B. 退役 CDP** | 只保留扩展路径 |
| **C. 退役扩展** | 只保留 CDP 路径(违背决策 1 选 A 的初衷) |

**默认建议**: 选项 A

### 决策 3: 阶段 4 日期控件策略?

| 选项 | 含义 |
|---|---|
| **A. click-picker** | 点开 My97 日历面板点选(完整体验) |
| **B. manual** | 不写字,标黄提示用户手点(安全但体验差) |
| **C. 混合** | startDate/endDate 用 click-picker,birthDate 用 manual |

**默认建议**: 选项 A(如果技术上可行)

---

## 七、参考材料

### 7.1 已有 SGCC 数据

- `test/probes/sgcc.json`(889 行,本地工作目录,88 字段标准格式)
- `scripts/probe/archive/probe-sgcc.js`(309 行 CDP 探针脚本)
- `scripts/fill-sgcc.js`(561 行 CDP 填充脚本)
- `scripts/lib/value-setter.js`(118 行通用值写入器)

### 7.2 验证脚本

- `scripts/probe/sgcc-feasibility.js`(240 行,CDP 实测"扩展可借用"假设)
- `test/sgcc-extension-feasibility.json`(24 行,实测输出)

### 7.3 类似平台参考

- `extension/content/platforms/nowcoder.js`(249 行,第七平台,inline edit 模式)
- `extension/content/platforms/zhipin.js`(136 行,Boss 直聘,内联编辑快照)
- `extension/content/platforms/guopin.js`(179 行,国聘,弹层+内联双模式)

### 7.4 设计文档

- `docs/PLATFORM_RULES.md`(297 行,平台适配器 7 方法接口规范)
- `docs/PLATFORM_RULES_ROADMAP.md`(199 行,5 阶段改造路线图)
- `docs/KNOWN_ISSUES.md`(128 行,实测问题清单)

---

## 八、验收基线

阶段 6 完成后,SGCC 平台应满足:

- ✅ `npm test` 4/4 通过
- ✅ `node scripts/validate/adapter-smoke.js` 全过
- ✅ SGCC 真站手测:13 模块 / 88 字段可填,无 P0/P1 错误
- ✅ SGCC 真站手测:多段经历选段正常,占用保护正常,手动/自动模式正常
- ✅ 日期 / select / radio 等特殊控件正常写入
- ✅ `git log --diff-filter=A -- "extension/content/platforms/sgcc.js"` 提交记录清晰
- ✅ CHANGELOG.md / AGENTS.md / README.md 同步更新
- ✅ fill-sgcc.js 按决策保留为 e2e 工具或退役

---

## 九、相关 commit 计划

每个阶段产出 1 个 commit,标题建议:

```
阶段1: feat: SGCC 平台适配器脚手架 (manifest + smoke test 注册)
阶段2: feat: SGCC URL 过滤 + 简历页识别
阶段3: feat: SGCC 13 模块门控 + 占位填充 (无 selector 覆盖)
阶段4: feat: SGCC selector 覆盖 + 日期控件点选
阶段5: feat: SGCC 多段经历 + 选段逻辑
阶段6: refactor: SGCC 退役 fill-sgcc.js (按决策保留/删除)
```

每阶段 commit 末尾加 `Co-Authored-By: ...` 标注用户决策来源。
