# 星曜掼蛋 · 4.0 雅集珍藏体验包

包 `io.neonguandan.collectorspreview`、`4.0.0-collectors-preview`、versionCode31、`neon-guandan-collectors-preview-4.0.0.apk`，Android API26起、target35。与原版、教练、2.0俱乐部、3.0珍藏包独立共存，不能覆盖其他包；存档各自隔离，不必卸载旧版。仍为独立体验包，未进行物理真机安装/系统音频焦点/触感/TalkBack或应用商店认证。

## 签名及可重现来源

`bash android/build-collectors-preview.sh` 使用 SDK35、JDK21；保持原 `build.sh`、2.0/3.0 scripts、各自 manifest 和验证器不变。默认临时签名，不持久保存、不上传、不导出私钥；公开证书摘要与先前原版和已交付三次体验签名都不同。CI 严格禁止长期签名环境输入。

长期升级必须在用户自己控制的设备上使用专用且安全备份的 keystore：`COLLECTORS_SIGNING_KEYSTORE`、`COLLECTORS_SIGNING_PASSWORD_FILE`（均在仓库外、only-owner权限、绝对路径，推荐PKCS#12，alias `collectors-preview`），并提供 `COLLECTORS_SIGNER_SHA256` 的实际公钥证书pin（所有三个同时）。绝不把真实密钥或密码上传到仓库/PR、聊天/CI/artifact，也无需关闭系统安全检查。用户必须自己掌握此密钥；不能靠重新签名覆盖已经用另一短期证书安装的APK。本轮没有创建长期密钥。

此版在3.0离线资源、CSP、自动 CI PR head/merge commit/tree、clean tree、APK整包摘要的基础上：
- 逐一列出每个实际编译APK条目的精确字节数与SHA-256，`package-entries.json` 自身哈希写入release.json；检查资源的具体交付路径，不允许额外DEX、未列入res、任意META-INF、私钥材料。
- 精确三项AAPT编译图标资源，PNG/DEX/二进制manifest正确头，APK≤8MiB，解压有效内容≤16MiB，约束错误资产导致包体膨胀。
- 实际SDK严格要求v2/v3签名、原生Manifest、安全配置、无Android权限、adaptive launcher、zipalign；不把合成fixture视为真实编译。39个新合成用例验证独立manifest、整包/逐条hash、CSP、证书、任意额外资源、binary头、CI来源，保留旧19+14+27用例。

下载时先比对独立 CI 提供的外层归档SHA-256，再在解包目录执行：

```bash
python3 android/verify-collectors-preview.py /path/to/artifact \
  --download-only --expected-head <trusted-pr-head> \
  --expected-apk-sha256 <trusted-ci-apk-hash>
```

无SDK模式核验实体包字节与证据，不能独立验数字签名；有官方SDK则加`--sdk`，使用AAPT/APKSIGNER环境变量指定真实工具。源码可用则省略`--download-only`，额外核对全部已审核运行资源的原始hash。release.json中native_device_verified永远保持 false，不能因虚拟机测试自动声称物理真机验证。

## 官方 Android emulator 验收建议

[GitHub-hosted Linux runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) 官方说明支持Android硬件加速，可使用官方 SDK manager、AVD manager 和 [headless emulator命令](https://developer.android.com/studio/run/emulator-commandline)。`android/emulator-job.yml` 提供可在最终候选workflow追加的job（依赖前置签名 artifact），不用第三方 emulator action，不控制任何用户手机。只对隔离新 `emulator-5554` 安装、验证QEMU、关闭模拟器网络、真实原生Activity/WebView/触摸开局27张、提示出牌、横屏、后台强停恢复并核对剩余牌<27；截图、AndroidRuntime日志和独立状态JSON。脚本不接入WebView调试，不关闭安全功能、不变更物理设备。无KVM/不可加速写明 `NOT_RUN` 并保留证据，不是通过；若启动实际虚拟机后功能失败，则CI明确失败。

本地环境实际执行 availability gate 得 `NOT_RUN`（无 /dev/kvm、无 SDK）；第三批最终 CI 才能确认是否具备真正模拟器能力。物理手机、多种OEM WebView和音频焦点仍需要单独验收。
