import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
const deck=e.createDeck(),c=(r,s='S',p=0)=>deck.find(x=>x.rank===r&&x.suit===(r>14?'J':s)&&x.pack===p);
function state(own,others,lead){const s=e.createGame({seed:1,level:2,difficulty:'hard'});s.hands=[own,...others];const ids=new Set(s.hands.flat().map(x=>x.id));s.history=deck.filter(x=>!ids.has(x.id)).map(x=>({type:'play',seat:2,cards:[x]}));s.trick={seat:2,cards:[lead],combo:e.classify([lead])};return s;}
const risk=()=>state([c(16),c(3)],[[c(13)],[c(4),c(6),c(8)],[c(5),c(7),c(9)]],c(10));
test('partner leading single: teach a genuine public whole-hand risk without claiming who holds the K',()=>{
 const s=state([c(14),c(3)],[[c(16)],[c(4),c(6),c(8)],[c(5),c(7),c(9)]],c(10));assert.deepEqual(e.publicFinishThreats(s,0,s.trick.combo),[1]);const a=e.coachAdvice(s);assert.equal(a.move,null);assert.equal(a.lesson,'搭档尾牌风险');assert.match(a.reason,/可能.*一次出完/);assert.match(a.reason,/不代表/);
});
test('partner high control and whole-hand size mismatch correctly rule out ordinary finish; four-card possible bomb counts',()=>{
 const s=state([c(15),c(3)],[[c(13)],[c(4),c(6)],[c(5),c(7),c(9)]],c(16));assert.deepEqual(e.publicFinishThreats(s,0,s.trick.combo),[]);
 const bomb=state([c(15),c(3)],[[c(13)],[c(4),c(6)],[c(9),c(9,'H'),c(9,'D'),c(9,'C')]],c(16));assert.deepEqual(e.publicFinishThreats(bomb,0,bomb.trick.combo),[3]);
});
test('opponent finish oracle checks exact size, not a partial overcall, and remains public-only',()=>{
 for(let n=0;n<55;n++){
  const d=e.shuffle(deck,e.seededRandom('finish-threat/'+n)),own=d.splice(0,2+n%4),others=[d.splice(0,1+n%4),d.splice(0,1+n%2),d.splice(0,2+n%4)],lead=d.shift(),s=state(own,others,lead),hidden=others.flat(),expected=[];
  for(const seat of[1,3])for(let mask=1;mask<(1<<hidden.length);mask++){const sub=hidden.filter((_,i)=>mask&(1<<i));if(sub.length===others[seat-1].length&&e.canBeat(e.classify(sub,2,s.trick.combo),s.trick.combo)){expected.push(seat);break;}}
  assert.deepEqual(e.publicFinishThreats(s,0,s.trick.combo),expected,`seed ${n}`);
  s.hands=s.hands.map((h,i)=>i===0?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden read');}}));assert.deepEqual(e.publicFinishThreats(s,0,s.trick.combo),expected);
 }
});

test('last responder can safely yield control even if a previously passing opponent could have held a high card',()=>{
 const s=risk();s.passes=2;assert.deepEqual(e.publicFinishThreats(s,0,s.trick.combo),[1]);assert.equal(e.coachAdvice(s).lesson,'搭档配合');
});

test('when yielding would expose a possible opponent finish, a public proof offers a safe two-play interception',()=>{
 const s=risk();s.passes=1;const a=e.coachAdvice(s);assert.equal(a.lesson,'安全抢牌收尾');assert.equal(a.certifiedExit,true);assert.equal(a.move.cards[0].rank,16);assert.match(a.reason,/仍有可能/);assert.match(a.reason,/无人能压/);
 e.play(s,0,a.move.ids,a.move.combo);for(let i=0;i<3;i++){assert.equal(e.getLegalMoves(s).length,0);e.pass(s,s.turn);}assert.equal(s.turn,0);const end=e.getLegalMoves(s).find(m=>m.cards.length===s.hands[0].length);assert(end);e.play(s,0,end.ids,end.combo);assert.equal(s.hands[0].length,0);
});
