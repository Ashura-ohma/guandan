# R13 & R14: input continuity and responsive selection

Baseline source e28a4c9c4b344b584ffd9b776f531f79e492ac30. Methods read directly:
- [Superpowers test-driven-development](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/test-driven-development/SKILL.md): reproduce in failing tests first, then minimal implementation and full regression.
- [Superpowers systematic-debugging](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/systematic-debugging/SKILL.md): separate the actual changed DOM, motion geometry, and browser input cancellation rather than guessing at UI speed.
- [Superpowers verification-before-completion](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/verification-before-completion/SKILL.md): fresh suite and real-browser checks, scoped claims.
- [Open-game-skills browser-input](https://github.com/jammyfu/open-game-skills/blob/main/skills/disciplines/browser-input/SKILL.md): release transient pointer state on hide, blur, native interruption, modal ownership transfer, pointer cancellation and capture loss; real input validation. Reference only; no external scripts or source copied.

## R13: pace

Actual defects isolated: previous render recreated the entire hand even for a rival play; keyboard focus and active touch targets disconnected. Deal animation physically moved the touch rows; stable hit targets matter more than movement decoration. Hint button (selection only) rerendered the entire table without a new game action.

Evidence from Chromium 141, Android-prepared offline assets with CSP, deterministic deals:

|Viewport|first touch response, baseline → revised (ms)|10 hint/clear pairs mean synchronous JS (ms)|hand render mutations across own play + first rival|hint/clear DOM rebuilds|retained focused card|
|---|---:|---:|---:|---:|---|
|390×844|29 → 51|16.16 → 4.91|2 → 1|20 → 0|no → yes|
|844×390|42 → 74|19.70 → 1.72|2 → 1|20 → 0|no → yes|
|360×640|32 → 26|15.82 → 1.96|2 → 1|20 → 0|no → yes|

The first-tap numbers fluctuate with concurrent cloud load; no latency improvement asserted for that metric. Stable geometry and elimination of needless hand and table rebuilds are deterministic assertions. The rows retain their nodes only if state identity, card data, order, sizing, and layout are unchanged. Selection still updates pressed states; actual own-card changes rebuild. Red tests for row movement and replaced hand nodes failed first, then passed. A browser-specific red test also confirmed unnecessary table rebuild during hints before changing the hint handler.

## R14: intention and accessible selection

Actual touch drag through CDP, then dispatch native pause/resume before lifting the finger. The old version retained preview and selected stale cards on release on both fitted layouts; new version clears preview and ignores the old touch. Native horizontal scroll remains in the narrow scrollable hand (the browser test skips the drag fixture there). Opening menus, leaving the table, losing capture or blur and taking back or giving away AI control also reset transient gesture state. The auto-control regression was red before adding the cancellation.

In fan and expanded picker, native button keyboard access remains available; arrows move among actual card buttons, Home/End step to endpoints, Space selects without playing. Cards now announce readable suit/rank/level and deck copy; operation status leads with a short verdict to avoid truncation hiding legality. All browser baseline checks for keyboard navigation, spoken label, and status verdict were red before implementation. Tested those same checks green at 390×844, 844×390, and 360×640. Actual checkout also passed the previous touch/drag/bomb/reduced-motion test at three sizes and main mobile smoke at three sizes. This is not a physical Android device installation or screen-reader listening test.

## Reproduction

Serve `android/build/assets/www` after `python3 android/prepare-assets.py`, then run using installed Playwright Chromium:

    node qa/feel-pace.cjs
    node qa/feel-input.cjs

Set `QA_ORIGIN` to the actual server URL when needed. The opt-in `REPORT_ONLY=1` mode collects old-version evidence and is not an acceptance gate. Unit suite: 114 tests passed; native navigation 41, resource allowlist 135, package verifier 19 on this branch's baseline plus these changes.
