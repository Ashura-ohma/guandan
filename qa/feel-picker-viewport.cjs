'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[320,480],[568,320]]){
 const page=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await page.addInitScript(()=>{const f=sessionStorage.getItem('qa-picker-view');if(f){localStorage.setItem('guandan-game',f);sessionStorage.removeItem('qa-picker-view')}});
 await page.goto(origin);
 const f=await page.evaluate(async()=>{const {createGame}=await import('./engine.js');for(let seed=1;seed<1000;seed++){const state=createGame({seed,level:2});const ids=state.hands[0].filter(c=>c.rank===2&&c.suit==='H').map(c=>c.id);if(ids.length===2)return{state,ids}}throw Error('fixture')});
 await page.evaluate(s=>sessionStorage.setItem('qa-picker-view',JSON.stringify({state:s,mode:'classic',roundSaved:false})),f.state);
 await page.reload();await page.locator('#resume-table').tap();
 const last=page.locator('#hand [data-card]').last(),lastId=await last.getAttribute('data-card');
 await last.tap({position:{x:5,y:7}});await page.locator('#expand-hand').tap();
 const grid=page.locator('#picker-grid'),view=()=>grid.evaluate(g=>({top:g.scrollTop,max:g.scrollHeight-g.clientHeight}));
 const selectedVisible=await grid.locator('[data-card="'+lastId+'"]').evaluate(e=>{const r=e.getBoundingClientRect(),g=e.closest('#picker-grid').getBoundingClientRect();return r.top>=g.top-2&&r.bottom<=g.bottom+2});
 await page.locator('#picker-clear').tap();
 for(const id of f.ids)await grid.locator('[data-card="'+id+'"]').tap();
 await grid.locator('[data-card]').last().scrollIntoViewIfNeeded();const initial=await view();
 assert.ok(initial.max>0,'fixture must require scrolling');
 await page.locator('#picker-declaration').tap();await page.locator('#declaration-back').tap();
 const canceled=await view(),cancelFocus=await page.locator('#picker-declaration').evaluate(el=>el===document.activeElement);
 await page.locator('#picker-declaration').tap();await page.locator('[data-declaration-rank="7"]').tap();
 const chosen=await view();
 const data={width,height,selectedVisible,initial,canceled,chosen,cancelFocus};console.log(JSON.stringify(data));if(!report){
  assert.ok(selectedVisible);assert.ok(initial.top>0);assert.ok(Math.abs(canceled.top-initial.top)<=2);assert.ok(Math.abs(chosen.top-initial.top)<=2);assert.ok(cancelFocus);
  assert.match(await page.locator('#picker-status').innerText(),/对子 7/);
  assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber)),0);
 }
 await page.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
