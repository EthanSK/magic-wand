// Receiver timings and readings that made no move describe different things.
import test from 'node:test';
import assert from 'node:assert/strict';
import {delayBreakdown,receiverFeatures} from '../hardware/xiao-wand-dashboard/model.mjs';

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
  assert.equal(read({...counts,...moves}).jolts,null);
  assert.equal(read({...counts,...moves,joltDrops:5}).jolts,5);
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

test('a physical click starts at the release report, with press time and movement separate',()=>{
  const click={events:0,clicks:2,press:143.7,recognise:0.3,dispatch:0.08};
  const single=read(click);
  assert.equal(single.average,null);
  assert.deepEqual(single.click,{count:2,held:'143.70 ms',recognise:'0.30 ms',dispatch:'0.08 ms',average:'0.38 ms'});
  const together=read({...click,...moves,...counts});
  assert.equal(together.average,'0.31 ms');
  assert.deepEqual(together.click,single.click);
  for(const bad of [{clicks:0},{clicks:true},{press:0},{recognise:NaN},{dispatch:undefined}]){
    assert.equal(read({...click,...bad}).click,null);
  }
  assert.equal(read(click,false).click,null);
  assert.equal(read(click,true,true).click,null);
  assert.equal(read(moves).click,null);
});

test('movement, taps and other actions only show their own active timing flags',()=>{
  const values={buttonJoltGuard:true,holdingStillDetection:true,nativeScrollCurve:true,heldScrolling:true,
    sustainedScroll:true,pointerOutputInterpolation:true,pointerPlayback:true,dropJoltGuard:true,pointerSmoothing:false};
  const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',
    controlVersion:3,touchFollow:{required:true},hasContextualMouseHold:true,settings:{values}}};
  const active=()=>delayBreakdown(actions,receiverFeatures(actions));
  const first=active();
  assert.deepEqual(first.groups.movement.slice().sort(),['playback','stillness']);
  assert.deepEqual(first.groups.click.slice().sort(),['drop-guard','jolt','scroll']);
  assert(first.groups.other.includes('native-curve'));
  assert.match(first.motionNote,/evidence after a stop/);
  assert.match(first.clickNote,/to click/);
  assert.equal(first.click,null);
  assert.equal(first.average,null);
  values.buttonJoltGuard=false;
  values.pointerPlayback=false;
  const next=active();
  assert(!next.groups.click.includes('jolt'));
  assert(next.groups.movement.includes('output-interpolation'));
  assert(!next.groups.movement.includes('playback'));
  assert.match(next.clickNote,/on release/);
});
