import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Cooling River: heat leaves and shape stays.
// Ethan wants a place that answers the hand at once and remembers what it did. Here the hand
// only ever takes heat away. Dams, floods, glass, rain, gardens and the new volcano all follow
// from where the melt can still go. — Claude Opus 5.6

// The host camera is level, so the land is pitched towards it. That shows the column tops and
// the whole staircase while the far valley keeps a lower, calmer horizon. — Claude Opus 5.6
const PITCH = 0.25, CP = Math.cos(PITCH), SP = Math.sin(PITCH);
const COLS = 70, ROWS = 40, CELLS = COLS * ROWS;
const SX = 0.24, SZ = SX * Math.sqrt(3) / 2, X0 = -8.34, Z0 = -5.5;
const STEP = 1 / 120;          // fixed step for the melt, small enough for the explicit flow to stay stable
const FILM = 0.012;            // thinner melt than this clings instead of flowing
const FEED = 1.15;             // melt arriving at the head of the river, in cell-heights per second
const SHARDS = 230, DROPS = 190, PUFFS = 64, CLOUD = 13, RAIN = 260, PLANTS = 170;
const SKATERS = 7, SPANS = 6, KNOCKS = 6;
const SEED_TALL = 0.62;        // height of the column that hides the seed
const HEX = [[1, 0], [0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// One tile feeds every surface. RG is slope, B is height and A is the distance to the nearest
// plate edge. It is mipmapped because grazing rock shimmers without it. — Claude Opus 5.6
function makeNoise(random) {
  const N = 256, height = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  let amp = 1;
  for (const per of [4, 8, 16, 32, 64]) {
    const lattice = Float32Array.from({ length: per * per }, random);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * per, v = y / N * per, i = u | 0, j = v | 0;
      let a = u - i, b = v - j;
      a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10);
      const i1 = (i + 1) % per, j1 = (j + 1) % per;
      height[y * N + x] += amp * mix(mix(lattice[j * per + i], lattice[j * per + i1], a),
        mix(lattice[j1 * per + i], lattice[j1 * per + i1], a), b);
    }
    amp *= 0.5;
  }
  let low = 1e9, high = -1e9;
  for (const h of height) { low = Math.min(low, h); high = Math.max(high, h); }
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - low) / (high - low);
  const M = 9, px = Float32Array.from({ length: M * M }, random), py = Float32Array.from({ length: M * M }, random);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    const gx = height[y * N + (x + 1) % N] - height[y * N + (x + N - 1) % N];
    const gy = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x];
    // Warp the plate edges a little so rafts of crust look torn, not drawn. — Claude Opus 5.6
    const u = x / N * M + (height[k] - 0.5) * 0.8;
    const v = y / N * M + (height[((y + 77) % N) * N + (x + 31) % N] - 0.5) * 0.8;
    const ci = Math.floor(u), cj = Math.floor(v);
    let f1 = 9, f2 = 9;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const q = ((cj + b + M) % M) * M + (ci + a + M) % M;
      const d = Math.hypot(ci + a + px[q] - u, cj + b + py[q] - v);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    data[k * 4] = clamp(127.5 + gx * 1000, 0, 255);
    data[k * 4 + 1] = clamp(127.5 + gy * 1000, 0, 255);
    data[k * 4 + 2] = height[k] * 255;
    data[k * 4 + 3] = clamp((f2 - f1) * 1.5, 0, 1) * 255;
  }
  const tile = new T.DataTexture(data, N, N, T.RGBAFormat);
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.magFilter = T.LinearFilter; tile.minFilter = T.LinearMipmapLinearFilter;
  tile.generateMipmaps = true; tile.anisotropy = 8; tile.needsUpdate = true;
  return tile;
}

// Shared colour and light. The heat ramp drops green much faster than red, because a dim orange
// reads as brown and brown would kill the vermilion river. — Claude Opus 5.6
const LIB = `
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uCam;
const vec3 CR_DAWN=vec3(.5793,.3862,-.7177);
const vec3 CR_FILL=vec3(-.5025,.6030,.6196);
vec3 crHeat(float t){
  t=clamp(t,0.,1.15);
  vec3 c=vec3(.34,.0035,.0015)*smoothstep(.04,.34,t);
  c=mix(c,vec3(1.20,.088,.010),smoothstep(.28,.60,t));
  c=mix(c,vec3(1.80,.47,.045),smoothstep(.58,.86,t));
  return mix(c,vec3(2.3,1.38,.54),smoothstep(.84,1.09,t));
}
vec3 crView(vec3 v){
  return vec3(v.x,${CP.toFixed(6)}*v.y-${SP.toFixed(6)}*v.z,${SP.toFixed(6)}*v.y+${CP.toFixed(6)}*v.z);
}
float crFres(float c){return .035+.965*pow(clamp(1.-c,0.,1.),5.);}
vec3 crAir(vec3 d){
  float e=d.y-.092, u=max(e,0.);
  float side=.5+.5*dot(d.xz,vec2(.34,-.94))/max(length(d.xz),.001);
  vec3 c=mix(vec3(.140,.067,.245),vec3(.016,.012,.058),smoothstep(.10,.78,u));
  c=mix(c,vec3(.50,.175,.33),exp(-u*10.)*(.30+.70*side));
  c=mix(c,vec3(1.22,.52,.38),exp(-u*30.)*side*side*.82);
  return mix(c,vec3(.075,.036,.105),1.-smoothstep(-.42,.0,e));
}
vec3 crEnv(vec3 r){
  vec3 w=crView(r), c=crAir(w);
  c=mix(c,vec3(.018,.010,.024),smoothstep(.0,.35,-w.y)*.85);
  float b=(w.y+.10)/.17;
  return c+vec3(1.15,.115,.016)*exp(-b*b)*smoothstep(-.2,.7,-w.z);
}
vec3 crFog(vec3 c,float dist){
  return mix(c,vec3(.225,.098,.228),1.-exp(-max(dist-8.6,0.)*.047));
}
vec3 crRoll(vec3 c){return 1.-exp(-max(c,0.)*1.3);}
vec3 crGlass(vec3 N,vec3 V,vec3 p){
  vec4 g=texture2D(uNoise,p.xz*.43+p.y*vec2(.31,.47));
  // Broken obsidian keeps shallow curved ripples from the blow. — Claude Opus 5.6
  float rip=sin(length(p.xz*vec2(1.,.7)+vec2(p.y*.8,-p.y))*31.+g.b*8.);
  N=normalize(N+vec3(rip*.045+(g.x-.5)*.16,rip*.03,(g.y-.5)*.16));
  float c=max(dot(N,V),0.); vec3 r=reflect(-V,N);
  vec3 col=vec3(.007,.005,.011)+crEnv(r)*(crFres(c)+.05);
  col+=vec3(2.1,1.0,.86)*pow(max(dot(r,CR_DAWN),0.),48.)*.8;
  return col+vec3(.055,.022,.070)*pow(clamp(1.-c,0.,1.),2.);
}
`;
const FINISH = 'gl_FragColor=vec4(crRoll(col),1.);\n#include <colorspace_fragment>\n';

// Every column and every shard is a polygon with its own six corners, carried per instance.
// Neighbouring columns share jittered corners, so the pavement is irregular like real basalt
// yet still fits together exactly. — Claude Opus 5.6
const CORNERS = `
attribute vec4 aC0,aC1,aC2;
vec2 crCorner(float i){
  return i<.5?aC0.xy:i<1.5?aC0.zw:i<2.5?aC1.xy:i<3.5?aC1.zw:i<4.5?aC2.xy:aC2.zw;
}`;

// position = (face, end of edge, ring). aSkin = (drop, normal turn, bevel mask, bottom flag).
const COLUMN_VERT = `${LIB}${CORNERS}
attribute vec4 aSkin,aCell,aState,aLight;
uniform vec4 uKnock[${KNOCKS}];
varying vec3 vP,vN;
varying vec4 vState,vLight;
varying vec3 vTpl;
varying float vPulse;
void main(){
  vec2 a=crCorner(position.x), b=crCorner(position.x>4.5?0.:position.x+1.);
  vec2 rel=mix(a,b,position.y)*position.z, e=b-a;
  vec2 lean=vec2(fract(aCell.w*17.31)-.5,fract(aCell.w*41.77)-.5)*.17;
  float pulse=0.;
  for(int i=0;i<${KNOCKS};i++){
    vec4 k=uKnock[i]; float age=uTime-k.z;
    if(k.w>0.&&age>0.&&age<2.4){
      float x=(length(aCell.xy-k.xy)-age*2.5)*3.6;
      pulse+=k.w*exp(-x*x-age*1.7);
    }
  }
  float top=aState.x+pulse*.085;
  float y=aSkin.w>.5?top-aCell.z:top-aSkin.x+dot(rel,lean);
  vec2 away=normalize(vec2(e.y,-e.x)+1e-6);
  vN=normalize(mix(vec3(-lean.x,1.,-lean.y),vec3(away.x,0.,away.y),aSkin.y));
  vP=vec3(aCell.x+rel.x,y,aCell.y+rel.y);
  vState=aState; vLight=aLight; vPulse=pulse;
  vTpl=vec3(aSkin.z,max(top-y,0.),aCell.w);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;

const COLUMN_FRAG = `${LIB}
uniform vec4 uHand;
varying vec3 vP,vN;
varying vec4 vState,vLight;
varying vec3 vTpl;
varying float vPulse;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float top=smoothstep(.5,.93,N.y), drop=vTpl.y, hash=vTpl.z;
  vec2 across=normalize(vec2(-N.z,N.x)+1e-5);
  vec4 wall=texture2D(uNoise,vec2(dot(vP.xz,across)*1.2+hash*3.1,vP.y*2.9+hash*7.3));
  vec4 face=texture2D(uNoise,vP.xz*1.37+hash*.21), g=mix(wall,face,top);
  vec4 big=texture2D(uNoise,vP.xz*.19+.37);
  // Cooling joints: broad chisel bands around each column, never a clean stripe. — Claude Opus 5.6
  float band=sin(vP.y*34.+hash*40.+wall.b*7.);
  N=normalize(N+vec3((g.x-.5)*.55*top,((wall.y-.5)*.75+band*.075)*(1.-top),(g.y-.5)*.55*top));

  float ash=top*smoothstep(.42,.72,big.b*.6+face.b*.42+hash*.12-.05);
  vec3 alb=mix(vec3(.017,.015,.022),vec3(.050,.043,.059),g.b*.75+hash*.25);
  alb=mix(alb,vec3(.115,.098,.130),ash*.72);
  alb*=mix(1.,.80+.20*band,(1.-top)*.7);

  float cover=smoothstep(1.,1.22,vState.z+face.b*.42+.22*hash*vState.z)*top;
  vec3 green=mix(vec3(.022,.085,.016),vec3(.135,.265,.055),face.b);
  green=mix(green,vec3(.46,.50,.43),smoothstep(.66,.78,texture2D(uNoise,vP.xz*3.1).b)*.75);
  alb=mix(alb,green,cover);

  float ao=mix(1./(1.+drop*2.1),1.,top)*mix(1.,.55,vTpl.x);
  float wet=vState.w*(1.-cover);
  alb*=1.-.42*wet;
  vec3 light=vec3(.40,.29,.60)*(.45+.55*N.y);
  light+=vec3(1.70,.78,.70)*max(dot(N,CR_DAWN),0.)*1.05;
  light+=vec3(.30,.30,.62)*max(dot(N,CR_FILL),0.)*.62;
  vec3 col=alb*light*ao;

  // Even dry basalt has a skin. At this grazing angle it carries the dawn. — Claude Opus 5.6
  col+=crEnv(reflect(-V,N))*crFres(dot(N,V))*(.20+.62*wet)*ao*(1.-cover*.8)*(1.-ash*.45);

  // The river is the only strong light. Its direction and level come from the simulation, so a
  // rising pool really lights the walls above it. — Claude Opus 5.6
  float lift=vP.y-vLight.w, near=exp(-max(lift,0.)*2.5);
  float warm=vLight.z*mix(.52,.17,top)+max(dot(N.xz,vLight.xy),0.)*2.7;
  col+=(alb*4.+.020)*vec3(2.05,.235,.028)*warm*near*mix(1.,.8,vTpl.x);

  // Cracks glow in slow veins near the melt. Lighting every joint equally looked like a grid
  // on a screen, not hot ground. — Claude Opus 5.6
  float vein=smoothstep(.40,.64,big.b+.10*sin(uTime*.21+big.a*8.));
  float crack=vTpl.x*(vein*smoothstep(.10,.70,vLight.z)+vPulse*1.3*smoothstep(.02,.25,vLight.z+.03));
  col+=crHeat(.22+.62*min(crack,1.2))*min(crack,1.);

  float s=vState.y, hot=s*(.62+.48*g.b)+s*.28*smoothstep(.0,.22,drop)-s*top*.16;
  col+=crHeat(hot)*smoothstep(.02,.16,s)*mix(.95,.62,top);

  // The beam is cold: rime grows out from the hand over bare stone. — Claude Opus 5.6
  float reach=length(vP.xz-uHand.xy)/max(uHand.z,.05);
  float rime=uHand.w*smoothstep(.36,.62,face.a*.55+face.b*.45+.55-reach*.75)*(1.-smoothstep(.8,1.15,reach));
  col+=vec3(.20,.25,.37)*rime*mix(.35,1.,top)*(1.-min(s*1.6,1.));
  col=crFog(col,dist);
  ${FINISH}
}`;

// aSurf = (height, heat, depth, chill). aFlow = (velocity, slope).
const LAVA_VERT = `${LIB}
attribute vec4 aSurf,aFlow;
varying vec3 vP,vN;
varying vec4 vSurf;
varying vec2 vVel;
varying float vSteep;
void main(){
  vP=vec3(position.x,aSurf.x+position.y,position.z);
  vN=vec3(-aFlow.z,1.,-aFlow.w);
  vSurf=aSurf; vVel=aFlow.xy;
  vSteep=max(length(aFlow.zw),step(.5,-position.y)*3.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;

// Crust rides the melt with two crossfaded flow phases. Height joins the pattern coordinate, so
// the same skin keeps moving as it pours over a lip instead of smearing. — Claude Opus 5.6
const LAVA_FRAG = `${LIB}
uniform vec4 uHand;
uniform float uSurge;
varying vec3 vP,vN;
varying vec4 vSurf;
varying vec2 vVel;
varying float vSteep;
void main(){
  if(vSurf.z<.006)discard;
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float fall=smoothstep(.55,2.2,vSteep);
  vec2 p=vP.xz-vec2(.34,.94)*vP.y*.62;
  vec2 vel=vVel+vec2(.34,.94)*fall*.55;
  float a=fract(uTime*.52), b=fract(uTime*.52+.5), w=abs(a*2.-1.);
  vec2 ua=p-vel*(a-.5)*1.9, ub=p-vel*(b-.5)*1.9+.43;
  vec4 plate=mix(texture2D(uNoise,ua*.41),texture2D(uNoise,ub*.41),w);
  vec4 fine=mix(texture2D(uNoise,ua*1.63+.2),texture2D(uNoise,ub*1.63+.2),w);
  float heat=vSurf.y, chill=clamp(vSurf.w,0.,1.);
  float reach=length(vP.xz-uHand.xy)/max(uHand.z,.05);
  chill=max(chill,uHand.w*(1.-smoothstep(.35,1.1,reach)));
  float edge=smoothstep(.006,.060,vSurf.z), speed=length(vel);
  float crust=(1.04-heat)*1.25+chill*1.15+(1.-edge)*.42-speed*.30-fall*.55+(plate.b-.52)*1.25-uSurge*.25;
  crust=clamp(crust,0.,1.);
  float gap=mix(.62,.035,crust);
  float skin=smoothstep(gap,gap+.16,plate.a*.86+fine.a*.14)*smoothstep(.06,.42,crust);
  // White-gold shows only in the moving heart. Margins cool through red to black. — Claude Opus 5.6
  float melt=heat*(.74+.24*fine.b)+.17*fall+.09*speed-.30*(1.-edge)-chill*.42+uSurge*.08;
  melt-=.14*smoothstep(.0,.55,plate.b-.28)*(1.-fall);
  float rim=(1.-smoothstep(.0,.16,plate.a-gap))*.10;
  float skinHeat=(.12+.20*heat+rim)*(1.-chill*.75)+(fine.b-.5)*.20*(1.-chill*.6);
  N=normalize(N+vec3((plate.x-.5)*.55+(fine.x-.5)*.65,0.,(plate.y-.5)*.55+(fine.y-.5)*.65)*(.25+.75*skin));
  vec3 light=vec3(.40,.29,.60)*(.45+.55*N.y)+vec3(1.7,.78,.7)*max(dot(N,CR_DAWN),0.)*1.1;
  vec3 stone=mix(vec3(.013,.012,.018),vec3(.042,.036,.050),fine.b)*light;
  stone+=crEnv(reflect(-V,N))*crFres(dot(N,V))*.42;
  stone+=crHeat(skinHeat)*.8;
  vec3 col=mix(crHeat(melt),stone,skin);
  col=crFog(col,dist-heat*1.5);
  ${FINISH}
}`;

// Glass made by the hand. Pieces lie edge to edge while they craze, then each flies as itself.
const SHARD_VERT = `${LIB}${CORNERS}
attribute vec4 aSkin,aPlace,aTurn;
attribute vec3 aHot;
varying vec3 vP;
varying float vEdge;
varying vec3 vHot;
void main(){
  vec2 a=crCorner(position.x), b=crCorner(position.x>4.5?0.:position.x+1.);
  vec2 rel=mix(a,b,position.y)*position.z;
  vec3 v=vec3(rel.x,aSkin.x*aPlace.w,rel.y)*aHot.z;
  v+=2.*cross(aTurn.xyz,cross(aTurn.xyz,v)+aTurn.w*v);
  vP=aPlace.xyz+v; vEdge=position.z; vHot=aHot;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const SHARD_FRAG = `${LIB}
varying vec3 vP;
varying float vEdge;
varying vec3 vHot;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist;
  vec3 N=normalize(cross(dFdx(vP),dFdy(vP))+1e-9);
  if(dot(N,V)<0.)N=-N;
  vec3 col=crGlass(N,V,vP);
  float seam=smoothstep(.84,.99,vEdge);
  float hair=1.-smoothstep(.0,.10,texture2D(uNoise,vP.xz*1.9+vP.y).a);
  float glowing=clamp((seam+hair*.7)*vHot.y,0.,1.);
  col+=crHeat(.30+.62*vHot.x)*glowing*.85+crHeat(vHot.x*.72)*vHot.x*.42;
  col=crFog(col,dist);
  ${FINISH}
}`;

const SLAB_VERT = `${LIB}
varying vec3 vP;
void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const SLAB_FRAG = `${LIB}
varying vec3 vP;
void main(){
  vec3 V=normalize(uCam-vP), N=normalize(cross(dFdx(vP),dFdy(vP))+1e-9);
  if(dot(N,V)<0.)N=-N;
  vec3 col=crGlass(N,V,vP)*1.05;
  ${FINISH}
}`;

// position = (along, around, strand). Three strands sag and fuse into one glass walkway.
const SPAN_VERT = `${LIB}
attribute vec4 aFrom,aTo;
attribute vec2 aGlass;
varying vec3 vP,vN;
varying float vHeat,vPollen;
void main(){
  float t=position.x, sag=aFrom.w;
  vec3 axis=aTo.xyz-aFrom.xyz; float len=length(axis);
  vec3 d=normalize(vec3(axis.x,axis.y-sag*4.*(1.-2.*t),axis.z)+1e-5);
  vec3 side=normalize(cross(vec3(0.,1.,0.),d)+1e-5), up=cross(d,side);
  float neck=mix(.50,1.,pow(abs(2.*t-1.)+1e-4,1.6));
  float wind=position.z*2.0944+t*(3.+len*2.4), R=aGlass.y*neck;
  vec3 c=aFrom.xyz+axis*t-vec3(0.,sag*4.*t*(1.-t),0.)+(side*cos(wind)*1.5+up*sin(wind)*.55)*R;
  vN=side*cos(position.y)+up*sin(position.y);
  vP=c+vN*R*(.70+.13*sin(t*37.+position.z*2.));
  vHeat=aGlass.x*(.82+.18*sin(t*19.+position.z*4.));
  vPollen=1.-smoothstep(.02,.21,abs(t-aTo.w));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const SPAN_FRAG = `${LIB}
varying vec3 vP,vN;
varying float vHeat,vPollen;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float c=max(dot(N,V),0.);
  vec3 col=crGlass(N,V,vP);
  vec3 film=.5+.5*cos(6.2832*(vec3(.02,.36,.62)+c*1.25+vP.x*.35));
  col+=film*vec3(.34,.20,.52)*pow(1.-c,1.4)*(1.-vHeat)*.75;
  col+=vec3(1.5,.17,.02)*max(-N.y,0.)*.28;
  col=mix(col,crHeat(vHeat*1.02),smoothstep(.06,.5,vHeat));
  col+=vec3(.36,1.,.63)*vPollen;
  col=crFog(col,dist);
  ${FINISH}
}`;

// Skaters stay black. Against moving lava their outline is the whole character. — Claude Opus 5.6
const SKATER_VERT = `${LIB}
attribute vec2 aLeg;
attribute vec4 aPose,aHead;
varying vec3 vP,vN;
void main(){
  vec3 p=position, n=normal;
  float tuck=aHead.w, sway=sin(uTime*2.1+aPose.x*3.+aLeg.y*3.14159);
  p.y+=aLeg.x*(tuck*.17+sway*.012); p.z*=1.-.42*tuck*aLeg.x; p.x-=aLeg.x*tuck*.12;
  float r=aHead.z, cr=cos(r), sr=sin(r);
  p=vec3(p.x,p.y*cr-p.z*sr,p.y*sr+p.z*cr); n=vec3(n.x,n.y*cr-n.z*sr,n.y*sr+n.z*cr);
  p=vec3(p.x*aHead.x-p.z*aHead.y,p.y,p.x*aHead.y+p.z*aHead.x);
  n=vec3(n.x*aHead.x-n.z*aHead.y,n.y,n.x*aHead.y+n.z*aHead.x);
  vP=aPose.xyz+p*aPose.w; vN=n;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const SKATER_FRAG = `${LIB}
varying vec3 vP,vN;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  if(dot(N,V)<0.)N=-N;
  float c=max(dot(N,V),0.);
  vec3 col=vec3(.004,.003,.006)+crEnv(reflect(-V,N))*crFres(c)*.8;
  col+=vec3(1.1,.62,.80)*pow(clamp(1.-c,0.,1.),3.)*.32+vec3(1.7,.17,.02)*max(-N.y,0.)*.20;
  col+=vec3(1.6,.9,.85)*pow(max(dot(reflect(-V,N),CR_DAWN),0.),30.)*.7;
  col=crFog(col,dist);
  ${FINISH}
}`;

const DROP_VERT = `${LIB}
attribute vec4 aPlace,aFly;
varying vec3 vP,vN;
varying float vHeat;
void main(){
  float speed=length(aFly.xyz); vec3 dir=aFly.xyz/max(speed,.001);
  float wob=1.+.24*sin(position.x*5.+uTime*9.+aPlace.x*20.)*step(.001,aPlace.w);
  vec3 q=position*aPlace.w*wob; q+=dir*dot(position,dir)*aPlace.w*min(speed*.42,1.6);
  vP=aPlace.xyz+q; vN=normal; vHeat=aFly.w;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const DROP_FRAG = `${LIB}
varying vec3 vP,vN;
varying float vHeat;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float n=texture2D(uNoise,vP.xy*2.7+vP.z).b;
  vec3 col=crHeat(vHeat*(.72+.36*max(dot(N,V),0.))-.20*n);
  col+=vec3(.020,.015,.026)+vec3(.7,.3,.3)*max(dot(N,CR_DAWN),0.)*.06;
  col=crFog(col,dist-vHeat);
  ${FINISH}
}`;

// Steam is the one thing here that is allowed to be soft. It is shaded as a lit volume, with
// torn edges, so it does not turn into a row of pasted blobs. — Claude Opus 5.6
const PUFF_VERT = `${LIB}
attribute vec4 aPlace,aMist;
varying vec2 vQ;
varying vec4 vMist;
void main(){
  vQ=position.xy; vMist=aMist;
  vec4 mv=modelViewMatrix*vec4(aPlace.xyz,1.);
  float c=cos(aMist.y*6.), s=sin(aMist.y*6.);
  mv.xy+=position.xy*vec2(1.,aMist.w)*aPlace.w;
  gl_Position=projectionMatrix*mv;
}`;
const PUFF_FRAG = `${LIB}
varying vec2 vQ;
varying vec4 vMist;
void main(){
  vec2 q=vQ; float r=length(q);
  vec4 n=texture2D(uNoise,q*.17+vMist.y*vec2(3.7,5.3)+vec2(0.,-uTime*.018));
  vec4 m=texture2D(uNoise,q*.46+vMist.y*vec2(7.1,2.3)+vec2(uTime*.011,-uTime*.03));
  float body=1.-r+(n.b-.5)*1.25+(m.b-.5)*.45;
  float a=smoothstep(.12,.75,body)*(1.-smoothstep(.72,1.,r))*vMist.x;
  if(a<.004)discard;
  vec3 N=normalize(vec3(q+vec2(n.x-.5,n.y-.5)*1.5+(m.xy-.5)*.8,.75));
  float lit=max(dot(N,normalize(vec3(.62,.55,.25))),0.);
  vec3 col=mix(vec3(.13,.075,.165),vec3(.86,.47,.52),lit*lit*.9+.05);
  col+=vec3(1.55,.19,.028)*vMist.z*max(-N.y+.15,0.)*1.1;
  gl_FragColor=vec4(crRoll(col),a);
  #include <colorspace_fragment>
}`;

const RAIN_VERT = `${LIB}
attribute vec4 aSeed;
uniform vec4 uRain;
varying float vA;
void main(){
  float f=fract(aSeed.z+uTime*(1.15+aSeed.w*.45));
  vec3 p=vec3(uRain.x+aSeed.x*1.75-f*.16,mix(1.75,-1.5,f),uRain.y+aSeed.y*1.5);
  float on=step(aSeed.w,uRain.z)*step(.001,uRain.z);
  p.y+=position.y*.21*on; p.x+=position.y*.014*on;
  vec4 mv=modelViewMatrix*vec4(p,1.); mv.x+=position.x*.0052*on;
  vA=(1.-position.y)*.55*on*smoothstep(0.,.08,f);
  gl_Position=projectionMatrix*mv;
}`;
const RAIN_FRAG = `${LIB}
varying float vA;
void main(){
  gl_FragColor=vec4(vec3(.74,.62,.86),vA);
  #include <colorspace_fragment>
}`;

const PLANT_VERT = `${LIB}
attribute vec2 aKind;
attribute vec4 aPlace;
attribute vec3 aGrow;
varying vec3 vP,vN;
varying vec4 vKind;
void main(){
  float g=clamp(aGrow.x,0.,1.), open=smoothstep(aKind.y,min(aKind.y+.35,1.),g);
  float turn=aGrow.y*6.2832, c=cos(turn), s=sin(turn);
  vec3 p=position; p.xz*=mix(.35,1.,open); p.y*=open;
  p.y*=1.+aGrow.z*.31;
  p.x+=sin(uTime*.9+aPlace.x*2.+aPlace.z)*.05*p.y;
  p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c)*step(.001,g);
  vN=vec3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c);
  vP=aPlace.xyz+p*aPlace.w; vKind=vec4(aKind.x,position.y,g,aGrow.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const PLANT_FRAG = `${LIB}
varying vec3 vP,vN;
varying vec4 vKind;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN+1e-5);
  float thin=max(dot(-N,CR_DAWN),0.); if(dot(N,V)<0.)N=-N;
  vec3 alb=mix(vec3(.030,.120,.022),vec3(.20,.42,.075),clamp(vKind.y*1.5,0.,1.));
  alb=mix(alb,vec3(.86,.86,.82),step(.5,vKind.x));
  alb=mix(alb,vec3(.62,.70,.10),step(1.5,vKind.x));
  vec3 light=vec3(.52,.42,.70)*(.6+.4*N.y)+vec3(1.7,.95,.85)*max(dot(N,CR_DAWN),0.);
  light+=vec3(.55,.52,.72)*max(dot(N,CR_FILL),0.)+vec3(1.2,.85,.5)*thin*.5;
  vec3 col=alb*light*mix(.45,1.,clamp(vKind.y*2.4,0.,1.));
  vec3 bloom=mix(vec3(.03,.72,.51),vec3(1.,.57,.09),step(.5,vKind.x));
  col+=bloom*vKind.w*(.12+.9*vKind.y);
  col=crFog(col,dist);
  ${FINISH}
}`;

// The fountain body: a ragged column of melt whose surface climbs. Loose drops do the rest.
const JET_VERT = `${LIB}
attribute vec4 aVent;
varying vec3 vP;
varying vec2 vJ;
void main(){
  float a=position.x, v=position.y, s=aVent.w;
  float n=texture2D(uNoise,vec2(a/6.28318*2.,v*s*.55-uTime*.85)).b-.45;
  float m=texture2D(uNoise,vec2(a/6.28318+.3,v*s*.21-uTime*.42)).b-.45;
  float r=(.055+.075*exp(-v*7.)+.045*v+n*(.05+.16*v))*min(s*3.2,1.);
  vP=aVent.xyz+vec3(cos(a)*r+m*v*.30*s,v*s*(1.42+m*.5),sin(a)*r+n*v*.12*s);
  vJ=vec2(a/6.28318,v);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const JET_FRAG = `${LIB}
varying vec3 vP;
varying vec2 vJ;
void main(){
  vec4 n=texture2D(uNoise,vec2(vJ.x*2.,vJ.y*1.1-uTime*.95));
  vec4 m=texture2D(uNoise,vec2(vJ.x*3.,vJ.y*2.3-uTime*1.7));
  if(vJ.y>.42+n.b*.55+m.b*.12)discard;
  vec3 col=crHeat(1.10-vJ.y*.36-smoothstep(.45,.75,m.b)*.24);
  col=crFog(col,length(uCam-vP)-1.);
  ${FINISH}
}`;

// position = foot-relative. aHalf = (which half, distance from the split, inside face).
const SPLIT_VERT = `${LIB}
attribute vec3 aHalf;
uniform vec4 uFoot,uSplit;
varying vec3 vP,vN,vHalf;
varying float vUp;
vec3 crHinge(vec3 v){
  float s=dot(v.xz,uSplit.xy), t=dot(v.xz,vec2(-uSplit.y,uSplit.x)), k=uSplit.z*aHalf.x;
  float c=cos(k), q=sin(k), o=s*c+v.y*q, y=v.y*c-s*q;
  return vec3(uSplit.x*o-uSplit.y*t,y,uSplit.y*o+uSplit.x*t);
}
void main(){
  vP=uFoot.xyz+crHinge(position); vN=crHinge(normal); vHalf=aHalf; vUp=position.y;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const SPLIT_FRAG = `${LIB}
uniform vec4 uFoot,uSplit;
varying vec3 vP,vN,vHalf;
varying float vUp;
void main(){
  vec3 to=uCam-vP; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  vec4 g=texture2D(uNoise,vec2(vP.x+vP.z,vP.y*2.2)*1.3), f=texture2D(uNoise,vec2(vP.x-vP.z,vP.y)*4.1);
  float inside=vHalf.z;
  N=normalize(N+vec3(g.x-.5,g.y-.5,f.x-.5)*mix(.5,1.7,inside));
  vec3 alb=mix(vec3(.030,.026,.038),vec3(.082,.069,.094),g.b);
  alb=mix(alb,mix(vec3(.10,.07,.16),vec3(.42,.34,.55),f.b),inside);
  vec3 light=vec3(.42,.31,.62)*(.5+.5*N.y)+vec3(1.7,.78,.7)*max(dot(N,CR_DAWN),0.)+vec3(.30,.30,.62)*max(dot(N,CR_FILL),0.);
  vec3 col=alb*light+crEnv(reflect(-V,N))*crFres(dot(N,V))*mix(.28,.9,inside);
  // A hair-thin seam hints that this column holds something. Every blow opens it a little.
  float width=.006+.020*uFoot.w;
  float seam=(1.-smoothstep(width*.4,width+.010,vHalf.y+(g.b-.5)*.022))*(1.-inside);
  float beat=.45+.55*pow(.5+.5*cos(uTime*1.5708),3.);
  col+=vec3(1.15,.46,.06)*seam*(.28+.95*uFoot.w)*beat*(1.-smoothstep(.0,.35,uSplit.z));
  col+=vec3(1.9,.20,.02)*exp(-vUp*7.)*.10;
  col=crFog(col,dist);
  ${FINISH}
}`;

const SEED_VERT = `${LIB}
attribute float aCore;
uniform vec4 uSeed;
varying vec3 vP,vN;
varying float vCore;
void main(){
  float a=uTime*.35, c=cos(a), s=sin(a);
  vec3 p=position*uSeed.w;
  vP=uSeed.xyz+vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);
  vN=vec3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c); vCore=aCore;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const SEED_FRAG = `${LIB}
varying vec3 vP,vN;
varying float vCore;
void main(){
  vec3 V=normalize(uCam-vP), N=normalize(vN);
  float beat=pow(.5+.5*cos(uTime*1.5708),2.), c=max(dot(N,V),0.);
  vec3 rib=vec3(.105,.042,.016)*(vec3(.7,.55,.8)+vec3(2.2,1.2,1.)*max(dot(N,CR_DAWN),0.)+vec3(1.,.8,.9)*max(dot(N,CR_FILL),0.));
  rib+=crEnv(reflect(-V,N))*crFres(c)*vec3(.9,.6,.4)*.7;
  vec3 core=vec3(1.,.451,.063)*(.55+.85*c+.95*beat);
  vec3 col=mix(rib,core,vCore);
  ${FINISH}
}`;

// The far world is drawn in the host's level frame, not in the pitched land.
const FAR_VERT = `${LIB}
attribute float aLow;
varying vec3 vW,vN;
varying float vLow;
void main(){vW=position;vN=normal;vLow=aLow;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const VOLCANO_FRAG = `${LIB}
uniform float uVolc;
varying vec3 vW,vN;
varying float vLow;
void main(){
  vec3 to=cameraPosition-vW; float dist=length(to); vec3 V=to/dist, N=normalize(vN);
  float a=atan(vW.x-5.4,vW.z+18.);
  vec4 g=texture2D(uNoise,vec2(a*1.9,vLow*2.1));
  N=normalize(N+vec3(g.x-.5,g.y-.5,0.)*.8);
  vec3 col=mix(vec3(.018,.014,.026),vec3(.050,.036,.060),g.b)*(vec3(.5,.34,.7)+vec3(2.6,1.05,.95)*max(dot(N,crView(CR_DAWN)),0.));
  // Thin streams find their own gullies, wide apart, and die out on the lower slope.
  float n=texture2D(uNoise,vec2(a*.52+.11,vLow*.17+.4)).b+(g.b-.5)*.07;
  float stream=(1.-smoothstep(.003,.020,abs(n-.52)))*(1.-smoothstep(.10,.62,vLow));
  col+=crHeat(.50+.20*uVolc)*stream*(.65+.7*uVolc);
  col+=vec3(1.7,.16,.02)*exp(-vLow*15.)*(.35+.9*uVolc);
  vec3 air=crAir(-V);
  col=mix(col,air,.24+.52*(1.-smoothstep(.2,3.6,vW.y)));
  ${FINISH}
}`;

// The ash is a real billowed surface, bent by the high wind and lit by the vent below it.
const PLUME_VERT = `${LIB}
varying vec3 vW,vN;
varying vec2 vQ;
vec3 crPlume(float t,float a){
  vec3 c=vec3(5.4-15.*pow(t+1e-4,1.45),4.35+6.2*pow(t+1e-4,.72),-18.+1.5*t);
  vec2 d=normalize(vec2(-21.7*pow(t+1e-3,.45),4.46*pow(t+1e-3,-.28)));
  float u=a/6.28318, bill=texture2D(uNoise,vec2(u*2.,t*2.1-uTime*.010)).b;
  float knob=texture2D(uNoise,vec2(u*4.+.3,t*5.3-uTime*.017)).b;
  float R=(.46+2.7*t)*(.42+.86*bill+.42*knob);
  return c+vec3(-d.y,d.x,0.)*cos(a)*R+vec3(0.,0.,1.)*sin(a)*R;
}
void main(){
  float t=position.y, a=position.x;
  vec3 p=crPlume(t,a), q=crPlume(t,a+.07), r=crPlume(t+.012,a);
  vec3 n=cross(q-p,r-p); vec3 c=vec3(5.4-15.*pow(t+1e-4,1.45),4.35+6.2*pow(t+1e-4,.72),-18.+1.5*t);
  if(dot(n,p-c)<0.)n=-n;
  vN=normalize(n+1e-6); vW=p; vQ=vec2(a/6.28318,t);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const PLUME_FRAG = `${LIB}
uniform float uVolc;
varying vec3 vW,vN;
varying vec2 vQ;
void main(){
  vec3 V=normalize(cameraPosition-vW), N=normalize(vN);
  vec4 g=texture2D(uNoise,vec2(vQ.x*5.,vQ.y*6.3-uTime*.017)), f=texture2D(uNoise,vec2(vQ.x*11.,vQ.y*15.-uTime*.030));
  N=normalize(N+vec3(g.x-.5,g.y-.5,0.)*1.1+vec3(f.x-.5,f.y-.5,0.)*.6);
  float under=max(-N.y*.8+.35,0.), hot=exp(-vQ.y*7.5);
  vec3 col=vec3(.105,.070,.125)*(.45+.55*N.y+.25*g.b);
  col+=vec3(.95,.36,.34)*max(dot(N,crView(CR_DAWN)),0.)*.55;
  col+=vec3(1.9,.17,.018)*hot*(under+.22)*(.75+1.2*uVolc);
  col=mix(col,crAir(-V),.18+.35*vQ.y);
  float a=smoothstep(.02,.42,abs(dot(normalize(vN),V))+(g.b-.5)*.25)*(1.-smoothstep(.62,1.,vQ.y));
  gl_FragColor=vec4(crRoll(col),a*.97);
  #include <colorspace_fragment>
}`;

const SKY_FRAG = `${LIB}
varying vec3 vW,vN;
varying float vLow;
void main(){
  vec3 d=normalize(vW-cameraPosition), c=crAir(d);
  float e=d.y-.092, az=atan(d.x,-d.z);
  vec2 q=vec2(az*.62+uTime*.0012,e*2.7);
  float n=texture2D(uNoise,q).b*.66+texture2D(uNoise,q*2.7+.2).b*.34;
  float bank=smoothstep(.50,.70,n)*smoothstep(.015,.10,e);
  float dawn=exp(-max(e,0.)*7.)*(.45+.55*cos(az-.34));
  c=mix(c,mix(vec3(.155,.058,.185),vec3(1.05,.34,.36),clamp(dawn,0.,1.)),bank*.60);
  vec2 g=vec2(az,e)*58., id=floor(g), at=fract(g)-.5;
  float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453);
  c+=vec3(.75,.72,.95)*step(.965,h)*(1.-smoothstep(.03,.10,length(at)))*smoothstep(.16,.46,e)*(1.-bank);
  // Three ranges of far hills stand in valley mist, each paler than the one in front.
  vec3 mist=mix(vec3(.30,.115,.265),vec3(.72,.29,.32),clamp(dawn,0.,1.));
  float one=.012+.060*texture2D(uNoise,vec2(az*.36+.10,.13)).b;
  float two=-.020+.082*texture2D(uNoise,vec2(az*.66+.60,.57)).b;
  float three=-.062+.105*texture2D(uNoise,vec2(az*1.05+.25,.81)).b;
  c=mix(c,mix(mist,vec3(.150,.062,.190),.42),1.-smoothstep(one-.0016,one+.0016,e));
  c=mix(c,mix(mist,vec3(.100,.046,.142),.64),1.-smoothstep(two-.0016,two+.0016,e));
  c=mix(c,mix(mist,vec3(.060,.030,.094),.82),1.-smoothstep(three-.0016,three+.0016,e));
  float low=(e+.075)/.045;
  c=mix(c,mist*.72,exp(-low*low)*.55);
  vec3 col=mix(c,vec3(.040,.019,.058),1.-smoothstep(-.42,-.11,e));
  ${FINISH}
}`;

// ---- Geometry -------------------------------------------------------------------------------

function buffer(sizes, index) {
  const geometry = new T.BufferGeometry();
  for (const [name, [array, size]] of Object.entries(sizes)) geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(array), size));
  if (index) geometry.setIndex(index);
  return geometry;
}

// Give a template per-instance buffers and hand back the arrays, so that the simulation can
// write straight into them without creating anything per frame. — Claude Opus 5.6
function instanced(template, count, sizes) {
  const geometry = new T.InstancedBufferGeometry(), arrays = {}, attributes = {};
  geometry.setIndex(template.index);
  for (const [name, attribute] of Object.entries(template.attributes)) geometry.setAttribute(name, attribute);
  for (const [name, size] of Object.entries(sizes)) {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(count * size), size);
    attribute.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    arrays[name] = attribute.array; attributes[name] = attribute;
  }
  geometry.instanceCount = count;
  return { geometry, arrays, touch(...names) { for (const name of names) attributes[name].needsUpdate = true; } };
}

function columnTemplate() {
  const position = [], skin = [], index = [];
  for (let f = 0; f < 6; f++) {
    const o = f * 9;
    const put = (t, ring, ...s) => { position.push(f, t, ring); skin.push(...s); };
    put(0, 0, 0, 0, 0, 0);
    put(0, 0.84, 0, 0, 0, 0); put(1, 0.84, 0, 0, 0, 0);
    put(0, 1, 0.02, 0.6, 1, 0); put(1, 1, 0.02, 0.6, 1, 0);
    put(0, 1, 0.02, 1, 0, 0); put(1, 1, 0.02, 1, 0, 0);
    put(0, 1, 0, 1, 0, 1); put(1, 1, 0, 1, 0, 1);
    index.push(o, o + 2, o + 1, o + 1, o + 2, o + 4, o + 1, o + 4, o + 3, o + 5, o + 6, o + 8, o + 5, o + 8, o + 7);
  }
  return buffer({ position: [position, 3], aSkin: [skin, 4] }, index);
}

function shardTemplate() {
  const position = [], skin = [], index = [];
  for (let f = 0; f < 6; f++) {
    const o = f * 6;
    for (const side of [1, -1]) for (const [t, ring] of [[0, 0], [0, 1], [1, 1]]) { position.push(f, t, ring); skin.push(side, 0, 0, 0); }
    index.push(o, o + 2, o + 1, o + 3, o + 4, o + 5, o + 1, o + 2, o + 5, o + 1, o + 5, o + 4);
  }
  return buffer({ position: [position, 3], aSkin: [skin, 4] }, index);
}

function hexCorners(xs, zs, spacing, x0, z0, random) {
  const R = spacing / Math.sqrt(3), shared = new Map(), out = new Float32Array(xs.length * 12);
  for (let i = 0; i < xs.length; i++) for (let k = 0; k < 6; k++) {
    const a = (30 + 60 * k) * Math.PI / 180, cx = Math.cos(a) * R, cz = Math.sin(a) * R;
    const key = Math.round((xs[i] + cx - x0) / (spacing / 2)) * 100003 + Math.round((zs[i] + cz - z0) / (R / 2));
    let shift = shared.get(key);
    if (!shift) {
      const turn = random() * 6.2832, far = spacing * 0.115 * Math.sqrt(random());
      shared.set(key, shift = [Math.cos(turn) * far, Math.sin(turn) * far]);
    }
    out[i * 12 + k * 2] = (cx + shift[0]) * 0.955; out[i * 12 + k * 2 + 1] = (cz + shift[1]) * 0.955;
  }
  return out;
}

function spreadCorners(arrays, i, corners, from, scale = 1) {
  for (let k = 0; k < 4; k++) {
    arrays.aC0[i * 4 + k] = corners[from + k] * scale;
    arrays.aC1[i * 4 + k] = corners[from + 4 + k] * scale;
    arrays.aC2[i * 4 + k] = corners[from + 8 + k] * scale;
  }
}

// Cut a disc into convex pieces that share edges. These are real fragments, so what crazes is
// exactly what flies. — Claude Opus 5.6
function crazedPlates(random) {
  return Array.from({ length: 4 }, () => {
    const rim = [], sites = [], pieces = [];
    for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832, r = 0.44 * (0.97 + 0.06 * random()); rim.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (let k = 0; k < 20; k++) {
      const a = k * 2.39996 + random() * 0.7, r = 0.42 * Math.sqrt((k + 0.4 * random()) / 20);
      sites.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (const site of sites) {
      let poly = rim;
      for (const other of sites) {
        if (other === site) continue;
        const nx = other[0] - site[0], nz = other[1] - site[1];
        const limit = (other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2) / 2, next = [];
        for (let k = 0; k < poly.length; k++) {
          const p = poly[k], q = poly[(k + 1) % poly.length];
          const dp = p[0] * nx + p[1] * nz - limit, dq = q[0] * nx + q[1] * nz - limit;
          if (dp <= 0) next.push(p);
          if (dp * dq < 0) { const t = dp / (dp - dq); next.push([mix(p[0], q[0], t), mix(p[1], q[1], t)]); }
        }
        poly = next;
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      poly = poly.slice();
      while (poly.length > 6) {
        let least = 1e9, at = 0;
        for (let k = 0; k < poly.length; k++) {
          const p = poly[(k + poly.length - 1) % poly.length], q = poly[k], r = poly[(k + 1) % poly.length];
          const area = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
          if (area < least) { least = area; at = k; }
        }
        poly.splice(at, 1);
      }
      let cx = 0, cz = 0;
      for (const p of poly) { cx += p[0] / poly.length; cz += p[1] / poly.length; }
      const corners = new Float32Array(12);
      for (let k = 0; k < 6; k++) { const p = poly[Math.min(k, poly.length - 1)]; corners[k * 2] = (p[0] - cx) * 0.99; corners[k * 2 + 1] = (p[1] - cz) * 0.99; }
      pieces.push({ x: cx, z: cz, corners });
    }
    return pieces;
  });
}

const freshBag = () => ({ position: [], tag: [], index: [] });

function addTube(bag, path, radius, seg, sides, ref, tag) {
  const base = bag.position.length / 3, d = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3();
  for (let s = 0; s <= seg; s++) {
    const t = s / seg, c = path(t), r = radius(t);
    d.fromArray(path(Math.min(1, t + 0.02))).sub(side.fromArray(path(Math.max(0, t - 0.02)))).normalize();
    side.copy(ref).cross(d).normalize(); up.copy(d).cross(side);
    for (let k = 0; k < sides; k++) {
      const a = k / sides * 6.2832, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      bag.position.push(c[0] + side.x * ca + up.x * sa, c[1] + side.y * ca + up.y * sa, c[2] + side.z * ca + up.z * sa);
      bag.tag.push(...tag(t));
      if (s < seg) {
        const p = base + s * sides + k, q = base + s * sides + (k + 1) % sides;
        bag.index.push(p, q, p + sides, q, q + sides, p + sides);
      }
    }
  }
}

function finishBag(bag, name, size) {
  const geometry = buffer({ position: [bag.position, 3], [name]: [bag.tag, size] }, bag.index);
  geometry.computeVertexNormals();
  return geometry;
}

// A low lens of a body on four long runners, half beetle and half sledge. It faces +X.
function skaterGeometry() {
  const bag = freshBag(), U = 11, V = 12;
  for (let i = 0; i <= U; i++) for (let j = 0; j < V; j++) {
    const u = i / U, a = j / V * 6.2832, w = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0.004, 0.996), 0.66)), 0.8);
    const lift = Math.sin(a), ridge = lift > 0 ? 0.105 + 0.05 * Math.pow(Math.abs(lift), 6) : 0.045;
    bag.position.push(0.5 - u * 1.12, 0.12 + lift * ridge * w - 0.05 * u * u, Math.cos(a) * 0.215 * w);
    bag.tag.push(0, 0);
    if (i < U) {
      const p = i * V + j, q = i * V + (j + 1) % V;
      bag.index.push(p, q, p + V, q, q + V, p + V);
    }
  }
  const up = new T.Vector3(0, 1, 0), across = new T.Vector3(0, 0, 1);
  for (const side of [1, -1]) {
    for (const [front, reach] of [[0.17, 0.44], [-0.20, 0.52]]) {
      addTube(bag, t => [front + (front > 0 ? 0.10 : -0.13) * t, 0.12 + 0.13 * Math.sin(t * 2.6) - 0.115 * t * t, side * (0.12 + reach * t)],
        t => 0.021 - 0.007 * t, 7, 5, up, t => [t, front > 0 ? 0 : 1]);
      const footX = front + (front > 0 ? 0.10 : -0.13), footZ = side * (0.12 + reach);
      addTube(bag, t => [footX - 0.17 + 0.40 * t, 0.012 + 0.09 * Math.pow(Math.max(0, t - 0.62) / 0.38, 2), footZ],
        t => 0.017 * Math.sin(Math.PI * (0.12 + 0.80 * t)), 7, 5, across, () => [1, front > 0 ? 0 : 1]);
    }
    addTube(bag, t => [0.42 + 0.30 * t, 0.13 + 0.16 * Math.sin(t * 1.9), side * (0.04 + 0.11 * t)], t => 0.011 * (1 - 0.75 * t), 6, 4, up, () => [0, 0]);
  }
  return finishBag(bag, 'aLeg', 2);
}

// The makers' seed: six dark ribs around an amber core. — Claude Opus 5.6
function seedGeometry() {
  const bag = freshBag(), belly = v => 0.125 * Math.sqrt(Math.max(v, 0)) * Math.pow(Math.max(1 - v, 0), 0.9);
  addTube(bag, t => [0, -0.09 + 0.18 * t, 0], t => belly(0.004 + 0.99 * t) * 0.84 + 0.0004, 14, 14, new T.Vector3(1, 0, 0), () => [1]);
  for (let k = 0; k < 6; k++) {
    const turn = t => k / 6 * 6.2832 + t * 0.7, out = new T.Vector3(-Math.sin(turn(0.5)), 0, Math.cos(turn(0.5)));
    addTube(bag, t => [Math.cos(turn(t)) * belly(t), -0.092 + 0.186 * t, Math.sin(turn(t)) * belly(t)],
      t => 0.0045 + 0.004 * Math.sin(Math.PI * t), 14, 5, out, () => [0]);
  }
  return finishBag(bag, 'aCore', 1);
}

// Cushions of curved leaves that send up a few white stars once they are established.
function plantGeometry(random) {
  const position = [], kind = [], index = [];
  const put = (x, y, z, type, start) => { position.push(x, y, z); kind.push(type, start); return position.length / 3 - 1; };
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996, ca = Math.cos(a), sa = Math.sin(a), long = 0.42 + 0.22 * random(), high = 0.32 + 0.38 * random();
    let left = -1, right = -1;
    for (let s = 0; s <= 3; s++) {
      const t = s / 3, r = 0.03 + long * t, y = high * (1.75 * t - 0.95 * t * t), w = 0.075 * Math.sin(Math.PI * (0.2 + 0.72 * t));
      if (s === 3) { index.push(left, right, put(ca * r, y, sa * r, 0, k * 0.03)); break; }
      const l = put(ca * r - sa * w, y, sa * r + ca * w, 0, k * 0.03), q = put(ca * r + sa * w, y, sa * r - ca * w, 0, k * 0.03);
      if (s) index.push(left, right, q, left, q, l);
      left = l; right = q;
    }
  }
  for (let k = 0; k < 3; k++) {
    const a = 0.8 + k * 2.1, start = 0.42 + k * 0.12, x = Math.cos(a) * 0.17, z = Math.sin(a) * 0.17, y = 0.72 + 0.22 * random();
    const b0 = put(x * 0.3 - 0.012, 0, z * 0.3, 0, start), b1 = put(x * 0.3 + 0.012, 0, z * 0.3, 0, start);
    index.push(b0, b1, put(x, y, z, 0, start));
    for (let p = 0; p < 5; p++) {
      const t = p / 5 * 6.2832 + k, cx = Math.cos(t), cz = Math.sin(t);
      const c = put(x, y, z, 1, start), tip = put(x + cx * 0.165, y + 0.055, z + cz * 0.165, 1, start);
      const l = put(x + cx * 0.09 - cz * 0.052, y + 0.05, z + cz * 0.09 + cx * 0.052, 1, start);
      const r = put(x + cx * 0.09 + cz * 0.052, y + 0.05, z + cz * 0.09 - cx * 0.052, 1, start);
      index.push(c, l, tip, c, tip, r);
    }
    const eye = [0, 1, 2].map(p => put(x + Math.cos(p * 2.0944) * 0.03, y + 0.03, z + Math.sin(p * 2.0944) * 0.03, 2, start));
    index.push(...eye);
  }
  const geometry = buffer({ position: [position, 3], aKind: [kind, 2] }, index);
  geometry.computeVertexNormals();
  return geometry;
}

function volcanoGeometry() {
  const position = [], low = [], index = [], RING = 22, SEG = 64;
  for (let i = 0; i <= RING; i++) for (let j = 0; j < SEG; j++) {
    const v = i / RING, a = j / SEG * 6.2832, env = 4 * v * (1 - v) + 0.12;
    const ridge = Math.sin(a * 7 + 1.3 + v * 2) * 0.5 + Math.sin(a * 13 + v * 5) * 0.3 + Math.sin(a * 23 - v * 3) * 0.2;
    const r = (0.62 + 8.6 * Math.pow(v, 1.35)) * (1 + 0.07 * ridge * env);
    position.push(5.4 + Math.sin(a) * r, 4.5 - 6.2 * (1 - Math.exp(-(r - 0.62) / 3)) + 0.22 * ridge * env, -18 + Math.cos(a) * r);
    low.push(v);
    if (i < RING) {
      const p = i * SEG + j, q = i * SEG + (j + 1) % SEG;
      index.push(p, p + SEG, q, q, p + SEG, q + SEG);
    }
  }
  const geometry = buffer({ position: [position, 3], aLow: [low, 1] }, index);
  geometry.computeVertexNormals();
  return geometry;
}

// A wrapped grid whose vertex shader supplies the shape. position = (angle, along, tag).
function wrapGrid(around, along, tags = 1, swap = false) {
  const position = [], index = [];
  for (let g = 0; g < tags; g++) for (let i = 0; i <= along; i++) for (let j = 0; j <= around; j++) {
    const a = j / around * 6.28318, t = i / along, base = position.length / 3;
    position.push(swap ? t : a, swap ? a : t, g);
    if (i < along && j < around) index.push(base, base + 1, base + around + 1, base + 1, base + around + 2, base + around + 1);
  }
  return buffer({ position: [position, 3] }, index);
}

// Large leaning blades of obsidian close to the camera. They hold the bottom edge on every
// aspect ratio and give the bright river something black to be seen against. — Claude Opus 5.6
function slabGeometry(random) {
  const position = [], index = [];
  const blades = [[-2.10, -0.40, 4.0, 0.44], [-1.66, -0.80, 4.4, 0.33], [-1.22, -0.99, 4.2, 0.30], [-0.66, -1.13, 4.6, 0.30], [0.02, -1.20, 4.3, 0.42],
    [0.72, -1.12, 4.6, 0.32], [1.24, -0.97, 4.2, 0.34], [1.72, -0.74, 4.4, 0.36], [2.22, -0.46, 4.0, 0.46],
    [-2.86, -0.58, 3.8, 0.55], [-3.62, -0.20, 3.7, 0.62], [2.98, -0.62, 3.8, 0.58], [3.74, -0.26, 3.7, 0.60], [-4.6, -0.42, 3.6, 0.7], [4.7, -0.44, 3.6, 0.7]];
  for (const [x, top, z, w] of blades) {
    const base = position.length / 3, tilt = (random() - 0.5) * 0.5, turn = random() * 6.2832;
    const rings = [[-6, 1.15, 0], [top - w * (1.1 + random() * 0.6), 1, 0.35], [top - w * 0.28, 0.52, 0.8], [top, 0.07, 1]];
    rings.forEach(([y, scale, along], level) => {
      for (let k = 0; k < 6; k++) {
        const a = turn + k / 6 * 6.2832, r = w * scale * (0.82 + 0.34 * random());
        const wx = x + Math.cos(a) * r + tilt * w * along * 1.5, wy = y + (level && level < 3 ? (random() - 0.5) * w * 0.5 : 0), wz = z + Math.sin(a) * r * 0.55;
        position.push(wx, wy * CP + wz * SP, -wy * SP + wz * CP);
        const p = base + level * 6 + k, q = base + level * 6 + (k + 1) % 6;
        if (level < 3) index.push(p, q, p + 6, q, q + 6, p + 6);
      }
    });
    for (let k = 1; k < 5; k++) index.push(base + 18, base + 18 + k, base + 19 + k);
  }
  return buffer({ position: [position, 3] }, index);
}

// Two halves of one column. The inside faces are roughened and hollowed for the seed.
function splitGeometry(corners) {
  const position = [], normal = [], half = [], index = [];
  const p = Array.from({ length: 6 }, (_, k) => [corners[k * 2] * 1.02, corners[k * 2 + 1] * 1.02]);
  const ex = p[3][0] - p[0][0], ez = p[3][1] - p[0][1], long = Math.hypot(ex, ez);
  const nx = -ez / long, nz = ex / long;                     // across the split
  const put = (x, y, z, n, side, inside) => {
    position.push(x, y, z); normal.push(...n);
    half.push(side, Math.abs((x - p[0][0]) * nx + (z - p[0][1]) * nz), inside);
    return position.length / 3 - 1;
  };
  for (const ring of [[0, 1, 2, 3], [3, 4, 5, 0]]) {
    const mid = p[ring[1]], side = Math.sign((mid[0] - p[0][0]) * nx + (mid[1] - p[0][1]) * nz) || 1;
    const lid = ring.map(k => put(p[k][0], SEED_TALL, p[k][1], [0, 1, 0], side, 0));
    index.push(lid[0], lid[2], lid[1], lid[0], lid[3], lid[2]);
    for (let k = 0; k < 3; k++) {
      const a = p[ring[k]], b = p[ring[k + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, 0, (a[0] - b[0]) / l];
      const q = [put(a[0], SEED_TALL, a[1], n, side, 0), put(b[0], SEED_TALL, b[1], n, side, 0), put(a[0], -0.5, a[1], n, side, 0), put(b[0], -0.5, b[1], n, side, 0)];
      index.push(q[0], q[1], q[3], q[0], q[3], q[2]);
    }
    const base = position.length / 3, A = 5, B = 9;
    for (let i = 0; i <= B; i++) for (let j = 0; j <= A; j++) {
      const u = j / A, y = SEED_TALL * i / B, rough = i && i < B && j && j < A ? 0.012 * Math.sin(i * 7.1 + j * 4.3) : 0;
      const hollow = 0.075 * Math.exp(-(((u - 0.5) / 0.24) ** 2) - ((y - 0.40) / 0.13) ** 2) + rough;
      put(p[0][0] + ex * u + nx * side * hollow, y, p[0][1] + ez * u + nz * side * hollow, [-nx * side, 0, -nz * side], side, 1);
      if (i < B && j < A) { const o = base + i * (A + 1) + j; index.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); }
    }
  }
  return { geometry: buffer({ position: [position, 3], normal: [normal, 3], aHalf: [half, 3] }, index), nx, nz };
}

// ---- The place ------------------------------------------------------------------------------

// Each terrace ends at this fraction of the river's length and lies at this height.
const TERRACES = [[0.13, 0.62], [0.255, 0.34], [0.385, 0.04], [0.50, -0.28], [0.60, -0.58], [0.79, -0.86], [0.89, -1.12], [2, -1.36]];
const COURSE = [[-4.9, -5.7], [-3.7, -4.3], [-2.2, -3.5], [-0.4, -2.9], [0.9, -1.9], [1.0, -0.8], [-0.2, 0.05], [-1.5, 0.8], [-1.8, 1.8], [-1.4, 2.8]];
// The far edge of the upper river. Rock climbs behind it on the left and stays low on the right,
// where the volcano needs the air. — Claude Opus 5.6
const BACK = [[-40, -5.2], [-4.9, -5.7], [-3.7, -4.5], [-2.2, -3.7], [-0.4, -3.1], [0.9, -2.1], [1.6, -1.8], [40, -1.7]];

function makeTerrain(random) {
  const n = 32, lattice = Float32Array.from({ length: n * n }, random);
  const field = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), a = ease(0, 1, x - i), b = ease(0, 1, z - j);
    const at = (p, q) => lattice[(((q % n) + n) % n) * n + ((p % n) + n) % n];
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  const LEGS = 140;
  const course = new T.CatmullRomCurve3(COURSE.map(([x, z]) => new T.Vector3(x, 0, z))).getSpacedPoints(LEGS);
  const level = course.map((_, k) => {
    const s = k / LEGS, i = TERRACES.findIndex(t => s < t[0]), from = i ? TERRACES[i - 1][0] : 0;
    return TERRACES[i][1] - 0.02 * clamp((s - from) / (Math.min(1, TERRACES[i][0]) - from), 0, 1);
  });
  return (x, z, hash, coarse = 0.15) => {
    let sum = 0, total = 0, near = 1e9, at = 0;
    for (let k = 0; k <= LEGS; k++) {
      const dx = x - course[k].x, dz = z - course[k].z, d = dx * dx + dz * dz, w = 1 / ((d + 0.12) * (d + 0.12));
      sum += w; total += w * level[k];
      if (d < near) { near = d; at = k; }
    }
    const s = at / LEGS, away = Math.sqrt(near);
    const width = 0.41 + 0.30 * Math.exp(-(((s - 0.70) / 0.085) ** 2)) + 0.12 * Math.exp(-(((s - 0.32) / 0.05) ** 2));
    if (away < width) return { h: level[at] + (hash - 0.5) * 0.012, river: true, s, away: 0 };
    let k = 1;
    while (BACK[k][0] < x && k < BACK.length - 1) k++;
    const [ax, az] = BACK[k - 1], [bx, bz] = BACK[k], behind = Math.max(0, mix(az, bz, clamp((x - ax) / (bx - ax), 0, 1)) - z);
    let h = total / sum + mix(1.05, 0.08, ease(-0.8, 2.6, x)) * (1 - Math.exp(-behind * 0.32));
    h -= 0.17 * Math.max(0, z - 0.2) * ease(0.9, 2.4, x) + 0.28 * ease(2.5, 6, x);
    h += (field(x * 0.9 + 4, z * 0.9 + 7) - 0.5) * 0.24;
    h = coarse * Math.floor(h / coarse + field(x * 1.7 + 3, z * 1.7 + 9) * 0.8) + (hash - 0.5) * 0.05;
    if (behind > 0.4 && field(x * 1.35 + 20, z * 1.35 + 11) > 0.62) h += 0.10 + 0.28 * hash * mix(1, 0.3, ease(0, 2.6, x));
    if (hash < 0.05) h -= 0.07;
    // Keep a lip on both banks. Melt needs a real freeboard, or damming would spill at once.
    if (away < width + 0.5) h = Math.max(h, level[at] + 0.19 + 0.05 * hash);
    return { h, river: false, s, away: away - width };
  };
}

export function create({ scene, random, glow, zonePlay = true }) {
  const land = new T.Group();
  land.rotation.x = PITCH; scene.add(land);
  scene.background = new T.Color(0x0b0612);

  const noise = makeNoise(random), terrain = makeTerrain(random);
  const U = {
    uTime: { value: 0 }, uNoise: { value: noise }, uCam: { value: new T.Vector3(0, 2, 7.75) },
    uHand: { value: new T.Vector4(0, 0, 0.5, 0) }, uSurge: { value: 0 }, uVolc: { value: 0 },
    uKnock: { value: Array.from({ length: KNOCKS }, () => new T.Vector4(0, 0, -9, 0)) },
    uRain: { value: new T.Vector4(0, 0, 0, 0) }, uFoot: { value: new T.Vector4() },
    uSplit: { value: new T.Vector4(1, 0, 0, 0) }, uSeed: { value: new T.Vector4() }
  };
  const add = (parent, geometry, vertexShader, fragmentShader, options = {}, order = 0) => {
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, ...options }));
    // The vertex shaders move everything, so CPU bounds would cull the wrong things.
    mesh.frustumCulled = false; mesh.renderOrder = order; parent.add(mesh);
    return mesh;
  };
  const both = { side: T.DoubleSide }, mist = { transparent: true, depthWrite: false };

  // ---- Cells ----
  const floats = () => new Float32Array(CELLS);
  const cellX = floats(), cellZ = floats(), hash = floats();
  const base = floats(), G = floats(), D = floats(), Q = floats(), C = floats(), S = floats(), W = floats();
  const E = floats(), L = floats(), gx = floats(), gz = floats(), M = floats(), R = floats(), setv = floats(), ref = floats();
  const vx = floats(), vz = floats(), FX = floats(), FZ = floats(), dD = floats(), dQ = floats();
  const F = floats(), sx = floats(), sz = floats(), relaxed = floats();
  const isRiver = new Uint8Array(CELLS), near = new Uint8Array(CELLS);
  // G solid height, D melt depth, Q melt heat, C chill, S heat left in the stone, W swelling
  // from below, E light reaching the cell, L level of the lava lighting it, M moss, R rain,
  // setv the part of G that used to be melt. — Claude Opus 5.6
  const nbr = new Int16Array(CELLS * 6).fill(-1), edgeOf = new Int16Array(CELLS * 3).fill(-1);
  const edgeA = [], edgeB = [], edgeK = [], heads = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const i = row * COLS + col, odd = row & 1;
    cellX[i] = X0 + col * SX + odd * SX / 2; cellZ[i] = Z0 + row * SZ; hash[i] = random();
    const spot = terrain(cellX[i], cellZ[i], hash[i]);
    base[i] = G[i] = spot.h; isRiver[i] = spot.river ? 1 : 0;
    if (spot.river && row < 2) heads.push(i);
    const link = (k, r, c) => { if (r >= 0 && r < ROWS && c >= 0 && c < COLS) nbr[i * 6 + k] = r * COLS + c; };
    link(0, row, col + 1); link(3, row, col - 1);
    link(1, row + 1, col + odd); link(2, row + 1, col - 1 + odd);
    link(5, row - 1, col + odd); link(4, row - 1, col - 1 + odd);
  }
  for (let i = 0; i < CELLS; i++) for (let k = 0; k < 3; k++) if (nbr[i * 6 + k] >= 0) {
    edgeOf[i * 3 + k] = edgeA.length; edgeA.push(i); edgeB.push(nbr[i * 6 + k]); edgeK.push(k);
  }
  const EDGES = edgeA.length;
  const cellAt = (x, z) => {
    const row = clamp(Math.round((z - Z0) / SZ), 0, ROWS - 1);
    return row * COLS + clamp(Math.round((x - X0 - (row & 1) * SX / 2) / SX), 0, COLS - 1);
  };
  const topOf = i => G[i] + W[i] + D[i];
  const wet = i => D[i] > 0.008;

  // ---- Columns ----
  const template = columnTemplate();
  const slots = { aC0: 4, aC1: 4, aC2: 4, aCell: 4, aState: 4, aLight: 4 };
  const columns = instanced(template, CELLS, slots);
  const corners = hexCorners(cellX, cellZ, SX, X0, Z0, random);
  for (let i = 0; i < CELLS; i++) {
    spreadCorners(columns.arrays, i, corners, i * 12);
    // The front row is long enough to stand as an organ-pipe cliff in tall windows.
    columns.arrays.aCell.set([cellX[i], cellZ[i], i >= CELLS - COLS ? 7 : 2.7, hash[i]], i * 4);
  }
  add(land, columns.geometry, COLUMN_VERT, COLUMN_FRAG);

  // Coarser rock carries the same terrain past every edge of the simulated ground.
  const far = { x: [], z: [] }, WIDE = 0.46, FX0 = -16.1, FZ0 = -8.62;
  for (let row = 0; row < 28; row++) for (let col = 0; col < 71; col++) {
    const x = FX0 + col * WIDE + (row & 1) * WIDE / 2, z = FZ0 + row * WIDE * Math.sqrt(3) / 2;
    if ((Math.abs(x) < 8.5 && z > -5.72) || Math.abs(x) > 0.98 * (8 - z) + 0.7) continue;
    far.x.push(x); far.z.push(z);
  }
  const rest = instanced(template, far.x.length, slots), farCorners = hexCorners(far.x, far.z, WIDE, FX0, FZ0, random);
  for (let i = 0; i < far.x.length; i++) {
    const h = random(), spot = terrain(far.x[i], far.z[i], h, 0.22), mouth = spot.river || spot.away < 0.25 && far.z[i] < -5.5 && far.x[i] < -3;
    spreadCorners(rest.arrays, i, farCorners, i * 12);
    rest.arrays.aCell.set([far.x[i], far.z[i], 3.2, h], i * 4);
    // The river leaves the rock from under a wall, so its source never looks cut off.
    rest.arrays.aState.set([mouth ? 1.0 + 0.22 * h : spot.h + (h - 0.5) * 0.10, 0, 0, 0], i * 4);
    if (mouth) rest.arrays.aLight.set([0, 0.42, 0.85, 0.74], i * 4);
  }
  add(land, rest.geometry, COLUMN_VERT, COLUMN_FRAG);
  add(land, slabGeometry(random), SLAB_VERT, SLAB_FRAG, both);

  // ---- One smooth skin over the melt ----
  // The skin has a vertex at each cell and each shared side, weighted like a subdivision
  // surface. That is what keeps six-sided cells from ever showing in the river. — Claude Opus 5.6
  const SKIN = CELLS + EDGES, VERTS = SKIN + COLS * 2;
  const stencil = new Int16Array(SKIN * 7).fill(-1), share = new Float32Array(SKIN * 7), awake = new Uint8Array(SKIN);
  const skinXZ = new Float32Array(VERTS * 3), skinSurf = new Float32Array(VERTS * 4), skinFlow = new Float32Array(VERTS * 4), skinIndex = [];
  for (let i = 0; i < CELLS; i++) {
    skinXZ[i * 3] = cellX[i]; skinXZ[i * 3 + 2] = cellZ[i];
    let left = 1;
    for (let k = 0; k < 6; k++) if (nbr[i * 6 + k] >= 0) { stencil[i * 7 + 1 + k] = nbr[i * 6 + k]; share[i * 7 + 1 + k] = 1 / 16; left -= 1 / 16; }
    stencil[i * 7] = i; share[i * 7] = left;
    for (const k of [0, 1]) {
      const b = nbr[i * 6 + k], c = nbr[i * 6 + k + 1];
      if (b < 0 || c < 0) continue;
      const ab = CELLS + edgeOf[i * 3 + k], ac = CELLS + edgeOf[i * 3 + k + 1], bc = CELLS + (k ? edgeOf[c * 3] : edgeOf[b * 3 + 2]);
      skinIndex.push(i, ac, ab, ac, c, bc, ab, bc, b, ab, ac, bc);
    }
  }
  for (let e = 0; e < EDGES; e++) {
    const v = CELLS + e, a = edgeA[e], b = edgeB[e], k = edgeK[e];
    skinXZ[v * 3] = (cellX[a] + cellX[b]) / 2; skinXZ[v * 3 + 2] = (cellZ[a] + cellZ[b]) / 2;
    let left = 1, slot = 2;
    for (const side of [(k + 5) % 6, k + 1]) { const c = nbr[a * 6 + side]; if (c >= 0) { stencil[v * 7 + slot] = c; share[v * 7 + slot++] = 1 / 8; left -= 1 / 8; } }
    stencil[v * 7] = a; stencil[v * 7 + 1] = b; share[v * 7] = share[v * 7 + 1] = left / 2;
  }
  // The drain: melt that reaches the front row pours down the cliff and out of the world.
  for (let col = 0; col < COLS; col++) {
    const i = CELLS - COLS + col, top = SKIN + col, low = top + COLS;
    skinXZ.set([cellX[i], 0, cellZ[i] + 0.15], top * 3); skinXZ.set([cellX[i], -6.5, cellZ[i] + 0.17], low * 3);
    if (col < COLS - 1) skinIndex.push(i, top, i + 1, i + 1, top, top + 1, top, low, top + 1, top + 1, low, low + 1);
  }
  const skin = new T.BufferGeometry(), surfAttribute = new T.BufferAttribute(skinSurf, 4), flowAttribute = new T.BufferAttribute(skinFlow, 4);
  surfAttribute.setUsage(T.DynamicDrawUsage); flowAttribute.setUsage(T.DynamicDrawUsage);
  skin.setAttribute('position', new T.BufferAttribute(skinXZ, 3)); skin.setAttribute('aSurf', surfAttribute); skin.setAttribute('aFlow', flowAttribute);
  skin.setIndex(skinIndex);
  add(land, skin, LAVA_VERT, LAVA_FRAG, both);

  // ---- Everything else that moves ----
  const plates = crazedPlates(random);
  const glass = instanced(shardTemplate(), SHARDS, { aC0: 4, aC1: 4, aC2: 4, aPlace: 4, aTurn: 4, aHot: 3 });
  for (let i = 0; i < SHARDS; i++) glass.arrays.aTurn[i * 4 + 3] = 1;
  add(land, glass.geometry, SHARD_VERT, SHARD_FRAG, both);
  const spanMesh = instanced(wrapGrid(6, 34, 3, true), SPANS, { aFrom: 4, aTo: 4, aGlass: 2 });
  add(land, spanMesh.geometry, SPAN_VERT, SPAN_FRAG, both);
  const skaterMesh = instanced(skaterGeometry(), SKATERS, { aPose: 4, aHead: 4 });
  add(land, skaterMesh.geometry, SKATER_VERT, SKATER_FRAG, both);
  const dropMesh = instanced(buffer(sphereData()), DROPS, { aPlace: 4, aFly: 4 });
  add(land, dropMesh.geometry, DROP_VERT, DROP_FRAG);
  const plantMesh = instanced(plantGeometry(random), PLANTS, { aPlace: 4, aGrow: 3 });
  add(land, plantMesh.geometry, PLANT_VERT, PLANT_FRAG, both).name = 'Rain garden';
  const jetMesh = instanced(wrapGrid(14, 18), 3, { aVent: 4 });
  add(land, jetMesh.geometry, JET_VERT, JET_FRAG, both);
  const quad = buffer({ position: [[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3] }, [0, 1, 2, 0, 2, 3]);
  const puffMesh = instanced(quad, PUFFS + CLOUD, { aPlace: 4, aMist: 4 });
  add(land, puffMesh.geometry, PUFF_VERT, PUFF_FRAG, mist, 4);
  const rainMesh = instanced(buffer({ position: [[-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3] }, [0, 1, 2, 0, 2, 3]), RAIN, { aSeed: 4 });
  for (let i = 0; i < RAIN; i++) {
    const a = random() * 6.2832, r = Math.sqrt(random());
    rainMesh.arrays.aSeed.set([Math.cos(a) * r, Math.sin(a) * r, random(), (i + 0.5) / RAIN], i * 4);
  }
  add(land, rainMesh.geometry, RAIN_VERT, RAIN_FRAG, { ...mist, side: T.DoubleSide }, 5);

  // Stand the seed's column in open rock beside the lake, where ordinary taps can reach it.
  let seedCell = cellAt(-2.75, -1.2);
  if (isRiver[seedCell]) seedCell = cellAt(-3.1, -1.6);
  const split = splitGeometry(corners.subarray(seedCell * 12, seedCell * 12 + 12));
  U.uSplit.value.set(split.nx, split.nz, 0, 0);
  add(land, split.geometry, SPLIT_VERT, SPLIT_FRAG, both);
  add(land, seedGeometry(), SEED_VERT, SEED_FRAG, both);

  // ---- The far world ----
  const dome = new T.SphereGeometry(46, 40, 24);
  dome.setAttribute('aLow', new T.BufferAttribute(new Float32Array(dome.attributes.position.count), 1));
  add(scene, dome, FAR_VERT, SKY_FRAG, { side: T.BackSide, depthWrite: false }, -10);
  add(scene, volcanoGeometry(), FAR_VERT, VOLCANO_FRAG);
  add(scene, wrapGrid(36, 46), PLUME_VERT, PLUME_FRAG, mist, 1);
  const throat = glow(0xff3410, 3.4, 0.3), ember = glow(0xffb347, 0.62, 0.001);
  throat.position.set(5.4, 4.6, -17.2); scene.add(throat);
  land.add(ember);

  // ---- Melt ----
  const eA = Int16Array.from(edgeA), eB = Int16Array.from(edgeB), eK = Uint8Array.from(edgeK);
  let time = 0, owed = 0, drained = 0, outRate = FEED, total = 0, usual = 0;
  let surge = 0, quiet = 0, pressure = 0, respite = 0, turn = 0, tremor = 0, cough = 0;
  if (!heads.length) heads.push(cellAt(-4.9, Z0));
  const sites = [[2.45, -2.7], [-1.15, -1.45], [-3.3, -2.35]].map(([x, z]) => {
    const cell = cellAt(x, z);
    return { x: cellX[cell], z: cellZ[cell], cell, state: 0, t: 0, size: 0, jet: 0, owed: 0, ground: base[cell] };
  });

  function pour(i, amount, heat) {
    if (!(amount > 0)) return;
    Q[i] = (Q[i] * D[i] + heat * amount) / (D[i] + amount); D[i] += amount;
  }

  // Ethan should be able to trust the flood. Melt only moves from the higher surface to the
  // lower one, each cell can give away no more than it holds, and nothing is created except at
  // a source or lost except at the front drain. Overflow at the lowest edge is therefore a
  // result, not an animation. — Claude Opus 5.6
  function flow() {
    dD.fill(0); dQ.fill(0);
    for (let e = 0; e < EDGES; e++) {
      const a = eA[e], b = eB[e];
      if (D[a] <= FILM && D[b] <= FILM) continue;
      const fallen = G[a] + W[a] + D[a] - G[b] - W[b] - D[b], up = fallen > 0 ? a : b, down = fallen > 0 ? b : a;
      const free = D[up] - FILM;
      if (free <= 0) continue;
      const q = Math.min(free / 6.5, 0.13 * Math.min(1, free / 0.06) * (1 - 0.95 * C[up]) * Math.abs(fallen));
      dD[up] -= q; dD[down] += q; dQ[up] -= q * Q[up]; dQ[down] += q * Q[up];
      const dir = HEX[eK[e]], s = up === a ? q : -q;
      FX[a] += dir[0] * s; FZ[a] += dir[1] * s; FX[b] += dir[0] * s; FZ[b] += dir[1] * s;
    }
    for (let i = 0; i < CELLS; i++) {
      if (dD[i] === 0 && dQ[i] === 0) continue;
      const next = Math.max(0, D[i] + dD[i]);
      if (next > 1e-5) Q[i] = clamp((D[i] * Q[i] + dQ[i]) / next, 0, 1.05);
      D[i] = next;
    }
    for (let i = CELLS - COLS; i < CELLS; i++) if (D[i] > FILM) { const q = (D[i] - FILM) * 0.25; D[i] -= q; drained += q; }
    let part = 1;
    for (const site of sites) part -= site.state === 2 ? 0.45 : site.state === 3 ? 0.18 : 0;
    const amount = FEED * STEP * Math.max(0.3, part) * (1 + 1.2 * surge) / heads.length;
    // A brimming source stops taking melt. The rest of that push becomes pressure below.
    for (const i of heads) if (topOf(i) < base[i] + 0.8) pour(i, amount, 1.02);
  }

  // Slow changes: cooling, setting, light, rain and moss. Runs once per drawn step.
  function age(dt, steps) {
    total = 0;
    const site = sites[turn], rain = U.uRain.value, fast = Math.min(1, dt * 5);
    for (let i = 0; i < CELLS; i++) {
      const d = D[i];
      if (d > 0) {
        const thin = d < 0.03, floor = thin ? 0.15 : 0.45;
        total += d;
        if (Q[i] > floor) Q[i] -= (Q[i] - floor) * dt * (thin ? 0.30 : 0.034);
        if (Q[i] > 0.35) Q[i] -= C[i] * dt * 0.10;
        S[i] = Math.max(S[i], Q[i] * 0.62);
        if (d < 0.0006 || (d < FILM + 0.005 && Q[i] < 0.55)) {
          const m = Math.min(d, d < 0.0006 ? d : 0.012 * dt);
          D[i] -= m; G[i] += m; setv[i] += m;
        }
      } else S[i] = Math.max(0, S[i] - (S[i] * 0.055 + 0.011) * dt);
      C[i] = Math.max(0, C[i] - dt * 0.36);
      if (steps) {
        const k = SX / (steps * STEP * 2 * Math.max(D[i], 0.045));
        let ax = FX[i] * k, az = FZ[i] * k; const l = Math.hypot(ax, az);
        if (l > 0.85) { ax *= 0.85 / l; az *= 0.85 / l; }
        vx[i] += (ax - vx[i]) * fast; vz[i] += (az - vz[i]) * fast; FX[i] = FZ[i] = 0;
      }
      const r = Math.hypot(cellX[i] - site.x, cellZ[i] - site.z), dome = r < 1.35 ? 1 - ease(0, 1.35, r) : 0;
      W[i] += (dome * pressure * 0.36 - W[i]) * Math.min(1, dt * 1.6);
      if (Math.abs(W[i]) < 1e-5) W[i] = 0;
      const px = (cellX[i] - rain.x) / 1.75, pz = (cellZ[i] - rain.y) / 1.5;
      if (rain.z > 0.05 && px * px + pz * pz < 1) {
        R[i] = Math.min(1, R[i] + dt * 0.5 * rain.z); S[i] = Math.max(0, S[i] - dt * 0.05 * rain.z);
        if (d > 0.01) C[i] = Math.max(C[i], 0.24 * rain.z);
      } else R[i] = Math.max(0, R[i] - dt * 0.036);
      // The oldest rock greens first. Stone set during this visit follows much more slowly.
      if (D[i] < 0.004 && S[i] < 0.12) {
        if (E[i] < 0.72 && R[i] > 0.05) M[i] = Math.min(1, M[i] + dt * 0.125 * R[i] * (G[i] - base[i] > 0.04 ? 0.35 : 1) * (0.55 + 0.45 * hash[i]));
      } else M[i] = Math.max(0, M[i] - dt * 0.9);
      relaxed[i] = Math.max(wet(i) ? ease(0.006, 0.06, D[i]) * (0.35 + 0.65 * Q[i]) * (1 - 0.72 * C[i]) : 0, S[i] * 0.5, dome * pressure * 0.8);
    }
    // After a long quiet spell the river works its own way back: hot melt undercuts raised stone,
    // slowly enough that a dam sags rather than disappears. — Claude Opus 5.6
    if (quiet > 45) for (let i = 0; i < CELLS; i++) {
      const lifted = G[i] - base[i];
      if (lifted < 0.015) continue;
      let hot = false;
      for (let k = 0; k < 6; k++) { const n = nbr[i * 6 + k]; if (n >= 0 && D[n] > 0.05 && Q[n] > 0.5) hot = true; }
      if (!hot) continue;
      const cut = Math.min(lifted, dt * 0.013), heaved = Math.min(cut, Math.max(0, lifted - setv[i]));
      G[i] -= cut; S[i] = Math.max(S[i], 0.3);
      if (cut > heaved) { const m = Math.min(setv[i], cut - heaved); setv[i] -= m; pour(i, m, 0.7); }
    }
    // Light creeps outwards from the melt and carries the melt's level with it.
    for (let i = 0; i < CELLS; i++) {
      let sum = 0, level = 0, count = 0;
      for (let k = 0; k < 6; k++) { const n = nbr[i * 6 + k]; if (n >= 0) { sum += E[n]; level += E[n] * L[n]; count++; } }
      const own = relaxed[i], goal = own + (1 - own) * 0.80 * sum / count;
      E[i] += (goal - E[i]) * 0.35;
      const surface = own > 0.2 ? topOf(i) : sum > 0.001 ? level / sum : base[i];
      L[i] += (surface - L[i]) * 0.3;
    }
  }

  // ---- Skin ----
  function dress() {
    const { aState, aLight } = columns.arrays;
    near.fill(0);
    for (let i = 0; i < CELLS; i++) if (wet(i)) { near[i] = 2; for (let k = 0; k < 6; k++) { const n = nbr[i * 6 + k]; if (n >= 0 && !near[n]) near[n] = 1; } }
    for (let i = 0; i < CELLS; i++) {
      const bed = G[i] + W[i];
      if (near[i] === 2) F[i] = bed + D[i];
      else if (near[i]) {
        let sum = 0, count = 0;
        for (let k = 0; k < 6; k++) { const n = nbr[i * 6 + k]; if (n >= 0 && near[n] === 2) { sum += topOf(n); count++; } }
        F[i] = Math.min(sum / Math.max(1, count), bed - 0.03);
      } else F[i] = bed - 0.12;
      // Stone sinks a little once melt covers it, so no corner pokes through a pouring lip.
      aState[i * 4] = bed - Math.min(0.10, D[i] * 1.5); aState[i * 4 + 1] = S[i]; aState[i * 4 + 2] = M[i]; aState[i * 4 + 3] = R[i];
    }
    for (let i = 0; i < CELLS; i++) {
      let lx = 0, lz = 0, ax = 0, az = 0;
      for (let k = 0; k < 6; k++) {
        const n = nbr[i * 6 + k];
        if (n < 0) continue;
        const de = E[n] - E[i]; lx += HEX[k][0] * de; lz += HEX[k][1] * de;
        if (near[i] && near[n]) { const df = F[n] - F[i]; ax += HEX[k][0] * df; az += HEX[k][1] * df; }
      }
      gx[i] = lx / 3; gz[i] = lz / 3; sx[i] = ax / (3 * SX); sz[i] = az / (3 * SX);
      aLight[i * 4] = gx[i]; aLight[i * 4 + 1] = gz[i]; aLight[i * 4 + 2] = E[i]; aLight[i * 4 + 3] = L[i];
    }
    columns.touch('aState', 'aLight');
    for (let v = 0; v < SKIN; v++) {
      const a = stencil[v * 7], b = v < CELLS ? -1 : stencil[v * 7 + 1];
      if (!near[a] && (b < 0 || !near[b])) { if (awake[v]) { awake[v] = 0; skinSurf[v * 4 + 2] = 0; } continue; }
      awake[v] = 1;
      let h = 0, q = 0, d = 0, c = 0, ux = 0, uz = 0, ax = 0, az = 0, warm = 0;
      for (let k = v * 7; k < v * 7 + 7; k++) {
        const n = stencil[k], w = share[k];
        if (n < 0 || w === 0) continue;
        h += F[n] * w; d += D[n] * w; c += C[n] * w; ax += sx[n] * w; az += sz[n] * w;
        if (near[n] === 2) { q += Q[n] * w; ux += vx[n] * w; uz += vz[n] * w; warm += w; }
      }
      // Let melt run over a lip before it drops. Plain smoothing cut the corner off every fall.
      if (b < 0) { if (near[a] === 2) h = Math.max(h, G[a] + W[a] + Math.min(D[a], 0.05)); }
      else if (near[a] === 2 && near[b] === 2) h = Math.max(h, Math.max(G[a] + W[a], G[b] + W[b]) + 0.02);
      const o = v * 4, k = 1 / Math.max(warm, 0.001);
      skinSurf[o] = h; skinSurf[o + 1] = q * k; skinSurf[o + 2] = d; skinSurf[o + 3] = c;
      skinFlow[o] = ux * k; skinFlow[o + 1] = uz * k; skinFlow[o + 2] = ax; skinFlow[o + 3] = az;
    }
    for (let col = 0; col < COLS; col++) {
      const from = (CELLS - COLS + col) * 4;
      for (const row of [SKIN + col, SKIN + COLS + col]) for (let k = 0; k < 4; k++) { skinSurf[row * 4 + k] = skinSurf[from + k]; skinFlow[row * 4 + k] = skinFlow[from + k]; }
    }
    surfAttribute.needsUpdate = flowAttribute.needsUpdate = true;
  }

  // ---- Small things ----
  let knockAt = 0;
  function knock(x, z, strength) { U.uKnock.value[knockAt++ % KNOCKS].set(x, z, time, strength); }

  const drops = Array.from({ length: DROPS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, heat: 0, mass: 0 }));
  let dropAt = 0;
  function fling(x, y, z, ux, uy, uz, size, heat, mass) {
    const p = drops[dropAt++ % DROPS];
    if (p.on) { const c = cellAt(p.x, p.z); pour(c, p.mass, p.heat); }   // a recycled drop still lands somewhere
    Object.assign(p, { on: true, x, y, z, vx: ux, vy: uy, vz: uz, size, heat, mass });
  }
  function moveDrops(dt) {
    const { aPlace, aFly } = dropMesh.arrays;
    for (let i = 0; i < DROPS; i++) {
      const p = drops[i], o = i * 4;
      if (p.on) {
        p.vy -= 5.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.heat = Math.max(0.2, p.heat - dt * 0.24);
        const c = cellAt(p.x, p.z);
        if (p.y < topOf(c) && p.vy < 0) {
          p.on = false;
          if (wet(c)) pour(c, p.mass, p.heat);
          else { G[c] += p.mass; setv[c] += p.mass; S[c] = Math.max(S[c], p.heat * 0.85); }
        }
      }
      aPlace[o] = p.x; aPlace[o + 1] = p.y; aPlace[o + 2] = p.z; aPlace[o + 3] = p.on ? p.size : 0;
      aFly[o] = p.vx; aFly[o + 1] = p.vy; aFly[o + 2] = p.vz; aFly[o + 3] = p.heat;
    }
    dropMesh.touch('aPlace', 'aFly');
  }

  const puffs = Array.from({ length: PUFFS }, () => ({ on: false, x: 0, y: 0, z: 0, up: 0, size: 0, t: 0, life: 1, warm: 0, alpha: 0, seed: random() }));
  const weather = { vapour: 0.12, x: 0, z: -1.4, left: 0, power: 0, hiss: 0 };
  let puffAt = 0;
  function steam(x, y, z, size, warm = 0.5, alpha = 0.5, life = 2.6) {
    const p = puffs[puffAt++ % PUFFS];
    Object.assign(p, { on: true, x: x + (random() - 0.5) * 0.12, y: y + size * 0.35, z: z + 0.05, up: 0.34 + random() * 0.26, size, t: 0, life: life * (0.8 + 0.4 * random()), warm, alpha, seed: random() });
  }
  function evaporate(x, z, amount) {
    weather.vapour = Math.min(1.2, weather.vapour + amount);
    weather.x += (clamp(x, -4, 4) - weather.x) * Math.min(1, amount * 4); weather.z += (clamp(z, -3.4, 0.8) - weather.z) * Math.min(1, amount * 4);
  }

  // Steam is never lost. It hangs over the place it came from until it is heavy enough to rain.
  function moveWeather(dt) {
    evaporate(-0.4, -1.4, dt * 0.007);
    if (weather.vapour >= 1 && weather.left <= 0) { weather.left = 11; weather.vapour = 0; }
    weather.left -= dt;
    weather.power += ((weather.left > 0 ? 1 : 0) - weather.power) * Math.min(1, dt * 1.1);
    if (weather.power < 0.004) weather.power = 0;
    const rain = U.uRain.value;
    if (weather.power < 0.05) { rain.x = weather.x; rain.y = weather.z; }
    rain.z = weather.power;
    weather.hiss -= dt * weather.power;
    if (weather.hiss < 0) {
      weather.hiss = 0.16;
      const a = random() * 6.2832, r = Math.sqrt(random()), c = cellAt(rain.x + Math.cos(a) * r * 1.6, rain.y + Math.sin(a) * r * 1.4);
      if (wet(c) || S[c] > 0.25) steam(cellX[c], topOf(c), cellZ[c], 0.13 + random() * 0.12, 0.7, 0.42, 1.8);
    }
    const { aPlace, aMist } = puffMesh.arrays;
    for (let i = 0; i < PUFFS; i++) {
      const p = puffs[i], o = i * 4;
      let alpha = 0;
      if (p.on) {
        p.t += dt;
        const k = p.t / p.life;
        if (k >= 1) p.on = false;
        else { p.y += p.up * dt * (1 - 0.6 * k); p.x -= dt * 0.09 * k; alpha = p.alpha * ease(0, 0.12, k) * (1 - ease(0.4, 1, k)); }
      }
      aPlace[o] = p.x; aPlace[o + 1] = p.y; aPlace[o + 2] = p.z; aPlace[o + 3] = p.size * (0.7 + 1.5 * Math.min(1, p.t / p.life));
      aMist[o] = alpha; aMist[o + 1] = p.seed; aMist[o + 2] = p.warm * (1 - Math.min(1, p.t / p.life)); aMist[o + 3] = 1.12;
    }
    const gather = Math.max(ease(0.22, 1, weather.vapour) * 0.8, weather.power);
    for (let i = 0; i < CLOUD; i++) {
      const o = (PUFFS + i) * 4, a = i * 2.39996, r = 1.5 * Math.sqrt((i + 0.5) / CLOUD);
      aPlace[o] = rain.x + Math.cos(a) * r * 1.25 + Math.sin(time * 0.05 + i) * 0.14; aPlace[o + 1] = 1.72 + 0.16 * Math.sin(i * 2.1) + 0.12 * (1 - gather);
      aPlace[o + 2] = rain.y + Math.sin(a) * r * 0.6; aPlace[o + 3] = 0.62 + 0.24 * Math.sin(i * 3.7 + 1);
      aMist[o] = gather * 0.46; aMist[o + 1] = 0.13 + i * 0.071; aMist[o + 2] = 0.22; aMist[o + 3] = 0.62;
    }
    puffMesh.touch('aPlace', 'aMist');
  }

  // ---- Glass ----
  const shards = Array.from({ length: SHARDS }, () => ({ state: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, wait: 0, heat: 0, craze: 0, size: 0, thick: 0.02, mass: 0, q: new T.Quaternion(), lie: new T.Quaternion(), wx: 0, wy: 0, wz: 0 }));
  const spin = new T.Quaternion(), upward = new T.Vector3(0, 1, 0), tiltAxis = new T.Vector3();
  let shardAt = 0, plateAt = 0;
  function takeShard(corners) {
    let i = shardAt;
    for (let n = 0; n < SHARDS; n++) { i = (shardAt + n) % SHARDS; if (shards[i].state === 0) break; if (n > 90 && shards[i].state === 3) break; }
    shardAt = (i + 1) % SHARDS;
    const s = shards[i];
    if (s.mass > 0) { pour(cellAt(s.x, s.z), s.mass, 0.6); s.mass = 0; }
    spreadCorners(glass.arrays, i, corners, 0);
    glass.touch('aC0', 'aC1', 'aC2');
    s.q.identity(); s.t = 0; s.craze = 0;
    return s;
  }
  function launch(s, x, z, power) {
    const dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz) + 0.05;
    s.state = 2; s.t = 0;
    s.vx = dx / l * power * (0.35 + 0.65 * random()); s.vz = dz / l * power * (0.35 + 0.65 * random()); s.vy = (1.25 + 1.15 * random()) * (0.6 + 0.4 * power);
    s.wx = (random() - 0.5) * 13; s.wy = (random() - 0.5) * 6; s.wz = (random() - 0.5) * 13;
  }
  // A tap cools the skin faster than it can shrink. It turns to glass at once, crazes, and
  // about half a second later throws itself apart. — Claude Opus 5.6
  function quench(x, z) {
    for (const piece of plates[plateAt++ % plates.length]) {
      const px = x + piece.x, pz = z + piece.z, c = cellAt(px, pz);
      if (D[c] < 0.02) continue;
      const s = takeShard(piece.corners);
      s.mass = Math.min(0.012, D[c] * 0.3); D[c] -= s.mass;
      s.state = 1; s.x = px; s.z = pz; s.y = topOf(c) + 0.02; s.heat = Q[c]; s.size = 1; s.thick = 0.014 + 0.014 * random();
      s.wait = 0.46 + Math.hypot(piece.x, piece.z) * 0.30 + random() * 0.10;
    }
    for (let i = 0; i < CELLS; i++) { const r = Math.hypot(cellX[i] - x, cellZ[i] - z); if (r < 0.62) C[i] = Math.max(C[i], 1 - 0.7 * r); }
    for (let k = 0; k < 6; k++) steam(x + (random() - 0.5) * 0.6, topOf(cellAt(x, z)), z + (random() - 0.5) * 0.4, 0.15 + random() * 0.17, 0.9, 0.52);
    evaporate(x, z, 0.13); knock(x, z, 0.35);
  }
  function moveShards(dt) {
    const { aPlace, aTurn, aHot } = glass.arrays;
    for (let i = 0; i < SHARDS; i++) {
      const s = shards[i];
      let show = s.size;
      if (s.state) {
        s.t += dt;
        const c = cellAt(s.x, s.z), top = topOf(c);
        if (s.state === 1) {
          s.y += (top + 0.02 - s.y) * Math.min(1, dt * 12); s.craze = ease(0.02, 0.36, s.t); s.heat = Math.max(0.25, s.heat - dt * 0.5);
          if (s.t > s.wait) launch(s, s.x - (random() - 0.5) * 0.4, s.z - (random() - 0.5) * 0.4, 0.95);
        } else if (s.state === 2) {
          s.vy -= 5.2 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
          s.heat = Math.max(0, s.heat - dt * 0.35); s.craze = Math.max(0, s.craze - dt * 0.6);
          spin.set(s.wx * dt * 0.5, s.wy * dt * 0.5, s.wz * dt * 0.5, 1).normalize(); s.q.premultiply(spin).normalize();
          if (s.y < top + 0.02 && s.vy < 0) {
            if (D[c] > 0.02) { s.state = 4; s.t = 0; pour(c, s.mass, 0.7); s.mass = 0; }
            else if (s.vy < -1.1) { s.y = top + 0.02; s.vy *= -0.26; s.vx *= 0.45; s.vz *= 0.45; s.wx *= 0.4; s.wy *= 0.4; s.wz *= 0.4; }
            else {
              s.state = 3; s.t = 0; G[c] += s.mass; setv[c] += s.mass; s.mass = 0;
              const a = random() * 6.2832;
              s.lie.setFromAxisAngle(upward, a); spin.setFromAxisAngle(tiltAxis.set(Math.cos(a), 0, Math.sin(a)), 0.15 + random() * 0.55); s.lie.premultiply(spin);
            }
          }
        } else if (s.state === 3) {
          s.y += (top + 0.035 - s.y) * Math.min(1, dt * 14); s.q.slerp(s.lie, Math.min(1, dt * 11)); s.heat = Math.max(0, s.heat - dt * 0.2); s.craze = Math.max(0, s.craze - dt * 0.4);
          if (D[c] > 0.03) { s.state = 4; s.t = 0; }
        } else {
          s.y = top - s.t * 0.035; s.x += vx[c] * dt * 0.7; s.z += vz[c] * dt * 0.7; s.heat = Math.min(0.8, s.heat + dt * 0.5); s.craze = Math.min(1, s.craze + dt * 0.8);
          show = s.size * (1 - ease(0.7, 1.9, s.t));
          if (s.t > 1.9) { s.state = 0; show = 0; }
        }
      } else show = 0;
      aPlace[i * 4] = s.x; aPlace[i * 4 + 1] = s.y; aPlace[i * 4 + 2] = s.z; aPlace[i * 4 + 3] = s.thick;
      aTurn[i * 4] = s.q.x; aTurn[i * 4 + 1] = s.q.y; aTurn[i * 4 + 2] = s.q.z; aTurn[i * 4 + 3] = s.q.w;
      aHot[i * 3] = s.heat; aHot[i * 3 + 1] = s.craze; aHot[i * 3 + 2] = show;
    }
    glass.touch('aPlace', 'aTurn', 'aHot');
  }

  // ---- Bridges ----
  const spans = Array.from({ length: SPANS }, () => ({ state: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, sag: 0, heat: 0, size: 0, ca: 0, cb: 0, ha: 0, hb: 0, fall: 0, pollenAt: -1, backward: false }));
  let spanAt = 0;
  function beginSpan(cell) {
    for (let n = 0; n < SPANS; n++) if (spans[(spanAt + n) % SPANS].state === 0) { spanAt = (spanAt + n) % SPANS; break; }
    const s = spans[spanAt], k = spanAt; spanAt = (spanAt + 1) % SPANS;
    Object.assign(s, { state: 1, ca: cell, ax: cellX[cell], ay: topOf(cell), az: cellZ[cell], bx: cellX[cell], by: topOf(cell) + 0.1, bz: cellZ[cell], sag: 0.04, heat: 1, size: 0.07, fall: 0, pollenAt: -1 });
    return k;
  }
  function finishSpan(s) {
    let best = -1, near_ = 0.46;
    for (let i = 0; i < CELLS; i++) {
      if (wet(i) || i === s.ca) continue;
      const d = Math.hypot(cellX[i] - s.bx, cellZ[i] - s.bz) - 0.25 * clamp(G[i] - base[i], 0, 0.6);
      if (d < near_) { near_ = d; best = i; }
    }
    const long = best < 0 ? 0 : Math.hypot(cellX[best] - s.ax, cellZ[best] - s.az);
    if (long < 0.42) { s.state = 3; return; }
    Object.assign(s, { state: 2, cb: best, bx: cellX[best], bz: cellZ[best], ha: topOf(s.ca), hb: topOf(best), size: 0.052 });
    for (let k = 1; k < 5; k++) steam(mix(s.ax, s.bx, k / 5), mix(s.ay, topOf(best), k / 5), mix(s.az, s.bz, k / 5), 0.13, 0.6, 0.4, 1.8);
    evaporate((s.ax + s.bx) / 2, (s.az + s.bz) / 2, 0.07); knock(s.bx, s.bz, 0.5);
  }
  const supported = bridge => D[bridge.ca] <= 0.04 && D[bridge.cb] <= 0.04 &&
    topOf(bridge.ca) >= bridge.ha - 0.22 && topOf(bridge.cb) >= bridge.hb - 0.22;
  function moveSpans(dt) {
    const { aFrom, aTo, aGlass } = spanMesh.arrays;
    for (let i = 0; i < SPANS; i++) {
      const s = spans[i], long = Math.hypot(s.bx - s.ax, s.by - s.ay, s.bz - s.az);
      if (s.state === 1) {
        s.ay += (topOf(s.ca) - s.ay) * Math.min(1, dt * 12); s.size = 0.085 / (1 + long * 0.42); s.sag = 0.05 + 0.10 * long;
        if (long > 4.6) s.state = 3;                          // drawn too thin, it parts
      } else if (s.state === 2) {
        const a = topOf(s.ca), b = topOf(s.cb), ease_ = Math.min(1, dt * 9);
        s.ay += (a - s.ay) * ease_; s.by += (b - s.by) * ease_; s.heat = Math.max(0, s.heat - dt * 0.17);
        // A bridge lasts as long as both of its feet do.
        if (!supported(s)) s.state = 3;
        s.ha = Math.max(s.ha, a); s.hb = Math.max(s.hb, b);
      } else if (s.state === 3) {
        s.fall += dt * 3.4; s.by -= s.fall * dt; s.sag += dt * 0.5; s.heat = Math.min(1, s.heat + dt * 0.4);
        if (s.by < topOf(cellAt(s.bx, s.bz)) - 0.1) s.size -= dt * 0.09;
        if (s.size <= 0) { s.state = 0; s.size = 0; s.by = s.ay; }
      }
      aFrom[i * 4] = s.ax; aFrom[i * 4 + 1] = s.ay - 0.02; aFrom[i * 4 + 2] = s.az; aFrom[i * 4 + 3] = s.sag;
      aTo[i * 4] = s.bx; aTo[i * 4 + 1] = s.by - 0.02; aTo[i * 4 + 2] = s.bz; aGlass[i * 2] = s.heat; aGlass[i * 2 + 1] = s.state ? s.size : 0;
      const pollen = (time - s.pollenAt) / 0.32;
      aTo[i * 4 + 3] = s.state === 2 && pollen >= -0.2 && pollen <= 1.2 ? (s.backward ? 1 - pollen : pollen) : -1;
    }
    spanMesh.touch('aFrom', 'aTo', 'aGlass');
  }

  // ---- Stone-skaters ----
  // They have their own business: they look for crust that will bear them, so a track of cooled
  // river soon becomes their rink, and they leave for rock whenever it softens. — Claude Opus 5.6
  const skaters = Array.from({ length: SKATERS }, (_, id) => ({ id, state: 2, x: 0, y: 0, z: 0, vx: 0, vz: 0, gx: 0, gz: 0, turn: random() * 6.28, t: 0, wait: 0.5 + id * 0.55, dur: 1, high: 0, fx: 0, fy: 0, fz: 0, tx: 0, tz: 0, span: -1, way: 1, lean: 0, size: 0.31 + 0.09 * random() }));
  const goal = { ok: false, x: 0, z: 0 };
  function findCell(s, reach, lava, fromX = 0, fromZ = 0, flee = false) {
    let best = -1e9; goal.ok = false;
    for (let n = 0; n < 26; n++) {
      const a = random() * 6.2832, r = reach * (0.18 + 0.82 * Math.sqrt(random())), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (Math.abs(x) > 5 || z < -4.9 || z > 2) continue;
      const c = cellAt(x, z);
      if (lava ? D[c] < 0.03 : D[c] > 0.004 || S[c] > 0.45 || c === seedCell) continue;
      const rise = Math.abs(topOf(c) - s.y);
      if (rise > 0.95) continue;
      const score = random() - rise * 0.6 + (lava ? C[c] * 2.4 - Math.max(0, Q[c] - 0.9) * 2 : 0) + (flee ? Math.hypot(x - fromX, z - fromZ) * 2 : 0);
      if (score > best) { best = score; goal.ok = true; goal.x = cellX[c]; goal.z = cellZ[c]; }
    }
    return goal.ok;
  }
  function hop(s) {
    const far_ = Math.hypot(goal.x - s.x, goal.z - s.z), rise = topOf(cellAt(goal.x, goal.z)) - s.y;
    Object.assign(s, { state: 1, t: 0, fx: s.x, fy: s.y, fz: s.z, tx: goal.x, tz: goal.z, dur: 0.40 + 0.24 * far_, high: 0.16 + 0.17 * far_ + Math.max(0, rise) * 0.5 });
  }
  function scare(x, z, reach) {
    for (const s of skaters) if (s.state !== 1 && s.state !== 3 && Math.hypot(s.x - x, s.z - z) < reach && findCell(s, 1.5, false, x, z, true)) hop(s);
  }
  function moveSkaters(dt) {
    const { aPose, aHead } = skaterMesh.arrays;
    for (const s of skaters) {
      s.t += dt;
      let tuck = 0, facing = s.turn;
      if (s.state === 0) {
        const c = cellAt(s.x, s.z), dx = s.gx - s.x, dz = s.gz - s.z, l = Math.hypot(dx, dz) + 1e-4;
        const pace = 0.62 + 0.42 * C[c], carve = 0.6 * Math.sin(time * 2.2 + s.id * 1.7);
        s.vx += ((dx - dz * carve) / l * pace + vx[c] * 0.25 - s.vx) * Math.min(1, dt * 2.4);
        s.vz += ((dz + dx * carve) / l * pace + vz[c] * 0.25 - s.vz) * Math.min(1, dt * 2.4);
        const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt, n = cellAt(nx, nz), soft = Q[c] > 0.94 && C[c] < 0.08 && s.t > 1.8;
        if (D[n] < 0.012 || (soft && random() < dt * 0.8)) { if (findCell(s, 1.3, false)) hop(s); else { s.vx *= -0.5; s.vz *= -0.5; s.gx = s.x; s.gz = s.z; } }
        else if (Math.abs(topOf(n) - s.y) > 0.12) { if (findCell(s, 0.8, true)) hop(s); else s.y += (topOf(c) - s.y) * Math.min(1, dt * 8); }
        else { s.x = nx; s.z = nz; s.y += (topOf(n) - s.y) * Math.min(1, dt * 9); }
        if (s.state === 0 && (l < 0.17 || s.t > 6)) {
          s.t = 0;
          if (random() < 0.28 && findCell(s, 1.3, false)) hop(s);
          else if (findCell(s, 1.7, true)) { s.gx = goal.x; s.gz = goal.z; }
        }
        if (Math.hypot(s.vx, s.vz) > 0.03) facing = Math.atan2(s.vz, s.vx);
      } else if (s.state === 1) {
        const k = Math.min(1, s.t / s.dur), c = cellAt(s.tx, s.tz);
        s.x = mix(s.fx, s.tx, k); s.z = mix(s.fz, s.tz, k); s.y = mix(s.fy, topOf(c), k) + s.high * 4 * k * (1 - k);
        tuck = Math.sin(Math.PI * k); facing = Math.atan2(s.tz - s.fz, s.tx - s.fx);
        if (k >= 1) {
          s.t = 0;
          if (D[c] > 0.012) {
            s.state = 0; s.vx = Math.cos(facing) * 0.6; s.vz = Math.sin(facing) * 0.6; s.gx = s.x + s.vx * 0.5; s.gz = s.z + s.vz * 0.5;
            if (Q[c] > 0.6) steam(s.x, s.y, s.z, 0.07, 0.6, 0.3, 1.1);
          } else { s.state = 2; s.wait = 1.4 + 3.6 * random(); }
        }
      } else if (s.state === 2) {
        const c = cellAt(s.x, s.z);
        s.y += (topOf(c) - s.y) * Math.min(1, dt * 12); s.wait -= dt * (S[c] > 0.4 || D[c] > 0.02 ? 6 : 1); s.vx = s.vz = 0;
        facing = s.turn + Math.sin(time * 0.6 + s.id) * dt * 0.7;
        if (s.wait < 0) {
          s.wait = 0.8; s.span = -1;
          for (let k = 0; k < SPANS; k++) {
            const p = spans[k];
            if (p.state !== 2 || p.heat > 0.3 || random() > 0.8) continue;
            const a = Math.hypot(p.ax - s.x, p.az - s.z), b = Math.hypot(p.bx - s.x, p.bz - s.z);
            if (Math.min(a, b) < 0.9) { s.span = k; s.way = a < b ? 1 : -1; s.state = 3; s.t = 0; break; }
          }
          if (s.state === 2 && (findCell(s, 2.1, true) || findCell(s, 1.6, false))) hop(s);
        }
      } else {
        const p = spans[s.span], long = Math.hypot(p.bx - p.ax, p.bz - p.az) + 0.01, k = clamp(s.t * 0.42 / long, 0, 1), u = s.way > 0 ? k : 1 - k, near_ = Math.min(1, dt * 9);
        s.x += (mix(p.ax, p.bx, u) - s.x) * near_; s.z += (mix(p.az, p.bz, u) - s.z) * near_;
        s.y += (mix(p.ay, p.by, u) - p.sag * 4 * u * (1 - u) + 0.04 - s.y) * near_;
        facing = Math.atan2((p.bz - p.az) * s.way, (p.bx - p.ax) * s.way);
        if (k >= 1 || p.state !== 2) { s.state = 2; s.wait = 1; if (findCell(s, 1.4, false)) hop(s); }
      }
      let swing = facing - s.turn; swing -= 6.28318 * Math.round(swing / 6.28318);
      s.turn += swing * Math.min(1, dt * 6);
      s.lean += (clamp(swing * 0.8, -0.5, 0.5) - s.lean) * Math.min(1, dt * 5);
      const o = s.id * 4;
      aPose[o] = s.x; aPose[o + 1] = s.y; aPose[o + 2] = s.z; aPose[o + 3] = s.size;
      aHead[o] = Math.cos(s.turn); aHead[o + 1] = Math.sin(s.turn); aHead[o + 2] = s.lean; aHead[o + 3] = tuck;
    }
    skaterMesh.touch('aPose', 'aHead');
  }

  // ---- Garden ----
  const plantOf = new Int16Array(CELLS).fill(-1), plants = Array.from({ length: PLANTS }, () => ({ cell: -1, grown: 0, size: 0, dx: 0, dz: 0 }));

  // Bring rain down to paint a living trail on the riverbank. A tap passes
  // pollen through three rings of neighbouring stone. Lava breaks the chain,
  // but a glass bridge that has cooled gives it a way across. — GPT-6.3 Astra
  const bloomAt = zonePlay ? floats() : null;
  const frontier = zonePlay ? new Int16Array(CELLS) : null;
  const visited = zonePlay ? new Uint8Array(CELLS) : null;
  const fertile = i => i >= 0 && i !== seedCell && D[i] < 0.004 && S[i] < 0.12 && E[i] < 0.72;
  function sow(cell, rings) {
    if (!fertile(cell)) return;
    visited.fill(0);
    frontier[0] = cell;
    visited[cell] = 1;
    let first = 0, end = 1;
    for (let ring = 0; ring <= rings && first < end; ring++) {
      const limit = end;
      for (; first < limit; first++) {
        const i = frontier[first];
        const arrival = time + 0.15 * ring + 0.06 * hash[i];
        if (!bloomAt[i] || bloomAt[i] > arrival || time - bloomAt[i] > 0.65) bloomAt[i] = arrival;
        if (ring === rings) continue;
        for (let k = 0; k < 6; k++) {
          const j = nbr[i * 6 + k];
          if (fertile(j) && !visited[j] && Math.abs(topOf(i) - topOf(j)) < 0.46) {
            frontier[end++] = j;
            visited[j] = 1;
          }
        }
        if (rings > 1) for (const bridge of spans) {
          if (bridge.state !== 2 || bridge.heat > 0.3 || !supported(bridge)) continue;
          const to = bridge.ca === i ? bridge.cb : bridge.cb === i ? bridge.ca : -1;
          if (fertile(to) && !visited[to]) {
            bridge.pollenAt = arrival;
            bridge.backward = bridge.cb === i;
            frontier[end++] = to;
            visited[to] = 1;
          }
        }
      }
    }
  }

  // A flower rises above its column. Test the whole stem against the camera
  // ray so the visitor can touch its crown as well as its roots. — GPT-6.3 Astra
  function pickFlower() {
    let nearest = -1, best = 0.19;
    for (const plant of plants) {
      const i = plant.cell;
      if (i < 0 || plant.grown < 0.34 || !fertile(i)) continue;
      const z = cellZ[i] + plant.dz;
      if (hit.ok && z < hit.z - 0.35) continue;
      const along = (z - eye.z) / ray.z;
      const height = eye.y + ray.y * along - topOf(i);
      const gap = Math.hypot(eye.x + ray.x * along - cellX[i] - plant.dx, height - clamp(height, 0, plant.size));
      if (gap < best) { nearest = i; best = gap; }
    }
    return nearest;
  }

  // Reuse old, quiet clumps at capacity. Their moss remains while flowers move
  // to the new rain. No extra meshes accumulate during long visits. — GPT-6.3 Astra
  function replaceClump() {
    let slot = -1, oldest = time - 2;
    for (let n = 0; n < PLANTS; n++) {
      const i = plants[n].cell;
      if (bloomAt[i] < oldest) { slot = n; oldest = bloomAt[i]; }
    }
    if (slot >= 0) plantOf[plants[slot].cell] = -1;
    return slot;
  }

  function moveGarden(dt) {
    for (let i = 0, p = 0; i < CELLS; i++) {
      if (bloomAt?.[i] && !fertile(i)) bloomAt[i] = 0;
      const rooting = bloomAt?.[i] && time >= bloomAt[i] && time < bloomAt[i] + 1.8;
      if (rooting) {
        R[i] = Math.max(R[i], 0.75);
        M[i] = Math.min(1, M[i] + dt * 2.3);
      }
      if (M[i] < 0.34 || (!rooting && hash[i] < 0.40) || plantOf[i] >= 0 || i === seedCell) continue;
      while (p < PLANTS && plants[p].cell >= 0) p++;
      const slot = p < PLANTS ? p : rooting ? replaceClump() : -1;
      if (slot < 0) continue;
      plantOf[i] = slot;
      Object.assign(plants[slot], { cell: i, grown: 0.002, size: 0.17 + 0.15 * random(), dx: (random() - 0.5) * 0.10, dz: (random() - 0.5) * 0.10 });
    }
    const { aPlace, aGrow } = plantMesh.arrays;
    for (let n = 0; n < PLANTS; n++) {
      const p = plants[n], i = p.cell;
      const age = bloomAt?.[i] ? time - bloomAt[i] : Infinity;
      if (i >= 0) {
        if (D[i] > 0.01 || S[i] > 0.24) { p.grown -= dt * 1.4; if (random() < dt * 3) steam(cellX[i], topOf(i), cellZ[i], 0.07, 0.8, 0.3, 1.2); }
        else p.grown += (clamp((M[i] - 0.28) * 1.5, 0, 1) - p.grown) * dt * (age >= 0 && age < 1.8 ? 5 : 0.33);
        if (p.grown <= 0) { p.cell = -1; plantOf[i] = -1; p.grown = 0; }
        else { aPlace[n * 4] = cellX[i] + p.dx; aPlace[n * 4 + 1] = topOf(i) - 0.012; aPlace[n * 4 + 2] = cellZ[i] + p.dz; aPlace[n * 4 + 3] = p.size; aGrow[n * 3 + 1] = hash[i]; }
      }
      aGrow[n * 3] = p.grown;
      aGrow[n * 3 + 2] = ease(0, 0.26, age) * (1 - ease(0.85, 2.7, age));
    }
    plantMesh.touch('aPlace', 'aGrow');
  }

  // ---- The seed's column ----
  const seed = { stress: 0, open: false, angle: 0, speed: 0, rise: 0 };
  function strain(x, z, amount) {
    if (seed.open || Math.hypot(x - cellX[seedCell], z - cellZ[seedCell]) > 0.55) return;
    seed.stress = Math.min(1, seed.stress + amount);
    if (seed.stress < 1) return;
    seed.open = true; knock(cellX[seedCell], cellZ[seedCell], 1.2);
    fragments(cellX[seedCell], topOf(seedCell) + 0.4, cellZ[seedCell], 7, 0.3, 0.7);
  }
  function moveSeed(dt) {
    const x = cellX[seedCell], z = cellZ[seedCell], foot = topOf(seedCell) - D[seedCell];
    if (seed.open) {
      seed.speed += ((0.58 - seed.angle) * 26 - seed.speed * 4.2) * dt; seed.angle += seed.speed * dt; seed.rise = Math.min(1, seed.rise + dt * 0.32);
    }
    const up = ease(0.1, 1, seed.rise), beat = Math.pow(0.5 + 0.5 * Math.cos(time * 1.5708), 2);
    U.uFoot.value.set(x, foot, z, seed.stress); U.uSplit.value.z = seed.angle;
    U.uSeed.value.set(x, foot + 0.40 + 0.30 * up + 0.018 * up * Math.sin(time * 0.8), z, 0.92 + 0.5 * up);
    ember.position.set(x, U.uSeed.value.y, z); ember.material.opacity = 0.001 + up * (0.16 + 0.22 * beat);
  }

  // Sharp pieces thrown off dry stone or a broken dam.
  function fragments(x, y, z, count, scale, heat) {
    const pieces = plates[plateAt++ % plates.length];
    for (let k = 0; k < count; k++) {
      const s = takeShard(pieces[Math.floor(random() * pieces.length)].corners);
      s.x = x + (random() - 0.5) * 0.34; s.z = z + (random() - 0.5) * 0.28; s.y = y + random() * 0.12; s.heat = heat; s.craze = heat * 0.7;
      s.size = scale * (0.8 + 0.9 * random()); s.thick = 0.028 + 0.03 * random();
      launch(s, x, z, 0.9);
    }
  }

  // ---- The hand ----
  // Knock the top off raised stone. Whatever used to be melt becomes melt again, so breaking a
  // dam lets out exactly what it held. — Claude Opus 5.6
  function shatter(x, z) {
    let cut = 0, heat = 0, crown = -9;
    for (let i = 0; i < CELLS; i++) {
      const r = Math.hypot(cellX[i] - x, cellZ[i] - z), lifted = G[i] - base[i];
      if (r > 0.40 || lifted < 0.05 || wet(i)) continue;
      crown = Math.max(crown, topOf(i)); heat = Math.max(heat, S[i]);
      const take = Math.min(lifted, 0.62 * (1 - r)), heaved = Math.min(take, Math.max(0, lifted - setv[i])), old = Math.min(setv[i], take - heaved);
      G[i] -= take; setv[i] -= old; pour(i, old, 0.72); cut += take;
    }
    if (cut < 0.08) return false;
    fragments(x, crown, z, 13, 0.62, Math.max(0.12, heat));
    for (let k = 0; k < 3; k++) steam(x + (random() - 0.5) * 0.3, crown, z, 0.16, heat, 0.4);
    knock(x, z, 1); scare(x, z, 1.1);
    return true;
  }
  function tap(x, z) {
    const cell = cellAt(x, z);
    strain(x, z, 0.36);
    if (!wet(cell) && shatter(x, z)) return;
    let best = -1, reach = 0.5;
    for (let i = 0; i < CELLS; i++) if (D[i] > 0.02) { const r = Math.hypot(cellX[i] - x, cellZ[i] - z); if (r < reach) { reach = r; best = i; } }
    if (best >= 0) {
      const onMelt = wet(cell); quench(onMelt ? x : cellX[best], onMelt ? z : cellZ[best]); scare(x, z, 0.8);
      return;
    }
    // Bare rock rings instead. The wave shakes light out of every crack it crosses.
    knock(x, z, 1.1); scare(x, z, 1.4); fragments(x, topOf(cell) + 0.02, z, 3, 0.24, 0.05);
    steam(x, topOf(cell), z, 0.13, 0.1, 0.34, 1.6);
  }

  function raise(cx, cz, dt, held, lift) {
    const reach = 0.36 + 0.24 * ease(0, 1.6, held);
    let set = 0;
    for (let i = 0; i < CELLS; i++) {
      const dx = cellX[i] - cx, dz = cellZ[i] - cz;
      if (Math.abs(dx) > 0.9 || Math.abs(dz) > 0.9) continue;
      const r = Math.hypot(dx, dz) / reach, grip = 1 - ease(0.45, 1.3, r);
      if (grip <= 0) continue;
      C[i] = Math.min(1, C[i] + dt * 6 * grip);
      if (D[i] > 0 && grip > 0.15) {
        const m = Math.min(D[i], dt * (0.12 + 0.46 * grip));
        S[i] = Math.max(S[i], Q[i] * 0.95); D[i] -= m; G[i] += m; setv[i] += m; set += m;
      }
      if (D[i] > 0.02) continue;
      // Neighbours rise at their own pace, like keys, so the dam never lifts as one block.
      const lively = S[i] > 0.10 || E[i] > 0.16 ? 1 : 0.5;
      const want = Math.min(base[i] + 1.9, ref[i] + grip * lively * (0.13 + 0.14 * Math.min(held, 4) + lift) * (0.55 + 0.8 * hash[i]));
      if (want > G[i]) {
        G[i] += Math.min(want - G[i], dt * (0.32 + 0.55 * hash[i] + lift * 0.9));
        if (E[i] > 0.16) S[i] = Math.max(S[i], Math.min(0.72, E[i] * 0.95));
      }
    }
    if (set > 0) evaporate(cx, cz, set * 0.10);
    if (random() < dt * (set > 0 ? 13 : 3)) {
      const x = cx + (random() - 0.5) * reach * 1.6, z = cz + (random() - 0.5) * reach * 1.4;
      steam(x, topOf(cellAt(x, z)), z, 0.12 + random() * 0.13, set > 0 ? 0.8 : 0.3, set > 0 ? 0.46 : 0.26);
    }
    if (held < 1) strain(cx, cz, dt * 0.10);
    scare(cx, cz, 0.7);
  }

  const ray = new T.Vector3(), beam = new T.Vector3(), eye = U.uCam.value;
  const hit = { ok: false, x: 0, y: 0, z: 0, cell: 0 };
  const hand = { mode: '', x: 0, z: 0, y: 0, startX: 0, startY: 0, low: 0, hot: false, cell: 0, span: -1, moved: 0,
    flower: -1, watered: -1, sowAgain: 0 };
  let lastX = null, lastY = null, hover = 0, linger = 0;

  // March the pointer's ray over the heights the visitor can see, including the seed's column.
  function pick() {
    hit.ok = false;
    if (ray.z > -0.01) return;
    for (let z = Z0 + (ROWS - 1) * SZ; z > Z0 - 0.1; z -= 0.06) {
      const k = (z - eye.z) / ray.z, x = eye.x + ray.x * k, y = eye.y + ray.y * k;
      const beside = Math.abs(x) > 8.3, c = cellAt(clamp(x, -8.3, 8.3), z);
      if (y > (beside ? -0.35 : topOf(c) + (c === seedCell && !seed.open ? SEED_TALL : 0))) continue;
      hit.ok = true; hit.cell = c; hit.x = clamp(x, -8.3, 8.3); hit.z = z; hit.y = Math.max(y, -3);
      return;
    }
  }
  const acrossAt = z => clamp(eye.x + ray.x * (z - eye.z) / Math.min(-0.01, ray.z), -8.2, 8.2);

  function press(frame) {
    const { aim } = frame;
    quiet = 0; hand.startX = aim.x; hand.startY = hand.low = aim.y; hand.span = -1; hand.moved = 0;
    hand.watered = -1;
    hand.flower = zonePlay ? pickFlower() : -1;
    if (!hit.ok) {
      hand.mode = Math.abs(aim.x - 1.66) < 0.85 && aim.y > 0.55 && aim.y < 2.1 ? 'throat' : 'sky';
      hand.x = acrossAt(-1.4);
      if (hand.mode === 'sky') {
        // Cold air wrings the steam out of the sky, wherever the visitor points.
        weather.x = U.uRain.value.x = clamp(hand.x, -4.5, 4.5); weather.z = U.uRain.value.y = -1.4; weather.left = Math.max(weather.left, 4.5); weather.power = Math.max(weather.power, 0.35);
      }
      return;
    }
    const c = hit.cell;
    Object.assign(hand, { mode: 'rock', x: hit.x, z: hit.z, y: hit.y, cell: c, hot: !wet(c) && (S[c] > 0.14 || G[c] - base[c] > 0.12) });
    for (let i = 0; i < CELLS; i++) {
      ref[i] = topOf(i) - W[i];
      const r = Math.hypot(cellX[i] - hit.x, cellZ[i] - hit.z);
      if (r < 0.45) C[i] = Math.max(C[i], 0.85 - r);
    }
    steam(hit.x, topOf(c), hit.z, 0.10, wet(c) ? 0.9 : 0.2, 0.42, 1.5);
  }

  // Up means taller, sideways paints along the same depth, and down brings the hand nearer.
  // Splitting it this way lets a visitor raise a wall without choosing a tool. — Claude Opus 5.6
  function hold(frame, dt) {
    const { aim, age: held } = frame;
    quiet = 0;
    hand.moved = Math.max(hand.moved, Math.hypot(aim.x - hand.startX, aim.y - hand.startY));
    if (hand.mode === 'sky') {
      weather.left = Math.max(weather.left, 1.5);
      if (zonePlay && hit.ok) {
        weather.x = U.uRain.value.x = hit.x;
        weather.z = U.uRain.value.y = hit.z;
        if (hand.watered !== hit.cell || time > hand.sowAgain) {
          sow(hit.cell, 1);
          hand.watered = hit.cell;
          hand.sowAgain = time + 1;
        }
        return;
      }
      const x = clamp(acrossAt(-1.4), -4.5, 4.5); weather.x += (x - weather.x) * Math.min(1, dt * 3); U.uRain.value.x = weather.x;
      return;
    }
    if (hand.mode === 'throat') { cough = -0.001; return; }
    if (hand.mode !== 'rock') return;
    const dx = Math.abs(aim.x - hand.startX), dy = Math.abs(aim.y - hand.startY);
    if (hand.hot && hand.span < 0 && dx > 0.32 && dx > dy * 0.8) hand.span = beginSpan(hand.cell);
    if (hand.span >= 0) {
      const s = spans[hand.span], k = Math.min(1, dt * 16);
      if (s.state !== 1) { hand.mode = 'spent'; return; }
      const x = hit.ok ? hit.x : acrossAt(hand.z), z = hit.ok ? hit.z : hand.z, y = topOf(cellAt(x, z)) + 0.20;
      s.bx += (x - s.bx) * k; s.bz += (z - s.bz) * k; s.by += (y - s.by) * k;
      beam.set(s.bx, s.by, s.bz);
      return;
    }
    if (aim.y < hand.low - 0.02) { hand.low = aim.y; if (hit.ok) hand.z += (hit.z - hand.z) * Math.min(1, dt * 12); }
    hand.x = acrossAt(hand.z);
    const lift = clamp((aim.y - hand.low) * 0.95, 0, 1.35);
    if (held > 0.15) raise(hand.x, hand.z, dt, held, lift);
    hand.y += (topOf(cellAt(hand.x, hand.z)) - hand.y) * Math.min(1, dt * 14);
    beam.set(hand.x, hand.y + 0.02, hand.z);
  }

  function release(frame) {
    const quickTap = hand.span < 0 && frame.age < 0.26 && hand.moved < 0.16;
    if (hand.span >= 0) { if (spans[hand.span].state === 1) finishSpan(spans[hand.span]); }
    else if (hand.mode === 'rock' && quickTap) tap(hand.x, hand.z);
    else if (hand.mode === 'throat') cough = 0.5;             // it was being held shut, and now it clears itself
    // A flower can rise above the skyline. Let its tap work there too, and
    // exclude any bridge whose support was just broken by the same tap.
    if (quickTap && hand.flower >= 0) sow(hand.flower, 3);
    hand.span = -1; hand.mode = '';
  }

  // ---- The volcano ----
  // Every blocked way out raises the pressure. The ground domes, trembles and at last opens
  // somewhere new. Relief lowers it again, so the visitor can feel how close it is. — Claude Opus 5.6
  function volcanism(dt) {
    const blocked = outRate < FEED * 0.30 && total > usual + 4;
    let erupting = false;
    for (const site of sites) erupting = erupting || site.state === 2;
    respite = Math.max(0, respite - dt);
    if (!erupting && respite <= 0) pressure = clamp(pressure + (blocked ? dt / 20 : -dt / 9), 0, 1);
    const next = sites[turn];
    if (pressure > 0.2) {
      tremor -= dt;
      if (tremor < 0) { tremor = 1.5 - 0.7 * pressure; knock(next.x, next.z, 0.25 + 0.55 * pressure); steam(next.x, topOf(next.cell), next.z, 0.10 + 0.1 * pressure, 1, 0.36); }
    }
    if (pressure >= 1) {
      next.state = 2; next.t = 0; pressure = 0; erupting = true;
      knock(next.x, next.z, 1.8); scare(next.x, next.z, 2); fragments(next.x, topOf(next.cell) + 0.05, next.z, 16, 0.5, 0.9);
    }
    const { aVent } = jetMesh.arrays;
    for (let n = 0; n < sites.length; n++) {
      const v = sites[n], c = v.cell;
      let force = 0;
      if (v.state === 2) {
        v.t += dt; force = ease(0, 0.7, v.t) * (1 - 0.86 * ease(12.5, 16.5, v.t)) * (0.90 + 0.10 * Math.sin(time * 1.7));
        v.size = 1.2 * ease(0, 12, v.t);
        for (let i = 0; i < CELLS; i++) {
          const r = Math.hypot(cellX[i] - v.x, cellZ[i] - v.z);
          if (r > v.size || isRiver[i]) continue;
          // Terraces grow from the vent outwards, one ring of columns at a time.
          const step = Math.min(4, Math.floor((v.size - r) / 0.28) + 1), want = v.ground + 0.145 * step + hash[i] * 0.045 - (r < 0.2 ? 0.13 : 0);
          if (G[i] < want) { G[i] += Math.min(want - G[i], dt * 0.42 * (0.5 + hash[i])); S[i] = Math.max(S[i], 0.84); }
        }
        pour(c, dt * 0.40, 1.03);
        v.owed += dt * 22 * force;
        while (v.owed > 1) {
          v.owed -= 1;
          const a = random() * 6.2832, out = 0.25 + 0.95 * random();
          fling(v.x, topOf(c) + 0.25 + random() * 0.5 * force, v.z, Math.cos(a) * out * 0.62, 2.2 + 1.45 * random() * force, Math.sin(a) * out * 0.62, 0.022 + 0.034 * random() * random(), 1.08, 0.013);
        }
        if (random() < dt * 4) steam(v.x + (random() - 0.5) * 0.5, topOf(c) + 1.1 * force, v.z, 0.22 + 0.2 * random(), 1, 0.32, 3.4);
        if (v.t > 17) {
          v.state = 3; turn = (turn + 1) % sites.length; respite = 25; usual = Math.max(usual, total);
          for (let i = 0; i < CELLS; i++) if (Math.hypot(cellX[i] - v.x, cellZ[i] - v.z) < 1.4 && !isRiver[i]) { base[i] = G[i]; setv[i] = 0; }
        }
      } else if (v.state === 3) { pour(c, dt * FEED * 0.18, 1); force = 0.12 + 0.02 * Math.sin(time * 1.1 + n); }
      v.jet += (force - v.jet) * Math.min(1, dt * 5);
      aVent[n * 4] = v.x; aVent[n * 4 + 1] = topOf(c) - 0.04; aVent[n * 4 + 2] = v.z; aVent[n * 4 + 3] = v.jet < 0.004 ? 0 : v.jet;
    }
    jetMesh.touch('aVent');

    // Hold the far crater shut and it coughs: a surge arrives at the head of this river.
    if (cough > 0) {
      cough -= dt;
      if (cough <= 0) {
        cough = 0; surge = 1; U.uVolc.value = 1.5; knock(-4.7, -5, 1.3);
        for (const h of heads) for (let k = 0; k < 2; k++) fling(cellX[h], topOf(h) + 0.1, cellZ[h] + 0.2, (random() - 0.3) * 1.1, 1.3 + random() * 1.2, 0.4 + random() * 0.9, 0.03 + 0.03 * random(), 1.05, 0.012);
      }
    }
    surge = Math.max(0, surge - dt / 7); U.uSurge.value += (surge - U.uSurge.value) * Math.min(1, dt * 1.5);
    const breath = hand.mode === 'throat' ? -0.32 : 0.24 + 0.12 * Math.sin(time * 0.37) + 0.35 * pressure;
    U.uVolc.value += (breath - U.uVolc.value) * Math.min(1, dt * (hand.mode === 'throat' ? 5 : 0.7));
    throat.material.opacity = clamp(0.16 + 0.26 * U.uVolc.value, 0.02, 0.6);
  }

  // Let the river find its own bed before anyone sees it.
  for (let i = 0; i < CELLS; i++) { L[i] = base[i]; if (isRiver[i]) { D[i] = 0.07; Q[i] = 0.9; } }
  for (let n = 0; n < 170; n++) { for (let k = 0; k < 10; k++) flow(); age(10 * STEP, 10); }
  drained = 0; usual = total;
  for (const s of skaters) {
    const c = heads[0]; s.x = -2.4 + s.id * 0.55; s.z = -3 + s.id * 0.42; s.y = topOf(cellAt(s.x, s.z)); if (!Number.isFinite(s.y)) s.y = topOf(c);
  }

  function update(frame) {
    const { dt, aim, camera } = frame, cam = camera.position, handle = U.uHand.value;
    time = frame.time; U.uTime.value = time;
    eye.set(cam.x, cam.y * CP + cam.z * SP, -cam.y * SP + cam.z * CP);
    ray.set(aim.x, aim.y * CP + aim.z * SP, -aim.y * SP + aim.z * CP).sub(eye);
    pick();
    if (lastX !== null && Math.abs(frame.x - lastX) + Math.abs(frame.y - lastY) > 0.0015) hover = 3.5;
    lastX = frame.x; lastY = frame.y; hover = Math.max(0, hover - dt); quiet += dt; linger = Math.max(0, linger - dt);

    if (frame.pressed) { press(frame); beam.set(hand.x, hand.y, hand.z); }
    if (frame.down) hold(frame, dt);
    const working = hand.mode === 'rock';
    if (frame.released) { linger = 0.36; if (!working) linger = 0; release(frame); }

    // The shader hears about the hand in the same frame. The cells catch up behind it, which is
    // what leaves a dark trail on the river after the pointer has moved on. — Claude Opus 5.6
    const cold = working ? 0.95 : hit.ok && hover > 0 ? 0.5 : 0;
    if (working) { handle.x = hand.span >= 0 ? beam.x : hand.x; handle.y = hand.span >= 0 ? beam.z : hand.z; }
    else if (hit.ok && linger <= 0) { handle.x = hit.x; handle.y = hit.z; }
    handle.z = working ? 0.66 : 0.52;
    handle.w += (cold - handle.w) * (frame.pressed ? 0.8 : Math.min(1, dt * 9));
    if (cold && !working) for (let i = 0; i < CELLS; i++) {
      const r = Math.hypot(cellX[i] - hit.x, cellZ[i] - hit.z);
      if (r < 0.46 && C[i] < 0.5) C[i] = Math.min(0.5, C[i] + dt * 1.6 * (1.1 - r));
    }

    owed = Math.min(owed + dt, 0.06);
    const steps = Math.floor(owed / STEP + 1e-6); owed = Math.max(0, owed - steps * STEP);
    for (let n = 0; n < steps; n++) flow();
    if (steps) { outRate += (drained / (steps * STEP) - outRate) * Math.min(1, steps * STEP / 2.5); drained = 0; }
    age(dt, steps);
    volcanism(dt); moveWeather(dt); moveDrops(dt); moveShards(dt); moveSpans(dt); moveSkaters(dt); moveGarden(dt); moveSeed(dt);
    dress();

    if (!working && linger <= 0) return undefined;
    const y = beam.y, z = beam.z;
    return target.set(beam.x, y * CP - z * SP, y * SP + z * CP);
  }
  const target = new T.Vector3();
  return { update };
}

function sphereData() {
  const ball = new T.OctahedronGeometry(1, 1);
  const data = { position: [ball.attributes.position.array, 3], normal: [ball.attributes.normal.array, 3] };
  ball.dispose();
  return data;
}
