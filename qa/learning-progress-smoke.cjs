/* R57–62: touch, multi-session migration, wildcard selection/undo, replay observation and playback. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js');
 const source=fs.readFileSync(new URL('../game.js',`file://${__filename}`),'utf8'),defs=JSON.parse(source.split('const TACTIC_SCENARIOS=')[1].split(';\n')[0]);
 function restore(def,suffix=[]){const s=E.createGame({seed:def.seed,level:def.level,difficulty:'normal'});for(const [seat,ids,type,key,size,pairRank,suit] of [...def.prefix,...suffix]){if(!ids)E.pass(s,seat);else E.play(s,seat,ids,{type,key,size,...(pairRank==null?{}:{pairRank}),...(suit==null?{}:{suit})})}return s}
 const same=(a,b)=>a.type===b.type&&a.key===b.key&&a.pairRank===b.pairRank&&a.suit===b.suit;
 const wild=defs.find(d=>d.key==='wild-route'),wildStart=restore(wild),moves=E.getLegalMoves(wildStart),m=moves.find(a=>moves.some(b=>a.ids.length===b.ids.length&&a.ids.every(x=>b.ids.includes(x))&&!same(a.combo,b.combo))),variants=E.classifyAll(m.cards,wild.level).filter(c=>E.canBeat(c,wildStart.trick?.combo));
 let done,fixture;
 for(let i=1;i<=100&&!fixture;i++){
  const s=E.createGame({seed:'learning-playback/'+i});
  while(!s.result){const m=E.chooseMove(s),before=s.turn===0&&s.hands[0].length===1?structuredClone(s):null;m?E.play(s,s.turn,m.ids,m.combo):E.pass(s,s.turn);if(before&&s.result){fixture=before;done=s;break}}
 }
 assert.ok(fixture);assert.ok(variants.length>1);
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap(),text=id=>page.locator('#'+id).innerText(),store=k=>page.evaluate(k=>JSON.parse(localStorage.getItem('guandan-'+k)),k);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');
   await page.locator('[data-mode=classic]').tap();await tap('home');const live=await store('game');
   const entry=async()=>{await tap('quick-guide');await tap('school-tactics')};await entry();await tap('tactic-scenario-3');await tap('tactic-pass');
   const defend=await store('tactics-state-v1');assert.ok(defend.suffix.length);await tap('tactic-undo');assert.equal((await store('tactics-state-v1')).suffix.length,0);
   await tap('tactic-back');await tap('tactic-scenario-0');await tap('tactic-hint');await tap('tactic-submit');const follow=await store('tactics-state-v1');assert.ok(follow.suffix.length);
   await tap('tactic-back');await tap('tactic-scenario-4');for(const id of m.ids)await page.locator('[data-tactic-card="'+id+'"]').tap();assert.ok(await page.locator('#tactic-declaration').isVisible());await page.locator('#tactic-declaration').selectOption('1');assert.match(await text('tactic-tip'),/百搭/);
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/r59-declaration-'+name+'.png'});
   await tap('tactic-submit');const checkpoint=await store('tactics-state-v1'),result=restore(wild,checkpoint.suffix);
   assert.ok(same(result.history[wild.prefix.length].combo,variants[1]));assert.deepEqual(checkpoint.sessions.follow,follow.suffix);
   await tap('modal-close');await page.reload();await entry();await tap('tactic-scenario-4');assert.deepEqual((await store('tactics-state-v1')).suffix,checkpoint.suffix);
   await tap('tactic-undo');assert.equal((await store('tactics-state-v1')).suffix.length,0);assert.match(await text('tactic-tip'),/已回到上次决策/);await tap('tactic-back');await tap('tactic-scenario-0');assert.deepEqual((await store('tactics-state-v1')).suffix,follow.suffix);assert.deepEqual(await store('game'),live);
   await page.close();

   const replayErrors=[],p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});p.on('pageerror',e=>replayErrors.push(e.message));const t=id=>p.locator('#'+id).tap(),header=()=>p.locator('.replay-header').innerText(),step=async()=>Number((await header()).match(/· (\d+)\//)[1]);
   await p.addInitScript(s=>{if(sessionStorage.getItem('learn-fixture'))return;sessionStorage.setItem('learn-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:0,wins:0},match:{levels:[2,2],level:2}}))},fixture);
   await p.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await t('resume-table');await p.locator('#hand [data-card]').tap();await t('play');await p.locator('#result-journal').waitFor();await t('result-journal');await t('replay-highlights');await t('replay-begin');await t('replay-own-next');
   assert.equal(await step(),done.history.findIndex(a=>a.seat===0)+1);await t('replay-begin');await t('replay-play');await p.waitForFunction(()=>document.querySelector('.replay-header').textContent.includes('· 1/'));await t('replay-play');const paused=await step();await p.waitForTimeout(1000);assert.equal(await step(),paused);
   await t('replay-insights');assert.match(await p.locator('#modal').innerText(),/只根据公开牌况/);
   const observation=p.locator('.replay-insight-steps button').first();await observation.waitFor();const n=Number((await observation.innerText()).match(/\d+/)[0]);await observation.tap();assert.equal(await step(),n);assert.equal(done.history[n-1].seat,0);
   await t('replay-insights');await p.screenshot({path:'qa/screenshots/r62-learning-'+name+'.png'});await p.locator('[id^=replay-insight-practice-]').first().tap();assert.match(await p.locator('#modal').innerText(),/战术残局/);await t('tactic-back');await t('tactic-menu-back');assert.match(await p.locator('#modal').innerText(),/从真实操作/);await t('replay-insight-back');await t('replay-begin');await t('replay-play');await t('replay-back');await p.waitForTimeout(1000);assert.match(await p.locator('#modal').innerText(),/整局出牌记录/);
   assert.deepEqual(errors,[]);assert.deepEqual(replayErrors,[]);await p.close();console.log('R57–62-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
