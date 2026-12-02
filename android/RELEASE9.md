# 星曜掼蛋 9.0

由用户确认的「星曜牌局」原创设计发展而来。保持 8.0 的真实四人围桌和原有离线规则、存档；现代版画插画、星环双牌品牌符号、靛蓝桌布、纸牌与珊瑚橙主按钮统一。Android 8.0+，Chromium WebView 108+。

延续包名 `io.neonguandan.release`，versionCode 134 高于 8.0 的 133，发行证书指纹相同。遵循系统安全保护；正式签名不等于商店认证。

本地构建按 [7.0 发行说明](RELEASE7.md)，环境变量前缀 `RELEASE9_`，同一独立发行私钥和 alias `release7`。先运行 `npm test`，再运行 `bash android/build-release9.sh`。CI 一次性测试签名仅用于验收，不用于分发。旧版构建保留于历史提交。
