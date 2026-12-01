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
There is still one scheduler, one cached mono noise block, no decoder/network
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

Measured in Chromium 141.0.7390.37 / Playwright 1.56.1, 24 kHz stereo and both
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
