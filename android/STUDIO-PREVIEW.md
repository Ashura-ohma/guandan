# 星曜掼蛋 · 3.0.0 珍藏体验版

## APK 身份及安装

- 文件名 `neon-guandan-studio-preview-3.0.0.apk`，包名 `io.neonguandan.studiopreview`，versionCode 21，versionName `3.0.0-studio-preview`。
- Android 8.0 / API 26 起；target SDK 35；无 Android 权限、无广告、无账号、无需联网。保留全部离线图像、规则、音效和练习功能。
- 可与原版 `io.neonguandan.game`、教练版 `io.neonguandan.coach`、2.0 俱乐部体验版 `io.neonguandan.clubpreview` 并存；独立应用不读取其他 APK 的私有存档。勿卸载已有应用或关掉安全检查。3.0 为独立体验安装包，并非旧版覆盖更新，尚未验证 Android 真机安装、触感、系统音频焦点或应用商店认证。

## 可信构建及以后升级

`bash android/build-studio-preview.sh` 使用与2.0 相同的 SDK 35/JDK 21 构建工具链，生产及2.0构建脚本保留。CI `pull_request` 默认只使用一次性独立证书，构建结束丢弃临时签名目录，不上传私钥。下一次临时证书与此次不同，不能保证覆盖体验版。CI 产物只含 APK、签名/manifest 验证结果、版本/源码/资产/整包 SHA-256 元数据。

长期兼容升级要求**首次决定跨版本保存时即使用同一个签名和包身份**。如所有者未来决定使用长期珍藏体验版，可以在自己的受控电脑上使用独立的 `studio-preview` alias PKCS#12 keystore，备份密钥与恢复方式，并由其直接保管；初次采用长期签名不能让已用另一枚临时证书安装的 APK 获得升级资格。可选的本地构建环境变量：`STUDIO_SIGNING_KEYSTORE`（源码目录外的 owner-only 私钥文件绝对路径）、`STUDIO_SIGNING_PASSWORD_FILE`（目录外 owner-only 密码文件绝对路径）、`STUDIO_SIGNER_SHA256`（公开证书小写 SHA-256）。脚本核对实际公开证书，不得使用旧生产签名；CI 明确拒绝长期签名输入。不要把私钥、密码、密钥下载链接或 Base64 放进仓库、聊天、PR 工作流或 artifact；本轮没有创建长期密钥。

## 可重现的包验收

`verify-studio-preview.py` 检查精确资产清单（6 JS/HTML/CSS 与3 WebP，另有第三方许可）、CSP 每项指令无重复、ZIP/所有源与资产 SHA、包名版本、文件长度及签名证书。构建时使用真正的 Android SDK 检查 APK v2 签名、无 Android 权限、原生启动 Activity、屏幕旋转、安全配置、zipalign。`release.json` 记录 Git checkout commit/tree、PR head、CI run、是否为 clean tree、签名模式及 APK 哈希；未真机验收字段保持 false。PR CI 确保输入 head 属于 checkout merge commit，不把脏工作目录误标正式来源。

下载产物时先通过受信的 CI 结果验证 artifact ZIP SHA-256，再对解包目录运行：

```bash
python3 android/verify-studio-preview.py /path/to/artifact \
  --download-only --expected-head <verified-pr-head-sha> \
  --expected-apk-sha256 <apk-sha256-from-trusted-ci>
```

这会验证 APK 与元数据、证书报告、源 head 是否一致；**不等同于独立验签**。有 SDK 时再加 `--sdk`（支持 AAPT / APKSIGNER 环境变量），检查真实签名和 Android Manifest。信任链应来自受信的 GitHub Actions run 及其 artifact digest，不要只凭自带的 SHA 文件或签名文字报告断定来源。源码目录可用时，不加 `--download-only` 即可额外核对当前源哈希。

27 项新的合成 APK/SDK 输出桩测试验证：独立 manifest、未知身份/版本/证书、错误 source head/clean tree、整包与资源证据变更、重复 ZIP、WebP 格式、临时私钥误入、额外 DEX/文件、严格离线 CSP、禁用 Android 权限。实际 SDK 证据由 CI 提供，合成测试绝不替代真实签名或真机结果。
