/* R26: genuine deterministic残局 branches through real touchscreen UI. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js'),raw=fs.readFileSync(new URL('../game.js',`file://${__filename}`),'utf8');
 const defs=JSON.parse(raw.split('const TACTIC_SCENARIOS=')[1].split(';\n')[0]);
 function restore(def,suffix=[]){
  const s=E.createGame({seed:def.seed,level:def.level,difficulty:'normal'});
  for(const row of [...def.prefix,...suffix]){
   if(row.length===1)E.pass(s,row[0]);else {const [seat,ids,type,key,size,pairRank,suit]=row;E.play(s,seat,ids,{type,key,size,...(pairRank===null?{}:{pairRank}),...(suit===null?{}:{suit})})}
  }
  return s;
 }
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap(),storage=k=>page.evaluate(k=>JSON.parse(localStorage.getItem('guandan-'+k)),k);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await page.locator('[data-mode=classic]').tap();await tap('home');
   const live=await storage('game');
   const entry=async()=>{await tap('quick-guide');await tap('school-tactics')};await entry();
   async function finish(def,firstPass=false){
    if(firstPass)await tap('tactic-pass');
    for(let i=0;i<30;i++){
     const saved=await storage('tactics-state-v1'),s=restore(def,saved.suffix);
     if(s.result)return s;
     const move=E.chooseMove(s);
     assert.equal(s.turn,0);
     if(move){for(const id of move.ids)await page.locator('[data-tactic-card="'+id+'"]').tap();if(await page.locator('#tactic-declaration').isVisible()){const choices=E.classifyAll(move.cards,s.level).filter(c=>E.canBeat(c,s.trick?.combo));const idx=choices.findIndex(c=>c.type===move.combo.type&&c.key===move.combo.key&&c.pairRank===move.combo.pairRank&&c.suit===move.combo.suit);assert.ok(idx>=0);await page.locator('#tactic-declaration').selectOption(String(idx));}await tap('tactic-submit')}else await tap('tactic-pass');
    }
    throw Error('tactical challenge did not terminate');
   }
   // A deliberately legal but poor decision has a real losing branch.
   await tap('tactic-scenario-0');const fail=await finish(defs[0],true);assert.equal(fail.result.winnerTeam,1);assert.match(await page.locator('#tactic-result').innerText(),/目标未达成/);
   await tap('tactic-retry');assert.equal((await storage('tactics-state-v1')).suffix.length,0);
   const before=await storage('tactics-state-v1');await tap('tactic-hint');assert.deepEqual(await storage('tactics-state-v1'),before);
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/tactics-'+name+'-practice.png'});
   await tap('tactic-submit');const mid=await storage('tactics-state-v1');assert.ok(mid.suffix.length);await tap('modal-close');await page.reload();await entry();await tap('tactic-scenario-0');assert.deepEqual(await storage('tactics-state-v1'),mid);
   const win=await finish(defs[0]);assert.equal(win.result.winnerTeam,0);assert.match(await page.locator('#tactic-result').innerText(),/目标达成/);
   await page.screenshot({path:'qa/screenshots/tactics-'+name+'-result.png'});await tap('tactic-back');
   for(let i=1;i<defs.length;i++){await tap('tactic-scenario-'+i);const result=await finish(defs[i]);assert.equal(result.result.winnerTeam,0);assert.match(await page.locator('#tactic-result').innerText(),/目标达成/);await tap('tactic-back')}
   assert.match(await page.locator('#modal').innerText(),new RegExp('已达成 '+defs.length+' / '+defs.length));await tap('modal-close');assert.deepEqual(await storage('game'),live);assert.deepEqual(errors,[]);await page.close();console.log('tactics-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
