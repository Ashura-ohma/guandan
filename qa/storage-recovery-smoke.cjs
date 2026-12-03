/* Failure injection on the actual browser's localStorage writes. No synthetic UI command. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const URL=process.env.QA_ORIGIN||'http://127.0.0.1:8765',OUT=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{fs.mkdirSync(OUT,{recursive:true});const b=await chromium.launch();try{
 for(const [name,width,height] of [['portrait',390,844],['landscape',844,390]]){
  const c=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{window.qaBlockedKeys=new Set();const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(window.qaBlockedKeys.has(key))throw new DOMException('storage temporarily full','QuotaExceededError');return original.call(this,key,value)}});
  await p.goto(URL);await p.evaluate(()=>window.qaBlockedKeys.add('guandan-game'));
  await p.locator('[data-mode=classic]').tap();await p.locator('#game-settings').tap();await p.locator('#settings-jump-display').tap();await p.locator('#speed').selectOption('fast');await p.locator('#modal-close').tap();await p.locator('#home').tap();
  assert.match(await p.locator('#save-warning').innerText(),/新进度可能无法保存/,'game failure must not clear on unrelated settings write');
  await p.screenshot({path:path.join(OUT,'storage-'+name+'-blocked.png')});
  await p.evaluate(()=>window.qaBlockedKeys.delete('guandan-game'));await p.locator('#resume-table').tap();await p.locator('#home').tap();
  assert.equal(await p.locator('#save-warning').isVisible(),false,'successful retry of failed game key must clear outage warning');
  const checkpoint=await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));assert.equal(checkpoint.schema,2);assert.equal(checkpoint.state.hands[0].length,27);
  await p.evaluate(()=>window.qaBlockedKeys.add('guandan-settings'));await p.locator('#settings').tap();await p.locator('#settings-jump-display').tap();await p.locator('#speed').selectOption('slow');await p.locator('#modal-close').tap();
  assert.equal(await p.locator('#save-warning').isVisible(),true,'new outage must be visible after complete recovery');
  await p.locator('#resume-table').tap();await p.locator('#home').tap();assert.equal(await p.locator('#save-warning').isVisible(),true,'game write cannot hide unsaved settings');
  await p.evaluate(()=>window.qaBlockedKeys.delete('guandan-settings'));await p.locator('#settings').tap();await p.locator('#settings-jump-display').tap();await p.locator('#speed').selectOption('normal');await p.locator('#modal-close').tap();
  assert.equal(await p.locator('#save-warning').isVisible(),false,'successful retry of settings key must clear its outage');
  // R26 writes an independent practice key, not the normal game checkpoint.
  await p.evaluate(()=>window.qaBlockedKeys.add('guandan-tactics-state-v1'));
  const practice=async()=>{await p.locator('#quick-guide').tap();await p.locator('#school-tactics').tap();await p.locator('#tactic-scenario-0').tap();await p.locator('#modal-close').tap()};
  await practice();assert.equal(await p.locator('#save-warning').isVisible(),true);
  await p.locator('#resume-table').tap();await p.locator('#home').tap();assert.equal(await p.locator('#save-warning').isVisible(),true,'game write cannot hide failed tactical save');
  await p.evaluate(()=>window.qaBlockedKeys.delete('guandan-tactics-state-v1'));await practice();assert.equal(await p.locator('#save-warning').isVisible(),false);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-tactics-state-v1')).suffix.length),0);
  await p.reload();assert.equal(await p.locator('#save-warning').isVisible(),false);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game'))),checkpoint);await p.locator('#resume-table').tap();assert.equal(await p.locator('#hand [data-card]').count(),27);assert.deepEqual(errors,[]);
  await p.screenshot({path:path.join(OUT,'storage-'+name+'-recovered.png')});await c.close();console.log(name+': isolated quota failure, training failure, retry, repeat outage, exact resume PASS');
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
