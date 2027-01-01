// Replay the last two scenes with the real tour's picking, press and release logic.
// Inspect what reaches the drawing buffers after each gesture. Run with
// node --test tests/observatory-garden.test.mjs from the component. — GPT-6.3 Astra
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

async function visit(t,index,zonePlay,hz=30,aspect=2.2){
  const zone=zones[index],room=createRoom(zone,(await zone.load()).create,{zonePlay});
  t.after(()=>room.dispose());
  const half=Math.max(1.86,3.78/aspect),camera=new T.PerspectiveCamera(2*Math.atan(half/8)*180/Math.PI,aspect,.12,60);
  camera.position.set(0,0,8);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  let cast=null,time=0;
  function frame(x,y,down=false){
    const u=x/(half*camera.aspect),v=y/half;
    if(down&&!cast)cast={held:true,age:0};
    if(cast){cast.x=.5+u*.5;cast.y=.5+v*.5;cast.held=down;}
    const {target}=room.update(time,u,v,cast,half,camera);
    assert(Number.isFinite(target.lengthSq()));
    if(!down)cast=null;
    else cast.age+=1/hz;
    time+=1/hz;
  }
  function wait(x,y,seconds,down=false){
    for(let k=0;k<Math.round(seconds*hz);k++)frame(x,y,down);
  }
  function draw(x,y,endX,endY,seconds){
    const count=Math.round(hz*seconds);
    for(let k=0;k<=count;k++)frame(x+(endX-x)*k/count,y+(endY-y)*k/count,true);
  }
  return {room,frame,draw,wait};
}

test('gentle strokes lead a bird along the buds, tapping the other end brings it back',async t=>{
  const bloom=room=>room.scene.children.find(m=>m.geometry.attributes.aTint&&m.geometry.instanceCount>100).geometry;
  const previous=await visit(t,18,false);
  const meadow=bloom(previous.room).instanceCount;
  for(const [hz,aspect] of [[20,1],[30,7],[60,2.2]]){
    const {frame,draw,wait,room}=await visit(t,18,true,hz,aspect);
    const flowers=bloom(room),{aDyn,aTint}=flowers.attributes;
    const buds=()=>Array.from({length:flowers.instanceCount-meadow},(_,i)=>i+meadow).filter(i=>aDyn.getY(i)>.01);
    frame(-2.7,-.55);
    assert.equal(buds().length,0);
    draw(-2.7,-.55,2.4,-.55,3);
    frame(2.4,-.55);
    wait(2.4,-.55,1.25);
    const path=buds();
    assert(path.length>=7);
    assert(aDyn.getX(path[0])>.9&&aDyn.getX(path.at(-1))<.5);
    wait(2.4,-.55,4);
    assert(path.every(i=>aDyn.getX(i)>.95&&aTint.getY(i)>aTint.getZ(i)));
    frame(2.1,-.55,true);
    frame(2.1,-.55);
    wait(2.1,-.55,1.25);
    assert(aDyn.getX(path[0])<.5&&aDyn.getX(path.at(-1))>.9);
    wait(2.1,-.55,4);
    assert(path.every(i=>aDyn.getX(i)>.95));
    const instances=flowers.instanceCount;
    draw(2.1,-.55,.88,-.55,1);
    frame(.88,-.55);
    assert(buds().length<path.length&&buds().length>0);
    assert.equal(flowers.instanceCount,instances);
  }
  previous.draw(-2.7,-.55,2.4,-.55,3);
  previous.frame(2.4,-.55);
  assert.equal(bloom(previous.room).instanceCount,meadow);
  assert(previous.room.scene.children.some(m=>m.material.uniforms?.uTrust?.value>.3));
});

test('link two planted worlds, send heat across the soil and reverse the vine by tapping',async t=>{
  for(const enabled of [false,true]){
    const {room,frame,draw,wait}=await visit(t,19,enabled);
    const ground=room.scene.children.find(m=>m.material.uniforms?.uInside?.value===0).material.uniforms;
    const root=i=>{
      const [x,y,z,r]=ground.uPose.value.slice(i*4,i*4+4);
      assert(r>0);
      return [x*8/(8-z),y*8/(8-z)];
    };
    const vine=room.scene.getObjectByName('Orchard graft');
    const middleHeat=()=>{
      const {data,width,height}=ground.uField.value.image;
      let peak=0;
      for(let i=0;i<width*height;i++)if(Math.abs(i%width-width/2)<4)peak=Math.max(peak,data[i*4]);
      return peak;
    };
    for(const [x,y,drop] of [[.9,-.66,1.8],[-2.2,.09,-2.3]]){
      frame(x,y);
      draw(x,y,drop,-1.05,.6);
      wait(drop,-1.05,.5,true);
      frame(drop,-1.05);
      wait(drop,-1.05,1);
    }
    const right=root(1),left=root(14);
    frame(...right);
    if(enabled)assert(vine.visible);
    else assert(!vine);
    draw(...right,...left,1);
    const before=middleHeat();
    frame(...left);
    wait(...left,2.5);
    if(!enabled){assert(middleHeat()<before+35);continue;}
    const vertices=vine.geometry.attributes.position;
    assert(vine.visible&&vertices.getX(0)>1&&vertices.getX(vertices.count-1)<-2);
    assert(middleHeat()>before+65);
    frame(...left,true);
    frame(...left);
    wait(...left,.25);
    assert(vertices.getX(0)<-2&&vertices.getX(vertices.count-1)>1);
    wait(0,1,16);
    assert(!vine.visible);
    frame(...right,true);
    frame(-.2,-1.3);
    assert(vine.visible&&vertices.array.every(Number.isFinite)&&Math.abs(vertices.getX(vertices.count-1))<.5);
    wait(0,1,6);
    assert(!vine.visible);
    let freed=0;
    for(const item of [vine.geometry,vine.material])item.addEventListener('dispose',()=>freed++);
    room.dispose();
    assert.equal(freed,2);
  }
});
