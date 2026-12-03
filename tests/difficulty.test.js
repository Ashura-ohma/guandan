import test from 'node:test';import assert from 'node:assert/strict';import {createDeck,createGame,chooseMove,classify,getLegalMoves,play,pass,easyResponseCadence} from '../engine.js';
function easyFixture(){const s=createGame({seed:'easy-fixture/0',level:2,difficulty:'easy'}),map=new Map(createDeck().map(c=>[c.id,c]));
 s.hands[2]=['1-J-16','1-J-15','0-C-2','0-D-2','1-H-14','0-C-14','0-D-14','0-S-13','0-H-13','0-H-12','1-H-12','0-D-12','1-D-12','0-C-10','1-S-8','1-H-8','0-H-7','0-D-7','1-H-6','0-D-6','0-S-5','1-D-5','0-S-4','1-S-4','0-H-3','0-D-3'].map(id=>map.get(id));
 for(const [i,size]of[[0,8],[1,25],[3,20]])s.hands[i]=s.hands[i].slice(0,size);s.turn=2;s.moveNumber=18;const target=map.get('1-C-14');s.trick={seat:1,cards:[target],combo:classify([target],2)};return s;
}
test('easy alternating economical response chooses lowest legal ordinary strength while preserving other decisions',()=>{
 const s=easyFixture(),before=JSON.stringify(s),m=chooseMove(s);assert.equal(m.combo.key,15);assert.equal(JSON.stringify(s),before);assert.equal(chooseMove(JSON.parse(before)).combo.key,15);
 s.moveNumber=19;s.history.push({type:'pass',seat:2,cards:[]});assert.equal(chooseMove(s).combo.key,16);
 s.moveNumber=18;s.difficulty='normal';assert.equal(chooseMove(s).combo.key,16);
});
test('easy response does not bypass partner control, whole-hand finish, hidden-hand fairness, or bomb legality',()=>{
 const s=easyFixture(),m=chooseMove(s);s.hands=s.hands.map((h,i)=>i===2?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden read');}}));assert.deepEqual(chooseMove(s),m);
 s.trick.seat=0;assert.equal(chooseMove(s),null);s.hands[2]=[s.hands[2][0]];assert.equal(chooseMove(s).cards.length,1);
});

test('easy response cadence is invariant to actor seat rotation and other seats’ public actions',()=>{
 const s=easyFixture();s.moveNumber=19;s.history=[{type:'pass',seat:1,cards:[]}];assert.equal(chooseMove(s).combo.key,15);
 for(let shift=1;shift<4;shift++){const rotated=structuredClone(s);rotated.hands=Array.from({length:4},(_,i)=>s.hands[(i+4-shift)%4]);rotated.turn=(s.turn+shift)%4;rotated.trick.seat=(s.trick.seat+shift)%4;rotated.history=rotated.history.map(a=>({...a,seat:(a.seat+shift)%4}));assert.deepEqual(chooseMove(rotated).ids,chooseMove(s).ids);}
 s.history.push({type:'pass',seat:2,cards:[]});s.moveNumber=20;assert.equal(chooseMove(s).combo.key,16);
});


test('easy ordinary-follow exposure is balanced conditional on dealer parity in seeded natural games',()=>{
 const buckets=[0,1].map(()=>({eligible:[0,0,0,0],simple:[0,0,0,0]}));for(let n=0;n<80;n++){
  const dealer=n%4,b=buckets[dealer%2],s=createGame({seed:'seat-balance-test/'+n,level:2+n%13,dealer,difficulty:'easy'});
  let steps=0;while(!s.result){assert(++steps<400);const seat=s.turn;
   if(s.trick&&s.trick.seat!==(seat+2)%4){const legal=getLegalMoves(s);if(legal.some(m=>!m.combo.bomb)&&!legal.some(m=>m.cards.length===s.hands[seat].length)){
    b.eligible[seat]++;if(easyResponseCadence(s,seat))b.simple[seat]++;
   }}const m=chooseMove(s);m?play(s,seat,m.ids,m.combo):pass(s,seat);
  }
 }for(const b of buckets){const ratios=b.simple.map((v,i)=>v/b.eligible[i]);assert(ratios.every(x=>x>=.35&&x<=.65));assert(Math.max(...ratios)-Math.min(...ratios)<.22);}
});
