// 国聘 (iguopin.com) 平台适配器
// 第二阶段(2026-08-21): 新建适配器文件,事实源从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES['c.iguopin.com']['*'] 只有 1 条 override (degree 消歧);
// 模块门控 + 容器收窄 + detectGpDialog 暂留 user.js,第三阶段迁移时直接消费本文件 getModuleRules。
//
// 单页 SPA(共享 /resume),无 editType 可门控;模块间 id 撞名(家庭成员 #name/#birthdate/
// #company_name 与基本信息/工作经历完全同名)。所以 override 只能放弹层间唯一 id,
// 其余靠编辑区门控 + 容器内扫描。

export function detect() {
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return /iguopin\.com/.test(host);
}

export function getOverrides() {
  return {
    // 教育弹层"学历"框 id 就叫 education;"学位细分" id=degree-fe-* 会被 /degree/i +60 抢走
    degree: { selector: '#education' },
  };
}

export function getNotes() {
  return [
    '国聘简历页 URL: https://c.iguopin.com/resume',
    '编辑区是内联展开不是弹层:点 添加/编辑 后模块内联展开 .edit-section.<模块key>-edit-section(如 work_experience-edit-section)',
    '页面上的 .ant-modal 只是"有内容未保存"确认框(按钮带空格"取 消"/"确 定"),不是表单容器',
    '弹层 id 跨模块撞名:家庭成员有 #name/#birthdate/#company_name,与基本信息/工作经历完全同名',
    '部分 id 带低代码后缀 -fe-1601-customization(telephone/email/major 等),重部署可能变;匹配靠 label/placeholder',
    'antd Select 已选值在 .ant-select-selection-item,input.value 永远读空 → occupancy 对 select 永远 empty,绑段检查靠 textarea 内容框兜底',
    'antd 日期框只读(.ant-picker / ant-input-affix-wrapper-readonly),原生写值假成功 → 策略设为 manual,不写字报"请手动点选"',
    'checkbox 会抢文本字段匹配(#block_company 含 company 得分压过真 company_name) → best-score 已跳过 checkbox/radio/file',
    '填充范围(2026-08-19 用户决策):只填 教育/工作实习/项目 三模块;基本信息/求职意向/证书/荣誉奖励/家庭成员/自我评价 一律标黄不填',
    '本地 E2E: test/e2e-gp.test.js (14 场景:模块门控/三弹层填充/家庭成员防串/占用/多段/真站回归/手动覆盖/URL过滤)',
  ];
}

// 第二阶段预留接口(草案见 docs/PLATFORM_RULES.md),第三阶段消费
export function getPlatformInfo() {
  return { name: '国聘', host: /iguopin\.com/, supportAutoFill: true, defaultModules: ['education', 'experience', 'projects'] };
}
export function getModuleRules() {
  return {
    education: {
      title: '教育经历',
      section: 'education',
      isDialog: true, // 也可能是内联展开(.edit-section.education-edit-section);detectGpDialog 优先识别内联
      dialogSelector: '.ant-modal-content',
      entryMarker: { field: 'school' },
    },
    experience: {
      title: '工作/实习经历',
      section: 'experience',
      isDialog: true,
      dialogSelector: '.ant-modal-content',
      entryMarker: { field: 'company' },
    },
    projects: {
      title: '项目经历',
      section: 'projects',
      isDialog: true,
      dialogSelector: '.ant-modal-content',
      entryMarker: { field: 'projectName' },
    },
  };
}
export function getControlStrategies() {
  // datepicker='manual': antd 只读日期框不写字,引擎报"请手动点选";不能按 readOnly 一刀切(Boss 日期也 readonly 但写入有效)
  // select='antd': rc_select_* 虚拟下拉,click 打开→轮询匹配选项→click 选中
  // textarea='native': 国聘 textarea 不是 antd 虚拟下拉,可原生 setter
  return { datepicker: 'manual', select: 'antd', textarea: 'native' };
}
export function getFieldTransformers() {
  // 国聘日期是 antd readonly 不写值,startDate/endDate 不需要转换(写到 textarea?不会,会被引擎跳过)
  // 国聘项目弹层三框: 介绍←summary、角色←role、职责←highlights("项目职责"别名)
  return {
    // 国聘日期框是 antd readonly,Phase 3 后引擎直接报"请手动点选",date 转换仅作占位
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
    projectSummary: (cv) => cv, // 保持原值,容器收窄和 field-name 映射在 fillRepeatedSection 完成
    projectAchievements: (cv) => cv,
  };
}
