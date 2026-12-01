import test from 'node:test';import assert from 'node:assert/strict';import * as e from '../engine.js';
function returnState(){const s=e.createGame({seed:'stage2-tribute-audit/0',level:2,difficulty:'hard'});e.beginTribute(s,{order:[0,2,1,3]});while(e.tributePending(s)&&!(s.tribute.phase==='return'&&s.turn===2))e.submitTribute(s,s.turn,e.getTributeChoices(s)[0].id);assert.equal(s.tribute.phase,'return');return s;}
test('return advice preserves same-rank groups using only legal cards, not just the smallest rank',()=>{
 const s=returnState(),before=JSON.stringify(s),choices=e.getTributeChoices(s),old=e.sortHand(choices,s.level).at(-1),a=e.tributeRecommendation(s,2);assert(a);assert.equal(JSON.stringify(s),before);assert(choices.some(c=>c.id===a.card.id));
 const h=[...s.hands[2],e.receivedTribute(s,2)],count=c=>h.filter(x=>x.rank===c.rank&&!e.isWild(x,s.level)).length;
 assert(count(old)>=2);assert.equal(count(a.card),1);assert.notEqual(a.card.id,old.id);assert.match(a.reason,/保留/);
});
test('gift choice and recommendation use publicly selected gift identity, not hidden donor hand scans',()=>{
 const s=returnState(),expected=e.getTributeChoices(s).map(c=>c.id),a=e.tributeRecommendation(s,2),copy=structuredClone(s);copy.hands=copy.hands.map((h,i)=>i===2?h:new Proxy(h,{get(t,k){if(k==='length')return t.length;throw Error('hidden read '+String(k));}}));
 assert.deepEqual(e.getTributeChoices(copy).map(c=>c.id),expected);assert.deepEqual(e.tributeRecommendation(copy,2),a);assert.equal(e.tributeRecommendation(copy,0),null);
 copy.tribute.offers[copy.tribute.pairs.find(p=>p.to===2).from]='invalid-card';assert.deepEqual(e.getTributeChoices(copy),[]);
});

test('qualified hard auto-return uses advice; easy and standard keep the old legal baseline',()=>{const s=returnState(),low=e.sortHand(e.getTributeChoices(s),s.level).at(-1);assert.equal(e.chooseTributeCard(s).id,e.tributeRecommendation(s).card.id);for(const level of ['normal','easy']){s.difficulty=level;assert.equal(e.chooseTributeCard(s).id,low.id);}});
