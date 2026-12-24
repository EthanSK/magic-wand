// Ethan's "spaghettified" planet. The near limb accelerates first. There
// is no prescribed angle or number of revolutions, even on a direct hit.
// This is Newtonian debris in a moving well, in the toy's own units.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const count=49,mid=(count-1)/2;
// The big hole weighs 2.8. A smaller one pulls less at the same distance.
const pull=mass=>.28*mass;
export function intersectsTide(r,radial,speed2,radius,horizon,mass=2.8){
  const mu=pull(mass);
  if(r<horizon+.84*radius)return true;
  if(r>horizon+Math.min(1.28,3.06*radius)||radial>=0)return false;
  // A fly-by with sufficient angular momentum should be allowed to escape.
  const h2=r*r*Math.max(0,speed2-radial*radial);
  const e=Math.sqrt(Math.max(0,1+(speed2-2*mu/r)*h2/(mu*mu)));
  return h2/(mu*(1+e))<horizon+.56*radius;
}

export function tidalStream(body,hole){
  const mu=pull(hole.mass??2.8);
  const origin=body.p.clone().sub(hole.p),axis=origin.clone().normalize();
  if(axis.lengthSq()===0)axis.set(1,0,0);
  const velocity=body.v.clone().sub(hole.v);
  // Ethan wants things wound into a hole that is visibly spinning. A turning
  // hole drags the space next to it round, so take the axis from the disc
  // that is on screen. Lean it towards us, or the turn is hidden edge-on.
  // Something already swinging the other way keeps its own direction.
  let whirl=null;
  if(hole.axis){
    const {roll,tilt,turn}=hole.axis,flat=Math.sqrt(1-tilt*tilt),way=turn<0?-1:1;
    whirl=new T.Vector3(-Math.sin(roll)*flat,Math.cos(roll)*flat,tilt).multiplyScalar(.5);
    whirl.z+=.87;whirl.normalize().multiplyScalar(way);
    if(way*(origin.x*velocity.y-origin.y*velocity.x)<-.12)whirl.negate();
  }
  // Resolve the impulse over the first few substeps. Fast impacts are
  // strongly dissipative as loose material collides with the inner disc.
  // Follow the incoming velocity through that deceleration in slow motion.
  const rate=.85/(1+.53*velocity.length());
  const radial=velocity.dot(axis);
  const gradient=Math.sqrt(2*mu*body.radius/Math.max(.36,origin.lengthSq()));
  const differential=gradient+.91*Math.max(0,-radial);
  const slices=Array.from({length:count},(_,i)=>{
    const offset=i/mid-1;
    const p=origin.clone().addScaledVector(axis,body.radius*offset);
    // Integrate the differential pull over the final approach to disruption.
    // Inward speed is highest at the leading edge and lowest at the far one.
    const v=velocity.clone().addScaledVector(axis,differential*offset);
    return {p,v,initial:p.length(),pressure:0,width:1,spent:false,exit:null};
  });
  return {axis,slices,rate,mu,whirl,into:hole,speed:velocity.length(),centre:slices[mid],consumed:0,fed:false};
}

export function advanceTide(stream,dt,horizon){
  const tick=dt*stream.rate,mu=stream.mu;
  stream.rate+=(.94-stream.rate)*(1-Math.exp(-dt*2.9));
  // Dissipate bulk energy equally so a high speed arrival cannot erase
  // the difference in velocity between leading and trailing material.
  const brake=Math.exp(-tick*8*Math.max(0,stream.speed-.93));
  stream.speed*=brake;
  for(const s of stream.slices){
    if(s.spent)continue;
    const {p,v}=s,r=p.length();
    if(r<=horizon*.87){
      // Remember where it crossed. Drawing it at the centre instead pulled
      // the last triangles straight across the hole.
      s.exit=p.clone();
      s.spent=true;s.width=0;p.set(0,0,0);
      stream.consumed++;
      continue;
    }
    // The compressed gas loses energy to the surrounding disc. Keep the
    // incoming tangent. Dissipate outbound motion after closest approach
    // instead of making a graze shoot back out through the stretched mesh.
    const drag=(p.dot(v)>0?5.6:.068)+.27/(r*r+.015);
    v.multiplyScalar(brake*Math.exp(-tick*drag));
    v.addScaledVector(p,-tick*mu/Math.pow(r*r+.007,1.5));
    p.addScaledVector(v,tick);
    const strain=Math.sqrt(mu/(r*r*r));
    s.pressure+=tick*strain;
    s.width=Math.exp(-1.28*s.pressure*s.pressure)*Math.min(1,r/s.initial)**1.81;
    // Once the material is a filament, preserve a luminous thread right
    // down to the edge of the shadow.
    s.width=Math.max(s.width,.043*Math.min(1,(r-horizon*.87)*16));
  }
  return stream.consumed/count;
}

// Shared by the textured surface, ring bands, individual stars and gas.
// Work in the local frame so the original UVs stay attached to the flow.
//
// Ethan saw "some polygonal weirdness" as things were sucked in. Straight
// joins between the slices made corners. The slices also kept facing the way
// they first fell, so a curving stream sheared flat and folded over itself.
// Now a smooth curve runs through them, and each slice turns with that curve.
export function tidalUniforms(){
  const inverse=new T.Quaternion(),frame=new T.Quaternion(),hop=new T.Quaternion();
  const knots=Array.from({length:count},()=>new T.Vector3());
  const flow=Array.from({length:count},()=>new T.Vector3());
  const u={falling:{value:false},outward:{value:new T.Vector3()},
    path:{value:Array.from({length:count},()=>new T.Vector4())},
    bend:{value:Array.from({length:count},()=>new T.Vector4(0,0,0,1))}};
  function update(body,group,unit){
    const stream=body?.stream;
    u.falling.value=!!stream;
    if(!stream)return;
    const outward=u.outward.value,last=count-1;
    group.getWorldQuaternion(inverse).invert();
    outward.copy(stream.axis).applyQuaternion(inverse);
    for(let i=0;i<count;i++){
      const s=stream.slices[i],point=knots[i].copy(s.exit||s.p);
      // Pressure adds up how far an orbit here would have turned so far. It
      // starts at nothing, so the wind-up begins without a jump, and the near
      // side always leads. The distance to the hole does not change.
      if(stream.whirl)point.applyAxisAngle(stream.whirl,Math.min(4.6,.82*s.pressure));
      point.sub(stream.centre.p).applyQuaternion(inverse).divideScalar(unit);
    }
    for(let i=last;i>=0;i--){
      const along=flow[i].subVectors(knots[Math.min(last,i+1)],knots[Math.max(0,i-1)]);
      if(along.lengthSq()>1e-9)along.normalize();
      else along.copy(i<last?flow[i+1]:outward);
      // Carry one frame along from the outer end in small turns. It cannot
      // flip over, even where the stream doubles back on itself.
      if(i===last)frame.setFromUnitVectors(outward,along);
      else frame.premultiply(hop.setFromUnitVectors(flow[i+1],along)).normalize();
      u.bend.value[i].set(frame.x,frame.y,frame.z,frame.w);
    }
    for(let i=0;i<count;i++){
      // The galaxy halo extends beyond the disruption radius. It keeps
      // its original extent at entry and collapses with the outer gas.
      const {width}=stream.slices[i],p=knots[i];
      p.addScaledVector(flow[i],(i/mid-1)*(1-body.radius/unit)*width);
      u.path.value[i].set(p.x,p.y,p.z,width);
    }
  }
  return {u,update};
}

export const tidalVertex=/* glsl */`
  uniform bool falling;
  uniform vec3 outward;
  uniform vec4 path[${count}],bend[${count}];
  // How the last displaced point was turned. Normals need the same turn.
  vec4 twist=vec4(0.,0.,0.,1.);
  vec3 swing(vec4 q,vec3 p){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}
  vec4 displace(vec3 p){
    if(!falling)return vec4(p,1.);
    float d=dot(outward,p);
    // Rings and loose gas reach past the last slice. Ease them onto the end
    // of the stream. A hard stop there left a flat cap.
    float s=d/pow(1.+pow(abs(d),6.),1./6.);
    float t=(s+1.)*${mid}.;
    int i=int(clamp(t,0.,${count-2}.));
    float f=t-float(i);
    vec4 b=path[i],c=path[i+1],a=2.*b-c,e=2.*c-b;
    if(i>0)a=path[i-1];
    if(i<${count-2})e=path[i+2];
    vec4 section=.5*(2.*b+f*(c-a+f*(2.*a-5.*b+4.*c-e+f*(3.*(b-c)+e-a))));
    section.w=clamp(section.w,min(b.w,c.w),max(b.w,c.w));
    twist=normalize(mix(bend[i],bend[i+1],f));
    return vec4(section.xyz+section.w*swing(twist,p-outward*s),section.w);
  }`;

// A piece of a broken world is too small to need a whole stream. Draw it out
// towards the hole and squeeze it across, more and more as it goes in. — Claude Opus 5.6
export const tidalStretch=/* glsl */`
  uniform vec4 strain;
  vec3 stretch(vec3 p){
    vec3 along=strain.xyz*dot(strain.xyz,p);
    return along*(1.+strain.w)+(p-along)/(1.+.55*strain.w);
  }
`;

// Render hot material stripped off the original body. A small spread in
// launch depth gives neighbouring filaments different speeds. Reuse one
// cloud per world and the same trajectories as the breaking surface.
export function tidalDust(group,u,cool){
  const n=7200,g=new T.BufferGeometry(),seeds=new Float32Array(n*3);
  for(let i=0;i<n;i++)seeds.set([i%12,(i*.61803399)%1,(i*.1793567)%1],3*i);
  g.setAttribute('position',new T.BufferAttribute(seeds,3));
  const dust=new T.Points(g,new T.ShaderMaterial({
    uniforms:{...u,cold:{value:cool},density:{value:1}},transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:tidalVertex+`
      uniform bool cold;uniform float density;
      varying vec3 ink;
      void main(){
        float lane=position.x,seed=position.z;
        float d=position.y*2.-1.;
        vec3 ref=abs(outward.z)>.9?vec3(1.,0.,0.):vec3(0.,0.,1.);
        vec3 a=normalize(cross(ref,outward)),b=cross(outward,a);
        float angle=lane*2.4+.22*sin(5.*d+lane)+.31*(seed-.5);
        float span=sqrt(max(0.,1.-d*d));
        float radius=span*(.53+.47*fract(lane*.317)+.29*seed);
        // Reach a little past the surface so the tail has gas in it as well.
        vec4 q=displace(outward*d*1.5);
        if(q.w<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        // The strands wrap round each other as the stream is squeezed.
        angle+=3.4*(1.-q.w);
        vec3 edge=swing(twist,cos(angle)*a+sin(angle)*b)*radius;
        vec3 p=q.xyz+edge*(min(.11,2.4*q.w)+.97*q.w);
        float heat=1.-smoothstep(.043,.86,q.w);
        float gate=smoothstep(0.,.034,q.w)*smoothstep(.03,.43,1.-q.w);
        vec3 outer=cold?vec3(.22,.61,1.):vec3(1.,.59,.24);
        ink=mix(outer,vec3(1.,.68,.34),heat)*gate*(.019+.35*seed*seed*seed);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((1.+seed*seed*1.9)*density,1.,6.);
      }`,
    fragmentShader:`varying vec3 ink;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(ink*exp(-dot(p,p)*15.),1.);
      }`
  }));
  group.add(dust);dust.frustumCulled=false;dust.renderOrder=1;
  return pixels=>{
    dust.visible=u.falling.value;
    dust.material.uniforms.density.value=Math.min(1.75,pixels/116);
  };
}
