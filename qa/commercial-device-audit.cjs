/* Rendered device-fit regression and keyboard + touch acceptance on APK-prepared assets.
 * CSS-pixel dimensions represent available WebView area, not physical screen pixels.
 */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ORIGIN=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const OUT=process.env.QA_SCREENSHOTS||'qa/screenshots';
const DEVICES=[['tiny-portrait',320,480],['compact-portrait',320,568],['phone-portrait',390,844],['tiny-landscape',568,320],['phone-landscape',667,375],['wide-landscape',844,390],['tablet',1024,600]];
const errors=[];
async function geometry(page,name,selectors){
 return page.evaluate(({name,selectors})=>selectors.map(selector=>{
  const el=document.querySelector(selector),r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,hit=document.elementFromPoint(cx,cy),width=innerWidth,height=innerHeight;
  return {name,selector,x:Math.round(r.left*10)/10,y:Math.round(r.top*10)/10,right:Math.round(r.right*10)/10,bottom:Math.round(r.bottom*10)/10,w:Math.round(r.width*10)/10,h:Math.round(r.height*10)/10,hit:!!hit&&(el===hit||el.contains(hit)),fits:r.width>0&&r.height>0&&r.left>=-1&&r.top>=-1&&r.right<=width+1&&r.bottom<=height+1};
 }),{name,selectors});
}
const ids=(page,selector)=>page.locator(selector).evaluateAll(els=>els.map(e=>e.dataset.card).sort());
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const b=await chromium.launch();let report=[];
 try{
  for(const [name,width,height] of DEVICES){
   const ctx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'zh-CN',reducedMotion:'reduce'}),page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(name+': '+e.message));page.setDefaultTimeout(6000);
   await page.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
   if(process.env.QA_HIGH_CONTRAST==='1')await page.addInitScript(()=>localStorage.setItem('guandan-settings',JSON.stringify({highContrastUI:true})));
   await page.goto(ORIGIN);
   const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');assert.match(csp,/connect-src 'none'/);
   await page.locator('#settings').tap();await page.locator('#settings-jump-display').tap();await page.locator('#card-size').selectOption('large');
   assert.ok(await page.locator('#modal').getAttribute('aria-label'),'dialog accessible name missing');
   await page.keyboard.press('Escape');assert.equal(await page.locator('#modal').isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement.id),'settings');
   await page.locator('[data-mode=classic]').tap();
   const expected=await ids(page,'#hand [data-card]');assert.equal(expected.length,27);
   const rows=[];
   for(let k=0;k<3;k++){
    const order=(await page.locator('#sort').innerText()).split(' ')[0];
    const keys=['#home','#game-settings','#sort','#expand-hand','#auto','#pass','#hint','#play'];
    if(await page.locator('#history-top').isVisible())keys.push('#history-top');
    rows.push(...await geometry(page,name+'/'+order,keys));
    await page.screenshot({path:path.join(OUT,'audit-'+name+'-'+k+'.png'),animations:'disabled'});
    assert.deepEqual(await ids(page,'#hand [data-card]'),expected);
    await page.locator('#sort').tap();
   }
   // Independent non-overlapping picker is required; never force tap obscured card.
   await page.locator('#expand-hand').tap();
   assert.deepEqual(await ids(page,'#picker-grid [data-card]'),expected);
   const min=await page.locator('#picker-grid [data-card]').evaluateAll(els=>Math.min(...els.map(e=>Math.min(e.getBoundingClientRect().height,e.getBoundingClientRect().width))));
   assert.ok(min>=44,name+': expanded card hit target below 44px: '+min);
   const card=page.locator('#picker-grid [data-card]').first();await card.focus();await page.keyboard.press('Space');
   assert.equal(await card.getAttribute('aria-pressed'),'true');const picked=await card.getAttribute('data-card');
   await page.locator('#picker-done').tap();assert.deepEqual(await ids(page,'#hand [aria-pressed=true]'),[picked]);
   rows.push(...await geometry(page,name+'/selected',['#play','#hint']));
   await page.locator('#home').tap();await page.reload();await page.locator('#resume-table').tap();
   assert.deepEqual(await ids(page,'#hand [data-card]'),expected);
   report.push({name,width,height,pickerMinTarget:min,geometry:rows,failures:rows.filter(x=>!x.fits||!x.hit)});
   await ctx.close();console.log(name+': inspected three sorts, large cards, modal keyboard, full-size picker, resume');
  }
 }finally{await b.close();fs.writeFileSync(path.join(OUT,'commercial-device-audit.json'),JSON.stringify({errors,devices:report},null,2))}
 assert.deepEqual(errors,[]);
 const failures=report.flatMap(r=>r.failures);
 assert.deepEqual(failures,[],JSON.stringify(failures));
 console.log('PASS: real Chromium seven viewports × three card arrangements, no action clipping or hit-test blockers, large card picker keyboard and exact resume');
})().catch(e=>{console.error(e);process.exitCode=1});
