# R79: cross-module complete-round acceptance gate

Run the actual APK web resources, not a simulated UI or a game-state fixture.

```sh
python3 android/prepare-assets.py
python3 -m http.server 8765 --bind 127.0.0.1 --directory android/build/assets/www &
server=$!
trap 'kill "$server"' EXIT
node qa/integrated-round-stress.cjs
node qa/browser-performance.cjs
```

The stress gate uses Playwright 1.56.1 Chromium 141 with CDP CPU throttling rate 4. Both sessions use normal application startup, seeded deck randomness and actual 650ms fast-speed AI timers; no fake clock or direct game mutation. The CPU throttle is an emulation, not a device model or an Android device test.

- 320×480: explicit touch/Space undo in picker, one manual hint/play or pass per actual human turn, history modal freezes AI, two orientation sizes, card-size/sort changes, controlled native pause/resume bridge, lobby and page reload.
- 844×390: touch/Space undo, full autoplay, intermittent history pause/resume.
- Both: actual game completion, exact replay of every recorded action through legality-checking engine, 108 physical cards accounted for without duplicates, public replay archive excludes unplayed card IDs, keyboard End seeks to final state without changing checkpoint, settlement remains exactly once after returning to lobby and reloading, saved replay opens again, no uncaught page errors.

On the independent integrated snapshot the manual seed completed 104 moves (22 explicit human turns), the autoplay seed completed 80. All invariants passed. Failure screenshots are emitted to qa/screenshots. Optional QA_STRESS_JSON writes the structured result. Timing is diagnostic, includes automation overhead and two animation frames; longTasks is only the final page visit, while browser-performance separately records its own cold and resume samples.

This is an additional release gate and not a new user-visible feature. No latency threshold is claimed from shared-host CI timings. Android bridge delivery and device-specific responsiveness still need Android-side acceptance.
