import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// One Drop. Ethan asked for places that feel worth exploring and that answer the hand.
// This one is the opposite of the opening zone: the water is so thick that nothing coasts.
// Every passive thing is moved by one smooth flow that depends only on the path of the hand,
// so tracing a stroke backwards really does put the ink back. — Claude Opus 5.6

const TAU = Math.PI * 2;
const CAMERA_Z = 8;
// The layout is authored for this drop size, then fitted once to the real window. — Claude Opus 5.6
const HOME_A = 4.7;
const HOME_B = 1.8;

const STIR_REACH = 2.1;
const STIR_REACH_INVERSE = 1 / (STIR_REACH * STIR_REACH);
const STIR_STEP = 0.06;
const MAX_STIR_STEPS = 36;
const HOVER_GRIP = 0.6;
const STILL_LAYER = 0.6;

const PINCH_SOFTNESS = 0.9;
const PARTED_GAP = 0.27;
const TOUCHING_GAP = 0.12;
const SLICE_SPEED = 3.6;

const MAX_STRANDS = 4;
const INK_POINTS = 600;
const INK_Z = -0.12;
const INK_HALF_WIDTH = 0.075;
const INK_FINEST = 0.006;

const CELL_COUNT = 58;
const CELL_GAP = 0.158;
const FOOD_CAP = 200;
const GRAZER_CAP = 84;
const HUNTER_CAP = 5;
const MEAL_CAP = 14;
const MOTE_COUNT = 240;

// Tints are linear light passing through one unit of glass, so thicker glass is deeper and
// never just darker grey. — Claude Opus 5.6
const MAGENTA = [0.70, 0.035, 0.25];
const COBALT = [0.035, 0.13, 0.72];
const EMERALD = [0.02, 0.46, 0.20];
const VIOLET = [0.30, 0.06, 0.62];
const TEAL = [0.02, 0.40, 0.48];
const VERMILION = [0.80, 0.10, 0.05];
const INDIGO = [0.06, 0.05, 0.42];
const GREEN = [0.13, 0.55, 0.04];

const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const depthPull = (z) => 1 / (1 + (z / 2.4) * (z / 2.4));

// The same water shape is used by the picture and by the physics. One soft wedge pushed into an
// ellipse gives a dent, a neck, a clean pinch and, run backwards, a true coalescence. — Claude Opus 5.6
const DROP_SHAPE_GLSL = `
uniform vec2 uDrop;
uniform vec4 uCut;
uniform float uGap;
float bell(float x){ return exp(-x*x); }
float dropDepth(vec2 p){
  vec2 k = p/uDrop;
  float k0 = length(k);
  float k1 = length(k/uDrop);
  float deepest = -0.65*min(uDrop.x,uDrop.y);
  float body = k1 < 0.001 ? deepest : max(k0*(k0-1.0)/max(k1,0.001), deepest);
  vec2 r = p-uCut.xy;
  float across = dot(r,uCut.zw);
  float along = r.y*uCut.z-r.x*uCut.w;
  float wedge = uGap+0.45*(1.0-exp(-0.12*along*along))-sqrt(across*across+0.012);
  float h = max(0.9-abs(body-wedge),0.0)/0.9;
  return max(body,wedge)+h*h*0.225;
}
`;

// Light on white cannot be added, only taken away. Each layer removes what its tint absorbs, and
// the remainder is written so that glass over white is exact and glass over glass stays clean
// instead of turning to mud. — Claude Opus 5.6
const GLASS_OUT_GLSL = `
vec4 glassOut(vec3 seen, float gloss, float solid){
  float through = min(seen.r,min(seen.g,seen.b))*(1.0-solid);
  return vec4((seen-through)*(1.0-gloss)+gloss, 1.0-through*(1.0-gloss));
}
vec2 sphereUv(vec3 d){
  return vec2(atan(d.x,d.z)/6.2831853+0.5, acos(clamp(d.y,-1.0,1.0))/3.14159265);
}
`;

const DROP_VERTEX = `
varying vec3 vWorld;
void main(){
  vec4 world = modelMatrix*vec4(position,1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix*viewMatrix*world;
}
`;

const DROP_FRAGMENT = `
varying vec3 vWorld;
uniform float uTime;
uniform float uLip;
uniform sampler2D uJungle;
uniform vec3 uBeads[3];
uniform vec2 uWobble;
${DROP_SHAPE_GLSL}
float lensThick;

float softUnion(float a, float b, float k){
  float h = max(k-abs(a-b),0.0)/k;
  return min(a,b)-h*h*k*0.25;
}

// The pointed tip of the leaf this drop hangs from.
float leafEdge(vec2 p){
  float rise = p.y-(uDrop.y-0.015);
  float halfWidth = 2.3*(1.0-exp(-0.8*max(rise,0.0)));
  return (abs(p.x+0.35+0.16*rise)-halfWidth)*0.72+max(-rise,0.0);
}

float waterField(vec2 p){
  float d = dropDepth(p);
  float turn = atan(p.y/uDrop.y+0.00001,p.x/uDrop.x);
  d += uWobble.x*sin(turn*7.0-uWobble.y)*smoothstep(-0.9,0.0,d);
  d = softUnion(d,max(leafEdge(p),-0.05),0.2);
  lensThick = 0.98;
  for(int i=0;i<3;i++){
    float bead = length(p-uBeads[i].xy)-uBeads[i].z;
    if(uBeads[i].z>0.004 && bead<d){ d = bead; lensThick = uBeads[i].z; }
  }
  return d;
}

float grain(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }

// Outside the water the jungle is upright, close and far out of focus.
vec3 jungleOutside(vec2 p, float d, vec2 n){
  vec2 q = vec2(p.x*0.105+0.17,0.5+0.38*p.y/uDrop.y);
  vec3 c = textureLod(uJungle,q+vec2(0.018,0.022),4.0).rgb;
  c += textureLod(uJungle,q+vec2(-0.021,0.017),4.0).rgb;
  c += textureLod(uJungle,q+vec2(0.016,-0.024),4.0).rgb;
  c += textureLod(uJungle,q+vec2(-0.017,-0.019),4.0).rgb;
  c *= 0.25;
  c = mix(c*c*1.5,c,0.38);
  for(int i=0;i<2;i++){
    float layer = float(i);
    vec2 g = p*(0.80+0.55*layer)+layer*3.7;
    vec2 cell = floor(g);
    float chance = grain(cell+layer*17.0);
    float radius = 0.17+0.23*grain(cell+5.3);
    vec2 middle = (vec2(grain(cell+3.1),grain(cell+7.7))-0.5)*(1.0-2.0*radius);
    float reach = length(fract(g)-0.5-middle);
    float disc = 1.0-smoothstep(radius-0.05,radius,reach);
    c += disc*(0.72+0.28*smoothstep(radius*0.55,radius,reach))*step(0.48,chance)*vec3(0.13,0.21,0.045);
  }
  c *= 0.86;
  // The drop shades its near side and gathers light on the far side.
  c *= 1.0-0.42*exp(-d*7.0);
  c += vec3(0.50,0.56,0.27)*exp(-d*4.2)*smoothstep(0.15,1.0,dot(n,vec2(0.46,-0.89)))*0.75;
  return c;
}

vec3 leafColour(vec2 p, float leaf){
  float rise = p.y-uDrop.y+0.015;
  float x = p.x+0.35+0.16*rise;
  float vein = abs(fract((rise*0.9-abs(x)*0.62)*1.9)-0.5);
  float veins = 1.0-smoothstep(0.02,0.075,vein);
  float midrib = 1.0-smoothstep(0.018,0.055,abs(x));
  vec3 c = mix(vec3(0.030,0.155,0.030),vec3(0.105,0.330,0.050),smoothstep(-0.9,0.0,leaf));
  c *= 0.82+0.18*sin(x*2.1+rise*1.3);
  c = mix(c,vec3(0.255,0.500,0.110),veins*0.45);
  return mix(c,vec3(0.360,0.560,0.170),midrib*0.75);
}

float softCaustic(vec2 p){
  float t = uTime*0.05;
  vec2 w = p*1.55+0.35*vec2(sin(p.y*2.1+t*1.7),cos(p.x*1.7-t*1.4));
  float a = sin(w.x*1.9+1.1*sin(w.y*2.3+t));
  float b = sin(w.y*2.2+1.2*sin(w.x*1.8-t*0.9));
  float ridge = 1.0-abs(a+b)*0.5;
  return ridge*ridge*ridge*ridge;
}

void main(){
  vec3 ray = vWorld-cameraPosition;
  vec2 p = cameraPosition.xy+ray.xy*(cameraPosition.z/(cameraPosition.z-vWorld.z));
  const float e = 0.006;
  vec2 n = vec2(waterField(p+vec2(e,0.0))-waterField(p-vec2(e,0.0)),
                waterField(p+vec2(0.0,e))-waterField(p-vec2(0.0,e)));
  n /= max(length(n),0.00001);
  float d = waterField(p);
  float thick = lensThick;
  float aa = max(fwidth(d),0.0015);

  // A drop is a ball lens: the direction seen through it is bent across the axis, which is why
  // the whole forest hangs upside down and crowds into the rim.
  float t = clamp(1.0+d/thick,0.0,1.0);
  float bend = 0.10*t+0.90*t*t*t;
  vec2 q = -(n*bend*vec2(1.0,0.62)+vec2(p.x*0.85,p.y/uDrop.y*0.36));
  vec2 uv = vec2(q.x*0.28+0.5,0.5+0.5*q.y);
  vec2 gx = dFdx(uv);
  vec2 gy = dFdy(uv);
  if(uLip>0.5 && d<-0.42) discard;

  float fine = min(1.0,thick/0.4);
  vec3 c = vec3(0.0);
  float flare = 0.0;
  if(d<aa*2.0){
    vec2 prism = vec2(n.x*0.28,n.y*0.5)*0.016*t;
    vec3 seen = vec3(textureGrad(uJungle,uv+prism,gx,gy).r,
                     textureGrad(uJungle,uv,gx,gy).g,
                     textureGrad(uJungle,uv-prism,gx,gy).b);
    vec3 paper = mix(vec3(1.0,0.955,0.868),vec3(0.945,0.950,0.915),smoothstep(-2.0,3.4,p.x-p.y*1.3));
    paper *= 0.955+0.045*softCaustic(p);
    c = mix(paper,seen*1.10,smoothstep(0.32,0.84,t));
    float skin = smoothstep(0.86,0.985,t);
    c *= mix(vec3(1.0),vec3(0.15,0.25,0.17),skin*0.88);
    float towardLamp = dot(n,normalize(vec2(-0.50,0.86)));
    c += vec3(1.0,0.98,0.90)*bell((d+0.030*fine)/(0.0095*fine))*(0.28+0.62*abs(towardLamp));
    c += vec3(0.80,0.86,0.52)*bell((d+0.125*fine)/(0.034*fine))*smoothstep(0.30,0.95,-towardLamp)*0.55;
    flare = bell((d+0.215*fine)/(0.036*fine))*smoothstep(0.84,0.97,dot(n,normalize(vec2(-0.60,0.80))))*0.86;
    c = mix(c,vec3(1.0,0.995,0.97),flare);
  }
  float wet = 1.0-smoothstep(-aa,aa,d);
  if(d>-aa*2.0) c = mix(jungleOutside(p,max(d,0.0),n),c,wet);
  float edge = leafEdge(p);
  float leaf = 1.0-smoothstep(-0.016,0.010,edge);
  if(leaf>0.0) c = mix(c,leafColour(p,edge),leaf);
  // The second pass lays the same rim over the creatures, so they swim behind the lip.
  float cover = uLip>0.5 ? max(max(smoothstep(-0.34,-0.03,d)*0.97,flare),max(1.0-wet,leaf)) : 1.0;
  gl_FragColor = vec4(min(c,vec3(1.0)),cover);
  #include <colorspace_fragment>
}
`;

const INK_VERTEX = `
attribute vec3 aInk;
attribute vec2 aTrack;
attribute float aPresence;
varying vec3 vInk;
varying vec2 vTrack;
varying float vPresence;
void main(){
  vInk = aInk;
  vTrack = aTrack;
  vPresence = aPresence;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
}
`;

const INK_FRAGMENT = `
varying vec3 vInk;
varying vec2 vTrack;
varying float vPresence;
uniform float uGleam;
uniform float uHope;
float bell(float x){ return exp(-x*x); }
${GLASS_OUT_GLSL}
void main(){
  float side = abs(vTrack.x);
  float soft = clamp(fwidth(vTrack.x)*1.4,0.001,0.9);
  float edge = smoothstep(0.58,0.92,side);
  float silk = 0.5+0.5*sin(vTrack.x*8.0+vTrack.y*5.0);
  vec3 tint = pow(vInk,vec3(0.40+0.24*silk+0.85*edge+0.18*uHope));
  float presence = vPresence*(1.0-smoothstep(1.0-soft,1.0,side));
  tint = mix(vec3(1.0),tint,presence);
  float gloss = 0.20*bell((vTrack.x+0.36)/0.15)*(1.0+1.6*uHope);
  gloss = min(0.9,gloss+0.8*bell((vTrack.y-uGleam)/0.05))*presence;
  gl_FragColor = vec4(tint,1.0);
  #include <colorspace_fragment>
  gl_FragColor = glassOut(clamp(gl_FragColor.rgb,0.0,1.0),gloss,0.0);
}
`;

// Hunters are one continuous skin. The same surface breathes, reaches two arms around its food,
// closes, and later draws out into twins, so no step is a swap of models. — Claude Opus 5.6
const HUNTER_VERTEX = `
attribute vec4 aBody;
attribute vec4 aMouth;
attribute vec4 aSplit;
attribute vec4 aTint;
attribute vec4 aMood;
attribute vec3 aKin;
uniform vec4 uPulse;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vDir;
varying vec3 vKin;
varying vec4 vTint;
varying float vThin;
varying float vRing;
float bell(float x){ return exp(-x*x); }

vec3 foldedBody(vec3 dir){
  vec3 axis = vec3(aSplit.xy,0.0);
  float c = dot(dir,axis);
  vec3 off = dir-axis*c;
  float s = length(off);
  vec3 outward = off/max(s,0.0001);
  float pole = c<0.0 ? -1.0 : 1.0;
  vec3 twin = 0.79*(axis*pole*2.0*c*c+outward*2.0*abs(c)*s);
  vec3 p = mix(dir,twin,smoothstep(0.0,1.0,aSplit.z));
  float ph = aSplit.w;
  float swell = 0.055*sin(dot(dir,vec3(2.9,1.3,0.8))*1.7+ph*1.3)
              + 0.050*sin(dot(dir,vec3(-1.7,3.1,1.2))*1.9-ph)
              + 0.030*sin(dot(dir,vec3(4.6,-3.7,2.1))*1.6+ph*0.7);
  p *= 1.0+swell*aMood.x;
  vec3 jaw = vec3(aMouth.xy,0.0);
  float open = aMouth.z;
  float gulp = aMouth.w;
  float m = dot(dir,jaw);
  float lip = bell((m-0.70)/0.19)*(1.0-0.75*dir.z*dir.z);
  float pit = smoothstep(0.70,1.0,m);
  p += jaw*lip*0.62*open;
  p += (dir-jaw*m)*lip*open*(0.30-1.15*gulp);
  p -= jaw*pit*0.78*open*(1.0-gulp);
  p.z *= 0.84;
  return p;
}

void main(){
  vec3 dir = normalize(position);
  vec3 t1 = normalize(cross(abs(dir.y)<0.9 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0),dir));
  vec3 t2 = cross(dir,t1);
  vec3 p = foldedBody(dir);
  vec3 a = foldedBody(normalize(dir+t1*0.035))-p;
  vec3 b = foldedBody(normalize(dir+t2*0.035))-p;
  vec3 n = normalize(cross(a,b)+dir*0.000001);
  vec3 world = aBody.xyz+p*aBody.w;
  vec2 onSlide = world.xy*8.0/(8.0-world.z);
  vRing = bell((distance(onSlide,uPulse.xy)-uPulse.z)/0.34)*uPulse.w;
  world += n*vRing*0.035;
  float cs = cos(aMood.w);
  float sn = sin(aMood.w);
  vDir = vec3(dir.x*cs+dir.z*sn,dir.y,-dir.x*sn+dir.z*cs);
  vWorld = world;
  vNormalW = n;
  vTint = aTint;
  vKin = aKin;
  vThin = 1.0-0.5*aSplit.z;
  gl_Position = projectionMatrix*viewMatrix*vec4(world,1.0);
}
`;

const HUNTER_FRAGMENT = `
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vDir;
varying vec3 vKin;
varying vec4 vTint;
varying float vThin;
varying float vRing;
uniform sampler2D uPanes;
uniform float uInside;
${GLASS_OUT_GLSL}
void main(){
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition-vWorld);
  float facing = clamp(abs(dot(n,v)),0.0,1.0);
  vec4 pane = texture2D(uPanes,sphereUv(normalize(vDir)));
  float lead = 1.0-smoothstep(0.045,0.115,pane.r);
  vec3 tint = mix(vTint.rgb,vKin,smoothstep(0.52,0.62,pane.g));
  float rim = (1.0-facing)*(1.0-facing);
  float thick = uInside>0.5 ? 0.05+0.36*rim : 0.07+0.17*pane.g+1.0*rim;
  vec3 seen = pow(tint,vec3(thick*vThin*(1.0+vRing)));
  float lit = smoothstep(0.10,0.95,dot(n,vec3(0.40,-0.66,0.42)));
  seen = mix(seen,sqrt(seen),lit*0.45);
  seen *= mix(vec3(1.0),tint*0.42+0.03,lead*(uInside>0.5 ? 0.22 : 0.68)*vThin);
  float skin = 1.0-smoothstep(0.09,0.31,facing);
  seen *= mix(vec3(1.0),tint*0.20+0.010,skin*(uInside>0.5 ? 0.30 : 0.94));
  float gloss = 0.0;
  if(uInside<0.5){
    // A pale band inside the dark skin is what makes a membrane read as thick.
    gloss = 0.26*smoothstep(0.31,0.38,facing)*(1.0-smoothstep(0.41,0.54,facing));
    vec3 lamp = normalize(vec3(-0.50,0.76,0.62));
    float glint = dot(n,normalize(lamp+v));
    gloss = max(gloss,0.88*smoothstep(0.972,0.985,glint));
    gloss = max(gloss,0.16*smoothstep(0.86,0.97,glint));
  }
  seen = mix(vec3(1.0),seen,vTint.a);
  gl_FragColor = vec4(seen,1.0);
  #include <colorspace_fragment>
  gl_FragColor = glassOut(clamp(gl_FragColor.rgb,0.0,1.0),gloss*vTint.a,0.0);
}
`;

const JEWEL_VERTEX = `
attribute vec4 aLook;
attribute vec4 aTint;
attribute vec4 aState;
uniform vec4 uPulse;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vObject;
varying vec4 vLook;
varying vec4 vTint;
varying float vCharge;
varying float vBlur;
varying float vRing;
void main(){
  mat3 turnScale = mat3(instanceMatrix);
  vec3 size = max(vec3(dot(turnScale[0],turnScale[0]),dot(turnScale[1],turnScale[1]),dot(turnScale[2],turnScale[2])),vec3(0.00000001));
  vec3 n = normalize(turnScale*(normal/size));
  vec4 world = instanceMatrix*vec4(position,1.0);
  world.xyz += aState.xyz*aLook.z*aLook.z;
  vec2 onSlide = world.xy*8.0/(8.0-world.z);
  float away = (distance(onSlide,uPulse.xy)-uPulse.z)/0.34;
  vRing = exp(-away*away)*uPulse.w;
  world.xyz += n*vRing*0.014;
  vWorld = world.xyz;
  vNormalW = n;
  vObject = position;
  vLook = aLook;
  vTint = aTint;
  vCharge = aState.w;
  vBlur = smoothstep(0.55,3.3,abs(world.z));
  gl_Position = projectionMatrix*viewMatrix*vec4(world.xyz,1.0);
}
`;

// Kinds: 0 whiskered ball, 1 glass boat, 2 chain cell, 3 grazer, 4 food, 5 mote, 6 organ,
// 7 coloured light cast on the far wall, 8 the seed. — Claude Opus 5.6
const JEWEL_FRAGMENT = `
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vObject;
varying vec4 vLook;
varying vec4 vTint;
varying float vCharge;
varying float vBlur;
varying float vRing;
uniform float uKind;
uniform float uTime;
uniform sampler2D uPanes;
${GLASS_OUT_GLSL}
void main(){
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition-vWorld);
  float facing = clamp(abs(dot(n,v)),0.0,1.0);
  float turned = 1.0-facing;
  float sharp = 1.0-vBlur;
  vec3 tint = max(vTint.rgb,vec3(0.002));
  vec3 seen = vec3(1.0);
  vec2 skin = vec2(0.10,0.36);
  float skinDark = 0.90;
  float shine = 1.0;
  float gloss = 0.0;
  float solid = 0.0;
  if(uKind<0.5){
    if(vLook.y<0.5){
      vec4 pane = texture2D(uPanes,sphereUv(normalize(vObject)));
      float bead = 1.0-smoothstep(0.15,0.25,pane.b);
      float web = 1.0-smoothstep(0.03,0.10,pane.a);
      seen = pow(tint,vec3(0.13+0.72*turned));
      seen = mix(seen,pow(tint,vec3(1.75)),bead*0.90);
      seen *= mix(vec3(1.0),tint*0.5+0.12,web*0.42*sharp);
    } else if(vLook.y<1.5){
      seen = mix(pow(tint,vec3(1.35)),vec3(1.0),0.10+0.62*vLook.z);
      skinDark = 0.0;
      shine = 0.0;
    } else {
      seen = pow(tint.brg*0.8+vec3(0.02,0.06,0.02),vec3(0.35+0.9*turned));
      skinDark = 0.65;
    }
  } else if(uKind<1.5){
    float beam = 0.235*pow(max(1.0-vObject.x*vObject.x,0.0),0.7);
    float across = clamp(vObject.y/max(beam,0.012),-1.0,1.0);
    float ribAt = vObject.x*17.0;
    float ribSoft = fwidth(ribAt)*1.2+0.03;
    float rib = 1.0-smoothstep(0.10,0.10+ribSoft,abs(fract(ribAt)-0.5));
    rib *= smoothstep(0.24,0.36,abs(across))*(1.0-smoothstep(0.78,0.96,abs(vObject.x)));
    float raphe = (1.0-smoothstep(0.02,0.07,abs(across)))*smoothstep(0.10,0.16,abs(vObject.x));
    float plate = smoothstep(0.14,0.28,abs(across))*(1.0-smoothstep(0.60,0.80,abs(vObject.x)));
    seen = pow(tint,vec3(0.07+0.35*turned));
    seen = mix(seen,pow(tint,vec3(0.40+0.75*turned)),plate);
    float drop = length(vec2(abs(vObject.x)-0.44,vObject.y*1.1));
    seen = mix(seen,vec3(1.0,0.90,0.66),(1.0-smoothstep(0.045,0.056,drop))*sharp);
    seen *= 1.0-0.55*(1.0-smoothstep(0.004,0.014,abs(drop-0.056)))*sharp;
    float heart = length(vec2(vObject.x,vObject.y*1.05));
    seen = mix(seen,pow(tint,vec3(1.5)),(1.0-smoothstep(0.065,0.10,heart))*0.85);
    seen *= mix(vec3(1.0),tint*0.45+0.10,max(rib*0.62,raphe*0.75)*sharp);
  } else if(uKind<2.5){
    float around = atan(vObject.z,vObject.y)/6.2831853;
    float wind = vObject.x*0.72+0.25;
    float front = abs(fract(wind+around)-0.5);
    float back = abs(fract(wind-around+0.5)-0.5);
    seen = pow(tint,vec3(0.10+0.55*turned));
    seen = mix(seen,vec3(0.10,0.52,0.13),(1.0-smoothstep(0.08,0.15,back))*0.45);
    seen = mix(seen,vec3(0.025,0.34,0.07),(1.0-smoothstep(0.10,0.17,front))*0.92);
    seen *= mix(vec3(1.0),tint*0.3+0.03,smoothstep(0.84,0.97,abs(vObject.x))*0.8);
    skin = vec2(0.16,0.48);
    gloss = clamp(vCharge,0.0,1.0)*0.65;
  } else if(uKind<3.5){
    seen = pow(tint,vec3(0.22+0.75*turned));
    float belly = length(vec2((vObject.x+0.16)*0.95,vObject.y*1.5));
    seen = mix(seen,vec3(0.05,0.38,0.03),(1.0-smoothstep(0.24,0.42,belly))*clamp(vCharge,0.0,1.0)*0.95);
    seen = mix(seen,pow(tint,vec3(1.7)),1.0-smoothstep(0.09,0.15,length(vec2(vObject.x-0.36,vObject.y*1.2))));
    float cilia = 0.5+0.5*sin(vObject.x*36.0-uTime*7.0);
    skin = vec2(0.22+0.10*cilia,0.60);
  } else if(uKind<4.5){
    seen = pow(tint,vec3(0.45+1.1*turned));
    skin = vec2(0.22,0.60);
  } else if(uKind<5.5){
    seen = pow(tint,vec3(0.35+0.6*turned));
    skin = vec2(0.25,0.75);
    skinDark = 0.62;
    shine = 0.0;
  } else if(uKind<6.5){
    if(vCharge<0.5){
      float core = length(vObject.xy-vec2(0.16,-0.10));
      seen = pow(tint,vec3(0.75+0.9*turned));
      seen = mix(seen,pow(tint,vec3(2.3)),1.0-smoothstep(0.32,0.42,core));
    } else if(vCharge<1.5){
      seen = pow(tint,vec3(0.06+0.5*turned));
      gloss = 0.42*(1.0-turned);
      skin = vec2(0.18,0.44);
    } else {
      seen = pow(tint,vec3(0.6+0.8*turned));
    }
  }
  if(uKind<6.5){
    float edge = 1.0-smoothstep(skin.x,skin.y,facing);
    seen *= mix(vec3(1.0),tint*0.2+0.012,edge*skinDark*sharp);
    float lit = smoothstep(0.15,0.95,dot(n,vec3(0.40,-0.66,0.42)));
    seen = mix(seen,sqrt(seen),lit*0.50);
    vec3 lamp = normalize(vec3(-0.50,0.76,0.62));
    gloss = max(gloss,smoothstep(0.958,0.980,dot(n,normalize(lamp+v)))*0.85*sharp*shine);
    // Out of focus, glass loses its lead line and its silhouette melts into the paper.
    float melt = mix(1.0,smoothstep(0.0,0.85,facing),vBlur)*(1.0-0.42*vBlur)*vTint.a;
    seen = mix(vec3(1.0),pow(seen,vec3(1.0+vRing*0.9)),melt);
    gloss *= vTint.a;
  } else if(uKind<7.5){
    float reach = length(vObject.xy);
    float fall = 1.0-smoothstep(0.18,1.0,reach);
    float ring = 0.60+0.40*smoothstep(0.0,0.5,reach);
    seen = mix(vec3(1.0),pow(tint,vec3(0.42)),fall*ring*0.40*vTint.a);
  } else {
    float ribbed = smoothstep(0.30,0.55,vLook.y);
    float beat = 0.5+0.5*sin(uTime*1.5708);
    beat *= beat*beat;
    float light = max(dot(n,normalize(vec3(-0.50,0.76,0.62))),0.0);
    vec3 core = vec3(1.0,0.456,0.063)*(0.58+0.46*beat)*(0.62+0.5*facing);
    core += vec3(0.35,0.20,0.05)*beat*facing;
    vec3 bronze = vec3(0.105,0.042,0.016)*(0.7+1.9*light);
    seen = min(mix(core,bronze,ribbed),vec3(1.0));
    gloss = 0.6*smoothstep(0.955,0.98,dot(n,normalize(normalize(vec3(-0.50,0.76,0.62))+v)));
    solid = 1.0;
  }
  gl_FragColor = vec4(seen,1.0);
  #include <colorspace_fragment>
  gl_FragColor = glassOut(clamp(gl_FragColor.rgb,0.0,1.0),gloss,solid);
}
`;

// Even points on a ball, slightly disturbed so the leaded panes look cut by hand. — Claude Opus 5.6
function scatterOnSphere(count, looseness, random) {
  const sites = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.399963;
    const px = r * Math.cos(a) + (random() - 0.5) * looseness;
    const py = y + (random() - 0.5) * looseness;
    const pz = r * Math.sin(a) + (random() - 0.5) * looseness;
    const length = Math.hypot(px, py, pz) || 1;
    sites[i * 3] = px / length;
    sites[i * 3 + 1] = py / length;
    sites[i * 3 + 2] = pz / length;
  }
  return sites;
}

// Stores distances to pane borders rather than a painted picture, so the lead lines stay crisp
// at any size from a very small texture. — Claude Opus 5.6
function makePaneTexture(random) {
  const width = 256;
  const height = 128;
  const data = new Uint8Array(width * height * 4);
  const broad = scatterOnSphere(30, 0.42, random);
  const small = scatterOnSphere(150, 0.10, random);
  const shades = Array.from({ length: 30 }, () => random());
  let nearest = 0;
  let second = 0;
  let owner = 0;
  const measure = (sites, x, y, z) => {
    let best = 9;
    let next = 9;
    owner = 0;
    for (let i = 0; i < sites.length; i += 3) {
      const dx = sites[i] - x;
      const dy = sites[i + 1] - y;
      const dz = sites[i + 2] - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        next = best;
        best = d;
        owner = i / 3;
      } else if (d < next) next = d;
    }
    nearest = Math.sqrt(best);
    second = Math.sqrt(next);
  };
  for (let row = 0; row < height; row++) {
    const theta = ((row + 0.5) / height) * Math.PI;
    const ring = Math.sin(theta);
    const y = Math.cos(theta);
    for (let column = 0; column < width; column++) {
      const phi = ((column + 0.5) / width - 0.5) * TAU;
      const x = ring * Math.sin(phi);
      const z = ring * Math.cos(phi);
      const at = (row * width + column) * 4;
      measure(broad, x, y, z);
      data[at] = Math.min(255, (second - nearest) * 2.2 * 255);
      data[at + 1] = shades[owner] * 255;
      measure(small, x, y, z);
      data[at + 2] = Math.min(255, nearest * 4 * 255);
      data[at + 3] = Math.min(255, (second - nearest) * 4 * 255);
    }
  }
  const texture = new T.DataTexture(data, width, height, T.RGBAFormat);
  texture.wrapS = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// One small painted jungle does two jobs: enormous and blurred outside the water, tiny, sharp and
// inverted inside its rim. It wraps from side to side. — Claude Opus 5.6
function makeJungleTexture(random) {
  const width = 1024;
  const height = 384;
  const data = new Uint8Array(width * height * 4);
  const between = (low, high) => low + (high - low) * random();
  const ramp = [
    [0, 26, 58, 28], [0.18, 86, 132, 62], [0.40, 220, 232, 194], [0.55, 246, 246, 226],
    [0.72, 184, 212, 122], [0.88, 74, 138, 58], [1, 26, 78, 38],
  ];
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    let step = 0;
    while (step < ramp.length - 2 && v > ramp[step + 1][0]) step++;
    const from = ramp[step];
    const to = ramp[step + 1];
    const t = (v - from[0]) / (to[0] - from[0]);
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[at + c] = from[c + 1] + (to[c + 1] - from[c + 1]) * t;
      data[at + 3] = 255;
    }
  }
  const dab = (x, y, r, g, b, strength) => {
    if (y < 0 || y >= height) return;
    const at = (y * width + (((x % width) + width) % width)) * 4;
    data[at] += (Math.min(255, r) - data[at]) * strength;
    data[at + 1] += (Math.min(255, g) - data[at + 1]) * strength;
    data[at + 2] += (Math.min(255, b) - data[at + 2]) * strength;
  };
  const trunk = (x0, wide, colour, strength) => {
    const lean = between(-26, 26);
    const sway = between(2, 9);
    const beat = between(1.4, 3.1);
    const top = between(0.86, 1) * height;
    for (let y = 8; y < top; y++) {
      const v = y / height;
      const middle = x0 + lean * (v - 0.5) + sway * Math.sin(v * beat * 3 + x0);
      const reach = wide * (1 - 0.35 * v) * (1 + 1.9 * Math.exp(-y / 22));
      const x1 = Math.round(middle + reach);
      for (let x = Math.round(middle - reach); x <= x1; x++) {
        const side = (x - middle) / reach;
        const light = 1.16 - 0.42 * (side + 1) * 0.5 + 0.08 * Math.sin(x * 1.9 + y * 0.13);
        dab(x, y, colour[0] * light, colour[1] * light, colour[2] * light, strength);
      }
    }
  };
  const leaf = (cx, cy, long, wide, angle, colour, light) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const x0 = Math.floor(Math.min(0, long * c) - wide);
    const x1 = Math.ceil(Math.max(0, long * c) + wide);
    const y0 = Math.floor(Math.min(0, long * s) - wide);
    const y1 = Math.ceil(Math.max(0, long * s) + wide);
    const ox = Math.round(cx);
    const oy = Math.round(cy);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = (x * c + y * s) / long;
        if (u <= 0 || u >= 1) continue;
        const w = (-x * s + y * c) / wide;
        if (Math.abs(w) > Math.sin(Math.PI * Math.pow(u, 0.8))) continue;
        const shade = light * (w > 0 ? 1.14 : 0.84) * (Math.abs(w) < 0.11 ? 1.28 : 1);
        dab(ox + x, oy + y, colour[0] * shade, colour[1] * shade, colour[2] * shade, 0.95);
      }
    }
  };
  const canopy = (count, low, colour, long) => {
    for (let i = 0; i < count; i++) {
      const v = low + (1.04 - low) * Math.pow(random(), 0.72);
      leaf(random() * width, v * height, between(long * 0.55, long), between(3, long * 0.27),
        -Math.PI / 2 + between(-1.25, 1.25), colour, between(0.72, 1.22));
    }
  };
  const undergrowth = (count, high, colour, long) => {
    for (let i = 0; i < count; i++) {
      const v = -0.04 + (high + 0.04) * Math.pow(random(), 1.35);
      leaf(random() * width, v * height, between(long * 0.55, long), between(3, long * 0.24),
        Math.PI / 2 + between(-1.15, 1.15), colour, between(0.72, 1.24));
    }
  };
  const fern = () => {
    const x0 = random() * width;
    const y0 = between(-0.02, 0.10) * height;
    const lean = between(-1, 1);
    const tall = between(34, 78);
    for (let i = 2; i < 17; i++) {
      const t = i / 17;
      const x = x0 + lean * tall * t * t;
      const y = y0 + tall * (t - 0.32 * t * t * Math.abs(lean));
      const long = 15 * (1 - t) + 3;
      const slope = Math.PI / 2 - lean * t * 1.2;
      leaf(x, y, long, 2.6, slope + 1.05, [58, 128, 46], 1);
      leaf(x, y, long, 2.6, slope - 1.05, [58, 128, 46], 1.1);
    }
  };
  for (let i = 0; i < 24; i++) trunk(random() * width, between(2.5, 5), [172, 190, 150], 0.5);
  canopy(210, 0.70, [158, 196, 84], 24);
  undergrowth(120, 0.30, [128, 170, 78], 24);
  for (let i = 0; i < 12; i++) trunk(random() * width, between(4.5, 8), [96, 104, 70], 0.8);
  canopy(260, 0.76, [84, 154, 58], 28);
  undergrowth(190, 0.24, [66, 132, 52], 30);
  for (let i = 0; i < 6; i++) trunk(((i + random() * 0.7) / 6) * width, between(8, 14), [54, 50, 34], 0.95);
  for (let i = 0; i < 30; i++) fern();
  for (let i = 0; i < 13; i++) {
    // Lianas sag between the trunks and carry a few leaves of their own.
    const x0 = random() * width;
    const span = between(70, 190);
    const hang = between(0.72, 0.94) * height;
    const sag = between(24, 92);
    for (let step = 0; step < span * 2; step++) {
      const t = step / (span * 2);
      const y = hang - sag * 4 * t * (1 - t);
      dab(Math.round(x0 + t * span), Math.round(y), 40, 62, 26, 0.9);
      dab(Math.round(x0 + t * span), Math.round(y) + 1, 62, 90, 36, 0.8);
      if (step % 23 === 11) leaf(x0 + t * span, y, between(9, 16), 4, -Math.PI / 2 + between(-0.7, 0.7), [70, 146, 52], 1);
    }
  }
  canopy(230, 0.84, [32, 98, 46], 34);
  undergrowth(150, 0.13, [28, 82, 38], 34);
  for (let i = 0; i < 34; i++) {
    const colour = random() < 0.5 ? [226, 70, 118] : [240, 112, 72];
    const x = random() * width;
    const y = (random() < 0.5 ? between(0.04, 0.24) : between(0.74, 0.95)) * height;
    for (let petal = 0; petal < 5; petal++) leaf(x, y, 6, 2.6, (petal / 5) * TAU, colour, 1);
  }
  const texture = new T.DataTexture(data, width, height, T.RGBAFormat);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const newKit = () => ({ position: [], normal: [], look: [], index: [] });

// Every body here is turned like glass on a lathe, with exact normals from its own profile, so
// nothing smooth ever shows a facet. — Claude Opus 5.6
function addTurned(kit, { profile, along, around, marker = 0, scale = 1, offset = [0, 0, 0], ribs = null }) {
  const start = kit.position.length / 3;
  for (let i = 0; i <= along; i++) {
    const x = -Math.cos((Math.PI * i) / along);
    const r = profile(x);
    const high = Math.min(1, x + 0.004);
    const low = Math.max(-1, x - 0.004);
    const slope = (profile(high) - profile(low)) / (high - low);
    const length = Math.hypot(slope, 1);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const raised = ribs ? ribs(a) : 0;
      const radius = r * (1 + 0.16 * raised) * scale;
      kit.position.push(offset[0] + x * scale, offset[1] + radius * c, offset[2] + radius * s);
      if (i === 0) kit.normal.push(-1, 0, 0);
      else if (i === along) kit.normal.push(1, 0, 0);
      else kit.normal.push(-slope / length, c / length, s / length);
      kit.look.push(x, ribs ? raised : marker, 0, 0);
    }
  }
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const a = start + i * (around + 1) + j;
      const b = a + around + 1;
      kit.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

const roundProfile = (x) => Math.sqrt(Math.max(0, 1 - x * x));

// Whiskers are real tapering spines. Their third look value rises to the tip so the water can bend
// them back while the ball is dragged. — Claude Opus 5.6
function addWhiskers(kit, count, random) {
  const sites = scatterOnSphere(count, 0.16, random);
  for (let i = 0; i < count; i++) {
    const d = new T.Vector3(sites[i * 3], sites[i * 3 + 1], sites[i * 3 + 2]);
    const e1 = new T.Vector3(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize();
    const e2 = new T.Vector3().crossVectors(d, e1);
    const long = 0.62 + 0.34 * random();
    const start = kit.position.length / 3;
    for (let ring = 0; ring < 3; ring++) {
      const s = ring / 2;
      const radius = 0.024 * (1 - 0.92 * s);
      for (let j = 0; j < 3; j++) {
        const a = (j / 3) * TAU;
        const nx = e1.x * Math.cos(a) + e2.x * Math.sin(a);
        const ny = e1.y * Math.cos(a) + e2.y * Math.sin(a);
        const nz = e1.z * Math.cos(a) + e2.z * Math.sin(a);
        const reach = 0.97 + long * s;
        kit.position.push(d.x * reach + nx * radius, d.y * reach + ny * radius, d.z * reach + nz * radius);
        kit.normal.push(nx, ny, nz);
        kit.look.push(0, 1, s, 0);
      }
    }
    for (let ring = 0; ring < 2; ring++) {
      for (let j = 0; j < 3; j++) {
        const a = start + ring * 3 + j;
        const b = start + ring * 3 + ((j + 1) % 3);
        kit.index.push(a, b, a + 3, b, b + 3, a + 3);
      }
    }
  }
}

function toGeometry(kit) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(kit.position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(kit.normal, 3));
  geometry.setAttribute('aLook', new T.Float32BufferAttribute(kit.look, 4));
  geometry.setIndex(kit.index);
  return geometry;
}

function turned(options) {
  const kit = newKit();
  addTurned(kit, options);
  return toGeometry(kit);
}

function makeBallGeometry(random) {
  const kit = newKit();
  // Daughters are listed first so the parent's skin is drawn over them. — Claude Opus 5.6
  const nests = [[0.34, 0.18, 0.10], [-0.30, 0.30, -0.12], [-0.12, -0.38, 0.16], [0.22, -0.16, -0.34]];
  nests.forEach((offset, i) => addTurned(kit, {
    profile: roundProfile, along: 7, around: 10, marker: 2, scale: 0.17 + 0.035 * (i % 3), offset,
  }));
  addTurned(kit, { profile: roundProfile, along: 22, around: 28 });
  addWhiskers(kit, 72, random);
  return toGeometry(kit);
}

function makeWallLightGeometry() {
  const kit = newKit();
  kit.position.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
  for (let i = 0; i < 4; i++) {
    kit.normal.push(0, 0, 1);
    kit.look.push(0, 0, 0, 0);
  }
  kit.index.push(0, 1, 2, 0, 2, 3);
  return toGeometry(kit);
}

const GLASS_BLENDING = {
  transparent: true,
  depthWrite: false,
  blending: T.CustomBlending,
  blendEquation: T.AddEquation,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
  blendSrcAlpha: T.OneFactor,
  blendDstAlpha: T.OneMinusSrcAlphaFactor,
};

export function create({ scene, random, zonePlay = true }) {
  const between = (low, high) => low + (high - low) * random();
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const paneTexture = makePaneTexture(random);
  const jungleTexture = makeJungleTexture(random);

  const uTime = { value: 0 };
  const uDrop = { value: new T.Vector2(HOME_A, HOME_B) };
  const uCut = { value: new T.Vector4(0, 0, 1, 0) };
  const uGap = { value: -4 };
  const uWobble = { value: new T.Vector2(0, 0) };
  const uPulse = { value: new T.Vector4(0, 0, 0, 0) };
  const uBeads = { value: [new T.Vector3(), new T.Vector3(), new T.Vector3()] };
  const uGleam = { value: -1 };
  const uHope = { value: 0 };
  const uPanes = { value: paneTexture };
  const uJungle = { value: jungleTexture };

  // ---------------------------------------------------------------- pictures

  scene.background = new T.Color(0x9db98a);
  const slide = new T.PlaneGeometry(130, 130);
  const dropMaterial = (lip) => new T.ShaderMaterial({
    uniforms: { uTime, uDrop, uCut, uGap, uWobble, uBeads, uJungle, uLip: { value: lip } },
    vertexShader: DROP_VERTEX,
    fragmentShader: DROP_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const addDropLayer = (lip, order) => {
    const mesh = new T.Mesh(slide, dropMaterial(lip));
    mesh.position.z = -12;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
  };
  addDropLayer(0, -1000);
  addDropLayer(1, 90);

  const dynamicAttribute = (length, size) => {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(length * size), size);
    attribute.setUsage(T.DynamicDrawUsage);
    return attribute;
  };

  // Each layer shares its source geometry and owns only its own instance data. — Claude Opus 5.6
  const jewelMesh = (source, capacity, kind, order) => {
    const geometry = new T.BufferGeometry();
    geometry.setIndex(source.index);
    geometry.setAttribute('position', source.attributes.position);
    geometry.setAttribute('normal', source.attributes.normal);
    geometry.setAttribute('aLook', source.attributes.aLook);
    geometry.setAttribute('aTint', dynamicAttribute(capacity, 4));
    geometry.setAttribute('aState', dynamicAttribute(capacity, 4));
    const material = new T.ShaderMaterial({
      ...GLASS_BLENDING,
      uniforms: { uTime, uPulse, uPanes, uKind: { value: kind } },
      vertexShader: JEWEL_VERTEX,
      fragmentShader: JEWEL_FRAGMENT,
    });
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };

  const ballGeometry = makeBallGeometry(random);
  const boatGeometry = turned({ profile: (x) => 0.235 * Math.pow(Math.max(0, 1 - x * x), 0.7), along: 30, around: 14 });
  const cellGeometry = turned({ profile: (x) => 0.70 * Math.pow(Math.max(0, 1 - Math.pow(x, 8)), 0.25), along: 10, around: 12 });
  const grazerGeometry = turned({ profile: (x) => 0.40 * roundProfile(x) * (1 - 0.24 * x), along: 12, around: 10 });
  const crumbGeometry = turned({ profile: roundProfile, along: 6, around: 7 });
  const moteGeometry = turned({ profile: roundProfile, along: 4, around: 5 });
  const organGeometry = turned({ profile: roundProfile, along: 10, around: 14 });
  const seedGeometry = turned({
    profile: (x) => 0.55 * Math.pow(Math.max(0, 1 + x), 0.5) * Math.pow(Math.max(0, 1 - x), 0.95),
    along: 20,
    around: 48,
    ribs: (a) => Math.pow(Math.max(0, Math.cos(a * 6)), 4),
  });
  const wallLights = jewelMesh(makeWallLightGeometry(), 24, 7, 2);
  const ballMeshes = {
    far: jewelMesh(ballGeometry, 4, 0, 10),
    mid: jewelMesh(ballGeometry, 9, 0, 40),
    front: jewelMesh(ballGeometry, 1, 0, 62),
  };
  const boatMeshes = {
    far: jewelMesh(boatGeometry, 5, 1, 11),
    mid: jewelMesh(boatGeometry, 6, 1, 38),
    front: jewelMesh(boatGeometry, 1, 1, 60),
  };
  const moteMesh = jewelMesh(moteGeometry, MOTE_COUNT, 5, 18);
  const foodMesh = jewelMesh(crumbGeometry, FOOD_CAP, 4, 24);
  const grazerMesh = jewelMesh(grazerGeometry, GRAZER_CAP, 3, 26);
  const rosetteMesh = zonePlay ? jewelMesh(grazerGeometry, 3 * 9 + 3, 3, 44) : null;
  if (rosetteMesh) rosetteMesh.name = 'Swimmer rosettes';
  const cellMesh = jewelMesh(cellGeometry, CELL_COUNT, 2, 28);
  const organMesh = jewelMesh(organGeometry, HUNTER_CAP * 5 + MEAL_CAP * 2, 6, 33);
  const seedMesh = jewelMesh(seedGeometry, 1, 8, 34);

  const hunterGeometry = turned({ profile: roundProfile, along: 40, around: 56 });
  const hunterData = {
    aBody: dynamicAttribute(HUNTER_CAP, 4),
    aMouth: dynamicAttribute(HUNTER_CAP, 4),
    aSplit: dynamicAttribute(HUNTER_CAP, 4),
    aTint: dynamicAttribute(HUNTER_CAP, 4),
    aMood: dynamicAttribute(HUNTER_CAP, 4),
    aKin: dynamicAttribute(HUNTER_CAP, 3),
  };
  for (const name of Object.keys(hunterData)) hunterGeometry.setAttribute(name, hunterData[name]);
  const hunterMesh = (inside, order) => {
    const material = new T.ShaderMaterial({
      ...GLASS_BLENDING,
      uniforms: { uPulse, uPanes, uInside: { value: inside } },
      vertexShader: HUNTER_VERTEX,
      fragmentShader: HUNTER_FRAGMENT,
      side: inside ? T.BackSide : T.FrontSide,
    });
    const mesh = new T.InstancedMesh(hunterGeometry, material, HUNTER_CAP);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const hunterBack = hunterMesh(1, 30);
  const hunterFront = hunterMesh(0, 36);

  // Creatures live on the plane of the hand and are then pushed along the line of sight to their
  // own depth. Contact is therefore exact for all of them, while distance still shrinks and
  // softens them. — Claude Opus 5.6
  const setBody = (mesh, i, x, y, z, angle, pitch, roll, sx, sy, sz) => {
    const k = (CAMERA_Z - z) / CAMERA_Z;
    const m = mesh.instanceMatrix.array;
    const o = i * 16;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    m[o] = ca * cp * sx;
    m[o + 1] = sa * cp * sx;
    m[o + 2] = -sp * sx;
    m[o + 3] = 0;
    m[o + 4] = (ca * sp * sr - sa * cr) * sy;
    m[o + 5] = (sa * sp * sr + ca * cr) * sy;
    m[o + 6] = cp * sr * sy;
    m[o + 7] = 0;
    m[o + 8] = (ca * sp * cr + sa * sr) * sz;
    m[o + 9] = (sa * sp * cr - ca * sr) * sz;
    m[o + 10] = cp * cr * sz;
    m[o + 11] = 0;
    m[o + 12] = x * k;
    m[o + 13] = y * k;
    m[o + 14] = z;
    m[o + 15] = 1;
  };
  const setLook = (mesh, i, tint, presence, fx, fy, fz, charge) => {
    const a = mesh.geometry.attributes.aTint.array;
    const b = mesh.geometry.attributes.aState.array;
    const o = i * 4;
    a[o] = tint[0];
    a[o + 1] = tint[1];
    a[o + 2] = tint[2];
    a[o + 3] = presence;
    b[o] = fx;
    b[o + 1] = fy;
    b[o + 2] = fz;
    b[o + 3] = charge;
  };
  const showInstances = (mesh, count) => {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.geometry.attributes.aTint.needsUpdate = true;
    mesh.geometry.attributes.aState.needsUpdate = true;
  };

  // ---------------------------------------------------------------- the water

  const drop = {
    a: HOME_A, b: HOME_B, cx: 0, cy: 0, nx: 1, ny: 0, gap: 0, apart: 0, moving: false, settled: false,
  };
  const closedGap = () => -(0.65 * Math.min(drop.a, drop.b) + 1.45);
  drop.gap = closedGap();

  // Negative inside the water, zero on the rim. Must match dropDepth in the shader. — Claude Opus 5.6
  function dropDepth(x, y) {
    const a = drop.a;
    const b = drop.b;
    const kx = x / a;
    const ky = y / b;
    const k0 = Math.sqrt(kx * kx + ky * ky);
    const lx = kx / a;
    const ly = ky / b;
    const k1 = Math.sqrt(lx * lx + ly * ly);
    const deepest = -0.65 * Math.min(a, b);
    const body = k1 < 0.001 ? deepest : Math.max((k0 * (k0 - 1)) / k1, deepest);
    if (drop.gap <= closedGap() + 0.001) return body;
    const rx = x - drop.cx;
    const ry = y - drop.cy;
    const across = rx * drop.nx + ry * drop.ny;
    const along = ry * drop.nx - rx * drop.ny;
    const wedge = drop.gap + 0.45 * (1 - Math.exp(-0.12 * along * along)) - Math.sqrt(across * across + 0.012);
    const h = Math.max(PINCH_SOFTNESS - Math.abs(body - wedge), 0) / PINCH_SOFTNESS;
    return Math.max(body, wedge) + h * h * PINCH_SOFTNESS * 0.25;
  }

  const sideOf = (x, y) => ((x - drop.cx) * drop.nx + (y - drop.cy) * drop.ny < 0 ? 0 : 1);
  const sameWater = (ax, ay, bx, by) => drop.apart < 0.5 || sideOf(ax, ay) === sideOf(bx, by);

  const rim = { x: 0, y: 1, steep: 1 };
  function findRim(x, y) {
    const e = 0.004;
    const dx = dropDepth(x + e, y) - dropDepth(x - e, y);
    const dy = dropDepth(x, y + e) - dropDepth(x, y - e);
    const length = Math.hypot(dx, dy);
    rim.x = length > 1e-9 ? dx / length : 0;
    rim.y = length > 1e-9 ? dy / length : 1;
    rim.steep = Math.min(1, length / (2 * e));
  }

  const spot = { x: 0, y: 0, touched: false };
  function keepInside(x, y, margin) {
    spot.x = x;
    spot.y = y;
    const d = dropDepth(x, y);
    spot.touched = d > -margin;
    if (!spot.touched) return;
    findRim(x, y);
    // A big hunter in a thin half can touch both skins at once. The slope vanishes midway between
    // them, so it settles in the middle instead of trembling. — Claude Opus 5.6
    const push = Math.min(d + margin, 0.8) * (d > -0.03 ? 1 : rim.steep);
    spot.x = x - rim.x * push;
    spot.y = y - rim.y * push;
  }

  // The skin of the drop does not slip, so the flow fades to rest at the rim. — Claude Opus 5.6
  const wallFade = (d) => {
    const t = clamp(-d / STILL_LAYER, 0, 1);
    return t * t * (3 - 2 * t);
  };

  const flow = { x: 0, y: 0 };
  // One stream function gives the whole field. Taking its curl means water is never squeezed or
  // lost: it moves with the hand, then loops back around both sides. Nothing here knows about
  // time or speed, only about the piece of path, which is what makes stirring reversible.
  // — Claude Opus 5.6
  function flowAt(x, y, hx, hy, vx, vy, side) {
    flow.x = 0;
    flow.y = 0;
    const rx = x - hx;
    const ry = y - hy;
    const s = (rx * rx + ry * ry) * STIR_REACH_INVERSE;
    if (s >= 1) return;
    const o = 1 - s;
    const f = o * o * o;
    const slope = -6 * STIR_REACH_INVERSE * o * o;
    const cross = vx * ry - vy * rx;
    let u = f * vx + slope * ry * cross;
    let v = f * vy - slope * rx * cross;
    const d = dropDepth(x, y);
    if (d > -STILL_LAYER) {
      const e = 0.004;
      const wall = wallFade(d);
      const wx = (wallFade(dropDepth(x + e, y)) - wallFade(dropDepth(x - e, y))) / (2 * e);
      const wy = (wallFade(dropDepth(x, y + e)) - wallFade(dropDepth(x, y - e))) / (2 * e);
      const stream = f * cross;
      u = u * wall + stream * wy;
      v = v * wall - stream * wx;
    }
    if (drop.apart > 0 && sideOf(x, y) !== side) {
      u *= 1 - drop.apart;
      v *= 1 - drop.apart;
    }
    flow.x = u;
    flow.y = v;
  }

  const hand = {
    known: false, x: 0, y: 0, dx: 0, dy: 0, travel: 0, speed: 0, still: 0, quiet: 0, held: 0, heldTravel: 0, drip: 0, inside: 0,
  };
  const stroke = {
    steps: 0,
    x: new Float64Array(MAX_STIR_STEPS),
    y: new Float64Array(MAX_STIR_STEPS),
    vx: new Float64Array(MAX_STIR_STEPS),
    vy: new Float64Array(MAX_STIR_STEPS),
    side: new Uint8Array(MAX_STIR_STEPS),
    left: 0, right: 0, low: 0, high: 0,
  };

  // The raw pointer path is cut into short steps and is never smoothed, so the way back can be
  // the same as the way out. — Claude Opus 5.6
  function traceHand(frame, dt) {
    const toX = frame.aim.x;
    const toY = frame.aim.y;
    stroke.steps = 0;
    hand.dx = 0;
    hand.dy = 0;
    hand.travel = 0;
    if (!Number.isFinite(toX) || !Number.isFinite(toY)) return;
    if (!hand.known) {
      hand.known = true;
      hand.x = toX;
      hand.y = toY;
    }
    const dx = toX - hand.x;
    const dy = toY - hand.y;
    const travel = Math.hypot(dx, dy);
    // A pointer that leaves and comes back elsewhere has not swum through the water. — Claude Opus 5.6
    const jumped = travel > 3.4 && !frame.down;
    if (travel > 1e-5 && !jumped) {
      const steps = clamp(Math.ceil(travel / STIR_STEP), 1, MAX_STIR_STEPS);
      const grip = frame.down || frame.released ? 1 : HOVER_GRIP;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const x = hand.x + dx * t;
        const y = hand.y + dy * t;
        const wet = smooth(0, 0.22, -dropDepth(x, y)) * grip;
        stroke.x[i] = x;
        stroke.y[i] = y;
        stroke.vx[i] = (dx / steps) * wet;
        stroke.vy[i] = (dy / steps) * wet;
        stroke.side[i] = sideOf(x, y);
      }
      stroke.steps = steps;
      stroke.left = Math.min(hand.x, toX) - STIR_REACH;
      stroke.right = Math.max(hand.x, toX) + STIR_REACH;
      stroke.low = Math.min(hand.y, toY) - STIR_REACH;
      stroke.high = Math.max(hand.y, toY) + STIR_REACH;
      hand.dx = dx;
      hand.dy = dy;
      hand.travel = travel;
    }
    hand.x = toX;
    hand.y = toY;
    hand.inside = dropDepth(toX, toY) < -0.04 ? 1 : 0;
    if (hand.travel > 0) hand.speed += (hand.travel / Math.max(dt, 0.008) - hand.speed) * 0.55;
    else hand.speed *= 0.72;
    // A held Wand is never perfectly steady, so a hair of tremor still counts as resting.
    // — Claude Opus 5.6
    hand.still = hand.travel > 0.008 ? 0 : hand.still + dt;
    hand.quiet = hand.travel > 0.008 || frame.down || frame.pressed ? 0 : hand.quiet + dt;
  }

  const carried = { x: 0, y: 0 };
  function carry(x, y, pull) {
    if (x > stroke.left && x < stroke.right && y > stroke.low && y < stroke.high) {
      for (let i = 0; i < stroke.steps; i++) {
        const hx = stroke.x[i];
        const hy = stroke.y[i];
        const vx = stroke.vx[i] * pull;
        const vy = stroke.vy[i] * pull;
        const side = stroke.side[i];
        flowAt(x, y, hx, hy, vx, vy, side);
        if (flow.x === 0 && flow.y === 0) continue;
        flowAt(x + flow.x * 0.5, y + flow.y * 0.5, hx, hy, vx, vy, side);
        x += flow.x;
        y += flow.y;
      }
    }
    carried.x = x;
    carried.y = y;
  }

  // ---------------------------------------------------------------- cutting and joining

  const WHOLE = 0;
  const PINCHING = 1;
  const PARTED = 2;
  const JOINING = 3;
  const slice = { state: WHOLE, x: 0, y: 0, path: 0, progress: 0, beads: 0, snapped: false };
  const push = { side: 0, net: 0, path: 0 };
  // Populations kept apart slowly take on different colours, and carry them back when the halves
  // meet again. That is the lasting mark of a cut. — Claude Opus 5.6
  const strains = [[MAGENTA, COBALT], [TEAL, VIOLET], [VERMILION, INDIGO]];
  let strainPair = strains.length - 1;
  const wobble = { size: 0, phase: 0 };
  const pulse = { radius: 0, strength: 0 };
  const beadSpots = [[-0.03, 0.064], [0.31, 0.034], [-0.29, 0.043]];

  const ringRim = (size) => {
    wobble.size = Math.max(wobble.size, size);
  };
  function startPulse(x, y, strength) {
    pulse.radius = 0;
    pulse.strength = strength;
    uPulse.value.set(x, y, 0, strength);
  }

  // The drop keeps its height while the header is a thin strip, so opening the window is what
  // first shows the edge of this world. — Claude Opus 5.6
  function fitDrop(frame, dt) {
    const tall = frame.half > 0 ? frame.half : 2;
    const wide = tall * (frame.aspect > 0 ? frame.aspect : 1.89);
    const a = clamp(wide * 1.24, 2.4, 9);
    const b = clamp(tall * 0.9, HOME_B, Math.max(HOME_B, wide * 1.05));
    const share = drop.settled ? ease(3.5, dt) : 1;
    const da = (a - drop.a) * share;
    const db = (b - drop.b) * share;
    const sealed = drop.gap <= closedGap() + 0.001;
    drop.a += da;
    drop.b += db;
    if (sealed) drop.gap = closedGap();
    drop.moving = Math.abs(da) + Math.abs(db) > 1e-5;
  }

  function aimSlice(dirX, dirY) {
    let nx = -dirY;
    let ny = dirX;
    if (nx < 0 || (nx === 0 && ny < 0)) {
      nx = -nx;
      ny = -ny;
    }
    const limit = 0.42 * Math.hypot(drop.a * nx, drop.b * ny);
    const offset = clamp(hand.x * nx + hand.y * ny, -limit, limit);
    drop.nx = nx;
    drop.ny = ny;
    drop.cx = nx * offset;
    drop.cy = ny * offset;
  }

  // Only a quick, straight, pressed stroke cuts. Stirring curves too soon to count, however fast
  // it is, and the rim already dents at both ends of the stroke while the cut is being earned.
  // — Claude Opus 5.6
  function watchSlice(frame) {
    if (frame.pressed || !(frame.down || frame.released)) {
      slice.x = hand.x;
      slice.y = hand.y;
      slice.path = 0;
      slice.progress = 0;
      return;
    }
    if (hand.travel <= 1e-5) {
      if (hand.still > 0.12) slice.progress = 0;
      return;
    }
    slice.path += hand.travel;
    const cx = hand.x - slice.x;
    const cy = hand.y - slice.y;
    const chord = Math.hypot(cx, cy);
    if (hand.speed < SLICE_SPEED || chord < slice.path * 0.93) {
      slice.x = hand.x;
      slice.y = hand.y;
      slice.path = 0;
      slice.progress = 0;
      return;
    }
    if (slice.state !== WHOLE || chord < 1e-4) return;
    const dirX = cx / chord;
    const dirY = cy / chord;
    const across = 2 / Math.hypot(dirX / drop.a, dirY / drop.b);
    const need = clamp(Math.min(across * 0.5, (frame.half || 2) * 1.25), 0.9, 2.6);
    slice.progress = dropDepth(slice.x + cx * 0.5, slice.y + cy * 0.5) < -0.15 ? chord / need : 0;
    if (slice.progress > 0.25) aimSlice(dirX, dirY);
    if (slice.progress >= 1) {
      slice.state = PINCHING;
      slice.snapped = false;
      strainPair = (strainPair + 1) % strains.length;
      ringRim(0.018);
    }
  }

  function watchPush(frame) {
    if (frame.pressed) {
      push.side = sideOf(hand.x, hand.y);
      push.net = 0;
      push.path = 0;
      return;
    }
    if (slice.state !== PARTED || !frame.down || hand.travel <= 1e-5) return;
    const toward = (hand.dx * drop.nx + hand.dy * drop.ny) * (push.side === 0 ? 1 : -1);
    push.net += toward;
    push.path += hand.travel;
    const straight = push.net / Math.max(push.path, 1e-5);
    // Stirring inside one half goes nowhere on balance, so it cannot join them by accident.
    // — Claude Opus 5.6
    if (push.net > 0.12 && straight > 0.6 && toward > 0) drop.gap -= toward * 0.36;
    else if (push.net < -0.12 && straight < -0.6 && toward < 0) drop.gap = Math.min(0.46, drop.gap - toward * 0.2);
    const crossed = sideOf(hand.x, hand.y) !== push.side && push.net > 0.2 && straight > 0.6;
    if (crossed || drop.gap <= TOUCHING_GAP) {
      drop.gap = Math.min(drop.gap, TOUCHING_GAP);
      slice.state = JOINING;
      ringRim(0.030);
      startPulse(drop.cx, drop.cy, 0.7);
    }
  }

  function moveGap(frame, dt) {
    const before = drop.gap;
    const rest = closedGap();
    if (slice.state === WHOLE) {
      const held = frame.down && slice.progress > 0.25;
      const target = held ? rest + (-0.34 - rest) * smooth(0.15, 1, slice.progress) : rest;
      drop.gap += (target - drop.gap) * ease(held ? 18 : 6, dt);
      if (!held && drop.gap < rest + 0.02) drop.gap = rest;
    } else if (slice.state === PINCHING) {
      // Surface tension pulls harder as the neck gets thinner. — Claude Opus 5.6
      const pace = drop.gap < -0.34 ? 7 : 0.55 + 0.95 * smooth(-0.34, 0.08, drop.gap);
      drop.gap = Math.min(PARTED_GAP, drop.gap + pace * dt);
      if (!slice.snapped && drop.gap > TOUCHING_GAP) {
        slice.snapped = true;
        ringRim(0.034);
      }
      if (drop.gap >= PARTED_GAP) slice.state = PARTED;
    } else if (slice.state === JOINING) {
      drop.gap -= dt * (0.45 + 2.5 * (1 - smooth(-0.45, 0.10, drop.gap)));
      if (drop.gap <= rest) {
        drop.gap = rest;
        slice.state = WHOLE;
        slice.progress = 0;
      }
    }
    drop.apart = smooth(0, 0.13, drop.gap);
    if (Math.abs(drop.gap - before) > 1e-6 || Math.abs(drop.gap - uGap.value) > 1e-6) drop.moving = true;
  }

  function showWater(dt) {
    uDrop.value.set(drop.a, drop.b);
    uCut.value.set(drop.cx, drop.cy, drop.nx, drop.ny);
    uGap.value = drop.gap;
    wobble.size *= Math.exp(-2.4 * dt);
    if (wobble.size < 0.0004) wobble.size = 0;
    wobble.phase = (wobble.phase + dt * 9) % TAU;
    uWobble.value.set(wobble.size, wobble.phase);
    // A pinched neck always leaves a few tiny drops behind. Each is its own little lens.
    // — Claude Opus 5.6
    const parted = slice.snapped && (slice.state === PARTED || slice.state === PINCHING) ? 1 : 0;
    slice.beads += (parted - slice.beads) * ease(parted ? 5 : 11, dt);
    for (let i = 0; i < 3; i++) {
      uBeads.value[i].set(
        drop.cx - drop.ny * beadSpots[i][0],
        drop.cy + drop.nx * beadSpots[i][0],
        beadSpots[i][1] * slice.beads,
      );
    }
    if (pulse.strength > 0) {
      pulse.radius += dt * 2.3;
      const left = pulse.strength * (1 - smooth(2.4, 6.2, pulse.radius));
      uPulse.value.z = pulse.radius;
      uPulse.value.w = left;
      if (left <= 0.001) {
        pulse.strength = 0;
        uPulse.value.w = 0;
      }
    }
  }

  // ---------------------------------------------------------------- the ink

  const RESTING = 0;
  const FADING = 1;
  const CALLING = 2;
  const LAYING = 3;
  const ink = {
    ax: -1.30, ay: -0.60, bx: 1.22, by: 0.54, dx: 1, dy: 0, spacing: 0.005,
    strands: 1, laid: 1, laidTo: INK_POINTS, fade: 1, phase: RESTING,
    wound: 0, away: 0, parting: false, part: 0, gleam: -1, dirty: true,
  };
  const strandShift = [0, 0.20, -0.20, 0.40];
  const strandOffset = [0, 0, 0, 0];
  const strandTints = [
    [MAGENTA, VIOLET, COBALT],
    [COBALT, COBALT, TEAL],
    [VERMILION, MAGENTA, MAGENTA],
    [TEAL, EMERALD, EMERALD],
  ];
  const inkX = new Float64Array(MAX_STRANDS * INK_POINTS);
  const inkY = new Float64Array(MAX_STRANDS * INK_POINTS);

  const inkTint = (strand, t) => {
    const stops = strandTints[strand];
    const at = clamp(t, 0, 1) * 2;
    const from = stops[Math.min(1, Math.floor(at))];
    const to = stops[Math.min(1, Math.floor(at)) + 1];
    const mix = smooth(0, 1, at - Math.min(1, Math.floor(at)));
    return [0, 1, 2].map((c) => from[c] + (to[c] - from[c]) * mix);
  };

  function makeInkGeometry(points) {
    const total = MAX_STRANDS * points * 2;
    const geometry = new T.BufferGeometry();
    const tints = new Float32Array(total * 3);
    const track = new Float32Array(total * 2);
    const index = [];
    for (let s = 0; s < MAX_STRANDS; s++) {
      for (let i = 0; i < points; i++) {
        const t = i / (points - 1);
        const tint = inkTint(s, t);
        for (let edge = 0; edge < 2; edge++) {
          const v = (s * points + i) * 2 + edge;
          tints.set(tint, v * 3);
          track[v * 2] = edge ? 1 : -1;
          track[v * 2 + 1] = t;
        }
        if (i < points - 1) {
          const a = (s * points + i) * 2;
          index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    const position = new T.BufferAttribute(new Float32Array(total * 3), 3);
    const presence = new T.BufferAttribute(new Float32Array(total), 1);
    position.setUsage(T.DynamicDrawUsage);
    presence.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('aInk', new T.BufferAttribute(tints, 3));
    geometry.setAttribute('aTrack', new T.BufferAttribute(track, 2));
    geometry.setAttribute('aPresence', presence);
    geometry.setIndex(index);
    return geometry;
  }

  const inkMaterial = new T.ShaderMaterial({
    ...GLASS_BLENDING,
    uniforms: { uGleam, uHope },
    vertexShader: INK_VERTEX,
    fragmentShader: INK_FRAGMENT,
    side: T.DoubleSide,
  });
  const addInk = (geometry, order) => {
    const mesh = new T.Mesh(geometry, inkMaterial);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return geometry;
  };
  const inkGeometry = addInk(makeInkGeometry(INK_POINTS), 20);
  // A faint stain stays where the line was first drawn. It is the only hint that the ink has a
  // home it can be led back to. — Claude Opus 5.6
  const stainGeometry = addInk(makeInkGeometry(2), 4);

  function measureInk() {
    const dx = ink.bx - ink.ax;
    const dy = ink.by - ink.ay;
    const length = Math.hypot(dx, dy) || 1;
    ink.dx = dx / length;
    ink.dy = dy / length;
    ink.spacing = length / (INK_POINTS - 1);
  }

  const restX = (strand, t) => ink.ax + (ink.bx - ink.ax) * t - ink.dy * strandOffset[strand];
  const restY = (strand, t) => ink.ay + (ink.by - ink.ay) * t + ink.dx * strandOffset[strand];

  function layInk(from, to) {
    for (let s = 0; s < ink.strands; s++) {
      for (let i = from; i < to; i++) {
        const t = i / (INK_POINTS - 1);
        inkX[s * INK_POINTS + i] = restX(s, t);
        inkY[s * INK_POINTS + i] = restY(s, t);
      }
    }
    ink.dirty = true;
  }

  function drawStain() {
    const position = stainGeometry.attributes.position;
    const presence = stainGeometry.attributes.aPresence;
    const k = (CAMERA_Z - INK_Z) / CAMERA_Z;
    for (let s = 0; s < MAX_STRANDS; s++) {
      for (let i = 0; i < 2; i++) {
        for (let edge = 0; edge < 2; edge++) {
          const v = (s * 2 + i) * 2 + edge;
          const side = (edge ? 1 : -1) * 0.062;
          position.array[v * 3] = (restX(s, i) - ink.dy * side) * k;
          position.array[v * 3 + 1] = (restY(s, i) + ink.dx * side) * k;
          position.array[v * 3 + 2] = INK_Z;
          presence.array[v] = s < ink.strands ? 0.11 : 0;
        }
      }
    }
    position.needsUpdate = true;
    presence.needsUpdate = true;
  }

  // The amount of ink never changes: where the flow stretches a piece it gets thinner, and where
  // it is gathered again it regains its width. — Claude Opus 5.6
  function weaveInk() {
    const position = inkGeometry.attributes.position;
    const presence = inkGeometry.attributes.aPresence;
    const k = (CAMERA_Z - INK_Z) / CAMERA_Z;
    const last = INK_POINTS - 1;
    for (let s = 0; s < ink.strands; s++) {
      const base = s * INK_POINTS;
      for (let i = 0; i < INK_POINTS; i++) {
        const at = base + i;
        const v = at * 2;
        if (i >= ink.laidTo) {
          const pen = base + Math.max(0, ink.laidTo - 1);
          for (let edge = 0; edge < 2; edge++) {
            position.array[(v + edge) * 3] = inkX[pen] * k;
            position.array[(v + edge) * 3 + 1] = inkY[pen] * k;
            position.array[(v + edge) * 3 + 2] = INK_Z;
            presence.array[v + edge] = 0;
          }
          continue;
        }
        const from = Math.max(0, i - 2);
        const to = Math.min(ink.laidTo - 1, i + 2);
        const ax = inkX[at] - inkX[base + from];
        const ay = inkY[at] - inkY[base + from];
        const bx = inkX[base + to] - inkX[at];
        const by = inkY[base + to] - inkY[at];
        const length = Math.max(Math.hypot(ax + bx, ay + by), 1e-6);
        const tx = (ax + bx) / length;
        const ty = (ay + by) / length;
        const run = Math.max(Math.hypot(ax, ay) + Math.hypot(bx, by), 1e-6);
        const stretch = run / (Math.max(1, to - from) * ink.spacing);
        const bendAmount = Math.abs(ax * by - ay * bx) / Math.max(Math.hypot(ax, ay) * Math.hypot(bx, by), 1e-9);
        const curve = bendAmount / (run * 0.5);
        const wide = Math.min(INK_HALF_WIDTH / Math.max(stretch, 0.4), 0.9 / Math.max(curve, 0.01));
        const t = i / last;
        const end = Math.sqrt(smooth(0, 0.04, t) * smooth(0, 0.04, 1 - t));
        const reach = Math.max(wide, INK_FINEST) * end;
        let strength = clamp(wide / INK_FINEST, 0.25, 1) * ink.fade;
        if (drop.apart > 0.3 && sideOf(inkX[base + from], inkY[base + from]) !== sideOf(inkX[base + to], inkY[base + to])) strength = 0;
        position.array[v * 3] = (inkX[at] + ty * reach) * k;
        position.array[v * 3 + 1] = (inkY[at] - tx * reach) * k;
        position.array[v * 3 + 2] = INK_Z;
        position.array[v * 3 + 3] = (inkX[at] - ty * reach) * k;
        position.array[v * 3 + 4] = (inkY[at] + tx * reach) * k;
        position.array[v * 3 + 5] = INK_Z;
        presence.array[v] = strength;
        presence.array[v + 1] = strength;
      }
    }
    inkGeometry.setDrawRange(0, ink.strands * last * 6);
    position.needsUpdate = true;
    presence.needsUpdate = true;
    ink.dirty = false;
  }

  function carryInk() {
    for (let s = 0; s < ink.strands; s++) {
      for (let i = 0; i < ink.laidTo; i++) {
        const at = s * INK_POINTS + i;
        carry(inkX[at], inkY[at], 1);
        inkX[at] = carried.x;
        inkY[at] = carried.y;
      }
    }
    ink.dirty = true;
  }

  function noticeReturn() {
    if (ink.phase !== RESTING || ink.parting || ink.fade < 0.9) return;
    let total = 0;
    for (let i = 0; i < INK_POINTS; i += 3) {
      const t = i / (INK_POINTS - 1);
      total += Math.hypot(inkX[i] - restX(0, t), inkY[i] - restY(0, t));
    }
    ink.away = total / (INK_POINTS / 3);
    ink.wound = Math.max(ink.wound, ink.away);
    if (ink.wound > 0.32 && ink.away < 0.07 + 0.15 * ink.wound) rewardReturn();
  }

  // The earned surprise. Lead the ink home and it gives up its secret: the one dark line was four
  // pigments all along. They part and stay parted, so every later stir marbles in full colour.
  // — Claude Opus 5.6
  function rewardReturn() {
    ink.gleam = -0.15;
    ink.wound = ink.away;
    startPulse((ink.ax + ink.bx) / 2, (ink.ay + ink.by) / 2, 1);
    ringRim(0.022);
    if (ink.strands < MAX_STRANDS) {
      for (let s = 1; s < MAX_STRANDS; s++) {
        for (let i = 0; i < INK_POINTS; i++) {
          inkX[s * INK_POINTS + i] = inkX[i];
          inkY[s * INK_POINTS + i] = inkY[i];
        }
      }
      ink.strands = MAX_STRANDS;
      ink.parting = true;
      ink.part = 0;
    } else {
      for (let i = 0; i < 4; i++) dropCrumbs(restX(0, i / 3), restY(0, i / 3), 6, 0.16);
    }
  }

  function partPigments(dt) {
    if (!ink.parting) return;
    const before = smooth(0, 1, ink.part);
    ink.part = Math.min(1, ink.part + dt / 2.4);
    const step = smooth(0, 1, ink.part) - before;
    for (let s = 1; s < MAX_STRANDS; s++) {
      const shift = strandShift[s] * step;
      strandOffset[s] += shift;
      for (let i = 0; i < INK_POINTS; i++) {
        inkX[s * INK_POINTS + i] -= ink.dy * shift;
        inkY[s * INK_POINTS + i] += ink.dx * shift;
      }
    }
    ink.dirty = true;
    drawStain();
    if (ink.part >= 1) ink.parting = false;
  }

  // Ink never moves by itself. After a long quiet spell a badly tangled line thins away and one
  // boat swims back along the old stain, drawing a new one behind it. — Claude Opus 5.6
  function tendInk(dt) {
    partPigments(dt);
    const inkBoat = boats[0];
    if (ink.phase === RESTING) {
      if (ink.fade < 1) {
        ink.fade = Math.min(1, ink.fade + dt * 0.8);
        ink.dirty = true;
      }
      if (hand.quiet > 13 && ink.away > 0.3 && !ink.parting && slice.state === WHOLE) ink.phase = FADING;
    } else if (ink.phase === FADING) {
      ink.fade = Math.max(0, ink.fade - dt / 4);
      ink.dirty = true;
      if (hand.quiet === 0 && ink.fade > 0.35) ink.phase = RESTING;
      else if (ink.fade <= 0) ink.phase = CALLING;
    } else if (ink.phase === CALLING) {
      const dx = ink.ax + ink.dx * 0.40 - inkBoat.x;
      const dy = ink.ay + ink.dy * 0.40 - inkBoat.y;
      const distance = Math.hypot(dx, dy);
      const step = Math.min(distance, 0.55 * dt);
      if (distance > 1e-4) {
        inkBoat.x += (dx / distance) * step;
        inkBoat.y += (dy / distance) * step;
      }
      const home = Math.atan2(ink.dy, ink.dx);
      const want = distance > 0.35 ? Math.atan2(dy, dx) : home;
      inkBoat.angle += clamp(wrapAngle(want - inkBoat.angle), -2.4 * dt, 2.4 * dt);
      if (distance < 0.03 && Math.abs(wrapAngle(home - inkBoat.angle)) < 0.06) {
        ink.phase = LAYING;
        ink.laid = 0;
        ink.laidTo = 0;
        ink.fade = 1;
        ink.wound = 0;
        ink.away = 0;
      }
    } else {
      ink.laid = Math.min(1, ink.laid + dt / 6.5);
      const laidTo = Math.min(INK_POINTS, Math.floor(ink.laid * INK_POINTS));
      layInk(ink.laidTo, laidTo);
      ink.laidTo = laidTo;
      inkBoat.x = ink.ax + (ink.bx - ink.ax) * ink.laid + ink.dx * 0.40;
      inkBoat.y = ink.ay + (ink.by - ink.ay) * ink.laid + ink.dy * 0.40;
      inkBoat.angle = Math.atan2(ink.dy, ink.dx);
      if (ink.laid >= 1) {
        ink.phase = RESTING;
        ink.laidTo = INK_POINTS;
      }
    }
    if (ink.gleam > -1) {
      ink.gleam += dt * 0.85;
      if (ink.gleam > 1.2) ink.gleam = -1;
    }
    uGleam.value = ink.gleam;
    // The line grows clearer as it nears home, which rewards turning back before anyone knows why.
    // — Claude Opus 5.6
    const hope = ink.wound > 0.25 ? smooth(0.10, 0.85, 1 - ink.away / ink.wound) : 0;
    uHope.value += (hope - uHope.value) * ease(7, dt);
    if (ink.dirty) weaveInk();
  }

  // ---------------------------------------------------------------- motes and green food

  // Fine specks make the whole flow visible at once, so even a small hover is seen to move the
  // water and not just the thing under the hand. — Claude Opus 5.6
  const motes = {
    x: new Float64Array(MOTE_COUNT), y: new Float64Array(MOTE_COUNT), z: new Float32Array(MOTE_COUNT),
    size: new Float32Array(MOTE_COUNT), pull: new Float32Array(MOTE_COUNT), dirty: true,
  };
  for (let i = 0; i < MOTE_COUNT; i++) {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      x = between(-HOME_A, HOME_A);
      y = between(-HOME_B, HOME_B);
      if (dropDepth(x, y) < -0.08) break;
    }
    const z = between(-2.8, 1.5);
    motes.x[i] = x;
    motes.y[i] = y;
    motes.z[i] = z;
    motes.size[i] = between(0.007, 0.017);
    motes.pull[i] = depthPull(z);
    const tint = pick([[0.36, 0.26, 0.16], [0.20, 0.34, 0.24], [0.44, 0.20, 0.30], [0.22, 0.28, 0.46]]);
    setLook(moteMesh, i, tint, between(0.55, 0.95), 0, 0, 0, 0);
  }

  function drawMotes() {
    if (!motes.dirty) return;
    motes.dirty = false;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const s = motes.size[i];
      setBody(moteMesh, i, motes.x[i], motes.y[i], motes.z[i], i, 0, 0, s, s * 0.8, s);
    }
    showInstances(moteMesh, MOTE_COUNT);
  }

  const food = {
    x: new Float64Array(FOOD_CAP), y: new Float64Array(FOOD_CAP), z: new Float32Array(FOOD_CAP),
    vx: new Float32Array(FOOD_CAP), vy: new Float32Array(FOOD_CAP), size: new Float32Array(FOOD_CAP),
    age: new Float32Array(FOOD_CAP), shade: new Float32Array(FOOD_CAP), alive: new Uint8Array(FOOD_CAP),
    next: 0, count: 0,
  };

  // The jet of a puff spreads and is stopped by the water within half a second. — Claude Opus 5.6
  function dropCrumbs(x, y, count, spreadTo) {
    for (let n = 0; n < count; n++) {
      let slot = food.next;
      for (let look = 0; look < FOOD_CAP; look++) {
        const at = (food.next + look) % FOOD_CAP;
        if (!food.alive[at]) {
          slot = at;
          break;
        }
      }
      food.next = (slot + 1) % FOOD_CAP;
      const angle = random() * TAU;
      const reach = Math.sqrt(random());
      food.x[slot] = x + Math.cos(angle) * reach * 0.05;
      food.y[slot] = y + Math.sin(angle) * reach * 0.05;
      food.z[slot] = between(-0.25, 0.35);
      food.vx[slot] = Math.cos(angle) * reach * spreadTo * 6.5;
      food.vy[slot] = Math.sin(angle) * reach * spreadTo * 6.5;
      food.size[slot] = between(0.017, 0.036);
      food.shade[slot] = between(0.7, 1.35);
      food.age[slot] = 0;
      food.alive[slot] = 1;
    }
  }

  const crumbTint = [0, 0, 0];
  function updateFood(dt) {
    const slow = Math.exp(-6.5 * dt);
    let shown = 0;
    for (let i = 0; i < FOOD_CAP; i++) {
      if (!food.alive[i]) continue;
      food.age[i] += dt;
      const speed = Math.abs(food.vx[i]) + Math.abs(food.vy[i]);
      if (speed > 0.002) {
        food.x[i] += (food.vx[i] * (1 - slow)) / 6.5;
        food.y[i] += (food.vy[i] * (1 - slow)) / 6.5;
        food.vx[i] *= slow;
        food.vy[i] *= slow;
        keepInside(food.x[i], food.y[i], 0.06);
        food.x[i] = spot.x;
        food.y[i] = spot.y;
      }
      const s = food.size[i] * (0.55 + 0.45 * smooth(0, 0.3, food.age[i]));
      for (let c = 0; c < 3; c++) crumbTint[c] = Math.min(0.95, GREEN[c] * food.shade[i]);
      setBody(foodMesh, shown, food.x[i], food.y[i], food.z[i], i * 2.4, 0, 0, s * 1.15, s, s);
      setLook(foodMesh, shown, crumbTint, 1, 0, 0, 0, 0);
      shown++;
    }
    food.count = shown;
    showInstances(foodMesh, shown);
  }

  // ---------------------------------------------------------------- grazers

  const grazers = Array.from({ length: GRAZER_CAP }, () => ({
    alive: false, x: 0, y: 0, z: 0, angle: 0, roll: 0, size: 1, pace: 0.2, phase: 0, belly: 0,
    meals: 0, target: -1, think: 0, whim: 0, pull: 1, tint: [0, 0, 0],
  }));
  const herd = { count: 0 };

  function addGrazer(x, y, tint, size) {
    for (const g of grazers) {
      if (g.alive) continue;
      g.alive = true;
      g.x = x;
      g.y = y;
      g.z = between(-0.35, 0.35);
      g.pull = depthPull(g.z);
      g.angle = random() * TAU;
      g.roll = random() * TAU;
      g.size = size;
      g.pace = between(0.16, 0.27);
      g.phase = random() * TAU;
      g.belly = 0;
      g.meals = 0;
      g.target = -1;
      g.think = random() * 0.4;
      g.whim = 0;
      for (let c = 0; c < 3; c++) g.tint[c] = tint[c];
      return g;
    }
    return null;
  }

  // Stir a loop and a colony folds up like a flower. Each petal can leave as a
  // real swimmer, feeding and dividing in the same water as the original herd.
  // The spin and size of the stir give each colony its own colour and shape.
  // — GPT-6.3 Astra
  const rosettes = Array.from({ length: 3 }, () => ({
    alive: false, x: 0, y: 0, age: 0, phase: 0, spin: 1, radius: 0, petals: 0,
  }));
  const swirl = { drawing: false, x: 0, y: 0, oldX: 0, oldY: 0, area: 0, mx: 0, my: 0, length: 0 };
  const honey = [0.99, 0.42, 0.025];
  const petalColour = (flower, i) => flower.spin > 0 ? (i % 2 ? TEAL : COBALT) : (i % 2 ? VERMILION : MAGENTA);

  function watchSwirl(frame) {
    if (frame.pressed) {
      swirl.drawing = hand.inside && slice.state === WHOLE;
      swirl.x = hand.x;
      swirl.y = hand.y;
      swirl.area = swirl.mx = swirl.my = swirl.oldX = swirl.oldY = swirl.length = 0;
    }
    if (!hand.inside || slice.state !== WHOLE || !(frame.down || frame.released)) swirl.drawing = false;
    if (!swirl.drawing || frame.pressed || hand.travel < 1e-5) return;
    // Integrate signed area about the first point. A straight cut and a stir
    // followed by its exact reverse enclose nothing. No pointer samples are saved.
    const x = hand.x - swirl.x, y = hand.y - swirl.y;
    const cross = swirl.oldX * y - swirl.oldY * x;
    swirl.area += cross;
    swirl.mx += (swirl.oldX + x) * cross;
    swirl.my += (swirl.oldY + y) * cross;
    swirl.oldX = x;
    swirl.oldY = y;
    swirl.length += hand.travel;
    const gap = Math.hypot(x, y);
    if (Math.abs(swirl.area) < 0.16 || gap > swirl.length * 0.24 ||
        TAU * Math.abs(swirl.area) < 0.45 * (swirl.length + gap) ** 2) return;
    const cx = swirl.x + swirl.mx / (3 * swirl.area), cy = swirl.y + swirl.my / (3 * swirl.area);
    if (dropDepth(cx, cy) > -0.18) return;
    swirl.drawing = false;
    // A second turn can wind up an existing flower, without stacking copies.
    let flower = rosettes.find(r => r.alive && Math.hypot(cx - r.x, cy - r.y) < 0.44);
    if (!flower) flower = rosettes.find(r => !r.alive) ?? rosettes.reduce((a, b) => a.age > b.age ? a : b);
    const nearby = flower.alive && Math.hypot(cx - flower.x, cy - flower.y) < 0.44;
    const size = Math.sqrt(Math.abs(swirl.area) / TAU);
    flower.petals = clamp(Math.round(4 + size * 3) + (nearby ? 2 : 0), 5, 8);
    flower.radius = clamp(size * 0.48, 0.18, 0.35);
    flower.age = 0;
    flower.spin = Math.sign(swirl.area);
    flower.phase = Math.atan2(hand.y - cy, hand.x - cx);
    flower.alive = true;
    flower.x = cx;
    flower.y = cy;
    startPulse(cx, cy, 0.65);
    ringRim(0.014);
  }

  function openRosette() {
    for (const flower of rosettes) {
      if (!flower.alive || !sameWater(hand.x, hand.y, flower.x, flower.y) ||
          Math.hypot(hand.x - flower.x, hand.y - flower.y) > flower.radius + 0.15) continue;
      flower.alive = false;
      for (let i = 0; i < flower.petals; i++) {
        const angle = flower.phase + TAU * i / flower.petals;
        keepInside(flower.x + Math.cos(angle) * flower.radius, flower.y + Math.sin(angle) * flower.radius, 0.12);
        const swimmer = addGrazer(spot.x, spot.y, petalColour(flower, i), 1.1);
        if (swimmer) {
          swimmer.angle = angle;
          swimmer.think = 1.3;
          swimmer.pace = 0.46;
        } else dropCrumbs(spot.x, spot.y, 4, 0.28);
      }
      startPulse(flower.x, flower.y, 1);
      ringRim(0.026);
      return true;
    }
    return false;
  }

  function drawRosettes(frame, dt) {
    let shown = 0;
    if (frame.down && swirl.drawing && Math.abs(swirl.area) > 0.055) {
      // Three tiny buds at the start of the stroke invite a return to it.
      for (let i = 0; i < 3; i++) {
        const angle = TAU * i / 3 + uTime.value;
        setBody(rosetteMesh, shown, swirl.x + 0.08 * Math.cos(angle), swirl.y + 0.08 * Math.sin(angle),
          0.38, angle, 0, 0, 0.064, 0.08, 0.08);
        setLook(rosetteMesh, shown++, honey, 0.88, 0, 0, 0, 0);
      }
    }
    for (const flower of rosettes) {
      if (!flower.alive) continue;
      flower.age += dt;
      if (flower.age > 30) { flower.alive = false; continue; }
      if (stroke.steps) {
        carry(flower.x, flower.y, 0.15);
        flower.x = carried.x;
        flower.y = carried.y;
      }
      keepInside(flower.x, flower.y, flower.radius + 0.14);
      flower.x = spot.x;
      flower.y = spot.y;
      const hover = 1 - smooth(flower.radius, flower.radius + 0.4, Math.hypot(hand.x - flower.x, hand.y - flower.y));
      const open = smooth(0, 0.65, flower.age);
      const alpha = 1 - smooth(26, 30, flower.age);
      flower.phase += flower.spin * dt * (0.38 + 3 * (1 - open) + hover * 0.44);
      const breath = 1 + 0.07 * Math.sin(flower.age * 4) + 0.16 * hover;
      const core = flower.radius * 0.42 * breath;
      setBody(rosetteMesh, shown, flower.x, flower.y, 0.38, flower.phase, 0, 0, core, core * 2.5, core * 2.5);
      setLook(rosetteMesh, shown++, honey, alpha, 0, 0, 0, 0);
      for (let i = 0; i < flower.petals; i++) {
        const angle = flower.phase + TAU * i / flower.petals;
        const radius = flower.radius * breath * (0.18 + 0.67 * open);
        const length = radius * 0.62;
        setBody(rosetteMesh, shown, flower.x + Math.cos(angle) * radius, flower.y + Math.sin(angle) * radius,
          0.32, angle + flower.spin * 0.33, 0.26 * Math.sin(angle * 2), flower.age, length, length * 1.45, length);
        setLook(rosetteMesh, shown++, petalColour(flower, i), alpha, 0, 0, 0, 0);
      }
    }
    if (shown || rosetteMesh.count) showInstances(rosetteMesh, shown);
  }

  function nearestCrumb(g) {
    let best = 2.4 * 2.4;
    let found = -1;
    for (let i = 0; i < FOOD_CAP; i++) {
      if (!food.alive[i]) continue;
      const dx = food.x[i] - g.x;
      const dy = food.y[i] - g.y;
      const d = dx * dx + dy * dy;
      if (d < best && sameWater(food.x[i], food.y[i], g.x, g.y)) {
        best = d;
        found = i;
      }
    }
    return found;
  }

  function updateGrazers(dt) {
    let living = 0;
    for (const g of grazers) if (g.alive) living++;
    herd.count = living;
    let shown = 0;
    for (const g of grazers) {
      if (!g.alive) continue;
      g.think -= dt;
      if (g.think <= 0) {
        g.think = between(0.25, 0.55);
        g.target = nearestCrumb(g);
        g.whim = between(-1.2, 1.2);
      }
      let want = g.angle + g.whim * 0.5;
      let hurry = 0.42;
      const at = g.target;
      if (at >= 0 && food.alive[at]) {
        const dx = food.x[at] - g.x;
        const dy = food.y[at] - g.y;
        want = Math.atan2(dy, dx);
        hurry = 1.15;
        if (dx * dx + dy * dy < 0.0049) {
          food.alive[at] = 0;
          g.target = -1;
          g.think = 0.05;
          g.belly = Math.min(1, g.belly + 0.6);
          g.meals++;
          if (drop.apart > 0.5) {
            const strain = strains[strainPair][sideOf(g.x, g.y)];
            for (let c = 0; c < 3; c++) g.tint[c] += (strain[c] - g.tint[c]) * 0.4;
          }
          if (g.meals >= (living < 16 ? 2 : 4) && living < GRAZER_CAP) {
            const twin = addGrazer(g.x, g.y, g.tint, 0.62);
            if (twin) {
              twin.angle = g.angle + 2.4;
              g.meals = 0;
              g.size = 0.72;
              living++;
            }
          }
        }
      } else g.target = -1;
      const depth = dropDepth(g.x, g.y);
      if (depth > -0.24) {
        findRim(g.x, g.y);
        want = Math.atan2(-rim.y, -rim.x) + g.whim * 0.7;
      }
      g.angle += clamp(wrapAngle(want - g.angle), -3.4 * dt, 3.4 * dt);
      g.phase = (g.phase + dt * 4.6) % (TAU * 10);
      const pace = g.pace * hurry * (0.72 + 0.28 * Math.sin(g.phase));
      g.x += Math.cos(g.angle) * pace * dt;
      g.y += Math.sin(g.angle) * pace * dt;
      if (depth > -0.12) {
        keepInside(g.x, g.y, 0.09);
        g.x = spot.x;
        g.y = spot.y;
      }
      g.roll += dt * 1.7 * hurry;
      g.size += (1 - g.size) * ease(0.35, dt);
      g.belly = Math.max(0, g.belly - dt * 0.035);
      if (drop.apart > 0.5) {
        const strain = strains[strainPair][sideOf(g.x, g.y)];
        const drift = ease(0.07, dt);
        for (let c = 0; c < 3; c++) g.tint[c] += (strain[c] - g.tint[c]) * drift;
      }
      const long = 0.092 * g.size * (1 + 0.05 * Math.sin(g.phase * 1.0));
      const wide = 0.092 * g.size * (0.94 + 0.22 * g.belly);
      setBody(grazerMesh, shown, g.x, g.y, g.z, g.angle, 0.12 * Math.sin(g.phase * 0.4), 0.5 * Math.sin(g.roll), long, wide, wide);
      setLook(grazerMesh, shown, g.tint, 1, 0, 0, 0, g.belly);
      shown++;
    }
    showInstances(grazerMesh, shown);
  }

  // ---------------------------------------------------------------- whiskered balls

  const balls = [];
  const addBall = (layer, x, y, z, r, base, tint) => {
    balls.push({
      layer, x, y, z, r, base, tint, pull: depthPull(z), angle: random() * TAU, pitch: between(-0.7, 0.7),
      roll: random() * TAU, spin: between(0.28, 0.55) * (random() < 0.5 ? -1 : 1), turn: between(-0.06, 0.06),
      heading: random() * TAU, flowX: 0, flowY: 0, bendX: 0, bendY: 0,
    });
  };
  addBall('mid', 0.02, 0.76, -0.45, 0.24, 0.24, EMERALD);
  addBall('mid', 2.95, 0.98, -0.35, 0.25, 0.25, MAGENTA);
  addBall('mid', 0.72, -0.58, 0.35, 0.20, 0.20, COBALT);
  addBall('mid', -3.30, 0.74, -0.25, 0.24, 0.24, COBALT);
  addBall('mid', -1.05, -1.28, 0.20, 0.25, 0.25, EMERALD);
  addBall('far', -2.75, -1.02, -3.1, 0.42, 0.42, TEAL);
  addBall('far', 0.32, 1.22, -2.5, 0.34, 0.34, VIOLET);
  addBall('far', 1.62, -0.42, -3.6, 0.50, 0.50, MAGENTA);
  addBall('far', 3.42, 0.12, -2.8, 0.40, 0.40, EMERALD);
  addBall('front', -3.62, -1.20, 2.6, 0.30, 0.30, VIOLET);

  // Tapping a ball lets its daughters out. They grow to full size over the visit. — Claude Opus 5.6
  function openBall(ball) {
    let room = -5;
    for (const b of balls) if (b.layer === 'mid') room++;
    const free = Math.min(2, 4 - room);
    for (let i = 0; i < free; i++) {
      const angle = random() * TAU;
      addBall('mid', ball.x + Math.cos(angle) * ball.r * 0.8, ball.y + Math.sin(angle) * ball.r * 0.8,
        ball.z + between(-0.12, 0.12), ball.r * 0.36, between(0.17, 0.24), ball.tint);
    }
    ball.r *= free > 0 ? 0.74 : 0.90;
    ball.spin *= -1;
    dropCrumbs(ball.x, ball.y, 6, 0.3);
  }

  const shown = { far: 0, mid: 0, front: 0 };
  function updateBalls(dt) {
    shown.far = shown.mid = shown.front = 0;
    const settle = ease(20, dt);
    for (const b of balls) {
      b.r += (b.base - b.r) * ease(0.10, dt);
      b.roll += b.spin * dt;
      b.angle += b.turn * dt;
      b.heading += b.turn * dt * 2;
      b.x += Math.cos(b.heading) * 0.028 * dt;
      b.y += Math.sin(b.heading) * 0.028 * dt;
      keepInside(b.x, b.y, b.r * 1.05);
      b.x = spot.x;
      b.y = spot.y;
      if (spot.touched) b.heading = Math.atan2(-rim.y, -rim.x) + between(-0.8, 0.8);
      const limit = b.r * 0.5;
      b.bendX += (clamp(-b.flowX * 0.16, -limit, limit) - b.bendX) * settle;
      b.bendY += (clamp(-b.flowY * 0.16, -limit, limit) - b.bendY) * settle;
      const mesh = ballMeshes[b.layer];
      const at = shown[b.layer]++;
      setBody(mesh, at, b.x, b.y, b.z, b.angle, b.pitch, b.roll, b.r, b.r, b.r);
      setLook(mesh, at, b.tint, 1, b.bendX, b.bendY, 0, 0);
    }
    showInstances(ballMeshes.far, shown.far);
    showInstances(ballMeshes.mid, shown.mid);
    showInstances(ballMeshes.front, shown.front);
  }

  // ---------------------------------------------------------------- glass boats

  const boats = [];
  const addBoat = (layer, x, y, z, long, angle, tint) => {
    boats.push({
      layer, x, y, z, long, angle, tint, pull: depthPull(z), way: random() < 0.5 ? -1 : 1, glide: 0,
      timer: between(4, 10), phase: random() * TAU,
    });
  };
  addBoat('mid', -2.85, -0.98, 0.10, 0.44, 0.42, INDIGO);
  addBoat('mid', 0.88, 1.02, 0.05, 0.47, -0.24, EMERALD);
  addBoat('mid', 0.94, -1.12, 0.15, 0.50, 0.22, MAGENTA);
  addBoat('mid', 2.62, -0.42, -0.35, 0.42, 1.05, COBALT);
  addBoat('mid', -1.72, 1.16, -0.45, 0.42, 0.10, TEAL);
  addBoat('mid', 1.52, -0.10, 0.40, 0.31, -0.95, VIOLET);
  addBoat('far', -3.35, 0.10, -2.4, 0.66, 1.25, MAGENTA);
  addBoat('far', -0.95, 0.30, -3.8, 0.78, -0.55, COBALT);
  addBoat('far', 0.95, 0.52, -2.2, 0.52, 0.85, TEAL);
  addBoat('far', 2.35, 0.72, -4.2, 0.80, 0.15, EMERALD);
  addBoat('far', -1.60, -0.72, -2.9, 0.60, 0.20, VIOLET);
  addBoat('front', 3.30, 1.28, 2.3, 0.44, -0.62, COBALT);

  function updateBoats(dt) {
    shown.far = shown.mid = shown.front = 0;
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      const working = i === 0 && (ink.phase === CALLING || ink.phase === LAYING);
      b.phase += dt * 0.4;
      if (!working) {
        b.timer -= dt;
        if (b.timer <= 0) {
          b.way = -b.way;
          b.timer = between(6, 13);
        }
        b.glide += (b.way - b.glide) * ease(0.8, dt);
        const c = Math.cos(b.angle);
        const s = Math.sin(b.angle);
        b.x += c * b.glide * 0.085 * dt;
        b.y += s * b.glide * 0.085 * dt;
        b.angle += Math.sin(b.phase * 0.7) * 0.045 * dt;
        if (dropDepth(b.x, b.y) > -(b.long * 0.55 + 0.10)) {
          findRim(b.x, b.y);
          const outward = c * rim.x + s * rim.y;
          if (outward * b.way > 0) {
            b.way = -b.way;
            b.timer = between(6, 10);
          }
          keepInside(b.x, b.y, 0.17 + b.long * 0.12);
          b.x = spot.x;
          b.y = spot.y;
        }
      }
      const mesh = boatMeshes[b.layer];
      const at = shown[b.layer]++;
      setBody(mesh, at, b.x, b.y, b.z, b.angle, 0.13 * Math.sin(b.phase * 0.8), 0.34 * Math.sin(b.phase), b.long, b.long, b.long * 0.62);
      setLook(mesh, at, b.tint, 1, 0, 0, 0, 0);
    }
    showInstances(boatMeshes.far, shown.far);
    showInstances(boatMeshes.mid, shown.mid);
    showInstances(boatMeshes.front, shown.front);
  }

  // ---------------------------------------------------------------- living chains

  const cells = {
    x: new Float64Array(CELL_COUNT), y: new Float64Array(CELL_COUNT), z: new Float32Array(CELL_COUNT),
    angle: new Float32Array(CELL_COUNT), a: new Int16Array(CELL_COUNT).fill(-1), b: new Int16Array(CELL_COUNT).fill(-1),
    tug: new Float32Array(CELL_COUNT), rest: new Float32Array(CELL_COUNT), flash: new Float32Array(CELL_COUNT),
    tint: [], unrest: 3, bud: 2, dirty: true,
  };
  const linkCells = (i, j) => {
    if (cells.a[i] < 0) cells.a[i] = j;
    else cells.b[i] = j;
    if (cells.a[j] < 0) cells.a[j] = i;
    else cells.b[j] = i;
  };
  const unlinkCells = (i, j) => {
    if (cells.a[i] === j) cells.a[i] = -1;
    else if (cells.b[i] === j) cells.b[i] = -1;
    if (cells.a[j] === i) cells.a[j] = -1;
    else if (cells.b[j] === i) cells.b[j] = -1;
  };
  {
    const plans = [
      [-0.35, 1.36, -0.10, 16, -0.012, COBALT], [-3.55, -0.30, -1.05, 12, 0.10, EMERALD],
      [1.55, -1.26, 0.22, 14, 0.045, COBALT], [-1.25, 0.50, 0.95, 7, -0.16, VIOLET], [2.05, 1.18, -0.35, 9, 0.10, TEAL],
    ];
    let at = 0;
    for (const [x0, y0, turn0, count, bend, tint] of plans) {
      let x = x0;
      let y = y0;
      let turn = turn0;
      const z = between(-0.3, 0.25);
      for (let i = 0; i < count && at < CELL_COUNT; i++, at++) {
        cells.x[at] = x;
        cells.y[at] = y;
        cells.z[at] = z;
        cells.angle[at] = turn;
        cells.tint.push(tint);
        if (i > 0) linkCells(at - 1, at);
        turn += bend;
        x += Math.cos(turn) * CELL_GAP;
        y += Math.sin(turn) * CELL_GAP;
      }
    }
  }

  function snapChain(i, j) {
    unlinkCells(i, j);
    cells.tug[i] = 0;
    cells.tug[j] = 0;
    cells.rest[i] = 1.6;
    cells.rest[j] = 1.6;
    cells.flash[i] = 1;
    cells.flash[j] = 1;
    cells.unrest = 3;
    dropCrumbs((cells.x[i] + cells.x[j]) / 2, (cells.y[i] + cells.y[j]) / 2, 3, 0.10);
  }

  const chainsClosely = (from, to) => {
    for (let way = 0; way < 2; way++) {
      let previous = from;
      let at = way ? cells.b[from] : cells.a[from];
      for (let step = 0; step < 6 && at >= 0; step++) {
        if (at === to) return true;
        const next = cells.a[at] === previous ? cells.b[at] : cells.a[at];
        previous = at;
        at = next;
      }
    }
    return false;
  };

  // Stretch adds up only while the water is moving fast, so a gentle stir bends a chain and a
  // rough one breaks it. Loose ends that are pushed together join, even into a ring. — Claude Opus 5.6
  function updateChains(dt) {
    const calm = Math.exp(-3.5 * dt);
    let lit = false;
    for (let i = 0; i < CELL_COUNT; i++) {
      cells.rest[i] = Math.max(0, cells.rest[i] - dt);
      cells.tug[i] *= calm;
      if (cells.flash[i] > 0) {
        cells.flash[i] = Math.max(0, cells.flash[i] - dt * 1.8);
        lit = true;
      }
    }
    if (cells.unrest > 0) {
      cells.unrest--;
      for (let i = 0; i < CELL_COUNT; i++) {
        for (let slot = 0; slot < 2; slot++) {
          const j = slot ? cells.b[i] : cells.a[i];
          if (j <= i) continue;
          const over = Math.hypot(cells.x[j] - cells.x[i], cells.y[j] - cells.y[i]) / CELL_GAP - 1.05;
          if (over > 0) {
            cells.tug[i] += over;
            cells.tug[j] += over;
          }
          const severed = drop.apart > 0.5 && sideOf(cells.x[i], cells.y[i]) !== sideOf(cells.x[j], cells.y[j]);
          if (cells.tug[i] + cells.tug[j] > 0.72 || severed) snapChain(i, j);
        }
      }
      for (let pass = 0; pass < 12; pass++) {
        for (let i = 0; i < CELL_COUNT; i++) {
          for (let slot = 0; slot < 2; slot++) {
            const j = slot ? cells.b[i] : cells.a[i];
            if (j <= i) continue;
            const dx = cells.x[j] - cells.x[i];
            const dy = cells.y[j] - cells.y[i];
            const d = Math.max(Math.hypot(dx, dy), 1e-4);
            const share = ((d - CELL_GAP) / d) * 0.5;
            cells.x[i] += dx * share;
            cells.y[i] += dy * share;
            cells.x[j] -= dx * share;
            cells.y[j] -= dy * share;
          }
          const a = cells.a[i];
          const b = cells.b[i];
          if (a < 0 || b < 0) continue;
          const dx = cells.x[b] - cells.x[a];
          const dy = cells.y[b] - cells.y[a];
          const d = Math.max(Math.hypot(dx, dy), 1e-4);
          if (d >= CELL_GAP * 1.82) continue;
          const share = ((d - CELL_GAP * 1.82) / d) * 0.22;
          cells.x[a] += dx * share;
          cells.y[a] += dy * share;
          cells.x[b] -= dx * share;
          cells.y[b] -= dy * share;
        }
      }
      for (let i = 0; i < CELL_COUNT; i++) {
        if (dropDepth(cells.x[i], cells.y[i]) > -0.08) {
          keepInside(cells.x[i], cells.y[i], 0.08);
          cells.x[i] = spot.x;
          cells.y[i] = spot.y;
        }
      }
      cells.dirty = true;
    }
    for (let i = 0; i < CELL_COUNT; i++) {
      if (cells.rest[i] > 0 || (cells.a[i] >= 0 && cells.b[i] >= 0)) continue;
      for (let j = i + 1; j < CELL_COUNT; j++) {
        if (cells.rest[j] > 0 || (cells.a[j] >= 0 && cells.b[j] >= 0)) continue;
        const dx = cells.x[j] - cells.x[i];
        const dy = cells.y[j] - cells.y[i];
        if (dx * dx + dy * dy > 0.0529 || !sameWater(cells.x[i], cells.y[i], cells.x[j], cells.y[j]) || chainsClosely(i, j)) continue;
        linkCells(i, j);
        cells.flash[i] = 1;
        cells.flash[j] = 1;
        cells.unrest = 3;
        break;
      }
    }
    // Sunlight keeps the chains growing: when the green runs low they shed a little more, so the
    // whole food web can run for ever without being reset. — Claude Opus 5.6
    cells.bud -= dt;
    if (cells.bud <= 0) {
      cells.bud = 2.1;
      if (food.count < 12) {
        const i = Math.min(CELL_COUNT - 1, Math.floor(random() * CELL_COUNT));
        dropCrumbs(cells.x[i], cells.y[i], 3, 0.16);
        cells.flash[i] = 0.6;
      }
    }
    if (!cells.dirty && !lit) return;
    cells.dirty = false;
    for (let i = 0; i < CELL_COUNT; i++) {
      const a = cells.a[i];
      const b = cells.b[i];
      const from = a >= 0 ? a : i;
      const to = b >= 0 ? b : i;
      if (from !== to) {
        let turn = Math.atan2(cells.y[to] - cells.y[from], cells.x[to] - cells.x[from]);
        if (Math.cos(turn - cells.angle[i]) < 0) turn += Math.PI;
        cells.angle[i] = turn;
      }
      const plump = 1 + 0.16 * cells.flash[i];
      setBody(cellMesh, i, cells.x[i], cells.y[i], cells.z[i], cells.angle[i], 0, 0, 0.086, 0.086 * plump, 0.086 * plump);
      setLook(cellMesh, i, cells.tint[i], 1, 0, 0, 0, cells.flash[i]);
    }
    showInstances(cellMesh, CELL_COUNT);
  }

  // ---------------------------------------------------------------- hunters

  const hunters = Array.from({ length: HUNTER_CAP }, () => ({ alive: false, tint: [0, 0, 0], kin: [0, 0, 0] }));
  const meals = Array.from({ length: MEAL_CAP }, () => ({
    alive: false, host: null, x: 0, y: 0, toX: 0, toY: 0, age: 0, size: 1, tint: [0, 0, 0],
  }));

  function wakeHunter(x, y, r, base, tint, kin, full, need) {
    for (const h of hunters) {
      if (h.alive) continue;
      h.alive = true;
      h.seed = false;
      h.x = x;
      h.y = y;
      h.z = between(-0.22, 0.18);
      h.r = r;
      h.base = base;
      h.heading = random() * TAU;
      h.open = 0;
      h.gulp = 0;
      h.gulping = false;
      h.full = full;
      h.need = need;
      h.rest = between(1, 3);
      h.split = 0;
      h.axisX = 1;
      h.axisY = 0;
      h.leaving = 0;
      h.phase = random() * 40;
      h.spin = random() * TAU;
      h.calm = 1;
      h.born = 1;
      h.think = 0;
      h.prey = null;
      for (let c = 0; c < 3; c++) {
        h.tint[c] = tint[c];
        h.kin[c] = kin[c];
      }
      return h;
    }
    return null;
  }

  const keeper = wakeHunter(-2.15, -0.02, 0.64, 0.64, MAGENTA, VERMILION, 3, 5);
  keeper.seed = true;
  keeper.z = 0;
  keeper.heading = 0.25;
  wakeHunter(1.92, 0.40, 0.45, 0.45, COBALT, VIOLET, 1, 4);
  wakeHunter(-0.22, -1.10, 0.38, 0.40, EMERALD, TEAL, 0, 4);

  function nearestGrazer(h) {
    if (herd.count < 9) return null;
    let best = 2.7 * 2.7;
    let found = null;
    for (const g of grazers) {
      if (!g.alive) continue;
      const dx = g.x - h.x;
      const dy = g.y - h.y;
      const d = dx * dx + dy * dy;
      if (d < best && sameWater(g.x, g.y, h.x, h.y)) {
        best = d;
        found = g;
      }
    }
    return found;
  }

  function swallow(h, prey) {
    prey.alive = false;
    let meal = meals[0];
    for (const m of meals) {
      if (!m.alive) {
        meal = m;
        break;
      }
      if (m.age > meal.age) meal = m;
    }
    meal.alive = true;
    meal.host = h;
    meal.x = prey.x - h.x;
    meal.y = prey.y - h.y;
    meal.toX = between(-0.42, 0.42) * h.r;
    meal.toY = between(-0.42, 0.42) * h.r;
    meal.age = 0;
    meal.size = prey.size;
    for (let c = 0; c < 3; c++) meal.tint[c] = prey.tint[c];
    h.gulping = true;
    h.gulp = 0;
    h.full++;
    h.rest = between(2.2, 4.5);
    h.prey = null;
  }

  function hunt(h, dt) {
    h.rest = Math.max(0, h.rest - dt);
    h.think -= dt;
    if (h.think <= 0) {
      h.think = 0.3;
      h.prey = h.rest > 0 ? null : nearestGrazer(h);
    }
    if (h.prey && !h.prey.alive) h.prey = null;
    let want = h.heading + 0.4 * Math.sin(h.phase * 0.43);
    let pace = 0.030;
    let wantOpen = 0;
    const handX = hand.x - h.x;
    const handY = hand.y - h.y;
    const handAway = Math.hypot(handX, handY);
    if (h.prey) {
      const dx = h.prey.x - h.x;
      const dy = h.prey.y - h.y;
      const away = Math.hypot(dx, dy);
      want = Math.atan2(dy, dx);
      pace = away > h.r * 0.8 ? 0.16 : 0.02;
      wantOpen = away < h.r + 0.62 ? 1 : 0.10;
      if (away < h.r * 1.24 && h.open > 0.55 && Math.abs(wrapAngle(want - h.heading)) < 0.7) {
        swallow(h, h.prey);
        return;
      }
    } else if (hand.inside && hand.still > 0.45 && hand.quiet < 25 && handAway < h.r + 1.3 && sameWater(hand.x, hand.y, h.x, h.y)) {
      // An unhurried hand is worth a taste: the nearest hunter turns and opens towards it.
      // — Claude Opus 5.6
      want = Math.atan2(handY, handX);
      wantOpen = 0.55 + 0.15 * Math.sin(h.phase * 3);
      pace = handAway > h.r * 1.15 ? 0.09 : 0;
    }
    h.heading += clamp(wrapAngle(want - h.heading), -1.3 * dt, 1.3 * dt);
    h.open += (wantOpen - h.open) * ease(2.8, dt);
    h.x += Math.cos(h.heading) * pace * dt;
    h.y += Math.sin(h.heading) * pace * dt;
  }

  function beginDivision(h) {
    let living = 0;
    let oldest = null;
    for (const other of hunters) {
      if (!other.alive) continue;
      living++;
      if (other === h || other.seed || other.split > 0 || other.leaving > 0) continue;
      if (!oldest || other.full < oldest.full) oldest = other;
    }
    if (living >= HUNTER_CAP) {
      // A crowded drop makes room for itself: one hunter thins out and becomes a cloud of
      // grazers, which feeds the others. — Claude Opus 5.6
      if (oldest) oldest.leaving = 0.001;
      h.full = h.need - 1;
      return;
    }
    h.full = 0;
    h.split = 0.001;
    h.axisX = -Math.sin(h.heading);
    h.axisY = Math.cos(h.heading);
    if (dropDepth(h.x, h.y) > -h.r * 1.7) {
      findRim(h.x, h.y);
      h.axisX = -rim.y;
      h.axisY = rim.x;
    }
  }

  function finishDivision(h) {
    const reach = 0.79 * h.r;
    const child = wakeHunter(h.x - h.axisX * reach, h.y - h.axisY * reach, reach, between(0.38, 0.46), h.kin, h.tint, 0, 4);
    h.split = 0;
    if (!child) return;
    child.z = h.z;
    child.phase = h.phase;
    child.spin = h.spin;
    child.calm = h.calm;
    child.heading = h.heading + 0.6;
    for (let c = 0; c < 3; c++) child.tint[c] = h.tint[c] * 0.55 + h.kin[c] * 0.45;
    for (const m of meals) {
      if (!m.alive || m.host !== h) continue;
      const along = m.x * h.axisX + m.y * h.axisY;
      const side = along < 0 ? -1 : 1;
      if (side < 0) m.host = child;
      m.x -= side * h.axisX * reach;
      m.y -= side * h.axisY * reach;
      m.toX *= 0.7;
      m.toY *= 0.7;
    }
    h.x += h.axisX * reach;
    h.y += h.axisY * reach;
    h.r = reach;
    h.rest = 3;
  }

  function dissolve(h) {
    h.alive = false;
    for (const m of meals) if (m.host === h) m.alive = false;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU + random();
      addGrazer(h.x + Math.cos(angle) * h.r * 0.5, h.y + Math.sin(angle) * h.r * 0.5, h.tint, 0.6);
    }
    dropCrumbs(h.x, h.y, 10, 0.4);
  }

  function updateHunters(dt) {
    for (const h of hunters) {
      if (!h.alive) continue;
      h.phase += dt * 0.6;
      h.spin += dt * 0.045;
      h.calm += ((h.split > 0 ? 0.15 : 1) - h.calm) * ease(1.3, dt);
      if (h.leaving > 0) {
        h.leaving += dt / 3;
        if (h.leaving >= 1) dissolve(h);
        continue;
      }
      if (h.split > 0) {
        h.split = Math.min(1, h.split + dt / 4.2);
        h.open *= Math.exp(-4 * dt);
        if (h.split >= 1) finishDivision(h);
      } else {
        h.r += (h.base - h.r) * ease(0.10, dt);
        if (h.gulping) {
          // Arms close first, then the closed snout sinks back into the body. — Claude Opus 5.6
          if (h.gulp < 1) h.gulp = Math.min(1, h.gulp + dt / 0.8);
          else {
            h.open -= dt / 0.9;
            if (h.open <= 0) {
              h.open = 0;
              h.gulp = 0;
              h.gulping = false;
              if (h.full >= h.need) beginDivision(h);
            }
          }
        } else hunt(h, dt);
      }
      for (const other of hunters) {
        if (other === h || !other.alive || !sameWater(h.x, h.y, other.x, other.y)) continue;
        const dx = h.x - other.x;
        const dy = h.y - other.y;
        const d = Math.max(Math.hypot(dx, dy), 1e-3);
        const overlap = (h.r + other.r) * 0.98 - d;
        if (overlap <= 0) continue;
        const shove = Math.min(overlap, 0.12 * dt);
        h.x += (dx / d) * shove;
        h.y += (dy / d) * shove;
      }
      keepInside(h.x, h.y, h.r * 0.92);
      h.x = spot.x;
      h.y = spot.y;
    }
    for (const m of meals) {
      if (!m.alive) continue;
      m.age += dt;
      const settle = ease(1.2 * (m.host.gulping ? smooth(0.3, 1, m.host.gulp) : 1), dt);
      m.x += (m.toX - m.x) * settle;
      m.y += (m.toY - m.y) * settle;
      if (m.age > 11) m.alive = false;
    }
  }

  let organCount = 0;
  const addOrgan = (x, y, z, size, tint, presence, kind) => {
    if (size < 0.001 || organCount >= organMesh.instanceMatrix.count) return;
    setBody(organMesh, organCount, x, y, z, 0, 0, 0, size, size, size);
    setLook(organMesh, organCount, tint, presence, 0, 0, 0, kind);
    organCount++;
  };

  const mealTint = [0, 0, 0];
  function drawHunters() {
    let shown = 0;
    organCount = 0;
    for (const h of hunters) {
      if (!h.alive) continue;
      const k = (CAMERA_Z - h.z) / CAMERA_Z;
      const at = shown * 4;
      const presence = 1 - smooth(0, 1, h.leaving);
      const parting = smooth(0, 1, h.split);
      const body = hunterData.aBody.array;
      body[at] = h.x * k;
      body[at + 1] = h.y * k;
      body[at + 2] = h.z;
      body[at + 3] = h.r;
      const mouth = hunterData.aMouth.array;
      const faceX = Math.cos(h.heading);
      const faceY = Math.sin(h.heading);
      mouth[at] = faceX;
      mouth[at + 1] = faceY;
      mouth[at + 2] = h.open;
      mouth[at + 3] = h.gulp;
      const split = hunterData.aSplit.array;
      split[at] = h.axisX;
      split[at + 1] = h.axisY;
      split[at + 2] = h.split;
      split[at + 3] = h.phase;
      const tint = hunterData.aTint.array;
      const kin = hunterData.aKin.array;
      for (let c = 0; c < 3; c++) {
        tint[at + c] = h.tint[c];
        kin[shown * 3 + c] = h.kin[c];
      }
      tint[at + 3] = presence;
      const mood = hunterData.aMood.array;
      mood[at] = h.calm;
      mood[at + 3] = h.spin;
      shown++;

      // Organs give way behind an opening mouth, then travel to both ends of a dividing body.
      // — Claude Opus 5.6
      const back = 0.34 * h.r * h.open * (1 - h.gulp);
      const cx = h.x - faceX * back;
      const cy = h.y - faceY * back;
      const px = h.axisX * 0.79 * h.r * parting;
      const py = h.axisY * 0.79 * h.r * parting;
      if (h.seed) {
        const beat = Math.pow(0.5 + 0.5 * Math.sin(uTime.value * 1.5708), 3);
        const size = 0.092 * (1 + 0.05 * beat);
        setBody(seedMesh, 0, cx + px, cy + py, h.z, 1.05 + 0.18 * Math.sin(h.phase * 0.5), 0.22, h.phase * 0.35, size, size, size);
        setLook(seedMesh, 0, VERMILION, 1, 0, 0, 0, 0);
        addOrgan(cx - px, cy - py, h.z, h.r * 0.20 * parting, h.kin, presence, 0);
      } else {
        addOrgan(cx + px, cy + py, h.z, h.r * 0.24, h.kin, presence, 0);
        if (h.split > 0.03) addOrgan(cx - px, cy - py, h.z, h.r * 0.24, h.kin, presence, 0);
      }
      for (let i = 0; i < 3; i++) {
        const angle = h.phase * 0.17 + i * 2.2;
        const cycle = (h.phase * 0.13 + i * 0.37) % 1;
        const swell = 0.35 + 0.65 * smooth(0, 0.8, cycle) * (1 - smooth(0.9, 1, cycle));
        const side = i % 2 ? -1 : 1;
        const reach = h.r * (0.52 + 0.06 * i);
        addOrgan(
          cx + Math.cos(angle) * reach + px * side,
          cy + Math.sin(angle) * reach + py * side,
          h.z + 0.02, h.r * (0.085 + 0.035 * i) * swell, h.tint, presence, 1,
        );
      }
    }
    for (const m of meals) {
      if (!m.alive) continue;
      const left = 1 - smooth(6, 11, m.age);
      const digest = smooth(1, 6, m.age);
      const presence = left * (1 - smooth(0, 1, m.host.leaving));
      for (let c = 0; c < 3; c++) mealTint[c] = m.tint[c] + (GREEN[c] * 0.7 - m.tint[c]) * digest;
      const x = m.host.x + m.x;
      const y = m.host.y + m.y;
      addOrgan(x, y, m.host.z, 0.092 * smooth(0.4, 1.4, m.age), m.host.tint, presence, 1);
      addOrgan(x, y, m.host.z + 0.02, (0.060 - 0.022 * digest) * m.size, mealTint, presence, 2);
    }
    for (const name of Object.keys(hunterData)) hunterData[name].needsUpdate = true;
    hunterBack.count = shown;
    hunterFront.count = shown;
    showInstances(organMesh, organCount);
    showInstances(seedMesh, 1);
  }

  // Coloured glass throws coloured light. These soft tints on the far wall anchor every jewel in
  // real depth without inventing a floor. — Claude Opus 5.6
  function drawWallLights() {
    const z = -3.4;
    const k = (CAMERA_Z - z) / CAMERA_Z;
    let shown = 0;
    for (const h of hunters) {
      if (!h.alive) continue;
      const long = h.r * 1.32 * (1 + 0.6 * smooth(0, 1, h.split)) * k;
      setBody(wallLights, shown, h.x + 0.20, h.y - 0.25, z, Math.atan2(h.axisY, h.axisX), 0, 0, long, h.r * 1.28 * k, 1);
      setLook(wallLights, shown++, h.tint, 1 - h.leaving, 0, 0, 0, 0);
    }
    for (const b of balls) {
      if (b.layer !== 'mid') continue;
      setBody(wallLights, shown, b.x + 0.13, b.y - 0.17, z, 0, 0, 0, b.r * 1.35 * k, b.r * 1.35 * k, 1);
      setLook(wallLights, shown++, b.tint, 0.8, 0, 0, 0, 0);
    }
    for (const b of boats) {
      if (b.layer !== 'mid') continue;
      setBody(wallLights, shown, b.x + 0.12, b.y - 0.15, z, b.angle, 0, 0, b.long * 1.1 * k, b.long * 0.36 * k, 1);
      setLook(wallLights, shown++, b.tint, 0.85, 0, 0, 0, 0);
    }
    showInstances(wallLights, shown);
  }

  // ---------------------------------------------------------------- first scene

  for (let i = 0; i < 46; i++) {
    const nest = pick([[-0.95, 0.05, 0.55], [0.55, 0.28, 0.6], [2.6, 0.2, 0.7], [-2.6, 0.9, 0.5], [0.2, -0.85, 0.9]]);
    addGrazer(nest[0] + between(-1, 1) * nest[2], nest[1] + between(-1, 1) * nest[2] * 0.75,
      pick([MAGENTA, COBALT, TEAL, VIOLET, VERMILION]), between(0.75, 1));
  }
  dropCrumbs(-1.02, -0.12, 14, 0.24);
  dropCrumbs(1.05, 0.66, 11, 0.22);

  function settleLife(sx, sy) {
    for (const list of [balls, boats, hunters, grazers]) {
      for (const one of list) {
        if (one.alive === false) continue;
        one.x *= sx;
        one.y *= sy;
      }
    }
    for (const list of [motes, food, cells]) {
      for (let i = 0; i < list.x.length; i++) {
        list.x[i] *= sx;
        list.y[i] *= sy;
      }
    }
    cells.unrest = 24;
    ink.ax *= sx;
    ink.bx *= sx;
    ink.ay *= sy;
    ink.by *= sy;
    measureInk();
    layInk(0, INK_POINTS);
    drawStain();
  }

  // ---------------------------------------------------------------- the hand meets the life

  function carryLife(dt) {
    const rate = 1 / Math.max(dt, 0.008);
    carryInk();
    noticeReturn();
    for (let i = 0; i < MOTE_COUNT; i++) {
      carry(motes.x[i], motes.y[i], motes.pull[i]);
      motes.x[i] = carried.x;
      motes.y[i] = carried.y;
    }
    motes.dirty = true;
    for (let i = 0; i < FOOD_CAP; i++) {
      if (!food.alive[i]) continue;
      carry(food.x[i], food.y[i], 1);
      food.x[i] = carried.x;
      food.y[i] = carried.y;
    }
    for (const g of grazers) {
      if (!g.alive) continue;
      const noseX = g.x + Math.cos(g.angle) * 0.08;
      const noseY = g.y + Math.sin(g.angle) * 0.08;
      carry(g.x, g.y, g.pull);
      g.x = carried.x;
      g.y = carried.y;
      carry(noseX, noseY, g.pull);
      g.angle = Math.atan2(carried.y - g.y, carried.x - g.x);
    }
    for (const b of balls) {
      const fromX = b.x;
      const fromY = b.y;
      carry(b.x + b.r, b.y, b.pull);
      const edgeY = carried.y;
      carry(b.x, b.y, b.pull);
      b.x = carried.x;
      b.y = carried.y;
      b.angle += clamp((edgeY - b.y) / b.r, -0.6, 0.6);
      b.flowX = (b.x - fromX) * rate;
      b.flowY = (b.y - fromY) * rate;
    }
    for (const b of boats) {
      const noseX = b.x + Math.cos(b.angle) * b.long * 0.6;
      const noseY = b.y + Math.sin(b.angle) * b.long * 0.6;
      carry(b.x, b.y, b.pull);
      b.x = carried.x;
      b.y = carried.y;
      carry(noseX, noseY, b.pull);
      b.angle = Math.atan2(carried.y - b.y, carried.x - b.x);
    }
    for (let i = 0; i < CELL_COUNT; i++) {
      carry(cells.x[i], cells.y[i], 1);
      cells.x[i] = carried.x;
      cells.y[i] = carried.y;
    }
    cells.unrest = 3;
    for (const h of hunters) {
      if (!h.alive) continue;
      carry(h.x, h.y, depthPull(h.z));
      h.x = carried.x;
      h.y = carried.y;
    }
  }

  function stillLife() {
    for (const b of balls) {
      b.flowX = 0;
      b.flowY = 0;
    }
  }

  // While the rim itself is moving, passive things are pressed ahead of it. — Claude Opus 5.6
  function gatherInside() {
    for (let s = 0; s < ink.strands; s++) {
      for (let i = 0; i < ink.laidTo; i++) {
        const at = s * INK_POINTS + i;
        keepInside(inkX[at], inkY[at], 0.05);
        if (!spot.touched) continue;
        inkX[at] = spot.x;
        inkY[at] = spot.y;
      }
    }
    ink.dirty = true;
    for (let i = 0; i < MOTE_COUNT; i++) {
      keepInside(motes.x[i], motes.y[i], 0.05);
      motes.x[i] = spot.x;
      motes.y[i] = spot.y;
    }
    motes.dirty = true;
    for (let i = 0; i < FOOD_CAP; i++) {
      if (!food.alive[i]) continue;
      keepInside(food.x[i], food.y[i], 0.06);
      food.x[i] = spot.x;
      food.y[i] = spot.y;
    }
    cells.unrest = Math.max(cells.unrest, 3);
  }

  function touchWater() {
    keepInside(hand.x, hand.y, 0.12);
    const x = spot.x;
    const y = spot.y;
    dropCrumbs(x, y, 14, 0.26);
    if (zonePlay && openRosette()) return;
    if (dropDepth(hand.x, hand.y) > -0.32) ringRim(0.026);
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.layer !== 'mid' || b.r < 0.13 || Math.hypot(b.x - hand.x, b.y - hand.y) > b.r * 1.15) continue;
      openBall(b);
      return;
    }
    for (let i = 0; i < CELL_COUNT; i++) {
      for (let slot = 0; slot < 2; slot++) {
        const j = slot ? cells.b[i] : cells.a[i];
        if (j <= i) continue;
        if (Math.hypot((cells.x[i] + cells.x[j]) / 2 - hand.x, (cells.y[i] + cells.y[j]) / 2 - hand.y) > 0.12) continue;
        snapChain(i, j);
        return;
      }
    }
  }

  function feedWhileHeld(frame, dt) {
    if (frame.pressed) {
      hand.held = 0;
      hand.heldTravel = 0;
      hand.drip = 0.3;
      touchWater();
    } else if (frame.down) {
      hand.held += dt;
      hand.heldTravel += hand.travel;
      hand.drip -= dt;
      if (hand.drip <= 0 && hand.still > 0.08) {
        hand.drip = 0.17;
        keepInside(hand.x, hand.y, 0.12);
        dropCrumbs(spot.x, spot.y, 3, 0.20);
      }
    }
    if (frame.released && hand.held < 0.3 && hand.heldTravel < 0.15) {
      keepInside(hand.x, hand.y, 0.12);
      dropCrumbs(spot.x, spot.y, 10, 0.44);
    }
  }

  // The beam lands on the near surface of whatever is being pushed. — Claude Opus 5.6
  const beam = new T.Vector3();
  function beamTarget(frame) {
    let z = -9;
    for (const h of hunters) {
      if (h.alive && h.leaving <= 0 && Math.hypot(h.x - hand.x, h.y - hand.y) < h.r * 0.92) z = Math.max(z, h.z + h.r * 0.66);
    }
    for (const b of balls) {
      if (b.layer === 'mid' && Math.hypot(b.x - hand.x, b.y - hand.y) < b.r * 1.05) z = Math.max(z, b.z + b.r * 0.9);
    }
    if (z < -8) return undefined;
    const eye = frame.camera && frame.camera.position;
    const eyeZ = eye && eye.z > 1 ? eye.z : CAMERA_Z;
    const t = z / eyeZ;
    beam.set(hand.x + ((eye ? eye.x : 0) - hand.x) * t, hand.y + ((eye ? eye.y : 0) - hand.y) * t, z);
    return beam;
  }

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, 0.05);
      uTime.value = frame.time || 0;
      fitDrop(frame, dt);
      if (!drop.settled) {
        drop.settled = true;
        settleLife(drop.a / HOME_A, drop.b / HOME_B);
      }
      traceHand(frame, dt);
      watchSlice(frame);
      watchPush(frame);
      moveGap(frame, dt);
      if (stroke.steps > 0) carryLife(dt);
      else stillLife();
      if (drop.moving) gatherInside();
      feedWhileHeld(frame, dt);
      if (zonePlay) watchSwirl(frame);
      tendInk(dt);
      updateChains(dt);
      updateFood(dt);
      updateGrazers(dt);
      updateHunters(dt);
      updateBalls(dt);
      updateBoats(dt);
      drawMotes();
      drawHunters();
      if (zonePlay) drawRosettes(frame, dt);
      drawWallLights();
      showWater(dt);
      return beamTarget(frame);
    },
  };
}
