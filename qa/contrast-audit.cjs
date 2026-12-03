/* Pixel-backed contrast sampling for foreground text over rendered (including gradient) backgrounds.
 * Sampled targets, not a full WCAG conformance scan. Uses normal/large text thresholds.
 */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.QA_SCREENSHOTS||'qa/screenshots';
const url=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const viewports=[['portrait',390,844],['landscape',844,390]];
async function sample(page,selector){
 const el=page.locator(selector).first();if(!await el.isVisible())return null;
 const props=await el.evaluate(e=>{const s=getComputedStyle(e);const rect=e.getBoundingClientRect();let opacity=1;for(let n=e;n;n=n.parentElement)opacity*=Number(getComputedStyle(n).opacity);const text=[...e.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());const boxes=text.flatMap(n=>{const r=document.createRange();r.selectNodeContents(n);return [...r.getClientRects()].map(b=>({left:b.left,top:b.top,right:b.right,bottom:b.bottom}))});return {color:s.color,fontSize:parseFloat(s.fontSize),fontWeight:Number(s.fontWeight),opacity,boxes,rect:rect.toJSON(),disabled:e.disabled??false};});
 if(!props.boxes.length||props.disabled)return null;
 const before=await page.screenshot({animations:'disabled'});const previous=await el.evaluate(e=>{const value=e.getAttribute('style');e.style.setProperty('color','transparent','important');e.style.setProperty('text-shadow','none','important');return value});
 let after;try{after=await page.screenshot({animations:'disabled'})}finally{await el.evaluate((e,v)=>{if(v===null)e.removeAttribute('style');else e.setAttribute('style',v)},previous)}
 return await page.evaluate(async({before,after,props,selector})=>{
  const decode=async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);return {pixels:x.getImageData(0,0,img.width,img.height).data,w:img.width,h:img.height}};
  const [a,b]=await Promise.all([decode(before),decode(after)]);const rgb=props.color.match(/[\d.]+/g)?.map(Number)||[];if(rgb.length<3)return null;
  const alpha=(rgb[3]??1)*props.opacity;
  const linear=v=>{let t=v/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4};const lum=ar=>linear(ar[0])*.2126+linear(ar[1])*.7152+linear(ar[2])*.0722;
  const ratios=[];let maxDiff=0;
  for(const box of props.boxes){ for(let y=Math.max(0,Math.floor(box.top));y<Math.min(b.h,Math.ceil(box.bottom));y++)for(let x=Math.max(0,Math.floor(box.left));x<Math.min(b.w,Math.ceil(box.right));x++){
   const k=(y*b.w+x)*4;const diff=Math.abs(a.pixels[k]-b.pixels[k])+Math.abs(a.pixels[k+1]-b.pixels[k+1])+Math.abs(a.pixels[k+2]-b.pixels[k+2]);if(diff<30)continue;maxDiff=Math.max(maxDiff,diff);
   const bg=[b.pixels[k],b.pixels[k+1],b.pixels[k+2]],fg=rgb.slice(0,3).map((v,i)=>v*alpha+bg[i]*(1-alpha));const l1=lum(bg),l2=lum(fg);ratios.push((Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05));
  }}
  if(!ratios.length)return null;ratios.sort((a,b)=>a-b);const min=ratios[Math.floor(ratios.length*.05)];const threshold=props.fontSize>=24||(props.fontSize>=18.667&&props.fontWeight>=700)?3:4.5;
  return {selector,ratio:Math.round(min*100)/100,threshold,sampledPixels:ratios.length,fontSize:props.fontSize,opacity:props.opacity,color:props.color,observed:maxDiff>0,pass:min>=threshold};
 },{before:before.toString('base64'),after:after.toString('base64'),props,selector});
}
(async()=>{fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch();const report=[];try{
 for(const [name,width,height] of viewports){const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'zh-CN',reducedMotion:'reduce'});const page=await context.newPage();if(process.env.QA_VENUE==='bamboo'||process.env.QA_HIGH_CONTRAST==='1')await page.addInitScript(s=>{localStorage.setItem('guandan-settings',JSON.stringify(s))},{venue:process.env.QA_VENUE==='bamboo'?'bamboo':'lantern',highContrastUI:process.env.QA_HIGH_CONTRAST==='1'});await page.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});await page.goto(url);await page.evaluate(()=>document.fonts.ready);
  const rows=[];const check=async(stage,selectors)=>{for(const s of selectors){const m=await sample(page,s);if(m)rows.push({stage,...m})}};
  await check('lobby',['.hero p','.hero h1','.hero h1 span','.mode.primary h2','.mode.primary p','.mode-grid .mode h2','.mode-grid .mode p','.stats span']);
  await page.locator('[data-mode=classic]').tap();await page.locator('#hint').tap();
  await check('table',['#table-status','#selection-status','#hint','#play','#hand-count','.seat-name','.seat-name small','.remaining','.card:not(.joker)']);
  await page.locator('#game-settings').tap();
  await check('settings',['#modal h2','.settings-row span','.settings-row small','#coach-toggle']);await page.locator('#settings-jump-audio').tap();await check('settings-audio',['.volume-row label','#settings-audio .settings-row span']);
  report.push({name,width,height,rows});await context.close();
 }
}finally{await browser.close();fs.writeFileSync(path.join(out,'contrast-audit.json'),JSON.stringify({method:'rendered background beneath changed glyph pixels; conservative 5th percentile; opacity accounted for; sampled visible direct text only',viewports:report},null,2))}
const all=report.flatMap(v=>v.rows.map(r=>({viewport:v.name,...r})));assert.ok(all.length>=18,'contrast sample insufficient');console.log(JSON.stringify({n:all.length,failures:all.filter(r=>!r.pass)},null,2));if(process.env.QA_CONTRAST_GATE==='1')assert.deepEqual(all.filter(r=>!r.pass),[]);
})().catch(e=>{console.error(e);process.exitCode=1});
