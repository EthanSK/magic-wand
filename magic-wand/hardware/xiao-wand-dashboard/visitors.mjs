// The sky, moving sun and occluders use the same rotating frame as
// the geometry packed by scripts/observatory/encounters.py.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {visiting} from './orbit.mjs';
import {tidalUniforms,tidalVertex,tidalDust} from './tides.mjs';

export function decodeVisitors(bytes){
  const src=new DataView(bytes),out={};
  if(src.getUint32(0)!==0x56495332)throw new Error('Unknown visitor format');
  const names=new TextDecoder();
  let at=4;
  for(const expected of visiting){
    const name=names.decode(new Uint8Array(bytes,at,16)).replace(/\0+$/,'');
    if(name!==expected)throw new Error('Mismatched visitor mesh');
    at+=16;
    const count=src.getUint32(at,true),n=src.getUint32(at+4,true);
    at+=8;
    if(!count||!n||n%3||at+16*count+4*n>bytes.byteLength)throw new Error('Bad visitor mesh');
    const g=new T.BufferGeometry(),xyz=new Float32Array(3*count);
    const ambient=new Uint8Array(count);
    const normals=new Int8Array(3*count),colours=new Uint8Array(3*count),finish=new Uint8Array(3*count);
    for(let i=0;i<count;i++,at+=16){
      ambient[i]=src.getUint8(at+15);
      for(let k=0;k<3;k++){
        xyz[3*i+k]=src.getInt16(at+2*k,true)/32000;
        normals[3*i+k]=src.getInt8(at+6+k);
        colours[3*i+k]=src.getUint8(at+9+k);
        finish[3*i+k]=src.getUint8(at+12+k);
      }
    }
    g.setAttribute('position',new T.BufferAttribute(xyz,3));
    g.setAttribute('ambient',new T.BufferAttribute(ambient,1,true));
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

// A single shadow map follows the current visitor. Draw the hull from
// the moving star, in hull coordinates, before the two sky passes.
// Reuse the target and restore the header's viewport and scroll crop.
export function sunCamera(renderer,sky){
  const depth=new T.DepthTexture(512,512,T.UnsignedIntType);
  const target=new T.WebGLRenderTarget(512,512,{depthTexture:depth});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const hull=new T.Mesh(new T.BufferGeometry(),new T.MeshDepthMaterial({colorWrite:false,side:T.DoubleSide}));
  hull.frustumCulled=false;scene.add(hull);
  const matrix=new T.Matrix4();
  return {sky,depth,matrix,draw(geometry,light){
    const d=light.length();
    if(d<1.06)return false;
    camera.position.copy(light);
    camera.up.set(0,1,0);
    if(Math.abs(light.y)>.98*d)camera.up.set(1,0,0);
    camera.lookAt(0,0,0);
    camera.near=d-1.04;camera.far=d+1.04;
    camera.fov=2*Math.asin(1.02/d)*180/Math.PI;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    hull.geometry=geometry;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try{renderer.clearDepth();renderer.render(scene,camera);}
    finally{renderer.setRenderTarget(previous);}
    return true;
  },dispose(){target.dispose();hull.material.dispose();}};
}

const hullLight=/* glsl */`
  varying vec3 base,coat,pt,shade;
  varying float intact,ao;
  uniform float time,energy,strength;
  uniform vec3 eye,star,well;
  uniform vec4 ocean,rings;
  uniform sampler2D sky,depthMap;
  uniform mat4 shadowMatrix;
  uniform mat3 toSky;
  uniform bool shadows;
  float sat(float x){return clamp(x,0.,1.);}
  float square(float x){return x*x;}

  float visibleSun(vec3 n,float nl){
    if(!shadows)return 1.;
    vec4 q=shadowMatrix*vec4(pt+n*(.002+.003*(1.-nl)),1.);
    vec3 uv=.5+.5*q.xyz/q.w;
    float seen=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      float d=texture2D(depthMap,uv.xy+vec2(float(i),float(j))/512.).x;
      seen+=step(uv.z-.00097,d);
    }
    return seen/9.;
  }
  float eclipse(vec4 body,vec3 l,float distanceToSun){
    vec3 delta=body.xyz-pt;
    float t=dot(delta,l);
    if(t<0.||t>distanceToSun||body.w<.001)return 1.;
    float rim=.014+.24*t/distanceToSun;
    return smoothstep(body.w-rim,body.w+rim,length(delta-l*t));
  }
  // GGX distribution, Smith masking and Schlick Fresnel. Packed albedos
  // were gamma encoded in Blender. Light and reflection stay linear here.
  vec3 brdf(vec3 n,vec3 v,vec3 l,vec3 albedo,vec3 f0,float rough){
    vec3 h=normalize(l+v);
    float nv=max(dot(n,v),.001),nl=sat(dot(n,l)),nh=sat(dot(n,h));
    float a2=square(rough*rough);
    float d=a2/max(.000001,square(1.+nh*nh*(a2-1.)));
    float k=square(rough+1.)*.125;
    float g=1./(4.*mix(k,1.,nv)*mix(k,1.,nl));
    vec3 f=f0+(1.-f0)*pow(1.-sat(dot(h,v)),5.);
    return nl*((1.-f)*(1.-coat.x)*albedo+f*d*g);
  }
  void main(){
    if(intact<.018)discard;
    vec3 n=normalize(shade)*(gl_FrontFacing?1.:-1.);
    vec3 v=normalize(eye-pt);
    vec3 toLight=star-pt,l=normalize(toLight);
    float d=length(toLight),nl=sat(dot(n,l));
    float visibility=visibleSun(n,nl)*eclipse(ocean,l,d)*eclipse(rings,l,d);
    float rough=clamp(coat.y,.19,.93);
    vec3 albedo=pow(base,vec3(2.2)),f0=mix(vec3(.041),albedo,coat.x);
    float occlusion=.09+.91*ao*ao;
    vec3 ray=toSky*reflect(-v,n);
    vec2 uv=vec2(.5)+ray.xy/(1.35+.98*abs(ray.z));
    vec3 nebula=texture2D(sky,uv,rough*5.).rgb;
    vec3 normalSky=toSky*n;
    float upper=sat(.5+.5*normalSky.y);
    float horizon=pow(1.-sat(dot(n,v)),4.);
    vec3 fill=mix(vec3(.048,.048,.055),vec3(.19,.24,.33),upper);
    vec3 env=fill*(.21+.16*ray.y)+nebula*vec3(.63,.8,1.05);
    vec3 c=occlusion*(albedo*fill*(1.-.59*coat.x)+env*mix(f0,vec3(.76),horizon)*(1.-.65*rough));
    float heat=strength*min(3.6,46./(3.+d*d))*visibility;
    c+=brdf(n,v,l,albedo,f0,rough)*vec3(1.,.88,.714)*heat;
    // Low reflected light from the blue planet and accretion disk.
    vec3 earth=ocean.xyz-pt,fire=well-pt;
    c+=albedo*occlusion*(vec3(.2,.38,.67)*sat(dot(normalize(earth),n))*ocean.w/(.5+dot(earth,earth))
      +vec3(1.,.43,.19)*sat(dot(normalize(fire),n))/(1.+dot(fire,fire)));
    c+=brdf(n,v,v,albedo,f0,max(.45,rough))*.11*energy;
    c+=coat.z*albedo*(.8+1.4*pow(.5+.5*cos(3.4*time+pt.x*4.),12.));
    // Gentle highlight roll-off lets small insulation seams survive.
    c=c/(1.+c);
    gl_FragColor=vec4(mix(vec3(.96,.49,.135),c,smoothstep(.015,.72,intact)),1.);
    #include <colorspace_fragment>
  }`;

export function encounter(group,r,geometries,lighting,worlds){
  const tide=tidalUniforms(),inverse=new T.Quaternion();
  const u={...tide.u,time:{value:0},energy:{value:0},strength:{value:0},
    sky:{value:lighting.sky},depthMap:{value:lighting.depth},shadowMatrix:{value:lighting.matrix},
    shadows:{value:false},toSky:{value:new T.Matrix3()},
    eye:{value:new T.Vector3()},star:{value:new T.Vector3()},well:{value:new T.Vector3()},
    ocean:{value:new T.Vector4()},rings:{value:new T.Vector4()}};
  const material=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
    vertexShader:tidalVertex+`
      attribute vec3 pigment,finish;
      attribute float ambient;
      varying vec3 shade,base,coat,pt;
      varying float intact,ao;
      void main(){
        vec4 q=displace(position);
        intact=q.w;ao=ambient;
        shade=normal;base=pigment;coat=finish;pt=q.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
      }`,
    fragmentShader:hullLight});
  const model=new T.Group();model.scale.setScalar(1.96*r);group.add(model);
  const meshes=Object.entries(geometries).map(([name,geo])=>{
    const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.frustumCulled=false;
    model.add(mesh);return mesh;
  });
  const dust=tidalDust(model,tide.u,true),tmp=new T.Vector3();
  const {ocean,rings,void:hole}=Object.fromEntries(worlds.map(w=>[w.kind,w]));
  return (time,body,sun,pixels,companion,camera)=>{
    for(const mesh of meshes)mesh.visible=mesh.name===body.kind;
    if(!body.stream){
      const roll=body.kind==='asteroid'?time*.25:body.kind==='habitat'?time*.12:.085*Math.sin(time*.65);
      model.rotation.set(.14*Math.sin(.61*time),.24*Math.cos(.44*time),roll+(body.approach?.bank??0)-.29*Math.tanh(body.v.x*.3));
    }
    model.updateMatrix();
    inverse.copy(model.quaternion).invert();
    u.toSky.value.getNormalMatrix(model.matrix).multiplyScalar(model.scale.x);
    const unit=model.scale.x*group.parent.scale.x;
    const local=p=>tmp.subVectors(p,body.p).applyQuaternion(inverse).divideScalar(unit);
    u.eye.value.copy(local(camera));u.star.value.copy(local(sun.p));u.well.value.copy(local(hole.p));
    for(const item of [ocean,rings]){
      const p=local(item.p);
      u[item.kind].value.set(p.x,p.y,p.z,item.phase==='orbit'?item.radius*item.scale/unit:0);
    }
    u.strength.value=sun.scale*(sun.phase==='infall'?Math.exp(-sun.elapsed*2.4):1);
    u.shadows.value=!body.stream&&u.strength.value>.01&&pixels>8&&
      lighting.draw(geometries[body.kind],u.star.value);
    u.time.value=time;u.energy.value=body.excited;
    tide.update(body,model,unit);dust(pixels);
  };
}
