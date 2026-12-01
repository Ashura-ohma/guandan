# 牌课与成长档案 UX / system brief
R15 使用 [Claude-Code-Game-Studios ux-design](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/ux-design/SKILL.md) 的屏幕/流程/组件/可达性方法及 [design-system](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/design-system/SKILL.md) 的玩法、数据、持久化、QA关注点。原项目 MIT；仅借鉴设计流程，未安装脚本或复制代码。 [Superpowers TDD](https://github.com/obra/superpowers/tree/main/skills/test-driven-development) 在实现前新增明确失败的测试（12题数、规则判定、旧徽章与复习迁移），见本地 red→green 测试。

- 入口 → 课程首页 → 推荐复习/自由选课 → 点牌/不出 → 反馈 → 继续、复习或随时退出；不够明确时给线索，不自动代打。
- 入门→组合→实战为建议顺序，不锁关。通过和需要复习分别记录；错误不是永久标签。无时间压力、排行、连胜惩罚或购买。
- 手机竖屏单列、横屏章节三列，练习仍复用原横屏双栏；触控至少 44px，选择与反馈有可读文字及 aria-pressed，内容可滚动。
- 两个独立学习键，不碰当前真实牌桌、胜率或暗牌。全部牌型由真实引擎验证。
- QA：Node 对十二题穷举所有手牌子集并校验合法和目标等价；Chromium 实际点牌完成 12/12、使用提示→推荐复习→无提示通过、重载保留、未修改实时牌桌；390×844、844×390，Android 准备资源本地验收，非真机。

## R16 · 我的牌艺与局后回看

- 自选目标三项（头游、携手双上、我方打过 A），自由选择或取消，无锁关、积分兑换、物品购买、联网、广告、倒计时、任务失效、随机奖品、惩罚或连续天数。
- 成就由已结算的真实牌座结果决定，包含托管，不暗示人类技术认证；明牌练习保留历史但不授实战成就。所有模式继续计入旧版累计统计，因此旧统计保留且不虚构历史。
- 最近最多十二次结算记录：模式、级牌、难度、输赢、名次、出牌/不出/火力次数。双下以双下显示，不假称第三、第四名有确定先后。局后可跳转现有完整回看、档案或返回结算。
- `stats.journey` 随既有 schema:2 原子 checkpoint 一次性提交，镜像失败也不会重复记账；损坏/缺失字段仅取合法记录。目标选择独立键 `guandan-journey-goal-v1`，不影响对局。
- Superpowers RED：先写两条测试（真实完成一次、镜像丢失、返回流程、旧数据、错误记录、练习隔离、容量边界），原版明确失败；GREEN：实现后通过完整 113 Node。真实浏览器生成种子局末的合法最后一张牌，实际点击出牌结算、打开回看与档案、返回/重载/取消目标。390×844、844×390 均通过；横屏结算固定网格位，避免档案块挤走名次和下一局操作。无真实设备运行。
