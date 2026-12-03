'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});await p.goto(origin);
 const focus=()=>p.evaluate(()=>({id:document.activeElement?.id,visible:!!document.activeElement?.getClientRects().length&&!document.activeElement?.closest('[hidden]')}));
 await p.locator('[data-mode=classic]').focus();await p.keyboard.press('Enter');const entry=await focus();
 await p.locator('#hint').tap();const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
 const selected=await p.locator('#hand [aria-pressed=true]').count();
 await p.locator('#home').focus();await p.keyboard.press('Enter');await p.waitForTimeout(30);const lobby=await focus();
 if(!report){assert.deepEqual(entry,{id:'table-status',visible:true});assert.deepEqual(lobby,{id:'resume-table',visible:true});await p.keyboard.press('Enter')}
 else await p.locator('#resume-table').tap();
 const resumed=await focus();console.log(JSON.stringify({width,height,entry,lobby,resumed}));
 if(!report){assert.deepEqual(resumed,{id:'table-status',visible:true});assert.equal(await p.locator('#hand [aria-pressed=true]').count(),selected);assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before)}
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
