/* Real keyboard interaction through successive modal screens. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [width,height] of [[390,844],[844,390],[320,480]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.goto(origin);await page.locator('#help').focus();await page.keyboard.press('Enter');
  const focusedTitle=()=>page.locator('#modal-content h2').first().evaluate(e=>e===document.activeElement);
  const initial=await focusedTitle();
  await page.locator('#school-start').focus();await page.keyboard.press('Enter');
  const nested=await focusedTitle();
  await page.locator('#school-lesson-0').focus();await page.keyboard.press('Enter');const lesson=await focusedTitle();
  await page.keyboard.press('Escape');await page.locator('#modal').waitFor({state:'hidden'});
  const restored=await page.locator('#help').evaluate(e=>e===document.activeElement);
  console.log(JSON.stringify({width,height,initial,nested,lesson,restored}));if(!report)assert.ok(initial&&nested&&lesson&&restored);
  await page.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
