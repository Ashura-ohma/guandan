// End-to-end on the actual shipped entry: six puzzles + daily race + interrupted storage.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const {STAGES,winningRoute,deal,itinerary,dayOf,replay,verdict}=await import('../voyage.js');
 const base=process.env.GAME_BASE_URL||'http://127.0.0.1:8765/';
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  for(const [w,h] of [[390,844],[844,390]]){
   const page=await browser.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});let errors=[];
   page.on('pageerror',e=>errors.push(e.message));await page.goto(base);
   const b=a=>page.locator('[data-v="'+a+'"]'),tap=a=>b(a).first().tap(),open=()=>page.locator('#voyage-button').tap();
   const play=async(m)=>{if(m){for(const c of m.cards){const idx=await page.locator('.v-card').evaluateAll((els,id)=>els.findIndex(e=>e.getAttribute('aria-label')===id),({S:'♠',H:'♥',C:'♣',D:'♦'})[c.suit]+({11:'J',12:'Q',13:'K',14:'A'}[c.rank]||c.rank));assert.notEqual(idx,-1,'card physically selectable');await page.locator('.v-card').nth(idx).tap();}await tap('submit');}else await tap('pass')};
   await open();assert.equal(await page.locator('.v-stop').count(),6);
   for(let i=0;i<6;i++){
    await tap('stage-'+i);const st=STAGES[i];
    const route=winningRoute(st,deal(st));for(const m of route)await play(m);
    assert.match(await page.locator('.v-result').innerText(),/目标达成/);await tap('map');
   }
   assert.match(await page.locator('#v-medals').innerText(),/6\/6.*18\/18/);
   // A real losing branch and rewind; don't cache a fictitious loss/success counter.
   await tap('stage-0');await page.locator('.v-card[aria-label="♠Q"]').tap();await tap('submit');
   assert.match(await page.locator('.v-result').innerText(),/这次没靠上岸/);await tap('undo');
   await tap('clue');assert.match(await page.locator('#v-msg').innerText(),/少一星/);
   await tap('clue');assert.equal(await page.locator('.v-card[aria-pressed=true]').count(),2);await tap('submit');
   await tap('map');await tap('daily');await tap('light');
   const firstDay=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-voyage-ticket-v1')).day);
   assert.match(await page.locator('.v-leg').innerText(),/2 次回舵/);
   for(let leg=0;leg<3;leg++){
    const st=STAGES[itinerary(firstDay)[leg]],route=winningRoute(st,deal(st));
    for(let j=0;j<route.length;j++){
     await play(route[j]);
     if(leg===0&&j===0){await page.reload();await open();await tap('daily');}
    }
    if(leg<2)await tap('next');
   }
   assert.match(await page.locator('.v-result').innerText(),/三站抵达 · 12 航分/);
   await tap('end');assert.match(await page.locator('.v-ticket').innerText(),/今日最好 12 分/);
   assert.equal(await page.evaluate(()=>document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth+1),true,'no horizontal overflow');
   await page.locator('#modal-close').tap();
   assert.equal(await page.locator('#lobby').isVisible(),true);assert.deepEqual(errors,[]);
   await page.close();console.log('actual lobby → six goals, loss/undo, assisted selection, daily resume/final, orientation:',w,h);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
