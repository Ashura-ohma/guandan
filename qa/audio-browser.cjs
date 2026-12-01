/* Actual Chromium Web Audio tests for packaged source. Run with Playwright
 * and prepared Android static assets served at QA_ORIGIN (or 8765).
 * QA_AUDIO_WAV optionally saves the recording; nothing is shipped.
 */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    // Native context, observed only; no fake oscillator, mixer or scheduler.
    const RealContext=window.AudioContext;
    window.audioProbe=[];
    window.AudioContext=class extends RealContext{constructor(opts){super(opts);this.paperSources=0;window.audioProbe.push(this)}createBufferSource(){this.paperSources++;return super.createBufferSource()}};
  });
  await page.goto(origin);
  assert.equal(await page.evaluate(()=>audioProbe.length),0);
  await page.locator('[data-mode=classic]').tap();
  assert.equal(await page.evaluate(()=>audioProbe.length),0,'silent table never opens audio hardware');
  await page.locator('#music').tap();
  await page.waitForFunction(()=>audioProbe.length===1&&audioProbe[0].state==='running');
  await page.locator('#game-settings').tap();
 await page.locator('#settings-jump-audio').tap();
  await page.locator('#sound').tap();
  await page.locator('#modal-close').tap();
  await page.locator('#hint').tap();
  await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
  await page.waitForFunction(()=>audioProbe[0].state==='suspended');
  await page.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));
  await page.waitForFunction(()=>audioProbe[0].state==='running');
  await page.locator('#home').tap();
  await page.waitForFunction(()=>audioProbe[0].state==='suspended');
  assert.equal(await page.evaluate(()=>audioProbe.length),1);
  assert.deepEqual(errors,[]);
  // Previously opted-in FX, music off: opening still must be silent until an
  // actual gesture; the first deal cue survives asynchronous AudioContext unlock.
  await page.addInitScript(()=>{localStorage.setItem('guandan-settings',JSON.stringify({effectsEnabled:true,musicEnabled:false}));localStorage.removeItem('guandan-game')});
  await page.reload();
  assert.equal(await page.evaluate(()=>audioProbe.length),0,'no startup hardware unlock from saved preference');
  await page.locator('[data-mode=classic]').tap();
  await page.waitForFunction(()=>audioProbe[0]?.state==='running'&&audioProbe[0].paperSources>=4);
  await page.locator('#home').tap();
  await page.waitForFunction(()=>audioProbe[0].state==='suspended');
  console.log('actual entry point: mute defaults, gesture unlock, hint, Android pause/resume, lobby suspend and first opted-in deal PASS');

  const results=await page.evaluate(async ({wav})=>{
    const {createGameAudio}=await import('./audio.js');
    const rendered=[];
    async function pcm({label,seconds,scene='table',changes=[],cues=[],music=true,max=1,pauseAt=null}){
      const sr=24000, length=Math.round(sr*seconds), ctx=new OfflineAudioContext(2,length,sr);
      const timers=new Map();let id=0;
      class Bridge{
        state='suspended';
        get currentTime(){return ctx.currentTime;}
        get sampleRate(){return sr;}
        get destination(){return ctx.destination;}
        async resume(){this.state='running';}
        async suspend(){this.state='suspended';}
        async close(){this.state='closed';}
      }
      for(const k of ['createGain','createOscillator','createBiquadFilter','createBufferSource','createBuffer','createStereoPanner'])Bridge.prototype[k]=(...a)=>ctx[k](...a);
      const audio=createGameAudio({musicEnabled:music,effectsEnabled:cues.length>0,musicVolume:max,effectsVolume:1},{
        AudioContext:Bridge,document:null,window:null,setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:k=>timers.delete(k)
      });
      audio.setScene(scene);
      if(!await audio.unlock())throw new Error(label+': offline context unlock failure');
      // Suspending the REAL offline render every 40 ms lets the production
      // scheduler deliver a continuous 180 ms look-ahead to Chromium.
      const count=Math.floor(seconds/.04);
      let wait=ctx.suspend(.04);
      const run=ctx.startRendering();
      for(let tick=1;tick<count;tick++){
        await wait;
        const change=changes.find(x=>x[0]===tick);if(change)audio.setScene(change[1]);
        if(pauseAt===tick)audio.setActive(false);
        for(const [t,name,detail] of cues)if(t===tick&&!audio.playEffect(name,detail))throw Error(label+': cue rejected '+name);
        const callbacks=[...timers.values()];timers.clear();callbacks.forEach(f=>f());
        if(tick+1<count)wait=ctx.suspend((tick+1)*.04);
        await ctx.resume();
      }
      const b=await run,channels=[b.getChannelData(0),b.getChannelData(1)];
      let peak=0,energy=0,steps=0,delta=0,tailPeak=0,l=0,r=0;
      for(let i=0;i<b.length;i++){
        l+=channels[0][i]**2;r+=channels[1][i]**2;
        for(const a of channels){const v=a[i];if(!Number.isFinite(v))throw Error(label+': invalid sample');peak=Math.max(Math.abs(v),peak);energy+=v*v;steps++;if(i>0)delta=Math.max(delta,Math.abs(a[i]-a[i-1]));if(pauseAt!==null&&i>Math.ceil((pauseAt*.04+.18)*sr))tailPeak=Math.max(tailPeak,Math.abs(v));}
      }
      const summary={label,peak:+peak.toFixed(6),rmsDbfs:+(10*Math.log10(energy/steps)).toFixed(3),maxSampleDelta:+delta.toFixed(6),leftRightDb:+(10*Math.log10(l/r)).toFixed(3),tailPeak};
      if(audio.getState().error)throw Error(label+': '+audio.getState().error);
      await audio.destroy();
      if(wav&&label==='adaptive'){
        const bytes=new Uint8Array(44+b.length*4),v=new DataView(bytes.buffer);const tag=(offset,s)=>[...s].forEach((c,i)=>bytes[offset+i]=c.charCodeAt(0));
        tag(0,'RIFF');v.setUint32(4,bytes.length-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,sr,true);v.setUint32(28,sr*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,b.length*4,true);
        for(let i=0;i<b.length;i++)for(let ch=0;ch<2;ch++)v.setInt16(44+i*4+ch*2,Math.round(Math.max(-1,Math.min(1,channels[ch][i]))*32767),true);
        let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));summary.wav=btoa(binary);
      }
      rendered.push(summary);
    }
    await pcm({label:'opening',seconds:10,scene:'opening'});
    await pcm({label:'endgame',seconds:10,scene:'endgame'});
    await pcm({label:'settled',seconds:10,scene:'settled'});
    await pcm({label:'adaptive',seconds:41,scene:'opening',changes:[[250,'table'],[500,'endgame'],[750,'settled']],cues:[[3,'deal'],[45,'select'],[90,'play',{seat:1,count:1}],[250,'pairExchange',{seat:2}],[440,'hint'],[520,'bomb',{seat:3,count:6}],[575,'lead'],[625,'pass',{seat:1}],[750,'win']]});
    await pcm({label:'left-card',seconds:2,music:false,cues:[[4,'play',{seat:1,count:1}]]});
    await pcm({label:'right-card',seconds:2,music:false,cues:[[4,'play',{seat:3,count:1}]]});
    await pcm({label:'pile-card',seconds:2,music:false,cues:[[4,'play',{seat:0,count:7}]]});
    await pcm({label:'paused',seconds:3,cues:[[45,'win']],pauseAt:50});
    await pcm({label:'all-cues',seconds:3,cues:['select','deal','play','pass','bomb','win','lose','error','pairExchange','lead','hint'].map(n=>[12,n])});
    return rendered;
  },{wav:!!process.env.QA_AUDIO_WAV});
  const byLabel=Object.fromEntries(results.map(r=>[r.label,r]));
  for(const r of results){
    assert.ok(r.peak>0.004&&r.peak<.94,r.label+' silence or clipping: '+r.peak);
    assert.ok(r.maxSampleDelta<.6,r.label+' large sample discontinuity');
    if(r.wav){fs.writeFileSync(process.env.QA_AUDIO_WAV,Buffer.from(r.wav,'base64'));delete r.wav;}
    console.log(JSON.stringify(r));
  }
  assert.ok(byLabel.endgame.rmsDbfs>byLabel.opening.rmsDbfs+1.3,'score scene must materially change mix');
  assert.ok(byLabel.endgame.rmsDbfs>byLabel.settled.rmsDbfs+2,'settled must rest');
  assert.ok(byLabel['left-card'].leftRightDb>2&&byLabel['right-card'].leftRightDb<-2,'pan direction');
  assert.ok(byLabel['pile-card'].rmsDbfs>byLabel['left-card'].rmsDbfs+.2,'large play should have more body');
  assert.ok(byLabel.paused.tailPeak<1e-6,'pause must silence queued music and cues');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

