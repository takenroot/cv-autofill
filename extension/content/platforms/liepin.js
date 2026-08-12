// 猎聘 (liepin.com) 平台适配器
// 当前基于首页公开 DOM 推测；真实申请页需登录态后补充

export function detect() {
  return /liepin\.com/.test(location.hostname);
}

export function getOverrides() {
  return {
    // 登录/注册页可见字段
    phone: {
      selector: 'input#tel, input[placeholder*="手机号"]',
    },
    smsCode: {
      selector: 'input#smsCode, input[placeholder*="验证码"]',
    },
    // 简历编辑页（已验证）
    fullName: {
      selector: 'input#realName',
    },
    birthDate: {
      selector: 'input#birthday',
    },
    workStatus: {
      selector: 'input#workStatusCode',
    },
    politicalStatus: {
      selector: 'input#politicalStatusCode',
    },
    nowSalary: {
      selector: 'input#nowSalary',
    },
    nowSalaryMonths: {
      selector: 'input#nowSalaryMonths',
    },
    wechat: {
      selector: 'input#wechat',
    },
    // 自我评价（editType=selfAssess，已验证）
    selfAssess: {
      selector: 'textarea#selfAssess',
    },
    // 求职意向（editType=jobWant&editId=<id>，已验证）
    wantSalaryLow: {
      selector: 'input#wantSalaryLow',
    },
    wantSalaryHigh: {
      selector: 'input#wantSalaryHigh',
    },
    wantSalaryMonths: {
      selector: 'input#wantSalaryMonths',
    },
    // 工作经历（editType=workExp&editId=<id>，已验证）
    // 公司/职位是 antd Select 虚拟下拉（rc_select_*），需 click 打开→选选项，不能当普通 input 填
    workDuty: {
      selector: 'textarea#duty',
    },
    workTypeIntern: {
      selector: 'input#workType', // 实习 checkbox
    },
    // 教育经历（editType=eduExp&editId=<id>，已验证）
    eduDegree: {
      selector: 'input#degree', // 学历（antd Select 搜索框）
    },
    eduExperience: {
      selector: 'textarea#experience', // 在校经历
    },
    // 技能标签（editType=labels，已验证）：input[placeholder*="请输入技能关键词"]
    skillKeyword: {
      selector: 'input[placeholder*="请输入技能关键词"]',
    },
    // 语言能力（editType=language&editId=<id>，已验证）
    langCode: {
      selector: 'input#code', // 语言
    },
    langDegree: {
      selector: 'input#degreeCode', // 熟练程度
    },
    langLevel: {
      selector: 'input#levelCode', // 语言等级
    },
    // 简历/申请页常见字段（待进一步验证）
    email: {
      selector: 'input[type="email"], input[placeholder*="邮箱"]',
    },
    location: {
      selector: 'input[placeholder*="城市"], input[name*="city"], input#rc_select_0',
    },
    gender: {
      selector: 'input[name*="gender"], input[name*="sex"]',
    },
    experienceYears: {
      selector: 'select[name*="workYear"], input[placeholder*="工作年限"], input#workStatusCode',
    },
    title: {
      selector: 'input[placeholder*="职位"], input[name*="jobTitle"]',
    },
    summary: {
      selector: 'textarea[placeholder*="自我评价"], textarea[placeholder*="自我介绍"]',
    },
    company: {
      selector: 'input[placeholder*="公司名称"]',
    },
    position: {
      selector: 'input[placeholder*="职位名称"]',
    },
    school: {
      selector: 'input[placeholder*="学校"]',
    },
    major: {
      selector: 'input[placeholder*="专业"]',
    },
    degree: {
      selector: 'select[name*="degree"], input[placeholder*="学历"]',
    },
  };
}

export function getNotes() {
  return [
    '猎聘简历编辑页 URL: https://c.liepin.com/resume/edit?editType=basicInfo',
    '已验证字段：#realName（姓名）、#birthday（出生日期）、#workStatusCode（目前状态）、#politicalStatusCode（政治面貌）、#nowSalary（月薪）、#nowSalaryMonths（月数）、#wechat（微信号）',
    '各模块编辑入口: https://c.liepin.com/resume/edit?editType=<type>&editId=<id> —— editId 必填，缺省回退 basicInfo',
    '已验证 editType: basicInfo / selfAssess / jobWant / workExp / eduExp / labels / language；editId 需点击页面上 span.action-edit 获取',
    'selfAssess: textarea#selfAssess',
    'jobWant: #wantSalaryLow / #wantSalaryHigh / #wantSalaryMonths + rc_select_0/1/2（城市/职位等 antd Select）',
    'workExp: rc_select_0（公司，antd Select）、开始/结束时间 input、rc_select_2（职位）、textarea#duty（职责业绩）、#workType（实习 checkbox）、#shieldComp（屏蔽公司 checkbox）',
    'eduExp: rc_select_0（学校）、#degree（学历）、是否统招 checkbox、rc_select_2（专业）、开始/结束时间、textarea#experience（在校经历）',
    'labels（技能标签）: input[placeholder*="请输入技能关键词"]',
    'language: #code（语言）、#degreeCode（熟练程度）、#levelCode（语言等级）',
    '该简历页未出现独立 projectExp 模块（项目经历可能挂在工作经下或简历未添加）。',
    '表单采用 Ant Design，label 在 .ant-form-item-label 中，需特殊处理。',
    'antd Select（rc_select_*）是虚拟下拉：click 打开 → 查找选项 → click 选中，不能用 native setter 填值。',
  ];
}
