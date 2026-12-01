import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createDeck,shuffle,seededRandom,coachAdvice,chooseMove,coachFeedback,classify,canBeat,play,pass} from '../engine.js';
function stateFrom(own,others,level=2,seed='cert'){
 const s=createGame({seed,level,difficulty:'hard'});s.hands=[own,...others];s.turn=0;
 const ids=new Set(s.hands.flat().map(c=>c.id));const spent=createDeck().filter(c=>!ids.has(c.id));
 s.history=spent.map((c,i)=>({type:'play',seat:(i+1)%4,cards:[c]}));return s;
}
const deck=createDeck(),find=(rank,suit,pack=0)=>deck.find(c=>c.rank===rank&&c.pack===pack&&(!suit||c.suit===suit));
const base=()=>stateFrom([find(16),find(3,'S')],[[find(5,'C'),find(7,'C')],[find(14,'D')],[find(15)]]);
test('coach shows a certified two-play finish and the line replays legally to zero cards',()=>{
 const s=base(),before=JSON.stringify(s),a=coachAdvice(s);assert.equal(JSON.stringify(s),before);
 assert.equal(a.certifiedExit,true);assert.equal(a.move.cards[0].rank,16);assert.equal(a.lesson,'两手收尾');assert.match(a.reason,/♠3/);
 // The bot still plays the old heuristic (not silently replaced by the coaching feature).
 s.difficulty='normal';assert.equal(chooseMove(s).cards[0].rank,3);
 play(s,0,a.move.ids,a.move.combo);for(let i=0;i<3;i++){assert.equal(chooseMove(s),null);pass(s,s.turn);}
 assert.equal(s.turn,0);const tail=coachAdvice(s);assert.match(tail.reason,/出完/);play(s,0,tail.move.ids);assert.equal(s.hands[0].length,0);
});
test('does not certify big-joker control when any other seat, including partner, could hold a bomb',()=>{
 for(const seat of [1,2,3]){const s=base();s.hands[seat]=['S','H','C','D'].map(suit=>find(11,suit));
 assert.notEqual(coachAdvice(s).certifiedExit,true);}
 const s=base();s.trick={seat:2,combo:classify([find(8,'D')]),cards:[find(8,'D')]};assert.equal(coachAdvice(s).move,null);
});
test('hidden ranks and seat assignment may not influence the public proof',()=>{
 const s=base(),b=structuredClone(s);const away=b.hands.slice(1).flat().reverse();let n=0;
 b.hands=b.hands.map((h,i)=>i===0?h:away.slice(n,n+=h.length));assert.deepEqual(coachAdvice(s),coachAdvice(b));
});
test('proof-specific feedback is not reused for different physical cards',()=>{
 const s=base(),a=coachAdvice(s),wrong={type:'play',combo:a.move.combo,cards:a.move.cards.map(c=>({...c,id:'different'}))};
 assert.notEqual(coachFeedback(a,wrong).title,'合理选择');
});
test('oracle: no legal stronger play in ANY allowed repartition of unseen cards for every generated certificate',()=>{
 let proofs=0;
 for(let k=0;k<110;k++){
  const random=seededRandom('closed-exit/'+k),d=shuffle(createDeck(),random),own=d.splice(0,2+k%5),others=[1,2,3].map(i=>d.splice(0,1+(i+k)%3)), level=2+k%13;
  const s=stateFrom(own,others,level),a=coachAdvice(s);if(!a.certifiedExit)continue;proofs++;
  const hidden=others.flat(),max=Math.max(...others.map(h=>h.length));
  for(let m=1;m<(1<<hidden.length);m++){
   const subset=hidden.filter((_,i)=>m&(1<<i));if(subset.length>max)continue;
   assert.equal(canBeat(classify(subset,level,a.move.combo),a.move.combo),false,'counterexample at seed '+k);
  }
  const rest=own.filter(c=>!a.move.ids.includes(c.id));assert.ok(classify(rest,level));
 }
 assert(proofs>=5,'the oracle must exercise real certificates, saw '+proofs);
});

test('challenge AI takes a public certified two-play exit but casual AI remains the previous heuristic',()=>{
 const s=base();s.difficulty='hard';assert.equal(chooseMove(s).cards[0].rank,16);
 s.difficulty='normal';assert.equal(chooseMove(s).cards[0].rank,3);
 s.difficulty='easy';assert.equal(chooseMove(s).cards[0].rank,3);
});
