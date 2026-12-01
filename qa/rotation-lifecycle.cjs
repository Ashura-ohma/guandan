/* Native lifecycle contract simulated on the packaged frontend; not an emulator. */
'use strict';
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const read=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
const snapshot=page=>page.locator('#hand [data-card][aria-pressed=true]').evaluateAll(els=>els.map(e=>e.dataset.card).sort());
(async()=>{
 const browser=await chromium.launch();try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');
 const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');assert.match(csp,/connect-src 'none'/);
 // Enable fast AI in the product's own settings. Real input, not a bypassed handler.
 await page.locator('#settings').tap();await page.locator('#settings-jump-display').tap();await page.locator('#speed').selectOption('fast');await page.locator('#modal-close').tap();
 await page.locator('[data-mode=classic]').tap();await page.locator('#hint').tap();
 const selected=await snapshot(page);assert.ok(selected.length>0);const opening=await read(page);
 for (const viewport of [{width:844,height:390},{width:360,height:640},{width:390,height:844}]) {
  await page.setViewportSize(viewport);await page.waitForFunction(({width,height})=>innerWidth===width&&innerHeight===height,viewport);
  assert.deepEqual(await snapshot(page),selected,'rotation discarded the active selection');
  const box=await page.locator('#play').boundingBox();assert.ok(box && box.y+box.height<=viewport.height+1);
  assert.deepEqual(await read(page),opening,'rotation mutated the game');
 }
 await page.locator('#play').tap();await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
 const paused=await read(page);assert.notEqual(paused.state.turn,0);assert.equal(paused.state.moveNumber,1);
 // Wall time deliberately exceeds two 650-ms turns; keeping time frozen could hide a leaked callback.
 await new Promise(resolve=>setTimeout(resolve,1500));assert.deepEqual(await read(page),paused,'AI moved during pause');
 await page.evaluate(()=>{window.dispatchEvent(new Event('guandan-resume'));window.dispatchEvent(new Event('guandan-resume'))});
 await page.waitForFunction(()=>!document.querySelector('#hint').disabled,null,{timeout:15000});
 const resumed=await read(page);assert.equal(resumed.state.moveNumber,4);assert.deepEqual(resumed.state.history.map(h=>h.seat),[0,1,2,3]);
 await new Promise(resolve=>setTimeout(resolve,800));assert.deepEqual(await read(page),resumed,'duplicate AI callback after resume');
 await page.locator('#home').tap();await page.reload();await page.locator('#resume-table').tap();
 assert.equal(await page.locator('#hand [data-card]').count(),resumed.state.hands[0].length);
 assert.equal(await page.locator('#hint').isEnabled(),true);assert.deepEqual(await read(page),resumed);assert.deepEqual(errors,[]);
 console.log('PASS: three live rotations preserve selection and deal; pause arrests AI, duplicate resume produces exactly one turn per AI; reload exact progress');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
