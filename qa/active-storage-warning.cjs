/* Persistent active-table checkpoint status, actual temporary quota fault and manual retry. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch();try{
 for(const [name,w,h] of [['portrait',390,844],['short-landscape',568,320],['micro',240,320]]){
  const p=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true,locale:'zh-CN'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{window.qaBlockGame=true;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='guandan-game'&&window.qaBlockGame)throw new DOMException('quota','QuotaExceededError');return real.call(this,k,v)}});
  await p.goto(origin);await p.locator('[data-mode=classic]').tap();await p.waitForTimeout(2500);
  assert.equal(await p.locator('#toast').evaluate(x=>x.classList.contains('visible')),false);
  const warning=p.locator('#table-save-warning'),retry=p.locator('#table-save-action');
  assert.ok(await warning.isVisible(),'checkpoint fault disappeared when transient toast expired');
  assert.match(await warning.innerText(),/存档.*未保存|进度.*未保存/);
  await p.screenshot({path:path.join(out,'active-warning-'+name+'.png'),fullPage:true});
  await retry.tap();assert.ok(await warning.isVisible(),'failed retry incorrectly cleared warning');
  await p.locator('#hint').tap();await p.locator('#play').tap();await p.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
  assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),null);
  // No move is made by "retry"; it writes the exact current table once.
  const count=(await p.locator('#hand [data-card]').count());
  await p.evaluate(()=>window.qaBlockGame=false);await retry.tap();assert.equal(await warning.isVisible(),false);
  const persisted=await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
  assert.ok(persisted.state.moveNumber>=1);assert.equal(persisted.state.hands[0].length,count);
  await p.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));
  await p.locator('#home').tap();await p.reload();await p.locator('#resume-table').tap();
  assert.equal(await p.locator('#hand [data-card]').count(),count);assert.deepEqual(errors,[]);await p.close();
  console.log(name+': durable active warning survived toast and failed retry; repaired storage persisted exact table');
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
