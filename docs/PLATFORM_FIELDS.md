# 招聘平台字段超集(字段 × 平台矩阵)

> **命名规则(2026-08 起)**: schema key 一律英文 camelCase; 中文只属于平台 label / UI 展示层, 不进数据契约. 新增字段先查平台 label, 取语义对应的英文 camelCase.

> 这份是**全量字段盘点** —— 每个平台有哪些字段、是否必填、输入类型。本项目不跟踪下游项目的实现状态。
> 机器可读版本: `schema/cv-superset.schema.json`(信息只维护一份;表格区间由 `scripts/build-matrix.js` 从 schema + labels.json 生成,勿手改)。

图例: ✅=必填 ○=选填 —=无此字段。平台列: Boss=Boss直聘 | 猎聘 | 智联 | 雷达=公考雷达 | 国能=国家能源集团招聘(chnenergy)

## 一、工作经历 experience[]

<!-- matrix:experience -->
| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 雷达 | 国能 | 国聘 | 牛客 | 输入类型 |
|---|---|---|---|---|---|---|---|---|---|
| `company` | 公司名称/工作单位/单位名称 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | text |
| `position` | 职位名称/岗位 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ○ | text/select |
| `startDate` | 在职时间/起止时间/开始时间/就读时间-起 | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | date |
| `endDate` | 结束时间/至今/就读时间-止 | ○(省略=至今) | ○(省略=至今) | ○(省略=至今) | — | ○(省略=至今) | ○(省略=至今) | ○ | date |
| `summary` | 工作内容/职责描述/主要工作内容 | ✅ | ✅ | ✅ | — | ✅ | ✅ | — | textarea |
| `highlights` | 工作业绩/业绩成果 | ✅(独立框) | ○(合并框) | — | — | — | — | — | textarea |
| `industry` | 所属行业 | ✅ | — | — | — | — | ✅ | — | select |
| `department` | 部门 | ○ | — | — | — | — | ✅ | — | text |
| `isIntern` | 是否实习 | — | ○ | ○ | — | — | — | — | checkbox |
| `currentSalary` | 当前薪资/现薪资/税前月薪 | — | ○ | ○ | — | — | ✅(单框+保密checkbox) | — | text×2+保密checkbox |
| `tags` | 技能标签 | ○ | — | — | — | — | — | — | 标签输入 |
| `practitionerType` | 从业人员类型 | — | — | — | ✅ | — | — | — | select |
| `yearsText` | 在职年限 | — | — | — | ✅ | — | — | — | select |
| `jobNature` | 工作性质 | — | — | — | — | ✅ | ✅ | — | select |
| `companyNature` | 单位性质 | — | — | — | — | — | ✅ | — | select |
| `companyScale` | 单位规模 | — | — | — | — | — | ✅ | — | select |
| `city` | 工作地区 | — | — | — | — | — | ✅ | — | select |
| `reportTo` | 汇报对象 | — | — | — | — | — | ✅ | — | text |
| `subordinates` | 下属人数 | — | — | — | — | — | ✅ | ○ | text |
<!-- /matrix -->

> 雷达的工作经历**没有**起止日期、工作内容、业绩 —— 体制内关心"在哪干过+以什么身份",不关心你干了什么。
> 平台非 CV 字段(不收录):猎聘 `shieldComp`(对该公司屏蔽简历)是隐私设置,不是简历数据。

## 二、教育经历 education[]

<!-- matrix:education -->
| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 雷达 | 国能 | 国聘 | 牛客 | 输入类型 |
|---|---|---|---|---|---|---|---|---|---|
| `school` | 学校名称/院校名称/*学校名称 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | text(联想) |
| `major` | 专业/专业名称/*专业名称/主修专业 | ✅ | ✅ | ✅ | ✅(走专业目录) | ✅ | ✅ | ✅ | text |
| `degree` | 学历/学历层次 | ✅ | ✅ | ✅ | ✅(普通本科学历) | ✅ | ✅ | ✅ | select |
| `degreeType` | 学制类型/学历性质/学习形式 | ✅(组合选择器) | — | — | ✅ | ✅ | — | ○ | select |
| `startDate` | 就读时间/起止时间/就读年月/入学时间/*入学时间 | ✅ | ✅ | ✅ | — | ✅ | ✅ | — | date |
| `endDate` | 结束时间/毕业时间/*毕业时间/就读时间-止 | ○(省略=至今) | ○(省略=至今) | ○(省略=至今) | — | ○(省略=至今) | ○(省略=至今) | ○ | date |
| `courses` | 主修课程 | ○ | ○ | ○ | — | — | — | — | textarea |
| `campus` | 校园经历/在校经历 | ○ | ○ | — | — | — | ✅ | — | textarea |
| `thesisTitle` | 毕业设计/论文题目/毕业论文题目 | ○ | — | — | — | — | — | — | text |
| `thesis` | 毕业设计/论文描述 | ○(600字) | — | — | — | — | — | — | textarea |
| `isUnified` | 是否统招 | — | ○ | — | — | — | — | — | checkbox |
| `overseasEdu` | 海外学习经历/是否海外 | — | — | ○ | — | ○(radio) | — | — | checkbox/radio |
| `degreeLevel` | 学位/学位细分 | — | — | — | ✅ | ○ | ✅ | — | select |
| `majorCatalog` | 专业目录三级/专业分类 | — | — | — | ✅ | — | ✅ | — | 级联 select |
| `admissionBatch` | 学校招生批次 | — | — | — | ○ | — | — | — | select |
| `freshGraduateStatus` | 择业期应届生 | — | — | — | ✅(只读) | — | — | — | 自动 |
| `classRank` | 班级或年级综合排名/专业排名 | — | — | — | — | ✅ | ✅ | — | text |
| `schoolLength` | 学制 | — | — | — | — | — | ✅ | — | select |
| `diplomaNumber` | 学历证书编号/学历证书号 | — | — | — | — | — | ✅ | — | text |
| `degreeCertNumber` | 学位证书编号/学位证书号 | — | — | — | — | — | ✅ | — | text |
| `researchDirection` | 研究方向 | — | — | — | — | — | — | — | text |
| `gaokaoScore` | 高考成绩 | — | — | — | — | — | — | — | text |
| `gpa` | 绩点 | — | — | — | — | — | — | ○ |  |
| `cultivationUnit` | 委培单位 | — | — | — | — | — | — | — |  |
<!-- /matrix -->

> Boss 的教育时间段是**仅年份**的选择器(2023 至 2025),与工作/项目的"年月"不同 —— 填充引擎注意格式。
> 雷达的"学历 vs 学位"拆分是体制内特色:本科(学历)+学士(学位)必须两个都填,职位匹配按学位过滤。

## 三、项目经历 projects[]

<!-- matrix:projects -->
| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 雷达 | 国能 | 国聘 | 牛客 | 输入类型 |
|---|---|---|---|---|---|---|---|---|---|
| `name` | 项目名称 | ✅ | ✅ | ✅ | — | — | ✅ | ✅ | text |
| `startDate` | 项目时间/开始时间/就读时间-起 | ✅ | ✅ | ✅ | — | — | ✅ | ✅ | date |
| `endDate` | 结束时间/至今/就读时间-止 | ○(省略=至今) | ○(省略=至今) | ○(省略=至今) | — | — | ○(省略=至今) | ○ | date |
| `tags` | 技术栈/技能标签 | ○ | ○ | ○ | — | — | — | — | text/标签 |
| `summary` | 项目描述/项目介绍 | ✅ | ✅ | ✅ | — | — | ✅ | — | textarea |
| `highlights` | 项目亮点/项目职责/项目业绩/项目成果 | ○ | ○ | ○ | — | — | ✅ | — | textarea |
| `role` | 担任角色/项目角色 | ○ | — | — | — | — | ✅ | ✅ | text |
| `link` | 项目链接 | ○ | — | — | — | — | — | — | url |
| `unit` | 所在单位 | — | — | — | — | — | ✅ | — | text |
| `teamSize` | 团队规模 | — | — | — | — | — | ✅ | — | select |
<!-- /matrix -->

> 雷达、国能都**没有项目经历模块**。

## 四、技能 skills[] / 自我评价 summary / 证书 certificate[] / 语言 languages[] / 培训 training[]

<!-- matrix:mixed -->
| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 雷达 | 国能 | 国聘 | 牛客 | 输入类型 |
|---|---|---|---|---|---|---|---|---|---|
| `skills[].name` | 技能名称/技能关键词 | ✅ | ✅(labels 模块) | ✅ | ✅(国企岗位注重) | — | — | ○ | text |
| `skills[].detail` | 掌握程度/技能描述 | ○ | ○ | ○ | — | — | — | — | text |
| `summary.items[]` | 自我评价/个人评价/个人优势 | ✅ | ✅(最少10字) | ✅ | — | ✅(selfEvaluate) | ✅ | — | textarea |
| `summary.items[]` | 关键词 | — | — | — | — | — | ✅ | — | text |
| `certificate[].name` | 证书名称/资格证书名称/请填写证书名称 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅(分类+搜索选择器,仅证书名单字段) | — | text/picker |
| `certificate[].issuer` | 发证机构/颁发单位/发证单位 | — | ○ | — | — | ✅ | — | — | text |
| `certificate[].date` | 获得时间/取得时间/证书获得时间 | ○ | ○ | — | — | ✅ | — | ○ | date |
| `certificate[].category` | 类别:资格证书/职称 | — | — | — | ✅ | — | — | — | select |
| `certificate[].certLevel` | 资格等级 | — | — | — | — | ✅ | — | — | text |
| `certificate[].certNumber` | 文号/证书编号 | — | — | — | — | ✅ | — | — | text |
| `certificate[].level` | 级别/证书级别 | — | — | — | — | — | — | — |  |
| `certificate[].score` | 成绩 | — | — | — | — | — | — | — |  |
| `certificate[].note` | 其他备注 | — | — | — | — | — | — | — |  |
| `languages[].name` | 语言/语种/外国语种/语种名称 | ○ | ✅ | ✅ | — | ✅(语种1必填+语种2选填) | — | — | select |
| `languages[].proficiency` | 熟练程度 | ○ | ✅ | — | — | ✅(社招) | — | — | select |
| `languages[].level` | 语言等级/外语水平 | ○ | ✅ | — | — | ✅ | — | — | select |
| `languages[].listeningSpeaking` | 听说能力 | — | — | ✅ | — | — | — | — | select |
| `languages[].readingWriting` | 读写能力 | — | — | ✅ | — | — | — | — | select |
| `languages[].date` | 证书获得时间 | — | — | — | — | — | — | — |  |
| `languages[].issuer` | 认证机构 | — | — | — | — | — | — | — |  |
| `languages[].score` | 成绩 | — | — | — | — | — | — | — |  |
| `languages[].certNumber` | 证书编号 | — | — | — | — | — | — | — |  |
| `languages[].note` | 其他备注 | — | — | — | — | — | — | — |  |
| `training[].institution` | 培训机构 | — | — | ✅ | — | — | — | — | text |
| `training[].course` | 培训课程 | — | — | ✅ | — | — | — | — | text |
| `training[].startDate` | 培训时间/开始时间/就读时间-起 | — | — | ✅ | — | — | — | ✅ | date |
| `training[].endDate` | 结束时间/至今/就读时间-止 | — | — | ○(省略=至今) | — | — | — | ○ | date |
<!-- /matrix -->

> ⚠️ 语言能力是命名分歧重灾区:猎聘 = 语言+熟练程度+等级,智联 = 语种+听说+读写,国能 = 语种+水平(+社招熟练程度,可两条)。超集取并集,填充时按平台取子集。
> 智联语种选项实测: 英语/汉语/日语/法语/德语/俄语/韩语(朝鲜语)/西班牙语…
> 雷达**没有自我评价模块**;国能的"爱好"与"特长"是两个独立 textarea(见 profile.hobby/specialty)。

## 五、家庭成员 family[](国能/国聘,体制内特色模块)

<!-- matrix:family -->
| canonical 字段 | 平台别名 | 国能 | 国聘 | 输入类型 |
|---|---|---|---|---|
| `family[].name` | 姓名 | ✅ | ✅ | text |
| `family[].birthDate` | 出生日期 | ✅ | ✅ | text |
| `family[].relationship` | 与本人关系/关系 | ✅ | ✅ | select |
| `family[].unit` | 工作单位/工作单位/就读院校 | ✅ | ✅ | text |
| `family[].position` | 职务/职务/岗位 | ✅ | ✅ | text |
| `family[].phone` | 手机号码 | — | — |  |
| `family[].address` | 家庭住址 | — | — |  |
| `family[].isGroupStaff` | 是否国家能源集团职工 | ✅ | — | boolean select |
<!-- /matrix -->

> 国企背调特色模块,互联网平台(Boss/猎聘/智联/雷达)均无。

## 六、荣誉奖励 award[](国聘)

<!-- matrix:award -->
| canonical 字段 | 平台别名 | 国聘 | 输入类型 |
|---|---|---|---|
| `award[].name` | 奖励名称/奖学金名称/获奖名称 | ✅ | text |
| `award[].date` | 获得时间/获奖时间 | ✅ | date |
| `award[].level` | 奖励级别 | ✅(国家级/省部级等) | select |
| `award[].grade` | 获奖等级 | ✅(一等奖/二等奖等) | select |
| `award[].issuer` | 颁发机构/发证单位 | ✅ | text |
| `award[].summary` | 描述 | ✅ | textarea |
| `award[].certNumber` | 证书编号 | — |  |
| `award[].note` | 其他备注 | — |  |
<!-- /matrix -->

> 国聘多条目弹层模块:奖励名称+获得时间(YYYY-MM 单点)+奖励级别(国家级/省部级…)+获奖等级(一等奖…)+颁发机构+描述。

## 七、个人信息 profile

<!-- matrix:profile -->
| canonical 字段 | 平台别名 | Boss | 猎聘 | 智联 | 雷达 | 国能 | 国聘 | 牛客 | 输入类型 |
|---|---|---|---|---|---|---|---|---|---|
| `name` | 姓名/*姓名 | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | text |
| `phone` | 手机号/联系电话/手机号码 | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | text |
| `email` | 邮箱/电子邮箱 | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | email |
| `title` | 期望岗位/求职意向 | ✅ | ✅ | ✅ | — | — | — | — | text |
| `workYears` | 工作年限/总工作年限/工作经验 | ✅ | ✅ | ✅ | ✅ | — | ✅(整数年数;配套'无工作经验'checkbox) | — | select |
| `gender` | 性别 | ○ | ○ | ○ | ✅ | ✅(radio) | — | ✅ | select/radio |
| `birthDate` | 出生日期/*出生日期 | ○ | ○ | — | ✅ | ✅ | ✅ | — | date |
| `github` | GitHub/个人主页 | ○ | ○ | — | — | — | — | — | url |
| `avatar` | 头像 | ✅ | ✅ | ✅ | — | — | — | ○ | file(不自动传) |
| `expectSalary` | 期望薪资/薪资要求（元/月）/期望月薪 | — | ✅(三框联动 low/high/months) | ✅(三框联动 low/high/months) | — | — | ✅(单位:元/月) | ○ | 三 select |
| `expectCities` | 期望城市/工作地区/期望地点 | ✅ | ✅ | ○ | — | — | ✅(求职意向模块) | ○ | 多选 |
| `expectIndustry` | 期望行业 | — | ✅ | — | — | — | ✅ | — | select |
| `expectJobs` | 期望职位 | ✅(多条目复合) | ✅(多条目复合) | ✅(多条目;上限职位5/行业3/城市5,薪资单位元/月) | — | — | ✅ | ○ | 复合 |
| `expectPreference` | 求职偏好 | — | — | ○ | — | — | — | — | select |
| `wechat` | 微信号/微信 | — | ○ | — | — | — | ○ | ○ | text |
| `politicalStatus` | 政治面貌 | — | ○ | — | ✅(匹配字段) | ✅ | ✅ | ○ | select |
| `currentSalary` | 当前薪资/薪资/月薪 | — | ○ | ○ | — | — | ○(月薪+保密checkbox) | — | text×2 |
| `firstWorkDate` | 参加工作时间 | — | — | ✅ | — | ✅(社招;校招无) | ✅ | — | date |
| `location` | 现居地/居住地/所在城市/现居住地 | ✅ | ✅ | ✅ | — | — | ○ | ○ | select |
| `jobStatus` | 求职状态 | ✅ | — | ✅ | — | — | — | ○ | select |
| `examRegion` | 报考地区 | — | — | — | ✅ | — | — | — | 地区 picker |
| `ethnicity` | 民族 | — | — | — | ○ | ✅ | ✅ | ○ | select |
| `hukou` | 户籍地址/现户口所在/户口所在地 | — | — | — | ○ | ✅ | ✅ | — | 省市(区)联动 |
| `originPlace` | 生源地/生源所在地 | — | — | — | ○ | ✅(校招;社招无) | ○ | — | 联动 |
| `specialIdentity` | 特殊身份 | — | — | — | ○ | — | — | — | select |
| `grassrootsProject` | 服务基层项目 | — | — | — | ○ | — | — | — | select |
| `honors` | 重要荣誉成就 | — | — | — | ○ | — | — | — | select |
| `nativePlace` | 籍贯 | — | — | — | — | ✅(≠户籍≠生源地) | ✅ | ○ | 二级联动 |
| `marriage` | 婚姻状况 | — | — | — | — | ✅ | ○ | ○ | select |
| `idType` | 证件类型 | — | — | — | — | ✅(敏感) | — | — | select |
| `idNumber` | 证件号码 | — | — | — | — | ✅(敏感) | — | — | text |
| `joinPartyDate` | 入党时间 | — | — | — | — | ○ | — | — | text |
| `emergencyContact` | 紧急联系人/紧急电话/紧急联系人姓名/紧急联系人电话 | — | — | — | — | ✅ | ○ | — | text×2 |
| `idCard` | 身份证号 | — | — | — | — | — | — | — | text |
| `workStartDate` | 开始工作时间/预计毕业时间/(预计)毕业时间 | — | — | — | — | — | — | ○ | date |
| `studentStatusCode` | 学籍验证码 | — | — | — | — | — | — | — | text |
| `health` | 健康状况/健康 | — | — | — | — | ✅(敏感,校招) | — | — | radio |
| `height` | 身高/身高（cm） | — | — | — | — | ✅(敏感,校招) | ○ | ○ | text |
| `weight` | 体重/体重（kg） | — | — | — | — | ✅(敏感,校招) | ○ | ○ | text |
| `isCaredCounty` | 国家能源乡村振兴对口支援县困难家庭毕业生 | — | — | — | — | ✅(集团特有,校招) | — | — | boolean select |
| `hasRelativeAvoidance` | 是否存在亲属回避情况 | — | — | — | — | ✅ | — | — | boolean select |
| `isEmployedIn2Years` | 是否存在两年择业期已就业 | — | — | — | — | ✅(校招) | — | — | boolean select |
| `relativeInGroup` | 国家能源亲属 | — | — | — | — | ○ | — | — | text |
| `otherSupplement` | 其他需要说明 | — | — | — | — | ○ | — | — | textarea |
| `preferExamCities` | 首选考试城市 | — | — | — | — | ✅(两个志愿) | — | — | select×2 |
| `professionalAchievements` | 取得成果 | — | — | — | — | ○ | — | — | textarea |
| `rewardsAndPunishments` | 奖惩情况 | — | — | — | — | ○ | — | — | textarea |
| `hobby` | 爱好/兴趣爱好 | — | — | — | — | ○ | ○ | — | textarea |
| `specialty` | 特长 | — | — | — | — | ○ | — | — | textarea |
| `qq` | QQ号/QQ | — | — | — | — | — | ○ | ○ | text |
| `address` | 通信地址/*通信地址 | — | — | — | — | — | ○ | — | text |
| `referralSource` | 招聘信息获取来源 | — | — | — | — | — | ○ | — | select |
| `currentIndustry` | 目前行业 | — | — | — | — | — | ○ | — | select |
| `attachments` | 上传电子附件/电子附件 | — | — | — | — | — | — | — |  |
| `remarks` | 其他情况说明 | — | — | — | — | — | — | — |  |
| `zipCode` | 邮政编码 | — | — | — | — | — | — | — |  |
| `landline` | 座机 | — | — | — | — | — | — | — |  |
<!-- /matrix -->

> 平台非 CV 字段(不收录):猎聘"显示先生/女士"、智联"国外"checkbox、头像/电子附件 file 上传 —— 隐私/账号设置或文件传输,不是简历内容。
> 国能校招/社招是**两套表单**:社招无 生源地/身高/体重/健康/对口县/择业期,多 参加工作时间+外语熟练程度。
> 国能填报深度远超互联网平台:证件号码、婚姻、身高体重、健康状况、紧急联系人、家庭成员——典型国企背调口径。

## 分层结论

> tier 由 `scripts/build-fields.js` 按规则计算(core=≥3 平台必填 / common=≥2 平台出现 / longtail=单平台),唯一例外:`experience.achievements` 保留 core 人工 override(重要性判断,见 schema comment)。

- **core**(25):工作/教育/项目的 company/position/school/major/degree/degreeType/period/summary、skills.name、自我评价、certificate.name、name/phone/email/location/title/avatar、expectJobs、language.name + experience.achievements(override)
- **common**(25):expectSalary、expectCities、isIntern、currentSalary、politicalStatus、gender、birthDate、ethnicity、hukou、originPlace、firstWorkDate、jobStatus、github、degreeLevel、overseasEdu、campus、courses、projects.tags/achievements、skills.detail、certificate.issuer/period、languages.level/proficiency
- **longtail**(55,单平台):Boss 组(industry/department/skillTags/thesisTitle/thesis/role/link) + 猎聘组(isUnified/expectIndustry/wechat) + 智联组(expectPreference/training[]/languages 听说读写拆分) + 雷达组(examRegion/specialIdentity/grassrootsProject/honors/majorCatalog/admissionBatch/freshGraduateStatus/practitionerType/yearsText/certificate.category) + 国能组(nativePlace/marriage/idType/idNumber/joinPartyDate/emergencyContact/health/height/weight/isCaredCounty/hasRelativeAvoidance/isEmployedIn2Years/relativeInGroup/otherSupplement/preferExamCities/professionalAchievements/rewardsAndPunishments/hobby/specialty/classRank/jobNature/certLevel/certNumber + family[] 整组)
- **模块级差异**:languages[] 三平台三种模型;training[] 仅智联;family[] 仅国能;雷达/国能都砍掉 projects;雷达额外砍掉自我评价/语言/薪资/求职意向

> 数据来源:Boss = test/dom/boss/ 离线 DOM(2026-08-12 SingleFile);猎聘 = 2026-08-14 实扫 7 个 editType;智联 = 2026-08-14 实扫 9 个模块;雷达 = 2026-08-16 实扫简历表单全页(整页内联表单);**国能 = 2026-08-16 实扫 11 个模块 URL(服务端渲染多页应用)+ 4 个新增弹层 + 社招变体**;**国聘 = 2026-08-19 实采 9 模块弹层(test/probes/gp.json,88 字段)**。

## 命名陷阱汇总(同义不同名)

1. `tags` ↔ 技术栈/技能标签 —— 平台从不叫 tags
2. `campus` ↔ 校园经历/在校经历 —— 平台口径更宽
3. `achievements` ↔ 工作业绩/项目亮点 —— canonical 统一叫 achievements(曾用名 highlights 已废弃)
4. 中文 label 不进 key:所在地→`location`、求职状态→`jobStatus`
5. 平台"工作业绩"与"工作内容"是两个框,不是同一个东西的两种叫法
6. `degreeType` ↔ 学制类型(Boss)/学历性质(雷达)/学习形式(国能) —— 同一个东西,三种叫法
7. `degree` ↔ 学历(本科)vs `degreeLevel` ↔ 学位(学士) —— 体制内拆成两个字段,别混
8. `experience` ↔ 工作年限(Boss/猎聘/智联)/总工作年限(雷达) —— 雷达口径含基层项目经历
9. ⚠️⚠️ `nativePlace` 籍贯 / `hukou` 户籍 / `originPlace` 生源地 —— 三个不同字段,国企表单常并列出现,填错比不填更糟
10. `languages` 三平台三套子字段:熟练程度+等级(猎聘)/听说+读写(智联)/语种+水平(+熟练程度)(国能)
