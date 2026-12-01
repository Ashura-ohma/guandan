'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{
 for(const [width,height,order] of [[320,480,'rank'],[568,320,'rank'],[390,844,'group']]){
  const page=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.addInitScript(order=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);localStorage.setItem('guandan-settings',JSON.stringify({cardSize:'large',handOrder:order}))},order);
  await page.goto(origin);await page.locator('[data-mode=classic]').tap();
  const saved=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  const hand=page.locator('#hand'),read=()=>hand.evaluate(g=>{const b=g.getBoundingClientRect(),cards=[...g.querySelectorAll('[aria-pressed=true]')];return{scroll:g.scrollLeft,max:g.scrollWidth-g.clientWidth,selected:cards.length,visible:cards.filter(c=>{const r=c.getBoundingClientRect();const x=r.left+7;return x>=b.left&&x<=b.right}).length,ids:cards.map(c=>c.dataset.card)}});
  await page.locator('#hint').tap();const suggested=await read();
  // Browsing away must not clear selection; the existing large-card action names the hidden selection.
  await hand.evaluate(g=>g.scrollLeft=0);await page.waitForTimeout(120);
  const away=await read(),label=await page.locator('#expand-hand').innerText();
  console.log(JSON.stringify({width,height,order,suggested,away,label}));
  if(!report){assert.ok(suggested.max>0);assert.ok(suggested.visible>=1);assert.deepEqual(away.ids,suggested.ids);if(away.selected>away.visible)assert.equal(label,'查看已选');}
  assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),saved);
  if(!report){await page.locator('#expand-hand').tap();assert.equal(await page.locator('#picker-grid [aria-pressed=true]').count(),suggested.selected)}
  await page.close();
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
