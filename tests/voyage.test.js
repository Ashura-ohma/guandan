import assert from 'node:assert/strict';
import test from 'node:test';
import {STAGES,deal,viableMoves,winningRoute,applyMove,runBots,replay,verdict,award,readProgress,dayOf,itinerary,blankTicket,validTicket,land,nextLeg} from '../voyage.js';
for(const stage of STAGES)test(stage.name+' can be won and lost via actual engine commands',()=>{
 const s=deal(stage),all=s.hands.flat(),ids=all.map(c=>c.id);assert.equal(new Set(ids).size,ids.length);
 const route=winningRoute(stage,s);assert.ok(route?.length>0);
 const log=route.map(m=>m?.ids||null);
 assert.equal(verdict(stage,replay(stage,log)),true);
 const losing=viableMoves(s).some(m=>{const t=structuredClone(s);applyMove(t,m);runBots(stage,t);return winningRoute(stage,t)===null});
 assert.ok(losing,'At least one legal opener should make the goal unreachable');
 assert.equal(s.history.length,0);
});
test('best stamp is monotonic and corrupt input is discarded',()=>{
 assert.deepEqual(readProgress('{bad'),{});assert.deepEqual(readProgress({bad:3,loom:4,gate:2}),{gate:2});
 assert.deepEqual(award(award({},'gate',false,false),'gate',true,true),{gate:3});
 assert.deepEqual(award({},'loom',true,true),{loom:1});
});
test('calendar has 8 distinct three-stop routes across each 8-day span',()=>{
 const dates=Array.from({length:8},(_,i)=>dayOf(new Date(2026,11,1+i)));
 assert.equal(new Set(dates.map(x=>itinerary(x).join('-'))).size,8);
 for(const d of dates){const a=itinerary(d);assert.equal(new Set(a).size,3);assert.deepEqual(itinerary(d),a);}
});
test('daily checkpoint replays legal commands and score is only awarded after a real objective',()=>{
 const day='2026-12-02';let t=blankTicket(day);t.lit=1;
 for(let i=0;i<3;i++){
  t.lit=i===0?-1:1;
  const stage=STAGES[itinerary(day)[i]];
  t.log=winningRoute(stage,deal(stage)).map(m=>m?.ids||null);
  t=land(t,true);assert.deepEqual(land(t,true),t,'no double award');assert.ok(validTicket(t,day));
  if(i<2)t=nextLeg(t);
 }
 assert.equal(t.phase,'arrived');assert.equal(t.score,12);
 assert.equal(validTicket({...t,log:[['not-a-card']]},day),null);assert.equal(validTicket(t,'2026-12-03'),null);
});
test('life consumption only occurs on retry; restart is repeatable and cannot add lamp points',()=>{
 let t={...blankTicket('2026-12-02'),lit:0};
 for(let i=2;i>0;i--){t=land(t,false);assert.equal(t.phase,'wreck');t=nextLeg(t);assert.equal(t.lives,i-1);assert.equal(t.again,true);}
 assert.equal(land(t,false).phase,'ended');assert.equal(land(t,true).score,2);
});
test('wild recommendations agree with default declarations at every reachable human choice',()=>{
 const st=STAGES.find(x=>x.id==='loom'),queue=[[]],seen=new Set();
 while(queue.length){
  const path=queue.pop(),s=replay(st,path);if(verdict(st,s)!==null)continue;
  const key=JSON.stringify([s.hands.map(h=>h.map(c=>c.id)),s.trick,s.finished,s.passes]);if(seen.has(key))continue;seen.add(key);
  for(const m of viableMoves(s)){
    const next=structuredClone(s);applyMove(next,m);runBots(st,next);
    const line=[...path,m?.ids||null], actual=replay(st,line);
    assert.deepEqual(next.history,actual.history);
    queue.push(line);
  }
 }
 assert.ok(seen.size>=2);
});
