// Ethan's "drag it right and it actually goes right". Camera and pointer use
// the same aperture, in world units at the centre of the orbital plane.
import {Vector3,Quaternion} from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {planEntry,approach,genesis} from './arrivals.mjs';
import {flightAt,waypoint} from './flights.mjs';
import {intersectsTide,tidalStream,advanceTide} from './tides.mjs';
import {wreckage} from './wreckage.mjs';

export const step=1/120;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const smooth=q=>q*q*(3-2*q);
export const visiting=['station','shuttle','saucer','telescope','tug','sail','lander','ark','habitat',
  'voyager','explorer','asteroid','skiff','clipper','relic','rover','yard','courier','capsule'];
export function halfHeight(open,aspect,hover=0,zoom=0){
  const wide=Math.max((2.68+1.13*open)*(1-hover*(.113-.069*open)),(3.94-.22*hover)/aspect);
  // After the room opens, move up to the brass rim. The playable sky and
  // the hand share this projection, including every intermediate frame.
  return wide+(Math.min(wide,3.78/aspect)-wide)*zoom;
}
export function aimPoint(handX,handY,open,out=new Vector3(),aspect=1.6,hover=0,zoom=0){
  const half=halfHeight(open,aspect,hover,zoom);
  const x=handX*half*aspect,y=handY*half;
  const scale=Math.max(1,Math.hypot(x,y)/3.11);
  return out.set(x/scale,y/scale,0);
}

const layout=[
  // material, mass, contact radius, start, sideways velocity
  ['spiral',1.85,.49,-1.72,.68,-.28,-.13,-.38],
  ['rings',1.26,.47,1.81,.84,.18,.15,-.33],
  ['ocean',.78,.38,-.42,-.86,.4,.36,.14],
  // A little nearer than Earth, so the observer sees the continents lit
  // from this star's actual position on first approach.
  ['sun',1.05,.224,-2.11,-.54,.94,.18,.39],
  ['void',2.8,.33,.1,1.08,-.42,-.33,-.08],
  ['whorl',1.54,.43,1.74,-.83,-.23,-.26,.36],
  [visiting[0],.56,.35,-2.8,0,0,0,0],
];

// The generated part of the sky. Each slot is refilled by the engine in
// arrivals.mjs whenever its occupant is swallowed, smashed or moves on.
const crowd=['world','world','world','world','star','cloud','cloud'];
const calm=.33; // Resting size of the big hole.
// How fast a square hit has to be to break the lighter world. — Claude Opus 5.6
const breaking=3.15;
// Galaxies come apart as stars and stars blow up. Anything else is solid. — Claude Opus 5.6
const crumbles=b=>!['spiral','whorl','star','sun'].includes(b.kind);

export const moonExposure=.8;
export const moonLanes=[.6,-.6,.6].map((tilt,i)=>({
  gap:.34+.156*i,tilt,flat:Math.sqrt(1-tilt*tilt)
}));
const planet=b=>b&&!b.shard&&b.phase==='orbit'&&(b.kind==='rings'||b.kind==='ocean'||b.kind==='world');

function moonFlight(bodies,rubble){
  // These are links to the existing solids. Keep the normal collisions, spin,
  // melting, tides and recycling in charge, even when a moon is in flight.
  const moons=[],offset=new Vector3(),velocity=new Vector3();
  let interval=0,enabled=true;
  const loose=b=>b.solid&&b.phase==='orbit'&&!b.well&&!b.free&&b.radius>.033&&b.reach<.44
    &&!moons.some(m=>m.piece===b);

  function laneFor(world){
    // The next arc shows where the new moon will go. Leave gaps between
    // them so that a player can pick one out again with the beam.
    return moonLanes.find(lane=>!moons.some(m=>m.world===world&&m.lane===lane));
  }
  function bind(world,piece){
    const lane=laneFor(world);
    offset.subVectors(piece.p,world.p);
    velocity.subVectors(piece.v,world.v);
    const spin=offset.x*velocity.y-offset.y*velocity.x;
    const sense=moons.find(m=>m.world===world)?.sense??(spin<0?-1:1);
    // Keep a short history on the physics clock so a slower display
    // shows the same arc and a pause never draws a line across the sky.
    const path=new Float32Array(3*Math.round(moonExposure/step));
    for(let i=0;i<path.length;i+=3)piece.p.toArray(path,i);
    moons.push({world,piece,lane,sense,age:0,flight:0,head:0,path});
    piece.stay=Math.max(piece.stay,piece.age+12);
    interval=.16;
  }
  function gather(world){
    // Give the actual explosion room to scatter first. Sweeping a planet
    // through loose rock then collects the largest nearby pieces in turn.
    let best=0,pick;
    for(const piece of rubble.pieces){
      if(piece.age<.2||!loose(piece))continue;
      const gap=piece.p.distanceTo(world.p)-world.radius;
      if(gap>1.2)continue;
      const score=piece.radius/(.5+gap);
      if(score>best){pick=piece;best=score;}
    }
    if(pick)bind(world,pick);
  }
  function dock(held){
    if(!held?.shard||!loose(held))return null;
    let nearest=null,gap=.81;
    for(const b of bodies)if(planet(b)){
      const d=held.p.distanceTo(b.p)-b.radius;
      if(d<gap){gap=d;nearest=b;}
    }
    return nearest;
  }
  function letGo(held,flick){
    if(!enabled)return;
    const speed=Math.hypot(flick.x,flick.y);
    if(speed<3){
      // Gently put a hand-picked fragment beside another planet to give
      // it a moon. A planet released gently keeps the ones it has.
      if(moons.length>=moonLanes.length)return;
      const nearest=dock(held);
      if(nearest)bind(nearest,held);
    }else for(const m of moons)if(m.world===held&&!m.flight){
      // Fling the planet to send its moons on ahead. Their different
      // tangential velocities give the volley a natural spread.
      const {piece}=m;
      velocity.set(flick.x,flick.y,0).setLength(Math.min(10,4+.55*speed));
      piece.v.multiplyScalar(.47).add(velocity).clampLength(0,12);
      piece.heat=Math.max(.78,piece.heat);
      m.flight=step;
    }
  }
  function advance(held,age){
    if(!enabled)return;
    if(interval>0)interval-=step;
    for(let i=moons.length-1;i>=0;i--){
      const m=moons[i],{world,piece,lane,sense}=m;
      if(piece===held||piece.phase!=='orbit'||piece.well||piece.free||m.flight>moonExposure){
        moons.splice(i,1);continue;
      }
      m.head=(m.head+3)%m.path.length;
      piece.p.toArray(m.path,m.head);
      if(m.flight){m.flight+=step;continue;}
      offset.subVectors(piece.p,world.p);
      if(!planet(world)||offset.lengthSq()>4){moons.splice(i,1);continue;}
      m.age+=step;
      // Resolve the hand's pull in an inclined plane. Correct *velocity*
      // towards a circular orbit, so the rock curves in from where it was
      // struck and can still be knocked loose. Larger orbits turn slower.
      const {tilt,flat,gap}=lane;
      const x=offset.x,y=offset.y*flat+offset.z*tilt;
      const r=Math.max(.001,Math.hypot(x,y)),radius=world.radius+gap;
      const v=sense*1.85/Math.sqrt(radius),pull=5*(radius-r);
      const up=(x*v+y*pull)/r,depth=5*(offset.y*tilt-offset.z*flat);
      velocity.set((x*pull-y*v)/r,up*flat-depth*tilt,up*tilt+depth*flat).add(world.v);
      piece.v.lerp(velocity,1-Math.exp(-step*15));
    }
    if(moons.length<moonLanes.length&&interval<=0&&age>.18&&planet(held))gather(held);
  }
  function guide(held){
    if(!enabled||!held||moons.length>=moonLanes.length)return null;
    const world=planet(held)?held:dock(held);
    if(!world)return null;
    return {world,lane:laneFor(world),sense:moons.find(m=>m.world===world)?.sense??1};
  }
  function setEnabled(value){
    enabled=value;
    // Switching back to the original sky cuts the links only. The player
    // keeps the planet in hand and the fragments coast at their own speeds.
    if(!enabled){moons.length=0;interval=0;}
  }
  return {moons,letGo,advance,guide,setEnabled};
}

// Play-scale gravity, collisions and throws use the same fixed step even on
// a slow display. All particles and bodies are recycled. — GPT-6.3 Astra
//
// Without a seed this is the original seven bodies, exactly as before. The
// live sky passes one, which adds the generated crowd, a second black hole
// that comes to find the first, and a new identity for each return.
//
// `dismantle` takes a spacecraft apart into its own panels and tanks. The
// meshes live with the picture, so a test can leave it out. The picture also
// keeps `pose` up to date, so a world breaks the way up it was being shown. — Claude Opus 5.6
export function universe(firstPass=0,seed=null,dismantle=null){
  const make=([kind,mass,radius,x,y,z,vx,vy])=>({
    kind,mass,radius,p:new Vector3(x,y,z),v:new Vector3(vx,vy,.06),spin:new Vector3(),pose:new Quaternion(),moon:null,
    home:new Vector3(x,y,z),wake:new Vector3(),excited:0,hit:0,scale:1,breakup:null,phase:'orbit',elapsed:0,entry:new Vector3()
  });
  const bodies=layout.map(make);
  const visitor=bodies.at(-1);
  visitor.phase='waiting';visitor.scale=0;visitor.hull=true;
  const hole=bodies.find(b=>b.kind==='void');
  const fate=seed===null?null:genesis(seed),wells=[hole];
  let rogue=null,merger=null,patience=0,lastHover=null,hull=null;
  // Ethan: "the black holes should probably rotate like its axis right now.
  // It's stuck". The old disc could only wobble after a throw and then went
  // back. A spinning disc that is pulled on swings its axis round steadily.
  const axis=(roll,turn)=>({roll,turn,phase:roll*3,lean:0,tilt:.26});
  hole.axis=axis(.19,1);
  function dress(b,look){
    b.look=look;b.radius=look.radius;b.mass=look.mass;
    b.stay=fate.between(34,84);
  }
  if(fate){
    hull=fate.fleet(visiting);
    for(const slot of crowd){
      const b=make([slot,1,.2,0,0,0,fate.between(-.3,.3),fate.between(-.25,.25)]);
      b.slot=slot;dress(b,fate.look(slot));
      b.p.copy(fate.place(b,bodies).home);
      bodies.splice(-1,0,b);
    }
    rogue=make(['rogue',1.5,.2,0,0,0,0,0]);
    rogue.axis=axis(1.2,-1.35);rogue.phase='waiting';rogue.scale=0;rogue.stay=0;
    bodies.splice(-1,0,rogue);wells.push(rogue);
    patience=fate.between(8,13);
    bodies.find(b=>b.kind==='sun').slot='sun';
  }
  const gas=b=>b.kind==='cloud';
  let arrival=2.7,index=firstPass,life=0,side=1,course=0,guidance=1;
  function arrive(height){
    const pass=flightAt(index,visiting.length);
    side=pass.side;course=pass.course;guidance=1;
    visitor.kind=hull?hull():visiting[pass.ship];
    waypoint(course,0,visitor.home,side);
    visitor.approach=planEntry(index++,visitor,bodies,side,height);
    if(visitor.approach.mode==='jump')guidance=0;
    visitor.phase='arriving';visitor.elapsed=visitor.hit=visitor.excited=life=0;
    visitor.spin.set(0,0,0);visitor.wake.set(0,0,0);
  }
  const delta=new Vector3(),normal=new Vector3(),impulse=new Vector3(),target=new Vector3();
  const trailVelocity=new Vector3(),previous=new Vector3(),cross=new Vector3();
  const flares=Array.from({length:9},()=>({p:new Vector3(),v:new Vector3(),age:2,energy:0}));
  let eventIndex=0,held=null,lit=null,lastCast=null,carry=0,throwTime=0,clock=0;
  let excluded=null,gripAge=0,swallowed=0;
  // Pieces of broken worlds have their own dice, so a crash never changes
  // which planet the engine deals next.
  const rubble=wreckage(genesis((seed??firstPass)+20983).random,{dismantle,feed:well=>burst(well,'jet',.42)});
  const flight=moonFlight(bodies,rubble);
  function nearest(aim){
    let best=null,score=Infinity;
    function consider(body,wide,spare,handicap){
      if(body.phase!=='orbit'||body.scale<.16)return;
      const z=1-body.p.z/8;
      const distance=Math.hypot(body.p.x/z-aim.x,body.p.y/z-aim.y);
      const reach=body.radius*wide/z+spare;
      if(body===excluded){
        if(distance>reach+.16)excluded=null;
        return;
      }
      const d=distance/reach,rank=d+handicap;
      if(d<1&&rank<score){best=body;score=rank;}
    }
    for(const body of bodies){
      const broad=body.kind==='rings'||body.kind==='whorl'||body.kind==='spiral'||body===visitor||gas(body);
      // A world in front of a nebula is what the hand is pointing at.
      consider(body,broad?1.56:1.09,.12,gas(body)?.7:0);
    }
    // Catch a loose piece and throw it like anything else. A whole world
    // under the same hand comes first.
    for(const piece of rubble.pieces)if(piece.age>.2)consider(piece,1.2,.06,.25);
    return best;
  }
  function burst(b,type,energy){
    const f=flares[eventIndex++%flares.length];
    f.p.copy(b.p);f.v.copy(b.v).multiplyScalar(.17).clampLength(0,1.2);
    f.age=0;f.energy=energy;f.type=type;f.kind=b.kind;f.source=b;f.look=b.look;f.way=f.slide=null;
    return f;
  }
  function remove(b,phase,well=hole){
    // An uninterrupted hold stays live after a loss. Leave the beam free
    // until the hand clears the hole or another object enters its path.
    // Count only a planet fed by the hand or swallowed by a held black
    // hole. An idle sky can keep evolving without changing zones by itself.
    if(phase==='infall' && (held===b || held===well))swallowed++;
    if(b===held){held=null;excluded=well;}
    if(b===lit)lit=null;
    b.phase=phase;b.elapsed=0;
    if(phase==='infall'){
      b.entry.subVectors(b.p,well.p);
      b.stream=tidalStream(b,well);
    }
    else b.entry.copy(b.p);
  }
  // How far out a body is, where 1 is the edge of the space it may use.
  function edgeOf(b,open,height){
    const max=3.53-b.radius;
    const top=Math.min(max,1.8+open*1.56-b.radius*.55,Math.max(.54,height-.88*b.radius));
    return Math.hypot(b.p.x/max,b.p.y/top,b.p.z/1.45);
  }
  // A new arrival crosses the brass rim at full size and at speed, instead
  // of growing out of nothing inside the sky.
  function enter(b,side){
    fate.place(b,bodies);
    b.p.set(4.5*side,b.home.y*.42,b.home.z*.6);
    b.v.set(-side*fate.between(1.7,2.3),fate.between(-.2,.2),0);
    b.spin.set(fate.between(-.6,.6),fate.between(-.9,.9),fate.between(-.6,.6));
    b.wake.copy(b.v);
    b.hit=b.excited=b.elapsed=0;b.scale=1;b.phase='arriving';
  }

  // Ethan: "There should be black holes able to collide." Once they are this
  // close they cannot get apart. They circle each other, losing energy as
  // ripples in space, faster and faster until they touch. The gap shrinks as
  // the fourth root of the time left. That is the real rule, and it is why
  // the end is so sudden. The pair moves as one body, so the hand can still
  // drag it around while it happens.
  const fuse=3.3;
  function capture(){
    const total=hole.mass+rogue.mass;
    delta.subVectors(rogue.p,hole.p);impulse.subVectors(rogue.v,hole.v);
    const swing=delta.x*impulse.y-delta.y*impulse.x,from=Math.max(.3,Math.hypot(delta.x,delta.y));
    merger={age:0,from,angle:Math.atan2(delta.y,delta.x),depth:delta.z,sense:swing<0?-1:1,
      rate:clamp(Math.abs(swing)/(from*from),.4,5),centre:new Vector3().copy(hole.p).addScaledVector(delta,rogue.mass/total)};
    hole.v.multiplyScalar(hole.mass).addScaledVector(rogue.v,rogue.mass).multiplyScalar(1/total);
    if(held===rogue){held=null;excluded=hole;}
    if(lit===rogue)lit=null;
    rogue.phase='binary';rogue.elapsed=0;
  }
  function inspiral(){
    const m=merger,total=hole.mass+rogue.mass;
    m.age+=step;m.centre.copy(hole.p);
    const left=Math.max(0,1-m.age/fuse),gap=m.from*Math.pow(left,.25);
    const settle=smooth(Math.min(1,m.age/.7));
    m.rate+=(Math.min(17,3.1*Math.pow(Math.max(.2,gap),-1.5))-m.rate)*(1-Math.exp(-step*6));
    m.angle+=m.sense*m.rate*step;
    const c=Math.cos(m.angle),s=Math.sin(m.angle);
    // Tip the orbit back a little, so they pass in front of one another.
    delta.set(c*gap,s*gap*(1-.2*settle),s*gap*.5*settle+m.depth*(1-settle));
    hole.p.copy(m.centre).addScaledVector(delta,-rogue.mass/total);
    rogue.p.copy(m.centre).addScaledVector(delta,hole.mass/total);
    rogue.v.copy(hole.v);
    hole.hit=Math.max(hole.hit,.16+.5*(1-left));rogue.hit=hole.hit;
    if(gap<.27)merge();
  }
  function merge(){
    const {angle,centre}=merger;
    // Anything still falling into the small hole now falls into both.
    for(const b of bodies)if(b.stream?.into===rogue){
      delta.subVectors(rogue.p,centre);
      for(const s of b.stream.slices)(s.exit||s.p).add(delta);
      b.stream.into=hole;
    }
    hole.p.copy(centre);
    rogue.phase='waiting';rogue.scale=0;rogue.hit=0;merger=null;
    patience=fate.between(26,44);
    // The areas of two horizons add up, not their widths. Uneven pairs also
    // recoil. Afterwards ours works its way back to its usual size.
    hole.radius=Math.hypot(hole.radius,rogue.radius);
    hole.v.x+=1.5*Math.cos(angle+1.2);hole.v.y+=1.1*Math.sin(angle+1.2);
    hole.hit=1;hole.quake=0;hole.axis.lean+=.5;
    burst(hole,'merger',1.35);
    for(const b of bodies){
      if(b===hole||b.phase!=='orbit')continue;
      delta.subVectors(b.p,centre);
      b.v.addScaledVector(delta,1.5/(.5+delta.lengthSq()));
      b.hit=Math.max(b.hit,.3);
    }
    rubble.blast(centre,1.7);
  }
  // The second hole. It circles for a while, long enough to catch and throw,
  // then its path tightens round the first one.
  function wander(){
    if(rogue.phase==='waiting'){
      if((patience-=step)>0)return;
      rogue.home.set(hole.p.x>0?-2:2,fate.between(-.5,1.1),fate.between(-.5,.1));
      rogue.p.set(Math.sign(rogue.home.x)*4.6,rogue.home.y*.5,-.2);
      rogue.v.set(-Math.sign(rogue.home.x)*1.9,0,0);rogue.spin.set(0,0,0);
      rogue.scale=1;rogue.phase='arriving';rogue.elapsed=rogue.hit=rogue.excited=0;patience=9;
    }else if(rogue.phase==='orbit'&&rogue!==held)patience-=step;
  }
  function recycle(b){
    b.elapsed+=step;
    if(b.phase==='infall'){
      const well=b.stream.into,fraction=advanceTide(b.stream,step,well.radius);
      b.hit=0;b.spin.multiplyScalar(Math.exp(-step*3));
      // Loose material follows the moving well. Its outer edge may
      // extend past the limit on intact bodies during a quick throw.
      b.p.copy(well.p).add(b.stream.centre.p);
      if(!b.stream.fed&&fraction>.24){
        b.stream.fed=true;
        burst(well,'jet',.57);well.hit=.57;
      }
      if(fraction===1){
        b.stream=null;b.scale=0;b.phase='gone';b.elapsed=0;
      }
    }else{
      b.scale=0;
      if(b===visitor){b.phase='waiting';b.approach=null;arrival=1.35;return;}
      // Leave time to watch the pieces go before anything takes its place.
      if(b.elapsed<(b.breakup?1.28:fate&&b.smashed?2.6:.68))return;
      b.breakup=null;b.smashed=false;
      if(fate){
        // Something else comes instead. A star that was blown apart leaves
        // a small, fast remnant behind.
        if(b.slot)dress(b,fate.look(b.slot,b.exploded&&b.slot==='star'?'remnant':undefined));
        b.exploded=false;
        enter(b,b.entry.x>0?-1:1);
        return;
      }
      // Come back from the opposite rim. Use a tangential component to
      // avoid shooting straight through the same collision again.
      const angle=Math.atan2(-b.entry.y,-b.entry.x)+.26;
      const c=Math.cos(angle),s=Math.sin(angle);
      b.p.set(c*3.5,s*3.5,-.1);
      b.v.set(-1.65*c-.68*s,-1.65*s+.68*c,.25);
      b.spin.set(.3,-.45,.7);b.hit=0;b.elapsed=0;b.phase='arriving';
    }
  }
  function pair(a,b){
    if(a.phase!=='orbit'||b.phase!=='orbit')return;
    delta.subVectors(b.p,a.p);
    const r=Math.max(.0001,delta.length());
    normal.copy(delta).multiplyScalar(1/r);
    const well=a.axis?a:b.axis?b:null;
    const gravity=(well?.28:.154)*step/Math.pow(r*r+.38,1.5);
    a.v.addScaledVector(delta,gravity*b.mass);
    b.v.addScaledVector(delta,-gravity*a.mass);
    if(well){
      const world=well===a?b:a;
      if(world.axis){
        if(!merger&&r<1.04)capture();
        return;
      }
      const radial=impulse.subVectors(b.v,a.v).dot(normal);
      if(intersectsTide(r,radial,impulse.lengthSq(),world.radius,well.radius,well.mass))remove(world,'infall',well);
      return;
    }
    if(gas(a)||gas(b)){
      // Worlds fly through a nebula. It drags on them a little and is dragged
      // along with them, and the shader opens a channel where they went.
      const overlap=1-r/(a.radius+b.radius);
      if(overlap<=0)return;
      const speed=impulse.subVectors(b.v,a.v).length(),share=1.1*step*overlap/(a.mass+b.mass);
      a.v.addScaledVector(impulse,share*b.mass);b.v.addScaledVector(impulse,-share*a.mass);
      for(const c of [a,b])if(gas(c))c.hit=Math.max(c.hit,Math.min(.55,.16*speed*overlap));
      return;
    }
    const depth=a.radius+b.radius-r;
    if(depth<=0)return;
    if(r<=.0001)normal.set(1,0,0);
    const inverseA=1/a.mass,inverseB=1/b.mass,sum=inverseA+inverseB;
    a.p.addScaledVector(normal,-depth*inverseA/sum);
    b.p.addScaledVector(normal, depth*inverseB/sum);
    const approaching=impulse.subVectors(a.v,b.v).dot(normal);
    if(approaching<=0)return;
    // Gentle contacts bounce and light glancing ones trade spin. A fast, square
    // hit breaks the lighter world, preserving the one in the grip for a second
    // strike. Scraping past at high speed counts for less than driving straight
    // in, but it can still tear one side off.
    const sliding=Math.sqrt(Math.max(0,impulse.lengthSq()-approaching*approaching));
    const blow=approaching+(approaching>1.1?.3*sliding:0);
    const weak=held===a?b:held===b?a:a.mass<b.mass?a:b,strong=weak===a?b:a;
    const breaks=blow>breaking,solid=breaks&&crumbles(weak);
    // Thrown hard enough, two worlds of about the same weight destroy each other.
    const both=solid&&strong!==held&&crumbles(strong)&&blow>breaking*(1+1.1*strong.mass/weak.mass);
    const before=solid?[a.v.clone(),b.v.clone()]:null;
    // Breaking uses up most of the rebound.
    const rebound=solid?.34:.74,bounce=(1+rebound)*approaching/sum;
    a.v.addScaledVector(normal,-bounce*inverseA);
    b.v.addScaledVector(normal, bounce*inverseB);
    if(approaching>.68){
      const energy=clamp(.28+approaching*.105,.38,1.35);
      a.hit=b.hit=energy;
      // Two surfaces dragging on each other turn both worlds the same way.
      cross.crossVectors(normal,impulse).clampLength(0,5);
      a.spin.addScaledVector(cross,-inverseA);b.spin.addScaledVector(cross,-inverseB);
      if(breaks){
        const way=normal.clone(),loss=(.5*approaching**2*(1-rebound**2)+.08*sliding**2)/sum;
        const slide=impulse.clone().addScaledVector(way,-approaching).multiplyScalar(1/(approaching+sliding));
        for(const broken of both?[weak,strong]:[weak]){
          const push=broken===a?-1:1;
          // A star does not crumble into rocks. It goes off.
          const star=!!fate&&(broken.kind==='star'||broken.kind==='sun');
          const event=burst(broken,star?'nova':'shards',energy);
          broken.exploded=star;
          if(broken.kind==='spiral'||broken.kind==='whorl'){
            // Keep the impact independent of the bounded ring of flash events.
            broken.breakup={energy,axis:way.clone().multiplyScalar(push),velocity:event.v.clone()};
          }
          if(star)rubble.blast(broken.p,1.5*energy,.7);
          if(crumbles(broken)){
            // The flash and the dust come from the spot that was struck. The
            // dust sprays back off it and on past, the way it was going.
            event.way=way.clone().multiplyScalar(-push);event.slide=slide.clone().multiplyScalar(push);
            event.p.addScaledVector(event.way,broken.radius*broken.scale);
            broken.spin.clampLength(0,7);broken.smashed=true;
            rubble.smash(broken,{way:way.clone().multiplyScalar(push),slide:event.slide,loss:both?loss/2:loss,
              power:clamp(blow/breaking,1,4.5),was:before[broken===a?0:1]},held);
          }
          remove(broken,'gone');
        }
      }else burst(a,'bounce',energy).p.addScaledVector(normal,a.radius);
    }
  }
  function advance(open,height){
    if(visitor.phase==='waiting'&&(arrival-=step)<=0)arrive(height);
    if(visitor.approach)visitor.approach.age+=step;
    clock+=step;throwTime=Math.max(0,throwTime-step);
    for(const f of flares)f.age+=step;
    if(rogue)wander();
    for(let i=0;i<bodies.length;i++){
      for(let j=i+1;j<bodies.length;j++)pair(bodies[i],bodies[j]);
    }
    // While two holes circle, the big one's turn below moves the pair.
    if(merger)hole.p.copy(merger.centre);
    for(const b of bodies){
      if(b.phase==='gone'||b.phase==='infall'||b.phase==='waiting'||b.phase==='binary')continue;
      b.hit*=Math.exp(-6*step);
      b.spin.multiplyScalar(Math.exp(-1.3*step));
      if(b.phase==='arriving'){
        b.elapsed+=step;
        if(b===visitor){approach(b);continue;}
        if(fate){
          b.p.addScaledVector(b.v,step);
          if(edgeOf(b,open,height)<.97||b.elapsed>3)b.phase='orbit';
          continue;
        }
        b.scale=Math.min(1,b.elapsed/.48);
        b.p.addScaledVector(b.v,step);
        if(b.scale===1)b.phase='orbit';
        continue;
      }
      if(b.phase==='leaving'){
        // Let it sail out past the brass instead of shrinking to a dot.
        b.v.x+=Math.sign(b.p.x||1)*2.6*step;b.v.y*=Math.exp(-step);
        b.wake.lerp(b.v,1-Math.exp(-step*3.6));
        b.p.addScaledVector(b.v,step);
        if(Math.abs(b.p.x)>4.7)remove(b,'gone');
        continue;
      }
      if(b.slot&&b.slot!=='sun'&&b!==held&&b!==lit&&(b.stay-=step)<0){b.phase='leaving';continue;}
      if(b===visitor){
        life=b===held?0:life+step;
        if(life<=5.78)b.scale=Math.min(1,b.scale+step*2.8);
        else{
          b.scale=1-smooth(Math.min(1,(life-5.78)/.72));
          if(b.scale===0){remove(b,'gone');continue;}
        }
      }
      // Preserve momentum in the loose outer arms and rings. The ice
      // drifts behind acceleration and catches up when the hand stops.
      const speed=b.v.length();
      const excitation=clamp((speed-.43)*.21+b.hit+(b===held?.24:0),0,1);
      b.excited+=(excitation-b.excited)*(1-Math.exp(-step*(excitation>b.excited?6:1.85)));
      b.wake.lerp(b.v,1-Math.exp(-step*3.6));
      if(b===held){
        gripAge+=step;
        const k=129/b.mass*smooth(Math.min(1,gripAge/.23));
        b.v.addScaledVector(delta.subVectors(target,b.p),k*step);
        b.v.multiplyScalar(Math.exp(-1.09*Math.sqrt(k)*step));
        b.spin.addScaledVector(cross.set(-b.v.y,b.v.x,trailVelocity.z),step*2.9);
      }else if(b===visitor){
        // Release leaves a ballistic interval before guidance returns.
        // Each route is a moving goal, never a prescribed position.
        guidance=Math.min(1,guidance+step*.83);
        waypoint(course,(life+.36)/5.46,delta,side);
        delta.y*=Math.min(1,height/1.86);
        if(life>5.12)delta.x+=Math.sign(delta.x)*1.85*(life-5.12);
        b.v.addScaledVector(delta.sub(b.p),step*6.4*guidance*guidance);
        b.v.multiplyScalar(Math.exp(-step*(.15+3.26*guidance)));
      }else if(b===rogue&&patience<0){
        // Aim ahead of the big hole, so it swings in on a curve.
        delta.subVectors(hole.p,b.p);
        const near=1/Math.max(.5,delta.length());
        b.v.addScaledVector(delta,step*1.25*near);
        b.v.addScaledVector(cross.set(-delta.y,delta.x,0),step*.5*near);
        b.v.multiplyScalar(Math.exp(-step*.35));
      }else{
        const rest=.23+.77*(1-Math.min(1,throwTime));
        const theta=clock*.23+b.home.x;
        delta.copy(b.home);delta.x+=.33*Math.cos(theta);delta.y+=.39*Math.sin(theta);
        delta.z+=.40*Math.cos(theta*1.5);
        b.v.addScaledVector(delta.sub(b.p),rest*step*1.16);
        b.v.multiplyScalar(Math.exp(-(.19+.54*rest)*step));
      }
      b.spin.clampLength(0,7);b.v.clampLength(0,15);
      b.p.addScaledVector(b.v,step);
      const max=3.53-b.radius;
      const yLimit=Math.min(max,1.8+open*1.56-b.radius*.55,Math.max(.54,height-.88*b.radius));
      const d=Math.hypot(b.p.x/max,b.p.y/yLimit,b.p.z/1.45);
      if(d>1){
        b.p.multiplyScalar(1/d);
        normal.set(b.p.x/(max*max),b.p.y/(yLimit*yLimit),b.p.z/2.1025).normalize();
        b.v.addScaledVector(normal,-1.73*Math.max(0,b.v.dot(normal)));
      }
    }
    if(merger)inspiral();
    if(held?.shard){
      // The same spring as for a world. A splinter weighs next to nothing, so
      // treat it as a little heavier or it would jitter in the hand.
      gripAge+=step;
      const k=129/Math.max(.3,held.mass)*smooth(Math.min(1,gripAge/.23));
      held.v.addScaledVector(delta.subVectors(target,held.p),k*step);
      held.v.multiplyScalar(Math.exp(-1.09*Math.sqrt(k)*step));
      rubble.twist(held,cross.set(-held.v.y,held.v.x,trailVelocity.z).multiplyScalar(step*2.9));
    }
    if(flight.moons.length||rubble.pieces.length)flight.advance(held,gripAge);
    rubble.advance(step,{bodies,open,height},held);
    // Swallowed or burnt up in the hand. The beam stays free, as for a world.
    if(held?.shard&&held.phase!=='orbit'){excluded=held.well;held=null;}
    if(lit?.shard&&lit.phase!=='orbit')lit=null;
    if(hole.quake!==undefined){
      hole.quake+=step;
      hole.radius+=(calm-hole.radius)*(1-Math.exp(-step*.2));
    }
    for(const b of wells){
      if(b.phase==='waiting')continue;
      const a=b.axis,urge=1+4*b.hit+(merger?1.5:0);
      a.roll+=step*(.19*a.turn*urge+.55*b.spin.z);
      a.phase+=step*.37*urge;
      a.lean+=step*(.6*b.spin.x-.8*a.lean);
      // Never quite edge-on or face-on. Both hide that this is a disc.
      a.tilt=.3+.24*Math.tanh(.8*Math.sin(a.phase)+1.5*a.lean);
    }
    // Daylight fades with the star that makes it, and returns with the next.
    for(const b of bodies)if(b.slot==='sun'){
      const light=b.phase==='gone'?0:b.stream?1-b.stream.consumed/b.stream.slices.length:b.look?.power??1;
      b.lit=(b.lit??1)+(light-(b.lit??1))*(1-Math.exp(-step*2.6));
    }
    // Integrate all streams in the same current frame of the moving hole,
    // independent of body order, even when the grip has just released.
    for(const b of bodies)if(b.phase==='gone'||b.phase==='infall')recycle(b);
  }
  // Ethan likes what the mouse does here, so let it touch the sky without a
  // press. Moving past something light carries it along slightly. It depends
  // on how far the hand moved, so the frame rate makes no difference.
  function brush(aim){
    if(lastHover){
      impulse.subVectors(aim,lastHover).clampLength(0,.5);
      if(impulse.lengthSq()>1e-7)for(const b of bodies){
        if(!b.slot||b.phase!=='orbit')continue;
        const z=1-b.p.z/8,x=b.p.x/z-aim.x,y=b.p.y/z-aim.y;
        const near=Math.exp(-(x*x+y*y)/(.06+1.6*b.radius*b.radius));
        b.v.addScaledVector(impulse,.55*near/(.5+b.mass));
        b.spin.x-=1.6*near*impulse.y;b.spin.y+=1.6*near*impulse.x;
      }
      if(impulse.lengthSq()>1e-7)for(const b of rubble.pieces){
        const z=1-b.p.z/8,x=b.p.x/z-aim.x,y=b.p.y/z-aim.y;
        const near=Math.exp(-(x*x+y*y)/(.05+1.6*b.radius*b.radius));
        if(near<.01)continue;
        b.v.addScaledVector(impulse,.7*near/(.5+b.mass));
        rubble.twist(b,cross.set(-impulse.y,impulse.x,0).multiplyScalar(3*near));
      }
      lastHover.copy(aim);
    }else lastHover=new Vector3().copy(aim);
  }
  return {bodies,flares,nearest,wells,
    // What is left of anything that has been smashed.
    pieces:rubble.pieces,rings:rubble.rings,moons:flight.moons,
    get moonGuide(){return flight.guide(held);},
    // Where two circling holes have got to, for the ripples they send out.
    get merger(){return merger&&{angle:merger.angle,sense:merger.sense,strength:Math.min(1,merger.age/fuse)};},
    get swallowed(){return swallowed;},
    get caught(){return held;},
    get grip(){return lit?smooth(Math.min(1,gripAge/.56)):0;},
    update(dt,aim,cast,open,releaseAim=null,height=4,play=true){
      dt=clamp(dt,0,.1);
      flight.setEnabled(play);
      const first=cast&&cast!==lastCast;
      if(first){
        held=lit=excluded=null;
        // A click in empty space can still send a pulse through the field.
        for(const b of bodies){
          if(b.phase!=='orbit')continue;
          delta.subVectors(b.p,aim);
          b.v.addScaledVector(delta,1.65/(.56+delta.lengthSq()));
        }
        rubble.blast(aim,1.65);
      }
      if(!held&&(first||cast?.held)){
        const candidate=nearest(aim);
        if(candidate){
          held=lit=candidate;gripAge=0;
          previous.copy(aim);trailVelocity.set(0,0,0);
          if(held===visitor){life=0;guidance=0;}
          // A tap or short flick still transfers its momentum immediately.
          if(!cast.held){
            held.v.z+=.83;held.hit=.37;
            if(releaseAim){
              delta.subVectors(releaseAim,aim).multiplyScalar(5).clampLength(0,11);
              held.v.add(delta);
            }
          }
        }
      }
      lastCast=cast;
      if(fate){if(cast)lastHover=null;else brush(aim);}
      if(!cast)lit=excluded=null;
      if(held&&!cast?.held){
        if(cast&&!first)flight.letGo(held,trailVelocity);
        held.v.addScaledVector(trailVelocity,.24).clampLength(0,14);
        held=null;throwTime=2.4;
      }
      if(held){
        throwTime=2.4;
        const velocity=delta.subVectors(aim,previous).multiplyScalar(1/Math.max(dt,step)).clampLength(0,18);
        const torque=previous.x*velocity.y-previous.y*velocity.x;
        velocity.z=clamp(torque,-14,14);
        trailVelocity.lerp(velocity,1-Math.exp(-dt*10));
        previous.copy(aim);
        target.copy(aim);target.z=clamp(trailVelocity.z*.065+trailVelocity.y*.028,-.71,.71);
      }
      carry+=dt;
      while(carry+1e-10>=step){advance(open,height);carry-=step;}
      return cast?lit:nearest(aim);
    }
  };
}
