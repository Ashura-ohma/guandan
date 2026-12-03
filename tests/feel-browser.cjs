/* Invoke against a served checkout with Playwright available. Node unit tests don't require it.
 * FEEL_URL=http://127.0.0.1:8784 node tests/feel-browser.cjs
 */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs');const origin=process.env.FEEL_URL||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,w,h,access] of [['portrait',390,844,false],['landscape',844,390,true],['narrow',320,640,false]]){
   const context=await browser.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:access?'reduce':'no-preference'});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.addInitScript(()=>{window.motionLog=[];const anim=Element.prototype.animate;Element.prototype.animate=function(frames,timing){window.motionLog.push([this.className,timing.duration]);return anim.call(this,frames,timing)}});
   await page.goto(origin);await page.locator('[data-mode=classic]').tap();await page.locator('#hand .card').first().waitFor();
   await page.waitForTimeout(300);
   const deal=await page.evaluate(()=>window.motionLog.filter(x=>x[0]==='hand-row').length);
   assert.equal(deal,access?0:await page.locator('.hand-row').count(),name+' deal');
   const cdp=await context.newCDPSession(page),hand=page.locator('#hand'),row=hand.locator('.hand-row').first();
   async function pos(i){return row.evaluate((el,i)=>{const a=[...el.querySelectorAll('[data-card]')].map(e=>e.getBoundingClientRect());const r=a[i],right=Math.min(r.right,a[i+1]?.left??r.right);return{x:Math.round((r.left+right)/2),y:Math.round(r.top+Math.min(23,r.height*.48))}},i)}
   const ids=await row.locator('[data-card]').evaluateAll(cs=>cs.slice(0,4).map(c=>c.dataset.card));
   const selected=()=>hand.locator('[aria-pressed=true]').evaluateAll(cs=>cs.map(c=>c.dataset.card));
   async function expectSelected(expected,label){await page.waitForFunction(ids=>JSON.stringify([...document.querySelectorAll('#hand [aria-pressed=true]')].map(e=>e.dataset.card))===JSON.stringify(ids),expected,{timeout:1600}).catch(async()=>assert.deepEqual(await selected(),expected,label))}
   const down=p=>cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
   const move=p=>cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[p]});
   const up=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   async function stroke(a,b,cancel=false){const start=await pos(a),end=await pos(b);await down(start);for(let n=1;n<=4;n++)await move({x:Math.round(start.x+(end.x-start.x)*n/4),y:Math.round(start.y+(end.y-start.y)*n/4)});if(cancel)await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});else await up()}
   if(await hand.getAttribute('data-scrollable')==='true'){
    await stroke(3,0);await expectSelected([],name+' browse does not select');
    assert(await hand.evaluate(n=>n.scrollLeft)>0,name+' native horizontal browse');
    // A real native scroll consumes taps while still decelerating.
    await hand.evaluate(n=>new Promise(resolve=>{let prev=n.scrollLeft,stable=0;function frame(){stable=n.scrollLeft===prev?stable+1:0;prev=n.scrollLeft;if(stable>=8)resolve();else requestAnimationFrame(frame)}requestAnimationFrame(frame)}));
   }else{
    await stroke(0,3);await expectSelected(ids,name+' select range');
    await page.locator('#undo').tap();await expectSelected([],name+' undo whole gesture');
    await stroke(0,3,true);await expectSelected([],name+' cancel does not select');
    await page.touchscreen.tap(...Object.values(await pos(0)));await page.touchscreen.tap(...Object.values(await pos(1)));
    await expectSelected(ids.slice(0,2),name+' normal taps after canceled touch');
    await stroke(0,1);await expectSelected([],name+' deselect range');
    await page.locator('#undo').tap();await expectSelected(ids.slice(0,2),name+' undo deselection');
    await page.locator('#clear').tap();
   }
   await page.locator('#hint').tap();await page.locator('#play').tap();
   assert.deepEqual(await page.evaluate(()=>window.motionLog.filter(x=>x[0]==='mini-hand').length),access?0:1,name+' play feedback');
   const history=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.history);assert.equal(history.length,1);
   if(process.env.FEEL_SCREEN_DIR){fs.mkdirSync(process.env.FEEL_SCREEN_DIR,{recursive:true});await page.screenshot({path:process.env.FEEL_SCREEN_DIR+'/'+name+'-played.png'})}
   if(name!=='narrow'){
    // Restore a complete, legal seeded deck that contains a natural four-card bomb.
    const bomb=await page.evaluate(async()=>{
     const {createGame}=await import('./engine.js');
     for(let seed=1;seed<400;seed++){
      const state=createGame({seed,level:2});if(state.turn!==0)continue;
      for(let rank=3;rank<=14;rank++){
       const group=state.hands[0].filter(c=>c.rank===rank);if(group.length<4)continue;
       return {save:JSON.stringify({state,mode:'classic',roundSaved:false}),ids:group.slice(0,4).map(c=>c.id)};
      }
     } throw Error('missing seeded bomb');
    });
    await page.addInitScript(saved=>localStorage.setItem('guandan-game',saved),bomb.save);
    await page.reload();await page.locator('#resume-table').tap();await page.locator('#expand-hand').tap();
    for(const id of bomb.ids)await page.locator('#picker-grid [data-card="'+id+'"]').tap();
    await page.locator('#picker-play').tap();await page.locator('#play-seat-0 .feel-power').waitFor();
    assert.equal(await page.evaluate(()=>window.motionLog.filter(x=>x[0]==='mini-hand'&&x[1]===300).length),access?0:1,name+' bomb motion');
    assert.match(await page.locator('#play-seat-0 .feel-power').innerText(),/炸/);
    if(process.env.FEEL_SCREEN_DIR)await page.screenshot({path:process.env.FEEL_SCREEN_DIR+'/'+name+'-bomb.png'});
   }
   assert.deepEqual(errors,[]);await context.close();console.log(name+' PASS');
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
