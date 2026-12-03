import test from 'node:test';import assert from 'node:assert/strict';import {createDeck,classifyAll,classify} from '../engine.js';
const d=createDeck(),c=(r,s='S',p=0)=>d.find(x=>x.rank===r&&x.suit===(r>14?'J':s)&&x.pack===p);
test('ambiguous full-house orientation and all 12 wildcard pairs stay available in declaration order',()=>{
 const w=[c(7,'H'),c(7,'H',1)],cards=[...w,c(5),c(5,'C'),c(5,'D')];
 const pairRanks=classifyAll(cards,7).filter(x=>x.type==='fullHouse'&&x.rank===5).map(x=>x.pairRank);
 assert.deepEqual(pairRanks,[7,2,3,4,6,8,9,10,11,12,13,14]);
 const orient=classifyAll([w[0],c(4),c(4,'C'),c(9),c(9,'C')],7).filter(x=>x.type==='fullHouse');assert.deepEqual(orient.map(x=>[x.rank,x.pairRank]),[[9,4],[4,9]]);
 assert(classify([c(16),c(16,'J',1)],7)?.rank===16);
});
test('natural rank pruning never excludes a same-rank wildcard bomb or natural-rank level sequence',()=>{
 const level=7,w=[c(7,'H'),c(7,'H',1)],bomb=[c(11),c(11,'C'),c(11,'D'),...w];assert(classifyAll(bomb,level).some(x=>x.type==='bomb'&&x.rank===11&&x.size===5));
 assert(classifyAll([c(5),c(6),c(7),c(8),w[0]],level).some(x=>x.type==='straightFlush'&&x.rank===9));
 assert(!classifyAll([c(4),c(5),c(6),w[0],w[1]],level).some(x=>x.type==='fullHouse'));
});
