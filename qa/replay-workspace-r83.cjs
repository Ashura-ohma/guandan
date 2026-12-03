/* R25: finish an actual seeded hand, navigate and reload its public recap. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js');let fixture,ending;
 for(let seed=1;seed<=200&&!fixture;seed++){
  const s=E.createGame({seed:'replay-touch-'+seed,level:7});
  const explicit=E.getLegalMoves(s).find(m=>{const defaultCombo=E.classifyAll(m.cards,s.level)[0];return m.combo.wildUsed>0&&defaultCombo&&(defaultCombo.type!==m.combo.type||defaultCombo.key!==m.combo.key||defaultCombo.pairRank!==m.combo.pairRank||defaultCombo.suit!==m.combo.suit)});
  if(!explicit)continue;
  E.play(s,0,explicit.ids,explicit.combo);
  while(!s.result){
   const m=E.chooseMove(s,s.turn),candidate=s.turn===0&&s.hands[0].length===1?structuredClone(s):null;
   if(m)E.play(s,s.turn,m.ids,m.combo);else E.pass(s,s.turn);
   if(candidate&&s.result){fixture=candidate;ending=s;break}
  }
 }
 assert.ok(fixture);
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['micro',320,480],['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap();
   await page.addInitScript(s=>{if(sessionStorage.getItem('replay-fixture'))return;sessionStorage.setItem('replay-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:0,wins:0},match:{levels:[2,2],level:7}}))},fixture);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await tap('resume-table');await page.locator('#hand [data-card]').tap();await tap('play');await page.locator('#result-journal').waitFor({state:'visible'});
   await tap('result-journal');await tap('replay-highlights');assert.match(await page.locator('#modal').innerText(),/仅公开牌况/);
   const measure=()=>page.locator('#replay-prev,#replay-next,#replay-back,#replay-own-prev,#replay-own-next,#replay-play,#replay-position').evaluateAll(a=>a.map(e=>{const r=e.getBoundingClientRect(),d=document.querySelector('#modal').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {id:e.id,y:r.y,bottom:r.bottom,w:r.width,h:r.height,fit:r.x>=0&&r.y>=d.top&&r.right<=innerWidth+1&&r.bottom<=d.bottom+1&&r.bottom<=innerHeight+1,hit:e===hit||e.contains(hit),disabled:e.disabled}}));
   const check=async(stage)=>{const rows=await measure();assert.ok(rows.every(x=>x.fit&&x.w>=44&&x.h>=44&&(x.disabled||x.hit)),JSON.stringify({name,stage,rows}));assert.equal(await page.locator('#modal').evaluate(e=>e.scrollTop),0);const visibleEvent=await page.locator('.replay-event strong').evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&(e===hit||e.contains(hit))});assert.ok(visibleEvent,'current public action obscured');return rows};await check('initial');
   await tap('replay-begin');await check('start');assert.deepEqual(await page.locator('.replay-seat b').allTextContents(),['27 张','27 张','27 张','27 张']);
   assert.equal(await page.locator('.replay-card').count(),0);await tap('replay-play');await page.waitForFunction(()=>Number(document.querySelector('#replay-position')?.value)>0);await tap('replay-play');await check('pause');await tap('replay-begin');await tap('replay-next');await check('next');
   assert.deepEqual(await page.locator('.replay-card').allTextContents(),ending.history[0].cards.map(E.cardLabel));const explanation=await page.locator('.replay-explanation').innerText();assert.match(explanation,/自由领出/);assert.match(explanation,/本手声明：百搭/);
   const original=ending.history[0].combo;assert.ok(original.wildUsed>0);const expectedAssignment=original.wildAssignments.map((w,i)=>'百搭'+(original.wildAssignments.length>1?String(i+1):'')+' → '+(original.suit?({S:'♠',H:'♥',D:'♦',C:'♣'})[w.suit]:'')+E.rankLabel(w.rank)).join(' · ');
   assert.ok(explanation.includes(expectedAssignment),'the concrete R24 declaration must match the actual recorded choice');
   await page.locator('#replay-position').focus();await page.locator('#replay-position').press('End');assert.match(await page.locator('.replay-header').innerText(),/本局已结束/);await check('end');await tap('replay-prev');await check('prev');
   fs.mkdirSync(process.env.QA_SCREENSHOTS||'qa/screenshots',{recursive:true});await page.screenshot({path:(process.env.QA_SCREENSHOTS||'qa/screenshots')+'/replay-'+name+'.png'});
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
