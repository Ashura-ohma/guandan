/* R55-R56: real touch preview, varied tasks, saved cursor and table isolation. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));const tap=id=>page.locator('#'+id).tap(),text=id=>page.locator('#'+id).innerText(),storage=k=>page.evaluate(k=>localStorage.getItem('guandan-'+k),k);
   await page.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');
   await page.locator('[data-mode=classic]').tap();await tap('home');const live=await storage('game');
   await tap('quick-guide');await tap('school-lesson-0');await tap('school-card-1');assert.match(await text('school-response'),/不同牌型/);await tap('school-card-2');assert.match(await text('school-response'),/对子.*7/);assert.equal(await storage('school-v1'),null);
   fs.mkdirSync('qa/screenshots',{recursive:true});await page.screenshot({path:'qa/screenshots/r55-preview-'+name+'.png'});
   await tap('school-back');await tap('school-lab');assert.match(await text('modal'),/第 1 题/);await tap('school-card-1');await tap('school-card-3');await tap('school-submit');assert.match(await text('school-response'),/这一手过关/);await tap('school-next');
   await tap('school-card-1');await tap('school-submit');assert.match(await text('school-response'),/这一手过关/);await tap('school-next');assert.match(await text('modal'),/第 3 题/);
   for(let i=0;i<5;i++)await tap('school-card-'+i);assert.match(await text('school-response'),/百搭/);
   await page.screenshot({path:'qa/screenshots/r56-lab-'+name+'.png'});
   await tap('school-lab-skip');assert.equal(await storage('school-lab-v1'),'3');
   await page.reload();await tap('quick-guide');await tap('school-lab');assert.match(await text('modal'),/第 4 题/);
   assert.equal(await storage('school-v1'),null);assert.equal(await storage('game'),live);assert.deepEqual(errors,[]);await page.close();
   console.log('R55-56-'+name+': PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
