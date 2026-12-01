'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [width,height] of [[390,844],[844,390],[320,480]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  await page.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
  await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.locator('#expand-hand').tap();
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);
  const cards=state.hands[0],rank=cards.find(c=>c.rank!==state.level&&c.rank<=14&&cards.filter(d=>d.rank===c.rank).length>=3).rank;
  const group=cards.filter(c=>c.rank===rank).map(c=>c.id).sort(),other=cards.find(c=>c.rank!==rank).id;
  const grid=page.locator('#picker-grid'),choose=id=>grid.locator('[data-card="'+id+'"]').tap(),selected=()=>grid.locator('[aria-pressed=true]').evaluateAll(ns=>ns.map(n=>n.dataset.card).sort());
  const saved=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  await choose(group[0]);const exists=await page.locator('#picker-group').count()>0;
  if(report){console.log(JSON.stringify({width,height,hasGroup:exists}));await page.close();continue}
  await page.locator('#picker-group').tap();assert.deepEqual(await selected(),group);
  await page.locator('#picker-undo').tap();assert.deepEqual(await selected(),[group[0]]);
  await choose(other);assert.equal(await page.locator('#picker-group').isVisible(),false);
  await page.locator('#picker-undo').tap();
  await page.locator('#picker-group').focus();await page.keyboard.press('Space');assert.deepEqual(await selected(),group);
  await page.locator('#picker-group').tap();assert.deepEqual(await selected(),[]);
  await page.locator('#picker-undo').tap();assert.deepEqual(await selected(),group);
  assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),saved);
  await page.close();console.log(width+'x'+height+': PASS same-rank group');
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
