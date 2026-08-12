// Boss直聘 (zhipin.com) 平台适配器
// 基于 SingleFile 保存的真实编辑页 DOM 离线分析(test/dom/boss/,2026-08-12)
// ⚠️ warlock 反爬极严:自动化浏览器实例/CDP 驱动导航直接 about:blank,F12/Ctrl+S 杀标签。
//    填充执行必须寄生在用户真实浏览器内(Tampermonkey / MV3 扩展 content script)。

export function detect() {
  return /zhipin\.com/.test(location.hostname);
}

export function getOverrides() {
  return {
    // 工作经历编辑页(已验证):所有字段无 id/name,全靠独特 placeholder
    company: {
      selector: 'input[placeholder*="华品博睿"]', // "例如: 北京华品博睿网络技术有限公司"
    },
    industry: {
      selector: 'input[placeholder*="选择所属行业"]', // 选择器控件
    },
    department: {
      selector: 'input[placeholder*="产品部"]', // "例如:产品部"
    },
    position: {
      selector: 'input[placeholder*="选择职位名称"]', // 选择器控件
    },
    workContent: {
      selector: 'textarea[placeholder*="新员工入职培训"]', // 工作内容,3000 字上限
    },
    workAchievement: {
      selector: 'textarea[placeholder*="工作业绩"]', // 工作业绩,1000 字上限
    },
    skillTags: {
      selector: 'input.ui-select-input', // 技能标签(MySQL 等)
    },
    // 教育经历编辑页(已验证)
    degree: {
      selector: 'input[placeholder*="选择学历/学制类型"]', // 组合值 "本科 / 全日制",纯文本填入可能不生效
    },
    school: {
      selector: 'input[placeholder*="例如：北京大学"]',
    },
    major: {
      selector: 'input[placeholder*="例如：计算机科学与技术"]',
    },
    schoolExperience: {
      selector: 'textarea[placeholder*="在校担任职务"]', // 在校经历
    },
    thesis: {
      selector: 'textarea[placeholder*="毕设/论文"]', // 毕设/论文描述
    },
    // 项目经历编辑页(已验证)
    projectName: {
      selector: 'input[placeholder*="直聘网"]', // "例如: 直聘网"
    },
    projectRole: {
      selector: 'input[placeholder*="UI 设计师"]', // "例如: UI 设计师"
    },
    projectLink: {
      selector: 'input[placeholder*="github.com"]',
    },
    projectDesc: {
      selector: 'textarea[placeholder*="项目概述"]', // 项目描述
    },
    projectAchievement: {
      selector: 'textarea[placeholder="请填写内容"]', // 项目业绩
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
    '离线 DOM 夹具:test/dom/boss/*.html(SingleFile 保存),本地 E2E: test/e2e-boss.test.js。',
  ];
}
