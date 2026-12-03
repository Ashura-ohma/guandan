/** Verify identical sorted outputs on opening/follow positions, then compare timings.
 * Run in an idle process, e.g. node benchmarks/movegen.mjs old-engine.mjs 80 7. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import * as actual from '../engine.js';
const [snapshot, n='80', rs='7']=process.argv.slice(2);
if(!snapshot)throw Error('Path to baseline ES module is required');
const old=await import(pathToFileURL(resolve(snapshot)));const positions=[];
assert(Number.isInteger(+n)&&+n>0&&Number.isInteger(+rs)&&+rs>=3);
for(let i=0;i<+n;i++){
  const s=old.createGame({seed:`move-generator/${i}`,level:2+i%13,dealer:i%4,difficulty:'hard'});
  positions.push(structuredClone(s));const move=old.chooseMove(s,s.turn);old.play(s,s.turn,move.ids,move.combo);positions.push(s);
}
for(const s of positions) assert.deepEqual(actual.getLegalMoves(s),old.getLegalMoves(s),'ordered physical candidates and wildcard assignments');
for(const s of positions) assert.deepEqual(actual.coachAdvice(s),old.coachAdvice(s),'early-hand coaching must match baseline');
function lap(f){let checksum=0;const start=performance.now();for(const s of positions){const r=f(s);checksum+=(Array.isArray(r)?r.length:r.legalCount);}return {ms:performance.now()-start,checksum};}
const report={positions:positions.length,rounds:+rs};
for(const method of ['getLegalMoves','coachAdvice']){
 const times=[[],[]],models=[old[method],actual[method]];
 for(const f of models)lap(f);for(let r=0;r<+rs;r++){let sum=null;for(const m of [r%2,1-r%2]){const {ms,checksum}=lap(models[m]);assert(sum===null||sum===checksum);sum=checksum;times[m].push(ms);}}
 const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];report[method]={medianMs:times.map(median),samplesMs:times,ratio:median(times[1])/median(times[0])};
}
console.log(JSON.stringify(report));
