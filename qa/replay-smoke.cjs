/* R25: finish an actual seeded hand, navigate and reload its public recap. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js');let fixture,ending;
 for(let seed=1;seed<=200&&!fixture;seed++){
  const s=E.createGame({seed:'replay-touch-'+seed,level:7});
  while(!s.result){
   const m=E.chooseMove(s,s.turn),candidate=s.turn===0&&s.hands[0].length===1?structuredClone(s):null;
   if(m)E.play(s,s.turn,m.ids,m.combo);else E.pass(s,s.turn);
   if(candidate&&s.result){fixture=candidate;ending=s;break}
  }
 }
 assert.ok(fixture);
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap();
   await page.addInitScript(s=>{if(sessionStorage.getItem('replay-fixture'))return;sessionStorage.setItem('replay-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:0,wins:0},match:{levels:[2,2],level:7}}))},fixture);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await tap('resume-table');await page.locator('#hand [data-card]').tap();await tap('play');await page.locator('#result-journal').waitFor({state:'visible'});
   await tap('result-journal');await tap('replay-highlights');assert.match(await page.locator('#modal').innerText(),/仅公开牌况/);
   await tap('replay-begin');assert.deepEqual(await page.locator('.replay-seat b').allTextContents(),['27 张','27 张','27 张','27 张']);
   assert.equal(await page.locator('.replay-card').count(),0);await tap('replay-next');
   assert.deepEqual(await page.locator('.replay-card').allTextContents(),ending.history[0].cards.map(E.cardLabel));assert.match(await page.locator('.replay-explanation').innerText(),/自由领出/);
   await page.locator('#replay-position').focus();await page.locator('#replay-position').press('End');assert.match(await page.locator('.replay-header').innerText(),/本局已结束/);await page.locator('#replay-prev').scrollIntoViewIfNeeded();await tap('replay-prev');
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/replay-'+name+'.png'});
   await tap('replay-back');assert.match(await page.locator('#modal').innerText(),/整局出牌记录/);await tap('modal-close');await page.locator('#back-lobby').waitFor({state:'visible'});await tap('back-lobby');await page.reload();
   const archived=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).stats.journey.records[0].replay);
   assert.equal(archived.actions.length,ending.history.length);
   for(const c of ending.hands.flat())assert.ok(!JSON.stringify(archived).includes('"'+c.id+'"'));
   await page.locator('[data-mode=classic]').tap();await tap('home');const live=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);
   await tap('journey-button');await tap('journey-replay-0');await tap('replay-begin');await tap('replay-next');await tap('replay-back');await tap('modal-close');
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state),live);
   assert.deepEqual(errors,[]);await page.close();console.log('replay-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
