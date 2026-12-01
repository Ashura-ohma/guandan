/* Real HTMLDialogElement close events are queued. Reopen before the next task
 * to deterministically exercise a rapid transition, not a synthetic close event. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const url=process.env.QA_ORIGIN||'http://127.0.0.1:8765',OUT=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{fs.mkdirSync(OUT,{recursive:true});const b=await chromium.launch();try{
 const fails=[];for(const [name,width,height] of [['portrait',390,844],['landscape',844,390],['compact',320,480]]){
  const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await p.goto(url);await p.locator('[data-mode=classic]').tap();await p.locator('#expand-hand').tap();
  const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
  // Exercise actual click handlers and actual HTMLDialogElement.close() in the
  // same browser task; the old close event is queued by the browser itself.
  await p.evaluate(()=>{document.querySelector('#picker-done').click();document.querySelector('#expand-hand').click()});
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const classOK=await p.locator('#modal').evaluate(e=>e.classList.contains('picker-modal')&&e.open);
  const card=p.locator('#picker-grid [data-card]').first();await card.tap();
  const status=await p.locator('#picker-status').innerText(),selected=await card.getAttribute('aria-pressed');
  if(!classOK||selected!=='true'||!/可出牌.*1 张/.test(status)||!await p.locator('#picker-play').isEnabled())fails.push({name,classOK,status,selected});
  assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before,'rapid reopen and selection must not play');
  await p.screenshot({path:path.join(OUT,'rapid-modal-'+name+'.png')});await p.locator('#picker-done').tap();await p.keyboard.press('Escape');await p.close();
 }
 assert.deepEqual(fails,[],'stale real close event damaged newer open picker');console.log('PASS: real asynchronous dialog close leaves all three newly reopened pickers functional');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
