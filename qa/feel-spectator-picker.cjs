'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await p.addInitScript(()=>localStorage.setItem('guandan-settings',JSON.stringify({speed:'normal'})));
 await p.goto(origin);await p.locator('[data-mode=classic]').tap();await p.locator('#auto').tap();await p.locator('#expand-hand').tap();
 const before=await p.evaluate(()=>localStorage.getItem('guandan-game')),cards=p.locator('#picker-grid [data-card]');
 const flags={width,height,disabled:await cards.first().isDisabled(),status:await p.locator('#picker-status').innerText(),pressed:await p.locator('#auto').getAttribute('aria-pressed'),done:await p.locator('#picker-done').innerText()};
 await p.waitForTimeout(1400);assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before,'AI pauses while tray open');
 if(!report){assert.equal(await p.locator('#picker-grid [data-card]:disabled').count(),await cards.count());assert.equal(flags.pressed,'true');assert.match(flags.status,/托管暂停.*仅查看/);assert.equal(flags.done,'返回托管');await cards.first().evaluate(el=>el.onclick());assert.equal(await p.locator('#picker-grid [aria-pressed=true]').count(),0)}
 await p.locator('#picker-done').tap();await p.waitForFunction(before=>localStorage.getItem('guandan-game')!==before,before,{timeout:7000});
 await p.locator('#auto').tap();
 if(!report){assert.equal(await p.locator('#auto').getAttribute('aria-pressed'),'false');assert.equal(await p.locator('#hand [data-card]:disabled').count(),0)}
 console.log(JSON.stringify(flags));await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
