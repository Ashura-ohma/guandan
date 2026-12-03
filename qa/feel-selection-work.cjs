/* Count actual engine classifyAll calls from real pointer selection. The route
 * adds one diagnostic counter to the same local engine source, no mocking
 * of rules or returns. Performance proof is operation count, not wall timing. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390]]){
 const page=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await page.route('**/engine.js',async r=>{const res=await r.fetch(),source=await res.text();const key='export function classifyAll(cards, level = 2) {';assert.ok(source.includes(key));await r.fulfill({response:res,body:source.replace(key,key+'globalThis.qaClassifications=(globalThis.qaClassifications||0)+1;')})});
 await page.addInitScript(()=>{const f=sessionStorage.getItem('qa-work');if(f){localStorage.setItem('guandan-game',f);sessionStorage.removeItem('qa-work')}});
 await page.goto(origin);
 const f=await page.evaluate(async()=>{const {createGame,play}=await import('./engine.js');const s=createGame({seed:29,level:2,dealer:3});play(s,3,[s.hands[3].find(c=>c.rank===3)?.id||s.hands[3].at(-1).id]);return s});
 await page.evaluate(s=>sessionStorage.setItem('qa-work',JSON.stringify({state:s,mode:'classic',roundSaved:false})),f);
 await page.reload();await page.locator('#resume-table').tap();await page.locator('#expand-hand').tap();
 const before=await page.evaluate(()=>localStorage.getItem('guandan-game'));
 const counts=[];for(let i=0;i<5;i++){
  await page.evaluate(()=>window.qaClassifications=0);
  await page.locator('#picker-grid [data-card]').nth(i).tap();
  counts.push(await page.evaluate(()=>window.qaClassifications));
 }
 console.log(JSON.stringify({width,height,counts}));
 if(!report)assert.deepEqual(counts,[1,1,1,1,1]);
 assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),before);
 await page.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
