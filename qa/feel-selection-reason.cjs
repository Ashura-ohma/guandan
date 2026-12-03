'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [width,height] of [[390,844],[320,480]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.addInitScript(()=>{const f=sessionStorage.getItem('qa-reason');if(f){localStorage.setItem('guandan-game',f);sessionStorage.removeItem('qa-reason')}});
  await page.goto(origin);
  const fixtures=await page.evaluate(async()=>{
   const {createGame,play}=await import('./engine.js');let f=[];
   for(let seed=1;seed<1000&&f.length<2;seed++){
    const state=createGame({seed,level:2,dealer:3});
    if(!f.length){
     const single=state.hands[3].find(c=>c.rank>=3&&c.rank<=8),pair=state.hands[0].filter(c=>c.rank===9);
     if(!single||pair.length<2)continue;
     play(state,3,[single.id]);f.push({state,ids:pair.slice(0,2).map(c=>c.id),reason:'需单张'});
    }else{
     const group=state.hands[3].find(c=>c.rank>=3&&c.rank<=14&&state.hands[3].filter(d=>d.rank===c.rank).length>=4);
     if(!group)continue;
     const cards=state.hands[3].filter(c=>c.rank===group.rank).slice(0,4);
     play(state,3,cards.map(c=>c.id));f.push({state,ids:[state.hands[0][0].id],reason:'需更强火力'});
    }
   }return f;
  });
  for(const f of fixtures){
   await page.evaluate(s=>sessionStorage.setItem('qa-reason',JSON.stringify({state:s,mode:'classic',roundSaved:false})),f.state);
   await page.reload();await page.locator('#resume-table').tap();await page.locator('#expand-hand').tap();
   const before=await page.evaluate(()=>localStorage.getItem('guandan-game'));
   for(const id of f.ids)await page.locator('#picker-grid [data-card="'+id+'"]').tap();
   const text=await page.locator('#picker-status').innerText();console.log(JSON.stringify({width,height,reason:f.reason,text}));
   if(!report)assert.ok(text.startsWith(f.reason));
   assert.ok(await page.locator('#picker-play').isDisabled());
   assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),before);
   await page.locator('#picker-done').tap();assert.ok(await page.locator('#play').isDisabled());
  }await page.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
