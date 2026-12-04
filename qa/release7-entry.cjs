/* Actual mobile touch: new campaign and existing match state are isolated. */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{const b=await chromium.launch();fs.mkdirSync(out,{recursive:true});try{
  for(const [name,width,height] of [['micro',320,480],['portrait',390,844],['landscape',844,390]]){
    const c=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'}),p=await c.newPage();
    const errors=[],external=[],bad=[],csp=[];p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)bad.push(r.url()+':'+r.status())});
    await c.route('**/*',r=>{if(/^https?:/.test(r.request().url())&&new URL(r.request().url()).origin!==new URL(origin).origin){external.push(r.request().url());return r.abort()}return r.continue()});
    await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>(window.__release7Csp??=[]).push(e.violatedDirective)));
    await p.goto(origin);
    // New original art intentionally replaces the 9.0 hero bitmap; assert actual
    // rendered SVG, successful decode, nonzero geometry and no external requests.
    const art=await p.locator('.atelier-poster').evaluate(async e=>{
      const s=getComputedStyle(e,'::before'),rect=e.getBoundingClientRect();
      const match=s.backgroundImage.match(/^url\(["']?(data:image\/svg\+xml,[^"']+)["']?\)$/);
      if(!match)return {valid:false,background:s.backgroundImage};
      const img=new Image();img.src=match[1];await img.decode();
      return {valid:img.naturalWidth>0&&img.naturalHeight>0&&rect.width>0&&rect.height>0&&s.display!=='none'&&Number(s.opacity)>0};
    });
    assert.equal(art.valid,true,JSON.stringify(art));
    await p.screenshot({path:path.join(out,'release7-lobby-'+name+'.png')});
    await p.locator('#voyage-button').scrollIntoViewIfNeeded();
    const button=await p.locator('#voyage-button').boundingBox();assert.ok(button.width>=44&&button.height>=44,JSON.stringify(button));
    await p.locator('#voyage-button').tap();assert.ok(await p.locator('#modal').isVisible());assert.ok(await p.locator('.voyage').isVisible());
    await p.screenshot({path:path.join(out,'release7-voyage-'+name+'.png')});await p.locator('#modal-close').tap();
    assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),null);
    await p.locator('[data-mode=classic]').tap();
    assert.match(await p.locator('#seat-2 .avatar').evaluate(e=>getComputedStyle(e,'::before').backgroundImage),/art10\/orbit-cast\.webp/);
    await p.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/art10/orbit-cast.webp')));
    await p.screenshot({path:path.join(out,'release7-table-'+name+'.png')});
    await p.locator('#hint').tap();await p.locator('#play').tap();await p.waitForTimeout(500);await p.locator('#home').tap();
    const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);assert.ok(saved);
    await p.locator('#voyage-button').tap();assert.ok(await p.locator('.voyage').isVisible());await p.locator('#modal-close').tap();
    assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state),saved);
    await p.locator('#resume-table').tap();assert.ok(await p.locator('#game').isVisible());assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state),saved);
    assert.deepEqual({errors,external,bad,csp:await p.evaluate(()=>window.__release7Csp??[])},{errors:[],external:[],bad:[],csp:[]});
    await c.close();console.log(name+': actual campaign entry, dedicated modal, existing saved match preserved, zero failed/external/CSP resources PASS');
  }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
