// Impacts, jets and dust live in the same space as the worlds. One bounded
// slot per event. No emitters survive the scene. The solid parts of a broken
// world are in wreckage.mjs. This is only the flash and the grit around them.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {billboard} from './worlds.mjs';
import {moonExposure,moonLanes} from './orbit.mjs';

const TAU=2*Math.PI;

export function moonTrails(space){
  // Leave a little light where each rock actually travelled, including
  // when a player slings it away. One reusable ribbon mesh for the whole
  // system, including the two fine crescents that invite a drop.
  const steps=48,strip=2*(steps+1),capacity=moonLanes.length*strip;
  const positions=new Float32Array(capacity*3),light=new Float32Array(capacity*4);
  const geometry=new T.BufferGeometry(),indices=[];
  geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('glow',new T.BufferAttribute(light,4).setUsage(T.DynamicDrawUsage));
  for(let i=0;i<capacity;i+=2){
    if(i%strip===2*steps)continue;
    indices.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
    vertexShader:`attribute vec4 glow; varying vec4 filament;
      void main(){
        filament=glow;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec4 filament;
      void main(){
        float x=abs(filament.w);
        float ray=exp(-x*x*84.)+.24*(1.-x)*(1.-x)+.15*exp(-abs(x-.43)*27.);
        gl_FragColor=vec4(filament.rgb*ray,1.);
      }`
  });
  material.forceSinglePass=true;
  const ribbons=new T.Mesh(geometry,material);
  ribbons.name='Moon trails';ribbons.frustumCulled=false;ribbons.visible=false;
  space.add(ribbons);
  let n=0;
  function pair(p,dx,dy,r,g,b){
    for(let side=-1;side<=1;side+=2){
      positions[n*3]=p.x+side*dx;positions[n*3+1]=p.y+side*dy;positions[n*3+2]=p.z;
      light[n*4]=r;light[n*4+1]=g;light[n*4+2]=b;light[n*4+3]=side;
      n++;
    }
  }
  function sample(m,i,out){
    if(i<=0)return out.copy(m.piece.p);
    const back=3*(Math.round(i*m.path.length/(steps*3))-1);
    return out.fromArray(m.path,(m.head+m.path.length-back)%m.path.length);
  }
  const at=new T.Vector3(),before=new T.Vector3(),after=new T.Vector3();
  return (sim,time,scale)=>{
    n=0;
    const guide=sim.moonGuide;
    if(guide){
      const {world,lane,sense}=guide,{flat,tilt,gap}=lane;
      const size=world.radius+gap,wide=Math.max(.019,3.3/scale),power=.58*sim.grip;
      for(let i=0;i<=steps;i++){
        const turn=i/steps,a=turn*TAU+time*sense*1.6,c=Math.cos(a),s=Math.sin(a);
        const shine=power*Math.pow(.5+.5*Math.cos(turn*TAU*2),3);
        at.set(size*c,size*s*flat,size*s*tilt).add(world.p);
        pair(at,c*wide,s*wide,shine*.62,shine*.83,shine);
      }
    }
    for(const m of sim.moons){
      const {piece,age,flight}=m;
      if(piece.phase!=='orbit')continue;
      // Ice blue once captured. A flash of gold runs down the old path
      // as the rock shoots off, then fades along with the tail.
      const bright=Math.min(1,(age+flight)*6)*(1-T.MathUtils.smoothstep(flight,.4*moonExposure,moonExposure));
      const width=Math.max(4.6/scale,piece.radius*.38);
      for(let i=0;i<=steps;i++){
        sample(m,i,at);sample(m,i-1,before);sample(m,Math.min(steps,i+1),after);
        const dx=after.x-before.x,dy=after.y-before.y,q=i/steps;
        const w=width*(1-.7*q)/Math.max(.0001,Math.hypot(dx,dy));
        const warm=flight?T.MathUtils.smoothstep(flight-q*.28,0,.054):0;
        const power=bright*(1-q)*(1-q);
        pair(at,-dy*w,dx*w,power*(.29+1.66*warm),power*(.82-.14*warm),power*(1.36-1.16*warm));
      }
    }
    geometry.setDrawRange(0,n/strip*6*steps);
    ribbons.visible=n>0;
    if(n)geometry.attributes.position.needsUpdate=geometry.attributes.glow.needsUpdate=true;
  };
}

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
  uniform bool jet,struck;
  uniform vec3 shift,tint,away,slide;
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
    }else if(struck){
      // Grit sprays up off the spot that was hit in a leaning cone, and on past
      // in the direction the other world was going. A ball of sparks round the
      // middle looked like confetti, and as though nothing had hit it. — Claude Opus 5.6
      vec3 across=normalize(cross(away,abs(away.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.)));
      vec3 beside=cross(away,across);
      float lift=fract(spread*7.31),swift=.18+1.9*speed*speed*speed;
      vec3 path=(cos(a)*across+sin(a)*beside)*(.55+.6*spread)+away*(.25+.75*lift)+slide*(.5+1.3*lift);
      p=path*swift*energy*(1.-exp(-2.4*t))*1.15;
      ink=mix(vec3(1.,.30,.05),vec3(1.,.80,.46),exp(-t*7.))*(.35+1.2*exp(-t*5.));
      ink=mix(ink,tint*.5,smoothstep(.05,.7,t)*level);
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

export function debris(space,random){
  const uniforms={time:{value:1},detail:{value:1},energy:{value:1},roll:{value:0},pixels:{value:1},
    tint:{value:new T.Vector3()},jet:{value:false},shift:{value:new T.Vector3()},
    struck:{value:false},away:{value:new T.Vector3(0,0,1)},slide:{value:new T.Vector3()}};
  // The flash of a crash is over long before the grit has settled.
  const flash={value:1},ring=billboard(3.6,{...uniforms,time:flash},shock);
  const ejecta=billboard(8,uniforms,plume);
  const cloud=new T.BufferGeometry();
  const rays=new Float32Array(3*896);
  for(let i=0;i<rays.length;i+=3)rays.set([random()*TAU,random(),random()],i);
  cloud.setAttribute('position',new T.BufferAttribute(rays,3));
  const dust=new T.Points(cloud,new T.ShaderMaterial({uniforms,depthWrite:false,
    transparent:true,blending:T.AdditiveBlending,vertexShader:dustVertex,fragmentShader:dustFragment}));
  ring.renderOrder=ejecta.renderOrder=3;dust.renderOrder=4;
  dust.frustumCulled=false;
  space.add(ring,ejecta,dust);
  return (event,hole,roll,pixels)=>{
    const jet=event.type==='jet',crash=event.type==='shards',struck=crash&&!!event.way;
    // Two holes joining fire a jet each way as the ring runs out. A star
    // going off throws a wide, slow shell of its own colour.
    const merger=event.type==='merger',nova=event.type==='nova';
    const t=event.age/(jet?1.74:merger?2.1:nova?1.9:struck?1.7:crash?1.05:.47);
    flash.value=struck?event.age/.4:t;
    dust.visible=t<1;ring.visible=flash.value<1&&!jet;
    ejecta.visible=(jet||merger)&&t<1;
    if(t>=1)return;
    ejecta.position.copy(event.p);
    uniforms.struck.value=struck;
    if(struck){uniforms.away.value.copy(event.way);uniforms.slide.value.copy(event.slide);}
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
    // Keep that flash small. It should not hide the world coming apart.
    ring.position.copy(event.p);ring.scale.setScalar(event.energy*(struck?.5:1));
    dust.position.copy(event.p);
    cloud.setDrawRange(0,jet||merger||nova||struck?896:crash?470:146);
  };
}
