import assert from 'node:assert/strict';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {performance} from 'node:perf_hooks';import * as after from '../engine.js';
const before=await import(pathToFileURL(resolve(process.argv[2])));const data=[];
for(let seed=0;seed<900;seed++){
 const level=2+seed%13,s=after.createGame({seed:'classify-performance/'+seed,level});const cards=s.hands[0],n=2+seed%9;
 data.push([cards.slice(0,n),level],[cards.slice(0,5),level]);
 const legal=before.getLegalMoves(s);if(legal.length){const m=legal[(seed*53)%legal.length];data.push([m.cards,level]);}
 // Force two real red hearts for the rank, including all-wild or wild+natural cases.
 const deck=after.createDeck(),wild=deck.filter(c=>after.isWild(c,level)),natural=cards.filter(c=>!after.isWild(c,level));
 data.push([[...wild,...natural.slice(0,seed%4)],level]);
}
for(const [cards,level] of data)assert.deepEqual(after.classifyAll(cards,level),before.classifyAll(cards,level));
function batch(f){let total=0;const t=performance.now();for(const [cards,l] of data)total+=f(cards,l).length;return {ms:performance.now()-t,total};}
const fs=[before.classifyAll,after.classifyAll],times=[[],[]];fs.forEach(batch);for(let i=0;i<9;i++)for(const k of[i%2,1-i%2])times[k].push(batch(fs[k]).ms);
const median=a=>a.slice().sort((x,y)=>x-y)[4];console.log(JSON.stringify({physicalSelections:data.length,medianMs:times.map(median),samplesMs:times}));
