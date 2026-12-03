/* Exercise the actual touchscreen UI from saved, deterministic pre-round deals.
 * Start a local static server for the app; BASE_URL defaults to :8765. */
const { chromium }=require('playwright');
const {strict:assert}=require('node:assert');
const {mkdirSync}=require('node:fs');
(async()=>{
 const url=process.env.BASE_URL||'http://127.0.0.1:8765';const browser=await chromium.launch();
 const shots=process.env.SCREENSHOT_DIR||'qa/screenshots';mkdirSync(shots,{recursive:true});
 try{
  for(const [stage,width,height] of [['offer',390,844],['return',844,390]]){
   const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
   const {pathToFileURL}=require('node:url'),{resolve}=require('node:path');
   const e=await import(pathToFileURL(resolve('engine.js')));let s;const order=stage==='offer'?[2,1,3,0]:[0,2,1,3];
   for(let i=0;i<60;i++){s=e.createGame({seed:'tribute-touch/'+i,level:5});e.beginTribute(s,{order});if(s.tribute.phase==='offer')break;}
   if(stage==='return')while(s.tribute.phase==='offer')e.submitTribute(s,s.turn,e.getTributeChoices(s)[0].id);
   assert.equal(s.turn,0);assert.equal(s.tribute.phase,stage);const before={expected:e.getTributeChoices(s)[0].id};
   await page.addInitScript(s=>{if(sessionStorage.getItem('tribute-seeded'))return;localStorage.setItem('guandan-settings',JSON.stringify({speed:'normal',tributeEnabled:true}));
    localStorage.setItem('guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false}));sessionStorage.setItem('tribute-seeded','1')},s);
   await page.goto(url);await page.locator('#resume-table').tap();const cta=page.locator('#play');assert.match(await cta.textContent(),stage==='offer'?/选择进贡牌/:/选择还贡牌/);
   assert(await page.locator('#hint').isDisabled());await cta.tap();const modal=page.locator('#modal');await modal.waitFor({state:'visible'});
   assert.match(await modal.textContent(),stage==='offer'?/选一张进贡牌/:/选一张还贡牌/);
   await page.screenshot({path:`${shots}/tribute-${stage}.png`});
   await page.setViewportSize({width:height,height:width});await page.waitForTimeout(1400);
   assert(await page.locator('#tribute-choice-0').isVisible());assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber),0);
   await page.locator('#tribute-choice-0').tap();
   // Freeze before the second player's decision, exactly as if Android paused the Activity.
   await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));const t=saved.state.tribute;
   assert.equal(stage==='offer'?t.offers[0]:t.returns[0],before.expected);assert.equal(saved.state.moveNumber,0);assert.equal(t.phase,'return');assert.deepEqual(saved.state.hands.map(h=>h.length),[27,27,27,27]);
   await page.reload();await page.locator('#resume-table').tap();await page.waitForFunction(()=>JSON.parse(localStorage.getItem('guandan-game')).state.tribute.phase==='done');
   const final=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);assert.deepEqual(final.hands.map(h=>h.length),[27,27,27,27]);assert.equal(new Set(final.hands.flat().map(c=>c.id)).size,108);
   const history=await page.locator('#history').isVisible()?'#history':'#history-top';await page.locator(history).tap();
   assert.match(await modal.textContent(),/局间贡还：.*收回/);assert.deepEqual(errors,[]);await context.close();console.log(`${stage}: human touch, orientation, pause/resume, staged checkpoint, atomic exchange, journal PASS`);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
