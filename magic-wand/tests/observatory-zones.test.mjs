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

test('hold a black hole or feed it worlds to reach the space outside, once per journey',()=>{
  for(const rate of [24,60,120]){
    for(const feeding of [false,true]){
      const clock=collapseClock();
      let trips=0,swallowed=0;
      function advance(seconds,down,wellHeld,away=false){
        let peak=0;
        for(let tick=0;tick<seconds*rate;tick++){
          time+=1/rate;
          const progress=clock(time,down,{wellHeld,swallowed},away);
          if(progress===1)trips++;
          peak=Math.max(peak,progress);
        }
        return peak;
      }
      let time=0;
      assert.equal(advance(10,false,true),0,'hovering cannot open a zone');
      assert.equal(advance(8,true,false),0,'a normal drag is not a black hole');
      for(let i=0;i<6;i++){
        advance(.75,true,true);advance(1,false,false);
      }
      assert.equal(trips,0);
      if(feeding){
        for(let i=0;i<4;i++){swallowed++;advance(.12,true,false);advance(.28,false,false);}
      }else assert(advance(5,true,true)>.3);
      assert.equal(advance(4,false,false),1,'the collapse can finish after release');
      advance(1,false,false,true);
      assert.equal(advance(12,false,false),0,'returning keeps the old universe without replaying the collapse');
      assert.equal(trips,1);
    }
  }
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
