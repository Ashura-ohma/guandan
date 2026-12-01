import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
const deck=e.createDeck(),c=(r,s='S',p=0)=>deck.find(x=>x.rank===r&&x.suit===(r>14?'J':s)&&x.pack===p);
function fixture(own,others,payers){const s=e.createGame({seed:'resistance-public',level:2,difficulty:'hard'});s.hands=[own,...others];const ids=new Set(s.hands.flat().map(x=>x.id));s.history=deck.filter(x=>!ids.has(x.id)).map(x=>({type:'play',seat:x.rank===16?payers[0]:2,cards:[x]}));s.tribute={profile:'club-v1',phase:'resisted',double:payers.length===2,head:0,payers,leader:0,pairs:[],offers:{},returns:{}};return s;}
test('single resistance publicly fixes both big jokers to the payer and removes spurious off-seat finish threat',()=>{
 const s=fixture([c(15),c(3)],[[c(4)],[c(6),c(8),c(10)],[c(16),c(16,'J',1)]],[3]),target=e.classify([c(15)]),blind=structuredClone(s);delete blind.tribute;
 assert.deepEqual(e.publicFinishThreats(blind,0,target),[1]);assert.deepEqual(e.publicFinishThreats(s,0,target),[]);assert.deepEqual(e.publicKnownTribute(s,0),[{seat:3,card:c(16)},{seat:3,card:c(16,'J',1)}]);
 s.hands[3].pop();s.history.push({type:'play',seat:3,cards:[c(16,'J',1)]});assert.equal(e.publicKnownTribute(s,0).length,1);
});
test('double resistance restricts unplaced big jokers to the payers collectively, not an invented exact seat',()=>{
 const own=['S','H','C','D'].map(s=>c(13,s)),s=fixture(own,[[c(16),c(15)],[c(4),c(6),c(8),c(10)],[c(16,'J',1),c(15,'J',1)]],[1,3]),target=e.classify(own),blind=structuredClone(s);delete blind.tribute;
 assert(e.publicCanOvercall(blind,0,target));assert.equal(e.publicCanOvercall(s,0,target),false);assert.deepEqual(e.publicKnownTribute(s,0),[]);
 const p=structuredClone(s);p.hands[1]=[];p.history.push({type:'play',seat:1,cards:[c(16),c(15)]});assert.deepEqual(e.publicKnownTribute(p,0),[{seat:3,card:c(16,'J',1)}]);
});
test('real resisted trajectories preserve all public deductions and no false negative actual legal finish',()=>{
 let seen=0;for(let k=0;k<500&&seen<50;k++){const s=e.createGame({seed:'resist-real/'+k,level:2+k%13,difficulty:'hard'});e.beginTribute(s,{order:k%2?[0,1,2,3]:[0,2,1,3]});if(s.tribute.phase!=='resisted')continue;seen++;
 while(!s.result){const actor=s.turn,known=e.publicKnownTribute(s,actor);assert.notEqual(known,null);for(const item of known)assert(s.hands[item.seat].some(c=>c.id===item.card.id));
 if(s.trick&&s.hands[actor].length<=10){const possible=e.publicFinishThreats(s,actor,s.trick.combo);assert.notEqual(possible,null);for(let k=0;k<4;k++)if(k%2!==actor%2&&s.hands[k].length&&e.canBeat(e.classify(s.hands[k],s.level,s.trick.combo),s.trick.combo))assert(possible.includes(k));}
 const m=e.chooseMove(s);m?e.play(s,actor,m.ids,m.combo):e.pass(s,actor);}
 }assert.equal(seen,50);
});

test('resistance inference does not inspect hidden arrays and declines contradicted public joker plays',()=>{const s=fixture([c(15),c(3)],[[c(4)],[c(6),c(8),c(10)],[c(16),c(16,'J',1)]],[3]),target=e.classify([c(15)]),known=e.publicKnownTribute(s,0);s.hands=s.hands.map((h,i)=>i===0?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('secret resistance read');}}));assert.deepEqual(e.publicKnownTribute(s,0),known);assert.deepEqual(e.publicFinishThreats(s,0,target),[]);s.history.push({type:'play',seat:1,cards:[c(16)]});assert.equal(e.publicKnownTribute(s,0),null);assert.equal(e.publicFinishThreats(s,0,target),null);});
