// Exercise Debug's three linked interactions through the actual room and
// camera. Run node --test tests/observatory-moon-lake.test.mjs from magic-wand.
import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera} from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

// Keep the cast alive across frames, just as the real header does. Room
// coordinates run from bottom left (0,0) to top right (1,1). — GPT-6.3 Astra
async function visit(t,index,{zonePlay=true,aspect=1.875,fps=30}={}){
  const half=Math.max(1.86,3.78/aspect);
  const camera=new PerspectiveCamera(2*Math.atan(half/8)*180/Math.PI,aspect,.12,60);
  const zone=zones[index],{create}=await zone.load(),room=createRoom(zone,create,{zonePlay});
  t.after(()=>room.dispose());
  let time=0,cast=null,lastX=.5,lastY=.5;
  function frame(x,y,held=false){
    const nx=x*2-1,ny=y*2-1;
    camera.position.set(nx*.23,ny*.14,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();
    if(held||cast){cast??={age:0};Object.assign(cast,{x,y,held});}
    const target=room.update(time,nx,ny,cast,half,camera).target;
    assert(Number.isFinite(target.lengthSq()));
    if(cast)cast.age+=1/fps;
    if(!held)cast=null;
    time+=1/fps;lastX=x;lastY=y;
  }
  function move(x,y,seconds,held=true){
    const a=lastX,b=lastY,n=Math.max(1,Math.round(seconds*fps));
    for(let k=1;k<=n;k++)frame(a+(x-a)*k/n,b+(y-b)*k/n,held);
  }
  function wait(seconds,held=false){move(lastX,lastY,seconds,held);}
  function tap(x,y){frame(x,y,true);frame(x,y);}
  frame(.5,.5);
  return {frame,move,wait,tap,read:room.scene.userData,scene:room.scene};
}

test('crystal orbits feed the loose stones, including when viewed almost edge on',async t=>{
  for(const [zonePlay,aspect] of [[true,1.875],[true,4],[false,1.875]]){
    const {frame,move,wait,tap,read}=await visit(t,13,{zonePlay,aspect});
    wait(2);
    for(const [x,y] of [[.68,.3],[.52,.32],[.32,.3]]){tap(x,y);wait(.3);}
    assert.equal(read.shepherd().rings,0);
    frame(.49,.34,true);move(.25,.27,.6);move(.72,.3,1.5);wait(.4,true);wait(.1);
    const {rings,nursery}=read.shepherd();
    if(zonePlay)assert(rings>=2);else assert.equal(rings,0);
    if(aspect===4)tap(.7,.37);else tap(.72,.32);
    assert.equal(read.shepherd().delivering,rings);
    wait(1.5);
    const result=read.shepherd();
    assert.equal(result.delivering,0);
    assert.equal(result.rings,0);
    if(rings===3)assert.equal(result.moons,2);
    else if(zonePlay)assert(result.nursery>nursery+.65);
    else assert(result.nursery<nursery+.1);
  }
});

test('diggers uncover the wheel, jump in procession and answer again at the next dune without creating sand',async t=>{
  const {read,tap,wait}=await visit(t,14,{fps:24});
  const start=read.sand().total;
  wait(2);
  assert.equal(read.sand().mode,0);
  tap(.35,.48);
  assert.equal(read.sand().digging,1);
  wait(10.3);
  assert(read.sand().digs>0);
  assert.equal(read.sand().mode,3);
  tap(.73,.35);wait(2.3);
  assert.equal(read.sand().landings,6);
  tap(.18,.35);wait(2.3);
  assert.equal(read.sand().landings,12);
  wait(16);
  assert.equal(read.sand().site,1);
  tap(.66,.48);tap(.55,.5);
  assert.equal(read.sand().digging,2);
  wait(6);
  assert(read.sand().mode>0);
  assert(Math.abs(read.sand().total-start)<1e-5);
  const old=await visit(t,14,{zonePlay:false});
  old.tap(.35,.48);old.wait(1);
  assert.equal(old.read.sand().digging,0);
  assert.equal(old.read.sand().digs,0);
});

test('a stone can skip from either sky, bloom, and sprout a matching tree and reef on a second action',async t=>{
  const {read,frame,move,wait,tap,scene}=await visit(t,15);
  wait(.3);frame(.143,.644,true);move(.353,.644,.25);wait(4);
  const before=read.lake();
  assert.equal(before.skips,3);
  assert.equal(before.blooms.length,3);
  assert.equal(before.harvests,0);
  // Day, night and their two reflections share the same active count.
  const paired=[];
  scene.traverse(mesh=>{if(mesh.geometry?.getAttribute('aSoul')?.count===17)paired.push(mesh);});
  assert.equal(paired.length,4);
  assert(paired.every(mesh=>mesh.count===9));
  tap(.528,.55);wait(2);
  assert.equal(read.lake().harvests,1);
  assert.equal(read.lake().trees,before.trees+1);
  assert.equal(read.lake().blooms.length,0);
  assert(paired.every(mesh=>mesh.count===3));
  const bird=await visit(t,15);
  bird.wait(.3);bird.frame(.63,.375,true);bird.move(.43,.375,.25);bird.wait(4);
  assert(bird.read.lake().skips>=2);
  bird.wait(13);
  assert.equal(bird.read.lake().blooms.length,0);
});

test('ordinary throws, quick taps and the earlier lake leave no skip trail',async t=>{
  for(const [zonePlay,x,y] of [[false,.353,.644],[true,.143,.33],[true,.143,.644]]){
    const {read,frame,move,wait}=await visit(t,15,{zonePlay});
    wait(.3);frame(.143,.644,true);move(x,y,.2);wait(3);
    assert.equal(read.lake().skips,0);
    assert.equal(read.lake().blooms.length,0);
  }
});
