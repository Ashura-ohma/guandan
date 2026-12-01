/* R105–112 real touch learning, evidence, routes, and V2 public replay. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const E=await import('../engine.js'),source=fs.readFileSync(new URL('../game.js',`file://${__filename}`),'utf8'),defs=JSON.parse(source.split('const TACTIC_SCENARIOS=')[1].split(';\n')[0]);
 const defend=defs.find(d=>d.key==='defend');
 function restore(def,suffix=[]){const s=E.createGame({seed:def.seed,level:def.level,difficulty:'normal'});for(const [seat,ids,type,key,size,pairRank,suit] of [...def.prefix,...suffix]){if(!ids)E.pass(s,seat);else E.play(s,seat,ids,{type,key,size,...(pairRank==null?{}:{pairRank}),...(suit==null?{}:{suit})})}return s}
 const same=(a,b)=>a.type===b.type&&a.key===b.key&&a.pairRank===b.pairRank&&a.suit===b.suit;
 let fixture,completed,oracle;
 for(let seed=1;seed<500&&!fixture;seed++){
  const s=E.createGame({seed:'stage2-public/'+seed,level:14,teamLevels:[14,12],aFailures:[2,0]});
  E.beginTribute(s,{order:[0,2,1,3]});if(s.tribute.phase!=='offer')continue;
  while(E.tributePending(s))E.submitTribute(s,s.turn,E.getTributeChoices(s)[0].id);
  const frames=[{remaining:s.hands.map(h=>h.length),turn:s.turn}];
  while(!s.result){const m=E.chooseMove(s),before=s.turn===0&&s.hands[0].length===1?structuredClone(s):null;m?E.play(s,s.turn,m.ids,m.combo):E.pass(s,s.turn);frames.push({remaining:s.hands.map(h=>h.length),turn:s.turn});if(before&&s.result){fixture=before;completed=s;oracle=frames;break}}
 }
 assert.ok(fixture,'need a genuine terminal human action after tribute');
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap(),txt=id=>page.locator('#'+id).innerText(),store=k=>page.evaluate(k=>JSON.parse(localStorage.getItem('guandan-'+k)),k);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');
   await page.locator('[data-mode=classic]').tap();await tap('home');const live=await store('game');
   await tap('quick-guide');await tap('school-declaration-lab');for(let i=0;i<5;i++)await tap('school-card-'+i);
   assert.ok(await page.locator('#school-declaration').isVisible());await tap('school-submit');assert.match(await txt('school-response'),/合法，但换个思路/);
   const select=page.locator('#school-declaration'),options=await select.locator('option').allTextContents(),choice=options.findIndex(x=>x.includes('4带8'));assert.ok(choice>=0);await select.selectOption(String(choice));
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/r105-declaration-'+name+'.png'});
   await tap('school-submit');assert.match(await txt('school-response'),/这一手过关/);await tap('school-back');
   await tap('school-lab');for(let i=0;i<4;i++)await tap('school-lab-skip');assert.match(await txt('modal'),/A 的低位顺子/);
   for(let i=0;i<5;i++)await tap('school-card-'+i);await tap('school-submit');assert.match(await txt('school-response'),/这一手过关/);await tap('school-next');
   for(let i=0;i<5;i++)await tap('school-card-'+i);await tap('school-submit');assert.match(await txt('school-response'),/这一手过关/);await tap('school-next');
   for(let i=0;i<6;i++)await tap('school-card-'+i);await tap('school-submit');assert.match(await txt('school-response'),/这一手过关/);await tap('school-next');
   assert.match(await txt('modal'),/不能跟牌时不出/);await tap('school-pass');assert.match(await txt('school-response'),/这一手过关/);await tap('school-back');
   await tap('school-evidence');assert.match(await txt('modal'),/合法但未达题目目标 1/);assert.match(await txt('modal'),/借助提示或改正后通过 1/);
   await page.screenshot({path:'qa/screenshots/r107-evidence-'+name+'.png'});
   const cursor=await store('school-lab-v1');await tap('school-evidence-practice-power');assert.match(await txt('modal'),/定向复练 · 火力取舍/);await tap('school-lab-skip');assert.equal(await store('school-lab-v1'),cursor);await tap('school-back');await tap('school-evidence-back');
   await tap('school-tactics');await tap('tactic-scenario-3');await tap('tactic-pass');await tap('tactic-decision-review');assert.match(await txt('modal'),/当时建议/);assert.match(await txt('modal'),/实际公开回应/);await page.screenshot({path:'qa/screenshots/r110-decision-'+name+'.png'});await tap('tactic-decision-back');
   async function finish(){
    for(let i=0;i<30;i++){const cp=await store('tactics-state-v1'),s=restore(defend,cp.suffix);if(s.result)return s;
     const m=E.chooseMove(s);if(!m){await tap('tactic-pass');continue}for(const id of m.ids)await page.locator('[data-tactic-card="'+id+'"]').tap();
     if(await page.locator('#tactic-declaration').isVisible()){const c=E.classifyAll(m.cards,s.level).filter(c=>E.canBeat(c,s.trick?.combo));await page.locator('#tactic-declaration').selectOption(String(c.findIndex(x=>same(x,m.combo))))}await tap('tactic-submit');
    }throw Error('tactical finish exceeded guard')
   }
   assert.equal((await finish()).result.winnerTeam,1);await tap('tactic-retry');assert.equal((await finish()).result.winnerTeam,0);await tap('tactic-routes');assert.match(await txt('modal'),/我方胜/);assert.match(await txt('modal'),/对方胜/);assert.match(await txt('modal'),/首个不同选择/);await page.screenshot({path:'qa/screenshots/r109-routes-'+name+'.png'});await tap('tactic-routes-back');
   assert.deepEqual(await store('game'),live);assert.deepEqual(errors,[]);await page.close();

   const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1}),re=[];p.on('pageerror',e=>re.push(e.message));const t=id=>p.locator('#'+id).tap();
   await p.addInitScript(s=>{if(sessionStorage.getItem('stage2-fixture'))return;sessionStorage.setItem('stage2-fixture','1');localStorage.setItem('guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:0,wins:0},match:{levels:[14,12],level:14,aFailures:[2,0]}}))},fixture);
   await p.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await t('resume-table');await p.locator('#hand [data-card]').tap();await t('play');await p.locator('#result-journal').waitFor();await t('result-journal');await t('replay-highlights');await t('replay-begin');
   assert.match(await p.locator('.replay-explanation').innerText(),/原始级别.*公开贡还/);
   const archived=await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).stats.journey.records[0].replay);
   assert.equal(archived.version,2);assert.deepEqual(archived.context.result,completed.result);
   const revealed=new Set([...Object.values(completed.tribute.offers),...Object.values(completed.tribute.returns)]);
   for(const c of completed.hands.flat())if(!revealed.has(c.id))assert.ok(!JSON.stringify(archived).includes('"'+c.id+'"'));
   await t('replay-quiz');const title=await p.locator('.replay-quiz h3').innerText(),text=await p.locator('.replay-quiz>p').first().innerText(),step=Number(text.match(/第 (\d+) 步/)[1]),a=completed.history[step-1];
   let answer;if(title.includes('谁接下来领出'))answer=['你','小岚','阿曜 · 搭档','星野'][oracle[step].turn];else if(title.includes('剩几张'))answer=oracle[step].remaining[a.seat]+' 张';else {const r=a.combo.wildAssignments[0].rank;answer=({11:'J',12:'Q',13:'K',14:'A'})[r]||String(r)}
   await p.locator('.replay-quiz-options button').filter({hasText:answer}).first().tap();assert.match(await p.locator('#replay-quiz-feedback').innerText(),/正确/);
   await pageScreenshot(p,'qa/screenshots/r112-quiz-'+name+'.png');await t('replay-quiz-step');assert.match(await p.locator('.replay-header').innerText(),new RegExp(step+'/'));
   assert.deepEqual(re,[]);await p.close();console.log('R105–112-'+name+': PASS');
  }
 }finally{await browser.close()}
 async function pageScreenshot(p,path){await p.screenshot({path})}
})().catch(e=>{console.error(e);process.exitCode=1});
