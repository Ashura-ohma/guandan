/* Exercise shipped Android web assets with deterministic deals and real touch input.
 * This is a Chromium rendering test, not Android installation or native WebView QA.
 */
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ORIGIN = process.env.QA_ORIGIN || 'http://127.0.0.1:8765';
const OUT = process.env.QA_SCREENSHOTS || 'qa/screenshots';
const SIZES = [['portrait',390,844],['landscape',844,390],['compact',360,640]];
const seed = 0x4a414445;
const pressed = '#hand [data-card][aria-pressed="true"]';
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('guandan-game')));
const ids = cards => cards.map(c => c.id).sort();
const visibleIDs = (page, selector) => page.locator(selector).evaluateAll(els => els.map(e=>e.dataset.card).sort());
async function capture(page,name){await page.screenshot({path:path.join(OUT,`${name}.png`),animations:'disabled'});}
async function fits(page,selector,name) {
  const box=await page.locator(selector).boundingBox(); const {width,height}=page.viewportSize();
  assert.ok(box && box.width>0 && box.height>0 && box.x>=-1 && box.y>=-1 && box.x+box.width<=width+1 && box.y+box.height<=height+1,`${name} ${selector} clipped: ${JSON.stringify(box)}`);
}
async function run(browser,[name,width,height]) {
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'zh-CN'});
  const page=await ctx.newPage();page.setDefaultTimeout(7500);
  const errors=[], external=[], failed=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', msg=>{if(msg.type()==='error' && !msg.text().includes('favicon.ico')) errors.push(msg.text())});
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.protocol==='http:'||url.protocol==='https:'){
      if(url.origin!==new URL(ORIGIN).origin){external.push(url.href);return route.abort();}
    }return route.continue();
  });
  page.on('response', r=>{if(r.status()>=400 && !r.url().endsWith('/favicon.ico'))failed.push(`${r.status()} ${r.url()}`)});
  await page.addInitScript(seed=>{let n=seed>>>0;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);window.__qaCsp=[];document.addEventListener('securitypolicyviolation',e=>window.__qaCsp.push(e.violatedDirective+': '+e.blockedURI));},seed);
  try {
    await page.goto(ORIGIN);
    const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.match(csp,/connect-src 'none'/,'must serve prepared Android assets, not repository sources');
    await page.evaluate(()=>document.fonts.ready);await capture(page,`${name}-lobby`);
    await page.locator('[data-mode=classic]').tap();
    await page.locator('#game').waitFor({state:'visible'});
    const initial=await saved(page);assert.equal(initial.mode,'classic');assert.equal(initial.state.moveNumber,0);assert.equal(initial.state.turn,0);
    assert.equal(initial.state.hands[0].length,27);assert.deepEqual(await visibleIDs(page,'#hand [data-card]'),ids(initial.state.hands[0]));
    assert.equal(await page.locator('#pass').isDisabled(),true);assert.equal(await page.locator('#play').isDisabled(),true);
    for (const selector of ['#play','#hint','#pass','#expand-hand','#home']) await fits(page,selector,name);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${name}: page overflow`);
    await capture(page,`${name}-table`);
    // Use real touches on the exposed leading corner: card centres overlap by design.
    const first=page.locator('#hand [data-card]').first(); const cardId=await first.getAttribute('data-card');
    await first.tap({position:{x:5,y:9}});assert.deepEqual(await visibleIDs(page,pressed),[cardId]);
    assert.equal(await page.locator('#play').isEnabled(),true);
    await page.locator('#undo').tap();assert.deepEqual(await visibleIDs(page,pressed),[]);
    await page.locator('#hint').tap();assert.ok(await page.locator(pressed).count()>0,'hint must select cards');
    assert.equal((await saved(page)).state.moveNumber,0,'hint must never play for player');
    await page.locator('#clear').tap();
    await page.locator('#expand-hand').tap();assert.equal(await page.locator('#picker-grid [data-card]').count(),27);
    await page.locator('#picker-grid [data-card]').first().tap();assert.deepEqual(await visibleIDs(page,'#picker-grid [aria-pressed="true"]'),[cardId]);
    await page.locator('#picker-done').tap();assert.deepEqual(await visibleIDs(page,pressed),[cardId]);
    await page.locator('#play').tap();
    const played=await saved(page);const event=played.state.history[0];assert.equal(event.type,'play');assert.equal(event.seat,0);assert.deepEqual(ids(event.cards),[cardId]);
    assert.equal(played.state.hands[0].length,26);assert.deepEqual(await visibleIDs(page,'#hand [data-card]'),ids(played.state.hands[0]));
    // Wait for AI replies before freezing state at a real human turn, rather than racing the timer.
    await page.waitForFunction(()=>!document.querySelector('#hint').disabled,null,{timeout:30000});
    const afterAI=await saved(page);assert.equal(afterAI.state.turn,0);assert.ok(afterAI.state.moveNumber>=4,'AI turn chain did not complete');
    await capture(page,`${name}-trick`);
    await page.locator('#home').tap();await page.locator('#resume-table').waitFor({state:'visible'});
    const archived=await saved(page);assert.deepEqual(archived,afterAI);
    const cspBefore=await page.evaluate(()=>window.__qaCsp);await page.reload();
    assert.equal(await page.locator('#lobby').isVisible(),true);assert.deepEqual(await saved(page),archived);
    await page.locator('#resume-table').tap();await page.locator('#game').waitFor({state:'visible'});
    assert.deepEqual(await visibleIDs(page,'#hand [data-card]'),ids(archived.state.hands[0]));
    assert.equal(await page.locator('#hint').isEnabled(),true);await page.locator('#home').tap();
    assert.deepEqual(await saved(page),archived,'resume must preserve deck, history, levels, turn and mode');
    assert.deepEqual([...cspBefore,...await page.evaluate(()=>window.__qaCsp)],[],`${name} policy violations`);
    assert.deepEqual({errors,external,failed},{errors:[],external:[],failed:[]},`${name} runtime, offline and resource assertions`);
    console.log(`${name} ${width}×${height}: PASS · 27 cards, actual touch + undo + hint + picker play, AI, persisted precise resume`);
    return {name,width,height,firstHand:ids(initial.state.hands[0]),played:cardId};
  } catch(e) {try{await capture(page,`${name}-failure`)}catch{}throw e;}finally{await ctx.close()}
}
(async()=>{fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch();try{
  const rows=[];for(const size of SIZES) rows.push(await run(browser,size));
  for(const row of rows.slice(1))assert.deepEqual(row.firstHand,rows[0].firstHand,'all viewports must render the same deal');
  fs.writeFileSync(path.join(OUT,'qa.json'),JSON.stringify({seed,browser:browser.version(),viewports:rows},null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
