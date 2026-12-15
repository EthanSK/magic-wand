// Blender builds the dust and the matching 3D star clusters together in
// scripts/observatory/spirals.py. Keep both in a single rotating frame.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {tidalUniforms,tidalVertex,tidalDust} from './tides.mjs';

export function decodeSpirals(data){
  const view=new DataView(data),result={};
  const n=65536;
  if(view.byteLength!==8+24*n||view.getUint32(0,true)!==1||view.getUint32(4,true)!==n)
    throw new Error('Invalid observatory star catalogue');
  let offset=8;
  for(const kind of ['spiral','whorl']){
    const positions=new Float32Array(n*3),colours=new Uint8Array(n*3),cluster=new Uint8Array(n*3);
    for(let j=0;j<n*3;j+=3,offset+=12){
      for(let k=0;k<3;k++){
        positions[j+k]=view.getInt16(offset+2*k,true)/30000;
        colours[j+k]=view.getUint8(offset+6+k);
        cluster[j+k]=view.getUint8(offset+9+k);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('color',new T.BufferAttribute(colours,3,true));
    geometry.setAttribute('cluster',new T.BufferAttribute(cluster,3,true));
    result[kind]=geometry;
  }
  return result;
}

export async function galaxyMaps(){
  const loader=new T.TextureLoader();
  const [geometry,spiral,whorl]=await Promise.all([
    fetch(new URL('./spirals.bin',import.meta.url)).then(async r=>decodeSpirals(await r.arrayBuffer())),
    loader.loadAsync(new URL('./spiral.png',import.meta.url).href),
    loader.loadAsync(new URL('./whorl.png',import.meta.url).href)
  ]);
  spiral.anisotropy=whorl.anisotropy=4;
  return {geometry,maps:{spiral,whorl}};
}

// A disrupted disc carries its rotation, bulk recoil and the normal of
// the collision. Let the leading arm separate from its more bound core.
// The dust follows that same flow until it thins into visible clusters.
const motion=tidalVertex+/* glsl */`
  varying float width;
  uniform float shear,age,force,spin,reach;
  uniform vec3 normalAxis,recoil;
  vec3 transport(vec3 p,float cohort){
    float r=length(p.xy);
    // A shearing wave travels along the arm, leaving the nucleus bound.
    // The gas and pinprick stars share this map, even when torn apart.
    float outer=smoothstep(.11,.91,r);
    float a=shear*(1.-r)-spin*reach*outer*1.16;
    p.xy*=1.+reach*outer*(.58+.15*cohort);
    p.z+=.027*outer*cohort*reach;
    p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
    float along=dot(p,normalAxis);

    if(age>0.){
      vec3 tangent=vec3(-p.y,p.x,0.)*spin/(.36+r);
      float side=tanh(6.*along);
      float freeFlight=log(1.+age*2.);
      vec3 jet=normalAxis*(.85*side+1.75*along)+1.6*p+tangent;
      jet+=cohort*vec3(-normalAxis.y,normalAxis.x,.47)*.83;
      p+=recoil*age+force*freeFlight*jet*(.52+.93*r);
    }
    vec4 q=displace(p);width=q.w;
    return q.xyz;
  }`;

const stars=motion+/* glsl */`
  attribute vec3 cluster;
  uniform float pixels,limit,clock,orbitTime;
  varying vec3 tint;
  varying float ray;
  void main(){
    float cohort=sin(cluster.z*227.5);
    vec3 source=position;
    float r=length(position.xy);
    float arm=smoothstep(.11,.79,r);
    float slip=arm*cohort*(.12+.16*reach)*sin(.65*orbitTime+cluster.z*21.);
    source.xy+=vec2(-source.y,source.x)*slip;
    vec3 p=transport(source,cohort);
    // Stop *drawing* swallowed stars. Transparent points at the same
    // pixel otherwise make the entire galaxy queue up at the horizon.
    if(width<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
    float size=2.55*cluster.x;
    float front=1.-smoothstep(limit-.027,limit,float(gl_VertexID)/65536.);
    float gleam=1.+.42*cos(clock*2.4+cluster.z*72.+position.x*23.);
    float eject=smoothstep(0.,.21,age);
    float light=(.17+.9*gleam)*cluster.y*front;
    float coverage=clamp(pixels*pixels/(34000.*limit),.048,1.);
    float spark=smoothstep(.76,.99,cluster.y);
    tint=color*light*mix((.55+.38*arm+spark)*coverage*(1.+reach*.56),1.22,eject)*(1.-smoothstep(.39,1.28,age));
    ray=smoothstep(.56,.97,cluster.y);
    gl_PointSize=clamp((.58+size)*sqrt(pixels/131.),1.,3.25)*(1.+ray*2.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    tint*=smoothstep(0.,.23,width);
  }`;

export function galaxy(kind,r,group,{geometry,maps}){
  const old=kind==='whorl',spin=old?-.52:.67;
  const disc=new T.Group(),scale=r*2.72;
  let phase=0,previous=0;
  disc.scale.setScalar(scale);group.add(disc);
  const axis=new T.Vector3(),recoil=new T.Vector3(),inverse=new T.Quaternion();
  const tides=tidalUniforms();
  const u={...tides.u,pixels:{value:1},limit:{value:1},shear:{value:0},spin:{value:spin},clock:{value:0},orbitTime:{value:0},
    reach:{value:0},normalAxis:{value:axis},recoil:{value:recoil},force:{value:0},
    age:{value:0},atlas:{value:maps[kind]}};
  const dust=new T.Mesh(new T.PlaneGeometry(2,2,128,128),new T.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:motion+`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(transport(position,0.),1.);}`,
    fragmentShader:`uniform sampler2D atlas;uniform float age,reach;varying vec2 st;varying float width;
      void main(){
        vec4 c=texture2D(atlas,st);
        gl_FragColor=vec4(c.rgb,c.a*width*(.75-.29*reach)*(1.-smoothstep(.017,.38,age)));
      }`
  }));
  const cloud=new T.Points(geometry[kind],new T.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,vertexColors:true,blending:T.AdditiveBlending,
    vertexShader:stars,fragmentShader:`varying vec3 tint;varying float ray;
      void main(){
        vec2 q=abs(gl_PointCoord-.5);float d=length(q);
        float glow=exp(-dot(q,q)*(12.+53.*ray));
        glow+=ray*exp(-min(q.x,q.y)*38.)*exp(-d*5.);
        gl_FragColor=vec4(tint*glow,1.);
      }`
  }));
  dust.frustumCulled=cloud.frustumCulled=false;
  dust.renderOrder=1;cloud.renderOrder=2;
  disc.add(dust,cloud);
  const stream=tidalDust(disc,tides.u,!old);
  return (time,body,sun,pixels)=>{
    const radius=pixels*2.72,tear=body?.breakup;
    const instant=time-(tear||body?.stream?body.elapsed:0);
    if(!tear&&!body?.stream){
      const energy=body?.excited||0;
      u.reach.value=energy;
      phase+=spin*(instant-previous)*(1.+energy*1.14);
    }
    previous=time;
    disc.rotation.z=(old?-1.16:.22)+phase;
    u.shear.value=.32*Math.sin(instant*.83)*spin;
    u.clock.value=time;u.orbitTime.value=instant;u.pixels.value=radius;
    u.limit.value=tear?1:Math.min(1,.12+.88*(radius/208)**2);
    cloud.geometry.setDrawRange(0,Math.ceil(u.limit.value*cloud.geometry.attributes.position.count));
    tides.update(body,disc,scale);stream(radius);
    u.age.value=tear?body.elapsed:0;
    if(tear){
      disc.getWorldQuaternion(inverse).invert();
      axis.copy(tear.axis);
      recoil.copy(tear.velocity).applyQuaternion(inverse).divideScalar(scale);
      u.force.value=tear.energy;
      axis.applyQuaternion(inverse);
    }
  };
}
