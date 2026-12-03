import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import * as engine from '../engine.js';
import * as handLayout from '../hand-layout.js';
import {replayCoachFixture} from './fixtures/coach-positions.js';
const code=fs.readFileSync(new URL('../game.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,'');
function harness(storage=new Map(),width=390,height=844){
 const nodes=new Map(),events={},tasks=new Map();let next=1;
 const classes=()=>{const set=new Set();return{add:n=>set.add(n),remove:n=>set.delete(n),contains:n=>set.has(n),toggle(n,v){v=v??!set.has(n);v?set.add(n):set.delete(n)}}};
 function node(id){if(!nodes.has(id)){const n={id,hidden:id==='game',open:false,disabled:false,textContent:'',dataset:{},style:{setProperty(){}},classList:classes(),events:{},clientWidth:width-16,addEventListener(t,f){this.events[t]=f},setAttribute(){},getBoundingClientRect(){return{x:0,y:0,left:0,top:0,right:400,bottom:800}},showModal(){this.open=true},close(){this.open=false;this.events.close?.()}};let html='';Object.defineProperty(n,'innerHTML',{get:()=>html,set:v=>{html=v;for(const m of v.matchAll(/id="([^"]+)"/g))node(m[1]);if(id==='hand'||id==='picker-grid'){const prefix=id==='hand'?'card:':'picker-card:';for(const k of [...nodes.keys()])if(k.startsWith(prefix))nodes.delete(k);for(const m of v.matchAll(/data-card="([^"]+)"/g)){const c=node(prefix+m[1]);c.dataset.card=m[1]}}}});nodes.set(id,n)}return nodes.get(id)}
 ['classic','quick','practice'].forEach(m=>{node('mode:'+m).dataset.mode=m});
 const document={body:node('body'),documentElement:node('root'),hidden:false,querySelector:s=>node(s.slice(1)),querySelectorAll:s=>s==='[data-mode]'?[...nodes.values()].filter(n=>n.dataset.mode):s==='[data-card]'?[...nodes.values()].filter(n=>n.dataset.card):[],addEventListener:(t,f)=>events[t]=f};
 const window={innerWidth:width,innerHeight:height,addEventListener:(t,f)=>events[t]=f};
 const audioState={active:false,settings:{},unlocks:0,effects:[],scenes:[]};
 const sandbox={...engine,...handLayout,createGameAudio:()=>({configure:s=>audioState.settings={...s},setActive:a=>audioState.active=a,setScene:n=>audioState.scenes.push(n),unlock:()=>{audioState.unlocks++;return Promise.resolve(true)},playEffect:n=>audioState.effects.push(n)}),console,Math,Set,JSON,document,window,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout:(fn,ms)=>{const id=next++;tasks.set(id,{fn,ms});return id},clearTimeout:id=>tasks.delete(id)};
 vm.createContext(sandbox);vm.runInContext(code+';globalThis.inspect=()=>({state,mode,selected,paused,auto,match,stats,reviewIndex});globalThis.startGame=start;globalThis.renderUI=render;globalThis.showResults=showResult;globalThis.assess=selectionAssessment;',sandbox);
 return{sandbox,node,events,tasks,storage,audioState,click:id=>{const n=node(id);if(!n.disabled)n.onclick?.({target:n})},tick(){const item=[...tasks].find(([,t])=>t.ms===650||t.ms===1300||t.ms===1900||t.ms===600);if(!item)return false;tasks.delete(item[0]);item[1].fn();return true}};
}
test('mobile modes, hints, legal play, history, settings, save and restore',()=>{for(const size of [[320,568],[390,844],[844,390],[1280,900]]){const h=harness(new Map(),...size);h.click('mode:classic');let s=h.sandbox.inspect().state;assert.equal(s.hands[0].length,27);assert.equal(h.node('game').hidden,false);h.click('hint');assert.ok(h.sandbox.inspect().selected.size>0);h.click('play');assert.ok(s.hands[0].length<27);const saved=JSON.parse(h.storage.get('guandan-game'));assert.equal(saved.state.moveNumber,1);h.click('history');assert.equal(h.node('modal').open,true);assert.match(h.node('modal-content').innerHTML,/整局出牌记录/);h.click('modal-close');h.click('settings');assert.match(h.node('modal-content').innerHTML,/AI 难度/);h.click('sound');h.click('modal-close');h.click('home');const restored=harness(h.storage,...size);restored.click('mode:quick');assert.equal(restored.node('modal').open,true);restored.click('resume');assert.equal(restored.sandbox.inspect().state.moveNumber,1);assert.equal(restored.node('game').hidden,false)}});
test('autoplay finishes real rounds, result is idempotent and replay starts fresh',()=>{for(const mode of ['classic','quick','practice']){const h=harness();h.click('mode:'+mode);h.click('auto');let ticks=0;while(!h.sandbox.inspect().state.result&&h.tick()){if(++ticks>600)throw Error('UI round failed to finish')}assert.ok(h.sandbox.inspect().state.result);h.tick();assert.equal(h.node('modal').open,true);assert.equal(h.sandbox.inspect().stats.rounds,1);h.sandbox.showResults();assert.equal(h.sandbox.inspect().stats.rounds,1);h.click('next-round');assert.equal(h.sandbox.inspect().state.result,null);assert.equal(h.sandbox.inspect().state.hands[0].length,27);assert.equal(h.sandbox.inspect().auto,false)}});
test('pause, help modal, and lobby suspend AI, resume schedules once',()=>{const h=harness();h.click('mode:classic');h.click('auto');h.events['guandan-pause']();assert.equal(h.sandbox.inspect().paused,true);assert.equal(h.tick(),false);h.events['guandan-resume']();assert.equal([...h.tasks.values()].filter(t=>t.ms===1300).length,1);h.click('help');assert.equal(h.tick(),false);h.click('modal-close');assert.equal([...h.tasks.values()].filter(t=>t.ms===1300).length,1);h.click('home');assert.equal(h.tick(),false)});
test('A match clears to 2 and double-down ranks are honest',()=>{const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;s.result={winnerTeam:0,order:[0,2,1,3],upgrade:3,teamLevels:[14,2],nextLevel:14,matchWon:true,tiedLast:[1,3]};s.turn=null;h.sandbox.showResults();assert.equal(h.sandbox.inspect().match.level,2);assert.equal((h.node('modal-content').innerHTML.match(/双下/g)||[]).length,2);h.click('next-round');assert.equal(h.sandbox.inspect().state.level,2)});
test('four seat panels retain plays and passes, reset only after closing, and replay navigates',()=>{const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;let played=0;while(!s.result&&played<8){const m=engine.chooseMove(s,s.turn);if(m){engine.play(s,s.turn,m.ids,m.combo);played++}else engine.pass(s,s.turn)}h.sandbox.renderUI();const current=engine.getCurrentTrick(s);for(let i=0;i<4;i++){const html=h.node('play-seat-'+i).innerHTML;if(current.plays[i])assert.match(html,/mini-hand/);if(current.lastActions[i]?.type==='pass')assert.match(html,/不出/);assert.equal(h.node('play-seat-'+i).classList.contains('winning'),s.trick?.seat===i)}h.click('history');const rounds=engine.getTrickTimeline(s);assert.ok(rounds.length);h.click('round-0');assert.match(h.node('modal-content').innerHTML,/本轮完整顺序/);assert.equal(h.sandbox.inspect().reviewIndex,0);if(rounds.length>1){h.click('review-next');assert.equal(h.sandbox.inspect().reviewIndex,1);h.click('review-prev');assert.equal(h.sandbox.inspect().reviewIndex,0)}h.click('modal-close');assert.equal(s.moveNumber,8+(s.history.filter(a=>a.type==='pass').length))});
test('card size persists and orientation controls do not mutate saved game',()=>{const h=harness();h.click('mode:classic');const before=JSON.stringify(h.sandbox.inspect().state);h.click('settings');h.node('card-size').onchange({target:{value:'large'}});assert.equal(JSON.parse(h.storage.get('guandan-settings')).cardSize,'large');assert.equal(h.node('body').classList.contains('large-cards'),true);h.click('modal-close');h.sandbox.window.location={hostname:'appassets.androidplatform.net',href:''};h.click('orientation');assert.equal(h.sandbox.window.location.href,'https://appassets.androidplatform.net/ui/landscape');h.click('orientation');assert.equal(h.sandbox.window.location.href,'https://appassets.androidplatform.net/ui/auto');h.sandbox.window.innerWidth=844;h.sandbox.window.innerHeight=390;h.node('hand').clientWidth=828;h.events.resize();assert.equal(JSON.stringify(h.sandbox.inspect().state),before);assert.equal((h.node('hand').innerHTML.match(/data-card=/g)||[]).length,27);assert.equal((h.node('hand').innerHTML.match(/class="hand-row"/g)||[]).length,1);h.sandbox.window.innerWidth=390;h.sandbox.window.innerHeight=844;h.node('hand').clientWidth=374;h.events.resize();assert.equal((h.node('hand').innerHTML.match(/class="hand-row"/g)||[]).length,2);assert.equal(JSON.stringify(h.sandbox.inspect().state),before)});
test('old saved game migrates without resetting hand or prior trick history',()=>{const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const before=JSON.parse(h.storage.get('guandan-game'));delete before.state.trickNumber;h.storage.set('guandan-game',JSON.stringify(before));const r=harness(h.storage);r.click('mode:classic');r.click('resume');assert.deepEqual(JSON.parse(JSON.stringify(r.sandbox.inspect().state)),before.state);assert.ok(r.node('play-seat-0').innerHTML.includes('mini-hand'));assert.equal(r.node('body').classList.contains('playing'),true)});

// A complete seeded 108-card history, not an impossible synthetic three-card
// checkpoint. Find a genuine one-card partner-first double-top ending.
let finalFixture;
function completeFixture(h){
 if(!finalFixture){
  for(let i=0;i<300&&!finalFixture;i++){
   const candidate=engine.createGame({seed:'qa-final-'+i});
   for(let n=0;n<350&&!candidate.result;n++){
    const seat=candidate.turn,m=engine.chooseMove(candidate,seat),before=seat===0&&candidate.hands[0].length===1&&candidate.finished[0]===2?JSON.parse(JSON.stringify(candidate)):null;
    if(m)engine.play(candidate,seat,m.ids,m.combo);else engine.pass(candidate,seat);
    if(before&&m&&candidate.result?.order[0]===2&&candidate.result.order[1]===0)finalFixture={before,id:m.ids[0]};
   }
  }assert.ok(finalFixture,'real partner-first double-top fixture required');
 }
 h.click('mode:classic');const s=h.sandbox.inspect().state;
 Object.assign(s,JSON.parse(JSON.stringify(finalFixture.before)));h.sandbox.renderUI();h.click('card:'+finalFixture.id);h.click('play');
 assert.ok(s.result);return s;
}
test('final play settles stats and classic upgrade before the result timer, survives immediate reload',()=>{
 const h=harness();completeFixture(h);
 assert.equal(h.sandbox.inspect().stats.rounds,1);assert.equal(h.sandbox.inspect().stats.wins,1);
 assert.equal(h.sandbox.inspect().match.level,5);assert.equal(JSON.parse(h.storage.get('guandan-game')).roundSaved,true);
 assert.equal(h.node('modal').open,false);
 const restored=harness(h.storage);restored.click('mode:classic');
 assert.equal(restored.sandbox.inspect().state.level,5);assert.equal(restored.sandbox.inspect().stats.rounds,1);
});
test('legacy unsettled completed save is credited once on load',()=>{
 const h=harness();completeFixture(h);const saved=JSON.parse(h.storage.get('guandan-game'));delete saved.schema;delete saved.stats;delete saved.match;saved.roundSaved=false;
 h.storage.set('guandan-game',JSON.stringify(saved));h.storage.set('guandan-stats',JSON.stringify({rounds:0,wins:0}));
 h.storage.set('guandan-match',JSON.stringify({levels:[2,2],level:2}));
 const restored=harness(h.storage);assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().match.level,5);
 assert.equal(harness(h.storage).sandbox.inspect().stats.rounds,1);
});
test('delayed result is canceled by home, pause, a newer dialog, or a new round',()=>{
 for(const action of ['home','pause','history','new-round']){
  const h=harness();completeFixture(h);
  const pending=[...h.tasks.values()].find(t=>t.ms===600);assert.ok(pending);
  if(action==='pause')h.events['guandan-pause']();else if(action==='new-round')h.sandbox.startGame('quick');else h.click(action);
  assert.equal([...h.tasks.values()].filter(t=>t.ms===600).length,0,action);
  // A stale callback already queued by the browser must also be harmless.
  pending.fn();
  if(action==='history')assert.match(h.node('modal-content').innerHTML,/整局出牌记录/);
  else assert.equal(h.node('modal').open,false,action);
  if(action==='pause'){
   h.events['guandan-resume']();assert.equal([...h.tasks.values()].filter(t=>t.ms===600).length,1);
   pending.fn();assert.equal(h.node('modal').open,false,'stale pre-pause timer stays canceled after resume');
   h.tick();assert.equal(h.node('modal').open,true);assert.equal(h.sandbox.inspect().stats.rounds,1);
  }
 }
});

test('invalid and too-small selections cannot enable play; empty lead cannot pass',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;
 s.hands[0]=[{id:'a',rank:3,suit:'S'},{id:'b',rank:5,suit:'H'},{id:'c',rank:3,suit:'C'}];s.turn=0;s.trick=null;h.sandbox.renderUI();
 assert.equal(h.node('pass').disabled,true);assert.equal(h.node('play').disabled,true);
 h.click('card:a');assert.equal(h.node('play').disabled,false);h.click('card:b');assert.equal(h.node('play').disabled,true);assert.match(h.node('selection-status').textContent,/暂不成牌/);
 h.click('clear');h.click('card:a');h.click('card:c');assert.equal(h.node('play').disabled,false);
 s.trick={seat:1,cards:[{id:'x',rank:6,suit:'S'},{id:'y',rank:6,suit:'H'}],combo:engine.classify([{id:'x',rank:6,suit:'S'},{id:'y',rank:6,suit:'H'}],s.level)};h.sandbox.renderUI();
 assert.equal(h.node('play').disabled,true);assert.match(h.node('selection-status').textContent,/压不过桌面/);assert.equal(h.node('pass').disabled,false);
});
test('selection clear and undo are reversible without changing the game',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state,ids=s.hands[0].slice(0,2).map(c=>c.id),before=JSON.stringify(s);
 h.click('card:'+ids[0]);h.click('card:'+ids[1]);assert.equal(h.sandbox.inspect().selected.size,2);
 h.click('undo');assert.deepEqual([...h.sandbox.inspect().selected],[ids[0]]);h.click('clear');assert.equal(h.sandbox.inspect().selected.size,0);
 h.click('undo');assert.deepEqual([...h.sandbox.inspect().selected],[ids[0]]);assert.equal(JSON.stringify(s),before);
});
test('expanded picker preserves selection on done/Escape and submits exactly one legal play',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state,id=s.hands[0][0].id;
 h.click('expand-hand');assert.equal(h.node('modal').open,true);assert.equal((h.node('picker-grid').innerHTML.match(/data-card=/g)||[]).length,27);
 h.click('picker-card:'+id);assert.equal(h.node('picker-play').disabled,false);h.click('picker-done');assert.equal(h.node('modal').open,false);assert.ok(h.sandbox.inspect().selected.has(id));
 h.click('expand-hand');h.node('modal').close();assert.equal(h.node('modal').classList.contains('picker-modal'),false);assert.ok(h.sandbox.inspect().selected.has(id));
 h.click('expand-hand');h.click('picker-play');assert.equal(h.node('modal').open,false);assert.equal(s.moveNumber,1);assert.equal(s.hands[0].length,26);assert.equal(h.sandbox.inspect().selected.size,0);
});
test('picker pauses AI, permits preselection and never plays out of turn',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const s=h.sandbox.inspect().state,id=s.hands[0][0].id;
 assert.notEqual(s.turn,0);h.click('expand-hand');assert.equal(h.tick(),false);h.click('picker-card:'+id);assert.equal(h.node('picker-play').disabled,true);h.click('picker-done');
 assert.ok(h.sandbox.inspect().selected.has(id));h.tick();assert.ok(h.sandbox.inspect().selected.has(id));
});
test('all sort modes retain every card and selection, and chosen mode persists',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state,id=s.hands[0][0].id,before=JSON.stringify(s);h.click('card:'+id);
 h.click('sort');assert.match(h.node('hand').innerHTML,/rank-stack/);assert.equal((h.node('hand').innerHTML.match(/data-card=/g)||[]).length,27);assert.ok(h.sandbox.inspect().selected.has(id));
 h.click('sort');assert.match(h.node('sort').textContent,/花色/);h.click('sort');assert.match(h.node('sort').textContent,/点数/);assert.equal(JSON.stringify(s),before);
 h.click('sort');assert.equal(JSON.parse(h.storage.get('guandan-settings')).handOrder,'group');
});
test('music/effects opt-in and independent volumes persist, lobby and lifecycle gate audio',()=>{
 const h=harness();assert.equal(h.audioState.active,false);assert.equal(h.audioState.settings.musicEnabled,false);assert.equal(h.audioState.settings.effectsEnabled,false);
 h.click('mode:classic');assert.equal(h.audioState.active,true);assert.equal(h.audioState.unlocks,0);h.click('music');assert.equal(h.audioState.settings.musicEnabled,true);
 h.click('game-settings');h.click('sound');assert.equal(h.audioState.settings.effectsEnabled,true);h.node('music-volume').oninput({target:{value:'15'}});h.node('effect-volume').oninput({target:{value:'70'}});
 assert.equal(h.audioState.settings.musicVolume,.15);assert.equal(h.audioState.settings.effectsVolume,.7);h.click('modal-close');h.events['guandan-pause']();assert.equal(h.audioState.active,false);h.events['guandan-resume']();assert.equal(h.audioState.active,true);
 h.click('home');assert.equal(h.audioState.active,false);assert.equal(h.node('resume-table').hidden,false);h.click('resume-table');assert.equal(h.audioState.active,true);
 const saved=JSON.parse(h.storage.get('guandan-settings'));assert.equal(saved.musicEnabled,true);assert.equal(saved.effectsEnabled,true);assert.equal(saved.musicVolume,.15);assert.equal(saved.effectsVolume,.7);
});
test('new help explains controls, no tribute rules and muted default without modifying game',()=>{
 const h=harness();h.click('mode:practice');const before=JSON.stringify(h.sandbox.inspect().state);h.click('table-help');const html=h.node('modal-content').innerHTML;
 assert.match(html,/3 步上手/);assert.match(html,/不含进贡/);assert.match(html,/默认关闭/);h.click('modal-close');assert.equal(JSON.stringify(h.sandbox.inspect().state),before);
});
test('native pause, visibility and pagehide compose without accidentally resuming AI or audio',()=>{
 const h=harness();h.click('mode:classic');h.click('auto');h.events['guandan-pause']();h.sandbox.document.hidden=false;h.events.visibilitychange();
 assert.equal(h.sandbox.inspect().paused,true);assert.equal(h.audioState.active,false);assert.equal(h.tick(),false);
 h.events.pagehide();h.events['guandan-resume']();assert.equal(h.sandbox.inspect().paused,true);assert.equal(h.tick(),false);
 h.events.pageshow();assert.equal(h.sandbox.inspect().paused,false);assert.equal(h.audioState.active,true);assert.equal([...h.tasks.values()].filter(t=>t.ms===1300).length,1);
 h.sandbox.document.hidden=true;h.events.visibilitychange();h.events['guandan-resume']();assert.equal(h.sandbox.inspect().paused,true);assert.equal(h.tick(),false);
 h.sandbox.document.hidden=false;h.events.visibilitychange();assert.equal(h.sandbox.inspect().paused,false);assert.equal([...h.tasks.values()].filter(t=>t.ms===1300).length,1);
});

test('public counting panel shows aggregate estimates and never exposes hidden hands',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;
 const before=JSON.stringify(s);h.click('history');h.click('card-count');
 assert.match(h.node('modal-content').innerHTML,/外面还有 81 张/);
 assert.match(h.node('modal-content').innerHTML,/无法确定牌在哪一家/);
 assert.equal(JSON.stringify(s),before);
 h.click('card-count-back');assert.match(h.node('modal-content').innerHTML,/整局出牌记录/);h.click('hand-plan');assert.match(h.node('modal-content').innerHTML,/手牌拆解/);assert.match(h.node('modal-content').innerHTML,/不是最佳出牌顺序/);h.click('plan-back');
 h.click('modal-close');assert.equal(JSON.stringify(s),before);
});

test('coach is opt-in, advice preselects without playing, and feedback pauses AI',()=>{
 const h=harness();h.click('mode:classic');h.click('settings');h.click('coach-toggle');h.click('modal-close');
 assert.equal(JSON.parse(h.storage.get('guandan-settings')).coachEnabled,true);
 const before=JSON.stringify(h.sandbox.inspect().state);h.click('hint');
 assert.match(h.node('modal-content').innerHTML,/教练/);h.click('coach-select');
 assert.equal(JSON.stringify(h.sandbox.inspect().state),before);assert.ok(h.sandbox.inspect().selected.size>0);
 h.click('play');assert.match(h.node('modal-content').innerHTML,/教练原建议/);
 assert.equal(h.node('modal').open,true);assert.equal(h.tick(),false);
 h.click('coach-continue');assert.equal(h.node('modal').open,false);
});
test('coach final play requeues settlement after feedback closes',()=>{
 const h=harness();h.click('settings');h.click('coach-toggle');h.click('modal-close');
 completeFixture(h);assert.equal(h.node('modal').open,true);assert.match(h.node('modal-content').innerHTML,/顺利走完/);
 assert.equal(h.sandbox.inspect().stats.rounds,1);
 h.click('coach-continue');h.tick();assert.match(h.node('modal-content').innerHTML,/默契制胜/);
});

test('deal and seat feedback only animate real actions, not resume/resize/selection',()=>{
 const h=harness(),runs=[],row={animate:(frames,opt)=>runs.push({name:'row',frames,opt})};
 h.node('hand').querySelectorAll=sel=>sel==='.hand-row,.hand-groups'?[row,row]:[];
 for(let i=0;i<4;i++)h.node('play-seat-'+i).querySelector=sel=>({animate:(frames,opt)=>runs.push({name:sel,frames,opt})});
 h.click('mode:classic');assert.equal(runs.length,2);
 h.events.resize();h.click('home');h.click('resume-table');h.click('hint');assert.equal(runs.length,2);
 h.click('clear');const s=h.sandbox.inspect().state,id=s.hands[0].find(c=>c.rank!==s.level).id;
 h.click('card:'+id);h.click('play');assert.equal(s.moveNumber,1);
 assert.equal(runs.length,3);assert.equal(runs[2].name,'.mini-hand');assert.ok(runs[2].opt.duration<=210);
 assert.equal(JSON.parse(h.storage.get('guandan-game')).state.moveNumber,1);
 h.sandbox.renderUI();assert.equal(runs.length,3);
});
test('a legal bomb gets one stronger landing and a legible static label with reduced motion',()=>{
 for(const reduced of [false,true]){
  const h=harness(),runs=[];h.sandbox.window.matchMedia=()=>({matches:reduced});
  h.node('play-seat-0').querySelector=()=>({animate:(frames,opt)=>runs.push({frames,opt})});
  h.click('mode:classic');const s=h.sandbox.inspect().state;
  s.turn=0;s.trick=null;s.hands[0]=[...['S','D','H','C'].map((suit,i)=>({id:'b'+i,rank:7,suit})),{id:'extra',rank:4,suit:'C'}];
  h.sandbox.renderUI();for(let i=0;i<4;i++)h.click('card:b'+i);h.click('play');
  assert.match(h.node('play-seat-0').innerHTML,/play-combo feel-power/);assert.match(h.node('play-seat-0').innerHTML,/炸/);
  assert.equal(s.moveNumber,1);assert.equal(runs.length,reduced?0:1);
  if(!reduced){assert.equal(runs[0].frames.length,3);assert.equal(runs[0].opt.duration,300)}
 }
});
test('passes do not cover the hand; a closed trick is announced in the turn bar',()=>{
 const h=harness();h.click('mode:classic');h.click('card:'+h.sandbox.inspect().state.hands[0][0].id);h.click('play');
 for(let i=0;i<3;i++){vm.runInContext('passTurn()',h.sandbox);assert.equal(h.node('toast').classList.contains('visible'),false)}
 assert.match(h.node('table-status').textContent,/本轮结束/);assert.equal(h.sandbox.inspect().state.turn,0);
});

test('school lessons use the live engine: exhaustive selections have just the intended goal',()=>{
 const h=harness();const all=vm.runInContext('schoolLessons',h.sandbox);assert.equal(all.length,12);
 for(const l of all){
  const success=[];
  for(let mask=0;mask<2**l.hand.length;mask++){
   const indices=new Set(l.hand.map((_,i)=>i).filter(i=>mask&(1<<i)));
   const graded=h.sandbox.gradeSchool(l,indices,false);
   if(graded.kind==='success')success.push([...indices]);
   if(graded.kind==='success'||graded.kind==='legal'){
    const selected=l.hand.filter((_,i)=>indices.has(i)),target=l.table.length?engine.classify(l.table,l.level??2):null;
    assert.ok(engine.classify(selected,l.level??2,target),l.key+' cannot credit an illegal play');
   }
  }
  assert.deepEqual(success,{pair:[[1,2]],wild:[[0,1,2,3,4]],partner:[],finish:[[0,1]],level:[[2]],house:[[0,1,2,3,4]],'pair-run':[[0,1,2,3,4,5]],steel:[[0,1,2,3,4,5]],joker:[],flush:[[0,1,2,3,4]],'save-bomb':[[0,1]],pressure:[[0]]}[l.key]);
  assert.equal(h.sandbox.gradeSchool(l,new Set(),true).kind,{pair:'legal',wild:'rule',partner:'success',finish:'legal',level:'legal',house:'rule','pair-run':'rule',steel:'rule',joker:'success',flush:'legal','save-bomb':'legal',pressure:'legal'}[l.key]);
 }
});
test('school entry and playable drills give rule, strategy, and completion feedback; persist only lesson badges',()=>{
 const h=harness();h.click('quick-guide');assert.match(h.node('modal-content').innerHTML,/星曜牌课 · 12 手实战/);h.click('school-lesson-0');
 h.click('school-submit');assert.match(h.node('school-response').textContent,/先点手牌/);
 h.click('school-card-4');h.click('school-submit');assert.match(h.node('school-response').textContent,/牌型对不上/);
 h.click('school-card-3');h.click('school-submit');assert.match(h.node('school-response').textContent,/合法，但换个思路/);
 assert.equal(h.node('school-next').hidden,true);assert.equal(h.storage.get('guandan-school-v1'),undefined);
 h.click('school-card-4');h.click('school-card-3');h.click('school-card-2');h.click('school-card-1');h.click('school-submit');
 assert.equal(h.node('school-next').hidden,false);assert.equal(h.node('school-response').dataset.kind,'success');
 assert.deepEqual(JSON.parse(h.storage.get('guandan-school-v1')),['pair']);assert.equal(h.storage.get('guandan-game'),undefined);
 h.click('school-next');assert.match(h.node('modal-content').innerHTML,/补一张顺子/);
 const restored=harness(h.storage);restored.click('quick-guide');assert.match(restored.node('modal-content').innerHTML,/已掌握 1 \/ 12/);
 restored.click('school-rules');assert.match(restored.node('modal-content').innerHTML,/3 步上手/);restored.click('school-start');assert.match(restored.node('modal-content').innerHTML,/星曜牌课 · 12 手实战/);
});
test('school cannot mutate a live table and its timer pauses until leaving',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const saved=h.storage.get('guandan-game'),real=JSON.stringify(h.sandbox.inspect().state);
 h.click('table-help');h.click('school-start');h.click('school-lesson-2');assert.equal(h.tick(),false);
 h.click('school-card-2');h.click('school-submit');assert.match(h.node('school-response').textContent,/规则上没错/);
 h.click('school-pass');assert.match(h.node('school-response').textContent,/并不是保证/);
 assert.equal(h.storage.get('guandan-game'),saved);assert.equal(JSON.stringify(h.sandbox.inspect().state),real);
 h.click('modal-close');assert.equal(h.node('modal').open,false);assert.ok(h.tick());
});
test('lesson progress survives malformed storage without rewarding bogus badges',()=>{
 for(const bad of [null,{},'pair',['pair','pair','unknown',5]]){const storage=new Map([['guandan-school-v1',JSON.stringify(bad)]]),h=harness(storage);
 h.click('quick-guide');assert.match(h.node('modal-content').innerHTML,Array.isArray(bad)?/已掌握 1 \/ 12/:/已掌握 0 \/ 12/);}
});

test('opt-in tribute survives Android pause/reload; human choices are legal and AI resumes normal play',()=>{
 let s;for(let i=0;i<100;i++){s=engine.createGame({seed:'tribute-ui/'+i});engine.beginTribute(s,{order:[0,1,2,3]});if(s.tribute.phase==='offer')break;}
 const data=new Map([['guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false})]]),h=harness(data);h.click('resume-table');
 assert.equal(h.node('hint').disabled,true);h.events['guandan-pause']();assert.equal(h.tick(),false);h.events['guandan-resume']();assert(h.tick());
 let running=h.sandbox.inspect().state;assert.equal(running.tribute.phase,'return');assert.equal(running.turn,0);assert.equal(running.moveNumber,0);assert(!h.node('play').disabled);
 h.click('play');assert.match(h.node('modal-content').innerHTML,/选一张还贡牌/);assert.match(h.node('modal-content').innerHTML,/收到/);h.click('modal-close');h.click('home');
 const j=harness(data);j.click('resume-table');const expected=engine.getTributeChoices(j.sandbox.inspect().state,0)[0].id;j.click('play');j.click('tribute-choice-0');
 running=j.sandbox.inspect().state;assert.equal(running.tribute.phase,'done');assert.equal(running.tribute.returns[0],expected);assert.equal(running.turn,3);assert.equal(running.hands[0].length,27);
 j.click('history');assert.match(j.node('modal-content').innerHTML,/局间贡还：.*收回/);j.click('modal-close');assert(j.tick());assert.equal(running.moveNumber,1);
});
test('tribute toggle persists but never changes the current hand or practice rules',()=>{
 const h=harness();h.click('mode:practice');const s=h.sandbox.inspect().state,before=JSON.stringify(s);h.click('game-settings');h.click('tribute-toggle');assert.equal(JSON.stringify(s),before);assert.equal(JSON.parse(h.storage.get('guandan-settings')).tributeEnabled,true);
 h.click('modal-close');h.click('home');h.click('mode:quick');h.click('restart');assert.equal(h.sandbox.inspect().state.tribute,undefined);
 const conf=new Map([['guandan-settings',JSON.stringify({tributeEnabled:true})],['guandan-match',JSON.stringify({levels:[5,2],level:5,lastOrder:[2,0,1,3]})]]);
 const replay=harness(conf);replay.click('mode:classic');assert.equal(replay.sandbox.inspect().state.tribute.double,true);
});

test('malformed saved states are not loaded or silently overwritten on backgrounding',()=>{
 const raw=create=>{const h=harness();h.click('mode:classic');const saved=JSON.parse(h.storage.get('guandan-game'));create(saved.state,saved);return JSON.stringify(saved)};
 for(const mutate of [
  s=>s.hands[0]=null,s=>s.turn=4,s=>s.hands[1].push(s.hands[0][0]),
  s=>s.hands[0][0].id='" bad card',s=>delete s.finished,s=>s.level=99,s=>s.history={},
  s=>s.trick={seat:1,cards:[]},s=>s.result={winnerTeam:1},(_,r)=>r.mode='bogus'
 ]){
  const payload=raw(mutate),storage=new Map([['guandan-game',payload],['guandan-stats','{"rounds":6,"wins":3}'],['guandan-match','{"levels":[2,2],"level":2}']]),h=harness(storage);
  assert.equal(h.sandbox.inspect().state,null);assert.equal(h.node('resume-table').hidden,true);
  assert.match(h.node('save-warning').textContent,/无法安全继续/);
  h.events.pagehide();assert.equal(storage.get('guandan-game'),payload);
  h.events.pageshow();h.click('mode:classic');assert.equal(h.sandbox.inspect().state.hands[0].length,27);
 }
 const storage=new Map([['guandan-game','{"truncated"']]),h=harness(storage);
 assert.match(h.node('save-warning').textContent,/无法读取/);h.events.pagehide();assert.equal(storage.get('guandan-game'),'{"truncated"');
});
test('settings and old counters with bad types use safe defaults/clamped values',()=>{
 const storage=new Map([['guandan-settings',JSON.stringify({difficulty:'unknown',speed:null,cardSize:'huge',handOrder:'invalid',effectsEnabled:'true',musicVolume:5,effectsVolume:-2})],['guandan-stats',JSON.stringify({rounds:'bad',wins:20})],['guandan-match',JSON.stringify({level:50,levels:[1,100]})]]),h=harness(storage);
 assert.equal(h.sandbox.inspect().stats.rounds,0);assert.equal(h.node('stat-rate').textContent,'—');h.click('mode:classic');
 assert.equal(h.sandbox.inspect().state.level,2);assert.equal(h.sandbox.inspect().state.difficulty,'normal');assert.match(h.node('sort').textContent,/点数排序/);
 assert.equal(h.audioState.settings.effectsEnabled,false);assert.equal(h.audioState.settings.musicVolume,1);assert.equal(h.audioState.settings.effectsVolume,0);
});
test('versioned settlement survives partial mirror writes exactly once',()=>{
 class Interrupted extends Map{set(k,v){if(this.fail&&['guandan-stats','guandan-match'].includes(k))throw new Error('disk failure');return super.set(k,v)}}
 const storage=new Interrupted(),h=harness(storage);storage.fail=true;
 completeFixture(h);assert.equal(h.node('save-warning').hidden,true,'authoritative game checkpoint succeeded despite redundant mirror failures');
 assert.equal(storage.get('guandan-stats'),undefined);assert.equal(JSON.parse(storage.get('guandan-game')).stats.wins,1);
 storage.fail=false;const restored=harness(storage);assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().match.level,5);
 restored.click('mode:classic');assert.equal(restored.sandbox.inspect().state.level,5);assert.equal(harness(storage).sandbox.inspect().stats.wins,1);
});
test('interrupt after final move before credit rewrites pending checkpoint and settles once',()=>{
 class Interrupted extends Map{set(k,v){if(this.fail&&k==='guandan-game'&&JSON.parse(v).roundSaved)throw new Error('disk failure');return super.set(k,v)}}
 const storage=new Interrupted(),h=harness(storage);storage.fail=true;
 completeFixture(h);const pending=JSON.parse(storage.get('guandan-game'));assert.equal(pending.roundSaved,false);assert.ok(pending.state.result);assert.equal(pending.stats.rounds,0);
 storage.fail=false;const restored=harness(storage);assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().match.level,5);
 const settled=JSON.parse(storage.get('guandan-game'));assert.equal(settled.roundSaved,true);assert.equal(settled.stats.wins,1);
 assert.equal(harness(storage).sandbox.inspect().stats.rounds,1);
});
test('completed-null checkpoint clears table but persists credited progress even with absent mirrors',()=>{
 const h=harness();completeFixture(h);h.tick();h.click('back-lobby');
 assert.equal(JSON.parse(h.storage.get('guandan-game')).state,null);
 h.storage.delete('guandan-stats');h.storage.delete('guandan-match');const restored=harness(h.storage);
 assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().match.level,5);assert.equal(restored.node('resume-table').hidden,true);
});
test('every checkpoint of a complete real seeded AI round can be loaded without losing its hand',()=>{
 for(const seed of ['first','second','third']){
  const s=engine.createGame({seed}),stats={rounds:0,wins:0},match={levels:[2,2],level:2};let count=0;
  while(!s.result&&count++<500){
   const move=engine.chooseMove(s,s.turn);if(move)engine.play(s,s.turn,move.ids,move.combo);else engine.pass(s,s.turn);
   if(!s.result&&count%4===1){const h=harness(new Map([['guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats,match})]]));assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.inspect().state)),JSON.parse(JSON.stringify(s)),seed+' move '+count)}
  }
  const h=harness(new Map([['guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats,match})]]));
  assert.ok(s.result);assert.equal(h.sandbox.inspect().stats.rounds,1);assert.ok(h.sandbox.inspect().state?.result);
 }
});

test('a rival turn preserves the physical hand and preselected cards; a changed hand redraws',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const s=h.sandbox.inspect().state;
 const id=s.hands[0][0].id;h.click('card:'+id);
 const card=h.node('card:'+id);
 h.sandbox.renderUI();assert.equal(h.node('card:'+id),card,'plain render must not replace untouched hand buttons');
 assert.equal(h.tick(),true);assert.equal(h.node('card:'+id),card,'AI action must not cancel ongoing touch/focus');
 assert.equal(h.sandbox.inspect().selected.has(id),true);
 h.click('sort');assert.notEqual(h.node('card:'+id),card,'layout/order changes do rebuild');
});
test('deal feedback never changes card hit geometry during a first tap',()=>{
 const h=harness(),frames=[];h.node('hand').querySelectorAll=()=>[{animate:(keyframes)=>frames.push(...keyframes)}];
 h.click('mode:classic');assert.ok(frames.length);assert.ok(frames.every(f=>!('transform' in f)),'deal must not displace the tap targets');
});
test('a stale stroke is discarded across native pause and resume',()=>{
 const h=harness();h.click('mode:classic');
 let removed=0;h.sandbox.fakeCard={classList:{remove:()=>removed++}};
 vm.runInContext("rangeStroke={active:true,preview:[fakeCard]}",h.sandbox);
 h.events['guandan-pause']();assert.equal(vm.runInContext('rangeStroke',h.sandbox),null);
 assert.equal(vm.runInContext('discardRangeClick',h.sandbox),true);assert.equal(removed,2);
 h.events['guandan-resume']();assert.equal(vm.runInContext('rangeStroke',h.sandbox),null);
});
test('transferring control to the AI discards a half-complete stroke',()=>{
 const h=harness();h.click('mode:classic');
 h.sandbox.fakeCard={classList:{remove(){}}};
 vm.runInContext("rangeStroke={active:true,preview:[fakeCard]}",h.sandbox);
 h.click('auto');assert.equal(vm.runInContext('rangeStroke',h.sandbox),null);assert.equal(h.sandbox.inspect().auto,true);
 h.click('auto');assert.equal(vm.runInContext('rangeStroke',h.sandbox),null);
});

test('school suggests review after a hint, then advances after unassisted success',()=>{
 const h=harness(new Map([['guandan-school-v1','["pair","wild","partner","finish"]']]));
 h.click('quick-guide');assert.match(h.node('modal-content').innerHTML,/已掌握 4 \/ 12/);
 assert.match(h.node('modal-content').innerHTML,/入门|初阶/);assert.match(h.node('modal-content').innerHTML,/进阶/);
 h.click('school-recommended');assert.match(h.node('modal-content').innerHTML,/级牌高于 A/);
 h.click('school-hint');h.click('school-card-2');h.click('school-submit');h.click('school-back');
 assert.match(h.node('modal-content').innerHTML,/建议复习/);
 const restored=harness(h.storage);restored.click('quick-guide');restored.click('school-recommended');
 assert.match(restored.node('modal-content').innerHTML,/级牌高于 A/);
 restored.click('school-card-2');restored.click('school-submit');restored.click('school-back');
 assert.match(restored.node('modal-content').innerHTML,/继续学习/);restored.click('school-recommended');assert.match(restored.node('modal-content').innerHTML,/三带二/);
 assert.equal(restored.storage.get('guandan-game'),undefined);
});

test('journey records real result once, survives mirror loss, and exposes objective review',()=>{
 const h=harness();h.click('journey-button');assert.match(h.node('modal-content').innerHTML,/我的牌艺/);
 h.click('journey-goal-double');assert.equal(JSON.parse(h.storage.get('guandan-journey-goal-v1')),'double');h.click('modal-close');
 completeFixture(h);h.tick();assert.match(h.node('modal-content').innerHTML,/本局牌座记录/);h.click('result-journal');assert.match(h.node('modal-content').innerHTML,/整局出牌记录/);h.click('modal-close');h.tick();
 assert.equal(h.sandbox.inspect().stats.journey.records[0].place,2);assert.equal(h.sandbox.inspect().stats.journey.records[0].plays,h.sandbox.inspect().state.history.filter(a=>a.type==='play'&&a.seat===0).length);
 assert.ok(h.sandbox.inspect().stats.journey.milestones.includes('double'));assert.ok(!h.sandbox.inspect().stats.journey.milestones.includes('head'));
 h.click('result-journey');assert.match(h.node('modal-content').innerHTML,/已达成/);h.click('journey-back');h.sandbox.showResults();assert.equal(h.sandbox.inspect().stats.journey.records.length,1);
 h.click('back-lobby');h.storage.delete('guandan-stats');const restored=harness(h.storage);restored.click('journey-button');
 assert.equal(restored.sandbox.inspect().stats.journey.records.length,1);assert.match(restored.node('modal-content').innerHTML,/携手双上/);
 restored.click('journey-clear');assert.equal(JSON.parse(restored.storage.get('guandan-journey-goal-v1')),null);
});
test('journey does not invent legacy round detail, ignores malformed data and excludes open-card training milestones',()=>{
 const h=harness(new Map([['guandan-stats',JSON.stringify({rounds:23,wins:12,journey:{milestones:['unknown'],records:[{mode:'<bad>',level:16,place:2}]}})]]));
 assert.equal(h.sandbox.inspect().stats.rounds,23);h.click('journey-button');assert.match(h.node('modal-content').innerHTML,/暂无详细对局/);assert.doesNotMatch(h.node('modal-content').innerHTML,/<bad>/);
 const s=engine.createGame({seed:'progression-practice'});s.result={winnerTeam:0,order:[0,2,1,3],matchWon:true};s.history=[];
 const j=h.sandbox.journeyAfterRound({},s,'practice');assert.equal(j.milestones.length,0);assert.equal(j.records[0].mode,'practice');
 const p=h.sandbox.journeyAfterRound({},s,'classic');assert.deepEqual([...p.milestones],['head','double','clear-a']);
 let bounded=p;for(let i=0;i<20;i++)bounded=h.sandbox.journeyAfterRound(bounded,s,'classic');
 assert.equal(bounded.records.length,12);assert.equal(bounded.milestones.length,3);
});

test('optional three-failed-A rule is frozen on deal; displays actual demotion and persists atomic progression',()=>{
 const data=new Map([['guandan-settings',JSON.stringify({aChallengeEnabled:true})],['guandan-match',JSON.stringify({levels:[14,9],level:14,aFailures:[2,0]})]]),h=harness(data);
 h.click('mode:classic');const s=h.sandbox.inspect().state;assert.equal(s.aFailures[0],2);
 h.click('game-settings');h.click('a-challenge-toggle');assert.equal(JSON.parse(data.get('guandan-settings')).aChallengeEnabled,false);assert.equal(s.aFailures[0],2);h.click('modal-close');
 let finalA;for(let i=0;i<100&&!finalA;i++){const candidate=engine.createGame({seed:'qa-a-demote-'+i,level:14,teamLevels:[14,9],aFailures:[2,0]});for(let n=0;n<350&&!candidate.result;n++){const m=engine.chooseMove(candidate);if(m)engine.play(candidate,candidate.turn,m.ids,m.combo);else engine.pass(candidate,candidate.turn)}if(candidate.result?.demotedTeams?.includes(0)&&candidate.result.nextLevel===2)finalA=candidate;}assert.ok(finalA,'real A demotion fixture required');Object.assign(s,finalA);h.sandbox.showResults();
 const html=h.node('modal-content').innerHTML;assert.match(html,/本队退回 2/);assert.match(html,/我方 三次不过 A，退回 2/);assert.doesNotMatch(html,/升 1 级/);
 const saved=JSON.parse(data.get('guandan-game'));assert.equal(saved.match.level,2);assert.deepEqual(saved.match.aFailures,[0,0]);assert.equal(saved.stats.rounds,1);
 const restored=harness(data);assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().match.level,2);
 restored.click('mode:classic');assert(!('aFailures'in restored.sandbox.inspect().state));
});
test('old match ignores invalid optional counters; enabling only takes effect on next classic deal',()=>{
 const conf=new Map([['guandan-settings',JSON.stringify({aChallengeEnabled:true})],['guandan-match',JSON.stringify({levels:[14,2],level:14,aFailures:[3,1]})]]),h=harness(conf);
 h.click('mode:classic');assert.deepEqual([...h.sandbox.inspect().state.aFailures],[0,0]);const a=harness(new Map([['guandan-settings',JSON.stringify({aChallengeEnabled:true})]]));a.click('mode:practice');assert.equal(a.sandbox.inspect().state.aFailures,undefined);
});


test('live public counts drive opening, table, endgame and result music and reset on the next deal',()=>{
 const h=harness();h.click('mode:classic');
 const st=h.sandbox.inspect().state;
 assert.equal(h.audioState.scenes.at(-1),'opening');
 h.click('hint');assert.equal(h.audioState.effects.at(-1),'hint');
 st.moveNumber=8;h.sandbox.renderUI();assert.equal(h.audioState.scenes.at(-1),'table');
 st.hands[1]=st.hands[1].slice(0,5);h.sandbox.renderUI();assert.equal(h.audioState.scenes.at(-1),'endgame');
 const ending=harness();completeFixture(ending);assert.equal(ending.audioState.scenes.at(-1),'settled');
 ending.sandbox.startGame('quick');assert.equal(ending.audioState.scenes.at(-1),'opening');
 ending.click('home');assert.equal(ending.audioState.active,false);
});

test('finished real rounds archive only public cards and replay every action with genuine remaining counts and verdicts',()=>{
 const h=harness();
 for(const seed of ['replay-1','replay-2','replay-3']){
  const s=engine.createGame({seed,level:7}),oracle=[];let count=0;
  while(!s.result&&count++<500){
   const m=engine.chooseMove(s,s.turn);if(m)engine.play(s,s.turn,m.ids,m.combo);else engine.pass(s,s.turn);
   oracle.push({remaining:s.hands.map(a=>a.length),turn:s.turn,trick:s.trick?.seat??null});
  }
  const archive=h.sandbox.publicReplay(s),before=JSON.stringify(s);
  assert.ok(archive);assert.equal(JSON.stringify(s),before);
  const publicIds=new Set(s.history.filter(a=>a.type==='play').flatMap(a=>a.cards.map(c=>c.id)));
  assert.deepEqual(new Set(archive.actions.flatMap(a=>a.cards||[]).map(c=>c.id)),publicIds);
  for(const c of s.hands.flat())assert.ok(!JSON.stringify(archive).includes('"'+c.id+'"'),'unplayed cards must not be saved in replay');
  const model=h.sandbox.replayModel(archive);assert.equal(model.frames.length,oracle.length+1);
  for(let i=0;i<oracle.length;i++){
   const f=model.frames[i+1];assert.deepEqual(JSON.parse(JSON.stringify(f.remaining)),oracle[i].remaining);assert.equal(f.turn,oracle[i].turn);assert.equal(f.trick?.seat??null,oracle[i].trick);assert.ok(f.explanation);
  }
  assert.equal(model.result.winnerTeam,s.result.winnerTeam);
  assert.equal(h.sandbox.replayModel({...archive,actions:archive.actions.slice(0,-1)}),null,'incomplete archive rejected');
  const forged=JSON.parse(JSON.stringify(archive));const play=forged.actions.find(a=>a.type==='play');play.declaration.key=-9;assert.equal(h.sandbox.replayModel(forged),null,'forged declaration rejected');
 }
});
test('replay journal is bounded, backward-compatible and does not touch a live game',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const live=JSON.stringify(h.sandbox.inspect().state);
 const replayed=engine.createGame({seed:'stored-replay'});while(!replayed.result){const m=engine.chooseMove(replayed,replayed.turn);m?engine.play(replayed,replayed.turn,m.ids,m.combo):engine.pass(replayed,replayed.turn)}
 let j={records:[],milestones:[]};for(let i=0;i<5;i++)j=h.sandbox.journeyAfterRound(j,replayed,'classic');
 assert.equal(j.records.filter(r=>r.replay).length,3);
 vm.runInContext('stats.journey='+JSON.stringify(j),h.sandbox);
 h.click('home');h.click('journey-button');h.click('journey-replay-0');
 assert.match(h.node('modal-content').innerHTML,/关键回合复盘/);assert.match(h.node('modal-content').innerHTML,/仅公开牌况/);
 h.click('replay-next');assert.equal(JSON.stringify(h.sandbox.inspect().state),live);
 h.click('replay-back');assert.match(h.node('modal-content').innerHTML,/我的牌艺/);
});

test('public replay preserves the actual non-default wildcard declaration and shows its concrete meaning',()=>{
 const h=harness();let fixture,chosen;
 for(let i=0;i<40&&!fixture;i++){
  const s=engine.createGame({seed:'ambiguous-replay-'+i,level:2}),moves=engine.getLegalMoves(s);
  for(const m of moves){
   const all=engine.classifyAll(m.cards,s.level);
   if(all.length<2||m.combo.wildUsed<1)continue;
   const natural=all[0];if(natural.type!==m.combo.type||natural.key!==m.combo.key||natural.pairRank!==m.combo.pairRank||natural.suit!==m.combo.suit){fixture=s;chosen=m;break}
  }
 }
 assert.ok(fixture&&chosen);
 engine.play(fixture,0,chosen.ids,chosen.combo);const declared=fixture.lastAction.combo;
 while(!fixture.result){const m=engine.chooseMove(fixture);m?engine.play(fixture,fixture.turn,m.ids,m.combo):engine.pass(fixture,fixture.turn)}
 const model=h.sandbox.replayModel(h.sandbox.publicReplay(fixture)),frame=model.frames[1];
 assert.deepEqual(JSON.parse(JSON.stringify(frame.action.combo)),declared);
 assert.match(frame.explanation,/百搭/);
 const detail=h.sandbox.declarationDetail(declared);
 assert.ok(frame.explanation.includes(detail),'same explicit R24 assignment explanation appears in public replay');
});

test('five deterministic tactical scenarios replay genuine prefixes and have real winning and losing choices',()=>{
 const h=harness(),defs=vm.runInContext('TACTIC_SCENARIOS',h.sandbox);assert.equal(defs.length,5);
 for(const def of defs){
  const start=h.sandbox.loadTactic(def.key);assert.ok(start);assert.equal(start.turn,0);assert.equal(start.moveNumber,def.prefix.length);assert.equal(start.hands.flat().length+start.history.flatMap(a=>a.cards||[]).length,108);
  assert.deepEqual(JSON.parse(JSON.stringify(start)),JSON.parse(JSON.stringify(h.sandbox.loadTactic(def.key))));
  const moves=[...engine.getLegalMoves(start),...(start.trick?[null]:[])],outcomes=[];
  for(const m of moves){
   const s=JSON.parse(JSON.stringify(start));m?engine.play(s,0,m.ids,m.combo):engine.pass(s,0);
   let n=0;while(!s.result&&n++<150){const x=engine.chooseMove(s);x?engine.play(s,s.turn,x.ids,x.combo):engine.pass(s,s.turn)}
   assert.ok(s.result);outcomes.push(s.result.winnerTeam===0);
  }
  assert.ok(outcomes.includes(true)&&outcomes.includes(false),def.key+' must contain a genuine decision');
 }
});
test('tactical scenario manual hint, action, resumable progress and retry do not modify ordinary table',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');h.click('play');const live=JSON.stringify(h.sandbox.inspect().state);
 h.click('table-help');h.click('school-start');h.click('school-tactics');assert.match(h.node('modal-content').innerHTML,/战术残局/);
 h.click('tactic-scenario-0');assert.match(h.node('modal-content').innerHTML,/残局/);const before=JSON.parse(h.storage.get('guandan-tactics-state-v1'));
 h.click('tactic-hint');assert.deepEqual(JSON.parse(h.storage.get('guandan-tactics-state-v1')),before,'hint never makes move');
 h.click('tactic-submit');const saved=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.ok(saved.suffix.length>0);
 assert.equal(JSON.stringify(h.sandbox.inspect().state),live);assert.equal(h.sandbox.inspect().stats.rounds,0);
 h.click('tactic-retry');const reset=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.equal(reset.suffix.length,0);
 h.click('modal-close');assert.equal(JSON.stringify(h.sandbox.inspect().state),live);
 assert.equal(h.sandbox.loadTactic(saved.key,[[99]]),null,'invalid training continuation is rejected');
});

test('transient storage errors remain scoped across tactic progress, game writes and later recovery',()=>{
 class Faulty extends Map{set(k,v){if(this.bad?.has(k))throw Error('quota');return super.set(k,v)}}
 const storage=new Faulty(),h=harness(storage);storage.bad=new Set(['guandan-tactics-state-v1']);
 h.click('quick-guide');h.click('school-tactics');h.click('tactic-scenario-0');
 assert.match(h.node('save-warning').textContent,/存储不可用/);
 h.click('modal-close');h.click('mode:classic');h.click('home');assert.match(h.node('save-warning').textContent,/存储不可用/,'successful real match save must not hide independent training failure');
 const live=storage.get('guandan-game');storage.bad.clear();
 h.click('quick-guide');h.click('school-tactics');h.click('tactic-scenario-0');
 assert.equal(h.node('save-warning').hidden,true);assert.equal(storage.get('guandan-game'),live);
});
test('a failed archive settlement checkpoint retries atomically without duplicate replay records',()=>{
 class Faulty extends Map{set(k,v){if(this.fail&&k==='guandan-game')throw Error('quota');return super.set(k,v)}}
 const s=engine.createGame({seed:'archive-failure'});while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
 const storage=new Faulty([['guandan-game',JSON.stringify({schema:2,state:s,mode:'classic',roundSaved:false,stats:{rounds:0,wins:0},match:{levels:[2,2],level:2}})]]);
 storage.fail=true;const h=harness(storage);assert.match(h.node('save-warning').textContent,/存储不可用/);assert.equal(h.sandbox.inspect().stats.journey.records.length,1);
 storage.fail=false;h.events.pagehide();assert.equal(h.node('save-warning').hidden,true);
 const restored=harness(storage);assert.equal(restored.sandbox.inspect().stats.rounds,1);assert.equal(restored.sandbox.inspect().stats.journey.records.length,1);assert.ok(restored.sandbox.inspect().stats.journey.records[0].replay);
});
test('obsolete queued AI callback cannot play after taking back control or leaving the table',()=>{
 for(const exit of ['auto','home','pause']){
  const h=harness();h.click('mode:classic');h.click('auto');
  const stale=[...h.tasks.values()].find(t=>t.ms===1300);assert.ok(stale);
  if(exit==='pause'){h.events['guandan-pause']();h.events['guandan-resume']()}else h.click(exit);
  const before=JSON.stringify(h.sandbox.inspect().state);
  stale.fn();assert.equal(JSON.stringify(h.sandbox.inspect().state),before,exit);
 }
});
test('picker undo restores a cleared selection without closing the large-card grid',()=>{
 const h=harness();h.click('mode:classic');h.click('expand-hand');
 const ids=h.sandbox.inspect().state.hands[0].slice(0,2).map(c=>c.id);
 h.click('picker-card:'+ids[0]);h.click('picker-card:'+ids[1]);h.click('picker-clear');
 assert.equal(h.sandbox.inspect().selected.size,0);
 assert.equal(typeof h.node('picker-undo').onclick,'function');
 h.click('picker-undo');assert.deepEqual([...h.sandbox.inspect().selected],ids);
 assert.equal(h.node('modal').open,true);assert.equal(h.sandbox.inspect().state.moveNumber,0);
 h.click('picker-undo');assert.deepEqual([...h.sandbox.inspect().selected],ids.slice(0,1));
});
test('picker same-point operation selects only a deliberate physical rank group as one undoable edit',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;
 s.hands[0]=[{id:'a',rank:7,suit:'S'},{id:'b',rank:7,suit:'C'},{id:'c',rank:7,suit:'D'},{id:'w',rank:2,suit:'H'}];h.sandbox.renderUI();h.click('expand-hand');
 h.click('picker-card:a');assert.equal(typeof h.node('picker-group').onclick,'function');
 h.click('picker-group');assert.deepEqual([...h.sandbox.inspect().selected].sort(),['a','b','c']);
 h.click('picker-undo');assert.deepEqual([...h.sandbox.inspect().selected],['a']);
 h.click('picker-card:w');assert.equal(h.node('picker-group').hidden,true);
 h.click('picker-undo');h.click('picker-group');h.click('picker-group');
 assert.equal(h.sandbox.inspect().selected.size,0);h.click('picker-undo');
 assert.deepEqual([...h.sandbox.inspect().selected].sort(),['a','b','c']);assert.equal(s.moveNumber,0);
});

test('normal hint cycles distinct faces instead of the second physical copy',()=>{
 const h=harness();h.click('mode:classic');const s=h.sandbox.inspect().state;s.hands[0]=[{id:'a',rank:3,suit:'S'},{id:'b',rank:3,suit:'S'},{id:'c',rank:4,suit:'H'}];s.turn=0;s.trick=null;h.sandbox.renderUI();
 h.click('hint');assert.equal([...h.sandbox.inspect().selected][0],'a');h.click('hint');assert.deepEqual([...h.sandbox.inspect().selected].sort(),['a','b']);
 h.click('hint');assert.equal([...h.sandbox.inspect().selected][0],'c');assert.equal(h.node('play').disabled,false);
});

test('R55 school selections preview actual legality and declaration identity before submission',()=>{
 const h=harness(),l=vm.runInContext('schoolLessons[0]',h.sandbox);
 const pair=h.sandbox.schoolSelectionPreview(l,new Set([1,2]));assert.equal(pair.valid,true);assert.equal(pair.combo.rank,7);
 assert.equal(h.sandbox.schoolSelectionPreview(l,new Set([4])).valid,false);
 const wild=vm.runInContext('schoolLessons[1]',h.sandbox),w=h.sandbox.schoolSelectionPreview(wild,new Set([0,1,2,3,4]));assert.ok(w.valid);assert.equal(w.combo.wildAssignments[0].rank,7);
 h.click('quick-guide');h.click('school-lesson-0');h.click('school-card-1');assert.match(h.node('school-response').textContent,/不同牌型/);
 h.click('school-card-2');assert.match(h.node('school-response').textContent,/对子.*7/);assert.equal(h.storage.get('guandan-school-v1'),undefined);
});

test('R56 practice laboratory generates varying physically possible engine-valid tasks',()=>{
 const h=harness(),sets=new Set();
 for(let i=0;i<2496;i++){
  const l=h.sandbox.schoolLabLesson(i);sets.add(l.scene+'|'+l.hand.map(engine.cardLabel).join(','));
  const all=[...l.hand,...l.table];assert.equal(new Set(all.map(c=>c.id)).size,all.length);const faces=new Map();
  for(const c of all){const k=engine.cardLabel(c);faces.set(k,(faces.get(k)||0)+1)}assert.ok(Math.max(...faces.values())<=2);
  let solutions=0;
  for(let mask=0;mask<2**l.hand.length;mask++){const ids=new Set(l.hand.flatMap((_,j)=>mask&(1<<j)?[j]:[]));if(h.sandbox.gradeSchool(l,ids,false).kind==='success')solutions++}
  assert.equal(solutions,l.passSuccess?0:1,l.scene);if(l.passSuccess)assert.equal(h.sandbox.gradeSchool(l,new Set(),true).kind,'success');
 }
 assert.ok(sets.size>=60);
 h.click('quick-guide');h.click('school-lab');assert.match(h.node('modal-content').innerHTML,/规则实验室/);
 assert.equal(h.storage.get('guandan-school-v1'),undefined);h.click('school-lab-skip');assert.match(h.node('modal-content').innerHTML,/第 2 题/);
});

test('R57 high-pressure branch and wildcard route are real seeded exercises',()=>{
 const h=harness(),defs=vm.runInContext('TACTIC_SCENARIOS',h.sandbox);assert.ok(defs.some(d=>d.key==='defend'));assert.ok(defs.some(d=>d.key==='wild-route'));
 for(const key of ['defend','wild-route']){
  const s=h.sandbox.loadTactic(key);assert.equal(s.turn,0);assert.equal(s.hands.flat().length+s.history.flatMap(a=>a.cards).length,108);
  if(key==='defend'){assert.equal(s.trick.combo.type,'single');assert.equal(s.hands[s.trick.seat].length,2);assert.ok(engine.getLegalMoves(s).every(m=>m.combo.bomb))}
  else{const ms=engine.getLegalMoves(s);assert.ok(ms.some(m=>ms.some(n=>m.ids.length===n.ids.length&&m.ids.every(id=>n.ids.includes(id))&&!handLayout.sameDeclaration(m.combo,n.combo))))}
 }
});

test('R58 multiple independent tactical sessions migrate legacy progress and survive switching',()=>{
 const h=harness();
 const old=h.sandbox.loadTactic('follow'),move=engine.chooseMove(old);engine.play(old,0,move.ids,move.combo);
 while(!old.result&&old.turn!==0){const m=engine.chooseMove(old);m?engine.play(old,old.turn,m.ids,m.combo):engine.pass(old,old.turn)}
 const def=vm.runInContext('TACTIC_SCENARIOS[0]',h.sandbox),suffix=JSON.parse(JSON.stringify(old.history.slice(def.prefix.length).map(h.sandbox.tacticRecord)));
 h.storage.set('guandan-tactics-state-v1',JSON.stringify({key:'follow',suffix}));
 h.sandbox.openTactic('defend');h.click('tactic-pass');
 const saved=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.deepEqual(saved.sessions.follow,suffix);assert.ok(saved.sessions.defend.length);
 h.sandbox.openTactic('follow');assert.deepEqual(JSON.parse(h.storage.get('guandan-tactics-state-v1')).suffix,suffix);
 h.click('tactic-retry');const reset=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.equal(reset.sessions.follow.length,0);assert.deepEqual(reset.sessions.defend,saved.sessions.defend);
 const tampered={...saved,sessions:{...saved.sessions,follow:[[99]],unknown:[1]}};
 assert.equal(h.sandbox.tacticSavedSession(tampered,'follow'),null);assert.equal(h.sandbox.tacticSavedSession(tampered,'unknown'),null);
});

test('R59 tactical explicit declarations retain the selected wildcard meaning in the real engine',()=>{
 const h=harness(),s=h.sandbox.loadTactic('wild-route'),sorted=engine.sortHand(s.hands[0],s.level);
 const moves=engine.getLegalMoves(s),m=moves.find(a=>moves.some(b=>a.ids.length===b.ids.length&&a.ids.every(id=>b.ids.includes(id))&&!handLayout.sameDeclaration(a.combo,b.combo)));
 const chosen=sorted.filter(c=>m.ids.includes(c.id)),a=h.sandbox.tacticSelection(s,new Set(m.ids));
 assert.ok(a.choices.length>1);
 h.sandbox.openTactic('wild-route');
 for(const c of chosen)h.click('tactic-card-'+sorted.indexOf(c));
 assert.equal(h.node('tactic-declaration').hidden,false);
 const explicit=a.choices[1];h.node('tactic-declaration').onchange({target:{value:'1'}});
 assert.match(h.node('tactic-tip').textContent,/百搭/);h.click('tactic-submit');
 const saved=JSON.parse(h.storage.get('guandan-tactics-state-v1'));
 const result=h.sandbox.loadTactic(saved.key,saved.suffix),def=vm.runInContext('TACTIC_SCENARIOS.find(d=>d.key==="wild-route")',h.sandbox);
 assert.ok(handLayout.sameDeclaration(result.history[def.prefix.length].combo,explicit));
});

test('R60 tactical undo restores the exact last human turn and all subsequent AI decisions atomically',()=>{
 const h=harness();h.sandbox.openTactic('defend');h.click('tactic-pass');
 const first=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.ok(first.suffix.length);assert.equal(h.sandbox.previousTacticDecision(first.suffix).length,0);
 h.click('tactic-undo');const restored=JSON.parse(h.storage.get('guandan-tactics-state-v1'));assert.equal(restored.suffix.length,0);assert.equal(h.sandbox.loadTactic(restored.key,restored.suffix).turn,0);
 assert.deepEqual(restored.sessions.defend,[]);assert.match(h.node('modal-content').innerHTML,/已回到上次决策/);
 assert.equal(h.sandbox.previousTacticDecision([]),null);assert.deepEqual(Array.from(h.sandbox.previousTacticDecision([[0],[1],[0],[2]]),a=>Array.from(a)),[[0],[1]]);
});

test('R61 replay navigation jumps only to actual own-seat actions and bounds its public timeline',()=>{
 const h=harness(),s=engine.createGame({seed:'r61-navigation'});
 while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
 const model=h.sandbox.replayModel(h.sandbox.publicReplay(s));
 for(let i=0;i<model.frames.length;i++)for(const dir of [-1,1]){
  const actual=h.sandbox.replayOwnStep(model.frames,i,dir);
  const steps=model.frames.map((f,j)=>f.action?.seat===0?j:-1).filter(n=>n>=0),expected=dir>0?steps.find(j=>j>i):steps.filter(j=>j<i).at(-1);
  assert.equal(actual,expected??null);
 }
 h.sandbox.showPublicReplay(model.replay,()=>{});h.click('replay-begin');h.click('replay-own-next');
 assert.match(h.node('modal-content').innerHTML,/本步/);
});

test('R62 round learning observations cite only contemporaneous public evidence and real practice links',()=>{
 const h=harness();let cases=0;
 for(let i=0;i<12;i++){
  const s=engine.createGame({seed:'r62-learning/'+i});
  while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
  const model=h.sandbox.replayModel(h.sandbox.publicReplay(s)),points=h.sandbox.replayLearningPoints(model);
  for(const p of points){
   assert.ok(h.sandbox.tacticDefinition(p.training));assert.ok(p.steps.length);assert.equal(new Set(p.steps).size,p.steps.length);
   for(const j of p.steps){const f=model.frames[j],before=model.frames[j-1];assert.equal(f.action.seat,0);
    if(p.key==='partner')assert.equal(before.trick.seat,2);
    if(p.key==='pressure'){assert.ok(before.trick.seat%2===1);assert.ok(before.remaining[before.trick.seat]<=2)}
    if(p.key==='power')assert.ok(f.action.combo?.bomb);
    if(p.key==='wild')assert.ok(f.action.combo?.wildUsed>0);
   }
   cases+=p.steps.length;
  }
 }
 assert.ok(cases>10);
 const h2=harness(),s=engine.createGame({seed:'r62-feedback'});
 while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
 const archive=h2.sandbox.publicReplay(s);h2.sandbox.showPublicReplay(archive,()=>{});h2.click('replay-insights');assert.match(h2.node('modal-content').innerHTML,/只根据公开/);
});

test('undo Space activation arms once, releases once, and cancels on lost ownership',()=>{
 const h=harness();h.click('mode:classic');h.click('expand-hand');
 const ids=h.sandbox.inspect().state.hands[0].slice(0,2).map(c=>c.id);
 const button=h.node('picker-undo'),doc=h.sandbox.document;
 button.isConnected=true;button.click=()=>h.click('picker-undo');doc.activeElement=button;
 const key=(t,repeat=false)=>{let consumed=false;button.events[t]({key:' ',repeat,preventDefault(){consumed=true}});return consumed};
 h.click('picker-card:'+ids[0]);h.click('picker-card:'+ids[1]);
 assert.equal(key('keydown'),true);assert.equal(key('keydown',true),true);
 assert.equal(h.sandbox.inspect().selected.size,2,'hold has no extra activation');
 assert.equal(key('keyup'),true);assert.equal(h.sandbox.inspect().selected.size,1);
 assert.equal(key('keyup'),false);assert.equal(h.sandbox.inspect().selected.size,1);
 key('keydown');button.events.blur();key('keyup');assert.equal(h.sandbox.inspect().selected.size,1);
 key('keydown');button.events.pointerdown();key('keyup');assert.equal(h.sandbox.inspect().selected.size,1);
 key('keydown');button.disabled=true;key('keyup');assert.equal(h.sandbox.inspect().selected.size,1);
 button.disabled=false;key('keydown');doc.activeElement=h.node('picker-done');key('keyup');assert.equal(h.sandbox.inspect().selected.size,1);
 doc.activeElement=button;key('keydown');button.isConnected=false;key('keyup');assert.equal(h.sandbox.inspect().selected.size,1);
 button.isConnected=true;assert.equal(key('keydown'),true);assert.equal(key('keyup'),true);assert.equal(h.sandbox.inspect().selected.size,0);
 assert.equal(key('keydown'),false);assert.equal(h.sandbox.inspect().state.moveNumber,0);
});


test('reopening a completed table result never repeats its sound',()=>{
 const h=harness();completeFixture(h);
 h.sandbox.showResults();h.sandbox.showResults();h.click('modal-close');h.sandbox.showResults();
 assert.equal(h.audioState.effects.filter(n=>n==='win'||n==='lose').length,1);
});
test('paused native lifecycle rejects even a queued manual play and restores exact selection on resume',()=>{
 const h=harness();h.click('mode:classic');h.click('hint');const prior=JSON.stringify(h.sandbox.inspect().state),ids=[...h.sandbox.inspect().selected];
 h.events['guandan-pause']();assert.equal(h.node('play').disabled,true);
 h.node('play').onclick();assert.equal(JSON.stringify(h.sandbox.inspect().state),prior);
 h.events['guandan-resume']();assert.equal(h.node('play').disabled,false);assert.deepEqual([...h.sandbox.inspect().selected],ids);
 h.click('expand-hand');h.events['guandan-pause']();assert.equal(h.node('picker-play').disabled,true);
 h.node('picker-play').onclick();assert.equal(JSON.stringify(h.sandbox.inspect().state),prior);
 h.events['guandan-resume']();assert.equal(h.node('picker-play').disabled,false);h.click('picker-play');
 assert.equal(h.sandbox.inspect().state.moveNumber,1);
});

test('return advice appears without hiding alternate legal choices or automating the human exchange',()=>{
 let s;for(let k=0;k<100;k++){s=engine.createGame({seed:'return-advice-ui/'+k,difficulty:'hard'});engine.beginTribute(s,{order:[0,1,2,3]});if(s.tribute.phase==='resisted')continue;while(s.tribute.phase==='offer')engine.submitTribute(s,s.turn,engine.getTributeChoices(s)[0].id);if(s.turn===0&&engine.getTributeChoices(s).length>1)break;}
 const choices=engine.getTributeChoices(s),a=engine.tributeRecommendation(s),other=choices.findIndex(c=>c.id!==a.card.id),data=new Map([['guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false})]]),h=harness(data);h.click('resume-table');h.click('play');const html=h.node('modal-content').innerHTML;
 assert.match(html,/建议还/);assert.equal((html.match(/id="tribute-choice-/g)||[]).length,choices.length);h.click('tribute-choice-'+other);assert.equal(h.sandbox.inspect().state.tribute.returns[0],choices[other].id);
});

test('public card-count panel explains single resistance’s two known big jokers instead of claiming all ownership is unknowable',()=>{
 let s;for(let k=0;k<200;k++){s=engine.createGame({seed:'resist-count-ui/'+k,difficulty:'hard'});engine.beginTribute(s,{order:[0,1,2,3]});if(s.tribute.phase==='resisted')break;}
 assert.equal(s.tribute.phase,'resisted');const data=new Map([['guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false})]]),h=harness(data);h.click('resume-table');h.click('history');h.click('card-count');const html=h.node('modal-content').innerHTML;assert.match(html,/公开可确认归属/);assert.match(html,/星野：大王；星野：大王/);
});

test('coach bomb comparison preselects actual ordinary alternative and never plays it for the human',()=>{
 const s=replayCoachFixture('bomb'),a=engine.coachAdvice(s),data=new Map([['guandan-settings',JSON.stringify({coachEnabled:true})],['guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false})]]),h=harness(data);h.click('resume-table');h.click('hint');assert.match(h.node('modal-content').innerHTML,/另一种：保留火力/);h.click('coach-alternative');assert.deepEqual([...h.sandbox.inspect().selected].sort(),a.alternative.move.ids.slice().sort());assert.equal(h.sandbox.inspect().state.moveNumber,32);assert.equal(h.node('play').disabled,false);h.click('play');assert.equal(h.sandbox.inspect().state.moveNumber,33);assert.match(h.node('modal-content').innerHTML,/保留火力的选择/);
});

test('optional equal-score AI variety setting is frozen per new deal and restores without changing existing hand',()=>{
 const h=harness();h.click('mode:classic');const before=JSON.stringify(h.sandbox.inspect().state);h.click('game-settings');h.click('varied-ai-toggle');assert.equal(JSON.parse(h.storage.get('guandan-settings')).variedAIEnabled,true);assert.equal(JSON.stringify(h.sandbox.inspect().state),before);h.click('modal-close');h.click('home');h.click('mode:quick');h.click('restart');assert.equal(h.sandbox.inspect().state.variedAI,true);h.click('home');const restored=harness(h.storage);restored.click('resume-table');assert.equal(restored.sandbox.inspect().state.variedAI,true);
});

test('repeated hints on the same public hand build distinct alternatives once and invalidate after a real move',()=>{
 const h=harness();let calls=0;h.sandbox.distinctHints=moves=>{calls++;return engine.distinctHints(moves)};h.click('mode:classic');h.click('hint');assert.equal(calls,1);h.click('hint');h.events.resize();h.click('hint');assert.equal(calls,1);
 h.click('play');assert.equal(h.sandbox.inspect().state.moveNumber,1);let ticks=0;while(h.sandbox.inspect().state.turn!==0&&!h.sandbox.inspect().state.result){assert(h.tick());assert(++ticks<20)}h.click('hint');if(!h.node('hint').disabled)assert.equal(calls,2);
});

test('R105 classroom exact declaration choices can satisfy a lower valid meaning rather than default strongest',()=>{
 const h=harness();
 for(let i=0;i<3;i++){
  const l=h.sandbox.schoolDeclarationLesson(i),ids=new Set(l.hand.map((_,j)=>j)),a=h.sandbox.schoolSelectionPreview(l,ids);
  assert.ok(a.choices.length>1);const goal=a.choices.find(c=>c.type===l.goalCombo[0]&&c.rank===l.goalCombo[1]&&(l.goalCombo[2]==null||c.pairRank===l.goalCombo[2]));assert.ok(goal);
  assert.equal(h.sandbox.gradeSchool(l,ids,false,goal).kind,'success');
  assert.equal(h.sandbox.gradeSchool(l,ids,false,{...goal,key:-9}).kind,'rule');
 }
 h.click('quick-guide');h.click('school-declaration-lab');
 for(let i=0;i<5;i++)h.click('school-card-'+i);
 const l=h.sandbox.schoolDeclarationLesson(0),a=h.sandbox.schoolSelectionPreview(l,new Set([0,1,2,3,4]));
 const index=a.choices.findIndex(c=>c.type==='fullHouse'&&c.rank===4&&c.pairRank===8);
 assert.equal(h.node('school-declaration').hidden,false);h.node('school-declaration').onchange({target:{value:String(index)}});h.click('school-submit');assert.match(h.node('school-response').textContent,/这一手过关/);
 assert.equal(h.storage.get('guandan-school-v1'),undefined);
});

test('R106 advanced rule laboratory covers low-A straight, principal triple, six-bomb power, and a true no-follow case',()=>{
 const h=harness(),[low,house,bomb,none]=[4,5,6,7].map(i=>h.sandbox.schoolLabLesson(i));
 assert.equal(low.goalCombo[0],'straight');assert.equal(low.goalCombo[1],5);assert.deepEqual(Array.from(low.hand.slice(0,5),c=>c.rank),[14,2,3,4,5]);
 assert.equal(house.goalCombo[0],'fullHouse');const a=engine.classify(house.table,house.level);assert.equal(a.type,'fullHouse');
 assert.equal(bomb.goalCombo[0],'bomb');assert.equal(engine.classify(bomb.table,bomb.level).type,'straightFlush');assert.equal(engine.classify(bomb.hand.slice(0,6),bomb.level).size,6);
 assert.equal(none.passSuccess,true);assert.equal(h.sandbox.gradeSchool(none,new Set(),true).kind,'success');
 for(let mask=1;mask<2**none.hand.length;mask++)assert.equal(h.sandbox.gradeSchool(none,new Set(none.hand.flatMap((_,i)=>mask&(1<<i)?[i]:[])),false).kind,'rule');
});

test('R107 learning evidence distinguishes submitted legality, goal fit, hints and independent success',()=>{
 const h=harness();h.click('quick-guide');h.click('school-lesson-0');h.click('school-submit');
 h.click('school-card-3');h.click('school-card-4');h.click('school-submit');h.click('school-hint');h.click('school-hint');
 for(const i of [3,4,1,2])h.click('school-card-'+i);h.click('school-submit');
 const raw=JSON.parse(h.storage.get('guandan-school-evidence-v1'));assert.deepEqual(raw.economy,{submits:3,rule:1,goal:1,solo:0,helped:1,hints:1});
 const restored=harness(h.storage);restored.click('quick-guide');restored.click('school-evidence');assert.match(restored.node('modal-content').innerHTML,/规则或操作提醒 1/);
 assert.equal(h.storage.get('guandan-game'),undefined);
 assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.normalizeSchoolEvidence({economy:{submits:1,rule:99,goal:0,solo:0,helped:0,hints:0},unknown:raw.economy}))),{});
});

test('R108 optional targeted review uses actual evidence and does not move general lab cursor',()=>{
 const storage=new Map([['guandan-school-evidence-v1',JSON.stringify({economy:{submits:3,rule:2,goal:0,solo:0,helped:1,hints:1},level:{submits:2,rule:0,goal:0,solo:2,helped:0,hints:0}})],['guandan-school-lab-v1','13']]),h=harness(storage);
 assert.equal(h.sandbox.schoolEvidenceRecommendation(h.sandbox.schoolEvidence()).key,'economy');
 for(const topic of ['economy','level','wild','sequence','house','power','joker'])for(let i=0;i<40;i++){const n=h.sandbox.schoolTopicNextIndex(topic,i);assert.equal(h.sandbox.schoolLabLesson(n).topic,topic)}
 h.click('quick-guide');h.click('school-evidence');h.click('school-evidence-recommend');assert.match(h.node('modal-content').innerHTML,/定向复练.*经济跟牌/);
 h.click('school-lab-skip');assert.match(h.node('modal-content').innerHTML,/定向复练.*经济跟牌/);assert.equal(h.storage.get('guandan-school-lab-v1'),'13');
 h.click('school-back');assert.match(h.node('modal-content').innerHTML,/我的练习证据/);
});

test('R109 two true completed routes retain first public divergence and actual outcomes',()=>{
 const h=harness(),d=h.sandbox.tacticDefinition('defend');
 function finish(firstPass){const s=h.sandbox.loadTactic(d.key);if(firstPass)engine.pass(s,0);else{const m=engine.chooseMove(s);engine.play(s,0,m.ids,m.combo)}
  while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
  return s.history.slice(d.prefix.length).map(h.sandbox.tacticRecord)}
 const fail=finish(true),win=finish(false);h.sandbox.recordTacticAttempt(d.key,fail);h.sandbox.recordTacticAttempt(d.key,win);h.sandbox.recordTacticAttempt(d.key,win);
 const routes=h.sandbox.tacticAttemptHistory()[d.key];assert.equal(routes.length,2);
 const comparison=h.sandbox.tacticRouteComparison(d.key);assert.equal(comparison.routes[0].won,true);assert.equal(comparison.routes[1].won,false);assert.equal(comparison.divergence.index,0);assert.equal(comparison.divergence.actions[1].type,'pass');
 h.sandbox.openTactic(d.key);h.click('tactic-routes');assert.match(h.node('modal-content').innerHTML,/首个不同选择/);h.click('tactic-routes-back');assert.match(h.node('modal-content').innerHTML,/火力该出手/);
 assert.equal(h.storage.get('guandan-game'),undefined);assert.equal(h.sandbox.normalizeTacticAttempts({defend:[[[99]]]}).defend,undefined);
});

test('R110 last tactical decision review reconstructs prior state, actual action and factual response',()=>{
 const h=harness(),d=h.sandbox.tacticDefinition('defend');const s=h.sandbox.loadTactic(d.key);
 engine.pass(s,0);while(!s.result&&s.turn!==0){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
 const suffix=s.history.slice(d.prefix.length).map(h.sandbox.tacticRecord),review=h.sandbox.tacticLastDecision(d.key,suffix);
 assert.equal(review.actual.type,'pass');assert.deepEqual(Array.from(review.beforeCounts),[8,9,2,2]);assert.deepEqual(Array.from(review.afterCounts),s.hands.map(a=>a.length));assert.ok(review.feedback.suggested.includes('炸弹'));
 assert.equal(h.sandbox.tacticLastDecision(d.key,[]),null);
 h.storage.set('guandan-tactics-state-v1',JSON.stringify({key:d.key,suffix}));h.sandbox.openTactic(d.key);h.click('tactic-decision-review');
 assert.match(h.node('modal-content').innerHTML,/当时建议/);assert.match(h.node('modal-content').innerHTML,/实际公开回应/);
 h.click('tactic-decision-back');assert.deepEqual(JSON.parse(h.storage.get('guandan-tactics-state-v1')).suffix,JSON.parse(JSON.stringify(suffix)));
});

test('R111 V2 public replay retains verified original progression and only explicitly revealed tribute cards',()=>{
 const h=harness();let s;
 for(let seed=1;seed<80;seed++){
  const candidate=engine.createGame({seed:'r111/'+seed,level:14,teamLevels:[14,12],aFailures:[2,0]});
  engine.beginTribute(candidate,{order:[0,2,1,3]});if(candidate.tribute.phase!=='offer')continue;
  while(engine.tributePending(candidate))engine.submitTribute(candidate,candidate.turn,engine.getTributeChoices(candidate)[0].id);
  while(!candidate.result){const m=engine.chooseMove(candidate);m?engine.play(candidate,candidate.turn,m.ids,m.combo):engine.pass(candidate,candidate.turn)}
  s=candidate;break;
 }
 assert.ok(s);const archive=h.sandbox.publicReplay(s);assert.equal(archive.version,2);const model=h.sandbox.replayModel(archive);
 assert.deepEqual(JSON.parse(JSON.stringify(model.result)),s.result);
 assert.equal(archive.context.tribute.leader,s.history[0].seat);assert.equal(archive.context.tribute.transfers.length,2);
 const publicIds=new Set([...Object.values(s.tribute.offers),...Object.values(s.tribute.returns)]);
 for(const c of s.hands.flat())if(!publicIds.has(c.id))assert.ok(!JSON.stringify(archive).includes('"'+c.id+'"'));
 assert.match(model.frames[0].explanation,/贡还/);
 const spoof=JSON.parse(JSON.stringify(archive));spoof.context.tribute.leader=(spoof.context.tribute.leader+1)%4;assert.equal(h.sandbox.replayModel(spoof),null);
 const bad=JSON.parse(JSON.stringify(archive));bad.context.result.nextLevel=1;assert.equal(h.sandbox.replayModel(bad),null);
 assert.ok(h.sandbox.replayModel({version:1,level:archive.level,actions:archive.actions}));
});

test('R112 replay quizzes ask only questions provable from actual archived frames',()=>{
 const h=harness();let types=new Set(),first;
 for(let i=0;i<10;i++){
  const s=engine.createGame({seed:'r112/'+i,level:2+i%13});
  while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
  const model=h.sandbox.replayModel(h.sandbox.publicReplay(s)),questions=h.sandbox.replayQuizQuestions(model);
  assert.ok(questions.length>=1);
  for(const q of questions){const before=model.frames[q.step-1],f=model.frames[q.step];types.add(q.key);assert.ok(q.choices.some(c=>c.value===q.answer));assert.equal(new Set(q.choices.map(c=>c.value)).size,q.choices.length);
   if(q.key==='lead'){assert.equal(f.action.trickClosed,true);assert.equal(q.answer,f.turn)}
   if(q.key==='count'){assert.equal(q.answer,before.remaining[f.action.seat]-f.action.cards.length)}
   if(q.key==='wild'){assert.equal(q.answer,f.action.combo.wildAssignments[0].rank)}
  }
  first??=model;
 }
 assert.deepEqual([...types].sort(),['count','lead','wild']);
 h.sandbox.showPublicReplay(first.replay,()=>{});h.click('replay-quiz');const q=h.sandbox.replayQuizQuestions(first)[0];
 h.click('replay-quiz-answer-'+q.choices.findIndex(c=>c.value===q.answer));assert.match(h.node('replay-quiz-feedback').textContent,/正确/);h.click('replay-quiz-step');assert.match(h.node('modal-content').innerHTML,new RegExp(q.step+'/'));
});

test('R111 metadata matrix: real normal/single/double/resisted replays preserve result and no unrevealed identities',()=>{
 const h=harness(),phases=new Set();
 for(let i=0;i<32;i++){
  const level=i%4===0?14:2+i%13,levels=level===14?[14,12]:[level,3],s=engine.createGame({seed:'r111-matrix/'+i,level,teamLevels:levels,...(level===14?{aFailures:[2,0]}:{})});
  if(i%3!==0){engine.beginTribute(s,{order:i%3===1?[0,1,2,3]:[0,2,1,3]});while(engine.tributePending(s)){const choices=engine.getTributeChoices(s);engine.submitTribute(s,s.turn,choices.at(-1).id)}}
  phases.add(s.tribute?.phase??'none');while(!s.result){const m=engine.chooseMove(s);m?engine.play(s,s.turn,m.ids,m.combo):engine.pass(s,s.turn)}
  const archive=h.sandbox.publicReplay(s);assert.ok(archive);assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.replayModel(archive).result)),s.result);
  const ids=new Set([...(s.tribute?Object.values(s.tribute.offers):[]),...(s.tribute?Object.values(s.tribute.returns):[])]);
  for(const c of s.hands.flat())if(!ids.has(c.id))assert.ok(!JSON.stringify(archive).includes('"'+c.id+'"'),'never retain an unrevealed card identity');
  if(s.tribute?.phase==='resisted')assert.deepEqual(Array.from(archive.context.tribute.transfers),[]);
 }
 assert.ok(phases.has('done')&&phases.has('resisted')&&phases.has('none'));
});
