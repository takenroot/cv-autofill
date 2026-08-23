// Boss直聘 CDP attach 探测：连用户真实 Chrome(带登录态), 探测简历/职位页表单
// 前置: Windows Chrome 以 --remote-debugging-port=9222 启动并登录 zhipin(见 docs/ZHIPIN_CDP.md)
// 用法: CDP_HOST=<windows-ip> node test/probe-zhipin-cdp.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// WSL 自动取 Windows 主机 IP(默认网关)
function getWindowsHost() {
  if (process.env.CDP_HOST) return process.env.CDP_HOST;
  try {
    const res = fs.readFileSync('/etc/resolv.conf', 'utf8');
    const m = res.match(/nameserver\s+([\d.]+)/);
    if (m) return m[1];
  } catch {}
  return '127.0.0.1';
}

async function extractFields(page) {
  return page.evaluate(() => {
    const isVisible = (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const getNearbyText = (el) => {
      const texts = [];
      const labelFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
      if (labelFor) texts.push(labelFor.innerText.trim());
      const parentLabel = el.closest('label');
      if (parentLabel) texts.push(parentLabel.innerText.trim());
      const formItem = el.closest('[class*="form-item"], [class*="formItem"]');
      if (formItem) {
        const label = formItem.querySelector('[class*="label"]');
        if (label) texts.push(label.innerText.trim());
      }
      const parent = el.parentElement;
      if (parent) {
        const first = Array.from(parent.children).find((c) => c !== el && c.innerText?.trim());
        if (first) texts.push(first.innerText.trim());
      }
      return texts.filter(Boolean).join(' | ').slice(0, 80);
    };
    return Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => {
        const t = el.type;
        return t !== 'hidden' && t !== 'submit' && t !== 'button' && t !== 'image' && isVisible(el);
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.type,
        id: el.id,
        name: el.name,
        className: (el.className || '').toString().slice(0, 60),
        placeholder: el.placeholder,
        nearbyText: getNearbyText(el),
      }));
  });
}

async function run() {
  const host = getWindowsHost();
  const endpoint = `http://${host}:9222`;
  console.log('连接', endpoint);

  const browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  const contexts = browser.contexts();
  console.log('contexts:', contexts.length);

  // 找到已打开的 zhipin 页面,没有就在现有 context 里开一个
  let page = null;
  for (const ctx of contexts) {
    for (const p of ctx.pages()) {
      if (p.url().includes('zhipin.com')) {
        page = p;
        break;
      }
    }
    if (page) break;
  }
  if (!page) {
    page = await contexts[0].newPage();
    await page.goto('https://www.zhipin.com/web/geek/resume', { timeout: 30000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
  }

  console.log('页面:', page.url());
  console.log('标题:', await page.title());

  const targets = [
    { name: 'resume', url: 'https://www.zhipin.com/web/geek/resume' },
  ];

  for (const t of targets) {
    if (!page.url().includes(t.url)) {
      await page.goto(t.url, { timeout: 30000, waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
    }
    const fields = await extractFields(page);
    console.log(`\n=== ${t.name} (${page.url()}) ===`);
    console.log('fields:', JSON.stringify(fields, null, 2));
    // 找编辑/添加按钮
    const buttons = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a, span, button, div'))
        .filter((el) => ['编辑', '添加', '新增'].includes(el.innerText?.trim()) && el.children.length === 0)
        .map((el) => ({ text: el.innerText.trim(), class: (el.className || '').toString().slice(0, 50) }))
        .slice(0, 20)
    );
    console.log('编辑按钮:', JSON.stringify(buttons, null, 2));
    await page.screenshot({ path: path.join(__dirname, `zhipin-cdp-${t.name}.png`), fullPage: false });
  }

  // 不关闭用户的浏览器,只断开连接
  await browser.close();
}

run().catch((err) => {
  console.error('失败:', err.message);
  console.error('确认: 1) Windows Chrome 已用 --remote-debugging-port=9222 启动 2) 防火墙放行 9222');
  process.exit(1);
});
