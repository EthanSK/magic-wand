// Ethan's "drag it right and it actually goes right". Camera and pointer use
// the same aperture, in world units at the centre of the orbital plane.
import {Vector3} from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {intersectsTide,tidalStream,advanceTide} from './tides.mjs';

const step=1/120;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function halfHeight(open,aspect,hover=0){
  return Math.max((2.68+1.13*open)*(1-hover*(.113-.069*open)),(3.94-.22*hover)/aspect);
}
export function aimPoint(handX,handY,open,out=new Vector3(),aspect=1.6,hover=0){
  const half=halfHeight(open,aspect,hover);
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
];

// Play-scale gravity, collisions and throws use the same fixed step even on
// a slow display. All particles and bodies are recycled. — GPT-6.3 Astra
export function universe(){
  const bodies=layout.map(([kind,mass,radius,x,y,z,vx,vy])=>({
    kind,mass,radius,p:new Vector3(x,y,z),v:new Vector3(vx,vy,.06),spin:new Vector3(),
    home:new Vector3(x,y,z),hit:0,scale:1,breakup:null,phase:'orbit',elapsed:0,entry:new Vector3()
  }));
  const hole=bodies.find(b=>b.kind==='void');
  const delta=new Vector3(),normal=new Vector3(),impulse=new Vector3(),target=new Vector3();
  const trailVelocity=new Vector3(),previous=new Vector3(),cross=new Vector3();
  const flares=Array.from({length:9},()=>({p:new Vector3(),v:new Vector3(),age:2,energy:0}));
  let eventIndex=0,held=null,lit=null,lastCast=null,carry=0,throwTime=0,clock=0;
  function nearest(aim){
    let best=hole,score=Infinity;
    for(const body of bodies){
      if(body.phase!=='orbit')continue;
      const z=1-body.p.z/8;
      const d=Math.hypot(body.p.x/z-aim.x,body.p.y/z-aim.y)-body.radius*.56;
      if(d<score){best=body;score=d;}
    }
    return best;
  }
  function burst(b,type,energy){
    const f=flares[eventIndex++%flares.length];
    f.p.copy(b.p);f.v.copy(b.v).multiplyScalar(.17).clampLength(0,1.2);
    f.age=0;f.energy=energy;f.type=type;f.kind=b.kind;
    return f;
  }
  function remove(b,phase){
    // Feeding a world to the hole hands control to the hole. The same
    // unbroken hold can sweep up more worlds and throw the hole itself.
    if(b===held)held=lit=hole;
    b.phase=phase;b.elapsed=0;
    if(phase==='infall'){
      b.entry.subVectors(b.p,hole.p);
      b.stream=tidalStream(b,hole);
    }
    else b.entry.copy(b.p);
  }
  function recycle(b){
    b.elapsed+=step;
    if(b.phase==='infall'){
      const fraction=advanceTide(b.stream,step,hole.radius);
      b.hit=0;b.spin.multiplyScalar(Math.exp(-step*3));
      // Loose material follows the moving well. Its outer edge may
      // extend past the limit on intact bodies during a quick throw.
      b.p.copy(hole.p).add(b.stream.centre.p);
      if(!b.stream.fed&&fraction>.24){
        b.stream.fed=true;
        burst(hole,'jet',.57);hole.hit=.57;
      }
      if(fraction===1){
        b.stream=null;b.scale=0;b.phase='gone';b.elapsed=0;
      }
    }else{
      b.scale=0;
      if(b.elapsed<(b.breakup?1.28:.68))return;
      b.breakup=null;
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
    const isHole=a===hole||b===hole;
    const gravity=(isHole?.28:.154)*step/Math.pow(r*r+.38,1.5);
    a.v.addScaledVector(delta,gravity*b.mass);
    b.v.addScaledVector(delta,-gravity*a.mass);
    if(isHole){
      const radial=impulse.subVectors(b.v,a.v).dot(normal);
      const world=a===hole?b:a;
      if(intersectsTide(r,radial,impulse.lengthSq(),world.radius,hole.radius))remove(world,'infall');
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
    const bounce=1.74*approaching/sum;
    a.v.addScaledVector(normal,-bounce*inverseA);
    b.v.addScaledVector(normal, bounce*inverseB);
    if(approaching>.68){
      const energy=clamp(.28+approaching*.105,.38,1.35);
      a.hit=b.hit=energy;
      cross.crossVectors(normal,impulse).clampLength(0,5);
      a.spin.addScaledVector(cross,-inverseA);b.spin.addScaledVector(cross,inverseB);
      // Glancing encounters trade spin. A fast, square hit breaks the
      // lighter world, preserving the one in the grip for a second strike.
      if(approaching>3.15){
        const broken=held===a?b:held===b?a:a.mass<b.mass?a:b;
        const event=burst(broken,'shards',energy);
        if(broken.kind==='spiral'||broken.kind==='whorl'){
          // Keep the impact independent of the bounded ring of flash events.
          broken.breakup={energy,axis:normal.clone().multiplyScalar(broken===a?-1:1),velocity:event.v.clone()};
        }
        remove(broken,'gone');
      }else burst(a,'bounce',energy).p.addScaledVector(normal,a.radius);
    }
  }
  function advance(open){
    clock+=step;throwTime=Math.max(0,throwTime-step);
    for(const f of flares)f.age+=step;
    for(let i=0;i<bodies.length;i++){
      for(let j=i+1;j<bodies.length;j++)pair(bodies[i],bodies[j]);
    }
    for(const b of bodies){
      if(b.phase==='gone'||b.phase==='infall')continue;
      b.hit*=Math.exp(-6*step);
      b.spin.multiplyScalar(Math.exp(-1.3*step));
      if(b.phase==='arriving'){
        b.elapsed+=step;b.scale=Math.min(1,b.elapsed/.48);
        b.p.addScaledVector(b.v,step);
        if(b.scale===1)b.phase='orbit';
        continue;
      }
      if(b===held){
        const k=129/b.mass;
        b.v.addScaledVector(delta.subVectors(target,b.p),k*step);
        b.v.multiplyScalar(Math.exp(-1.09*Math.sqrt(k)*step));
        b.spin.addScaledVector(cross.set(-b.v.y,b.v.x,trailVelocity.z),step*2.9);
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
      const yLimit=Math.min(max,1.8+open*1.56-b.radius*.55);
      const d=Math.hypot(b.p.x/max,b.p.y/yLimit,b.p.z/1.45);
      if(d>1){
        b.p.multiplyScalar(1/d);
        normal.set(b.p.x/(max*max),b.p.y/(yLimit*yLimit),b.p.z/2.1025).normalize();
        b.v.addScaledVector(normal,-1.73*Math.max(0,b.v.dot(normal)));
      }
    }
    // Integrate all streams in the same current frame of the moving hole,
    // independent of body order, even when the grip has just transferred.
    for(const b of bodies)if(b.phase==='gone'||b.phase==='infall')recycle(b);
  }
  return {bodies,flares,nearest,
    get caught(){return held;},
    update(dt,aim,cast,open,releaseAim=null){
      dt=clamp(dt,0,.1);
      if(cast&&cast!==lastCast){
        held=lit=nearest(aim);
        previous.copy(aim);trailVelocity.set(0,0,0);
        // Even a tap launches a circular ripple through nearby orbits.
        for(const b of bodies){
          if(b.phase!=='orbit')continue;
          delta.subVectors(b.p,aim);
          b.v.addScaledVector(delta,1.65/(.56+delta.lengthSq()));
        }
        held.v.addScaledVector(delta.subVectors(aim,held.p).clampLength(0,1),2.75);
        held.v.z+=.83;held.hit=.37;
        // Down, flick and up can all arrive between display frames. Pick
        // at the original point, then transfer that last short stroke.
        if(!cast.held&&releaseAim){
          delta.subVectors(releaseAim,aim).multiplyScalar(5).clampLength(0,11);
          held.v.add(delta);
        }
      }
      lastCast=cast;
      if(!cast)lit=null;
      if(held&&!cast?.held){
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
      while(carry+1e-10>=step){advance(open);carry-=step;}
      return lit||nearest(aim);
    }
  };
}
