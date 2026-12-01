# 星曜掼蛋 · V3 美术规范及审查

## R11 — 灯巷雅集

**定位**：让单机掼蛋像一处夜色温暖的江南茶室，而不是通用 Web 工具。用户首要操作是直接开局、续局或练习；图画营造归属感，不能抢走按钮或牌面。

**设计方法来源（2026-12-01 核对）**：
- [Impeccable `critique`](https://impeccable.style/docs/critique/) / [`polish`](https://impeccable.style/docs/polish/)，[Apache-2.0 repo](https://github.com/pbakaus/impeccable)：先从真实渲染的用户任务诊断，再针对层次、字型、响应式、触控和运行状态有目的地打磨；不安装 hook 或执行未知远程程序，不报告未经运行的工具分数。
- [Claude-Code-Game-Studios `art-bible`](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/art-bible/SKILL.md)、[`asset-spec`](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/asset-spec/SKILL.md)、[`asset-audit`](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/asset-audit/SKILL.md)（MIT）：先确定气氛/色彩/可玩界面/资产预算，随后按实际用途定图，测量真实格式、像素和字节，检查引用、缺失和孤立资产。仅借方法，未复制其代码、文案或图像。

**R10 观察**：原作剪影画卷扁平、各模式像常规网页卡；积极的金色主按钮和翡翠桌、左上标题可保留。R11 先解决大厅主视觉，牌桌规则/触控/设置等不改。

- 色彩：暗翡翠/墨青为背景，琥珀铜金给主行动，象牙纸留给可玩的牌；重要文本不用低对比金属花纹。
- 形状：月下灯亭、竹影和石桥是场景语言。主操作为凸起的铜牌，次要操作低调直边，界面避免装饰性渐变堆叠；文本层级保留大标题和高对比的操作名。
- 字号：标题采用本地宋体/Serif 系列；普通文字继续系统中文字体；不得联网取字体。360×640、390×844、844×390 必须能点击开始和练习；横屏重点控制首屏高度，竖屏短屏可滚动到统计。
- 原创生成资产 `art_lantern_hall.webp`: 1120×630，115394 字节，140 KiB 预算，SHA256 `4a0041608cb55966216d4d942cdbc8f9751988e5358388c3cc503aa99a31396b`。通过 OpenAI 内置图像生成创建本项目独有的江南灯夜插画，未参考特定第三方 IP 或复制素材；原始设计提示为“月照江南水巷、灯亭桥与竹落在右侧，左 35% 保持深青静谧、供文字排版，无字无标识”。生成 PNG 不入库/不入 APK；只打包压缩 WebP，原原创矢量画保留为加载失败的后备。项目自制视觉资产，随本仓库现有许可条件分发；不主张不存在的第三方艺术许可或排他权。运行不依赖生成服务。
- 离线资源：仅新增精确文件名，不开放通配路径。WebP 正确 MIME 并采用二进制响应，无新增 Android 权限、CSP 放宽或外部请求。资产包测试继续按逐文件 SHA256 校验。

**验收**：本地真实 Chromium 1.56.1（打包 Web 资源，非 Android 原生设备）对原版、R11 各执行三视口交互烟测，观察真实 PNG，验证主行动触摸、出牌、AI、续局、无 CSP 违例。人工看图核对标题可读、真实插画没有遮挡按钮、横屏和紧凑屏主行动未被裁切。Android 原生显示未验收。
