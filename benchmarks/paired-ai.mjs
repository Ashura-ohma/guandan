/** Compare two exact implementation snapshots on duplicate deals, swapping teams. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGame, play, pass, chooseMove as production } from '../engine.js';
import assert from 'node:assert/strict';
const [snapshot, startText='0', countText='100', family='validation-v1', candidateSnapshot] = process.argv.slice(2);
if (!snapshot) throw Error('node benchmarks/paired-ai.mjs path/to/baseline-engine.mjs [start] [count] [seed-family]');
const chooseMove=candidateSnapshot?(await import(pathToFileURL(resolve(candidateSnapshot)))).chooseMove:production;
const {chooseMove:baseline}=await import(pathToFileURL(resolve(snapshot)));
const start=Number(startText), count=Number(countText);
assert(Number.isInteger(start)&&start>=0&&Number.isInteger(count)&&count>=1);
const summary={pairCount:count,games:0,wins:0,losses:0,bothWon:0,split:0,bothLost:0,levelDifference:0,family,start,actions:0};
for(let n=start;n<start+count;n++) {
  let wins=0;
  for(const candidateSide of [0,1]){
    const s=createGame({seed:`${family}/${n}`,level:2+n%13,dealer:n%4,difficulty:'hard'});
    let steps=0;
    while(!s.result){assert(++steps<1000,'nontermination');const m=(s.turn%2===candidateSide?chooseMove:baseline)(s,s.turn);if(m)play(s,s.turn,m.ids,m.combo);else pass(s,s.turn);}
    wins+=Number(s.result.winnerTeam===candidateSide);summary.games++;summary.actions+=steps;summary.levelDifference+=s.result.upgrade*(s.result.winnerTeam===candidateSide?1:-1);
  }
  summary.wins+=wins;summary.losses+=2-wins;summary[['bothLost','split','bothWon'][wins]]++;
}
console.log(JSON.stringify(summary));
