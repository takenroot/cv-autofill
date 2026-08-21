// 国家能源集团招聘 (zhaopin.chnenergy.com.cn) 平台适配器
// 第四阶段 (2026-08-21):
//   - 骨架版 commit 42de329: 7 方法接口 + getOverrides() 空对象
//   - 写真实 selector commit (本文件): probe-chenergy*.js 输出写真实 selector
//
// 当前状态 (2026-08-21 用户决策): 雪藏,不在回归测试范围。
//   - 数据/probe/selector 全部保留(花了时间的产出),但 chn 真站手测**不作为**当前阶段必做项。
//   - 原因: chn 是央企/校招网站,跟 Boss/猎聘/智联/国聘(私营招聘)业务形态完全不同:
//     无"项目经历"模块、profile 类有 30+ 中文枚举(政治面貌/籍贯等 CV 没存),
//     不是本项目"私营招聘网站简历页自动填充"的典型代表。
//   - ROADMAP §四原目标"验证低成本接入"已通过骨架版+真站手测的快速路径达成,
//     但 chn 的"接入成本"高于预期(字段语义差异大,不是单纯写适配器的事)。
//   - 未来若用户决定真正接入 chn,可基于本文件已有数据 + ROADMAP §四注释继续。
//   - 第四阶段请关注 docs/PLATFORM_RULES_ROADMAP.md §四 的状态更新。
//
// 写真实 selector 写完后,真站手测反馈(2026-08-21):
//   - '2023.07 - 2025.09' 整段填到 #sdate 起始日期 — splitPeriod 拆日期逻辑不生效,
//     或 chn 的 sdate 不是 fillRepeatedSection 的 period 拆分管线
//   - 需真站进一步迭代(已暂停,见 ROADMAP §四)
//
// 已知架构 (来自 platforms.config.json + README + probe-chenergy.js 注释):
//   - 10 个模块,分散在 /resume/* URL 下:
//     profile 类(5): 个人信息 / 取得成果 / 奖惩情况 / 爱好特长 / 首选考试城市
//     education(1): 教育经历 (dialog=true)
//     experience(1): 工作经历 (dialog=true)
// 已知架构 (来自 platforms.config.json + README + probe-chenergy.js 注释):
//   - 10 个模块,分散在 /resume/* URL 下:
//     profile 类(5): 个人信息 / 取得成果 / 奖惩情况 / 爱好特长 / 首选考试城市
//     education(1): 教育经历 (dialog=true)
//     experience(1): 工作经历 (dialog=true)
//     certificate(1): 资格证书 (dialog=true)
//     family(1): 家庭成员 (dialog=true)
//     summary(1): 自我评价
//   - 4 个模块是 dialog(点"添加/编辑"按钮后弹层填表,其它 6 个是页面内嵌表单)
//   - 不在 ROADMAP 决策"全平台只填三模块"范围内 — chn 没有"项目"模块,
//     但有"工作经历"(对应 experience)和"教育经历"(对应 education)。
//     defaultModules 暂用 [education, experience],待真实 probe 后调整。
//   - 与国聘类似:多 tab + 多 dialog,模块间可能 id 撞名(待 probe 数据验证)
//   - 反爬未实测:央企内网,猎聘 IP 封控问题不一定有,但建议首次真站验证先小流量

export function detect() {
  // 复用 getPlatformInfo().host (^zhaopin.chnenergy.com.cn) 作为唯一来源。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}

export function getOverrides() {
  // 写真实 selector (来自 probe-chenergy-add.js + probe-chenergy-tabs.js):
  //   教育经历(dialog): sdate / edate / schoolName / extfield1(major) / education(degree) / degree(degreeType)
  //   资格证书(dialog): name / lvl / getTime / unit / field1(certNo)
  //   工作经历(dialog): sdate / edate / unit / position / jobContents(summary+achievements)
  //   家庭成员(dialog): fullName / birthday / relationship / unit / position
  //   自我评价(非dialog): selfEvaluate
  //
  // 关键 id 映射:
  //   - period: splitPeriod 拆出 sdate / edate(fillRepeatedSection 自动)
  //   - CV.education.major → extfield1 (probe 字段 label 未明,推测是"专业",真站手测时验证)
  //   - CV.experience.summary + achievements → jobContents (合并 textarea)
  //   - CV.certificate.certNo → field1 (probe 显示"文号",真站验证)
  return {
    // 教育经历 dialog
    school: { selector: '#schoolName' },
    major: { selector: '#extfield1' }, // 推测 extfield1 = 专业,真站手测时验证 label
    degree: { selector: '#education' }, // select:学历
    degreeType: { selector: '#degree' }, // select:学位
    sdate: { selector: '#sdate' }, // period.start;fillRepeatedSection 自动拆 splitPeriod
    edate: { selector: '#edate' }, // period.end
    // 工作经历 dialog
    company: { selector: '#unit' },
    position: { selector: '#position' },
    jobContents: { selector: '#jobContents' }, // 合并 summary + achievements;fillRepeatedSection 用 mergedExp 逻辑
    // 家庭成员 dialog
    fullName: { selector: '#fullName' }, // family 的 name(注:与 profile 撞名但不在同页面)
    birthday: { selector: '#birthday' }, // family 的 birthday
    relationship: { selector: '#relationship' },
    // 资格证书 dialog
    certificateName: { selector: '#name' },
    certificateLevel: { selector: '#lvl' },
    getTime: { selector: '#getTime' }, // 资格取得时间
    certificateIssuer: { selector: '#unit' }, // 颁发单位
    certificateNumber: { selector: '#field1' }, // 文号(certNo),真站验证
    // 自我评价(非 dialog,直接挂在页面)
    selfEvaluate: { selector: '#selfEvaluate' }, // 写入 CV.summary
  };
}

export function getNotes() {
  return [
    '国家能源集团招聘 (https://zhaopin.chnenergy.com.cn) — 央企校招/社招平台',
    '第四阶段写真实 selector (2026-08-21): getOverrides() 写真实字段 id,5 模块填充',
    '',
    '已知架构 (来自 platforms.config.json):',
    '  - 10 个模块,分散在 /resume/* URL 下',
    '  - 4 个 dialog 模块 (点"添加/编辑"后弹层填表):',
    '    教育经历(/resume/eduList) / 资格证书(/resume/qualiList) /',
    '    工作经历(/resume/workList) / 家庭成员(/resume/familyList)',
    '  - 6 个非 dialog 模块(页面内嵌表单):',
    '    个人信息(/resume/editResume?type=1) / 取得成果(/resume/eidtAchiev) /',
    '    奖惩情况(/resume/eidtReward) / 爱好特长(/resume/eidtHobby) /',
    '    自我评价(/resume/eidtSelfEvaluate) / 首选考试城市(/resume/editFacePlace)',
    '',
    '填充范围 (用户决策 2026-08-21):',
    '  - defaultModules = [education, experience, family, certificate, summary]',
    '  - 理由: chn 无"项目"模块;education/experience/family/certificate',
    '    4 模块字段清晰典型;summary(自我评价)单 textarea 零成本',
    '  - profile 类 5 模块未纳入(字段 30+ + 中文枚举 CV 没存)',
    '',
    '已写真实 selector (本文件 getOverrides()):',
    '  教育经历: #schoolName #extfield1(major,待验证) #education #degree #sdate #edate',
    '  工作经历: #unit #position #jobContents(summary+achievements 合并)',
    '  家庭成员: #fullName #birthday #relationship',
    '  资格证书: #name #lvl #getTime #unit #field1(certNo)',
    '  自我评价: #selfEvaluate',
    '',
    '已知撞名风险(暂不处理,真站手测时验证):',
    '  - family.fullName / profile.fullName',
    '  - family.birthday / profile.birthday',
    '  - 4 个 dialog 模块的 sdate/edate(unit/position): 多 dialog 同时打开时理论撞',
    '',
    '真站手测步骤:',
    '  1. 浏览器访问 https://zhaopin.chnenergy.com.cn/resume/editResume',
    '  2. 点开"教育经历"或"工作经历"的"新增"按钮 → 弹层',
    '  3. 点扩展 popup 上传 CV JSON(已上传则跳过)',
    '  4. 点右下角"手动填充简历"按钮',
    '  5. 看效果:哪些填了 ✅ / 哪些没填(标黄) / 控制台 [CV Auto-Fill] 日志',
    '',
    '探测脚本(probe-archive/,用户已提供 chenergy.json cookies 后跑的):',
    '  - probe-chenergy.js (基本信息页 - 30+ profile 字段)',
    '  - probe-chenergy-add.js (4 个 dialog 字段)',
    '  - probe-chenergy-tabs.js (10 个模块表头+字段)',
  ];
}

// 第二阶段预留接口 (草案见 docs/PLATFORM_RULES.md),第三阶段消费
export function getPlatformInfo() {
  return {
    name: '国家能源集团招聘',
    host: /^zhaopin\.chnenergy\.com\.cn/, // 第四阶段:^ 锚定避免误匹配 (e.g. 类似子串域名)
    supportAutoFill: true,
    defaultModules: ['education', 'experience', 'family', 'certificate', 'summary'], // 用户决策(2026-08-21):chn 无"项目"模块,扩展到 5 模块;profile 类 5 模块未纳入(字段太多+中文枚举)
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
export function getModuleRules() {
  // 基于真实 probe 数据(probe-chenergy-add.js + probe-chenergy-tabs.js)。
  // dialogSelector 暂留 undefined — 真站手测时观察弹层 DOM 类名补全。
  // entryMarker 按 probe 表头字段推断。
  return {
    profile: {
      title: '个人信息',
      section: 'profile',
      isDialog: false,
    },
    education: {
      title: '教育经历',
      section: 'education',
      isDialog: true,
      dialogSelector: undefined, // TODO: 等 probe 数据填入,如 '.ant-modal-content' 或业务类名
      entryMarker: { field: 'school' }, // 推测;待 probe 验证
    },
    certificate: {
      title: '资格证书',
      section: 'certificate',
      isDialog: true,
      dialogSelector: undefined,
      entryMarker: { field: 'certificateName' },
    },
    experience: {
      title: '工作经历',
      section: 'experience',
      isDialog: true,
      dialogSelector: undefined,
      entryMarker: { field: 'company' },
    },
    family: {
      title: '家庭成员',
      section: 'family',
      isDialog: true,
      dialogSelector: undefined,
      entryMarker: { field: 'fullName' }, // 真实 probe 字段是 #fullName
    },
    summary: {
      title: '自我评价',
      section: 'summary',
      isDialog: false,
    },
    // 注:取得成果/奖惩情况/爱好特长/首选考试城市 4 个模块 section='profile',
    // 未在 defaultModules 内,引擎不会主动填充,标黄留人工。
  };
}
export function getControlStrategies() {
  // chn 用 jQuery 风格(非 antd),暂全 native。
  // 真站出现复杂控件(自定义 select/datepicker)再细化(参考 guopin.js 的 manual / antd)。
  return { datepicker: 'native', select: 'native', textarea: 'native' };
}
export function getFieldTransformers() {
  // chn 日期格式未实测,先用通用中文年月占位。
  // 真站验证若用 YYYY-MM 或 YYYY.MM 格式,改这里。
  return {
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
  };
}
