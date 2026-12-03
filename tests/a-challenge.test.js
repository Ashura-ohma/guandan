import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,play,nextRound,chooseMove,pass,validAChallengeSnapshot} from '../engine.js';
const tinyCard=seat=>({id:`tiny-${seat}`,rank:3+seat,suit:'S'});
function finish(order,options={}){
 const s=createGame({seed:'fixture',...options});
 // Force the final legal action after the earlier finishers; preserve true order.
 const last=order[1]%2===order[0]%2?1:2;
 s.finished=order.slice(0,last);s.hands=s.hands.map((h,i)=>s.finished.includes(i)?[]:[tinyCard(i)]);
 s.turn=order[last];play(s,s.turn,[tinyCard(s.turn).id]);assert(s.result);return s;
}
test('legacy casual A failures never demote or change the stored state shape',()=>{
 const s=finish([0,1,3,2],{level:14,teamLevels:[14,8]});
 assert(!('aFailures' in s));assert(!('aFailures' in s.result));assert.equal(s.result.nextLevel,14);
 assert(!('aFailures' in nextRound(s,{seed:'next'})));
});
test('each eligible failed A increments; the third unsuccessful attempt returns exactly the failing team to level 2',()=>{
 let s=finish([0,1,3,2],{level:14,teamLevels:[14,8],aFailures:[0,0]});
 assert.deepEqual(s.result.aFailures,[1,0]);assert.deepEqual(s.result.demotedTeams,[]);assert.equal(s.result.nextLevel,14);
 let next=nextRound(s,{seed:'next'});assert.equal(next.level,14);assert.deepEqual(next.aFailures,[1,0]);
 s=finish([1,0,3,2],{level:14,teamLevels:[14,8],aFailures:[1,0]});
 assert.deepEqual(s.result.aFailures,[2,0]);assert.deepEqual(s.result.teamLevels,[14,10]);assert.equal(s.result.nextLevel,10);
 s=finish([0,1,3,2],{level:14,teamLevels:[14,10],aFailures:[2,0]});
 assert.deepEqual(s.result.aFailures,[0,0]);assert.deepEqual(s.result.demotedTeams,[0]);assert.deepEqual(s.result.teamLevels,[2,10]);assert.equal(s.result.nextLevel,2);
 next=nextRound(s,{seed:'next',tribute:true});assert.equal(next.level,2);assert.deepEqual(next.aFailures,[0,0]);assert.equal(next.tribute.profile,'club-v1');
});
test('an A-ranked team is not penalized when a lower-level hand is being played or just reached A',()=>{
 const s=finish([1,0,3,2],{level:10,teamLevels:[14,13],aFailures:[2,0]});
 assert.deepEqual(s.result.teamLevels,[14,14]);assert.deepEqual(s.result.aFailures,[2,0]);assert.deepEqual(s.result.demotedTeams,[]);assert.equal(s.result.matchWon,false);
});
test('shared A: every team already at A is eligible; matches that actually clear A take precedence over demotion',()=>{
 const failure=finish([1,0,2,3],{level:14,teamLevels:[14,14],aFailures:[2,2]});
 assert.deepEqual(failure.result.demotedTeams,[0,1]);assert.deepEqual(failure.result.teamLevels,[2,2]);assert.equal(failure.result.matchWon,false);
 for(const order of [[0,2,1,3],[0,1,2,3],[1,3,2,0]]){
  const win=finish(order,{level:14,teamLevels:[14,14],aFailures:[2,2]});assert(win.result.matchWon);assert.deepEqual(win.result.demotedTeams,[]);
  const next=nextRound(win,{seed:'reset',tribute:true});assert.deepEqual(next.teamLevels,[2,2]);assert.deepEqual(next.aFailures,[0,0]);assert(!next.tribute);
 }
});
test('penalty counters are validated, serialized, and cannot be assigned to sub-A teams',()=>{
 for(const aFailures of [[3,0],[-1,0],[1.2,0],['2',0],[0],[1,1],null])assert.throws(()=>createGame({level:14,teamLevels:[14,2],aFailures}));
 const s=createGame({level:14,teamLevels:[14,2],aFailures:[2,0],seed:3});assert.deepEqual(JSON.parse(JSON.stringify(s)).aFailures,[2,0]);
 assert(!('aFailures'in nextRound(finish([0,1,3,2],{level:14,teamLevels:[14,2],aFailures:[0,0]}),{seed:2,aFailures:undefined})));
});

test('completed optional A snapshot validates derived counters and rejects mismatched demotions',()=>{
 const s=finish([0,1,3,2],{level:14,teamLevels:[14,8],aFailures:[2,0]});
 assert(validAChallengeSnapshot(JSON.parse(JSON.stringify(s))));
 for(const mutate of [a=>a.result.aFailures[0]=2,a=>a.result.demotedTeams=[],a=>a.result.teamLevels[0]=14,a=>a.result.nextLevel=14,a=>delete a.aFailures]){
  const copy=structuredClone(s);mutate(copy);assert.equal(validAChallengeSnapshot(copy),false);
 }
});
test('100 full AI deals with an A challenge maintain exact optional progression and all cards',()=>{
 let resets=0,wins=0;for(let k=0;k<100;k++){
  const shared=k%2===0,levels=[14,shared?14:9],s=createGame({level:14,teamLevels:levels,aFailures:[2,shared?2:0],seed:'a-challenge/'+k,dealer:k%4,difficulty:'hard'});
  let steps=0;while(!s.result){assert(++steps<400);const m=chooseMove(s);m?play(s,s.turn,m.ids,m.combo):pass(s,s.turn);assert(validAChallengeSnapshot(s));}
  const r=s.result;assert.equal(s.hands.flat().length+s.history.flatMap(x=>x.cards).length,108);
  const clear=levels[r.winnerTeam]===14&&r.upgrade>=2;assert.equal(r.matchWon,clear);
  if(clear){wins++;assert.deepEqual(r.demotedTeams,[]);}else{resets++;assert.deepEqual(r.demotedTeams,shared?[0,1]:[0]);assert.equal(r.teamLevels[0],2);}
  assert(validAChallengeSnapshot(JSON.parse(JSON.stringify(nextRound(s,{seed:k,tribute:true})))));
 }
 assert(resets>0&&wins>0);
});

test('sparse counters, levels and completed result arrays are rejected',async()=>{
 const E=await import('../engine.js');
 assert.equal(E.validAFailures(Array(2),[14,14]),false);
 assert.equal(E.validAFailures([0,0],Array(2)),false);
 const s=finish([0,1,3,2],{level:14,teamLevels:[14,8],aFailures:[2,0]});
 s.result.aFailures=Array(2);assert.equal(E.validAChallengeSnapshot(s),false);
});
