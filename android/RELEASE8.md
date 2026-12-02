# 星曜掼蛋 8.0

此版本延续 7.0 的稳定发行身份 `io.neonguandan.release`，versionCode 从 132 增至 133，固定证书指纹不变。仍适用 Android 8.0+ 和 WebView 108+。正式签名与零 Android 权限检查不代表应用商店认证，遵循系统安全保护。

构建按 [7.0 发行说明](RELEASE7.md)，环境变量前缀改为 `RELEASE8_`（仍使用同一私钥，alias `release7`）。运行 `npm test` 与 `bash android/build-release8.sh`；CI 只使用一次性测试签名，不分发给用户。完整 7.0 历史构建请使用该版本对应 Git 提交。
