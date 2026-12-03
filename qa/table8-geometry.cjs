/* Product acceptance: true four-sided table, actual full trick, no hidden or counterfeit cards. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765',out=process.env.QA_SCREENSHOTS||'qa/screenshots';
(async()=>{const {createGame,getLegalMoves,play,pass,getCurrentTrick}=await import('../engine.js');let fixture=null;
for(let seed=1;seed<=20&&!fixture;seed++){const state=createGame({seed,level:2});for(let step=0;step<80&&!state.result;step++){const moves=getLegalMoves(state,state.turn).sort((a,b)=>b.cards.length-a.cards.length);if(moves.length)play(state,state.turn,moves[0].ids,moves[0].combo);else pass(state,state.turn);const r=getCurrentTrick(state);if(state.turn===0&&!state.result&&r.plays.every((p,i)=>p?.cards.length>=4&&r.lastActions[i]?.type==='play')){fixture=structuredClone(state);break}}}
assert.ok(fixture,'need genuine four-player multi-card fixture');const counts=getCurrentTrick(fixture).plays.map(p=>p.cards.length);
const b=await chromium.launch();fs.mkdirSync(out,{recursive:true});try{for(const [name,width,height] of [['wide',844,390],['compact-landscape',667,375],['portrait',390,844],['small-portrait',320,568]]){
 const c=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'}),p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(({state})=>{localStorage.setItem('guandan-game',JSON.stringify({state,mode:'classic',roundSaved:false}));localStorage.setItem('guandan-settings',JSON.stringify({speed:'fast'}))},{state:fixture});await p.goto(origin);await p.locator('#resume-table').tap();
 const x=await p.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}};const table=rect('.table'),docks=[0,1,2,3].map(n=>rect('#play-seat-'+n)),seats=[1,2,3].map(n=>rect('#seat-'+n)),cards=[0,1,2,3].map(n=>document.querySelectorAll('#play-seat-'+n+' .mini-hand .card').length);return {table,docks,seats,cards}});
 const [bottom,left,top,right]=x.docks,t=x.table;assert.deepEqual(x.cards,counts);
 assert.ok(top.cy<bottom.cy-t.h*.12,'top and bottom played cards collapsed into a horizontal row: '+JSON.stringify(x));
 assert.ok(left.cx<top.cx-t.w*.1&&right.cx>top.cx+t.w*.1,'Chinese compass seating must surround the central table');
 assert.ok(left.cx<bottom.cx-t.w*.08&&right.cx>bottom.cx+t.w*.08,'your play dock must be between both opponent docks');
 assert.ok(x.seats[0].cx<x.seats[1].cx-t.w*.1&&x.seats[2].cx>x.seats[1].cx+t.w*.1,'player seats must have left/partner/right meaning');
 const palette=await p.evaluate(()=>{const rgb=e=>getComputedStyle(e).color.match(/\d+(?:\.\d+)?/g).map(Number);const cards=[...document.querySelectorAll('#hand .card:not(.joker)')];const red=cards.filter(e=>e.classList.contains('red')),black=cards.filter(e=>!e.classList.contains('red'));return {red:red.map(rgb),black:black.map(rgb),level:rgb(document.querySelector('#level-label')),phase:rgb(document.querySelector('.trick-phase'))}});
 assert.ok(palette.red.length&&palette.black.length,'fixture must exercise both color suits');
 assert.ok(palette.red.every(([r,g,b])=>r>=g+25&&r>=b+15),'red suits lost their red semantic: '+JSON.stringify(palette));
 assert.ok(palette.black.every(([r,g,b])=>Math.max(r,g,b)<130),'black suits must stay readable');
 assert.ok(Math.max(...palette.level.slice(0,3))<155&&Math.max(...palette.phase.slice(0,3))<155,'level and round labels must be visibly dark on bright surfaces: '+JSON.stringify(palette));
 const controls=await p.evaluate(()=>['#play','#pass','#hint'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {s,x:r.x,y:r.y,w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}}));assert.ok(controls.every(e=>e.hit&&e.w>0&&e.h>0));
 assert.deepEqual(errors,[]);await p.screenshot({path:path.join(out,'table8-active-'+name+'.png')});await c.close();console.log(name+' real four-player round; compass geometry; controls PASS');
 }}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
