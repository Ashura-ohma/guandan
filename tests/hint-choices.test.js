import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
const d=e.createDeck(),c=(r,s='S',p=0)=>d.find(x=>x.rank===r&&x.suit===s&&x.pack===p);
const fixture=(hand,level=2)=>({hands:[hand],turn:0,level,trick:null,result:null});
test('equivalent duplicate deck copies no longer repeat the same visible hint',()=>{
 const s=fixture([c(3),c(3,'S',1),c(4,'H')]),all=e.getLegalMoves(s),list=e.distinctHints(all);assert(all.length>list.length);
 assert.deepEqual(list.filter(m=>m.combo.type==='single').map(m=>e.cardLabel(m.cards[0])),['♠3','♥4']);
 assert.equal(list.filter(m=>m.combo.type==='pair').length,1);assert.deepEqual(list.map(m=>all.indexOf(m)),[0,2,3]);
});
test('dedup never hides different wildcard declarations or different suits that matter to the hand',()=>{
 const hand=[c(7,'H'),c(7,'H',1),c(4),c(4,'C'),c(9),c(9,'C')],s=fixture(hand,7),moves=e.getLegalMoves(s),unique=e.distinctHints(moves);
 assert(unique.some(m=>m.combo.type==='fullHouse'&&m.combo.rank===9&&m.combo.pairRank===4));assert(unique.some(m=>m.combo.type==='fullHouse'&&m.combo.rank===4&&m.combo.pairRank===9));
 const singles=unique.filter(m=>m.combo.type==='single').map(m=>e.cardLabel(m.cards[0]));assert(singles.includes('♠4')&&singles.includes('♣4'));
 for(const x of unique)assert(moves.includes(x));assert.deepEqual(e.distinctHints(unique),unique);
});
