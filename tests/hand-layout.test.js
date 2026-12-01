import test from 'node:test';
import assert from 'node:assert/strict';
import {computeHandLayout,arrangeHand,assessSelection} from '../hand-layout.js';
import {createDeck,classify} from '../engine.js';
test('hand layout bounds rows and exposes readable corners without dropping cards',()=>{
 for(const [width,height] of [[304,568],[374,844],[548,320],[824,390],[1260,900]])for(const large of [false,true])for(let count=0;count<=27;count++){
  const l=computeHandLayout(count,width,height,large);assert.ok(l.rows<=(width>height?1:2));assert.ok(l.perRow*l.rows>=count);assert.ok(l.step>=(large?27:23));assert.ok(Number.isFinite(l.rowWidth));
  if(!l.scrollable)assert.ok(l.rowWidth<=l.available+.5);
 }
});
test('small screens retain horizontal scroll, larger screens fit all rows',()=>{
 assert.equal(computeHandLayout(27,304,568,false).rows,2);assert.equal(computeHandLayout(27,304,568,false).scrollable,true);
 assert.equal(computeHandLayout(27,548,320,false).rows,1);assert.equal(computeHandLayout(27,548,320,false).scrollable,true);
 assert.equal(computeHandLayout(27,824,390,false).scrollable,false);
});
test('rank and suit arrangements never mutate or lose the original cards',()=>{
 const hand=createDeck().slice(0,27),ids=hand.map(c=>c.id);for(const mode of ['rank','group','suit'])assert.deepEqual(arrangeHand(hand,2,mode).map(c=>c.id).sort(),[...ids].sort());assert.deepEqual(hand.map(c=>c.id),ids);
});
test('selection feedback separates incomplete and too-small hands',()=>{
 const c=(rank,id)=>({rank,suit:'S',id});assert.equal(assessSelection([],2).reason,'empty');assert.equal(assessSelection([c(3,'a'),c(5,'b')],2).reason,'invalid');
 const target=classify([c(6,'x')],2);assert.equal(assessSelection([c(3,'a')],2,target).reason,'too-small');assert.equal(assessSelection([c(7,'a')],2,target).valid,true);
});
test('two heart level cards expose every legal non-joker declaration; no stale/invented declaration',()=>{
 const wilds=[{rank:2,suit:'H',id:'0-H-2'},{rank:2,suit:'H',id:'1-H-2'}];
 const lead=assessSelection(wilds,2);assert.equal(lead.choices.length,13);assert.equal(lead.combo.rank,2);
 const target=classify([{rank:8,suit:'S',id:'x'},{rank:8,suit:'C',id:'y'}],2);
 const follow=assessSelection(wilds,2,target);assert.deepEqual(follow.choices.map(c=>c.rank).sort((a,b)=>a-b),[2,9,10,11,12,13,14]);
 const chosen=lead.choices.find(c=>c.rank===7);assert.equal(assessSelection(wilds,2,null,chosen).combo.rank,7);
 const stale=assessSelection(wilds,2,target,chosen);assert.notEqual(stale.combo.rank,7);assert.equal(stale.combo.rank,9);
 const invented={...chosen,key:100,rank:16};assert.equal(assessSelection(wilds,2,null,invented).combo.rank,2);
});
test('feedback differentiates an incompatible shape from same-shape size and a power target',()=>{
 const c=(r,id)=>({rank:r,suit:'S',id});
 const pair=[c(9,'a'),c(9,'b')],single=classify([c(5,'t')],2);
 assert.equal(assessSelection(pair,2,single).reason,'wrong-pattern');
 assert.equal(assessSelection([c(3,'x')],2,single).reason,'too-small');
 const bomb=classify([c(6,'b1'),c(6,'b2'),c(6,'b3'),c(6,'b4')],2);
 assert.equal(assessSelection(pair,2,bomb).reason,'need-power');
});
test('single-enumeration default precisely agrees with engine classify on real seeded legal and illegal selections',async()=>{
 const {createGame,getLegalMoves}=await import('../engine.js');
 let comparisons=0;
 for(let seed=1;seed<=24;seed++){
  const level=2+seed%13,s=createGame({seed,level}),own=s.hands[0],moves=getLegalMoves(s,0);
  const targets=moves.slice(0,12).map(m=>m.combo);
  for(let i=0;i<Math.min(70,moves.length);i+=3){
   const chosen=moves[i].cards;
   for(const target of [null,...targets]){
    const expected=classify(chosen,level,target),actual=assessSelection(chosen,level,target);
    assert.equal(actual.valid,!!expected);if(expected)assert.deepEqual(actual.combo,expected);comparisons++;
   }
  }
  for(let i=0;i<10;i++){
   const chosen=own.slice(i,i+5);const target=targets[i%targets.length];
   const expected=classify(chosen,level,target),actual=assessSelection(chosen,level,target);
   assert.equal(actual.valid,!!expected);if(expected)assert.deepEqual(actual.combo,expected);comparisons++;
  }
 }
 assert.ok(comparisons>=3000);
});
