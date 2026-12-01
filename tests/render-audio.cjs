/* Optional signal QA (not a runtime dependency). Install web-audio-engine 0.13.4
 * in a temporary directory, add its node_modules to NODE_PATH, then:
 * node tests/render-audio.cjs /tmp/guandan-audition.wav
 */
const fs = require('node:fs/promises');
const {strict: assert} = require('node:assert');
const {RenderingAudioContext} = require('web-audio-engine');
async function render(createGameAudio, musicEnabled, fx, end, pauseAt){
  // Drive the real game scheduler against a sample-producing Web Audio
  // implementation; only the lifecycle and virtual wall clock are supplied.
  const engine=new RenderingAudioContext({sampleRate:24000,channels:1,bitDepth:16});
  let id=0;
  const timers=new Map();
  class Bridge {
    state='suspended';
    get currentTime(){ return engine.currentTime; }
    get sampleRate(){return engine.sampleRate;}
    get destination(){return engine.destination;}
    async resume(){this.state='running';}
    async suspend(){this.state='suspended';}
    async close(){this.state='closed';}
  }
  for(const key of ['createGain','createOscillator','createBiquadFilter','createBufferSource','createBuffer']){
    Bridge.prototype[key]=(...args)=>engine[key](...args);
  }
  const audio=createGameAudio({musicEnabled,effectsEnabled:!!fx.length,musicVolume:1,effectsVolume:1},{
    AudioContext:Bridge,document:null,window:null,setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:k=>timers.delete(k),
  });
  assert(await audio.unlock());
  for(let tick=0;tick<Math.round(end*25);tick++){
    if(tick===pauseAt) audio.setActive(false);
    for(const cue of fx.filter(c=>c[0]===tick)) assert(audio.playEffect(cue[1]),cue[1]);
    engine.processTo((tick+1)*.04);
    const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn());
  }
  const data=engine.exportAsAudioData(), samples=data.channelData[0];
  let peak=0,power=0;
  for(const s of samples){assert(Number.isFinite(s));peak=Math.max(peak,Math.abs(s));power+=s*s;}
  const ms=power/samples.length;
  assert(ms>1e-6,'signal must exist');assert(peak<1,'clipping at full user volume');
  if(pauseAt!==undefined){
    const tail=samples.subarray(Math.round((pauseAt*.04+.15)*data.sampleRate));
    assert(tail.length>data.sampleRate/2);
    assert(tail.every(s=>Math.abs(s)<1e-6),'background pause must silence queued music and effect tails');
  } else if(musicEnabled && end>=40) {
    for(let n=0;n<16;n++) {
      const start=n*2.5*data.sampleRate;
      let energy=0; for(const sample of samples.subarray(start,start+2.5*data.sampleRate)) energy+=sample*sample;
      assert(energy/(2.5*data.sampleRate)>1e-5,'empty score bar '+(n+1));
    }
  }
  assert.equal(audio.getState().error,null);
  await audio.destroy();
  return {peak, rmsDbfs:10*Math.log10(ms), samples:samples.length, wav:async()=>Buffer.from(await engine.encodeAudioData(data))};
}
(async()=>{
  const {createGameAudio}=await import('../audio.js');
  const variants=[
    ['score',true,[],41],
    ['table',true,[[4,'deal'],[44,'select'],[50,'play'],[76,'pass'],[110,'bomb'],[168,'win'],[252,'lose']],41],
    ['pause',true,[[45,'win']],3,50],
    ['all-cues',true,['select','deal','play','pass','bomb','win','lose','error'].map(name=>[12,name]),2],
    ...['select','deal','play','pass','bomb','win','lose','error'].map(name=>[name,false,[[1,name]],2]),
  ];
  for (const [label,music,fx,end,pauseAt] of variants) {
    const {peak,rmsDbfs,samples,wav}=await render(createGameAudio,music,fx,end,pauseAt);
    console.log(JSON.stringify({label,peak:+peak.toFixed(5),rmsDbfs:+rmsDbfs.toFixed(2),samples}));
    if(label==='table' && process.argv[2]) await fs.writeFile(process.argv[2],await wav());
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
