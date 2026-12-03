/* Real DOM interaction + deliberately delayed queued callback, not a claim
 * that Chromium naturally races on every run. An epoch must revoke ownership. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [width,height] of [[390,844],[844,390]])for(const action of ['takeover','lobby','pause-resume']){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.addInitScript(()=>{window.qaQueued=[];const real=setTimeout;window.setTimeout=(fn,ms,...args)=>{if([650,1300,1900].includes(ms))window.qaQueued.push(()=>fn(...args));return real(fn,ms,...args)}});
  await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.locator('#auto').tap();
  assert.ok(await page.evaluate(()=>window.qaQueued.length));
  if(action==='takeover')await page.locator('#auto').tap();else if(action==='lobby')await page.locator('#home').tap();else await page.evaluate(()=>{window.dispatchEvent(new Event('guandan-pause'));window.dispatchEvent(new Event('guandan-resume'))});
  const before=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  await page.evaluate(()=>window.qaQueued[0]());
  const after=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  const unchanged=after===before;
  console.log(JSON.stringify({width,height,action,unchanged}));
  if(!report)assert.ok(unchanged,action+' stale callback must not play');
  await page.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
