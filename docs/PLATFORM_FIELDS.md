# 招聘平台字段超集(字段 × 平台矩阵)

> **命名规则(2026-08 起)**: schema key 一律英文 camelCase; 中文只属于平台 label / UI 展示层, 不进数据契约. 新增字段先查三平台 label, 取语义对应的英文 camelCase; 老 key 迁移期 adapter 双读兼容.

> 与 cv 项目 [SCHEMA_NAMING.md](../../cv/docs/SCHEMA_NAMING.md) 互补:
> 那份是"CV 字段 ↔ 平台输入框"的命名对照,这份是**全量字段盘点** —— 每个平台有哪些字段、是否必填、输入类型。本项目不跟踪下游项目的实现状态。
> 命名以 cv 项目为准(canonical),平台叫法列为别名。同义不同名的坑见各表 ⚠️ 行。
> 机器可读版本: `schema/cv-superset.schema.json`(信息只维护一份,本表从它人工同步)。

图例: ✅=必填 ○=选填 —=无此字段

## 一、工作经历 experience[]

| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 输入类型  |
|---|---|---|---|---|--- |
| `company` | 公司名称/工作单位 | ✅ | ✅ | ✅ | text  |
| `position` | 职位名称 | ✅ | ✅ | ✅ | text/select  |
| `period` | 在职时间/起止时间 | ✅ | ✅ | ✅ | 双 date  |
| `summary` | 工作内容/职责描述/工作简介 | ✅ | ✅ | ✅ | textarea  |
| `achievements` | 工作业绩/业绩成果 | ✅(独立框) | ○(合并框) | — | textarea  |
| `industry` | 所属行业 | ✅ | — | — | select  |
| `department` | 部门 | ○ | — | — | text  |
| `isIntern` | 是否实习 | — | ○ | ○ | checkbox  |
| `currentSalary` | 当前薪资/现薪资(月薪+月数) | — | ○ | ○ | text×2+保密checkbox  |
| `skillTags` | 技能标签 | ○ | — | — | 标签输入  |

> 平台非 CV 字段(不收录):猎聘 `shieldComp`(对该公司屏蔽简历)是隐私设置,不是简历数据。

## 二、教育经历 education[]

| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 输入类型  |
|---|---|---|---|---|--- |
| `school` | 学校名称/院校名称 | ✅ | ✅ | ✅ | text(联想)  |
| `major` | 专业 | ✅ | ✅ | ✅ | text  |
| `degree` | 学历 | ✅ | ✅ | ✅ | select  |
| `degreeType` | 学制类型(全日制/非全日制) | ✅(组合选择器) | — | — | select  |
| `period` | 就读时间 | ✅ | ✅ | ✅ | 双 date  |
| `courses` | 主修课程 | ○ | ○ | ○ | textarea  |
| `campus` | 校园经历/在校经历(⚠️ 平台口径更宽:职务/荣誉/活动/课程) | ○ | ○ | — | textarea  |
| `thesisTitle` | 毕业设计/论文**题目** | ○ | — | — | text  |
| `thesis` | 毕业设计/论文**描述** | ○(600字) | — | — | textarea  |
| `isUnified` | 是否统招 | — | ○ | — | checkbox  |
| `overseasEdu` | 海外学习经历 | — | — | ○ | checkbox  |

> Boss 的教育时间段是**仅年份**的选择器(2023 至 2025),与工作/项目的"年月"不同 —— 填充引擎注意格式。

## 三、项目经历 projects[]

| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 输入类型  |
|---|---|---|---|---|--- |
| `name` | 项目名称 | ✅ | ✅ | ✅ | text  |
| `period` | 项目时间 | ✅ | ✅ | ✅ | 双 date  |
| `tags` | ⚠️ 技术栈/技能标签(平台从不叫 tags) | ○ | ○ | ○ | text/标签  |
| `summary` | 项目描述/项目介绍 | ✅ | ✅ | ✅ | textarea  |
| `achievements` | 项目亮点/项目职责/项目业绩 | ○ | ○ | ○ | textarea  |
| `role` | 担任角色 | ○ | — | — | text  |
| `link` | 项目链接 | ○ | — | — | url  |
| ~~`challenges`~~ | 项目难点 | — | — | — | —  |

## 四、技能 skills[] / 自我评价 summary / 证书 certificate[] / 语言 languages[] / 培训 training[]

| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 输入类型  |
|---|---|---|---|---|--- |
| `skills[].name` | 技能名称/技能关键词 | ✅ | ✅(labels 模块) | ✅ | text  |
| `skills[].detail` | 掌握程度/技能描述 | ○ | ○ | ○ | text  |
| `summary.items[]` | 自我评价/个人评价/个人优势 | ✅ | ✅(最少10字) | ✅ | textarea  |
| `certificate[].name` | 证书名称/资格证书 | ✅ | ✅ | ✅ | text  |
| `certificate[].issuer` | 发证机构 | — | ○ | — | text  |
| `certificate[].period` | 获得时间 | ○ | ○ | — | date  |
| `languages[].name` | 语言/语种(⚠️ 智联叫"语种") | ○ | ✅ | ✅ | select  |
| `languages[].proficiency` | 熟练程度(猎聘) | ○ | ✅ | — | select  |
| `languages[].level` | 语言等级(如CET-6,猎聘) | ○ | ✅ | — | select  |
| `languages[].listeningSpeaking` | 听说能力(⚠️ 智联拆分) | — | — | ✅ | select  |
| `languages[].readingWriting` | 读写能力(⚠️ 智联拆分) | — | — | ✅ | select  |
| `training[].institution` | 培训机构 | — | — | ✅ | text  |
| `training[].course` | 培训课程 | — | — | ✅ | text  |
| `training[].period` | 培训时间(支持至今) | — | — | ✅ | 双 date  |

> ⚠️ 语言能力是命名分歧重灾区:猎聘 = 语言+熟练程度+等级,智联 = 语种+听说+读写。超集取并集,填充时按平台取子集。
> 智联语种选项实测: 英语/汉语/日语/法语/德语/俄语/韩语(朝鲜语)/西班牙语…

## 五、个人信息 profile

| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 输入类型  |
|---|---|---|---|---|--- |
| `name` | 姓名 | ✅ | ✅ | ✅ | text  |
| `phone` | 手机号/联系电话 | ✅ | ✅ | ✅ | text  |
| `email` | 邮箱 | ✅ | ✅ | ✅ | text  |
| `location` | 现居地/居住地/所在城市 | ✅ | ✅ | ✅ | select  |
| `title` | 期望岗位/求职意向 | ✅ | ✅ | ✅ | text  |
| `experience` | 工作年限 | ✅ | ✅ | ✅ | select  |
| `jobStatus` | 求职状态 | ✅ | — | ✅ | select  |
| `gender` | 性别 | ○ | ○ | ○ | select  |
| `birthDate` | 出生日期 | ○ | ○ | — | date  |
| `github` | GitHub/个人主页 | ○ | ○ | — | url  |
| `avatar` | 头像 | ✅ | ✅ | ✅ | file(不自动传)  |
| `expectSalary` | 期望薪资(⚠️ 三框联动 low/high/months) | — | ✅ | ✅ | 三 select  |
| `expectCities` | 期望城市(多平台均为多选) | ✅ | ✅ | ○ | 多选  |
| `expectIndustry` | 期望行业 | — | ✅ | — | select  |
| `expectJobs` | 期望职位(⚠️ 多平台均**多条目**:职位+工作性质+薪资+城市;智联上限:职位5/行业3/城市5,薪资选项"N千"单位是**元/月**) | ✅ | ✅ | ✅ | 复合  |
| `expectPreference` | 求职偏好 | — | — | ○ | select  |
| `wechat` | 微信号 | — | ○ | — | text  |
| `politicalStatus` | 政治面貌 | — | ○ | — | select  |
| `currentSalary` | 当前薪资(见工作经历表,基本信息里也有) | — | ○ | ○ | text×2  |
| `firstWorkDate` | 参加工作时间 | — | — | ✅ | date  |
| `timeline` | (平台无) | — | — | — | —  |

> 平台非 CV 字段(不收录):猎聘"显示先生/女士"、智联"国外"checkbox、头像 file 上传 —— 隐私/账号设置,不是简历内容。

## 分层结论

- **core**(三平台全要):company/position/period/summary/achievements、school/major/degree、name/period/summary(projects)、skills、自我评价、name/phone/email/location/title
- **common**(≥2 平台要):expectSalary、isIntern、campus(拓宽)、currentSalary、expectCities
- **longtail**(单平台):degreeType/industry/department/skillTags/thesisTitle/thesis/isUnified/overseasEdu/role/link/expectIndustry/wechat/politicalStatus/firstWorkDate/birthDate/github
- **模块级字段**:languages[](三平台都有,但猎聘=熟练程度+等级、智联=听说+读写,字段模型不同);training[](培训经历,智联:机构+课程+时间)

> 数据来源:Boss = test/dom/boss/ 离线 DOM(2026-08-12 SingleFile 抓取);猎聘 = 2026-08-14 实扫 7 个 editType(basicInfo/jobWant/workExp/eduExp/selfAssess/labels/language);智联 = 2026-08-14 实扫 9 个模块(basic-info/job-intention(含下拉选项)/work-experience/project-experience/education/certificate/training/language/skills)。智联"个人作品/附件"为文件上传,不收录。

## 命名陷阱汇总(同义不同名)

1. `tags` ↔ 技术栈/技能标签 —— 平台从不叫 tags
2. `campus` ↔ 校园经历/在校经历 —— 平台口径更宽
3. `achievements` ↔ 工作业绩/项目亮点 —— canonical 统一叫 achievements(曾用名 highlights 已废弃)
4. 中文 label 不进 key:所在地→`location`、求职状态→`jobStatus`
5. 平台"工作业绩"与"工作内容"是两个框,不是同一个东西的两种叫法
