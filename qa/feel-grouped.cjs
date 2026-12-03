/* R23: real text/actual hit targets in every overlapped rank stack, plus
 * live orientation preserving keyboard focus and selected physical ids. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const reportOnly=!!process.env.REPORT_ONLY;
(async()=>{const browser=await chromium.launch();try{
 for(const [w,h] of [[390,844],[320,480],[667,375],[568,320]])for(const cardSize of ['normal','large']){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(size=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);localStorage.setItem('guandan-settings',JSON.stringify({cardSize:size,handOrder:'group'}))},cardSize);
  await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.waitForTimeout(280);
  const evaluateCoverage=()=>page.evaluate(()=>{
   const hand=document.querySelector('#hand'),stats={covered:0,obscured:0,unhittable:0,maxPx:0,scrollReported:hand.dataset.scrollable==='true',scrollActual:hand.scrollWidth>hand.clientWidth+1};
   for(const stack of hand.querySelectorAll('.rank-stack')){
    const cards=[...stack.querySelectorAll('.card')];
    for(let i=0;i<cards.length-1;i++){
     const card=cards[i],next=cards[i+1];if(card.classList.contains('joker'))continue;
     card.scrollIntoView({block:'nearest',inline:'nearest'});const below=next.getBoundingClientRect();
     const rank=card.querySelector('.stack-rank'),suit=card.querySelector('.stack-suit,.suit');
     let label;if(rank)label=rank.getBoundingClientRect();else{const r=document.createRange();r.selectNode(card.firstChild);label=r.getBoundingClientRect();}
     const sr=suit.getBoundingClientRect(),overflow=Math.max(0,Math.max(label.bottom,sr.bottom)-below.top);
     stats.covered++;stats.maxPx=Math.max(stats.maxPx,overflow);if(overflow>0.5)stats.obscured++;
     for(const rect of [label,sr])if(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)?.closest('[data-card]')!==card){stats.unhittable++;break}
    }
   }
   stats.maxPx=+stats.maxPx.toFixed(1);return stats;
  });
  const before=await evaluateCoverage();
  if(process.env.QA_SCREENSHOTS){fs.mkdirSync(process.env.QA_SCREENSHOTS,{recursive:true});await page.locator('#hand').evaluate(n=>n.scrollLeft=0);await page.screenshot({path:process.env.QA_SCREENSHOTS+'/'+w+'x'+h+'-'+cardSize+'.png'});}
  // A real finger on the first covered ordinary rank must select that physical card.
  const tapped=await page.evaluate(()=>{const card=[...document.querySelectorAll('.rank-stack .card')].find(c=>!c.classList.contains('joker')&&c.closest('.stack-slot').nextElementSibling);card.scrollIntoView({block:'nearest',inline:'nearest'});const r=card.getBoundingClientRect();return{id:card.dataset.card,x:Math.round(r.left+8),y:Math.round(r.top+7)}});
  await page.touchscreen.tap(tapped.x,tapped.y);
  await page.waitForFunction(id=>document.querySelector('#hand [data-card="'+id+'"]')?.getAttribute('aria-pressed')==='true',tapped.id,{timeout:2000});
  await page.waitForTimeout(150);
  const selectedCoverage=await evaluateCoverage();
  const saved=await page.evaluate(()=>localStorage.getItem('guandan-game'));
  const target=page.locator('#hand [data-card="'+tapped.id+'"]');await target.focus();
  await page.setViewportSize({width:h,height:w});await page.waitForTimeout(160);
  const focused=await target.evaluate(n=>document.activeElement===n);
  const selected=await target.getAttribute('aria-pressed')==='true';
  const box=await target.boundingBox(),handBox=await page.locator('#hand').boundingBox();
  const focusedInView=box.x>=handBox.x-1&&box.x+box.width<=handBox.x+handBox.width+1;
  assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),saved,'rotation altered save');
  const post={size:w+'x'+h,cardSize,before,selectedCoverage,focused,selected,focusedInView};
  console.log(JSON.stringify(post));if(!reportOnly){
   assert.ok(before.covered>0);
   assert.equal(before.obscured,0);assert.equal(before.unhittable,0);
   assert.equal(selectedCoverage.obscured,0);assert.equal(selectedCoverage.unhittable,0);
   assert.equal(before.scrollReported,before.scrollActual,'accurate grouped overflow flag');
   assert.ok(focused&&selected&&focusedInView,'rotation kept actual focused selected card visible');
  }
  assert.deepEqual(errors,[]);await ctx.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
