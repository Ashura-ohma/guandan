import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createDeck,beginTribute,submitTribute,getTributeChoices,validTributeSnapshot,tributePending,rankStrength,isWild,getLegalMoves,coachAdvice,chooseMove,play,pass,nextRound} from '../engine.js';
const perms=a=>a.length?a.flatMap(x=>perms(a.filter(k=>k!==x)).map(rest=>[x,...rest])):[[]];
const allIds=s=>s.hands.flat().map(c=>c.id).sort();
function independentChoices(s,seat){const t=s.tribute;
 if(t.phase==='offer'){const cards=s.hands[seat].filter(c=>!(c.suit==='H'&&c.rank===s.level));const max=Math.max(...cards.map(c=>rankStrength(c.rank,s.level)));return cards.filter(c=>rankStrength(c.rank,s.level)===max);}
 const from=t.pairs.find(p=>p.to===seat).from,id=t.offers[from],cards=s.hands[seat].concat(s.hands[from].find(c=>c.id===id));
 const ordinary=cards.filter(c=>c.rank<=10&&c.rank!==s.level);if(ordinary.length)return ordinary;
 const min=Math.min(...cards.map(c=>rankStrength(c.rank,s.level)));return cards.filter(c=>rankStrength(c.rank,s.level)===min);
}
test('all 24 rank orders × 20 deals: correct quota, tie leader, resistance, exchanged owners and all 108 cards',()=>{
 const observed=new Set();let rounds=0;
 for(const order of perms([0,1,2,3]))for(let k=0;k<20;k++){
  const s=createGame({seed:'tribute/'+k,level:2+k%13}),original=structuredClone(s.hands),ids=allIds(s),head=order[0];
  beginTribute(s,{order});const t=s.tribute,dual=order[1]%2===head%2,donors=dual?order.slice(2):[order[3]];
  assert.equal(t.double,dual);const resisted=donors.flatMap(p=>original[p]).filter(c=>c.rank===16).length===2;
  assert.equal(t.phase==='resisted',resisted);observed.add((dual?'D':'S')+(resisted?'R':'P'));
  const offers={};while(tributePending(s)){
    const seat=s.turn,legal=getTributeChoices(s);assert.deepEqual(legal.map(c=>c.id).sort(),independentChoices(s,seat).map(c=>c.id).sort());
    const pick=legal[(s.level+seat)%legal.length];if(s.tribute.phase==='offer')offers[seat]=pick;
    assert.deepEqual(s.hands,original);assert.equal(getLegalMoves(s).length,0);assert.equal(chooseMove(s),null);assert.equal(coachAdvice(s),null);
    assert.equal(validTributeSnapshot(JSON.parse(JSON.stringify(s))),true);
    submitTribute(s,seat,pick.id);
  }
  assert.equal(validTributeSnapshot(s),true);assert.deepEqual(allIds(s),ids);assert.deepEqual(s.hands.map(h=>h.length),[27,27,27,27]);assert.equal(s.history.length,0);assert.equal(s.moveNumber,0);
  if(resisted){assert.equal(s.turn,head);assert.deepEqual(s.hands,original);continue;}
  const tie=dual&&offers[donors[0]].rank===offers[donors[1]].rank;
  if(tie)observed.add('tie');const leader=dual?tie?(head+1)%4:donors.reduce((a,b)=>rankStrength(offers[a].rank,s.level)>rankStrength(offers[b].rank,s.level)?a:b):donors[0];
  assert.equal(s.turn,leader);assert.deepEqual(s.tribute.pairs[0],{from:leader,to:head});
  for(const {from,to} of s.tribute.pairs){const gift=s.tribute.offers[from],back=s.tribute.returns[to];assert(s.hands[from].some(c=>c.id===back));if(gift!==back)assert(s.hands[to].some(c=>c.id===gift));}
  assert(getLegalMoves(s).length>0);rounds++;
 }
 assert.deepEqual([...observed].sort(),['DP','DR','SP','SR','tie'].sort());assert(rounds>100);
});
test('atomic illegal submissions, no free-play bypass, corrupt pending save rejected',()=>{
 const s=createGame({seed:'atomic'});beginTribute(s,{order:[0,1,2,3]});assert(tributePending(s));
 for(const fn of [()=>submitTribute(s,(s.turn+1)%4,getTributeChoices(s)[0].id),()=>submitTribute(s,s.turn,'not-a-card'),()=>play(s,s.turn,[s.hands[s.turn][0].id]),()=>pass(s,s.turn),()=>beginTribute(s,{order:[0,1,2,3]})]){
  const before=JSON.stringify(s);assert.throws(fn);assert.equal(JSON.stringify(s),before);
 }
 const bad=structuredClone(s);bad.tribute.offers['9']='other';assert.equal(validTributeSnapshot(bad),false);
 submitTribute(s,s.turn,getTributeChoices(s)[0].id);const bad2=structuredClone(s);bad2.tribute.pairs[0].from=bad2.tribute.head;assert.equal(validTributeSnapshot(bad2),false);
 const restored=JSON.parse(JSON.stringify(s));assert.equal(validTributeSnapshot(restored),true);submitTribute(restored,restored.turn,getTributeChoices(restored)[0].id);assert.equal(restored.tribute.phase,'done');
});
test('return uses current-level strength; no ≤10 card means precisely minimum single strength',()=>{
 const s=createGame({seed:0,level:5}),d=createDeck();const head=d.filter(c=>c.rank>=11&&c.rank<=14).slice(0,27);const rest=d.filter(c=>!head.includes(c));
 s.hands=[head,rest.slice(0,27),rest.slice(27,54),rest.slice(54)];
 // Ensure donor has at most one big joker.
 const bj=s.hands[3].filter(c=>c.rank===16);if(bj.length===2){const n=s.hands[3].indexOf(bj[0]);[s.hands[3][n],s.hands[1][0]]=[s.hands[1][0],s.hands[3][n]];}
 beginTribute(s,{order:[0,1,2,3]});submitTribute(s,s.turn,getTributeChoices(s)[0].id);const choices=getTributeChoices(s);assert(choices.length);assert(choices.every(c=>c.rank===11));
});
test('casual legacy flow unchanged, opening deal and new match exempt, opt-in eligible replay starts exchange',()=>{
 const s=createGame({seed:0});assert(validTributeSnapshot(s));assert(!s.tribute);const order=[0,2,1,3];s.result={order,nextLevel:5,teamLevels:[5,2],matchWon:false};
 assert(!nextRound(s,{seed:1}).tribute);const next=nextRound(s,{seed:1,tribute:true});assert(next.tribute);assert.equal(next.level,5);s.result.matchWon=true;assert(!nextRound(s,{seed:1,tribute:true}).tribute);
 const fresh=createGame({seed:0});assert.equal(beginTribute(fresh,null),fresh);assert(!fresh.tribute);assert.throws(()=>beginTribute(fresh,{order:[0,1,1,3]}));
});
