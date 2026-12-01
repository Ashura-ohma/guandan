/* Warnings must describe unresolved authoritative writes, not stale or redundant mirrors. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');const url=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
(async()=>{const E=await import('../engine.js'),b=await chromium.launch();try{
 const good=E.createGame({seed:'qa-warning'}),bad=structuredClone(good);bad.hands[0].pop();const ended=structuredClone(good);while(!ended.result){const m=E.chooseMove(ended);if(m)E.play(ended,ended.turn,m.ids,m.combo);else E.pass(ended,ended.turn)}
 const pack=s=>JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:9,wins:3},match:{levels:[2,2],level:2}});
 for(const [label,w,h] of [['portrait',390,844],['landscape',844,390]]){
  const page=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({bad,ended})=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(sessionStorage.getItem('qa-mirror-fail')&&['guandan-stats','guandan-match'].includes(k))throw new DOMException('mirror quota','QuotaExceededError');return original.call(this,k,v)};
    const step=sessionStorage.getItem('qa-step');if(!step){sessionStorage.setItem('qa-step','first');localStorage.setItem('guandan-game',bad);localStorage.setItem('guandan-settings','{broken');}else if(step==='completed'){sessionStorage.setItem('qa-step','done');localStorage.setItem('guandan-game',ended);sessionStorage.setItem('qa-mirror-fail','1');}},{bad:pack(bad),ended:pack(ended)});
  await page.goto(url);assert.match(await page.locator('#save-warning').innerText(),/无法安全继续/);
  await page.locator('[data-mode=classic]').tap();await page.locator('#home').tap();assert.match(await page.locator('#save-warning').innerText(),/无法读取/,'new authoritative game save should only leave unrelated settings read warning');
  await page.locator('#settings').tap();await page.locator('#settings-jump-display').tap();await page.locator('#speed').selectOption('fast');await page.locator('#modal-close').tap();assert.equal(await page.locator('#save-warning').isVisible(),false);
  await page.evaluate(()=>sessionStorage.setItem('qa-step','completed'));await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'10');
  assert.equal(await page.locator('#save-warning').isVisible(),false,'durable main settlement cannot be falsely reported unsaved solely because compatibility mirrors fail');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));assert.equal(saved.roundSaved,true);assert.equal(saved.stats.rounds,10);await page.reload();assert.equal(await page.locator('#stat-rounds').innerText(),'10');assert.deepEqual(errors,[]);await page.close();console.log(label+': stale read warning recovery, unrelated error retention, mirror-only failure and idempotent credit PASS');
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
