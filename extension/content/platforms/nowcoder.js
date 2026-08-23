// 牛客网 (nowcoder.com -> zhiyeapp.com 简历系统) 平台适配器
// 第五阶段(2026-08-21): 新增适配器
//
// 关键事实(从 scripts/probe/nowcoder-modules.js 实测):
//   - 简历编辑页: https://www.zhiyeapp.com/cv/edit?uuid=<UUID>
//   - SSO 跨域: nowcoder.com cookies 在 zhiyeapp.com 域名下也生效
//   - 使用 element-plus + inline edit: 点"编辑"按钮后 .module 卡片变可编辑状态(无 dialog 弹窗)
//   - 每个模块都是 .module 容器,带修饰 class:
//     .base.module / .edu.module / .edu-experience.module /
//     .work.module / .project.module / .skill.module / .target.module
//   - 字段 input 都是 el-input,placeholder 作 label(zhiyeapp 没有显式 form-item__label)
//
// selector 来源: test/probes/nowcoder.json(本地工作目录,公开仓库不含; 7 个模块共 ~52 字段)
//
// 待用户真站手测验证:模块整体流程 / 居住地 3 级联动 / 日期 picker / select 下拉点击
//
// 第五阶段实测发现(2026-08-21):
//   - 顶部导航 .nc-nav-header 有搜索框 (placeholder="搜索"), 默认 scanRoot=document 会让
//     fillRepeatedSection 扫描到它 -> 误填"蚂蚁"等导航搜索词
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
    gender: { selector: '.base.module input[placeholder="请选择"]:nth-of-type(1)' },
    phone: { selector: 'input[placeholder="请输入HR能联系上你的手机号（必填）"]' },
    email: { selector: 'input[placeholder="请输入邮箱"]' },
    qq: { selector: 'input[placeholder="请输入QQ号"]' },
    wechat: { selector: 'input[placeholder="请输入微信号"]' },
    birthDate: { selector: '.base.module input[placeholder="选择日期"]' },

    // === education (教育背景) ===
    school: { selector: '.edu.module input[placeholder="请输入学校全称"]' },
    major: { selector: '.edu.module input[placeholder="请输入专业名称"]' },
    degree: { selector: '.edu.module input[placeholder="请选择"]:nth-of-type(1)' },
    gpa: { selector: '.edu.module input[placeholder*="GPA"]' },

    // === experience (工作经历) ===
    company: { selector: '.work.module input[placeholder="请输入公司名称"]' },
    position: { selector: '.work.module input[placeholder="请输入职位名称"]' },
    summary: { selector: '.work.module textarea[placeholder*="项目本身"]' },

    // === projects (项目经历) ===
    projectName: { selector: '.project.module input[placeholder="请输入项目名称"]' },
    projectRole: { selector: '.project.module input[placeholder*="角色"]' },
    projectSummary: { selector: '.project.module textarea[placeholder*="职责"]' },

    // === skills (技能熟练度) ===

    // === profile.expectJobs / expectSalary / expectCities (求职意向) ===
    expectJobs: { selector: '.target.module input[placeholder="请输入期望职位"]' },
    expectCities: { selector: '.target.module input[placeholder="请选择"]:nth-of-type(1)' },
    expectSalary: { selector: '.target.module input[placeholder="请选择"]:nth-of-type(2)' },
    jobStatus: { selector: '.target.module input[placeholder*="随时入职"]' },
  };
}

export function getNotes() {
  return [
    '简历编辑页 URL: https://www.zhiyeapp.com/cv/edit?uuid=<UUID>',
    'SSO 跨域: nowcoder.com 登录后, zhiyeapp.com 自动同步登录态(共享 cookies 池)',
    '使用 element-plus + inline edit(不是 dialog 弹窗): 点"编辑"按钮后 .module 卡片整体进入编辑态, "取消"按钮还原',
    '模块卡片容器: .module.<key>(如 .base.module / .edu.module / .work.module), selector 靠 module class 收窄作用域',
    '字段 input 大多无 id/name, 只能靠 placeholder 定位',
    'select/date picker 也是 input[placeholder], 写值后必须派发 input/change 事件',
    '日期精度: 教育经历 / 工作经历 / 项目经历 都是 YYYY-MM',
    '⚠️ achievements vs summary: zhiyeapp 的项目经历 / 工作经历 模块只有 1 个"详细内容" textarea, 没有独立的 achievements 输入框',
    '字段结构来源: test/probes/nowcoder.json(本地工作目录,公开仓库不含; 7 模块 ~52 字段)',
  ];
}

export function getPlatformInfo() {
  return {
    name: '牛客网简历',
    host: /(?:^|\.)zhiyeapp\.com$/,
    supportAutoFill: true,
    defaultModules: ['profile', 'education', 'experience', 'projects', 'skills', 'target'],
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
      entryMarker: { field: 'name' },
    },
    target: {
      title: '求职意向',
      section: 'profile',
      isDialog: false,
      containerSelector: '.target.module',
      entryMarker: null,
      singleValue: true,
    },
  };
}

export function getControlStrategies() {
  return {
    datepicker: 'manual',
    select: 'manual',
    compositeSelect: false,
  };
}

export function getFieldTransformers() {
  return {
    date: (year, month) => `${year}-${String(month).padStart(2, '0')}`,
    gender: (cv) => String(cv || '').trim(),
  };
}

// ===== 编辑区识别 =====
const MODULE_TO_SECTION = {
  base: 'profile',
  edu: 'education',
  'edu-experience': 'experience',
  work: 'experience',
  project: 'projects',
  skill: 'skills',
  target: 'profile',
};
export function detectEditSection() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
  };
  const visibleInputs = (el) => Array.from(el.querySelectorAll('input, textarea')).filter(visible);
  const candidates = Array.from(document.querySelectorAll('.module'))
    .filter((m) => visibleInputs(m).length >= 2)
    .map((m) => {
      const cls = String(m.className);
      const modKey = cls.replace(/\s*module\s*/g, '').trim();
      return { modal: m, section: MODULE_TO_SECTION[modKey] || null };
    })
    .filter((c) => c.section);
  if (candidates.length === 1) {
    console.log('[CV Auto-Fill] nowcoder 编辑区识别:', candidates[0].section, '|', candidates[0].modal.className);
    return candidates[0];
  }
  if (candidates.length === 0) {
    return { modal: null, section: null };
  }
  console.log('[CV Auto-Fill] nowcoder 多模块同时激活:', candidates.length, '个; 用第一个');
  return candidates[0];
}

// ===== 富文本编辑器写入 =====
// zhiyeapp 项目/工作经历的"详细内容"用 TinyMCE v6(class tox tox-tinymce + textarea#mce_*),
// 外层 textarea 只是空壳, 真正的内容在 iframe body 里. setValue 写外层不生效.
//
// MV3 隔离世界: content script 的 window 与页面 window 是不同对象,
// 直接访问 window.tinymce / document.defaultView.tinymce 拿不到页面 JS 对象.
// <script>内联注入被 zhiyeapp.com CSP 拦截; chrome.scripting.executeScript 需 background 中转.
//
// 最终方案: iframe DOM 直接操作. Content script 与页面共享 DOM(只是 JS 隔离),
// 可以直接访问同源 iframe 的 contentDocument.body, 设置 innerHTML 后派发事件.
// TinyMCE 的 MutationObserver 感知变更后自动同步 undoManager / 外层 textarea.
//
// 调用方: user.js fillRepeatedSection 检测到 textarea 父级有 .tox-tinymce 时调用此方法.
export async function fillRichText(el, value) {
  const id = el.id;
  if (!id) return false;

  const html = String(value || '')
    .split(/\n+/)
    .filter(Boolean)
    .map((line) => '<p>' + line.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>')
    .join('');

  // 找到 TinyMCE 包装容器 -> iframe -> contentDocument.body
  const tinymceMain = el.closest('.tinymce_main, .tox-tinymce');
  if (!tinymceMain) {
    console.log('[CV Auto-Fill] fillRichText: 未找到 .tinymce_main/.tox-tinymce 容器');
    return false;
  }
  const iframe = tinymceMain.querySelector('iframe');
  if (!iframe || !iframe.contentDocument) {
    console.log('[CV Auto-Fill] fillRichText: 未找到 TinyMCE iframe 或 contentDocument 不可访问');
    return false;
  }
  const body = iframe.contentDocument.body;
  if (!body) {
    console.log('[CV Auto-Fill] fillRichText: iframe body 为空');
    return false;
  }

  // 1. 直接写入 iframe body 的 contenteditable 区域
  body.innerHTML = html || '<p><br></p>';

  // 2. 派发事件让 TinyMCE 的 MutationObserver 感知变更
  body.dispatchEvent(new Event('input', { bubbles: true }));
  body.dispatchEvent(new Event('change', { bubbles: true }));

  // 3. 手动同步外层 textarea (部分场景提交时读 textarea)
  el.value = body.innerHTML;

  // 4. 触发 focus → input → blur 让 Vue/element-plus 表单校验感知变更
  //    (zhiyeapp 用 element-plus 的 el-form-item 校验, 需要 input 被 focus 过才会更新 dirty 状态)
  el.focus();
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();

  console.log('[CV Auto-Fill] fillRichText: iframe body 已写入', body.innerHTML.length, '字符');
  return body.innerHTML.length > 0;
}
