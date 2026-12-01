# R19 — 设备矩阵、可访问操作和像素对比度

## 方法与证据门槛

应用 [superpowers TDD / debugging / verification](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills)、[Game Studios QA plan](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/abc0de79d6ceb0b5d7aa693945849b3937afbe6a/.claude/skills/qa-plan/SKILL.md)、[impeccable audit](https://github.com/pbakaus/impeccable/blob/be9e2608003a9eb5248ce021c92789c014fd3360/skill/reference/audit.md) 的方法：先执行真实渲染与复现，不执行外部脚本；按严重性修复明确根因，重新运行原证据，完整 CI 后才通过。仅记录能验的范围，不声称 WCAG 全量认证、热性能或原生 Android 结果。

## RED → GREEN（2.0 原基线与独立 R19 补丁）

- P0，320×480 CSS 视口的大字、点数/花色排列里控制栏底部达508px、点击提示的中心位于视口之外；同点分组也越界。667×375 同点分组的控制栏底部381px；568×320顶部按钮 y=-1.5。原因：牌桌的固定最小高度与窄窗内牌面/操作栏高度总和超过可用窗口。将牌桌在短窗中的最小高度调整为 flex 剩余空间、顶部控制条和按钮高度一致而不缩牌；在窄竖屏把主操作提高至44px。实际 Chromium 7 视口 × 3 排序，20 几何/命中失败→0。真实截图目视，展开牌面的最小横向/纵向交互尺寸51–58px（没有叠牌的卡片命中问题）。叠牌角标仍以独立展开牌面保证完整替代，不把叠牌都宣称44px目标。
- P1，浅金主模式描述由 opacity .72 造成对比度3.85:1/3.91:1，解除额外透明后实测6.90:1/7.10:1；横屏座位名和部分底纹产生3.83:1，深绿独立底板修至13.60:1。两视口抽样40个真实文本，3个不达正常字4.5:1/大字3:1门槛→0。`contrast-audit.cjs` 在同样布局下对比原截图与文字透明截图，基于实际字形像素底色采样并考虑文本/祖先透明度，从样本的保守第5百分位推算对比度。不是完整无障碍审核，不把禁用控件或视觉装饰当必需文字。
- 交叉验证真实键盘关闭设置并恢复触发按钮焦点、Space 选择展开牌、准确恢复27张手牌；实际触摸模态与排序，未使用强制点击遮挡控件。

## 重跑

`python3 android/prepare-assets.py` 指定本地 HTTP 服务器根目录 `android/build/assets/www`，安装Playwright 1.56.1及官方 Chromium；在本地服务启动后运行：

```bash
node qa/commercial-device-audit.cjs
QA_CONTRAST_GATE=1 node qa/contrast-audit.cjs
```

`qa/screenshots/commercial-device-audit.json` 与 `contrast-audit.json` 记录详细几何/像素证据；21张不同设备排序截图供人工目视。现有7套浏览器场景及110+ Node用例并行回归，CPU 4x 节流性能另记录。新美术和交互合并后必须重跑；具体候选及实际 CI 结果由总迭代记录标记。
