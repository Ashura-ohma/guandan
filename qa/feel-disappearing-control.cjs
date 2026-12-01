'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});await p.addInitScript(()=>{let n=0x4a414445;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
 await p.goto(origin);await p.locator('[data-mode=classic]').tap();const s=await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state);
 const single=s.hands[0].find(c=>s.hands[0].filter(d=>d.rank===c.rank).length>1),group=s.hands[0].filter(c=>c.rank===single.rank).map(c=>c.id).sort();
 const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
 await p.locator('#expand-hand').tap();await p.locator('#picker-grid [data-card="'+single.id+'"]').tap();
 const tool=p.locator('#picker-group');await tool.focus();await p.keyboard.press('Space');await tool.focus();await p.keyboard.press('Space');
 await p.waitForTimeout(50);
 const afterGroup=await p.evaluate(()=>document.activeElement.id),selected=()=>p.locator('#picker-grid [aria-pressed=true]').evaluateAll(ns=>ns.map(x=>x.dataset.card).sort());
 assert.deepEqual(await selected(),[]);
 if(!report){assert.equal(afterGroup,'picker-undo');await p.keyboard.press('Space');assert.deepEqual(await selected(),group)}
 else await p.locator('#picker-undo').tap();
 await p.locator('#picker-clear').focus();await p.keyboard.press('Space');await p.waitForTimeout(50);const afterClear=await p.evaluate(()=>document.activeElement.id);
 if(!report){assert.equal(afterClear,'picker-undo');await p.keyboard.press('Space');assert.deepEqual(await selected(),group)}
 console.log(JSON.stringify({width,height,afterGroup,afterClear}));
 assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before);
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
