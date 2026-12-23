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

// Ethan wants "way more content", "different types of everything", all from "a
// whole random generation engine". This is that engine. It decides what comes
// into the sky next, where it lives and what it looks like. It never draws
// anything. One seed always gives the same sky, so a test can repeat one.
//
// Things we can recognise are dealt from a shuffled pack, so Jupiter cannot
// turn up three times before Mars does once. Invented ones fall in between.
export const historic=['sputnik','apollo','cassini','webb','pioneer','horizons','juno','soyuz'];

const TAU=2*Math.PI;
const rgb=hex=>[hex>>16&255,hex>>8&255,hex&255].map(v=>v/255);
// Hue wraps round, so callers can add to it freely.
function hsl(h,s,l){
  const reach=s*Math.min(l,1-l);
  return [0,8,4].map(n=>{
    const k=(n+(h-Math.floor(h))*12)%12;
    return l-reach*Math.max(-1,Math.min(k-3,9-k,1));
  });
}

// Surfaces, in the order the planet shader expects them.
const GAS=0,ROCK=1,ICE=2,MOLTEN=3,HAZE=4,LIVING=5;
// name, surface, radius, [deep, mid, pale, accent, air], four traits, the rest.
// The traits mean something different for each surface:
//   gas     belts, turbulence, great storm, dark poles
//   rock    craters, size of the dark plains, edge of the ice cap, relief
//   ice     size of the cracks, how dark they are, edge of the cap, relief
//   molten  size of the plates, glow, -, relief
//   haze    size of the clouds, contrast, -, -
//   living  size of the continents, sea level, edge of the cap, cloud cover
// The famous ones follow spacecraft photographs, not what a planet "should" be.
const planets=[
  ['jupiter',GAS,.35,[0x7d4128,0xc48d60,0xf2e6d2,0xc9482a,0xb08a68],[8.5,1,1,.6],{air:.35,day:.42,moon:.12,tilt:.05}],
  ['neptune',GAS,.25,[0x16308f,0x2f63d8,0x8fc4ff,0x101f66,0x5a9cff],[4.2,.8,.8,.4],{air:.8,day:.3,tilt:.49}],
  ['uranus',GAS,.25,[0x6fb9c6,0x93d8dd,0xc6f1ee,0xe9ffff,0x9ff0f2],[2.1,.2,0,.25],{air:.7,day:.26,ring:-1,tilt:1.42}],
  ['cobalt giant',GAS,.31,[0x051a66,0x0d46c4,0x6fc2ff,0xf2fbff,0x3f8dff],[6,1.7,.5,.3],{air:1.1,day:.36,tilt:.2}],
  ['ember giant',GAS,.33,[0x1a0a12,0x54182a,0xa8413c,0xff5a1e,0xff6a3a],[7,1.4,.4,.5],{air:.5,day:.5,ember:.9,tilt:-.1}],
  ['mars',ROCK,.2,[0x4a1f16,0xb4522a,0xe3a06a,0xf3dfc4,0xd99a78],[.35,1.5,.86,1.1],{air:.32,day:.33,tilt:.44}],
  ['the moon',ROCK,.17,[0x4d4f56,0x8f9096,0xd6d5d2,0xf4f2ec,0x000000],[1,1.25,0,1.5],{air:0,day:.1,tilt:.03}],
  ['mercury',ROCK,.16,[0x4b4440,0x857a70,0xc4b7a6,0xf5ead8,0x000000],[1.25,2.6,0,1.6],{air:0,day:.07,tilt:0}],
  ['pluto',ROCK,.15,[0x4a2a22,0xb58a6c,0xe8d5bd,0xfff4e2,0x7fb0ff],[.45,1.7,0,1],{air:.45,day:.09,heart:1,tilt:.3}],
  ['io',ROCK,.18,[0x6b4a18,0xdcb63a,0xf7f0b4,0xd8461a,0xffd98a],[.1,1.9,0,.7],{air:.1,day:.25,spots:1,tilt:.02}],
  ['europa',ICE,.17,[0xa88b72,0xd9cbb6,0xf7f2e8,0x8c4a2c,0xcfe4ff],[1.7,.8,0,.5],{air:.12,day:.2,tilt:.02}],
  ['enceladus',ICE,.14,[0x9fc4d6,0xdfeef5,0xffffff,0x3fa7c9,0xd8f2ff],[1.3,.65,0,.8],{air:.35,day:.24,tilt:.1}],
  ['venus',HAZE,.25,[0xa8662c,0xe0b46c,0xfff0c9,0xffffff,0xffe2a0],[1.3,.75,0,0],{air:.9,day:-.12,tilt:.05}],
  ['titan',HAZE,.21,[0x8f4c10,0xd98f2e,0xf5c56a,0xffffff,0x8a7bff],[1.1,.35,0,0],{air:1.2,day:.12,tilt:.46}],
  ['lava world',MOLTEN,.2,[0x160b0c,0x3a1713,0x6b2a1c,0xff5a12,0xff5a2a],[2.2,1.2,0,1],{air:.6,day:.2,tilt:.1}],
  ['violet earth',LIVING,.24,[0x0b2f5e,0x6d3f97,0xf6f2ff,0xd9a06b,0x8fb6ff],[1.7,.5,.84,.75],{air:1,day:.22,moon:.1,tilt:.36}],
  ['ocean world',LIVING,.23,[0x04506e,0x2f9c74,0xffffff,0xe8d59a,0x7fe6ff],[2.3,.61,.9,.95],{air:1.1,day:.25,tilt:-.28}]
];

// Star colours run from cool to hot across the disc: edge, face, brightest,
// then the light around it. cells is how small the boiling patches look.
const stars=[
  ['red supergiant',.36,[0x8f1408,0xff5a1c,0xffc27a],0xff4a1c,{cells:.4,air:.8,power:.75}],
  ['blue supergiant',.27,[0x3f78ff,0xa9d2ff,0xffffff],0x5b9dff,{cells:.8,air:1.15,power:1.25}],
  ['orange dwarf',.17,[0xb53a0c,0xff9d3c,0xffe9b8],0xff8a35,{cells:1.2,air:.8,power:.9}],
  ['white dwarf',.085,[0x9fc6ff,0xe6f3ff,0xffffff],0x9ccaff,{cells:1.6,air:1.1,power:1}],
  ['pulsar',.075,[0x6aa8ff,0xd8ecff,0xffffff],0x6fb4ff,{cells:2,air:.9,power:1,beams:1}],
  ['magnetar',.08,[0xa45bff,0xe8c8ff,0xffffff],0xb06aff,{cells:2,air:1,power:1,beams:1}],
  ['carbon star',.29,[0x4d0508,0xc71f12,0xff7a3c],0xd9241a,{cells:.55,air:.9,power:.6}],
  ['twin stars',.2,[0xc7540f,0xffb347,0xfff1c4],0xffa23f,{cells:1,air:.75,power:1,moon:.58}],
  ['blue and gold pair',.19,[0xd9760f,0xffc85a,0xfff6d8],0xffb84a,{cells:1,air:.75,power:1,moon:.4,cold:1}]
];

// Colourful gas you can catch, stir, throw and feed to a hole. The shape is
// an index into the particle shader. Colours run from the middle outwards.
// Ethan rejected the brown gas, so nothing here is allowed to go brown.
const clouds=[
  ['ring nebula',0,[0x2f7dff,0x8dffcf,0xff5a4a],{pitch:.35}],
  ['helix nebula',0,[0x25c4ff,0xffa84f,0xff2f4e],{pitch:-.55}],
  ['crab nebula',1,[0x5f9dff,0xffb04a,0xff3d3a],{pitch:.2,beams:1}],
  ['orion nebula',2,[0xdff0ff,0xff5fa2,0x6f4dff],{pitch:0}],
  ['butterfly nebula',3,[0xfff2cf,0xff8a3d,0x3f7dff],{pitch:.15}],
  ['cat’s eye nebula',4,[0xa6fff2,0x37d18a,0xff4f86],{pitch:.3}],
  ['veil nebula',5,[0x2fdcff,0x8f7bff,0xff4668],{pitch:.1}],
  ['rosette nebula',6,[0x9fd0ff,0xff4f7d,0xc13dff],{pitch:-.2}]
];

// How much room each kind takes up on screen, in contact radii.
const reach=b=>b.radius*({spiral:1.7,whorl:1.7,rings:1.7,cloud:1.35,void:2.6,rogue:1.8}[b.kind]??1.1);

export function genesis(seed){
  // Mulberry32. Nearby seeds give unrelated skies.
  let state=seed>>>0;
  const random=()=>{
    state=state+0x6D2B79F5>>>0;
    let t=state;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
  const between=(a,b)=>a+(b-a)*random();
  function shuffled(list){
    const out=[...list];
    for(let i=out.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [out[i],out[j]]=[out[j],out[i]];
    }
    return out;
  }
  const packs=new Map();
  function deal(pack){
    let left=packs.get(pack);
    if(!left?.length)packs.set(pack,left=shuffled(pack));
    return left.pop();
  }
  const light=([r,g,b])=>({r,g,b});

  function invent(){
    const h=random(),near=h+between(-.09,.09),far=h+between(.38,.62);
    const surface=[GAS,GAS,GAS,LIVING,ICE,MOLTEN,HAZE,ROCK][Math.floor(random()*8)];
    let colours,traits,rest={air:between(.5,1.1)};
    if(surface===GAS){
      colours=[hsl(h,.65,.22),hsl(near,.62,.5),hsl(near+.06,.72,.84),hsl(far,.85,.56),hsl(near,.8,.65)];
      traits=[between(3,11),between(.5,1.8),random()<.6?between(.6,1):0,between(.1,.7)];
      if(random()<.4)rest.ring=random()<.4?-1:between(.5,1);
      if(random()<.5)rest.moon=between(.09,.17);
      if(random()<.18)rest.ember=between(.4,1);
    }else if(surface===LIVING){
      colours=[hsl(between(.48,.66),.75,.2),hsl(h,.5,.4),[.96,.98,1],hsl(near+.1,.5,.62),hsl(between(.47,.62),.9,.72)];
      traits=[between(1.3,2.7),between(.42,.6),between(.78,.95),between(.4,1)];
      if(random()<.5)rest.moon=between(.09,.16);
    }else if(surface===ICE){
      colours=[hsl(between(.48,.66),.4,.62),hsl(between(.48,.66),.35,.86),[1,1,1],hsl(h,.75,.42),hsl(.55,.9,.85)];
      traits=[between(1.1,2.4),between(.5,1),0,between(.4,1)];
    }else if(surface===MOLTEN){
      const fire=random()<.7?between(.0,.08):between(.5,.85);
      colours=[hsl(h,.2,.07),hsl(h,.25,.15),hsl(h,.25,.28),hsl(fire,1,.54),hsl(fire,.95,.6)];
      traits=[between(1.5,3),between(.8,1.5),0,1];
    }else if(surface===HAZE){
      colours=[hsl(h,.7,.38),hsl(near,.68,.64),hsl(near+.05,.8,.87),[1,1,1],hsl(far,.85,.7)];
      traits=[between(.9,1.7),between(.4,.9),0,0];
    }else{
      colours=[hsl(h,.28,.2),hsl(near,.38,.46),hsl(near+.04,.4,.76),[.97,.95,.91],hsl(near,.6,.7)];
      traits=[between(.3,1.3),between(1,2.6),random()<.4?between(.8,.92):0,between(.9,1.5)];
      rest.air=random()<.5?0:between(.1,.5);
    }
    return ['invented world',surface,surface===GAS?between(.24,.36):between(.14,.25),colours,traits,
      {...rest,day:between(.1,.45)*(random()<.15?-1:1),tilt:between(-.6,.6)}];
  }
  function planet(){
    const invented=random()<.36;
    const [name,surface,radius,inks,traits,rest]=invented?invent():deal(planets);
    const [deep,mid,pale,accent,air]=invented?inks:inks.map(rgb);
    return {name,radius,mass:.32+radius*2.3,day:rest.day,tilt:rest.tilt,pitch:between(.05,.32),
      moon:rest.moon||0,pace:between(.5,.95),lead:random()*TAU,
      paint:{family:surface,deep,mid,pale,accent,tint:air,traits,air:rest.air,ring:rest.ring||0,
        quirks:[rest.spots||0,rest.heart||0,rest.ember||0],seed:Math.floor(random()*90)+.5},
      beam:{a:light(surface===MOLTEN?accent:mid),b:light(surface===GAS&&!invented?accent:pale),
        twist:between(1.2,3)*(random()<.5?-1:1),flare:between(.22,.5)}};
  }
  function star(want){
    let card=deal(stars);
    // The one that lights every planet has to be bright enough to do it.
    while(want==='sun'&&card[1]<.16)card=deal(stars);
    // What is left of a star that has just been blown apart is very small.
    while(want==='remnant'&&card[1]>.1)card=deal(stars);
    const [name,radius,inks,glow,rest]=card,[ember,flame,core]=inks.map(rgb);
    return {name,radius:want==='sun'?Math.min(.3,radius):radius,
      mass:.7+radius,day:between(.05,.2),tilt:between(-.4,.4),pitch:0,
      moon:rest.moon||0,cold:!!rest.cold,pace:between(1.1,1.7),lead:random()*TAU,
      paint:{ember,flame,core,aura:rgb(glow),cells:rest.cells,air:rest.air,beams:rest.beams||0,seed:random()*TAU},
      power:rest.power,beam:{a:light(rgb(glow)),b:light(core),twist:between(2.4,4.4),flare:.9}};
  }
  function cloud(){
    const [name,form,colours,rest]=deal(clouds);
    let [inner,middle,outer]=colours.map(rgb);
    if(random()<.38){
      // Same kind of cloud, different gas. Neighbouring hues stay far apart,
      // because close ones mix to mud.
      const h=random(),step=between(.2,.36)*(random()<.5?-1:1);
      inner=hsl(h,.95,.72);middle=hsl(h+step,.95,.64);outer=hsl(h+2*step,.95,.6);
    }
    return {name,radius:between(.36,.46),mass:.42,day:between(.03,.08),tilt:random()*TAU,pitch:rest.pitch+between(-.25,.25),moon:0,
      paint:{form,inner,middle,outer,beams:rest.beams||0,seed:Math.floor(random()*60)+.5},
      beam:{a:light(middle),b:light(inner),twist:between(1.4,3.2),flare:.6}};
  }
  // Pick the emptiest of a few dozen places. That spreads the sky out without
  // the look of a grid. Gas sits further back so worlds pass in front of it.
  function place(body,others){
    const deepSky=body.kind==='cloud';
    let best=-Infinity;
    for(let i=0;i<36;i++){
      const angle=random()*TAU,far=Math.sqrt(random());
      const x=2.86*far*Math.cos(angle),y=.1+1.46*far*Math.sin(angle);
      const z=deepSky?between(-1.15,-.35):between(-.75,.7);
      let gap=1.4;
      for(const o of others){
        if(o===body||o.phase==='waiting')continue;
        const depth=deepSky||o.kind==='cloud'?.25:.6;
        gap=Math.min(gap,Math.hypot(o.home.x-x,o.home.y-y,depth*(o.home.z-z))-reach(o)-reach(body));
      }
      if(gap>best){best=gap;body.home.set(x,y,z);}
    }
    return body;
  }
  const makers={world:planet,star,cloud,sun:()=>star('sun')};
  return {random,between,place,
    look(slot,want){return makers[slot](want);},
    // Every other visitor is a real spacecraft from history.
    fleet(hulls){
      const own=shuffled(hulls);let turn=0;
      return ()=>turn++%2?own[(turn>>1)%own.length]:deal(historic);
    }};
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
