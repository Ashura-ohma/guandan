/* Run against the same local offline server as qa/mobile-smoke.cjs. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['school-portrait',390,844],['school-landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const click=id=>page.locator('#'+id).tap();
   await page.goto(process.env.GAME_BASE_URL||'http://127.0.0.1:8765');await click('quick-guide');await click('school-lesson-0');
   await click('school-card-4');await click('school-card-3');await click('school-submit');
   assert.match(await page.locator('#school-response').innerText(),/合法，但换个思路/);
   for(const i of [3,4,1,2])await click('school-card-'+i);
   await click('school-submit');assert.match(await page.locator('#school-response').innerText(),/刚好大过/);
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/'+name+'.png'});
   await click('school-next');await click('school-pass');assert.match(await page.locator('#school-response').innerText(),/不能选择不出/);
   for(const i of [0,1,2,3,4])await click('school-card-'+i);
   await click('school-submit');assert.match(await page.locator('#school-response').innerText(),/♥2 在这手牌中当 7/);await click('school-next');
   await click('school-pass');await click('school-next');await click('school-card-0');await click('school-card-1');await click('school-submit');await click('school-next');
   await click('school-hint');await click('school-card-2');await click('school-submit');await click('school-back');
   assert.match(await page.locator('#school-recommended').innerText(),/建议复习/);await click('school-recommended');
   await click('school-card-2');await click('school-submit');await click('school-next');
   for(const [i,ids] of [[5,[0,1,2,3,4]],[6,[0,1,2,3,4,5]],[7,[0,1,2,3,4,5]],[8,[]],[9,[0,1,2,3,4]],[10,[0,1]],[11,[0]]]){
    assert.match(await page.locator('#modal').innerText(),new RegExp((i+1)+' / 12'));
    for(const id of ids)await click('school-card-'+id);
    await click(ids.length?'school-submit':'school-pass');assert.match(await page.locator('#school-response').innerText(),/这一手过关/);
    await click('school-next');
   }
   assert.match(await page.locator('#modal').innerText(),/已掌握 12 \/ 12/);
   assert.equal(await page.evaluate(()=>localStorage.getItem('guandan-game')),null);
   await page.reload();await click('quick-guide');assert.match(await page.locator('#modal').innerText(),/已掌握 12 \/ 12/);
   assert.equal(await page.evaluate(()=>{const d=document.querySelector('#modal');return d.scrollWidth>d.clientWidth+1;}),false);await page.screenshot({path:'qa/screenshots/'+name+'-curriculum.png'});
   assert.deepEqual(errors,[]);await page.close();console.log(name+': PASS');
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
