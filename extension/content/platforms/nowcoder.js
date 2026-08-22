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
//
// 第五阶段实测发现(2026-08-21):
//   - 顶部导航 .nc-nav-header 有搜索框 (placeholder="搜索"), 默认 scanRoot=document 会让
//     fillRepeatedSection 扫描到它 → 误填"蚂蚁"等导航搜索词
//   - 修复: 加 detectEditSection() 返回当前激活编辑的 .module 容器, engine 用它做 scanRoot
//     避免跨区域误匹配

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
    // ⚠️ 期望职位: zhiyeapp 是单个 input, 但 CV 里 expectJobs 是对象 {jobType, cities, ...}
    //   engine 期望 expectJobs 是 string. 当前映射只填职位名, cities/salary 由各自字段处理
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
    '⚠️ "至今" checkbox: zhiyeapp 的项目时间/工作经历 框附近没有"至今"勾选框(2026-08-21 CDP dump 验证 form-item 只有日期 input, 无 .el-checkbox). CV 里 endDate 缺失时, 该项目填入后结束时间框为空, 用户需手动补 endDate 或勾"至今"',
    '⚠️ achievements vs summary: zhiyeapp 的项目经历 / 工作经历 模块只有 1 个"详细内容" textarea, **没有独立的 achievements 输入框**. 引擎会把 highlights 数组合并到 projectSummary / workContent, 但报告面板会标黄提示"未找到独立 achievements 框"',
    '⚠️ 多项目/多工作条目合并填充: engine 的 repeated section 默认追加/覆盖, zhiyeapp 的"新增"按钮一次只开一条空表单. 已有数据需要先删除条目再点"新增"以创建新空表单, 否则 engine 填到第一条已有记录',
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
    // textarea: 不设 split(zhiyeapp 跟 guopin 一样只有 1 个"详细内容" textarea, summary + highlights 走合并路径)
    // Boss / 猎聘 split: 设 textarea='split', engine 会拆成 projectSummary + projectAchievements 两条 keys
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

// ===== 第五阶段实测: 编辑区识别 =====
// zhiyeapp 用 inline edit, fillForm 入口默认 scanRoot=document 会扫到导航栏搜索框
// (placeholder="搜索"),导致误填。返回当前激活编辑的 .module 容器,engine 用它做 scanRoot。
// 调用方: user.js fillForm 入口, 通过 adapter.detectEditSection() 调用。
// 注意: zhiyeapp 没有"激活"概念——所有 .module 默认都可见,但只有"编辑"或"新增"按钮
// 点过的 .module 才会渲染表单 input。我们用"含 ≥2 个可见 input"作为 active 标志。
const MODULE_TO_SECTION = {
  base: 'profile',
  edu: 'education',
  'edu-experience': 'experience', // 在校经历 → 复用 experience section
  work: 'experience',
  project: 'projects',
  skill: 'skills',
  target: 'profile', // 求职意向 → profile.expectJobs 等
};
export function detectEditSection() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
  };
  const visibleInputs = (el) => Array.from(el.querySelectorAll('input, textarea')).filter(visible);
  // 找含表单 input 的 .module（已激活编辑的）
  const candidates = Array.from(document.querySelectorAll('.module'))
    .filter((m) => visibleInputs(m).length >= 2)
    .map((m) => {
      // 提取模块 key：class 里 .module 之外的修饰类
      const cls = String(m.className);
      const modKey = cls.replace(/\s*module\s*/g, '').trim();
      return { modal: m, section: MODULE_TO_SECTION[modKey] || null };
    })
    .filter((c) => c.section);
  if (candidates.length === 1) {
    console.log('[CV Auto-Fill] nowcoder 编辑区识别:', candidates[0].section, '|', candidates[0].modal.className);
    return candidates[0];
  }
  // 0 个或多个 → 返回 null 让 engine 退到默认 document 扫描
  if (candidates.length === 0) {
    return { modal: null, section: null };
  }
  // 多个：返回第一个最深的(嵌套 .module 优先),否则用第一个
  console.log('[CV Auto-Fill] nowcoder 多模块同时激活:', candidates.length, '个; 用第一个');
  return candidates[0];
}

// ===== 第五阶段实测: 富文本编辑器写入 =====
// zhiyeapp 项目/工作经历的"详细内容"用 TinyMCE v6(class `tox tox-tinymce` + textarea#mce_*),
// 外层 textarea 只是空壳, 真正的内容在 iframe body 里. setValue 写外层不生效.
// 用 TinyMCE 官方 API tinymce.get(id).setContent(html) 写入 + 手动同步 outer textarea.value
// (CDP 实测 2026-08-21: editor.setContent 后 iframe body 有内容, 但 outer.value 还是空,
//  提交时表单读 outer → 提交空内容. TinyMCE 默认不监听 save 事件同步 outer)
//
// MV3 隔离世界: content script 的 window 与页面 window 是不同对象,
// 直接访问 window.tinymce / document.defaultView.tinymce 拿不到页面 JS 对象.
// 方案: 注入 <script> 到页面主世界(MAIN world)作为桥接, content script 通过 CustomEvent 通信.
// 调用方: user.js fillRepeatedSection 检测到 textarea 父级有 .tox-tinymce 时调用此方法.
export async function fillRichText(el, value) {
  const id = el.id;
  if (!id) return false;

  const html = String(value || '')
    .split(/\n+/)
    .filter(Boolean)
    .map((line) => `<p>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
    .join('');

  // 1. 幂等注入桥接脚本(运行在页面主世界,可访问 window.tinymce)
  if (!document.querySelector('#__cv_tinymce_bridge')) {
    const bridge = document.createElement('script');
    bridge.id = '__cv_tinymce_bridge';
    bridge.textContent = [
      '(function(){',
      '  document.addEventListener("cv-fill-tinymce",function(e){',
      '    var d=e.detail,ok=false;',
      '    try{',
      '      var ed=window.tinymce&&window.tinymce.get(d.id);',
      '      if(ed){',
      '        ed.setContent(d.html);',
      '        var ta=document.getElementById(d.id);',
      '        if(ta){ta.value=ed.getContent();ta.dispatchEvent(new Event("input",{bubbles:true}));}',
      '        ok=true;',
      '      }',
      '    }catch(ex){console.error("[CV Auto-Fill] bridge error:",ex);}',
      '    document.dispatchEvent(new CustomEvent("cv-fill-tinymce-result",{detail:{ok:ok,id:d.id}}));',
      '  });',
      '})();'
    ].join('\n');
    document.documentElement.appendChild(bridge);
    bridge.remove();
  }

  // 2. 派发命令,等待桥接脚本回传结果
  return new Promise((resolve) => {
    let resolved = false;
    const handler = (e) => {
      if (resolved) return;
      if (e.detail && e.detail.id === id) {
        resolved = true;
        document.removeEventListener('cv-fill-tinymce-result', handler);
        resolve(e.detail.ok);
      }
    };
    document.addEventListener('cv-fill-tinymce-result', handler);
    document.dispatchEvent(new CustomEvent('cv-fill-tinymce', { detail: { id, html } }));
    // 超时兜底(桥接脚本 + tinymce.get 可能需要初始化时间)
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        document.removeEventListener('cv-fill-tinymce-result', handler);
        resolve(false);
      }
    }, 3000);
  });
}
