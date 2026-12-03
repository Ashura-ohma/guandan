# Offline music and sound

`audio.js` is an ES module with no dependencies, downloads, recordings or remote
requests. Its original **竹影开桌** (Bamboo on Felt) loops through 16 bars at
96 BPM (40 seconds). Two plucked-string voices trade a pentatonic question and
answer. A softer reed takes the upper line in the bridge, with woodblock, sparse
brush and warm bass underneath. Musical note envelopes have a resonant middle
and a tail rather than using the same click shape for everything. The first
phrase returns after exactly sixteen bars without stopping active tails.
There is no borrowed melody or recording from 林海《欢沁》. The score and sound
design are original to this project and released under its MIT `LICENSE`.

Four short paper-and-wood contacts place the deal around the table. Selecting
a card is a dry click; actually playing it has paper, table contact, then a short
string release. A bomb uses a low drum plus a rising string gesture. Winning and
losing get distinct cadences. Bombs and results briefly lower **only** the music
using an independent mix fader, then restore it. Muting effects, pausing or
disposal cannot leave an old duck envelope running after the next deal.
There is still one scheduler, no imported audio assets or decoder/network
dependency in the APK and no sound unless the player opts in.

### R18: adaptive chamber arrangement and table feedback

The score retains its original motif, but now has four independently mixed
voices: lead (plucked strings or reed), low bass, wood/paper pulse, and
harmonic bed/answering strings. Added harmony and offbeat answering figures
fill the space without competing for the card cues. A 550 ms gain time constant
crossfades layers without restarting the forty-second phrase:

| Table scene | Trigger (all information publicly visible in the game) | Lead / low / pulse / harmony |
|---|---|---|
| Opening | New deal, tribute exchange, or first 8 moves | 0.88 / 0.73 / 0.38 / 0.65 |
| Table | Established play | 1.00 / 1.00 / 0.88 / 0.72 |
| Endgame | Any active seat has 1–5 cards or somebody has finished | 0.92 / 1.08 / 1.26 / 1.08 |
| Settled | The round has a result | 0.76 / 0.55 / 0.10 / 0.86 |

The scene is not saved separately; it is recomputed after resume from current
visible counts, public turn number or result. The score uses no private rank or
AI information. Leaving the table still pauses all audio, as does backgrounding.
An optional first-deal cue waits for asynchronous gesture unlock, but never holds
the game itself or plays more than 450 ms after the gesture; stale state changes
invalidate it.

| Cue | Feel / trigger | Approx. extent | Priority |
|---|---|---:|---:|
| select | quick wooden snap; card selected | 70 ms | 2 |
| deal | four distinct paper taps; new round | 470 ms | 3 |
| play | felt impact weighted by 1–10 played cards | 200 ms | 3 |
| pass | restrained descending tone; a seat passes | 120 ms | 2 |
| pairExchange | short strings and paper; completed tribute choice | 320 ms | 3 |
| lead | upward motif; partner receives next lead | 300 ms | 4 |
| hint | two notes; explicit tip/coaching request | 300 ms | 3 |
| bomb | low drum + flourished strings | 500 ms | 5 |
| win/lose | differentiated settled-round signatures | 1.06 / 0.8 s | 6 |
| error | two short tones; rejected selection | 270 ms | 4 |

Three deterministic pitch variations reduce tap monotony. On stereo devices,
public left/right seat events are gently panned (±0.24), and the centre/mono
fallback retains every cue. The mix and cue scheduling remain independent of
the engine: all gameplay states are still available visually, and effects do
not block controls. The maximum is 96 live sources, with low-priority music
and taps yielded before active result cues when overloaded.

The direction and QA structure draw on [Game Studios audio workflow](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/skills/team-audio/SKILL.md),
its [audio direction](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/agents/audio-director.md)
and [sound design](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/.claude/agents/sound-designer.md):
scene-specific instruments, distinct cue priorities, mix automation, and
visual equivalents. Tests follow [Superpowers verification before completion](https://github.com/obra/superpowers/tree/main/skills/verification-before-completion).
No external source code, copyrighted recordings or assets are included.

### R28: silk and bamboo timbre + softer table contacts

R18 improved the arrangement, but its lead voices were still basic triangle
and sine approximations, and repeated paper friction always started from the
same high-passed noise. R28 preserves the composition, timing, four music
scenes, priorities and controls while addressing those specific issues:

- **Silk string:** model each note with six harmonic modes, individually
  damped over time, an intentionally slight upper-string stiffness, moderated
  attack, quiet bridge resonance, and two short built-in room reflections.
- **Bamboo voice:** use a slower onset, partial-specific damping, a gentle
  pitch scoop, late 5.3 Hz vibrato, and a restrained band-filtered breath.
  These are original synthesized approximations, not recorded instruments.
- **Paper grains:** filter friction around a paper-like mid/high range instead
  of emphasizing harsh upper frequencies. Vary the source offsets for cards,
  the four deal contacts and exchange cues; retain count-dependent impact and
  existing left/right seat information.
- **Mobile cost:** cache at most 24 notes, 24 kHz mono × 0.96 seconds ×
  float32 ≈ 2.11 MiB cached PCM (active voices can temporarily retain evicted
  buffers). The noise also uses one reusable buffer; no endless convolver or
  feedback tail. If sample allocation is unavailable, use the original
  oscillator sound. All nodes stop/disconnect on pause; the bank is released
  on destruction. All audio remains opt-in and offline.
- **Android:** volume buttons inside the activity address the media stream,
  never change ringtone or force any particular hardware volume. This is
  separate from per-category in-game volume; audio focus is not requested
  and the original restrictive WebView navigation policy remains unchanged.

The sound's purpose stays tactile and warm, not loud or competitive with card
feedback. All critical events have the same on-screen descriptions and motions,
so the game is fully playable with sound disabled.

Reproducible verification: `qa/acoustic-audio.cjs` reads the exact packaged
module through a real Chromium `OfflineAudioContext` and verifies finite PCM,
time-varying harmonic decay, slow-attack bamboo notes, distinct paper offsets,
default-volume headroom, pause-to-zero and cache disposal. It fails on the
R20 baseline with no modeled note bank and no distinct noise offsets. New
model measures:

| Actual Chromium signal check | Result |
|---|---|
| 22 s default mix (music 28%, effects 55%) | peak 0.072924; RMS −39.70 dBFS; pause tail exactly zero |
| Model bank in this render | 20 allocated; 20 cached; all finite; zero after destroy |
| Early-to-late 2nd / 3rd / 5th harmonic power ratios (relative to fundamental) | 0.215 → 0.061 / 0.119 → 0.011 / 0.00721 → 0.000004 |
| Bamboo slow attacks; distinct grain offsets | 6 notes; 8 offsets |
| 41 s adaptive mix at full user controls | peak 0.251813; −12.0 dBTP / −26.7 LUFS |
| 11 simultaneous cues at full controls | peak 0.440444; no clipping |
| Single left/right card max adjacent sample change | 0.122389 (R18) → 0.042456 (R28), with ±3.355 dB stereo placement preserved |

The actual game controls and nine R18 PCM cases also pass again after the
instrument upgrade, including first opted-in deal, Android pause/resume, and
returning to a silent lobby. Run both browser checks after preparing assets:

```sh
node qa/audio-browser.cjs
node qa/acoustic-audio.cjs
```

Method references reviewed from local pinned sources: Game Studios
[team-audio](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/abc0de79d6ceb0b5d7aa693945849b3937afbe6a/.claude/skills/team-audio/SKILL.md),
[audio-director](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/abc0de79d6ceb0b5d7aa693945849b3937afbe6a/.claude/agents/audio-director.md),
[sound designer](https://github.com/Donchitos/Claude-Code-Game-Studios/blob/abc0de79d6ceb0b5d7aa693945849b3937afbe6a/.claude/agents/sound-designer.md),
and [Superpowers verification](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/verification-before-completion).
The audio event and mixing specifications informed the pass; no upstream code
or recordings were copied.

These are original signal-generation and browser integration improvements;
objective audio measurements do not prove subjective instrument realism or
human listening preference. Hardware volume key behavior, speaker loudness,
headset unplugging, Bluetooth, calls, other apps' focus, and actual Android
WebView performance remain unverified on a physical device.

### R63–70: listening polish and mobile playback control

Each release below fixes a distinct interaction or introduces an independently
testable listening feature. The original score and privacy rules stay intact.

| Round | Change | Acceptance |
|---|---|---|
| 63 | Explicit one-second music/effects audition in settings; even in a silent lobby. Uses current volume, never changes saved switches, stops on exit/interrupt. | Unit and real Chromium settings taps; one context, no autoplay or persistence of opt-in. |
| 64 | Resume waits for an outstanding native suspend; replacing a sample cancels stale voices and completion callbacks. | Deferred-transition race tests, actual replacement/close browser test. |
| 65 | Ordinary sequences receive a short second string note. Bomb, straight flush and joker bomb each have a distinct original score with separate impact/decay. | Actual PCM and cue schedule fingerprints; no rule or private-data dependency. |
| 66 | Music-only settings still hear a short victory or graceful loss cadence over a ducked bed. Result view reopening does not replay it. | Music-only PCM, independent effect-only path, one-per-round UI regression. |
| 67 | Selecting vs deselecting, a sweep of many cards, and incoming player turn have distinct bounded feedback. Late unlock callbacks cannot replay onto a new action. | PCM and guarded event tests, no input timing dependency. |
| 68 | Audio deadline-based wakeups replace fixed 40ms polling; stable volume/active/gesture state does not churn the mixer; zero volume does not open hardware. | Real 40-second render: 256 scheduler wakes, all 16 bars nonempty. Previous fixed 40ms schedule implies 1,000 wakes/40s. |
| 69 | System route-change hint requests a persistent transient sound pause; ordinary card gestures, orientation and foreground return cannot undo it. Explicit restore preserves the player's previous settings. | Chromium actual table touch + simulated native event; JVM/source wrapper assertions. |
| 70 | Optional quiet-table profile suppresses routine computer play/pass only, retaining own actions and critical cues. Browser local-file requests coalesce and surface playback failure, avoiding duplicate player starts or a needless synth context. | Node media-race tests; PCM silence for suppressed AI and positive own/turn sound; persisted UI profile. |

**Audition and focus.** The explicit preview bus lasts no more than 1.05s,
uses the corresponding volume without implicitly enabling a category,
and interrupts/resumes the ordinary table bed rather than starting another
infinite scheduler. Returning to the lobby or background remains silent apart
from an explicit sample in the visible settings dialog. A preview can be
replaced; closing its dialog or losing output/visibility cancels queued voices.
The audio module does not inspect the AI's cards and always uses public events.

**System route change.** Android's
[output-route documentation](https://developer.android.com/media/platform/output)
recommends avoiding unexpected speaker playback when headphones disconnect.
The Activity registers only the system
[`ACTION_AUDIO_BECOMING_NOISY`](https://developer.android.com/reference/android/media/AudioManager#ACTION_AUDIO_BECOMING_NOISY)
hint, queues one fixed JS event while backgrounded, and unregisters on
destruction. On API 33+ the receiver is not exported. No input, URL, shell,
file, media access, permission, generic bridge or Android focus request is
added. The ordinary visual game remains playable when audio is paused. Actual
headset/Bluetooth broadcast delivery and device-level timing are **not
verified** by a simulated browser event or a static JVM source check.

**New reproducible Chromium acceptance:** after `android/prepare-assets.py`,
serve the output and run `node qa/audio-premium.cjs`. The test loads the actual
game, verifies real controls and AudioContext transitions, then renders 12
cases with the native `OfflineAudioContext` and production synthesis.

| PCM case | Observed result at full user controls |
|---|---|
| Bomb / straight flush / joker bomb | Peak 0.2024 / 0.1457 / 0.2124; energy 24.744 / 12.565 / 41.695; distinct decay tails |
| Select / deselect | Derivative-power/energy 0.1026 / 0.0556; softer downward feedback |
| 8-card swipe / incoming turn | Peak 0.0877 / 0.0432; bounded sweep and separate turn motif |
| Music-only win | Cue accepted; independent bed/cadence changes the 3s render; result idempotence tested separately |
| Deadline-driven 40s score | 256 wakes, every bar non-empty, min bar mean-square 0.000954; peak 0.2606 |
| Quiet AI actions / own actions + turn | Exactly zero PCM / peak 0.1157 |
 
The previous nine-case Chromium PCM and acoustic QA also run after these
changes. `qa/audio-local.cjs` tests the separate browser-only route against
the ordinary source server (`QA_LOCAL_ORIGIN`, default 8766): invalid WAV
reports the decode failure, a generated original PCM WAV really plays after
replacement, and neither requires a synth AudioContext. This test is not
applicable to Android's stricter media CSP. Numeric rendering is not a human preference or a device battery
measurement, and simulated route-loss is not a physical headset test.
Original compositions only; no unauthorized audio is bundled.

### R113–120: sound and animation ownership, interruption recovery

These eight maintenance passes each began with a separate real Chromium
reproduction on the stage-1-integrated provisional snapshot
`aa8710a8c33a1f84cce499e4811b8861430685a7`. The UI clicks, native
`AudioContext`, scheduled source nodes, and Web Animations were real;
the synthetic Android lifecycle event and controlled delayed resume simulate
the signal/race, not physical-device headphone or focus behavior.

| Round | Specific defect and implementation | Actual red → green observation |
|---|---|---|
| 113 | A human legal play after an externally suspended context committed the rule action but lost audio while resume was pending. Human play/pass/tribute now own a bounded deferred cue; AI still never waits for hardware. | move #0→1 on both builds; 18→18 scheduled sources before, 18→23 afterward. |
| 114 | Deal animations already in flight persisted during Android pause. Track and cancel only game-owned WAAPI objects on pause/lobby/new round, release on natural completion. | two real 210/250 ms hand-row animations running → both idle with null current time. |
| 115 | Immediately starting the next hand left the prior result tail scheduled. Round boundary stops prior gameplay/stinger/preview voices and resets effect cooldown/duck, while preserving the ambient music clock. | four still-future settlement voices, then four shortened at boundary and zero still-future voices. |
| 116 | Toggling music at intentional volume 0 claimed the device could not play sound. Explicit zero-volume and restored-output messages now distinguish silent choice from failure. | false device warning → music on, volume 0; zero contexts in both cases. |
| 117 | Once the browser permanently closed a context, every later unlock returned false. Later explicit permissible gesture can retire the obsolete graph and allocate a fresh one. Old graph event/promise generation cannot touch the new mixer. | actual Context close, first=true/second=false/count=1 → first=true/second=true/count=2; old graph listener and voice cleanup, stale async state also unit-tested. |
| 118 | Changing OS reduced-motion preference while a deal was already animated left WAAPI active. Listen for live preference change (legacy listener fallback), cancel owned animation immediately; keep fresh preference check for new animations. | active, slowed real WAAPI fixture remains running → idle within the change event's few-frame delivery. |
| 119 | Changing an unrelated coach setting in a silent lobby allocated audio hardware if a previous game had enabled music. Non-audio settings no longer unlock; actual table entry, explicit table audio controls and audition still work. | context 0→1 with 0 sources → context remains 0; subsequent actual table entry produces audible source nodes. |
| 120 | A delayed selection sound could play after the player had entered settings. Screen ownership epoch invalidates uncommitted selection cues on modal/navigation/takeover; committed rule-action cues have a distinct lifecycle owner so valid feedback may still arrive under immediate coach feedback. | with 280 ms actual Context resume delay and settings already open, 14→16 sources → 14→14 sources. |

The consolidated real acceptance is `qa/audio-ownership.cjs`: pass the
normal Android-packaged localhost origin with `QA_ORIGIN`; optionally filter
one case with `QA_CASE`. As a regression test it rejects any remaining
defect. `QA_REPORT_ONLY=1` is for explicit baseline diagnosis only; CI must
not use it. The same eight measured cases were red on the earlier source, then
green after the independent passes. The older quiet-table/preview,
acoustic-bank, original PCM and local playback tests continue to exercise
their own cases.

Saved category switches, zero volume, muted route latch, offline CSP and
original music remain intact. No animation/AudioContext/promise owns any
rule transition, selection geometry or AI timing. These are browser signal,
input and lifecycle checks, not a claim about device battery, Bluetooth,
physical headphone behavior or Android native AudioManager focus.

## Integration

```js
import { createGameAudio, AUDIO_DEFAULTS } from './audio.js';

// The UI owns saved preferences. Never treat an absent preference as opt-in.
const audio = createGameAudio(savedAudioSettings || AUDIO_DEFAULTS);

// Call only from an explicit user audio control, or a later user gesture after
// the player previously chose to enable sound. There is no startup autoplay.
async function enableMusicFromClick() {
  audio.configure({ musicEnabled: true });
  const available = await audio.unlock();
  // Persist audio.settings and update controls. If !available, leave play usable.
}

audio.configure({ musicVolume: 0.34, effectsVolume: 0.6 });
audio.setActive(false); // Stop audio when the game/UI chooses to pause.
audio.setActive(true);  // Resume only audio that has already been unlocked.
audio.setScene('endgame'); // No restart; fades mix layers.
audio.playEffect('play', {seat: 1, count: 5});
await audio.destroy();  // Call when permanently disposing of this controller.
```

Settings are `musicEnabled`, `effectsEnabled` (both default `false`), and separate
`musicVolume`, `effectsVolume` values from 0 to 1. Values are clamped; invalid
values are ignored. `.settings` and `configure(patch)` return copies. The module
never accesses local storage, changes game state, or shows a UI.

`unlock()` returns `Promise<boolean>`. It calls Web Audio directly in the user
gesture's call stack. Repeated or concurrent unlocks reuse the one context. Await
it before a cue that should play on the same first gesture. `playEffect(name)`
returns `false` when muted, paused, blocked, unsupported, unknown, or duplicated
within its short cooldown. Cues are `select`, `deal`, `play`, `pass`, `bomb`,
`win`, `lose`, `error`, `pairExchange`, `lead`, and `hint`.

`getState()` reports `supported`, `unlocked`, `active`, `effectiveActive`,
`running`, `musicPlaying`, `scene`, `destroyed`, and the latest `error` string or null.
Unlock failures can be retried on a later gesture. Missing Web Audio is a safe
silent mode; the UI should never depend on audio succeeding.

The controller independently observes document visibility, `pagehide/pageshow`,
and the window's `guandan-pause/guandan-resume` Android events. These gates compose
with `setActive`, so a visibility or Android resume cannot undo a UI pause.
Paused sources, including already scheduled future notes, are stopped and
disconnected. A single short lookahead timer schedules against AudioContext time;
background throttling never replays missed music. Natural sound endings release
their nodes; repeated lifecycle events cannot create extra schedulers. Destroy
also unregisters all listeners and closes the context.

## Tests

`node --test tests/audio.test.js` exercises gesture gating, every cue, independent
volumes, muting, visibility and Android lifecycle composition, stale callbacks,
async pause/resume races, unavailable audio, disposal, and bounded playback with
Web Audio stubs. It also checks the contrasting bridge and exact 40-second loop,
seat-by-seat riffle timings and the independent cue/duck/release path. Additional tests cover all four
scene mixes, public-side positioning and weighted card cues, protected result
voices under saturation, and live UI scene derivation.
`npm test` includes these alongside the game tests. Auditory
quality and device-specific Web Audio policies still benefit from a real-device
listening pass.

## Optional signal QA

`tests/render-audio.cjs` renders the actual game's oscillator, envelope, filter
and gain automation with a Node Web Audio implementation. The only test-only
clock bridge supplies time, lifecycle and the polling timer. It samples a full
loop and repeat boundary, eight individual cues, a mixed table, full-overlap
headroom and a gated pause. It asserts a finite, non-clipped signal, non-empty
bars and a silent tail after backgrounding. No WAVs or QA dependencies ship.

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --ignore-scripts --no-save --no-audit --no-fund web-audio-engine@0.13.4
NODE_PATH="$deps/node_modules" node tests/render-audio.cjs /tmp/table-audition.wav
```

The release-oriented check `qa/audio-browser.cjs` uses the actual Chromium
Web Audio implementation and the packaged, CSP-constrained game entry point.
It clicks the real game controls and verifies default mute, explicit opt-in,
hint, Android lifecycle, retained preferences, first-deal async unlock and
lobby silence. Its signal checks run the production scheduler with an
`OfflineAudioContext`, advancing in 40 ms slices. It renders nine stereo
cases including a 41-second montage of every scene, a dense effect mix,
individual seat cues and pause. To run locally with Playwright installed:

```sh
python3 android/prepare-assets.py
python3 -m http.server 8765 --bind 127.0.0.1 --directory android/build/assets/www &
QA_AUDIO_WAV=/tmp/r18-adaptive.wav node qa/audio-browser.cjs
```

R18 baseline measurement (before the R28 timbre changes) in Chromium 141.0.7390.37 / Playwright 1.56.1, 24 kHz stereo and both
controls at 100%, the adaptive montage reached sample peak 0.266565
(FFmpeg true peak −11.4 dBTP, −26.5 LUFS integrated) and all eleven simultaneous
cues peaked at 0.454785. Endgame is +1.636 dB RMS relative to opening and +2.716 dB
relative to settled; left/right cue placement measures ±3.355 dB channel
balance; seven-card impact is +4.06 dB relative to a one-card effect on the
same time window. Pause tail is sample-exact zero after 180 ms. These are
digital mix checks, not a human listening review, native WebView test or
guarantee about speaker loudness. The audition WAV is QA-only, not an APK asset.

## 用户自选音乐
浏览器端允许用户主动选择合法持有的本地音频，临时 Blob URL，不上传、不持久保存，切换曲目或恢复原创时撤销 URL。Android WebView 不启用此功能。没有在发行源码内打包《欢沁》或其他第三方录音。
