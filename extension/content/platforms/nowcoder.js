// 牛客网 (nowcoder.com → zhiyeapp.com 简历系统) 平台适配器
// 第五阶段(2026-08-21): 新增适配器
//
// 关键事实(从 test/cdp-nowcoder-modules.js 实测):
//   - 简历编辑页: https://www.zhiyeapp.com/cv/edit?uuid=<UUID>
//   - SSO 跨域: nowcoder.com cookies 在 zhiyeapp.com 域名下也生效
//   - 使用 element-plus + inline edit: 点"编辑"按钮后 .module 卡片变可编辑状态(无 dialog 弹窗)
//   - 每个模块都是 .module 容器,带修饰 class:
//     .base.module / .edu.module / .edu-experience.module /
//     .work.module / .project.module / .skill.module / .target.module
//   - 字段 input 都是 el-input,placeholder 作 label(zhiyeapp 没有显式 form-item__label)
//
// selector 来源: test/probes/nowcoder.json(7 个模块共 ~52 字段)
//
// 待用户真站手测验证:模块整体流程 / 居住地 3 级联动 / 日期 picker / select 下拉点击

export function detect() {
  // 第三阶段 Phase 4 + 第四阶段冒烟测试发现:detect 复用 getPlatformInfo().host 作唯一来源
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}

export function getOverrides() {
  // zhiyeapp 的 input 无 id/name,全靠 placeholder 定位
  // placeholders 直接用 dump 出的真实字符串
  return {
    // === profile (基本信息) ===
    name: { selector: 'input[placeholder="请输入你的真实姓名"]' },
    gender: { selector: '.base.module input[placeholder="请选择"]:nth-of-type(1)' }, // 第一个请选择 = 性别
    phone: { selector: 'input[placeholder="请输入HR能联系上你的手机号（必填）"]' },
    email: { selector: 'input[placeholder="请输入邮箱"]' },
    qq: { selector: 'input[placeholder="请输入QQ号"]' },
    wechat: { selector: 'input[placeholder="请输入微信号"]' },
    // 居住地: 3 级 select + 1 详细地址 input
    // 引擎目前 fillProfile.location 写单一字符串,需 confirm 是否拆 province/city/district 三级
    // 暂时整段写 province(第一个),详细地址走 addressOverride
    // address: 在 cv schema 里没有,先不映射
    birthDate: { selector: '.base.module input[placeholder="选择日期"]' },

    // === education (教育背景) ===
    school: { selector: '.edu.module input[placeholder="请输入学校全称"]' },
    major: { selector: '.edu.module input[placeholder="请输入专业名称"]' },
    degree: { selector: '.edu.module input[placeholder="请选择"]:nth-of-type(1)' }, // 学历
    gpa: { selector: '.edu.module input[placeholder*="GPA"]' },
    // education startDate / endDate 由模块门控 + 占位顺序识别

    // === experience (工作经历) ===
    company: { selector: '.work.module input[placeholder="请输入公司名称"]' },
    position: { selector: '.work.module input[placeholder="请输入职位名称"]' },
    summary: { selector: '.work.module textarea[placeholder*="项目本身"]' },

    // === projects (项目经历) ===
    projectName: { selector: '.project.module input[placeholder="请输入项目名称"]' },
    projectRole: { selector: '.project.module input[placeholder*="角色"]' },
    projectSummary: { selector: '.project.module textarea[placeholder*="职责"]' },

    // === skills (技能熟练度) ===
    // skillName 由 repeated section 走 entry 内 input[placeholder="请输入与工作相关的技能"]

    // === profile.expectJobs / expectSalary / expectCities (求职意向) ===
    expectJobs: { selector: '.target.module input[placeholder="请输入期望职位"]' },
    expectCities: { selector: '.target.module input[placeholder="请选择"]:nth-of-type(1)' }, // 期望地点
    expectSalary: { selector: '.target.module input[placeholder="请选择"]:nth-of-type(2)' }, // 期望月薪
    jobStatus: { selector: '.target.module input[placeholder*="随时入职"]' },
  };
}

export function getNotes() {
  return [
    '简历编辑页 URL: https://www.zhiyeapp.com/cv/edit?uuid=<UUID>',
    'SSO 跨域: nowcoder.com 登录后, zhiyeapp.com 自动同步登录态(共享 cookies 池)',
    '使用 element-plus + inline edit(不是 dialog 弹窗): 点"编辑"按钮后 .module 卡片整体进入编辑态, "取消"按钮还原',
    '模块卡片容器: .module.<key>(如 .base.module / .edu.module / .work.module), selector 靠 module class 收窄作用域',
    '字段 input 大多无 id/name, 只能靠 placeholder 定位。placeholder 经常含中文提示文字("请输入你的真实姓名"), 改了 UI 文案会失效',
    'select/date picker 也是 input[placeholder], 写值后必须派发 input/change 事件, 然后 click 触发下拉选择(el-select 需要点 .el-select-dropdown__item)',
    '日期精度: 教育经历 / 工作经历 / 项目经历 都是 YYYY-MM(开始时间 + 结束时间), 跟 Boss 一样',
    '居住地是 3 级 select 联动(省/市/县), 当前实现只写省, 详细地址暂未映射(cv schema 无此 key)',
    '求职意向有 4 个字段: 期望职位(text) / 期望地点(select) / 期望月薪(select) / 求职状态(text)',
    '在线简历页(/cv/edit)有"知页简历"授权弹窗(用户首次进入时弹出), 用户手动同意后下次不再出现',
    '字段结构来源: test/probes/nowcoder.json(7 模块 ~52 字段)',
    '真站手测步骤: 安装扩展 → 打开 zhiyeapp.com/cv/edit?uuid=XXX → 点悬浮按钮 → 验证各模块填充效果',
    '本地探针脚本: test/cdp-nowcoder-modules.js(CDP 连接 + cookies 注入 + hover+click+inline-dump 模式)',
  ];
}

// 第二阶段预留接口(草案见 docs/PLATFORM_RULES.md), 第三阶段消费
export function getPlatformInfo() {
  return {
    name: '牛客网简历',
    host: /(?:^|\.)zhiyeapp\.com$/, // 简历编辑页在 zhiyeapp.com, 不是 nowcoder.com
    supportAutoFill: true,
    defaultModules: ['profile', 'education', 'experience', 'projects', 'skills', 'target'],
    // 第五阶段 Phase 5: URL 路径规则
    resumePath: /^\/cv\/edit/,
  };
}

export function getModuleRules() {
  return {
    profile: {
      title: '基本信息',
      section: 'profile',
      isDialog: false,
      containerSelector: '.base.module',
      entryMarker: { field: 'name' },
    },
    education: {
      title: '教育背景',
      section: 'education',
      isDialog: false,
      containerSelector: '.edu.module',
      entryMarker: { field: 'school' },
    },
    // 在校经历 = 社团组织 + 社会实践 + 奖学金 三种子模块
    // 当前 schema 用 campus 子段(不存在), 引擎默认走 experience/award 子段重复填
    // 暂时跳过, 留 TODO 等 schema 加 campus 段或用户拍板映射到 socialPractice / award
    experience: {
      title: '工作经历',
      section: 'experience',
      isDialog: false,
      containerSelector: '.work.module',
      entryMarker: { field: 'company' },
    },
    projects: {
      title: '项目经历',
      section: 'projects',
      isDialog: false,
      containerSelector: '.project.module',
      entryMarker: { field: 'projectName' },
    },
    skills: {
      title: '技能熟练度',
      section: 'skills',
      isDialog: false,
      containerSelector: '.skill.module',
      entryMarker: { field: 'name' }, // skills.name
    },
    target: {
      title: '求职意向',
      section: 'profile', // 求职意向字段在 profile 下
      isDialog: false,
      containerSelector: '.target.module',
      entryMarker: null, // 求职意向是单值, 不是 repeated section
      singleValue: true, // 标记: 只填一次, 不重复
    },
  };
}

export function getControlStrategies() {
  return {
    datepicker: 'manual', // element-plus date picker 需手动点击 → 月份面板 → 选月; 直接写 input 会假成功
    select: 'manual', // element-plus select 需要 click → dropdown → item; 直接写 input.value 不生效
    textarea: 'split',
    compositeSelect: false,
  };
}

export function getFieldTransformers() {
  return {
    // 牛客日期格式: YYYY-MM(跟 Boss 一致)
    date: (year, month) => `${year}-${String(month).padStart(2, '0')}`,
    // 性别: '男' / '女' 直接传
    gender: (cv) => String(cv || '').trim(),
  };
}
