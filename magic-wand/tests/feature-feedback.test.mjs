import test from 'node:test';
import assert from 'node:assert/strict';
import {receiverFeatures} from '../hardware/xiao-wand-dashboard/model.mjs';
import {channels} from '../hardware/xiao-wand-dashboard/live-instruments.mjs';
import {contactEdges,feedback,graphGuides,labels,measurement,reading} from '../hardware/xiao-wand-dashboard/feature-visuals.mjs';

const show=(id,rows,state='on')=>feedback({id,state},rows);
const values={swapBottomKeys:false,touchLight:true,orientationCompensation:true,elevationGain:true,longGapProtection:true,maximumPointerStepMilliseconds:25};
const facts={settings:{values},pointerCatchupCombined:21,guideVisible:true,steadyReading:false,
  op1Aim:{samples:4,last:2,mean:3},deskCalibration:{phase:'checked',saved:true,known:true,zeroDps:[1,2,3]},
  pointerIntervals:{total:200,over:2,limited:2,limitUs:25000,longestUs:45000},
  touchFollow:{hasVerticalInversion:false},rates:{sensorHz:416,reportsPerSecond:174,pointerEventsPerSecond:97}};
const usage={drag:true,follow:true,paused:false,hud:true,pointerTravel:13,lateDropped:2,pointerPath:'direct',
  scrollX:0,scrollY:-12,verticalLock:true,ignoredSideways:2};
const packet={imuFlags:3,imu:{gx:4,gy:1,gz:-3,ax:0,ay:1,az:0},gyroZero:[1,1,1],priorUp:[0,1,0],poseAxes:'nzpypx'};
const fixture={facts,packet,usage,press:true,touch:true,tl:false,tr:false,bl:true,br:false,time:1400};
const before=measurement({...fixture,time:1300,press:false,touch:false,usage:{...usage,pointerTravel:10}});
const latest=measurement(fixture,before);

test('every feature has a focused instruction, labelled readings and separate live and offline messages',()=>{
  const flags=receiverFeatures(null).flags;
  assert.deepEqual(Object.keys(graphGuides).sort(),flags.map(f=>f.id).sort());
  assert.equal(new Set(Object.values(graphGuides).map(([title])=>title)).size,flags.length);
  for(const {id} of flags){
    const live=show(id,[before,latest]);
    const missing=show(id,[measurement({time:1})]);
    const inactive=feedback({id,state:'inactive',reason:'Needs Control V1'},[latest]);
    assert.equal(inactive.look,'Needs Control V1');
    assert.match(inactive.caption,/Inactive/);
    assert.match(show(id,[latest],'off').caption,/^Off/);
    assert.match(missing.caption,/No live input/);
    for(const k of channels(id)){
      assert(k in latest,id+' '+k);
      assert(labels[k]?.length,id+' label for '+k);
      assert.equal(reading(k,null),'—');
      assert.doesNotMatch(reading(k,latest[k]),/undefined|NaN/);
    }
    assert(live.look.length>20&&live.title.length>5&&live.caption.length>1,id);
    assert(live.message.includes(live.caption),id);
    assert.notEqual(live.message,missing.message,id);
    assert.doesNotMatch(JSON.stringify(live),/undefined|NaN|\[object|\bnull\b/,id);
  }
});

test('gap counts only come from the native guard and its matching path and current limit',()=>{
  const id='sensor-step-limit';
  assert.match(show(id,[latest]).message,/2 of 200 shortened · 1% · Biggest gap 45.0 ms · Used 25.0 ms/);
  const disabled=measurement({...fixture,facts:{...facts,settings:{values:{...values,longGapProtection:false}},
    pointerIntervals:{...facts.pointerIntervals,limited:0}}});
  assert.match(show(id,[disabled],'off').message,/2 of 200 over the limit.*Used 45.0 ms/);
  for(const row of [
    measurement({...fixture,usage:{...usage,pointerPath:'tuned'}}),
    measurement({...fixture,facts:{settings:{values}}}),
    measurement({...fixture,facts:{...facts,settings:{values:{...values,maximumPointerStepMilliseconds:45}}}})
  ])assert.match(show(id,[before,row]).message,/No gap data/);
});

test('travel compares fresh reports only and skipped readings stay separate from combined moves',()=>{
  assert.equal(latest.travel,3);
  const next=change=>measurement({...fixture,time:1450,...change},latest).travel;
  assert.equal(next({}),0);
  assert.equal(next({usageTime:1400}),null);
  assert.equal(next({usage:null}),null);
  assert.equal(next({usage:{...usage,pointerTravel:3}}),null);
  assert.equal(next({time:2100}),null);
  assert.match(show('catchup',[latest]).message,/21 moves combined.*skipped readings · 2/);
  assert.match(show('playback',[latest]).message,/No replay count/);
  assert.match(show('catchup',[measurement({...fixture,facts:{}})]).caption,/No combined count/);
  assert.match(show('touch',[{...latest,paused:true}]).caption,/Actions paused/);
});

test('button timings use the real contact edge, keep a lower bound for an unknown start and separate requested scroll from page motion',()=>{
  const input={press:{source:'report',pin:'D2',active:1}};
  const raw=[{now:1340,report:{D2:{level:1}}}];
  const [edge]=contactEdges(raw,input,before,latest);
  assert.equal(edge.travel,null);
  assert.equal(edge.scrollY,null);
  assert(edge.contactOnly);
  const started=measurement(fixture,edge);
  assert.equal(started.heldMs,60);
  assert.match(show('early-scroll',[before,edge,started]).message,/First target seen after 60 ms/);
  let row=measurement(fixture);
  for(let i=1;i<=14;i++)row=measurement({...fixture,time:1400+i*100},row);
  assert.match(show('early-scroll',[row]).caption,/Held ≥1.4 s/);
  assert.doesNotMatch(show('early-scroll',[row]).message,/First target/);
  assert.match(show('native-curve',[row]).message,/Vertical target 12.0 lines\/s.*Held ≥1.4 s/);
  for(const [brakeReady,braking,expected] of [[true,false,/Ready/],[true,true,/Braking/],[false,false,/Start a vertical page scroll/],[undefined,false,/No brake reading/]]){
    const sample=measurement({...fixture,usage:{...usage,brakeReady,braking}});
    assert.match(show('scroll-brake',[sample]).message,expected);
  }
  assert.match(show('scroll-direction-lock',[row]).message,/Locked up\/down.*ignored 2/);
  assert.match(show('single-resize',[row]).message,/Dragging.*Check the window edge/);
  assert.match(show('single-resize',[measurement({...fixture,usage:null})]).message,/Drag state unknown/);
});

test('real key roles, contacts and colour expectations never assume a completed action',()=>{
  assert.equal(latest.hudKey,true);
  assert.equal(latest.speechKey,false);
  const swapped=measurement({...fixture,facts:{settings:{values:{...values,swapBottomKeys:true}}}});
  assert.equal(swapped.hudKey,false);
  assert.equal(swapped.speechKey,true);
  assert.match(show('circle-shot',[swapped]).message,/Both buttons down/);
  assert.match(show('touch-light',[latest]).caption,/Bright blue/);
  assert.match(show('touch-light',[before]).caption,/Off the pad/);
  assert.match(show('op1-aim',[latest]).message,/Last shift 2.0 pt.*Average 3.0 pt over 4 taps/);
  assert.match(show('native-triple',[before,latest,before,latest,before,latest]).message,/3 presses in view/);
  assert.match(show('native-triple',[{...latest,press:null}]).message,/Waiting for input/);
});

test('tip angle is independent of wrist roll and missing axes stay unknown',()=>{
  assert.equal(latest.elevation,90);
  assert.equal(latest.roll,null);
  assert.equal(latest.boost,2);
  assert.equal(latest.nod,4);
  assert.equal(latest.shake,3);
  const noReference=measurement({...fixture,packet:{...packet,priorUp:null,poseAxes:null}});
  for(const field of ['elevation','roll','boost','nod','shake'])assert.equal(noReference[field],null);
  assert.equal(measurement({...fixture,motionTime:1000}).elevation,null);
  assert.equal(measurement({...fixture,packet:{...packet,priorUp:[1,0,0]}}).roll,90);
});

test('every feature mentioned in timing help can be reached at its single card',()=>{
  const flags=receiverFeatures(null).flags;
  for(const item of flags)for(const link of item.delay?.links??[]){
    for(const id of link.ids)assert.equal(flags.filter(f=>f.id===id).length,1,id);
  }
  assert.deepEqual(flags.find(f=>f.id==='native-curve').delay.links.flatMap(link=>link.ids),
    ['scroll-smoothing','smooth-page']);
});
