import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
function leadFixture(){const s=e.createGame({seed:'stage2-end-audit/18',level:7,dealer:2,difficulty:'hard'});while(s.moveNumber<60){const m=e.chooseMove(s);m?e.play(s,s.turn,m.ids,m.combo):e.pass(s,s.turn);}assert.equal(s.trick,null);return s;}
test('free-lead coach offers an actual legal alternative with no publicly possible immediate opponent finish',()=>{
 const s=leadFixture(),base=e.chooseMove(s),risk=e.publicFinishThreats(s,s.turn,base.combo),before=JSON.stringify(s),advice=e.coachAdvice(s);assert(risk.length);assert.equal(advice.lesson,'防尾牌领出');assert.equal(JSON.stringify(s),before);assert.deepEqual(e.publicFinishThreats(s,s.turn,advice.move.combo),[]);assert.notDeepEqual(advice.move.ids,base.ids);assert.match(advice.reason,/不代表/);
});
test('safe-lead advice stays public-only and does not silently load rejected hard bot policy',()=>{
 const s=leadFixture(),base=e.chooseMove(s),a=e.coachAdvice(s),seat=s.turn;s.hands=s.hands.map((h,i)=>i===seat?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden lead read');}}));
 assert.deepEqual(e.coachAdvice(s),a);assert.deepEqual(e.chooseMove(s),base);
});
