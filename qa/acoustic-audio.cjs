/* R28 real Chromium acoustic model acceptance. Render the production module
 * from the exact static Android assets. No recorded or external media used. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage();page.setDefaultTimeout(8000);
 await page.goto(origin);
 const evidence=await page.evaluate(async()=>{
   const {createGameAudio}=await import('./audio.js');
   const sr=24000,end=22,length=end*sr,context=new OfflineAudioContext(2,length,sr);
   const buffers=[],grains=[],timers=new Map();let timerId=0;
   class Bridge{
     state='suspended';get currentTime(){return context.currentTime;}
     get sampleRate(){return sr;}get destination(){return context.destination;}
     async resume(){this.state='running';}async suspend(){this.state='suspended';}
     async close(){this.state='closed';}
     createBuffer(...args){const b=context.createBuffer(...args);buffers.push({time:this.currentTime,b});return b;}
     createBufferSource(){const n=context.createBufferSource(),start=n.start.bind(n);
       n.start=(...args)=>{if(n.buffer?.duration<.7)grains.push({time:args[0],offset:args[1]||0,duration:n.buffer.duration});return start(...args)};return n;}
   }
   for(const method of ['createGain','createOscillator','createBiquadFilter','createStereoPanner'])Bridge.prototype[method]=(...args)=>context[method](...args);
   const audio=createGameAudio({musicEnabled:true,effectsEnabled:true,musicVolume:.28,effectsVolume:.55},{
      AudioContext:Bridge,document:null,window:null,setTimeout:fn=>{timers.set(++timerId,fn);return timerId},clearTimeout:id=>timers.delete(id)
   });
   audio.setScene('opening');await audio.unlock();
   let paused=context.suspend(.04);
   const rendering=context.startRendering();
   for(let tick=1;tick<end*25;tick++){
     await paused;
     if(tick===25)audio.playEffect('deal');
     if(tick===50||tick===65||tick===80)audio.playEffect('play',{seat:1,count:4});
     if(tick===100)audio.setScene('table');
     if(tick===220)audio.setScene('endgame');
     if(tick===540)audio.setActive(false);
     const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn());
     if(tick+1<end*25)paused=context.suspend((tick+1)*.04);
     await context.resume();
   }
   const pcm=await rendering,left=pcm.getChannelData(0),right=pcm.getChannelData(1);
   let peak=0,sum=0,tail=0,finite=true;
   for(let i=0;i<pcm.length;i++)for(const ch of [left,right]){const x=ch[i];peak=Math.max(peak,Math.abs(x));sum+=x*x;if(i>Math.round(21.75*sr))tail=Math.max(tail,Math.abs(x));finite&&=Number.isFinite(x)}
   const bank=buffers.filter(x=>x.b.length===23040&&x.b.sampleRate===24000);
   const pitch=note=>440*2**((note-69)/12);
   function power(data,hz,start,sec){
     const count=Math.round(sec*sr),from=Math.round(start*sr);
     let x=0,y=0;
     for(let j=0;j<count;j++){const sample=data[from+j]*(.5-.5*Math.cos(2*Math.PI*j/(count-1))),phase=2*Math.PI*hz*j/sr;x+=sample*Math.cos(phase);y+=sample*Math.sin(phase)}
     return x*x+y*y;
   }
   // First key F#3 is the harmony pluck. Measuring the second/third/fifth
   // relative to the fundamental demonstrates a material acoustic spectrum
   // and its time-varying harmonic decay, not just new settings or tempo.
   function partialRatios(data,note,from){
     const f=pitch(note),base=power(data,f*1.00026,from,.06);
     return [2,3,5].map(h=>power(data,h*f*(1+.00026*h*h),from,.06)/base);
   }
   const first=bank[0]?.b.getChannelData(0);
   const early=first?partialRatios(first,54,.03):[];
   const late=first?partialRatios(first,54,.31):[];
   function rms(data,start,seconds){const z=data.subarray(Math.round(start*sr),Math.round((start+seconds)*sr));return Math.sqrt(z.reduce((p,v)=>p+v*v,0)/z.length);}
   // A bamboo note sustains while the silk transient naturally darkens.
   const slowAttacks=bank.map(x=>x.b.getChannelData(0)).filter(d=>rms(d,0,.008)<rms(d,.08,.04)*.28);
   const uniqueGrains=[...new Set(grains.filter(x=>x.offset>0).map(x=>Math.round(x.offset*1000)))].sort((a,b)=>a-b);
   const report={bankAllocated:bank.length,cacheEntries:audio.getState().cachedTones,bankAllFinite:bank.every(x=>x.b.getChannelData(0).every(Number.isFinite)),early,late,slowAttacks:slowAttacks.length,distinctGrainOffsetsMs:uniqueGrains,peak,rmsDbfs:10*Math.log10(sum/(pcm.length*2)),tail,finite};
   await audio.destroy();report.cacheAfterDestroy=audio.getState().cachedTones;
   return report;
 });
 console.log(JSON.stringify(evidence,null,2));
 assert.ok(evidence.bankAllocated>=15&&evidence.cacheEntries<=24,'actual acoustic buffer bank present and bounded');
 assert.equal(evidence.bankAllFinite,true);
 assert.ok(evidence.early[0]>.07,'second harmonic must be audible in pluck excitation');
 assert.ok(evidence.early[1]>.02,'third harmonic present');
 assert.ok(evidence.early[2]>evidence.late[2]*8,'upper partial damping over the note');
 assert.ok(evidence.early[0]>evidence.late[0]*2,'body gets warmer through decay');
 assert.ok(evidence.slowAttacks>=2,'several reed notes have gentle attacks');
 assert.ok(evidence.distinctGrainOffsetsMs.length>=6,'paper sample is not repeated at one offset');
 assert.ok(evidence.peak>.015&&evidence.peak<.7&&evidence.finite,'audible-default mix and headroom');
 assert.ok(evidence.rmsDbfs>-48&&evidence.rmsDbfs<-26,'default music safely audible');
 assert.equal(evidence.tail,0,'pause silences full acoustic note tails');
 assert.equal(evidence.cacheAfterDestroy,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
