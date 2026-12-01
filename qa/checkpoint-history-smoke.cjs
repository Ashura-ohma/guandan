/* Reject locally corrupted history/settlement before resuming or crediting statistics. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{const E=await import('../engine.js'),b=await chromium.launch();try{
 const fixture=E.createGame({seed:'r74-checkpoint'}),single=E.getLegalMoves(fixture).find(m=>m.combo.type==='single');E.play(fixture,0,single.ids,single.combo);
 const complete=structuredClone(fixture);while(!complete.result){const m=E.chooseMove(complete);if(m)E.play(complete,complete.turn,m.ids,m.combo);else E.pass(complete,complete.turn)}
 const cases=[['misnumbered-state',fixture,s=>s.moveNumber++],['misnumbered-action',fixture,s=>s.history[0].number=9],['wrong-turn',fixture,s=>s.turn=3],['unrecorded-pass',fixture,s=>s.passes=1],['inconsistent-current-combo',fixture,s=>s.trick.combo.key+=1],['impossible-play-combo',fixture,s=>s.history[0].combo.type='pair'],['wrong-card-owner',fixture,s=>s.history[0].seat=2],['falsified-result',complete,s=>s.result.winnerTeam=1-s.result.winnerTeam]];
 const failures=[],errors=[];
 for(const [name,w,h] of [['portrait',390,844],['landscape',844,390]]){
  const page=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>{const raw=sessionStorage.getItem('qa-next-history');if(raw){localStorage.setItem('guandan-game',raw);sessionStorage.removeItem('qa-next-history')}});await page.goto(base);
  const load=async state=>{const raw=JSON.stringify({schema:2,state,mode:'classic',roundSaved:false,stats:{rounds:3,wins:1},match:{levels:[2,2],level:2}});await page.evaluate(raw=>sessionStorage.setItem('qa-next-history',raw),raw);await page.reload();return raw};
  for(const [label,good,mutate] of cases){const state=structuredClone(good);mutate(state);const raw=await load(state);const rejected=!(await page.locator('#resume-table').isVisible())&&/无法安全继续/.test(await page.locator('#save-warning').innerText());if(!rejected)failures.push(name+'/'+label);if(rejected){assert.equal(await page.locator('#stat-rounds').innerText(),'3');assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),raw)}}
  await load(fixture);assert.equal(await page.locator('#resume-table').isVisible(),true);await page.locator('#resume-table').tap();assert.equal(await page.locator('#hand [data-card]').count(),fixture.hands[0].length);await page.locator('#home').tap();
  await load(complete);assert.equal(await page.locator('#stat-rounds').innerText(),'4','valid completed game credited once');await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'4');await page.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[],'invalid histories accepted: '+failures.join(', '));console.log('PASS: 16 corrupted histories / result records rejected; valid in-progress and terminal checkpoint credit exactly once across two viewports');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
