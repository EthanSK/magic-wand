// The Receiver update screen and the observatory share this gallery. Only
// the observatory can play with the drops or travel beyond the white room.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {BEYOND,beyond} from './outer-levels.mjs';

// Ethan: "some weird white universe with black blobs of glue ... lava lamp ...
// cool white silver slivers ... futuristic update room ... outside the universe".
// Springs move the glue on the CPU. One shader welds it into a single liquid
// surface inside a white gallery, and real shards drift through the same space.
// Keep the middle clear, because the update message sits there. — Claude Opus 5.6
const SIDE = 7, COUNT = SIDE * 2, EYE = 6, TAN = Math.tan(19 * Math.PI / 180), TALL = 2.3;

// Height, reach from the wall, depth, radius, phase. The first two are the big
// masses stuck to the wall. The rest pull away from them and sink back in.
const GLUE = [
  [-1.25, -.10, -.50, 1.05, .4], [1.20, -.15, -1.0, .95, 2.1],
  [.10, .50, .25, .50, 1.2], [-.70, .72, .40, .60, 3.7], [1.35, .78, -.15, .47, 5.1],
  [.65, .30, .75, .34, .2], [-1.60, .45, -.90, .54, 2.9]
];

const ROOM_VERTEX = `precision highp float;
in vec3 position;
out vec2 vNdc;
void main(){vNdc=position.xy;gl_Position=vec4(position.xy,0.,1.);}`;

const ROOM_FRAGMENT = `precision highp float;
precision highp int;
in vec2 vNdc;
out vec4 outColor;
uniform mat4 uCam,uVP;
#ifdef OUTSIDE
const int bank=0;
const int count=17;
#else
#define bank side
const int count=7;
#endif
uniform vec4 uBlob[17];
uniform vec3 uPull[17];
uniform vec3 uRoom; // half width, half height, weld distance
uniform vec3 uLens; // tangent x, tangent y, size of one pixel at distance 1
uniform vec2 uClear;
uniform float uTime;
int side=0;
#ifdef DROP_PLAY
uniform float uCharge[17],uResonance;
uniform bool uConducting;
#endif
#ifdef BEYOND
${BEYOND}
#endif

// Seven stretched spheres and a slow ripple, welded with a smooth union.
float goo(vec3 p){
  float d=1e3,k=uRoom.z;
  for(int i=0;i<count;i++){
    vec3 q=p-uBlob[bank+i].xyz,a=uPull[bank+i];
    q-=a*dot(q,a);
    float e=length(q)-uBlob[bank+i].w,h=max(k-abs(d-e),0.)/k;
    d=min(d,e)-h*h*k*.25;
  }
  return d+k*.045*sin(p.y*4.6+uTime*1.1)*sin(p.x*3.7-uTime*.8+p.z*3.1);
}
float panel(vec2 q,vec2 b,float s){
  vec2 d=abs(q)-b;
  return 1.-smoothstep(-s,s,max(d.x,d.y));
}
// What the gloss sees: two long ceiling lights and a tall window on each side.
float studio(vec3 r){
  float light=mix(.05,.5,smoothstep(-.5,.9,r.y))+.35*smoothstep(.2,1.,-r.z)+.25*smoothstep(0.,1.,-r.y);
  if(r.y>.02){
    vec2 q=r.xz/r.y;
    light+=15.*panel(vec2(abs(q.x)-.95,q.y+.1),vec2(.28,1.3),.05);
  }
  if(abs(r.x)>.02){
    vec2 q=r.yz/abs(r.x);
    light+=6.*panel(q-vec2(.1,.45),vec2(.85,.13),.04);
  }
  return light+22.*pow(max(dot(r,normalize(vec3(-.25,.8,.55))),0.),260.);
}
void main(){
  vec3 ro=uCam[3].xyz,rd=normalize(mat3(uCam)*vec3(vNdc*uLens.xy,-1.));
  #ifdef BEYOND
  vec3 colour=vec3(0.);
  if(uLevels.x>0.)colour=horizon(vNdc*vec2(uLens.x/uLens.y,1.));
  // The projection has taken over. No more liquid to march through.
  if(uLevels.y>=1.){
    outColor=vec4(colour,1.);gl_FragDepth=1.;return;
  }
  #endif
  // The middle is always empty, so a ray only ever meets one side's glue.
  side=ro.x+rd.x*(ro.z+.3)/max(-rd.z,.1)<0.?0:7;

  // The gallery: a long white hall that dissolves into light.
  vec2 dir=vec2(rd.x<0.?-1.:1.,rd.y<0.?-1.:1.);
  vec2 walls=(uRoom.xy*dir-ro.xy)/(dir*max(abs(rd.xy),vec2(1e-4)));
  bool level=walls.y<walls.x;
  float wallT=min(min(walls.x,walls.y),60.);
  vec3 p=ro+rd*wallT,face=level?vec3(0.,-dir.y,0.):vec3(-dir.x,0.,0.);
  float seam=level?uRoom.x-abs(p.x):uRoom.y-abs(p.y);
  float tone=level?(dir.y<0.?.70:.93):.80;
  tone=mix(.76,tone,smoothstep(0.,.8,seam))*(.9+.1*smoothstep(0.,1.2,seam));
  float blur=fwidth(p.z),thin=min(1.,.04/(blur+.02));
  float joint=abs(fract(p.z/2.2)-.5)*2.2,bevel=abs(fract((p.z+.05)/2.2)-.5)*2.2;
  tone*=.97+.03*cos(p.z*2.856);
  tone*=1.-.28*thin*(1.-smoothstep(.01,.02+blur*1.2,joint));
  tone+=.10*thin*(1.-smoothstep(.01,.02+blur*1.2,bevel));

  // One pass over the glue gives its soft shadow, its reflection in the
  // polished room, and the only stretch of this ray worth marching.
  vec3 bounce=reflect(rd,face);
  float shade=0.,mirror=0.,t0=1e3,t1=-1.;
  for(int i=0;i<count;i++){
    vec4 b=uBlob[bank+i];
    vec3 a=uPull[bank+i],q=b.xyz-p;
    float l=dot(q,q),m=dot(q,bounce);
    shade+=(max(dot(q,face),0.)+.35*b.w)*b.w*b.w/(l*sqrt(l)+.02);
    if(m>0.)mirror=max(mirror,1.-smoothstep(-.1,.12+.12*m,sqrt(max(l-m*m,0.))-b.w));
    q=b.xyz-ro;m=dot(q,rd);
    float reach=b.w/(1.-dot(a,a))+uRoom.z*.7,miss=dot(q,q)-m*m;
    if(miss<reach*reach){
      float c=sqrt(reach*reach-miss);
      t0=min(t0,m-c);t1=max(t1,m+c);
    }
  }
  float calm=smoothstep(.02,.4,abs(p.x)/uRoom.x);
  tone*=(1.-.75*calm*min(shade,1.))*(1.-(level?.42:.2)*mirror*calm);
  vec3 air=vec3(.985,.993,1.);
  vec3 col=mix(tone*vec3(.955,.98,1.),air,1.-exp(-max(wallT-5.,0.)*.13));
  col=mix(air,col,smoothstep(.55,1.5,length(vNdc/uClear)));
  col=pow(col,vec3(.4545));
  #ifdef BEYOND
  col=mix(col,colour,smoothstep(.04,1.,uLevels.x));
  #endif

  float depth=1.;
  if(t1>0.){
    float t=max(t0,.05),stop=min(t1,wallT),best=9.,tb=t;
    for(int i=0;i<52;i++){
      if(t>stop)break;
      float d=goo(ro+rd*t),cone=uLens.z*t;
      if(d/cone<best){best=d/cone;tb=t;}
      if(best<.15)break;
      t+=max(d*.9,cone);
    }
    // A near miss covers part of the pixel, so low-resolution edges stay smooth.
    float cover=1.-smoothstep(.15,1.15,best);
    if(cover>0.){
      vec3 h=ro+rd*tb;
      vec2 e=vec2(.004,-.004);
      vec3 n=normalize(e.xyy*goo(h+e.xyy)+e.yyx*goo(h+e.yyx)+e.yxy*goo(h+e.yxy)+e.xxx*goo(h+e.xxx));
      vec3 r=reflect(rd,n);
      float nv=clamp(-dot(rd,n),0.,1.);
      float sky=clamp(goo(h+r*.42)/.34,0.,1.),crease=clamp(goo(h+n*.2)/.17,0.,1.);
      float gloss=studio(r)*(.042+.72*pow(1.-nv,5.))*mix(.12,1.,sky)*mix(.35,1.,crease);
      vec3 film=.5+.5*cos(6.2832*(nv*1.15+h.y*.12+vec3(0.,.33,.67)));
      vec3 glue=vec3(.0025,.003,.004)+gloss*mix(vec3(1.),.7+.6*film,.22);
      glue=1.-exp(-1.25*glue);
      glue=mix(glue,air,.4*(1.-exp(-max(tb-6.,0.)*.13)));
      glue=pow(glue,vec3(.4545));
      #ifdef BEYOND
      glue=interior(h,n,rd,nv,glue);
      cover*=1.-smoothstep(.02,1.,uLevels.y);
      #endif
      #ifdef DROP_PLAY
      // Light conducts through the weld itself. Weight by distance to each
      // stretched surface so an unlit neighbour still has a black interior.
      if(uConducting){
        float current=0.;
        for(int i=0;i<count;i++){
          vec3 local=h-uBlob[i].xyz;
          local-=uPull[i]*dot(local,uPull[i]);
          float gap=length(local)-uBlob[i].w;
          current=max(current,uCharge[i]*(1.-smoothstep(.02,.22,gap)));
        }
        float front=abs(nv-fract(current*1.9));
        vec3 opal=.56+.44*cos(6.2832*(nv+.34*current+.2*uTime+vec3(.14,.28,.52)));
        glue+=opal*current*(.13+.76*(1.-nv)+.59*exp(-28.*front));
        glue+=vec3(.87,.46,.12)*uResonance*pow(1.-nv,1.5);
      }
      #endif
      col=mix(col,glue,cover);
      if(cover>.5){
        vec4 clip=uVP*vec4(h,1.);
        depth=clamp(.5+.5*clip.z/clip.w,0.,1.);
      }
    }
  }
  // A trace of grain stops the pale gradients from banding.
  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  outColor=vec4(col,1.);
  gl_FragDepth=depth;
}`;

const SHARD_VERTEX = `precision highp float;
in vec3 position,normal,iPos,iForm,iTilt;
uniform mat4 uVP;
uniform vec3 uRoom;
uniform float uTime;
out vec3 vPos,vNormal,vClip;
out float vFade;
vec3 turn(vec3 v,vec3 a,float t){
  float c=cos(t),s=sin(t);
  return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c);
}
void main(){
  vec3 up=vec3(0.,1.,0.),axis=vec3(iTilt.x,0.,iTilt.y);
  vec3 size=vec3(iForm.y,iForm.x,iForm.y*.38)*uRoom.z*2.2;
  float spin=iForm.z+uTime*(.25+.2*fract(iForm.z*3.7)),lean=iTilt.z+.08*sin(uTime*.5+iForm.z);
  vNormal=turn(turn(normalize(normal/size),up,spin),axis,lean);
  float z=mod(iPos.z+uTime*.22,11.)-9.;
  vPos=vec3(iPos.x*uRoom.x,iPos.y*uRoom.y+.1*sin(uTime*.45+iForm.z),z)+turn(turn(position*size,up,spin),axis,lean);
  vFade=smoothstep(-9.,-6.,z)*(1.-smoothstep(.8,2.,z));
  gl_Position=uVP*vec4(vPos,1.);
  vClip=gl_Position.xyw;
}`;

const SHARD_FRAGMENT = `precision highp float;
in vec3 vPos,vNormal,vClip;
in float vFade;
out vec4 outColor;
uniform vec3 uEye;
uniform vec2 uClear;
void main(){
  vec3 v=vPos-uEye;
  float away=length(v);
  v/=away;
  vec3 n=normalize(vNormal),r=reflect(v,n);
  float band=smoothstep(-.55,.75,r.y+.4*sin(r.x*5.+r.z*2.));
  vec3 film=.5+.5*cos(6.2832*(abs(dot(v,n))*.9+vPos.y*.2+vec3(0.,.33,.67)));
  vec3 col=mix(vec3(.20,.23,.28),vec3(1.),band)*mix(vec3(1.),.72+.5*film,.5);
  col+=.9*pow(max(dot(r,normalize(vec3(-.4,.75,.5))),0.),40.);
  col=mix(col,vec3(.985,.993,1.),1.-exp(-max(away-5.,0.)*.12));
  float clearing=smoothstep(.95,1.4,length(vClip.xy/vClip.z/uClear));
  outColor=vec4(pow(min(col,1.),vec3(.4545)),vFade*clearing);
}`;

function shardGeometry(count) {
  let seed = 90210;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const place = new Float32Array(count * 3), form = new Float32Array(count * 3), tilt = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1, cross = .35 * (rand() - .5), size = Math.hypot(cross, 1);
    place.set([side * (.5 + .42 * rand()), 1.8 * rand() - .9, 11 * (i + rand()) / count], i * 3);
    form.set([.18 + .55 * rand() ** 2, .010 + .018 * rand(), 6.2832 * rand()], i * 3);
    tilt.set([cross / size, 1 / size, -side * (.18 + .35 * rand())], i * 3);
  }
  const crystal = new T.OctahedronGeometry(1, 0), geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', crystal.attributes.position.clone());
  geometry.setAttribute('normal', crystal.attributes.normal.clone());
  crystal.dispose();
  geometry.setAttribute('iPos', new T.InstancedBufferAttribute(place, 3));
  geometry.setAttribute('iForm', new T.InstancedBufferAttribute(form, 3));
  geometry.setAttribute('iTilt', new T.InstancedBufferAttribute(tilt, 3));
  geometry.instanceCount = count;
  return geometry;
}

// The real update and the journey beyond the sky share one gallery,
// including its reflections and moving glue. Only the update owns a DOM
// layer, a separate renderer and a notification. The tour uses its own clock.
function gallery(scene,camera,interactive,zonePlay=false){
  const uniforms = {
    uTime: { value: 0 }, uCam: { value: camera.matrixWorld }, uVP: { value: new T.Matrix4() },
    uEye: { value: camera.position }, uRoom: { value: new T.Vector3(1, TALL, .4) },
    uLens: { value: new T.Vector3() }, uClear: { value: new T.Vector2(.5, .6) },
    uBlob: { value: new Float32Array((COUNT+3) * 4) }, uPull: { value: new Float32Array((COUNT+3) * 3) }
  };
  const screen = new T.BufferGeometry();
  screen.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const roomMaterial = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms, vertexShader: ROOM_VERTEX,
    defines:interactive?{OUTSIDE:1}:{},
    fragmentShader: ROOM_FRAGMENT, depthFunc: T.AlwaysDepth });
  const charge=interactive && zonePlay ? new Float32Array(COUNT+3) : null;
  if(charge){
    roomMaterial.defines.DROP_PLAY=1;
    uniforms.uCharge={value:charge};
    uniforms.uResonance={value:0};
    uniforms.uConducting={value:false};
  }
  const shardMaterial = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms, vertexShader: SHARD_VERTEX,
    fragmentShader: SHARD_FRAGMENT, transparent: true, depthWrite: false });
  const shards = shardGeometry(64);
  const crystals=new T.Mesh(shards, shardMaterial);
  for (const mesh of [new T.Mesh(screen, roomMaterial), crystals]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const blobs = [-1, 1].flatMap(side => GLUE.map(([y, reach, z, r, phase], i) => ({
    side, heavy: i < 2, reach, y: side < 0 ? y : .06 - .92 * y, z: side < 0 ? z : .8 * z - .15,
    r: side < 0 ? r : r * (i % 2 ? 1.08 : .92), phase: phase + (side + 1) * 1.35, speed: .72 + .09 * (i * 3 % 5),
    size: r, p: [0, 0, 0], v: [0, 0, 0], f: [0, 0, 0], a: [0, 0, 0], w: [0, 0, 0]
  })));
  const room = { w: 0, s: 1, reach: 1, clearX: 1, clearY: 1 }, goal = [0, 0, 0];
  if(interactive)for(let i=0;i<3;i++)blobs.push({
    core:i,side:0,heavy:false,r:[.55,.29,.18][i],phase:i*2.6,speed:.8+i*.16,
    p:[0,0,0],v:[0,0,0],f:[0,0,0],a:[0,0,0],w:[0,0,0]
  });
  let placed=false, clock=0, grab=null, conducting=false, resonance=0;
  const hand = new T.Vector3();
  // Slow lava-lamp drift. The springs chase it, so the glue lags and overshoots.
  function aim(b) {
    const k = clock * b.speed + b.phase, give = b.heavy ? .16 : 1;
    if(b.core!=null){
      const radius=[.18,.92,1.35][b.core];
      goal[0]=radius*Math.sin(k)*Math.min(1.6,room.w*.48);
      goal[1]=(.21+radius*.55)*Math.cos(1.3*k+.5);
      goal[2]=.4+.47*Math.sin(k*1.5);
      return;
    }
    goal[0] = b.side * (room.w - (b.reach + .36 * give * Math.sin(k * .83 + b.phase)) * room.reach);
    goal[1] = b.y + .6 * give * Math.sin(k);
    goal[2] = b.z * room.s + .3 * give * Math.cos(k * .61 + 1);
  }
  function step(h) {
    clock += h;
    if(conducting){
      resonance=Math.max(0,resonance-h*.65);
      for(let i=0;i<charge.length;i++)charge[i]=Math.max(0,charge[i]-h*.18);
      if(grab)charge[blobs.indexOf(grab)]=1;
    }
    for (const b of blobs) {
      aim(b);
      const stiff = b.heavy ? 14 : 9, drag = b.heavy ? 4.5 : 1.7;
      for (let n = 0; n < 3; n++) b.f[n] = stiff * (goal[n] - b.p[n]) - drag * b.v[n];
      if(interactive){
        if(grab===b){
          for(let n=0;n<3;n++)b.f[n]+=120*(hand.getComponent(n)-b.p[n])-13*b.v[n];
        }
        continue;
      }
      // Keep the glue out of the message.
      const ex = b.p[0] / (room.clearX + b.size), ey = b.p[1] / (room.clearY + b.size), l = Math.hypot(ex, ey) || 1e-3;
      if (l < 1) { const push = 40 * (1 - l) / l; b.f[0] += push * ex; b.f[1] += push * ey; }
    }
    // Close blobs cling, overlapping ones squash apart, and big ones barely move.
    const range = .5 * room.s;
    for (let i = 0; i < blobs.length; i++) for (let j = i + 1; j < (interactive ? blobs.length : i < SIDE ? SIDE : COUNT); j++) {
      const A = blobs[i], B = blobs[j];
      const d = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1], A.p[2] - B.p[2]) || 1e-3;
      const gap = .74 * (A.size + B.size) - d;
      if (gap < -range) continue;
      if(conducting && gap>-.16*range){
        // A bright drop lights the next one only on contact. Each hop
        // loses energy, so a clump cannot endlessly recharge itself.
        const from=charge[i]>charge[j]?i:j,to=from===i?j:i;
        if(charge[from]>.36 && charge[to]<.08)charge[to]=charge[from]-.13;
      }
      const force = (gap > 0 ? 30 * gap : 8 * gap * (1 + gap / range)) / d;
      const share = B.size ** 3 / (A.size ** 3 + B.size ** 3);
      for (let n = 0; n < 3; n++) {
        const along = force * (A.p[n] - B.p[n]);
        A.f[n] += along * share; B.f[n] -= along * (1 - share);
      }
    }
    if(conducting && resonance===0){
      let bright=0;
      for(const value of charge)if(value>.31)bright++;
      if(bright>=4){
        // Four connected lights set the whole gallery ringing, flinging
        // free drops back out to start another chain. Keep the one in hand.
        resonance=1;
        for(const [i,b] of blobs.entries()){
          charge[i]*=.21;
          if(b.heavy||b===grab)continue;
          b.v[0]+=1.8*Math.sin(i*2.4);b.v[1]+=1.8*Math.cos(i*2.4);
        }
      }
    }
    // Each blob stretches along its travel through its own soft spring: the jello.
    for (const b of blobs) {
      for (let n = 0; n < 3; n++) {
        b.v[n] += b.f[n] * h; b.p[n] += b.v[n] * h;
        b.w[n] += (70 * (.42 * b.v[n] - b.a[n]) - 5.5 * b.w[n]) * h; b.a[n] += b.w[n] * h;
      }
      const stretch = Math.hypot(...b.a);
      if (stretch > .6) for (let n = 0; n < 3; n++) b.a[n] *= .6 / stretch;
    }
  }
  function advance(seconds) {
    const steps = Math.max(1, Math.ceil(seconds * 90));
    for (let i = 0; i < steps; i++) step(seconds / steps);
  }

  function fit(aspect,rows,still=false) {
    const half = TAN * EYE * aspect, before = room.w;
    const narrow = Math.min(1, Math.max(0, (1.45 - aspect) / .85));
    room.w = half + .3;
    room.s = Math.min(1.3, Math.max(.5, .34 + .19 * half));
    room.reach = Math.min(2.4, Math.max(.42, half * .46));
    uniforms.uClear.value.set(.48 + .72 * narrow, .62 - .26 * narrow);
    if(interactive)uniforms.uClear.value.set(.17,.26);
    room.clearX = uniforms.uClear.value.x * half;
    room.clearY = uniforms.uClear.value.y * TAN * EYE;
    uniforms.uRoom.value.set(room.w, TALL, .42 * room.s);
    for (const b of blobs) { b.size = b.r * (b.core!=null?1:room.s); b.p[0] += b.side * (room.w - before); }
    if (!placed) {
      for (const b of blobs) { aim(b); b.p = [...goal]; }
      placed = true;
      advance(4); // Open on glue that is already moving.
    } else if (still) advance(2);
    camera.aspect = aspect; camera.updateProjectionMatrix();
    uniforms.uLens.value.set(TAN * aspect, TAN, 2 * TAN / rows);
  }
  function paint() {
    blobs.forEach((b, i) => {
      const keep = 1 - (b.a[0] ** 2 + b.a[1] ** 2 + b.a[2] ** 2);
      uniforms.uBlob.value.set(b.p, i * 4);
      uniforms.uBlob.value[i * 4 + 3] = b.size * Math.cbrt(keep); // Same volume when stretched.
      uniforms.uPull.value.set(b.a, i * 3);
    });
    uniforms.uTime.value = clock;
    camera.position.set(.16 * Math.sin(clock * .23), .07 * Math.sin(clock * .31), EYE);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    uniforms.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
  function drag(frame,white) {
    const half=TAN*EYE;
    hand.set(frame.x*half*frame.aspect,frame.y*half,0);
    if(charge){
      if(conducting&&!white){charge.fill(0);resonance=0;}
      conducting=white&&(conducting||frame.pressed);
    }
    if(frame.pressed) {
      // Catch the nearest free drop even in empty space. The wall masses
      // stay put. Release leaves its velocity in the spring simulation.
      let best=Infinity;
      const startX=conducting&&frame.cast?.startX!=null?(2*frame.cast.startX-1)*half*frame.aspect:hand.x;
      const startY=conducting&&frame.cast?.startY!=null?(2*frame.cast.startY-1)*half:hand.y;
      for(const b of blobs){
        if(b.heavy)continue;
        const d=Math.hypot(startX-b.p[0],startY-b.p[1]);
        if(d<best){best=d;grab=b;}
      }
      if(conducting)charge[blobs.indexOf(grab)]=1;
    }
    if(!frame.down)grab=null;
    advance(frame.dt);
    if(charge){
      if(conducting&&!resonance&&!grab&&!charge.some(Boolean))conducting=false;
      uniforms.uConducting.value=conducting;
      uniforms.uResonance.value=resonance;
    }
    paint();
  }
  function dispose(){
    for(const item of [screen, shards, roomMaterial, shardMaterial]) item.dispose();
  }
  return {fit,advance,paint,drag,dispose,roomMaterial,crystals};
}

// Direct visits and arriving through a black hole enter the same scene.
// The first sphere is the compressed sky. The smaller ones orbit it, then
// fly apart and flow back as the Wand tugs on the liquid. — GPT-6.3 Astra
export function create({scene,zonePlay=true,...options}){
  const camera=new T.PerspectiveCamera(38,1,.1,60);
  const fluid=gallery(scene,camera,true,zonePlay);
  const path=beyond(scene,fluid.roomMaterial,fluid.crystals,{zonePlay,...options});
  let aspect=0,rows=0;
  return {
    get stage(){return path.stage;},
    setOuterLevels:path.setOuterLevels,preview:path.preview,dispose:path.dispose,
    update(frame){
      if(aspect!==frame.aspect||rows!==frame.rows){
        aspect=frame.aspect;rows=frame.rows;
        fluid.fit(aspect,rows||900);
      }
      fluid.drag(frame,path.stage==='white');
      path.paint(frame);
      return frame.aim;
    }
  };
}

export function createUpdateRoom(host) {
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, alpha: false, stencil: false }); }
  catch { return () => {}; } // The host is already white, so the message still reads.
  renderer.setClearColor(0xffffff, 1);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';

  const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, .1, 60);
  const {fit,advance,paint,dispose}=gallery(scene,camera,false);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, budget = 620000, gone = false;
  let raf = 0, last = 0, slow = 0, frames = 0;

  function layout() {
    width = host.clientWidth; height = host.clientHeight;
    if (!width || !height) { width = 0; return false; }
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(budget / (width * height)));
    const rows = Math.max(1, Math.round(height * scale));
    renderer.setSize(Math.max(1, Math.round(width * scale)), rows, false);
    fit(width/height,rows,still.matches);
    return true;
  }
  function draw() {
    if (gone || !width) return;
    paint();
    renderer.render(scene, camera);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    if (last && gap < 19.5) return; // 30 fps on a 60 Hz screen, 40 on 120 Hz.
    if (last) {
      advance(Math.min(gap / 1000, .05));
      if (gap < 250) { slow += gap; frames++; }
      // Give up sharpness before smoothness on a busy Mac.
      if (frames === 24) {
        if (slow / 24 > 40 && budget > 200000) { budget *= .68; layout(); }
        slow = frames = 0;
      }
    }
    last = now;
    draw();
  }
  function refresh() {
    cancelAnimationFrame(raf);
    raf = last = slow = frames = 0;
    if (!gone && width && !document.hidden && !still.matches) raf = requestAnimationFrame(frame);
  }

  const observer = new ResizeObserver(() => {
    if (gone || (host.clientWidth === width && host.clientHeight === height)) return;
    const visible = width > 0;
    if (layout()) draw();
    if (visible !== width > 0) refresh();
  });
  host.prepend(canvas);
  layout();
  draw();
  observer.observe(host);
  canvas.addEventListener('webglcontextrestored', draw);
  document.addEventListener('visibilitychange', refresh);
  still.addEventListener('change', refresh);
  refresh();

  return () => {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener('webglcontextrestored', draw);
    document.removeEventListener('visibilitychange', refresh);
    still.removeEventListener('change', refresh);
    dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
