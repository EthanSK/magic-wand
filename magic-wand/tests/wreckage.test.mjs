// Ethan: crashed planets "should break up into parts, like a demolition
// simulation, like realistic parts that are in physics objects". These check
// the parts and the physics. They need no display, sensor or connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,IcosahedronGeometry,Quaternion,Vector3} from '../../docs/lib/three-0.185.1/three.module.min.js';
import {genesis} from '../hardware/xiao-wand-dashboard/arrivals.mjs';
import {cosmos} from '../hardware/xiao-wand-dashboard/cosmos.mjs';
import {decodeSpirals} from '../hardware/xiao-wand-dashboard/galaxy.mjs';
import {step,universe} from '../hardware/xiao-wand-dashboard/orbit.mjs';
import {brokenShips,decodeVisitors,historicFleet,salvage} from '../hardware/xiao-wand-dashboard/visitors.mjs';
import {brokenWorlds,looseRings} from '../hardware/xiao-wand-dashboard/worlds.mjs';
import {carve,crack,limit,measure,wreckage} from '../hardware/xiao-wand-dashboard/wreckage.mjs';

const die=seed=>genesis(seed).random;
const near=(actual,expected,within,label)=>assert.ok(Math.abs(actual-expected)<=within,`${label}: ${actual} is not ${expected}`);
const total=(list,value)=>list.reduce((sum,item)=>sum+value(item),0);

// The least a body needs before it can be smashed or run into. — Claude Opus 5.6
const body=(extra={})=>({kind:'world',phase:'orbit',mass:1,radius:.3,scale:1,excited:0,hit:0,moon:null,
  p:new Vector3(),v:new Vector3(),spin:new Vector3(),pose:new Quaternion(),...extra});
const blow=(extra={})=>({way:new Vector3(1,0,0),slide:new Vector3(),power:1.5,loss:2,was:new Vector3(),...extra});
function run(rubble,seconds,bodies=[],each=()=>{}){
  for(let i=0;i<Math.round(seconds/step);i++){
    rubble.advance(step,{bodies,open:1,height:4});
    each();
  }
}

function globe(size=1){
  const xyz=new IcosahedronGeometry(size,2).attributes.position.array,faces=[];
  for(let i=0;i<xyz.length;i+=9)faces.push([0,3,6].map(k=>Array.from(xyz.slice(i+k,i+k+3))));
  return faces;
}
function scattered(count,random){
  const seeds=[];
  while(seeds.length<count){
    const p=[0,1,2].map(()=>1.6*random()-.8);
    if(Math.hypot(...p)<.8)seeds.push(p);
  }
  return seeds;
}
// Half the cross products round the edge. Its length is the area. — Claude Opus 5.6
function area(face){
  const sum=[0,0,0];
  face.forEach((p,i)=>{
    const q=face[(i+1)%face.length];
    for(let k=0;k<3;k++)sum[k]+=(p[(k+1)%3]*q[(k+2)%3]-p[(k+2)%3]*q[(k+1)%3])/2;
  });
  return sum;
}

test('volume, balance and resistance to turning come from the shape of a piece',()=>{
  const cube=[[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],
    [[0,1,0],[0,1,1],[1,1,1],[1,1,0]],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
    [[0,0,1],[1,0,1],[1,1,1],[0,1,1]],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]];
  const {volume,heart,inertia,corners,planes}=measure(cube,[2,1,1]);
  near(volume,2,1e-9,'volume');
  assert.ok(heart.distanceTo(new Vector3(1,.5,.5))<1e-9);
  const [xx,,,,yy,,,,zz]=inertia.elements;
  near(xx,1/6,1e-9,'round the long axis');near(yy,5/12,1e-9,'end over end');near(zz,5/12,1e-9,'end over end');
  assert.equal(corners.length,8);assert.equal(planes.length,6);
});

test('the pieces of a world fit together exactly, with nothing lost between them',()=>{
  const whole=globe(),volume=measure(whole).volume;
  for(const seed of [1,2,3]){
    const parts=crack(whole,scattered(12,die(seed)));
    assert.ok(parts.length>8);
    const measured=parts.map(({solid})=>measure(solid));
    near(total(measured,m=>m.volume),volume,1e-4,'total volume');
    for(const axis of ['x','y','z'])near(total(measured,m=>m.volume*m.heart[axis]),0,1e-4,'balance');
    for(const {solid,cuts} of parts){
      // Every piece is closed all the way round. There is no hollow side.
      for(let k=0;k<3;k++)near(total(solid,face=>area(face)[k]),0,1e-5,'open side');
      for(const face of solid){
        if(!face.cut||Math.hypot(...area(face))<1e-3)continue;
        const {n,d}=face.cut;
        assert.ok(cuts.includes(face.cut));
        assert.ok(parts.some(other=>other.cuts.some(c=>
          Math.abs(c.d+d)<1e-9&&c.n.every((v,k)=>Math.abs(v+n[k])<1e-9))),'a broken face with nothing to match it');
      }
    }
  }
});

test('the drawn surface covers the old world once and every broken face is filled in',()=>{
  function sides({position,cut,index}){
    assert.equal(position.length,cut.length);assert.equal(index.length%3,0);
    assert.ok(position.every(Number.isFinite)&&index.every(i=>i<position.length/3));
    let skin=0,filled=0;
    const closed=[0,0,0];
    for(let i=0;i<index.length;i+=3){
      const face=[0,1,2].map(k=>position.slice(3*index[i+k],3*index[i+k]+3)),a=area(face),size=Math.hypot(...a);
      const inner=cut.slice(3*index[i],3*index[i]+3);
      if(inner.some(Boolean)){filled+=size;assert.ok(a[0]*inner[0]+a[1]*inner[1]+a[2]*inner[2]>-1e-9,'inside out');}
      else skin+=size;
      a.forEach((v,k)=>{closed[k]+=v;});
    }
    return {skin,filled,gap:Math.hypot(...closed)};
  }
  // Cut something a little larger, so no crack stops short of the fine sphere.
  const whole=sides(carve([])),parts=crack(globe(1.1),scattered(10,die(7))).map(({cuts})=>sides(carve(cuts)));
  assert.equal(whole.filled,0);
  near(total(parts,p=>p.skin),whole.skin,1e-4,'surface');
  for(const {filled,gap} of parts){
    assert.ok(filled>.05);
    assert.ok(gap<.04,'a hole in the surface '+gap);
  }
});

test('breaking a world adds no momentum and no spin, and uses only energy the crash lost',()=>{
  const rubble=wreckage(die(5));
  const pose=new Quaternion().setFromAxisAngle(new Vector3(.48,.6,.64),1.1);
  const world=body({p:new Vector3(.2,-.1,.3),v:new Vector3(1,.4,-.2),pose});
  const parts=rubble.smash(world,blow({slide:new Vector3(0,.5,.2)}));
  assert.ok(parts.length>4&&parts.length===rubble.pieces.length);
  near(total(parts,b=>b.mass),1,1e-9,'mass');
  const centre=new Vector3(),momentum=new Vector3(),turning=new Vector3();
  for(const b of parts){centre.addScaledVector(b.p,b.mass);momentum.addScaledVector(b.v,b.mass);}
  assert.ok(momentum.distanceTo(world.v)<1e-6);
  for(const b of parts){
    const lever=b.p.clone().sub(centre),drift=b.v.clone().sub(momentum);
    turning.add(lever.cross(drift).multiplyScalar(b.mass)).add(b.L);
  }
  assert.ok(turning.length()<1e-6);
  const gained=total(parts,b=>.5*b.mass*(b.v.lengthSq()-world.v.lengthSq()));
  assert.ok(gained>.005&&gained<2);
  assert.ok(parts.some(b=>b.spin.length()>.1));
});

test('a square hit crumbles the struck side, and a scrape throws it along the way it was going',()=>{
  function strike(seed,slide){
    const at=new Vector3(-.3,0,0);
    return wreckage(die(seed)).smash(body(),blow({slide})).sort((a,b)=>a.p.distanceTo(at)-b.p.distanceTo(at));
  }
  let small=0,large=0,square=0,scraped=0;
  for(let seed=1;seed<=8;seed++){
    const parts=strike(seed,new Vector3());
    small+=total(parts.slice(0,3),b=>b.mass);large+=total(parts.slice(-3),b=>b.mass);
    square+=total(parts.slice(0,3),b=>b.v.y)/24;
    scraped+=total(strike(seed,new Vector3(0,.8,0)).slice(0,3),b=>b.v.y)/24;
  }
  assert.ok(small<.5*large,`${small} against ${large}`);
  assert.ok(scraped>.1&&scraped>square+.1,`${scraped} against ${square}`);
});

test('a ring and a moon carry on without their planet',()=>{
  const rubble=wreckage(die(9)),was=new Vector3(.4,0,0);
  const look={paint:{family:0,ring:1}},moon={p:new Vector3(.6,0,0),v:new Vector3(0,.5,0),q:new Quaternion(),size:.04};
  rubble.smash(body({look,moon}),blow({was}));
  const loose=rubble.pieces.at(-1);
  assert.ok(loose.moon&&loose.p.equals(moon.p)&&loose.v.distanceTo(new Vector3(.4,.5,0))<1e-9);
  assert.equal(rubble.rings.length,1);assert.ok(rubble.rings[0].v.equals(was));
  for(let i=0;i<3;i++)rubble.smash(body({look}),blow());
  assert.equal(rubble.rings.length,2);
  rubble.pieces.length=0;run(rubble,5.6);assert.equal(rubble.rings.length,0);
});

test('a loose piece knocks a whole world away, and shatters again if it hits hard enough',()=>{
  const rubble=wreckage(die(4)),target=body({p:new Vector3(1,0,0)});
  const parts=rubble.smash(body({v:new Vector3(2,0,0)}),blow({loss:.3}));
  run(rubble,1,[target],()=>{
    target.p.addScaledVector(target.v,step);
    for(const b of rubble.pieces)assert.ok(b.p.distanceTo(target.p)>.2);
  });
  assert.ok(target.v.x>.3&&target.hit>0);
  assert.equal(rubble.pieces.length,parts.length);

  const big=parts.reduce((a,b)=>a.mass>b.mass?a:b),{mass}=big;
  rubble.pieces.splice(0,rubble.pieces.length,big);
  big.p.set(0,0,0);big.v.set(8,0,0);big.L.set(0,0,0);big.age=.5;
  run(rubble,.3,[body({mass:3,p:new Vector3(1.2,0,0)})]);
  assert.equal(big.phase,'gone');
  assert.ok(rubble.pieces.length>1&&rubble.pieces.every(b=>b.generation>0));
  near(total(rubble.pieces,b=>b.mass),mass,1e-9,'mass after the second break');
});

test('a hole swallows pieces and feeds on them, a star melts them, and gas only slows them down',()=>{
  let fed=0;
  const hole=body({kind:'void',axis:{turn:1},mass:2.8,radius:.33});
  let rubble=wreckage(die(2),{feed:well=>{assert.equal(well,hole);fed++;}});
  let parts=rubble.smash(body({p:new Vector3(.95,0,0)}),blow({loss:.3})),strain=0;
  run(rubble,8,[hole],()=>{strain=Math.max(strain,...rubble.pieces.map(b=>b.strain));});
  const swallowed=parts.filter(b=>b.phase==='gone'&&b.well===hole);
  assert.ok(swallowed.length>.7*parts.length,`${swallowed.length} of ${parts.length}`);
  assert.ok(fed>0&&strain>.5);

  const star=body({kind:'star',radius:.25,p:new Vector3(.6,0,0)});
  rubble=wreckage(die(2));parts=rubble.smash(body({v:new Vector3(1.2,0,0)}),blow({loss:.3}));
  run(rubble,1,[star]);
  assert.ok(parts.some(b=>b.phase==='gone')&&star.hit>0);
  assert.ok(parts.every(b=>b.phase==='gone'||b.scale<1));

  const cloud=body({kind:'cloud',mass:.42,radius:.5,p:new Vector3(.4,0,0)});
  rubble=wreckage(die(2));parts=rubble.smash(body({v:new Vector3(1.5,0,0)}),blow({loss:.3}));
  run(rubble,.5,[cloud]);
  assert.ok(cloud.v.x>.05&&cloud.hit>0);
  assert.ok(parts.every(b=>b.phase==='orbit'));
});

test('old pieces drift away over the rim instead of vanishing in view',()=>{
  const rubble=wreckage(die(8)),parts=rubble.smash(body(),blow({loss:1}));
  run(rubble,45);
  assert.equal(rubble.pieces.length,0);
  for(const {phase,p} of parts){
    assert.equal(phase,'gone');
    assert.ok(Math.hypot(p.x,p.y)>4.7||Math.abs(p.y)>4.4,p.toArray().join());
  }
});

// ---- In the sky itself ----
// Two worlds with nothing else in the way. — Claude Opus 5.6
function alone(first,second,seed=null){
  const sim=universe(0,seed),pick=[];
  for(const kind of [first,second])pick.push(sim.bodies.find(b=>b.kind===kind&&!pick.includes(b)));
  for(const other of sim.bodies)if(!pick.includes(other))other.phase='waiting';
  return [sim,...pick];
}
function collide([sim,a,b],speed,offset=0){
  const reach=.47*(a.radius+b.radius);
  for(const [one,side] of [[a,-1],[b,1]]){
    one.phase='orbit';one.scale=1;one.elapsed=0;one.spin.set(0,0,0);
    one.p.set(side*reach,side*offset,0);one.v.set(-side*speed/2,0,0);
  }
}
const idle=new Vector3(0,-2.9,0);

test('how hard two worlds meet decides whether neither, one or both of them break',()=>{
  for(const [speed,lost] of [[1.4,[]],[7.5,['ocean']],[9.4,['ocean','rings']]]){
    const set=alone('rings','ocean'),[sim]=set;
    collide(set,speed);sim.update(step,idle,null,1);
    assert.deepEqual([...new Set(sim.pieces.map(b=>b.kind))].sort(),lost,'at '+speed);
    assert.deepEqual(set.slice(1).filter(b=>b.phase==='gone').map(b=>b.kind).sort(),lost);
    assert.equal(sim.rings.length,lost.includes('rings')?1:0);
    assert.equal(sim.bodies.length,7);assert.equal(sim.flares.length,9);
    if(lost.length)near(sim.flares[0].way.length(),1,1e-9,'direction of the dust');
  }
});

test('stars and galaxies never turn into rocks',()=>{
  for(const [a,b] of [['spiral','whorl'],['rings','sun']]){
    const set=alone(a,b),[sim]=set;
    collide(set,6);sim.update(step,idle,null,1);
    assert.equal(set[2].phase,'gone');assert.equal(sim.pieces.length,0);
  }
});

test('the world in the hand survives a crash that would otherwise break both',()=>{
  const set=alone('rings','ocean'),[sim,rings,ocean]=set;
  collide(set,14);sim.update(step,rings.p.clone(),{held:true},1);
  assert.equal(sim.caught,rings);assert.equal(rings.phase,'orbit');assert.equal(ocean.phase,'gone');
  assert.ok(sim.pieces.length>3&&sim.pieces.every(b=>b.kind==='ocean'));
});

test('a crash falls the same way at 30 and 120 Hz',()=>{
  function crash(rate){
    const set=alone('rings','ocean'),[sim]=set;
    collide(set,9.4,.12);
    for(let i=0;i<rate*2;i++)sim.update(1/rate,idle,null,1);
    return sim.pieces;
  }
  const slow=crash(30),fast=crash(120);
  assert.ok(slow.length>6);assert.equal(slow.length,fast.length);
  slow.forEach((b,i)=>assert.ok(b.p.distanceTo(fast[i].p)<1e-8&&b.q.angleTo(fast[i].q)<1e-6));
});

test('a piece can be picked up, carried and thrown like a whole world',()=>{
  const set=alone('rings','ocean'),[sim]=set;
  collide(set,9.4);
  for(let i=0;i<40;i++)sim.update(step,idle,null,1);
  const piece=sim.pieces.reduce((a,b)=>a.radius>b.radius?a:b),depth=1-piece.p.z/8;
  const aim=new Vector3(piece.p.x/depth,piece.p.y/depth,0),cast={held:true};
  assert.equal(sim.nearest(aim),piece);
  assert.equal(sim.update(step,aim,cast,1),piece);assert.equal(sim.caught,piece);
  const start=piece.p.x;
  for(let i=0;i<60;i++){aim.x+=.02;sim.update(step,aim,cast,1);}
  assert.equal(sim.caught,piece);assert.ok(piece.p.x>start+.6);
  cast.held=false;sim.update(step,aim,cast,1);
  assert.equal(sim.caught,null);assert.ok(piece.v.x>1);
});

test('crash after crash stays inside one fixed budget and never blows up',()=>{
  const set=alone('rings','ocean'),[sim]=set;
  let most=0;
  for(let n=0;n<20;n++){
    collide(set,8+2*(n%5),.2*Math.sin(n));
    for(let i=0;i<24;i++){
      sim.update(step,idle,null,1);
      most=Math.max(most,sim.pieces.length);
      assert.ok(sim.pieces.length<=limit&&sim.rings.length<=2);
      for(const b of sim.pieces){
        assert.ok([b.p,b.v,b.L,b.q].every(v=>v.toArray().every(Number.isFinite)));
        assert.ok(b.v.length()<=12+1e-9,`speed after impact ${n} at step ${i}: ${b.v.length()}`);
        assert.ok(b.spin.length()<=9+1e-9,`spin after impact ${n} at step ${i}: ${b.spin.length()}`);
        assert.ok(b.p.length()<9&&b.mass>0);
      }
    }
  }
  assert.ok(most>.7*limit);
});

test('the pieces get the sky to themselves for a while before anything new arrives',()=>{
  const set=alone('world','world',3),[sim,a,b]=set;
  collide(set,6);sim.update(step,idle,null,1);
  const lost=a.phase==='gone'?a:b;
  assert.equal(lost.phase,'gone');assert.ok(sim.pieces.length>3);
  for(let i=0;i<300;i++)sim.update(step,idle,null,1);
  assert.equal(lost.phase,'gone');
  for(let i=0;i<30;i++)sim.update(step,idle,null,1);
  assert.equal(lost.phase,'arriving');
});

// ---- Spacecraft and the picture ---- — Claude Opus 5.6
const asset=name=>{
  const file=readFileSync(new URL('../hardware/xiao-wand-dashboard/'+name,import.meta.url));
  return file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
};
const fleet={...decodeVisitors(asset('visitors.bin')),...historicFleet()};

test('a spacecraft comes apart into its own panels and tanks, every plate used exactly once',()=>{
  for(const kind of ['station','voyager','asteroid','cassini','webb','soyuz']){
    const {index,attributes}=fleet[kind],used=new Int32Array(attributes.position.count);
    const random=die(6),heaps=salvage(fleet)(kind,any=>Array.from({length:7},()=>any()),random);
    assert.ok(heaps.length>1);
    for(const i of index.array)used[i]++;
    for(const {min,max,faces} of heaps){
      assert.ok(faces.length&&faces.length%3===0);
      for(const i of faces){
        used[i]--;
        for(let k=0;k<3;k++){const v=attributes.position.array[3*i+k];assert.ok(v>=min[k]&&v<=max[k]);}
      }
    }
    assert.ok(used.every(n=>n===0),kind);
  }
  assert.equal(salvage({})('station',()=>[],die(1)),null);
});

test('a smashed ship flies apart on its own plates, and the asteroid breaks like rock',()=>{
  const rubble=wreckage(die(3),{dismantle:salvage(fleet)});
  const ship=rubble.smash(body({kind:'cassini',hull:true,radius:.35}),blow());
  assert.equal(total(ship,b=>b.faces.length),fleet.cassini.index.count);
  assert.ok(ship.every(b=>b.mass>0&&b.radius>0&&!b.solid));
  const rock=rubble.smash(body({kind:'asteroid',hull:true,radius:.35}),blow());
  assert.ok(rock.length>4&&rock.every(b=>b.solid&&!b.faces));
  run(rubble,2,[],()=>{for(const b of rubble.pieces)assert.ok(b.p.toArray().every(Number.isFinite));});
});

const count=(text,part)=>text.split(part).length-1;

test('each piece borrows one mesh, wears the old surface and gives the mesh back',()=>{
  const space=new Group(),draw=brokenWorlds(space,{}),sun=body({kind:'sun',p:new Vector3(-2,1,1),radius:.22});
  assert.equal(space.children.length,3);
  for(const {material:{fragmentShader}} of space.children){
    // The whole planet's own shader paints the outside of its pieces.
    for(const part of ['void main(){','void skin(){','void inside(){'])assert.equal(count(fragmentShader,part),1,part);
    assert.ok(!fragmentShader.includes('varying vec2 st')&&!fragmentShader.includes('varying float width'));
  }
  for(const kind of ['ocean','rings','asteroid']){
    const [piece]=wreckage(die(3)).smash(body({kind,p:new Vector3(.5,.2,0)}),blow());
    for(let again=0;again<2;again++){
      const view=draw(piece,1);
      view.paint(sun,new Vector3(0,0,8),150);
      const [mesh,...others]=space.children.filter(o=>o.visible);
      assert.equal(others.length,0);assert.ok(mesh.position.equals(piece.p)&&mesh.scale.x===piece.size);
      assert.ok(mesh.geometry.index.count>30);
      assert.equal(mesh.geometry.attributes.cut.count,mesh.geometry.attributes.position.count);
      view.release();assert.ok(!mesh.visible);
    }
  }
  assert.equal(space.children.length,3);
});

test('clearing up a piece of a ship leaves the hull it shares intact',()=>{
  const space=new Group(),draw=brokenShips(space,fleet,{}),hull=fleet.cassini;
  assert.equal(count(space.children[0].material.fragmentShader,'void main(){'),1);
  assert.equal(count(space.children[0].material.fragmentShader,'void hull(){'),1);
  const [piece]=wreckage(die(3),{dismantle:salvage(fleet)}).smash(body({kind:'cassini',hull:true}),blow());
  const view=draw(piece),[mesh]=space.children,torn=mesh.geometry;
  view.paint(body({kind:'sun'}),new Vector3(0,0,8),150,1,body({kind:'void'}));
  assert.equal(torn.attributes.position,hull.attributes.position);assert.equal(torn.index.count,piece.faces.length);
  let kept=null;
  torn.addEventListener('dispose',()=>{kept=Object.keys(torn.attributes);});
  view.release();
  assert.deepEqual(kept,[]);assert.ok(hull.attributes.position&&hull.attributes.normal);
});

test('loose rings lose the shadow of the planet that has gone, and are put away afterwards',()=>{
  const space=new Group(),draw=looseRings(space),sun=body({kind:'sun',p:new Vector3(1,1,1),radius:.2});
  for(const set of space.children)for(const {isMesh,material} of set.children){
    if(isMesh)assert.ok(material.fragmentShader.includes('void skin(){')&&!material.fragmentShader.includes('smoothstep(.93'));
  }
  const rubble=wreckage(die(1));
  rubble.smash(body({kind:'rings'}),blow());
  draw(rubble.rings,sun,new Vector3(0,0,8),150);
  assert.equal(space.children.filter(o=>o.visible).length,1);
  draw([],sun,new Vector3(0,0,8),150);
  assert.ok(space.children.every(o=>!o.visible));
});

test('the live sky draws the wreckage when a world is swung into the others',()=>{
  const scene=new Group(),eye=new Vector3(0,0,8);
  const discs={geometry:decodeSpirals(asset('spirals.bin')),maps:{}};
  const draw=cosmos(scene,die(1),{},new Group(),discs,{...fleet},{draw:()=>false},0,3);
  let seen=0,cast=null;
  // Swing whatever is caught in a wide circle, and let go every three seconds.
  for(let i=0;i<2400&&seen<60;i++){
    const beat=i%90,turn=i/6;
    if(!beat)cast=null;
    if(beat===1)cast={held:true,fade:0,x:.5,y:.5,startX:.5};
    if(cast)cast.age=(beat-1)/30;
    draw(i/30,.33*Math.cos(turn),.5*Math.sin(turn),cast,1,900,1.6,1,eye,0);
    const pieces=[];
    scene.traverse(o=>{if(o.visible&&o.geometry?.attributes.cut)pieces.push(o);});
    if(pieces.length)seen++;
    assert.ok(pieces.length<=limit);
    for(const {position,scale,geometry} of pieces){
      assert.ok(position.toArray().every(Number.isFinite)&&scale.x>0&&geometry.index.count>0);
    }
  }
  assert.equal(seen,60);
});
