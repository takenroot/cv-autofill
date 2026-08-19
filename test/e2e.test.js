const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const EXT_DIR = path.resolve(__dirname, '..');
const TEST_PAGE = 'http://localhost:8765/test/test-form.html';
const CV_PATH = path.join(EXT_DIR, '..', 'cv', 'site', 'data.json');
const SCRIPT_PATH = path.join(EXT_DIR, 'prototype', 'cv-autofill.user.js');

const CHROME_PATH = process.env.CHROME_PATH || '/home/saltedfish/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';

async function run() {
  const cv = JSON.parse(fs.readFileSync(CV_PATH, 'utf8'));
  const script = fs.readFileSync(SCRIPT_PATH, 'utf8');

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
  });

  const page = await browser.newPage();
  await page.goto(TEST_PAGE);

  // 注入 userscript 并 mock GM 函数，然后直接填充
  await page.evaluate(({ scriptSource, cvJson }) => {
    window.GM_getValue = () => '';
    window.GM_setValue = () => {};
    window.GM_registerMenuCommand = () => {};

    const body = scriptSource.replace(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==/, '');
    eval(body);

    const raw = JSON.parse(cvJson);
    const normalized = window.__cvAutofill.normalizeCv(raw);
    window.__cvAutofill.fillForm(normalized);
  }, { scriptSource: script, cvJson: JSON.stringify(cv) });

  // 读取字段值
  const result = await page.evaluate(() => {
    const v = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      if (el.type === 'radio' || el.type === 'checkbox') return el.checked;
      return el.value;
    };
    return {
      name: v('#realName'),
      email: v('#emailAddr'),
      phone: v('#mobile'),
      genderMale: document.querySelector('input[name="gender"][value="1"]')?.checked,
      genderFemale: document.querySelector('input[name="gender"][value="2"]')?.checked,
      birthday: v('#birthday'),
      city: v('#city'),
      currentCity: v('#currentCity'),
      workYears: v('#workYears'),
      expectPosition: v('#expectPosition'),
      githubUrl: v('#githubUrl'),
      selfIntro: v('#selfIntro'),
      company: v('#companyName'),
      position: v('#jobTitle'),
      workPeriod: v('#workPeriod'),
      workDesc: v('#workDesc'),
      school: v('#schoolName'),
      major: v('#majorName'),
      degree: v('#degreeType'),
      eduPeriod: v('#eduPeriod'),
      customQ1: v('#customQ1'),
      customQ2: v('#customQ2'),
      filledCount: document.querySelectorAll('.cv-autofill-filled').length,
      highlightCount: document.querySelectorAll('.cv-autofill-highlight').length,
    };
  });

  await browser.close();

  const expected = {
    name: cv.profile.name,
    email: cv.profile.email,
    phone: cv.profile.phone,
    genderMale: cv.profile.gender === '男',
    genderFemale: cv.profile.gender === '女',
    birthday: cv.profile.birthDate,
    city: cv.profile.nativePlace, // 籍贯(v2 名实合一)
    currentCity: '', // 现居城市: cv 不存该字段,v2 起停填(此前误填籍贯)
    workYears: '5',
    expectPosition: cv.profile.title,
    githubUrl: cv.profile.github,
    selfIntro: cv.sections.find((s) => s.type === 'summary')?.items.join('\n'),
    company: cv.sections.find((s) => s.type === 'experience')?.items[0]?.company,
    position: cv.sections.find((s) => s.type === 'experience')?.items[0]?.position,
    // v2: startDate/endDate → 引擎合成 "YYYY-MM - YYYY-MM|至今"
    workPeriod: (() => { const i = cv.sections.find((s) => s.type === 'experience')?.items[0]; return `${i.startDate} - ${i.endDate || '至今'}`; })(),
    workDesc: ((cv.sections.find((s) => s.type === 'experience')?.items[0]?.highlights) || (cv.sections.find((s) => s.type === 'experience')?.items[0]?.achievements) || []).join('\n'), // v2 highlights;v1 achievements 双读
    school: cv.sections.find((s) => s.type === 'education')?.items[0]?.school,
    major: cv.sections.find((s) => s.type === 'education')?.items[0]?.major,
    degree: '2',
    eduPeriod: (() => { const i = cv.sections.find((s) => s.type === 'education')?.items[0]; return `${i.startDate} - ${i.endDate || '至今'}`; })(),
    customQ1: '',
    customQ2: '',
  };

  const failures = [];
  for (const [key, want] of Object.entries(expected)) {
    const got = result[key];
    if (got !== want) {
      failures.push({ key, want, got });
    }
  }

  if (failures.length === 0) {
    console.log('✅ E2E test passed');
    console.log(`   Filled: ${result.filledCount}, Highlighted: ${result.highlightCount}`);
    process.exit(0);
  } else {
    console.error('❌ E2E test failed');
    for (const f of failures) {
      console.error(`   ${f.key}: expected ${JSON.stringify(f.want)}, got ${JSON.stringify(f.got)}`);
    }
    console.error(`   Filled: ${result.filledCount}, Highlighted: ${result.highlightCount}`);
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
