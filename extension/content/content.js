// ⚠️ 本文件由 scripts/build-extension.js 自动生成,请勿手改。
// 引擎事实源: prototype/cv-autofill.user.js
// 生成时间标记见 git 提交。
(function () {
  'use strict';

  const HIGHLIGHT_CLASS = 'cv-autofill-highlight';
  const FILLED_CLASS = 'cv-autofill-filled';

  // 统一调试日志: 控制台过滤 "[CV Auto-Fill]" 即可看到完整解析过程(2026-08-20 决策#2)
  const dbg = (...args) => console.log('[CV Auto-Fill]', ...args);

  // 只在在线简历页展示扩展功能,同域名其它页面不注入按钮/不自动填充(2026-08-20 决策#4)
  // 第三阶段 Phase 4: 旧 RESUME_PAGE_RULES 数组从 user.js 删除;改为遍历非 generic 适配器收集
  // getPlatformInfo().resumePath。第一次调用时构建 + 缓存,后续路由切换命中缓存。
  // URL 依据: test/probe-archive/ 各站 probe 脚本实测的简历页地址,见各平台 getPlatformInfo()。
  let resumePageRulesCache = null;
  function collectResumePageRules() {
    if (resumePageRulesCache !== null) return resumePageRulesCache;
    const rules = [];
    // candidates 在 PlatformRegistry 里(第一阶段基础设施),由 build-extension.js 注入;
    // generic.js 不声明 resumePath → 自然不出现在规则列表(决策 L)。
    for (const a of PlatformRegistry.candidates) {
      if (a && a.isGeneric) continue; // 跳过 generic 兜底
      const info = (typeof a.getPlatformInfo === 'function') ? a.getPlatformInfo() : null;
      if (info && info.resumePath instanceof RegExp && info.host instanceof RegExp) {
        // host 用 info.host 正则直接匹配 — 保留精确性(如 /i\.zhaopin\.com/ 排除 www.zhaopin.com)
        rules.push({ host: info.host, path: info.resumePath });
      }
    }
    resumePageRulesCache = rules;
    return rules;
  }
  function isResumePage() {
    // 测试可伪装 host/path(file:// 页面 hostname 为空)
    const host = window.__cvAutofillHostname || location.hostname;
    const path = window.__cvAutofillPath || location.pathname;
    return collectResumePageRules().some((r) => r.host.test(host) && r.path.test(path));
  }

  // ===== 1. CV 数据规范化 =====

  // 码→中文 label(与 cv config.js CODE_LABELS 一致;v2 起 degreeType/jobStatus 存码,平台选项是中文)
  const CODE_LABELS = {
    degreeType: { fulltime: '全日制', parttime: '非全日制', selftaught: '自考' },
    jobStatus: { available: '随时到岗', open: '在职-看机会', passive: '在职-暂不考虑', unavailable: '暂不找工作' },
  };
  const codeLabel = (field, code) => (CODE_LABELS[field] || {})[code] || code || '';

  function normalizeCv(raw) {
    const profile = raw.profile || {};
    const sections = raw.sections || [];

    const getSection = (type) =>
      sections.find((s) => s.type === type)?.items || [];

    const firstName = '';
    const lastName = '';
    const fullName = profile.name || '';

    // v2: startDate/endDate 双字段(endDate 省略=至今);v1 period 文本兼容读取
    const periodOf = (i) =>
      i.startDate ? `${i.startDate} - ${i.endDate || '至今'}` : i.period || '';
    const linesOf = (v) => (Array.isArray(v) ? v.join('\n') : v) || '';

    return {
      firstName,
      lastName,
      fullName,
      title: profile.title || '',
      email: profile.email || '',
      phone: profile.phone || '',
      // v2 名实合一: nativePlace=籍贯,只填籍贯框;平台的"现居地/所在地"框 cv 不存该数据,停填
      nativePlace: profile.nativePlace || profile.location || profile['所在地'] || '', // v1 双读: 老 location/中文 key 实为籍贯
      gender: profile.gender || '',
      birthDate: profile.birthDate || '',
      experienceYears: profile.workYears || profile.experience || '', // v2 workYears;v1 experience 双读
      jobStatus: codeLabel('jobStatus', profile.jobStatus || profile['求职状态'] || ''),
      github: profile.github || '',
      website: profile.website || '',
      summary: getSection('summary').join('\n'),
      experience: getSection('experience').map((i) => ({
        company: i.company || '',
        position: i.position || '',
        period: periodOf(i),
        summary: i.summary || '',
        highlights: linesOf(i.highlights) || linesOf(i.achievements), // v2 highlights;v1 achievements 双读
      })),
      education: getSection('education').map((i) => ({
        school: i.school || '',
        major: i.major || '',
        degree: i.degree || '',
        degreeType: codeLabel('degreeType', i.degreeType || ''),
        period: periodOf(i),
        campus: linesOf(i.campus),
      })),
      projects: getSection('projects').map((i) => ({
        name: i.name || '',
        role: i.role || '',
        link: i.link || '',
        period: periodOf(i),
        summary: i.summary || '',
        highlights: linesOf(i.highlights) || linesOf(i.achievements),
      })),
      skills: getSection('skills').map((i) => ({
        name: i.name || '',
        detail: i.detail || '',
      })),
      certificates: getSection('certificate').map((i) => ({
        name: i.name || '',
        issuer: i.issuer || '',
        date: i.date || i.period || '', // v2 date(单点);v1 period 双读
      })),
    };
  }

  // ===== 2. 字段解析器 =====

  const FIELD_RULES = [
    {
      key: 'fullName',
      labels: ['姓名', '名字', '真实姓名', 'full name', 'name', 'username'],
      names: [/^name$/i, /^(full[_\-]?name|real[_\-]?name|user[_\-]?name)$/i, /^姓名$/],
      placeholders: ['请输入姓名', '请输入真实姓名', '姓名', 'name'],
      autocomplete: ['name', 'full-name'],
    },
    {
      key: 'firstName',
      labels: ['名', 'first name', 'given name'],
      names: [/^first[_\-]?name$/i, /^given[_\-]?name$/i, /^名$/],
      placeholders: ['first name'],
      autocomplete: ['given-name'],
    },
    {
      key: 'lastName',
      labels: ['姓', 'last name', 'family name'],
      names: [/^last[_\-]?name$/i, /^family[_\-]?name$/i, /^姓$/],
      placeholders: ['last name'],
      autocomplete: ['family-name'],
    },
    {
      key: 'email',
      labels: ['邮箱', '电子邮件', '邮箱地址', 'email', 'e-mail'],
      names: [/^e?mail$/i, /^email[_\-]?address$/i, /^邮箱$/],
      placeholders: ['请输入邮箱', '邮箱', 'email'],
      autocomplete: ['email'],
    },
    {
      key: 'phone',
      labels: ['手机', '手机号', '手机号码', '电话', '联系电话', 'phone', 'mobile', 'tel'],
      names: [/^phone$/i, /^mobile$/i, /^tel$/i, /phone|mobile|tel/i, /^手机|电话|联系方式$/],
      placeholders: ['请输入手机号', '手机号码', '联系电话', 'phone'],
      autocomplete: ['tel', 'mobile'],
    },
    {
      key: 'location',
      labels: ['所在地', '城市', '现居城市', '工作地点', 'location', 'city'],
      names: [/^location$/i, /^city$/i, /city|location/i, /^所在地|城市|现居城市|工作地点$/],
      placeholders: ['请选择城市', '请输入城市', '所在地'],
      autocomplete: ['address-level2'],
    },
    {
      // v2 名实合一: 籍贯独立成键(cv 的 location 实为籍贯,平台的"所在地"是另一个字段)
      key: 'nativePlace',
      labels: ['籍贯', 'native place'],
      names: [/^native[_\-]?place$/i, /^籍贯$/],
      placeholders: ['请选择籍贯', '籍贯'],
      autocomplete: [],
    },
    {
      key: 'gender',
      labels: ['性别', 'gender', 'sex'],
      names: [/^gender$/i, /^sex$/i, /^性别$/],
      placeholders: ['请选择性别'],
      autocomplete: ['sex'],
    },
    {
      key: 'birthDate',
      labels: ['出生日期', '生日', '出生年月', 'birthday', 'date of birth'],
      names: [/^birth[_\-]?(date|day)$/i, /^birthday$/i, /^出生日期|生日|出生年月$/],
      placeholders: ['请选择出生日期', '出生日期'],
      autocomplete: ['bday'],
    },
    {
      key: 'experienceYears',
      labels: ['工作年限', '工作经验', '工龄', 'years of experience'],
      names: [/years|工龄/i, /^工作年限|工作经验|工龄$/], // 不匹配裸 experience: 猎聘在校经历 textarea id=#experience(#2 串扰根因)
      placeholders: ['请选择工作年限'],
    },
    {
      key: 'title',
      labels: ['职位', '应聘职位', '期望职位', 'job title'],
      names: [/^title$/i, /title|position/i, /^职位|应聘职位|期望职位$/],
      placeholders: ['请输入期望职位'],
    },
    {
      key: 'github',
      labels: ['github', 'git仓库', '个人主页'],
      names: [/^github$/i, /github/i],
      placeholders: ['github'],
    },
    {
      key: 'summary',
      labels: ['自我介绍', '个人介绍', '自我评价', '个人优势', 'summary', 'profile'],
      names: [/^summary$/i, /^profile$/i, /summary|intro|bio/i, /^自我介绍|个人介绍|自我评价|个人优势$/],
      placeholders: ['请简要介绍自己', '自我评价'],
    },
    {
      key: 'highlights',
      labels: ['工作内容', '工作职责', '主要业绩', '工作描述', 'highlights', 'responsibilities'],
      names: [/highlights|responsibilities|duty|desc/i, /^工作内容|工作职责|主要业绩|工作描述$/],
      placeholders: ['请描述工作内容', '工作职责'],
    },
    // 拆分平台(Boss): 工作内容 ← summary,业绩 ← achievements;合并平台(猎聘/智联)仍走 highlights(合并文本)
    {
      key: 'workContent',
      labels: ['工作内容', '工作描述', '职责描述'],
      names: [/^workcontent$/i, /^工作内容|工作描述|职责描述$/],
      placeholders: ['工作内容', '工作描述'],
    },
    {
      key: 'achievements',
      labels: ['工作业绩', '业绩成果', '业绩'],
      names: [/^achievements$/i, /achievement/i, /^工作业绩|业绩成果$/],
      placeholders: ['工作业绩', '业绩'],
    },
    {
      key: 'projectName',
      labels: ['项目名称'],
      names: [/^project[_\-]?name$/i, /^项目名称$/], // 不用裸 /^name$/: 猎聘项目页 #name 与姓名冲突(#3),猎聘走 override
      placeholders: ['请输入项目名称', '项目名称'],
    },
    {
      key: 'projectRole',
      labels: ['项目职务', '担任角色', '项目角色'],
      names: [/^role$/i, /^项目职务|担任角色|项目角色$/],
      placeholders: ['担任角色', '项目职务'],
    },
    {
      key: 'projectLink',
      labels: ['项目链接'],
      names: [/^(project[_\-]?)?(link|url)$/i, /^项目链接$/],
      placeholders: ['项目链接'],
    },
    {
      key: 'projectSummary',
      labels: ['项目描述', '项目介绍'],
      names: [/^project[_\-]?(desc|summary)$/i, /^项目描述|项目介绍$/],
      placeholders: ['项目描述', '描述该项目'],
    },
    {
      key: 'projectAchievements',
      labels: ['项目业绩', '项目成果', '项目职责'],
      names: [/^项目业绩|项目成果$/],
      placeholders: ['项目业绩', '项目成果', '项目职责'], // 职责也要 +30: gp 同窗"项目成果"label+placeholder 双命中 70 分,职责只 40 会被抢
    },
    {
      key: 'campus',
      labels: ['在校经历', '校园经历'],
      names: [/^campus$/i, /^在校经历|校园经历$/], // 猎聘 #experience 走 override,此处不碰
      placeholders: ['在校经历', '校园经历'],
    },
    {
      key: 'company',
      labels: ['公司名称', '公司', '企业名称', '单位名称', 'company', 'employer'],
      names: [/^company$/i, /^employer$/i, /company|employer/i, /^公司名称|公司|企业名称$/],
      placeholders: ['请输入公司名称', '公司'],
    },
    {
      key: 'position',
      labels: ['职位名称', '职位', '岗位', 'job title', 'position'],
      names: [/^position$/i, /^job[_\-]?title$/i, /position|title/i, /^职位名称|职位|岗位$/],
      placeholders: ['请输入职位名称', '职位'],
      // "期望职位"框(expectPosition)不是工作经历职位: 三模块收窄后 title 不再先占框,
      // position 会被它同分抢走(e2e 基础回归实测),含"期望"直接负分
      avoid: ['期望'],
    },
    {
      key: 'period',
      labels: ['在职时间', '工作时间', '时间', 'period', 'duration'],
      names: [/^period$/i, /^duration$/i, /period|duration/i, /^在职时间|工作时间|时间$/],
      placeholders: ['例如：2020.01 - 2023.06'],
    },
    {
      key: 'school',
      labels: ['学校名称', '学校', '院校', 'school', 'university'],
      names: [/^school$/i, /^university$/i, /school|university|college/i, /^学校名称|学校|院校$/],
      placeholders: ['请输入学校名称'],
    },
    {
      key: 'major',
      labels: ['专业', '专业名称', 'major'],
      names: [/^major$/i, /major/i, /^专业|专业名称$/],
      placeholders: ['请输入专业', '请选择专业名称'], // "请选择专业名称"压过 gp 同窗的"专业分类"(两者都中 /major/i 和"专业")
    },
    {
      key: 'degree',
      labels: ['学历', '学位', 'degree'],
      names: [/^degree$/i, /degree/i, /^学历|学位$/],
      placeholders: ['请选择学历'],
    },
  ];

  // 第三阶段 Phase 5: PLATFORM_OVERRIDES 整块删除 — 事实源全部迁移到
  // extension/content/platforms/*.js,getPlatformOverride 直接走适配器 lookupAdapterOverride。
  // 历史:第一阶段保留 PLATFORM_OVERRIDES 作为 fallback,第二阶段开始往适配器搬,
  // 第三阶段彻底清理。

  // 平台适配器注册表（第一阶段基础设施，见 docs/PLATFORM_RULES_ROADMAP.md）
  // 注册由 scripts/build-extension.js 注入，每个 platform/*.js 包裹成 IIFE 后
  // 调用 registerPlatformAdapter(adapter)。
  const PlatformRegistry = {
    candidates: [], // [{ detect(host), getOverrides(), getNotes(), isGeneric? }]
    resolved: null, // 本次填充周期内缓存的命中适配器，避免重复 detect
  };

  function registerPlatformAdapter(adapter) {
    if (adapter && typeof adapter.detect === 'function') {
      PlatformRegistry.candidates.push(adapter);
    }
  }

  function getPlatformAdapter() {
    if (PlatformRegistry.resolved !== null) return PlatformRegistry.resolved;
    const host = window.__cvAutofillHostname || location.hostname;
    // 先按 detect(host) 匹配；旧平台文件 detect() 无参，包一层 try/catch 兼容
    let matched = PlatformRegistry.candidates.find((a) => {
      try { return a.detect(host); } catch { return a.detect(); }
    });
    // 兜底：generic（标记 isGeneric）保证一定有适配器
    if (!matched) matched = PlatformRegistry.candidates.find((a) => a.isGeneric) || null;
    PlatformRegistry.resolved = matched;
    return matched;
  }

  // 解包适配器 getOverrides() 的条目：支持 string（直接 selector）或 { selector } 对象
  function unwrapOverride(entry) {
    if (!entry) return null;
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object' && typeof entry.selector === 'string') return entry.selector;
    return null;
  }

  // 从适配器 getOverrides() 中按 section 取 key
  // 支持三种形态:
  //   平铺:       { key: { selector } }                — section 忽略
  //   按 section: { education: { key: { selector } } }  — 按传入 section 命中
  //   混合:       { '*': { key: ... }, education: {...} } — '*' 兜底
  // 判定"是不是按 section 分组": 顶层任一 value 是对象且没有 .selector 字段,就当作分组形态
  function lookupAdapterOverride(ov, key, section) {
    if (!ov || typeof ov !== 'object') return null;
    const values = Object.values(ov);
    const isSectionGrouped = values.some((v) => v && typeof v === 'object' && !v.selector);
    if (!isSectionGrouped) {
      return unwrapOverride(ov[key]);
    }
    // 按 section 分组: 先 section 命中,再 '*' 兜底
    if (section && ov[section]) {
      const hit = unwrapOverride(ov[section][key]);
      if (hit) return hit;
    }
    if (ov['*']) {
      return unwrapOverride(ov['*'][key]);
    }
    return null;
  }

  // 聚合适配器能力为规范化 config 对象。第三阶段(PLATFORM_RULES_ROADMAP §三 Phase 1)新增。
  // 每个字段都有 type guard + 安全默认值 — generic.js 只暴露 detect/getOverrides/getNotes,
  // 调 getFieldTransformers 等会抛 'is not a function',此处统一兜底为 null/identity。
  // 返回对象各字段含义:
  //   platform: { name, host, supportAutoFill, defaultModules, resumePath }
  //   overrides: getOverrides() 原始结果
  //   notes: string[]
  //   moduleRules: Record<section, ModuleRule> (默认空对象)
  //   controlStrategies: { datepicker, select, textarea, ... } (默认 identity)
  //   transformers: Record<fieldName, (cv)=>string> (默认 identity passthrough)
  function getPlatformConfig(adapter) {
    if (!adapter) {
      return {
        platform: null,
        overrides: {},
        notes: [],
        moduleRules: {},
        controlStrategies: {},
        transformers: {},
      };
    }
    const platform = (typeof adapter.getPlatformInfo === 'function') ? (adapter.getPlatformInfo() || null) : null;
    const overrides = (typeof adapter.getOverrides === 'function') ? (adapter.getOverrides() || {}) : {};
    const notes = (typeof adapter.getNotes === 'function') ? (adapter.getNotes() || []) : [];
    const moduleRules = (typeof adapter.getModuleRules === 'function') ? (adapter.getModuleRules() || {}) : {};
    const controlStrategies = (typeof adapter.getControlStrategies === 'function') ? (adapter.getControlStrategies() || {}) : {};
    const transformers = (typeof adapter.getFieldTransformers === 'function') ? (adapter.getFieldTransformers() || {}) : {};
    return { platform, overrides, notes, moduleRules, controlStrategies, transformers };
  }

  function getPlatformOverride(key, section = null) {
    // 第三阶段 Phase 5: PLATFORM_OVERRIDES 已删除,直接走适配器。
    // 适配器 getOverrides() 返回平铺或按 section 分组,lookupAdapterOverride 处理两种形态。
    const adapter = getPlatformAdapter();
    if (adapter && typeof adapter.getOverrides === 'function') {
      try {
        const ov = adapter.getOverrides();
        return lookupAdapterOverride(ov, key, section);
      } catch {
        return null;
      }
    }
    return null;
  }

  function getFieldText(el) {
    const texts = [];

    // label[for]
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) texts.push(label.innerText);
    }

    // aria-label
    if (el.getAttribute('aria-label')) texts.push(el.getAttribute('aria-label'));

    // aria-labelledby
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const labelText = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.innerText)
        .filter(Boolean)
        .join(' ');
      if (labelText) texts.push(labelText);
    }

    // placeholder
    if (el.placeholder) texts.push(el.placeholder);

    // name / id
    if (el.name) texts.push(el.name);
    if (el.id) texts.push(el.id);

    // 父级 label / fieldset legend / 附近标题
    const parentLabel = el.closest('label');
    if (parentLabel) texts.push(parentLabel.innerText);

    const fieldset = el.closest('fieldset');
    if (fieldset) {
      const legend = fieldset.querySelector('legend');
      if (legend) texts.push(legend.innerText);
    }

    // 前一个兄弟或父级前的标题
    let prev = el.previousElementSibling;
    if (prev) texts.push(prev.innerText);

    const parent = el.parentElement;
    if (parent) {
      const firstText = parent.innerText?.split('\n')[0];
      if (firstText) texts.push(firstText);
    }

    return texts.filter(Boolean).join(' ').toLowerCase();
  }

  function matchScore(el, rule) {
    let score = 0;
    const text = getFieldText(el);

    // autocomplete 最强信号
    const auto = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (rule.autocomplete && rule.autocomplete.some((a) => auto.includes(a))) {
      score += 100;
    }

    // name/id 正则（去除首尾空白，避免 undefined 字符串）
    const nameId = ((el.name || '') + ' ' + (el.id || '')).trim().toLowerCase();
    if (rule.names && rule.names.some((re) => re.test(nameId))) {
      score += 60;
    }

    // label/placeholder/上下文 关键词匹配
    if (rule.labels) {
      for (const kw of rule.labels) {
        if (text.includes(kw.toLowerCase())) {
          score += 40;
          break;
        }
      }
    }

    if (rule.placeholders) {
      for (const kw of rule.placeholders) {
        if (text.includes(kw.toLowerCase())) {
          score += 30;
          break;
        }
      }
    }

    // 负向关键词: 同名字段的"李鬼框"(如"期望职位"之于工作经历职位)
    if (rule.avoid && rule.avoid.some((kw) => text.includes(kw.toLowerCase()))) {
      score -= 60;
    }

    return score;
  }

  function detectFields(root = document) {
    const inputs = Array.from(
      root.querySelectorAll('input, textarea, select')
    ).filter((el) => {
      const type = el.type;
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'image') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const result = {};
    const used = new Set();

    for (const rule of FIELD_RULES) {
      let bestEl = null;
      let bestScore = 0;

      for (const el of inputs) {
        if (used.has(el)) continue;
        const score = matchScore(el, rule);
        if (score > bestScore) {
          bestScore = score;
          bestEl = el;
        }
      }

      if (bestEl && bestScore >= 50) {
        result[rule.key] = { el: bestEl, score: bestScore };
        used.add(bestEl);
      }
    }

    return result;
  }

  // ===== 3. 填充器 =====

  // 用原生 setter 绕过 React/Vue 受控组件对 .value 的拦截
  // （直接 el.value = x 会被框架内部状态覆盖回去）
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
  }

  // antd Select 虚拟下拉（rc_select_*）填充：click 打开 → 输入触发搜索 → 点匹配选项
  // 公司/学校/职位这类是服务端搜索，选项异步出现，必须轮询等待
  function isAntSelectInput(el) {
    return el.tagName === 'INPUT' && !!el.closest('.ant-select');
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function fillAntSelect(el, value, timeout = 8000) {
    const wantFull = String(value).trim().toLowerCase();
    // 公司全称带（内蒙古）这类括号后缀时服务端搜不到 → 降级查询序列
    const stripped = String(value).replace(/[（(].*$/, '').trim();
    const wantStripped = stripped.toLowerCase();

    const pollOptions = async (deadline, accept) => {
      while (Date.now() < deadline) {
        const options = Array.from(
          document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
        ).filter((o) => o.getBoundingClientRect().height > 0);
        const match = accept(options);
        if (match) {
          match.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          await sleep(100);
          return true;
        }
        await sleep(120);
      }
      return false;
    };

    const textOf = (o) => ((o.textContent || '') + ' ' + (o.getAttribute('title') || '')).toLowerCase();

    // readOnly 搜索框 = 静态选项下拉（如学历）：点击打开即可，不能输入
    if (el.readOnly) {
      const selector = el.closest('.ant-select')?.querySelector('.ant-select-selector');
      (selector || el).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      const ok = await pollOptions(Date.now() + timeout, (options) =>
        options.find((o) => textOf(o).includes(wantFull) || textOf(o).includes(wantStripped))
      );
      if (ok) console.log('[CV Auto-Fill] antd select filled:', value);
      else console.log('[CV Auto-Fill] antd select timeout (static), want:', value);
      return ok;
    }

    // 搜索型（AutoComplete）：mousedown 会误关已开的下拉；
    // 每次重试前清空 + input 事件重置组件搜索状态，否则新搜索不触发
    const queries = [...new Set([String(value).trim(), stripped, stripped.slice(0, 6)].filter((q) => q && q.length >= 2))];
    for (const query of queries) {
      el.focus();
      setNativeValue(el, '');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(200);
      setNativeValue(el, query);
      el.dispatchEvent(new Event('input', { bubbles: true }));

      const ok = await pollOptions(Date.now() + 3500, (options) => {
        // 优先按去括号全称匹配（最严），缩短查询后兜底接受唯一选项
        const strict = options.find((o) => textOf(o).includes(wantFull) || textOf(o).includes(wantStripped));
        if (strict) return strict;
        if (query !== queries[0] && options.length === 1 && textOf(options[0]).includes(query.toLowerCase())) {
          return options[0];
        }
        return null;
      });
      if (ok) {
        console.log('[CV Auto-Fill] antd select filled:', value, query !== String(value).trim() ? `(via "${query}")` : '');
        return true;
      }
      console.log('[CV Auto-Fill] antd select query exhausted:', query);
    }
    console.log('[CV Auto-Fill] antd select failed, want:', value);
    return false;
  }

  function dispatchEvents(el) {
    el.dispatchEvent(new Event('focus', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  const SELECT_MAPS = {
    workYears: {
      '应届生': ['0', '应届'],
      '1年以下': ['1'],
      '1-3年': ['3'],
      '3-5年': ['5'],
      '5-10年': ['10'],
      '10年以上': ['99'],
    },
    degree: {
      '大专': ['1'],
      '本科': ['2'],
      '硕士': ['3'],
      '博士': ['4'],
    },
  };

  function normalizeYears(yearsText) {
    const m = String(yearsText).match(/(\d+)/);
    if (!m) return '';
    const y = parseInt(m[1], 10);
    if (y < 1) return '0';
    if (y < 3) return '1';
    if (y < 5) return '3';
    if (y < 10) return '5';
    return '99';
  }

  // "2023.09 - 2025.07" / "2023年9月-2025年7月" → { start: '2023年09月', end: '2025年07月', current: false }
  // current=true 表示原文写着"至今"（对应站点的至今 checkbox，而非结束日期）
  function splitPeriod(period) {
    // 分隔符后面必须跟 4 位年份才切开: "2025-08 - 2026-08"(v2 破折号格式)内部的 - 不是分隔符
    // "至今/现在"先剥离再解析: "2026-08 - 至今" 不切分,parts 只有一段,若带着"至今"
    // 进 formatCnDate 会把 start 也误判 null(2026-08-20 真站项目模块 bug)
    const current = /至今|现在|now/i.test(String(period));
    const cleaned = String(period).replace(/至今|现在|now/gi, '');
    const parts = cleaned.split(/\s*[-–—~]\s*(?=\d{4})/).map((s) => s.trim()).filter(Boolean);
    return {
      start: formatCnDate(parts[0]),
      end: formatCnDate(parts[1]),
      current,
    };
  }

  function formatCnDate(s) {
    if (!s) return null;
    if (/至今|现在|今|now/i.test(s)) return null;
    const m = String(s).match(/(\d{4})\D*(\d{1,2})/);
    if (!m) return null;
    // 第三阶段 Phase 1: 日期格式从适配器 transformers.date 读取。
    // 默认行为是中文年月（与原"猎聘/智联/其它"路径一致）;Boss 直聘等用 YYYY-MM 格式的平台
    // 在其适配器 getFieldTransformers() 里声明 date 覆盖此默认。
    // 文件: prototype/cv-autofill.user.js — 引擎不再有 host.includes('zhipin.com') 这类硬编码判断。
    const dateTransformer = getPlatformConfig(getPlatformAdapter()).transformers.date;
    if (typeof dateTransformer === 'function') {
      return dateTransformer(m[1], m[2]);
    }
    return `${m[1]}年${m[2].padStart(2, '0')}月`;
  }

  async function setValue(el, value, key) {
    if (!value && value !== 0) return false;

    // antd Select 虚拟下拉：返回 Promise，调用方需 await
    if (isAntSelectInput(el)) return fillAntSelect(el, value);

    const tag = el.tagName.toLowerCase();
    const type = el.type;

    if (tag === 'select') {
      const options = Array.from(el.options);
      const want = String(value).toLowerCase();

      // 1. 直接文本或 value 包含匹配
      let matchIndex = options.findIndex((opt) =>
        [opt.value, opt.text].some((t) => t && t.toLowerCase().includes(want))
      );

      // 2. 使用预定义映射表（CV 文本 -> option value）
      if (matchIndex < 0 && key && SELECT_MAPS[key]) {
        const map = SELECT_MAPS[key];
        for (const [labelText, candidates] of Object.entries(map)) {
          if (labelText.includes(value) || String(value).includes(labelText)) {
            matchIndex = options.findIndex((opt) =>
              candidates.some((c) => opt.value === c || opt.text.includes(c))
            );
            if (matchIndex >= 0) break;
          }
        }
      }

      // 3. 工作年限特殊解析：从 "5年" 推导 select value
      if (matchIndex < 0 && key === 'experienceYears') {
        const code = normalizeYears(value);
        matchIndex = options.findIndex((opt) => opt.value === code);
      }

      if (matchIndex >= 0) {
        el.selectedIndex = matchIndex;
        dispatchEvents(el);
        return true;
      }
      return false;
    }

    if (type === 'radio' || type === 'checkbox') {
      if (el.name && /gender|sex|性别/.test(el.name)) {
        const v = String(value);
        const radios = type === 'radio' ? document.getElementsByName(el.name) : [el];
        for (const r of Array.from(radios)) {
          const label = getFieldText(r);
          if (
            (v.includes('男') && (label.includes('男') || r.value === '1' || r.value === 'male')) ||
            (v.includes('女') && (label.includes('女') || r.value === '2' || r.value === 'female'))
          ) {
            r.checked = true;
            dispatchEvents(r);
            return true;
          }
        }
      }
      return false;
    }

    if (tag === 'input' || tag === 'textarea') {
      // 第五阶段: 富文本编辑器(TinyMCE/UEditor) 走适配器 fillRichText, 外层 textarea 只是空壳.
      // 检测: textarea 父级含富文本 class:
      //   .tinymce_main (zhiyeapp 自定义包装层, 真实 TinyMCE 编辑器都在这下面)
      //   .tox-tinymce / .tox-edit-area (TinyMCE 渲染层)
      //   .edui-body (UEditor)
      //   [class*=editor]:not([class*=editor-header]) (兜底: 含 'editor' 但不含 'editor-header')
      // 注意: textarea 自己 id 形如 'mce_0', 即使父级匹配失败, 适配器也可以靠 id 找到 tinymce 实例.
      if (tag === 'textarea') {
        const richHost = el.closest('.tinymce_main, .tox-tinymce, .tox-edit-area, .edui-body, [class*=editor]:not([class*=editor-header])');
        const looksLikeMce = /^mce_\d+$/.test(el.id || '');
        console.log('[CV Auto-Fill] setValue textarea:', { id: el.id, placeholder: (el.placeholder || '').slice(0, 30), richHost: !!richHost, looksLikeMce });
        if (richHost || looksLikeMce) {
          const adapterRich = getPlatformAdapter();
          console.log('[CV Auto-Fill]   adapter has fillRichText:', typeof (adapterRich && adapterRich.fillRichText));
          if (adapterRich && typeof adapterRich.fillRichText === 'function') {
            const ok = await adapterRich.fillRichText(el, value);
            console.log('[CV Auto-Fill]   fillRichText result:', ok);
            if (ok) return true;
          }
        }
      }
      el.focus();
      setNativeValue(el, String(value));
      dispatchEvents(el);
      return true;
    }

    return false;
  }

  // ===== 4. 主填充逻辑 =====

  // 多段经历(#5): 填"页面上还没有"的第一段,而不是永远填第一段。
  // 数据源修正(2026-08-18 用户指出+夹具证实): Boss 打开某段的编辑/添加面板后,
  // 该段已存条目列表会从 DOM 消失(面板顶替列表位置)——面板打开后再扫 innerText
  // 永远扫不到 → 必须在面板未开时提前快照,填充时用 快照∪当前文本。
  // 双层: 内存(同页 SPA DOM 替换) + sessionStorage(跨导航,猎聘主页→editType 独立页)。
  const SEEN_KEY = 'cv_seen_text_' + (window.__cvAutofillHostname || location.hostname);
  let seenTextMem = '';

  const normText = (s) => String(s || '').replace(/[\s()（）]/g, '');

  // 面板开着时不快照(此刻列表已消失,快照只会缩水)
  function snapshotVisibleText() {
    if (hasUnfilledAnchor()) return;
    const t = normText(document.body.innerText);
    if (t.length < 50) return;
    seenTextMem = t;
    try { sessionStorage.setItem(SEEN_KEY, t); } catch {}
  }

  function seenText() {
    let ss = '';
    try { ss = sessionStorage.getItem(SEEN_KEY) || ''; } catch {}
    return seenTextMem + ss + normText(document.body.innerText);
  }

  function isEntryOnPage(parts) {
    const text = seenText();
    return parts.filter(Boolean).every((p) => text.includes(normText(p)));
  }
  function pickEntry(items, idPartsOf) {
    const idx = items.findIndex((it) => !isEntryOnPage(idPartsOf(it)));
    return idx < 0 ? null : { item: items[idx], index: idx };
  }

  // 手动选段(多段经历箭头选择器): 用户拨过箭头的 section 用指定下标,
  // 没拨过的走 pickEntry 自动选"页面上没有的第一段"。sessionStorage 存,刷新不丢。
  const PICK_KEY = 'cv_pick_idx_' + (window.__cvAutofillHostname || location.hostname);
  function getPicks() {
    try { return JSON.parse(sessionStorage.getItem(PICK_KEY) || '{}'); } catch { return {}; }
  }
  function setPick(section, idx) {
    const p = getPicks();
    p[section] = idx;
    try { sessionStorage.setItem(PICK_KEY, JSON.stringify(p)); } catch {}
  }
  const SECTION_META = {
    experience: { name: '工作', items: (cv) => cv.experience, id: (e) => [e.company, e.position], text: (e) => `${e.position || ''} · ${e.company || ''}` },
    education: { name: '教育', items: (cv) => cv.education, id: (e) => [e.school, e.major], text: (e) => `${e.school || ''} · ${e.major || ''}` },
    projects: { name: '项目', items: (cv) => cv.projects, id: (p) => [p.name], text: (p) => p.name || '' },
  };
  // 返回 {item, index, manual} | null(自动路径下全部已存在)
  function resolveEntry(section, items) {
    const sel = getPicks()[section];
    if (Number.isInteger(sel) && sel >= 0 && sel < items.length) return { item: items[sel], index: sel, manual: true };
    const p = pickEntry(items, SECTION_META[section].id);
    return p && { ...p, manual: false };
  }
  // 手动模式(决策#3): 全部已存在时不再跳过——按拨箭头选的段(没拨则第 1 段)覆盖填入,
  // override 标记让调用处在报告里注明这是覆盖重填
  function resolveEntryForMode(section, items, isManual) {
    const p = resolveEntry(section, items);
    if (p) return p;
    if (!isManual || !items.length) return null;
    const sel = getPicks()[section];
    const idx = Number.isInteger(sel) && sel >= 0 && sel < items.length ? sel : 0;
    return { item: items[idx], index: idx, manual: true, override: true };
  }

  // 已有内容不覆盖: 空框才填;已是目标值→标绿报"未改动";不同内容→skipped 报原因
  // 返回 'empty' | 'same' | 'diff'
  // radio/checkbox 的 value 是固有属性不是用户内容,不参与占用判断
  function occupancy(el, value) {
    if (el.type === 'radio' || el.type === 'checkbox') return 'empty';
    const cur = el.value;
    if (!cur) return 'empty';
    return normText(cur) === normText(value) ? 'same' : 'diff';
  }

  // 国聘(iguopin): 单页 SPA,共享 /resume 无 URL 参数。
  // 真站实测(2026-08-20, test/dom/gp/): 不是弹层!点 添加/编辑 后表单是**模块内联展开**的
  // `.edit-section.<模块key>-edit-section`(如 work_experience-edit-section);
  // 页面上的 ant-modal 是"有内容未保存"确认框,没有输入框,绝不能当表单容器。
  // 只支持 教育/工作实习/项目 三个模块,其余(或无编辑区)返回 null。
  // 第三阶段 Phase 3: 整函数 + 内部分解迁至 extension/content/platforms/guopin.js detectEditSection。
  // 调用点 (fillForm 入口) 改为读 adapter.detectEditSection()。通用 JS 工具(visible/normText 等)
  // user.js 内置实现,适配器不依赖。

  // mode: 'auto'(watchPanels 自动触发,占用保护全开) / 'manual'(用户点按钮,2026-08-20 决策#3:
  // 手动模式下占用保护不生效——已有内容直接覆盖重填,解决"填错了换一段重填填不上")
  async function fillForm(cv, mode = 'auto') {
    const isManual = mode === 'manual';
    dbg('fillForm 开始 | host:', window.__cvAutofillHostname || location.hostname, '| url:', location.pathname, '| mode:', mode);
    // 第三阶段 Phase 3: 任何导出 detectEditSection 的适配器都可用它收窄 scanRoot(国聘/牛客等)。
    // isGp 仅标记"国聘特有的项目三框拆分"语义,不再复用 detectEditSection 判据。
    const adapterPhase3 = getPlatformAdapter();
    const hasEditSection = !!(adapterPhase3 && typeof adapterPhase3.detectEditSection === 'function');
    const editSectionResult = hasEditSection ? adapterPhase3.detectEditSection() : { modal: null, section: null };
    // 填充扫描收窄到弹层容器,消除跨弹层/背景页 id 歧义
    const scanRoot = editSectionResult?.modal || document;
    // isGp: 仅国聘走项目三框拆分(summary/role/highlights 分别填);牛客等平台走 else 分支(mergedProj 合并填)
    const isGp = !!(adapterPhase3 && typeof adapterPhase3.getPlatformInfo === 'function' && adapterPhase3.getPlatformInfo()?.name === '国聘');
    // 手动重填: 清掉上轮填充的标绿,允许同模块反复填
    if (isManual) {
      const n = scanRoot.querySelectorAll('.' + FILLED_CLASS).length;
      scanRoot.querySelectorAll('.' + FILLED_CLASS).forEach((el) => el.classList.remove(FILLED_CLASS));
      if (n) dbg('手动模式: 清除上轮填充标记', n, '处');
    }
    const fields = detectFields(scanRoot);
    dbg('detectFields 匹配:', Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, `${f.el.id || f.el.placeholder || f.el.tagName}(${f.score})`])));
    const report = { filled: [], skipped: [], unknown: [] };

    // 模块页门控：猎聘 eduExp 页只填 education，workExp 页只填 experience，
    // 否则 experience 会抢走 eduExp 页的开始/结束时间框
    const editType = new URLSearchParams(location.search).get('editType') || '';
    let onlySection = { workExp: 'experience', eduExp: 'education', projectExp: 'projects' }[editType];
    // 国聘: onlySection 由弹层标题决定,不走 editType/锚点推断
    if (isGp) onlySection = editSectionResult.section;

    // (2026-08-20 决策#5) 全平台只填 教育/工作/项目 三模块;基本信息等 profile 字段不再填充,
    // 原 profile mappings 块已删除(历史见 git)。非目标区域的可见输入框一律标黄留人工。

    // 智联等内联面板没有 URL 参数：按可见锚点字段推断当前打开的模块
    // （看到"公司名称"就是工作经历面板，看到"学校名称"就是教育面板；多个锚点说明是整页表单，不门控）
    // 国聘已由弹层标题门控,跳过锚点推断
    if (!onlySection && !isGp) {
      const visibleInputs = Array.from(document.querySelectorAll('input, textarea')).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      const has = (re) => visibleInputs.some((el) => re.test(el.placeholder || ''));
      const anchors = [];
      if (has(/公司名称|工作单位|单位名称|华品博睿/)) anchors.push('experience');
      if (has(/学校名称|院校名称|例如：北京大学/)) anchors.push('education');
      if (has(/项目名称|直聘网/)) anchors.push('projects');
      // 智联项目面板 placeholder 无信号("必填"),用容器类做锚点
      const projPanel = document.querySelector('.project-exp-edit-wrapper');
      if (projPanel && projPanel.getBoundingClientRect().width > 0) anchors.push('projects');
      if (anchors.length === 1) onlySection = anchors[0];
    }

    // 国聘非目标弹层(基本信息/求职意向/证书/荣誉/家庭成员/自我评价,或无弹层): 只标黄不填
    if (isGp && !onlySection) {
      highlightUnknown(fields, report, scanRoot);
      console.log('[CV Auto-Fill] Report:', report);
      return report;
    }

    // 第三阶段 Phase 2: 工作内容/业绩拆框行为从 host.includes('zhipin.com') 改为读
    // config.controlStrategies.textarea === 'split'。zhipin.js 设 'split'(Boss 双框 #4),
    // 其它适配器不设或设 'merge'(猎聘/智联默认合并填入一个 textarea)。
    const isSplitContent = getPlatformConfig(getPlatformAdapter()).controlStrategies.textarea === 'split';

    // 身份字段(公司/学校/项目名)的元素定位:覆盖选择器优先,否则按规则打分。
    // 用于"编辑面板绑定检查":面板身份框已被占用且≠CV 选中段 → 整段不填,防止串数据(#5)
    // section 从身份字段推断:适配器可按 section 区分 selector(如猎聘 eduExp.school / workExp.company)
    function findFieldEl(key, root = document) {
      const identitySection = { company: 'experience', school: 'education', projectName: 'projects' }[key] || null;
      const sel = getPlatformOverride(key, identitySection);
      if (sel) {
        const el = root.querySelector(sel);
        if (el) return el;
      }
      const rule = FIELD_RULES.find((r) => r.key === key) || { labels: [key], names: [new RegExp(key, 'i')] };
      let best = null;
      for (const el of root.querySelectorAll('input, textarea, select')) {
        if (['hidden', 'submit', 'button'].includes(el.type)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (matchScore(el, rule) >= 30) {
          best = el;
          break;
        }
      }
      return best;
    }
    // 编辑面板绑定检查(#5): 面板上任何"强字段"(身份框+内容框)已有≠CV 选中段的内容,
    // 说明面板属于别的已存条目 → 整段不填,防止把下一段数据串进旧条目。
    // (只查身份框不够:智联编辑面板的公司/职位是自定义组件,input.value 读不到)
    // 返回占用它的 key,未占用返回 null
    function panelBoundToOther(pairs, root = document) {
      for (const [key, value] of pairs) {
        if (!value) continue;
        const el = findFieldEl(key, root);
        if (el && occupancy(el, value) === 'diff') return key;
      }
      return null;
    }

    // 工作经历：Boss 拆成 工作内容←summary + 业绩←achievements;其他平台合并进一个框
    // #5: 按 公司+职位 在页面文本里识别已存在条目,填"CV 有而页面没有"的第一段
    if ((!onlySection || onlySection === 'experience') && cv.experience.length > 0) {
      const picked = resolveEntryForMode('experience', cv.experience, isManual);
      dbg('选段 experience:', picked ? `第 ${picked.index + 1} 段(${picked.manual ? '手动' : '自动'}${picked.override ? ',覆盖重填' : ''})` : '全部已存在,跳过');
      if (!picked) {
        report.filled.push({ key: 'experience', value: `CV ${cv.experience.length} 段页面上都已存在,跳过` });
      } else {
      const exp = picked.item;
      const mergedExp = [exp.summary, exp.highlights].filter(Boolean).join('\n');
      // 整段保护仅自动模式(决策#3): 手动模式用户明确要重填,直接覆盖
      const boundBy = isManual ? null : panelBoundToOther([
        ['company', exp.company],
        [isSplitContent ? 'workContent' : 'highlights', isSplitContent ? exp.summary : mergedExp],
      ], scanRoot);
      if (boundBy) {
        dbg('整段保护命中 experience:', boundBy);
        report.skipped.push({ key: 'experience', reason: `面板已有"${boundBy}"的其他内容,未填充(防止串改已存条目)` });
      } else {
        const label = `experience[${picked.index}]`;
        if (picked.override) report.filled.push({ key: 'experience', value: `页面已存在同名片段,按第 ${picked.index + 1} 段覆盖填入` });
        else if (picked.manual) report.filled.push({ key: 'experience', value: `手动选择第 ${picked.index + 1} 段` });
        else if (picked.index > 0) report.filled.push({ key: 'experience', value: `前 ${picked.index} 段已在页面,填第 ${picked.index + 1} 段` });
        if (isSplitContent) {
          await fillRepeatedSection(
            ['company', 'position', 'period', 'workContent', 'achievements'],
            { ...exp, workContent: exp.summary, achievements: exp.highlights },
            report,
            label,
            scanRoot,
            isManual,
            'experience'
          );
        } else {
          await fillRepeatedSection(['company', 'position', 'period', 'highlights'], { ...exp, highlights: mergedExp }, report, label, scanRoot, isManual, 'experience');
        }
      }
      }
    }

    // 教育背景(#5: 按 学校+专业 识别已存在条目)
    if ((!onlySection || onlySection === 'education') && cv.education.length > 0) {
      const picked = resolveEntryForMode('education', cv.education, isManual);
      dbg('选段 education:', picked ? `第 ${picked.index + 1} 段(${picked.manual ? '手动' : '自动'}${picked.override ? ',覆盖重填' : ''})` : '全部已存在,跳过');
      if (!picked) {
        report.filled.push({ key: 'education', value: `CV ${cv.education.length} 段页面上都已存在,跳过` });
      } else {
        const boundBy = isManual ? null : panelBoundToOther([
          ['school', picked.item.school],
          ['major', picked.item.major],
        ], scanRoot);
        if (boundBy) {
          dbg('整段保护命中 education:', boundBy);
          report.skipped.push({ key: 'education', reason: `面板已有"${boundBy}"的其他内容,未填充(防止串改已存条目)` });
        } else {
          const label = `education[${picked.index}]`;
          if (picked.override) report.filled.push({ key: 'education', value: `页面已存在同名片段,按第 ${picked.index + 1} 段覆盖填入` });
          else if (picked.manual) report.filled.push({ key: 'education', value: `手动选择第 ${picked.index + 1} 段` });
          else if (picked.index > 0) report.filled.push({ key: 'education', value: `前 ${picked.index} 段已在页面,填第 ${picked.index + 1} 段` });
          await fillRepeatedSection(['school', 'major', 'degree', 'period', 'campus'], picked.item, report, label, scanRoot, isManual, 'education');
        }
      }
    }

    // 项目经历(#6: 此前整个 section 缺失,Boss 项目页零填充;智联描述+业绩合并一整块)
    // #5: 按项目名识别已存在条目
    if ((!onlySection || onlySection === 'projects') && cv.projects.length > 0) {
      const picked = resolveEntryForMode('projects', cv.projects, isManual);
      dbg('选段 projects:', picked ? `第 ${picked.index + 1} 段(${picked.manual ? '手动' : '自动'}${picked.override ? ',覆盖重填' : ''})` : '全部已存在,跳过');
      if (!picked) {
        report.filled.push({ key: 'projects', value: `CV ${cv.projects.length} 段页面上都已存在,跳过` });
      } else {
        const proj = picked.item;
        const mergedProj = [proj.summary, proj.highlights].filter(Boolean).join('\n');
        const boundBy = isManual ? null : panelBoundToOther([
          ['projectName', proj.name],
          ['projectSummary', isSplitContent ? proj.summary : mergedProj],
        ], scanRoot);
        if (boundBy) {
          dbg('整段保护命中 projects:', boundBy);
          report.skipped.push({ key: 'projects', reason: `面板已有"${boundBy}"的其他内容,未填充(防止串改已存条目)` });
        } else {
          const label = `projects[${picked.index}]`;
          if (picked.override) report.filled.push({ key: 'projects', value: `页面已存在同名片段,按第 ${picked.index + 1} 段覆盖填入` });
          else if (picked.manual) report.filled.push({ key: 'projects', value: `手动选择第 ${picked.index + 1} 段` });
          else if (picked.index > 0) report.filled.push({ key: 'projects', value: `前 ${picked.index} 段已在页面,填第 ${picked.index + 1} 段` });
          if (isSplitContent) {
            await fillRepeatedSection(
              ['projectName', 'projectRole', 'projectLink', 'period', 'projectSummary', 'projectAchievements'],
              {
                projectName: proj.name,
                projectRole: proj.role,
                projectLink: proj.link,
                period: proj.period,
                projectSummary: proj.summary,
                projectAchievements: proj.highlights,
              },
              report,
              label,
              scanRoot,
              isManual,
              'projects'
            );
          } else if (isGp) {
            // 国聘项目弹层三框: 介绍←summary、角色←role、职责←highlights(命中"项目职责"别名);
            // "项目成果"框无数据可填,留黄
            await fillRepeatedSection(
              ['projectName', 'projectRole', 'period', 'projectSummary', 'projectAchievements'],
              {
                projectName: proj.name,
                projectRole: proj.role,
                period: proj.period,
                projectSummary: proj.summary,
                projectAchievements: proj.highlights,
              },
              report,
              label,
              scanRoot,
              isManual,
              'projects'
            );
          } else {
            await fillRepeatedSection(
              ['projectName', 'projectRole', 'period', 'projectSummary'],
              { projectName: proj.name, projectRole: proj.role, period: proj.period, projectSummary: mergedProj },
              report,
              label,
              scanRoot,
              isManual,
              'projects'
            );
          }
        }
      }
    }

    // 高亮未匹配字段
    highlightUnknown(fields, report, scanRoot);

    console.log('[CV Auto-Fill] Report:', report);
    return report;
  }

  // 日期控件写入后回读校验(#1): 猎聘日期组件收到无法解析的文本会渲染出
  // "Inv凌晨2015/9/1..." 这类 Invalid date 垃圾 —— 填错比不填更糟,清空并进失败报告
  function isDateGarbage(el) {
    return /invalid|nan|凌晨/i.test(el.value || '');
  }

  function clearValue(el) {
    el.focus();
    setNativeValue(el, '');
    dispatchEvents(el);
  }

  // Boss 学历是"本科 / 全日制"组合选择器(#9): readonly input 点开双列面板,纯文本填入不生效。
  // CV 只有学历没有学制时默认补"全日制"(用户决策: 非全日制在 CV 里显式标 degreeType)。
  // 第三阶段 Phase 2: 整函数已迁至 extension/content/platforms/zhipin.js fillCompositeDegree。
  // 触发条件:controlStrategies.compositeSelect=true 且 key==='degree'。

  async function fillRepeatedSection(keys, data, report, label, root = document, isManual = false, section = null) {
    const inputs = Array.from(root.querySelectorAll('input, textarea, select')).filter((el) => {
      const type = el.type;
      return type !== 'hidden' && type !== 'submit' && type !== 'button';
    });

    for (const key of keys) {
      const value = data[key];
      if (!value) continue;

      // 时间段拆分填：开始/结束是独立日期框，整段字符串塞进去是错的；
      // 找不到成对日期框时回退通用单框匹配
      if (key === 'period') {
        const isDateInput = (el, re) => re.test(el.placeholder || '') && /时间|日期|年月/.test(el.placeholder || '');
        let startEl = inputs.find((el) => !el.classList.contains(FILLED_CLASS) && isDateInput(el, /开始|入职|入学/));
        let endEl = inputs.find((el) => !el.classList.contains(FILLED_CLASS) && isDateInput(el, /结束|离职|毕业/));
        // Boss直聘：开始/结束共用同一 placeholder("选择在职时间"/"选择年月")，按 DOM 顺序区分
        if (!startEl && !endEl) {
          const shared = inputs.filter(
            (el) => !el.classList.contains(FILLED_CLASS) && /选择在职时间|选择年月/.test(el.placeholder || '')
          );
          if (shared.length >= 2) [startEl, endEl] = shared;
        }
        if (startEl || endEl) {
          const { start, end, current } = splitPeriod(value);
          let any = false;
          // 日期框同样适用"已有内容不覆盖"(#5 编辑面板安全)
          for (const [el, val, tag] of [
            [startEl, start, 'start'],
            [endEl, end, 'end'],
          ]) {
            if (!el || !val) continue;
            const occ = occupancy(el, val);
            if (occ === 'same') {
              el.classList.add(FILLED_CLASS);
              report.filled.push({ key: `${label}.period.${tag}`, value: '已是该值,未改动' });
              any = true;
              continue;
            }
            if (occ === 'diff' && !isManual) {
              report.skipped.push({ key: `${label}.period.${tag}`, reason: `已有不同内容,未覆盖: ${String(el.value).slice(0, 20)}` });
              any = true;
              continue;
            }
            // gp 等 antd DatePicker(`.ant-picker` 包裹的 readonly 框): 原生写值组件层不认,
            // 属假成功(报告 filled 但保存时丢)。直接报手动点选,不写字(填错不如不填)。
            // 注意不能用 el.readOnly 判断: Boss 的日期框也是 readonly 但 setValue 有效。
            if (el.closest('.ant-picker, .ant-input-affix-wrapper-readonly')) {
              report.skipped.push({ key: `${label}.period.${tag}`, reason: '日期控件为只读选择器,请手动点选' });
              any = true;
              continue;
            }
            const oldVal = isManual && occ === 'diff' ? String(el.value).slice(0, 20) : '';
            if (await setValue(el, val, key)) {
              if (isDateGarbage(el)) {
                clearValue(el);
                report.skipped.push({ key: `${label}.period.${tag}`, reason: '日期控件未接受(回读垃圾值已清空),请手动点选' });
                any = true; // 已处理,不再报通用失败
              } else {
                el.classList.add(FILLED_CLASS);
                // 手动模式覆盖重填时在报告里注明旧值被覆盖(决策#3)
                report.filled.push({ key: `${label}.period.${tag}`, value: val + (oldVal ? `(已覆盖: ${oldVal})` : '') });
                any = true;
              }
            }
          }
          // 原文写"至今" → 勾"至今"checkbox 而不是留空结束时间
          // （iview 等框架的 checkbox 文本在祖父节点上，getFieldText 摸不到，需放宽一层）
          if (current) {
            const zj = inputs.find((el) => {
              if (el.type !== 'checkbox' || el.classList.contains(FILLED_CLASS)) return false;
              const text = getFieldText(el) + ' ' + (el.parentElement?.parentElement?.innerText || '');
              return text.includes('至今');
            });
            if (zj && !zj.checked) {
              zj.click();
              zj.classList.add(FILLED_CLASS);
              report.filled.push({ key: `${label}.period.current`, value: '至今' });
              any = true;
            } else if (zj) {
              report.filled.push({ key: `${label}.period.current`, value: '至今（已勾选）' });
              any = true;
            } else {
              // 页面没有"至今"勾选框(gp 项目编辑区): 不静默, 结束时间留给用户
              report.skipped.push({ key: `${label}.period.current`, reason: '至今:未找到勾选框,结束时间请手动处理' });
              any = true;
            }
          }
          if (!any) report.skipped.push({ key: `${label}.period`, reason: 'start/end setValue failed' });
          continue;
        }
      }

      // 第三阶段 Phase 2: 组合选择器(degree)处理下沉到适配器。
      // 触发条件:config.controlStrategies.compositeSelect === true 且当前适配器导出 fillCompositeDegree。
      // zhipin.js 是当前唯一启用此能力的平台(Boss 学历"本科 / 全日制"组合 #9)。
      // 触发不再用 host.includes('zhipin.com') 判断。
      const cfgPhase2 = getPlatformConfig(getPlatformAdapter());
      const adapter = getPlatformAdapter();
      if (key === 'degree' && cfgPhase2.controlStrategies.compositeSelect && adapter && typeof adapter.fillCompositeDegree === 'function') {
        const sel = getPlatformOverride('degree', 'education');
        const el = sel && document.querySelector(sel);
        if (el && !el.classList.contains(FILLED_CLASS)) {
          // 已占用(#5): 值含目标学历→未改动;不同学历→自动模式不覆盖,手动模式重选覆盖(决策#3)
          if (el.value) {
            if (normText(el.value).includes(normText(value))) {
              el.classList.add(FILLED_CLASS);
              report.filled.push({ key: `${label}.degree`, value: '已是该值,未改动' });
              continue;
            }
            if (!isManual) {
              report.skipped.push({ key: `${label}.degree`, reason: `已有不同内容,未覆盖: ${String(el.value).slice(0, 20)}` });
              continue;
            }
          }
          const ok = await adapter.fillCompositeDegree(el, value, data.degreeType);
          if (ok) {
            el.classList.add(FILLED_CLASS);
            report.filled.push({ key: `${label}.degree`, value: `${value} / ${data.degreeType || '全日制'}` });
          } else {
            report.skipped.push({ key: `${label}.degree`, reason: '组合选择器未生效(需面板内点选"学历/学制"两段),请手动选择' });
          }
        }
        continue;
      }

      // 平台覆盖选择器优先（rc_select_* 等零文本信号字段）
      const overrideSel = getPlatformOverride(key, section);
      if (overrideSel) {
        const el = root.querySelector(overrideSel);
        if (el && !el.classList.contains(FILLED_CLASS)) {
          const occ = occupancy(el, value);
          if (occ === 'same') {
            el.classList.add(FILLED_CLASS);
            report.filled.push({ key: `${label}.${key}`, value: '已是该值,未改动' });
          } else if (occ === 'diff' && !isManual) {
            report.skipped.push({ key: `${label}.${key}`, reason: `已有不同内容,未覆盖: ${String(el.value).slice(0, 20)}` });
          } else {
            const oldVal = occ === 'diff' ? String(el.value).slice(0, 20) : '';
            const ok = await setValue(el, value, key);
            if (ok) {
              el.classList.add(FILLED_CLASS);
              report.filled.push({ key: `${label}.${key}`, value: String(value).slice(0, 50) + (oldVal ? `(已覆盖: ${oldVal})` : '') });
            } else {
              dbg('override setValue 失败:', key, '→', el.id || el.placeholder || el.className);
              report.skipped.push({ key: `${label}.${key}`, reason: 'override setValue failed' });
            }
          }
          continue;
        }
      }

      // 找一个未填充且匹配的字段: 取得分最高的,不是 DOM 里第一个过线的
      // (同窗近似字段消歧: gp 教育弹层"专业分类"排在"专业名称"前,两者都过线,先到先得会填错框)
      const rule = FIELD_RULES.find((r) => r.key === key) || { labels: [key], names: [new RegExp(key, 'i')] };
      let bestEl = null;
      let bestScore = 0;
      for (const el of inputs) {
        if (el.classList.contains(FILLED_CLASS)) continue;
        // checkbox/radio 不是文本候选(gp 编辑区有 id=block_company 的"屏蔽该公司"checkbox,
        // 名字带 company 得分反而最高,会把 setValue 打到 checkbox 上静默失败)
        const t = el.type;
        if (t === 'checkbox' || t === 'radio' || t === 'file') continue;
        const score = matchScore(el, rule);
        if (score > bestScore) {
          bestScore = score;
          bestEl = el;
        }
      }
      let matched = false;
      if (bestEl && bestScore >= 30) {
        matched = true;
        dbg('字段匹配:', key, '→', bestEl.id || bestEl.placeholder || bestEl.className, `(${bestScore}分)`);
        const el = bestEl;
        const occ = occupancy(el, value);
        if (occ === 'same') {
          el.classList.add(FILLED_CLASS);
          report.filled.push({ key: `${label}.${key}`, value: '已是该值,未改动' });
        } else if (occ === 'diff' && !isManual) {
          report.skipped.push({ key: `${label}.${key}`, reason: `已有不同内容,未覆盖: ${String(el.value).slice(0, 20)}` });
        } else {
          const oldVal = occ === 'diff' ? String(el.value).slice(0, 20) : '';
          const ok = await setValue(el, value, key);
          if (ok) {
            el.classList.add(FILLED_CLASS);
            report.filled.push({ key: `${label}.${key}`, value: String(value).slice(0, 50) + (oldVal ? `(已覆盖: ${oldVal})` : '') });
          } else {
            // 填不进必须报出来,不能静默丢(填错不如不填)
            dbg('setValue 失败:', key, '→', el.id || el.placeholder || el.className, '| readonly:', el.readOnly);
            report.skipped.push({ key: `${label}.${key}`, reason: '控件未接受写入,请手动填写' });
          }
        }
      }
      // 有值但全场没找到输入框:报出来,不静默丢(如 Boss 教育时间段仅年份选择器无文本框)
      if (!matched) {
        dbg('未找到匹配输入框:', key, '| 候选规则:', rule.labels || key);
        report.skipped.push({ key: `${label}.${key}`, reason: '未找到匹配输入框,请手动填写' });
      }
    }
  }

  function highlightUnknown(fields, report, root = document) {
    // 所有可见输入中未被填充的，且不是按钮/隐藏字段的，标黄
    const allInputs = root.querySelectorAll('input, textarea, select');
    for (const el of allInputs) {
      if (el.classList.contains(FILLED_CLASS)) continue;
      const type = el.type;
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'image') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      el.classList.add(HIGHLIGHT_CLASS);
    }
  }

  // ===== 4b. 编辑面板自动填充监听 =====
  // 打开编辑面板(新锚点字段出现)即自动填充,无需点按钮。
  // loadCv/getAutoFillEnabled 由各环境 UI 层提供(userscript: GM,扩展: chrome.storage)
  let lastAutoFill = 0;

  function hasUnfilledAnchor() {
    return Array.from(document.querySelectorAll('input[placeholder]')).some((el) => {
      if (el.classList.contains(FILLED_CLASS)) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      return /华品博睿|公司名称|工作单位|单位名称|例如：北京大学|学校名称|院校名称|直聘网|项目名称/.test(el.placeholder || '');
    });
  }

  function watchPanels() {
    let timer = null;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!isResumePage()) return; // 只在简历页自动填充(决策#4)
        snapshotVisibleText(); // 面板未开时持续刷新条目快照(#5 数据源),面板开着时自动跳过
        if (Date.now() - lastAutoFill < 10000) return; // 冷却,防止填充失败时死循环
        if (!(await getAutoFillEnabled())) return;
        if (!hasUnfilledAnchor()) return;
        lastAutoFill = Date.now();
        const cv = await loadCv();
        if (!cv) return;
        const report = await fillForm(cv, 'auto');
        dbg('auto filled:', report.filled.length, 'fields');
        showReportPanel(report);
      }, 800);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ===== 5. UI =====

  function injectStyles() {
    if (document.getElementById('cv-autofill-styles')) return;
    const style = document.createElement('style');
    style.id = 'cv-autofill-styles';
    style.textContent = `
      .${HIGHLIGHT_CLASS} {
        outline: 2px dashed #f59e0b !important;
        background-color: rgba(245, 158, 11, 0.08) !important;
      }
      .${FILLED_CLASS} {
        outline: 2px solid #10b981 !important;
        background-color: rgba(16, 185, 129, 0.05) !important;
      }
      #cv-pick-bar {
        position: fixed;
        bottom: 76px;
        right: 24px;
        z-index: 999999;
        background: #fff;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        padding: 6px 10px;
        font-size: 12px;
        color: #374151;
        box-shadow: 0 2px 8px rgba(0,0,0,0.12);
        max-width: 340px;
      }
      .cv-pick-row { display: flex; align-items: center; gap: 6px; margin: 3px 0; }
      .cv-pick-arrow {
        border: 1px solid #d1d5db;
        background: #f9fafb;
        border-radius: 4px;
        cursor: pointer;
        padding: 0 7px;
        line-height: 18px;
        font-size: 13px;
      }
      .cv-pick-arrow:hover { background: #eff6ff; }
      .cv-pick-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cv-pick-manual { color: #2563eb; }
      #cv-autofill-btn {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 999999;
        padding: 10px 16px;
        background: #2563eb;
        color: #fff;
        border: none;
        border-radius: 8px;
        font-size: 14px;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      }
      #cv-autofill-btn:hover {
        background: #1d4ed8;
      }
      #cv-autofill-report {
        position: fixed;
        bottom: 76px;
        right: 24px;
        z-index: 999999;
        width: 340px;
        max-height: 65vh;
        display: flex;
        flex-direction: column;
        background: #fff;
        border-radius: 10px;
        box-shadow: 0 8px 30px rgba(0,0,0,0.25);
        font: 13px/1.6 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
        color: #1f2937;
        overflow: hidden;
      }
      #cv-autofill-report .cvr-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 14px;
        background: #2563eb;
        color: #fff;
        font-weight: 600;
      }
      #cv-autofill-report .cvr-close {
        background: none;
        border: none;
        color: #fff;
        font-size: 18px;
        cursor: pointer;
        padding: 0 4px;
      }
      #cv-autofill-report .cvr-body {
        padding: 10px 14px;
        overflow-y: auto;
      }
      #cv-autofill-report .cvr-sec { margin-bottom: 10px; }
      #cv-autofill-report .cvr-sec ul { margin: 4px 0 0 18px; color: #4b5563; }
      #cv-autofill-report .cvr-ok { color: #047857; }
      #cv-autofill-report .cvr-warn { color: #b45309; }
      #cv-autofill-report .cvr-foot {
        border-top: 1px solid #e5e7eb;
        padding-top: 8px;
        color: #9ca3af;
        font-size: 12px;
      }
    `;
    document.head.appendChild(style);
  }

  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // 页面内填充报告浮层:Boss 杀 DevTools,console 明细看不到,报告必须在页面里
  function showReportPanel(report) {
    document.getElementById('cv-autofill-report')?.remove();

    const filledItems = report.filled.map((f) => `<li><b>${escHtml(f.key)}</b> = ${escHtml(f.value)}</li>`).join('');
    const skippedItems = report.skipped.map((s) => `<li><b>${escHtml(s.key)}</b>(${escHtml(s.reason)})</li>`).join('');
    const unknownItems = report.unknown.map((u) => `<li><b>${escHtml(u.key)}</b> = ${escHtml(u.value)}</li>`).join('');

    // 被标黄的页面字段 = 需要人工处理(空着的必填/自定义问题/没匹配上的)
    const manualLabels = new Set();
    document.querySelectorAll('.' + HIGHLIGHT_CLASS).forEach((el) => {
      const label = (getFieldText(el) || el.placeholder || el.name || el.id || el.type || '?')
        .trim().replace(/\s+/g, ' ').slice(0, 30);
      if (label) manualLabels.add(label);
    });
    const manualItems = [...manualLabels].slice(0, 15).map((t) => `<li>${escHtml(t)}</li>`).join('');

    const panel = document.createElement('div');
    panel.id = 'cv-autofill-report';
    panel.innerHTML = `
      <div class="cvr-head"><span>📋 填充报告</span><button class="cvr-close" title="关闭">×</button></div>
      <div class="cvr-body">
        <div class="cvr-sec cvr-ok">✅ 已填充 ${report.filled.length} 项<ul>${filledItems}</ul></div>
        ${manualLabels.size ? `<div class="cvr-sec cvr-warn">🟡 需你手动处理 ${manualLabels.size} 处(页面已标黄)<ul>${manualItems}</ul></div>` : ''}
        ${report.skipped.length ? `<div class="cvr-sec cvr-warn">⚠️ 匹配到但填入失败 ${report.skipped.length} 项<ul>${skippedItems}</ul></div>` : ''}
        ${report.unknown.length ? `<div class="cvr-sec">ℹ️ CV 有数据但本页没有对应框 ${report.unknown.length} 项<ul>${unknownItems}</ul></div>` : ''}
        <div class="cvr-foot">检查无误后请手动点保存 —— 扩展永远不会自动提交<br>填错/没填上? 看控制台详细解析日志(过滤 [CV Auto-Fill])</div>
      </div>`;
    panel.querySelector('.cvr-close').addEventListener('click', () => panel.remove());
    document.body.appendChild(panel);
  }

  function createButton() {
    if (document.getElementById('cv-autofill-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'cv-autofill-btn';
    btn.addEventListener('click', onFillClick);
    document.body.appendChild(btn);
    refreshButtonLabel();
  }

  // 按钮文案跟随自动填充开关(决策#1): 关=「手动填充简历」,开=「自动填充·已开启」(仍可点击重填)
  async function refreshButtonLabel() {
    const btn = document.getElementById('cv-autofill-btn');
    if (!btn) return;
    btn.textContent = (await getAutoFillEnabled()) ? '自动填充·已开启' : '手动填充简历';
  }

  // 简历页进出切换(决策#4): 在简历页显示按钮,离开即移除;SPA 路由变化时重判
  function syncPageUI() {
    if (isResumePage()) {
      createButton();
    } else {
      document.getElementById('cv-autofill-btn')?.remove();
      document.getElementById('cv-pick-bar')?.remove();
    }
  }

  // SPA 不刷新页面,hook 路由变化重新判断页面归属
  function watchRouteChanges() {
    const onRoute = () => setTimeout(syncPageUI, 300);
    for (const m of ['pushState', 'replaceState']) {
      const orig = history[m];
      history[m] = function (...args) {
        const r = orig.apply(this, args);
        onRoute();
        return r;
      };
    }
    window.addEventListener('popstate', onRoute);
  }

  // 多段经历选择条: 每段超过 1 条的 section 一行,箭头切换"要填哪段"。
  // 默认显示自动选段(pickEntry)的结果;拨过箭头的为手动指定,填充时优先。
  function renderPickBar(cv) {
    document.getElementById('cv-pick-bar')?.remove();
    const rows = Object.entries(SECTION_META).filter(([sec, m]) => m.items(cv).length > 1);
    if (!rows.length) return;
    const bar = document.createElement('div');
    bar.id = 'cv-pick-bar';
    for (const [sec, m] of rows) {
      const items = m.items(cv);
      const row = document.createElement('div');
      row.className = 'cv-pick-row';
      row.dataset.section = sec;
      const label = document.createElement('span');
      label.className = 'cv-pick-label';
      const render = () => {
        const picks = getPicks();
        const manual = Number.isInteger(picks[sec]);
        const idx = manual ? picks[sec] : (pickEntry(items, m.id) || { index: 0 }).index;
        label.textContent = `${m.name} ${idx + 1}/${items.length} ${m.text(items[idx])}`.slice(0, 42);
        label.title = label.textContent + (manual ? '(手动指定)' : '(自动:页面上没有的第一段)');
        label.classList.toggle('cv-pick-manual', manual);
      };
      const shift = (d) => {
        const picks = getPicks();
        const cur = Number.isInteger(picks[sec]) ? picks[sec] : (pickEntry(items, m.id) || { index: 0 }).index;
        setPick(sec, (cur + d + items.length) % items.length);
        render();
      };
      const prev = document.createElement('button');
      prev.className = 'cv-pick-arrow';
      prev.textContent = '‹';
      prev.addEventListener('click', () => shift(-1));
      const next = document.createElement('button');
      next.className = 'cv-pick-arrow';
      next.textContent = '›';
      next.addEventListener('click', () => shift(1));
      row.append(prev, label, next);
      bar.appendChild(row);
      render();
    }
    document.body.appendChild(bar);
  }

  async function loadCv() {
    const { cv_json } = await chrome.storage.local.get('cv_json');
    if (!cv_json) return null;
    try {
      return normalizeCv(JSON.parse(cv_json));
    } catch {
      return null;
    }
  }

  async function getAutoFillEnabled() {
    const { cv_autofill_auto } = await chrome.storage.local.get('cv_autofill_auto');
    return !!cv_autofill_auto;
  }

  async function onFillClick() {
    const cv = await loadCv();
    if (!cv) {
      alert('还没有简历数据。\n请点击浏览器工具栏的 CV Auto-Fill 图标,上传 CV JSON 文件。');
      return;
    }

    const report = await fillForm(cv, 'manual');
    showReportPanel(report);
  }

  function init() {
    injectStyles();
    syncPageUI(); // 只在简历页创建按钮(决策#4)
    watchRouteChanges();
    watchPanels(); // 内部自行判断 isResumePage
    // 扩展环境: popup 里切换自动填充开关后即时刷新按钮文案(决策#1)
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.cv_autofill_auto) refreshButtonLabel();
      });
    }
    setTimeout(snapshotVisibleText, 2000); // SPA 首屏渲染完成后抓一次条目快照
    // 快照之后建选段条(多段经历才显示);此时快照就绪,"自动"标签显示的是真实将填段
    setTimeout(async () => {
      if (!isResumePage()) return;
      const cv = await loadCv();
      if (cv) renderPickBar(cv);
    }, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // 第三阶段 Phase 4 修复: init() 内部 syncPageUI/watchPanels 依赖
    // PlatformRegistry.candidates(由 build-extension.js 末尾的适配器 IIFE 块注册)。
    // user.js IIFE 末尾同步调 init 时,适配器 IIFE 块还未执行 — 推迟到 setTimeout(0)
    // 让适配器 IIFE 先跑完再启动 init。
    setTimeout(init, 0);
  }

  // 暴露核心 API，便于测试和扩展迁移
  window.__cvAutofill = {
    normalizeCv,
    detectFields,
    setValue,
    fillForm,
    fillRepeatedSection,
    fillAntSelect,
    highlightUnknown,
    snapshotVisibleText,
    seenText,
    getPicks,
    setPick,
    renderPickBar,
    isResumePage,
    FIELD_RULES,
    registerPlatformAdapter, // 第二阶段:e2e 测试通过 eval IIFE 注入适配器
  };
})();


// ===== 平台适配器(由 build-extension.js 注入;勿手改)=====
(function () {
  var __adapter = (function () {
// 国家能源集团招聘 (zhaopin.chnenergy.com.cn) 平台适配器
// 第四阶段 (2026-08-21):
//   - 骨架版 commit 42de329: 7 方法接口 + getOverrides() 空对象
//   - 写真实 selector commit (本文件): probe-chenergy*.js 输出写真实 selector
//
// 当前状态 (2026-08-21 用户决策): 雪藏,不在回归测试范围。
//   - 数据/probe/selector 全部保留(花了时间的产出),但 chn 真站手测**不作为**当前阶段必做项。
//   - 原因: chn 是央企/校招网站,跟 Boss/猎聘/智联/国聘(私营招聘)业务形态完全不同:
//     无"项目经历"模块、profile 类有 30+ 中文枚举(政治面貌/籍贯等 CV 没存),
//     不是本项目"私营招聘网站简历页自动填充"的典型代表。
//   - ROADMAP §四原目标"验证低成本接入"已通过骨架版+真站手测的快速路径达成,
//     但 chn 的"接入成本"高于预期(字段语义差异大,不是单纯写适配器的事)。
//   - 未来若用户决定真正接入 chn,可基于本文件已有数据 + ROADMAP §四注释继续。
//   - 第四阶段请关注 docs/PLATFORM_RULES_ROADMAP.md §四 的状态更新。
//
// 写真实 selector 写完后,真站手测反馈(2026-08-21):
//   - '2023.07 - 2025.09' 整段填到 #sdate 起始日期 — splitPeriod 拆日期逻辑不生效,
//     或 chn 的 sdate 不是 fillRepeatedSection 的 period 拆分管线
//   - 需真站进一步迭代(已暂停,见 ROADMAP §四)
//
// 已知架构 (来自 platforms.config.json + README + probe-chenergy.js 注释):
//   - 10 个模块,分散在 /resume/* URL 下:
//     profile 类(5): 个人信息 / 取得成果 / 奖惩情况 / 爱好特长 / 首选考试城市
//     education(1): 教育经历 (dialog=true)
//     experience(1): 工作经历 (dialog=true)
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
function detect() {
  // 复用 getPlatformInfo().host (^zhaopin.chnenergy.com.cn) 作为唯一来源。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
  // 写真实 selector (来自 probe-chenergy-add.js + probe-chenergy-tabs.js):
  //   教育经历(dialog): sdate / edate / schoolName / extfield1(major) / education(degree) / degree(degreeType)
  //   资格证书(dialog): name / lvl / getTime / unit / field1(certNo)
  //   工作经历(dialog): sdate / edate / unit / position / jobContents(summary+achievements)
  //   家庭成员(dialog): fullName / birthday / relationship / unit / position
  //   自我评价(非dialog): selfEvaluate
  //
  // 关键 id 映射:
  //   - period: splitPeriod 拆出 sdate / edate(fillRepeatedSection 自动)
  //   - CV.education.major → extfield1 (probe 字段 label 未明,推测是"专业",真站手测时验证)
  //   - CV.experience.summary + achievements → jobContents (合并 textarea)
  //   - CV.certificate.certNo → field1 (probe 显示"文号",真站验证)
  return {
    // 教育经历 dialog
    school: { selector: '#schoolName' },
    major: { selector: '#extfield1' }, // 推测 extfield1 = 专业,真站手测时验证 label
    degree: { selector: '#education' }, // select:学历
    degreeType: { selector: '#degree' }, // select:学位
    sdate: { selector: '#sdate' }, // period.start;fillRepeatedSection 自动拆 splitPeriod
    edate: { selector: '#edate' }, // period.end
    // 工作经历 dialog
    company: { selector: '#unit' },
    position: { selector: '#position' },
    jobContents: { selector: '#jobContents' }, // 合并 summary + achievements;fillRepeatedSection 用 mergedExp 逻辑
    // 家庭成员 dialog
    fullName: { selector: '#fullName' }, // family 的 name(注:与 profile 撞名但不在同页面)
    birthday: { selector: '#birthday' }, // family 的 birthday
    relationship: { selector: '#relationship' },
    // 资格证书 dialog
    certificateName: { selector: '#name' },
    certificateLevel: { selector: '#lvl' },
    getTime: { selector: '#getTime' }, // 资格取得时间
    certificateIssuer: { selector: '#unit' }, // 颁发单位
    certificateNumber: { selector: '#field1' }, // 文号(certNo),真站验证
    // 自我评价(非 dialog,直接挂在页面)
    selfEvaluate: { selector: '#selfEvaluate' }, // 写入 CV.summary
  };
}
function getNotes() {
  return [
    '国家能源集团招聘 (https://zhaopin.chnenergy.com.cn) — 央企校招/社招平台',
    '第四阶段写真实 selector (2026-08-21): getOverrides() 写真实字段 id,5 模块填充',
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
    '填充范围 (用户决策 2026-08-21):',
    '  - defaultModules = [education, experience, family, certificate, summary]',
    '  - 理由: chn 无"项目"模块;education/experience/family/certificate',
    '    4 模块字段清晰典型;summary(自我评价)单 textarea 零成本',
    '  - profile 类 5 模块未纳入(字段 30+ + 中文枚举 CV 没存)',
    '',
    '已写真实 selector (本文件 getOverrides()):',
    '  教育经历: #schoolName #extfield1(major,待验证) #education #degree #sdate #edate',
    '  工作经历: #unit #position #jobContents(summary+achievements 合并)',
    '  家庭成员: #fullName #birthday #relationship',
    '  资格证书: #name #lvl #getTime #unit #field1(certNo)',
    '  自我评价: #selfEvaluate',
    '',
    '已知撞名风险(暂不处理,真站手测时验证):',
    '  - family.fullName / profile.fullName',
    '  - family.birthday / profile.birthday',
    '  - 4 个 dialog 模块的 sdate/edate(unit/position): 多 dialog 同时打开时理论撞',
    '',
    '真站手测步骤:',
    '  1. 浏览器访问 https://zhaopin.chnenergy.com.cn/resume/editResume',
    '  2. 点开"教育经历"或"工作经历"的"新增"按钮 → 弹层',
    '  3. 点扩展 popup 上传 CV JSON(已上传则跳过)',
    '  4. 点右下角"手动填充简历"按钮',
    '  5. 看效果:哪些填了 ✅ / 哪些没填(标黄) / 控制台 [CV Auto-Fill] 日志',
    '',
    '探测脚本(probe-archive/,用户已提供 chenergy.json cookies 后跑的):',
    '  - probe-chenergy.js (基本信息页 - 30+ profile 字段)',
    '  - probe-chenergy-add.js (4 个 dialog 字段)',
    '  - probe-chenergy-tabs.js (10 个模块表头+字段)',
  ];
}

// 第二阶段预留接口 (草案见 docs/PLATFORM_RULES.md),第三阶段消费
function getPlatformInfo() {
  return {
    name: '国家能源集团招聘',
    host: /^zhaopin\.chnenergy\.com\.cn/, // 第四阶段:^ 锚定避免误匹配 (e.g. 类似子串域名)
    supportAutoFill: true,
    defaultModules: ['education', 'experience', 'family', 'certificate', 'summary'], // 用户决策(2026-08-21):chn 无"项目"模块,扩展到 5 模块;profile 类 5 模块未纳入(字段太多+中文枚举)
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
function getModuleRules() {
  // 基于真实 probe 数据(probe-chenergy-add.js + probe-chenergy-tabs.js)。
  // dialogSelector 暂留 undefined — 真站手测时观察弹层 DOM 类名补全。
  // entryMarker 按 probe 表头字段推断。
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
      entryMarker: { field: 'fullName' }, // 真实 probe 字段是 #fullName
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
function getControlStrategies() {
  // chn 用 jQuery 风格(非 antd),暂全 native。
  // 真站出现复杂控件(自定义 select/datepicker)再细化(参考 guopin.js 的 manual / antd)。
  return { datepicker: 'native', select: 'native', textarea: 'native' };
}
function getFieldTransformers() {
  // chn 日期格式未实测,先用通用中文年月占位。
  // 真站验证若用 YYYY-MM 或 YYYY.MM 格式,改这里。
  return {
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
  };
}

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
// 国聘 (iguopin.com) 平台适配器
// 第二阶段(2026-08-21): 新建适配器文件,事实源从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES['c.iguopin.com']['*'] 只有 1 条 override (degree 消歧);
// 模块门控 + 容器收窄 + detectGpDialog 暂留 user.js,第三阶段迁移时直接消费本文件 getModuleRules。
//
// 单页 SPA(共享 /resume),无 editType 可门控;模块间 id 撞名(家庭成员 #name/#birthdate/
// #company_name 与基本信息/工作经历完全同名)。所以 override 只能放弹层间唯一 id,
// 其余靠编辑区门控 + 容器内扫描。
function detect() {
  // 复用 getPlatformInfo().host (^c.iguopin.com) 作为唯一来源。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
  return {
    // 教育弹层"学历"框 id 就叫 education;"学位细分" id=degree-fe-* 会被 /degree/i +60 抢走
    degree: { selector: '#education' },
  };
}
function getNotes() {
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
function getPlatformInfo() {
  return {
    name: '国聘',
    host: /^c\.iguopin\.com/, // 第三阶段 Phase 4 + 第四阶段冒烟测试收紧:^ 锚定排除 www.iguopin.com 子串误匹配
    supportAutoFill: true,
    defaultModules: ['education', 'experience', 'projects'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
function getModuleRules() {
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
function getControlStrategies() {
  // datepicker='manual': antd 只读日期框不写字,引擎报"请手动点选";不能按 readOnly 一刀切(Boss 日期也 readonly 但写入有效)
  // select='antd': rc_select_* 虚拟下拉,click 打开→轮询匹配选项→click 选中
  // textarea='native': 国聘 textarea 不是 antd 虚拟下拉,可原生 setter
  return { datepicker: 'manual', select: 'antd', textarea: 'native' };
}
function getFieldTransformers() {
  // 国聘日期是 antd readonly 不写值,startDate/endDate 不需要转换(写到 textarea?不会,会被引擎跳过)
  // 国聘项目弹层三框: 介绍←summary、角色←role、职责←highlights("项目职责"别名)
  return {
    // 国聘日期框是 antd readonly,Phase 3 后引擎直接报"请手动点选",date 转换仅作占位
    date: (year, month) => `${year}年${String(month).padStart(2, '0')}月`,
    projectSummary: (cv) => cv, // 保持原值,容器收窄和 field-name 映射在 fillRepeatedSection 完成
    projectAchievements: (cv) => cv,
  };
}

// ===== 第三阶段 Phase 3: 编辑区识别（detectEditSection）=====
// 整函数从 prototype/cv-autofill.user.js detectGpDialog 外置;内部分解为数据 + 算法。
// 调用方:user.js fillForm 入口,通过 adapter.detectEditSection() 调用。
// 只依赖标准 DOM API(BOM + document),不调 user.js IIFE 内部工具。

// 数据:国聘 9 个模块标题(用于结构化兜底 + 弹层标题识别)
const GP_MODULE_TITLES = [
  '基本信息', '求职意向', '教育经历', '工作/实习经历', '项目经历',
  '资格证书', '荣誉奖励', '家庭成员', '自我评价',
];

// 数据:内联编辑区类名 → section 映射。类名映射比标题文本更稳定(标题可能因 A/B 测试变种)
const CLASS_SECTION_PATTERNS = [
  { re: /work_experience|work-experience/, section: 'experience' },
  { re: /education|edu/, section: 'education' },
  { re: /project/, section: 'projects' },
];

// 算法:识别当前编辑区(内联展开优先,弹层兜底),返回 { modal: Element|null, section: 'education'|'experience'|'projects'|null }
// 编辑区是模块内联展开的 .edit-section.<模块key>-edit-section(如 work_experience-edit-section);
// 页面上的 .ant-modal 是"有内容未保存"确认框,没有输入框,绝不能当表单容器(只支持 教育/工作实习/项目 三个模块)
function detectEditSection() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const visibleInputs = (el) => Array.from(el.querySelectorAll('input, textarea')).filter(visible);
  const norm = (s) => (s || '').replace(/\s+/g, '');

  // 1) 内联编辑区: 类名带模块 key,最可靠
  const edit = Array.from(document.querySelectorAll('[class*="-edit-section"]'))
    .filter(visible)
    .find((el) => visibleInputs(el).length >= 2);
  if (edit) {
    const cls = String(edit.className);
    let section = null;
    for (const { re, section: s } of CLASS_SECTION_PATTERNS) {
      if (re.test(cls)) { section = s; break; }
    }
    if (!section) {
      // 类名不认识(新模块命名)再退标题文本
      const text = norm(edit.innerText);
      if (/教育经历/.test(text)) section = 'education';
      else if (/工作\/?实习|实习经历|工作经历/.test(text)) section = 'experience';
      else if (/项目经历/.test(text)) section = 'projects';
    }
    console.log('[CV Auto-Fill] gp 编辑区识别:', section, '|', cls.slice(0, 60));
    return { modal: edit, section };
  }

  // 2) 真弹层候选(防御: 后续改版可能改回弹层) + 结构化兜底
  // 判别特征: 真表单容器只含一个模块标题;背景容器十个模块标题全有 → titleCount>1 一票否决
  const titleCount = (el) => {
    const t = norm(el.innerText);
    return GP_MODULE_TITLES.filter((m) => t.includes(norm(m))).length;
  };
  const cands = Array.from(
    document.querySelectorAll(
      '[role="dialog"], .ant-modal, .el-dialog, [class*="modal" i], [class*="dialog" i], [class*="drawer" i], [class*="popup" i]'
    )
  ).filter((el) => visible(el) && visibleInputs(el).length >= 2);
  const heads = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,span,p'))
    .filter(visible)
    .filter((e) => {
      const t = norm(e.innerText);
      return GP_MODULE_TITLES.some((m) => t.startsWith('添加' + norm(m)) || t.startsWith('编辑' + norm(m)) || t === norm(m));
    });
  for (const head of heads) {
    let node = head.parentElement;
    for (let i = 0; i < 8 && node && node !== document.body; i++, node = node.parentElement) {
      if (visibleInputs(node).length >= 3) {
        cands.push(node);
        break;
      }
    }
  }
  const modal =
    cands
      .filter((el) => titleCount(el) === 1)
      .sort((a, b) => visibleInputs(b).length - visibleInputs(a).length)[0] || null;
  if (!modal) return { modal: null, section: null };
  const text = norm(modal.innerText);
  let section = null;
  if (/教育经历/.test(text)) section = 'education';
  else if (/工作\/?实习|实习经历|工作经历/.test(text)) section = 'experience';
  else if (/项目经历/.test(text)) section = 'projects';
  console.log('[CV Auto-Fill] gp 编辑区识别(弹层路径):', section, '|', String(modal.className).slice(0, 60));
  return { modal, section };
}

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
// 猎聘 (liepin.com) 平台适配器
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES 按 editType 分组(eduExp/workExp),本文件用按 section 分组形态表达:
//   education  → 旧 eduExp
//   experience → 旧 workExp
// 引擎 getPlatformOverride(key, section) 优先按 section 命中。
//
// 反爬说明:08-18 起猎聘对自动化实例 IP 级封控,自动化验证路线报废,只能用户手动验证。
function detect() {
  // 复用 getPlatformInfo().host (^c.liepin.com) 作为唯一来源,避免双源不一致。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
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
function getNotes() {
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
function getPlatformInfo() {
  return {
    name: '猎聘',
    host: /^c\.liepin\.com/, // 第三阶段 Phase 4 + 第四阶段冒烟测试收紧:^ 锚定排除 www.liepin.com 子串误匹配
    supportAutoFill: true,
    defaultModules: ['education', 'experience'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
function getModuleRules() {
  return {
    education: { title: '教育经历', isDialog: false, editType: 'eduExp', entryMarker: { field: 'school' } },
    experience: { title: '工作经历', isDialog: false, editType: 'workExp', entryMarker: { field: 'company' } },
  };
}
function getControlStrategies() {
  return { datepicker: 'native', select: 'antd', textarea: 'native' }; // 中文年月;antd 虚拟下拉
}
function getFieldTransformers() {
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

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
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
function detect() {
  // 第三阶段 Phase 4 + 第四阶段冒烟测试发现:detect 复用 getPlatformInfo().host 作唯一来源
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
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
function getNotes() {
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
function getPlatformInfo() {
  return {
    name: '牛客网简历',
    host: /(?:^|\.)zhiyeapp\.com$/, // 简历编辑页在 zhiyeapp.com, 不是 nowcoder.com
    supportAutoFill: true,
    defaultModules: ['profile', 'education', 'experience', 'projects', 'skills', 'target'],
    // 第五阶段 Phase 5: URL 路径规则
    resumePath: /^\/cv\/edit/,
  };
}
function getModuleRules() {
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
function getControlStrategies() {
  return {
    datepicker: 'manual', // element-plus date picker 需手动点击 → 月份面板 → 选月; 直接写 input 会假成功
    select: 'manual', // element-plus select 需要 click → dropdown → item; 直接写 input.value 不生效
    // textarea: 不设 split(zhiyeapp 跟 guopin 一样只有 1 个"详细内容" textarea, summary + highlights 走合并路径)
    // Boss / 猎聘 split: 设 textarea='split', engine 会拆成 projectSummary + projectAchievements 两条 keys
    compositeSelect: false,
  };
}
function getFieldTransformers() {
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
function detectEditSection() {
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
async function fillRichText(el, value) {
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

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
// 智联招聘 (zhaopin.com) 平台适配器
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 旧 PLATFORM_OVERRIDES['i.zhaopin.com']['*'] 只有 2 条 override,都是项目面板的容器级覆盖。
function detect() {
  // 复用 getPlatformInfo().host (^i.zhaopin.com) 作为唯一来源。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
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
function getNotes() {
  return [
    '智联简历编辑页 URL: https://i.zhaopin.com/resume/',
    '已验证字段:项目面板 .project-exp-edit-wrapper 容器内,名称框 placeholder="必填",描述框是 textarea',
    '编辑按钮 class: profile-pre-edit / job-exp-pre-item-edit / wanna-edit / project-exp-pre-item-edit / certificate-edit',
    '编辑按钮默认不可见,需要 scrollIntoView 或悬停后才显示。',
  ];
}

// 第二阶段预留接口(草案见 docs/PLATFORM_RULES.md),第三阶段消费
function getPlatformInfo() {
  return {
    name: '智联招聘',
    host: /^i\.zhaopin\.com/, // 第三阶段 Phase 4 + 第四阶段冒烟测试收紧:^ 锚定排除 www.zhaopin.com 子串误匹配
    supportAutoFill: true,
    defaultModules: ['experience', 'projects'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集
    resumePath: /^\/resume/,
  };
}
function getModuleRules() {
  return {
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'projectName' } },
  };
}
function getControlStrategies() {
  return { datepicker: 'native', select: 'native', textarea: 'merge' }; // 中文年月;项目描述 = summary + highlights 合并
}
function getFieldTransformers() {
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

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
// Boss直聘 (zhipin.com) 平台适配器
// 基于 SingleFile 保存的真实编辑页 DOM 离线分析(test/dom/boss/,2026-08-12)
// ⚠️ warlock 反爬极严:自动化浏览器实例/CDP 驱动导航直接 about:blank,F12/Ctrl+S 杀标签。
//    填充执行必须寄生在用户真实浏览器内(Tampermonkey / MV3 扩展 content script)。
//
// 第二阶段(2026-08-21): selector 事实从 prototype/cv-autofill.user.js PLATFORM_OVERRIDES 迁出。
// 所有 selector 与 user.js 历史值完全一致;后续发现真站变化时改本文件,user.js 对应条目已删。
//
// 第二阶段构建脚本需要识别 ESM export 关键字,由 scripts/lib/platform-adapter-iife.js
// 剥 `export` 后包成 IIFE 注入 content.js / e2e。一律用 `export function` 形式。
function detect() {
  // 第三阶段 Phase 4 + 第四阶段冒烟测试发现:detect 复用 getPlatformInfo().host 作唯一来源,
  // 避免双源不一致(getPlatformInfo() 已收紧为 /^zhipin\.com/ 等)。
  const host = (typeof window !== 'undefined' && window.__cvAutofillHostname) || location.hostname;
  return getPlatformInfo().host.test(host);
}
function getOverrides() {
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
function getNotes() {
  return [
    '简历编辑页 URL: https://www.zhipin.com/web/geek/resume',
    '日期格式是 YYYY-MM(如 2025-08),不是猎聘/智联的中文年月。',
    '两个日期框共用同一 placeholder:工作经历为"选择在职时间",项目经历为"选择年月",按 DOM 顺序区分开始/结束。',
    '工作经历有工作内容(3000字)+工作业绩(1000字)两个 textarea;项目经历同理(描述+业绩)。',
    '学历是组合选择器("本科 / 全日制"),文本直接填入可能不生效,需点选。',
    '至今 checkbox 在工作经历第二个日期框附近。',
    '反爬:warlock SDK 检测自动化实例/CDP 驱动导航 → about:blank;F12、Ctrl+S 均会杀标签。',
    'API 备用通道:/wapi/zpgeek/resume/{baseinfo,workexp,eduexp,projectexp}/{query,save}.json;baseinfo query 已用 curl+cookie 验证可读,其余 query 缺未知参数(200016),save 预计需 warlock 运行时签名。',
    '离线 DOM 夹具:test/dom/boss/*.html(SingleFile 保存),本地 E2E: test/e2e-boss.test.js。',
  ];
}

// 第二阶段预留接口（草案见 docs/PLATFORM_RULES.md），第三阶段消费
function getPlatformInfo() {
  return {
    name: 'Boss直聘',
    host: /zhipin\.com/,
    supportAutoFill: true,
    defaultModules: ['education', 'experience', 'projects'],
    // 第三阶段 Phase 4: URL 路径规则,user.js isResumePage 动态收集(替代旧 RESUME_PAGE_RULES)
    resumePath: /^\/web\/geek\/resume/,
  };
}
function getModuleRules() {
  return {
    education: { title: '教育经历', isDialog: false, entryMarker: { field: 'school' } },
    experience: { title: '工作经历', isDialog: false, entryMarker: { field: 'company' } },
    projects: { title: '项目经历', isDialog: false, entryMarker: { field: 'projectName' } },
  };
}
function getControlStrategies() {
  return { datepicker: 'native', select: 'manual', textarea: 'split', compositeSelect: true }; // compositeSelect = 启用 degree 组合选择器 fillCompositeDegree
}
function getFieldTransformers() {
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
async function fillCompositeDegree(el, degree, degreeType) {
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

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = false;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();

(function () {
  var __adapter = (function () {
// 通用平台适配器
// 当没有匹配到特定平台时使用，完全依赖启发式字段解析
function detect() {
  return true;
}
function getOverrides() {
  return {};
}
function getNotes() {
  return [
    '通用适配器仅依赖 autocomplete / label / name / id / placeholder 等启发式规则。',
    '对于未知企业人才库或海外 ATS，通常先走此适配器。',
  ];
}

return {
    detect: typeof detect === 'function' ? detect : undefined,
    getOverrides: typeof getOverrides === 'function' ? getOverrides : undefined,
    getNotes: typeof getNotes === 'function' ? getNotes : undefined,
    getPlatformInfo: typeof getPlatformInfo === 'function' ? getPlatformInfo : undefined,
    getModuleRules: typeof getModuleRules === 'function' ? getModuleRules : undefined,
    getControlStrategies: typeof getControlStrategies === 'function' ? getControlStrategies : undefined,
    getFieldTransformers: typeof getFieldTransformers === 'function' ? getFieldTransformers : undefined,
    fillCompositeDegree: typeof fillCompositeDegree === 'function' ? fillCompositeDegree : undefined,
    detectEditSection: typeof detectEditSection === 'function' ? detectEditSection : undefined,
    fillRichText: typeof fillRichText === 'function' ? fillRichText : undefined
};
  })();
  __adapter.isGeneric = true;
  if (typeof window !== 'undefined' && window.__cvAutofill && typeof window.__cvAutofill.registerPlatformAdapter === 'function') {
    window.__cvAutofill.registerPlatformAdapter(__adapter);
  }
})();