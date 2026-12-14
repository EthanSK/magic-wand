// Ethan's "spaghettified" planet. The near limb accelerates first. There
// is no prescribed angle or number of revolutions, even on a direct hit.
// This is Newtonian debris in a moving well, in the toy's own units.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const count=49,mid=(count-1)/2;
const mu=.28*2.8;
export function intersectsTide(r,radial,speed2,radius,horizon){
  if(r<horizon+.84*radius)return true;
  if(r>horizon+Math.min(1.28,3.06*radius)||radial>=0)return false;
  // A fly-by with sufficient angular momentum should be allowed to escape.
  const h2=r*r*Math.max(0,speed2-radial*radial);
  const e=Math.sqrt(Math.max(0,1+(speed2-2*mu/r)*h2/(mu*mu)));
  return h2/(mu*(1+e))<horizon+.56*radius;
}

export function tidalStream(body,hole){
  const origin=body.p.clone().sub(hole.p),axis=origin.clone().normalize();
  if(axis.lengthSq()===0)axis.set(1,0,0);
  const velocity=body.v.clone().sub(hole.v);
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
    return {p,v,initial:p.length(),pressure:0,width:1,spent:false};
  });
  return {axis,slices,rate,speed:velocity.length(),centre:slices[mid],consumed:0,fed:false};
}

export function advanceTide(stream,dt,horizon){
  const tick=dt*stream.rate;
  stream.rate+=(.94-stream.rate)*(1-Math.exp(-dt*2.9));
  // Dissipate bulk energy equally so a high speed arrival cannot erase
  // the difference in velocity between leading and trailing material.
  const brake=Math.exp(-tick*8*Math.max(0,stream.speed-.93));
  stream.speed*=brake;
  for(const s of stream.slices){
    if(s.spent)continue;
    const {p,v}=s,r=p.length();
    if(r<=horizon*.87){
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
export function tidalUniforms(){
  const inverse=new T.Quaternion(),point=new T.Vector3();
  const u={falling:{value:false},outward:{value:new T.Vector3()},
    path:{value:Array.from({length:count},()=>new T.Vector4())}};
  function update(body,group,unit){
    const stream=body?.stream;
    u.falling.value=!!stream;
    if(!stream)return;
    group.getWorldQuaternion(inverse).invert();
    u.outward.value.copy(stream.axis).applyQuaternion(inverse);
    for(let i=0;i<count;i++){
      const s=stream.slices[i];
      point.subVectors(s.p,stream.centre.p).applyQuaternion(inverse).divideScalar(unit);
      // The galaxy halo extends beyond the disruption radius. It keeps
      // its original extent at entry and collapses with the outer gas.
      point.addScaledVector(u.outward.value,(i/mid-1)*(1-body.radius/unit)*s.width);
      u.path.value[i].set(point.x,point.y,point.z,s.width);
    }
  }
  return {u,update};
}

export const tidalVertex=/* glsl */`
  uniform bool falling;
  uniform vec3 outward;
  uniform vec4 path[${count}];
  vec4 displace(vec3 p){
    if(!falling)return vec4(p,1.);
    float d=dot(outward,p);
    float t=clamp(d+1.,0.,2.)*${mid}.;
    int i=min(${count-2},int(t));
    vec4 section=mix(path[i],path[i+1],t-float(i));
    vec3 across=p-outward*clamp(d,-1.,1.);
    return vec4(section.xyz+section.w*across,section.w);
  }`;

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
        vec3 edge=(cos(angle)*a+sin(angle)*b)*radius;
        vec4 q=displace(outward*d);
        if(q.w<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        vec3 p=q.xyz+edge*(.11+.97*q.w);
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
