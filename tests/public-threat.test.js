import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../engine.js';
const {createGame,createDeck,shuffle,seededRandom,coachAdvice,chooseMove,getLegalMoves,classify,canBeat}=engine;
const deck=createDeck();const card=(rank,suit='S',pack=0)=>deck.find(x=>x.rank===rank&&x.suit===(rank>14?'J':suit)&&x.pack===pack);
function fixture(own,hidden,level=2){
 const s=createGame({seed:'public-threat',level,difficulty:'hard'}), all=[...own,...hidden.flat()],ids=new Set(all.map(c=>c.id));
 assert.equal(ids.size,all.length);s.hands=[own,...hidden];s.turn=0;
 s.history=deck.filter(c=>!ids.has(c.id)).map((c,i)=>({type:'play',seat:(i+1)%4,cards:[c]}));return s;
}
const noBomb=()=>fixture([card(16),card(3)],[[card(4),card(6),card(8),card(10)],[card(7),card(11)],[card(15)]]);
test('coach can prove highest single two-play finish despite an opponent holding four known-unseen distinct ranks',()=>{
 const s=noBomb(),before=JSON.stringify(s),advice=coachAdvice(s);assert.equal(JSON.stringify(s),before);
 assert.equal(advice.certifiedExit,true);assert.equal(advice.move.cards[0].rank,16);assert.match(advice.reason,/♠3/);
});
test('a feasible unseen bomb, straight flush, or equal-sized higher single is not falsely certified',()=>{
 const cases=[fixture([card(16),card(3)],[[card(4,'H'),card(4,'D'),card(4,'S'),card(4,'C')],[card(7)],[card(15)]]),fixture([card(16),card(3)],[[card(4),card(5),card(6),card(7),card(8)],[card(9)],[card(15)]]),fixture([card(16),card(3)],[[card(16,'J',1),card(4),card(5),card(6)],[card(7)],[card(15)]])];
 // third case contains an equal big joker, which CANNOT beat our big joker, so it is a positive boundary.
 for(const s of cases.slice(0,2))assert.notEqual(coachAdvice(s).certifiedExit,true);
 assert.equal(coachAdvice(cases[2]).certifiedExit,true);
});
function brute(hidden,max,target,level){for(let m=1;m<(1<<hidden.length);m++){
 const subset=hidden.filter((_,i)=>m&(1<<i));if(subset.length>max)continue;
 if(canBeat(classify(subset,level,target),target))return true;
 }return false;}
test('exact public threat matches exhaustive physical-subset oracle for every tested combination',()=>{
 assert.equal(typeof engine.publicCanOvercall,'function');let queries=0;
 // Random hands with 4–10 unseen cards, exhaustive union subsets; no seat-specific ranks supplied.
 for(let k=0;k<70;k++){
  const d=shuffle(deck,seededRandom('public-threat-oracle/'+k)),own=d.splice(0,2+k%7),hidden=[d.splice(0,4+k%2),d.splice(0,1+k%3),d.splice(0,1+k%2)],level=2+k%13;
  const s=fixture(own,hidden,level),pool=hidden.flat(),max=Math.max(...hidden.map(h=>h.length));
  const unique=new Map(getLegalMoves(s).map(m=>[`${m.combo.type}:${m.combo.size}:${m.combo.key}`,m.combo]));
  for(const target of unique.values()){
   assert.equal(engine.publicCanOvercall(s,0,target),brute(pool,max,target,level),`${k} ${target.type}:${target.key}`);queries++;
  }
 }
 assert(queries>200);
});
test('public-only decision survives hidden-card proxies and declines inconsistent visible history rather than inventing certainty',()=>{
 const s=noBomb(),a=coachAdvice(s),blocked=structuredClone(s);
 blocked.hands=blocked.hands.map((h,i)=>i===0?h:new Proxy(h,{get(t,key){if(key==='length')return t.length;throw Error('peeked hidden hand '+String(key));}}));
 assert.deepEqual(coachAdvice(blocked),a);
 const corrupted=structuredClone(s);corrupted.history.pop();assert.equal(engine.publicCanOvercall(corrupted,0,a.move.combo),null);assert.notEqual(coachAdvice(corrupted).certifiedExit,true);
});
test('exact threat accounts for shared wildcards, level rank and four-joker bomb without using secret locations',()=>{
 const level=7,own=[card(10,'S'),card(10,'C'),card(10,'D'),card(10,'H'),card(3)],target=classify(own.slice(0,4),level);
 const hidden=[[card(12),card(12,'H'),card(7,'H'),card(7,'H',1)],[card(4)],[card(8)]];
 const unsafe=fixture(own,hidden,level);assert.equal(engine.publicCanOvercall(unsafe,0,target),true);
 const safe=fixture(own,[[card(12),card(12,'H'),card(7,'H'),card(4)],[card(5)],[card(8)]],level);assert.equal(engine.publicCanOvercall(safe,0,target),false);
 const jokers=fixture(own,[[card(15),card(15,'J',1),card(16),card(16,'J',1)],[card(4)],[card(8)]],level);
 assert.equal(engine.publicCanOvercall(jokers,0,target),true);
 const capacities=fixture(own,[[card(15),card(15,'J',1)],[card(16),card(16,'J',1)],[card(4),card(8)]],level);
 assert.equal(engine.publicCanOvercall(capacities,0,target),false);
});

test('oracle covers all ten concrete combination families, including suited runs and high jokers',()=>{
 const natural=(rank,n)=>['S','H','C','D'].slice(0,n).map(s=>card(rank,s));
 const sets=[
  ['single',[card(3)],[card(4)]],['pair',natural(3,2),natural(4,2)],['triple',natural(3,3),natural(4,3)],
  ['fullHouse',[...natural(3,3),...natural(4,2)],[...natural(8,3),card(15),card(15,'J',1)]],
  ['straight',[card(3),card(4,'H'),card(5,'C'),card(6,'D'),card(7)],[card(9),card(10,'H'),card(11,'C'),card(12,'D'),card(13)]],
  ['pairRun',[...natural(3,2),...natural(4,2),...natural(5,2)],[...natural(8,2),...natural(9,2),...natural(10,2)]],
  ['tripleRun',[...natural(3,3),...natural(4,3)],[...natural(8,3),...natural(9,3)]],
  ['bomb',natural(3,4),natural(4,4)],
  ['straightFlush',[3,4,5,6,7].map(r=>card(r)),[8,9,10,11,12].map(r=>card(r,'H'))],
  ['jokerBomb',[card(15),card(15,'J',1),card(16),card(16,'J',1)],natural(9,4)]
 ];
 for(const [type,own,response] of sets){
  const target=classify(own,2);assert.equal(target.type,type);
  const s=fixture(own,[response,[card(14,'D')],[card(13,'C',1)]]),pool=s.hands.slice(1).flat(),max=Math.max(...s.hands.slice(1).map(h=>h.length));
  const expected=brute(pool,max,target,2);assert.equal(expected,type!=='jokerBomb');assert.equal(engine.publicCanOvercall(s,0,target),expected,type);
  // Same public pool, but capacities split the combination: four jokers or a
  // possible bomb cannot be asserted merely because their ranks exist.
  const spread=[[],[],[]];pool.forEach((c,i)=>spread[i%3].push(c));const distributed=fixture(own,spread),m=Math.max(...spread.map(h=>h.length));
  assert.equal(engine.publicCanOvercall(distributed,0,target),brute(pool,m,target,2),type+' capacities');
 }
});

test('challenge AI uses expanded public proof when earlier conservative method abstained; casual AI stays unchanged',()=>{
 const s=noBomb();assert.equal(chooseMove(s).cards[0].rank,16);
 for(const difficulty of ['normal','easy']){s.difficulty=difficulty;assert.equal(chooseMove(s).cards[0].rank,3);}
 s.difficulty='hard';const expected=chooseMove(s);s.hands=s.hands.map((h,i)=>i===0?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden AI read');}}));assert.deepEqual(chooseMove(s),expected);
});
