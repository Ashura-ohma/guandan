import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AUDIO_DEFAULTS, createGameAudio } from '../audio.js';

class EventTargetStub {
  listeners = new Map();
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  emit(name) { for (const callback of this.listeners.get(name) || []) callback(); }
  listenerCount() { return [...this.listeners.values()].reduce((count, set) => count + set.size, 0); }
}

class Param {
  value = 0;
  events = [];
  record(method, value, when) {
    assert.ok(Number.isFinite(value), 'audio values must be finite');
    assert.ok(Number.isFinite(when), 'audio times must be finite');
    if (method === 'exponentialRampToValueAtTime') assert.ok(value > 0);
    this.value = value;
    this.events.push({ method, value, when });
  }
  setValueAtTime(value, when) { this.record('setValueAtTime', value, when); }
  setTargetAtTime(value, when) { this.record('setTargetAtTime', value, when); }
  exponentialRampToValueAtTime(value, when) { this.record('exponentialRampToValueAtTime', value, when); }
  cancelScheduledValues(when) { this.events.push({ method: 'cancelScheduledValues', when }); }
}

function fixture(settings = {}, options = {}) {
  const contexts = [], timers = new Map(), window = new EventTargetStub(), document = new EventTargetStub();
  document.hidden = false;
  let nextTimer = 1;
  class Node {
    constructor(context, type) {
      this.context = context;
      this.nodeType = type;
      this.disconnected = false;
      this.gain = new Param();
      this.frequency = new Param();
      context.nodes.push(this);
    }
    connect(destination) { this.destination = destination; }
    disconnect() { this.disconnected = true; }
    start(when,offset=0) { this.startTime = when; this.offset=offset;this.context.sources.push(this); }
    stop(when = this.context.currentTime) {
      this.stopTime = when;
      if (when <= this.context.currentTime) this.end();
    }
    end() { this.ended = true; this.onended?.(); }
  }
  class Context extends EventTargetStub {
    state = 'suspended';
    currentTime = 0;
    sampleRate = 48000;
    destination = {};
    nodes = [];
    sources = [];
    resumeCalls = 0;
    suspendCalls = 0;
    closeCalls = 0;
    pending = [];
    constructor() { super(); contexts.push(this); if(options.mono) this.createStereoPanner=undefined; }
    createGain() { return new Node(this, 'gain'); }
    createOscillator() { return new Node(this, 'oscillator'); }
    createStereoPanner() { const n=new Node(this,'panner'); n.pan=new Param(); return n; }
    createBiquadFilter() { return new Node(this, 'filter'); }
    createBufferSource() { return new Node(this, 'buffer-source'); }
    createBuffer(channels, size, rate) {
      if(options.toneBufferFailure&&rate===24000&&size===23040)throw Error('sample allocation unavailable');
      this.bufferCount = (this.bufferCount || 0) + 1;
      const data = new Float32Array(size);
      const b={getChannelData:()=>data, length:size, sampleRate:rate}; (this.buffers??=[]).push(b);return b;
    }
    change(state, method) {
      if (options.deferTransitions) return new Promise(resolve => this.pending.push(() => {
        this.state = state; queueMicrotask(() => this.emit('statechange')); resolve();
      }));
      if (options[method + 'Error']) return Promise.reject(new Error(method + ' unavailable'));
      this.state = state;
      queueMicrotask(() => this.emit('statechange'));
      return Promise.resolve();
    }
    resume() { this.resumeCalls++; return this.change('running', 'resume'); }
    suspend() { this.suspendCalls++; return this.change('suspended', 'suspend'); }
    close() { this.closeCalls++; this.state = 'closed'; return Promise.resolve(); }
    settle() { this.pending.shift()?.(); }
    advance(seconds) {
      this.currentTime += seconds;
      for (const source of this.sources) if (!source.ended && source.stopTime <= this.currentTime) source.end();
    }
  }
  const environment = {
    AudioContext: options.AudioContext === null ? null : options.AudioContext || Context,
    document, window,
    setTimeout(callback, milliseconds) { const id = nextTimer++; timers.set(id, { callback, milliseconds }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  const audio = createGameAudio(settings, environment);
  return {
    audio, contexts, timers, document, window, options,
    get context() { return contexts[0]; },
    tick(seconds = 0.04) {
      this.context?.advance(seconds);
      const entries = [...timers];
      timers.clear();
      for (const [, { callback }] of entries) callback();
    },
  };
}

async function flush() { for (let i = 0; i < 8; i++) await Promise.resolve(); }

test('safe defaults: construction, configuration and effect calls cannot unlock audio', async () => {
  const f = fixture();
  assert.deepEqual(f.audio.settings, AUDIO_DEFAULTS);
  f.audio.configure({ musicEnabled: true, effectsEnabled: true });
  f.audio.setActive(true);
  assert.equal(f.audio.playEffect('play'), false);
  assert.equal(f.contexts.length, 0);
  assert.equal(f.timers.size, 0);
  assert.equal(f.audio.getState().unlocked, false);
  await f.audio.destroy();
});

test('gesture unlock schedules one clock-driven music loop and independent effect bus', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  assert.equal(await f.audio.unlock(), true);
  assert.equal(f.contexts.length, 1);
  assert.equal(f.context.resumeCalls, 1);
  assert.equal(f.audio.getState().musicPlaying, true);
  assert.equal(f.timers.size, 1);
  assert.ok(f.context.sources.length >= 7, 'plucks, bass and woodblock onset are scheduled');
  assert.ok(f.context.sources.every(source => source.startTime >= 0.035));
  assert.equal(f.audio.playEffect('play'), true);
  assert.equal(f.context.nodes[0].gain.value, 0.34 * 0.58);
  assert.equal(f.context.nodes[1].gain.value, 0.6 * 0.66);
  await f.audio.unlock();
  f.audio.setActive(true);
  f.audio.configure({ musicVolume: 0.5 });
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('volume values are clamped, copied, independent and invalid inputs are ignored', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true, musicVolume: 2, effectsVolume: -2 });
  assert.equal(f.audio.settings.musicVolume, 1);
  assert.equal(f.audio.settings.effectsVolume, 0);
  await f.audio.unlock();
  const copy = f.audio.settings;
  copy.musicVolume = 0;
  assert.equal(f.audio.settings.musicVolume, 1);
  f.audio.configure({ musicVolume: NaN, effectsVolume: Infinity, musicEnabled: 'yes', unknown: true });
  assert.deepEqual(f.audio.settings, { musicEnabled: true, effectsEnabled: true, quietTable:false,musicVolume: 1, effectsVolume: 0 });
  f.audio.configure({ effectsVolume: 0.4 });
  assert.equal(f.context.nodes[0].gain.value, 0.58);
  assert.equal(f.context.nodes[1].gain.value, 0.4 * 0.66);
  await f.audio.destroy();
});

test('effects-only mode never runs the music scheduler, and supports each cue', async () => {
  const f = fixture({ effectsEnabled: true });
  await f.audio.unlock();
  for (const name of ['select', 'deal', 'play', 'pass', 'bomb', 'win', 'lose', 'error']) {
    assert.equal(f.audio.playEffect(name), true, name);
    f.context.advance(2);
  }
  assert.equal(f.audio.playEffect('unknown'), false);
  assert.equal(f.timers.size, 0);
  assert.equal(f.context.buffers.filter(b=>b.length===Math.ceil(48000*.42)).length,1,'paper noise cache is reused across cues');
  assert.ok(f.audio.getState().cachedTones>0&&f.audio.getState().cachedTones<=24);
  assert.ok(f.context.sources.every(source => source.disconnected), 'all ended sources disconnect');
  await f.audio.destroy();
});

test('effects cooldown suppresses duplicate results and rapid pointer repeats', async () => {
  const f = fixture({ effectsEnabled: true });
  await f.audio.unlock();
  assert.equal(f.audio.playEffect('select'), true);
  assert.equal(f.audio.playEffect('select'), false);
  f.context.advance(0.04);
  assert.equal(f.audio.playEffect('select'), true);
  assert.equal(f.audio.playEffect('win'), true);
  assert.equal(f.audio.playEffect('win'), false);
  f.context.advance(0.81);
  assert.equal(f.audio.playEffect('win'), true);
  await f.audio.destroy();
});

test('music and effects toggles stop only their own voices', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  await f.audio.unlock();
  const musicSources = [...f.context.sources];
  f.audio.playEffect('win');
  const effectSources = f.context.sources.slice(musicSources.length);
  f.audio.configure({ musicEnabled: false });
  assert.ok(musicSources.every(source => source.disconnected));
  assert.ok(effectSources.every(source => !source.disconnected));
  assert.equal(f.timers.size, 0);
  f.audio.configure({ musicEnabled: true, effectsEnabled: false });
  assert.ok(effectSources.every(source => source.disconnected));
  assert.equal(f.timers.size, 1);
  assert.equal(f.audio.playEffect('play'), false);
  await f.audio.destroy();
});

test('zero music volume stops scheduling while zero effects volume suppresses cues', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  await f.audio.unlock();
  f.audio.configure({ musicVolume: 0 });
  assert.equal(f.timers.size, 0);
  assert.equal(f.audio.playEffect('play'), true);
  f.audio.configure({ effectsVolume: 0 });
  await flush();
  assert.equal(f.audio.playEffect('play'), false);
  assert.equal(f.context.state, 'suspended');
  f.audio.configure({ musicVolume: 0.2 });
  await flush();
  assert.equal(f.context.state, 'running');
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('app pause stops all scheduled sounds and resume does not duplicate the clock', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  await f.audio.unlock();
  f.audio.playEffect('win');
  const oldPump = [...f.timers.values()][0].callback;
  f.audio.setActive(false);
  assert.equal(f.timers.size, 0);
  assert.ok(f.context.sources.every(source => source.disconnected));
  assert.equal(f.audio.playEffect('play'), false);
  oldPump();
  assert.equal(f.timers.size, 0, 'stale callbacks cannot restart a stopped scheduler');
  await flush();
  assert.equal(f.context.state, 'suspended');
  f.audio.setActive(true);
  f.audio.setActive(true);
  await flush();
  oldPump();
  assert.equal(f.timers.size, 1);
  assert.equal(f.context.resumeCalls, 2);
  await f.audio.destroy();
});

test('visibility, pagehide and Android lifecycle gates compose without unpausing each other', async () => {
  const f = fixture({ musicEnabled: true });
  await f.audio.unlock();
  f.document.hidden = true;
  f.document.emit('visibilitychange');
  await flush();
  assert.equal(f.context.state, 'suspended');
  f.window.emit('guandan-pause');
  f.document.hidden = false;
  f.document.emit('visibilitychange');
  await flush();
  assert.equal(f.context.state, 'suspended', 'visibility alone cannot undo Android pause');
  f.window.emit('guandan-resume');
  await flush();
  assert.equal(f.timers.size, 1);
  f.window.emit('pagehide');
  await flush();
  f.audio.setActive(false);
  f.window.emit('pageshow');
  await flush();
  assert.equal(f.context.state, 'suspended', 'pageshow cannot undo app pause');
  f.audio.setActive(true);
  await flush();
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('hidden initial page stays silent even after gesture unlock', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  f.document.hidden = true;
  f.document.emit('visibilitychange');
  await f.audio.unlock();
  await flush();
  assert.equal(f.timers.size, 0);
  assert.equal(f.context.sources.length, 0);
  assert.equal(f.audio.playEffect('select'), false);
  await f.audio.destroy();
});

test('throttled timers skip backlog and keep future notes within the lookahead', async () => {
  const f = fixture({ musicEnabled: true });
  await f.audio.unlock();
  const before = f.context.sources.length;
  f.tick(120);
  const added = f.context.sources.slice(before);
  assert.ok(added.length < 15, 'no two-minute burst of notes');
  assert.ok(added.every(source => source.startTime >= 120));
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('extended music playback retains only a small bounded set of live nodes', async () => {
  const f = fixture({ musicEnabled: true });
  await f.audio.unlock();
  for (let i = 0; i < 1600; i++) {
    f.tick();
    const live = f.context.sources.filter(source => !source.disconnected);
    assert.ok(live.length < 40, `live sources must stay bounded, got ${live.length}`);
    assert.equal(f.timers.size, 1);
  }
  assert.ok(f.context.sources.length > 500, 'multiple full musical phrases were exercised');
  assert.equal(f.context.buffers.filter(b=>b.length===Math.ceil(48000*.42)).length,1);
  assert.ok(f.audio.getState().cachedTones<=24);
  await f.audio.destroy();
  assert.ok(f.context.nodes.every(node => node.disconnected));
});

test('unsupported and rejected Web Audio never throw or schedule sound', async () => {
  const unsupported = fixture({ musicEnabled: true }, { AudioContext: null });
  assert.equal(unsupported.audio.getState().supported, false);
  assert.equal(await unsupported.audio.unlock(), false);
  assert.equal(unsupported.audio.playEffect('play'), false);
  await unsupported.audio.destroy();
  const rejected = fixture({ musicEnabled: true }, { resumeError: true });
  assert.equal(await rejected.audio.unlock(), false);
  assert.match(rejected.audio.getState().error, /resume unavailable/);
  assert.equal(rejected.timers.size, 0);
  rejected.options.resumeError = false;
  assert.equal(await rejected.audio.unlock(), true, 'later gesture can recover');
  assert.equal(rejected.timers.size, 1);
  await rejected.audio.destroy();
  const failedConstructor = fixture({}, { AudioContext: class { constructor() { throw Error('not allowed'); } } });
  assert.equal(await failedConstructor.audio.unlock(), false);
  assert.match(failedConstructor.audio.getState().error, /not allowed/);
  await failedConstructor.audio.destroy();
});

test('concurrent unlocks share one context and one pending resume', async () => {
  const f = fixture({ musicEnabled: true }, { deferTransitions: true });
  const first = f.audio.unlock(), second = f.audio.unlock();
  assert.equal(first, second);
  assert.equal(f.contexts.length, 1);
  assert.equal(f.context.resumeCalls, 1);
  f.context.settle();
  assert.equal(await first, true);
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('a pause during pending unlock wins, without even briefly scheduling music', async () => {
  const f = fixture({ musicEnabled: true }, { deferTransitions: true });
  const unlocking = f.audio.unlock();
  f.audio.setActive(false);
  f.context.settle();
  assert.equal(await unlocking, true);
  assert.equal(f.timers.size, 0);
  assert.equal(f.context.sources.length, 0);
  f.context.settle();
  await flush();
  assert.equal(f.context.state, 'suspended');
  await f.audio.destroy();
});

test('rapid pause and resume serializes transitions and restores exactly one scheduler', async () => {
  const f = fixture({ musicEnabled: true }, { deferTransitions: true });
  const unlocking = f.audio.unlock();
  f.context.settle();
  await unlocking;
  f.audio.setActive(false);
  f.audio.setActive(true);
  f.audio.setActive(false);
  f.audio.setActive(true);
  assert.equal(f.context.suspendCalls, 1);
  f.context.settle();
  await flush();
  assert.equal(f.context.resumeCalls, 2);
  f.context.settle();
  await flush();
  assert.equal(f.context.state, 'running');
  assert.equal(f.timers.size, 1);
  await f.audio.destroy();
});

test('destroy removes listeners, stops sources, closes once, and defeats late callbacks', async () => {
  const f = fixture({ musicEnabled: true, effectsEnabled: true });
  await f.audio.unlock();
  f.audio.playEffect('win');
  const latePump = [...f.timers.values()][0].callback;
  await f.audio.destroy();
  await f.audio.destroy();
  latePump();
  f.window.emit('guandan-resume');
  f.document.emit('visibilitychange');
  f.audio.setActive(true);
  f.audio.configure({ musicEnabled: true });
  assert.equal(await f.audio.unlock(), false);
  assert.equal(f.audio.playEffect('win'), false);
  assert.equal(f.context.closeCalls, 1);
  assert.equal(f.window.listenerCount() + f.document.listenerCount() + f.context.listenerCount(), 0);
  assert.ok(f.context.nodes.every(node => node.disconnected));
  assert.equal(f.timers.size, 0);
  assert.equal(f.audio.getState().destroyed, true);
});

test('destroy during unlock cannot start music after the resume promise resolves', async () => {
  const f = fixture({ musicEnabled: true }, { deferTransitions: true });
  const unlocking = f.audio.unlock();
  await f.audio.destroy();
  f.context.settle();
  assert.equal(await unlocking, false);
  assert.equal(f.context.sources.length, 0);
  assert.equal(f.timers.size, 0);
});

test('source is entirely offline and records the original music license', () => {
  const source = fs.readFileSync(new URL('../audio.js', import.meta.url), 'utf8');
  assert.match(source, /Original offline score/);
  assert.match(source, /MIT licensed/);
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|https?:\/\/|new Audio\(/);
});

test('local music source is explicit, offline, lifecycle-controlled and revoked on replacement',async()=>{
 const {createLocalMusic}=await import('../audio.js');
 const players=[],revoked=[];let id=0;
 class Media {constructor(){players.push(this);this.paused=true;}play(){this.paused=false;return Promise.resolve()}pause(){this.paused=true}removeAttribute(){this.src=''}load(){}}
 const local=createLocalMusic({Audio:Media,URL:{createObjectURL:()=>`blob:fixture-${++id}`,revokeObjectURL:u=>revoked.push(u)}});
 assert.equal(local.select({name:'not-audio.exe',type:'application/octet-stream',size:5}),false);
 assert.equal(local.select({name:'my-local.mp3',type:'audio/mpeg',size:500}),true);
 assert.equal(players[0].paused,true);
 local.sync({musicEnabled:true,musicVolume:.4,isActive:true});assert.equal(players[0].paused,false);assert.equal(players[0].volume,.4);
 local.sync({isActive:false});assert.equal(players[0].paused,true);
 assert.equal(local.select({name:'second.wav',type:'audio/wav',size:500}),true);
 assert.deepEqual(revoked,['blob:fixture-1']);assert.equal(players[1].paused,true);
 local.sync({isActive:true});assert.equal(players[1].paused,false);
 local.clear();assert.equal(players[1].paused,true);assert.deepEqual(revoked,['blob:fixture-1','blob:fixture-2']);assert.equal(local.hasTrack(),false);
});


test('the 16-bar score has a contrasting bridge and returns on the exact loop grid', async () => {
  const f = fixture({musicEnabled:true});
  await f.audio.unlock();
  for(let n=0;n<1065;n++) f.tick();
  function firstBar(start) {
    return f.context.sources.filter(x => x.startTime >= start-0.00001 && x.startTime < start+2.5-0.00001)
      .map(x=>[+(x.startTime-start).toFixed(5) || 0,x.nodeType,x.type ?? null,
        Math.round(x.frequency.events.find(e=>e.method==='setValueAtTime')?.value || 0)]);
  }
  const first=firstBar(.035), bridge=firstBar(20.035), next=firstBar(40.035);
  assert.ok(first.length>20);
  assert.notDeepEqual(first,bridge,'bridge must not just repeat the opening bar');
  assert.deepEqual(next,first,'exactly sixteen bars at 96 BPM before restarting');
  await f.audio.destroy();
});

test('deal creates four staggered seat riffles; a tap or ordinary play never ducks the score', async () => {
  const f=fixture({musicEnabled:true,effectsEnabled:true});
  await f.audio.unlock();
  const start=f.context.sources.length;
  assert.equal(f.audio.playEffect('deal'),true);
  const papers=f.context.sources.slice(start).filter(s=>s.nodeType==='buffer-source'&&s.buffer?.length===Math.ceil(48000*.42));
  assert.deepEqual(papers.map(s=>Math.round((s.startTime-papers[0].startTime)*1000)),[0,62,121,177]);
 assert.deepEqual(papers.map(s=>Math.round(s.offset*1000)),[18,74,130,186]);
  const duckGain=f.context.nodes[0].destination.gain;
  f.audio.playEffect('select'); f.audio.playEffect('play');
  assert.equal(duckGain.events.filter(e=>e.method==='setTargetAtTime').length,0);
  await f.audio.destroy();
});

test('settlement and bomb duck only the music fader; muting effects or pausing cancels the tail', async () => {
  const f=fixture({musicEnabled:true,effectsEnabled:true,musicVolume:.7});
  await f.audio.unlock();
  const music=f.context.nodes[0], fader=music.destination.gain;
  for(const [name,hold] of [['bomb',.39],['win',.77],['lose',.55]]){
    assert.equal(f.audio.playEffect(name),true);
    const [attack,release]=fader.events.slice(-2);
    assert.ok(attack.value>0 && attack.value<1);
    assert.equal(release.value,1);
    assert.ok(Math.abs((release.when-attack.when)-hold)<1e-6);
  }
  assert.equal(music.gain.value,.7*.58);
  assert.equal(f.audio.settings.musicVolume,.7);
  f.audio.configure({effectsEnabled:false});
  assert.deepEqual(fader.events.slice(-2).map(e=>[e.method,e.when]),
    [['cancelScheduledValues',f.context.currentTime],['setValueAtTime',f.context.currentTime]]);
  assert.equal(fader.value,1);
  f.audio.setActive(false);
  assert.equal(fader.value,1);
  await f.audio.destroy();
});


test('adaptive score morphs four layers without restarting notes or resetting user volume',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true,musicVolume:.7}); 
 assert.equal(f.audio.setScene('opening'),true);
 assert.equal(f.audio.setScene('bogus'),false);
 assert.equal(f.contexts.length,0);
 await f.audio.unlock();
 const buses=f.context.nodes.filter(n=>n.destination===f.context.nodes[0] && n.nodeType==='gain');
 assert.equal(buses.length,4);
 assert.deepEqual(buses.map(n=>n.gain.value),[.88,.73,.38,.65]);
 const existing=[...f.context.sources],timer=[...f.timers.keys()][0];
 f.audio.setScene('endgame');
 assert.deepEqual([...f.timers.keys()],[timer]);
 assert.deepEqual(buses.map(n=>n.gain.events.at(-1).method),Array(4).fill('setTargetAtTime'));
 assert.deepEqual(buses.map(n=>n.gain.value),[.92,1.08,1.26,1.08]);
 assert.deepEqual(f.context.sources,existing);
 assert.ok(existing.every(n=>!n.disconnected));
 assert.equal(f.context.nodes[0].gain.value,.7*.58);
 const before=buses[0].gain.events.length;f.audio.setScene('endgame');
 assert.equal(buses[0].gain.events.length,before);
 f.audio.setScene('settled');
 assert.equal(buses[2].gain.value,.1);
 f.audio.setActive(false);
 f.audio.setScene('opening');
 f.audio.setActive(true);await flush();
 assert.equal(f.audio.getState().scene,'opening');
 assert.deepEqual(buses.map(n=>n.gain.value),[.88,.73,.38,.65]);
 assert.equal(f.timers.size,1);
 await f.audio.destroy();
 assert.ok(buses.every(n=>n.disconnected));
});

test('cue weights and seat placement follow public action metadata without breaking mono fallback',async()=>{
 const f=fixture({effectsEnabled:true});await f.audio.unlock();
 function cue(seat,count){const n=f.context.sources.length;assert.equal(f.audio.playEffect('play',{seat,count}),true);const result=f.context.sources.slice(n);f.context.advance(.26);return result;}
 const left=cue(1,1),right=cue(3,7),center=cue(2,3);
 function terminal(source){let node=source;while(node.destination?.destination) {if(node.nodeType==='panner')return node;node=node.destination;}return node;}
 assert.equal(terminal(left[0]).pan.value,-.24);
 assert.equal(terminal(right[0]).pan.value,.24);
 assert.equal(terminal(center[0]),f.context.nodes[1]);
 assert.ok(right.length>left.length,'multi-card weight adds a second table contact');
 for(const name of ['pairExchange','lead','hint']){assert.equal(f.audio.playEffect(name),true);f.context.advance(1);}
 assert.equal(f.timers.size,0);
 await f.audio.destroy();
 const mono=fixture({effectsEnabled:true},{mono:true});
 await mono.audio.unlock();assert.equal(mono.audio.playEffect('play',{seat:3,count:7}),true);
 assert.equal(terminal(mono.context.sources[0]),mono.context.nodes[1]);
 await mono.audio.destroy();
});

test('voice pressure bounds resources without evicting live result cues for lower-priority sounds',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true});await f.audio.unlock();
 const offset=f.context.sources.length;f.audio.playEffect('win');
 const result=f.context.sources.slice(offset).map(n=>[n,n.stopTime]);
 let reachedCap=false;
 for(let i=0;i<60;i++){
   for(const name of ['play','bomb','select','pass','pairExchange','hint','lead'])f.audio.playEffect(name);
   assert.ok(result.filter(([,expectedEnd])=>expectedEnd>f.context.currentTime).every(([n])=>!n.disconnected),'active result voices retain priority');
   const size=f.context.sources.filter(s=>!s.disconnected).length;assert.ok(size<=96);reachedCap ||= size===96;
   f.tick(.04);
 }
 assert.ok(reachedCap,'stress actually exercises the voice limit');
 await f.audio.destroy();
});


test('small per-note acoustic buffer bank is deterministic, finite, cached, and disposed',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true});await f.audio.unlock();
 // All generated instrument samples are fixed-rate; the original waveforms
 // are in memory only, no file or network-backed media.
 const notes=()=>f.context.buffers.filter(b=>b.sampleRate===24000);
 assert.ok(notes().length>=2);const first=notes()[0];
 assert.equal(first.length,23040);
 const samples=first.getChannelData(0);
 assert.ok(samples.every(Number.isFinite));
 assert.ok(samples.some(x=>Math.abs(x)>.5));
 assert.equal(samples[0],0);
 const repeat=fixture({musicEnabled:true});await repeat.audio.unlock();
 assert.deepEqual([...repeat.context.buffers.find(b=>b.sampleRate===24000).getChannelData(0)], [...samples]);
 await repeat.audio.destroy();
 const before=f.audio.getState().cachedTones;
 assert.equal(f.audio.playEffect('deal'),true);f.tick(.8);
 const dealCount=notes().length;f.tick(.8);f.audio.playEffect('deal');
 assert.ok(notes().length<=dealCount+2,'common tones reused');
 for(let i=0;i<1300;i++)f.tick();
 assert.ok(f.audio.getState().cachedTones>=before&&f.audio.getState().cachedTones<=24);
 await f.audio.destroy();assert.equal(f.audio.getState().cachedTones,0);
});

test('paper noise grains use a bounded reusable bank and smooth band filtering',async()=>{
 const f=fixture({effectsEnabled:true});await f.audio.unlock();const offsets=[];
 for(let i=0;i<4;i++){
   const from=f.context.sources.length;f.audio.playEffect('play',{count:1});f.context.advance(.25);
   const grain=f.context.sources.slice(from).find(n=>n.nodeType==='buffer-source'&&n.buffer?.sampleRate===48000);
   assert.ok(grain);offsets.push(Math.round(grain.offset*1000));
   assert.equal(grain.destination.type,'bandpass');
 }
 assert.deepEqual(offsets,[15,72,129,15]);await f.audio.destroy();
});


test('when note-buffer allocation fails, oscillator fallback preserves a playable score and cues', async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true},{toneBufferFailure:true});
 assert.equal(await f.audio.unlock(),true);assert.equal(f.audio.getState().musicPlaying,true);
 assert.equal(f.audio.getState().cachedTones,0);
 assert.equal(f.audio.playEffect('deal'),true);
 assert.equal(f.audio.playEffect('win'),true);
 f.tick(.08);
 assert.ok(f.context.sources.some(s=>s.nodeType==='oscillator'));
 assert.equal(f.audio.getState().error,null);
 await f.audio.destroy();
});


test('explicit lobby audition is bounded, leaves switches off, and cancels when interrupted',async()=>{
 const f=fixture();f.audio.setActive(false);
 assert.equal(f.contexts.length,0);
 assert.equal(await f.audio.preview('music'),true);
 assert.equal(f.audio.getState().previewMode,'music');
 assert.equal(f.audio.settings.musicEnabled,false);
 assert.equal(f.audio.getState().musicPlaying,false);
 assert.equal(f.audio.playEffect('play'),false);
 assert.ok(f.context.sources.length>=4);
 f.window.emit('guandan-pause');
 assert.equal(f.audio.getState().previewMode,null);
 assert.ok(f.context.sources.every(n=>n.disconnected));
 f.window.emit('guandan-resume');await flush();
 assert.equal(f.audio.getState().running,false);
 assert.equal(await f.audio.preview('effects'),true);
 const [key,{callback}]=[...f.timers.entries()][0];f.timers.delete(key);callback();await flush();
 assert.equal(f.audio.getState().previewMode,null);
 assert.equal(f.audio.getState().running,false);
 assert.equal(f.audio.settings.effectsEnabled,false);
 await f.audio.destroy();
});


test('audition waits for an outstanding native suspend before resuming',async()=>{
 const f=fixture({effectsEnabled:true},{deferTransitions:true});
 const first=f.audio.unlock();f.context.settle();assert.equal(await first,true);
 f.audio.setActive(false);assert.equal(f.context.suspendCalls,1);
 const preview=f.audio.preview('effects');
 assert.equal(f.context.resumeCalls,1);
 f.context.settle();await flush();
 assert.equal(f.context.resumeCalls,2);
 f.context.settle();assert.equal(await preview,true);
 assert.equal(f.audio.getState().previewMode,'effects');
 f.audio.cancelPreview();f.context.settle();await flush();
 assert.equal(f.audio.getState().running,false);
 await f.audio.destroy();
});

test('replacing a preview never fires the stale completion or leaves old voices',async()=>{
 const f=fixture();f.audio.setActive(false);let ended=0;
 assert.equal(await f.audio.preview('music',()=>ended++),true);
 const old=[...f.context.sources];
 assert.equal(await f.audio.preview('effects',()=>ended+=10),true);
 assert.equal(ended,0);assert.ok(old.every(n=>n.disconnected));
 f.audio.cancelPreview();assert.equal(ended,10);
 await f.audio.destroy();
});


test('published combination classes have distinct original cue scores rather than one bomb sound',async()=>{
 const f=fixture({effectsEnabled:true});await f.audio.unlock();const profiles={};
 for(const cue of ['bomb','straightFlush','jokerBomb']){
   const before=f.context.sources.length,t=f.context.currentTime;
   assert.ok(f.audio.playEffect(cue,{seat:2,count:5}));
   profiles[cue]=f.context.sources.slice(before).map(s=>[s.nodeType,Math.round((s.startTime-t)*1000)]);
   f.context.advance(1);
 }
 assert.notDeepEqual(profiles.bomb,profiles.straightFlush);
 assert.notDeepEqual(profiles.jokerBomb,profiles.straightFlush);
 const before=f.context.sources.length;f.audio.playEffect('play',{count:5,combo:'fullHouse'});
 const plain=f.context.sources.length-before;f.context.advance(.5);
 const next=f.context.sources.length;f.audio.playEffect('play',{count:5,combo:'straight'});
 assert.ok(f.context.sources.length-next>plain);
 await f.audio.destroy();
});


test('music-only users hear a distinct cadence while effect-only users retain normal result cue',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:false});await f.audio.unlock();
 const before=f.context.sources.length;assert.equal(f.audio.finishRound(true),true);
 const result=f.context.sources.slice(before);assert.ok(result.length>=8);
 assert.ok(result.some(n=>n.destination?.destination!==f.context.nodes[0]));
 f.audio.configure({musicEnabled:false});
 assert.ok(result.every(n=>n.disconnected));
 await f.audio.destroy();
 const fx=fixture({effectsEnabled:true});await fx.audio.unlock();
 assert.equal(fx.audio.finishRound(false),true);assert.equal(fx.timers.size,0);
 await fx.audio.destroy();
});


test('selection direction and a range gesture are distinct, bounded; turn handoff is its own short motif',async()=>{
 const f=fixture({effectsEnabled:true});await f.audio.unlock();
 function record(name,details){const before=f.context.sources.length,t=f.context.currentTime;assert.ok(f.audio.playEffect(name,details));const a=f.context.sources.slice(before).map(n=>[n.frequency.events[0]?.value||0,Math.round((n.startTime-t)*1000)]);f.context.advance(.4);return a}
 const pick=record('select',{selected:true,count:1}),drop=record('select',{selected:false,count:1}),sweep=record('select',{selected:true,count:27});
 assert.ok(pick[0][0]>drop[0][0]);
 assert.equal(sweep.length,6);
 assert.ok(sweep.some(v=>v[1]>30));assert.ok(sweep.length<27);
 assert.notDeepEqual(record('yourTurn'),record('hint'));
 await f.audio.destroy();
});


test('deadline-driven scheduler reduces 40-second JS wakeups while keeping every beat in lookahead',async()=>{
 const f=fixture({musicEnabled:true});await f.audio.unlock();let wakes=0;
 while(f.context.currentTime<40){
   const [[id,task]]=[...f.timers.entries()];assert.ok(task);
   f.timers.delete(id);f.context.advance(task.milliseconds/1000);task.callback();wakes++;
 }
 assert.ok(wakes>=245&&wakes<300,'actual timer burst count '+wakes);
 assert.ok(f.context.sources.length>500,'complete score still scheduled');
 const before=f.context.nodes[0].gain.events.length,timer=[...f.timers.keys()][0];
 for(let n=0;n<20;n++){await f.audio.unlock();f.audio.configure({musicVolume:f.audio.settings.musicVolume});f.audio.setActive(true);}
 assert.equal(f.context.nodes[0].gain.events.length,before,'unchanged gesture/configure must not churn the mixer');
 assert.deepEqual([...f.timers.keys()],[timer]);
 await f.audio.destroy();
});


test('audio-route loss latches silence through native/visibility resume until explicit restoration',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true});await f.audio.unlock();f.audio.playEffect('win');
 f.window.emit('guandan-audio-route-lost');
 assert.equal(f.audio.getState().outputAvailable,false);
 assert.equal(f.timers.size,0);assert.ok(f.context.sources.every(n=>n.disconnected));
 f.window.emit('guandan-pause');f.window.emit('guandan-resume');await flush();
 assert.equal(await f.audio.unlock(),false,'ordinary card gesture cannot unexpectedly use speaker');
 assert.equal(await f.audio.preview('music'),false);
 assert.equal(f.audio.settings.musicEnabled,true);
 f.audio.restoreOutput();await flush();assert.equal(f.audio.getState().running,true);
 assert.equal(f.timers.size,1);await f.audio.destroy();
});


test('quiet table suppresses only routine nonhuman actions; own, turn and major cues remain',async()=>{
 const f=fixture({effectsEnabled:true,quietTable:true});await f.audio.unlock();
 assert.equal(f.audio.playEffect('play',{seat:2,count:3}),false);
 assert.equal(f.audio.playEffect('pass',{seat:1}),false);
 assert.equal(f.audio.playEffect('play',{seat:0,count:3}),true);
 assert.equal(f.audio.playEffect('pass',{seat:0}),true);
 assert.equal(f.audio.playEffect('yourTurn'),true);
 assert.equal(f.audio.playEffect('jokerBomb',{seat:3}),true);
 assert.equal(f.audio.settings.quietTable,true);
 f.audio.configure({quietTable:false});f.context.advance(.5);
 assert.equal(f.audio.playEffect('play',{seat:2}),true);
 await f.audio.destroy();
});

test('local soundtrack coalesces pending play, reports decode failure, and rejects stale media',async()=>{
 const {createLocalMusic}=await import('../audio.js'),players=[];
 class Media {
   constructor(){players.push(this);this.paused=true;this.queue=[];this.plays=0;}
   play(){this.plays++;return new Promise((ok,bad)=>this.queue.push({ok,bad}));}
   pause(){this.paused=true;}removeAttribute(){}load(){}
 }
 const local=createLocalMusic({Audio:Media,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}}});
 assert.ok(local.select({name:'a.mp3',type:'audio/mpeg',size:50}));
 const first=local.sync({musicEnabled:true,isActive:true}),second=local.sync();
 assert.equal(first,second);assert.equal(players[0].plays,1);
 players[0].queue[0].bad({name:'NotSupportedError'});assert.equal(await first,false);
 assert.equal(local.getState().error,'NotSupportedError');
 const next=local.sync();players[0].paused=false;players[0].queue[1].ok();assert.equal(await next,true);
 assert.equal(await local.sync(),true);assert.equal(players[0].plays,2);
 local.sync({isActive:false});const pending=local.sync({isActive:true});local.clear();
 players[0].queue[2].ok();assert.equal(await pending,false);assert.equal(players[0].paused,true);
});


test('an ordinary dialog close does not undo a music-only settlement fader',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:false});await f.audio.unlock();
 f.audio.finishRound(true);const gain=f.context.nodes[0].destination.gain,events=gain.events.length;
 f.audio.cancelPreview();assert.equal(gain.events.length,events);
 f.audio.configure({musicVolume:.4});assert.equal(gain.events.length,events);
 f.audio.setActive(false);await flush();assert.equal(gain.value,1);
 await f.audio.destroy();
});


test('unrelated route changes in the default muted state need not nag or lock future opt-in',async()=>{
 const f=fixture();f.audio.setActive(false);f.window.emit('guandan-audio-route-lost');
 assert.equal(f.audio.getState().outputAvailable,true);assert.equal(f.contexts.length,0);
 assert.equal(await f.audio.preview('music'),true);await f.audio.destroy();
});


test('R115 new hand terminates old result and effect voices but keeps the ambient music scheduler',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true});await f.audio.unlock();
 const ambience=[...f.context.sources],clock=[...f.timers.keys()][0];
 assert.ok(f.audio.finishRound(true));const tail=f.context.sources.slice(ambience.length);
 assert.ok(tail.some(n=>n.stopTime>f.context.currentTime+.5));
 assert.ok(f.audio.beginRound());
 assert.ok(tail.every(n=>n.disconnected));
 assert.ok(ambience.every(n=>!n.disconnected));
 assert.deepEqual([...f.timers.keys()],[clock]);assert.equal(f.audio.getState().musicPlaying,true);
 assert.ok(f.audio.playEffect('deal'));await f.audio.destroy();
});


test('R117 a permanently closed graph is replaced only on explicit eligible unlock',async()=>{
 const f=fixture({musicEnabled:true,effectsEnabled:true});await f.audio.unlock();
 const old=f.context;await old.close();old.emit('statechange');
 assert.equal(f.contexts.length,1);assert.equal(f.timers.size,0);
 f.audio.setActive(false);f.audio.setActive(true);
 assert.equal(f.contexts.length,1);
 assert.equal(await f.audio.unlock(),true);
 assert.equal(f.contexts.length,2);assert.equal(old.listenerCount(),0);
 assert.ok(old.nodes.every(n=>n.disconnected));
 assert.equal(f.audio.settings.effectsEnabled,true);assert.equal(f.timers.size,1);
 old.emit('statechange');assert.equal(f.timers.size,1);
 await f.audio.destroy();
});

test('R117 delayed stale resume resolution cannot cancel or replace the new context clock',async()=>{
 const f=fixture({musicEnabled:true},{deferTransitions:true});
 const obsolete=f.audio.unlock(),old=f.context;await old.close();
 const fresh=f.audio.unlock();assert.equal(f.contexts.length,2);
 const latest=f.contexts[1];latest.settle();assert.equal(await fresh,true);
 old.settle();assert.equal(await obsolete,false);await flush();
 assert.equal(f.timers.size,1);assert.equal(f.audio.getState().running,true);
 await f.audio.destroy();
});
