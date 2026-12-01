'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [width,height] of [[390,844],[844,390],[320,480]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.locator('#expand-hand').tap();
  const grid=page.locator('#picker-grid'),cards=grid.locator('[data-card]'),ids=await cards.evaluateAll(ns=>ns.slice(0,2).map(n=>n.dataset.card).sort());
  const saved=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  await cards.nth(0).tap();await cards.nth(1).tap();await page.locator('#picker-clear').tap();
  const has=await page.locator('#picker-undo').count()>0;
  if(report){console.log(JSON.stringify({width,height,hasUndo:has}));await page.close();continue}
  const selected=()=>grid.locator('[aria-pressed=true]').evaluateAll(ns=>ns.map(n=>n.dataset.card).sort());
  assert.deepEqual(await selected(),[]);
  await page.locator('#picker-undo').tap();assert.deepEqual(await selected(),ids);assert.ok(await page.locator('#picker-grid').isVisible());
  await page.locator('#picker-undo').focus();await page.keyboard.press('Space');assert.equal((await selected()).length,1);
  await page.locator('#picker-undo').tap();assert.deepEqual(await selected(),[]);assert.equal(await page.locator('#picker-undo').isDisabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),saved);
  for(const selector of ['#picker-clear','#picker-undo','#picker-done','#picker-play']){
   const r=await page.locator(selector).boundingBox();assert.ok(r.x>=0&&r.x+r.width<=width+1&&r.y>=0&&r.y+r.height<=height+1,selector+' clipped');
  }
  await page.close();console.log(width+'x'+height+': PASS picker undo');
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
