/* Reproducible UI responsiveness checks; run against prepared, served Android
 * resources. REPORT_ONLY=1 records a historical baseline without the new gates. */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const gate=!process.env.REPORT_ONLY;
(async()=>{
 const browser=await chromium.launch();
 try {
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390],['compact',360,640]]){
   const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
    window.dealMoves=[];const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){if(this.matches('.hand-row,.hand-groups'))window.dealMoves.push(...frames);return animate.call(this,frames,options)};
   });
   await page.goto(origin);
   await page.locator('[data-mode=classic]').tap();
   const first=page.locator('#hand [data-card]').first(),id=await first.getAttribute('data-card');
   const cdp=await context.newCDPSession(page);
   // Unlike locator.tap(), this isn't delayed until animation completes.
   const hit=await first.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.left+7,y:r.top+12}});
   const t0=Date.now();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[hit]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await page.waitForFunction(id=>[...document.querySelectorAll('#hand [aria-pressed=true]')].some(e=>e.dataset.card===id),id,{timeout:2400});
   const firstTouchMs=Date.now()-t0;
   const stableDeals=await page.evaluate(()=>window.dealMoves.every(frame=>!('transform' in frame)));
   await page.evaluate(()=>{
    const hand=document.querySelector('#hand');window.handRebuilds=0;window.handReplacedCards=0;
    new MutationObserver(entries=>{for(const entry of entries){if(entry.target!==hand)continue;window.handRebuilds++;window.handReplacedCards+=[...entry.removedNodes].reduce((sum,n)=>sum+(n.querySelectorAll?.('[data-card]').length||0),0)}}).observe(hand,{childList:true});
   });
   await page.locator('#play').tap();
   const afterOwn=await page.locator('#hand [data-card]').first().elementHandle();
   await afterOwn.evaluate(el=>el.focus({preventScroll:true}));
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber>=2,null,{timeout:8000});
   const stillThere=await afterOwn.evaluate(el=>el.isConnected);
   const focusStill=await afterOwn.evaluate(el=>el===document.activeElement);
   const beforeHint=await page.evaluate(()=>({rebuilds:window.handRebuilds,replaced:window.handReplacedCards}));
   const selected=await page.locator('#hand [data-card]').first().getAttribute('data-card');
   await page.waitForFunction(()=>!document.querySelector('#hint').disabled,null,{timeout:25000});
   // Compare operation wall time in the same page (diagnostic, not a flaky threshold).
   const hintTiming=await page.evaluate(()=>{
    const times=[];const hint=document.querySelector('#hint'),clear=document.querySelector('#clear');
    const status=document.querySelector('#played .trick-number');const before=window.handRebuilds;for(let i=0;i<10;i++){const t=performance.now();hint.click();clear.click();times.push(performance.now()-t)}
    return new Promise(resolve=>queueMicrotask(()=>resolve({avgMs:+(times.reduce((a,b)=>a+b)/times.length).toFixed(2),rebuilds:window.handRebuilds-before,tablePreserved:status.isConnected})))
   });
   const report={name,firstTouchMs,stableDeals,stillThere,focusStill,afterFirstRival:beforeHint,hintTiming};
   console.log(JSON.stringify(report));
   if(gate){assert.ok(stableDeals,name+' fixed geometry during deal');assert.ok(stillThere&&focusStill,name+' AI retained the actual focused card');assert.equal(hintTiming.rebuilds,0,name+' hint/clear reuse hand controls');assert.ok(hintTiming.tablePreserved,name+' hint does not rerender the table')}
   assert.deepEqual(errors,[]);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
