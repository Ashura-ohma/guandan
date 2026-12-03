'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]])for(const picker of [false,true]){
 const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});await p.goto(origin);await p.locator('[data-mode=classic]').tap();await p.locator('#hint').tap();
 if(picker)await p.locator('#expand-hand').tap();
 const control=p.locator(picker?'#picker-play':'#play'),before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
 await p.evaluate(()=>window.dispatchEvent(new Event('guandan-pause')));
 const disabled=await control.isDisabled();
 // A browser pointer already queued before native transition must be harmless,
 // even if the handler was captured before its disabled property changed.
 if(!disabled)await control.tap();else await control.evaluate(el=>el.onclick());
 const unchanged=await p.evaluate(()=>localStorage.getItem('guandan-game'))===before;
 console.log(JSON.stringify({width,height,picker,disabled,unchanged}));
 if(!report){assert.ok(disabled&&unchanged);await p.evaluate(()=>window.dispatchEvent(new Event('guandan-resume')));assert.ok(await control.isEnabled());await control.tap();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('guandan-game')).state.moveNumber),1)}
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
