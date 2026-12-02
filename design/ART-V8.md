# 8.0 Sunlit Club: clear card-game surfaces

## References and constraints

- [大掼蛋（腾讯）](https://apps.apple.com/cn/app/id6502691626), official App Store listing: bright recognizable character branding, clear mode selection, recognizable game variations. Existing commercial preview illustrates a social card table rather than four horizontal dashboard widgets. We did not use its characters or art.
- [Commercial match screenshot](https://game.xiaomi.com/viewpoint/1270322523_1688383714952_149): bright blue and grass green, white playing cards, yellow/orange and blue action buttons. Borrowed the visual hierarchy, not its assets, multiplayer systems or monetization.
- [Impeccable](https://github.com/pbakaus/impeccable): color/contrast and visual critique principles. Prioritize readable foreground and visual hierarchy, action-first responsive layouts, avoid nesting decorative panels, ship one clear primary action. Preserve high-contrast opt-in.
- [Superpowers](https://github.com/obra/superpowers): verification-before-completion principle. Check actual rendered game surfaces and deterministic component state rather than judging the source alone.

## Art direction

Bright cloud blue/paper background, mint felt, fine warm wooden edging and a persimmon/gold primary button. Deep ink replaces low-contrast beige lettering. Warm white playing cards have saturated red hearts/diamonds and black clubs/spades; ghost suit ornament is deliberately subordinate to the playable corner rank/suit. Every venue keeps its own background illustration, including the newly generated cheerful daylight art. No external assets, runtime fonts, network requests or copied game imagery.

The new palette is in `palette8.css`, loaded after preexisting graphics and before the independent table layout. It does not modify deck generation, input or game state, and it skips the existing high-contrast mode. New original `art8_sunlit.webp`: 1280×720, approximately 156 KiB. The same asset provides the campaign heading art and a subdued setting beyond the play table. The alternate bamboo venue retains its original illustration and identity.

## Review iterations

1. Replace dark dashboard-like surfaces with real-time-game material hierarchy, distinct actions and daylit character illustration.
2. Browser evaluation: repair red suit specificity (red vs black numeric CSS values checked at runtime), unreadable level indicator/turn label and bamboo resource persistence; restore original image URL beneath a light haze.
3. Pixel-backed contrast audit caught both hero-caption samples, two plan-caption samples and one bamboo gold title. Darkened captions, lightened plan rows and increased gold-title contrast. Added light felt weave and restrained wood edge rather than increasing decorative content.
4. Tested portrait and landscape real card presentation and settings screenshot. Existing venue/brand/high-contrast suites passed on the independent palette copy. No physical-phone performance or manufacturer warning claim; integrated Android acceptance remains separate.
