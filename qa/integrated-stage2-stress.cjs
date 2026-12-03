/* End-to-end packaged web assets: actual touch/keyboard and real AI timers.
 * CPU factor 4 is a Chromium emulation, not a physical-device benchmark. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const save=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
const raw=p=>p.evaluate(()=>localStorage.getItem('guandan-game'));
const paint=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const ids=p=>p.locator('#picker-grid [aria-pressed=true]').evaluateAll(es=>es.map(e=>e.dataset.card).sort());
const hold=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function assertTargets(page,selector){
 const rows=await page.locator(selector).evaluateAll(ns=>ns.map(e=>{
  const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return {id:e.id,x:r.x,y:r.y,w:r.width,h:r.height,fit:r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,hit:e===hit||e.contains(hit),disabled:e.disabled};
 }));
 assert.ok(rows.length&&rows.every(x=>x.fit&&x.w>=44&&x.h>=44&&(x.disabled||x.hit)),JSON.stringify(rows));
 return rows;
}
async function rejectPausedPlay(page,selector){
 const control=page.locator(selector),before=await raw(page);
 assert.equal(await control.isEnabled(),true);
 await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
 assert.equal(await control.isDisabled(),true);
 const r=await control.boundingBox();await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
 // Controlled stale callback: models a pointer already queued by a native host.
 // The actual disabled hit above and pre/post checkpoint prove input ownership.
 await control.evaluate(e=>e.onclick());
 await hold(1400);assert.equal(await raw(page),before);
 await page.evaluate(()=>{window.dispatchEvent(new Event('guandan-resume'));window.dispatchEvent(new Event('guandan-resume'))});
 assert.equal(await control.isEnabled(),true);
}
async function checkRound(E,initial,final){
 const shadow=structuredClone(initial);
 assert.equal(final.moveNumber,final.history.length);
 assert.ok(final.result);
 for(const [i,a] of final.history.entries()){
  assert.equal(a.number,i+1);assert.equal(a.seat,shadow.turn);
  if(a.type==='play')E.play(shadow,a.seat,a.cards.map(c=>c.id),a.combo);else E.pass(shadow,a.seat);
 }
 for(const key of ['turn','hands','history','lastAction','finished','trick','passes','moveNumber','result'])assert.deepEqual(shadow[key],final[key],key+' replay mismatch');
 const inventory=[...final.hands.flat(),...final.history.flatMap(a=>a.cards||[])];
 assert.equal(inventory.length,108);assert.equal(new Set(inventory.map(c=>c.id)).size,108);
}
async function testCase(browser,E,config){
 const {name,width,height,seed,manual}=config;
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'zh-CN',reducedMotion:manual?'reduce':'no-preference'});
 const page=await context.newPage(),cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const errors=[],timing=[],stage=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(15000);
 const tap=s=>page.locator('#'+s).tap(),waitTurn=()=>page.waitForFunction(()=>{const g=JSON.parse(localStorage.getItem('guandan-game'));return g?.state&&(g.state.result||g.state.turn===0)},null,{timeout:60000});
 const done=()=>page.waitForFunction(()=>JSON.parse(localStorage.getItem('guandan-game'))?.state?.result,null,{timeout:180000});
 const timed=async(name,f)=>{const t=performance.now();await f();await paint(page);const ms=performance.now()-t;timing.push({name,ms:Math.round(ms)})};
 try{
  await page.addInitScript(seed=>{let s=seed>>>0;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);window.longTaskDurations=[];try{new PerformanceObserver(list=>window.longTaskDurations.push(...list.getEntries().map(x=>x.duration))).observe({entryTypes:['longtask']})}catch{}},seed);
  await timed('cold',()=>page.goto(origin));
  await tap('settings');await page.locator('#difficulty').selectOption('normal');
  await page.locator('#settings-jump-display').focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'settings-display-title');
  await page.locator('#speed').selectOption('fast');await tap('modal-close');
  await timed('deal',()=>page.locator('[data-mode=classic]').tap());
  let first=await save(page),initial=first.state;
  assert.equal(initial.moveNumber,0);assert.equal(initial.hands.flat().length,108);
  const snapshot=await raw(page);
  await timed('picker',()=>tap('expand-hand'));
  const cards=page.locator('#picker-grid [data-card]'),expected=await cards.evaluateAll(a=>a.slice(0,2).map(e=>e.dataset.card).sort());
  await cards.nth(0).tap();await cards.nth(1).tap();await tap('picker-clear');await tap('picker-undo');assert.deepEqual(await ids(page),expected);
  await page.locator('#picker-undo').focus();await page.keyboard.press('Space');assert.equal((await ids(page)).length,1);
  await tap('picker-undo');assert.deepEqual(await ids(page),[]);await tap('picker-done');
  assert.equal(await raw(page),snapshot);
  stage.push('touch + keyboard undo');
  if(manual){
   let humanActions=0,interrupted=false,pausedFan=false,pausedPicker=false;
   for(let loops=0;loops<150;loops++){
    await waitTurn();const before=await save(page);if(before.state.result)break;
    assert.equal(before.state.turn,0);
    if(humanActions===2&&!interrupted){
     await tap('game-settings');await tap('settings-jump-display');await page.locator('#card-size').selectOption('large');await tap('modal-close');
     await page.setViewportSize({width:844,height:390});await paint(page);await tap('sort');
     await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
     const paused=await raw(page);await hold(1500);assert.equal(await raw(page),paused);
     await page.evaluate(()=>{window.dispatchEvent(new Event('guandan-resume'));window.dispatchEvent(new Event('guandan-resume'))});
     await tap('home');await page.reload();await tap('resume-table');assert.equal(await raw(page),paused);
     await page.setViewportSize({width,height});await paint(page);interrupted=true;stage.push('resize + lifecycle + reload');
    }
    await timed('hint',()=>tap('hint'));
    if(await page.locator('#play').isEnabled()){
     if(!pausedFan){await rejectPausedPlay(page,'#play');pausedFan=true;stage.push('paused fan rejects physical hit + stale callback, resumes');await timed('play',()=>tap('play'));}
     else if(!pausedPicker){await tap('expand-hand');await rejectPausedPlay(page,'#picker-play');pausedPicker=true;await timed('play picker',()=>tap('picker-play'));stage.push('paused picker rejects physical hit + stale callback, resumes');}
     else await timed('play',()=>tap('play'));
    }else {assert.ok(await page.locator('#pass').isEnabled());await timed('pass',()=>tap('pass'))}
    const after=await save(page);assert.ok(after.state.moveNumber>before.state.moveNumber,'no accepted human action');
    assert.equal(after.state.history[before.state.moveNumber].seat,0);
    humanActions++;
    if(humanActions===1){
     await tap(await page.locator('#history').isVisible()?'history':'history-top');const paused=await raw(page);await hold(1500);assert.equal(await raw(page),paused,'AI advanced while history open');
     await tap('round-0');await tap('review-back');assert.equal(await page.evaluate(()=>document.activeElement.id),'round-0');
     assert.equal(await raw(page),paused);await tap('modal-close');stage.push('history pause and detail back focus');
    }
   }
   assert.ok(humanActions>=3,'seed must exercise manual lifecycle and gameplay');assert.ok(interrupted&&pausedFan&&pausedPicker);stage.push(humanActions+' explicit human turns');
  }else{
   await tap('auto');
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber>=5);
   await tap('expand-hand');const paused=await raw(page);await hold(1500);assert.equal(await raw(page),paused);
   const viewCards=page.locator('#picker-grid [data-card]');assert.equal(await viewCards.count(),await page.locator('#picker-grid [data-card]:disabled').count());
   assert.match(await page.locator('#picker-status').innerText(),/托管暂停.*仅查看/);assert.equal(await page.locator('#auto').getAttribute('aria-pressed'),'true');
   await viewCards.first().evaluate(e=>e.onclick());assert.deepEqual(await ids(page),[]);
   await tap('picker-done');
   await page.waitForFunction(n=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber>n,JSON.parse(paused).state.moveNumber);
   stage.push('autoplay + read-only spectator picker pause and resume');
  }
  await done();await page.locator('#result-journal').waitFor({state:'visible',timeout:20000});
  const checkpoint=await save(page);await checkRound(E,initial,checkpoint.state);
  const originalRail=await assertTargets(page,'#next-round,#back-lobby');
  await page.locator('.result-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);
  const afterRail=await assertTargets(page,'#next-round,#back-lobby');
  assert.deepEqual(afterRail.map(r=>r.y),originalRail.map(r=>r.y));
  stage.push('physical 44px result rail stays reachable after detail scroll');
  assert.equal(checkpoint.roundSaved,true);assert.equal(checkpoint.stats.rounds,first.stats.rounds+1);
  const record=checkpoint.stats.journey.records[0];assert.ok(record.replay);
  assert.equal(record.replay.version,2);assert.equal(record.replay.actions.length,checkpoint.state.history.length);assert.deepEqual(record.replay.context.result,checkpoint.state.result);
  const archived=JSON.stringify(record.replay);for(const c of checkpoint.state.hands.flat())assert.ok(!archived.includes('"'+c.id+'"'),'unplayed card leaked into public replay');
  const final=await raw(page);
  await timed('replay',async()=>{await tap('result-journal');await tap('replay-highlights')});
  await tap('replay-begin');assert.equal(await page.locator('.replay-card').count(),0);
  await assertTargets(page,'#replay-position,#replay-prev,#replay-next,#replay-back,#replay-own-prev,#replay-own-next,#replay-play');
  await tap('replay-next');assert.deepEqual(await page.locator('.replay-card').allTextContents(),checkpoint.state.history[0].cards.map(E.cardLabel));
  await page.locator('#replay-position').focus();await page.keyboard.press('End');
  assert.match(await page.locator('.replay-header').innerText(),/本局已结束/);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'replay-position');
  await assertTargets(page,'#replay-position,#replay-prev,#replay-next,#replay-back,#replay-own-prev,#replay-own-next,#replay-play');
  assert.deepEqual(await page.locator('.replay-seat b').allTextContents(),[2,1,3,0].map(i=>checkpoint.state.hands[i].length+' 张'));
  assert.equal(await raw(page),final);
  await tap('replay-back');await tap('modal-close');await page.locator('#back-lobby').waitFor({state:'visible'});
  await tap('back-lobby');await page.reload();
  assert.equal(await page.locator('#stat-rounds').innerText(),String(checkpoint.stats.rounds),'round settled twice');
  await tap('journey-button');await tap('journey-replay-0');await tap('replay-begin');assert.equal(await page.locator('.replay-card').count(),0);
  stage.push('exact version2 result replay + 44px controls + keyboard focus + private-card isolation + once-only saved settlement');
  assert.deepEqual(errors,[]);
  return {name,width,height,seed,actions:checkpoint.state.moveNumber,result:checkpoint.state.result.winnerTeam,stage,timing,longTasks:await page.evaluate(()=>window.longTaskDurations)};
 }catch(e){console.error(JSON.stringify({name,stage,save:await save(page).then(x=>({move:x.state?.moveNumber,turn:x.state?.turn,result:x.state?.result})).catch(()=>null),errors,timing}));await page.screenshot({path:'qa/screenshots/r129-fail-'+name+'.png'}).catch(()=>{});throw e}
 finally{await context.close()}
}
(async()=>{fs.mkdirSync('qa/screenshots',{recursive:true});const E=await import('../engine.js'),browser=await chromium.launch();try{
 const cases=[{name:'manual',width:320,height:480,seed:0x524f554e,manual:true},{name:'auto',width:844,height:390,seed:0x4755414e,manual:false}];
 // Run both with real 650ms AI timers; no virtual-clock acceleration.
 const result=await Promise.allSettled(cases.map(c=>testCase(browser,E,c)));
 for(const r of result)if(r.status==='fulfilled')console.log(JSON.stringify(r.value));else console.error(r.reason);
 if(result.some(r=>r.status==='rejected'))throw Error('integrated round failed');
 const report={browser:browser.version(),cpuThrottle:4,nativeDevice:false,cases:result.map(r=>r.value)};
 console.log('PASS: two complete rounds under 4x CPU including manual, autoplay, exact engine replay, settings/lifecycle and persistent public archive.');
 if(process.env.QA_STAGE2_STRESS_JSON)fs.writeFileSync(process.env.QA_STAGE2_STRESS_JSON,JSON.stringify(report,null,2)+'\n');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
