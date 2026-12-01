import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,coachAdvice,coachFeedback,classify,play} from '../engine.js';
const card=(rank,id, suit='S')=>({rank,id,suit});
function fixture(hand,partner,other=[card(6,'o1'),card(7,'o2')]){
 const s=createGame({seed:1,difficulty:'hard'});
 s.hands=[hand,other,partner,[card(8,'o3'),card(9,'o4')]];
 s.turn=0;return s;
}
test('coach advice does not use hidden cards, does not mutate state',()=>{
 const a=createGame({seed:42,difficulty:'hard'}),b=structuredClone(a),before=JSON.stringify(a);
 [b.hands[1],b.hands[3]]=[b.hands[3],b.hands[1]];
 assert.deepEqual(coachAdvice(a,0),coachAdvice(b,0));
 assert.equal(JSON.stringify(a),before);
 assert.equal(coachAdvice(a,1),null);
 assert.equal(coachAdvice(null),null);
});
test('coach teaches partner control and finishing exception',()=>{
 const s=fixture([card(5,'a'),card(7,'b')],[card(8,'p')]);
 s.trick={seat:2,combo:classify([card(4,'t')],2)};
 const a=coachAdvice(s,0);assert.equal(a.move,null);assert.match(a.reason,/搭档/);
 const f=coachFeedback(a,{type:'play',combo:classify([s.hands[0][0]],2),cards:[s.hands[0][0]]});
 assert.match(f.title,/搭档/);
 s.hands[0]=[card(5,'a')];const end=coachAdvice(s,0);assert.ok(end.move);assert.match(end.reason,/出完/);
 play(s,0,end.move.ids,end.move.combo);assert.match(coachFeedback(end,s.lastAction).title,/走完/);
});
test('coach differentiates no legal response and a legal strategic alternative',()=>{
 const s=fixture([card(3,'a'),card(4,'b')],[card(5,'p')]);
 s.trick={seat:1,combo:classify([card(16,'t','J')],2)};
 const a=coachAdvice(s,0);assert.equal(a.move,null);assert.equal(a.legalCount,0);
 assert.match(coachFeedback(a,{type:'pass'}).title,/合理/);
});
