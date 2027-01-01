// Run with node --test magic-wand/tests/observatory-outside.test.mjs.
// Replay the actual tour's press/hold/release frames and inspect the data
// consumed by the gallery and filament shaders. No Wand or WebGL required.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {outside} from '../hardware/xiao-wand-dashboard/zones.mjs';
import {create} from '../hardware/xiao-wand-dashboard/update-room.mjs';

function gallery({aspect=1.875,rate=60,zonePlay=true,outerLevels=true}={}){
  const lens=new T.PerspectiveCamera(40,aspect,.12,60);
  lens.position.set(.21,.1,8);
  lens.lookAt(0,0,0);lens.updateMatrixWorld();
  const room=createRoom(outside,create,{zonePlay,outerLevels,seed:7042});
  const uniforms=room.scene.children[0].material.uniforms;
  let time=0;
  const scale=.5*Math.min(1,aspect);
  const point=([x,y])=>({x:.5+x*scale/aspect,y:.5+y*scale});
  const frame=cast=>room.update(time+=1/rate,0,0,cast,2,lens);
  const wait=seconds=>{for(let i=0;i<seconds*rate;i++)frame(null);};
  function drag(...path){
    const beam={...point(path[0]),age:0,held:true,moves:0};
    for(const location of path){
      Object.assign(beam,point(location));
      frame(beam);
      beam.age+=1/rate;
      beam.moves++;
    }
    frame(Object.assign(beam,{held:false}));
  }
  function tap(start,end=start){
    const p=point(start);
    frame({...point(end),age:0,held:false,startX:p.x,startY:p.y});
  }
  function visit(stage){
    room.preview(stage);frame(null);
    assert.equal(room.stage,stage);
  }
  frame(null);
  return {room,uniforms,frame,wait,drag,tap,visit,
    lights:()=>uniforms.uMarks.value.filter(m=>m.z===2).length,
    resolved:()=>uniforms.uPlay.value.z>0};
}

test('the white gallery conducts light through contact, rings, then returns to black',()=>{
  const g=gallery({outerLevels:false});
  const {uCharge,uResonance}=g.uniforms;
  assert(uCharge.value.every(n=>n===0));
  g.tap([0,0]);
  assert(uCharge.value.some(n=>n>.9));
  for(const x of [-1.45,1.45,0])for(const y of [-.55,.55]){
    if(!uResonance.value)g.tap([x,y]);
  }
  assert(uResonance.value>0);
  assert(uCharge.value.every(n=>n<.32));
  g.wait(6);
  assert.equal(uResonance.value,0);
  assert(uCharge.value.every(n=>n===0));
  assert(!g.uniforms.uConducting.value);
  g.room.dispose();
});

test('a single moving drop lights its neighbours and coming back starts a clean chain',()=>{
  const g=gallery();
  const beam={held:true,age:0,moves:0};
  let lit=0;
  for(let i=0;i<90;i++){
    beam.x=.5+.45*Math.sin(i/14);
    beam.y=.5+.2*Math.sin(i/8);
    beam.moves++;
    beam.age=i/60;
    g.frame(beam);
    lit=Math.max(lit,g.uniforms.uCharge.value.filter(n=>n>.3).length);
  }
  assert(lit>1);
  assert(g.uniforms.uResonance.value>0);
  g.visit('rainbow');
  g.visit('white');
  assert(!g.uniforms.uConducting.value);
  assert.equal(g.uniforms.uResonance.value,0);
  g.room.dispose();
});

function circle(direction=1){
  return Array.from({length:25},(_,i)=>{
    const a=direction*i*Math.PI/12;
    return [.69*Math.cos(a),.69*Math.sin(a)];
  });
}

for(const [aspect,rate] of [[.67,24],[1.875,60],[3.8,120]]){
  test(`each optional sky can resolve, replay and leave cleanly at aspect ${aspect} and ${rate} Hz`,()=>{
    const g=gallery({aspect,rate});
    const {uMarks,uWaves,uThrow}=g.uniforms;
    const points=g.room.scene.children[2].geometry.attributes.position;
    assert(points.count<15000);
    function solved(n){
      g.wait(.25);
      assert.equal(g.lights(),n,g.room.stage);
      assert(g.resolved(),g.room.stage);
    }
    g.visit('rainbow');
    g.tap([-.9,0],[.9,0]); // a complete sweep between paints
    solved(3);
    g.wait(4);
    assert.equal(g.lights(),0);
    g.drag([.9,0],[0,0],[-.9,0]);
    solved(3);
    g.visit('4d');
    g.tap([-.74,0]);g.tap([.74,0]);
    assert.equal(g.lights(),1);
    g.drag([.8,0],[-.8,0]);
    solved(2);
    g.visit('5d');
    g.drag([-.8,0],[0,0]);
    assert(!g.resolved());
    g.drag([0,0],[.8,0]);
    assert(!g.resolved());
    g.drag([0,0],[-.8,0],[0,0]);
    solved(3);
    g.visit('6d');
    g.drag([0,.69],[-.60,-.345],[.60,-.345]);
    solved(3);
    g.visit('7d');
    g.drag(...circle());
    solved(6);
    g.visit('8d');
    g.tap([.66,.54]);
    assert.equal(g.lights(),2);
    g.drag([-.66,.57],[-.66,-.57]);
    solved(6);
    g.visit('9d');
    g.tap([.84,-.44]); // the final eye cannot skip ahead
    assert.equal(g.lights(),0);
    g.drag([-.84,.44],[-.28,-.44],[.28,.44],[.84,-.44]);
    solved(4);
    g.visit('10d');
    g.drag([-.7,0],[0,0],[.7,0]);
    assert.equal(g.lights(),0);
    g.drag(...circle().slice(0,13),...circle().slice(0,13).reverse());
    assert.equal(g.lights(),0);
    g.drag(...circle(-1));
    solved(6);
    assert.equal(g.uniforms.uPlay.value.w,-1);
    g.drag(...circle());
    solved(6);
    assert.equal(g.uniforms.uPlay.value.w,1);
    g.visit('11d');
    g.tap([-.7,0]);g.wait(1.65);g.tap([.7,0]);
    assert.equal(g.lights(),1);
    g.tap([-.7,0]);
    assert(uWaves.value.y>uWaves.value.w);
    solved(2);
    g.visit('entities');
    g.drag([0,0],[0,.75]);
    assert.equal(g.lights(),0);
    for(const m of uMarks.value.slice(0,2)){
      g.drag([0,0],[m.x,m.y]);
      assert(uThrow.value.z>0&&uThrow.value.z<1);
    }
    solved(2);
    g.room.setOuterLevels(false);
    assert.equal(g.room.stage,'white');
    assert.equal(g.lights(),0);
    assert.equal(g.room.scene.children[2].visible,false);
    g.room.setOuterLevels(true);
    assert.equal(g.room.scene.children[2].geometry.attributes.position,points);
    g.room.dispose();
    assert.equal(g.room.scene.children.length,0);
  });
}

test('the previous gallery and optional stops still work with the new play disabled',()=>{
  const g=gallery({zonePlay:false});
  const {uCharge,uMarks,uPlay,uSpin}=g.uniforms;
  assert(!uCharge&&!uMarks&&!uPlay);
  assert(!g.room.scene.children[0].material.defines.DROP_PLAY);
  assert(!g.room.scene.children[2].material.defines.OUTER_PLAY);
  g.visit('4d');
  g.drag([-.74,0],[.74,0]);
  assert.notEqual(uSpin.value.x,0);
  g.visit('entities');
  g.tap([0,0]);
  assert.equal(g.uniforms.uThrow.value.z,1);
  g.room.dispose();
});

test('a still beam can ascend without solving scenes or carrying a previous drag into them',()=>{
  const g=gallery({rate:24});
  const cast={x:.5,y:.5,held:true,age:0};
  const seen=new Set();
  for(let i=0;i<24*55;i++){
    cast.age=i/24;
    g.frame(cast);
    seen.add(g.room.stage);
    assert.equal(g.lights(),0,g.room.stage);
    assert(!g.resolved());
  }
  assert.equal(seen.size,11);
  assert.equal(g.room.stage,'entities');
  g.frame(Object.assign(cast,{held:false}));
  assert.equal(g.lights(),0);
  g.visit('4d');
  g.frame({age:0,held:true,multiple:true,x:.81,y:.5,startX:.19,startY:.5});
  assert.equal(g.lights(),0);
  g.frame(null);
  g.tap([-.85,0],[.85,0]);
  assert.equal(g.lights(),2);
  g.room.dispose();
});
