/* Genuine terminal games: corrupted atomic settlement marker must not create duplicate credit. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{const E=await import('../engine.js'),b=await chromium.launch();fs.mkdirSync(out,{recursive:true});try{
 const finished=E.createGame({seed:'r128-terminal-marker'});while(!finished.result){const m=E.chooseMove(finished);m?E.play(finished,finished.turn,m.ids,m.combo):E.pass(finished,finished.turn)}
 const checkpoint={schema:2,state:finished,mode:'classic',stats:{rounds:7,wins:3},match:{levels:[2,2],level:2}};
 const failures=[];
 for(const [name,w,h] of [['portrait',390,844],['landscape',844,390]]){
  const cases=[['missing',undefined],['null',null],['string true','true'],['string false','false'],['number',1]];
  for(const [tag,value] of [...cases,['settled',true],['interrupted',false]]){
   const raw=JSON.stringify({...checkpoint,...(value===undefined?{}:{roundSaved:value})});
   const p=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(raw=>{if(!sessionStorage.getItem('qa-seeded')){sessionStorage.setItem('qa-seeded','1');localStorage.setItem('guandan-game',raw)}},raw);
   await p.goto(origin);const rounds=await p.locator('#stat-rounds').innerText();const isInvalid=typeof value!=='boolean',expected=tag==='interrupted'?'8':'7';
   if(rounds!==expected)failures.push(name+'/'+tag+' got '+rounds+' expected '+expected);
   if(isInvalid){
    const warn=await p.locator('#save-warning').innerText();if(!/结算标记/.test(warn)||await p.evaluate(()=>localStorage.getItem('guandan-game'))!==raw)failures.push(name+'/'+tag+' missing warning or changed raw terminal');
    if(tag==='string true')await p.screenshot({path:path.join(out,'settlement-marker-'+name+'.png')});
   }else{
    const durable=JSON.parse(await p.evaluate(()=>localStorage.getItem('guandan-game')));assert.equal(durable.roundSaved,true);assert.equal(durable.stats.rounds,Number(expected));
    await p.reload();assert.equal(await p.locator('#stat-rounds').innerText(),expected,'valid terminal credited twice across reload');
   }
   assert.deepEqual(errors,[]);await p.close();
  }
 }
 assert.deepEqual(failures,[]);console.log('PASS: 10 ambiguous terminal settlement markers preserve counters/raw record; settled and interrupted terminals still credit exactly once (2 viewports)');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
