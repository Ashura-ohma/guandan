/* Exercise the optional A challenge on a real, deterministically generated hand. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js');let fixture=null,expected=null;
 for(let seed=1;seed<=300&&!fixture;seed++){
  const s=E.createGame({seed:'challenge-browser-'+seed,level:14,teamLevels:[14,8],aFailures:[2,0]});
  for(let n=0;n<400&&!s.result;n++){
   const m=E.chooseMove(s,s.turn),was=s.turn===0&&s.hands[0].length===1?JSON.parse(JSON.stringify(s)):null;
   if(m)E.play(s,s.turn,m.ids,m.combo);else E.pass(s,s.turn);
   if(was&&s.result?.demotedTeams.includes(0)){
    fixture=was;expected=s.result;break;
   }
  }
 }
 assert.ok(fixture,'no real single-card A failure fixture');
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap();
   await page.addInitScript(({state})=>{if(sessionStorage.getItem('a-test-fixture'))return;sessionStorage.setItem('a-test-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state,mode:'classic',roundSaved:false,stats:{rounds:7,wins:3},match:{levels:[14,8],level:14,aFailures:[2,0]}}));localStorage.setItem('guandan-settings',JSON.stringify({aChallengeEnabled:true}))},{state:fixture});
   await page.goto(process.env.GAME_BASE_URL||process.env.QA_ORIGIN||'http://127.0.0.1:8765');await tap('resume-table');
   await tap('game-settings');assert.equal(await page.locator('#a-challenge-toggle').getAttribute('aria-pressed'),'true');
   await tap('a-challenge-toggle');assert.equal(await page.locator('#a-challenge-toggle').getAttribute('aria-pressed'),'false');await tap('modal-close');
   await page.locator('#hand [data-card]').tap();await tap('play');await page.locator('#result-journey').waitFor({state:'visible'});
   assert.match(await page.locator('#modal').innerText(),/我方 三次不过 A，退回 2/);
   const snapshot=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
   assert.deepEqual(snapshot.match.aFailures,expected.aFailures);assert.equal(snapshot.match.level,expected.nextLevel);assert.equal(snapshot.match.levels[0],2);
   assert.equal(snapshot.stats.rounds,8);assert.equal(snapshot.stats.journey.records.length,1);assert.ok(!snapshot.stats.journey.milestones.includes('clear-a'));
   await page.locator('.journey-result').scrollIntoViewIfNeeded();fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/a-challenge-'+name+'.png'});
   await tap('back-lobby');await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'8');await page.locator('[data-mode=classic]').tap();
   const fresh=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);
   assert.deepEqual(fresh.teamLevels,expected.teamLevels);assert.equal(fresh.level,expected.nextLevel);assert.ok(!('aFailures'in fresh),'settings off takes effect only on next deal');
   assert.deepEqual(errors,[]);await page.close();console.log('a-challenge-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
