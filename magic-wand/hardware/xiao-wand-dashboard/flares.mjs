// Impacts, jets and hot tumbling fragments live in the same space as
// the worlds. One bounded slot per event. No emitters survive the scene.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {billboard} from './worlds.mjs';

const TAU=2*Math.PI;

// A sharp shock front moves ahead of the ejecta. Keep the afterglow
// tightly local so a crash doesn't wash out the rest of the room.
const shock=/* glsl */`
  uniform vec3 tint;
  uniform float energy;
  void main(){
    vec2 p=(v-.5)*2.;
    float r=length(p),t=time;
    float n=cloud(p*6.+t*.43);
    float radius=.79*(1.-pow(1.-t,3.));
    float d=r-radius+.033*(n-.5);
    float front=exp(-abs(d)*(168.-84.*t));
    float heat=exp(-sq(d*13.))*(.78+1.43*n);
    float centre=exp(-r*7.)*exp(-8.*t);
    vec3 gold=vec3(1.,.68,.39);
    vec3 col=mix(tint,gold,.56+.44*n)*(.68*front+.076*heat);
    col+=mix(gold,vec3(1.),.45)*1.7*centre;
    gl_FragColor=vec4(col*energy*sq(1.-t),1.);
  }`;

// A jet fires out of both poles as a body passes the horizon. Near the
// source it follows the moving hole. The older ejected matter flies free.
const plume=/* glsl */`
  uniform float roll;
  uniform vec3 shift;
  void main(){
    vec2 origin=turn(-roll)*shift.xy;
    vec2 q=turn(-roll)*(v-.5)*8.;
    float d=abs(q.y-origin.y);
    float propagation=1.-smoothstep(.045,.79,d*.29);
    q-=origin*propagation;
    float r=abs(q.y);
    float age=time-.17*r;
    float gate=smoothstep(0.,.046,age)*(1.-smoothstep(.18,.58,age));
    gate*=smoothstep(.17,.4,r)*(1.-smoothstep(2.17,2.86,r));
    if(gate<.002)discard;
    float cone=.033+r*(.063+.039*sin(r*6.-time*17.));
    float transverse=q.x+.026*sin(r*5.+1.1)*sign(q.y);
    float w=transverse/cone;
    float field=cloud(vec2(w*1.53,r*3.-time*13.));
    float stripe=exp(-sq(w*(1.53+.63*field)));
    float twist=exp(-abs(w-.6*sin(9.*r-time*18.))*9.);
    float filaments=exp(-abs(w+.48*sin(13.*r-time*9.))*9.);
    vec3 tint=mix(vec3(.405,.83,1.),vec3(.18,.37,1.),smoothstep(.03,1.7,r));
    vec3 core=vec3(.91,.989,1.)*stripe*(.18+.56*field);
    vec3 jet=tint*(.36*twist+.29*filaments+.164*exp(-abs(w)*.83));
    gl_FragColor=vec4((jet+core)*gate*.56*exp(-r*.62),1.);
  }`;

const dustVertex=/* glsl */`
  uniform float time,energy,pixels,roll;
  uniform bool jet;
  uniform vec3 shift,tint;
  varying vec3 ink;
  void main(){
    float a=position.x;
    float spread=position.y;
    float speed=position.z;
    float t=time;
    float scatter=1.-pow(1.-t,3.);
    float level=.5+.5*cos(a*17.);
    vec3 p;
    if(jet){
      float birth=.38*fract(speed*18.27);
      float age=max(0.,t-birth);
      float distance=age*(2.68+speed*3.4);
      float side=mod(float(gl_VertexID),2.)*2.-1.;
      float spin=a+side*(distance*4.-age*7.1);
      float cone=spread*(.017+.094*distance);
      vec2 local=vec2(cos(spin)*cone,side*(.137+distance));
      float c=cos(roll),s=sin(roll);
      p=vec3(mat2(c,s,-s,c)*local,cone*sin(spin)+.137);
      p+=shift*(1.-smoothstep(.01,.37,age));
      ink=mix(vec3(.09,.39,.94),vec3(.84,.97,1.),level);
      ink=mix(vec3(1.,.68,.32),ink,smoothstep(.12,.56,distance));
      ink*=.41*smoothstep(.0,.031,age)*(1.-smoothstep(.18,.76,age));
    }else{
      float r=.028+energy*scatter*(.24+speed*1.46);
      p=vec3(cos(a),sin(a),spread*.96-.48)*r;
      p.y-=t*t*.14;
      ink=mix(tint,vec3(1.,.46,.147),level);
      ink+=vec3(1.,.71,.29)*exp(-t*10.);
    }
    ink*=(.17+.98*level*level)*(1.-t);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    gl_PointSize=clamp((.76+level*level*1.86)*pixels/680.,1.1,7.);
  }`;
const dustFragment=/* glsl */`
  varying vec3 ink;
  void main(){
    vec2 p=gl_PointCoord-.5;
    gl_FragColor=vec4(ink*exp(-16.*dot(p,p)),1.);
  }`;

function debrisRock(uniforms,random){
  const rock=new T.IcosahedronGeometry(1,1);
  const vertices=rock.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const fac=.88+.22*Math.sin(x*9+z*5+y*15);
    vertices.setXYZ(i,fac*x,fac*y,fac*z);
  }
  rock.computeVertexNormals();
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`varying vec3 n;varying float intensity;
      void main(){
        n=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal);
        intensity=.51+.46*cos(float(gl_InstanceID)*9.12);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 n;varying float intensity;uniform float time;uniform vec3 tint;
      void main(){
        float light=.12+.74*max(0.,dot(normalize(n),normalize(vec3(-.52,.72,.55))));
        float rim=pow(1.-abs(n.z),2.);
        vec3 glow=vec3(1.,.35,.052)*exp(-time*3.2)*(intensity*1.46+rim);
        vec3 c=light*(tint*.68+.12)+rim*tint*.23+glow;
        gl_FragColor=vec4(c,1.-smoothstep(.51,.98,time));
      }`});
  const mesh=new T.InstancedMesh(rock,mat,36);
  const chips=Array.from({length:mesh.count},()=>{
    const angle=random()*TAU;
    return {dir:new T.Vector3(Math.cos(angle),Math.sin(angle),random()-.5),
      size:.019+.107*random()**2,speed:.37+random()*1.18,aspect:.35+.48*random()};
  });
  const tmp=new T.Object3D();
  mesh.frustumCulled=false;
  function fly(event,t){
    mesh.position.copy(event.p).addScaledVector(event.v,t);
    const distance=1-(1-t)**3;
    chips.forEach(({dir,size,speed,aspect},i)=>{
      tmp.position.copy(dir).multiplyScalar(.057+distance*event.energy*speed);
      tmp.position.y-=.26*t*t;
      tmp.rotation.set(i+t*6,t*speed*7,i+t*3);
      tmp.scale.set(1,aspect,.5).multiplyScalar(size*(1-t*t));
      tmp.updateMatrix();mesh.setMatrixAt(i,tmp.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,fly};
}

export function debris(space,random){
  const uniforms={time:{value:1},detail:{value:1},energy:{value:1},roll:{value:0},pixels:{value:1},
    tint:{value:new T.Vector3()},jet:{value:false},shift:{value:new T.Vector3()}};
  const ring=billboard(3.6,uniforms,shock);
  const ejecta=billboard(8,uniforms,plume);
  const cloud=new T.BufferGeometry();
  const rays=new Float32Array(3*896);
  for(let i=0;i<rays.length;i+=3)rays.set([random()*TAU,random(),random()],i);
  cloud.setAttribute('position',new T.BufferAttribute(rays,3));
  const dust=new T.Points(cloud,new T.ShaderMaterial({uniforms,depthWrite:false,
    transparent:true,blending:T.AdditiveBlending,vertexShader:dustVertex,fragmentShader:dustFragment}));
  const {mesh:rock,fly}=debrisRock(uniforms,random);
  ring.renderOrder=ejecta.renderOrder=3;dust.renderOrder=4;rock.renderOrder=3;
  dust.frustumCulled=false;
  space.add(ring,ejecta,dust,rock);
  return (event,hole,roll,pixels)=>{
    const jet=event.type==='jet',crash=event.type==='shards';
    // Two holes joining fire a jet each way as the ring runs out. A star
    // going off throws a wide, slow shell of its own colour.
    const merger=event.type==='merger',nova=event.type==='nova';
    const t=event.age/(jet?1.74:merger?2.1:nova?1.9:crash?1.05:.47);
    dust.visible=t<1;ring.visible=t<1&&!jet;rock.visible=t<1&&crash&&!['spiral','whorl'].includes(event.kind);
    ejecta.visible=(jet||merger)&&t<1;
    if(t>=1)return;
    ejecta.position.copy(event.p);
    uniforms.time.value=t;
    uniforms.pixels.value=pixels;
    uniforms.jet.value=jet;
    uniforms.roll.value=roll;
    uniforms.energy.value=event.energy;
    uniforms.shift.value.subVectors(hole,event.p);
    const own=event.look?.beam.a;
    if(own)uniforms.tint.value.set(own.r,own.g,own.b);
    else if(['spiral','ocean','void'].includes(event.kind))uniforms.tint.value.set(.14,.67,1);
    else uniforms.tint.value.set(1,.74,.37);
    ring.position.copy(event.p);ring.scale.setScalar(event.energy);
    dust.position.copy(event.p);
    cloud.setDrawRange(0,jet||merger||nova?896:crash?470:146);
    if(rock.visible)fly(event,t);
  };
}
