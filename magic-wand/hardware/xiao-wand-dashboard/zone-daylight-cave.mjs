import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// The Daylight Cave. One law: light makes things grow.
// A single solved light path (up to five bounces) is the only bright thing in the room, and every
// living or growing part reads that same path, so nothing here is a separately triggered effect.
// All positions are in "cave space": the hall is built level, then tipped a little towards the
// viewer so that the stepped pools read as pools instead of thin lines. — Claude Opus 5.6

const TAU = Math.PI * 2;
const TILT = 0.13;
const SEGMENTS = 6;
const RINGS = 12;
const KNOCKS = 4;
const BEAM = 0.17;
const GRAVITY = 4.6;
const LAKE_LEVEL = -0.28;
const FAR_POOL = 8;
const LAKE = 9;

// The cascade climbs from the front left to the threshold of the second hall. The sun can be laid
// directly on the first eight. The farthest one is only ever reached by a bounce, which is what
// makes the crystal chamber something found by steering rather than by pointing at it.
// The tenth entry is a patch of the lake beyond, used only as a landing place. — Claude Opus 5.6
const PLACES = [
  { x: -1.90, y: -1.08, z: 1.20, rx: 1.05, rz: 0.75, lobes: 11, phase: 0.4 },
  { x: 0.15, y: -1.15, z: 1.40, rx: 0.90, rz: 0.65, lobes: 10, phase: 1.3 },
  { x: 1.75, y: -1.00, z: 0.70, rx: 0.95, rz: 0.65, lobes: 11, phase: 2.2 },
  { x: -1.50, y: -0.80, z: -0.50, rx: 0.95, rz: 0.65, lobes: 10, phase: 0.9 },
  { x: 0.35, y: -0.70, z: -0.90, rx: 0.90, rz: 0.62, lobes: 9, phase: 2.8 },
  { x: 2.10, y: -0.58, z: -1.60, rx: 0.85, rz: 0.60, lobes: 10, phase: 1.7 },
  { x: -1.45, y: -0.42, z: -2.70, rx: 1.00, rz: 0.65, lobes: 11, phase: 0.2 },
  { x: 0.90, y: -0.28, z: -3.60, rx: 0.95, rz: 0.60, lobes: 10, phase: 2.5 },
  { x: 1.40, y: 0.00, z: -6.30, rx: 1.15, rz: 0.70, lobes: 12, phase: 1.1 },
  { x: 2.20, y: LAKE_LEVEL, z: -10.40, rx: 0.60, rz: 0.40, lobes: 9, phase: 0.0 },
];
const POOL_COUNT = 9;

// Where a pool sends its light next, and the point on the vault it is thrown towards on the way.
// Fixed neighbours keep each landing place easing along one straight move when the hand changes
// pool. A free reflection was tried on paper and swings wildly at grazing angles. — Claude Opus 5.6
const NEXT = [4, 5, 4, 4, 5, 6, 7, 8, 9, 9];
// A crystal grown in a sunlit pool turns the reflection towards another
// shelf. No shortcut directly to the hidden chamber. — GPT-6.3 Astra
const TURNED = [7, 6, 7, 7, 6, 7, 5, 4];
const FACES = [
  [1.2, 1.8, -5.0], [1.6, 1.7, -4.8], [0.0, 1.9, -5.2], [0.5, 1.8, -5.4], [3.0, 1.3, -4.2],
  [0.6, 1.8, -5.2], [0.0, 1.7, -5.4], [2.7, 1.2, -5.6], [1.9, 1.3, -9.6], [0.4, 2.0, -12.0],
];

// Rimstone profile, from the buried foot, up the flank, over the crest and down into the water.
// First value is distance from the pool centre in radii, second is height above the water. — Claude Opus 5.6
const RIM = [
  [1.42, -0.55], [1.30, -0.36], [1.20, -0.22], [1.12, -0.12], [1.065, -0.04],
  [1.03, 0.025], [1.0, 0.045], [0.975, 0.03], [0.955, -0.005], [0.9, -0.1],
];

// Each stalagmite and stalactite pair can fuse. A finished column takes over the bounce from its
// home pool and sends it further up the cascade, so growing stone really does extend the light's
// reach. — Claude Opus 5.6
const PAIRS = [
  { x: -2.75, z: -1.00, from: 3, to: 6, radius: 0.20 },
  { x: -0.35, z: -2.00, from: 4, to: 7, radius: 0.17 },
  { x: 3.15, z: -1.90, from: 5, to: 8, radius: 0.20 },
  { x: -2.35, z: -4.10, from: 6, to: 8, radius: 0.22 },
  { x: -0.72, z: 0.20, from: 0, to: 6, radius: 0.15 },
];

// Draperies. The first, second and fourth are thin and hang in front of common beam paths, so they
// glow orange without any special case. The third and fifth are thick and stay dark. — Claude Opus 5.6
const CURTAINS = [
  { ax: -1.95, az: -2.30, bx: -0.15, bz: -2.75, low: 0.28, folds: 7, sway: 0.11, thin: 0.95 },
  { ax: 2.35, az: -2.95, bx: 3.70, bz: -2.50, low: 0.34, folds: 6, sway: 0.10, thin: 0.82 },
  { ax: -4.40, az: -0.60, bx: -3.30, bz: -1.50, low: 0.10, folds: 4, sway: 0.15, thin: 0.0 },
  { ax: 0.35, az: -5.00, bx: 1.50, bz: -4.70, low: 1.52, folds: 6, sway: 0.08, thin: 0.9 },
  { ax: 3.10, az: -0.20, bx: 4.30, bz: -0.90, low: 0.90, folds: 4, sway: 0.14, thin: 0.0 },
];

// The hall as one continuous tunnel: z, centre x, half width, crown height. It narrows to a natural
// arch near z -7 and opens again, which gives a second hall with no seam. — Claude Opus 5.6
const HALL = [
  [7.0, 0.0, 5.8, 4.4], [3.0, 0.0, 5.3, 4.1], [0.0, 0.0, 5.0, 3.8], [-2.2, 0.0, 5.0, 3.4],
  [-4.0, 0.0, 4.9, 2.98], [-5.3, 0.0, 4.6, 2.62], [-6.2, 0.4, 3.5, 2.22], [-6.9, 0.75, 2.4, 1.86],
  [-7.7, 0.9, 2.35, 1.86], [-9.0, 1.2, 3.6, 2.7], [-12.0, 1.5, 5.6, 3.5], [-15.5, 1.5, 5.0, 3.1],
  [-17.5, 1.5, 2.6, 1.9], [-18.4, 1.5, 0.05, 0.1],
];
const SQUARE = 0.85;
const POWER = 2 / SQUARE;

const MOSS = { x: -4.4, z: -7.4, w: 8.8, d: 10.2, cols: 72, rows: 60 };

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Shared by every shader in the room, so the stone, water, moths, dust and ferns are all lit by
// the same six segments the CPU has just solved. — Claude Opus 5.6
const LIGHT_GLSL = `
#define SEG ${SEGMENTS}
#define BEAM ${BEAM.toFixed(3)}
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uA[SEG];
uniform vec3 uB[SEG];
uniform float uW[SEG];
uniform float uWet[SEG];
uniform float uWake;
uniform float uSun;
uniform vec3 uHole;
uniform vec3 uHeart;
uniform vec3 uGem;
const vec3 SUNLIGHT=vec3(1.0,.86,.60);
const vec3 SKYLIGHT=vec3(.58,.80,1.0);
const vec3 STONELIGHT=vec3(1.0,.74,.44);
const vec3 POOLLIGHT=vec3(.48,1.0,.84);

vec3 lampAt(vec3 p){
  vec3 total=vec3(.030,.044,.060);
  for(int i=0;i<SEG;i++){
    float w=uW[i];
    vec3 ab=uB[i]-uA[i];
    float k=clamp(dot(p-uA[i],ab)/max(dot(ab,ab),.0001),0.,1.);
    vec3 m=uA[i]+ab*k-p;
    vec3 q=uB[i]-p;
    total+=w*SUNLIGHT*(.10/(dot(m,m)*4.+.12));
    total+=w*mix(STONELIGHT,POOLLIGHT,uWet[i])*(.20/(dot(q,q)*1.5+.10)+.05/(dot(q,q)*.3+1.));
  }
  vec3 o=uHole-p;
  total+=uSun*SKYLIGHT*.55/(dot(o,o)*.7+.5);
  vec3 g=uGem-p;
  total+=uWake*vec3(.80,.90,.92)*(.55/(dot(g,g)*.16+1.));
  return total;
}
float beamAt(vec3 p){
  float total=0.;
  for(int i=0;i<SEG;i++){
    vec3 ab=uB[i]-uA[i];
    float k=clamp(dot(p-uA[i],ab)/max(dot(ab,ab),.0001),0.,1.);
    float gap=length(uA[i]+ab*k-p);
    total+=uW[i]*(1.-smoothstep(BEAM*.65,BEAM*1.12,gap));
  }
  return total;
}
vec3 settleTone(vec3 c){return 1.-exp(-max(c,vec3(0.))*1.3);}
vec3 caveAir(vec3 c,float dist){
  float haze=1.-exp(-max(dist-7.5,0.)*.045);
  return mix(c,vec3(.012,.034,.042)+uWake*vec3(.040,.046,.042),haze*.8);
}
`;

// The noise volume stores its own gradient, so one fetch gives both colour variation and a true
// bump direction. Four fetches cover everything from boulders to grain. — Claude Opus 5.6
const NOISE_GLSL = `
precision highp sampler3D;
uniform sampler3D uNoise;
vec4 rockNoise(vec3 p,float f){vec4 t=texture(uNoise,p*f*.1);return vec4((t.rgb*4.-2.)*f,t.a);}
float grainAt(vec3 p){return texture(uNoise,p).a;}
float rayGap(vec3 o,vec3 d,vec3 a,vec3 b){
  vec3 e=b-a;
  vec3 w=o-a;
  float ed=dot(e,d);
  float ee=max(dot(e,e),.0001);
  float wd=dot(w,d);
  float we=dot(w,e);
  float t=clamp((we-ed*wd)/max(ee-ed*ed,.0001),0.,1.);
  float s=max(t*ed-wd,0.);
  t=clamp((we+s*ed)/ee,0.,1.);
  return length(w+d*s-e*t);
}
`;

const STONE_VERTEX = `
attribute vec4 aK;
attribute float aT;
varying vec3 vP;
varying vec3 vN;
varying vec4 vK;
varying float vT;
void main(){
  vP=position;
  vN=normal;
  vK=aK;
  vT=aT;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

// Growing pairs share one tube. Length, thickness and fusing are instance values, so a drop can
// add stone every fraction of a second with no geometry rebuilt. — Claude Opus 5.6
const PAIR_VERTEX = `
attribute vec3 iRoot;
attribute vec4 iForm;
varying vec3 vP;
varying vec3 vN;
varying vec4 vK;
varying float vT;
vec3 skin(float a,float v){
  float len=abs(iForm.x);
  float up=step(0.,iForm.x);
  float r=mix(pow(max(1.-v,0.),.70),pow(max(1.-v*v,0.),.55),up);
  r=mix(r,max(r,.52+.14*cos(v*3.14159)),iForm.z);
  float y=v*len;
  r*=1.+.055*sin(y*27.+iForm.w)+.09*sin(a*3.+iForm.w*2.+y*2.3)+.035*sin(a*8.-y*5.);
  r=r*iForm.y+.010;
  return iRoot+vec3(cos(a)*r,(up*2.-1.)*y,sin(a)*r);
}
void main(){
  float a=position.x;
  float v=position.y;
  vec3 p=skin(a,v);
  vec3 da=skin(a+.06,v)-p;
  vec3 dv=skin(a,min(v+.02,1.))-skin(a,max(v-.02,0.));
  vec3 n=cross(da,dv);
  if(dot(n,vec3(cos(a),0.,sin(a)))<0.) n=-n;
  vP=p;
  vN=n/max(length(n),.000001);
  vK=vec4(.62+.38*v,.16,.92,.85);
  vT=0.;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;

// One limestone shader for the whole hall. vK carries baked occlusion, thinness, polish and
// freshness. A cold fill keeps unlit rock readable; every warm value comes from the solved
// path. — Claude Opus 5.6
const STONE_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
#define RINGS ${RINGS}
#define KNOCKS ${KNOCKS}
uniform sampler2D uMoss;
uniform vec4 uMossBox;
uniform vec4 uRing[RINGS];
uniform vec2 uRingK[RINGS];
uniform vec4 uKnock[KNOCKS];
uniform vec4 uHand;
uniform float uFront;
uniform float uTurn;
varying vec3 vP;
varying vec3 vN;
varying vec4 vK;
varying float vT;

vec3 scatter(vec2 p){
  vec3 q=fract(vec3(p.x,p.y,p.x)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yxz+33.33);
  return fract((q.xxy+q.yzz)*q.zyx);
}

void main(){
  vec3 p=vP;
#ifdef HOLE
  if(length((p-uHole)*vec3(1.,1.1,.85))<.30+grainAt(p*.21)*.42) discard;
#endif
  vec3 v=uEye-p;
  float dist=length(v);
  v/=dist;
  vec3 n=normalize(vN);
#ifndef GROWN
  if(!gl_FrontFacing) n=-n;
#endif
  float ao=vK.x;
  float thin=vK.y;
  float gloss=vK.z;
  float grit=1.-.62*gloss;
  vec4 n1=rockNoise(p,1.1);
  vec4 n2=rockNoise(p+vec3(3.7),3.9);
  vec4 n3=rockNoise(p+vec3(9.1),11.);
  vec4 n4=rockNoise(p+vec3(1.7),31.);
  vec3 slope=n1.xyz*.16+n2.xyz*.10*(.35+grit*.65)+(n3.xyz*.036+n4.xyz*.0095)*grit;
  slope-=n*dot(slope,n);
  n=normalize(n-slope);
  float ndv=clamp(dot(n,v),0.,1.);
  float cavity=mix(.55,1.,smoothstep(.22,.62,n2.a))*mix(.72,1.,smoothstep(.20,.55,n3.a));
  cavity=mix(1.,cavity,.35+.65*grit);

  // Layered ochre, pale calcite, iron and wet umber.
  float seam=sin(p.y*7.+n1.a*6.+n2.a*2.)*.5+.5;
  vec3 rock=mix(vec3(.44,.26,.11),vec3(.66,.54,.36),smoothstep(.40,.72,n1.a*.6+n2.a*.4));
  rock=mix(rock,vec3(.34,.12,.045),smoothstep(.62,.88,seam*.6+n2.a*.5)*.5);
  rock=mix(rock,vec3(.15,.10,.065),smoothstep(.52,.80,1.-n1.a)*.6);
  rock=mix(rock,vec3(.80,.69,.49),vK.w*.75);
  float stripe=0.;
  if(thin>.5){
    stripe=smoothstep(.30,.85,sin(vT+n1.a*2.4)*.5+.5);
    rock=mix(vec3(.72,.56,.34),vec3(.42,.15,.05),stripe*.75);
  }

  // Moss is a map the CPU grows where the light has rested. The noise breaks its edge into tufts.
  vec2 bed=texture2D(uMoss,(p.xz-uMossBox.xy)*uMossBox.zw).rg;
  float moss=smoothstep(.34,.60,bed.r+(n3.a-.5)*.42+(n2.a-.5)*.22)*smoothstep(-.05,.45,n.y);
  moss*=(1.-smoothstep(.55,.95,p.y))*step(.02,bed.r)*(1.-step(.5,thin));
  vec3 turf=mix(vec3(.030,.120,.016),vec3(.22,.46,.05),smoothstep(.28,.75,n4.a*.6+n3.a*.4));
  turf=mix(turf,vec3(.62,.37,.045)*(.45+.9*n4.a),bed.g);
  rock=mix(rock,turf,moss);
  gloss*=1.-moss;

  vec3 light=mix(vec3(.034,.040,.050),vec3(.070,.112,.165),n.y*.5+.5)*ao;
  light+=vec3(.050,.085,.110)*pow(1.-ndv,3.)*ao;
  vec3 spec=vec3(0.);
  float back=0.;

  vec3 hl=uHole-p;
  float h2=dot(hl,hl);
  hl/=sqrt(h2+.0001);
  light+=uSun*SKYLIGHT*max(dot(n,hl)*.75+.25,0.)*(1.5/(h2*.8+.55));
  spec+=uSun*SKYLIGHT*pow(max(dot(n,normalize(hl+v)),0.),36.)*(1.4/(h2*.35+1.));

  float lace=1.-abs(2.*grainAt(p*.17+vec3(uTime*.011,uTime*.017,-uTime*.009))-1.);
  lace=pow(max(lace,0.),6.);

  for(int i=0;i<SEG;i++){
    float w=uW[i];
    if(w<.004) continue;
    vec3 ab=uB[i]-uA[i];
    float len=length(ab)+.0001;
    vec3 d=ab/len;
    vec3 ap=p-uA[i];
    float t=dot(ap,d);
    vec3 m=uA[i]+d*clamp(t,0.,len)-p;
    float r2=dot(m,m);
    float nl=dot(n,m)/sqrt(r2+.0001);
    // Glow from the lit air along the shaft.
    light+=w*SUNLIGHT*max(nl*.7+.3,0.)*(.075/(r2*1.7+.10));
    // Hard daylight where stone actually stands in the shaft.
    float core=(1.-smoothstep(BEAM*.80,BEAM*1.08,length(ap-d*t)))*step(0.,t)*step(t,len+.32);
    light+=w*SUNLIGHT*core*max(dot(n,-d),0.)*3.4;
    // Bounce light from each landing place, laced with moving caustics when it is water.
    vec3 q=uB[i]-d*.13*(1.-uWet[i])+vec3(0.,.07*uWet[i],0.)-p;
    float q2=dot(q,q);
    vec3 ql=q/sqrt(q2+.0001);
    float qn=dot(n,ql);
    vec3 hue=mix(STONELIGHT,POOLLIGHT,uWet[i]);
    float web=1.+uWet[i]*lace*2.4*smoothstep(.25,1.3,p.y-uB[i].y);
    light+=w*hue*max(qn*.75+.25,0.)*web*(.24/(q2*1.5+.07)+.10/(q2*.3+1.));
    spec+=w*hue*pow(max(dot(n,normalize(ql+v)),0.),44.)*(.8/(q2*1.1+.3));
    if(thin>.12){
      float gap=rayGap(p,-v,uA[i],uB[i]);
      back+=w*(.55*exp(-gap*gap*11.)+.10/(r2*2.+.25)*max(.5-nl*.6,0.)+.30/(q2*1.2+.2)*max(.6-qn*.5,0.));
    }
  }

  // Rings of light climb the roof when a drop strikes a pool.
  float rings=0.;
  for(int i=0;i<RINGS;i++){
    float age=uTime-uRing[i].w;
    float up=p.y-uRing[i].y-.35;
    if(uRingK[i].x<.01||age>6.||up<0.) continue;
    float x=length(p.xz-uRing[i].xz)+(n1.a-.5)*.22-.15-age*1.15;
    rings+=uRingK[i].x*uRingK[i].y*exp(-x*x*7.-age*.6)*(.5+.5*cos(x*17.))*smoothstep(0.,.5,up);
  }
  light+=rings*vec3(.55,1.,.88)*max(.45-n.y*.55,0.)*1.15;

  // Beyond the arch the second hall holds a faint cold light of its own.
  float beyond=1.-smoothstep(-9.2,-6.9,p.z);
  light+=beyond*vec3(.030,.105,.115)*(.65+.35*n.y);
  vec3 hh=uHeart-p;
  light+=beyond*uWake*vec3(.95,.94,.84)*(1.5/(dot(hh,hh)*.25+.8));
  vec3 gl=uGem-p;
  float g2=dot(gl,gl);
  gl/=sqrt(g2+.0001);
  light+=(1.-beyond)*uWake*vec3(.80,.90,.92)*max(dot(n,gl)*.6+.4,0.)*(.62/(g2*.16+1.));

  vec3 hd=uHand.xyz-p;
  light+=uHand.w*SUNLIGHT*(.05/(dot(hd,hd)*3.+.06));

  vec3 col=rock*light*cavity*mix(.6,1.,ao);
  col+=spec*(.08+.70*gloss)*mix(.4,1.,ao);

  // Translucency depends on thickness squared, so thick curtains stay dark by the same rule that
  // makes thin ones burn orange.
  back+=thin*uWake*.10;
  float window=thin*thin*1.6*(1.-.55*stripe)*(.55+.45*ao);
  col+=back*window*mix(vec3(1.,.33,.055),vec3(1.,.55,.16),clamp(back*.7,0.,1.));

  // A knock sends a sheen through the film of water on the rock: the instant answer to any touch.
  float sheen=0.;
  for(int i=0;i<KNOCKS;i++){
    float age=uTime-uKnock[i].w;
    if(age>3.) continue;
    float x=length(p-uKnock[i].xyz)-age*2.1;
    sheen+=exp(-x*x*34.-age*1.7);
  }
  col+=sheen*vec3(.42,.66,.70)*(.10+.5*gloss)*(.35+pow(1.-ndv,2.))*(.4+n3.a);

  // The crystal blades throw light off the water, so the points are cast onto real stone from
  // one place. A stereographic grid keeps them even and free of seams. — Claude Opus 5.6
  float sparkle=max(uWake-.16,0.);
  if(sparkle>.001){
    vec3 h=-gl;
    vec2 c=h.xz/(1.+max(h.y,-.45));
    float ct=cos(uTurn);
    float st=sin(uTurn);
    c=vec2(c.x*ct-c.y*st,c.x*st+c.y*ct)*20.;
    vec3 r=scatter(floor(c)+vec2(71.,113.));
    vec2 f=fract(c)-.5-(r.xy-.5)*.56;
    float a=r.z*6.283;
    f=vec2(f.x*cos(a)-f.y*sin(a),f.x*sin(a)+f.y*cos(a));
    float k=abs(f.x)*.55+abs(f.y)*1.35;
    float size=.045+.075*fract(r.z*7.13);
    float point=(1.-smoothstep(size*.55,size,k))*step(.28,fract(r.x*5.71));
    float reach=sqrt(g2);
    point*=(1.-smoothstep(uFront-.7,uFront+.001,reach))*smoothstep(.02,.22,dot(n,gl))*(1.-beyond);
    vec3 tint=mix(vec3(1.,.90,.70),vec3(.72,.93,1.),r.y);
    tint=mix(tint,vec3(1.,.70,.66),step(.82,r.x)*.6);
    col+=point*tint*sparkle*2.6*(.35+rock)/(1.+reach*.10);
  }

  col=settleTone(caveAir(col,dist));
#ifdef BOSS
  float clear=smoothstep(.10,.42,back)*smoothstep(.10,.75,ndv);
  gl_FragColor=vec4(col,1.-.66*clear);
#else
  gl_FragColor=vec4(col,1.);
#endif
  #include <colorspace_fragment>
}
`;

const WATER_VERTEX = `
attribute float aT;
varying vec3 vP;
varying float vEdge;
void main(){
  vP=position;
  vEdge=aT;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

// Still water at a low angle is mostly mirror, so the pools reflect the actual beam segments.
// Ripples are a formula of place and start time, never a simulation texture. — Claude Opus 5.6
const WATER_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
#define RINGS ${RINGS}
uniform vec4 uRing[RINGS];
uniform vec2 uRingK[RINGS];
uniform vec4 uHand;
varying vec3 vP;
varying float vEdge;
void main(){
  vec3 p=vP;
  vec3 v=uEye-p;
  float dist=length(v);
  v/=dist;
  vec4 a=rockNoise(p+vec3(0.,uTime*.05,0.),2.2);
  vec4 b=rockNoise(p+vec3(uTime*.02,uTime*.07,5.),6.);
  vec2 slope=a.xz*.009+b.xz*.0028;
  float crest=0.;
  for(int i=0;i<RINGS;i++){
    float age=uTime-uRing[i].w;
    if(uRingK[i].x<.01||age>6.||abs(uRing[i].y-p.y)>.05) continue;
    vec2 o=p.xz-uRing[i].xz;
    float d=length(o)+.0001;
    float x=d-age*.62;
    float amp=uRingK[i].x*exp(-x*x*24.-age*.72)/(1.+d*1.4);
    slope+=o/d*cos(x*36.)*amp*.36;
    crest+=amp*max(cos(x*36.),0.);
  }
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  float ndv=clamp(dot(n,v),.02,1.);
  float fresnel=.03+.97*pow(1.-ndv,5.);
  vec3 r=reflect(-v,n);
  r.y=max(abs(r.y),.03);

  // Reflected roof: a stretched sample of the ceiling, then the real segments and landing places.
  vec3 roof=p+r*min((2.3-p.y)/max(r.y,.10),14.);
  vec3 mirror=mix(vec3(.026,.046,.058),vec3(.105,.076,.044),smoothstep(.02,.65,r.y));
  mirror*=.45+1.2*smoothstep(.3,.7,grainAt(roof*vec3(.09,.02,.09)));
  vec3 hl=normalize(uHole-p);
  mirror+=uSun*SKYLIGHT*1.5*pow(max(dot(r,hl),0.),420.);
  vec3 body=vec3(0.);
  float hot=0.;
  for(int i=0;i<SEG;i++){
    float w=uW[i];
    if(w<.004) continue;
    float gap=rayGap(p,r,uA[i],uB[i]);
    mirror+=w*SUNLIGHT*.60*exp(-gap*gap*75.);
    vec3 m=uB[i]-p;
    vec3 c=p+r*max(dot(m,r),0.)-uB[i];
    mirror+=w*(1.-uWet[i])*vec3(.75,.54,.30)*.42*exp(-dot(c,c)*3.2);
    if(uWet[i]>.02&&abs(m.y)<.09){
      float d2=dot(m.xz,m.xz);
      vec3 tone=mix(vec3(.08,.86,.72),vec3(.95,.92,.58),exp(-d2*9.));
      body+=w*uWet[i]*tone*(.44/(d2*4.2+.24));
      vec3 d=normalize(uB[i]-uA[i]);
      vec3 ap=p-uA[i];
      hot+=w*uWet[i]*(1.-smoothstep(BEAM*.78,BEAM*1.10,length(ap-d*dot(ap,d))));
    }
  }
  float wave=1.-abs(2.*grainAt(vec3(p.x*.42+slope.x,uTime*.021,p.z*.42+slope.y))-1.);
  float fine=1.-abs(2.*grainAt(vec3(p.z*.80-slope.y,uTime*.027+.4,p.x*.80))-1.);
  float lace=pow(max(wave,0.),7.)+.6*pow(max(fine,0.),8.);
  vec3 deep=mix(vec3(.010,.165,.160),vec3(.27,.29,.14),smoothstep(.55,1.,vEdge));
  vec3 hd=uHand.xyz-p;
  vec3 inside=deep*(.30+uSun*.9/(dot(uHole-p,uHole-p)*.5+1.)+uHand.w*.10/(dot(hd,hd)*3.+.1));
  inside+=body*(.38+1.5*lace)*mix(vec3(1.),deep*4.+.25,.45);
  vec3 col=mix(inside,mirror,fresnel);
  col+=hot*vec3(1.,.93,.70)*(.55+.55*lace);
  col+=crest*(vec3(.10,.22,.20)+body*.5);
  vec3 g=uGem-p;
  col+=uWake*vec3(.60,.66,.60)*(.16+.5*lace)/(dot(g,g)*.25+1.);
  vec3 hh=uHeart-p;
  col+=(1.-smoothstep(-8.4,-7.,p.z))*(vec3(.010,.045,.050)+uWake*vec3(.55,.55,.44)/(dot(hh,hh)*.3+.8));
  col+=smoothstep(.95,1.,vEdge)*lampAt(p)*.10;
  gl_FragColor=vec4(settleTone(caveAir(col,dist)),1.);
  #include <colorspace_fragment>
}
`;

// The shaft is the exact path length through a cylinder of lit air, turned to face the eye. Dust and
// the ragged opening give it streaks. — Claude Opus 5.6
const BEAM_VERTEX = `${LIGHT_GLSL}
uniform vec2 uTurned;
varying vec3 vP;
varying vec3 vB;
varying vec3 vAxis;
varying vec3 vHue;
varying float vPower;
void main(){
  int i=int(position.x+.5);
  vec3 a=uA[i];
  vec3 axis=uB[i]-a;
  float len=max(length(axis),.001);
  axis/=len;
  float along=position.y*(len+.22*(1.-uWet[i]));
  vec3 p=a+axis*along;
  vec3 side=cross(axis,uEye-p);
  side/=max(length(side),.001);
  p+=side*position.z*BEAM*1.05;
  vP=p;
  vB=vec3(position.x,along,position.z);
  vAxis=axis;
  vHue=mix(SUNLIGHT,vec3(.68,.95,.76),min(position.x*.12,.5));
  if(i>0) vHue=mix(vHue,vec3(.28,.96,1.44),i<3?uTurned.x:uTurned.y);
  vPower=uW[i]*(position.x<.5?smoothstep(0.,.55,along):1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const BEAM_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
varying vec3 vP;
varying vec3 vB;
varying vec3 vAxis;
varying vec3 vHue;
varying float vPower;
void main(){
  float s=vB.z*1.05;
  float chord=sqrt(max(1.-s*s,0.));
  float edge=1.-smoothstep(.88,1.01,abs(s));
  float streak=grainAt(vec3(s*.19+vB.x*.31,vB.y*.012+uTime*.003,vB.x*.17+.2));
  float dust=grainAt(vP*.13+vec3(uTime*.007,-uTime*.004,0.))*.6;
  dust+=grainAt(vP*.42+vec3(-uTime*.012,uTime*.006,uTime*.004))*.4;
  vec3 v=normalize(uEye-vP);
  float slant=1./max(length(cross(v,vAxis)),.38);
  float lit=vPower*edge*(.30+.70*chord)*(.35+1.1*smoothstep(.28,.75,streak));
  lit*=(.45+1.1*smoothstep(.25,.75,dust))*slant;
  gl_FragColor=vec4(1.-exp(-vHue*lit*.21),1.);
  #include <colorspace_fragment>
}
`;

const MOTE_VERTEX = `${LIGHT_GLSL}
attribute vec4 iMote;
varying vec2 vQ;
varying float vLit;
void main(){
  vQ=position.xy;
  vLit=beamAt(iMote.xyz)*(.65+.35*sin(uTime*1.1+iMote.w*4000.));
  vec4 eye=modelViewMatrix*vec4(iMote.xyz,1.);
  eye.xy+=position.xy*iMote.w*step(.01,vLit);
  gl_Position=projectionMatrix*eye;
}
`;
const MOTE_FRAGMENT = `
varying vec2 vQ;
varying float vLit;
void main(){
  float a=1.-smoothstep(.45,1.,length(vQ));
  gl_FragColor=vec4(vec3(1.,.91,.70)*a*min(vLit,1.)*.85,1.);
  #include <colorspace_fragment>
}
`;

const DROP_VERTEX = `${LIGHT_GLSL}
attribute vec4 iDrop;
attribute float iFall;
varying vec3 vN;
varying vec3 vLamp;
varying vec3 vP;
void main(){
  float pull=1.+min(abs(iFall)*.55,1.8);
  vec3 q=position;
  float neck=smoothstep(-.2,1.,q.y);
  q.xz*=1.-.62*neck;
  q.y*=pull;
  vec3 p=iDrop.xyz+q*iDrop.w;
  vP=p;
  vN=normalize(normal+vec3(0.,.25,0.));
  vLamp=lampAt(iDrop.xyz);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const DROP_FRAGMENT = `${LIGHT_GLSL}
varying vec3 vN;
varying vec3 vLamp;
varying vec3 vP;
void main(){
  vec3 v=normalize(uEye-vP);
  vec3 n=normalize(vN);
  float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
  float glint=pow(max(dot(n,normalize(v+vec3(-.5,.8,.1))),0.),30.);
  vec3 col=(vLamp+vec3(.05,.09,.10))*(vec3(.35,.60,.58)+rim*vec3(1.2,1.3,1.2))+glint*vec3(.75,.85,.90);
  gl_FragColor=vec4(settleTone(col),1.);
  #include <colorspace_fragment>
}
`;

// A fern is one arc whose curvature is its age: tightly coiled when young, an easy arch when
// grown. — Claude Opus 5.6
const FERN_VERTEX = `${LIGHT_GLSL}
attribute vec4 iSpot;
attribute vec4 iLife;
attribute float iDroop;
varying vec3 vP;
varying vec3 vLamp;
varying vec3 vTone;
void main(){
  float g=clamp(iLife.x,0.,1.);
  float s=position.x;
  float turn=position.z+iLife.z;
  float k=-mix(8.5,1.75,smoothstep(.15,1.,g));
  float f0=mix(1.42,.15,iDroop)+.07*sin(uTime*.7+iLife.w+position.z*2.);
  float f1=f0+k*s;
  float size=iSpot.w*smoothstep(0.,.7,g);
  vec3 dir=vec3(cos(turn),0.,sin(turn));
  vec3 side=vec3(-dir.z,0.,dir.x);
  float outward=(sin(f1)-sin(f0))/k;
  float up=(cos(f0)-cos(f1))/k;
  vec3 q=dir*outward+vec3(0.,up-abs(position.y)*.35,0.);
  q+=side*position.y*smoothstep(.35,1.,g);
  vec3 p=iSpot.xyz+q*size;
  vP=p;
  vLamp=lampAt(p);
  vTone=vec3(s,iLife.y,iDroop);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const FERN_FRAGMENT = `${LIGHT_GLSL}
varying vec3 vP;
varying vec3 vLamp;
varying vec3 vTone;
void main(){
  vec3 n=normalize(cross(dFdx(vP),dFdy(vP))+vec3(0.,.0000001,0.));
  vec3 leaf=mix(vec3(.040,.17,.020),vec3(.26,.56,.07),vTone.x);
  leaf=mix(leaf,vec3(.66,.38,.05)*(.6+.5*vTone.x),vTone.y);
  leaf=mix(leaf,vec3(.06,.12,.04),vTone.z*.6);
  vec3 col=leaf*vLamp*(.75+.65*abs(n.y))*1.25;
  gl_FragColor=vec4(settleTone(caveAir(col,length(uEye-vP))),1.);
  #include <colorspace_fragment>
}
`;

const TUFT_VERTEX = `${LIGHT_GLSL}
attribute vec4 iSpot;
attribute vec4 iLife;
varying vec3 vP;
varying vec3 vN;
varying vec3 vLamp;
varying vec2 vTone;
void main(){
  float g=smoothstep(0.,1.,iLife.x);
  vec3 q=position*vec3(1.,.66,1.);
  q*=1.+.22*sin(position.x*5.+iLife.z)*sin(position.z*6.+iLife.z*1.7);
  vec3 p=iSpot.xyz+q*iSpot.w*g;
  vP=p;
  vN=normalize(position*vec3(1.,1.5,1.)+vec3(0.,.0001,0.));
  vLamp=lampAt(p+vN*.05);
  vTone=vec2(position.y,iLife.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const TUFT_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
varying vec3 vP;
varying vec3 vN;
varying vec3 vLamp;
varying vec2 vTone;
void main(){
  vec3 v=uEye-vP;
  float dist=length(v);
  v/=dist;
  float fuzz=grainAt(vP*4.1)*.6+grainAt(vP*8.3)*.4;
  vec3 n=normalize(vN);
  vec3 col=mix(vec3(.030,.120,.016),vec3(.25,.50,.06),smoothstep(.25,.78,fuzz*.7+vTone.x*.35));
  col=mix(col,vec3(.70,.42,.05)*(.35+.95*fuzz),vTone.y);
  float halo=pow(1.-clamp(dot(n,v),0.,1.),2.5);
  col=col*vLamp*(.65+.55*n.y)*1.2+halo*vLamp*mix(vec3(.10,.20,.03),vec3(.26,.17,.03),vTone.y);
  gl_FragColor=vec4(settleTone(caveAir(col,dist)),1.);
  #include <colorspace_fragment>
}
`;

const MOTH_VERTEX = `${LIGHT_GLSL}
attribute vec2 aWing;
attribute vec4 iFly;
attribute vec3 iBeat;
varying vec3 vP;
varying vec3 vLamp;
varying vec3 vWing;
void main(){
  vec3 q=position;
  if(abs(aWing.x)>.5){
    float r=abs(q.x);
    q=vec3(aWing.x*r*cos(iBeat.x),q.y+r*sin(iBeat.x),q.z);
  }
  q.yz=vec2(q.y*cos(iBeat.z)+q.z*sin(iBeat.z),q.z*cos(iBeat.z)-q.y*sin(iBeat.z));
  float c=cos(iFly.w);
  float s=sin(iFly.w);
  vec3 p=iFly.xyz+vec3(q.x*c+q.z*s,q.y,q.z*c-q.x*s)*iBeat.y;
  vP=p;
  vLamp=lampAt(p);
  vWing=vec3(position.x,position.z,abs(aWing.x));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const MOTH_FRAGMENT = `${LIGHT_GLSL}
varying vec3 vP;
varying vec3 vLamp;
varying vec3 vWing;
void main(){
  float r=length(vWing.xy);
  float band=smoothstep(.66,.74,r)*(1.-smoothstep(.80,.88,r));
  float eye=1.-smoothstep(.07,.11,length(vWing.xy-vec2(.50,.20)));
  vec3 pale=mix(vec3(.86,.78,.60),vec3(.97,.93,.82),smoothstep(.1,.8,r));
  pale=mix(pale,vec3(.42,.25,.13),band*.65);
  pale=mix(pale,vec3(.22,.12,.07),eye*.8);
  pale=mix(vec3(.45,.33,.21),pale,vWing.z);
  vec3 col=pale*(vLamp*1.15+vec3(.05,.06,.065));
  gl_FragColor=vec4(settleTone(caveAir(col,length(uEye-vP))),1.);
  #include <colorspace_fragment>
}
`;

// Selenite: flat-sided and fibrous. Light climbs each blade from its foot, blade after blade, while
// the far pool is held, so the chamber announces itself before it fully wakes. — Claude Opus 5.6
const BLADE_VERTEX = `
attribute vec4 aBlade;
varying vec3 vP;
varying vec3 vN;
varying vec4 vBlade;
void main(){
  vP=position;
  vN=normal;
  vBlade=aBlade;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;
const BLADE_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
uniform float uCharge;
varying vec3 vP;
varying vec3 vN;
varying vec4 vBlade;
void main(){
  vec3 v=uEye-vP;
  float dist=length(v);
  v/=dist;
  vec3 n=normalize(vN);
  if(dot(n,v)<0.) n=-n;
  float fibre=grainAt(vec3(vBlade.w*.9+vBlade.z*3.1,vBlade.x*.05,vBlade.z*7.7));
  fibre=.5*fibre+.5*grainAt(vec3(vBlade.w*2.7,vBlade.x*.11+.3,vBlade.z*5.1));
  float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
  float face=pow(abs(dot(n,normalize(v+vec3(.35,.75,.25)))),7.);
  vec3 col=vec3(.42,.52,.54)*(.45+.9*fibre)*(lampAt(vP)*.9+vec3(.030,.075,.085)*(.4+.6*abs(n.y)));
  col+=edge*vec3(.045,.105,.120)+face*vec3(.030,.060,.066);
  float lit=smoothstep(0.,.38,uCharge*1.75-vBlade.y*.9-vBlade.x*.42);
  lit=max(lit,uWake);
  vec3 glow=mix(vec3(.46,.76,.82),vec3(1.,.90,.66),smoothstep(.30,.70,fibre));
  col+=lit*glow*(.16+.75*face+.60*edge+.42*smoothstep(.52,.78,fibre));
  gl_FragColor=vec4(settleTone(caveAir(col,dist)),1.);
  #include <colorspace_fragment>
}
`;

const SEED_VERTEX = `
attribute float aT;
varying vec3 vN;
varying vec3 vW;
varying float vRib;
void main(){
  vRib=aT;
  vN=normalize(mat3(modelMatrix)*normal);
  vec4 w=modelMatrix*vec4(position,1.);
  vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
const SEED_FRAGMENT = `
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying float vRib;
void main(){
  vec3 n=normalize(vN);
  vec3 v=normalize(cameraPosition-vW);
  float ndv=min(abs(dot(n,v)),1.);
  float breath=.5-.5*cos(uTime*1.5708);
  vec3 amber=vec3(1.,.445,.063)*(.10+.34*breath)*(.45+.55*ndv);
  vec3 bronze=vec3(.105,.042,.016)*(.35+.65*ndv)+pow(1.-ndv,3.)*vec3(.10,.06,.03);
  gl_FragColor=vec4(mix(amber,bronze,smoothstep(.25,.55,vRib)),1.);
  #include <colorspace_fragment>
}
`;

const SKY_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
varying vec3 vP;
void main(){
  float cloud=grainAt(vP*.10+vec3(uTime*.004,0.,uTime*.002))*.65+grainAt(vP*.27+vec3(uTime*.006))*.35;
  vec3 col=mix(vec3(.34,.60,.90),vec3(.94,.95,.90),smoothstep(.36,.66,cloud));
  gl_FragColor=vec4(col*(.75+.25*uSun),1.);
  #include <colorspace_fragment>
}
`;
const SKY_VERTEX = `
varying vec3 vP;
void main(){
  vP=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

// The near arch frames any window shape: its mesh is scaled to the visible rectangle each
// frame. — Claude Opus 5.6
const ARCH_VERTEX = `
varying vec3 vP;
varying vec3 vN;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz;
  vN=normal;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
const ARCH_FRAGMENT = `${LIGHT_GLSL}${NOISE_GLSL}
varying vec3 vP;
varying vec3 vN;
void main(){
  vec3 n=normalize(vN);
  if(!gl_FrontFacing) n=-n;
  vec4 a=rockNoise(vP,3.1);
  vec4 b=rockNoise(vP+vec3(4.),13.);
  vec3 g=a.xyz*.12+b.xyz*.028;
  n=normalize(n-g+n*dot(g,n));
  float lip=pow(1.-clamp(n.z,0.,1.),2.);
  vec3 col=vec3(.0065,.0085,.0110)*(.4+1.3*a.a);
  col+=lip*(vec3(.012,.022,.028)+vec3(.060,.040,.018)*uSun*(.4+b.a))*smoothstep(.2,.7,a.a+.15);
  col+=uWake*lip*vec3(.030,.036,.034);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}
`;

export function create({ scene, random, glow, zonePlay = true }) {
  const root = new T.Group();
  root.rotation.x = TILT;
  scene.add(root);
  scene.background = new T.Color(0x05090c);
  root.updateMatrixWorld(true);
  const intoCave = root.matrixWorld.clone().invert();
  // Each visit works on its own copies, so grown stone never leaks into the next visit. — Claude Opus 5.6
  const pairs = PAIRS.map(pair => ({ ...pair }));
  const curtains = CURTAINS.map(curtain => ({ ...curtain }));

  // ------------------------------------------------------------------ shape of the place

  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i++) table[i] = random();
  function lattice(x, y, z) {
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return table[(h ^ (h >>> 16)) & 4095];
  }
  function noise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const a = mix(mix(lattice(ix, iy, iz), lattice(ix + 1, iy, iz), fx),
      mix(lattice(ix, iy + 1, iz), lattice(ix + 1, iy + 1, iz), fx), fy);
    const b = mix(mix(lattice(ix, iy, iz + 1), lattice(ix + 1, iy, iz + 1), fx),
      mix(lattice(ix, iy + 1, iz + 1), lattice(ix + 1, iy + 1, iz + 1), fx), fy);
    return mix(a, b, fz);
  }

  const floorRise = z => -1.35 + (1.2 - Math.max(z, -6.6)) * 0.15 - smooth(0, 1.2, -7 - z) * 0.35;

  const hall = { cx: 0, w: 1, top: 1, base: 0 };
  function hallAt(z) {
    let i = 0;
    while (i < HALL.length - 2 && z < HALL[i + 1][0]) i++;
    const a = HALL[i], b = HALL[i + 1];
    const before = HALL[Math.max(i - 1, 0)], after = HALL[Math.min(i + 2, HALL.length - 1)];
    const t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), t2 = t * t, t3 = t2 * t;
    const curve = k => 0.5 * (2 * a[k] + (b[k] - before[k]) * t
      + (2 * before[k] - 5 * a[k] + 4 * b[k] - after[k]) * t2
      + (3 * a[k] - before[k] - 3 * b[k] + after[k]) * t3);
    hall.cx = curve(1);
    hall.w = Math.max(curve(2), 0.03);
    hall.base = floorRise(z) - 0.15;
    hall.top = Math.max(curve(3), hall.base + 0.05);
  }

  // Wall relief, addressed by direction around the hall. The mesh and the light solver both call
  // this, so a bounce lands on the visible rock and not on an invisible smooth shell. — Claude Opus 5.6
  function relief(c, s, z) {
    return 1 + (noise(c * 1.9 + 7, s * 1.9 + 3, z * 0.55 + 40) - 0.5) * 0.16
      + (noise(c * 5 + 21, s * 5 + 9, z * 1.5 + 60) - 0.5) * 0.055
      - (1 - Math.abs(s)) * 0.016 * Math.abs(Math.sin(z * 4.2 + noise(z, s * 2 + 5, 3) * 3));
  }
  function outsideHall(x, y, z) {
    hallAt(z);
    const c = (x - hall.cx) / hall.w;
    const s = Math.max(y - hall.base, 0) / (hall.top - hall.base);
    const rho = Math.pow(Math.pow(Math.abs(c), POWER) + Math.pow(s, POWER), 1 / POWER);
    if (rho < 0.82) return false;
    if (rho > 1.2) return true;
    return rho > relief(c / rho, s / rho, z);
  }
  function ceilingY(x, z) {
    hallAt(z);
    const c0 = (x - hall.cx) / hall.w, sign = c0 < 0 ? -1 : 1;
    let f = 1, s = 0;
    for (let i = 0; i < 3; i++) {
      const c = clamp(Math.abs(c0) / f, 0, 0.995);
      s = Math.pow(1 - Math.pow(c, POWER), 1 / POWER);
      f = relief(sign * c, s, z);
    }
    return hall.base + (hall.top - hall.base) * s * f;
  }
  function groundY(x, z) {
    hallAt(z);
    return floorRise(z) + smooth(0.55, 1.05, Math.abs(x - hall.cx) / hall.w) * 0.55
      + (noise(x * 0.9 + 11, z * 0.9 + 31, 2) - 0.5) * 0.22 + (noise(x * 3 + 5, z * 3 + 17, 8) - 0.5) * 0.06;
  }
  const lobe = (pool, angle) => Math.abs(Math.sin(pool.lobes * angle * 0.5 + pool.phase)) - 0.62;
  function rimScale(pool, angle, flank) {
    return 1 + 0.10 * lobe(pool, angle) * (1 + 1.2 * flank)
      + 0.12 * (noise(Math.cos(angle) * 1.4 + pool.phase * 9, Math.sin(angle) * 1.4 + 20, pool.lobes) - 0.5);
  }
  function rimHeight(q) {
    for (let i = 0; i < RIM.length - 1; i++) {
      if (q <= RIM[i][0] && q >= RIM[i + 1][0]) {
        return mix(RIM[i][1], RIM[i + 1][1], (RIM[i][0] - q) / (RIM[i][0] - RIM[i + 1][0]));
      }
    }
    return -0.55;
  }
  // Height of whatever a falling drop or a moving beam would meet. waterIndex names the pool. — Claude Opus 5.6
  let waterIndex = -1;
  function surfaceY(x, z) {
    let y = groundY(x, z);
    waterIndex = -1;
    for (let k = 0; k < POOL_COUNT; k++) {
      const pool = PLACES[k], dx = (x - pool.x) / pool.rx, dz = (z - pool.z) / pool.rz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 2.6) continue;
      const q = Math.sqrt(d2) / rimScale(pool, Math.atan2(dz, dx), 0);
      if (q > 1.42) continue;
      const h = q < 0.955 ? pool.y : pool.y + rimHeight(q);
      if (h >= y) { y = h; waterIndex = q < 0.955 ? k : -1; }
    }
    if (z < -7.4 && y < LAKE_LEVEL) { y = LAKE_LEVEL; waterIndex = LAKE; }
    return y;
  }

  for (const c of curtains) {
    const dx = c.bx - c.ax, dz = c.bz - c.az;
    c.span = Math.hypot(dx, dz);
    c.dx = dx / c.span; c.dz = dz / c.span;
    c.nx = -c.dz; c.nz = c.dx;
    c.seed = random() * 50;
    c.top = ceilingY((c.ax + c.bx) / 2, (c.az + c.bz) / 2);
  }
  function curtainLow(c, u) {
    const taper = Math.pow(Math.abs(2 * u - 1), 3.2) * 0.42 * (c.top - c.low);
    return c.low + taper + 0.07 * Math.sin(u * 5 + c.seed) - 0.045 * Math.abs(Math.sin(u * c.folds * Math.PI + c.seed));
  }

  // ------------------------------------------------------------------ shared uniforms

  const vectors = (n, make) => Array.from({ length: n }, make);
  const holeOut = new T.Vector3(-0.5, 0.55, -0.67).normalize();
  const hole = shellPoint(2.41, -5.0, new T.Vector3());
  const U = {
    uTime: { value: 0 }, uEye: { value: new T.Vector3(0, 1, 8) },
    uTurned: { value: new T.Vector2() },
    uA: { value: vectors(SEGMENTS, () => new T.Vector3()) },
    uB: { value: vectors(SEGMENTS, () => new T.Vector3()) },
    uW: { value: new Array(SEGMENTS).fill(0) }, uWet: { value: new Array(SEGMENTS).fill(0) },
    uWake: { value: 0 }, uSun: { value: 1 }, uCharge: { value: 0 }, uFront: { value: 0 }, uTurn: { value: 0 },
    uHole: { value: hole }, uHeart: { value: new T.Vector3(1.6, 0.7, -10) },
    uGem: { value: new T.Vector3(0.7, -0.1, -2.6) },
    uNoise: { value: noiseVolume() }, uMoss: { value: null },
    uMossBox: { value: new T.Vector4(MOSS.x, MOSS.z, 1 / MOSS.w, 1 / MOSS.d) },
    uRing: { value: vectors(RINGS, () => new T.Vector4(0, -99, 0, -99)) },
    uRingK: { value: vectors(RINGS, () => new T.Vector2()) },
    uKnock: { value: vectors(KNOCKS, () => new T.Vector4(0, -99, 0, -99)) },
    uHand: { value: new T.Vector4(0, 0, 0, 0) },
  };

  function shellPoint(angle, z, out) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const cs = Math.sign(c) * Math.pow(Math.abs(c), SQUARE), ss = Math.sign(s) * Math.pow(Math.abs(s), SQUARE);
    const f = relief(cs, Math.max(ss, 0), z);
    hallAt(z);
    return out.set(hall.cx + hall.w * cs * f, hall.base + (hall.top - hall.base) * ss * f, z);
  }

  function noiseVolume() {
    const N = 64, L = 10, cells = new Float32Array(L * L * L), field = new Float32Array(N * N * N);
    for (let i = 0; i < cells.length; i++) cells[i] = random();
    const low = new Int32Array(N), high = new Int32Array(N), blend = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const at = i / N * L, f = at - Math.floor(at);
      low[i] = Math.floor(at); high[i] = (low[i] + 1) % L;
      blend[i] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const x0 = low[x], x1 = high[x], bx = blend[x];
      const y0 = low[y] * L, y1 = high[y] * L, z0 = low[z] * L * L, z1 = high[z] * L * L;
      const a = mix(mix(cells[z0 + y0 + x0], cells[z0 + y0 + x1], bx), mix(cells[z0 + y1 + x0], cells[z0 + y1 + x1], bx), blend[y]);
      const b = mix(mix(cells[z1 + y0 + x0], cells[z1 + y0 + x1], bx), mix(cells[z1 + y1 + x0], cells[z1 + y1 + x1], bx), blend[y]);
      field[o] = mix(a, b, blend[z]);
    }
    const data = new Uint8Array(N * N * N * 4), wrap = N - 1, scale = N / L * 0.5;
    const encode = g => clamp((g * scale * 0.25 + 0.5) * 255, 0, 255);
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const row = z * N * N + y * N, layer = y * N + x;
      data[o * 4] = encode(field[row + ((x + 1) & wrap)] - field[row + ((x - 1) & wrap)]);
      data[o * 4 + 1] = encode(field[z * N * N + ((y + 1) & wrap) * N + x] - field[z * N * N + ((y - 1) & wrap) * N + x]);
      data[o * 4 + 2] = encode(field[((z + 1) & wrap) * N * N + layer] - field[((z - 1) & wrap) * N * N + layer]);
      data[o * 4 + 3] = clamp(field[o] * 255, 0, 255);
    }
    const volume = new T.Data3DTexture(data, N, N, N);
    volume.format = T.RGBAFormat;
    volume.type = T.UnsignedByteType;
    volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping;
    volume.magFilter = T.LinearFilter;
    volume.minFilter = T.LinearMipmapLinearFilter;
    volume.generateMipmaps = true;
    volume.unpackAlignment = 1;
    volume.needsUpdate = true;
    return volume;
  }

  // ------------------------------------------------------------------ mesh building

  const newBook = () => ({ p: [], k: [], t: [], i: [] });
  const dab = { x: 0, y: 0, z: 0, ao: 1, thin: 0, gloss: 0.3, pale: 0, t: 0 };
  function sheet(book, nu, nv, closed, shape) {
    const base = book.p.length / 3, cols = closed ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      dab.ao = 1; dab.thin = 0; dab.gloss = 0.3; dab.pale = 0; dab.t = 0;
      shape(i / nu, j / nv, dab, i, j);
      book.p.push(dab.x, dab.y, dab.z);
      book.k.push(dab.ao, dab.thin, dab.gloss, dab.pale);
      book.t.push(dab.t);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * cols + i, b = base + j * cols + (i + 1) % cols, c = a + cols, d = b + cols;
      book.i.push(a, c, b, b, c, d);
    }
  }
  function bind(book, material, order = 0) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(book.p, 3));
    geometry.setAttribute('aK', new T.Float32BufferAttribute(book.k, 4));
    geometry.setAttribute('aT', new T.Float32BufferAttribute(book.t, 1));
    geometry.setIndex(book.i);
    geometry.computeVertexNormals();
    return place(new T.Mesh(geometry, material), order);
  }
  function place(mesh, order = 0) {
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    root.add(mesh);
    return mesh;
  }
  function paint(vertexShader, fragmentShader, extra = {}) {
    return new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, side: T.DoubleSide, ...extra });
  }

  function spike(book, x, y, z, length, radius, up, nu = 9, nv = 8) {
    const seed = random() * 60, lean = (random() - 0.5) * 0.10 * length;
    sheet(book, nu, nv, true, (u, v, o) => {
      const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
      let r = radius * (up ? Math.pow(1 - v * v, 0.6) : Math.pow(1 - v, 0.72));
      r *= 0.86 + 0.34 * noise(c * 1.3 + seed, v * length * 3 + seed, s * 1.3 + 9) + 0.05 * Math.sin(v * length * 24 + seed);
      r += 0.007;
      o.x = x + c * r + lean * v * v; o.z = z + s * r; o.y = y + (up ? 1 : -1) * v * length;
      o.ao = 0.42 + 0.58 * v; o.gloss = 0.85; o.pale = 0.18 + 0.4 * v; o.thin = 0.10 * v;
    });
  }

  function buildStone() {
    const book = newBook();
    // Nearest things first, so the depth test can reject the hidden rock behind them.
    for (const c of curtains) {
      const nu = 56, tops = new Float32Array(nu + 1);
      for (let i = 0; i <= nu; i++) tops[i] = ceilingY(mix(c.ax, c.bx, i / nu), mix(c.az, c.bz, i / nu)) + 0.25;
      sheet(book, nu, 30, false, (u, v, o, i) => {
        const body = Math.min(v / 0.9, 1), lip = Math.max(v - 0.9, 0) / 0.1;
        const low = curtainLow(c, u), drop = Math.max(tops[i] - low, 0.1);
        const wander = noise(u * 3 + c.seed, body * 1.2 + 3, 7) * 1.5;
        const fold = Math.sin(TAU * c.folds * u + wander);
        const depth = c.sway * (0.25 + 0.75 * body);
        const push = depth * (fold + 0.35 * Math.sin(2 * TAU * c.folds * u + wander * 2 + 1)) - lip * 0.09;
        o.x = mix(c.ax, c.bx, u) + c.nx * push;
        o.z = mix(c.az, c.bz, u) + c.nz * push;
        o.y = mix(tops[i], low, Math.pow(body, 0.9)) - Math.sin(lip * Math.PI) * 0.02;
        o.ao = 0.42 + 0.29 * (fold + 1);
        o.thin = c.thin * smooth(0.02, 0.35, body);
        o.gloss = 0.88; o.pale = c.thin ? 0.1 : 0.0; o.t = body * drop * 7 + u * 1.5;
      });
    }
    for (let k = 0; k < POOL_COUNT; k++) {
      const pool = PLACES[k];
      sheet(book, 88, 14, true, (u, v, o) => {
        const angle = u * TAU, at = v * (RIM.length - 1), row = Math.min(Math.floor(at), RIM.length - 2);
        const q0 = mix(RIM[row][0], RIM[row + 1][0], at - row), h = mix(RIM[row][1], RIM[row + 1][1], at - row);
        const flank = smooth(1.0, 1.32, q0);
        const q = q0 * rimScale(pool, angle, flank) + flank * 0.014 * Math.sin(angle * 70);
        o.x = pool.x + pool.rx * q * Math.cos(angle);
        o.z = pool.z + pool.rz * q * Math.sin(angle);
        o.y = pool.y + (h > 0 ? h * (0.75 + 0.6 * noise(o.x * 4, o.z * 4, k)) : h);
        const crest = smooth(-0.05, 0.03, h);
        o.ao = q0 < 1 ? 0.9 : 0.24 + 0.76 * smooth(-0.46, 0.0, h) * (0.8 + 0.3 * (lobe(pool, angle) + 0.62));
        o.thin = 0.36 * crest; o.gloss = 0.9; o.pale = 0.22 + 0.45 * crest;
      });
    }
    // Two old columns give the hall its scale before any new ones have grown.
    for (const [x, z, radius] of [[-3.75, -1.3, 0.30], [3.75, -1.55, 0.27]]) {
      const low = groundY(x, z) - 0.2, high = ceilingY(x, z) + 0.2, seed = random() * 40;
      sheet(book, 34, 34, true, (u, v, o) => {
        const a = u * TAU, flare = Math.pow(Math.abs(2 * v - 1), 3);
        const r = radius * (0.72 + 0.75 * flare + 0.30 * noise(Math.cos(a) * 1.5 + seed, v * 6, Math.sin(a) * 1.5 + 4)
          + 0.05 * Math.sin(a * 13 + noise(v * 5, seed, 1) * 4) + 0.05 * Math.sin(v * 40));
        o.x = x + Math.cos(a) * r; o.z = z + Math.sin(a) * r; o.y = mix(low, high, v);
        o.ao = 0.62 + 0.38 * (1 - flare); o.gloss = 0.75; o.pale = 0.15;
      });
    }
    // Stalactites. Tips stop short of the view through the arch, so the second hall stays readable.
    for (let made = 0, tries = 0; made < 84 && tries < 600; tries++) {
      const x = -4.6 + random() * 9.2, z = -6.4 + random() * 6.4;
      if (Math.hypot(x - hole.x, z - hole.z) < 1.15) continue;
      hallAt(z);
      if (Math.abs(x - hall.cx) > hall.w * 0.94) continue;
      const roof = ceilingY(x, z), clear = Math.abs(x - 0.7) < 1.7 ? 1.55 : 0.85;
      const length = Math.min((0.16 + Math.pow(random(), 2.2) * 1.5), roof - clear);
      if (length < 0.12) continue;
      spike(book, x, roof + 0.10, z, length + 0.10, random() < 0.3 ? 0.028 : 0.05 + length * 0.09, false);
      made++;
    }
    for (let made = 0, tries = 0; made < 16 && tries < 200; tries++) {
      const side = random() < 0.5 ? -1 : 1, z = -5.6 + random() * 5.4;
      hallAt(z);
      const x = hall.cx + side * hall.w * (0.66 + random() * 0.24), y = surfaceY(x, z);
      if (waterIndex >= 0) continue;
      spike(book, x, y - 0.06, z, 0.18 + random() * 0.55, 0.08 + random() * 0.10, true, 12, 10);
      made++;
    }
    // A short lit chimney, so the opening is a hole through thick rock and not a bright sticker.
    const across = new T.Vector3(0, 1, 0).cross(holeOut).normalize(), upward = holeOut.clone().cross(across);
    // Each strip starts where it leaves the hall, because the wall meets the chimney at a slant.
    const starts = new Float32Array(30);
    for (let i = 0; i < starts.length; i++) {
      const a = i / starts.length * TAU, c = Math.cos(a) * 0.78, s = Math.sin(a) * 0.78;
      let far = -0.55;
      while (far < 0.8 && !outsideHall(hole.x + holeOut.x * far + across.x * c + upward.x * s,
        hole.y + holeOut.y * far + across.y * c + upward.y * s, hole.z + holeOut.z * far + across.z * c + upward.z * s)) far += 0.04;
      starts[i] = far + 0.02;
    }
    sheet(book, 30, 7, true, (u, v, o, i) => {
      const a = u * TAU, r = 0.78 - 0.20 * v + 0.26 * v * (noise(Math.cos(a) * 2 + 3, Math.sin(a) * 2 + 8, v * 2.5) - 0.5);
      const far = mix(starts[i], 1.03, v);
      o.x = hole.x + holeOut.x * far + (across.x * Math.cos(a) + upward.x * Math.sin(a)) * r;
      o.y = hole.y + holeOut.y * far + (across.y * Math.cos(a) + upward.y * Math.sin(a)) * r;
      o.z = hole.z + holeOut.z * far + (across.z * Math.cos(a) + upward.z * Math.sin(a)) * r;
      o.ao = 0.8; o.gloss = 0.2; o.pale = 0.35;
    });
    sheet(book, 84, 70, false, (u, v, o) => {
      const x = mix(-6.2, 6.2, u), z = mix(6.8, -18.2, Math.pow(v, 1.08));
      let open = 1;
      for (let k = 0; k < POOL_COUNT; k++) {
        const pool = PLACES[k], q = Math.hypot((x - pool.x) / pool.rx, (z - pool.z) / pool.rz);
        open = Math.min(open, 0.34 + 0.66 * smooth(1.05, 1.85, q));
      }
      o.x = x; o.z = z; o.y = groundY(x, z); o.ao = open; o.gloss = 0.45; o.pale = 0.05;
    });
    bind(book, paint(STONE_VERTEX, STONE_FRAGMENT), 0);

    const shell = newBook(), point = new T.Vector3();
    sheet(shell, 96, 100, false, (u, v, o) => {
      const z = v < 0.2 ? mix(6.8, 0, v / 0.2) : v < 0.8 ? mix(0, -8.5, (v - 0.2) / 0.6) : mix(-8.5, -18.4, (v - 0.8) / 0.2);
      shellPoint(mix(-0.3, Math.PI + 0.3, u), z, point);
      o.x = point.x; o.y = point.y; o.z = point.z;
      o.ao = 0.62 + 0.38 * smooth(floorRise(z), floorRise(z) + 0.9, point.y);
      o.gloss = 0.35 + 0.3 * noise(point.x, point.y, point.z);
    });
    bind(shell, paint(STONE_VERTEX, STONE_FRAGMENT, { defines: { HOLE: 1 } }), 1);
  }

  function buildWater() {
    const book = newBook();
    for (let k = 0; k < POOL_COUNT; k++) {
      const pool = PLACES[k];
      sheet(book, 72, 6, true, (u, v, o) => {
        const a = u * TAU, q = v * 0.965 * rimScale(pool, a, 0);
        o.x = pool.x + pool.rx * q * Math.cos(a); o.z = pool.z + pool.rz * q * Math.sin(a);
        o.y = pool.y; o.t = v;
      });
    }
    sheet(book, 12, 12, false, (u, v, o) => {
      o.x = mix(-5, 8, u); o.z = mix(-7.35, -18, v); o.y = LAKE_LEVEL; o.t = 0.25;
    });
    bind(book, paint(WATER_VERTEX, WATER_FRAGMENT), 0);
  }

  // Instances keep typed arrays that are edited in place, so play never creates geometry. — Claude Opus 5.6
  function instanced(source, count, attributes, material, order) {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const name of Object.keys(source.attributes)) geometry.setAttribute(name, source.attributes[name]);
    const live = {};
    for (const name of Object.keys(attributes)) {
      const size = attributes[name], attribute = new T.InstancedBufferAttribute(new Float32Array(count * size), size);
      attribute.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      live[name] = attribute;
    }
    geometry.instanceCount = count;
    place(new T.Mesh(geometry, material), order);
    return live;
  }
  function rawGeometry(positions, index, extra = {}) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    for (const name of Object.keys(extra)) geometry.setAttribute(name, new T.Float32BufferAttribute(extra[name][0], extra[name][1]));
    geometry.setIndex(index);
    return geometry;
  }

  // ------------------------------------------------------------------ pairs that can become columns

  function buildPairs() {
    const positions = [], index = [], nu = 26, nv = 34;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) positions.push(i / nu * TAU, j / nv, 0);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      index.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
    const live = instanced(rawGeometry(positions, index), pairs.length * 2, { iRoot: 3, iForm: 4 },
      paint(PAIR_VERTEX, STONE_FRAGMENT, { defines: { GROWN: 1 } }), 0);
    pairs.forEach((pair, i) => {
      pair.ground = surfaceY(pair.x, pair.z) - 0.04;
      pair.roof = ceilingY(pair.x, pair.z) + 0.08;
      pair.total = pair.roof - pair.ground;
      pair.mite = pair.miteGoal = 0.34 + random() * 0.16;
      pair.tite = pair.titeGoal = pair.total - (1.42 + random() * 0.16);
      pair.fuse = 0; pair.joined = false; pair.wait = random() * 1.5; pair.stout = 1; pair.lit = 0;
      pair.seed = random() * 20;
      live.iRoot.setXYZ(i * 2, pair.x, pair.ground, pair.z);
      live.iRoot.setXYZ(i * 2 + 1, pair.x, pair.roof, pair.z);
    });
    return live;
  }
  const bridgeFrom = pool => {
    for (const pair of pairs) if (pair.joined && pair.from === pool) return pair;
    return null;
  };

  function growPairs(dt) {
    pairs.forEach((pair, i) => {
      const lit = lampLevel(pair.x, pair.ground + 0.3, pair.z);
      pair.lit += (lit - pair.lit) * (1 - Math.exp(-3 * dt));
      const warmth = smooth(0.10, 0.5, pair.lit);
      if (!pair.joined) {
        pair.wait -= dt;
        if (pair.wait <= 0) {
          pair.wait = mix(2.2, 0.36, warmth) * (0.85 + random() * 0.3);
          loosen(pair.x, pair.roof - pair.tite - 0.01, pair.z, 0.030, 0.16, 2, pair, 0, 0, 0);
        }
        const ease = 1 - Math.exp(-3.5 * dt);
        pair.mite += (pair.miteGoal - pair.mite) * ease;
        pair.tite += (pair.titeGoal - pair.tite) * ease;
        if (pair.mite + pair.tite >= pair.total - 0.03) {
          pair.joined = true;
          const y = pair.ground + pair.mite;
          knock(pair.x, y, pair.z);
          for (let k = 0; k < 6; k++) loosen(pair.x, y, pair.z, 0.026, k * 0.05, 1, null, (random() - 0.5) * 0.9, 0.5 + random() * 0.6, (random() - 0.5) * 0.9);
        }
      } else {
        pair.fuse += (1 - pair.fuse) * (1 - Math.exp(-1.5 * dt));
        pair.stout = Math.min(pair.stout + warmth * dt * 0.012, 1.45);
        const span = pair.total + 0.02 - pair.mite - pair.tite;
        if (span > 0) pair.mite += span * (1 - Math.exp(-2 * dt));
      }
      const radius = pair.radius * pair.stout * (1 + 0.3 * pair.fuse);
      pairLive.iForm.setXYZW(i * 2, pair.mite, radius, pair.fuse, pair.seed);
      pairLive.iForm.setXYZW(i * 2 + 1, -pair.tite, radius, pair.fuse, pair.seed);
    });
    pairLive.iForm.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the light path

  // Hold sunlight in any of the near pools to grow a prism. A tap turns
  // it, including on a return visit after the sun has moved. A drag always
  // keeps its original meaning. The facets are one shared draw. — GPT-6.3 Astra
  const prisms = zonePlay ? vectors(FAR_POOL, () => ({ growth: 0, turned: false, turn: 0, glint: 0 })) : [];
  const gems = zonePlay && instanced(new T.OctahedronGeometry(1), FAR_POOL, { iPrism: 4, iFacet: 3 }, paint(`
    attribute vec4 iPrism;
    attribute vec3 iFacet;
    varying vec3 vF;
    varying vec3 vN;
    varying vec3 vP;
    void main() {
      float a = iFacet.x, s = sin(a), c = cos(a);
      mat3 swivel = mat3(c,0.,s, 0.,1.,0., -s,0.,c);
      vec3 shape = vec3(.16,.245,.096);
      vec3 p = swivel * (position * shape);
      p.y += .16;
      p.x += p.y * (iFacet.y - .5) * .5;
      vP = iPrism.xyz + p * iPrism.w;
      vN = normalize(swivel * (normal / shape));
      vF = iFacet;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(vP,1.);
    }
  `, `${LIGHT_GLSL}
    varying vec3 vF;
    varying vec3 vN;
    varying vec3 vP;
    void main() {
      vec3 n = normalize(vN);
      float face = abs(dot(normalize(uEye - vP), n));
      vec3 colour = mix(vec3(1.,.42,.08),vec3(.04,.78,1.15),vF.y);
      vec3 c = colour * (.28 + .68 * face + vF.z + .48 * max(n.y,0.));
      c += pow(1. - min(face,1.), 3.) * vec3(.75,.92,1.) + vec3(vF.z*.48);
      gl_FragColor = vec4(settleTone(c),1.);
      #include <colorspace_fragment>
    }
  `), 1);
  let tapPrism = -1, nearPrism = -1;
  function lightPrisms(dt) {
    for (let i = 0; i < FAR_POOL; i++) {
      const pool = PLACES[i], crystal = prisms[i];
      let light = 0;
      for (let j = 0; j < 3; j++) {
        const node = j ? landings[j - 1] : spot;
        if ((j ? node.pool : home) !== i) continue;
        const gap = Math.hypot(node.p.x - pool.x, node.p.z - pool.z);
        light += U.uW.value[j * 2] * node.wet * (1 - smooth(0.52, 0.82, gap));
      }
      const before = crystal.growth;
      crystal.growth = Math.min(1, before + dt * light * 1.12);
      if (before < 1 && crystal.growth === 1) {
        crystal.glint = 1;
        ring(pool.x, pool.y, pool.z, 0.8);
      }
      crystal.turn += ((crystal.turned ? 1 : 0) - crystal.turn) * (1 - Math.exp(-6 * dt));
      crystal.glint *= Math.exp(-3 * dt);
      const t = U.uTime.value + i * 1.23, ready = crystal.growth === 1;
      const size = crystal.growth ** 2 * (1 + crystal.glint * 0.22);
      gems.iPrism.setXYZW(i, pool.x, pool.y, pool.z, size);
      gems.iFacet.setXYZ(i, t * 0.58 + crystal.turn * 2.48, crystal.turn,
        crystal.glint + (ready ? 0.22 * Math.max(0, Math.sin(t * 2.9)) ** 5 : 0) + (i === nearPrism ? 0.4 : 0));
    }
    gems.iPrism.needsUpdate = gems.iFacet.needsUpdate = true;
  }

  // A crystal sticks up out of the water. Test its shape along the same
  // viewing ray as the pointer, including clicks above the rim. — GPT-6.3 Astra
  function crystalAtHand() {
    let pick = -1, best = 1;
    for (let i = 0; i < prisms.length; i++) {
      if (prisms[i].growth < 1) continue;
      const p = PLACES[i], depth = (p.z - E.z) / Math.min(-0.01, D.z);
      const dx = E.x + depth * D.x - p.x, dy = E.y + depth * D.y - p.y;
      const score = (dx / 0.33) ** 2 + ((dy - 0.13) / 0.33) ** 2;
      if (score < best) { pick = i; best = score; }
    }
    return pick;
  }

  const E = new T.Vector3(0, 1, 8), D = new T.Vector3(0, 0, -1);
  const newNode = () => ({ p: new T.Vector3(), v: new T.Vector3(), hit: new T.Vector3(), solid: 0, wet: 1, pool: 3 });
  const spot = newNode(), landings = [newNode(), newNode()], throws = [newNode(), newNode()], tail = newNode();
  const rest = new T.Vector3(PLACES[3].x, 0, PLACES[3].z), offered = new T.Vector3();
  let home = 3, carrying = false, quiet = 0, driftClock = 9, routeAt = 0, shiver = 0, dragged = 0;

  // Exact critically damped motion: it cannot overshoot, ring or go unstable at a long frame, which
  // is the whole answer to "ease between pools without snapping back and forth". — Claude Opus 5.6
  function settle(node, key, target, omega, dt) {
    const away = node.p[key] - target, fade = Math.exp(-omega * dt);
    const carry = (node.v[key] + omega * away) * dt;
    node.v[key] = (node.v[key] - omega * carry) * fade;
    node.p[key] = target + (away + carry) * fade;
  }
  function slide(node, x, z, omega, dt) {
    settle(node, 'x', x, omega, dt);
    settle(node, 'z', z, omega, dt);
    const y = surfaceY(node.p.x, node.p.z), wet = waterIndex >= 0 ? 1 : 0;
    node.p.y += (y - node.p.y) * (1 - Math.exp(-16 * dt));
    node.wet += (wet - node.wet) * (1 - Math.exp(-9 * dt));
  }
  function castToRock(from, aim, out) {
    let dx = aim.x - from.x, dy = aim.y - from.y, dz = aim.z - from.z;
    const length = Math.hypot(dx, dy, dz) || 1;
    dx /= length; dy /= length; dz /= length;
    let near = 0.5, far = -1;
    for (let t = 0.7; t < 16; t += 0.2) {
      if (outsideHall(from.x + dx * t, from.y + dy * t, from.z + dz * t)) { far = t; break; }
      near = t;
    }
    if (far < 0) far = near = length;
    for (let i = 0; i < 6; i++) {
      const middle = (near + far) / 2;
      if (outsideHall(from.x + dx * middle, from.y + dy * middle, from.z + dz * middle)) far = middle; else near = middle;
    }
    return out.set(from.x + dx * far, from.y + dy * far, from.z + dz * far);
  }

  function solvePath(dt) {
    let pool = home, from = spot.p;
    const place0 = PLACES[home];
    // Moving inside one pool leans the whole chain, so small gestures steer as well as large ones.
    const leanX = clamp((spot.p.x - place0.x) / place0.rx, -1, 1), leanZ = clamp((spot.p.z - place0.z) / place0.rz, -1, 1);
    for (let b = 0; b < 2; b++) {
      const prism = prisms[pool], turned = prism?.turned;
      const column = turned ? null : bridgeFrom(pool), face = throws[b], landing = landings[b], aim = FACES[pool];
      U.uTurned.value.setComponent(b, prism?.turn ?? 0);
      const shake = shiver * 0.16 * Math.sin(U.uTime.value * 5.2 + b * 1.7);
      const omega = 4.6 - b * 1.1;
      const aimX = turned ? PLACES[TURNED[pool]].x * 1.4 : aim[0];
      settle(face, 'x', (column ? column.x : aimX + leanX * 0.75) + shake, omega, dt);
      settle(face, 'y', column ? column.ground + 0.95 : aim[1], omega, dt);
      settle(face, 'z', column ? column.z : aim[2] + leanZ * 0.5, omega, dt);
      face.solid += ((column ? 1 : 0) - face.solid) * (1 - Math.exp(-3 * dt));
      castToRock(from, face.p, face.hit).lerp(face.p, face.solid);
      pool = column ? column.to : turned ? TURNED[pool] : NEXT[pool];
      const next = PLACES[pool];
      landing.pool = pool;
      slide(landing, next.x - leanX * next.rx * 0.38 + shake * 0.6, next.z + leanZ * next.rz * 0.34, omega - 0.5, dt);
      from = landing.p;
    }
    const last = FACES[pool];
    settle(tail, 'x', last[0], 2.6, dt); settle(tail, 'y', last[1], 2.6, dt); settle(tail, 'z', last[2], 2.6, dt);
    castToRock(from, tail.p, tail.hit);

    const A = U.uA.value, B = U.uB.value, W = U.uW.value, wet = U.uWet.value;
    A[0].copy(hole).addScaledVector(holeOut, 0.35); B[0].copy(spot.p);
    A[1].copy(spot.p); B[1].copy(throws[0].hit);
    A[2].copy(throws[0].hit); B[2].copy(landings[0].p);
    A[3].copy(landings[0].p); B[3].copy(throws[1].hit);
    A[4].copy(throws[1].hit); B[4].copy(landings[1].p);
    A[5].copy(landings[1].p); B[5].copy(tail.hit);
    // Water passes the light on and dry rim swallows it, so crossing a rim dims the far bounces.
    W[0] = U.uSun.value;
    W[1] = W[0] * 0.86 * spot.wet;
    W[2] = W[1] * 0.87;
    W[3] = W[2] * 0.84 * landings[0].wet;
    W[4] = W[3] * 0.87;
    W[5] = W[4] * 0.58 * landings[1].wet;
    wet[0] = spot.wet; wet[2] = landings[0].wet; wet[4] = landings[1].wet;
  }

  // The same landing places, read on the CPU by growing stone and rings on the roof. — Claude Opus 5.6
  function lampLevel(x, y, z) {
    const W = U.uW.value;
    let total = 0;
    for (let i = 0; i < 3; i++) {
      const p = i ? landings[i - 1].p : spot.p;
      const d2 = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
      total += W[i * 2] / (d2 * 1.2 + 0.25);
    }
    return total;
  }

  const route = [3, 4, 0, 5, 3, 2, 4, 1];
  function steerSun(frame, dt) {
    let omega = 5;
    if (carrying) {
      let best = home, bestScore = poolScore(home) * 0.72;
      for (let k = 0; k < FAR_POOL; k++) {
        const score = poolScore(k);
        if (score < bestScore) { best = k; bestScore = score; }
      }
      home = best;
      placeOn(home, rest);
      omega = 6.2;
      driftClock = 6;
    } else if (quiet > 12) {
      // Left alone, the sun moves on by itself, slowly, and the garden follows it.
      omega = 0.6;
      driftClock -= dt;
      if (driftClock <= 0) {
        routeAt = (routeAt + 1) % route.length;
        if (route[routeAt] === home) routeAt = (routeAt + 1) % route.length;
        home = route[routeAt];
        driftClock = 18 + random() * 7;
      }
      const p = PLACES[home], t = U.uTime.value;
      rest.set(p.x + p.rx * 0.42 * Math.sin(t * 0.11), 0, p.z + p.rz * 0.40 * Math.sin(t * 0.083 + 1));
    }
    let x = rest.x, z = rest.z;
    if (!carrying && quiet <= 12) {
      // Hovering only leans the light, which hints that it can be taken hold of.
      placeOn(home, offered);
      const dx = offered.x - rest.x, dz = offered.z - rest.z, length = Math.hypot(dx, dz) || 1;
      const reach = Math.min(length, 0.13) * presence / length;
      x += dx * reach; z += dz * reach;
      omega = 3;
    }
    const oldX = spot.p.x, oldZ = spot.p.z;
    slide(spot, x, z, omega, dt);
    if (carrying && spot.wet > 0.5) {
      dragged += Math.hypot(spot.p.x - oldX, spot.p.z - oldZ);
      if (dragged > 0.34) { dragged = 0; ring(spot.p.x, PLACES[home].y, spot.p.z, 0.32); }
    }
    if (frame.released && Math.hypot(spot.v.x, spot.v.z) > 1.2) ring(rest.x, PLACES[home].y, rest.z, 0.7);
    shiver *= Math.exp(-1.3 * dt);
  }
  // Angle between the pointer ray and a pool, so nearness is judged as the visitor sees it. — Claude Opus 5.6
  function poolScore(k) {
    const p = PLACES[k], x = p.x - E.x, y = p.y - E.y, z = p.z - E.z;
    const t = Math.max(x * D.x + y * D.y + z * D.z, 0.1);
    return Math.max(x * x + y * y + z * z - t * t, 0) / (t * t);
  }
  function placeOn(k, out) {
    const p = PLACES[k], flat = (p.z - E.z) / Math.min(D.z, -0.05);
    let x = E.x + D.x * flat, z = p.z - p.rz * 0.5;
    if (D.y < -0.02) {
      const t = (p.y - E.y) / D.y;
      if (t > 0 && t < 30) { x = E.x + D.x * t; z = E.z + D.z * t; }
    }
    let a = (x - p.x) / p.rx, b = (z - p.z) / p.rz;
    const length = Math.hypot(a, b);
    if (length > 0.62) { a *= 0.62 / length; b *= 0.62 / length; }
    return out.set(p.x + a * p.rx, p.y, p.z + b * p.rz);
  }

  // ------------------------------------------------------------------ drops, rings and knocks

  let knockAt = 0;
  function knock(x, y, z) {
    U.uKnock.value[knockAt].set(x, y, z, U.uTime.value);
    knockAt = (knockAt + 1) % KNOCKS;
  }
  function ring(x, y, z, strength) {
    const rings = U.uRing.value, power = U.uRingK.value, now = U.uTime.value;
    let slot = 0, weakest = Infinity;
    for (let i = 0; i < RINGS; i++) {
      const left = power[i].x * Math.exp(-(now - rings[i].w) * 0.72);
      if (left < weakest) { weakest = left; slot = i; }
    }
    // A faint ambient drip never cuts short a ring the visitor made.
    if (weakest > strength * 0.6) return;
    rings[slot].set(x, y, z, now);
    power[slot].set(strength, clamp(0.38 + lampLevel(x, y, z) * 0.55, 0.38, 1.7));
    if (Math.hypot(x - spot.p.x, z - spot.p.z) < 1.1) shiver = Math.min(shiver + strength * 0.8, 1.2);
  }

  const DROPS = 72, drops = vectors(DROPS, () => ({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, wait: 0, hang: 1, kind: 0, pair: null }));
  // kind 0 is loosened by hand, 1 is splash, 2 lays stone, 3 is the cave's own slow drip. — Claude Opus 5.6
  function loosen(x, y, z, size, wait, kind, pair, vx, vy, vz) {
    for (const drop of drops) {
      if (drop.live) continue;
      drop.live = true; drop.x = x; drop.y = y; drop.z = z; drop.size = size;
      drop.wait = wait; drop.hang = Math.max(wait, 0.001); drop.kind = kind; drop.pair = pair;
      drop.vx = vx; drop.vy = vy; drop.vz = vz;
      if (kind === 0 || kind === 3) {
        // Loosened water drifts just enough to find a pool, so a shaken curtain always rings one.
        let near = 0, nearest = Infinity;
        for (let k = 0; k < FAR_POOL; k++) {
          const d = Math.hypot(PLACES[k].x - x, PLACES[k].z - z);
          if (d < nearest) { nearest = d; near = k; }
        }
        const p = PLACES[near], time = Math.sqrt(2 * Math.max(y - p.y, 0.2) / GRAVITY);
        drop.vx = clamp((p.x + (random() - 0.5) * p.rx * 1.1 - x) / time, -0.75, 0.75);
        drop.vz = clamp((p.z + (random() - 0.5) * p.rz * 1.1 - z) / time, -0.75, 0.75);
      }
      return;
    }
  }
  function crown(x, y, z, count, force) {
    for (let k = 0; k < count; k++) {
      const a = (k + random()) / count * TAU, out = force * (0.25 + random() * 0.25);
      loosen(x, y + 0.03, z, 0.013 + random() * 0.010, 0, 1, null, Math.cos(a) * out, force * (0.8 + random() * 0.6), Math.sin(a) * out);
    }
  }
  let seep = 0.8;
  function runDrops(dt) {
    seep -= dt;
    if (seep <= 0) {
      seep = 0.9 + random() * 1.5;
      const p = PLACES[Math.floor(random() * FAR_POOL)];
      const x = p.x + (random() - 0.5) * p.rx, z = p.z + (random() - 0.5) * p.rz;
      loosen(x, Math.min(ceilingY(x, z) - 0.3, 2.6), z, 0.022, 0.4, 3, null, 0, 0, 0);
    }
    for (let i = 0; i < DROPS; i++) {
      const drop = drops[i];
      let shown = 0;
      if (drop.live) {
        shown = drop.size;
        if (drop.wait > 0) {
          drop.wait -= dt;
          shown *= 1 - 0.8 * Math.max(drop.wait, 0) / drop.hang;
        } else {
          drop.vy -= GRAVITY * dt;
          drop.x += drop.vx * dt; drop.y += drop.vy * dt; drop.z += drop.vz * dt;
          const floor = drop.kind === 2 ? drop.pair.ground + drop.pair.mite : drop.y < 0.6 ? surfaceY(drop.x, drop.z) : -99;
          if (drop.y <= floor) { land(drop, floor); shown = 0; }
        }
      }
      dropLive.iDrop.setXYZW(i, drop.x, drop.y, drop.z, shown);
      dropLive.iFall.setX(i, drop.wait > 0 ? 0 : drop.vy);
    }
    dropLive.iDrop.needsUpdate = true;
    dropLive.iFall.needsUpdate = true;
  }
  function land(drop, y) {
    const pool = drop.kind === 2 ? -1 : waterIndex;
    drop.live = false;
    if (drop.kind === 2) {
      const pair = drop.pair, gain = smooth(0.10, 0.42, pair.lit), room = pair.total - pair.titeGoal - pair.miteGoal;
      if (gain > 0.02 && !pair.joined) {
        pair.miteGoal += Math.min(0.034 * gain, Math.max(room, 0) + 0.01);
        pair.titeGoal += Math.min(0.013 * gain, Math.max(room, 0) + 0.004);
      }
      return;
    }
    if (pool < 0 || drop.kind === 1) return;
    ring(drop.x, y, drop.z, drop.kind === 3 ? 0.34 : 0.55 + drop.size * 9);
    if (drop.kind === 0) crown(drop.x, y, drop.z, 2, 0.75);
  }

  // ------------------------------------------------------------------ the hand

  const hit = { x: 0, y: 0, z: 0, kind: 'vault', curtain: null, u: 0 };
  const contact = new T.Vector3(), lastAim = new T.Vector3(), handMove = new T.Vector3();
  let presence = 0, flare = 0, grab = 0, met = false, pressX = 0, pressY = 0;

  const solidAt = (x, y, z) => (y < 0.6 && y < surfaceY(x, z)) || outsideHall(x, y, z);
  // Finds what the pointer is really touching: a drapery, a pool, the floor or the vault. — Claude Opus 5.6
  function probe() {
    let limit = 26;
    hit.kind = 'vault'; hit.curtain = null;
    for (const c of curtains) {
      const facing = D.x * c.nx + D.z * c.nz;
      if (Math.abs(facing) < 1e-4) continue;
      const t = ((c.ax - E.x) * c.nx + (c.az - E.z) * c.nz) / facing;
      if (t < 1 || t > limit) continue;
      const u = ((E.x + D.x * t - c.ax) * c.dx + (E.z + D.z * t - c.az) * c.dz) / c.span;
      if (u < -0.03 || u > 1.03 || E.y + D.y * t < curtainLow(c, clamp(u, 0, 1)) - 0.08) continue;
      limit = t; hit.kind = 'curtain'; hit.curtain = c; hit.u = clamp(u, 0.03, 0.97);
    }
    let near = 1.2;
    for (let t = 1.44; t < limit; t += 0.24) {
      if (solidAt(E.x + D.x * t, E.y + D.y * t, E.z + D.z * t)) {
        let far = t;
        for (let i = 0; i < 5; i++) {
          const middle = (near + far) / 2;
          if (solidAt(E.x + D.x * middle, E.y + D.y * middle, E.z + D.z * middle)) far = middle; else near = middle;
        }
        limit = far; hit.curtain = null; hit.kind = 'vault';
        const x = E.x + D.x * far, z = E.z + D.z * far, ground = surfaceY(x, z);
        if (E.y + D.y * far < ground + 0.12) hit.kind = waterIndex >= 0 ? 'pool' : 'floor';
        break;
      }
      near = t;
    }
    hit.x = E.x + D.x * limit; hit.y = E.y + D.y * limit; hit.z = E.z + D.z * limit;
  }

  function strike() {
    knock(hit.x, hit.y, hit.z);
    flare = 1;
    if (hit.kind === 'pool') {
      ring(hit.x, hit.y, hit.z, 1);
      crown(hit.x, hit.y, hit.z, 6, 1.15);
      return;
    }
    const c = hit.curtain;
    for (let k = 0; k < (c ? 9 : 5); k++) {
      let x = hit.x + (random() - 0.5) * 0.7, z = hit.z + (random() - 0.5) * 0.5, y;
      if (c) {
        const u = clamp(hit.u + (random() - 0.5) * 0.6, 0.03, 0.97);
        x = mix(c.ax, c.bx, u) + c.nx * 0.07; z = mix(c.az, c.bz, u) + c.nz * 0.07; y = curtainLow(c, u) - 0.02;
      } else y = hit.kind === 'vault' ? hit.y - 0.06 : Math.min(ceilingY(x, z) - 0.1, 2.4);
      loosen(x, y, z, 0.030 + random() * 0.020, 0.04 + k * 0.065, 0, null, 0, 0, 0);
    }
  }

  function readHand(frame, dt) {
    E.copy(frame.camera.position);
    D.copy(frame.aim).sub(E).normalize();
    E.applyMatrix4(intoCave);
    D.transformDirection(intoCave);
    U.uEye.value.copy(E);
    if (!met) { lastAim.copy(frame.aim); met = true; }
    handMove.copy(frame.aim).sub(lastAim).divideScalar(Math.max(dt, 0.004)).clampLength(0, 7);
    lastAim.copy(frame.aim);
    const speed = handMove.length();
    presence = Math.max(presence * Math.exp(-0.45 * dt), Math.min(speed * 0.8, 1));
    flare *= Math.exp(-2.4 * dt);
    probe();
    if (zonePlay) nearPrism = crystalAtHand();

    if (frame.pressed) {
      pressX = frame.x; pressY = frame.y;
      tapPrism = nearPrism;
      // Water and floor take the sun at once. Stone overhead answers with drops first, and only a
      // hold or a drag from there picks the sun up, so a tap on a curtain stays a tap.
      carrying = hit.kind === 'pool' || hit.kind === 'floor';
      strike();
    }
    if (tapPrism >= 0 && (frame.age > 0.35 || Math.hypot(frame.x - pressX, frame.y - pressY) > 0.075)) tapPrism = -1;
    if (tapPrism >= 0 && frame.released) {
      const crystal = prisms[tapPrism], pool = PLACES[tapPrism];
      crystal.turned = !crystal.turned;
      crystal.glint = 1;
      ring(pool.x, pool.y, pool.z, 1.2);
      crown(pool.x, pool.y, pool.z, 6, 1.1);
      home = tapPrism;
      rest.set(pool.x, pool.y, pool.z);
      carrying = false;
      tapPrism = -1;
    }
    if (frame.down && !carrying && (frame.age > 0.28 || Math.hypot(frame.x - pressX, frame.y - pressY) > 0.06)) carrying = true;
    quiet = frame.down || frame.pressed ? 0 : quiet + dt;

    const hand = U.uHand.value, follow = 1 - Math.exp(-14 * dt);
    hand.x += (hit.x - D.x * 0.12 - hand.x) * follow;
    hand.y += (hit.y - D.y * 0.12 - hand.y) * follow;
    hand.z += (hit.z - D.z * 0.12 - hand.z) * follow;
    hand.w = 0.24 * presence + 0.75 * flare + (frame.down ? 0.18 : 0);
  }

  // ------------------------------------------------------------------ moss, ferns and tufts

  const cells = MOSS.cols * MOSS.rows;
  const sown = new Float32Array(cells), green = new Float32Array(cells), aged = new Float32Array(cells);
  const mossBytes = new Uint8Array(cells * 2);
  const mossTexture = new T.DataTexture(mossBytes, MOSS.cols, MOSS.rows, T.RGFormat, T.UnsignedByteType);
  mossTexture.magFilter = mossTexture.minFilter = T.LinearFilter;
  mossTexture.unpackAlignment = 1;
  mossTexture.needsUpdate = true;
  U.uMoss.value = mossTexture;

  const mossIndex = (x, z) => clamp(Math.floor((z - MOSS.z) / MOSS.d * MOSS.rows), 0, MOSS.rows - 1) * MOSS.cols
    + clamp(Math.floor((x - MOSS.x) / MOSS.w * MOSS.cols), 0, MOSS.cols - 1);

  // Light sows and moss follows a few seconds later, so even a quick drag leaves a trail that greens
  // behind it. The map is tiny and uploads eight times a second. — Claude Opus 5.6
  let mossClock = 0;
  function growMoss(dt) {
    mossClock += dt;
    if (mossClock < 0.125) return;
    const step = mossClock, W = U.uW.value;
    mossClock = 0;
    for (let j = 0, o = 0; j < MOSS.rows; j++) for (let i = 0; i < MOSS.cols; i++, o++) {
      const x = MOSS.x + (i + 0.5) / MOSS.cols * MOSS.w, z = MOSS.z + (j + 0.5) / MOSS.rows * MOSS.d;
      let light = 0;
      for (let k = 0; k < 3; k++) {
        const p = k ? landings[k - 1].p : spot.p, dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
        if (d2 < 1.7) light += W[k * 2] * (1 - smooth(0.35, 1.7, d2));
      }
      if (light > 0.02) {
        sown[o] = Math.min(sown[o] + light * step * 1.1, 1);
        aged[o] = Math.max(aged[o] - light * step * 0.7, 0);
      } else if (green[o] > 0.2) {
        aged[o] = Math.min(aged[o] + step / 48, 1);
        // Only fully golden moss thins, and slowly, so a visit's work is never wiped away.
        if (aged[o] >= 1) sown[o] = Math.max(sown[o] - step / 260, 0.36);
      }
      green[o] += clamp(sown[o] - green[o], -step * 0.02, step * 0.30);
      mossBytes[o * 2] = green[o] * 255;
      mossBytes[o * 2 + 1] = aged[o] * 255;
    }
    mossTexture.needsUpdate = true;
  }

  const FERNS = 66, HANGING = 9, TUFTS = 300;
  const fernSpots = [], tuftSpots = [];
  function chooseSpot(low, high) {
    for (let tries = 0; tries < 40; tries++) {
      const pool = PLACES[Math.floor(random() * POOL_COUNT)], a = random() * TAU;
      const q = mix(low, high, random()) * rimScale(pool, a, 0);
      const x = pool.x + pool.rx * q * Math.cos(a), z = pool.z + pool.rz * q * Math.sin(a), y = surfaceY(x, z);
      if (waterIndex < 0) return { x, y: y - 0.012, z, cell: mossIndex(x, z), grown: 0 };
    }
    return { x: -2.6, y: groundY(-2.6, 0.2), z: 0.2, cell: mossIndex(-2.6, 0.2), grown: 0 };
  }

  function buildGarden() {
    const p = [], index = [];
    const vertex = (s, across, turn) => p.push(s, across, turn) / 3 - 1;
    for (let f = 0; f < 5; f++) {
      const turn = f / 5 * TAU + random() * 0.5;
      for (let j = 0; j < 10; j++) {
        const s = 0.15 + 0.08 * j, length = 0.25 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8) * 0.97), 0.8);
        for (const side of [-1, 1]) {
          const a = vertex(s, 0, turn), b = vertex(s + 0.045, side * length * 0.5, turn);
          const c = vertex(s + 0.04, side * length, turn), d = vertex(s - 0.012, side * length * 0.45, turn);
          index.push(a, b, c, a, c, d);
        }
      }
      for (let j = 0; j < 8; j++) {
        const w = 0.012 * (1 - j / 9), a = vertex(j / 8, -w, turn), b = vertex(j / 8, w, turn);
        const c = vertex((j + 1) / 8, -w * 0.8, turn), d = vertex((j + 1) / 8, w * 0.8, turn);
        index.push(a, b, c, b, d, c);
      }
    }
    const ferns = instanced(rawGeometry(p, index), FERNS, { iSpot: 4, iLife: 4, iDroop: 1 }, paint(FERN_VERTEX, FERN_FRAGMENT), 0);
    const across = new T.Vector3(0, 1, 0).cross(holeOut).normalize(), upward = holeOut.clone().cross(across);
    for (let i = 0; i < FERNS; i++) {
      const hanging = i < HANGING;
      let at;
      if (hanging) {
        const a = i / HANGING * TAU, r = 0.52;
        at = { x: hole.x + (across.x * Math.cos(a) + upward.x * Math.sin(a)) * r - holeOut.x * 0.1,
          y: hole.y + (across.y * Math.cos(a) + upward.y * Math.sin(a)) * r - holeOut.y * 0.1,
          z: hole.z + (across.z * Math.cos(a) + upward.z * Math.sin(a)) * r - holeOut.z * 0.1, cell: 0, grown: 1, hanging };
      } else at = chooseSpot(1.05, 1.34);
      fernSpots.push(at);
      ferns.iSpot.setXYZW(i, at.x, at.y, at.z, hanging ? 0.36 + random() * 0.2 : 0.24 + random() * 0.24);
      ferns.iLife.setXYZW(i, at.grown, 0, random() * TAU, random() * TAU);
      ferns.iDroop.setX(i, hanging ? 1 : 0);
    }
    const dome = new T.SphereGeometry(1, 8, 3, 0, TAU, 0, Math.PI / 2);
    dome.deleteAttribute('uv');
    const tufts = instanced(dome, TUFTS, { iSpot: 4, iLife: 4 }, paint(TUFT_VERTEX, TUFT_FRAGMENT), 0);
    for (let i = 0; i < TUFTS; i++) {
      const at = chooseSpot(0.985, 1.30);
      tuftSpots.push(at);
      tufts.iSpot.setXYZW(i, at.x, at.y, at.z, 0.030 + random() * random() * 0.075);
      tufts.iLife.setXYZW(i, 0, 0, random() * TAU, 0);
    }
    return { ferns, tufts };
  }
  function tendGarden(dt) {
    const step = (spots, live, first, start, rate) => {
      for (let i = first; i < spots.length; i++) {
        const at = spots[i], goal = smooth(start, start + 0.45, green[at.cell]);
        at.grown += (goal - at.grown) * (1 - Math.exp(-rate * dt));
        live.iLife.setX(i, at.grown);
        live.iLife.setY(i, aged[at.cell]);
      }
      live.iLife.needsUpdate = true;
    };
    step(fernSpots, garden.ferns, HANGING, 0.42, 0.75);
    step(tuftSpots, garden.tufts, 0, 0.30, 1.1);
  }

  // ------------------------------------------------------------------ dust

  const MOTES = 520;
  const motePos = new Float32Array(MOTES * 3), moteVel = new Float32Array(MOTES * 3), moteLost = new Float32Array(MOTES);
  function seedMote(i) {
    const A = U.uA.value, B = U.uB.value, W = U.uW.value;
    let total = 0;
    for (let k = 0; k < SEGMENTS; k++) total += (W[k] + 0.05) * A[k].distanceTo(B[k]);
    let pick = random() * total, seg = 0;
    for (; seg < SEGMENTS - 1; seg++) {
      pick -= (W[seg] + 0.05) * A[seg].distanceTo(B[seg]);
      if (pick <= 0) break;
    }
    const t = random(), a = A[seg], b = B[seg], o = i * 3;
    motePos[o] = mix(a.x, b.x, t) + (random() - 0.5) * BEAM * 2.2;
    motePos[o + 1] = mix(a.y, b.y, t) + (random() - 0.5) * BEAM * 2.2;
    motePos[o + 2] = mix(a.z, b.z, t) + (random() - 0.5) * BEAM * 2.2;
    moteVel[o] = moteVel[o + 1] = moteVel[o + 2] = 0;
    moteLost[i] = -random() * 0.5;
  }
  function beamGap2(x, y, z) {
    const A = U.uA.value, B = U.uB.value;
    let best = Infinity;
    for (let k = 0; k < SEGMENTS; k++) {
      const a = A[k], b = B[k], ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z;
      const t = clamp(((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / Math.max(ex * ex + ey * ey + ez * ez, 1e-4), 0, 1);
      const dx = a.x + ex * t - x, dy = a.y + ey * t - y, dz = a.z + ez * t - z;
      best = Math.min(best, dx * dx + dy * dy + dz * dz);
    }
    return best;
  }
  // The pointer is treated as a stick through the whole depth of the room, so passing it across the
  // shaft on screen always stirs the dust there. Unlit dust is invisible, which lets lost grains
  // rejoin the light without a pop. — Claude Opus 5.6
  function stirDust(dt) {
    const now = U.uTime.value, drag = Math.exp(-1.5 * dt), pushing = handMove.lengthSq() > 0.02;
    for (let i = 0; i < MOTES; i++) {
      const o = i * 3;
      let x = motePos[o], y = motePos[o + 1], z = motePos[o + 2];
      if (pushing) {
        const depth = (x - E.x) * D.x + (y - E.y) * D.y + (z - E.z) * D.z;
        const rx = x - E.x - D.x * depth, ry = y - E.y - D.y * depth, rz = z - E.z - D.z * depth;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 < 0.3) {
          const f = (1 - d2 / 0.3) * dt * 1.4 * depth / 8;
          moteVel[o] += (handMove.x - ry * 5 * Math.sign(handMove.x)) * f;
          moteVel[o + 1] += (handMove.y + rx * 5 * Math.sign(handMove.x)) * f;
          moteVel[o + 2] += (handMove.x * 0.3 + rz) * f;
        }
      }
      moteVel[o] = moteVel[o] * drag + Math.sin(now * 0.31 + i * 1.7 + y * 3) * 0.022 * dt;
      moteVel[o + 1] = moteVel[o + 1] * drag + (Math.sin(now * 0.27 + i * 2.3 + x * 3) * 0.020 - 0.006) * dt;
      moteVel[o + 2] = moteVel[o + 2] * drag + Math.sin(now * 0.23 + i * 3.1) * 0.018 * dt;
      motePos[o] = x += moteVel[o] * dt;
      motePos[o + 1] = y += moteVel[o + 1] * dt;
      motePos[o + 2] = z += moteVel[o + 2] * dt;
      if (beamGap2(x, y, z) > BEAM * BEAM * 1.7) {
        moteLost[i] += dt;
        if (moteLost[i] > 0.35) seedMote(i);
      }
      moteLive.setXYZ(i, motePos[o], motePos[o + 1], motePos[o + 2]);
    }
    moteLive.needsUpdate = true;
  }

  // ------------------------------------------------------------------ moths

  const MOTHS = 38;
  const moths = vectors(MOTHS, (_, i) => ({
    p: new T.Vector3(-1.5 + (random() - 0.5) * 2, -0.2 + random() * 0.8, -0.5 + (random() - 0.5) * 1.4),
    v: new T.Vector3(), node: i % 9 < 5 ? 0 : i % 9 < 7 ? 1 : 2, turn: random() * TAU, spin: (0.5 + random() * 0.8) * (random() < 0.5 ? -1 : 1),
    reach: 0.22 + random() * 0.5, lift: random() * 0.45, beat: random() * TAU, rate: 21 + random() * 7,
    size: 0.062 + random() * 0.034, yaw: random() * TAU, rest: 3 + random() * 9, side: random() * TAU, perch: -1, sit: 0,
  }));
  function buildMoths() {
    const p = [], wing = [], index = [];
    const fan = (points, side) => {
      const base = p.length / 3;
      for (const [x, z] of points) { p.push(x * side, 0, z); wing.push(side, x); }
      for (let i = 1; i < points.length - 1; i++) index.push(base, base + i, base + i + 1);
    };
    for (const side of [-1, 1]) {
      fan([[0, 0.02], [0, 0.20], [0.46, 0.56], [0.88, 0.56], [1.0, 0.40], [0.80, 0.06], [0.42, -0.06]], side);
      fan([[0, -0.02], [0.42, -0.04], [0.76, -0.10], [0.74, -0.42], [0.50, -0.62], [0.22, -0.55], [0, -0.22]], side);
    }
    const base = p.length / 3;
    for (const [x, y, z] of [[0, 0, 0.38], [0.055, 0, 0.06], [0, 0.06, 0.06], [-0.055, 0, 0.06], [0, -0.05, 0.06], [0, 0, -0.42]]) { p.push(x, y, z); wing.push(0, 0); }
    for (let i = 0; i < 4; i++) {
      const a = base + 1 + i, b = base + 1 + (i + 1) % 4;
      index.push(base, a, b, base + 5, b, a);
    }
    return instanced(rawGeometry(p, index, { aWing: [wing, 2] }), MOTHS, { iFly: 4, iBeat: 3 }, paint(MOTH_VERTEX, MOTH_FRAGMENT), 0);
  }
  const wish = new T.Vector3();
  function flyMoths(dt) {
    const handFast = handMove.length() > 1.4;
    for (let i = 0; i < MOTHS; i++) {
      const m = moths[i], node = m.node ? landings[m.node - 1] : spot, pool = m.node ? node.pool : home;
      const still = node.v.x * node.v.x + node.v.z * node.v.z < 0.05 && node.wet > 0.6;
      let scared = false;
      if (handFast) {
        const depth = (m.p.x - E.x) * D.x + (m.p.y - E.y) * D.y + (m.p.z - E.z) * D.z;
        const rx = m.p.x - E.x - D.x * depth, ry = m.p.y - E.y - D.y * depth, rz = m.p.z - E.z - D.z * depth;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 < 0.09) {
          scared = true;
          const kick = 5 * dt / Math.sqrt(d2 + 0.01);
          m.v.x += rx * kick * 2; m.v.y += ry * kick * 2 + dt * 2; m.v.z += rz * kick * 2;
        }
      }
      if (m.perch >= 0 && (scared || m.perch !== pool || !still)) { m.perch = -1; m.rest = 5 + random() * 11; }
      m.turn += m.spin * dt;
      if (m.perch < 0) {
        const p = PLACES[pool];
        const landing = still && (m.rest -= dt) < 0 && pool < LAKE;
        if (landing) {
          const q = 1.01 * rimScale(p, m.side, 0);
          wish.set(p.x + p.rx * q * Math.cos(m.side), p.y + 0.06, p.z + p.rz * q * Math.sin(m.side));
        } else {
          const wide = m.reach * (1 + U.uWake.value * 0.9);
          wish.set(node.p.x + Math.cos(m.turn) * wide, node.p.y + 0.22 + m.lift * (1 + U.uWake.value * 1.6) + 0.10 * Math.sin(m.turn * 1.7 + i), node.p.z + Math.sin(m.turn) * wide * 0.8);
        }
        wish.sub(m.p);
        const gap = wish.length();
        if (landing && gap < 0.035) { m.perch = pool; m.v.set(0, 0, 0); m.side = random() * TAU; } else {
          const flutter = landing ? 0.25 : 1.0;
          m.v.addScaledVector(wish, 5.5 * dt);
          m.v.x += Math.sin(m.beat * 0.23 + i) * flutter * dt * 1.4;
          m.v.y += Math.sin(m.beat * 0.31 + i * 2) * flutter * dt * 1.8;
          m.v.multiplyScalar(Math.exp(-(landing ? 4.2 : 2.6) * dt)).clampLength(0, 1.5);
          m.p.addScaledVector(m.v, dt);
          let swing = Math.atan2(m.v.x, m.v.z) - m.yaw;
          swing -= Math.round(swing / TAU) * TAU;
          m.yaw += swing * (1 - Math.exp(-5 * dt));
        }
      }
      m.sit += ((m.perch >= 0 ? 1 : 0) - m.sit) * (1 - Math.exp(-6 * dt));
      m.beat += dt * mix(m.rate, 1.0, m.sit);
      const wingAngle = mix(0.25 + 0.95 * Math.sin(m.beat), 0.85 + 0.42 * Math.sin(m.beat), m.sit);
      mothLive.iFly.setXYZW(i, m.p.x, m.p.y, m.p.z, m.yaw);
      mothLive.iBeat.setXYZ(i, wingAngle, m.size, mix(0.35, 0, m.sit));
    }
    mothLive.iFly.needsUpdate = true;
    mothLive.iBeat.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the crystal chamber

  function buildBlades() {
    const p = [], n = [], data = [];
    const axis = new T.Vector3(), sideA = new T.Vector3(), sideB = new T.Vector3(), centre = new T.Vector3();
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), normal = new T.Vector3(), edge = new T.Vector3();
    const profile = [[0, 0.02], [0.05, 1], [0.93, 0.92], [1, 0.02]];
    const blade = (x0, y0, z0, x1, y1, z1, radius) => {
      axis.set(x1 - x0, y1 - y0, z1 - z0);
      const twist = random() * TAU, tone = random(), order = clamp((-(z0 + z1) / 2 - 7.4) / 5.6, 0, 1);
      sideA.set(Math.cos(twist), 0.2, Math.sin(twist)).cross(axis).normalize();
      sideB.copy(axis).cross(sideA).normalize();
      const corner = (row, i, out) => {
        const angle = i / 6 * TAU, r = radius * profile[row][1];
        return out.set(x0, y0, z0).addScaledVector(axis, profile[row][0])
          .addScaledVector(sideA, Math.cos(angle) * r).addScaledVector(sideB, Math.sin(angle) * r * 0.5);
      };
      const facet = (r0, i0, r1, i1, r2, i2) => {
        corner(r0, i0, a); corner(r1, i1, b); corner(r2, i2, c);
        normal.copy(b).sub(a).cross(edge.copy(c).sub(a)).normalize();
        centre.set(x0, y0, z0).addScaledVector(axis, (profile[r0][0] + profile[r1][0] + profile[r2][0]) / 3);
        if (normal.dot(edge.copy(a).sub(centre)) < 0) normal.negate();
        for (const [point, row, i] of [[a, r0, i0], [b, r1, i1], [c, r2, i2]]) {
          p.push(point.x, point.y, point.z); n.push(normal.x, normal.y, normal.z);
          data.push(profile[row][0], order, tone, i / 6);
        }
      };
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
        facet(row, i, row + 1, i, row, i + 1);
        facet(row, i + 1, row + 1, i, row + 1, i + 1);
      }
    };
    // The first few lean through the arch, so dark slabs are already a question from the main hall.
    blade(-1.35, -0.5, -7.3, 0.55, 1.95, -8.5, 0.15);
    blade(3.15, -0.5, -7.2, 1.95, 2.0, -8.7, 0.17);
    blade(2.7, -0.6, -8.6, -0.7, 1.75, -9.7, 0.20);
    blade(-0.5, -0.6, -9.4, 3.1, 1.95, -10.5, 0.23);
    blade(0.95, -0.7, -10.2, 2.3, 2.7, -11.4, 0.20);
    blade(4.0, -0.4, -9.5, 0.3, 1.0, -11.0, 0.16);
    blade(1.5, -0.6, -8.2, 1.15, 1.3, -8.9, 0.10);
    for (let i = 0; i < 34; i++) {
      const x = -1.9 + random() * 6.6, z = -8.7 - random() * 4.6, lean = (random() - 0.5) * 2.2 + (1.4 - x) * 0.35;
      const length = 0.9 + random() * 2.3, rise = 0.55 + random() * 0.75;
      const scale = length / Math.hypot(lean, rise, 0.5);
      blade(x, -0.55, z, x + lean * scale, -0.55 + rise * scale, z + (random() - 0.6) * scale, 0.045 + random() * random() * 0.13);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    geometry.setAttribute('aBlade', new T.Float32BufferAttribute(data, 4));
    place(new T.Mesh(geometry, paint(BLADE_VERTEX, BLADE_FRAGMENT)), 0);
  }

  let awake = false, everWoken = false;
  function wakeChamber(dt) {
    const W = U.uW.value, charge = U.uCharge, wake = U.uWake, front = U.uFront;
    let arriving = 0;
    for (let b = 0; b < 2; b++) {
      const landing = landings[b], far = PLACES[FAR_POOL];
      if (landing.pool === FAR_POOL && Math.hypot(landing.p.x - far.x, landing.p.z - far.z) < 0.7) arriving = Math.max(arriving, W[2 + b * 2]);
    }
    charge.value = clamp(charge.value + (arriving > 0.1 ? arriving * 0.62 : -0.09) * dt, 0, 1);
    if (charge.value >= 1 && !awake) {
      awake = everWoken = true;
      if (wake.value < 0.25) front.value = 0;
    }
    if (charge.value < 0.3) awake = false;
    if (awake) front.value = Math.min(front.value + dt * 2.5, 16);
    // Once woken the blades keep a little of the light for the rest of the visit.
    const goal = awake ? 1 : (everWoken ? 0.13 : 0);
    wake.value += (goal - wake.value) * (1 - Math.exp(-(goal > wake.value ? 1.2 : 0.4) * dt));
    // The scattered points sweep the roof as the beam moves, as they would from turning crystal.
    U.uTurn.value = U.uTime.value * 0.012 + (spot.p.x * 0.10 + spot.p.z * 0.06);
  }

  // ------------------------------------------------------------------ smaller parts

  function buildBeam() {
    const p = [], index = [];
    for (let s = 0; s < SEGMENTS; s++) for (let j = 0; j <= 10; j++) {
      const at = p.length / 3;
      p.push(s, j / 10, -1, s, j / 10, 1);
      if (j < 10) index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
    place(new T.Mesh(rawGeometry(p, index), paint(BEAM_VERTEX, BEAM_FRAGMENT, {
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, forceSinglePass: true,
    })), 5);
  }
  function buildDust() {
    const quad = rawGeometry([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
    const live = instanced(quad, MOTES, { iMote: 4 }, paint(MOTE_VERTEX, MOTE_FRAGMENT, {
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, forceSinglePass: true,
    }), 6);
    for (let i = 0; i < MOTES; i++) live.iMote.setW(i, 0.0045 + random() * random() * 0.011);
    return live.iMote;
  }
  function buildDrops() {
    const ball = new T.SphereGeometry(1, 8, 6);
    ball.deleteAttribute('uv');
    return instanced(ball, DROPS, { iDrop: 4, iFall: 1 }, paint(DROP_VERTEX, DROP_FRAGMENT), 0);
  }

  // The makers' seed sits inside a boss of flowstone beside the back pools. The stone is opaque until
  // light passes near, then turns to amber glass around a dark ribbed shape. — Claude Opus 5.6
  function buildSeed() {
    const x = -2.35, z = -1.95, y = surfaceY(x, z) - 0.05;
    const boss = newBook();
    sheet(boss, 44, 22, true, (u, v, o) => {
      const a = u * TAU, shoulder = Math.pow(1 - Math.pow(v, 2.4), 0.52);
      const r = 0.33 * shoulder * (0.90 + 0.05 * Math.sin(a * 9 + v * 3) + 0.05 * Math.sin(v * 26) + 0.14 * noise(Math.cos(a) * 1.4 + 2, v * 3, Math.sin(a) * 1.4 + 6)) + 0.004;
      o.x = x + Math.cos(a) * r; o.z = z + Math.sin(a) * r * 0.86; o.y = y + v * 0.62;
      o.ao = 0.5 + 0.5 * smooth(0, 0.3, v); o.thin = 0.92; o.gloss = 0.95; o.pale = 0.5; o.t = v * 9;
    });
    bind(boss, paint(STONE_VERTEX, STONE_FRAGMENT, { defines: { BOSS: 1 }, transparent: true, forceSinglePass: true }), 3);
    const seed = newBook();
    sheet(seed, 48, 18, true, (u, v, o) => {
      const a = u * TAU, rib = Math.pow(Math.abs(Math.cos(a * 3)), 14);
      const r = 0.056 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.68)), 0.85) * (1 + 0.16 * rib) + 0.0008;
      o.x = Math.cos(a) * r; o.z = Math.sin(a) * r; o.y = (v - 0.42) * 0.18; o.t = rib;
    });
    const mesh = bind(seed, paint(SEED_VERTEX, SEED_FRAGMENT), 0);
    mesh.position.set(x + 0.03, y + 0.31, z + 0.10);
    mesh.rotation.set(0.12, 0.4, -0.34);
  }

  function buildSky() {
    const disc = new T.Mesh(new T.CircleGeometry(1.7, 24), paint(SKY_VERTEX, SKY_FRAGMENT));
    disc.position.copy(hole).addScaledVector(holeOut, 1.05);
    disc.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), holeOut.clone().negate());
    place(disc, 2);
    // The one soft glow in the room: daylight blooming at the edge of the opening.
    const bloom = glow(0xcfe6ff, 1.7, 0.26);
    bloom.position.copy(hole).addScaledVector(holeOut, -0.35);
    bloom.renderOrder = 4;
    root.add(bloom);
  }

  function buildArch() {
    const book = newBook();
    sheet(book, 150, 12, true, (u, v, o) => {
      const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
      const square = Math.pow(c ** 4 + s ** 4, -0.25);
      const below = Math.max(-s, 0), above = Math.max(s, 0);
      let inner = 1 - 0.045 - 0.05 * Math.max(-c, 0) - 0.03 * above + 0.17 * below * below;
      inner -= 0.10 * (noise(c * 3 + 5, s * 3 + 5, 1) - 0.35) + 0.035 * (noise(c * 11 + 9, s * 11 + 4, 2) - 0.5);
      inner -= 0.13 * above * Math.pow(noise(c * 17 + 30, 4, 6), 5);
      const body = Math.min(v / 0.6, 1), lip = Math.max(v - 0.6, 0) / 0.4;
      const r = square * (mix(2.6, inner + 0.03, 1 - (1 - body) ** 2) - 0.03 * Math.sin(lip * Math.PI * 0.5) + 0.05 * lip * lip);
      o.x = c * r; o.y = s * r;
      o.z = 0.10 * body * noise(c * 5 + 2, s * 5 + 2, body * 3) - 0.75 * lip * lip - 0.05 * lip;
    });
    const mesh = bind(book, paint(ARCH_VERTEX, ARCH_FRAGMENT), -2);
    root.remove(mesh);
    mesh.position.z = 3;
    scene.add(mesh);
    return mesh;
  }

  buildStone();
  buildWater();
  const pairLive = buildPairs();
  const dropLive = buildDrops();
  const garden = buildGarden();
  const mothLive = buildMoths();
  buildBlades();
  buildSeed();
  buildSky();
  buildBeam();
  const moteLive = buildDust();
  const arch = buildArch();

  // The sun has been here before: old golden moss marks where it went, fresh green where it
  // rests. — Claude Opus 5.6
  function plantHistory() {
    for (const [k, amount, gold] of [[0, 0.78, 1], [5, 0.70, 0.9], [6, 0.55, 1], [3, 0.92, 0]]) {
      const pool = PLACES[k];
      for (let j = 0, o = 0; j < MOSS.rows; j++) for (let i = 0; i < MOSS.cols; i++, o++) {
        const x = MOSS.x + (i + 0.5) / MOSS.cols * MOSS.w - pool.x + (k === 3 ? 0.2 : 0.45);
        const z = MOSS.z + (j + 0.5) / MOSS.rows * MOSS.d - pool.z;
        const cover = amount * (1 - smooth(0.5, 1.45, Math.hypot(x, z * 1.2)));
        if (cover > green[o]) { green[o] = sown[o] = cover; aged[o] = gold; }
      }
    }
    for (const at of fernSpots) if (!at.hanging) at.grown = smooth(0.42, 0.87, green[at.cell]);
    for (const at of tuftSpots) at.grown = smooth(0.30, 0.75, green[at.cell]);
  }

  plantHistory();
  // Two very long steps carry every damped value to rest, so the first frame is already composed.
  slide(spot, rest.x, rest.z, 5, 20);
  solvePath(20);
  solvePath(20);
  for (let i = 0; i < MOTES; i++) seedMote(i);

  return {
    update(frame) {
      const dt = clamp(frame.dt, 0, 0.05);
      U.uTime.value = frame.time;
      U.uSun.value = 0.94 + 0.06 * Math.sin(frame.time * 0.13);
      readHand(frame, dt);
      steerSun(frame, dt);
      solvePath(dt);
      if (zonePlay) lightPrisms(dt);
      wakeChamber(dt);
      growPairs(dt);
      runDrops(dt);
      growMoss(dt);
      tendGarden(dt);
      stirDust(dt);
      flyMoths(dt);

      const near = frame.half * 5 / 8;
      arch.scale.set(near * frame.aspect, near, 1);

      // While the sun is carried, the Wand holds the light itself. Otherwise it touches real stone.
      const close = carrying && poolScore(home) < 0.02 ? 1 : 0;
      grab += (close - grab) * (1 - Math.exp(-9 * dt));
      contact.set(mix(hit.x, spot.p.x, grab), mix(hit.y, spot.p.y + 0.02, grab), mix(hit.z, spot.p.z, grab));
      if (!frame.down) carrying = false;
      return contact.applyMatrix4(root.matrixWorld);
    },
  };
}
