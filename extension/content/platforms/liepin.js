// 猎聘 (liepin.com) 平台适配器
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES 按 editType 分组(eduExp/workExp),本文件用按 section 分组形态表达:
//   education  → 旧 eduExp
//   experience → 旧 workExp
// 引擎 getPlatformOverride(key, section) 优先按 section 命中。
//
// 反爬说明:08-18 起猎聘对自动化实例 IP 级封控,自动化验证路线报废,只能用户手动验证。

export function detect() {
  // 复用 getPlatformInfo().host (^c.liepin.com) 作为唯一来源,避免双源不一致。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}

export function getOverrides() {
  return {
    // 旧 PLATFORM_OVERRIDES['c.liepin.com'].eduExp
    education: {
      school: { selector: '#rc_select_0' }, // antd Select 虚拟下拉,需 click 打开→选选项
      degree: { selector: '#degree' }, // 学历(antd Select 搜索框)
      major: { selector: '#rc_select_2' }, // antd Select
      campus: { selector: '#experience' }, // 猎聘 eduExp 的 #experience 是"在校经历",不是工作年限(#2)
    },
    // 旧 PLATFORM_OVERRIDES['c.liepin.com'].workExp
    experience: {
      company: { selector: '#rc_select_0' }, // antd Select 虚拟下拉
      position: { selector: '#rc_select_2' }, // antd Select
      highlights: { selector: '#duty' }, // 职责业绩合并框 ← summary+achievements 合并文本
    },
  };
}

export function getNotes() {
  return [
    '猎聘简历编辑页 URL: https://c.liepin.com/resume/edit?editType=<type>&editId=<id> —— editId 必填，缺省回退 basicInfo',
    '已验证 editType: basicInfo / selfAssess / jobWant / workExp / eduExp / labels / language；editId 需点击页面上 span.action-edit 获取',
    'workExp: rc_select_0（公司，antd Select）、开始/结束时间 input、rc_select_2（职位）、textarea#duty（职责业绩）、#workType（实习 checkbox）、#shieldComp（屏蔽公司 checkbox）',
    'eduExp: rc_select_0（学校）、#degree（学历）、是否统招 checkbox、rc_select_2（专业）、开始/结束时间、textarea#experience（在校经历）',
    '表单采用 Ant Design，label 在 .ant-form-item-label 中，需特殊处理。',
    'antd Select（rc_select_*）是虚拟下拉：click 打开 → 查找选项 → click 选中，不能用 native setter 填值。',
    '08-18 后 IP+UA 级封控,自动化验证路线报废,只能用户手动验证。',
  ];
}

// 第二阶段预留接口(草案见 docs/PLATFORM_RULES.md),第三阶段消费
export function getPlatformInfo() {
  return {
    name: '猎聘',
    host: /^c\.liepin\.com/, // 第三阶段 Phase 4 + 第四阶段冒烟测试收紧:^ 锚定排除 www.liepin.com 子串误匹配
    supportAutoFill: true,
    defaultModules: ['education', 'experience'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
export function getModuleRules() {
  return {
    education: { title: '教育经历', isDialog: false, editType: 'eduExp', entryMarker: { field: 'school' } },
    experience: { title: '工作经历', isDialog: false, editType: 'workExp', entryMarker: { field: 'company' } },
  };
}
export function getControlStrategies() {
  return { datepicker: 'native', select: 'antd', textarea: 'native' }; // 中文年月;antd 虚拟下拉
}
export function getFieldTransformers() {
  return {
    // 日期: 2023.09 → 2023年9月(中文年月)
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
    startDate: (cv) => formatChineseYearMonth(cv),
    endDate: (cv) => formatChineseYearMonth(cv),
  };
}

function formatChineseYearMonth(v) {
  const m = String(v || '').match(/^(\d{4})[\.\-/年](\d{1,2})/);
  if (!m) return String(v || '');
  return `${m[1]}年${m[2].padStart(2, '0')}月`;
}
