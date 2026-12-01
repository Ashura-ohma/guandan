/**
 * Original offline score and sound design for Neon Guandan. MIT licensed under
 * this project's LICENSE. The melody, arrangement and synthesized effects were
 * composed for this game; no recordings, imported samples, fonts or network assets.
 *
 * createGameAudio(settings?, environment?) creates no AudioContext until unlock.
 * Call await unlock() from a user gesture AFTER the user opts into audio.
 * configure({ musicEnabled, effectsEnabled, musicVolume, effectsVolume }) accepts
 * volumes in [0, 1]. The caller owns persistence; this module never uses storage.
 * setActive(false) pauses all audio; true resumes previously unlocked audio.
 * setScene('opening'|'table'|'endgame'|'settled') morphs four score layers.
 * playEffect(name, { seat, count }) may spatialize public table actions,
 * but never reveals private card data or changes the rules.
 * Visibility, page lifecycle and guandan-pause/resume events are also observed.
 * playEffect('select'|'deal'|'play'|'pass'|'bomb'|'win'|'lose'|'error'|
 *            'pairExchange'|'lead'|'hint'|'yourTurn'|'straightFlush'|'jokerBomb') returns
 * whether a sound was scheduled. Unknown names and unavailable audio are no-ops.
 * preview('music'|'effects') is a bounded, explicit audition without saved opt-in.
 * finishRound(won) also works for music-only settings; restoreOutput() is the
 * explicit user action after an output route is disconnected.
 * settings/getState() return snapshots; destroy() releases listeners and audio.
 * environment is optional dependency injection for tests, not required in a UI.
 */

export const AUDIO_DEFAULTS = Object.freeze({
  musicEnabled: false,
  effectsEnabled: false,
  quietTable: false,
  musicVolume: 0.34,
  effectsVolume: 0.6,
});

// Original "竹影开桌" (Bamboo on Felt): 16 bars, 4/4, D-gong pentatonic.
// Rows are [sixteenth offset, MIDI pitch, length in sixteenths]. The rests,
// four-bar question/answer and brief high-register bridge are part of the score.
const TEMPO = 96;
const STEP_SECONDS = 60 / TEMPO / 4;
const LOOKAHEAD_SECONDS = 0.18;
const MIN_PUMP_MS=16, MAX_PUMP_MS=156;
const MAX_VOICES = 96;
const MIDI = note => 440 * 2 ** ((note - 69) / 12);
const PHRASES = [
  [[0,69,2],[3,74,2],[6,76,1],[9,78,3],[14,76,1]],
  [[1,74,3],[7,69,2],[10,71,1],[12,66,2]],
  [[0,69,1],[2,71,1],[5,74,3],[11,78,1],[13,81,2]],
  [[2,78,2],[6,76,3],[12,74,3]],
  [[0,66,2],[3,69,2],[7,71,3],[12,69,1],[14,66,1]],
  [[2,64,3],[8,66,1],[10,69,2],[14,71,1]],
  [[0,74,3],[6,71,1],[9,69,2],[12,64,2]],
  [[2,66,2],[7,64,2],[10,62,4]],
  [[1,78,2],[5,81,2],[8,83,3],[14,81,1]],
  [[0,78,3],[6,76,2],[10,74,3]],
  [[1,76,2],[4,78,2],[8,81,1],[11,83,2],[14,86,1]],
  [[2,81,3],[8,78,2],[12,76,3]],
  [[0,69,2],[3,74,2],[6,76,1],[10,78,2],[13,76,1]],
  [[1,74,2],[5,71,3],[11,69,2]],
  [[0,66,2],[4,69,1],[7,71,1],[10,69,2],[13,64,1]],
  [[0,66,2],[4,64,2],[8,62,5]],
];
const ROOTS = [38,45,47,38,42,40,45,38,47,45,40,45,38,47,45,38];
const FIGURES = [
  [54,57,64],[52,57,62],[54,59,64],[54,57,62],
  [54,57,64],[52,59,64],[52,57,64],[50,57,62],
  [54,59,66],[52,57,64],[52,59,66],[52,57,64],
  [54,57,64],[54,59,64],[52,57,62],[50,57,62],
];

// [lead, low, pulse, harmony]. The melodic grid continues across scenes; gain
// morphs carry existing note tails into the new orchestration without a restart.
const SCENE_MIX = Object.freeze({
  opening: [0.88, 0.73, 0.38, 0.65],
  table:   [1.00, 1.00, 0.88, 0.72],
  endgame: [0.92, 1.08, 1.26, 1.08],
  settled: [0.76, 0.55, 0.10, 0.86],
});
const LAYERS = ['lead','low','pulse','harmony'];
const SEAT_PAN = [0,-0.24,0,0.24];
const CUE_PRIORITY = {select:2,pass:2,play:3,deal:3,pairExchange:3,hint:3,yourTurn:4,lead:4,error:4,bomb:5,straightFlush:5,jokerBomb:6,win:6,lose:6};
// A tiny original acoustic-model sample bank. The tones are synthesized, not
// recorded. Fixed sample rate makes the upper bound independent of device rate:
// 24 notes × .96 s × 24 kHz × float32 = 2.11 MiB of PCM cache.
const TONE_RATE = 24000;
const TONE_LENGTH = .96;
const TONE_CACHE_LIMIT = 24;
const TIMBRES = {
  silk: { partials:[[1,1,.76],[2,.51,.28],[3,.36,.18],[4,.26,.095],[5,.17,.068],[7,.085,.040]], attack:.0032, vibrato:0 },
  bamboo: {partials:[[1,1,4],[2,.23,1.4],[3,.38,1.6],[4,.10,.88],[5,.15,.95],[6,.035,.41]], attack:.029, vibrato:.0032 },
};
function synthesizeTone(context, note, timbre) {
  const profile=TIMBRES[timbre], hz=MIDI(note), size=Math.round(TONE_RATE*TONE_LENGTH);
  const buf=context.createBuffer(1,size,TONE_RATE), data=buf.getChannelData(0);
  // Exponentially decaying partials (higher ones disappear first). Slight
  // vibrato/scoop for bamboo; a picked-string's stiffer upper partials flex.
  const partials=profile.partials.filter(([h])=>h*hz<TONE_RATE*.43).map(([h,a,decay])=>({
    h,a,decay:Math.exp(-1/(TONE_RATE*decay)),phase:h%3*.37,
    scale:timbre==='silk'?1+.00026*h*h:1
  }));
  let phase=0,peak=0;
  const d1=Math.round(.0127*TONE_RATE),d2=Math.round(.0251*TONE_RATE);
  for(let i=0;i<size;i++){
    const t=i/TONE_RATE;
    const modulation=profile.vibrato?profile.vibrato*Math.min(1,Math.max(0,(t-.08)/.12))*Math.sin(2*Math.PI*5.3*t):0;
    const scoop=timbre==='bamboo' ? -.008*Math.max(0,1-t/.055) : 0;
    phase+=2*Math.PI*hz/TONE_RATE*(1+modulation+scoop);
    let value=0;
    for(const v of partials){ value+=v.a*Math.sin(phase*v.h*v.scale+v.phase); v.a*=v.decay; }
    const fade=Math.min(1,t/profile.attack)*Math.min(1,(size-i)/(TONE_RATE*.028));
    const direct=value*fade;
    // A small, bounded wooden-room reflection: baked into the transient,
    // not an always-running convolver or tail. No source survives pause.
    const reflected=(i>=d1?data[i-d1]*.09:0)+(i>=d2?data[i-d2]*.035:0);
    data[i]=direct+reflected;peak=Math.max(peak,Math.abs(data[i]));
  }
  if(peak>0)for(let i=0;i<size;i++)data[i]*=.94/peak;
  return buf;
}


function cleanSettings(previous, patch = {}) {
  const next = { ...previous };
  if (!patch || typeof patch !== 'object') return next;
  for (const key of ['musicEnabled', 'effectsEnabled','quietTable']) {
    if (typeof patch[key] === 'boolean') next[key] = patch[key];
  }
  for (const key of ['musicVolume', 'effectsVolume']) {
    if (typeof patch[key] === 'number' && Number.isFinite(patch[key])) {
      next[key] = Math.max(0, Math.min(1, patch[key]));
    }
  }
  return next;
}

export function createGameAudio(initialSettings = {}, environment = {}) {
  const injected = (key, fallback) => Object.prototype.hasOwnProperty.call(environment, key)
    ? environment[key] : fallback;
  const Context = injected('AudioContext', globalThis.AudioContext || globalThis.webkitAudioContext);
  const document = injected('document', globalThis.document);
  const window = injected('window', globalThis.window);
  const later = injected('setTimeout', globalThis.setTimeout.bind(globalThis));
  const cancel = injected('clearTimeout', globalThis.clearTimeout.bind(globalThis));
  let settings = cleanSettings(AUDIO_DEFAULTS, initialSettings);
  let context = null, musicBus = null, effectsBus = null, musicFader = null, noiseBuffer = null, previewBus = null, cadenceBus = null;
  let previewMode = null, previewTimer = null, previewEpoch = 0, previewEnd = null;
  let scene = 'table', musicLayer = 'lead', effectRoute = null, effectPriority = 2;
  const layerBuses = new Map(), seatBuses = new Map();
  const variations = new Map(), toneCache = new Map();
  let unlocked = false, destroyed = false, active = true, pageVisible = true, platformActive = true, outputAvailable = true;
  let visible = !document?.hidden;
  let timer = null, generation = 0, step = 0, nextTime = 0, musicPlaying = false;
  let unlockPromise = null, transition = null, resumeBlocked = false, lastError = null;
  let closePromise = null, contextEpoch=0, removeContextListener=null;
  const voices = new Set(), listeners = [], effectTimes = new Map();
  const musicAudible = () => settings.musicEnabled && settings.musicVolume > 0;
  const effectsAudible = () => settings.effectsEnabled && settings.effectsVolume > 0;
  const lifecycleActive = () => visible && pageVisible && platformActive && outputAvailable && !destroyed;
  const effectiveActive = () => active && lifecycleActive();
  const tableAudio = () => unlocked && effectiveActive() && !previewMode && (musicAudible() || effectsAudible());
  const wantsAudio = () => tableAudio() || (unlocked && lifecycleActive() && !!previewMode);
  const canPlay = () => tableAudio() && context?.state === 'running';

  function error(reason) {
    lastError = reason?.message || String(reason || 'Audio unavailable');
  }

  function listen(target, event, callback) {
    if (!target?.addEventListener) return;
    target.addEventListener(event, callback);
    const remove=()=>target.removeEventListener?.(event,callback);
    listeners.push(remove);return remove;
  }

  function cleanVoice(voice, stop = false) {
    if (!voices.delete(voice)) return;
    voice.source.onended = null;
    if (stop) {
      try { voice.source.stop(); } catch { /* It may have naturally ended already. */ }
    }
    for (const node of voice.nodes) {
      try { node.disconnect(); } catch { /* A failed context may be disconnected. */ }
    }
  }

  function stopVoices(kind) {
    for (const voice of [...voices]) if (!kind || voice.kind === kind) cleanVoice(voice, true);
  }

  function stopMusic() {
    resetDuck();
    generation++;
    if (timer !== null) cancel(timer);
    timer = null;
    musicPlaying = false;
    stopVoices('music');
  }

  function setGain(node, value) {
    if (!node || !context) return;
    const now = context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setTargetAtTime(value, now, 0.025);
  }

  function updateGains() {
    setGain(musicBus, musicAudible() ? settings.musicVolume * 0.58 : 0);
    setGain(effectsBus, effectsAudible() ? settings.effectsVolume * 0.66 : 0);
    setGain(cadenceBus,musicAudible()?settings.musicVolume*.58:0);
    setGain(previewBus, previewMode==='music' ? settings.musicVolume*.58 : previewMode==='effects' ? settings.effectsVolume*.66 : 0);
  }

  function setScene(name) {
    if (destroyed || !Object.prototype.hasOwnProperty.call(SCENE_MIX,name)) return false;
    if (name === scene) return true;
    scene = name;
    morphScene();
    return true;
  }

  function morphScene(immediate = false) {
    if (!context) return;
    const now = context.currentTime;
    LAYERS.forEach((name, i) => {
      const gain = layerBuses.get(name)?.gain;
      if (!gain) return;
      if (!immediate && musicPlaying && typeof gain.cancelAndHoldAtTime==='function') gain.cancelAndHoldAtTime(now);
      else gain.cancelScheduledValues(now);
      if (immediate || !musicPlaying) gain.setValueAtTime(SCENE_MIX[scene][i], now);
      else gain.setTargetAtTime(SCENE_MIX[scene][i], now, 0.55);
    });
  }
  function route(kind) {
    return kind === 'cadence' ? cadenceBus : kind === 'preview' ? previewBus : kind === 'music' ? (layerBuses.get(musicLayer) || musicBus) : (effectRoute || effectsBus);
  }

  function releaseGraph() {
    ++contextEpoch;
    if(removeContextListener){
      try{removeContextListener()}catch{}
      const i=listeners.indexOf(removeContextListener);if(i>=0)listeners.splice(i,1);
      removeContextListener=null;
    }
    stopMusic();stopVoices();
    for(const bus of [musicBus,effectsBus,musicFader,previewBus,cadenceBus,...layerBuses.values(),...seatBuses.values()]){
      try{bus?.disconnect()}catch{}
    }
    toneCache.clear();layerBuses.clear();seatBuses.clear();noiseBuffer=null;effectTimes.clear();
    context=musicBus=effectsBus=musicFader=previewBus=cadenceBus=null;
    unlocked=false;unlockPromise=null;transition=null;resumeBlocked=false;
  }

  function ensureContext() {
    if (context) return true;
    if (destroyed || typeof Context !== 'function') return false;
    let candidate;
    try {
      candidate = new Context({ latencyHint: 'interactive' });
      const music = candidate.createGain(), effects = candidate.createGain();
      music.gain.value = effects.gain.value = 0;
      const fader = candidate.createGain();
      fader.gain.value = 1;
      music.connect(fader);
      fader.connect(candidate.destination);
      effects.connect(candidate.destination);
      context = candidate;
      const ownerEpoch=++contextEpoch;
      musicBus = music;
      effectsBus = effects;
      musicFader = fader;
      for (const layer of LAYERS) {
        const bus = candidate.createGain();
        layerBuses.set(layer, bus);
        bus.connect(music);
      }
      morphScene(true);
      // Optional small stereo placement on wide headphones; mono / older
      // WebViews use the exact same effect timing and level.
      if (typeof candidate.createStereoPanner === 'function') {
        try {
          for (const [seat, pan] of [[1,SEAT_PAN[1]],[3,SEAT_PAN[3]]]) {
            const node = candidate.createStereoPanner();
            node.pan.value = pan;
            node.connect(effects);
            seatBuses.set(seat,node);
          }
        } catch { for (const node of seatBuses.values()) node.disconnect(); seatBuses.clear(); }
      }
      previewBus=candidate.createGain();previewBus.gain.value=0;previewBus.connect(candidate.destination);
      cadenceBus=candidate.createGain();cadenceBus.gain.value=0;cadenceBus.connect(candidate.destination);
      removeContextListener=listen(candidate, 'statechange', () => {
        if (destroyed||context!==candidate||contextEpoch!==ownerEpoch) return;
        if (candidate.state !== 'running') {
          stopMusic();
          stopVoices();
          if(candidate.state==='closed'&&previewMode)clearPreview();
        } else if (!transition && !unlockPromise) reconcile();
      });
      updateGains();
      return true;
    } catch (reason) {
      error(reason);
      try { Promise.resolve(candidate?.close()).catch(() => {}); } catch { /* No viable context. */ }
      releaseGraph();
      return false;
    }
  }

  function track(source, nodes, kind, when, duration, offset = 0) {
    const priority = kind==='music' ? 1 : kind==='cadence'?6:effectPriority;
    if (voices.size >= MAX_VOICES) {
      // Prefer lowest priority, then oldest. An established result cue cannot
      // be evicted by rapid clicks or music under pressure.
      let victim = null;
      for (const v of voices) if (!victim || v.priority < victim.priority) victim = v;
      if (victim.priority > priority) {
        for (const node of nodes) { try { node.disconnect(); } catch {} }
        return;
      }
      cleanVoice(victim, true);
    }
    const voice = { source, nodes, kind, priority };
    voices.add(voice);
    source.onended = () => cleanVoice(voice);
    try {
      if(offset>0)source.start(when,offset);else source.start(when);
      source.stop(when + duration + 0.02);
    } catch (reason) {
      cleanVoice(voice, true);
      throw reason;
    }
  }

  function envelope(gain, when, duration, volume, attack = 0.008, body = null) {
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), when + attack);
    if (body !== null && duration * 0.66 > attack) {
      // Retain a resonant body, then decay gently to silence. One exponential
      // all the way to silence made long notes sound like short notification pips.
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * body), when + duration * 0.66);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(attack + 0.01, duration));
  }

  function tone(kind, frequency, when, duration, volume, type = 'sine', endFrequency = null, attack = 0.008, body = null) {
    const oscillator = context.createOscillator(), gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, when);
    if (endFrequency !== null) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, when + duration);
    envelope(gain, when, duration, volume, attack, body);
    oscillator.connect(gain);
    gain.connect(route(kind));
    track(oscillator, [oscillator, gain], kind, when, duration);
  }

  function noise(kind, when, duration, volume, cutoff = 4200, filterType = 'highpass', offset = 0) {
    if (!noiseBuffer) {
      noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.42), context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let seed = 20261003;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
    }
    const source = context.createBufferSource(), gain = context.createGain(), filter = context.createBiquadFilter();
    source.buffer = noiseBuffer;
    filter.type = filterType;
    if(filter.Q)filter.Q.value=filterType==='bandpass'?.78:.7;
    filter.frequency.setValueAtTime(cutoff, when);
    envelope(gain, when, duration, volume, 0.002);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(route(kind));
    track(source, [source, filter, gain], kind, when, duration, offset);
  }

  function bell(kind, note, when, volume = 0.075, duration = 0.6) {
    tone(kind, MIDI(note), when, duration, volume);
    tone(kind, MIDI(note + 12), when, duration * 0.36, volume * 0.16);
  }

  function modeledTone(kind,note,when,length,level,timbre) {
    const key=timbre+':'+note;
    let sample=toneCache.get(key);
    if(sample){toneCache.delete(key);toneCache.set(key,sample);}
    else {
      // A bad allocation should not silence the game; keep the oscillator
      // fallback available on unusual devices or low memory.
      try{sample=synthesizeTone(context,note,timbre);}
      catch{ return false; }
      toneCache.set(key,sample);
      if(toneCache.size>TONE_CACHE_LIMIT)toneCache.delete(toneCache.keys().next().value);
    }
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=sample;
    const attack=timbre==='bamboo'?.033:.004;
    envelope(gain,when,length,level*(timbre==='bamboo'?1.14:1.24),attack,timbre==='bamboo'?.71:.48);
    source.connect(gain); gain.connect(route(kind));
    track(source,[source,gain],kind,when,length);
    return true;
  }

  function string(kind, note, when, length, level) {
    if(modeledTone(kind,note,when,length,level,'silk')){
      // Keep a quiet resonant bridge under the picked-string attack.
      tone(kind,MIDI(note),when+.006,Math.min(.38,length),level*.14,'sine',null,.018,.36);
      return;
    }
    tone(kind, MIDI(note), when, length, level, 'triangle', null, 0.003, 0.30);
    tone(kind, MIDI(note) * 2.996, when, Math.min(0.13, length * 0.42),
      level * 0.22, 'sine', null, 0.002);
  }

  function wood(kind, when, frequency, level) {
    tone(kind, frequency, when, 0.067, level, 'sine', frequency * 0.81, 0.003);
    tone(kind, frequency * 1.72, when, 0.032, level * 0.35, 'sine', null, 0.002);
  }

  function reed(note, when, length, level) {
    if(!modeledTone('music',note,when,length,level,'bamboo')){
      const hz = MIDI(note);
      tone('music', hz * 0.994, when, length, level, 'sine', hz, 0.038, 0.74);
      tone('music', hz * 2, when + 0.015, length * 0.75, level * 0.16, 'sine', null, 0.05, 0.51);
    }
    noise('music', when, 0.068, level * 0.14, 3100, 'bandpass', .035);
  }

  // This is a separate fader, never a rewrite of the user's volume preference.
  // Lashed to AudioContext time rather than JS timers; pausing clears both the
  // attenuation and release so they cannot spill over into the next table.
  function resetDuck() {
    if (!musicFader) return;
    const t = context.currentTime;
    musicFader.gain.cancelScheduledValues(t);
    musicFader.gain.setValueAtTime(1, t);
  }
  function duck(amount, hold) {
    if (!musicPlaying || !musicFader) return;
    const t = context.currentTime, gain = musicFader.gain;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(t);
    else gain.cancelScheduledValues(t);
    gain.setTargetAtTime(amount, t, 0.02);
    gain.setTargetAtTime(1, t + hold, 0.11);
  }

  function scheduleStep(index, when) {
    musicLayer = 'low';
    const bar = Math.floor(index / 16) % PHRASES.length, beat = index % 16;
    const root = ROOTS[bar], fig = FIGURES[bar], bridge = bar >= 8 && bar < 12;
    const lift = bar % 4 === 3;
    if (beat === 0 || (beat === 8 && !lift)) {
      const bass = beat === 0 ? root : root + (bar % 2 ? 12 : 7);
      tone('music', MIDI(bass), when, 0.49, 0.17, 'sine', null, 0.009, 0.30);
      tone('music', MIDI(bass + 12), when, 0.14, 0.025, 'triangle', null, 0.004);
    }
    musicLayer = 'harmony';
    const position = [0,6,10,14].indexOf(beat);
    if (position >= 0 && !(lift && beat >= 10)) {
      const n = fig[[0,2,1,2][position]];
      string('music', n, when + (position % 2 ? 0.014 : 0.006), 0.29, position ? 0.083 : 0.105);
    }
    // A sustained fifth / sixth makes a warm chamber foundation rather than
    // a second competing tune. An answering upper string appears on offbeats.
    if (beat === 0) {
      tone('music', MIDI(fig[0]), when, 1.16, 0.043, 'sine', null, .10, .64);
      tone('music', MIDI(fig[1]), when + .032, 1.03, 0.029, 'triangle', null, .16, .59);
    }
    if (beat === 5 || (beat === 13 && !lift))
      string('music', fig[2]+12, when+.022, .28, beat===5 ? .044 : .033);
    musicLayer = 'pulse';
    if (beat === 3 || beat === 11) {
      tone('music', 178,when+.007,.10,.059,'sine',86,.004,.24);
      noise('music',when,.031,.022,2350);
    }
    if (beat === 0 || beat === 4 || (beat === 12 && !lift)) {
      wood('music', when + 0.008, beat ? 1070 : 710, beat ? 0.044 : 0.052);
    }
    if (beat === 7 && (bar % 2 === 0)) noise('music', when + 0.012, 0.052, 0.029, 4100);
    musicLayer = 'lead';
    const entry = PHRASES[bar].find(row => row[0] === beat);
    if (entry) {
      const [,n,len] = entry, length = len * STEP_SECONDS;
      if (bridge || (lift && len >= 3)) {
        reed(n, when, length, 0.165);
      } else {
        string('music', n, when, length + 0.09, 0.225);
        if (len >= 3 && !lift) string('music', n, when + STEP_SECONDS * 0.65, 0.21, 0.039);
      }
    }
  }

  function startMusic() {
    if (musicPlaying || !canPlay() || !musicAudible()) return;
    morphScene(true);
    musicPlaying = true;
    nextTime = context.currentTime + 0.035;
    const token = ++generation;
    const pump = () => {
      if (token !== generation || !musicPlaying || !canPlay() || !musicAudible()) return;
      timer = null;
      try {
        // Throttled tabs never replay a backlog of missed beats.
        if (nextTime < context.currentTime) nextTime = context.currentTime + 0.025;
        while (nextTime < context.currentTime + LOOKAHEAD_SECONDS) {
          scheduleStep(step, nextTime);
          step = (step + 1) % (PHRASES.length * 16);
          nextTime += STEP_SECONDS;
        }
        // Wake shortly after the next sixteenth enters our safety horizon.
        // This remains a 180ms lookahead clock, but avoids needless 25Hz
        // JS wakeups between scheduled notes on battery-powered phones.
        const delay=Math.max(MIN_PUMP_MS,Math.min(MAX_PUMP_MS,
          Math.ceil((nextTime-context.currentTime-LOOKAHEAD_SECONDS)*1000)+6));
        timer = later(pump, delay);
      } catch (reason) {
        error(reason);
        stopMusic();
      }
    };
    pump();
  }

  function reconcile() {
    if (destroyed || !context || context.state==='closed') return;
    updateGains();
    if (!lifecycleActive()&&previewMode) clearPreview();
    if (!musicAudible() || !tableAudio()) {stopMusic();stopVoices('cadence');}
    if (!effectsAudible() || !tableAudio()) {
      stopVoices('effects');
      if(![...voices].some(v=>v.kind==='cadence'))resetDuck();
    }
    if (transition || unlockPromise) return;
    if (!wantsAudio()) {
      if (context.state === 'running') changeContextState('suspend');
      return;
    }
    if (context.state === 'running') startMusic();
    else if (!resumeBlocked && context.state !== 'closed') changeContextState('resume');
  }

  function changeContextState(method) {
    // AudioContext transitions are serialized. A later pause always wins over
    // an in-flight resume, and a rapid resume cannot leave the context suspended.
    const owner=context,ownerEpoch=contextEpoch;
    let result;
    try { result = owner[method](); }
    catch (reason) { error(reason); resumeBlocked = true; return; }
    transition = Promise.resolve(result).then(() => {
      if(context!==owner||contextEpoch!==ownerEpoch)return;
      transition = null;
      if (!destroyed) reconcile();
    }, reason => {
      if(context!==owner||contextEpoch!==ownerEpoch)return;
      transition = null;
      resumeBlocked = true;
      error(reason);
      stopMusic();
      stopVoices();
    });
  }

  function unlock() {
    if(destroyed||!outputAvailable)return Promise.resolve(false);
    // Platform may permanently close a Web Audio graph during resource
    // reclamation. Only a later explicit unlock may allocate a replacement.
    // An old close/resume promise never owns the new graph's state.
    if(context?.state==='closed')releaseGraph();
    if(!ensureContext())return Promise.resolve(false);
    if (unlockPromise) return unlockPromise;
    const owner=context,ownerEpoch=contextEpoch;
    if(unlocked&&!transition&&context.state==='running')return Promise.resolve(true);
    // A previously gesture-unlocked context may still be suspending. Do not
    // race a second native resume against it or play during that transition.
    // Initial unlock never takes this branch, so first gesture stays direct.
    if (transition) {
      unlockPromise = transition.then(() => {
        if(context!==owner||contextEpoch!==ownerEpoch)return false;
        unlockPromise = null;
        return destroyed ? false : unlock();
      });
      return unlockPromise;
    }
    resumeBlocked = false;
    let result;
    try {
      // Invoke directly in the gesture call stack, never after a timer/await.
      result = context.state === 'running' ? undefined : context.resume();
    } catch (reason) { error(reason); return Promise.resolve(false); }
    unlockPromise = Promise.resolve(result).then(() => {
      if(context!==owner||contextEpoch!==ownerEpoch)return false;
      unlockPromise = null;
      if (destroyed || context.state !== 'running') return false;
      unlocked = true;
      lastError = null;
      reconcile();
      return true;
    }, reason => {
      if(context!==owner||contextEpoch!==ownerEpoch)return false;
      unlockPromise = null;
      resumeBlocked = true;
      error(reason);
      return false;
    });
    return unlockPromise;
  }

  function playEffect(name, details = {}) {
    if (!canPlay() || !effectsAudible()) return false;
    if (!Object.prototype.hasOwnProperty.call(CUE_PRIORITY,name)) return false;
    if(settings.quietTable&&['play','pass'].includes(name)&&[1,2,3].includes(details?.seat))return false;
    const now = context.currentTime, previous = effectTimes.get(name);
    // Bound noisy repeated pointer events and duplicate result notifications.
    const cooldown = name === 'win' || name === 'lose' ? 0.8 :
      name === 'lead' || name==='yourTurn' ? 0.16 : name === 'hint' ? 0.12 : 0.035;
    if (previous !== undefined && now - previous < cooldown) return false;
    effectTimes.set(name, now);
    const when = now + 0.008;
    const seat = Number.isInteger(details?.seat) ? details.seat : 0;
    const count = Number.isInteger(details?.count) ? Math.max(1,Math.min(10,details.count)) : 1;
    const comboType=typeof details?.combo==='string'?details.combo:'';
    const variant = variations.get(name) || 0;
    variations.set(name,(variant+1)%3);
    const tune = [0.97,1,1.035][variant];
    effectRoute = seatBuses.get(seat) || effectsBus;
    effectPriority = CUE_PRIORITY[name];
    try {
      if (name === 'select') {
        // A short wooden index click: no sparkling tail during rapid selection.
                const selecting=details?.selected!==false;
        wood('effects', when, (selecting?1270:930)*tune, selecting?.14:.105);
        // One sweep is one cue, not a pile of concurrent individual clicks.
        if(count>1){wood('effects',when+.031,(selecting?1450:810)*tune,.076);
          if(count>3)wood('effects',when+.058,(selecting?1590:710)*tune,.052);}
      } else if (name === 'deal') {
        // Four riffles moving around the four seats; the last card settles.
        [0,0.062,0.121,0.177].forEach((dt, i) => {
          noise('effects', when + dt, 0.049, 0.135 - i * 0.006, 1700 + i * 350, 'bandpass', .018+i*.056);
          wood('effects', when + dt + 0.021, 560 + 37 * i, 0.057);
        });
        string('effects', 74, when + 0.235, 0.23, 0.10);
      } else if (name === 'play') {
        const weight = (count-1)/9;
        noise('effects', when, 0.061 + weight*.027, 0.155, (1800-weight*325)*tune,'bandpass', [.015,.072,.129][variant]);
        wood('effects', when + 0.013, (430-weight*105)*tune, 0.15+weight*.035);
        if (count >= 3) wood('effects',when+.028,360*tune,.055);
        string('effects', 69, when + 0.035, 0.14, 0.075);
        if(['straight','pairRun','tripleRun'].includes(comboType))
          string('effects',74,when+.092,.17,.059);

      } else if (name === 'pass') {
        tone('effects', MIDI(66)*tune, when, 0.12, 0.071, 'sine', MIDI(61));
      } else if (name === 'pairExchange') {
        noise('effects',when,.049,.108,2250*tune,'bandpass',[.018,.075,.131][variant]);
        string('effects',69,when+.022,.21,.071);
        string('effects',74,when+.085,.23,.058);
      } else if (name === 'lead') {
        wood('effects',when,690*tune,.067);
        string('effects',74,when+.036,.24,.096);
        string('effects',78,when+.095,.19,.069);
      } else if (name === 'yourTurn') {
        wood('effects',when,630,.075);
        bell('effects',71,when+.04,.062,.19);
        bell('effects',76,when+.11,.047,.16);
      } else if (name === 'hint') {
        bell('effects',74,when,.095,.19);
        bell('effects',78,when+.073,.064,.22);
      } else if (name === 'bomb') {
        duck(0.52, 0.39);
        // Drum, paper fan, then a short ascending three-string flourish.
        tone('effects', 172, when, 0.35, 0.29, 'sine', 57, 0.004);
        noise('effects', when + 0.005, 0.14, 0.13, 920);
        [62,69,76].forEach((n,i)=>string('effects',n,when + 0.055 + 0.052*i,0.32,0.14));
      } else if (name === 'straightFlush') {
        duck(.57,.47);
        // Silken upward sweep: clearly distinct from the low drum bomb.
        noise('effects',when,.115,.105,2100,'bandpass',.12);
        [62,66,69,74,78].forEach((note,i)=>string('effects',note,when+i*.055,.24,.105));
        bell('effects',81,when+.31,.082,.24);
      } else if (name === 'jokerBomb') {
        duck(.43,.62);
        // Two lower strikes and a broad pentatonic seal; never louder than
        // the existing result mix. Only the public joker-bomb type triggers.
        tone('effects',154,when,.28,.23,'sine',62,.005,.22);
        tone('effects',111,when+.14,.32,.17,'sine',53,.005,.24);
        [66,74,81].forEach((note,i)=>string('effects',note,when+.17+i*.085,.37,.125));
        bell('effects',86,when+.42,.065,.26);
      } else if (name === 'win') {
        duck(0.42, 0.77);
        [69,74,78,81].forEach((n,i)=>string('effects',n,when+[0,0.085,0.19,0.365][i],0.46,0.19));
        [50,57,62].forEach((n,i)=>string('effects',n,when + 0.38 + i * 0.025,0.64,0.10));
        bell('effects', 86, when + 0.47, 0.08, 0.52);
      } else if (name === 'lose') {
        duck(0.65, 0.55);
        // A neutral cadence, not a buzzer: return to the table after a loss.
        [71,69,62].forEach((n,i)=>string('effects',n,when+[0,0.16,0.34][i],0.42,0.14));
      } else if (name === 'error') {
        tone('effects', MIDI(57), when, 0.11, 0.12, 'triangle');
        tone('effects', MIDI(56), when + 0.13, 0.13, 0.09, 'triangle');
      }
      return true;
    } catch (reason) {
      error(reason);
      stopVoices('effects');
      return false;
    } finally { effectRoute = null; effectPriority = 2; }
  }

  function beginRound() {
    if(destroyed)return false;
    // End the event ownership of the previous hand. The ambient score is
    // intentionally continuous across deals; old impacts/results are not.
    if(previewMode)clearPreview(false);
    stopVoices('effects');stopVoices('cadence');
    effectTimes.clear();resetDuck();reconcile();
    return true;
  }

  function finishRound(won) {
    if(effectsAudible())return playEffect(won?'win':'lose');
    if(!canPlay()||!musicAudible())return false;
    try{
      stopVoices('cadence');duck(.24,.92);
      const at=context.currentTime+.025, notes=won?[69,74,78,81]:[78,76,74];
      notes.forEach((note,i)=>string('cadence',note,at+i*.17,.43,won?.18:.135));
      string('cadence',won?50:62,at+notes.length*.17,.39,.115);
      return true;
    }catch(reason){error(reason);stopVoices('cadence');return false}
  }

  function clearPreview(notify=true) {
    ++previewEpoch;
    if(previewTimer!==null)cancel(previewTimer);
    previewTimer=null;
    stopVoices('preview');
    previewMode=null;
    const cb=previewEnd;previewEnd=null;
    if(cb&&notify)try{cb()}catch{}
  }
  function cancelPreview(){if(!previewMode&&previewTimer===null)return;clearPreview();reconcile();}
  async function preview(kind,onEnd){
    if(!lifecycleActive()||!['music','effects'].includes(kind)||
      (kind==='music'?settings.musicVolume:settings.effectsVolume)<=0)return false;
    clearPreview(false);
    previewMode=kind;previewEnd=typeof onEnd==='function'?onEnd:null;
    const epoch=++previewEpoch;reconcile();
    const ok=await unlock();
    if(epoch!==previewEpoch)return false;
    if(!ok||!lifecycleActive()||context?.state!=='running'){cancelPreview();return false;}
    try{
      const t=context.currentTime+.015;
      // Two short original samples, bounded regardless of saved switches.
      if(kind==='music'){
        for(const [n,dt] of [[69,0],[74,.18],[78,.38],[76,.57]])
          string('preview',n,t+dt,.31,.21);
        tone('preview',MIDI(38),t,.51,.12,'sine',null,.012,.28);
      }else{
        wood('preview',t,1270,.14);
        noise('preview',t+.22,.065,.155,1800,'bandpass',.072);
        wood('preview',t+.233,405,.15);
        string('preview',69,t+.26,.18,.075);
        bell('preview',74,t+.49,.095,.19);
      }
      previewTimer=later(()=>{if(epoch===previewEpoch)cancelPreview()},1050);
      return true;
    }catch(reason){error(reason);cancelPreview();return false;}
  }

  function configure(patch = {}) {
    if (!destroyed) {
      const next=cleanSettings(settings,patch);
      if(Object.keys(next).some(key=>next[key]!==settings[key])){
        settings=next;reconcile();
      }
    }
    return { ...settings };
  }

  function restoreOutput(){
    if(destroyed)return false;
    outputAvailable=true;reconcile();return true;
  }

  function setActive(value) {
    const next=Boolean(value);
    if(next===active)return;
    active=next;
    reconcile();
  }

  function destroy() {
    if (destroyed) return closePromise || Promise.resolve();
    destroyed = true;++contextEpoch;
    clearPreview();
    stopMusic();
    stopVoices();
    for (const remove of listeners.splice(0)) remove();
    for (const bus of [musicBus, effectsBus, musicFader, previewBus, cadenceBus, ...layerBuses.values(), ...seatBuses.values()]) {
      try { bus?.disconnect(); } catch { /* A closed context is already silent. */ }
    }
    noiseBuffer = null;
    effectTimes.clear();
    variations.clear(); toneCache.clear(); layerBuses.clear(); seatBuses.clear();
    try { closePromise = Promise.resolve(context?.close()).catch(error); }
    catch (reason) { error(reason); closePromise = Promise.resolve(); }
    return closePromise;
  }

  listen(document, 'visibilitychange', () => { visible = !document.hidden; reconcile(); });
  listen(window, 'pagehide', () => { pageVisible = false; reconcile(); });
  listen(window, 'pageshow', () => { pageVisible = true; visible = !document?.hidden; reconcile(); });
  listen(window, 'guandan-pause', () => { platformActive = false; reconcile(); });
  listen(window, 'guandan-resume', () => { platformActive = true; visible = !document?.hidden; reconcile(); });
  listen(window,'guandan-audio-route-lost',()=>{if(!settings.musicEnabled&&!settings.effectsEnabled&&!previewMode)return;outputAvailable=false;clearPreview();reconcile()});

  return {
    get settings() { return { ...settings }; },
    getState: () => ({
      supported: typeof Context === 'function', unlocked, active,
      effectiveActive: effectiveActive(), outputAvailable, running: context?.state === 'running',
      musicPlaying, previewMode, scene, cachedTones:toneCache.size, destroyed, error: lastError,
    }),
    unlock, configure, setActive, setScene, playEffect, beginRound, finishRound, preview, cancelPreview, restoreOutput, destroy,
  };
}

/**
 * Browser-only user-selected local audio. No remote URLs, uploads, persistence,
 * or bundled copyrighted recordings. The caller controls active lifecycle.
 */
export function createLocalMusic(environment = {}) {
  const AudioElement = environment.Audio ?? globalThis.Audio;
  const urls = environment.URL ?? globalThis.URL;
  let player=null, objectURL=null, name='', active=false, enabled=false, volume=.28, generation=0,pending=null,attempt=0,lastError=null;
  function clear() {
    generation++;++attempt;pending=null;lastError=null;
    if(player){player.pause();player.removeAttribute?.('src');player.load?.();player=null;}
    if(objectURL)urls?.revokeObjectURL?.(objectURL);
    objectURL=null;name='';
  }
  function sync({musicEnabled=enabled,musicVolume=volume,isActive=active}={}) {
    enabled=!!musicEnabled;active=!!isActive;
    volume=Number.isFinite(musicVolume)?Math.max(0,Math.min(1,musicVolume)):volume;
    if(!player)return Promise.resolve(false);
    player.volume=volume;
    if(!enabled||!active||!volume){++attempt;pending=null;player.pause();return Promise.resolve(false);}
    if(pending)return pending;
    if(player.paused===false){lastError=null;return Promise.resolve(true);}
    const current=player, epoch=generation, id=++attempt;
    try {
      pending=Promise.resolve(current.play()).then(()=>{
        if(generation!==epoch||player!==current||!active||!enabled||!volume){current.pause();return false}
        if(id!==attempt)return false;
        lastError=null;return true;
      }).catch(reason=>{if(id===attempt&&generation===epoch)lastError=reason?.name||'Playback unavailable';return false;})
      .finally(()=>{if(id===attempt)pending=null});
      return pending;
    }catch(reason){lastError=reason?.name||'Playback unavailable';return Promise.resolve(false)}
  }
  function select(file) {
    if(!file||!file.size||file.size>50*1024*1024||typeof AudioElement!=='function'||typeof urls?.createObjectURL!=='function')return false;
    if(!/^audio\//i.test(file.type||'')&&!/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name||''))return false;
    let next,src;
    try{next=new AudioElement();src=urls.createObjectURL(file);next.src=src;next.loop=true;next.preload='metadata';}
    catch{if(src)urls.revokeObjectURL(src);return false;}
    clear();player=next;objectURL=src;name=String(file.name||'本地音乐');sync();return true;
  }
  return {select,clear,sync,hasTrack:()=>!!player,trackName:()=>name,getState:()=>({selected:!!player,playing:!!player&&player.paused===false&&active&&enabled&&volume>0,error:lastError})};
}
