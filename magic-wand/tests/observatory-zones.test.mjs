import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom,tour,collapseClock} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones,destinations,outside} from '../hardware/xiao-wand-dashboard/zones.mjs';

function camera(){
  const lens=new T.PerspectiveCamera(40,1.875,.12,60);
  lens.position.set(.21,.1,8);
  lens.lookAt(0,0,0);
  lens.updateMatrixWorld();
  return lens;
}

test('the original universe starts a loop of twenty distinct zones',async()=>{
  const trip=tour();
  assert.equal(trip.current,0);
  assert.equal(trip.room,null);
  assert.equal(zones.length,20);
  assert.equal(new Set(zones.map(z=>z.title)).size,20);
  assert.equal(new Set(zones.map(z=>z.hint)).size,20);
  const actions=[...zones,...outerStops].map(z=>z.playHint);
  assert.equal(new Set(actions).size,31);
  assert.ok(actions.every(action=>action&&action.length<=80));
  assert(!zones[0].load);
  const worlds=new Set();
  for(const zone of zones.slice(1)){
    const {create}=await zone.load();
    assert.equal(typeof create,'function',zone.title);
    worlds.add(create);
  }
  assert.equal(worlds.size,19);
});

// A single invalid tip on a mineral shelf made the whole mesh's bounding
// sphere invalid. Check the actual vertices, including after a drag. — GPT-6.3 Astra
test('the Wand can touch, drag and release in every world without invalid geometry',async()=>{
  const trip=tour(),lens=camera();
  for(let index=1;index<destinations.length;index++){
    assert(await trip.visit(index));
    const {room}=trip;
    const gesture={x:.4,y:.6,startX:.4,startY:.6,held:true,age:0,fade:0};
    const name=destinations[index].title;
    for(let tick=0;tick<45;tick++){
      const time=tick/24;
      gesture.age=time;gesture.held=tick<28;
      if(gesture.held)gesture.x=.4+tick/60;
      const {target}=room.update(time,0,0,tick<36?gesture:null,2,lens);
      assert(Number.isFinite(target.lengthSq()),name);
    }
    const seen=new Set();
    room.scene.updateMatrixWorld();
    room.scene.traverse(node=>{
      assert(node.matrixWorld.elements.every(Number.isFinite),name);
      if(node.instanceMatrix)assert(node.instanceMatrix.array.every(Number.isFinite),name);
      if(!node.geometry||seen.has(node.geometry))return;
      seen.add(node.geometry);
      for(const [key,attribute] of Object.entries(node.geometry.attributes)){
        assert(attribute.array.every(Number.isFinite),name+' '+key);
      }
    });
    assert(seen.size>0,name);
  }
  trip.dispose();
});

test('a late download cannot replace a more recent choice, even after returning to space',async()=>{
  const events=[];
  const zone=(title,load)=>({title,load,accent:'#f1ce78'});
  const prepare=id=>({create(){
    events.push('start '+id);
    return {update(){},dispose(){events.push('stop '+id);}};
  }});
  let complete;
  const trip=tour([{},zone('a',()=>new Promise(resolve=>complete=resolve)),
    zone('b',async()=>prepare('b')),zone('c',async()=>prepare('c')),
    zone('error',async()=>{throw Error('download failed');})]);
  const first=trip.visit(1);
  assert(await trip.visit(2));
  complete(prepare('a'));
  assert.equal(await first,false);
  assert.equal(trip.current,2);
  const current=trip.room;
  await assert.rejects(trip.visit(4),/download failed/);
  assert.equal(trip.room,current);
  assert.equal(await trip.visit(99),false);
  assert(await trip.visit(3));
  const next=trip.visit(1);
  assert(await trip.visit(0));
  complete(prepare('a'));
  assert.equal(await next,false);
  assert.equal(trip.room,null);
  const last=trip.visit(1);
  trip.dispose();
  complete(prepare('a'));
  assert.equal(await last,false);
  assert.equal(await trip.visit(3),false);
  assert.deepEqual(events,['start b','start c','stop b','stop c']);
});

test('a second click skips an intermediate world while the GPU is preparing the first',async()=>{
  const events=[];
  let finish;
  const ready=new Promise(resolve=>{finish=resolve;});
  const places=[{},...[1,2,3].map(i=>({
    ...zones[i],load:async()=>({create(){
      events.push('start '+i);
      return {update(){},dispose(){events.push('stop '+i);}};
    }})
  }))];
  const trip=tour(places,()=>ready);
  const first=trip.visit(1);
  await Promise.resolve();
  const middle=trip.visit(2);
  await Promise.resolve();
  const last=trip.visit(3);
  assert.equal(trip.current,0);
  assert.deepEqual(events,['start 1']);
  finish();
  assert.deepEqual(await Promise.all([first,middle,last]),[false,false,true]);
  assert.equal(trip.current,3);
  trip.dispose();
  assert.deepEqual(events,['start 1','stop 1','start 3','stop 3']);
});

test('switching the extra moves during compilation preserves the destination and frees the stale scene',async()=>{
  const history=[];
  let finish;
  const compiling=new Promise(resolve=>{finish=resolve;});
  const places=[{},...[1,2].map(i=>({
    ...zones[i],load:async()=>({create({zonePlay}){
      const tag=i+':'+zonePlay;
      history.push('made '+tag);
      return {update(){},dispose(){history.push('freed '+tag);}};
    }})
  }))];
  const trip=tour(places,()=>compiling);
  const arrival=trip.visit(1);
  await Promise.resolve();
  const change=trip.setZonePlay(false);
  finish();
  assert.equal(await arrival,true);
  await change;
  assert.equal(trip.current,1);
  assert.equal(trip.zonePlay,false);
  assert.deepEqual(history,['made 1:true','freed 1:true','made 1:false']);
  const old=trip.room;
  await trip.setZonePlay(false);
  assert.equal(trip.room,old);
  const fast=trip.setZonePlay(true);
  const next=trip.visit(2);
  await Promise.all([fast,next]);
  assert.equal(trip.current,2);
  assert.equal(trip.zonePlay,true);
  trip.dispose();
  assert.equal(await trip.setZonePlay(false),false);
  assert.deepEqual(history.slice(3),['made 2:true','freed 1:false','freed 2:true']);
});

test('a tap has both edges, a drag releases once and afterglow cannot hold a world',()=>{
  const lens=camera(),events=[];
  const room=createRoom(zones[1],()=>({update(frame){
    const {pressed,released,down,dt,aim,x,y}=frame;
    const hit=aim.clone().project(lens);
    assert(Math.abs(hit.x-x)<1e-6&&Math.abs(hit.y-y)<1e-6);
    assert.equal(aim.z,0);
    events.push([pressed,down,released,x,y,dt]);
  }}));
  const tap={x:.75,y:.25,age:0,held:false};
  const press={x:.25,y:.75,age:0,held:true};
  function move(now,cast){room.update(now,0,0,cast,2,lens);}
  move(1,tap);
  tap.age=.01;move(1.2,tap);
  move(2,press);
  press.age=.25;press.x=.5;move(2.25,press);
  press.held=false;move(2.5,press);
  move(3,press);
  move(4,null);
  assert.deepEqual(events,[
    [true,false,true,.5,-.5,0],
    [false,false,false,0,0,.05],
    [true,true,false,-.5,.5,.05],
    [false,true,false,0,.5,.05],
    [false,false,true,0,.5,.05],
    [false,false,false,0,0,.05],
    [false,false,false,0,0,.05]
  ]);
  room.dispose();
});

test('leaving releases shared resources once, including maps and instances',()=>{
  const drops=new Map();
  function watch(resource){
    drops.set(resource,0);
    resource.addEventListener('dispose',()=>drops.set(resource,drops.get(resource)+1));
    return resource;
  }
  function setup({scene,glow}){
    const light=glow(0xeef6ff,1);
    watch(light.material.map);
    const geometry=watch(new T.BoxGeometry());
    const map=watch(new T.Texture());
    const material=watch(new T.ShaderMaterial({uniforms:{lights:{value:[map,map]}}}));
    scene.add(watch(new T.InstancedMesh(geometry,material,2)),new T.Mesh(geometry,material),light,glow(0xffffff,1));
    return {update(){}};
  }
  const room=createRoom(zones[1],setup);
  room.dispose();
  room.dispose();
  assert.equal(room.scene.children.length,0);
  assert.deepEqual([...drops.values()],[1,1,1,1,1]);
  drops.clear();
  assert.throws(()=>createRoom(zones[1],props=>{setup(props);throw Error('incomplete');}),/incomplete/);
  assert.deepEqual([...drops.values()],[1,1,1,1,1]);
});

test('only one still hold anywhere in the original sky can reach the white room',()=>{
  for(const rate of [24,60,120]){
    const clock=collapseClock();
    let time=0,trips=0;
    const cast={x:.23,y:.62,held:true};
    function run(seconds,contact,move=()=>{},away=false){
      let peak=0;
      for(let tick=0;tick<seconds*rate;tick++){
        move();
        const progress=clock(time+=1/rate,contact,away);
        if(progress===1)trips++;
        peak=Math.max(peak,progress);
      }
      return peak;
    }
    assert.equal(run(12,null),0);
    // No well or collision data enters the trip clock. Repeated throws,
    // feeding a hole and movement between display frames cannot add up.
    for(let i=0;i<6;i++){
      assert.equal(run(.75,{...cast}),0);
      run(.35,null);
    }
    assert.equal(run(11,cast,()=>{cast.x=.42+.16*Math.sin(time*2);}),0);
    assert.equal(run(.85,cast),0);
    assert.equal(run(14,cast,()=>{cast.moves=(cast.moves||0)+1;}),0);
    assert(run(9.6,cast)>.90);
    cast.held=false;
    assert.equal(run(5,cast),0,'even a nearly finished seam stops at release');
    assert.equal(trips,0);
    const still={...cast,held:true,moves:0};
    assert.equal(run(12,still),1);
    assert.equal(trips,1);
    run(2,still,()=>{},true);
    assert.equal(run(10,null),0);
    assert.equal(trips,1);
  }
});

import {portalCast} from '../hardware/xiao-wand-dashboard/backdrop.mjs';
import {outerStops,zoneNavigation} from '../hardware/xiao-wand-dashboard/zone-nav.mjs';
import {ascent} from '../hardware/xiao-wand-dashboard/outer-levels.mjs';

test('screen slop ignores the sky growing under the pointer, but remembers even an out-and-back',()=>{
  for(const [pointerType,slop] of [['mouse',6],['touch',12]]){
    let height=200;
    const handlers={};
    const button={addEventListener(name,fn){handlers[name]=fn;},setPointerCapture(){},
      hasPointerCapture:()=>true,releasePointerCapture(){}};
    const room={getBoundingClientRect:()=>({left:0,top:0,width:900,height})};
    const beam=portalCast(button,room,()=>true,()=>{});
    const event={pointerType,button:0,buttons:1,pointerId:7,clientX:460,clientY:125};
    handlers.pointerdown(event);
    const active=beam.sample(0),initial=active.y;
    const climb=ascent();
    for(let tick=0;tick<400;tick++){
      height++;
      handlers.pointermove({...event,clientX:event.clientX+Math.sin(tick)*slop});
      climb.update(beam.sample(16*tick),1/60);
    }
    assert.notEqual(active.y,initial);
    assert.equal(active.moves,0);
    handlers.pointermove({...event,getCoalescedEvents:()=>[{...event,clientX:event.clientX+slop+1}]});
    assert.equal(active.moves,2);
    for(let i=0;i<90;i++)climb.update(active,1/60);
    assert.equal(climb.stage,'white','no late arrival after a short pause');
    handlers.pointerdown({...event,pointerId:8,isPrimary:false});
    for(let i=0;i<600;i++)climb.update(active,1/60);
    assert.equal(climb.stage,'white');
    handlers.pointerup(event);
    assert(!beam.sample(8600).held);
    assert.equal(beam.sample(9200),null);
  }
});

test('the full continuous hold visits every stop in order, then rests with the beings',()=>{
  for(const rate of [24,60,120]){
    const path=ascent(),cast={held:true,x:.72,y:.66};
    const seen=[path.stage];
    let t=0;
    for(let i=0;i<55*rate;i++){
      t=path.update(cast,1/rate);
      if(seen.at(-1)!==path.stage)seen.push(path.stage);
    }
    assert.deepEqual(seen,['white','rainbow','4d','5d','6d','7d','8d','9d','10d','11d','entities']);
    assert.equal(t,10);
    cast.held=false;
    assert.equal(path.update(cast,3),10);
  }
});

test('a drag, a brief pause or a release never advances a partially crossed seam',()=>{
  for(const [i,stop] of outerStops.entries()){
    const path=ascent(),cast={held:true,moves:0};
    path.preview(stop.key);
    let position=i;
    function run(n,motion){
      for(let tick=0;tick<n;tick++){
        if(motion)cast.moves++;
        position=path.update(cast,1/60);
        assert.equal(path.stage,stop.key);
      }
    }
    const almost=(outerStops[i+1]?.seconds||2)*60+48;
    run(almost);
    run(650,true);
    run(55);run(1,true);
    assert.equal(position,i);
    run(almost);
    cast.held=false;
    run(150);
    assert.equal(position,i);
    cast.held=true;
    path.update(cast,900);
    assert.equal(path.stage,stop.key);
  }
});

test('previews reuse the room, retain the actual sky map and disappear on a live opt-out',async()=>{
  const image=new T.Texture({width:384,height:224});
  let freed=0;image.addEventListener('dispose',()=>freed++);
  const trip=tour(destinations,null,{home:()=>image}),lens=camera();
  assert.equal(await trip.preview('entities'),false);
  assert(await trip.preview('white'));
  const room=trip.room;
  assert.equal(room.scene.children.length,2);
  const cast={held:true,age:0,x:.5,y:.5};
  const mat=room.scene.children[0].material,u=mat.uniforms;
  for(let i=0;i<270;i++)room.update(i/24,0,0,cast,2,lens);
  assert.equal(trip.stage,'white');
  assert(!mat.defines.BEYOND);
  trip.setOuterLevels(true);
  assert.equal(await trip.preview('12d'),false);
  const cloud=room.scene.children[2];
  assert(cloud.geometry.attributes.position.count<15000);
  let time=12;
  for(const [i,stop] of outerStops.entries()){
    assert(await trip.preview(stop.key));
    assert.equal(trip.room,room);
    assert.equal(trip.stage,stop.key);
    room.update(time+=.03,0,0,null,2,lens);
    assert.equal(u.uHome.value,image);
    assert.equal(u.uHomeAspect.value,384/224);
    assert.deepEqual(u.uLevels.value.toArray(),[Math.min(1,i),Number(i>=2),
      Math.max(4,Math.min(i+2,11)),Number(i===10)]);
    assert.equal(cloud.visible,i>=2);
    assert.equal(room.scene.children[1].visible,i<2);
    assert.equal(room.scene.children.length,3);
  }
  cast.x=.25;
  room.update(time+=.03,0,0,cast,2,lens);
  assert.equal(u.uThrow.value.z,0);
  room.update(time+=.03,0,0,null,2,lens);
  assert(u.uThrow.value.z>0);
  trip.setOuterLevels(false);
  assert(!cloud.visible);
  assert.equal(trip.stage,'white');
  assert.equal(u.uHome.value,null);
  assert.equal(await trip.preview('4d'),false);
  trip.setOuterLevels(true);
  room.update(time+=.03,0,0,null,2,lens);
  assert.equal(u.uLevels.value.x,0);
  let removed=0;
  cloud.geometry.addEventListener('dispose',()=>removed++);
  assert(await trip.visit(0));
  trip.dispose();
  assert.equal(removed,1);
  assert.equal(freed,0);
  image.dispose();
});

test('a cold preview cannot replace the original sky if the switch turns off during compilation',async()=>{
  let finish,start;
  const loaded=new Promise(resolve=>start=resolve);
  const trip=tour(destinations,scene=>{
    start(scene);
    return new Promise(resolve=>finish=resolve);
  },{outerLevels:true});
  const arriving=trip.preview('11d');
  const pending=await loaded;
  assert(pending.children.length>0);
  trip.setOuterLevels(false);
  finish();
  assert.equal(await arriving,false);
  assert.equal(trip.current,0);
  assert.equal(trip.room,null);
  assert.equal(pending.children.length,0);
  trip.dispose();
});

test('the picker lists only enabled stops and only a still press carries through to the white room',async t=>{
  const make=()=>({
    style:{setProperty(){}},events:{},attrs:{},
    setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},
    hasAttribute(k){return Object.hasOwn(this.attrs,k);},removeAttribute(k){delete this.attrs[k];},
    replaceChildren(...items){this.items=items;},addEventListener(k,f){this.events[k]=f;}
  });
  const picker=make(),next=make(),nav=make(),calls=[];
  const parts={'#zone-next':next,'#zone-previous':make(),select:picker,output:make()};
  nav.querySelector=name=>parts[name];
  const prior=globalThis.document;
  const beam=make();
  beam.setAttribute('aria-label','Original');
  globalThis.document={getElementById:name=>name==='zone-nav'?nav:
    name==='wand-debug-observatory-beam'?beam:null,createElement:make};
  t.after(()=>{if(prior)globalThis.document=prior;else delete globalThis.document;});
  const journey=tour(),engine={journey,zones:destinations};
  const menu=zoneNavigation({parentElement:make()},()=>engine,held=>calls.push(held));
  menu.show();
  assert.equal(picker.items.length,21);
  assert.equal(parts.output.textContent,'');
  assert.equal(beam.attrs['aria-label'],zones[0].playHint);
  menu.reveal();
  assert.equal(parts.output.textContent,zones[0].playHint);
  await journey.setZonePlay(false);menu.show();
  assert.equal(beam.attrs['aria-label'],'Original');
  assert.equal(parts.output.textContent,zones[0].hint);
  await journey.setZonePlay(true);menu.show();
  journey.setOuterLevels(true);menu.show();
  assert.deepEqual(picker.items.slice(21).map(item=>item.value),outerStops.slice(1).map(s=>s.key));
  await menu.leaveUniverse();
  assert.deepEqual(calls,[true,true]);
  assert.equal(picker.value,'20');
  picker.value='8d';await picker.events.change();
  assert.equal(calls.at(-1),false);
  assert.equal(journey.stage,'8d');
  const stop=outerStops.find(s=>s.key==='8d');
  for(const enabled of [false,true]){
    const last=journey.room;
    await journey.setZonePlay(enabled);menu.show();
    assert.equal(journey.stage,'8d');
    assert.equal(picker.value,'8d');
    assert.equal(last.scene.children.length,0);
    assert.equal(parts.output.textContent,enabled?stop.playHint:stop.hint);
    assert.equal(beam.attrs['aria-label'],parts.output.textContent);
  }
  await journey.preview('11d');menu.show();
  assert.equal(picker.value,'11d');
  journey.setOuterLevels(false);menu.show();
  assert.equal(picker.value,'20');
  assert.equal(picker.items.length,21);
  await next.events.click();
  assert.equal(picker.value,'0');
  journey.dispose();
});

test('outside the universe moves the same black drop through the drag and releases the room on return',async()=>{
  const trip=tour(),lens=camera();
  assert.equal(destinations.at(-1),outside);
  assert(await trip.visit(destinations.indexOf(outside)));
  const room=trip.room;
  room.update(0,0,0,null,2,lens);
  const drops=room.scene.children[0].material.uniforms.uBlob.value;
  let nearest=0,distance=Infinity;
  for(let i=0;i<drops.length;i+=4){
    const r=Math.hypot(drops[i],drops[i+1]);
    if(r<distance){nearest=i;distance=r;}
  }
  const drag={x:.5,y:.5,age:0,held:true};
  room.update(.03,0,0,drag,2,lens);
  for(let i=1;i<35;i++){
    drag.x=.5+i*.009;drag.age=i/30;
    room.update(.03+drag.age,0,0,drag,2,lens);
  }
  assert(drops[nearest]>1.6);
  for(let i=0;i<80;i++)room.update(1.2+i/30,0,0,null,2,lens);
  assert(drops[nearest]<1.4);
  assert(await trip.visit(0));
  assert.equal(room.scene.children.length,0);
  assert.equal(trip.room,null);
  trip.dispose();
});

import {readFileSync} from 'node:fs';
import {genesis} from '../hardware/xiao-wand-dashboard/arrivals.mjs';
import {cosmos} from '../hardware/xiao-wand-dashboard/cosmos.mjs';
import {decodeSpirals} from '../hardware/xiao-wand-dashboard/galaxy.mjs';
import {decodeVisitors,historicFleet} from '../hardware/xiao-wand-dashboard/visitors.mjs';
import {recoveryPose} from '../hardware/xiao-wand-dashboard/rocket.mjs';

test('the booster brakes to a stop with legs extended or catch arms ready before it takes load',()=>{
  for(const heavy of [false,true]){
    const pose=t=>recoveryPose(t,heavy);
    assert.equal(pose(0).joint,0);
    assert(pose(2).fall>pose(2.5).fall);
    assert(pose(2.5).thrust>.8);
    assert.equal(pose(2.99).joint,1);
    assert.equal(pose(2.99).load,0);
    for(const value of ['lean','fall','drift'])assert(Math.abs(pose(3)[value])<1e-10);
    assert.equal(pose(4).load,1);
    assert.equal(pose(4).thrust,0);
  }
});

test('one enabled sky alternates the two recoveries, visits each historical print and frees every map',t=>{
  const bytes=name=>{
    const file=readFileSync(new URL('../hardware/xiao-wand-dashboard/'+name,import.meta.url));
    return file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
  };
  const archive=new Map();
  const before=globalThis.document;
  globalThis.document={};
  t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document;});
  t.mock.method(T.TextureLoader.prototype,'load',(url,ready)=>{
    // The bridge fixture verifies actual JPEG contents, offline serving and
    // MIME types. Here we control when each local picture becomes available.
    const name=url.split('/').at(-1);
    assert(!archive.has(name),'each photo is loaded only once');
    const map=new T.Texture(),entry={ready,freed:0};
    archive.set(name,entry);
    map.addEventListener('dispose',()=>entry.freed++);
    return map;
  });
  const scene=new T.Group(),eye=new T.Vector3(0,0,8);
  const discs={geometry:decodeSpirals(bytes('spirals.bin')),maps:{}};
  const fleet={...decodeVisitors(bytes('visitors.bin')),...historicFleet()};
  const journey=tour();
  const draw=cosmos(scene,genesis(1).random,{},new T.Group(),discs,fleet,{draw:()=>false},
    0,3,()=>journey.outerLevels);
  const tick=time=>draw(time,0,0,null,1,740,1.6,0,eye);
  tick(0);
  assert.equal(scene.getObjectByName('Spaceflight'),undefined);
  assert.equal(archive.size,0);
  journey.setOuterLevels(true);
  tick(.03);
  const history=scene.getObjectByName('Spaceflight');
  assert.deepEqual([...archive.keys()].sort(),['rocket-earthrise.jpg','rocket-laika.jpg','rocket-soyuz.jpg']);
  const [falcon,heavy]=history.children;
  let legs=0,arms=0;
  falcon.traverse(node=>{if(node.name==='Landing leg')legs++;});
  heavy.traverse(node=>{if(node.name==='Chopstick')arms++;});
  assert.equal(legs,4);assert.equal(arms,2);
  assert(!heavy.getObjectByName('Landing leg')&&!falcon.getObjectByName('Chopstick'));
  const sequence=[];
  for(let i=1;i<=85;i++){
    if(i===14)for(const picture of archive.values())picture.ready();
    tick(i*.5);
    const visible=history.children.filter(node=>node.visible);
    assert(visible.length<=1);
    if(i===12)assert.equal(visible.length,0,'no blank slide before the photo loads');
    if(visible.length&&visible[0].name!==sequence.at(-1))sequence.push(visible[0].name);
  }
  assert.deepEqual(sequence,['Falcon touchdown','Laika · Sputnik 2','Starbase catch',
    'Earthrise · Apollo 8','Falcon touchdown','Soyuz 19 · Apollo-Soyuz','Starbase catch','Laika · Sputnik 2']);
  journey.setOuterLevels(false);
  tick(43);assert(!history.visible);
  journey.setOuterLevels(true);
  tick(43.5);assert(history.visible);
  assert.equal(scene.getObjectByName('Spaceflight'),history);
  scene.traverse(node=>{node.geometry?.dispose();node.material?.dispose();});
  assert.deepEqual([...archive.values()].map(print=>print.freed),[1,1,1]);
  journey.dispose();
});
