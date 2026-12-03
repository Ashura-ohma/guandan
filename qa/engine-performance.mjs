/* Seeded engine throughput smoke benchmark. No claim about real phone FPS. */
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { createGame, chooseMove, play, pass, getLegalMoves, coachAdvice, suggestHandPlan } from '../engine.js';
const lead=[],decision=[],enumerate=[],coaching=[],plan=[],fullRound=[],storage=[];
const result=[];
function timed(bucket, fn){const t=performance.now();const r=fn();bucket.push(performance.now()-t);return r;}
function stats(a){const v=a.slice().sort((x,y)=>x-y),f=p=>Math.round(v[Math.ceil(p*v.length)-1]*100)/100;return{n:a.length,p50:f(.5),p95:f(.95),max:f(1)}}
const seeds=Array.from({length:24},(_,i)=>0x4755414e+i);
for (const [i,seed] of seeds.entries()) {
 const state=createGame({seed,level:2+(i%13),difficulty:['normal','hard','easy'][i%3]});
 const legal=timed(enumerate,()=>getLegalMoves(state,0));assert.ok(legal.length>0);
 const first=timed(lead,()=>chooseMove(state,0));assert.ok(first);
 assert.ok(timed(coaching,()=>coachAdvice(state,0)));
 const planned=timed(plan,()=>suggestHandPlan(state.hands[0],state.level));assert.equal(planned.groups.reduce((n,g)=>n+g.ids.length,0)+planned.remaining.length,27);
 const t=performance.now();let moves=0;
 while(!state.result&&moves<350){
   const seat=state.turn,m=timed(decision,()=>chooseMove(state,seat));
   if(m)play(state,seat,m.ids,m.combo);else pass(state,seat);
   moves++;
 }
 assert.ok(state.result,`seed ${seed} failed to terminate in 350 moves`);
 fullRound.push(performance.now()-t);storage.push(Buffer.byteLength(JSON.stringify(state)));
 result.push({seed,level:state.level,difficulty:state.difficulty,moves,winner:state.result.winnerTeam});
}
console.log(JSON.stringify({node:process.version,milliseconds:{initialLegalMoves:stats(enumerate),initialChooseMove:stats(lead),anyAiDecision:stats(decision),coachAdvice:stats(coaching),handPlan:stats(plan),completeRound:stats(fullRound)},maxCompletedRoundStateBytes:Math.max(...storage),rounds:result},null,2));
