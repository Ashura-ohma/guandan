const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{
 const {createGame,chooseMove,play,pass}=await import('../engine.js');let final;
 for(let seed=1;seed<35&&!final;seed++){
   const state=createGame({seed,level:2});for(let i=0;i<200&&!state.result;i++){
    const before=structuredClone(state),seat=state.turn,m=chooseMove(state,seat);
    if(m)play(state,seat,m.ids,m.combo);else pass(state,seat);
    if(state.result&&seat===0&&m){final={state:before,move:m};break}
   }
 }
 assert.ok(final);
 const browser=await chromium.launch();try{
  const results=[];
  async function setup({settings={},game=null,pauseOnMotion=false,slowMotion=false}={}){
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(6000);
    await page.addInitScript(({settings,game,pauseOnMotion,slowMotion})=>{
      localStorage.setItem('guandan-settings',JSON.stringify(settings));
      if(game)localStorage.setItem('guandan-game',JSON.stringify({state:game,mode:'classic',roundSaved:false}));
      const Context=window.AudioContext;window.audits=[];
      window.AudioContext=class extends Context{
       constructor(opts){super(opts);this.log=[];window.audits.push(this);}
       init(n,label){
        const row={label,start:null,stop:null,ended:false};
        this.log.push(row);const start=n.start.bind(n),stop=n.stop.bind(n);
        n.start=(...args)=>{row.start=args[0];return start(...args)};
        n.stop=(...args)=>{row.stop=args.length?args[0]:this.currentTime;return stop(...args)};
        n.addEventListener('ended',()=>row.ended=true);return n;
       }
       createOscillator(){return this.init(super.createOscillator(),'osc')}
       createBufferSource(){return this.init(super.createBufferSource(),'buffer')}
      };
      window.auditAnims=[];const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const a=animate.apply(this,args);if(slowMotion)a.playbackRate=.25;window.auditAnims.push({a,target:this.className});
        if(pauseOnMotion&&String(this.className).includes('hand-row')){
          queueMicrotask(()=>window.dispatchEvent(new Event('guandan-pause')));
        }
        return a;
      }
    },{settings,game,pauseOnMotion,slowMotion});
    await page.goto(origin);return page;
  }
  // A user gesture resumes an externally suspended native context, but the
  // action cue is scheduled before resume resolves. Check that rules still move.
  if(!process.env.QA_CASE||process.env.QA_CASE==='resuming-play-cue'){
   const p=await setup({settings:{effectsEnabled:true,musicEnabled:false,speed:'slow'}});
   await p.locator('[data-mode=classic]').tap();await p.waitForFunction(()=>audits[0]?.state==='running'&&audits[0].log.length>0);
   await p.locator('#hint').tap();await p.waitForTimeout(450);
   assert.equal(await p.locator('#play').isEnabled(),true);
   const before=await p.evaluate(async()=>{await audits[0].suspend();return {sources:audits[0].log.length,move:JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber}});
   await p.locator('#play').tap();await p.waitForFunction(()=>audits[0].state==='running');await p.waitForTimeout(150);
   const after=await p.evaluate(()=>({sources:audits[0].log.length,move:JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber}));
   results.push({case:'resuming-play-cue',before,after,defect:after.move>before.move&&after.sources===before.sources});
   await p.close();
  }
  // Actual animation objects observed after a simulated Android pause occurs
  // inside the first deal frame. Existing WAAPI animations should stop.
  if(!process.env.QA_CASE||process.env.QA_CASE==='pause-inflight-animation'){
   const p=await setup({pauseOnMotion:true});
   await p.locator('[data-mode=classic]').tap();
   const motion=await p.evaluate(()=>auditAnims.filter(x=>String(x.target).includes('hand-row')).map(x=>({state:x.a.playState,duration:x.a.effect.getTiming().duration,current:x.a.currentTime})));
   assert.ok(motion.length>0,'must observe real deal animations');results.push({case:'pause-inflight-animation',motion,defect:motion.some(x=>x.state==='running')});
   await p.close();
  }
  // Audio-only settlement, immediately next-round, track known sources left
  // scheduled across separate round identity (no guessing based on screenshots).
  if(!process.env.QA_CASE||process.env.QA_CASE==='old-result-tail-into-new-round'){
   const p=await setup({settings:{effectsEnabled:true,musicEnabled:false,speed:'slow'},game:final.state});
   await p.locator('#resume-table').tap();await p.waitForFunction(()=>audits[0]?.state==='running');
   await p.locator('#expand-hand').tap();for(const id of final.move.ids)await p.locator('#picker-grid [data-card="'+id+'"]').tap();
   await p.locator('#picker-done').tap();await p.locator('#play').tap();await p.locator('#next-round').waitFor({state:'visible'});
   await p.evaluate(()=>window.oldResult=audits[0].log.map((r,index)=>({index,...r})).filter(r=>r.start!=null&&r.stop>audits[0].currentTime+.25));
   await p.locator('#next-round').tap();
   const data=await p.evaluate(()=>{
    const c=audits[0],eligible=oldResult.filter(r=>r.stop>c.currentTime+.05);
    return {tracked:oldResult.length,eligible:eligible.length,shortened:eligible.filter(r=>c.log[r.index].stop<r.stop-.01).length,stillFuture:eligible.filter(r=>c.log[r.index].stop>c.currentTime+.05&&!c.log[r.index].ended).length,now:c.currentTime};
   });
   assert.ok(data.tracked>0&&data.eligible>0,'test must observe an old cue that would still be scheduled');
   results.push({case:'old-result-tail-into-new-round',...data,defect:data.stillFuture>0||data.shortened===0});
   await p.close();
  }
  // Persisted volume zero is a legitimate setting, not an unsupported audio
  // device. Verify what the actual UI tells a user when toggling music on.
  if(!process.env.QA_CASE||process.env.QA_CASE==='zero-volume-switch-copy'){
   const p=await setup({settings:{effectsEnabled:false,musicEnabled:false,musicVolume:0}});
   await p.locator('[data-mode=classic]').tap();await p.locator('#music').tap();
   const text=await p.locator('#toast').textContent();
   results.push({case:'zero-volume-switch-copy',text,contexts:await p.evaluate(()=>audits.length),defect:text.includes('无法播放')});
   await p.close();
  }
  // Real AudioContext close, then explicit unlock; controller should recover
  // rather than treating all remaining user gestures as permanently blocked.
  if(!process.env.QA_CASE||process.env.QA_CASE==='closed-context-recovery'){
   const p=await setup();
   const report=await p.evaluate(async()=>{
     const {createGameAudio}=await import('./audio.js');const audio=createGameAudio({musicEnabled:true});
     const first=await audio.unlock();await audits[0].close();
     const second=await audio.unlock();const count=audits.length;
     await audio.destroy();return{first,second,count};
   });
   results.push({case:'closed-context-recovery',...report,defect:report.first&&!report.second});
   await p.close();
  }
  // Motion preference can change while running (accessibility setting).
  if(!process.env.QA_CASE||process.env.QA_CASE==='changed-reduced-motion'){
   const p=await setup({slowMotion:true});await p.locator('[data-mode=classic]').tap();
   assert.ok(await p.evaluate(()=>auditAnims.some(x=>x.a.playState==='running')),'fixture needs an actual active motion');
   await p.emulateMedia({reducedMotion:'reduce'});
   // MediaQueryList change is dispatched asynchronously by Chromium. Wait
   // a few frames while the deliberately slowed actual animation is still
   // active in an unfixed candidate.
   await p.waitForTimeout(80);
   const motion=await p.evaluate(()=>auditAnims.map(x=>({state:x.a.playState,target:x.target})));
   results.push({case:'changed-reduced-motion',motion,defect:motion.some(x=>x.state==='running')});await p.close();
  }
  // Changing an unrelated setting in the lobby should not open audio
  // hardware merely because a previous game remembered enabled music.
  if(!process.env.QA_CASE||process.env.QA_CASE==='unrelated-lobby-toggle-opens-audio-hardware'){
   const p=await setup({settings:{musicEnabled:true,effectsEnabled:false}});
   await p.locator('#settings').tap();
   assert.equal(await p.evaluate(()=>audits.length),0);
   await p.locator('#coach-toggle').tap();
   await p.waitForTimeout(180);
   const data=await p.evaluate(()=>({contexts:audits.length,state:audits[0]?.state||null,sources:audits[0]?.log.length||0}));
   await p.locator('#modal-close').tap();await p.locator('[data-mode=classic]').tap();
   await p.waitForFunction(()=>audits[0]?.state==='running'&&audits[0].log.length>0);
   const entrySound=await p.evaluate(()=>audits[0].state==='running'&&audits[0].log.length>0);
   results.push({case:'unrelated-lobby-toggle-opens-audio-hardware',...data,entrySound,defect:data.contexts>0||!entrySound});
   await p.close();
  }
  // Latency-injected real Context resume; selecting then opening settings is
  // a later UI action. A cue from the old table gesture must be dropped.
  if(!process.env.QA_CASE||process.env.QA_CASE==='stale-select-cue-into-settings'){
   const p=await setup({settings:{effectsEnabled:true,musicEnabled:false}});
   await p.locator('[data-mode=classic]').tap();
   await p.waitForFunction(()=>audits[0]?.state==='running'&&audits[0].log.length>0);
   await p.waitForTimeout(500);
   const before=await p.evaluate(async()=>{
     const c=audits[0],realResume=c.resume.bind(c);
     await c.suspend();
     c.resume=()=>new Promise((resolve,reject)=>setTimeout(()=>realResume().then(resolve,reject),280));
     return c.log.length;
   });
   // Two actual user controls; the first callback is deliberately queued.
   await p.locator('#hand [data-card]').first().tap({position:{x:5,y:11}});
   await p.locator('#game-settings').tap();
   assert.ok(await p.evaluate(()=>document.querySelector('#modal').open&&audits[0].state==='suspended'),'settings must open before delayed audio resumes');
   await p.waitForFunction(()=>audits[0].state==='running');
   await p.waitForTimeout(50);
   const after=await p.evaluate(()=>({sources:audits[0].log.length,modal:document.querySelector('#modal').open}));
   results.push({case:'stale-select-cue-into-settings',before,...after,defect:after.modal&&after.sources>before});
   await p.close();
  }
  console.log(JSON.stringify(results,null,2));
  if(!process.env.QA_REPORT_ONLY){assert.ok(results.length,'requested audit case ran');assert.ok(results.every(r=>!r.defect),'audio regression remains')}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
