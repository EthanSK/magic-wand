// node --test magic-wand/tests/observatory-optics.test.mjs
// Exercise the two light-driven worlds through the Debug header's actual
// picking, release and disposal path, without a physical Wand. — GPT-6.3 Astra
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

async function open(t,title,zonePlay=true){
  const zone=zones.find(item=>item.title===title);
  const {create}=await zone.load();
  const room=createRoom(zone,create,{zonePlay});
  const camera=new T.PerspectiveCamera(40,1.875,.12,60);
  const half=3.78/camera.aspect;
  camera.fov=2*Math.atan(half/8)*180/Math.PI;
  camera.updateProjectionMatrix();
  const resources=new Set();
  room.scene.traverse(node=>{
    for(const resource of [node.geometry,node.material,node.isInstancedMesh&&node])if(resource)resources.add(resource);
  });
  const initial=room.scene.children.length;
  t.after(()=>{
    assert.equal(room.scene.children.length,initial);
    const releases=[];
    for(const item of resources)item.addEventListener('dispose',()=>releases.push(item));
    room.dispose();
    room.dispose();
    assert.equal(releases.length,resources.size);
    assert.equal(new Set(releases).size,resources.size);
    assert.equal(room.scene.children.length,0);
  });
  let cast=null,x=.5,y=.5,time=0;
  function tick(){
    camera.position.set(.23*(2*x-1),.14*(2*y-1),8);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const {target}=room.update(time,2*x-1,2*y-1,cast,half,camera);
    assert.ok(Number.isFinite(target.lengthSq()));
    time+=1/30;
    if(cast)cast.age+=1/30;
  }
  tick();
  return {
    scene:room.scene,
    press(a,b){
      cast={x:a,y:b,startX:a,startY:b,age:0,held:true};
      x=a;y=b;tick();
    },
    move(a=x,b=y,frames=1){
      for(let i=frames;i>0;i--){
        x+=(a-x)/i;y+=(b-y)/i;
        if(cast){cast.x=x;cast.y=y;}
        tick();
      }
    },
    tap(a,b,end=a){
      cast={x:end,y:b,startX:a,startY:b,age:0,held:false};
      x=end;y=b;tick();cast=null;
    },
    release(){cast.held=false;tick();cast=null;},
    cancel(){cast=null;tick();},
    wait(seconds){for(let i=0;i<seconds*30;i++)tick();},
  };
}

test('Glass Storm grows one petal for each distinct tree the visitor lights',async t=>{
  const room=await open(t,'Glass Storm');
  const read=room.scene.userData.storm;
  const ink=room.scene.children.find(node=>node.material?.uniforms?.uKind?.value===3);
  const resting=ink.geometry.drawRange.count;
  room.wait(3);
  assert.equal(read().petals,0);
  for(const [x,petals] of [[.22,1],[.22,1],[.428,2],[.623,3],[.757,4]]){
    room.tap(x,.405);room.wait(1.7);
    assert.equal(read().petals,petals);
    assert.equal(read().bloom,petals===4);
  }
  assert.ok(ink.geometry.drawRange.count>resting);
  assert.ok(ink.geometry.attributes.position.array.every(Number.isFinite));
  room.press(.5,.77);room.move(.5,.22,15);
  assert.equal(read().carrying,true);
  room.cancel();
  assert.equal(read().carrying,false);
  assert.equal(read().grafts,0);
  assert.equal(read().bloom,true);
});

test('Glass Storm grows a long conductor and can bloom again while the original sky opens',async t=>{
  const room=await open(t,'Glass Storm');
  const read=room.scene.userData.storm;
  const sweep=()=>{
    room.press(.18,.42);room.move(.82,.42,33);room.release();room.wait(2);
  };
  sweep();
  assert.equal(read().bloom,true);
  assert.equal(read().opened,false);
  room.press(.5,.77);room.move(.5,.21,17);room.release();room.wait(2);
  const graft=read();
  assert.equal(graft.grafts,1);
  assert.equal(graft.petals,0);
  assert.ok(graft.conductor>=4);
  sweep();
  assert.ok(read().lit>=5);
  assert.equal(read().bloom,true);
  room.wait(6);
  assert.ok(read().rift>.95);
  assert.ok(read().trees[graft.conductor].grow>3);
});

test('Mirror Harbour turns a dock drag into one pickup per beacon and a repeatable aurora',async t=>{
  const room=await open(t,'Mirror Harbour');
  const read=room.scene.userData.harbour;
  const curtains=room.scene.children.find(node=>node.material?.uniforms?.uPolar);
  const sails=room.scene.children.find(node=>node.geometry?.hasAttribute('aState'));
  assert.equal(sails.count,6);
  assert.equal(curtains.visible,false);
  const gates=[[.31,.45],[.52,.223],[.569,.63],[.837,.748]];
  room.press(.397,.703);
  room.wait(.7);
  assert.equal(read().sailing,false);
  for(const [i,point] of gates.entries()){
    room.move(...point,14);room.wait(.2);
    assert.equal(read().cargo,i+1);
    assert.equal(read().awake[i],true);
    assert.equal(Math.floor(sails.geometry.attributes.aState.getW(5)),i+1);
  }
  room.move(.7,.715,10);
  assert.equal(read().voyages,0);
  room.release();room.wait(1);
  assert.equal(read().sailing,false);
  assert.equal(read().lastCargo,4);
  assert.deepEqual(read().aurora,[1,1,1,1]);
  assert.equal(curtains.visible,true);
  room.tap(.397,.703,.7);
  assert.equal(read().lastCargo,1);
  assert.deepEqual(read().aurora,[1,1,1,1]);
  room.wait(20);
  assert.equal(read().dawn,1);
  assert.deepEqual(read().aurora,[0,0,0,0]);
  assert.equal(curtains.visible,false);
  room.press(.397,.703);room.move(.569,.63);room.move(.70,.715);room.release();room.wait(1);
  assert.equal(read().voyages,3);
  assert.deepEqual(read().aurora,[0,0,1,0]);
});

test('Mirror Harbour counts swept contact and abandons the trip if the cast is cancelled',async t=>{
  const room=await open(t,'Mirror Harbour');
  const read=room.scene.userData.harbour;
  room.press(.397,.703);
  room.move(.23,.22);
  assert.equal(read().visits,1);
  room.move(.7,.715);room.cancel();
  assert.equal(read().sailing,false);
  assert.equal(read().voyages,0);
  room.press(.31,.45);room.move(.7,.715);room.release();
  assert.equal(read().voyages,0);
});

test('the quick first stroke uses the press point and disabling zone play retains the earlier worlds',async t=>{
  const fast=await open(t,'Glass Storm');
  fast.tap(.18,.42,.82);fast.wait(2);
  assert.equal(fast.scene.userData.storm().bloom,true);
  const storm=await open(t,'Glass Storm',false);
  storm.press(.18,.42);storm.move(.82,.42,33);storm.release();storm.wait(2);
  const bolt=storm.scene.userData.storm();
  assert.equal(bolt.lit,4);
  assert.equal(bolt.petals,0);
  const port=await open(t,'Mirror Harbour',false);
  port.press(.397,.703);port.move(.569,.63);port.move(.70,.715);port.release();
  assert.equal(port.scene.userData.harbour,undefined);
  const sails=port.scene.children.find(node=>node.geometry?.hasAttribute('aState'));
  assert.equal(sails.count,5);
  assert.ok(sails.instanceMatrix.array.every(Number.isFinite));
});
