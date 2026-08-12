// 通用平台适配器
// 当没有匹配到特定平台时使用，完全依赖启发式字段解析

export function detect() {
  return true;
}

export function getOverrides() {
  return {};
}

export function getNotes() {
  return [
    '通用适配器仅依赖 autocomplete / label / name / id / placeholder 等启发式规则。',
    '对于未知企业人才库或海外 ATS，通常先走此适配器。',
  ];
}
