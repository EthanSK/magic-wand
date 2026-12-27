// Ethan's wand absorbs the look of the world under its tip. Colour and
// movement travel together, then linger a little when the aim changes.
// Values are display RGB for the light shaders, followed by twist and flare.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const spectra={
  sky:    [0x86daff,0xb8aaff,1.05,.12],
  station:[0xe0e7f4,0x90a9cd,1.8,.32],
  shuttle:[0xe2ebee,0xdfae81,2.4,.27],
  saucer:[0x92c0cf,0xc1d1db,-3.1,.30],
  telescope:[0xffce83,0xc0b9aa,-2.2,.42],
  tug:[0xe3ae7a,0xa3adb8,2.75,.25],
  sail:[0xceebff,0xabbbcf,1.2,.31],
  lander:[0xc3c9bd,0xeac38b,2.8,.32],
  ark:[0xeaaf74,0xb8a28f,-2.3,.25],
  habitat:[0xc6d5e8,0x839dbe,-3.2,.28],
  voyager:[0xe0d5c0,0xd7a665,-2.6,.33],
  explorer:[0xe4ae76,0xabccdc,1.6,.36],
  asteroid:[0xe7c79e,0xc2aa97,1.34,.20],
  skiff:[0x99b7d1,0xde9f5a,1.5,.27],
  clipper:[0xa7b3df,0xdaccab,-1.7,.28],
  relic:[0xc49e70,0x7e919b,-.95,.34],
  rover:[0xe7dac8,0xcb9a56,1.55,.25],
  yard:[0xc7d6db,0xd5ad80,-1.8,.37],
  courier:[0xa7d4ec,0xdedcba,2.65,.36],
  capsule:[0xe3dbd0,0xbda58c,1.45,.32],
  // Real spacecraft, by their own metal, foil and glass.
  sputnik: [0xdfe8f2,0xff6f61,2.9,.42],
  apollo:  [0xd5dbe3,0xffbd4d,1.9,.36],
  cassini: [0xffc04d,0xf0e6d2,-1.7,.38],
  webb:    [0xffcb3f,0xb79bff,1.4,.52],
  pioneer: [0xf1ead8,0xffb347,-2.2,.34],
  horizons:[0xffb53d,0x8db4e8,2.1,.36],
  juno:    [0x4d78ff,0xffc46b,-2.7,.40],
  soyuz:   [0x9fc27f,0x4f86e8,1.6,.30],
  // The generated worlds, stars and nebulae bring their own colours. These
  // are only here in case one arrives without any.
  world: [0x7fc4ff,0xffc58a,1.8,.32],
  star:  [0xffb26b,0xfff0cf,3.4,.9],
  cloud: [0xff6fb0,0x7fd2ff,2.2,.6],
  rogue: [0x8f7bff,0xff8a3a,4.4,.92],
  ocean: [0x32e9dd,0x5987ff,1.8,.21],
  rings: [0xffbf59,0xff855f,1.2,.44],
  spiral:[0x6fbaff,0xff67b9,3.6,.55],
  whorl: [0xffab62,0x66daff,-2.8,.63],
  sun:   [0xff6431,0xffde67,4.2,1],
  void:  [0xff881e,0x7794ff,-4.7,.92]
};
function tint(hex){return new T.Color(hex).convertLinearToSRGB();}
const palette=Object.fromEntries(Object.entries(spectra).map(([kind,[a,b,twist,flare]])=>
  [kind,{a:tint(a),b:tint(b),twist,flare}]));

export function resonance(){
  let previous,phase=0,charge=0,twist=1.6,flare=0;
  const a=tint(0x5aceff),b=tint(0xffc360);
  return (now,kind,hover,cast,own=null)=>{
    const dt=previous===undefined?0:Math.max(0,Math.min(.1,now-previous));
    previous=now;
    const goal=own||palette[kind]||palette.sky,mix=1-Math.exp(-dt*(cast?5.8:3.85));
    if(cast||hover>.01){
      a.lerp(goal.a,mix);b.lerp(goal.b,mix);
      twist+=(goal.twist-twist)*mix;
      flare+=(goal.flare-flare)*mix;
    }
    const force=cast?1-cast.fade:0;
    charge+=(force-charge)*(1-Math.exp(-dt*(cast?10:5.7)));
    phase+=dt*twist*(1.56+charge);
    const attack=cast?Math.exp(-cast.age*8)*force:0;
    return {a,b,phase,twist,flare,attack,charge,
      power:Math.max(charge,attack)+.22*attack,hover};
  };
}

const light=/* glsl */`
  varying vec2 uvBeam;
  uniform vec2 source,target,lag;
  uniform bool spatial;
  uniform vec3 a,b;
  uniform float age,fade,height,bodyRadius,phase,twist,flare,grip;
  float sq(float x){return x*x;}
  void main(){
    vec2 delta=target-source;
    float span=max(.0001,length(delta));
    vec2 axis=delta/span,across=vec2(-axis.y,axis.x);
    vec2 p=uvBeam-source,q=uvBeam-target;
    float t=clamp(dot(p,axis)/span,0.,1.);
    float belly=sin(t*3.1415926);
    float edge=length(q);
    float arcRadius=bodyRadius*(1.16+.12*sin(phase));
    float transverse=dot(p,across);
    float offset=transverse-belly*(.36*dot(lag,across)+.014*sin(t*6.-phase));
    float attack=exp(-age*7.);
    if((abs(offset)>.091||t<=0.||t>=1.)&&edge>bodyRadius*2.8+.045)discard;
    float width=max(1.03/height,.00083);
    vec3 c=vec3(0.);
    // A travelling pressure wave lifts the strands in turn. Each loop
    // crosses the bright core once in front and once in shadow.
    float wave=fract(age*1.54-t*.79+.5)-.5;
    float pulse=exp(-sq(wave*7.5));
    float envelope=smoothstep(.018,.29,span)*belly;
    if(!spatial&&t>0.&&t<1.&&abs(offset)<.091){
      float bend=phase*.7-7.*t;
      float filament=offset-.0065*envelope*sin(bend);
      float d=abs(filament)/width;
      // One hot thread with a few finer ones around it. Eight wide glowing
      // strands merged into a neon tube and hid the sky behind them.
      c=(.20+.20*pulse)*a*exp(-d*.13);
      c+=mix(a,vec3(1.),.73)*(.97+.57*pulse)*exp(-d*1.3);
      for(int i=0;i<5;i++){
        float j=float(i),winding=(i<3?1.:-1.);
        float angle=winding*(t*(6.5+.67*abs(twist)) - phase)+j*2.40+.58*sin(j*4.+t*8.-age*4.);
        float radius=(.009+.004*j+.009*pulse+.013*attack)*envelope;
        float d=abs(offset-radius*sin(angle))/width;
        vec3 hue=mix(a,b,.5+.49*cos(j*3.7+t*3.-phase*.45));
        float face=.56+.44*cos(angle);
        float strength=(.26+.65*face+.34*pulse)*(1.-.05*j);
        c+=.74*hue*strength*(exp(-d*1.53)+.06*exp(-d*.26));
      }
      c*=smoothstep(0.,.022,belly)*mix(1.,smoothstep(.65,1.22,edge/bodyRadius),grip);
      c*=.88+.3*flare+.66*attack;
    }
    // Split into two tapered, counter-rotating arcs on reaching the world.
    c+=a*(1.-grip)*exp(-edge*195.);
    if(grip>0.&&edge<bodyRadius*2.8+.045){
      float angle=atan(q.y,q.x+1e-6);
      for(int i=0;i<2;i++){
        float side=i==0?1.:-1.;
        float theta=angle*side-phase*1.25;
        float arc=.5+.5*cos(theta);
        float orbit=arcRadius*(1.07+.19*sin(theta*2.+side*.67));
        float r=abs(edge-orbit)/width;
        c+=grip*mix(a,b,float(i))*(.78*exp(-r*1.24)+.09*exp(-r*.16))*arc*arc;
      }
      float shell=bodyRadius*(.72+2.*(1.-exp(-age*4.7)));
      c+=grip*b*attack*exp(-abs(edge-shell)/(1.5*width));
      c+=grip*a*.19*exp(-sq((edge-bodyRadius)/(.42*bodyRadius)));
    }
    gl_FragColor=vec4(c*(1.-fade),1.);
  }`;

// Ethan wants the Liquid pointer trail coming out of the actual tip in 3D.
// One strip per strand in one draw. Each pair of vertices shares a centre,
// winds in the plane normal to the cast and faces the eye across its width.
// The endpoint and every bend live in the same world as the captured object.
// — GPT-6.3 Astra
function trailStrands(scene){
  const elements={electricity:0,fire:1,nature:2,water:3};
  const steps=64,lanes=8,samples=13;
  const vertices=[],faces=[],spine=Array.from({length:samples},()=>new T.Vector3());
  for(let lane=0;lane<lanes;lane++){
    for(let j=0;j<=steps;j++){
      const first=vertices.length/3;
      for(const side of [-1,1])vertices.push(j/steps,lane,side);
      if(j)faces.push(first-2,first-1,first,first,first-1,first+1);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(faces);
  const uniforms={spine:{value:spine},across:{value:new T.Vector3()},around:{value:new T.Vector3()},
    motion:{value:0},age:{value:0},phase:{value:0},fade:{value:0},selection:{value:0},width:{value:0},
    element:{value:0},tint:{value:new T.Color()}};
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      uniform vec3 spine[${samples}],across,around,tint;
      uniform float motion,age,phase,fade,width,selection,element;
      varying float edge,power;
      varying vec3 shade;
      float hash(float v){return fract(sin(v*3.721)*4375.1);}
      void main(){
        float t=position.x,lane=position.y;
        float index=t*${samples-1}.;
        int i=min(${samples-2},int(index));
        vec3 p=mix(spine[i],spine[i+1],index-float(i));
        vec3 tangent=spine[i+1]-spine[i];
        float bell=max(0.,sin(3.14159265*t));
        float front=fract(age*(1.46+motion)-.84*t+.5)-.5;
        float pulse=exp(-front*front*65.);
        float angle=lane*2.4+(lane<3.?1.:-1.)*(t*8.-phase);
        float radius=(1.5+lane*.72+pulse*1.8)*(1.+motion*1.4);
        float size=1.85+motion*1.4;
        float level=(.36+.23*cos(angle)+pulse*.2)*smoothstep(lane-3.,lane,2.1+motion*4.);
        vec3 a=vec3(.16,.54,1.),b=vec3(.67,.38,1.);
        if(element<.5){
          // A branch holds its shape and occasionally finds another route.
          float strike=hash(floor(age*7.+lane*.67)+lane*17.);
          radius+=(hash(t*70.+strike)-.5)*(1.6+4.*motion);
          angle+=.46*strike;
        }else if(element<1.5){
          a=vec3(1.,.12,.025);b=vec3(1.,.78,.17);
          float lick=fract(t*2.-age*(1.35+.22*lane)+.37*lane);
          radius*=.7+1.2*lick;
          size*=.28+1.75*(1.-lick);
          angle+=sin(lick*3.14+lane);
        }else if(element<2.5){
          a=vec3(.09,.78,.31);b=vec3(.78,1.,.34);
          // A vine divides into tapered leaves instead of a recoloured spark.
          float leaf=fract(t*3.5-.24*age+.38*lane);
          float open=pow(max(0.,sin(3.14159*leaf)),3.);
          radius*=.85+open;
          size*=.44+1.58*open;
          angle+=.53*open;
        }else{
          a=vec3(.05,.44,1.);b=vec3(.35,1.,.93);
          radius*=.84+.36*sin(t*24.-age*8.+lane);
          angle+=pulse*1.4;
          size*=.84+.86*pulse;
        }
        shade=mix(a,b,.5+.47*sin(lane*4.7+t*3.-phase*.5));
        if(lane<.5){
          radius=0.;size=3.5+1.3*motion;level=.9+.28*pulse;
          shade=mix(b,vec3(1.),.58);
        }else if(lane>6.5){
          // Selecting text adds a strand without taking over the base element.
          shade=vec3(.55,.10,1.);level=selection*(.62+.38*pulse);
          size=2.5+motion;
        }
        p+=bell*width*radius*(across*cos(angle)+around*sin(angle));
        vec3 side=cross(tangent,cameraPosition-p);
        side=dot(side,side)>.0000001?normalize(side):across;
        edge=position.z;
        p+=side*edge*size*width*smoothstep(0.,.12,bell);
        shade=mix(shade,tint,.32*t*t);
        power=level*(1.-fade);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float edge,power;
      varying vec3 shade;
      void main(){
        float d=abs(edge);
        float glow=exp(-d*d*34.)+.17*(1.-d)*(1.-d);
        gl_FragColor=vec4(shade*glow*power,1.);
      }`
  }));
  mesh.frustumCulled=false;mesh.renderOrder=8;scene.add(mesh);
  const history=Array.from({length:samples},()=>new T.Vector2());
  const cursor=new T.Vector2(),axis=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  const across=uniforms.across.value,around=uniforms.around.value;
  let owner=null,last=0,pace=0;
  // A short chain of positions follows the actual pointer. The hand can
  // turn twice in one beam. Net travel keeps a local wiggle thin. Neither
  // object drift nor the opening camera move adds energy. — GPT-6.3 Astra
  return function update(cast,tip,target,camera,height,energy){
    mesh.visible=!!cast?.trail;
    if(!mesh.visible){owner=null;return;}
    const dt=Math.max(0,cast.age-last);
    last=cast.age;
    cursor.set(cast.clientX??0,-(cast.clientY??0));
    if(owner!==cast||dt>.2){
      owner=cast;pace=0;
      for(const mark of history)mark.copy(cursor);
    }
    const follow=1-Math.exp(-dt*65);
    pace=pace*Math.exp(-dt/.052)+cursor.distanceTo(history[0]);
    history[0].copy(cursor);
    for(let i=1;i<samples;i++)history[i].lerp(history[i-1],follow);
    const travel=history.at(-1).distanceTo(cursor);
    const motion=(1-Math.exp(-pace/65))*(1-Math.exp(-travel/100));
    const span=tip.distanceTo(target);
    if(span<.0001){mesh.visible=false;return;}
    axis.subVectors(target,tip).normalize();
    right.setFromMatrixColumn(camera.matrixWorld,0);
    up.setFromMatrixColumn(camera.matrixWorld,1);
    across.crossVectors(axis,up);
    if(across.lengthSq()<.001)across.crossVectors(axis,right);
    across.normalize();around.crossVectors(axis,across);
    const screen=2*tip.distanceTo(camera.position)/camera.projectionMatrix.elements[5];
    const scale=Math.min(span*.22,screen*.14);
    for(let i=0;i<samples;i++){
      const t=i/(samples-1),q=history[samples-1-i];
      const dx=q.x-cursor.x,dy=q.y-cursor.y;
      const bend=scale*(4*t*(1-t))/(155+Math.hypot(dx,dy));
      spine[i].lerpVectors(tip,target,t).addScaledVector(right,dx*bend).addScaledVector(up,dy*bend);
    }
    uniforms.age.value=cast.age;uniforms.fade.value=cast.fade;
    uniforms.phase.value=energy.phase;uniforms.motion.value=motion;
    uniforms.width.value=Math.min(span*.033,screen*Math.max(.00155,1.18/height));
    uniforms.tint.value.copy(energy.a);
    uniforms.element.value=elements[cast.trail.element]??0;
    uniforms.selection.value=cast.trail.selection?1:0;
  };
}

export function createBeam(scene,renderer,camera){
  const strands=trailStrands(scene);
  const projected=new T.Vector3(),trail=new T.Vector2(),aim=new T.Vector2();
  const uniforms={spatial:{value:false},source:{value:new T.Vector2()},target:{value:aim},lag:{value:new T.Vector2()},
    grip:{value:0},bodyRadius:{value:.05},aspect:{value:1},height:{value:1},age:{value:0},fade:{value:0},
    a:{value:new T.Color()},b:{value:new T.Color()},phase:{value:0},twist:{value:0},flare:{value:0}};
  const ribbon=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`uniform float aspect,bodyRadius;uniform vec2 target;uniform bool spatial;
      varying vec2 uvBeam;
      void main(){
        // The 3D ribbons need only the old contact glow, over the object.
        // Avoid shading the whole sky twice.
        vec2 extent=vec2(aspect,1.);
        uvBeam=spatial?target+position.xy*(bodyRadius*2.8+.045):uv*extent;
        gl_Position=vec4(spatial?2.*uvBeam/extent-1.:position.xy,0.,1.);
      }`,
    fragmentShader:light}));
  ribbon.frustumCulled=false;ribbon.renderOrder=9;scene.add(ribbon);
  renderer.compile(scene,camera);
  ribbon.visible=false;strands(null);
  let lastAge=0,previous;
  return function update(cast,tip,body,radius,camera,height,energy,grip=1){
    strands(cast,tip,body,camera,height,energy);
    uniforms.spatial.value=!!cast?.trail;
    uniforms.grip.value=grip;
    ribbon.visible=!!cast;
    if(!cast){previous=null;return;}
    const aspect=camera.aspect;
    projected.copy(tip).project(camera);
    uniforms.source.value.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    uniforms.aspect.value=aspect;uniforms.height.value=height;
    uniforms.age.value=cast.age;uniforms.fade.value=cast.fade;
    for(const key of ['a','b','phase','twist','flare'])uniforms[key].value=energy[key];
    projected.copy(body).applyMatrix4(camera.matrixWorldInverse);
    uniforms.bodyRadius.value=radius*camera.projectionMatrix.elements[5]/(-2*projected.z);
    projected.applyMatrix4(camera.projectionMatrix);
    aim.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    if(previous!==cast)trail.copy(aim);
    previous=cast;
    trail.lerp(aim,1-Math.exp(-Math.max(0,cast.age-lastAge)*7));
    lastAge=cast.age;
    uniforms.lag.value.copy(trail).sub(aim).clampLength(0,.29);
  };
}
