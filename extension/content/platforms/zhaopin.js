// 智联招聘 (zhaopin.com) 平台适配器
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES['i.zhaopin.com']['*'] 只有 2 条 override,都是项目面板的容器级覆盖。

export function detect() {
  // 复用 getPlatformInfo().host (^i.zhaopin.com) 作为唯一来源。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}

export function getOverrides() {
  return {
    // 智联项目面板: 名称框 placeholder 只有"必填"二字,描述框是鸡汤文案,通用匹配必漏(#8)
    // 锚点也摸不到 → 面板容器级覆盖
    projectName: {
      selector: '.project-exp-edit-wrapper input[placeholder="必填"]',
    },
    projectSummary: {
      selector: '.project-exp-edit-wrapper textarea',
    },
  };
}

export function getNotes() {
  return [
    '智联简历编辑页 URL: https://i.zhaopin.com/resume/',
    '已验证字段:项目面板 .project-exp-edit-wrapper 容器内,名称框 placeholder="必填",描述框是 textarea',
    '编辑按钮 class: profile-pre-edit / job-exp-pre-item-edit / wanna-edit / project-exp-pre-item-edit / certificate-edit',
    '编辑按钮默认不可见,需要 scrollIntoView 或悬停后才显示。',
  ];
}

// 第二阶段预留接口(草案见 docs/PLATFORM_RULES.md),第三阶段消费
export function getPlatformInfo() {
  return {
    name: '智联招聘',
    host: /^i\.zhaopin\.com/, // 第三阶段 Phase 4 + 第四阶段冒烟测试收紧:^ 锚定排除 www.zhaopin.com 子串误匹配
    supportAutoFill: true,
    defaultModules: ['experience', 'projects'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
export function getModuleRules() {
  return {
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'projectName' } },
  };
}
export function getControlStrategies() {
  return { datepicker: 'native', select: 'native', textarea: 'merge' }; // 中文年月;项目描述 = summary + highlights 合并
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
