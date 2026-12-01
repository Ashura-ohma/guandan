# 牌课与成长档案 UX / system brief
R15 使用 [Claude-Code-Game-Studios ux-design](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/ux-design/SKILL.md) 的屏幕/流程/组件/可达性方法及 [design-system](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/design-system/SKILL.md) 的玩法、数据、持久化、QA关注点。原项目 MIT；仅借鉴设计流程，未安装脚本或复制代码。 [Superpowers TDD](https://github.com/obra/superpowers/tree/main/skills/test-driven-development) 在实现前新增明确失败的测试（12题数、规则判定、旧徽章与复习迁移），见本地 red→green 测试。

- 入口 → 课程首页 → 推荐复习/自由选课 → 点牌/不出 → 反馈 → 继续、复习或随时退出；不够明确时给线索，不自动代打。
- 入门→组合→实战为建议顺序，不锁关。通过和需要复习分别记录；错误不是永久标签。无时间压力、排行、连胜惩罚或购买。
- 手机竖屏单列、横屏章节三列，练习仍复用原横屏双栏；触控至少 44px，选择与反馈有可读文字及 aria-pressed，内容可滚动。
- 两个独立学习键，不碰当前真实牌桌、胜率或暗牌。全部牌型由真实引擎验证。
- QA：Node 对十二题穷举所有手牌子集并校验合法和目标等价；Chromium 实际点牌完成 12/12、使用提示→推荐复习→无提示通过、重载保留、未修改实时牌桌；390×844、844×390，Android 准备资源本地验收，非真机。
