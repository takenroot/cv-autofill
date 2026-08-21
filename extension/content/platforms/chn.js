// 国家能源集团招聘 (zhaopin.chnenergy.com.cn) 平台适配器
// 第四阶段骨架版 (2026-08-21): 仅实现 7 方法接口 + getNotes,getOverrides() 返回空对象。
// 真实 selector 待用户提供 cookies 后跑 test/probe-archive/probe-chenergy.js
// (及 add/tabs) 补充 probe 数据再写入。
//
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
  // TODO: 等真实 probe 数据填入 selector。
  // 当前 test/probes/chn.json 是未登录 probe 输出,fields 都是登录表单字段
  // (pidtype/pid/password/yzm1),不能作为简历表单 selector。
  // 待用户提供 cookies 跑 test/probe-archive/probe-chenergy*.js 后,
  // 把真实 id/name/placeholder 映射写到这里,平台 rules 见 docs/PLATFORM_RULES.md。
  return {};
}

export function getNotes() {
  return [
    '国家能源集团招聘 (https://zhaopin.chnenergy.com.cn) — 央企校招/社招平台',
    '第四阶段骨架版 (2026-08-21): 仅实现 7 方法接口,getOverrides() 返回空对象',
    'TODO: 真实 selector 待用户提供 cookies (test/cookies/chenergy.json) 后',
    '     跑 test/probe-archive/probe-chenergy.js + probe-chenergy-add.js + probe-chenergy-tabs.js',
    '     补充 test/probes/chn.json (当前未登录 probe 输出登录表单字段)',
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
    '填充范围 (待定):',
    '  - 决策"全平台只填三模块"在 chn 没有"项目"模块',
    '  - 暂定 defaultModules = [education, experience]',
    '  - family/certificate/summary 是否纳入待用户决策',
    '',
    '真站填充测试需 test/cookies/chenergy.json (用户提供);',
    '猎聘 IP 封控问题在 chn 不一定存在 (央企内网,未实测)',
    '',
    '离线/真站探测脚本:',
    '  - test/probe-archive/probe-chenergy.js (基本信息页)',
    '  - test/probe-archive/probe-chenergy-add.js (添加 dialog)',
    '  - test/probe-archive/probe-chenergy-tabs.js (各 Tab/模块)',
    '  - test/probes/chn.json (当前未登录 probe 输出,登录表单字段,不可用)',
  ];
}

// 第二阶段预留接口 (草案见 docs/PLATFORM_RULES.md),第三阶段消费
export function getPlatformInfo() {
  return {
    name: '国家能源集团招聘',
    host: /^zhaopin\.chnenergy\.com\.cn/, // 第四阶段:^ 锚定避免误匹配 (e.g. 类似子串域名)
    supportAutoFill: true,
    defaultModules: ['education', 'experience'], // 待真实 probe + 用户决策后调整
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
export function getModuleRules() {
  // 基于 platforms.config.json 的 10 个模块。
  // TODO: entryMarker / isDialog / dialogSelector 待真实 probe 后从 DOM 结构补全
  // (chn 弹层间是否撞名未知,先按 isDialog:true 通用处理)。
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
      entryMarker: { field: 'name' }, // 推测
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
  // TODO: 等真实 probe 数据验证。
  // chn 跟国聘都是央企/类 antd 站点,但 chn 是否 antd 技术栈未知。
  // 保守起步:全 native,等真站出现复杂控件(antd Select / 只读 datepicker)
  // 再按需细化(参考 guopin.js 的 manual / antd)。
  return { datepicker: 'native', select: 'native', textarea: 'native' };
}
export function getFieldTransformers() {
  // TODO: 等真实 probe 数据验证日期格式。
  // 国聘/猎聘/智联用中文年月(YYYY年MM月),Boss 用 YYYY-MM。
  // chn 未实测,先用通用中文占位。
  return {
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
  };
}
