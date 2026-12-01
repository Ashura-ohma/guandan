# 星曜掼蛋 · 俱乐部体验包

## 与以前的版本区分

本次十轮打磨的独立 APK 使用 `io.neonguandan.clubpreview`，版本 `2.0.0-club-preview`（versionCode 11），Android 8.0 / API 26 起，targetSdk 35。文件 `neon-guandan-club-preview-2.0.0.apk`。原版 `io.neonguandan.game` 与先前教练体验 `io.neonguandan.coach` 的包名与签名不改变；三个应用可并存，应用私有存档互不共享。**不是旧应用的覆盖更新**，无需卸载旧应用。

这是开发体验包，不是应用商店正式版；Android 真机安装、转屏、音频焦点尚需设备验收。

## 可信构建与附件

使用 JDK 21、Android SDK platform 35、build-tools 35.0.0，以及 Python 3、zip：

```bash
bash android/build-club-preview.sh
```

PR CI 默认使用一次性、独立签名，密钥只位于临时目录且构建完成后销毁，不上传到 GitHub Actions，不打包到 APK。该签名无法用于之后的覆盖更新；下一次临时签名 APK 即便包名相同也不能保证覆盖安装。不要关闭 Android 安全检查，也不要为了体验包删除尚需保留存档的旧包。

若未来确需兼容升级，**应在第一份需要长期保存的预览 APK 签名前**由所有者自己持有独立的 `club-preview` alias PKCS#12 keystore，并妥善备份。三个环境变量同时提供：`CLUB_SIGNING_KEYSTORE`（外部私有文件绝对路径）、`CLUB_SIGNING_PASSWORD_FILE`（外部私有密码文件绝对路径）、`CLUB_SIGNER_SHA256`（公钥证书 SHA-256 小写十六进制）。签名密码和密钥文件权限必须仅限所有者读写，二者不可置于仓库目录内。实际签名证书必须与公钥指纹匹配且不能是既有生产签名证书。默认 GitHub PR CI 不读取任何签名 Secret，也不应把私钥、密码、私钥下载链接或 Base64 放到 CI、聊天、源码或 artifact。选择长期签名只能由真正掌握密钥的所有者完成；此次未创建/保存长期密钥。

验证产物：
- `release.json`：包名、versionCode/Name、SDK、精确 APK 字节数和 SHA-256、公开签名证书哈希、签名模式、CI merge commit 与 PR head（如果提供）、真实设备测试状态。
- `SHA256SUMS.txt`：APK 完整性。`(cd android/build/club-preview && sha256sum -c SHA256SUMS.txt)` 可验证。
- `badging.txt`、`signature.txt`、`verification.txt`：真实 SDK 输出、ZIP/运行资源校验、独立证书匹配。
- `asset-checksums.json`：准备时的源码与 APK 中离线资源 SHA-256。

原始签名脚本 `build.sh` 与原始生产 manifest、证书指纹不变。新脚本禁止复用生产证书并要求 APK v2 签名验证通过。`verify-package.py --club-preview --expected-certificate <SHA256> <APK>` 切换独立预览校验模式；默认严格验证原签名。验证器合成测试不能取代真实 SDK 验证或 Android 安装。

## 可重复性能检查（非 Android 真机）

在仓库根目录执行 `node qa/engine-performance.mjs`；固定 24 个种子、覆盖三个难度与 2-A 级，统计开局牌型枚举、AI 选择、教练、手牌规划和完整对局耗时。确保完整对局在 350 次操作以内结束。若版本引入进贡或交互阶段，则测试按相应模式扩充。

使用 Playwright 1.56.1 / Chromium 官方浏览器，在 `android/prepare-assets.py` 准备的 APK 内网页目录启动本地 HTTP 服务后执行 `node qa/browser-performance.cjs`。实际触摸打开大厅、开局、选牌、提示、大牌选择器、存档恢复；样本八次（横竖屏各四次），开启 Chromium CDP 4 倍 CPU 节流，统计操作到两个动画帧以及 Long Task 最大值。耗时包含自动化协议开销，不是手机触摸延迟或 FPS，不能与原生真机数据直接对比。

首轮视觉基线在本地 Node 24.22.3 的 24 局（1888 个 AI 动作）测得 AI 决策 p95 0.45ms、峰值 13.6ms；教练建议 p95 11.28ms；手牌规划 p95 6.23ms，完整对局 p95 18.5ms。最大结算状态 JSON 19,086 bytes。实际 Chromium 141.0.7390.37 / 4x CPU 节流：冷大厅 p95 348.6ms、开局 p95 317ms、单张触摸 p95 113ms、提示 p95 200.6ms、选择器 p95 390.7ms、恢复 p95 258.9ms。最大 Long Task 195ms，说明低性能环境上的渲染/弹窗还有打磨空间；不建议在没有测量的情况下更换规则引擎或宣称真机不卡顿。最终集成代码需重新实际执行上述测试，报告新的数字而非沿用基线。

最终十轮候选本地回归（2026-12-01）：相同 24 局、1888 AI 动作，决策 p95 0.63ms、最大43.61ms，教练 p95 9.01ms、最大13.81ms，完整对局 p95 47.52ms。八次真 Chromium 4× CPU 节流采样：大厅 p95 365.8ms、开局382.6ms、首次触摸329.9ms、提示167.5ms、选牌器183.6ms、恢复222.6ms，最大 Long Task 228ms。首次触摸基准比首轮慢，包含开局动效期间自动化操作与稳定等待；没有真实设备数据，不能断言真机性能优劣。在 320×640、360×640、390×844、844×390 视口真实触控验收均通过；110 Node、41+135 白名单、19+14 包验证测试通过。
