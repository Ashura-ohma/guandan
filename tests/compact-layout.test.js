import test from 'node:test';
import assert from 'node:assert/strict';
import {computeHandLayout} from '../hand-layout.js';
test('short portrait multi-window keeps every card on one scrollable row without reducing rank exposure',()=>{
 for(const [width,height] of [[320,360],[360,360],[320,400],[360,420]])for(const large of [false,true]){
  const layout=computeHandLayout(27,width,height,large);
  assert.equal(layout.rows,1);assert.equal(layout.perRow,27);assert.equal(layout.scrollable,true);
  assert.ok(layout.step>=(large?27:23));assert.equal(layout.cardWidth,large?56:50);
 }
});
test('normal narrow portrait still uses two clear rows; wide tablets unchanged',()=>{
 assert.equal(computeHandLayout(27,320,640,true).rows,2);
 assert.equal(computeHandLayout(27,1280,720,true).rows,1);
 assert.equal(computeHandLayout(1,320,360,true).scrollable,false);
});
