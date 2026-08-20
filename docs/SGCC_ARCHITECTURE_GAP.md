# SGCC 实现与项目既有架构的差异分析

> 背景：用户指出 SGCC（国家电网招聘平台）的实现看起来和其它平台解析方式完全不同。本文档对照项目既有工作流，列出具体差异点、合理性评估和待确认事项。

## 一、项目既有工作流（Boss / 猎聘 / 智联 / 国聘 / 国能 / 公考雷达）

```
1. platforms.config.json 加平台条目
        ↓
2. node scripts/probe.js <platform>
   输出 test/probes/<platform>.json（标准格式）
        ↓
3. node scripts/suggest-fields.js <platform>
   用 schema/labels.json 词典查表，输出：
   ✅ 命中已知字段 / 🆕 已有字段新平台出现 / ❓ 未见过 label
        ↓
4. 人工处理 ❓ 字段：在 schema/cv-superset.schema.json 加字段/平台，labels.json 加别名
        ↓
5. node scripts/build-fields.js && node scripts/build-matrix.js && npm test
        ↓
6. 平台适配器：extension/content/platforms/<platform>.js
   基于通用引擎 prototype/cv-autofill.user.js 的 FIELD_RULES 做选择器覆盖
        ↓
7. node scripts/build-extension.js 生成 content.js
```

## 二、SGCC 当前实现的工作流

```
1. platforms.config.json 中 sgcc 标记为 archived，提供独立脚本路径
        ↓
2. node test/probe-archive/probe-sgcc.js
   输出 test/probes/sgcc.json（自定义格式）
        ↓
3. 未运行 suggest-fields.js，字段映射靠人工阅读 probe 输出后直接改 schema/labels.json
        ↓
4. node scripts/build-fields.js && node scripts/build-matrix.js && npm test
        ↓
5. node scripts/fill-sgcc.js
   独立 CDP 脚本，自定义 fillEngine，未复用 userscript 通用引擎
```

## 三、具体差异点

### 1. probe 输出格式不一致

**项目标准格式**（test/probes/gp.json / liepin.json / zhaopin.json 等）：

```json
{
  "platform": "gp",
  "probedAt": "2026-08-20T...",
  "modules": [
    {
      "name": "教育经历",
      "url": "...",
      "section": "education",
      "fields": [
        { "tag": "input", "type": "text", "id": "", "name": "", "placeholder": "", "label": "学校名称", "required": true }
      ],
      "dialogFields": [...]
    }
  ]
}
```

字段项固定为：`tag, type, id, name, placeholder, label, required`，**不含 value / selector / className**。

**SGCC 当前格式**（test/probes/sgcc.json）：

```json
{
  "url": "...",
  "title": "...",
  "probedAt": "...",
  "modules": [{ "keyword": "基本信息", "fieldCount": 12 }],
  "groups": {
    "基本信息": [
      { "tag": "input", "type": "text", "name": "name", "id": "", "className": "...", "placeholder": "...", "label": "*姓名", "required": true, "value": "", "selector": "[name=\"name\"]" }
    ]
  }
}
```

差异：
- 多了 `className / value / selector`，违反项目"probe 不采值"红线（value 恒为空字符串，但字段存在即暗示可采值）。
- `modules` 下是 `{keyword, fieldCount}` 统计，不是标准模块数组。
- 字段按 `groups.<模块名>` 分组，不是 `modules[].fields`。
- 结果：**无法直接跑 `node scripts/suggest-fields.js sgcc`**，因为 suggest-fields.js 读的是 `modules[].fields`。

### 2. 字段映射没有走 suggest-fields 工作流

**项目标准**：probe 输出后，用 suggest-fields.js 自动查表，得到：
- 哪些字段已经能对应到 schema/labels 中的 key
- 哪些字段是已有 key 首次在该平台出现（🆕）
- 哪些字段是完全新的 label（❓）

**SGCC 当前**：
- 没有生成 suggest-fields.js 可读的标准 probe 输出。
- schema/labels.json 的改动是人工根据 probe-sgcc.js 的自定义输出直接加的。
- 风险：可能有字段别名重复、命名不一致、平台集合与 schema 不同步。虽然目前 `npm test` 通过，但流程上不可复现。

### 3. 填充引擎未复用项目通用引擎

**项目标准**：
- 事实源：`prototype/cv-autofill.user.js` 中的 `normalizeCv`、`FIELD_RULES`、`fillForm`。
- 平台适配器：`extension/content/platforms/<platform>.js` 只暴露 `detect()`、`getOverrides()`、`getNotes()`，复用通用引擎做字段识别和填充。
- 安全策略：占用保护、选段箭头、手动/自动模式分流、URL 过滤、日志规范等都在通用引擎里统一实现。

**SGCC 当前**：
- `scripts/fill-sgcc.js` 是独立 Node 脚本，通过 CDP 把自定义 `fillEngine` 序列化注入页面。
- 自行实现了 setter 注入、事件派发、radio 匹配、datepicker 触发，但**没有复用 FIELD_RULES / normalizeCv / 占用保护 / 选段逻辑**。
- 当前只填充每个模块的第一条经历，没有多段经历处理。

合理性：SGCC 是 archived 平台，需要 CDP 连接已登录浏览器，无法直接用 Tampermonkey/MV3 扩展注入 content script。因此"独立 CDP 脚本"本身是合理的，但脚本内部可以复用项目通用引擎（把 userscript 作为字符串注入页面执行）。

### 4. CV 规范化不一致

**项目标准**：`prototype/cv-autofill.user.js` 的 `normalizeCv()` 把 profile/sections 统一转成内部结构（如 education 字段只有 school/major/degree/degreeType/period/campus）。

**SGCC 当前**：`scripts/fill-sgcc.js` 的 `loadCv()` 直接读取原始 CV JSON，字段名和 schema 不完全一致。例如：
- 用 `cv.profile.healthStatus` 而不是 schema 中的 `cv.profile.health`（已修正，但原始实现不一致）。
- 直接读取 `cv.education[0].researchDirection`、`cv.education[0].thesisTitle` 等，而不是先 normalize。

### 5. 平台字段命名与 schema 的对应关系未通过 suggest 验证

例如 SGCC 的：
- "家庭成员-手机号码" → `family.phone`
- "家庭成员-家庭住址" → `family.address`
- "学术成果-论文-期刊/收录机构名" → `paper.publisher`
- "学术成果-论文-作者排序" → `paper.authorOrder`

这些命名是人工起的，没有走 suggest-fields.js 的查表/去重流程。目前不撞车，但如果以后其它平台也有类似字段，可能出现命名不一致。

### 6. 测试覆盖方式不同

**项目标准**：
- `test/e2e-*.test.js` 使用本地 DOM 夹具或真实页面验证填充。
- probe 输出本身也是可提交的结构化测试夹具。

**SGCC 当前**：
- probe 输出是自定义格式，没有对应 E2E 测试。
- fill-sgcc.js 只在真实浏览器上手动验证过，没有本地回归测试。
- 缺乏 `--dry-run` 之外的自动化校验。

## 四、合理性评估

| 差异点 | 是否合理 | 说明 |
|---|---|---|
| 用独立 CDP 脚本而不是扩展 content script | ✅ 合理 | SGCC 后台标签页无法被扩展借用，必须用 CDP 直连 localhost:9222。 |
| probe 输出自定义格式 | ❌ 不建议 | 与项目字段采集工作流割裂，无法跑 suggest-fields.js。 |
| 未跑 suggest-fields.js | ❌ 不建议 | 字段映射缺少自动查表和撞车检查，人工维护成本高。 |
| fill 引擎未复用 userscript | ⚠️ 可优化 | 独立脚本可行，但应把 userscript 引擎作为库注入页面，统一 normalizeCv、FIELD_RULES、安全策略。 |
| 直接读原始 CV 字段 | ❌ 不建议 | 应复用 normalizeCv，避免字段名漂移。 |
| 无 E2E 回归 | ⚠️ 可优化 | 至少应把 probe 输出改成标准格式，作为夹具沉淀。 |

## 五、已执行的改造（用户确认方案 A 后）

1. ✅ `test/probe-archive/probe-sgcc.js` 输出已改为标准 `test/probes/sgcc.json` 格式（platform/modules/fields）。
2. ✅ `node scripts/suggest-fields.js sgcc` 已跑通：80 字段命中 / 76 个不同 key，零 ❓ 未知 label。
3. ✅ schema/labels.json 已通过 `--apply` + 人工补漏完成同步；新增 `profile.landline`/`zipCode`、`education.gpa`/`cultivationUnit` 等字段。
4. ✅ 提取 `scripts/lib/value-setter.js` 作为通用值写入器；`scripts/fill-sgcc.js` 通过 CDP 注入 value-setter 全局函数 + 平台特定定位覆盖 + labels.json 字段翻译层。
5. ✅ 保留标准 probe 夹具 `test/probes/sgcc.json`；本地 E2E 暂未增加，留待后续。

## 六、当前仍存在的差异与待办

| 差异点 | 当前状态 | 后续建议 |
|---|---|---|
| 独立 CDP 脚本 vs 扩展 content script | 保留独立脚本 | 合理，因 SGCC 无法被扩展后台标签页借用 |
| fill 引擎未完全复用 userscript 的 FIELD_RULES | 部分复用（value-setter） | 未来可把 FIELD_RULES / normalizeCv 抽成公共库，供 CDP 脚本和扩展共同使用 |
| 多段经历只填第一条 | 已实现单条 | 下一迭代：循环点击"添加"逐条填充 |
| 无本地 E2E | 无 | 可用标准 probe 夹具 + 合成 DOM 做字段定位单元测试 |
| 文件上传 | 不静默上传 | 保持现状，安全红线 |

## 七、结论

SGCC 已从"完全另起炉灶"改造为"一个网站一个独立脚本，但接入项目字段治理层"的样板。probe/fill 脚本保留平台特异性，字段翻译（schema/labels.json）和值写入（value-setter）与项目共享。
