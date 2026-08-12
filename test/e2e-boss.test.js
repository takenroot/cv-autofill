// Boss直聘工作经历编辑页填充测试：用 SingleFile 保存的真实 DOM 做夹具
// 不触真站，验证 placeholder 覆盖选择器 + YYYY-MM 日期格式 + 共用 placeholder 日期对
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../prototype/cv-autofill.user.js'), 'utf8');
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, 'resume/resume-data.json'), 'utf8'));
const DOM_FILE = path.join(__dirname, 'dom/boss/BOSS直聘_工作经历(2026_8_12 18：47：32).html');

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const page = await browser.newPage();
  await page.goto('file://' + DOM_FILE);
  await page.waitForTimeout(1500);

  const result = await page.evaluate(
    ({ scriptSource, resume }) => {
      window.GM_getValue = () => '';
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      window.__cvAutofillHostname = 'www.zhipin.com'; // file:// 无 hostname，强制走 Boss 覆盖选择器 + 日期格式
      eval(scriptSource);
      const cv = window.__cvAutofill.normalizeCv(resume);
      return window.__cvAutofill.fillForm(cv).then((report) => {
        const val = (sel) => document.querySelector(sel)?.value ?? null;
        return {
          report,
          values: {
            company: val('input[placeholder*="华品博睿"]'),
            position: val('input[placeholder*="选择职位名称"]'),
            dates: Array.from(document.querySelectorAll('input[placeholder="选择在职时间"]')).map((e) => e.value),
            workContent: val('textarea[placeholder*="新员工入职培训"]'),
          },
        };
      });
    },
    { scriptSource: USERSCRIPT, resume: RESUME }
  );

  const { report, values } = result;
  console.log('filled:', JSON.stringify(report.filled.map((f) => f.key)));
  console.log('values:', JSON.stringify(values, null, 1));

  const exp = RESUME.sections.find((s) => s.type === 'experience').items[0];
  const checks = [
    ['company', values.company && exp.company.includes(values.company.replace(/[（(].*$/, ''))],
    ['position', values.position === exp.position],
    ['date.start', values.dates[0] === '2025-08'],
    ['date.end', values.dates[1] === '2026-08'],
    // 必须确认是我们填的，不能拿保存 DOM 里的预存数据蒙混过关
    ['highlights.reported', report.filled.some((f) => f.key === 'experience[0].highlights')],
    ['workContent.changed', (values.workContent || '').startsWith(exp.highlights[0].slice(0, 10))],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    console.log('❌ Boss E2E failed:', failed.map(([k]) => k).join(', '));
    process.exit(1);
  }
  console.log('✅ Boss E2E passed (workexp)');
  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
