/* R63–70: actual packaged entry controls and native Chromium PCM. No fake
 * oscillator nodes; offline rendering supplies only the virtual clock. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const Real=window.AudioContext;
  window.premiumProbe=[];
  window.AudioContext=class extends Real{
    constructor(opts){super(opts);this.sources=0;premiumProbe.push(this)}
    createBufferSource(){this.sources++;return super.createBufferSource()}
    createOscillator(){this.sources++;return super.createOscillator()}
  };
 });
 await page.goto(origin);
 await page.locator('#settings').tap();
 await page.locator('#settings-jump-audio').tap();
 await page.locator('#music-preview').tap();
 await page.waitForFunction(()=>premiumProbe[0]?.state==='running'&&premiumProbe[0].sources>0);
 assert.match(await page.locator('#music-toggle').getAttribute('aria-pressed'),/^false$/);
 assert.match(await page.locator('#sound').getAttribute('aria-pressed'),/^false$/);
 await page.locator('#effects-preview').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='suspended');
 const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-settings')||'{}'));
 assert.notEqual(initial.musicEnabled,true);assert.notEqual(initial.effectsEnabled,true);
 await page.locator('#music-preview').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='running');
 await page.locator('#modal-close').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='suspended');
 assert.equal(await page.evaluate(()=>premiumProbe.length),1);
 console.log('R63/R64 actual lobby audition remains optional, switches unchanged, replacement/close suspend PASS');
 await page.locator('[data-mode=classic]').tap();
 await page.locator('#music').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='running');
 await page.locator('#game-settings').tap();
 await page.locator('#settings-jump-audio').tap();
 await page.locator('#sound').tap();
 await page.locator('#quiet-table').tap();
 assert.equal(await page.locator('#quiet-table').getAttribute('aria-pressed'),'true');
 await page.locator('#modal-close').tap();
 await page.evaluate(()=>window.dispatchEvent(new Event('guandan-audio-route-lost')));
 await page.waitForFunction(()=>premiumProbe[0].state==='suspended');
 assert.match(await page.locator('#music').textContent(),/暂停/);
 await page.evaluate(()=>{window.dispatchEvent(new Event('guandan-pause'));window.dispatchEvent(new Event('guandan-resume'))});
 await page.locator('#hand [data-card]').first().tap({position:{x:5,y:11}});
 assert.equal(await page.locator('#hand [data-card]').first().getAttribute('aria-pressed'),'true');
 await page.waitForTimeout(170);
 assert.equal(await page.evaluate(()=>premiumProbe[0].state),'suspended');
 await page.locator('#music').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='running');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-settings')));
 assert.equal(saved.musicEnabled,true);assert.equal(saved.effectsEnabled,true);assert.equal(saved.quietTable,true);
 assert.deepEqual(errors,[]);
 console.log('R69/R70 route-loss stays silent through ordinary gesture and native pause/resume; explicit restore and quiet-table persistence PASS');
 await page.locator('#home').tap();
 await page.waitForFunction(()=>premiumProbe[0].state==='suspended');
 const reports=await page.evaluate(async()=>{
  const {createGameAudio}=await import('./audio.js');
  const out=[];
  async function render(label,{seconds=2,music=false,fx=true,cues=[],cadence=null,quiet=false,deadlines=false}={}){
   const sr=24000,ctx=new OfflineAudioContext(1,seconds*sr,sr),timers=new Map();let id=0,wakes=0,scheduled=0;
   class Bridge{
    state='suspended';get currentTime(){return ctx.currentTime;}get sampleRate(){return sr;}get destination(){return ctx.destination;}
    async resume(){this.state='running';}async suspend(){this.state='suspended';}async close(){this.state='closed';}
   }
   for(const method of ['createGain','createOscillator','createBiquadFilter','createBufferSource','createBuffer','createStereoPanner'])Bridge.prototype[method]=(...a)=>ctx[method](...a);
   const audio=createGameAudio({musicEnabled:music,effectsEnabled:fx,quietTable:quiet,musicVolume:1,effectsVolume:1},{
    AudioContext:Bridge,document:null,window:null,setTimeout:(fn,delay)=>{timers.set(++id,{fn,due:ctx.currentTime+delay/1000});return id},clearTimeout:k=>timers.delete(k)
   });
   await audio.unlock();let hold=ctx.suspend(.04);const rendered=ctx.startRendering();const cueResults=[];
   for(let tick=1;tick<seconds*25;tick++){
    await hold;
    for(const [t,name,details] of cues)if(t===tick)cueResults.push(audio.playEffect(name,details));
    if(cadence!==null&&tick===15)cueResults.push(audio.finishRound(cadence));
    for(const [key,task] of [...timers])if(!deadlines||task.due<=ctx.currentTime+.006){timers.delete(key);wakes++;task.fn()}
    if(tick+1<seconds*25)hold=ctx.suspend((tick+1)*.04);
    await ctx.resume();
   }
   const data=(await rendered).getChannelData(0);
   let peak=0,energy=0,derivative=0,late=0,finite=true;
   for(let n=0;n<data.length;n++){
    const v=data[n];finite&&=Number.isFinite(v);peak=Math.max(peak,Math.abs(v));energy+=v*v;
    if(n>0)derivative+=(v-data[n-1])**2;if(n>sr*.44)late+=v*v;
   }
   const bands=[];if(seconds>=40)for(let i=0;i<16;i++){const bar=data.subarray(i*60000,(i+1)*60000);bands.push(bar.reduce((acc,v)=>acc+v*v,0)/bar.length)}
   out.push({label,peak,energy,derivativeRatio:energy?derivative/energy:0,lateRatio:energy?late/energy:0,finite,wakes,barMin:bands.length?Math.min(...bands):0,cueResults});
   await audio.destroy();
  }
  const fx=(name,details)=>({cues:[[1,name,details]]});
  await render('bomb',fx('bomb',{count:4}));await render('flush',fx('straightFlush',{count:5}));await render('joker',fx('jokerBomb',{count:4}));
  await render('select',fx('select',{selected:true}));await render('deselect',fx('select',{selected:false}));await render('sweep',fx('select',{selected:true,count:8}));await render('turn',fx('yourTurn'));
  await render('music-alone',{music:true,fx:false,seconds:3});
  await render('music-cadence',{music:true,fx:false,cadence:true,seconds:3});
  await render('deadline',{music:true,fx:false,seconds:40,deadlines:true});
  await render('quiet-opponent',{quiet:true,cues:[[1,'play',{seat:2}],[7,'pass',{seat:1}]]});
  await render('quiet-own',{quiet:true,cues:[[1,'play',{seat:0}],[7,'yourTurn']]});
  return out;
 });
 const by=Object.fromEntries(reports.map(x=>[x.label,x]));
 for(const x of reports){assert.equal(x.finite,true,x.label);assert.ok(x.peak<.94,x.label+' clipping');console.log(JSON.stringify(x))}
 for(const key of ['bomb','flush','joker','select','deselect','sweep','turn','music-alone','music-cadence','deadline','quiet-own'])assert.ok(by[key].peak>.02,key+' actual audio must be present');
 assert.ok(Math.abs(by.bomb.energy-by.flush.energy)>.5);
 assert.ok(Math.abs(by.joker.energy-by.flush.energy)>.5);
 assert.ok(by.select.derivativeRatio>by.deselect.derivativeRatio*1.2);
 assert.ok(by.sweep.energy>by.select.energy);
 assert.ok(by.turn.energy>by.select.energy*.25);
 assert.deepEqual(by['music-cadence'].cueResults,[true]);
 assert.ok(Math.abs(by['music-cadence'].energy-by['music-alone'].energy)>.2);
 assert.ok(by.deadline.wakes>=245&&by.deadline.wakes<300);
 assert.ok(by.deadline.barMin>1e-5,'every bar renders with adaptive deadlines');
 assert.deepEqual(by['quiet-opponent'].cueResults,[false,false]);assert.equal(by['quiet-opponent'].peak,0);
 assert.deepEqual(by['quiet-own'].cueResults,[true,true]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
