/* Actual touch + keyboard across mobile split-window sizes, no forced click or changed CSS. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
const sizes=[['narrow',280,600],['square',360,360],['short-portrait',320,360],['shallow-portrait',320,400],['narrow-landscape',440,330],['short-landscape',600,280],['desktop',1280,720],['tall',412,915]];
const save=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
const selected=p=>p.locator('#hand [aria-pressed=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.card).sort());
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch(),observed=[];try{
 const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',locale:'zh-CN'}),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
 await p.addInitScript(()=>{let n=0x53504c49;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
 await p.goto(origin);await p.locator('#settings').tap();await p.locator('#settings-jump-display').tap();await p.locator('#card-size').selectOption('large');await p.locator('#speed').selectOption('fast');await p.locator('#modal-close').tap();await p.locator('[data-mode=classic]').tap();
 const unchanged=await save(p);await p.locator('#expand-hand').tap();const card=p.locator('#picker-grid [data-card]').first();await card.focus();await p.keyboard.press('Space');await p.locator('#picker-done').tap();const chosen=await selected(p);assert.equal(chosen.length,1);
 const allFailures=[];
 for(const [name,width,height] of sizes){
  await p.setViewportSize({width,height});await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(let i=0;i<3;i++){
   const info=await p.evaluate(()=>{const buttons=['home','game-settings','sort','expand-hand','auto','pass','hint','play'].map(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {id,x:r.x,y:r.y,right:r.right,bottom:r.bottom,hit:!!at&&(e===at||e.contains(at)),fits:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}});return {viewWidth:innerWidth,viewHeight:innerHeight,sort:document.querySelector('#sort').innerText,tableHeight:document.querySelector('.table').getBoundingClientRect().height,buttons,handRows:document.querySelectorAll('#hand .hand-row').length,cardCount:document.querySelectorAll('#hand [data-card]').length,scrollable:document.querySelector('#hand').scrollWidth>document.querySelector('#hand').clientWidth+1}});
   observed.push({name,width,height,...info});if(info.viewWidth!==width||info.viewHeight!==height)allFailures.push(name+' logical viewport inflates beyond available window: '+info.viewWidth+'x'+info.viewHeight);if(info.cardCount!==27)allFailures.push(name+' missing cards');
   for(const result of info.buttons)if(!result.fits||!result.hit)allFailures.push(name+' '+info.sort+' '+result.id);
   await p.screenshot({path:path.join(out,'window-'+name+'-'+i+'.png')});
   if(name==='square'||name==='short-portrait'||name==='shallow-portrait')if(info.sort.includes('点数')||info.sort.includes('花色')){if(info.handRows!==1||!info.scrollable)allFailures.push(name+' short portrait hand must be one scrollable row');if(info.tableHeight<85)allFailures.push(name+' table swallowed by hand height')}
   if(!info.buttons.find(x=>x.id==='sort').hit)break;
   await p.locator('#sort').tap();assert.deepEqual(await selected(p),chosen,'sort/resizing lost selection');
  }
  assert.deepEqual(await save(p),unchanged,'resizing altered persisted game');
 }
 if(allFailures.length){console.error(allFailures);throw Error('split-window geometry failures: '+allFailures.length)}
 await p.setViewportSize({width:390,height:844});
 // Keep the grouped active-trick geometry exercised by the old test, but
 // choose that sorting mode while the player still owns input, before pause.
 const sort=p.locator('#sort');await sort.tap();assert.match(await sort.innerText(),/同点分组/);
 assert.deepEqual(await selected(p),chosen);assert.deepEqual(await save(p),unchanged);
 await p.locator('#play').tap();const after=await save(p);assert.equal(after.state.moveNumber,1);
 await p.locator('#game-settings').tap();await p.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));await p.setViewportSize({width:844,height:390});await p.locator('#modal-close').tap();
 await p.waitForTimeout(1500);assert.deepEqual(await save(p),after,'closing modal while native paused advanced AI');
 await p.setViewportSize({width:600,height:280});await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const pauseLabel=await sort.innerText(),pauseOrder=await p.locator('#hand [data-card]').evaluateAll(es=>es.map(e=>e.dataset.card));
 assert.equal(await sort.isDisabled(),true,'native pause must prohibit sorting');
 const bounds=await sort.boundingBox(),center={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
 assert.ok(await sort.evaluate((e,c)=>{const hit=document.elementFromPoint(c.x,c.y);return hit===e||e.contains(hit)},center),'paused sort must still have a real hit target');
 await p.touchscreen.tap(center.x,center.y);
 // A queued callback captured before native pause must also be harmless.
 await sort.evaluate(e=>e.onclick());await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await sort.innerText(),pauseLabel);assert.deepEqual(await p.locator('#hand [data-card]').evaluateAll(es=>es.map(e=>e.dataset.card)),pauseOrder);
 assert.deepEqual(await save(p),after,'physical touch and stale sort while paused must not mutate the checkpoint');
 assert.equal(await p.locator('#hand').evaluate(e=>e.classList.contains('grouped')),true,'retain original grouped active-trick geometry');
 assert.ok(await p.locator('.seat-play .mini-hand .card').count()>0,'active-trick fixture must render actual played cards');
 const plays=await p.evaluate(()=>{const t=document.querySelector('.table').getBoundingClientRect(),z=document.querySelector('.player-zone').getBoundingClientRect();return [...document.querySelectorAll('.seat-play')].map(e=>{const r=e.getBoundingClientRect();return {id:e.id,bottom:r.bottom,limit:Math.min(t.bottom,z.top)}})});assert.ok(plays.every(x=>x.bottom<=x.limit+1),JSON.stringify(plays));await p.screenshot({path:path.join(out,'window-shallow-active-trick.png')});
 await p.setViewportSize({width:844,height:390});
 await p.evaluate(()=>{window.dispatchEvent(new Event('guandan-resume'));window.dispatchEvent(new Event('guandan-resume'))});await p.waitForFunction(()=>!document.querySelector('#hint').disabled,null,{timeout:15000});const resumed=await save(p);assert.equal(resumed.state.moveNumber,4);assert.deepEqual(resumed.state.history.map(h=>h.seat),[0,1,2,3]);
 assert.equal(await sort.isEnabled(),true,'human sorting must resume after native ownership returns');
 await sort.tap();assert.notEqual(await sort.innerText(),pauseLabel);assert.deepEqual(await save(p),resumed,'resumed sorting must not change game progress');
 await p.waitForTimeout(800);assert.deepEqual(await save(p),resumed);
 await p.setViewportSize({width:390,height:844});await p.locator('#home').tap();await p.reload();await p.locator('#resume-table').tap();assert.deepEqual(await save(p),resumed);assert.deepEqual(errors,[]);console.log('PASS: 8 additional windows × three sorts and selection, interrupted modal+resize+native pause, physical paused sort rejected, grouped active trick, resumed sorting, exact AI recovery and persistence');await c.close();
}finally{await b.close();fs.writeFileSync(path.join(out,'window-interruption.json'),JSON.stringify(observed,null,2))}})().catch(e=>{console.error(e);process.exitCode=1});
