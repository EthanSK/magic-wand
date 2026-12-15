// One small traveller at a time. Blender bakes a common hero view for
// the ISS and the four Easter eggs in scripts/observatory/encounters.py.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {visiting} from './orbit.mjs';
import {tidalUniforms,tidalVertex,tidalDust} from './tides.mjs';

export function decodeVisitors(bytes){
  const src=new DataView(bytes),out={};
  if(src.getUint32(0)!==0x56495331)throw new Error('Unknown visitor format');
  let at=4;
  for(const name of visiting){
    const count=src.getUint32(at,true),n=src.getUint32(at+4,true);
    at+=8;
    if(!count||!n||n%3||at+16*count+4*n>bytes.byteLength)throw new Error('Bad visitor mesh');
    const g=new T.BufferGeometry(),xyz=new Float32Array(3*count);
    const normals=new Int8Array(3*count),colours=new Uint8Array(3*count),finish=new Uint8Array(3*count);
    for(let i=0;i<count;i++,at+=16){
      for(let k=0;k<3;k++){
        xyz[3*i+k]=src.getInt16(at+2*k,true)/32000;
        normals[3*i+k]=src.getInt8(at+6+k);
        colours[3*i+k]=src.getUint8(at+9+k);
        finish[3*i+k]=src.getUint8(at+12+k);
      }
    }
    g.setAttribute('position',new T.BufferAttribute(xyz,3));
    g.setAttribute('normal',new T.BufferAttribute(normals,3,true));
    g.setAttribute('pigment',new T.BufferAttribute(colours,3,true));
    g.setAttribute('finish',new T.BufferAttribute(finish,3,true));
    const indices=new Uint32Array(bytes,at,n);
    if(indices.some(i=>i>=count))throw new Error('Invalid visitor index');
    g.setIndex(new T.BufferAttribute(indices,1));
    at+=n*4;
    out[name]=g;
  }
  if(at!==bytes.byteLength)throw new Error('Trailing visitor data');
  return out;
}
export async function readVisitors(){
  const file=await fetch(new URL('./visitors.bin',import.meta.url));
  return decodeVisitors(await file.arrayBuffer());
}

// Cold starlight, a warm rim, and tiny blinking navigation lights.
// Keep the pilot facing out of the window while banking in a turn. — GPT-6.3 Astra
export function encounter(group,r,geometries){
  const tide=tidalUniforms();
  const u={...tide.u,time:{value:0},energy:{value:0}};
  const material=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
    vertexShader:tidalVertex+`
      attribute vec3 pigment,finish;
      varying vec3 shade,base,coat,pt;
      varying float intact;
      void main(){
        vec4 q=displace(position);
        intact=q.w;
        shade=normalMatrix*normal;
        base=pigment;coat=finish;pt=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
      }`,
    fragmentShader:`
      varying vec3 shade,base,coat,pt;
      varying float intact;
      uniform float time,energy;
      void main(){
        if(intact<.018)discard;
        vec3 n=normalize(shade)*(gl_FrontFacing?1.:-1.);
        vec3 l=normalize(vec3(-.53,.68,.67)),v=vec3(0.,0.,1.);
        float sun=max(0.,dot(n,l)),edge=pow(1.-abs(n.z),2.);
        float spec=pow(max(0.,dot(n,normalize(l+v))),mix(130.,8.,coat.y));
        float strip=pow(max(0.,dot(n,normalize(vec3(.69,-.33,.64)))),12.);
        vec3 c=base*(vec3(.33,.40,.54)+sun*vec3(.95,.86,.72));
        c+=vec3(.54,.77,1.)*(edge*.29+strip*(.19+.21*coat.x));
        c+=spec*mix(vec3(.64),base,coat.x)*1.56;
        float blink=pow(.5+.5*cos(time*4.+pt.x*3.),8.);
        c=mix(c,base*(.94+.44*blink+.21*energy)+spec*.42,coat.z);
        gl_FragColor=vec4(mix(vec3(1.,.72,.37),c,smoothstep(.02,.63,intact)),1.);
      }`});
  const model=new T.Group();model.scale.setScalar(1.85*r);group.add(model);
  const meshes=Object.entries(geometries).map(([name,geo])=>{
    const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.frustumCulled=false;
    model.add(mesh);return mesh;
  });
  const dust=tidalDust(model,tide.u,true);
  return (time,body,sun,pixels)=>{
    for(const mesh of meshes)mesh.visible=mesh.name===body.kind;
    if(!body.stream){
      model.rotation.set(.15*Math.sin(.88*time),.26*Math.cos(.76*time),
        .16*Math.sin(time*1.17)-.34*Math.tanh(body.v.x*.33));
    }
    u.time.value=time;u.energy.value=body.excited;
    tide.update(body,model,model.scale.x*group.parent.scale.x);dust(pixels);
  };
}
