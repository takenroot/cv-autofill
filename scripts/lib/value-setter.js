// 通用值写入器
// 与 DOM 框架无关：负责把字符串/布尔值写入 input/textarea/select/radio/checkbox/datepicker
// 设计原则：
//   1. 不识别字段（字段定位由调用方负责）
//   2. 不处理多段/占用保护（由外层 fill 引擎负责）
//   3. 只触发最小必要事件，让框架感知变化
// 用法：
//   const { setValue } = require('./lib/value-setter');
//   setValue(inputEl, '2020-01-01', { datepicker: true });

function dispatchEvents(el, extra = []) {
  const events = ['focus', 'input', 'change', 'blur', ...extra];
  for (const type of events) {
    el.dispatchEvent(new Event(type, { bubbles: true }));
  }
}

function setNativeValue(el, value) {
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
}

function setSelectValue(el, value) {
  const want = String(value);
  // 优先按 value 匹配，其次按 text 匹配
  let idx = Array.from(el.options).findIndex((o) => o.value === want);
  if (idx === -1) {
    idx = Array.from(el.options).findIndex((o) => o.text.trim() === want);
  }
  if (idx === -1) {
    // 兼容“5年”→“5”的模糊匹配
    const digits = want.replace(/\D/g, '');
    if (digits) {
      idx = Array.from(el.options).findIndex((o) => o.value === digits || o.text.includes(digits));
    }
  }
  if (idx !== -1) {
    el.selectedIndex = idx;
    dispatchEvents(el);
    return true;
  }
  return false;
}

function setRadioCheckboxValue(el, value) {
  const want = String(value);
  const isRadio = el.type === 'radio';
  const group = isRadio && el.name ? Array.from(document.getElementsByName(el.name)) : [el];

  for (const r of group) {
    const labelText = (
      (r.parentElement?.innerText || '') +
      ' ' +
      (r.nextElementSibling?.innerText || '')
    ).toLowerCase();
    const match =
      (want.includes('是') && (r.value === '1' || labelText.includes('是'))) ||
      (want.includes('否') && (r.value === '0' || labelText.includes('否'))) ||
      (want.includes('男') && (r.value === '1' || labelText.includes('男'))) ||
      (want.includes('女') && (r.value === '2' || labelText.includes('女'))) ||
      (want.includes('已') && labelText.includes('已')) ||
      (want.includes('未婚') && labelText.includes('未婚'));

    if (match) {
      r.checked = true;
      dispatchEvents(r);
      return true;
    }
  }
  return false;
}

function setDatepickerValue(el, value) {
  // SGCC 等站点的 datepicker 依赖 keyup 事件刷新显示
  setNativeValue(el, String(value));
  dispatchEvents(el, ['keyup']);
  return true;
}

function setValue(el, value, options = {}) {
  if (!el) return false;

  const tag = el.tagName.toLowerCase();
  const type = el.type || '';

  if (type === 'file') {
    // 安全策略：不自动上传文件
    return false;
  }

  if (tag === 'select') {
    return setSelectValue(el, value);
  }

  if (type === 'radio' || type === 'checkbox') {
    return setRadioCheckboxValue(el, value);
  }

  // datepicker / hasDatepicker / id 以 dp 开头
  if (
    options.datepicker ||
    el.classList.contains('hasDatepicker') ||
    el.id.startsWith('dp') ||
    el.className.includes('datepicker')
  ) {
    return setDatepickerValue(el, value);
  }

  // 普通文本/密码/隐藏等 input 和 textarea
  setNativeValue(el, String(value));
  dispatchEvents(el);
  return true;
}

module.exports = { dispatchEvents, setNativeValue, setValue };
