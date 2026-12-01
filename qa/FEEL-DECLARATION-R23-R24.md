# R23: legible physical stacks and live rotation / R24: explicit wildcard declaration

Baseline: d2db6f9ef7d5b66c83107e63b578972807c2f904. Continued workflow from the pinned Superpowers TDD, systematic-debugging, verification-before-completion rules documented in qa/FEEL-RESPONSIVENESS.md; Open Game Skills browser-input applied to focus/rotation. All feature code original. Real Chromium 141, Android-prepared offline assets; physical Android installation and screen-reader listening not tested.

## R23 evidence

The ordinary button vertically centers the rank/suit. In grouped order later cards overlap the top strip; CSS rank size alone could not fix it. A separate defect replaced focused buttons whenever orientation changed, leaving focus on BODY.

Actual DOM geometry and hit-testing over a seeded 27-card hand at 390×844, 320×480, 667×375, 568×320, each with normal and large typography:

- 104 of 104 covered ordinary stacks' rank/suit labels overlapped a subsequent card in the baseline; their label center hit another card in every case. Largest overlap 26.9 CSS px.
- 0/104 overlap or incorrect hit in the revision, both before and after actual touch selection (selection did not shift the vertical strip). The top strip uses a complete rank/suit label, preserving the original physical button and selected checkmark. Group scrolling uses measured actual layout, not linear-hand size.
- Live rotation retained visible focused physical card 0/8 before → 8/8 after. Selection and exact persisted game unaffected.

Reproduce: node qa/feel-grouped.cjs (QA_ORIGIN points to prepared Android resources; REPORT_ONLY=1 captures historical baseline).

## R24 evidence

The engine already supported explicit declarations for the same physical selection; the old UI silently forced its default result. For a full seeded deck with both level-2 hearts, all three real phone viewport tests observed no selector and played pair rank 2. The default ranking remains intact, but the UI now offers all legal alternatives only when ambiguous, including wildcard substitutions, without changing the engine. Follow-up options are filtered against the actual trick; stale or invented declarations are not accepted as the current effective selection.

Real Chromium touch/keyboard tests in 390×844, 844×390 (reduced motion), 320×480:
- 13 legal non-joker pair ranks when freely leading; choose rank 7 in expanded picker and cancel/reopen/undo without removing the selected cards.
- Actual keyboard Space activates a declaration, not a move; save remains byte-equivalent until explicitly tapping play. History records the real pair of 7 with the exact two physical wildcard IDs.
- When following a real opponent pair of 8 from the full engine-generated state, 7 and 8 are absent, 9 can be explicitly chosen and actually played.
- The public rendered table now states the real substituted rank (the first implementation still had a generic pair label, red test reproduced and fixed). Review chronology uses the same public semantic label.
- Single selections do not add extra visible controls. No new permission/network use. In-progress declaration is ephemeral like in-progress selection; dismissing or pausing does not submit a play, and no stale in-progress selection is replayed after process restart.

Reproduce: node qa/feel-declaration.cjs. Unit suite 135 tests passed in this stage, prior real-input, rotation/lifecycle, touch/bomb and mobile-smoke suites passed at their three configured sizes; Android navigation 41, resource allowlist 198, package verifier 19 also green.
