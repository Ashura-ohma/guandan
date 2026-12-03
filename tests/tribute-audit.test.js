import test from 'node:test';import assert from 'node:assert/strict';
import {createGame,beginTribute,tributePending,getTributeChoices,submitTribute,validTributeSnapshot,chooseMove,play,pass} from '../engine.js';
function fresh(kind){for(let n=0;n<200;n++){const s=createGame({seed:'audit/'+n,level:5,difficulty:'hard'});beginTribute(s,{order:kind==='single'?[0,1,2,3]:[0,2,1,3]});if(s.tribute.phase!=='resisted'){if(kind==='resisted')continue;while(tributePending(s))submitTribute(s,s.turn,getTributeChoices(s)[0].id);return s;}if(kind==='resisted')return s;}throw Error('fixture missing')};
test('completed tribute snapshot refuses nonexistent or misowned public gift/return identities',()=>{
 const s=fresh('double'),p=s.tribute.pairs[0];assert(validTributeSnapshot(s));
 for(const mutate of [x=>x.tribute.offers[p.from]='missing-physical-id',x=>x.tribute.returns[p.to]=x.hands[p.to][0].id,x=>x.tribute.offers[9]='extra-record',x=>x.tribute.returns[p.to]=x.tribute.returns[x.tribute.pairs[1].to]]){
  const bad=structuredClone(s);mutate(bad);assert.equal(validTributeSnapshot(bad),false);
 }
});
test('resistance must be justified by originally held big jokers, not a flag alone',()=>{
 const s=fresh('single'),t=s.tribute;t.phase='resisted';t.offers={};t.returns={};t.pairs=[];t.leader=t.head;
 assert.equal(validTributeSnapshot(s),false);
 const real=fresh('resisted');assert(validTributeSnapshot(real));
});
test('every intermediate post-tribute and finished hand can be reconstructed nonmutatively from actual public play',()=>{
 for(const kind of ['single','double','resisted']){
  const s=fresh(kind);while(!s.result){const before=JSON.stringify(s);assert(validTributeSnapshot(JSON.parse(before)));assert.equal(JSON.stringify(s),before);
   const m=chooseMove(s);m?play(s,s.turn,m.ids,m.combo):pass(s,s.turn);
  }assert(validTributeSnapshot(JSON.parse(JSON.stringify(s))));
  const bad=structuredClone(s);bad.history.find(a=>a.type==='play').cards[0].suit='invalid';assert.equal(validTributeSnapshot(bad),false);
 }
});
