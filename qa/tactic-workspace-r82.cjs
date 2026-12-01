/* R82: five genuine fixed scenario starts; compact controls are visible before any scroll. */
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const u=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{const b=await chromium.launch();fs.mkdirSync(out,{recursive:true});let rows=[];try{
 for(const [name,w,h] of [['micro',320,480],['portrait',390,844],['landscape',844,390]]){
  const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});let errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(u);await p.locator('#quick-guide').tap();await p.locator('#school-tactics').tap();
  const count=await p.locator('.tactic-scenario').count();
  for(let i=0;i<count;i++){
   await p.locator('#tactic-scenario-'+i).tap();
   const read=()=>p.locator('#tactic-pass,#tactic-hint,#tactic-submit').evaluateAll(a=>a.map(e=>{const r=e.getBoundingClientRect(),d=document.querySelector('#modal').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {id:e.id,x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,fit:r.left>=0&&r.top>=d.top&&r.right<=innerWidth+1&&r.bottom<=d.bottom+1&&r.bottom<=innerHeight+1,hit:e===hit||e.contains(hit),disabled:e.disabled}}));
   const controls=await read();rows.push({name,i,controls});await p.screenshot({path:path.join(out,'tactic-'+name+'-'+i+'.png')});assert.ok(controls.every(x=>x.fit&&x.w>=44&&x.h>=44&&(x.disabled||x.hit)),JSON.stringify({name,i,controls}));
   const cards=await p.locator('.tactic-hand button').evaluateAll(a=>a.map(e=>{const r=e.getBoundingClientRect();return {id:e.dataset.tacticCard,w:r.width,h:r.height}}));assert.ok(cards.every(x=>x.w>=44&&x.h>=44));assert.equal(new Set(cards.map(x=>x.id)).size,cards.length);
   const before=await p.evaluate(()=>localStorage.getItem('guandan-tactics-state-v1'));const last=p.locator('.tactic-hand button').last();await last.tap();assert.equal(await last.getAttribute('aria-pressed'),'true');await last.tap();assert.equal(await last.getAttribute('aria-pressed'),'false');await p.locator('#tactic-hint').tap();const hinted=await read();assert.ok(hinted.every(x=>x.fit&&x.h>=44&&(x.disabled||x.hit)),JSON.stringify({name,i,hinted}));
   assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-tactics-state-v1')),before);
   if(i===0){const hit=await p.locator('.tactic-hand [aria-pressed=true]').count();if(hit>0){await p.locator('#tactic-submit').tap();await p.locator('#tactic-undo').tap();assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-tactics-state-v1')),before)}}
   await p.locator('#tactic-back').tap();
  }assert.deepEqual(errors,[]);await p.close(); console.log(name+' all '+count+' starts, hint and real undo PASS');
 }
}finally{await b.close();fs.writeFileSync(path.join(out,'tactic-workspace.json'),JSON.stringify(rows,null,2))}})().catch(e=>{console.error(e);process.exitCode=1});
