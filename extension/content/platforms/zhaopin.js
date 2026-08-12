// 智联招聘 (zhaopin.com) 平台适配器
// 当前基于首页公开 DOM 推测；真实申请页需登录态后补充

export function detect() {
  return /zhaopin\.com/.test(location.hostname);
}

export function getOverrides() {
  return {
    // 登录/注册页可见字段
    phone: {
      selector: 'input[id*="phone"], input[placeholder*="手机号"]',
    },
    smsCode: {
      selector: 'input[id*="validate_code"], input[placeholder*="验证码"]',
    },
    accept: {
      selector: 'input#accept, input[name="accept"]',
    },
    // 简历编辑页（已验证）
    fullName: {
      selector: 'input[placeholder*="真实姓名"], input[placeholder*="姓名"]',
    },
    birthDate: {
      selector: 'input[placeholder*="生日"], input[placeholder*="出生"]',
    },
    workStartDate: {
      selector: 'input[placeholder*="参加工作时间"]',
    },
    company: {
      selector: 'input[placeholder*="公司名称"]',
    },
    workContent: {
      selector: 'textarea[placeholder*="工作内容"]',
    },
    projectName: {
      selector: 'input[placeholder*="必填"]',
    },
    school: {
      selector: 'input[placeholder*="学校名称"]',
    },
    major: {
      selector: 'input[placeholder*="专业名称"]',
    },
    certificateName: {
      selector: 'input[placeholder*="必填"]',
    },
    // 简历/申请页常见字段（待进一步验证）
    email: {
      selector: 'input[type="email"], input[placeholder*="邮箱"]',
    },
    location: {
      selector: 'input[placeholder*="城市"], input[name*="city"]',
    },
    gender: {
      selector: 'input[name*="gender"], input[name*="sex"]',
    },
    experienceYears: {
      selector: 'select[name*="workYear"], input[placeholder*="工作年限"]',
    },
    title: {
      selector: 'input[placeholder*="职位"], input[name*="jobTitle"]',
    },
    summary: {
      selector: 'textarea[placeholder*="自我评价"], textarea[placeholder*="自我介绍"]',
    },
    position: {
      selector: 'input[placeholder*="职位名称"]',
    },
    degree: {
      selector: 'select[name*="degree"], input[placeholder*="学历"]',
    },
  };
}

export function getNotes() {
  return [
    '智联简历编辑页 URL: https://i.zhaopin.com/resume/',
    '已验证字段：真实姓名（placeholder="请填写真实姓名"）、生日（placeholder="请选择生日"）、参加工作时间（placeholder="请选择参加工作时间"）',
    '已验证字段：公司名称（placeholder="请输入公司名称"）、工作内容（textarea placeholder="请输入工作内容"）',
    '已验证字段：项目名称（placeholder="必填"）、项目描述（textarea placeholder="更完善的项目信息"）',
    '已验证字段：学校名称（placeholder="请输入学校名称"）、专业名称（placeholder="请输入专业名称"）、入学时间、毕业时间',
    '已验证字段：证书名称（placeholder="必填"）',
    '编辑按钮 class: profile-pre-edit / job-exp-pre-item-edit / wanna-edit / project-exp-pre-item-edit / certificate-edit',
    '编辑按钮默认不可见，需要 scrollIntoView 或悬停后才显示。',
  ];
}
