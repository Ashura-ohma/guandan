/* R14: end-to-end touch interruption and accessible selection contracts. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const reportOnly=!!process.env.REPORT_ONLY;
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390],['compact',360,640]]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
   const page=await ctx.newPage(),errs=[],result={name};page.on('pageerror',e=>errs.push(e.message));
   await page.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
   await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.waitForTimeout(280);
   const selector='#hand [data-card]',buttons=page.locator(selector),first=buttons.first(),second=buttons.nth(1);
   const cdp=await ctx.newCDPSession(page);
   const coords=async button=>button.evaluate(el=>{const r=el.getBoundingClientRect();return{x:Math.round(r.left+7),y:Math.round(r.top+20)}});
   const start=await coords(first),end=await coords(buttons.nth(3));
   const touches=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
   if(await page.locator('#hand').getAttribute('data-scrollable')==='false'){
   await touches('touchStart',start);
   for(let n=1;n<=5;n++)await touches('touchMove',{x:Math.round(start.x+(end.x-start.x)*n/5),y:start.y});
   await page.waitForFunction(()=>document.querySelector('.feel-add'),null,{timeout:2000});
   await page.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
   result.clearedAtPause=await page.locator('.feel-add,.feel-drop').count()===0;
   await page.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));
   await touches('touchEnd');await page.waitForTimeout(200);
   result.noStaleSelection=await page.locator(selector+'[aria-pressed=true]').count()===0;
   }
   // A clean keyboard path works in the normal fan and the expanded picker.
   if(await page.locator('#clear').isEnabled())await page.locator('#clear').tap();
   await first.focus();await page.keyboard.press('ArrowRight');
   result.rightMoves=await second.evaluate(el=>el===document.activeElement);
   await page.keyboard.press('Space');
   result.spaceSelectsSecond=(await second.getAttribute('aria-pressed'))==='true';
   result.spokenCard=await second.getAttribute('aria-label');
   result.naturalLabel=/第[一二]副|大王|小王/.test(result.spokenCard)&&!/[♠♥♣♦]/.test(result.spokenCard);
   result.validFirst=(await page.locator('#selection-status').innerText()).startsWith('可出牌');
   const checkpoint=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber);
   if(await page.locator('#clear').isEnabled())await page.locator('#clear').tap();
   await page.locator('#expand-hand').tap();
   const p1=page.locator('#picker-grid [data-card]').first(),p2=page.locator('#picker-grid [data-card]').nth(1);
   await p1.focus();await page.keyboard.press('ArrowRight');result.pickerRightMoves=await p2.evaluate(el=>el===document.activeElement);
   await page.keyboard.press('Space');result.pickerSelectedSecond=(await p2.getAttribute('aria-pressed'))==='true';
   result.pickerExplain=(await page.locator('#picker-status').innerText()).startsWith('可出牌');
   if(process.env.QA_SCREENSHOTS){fs.mkdirSync(process.env.QA_SCREENSHOTS,{recursive:true});await page.screenshot({path:process.env.QA_SCREENSHOTS+'/'+name+'-picker-key.png'});}
   await page.locator('#picker-done').tap();
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber),checkpoint,'accessible selection must never play a card');
   console.log(JSON.stringify(result));
   if(!reportOnly){for(const [k,v] of Object.entries(result))if(!['name','spokenCard'].includes(k))assert.equal(v,true,name+' '+k)}
   assert.deepEqual(errs,[]);await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
