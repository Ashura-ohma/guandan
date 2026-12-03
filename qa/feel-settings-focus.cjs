'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});await p.goto(origin);await p.locator('#settings').focus();await p.keyboard.press('Enter');
 const before=await p.evaluate(()=>localStorage.getItem('guandan-settings'));
 const rows=[];
 for(const group of ['audio','display','rules']){
  await p.locator('#settings-jump-'+group).focus();await p.keyboard.press('Enter');
  const heading=await p.evaluate(()=>document.activeElement?.id);
  await p.keyboard.press('Tab');
  const section=await p.evaluate(()=>document.activeElement?.closest('.settings-group')?.id||'');
  rows.push({group,heading,section});
  if(!report){assert.equal(heading,'settings-'+group+'-title');assert.equal(section,'settings-'+group)}
 }
 console.log(JSON.stringify({width,height,rows}));assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-settings')),before);
 await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
