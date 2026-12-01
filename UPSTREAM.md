# 掼蛋开源项目对比与本次改造

比较时间：2026-12-01。项目保持纯前端、离线、Android WebView 兼容、无广告和无金钱玩法。

| 项目 | 优点 | 是否引入 |
| --- | --- | --- |
| [Guandan-Poker-Platform](https://github.com/mimaima699-ux/Guandan-Poker-Platform) | MIT、TypeScript、进贡与还贡、4 档 AI、记牌、手牌拆解、联机 | 本次移植公开记牌和贪心手牌拆解，沿用本项目合法牌枚举 |
| [itsVicOC/guandan](https://github.com/itsVicOC/guandan) | MIT、Python 桌面/终端、较完整赛制 | 作为后续规则对照；不引入桌面依赖 |
| [guandan-arena](https://github.com/shef-wang/guandan-arena) | MIT、浏览器对战、神经网络和多模型对局 | 不引入模型权重或 API，保持零运行依赖 |
| [guandan-coach](https://github.com/WYHCIPUC/guandan-coach) | 前端陪练、点评、公开记牌的产品方向 | 未确认明确许可证，不复制源码 |

## 本次实际改造

- 上游 MIT 来源：mimaima699-ux/Guandan-Poker-Platform commit 03dfbb684d3403bb045ba470005283b012ff12b4。
- `packages/core/src/ai/counting.ts` → `engine.js` 中 countUnseen/publicCardCount，适配本项目卡牌 ID、重复历史保护、红桃级牌数量；不读取任何隐藏牌。
- `packages/core/src/ai/power.ts` → `engine.js` 中 suggestHandPlan，复用本项目合法组合枚举，返回一种完整的合法拆法。
- 通过已有记录弹窗提供两项训练工具，不挤压窄屏桌面。手牌拆解不是预测对手或最佳出牌顺序。
- 第三方 MIT 通知随源码与后续 Android 打包资源保留。

## 验证与拒绝收益不足的改动

原版 70 项 Node 测试通过。本次新增 5 项回归测试，共 75 项通过；包含 40 局额外全 AI 对局，逐步核对公开未见牌总数，以及 30 组手牌拆解合法性、唯一性，另有模拟 UI 测试。

尝试将两项上游启发式作为第四档 AI，并进行固定 100 种子、双方互换的 200 局对照：
- 只增加公开记牌分数：93 胜 vs 原挑战 107 胜。
- 再加入末局贪心拆牌分数：98 胜 vs 原挑战 102 胜。
- 不足以证明新策略更强，且存在额外计算成本；没有纳入正式 AI 难度，保留原 AI。两次都为同一组探索性种子，非独立盲测。

进贡、还贡、抗贡仍未接入；它们需要新局状态、人工选择合法贡牌、真实交换和存档兼容测试，不能只替换规则说明。Android APK 尚未重新构建或真机测试。
