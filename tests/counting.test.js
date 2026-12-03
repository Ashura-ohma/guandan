import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createDeck,countUnseen,publicCardCount,chooseMove,play,pass,canBeat,suggestHandPlan,classify} from '../engine.js';

test('counting only subtracts own hand and public played cards, including wildcard',()=>{
 const deck=createDeck(),wild=deck.find(c=>c.rank===2&&c.suit==='H');
 const myHand=[wild,deck.find(c=>c.rank===16)];
 const played=[deck.find(c=>c.rank===3),myHand[0]];
 const x=countUnseen(myHand,played,2);
 assert.equal(x.total,105);assert.equal(x.remaining[2],7);assert.equal(x.remaining[3],7);assert.equal(x.remaining[16],1);assert.equal(x.wildRemaining,1);
});
test('counting and hard move invariant under redistribution of hidden hands',()=>{
 const a=createGame({seed:42,difficulty:'hard'}),b=structuredClone(a);
 [b.hands[1],b.hands[3]]=[b.hands[3],b.hands[1]];
 assert.deepEqual(publicCardCount(a,0),publicCardCount(b,0));
 assert.deepEqual(chooseMove(a),chooseMove(b));
});
test('legal play across 40 seeded games; unseen count equals other hands',()=>{
 for(let seed=0;seed<40;seed++){
  const s=createGame({seed,level:2+seed%13,difficulty:'hard'});
  let n=0;
  while(!s.result){
   assert.ok(++n<1000);
   const seat=s.turn; const before=publicCardCount(s,seat);
   assert.equal(before.total,s.hands.reduce((sum,h,i)=>sum+(i===seat?0:h.length),0));
   const m=chooseMove(s,seat);
   if(m){assert.ok(canBeat(m.combo,s.trick?.combo));play(s,seat,m.ids,m.combo)}else pass(s,seat);
  }
 }
});

test('greedy hand plan is a disjoint legal partition of only the own hand',()=>{
 for(let seed=0;seed<30;seed++){
  const s=createGame({seed,level:2+seed%13});const h=s.hands[0];const before=JSON.stringify(h);
  const p=suggestHandPlan(h,s.level);assert.equal(p.remaining.length,0);
  assert.deepEqual(p.groups.flatMap(g=>g.ids).sort(),h.map(c=>c.id).sort());
  for(const g of p.groups)assert.ok(classify(g.cards,s.level));
  assert.equal(JSON.stringify(h),before);assert.equal(p.estimatedPlays,p.groups.length);
 }
});
