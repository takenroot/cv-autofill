// Boss直聘 (zhipin.com) 平台适配器
// 基于 SingleFile 保存的真实编辑页 DOM 离线分析(test/dom/boss/,2026-08-12)
// (test/dom/ 是本地工作目录,公开仓库不含 — 见 AGENTS.md §公开仓库 vs 本地工作目录)
// ⚠️ warlock 反爬极严:自动化浏览器实例/CDP 驱动导航直接 about:blank,F12/Ctrl+S 杀标签。
//    填充执行必须寄生在用户真实浏览器内(Tampermonkey / MV3 扩展 content script)。
//
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 所有 selector 与 user.js 历史值完全一致;后续发现真站变化时改本文件,user.js 对应条目已删。
//
// 第二阶段构建脚本需要识别 ESM export 关键字,由 scripts/lib/platform-adapter-iife.js
// 剥 `export` 后包成 IIFE 注入 content.js / e2e。一律用 `export function` 形式。

export function detect() {
  // 第三阶段 Phase 4 + 第四阶段冒烟测试发现:detect 复用 getPlatformInfo().host 作唯一来源,
  // 避免双源不一致(getPlatformInfo() 已收紧为 /^zhipin\.com/ 等)。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}

export function getOverrides() {
  return {
    // 工作经历编辑页(已验证):所有字段无 id/name,全靠独特 placeholder
    company: {
      selector: 'input[placeholder*="华品博睿"]', // "例如: 北京华品博睿网络技术有限公司"
    },
    position: {
      selector: 'input[placeholder*="选择职位名称"]', // 选择器控件
    },
    workContent: {
      selector: 'textarea[placeholder*="新员工入职培训"]', // 工作内容,3000 字上限 ← summary
    },
    achievements: {
      selector: 'textarea[placeholder*="工作业绩"]', // 工作业绩,1000 字上限 ← achievements
    },
    // 教育经历编辑页(已验证)
    degree: {
      selector: 'input[placeholder*="选择学历/学制类型"]', // 组合选择器 "本科 / 全日制",走 fillBossDegree
    },
    school: {
      selector: 'input[placeholder*="例如：北京大学"]',
    },
    major: {
      selector: 'input[placeholder*="例如：计算机科学与技术"]',
    },
    // 项目经历编辑页(已验证)
    projectName: {
      selector: 'input[placeholder*="直聘网"]', // "例如: 直聘网"
    },
    projectRole: {
      selector: 'input[placeholder*="UI 设计师"]', // "例如: UI 设计师"
    },
    projectLink: {
      selector: 'input[placeholder*="github.com/erik"]',
    },
    projectSummary: {
      selector: 'textarea[placeholder*="描述该项目"]',
    },
    projectAchievements: {
      selector: 'textarea[placeholder="请填写内容"]',
    },
  };
}

export function getNotes() {
  return [
    '简历编辑页 URL: https://www.zhipin.com/web/geek/resume',
    '日期格式是 YYYY-MM(如 2025-08),不是猎聘/智联的中文年月。',
    '两个日期框共用同一 placeholder:工作经历为"选择在职时间",项目经历为"选择年月",按 DOM 顺序区分开始/结束。',
    '工作经历有工作内容(3000字)+工作业绩(1000字)两个 textarea;项目经历同理(描述+业绩)。',
    '学历是组合选择器("本科 / 全日制"),文本直接填入可能不生效,需点选。',
    '至今 checkbox 在工作经历第二个日期框附近。',
    '反爬:warlock SDK 检测自动化实例/CDP 驱动导航 → about:blank;F12、Ctrl+S 均会杀标签。',
    'API 备用通道:/wapi/zpgeek/resume/{baseinfo,workexp,eduexp,projectexp}/{query,save}.json;baseinfo query 已用 curl+cookie 验证可读,其余 query 缺未知参数(200016),save 预计需 warlock 运行时签名。',
    '离线 DOM 夹具:test/dom/boss/*.html(SingleFile 保存,本地工作目录),本地 E2E: scripts/e2e/boss.js。',
  ];
}

// 第二阶段预留接口（草案见 docs/PLATFORM_RULES.md），第三阶段消费
export function getPlatformInfo() {
  return {
    name: 'Boss直聘',
    host: /zhipin\.com/,
    supportAutoFill: true,
    defaultModules: ['education', 'experience', 'projects'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集(替代旧 RESUME_PAGE_RULES)
    resumePath: /^\/web\/geek\/resume/,
  };
}
export function getModuleRules() {
  return {
    education: { title: '教育经历', isDialog: false, entryMarker: { field: 'school' } },
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'projectName' } },
  };
}
export function getControlStrategies() {
  return { datepicker: 'native', select: 'manual', textarea: 'split', compositeSelect: true }; // compositeSelect = 启用 degree 组合选择器 fillCompositeDegree
}
export function getFieldTransformers() {
  return {
    // Boss 日期框: YYYY-MM 格式 (2023.09 → 2023-09)
    date: (year, month) => `${year}-${String(month).padStart(2, '0')}`,
    degree: (cv) => {
      // CV 只有学历时,默认补"全日制"
      const [deg, type] = String(cv).split(/[\/ ]/);
      return type ? `${deg} / ${type}` : `${deg} / 全日制`;
    },
  };
}

// Boss 学历组合选择器(#9): readonly input 点开双列面板,纯文本填入不生效。
// 引擎 fillRepeatedSection 检测到 key==='degree' 时,通过适配器调用此函数。
// 第三阶段 Phase 2: 从 user.js 整函数外置到此,只依赖标准 DOM API(click/click/MouseEvent/setTimeout),
// 不调 user.js IIFE 内部 dbg/setNativeValue 等 — 适配器代码在 IIFE 外注入,作用域隔离(见 scripts/lib/platform-adapter-iife.js)。
// 日志改用 console.log('[CV Auto-Fill]', ...) 前缀与引擎统一。
export async function fillCompositeDegree(el, degree, degreeType) {
  const want2 = degreeType || '全日制';
  const clickOption = (text) => {
    const cand = Array.from(document.querySelectorAll('li, div, span')).filter((o) => {
      const r = o.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const t = (o.innerText || '').trim();
      return t === text && !Array.from(o.children).some((c) => (c.innerText || '').trim() === t);
    });
    if (!cand.length) return false;
    cand[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    cand[0].click();
    return true;
  };
  el.click();
  await new Promise((r) => setTimeout(r, 600));
  if (!clickOption(degree)) return false;
  await new Promise((r) => setTimeout(r, 400));
  if (!clickOption(want2)) return false;
  await new Promise((r) => setTimeout(r, 300));
  return (el.value || '').includes(degree.slice(0, 2));
}
