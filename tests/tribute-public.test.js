import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
const deck=e.createDeck(),c=(r,s='S',p=0)=>deck.find(x=>x.rank===r&&x.suit===(r>14?'J':s)&&x.pack===p);
function snapshot(){const s=e.createGame({seed:'public-exchange',level:2,difficulty:'hard'});s.hands=[[c(16),c(3)],[c(9,'S')],[c(9,'H'),c(9,'D'),c(9,'C'),c(6)],[c(15)]];const held=new Set(s.hands.flat().map(x=>x.id));s.history=deck.filter(x=>!held.has(x.id)).map(x=>({type:'play',seat:2,cards:[x]}));s.tribute={phase:'done',profile:'club-v1',head:0,double:false,payers:[1],pairs:[{from:1,to:0}],offers:{1:c(16).id},returns:{0:c(9,'S').id},leader:1};return s;}
test('public return to a one-card seat breaks an otherwise conceivable four-card bomb',()=>{
 const s=snapshot(),target=e.classify([c(16)],2),blind=structuredClone(s);delete blind.tribute;
 assert.equal(e.publicCanOvercall(blind,0,target),true);assert.equal(e.publicCanOvercall(s,0,target),false);
 const a=e.coachAdvice(s);assert.equal(a.certifiedExit,true);assert.equal(a.move.cards[0].rank,16);
});
test('public transfer locks only currently unplayed cards; own cards and spent cards excluded',()=>{
 const s=snapshot();assert.deepEqual(e.publicKnownTribute(s,0),[{seat:1,card:c(9,'S')}]);
 s.hands[1]=[];s.history.push({type:'play',seat:1,cards:[c(9,'S')]});assert.deepEqual(e.publicKnownTribute(s,0),[]);
 s.tribute.phase='return';assert.deepEqual(e.publicKnownTribute(s,0),[]);
});
test('ownership inference does not peek into any hidden hand; public contradictions decline proof',()=>{
 const s=snapshot(),a=e.coachAdvice(s),expected=e.publicKnownTribute(s,0);s.hands=s.hands.map((h,i)=>i===0?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden card read');}}));
 assert.deepEqual(e.publicKnownTribute(s,0),expected);assert.deepEqual(e.coachAdvice(s),a);
 s.tribute.returns[0]='not-a-real-card';assert.equal(e.publicKnownTribute(s,0),null);assert.equal(e.publicCanOvercall(s,0,e.classify([c(16)])),null);
});
test('actual post-tribute public constraints can never rule out an actual hidden legal play',()=>{
 let evaluated=0,played=0;
 for(let seed=0;seed<45;seed++){
  const s=e.createGame({seed:'public-full/'+seed,level:2+seed%13,difficulty:'hard'});e.beginTribute(s,{order:seed%2?[0,1,2,3]:[0,2,1,3]});while(e.tributePending(s))e.submitTribute(s,s.turn,e.getTributeChoices(s)[0].id);
  while(!s.result){const seat=s.turn;if(s.tribute.phase==='done'&&s.hands[seat].length<=10){const known=e.publicKnownTribute(s,seat);assert.notEqual(known,null);if(known.length)evaluated++;for(const item of known)assert(s.hands[item.seat].some(x=>x.id===item.card.id));
   const a=e.coachAdvice(s,seat);if(a?.certifiedExit){played++;for(let i=0;i<4;i++)if(i!==seat&&s.hands[i].length)assert.equal(e.getLegalMoves({hands:[s.hands[i]],turn:0,level:s.level,trick:{combo:a.move.combo},result:null}).length,0);}
  }const m=e.chooseMove(s);m?e.play(s,seat,m.ids,m.combo):e.pass(s,seat);}
 }assert(evaluated>10);assert(played>0);
});
