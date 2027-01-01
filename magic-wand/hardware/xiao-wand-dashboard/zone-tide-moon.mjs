import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Tide Moon: a small bright ice moon that flexes under one enormous neighbour.
// Ethan asked for places that feel made, answer the hand at once and keep what you did.
// Every effect here therefore starts from one cause: where the planet hangs. — Claude Opus 5.6

// The host camera is fixed and level, so the moon itself is pitched towards it. A tight radius
// gives both the curved horizon and enough look-down to read the plates' thickness. — Claude Opus 5.6
const EYE = 3, PITCH = 0.2705, MOON = 114;
const CA = Math.cos(PITCH), SA = Math.sin(PITCH);
const THICK = 0.62;            // plate thickness, deliberately heavy so nothing can look like paper
const WATER = -0.2;            // water level below the ice top
const RIDGE = 0.17;            // full height of a healed double ridge
const GRAV = 1.15;             // low gravity keeps spray tall and lets it curl
const PLANET_R = 2.45;         // planet radius on the z=0 framing plane
const PLANET_L = Math.hypot(PLANET_R, 8) / PLANET_R;
const HOME = { x: 0.7, y: 3.2 };
const SUN = { x: -1.45, y: 0.84 };
const STARS = 12, VENTS = 5, FLAKES = 1100, CHIPS = 40, BIG = 5, BEAST = 8, RIPS = 8;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const curveY = (x, z) => Math.sqrt(MOON * MOON - x * x - z * z) - MOON;

// One tile feeds every surface: gradient in RG, height in B and thin fracture lines in A.
// It is mipmapped, because fine procedural noise shimmers badly at this grazing angle. — Claude Opus 5.6
function makeNoiseTile(random) {
  const N = 256, height = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  let amp = 1;
  for (const per of [4, 8, 16, 32, 64]) {
    const lattice = new Float32Array(per * per);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * per, v = y / N * per, i = u | 0, j = v | 0;
      let a = u - i, b = v - j;
      a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10);
      const i1 = (i + 1) % per, j1 = (j + 1) % per;
      const top = lattice[j * per + i] * (1 - a) + lattice[j * per + i1] * a;
      const low = lattice[j1 * per + i] * (1 - a) + lattice[j1 * per + i1] * a;
      height[y * N + x] += amp * (top * (1 - b) + low * b);
    }
    amp *= 0.52;
  }
  let min = 1e9, max = -1e9;
  for (const h of height) { if (h < min) min = h; if (h > max) max = h; }
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - min) / (max - min);
  const cells = 7, px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = random(); py[i] = random(); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, h = height[k];
    const gx = height[y * N + (x + 1) % N] - height[y * N + (x + N - 1) % N];
    const gy = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x];
    const u = x / N * cells + (h - 0.5) * 0.9, v = y / N * cells + (height[((y + 90) % N) * N + (x + 40) % N] - 0.5) * 0.9;
    const ci = Math.floor(u), cj = Math.floor(v);
    let f1 = 9, f2 = 9;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const q = ((cj + b + cells) % cells) * cells + (ci + a + cells) % cells;
      const dx = ci + a + px[q] - u, dy = cj + b + py[q] - v, d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    const gap = f2 - f1, line = Math.max(1 - ease(0, 0.055, gap), 0.3 * (1 - ease(0, 0.24, gap)));
    data[k * 4] = clamp(127.5 + gx * 1100, 0, 255);
    data[k * 4 + 1] = clamp(127.5 + gy * 1100, 0, 255);
    data[k * 4 + 2] = h * 255;
    data[k * 4 + 3] = line * 255;
  }
  const tile = new T.DataTexture(data, N, N, T.RGBAFormat);
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.magFilter = T.LinearFilter; tile.minFilter = T.LinearMipmapLinearFilter;
  tile.generateMipmaps = true; tile.anisotropy = 8; tile.needsUpdate = true;
  return tile;
}

// The tide is written once for the vertex shaders and mirrored in fieldAt() below, so floating
// plates, attached ice and water always agree about where the ground is. — Claude Opus 5.6
const TIDE_GLSL = `
uniform float uTime;
uniform vec4 uTide;
uniform vec4 uWaves[4];
uniform vec3 uCam;
vec3 tmTide(vec2 p){
  vec2 q=p-uTide.xy; float w=uTide.w, g=uTide.z*exp(-dot(q,q)/(2.*w*w));
  vec3 f=vec3(g,-g*q/(w*w));
  for(int i=0;i<4;i++){
    vec4 s=uWaves[i]; float age=uTime-s.z;
    if(s.w>0.&&age>0.&&age<5.){
      vec2 d=p-s.xy; float r=length(d)+.001, x=(r-age*3.6)*1.7;
      float a=s.w*exp(-x*x)*exp(-age*.75);
      f.x+=a; f.yz+=d/r*(-2.*x*1.7*a);
    }
  }
  return f;
}`;

// Sky, planet and sun are evaluated from a direction. The visible sky, the ice glaze and the dark
// water all call this, so the planet is truly reflected in every open crack. — Claude Opus 5.6
const SKY_GLSL = `
uniform float uEcl,uSunVis;
uniform vec3 uSun,uPlanet,uPLight,uLight;
uniform sampler2D uTex;
const float TM_L=${PLANET_L.toFixed(5)};
vec3 tmWorld(vec3 v){return vec3(v.x,${CA.toFixed(6)}*v.y-${SA.toFixed(6)}*v.z,${SA.toFixed(6)}*v.y+${CA.toFixed(6)}*v.z);}
vec3 tmAir(vec3 d){
  float e=max(d.y-.012,0.), s=max(dot(d,uSun),0.);
  vec3 day=mix(vec3(.085,.205,.43),vec3(.52,.71,.87),exp(-e*8.));
  day=mix(day,vec3(.80,.885,.95),exp(-e*34.)*.85);
  day+=uSunVis*(vec3(1.,.96,.88)*(.6*pow(s,1500.)+.24*pow(s,170.))+vec3(.5,.6,.66)*.2*pow(s,14.));
  vec3 night=mix(vec3(.004,.011,.040),vec3(.020,.082,.20),exp(-e*8.));
  night+=vec3(.09,.19,.33)*.4*pow(s,9.);
  return mix(day,night,uEcl);
}
float tmImpact(vec3 d){float c=dot(d,uPlanet);return c>0.?TM_L*sqrt(max(1.-c*c,0.)):9.;}
vec3 tmGlobe(vec3 d){
  float b=dot(d,uPlanet)*TM_L, h=max(b*b-TM_L*TM_L+1.,0.);
  return normalize(d*(b-sqrt(h))-uPlanet*TM_L);
}
vec3 tmAxis(vec3 n){return vec3(.945*n.x+.327*n.y,.945*n.y-.327*n.x,n.z);}
vec3 tmBands(float b1,float b2){
  vec3 c=mix(vec3(.86,.77,.60),vec3(.63,.355,.150),smoothstep(.44,.64,b1));
  c=mix(c,vec3(.185,.245,.325),smoothstep(.52,.70,b2)*.82);
  return mix(c,vec3(.93,.90,.82),(1.-smoothstep(.24,.40,b1))*.8);
}
vec3 tmEnv(vec3 d){
  vec3 c=tmAir(d); float m=tmImpact(d);
  if(m<1.08){
    vec3 n=tmGlobe(d); float y=tmAxis(n).y;
    vec3 s=tmBands(texture2D(uTex,vec2(.13,y*.42)).b,texture2D(uTex,vec2(.71,y*1.1)).b);
    float lit=smoothstep(-.15,.8,dot(n,uPLight));
    vec3 g=mix(c*(.50-.33*lit),vec3(.004,.011,.028),uEcl)+s*lit*.8*(1.-uEcl*.97);
    c=mix(c,g,1.-smoothstep(.94,1.08,m));
  }
  c+=uEcl*vec3(.7,.75,.8)*exp(-abs(m-1.)*16.)*.5;
  return c;
}
vec3 tmRoll(vec3 c){return 1.-exp(-max(c,0.)*1.25);}
vec3 tmFog(vec3 c,vec3 viewLocal,float dist){
  float f=1.-exp(-pow(max(dist-7.,0.)*.030,1.5));
  return mix(c,tmAir(tmWorld(viewLocal)),f*.8);
}`;

// Everything alive below the ice. By day it is only a hint; the eclipse turns it up. — Claude Opus 5.6
const LIFE_GLSL = `
uniform vec4 uBeast[${BEAST}];
uniform float uBeastOn;
uniform vec4 uCall;
uniform vec2 uNest;
vec3 tmCall(vec3 col, vec2 p){
  if(uCall.w<=0.)return col;
  float age=uTime-uCall.z, fade=1.-smoothstep(5.,7.,age);
  vec2 d=(p-uCall.xy)*vec2(1.,.46);
  float r=length(d), beat=fract(age*.85);
  float lip=1.-smoothstep(.018,.072,abs(r-.33-.44*beat));
  float glow=(1.-beat)*lip+.7*exp(-r*r*12.);
  col=mix(col,vec3(.012,.27,.55),fade*glow*.8);
  col+=vec3(.12,1.05,1.2)*fade*glow*(.32+uEcl);
  if(uCall.w>=3.){
    vec2 q=(p-uNest.xy)*vec2(1.,.46);
    float home=length(q), crest=.62+.055*cos(6.*atan(q.y,q.x)+age*1.4);
    float rim=1.-smoothstep(.025,.09,abs(home-crest));
    float echo=exp(-home*home*2.)*(.34+.2*sin(age*5.));
    col=mix(col,vec3(1.9,.64,.08),fade*(rim*.88+echo*.5));
  }
  return col;
}
vec3 tmFish(vec2 p,float seed){
  vec2 g=p+vec2(uTime*.11,sin(uTime*.07+seed)*.6)+seed*7.3, id=floor(g), f=fract(g)-.5;
  vec3 h=fract(sin(vec3(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)),dot(id,vec2(419.2,371.9)))+seed)*43758.5453);
  if(h.x<.3) return vec3(0.);
  f-=(h.yz-.5)*.45;
  float a=(h.y-.5)*1.3+.25*sin(uTime*.6+h.z*6.28);
  f=mat2(cos(a),-sin(a),sin(a),cos(a))*f;
  f.y+=sin(f.x*16.+uTime*3.+h.x*6.)*.012;
  float taper=.045*(1.-smoothstep(-.16,.17,f.x)*.8);
  float body=(1.-smoothstep(taper*.5,taper,abs(f.y)))*(1.-smoothstep(.12,.17,abs(f.x)));
  vec3 tint=h.z<.45?vec3(.16,.82,.86):h.z<.8?vec3(.30,.55,1.):vec3(.78,.62,1.);
  return tint*(body+.32*exp(-dot(f,f)*42.));
}
vec3 tmBeast(vec2 p){
  float best=9., s=0., across=0.;
  for(int i=0;i<${BEAST - 1};i++){
    vec2 a=uBeast[i].xy, e=uBeast[i+1].xy-a, q=p-a;
    float h=clamp(dot(q,e)/(dot(e,e)+1e-4),0.,1.);
    float d=length(q-e*h)/mix(uBeast[i].z,uBeast[i+1].z,h);
    if(d<best){best=d;s=float(i)+h;across=d;}
  }
  float body=1.-smoothstep(.72,1.,best), rib=.5+.5*sin(s*11.-uTime*1.3);
  float line=1.-smoothstep(.0,.16,abs(across-.55)), spine=1.-smoothstep(.05,.2,across);
  return uBeastOn*(vec3(.05,.40,.52)*exp(-best*best*.42)*.75
    +body*(vec3(.10,.55,.60)*.5+vec3(.62,.97,.92)*(line*rib*1.1+spine*.6)));
}`;

const FRAG_HEAD = `uniform float uTime;\nuniform vec3 uCam;\n${SKY_GLSL}\n`;

// All plates, and the fixed ground around them, are one mesh. Attached ice bends continuously with
// the tide; a freed plate blends over to its own rigid pose, thickness and all. — Claude Opus 5.6
const iceVertex = (plates, edges) => `
attribute vec3 aCen; attribute float aId; attribute vec4 aEdge,aRim,aKind;
uniform vec4 uPl[${plates * 3}];
uniform vec4 uEd[${edges}];
varying vec3 vP,vR,vN; varying vec4 vS,vK; varying float vStain;
${TIDE_GLSL}
vec2 edgeOf(float i){int k=int(i+.5);vec4 v=uEd[k>>1];return (k&1)==0?v.xy:v.zw;}
vec3 turn(vec3 v,vec3 u,float a){float c=cos(a),s=sin(a);return v*c+cross(u,v)*s+u*dot(u,v)*(1.-c);}
vec3 lean(vec3 v,vec2 t){
  float c=cos(t.x),s=sin(t.x); v=vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c);
  c=cos(t.y);s=sin(t.y); return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z);
}
void main(){
  int id=int(aId+.5)*3; vec4 A=uPl[id],B=uPl[id+1],C=uPl[id+2];
  vec2 e1=edgeOf(aEdge.x),e2=edgeOf(aEdge.y),e=mix(e1,max(e1,e2),aEdge.z);
  vec3 p=position,n=normal;
  p.xz+=aRim.xy*e.y*.045*aKind.z;
  p.y+=e.x*aRim.z*${RIDGE};
  n.xz-=aRim.xy*e.x*aRim.w*${RIDGE};
  vec3 t=tmTide(p.xz), pf=p+vec3(0.,t.x,0.), nf=n; nf.xz-=t.yz*n.y;
  vec3 r=p-aCen; r.xz*=C.z; r.y+=${(THICK / 2).toFixed(3)};
  vec3 ax=vec3(cos(B.w),0.,sin(B.w));
  r=lean(turn(r,ax,B.z),B.xy); r.y-=${(THICK / 2).toFixed(3)};
  vec3 pr=aCen+A.xyz+r, nr=lean(turn(n,ax,B.z),B.xy);
  vP=mix(pf,pr,A.w); vN=normalize(mix(nf,nr,A.w)); vR=position;
  vS=vec4(C.x,C.y,A.w,C.w); vK=vec4(aKind.xy,aEdge.w,e.y); vStain=max(e.x,aKind.w);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;

// Rusty salts stain the trough and flanks of a ridge, never its wind-scoured crest.
// Snow, rusty salt, clear windows and fracture sheets are separate layers. The sheets are sampled
// along the refracted view, so they slide under the surface as the view shifts. The hand melts the
// snow's opacity rather than adding light, because added light is invisible on white. — Claude Opus 5.6
const ICE_FRAG = `${FRAG_HEAD}${LIFE_GLSL}
varying vec3 vP,vR,vN; varying vec4 vS,vK; varying float vStain;
uniform vec4 uHover,uSeed,uStars[${STARS}],uSlabs[6];
float starRay(vec2 p){
  float best=0.;
  for(int i=0;i<${STARS};i++){
    vec4 s=uStars[i]; vec2 q=p-s.xy; float r=length(q);
    if(s.w<=0.||r>1.25) continue;
    float grow=min((uTime-s.z)*8.,1.), k=(atan(q.y,q.x)+s.w*6.28)*1.4324+sin(r*8.+s.w*40.)*.10, j=floor(k+.5);
    float h=fract(sin(mod(j,9.)*12.99+s.w*78.2)*437.58), len=(.34+.82*h)*grow;
    float d=abs(k-j-(h-.5)*.55)/1.4324*r, w=.006+.022*max(1.-r/max(len,.01),0.);
    float ray=(1.-smoothstep(w*.35,w+.009,d))*(1.-smoothstep(len*.8,len+.001,r));
    float web=(1.-smoothstep(.006,.022,abs(r-(.17+.13*h)*grow)))*step(.35,h);
    float hub=1.-smoothstep(.02,.10*grow+.021,r);
    best=max(best,max(max(ray,web*.7),hub));
  }
  return best;
}
float slabShade(vec2 p){
  vec2 along=normalize(-uLight.xz); float shade=0.;
  for(int i=0;i<6;i++){
    vec4 s=uSlabs[i]; vec2 q=p-s.xy; float a=dot(q,along), c=abs(dot(q,vec2(-along.y,along.x))), len=s.w*1.9;
    float w=s.z*(1.-.45*clamp(a/len,0.,1.));
    shade=max(shade,(1.-smoothstep(w*.72,w*1.12+.05*max(a,0.),c))*smoothstep(-.22,.02,a)*(1.-smoothstep(len*.7,len,a)));
  }
  return shade;
}
vec3 seedIn(vec3 c,vec2 q){
  q=vec2(q.x*.94+q.y*.34,q.y*.94-q.x*.34)/.15;
  float x=clamp(q.x,-1.,1.), w=.50*sqrt(max(1.-x*x,0.))*(1.-.42*x)+.001;
  float m=(1.-smoothstep(w*.86,w+.06,abs(q.y)))*step(abs(q.x),1.);
  float pulse=.62+.38*sin(uTime*1.57), rib=abs(fract(asin(clamp(q.y/w,-1.,1.))*1.27+.5)-.5);
  vec3 seed=mix(vec3(.105,.042,.016),vec3(1.,.46,.063)*(.7+.6*pulse),smoothstep(.10,.24,rib));
  c+=vec3(1.,.42,.05)*exp(-dot(q,q)*.55)*.30*pulse;
  return mix(c,seed,m);
}
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist;
  vec2 p=vR.xz; vec3 N=normalize(vN);
  float day=1.-uEcl, shade=0.;
  vec3 sun=vec3(1.,.955,.88)*2.75*day, amb=mix(vec3(.34,.47,.64),vec3(.013,.045,.115),uEcl), col;
  float hd=distance(vP,uHover.xyz), hand=uHover.w*(exp(-hd*hd*1.5)+.22*exp(-hd*1.2));
  if(vK.x<.5){
    vec4 t1=texture2D(uTex,p*.17), t2=texture2D(uTex,p*.71+.37), t3=texture2D(uTex,p*.043+.2);
    float edge=1.-smoothstep(0.,.34,vK.z);
    float snow=smoothstep(.37,.57,t3.b*.55+t1.b*.45+vS.y*.35+vStain*edge*.12);
    snow*=(1.-min(hand,1.)*.94)*(1.-uEcl*.62);
    vec2 g=(t1.rg-.502)*.62+(t2.rg-.502)*.42; g*=mix(.55,1.,snow);
    N=normalize(N-vec3(g.x,0.,g.y));
    vec3 R=refract(-V,N,.763); vec2 o=R.xz/max(-R.y,.3);
    vec2 a=p+o*.07,b=p+o*.24,c=p+o*.55;
    float v1=texture2D(uTex,a*.33).a,v2=texture2D(uTex,b*.21+.5).a,v3=texture2D(uTex,c*.13+.13).a;
    float murk=texture2D(uTex,c*.09+.6).b;
    vec3 ice=mix(vec3(.115,.40,.60),vec3(.018,.125,.26),smoothstep(.25,.75,murk));
    ice+=v1*vec3(.46,.55,.60)+v2*vec3(.16,.33,.43)+v3*vec3(.05,.19,.30);
    float NL=max(dot(N,uLight),0.);
    shade=slabShade(p)*day;
    vec3 S=sun*(1.-shade*.92);
    vec3 H=normalize(uLight+V); float gl=pow(max(dot(N,H),0.),70.);
    ice=ice*(S*(.24+NL*.55)+amb*1.1);
    float F=.025+.975*pow(1.-max(dot(N,V),0.),5.);
    ice=mix(ice,tmEnv(tmWorld(reflect(-V,N))),min(F*1.15,.75))+S*gl*.35;
    vec3 white=vec3(.88,.93,.975)*(S*NL+amb*(.75+.35*t2.b));
    float spark=smoothstep(.83,.95,texture2D(uTex,p*2.7+V.xz*1.9).b);
    white+=S*spark*(.18+gl*1.4);
    col=mix(ice,white,snow);
    float stain=vStain*edge*(.45+.75*t1.b)*(1.-.55*smoothstep(.07,.12,vK.z)*(1.-smoothstep(.12,.18,vK.z)));
    col*=mix(vec3(1.),vec3(.60,.285,.135),clamp(stain,0.,1.));
    float frost=vK.w*(1.-smoothstep(.0,.10+.05*t2.b,vK.z));
    col=mix(col,vec3(.95,.98,1.)*(S*.42+amb*1.2),frost*.7);
    float star=max(starRay(p),starRay(p+o*.10)*.45);
    col=mix(col,vec3(.97,.99,1.)*(S*.46+amb*1.4)+hand*.3,star*.9);
    if(uSeed.w>.01) col=mix(col,seedIn(col,p+o*.10-uSeed.xy),uSeed.w*(1.-snow*.55));
    float see=(uEcl*.95+min(hand,1.)*.55+.05)*(1.-snow*.5);
    vec2 deep=vP.xz+o*.9;
    vec3 life=tmBeast(deep); if(see>.08) life+=tmFish(deep*.95,1.)*.95+tmFish(deep*.55+o*.4,4.)*.7;
    col+=life*see*(.55+v2*.5+uEcl*.35);
    col+=min(hand,1.3)*(1.-snow)*vec3(.16,.60,.78)*(.10+v1*1.1+v2*1.2+v3*.8);
    col+=uEcl*(vec3(.010,.060,.105)+v2*vec3(.02,.10,.15))*(1.-snow*.6);
  } else if(vK.x<1.5){
    float along=(vR.x-vR.z*.8), dep=vK.y*${THICK};
    vec4 s1=texture2D(uTex,vec2(along*.30,vR.y*.75)), s2=texture2D(uTex,vec2(along*.06,vR.y*2.1+.3));
    N=normalize(N+vec3(s1.r-.5,(s1.g-.5)*1.2,s1.r-.5)*.8);
    vec3 thru=exp(-vec3(3.6,1.10,.48)*(.16+dep*1.75+s2.b*.25));
    float back=pow(max(dot(-V,uLight),0.),2.);
    col=thru*(sun*(.26+.42*back+.35*max(dot(N,uLight),0.))+amb*1.05);
    float crust=1.-smoothstep(.04,.13+.10*s1.b,dep);
    col=mix(col,vec3(.90,.95,1.)*(sun*.27+amb),crust*.8);
    col+=thru*s1.a*(sun*.16+amb*.4);
    col*=mix(vec3(1.),vec3(.62,.32,.17),vStain*(1.-smoothstep(.0,.3,dep))*.7);
    col*=1.-.38*smoothstep(.16,.34,dep);
    float F=pow(1.-max(dot(N,V),0.),5.);
    col+=tmEnv(tmWorld(reflect(-V,N)))*(.02+F*.45);
    col+=(uEcl*vec3(.015,.10,.15)+hand*vec3(.10,.48,.62)*(.5+s1.a))*thru;
  } else {
    vec4 s1=texture2D(uTex,p*.55), s2=texture2D(uTex,p*1.6+.2);
    N=normalize(N+vec3(s1.r-.5,0.,s1.g-.5)*1.4);
    float lit=max(dot(N,uLight),0.);
    col=mix(vec3(.035,.20,.29),vec3(.12,.46,.56),s1.b)*(sun*(.16+lit*.6)+amb);
    col+=vec3(.30,.23,.09)*smoothstep(.58,.8,s2.b)*(sun*.12+amb*.5)+s1.a*vec3(.1,.2,.24);
    float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);
    col=mix(col,tmEnv(tmWorld(reflect(-V,N))),F*.8)+sun*pow(max(dot(N,normalize(uLight+V)),0.),60.)*.5;
    col+=uEcl*vec3(.02,.13,.17)*s2.b;
  }
  col=tmFog(tmRoll(tmCall(col,vP.xz)),-V,dist);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

const WATER_VERT = `varying vec3 vP; varying vec2 vG; ${TIDE_GLSL}
void main(){ vec3 t=tmTide(position.xz); vP=position+vec3(0.,t.x,0.); vG=t.yz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.); }`;

const WATER_FRAG = `${FRAG_HEAD}${LIFE_GLSL}
varying vec3 vP; varying vec2 vG; uniform vec4 uHover,uRips[${RIPS}];
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec2 p=vP.xz;
  vec2 g=(texture2D(uTex,p*.42+vec2(uTime*.021,uTime*.013)).rg-.502)*.34
    +(texture2D(uTex,p*1.15-vec2(uTime*.030,-uTime*.017)).rg-.502)*.24;
  float foam=0.;
  for(int i=0;i<${RIPS};i++){
    vec4 s=uRips[i]; float age=uTime-s.z; if(s.w<=0.||age<0.||age>3.5) continue;
    vec2 d=p-s.xy; float r=length(d)+.001, x=(r-age*.75)*9., a=s.w*exp(-x*x*.35)*exp(-age*1.1);
    g+=d/r*sin(x*1.6)*a*.8; foam+=a*.5+s.w*exp(-r*r*14.)*exp(-age*1.6);
  }
  vec3 N=normalize(vec3(-vG.x-g.x,1.,-vG.y-g.y));
  float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);
  vec3 col=mix(vec3(.004,.034,.060),vec3(.002,.010,.028),uEcl);
  vec2 deep=p-V.xz/max(V.y,.35)*.6+g*.25;
  float hand=uHover.w*exp(-dot(vP-uHover.xyz,vP-uHover.xyz)*.8);
  col+=(tmBeast(deep)+tmFish(deep*.95,1.)*.8)*(.42+uEcl*.75+hand*.4)+hand*vec3(.01,.12,.17);
  col=mix(col,tmEnv(tmWorld(reflect(-V,N))),F*.85);
  col+=(1.-uEcl)*vec3(1.,.95,.86)*pow(max(dot(N,normalize(uLight+V)),0.),180.)*1.6;
  col+=min(foam,1.)*mix(vec3(.55,.68,.76),vec3(.03,.16,.24),uEcl)*(.5+.8*texture2D(uTex,p*2.3).b);
  col=tmCall(col,p);
  gl_FragColor=vec4(tmFog(tmRoll(col),-V,dist),1.);
  #include <colorspace_fragment>
}`;

const SKY_VERT = `varying vec3 vDir;
void main(){ vec4 e=inverse(projectionMatrix)*vec4(position.xy,1.,1.);
  vDir=transpose(mat3(viewMatrix))*(e.xyz/e.w); gl_Position=vec4(position.xy,.99999,1.); }`;

// A storm raised by a touch winds the real cloud bands around itself and stays. — Claude Opus 5.6
const SKY_FRAG = `${FRAG_HEAD}
varying vec3 vDir; uniform vec4 uStorms[4];
void main(){
  vec3 d=normalize(vDir), air=tmAir(d), c=air;
  float m=tmImpact(d), aa=max(fwidth(m),.0005), ang=length(d-uSun), nearSun=.40+1.0*exp(-ang*6.);
  if(uEcl>.02&&m>1.){
    vec2 q=d.xy/max(-d.z,.15)*46., id=floor(q), f=fract(q)-.5;
    vec3 h=fract(sin(vec3(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)),dot(id,vec2(61.7,97.1))))*43758.5453);
    f-=(h.xy-.5)*.7;
    c+=uEcl*step(.62,h.z)*(1.-smoothstep(.0,.030+.05*fract(h.z*17.),length(f)))*mix(vec3(.7,.85,1.),vec3(1.,.92,.8),h.x)*(.35+h.y*.65)*smoothstep(.02,.12,d.y);
  }
  c=mix(c,vec3(1.),(1.-smoothstep(.0122,.0142,ang))*step(1.,m));
  if(m<1.+aa*2.){
    vec3 n=tmGlobe(d), q=tmAxis(n);
    vec2 k=vec2(atan(q.x,q.z)+uTime*.006,asin(clamp(q.y,-1.,1.))); float eye=0.;
    for(int i=0;i<4;i++){
      vec4 s=uStorms[i]; if(s.w<=0.) continue;
      float grow=smoothstep(0.,2.4,uTime-s.z)*s.w, size=.05+.12*grow;
      vec2 e=vec2((k.x-s.x)*.75,(k.y-s.y)*1.3)/size; float r2=dot(e,e); if(r2>10.) continue;
      float a=grow*3.4*exp(-r2*.8), co=cos(a), si=sin(a);
      k+=(vec2(co*e.x-si*e.y,si*e.x+co*e.y)-e)*size/vec2(.75,1.3); eye+=grow*exp(-r2*2.2);
    }
    float w=texture2D(uTex,vec2(k.x*.16,k.y*.5)).b-.5, w2=texture2D(uTex,vec2(k.x*.62+.3,k.y*2.1)).b-.5, w3=texture2D(uTex,vec2(k.x*1.9,k.y*6.+.6)).b-.5;
    float y=k.y+w*.15+w2*.05+w3*.014;
    float b1=texture2D(uTex,vec2(.13,y*.42)).b, b2=texture2D(uTex,vec2(.71,y*1.1)).b;
    float b3=texture2D(uTex,vec2(k.x*.42+b1*.5,y*3.4)).b, b4=texture2D(uTex,vec2(k.x*1.25+b2,y*8.5)).b;
    vec3 s=tmBands(b1,b2)*(.74+.38*b3+.16*b4);
    s=mix(s,vec3(.27,.105,.045),smoothstep(.62,.82,b3)*.42);
    s=mix(s,vec3(.92,.86,.75),min(eye,1.)*.5);
    float NL=dot(n,uPLight), lit=smoothstep(-.10,.85,NL+(w2*.05)), face=max(dot(n,-d),0.);
    vec3 dark=mix(air*(.50-.33*lit),vec3(.0025,.007,.020)+s*.008,uEcl);
    vec3 g=dark+s*lit*(.42+.58*pow(face,.35))*.84*(1.-uEcl*.96);
    g+=vec3(.42,.62,.86)*pow(1.-face,3.5)*(lit*.45+.06)*(1.-uEcl);
    g+=uEcl*nearSun*(exp(-(1.-m)*85.)*vec3(1.25,.70,.44)+exp(-(1.-m)*16.)*vec3(.06,.12,.21));
    g+=uEcl*vec3(.10,.14,.24)*pow(max(sin(uTime*.55+b3*37.),0.),10.)*smoothstep(.60,.82,b3)*.6;
    g=mix(g,air,exp(-max(d.y-.012,0.)*26.)*.62*(1.-uEcl));
    c=mix(c,g,1.-smoothstep(1.-aa,1.+aa,m));
  }
  float out1=max(m-1.,0.), rim=step(1.-aa,m);
  c+=rim*uEcl*nearSun*(exp(-out1*140.)*vec3(1.5,1.18,.92)+exp(-out1*17.)*vec3(.24,.44,.72));
  c+=rim*(1.-uEcl)*exp(-out1*36.)*vec3(.10,.13,.16)*step(m,2.);
  float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  gl_FragColor=vec4(min(c,1.),1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(grain-.5)/255.;
}`;

// Spray is a set of feathered sheets lying along true ballistic arcs. The planet's pull bends the
// arcs sideways, so the plumes point out the cause of the crack that made them. — Claude Opus 5.6
const PLUME_VERT = `attribute vec4 aJet; uniform vec4 uVents[${VENTS}]; uniform vec3 uLean,uCam; uniform float uTime;
varying vec4 vJ; varying vec3 vP;
void main(){
  vec4 s=uVents[int(aJet.x+.5)]; float u=position.y, f=clamp(s.w,0.,1.4);
  float up=(1.15+1.35*aJet.w)*sqrt(f+.0001), air=2.*up/${GRAV}*.97, t=u*air;
  vec3 v=vec3(cos(aJet.y)*aJet.z,up,sin(aJet.y)*aJet.z*.7), a=vec3(uLean.x,-${GRAV},uLean.z);
  vec3 c=s.xyz+v*t+.5*a*t*t, tn=normalize(v+a*t);
  vec3 side=normalize(cross(tn,uCam-c)+vec3(.0001,0.,0.));
  float w=(.022+.27*pow(u,.75))*min(f*2.5,1.)*(.65+.7*aJet.w);
  vP=c+side*position.x*w; vJ=vec4(position.x,u,t,aJet.w*7.+aJet.x);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const PLUME_FRAG = `${FRAG_HEAD}
varying vec4 vJ; varying vec3 vP;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; float run=vJ.z-uTime;
  float n1=texture2D(uTex,vec2(vJ.x*.10+vJ.w*.37,run*.11)).b, n2=texture2D(uTex,vec2(vJ.x*.36+vJ.w*.21,run*.29+.4)).b;
  float a=smoothstep(.30+.26*vJ.y,.86,n1*.58+n2*.58)*pow(max(1.-vJ.x*vJ.x,0.),1.3);
  a*=smoothstep(0.,.02,vJ.y)*(1.-smoothstep(.52,1.,vJ.y))*.78;
  float back=pow(max(dot(-V,uLight),0.),3.);
  vec3 col=vec3(.93,.965,1.)*(vec3(1.,.96,.89)*(.52+1.5*back+.5*n2)*(1.-uEcl)+mix(vec3(.36,.47,.62),vec3(.05,.16,.27),uEcl));
  gl_FragColor=vec4(tmFog(tmRoll(col),-V,dist),a);
  #include <colorspace_fragment>
}`;

const FLAKE_VERT = `attribute vec4 iA,iB,iC; uniform float uTime; uniform vec3 uLean; varying vec3 vP,vN;
void main(){
  float t=uTime-iA.w, h=clamp(t,0.,iB.w);
  vec3 c=iA.xyz+iB.xyz*h+.5*vec3(uLean.x,-${GRAV},uLean.z)*iC.z*h*h;
  float k=t<0.?0.:min(t*9.,1.)*(1.-smoothstep(iB.w,iB.w+iC.w,t));
  float a=iC.y*6.28+h*(1.+iC.y*3.), b=iC.y*21.+h*1.7;
  mat3 r=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a))*mat3(1.,0.,0.,0.,cos(b),sin(b),0.,-sin(b),cos(b));
  vP=c+r*position*iC.x*k; vN=r*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const FLAKE_FRAG = `${FRAG_HEAD} varying vec3 vP,vN;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN);
  float l=abs(dot(N,uLight)), g=pow(abs(dot(N,normalize(uLight+V))),24.);
  vec3 col=vec3(.90,.95,1.)*(vec3(2.5,2.4,2.2)*(1.-uEcl)*(.22+.5*l+g)+mix(vec3(.34,.46,.62),vec3(.05,.17,.27),uEcl));
  gl_FragColor=vec4(tmFog(tmRoll(col),-V,dist),1.);
  #include <colorspace_fragment>
}`;

// Leaning slabs and loose chips: solid clear ice. The sky is looked up along the refracted ray and
// tinted by depth, so they read as heavy blue glass without any stacked transparency. — Claude Opus 5.6
const GLASS_VERT = `attribute vec3 aBody; attribute vec3 aFoot; varying vec3 vP,vN,vB; varying float vThick;
${TIDE_GLSL}
void main(){
  vec4 p=vec4(position,1.); vec3 n=normal; vThick=aFoot.z;
  #ifdef USE_INSTANCING
    p=instanceMatrix*p; n=mat3(instanceMatrix)*n; vThick*=length(instanceMatrix[1].xyz);
  #else
    p.y+=tmTide(aFoot.xy).x;
  #endif
  vP=p.xyz; vN=normalize(n); vB=aBody; gl_Position=projectionMatrix*modelViewMatrix*p;
}`;
const GLASS_FRAG = `${FRAG_HEAD} varying vec3 vP,vN,vB; varying float vThick; uniform vec3 uRay; uniform vec4 uHover; uniform float uRayOn;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN);
  vec4 t1=texture2D(uTex,vB.xy*.42+vB.z*.3), t2=texture2D(uTex,vB.yx*1.3+vB.zz*.7);
  N=normalize(N+vec3(t1.r-.5,t2.g-.5,t1.g-.5)*.55+vec3(t2.r-.5,0.,0.)*.18);
  float nv=max(dot(N,V),0.), day=1.-uEcl; vec3 R=refract(-V,N,.79);
  vec3 sky=tmEnv(tmWorld(R)), floorC=mix(vec3(.50,.66,.79),vec3(.012,.055,.12),uEcl);
  sky=mix(sky,floorC,1.-smoothstep(-.20,.06,R.y));
  vec3 soak=exp(-vec3(3.1,.80,.27)*vThick*(.75+.5*t1.b)/max(nv,.38));
  vec2 inside=vB.xy+R.xy*.22;
  float v1=texture2D(uTex,vB.xy*.47+.1).a, v2=texture2D(uTex,inside*.31+.6).a, bub=smoothstep(.70,.86,texture2D(uTex,inside*vec2(2.2,.7)).b);
  float back=pow(max(dot(-V,uLight),0.),2.);
  vec3 sun=vec3(1.,.955,.88)*2.7*day, amb=mix(vec3(.34,.47,.64),vec3(.013,.045,.115),uEcl);
  vec3 col=sky*soak*1.05+vec3(.035,.22,.36)*(sun*(.16+.55*back)+amb*.55);
  col+=(v1*.30+v2*.22+bub*.20)*vec3(.72,.90,1.)*(sun*.30+amb*.55);
  float snow=smoothstep(.38,.72,N.y+(t1.b-.5)*.9);
  float low=1.-smoothstep(.0,.34,vB.y+(t2.b-.5)*.22);
  col=mix(col,vec3(.88,.93,.975)*(sun*(.10+max(dot(N,uLight),0.)*.8)+amb),max(snow*.88,low*.85));
  float F=.03+.97*pow(1.-nv,5.);
  col=mix(col,tmEnv(tmWorld(reflect(-V,N))),F*.75);
  col+=sun*pow(max(dot(N,normalize(uLight+V)),0.),90.)*.8;
  float d1=length(cross(vP-uCam,uRay)), d2=distance(vP,uHover.xyz);
  float hand=max(uRayOn*exp(-d1*d1*5.),uHover.w*exp(-d2*d2*1.6)*.6);
  col+=hand*vec3(.12,.52,.68)*(.22+v1*1.2+v2*1.1+bub);
  col+=uEcl*(vec3(.008,.055,.09)+v2*vec3(.02,.10,.14));
  gl_FragColor=vec4(tmFog(tmRoll(col),-V,dist),1.);
  #include <colorspace_fragment>
}`;

// A leaping body is laid along its own flight path: each slice of the animal sits where the path
// was a moment earlier, so it bends out of one lead and into the next. — Claude Opus 5.6
const BEAST_VERT = `attribute vec4 iA,iB,iC; uniform float uTime; varying vec3 vP,vN,vB; varying float vBig;
void main(){
  float t=uTime-iA.w, reach=.5*iC.x/iC.y, tau=t+position.x*iC.x/iC.y;
  vec3 a=vec3(0.,-iC.w,0.), c=iA.xyz+iB.xyz*tau+.5*a*tau*tau;
  vec3 tn=normalize(iB.xyz+a*tau), side=normalize(cross(tn,vec3(0.,1.,0.))), up=cross(side,tn);
  float wag=sin(uTime*4.2/(1.+iC.x*.35)-position.x*6.5+iC.z)*.045*clamp(.25-position.x,0.,1.);
  float fin=max(abs(position.z)-.085,0.); wag+=sin(uTime*3.6/(1.+iC.x*.35)+iC.z)*fin*.55;
  float on=step(-reach-.1,t)*step(t,iB.w+reach+.1);
  vP=mix(vec3(0.,-9.,0.),c+(up*(position.y+wag)+side*position.z)*iC.x,on);
  vN=tn*normal.x+up*normal.y+side*normal.z; vB=position; vBig=step(3.,iC.x);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`;
const BEAST_FRAG = `${FRAG_HEAD} varying vec3 vP,vN,vB; varying float vBig;
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(dot(N,V)<0.) N=-N;
  float m1=texture2D(uTex,vB.xy*vec2(1.6,2.6)+vB.z).b, m2=texture2D(uTex,vB.xz*5.+vB.y*2.).b;
  N=normalize(N+(texture2D(uTex,vB.xy*3.+vB.z).rgb-.5)*.22);
  float day=1.-uEcl, back=smoothstep(-.035,.055,vB.y+(m1-.5)*.05);
  vec3 skin=mix(vec3(.90,.89,.85),mix(vec3(.40,.55,.65),vec3(.16,.27,.38),vBig),back);
  skin*=.80+.36*m2; skin=mix(skin,vec3(.93,.95,.96),smoothstep(.60,.72,m1)*back*.6);
  float eye=length(vec2(vB.x-.392,vB.y-.010)); skin*=mix(.05,1.,smoothstep(.0085,.0125,eye));
  vec3 sun=vec3(1.,.955,.88)*2.5*day, amb=mix(vec3(.40,.52,.68),vec3(.02,.06,.13),uEcl);
  float nl=dot(N,uLight), nv=max(dot(N,V),0.);
  vec3 col=skin*(sun*(max(nl,0.)*.8+.10)+amb*(.75+.25*N.y));
  col+=sun*(pow(max(dot(N,normalize(uLight+V)),0.),55.)*.5+pow(1.-nv,3.)*.22*max(dot(-V,uLight),0.));
  col=mix(col,tmEnv(tmWorld(reflect(-V,N))),(.02+.5*pow(1.-nv,5.))*.8);
  float girth=max(abs(vB.z)-.10,0.);
  float row=1.-smoothstep(.004,.013,abs(vB.y-.022*sin(vB.x*9.)-.004)), beads=smoothstep(.15,.75,sin(vB.x*mix(95.,150.,vBig)));
  float veil=smoothstep(.45,.95,sin(length(vec2(vB.x-.16,vB.z*1.4))*mix(70.,120.,vBig)))*smoothstep(.02,.10,girth);
  float wave=.55+.45*sin(vB.x*8.+uTime*1.5);
  vec3 lights=mix(vec3(.25,.95,.95),vec3(.55,.70,1.),smoothstep(.0,.35,-vB.x));
  col+=lights*(row*beads*1.5+veil*.75+pow(1.-nv,2.)*.16+.035)*wave*(uEcl*1.25+.05);
  gl_FragColor=vec4(tmFog(tmRoll(col),-V,dist),1.);
  #include <colorspace_fragment>
}`;

const SHADOW_VERT = `attribute vec4 iA; attribute vec2 iB; varying vec2 vU; varying float vK;
void main(){ vU=position.xy; vK=iB.x; vec3 p=iA.xyz+vec3(position.x*iA.w,0.,position.y*iA.w*iB.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const SHADOW_FRAG = `uniform float uEcl; varying vec2 vU; varying float vK;
void main(){ float r=dot(vU,vU); gl_FragColor=vec4(.035,.13,.25,(1.-smoothstep(.05,1.,r))*vK*(1.-uEcl*.9));
  #include <colorspace_fragment>
}`;

// x, z, half width, height, sideways lean, turn, thickness. The tall pair frames the left edge;
// the right one stays low because the Wand comes in there. — Claude Opus 5.6
const SLABS = [
  [-2.55, -5.75, 0.60, 2.20, -0.24, 0.35, 0.34], [-1.78, -5.0, 0.36, 0.98, 0.30, -0.45, 0.26],
  [-4.15, -8.0, 0.70, 1.75, 0.20, -0.30, 0.36], [2.72, -5.7, 0.42, 0.92, 0.32, 0.4, 0.28],
  [5.35, -10.6, 0.66, 1.75, 0.26, 0.5, 0.34], [-7.1, -14.2, 0.80, 1.90, -0.22, 0.3, 0.40],
];

function undulate(x, z) {
  let h = 0.05 * Math.sin(x * 0.9 + 1.3 * Math.sin(z * 0.5)) * Math.sin(z * 0.7 + 0.8) + 0.018 * Math.sin(x * 2.3 + z * 1.7);
  for (const s of SLABS) {
    const dx = x - s[0], dz = z - s[1] - 0.12, w = s[2] * 1.15;
    h += 0.17 * Math.exp(-(dx * dx) / (w * w) - (dz * dz) / 0.22);
  }
  return h;
}

// The strip shows this quiet pressure ridge on the horizon before the planet is revealed. — Claude Opus 5.6
function pressureRidge(x, z) {
  const D = -z, mid = 22.4 + 1.1 * Math.sin(x * 0.21 + 1) + 0.45 * Math.sin(x * 0.53), t = (D - mid) / 1.05;
  const crest = 0.26 + 0.44 * Math.abs(Math.sin(x * 0.83 + Math.sin(x * 0.31) * 2)) * (0.6 + 0.4 * Math.sin(x * 1.9 + 2))
    + 0.17 * Math.abs(Math.sin(x * 2.7 + D * 1.1)) + 0.05 * Math.sin(x * 6.1 + D * 2);
  return Math.exp(-t * t) * crest;
}
const groundY = (x, z) => curveY(x, z) + undulate(x, z);

// Voronoi cells clipped from one seed set. Each boundary is roughened once and then shared by both
// neighbours, so intact ice closes exactly and broken ice matches like torn pieces. — Claude Opus 5.6
function buildPlates(random) {
  const seeds = [];
  let row = 0;
  for (let D = 3.3; D < 23.4; D += 0.71 + 0.046 * D) {
    const s = 0.71 + 0.046 * D, half = 0.5 * D + 0.9 + 2.2 * s;
    for (let x = -half + (row & 1) * s * 0.5; x < half; x += s * 1.06) {
      const px = x + (random() - 0.5) * s * 0.62, pd = D + (random() - 0.5) * s * 0.62;
      let real = Math.abs(px) < 0.5 * pd + 0.9 && pd > 4.9 && pd < 19.9;
      for (const b of SLABS) if (Math.hypot(px - b[0], -pd - b[1]) < b[2] + 0.52) real = false;
      seeds.push({ x: px, z: -pd, real, id: -1 });
    }
    row++;
  }
  const cells = [], edges = [], edgeMap = new Map(), verts = [], vertMap = new Map();
  seeds.forEach((s, i) => { if (s.real) { s.id = cells.length; cells.push({ seed: i, id: s.id, loop: [], edges: [], border: false }); } });
  const vertexId = (i, a, b, x, z) => {
    const key = [i, a, b].sort((p, q) => p - q).join();
    if (!vertMap.has(key)) { vertMap.set(key, verts.length); verts.push({ x, z, edges: [], border: false }); }
    return vertMap.get(key);
  };
  for (const cell of cells) {
    const me = seeds[cell.seed];
    let poly = [[-60, -60, -1], [-60, 60, -2], [60, 60, -3], [60, -60, -4]];
    seeds.forEach((o, j) => {
      if (j === cell.seed || Math.hypot(o.x - me.x, o.z - me.z) > 7) return;
      const nx = o.x - me.x, nz = o.z - me.z, c = (nx * (o.x + me.x) + nz * (o.z + me.z)) / 2, next = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length];
        const da = nx * a[0] + nz * a[1] - c, db = nx * b[0] + nz * b[1] - c;
        if (da <= 0) next.push(a);
        if ((da <= 0) !== (db <= 0)) {
          const t = da / (da - db);
          next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, da <= 0 ? j : a[2]]);
        }
      }
      poly = next;
    });
    const n = poly.length;
    let cx = 0, cz = 0, area = 0;
    const ids = poly.map((p, k) => vertexId(cell.seed, poly[(k + n - 1) % n][2], p[2], p[0], p[1]));
    for (let k = 0; k < n; k++) {
      const a = verts[ids[k]], b = verts[ids[(k + 1) % n]], w = a.x * b.z - b.x * a.z;
      area += w; cx += (a.x + b.x) * w; cz += (a.z + b.z) * w;
    }
    cell.x = cx / (3 * area); cell.z = cz / (3 * area); cell.y = groundY(cell.x, cell.z);
    cell.rad = Math.sqrt(Math.abs(area) / 2 / Math.PI);
    for (let k = 0; k < n; k++) {
      const j = poly[k][2], other = seeds[j], key = cell.seed < j ? cell.seed + ',' + j : j + ',' + cell.seed;
      let e = edgeMap.get(key);
      if (!e) {
        const va = ids[k], vb = ids[(k + 1) % n], A = verts[va], B = verts[vb], len = Math.hypot(B.x - A.x, B.z - A.z);
        const m = Math.max(1, Math.round(len / 0.21)), pts = [];
        for (let i = 0; i <= m; i++) {
          const t = i / m, off = (random() - 0.5) * 0.13 * Math.min(1, len) * Math.sin(Math.PI * t);
          pts.push([A.x + (B.x - A.x) * t - (B.z - A.z) / (len + 1e-6) * off, A.z + (B.z - A.z) * t + (B.x - A.x) / (len + 1e-6) * off]);
        }
        e = { id: edges.length, a: cell.id, b: other.id, va, vb, pts, len, x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, border: !other.real,
          crack: 0, at: Infinity, path: false, open: false, heal: 0, ridge: 0, ridgeTo: 0 };
        edges.push(e); edgeMap.set(key, e); A.edges.push(e); B.edges.push(e);
        if (e.border) A.border = B.border = true;
      }
      if (e.border) cell.border = true;
      cell.edges.push(e); cell.loop.push({ e, forward: e.va === ids[k] });
    }
  }
  return { seeds, cells, edges, verts };
}

const profile = d => d < 0.12 ? 0.15 + 0.85 * ease(0, 0.12, d) : 1 - ease(0.12, 0.40, d);

function buildIceGeometry(net, random) {
  const { seeds, cells, edges } = net, P = [], N = [], C = [], I = [], E = [], R = [], K = [], index = [];
  const none = edges.length, fixed = cells.length;
  const put = (x, y, z, nx, ny, nz, cell, e1, e2, w, dist, ix, iz, f, fp, kind, depth, infl, rust) => {
    P.push(x, y, z); N.push(nx, ny, nz); I.push(cell ? cell.id : fixed);
    if (cell) C.push(cell.x, cell.y, cell.z); else C.push(0, 0, 0);
    E.push(e1, e2, w, dist); R.push(ix, iz, f, fp); K.push(kind, depth, infl, rust);
    return P.length / 3 - 1;
  };
  const slope = (fn, x, z) => { const s = 0.06; return [(fn(x + s, z) - fn(x - s, z)) / (2 * s), (fn(x, z + s) - fn(x, z - s)) / (2 * s)]; };
  const rims = [0, 0.05, 0.12, 0.20, 0.30, 0.40], depths = [0, 0.10, 0.32, 0.66, 1];
  for (const cell of cells) {
    const ring = [], loops = cell.loop, n = loops.length;
    loops.forEach(({ e, forward }, k) => {
      const m = e.pts.length - 1;
      for (let i = 0; i < m; i++) {
        const p = e.pts[forward ? i : m - i], t = i / m, near = Math.min(t, 1 - t) * e.len;
        ring.push({ x: p[0], z: p[1], e: e.id, e2: loops[t < 0.5 ? (k + n - 1) % n : (k + 1) % n].e.id, w: 1 - ease(0, 0.26, near), amp: 0.72 + random() * 0.5 });
      }
    });
    const S = ring.length;
    ring.forEach((p, k) => {
      const a = ring[(k + S - 1) % S], b = ring[(k + 1) % S], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) + 1e-6;
      // Tangent crossed with up points outwards for this winding, so inwards is its negative. — Claude Opus 5.6
      p.ix = tz / l; p.iz = -tx / l;
      p.r = Math.hypot(cell.x - p.x, cell.z - p.z);
    });
    const rows = [];
    const topRow = (fracOf, distOf) => rows.push(ring.map(p => {
      const t = fracOf(p), d = distOf(p), x = p.x + (cell.x - p.x) * t, z = p.z + (cell.z - p.z) * t, g = slope(groundY, x, z);
      const fp = (profile(d + 0.01) - profile(Math.max(d - 0.01, 0))) / (d < 0.01 ? 0.01 + d : 0.02);
      return put(x, groundY(x, z) - (d < 0.01 ? 0.02 : 0), z, -g[0], 1, -g[1], cell, p.e, p.e2, p.w, d, p.ix, p.iz,
        d >= 0.4 ? 0 : profile(d) * p.amp, d >= 0.4 ? 0 : clamp(fp, -7, 7) * p.amp, 0, 0, 1 - ease(0, 0.3, d), 0);
    }));
    for (const d of rims) topRow(p => d * Math.min(1, p.r / 0.75) / p.r, () => d);
    topRow(() => 0.64, () => 0.5); topRow(() => 0.82, () => 0.6);
    const g = slope(groundY, cell.x, cell.z), mid = put(cell.x, cell.y, cell.z, -g[0], 1, -g[1], cell, none, none, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < S; k++) {
      const q = (k + 1) % S;
      for (let r = 0; r + 1 < rows.length; r++) {
        const o = rows[r], i = rows[r + 1];
        index.push(i[k], o[k], o[q], i[k], o[q], i[q]);
      }
      const l = rows[rows.length - 1]; index.push(mid, l[k], l[q]);
    }
    const walls = depths.map((v, r) => ring.map(p => {
      const cut = r ? 0.008 + (0.02 + 0.06 * random()) * v : 0, y = groundY(p.x, p.z) - 0.02 - v * THICK;
      return put(p.x + p.ix * cut, y, p.z + p.iz * cut, -p.ix, (random() - 0.35) * 0.35, -p.iz, cell, p.e, p.e2, p.w, 0, p.ix, p.iz,
        0.15 * p.amp * (1 - v), 0, 1, v, 1, 0);
    }));
    const under = [0.02, 0.5].map(t => ring.map(p => {
      const x = p.x + (cell.x - p.x) * t + p.ix * 0.05, z = p.z + (cell.z - p.z) * t + p.iz * 0.05;
      return put(x, groundY(x, z) - 0.02 - THICK - (t > 0.1 ? 0.06 + random() * 0.05 : 0), z, (random() - 0.5) * 0.3, -1, (random() - 0.5) * 0.3,
        cell, p.e, p.e2, p.w, 0.6, p.ix, p.iz, 0, 0, 2, 1, t > 0.1 ? 0 : 1, 0);
    }));
    const base = put(cell.x, cell.y - THICK - 0.1, cell.z, 0, -1, 0, cell, none, none, 0, 0.7, 0, 0, 0, 0, 2, 1, 0, 0);
    for (let k = 0; k < S; k++) {
      const q = (k + 1) % S;
      for (let r = 0; r + 1 < walls.length; r++) {
        const t = walls[r], b = walls[r + 1];
        index.push(b[k], b[q], t[k], b[q], t[q], t[k]);
      }
      index.push(under[1][k], under[0][q], under[0][k], under[1][k], under[1][q], under[0][q], base, under[1][q], under[1][k]);
    }
  }
  // Fixed ground outside the breakable field, in the same mesh and material so no seam shows. — Claude Opus 5.6
  const depthsOut = [];
  for (let D = 0.4; D < 28; D += D < 5 ? 0.5 : D < 19.8 ? 0.7 : 0.29) depthsOut.push(D);
  const cols = 150, inside = [], grid = [], far = (x, z) => groundY(x, z) + (z < -19.6 ? pressureRidge(x, z) : 0);
  for (const D of depthsOut) for (let i = 0; i <= cols; i++) {
    const x = (i / cols * 2 - 1) * (0.62 * D + 2.6), z = -D;
    let best = 1e9, real = false;
    for (const s of seeds) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < best) { best = d; real = s.real; } }
    if (D < 3.2 || D > 23) real = false;
    const g = slope(far, x, z), rust = z < -19.6 ? 0.8 * Math.exp(-(((D - 20.9 - Math.sin(x * 0.21 + 1)) / 0.55) ** 2)) * (0.6 + 0.4 * Math.sin(x * 1.1)) : 0;
    inside.push(real);
    grid.push(put(x, far(x, z) - (real ? 0.035 : 0), z, -g[0], 1, -g[1], null, none, none, 0, 0.2 + (rust > 0.02 ? 0 : 0.3), 0, 0, 0, 0, 0, 0, 0, Math.max(0, rust)));
  }
  for (let j = 0; j + 1 < depthsOut.length; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    if (inside[a] && inside[a + 1] && inside[b] && inside[b + 1]) continue;
    index.push(grid[a], grid[a + 1], grid[b], grid[a + 1], grid[b + 1], grid[b]);
  }
  const geo = new T.BufferGeometry(), set = (name, data, size) => geo.setAttribute(name, new T.BufferAttribute(new Float32Array(data), size));
  set('position', P, 3); set('normal', N, 3); set('aCen', C, 3); set('aId', I, 1); set('aEdge', E, 4); set('aRim', R, 4); set('aKind', K, 4);
  geo.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
  return geo;
}

function buildSlabs(random) {
  const P = [], N = [], B = [], F = [], index = [], v = new T.Vector3(), n = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler();
  for (const [x, z, hw, H, lean, turn, thick] of SLABS) {
    const box = new T.BoxGeometry(2, 2, 2, 12, 16, 5), src = box.attributes.position, start = P.length / 3;
    const half = [hw, H / 2 + 0.12, thick / 2], round = thick * 0.30, phase = random() * 9, cut = (random() - 0.5) * 0.5, taper = 0.18 + random() * 0.22;
    q.setFromEuler(e.set(-0.10, turn, lean, 'YXZ'));
    for (let i = 0; i < src.count; i++) {
      const c = [src.getX(i), src.getY(i), src.getZ(i)].map((u, k) => Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.7) * half[k]);
      const inner = c.map((u, k) => clamp(u, round - half[k], half[k] - round));
      n.set(c[0] - inner[0], c[1] - inner[1], c[2] - inner[2]);
      if (n.lengthSq() < 1e-10) n.set(src.getX(i) > 0.99 ? 1 : src.getX(i) < -0.99 ? -1 : 0, src.getY(i) > 0.99 ? 1 : src.getY(i) < -0.99 ? -1 : 0, src.getZ(i) > 0.99 ? 1 : src.getZ(i) < -0.99 ? -1 : 0);
      n.normalize();
      v.set(inner[0], inner[1], inner[2]).addScaledVector(n, round);
      const up = v.y / half[1] * 0.5 + 0.5, a = v.x * 3.1 + phase, b = v.y * 2.7 + phase * 1.7;
      const bump = 0.05 * Math.sin(a + 1.4 * Math.sin(b)) + 0.03 * Math.sin(b * 2.1 + a) + 0.015 * Math.sin(a * 3.7 - b * 2.9);
      v.addScaledVector(n, bump * Math.min(1, hw * 1.6));
      v.x = v.x * (1 - taper * up) + 0.10 * Math.sin(up * 5 + phase) * hw; v.y += v.x * cut * up; v.z *= 1 - 0.35 * up;
      v.y += half[1] - 0.24;
      B.push(v.x + phase, v.y, v.z);
      v.applyQuaternion(q); n.applyQuaternion(q);
      P.push(v.x + x, v.y + groundY(x, z), v.z + z); N.push(n.x, n.y, n.z); F.push(x, z, thick * 1.25);
    }
    for (let i = 0; i < box.index.count; i++) index.push(box.index.getX(i) + start);
    box.dispose();
  }
  const geo = new T.BufferGeometry(), set = (name, data) => geo.setAttribute(name, new T.BufferAttribute(new Float32Array(data), 3));
  set('position', P); set('normal', N); set('aBody', B); set('aFoot', F); geo.setIndex(index);
  return geo;
}

function buildChip(random) {
  const geo = new T.IcosahedronGeometry(1, 2), p = geo.attributes.position, v = new T.Vector3(), cuts = [];
  for (let i = 0; i < 11; i++) cuts.push([new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), 0.52 + random() * 0.26]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [axis, limit] of cuts) { const d = v.dot(axis); if (d > limit) v.addScaledVector(axis, limit - d); }
    p.setXYZ(i, v.x, v.y * 0.62, v.z * 0.8);
  }
  geo.computeVertexNormals();
  const foot = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) foot[i * 3 + 2] = 1.1;
  geo.setAttribute('aBody', p.clone()); geo.setAttribute('aFoot', new T.BufferAttribute(foot, 3));
  return geo;
}

// One pale animal, nose at +x: spindle body, wide pectoral wings, forked tail, low crest and two
// trailing feelers. The breaching giant is the same species, seen fully grown. — Claude Opus 5.6
function buildAnimal() {
  const P = [], N = [], index = [], v = new T.Vector3();
  const loft = (count, around, at) => {
    const start = P.length / 3;
    for (let i = 0; i <= count; i++) for (let j = 0; j < around; j++) at(i / count, j / around * Math.PI * 2);
    for (let i = 0; i < count; i++) for (let j = 0; j < around; j++) {
      const a = start + i * around + j, b = start + i * around + (j + 1) % around;
      index.push(a, b, a + around, b, b + around, a + around);
    }
  };
  const girth = u => 0.004 + 0.088 * Math.sin(Math.PI * Math.min(1, u * 0.98 + 0.015) ** 0.56) ** 0.8 * (1 - 0.30 * u);
  loft(46, 18, (u, a) => {
    const r = girth(u), dr = (girth(Math.min(1, u + 0.01)) - girth(Math.max(0, u - 0.01))) / (Math.min(1, u + 0.01) - Math.max(0, u - 0.01));
    const y = Math.sin(a), z = Math.cos(a), belly = -0.018 * Math.sin(Math.PI * u) + 0.012 * u;
    P.push(0.5 - u, y * r * (y < 0 ? 0.92 : 1.04) + belly, z * r * 0.94);
    v.set(clamp(dr, -4, 4), y, z).normalize(); N.push(v.x, v.y, v.z);
  });
  const fin = (x, y, z, dir, len, chord, thick, flat, curl) => {
    const d = new T.Vector3(...dir).normalize(), out = new T.Vector3(...flat), fore = new T.Vector3(1, 0, 0);
    loft(12, 8, (s, a) => {
      const c = chord * ((1 - s) ** 0.55 * (0.72 + 0.65 * Math.sin(Math.PI * Math.min(1, s * 1.15))) + 0.02), t = thick * (1 - s * 0.9);
      const bend = curl * s * s, ca = Math.cos(a), sa = Math.sin(a);
      P.push(x + d.x * len * s + ca * c * 0.5 + out.x * (sa * t + bend), y + d.y * len * s + out.y * (sa * t + bend), z + d.z * len * s + out.z * (sa * t + bend));
      v.copy(fore).multiplyScalar(ca * t / c * 2).addScaledVector(out, sa).normalize(); N.push(v.x, v.y, v.z);
    });
  };
  for (const side of [1, -1]) {
    fin(0.17, -0.035, side * 0.055, [-0.62, -0.10, side], 0.36, 0.13, 0.012, [0, 1, 0], -0.05);
    fin(-0.17, -0.02, side * 0.035, [-0.95, -0.05, side * 0.8], 0.14, 0.055, 0.007, [0, 1, 0], -0.01);
    fin(-0.455, 0.008, side * 0.003, [-0.75, 0.05, side], 0.19, 0.085, 0.008, [0, 1, 0], 0.02);
    fin(0.36, 0.048, side * 0.03, [-1, 0.30, side * 0.5], 0.33, 0.012, 0.004, [0, 1, 0], 0.03);
  }
  fin(0.03, 0.062, 0, [-0.9, 0.55, 0], 0.17, 0.15, 0.008, [0, 0, 1], 0);
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3));
  geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(N), 3));
  geo.setIndex(index);
  return geo;
}

function buildSeed() {
  const group = new T.Group(), points = [], r = t => 0.036 * Math.sin(Math.PI * t ** 0.72) ** 0.85;
  for (let i = 0; i <= 18; i++) points.push(new T.Vector2(Math.max(0.0005, r(i / 18)), i / 18 * 0.18 - 0.08));
  const coreMat = new T.MeshBasicMaterial({ color: '#ffb347' }), core = new T.Mesh(new T.LatheGeometry(points, 20), coreMat);
  const spine = [];
  for (let i = 0; i <= 12; i++) spine.push(new T.Vector3(r(i / 12) + 0.004, i / 12 * 0.18 - 0.08, 0));
  const tube = new T.TubeGeometry(new T.CatmullRomCurve3(spine), 20, 0.0065, 6), n = tube.attributes.normal, tint = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const k = 0.45 + 0.75 * Math.max(0, n.getY(i) * 0.7 + n.getX(i) * 0.5); tint[i * 3] = 0.105 * k; tint[i * 3 + 1] = 0.042 * k; tint[i * 3 + 2] = 0.016 * k; }
  tube.setAttribute('color', new T.BufferAttribute(tint, 3));
  const ribs = new T.InstancedMesh(tube, new T.MeshBasicMaterial({ vertexColors: true }), 6), m = new T.Matrix4();
  for (let i = 0; i < 6; i++) ribs.setMatrixAt(i, m.makeRotationY(i * Math.PI / 3));
  ribs.frustumCulled = false; group.add(core, ribs);
  return { group, coreMat };
}

function instanced(base, count, sizes) {
  const geo = base.isInstancedBufferGeometry ? base : new T.InstancedBufferGeometry().copy(base), data = {};
  geo.instanceCount = count;
  for (const name in sizes) {
    data[name] = new T.InstancedBufferAttribute(new Float32Array(count * sizes[name]), sizes[name]);
    data[name].setUsage(T.DynamicDrawUsage); geo.setAttribute(name, data[name]);
  }
  return { geo, data };
}

export function create({ scene, random, glow, zonePlay = true }) {
  const rnd = (a, b) => a + (b - a) * random();
  const net = buildPlates(random), { seeds, cells, edges, verts } = net;
  const plateData = new Float32Array((cells.length + 1) * 12), edgeData = new Float32Array(Math.ceil((edges.length + 1) / 2) * 4);
  for (let i = 0; i <= cells.length; i++) plateData[i * 12 + 10] = 1;

  const U = {
    uTime: { value: 10 }, uCam: { value: new T.Vector3(0, EYE, 0) }, uTex: { value: makeNoiseTile(random) },
    uCall: { value: new T.Vector4(0, 0, 0, 0) }, uNest: { value: new T.Vector2() },
    uTide: { value: new T.Vector4(2, -13, 0.2, 3.4) }, uWaves: { value: new Float32Array(16) },
    uEcl: { value: 0 }, uSunVis: { value: 1 }, uSun: { value: new T.Vector3(SUN.x, SUN.y, -8).normalize() },
    uPlanet: { value: new T.Vector3(0, 0, -1) }, uPLight: { value: new T.Vector3(0, 0, 1) }, uLight: { value: new T.Vector3(-0.40, 0.44, -0.86).normalize() },
    uBeast: { value: new Float32Array(BEAST * 4) }, uBeastOn: { value: 1 }, uHover: { value: new T.Vector4(0, 0, -9, 0) },
    uRay: { value: new T.Vector3(0, 0, -1) }, uRayOn: { value: 1 }, uSeed: { value: new T.Vector4() }, uStars: { value: new Float32Array(STARS * 4) },
    uSlabs: { value: new Float32Array(SLABS.flatMap(s => [s[0], s[1], s[2], s[3]])) }, uRips: { value: new Float32Array(RIPS * 4) },
    uStorms: { value: new Float32Array(16) }, uVents: { value: new Float32Array(VENTS * 4) }, uLean: { value: new T.Vector3() },
    uPl: { value: plateData }, uEd: { value: edgeData },
  };
  const material = (vertexShader, fragmentShader, extra) => new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, ...extra });

  const world = new T.Group();
  world.rotation.x = PITCH; world.position.set(0, -EYE * CA, 8 - EYE * SA);
  scene.add(world); scene.background = new T.Color('#c9dcea');
  const place = (geo, mat, order = 0) => { const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; world.add(m); return m; };

  const quad = new T.BufferGeometry();
  quad.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  place(quad, material(SKY_VERT, SKY_FRAG, { depthWrite: false }), 9);
  place(buildIceGeometry(net, random), material(iceVertex(cells.length + 1, edgeData.length / 4), ICE_FRAG));

  const sea = new T.PlaneGeometry(28, 17, 44, 34).rotateX(-Math.PI / 2).translate(0, 0, -12.4), seaPos = sea.attributes.position;
  for (let i = 0; i < seaPos.count; i++) seaPos.setY(i, curveY(seaPos.getX(i), seaPos.getZ(i)) + WATER);
  place(sea, material(WATER_VERT, WATER_FRAG));
  place(buildSlabs(random), material(GLASS_VERT, GLASS_FRAG));

  const chipMesh = new T.InstancedMesh(buildChip(random), material(GLASS_VERT, GLASS_FRAG), CHIPS);
  chipMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); chipMesh.frustumCulled = false; world.add(chipMesh);

  const flakes = instanced(new T.OctahedronGeometry(1, 0).scale(1, 0.34, 0.62), FLAKES, { iA: 4, iB: 4, iC: 4 });
  for (let i = 0; i < FLAKES; i++) flakes.data.iC.array[i * 4 + 3] = 1;
  place(flakes.geo, material(FLAKE_VERT, FLAKE_FRAG));

  const JETS = 12, strip = new T.PlaneGeometry(2, 1, 2, 24).translate(0, 0.5, 0), plume = instanced(strip, VENTS * JETS, { aJet: 4 });
  for (let i = 0; i < VENTS * JETS; i++) plume.data.aJet.set([i / JETS | 0, (i % JETS) / JETS * Math.PI * 2 + rnd(-0.3, 0.3), rnd(0.04, 0.46), random()], i * 4);
  place(plume.geo, material(PLUME_VERT, PLUME_FRAG, { transparent: true, depthWrite: false, side: T.DoubleSide }), 4);

  const LEAPERS = BIG + 1 + (zonePlay ? 3 : 0);
  const pod = instanced(buildAnimal(), LEAPERS, { iA: 4, iB: 4, iC: 4 });
  pod.geo.instanceCount = BIG + 1;
  place(pod.geo, material(BEAST_VERT, BEAST_FRAG, { side: T.DoubleSide }));

  const DECALS = CHIPS + LEAPERS + 1, decals = instanced(new T.PlaneGeometry(2, 2), DECALS, { iA: 4, iB: 2 });
  place(decals.geo, material(SHADOW_VERT, SHADOW_FRAG, { transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 2);

  const seed = buildSeed(), halo = glow('#ffb347', 0.62, 0.5);
  seed.group.add(halo); seed.group.scale.setScalar(0.0001); world.add(seed.group);

  // Living state, all reused. A quiet or dragging frame allocates nothing; only the moment of a tap,
  // crack or leap makes a few short-lived arrays. — Claude Opus 5.6
  let now = 10, strain = 0, lastCrack = 0, lastTouch = 10, lastAuto = 10, lastKnock = 0, carry = 0, freeCount = 0, nextLeap = 11.3, nextRoam = 0;
  let flakeAt = 0, chipAt = 0, starAt = 0, ripAt = 0, waveAt = 0, stormAt = 0, flakesDirty = true, breach = 0, eclipseHeld = 0, ventDebt = 0;
  const planet = { x: 1.75, y: 3.42, vx: -0.34, vy: -0.06 }, ref = { x: 1.75, y: 3.42 };
  const grip = { on: false, ice: false, ax: 0, ay: 0, px: 0, py: 0, moved: 0, left: -99, hx: 0, hz: 0 };
  const hit = new T.Vector3(), ray = new T.Vector3(), camL = new T.Vector3(), beam = new T.Vector3(), F = { h: 0, gx: 0, gz: 0 };
  const m4 = new T.Matrix4(), quat = new T.Quaternion(), pos = new T.Vector3(), size = new T.Vector3(), euler = new T.Euler();
  const roam = { x: -1, z: -9, a: 0 }, seedState = { mode: 0, cell: null, y: 0, v: 0, t: 0 };

  for (const c of cells) Object.assign(c, { free: false, freeAt: Infinity, loose: 0, y: 0, vy: 0, tx: 0, tz: 0, wx: 0, wz: 0, ox: 0, oz: 0, vx: 0, vz: 0,
    sx: 0, sz: 0, shrink: 1, roll: 0, rollT: -1, axis: 0, push: 0, hits: 0, fill: 0, snow: 0, phase: random() * 6.28 });
  for (const e of edges) {
    if (e.border) continue;
    const a = cells[e.a], b = cells[e.b], d = Math.hypot(b.x - a.x, b.z - a.z);
    e.nx = (b.x - a.x) / d; e.nz = (b.z - a.z) / d; e.d = d;
  }
  const chips = Array.from({ length: CHIPS }, () => ({ x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, a: 0, w: 0, s: 0.0001, live: false, wet: false, tip: 0 }));
  const vents = Array.from({ length: VENTS }, () => ({ e: null, t: 0, dur: 0, size: 0, flow: 0, debt: 0 }));
  const leaps = Array.from({ length: LEAPERS }, () => ({ t0: -99, dur: 1, reach: 1, out: true, back: true, ax: 0, az: 0, bx: 0, bz: 0, ay: 0, vy: 0, scale: 0.7, g: 2 }));
  const beast = Array.from({ length: BEAST }, (_, i) => ({ x: -1.5 - i * 0.62, z: -10.5, r: [0.24, 0.42, 0.48, 0.42, 0.32, 0.21, 0.12, 0.05][i] }));
  const leads = [], used = new Set();

  function fieldAt(x, z) {
    const t = U.uTide.value, qx = x - t.x, qz = z - t.y, w2 = t.w * t.w, g = t.z * Math.exp(-(qx * qx + qz * qz) / (2 * w2));
    F.h = g; F.gx = -g * qx / w2; F.gz = -g * qz / w2;
    const W = U.uWaves.value;
    for (let i = 0; i < 16; i += 4) {
      const age = now - W[i + 2];
      if (W[i + 3] <= 0 || age <= 0 || age >= 5) continue;
      const dx = x - W[i], dz = z - W[i + 1], r = Math.hypot(dx, dz) + 0.001, k = (r - age * 3.6) * 1.7;
      const a = W[i + 3] * Math.exp(-k * k) * Math.exp(-age * 0.75), s = -2 * k * 1.7 * a / r;
      F.h += a; F.gx += s * dx; F.gz += s * dz;
    }
    return F;
  }
  const wave = (x, z, amp) => { U.uWaves.value.set([x, z, now, amp], waveAt * 4); waveAt = (waveAt + 1) % 4; };
  const ripple = (x, z, amp) => { U.uRips.value.set([x, z, now, amp], ripAt * 4); ripAt = (ripAt + 1) % RIPS; };

  function cellAt(x, z) {
    let best = 1e9, id = -1;
    for (let i = 0; i < seeds.length; i++) { const s = seeds[i], d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z); if (d < best) { best = d; id = s.id; } }
    return id < 0 ? null : cells[id];
  }
  function surfaceAt(x, z, cell) {
    const fixed = groundY(x, z) + fieldAt(x, z).h;
    if (!cell || cell.loose < 0.02) return fixed;
    const rx = x - cell.x - cell.ox, rz = z - cell.z - cell.oz;
    return fixed + (cell.y + cell.y0 + Math.tan(cell.tz) * rx - Math.tan(cell.tx) * rz - fixed) * cell.loose;
  }
  for (const c of cells) c.y0 = groundY(c.x, c.z); // from here on, y is only the offset from rest

  // Snow follows its own exact arc; its landing time is solved when it leaves the vent. — Claude Opus 5.6
  function flake(x, y, z, vx, vy, vz, s, gs = 1) {
    const g = GRAV * gs, drop = Math.max(0, y - groundY(x + vx, z + vz) - F.h), life = Math.min(9, (vy + Math.sqrt(Math.max(vy * vy + 2 * g * drop, 0.001))) / g);
    const o = flakeAt * 4, A = flakes.data.iA.array, B = flakes.data.iB.array, C = flakes.data.iC.array;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now;
    B[o] = vx; B[o + 1] = vy; B[o + 2] = vz; B[o + 3] = Math.max(0.05, life);
    C[o] = s; C[o + 1] = random(); C[o + 2] = gs; C[o + 3] = rnd(0.8, 3.2);
    flakeAt = (flakeAt + 1) % FLAKES; flakesDirty = true;
  }
  function burst(x, z, count, up, spread, s) {
    fieldAt(x, z); const y = groundY(x, z) + F.h;
    for (let i = 0; i < count; i++) { const a = random() * 6.283, r = spread * Math.sqrt(random()); flake(x, y, z, Math.cos(a) * r, up * rnd(0.35, 1), Math.sin(a) * r, s * rnd(0.5, 1.3)); }
  }
  function chip(x, z, vx, vz, vy, s) {
    const c = chips[chipAt]; chipAt = (chipAt + 1) % CHIPS;
    c.x = x; c.z = z; c.y = surfaceAt(x, z, cellAt(x, z)) + s * 0.4; c.vx = vx; c.vz = vz; c.vy = vy; c.s = s; c.a = random() * 6; c.w = rnd(-5, 5); c.tip = rnd(-0.5, 0.5); c.live = true; c.wet = false;
  }

  // Follow plate boundaries as straight as the ice allows. The heading comes from the pull, so a
  // left pull and a right pull write mirrored diagonals across the plain. — Claude Opus 5.6
  function trace(from, dx, dz, reach, visit) {
    const ox = verts[from].x, oz = verts[from].z;
    let cur = from, gone = 0;
    while (gone < reach) {
      let best = null, score = 0.05;
      for (const e of verts[cur].edges) {
        if (e.border || used.has(e.id)) continue;
        const p = verts[cur], q = verts[e.va === cur ? e.vb : e.va], ex = q.x - p.x, ez = q.z - p.z, l = Math.hypot(ex, ez) + 1e-6;
        const s = (ex * dx + ez * dz) / l - 0.17 * Math.abs((q.x - ox) * dz - (q.z - oz) * dx) + random() * 0.1;
        if (s > score) { score = s; best = e; }
      }
      if (!best) break;
      used.add(best.id); cur = best.va === cur ? best.vb : best.va; gone += best.len;
      visit(best, gone, cur);
    }
  }
  function vertexNear(x, z) {
    let best = 1e9, id = 0;
    for (let i = 0; i < verts.length; i++) { const v = verts[i]; if (v.border) continue; const d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < best) { best = d; id = i; } }
    return id;
  }
  function loosen(cell, delay, dx, dz) {
    if (!cell || cell.border || cell.free || cell.freeAt < Infinity || freeCount > 30) return;
    cell.freeAt = now + delay; cell.sx = dx; cell.sz = dz; freeCount++;
  }
  // A plate broken out by hand scars too, though only around part of its edge. — Claude Opus 5.6
  function breakOut(cell, power) {
    loosen(cell, 0.08, 0, 0);
    for (const e of cell.edges) if (random() < 0.6) e.path = true;
    vent(cell.edges[random() * cell.edges.length | 0], 0.4, power, 7);
  }
  function vent(e, delay, power, dur) {
    let slot = vents[0];
    for (const v of vents) { if (!v.e) { slot = v; break; } if (v.flow < slot.flow) slot = v; }
    slot.e = e; slot.t = -delay; slot.size = power; slot.dur = dur; slot.debt = 0;
  }
  function crack(px, py, fx, fz) {
    // Sideways pulls run away from us along the pull; a straight downward pull splits crosswise. — Claude Opus 5.6
    const l = Math.hypot(px, py) + 1e-6; let ax = px / l; const ay = py / l;
    let ahead = 0.80 * Math.abs(ax) + 0.9 * Math.max(ay, 0) + 0.10;
    if (Math.abs(ax) < 0.35 && ay < 0) { ax = (ax < 0 ? -1 : 1) * 0.95; ahead = 0.12; }
    const n = Math.hypot(ax, ahead), dx = ax / n, dz = -ahead / n, reach = 11, trail = [];
    used.clear(); lastCrack = now; strain = 0.08;
    const start = vertexNear(clamp(fx - dx * reach * 0.45, -5, 5), clamp(fz - dz * reach * 0.45, -16, -5.6));
    const run = (e, delay) => { e.at = Math.min(e.at, now + delay); e.path = true; e.heal = 0; };
    trace(start, dx, dz, reach, (e, gone, at) => {
      const delay = gone / 13; run(e, delay); trail.push(e);
      if (random() < 0.42) {
        const turn = (random() < 0.5 ? -1 : 1) * rnd(0.6, 1.05), c = Math.cos(turn), s = Math.sin(turn);
        trace(at, dx * c - dz * s, dx * s + dz * c, rnd(1.4, 3.6), (b, far) => run(b, delay + far / 11));
      }
    });
    trail.forEach((e, i) => {
      for (const c of [cells[e.a], cells[e.b]]) if (random() < 0.74) {
        const ox = c.x - e.x, oz = c.z - e.z, d = Math.hypot(ox, oz) + 1e-6;
        loosen(c, e.at - now + rnd(0.2, 0.75), ox / d * 0.26, oz / d * 0.26);
      }
      if (i === (trail.length * 0.25 | 0) || i === (trail.length * 0.55 | 0) || i === (trail.length * 0.8 | 0)) vent(e, e.at - now + rnd(0.35, 0.9), rnd(0.62, 1.2), rnd(9, 14));
    });
    if (trail.length) wave(verts[start].x, verts[start].z, 0.16);
  }
  function beginRoll(c, rx, rz) {
    const l = Math.hypot(rx, rz);
    c.axis = l > 0.05 ? Math.atan2(-rx, rz) : 0.3; c.rollT = 0; c.push = 0;
    ripple(c.x, c.z + c.rad, 1); burst(c.x + rx, c.z + rz, 10, 1.3, 0.5, 0.018);
  }
  // Every tap leaves a mark in the ice first; what else happens depends on the plate it lands on. — Claude Opus 5.6
  function strike(x, z) {
    const c = cellAt(x, z), ox = c ? c.ox * c.loose : 0, oz = c ? c.oz * c.loose : 0;
    U.uStars.value.set([x - ox, z - oz, now, 0.05 + random() * 0.95], starAt * 4); starAt = (starAt + 1) % STARS;
    wave(x, z, 0.11); burst(x, z, 12, 1.25, 0.55, 0.015);
    chip(x, z, planet.x * 0.35 + rnd(-0.9, 0.9), -rnd(1.5, 2.6), 0.5, rnd(0.075, 0.115));
    for (let i = 0; i < 3; i++) chip(x, z, rnd(-1.3, 1.3), rnd(-1.2, 0.8), rnd(0.7, 1.5), rnd(0.028, 0.05));
    if (!c) return;
    if (c.free) {
      const rx = x - c.x - c.ox, rz = z - c.z - c.oz;
      c.vy -= 0.5; c.wx += rz * 1.9; c.wz -= rx * 1.9; c.push += c === seedState.cell ? 0.55 : 0.4; ripple(x, z, 0.8);
      if (c.push >= 1 && c.rollT < 0) beginRoll(c, rx, rz);
    } else if (!c.border && c.freeAt === Infinity && ++c.hits >= 2) breakOut(c, rnd(0.4, 0.65));
  }
  function tugSky(ax, ay) {
    planet.vx += (ax - planet.x) * 0.22; planet.vy += (ay - planet.y) * 0.16; strain += 0.34;
    const t = U.uTide.value; wave(t.x, t.y, 0.24); burst(clamp(t.x, -4, 4), t.y, 8, 1.1, 0.8, 0.016);
    // Find the touched cloud band in the planet's own turning frame, matching the sky shader. — Claude Opus 5.6
    pos.set(ax, ay, -8).normalize(); const p = U.uPlanet.value, b = pos.dot(p) * PLANET_L, h = b * b - PLANET_L * PLANET_L + 1;
    if (h <= 0) return;
    pos.multiplyScalar(b - Math.sqrt(h)).addScaledVector(p, -PLANET_L).normalize();
    const qx = 0.945 * pos.x + 0.327 * pos.y, qy = 0.945 * pos.y - 0.327 * pos.x;
    U.uStorms.value.set([Math.atan2(qx, pos.z) + now * 0.006, Math.asin(clamp(qy, -1, 1)), now, 1], stormAt * 4); stormAt = (stormAt + 1) % 4;
  }
  function launch(i, ax, az, bx, bz, scale, high, g, lag) {
    const L = leaps[i], d = Math.hypot(bx - ax, bz - az), up = Math.sqrt(2 * g * high), dur = 2 * up / g, o = i * 4;
    const ya = groundY(ax, az) + fieldAt(ax, az).h + WATER, yb = groundY(bx, bz) + fieldAt(bx, bz).h + WATER, vy = up + (yb - ya) / dur;
    const speed = Math.hypot(d / dur, up * 0.62), reach = 0.5 * scale / speed;
    Object.assign(L, { ax, az, bx, bz, ay: ya, vy, g, dur, reach, scale, t0: now + reach + lag, out: false, back: false });
    pod.data.iA.array.set([ax, ya, az, L.t0], o); pod.data.iB.array.set([(bx - ax) / dur, vy, (bz - az) / dur, dur], o); pod.data.iC.array.set([scale, speed, random() * 6, g], o);
    pod.data.iA.needsUpdate = pod.data.iB.needsUpdate = pod.data.iC.needsUpdate = true;
  }
  function leapPod() {
    if (!leads.length) return;
    const a = leads[random() * leads.length | 0]; let b = null, score = 0;
    for (const e of leads) { const d = Math.hypot(e.x - a.x, e.z - a.z), s = d > 1 && d < 4.6 ? Math.abs(e.x - a.x) + random() * 1.5 + 0.1 : 0; if (s > score) { score = s; b = e; } }
    const bx = b ? b.x : a.x + 0.5, bz = b ? b.z : a.z, count = 1 + (random() * 2.6 | 0), high = 0.55 + 0.20 * Math.hypot(bx - a.x, bz - a.z);
    for (let i = 0, sent = 0; i < BIG && sent < count; i++) {
      const L = leaps[i]; if (now < L.t0 + L.dur + L.reach + 0.2) continue;
      const w = sent * 0.16; launch(i, a.x + w, a.z - w, bx + w, bz - w, rnd(0.62, 0.92), high * rnd(0.85, 1.15), 1.9, sent * 0.38); sent++;
    }
  }
  // Give the player a way to lead the pod across the ice. A blue ring marks the
  // next take-off. Visit a third floe and the first turns gold, inviting a return
  // trip. Measure less along the foreshortened depth of the ice. — GPT-6.3 Astra
  function callPod(x, z) {
    const call = U.uCall.value, nest = U.uNest.value;
    if (!call.w || now - call.z >= 7) {
      nest.set(x, z);
      call.set(x, z, now, 1);
      return;
    }
    const home = call.w >= 3 && Math.hypot(x - nest.x, (z - nest.y) * 0.46) < 0.94;
    if (Math.hypot(x - call.x, (z - call.y) * 0.46) < 0.72) return;
    const bx = home ? nest.x : x, bz = home ? nest.y : z;
    const length = Math.hypot(bx - call.x, bz - call.y);
    if (length < 0.4) return;
    // Use spare swimmers first. Never cut short an airborne animal or borrow
    // the giant, whose appearance belongs to the eclipse. — GPT-6.3 Astra
    let sent = 0;
    for (let pass = 0; pass < 2 && sent < (home ? 3 : 1); pass++) {
      for (let i = pass ? 0 : BIG + 1; i < (pass ? BIG : LEAPERS) && sent < (home ? 3 : 1); i++) {
        const L = leaps[i];
        if (now < L.t0 + L.dur + L.reach + 0.12) continue;
        const s = sent === 0 ? 0 : sent === 1 ? 0.30 : -0.30;
        const dx = (bz - call.y) * s / length, dz = (call.x - bx) * s / length;
        const arc = Math.min(1.65, 0.67 + length * 0.13) + (home ? 0.42 - sent * 0.26 : 0);
        launch(i, call.x + dx, call.y + dz, bx + dx, bz + dz, (home ? 1.7 : 1.2) - sent * 0.36, arc, 2.3, sent * 0.21);
        sent++;
      }
    }
    const cell = cellAt(bx, bz);
    if (cell && !cell.border) {
      loosen(cell, 0.05, 0, 0);
      if (home) {
        for (const edge of cell.edges) {
          edge.path = true;
          edge.at = Math.min(edge.at, now + 0.16);
        }
        // Let the fissure open first. The vent otherwise dies under a closed lid. — GPT-6.3 Astra
        vent(cell.edges[0], 0.24, 1.4, 6);
        for (const c of cells) if (Math.hypot(c.x - bx, c.z - bz) < 1.75) {
          loosen(c, 0.26, (c.x - bx) * 0.16, (c.z - bz) * 0.16);
        }
      }
    }
    wave(bx, bz, home ? 0.45 : 0.16);
    call.set(bx, bz, now, home ? 1 : Math.min(3, call.w + 1));
  }
  // Totality calls up the old one that has been following the open water all along. — Claude Opus 5.6
  function breachGiant() {
    const s = planet.x < SUN.x + 1.6 ? 1 : -1, ax = 3.1 * s, az = -12.9, bx = -2.9 * s, bz = -11.7;
    for (const c of cells) {
      const da = Math.hypot(c.x - ax, c.z - az), db = Math.hypot(c.x - bx, c.z - bz);
      if (Math.min(da, db) > 1.35 || c.border) continue;
      const near = da < db, ox = c.x - (near ? ax : bx), oz = c.z - (near ? az : bz), d = Math.hypot(ox, oz) + 0.01;
      freeCount = Math.min(freeCount, 28); loosen(c, near ? rnd(0.1, 0.8) : rnd(3.2, 4.4), ox / d * 0.5, oz / d * 0.5);
    }
    launch(BIG, ax, az, bx, bz, 5.2, 2.75, 1.15, 1.0); breach = 1; wave(ax, az, 0.3);
  }

  // The first frame is already a lived-in place: old rusty ridges and one small open lead. — Claude Opus 5.6
  for (const [x, z, dx, dz, len] of [[-6, -9.5, 0.96, 0.27, 12], [3.8, -6.2, -0.42, -0.9, 13], [-5, -15.6, 0.99, -0.1, 15], [-0.6, -5.6, -0.25, -0.97, 11], [1.2, -8, 0.9, -0.42, 9]])
    trace(vertexNear(x, z), dx, dz, len, e => { e.ridge = e.ridgeTo = rnd(0.62, 1); });
  used.clear();
  let seedBest = 1e9;
  for (const c of cells) {
    const d = Math.hypot(c.x + 1.15, c.z + 8.3);
    if (!c.border && d < seedBest) { seedBest = d; seedState.cell = c; }
  }
  for (const c of cells) if (!c.border && Math.hypot(c.x - seedState.cell.x - 0.1, c.z - seedState.cell.z + 0.7) < 1.5) {
    c.free = true; c.loose = 1; c.shrink = 0.885; c.fill = -0.5; freeCount++;
    c.sx = (c.x - seedState.cell.x) * 0.1; c.sz = (c.z - seedState.cell.z - 0.4) * 0.12; c.ox = c.sx; c.oz = c.sz;
    for (const e of c.edges) { e.at = 0; e.open = true; e.crack = 1; }
  }
  U.uSeed.value.set(seedState.cell.x + 0.1, seedState.cell.z + 0.12, 0, 1);
  vent(seedState.cell.edges[0], 2.6, 0.5, 9);
  for (let i = 0; i < LEAPERS; i++) { pod.data.iA.array[i * 4 + 3] = -99; pod.data.iB.array.set([1, 1, 0, 1], i * 4); pod.data.iC.array.set([0.7, 1, 0, 2], i * 4); }
  for (let i = 0; i < 14; i++) chip(rnd(-4, 3), rnd(-13, -6), 0, 0, 0, rnd(0.03, 0.10));

  // Freed plates are damped springs on height, tilt and drift. Neighbours share a contact limit, so
  // they knock and pass momentum on without ever sliding through one another. — Claude Opus 5.6
  function stepPlates(h) {
    for (const c of cells) {
      if (!c.free && c.loose <= 0) continue;
      fieldAt(c.x + c.ox, c.z + c.oz);
      const lead = c.free ? 1 - ease(0.6, 1, c.fill) : 0;
      c.vy += ((F.h - 0.035 * lead + 0.018 * lead * Math.sin(now * 1.1 + c.phase) - c.y) * 26 - c.vy * 2.4) * h;
      c.wx += ((-F.gz * 1.2 + 0.024 * lead * Math.sin(now * 0.9 + c.phase * 2) - c.tx) * 21 - c.wx * 1.7) * h;
      c.wz += ((F.gx * 1.2 + 0.024 * lead * Math.sin(now * 0.8 + c.phase * 3) - c.tz) * 21 - c.wz * 1.7) * h;
      c.vx += (((c.sx + planet.x * 0.035) * lead - c.ox) * 3 - c.vx * 2.1) * h;
      c.vz += ((c.sz * lead - c.oz) * 3 - c.vz * 2.1) * h;
      c.vy = clamp(c.vy, -2.5, 2.5); c.wx = clamp(c.wx, -3, 3); c.wz = clamp(c.wz, -3, 3);
      c.y += c.vy * h; c.ox += c.vx * h; c.oz += c.vz * h;
      c.tx = clamp(c.tx + c.wx * h, -0.52, 0.52); c.tz = clamp(c.tz + c.wz * h, -0.52, 0.52);
    }
    for (const e of edges) {
      if (e.border) continue;
      const a = cells[e.a], b = cells[e.b], wa = a.loose > 0 ? 1 : 0, wb = b.loose > 0 ? 1 : 0, sum = wa + wb;
      if (!sum) continue;
      const gap = (b.ox - a.ox) * e.nx + (b.oz - a.oz) * e.nz + 0.5 * e.d * (2 - a.shrink - b.shrink);
      if (gap >= 0) continue;
      const ma = gap * wa / sum, mb = gap * wb / sum, closing = (b.vx - a.vx) * e.nx + (b.vz - a.vz) * e.nz;
      a.ox += e.nx * ma; a.oz += e.nz * ma; b.ox -= e.nx * mb; b.oz -= e.nz * mb;
      if (closing >= 0) continue;
      const j = -1.4 * closing / sum;
      a.vx -= e.nx * j * wa; a.vz -= e.nz * j * wa; b.vx += e.nx * j * wb; b.vz += e.nz * j * wb;
      if (closing > -0.10) continue;
      const kick = Math.min(-closing, 0.8) * 1.5;
      a.wx -= e.nz * kick * wa; a.wz += e.nx * kick * wa; b.wx += e.nz * kick * wb; b.wz -= e.nx * kick * wb;
      if (now - lastKnock > 0.12) { lastKnock = now; burst(e.x, e.z, 4, 0.9, 0.35, 0.013); }
    }
  }

  function updateIce(dt) {
    leads.length = 0;
    for (const e of edges) {
      if (e.border) continue;
      const a = cells[e.a], b = cells[e.b];
      if (!e.open && now >= e.at) {
        e.open = true; e.heal = 0; e.ridgeTo = Math.min(e.ridge, 0.2);
        if (e.path && random() < 0.8) burst(e.x, e.z, 5, 1.5, 0.4, 0.014);
      }
      if (e.open) {
        if (a.free && b.free) leads.push(e);
        else if (!a.free && !b.free && a.freeAt === Infinity && b.freeAt === Infinity) {
          e.heal += dt * 0.085;
          // A healed crack becomes a rusty double ridge, which is how the plain keeps the visit. — Claude Opus 5.6
          if (e.heal >= 1) { e.open = false; e.at = Infinity; if (e.path) e.ridgeTo = rnd(0.75, 1); e.path = false; }
        }
      }
      e.crack += ((e.open ? 1 : 0) - e.crack) * (1 - Math.exp(-dt * (e.open ? 16 : 0.7)));
      e.ridge += (e.ridgeTo - e.ridge) * (1 - Math.exp(-dt * 0.55));
      const o = (e.id >> 1) * 4 + (e.id & 1) * 2; edgeData[o] = e.ridge; edgeData[o + 1] = e.crack;
    }
    for (let i = 0; i < VENTS; i++) {
      const v = vents[i], o = i * 4, V = U.uVents.value;
      if (v.e) {
        v.t += dt;
        if (v.t > 0 && !v.e.open) v.dur = Math.min(v.dur, v.t + 1.5);
        v.flow = v.size * ease(0, 1.2, v.t) * (1 - ease(v.dur - 3, v.dur, v.t));
        fieldAt(v.e.x, v.e.z);
        const y = groundY(v.e.x, v.e.z) + F.h - 0.08;
        V[o] = v.e.x; V[o + 1] = y; V[o + 2] = v.e.z;
        v.debt += v.flow * 34 * dt;
        while (v.debt > 1) {
          v.debt--; const a = random() * 6.283, s = rnd(0.04, 0.5), up = (1.15 + 1.35 * random()) * Math.sqrt(v.flow);
          flake(v.e.x, y, v.e.z, Math.cos(a) * s, up, Math.sin(a) * s * 0.7, rnd(0.008, 0.021));
        }
        if (v.t >= v.dur) { v.e = null; v.flow = 0; }
      }
      V[o + 3] = v.flow;
    }
    freeCount = 0;
    for (const c of cells) {
      if (c.free || c.freeAt < Infinity) freeCount++;
      let fall = 0;
      for (const v of vents) if (v.flow > 0.01) fall += v.flow * Math.exp(-((c.x - v.e.x) ** 2 + (c.z - v.e.z) ** 2) / 8);
      c.snow = clamp(c.snow + dt * (fall * 0.085 - 0.0025), 0, 1);
      if (!c.free && now >= c.freeAt) {
        fieldAt(c.x, c.z);
        c.free = true; c.freeAt = Infinity; c.fill = 0;
        if (c.loose <= 0) { c.y = F.h; c.tx = -F.gz; c.tz = F.gx; c.ox = c.oz = c.vx = c.vz = 0; }
        c.vy = rnd(0.35, 0.85); c.wx = rnd(-0.9, 0.9); c.wz = rnd(-0.9, 0.9);
        for (const e of c.edges) if (!e.open) e.at = Math.min(e.at, now);
        const s = random() * 6.283; chip(c.x + Math.cos(s) * c.rad, c.z + Math.sin(s) * c.rad, rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(0.5, 1.1), rnd(0.035, 0.07));
      }
      if (c.free) {
        c.loose = Math.min(1, c.loose + dt * 3.4); c.fill += dt * (0.010 + fall * 0.042); c.push = Math.max(0, c.push - dt * 0.07);
        c.shrink += ((c.fill > 0.75 ? 0.96 : 0.885) - c.shrink) * (1 - Math.exp(-dt * 1.4));
        if (c.rollT >= 0) {
          const before = c.rollT; c.rollT += dt / 3.5;
          const t = Math.min(c.rollT, 1); c.roll = 6.28319 * t * t * t * (t * (t * 6 - 15) + 10);
          if (((before * 6) | 0) !== ((c.rollT * 6) | 0)) { ripple(c.x + rnd(-0.5, 0.5), c.z + c.rad * 0.9, 0.8); burst(c.x + rnd(-0.6, 0.6), c.z + c.rad * 0.7, 7, 1.4, 0.5, 0.016); }
          if (before < 0.5 && c.rollT >= 0.5) { c.snow = 0; if (c === seedState.cell && !seedState.mode) { seedState.mode = 1; seedState.y = c.y0 + c.y + 0.25; seedState.v = 2.5; } }
          if (c.rollT >= 1) { c.rollT = -1; c.roll = 0; c.vy -= 0.4; wave(c.x, c.z, 0.10); }
        } else if (c.fill >= 1) { c.free = false; freeCount--; c.hits = 0; c.push = 0; }
      } else if (c.loose > 0) {
        c.loose = Math.max(0, c.loose - dt * 0.4); c.shrink += (1 - c.shrink) * (1 - Math.exp(-dt * 2.2));
        if (c.loose === 0) { c.shrink = 1; c.y = c.ox = c.oz = c.tx = c.tz = c.vy = c.wx = c.wz = c.vx = c.vz = 0; }
      }
      const o = c.id * 12, lift = Math.sin(c.roll); plateData[o] = c.ox; plateData[o + 1] = c.y + c.rad * 0.32 * lift * lift; plateData[o + 2] = c.oz; plateData[o + 3] = c.loose;
      plateData[o + 4] = c.tx; plateData[o + 5] = c.tz; plateData[o + 6] = c.roll; plateData[o + 7] = c.axis; plateData[o + 9] = c.snow; plateData[o + 10] = c.shrink;
    }
  }

  function decal(i, x, y, z, radius, strength) {
    const A = decals.data.iA.array, o = i * 4; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = radius;
    decals.data.iB.array[i * 2] = strength; decals.data.iB.array[i * 2 + 1] = 0.8;
  }
  function updateChips(dt) {
    const pull = Math.hypot(planet.x - ref.x, planet.y - ref.y) > 0.6 ? U.uLean.value.x * 0.9 : 0;
    for (let i = 0; i < CHIPS; i++) {
      const c = chips[i];
      if (c.live) {
        const cell = cellAt(c.x, c.z), top = surfaceAt(c.x, c.z, cell);
        if (cell && cell.free && !c.wet && c.y < top + c.s && Math.hypot(c.x - cell.x - cell.ox, c.z - cell.z - cell.oz) > cell.rad * 1.14 * cell.shrink) { c.wet = true; c.vx *= 0.25; c.vz *= 0.25; ripple(c.x, c.z, 0.5); }
        if (c.wet && !(cell && cell.free)) c.wet = false;
        const rest = c.wet ? groundY(c.x, c.z) + F.h + WATER + 0.01 : top + c.s * 0.36;
        c.vy -= GRAV * 1.7 * dt; c.y += c.vy * dt;
        if (c.y <= rest) {
          c.y = rest; c.vy = c.vy < -0.35 ? -c.vy * 0.34 : 0;
          // Loose ice obeys the same tide: it slides downhill and leans towards the planet. — Claude Opus 5.6
          c.vx += (pull - F.gx * 0.5) * dt; c.vz -= F.gz * 0.3 * dt;
          const drag = Math.exp(-dt * (c.wet ? 1.6 : 0.8)); c.vx *= drag; c.vz *= drag; c.w *= drag;
        }
        c.x += c.vx * dt; c.z += c.vz * dt; c.a += c.w * dt;
        if (Math.abs(c.x) > 0.6 * Math.abs(c.z) + 1.5 || c.z < -19.5 || c.z > -2.5) { c.live = false; c.s = 0.0001; c.y = -6; }
        decal(i, c.x + c.s * 0.45, top + 0.012, c.z + c.s * 0.8, c.s * 1.75, c.wet ? 0 : 0.55 * clamp(1 - (c.y - rest) * 1.6, 0, 1));
      } else decal(i, 0, -6, -8, 0.001, 0);
      quat.setFromEuler(euler.set(c.tip, c.a, c.tip * 0.6)); chipMesh.setMatrixAt(i, m4.compose(pos.set(c.x, c.y, c.z), quat, size.setScalar(c.s)));
    }
    chipMesh.instanceMatrix.needsUpdate = true;
  }

  function splash(x, z, big) {
    ripple(x, z, 1); burst(x, z, big ? 90 : 12, big ? 3.3 : 1.45, big ? 1.25 : 0.38, big ? 0.032 : 0.015); wave(x, z, big ? 0.5 : 0.045);
  }
  function updateLife(dt) {
    const ecl = U.uEcl.value, hov = U.uHover.value;
    if (now - U.uCall.value.z >= 7) U.uCall.value.w = 0;
    pod.geo.instanceCount = BIG + 1;
    if (now > nextLeap) { leapPod(); nextLeap = now + (ecl > 0.5 ? rnd(0.9, 1.9) : rnd(2.6, 5.2)); }
    for (let i = 0; i < LEAPERS; i++) {
      const L = leaps[i], t = now - L.t0, slot = CHIPS + i;
      if (i > BIG && t < L.dur + L.reach + 0.1) pod.geo.instanceCount = i + 1;
      if (!L.out && t > -L.reach * 0.9) { L.out = true; splash(L.ax, L.az, i === BIG); }
      if (!L.back && t > L.dur - L.reach * 0.8) { L.back = true; splash(L.bx, L.bz, i === BIG); }
      if (t > 0 && t < L.dur) {
        const u = t / L.dur, x = L.ax + (L.bx - L.ax) * u, z = L.az + (L.bz - L.az) * u, high = Math.max(0, L.vy * t - 0.5 * L.g * t * t);
        decal(slot, x + high * 0.35, groundY(x, z) + fieldAt(x, z).h + 0.03, z + high * 0.75, L.scale * (0.26 + high * 0.06), 0.42 / (1 + high));
      } else decal(slot, 0, -6, -8, 0.001, 0);
    }
    // The large one goes where the water is open, and is curious about a light held over the ice. — Claude Opus 5.6
    const head = beast[0];
    if (now > nextRoam || Math.hypot(roam.x - head.x, roam.z - head.z) < 0.7) {
      nextRoam = now + rnd(5, 9);
      if (hov.w > 0.5 && random() < 0.55) { roam.x = hov.x; roam.z = hov.z; }
      else if (leads.length) { const e = leads[random() * leads.length | 0]; roam.x = e.x; roam.z = e.z; }
      else { roam.x = rnd(-3.5, 2); roam.z = rnd(-14, -7); }
      roam.x = clamp(roam.x, -5, 4); roam.z = clamp(roam.z, -16, -6);
    }
    let turn = Math.atan2(roam.z - head.z, roam.x - head.x) - roam.a; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    roam.a += clamp(turn, -1, 1) * dt * 0.9;
    const way = roam.a + 0.28 * Math.sin(now * 1.05), go = (0.52 + ecl * 0.5) * dt, B = U.uBeast.value;
    head.x += Math.cos(way) * go; head.z += Math.sin(way) * go;
    for (let i = 0; i < BEAST; i++) {
      const b = beast[i];
      if (i) { const a = beast[i - 1], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) + 1e-5; b.x = a.x + dx / d * 0.62; b.z = a.z + dz / d * 0.62; }
      B[i * 4] = b.x; B[i * 4 + 1] = b.z; B[i * 4 + 2] = b.r;
    }
    const G = leaps[BIG], away = now > G.t0 - G.reach - 0.6 && now < G.t0 + G.dur + G.reach;
    U.uBeastOn.value += ((away ? 0 : 1) - U.uBeastOn.value) * Math.min(1, dt * 2);
  }

  function updateSeed(dt) {
    const c = seedState.cell, pulse = 0.5 + 0.5 * Math.sin(now * 1.57);
    U.uSeed.value.w = seedState.mode ? 0 : 1;
    let x = c.x, y = c.y0, z = c.z, shade = 0;
    if (seedState.mode) {
      seedState.t += dt; seedState.v -= GRAV * 1.35 * dt; seedState.y += seedState.v * dt;
      x += c.ox * c.loose; z += c.oz * c.loose;
      const rest = surfaceAt(x, z, c) + 0.13; shade = 0.5 * clamp(1 - (seedState.y - rest) * 0.8, 0, 1);
      if (seedState.y < rest && c.rollT < 0) { seedState.y = rest; seedState.v = seedState.v < -0.3 ? -seedState.v * 0.42 : 0; }
      y = seedState.y; seed.group.scale.setScalar(1.4 * ease(0, 0.35, seedState.t));
      decal(DECALS - 1, x + 0.05, rest - 0.11, z + 0.08, 0.13, shade);
    } else decal(DECALS - 1, 0, -6, -8, 0.001, 0);
    seed.group.position.set(x, y, z); seed.group.rotation.set(0.18 * Math.sin(now * 0.7) - c.tx * 0.5, now * 0.35, 0.14 * Math.sin(now * 0.55) + c.tz * 0.5);
    seed.coreMat.color.setRGB(1, 0.46, 0.063).multiplyScalar(0.62 + 0.55 * pulse); halo.material.opacity = 0.22 + 0.26 * pulse;
  }

  // The planet has real inertia: it lags the hand, overshoots a little and stays where it is left
  // for a while, so an eclipse can be enjoyed after letting go. — Claude Opus 5.6
  function updatePlanet(dt, aim, resting) {
    let tx = planet.x, ty = planet.y, k = 0, c = 1.5;
    if (grip.on) { tx = clamp(grip.px + (aim.x - grip.ax) * 1.15, -2.3, 2.6); ty = clamp(grip.py + (aim.y - grip.ay) * 1.15, 1.3, 3.5); k = 5.2; c = 3.3; }
    else if (resting) { tx = HOME.x + 0.30 * Math.sin(now * 0.07); ty = HOME.y + 0.13 * Math.sin(now * 0.052); k = 0.10; c = 0.72; }
    planet.vx = clamp(planet.vx + ((tx - planet.x) * k - planet.vx * c) * dt, -2.6, 2.6);
    planet.vy = clamp(planet.vy + ((ty - planet.y) * k - planet.vy * c) * dt, -2.6, 2.6);
    planet.x = clamp(planet.x + planet.vx * dt, -2.6, 2.9); planet.y = clamp(planet.y + planet.vy * dt, 1.2, 3.8);
    const relax = Math.min(1, dt * (grip.on ? 0.05 : 0.17));
    ref.x += (planet.x - ref.x) * relax; ref.y += (planet.y - ref.y) * relax;
    const mx = planet.x - ref.x, my = planet.y - ref.y, mag = Math.hypot(mx, my), speed = Math.hypot(planet.vx, planet.vy);

    // Strain grows with how far and how fast the planet is hauled. The ice pays it back as cracks. — Claude Opus 5.6
    if (grip.on || now - grip.left < 1.6) strain += dt * (mag * 0.66 + speed * 0.40);
    strain = Math.max(0, strain - dt * 0.05);
    if (strain >= 1 && now - lastCrack > 0.9) crack(mx + planet.vx * 0.5, my + planet.vy * 0.5, grip.ice ? grip.hx : planet.x * 0.5, grip.ice ? grip.hz : -10);

    const tide = U.uTide.value, f = 1 - Math.exp(-dt * 3), high = clamp(0.15 + 0.40 * Math.min(mag, 2) + 0.17 * (HOME.y - planet.y), 0.1, 1.15);
    tide.x += (planet.x * 1.9 - tide.x) * f; tide.y += (-(11.5 + (planet.y - 2.2) * 1.6) - tide.y) * f; tide.z += (high - tide.z) * f;
    U.uLean.value.set(planet.x * 0.17, 0, -0.06);

    const P = U.uPlanet.value.set(planet.x, planet.y, -8).normalize(), dx = (SUN.x - planet.x) / PLANET_R, dy = (SUN.y - planet.y) / PLANET_R, apart = Math.hypot(dx, dy) + 1e-4;
    U.uPLight.value.set(dx / apart, dy / apart * 0.8, -1.1 + 2.05 * ease(0.72, 1.32, apart)).normalize();
    const dot = P.dot(U.uSun.value), open = ease(0.985, 1.035, PLANET_L * Math.sqrt(Math.max(0, 1 - dot * dot)));
    U.uSunVis.value += (open - U.uSunVis.value) * Math.min(1, dt * 5);
    U.uEcl.value += (1 - open - U.uEcl.value) * Math.min(1, dt * 1.4);

    const ecl = U.uEcl.value, before = eclipseHeld;
    if (ecl > 0.8) eclipseHeld += dt; else if (ecl < 0.2) { eclipseHeld = 0; breach = 0; }
    if (before <= 0.3 && eclipseHeld > 0.3 && freeCount < 16) crack(mx || -1, my, planet.x * 0.5, -10);
    if (eclipseHeld > 1.9 && !breach) breachGiant();
  }

  // Leaning on one plate presses it down at that point; keep leaning and it breaks free or rolls. — Claude Opus 5.6
  function lean(dt) {
    const c = cellAt(hit.x, hit.z);
    if (!c || c.border) return;
    if (!c.free) { if (c.freeAt === Infinity) { c.hits += dt * 1.1; if (c.hits >= 2) breakOut(c, 0.5); } return; }
    const rx = hit.x - c.x - c.ox, rz = hit.z - c.z - c.oz;
    c.vy -= 2.6 * dt; c.wx += rz * 9 * dt; c.wz -= rx * 9 * dt; c.push += dt * 0.55;
    if (c.push >= 1 && c.rollT < 0) beginRoll(c, rx, rz);
  }

  function aimAtIce(cam, aim) {
    const qy = cam.y + EYE * CA, qz = cam.z - 8 + EYE * SA, dx = aim.x - cam.x, dy = aim.y - cam.y, dz = aim.z - cam.z;
    camL.set(cam.x, CA * qy + SA * qz, -SA * qy + CA * qz);
    ray.set(dx, CA * dy + SA * dz, -SA * dy + CA * dz).normalize();
    U.uCam.value.copy(camL); U.uRay.value.copy(ray);
    let extra = 0;
    for (let i = 0; i < 4; i++) {
      const R = MOON + extra, oy = camL.y + MOON, b = camL.x * ray.x + oy * ray.y + camL.z * ray.z, h = b * b - (camL.x * camL.x + oy * oy + camL.z * camL.z - R * R);
      if (h < 0) return false;
      const t = -b - Math.sqrt(h);
      if (t < 0.5 || t > 30) return false;
      hit.copy(camL).addScaledVector(ray, t); extra = fieldAt(hit.x, hit.z).h;
    }
    return true;
  }

  function update(frame) {
    const dt = clamp(frame.dt || 0, 0, 0.05), aim = frame.aim, hover = U.uHover.value;
    now += dt; U.uTime.value = now;
    const onIce = aimAtIce(frame.camera.position, aim);
    if (onIce) {
      const f = hover.w < 0.05 ? 1 : 1 - Math.exp(-dt * 14);
      hover.x += (hit.x - hover.x) * f; hover.y += (hit.y - 0.12 - hover.y) * f; hover.z += (hit.z - hover.z) * f;
    }
    hover.w += ((onIce ? 1 : 0) - hover.w) * (1 - Math.exp(-dt * 9));

    if (frame.pressed) {
      lastTouch = now;
      Object.assign(grip, { on: !onIce, ice: onIce, ax: aim.x, ay: aim.y, px: planet.x, py: planet.y, moved: 0, hx: hit.x, hz: hit.z });
      if (onIce) strike(hit.x, hit.z); else tugSky(aim.x, aim.y);
    }
    if (zonePlay && frame.released && frame.cast && grip.ice && !grip.on && frame.age < 0.45) callPod(grip.hx, grip.hz);
    if (frame.down) {
      lastTouch = now; grip.moved = Math.max(grip.moved, Math.hypot(aim.x - grip.ax, aim.y - grip.ay));
      if (grip.moved > 0.14 && !grip.on) { grip.on = true; grip.px = planet.x; grip.py = planet.y; }
      if (!grip.on && onIce && frame.age > 0.28) lean(dt);
    } else if (grip.on) { grip.on = false; grip.left = now; }

    updatePlanet(dt, aim, now - grip.left > (U.uEcl.value > 0.5 ? 16 : 9));
    if (now - lastTouch > 32 && now - lastAuto > 44 && freeCount < 9) { lastAuto = now; crack(Math.sin(now * 1.7), -0.2, rnd(-2, 1), -10); }

    carry = Math.min(carry + dt, 0.06);
    while (carry >= 1 / 90) { carry -= 1 / 90; stepPlates(1 / 90); }
    updateIce(dt); updateChips(dt); updateLife(dt); updateSeed(dt);
    ventDebt += dt * 5;
    while (ventDebt > 1) { ventDebt--; const x = rnd(-6, 6), z = rnd(-16, -4.5); fieldAt(x, z); flake(x, groundY(x, z) + rnd(0.8, 3.4), z, rnd(-0.08, 0.08), 0, 0, rnd(0.005, 0.010), 0.07); }
    if (flakesDirty) { flakesDirty = false; flakes.data.iA.needsUpdate = flakes.data.iB.needsUpdate = flakes.data.iC.needsUpdate = true; }
    decals.data.iA.needsUpdate = decals.data.iB.needsUpdate = true;

    if (!onIce || grip.on) return undefined;
    return beam.set(hit.x, -EYE * CA + CA * hit.y - SA * hit.z, 8 - EYE * SA + SA * hit.y + CA * hit.z);
  }
  return { update };
}
