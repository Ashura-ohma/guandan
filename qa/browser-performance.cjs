/* Real Chromium entry-point timings, on emulated mobile CPU (not phone hardware). */
'use strict';
const {chromium}=require('playwright');const assert=require('node:assert/strict');const fs=require('node:fs');const {performance}=require('node:perf_hooks');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const measurements={coldLobby:[],dealAndPaint:[],tapAndPaint:[],hintAndPaint:[],openPickerAndPaint:[],resumeAndPaint:[],longTasks:[]};
const stats=a=>{const b=a.slice().sort((a,b)=>a-b),q=p=>Math.round(b[Math.ceil(b.length*p)-1]*10)/10;return {samples:b.length,p50:q(.5),p95:q(.95),max:q(1)}};
const paint=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function measure(page,bucket,operation){const start=performance.now();await operation();await paint(page);measurements[bucket].push(performance.now()-start);}
(async()=>{
 const browser=await chromium.launch();try{
 for(let i=0;i<8;i++){
   const context=await browser.newContext({viewport:i%2===0?{width:390,height:844}:{width:844,height:390},isMobile:true,hasTouch:true,locale:'zh-CN'});
   try{
     const page=await context.newPage();const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.addInitScript(seed=>{let n=seed>>>0;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);window.__qaLong=[];try{new PerformanceObserver(list=>window.__qaLong.push(...list.getEntries().map(e=>e.duration))).observe({entryTypes:['longtask']})}catch{}},0x4755414e+i);
     await measure(page,'coldLobby',async()=>{await page.goto(origin);await page.locator('[data-mode=classic]').waitFor({state:'visible'});await page.evaluate(()=>document.fonts.ready)});
     await measure(page,'dealAndPaint',async()=>{await page.locator('[data-mode=classic]').tap();await page.locator('#hand [data-card]').first().waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#hint').disabled)});
     assert.equal(await page.locator('#hand [data-card]').count(),27);
     const card=page.locator('#hand [data-card]').first();
     await measure(page,'tapAndPaint',async()=>{await card.tap({position:{x:5,y:9}});assert.equal(await card.getAttribute('aria-pressed'),'true')});
     await page.locator('#clear').tap();
     await measure(page,'hintAndPaint',async()=>{await page.locator('#hint').tap();assert.ok(await page.locator('#hand [aria-pressed=true]').count()>0)});
     await measure(page,'openPickerAndPaint',async()=>{await page.locator('#expand-hand').tap();assert.equal(await page.locator('#picker-grid [data-card]').count(),27)});
     await page.locator('#picker-done').tap();await page.locator('#home').tap();
     const before=await page.evaluate(()=>window.__qaLong);await page.reload();
     await measure(page,'resumeAndPaint',async()=>{await page.locator('#resume-table').tap();assert.equal(await page.locator('#hand [data-card]').count(),27)});
     measurements.longTasks.push(...before,...await page.evaluate(()=>window.__qaLong));assert.deepEqual(errors,[]);
   }finally{await context.close()}
 }
 const data={browser:browser.version(),cpuThrottle:4,units:'milliseconds',note:'Includes automation protocol overhead and two animation frames; no native device timing or FPS claim',metrics:Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,v.length?stats(v):{samples:0}]))};
 console.log(JSON.stringify(data,null,2));if(process.env.QA_PERF_JSON)fs.writeFileSync(process.env.QA_PERF_JSON,JSON.stringify(data,null,2)+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
