/* Authentic APK origin/CSP route contract in Chromium, not Android WebView or device proof.
 * Every HTTP response is fulfilled from actual prepared bytes; no remote server/account.
 */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const prefix='https://appassets.androidplatform.net/assets/www/',home=prefix+'index.html';
const root=path.resolve(__dirname,'../android/build/assets/www'),out=process.env.QA_SCREENSHOTS||'qa/screenshots';
const policy=fs.readFileSync(path.resolve(__dirname,'../android/src/io/neonguandan/game/ResourcePolicy.java'),'utf8');
const expected=new Set([...policy.match(/NAMES\s*=\s*\{([^}]+)\}/s)[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]));
assert.ok(expected.has('index.html')&&expected.has('game.js'));
const mime={html:'text/html; charset=UTF-8',css:'text/css; charset=UTF-8',js:'application/javascript; charset=UTF-8',webp:'image/webp',png:'image/png',svg:'image/svg+xml'};
for(const f of expected)assert.ok(fs.statSync(path.join(root,f)).isFile(),'native resource missing from prepared APK: '+f);
const commands=new Set(['https://appassets.androidplatform.net/ui/landscape','https://appassets.androidplatform.net/ui/auto']);
const read=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')));
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch();try{
 const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',locale:'zh-CN',reducedMotion:'reduce'});
 const all=[],blocked=[],uiActions=[],errors=[],csp=[];
 await c.route('**/*',async r=>{
  const q=r.request(),url=q.url(),method=q.method();all.push({url,method});
  const file=url.startsWith(prefix)?url.slice(prefix.length):'';
  if(method==='GET'&&expected.has(file)){
   const bytes=fs.readFileSync(path.join(root,file));const ext=file.split('.').at(-1);assert.ok(mime[ext],'Unexpected native MIME '+ext);
   return r.fulfill({status:200,body:bytes,contentType:mime[ext],headers:{'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
  }
  // Native shouldOverrideUrlLoading consumes these local toolbar commands.
  // HTTP 204 retains the document in this Chromium host double.
  if(method==='GET'&&q.isNavigationRequest()&&commands.has(url)){uiActions.push(url);return r.fulfill({status:204,body:''})}
  blocked.push({url,method});return r.abort('blockedbyclient');
 });
 // No requests are passed to an actual network stack. Browser offline mode is
 // also requested, but route fulfillment is not proof of Android airplane mode.
 await c.setOffline(true);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{let n=0x4f46464c;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective));});
 await p.clock.install();await p.goto(home);assert.equal(p.url(),home);
 await p.locator('#settings').tap();if(await p.locator('#settings-jump-audio').isVisible())await p.locator('#settings-jump-audio').tap();assert.equal(await p.locator('#local-music').count(),0,'browser-only local media picker leaked into APK origin');if(await p.locator('#settings-jump-display').isVisible())await p.locator('#settings-jump-display').tap();await p.locator('#speed').selectOption('fast');await p.locator('#modal-close').tap();
 await p.locator('#venue-switch').tap();await p.locator('[data-mode=classic]').tap();assert.equal(await p.locator('#hand [data-card]').count(),27);
 await p.locator('#hint').tap();await p.locator('#play').tap();await p.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));let saved=await read(p);assert.equal(saved.state.moveNumber,1);
 // R89 owns input while native-paused. Assert that boundary, then resume
 // explicitly before using the orientation control; freeze the scheduler so
 // an unrelated AI action cannot change the durable checkpoint mid-check.
 assert.equal(await p.locator('#orientation').isDisabled(),true,'native pause must disable orientation');
 await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+100));
 await p.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));
 assert.equal(await p.locator('#orientation').isEnabled(),true,'native resume restores orientation');
 assert.deepEqual(await read(p),saved);
 // Observe actual command URLs; 204 keeps game document and checkpoint.
 await p.locator('#orientation').tap();await p.waitForFunction(()=>document.querySelector('#orientation').textContent.includes('自动'));
 await p.locator('#orientation').tap();await p.waitForFunction(()=>document.querySelector('#orientation').textContent.includes('横屏'));
 assert.equal(p.url(),home);assert.equal(uiActions.length,2);assert.deepEqual(await read(p),saved);
 csp.push(...await p.evaluate(()=>window.__csp));await p.reload();await p.locator('#resume-table').tap();assert.deepEqual(await read(p),saved);
 await p.screenshot({path:path.join(out,'apk-origin-resumed.png')});
 await p.locator('#auto').tap();
 // Exercise actual in-page scheduler and engine across a completed round,
 // using Playwright's virtual clock (not a wall-clock performance test).
 for(let i=0;i<15&&!await p.locator('#next-round').isVisible();i++)await p.clock.runFor(10000);
 await p.locator('#next-round').waitFor({state:'visible',timeout:3000});
 const final=await read(p);assert.ok(final.state.result);assert.equal(final.roundSaved,true);assert.equal(final.stats.rounds,1);
 await p.screenshot({path:path.join(out,'apk-origin-result.png')});
 csp.push(...await p.evaluate(()=>window.__csp));assert.deepEqual({blocked,errors,csp},{blocked:[],errors:[],csp:[]});
 const report={note:'Chromium exact synthetic APK origin; all responses from prepared local bytes; virtual scheduler clock; not emulator/physical offline proof',allowedAssets:[...expected],requests:all,uiActions,completeMoves:final.state.moveNumber,settlement:final.stats.rounds};
 fs.writeFileSync(path.join(out,'apk-origin-offline.json'),JSON.stringify(report,null,2)+'\n');
 console.log('PASS: actual prepared APK-origin Chromium launch/venue/hint/play/orientation commands/reload/full round, zero non-allowlisted requests and CSP/page errors, '+final.state.moveNumber+' moves');await c.close()
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
