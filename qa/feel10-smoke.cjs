// Real touch, animation ownership, static state and reduced-motion validation.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch();try{
 for(const [width,height] of [[390,844],[844,390]])for(const reducedMotion of ['no-preference','reduce']){
  const c=await b.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion});
  const p=await c.newPage(),err=[];p.on('pageerror',e=>err.push(e.message));
  await p.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
   const native=Element.prototype.animate;window.__feel=[];
   Element.prototype.animate=function(frames,opts){if(this.classList.contains('mini-hand')||this.classList.contains('pass-badge'))window.__feel.push({frames,opts});return native.call(this,frames,opts)}
  });
  await p.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await p.locator('[data-mode=classic]').tap();
  await p.waitForTimeout(300);const fan=p.locator('#hand [data-card]'),status=p.locator('#selection-status');
  const checkpoint=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber);
  assert.equal(await checkpoint(),0);
  if(await p.locator('#hand').getAttribute('data-scrollable')==='false'){
   await fan.last().tap();assert.equal(await p.locator('#hand [data-card][aria-pressed=true]').count(),1);
   const cdp=await c.newCDPSession(p),loc=async(i)=>fan.nth(i).evaluate(e=>{const r=e.getBoundingClientRect();return{x:Math.round(r.left+7),y:Math.round(r.top+18)}}),a=await loc(0),z=await loc(3);
   const touch=(type,q)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:q?[q]:[]});
   await touch('touchStart',a);for(let i=1;i<=5;i++)await touch('touchMove',{x:Math.round(a.x+(z.x-a.x)*i/5),y:a.y});
   await p.waitForFunction(()=>!!document.querySelector('#selection-status')?.dataset.strokePreview);
   assert.match(await status.getAttribute('data-stroke-preview'),/连选 4 张.*共 5 张/);assert.equal(await fan.locator('xpath=self::*[@aria-pressed="true"]').count(),1);
   assert.match(await status.evaluate(e=>getComputedStyle(e,'::after').content),/松手确认/);
   await touch('touchEnd');await p.waitForFunction(()=>!document.querySelector('#selection-status')?.dataset.strokePreview);
   assert.equal(await p.locator('#hand [data-card][aria-pressed=true]').count(),5);
   await p.locator('#undo').tap();assert.equal(await p.locator('#hand [data-card][aria-pressed=true]').count(),1,'exactly one undo despite touch click recovery');
   await p.locator('#undo').tap();assert.equal(await p.locator('#hand [data-card][aria-pressed=true]').count(),0);
  }
  assert.equal(await checkpoint(),0);
  // A visible identity marker cannot survive an innerHTML rewrite.
  await p.evaluate(()=>{document.querySelector('#seat-2 .avatar').__identity=37;document.querySelector('#play-seat-3 .play-owner').__identity=42});
  await p.evaluate(()=>window.dispatchEvent(new Event('resize')));
  assert.equal(await p.locator('#seat-2 .avatar').evaluate(e=>e.__identity),37);
  assert.equal(await p.locator('#play-seat-3 .play-owner').evaluate(e=>e.__identity),42);
  await p.locator('#hint').tap();await p.locator('#play').tap();
  assert.equal(await checkpoint(),1);
  const dock=p.locator('#play-seat-0');assert.equal(await dock.getAttribute('data-recent'),'true');
  assert.match(await dock.locator('.play-order').innerText(),/第 1 手/);
  const log=await p.evaluate(()=>window.__feel);assert.equal(log.length,reducedMotion==='reduce'?0:1);
  if(log.length){assert.match(log[0].frames[0].transform,/translate\(0px,21px\)/);assert.ok(log[0].opts.duration<=300);}
  // Rotation / ordinary redraw should not fake another card landing.
  await p.evaluate(()=>window.dispatchEvent(new Event('resize')));
  assert.equal(await p.evaluate(()=>window.__feel.length),log.length);
  assert.deepEqual(err,[]);await c.close();console.log(width+'×'+height+' '+reducedMotion+' live drag/count, exact commit and no duplicate landing PASS');
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
