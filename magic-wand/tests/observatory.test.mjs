import test from 'node:test';
import assert from 'node:assert/strict';
import {animateBackdrop,portalCast,skyClock,idleFrames} from '../hardware/xiao-wand-dashboard/backdrop.mjs';

// Use the actual scheduler with a stand-in renderer. No display, sensor or
// connection of any kind is required to exercise the visibility boundaries.
function fixture(t,{motion=true,context=true,load=null,control=null,idle=null,scrollDown=null}={}){
  const events={},classes=new Set(),draws=[],sizes=[];
  let tick=null,nap=null,loads=0,disposals=0;
  const listen=(name,fn)=>{events[name]=fn};
  const media={matches:!motion,addEventListener:listen};
  const panel={offsetLeft:16};
  const page={hidden:false,getElementById:id=>id==='wand-debug-observatory-beam'?control:id==='sky-idle'?idle:id==='sky-scroll'?scrollDown:null,addEventListener:listen,querySelector:()=>panel};
  const scope={window:{addEventListener:listen,setTimeout(fn,ms){nap={fn,ms};return 1;},clearTimeout(){nap=null;},innerWidth:950,innerHeight:600,scrollY:0},document:page,matchMedia:()=>media,
    requestAnimationFrame:fn=>{tick=fn;return 1},cancelAnimationFrame:()=>{tick=null},
    ResizeObserver:class{constructor(fn){events.resize=fn}observe(){}},
    IntersectionObserver:class{constructor(fn){events.visible=v=>fn([{isIntersecting:v}])}observe(){}}
  };
  for(const [name,value] of Object.entries(scope)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else delete globalThis[name]});
  }
  const canvas={clientWidth:950,clientHeight:240,parentElement:{clientHeight:240,getBoundingClientRect:bounds},getContext:()=>context?{}:null,
    classList:{add:s=>classes.add(s),remove:s=>classes.delete(s),contains:s=>classes.has(s)},
    addEventListener:listen};
  animateBackdrop(canvas,async()=>{
    loads++;
    return {observatory:load??(()=>({step,draw:(...args)=>draws.push(args),resize:(...args)=>sizes.push(args),dispose:()=>{disposals++}}))};
  });
  return {page,events,canvas,media,panel,sizes,draws,nap:()=>nap,frame:now=>{const f=tick;tick=null;f?.(now);},active:()=>tick!==null,
    lit:()=>classes.has('lit'),loads:()=>loads,disposals:()=>disposals};
}

test('Debug applies zone play settings during startup and in a running renderer without reloading',async t=>{
  const switches=[];
  let enabled=false;
  const a=fixture(t,{load:async(canvas,gl,options)=>{
    assert.equal(options.zonePlay,false);
    enabled=true;
    return {journey:{setZonePlay(value){switches.push(value);}},step,draw(){},resize(){},dispose(){}};
  }});
  a.canvas.wandZonePlay=()=>enabled;
  await a.events['wand-zone-play']();
  assert.equal(a.loads(),0);
  await a.events.visible(true);a.frame(100);
  enabled=false;
  await a.events['wand-zone-play']();
  enabled=true;
  await a.events['wand-zone-play']();
  assert.deepEqual(switches,[true,false,true]);
  assert.equal(a.loads(),1);
  assert.ok(a.active());
});

test('a still poster needs neither a renderer nor a motion loop',async t=>{
  const a=fixture(t,{motion:false});
  await a.events.visible(true);
  assert.equal(a.loads(),0);assert.ok(!a.active());
  a.media.matches=false;await a.events.change();a.frame(200);
  assert.ok(a.lit());assert.equal(a.draws.length,1);
  a.media.matches=true;await a.events.change();
  assert.ok(!a.lit());assert.ok(!a.active());
});

test('no WebGL leaves the header and poster alone',async t=>{
  const {button}=sky();
  const a=fixture(t,{context:false,control:button});await a.events.visible(true);
  assert.equal(button.hidden,true);
  assert.ok(!a.lit());assert.ok(!a.active());assert.deepEqual(a.draws,[]);
});

test('the lair stops offscreen, resizes, and returns without replaying elapsed time',async t=>{
  const a=fixture(t);
  await a.events.visible(true);a.frame(100);a.frame(110);a.frame(151);
  assert.deepEqual(a.sizes,[[950,240,1,240]]);assert.equal(a.draws.length,3);
  await a.events.visible(false);assert.ok(!a.active());
  a.canvas.clientWidth=375;a.events.resize();
  await a.events.visible(true);a.frame(50000);
  assert.equal(a.draws[2][0],a.draws[3][0]);
  assert.deepEqual(a.sizes.at(-1),[375,240,1,240]);assert.equal(a.loads(),1);
  a.page.hidden=true;await a.events.visibilitychange();assert.ok(!a.active());
  a.page.hidden=false;await a.events.visibilitychange();a.frame(51000);
  a.events.webglcontextlost({preventDefault(){}});
  assert.equal(a.disposals(),1);assert.ok(!a.lit());assert.ok(!a.active());
  await a.events.webglcontextrestored();a.frame(52000);assert.ok(a.lit());
});

test('the mouse aims the wand, touch leaves it alone and the hidden header sleeps until it returns',async t=>{
  const a=fixture(t);
  a.panel.offsetLeft=76;a.canvas.clientHeight=600;
  await a.events.visible(true);a.frame(100);
  assert.deepEqual(a.sizes,[[950,600,1,240]]);
  a.events.pointermove({pointerType:'touch',clientX:0,clientY:0});
  a.frame(160);assert.deepEqual(a.draws.at(-1).slice(1),[0,0,0]);
  a.events.pointermove({pointerType:'mouse',clientX:950,clientY:0});
  a.frame(210);const [,x,y]=a.draws.at(-1);
  assert.ok(x>0&&x<1&&y>0&&y<1);
  window.scrollY=450;a.events.scroll();
  for(let now=270;now<1300;now+=50)a.frame(now);
  assert.equal(a.draws.at(-1)[3],450);assert.ok(!a.active());
  a.events.pointermove({pointerType:'mouse',clientX:0,clientY:620});
  assert.ok(!a.active());
  a.events.pointerleave();
  for(let now=1600;now<2600;now+=50)a.frame(now);
  assert.ok(!a.active());
  window.scrollY=0;a.events.scroll();a.frame(2700);
  assert.equal(a.draws.at(-1)[3],0);assert.ok(a.active());
  assert.ok(Math.abs(a.draws.at(-1)[1])<.004);
});

test('the fitted Debug mesh matches all the R103 parts and the 50 cm rod',async()=>{
  const {execFileSync}=await import('node:child_process');
  const {fileURLToPath}=await import('node:url');
  const output=execFileSync(process.execPath,['--no-warnings',fileURLToPath(new URL('../scripts/debug_assembly.mjs',import.meta.url)),'--check'],{encoding:'utf8'});
  assert.match(output,/R103 69 parts/);
});

test('the grip faces the viewer and turns compose about the Wand’s current axes',async()=>{
  const {setPose}=await import('../hardware/xiao-wand-dashboard/assembly.mjs');
  const {WandState,posterTurn}=await import('../hardware/xiao-wand-dashboard/model.mjs');
  const mesh=new Group(),s=new WandState();
  let seq=0;
  function move(x=0,y=0,z=0,face=1,priorUp){
    ++seq;
    s.accept({schema:1,sensor:'wand',seq,ms:100*seq,micros:100000*seq,poseAxes:'nypxpz',priorUp,
      buttons:{thumb:false,index:false,middle:false},gyroZero:[.12,-.1,.03],
      imu:{ax:0,ay:0,az:face,gx:y+.12,gy:-x-.1,gz:z+.03}},100*seq);
    setPose(mesh,s.pose);
  }
  function check(input,...expected){
    const actual=new Vector3(...input).applyQuaternion(mesh.quaternion);
    assert.ok(actual.distanceTo(new Vector3(...expected))<1e-7,actual.toArray()+' vs '+expected);
  }
  const tip=[0,-1,0],grip=[0,1,0],top=[0,0,1];
  move();check(tip,0,1,0);check(grip,0,-1,0);
  assert.equal(posterTurn(s.pose),'rotateZ(180deg)');
  for(const sign of [1,-1]){
    move(0,0,900*sign);check(tip,-sign,0,0);
    assert.match(posterTurn(s.pose),/^rotate3d.*rotateZ/);
    move(0,0,-900*sign);check(tip,0,1,0);
    move(900*sign);check(tip,0,0,sign);
    move(0,900);check(top,1,0,0);check(tip,0,0,sign);
    move(0,-900);move(-900*sign);check(tip,0,1,0);
    move(0,900*sign);check(top,sign,0,0);
    move(900);check(tip,sign,0,0);
    move(-900);move(0,-900*sign);check(top,0,0,1);
  }
  s.zero();move();move(-900,0,0,-1,[0,0,-1]);check(tip,0,0,1);
  move(900,0,0,0,[0,1,0]);check(tip,0,1,0);
  s.zero();move(900);check(tip,0,1,0);
});

test('the header follows the current cursor even between casts, independently of the sensor',async t=>{
  const {button,send}=sky(),a=fixture(t,{control:button});
  await a.events.visible(true);a.frame(100);
  const aim=()=>a.draws.at(-1).slice(8);
  a.events.pointermove({pointerType:'mouse',clientX:190,clientY:72});a.frame(108);
  assert.deepEqual(aim(),[-.6,.4]);
  a.canvas.wandPose=[0,0,Math.SQRT1_2,Math.SQRT1_2];
  a.frame(116);assert.deepEqual(aim(),[-.6,.4]);
  a.events.pointermove({pointerType:'mouse',clientX:950,clientY:240});a.frame(124);
  assert.deepEqual(aim(),[1,-1]);
  // Below the opening the grip still points at the cursor, without a cast.
  a.events.pointermove({pointerType:'mouse',clientX:475,clientY:360});a.frame(132);
  assert.deepEqual(aim(),[0,-2]);assert.equal(a.draws.at(-1)[4],null);
  window.scrollY=60;a.events.scroll();a.frame(140);assert.deepEqual(aim(),[0,-2.5]);
  // A captured beam uses the same position even before a hover event.
  send('pointerdown',{clientX:255,clientY:75});a.frame(148);
  assert.deepEqual(aim(),[-.5,0]);
  send('pointermove',{clientX:755,clientY:75});a.frame(156);
  assert.deepEqual(aim(),[.5,0]);
  send('pointerup');a.frame(164);
  assert.deepEqual(aim(),[755/950*2-1,1-135/240*2]);
  a.events.pointermove({pointerType:'mouse',clientX:0,clientY:60});a.frame(172);
  assert.deepEqual(aim(),[-1,0]);
});

test('the projected shaft points through the cursor at every aspect, zoom and cast pressure',()=>{
  const point=new Vector3(),model=new Group(),fit=fitGrip(new Group(),model);
  for(const aspect of [.7,1.6,4.2])for(const zoom of [0,.5,1])for(const [x,y] of [[-.86,.5],[.2,-.3],[.99,.85],[.8,-2]]){
    const view=new PerspectiveCamera(25+zoom*20,aspect,.12,60);
    view.position.set(-.18,.14,8);view.lookAt(0,0,0);view.updateMatrixWorld();
    for(const cast of [null,{age:.14,x:.3,startX:.6,fade:0}]){
      fit(view,x,y,point,zoom,cast);
      const grip=model.localToWorld(new Vector3(0,84,0)).project(view);
      const tip=model.localToWorld(new Vector3(0,250,0)).project(view);
      assert.ok(Math.abs((tip.x-grip.x)*(y-grip.y)-(tip.y-grip.y)*(x-grip.x))<1e-7);
      assert.ok((tip.x-grip.x)*(x-grip.x)+(tip.y-grip.y)*(y-grip.y)>0);
    }
  }
});

test('a hidden view or failed model load never promotes a partial frame',async t=>{
  let resolve;
  const a=fixture(t,{load:()=>new Promise(r=>{resolve=r})});
  const opening=a.events.visible(true);
  await Promise.resolve();
  await a.events.visible(false);
  resolve({resize(){},draw(){throw Error('model unavailable')},dispose(){}});
  await opening;
  assert.ok(!a.active());assert.ok(!a.lit());
  await a.events.visible(true);a.frame(100);
  assert.ok(!a.active());assert.ok(!a.lit());
});

const bounds=()=>({left:5,top:-50,width:1000,height:250});
function sky(){
  let capture=null,wakes=0;
  const events={};
  const button={
    hidden:false,
    addEventListener:(name,fn)=>{events[name]=fn;},
    setPointerCapture:id=>{assert.equal(capture,null);capture=id;},
    releasePointerCapture:id=>{assert.equal(capture,id);capture=null;},
    hasPointerCapture:id=>capture===id,
  };
  const send=(name,extra={})=>events[name]({
    button:0,buttons:1,isPrimary:true,pointerId:7,clientX:205,clientY:50,preventDefault(){},...extra
  });
  const beam=portalCast(button,{getBoundingClientRect:bounds},()=>true,()=>{wakes++;});
  return {button,beam,send,capture:()=>capture,wakes:()=>wakes};
}

test('a tap between frames gets a full first frame, a smooth release and no duplicate click',()=>{
  const {send,beam,wakes,capture}=sky();
  send('pointerdown');send('pointerup');send('lostpointercapture');send('click',{detail:1});
  assert.equal(wakes(),1);assert.equal(capture(),null);
  const hit=beam.sample(1000);
  assert.deepEqual([hit.x,hit.y,hit.age,hit.fade],[.2,.6,0,0]);
  assert.equal(beam.sample(1155).fade,0);
  assert.equal(beam.sample(1320).fade,.5);
  assert.equal(beam.sample(1485),null);assert.equal(beam.playing,false);
});

test('a click while the opening still is showing survives the handover to live 3D',async t=>{
  const {button,send}=sky();
  // The real scheduler replaces the stand-alone cast listeners on this button.
  button.hidden=true;
  let complete;
  const shots=[];
  const a=fixture(t,{control:button,load:()=>new Promise(r=>{complete=r})});
  const loading=a.events.visible(true);
  await Promise.resolve();
  assert.ok(!button.hidden&&!a.lit());
  send('pointerdown');send('pointerup');
  complete({resize(){},draw(...args){shots.push({...args[4]});}});
  await loading;
  a.frame(750);
  assert.ok(a.lit());
  assert.equal(shots.length,1);
  const {held,age,fade,startX,startY}=shots[0];
  assert.deepEqual([held,age,fade,startX,startY],[false,0,0,.2,.6]);
  a.frame(850);
  assert.equal(shots[1].age,.1);
});

test('leaving while loading cancels a pending grab and restores normal scrolling',async t=>{
  const {button,send,capture}=sky();
  let complete;
  const a=fixture(t,{control:button,load:()=>new Promise(r=>{complete=r})});
  const loading=a.events.visible(true);
  await Promise.resolve();
  send('pointerdown');assert.equal(capture(),7);
  await a.events.visible(false);
  assert.equal(capture(),null);assert.ok(button.hidden);
  complete({resize(){},draw(...args){assert.equal(args[4],null);}});
  await loading;
  await a.events.visible(true);a.frame(790);
  assert.ok(a.lit()&&!button.hidden);
});

test('a captured beam stays bright, follows its own pointer and clamps outside the sky',()=>{
  const {send,beam,capture}=sky();
  send('pointerdown');beam.sample(1);
  send('pointermove',{pointerId:8,clientX:555});send('pointerup',{pointerId:8});
  assert.equal(beam.sample(30001).x,.2);assert.equal(capture(),7);
  send('pointermove',{clientX:1200,clientY:-85});
  const held=beam.sample(60001);
  assert.deepEqual([held.x,held.y,held.age,held.fade],[1,1,60,0]);
  send('pointermove',{clientX:-234,clientY:900});
  assert.deepEqual([held.x,held.y],[0,0]);
  send('pointermove',{buttons:0});assert.equal(capture(),null);
  beam.sample(60020);assert.equal(beam.sample(60350),null);
});

test('secondary presses, control clicks and interruptions never leave a cast running',()=>{
  const {send,beam,capture,button,wakes}=sky();
  for(const props of [{button:1},{button:2},{ctrlKey:true},{isPrimary:false}])send('pointerdown',props);
  button.hidden=true;send('pointerdown');button.hidden=false;
  assert.equal(wakes(),0);
  for(const end of ['pointercancel','blur','lostpointercapture']){
    send('pointerdown');send('pointerdown',{pointerId:8});
    assert.equal(capture(),7);send(end);
    assert.equal(beam.playing,false);assert.equal(capture(),null);
  }
  assert.equal(wakes(),3);
});

test('keyboard holds ignore key repeats and support an assistive click',()=>{
  const {send,beam,wakes}=sky();
  for(const key of [' ','Enter']){
    send('keydown',{key});beam.sample(100);send('keydown',{key,repeat:true});
    send('keyup',{key:'a'});assert.equal(beam.sample(3100).age,3);
    send('keyup',{key});beam.sample(3120);assert.equal(beam.sample(3500),null);
  }
  send('click',{detail:0});assert.ok(beam.sample(4000));assert.equal(beam.sample(4600),null);
  assert.equal(wakes(),3);
});

test('the first cast bypasses the idle frame limit and stops on scroll, hide and motion changes',async t=>{
  const {send,button,capture}=sky();button.hidden=true;
  const a=fixture(t,{control:button});
  await a.events.visible(true);assert.equal(button.hidden,false);
  a.frame(100);assert.equal(button.hidden,false);
  send('pointerdown');a.frame(107);assert.equal(a.draws.at(-1)[4].age,0);
  a.events.scroll();a.frame(200);assert.equal(a.draws.at(-1)[4],null);assert.equal(capture(),null);
  send('pointerdown');a.page.hidden=true;await a.events.visibilitychange();
  assert.equal(capture(),null);assert.equal(button.hidden,true);
  a.page.hidden=false;await a.events.visibilitychange();a.frame(300);
  assert.equal(a.draws.at(-1)[4],null);
  send('pointerdown');a.media.matches=true;await a.events.change();
  assert.equal(capture(),null);assert.equal(button.hidden,true);assert.ok(!a.active());
});

import {aimPoint,universe,halfHeight,visiting,step} from '../hardware/xiao-wand-dashboard/orbit.mjs';
import {keyLayout} from '../hardware/xiao-wand-dashboard/library.mjs';

test('direct aim matches the visible sky at different widths and zooms',()=>{
  for(const aspect of [.74,1.6,4.1])for(const open of [0,.5,1])for(const hover of [0,1]){
    const h=halfHeight(open,aspect,hover);
    const point=aimPoint(.51/(h*aspect),.94/h,open,undefined,aspect,hover);
    assert.ok(Math.abs(point.x-.51)<1e-6&&Math.abs(point.y-.94)<1e-6);
    assert.ok(aimPoint(-.6,-.1,open).x<0);
    assert.ok(aimPoint(1,1,open).length()<3.12);
    assert.ok(halfHeight(open,aspect,1)<halfHeight(open,aspect,0));
  }
});

test('one tap latches the opening, leaves idle motion running and wakes on the first press',async t=>{
  const {button,send}=sky();
  let close;
  const scrollDown={hidden:true,addEventListener(name,fn,capture){
    assert.equal(name,'click');assert.equal(capture,true);close=fn;
  }};
  const a=fixture(t,{control:button,scrollDown});
  await a.events.visible(true);a.frame(100);
  for(let i=150;i<1300;i+=50)a.frame(i);
  assert.ok(a.active());
  assert.equal(scrollDown.hidden,true);
  send('pointerdown');send('pointerup');
  for(let i=1350;i<13000;i+=20){a.nap()?.fn();a.frame(i);}
  assert.equal(a.draws.at(-1)[5],1);assert.ok(a.nap());
  assert.equal(scrollDown.hidden,false);
  const before=a.draws.at(-1)[0];
  assert.ok(!a.active());
  a.nap().fn();a.frame(13000);
  assert.ok(a.draws.at(-1)[0]>before);
  send('pointerdown');a.frame(13008);
  assert.equal(a.draws.at(-1)[4].age,0);assert.ok(a.active()&&!a.nap());
  send('pointerup');
  for(let i=13028;i<26000;i+=20){a.nap()?.fn();a.frame(i);}
  assert.ok(a.nap());
  a.events.pointermove({pointerType:'mouse',clientX:435,clientY:73});
  assert.equal(a.nap(),null);assert.ok(a.active());
  await a.events.visible(false);await a.events.visible(true);a.frame(90000);
  assert.equal(scrollDown.hidden,false);
  assert.equal(a.draws.at(-1)[5],1);
  // A stale press, hover, or an idle frame must not undo Scroll down.
  send('pointerdown');a.frame(90010);close();
  assert.equal(scrollDown.hidden,true);
  a.events.pointermove({pointerType:'mouse',clientX:435,clientY:73});
  for(let i=90012;i<91500;i+=20){a.nap()?.fn();a.frame(i);}
  assert.equal(a.draws.at(-1)[4],null);
  assert.equal(a.draws.at(-1)[5],0);
  assert.equal(a.draws.at(-1)[7],0);
  send('pointerdown');send('pointerup');
  for(let i=91520;i<93000;i+=20){a.nap()?.fn();a.frame(i);}
  assert.equal(a.draws.at(-1)[5],1);assert.equal(scrollDown.hidden,false);
  window.scrollY=999;a.events.scroll();a.frame(93020);
  assert.equal(a.active(),false);
});

test('a short rightward flick picks at press and still throws between frames',()=>{
  const sim=universe(),b=sim.bodies[0];
  const start=b.p.clone(),end=start.clone();end.x+=1.3;
  const item=sim.update(1/120,start,{held:false},1,end);
  assert.equal(item,b);assert.ok(b.v.x>5);assert.equal(sim.caught,null);
});

test('a held world trails a change in aim and carries its motion past release',()=>{
  const sim=universe(),a=sim.bodies[0],start=a.p.clone(),cast={held:true};
  sim.update(0,start,cast,1);
  const aim=start.clone();aim.y-=1;
  sim.update(.05,aim,cast,1);
  assert.equal(sim.caught,a);assert.ok(a.p.y>aim.y&&a.p.y<start.y);
  const last=a.p.y;
  cast.held=false;sim.update(.05,aim,cast,1);
  assert.equal(sim.caught,null);assert.ok(a.p.y<last);
});

test('gentle contact bounces and a high-speed crash ejects shards and replaces the lost body',()=>{
  for(const hard of [false,true]){
    const sim=universe(),[a,b]=sim.bodies;
    a.p.set(-.46,0,0);b.p.set(.46,0,0);
    a.v.set(hard?3:.68,0,0);b.v.set(-a.v.x,0,0);
    const tick=()=>sim.update(1/120,a.home,null,1);
    tick();
    assert.ok(a.v.x<0&&b.v.x>0);
    assert.equal(sim.flares[0].type,hard?'shards':'bounce');
    if(!hard){assert.equal(b.phase,'orbit');continue;}
    assert.equal(b.phase,'gone');
    for(let i=0;i<87;i++)tick();
    assert.equal(b.phase,'arriving');assert.ok(b.p.x<-2);
    for(let i=0;i<56;i++)tick();
    assert.equal(b.phase,'orbit');assert.equal(b.scale,1);
  }
});

test('feeding the hole frees the grip, tears the disc, jets dust and respawns opposite',()=>{
  const sim=universe(),b=sim.bodies[0],hole=sim.bodies[4];
  const cast={held:true},aim=b.p.clone();
  sim.update(0,aim,cast,1);assert.equal(sim.caught,b);
  hole.p.copy(aim);hole.p.x+=.41;
  const tick=()=>sim.update(1/120,aim,cast,1);
  tick();assert.equal(sim.caught,null);assert.equal(b.phase,'infall');
  for(let i=0;i<47;i++){tick();assert.notEqual(sim.caught,hole);}
  assert.equal(b.scale,1);assert.equal(b.spin.z,0);
  assert.ok(b.stream.consumed>0&&b.stream.consumed<b.stream.slices.length);
  for(let i=0;i<600&&b.phase==='infall';i++)tick();
  assert.ok(sim.flares.some(f=>f.type==='jet'));assert.equal(b.phase,'gone');
  for(let i=0;i<90;i++)tick();
  assert.equal(b.phase,'arriving');assert.ok(b.entry.dot(b.p)<0);
});

test('orbital timing matches at 30 and 120 Hz and remains finite under repeated reversals',()=>{
  function run(rate){
    const s=universe(),aim=aimPoint(.21,.17,1),cast={held:true};
    for(let i=0;i<rate*3;i++)s.update(1/rate,aim,cast,1);
    return s;
  }
  const a=run(30),b=run(120);
  a.bodies.forEach((item,i)=>assert.ok(item.p.distanceTo(b.bodies[i].p)<1e-8));
  let grip;
  for(let n=0;n<5400;n++){
    if(n%63===0)grip={held:true};
    if(n%63===51)grip=null;
    a.update(n%183?1/60:10,aimPoint(Math.cos(n*.13),Math.sin(n*.31),1),grip,1);
    for(const body of a.bodies){
      // Only the staged visitor starts beyond the ordinary orbital bounds.
      const approaching=body===a.bodies.at(-1)&&body.phase==='arriving';
      const limit=approaching?(body.approach.mode==='jump'?16:5.5):body.stream?5.5:4;
      assert.ok(body.p.length()<limit&&body.v.length()<22&&Number.isFinite(body.scale));
      if(body.stream){
        assert.ok(body.stream.centre.p.length()<2.3&&body.elapsed<7);
        for(const s of body.stream.slices)assert.ok(s.p.length()<3&&s.width>=0&&s.width<=1);
      }
    }
  }
  assert.equal(a.flares.length,9);assert.equal(a.bodies.length,7);
});

test('only the lower HUD and dictation emblems remain and follow the bottom-key swap',async()=>{
  const {readFile}=await import('node:fs/promises');
  const swift=await readFile(new URL('../receiver/Sources/WandReceiverApplication.swift',import.meta.url),'utf8');
  const keys=keyLayout({});
  assert.deepEqual(keys.map(k=>k.position),['bottom-left','bottom-right']);
  assert.deepEqual(keys.map(k=>k.icons),[['mouse'],['flow']]);
  assert.deepEqual(keyLayout({swapBottomKeys:true}).map(k=>k.icons),[['flow'],['mouse']]);
  assert.deepEqual(keyLayout({circleScreenshot:false}),keys);
  for(const key of keys)assert.ok(swift.includes('"'+key.href+'"'));
});

import {Group,Vector3,PerspectiveCamera,BufferGeometry} from '../../docs/lib/three-0.185.1/three.module.min.js';
import {celestial,detailAt,accretionRoll} from '../hardware/xiao-wand-dashboard/worlds.mjs';
import {galaxy,decodeSpirals} from '../hardware/xiao-wand-dashboard/galaxy.mjs';
import {backingScale,fitGrip} from '../hardware/xiao-wand-dashboard/lair.mjs';
import {furnish,unpack,sample} from '../hardware/xiao-wand-dashboard/furnishings.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

function furnishings(){
  const file=new URL('../hardware/xiao-wand-dashboard/furnishings.bin',import.meta.url);
  return new Uint8Array(gunzipSync(readFileSync(file))).buffer;
}

test('the library matches the editable Blender scenes, with intact bevels and animation tracks',()=>{
  const bytes=furnishings();
  const {sources,models,contact}=unpack(bytes);
  assert.deepEqual(Object.keys(sources),['armillary.py','build.py','refractor.py','sconce.py','studio.py']);
  for(const [name,digest] of Object.entries(sources)){
    const file=new URL('../scripts/observatory/'+name,import.meta.url);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),digest,name);
  }
  const normal=new Vector3();
  for(const {geometry,count,cast,axis} of Object.values(models).flat()){
    for(const key of ['position','normal','finish','local'])assert.equal(geometry.attributes[key].count,count);
    assert.ok(geometry.index.count>=3);
    for(let i=0;i<count;i++){
      normal.fromBufferAttribute(geometry.attributes.normal,i);
      assert.ok(Math.abs(normal.length()-1)<.0001);
    }
    if(cast.length){
      assert.ok(Math.abs(new Vector3(...axis).length()-1)<1e-6);
      assert.equal(cast[0],0);
      assert.ok(Math.abs(Math.cos(cast.at(-1))-1)<1e-7);
      assert.ok(cast.every((angle,i)=>!i||Math.abs(angle-cast[i-1])<.55));
    }
  }
  const {size,texture}=contact;
  const mask=texture.image.data;
  assert.equal(mask.length,size*size*2);
  // Contact fades to zero before the border so clamping cannot paint
  // shadow streaks across the rest of the desk. Each stand casts its own.
  const covered=[0,0];
  for(let i=0;i<size*size;i++){
    const x=i%size,y=Math.floor(i/size);
    for(const c of [0,1]){
      const shade=mask[2*i+c];
      if(!x||!y||x===size-1||y===size-1)assert.equal(shade,0);
      if(shade>200)covered[c]++;
    }
  }
  assert.ok(covered[0]>covered[1]&&covered[1]>20);
  assert.throws(()=>unpack(furnishings().slice(0,-10)));
});

test('the brass rings wind a full turn on a tap and the telescope follows the mouse on its own axle',()=>{
  const room=new Group(),rail=new Group(),library=unpack(furnishings());
  const animate=furnish(room,rail,undefined,library);
  const sky=rail.getObjectByName('sky spindle'),tube=rail.getObjectByName('elevation spindle');
  const ring=library.models.armillary.find(group=>group.name==='sky');
  const axis=new Vector3(...ring.axis).normalize();
  const base=rail.children[1].getObjectByName('fixed');
  rail.updateMatrixWorld(true);
  const start=base.matrixWorld.clone();
  assert.equal(room.children.length,2);
  // Both lanterns draw from a single mesh. Lighting varies with position.
  assert.equal(room.children[0].children[0].geometry,room.children[1].children[0].geometry);
  animate(0,0,0,{age:0});
  const pivot=sky.position.clone(),initial=tube.quaternion.clone();
  let turn=0;
  for(let frame=1;frame<=60;frame++){
    const prior=sky.quaternion.clone(),time=frame/library.fps;
    animate(time,0,0,frame===14?{age:0}:null);
    turn+=prior.angleTo(sky.quaternion);
    const expected=prior.setFromAxisAngle(axis,sample(ring.cast,frame)+.23*Math.sin(.48*time));
    assert.ok(expected.angleTo(sky.quaternion)<1e-6);
    assert.deepEqual(sky.position,pivot);
  }
  assert.ok(turn>Math.PI*2&&turn<7);
  assert.ok(initial.angleTo(tube.quaternion)<1e-6);
  rail.updateMatrixWorld(true);
  assert.ok(base.matrixWorld.equals(start));
  animate(2,0,1,null);
  rail.updateMatrixWorld(true);
  assert.ok(initial.angleTo(tube.quaternion)>.08);
  assert.ok(base.matrixWorld.equals(start));
});

test('a desktop uses every backing pixel within the real GPU limits',()=>{
  assert.equal(backingScale(1720,907,2,[16384,16384],16384),2);
  assert.equal(backingScale(3440,1440,2,[16384,16384],16384),2);
  assert.equal(backingScale(3000,6000,2,[8192,7200],8192),1.2);
  assert.equal(backingScale(10000,5000,1,[16384,16384],8192),.8192);
  assert.equal(detailAt(22),0);assert.equal(detailAt(106),1);
  assert.ok(detailAt(36)>0&&detailAt(36)<detailAt(84));
});

test('a first mouse move gets consecutive display frames before the first click',async t=>{
  const a=fixture(t);window.devicePixelRatio=2;
  await a.events.visible(true);a.frame(100);
  assert.equal(a.sizes[0][2],2);
  for(let i=0;i<5;i++){
    const n=a.draws.length;
    a.events.pointermove({pointerType:'mouse',clientX:540+12*i,clientY:87});
    a.frame(108+8*i);
    assert.equal(a.draws.length,n+1);
    assert.ok(a.draws.at(-1)[1]>0&&a.draws.at(-1)[2]>0);
  }
});

test('the same depth-resolved galaxy fills in on approach, rotating dust and stars together',()=>{
  const raw=new Uint8Array(readFileSync(new URL('../hardware/xiao-wand-dashboard/spirals.bin',import.meta.url)));
  const geometryPair=decodeSpirals(raw.buffer);
  assert.throws(()=>decodeSpirals(raw.slice(0,-1).buffer));
  assert.equal(geometryPair.whorl.attributes.position.count,65536);
  const group=new Group(),paint=galaxy('spiral',.49,group,{geometry:geometryPair,maps:{}});
  const disc=group.children[0],cloud=disc.children.find(o=>o.isPoints);
  const geometry=cloud.geometry;
  const xyz=geometry.getAttribute('position');
  assert.ok(xyz.count>40000&&xyz.array.every(Number.isFinite));
  let high=false,low=false;
  for(let i=0;i<xyz.count;i++){
    high ||= xyz.getZ(i)>.1;low ||= xyz.getZ(i)<-.1;
  }
  assert.ok(high&&low);
  const seen=[];
  for(const size of [14,35,58,85,164]){
    paint(0,null,null,size);seen.push(geometry.drawRange.count);
    assert.equal(geometry.getAttribute('position'),xyz);
  }
  assert.ok(seen[0]>1000&&seen[0]<seen[1]&&seen[1]<seen[2]&&seen[2]<seen[3]);
  assert.equal(seen[3],xyz.count);assert.equal(seen[4],xyz.count);
  const before=disc.rotation.z;
  paint(2,null,null,140);assert.notEqual(disc.rotation.z,before);
  assert.equal(cloud.parent,disc.children[0].parent);
  paint(3,null,null,14);assert.equal(geometry.drawRange.count,seen[0]);
});

test('moving sun, eclipse and eye stay in the same frame as a tumbling planet',()=>{
  const [planet,sun,other]=['rings','sun','ocean'].map(kind=>universe().bodies.find(b=>b.kind===kind));
  const parent=new Group(),surface=new Group(),eye=new Vector3(0,0,8);
  parent.add(surface);
  const paint=celestial(planet.kind,planet.radius,surface,{});
  const globe=surface.children[0],u=globe.children[0].material.uniforms;
  assert.equal(globe.children[1].material.uniforms,u);
  for(const scale of [1,.67,.04]){
    surface.rotation.set(scale*.58,-scale,scale*.93);
    parent.rotation.z=-.48;parent.scale.setScalar(scale);
    sun.scale=scale;
    paint(2,planet,sun,76,other,eye);
    parent.updateMatrixWorld(true);
    const displaced=(point)=>point.clone().sub(planet.p);
    const delta=displaced(sun.p).normalize();
    assert.ok(u.light.value.clone().transformDirection(globe.matrixWorld).distanceTo(delta)<1e-6);
    assert.ok(u.eye.value.clone().applyMatrix4(globe.matrixWorld).distanceTo(displaced(eye))<1e-6);
    const obstacle=new Vector3().copy(u.blocker.value);
    assert.ok(obstacle.applyMatrix4(globe.matrixWorld).distanceTo(displaced(other.p))<1e-6);
    assert.equal(u.sunlight.value,scale);
    assert.ok(Number.isFinite(accretionRoll(surface.rotation)));
  }
  sun.phase=other.phase='gone';paint(3,planet,sun,85,other,eye);
  assert.equal(u.sunlight.value,0);assert.equal(u.blocker.value.w,0);
});

import {resonance,createBeam} from '../hardware/xiao-wand-dashboard/beam.mjs';
import {lensWindow} from '../hardware/xiao-wand-dashboard/lens.mjs';


test('the spatial beam follows only a real Latest selection and the Receiver’s current material',async t=>{
  const {button,send}=sky(),a=fixture(t,{control:button});
  const values={wandAnimations:true,pointerTrailVersion:0};
  const menu={key:'pointerTrailVersion',labels:Array(7).fill('older')};
  const snapshot={settings:{values,previews:{wandAnimations:menu}},usage:{trailElement:'nature',drag:true}};
  let samples=0;
  a.canvas.wandBeam=()=>{samples++;return snapshot;};
  await a.events.visible(true);a.frame(100);
  assert.equal(samples,0);
  send('pointerdown');
  let time=100;
  const read=()=>{a.frame(time+=16);return a.draws.at(-1)[4].trail;};
  assert.equal(read(),null); // Build 315 has its own Latest.
  menu.labels.push('new');
  for(const element of ['nature','electricity','fire','water']){
    snapshot.usage.trailElement=element;
    snapshot.usage.selection=false;
    assert.deepEqual(read(),{element,selection:false});
    snapshot.usage.selection=true;
    assert.deepEqual(read(),{element,selection:true});
  }
  snapshot.usage.trailElement='off';assert.equal(read(),null);
  snapshot.usage=null;assert.deepEqual(read(),{element:'electricity',selection:false});
  for(let version=1;version<=7;version++){values.pointerTrailVersion=version;assert.equal(read(),null);}
  values.pointerTrailVersion=0;values.wandAnimations=false;assert.equal(read(),null);
  values.wandAnimations=true;assert.equal(read().element,'electricity');
  const before=samples;
  a.media.matches=true;await a.events.change();
  a.frame(time+20);assert.equal(samples,before);assert.equal(a.active(),false);
});

test('the 3D beam bends with the path, holds both world anchors and reuses its geometry',()=>{
  const camera=new PerspectiveCamera(39,1.6,.12,60),scene=new Group();
  camera.position.set(.4,.3,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const source=new Vector3(1,-.8,3.5),target=new Vector3(-2,1,-1);
  const update=createBeam(scene,{compile(){}},camera);
  const [strands,contact]=scene.children,u=strands.material.uniforms;
  assert.equal(strands.visible,false);assert.equal(contact.visible,false);
  assert.equal(strands.material.depthTest,true);
  const geometry=strands.geometry;
  assert.ok(geometry.index.count<4000);
  const cast={age:0,fade:0,clientX:120,clientY:240,trail:{element:'electricity',selection:false}};
  const absorb=resonance();
  function draw(){
    update(cast,source,target,.19,camera,960,absorb(cast.age,'ocean',1,cast),.85);
    assert.equal(strands.geometry,geometry);
    if(!cast.trail)return;
    assert.ok(strands.visible&&contact.material.uniforms.spatial.value);
    assert.ok(u.spine.value[0].distanceTo(source)<1e-7);
    assert.ok(u.spine.value.at(-1).distanceTo(target)<1e-7);
    assert.ok(Math.abs(u.across.value.dot(u.around.value))<1e-7);
  }
  draw();assert.equal(u.motion.value,0);
  const cold=u.spine.value[6].clone();
  for(let i=1;i<=16;i++){
    cast.age=i/120;cast.clientX+=18;cast.clientY+=i<8?14:-14;draw();
  }
  assert.ok(u.motion.value>.45&&u.spine.value[6].distanceTo(cold)>.05);
  const bend=u.spine.value[6].clone();
  assert.ok(Math.abs(bend.z-cold.z)>1e-5,'a world-space bend has depth');
  for(const [i,element] of ['electricity','fire','nature','water'].entries()){
    cast.trail={element,selection:true};cast.age+=.01;draw();
    assert.equal(u.element.value,i);assert.equal(u.selection.value,1);
  }
  for(let i=0;i<60;i++){cast.age+=1/120;target.z+=.01;draw();}
  assert.ok(u.motion.value<.001,'the object cannot charge the motion effect by itself');
  cast.fade=.6;draw();assert.equal(u.fade.value,.6);
  cast.trail=null;draw();assert.ok(!strands.visible&&contact.visible&&!contact.material.uniforms.spatial.value);
  update(null,source,target,.19,camera,960,null);
  assert.ok(!strands.visible&&!contact.visible);
});

test('a change of target blends the two colours and reverses the winding without a jump',()=>{
  const absorb=resonance();
  for(let i=0;i<=60;i++)absorb(i/60,'spiral',1,null);
  const blue=absorb(1,'spiral',1,null),start=blue.a.clone();
  assert.ok(start.b>start.r&&blue.twist>0);
  const cast={age:0,fade:0};
  const strike=absorb(1,'void',1,cast);
  assert.ok(strike.a.equals(start)&&strike.power>=1);
  for(let i=1;i<60;i++){cast.age=i/60;absorb(1+cast.age,'void',1,cast);}
  const changed=absorb(2,'void',1,cast);
  assert.ok(changed.a.r>changed.a.b&&changed.twist<0&&changed.b.b>changed.b.r);
  assert.ok(absorb(2.1,'sun',0,null).power<changed.power);
});

test('wrist stays fixed on screen as the keys pivot and the tip follows the hand',()=>{
  const view=new PerspectiveCamera(39,1.6,.12,60);
  const model=new Group(),frame=new Group(),pose=fitGrip(frame,model);
  let last;
  for(const x of [-1,0,1]){
    view.position.set(x*.23,0,8);view.lookAt(0,0,0);view.updateMatrixWorld();
    const point=new Vector3();
    pose(view,x,.4,point);
    const grip=model.localToWorld(new Vector3(0,84,0)).project(view);
    assert.ok(Math.abs(grip.x-.78/1.6)<1e-6&&Math.abs(grip.y+.68)<1e-6);
    const tip=model.localToWorld(new Vector3(0,250,0));
    assert.ok(Math.abs(tip.distanceTo(point)-.08)<1e-6);
    const idle=model.quaternion.clone(),active=new Vector3();
    pose(view,x,.4,active,0,{x:.8,startX:.3,fade:0,age:.12});
    assert.ok(idle.angleTo(model.quaternion)>.4);
    assert.ok(Math.abs(model.localToWorld(new Vector3(0,250,0)).distanceTo(active)-.08)<1e-6);
    pose(view,x,.4,active);
    assert.ok(idle.angleTo(model.quaternion)<1e-6 && active.distanceTo(point)<1e-6);
    const screen=point.project(view);
    if(last)assert.ok(screen.x>last.x);
    last=screen;
  }
});

test('the moving lens reads only the available sky even at a clipped edge',()=>{
  for(const cx of [-40,0,341,643])for(const cy of [12,88,540])for(const radius of [1,30,160]){
    const {x,y,w,h}=lensWindow(cx,cy,radius,640,480);
    assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=640&&y+h<=480);
    if(cx>0&&cx<640)assert.ok(x<=cx&&x+w>=cx);
  }
});

test('an impacting galaxy splits along the contact normal, drifts apart and reforms',()=>{
  const sim=universe(),aim=new Vector3();
  const a=sim.bodies.find(b=>b.kind==='spiral'),b=sim.bodies.find(b=>b.kind==='whorl');
  a.p.set(-.44,0,0);b.p.set(.44,0,0);a.v.set(3,0,0);b.v.set(-3,0,0);
  sim.update(1/120,aim,null,1);
  assert.equal(b.phase,'gone');assert.equal(a.phase,'orbit');
  assert.ok(b.breakup.axis.x>.99&&b.breakup.velocity.x>0&&b.breakup.energy>.7);
  for(let i=0;i<11;i++)sim.update(.1,aim,null,1);
  assert.equal(b.phase,'gone');
  for(let i=0;i<3;i++)sim.update(.1,aim,null,1);
  assert.equal(b.phase,'arriving');assert.equal(b.breakup,null);
});

test('visible idle frames continue, but offscreen and reduced motion stop them',async t=>{
  const {button}=sky(),a=fixture(t,{control:button});
  await a.events.visible(true);a.frame(100);
  for(let now=160;now<1400;now+=60)a.frame(now);
  assert.ok(!a.nap()&&a.active());
  for(let i=0;i<20;i++)a.frame(1460+i*70);
  assert.ok(a.draws.at(-1)[0]>2&&a.active());
  await a.events.visible(false);assert.equal(a.nap(),null);assert.ok(!a.active());
  const before=a.draws.at(-1)[0];
  await a.events.visible(true);a.frame(100000);
  assert.equal(a.draws.at(-1)[0],before);assert.ok(a.active());
  a.media.matches=true;await a.events.change();
  assert.equal(a.nap(),null);assert.ok(!a.active());
});

test('Reduce Motion hides the live sky even if the display notices first',async t=>{
  const a=fixture(t);
  await a.events.visible(true);a.frame(100);
  assert.ok(a.active()&&a.lit());
  a.media.matches=true;
  a.frame(130);
  assert.ok(!a.active()&&!a.lit());
  await a.events.change();
  a.media.matches=false;
  await a.events.change();a.frame(160);
  assert.ok(a.active()&&a.lit());
  assert.equal(a.loads(),1);
});

import {tidalStream,advanceTide,intersectsTide} from '../hardware/xiao-wand-dashboard/tides.mjs';

test('a direct infall stretches the near limb, compresses across and never invents angular momentum',()=>{
  const hole={p:new Vector3(),v:new Vector3()};
  const earth={p:new Vector3(1.48,0,0),v:new Vector3(-.79,0,0),radius:.38};
  const fall=tidalStream(earth,hole);
  const near=fall.slices[0],far=fall.slices.at(-1);
  for(let i=0;i<60;i++)advanceTide(fall,1/120,.33);
  assert.ok(far.p.x-near.p.x>3.8*earth.radius);
  assert.ok(near.width<fall.centre.width&&fall.centre.width<far.width);
  assert.ok(near.v.x<far.v.x);
  for(let i=0;i<640;i++){
    advanceTide(fall,1/120,.33);
    for(const s of fall.slices)assert.ok(s.p.y===0&&s.p.z===0&&s.p.x>=0);
    if(fall.centre.spent)assert.ok(near.spent);
    if(far.spent)assert.ok(fall.centre.spent);
  }
  assert.equal(fall.consumed,fall.slices.length);
});

test('incoming momentum chooses the side of the arc and a fast grazing orbit can escape',()=>{
  assert.ok(intersectsTide(1.42,-1,1,.38,.33));
  assert.ok(!intersectsTide(1.42,-.1,6,.38,.33));
  assert.ok(!intersectsTide(1.42,1,1,.38,.33));
  const sweep=y=>{
    const stream=tidalStream({p:new Vector3(1.48,0,0),v:new Vector3(-.79,y,0),radius:.38},
      {p:new Vector3(),v:new Vector3()});
    for(let i=0;i<100;i++)advanceTide(stream,1/120,.33);
    return stream.centre.p;
  };
  const left=sweep(-.58),right=sweep(.58);
  assert.ok(left.y<-.2&&right.y>.2);
  assert.equal(left.y,-right.y);assert.equal(left.x,right.x);
});

test('casting into empty sky stays free, then contact fades in and survives release without a snap',()=>{
  const sim=universe(),rings=sim.bodies[1],hold={held:true},sky=rings.p.clone().set(0,-2.7,0);
  assert.equal(sim.update(.03,sky,hold,1),null);
  assert.equal(sim.caught,null);assert.equal(sim.grip,0);
  const here=rings.p.clone();
  sim.update(.01,here,hold,1);
  assert.equal(sim.caught,rings);assert.ok(sim.grip<.01);
  for(let i=0;i<3;i++)sim.update(.08,here,hold,1);
  assert.ok(sim.grip>.25&&sim.grip<.5);
  for(let i=0;i<5;i++)sim.update(.08,here,hold,1);
  assert.equal(sim.grip,1);
  sim.update(.01,sky,hold,1);assert.equal(sim.caught,rings);
  hold.held=false;
  assert.equal(sim.update(.01,sky,hold,1),rings);
  assert.equal(sim.grip,1);assert.equal(sim.caught,null);
  sim.update(.01,sky,null,1);assert.equal(sim.grip,0);
});

test('a held free beam can meet an arrival and keep it past the ordinary departure',()=>{
  const sim=universe(),guest=sim.bodies.at(-1),hold={held:true},aim=guest.p.clone().set(0,-2.98,0);
  for(let i=0;i<195;i++)sim.update(1/60,aim,hold,1);
  assert.equal(sim.caught,null);assert.equal(guest.phase,'orbit');
  aim.copy(guest.p);
  for(let i=0;i<505;i++)sim.update(1/60,aim,hold,1);
  assert.equal(sim.caught,guest);assert.equal(guest.kind,'station');assert.equal(guest.scale,1);
  const seen=new Set();
  for(let i=0;i<60*265;i++){
    sim.update(1/60,aim,null,1);
    if(guest.phase==='orbit')seen.add(guest.kind);
  }
  assert.deepEqual([...seen],visiting);
});

test('each visiting Blender model has its own bounded mesh and valid indices',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {decodeVisitors}=await import('../hardware/xiao-wand-dashboard/visitors.mjs');
  const file=await readFile(new URL('../hardware/xiao-wand-dashboard/visitors.bin',import.meta.url));
  const data=file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
  const decoded=decodeVisitors(data);
  assert.deepEqual(Object.keys(decoded),visiting);
  for(const g of Object.values(decoded)){
    const a=g.attributes.ambient;
    assert.ok(a.normalized&&a.count===g.attributes.position.count);
    assert.ok(a.array.some(x=>x<245)&&a.array.some(x=>x===255));
    assert.ok(g.index.count>3000&&g.index.count%3===0);
    assert.ok(g.attributes.position.array.every(v=>Math.abs(v)<=1));
    assert.equal(g.attributes.position.count,g.attributes.normal.count);
  }
  assert.throws(()=>decodeVisitors(data.slice(0,-1)));
  new Uint8Array(data)[4]^=1;assert.throws(()=>decodeVisitors(data),/Mismatched/);
  new DataView(data).setUint32(0,0);assert.throws(()=>decodeVisitors(data));
});

test('the full portal fills the width while aim tracks the intermediate camera',()=>{
  for(const aspect of [1.25,16/9,2.33,3.4]){
    let h=halfHeight(1,aspect,1,0);
    for(let i=1;i<=60;i++){
      const next=halfHeight(1,aspect,1,i/60);
      assert.ok(next<=h);h=next;
      const point=aimPoint(.2,.1,1,undefined,aspect,1,i/60);
      assert.ok(aimPoint(.99,.99,1,undefined,aspect,1,i/60).length()<=3.110001);
      assert.ok(Math.abs(point.x-.2*h*aspect)<1e-6&&Math.abs(point.y-.1*h)<1e-6);
    }
    assert.ok(Math.abs(h*aspect-3.78)<1e-6);
  }
});

test('the sky eases to a steady drift at any refresh rate and picks up speed in a fraction of a second',()=>{
  for(const hz of [10,30,60,120,144]){
    const clock=skyClock();
    let previous=clock(0,false,false);
    for(let i=0;i<40*hz;i++){
      const next=clock(1/hz,true,false);
      assert.ok(next.speed<=previous.speed&&next.speed>=1/30);
      assert.ok(next.seconds>previous.seconds);
      previous=next;
    }
    assert.ok(Math.abs(previous.seconds-(40/30+29/30*2.8))<.00001);
    assert.deepEqual(clock(0,true,false),previous);
    assert.ok(clock(.25,false,false).seconds-previous.seconds<.009);
    assert.ok(clock(.08,false,false).speed>.75);
    assert.ok(clock(.08,false,false).speed>.95);
    assert.equal(clock(.1,true,true).speed,1/60);
  }
});

test('deep idle requests four new poses a second and a press cancels the wait',async t=>{
  const {button,send}=sky(),a=fixture(t,{control:button});
  await a.events.visible(true);a.frame(100);send('pointerdown');send('pointerup');
  let now=100;
  while(now<34400){
    const delay=a.nap()?.ms;
    if(delay)a.nap().fn();
    now+=delay?delay+8:1000/60;
    a.frame(now);
  }
  assert.equal(a.draws.at(-1)[7],1);
  const before=a.draws.at(-1)[0];
  for(let i=0;i<16;i++){
    assert.ok(Math.abs(a.nap().ms-242)<.4);
    a.nap().fn();a.frame(now+=250);
  }
  assert.ok(Math.abs(a.draws.at(-1)[0]-before-4/30)<.001);
  send('pointerdown');assert.ok(a.active()&&!a.nap());a.frame(now+108);
  assert.equal(a.draws.at(-1)[4].age,0);assert.equal(a.draws.at(-1)[7],1);
  assert.ok(a.active()&&!a.nap());
});

test('two reusable views blend only the visible header and release both layers on wake',t=>{
  const live=new Set(),copies=[],fades=[];
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'document',prior);else delete globalThis.document;});
  globalThis.document={createElement:()=>({
    style:{},setAttribute(){},getContext:()=>({drawImage(...args){copies.push(args);}}),
    animate(keys,config){
      const fade={element:this,keys,config,cancel(){this.cancelled=true;}};
      fades.push(fade);return fade;
    },
    remove(){live.delete(this);}
  })};
  const canvas={width:2400,height:1440,clientHeight:720,animate(){},parentElement:{append:v=>live.add(v)}};
  const layers=idleFrames(canvas);
  for(let i=0;i<5;i++)layers.save(300,250);
  assert.equal(live.size,2);assert.equal(copies.length,5);
  assert.deepEqual(copies[0],[canvas,0,0,2400,600,0,0,2400,600]);
  assert.equal(fades.length,4);assert.equal(fades[0].element,fades[2].element);
  assert.notEqual(fades[0].element,fades[1].element);
  assert.deepEqual(fades[3].keys,[{opacity:1},{opacity:0}]);
  assert.deepEqual(fades[3].config,{duration:250,easing:'linear'});
  layers.save(100,250);assert.ok(fades.every(v=>v.cancelled));
  assert.equal(live.size,1);layers.clear();assert.equal(live.size,0);
});

import {flightAt,waypoint,courseCount} from '../hardware/xiao-wand-dashboard/flights.mjs';
import {skyEvents,phenomena} from '../hardware/xiao-wand-dashboard/phenomena.mjs';
import {encounter,sunCamera} from '../hardware/xiao-wand-dashboard/visitors.mjs';

test('the moon holds low power through hover and restores play on demand without a stray cast',async t=>{
  const {button,send}=sky();
  const idle={hidden:true,dataset:{},contains:target=>target===idle,
    addEventListener(name,fn){this[name]=fn;},setAttribute(k,v){this[k]=v;}};
  const a=fixture(t,{control:button,idle});
  await a.events.visible(true);a.frame(100);
  assert.equal(idle.dataset.mode,'active');assert.equal(idle.hidden,false);
  idle.click();a.frame(190);
  assert.equal(idle['aria-pressed'],'true');assert.match(idle['aria-label'],/wake/);
  assert.equal(a.draws.at(-1)[4],null);
  const pause=a.nap();assert.ok(pause.ms>=490);
  a.events.pointermove({pointerType:'mouse',clientX:140,clientY:64});
  assert.equal(a.nap(),pause);
  pause.fn();a.frame(330);assert.equal(idle.dataset.mode,'held');
  await a.events.visible(false);assert.ok(idle.hidden&&!a.nap());
  await a.events.visible(true);a.frame(448);assert.ok(!idle.hidden&&a.nap());
  idle.click();a.frame(532);assert.equal(idle['aria-pressed'],'false');
  idle.click();a.frame(648);assert.ok(a.nap());
  send('pointerdown');a.frame(657);assert.equal(idle.dataset.mode,'active');
  assert.equal(a.draws.at(-1)[4].age,0);
  assert.equal(idle['aria-pressed'],'false');
  a.media.matches=true;await a.events.change();assert.ok(idle.hidden);
});

test('the visitor cycle reaches every trajectory with every hull, and paths differ in space',()=>{
  const pairs=new Set(),paths=new Set(),n=visiting.length;
  for(let i=0;i<n*courseCount;i++){
    const {ship,course,side}=flightAt(i,n);
    pairs.add(ship+'/'+course);
    const p=aimPoint(0,0,1),points=[];
    for(let t=0;t<=10;t++){
      waypoint(course,t/10,p,side);
      assert.ok(p.length()<3.6);
      points.push(...p.toArray());
    }
    paths.add(points.join());
  }
  assert.equal(pairs.size,304);assert.equal(paths.size,16);
  assert.deepEqual(flightAt(pairs.size,n),flightAt(0,n));
});

import {entranceAt,jumpLight} from '../hardware/xiao-wand-dashboard/arrivals.mjs';

test('every hull on every route can use all five entrances without repeating one back to back',()=>{
  const combinations=new Set(),n=visiting.length;
  for(let pass=0;pass<n*courseCount*5;pass++){
    const {ship,course}=flightAt(pass,n);
    const {mode}=entranceAt(pass);
    assert.notEqual(mode,entranceAt(pass+1).mode);
    combinations.add(ship+'/'+course+'/'+mode);
  }
  assert.equal(combinations.size,1520);
});

test('each visitor rejoins the playable sky at its actual destination and exit velocity',()=>{
  const aim=new Vector3(),starts=new Set();
  for(const height of [1.26,2.1,4]){
    for(let pass=0;pass<10;pass++){
      const sim=universe(pass),ship=sim.bodies.at(-1);
      for(let i=0;i<324;i++)sim.update(1/120,aim,null,1,null,height);
      for(let i=0;i<160&&ship.phase!=='orbit';i++){
        sim.update(1/120,aim,null,1,null,height);
        assert.equal(sim.nearest(ship.p)===ship,ship.phase==='orbit');
        assert.ok(ship.scale>=0&&ship.scale<=1&&ship.p.length()<16);
      }
      const {start,end,velocity,mode}=ship.approach;
      starts.add(mode);
      assert.equal(ship.phase,'orbit');
      assert.ok(ship.p.equals(end)&&ship.v.equals(velocity)&&ship.scale===1);
      assert.ok(Math.abs(end.y)<height&&end.length()<2.55);
      assert.ok(start.distanceTo(end)>1);
      assert.equal(ship.v.length()===0,mode==='jump');
    }
  }
  assert.equal(starts.size,5);
});

test('jump stops at the same place at idle and display rates and leaves the hull catchable',()=>{
  const aim=new Vector3(),space=new Group(),paint=jumpLight(space);
  const light=space.children[0];
  const stops=[];
  for(const rate of [10,30,60,120]){
    const sim=universe(),ship=sim.bodies.at(-1);
    paint(ship);assert.equal(light.visible,false);
    for(let i=0;i<rate*3;i++)sim.update(1/rate,aim,null,1);
    paint(ship);
    assert.equal(light.visible,true);
    assert.equal(ship.phase,'arriving');
    assert.ok(ship.p.z< -3);
    for(let i=0;i<rate*.2;i++)sim.update(1/rate,aim,null,1);
    assert.equal(ship.phase,'orbit');
    stops.push(ship.p.clone());
    assert.ok(ship.v.length()<.12);
    paint(ship);assert.equal(light.visible,true);
    const hold={held:true};
    for(let i=0;i<rate;i++)sim.update(1/rate,ship.p.clone(),hold,1);
    assert.equal(sim.caught,ship);
    paint(ship);assert.equal(light.visible,false);
    assert.equal(space.children.length,1);
  }
  for(const position of stops)assert.ok(stops[0].distanceTo(position)<1e-8);
});

test('the ambient cycle visits twenty events and gestures take priority only once per hold',()=>{
  const aim={x:0,y:0},events=skyEvents(),codes=new Set();
  for(let i=1;i<=20;i++)codes.add(events(i*10,null,aim,'sky').code);
  assert.equal(codes.size,phenomena.length);
  for(const s of [1,-1]){
    const cast={held:true,age:0},get=skyEvents();
    const hits=[];
    for(let i=0;i<=60;i++){
      const angle=i*.128;
      cast.age=i/60;
      const e=get(i/60,cast,{x:Math.cos(angle),y:s*Math.sin(angle)},'sky');
      if(e)hits.push(e.code);
    }
    assert.deepEqual(hits,[s===1?19:15]);
  }
  const cast={held:true,age:0},get=skyEvents();
  for(let i=0;i<4;i++)assert.equal(get(i/10,cast,{x:(i%2)*2,y:0},'ocean'),null);
  assert.equal(get(.4,cast,aim,'ocean').code,12);
  assert.equal(get(3,{held:true,age:2.3},aim,'ocean').code,4);
  assert.equal(get(4,{held:true,age:3.1},aim,'void').code,16);
});

test('the shadow view follows the local sun, skips a dark sun and restores the original target',()=>{
  const original={},group=new Group(),root=new Group();root.add(group);
  const sim=universe(),sun=sim.bodies[3],body=sim.bodies.at(-1);
  body.phase='orbit';body.scale=1;body.p.set(0,0,0);
  let current=original,draws=0;
  const shadow=sunCamera({getRenderTarget:()=>current,setRenderTarget:t=>current=t,clearDepth(){},
    render(scene,camera){draws++;assert.ok(camera.near>0);assert.notEqual(current,original);}},null);
  const update=encounter(group,body.radius,{station:new BufferGeometry()},shadow,sim.bodies);
  const tick=()=>update(0,body,sun,130,null,new Vector3(0,0,8));
  sun.p.set(-1,2,1);tick();
  const first=shadow.matrix.clone();assert.equal(current,original);
  sun.p.x=1;tick();assert.ok(!shadow.matrix.equals(first));assert.equal(current,original);
  sun.scale=0;tick();assert.equal(draws,2);
  assert.equal(shadow.draw(new BufferGeometry(),new Vector3()),false);
  shadow.dispose();
});

test('Debug assembly changes only the intended finishes and keeps a single indexed mesh',async()=>{
 const {debugFinish,withLoom}=await import('../hardware/xiao-wand-dashboard/assembly.mjs');
 assert.equal(debugFinish(0xe5dbc9),0x17191f);
 for(const printed of [0x9d4139,0xd78845,0x68ac89,0x29a5b7])assert.equal(debugFinish(printed),0xe9ab36);
 for(const finish of [0x111111,0x131313,0x999999])assert.equal(debugFinish(finish),finish);
 const mesh=withLoom({index:new Uint32Array([0,1,2]),positions:new Float32Array(9),colour:new Float32Array(9)});
 assert.equal(mesh.positions.length,mesh.colour.length);
 assert.equal(mesh.positions.length,9+3*49*9*3);
 assert.deepEqual([...mesh.index.slice(0,3)],[0,1,2]);
 assert.ok(mesh.index.slice(3).every(i=>i>=3 && i<mesh.positions.length/3));
 assert.ok(mesh.positions.every(Number.isFinite));
});

import {nebula} from '../hardware/xiao-wand-dashboard/cosmos.mjs';

test('a nebula is a moving body that reacts to the beam without rebuilding its particles',()=>{
  const sim=universe(0,3),cloud=sim.bodies.find(b=>b.kind==='cloud');
  const surface=new Group();new Group().add(surface);
  const update=nebula(cloud.radius,surface,()=>.31,sim.bodies);
  const points=surface.children[0].children[0],{geometry}=points,u=points.material.uniforms;
  update(1,cloud,null,100,null,null,new Vector3(),0);
  const small=u.share.value;
  assert.equal(u.touch.value.w,0);
  update(2,cloud,null,700,null,null,new Vector3(),1);
  assert.ok(u.share.value>small && u.touch.value.w>0);
  assert.equal(surface.children[0].children[0].geometry,geometry);
});

test('seeded skies vary, and both spinning holes pass through one visible collision',()=>{
  const sim=universe(0,3),aim=new Vector3(),axis={...sim.wells[0].axis};
  const layout=s=>s.bodies.map(b=>[b.kind,b.radius,...b.p.toArray()]);
  assert.deepEqual(layout(sim),layout(universe(0,3)));
  assert.notDeepEqual(layout(sim),layout(universe(0,4)));
  assert.equal(sim.wells.length,2);
  let spiral=false,burst=false;
  for(let i=0;i<540;i++){
    sim.update(.05,aim,false,1);
    if(sim.merger)spiral=true;
    if(sim.flares.some(f=>f.type==='merger'))burst=true;
    assert.ok(sim.bodies.every(b=>b.p.toArray().every(Number.isFinite)));
  }
  assert.ok(spiral && burst && !sim.merger);
  assert.ok(Math.abs(axis.roll-sim.wells[0].axis.roll)>.001 && axis.tilt!==sim.wells[0].axis.tilt);
});
