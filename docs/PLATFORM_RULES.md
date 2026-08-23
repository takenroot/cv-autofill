# 平台规则描述层设计文档

> 目标：把当前散落在扩展引擎里的平台特例，沉淀成可维护的"平台规则"；新网站接入时，只需按规范写一个平台适配器，不需要改动引擎核心。
>
> 状态：草案，待用户确认后落地。牛客网作为首个待执行案例放在文末，暂不实施。

---

## 1. 背景与问题

当前 `extension/content/platforms/*.js` 只暴露 `getOverrides()` 返回选择器覆盖，表达能力不足。结果：

- 国聘的 antd 弹层/内联编辑特例、智联的 hover 编辑按钮、Boss 的内联编辑快照逻辑，都直接侵入了 `prototype/cv-autofill.user.js` 引擎。
- 每加一个平台，要么改引擎，要么像 SGCC 那样保持独立技术栈。
- chn / gkld 已经有 probe 输出和字段映射，但没有填充实现，因为不知道怎么低成本接入。

> **SGCC 状态修订(2026-08-23)**: 旧版本此处写"绕过引擎自己重写一套",隐含 SGCC 是"因为引擎不通用所以必须独立"的代表案例。事实是 SGCC 是项目里**第一个按平台规则改造的标杆**(commit `6a40217` 同时落地 SGCC 整套 + PLATFORM_RULES 设计),也是目前**唯一**保持独立技术栈的平台——但原因不是引擎不可用,而是 SGCC 业务模型(13 模块 88 字段、央企业务流程)与本项目核心目标("低成本接入私营招聘网站")**不在同一轨道**。SGCC 接入扩展主路径的可行性已通过 `scripts/probe/sgcc-feasibility.js` 验证,详见 `docs/SGCC_ADAPTER_PLAN.md`。

## 2. 设计目标

1. **引擎平台无关**：引擎只负责"在指定容器内按规则写值"。
2. **平台规则自包含**：每个平台一个适配器文件，包含选择器、模块交互规则、控件策略、字段转换。
3. **技术栈相似可复用**：国聘/牛客网等 antd 站点可共用 antd 策略包。
4. **新站接入可模板化**：按 SOP 从 probe → suggest → 适配器 → 测试 → 人工验证。

## 3. 平台适配器接口规范

```ts
interface PlatformAdapter {
  // 是否匹配当前页面
  detect(): boolean;

  // 平台元信息
  getPlatformInfo(): {
    name: string;           // 显示名，如"牛客网"
    host: string;           // 域名匹配，如 /zhiyeapp\.com/
    supportAutoFill: boolean; // 是否在当前页面显示填充按钮
    defaultModules: string[]; // 默认支持的三模块：['education','experience','projects']
    resumePath?: RegExp;     // 在线简历页 URL 路径匹配（SPA 需要）
  };

  // 字段选择器覆盖 + 写入策略
  getOverrides(): Record<string, FieldOverride>;

  // 模块交互规则：怎么找到模块、怎么打开编辑区、编辑区容器在哪
  getModuleRules(): Record<string, ModuleRule>;

  // 控件处理策略
  getControlStrategies(): ControlStrategies;

  // 字段值转换：CV 值 → 平台需要的值/格式
  getFieldTransformers(): Record<string, FieldTransformer>;

  // 给维护者的备注
  getNotes(): string[];

  // === 以下为可选扩展方法（不在 7 方法基础集内，按需导出） ===

  // 富文本编辑器写入（TinyMCE/UEditor 等）。
  // 调用方：引擎 setValue 检测到 textarea 父级含富文本 class 时调用。
  // 实现要点：MV3 content script 隔离世界无法访问 window.tinymce，
  // 需通过 iframe DOM 直接操作（contentDocument.body.innerHTML）或
  // chrome.scripting.executeScript({ world: 'MAIN' }) 绕过。
  // 返回 true 表示写入成功，false 则 fallback 到 setNativeValue。
  fillRichText?(el: HTMLTextAreaElement, value: string): Promise<boolean>;

  // 编辑区识别（用于收窄 scanRoot，避免跨区域误匹配）。
  // 返回当前激活编辑的容器元素和 section 名。
  // 适用于 inline edit 平台（如国聘弹层、牛客 inline edit）。
  detectEditSection?(): { modal: Element | null; section: string | null };
}

interface FieldOverride {
  selector: string;
  strategy?: 'native' | 'antd-select' | 'antd-cascade' | 'click-picker' | 'manual';
  // 当平台把多个 CV 字段合并到一个框，或一个 CV 字段拆到多个框时使用
  merge?: string[];
  split?: { target: string; separator?: string };
}

interface ModuleRule {
  title: string;                 // 页面上的模块标题，如"教育经历"
  section: string;               // 对应 CV section，如 'education'
  addButtonSelector?: string;    // "添加"按钮
  editButtonSelector?: string;   // "编辑"按钮（某些站点 hover 才出现）
  containerSelector?: string;    // 编辑区容器
  dialogSelector?: string;       // 弹层容器
  isDialog?: boolean;            // 是否是弹层
  // 多段经历：如何识别页面上已有一条条目
  entryMarker?: {
    field: string;               // 用哪个字段识别，如 'company' / 'school'
    selector?: string;           // 已存条目里的该字段选择器
  };
}

interface ControlStrategies {
  datepicker?: 'native' | 'click-picker' | 'manual';
  select?: 'native' | 'antd' | 'cascade' | 'manual';
  checkbox?: 'native' | 'radio-group';
  textarea?: 'native' | 'merge';
}

type FieldTransformer = (cvValue: any, item: any) => string | string[];
```

## 4. 现有平台规则沉淀

### 4.1 Boss 直聘（zhipin.com）

```js
{
  platform: { name: 'Boss直聘', host: /zhipin\.com/, supportAutoFill: true },
  modules: {
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    education: { title: '教育经历', isDialog: false, entryMarker: { field: 'school' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'name' } },
  },
  controlStrategies: {
    datepicker: 'native',      // YYYY-MM 格式
    select: 'manual',          // 学历组合选择器需要点选
    textarea: 'native',
  },
  overrides: {
    company: { selector: 'input[placeholder*="华品博睿"]' },
    position: { selector: 'input[placeholder*="选择职位名称"]', strategy: 'manual' },
    workContent: { selector: 'textarea[placeholder*="新员工入职培训"]' },
    workAchievement: { selector: 'textarea[placeholder*="工作业绩"]' },
    degree: { selector: 'input[placeholder*="选择学历/学制类型"]', strategy: 'manual' },
    school: { selector: 'input[placeholder*="例如：北京大学"]' },
    major: { selector: 'input[placeholder*="例如：计算机科学与技术"]' },
    projectName: { selector: 'input[placeholder*="直聘网"]' },
    projectDesc: { selector: 'textarea[placeholder*="项目概述"]' },
    projectAchievement: { selector: 'textarea[placeholder="请填写内容"]' },
  },
  transformers: {
    degree: (cv) => {
      // CV 只有学历时，默认补"全日制"
      const [deg, type] = String(cv).split(/[\/ ]/);
      return type ? `${deg} / ${type}` : `${deg} / 全日制`;
    },
  },
  notes: [
    '内联编辑：点开编辑面板后，该段已存条目列表从 DOM 消失，必须提前快照。',
    '日期格式为 YYYY-MM。',
    '反爬 warlock 极严，只能寄生在用户真实浏览器扩展中运行。',
  ],
}
```

### 4.2 猎聘（liepin.com）

```js
{
  platform: { name: '猎聘', host: /liepin\.com/, supportAutoFill: true },
  modules: {
    education: { title: '教育经历', isDialog: false, entryMarker: { field: 'school' } },
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
  },
  controlStrategies: {
    datepicker: 'native',      // 中文年月
    select: 'antd',            // rc_select_* 虚拟下拉
  },
  overrides: {
    company: { selector: 'input[placeholder*="公司名称"]', strategy: 'antd-select' },
    position: { selector: 'input[placeholder*="职位名称"]', strategy: 'antd-select' },
    school: { selector: 'input[placeholder*="学校"]', strategy: 'antd-select' },
    degree: { selector: 'input#degree', strategy: 'antd-select' },
    eduExperience: { selector: 'textarea#experience' },
    workDuty: { selector: 'textarea#duty' },
  },
  transformers: {
    // 中文年月：2023.09 → 2023年9月
    startDate: (cv) => formatChineseYearMonth(cv),
    endDate: (cv) => formatChineseYearMonth(cv),
  },
  notes: [
    '简历编辑页 URL: ?editType=<type>&editId=<id>，editId 必填。',
    '公司/学校/职位是 antd Select 虚拟下拉，不能 native setter 填值。',
    '08-18 后 IP+UA 级封控，自动化验证路线报废，只能用户手动验证。',
  ],
}
```

### 4.3 智联招聘（zhaopin.com）

```js
{
  platform: { name: '智联招聘', host: /zhaopin\.com/, supportAutoFill: true },
  modules: {
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'name' } },
  },
  controlStrategies: {
    datepicker: 'native',      // 中文年月
    select: 'native',
  },
  overrides: {
    company: { selector: 'input[placeholder*="公司名称"]' },
    workContent: { selector: 'textarea[placeholder*="工作内容"]' },
    projectName: { selector: 'input[placeholder*="必填"]' },
    projectDesc: { selector: 'textarea[placeholder*="更完善的项目信息"]', merge: ['summary', 'highlights'] },
    school: { selector: 'input[placeholder*="学校名称"]' },
    major: { selector: 'input[placeholder*="专业名称"]' },
  },
  notes: [
    '编辑按钮默认不可见，需要 scrollIntoView 或悬停后才显示。',
    '项目描述是一个大框，CV 的项目描述+业绩需要合并填入。',
    '需要 www + i 双域 cookie。',
  ],
}
```

### 4.4 国聘（iguopin.com）

```js
{
  platform: { name: '国聘', host: /iguopin\.com/, supportAutoFill: true },
  modules: {
    education: { title: '教育经历', isDialog: true, dialogSelector: '.ant-modal-content' },
    experience: { title: '工作/实习经历', isDialog: true, dialogSelector: '.ant-modal-content' },
    projects: { title: '项目经历', isDialog: true, dialogSelector: '.ant-modal-content' },
  },
  controlStrategies: {
    datepicker: 'manual',      // antd 日期框 readonly，写不进去
    select: 'antd',
    textarea: 'native',
  },
  overrides: {
    // 国聘弹层 id 撞名严重，必须用容器内扫描 + label 匹配
    school: { selector: 'input[placeholder*="学校名称"]' },
    major: { selector: 'input[placeholder*="专业名称"]' },
    company: { selector: 'input[placeholder*="公司名称"]' },
    position: { selector: 'input[placeholder*="职位名称"]' },
    projectName: { selector: 'input[placeholder*="项目名称"]' },
  },
  notes: [
    '单页多模块，点击"添加/编辑"后内联展开或弹层；优先识别可见内联编辑区。',
    '弹层 id 跨模块撞名，不能 host 级覆盖，必须编辑区门控 + 容器内扫描。',
    'antd Select 已选值在 .ant-select-selection-item 中，input.value 读不到。',
    'antd 日期框只读，原生写值假成功，策略设为 manual。',
    'checkbox 会抢文本字段匹配，匹配时跳过 checkbox/radio/file。',
  ],
}
```

## 5. 控件策略规范

| 策略 | 适用场景 | 实现要点 |
|---|---|---|
| `native` | 普通 input/textarea/select | 原生 setter + focus/input/change/blur 事件链 |
| `antd` | antd Select 虚拟下拉 | click 打开 → 清空重输触发搜索 → 轮询匹配选项 → click 选中 |
| `antd-cascade` | antd 级联选择器 | 逐层点击，每层用文本匹配 |
| `click-picker` | 自定义 datepicker | 模拟点击打开日历面板，按年/月/日点选 |
| `manual` | 搞不定的控件 | 不写字，在报告面板标黄提示用户手动点选 |

## 6. 字段转换规范

每个平台可声明 `transformers`，在写入前把 CV 值转成平台需要的格式：

- **日期**：
  - Boss：`2023.09` → `2023-09`
  - 猎聘/智联：`2023.09` → `2023年9月`
  - 国聘/牛客网 antd：`2023-09-01` 或 `2023/09/01`
- **学历组合**：CV 只有 `本科` 时，Boss 补为 `本科 / 全日制`。
- **合并框**：智联项目描述 = `projects.summary + projects.highlights`。
- **拆分框**：Boss 工作内容/业绩分别填入 `experience.summary` 和 `experience.highlights`。

## 7. 新网站接入 SOP

1. **用户提供**：目标 URL、cookies 文件、反爬/交互说明。
2. **字段探测**：写 `scripts/probe/archive/probe-<platform>.js`，输出 `test/probes/<platform>.json`(本地工作目录)。
3. **字段映射**：`npm run suggest <platform>`，更新 `schema/labels.json`。
4. **写适配器**：`extension/content/platforms/<platform>.js`，实现第 3 节接口。
5. **本地测试**：
   - `npm test` 数据链通过。
   - 写 `scripts/e2e/<platform>.js`，能采夹具采夹具，不能采用 Playwright + cookies。
6. **用户真站验证**：收集填错/未填/需手动的字段，迭代 3-5 步。

## 8. 待执行案例：牛客网

> 暂不实施，等本设计文档确认后再落地。

- **目标页面**：`https://www.zhiyeapp.com/cv/edit?from=1&uuid=...`
- **cookies**：`test/cookies/nowcoder.json`(本地工作目录)
- **初步判断**：牛客网属于技术栈偏 antd/类antd 的表单站点，大概率可与国聘共用 antd 策略包。
- **落地步骤**：
  1. 用专用浏览器/CDP 或 Playwright 跑 probe，输出 `test/probes/niuke.json`(本地工作目录)。
  2. suggest 映射字段，更新 schema。
  3. 写 `extension/content/platforms/niuke.js`，重点覆盖教育/工作/项目三模块。
  4. 用 Playwright + cookies 跑自动填充（不点保存），生成报告。
  5. 用户真站验证，迭代修复。

## 9. 升级计划

1. ~~**第一步**：确认本设计文档接口规范。~~ ✅ 已完成(第二阶段落地)
2. ~~**第二步**：把现有 `extension/content/platforms/*.js` 按新接口重写，引擎侧做最小改动以消费新接口。~~ ✅ 已完成(Boss/猎聘/智联/国聘 4 平台迁移)
3. ~~**第三步**：用 chn / gkld 验证"低成本接入"目标(只写适配器，不动引擎)。~~ ✅ 已完成(chn 雪藏,gkld 不做,见 ROADMAP §四)
4. ~~**第四步**：按本 SOP 接入牛客网。~~ ✅ 已完成(2026-08-22,见 ROADMAP §五)
5. **第五步**(新增): **SGCC 接入扩展主路径**。可行性已验证(`scripts/probe/sgcc-feasibility.js`),详见 `docs/SGCC_ADAPTER_PLAN.md`。
