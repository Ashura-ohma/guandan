# V5 美术迭代与真实验收

继续使用已核对过的 [Impeccable critique/polish](https://impeccable.style/docs/critique/)（Apache-2.0）和 [Game Studios art-bible/asset-spec/asset-audit](https://github.com/Donchitos/Claude-Code-Game-Studios)（MIT）的可读性、交互状态、资源预算、实际截图复查方法。不执行未经审查的远程脚本、不虚报评分。每轮只修改独立目标，保留横竖屏及离线规则。

## R31 — 真正印刷纸牌
原先大牌选择器只有左角点数和右下单一花色，大面积可读纸牌面仍像图标。按实物西式牌面印制真实 2–10 花色数量、反向下半牌点、对角小角标、A 王牌印、J/Q/K 同系雕花章及大小王星印；级牌和逢人配保留原标签。保持电脑/手机原可读角标、真实实体牌 id/aria-label、选择状态及所有操作不变。仅大牌选择器生成装饰 DOM，叠放手牌、明牌区域和普通手牌渲染不增加子节点开销，装饰无输入/读屏干扰。无第三方素材、无新增运行文件。

156 项 Node 基线回归通过；`qa/picker-face.cjs` 实际 320×480、390×844、844×390 每屏开局并开 27 张大牌，按实体 id 核对点数花色真实 pips 数量，装饰位于原按钮内且不接收 pointer，所有原按钮仍≥44 CSS px，真实触摸返回同一 id 通过。人工目视首版发现旧背景裁切透明，经明确 cover 修复后复跑通过。普通三尺寸触摸开牌、提示、撤销、AI、精确恢复回归全通过；未做原生设备验收。
