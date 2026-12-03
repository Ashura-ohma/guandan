/* R24: full legal deck fixtures, real touch/keyboard, no played action before
 * explicitly pressing the game button. Optional historical baseline report. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',reportOnly=!!process.env.REPORT_ONLY;
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
(async()=>{const browser=await chromium.launch();try{
 for(const [w,h] of [[390,844],[844,390],[320,480]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:w>h?'reduce':'no-preference'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{const pending=sessionStorage.getItem('qa-declaration-fixture');if(pending){localStorage.setItem('guandan-game',pending);sessionStorage.removeItem('qa-declaration-fixture')}});
  await page.goto(origin);
  // Create an entire seeded deck through the actual engine, no impossible card fixture.
  const fixture=await page.evaluate(async()=>{
   const {createGame,play}=await import('./engine.js');
   for(let seed=1;seed<1500;seed++){
    const lead=createGame({seed,level:2,dealer:0});
    const wild=lead.hands[0].filter(c=>c.rank===2&&c.suit==='H');
    if(wild.length!==2)continue;
    const follow=createGame({seed,level:2,dealer:3});
    const pair=follow.hands[3].filter(c=>c.rank===8);
    if(pair.length<2)continue;
    play(follow,3,pair.slice(0,2).map(c=>c.id));
    if(follow.turn!==0)continue;
    return {lead,follow,ids:wild.map(c=>c.id)};
   }throw Error('No legal seeded fixture')
  });
  async function restore(state){
   await page.evaluate(s=>sessionStorage.setItem('qa-declaration-fixture',JSON.stringify({state:s,mode:'classic',roundSaved:false})),state);
   await page.reload();await page.locator('#resume-table').tap();
  }
  async function selectWilds(){
   await page.locator('#expand-hand').tap();
   for(const id of fixture.ids)await page.locator('#picker-grid [data-card="'+id+'"]').tap();
  }
  const idList=()=>page.locator('#hand [data-card][aria-pressed=true]').evaluateAll(nodes=>nodes.map(e=>e.dataset.card).sort());
  await restore(fixture.lead);
  const before=await snapshot(page);
  await selectWilds();
  if(reportOnly){
   const hasChoice=(await page.locator('#picker-declaration').count())>0&&await page.locator('#picker-declaration').isVisible();
   await page.locator('#picker-play').tap();const acted=await snapshot(page);
   console.log(JSON.stringify({size:w+'x'+h,hasChoice,playedRank:acted.state.history[0].combo.rank}));
   await ctx.close();continue;
  }
  await page.locator('#picker-declaration').tap();
  await page.locator('[data-declaration-rank="7"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-declaration-rank]').count(),13,'each non-joker pair rank should be a legal choice when leading');
  const initial=await page.locator('[data-declaration-rank="2"]').getAttribute('aria-pressed');assert.equal(initial,'true');
  assert.deepEqual(await snapshot(page),before,'opening declarations must not play or save');
  if(process.env.QA_SCREENSHOTS){fs.mkdirSync(process.env.QA_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.QA_SCREENSHOTS+'/'+w+'x'+h+'-choices.png'});}
  // Cancellation returns to picker without changing the default.
  await page.locator('#declaration-back').tap();assert.match(await page.locator('#picker-status').innerText(),/对子 2/);
  await page.locator('#picker-declaration').tap();await page.locator('[data-declaration-rank="7"]').tap();
  assert.match(await page.locator('#picker-status').innerText(),/对子 7/);assert.deepEqual(await snapshot(page),before);
  await page.locator('#picker-done').tap();assert.deepEqual(await idList(),[...fixture.ids].sort());
  assert.match(await page.locator('#selection-status').innerText(),/对子 7/);
  // Undo changes the declaration alone, preserving selected physical cards.
  await page.locator('#undo').tap();
  assert.deepEqual(await idList(),[...fixture.ids].sort());assert.match(await page.locator('#selection-status').innerText(),/对子 2/);
  await page.locator('#choose-declaration').tap();
  // Keyboard activation through actual focused option; not a synthetic click.
  await page.locator('[data-declaration-rank="7"]').focus();await page.keyboard.press('Space');
  assert.equal(await page.locator('#modal').isVisible(),false);
  assert.match(await page.locator('#selection-status').innerText(),/对子 7/);
  assert.deepEqual(await snapshot(page),before);
  await page.locator('#play').tap();const played=await snapshot(page);
  assert.equal(played.state.moveNumber,1);assert.equal(played.state.history[0].combo.type,'pair');assert.equal(played.state.history[0].combo.rank,7);
  assert.deepEqual(played.state.history[0].cards.map(c=>c.id).sort(),[...fixture.ids].sort());
  assert.match(await page.locator('#play-seat-0 .play-combo').innerText(),/对子 7/,'public played label must reveal the actual declared rank');
  // A following declaration must beat the actual current opponent's pair of 8s.
  await restore(fixture.follow);const beforeFollow=await snapshot(page);await selectWilds();
  await page.locator('#picker-declaration').tap();
  assert.equal(await page.locator('[data-declaration-rank="7"]').count(),0);
  assert.equal(await page.locator('[data-declaration-rank="8"]').count(),0);
  assert.equal(await page.locator('[data-declaration-rank="9"]').count(),1);
  await page.locator('[data-declaration-rank="9"]').tap();
  assert.match(await page.locator('#picker-status').innerText(),/对子 9/);
  assert.deepEqual(await snapshot(page),beforeFollow);
  await page.locator('#picker-play').tap();
  const follow=await snapshot(page);assert.equal(follow.state.moveNumber,2);assert.equal(follow.state.history.at(-1).combo.rank,9);
  // Single selection has no declaration control; hidden actions must not consume space.
  await restore(fixture.lead);await page.locator('#expand-hand').tap();
  await page.locator('#picker-grid [data-card="'+fixture.ids[0]+'"]').tap();assert.equal(await page.locator('#picker-declaration').isVisible(),false);
  assert.deepEqual(errors,[]);await ctx.close();
  console.log(w+'x'+h+': PASS two-wild rank selection, cancel/undo, no automatic move, legal response filtering and actual play');
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
