import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,Vector3} from '../../docs/lib/three-0.185.1/three.module.min.js';
import {genesis} from '../hardware/xiao-wand-dashboard/arrivals.mjs';
import {cosmos} from '../hardware/xiao-wand-dashboard/cosmos.mjs';
import {decodeSpirals} from '../hardware/xiao-wand-dashboard/galaxy.mjs';
import {halfHeight,moonLanes,universe} from '../hardware/xiao-wand-dashboard/orbit.mjs';
import {decodeVisitors,historicFleet} from '../hardware/xiao-wand-dashboard/visitors.mjs';

const aspect=1.6,half=halfHeight(1,aspect,1,0);
function swing(aim,t){
  // Aim at the ringed planet in this sky, swing down through a rocky
  // neighbour and collect the debris. Then throw to the right.
  const hit=Math.min(1,Math.max(0,(t-.40)/.25)),toss=Math.min(1,Math.max(0,(t-2.10)/.16));
  aim.set(1.85-2.75*hit+2.6*toss,.855-2*hit+.7*toss,0);
}
function catchMoons(rate=60,play=true){
  const sim=universe(0,5),cast={held:true},aim=new Vector3();
  for(let i=0;i<=rate*2;i++){
    swing(aim,i/rate);
    sim.update(i?1/rate:0,aim,cast,1,null,half,play);
  }
  return {sim,cast,aim};
}

test('Deep Space catches real fragments one by one and a gentle release keeps them in orbit',()=>{
  for(const rate of [24,60,120]){
    const {sim,cast,aim}=catchMoons(rate);
    assert.equal(sim.caught.kind,'rings');
    const moons=sim.moons.slice(),host=sim.caught;
    assert.equal(moons.length,3);
    assert.equal(new Set(moons.map(m=>m.piece)).size,3);
    assert.deepEqual(moons.map(m=>m.lane),moonLanes);
    assert.ok(moons[0].age>moons[1].age&&moons[1].age>moons[2].age);
    const start=moons.map(m=>m.piece.p.clone().sub(host.p));
    cast.held=false;
    for(let i=0;i<rate/4;i++)sim.update(1/rate,aim,cast,1,null,half);
    assert.equal(sim.caught,null);assert.equal(sim.swallowed,0);
    for(const [i,m] of moons.entries()){
      assert.ok(sim.moons.includes(m)&&sim.pieces.includes(m.piece)&&!m.flight);
      assert.equal(m.world,host);
      const now=m.piece.p.clone().sub(host.p);
      assert.ok(Math.abs(now.length()-host.radius-m.lane.gap)<.15);
      assert.ok(start[i].angleTo(now)>.18);
    }
  }
});

test('pluck one moon out of the ring and give the same piece to a different planet',()=>{
  const {sim,aim,cast}=catchMoons();
  cast.held=false;
  for(let i=0;i<20;i++)sim.update(1/60,aim,cast,1,null,half);
  const {world,piece}=sim.moons.at(-1),take={held:true};
  aim.copy(piece.p).divideScalar(1-piece.p.z/8).setZ(0);
  for(let i=0;i<5;i++)sim.update(1/60,aim,take,1,null,half);
  assert.equal(sim.caught,piece);
  assert.ok(!sim.moons.some(m=>m.piece===piece));
  const {world:next,lane}=sim.moonGuide;
  assert.notEqual(next,world);assert.equal(next.kind,'ocean');
  take.held=false;
  sim.update(1/60,aim,take,1,null,half);
  assert.ok(sim.moons.some(m=>m.piece===piece&&m.world===next&&m.lane===lane));
  assert.equal(sim.moons.filter(m=>m.world===world).length,2);
});

test('one orbit leaves the same trail at 30 and 120 Hz, including a paused frame',()=>{
  function trail(rate){
    const {sim,aim,cast}=catchMoons();
    const original=sim.moons[0],buffer=original.path;
    // Release first so the only clock under test is the free orbit.
    cast.held=false;
    sim.update(0,aim,cast,1,null,half);
    for(let i=0;i<rate/5;i++)sim.update(1/rate,aim,cast,1,null,half);
    const head=original.head;
    sim.update(0,aim,cast,1,null,half);
    assert.ok(sim.moons.includes(original)&&buffer===original.path);
    assert.equal(original.head,head);
    assert.ok(buffer.every(Number.isFinite));
    return {head,buffer};
  }
  assert.deepEqual(trail(30),trail(120));
});

test('only a real flick release launches the moons, each volley leaves the physics budget intact',()=>{
  for(const end of ['throw','cancel','disable']){
    const {sim,aim,cast}=catchMoons(),host=sim.caught;
    for(let i=1;i<14;i++){
      swing(aim,2+i/60);
      sim.update(1/60,aim,cast,1,null,half);
    }
    const before=sim.pieces.length,links=sim.moons.slice();
    assert.ok(links.length>0);
    if(end==='disable'){
      sim.update(0,aim,cast,1,null,half,false);
      assert.equal(sim.caught,host);
      assert.equal(sim.moons.length,0);
      assert.equal(sim.moonGuide,null);
    }
    cast.held=false;
    sim.update(0,aim,end==='cancel'?null:cast,1,null,half,end!=='disable');
    assert.equal(sim.pieces.length,before);
    assert.equal(sim.caught,null);
    for(const {flight,piece} of links){
      assert.equal(!!flight,end==='throw');
      if(flight)assert.ok(piece.v.x>4&&piece.v.length()<=12.00001);
    }
    for(let i=0;i<60;i++)sim.update(1/60,aim,null,1,null,half);
    assert.ok(!sim.moons.some(m=>m.flight));
    assert.ok(sim.moons.length<=3);
  }
  const original=catchMoons(60,false).sim;
  assert.ok(original.pieces.length>0&&original.caught.kind==='rings');
  assert.equal(original.moons.length,0);
});

test('one bounded Deep Space mesh follows the real rocks, changes colour on launch and clears on exit',()=>{
  const bytes=name=>{
    const file=readFileSync(new URL('../hardware/xiao-wand-dashboard/'+name,import.meta.url));
    return file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
  };
  const discs={geometry:decodeSpirals(bytes('spirals.bin')),maps:{}};
  const fleet={...decodeVisitors(bytes('visitors.bin')),...historicFleet()};
  const scene=new Group(),eye=new Vector3(0,0,8),aim=new Vector3();
  const cast={held:true,age:0,x:.5,y:.5,startX:.5,startY:.5,fade:0};
  let play=true;
  const draw=cosmos(scene,genesis(1).random,{},new Group(),discs,fleet,{draw:()=>false},
    0,5,()=>false,()=>play);
  const ribbons=scene.getObjectByName('Moon trails'),{geometry}=ribbons;
  const {position,glow}=geometry.attributes;
  let captured=false,launched=false;
  for(let i=0;i<210;i++){
    const t=i/60;
    swing(aim,t);
    cast.age=t;cast.held=t<2.25;
    const x=aim.x/(half*aspect),y=aim.y/half;
    cast.x=.5+.5*x;cast.y=.5+.5*y;
    const frame=()=>draw(t,x,y,t<2.6?cast:null,1,900,aspect,1,eye);
    frame();
    if(i===24){
      assert.ok(ribbons.visible&&geometry.drawRange.count>0);
      play=false;
      assert.equal(frame().kind,'rings');
      assert.ok(!ribbons.visible&&geometry.drawRange.count===0);
      play=true;
      assert.equal(frame().kind,'rings');
      assert.ok(ribbons.visible&&geometry.drawRange.count>0);
    }
    assert.equal(ribbons.geometry,geometry);
    assert.ok(geometry.drawRange.count<=geometry.index.count);
    if(!ribbons.visible)continue;
    assert.ok(position.array.every(Number.isFinite)&&glow.array.every(Number.isFinite));
    if(t>=1.5&&t<=2&&glow.getZ(0)>1){
      captured=true;
      assert.ok(glow.getZ(0)>glow.getX(0));
      assert.ok(position.getX(0)!==position.getX(30));
    }
    if(t>=2.3&&glow.getX(0)>1)launched=true;
  }
  assert.ok(captured&&launched);
  assert.ok(!ribbons.visible&&geometry.drawRange.count===0);
});
