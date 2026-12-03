/* Actual Chromium checks against the prepared offline assets, no external service. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const engine=await import('../engine.js'),browser=await chromium.launch(),url=process.env.GAME_BASE_URL||'http://127.0.0.1:8765';
 const fixtures=engine.createGame({seed:'resilient'});
 const pending=engine.createGame({seed:'settlement-smoke'});
 for(let i=0;i<500&&!pending.result;i++){const m=engine.chooseMove(pending,pending.turn);if(m)engine.play(pending,pending.turn,m.ids,m.combo);else engine.pass(pending,pending.turn)}
 assert.ok(pending.result);
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
   await page.evaluate(({s})=>{localStorage.setItem('guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false}));localStorage.setItem('guandan-stats','{"rounds":5,"wins":2}');localStorage.setItem('guandan-match','{"levels":[2,2],"level":2}')},{s:fixtures});await page.reload();
   await page.locator('#resume-table').tap();assert.match(await page.locator('#hand-count').innerText(),/27 张/);
   await page.locator('#hint').tap();await page.locator('#play').tap();await page.locator('#home').tap();
   const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));assert.equal(before.schema,2);
   await page.reload();await page.locator('#resume-table').tap();await page.locator('#home').tap();
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state),before.state);
   await page.locator('#settings').tap();assert.match(await page.locator('#modal').getAttribute('aria-label'),/打得舒服/);
   assert.equal(await page.locator('#coach-toggle').getAttribute('aria-pressed'),'false');await page.locator('#coach-toggle').tap();assert.equal(await page.locator('#coach-toggle').getAttribute('aria-pressed'),'true');await page.locator('#modal-close').tap();
   await page.addInitScript(({s})=>{if(sessionStorage.getItem('test-pending'))return;sessionStorage.setItem('test-pending','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:5,wins:2},match:{levels:[2,2],level:2}}))},{s:pending});
   await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'6');await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'6');
   await page.addInitScript(()=>{if(sessionStorage.getItem('test-corrupt'))return;sessionStorage.setItem('test-corrupt','1');const t=JSON.parse(localStorage.getItem('guandan-game'));t.state.turn=99;t.state.result=null;localStorage.setItem('guandan-game',JSON.stringify(t))});
   await page.reload();assert.equal(await page.locator('#resume-table').isVisible(),false);assert.match(await page.locator('#save-warning').innerText(),/无法安全继续/);
   await page.locator('#save-warning').scrollIntoViewIfNeeded();fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/stability-'+name+'.png'});
   await page.evaluate(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='guandan-game')throw new DOMException('full','QuotaExceededError');return set.call(this,k,v)}});
   await page.locator('[data-mode=classic]').tap();assert.match(await page.locator('#toast').innerText(),/存储不可用或已满/);assert.match(await page.locator('#hand-count').innerText(),/27 张/);
   await page.locator('#home').tap();assert.match(await page.locator('#save-warning').innerText(),/新进度可能无法保存/);
   assert.deepEqual(errors,[]);await page.close();console.log('stability-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
