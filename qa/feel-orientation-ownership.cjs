/* Actual browser interactions with controlled capability rejection/async
 * promises, not a physical Android orientation claim. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});await p.goto(origin);await p.locator('[data-mode=classic]').tap();
 await p.evaluate(()=>Object.defineProperty(screen.orientation,'lock',{value:()=>Promise.reject(new DOMException('Controlled denial','NotSupportedError')),configurable:true}));
 await p.locator('#orientation').tap();await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('自动旋转'));
 const denied={label:await p.locator('#orientation').innerText(),fullscreen:await p.evaluate(()=>!!document.fullscreenElement)};console.log(JSON.stringify({width,height,denied}));
 if(!report){
  assert.equal(denied.label,'横屏');assert.equal(denied.fullscreen,false);
  await p.evaluate(()=>{window.qaLocks=0;Object.defineProperty(screen.orientation,'lock',{value:()=>{window.qaLocks++;return new Promise(resolve=>window.qaResolve=resolve)},configurable:true});Object.defineProperty(screen.orientation,'unlock',{value:()=>{},configurable:true})});
  await p.locator('#orientation').tap();await p.waitForFunction(()=>window.qaLocks===1);
  await p.locator('#orientation').evaluate(b=>b.onclick());assert.equal(await p.evaluate(()=>window.qaLocks),1,'queued second tap ignored while busy');
  await p.evaluate(()=>window.qaResolve());await p.waitForFunction(()=>document.querySelector('#orientation').textContent==='自动旋转'&&!document.querySelector('#orientation').disabled);
  assert.equal(await p.evaluate(()=>!!document.fullscreenElement),true);
  await p.locator('#orientation').tap();await p.waitForFunction(()=>document.querySelector('#orientation').textContent==='横屏'&&!document.querySelector('#orientation').disabled);
  assert.equal(await p.evaluate(()=>!!document.fullscreenElement),false);
 }
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
