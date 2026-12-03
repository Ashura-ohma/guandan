/* Two genuine browser tabs: stale lifecycle and move writes must not roll back a different table. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch();try{
 for(const [name,w,h] of [['portrait',390,844],['landscape',844,390]]){
  const c=await b.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true});
  const a=await c.newPage(),p=await c.newPage(),errors=[];a.on('pageerror',e=>errors.push(e.message));p.on('pageerror',e=>errors.push(e.message));
  const durable=q=>q.evaluate(()=>localStorage.getItem('guandan-game'));
  await a.goto(origin);await a.locator('[data-mode=classic]').tap();
  await p.goto(origin);await p.locator('#resume-table').tap();const before=JSON.parse(await durable(p));
  await p.locator('#hint').tap();await p.locator('#play').tap();await p.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));const advanced=await durable(p);assert.equal(JSON.parse(advanced).state.moveNumber,before.state.moveNumber+1);
  // Lifecycle on tab A used to write its old turn over the newer checkpoint.
  await a.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
  assert.ok((await durable(p))===advanced,'stale tab lifecycle rolled back newer durable game');
  await a.bringToFront();await a.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));
  await a.locator('#hint').tap();await a.locator('#play').tap();
  assert.ok((await durable(p))===advanced,'stale tab game action rolled back newer durable game');
  await a.locator('#home').tap();assert.match(await a.locator('#save-warning').innerText(),/另一.*存档|另一.*进度/);
  await a.screenshot({path:path.join(out,'checkpoint-conflict-'+name+'.png')});
  await a.locator('#save-reload').tap();await a.waitForLoadState();await a.locator('#resume-table').waitFor({state:'visible'});
  assert.equal(await a.locator('#save-reload').isVisible(),false);assert.equal(await durable(a),advanced);
  assert.deepEqual(errors,[]);await c.close();console.log(name+': stale lifecycle/move blocked; explicit reload restores newer durable checkpoint');
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
