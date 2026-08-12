// Boss 直聘 (zhipin.com) 平台适配器
// 当前基于首页公开 DOM 推测；真实申请页需登录态后补充

export function detect() {
  return /zhipin\.com/.test(location.hostname);
}

export function getOverrides() {
  return {
    // 登录页可见字段
    phone: {
      selector: 'input[name="phone"], input[placeholder*="手机号"], input#phone',
    },
    smsCode: {
      selector: 'input[name="phoneCode"], input[placeholder*="验证码"]',
    },
    // 简历/申请页常见字段（待登录后验证）
    fullName: {
      selector: 'input[name="name"], input[placeholder*="姓名"]',
    },
    email: {
      selector: 'input[name="email"], input[type="email"]',
    },
    location: {
      selector: 'input[name="city"], input[placeholder*="城市"]',
    },
    gender: {
      selector: 'input[name="gender"]',
    },
    birthDate: {
      selector: 'input[name="birthday"], input[type="date"]',
    },
    experienceYears: {
      selector: 'select[name="workYears"], input[placeholder*="工作年限"]',
    },
    title: {
      selector: 'input[name="position"], input[placeholder*="职位"]',
    },
    summary: {
      selector: 'textarea[name="description"], textarea[placeholder*="自我介绍"]',
    },
  };
}

export function getNotes() {
  return [
    'Boss 直聘申请流程多为聊天式/快投 widget，表单可能是动态注入的。',
    '需用 MutationObserver 监听弹窗出现后再扫描字段。',
    '首页反爬较强，无登录态时 Playwright 也可能被拦截为 about:blank。',
  ];
}
