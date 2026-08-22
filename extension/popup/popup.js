// CV Auto-Fill popup:上传 CV JSON 文件 → 校验 → 预览 → 存 chrome.storage.local

const SECTION_NAMES = {
  summary: '个人总结',
  experience: '工作经历',
  education: '教育经历',
  projects: '项目经历',
  skills: '技能',
  certificate: '证书',
};

// 校验 CV JSON 结构,返回错误信息数组(空数组 = 有效)
function validateCvJson(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['不是有效的 JSON 对象'];
  }
  if (!raw.profile || typeof raw.profile !== 'object') {
    errors.push('缺少 profile 对象');
  } else if (!raw.profile.name || typeof raw.profile.name !== 'string') {
    errors.push('profile.name 缺失或不是字符串');
  }
  if (!Array.isArray(raw.sections)) {
    errors.push('缺少 sections 数组');
  } else {
    const bad = raw.sections.findIndex((s) => !s || typeof s.type !== 'string' || !Array.isArray(s.items));
    if (bad >= 0) errors.push(`sections[${bad}] 结构不对(需要 { type, items[] })`);
  }
  return errors;
}

function summarize(raw) {
  const lines = [`👤 ${raw.profile.name}${raw.profile.title ? ' · ' + raw.profile.title : ''}`];
  const items = raw.sections
    .filter((s) => s.items.length > 0)
    .map((s) => `${SECTION_NAMES[s.type] || s.type} × ${s.items.length}`);
  return { title: lines[0], items };
}

const statusEl = document.getElementById('status');
const previewEl = document.getElementById('preview');

function showStatus(text, ok) {
  statusEl.textContent = text;
  statusEl.className = 'status ' + (ok ? 'ok' : 'err');
}

function showPreview(raw) {
  if (!raw) {
    previewEl.className = 'preview';
    previewEl.innerHTML = '';
    return;
  }
  const { title, items } = summarize(raw);
  previewEl.innerHTML =
    `<div>${title}</div>` + (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '');
  previewEl.className = 'preview show';
}

document.getElementById('file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch (err) {
    showStatus(`❌ JSON 解析失败:${err.message}`, false);
    showPreview(null);
    return;
  }

  const errors = validateCvJson(raw);
  if (errors.length) {
    showStatus('❌ 简历结构无效:' + errors.join(';'), false);
    showPreview(null);
    return;
  }

  await chrome.storage.local.set({ cv_json: JSON.stringify(raw) });
  showStatus('✅ 已保存,可以打开招聘网站使用了', true);
  showPreview(raw);
  e.target.value = ''; // 允许重复选同一文件
});

document.getElementById('clear-btn').addEventListener('click', async () => {
  await chrome.storage.local.remove('cv_json');
  showStatus('已清除', true);
  showPreview(null);
});

// 自动填充开关
const toggleEl = document.getElementById('auto-fill-toggle');
toggleEl.addEventListener('change', async () => {
  await chrome.storage.local.set({ cv_autofill_auto: toggleEl.checked });
});

// 打开弹窗时展示当前已存状态
(async () => {
  const { cv_json, cv_autofill_auto } = await chrome.storage.local.get(['cv_json', 'cv_autofill_auto']);
  toggleEl.checked = !!cv_autofill_auto;
  if (!cv_json) return;
  try {
    const raw = JSON.parse(cv_json);
    showStatus('✅ 已加载简历,可直接使用', true);
    showPreview(raw);
  } catch {
    showStatus('⚠️ 存储的数据已损坏,请重新上传', false);
  }
})();

// 显示开发版本号 (manifest.version_name),便于本地多 worktree / 多构建版本区分
const versionInfoEl = document.getElementById('version-info');
if (versionInfoEl) {
  const manifest = chrome.runtime.getManifest();
  const v = manifest.version || '?';
  const vn = manifest.version_name || '';
  versionInfoEl.innerHTML = `<span class="version-label">version</span> ${v}${vn ? ` <span class="version-label">· build</span> ${vn}` : ''}`;
}
