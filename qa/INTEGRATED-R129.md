# R129: second-stage integrated, complete-round release acceptance

Run against the actual prepared APK web assets using Playwright 1.56.1:

```sh
python3 android/prepare-assets.py
python3 -m http.server 8765 --bind 127.0.0.1 --directory android/build/assets/www &
server=$!
trap 'kill "$server"' EXIT
node qa/integrated-stage2-stress.cjs
node qa/browser-performance.cjs
```

The R79 gate is preserved, with second-stage-specific user journeys added. Both games start through ordinary UI with seeded randomness, fast-speed actual 650ms AI timers, and Chromium CDP 4× CPU emulation. No game-state mutation, virtual clock or injected shortcut to settlement. Native pause/resume delivery is controlled event simulation, not an Android device test.

- Both games exercise actual touch + Space undo and the new settings tab keyboard focus.
- Manual at 320×480: a valid hand submitted on the ordinary table and on the expanded picker, with a native pause event before each; disabled button physical tap and controlled stale callback both reject, the checkpoint remains unchanged, and actual touch play succeeds after double resume. Real history pause/detail back returns focus. Actual card size change, rotation, sort, lifecycle pause, return to lobby and reload preserve the same checkpoint, followed by continued gameplay.
- Autoplay at 844×390: after actual AI moves, the expanded picker is read-only, every card button is disabled, it truthfully reports the paused autoplay state and resumes after close.
- Both reach actual settlement; replay every action through the rules engine and compare resulting turn/hands/history/finished/trick/pass count/result. Account for all 108 physical cards with no duplicate. Check fixed 44px result controls remain hit-testable after detail scrolling; replay v2 exact result, remaining count, physical 44px controls, actual first played cards, keyboard End focus and result; no unplayed card IDs exposed, no live checkpoint changes while viewing. Returning to lobby/reload settles exactly once and the archive opens. No uncaught page errors.

Evidence on verified integrated rehearsal head 078fe6d2b4fe35d4635c4550c28307661fb11ff5: 104 manual moves (22 explicit human turns), 80 autoplay moves, all passed. Optional QA_STAGE2_STRESS_JSON writes a structured report. Timing includes protocol overhead and two paint frames; the longTasks field covers the last page visit. Browser CPU emulation is not physical-device timing; no hard latency threshold is claimed from shared host measurements. This is a substantive cross-lane acceptance gate, not an additional user-facing feature.
