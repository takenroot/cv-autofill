# Boss直聘 CDP 探测指南

Boss直聘的 warlock 反爬 SDK 会把 Playwright 启动的浏览器实例直接重定向到 `about:blank`（已验证：headless、headful+xvfb、webdriver 补丁、脚本拦截全部无效）。但 curl 能拿到 200，说明封锁点是指纹检测而非网络层。

**解法：attach 你日常使用的真实 Chrome** —— 真实浏览器 + 真实登录态，反爬不触发。

## 步骤

### 1. 在 Windows 上启动带调试端口的 Chrome

**先完全退出所有 Chrome 窗口**（否则新参数不生效），然后 Win+R 运行：

```
chrome.exe --remote-debugging-port=9222
```

如果提示找不到，用完整路径：

```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
```

### 2. 在这个 Chrome 里登录 Boss直聘

打开 https://www.zhipin.com/ 确认已是登录状态（右上角有你头像）。顺便打开简历页：https://www.zhipin.com/web/geek/resume

### 3. 告诉 Claude"Chrome 已就绪"

Claude 会从 WSL 通过 `http://<Windows主机IP>:9222` attach 进去探测。

> 2026-08-20 注:当前主力路径是 **MV3 浏览器扩展**(`extension/`)。CDP 仍保留用于国聘等 SPA 内联编辑页的真站验证,以及 Patchright/手动 DOM 复制等备选方案。
>
> 如果 CDP 连接失败，可能是 Windows 防火墙拦了 9222 端口。临时方案：在 Windows PowerShell(管理员)执行
> `New-NetFirewallRule -DisplayName "CDP" -Direction Inbound -LocalPort 9222 -Protocol TCP -Action Allow`

## 备选方案（如果你不想用 CDP)

- **patchright**: patched Playwright 驱动，专门修掉指纹检测点。需要你明确同意后 Claude 才会安装（`npm install patchright`)。
- **手动复制 DOM**: 你在简历编辑页 F12 → Elements → 复制 `<form>` 或主容器 outerHTML 发给 Claude,离线分析选择器。零风险但迭代慢。
