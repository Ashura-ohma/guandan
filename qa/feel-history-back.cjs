'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',report=!!process.env.REPORT_ONLY;
(async()=>{const b=await chromium.launch();try{for(const [width,height] of [[390,844],[844,390],[320,480]]){
 const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});await p.goto(origin);
 const s=await p.evaluate(async()=>{const {createGame,chooseMove,play,pass,getTrickTimeline}=await import('./engine.js');for(let seed=1;seed<200;seed++){const s=createGame({seed});for(let i=0;i<75&&!s.result;i++){const m=chooseMove(s,s.turn);if(m)play(s,s.turn,m.ids,m.combo);else pass(s,s.turn);if(getTrickTimeline(s).length>=8&&s.turn===0&&!s.result)return s}}throw Error('no fixture')});
 await p.addInitScript(s=>{localStorage.setItem('guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false}));localStorage.setItem('guandan-settings',JSON.stringify({speed:'slow'}))},s);
 await p.reload();await p.locator('#resume-table').tap();
 const entry=await p.locator('#history').isVisible()?p.locator('#history'):p.locator('#history-top');await entry.tap();
 const before=await p.evaluate(()=>localStorage.getItem('guandan-game'));
 const target=p.locator('#round-0');await target.scrollIntoViewIfNeeded();
 const readView=()=>p.evaluate(()=>({list:document.querySelector('.history-list')?.scrollTop,modal:document.querySelector('#modal').scrollTop}));
 const position=await readView();await target.tap();
 const hasBack=await p.locator('#review-back').count()>0;
 if(!report){
  await p.locator('#review-next').tap();await p.locator('#review-back').tap();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'round-0');
  const restored=await readView();assert.ok(Math.abs(restored.list-position.list)<=2,'preserve original history list scroll');
  assert.ok(await target.isVisible());await p.keyboard.press('Enter');assert.match(await p.locator('#modal-content h2').innerText(),/第 1 轮/);
 }
 assert.equal(await p.evaluate(()=>localStorage.getItem('guandan-game')),before);
 console.log(JSON.stringify({width,height,hasBack,position}));await p.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
