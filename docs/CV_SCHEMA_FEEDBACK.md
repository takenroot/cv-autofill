# 平台字段评分报告(快照,2026-08-14)

> ⚠️ **范围声明(2026-08-15 起)**:本文档是打分时点的建议快照,**不再更新**。其中"CV 缺/已实现"等关于下游项目实现状态的描述仅反映打分时点,可能已滞后。
> 长期维护的事实源:`schema/cv-superset.schema.json`(平台字段+评分分层)→ 生成 `schema/fields.json`(下游接口,无 status)。某字段是否已被下游吸收,由下游自己 diff fields.json 得出,本文档及 fields.json 均不跟踪。
>
> 来源:cv-autofill 项目在 Boss直聘/猎聘/智联三平台真实表单填充中积累的需求。
> 原则:以下都是"平台要求"的字段评分。全部建议为**可选字段**,不破坏现有 data.json 结构。

## 一、字段缺口清单(按平台实测)

### 1. experience[](工作经历)—— 缺口最多

| 建议字段 | 类型 | 平台来源 | 说明 |
|---|---|---|---|
| `achievements` | string[] | Boss直聘、猎聘 | **工作业绩**是独立输入框(Boss 1000 字、猎聘"职责业绩"),与工作内容分开。现在 highlights 只有一份,两个框只能填一个 |
| `industry` | string | Boss直聘 | "所属行业"下拉必填(如"互联网") |
| `department` | string | Boss直聘 | "部门"(如"产品部"),选填 |
| `isIntern` | boolean | 猎聘、智联 | "本段经历是实习经历" checkbox,现在无法判断该不该勾 |
| `skillTags` | string[] | Boss直聘 | 每段经历可挂技能标签(如 MySQL) |

现状字段保留:`company / position / period / summary / highlights`

建议扩展示例:

```json
{
  "company": "乾岳驭空低空飞行科技有限责任公司(内蒙古)",
  "position": "运维工程师",
  "period": "2025.08 - 至今",
  "industry": "互联网",
  "department": "技术部",
  "isIntern": false,
  "summary": "负责共享无人机机柜运维、大疆 SDK 二次开发及巡检系统搭建……",
  "highlights": ["原安卓广告屏应用会重复访问 oss 视频资源……"],
  "achievements": ["将服务器流量消耗降低 80%……"],
  "skillTags": ["Kotlin", "DJI SDK", "YOLO"]
}
```

> 填充映射建议:`summary + highlights` → 工作内容框;`achievements` → 工作业绩框。

### 2. education[](教育经历)

| 建议字段 | 类型 | 平台来源 | 说明 |
|---|---|---|---|
| `degreeType` | string | Boss直聘 | 学历是"本科 / 全日制"组合选择器,需要学制(全日制/非全日制/自考/成考) |
| `experience` | string | 猎聘、Boss | "在校经历"(职务/荣誉/主修课程)独立 textarea,现有 courses 字段太窄 |
| `thesis` | string | Boss直聘 | "毕设/论文描述"独立 textarea |
| `isUnified` | boolean | 猎聘 | "是否统招" checkbox |

建议扩展示例:

```json
{
  "school": "河套学院",
  "major": "物联网工程",
  "degree": "本科",
  "degreeType": "全日制",
  "period": "2023.09 - 2025.07",
  "isUnified": true,
  "experience": "担任校机器人社团技术负责人,获省级物联网竞赛二等奖……",
  "thesis": "基于 YOLOv8 的无人机巡检目标检测系统……"
}
```

### 3. projects[](项目经历)

| 建议字段 | 类型 | 平台来源 | 说明 |
|---|---|---|---|
| `role` | string | Boss直聘 | "担任角色"(如"全栈工程师"),与项目名分开 |
| `link` | string | Boss直聘 | 项目链接(如 github.com/xxx) |
| `achievements` | string[] | Boss直聘 | 项目业绩独立 textarea(同工作经历的双框问题) |

```json
{
  "name": "大疆无人机视频分析工具",
  "role": "全栈工程师",
  "link": "github.com/takenroot/dji-video-analysis",
  "period": "2026.04 - 2026.07",
  "summary": "面向 DJI 无人机视频的目标智能分析系统……",
  "highlights": ["独立完成全栈开发:后端基于 FastAPI + SQLAlchemy……"],
  "achievements": ["识别准确率达到 92%……"]
}
```

### 4. profile(基本信息)

| 建议字段 | 类型 | 平台来源 | 说明 |
|---|---|---|---|
| `expectSalary` | object | 猎聘、智联 | `{ "low": 7, "high": 10, "months": 12 }`(单位 K),求职期望薪资是三框联动 |
| `expectCities` | string[] | 猎聘 | 期望城市(多选,如鄂尔多斯/巴彦淖尔/西安) |
| `expectIndustry` | string | 猎聘 | 期望行业("全部行业"或具体) |
| `wechat` | string | 猎聘 | 微信号是独立字段(现在有邮箱电话但没有微信) |

```json
"profile": {
  "expectSalary": { "low": 7, "high": 10, "months": 12 },
  "expectCities": ["西安", "巴彦淖尔"],
  "expectIndustry": "全部行业",
  "wechat": "xxx"
}
```

## 二、机制层面建议

### 1. 构建时 schema 校验

cv-autofill 的 popup 里有一份 `validateCvJson`(`extension/popup/popup.js`),校验 profile.name / sections[].type / items 结构 —— 这就是 CV schema 的事实契约。建议 cv 项目构建 data.json 时跑同样的校验,结构错误在生成端就暴露,而不是等填充失败才发现。

### 2. 平台缺口反馈环

cv-autofill 填充时会把"标黄未匹配"的字段记录下来。建议定期导出这些记录,对照本清单补数据 —— **平台要什么、CV 缺什么,让真实填充数据说话**,而不是拍脑袋加字段。

### 3. 中英文简历并行

猎聘有"英文简历"tab。如果 cv 项目计划支持英文版 data.json,建议 sections 结构不变、仅内容翻译,填充引擎无需改动。

## 三、字段评分与采纳建议(2026-08-14 全量重评)

> 评分维度:平台覆盖面、必填/选填、CV 数据可得性、维护成本。5=必加,4=建议加,3=可加,≤2=暂不加(填充时留黄兜底)。
> 全量字段盘点见 [PLATFORM_FIELDS.md](PLATFORM_FIELDS.md),机器可读版见 `schema/cv-superset.schema.json`。

### 建议加(4-5 分)

| 字段 | 分 | 理由 |
|---|---|---|
| `experience[].achievements` | **5** | Boss 必填独立框(1000字)+猎聘合并框;当前 highlights 双角色,必有一个框填不上。P0 |
| `profile.expectSalary {low,high,months}` | **5** | 猎聘+智联必填,三框联动,不补就只能留黄 |
| `education[].degreeType` | **4** | Boss"本科/全日制"组合选择器必填;固定枚举,维护成本一行 |
| `experience[].isIntern` | **4** | 猎聘+智联 checkbox;boolean,且能防"误勾比不填更糟" |
| `education[].campus` 拓宽口径 | **4** | Boss+猎聘都要"在校经历"(职务/荣誉/活动/课程);现有字段改口径,零新字段成本 |
| `languages[]`(整段新增) | **4** | 三平台都有该模块;⚠️ 两平台字段模型不同(猎聘:熟练程度+等级;智联:听说+读写),schema 取并集 |
| `profile.expectJobs[]`(简化版) | **4** | 三平台均多条目(职位+性质+薪资+城市)。建议 CV 先只支持**单条目**(title/jobType/salary/cities),复用现有 `title`,避免重结构 |

### 可加(3 分)——成本低、价值中等

| 字段 | 分 | 理由 |
|---|---|---|
| `experience[].industry` | 3 | 仅 Boss,但必填下拉且值域固定("互联网"等),一行搞定 |
| `education[].isUnified` | 3 | 仅猎聘 checkbox;boolean 成本极低 |
| `education[].overseasEdu` | 3 | 仅智联 checkbox;同上 |
| `projects[].role` | 3 | 仅 Boss 选填;但几乎每段项目都有角色,数据现成 |
| `projects[].link` | 3 | 仅 Boss 选填;GitHub 链接现成 |
| `profile.wechat` | 3 | 仅猎聘选填;一行成本 |
| `profile.firstWorkDate` | 3 | 智联必填;虽可由最早工作经历推导,显式存一个更稳 |

### 暂不加(≤2 分)——留黄兜底即可

| 字段 | 分 | 理由 |
|---|---|---|
| `profile.currentSalary` | 2 | 两平台但均选填;**敏感数据**,写进 CV JSON 泄露面变大 |
| `projects[].achievements` | 2 | 仅 Boss 选填;与 highlights 重叠度高 |
| `experience[].department` | 2 | 仅 Boss 选填;价值低 |
| `experience[].skillTags` | 2 | 仅 Boss 选填;与 `projects[].tags`/skills 重叠 |
| `education[].thesisTitle`/`thesis` | 2 | 仅 Boss 选填;应届生向字段,对已工作数年者边际价值低 |
| `profile.expectIndustry` | 2 | 仅猎聘;被 `expectJobs[].industries` 覆盖,不单列 |
| `profile.expectPreference` | 2 | 仅智联选填,语义模糊 |
| `profile.politicalStatus` | 2 | 仅猎聘选填;适用面窄 |
| `training[]`(整段) | 2 | 仅智联;有培训经历再补不迟 |

### 不收录(平台设置,非简历数据)

猎聘"对该公司屏蔽简历"/"显示先生女士"/"薪资保密"checkbox、智联"国外"checkbox、头像/附件 file 上传 —— 这些是账号隐私设置,不属于 CV 数据。

### 落地顺序

1. **P0**:`experience[].achievements` + `expectSalary` —— 不加就有必填框永远填不上
2. **P1**:degreeType、isIntern、campus 拓宽、languages[]、expectJobs(单条目)
3. **P2**:3 分字段按需批量补
4. ≤2 分字段不进 CV schema,填充引擎继续留黄
