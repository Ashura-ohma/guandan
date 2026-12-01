/* Persisted physical-deck integrity using real browser state and no injected UI handlers. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{fs.mkdirSync(out,{recursive:true});const E=await import('../engine.js'),b=await chromium.launch();try{
 const seed=E.createGame({seed:'r73-physical-checkpoint'}),valid=()=>structuredClone(seed);
 const cases=[['missing-card',s=>s.hands[0].pop()],['changed-rank-with-same-id',s=>{const c=s.hands[0].find(c=>c.rank<14);c.rank++}],['changed-pack-with-same-id',s=>s.hands[0][0].pack=1-s.hands[0][0].pack],['invented-id',s=>s.hands[0][0].id='unknown-physical-card']];
 const errors=[],failures=[];for(const [name,w,h] of [['portrait',390,844],['landscape',844,390]]){
  const page=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});page.on('pageerror',err=>errors.push(err.message));await page.addInitScript(()=>{const raw=sessionStorage.getItem('qa-next-checkpoint');if(raw){localStorage.setItem('guandan-game',raw);sessionStorage.removeItem('qa-next-checkpoint')}});await page.goto(base);
  const load=async (state,schema)=>{const raw=JSON.stringify({...(schema?{schema:2,stats:{rounds:3,wins:1},match:{levels:[2,2],level:2}}:{}),state,mode:'classic',roundSaved:false});await page.evaluate(raw=>sessionStorage.setItem('qa-next-checkpoint',raw),raw);await page.reload();return raw};
  for(const [label,mutate] of cases){
   const state=valid();mutate(state);const raw=await load(state,true);
   const rejected=!(await page.locator('#resume-table').isVisible())&&/无法安全继续/.test(await page.locator('#save-warning').innerText());
   if(!rejected)failures.push(name+'/'+label);
   assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),raw,'bad save must be retained for recovery');
  }
  // Valid legacy saves and genuine in-progress states still load, with an exact deck.
  const state=valid();const m=E.chooseMove(state,state.turn);E.play(state,state.turn,m.ids,m.combo);for(const schema of [false,true]){
   await load(state,schema);assert.equal(await page.locator('#resume-table').isVisible(),true,'valid original deck must restore');
   await page.locator('#resume-table').tap();assert.equal(await page.locator('#hand [data-card]').count(),state.hands[0].length);await page.locator('#home').tap();
  }
  await page.screenshot({path:path.join(out,'checkpoint-deck-'+name+'.png')});await page.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[],'corrupt physical deck incorrectly accepted: '+failures.join(', '));console.log('PASS: eight corrupt physical decks rejected, two legacy/schema2 in-progress variants restored on both viewports');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
