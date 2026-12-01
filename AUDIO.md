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
audio.playEffect('play');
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
`win`, `lose`, and `error`.

`getState()` reports `supported`, `unlocked`, `active`, `effectiveActive`,
`running`, `musicPlaying`, `destroyed`, and the latest `error` string or null.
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
seat-by-seat riffle timings and the independent cue/duck/release path.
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

Measured with 24 kHz mono, both live volume controls at their maximum: the
41-second table render peaked at 0.2963 sample amplitude (FFmpeg true peak
−9.6 dBTP; integrated −28.7 LUFS). The 16-bar score alone measured −28.4 dBFS
RMS. These are digital mix checks, not a listening review, native device test
or a guarantee about speaker loudness.

## 用户自选音乐
浏览器端允许用户主动选择合法持有的本地音频，临时 Blob URL，不上传、不持久保存，切换曲目或恢复原创时撤销 URL。Android WebView 不启用此功能。没有在发行源码内打包《欢沁》或其他第三方录音。
