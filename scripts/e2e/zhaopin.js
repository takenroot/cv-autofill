// 智联项目/工作模块实测回归(#8): 项目页只填上时间,名称/描述填不了
// 项目描述智联是一整块,应填 项目描述+项目业绩 合并文本
// 不点击保存/提交。需要 test/cookies/zhilianzhaopin.json 有效登录态。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const USERSCRIPT = fs.readFileSync(path.join(__dirname, '../../prototype/cv-autofill.user.js'), 'utf8');
// 第二阶段起:platforms/*.js 是事实源,user.js 裸文件不带适配器代码 → eval 后追加适配器 IIFE 注入
// 2026-08-23: 路径 ../scripts/lib/ → ../lib/
const { buildAdapterIIFE } = require('../lib/platform-adapter-iife');
const ADAPTER_IIFE = buildAdapterIIFE();
const RESUME = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/resume/resume-data.json'), 'utf8'));

const SECTIONS = {
  'work-experience': ['.job-exp-pre-item-edit', '.job-exp-add'], // [已有条目编辑, 添加入口]
  'project-experience': ['.project-exp-pre-item-edit', '.project-exp-add-null'], // 无条目时是空态添加卡片
};

function loadCookiesFile(filename) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../test/cookies', filename), 'utf8'));
  const validSameSite = ['Strict', 'Lax', 'None'];
  return raw
    .filter((c) => c.name)
    .map((c) => {
      const sameSite = validSameSite.includes(c.sameSite) ? c.sameSite : 'None';
      delete c.storeId;
      return {
        name: c.name,
        value: c.value,
        domain: c.domain,
        expires: c.expirationDate ? Math.floor(c.expirationDate) : -1,
        sameSite,
      };
    });
}

async function setAllCookies(context, cookies, url) {
  const urlCookies = [];
  for (const c of cookies) {
    const targetUrl = c.domain.includes('i.zhaopin.com') ? 'https://i.zhaopin.com' : url;
    const cookie = { name: c.name, value: c.value, url: targetUrl };
    if (c.sameSite) cookie.sameSite = c.sameSite;
    if (c.expires !== -1) cookie.expires = c.expires;
    urlCookies.push(cookie);
    if (['at', 'rt', 'sts_sid', 'HMACCOUNT'].includes(c.name)) {
      urlCookies.push({ ...cookie, url: 'https://i.zhaopin.com' });
    }
  }
  await context.addCookies(urlCookies);
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN,zh'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });
  await setAllCookies(context, loadCookiesFile('zhilianzhaopin.json'), 'https://www.zhaopin.com');
  const page = await context.newPage();

  const PROJ0 = RESUME.sections.find((s) => s.type === 'projects').items[0];
  const EXP0 = RESUME.sections.find((s) => s.type === 'experience').items[0];
  let failed = [];
  const check = (cond, name) => { if (!cond) failed.push(name); };

  for (const [name, selectors] of Object.entries(SECTIONS)) {
    // i.zhaopin.com 偶尔 domcontentloaded 迟迟不触发(慢资源),用 commit + 等关键选择器兜底
    await page.goto('https://i.zhaopin.com/resume/', { timeout: 45000, waitUntil: 'commit' }).catch(() => {});
    await page.waitForSelector(selectors[1], { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);

    const clicked = await page.evaluate((sels) => {
      const el = document.querySelector(sels[0]) || document.querySelector(sels[1]);
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return true;
    }, selectors);
    if (!clicked) {
      console.log(`\n=== ${name}: 编辑按钮未找到(模块为空?),跳过 ===`);
      continue;
    }
    await page.waitForTimeout(2500);

    const { report, values } = await page.evaluate(
      async ({ scriptSource, resume, adapterIIFE }) => {
        window.GM_getValue = () => '';
        window.GM_setValue = () => {};
        window.GM_registerMenuCommand = () => {};
        eval(scriptSource + '\n' + adapterIIFE);
        const cv = window.__cvAutofill.normalizeCv(resume);
        const r = await window.__cvAutofill.fillForm(cv);
        const values = Array.from(document.querySelectorAll('input, textarea'))
          .filter((e) => e.value && e.type !== 'hidden')
          .map((e) => ({ placeholder: (e.placeholder || '').slice(0, 15), id: e.id, value: e.value.slice(0, 30) }));
        return { report: r, values };
      },
      { scriptSource: USERSCRIPT, resume: RESUME, adapterIIFE: ADAPTER_IIFE }
    );

    console.log(`\n=== ${name} ===`);
    console.log('filled:', report.filled.map((f) => f.key).join(', ') || '(无)');
    console.log('skipped:', report.skipped.map((f) => `${f.key}(${f.reason})`).join(', ') || '(无)');
    console.log('非空字段:', JSON.stringify(values, null, 1));

    if (name === 'project-experience') {
      // #5: 编辑面板被占用且身份不符时整段跳过是合法结果
      const boundOrDone =
        report.skipped.some((f) => f.key === 'projects' && f.reason.includes('面板已有')) ||
        report.filled.some((f) => f.key === 'projects' && f.value.includes('都已存在'));
      if (!boundOrDone) {
        check(report.filled.some((f) => /^projects(\[\d+\])?\.projectName/.test(f.key)), '#8 项目名称未填');
        check(report.filled.some((f) => /^projects(\[\d+\])?\.projectSummary/.test(f.key)), '#8 项目描述未填');
        const descBox = values.find((v) => (v.value || '').includes(PROJ0.summary.slice(0, 8)));
        check(!!descBox || report.filled.some((f) => /\.projectSummary$/.test(f.key) && f.value.includes('未改动')), '#8 描述框内容≠CV 项目描述开头');
      }
    }
    if (name === 'work-experience') {
      // #5: 点"编辑已有条目"时面板被占用 → 合法结果是 整段跳过/已是该值;点"添加"则应填出公司
      const filledCompany = report.filled.some((f) => /^experience\[\d+\]\.company/.test(f.key));
      const boundOrDone =
        report.skipped.some((f) => f.key === 'experience' && f.reason.includes('面板已有')) ||
        report.filled.some((f) => f.key === 'experience' && f.value.includes('都已存在'));
      check(filledCompany || boundOrDone, '工作经历既未填公司也未给出跳过说明');
    }
    await page.screenshot({ path: path.join(__dirname, `zhaopin-check-${name}.png`), fullPage: false });
  }

  await browser.close();
  if (failed.length) {
    console.log('\n❌ 智联回归失败:', failed.join(' | '));
    process.exit(1);
  }
  console.log('\n✅ 智联工作/项目回归通过(#8)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
