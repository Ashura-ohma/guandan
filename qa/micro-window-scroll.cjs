/* Extremely small Android multi-window layouts need an accessible vertical
 * overflow fallback rather than unreadable stacked controls. Real CDP touch swipe. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const url=process.env.QA_ORIGIN||'http://127.0.0.1:8765',OUT=process.env.QA_SCREENSHOTS||'qa/screenshots';
async function swipe(cdp,w,h,up){
 const x=w/2,y0=up?h*.72:h*.25,y1=up?h*.14:h*.80;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:y0}]});
 for(let i=1;i<=8;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y0+(y1-y0)*i/8}]});await new Promise(r=>setTimeout(r,18))}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
(async()=>{fs.mkdirSync(OUT,{recursive:true});const b=await chromium.launch();try{
 const failures=[];for(const [name,width,height] of [['narrow-portrait',240,320],['square-multiwindow',280,280],['short-landscape',400,220],['wide-short',600,240]]){
  const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),p=await ctx.newPage();const cdp=await ctx.newCDPSession(p);await p.goto(url);await p.locator('#settings').tap();await p.locator('#settings-jump-display').tap();await p.locator('#card-size').selectOption('large');await p.locator('#modal-close').tap();await p.locator('[data-mode=classic]').tap();const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
  await p.setViewportSize({width,height});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await p.screenshot({path:path.join(OUT,name+'-top.png')});const scrollBefore=await p.evaluate(()=>document.scrollingElement.scrollTop),tableHeight=await p.locator('.table').evaluate(e=>e.getBoundingClientRect().height);
  await swipe(cdp,width,height,true);await p.waitForTimeout(320);await swipe(cdp,width,height,true);await p.waitForTimeout(300);
  const data=await p.evaluate(()=>({scroll:document.scrollingElement.scrollTop,iw:innerWidth,issues:['sort','expand-hand','auto','pass','hint','play'].filter(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.y<0||r.bottom>innerHeight+1||r.x<0||r.right>innerWidth+1||!(at===e||e.contains(at));})}));
  if(data.scroll<=scrollBefore||data.iw!==width||data.issues.length||tableHeight<85)failures.push({name,tableHeight,scroll:data.scroll,issues:data.issues,iw:data.iw});
  else{await p.locator('#expand-hand').tap();const card=p.locator('#picker-grid [data-card]').last();await card.focus();await p.keyboard.press('Space');assert.equal(await card.getAttribute('aria-pressed'),'true');await p.locator('#picker-done').tap();assert.equal(await p.locator('#play').isEnabled(),true);await p.locator('#clear').tap();await p.screenshot({path:path.join(OUT,name+'-controls.png')});}
  assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before,'scroll/selection must not advance game');await ctx.close();
 }
 assert.deepEqual(failures,[],'micro-window unreachable controls');console.log('PASS: real touch-scroll fallback across four tiny windows, readably sized table and reachable selection/actions');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
