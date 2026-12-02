# 星曜掼蛋 7.0 独立发行包

- 包名：`io.neonguandan.release`，版本 `7.0.0`，versionCode 132；与 6.0 体验包并存，旧存档不受影响。
- Android 8.0+，要求 Chromium 108+ Android System WebView。Android API 35 target，SDK build-tools 36.0.0。
- 发行证书的新公钥 SHA-256 由 `release-signer-certificate.sha256` 固定。后续覆盖更新需使用相同私钥，并提高 versionCode。
- Android 的侧载警告、OEM 安全扫描与应用来源评估不能靠签名保证消失；不要关闭系统保护。本项目没有获得应用商店认证。
- 不申请 Android 权限；不接广告、联网、登录或分析 SDK；限制 WebView 加载明确列出的本地资产，禁止外部网络和文件访问。

## 构建并验证

GitHub Actions 在 PR 中仅生成一次性测试签名的 APK，用来跑真实 Android 模拟器，不是给用户安装的正式包。不会向 CI 注入发行密钥。

本地发行应使用私下保存的独立发行密钥与密码文件，输入文件只允许所有者访问，不能位于源码树内。请在独立安全位置备份并保管密钥，千万不要上传仓库、CI 制品或安装包。

```sh
export ANDROID_SDK_ROOT=/path/to/android-sdk
export RELEASE7_PRIOR_MASTERPIECE_SHA256=10b985c5bee06954b64643dd69a8a212bc3460e5390b029617d5caf7a0137759
export RELEASE7_SIGNING_KEYSTORE=/private/path/release.p12
export RELEASE7_SIGNING_PASSWORD_FILE=/private/path/password.txt
export RELEASE7_SIGNER_SHA256="$(cat android/release-signer-certificate.sha256)"
npm test
bash android/build-release7.sh
```

输出位于 `android/build/release7/`。完整离线资产、应用权限、v2/v3 签名、证书、公版元数据、安全属性及 ZIP 逐项 SHA-256 都须通过实际 Android SDK 和独立检查。

6.0 及更早的历史包，不应拿 7.0 源码重新构建；请使用该版本对应 Git 提交。旧包不是被 7.0 覆盖升级的目标。

CI 通过后可以使用 `python3 android/compare-release-payload.py CI.apk RELEASE.apk` 核对两包除签名元数据外的每个编译和资源条目。内容相同也不应说成同一个签名 APK 已在模拟器安装。
