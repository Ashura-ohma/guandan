/** Exact snapshot comparison for R27. Run coverage, or paired strategy
 * evaluation, against a saved baseline engine .mjs / .js. No external deps. */
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {performance} from 'node:perf_hooks';import assert from 'node:assert/strict';
import * as current from '../engine.js';
const [snapshot,mode='coverage',countString='200',family='public-proof-v1']=process.argv.slice(2);assert(snapshot);const count=Number(countString);assert(Number.isInteger(count)&&count>0);
const old=await import(pathToFileURL(resolve(snapshot)));
if(mode==='coverage'){
 const report={family,games:count,opportunities:0,oldProofs:0,newProofs:0,newOnly:0,oldOnly:0,changedProof:0,actualCounterexamples:0};const timing=[];
 for(let k=0;k<count;k++){
  const s=old.createGame({seed:`${family}/${k}`,level:2+k%13,dealer:k%4,difficulty:'hard'});let actions=0;
  while(!s.result){assert(++actions<1000);const seat=s.turn,hand=s.hands[seat];
   if(hand.length>=2&&hand.length<=10&&s.trick?.seat!==(seat+2)%4){
    report.opportunities++;const prior=old.coachAdvice(s,seat),next=current.coachAdvice(s,seat);
    report.oldProofs+=Number(!!prior?.certifiedExit);report.newProofs+=Number(!!next?.certifiedExit);
    if(!prior?.certifiedExit&&next?.certifiedExit)report.newOnly++;if(prior?.certifiedExit&&!next?.certifiedExit)report.oldOnly++;
    if(prior?.certifiedExit&&next?.certifiedExit&&JSON.stringify(prior.move.ids)!==JSON.stringify(next.move.ids))report.changedProof++;
    if(next?.certifiedExit){
     // Simulator-only ground truth, not supplied to the public proof. For
     // every actual other hand, assert there is no legal overcall of this move.
     for(let i=0;i<4;i++)if(i!==seat&&s.hands[i].length){const legal=old.getLegalMoves({hands:[s.hands[i]],turn:0,level:s.level,trick:{combo:next.move.combo},result:null});if(legal.length)report.actualCounterexamples++;}
    }
    if(timing.length<180&&((report.opportunities-1)%11===0))timing.push(structuredClone(s));
   }
   const m=old.chooseMove(s);m?old.play(s,s.turn,m.ids,m.combo):old.pass(s,s.turn);
  }
 }
 assert.equal(report.actualCounterexamples,0);assert.equal(report.oldOnly,0);
 const methods=[old.coachAdvice,current.coachAdvice],samples=[[],[]];for(const f of methods)for(const s of timing)f(s);
 for(let r=0;r<9;r++)for(const i of [r%2,1-r%2]){const start=performance.now();for(const s of timing)methods[i](s);samples[i].push(performance.now()-start);}
 report.timingPositions=timing.length;report.coachBatchMedianMs=samples.map(a=>a.sort((a,b)=>a-b)[4]);console.log(JSON.stringify(report));
}else if(mode==='pairs'){
 // Exact shipping strategy: preserve the prior hard proof before expanded
 // mode. Both teams get each identical deal once as the candidate.
 const exp=current;
 const summary={family,pairs:count,games:2*count,wins:0,losses:0,bothWon:0,bothLost:0,split:0,upgradeDelta:0,actions:0};
 for(let k=0;k<count;k++){
  let w=0;for(const side of [0,1]){
   const s=old.createGame({seed:`${family}/${k}`,level:2+k%13,dealer:k%4,difficulty:'hard'});let steps=0;
   while(!s.result){assert(++steps<1000);const m=(s.turn%2===side?exp.chooseMove:old.chooseMove)(s);if(m)old.play(s,s.turn,m.ids,m.combo);else old.pass(s,s.turn);}
   const victory=s.result.winnerTeam===side;w+=Number(victory);summary.upgradeDelta+=s.result.upgrade*(victory?1:-1);summary.actions+=steps;
  }summary.wins+=w;summary.losses+=2-w;summary[['bothLost','split','bothWon'][w]]++;
 }
 console.log(JSON.stringify(summary));
}else throw Error('mode must be coverage or pairs');
