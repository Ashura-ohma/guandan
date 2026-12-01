/* R16: exercise a real seeded round ending, not a fabricated scoreboard. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js');let fixture=null;
 for(let seed=1;seed<=300&&!fixture;seed++){
  const s=E.createGame({seed:'journey-'+seed});
  for(let n=0;n<400&&!s.result;n++){
   const m=E.chooseMove(s,s.turn),was=s.turn===0&&s.hands[0].length===1?JSON.parse(JSON.stringify(s)):null;
   if(m)E.play(s,s.turn,m.ids,m.combo);else E.pass(s,s.turn);
   if(was&&s.result?.winnerTeam===0&&s.result.order.slice(0,2).every(seat=>seat===0||seat===2)){fixture=was;break}
  }
 }
 assert.ok(fixture,'could not generate honest single-card final double-top');
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap();
   await page.addInitScript(({state})=>{if(sessionStorage.getItem('journey-fixture'))return;sessionStorage.setItem('journey-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state,mode:'classic',roundSaved:false,stats:{rounds:2,wins:1},match:{levels:[2,2],level:2}}))},{state:fixture});
   await page.goto(process.env.GAME_BASE_URL||'http://127.0.0.1:8765');
   await tap('journey-button');assert.match(await page.locator('#modal').innerText(),/暂无详细对局/);await tap('journey-goal-double');assert.equal(await page.locator('#journey-goal-double').getAttribute('aria-pressed'),'true');await tap('modal-close');
   await tap('resume-table');await page.locator('#hand [data-card]').tap();await tap('play');await page.locator('#result-journey').waitFor({state:'visible'});
   assert.match(await page.locator('.journey-result').innerText(),/本局牌座记录/);assert.match(await page.locator('.journey-result').innerText(),/携手双上.*已达成/);
   await page.locator('.journey-result').scrollIntoViewIfNeeded();fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/journey-'+name+'-result.png'});
   await tap('result-journal');assert.match(await page.locator('#modal').innerText(),/整局出牌记录/);await tap('modal-close');await page.locator('#result-journey').waitFor({state:'visible'});await tap('result-journey');
   assert.match(await page.locator('#modal').innerText(),/携手双上/);await page.locator('#journey-goal-double').scrollIntoViewIfNeeded();await page.screenshot({path:'qa/screenshots/journey-'+name+'-profile.png'});
   await tap('journey-back');await tap('back-lobby');await page.reload();await tap('journey-button');
   const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).stats);
   assert.equal(persisted.rounds,3);assert.equal(persisted.wins,2);assert.equal(persisted.journey.records.length,1);assert.ok(persisted.journey.milestones.includes('double'));
   await tap('journey-clear');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-journey-goal-v1'))),null);
   assert.equal(await page.evaluate(()=>{const d=document.querySelector('#modal');return d.scrollWidth>d.clientWidth+1}),false);assert.deepEqual(errors,[]);await page.close();console.log('journey-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
