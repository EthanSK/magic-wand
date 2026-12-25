// Receiver timings and readings that made no move describe different things.
import test from 'node:test';
import assert from 'node:assert/strict';
import {delayBreakdown} from '../hardware/xiao-wand-dashboard/model.mjs';

const counts={stillnessHeld:420,tapHeld:9,belowPixel:53,otherZero:2};
const moves={events:12,queue:0.03,process:0.26,post:0.02,max:2.45};
const read=(pointerDelay,live=true,paused=false)=>delayBreakdown({features:{pointerDelay},paused},{live,flags:[]});

test('held readings do not inflate average or peak and older builds never imply zero holds',()=>{
  const result=read({...moves,...counts});
  assert.equal(result.average,'0.31 ms');
  assert.equal(result.peak,'2.45 ms');
  assert.deepEqual(result.counts,[420,9,53,2]);
  assert.equal(read(moves).average,result.average);
  assert.equal(read(moves).counts,null);
  assert.equal(read({...moves,...counts,belowPixel:-1}).counts,null);
});

test('a window with only held readings gives evidence but no elapsed time',()=>{
  const held={events:0,...counts};
  const result=read(held);
  assert.deepEqual(result.counts,[420,9,53,2]);
  assert.equal(result.average,null);
  assert.equal(result.peak,null);
  assert.equal(result.total,'Waiting for movement');
  assert.deepEqual(result.parts,['—','—','—']);
  for(const result of [read(null),read(held,false),read({...moves,...counts},true,true)]){
    assert.equal(result.counts,null);
    assert.equal(result.average,null);
    assert.equal(result.peak,null);
  }
});
