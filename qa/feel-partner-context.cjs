'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});await p.addInitScript(()=>{const f=sessionStorage.getItem('qa-leading');if(f){localStorage.setItem('guandan-game',f);sessionStorage.removeItem('qa-leading')}});
 await p.goto(origin);
 const fixtures=await p.evaluate(async()=>{
  const {createGame,play,pass,getLegalMoves}=await import('./engine.js');const out=[];
  for(const seat of [2,3])for(let seed=1;seed<200;seed++){
   const s=createGame({seed,level:2,dealer:seat}),single=s.hands[seat].find(c=>c.rank===3);if(!single)continue;
   play(s,seat,[single.id]);if(seat===2)pass(s,3);if(!getLegalMoves(s,0).length)continue;out.push({state:s,partner:seat===2,can:true});break;
  }
  for(let seed=1;seed<5000;seed++){const s=createGame({seed,level:2,dealer:3}),j=s.hands[3].filter(c=>c.rank>14);if(j.length!==4)continue;play(s,3,j.map(c=>c.id));if(!getLegalMoves(s,0).length){out.push({state:s,partner:false,can:false});break}}
  return out;
 });
 assert.equal(fixtures.length,3);
 for(const item of fixtures){
  await p.evaluate(s=>sessionStorage.setItem('qa-leading',JSON.stringify({state:s,mode:'classic',roundSaved:false})),item.state);
  await p.reload();await p.locator('#resume-table').tap();const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
  const banner=await p.locator('#table-status').innerText(),title=await p.locator('#table-status').getAttribute('title');
  console.log(JSON.stringify({width,height,partner:item.partner,can:item.can,banner,title}));
  if(!report){assert.match(banner,item.partner?/搭档领先.*可不出/:/星野领先/);assert.doesNotMatch(banner,/压过搭档/);assert.ok(title?.includes(item.can?'单张 3':'四王炸')); if(!item.can)assert.match(banner,/没有能接的牌/)}
  await p.locator('#hint').tap();assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before,'hint never plays');
  if(item.can)assert.ok(await p.locator('#hand [aria-pressed=true]').count()>0);
  else assert.equal(await p.locator('#hand [aria-pressed=true]').count(),0);
  await p.locator('#pass').tap();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber),item.state.moveNumber+1);
 }
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
