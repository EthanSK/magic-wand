import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Ethan's "light speed ... and then stops" needs a moment at rest before
// normal navigation takes over. Interleave it with quieter entrances on
// a cycle coprime to the 19 hulls and 16 routes. — GPT-6.3 Astra
const entries=[
  {mode:'jump',duration:.475},
  {mode:'bank',duration:1.24},
  {mode:'skim',duration:.93},
  {mode:'coast',duration:.86},
  {mode:'dive',duration:1.13}
];
export function entranceAt(pass){
  return entries[pass%entries.length];
}

// Reserve a visible patch of sky, favouring the start of this flight.
// Project nearby worlds forward a little so a jump rarely lands inside
// a planet. This is a staging choice, never a force on the other bodies. — GPT-6.3 Astra
export function planEntry(pass,ship,bodies,side,height){
  const {mode,duration}=entranceAt(pass);
  const up=pass%4<2?1:-1;
  const limit=Math.max(.25,Math.min(1.06,(height-.31)*.62));
  const y=T.MathUtils.clamp(ship.home.y,-limit,limit);
  let best=-Infinity;
  for(const x of [1.64,2.16]){
    for(const h of [y,up*limit,-up*limit,0]){
      const z=.39;
      let clearance=1.15;
      for(const b of bodies){
        if(b===ship||b.phase!=='orbit')continue;
        const k=(8-z)/(8-b.p.z);
        const dx=-side*x-(b.p.x+b.v.x*duration)*k;
        const dy=h-(b.p.y+b.v.y*duration)*k;
        clearance=Math.min(clearance,Math.hypot(dx,dy)-b.radius*k);
      }
      const score=clearance-.16*Math.abs(y-h)-.22*(x-1.64);
      if(score>best){best=score;ship.home.set(-side*x,h,z);}
    }
  }
  const end=ship.home,start=end.clone(),velocity=new T.Vector3();
  const bend=new T.Vector3();
  switch(mode){
    case 'jump':
      start.set(3.72*side,1.31*up,-15);
      break;
    case 'bank':
      start.set(-3.96*side,-1.82*up,-1.6);
      bend.set(.84*side,1.24*up,.46);
      velocity.set(1.44*side,-.8*up,-.24);
      break;
    case 'skim':
      start.set(-1.75*side,1.26*up,4.32);
      velocity.set(.83*side,-.32*up,-1.46);
      break;
    case 'coast':
      start.set(-4.05*side,y*.72,-.52);
      velocity.set(1.25*side,.14*up,.39);
      break;
    case 'dive':
      start.set(-.62*side,3.88*up,-2.55);
      bend.set(-.74*side,0,-.29);
      velocity.set(.78*side,-1.6*up,.54);
      break;
  }
  ship.p.copy(start);
  ship.v.set(0,0,0);
  ship.scale=0;
  return {mode,duration,start,end,bend,velocity,age:0,bank:0};
}

// Quadratic approach with the specified final velocity. The extra bank
// has zero derivative at both ends. The jump alone cuts velocity on the
// exact stop frame, with no overshoot or recoil. — GPT-6.3 Astra
export function approach(ship){
  const {mode,duration,start,end,bend,velocity}=ship.approach;
  const t=Math.min(1,ship.elapsed/duration),u=1-t;
  ship.scale=T.MathUtils.smoothstep(t,0,mode==='jump'?.21:.35);
  if(mode==='jump'){
    ship.p.lerpVectors(start,end,t);
  }else{
    ship.approach.bank=bend.y*16*t*t*u*u*.46*Math.sign(end.x);
    ship.p.lerpVectors(start,end,1-u*u)
      .addScaledVector(velocity,-duration*t*u).addScaledVector(bend,16*t*t*u*u);
    ship.v.subVectors(end,start).multiplyScalar(2*u/duration)
      .addScaledVector(velocity,2*t-1).addScaledVector(bend,32*t*u*(1-2*t)/duration);
  }
  if(t===1){
    ship.p.copy(end);
    ship.v.copy(velocity);
    ship.phase='orbit';
  }
}

// Thin streaks share the approaching hull's line of flight in 3D. As
// the hull stops, their tails catch up and a lens flare decays in place.
// Reuse one draw for the streaks and one for the stop. — GPT-6.3 Astra
export function jumpLight(space){
  const uniforms={start:{value:new T.Vector3()},end:{value:new T.Vector3()},
    progress:{value:0},after:{value:0}};
  const group=new T.Group();
  space.add(group);
  group.visible=false;
  function layer(geometry,vertexShader,fragmentShader){
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader,fragmentShader
    }));
    mesh.frustumCulled=false;
    group.add(mesh);
    return mesh;
  }
  const ribbons=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  ribbons.instanceCount=56;
  layer(ribbons,`
    uniform vec3 start,end;
    uniform float progress,after;
    varying vec2 v;
    varying vec3 tint;
    void main(){
      float id=float(gl_InstanceID);
      float angle=id*2.399963;
      vec2 axis=vec2(cos(angle),sin(angle));
      vec3 seed=fract((id+1.)*vec3(.754878,.56984,.438447));
      vec3 offset=vec3(axis*(.22+seed.x*seed.x*.93),0.);
      float head=min(1.,progress*(1.04+.14*seed.y)-seed.z*.14);
      float tail=max(0.,head-(.38+.47*seed.y)*(1.-smoothstep(0.,.19,after)));
      vec3 a=mix(start,end,tail)+offset;
      vec3 b=mix(start,end,head)+offset;
      vec4 p=modelViewMatrix*vec4(a,1.),q=modelViewMatrix*vec4(b,1.);
      vec2 d=p.xy*q.z-q.xy*p.z;
      vec2 normal=vec2(-d.y,d.x)/max(.001,length(d));
      vec4 point=mix(p,q,uv.x);
      point.xy+=normal*(uv.y-.5)*(.032+.06*seed.z*seed.z);
      gl_Position=projectionMatrix*point;
      v=uv;
      tint=mix(vec3(.09,.42,1.),vec3(.65,.93,1.),seed.y);
      if(seed.z>.9)tint=vec3(1.,.64,.3);
      tint*=smoothstep(0.,.27,progress)*(1.-smoothstep(.015,.17,after))*(.66+seed.z*1.4);
    }`,`
    varying vec2 v;
    varying vec3 tint;
    void main(){
      float y=abs(v.y-.5);
      float width=max(.065,fwidth(v.y)*.52);
      float line=.071/width*exp(-y*y/(width*width))+.15*exp(-y*y*21.);
      float falloff=v.x*v.x*(1.-smoothstep(.91,1.,v.x));
      gl_FragColor=vec4(tint*line*falloff,1.);
    }`);
  const flash=layer(new T.PlaneGeometry(3.7,2.2),`
    varying vec2 p;
    void main(){
      p=position.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,`
    uniform float progress,after;
    varying vec2 p;
    void main(){
      float rise=smoothstep(.84,1.,progress);
      float r=length(p);
      float line=exp(-abs(p.y)*66.-abs(p.x)*2.1);
      float halo=exp(-r*5.4);
      float ring=length(vec2(p.x,p.y*1.7))-(.24+1.16*(1.-exp(-after*6.)));
      float front=exp(-abs(ring)*(58.-88.*after))*(1.-smoothstep(.0,.43,after));
      vec3 c=vec3(.19,.55,1.)*(line*3.8+halo*1.5)*exp(-after*13.);
      c+=vec3(.44,.76,1.)*front*.38;
      gl_FragColor=vec4(c*rise,1.);
    }`);
  return ship=>{
    const entry=ship.approach;
    group.visible=entry?.mode==='jump'&&entry.age<entry.duration+.43&&
      (ship.phase==='arriving'||ship.phase==='orbit');
    if(!group.visible)return;
    uniforms.start.value.copy(entry.start);
    uniforms.end.value.copy(entry.end);
    uniforms.progress.value=Math.min(1,entry.age/entry.duration);
    uniforms.after.value=Math.max(0,entry.age-entry.duration);
    flash.position.copy(entry.age<entry.duration?ship.p:entry.end);
    flash.position.z-=.38;
  };
}
