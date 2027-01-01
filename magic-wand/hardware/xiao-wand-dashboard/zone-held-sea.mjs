import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// The Held Sea.
// One law runs this bay: the sea goes where you keep it. Every column of water across the bay
// carries a front, a height and a curl, each with its own momentum. Holding only pulls on them and
// letting go only stops pulling, so the wall always falls from exactly the shape it had.
// The whole world is built in a level "bay space" and tipped slightly towards the viewer, which puts
// the horizon in the header strip and still leaves room below for the bare seabed. — Claude Opus 5.6

const TAU = Math.PI * 2;
const PITCH = 0.08;
const SEA = -1.7;
const REST = 2.05;
const REACH = 7.85;
const TALL = 4.9;
const COLS = 31;
const COL_X = -9;
const COL_STEP = 0.6;
const GATE_X = -0.2;
const GATE_Z = -5;
const GATE_R = 1.2;
const SUN = new T.Vector3(-0.4, 0.33, -0.86).normalize();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const vec4s = count => Array.from({ length: count }, () => new T.Vector4());

// The plain shape of the shore, before sand bars, pools and channels. The sea shader uses the same
// formula so that a sheet of water can run up the beach without ever reading the sand mesh. — Claude Opus 5.6
function bedBase(x, z) {
  const off = 1.62 + 0.22 * Math.sin(x * 0.62 + 0.6) + 0.12 * Math.sin(x * 1.37 + 2.1) - z;
  return off < 0 ? SEA - off * 0.135 : SEA - 0.62 * (1 - Math.exp(-off * 0.218));
}

function crestWave(phase) { return Math.exp(1.25 * (Math.sin(phase) - 1)) * 2 - 0.82; }

function seaWaves(x, z, t) {
  const sets = 1 + 0.35 * Math.sin(x * 0.13 - z * 0.09 - t * 0.2);
  return sets * (
    crestWave(x * 0.21 + z * 1.02 - t * 1.25 + 0.6 * Math.sin(x * 0.23 + t * 0.11)) * 0.105
    + crestWave(-x * 0.55 + z * 1.9 - t * 1.72) * 0.055
    + crestWave(x * 1.1 + z * 2.9 - t * 2.16) * 0.028
    + crestWave(-x * 2.1 + z * 4.3 - t * 2.68) * 0.013);
}

// ---------------------------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------------------------

const COMMON = `
#define SEA (-1.7)
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uSun;
uniform sampler2D uNoise;
uniform sampler2D uRip;
uniform vec4 uCol[31];
float bedBase(float x,float z){
  float off=1.62+.22*sin(x*.62+.6)+.12*sin(x*1.37+2.1)-z;
  return off<0.?SEA-off*.135:SEA-.62*(1.-exp(-off*.218));
}
vec4 colAt(float x){
  float f=clamp((x+9.)/.6,0.,30.);
  float i=min(floor(f),29.);
  float t=f-i,u=1.-t;
  int a=int(i);
  return (u*u*u*uCol[max(a-1,0)]+(3.*t*t*t-6.*t*t+4.)*uCol[a]
    +(3.*u*u*u-6.*u*u+4.)*uCol[a+1]+t*t*t*uCol[min(a+2,30)])/6.;
}
`;

// One continuous sea. The row number p runs 0 to 1 from the water's edge to the crest, then on to the
// horizon. In calm water those rows lie spread over the shallows. As the water is drawn up they gather
// into the wall, the way the water itself would, so there is never a seam to hide. — Claude Opus 5.6
const SEA_SHAPE = `
uniform vec4 uSwell[6];
uniform vec4 uTongue;
uniform float uLean;
float gWave;
float gSwell;
float gTongue;
float crestWave(float ph){return exp(1.25*(sin(ph)-1.))*2.-.82;}
float seaWaves(vec2 p,float t){
  float sets=1.+.35*sin(p.x*.13-p.y*.09-t*.2);
  return sets*(crestWave(p.x*.21+p.y*1.02-t*1.25+.6*sin(p.x*.23+t*.11))*.105
    +crestWave(-p.x*.55+p.y*1.9-t*1.72)*.055
    +crestWave(p.x*1.1+p.y*2.9-t*2.16)*.028
    +crestWave(-p.x*2.1+p.y*4.3-t*2.68)*.013);
}
float behindCrest(float p){
  float b=max(p-1.,0.),b2=b*b;
  return b*5.+37.*b*b2+180.*b2*b2*b2*b2;
}
vec3 seaSurface(float x,float p,out vec4 c,out float q){
  float A=clamp(p,0.,1.);
  float B=behindCrest(p);
  x*=max(1.,(14.5+B)*.0647);
  c=colAt(x);
  float H=max(c.y,-.3);
  q=1.-exp(-.9*max(H,0.));
  float ia=1.-A,A3=A*A*A,A6=A3*A3;
  float calm=6.5*A+B;
  float held=(.55+.13*H)*(1.-ia*ia*ia)+.5*A6+B;
  float away=smoothstep(14.,30.,B);
  float z=mix(c.x,2.05,away)-mix(calm,held,q);
  float bed=bedBase(x,z);
  float shoal=smoothstep(.06,.75,A);
  float near=1.-smoothstep(0.,6.,B);
  gWave=seaWaves(vec2(x,z),uTime)*shoal*mix(1.,.35,q*near)*(1.+.3*away)*(1.-smoothstep(50.,150.,B));
  float y=SEA+H*sin(1.5708*A)*exp(-pow(B/(3.6+.25*max(H,0.))+.0001,1.6))+gWave;
  gSwell=0.;
  float z0=z;
  for(int i=0;i<6;i++){
    vec4 s=uSwell[i];
    if(s.z>.001){
      float dx=(x-s.x)/3.4,dz=(z0-s.y)/s.w;
      float e=s.z*exp(-dx*dx-dz*dz)*smoothstep(.02,.28,A);
      gSwell+=e; y+=e; z+=e*.6;
    }
  }
  // Letting go throws the crest forward over its own foot, and the lip dips as it goes.
  z+=c.z*A3*exp(-B*.9);
  y-=max(c.z,0.)*.28*A6*A3*exp(-B*1.6);
  // Slow vertical folds keep the standing water looking held rather than frozen.
  float face=q*A*(1.-smoothstep(0.,3.,B));
  z+=face*(.11*sin(x*1.55+1.8*sin(y*.7-uTime*.5))+.045*sin(x*3.7-y*1.6+uTime*.9));
  x+=uLean*.14*q*(y-SEA)*near;
  y=mix(bed-.16,max(y,bed+.05),smoothstep(0.,.13,A));
  gTongue=0.;
  if(uTongue.z>.001){
    vec2 r=(vec2(x,y)-uTongue.xy)/uTongue.w;
    float sm=clamp(1.-dot(r,r),0.,1.);
    float shape=sm*sm*(3.-2.*sm)*(1.-smoothstep(0.,.5,B));
    float push=uTongue.z*shape;
    gTongue=smoothstep(.05,.8,push);
    z+=push;
    y-=.05*push*push;
    x+=(x-uTongue.x)*.07*push;
    y=max(y,bedBase(x,z)+.05+.10*sm*step(.001,push));
  }
  return vec3(x,y,z);
}
`;

// Light is shared by everything, because the held water is a filter as well as an object: whatever
// stands in front of the wall is lit by daylight that has come through it. — Claude Opus 5.6
const LIGHT = `
vec3 finish(vec3 c){
  c=max(c,vec3(0.));
  vec3 k=max(c-vec3(.62),vec3(0.));
  return min(c,vec3(.62))+.38*(1.-exp(-k/.38));
}
float sunGap(vec2 p){
  float g=texture2D(uNoise,p*.021+vec2(uTime*.0021,.37)).r;
  return mix(.34,1.15,smoothstep(.40,.62,g));
}
vec3 wallGlow(float y,float H){
  float f=clamp((y-SEA)/max(H,.15),.015,.995);
  float through=(3.6+.25*max(H,0.))*pow(-log(f),.625);
  return vec3(1.12,1.18,1.0)*exp(-through*vec3(1.05,.275,.41));
}
float behindWall(vec3 p,float F,float H,out float yh){
  yh=p.y+.384*(p.z-F);
  return smoothstep(.35,1.5,H)*(1.-smoothstep(SEA+H-.35,SEA+H+.25,yh))*smoothstep(F-.6,F-.05,p.z);
}
vec3 sunAt(vec3 p,float F,float H){
  float yh;
  float held=behindWall(p,F,H,yh);
  return mix(vec3(1.30,1.22,1.03)*sunGap(p.xz),wallGlow(yh,H)*1.55,held);
}
vec3 skyCol(vec3 d,float fine){
  float h=max(d.y,0.);
  vec3 c=mix(vec3(.60,.68,.67),vec3(.17,.235,.262),1.-exp(-h*6.));
  vec2 u=d.xz/(h+.085)*.052+vec2(uTime*.0011,-uTime*.0006);
  float a=texture2D(uNoise,u).r;
  float n=a*.66+texture2D(uNoise,u*2.9+.31).r*.34;
  if(fine>.5) n+=(texture2D(uNoise,u*8.3+.17).r-.5)*.16+(texture2D(uNoise,u*21.+.71).r-.5)*.06;
  float bank=smoothstep(.40,.68,n);
  float lee=texture2D(uNoise,u+uSun.xz*.035).r;
  float rim=clamp(.5+(a-lee)*3.2+(n-a)*1.4*fine,0.,1.);
  vec3 cloud=mix(vec3(.085,.125,.145),vec3(.74,.80,.79),rim*rim*(1.-bank*.45));
  c=mix(c,cloud,bank*.86);
  float s=max(dot(d,uSun),0.);
  return c+vec3(1.,.95,.80)*(pow(s,90.)*1.1+pow(s,14.)*.26)*(1.-bank*.62);
}
vec3 haze(vec3 c,float dist){
  return mix(c,vec3(.47,.55,.55),(1.-exp(-max(dist-12.,0.)*.0125))*.88);
}
vec3 drown(vec3 c,vec3 p,float F,float H){
  float d=max(F-.7-p.z,0.);
  float inside=smoothstep(.5,1.5,H)*(1.-smoothstep(SEA+H-.3,SEA+H,p.y))*smoothstep(0.,.5,d)*(1.-smoothstep(4.5,8.,d));
  return mix(c,mix(c*vec3(.25,.62,.5),wallGlow(p.y,H)*.72,1.-exp(-d*.3)),inside);
}
`;

const SEA_VERTEX = COMMON + SEA_SHAPE + `
varying vec3 vP;
varying vec3 vN;
varying vec4 vW;
varying vec4 vC;
varying vec2 vF;
void main(){
  vec4 c,cu;
  float q,qu;
  float p=position.y;
  vec3 b=seaSurface(position.x+.02,p,cu,qu);
  vec3 d=seaSurface(position.x,p+.004,cu,qu);
  vec3 a=seaSurface(position.x,p,c,q);
  vP=a;
  vN=normalize(cross(b-a,d-a));
  float A=clamp(p,0.,1.),B=behindCrest(p),H=c.y,rear=max(c.x-a.z,0.);
  vW=vec4(A,B,H,q);
  vC=c;
  float foam=(1.-smoothstep(.012,.07+.09*c.w,A))*(.46+.25*c.w);
  foam+=c.w*.62*exp(-rear*.42)*(1.-smoothstep(3.,9.,B));
  foam+=smoothstep(.1,.9,c.z)*exp(-(p-1.)*(p-1.)*60.)*.85;
  foam+=smoothstep(.3,1.6,c.z)*A*exp(-B)*.22;
  foam+=q*smoothstep(.93,1.,A)*exp(-B*1.3)*.42*smoothstep(1.,2.5,H);
  foam+=q*(1.-smoothstep(0.,.10,A))*.35;
  foam+=smoothstep(.20,.42,gSwell)*.62;
  foam+=smoothstep(.15,.30,gWave)*.30;
  vF=vec2(foam*(1.-.85*gTongue),gTongue);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(a,1.);
  gl_Position.z=min(gl_Position.z,gl_Position.w*.99995);
}
`;

// The far side of the held water, seen from inside. This is where the daylight comes in: bright where
// the wall is thin near its crest, bottle green where it is thick. — Claude Opus 5.6
const SEA_BACK = COMMON + LIGHT + `
varying vec3 vP;
varying vec3 vN;
varying vec4 vW;
varying vec4 vC;
varying vec2 vF;
void main(){
  float through=max(vC.x-.9-vP.z,0.);
  vec2 m=vec2(vP.x,vP.y-vP.z*.35);
  float w1=texture2D(uNoise,m*vec2(.21,.13)+vec2(uTime*.006,-uTime*.011)).g;
  float w2=texture2D(uNoise,m*vec2(.27,.17)+vec2(-uTime*.008,-uTime*.007)+.4).g;
  float net=smoothstep(.45,.95,sqrt(max(w1*w2,0.)));
  float shaft=texture2D(uNoise,vec2(vP.x*.11+vP.y*.05+uTime*.003,.23)).r;
  vec3 c=vec3(1.12,1.18,1.0)*exp(-through*vec3(1.05,.275,.41))*(.62+.62*shaft);
  c*=1.+net*1.5*exp(-through*.28);
  c+=vec3(.002,.026,.022);
  c*=mix(vec3(1.),vec3(.26,.66,.54),vF.y);
  gl_FragColor=vec4(finish(c),1.);
  #include <colorspace_fragment>
}
`;

const SEA_FRONT = COMMON + LIGHT + `
uniform vec4 uGust[8];
uniform vec4 uRing[4];
uniform vec3 uRock[7];
uniform vec4 uThing[5];
varying vec3 vP;
varying vec3 vN;
varying vec4 vW;
varying vec4 vC;
varying vec2 vF;
void main(){
  vec3 toEye=uEye-vP;
  float dist=length(toEye);
  vec3 V=toEye/dist;
  vec3 N=normalize(vN);
  float B=vW.y,H=vW.z,q=vW.w;
  // Height minus depth grows steadily offshore and also up the wall, so one coordinate carries the
  // ripples from flat water onto standing water without a join.
  vec2 m=vec2(vP.x,vP.y-vP.z);
  float wall=q*smoothstep(.12,.62,N.z)*(1.-smoothstep(.2,2.,B));

  float gust=0.;
  for(int i=0;i<8;i++){
    vec4 g=uGust[i];
    if(g.z>.004){ vec2 o=(m-g.xy)/vec2(g.w*1.5,g.w*.8); gust+=g.z*exp(-dot(o,o)); }
  }
  float streak=texture2D(uNoise,m*vec2(.31,.95)+uTime*vec2(.05,.16)).r;
  gust=clamp(gust,0.,1.2)*smoothstep(.22,.62,streak);

  vec2 s1=texture2D(uRip,m*vec2(.115,.15)+uTime*vec2(.006,.022)).rg-.5;
  vec2 s2=texture2D(uRip,m*vec2(.37,.43)+uTime*vec2(-.017,.047)).rg-.5;
  vec4 s3=texture2D(uRip,m*vec2(1.13,1.27)+uTime*vec2(.05,.12));
  vec2 slope=(s1*.50+s2*.42+(s3.rg-.5)*(.24+1.15*gust))*mix(1.,.55,wall)*mix(1.,.22,vF.y);
  for(int i=0;i<4;i++){
    vec4 r=uRing[i];
    if(r.w>.004){
      vec2 o=m-r.xy;
      float l=length(o)+.0001,w=l-r.z*1.5;
      slope+=o/l*cos(w*11.)*exp(-w*w*3.)*r.w*.55;
    }
  }
  vec3 Tm=normalize(cross(N,vec3(1.,0.,0.)));
  vec3 W=normalize(N-vec3(1.,0.,0.)*slope.x-Tm*slope.y);

  float nv=max(dot(W,V),.03);
  float fresnel=.02+.88*pow(1.-nv,5.);
  vec3 R=reflect(-V,W);
  R.y=abs(R.y)+.015;
  R=normalize(R);
  vec3 sky=skyCol(R,0.);
  float gap=sunGap(vP.xz);

  float lift=clamp((vP.y-SEA)*1.6+.28,0.,1.5);
  float toSun=pow(clamp(dot(-V,uSun),0.,1.),4.);
  vec3 body=mix(vec3(.004,.034,.030),vec3(.012,.115,.088),clamp(lift*.55+(1.-W.y)*.5,0.,1.));
  body+=vec3(.05,.42,.27)*toSun*lift*gap*(.16+.84*(1.-clamp(W.y,0.,1.)));
  body*=mix(.72,1.08,gap)*(1.-.34*min(gust,1.));
  vec3 glow=wallGlow(vP.y,H);
  body=mix(body,glow*(.70+.9*dot(slope,vec2(.4,1.)))+vec3(0.,.018,.014),wall);
  vec3 col=mix(body,sky,fresnel);

  float s=max(dot(R,uSun),0.);
  float glint=min(pow(s,240.)*5.*gap+pow(s,26.)*.16*gap,1.6);
  glint+=smoothstep(.66,.84,s3.b)*gust*.55*(1.-smoothstep(16.,34.,dist));
  col+=vec3(1.,.97,.88)*glint;

  // Foam is a lace of joined threads with round holes. More foam closes the holes; it never turns to mist.
  float cover=vF.x;
  float level=(1.-wall)*(1.-vF.y);
  for(int i=0;i<7;i++) cover+=exp(-max(length(vP.xz-uRock[i].xy)-uRock[i].z,0.)*3.4)*.52*level;
  for(int i=0;i<5;i++) cover+=exp(-max(length(vP.xz-uThing[i].xy)-uThing[i].z,0.)*7.)*.34*level;
  vec2 carried=vec2(m.x,m.y+vC.x*(1.-smoothstep(4.,12.,B)))+s1*.35;
  float l1=texture2D(uNoise,carried*.40+uTime*vec2(.003,.006)).g;
  float l2=texture2D(uNoise,carried*1.12+uTime*vec2(-.006,.011)+.37).g;
  float patches=texture2D(uNoise,carried*.17+.6).r;
  float lace=max(l1,l2*.88)*.72+patches*.40;
  float soft=fwidth(lace)*.8+.02;
  float foam=smoothstep(1.-cover-soft,1.-cover+soft,lace)*smoothstep(.03,.10,cover);
  foam*=1.-smoothstep(45.,90.,dist);
  vec3 white=vec3(.80,.87,.85)*(.60+.42*gap)*(.80+.24*clamp(W.y*.5+W.z*.3+.4,0.,1.));
  white=mix(white,white*vec3(.72,.98,.88)+glow*.22,wall);
  col=mix(col,white,foam);

  float depth=max(vP.y-bedBase(vP.x,vP.z),0.);
  float clear=1.-exp(-depth/(max(V.y,0.)+.12)*1.25);
  float alpha=mix(clear,.40,wall);
  alpha=mix(alpha,.52,vF.y);
  alpha=max(alpha,max(fresnel*.9,min(glint,1.)));
  alpha=mix(alpha,.97,foam);
  gl_FragColor=vec4(finish(haze(col,dist)),clamp(alpha,0.,1.));
  #include <colorspace_fragment>
}
`;

const SKY_VERTEX = `
varying vec3 vD;
void main(){
  vD=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

const SKY_FRAGMENT = COMMON + LIGHT + `
varying vec3 vD;
void main(){
  vec3 d=normalize(vD);
  float h=max(d.y,0.);
  vec3 c=skyCol(d,1.);
  // Rain hanging under the farther banks, and a few long shafts leaning out of the bright break.
  float rain=smoothstep(.52,.74,texture2D(uNoise,vec2(d.x*.62+h*.30+uTime*.0008,.31)).r);
  float threads=texture2D(uNoise,vec2(d.x*7.+h*3.4,h*.35+.2)).r;
  c=mix(c,c*vec3(.50,.56,.58)*(.86+.28*threads),rain*(1.-smoothstep(.015,.14,h))*.75);
  vec2 off=d.xy-uSun.xy;
  float ray=texture2D(uNoise,vec2(atan(off.x,-off.y+.001)*.33+uTime*.0009,.71)).r;
  c+=vec3(1.,.96,.84)*smoothstep(.50,.78,ray)*exp(-length(off)*3.4)*.30*(1.-rain*.6);
  gl_FragColor=vec4(finish(c),1.);
  #include <colorspace_fragment>
}
`;

const BED_VERTEX = COMMON + `
uniform float uWet[31];
attribute vec4 aLive;
attribute vec4 aSoil;
varying vec3 vP;
varying vec3 vN;
varying vec4 vS;
varying vec4 vC;
varying vec2 vLive;
void main(){
  vP=vec3(position.x,aLive.x,position.z);
  vN=vec3(aLive.z,1.,aLive.w);
  vS=aSoil;
  vC=colAt(vP.x);
  float f=clamp((vP.x+9.)/.6,0.,29.999);
  int i=int(f);
  vLive=vec2(aLive.y,mix(uWet[i],uWet[i+1],fract(f)));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}
`;

const BED_FRAGMENT = COMMON + LIGHT + `
uniform vec4 uThing[5];
uniform vec4 uGate;
varying vec3 vP;
varying vec3 vN;
varying vec4 vS;
varying vec4 vC;
varying vec2 vLive;
void main(){
  vec3 toEye=uEye-vP;
  float dist=length(toEye);
  vec3 V=toEye/dist;
  float F=vC.x,H=vC.y;
  vec4 n1=texture2D(uNoise,vP.xz*.34);
  vec4 n2=texture2D(uNoise,vP.xz*1.25+n1.r*.06);
  float rock=smoothstep(.35,.65,vS.y+(n2.r-.5)*.5);
  float wet=1.-smoothstep(vLive.y-.25,vLive.y+.12+n1.r*.2,vP.z);
  float under=smoothstep(-.03,.10,F-vP.z);

  float edge=vS.x+(n2.r-.5)*.07;
  float pw=fwidth(vS.x)+.012;
  float pool=smoothstep(-pw,pw,edge);
  float channel=smoothstep(.022,.070,vLive.x)*(1.-rock);

  float ph=vP.z*38.+vP.x*4.+n1.r*16.;
  float marks=(1.-rock)*(1.-pool)*(1.-channel*.8)*smoothstep(.38,.60,texture2D(uNoise,vP.xz*.09+.3).r)
    *(1.-smoothstep(.7,2.4,fwidth(ph)));
  vec3 N=normalize(normalize(vN)+vec3((n2.r-.5)*.7*rock,0.,cos(ph)*.30*marks+(n2.b-.5)*.6*rock));

  vec3 dry=vec3(.47,.42,.335)*(.80+.40*n2.r);
  vec3 alb=mix(dry,dry*vec3(.36,.37,.36),wet);
  vec3 reef=mix(vec3(.050,.058,.056),vec3(.060,.110,.050),smoothstep(.42,.66,n1.r));
  reef=mix(reef,vec3(.30,.10,.13),smoothstep(.62,.72,n2.a)*(1.-smoothstep(.22,.34,n2.b))*.6);
  alb=mix(alb,reef*(.7+.7*n2.r),rock);
  // Shells and small stones: one possible pebble in every noise cell, each with its own colour.
  float fw=fwidth(n2.b)+.015;
  float peb=step(.70,n2.a)*(1.-smoothstep(.15-fw,.15+fw,n2.b))*(1.-rock)*(1.-smoothstep(13.,19.,dist));
  float kind=fract(n2.a*17.);
  vec3 stone=kind<.4?vec3(.60,.58,.52):kind<.75?vec3(.09,.11,.12):vec3(.40,.19,.16);
  alb=mix(alb,stone*mix(1.,.62,wet),peb);
  alb*=mix(.62,1.,vS.z);

  float shade=1.,contact=1.;
  vec2 lee=normalize(-uSun.xz);
  for(int i=0;i<5;i++){
    vec4 o=uThing[i];
    vec2 to=vP.xz-o.xy;
    float along=dot(to,lee),across=dot(to,vec2(-lee.y,lee.x)),r=o.z;
    float lift=exp(-o.w*3.);
    shade*=1.-.78*lift*exp(-across*across/(r*r*.75))*smoothstep(-r,r*.2,along)*(1.-smoothstep(r,r*3.4,along));
    contact*=1.-.62*lift*exp(-dot(to,to)/(r*r*.9));
  }
  // The gate throws its own broken circle across the sand.
  if(uGate.z>.02&&vP.z>uGate.y){
    float t=(vP.z-uGate.y)/-uSun.z;
    vec2 g=vP.xy+uSun.xy*t-vec2(uGate.x,uGate.w);
    float l=length(g)+.0001;
    float open=smoothstep(.93,.965,dot(g/l,vec2(.75,.66)));
    shade*=1.-.72*uGate.z*(1.-open)*(1.-smoothstep(.10,.20+.05*t,abs(l-1.2)));
  }

  vec3 sun=sunAt(vP,F,H);
  float yh;
  float held=behindWall(vP,F,H,yh);
  float facing=max(dot(N,uSun),0.)*1.6+.10;
  vec3 ambient=vec3(.34,.41,.40)*(.6+.4*N.y)*mix(1.,.55,held);
  // Light bent by the wall, or by shallow water, lands as a moving net.
  float k1=texture2D(uNoise,vP.xz*vec2(.46,.25)+uTime*vec2(.013,-.021)).g;
  float k2=texture2D(uNoise,vP.xz*vec2(.52,.29)+uTime*vec2(-.017,-.014)+.43).g;
  float net=smoothstep(.50,.95,sqrt(max(k1*k2,0.)));
  vec3 c=alb*contact*(ambient+sun*shade*(facing+net*(under*.7+held*1.15)*(1.-pool)));

  // Wet sand is a mirror for the wall. The reflected ray is followed to the standing water itself.
  float still=max(pool,channel*.85);
  vec2 rip=texture2D(uRip,vP.xz*.9+uTime*vec2(.02,.09)).rg-.5;
  vec3 Nw=normalize(mix(N,vec3(0.,1.,0.),.55+.45*still)+vec3(rip.x,0.,rip.y)*mix(.05,.14,still));
  vec3 R=reflect(-V,Nw);
  R.y=abs(R.y)+.012;
  R=normalize(R);
  vec3 env=skyCol(R,0.)*.92;
  float t=(vP.z-F)/max(-R.z,.05);
  float hy=vP.y+R.y*t;
  float hit=smoothstep(.2,1.,H)*(1.-smoothstep(SEA+H-.25,SEA+H+.1,hy))*smoothstep(F-.1,F+.1,vP.z);
  env=mix(env,wallGlow(hy,H)*1.05,hit);
  float fres=.03+.92*pow(1.-clamp(dot(Nw,V),0.,1.),5.);
  float film=wet*(1.-under)*mix((.35+.65*smoothstep(.36,.60,n1.r))*(1.-rock*.55),1.,still)*(1.-peb*.5);
  c=mix(c,c*vec3(.30,.66,.60)+vec3(.002,.020,.018)*sun.g,pool*.85);
  c=mix(c,c*.62,channel*wet*.7);
  c+=vec3(.75,.85,.80)*(1.-smoothstep(0.,pw*2.4,abs(edge)))*.10*(1.-under);
  c=mix(c,env,clamp(fres*film,0.,1.));

  float over=max(SEA-vP.y,0.)+max(H,0.)*smoothstep(0.,1.2,F-vP.z);
  c*=mix(vec3(1.),exp(-over*vec3(1.7,.42,.62)),under);
  gl_FragColor=vec4(finish(haze(c,dist)),1.);
  #include <colorspace_fragment>
}
`;

const SOLID_VERTEX = COMMON + `
uniform mat4 uUnroot;
attribute vec3 aTint;
varying vec3 vP;
varying vec3 vN;
varying vec3 vO;
varying vec3 vNo;
varying vec3 vTint;
varying vec4 vC;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=(uUnroot*w).xyz;
  vN=mat3(uUnroot)*(mat3(modelMatrix)*normal);
  vO=position;
  vNo=normal;
  vTint=aTint;
  vC=colAt(vP.x);
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;

const SOLID_FRAGMENT = COMMON + LIGHT + `
uniform vec4 uSkin;
varying vec3 vP;
varying vec3 vN;
varying vec3 vO;
varying vec3 vNo;
varying vec3 vTint;
varying vec4 vC;
vec3 roughen(vec3 N,vec3 p,float h){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec3 r1=cross(dy,N),r2=cross(N,dx);
  float det=dot(dx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(abs(det)*N-g+N*1e-9);
}
vec4 around(vec3 o,vec3 w){
  return texture2D(uNoise,o.zy)*w.x+texture2D(uNoise,o.xz)*w.y+texture2D(uNoise,o.xy)*w.z;
}
void main(){
  vec3 toEye=uEye-vP;
  float dist=length(toEye);
  vec3 V=toEye/dist;
  float grain=uSkin.x;
  vec3 w=pow(abs(normalize(vNo))+.0001,vec3(4.));
  w/=w.x+w.y+w.z;
  vec4 a=around(vO*uSkin.y,w);
  vec4 b=around(vO*uSkin.y*3.7+.21,w);
  float rough=(a.r*.62+b.r*.26-a.g*a.g*.10)*grain;
  vec3 N=roughen(normalize(vN),vP,rough*.20/uSkin.y*.5);
  float wet=1.-smoothstep(SEA+.30,SEA+.72,vP.y+(a.r-.5)*.4);
  vec3 alb=vTint*mix(1.,.55+.62*a.r+.36*b.r,min(grain,1.));
  alb*=1.-.45*grain*smoothstep(.86,1.,a.g)*smoothstep(.4,.6,b.r);
  // Life marks the tide line on every rock: weed below, a pale crust of barnacles just above.
  float line=vP.y+(a.r-.5)*.5;
  float weed=uSkin.w*smoothstep(SEA-.7,SEA-.1,line)*(1.-smoothstep(SEA+.10,SEA+.34,line))*smoothstep(.35,.6,b.r+N.y*.2);
  alb=mix(alb,vec3(.028,.070,.026)*(.6+b.r),weed*.85);
  float crust=uSkin.w*smoothstep(SEA+.16,SEA+.30,line)*(1.-smoothstep(SEA+.48,SEA+.66,line));
  alb=mix(alb,vec3(.42,.44,.40),crust*(1.-smoothstep(.20,.30,b.b))*step(.35,b.a)*.75);
  alb*=mix(1.,.60,wet*min(grain,1.));
  vec3 sun=sunAt(vP,vC.x,vC.y);
  float ground=mix(.35,1.,smoothstep(-.7,.5,N.y));
  vec3 ambient=mix(vec3(.045,.085,.075),vec3(.40,.47,.47),N.y*.5+.5)*ground;
  float nv=clamp(dot(N,V),0.,1.);
  vec3 c=alb*(ambient+sun*(max(dot(N,uSun),0.)*1.35+.05));
  float sheen=(uSkin.z+(1.-uSkin.z)*wet*.8);
  vec3 R=reflect(-V,N);
  vec3 env=skyCol(normalize(vec3(R.x,abs(R.y)+.02,R.z)),0.);
  c=mix(c,env,(.02+.55*pow(1.-nv,4.))*sheen*ground);
  c+=sun*pow(max(dot(R,uSun),0.),46.)*.55*sheen;
  c+=sun*pow(1.-nv,3.5)*max(dot(-V,uSun),0.)*.16;
  c=drown(c,vP,vC.x,vC.y);
  gl_FragColor=vec4(finish(haze(c,dist)),1.);
  #include <colorspace_fragment>
}
`;

// Fish and the long-finned animals live in the wall's own coordinates: how far along the bay, what
// fraction of the height, and how deep behind the face. When the wall leans, folds or falls they go
// with it, and any that are level with the gate ride out inside the tongue. — Claude Opus 5.6
const SWIM_VERTEX = COMMON + SEA_SHAPE + `
uniform vec4 uGait;
attribute vec4 aExtra;
attribute vec4 iSwim;
attribute vec4 iForm;
varying vec3 vP;
varying vec3 vN;
varying vec4 vC;
varying vec3 vBody;
void main(){
  vec4 c;
  float q;
  float A=asin(clamp(iSwim.y,.04,.97))/1.5708;
  vec3 s=seaSurface(iSwim.x,A,c,q);
  vec3 p=position;
  float t=max(.5-p.x,0.);
  float ph=iForm.y;
  p.y+=sin(ph-t*uGait.z)*uGait.x*t;
  p.z+=sin(ph-t*uGait.z)*uGait.y*t;
  p.y+=sin(ph*.8-aExtra.x*2.6+aExtra.y)*uGait.w*aExtra.x;
  p.z+=cos(ph*.8-aExtra.x*2.0+aExtra.y)*uGait.w*.45*aExtra.x*aExtra.z;
  p*=iForm.x;
  vec3 n=normal;
  float cp=cos(iForm.z),sp=sin(iForm.z);
  p.xy=vec2(p.x*cp-p.y*sp,p.x*sp+p.y*cp);
  n.xy=vec2(n.x*cp-n.y*sp,n.x*sp+n.y*cp);
  float cy=cos(iSwim.w),sy=sin(iSwim.w);
  p.xz=vec2(p.x*cy-p.z*sy,p.x*sy+p.z*cy);
  n.xz=vec2(n.x*cy-n.z*sy,n.x*sy+n.z*cy);
  vP=s+vec3(0.,-(.10+iForm.x*.14)*(1.-q),-iSwim.z)+p;
  vN=n;
  vC=c;
  vBody=vec3(position.y,iForm.w,iSwim.z-p.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}
`;

const SWIM_FRAGMENT = COMMON + LIGHT + `
uniform vec4 uHide;
varying vec3 vP;
varying vec3 vN;
varying vec4 vC;
varying vec3 vBody;
void main(){
  vec3 N=normalize(vN);
  if(!gl_FrontFacing) N=-N;
  vec3 V=normalize(uEye-vP);
  float back=smoothstep(-.03,.05,vBody.x);
  vec3 hide=mix(vec3(.62,.74,.70),uHide.rgb,clamp(back+uHide.w,0.,1.))*mix(.7,1.25,vBody.y);
  vec3 lit=wallGlow(vP.y+.5,vC.y)*.55+vec3(.10,.17,.16);
  vec3 c=hide*lit*(.45+.55*N.y*.5+.35*max(N.z,0.));
  float flash=pow(max(dot(reflect(-V,N),normalize(vec3(.25,.55,.8))),0.),14.);
  c+=vec3(.55,.80,.72)*flash*(1.-uHide.w)*.9;
  c+=wallGlow(vP.y,vC.y)*pow(1.-abs(dot(N,V)),2.5)*.5;
  c=mix(c,wallGlow(vP.y,vC.y)*.85,1.-exp(-max(vBody.z,0.)*.34));
  gl_FragColor=vec4(finish(c),1.);
  #include <colorspace_fragment>
}
`;

const LIFE_FRAGMENT = COMMON + LIGHT + `
varying vec3 vP;
varying vec3 vN;
varying vec3 vTint;
varying vec4 vC;
void main(){
  vec3 N=normalize(vN);
  if(!gl_FrontFacing) N=-N;
  vec3 toEye=uEye-vP;
  float dist=length(toEye);
  vec3 V=toEye/dist;
  vec3 sun=sunAt(vP,vC.x,vC.y);
  vec3 ambient=mix(vec3(.10,.14,.13),vec3(.46,.53,.52),N.y*.5+.5);
  float nv=abs(dot(N,V));
  float wrap=max((dot(N,uSun)+.45)/1.45,0.);
  vec3 c=vTint*(ambient+sun*wrap*1.15);
  c+=vTint*sun*pow(1.-nv,2.)*.55;
  c+=sun*pow(max(dot(reflect(-V,N),uSun),0.),30.)*.40;
  c=drown(c,vP,vC.x,vC.y);
  gl_FragColor=vec4(finish(haze(c,dist)),1.);
  #include <colorspace_fragment>
}
`;

const LIFE_HEAD = COMMON + `
attribute vec3 aTint;
attribute vec4 aExtra;
attribute vec4 iPlace;
attribute vec4 iState;
attribute vec3 iTint;
varying vec3 vP;
varying vec3 vN;
varying vec3 vTint;
varying vec4 vC;
void settle(vec3 p,vec3 n,float yaw){
  float c=cos(yaw),s=sin(yaw);
  vP=iPlace.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);
  vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
  vTint=aTint*iTint;
  vC=colAt(vP.x);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}
`;

const CORAL_VERTEX = LIFE_HEAD + `
void main(){
  float open=iState.x;
  vec3 p=position;
  p.xz*=mix(.26,1.,open);
  p.y*=mix(.10,1.,open);
  p.x+=sin(uTime*.9+iPlace.x*3.+p.y*6.)*.05*p.y;
  settle(p*iState.y,normal,iPlace.w);
}
`;

const FEATHER_VERTEX = LIFE_HEAD + `
void main(){
  float open=iState.x;
  vec3 p=position,n=normal;
  if(aExtra.z>=0.){
    float t=aExtra.z,bend=mix(.03,1.15,open);
    vec2 a=aExtra.xy;
    float r=.026+.20*sin(bend*t)*mix(.35,1.,open)+sin(uTime*1.5+a.x*3.+a.y*2.+t*3.+iPlace.x)*.016*t*open;
    float y=.10+.20*t*cos(bend*t)*mix(.25,1.,open);
    p=vec3(a.x*r,y,a.y*r)+vec3(-a.y,0.,a.x)*aExtra.w*.014*(1.-t*.65);
    n=normalize(vec3(a.x*.5,.8,a.y*.5));
  }
  p.y*=mix(.35,1.,open);
  settle(p*iState.y,n,iPlace.w);
}
`;

const WALKER_VERTEX = LIFE_HEAD + `
void main(){
  vec3 p=position;
  float g=iState.x+aExtra.y;
  p.y+=max(0.,sin(g))*.050*aExtra.x*iState.w;
  p.z+=cos(g)*.050*aExtra.x*iState.w;
  p.y+=(1.-aExtra.x)*(.012*sin(iState.x*2.)*iState.w);
  p.xz*=mix(1.-.35*aExtra.x,1.,iState.y);
  p.y-=(1.-iState.y)*.24;
  settle(p*iState.z,normal,iPlace.w);
}
`;

const BIRD_VERTEX = LIFE_HEAD + `
void main(){
  vec3 p=position,n=normal;
  float s=aExtra.x;
  float beat=sin(iState.x-s*.8)*iState.w+.16;
  p.y+=beat*pow(s,1.25)*.52;
  float c=cos(iState.y),k=sin(iState.y);
  p.xy=vec2(p.x*c-p.y*k,p.x*k+p.y*c);
  settle(p*iState.z,n,iPlace.w);
}
`;

const FLECK_VERTEX = COMMON + `
attribute vec4 iPlace;
attribute vec3 iVel;
varying vec3 vN;
varying vec3 vP;
void main(){
  float speed=length(iVel);
  vec3 d=speed>.01?iVel/speed:vec3(0.,1.,0.);
  vec3 side=normalize(cross(d,abs(d.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.)));
  vec3 up=cross(side,d);
  vec3 p=d*position.y*(1.+min(speed*.32,2.))+side*position.x+up*position.z;
  vP=iPlace.xyz+p*iPlace.w;
  vN=normalize(d*normal.y+side*normal.x+up*normal.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}
`;

const FLECK_FRAGMENT = COMMON + LIGHT + `
varying vec3 vN;
varying vec3 vP;
void main(){
  vec3 N=normalize(vN);
  vec3 c=vec3(.78,.86,.84)*(.62+.38*(N.y*.5+.5)+.30*max(dot(N,uSun),0.));
  gl_FragColor=vec4(finish(haze(c,length(uEye-vP))),1.);
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------------------------
// Procedural material and geometry
// ---------------------------------------------------------------------------------------------

function makeNoise(random) {
  const value = new Float32Array(512), perm = new Uint16Array(512);
  for (let i = 0; i < 512; i++) { value[i] = random(); perm[i] = i; }
  for (let i = 511; i > 0; i--) { const j = Math.floor(random() * (i + 1)), k = perm[i]; perm[i] = perm[j]; perm[j] = k; }
  const at = (x, y, z) => value[perm[(perm[(perm[x & 511] + y) & 511] + z) & 511]];
  const ease = t => t * t * (3 - 2 * t);
  return {
    solid(x, y, z) {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = ease(x - X), v = ease(y - Y), w = ease(z - Z);
      const plane = k => mix(mix(at(X, Y, k), at(X + 1, Y, k), u), mix(at(X, Y + 1, k), at(X + 1, Y + 1, k), u), v);
      return mix(plane(Z), plane(Z + 1), w);
    },
    tiled(x, y, period, salt) {
      const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y);
      const x0 = X % period, x1 = (X + 1) % period, y0 = Y % period, y1 = (Y + 1) % period;
      return mix(mix(at(x0, y0, salt), at(x1, y0, salt), u), mix(at(x0, y1, salt), at(x1, y1, salt), u), v);
    },
  };
}

// Two small tiles made once on entry. The first holds cloud noise, cell edges for foam lace, distance
// to the cell centre and a random number per cell. The second holds water slopes. — Claude Opus 5.6
function bakeTextures(noise, random) {
  const N = 256, cells = 12, soft = new Float32Array(N * N);
  let low = 9, high = -9;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0, gain = 0.5;
    for (let o = 0, period = 4; o < 6; o++, period *= 2, gain *= 0.5) sum += gain * noise.tiled(x / N * period, y / N * period, period, o * 7);
    soft[y * N + x] = sum; low = Math.min(low, sum); high = Math.max(high, sum);
  }
  const px = [], py = [], id = [];
  for (let i = 0; i < cells * cells; i++) { px.push(0.12 + random() * 0.76); py.push(0.12 + random() * 0.76); id.push(random()); }
  const noiseData = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * cells, v = y / N * cells, cx = Math.floor(u), cy = Math.floor(v);
    let near = 9, next = 9, who = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((cy + j + cells) % cells) * cells + (cx + i + cells) % cells;
      const ex = cx + i + px[k] - u, ey = cy + j + py[k] - v, d = Math.sqrt(ex * ex + ey * ey);
      if (d < near) { next = near; near = d; who = k; } else if (d < next) next = d;
    }
    const at = (y * N + x) * 4;
    noiseData[at] = (soft[y * N + x] - low) / (high - low) * 255;
    noiseData[at + 1] = (1 - clamp((next - near) * 1.7, 0, 1)) * 255;
    noiseData[at + 2] = clamp(near, 0, 1) * 255;
    noiseData[at + 3] = id[who] * 255;
  }
  const trains = [];
  for (let i = 0; i < 15; i++) {
    const ky = 2 + Math.floor(random() * 13), kx = Math.round((random() * 1.9 - 1) * ky), k = Math.hypot(kx, ky);
    trains.push({ kx, ky, phase: random() * TAU, sx: kx / k, sy: ky / k, weight: 1 / Math.pow(k, 0.35) });
  }
  const slopes = new Float32Array(N * N * 2);
  let peak = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sx = 0, sy = 0;
    for (const w of trains) {
      const c = Math.cos((w.kx * x + w.ky * y) / N * TAU + w.phase) * w.weight;
      sx += c * w.sx; sy += c * w.sy;
    }
    const at = (y * N + x) * 2;
    slopes[at] = sx; slopes[at + 1] = sy; peak = Math.max(peak, Math.abs(sx), Math.abs(sy));
  }
  const ripData = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    ripData[i * 4] = 127.5 + slopes[i * 2] / peak * 127;
    ripData[i * 4 + 1] = 127.5 + slopes[i * 2 + 1] / peak * 127;
    ripData[i * 4 + 2] = noise.tiled((i % N) / N * 64, Math.floor(i / N) / N * 64, 64, 91) * 255;
    ripData[i * 4 + 3] = 255;
  }
  const finish = data => {
    const t = new T.DataTexture(data, N, N, T.RGBAFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  return { noise: finish(noiseData), ripples: finish(ripData) };
}

// A small modelling bench. Everything solid here is lofted from rings, then given smooth normals, so
// nothing reads as a stock primitive. Closed lofts work out their own outward side. — Claude Opus 5.6
function makeShape() {
  const pos = [], tint = [], extra = [], index = [];
  const shape = {
    loft(rows, segs, point, colour, { closed = true, extraAt = null } = {}) {
      const base = pos.length / 3, across = closed ? segs : segs + 1, from = index.length;
      for (let i = 0; i <= rows; i++) for (let j = 0; j < across; j++) {
        const u = i / rows, v = j / segs, p = point(u, v, i, j);
        const c = typeof colour === 'function' ? colour(u, v, p) : colour, e = extraAt ? extraAt(u, v, p) : [0, 0, 0, 0];
        pos.push(p[0], p[1], p[2]); tint.push(c[0], c[1], c[2]); extra.push(e[0], e[1], e[2], e[3]);
      }
      for (let i = 0; i < rows; i++) for (let j = 0; j < segs; j++) {
        const a = base + i * across + j, b = base + i * across + (j + 1) % across;
        index.push(a, b, a + across, b, b + across, a + across);
      }
      if (closed) shape.faceOut(base, from);
    },
    faceOut(base, from) {
      let mx = 0, my = 0, mz = 0, volume = 0;
      const count = pos.length / 3 - base;
      for (let i = base; i < pos.length / 3; i++) { mx += pos[i * 3] / count; my += pos[i * 3 + 1] / count; mz += pos[i * 3 + 2] / count; }
      for (let i = from; i < index.length; i += 3) {
        const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
        const ax = pos[a] - mx, ay = pos[a + 1] - my, az = pos[a + 2] - mz, bx = pos[b] - mx, by = pos[b + 1] - my, bz = pos[b + 2] - mz;
        const cx = pos[c] - mx, cy = pos[c + 1] - my, cz = pos[c + 2] - mz;
        volume += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
      }
      if (volume < 0) for (let i = from; i < index.length; i += 3) { const k = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = k; }
    },
    ball(rows, segs, place, colour, extraAt = null) {
      shape.loft(rows, segs, (u, v) => {
        const a = clamp(u * Math.PI, 0.003, Math.PI - 0.003), b = v * TAU, s = Math.sin(a);
        return place(s * Math.cos(b), Math.cos(a), s * Math.sin(b));
      }, colour, { extraAt });
    },
    tube(path, radius, segs, colour, extraAt = null) {
      const n = path.length - 1, end = path[n], start = path[0];
      const steep = Math.abs(end[1] - start[1]) > 0.75 * Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
      const ref = steep ? [1, 0, 0] : [0, 1, 0];
      const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const frames = path.map((_, i) => {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(n, i + 1)];
        const t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = unit(cross(t, ref));
        return [s, cross(t, s)];
      });
      shape.loft(n, segs, (u, v, i) => {
        const [s, k] = frames[i], a = v * TAU, r = radius(u), c = Math.cos(a) * r, d = Math.sin(a) * r, o = path[i];
        return [o[0] + s[0] * c + k[0] * d, o[1] + s[1] * c + k[1] * d, o[2] + s[2] * c + k[2] * d];
      }, colour, { extraAt });
    },
    build(Kind = T.BufferGeometry) {
      const g = new Kind();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('aTint', new T.Float32BufferAttribute(tint, 3));
      g.setAttribute('aExtra', new T.Float32BufferAttribute(extra, 4));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    },
  };
  return shape;
}

const boxy = (w, m) => Math.sign(w) * Math.pow(Math.abs(w), m);

function addRock(shape, noise, at, size, seed, rows, segs, tone = 1) {
  shape.ball(rows, segs, (x, y, z) => {
    const l = Math.hypot(boxy(x, 0.72), boxy(y, 0.72), boxy(z, 0.72));
    const a = noise.solid(x * 1.5 + seed, y * 1.5 + 9, z * 1.5 + seed), b = noise.solid(x * 3.6 + seed, y * 3.6, z * 3.6 + 4), c = noise.solid(x * 8.5, y * 8.5 + seed, z * 8.5);
    const crag = 1 - Math.abs(2 * a - 1), beds = 0.035 * Math.sin(y * 17 + a * 7 + x * 2.4);
    const r = 0.66 + 0.40 * crag + 0.20 * (b - 0.5) + 0.09 * (c - 0.5) + beds;
    return [at[0] + boxy(x, 0.72) / l * r * size[0], at[1] + boxy(y, 0.72) / l * r * size[1], at[2] + boxy(z, 0.72) / l * r * size[2]];
  }, (u, v, p) => {
    const n = noise.solid(p[0] * 1.3 + seed, p[1] * 2.6, p[2] * 1.3), k = (0.65 + 0.8 * n) * tone;
    return [0.082 * k, 0.098 * k, 0.102 * k];
  });
}

// The makers' mark: a stone ring with one gap, cut from fitted blocks. — Claude Opus 5.6
function addOpenRing(shape, noise, cy, radius, tube, deep, rows, segs, gapAt, gapHalf, colour) {
  shape.loft(rows + 2, segs, (u, v, i) => {
    const k = clamp((i - 1) / rows, 0, 1), cap = i === 0 || i === rows + 2 ? 0.02 : 1;
    const a = gapAt + gapHalf + k * (TAU - gapHalf * 2), b = v * TAU;
    const block = k * 13, seam = Math.abs(block - Math.round(block));
    const cut = 1 - 0.13 * Math.exp(-seam * seam * 900) * (k > 0.02 && k < 0.98 ? 1 : 0);
    const wear = 1 + 0.12 * (noise.solid(Math.cos(a) * 4 + 20, Math.sin(a) * 4 + 20, b) - 0.5);
    const groove = 1 - 0.10 * Math.exp(-Math.pow(Math.sin(b) - 0.98, 2) * 60);
    const r = radius + boxy(Math.cos(b), 0.6) * tube * cap * cut * wear;
    return [Math.cos(a) * r, cy + Math.sin(a) * r, boxy(Math.sin(b), 0.6) * deep * cap * cut * wear * groove];
  }, colour);
}

function boulderGeometry(noise, r, seed) {
  const shape = makeShape(), ax = 0.5, ay = 0.7, az = 0.51;
  shape.ball(18, 26, (x, y, z) => {
    const n = 0.86 + 0.24 * noise.solid(x * 1.4 + seed, y * 1.4 + 5, z * 1.4) + 0.06 * noise.solid(x * 4, y * 4 + seed, z * 4);
    return [x * n * r * 1.06, y * n * r * 0.94, z * n * r];
  }, (u, v, p) => {
    const d = (p[0] * ax + p[1] * ay + p[2] * az) / r + 0.16 * (noise.solid(p[0] * 5 / r + seed, p[1] * 5 / r + 5, p[2] * 5 / r + 5) - 0.5);
    const vein = 1 - smooth(0.03, 0.085, Math.abs(d - 0.22)) + 0.7 * (1 - smooth(0.01, 0.045, Math.abs(d + 0.37)));
    return [mix(0.12, 0.62, clamp(vein, 0, 1)), mix(0.145, 0.64, clamp(vein, 0, 1)), mix(0.15, 0.60, clamp(vein, 0, 1))];
  });
  return shape.build();
}

function boatGeometry() {
  const shape = makeShape();
  shape.loft(26, 24, (u, v, i, j) => {
    const x = u * 2 - 1, beam = 0.235 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 2.5)), 0.72);
    const sheer = 0.115 + 0.115 * x * x, keel = -0.12 + 0.15 * Math.pow(Math.abs(x), 3.4), outer = j <= 12;
    const a = Math.PI * (outer ? j / 12 : clamp((24 - j) / 12, 0, 1)), s = Math.sin(a);
    if (outer) return [x * 0.52 * (1 + 0.05 * (1 - s) * Math.abs(x)), sheer - (sheer - keel) * Math.pow(Math.max(s, 0), 0.62) + 0.006 * Math.cos(a * 14), beam * Math.cos(a)];
    return [x * 0.5, sheer + 0.012 - (sheer + 0.012 - Math.max(0.012, keel + 0.03)) * Math.pow(Math.max(s, 0), 0.5), Math.max(beam - 0.024, 0) * Math.cos(a)];
  }, (u, v, p) => {
    if (v > 0.51 && v < 0.99) return [0.25, 0.155, 0.085];
    const top = 0.115 + 0.115 * Math.pow(u * 2 - 1, 2) - p[1];
    return top < 0.045 ? [0.34, 0.055, 0.04] : p[1] < -0.015 ? [0.05, 0.055, 0.055] : [0.66, 0.68, 0.63];
  });
  for (const x of [-0.2, 0.12]) shape.ball(6, 14, (a, b, c) => [x + boxy(a, 0.4) * 0.045, 0.085 + boxy(b, 0.5) * 0.012, boxy(c, 0.4) * 0.20], [0.33, 0.21, 0.12]);
  shape.tube([[-0.42, 0.11, 0.05], [-0.1, 0.125, 0.09], [0.25, 0.13, 0.11], [0.58, 0.17, 0.15]], u => (u > 0.8 ? 0.026 : 0.011), 6, [0.44, 0.32, 0.19]);
  return shape.build();
}

function buoyGeometry() {
  const shape = makeShape();
  const profile = [[0.004, -0.23], [0.10, -0.225], [0.165, -0.17], [0.195, -0.08], [0.20, 0.0], [0.17, 0.055], [0.10, 0.10], [0.066, 0.17], [0.048, 0.25], [0.040, 0.31], [0.062, 0.325], [0.066, 0.36], [0.040, 0.385], [0.003, 0.39]];
  shape.loft(profile.length - 1, 22, (u, v, i) => { const a = v * TAU, [r, y] = profile[i]; return [Math.cos(a) * r, y, Math.sin(a) * r]; },
    (u, v, p) => (p[1] > 0.3 ? [0.55, 0.57, 0.53] : p[1] > 0.06 && p[1] < 0.2 ? [0.62, 0.63, 0.58] : p[1] < -0.1 ? [0.07, 0.09, 0.08] : [0.46, 0.075, 0.05]));
  shape.loft(20, 6, (u, v) => {
    const a = u * TAU, b = v * TAU, r = 0.205 + Math.cos(b) * 0.014;
    return [Math.cos(a) * r, -0.01 + Math.sin(b) * 0.014, Math.sin(a) * r];
  }, [0.24, 0.20, 0.14]);
  return shape.build();
}

function coralGeometry(random) {
  const shape = makeShape();
  const grow = (from, dir, len, rad, level) => {
    const bend = [(random() - 0.5) * 0.05, 0.01, (random() - 0.5) * 0.05];
    const mid = from.map((v, i) => v + dir[i] * len * 0.5 + bend[i]), end = from.map((v, i) => v + dir[i] * len);
    shape.tube([from, mid, end], u => rad * (level === 2 && u === 1 ? 0.45 : 1 - 0.28 * u), 5, (u, v, p) => { const k = 0.48 + 0.9 * p[1] + (level === 2 && u === 1 ? 0.35 : 0); return [k, k, k]; });
    if (level === 2) return;
    const kids = level ? 2 : 4, turn = random() * TAU;
    for (let k = 0; k < kids; k++) {
      const a = turn + k / kids * TAU + (random() - 0.5) * 0.6, out = 0.62 + random() * 0.3;
      const d = [dir[0] * 0.5 + Math.cos(a) * out, 0.85, dir[2] * 0.5 + Math.sin(a) * out], l = Math.hypot(d[0], d[1], d[2]);
      grow(end, d.map(v => v / l), len * (0.72 + random() * 0.25), rad * 0.74, level + 1);
    }
  };
  grow([0, -0.03, 0], [0, 1, 0], 0.12, 0.031, 0);
  return shape.build(T.InstancedBufferGeometry);
}

function featherGeometry() {
  const shape = makeShape();
  shape.loft(4, 8, (u, v) => { const a = v * TAU, r = 0.040 - 0.010 * Math.sin(u * 3); return [Math.cos(a) * r, -0.03 + u * 0.14, Math.sin(a) * r]; }, [0.42, 0.38, 0.36], { extraAt: () => [0, 0, -1, 0] });
  for (let k = 0; k < 15; k++) {
    const a = k / 15 * TAU, lengthen = k % 2 ? 1 : 0.82;
    shape.loft(4, 1, (u, v) => [Math.cos(a) * 0.03 + u * 0.1, 0.1 + u * 0.1, Math.sin(a) * 0.03 + v * 0.01], u => { const s = 0.7 + 0.6 * u; return [s, s, s]; },
      { closed: false, extraAt: (u, v) => [Math.cos(a), Math.sin(a), u * lengthen, v * 2 - 1] });
  }
  return shape.build(T.InstancedBufferGeometry);
}

function walkerGeometry() {
  const shape = makeShape();
  shape.ball(8, 14, (x, y, z) => {
    const ridge = 1 + 0.07 * Math.cos(Math.atan2(z, x) * 8) * Math.max(y, 0);
    return [x * 0.080 * ridge, 0.075 + (y > 0 ? y * 0.085 : y * 0.025), z * 0.105 * ridge];
  }, (u, v, p) => { const band = 0.72 + 0.42 * Math.sin(p[1] * 95); return p[1] < 0.07 ? [0.5, 0.42, 0.36] : [band, band * 0.9, band * 0.84]; });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const f = k - 1, phase = k * 2.1 + (side > 0 ? Math.PI : 0);
      shape.tube([[side * 0.05, 0.07, f * 0.06], [side * 0.115, 0.135, f * 0.095], [side * 0.165, 0.075, f * 0.130], [side * 0.195, 0, f * 0.150]], u => 0.0135 * (1 - 0.68 * u), 5, [0.62, 0.42, 0.36], u => [u, phase, side, 0]);
    }
    shape.tube([[side * 0.024, 0.11, 0.080], [side * 0.030, 0.165, 0.105], [side * 0.036, 0.205, 0.112]], () => 0.0065, 4, [0.62, 0.42, 0.36]);
    shape.ball(4, 7, (x, y, z) => [side * 0.036 + x * 0.015, 0.212 + y * 0.015, 0.113 + z * 0.015], [0.03, 0.035, 0.04]);
  }
  return shape.build(T.InstancedBufferGeometry);
}

function fishGeometry() {
  const shape = makeShape();
  shape.loft(6, 6, (u, v) => {
    const a = v * TAU, r = 0.004 + 0.135 * Math.pow(Math.sin(Math.PI * clamp(u * 0.92 + 0.03, 0, 1)), 0.85);
    return [0.5 - u * 0.82, Math.sin(a) * r, Math.cos(a) * r * 0.42];
  }, [1, 1, 1]);
  shape.loft(1, 2, (u, v) => (u < 0.5 ? [-0.29, (v - 0.5) * 0.05, 0] : [v === 0.5 ? -0.40 : -0.54, (v - 0.5) * 0.32, 0]), [1, 1, 1], { closed: false });
  shape.loft(2, 1, (u, v) => [0.12 - u * 0.30, 0.11 - u * 0.02 + v * 0.09 * Math.sin(Math.PI * (0.25 + u * 0.7)), 0], [1, 1, 1], { closed: false });
  return shape.build(T.InstancedBufferGeometry);
}

function longfinGeometry() {
  const shape = makeShape();
  shape.loft(28, 12, (u, v) => {
    const a = v * TAU, r = 0.004 + 0.088 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0.001, 0.999), 0.60)), 0.9);
    return [0.5 - u * 1.18, Math.sin(a) * r * 1.05 + 0.03 * Math.sin(u * 3), Math.cos(a) * r * 0.78];
  }, [1, 1, 1]);
  const veil = (rows, line, width, phase, side) => shape.loft(rows, 2, (u, v) => {
    const p = line(u), w = width(u) * (v - 0.35);
    return [p[0] - w, p[1] - w * 0.22, p[2]];
  }, [1, 1, 1], { closed: false, extraAt: u => [u, phase, side, 0] });
  for (const side of [-1, 1]) {
    veil(12, u => [0.23 - 0.46 * Math.pow(u, 1.35), -0.03 - 0.46 * u + 0.13 * u * u, side * (0.045 + 0.13 * u)], u => 0.125 * Math.pow(1 - u, 0.75) * (0.7 + u) + 0.008, 0, side);
    veil(9, u => [-0.12 - 0.34 * u, -0.05 - 0.25 * u, side * (0.035 + 0.08 * u)], u => 0.070 * Math.pow(1 - u, 0.8) + 0.006, 1.1, side);
    veil(12, u => [-0.56 - 0.62 * u, side * (0.02 + 0.20 * u - 0.05 * u * u), 0], u => 0.075 * Math.pow(1 - u, 0.6) + 0.008, 2.0 + side * 0.5, 0.4);
  }
  veil(11, u => [0.16 - 0.62 * u, 0.09 + 0.30 * u - 0.13 * u * u, 0], u => 0.10 * Math.pow(1 - u, 0.7) + 0.007, 0.6, 0.6);
  return shape.build(T.InstancedBufferGeometry);
}

function birdGeometry() {
  const shape = makeShape(), white = [0.86, 0.89, 0.88], grey = [0.40, 0.45, 0.47];
  shape.loft(8, 7, (u, v) => { const a = v * TAU, r = 0.003 + 0.055 * Math.pow(Math.sin(Math.PI * clamp(u * 0.94 + 0.03, 0, 1)), 0.8); return [Math.cos(a) * r, Math.sin(a) * r * 0.85, 0.24 - u * 0.5]; }, white);
  for (const side of [-1, 1]) shape.loft(10, 2, (u, v) => {
    const chord = 0.15 * Math.pow(1 - u, 0.55) + 0.012;
    return [side * (0.03 + u * 0.72), 0.02 + 0.02 * Math.sin(v * Math.PI), 0.10 + 0.13 * Math.sin(u * 2.2) - 0.26 * u * u - v * chord];
  }, u => (u > 0.82 ? [0.05, 0.06, 0.07] : u > 0.3 ? grey : white), { closed: false, extraAt: u => [u, 0, side, 0] });
  return shape.build(T.InstancedBufferGeometry);
}

// ---------------------------------------------------------------------------------------------
// The place
// ---------------------------------------------------------------------------------------------

export function create({ scene, random, glow, zonePlay = true }) {
  const noise = makeNoise(random), baked = bakeTextures(noise, random);
  scene.background = new T.Color(0x9fb0ae);
  const root = new T.Group();
  root.rotation.x = PITCH;
  root.position.set(0, 8 * Math.sin(PITCH), 8 - 8 * Math.cos(PITCH));
  scene.add(root);
  root.updateMatrixWorld(true);
  const unroot = root.matrixWorld.clone().invert();

  const gateBed = bedBase(GATE_X, GATE_Z), gateCentre = gateBed + 0.42 + 1.3;
  const shared = {
    uTime: { value: 0 }, uEye: { value: new T.Vector3(0, 0, 8) }, uSun: { value: SUN },
    uNoise: { value: baked.noise }, uRip: { value: baked.ripples }, uUnroot: { value: unroot },
    uCol: { value: vec4s(COLS) }, uWet: { value: new Float32Array(COLS).fill(REST + 0.35) },
    uSwell: { value: vec4s(6) }, uTongue: { value: new T.Vector4(GATE_X, gateCentre, 0, 0.94) }, uLean: { value: 0 },
    uGust: { value: vec4s(8) }, uRing: { value: vec4s(4) }, uThing: { value: vec4s(5) },
    uRock: { value: [[-2.95, 2.45, 0.88], [2.95, 2.6, 0.9], [-4.1, -0.6, 0.62], [4.3, -1.6, 0.72], [-3.2, -7.6, 0.45], [-7, -17, 0.9], [7.2, -12, 0.9]].map(v => new T.Vector3(v[0], v[1], v[2])) },
    uGate: { value: new T.Vector4(GATE_X, GATE_Z, 0, gateCentre) },
  };
  const material = (vertexShader, fragmentShader, own = {}, options = {}) => new T.ShaderMaterial({ uniforms: { ...shared, ...own }, vertexShader, fragmentShader, ...options });
  const place = (geometry, skin, parent = root) => { const m = new T.Mesh(geometry, skin); m.frustumCulled = false; parent.add(m); return m; };

  // ---- Sky -----------------------------------------------------------------------------------
  const sky = place(new T.SphereGeometry(45, 32, 18), material(SKY_VERTEX, SKY_FRAGMENT, {}, { side: T.BackSide, depthTest: false, depthWrite: false }));
  sky.position.set(0, 0, 8);
  sky.renderOrder = -10;

  // ---- The one sea mesh ----------------------------------------------------------------------
  // Rows are listed from the horizon inwards, so overlapping waves blend from back to front. The far
  // surface of the wall uses the same points at half density. — Claude Opus 5.6
  {
    const nx = 169, rows = 147, crest = 84, points = new Float32Array(nx * rows * 3);
    for (let i = 0; i < rows; i++) for (let j = 0; j < nx; j++) {
      const t = j / (nx - 1) * 2 - 1, a = Math.abs(t), at = (i * nx + j) * 3;
      points[at] = Math.sign(t) * (a < 0.76 ? a / 0.76 * 6.2 : 6.2 + (a - 0.76) / 0.24 * 12.4);
      points[at + 1] = i <= crest ? i / crest : 1 + (i - crest) / (rows - 1 - crest);
    }
    const attribute = new T.BufferAttribute(points, 3);
    const weave = step => {
      const index = [];
      for (let i = rows - 1 - step; i >= 0; i -= step) for (let j = 0; j < nx - 1; j += step) {
        const a = i * nx + j, b = a + step, c = a + step * nx;
        index.push(a, b, c, b, c + step, c);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', attribute);
      g.setIndex(index);
      return g;
    };
    place(weave(2), material(SEA_VERTEX, SEA_BACK, {}, { side: T.BackSide })).renderOrder = 1;
    place(weave(1), material(SEA_VERTEX, SEA_FRONT, {}, { transparent: true, depthWrite: true })).renderOrder = 5;
  }

  // ---- The seabed ----------------------------------------------------------------------------
  // The sand is a real height grid. Channels and grooves are cut into it on the CPU, so they are still
  // there the next time the sea is lifted. Its columns fan out with distance to keep the detail even
  // on screen. — Claude Opus 5.6
  const POOLS = [[-2.35, -1.0, 0.66, 0.42], [-0.72, -0.15, 0.44, 0.27], [1.5, -0.6, 0.52, 0.34], [2.25, -3.0, 0.7, 0.5], [-3.2, -3.5, 0.74, 0.58]];
  const NX = 140, NZ = 124, NEAR = 0.8, SPAN = Math.log(40), total = NX * NZ;
  const bedX = new Float32Array(total), bedZ = new Float32Array(total), bedY = new Float32Array(total), cut = new Float32Array(total), firm = new Float32Array(total);
  const live = new Float32Array(total * 4), soil = new Float32Array(total * 4), flatBed = new Float32Array(total * 3);
  for (let i = 0; i < NZ; i++) {
    const d = NEAR * Math.exp(i / (NZ - 1) * SPAN);
    for (let j = 0; j < NX; j++) {
      const k = i * NX + j, t = j / (NX - 1) * 2 - 1, a = Math.abs(t);
      const x = Math.sign(t) * (a < 0.8 ? a / 0.8 * 0.55 : 0.55 + (a - 0.8) / 0.2 * 0.65) * d, z = 8 - d;
      const gateClear = smooth(1.5, 2.2, Math.hypot(x - GATE_X, z - GATE_Z - 1.25));
      const bars = 0.6 * (noise.solid(x * 0.8 + 40, 3, z * 0.8 + 40) - 0.5) * 0.16 + 0.022 * Math.sin(z * 1.7 + x * 0.5 + 3 * noise.solid(x * 0.4 + 9, 1, z * 0.4 + 9));
      let y = bedBase(x, z) + bars * gateClear, pool = -9;
      const side = Math.abs(x) + 1.1 * (noise.solid(x * 0.9 + 60, 7, z * 0.9 + 60) - 0.5);
      let rock = smooth(3.5, 4.7, side) * (1 - smooth(1.4, 3.4, z));
      y += rock * 0.34 * noise.solid(x * 1.7 + 11, 2, z * 1.7 + 30);
      for (const [px, pz, rx, rz] of POOLS) {
        const e = 1 - Math.hypot((x - px) / rx, (z - pz) / rz) + 0.42 * (noise.solid(x * 2.4 + 70, 5, z * 2.4 + 70) - 0.5);
        if (e > pool) pool = e;
        const rim = Math.exp(-Math.pow(e + 0.2, 2) * 9);
        rock = Math.max(rock, rim * 0.95 * gateClear);
        y += rim * 0.075 * noise.solid(x * 4 + 3, 8, z * 4 + 3);
        if (e > 0) y = mix(y, bedBase(px, pz) - 0.015, smooth(0, 0.14, e));
      }
      bedX[k] = x; bedZ[k] = z; bedY[k] = y; firm[k] = Math.max(rock, smooth(-0.1, 0.1, pool));
      flatBed[k * 3] = x; flatBed[k * 3 + 1] = y; flatBed[k * 3 + 2] = z;
      soil[k * 4] = pool; soil[k * 4 + 1] = rock; soil[k * 4 + 2] = clamp(0.6 + 0.8 * noise.solid(x * 1.1 + 5, 4, z * 1.1 + 5), 0, 1);
    }
  }
  const liveAttribute = new T.BufferAttribute(live, 4).setUsage(T.DynamicDrawUsage);
  {
    const index = [], g = new T.BufferGeometry();
    for (let i = 0; i < NZ - 1; i++) for (let j = 0; j < NX - 1; j++) { const a = i * NX + j; index.push(a, a + 1, a + NX, a + 1, a + NX + 1, a + NX); }
    g.setAttribute('position', new T.BufferAttribute(flatBed, 3));
    g.setAttribute('aLive', liveAttribute);
    g.setAttribute('aSoil', new T.BufferAttribute(soil, 4));
    g.setIndex(index);
    place(g, material(BED_VERTEX, BED_FRAGMENT));
  }
  let bedDirty = true, bedWait = 0;

  function refreshBed() {
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) {
      const k = i * NX + j, l = j ? k - 1 : k, r = j < NX - 1 ? k + 1 : k, n = i ? k - NX : k, f = i < NZ - 1 ? k + NX : k;
      const sx = ((bedY[r] - cut[r]) - (bedY[l] - cut[l])) / (bedX[r] - bedX[l]);
      const sz = ((bedY[f] - cut[f]) - (bedY[n] - cut[n]) - sx * (bedX[f] - bedX[n])) / (bedZ[f] - bedZ[n]);
      live[k * 4] = bedY[k] - cut[k]; live[k * 4 + 1] = cut[k]; live[k * 4 + 2] = -sx; live[k * 4 + 3] = -sz;
    }
    liveAttribute.needsUpdate = true;
  }

  const gridRow = z => clamp(Math.log(Math.max(8 - z, NEAR) / NEAR) / SPAN, 0, 1) * (NZ - 1);
  function gridCol(x, d) {
    const u = x / d, a = Math.abs(u), t = a < 0.55 ? a / 0.55 * 0.8 : 0.8 + (a - 0.55) / 0.65 * 0.2;
    return (clamp(Math.sign(u) * t, -1, 1) * 0.5 + 0.5) * (NX - 1);
  }
  function bedAt(x, z) {
    const r = gridRow(z), c = gridCol(x, Math.max(8 - z, NEAR)), i = Math.min(NZ - 2, Math.floor(r)), j = Math.min(NX - 2, Math.floor(c));
    const k = i * NX + j, u = c - j, v = r - i, h = n => bedY[n] - cut[n];
    return mix(mix(h(k), h(k + 1), u), mix(h(k + NX), h(k + NX + 1), u), v);
  }
  function carve(x, z, radius, depth) {
    const i0 = Math.max(0, Math.floor(gridRow(z + radius))), i1 = Math.min(NZ - 1, Math.ceil(gridRow(z - radius)));
    for (let i = i0; i <= i1; i++) {
      const d = NEAR * Math.exp(i / (NZ - 1) * SPAN);
      const j0 = Math.max(0, Math.floor(gridCol(x - radius, d))), j1 = Math.min(NX - 1, Math.ceil(gridCol(x + radius, d)));
      for (let j = j0; j <= j1; j++) {
        const k = i * NX + j, dx = (bedX[k] - x) / radius, dz = (bedZ[k] - z) / (radius * 1.5), e = 1 - dx * dx - dz * dz;
        if (e <= 0) continue;
        const deep = depth * Math.min(1, e * 1.5) * (1 - firm[k]);
        if (deep > cut[k]) { cut[k] = deep; bedDirty = true; }
      }
    }
  }

  // ---- Rocks, cliffs and the pillar ----------------------------------------------------------
  const solid = (grain, scale, gloss, weed) => material(SOLID_VERTEX, SOLID_FRAGMENT, { uSkin: { value: new T.Vector4(grain, scale, gloss, weed) } });
  const stoneSkin = solid(1, 0.42, 0.10, 1), paint = solid(0.35, 1.6, 0.30, 0), carved = solid(0.8, 0.9, 0.12, 0.55);
  {
    const near = makeShape();
    addRock(near, noise, [-2.95, -1.78, 2.6], [1.1, 1.08, 0.82], 3, 34, 48);
    addRock(near, noise, [2.98, -1.82, 2.8], [1.05, 0.86, 0.78], 17, 30, 42);
    addRock(near, noise, [-2.05, -1.66, 3.85], [0.62, 0.42, 0.44], 29, 18, 26);
    addRock(near, noise, [1.8, -1.66, 4.2], [0.52, 0.32, 0.38], 31, 16, 24);
    addRock(near, noise, [-4.15, -2.05, -0.6], [0.88, 1.12, 0.72], 41, 22, 30);
    addRock(near, noise, [4.35, -2.1, -1.6], [0.98, 1.42, 0.82], 53, 22, 30);
    addRock(near, noise, [-8.4, -2, -5.8], [2.9, 5.2, 2.4], 67, 28, 34, 0.9);
    addRock(near, noise, [8.9, -2, -6.4], [2.9, 6.2, 2.6], 71, 28, 34, 0.9);
    // Small worn stones ring every pool, so the seabed has edges for its animals to live against.
    for (const [px, pz, rx, rz] of POOLS) for (let i = 0; i < 5; i++) {
      const a = (i + random() * 0.7) / 5 * TAU, x = px + Math.cos(a) * rx * 1.18, z = pz + Math.sin(a) * rz * 1.22, s = 0.07 + random() * 0.10;
      if (Math.hypot(x - GATE_X, z - GATE_Z - 1.25) > 1.5) addRock(near, noise, [x, bedAt(x, z) + s * 0.25, z], [s * 1.35, s, s * 1.1], i * 7 + px, 7, 10, 1.5);
    }
    place(near.build(), stoneSkin);
    const far = makeShape();
    addRock(far, noise, [-7, -1.9, -17], [1.1, 2.5, 0.95], 83, 18, 24);
    addRock(far, noise, [7.2, -1.9, -12], [0.95, 1.7, 0.85], 89, 16, 22);
    addRock(far, noise, [-20, -2.2, -27], [9, 5.6, 4.5], 97, 20, 30, 0.8);
    addRock(far, noise, [25, -2.2, -36], [12, 7.4, 6], 103, 20, 30, 0.8);
    place(far.build(), stoneSkin);
    const pillar = makeShape(), pale = (u, v, p) => { const k = 0.8 + 0.4 * noise.solid(p[0] * 3 + 9, p[1] * 2 + 9, p[2] * 3 + 9); return [0.31 * k, 0.34 * k, 0.32 * k]; };
    pillar.loft(44, 30, (u, v) => {
      const a = v * TAU, y = -2.6 + Math.min(u * 1.04, 1) * 3.15, close = u > 0.965 ? (1 - u) / 0.035 : 1;
      const flute = 1 - 0.09 * Math.pow(Math.abs(Math.cos(a * 5)), 5), band = 1 + 0.10 * Math.exp(-Math.pow((y - 0.35) * 9, 2)) + 0.10 * Math.exp(-Math.pow((y + 0.95) * 9, 2));
      const worn = 1 - 0.16 * Math.exp(-Math.pow((y - SEA) * 2.2, 2)) + 0.10 * (noise.solid(Math.cos(a) * 2 + 5, y * 2 + 9, Math.sin(a) * 2 + 5) - 0.5);
      const r = (0.36 - 0.05 * u) * flute * band * worn * Math.max(close, 0.01);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, pale);
    addOpenRing(pillar, noise, 0.98, 0.36, 0.085, 0.10, 44, 10, 0.72, 0.36, pale);
    const mesh = place(pillar.build(), carved);
    mesh.position.set(-3.2, 0, -7.6);
    mesh.rotation.set(0.02, 0.18, 0.055);
  }

  // ---- The gate and its stair ----------------------------------------------------------------
  // From this low viewpoint a drowned gate could never be seen under the sea, so the makers balanced it
  // against the sea's weight. It lies in the sand as a broken circle, and only rises when the water has
  // been held away for a long time. — Claude Opus 5.6
  const gate = { mesh: null, steps: [], g: 0, v: 0, bare: 0, up: 0 };
  {
    const ring = makeShape(), stair = makeShape();
    addOpenRing(ring, noise, 1.3, GATE_R, 0.155, 0.17, 104, 14, 0.72, 0.30, (u, v, p) => {
      const k = 0.75 + 0.5 * noise.solid(p[0] * 3 + 30, p[1] * 3 + 30, p[2] * 3 + 30), green = noise.solid(p[0] * 1.6 + 12, p[1] * 1.6 + 3, 7);
      return [mix(0.36, 0.17, green) * k, mix(0.38, 0.33, green) * k, mix(0.34, 0.27, green) * k];
    });
    gate.mesh = place(ring.build(), carved);
    gate.mesh.position.set(GATE_X, gateBed, GATE_Z);
    stair.ball(10, 24, (x, y, z) => [boxy(x, 0.24) * 0.95, boxy(y, 0.26) * 0.16, boxy(z, 0.26) * 0.25], (u, v, p) => { const k = 0.75 + 0.5 * noise.solid(p[0] * 4 + 9, p[1] * 5 + 9, p[2] * 4 + 9); return [0.33 * k, 0.36 * k, 0.33 * k]; });
    const geometry = stair.build();
    for (let i = 0; i < 5; i++) {
      const step = place(geometry, carved);
      step.userData.top = gateBed + 0.07 + 0.085 * (i + 1);
      step.position.set(GATE_X + (i % 2 ? 0.02 : -0.02), step.userData.top - 0.8, GATE_Z + 0.35 + (4 - i) * 0.36 - (i === 4 ? 0.12 : 0));
      step.scale.set(1.12 - i * 0.045, 1, i === 4 ? 1.55 : 1);
      step.rotation.y = (random() - 0.5) * 0.03;
      gate.steps.push(step);
    }
  }

  const seed = { group: new T.Group(), heart: null, halo: null, ride: 0, at: new T.Vector3(GATE_X + 0.5, gateBed, GATE_Z + 0.42) };
  {
    const heart = makeShape(), ribs = makeShape();
    const swell = u => 0.052 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.72)), 0.9);
    heart.loft(14, 14, (u, v) => { const a = v * TAU, r = swell(u) + 0.0008; return [Math.cos(a) * r, (u - 0.42) * 0.17, Math.sin(a) * r]; }, [1, 1, 1]);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU;
      ribs.tube(Array.from({ length: 11 }, (_, i) => { const u = i / 10, r = swell(u) + 0.003; return [Math.cos(a + u * 0.5) * r, (u - 0.42) * 0.18, Math.sin(a + u * 0.5) * r]; }), () => 0.0075, 5, [0.105, 0.042, 0.016]);
    }
    seed.heart = place(heart.build(), new T.MeshBasicMaterial({ color: 0xffb347 }), seed.group);
    place(ribs.build(), solid(0.1, 2, 0.5, 0), seed.group);
    seed.halo = glow('#ffb347', 0.42, 0.18);
    seed.halo.renderOrder = 6;
    seed.group.add(seed.halo);
    seed.group.rotation.set(0.2, 0.4, 1.15);
    root.add(seed.group);
  }

  // ---- Loose things --------------------------------------------------------------------------
  const things = [
    { kind: 'stone', x: -1.75, z: 0.55, r: 0.34, sit: 0.27 }, { kind: 'stone', x: 1.05, z: -1.5, r: 0.25, sit: 0.20 }, { kind: 'stone', x: -0.5, z: -1.9, r: 0.18, sit: 0.145 },
    { kind: 'buoy', x: 1.6, z: -3.1, r: 0.22, sit: 0.17, ride: 0.03 }, { kind: 'boat', x: -1.5, z: -3.4, r: 0.36, sit: 0.12, ride: 0.055 },
  ];
  things.forEach((o, i) => {
    const geometry = o.kind === 'stone' ? boulderGeometry(noise, o.r, i * 13 + 2) : o.kind === 'buoy' ? buoyGeometry() : boatGeometry();
    o.mesh = place(geometry, o.kind === 'stone' ? solid(0.7, 1.1, 0.12, 0.25) : paint);
    o.mesh.rotation.order = 'YXZ';
    Object.assign(o, { y: o.kind === 'stone' ? bedAt(o.x, o.z) + o.sit : SEA + o.ride, vx: 0, vy: 0, vz: 0, yaw: o.kind === 'boat' ? 0.35 : 0, tilt: 0, roll: 0, floats: o.kind !== 'stone', swept: false, last: 0 });
  });

  // ---- Instanced life ------------------------------------------------------------------------
  function crowd(geometry, skin, count, names) {
    const arrays = {};
    geometry.instanceCount = count;
    for (const [name, size] of names) {
      const a = new T.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      arrays[name] = a;
    }
    place(geometry, skin);
    return arrays;
  }
  const LIFE = [['iPlace', 4], ['iState', 4], ['iTint', 3]];
  const gateDistance = (x, z) => Math.hypot(x - GATE_X, z - GATE_Z - 1.25);

  const corals = [];
  function plant(count, geometry, vertex, palette, big) {
    const arrays = crowd(geometry, material(vertex, LIFE_FRAGMENT, {}, { side: T.DoubleSide }), count, LIFE);
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0;
      for (let tries = 0; tries < 24; tries++) {
        const [px, pz, rx, rz] = POOLS[i % POOLS.length], a = random() * TAU, d = 1.05 + random() * 0.85;
        x = px + Math.cos(a) * rx * d; z = pz + Math.sin(a) * rz * d;
        if (gateDistance(x, z) > 1.6 && z > -5) break;
      }
      const tone = palette[Math.floor(random() * palette.length)], k = 0.75 + random() * 0.5;
      const c = { arrays, i, x, z, open: 0, wait: 0.15 + random() * 1.1, dry: 0, grown: 0, scale: big * (0.75 + random() * 0.75) };
      arrays.iPlace.setXYZW(i, x, bedAt(x, z), z, random() * TAU);
      arrays.iState.setXYZW(i, 0, c.scale, 0, 0);
      arrays.iTint.setXYZ(i, tone[0] * k, tone[1] * k, tone[2] * k);
      corals.push(c);
    }
    return arrays;
  }
  const gardens = [
    plant(38, coralGeometry(random), CORAL_VERTEX, [[0.86, 0.20, 0.19], [0.80, 0.34, 0.42], [0.42, 0.20, 0.52], [0.88, 0.80, 0.70]], 1.15),
    plant(38, featherGeometry(), FEATHER_VERTEX, [[0.82, 0.18, 0.30], [0.90, 0.62, 0.66], [0.36, 0.26, 0.66], [0.84, 0.90, 0.86]], 1.25),
  ];

  const WALKERS = 13, walkerArrays = crowd(walkerGeometry(), material(WALKER_VERTEX, LIFE_FRAGMENT, {}, { side: T.DoubleSide }), WALKERS, LIFE);
  const walkers = Array.from({ length: WALKERS }, (_, i) => {
    const [px, pz, rx, rz] = POOLS[i % POOLS.length], a = random() * TAU;
    let x = px + Math.cos(a) * rx * 1.6, z = clamp(pz + Math.sin(a) * rz * 1.7, -4.4, 0.6);
    if (gateDistance(x, z) < 1.4) x += x < GATE_X ? -0.9 : 0.9;
    const tone = [[0.92, 0.84, 0.74], [0.86, 0.42, 0.34], [0.74, 0.80, 0.80], [0.70, 0.34, 0.44]][i % 4];
    walkerArrays.iTint.setXYZ(i, tone[0], tone[1], tone[2]);
    return { x, z, yaw: random() * TAU, vx: 0, vz: 0, out: 0, gait: random() * TAU, stride: 0, tx: x, tz: z, think: 0, dry: 0, wait: 0.35 + random() * 1.3, scale: 1.05 + random() * 0.7 };
  });

  const FISH = 120, FINS = 5, SWIM = [['iSwim', 4], ['iForm', 4]];
  const fishArrays = crowd(fishGeometry(), material(SWIM_VERTEX, SWIM_FRAGMENT, { uGait: { value: new T.Vector4(0, 0.17, 5.2, 0) }, uHide: { value: new T.Vector4(0.030, 0.095, 0.085, 0) } }, { side: T.DoubleSide }), FISH, SWIM);
  const finArrays = crowd(longfinGeometry(), material(SWIM_VERTEX, SWIM_FRAGMENT, { uGait: { value: new T.Vector4(0.085, 0.05, 4.4, 0.13) }, uHide: { value: new T.Vector4(0.010, 0.050, 0.046, 0.55) } }, { side: T.DoubleSide }), FINS, SWIM);
  const shoals = [{ x: -0.9, ax: 3.4, d: 0.85, ad: 0.42, f: 0.30, w: 0.36, p: 0.4 }, { x: 0.4, ax: 4.2, d: 1.15, ad: 0.55, f: 0.50, w: -0.27, p: 2.6 }, { x: -0.6, ax: 3.0, d: 0.75, ad: 0.36, f: 0.15, w: 0.44, p: 4.4 }];
  const fish = Array.from({ length: FISH }, (_, i) => {
    const spread = random() * TAU, reach = Math.sqrt(random());
    return { s: i % 3, lag: random() * 0.55, ox: Math.cos(spread) * reach * 0.35, of: Math.sin(spread) * reach * 0.075, od: (random() - 0.5) * 0.45, px: 0, pf: 0, ph: random() * TAU, size: 0.24 + random() * 0.15, beat: 7 + random() * 4, tone: random() };
  });
  const fins = Array.from({ length: FINS }, (_, i) => ({ x: -0.5 + (i % 2 ? 1 : -1) * 0.7, ax: 3.6 + i * 0.5, d: 1.35 + i * 0.28, ad: 0.6, f: [0.44, 0.24, 0.62, 0.34, 0.52][i], w: (i % 2 ? -1 : 1) * (0.17 + i * 0.022), p: i * 1.9 + 0.7, size: [1.9, 1.35, 1.6, 2.3, 1.2][i], ph: i }));

  const BIRDS = 8, birdArrays = crowd(birdGeometry(), material(BIRD_VERTEX, LIFE_FRAGMENT, {}, { side: T.DoubleSide }), BIRDS, LIFE);
  const birds = Array.from({ length: BIRDS }, (_, i) => {
    birdArrays.iTint.setXYZ(i, 1, 1, 1);
    return { a: i / BIRDS * TAU + random(), r: 1.3 + random() * 1.9, y: 0.35 + random() * 0.95, w: 0.30 + random() * 0.14, ph: random() * TAU, size: 0.34 + random() * 0.16, scare: 0 };
  });

  // ---- Flecks: every bit of thrown water is a hard little body on a real arc -----------------
  const FLECKS = 560, flecks = Array.from({ length: FLECKS }, () => ({ life: 0, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, size: 0 }));
  let nextFleck = 0;
  const fleckArrays = crowd((() => {
    const seedShape = new T.OctahedronGeometry(1, 0), g = new T.InstancedBufferGeometry();
    g.setAttribute('position', seedShape.getAttribute('position')); g.setAttribute('normal', seedShape.getAttribute('normal'));
    return g;
  })(), material(FLECK_VERTEX, FLECK_FRAGMENT), FLECKS, [['iPlace', 4], ['iVel', 3]]);
  function fling(x, y, z, vx, vy, vz, size) {
    const f = flecks[nextFleck];
    nextFleck = (nextFleck + 1) % FLECKS;
    f.life = 2.6; f.x = x; f.y = y; f.z = z; f.vx = vx; f.vy = vy; f.vz = vz; f.size = size * (0.55 + random() * 0.9);
  }
  function burst(count, x, y, z, up, out, size, forward = 0) {
    for (let i = 0; i < count; i++) {
      const a = random() * TAU, s = out * (0.25 + random() * 0.75);
      fling(x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08, Math.cos(a) * s, up * (0.45 + random() * 0.75), Math.sin(a) * s + forward, size);
    }
  }
  const chance = rate => Math.floor(rate) + (random() < rate - Math.floor(rate) ? 1 : 0);

  // -------------------------------------------------------------------------------------------
  // The sea's motion
  // -------------------------------------------------------------------------------------------
  const front = new Float32Array(COLS).fill(REST), frontV = new Float32Array(COLS), height = new Float32Array(COLS), heightV = new Float32Array(COLS), curl = new Float32Array(COLS), curlV = new Float32Array(COLS);
  const pull = new Float32Array(COLS), foam = new Float32Array(COLS).fill(0.12), wetLine = shared.uWet.value, wait = new Float32Array(COLS), share = new Float32Array(COLS), aF = new Float32Array(COLS), aH = new Float32Array(COLS), aK = new Float32Array(COLS);
  const swells = Array.from({ length: 6 }, () => ({ power: 0, amp: 0, x: 0, z: 0, width: 1, age: 0, landed: false }));
  const gusts = Array.from({ length: 8 }, () => ({ x: 0, m: 0, vx: 0, power: 0, age: 9, size: 1 }));
  const rings = Array.from({ length: 4 }, () => ({ x: 0, m: 0, age: 9, power: 0 }));
  const rills = Array.from({ length: 10 }, () => ({ on: false, x: 0, z: 0, vx: 0, w: 0.1, deep: 0.06 }));
  const tongue = { on: false, reach: 0, v: 0 };
  let clock = 0, drawing = false, pressing = false, drawAge = 0, freeTime = 30, drawX = 0, lean = 0, leanV = 0, leanAim = 0;
  let rillsDrawn = true, rillsDrained = true, sandSorted = true, surgePower = 0, quiet = 0, nextBreath = 2.1, breath = 0, breathCount = 0, healing = 0, nextSwell = 0, nextGust = 1, nextRing = 0;

  // B-spline through the columns, the same curve the shader follows. — Claude Opus 5.6
  function along(values, x) {
    const f = clamp((x - COL_X) / COL_STEP, 0, COLS - 1), i = Math.min(Math.floor(f), COLS - 2), t = f - i, u = 1 - t;
    return (u * u * u * values[Math.max(i - 1, 0)] + (3 * t * t * t - 6 * t * t + 4) * values[i] + (3 * u * u * u - 6 * u * u + 4) * values[i + 1] + t * t * t * values[Math.min(i + 2, COLS - 1)]) / 6;
  }
  const heldVolume = f => TALL * Math.pow(clamp((REST - f) / REACH, 0, 1), 1.15);
  const faceDepth = (A, H, q) => mix(6.5 * A, (0.55 + 0.13 * H) * (1 - Math.pow(1 - A, 3)) + 0.5 * Math.pow(A, 6), q);

  // Where the water's surface is over one spot of ground, for anything that floats. — Claude Opus 5.6
  function waterAt(x, z) {
    const behind = along(front, x) - z;
    if (behind <= 0) return -99;
    const H = Math.max(along(height, x), -0.3), q = 1 - Math.exp(-0.9 * Math.max(H, 0)), crest = faceDepth(1, H, q);
    let A = 1, rise = 1;
    if (behind >= crest) rise = Math.exp(-Math.pow((behind - crest) / (3.6 + 0.25 * Math.max(H, 0)), 1.6));
    else {
      let lo = 0, hi = 1;
      for (let i = 0; i < 9; i++) { A = (lo + hi) / 2; if (faceDepth(A, H, q) < behind) lo = A; else hi = A; }
      rise = Math.sin(A * Math.PI / 2);
    }
    let y = SEA + H * rise + seaWaves(x, z, clock) * smooth(0.06, 0.75, A) * mix(1, 0.35, q);
    for (const s of swells) if (s.amp > 0.001) { const dx = (x - s.x) / 3.4, dz = (z - s.z) / s.width; y += s.amp * Math.exp(-dx * dx - dz * dz); }
    const bed = bedBase(x, z);
    return mix(bed - 0.16, Math.max(y, bed + 0.05), smooth(0, 0.13, A));
  }

  function beginPull(x) {
    drawing = true; drawAge = 0; drawX = x; rillsDrawn = false;
    for (let i = 0; i < COLS; i++) {
      pull[i] = Math.pow(clamp(height[i] / TALL, 0, 1.4), 1 / 1.35);
      frontV[i] -= 1.5 * Math.exp(-Math.pow((COL_X + i * COL_STEP - x) / 2.2, 2));
    }
  }

  // Letting go changes nothing about the water except that nobody is holding it. Each column remembers
  // how much it was carrying, and starts to go a moment later the farther it is from the hand. — Claude Opus 5.6
  function endPull() {
    drawing = false; freeTime = 0; rillsDrained = false; surgePower = 0;
    const throughGate = gate.up > 0.6 && along(front, GATE_X) < GATE_Z - 0.25;
    for (let i = 0; i < COLS; i++) {
      share[i] = clamp(height[i] / Math.max(heldVolume(front[i]), 0.2), 0, 1.7);
      wait[i] = Math.abs(COL_X + i * COL_STEP - drawX) * 0.05 + (throughGate ? 1.5 : 0);
      surgePower = Math.max(surgePower, height[i]);
    }
    if (throughGate) { tongue.on = true; tongue.v = Math.max(tongue.v, 0.8); }
    if (surgePower > 1) for (const b of birds) b.scare = Math.min(1, surgePower * 0.3);
    sandSorted = false;
  }

  // A returning sea re-sorts the sand it crosses, softening the old channels before it drains and cuts
  // new ones. It waits until the ground is under water, so nothing changes while it is in view. — Claude Opus 5.6
  function sortSand() {
    if (drawing || sandSorted || surgePower < 0.8 || along(front, drawX) < REST - 0.3) return;
    sandSorted = true;
    const keep = 1 - 0.11 * Math.min(surgePower, 4);
    for (let k = 0; k < total; k++) cut[k] *= keep;
    bedDirty = true;
  }

  function stepSea(dt) {
    const w0 = 1.5 + drawAge * 2.3, everyone = smooth(1, 3, drawAge) * 0.55;
    for (let i = 0; i < COLS; i++) {
      const x = COL_X + i * COL_STEP, l = Math.max(0, i - 1), r = Math.min(COLS - 1, i + 1);
      const rest = REST + 0.16 * Math.sin(clock * 0.9 + x * 0.35) + 0.09 * Math.sin(clock * 0.53 - x * 0.8);
      const F = front[i], H = height[i], K = curl[i];
      if (drawing) {
        const near = Math.max(Math.exp(-Math.pow((x - drawX) / w0, 2)), everyone);
        pull[i] = Math.min(1.26, pull[i] + near * (pull[i] < 1 ? 0.275 : 0.045) * dt);
        const p = pull[i], out = 1 - Math.pow(1 - Math.min(p, 1), 1.7);
        const goalF = rest - REACH * out - lean * x * 0.10 * out;
        const goalH = TALL * Math.pow(p, 1.35) * clamp(1 + lean * x * 0.05, 0.6, 1.45) * (1 + 0.13 * Math.exp(-Math.pow((x - drawX) / 2.4, 2)));
        aF[i] = 14 * (goalF - F) - 6.5 * frontV[i];
        aH[i] = 11 * (goalH - H) - 5.6 * heightV[i];
        aK[i] = 10 * (-0.15 * Math.min(p, 1) - K) - 6 * curlV[i];
      } else {
        const go = smooth(0, 0.4, freeTime - wait[i]), full = Math.max(H, 0), over = F - rest, standing = smooth(0.3, 0.9, H);
        let f;
        if (over < 0) f = 0.85 * full + (0.35 + 1.3 * Math.exp(-1.6 * full)) * -over - (0.35 + 1.5 * Math.exp(-1.4 * full)) * frontV[i];
        else f = frontV[i] > 0 ? -5 * over - frontV[i] : -1.15 * over - 1.7 * frontV[i];
        const h = 16 * (share[i] * heldVolume(F) - H) - 5 * heightV[i] - 2.4 * Math.max(K, 0) * standing;
        const k = standing * 1.1 * full - (1 - standing) * 14 * K - mix(6, 1, standing) * curlV[i] - 26 * Math.max(0, K - 0.5 * full);
        aF[i] = go * f - (1 - go) * 5 * frontV[i];
        aH[i] = go * h - (1 - go) * 5 * heightV[i];
        aK[i] = go * k - (1 - go) * 5 * curlV[i];
      }
      aF[i] += 4 * (front[l] + front[r] - 2 * F);
      aH[i] += 7 * (height[l] + height[r] - 2 * H);
      aK[i] += 5 * (curl[l] + curl[r] - 2 * K);
    }
    for (let i = 0; i < COLS; i++) {
      frontV[i] = clamp(frontV[i] + aF[i] * dt, -11, 11); heightV[i] = clamp(heightV[i] + aH[i] * dt, -14, 14); curlV[i] = clamp(curlV[i] + aK[i] * dt, -8, 8);
      front[i] = clamp(front[i] + frontV[i] * dt, -6.7, 5); height[i] = clamp(height[i] + heightV[i] * dt, -0.3, 7.4); curl[i] = clamp(curl[i] + curlV[i] * dt, -0.4, 3);
      foam[i] = Math.max(0.1, Math.min(1.3, foam[i] + dt * (clamp(frontV[i] - 1.2, 0, 5) * 0.42 + Math.max(curl[i], 0) * 0.35)) * Math.exp(-dt * 0.40));
      wetLine[i] = Math.max(front[i] + 0.02, wetLine[i] - 0.045 * dt, REST + 0.12);
    }
    leanV += ((drawing ? leanAim : 0) - lean) * 9 * dt - leanV * 4.2 * dt;
    lean = clamp(lean + leanV * dt, -1.2, 1.2);
  }

  // One tap, one good wave. It stands up, shortens and steepens as the ground rises, then hands its
  // push to the water's edge, which carries it up the beach. — Claude Opus 5.6
  function launchSwell(x, z, power) {
    const s = swells[nextSwell];
    nextSwell = (nextSwell + 1) % swells.length;
    Object.assign(s, { power, amp: 0, x: clamp(x, -5, 5), z: clamp(z, -13, along(front, clamp(x, -5, 5)) - 2.7), width: 1.15, age: 0, landed: false });
  }
  function stepSwells(dt) {
    for (const s of swells) {
      if (s.power <= 0) continue;
      s.age += dt;
      const edge = along(front, s.x), near = smooth(-4.6, -0.3, s.z - edge);
      if (!s.landed) {
        s.z += (2.7 - 0.7 * near) * dt;
        s.amp = s.power * smooth(0, 0.35, s.age) * (1 + 0.55 * near);
        s.width = mix(1.15, 0.56, near);
        if (s.z > edge - 0.55) {
          s.landed = true;
          for (let i = 0; i < COLS; i++) {
            const g = Math.exp(-Math.pow((COL_X + i * COL_STEP - s.x) / 2.6, 2));
            if (!drawing) frontV[i] += 2.9 * s.power / 0.36 * g;
            foam[i] = Math.min(1.3, foam[i] + 0.8 * g);
          }
          for (let i = 0; i < 26; i++) { const x = s.x + (random() - 0.5) * 4.4; fling(x, SEA + 0.18, along(front, x) - 0.15, (random() - 0.5) * 0.8, 0.8 + random() * 1.3, 0.8 + random(), 0.017); }
        }
      } else {
        s.amp *= Math.exp(-dt * 4.5); s.z += 0.9 * dt;
        if (s.amp < 0.004) { s.power = 0; s.amp = 0; }
      }
    }
  }

  function stepTongue(dt) {
    const at = along(front, GATE_X);
    if (drawing) { tongue.on = false; tongue.v = 0; tongue.reach *= Math.exp(-dt * 1.8); if (tongue.reach < 0.01) tongue.reach = 0; }
    if (tongue.on) {
      tongue.v += (6.2 - tongue.v * 0.5) * dt;
      tongue.reach += tongue.v * dt;
      const room = Math.max(0, 2.35 - at);
      if (tongue.reach > room) { tongue.reach = room; tongue.v = Math.min(tongue.v, 1); }
      const tip = at + tongue.reach;
      if (tongue.reach > 3.6 && tongue.v > 1.2) for (let i = chance(70 * dt); i > 0; i--) fling(GATE_X + (random() - 0.5) * 1.1, bedBase(GATE_X, tip) + 0.1, tip - random() * 0.4, (random() - 0.5) * 1.8, 0.5 + random() * 1.1, 1.4 + random() * 1.4, 0.016);
      if (at > 1.4 && tongue.reach < 0.9) tongue.on = false;
    } else if (!drawing && tongue.reach > 0) tongue.reach = Math.min(tongue.reach * Math.exp(-dt * 3), Math.max(0, 2.35 - at));
  }

  function stepGate(dt) {
    const at = along(front, GATE_X);
    gate.bare = drawing && at < GATE_Z - 0.35 ? gate.bare + dt : 0;
    const speed = gate.bare > 1.4 ? 0.42 : at < GATE_Z + 1.3 ? 0 : -0.75;
    gate.v += (speed - gate.v) * Math.min(1, 3 * dt);
    const before = gate.g;
    gate.g = clamp(gate.g + gate.v * dt, 0, 1);
    if (gate.g === 0 || gate.g === 1) gate.v = 0;
    gate.up = smooth(0.25, 1, gate.g);
    gate.mesh.rotation.x = (1 - gate.up) * 1.5;
    gate.mesh.position.y = gateBed + 0.03 + 0.42 * gate.up;
    gate.steps.forEach((step, i) => { step.position.y = step.userData.top - 0.16 - 0.66 * (1 - smooth(i * 0.09, i * 0.09 + 0.36, gate.g)); });
    if (gate.g > before + 1e-5) {
      for (let i = chance(46 * dt); i > 0; i--) {
        const a = 1 + random() * 5.4, r = GATE_R + (random() - 0.5) * 0.2, y = 1.3 + Math.sin(a) * r, t = gate.mesh.rotation.x;
        fling(GATE_X + Math.cos(a) * r, gate.mesh.position.y + y * Math.cos(t), GATE_Z + y * Math.sin(t), (random() - 0.5) * 0.2, -0.1, (random() - 0.5) * 0.2, 0.013);
      }
    }
    // The seed waits on the last step. The tongue lifts it, carries it ashore and leaves it there.
    const p = seed.at, step = gate.steps[4], calm = Math.exp(-dt * 5);
    if (seed.ride === 0) {
      p.set(GATE_X + 0.52, step.position.y + 0.205, GATE_Z + 0.46);
      if (tongue.on && at + tongue.reach > p.z + 0.5) seed.ride = 1;
    } else if (seed.ride === 1) {
      const z = Math.min(2.42, Math.max(p.z, at + tongue.reach - 0.55)), t = Math.max(0, z - at);
      p.z = mix(z, p.z, calm); p.x = mix(GATE_X - 0.62 * smooth(-1, 2.2, z), p.x, calm);
      p.y = mix(Math.max(bedAt(p.x, p.z) + 0.14, gateCentre - 0.05 * t * t), p.y, calm);
      seed.group.rotation.z += dt * 2.2;
      if (p.z > 2.2 || (!tongue.on && tongue.reach === 0)) seed.ride = 2;
    } else {
      p.z = mix(2.42, p.z, calm); p.y = mix(bedAt(p.x, p.z) + 0.045, p.y, calm);
    }
    seed.group.position.copy(p);
    const beat = Math.pow(0.5 + 0.5 * Math.sin(clock * TAU / 4), 3);
    seed.heart.material.color.setRGB(0.62 + 0.38 * beat, 0.25 + 0.21 * beat, 0.035 + 0.035 * beat);
    seed.halo.material.opacity = seed.ride || gate.g > 0.6 ? 0.10 + 0.16 * beat : 0;
  }

  // ---- Water that drains draws lines ---------------------------------------------------------
  function spawnRills(count, x, spread) {
    for (let i = 0; i < count; i++) {
      const r = rills[i], rx = clamp(x + ((i + random()) / count * 2 - 1) * spread, -4, 4);
      Object.assign(r, { on: true, x: rx, z: along(front, rx) + 0.02, vx: (random() - 0.5) * 0.8, w: 0.075 + random() * 0.09, deep: 0.055 + random() * 0.06 });
    }
  }
  function stepRills() {
    for (const r of rills) {
      if (!r.on) continue;
      for (let n = 0; n < 9 && r.z > along(front, r.x) + 0.05; n++) {
        const slope = (bedAt(r.x + 0.14, r.z) - bedAt(r.x - 0.14, r.z)) / 0.28;
        r.vx += (-slope * 1.5 + (random() - 0.5) * 1.1) * 0.3 - r.vx * 0.07;
        for (const o of things) { const dx = r.x - o.x, dz = r.z - o.z; if (dx * dx + dz * dz < 0.2) r.vx += Math.sign(dx || 1) * 0.35; }
        r.vx = clamp(r.vx, -1, 1);
        r.x += r.vx * 0.045; r.z -= 0.045; r.w = Math.min(0.2, r.w + 0.0004);
        carve(r.x, r.z, r.w, r.deep);
      }
      if (r.z < -4.9 || (!drawing && freeTime > 9)) r.on = false;
    }
  }

  // ---- Boulders, buoy and boat ---------------------------------------------------------------
  const spin = new T.Quaternion(), axis = new T.Vector3(), beam = new T.Vector3();
  let grabbed = null;
  function stepThings(dt) {
    for (const o of things) {
      const f = along(front, o.x), fv = along(frontV, o.x), behind = f - o.z, inWater = smooth(0, 0.45, behind);
      const ground = bedAt(o.x, o.z) + o.sit, surface = inWater > 0 ? waterAt(o.x, o.z) : -99;
      let ax = 0, az = 0;
      if (inWater > 0) {
        const flow = fv > 0 ? fv * 0.62 * Math.exp(-behind / 3.2) : fv * (drawing ? 0.24 : 0.75) * Math.exp(-behind / 2.4), grip = (o.floats ? 2.8 : 0.8) * inWater;
        az += (flow - o.vz) * grip; ax -= o.vx * grip * 0.6;
        // The first shove of a returning sea is never the same twice, so things come to rest somewhere new.
        if (!o.swept && fv > 1.8) { o.swept = true; o.vx += (random() - 0.5) * (o.floats ? 3.4 : 1.6) + lean * 2; burst(9, o.x, ground + 0.1, o.z, 1.7, 1.1, 0.018, 1); }
      } else o.swept = false;
      if (o === grabbed) {
        ax += clamp((bedHand.x - o.x) * 24, -20, 20) - o.vx * 5; az += clamp((bedHand.z - o.z) * 24, -20, 20) - o.vz * 5;
        o.vx = clamp(o.vx, -4.2, 4.2); o.vz = clamp(o.vz, -4.2, 4.2);
      }
      if (hand.stir > 0.4 && o.floats && inWater > 0.8 && Math.hypot(o.x - hand.x, (o.z - hand.z) * 0.6) < 1.1) ax += clamp(hand.vx, -3, 3) * 0.7;
      // The tongue reaches things before the wall does, and shoulders them ashore and aside.
      if (tongue.on && inWater === 0 && Math.abs(o.x - GATE_X) < 0.62 + o.r && along(front, GATE_X) + tongue.reach > o.z && o.z > GATE_Z + 1.4) { az += (tongue.v * 0.6 - o.vz) * (o.floats ? 5 : 2); ax += (o.x < GATE_X ? -1 : 1) * 3; }
      const raised = gate.g > 0.02 ? 1.42 - gateDistance(o.x, o.z) : 0;
      if (raised > 0 && !tongue.on) { const d = gateDistance(o.x, o.z) + 0.05; ax += (o.x - GATE_X) / d * 9 + (o.x < GATE_X ? -1.5 : 1.5); az += (o.z - GATE_Z - 1.25) / d * 5; }
      ax += o.x > 3.3 ? (3.3 - o.x) * 20 : o.x < -3.4 ? (-3.4 - o.x) * 20 : 0;
      az += o.z > 2.2 ? (2.2 - o.z) * 20 : o.z < -4.5 ? (-4.5 - o.z) * 20 : 0;
      o.vx = clamp(o.vx + ax * dt, -6, 6); o.vz = clamp(o.vz + az * dt, -6, 6);
      const afloat = o.floats && surface + o.ride > ground, resting = !afloat && o.y < ground + 0.03;
      if (resting && o !== grabbed) { const drag = Math.exp(-dt * (inWater > 0.5 ? 1.2 : 3.4)); o.vx *= drag; o.vz *= drag; }
      o.vy += afloat ? ((surface + o.ride - o.y) * 38 - o.vy * 7) * dt : -7 * dt;
      o.vy = clamp(o.vy, -5, 5);
      o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt;
      if (o.y < ground) { if (o.vy < -1.4 && inWater < 0.5) burst(8, o.x, ground, o.z, 1.1, 0.8, 0.012); o.y = ground; o.vy = Math.max(0, o.vy); }
      const speed = Math.hypot(o.vx, o.vz);
      if (resting && inWater < 0.4 && speed > 0.22) carve(o.x, o.z, o.r * 0.42, 0.05);

      if (o.kind === 'stone') {
        if (speed > 0.01) { axis.set(o.vz, 0, -o.vx).normalize(); spin.setFromAxisAngle(axis, speed * dt / (o.r * 0.95)); o.mesh.quaternion.premultiply(spin); }
      } else {
        const ease = 1 - Math.exp(-dt * 4);
        let tilt, roll;
        if (o.kind === 'boat') {
          if (speed > 0.35) { let turn = Math.atan2(-o.vz, o.vx) - o.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (Math.abs(turn) > Math.PI / 2) turn -= Math.sign(turn) * Math.PI; o.yaw += turn * (1 - Math.exp(-dt * 1.6)); }
          const cx = Math.cos(o.yaw) * 0.32, cz = -Math.sin(o.yaw) * 0.32;
          roll = afloat ? clamp((waterAt(o.x + cx, o.z + cz) - waterAt(o.x - cx, o.z - cz)) * 1.3, -0.6, 0.6) : 0;
          tilt = afloat ? 0.12 * Math.sin(clock * 1.3) + clamp(o.vx * 0.05, -0.2, 0.2) : 0.30 + 0.05 * Math.sin(clock * 9) * Math.min(1, speed);
        } else { roll = afloat ? 0.20 * Math.sin(clock * 1.7 + 1) - o.vx * 0.12 : -1.18; tilt = afloat ? 0.16 * Math.sin(clock * 1.2) + o.vz * 0.12 : 0.1; o.yaw += afloat ? dt * 0.12 : -o.vx * dt * 1.5; }
        o.roll += (roll - o.roll) * ease; o.tilt += (tilt - o.tilt) * ease;
        o.mesh.rotation.set(o.tilt, o.yaw, o.roll);
      }
      o.mesh.position.set(o.x, o.y, o.z);
    }
    for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
      const a = things[i], b = things[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.001, gap = (a.r + b.r) * 0.92 - d;
      if (gap <= 0) continue;
      const nx = dx / d, nz = dz / d, ma = a.r ** 3 * (a.floats ? 0.4 : 1), mb = b.r ** 3 * (b.floats ? 0.4 : 1), sum = ma + mb, hit = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      a.x -= nx * gap * mb / sum; a.z -= nz * gap * mb / sum; b.x += nx * gap * ma / sum; b.z += nz * gap * ma / sum;
      if (hit < 0) { const k = -hit * 1.45 / sum; a.vx -= nx * k * mb; a.vz -= nz * k * mb; b.vx += nx * k * ma; b.vz += nz * k * ma; }
    }
    things.forEach((o, i) => shared.uThing.value[i].set(o.x, o.z, o.r, Math.max(0, o.y - bedAt(o.x, o.z) - o.sit)));
  }

  // ---- Life on the bare ground ---------------------------------------------------------------
  function stepGardens(dt) {
    for (const c of corals) {
      const bare = along(front, c.x) < c.z - 0.3;
      c.dry = bare ? c.dry + dt : 0;
      const goal = c.dry > c.wait ? 1 : 0;
      c.open += (goal - c.open) * (1 - Math.exp(-dt * (goal ? 2.0 : 3.6)));
      if (c.open > 0.9) c.grown = Math.min(0.55, c.grown + dt * 0.018);
      c.arrays.iState.setXYZW(c.i, c.open, c.scale * (1 + c.grown), 0, 0);
    }
    for (const g of gardens) g.iState.needsUpdate = true;
  }

  function stepWalkers(dt) {
    const danger = !drawing && freeTime > 0.05 && freeTime < 12;
    walkers.forEach((w, i) => {
      const bare = along(front, w.x) < w.z - 0.35;
      w.dry = bare ? w.dry + dt : 0;
      const out = w.dry > w.wait && !danger ? 1 : 0;
      w.out = clamp(w.out + (out ? 1.5 : -(danger ? 1.5 : 3)) * dt, 0, 1);
      let gx = 0, gz = 0, pace = 0;
      if (w.out > 0.45) {
        w.think -= dt;
        if (gate.g > 0.2) {
          // When the gate stands, they come and line its stair, as if they had always known it was there.
          const side = i % 2 ? 1 : -1;
          w.tx = GATE_X + side * (1.28 + 0.17 * (i % 3)); w.tz = GATE_Z + 0.55 + (i / WALKERS) * 2.3;
        } else if (w.think <= 0 || Math.hypot(w.tx - w.x, w.tz - w.z) < 0.1) {
          const [px, pz, rx, rz] = POOLS[Math.floor(random() * POOLS.length)], a = random() * TAU;
          w.tx = mix(w.x, px + Math.cos(a) * rx * 1.45, 0.6); w.tz = clamp(mix(w.z, pz + Math.sin(a) * rz * 1.5, 0.6), -4.6, 0.9); w.think = 1.5 + random() * 3;
        }
        gx = w.tx - w.x; gz = w.tz - w.z;
        const d = Math.hypot(gx, gz) + 0.001;
        pace = Math.min(d * 3, danger ? 1.3 : 0.46); gx *= pace / d; gz *= pace / d;
        for (const o of things) { const dx = w.x - o.x, dz = w.z - o.z, n = Math.hypot(dx, dz) + 0.001, k = o.r + 0.42 - n; if (k > 0) { const s = k * (3 + 3 * Math.hypot(o.vx, o.vz)); gx += dx / n * s; gz += dz / n * s; } }
        for (const o of walkers) if (o !== w && o.out > 0.4) { const dx = w.x - o.x, dz = w.z - o.z, n = Math.hypot(dx, dz) + 0.001; if (n < 0.34) { gx += dx / n * (0.34 - n) * 5; gz += dz / n * (0.34 - n) * 5; } }
      }
      const ease = 1 - Math.exp(-dt * 7);
      w.vx += (clamp(gx, -1.8, 1.8) - w.vx) * ease; w.vz += (clamp(gz, -1.8, 1.8) - w.vz) * ease;
      w.x = clamp(w.x + w.vx * dt, -3.9, 3.5); w.z = clamp(w.z + w.vz * dt, -4.8, 1.2);
      const speed = Math.hypot(w.vx, w.vz), face = speed > 0.06 ? Math.atan2(w.vx, w.vz) : gate.g > 0.5 ? Math.atan2(GATE_X - w.x, GATE_Z - w.z) : w.yaw;
      const turn = Math.atan2(Math.sin(face - w.yaw), Math.cos(face - w.yaw));
      w.yaw += turn * (1 - Math.exp(-dt * 6)); w.gait += dt * (speed * 19 + 0.6); w.stride += (Math.min(1, speed * 4 + 0.05) - w.stride) * ease;
      walkerArrays.iPlace.setXYZW(i, w.x, bedAt(w.x, w.z) - 0.005, w.z, w.yaw);
      walkerArrays.iState.setXYZW(i, w.gait, w.out * w.out * (3 - 2 * w.out), w.scale, w.stride);
    });
    walkerArrays.iPlace.needsUpdate = true; walkerArrays.iState.needsUpdate = true;
  }

  // ---- Life in the wall ----------------------------------------------------------------------
  function stepSwimmers(dt) {
    const relax = Math.exp(-dt * 1.5);
    fish.forEach((a, i) => {
      const s = shoals[a.s], th = clock * s.w + s.p - Math.sign(s.w) * a.lag, x = s.x + s.ax * Math.cos(th) + a.ox, H = Math.max(0.4, along(height, x));
      const f = s.f + 0.09 * Math.sin(th * 1.7 + s.p) + a.of;
      if (hand.wall) {
        const dx = x + a.px - hand.x, dy = (f + a.pf) * H - (hand.y - SEA), d2 = dx * dx + dy * dy;
        if (d2 < 1.3) { const k = (1.3 - d2) * 5 * dt / (Math.sqrt(d2) + 0.2); a.px += dx * k; a.pf += dy * k / H; a.ph += dt * 9; }
      }
      a.px = clamp(a.px * relax, -1.5, 1.5); a.pf = clamp(a.pf * relax, -0.3, 0.3);
      a.ph += dt * a.beat;
      const vx = -s.ax * Math.sin(th) * s.w, vd = s.ad * Math.cos(th) * s.w;
      fishArrays.iSwim.setXYZW(i, x + a.px, clamp(f + a.pf, 0.05, 0.94), Math.max(0.16, s.d + s.ad * Math.sin(th) + a.od), Math.atan2(-vd, vx));
      fishArrays.iForm.setXYZW(i, a.size, a.ph, 0.16 * Math.cos(th * 1.7 + s.p) * Math.sign(s.w), a.tone);
    });
    fins.forEach((a, i) => {
      const th = clock * a.w + a.p, vx = -a.ax * Math.sin(th) * a.w, vd = a.ad * Math.cos(th) * a.w;
      a.ph += dt * 1.9;
      finArrays.iSwim.setXYZW(i, a.x + a.ax * Math.cos(th), a.f + 0.07 * Math.sin(clock * 0.21 + a.p), a.d + a.ad * Math.sin(th), Math.atan2(-vd, vx));
      finArrays.iForm.setXYZW(i, a.size, a.ph, 0.12 * Math.sin(clock * 0.3 + a.p), 0.5);
    });
    fishArrays.iSwim.needsUpdate = fishArrays.iForm.needsUpdate = finArrays.iSwim.needsUpdate = finArrays.iForm.needsUpdate = true;
  }

  function stepBirds(dt) {
    birds.forEach((b, i) => {
      b.scare = Math.max(0, b.scare - dt * 0.16);
      b.a += dt * b.w * (1 + b.scare * 2.2); b.ph += dt * (2.2 + b.scare * 9 + 3 * Math.max(0, Math.sin(clock * 0.4 + i * 2)));
      const r = b.r * (1 + b.scare * 0.6), x = -1.2 + Math.cos(b.a) * r * 1.35, z = -2.4 + Math.sin(b.a) * r * 0.6;
      birdArrays.iPlace.setXYZW(i, x, b.y + b.scare * 0.9 + 0.12 * Math.sin(b.a * 2 + i), z, Math.atan2(-Math.sin(b.a) * 1.35, Math.cos(b.a) * 0.6));
      birdArrays.iState.setXYZW(i, b.ph, -0.32 * (1 - b.scare * 0.4), b.size, 0.18 + 0.5 * b.scare + 0.35 * Math.max(0, Math.sin(clock * 0.4 + i * 2)));
    });
    birdArrays.iPlace.needsUpdate = birdArrays.iState.needsUpdate = true;
  }

  // ---- Thrown water --------------------------------------------------------------------------
  const splashRocks = [[-2.8, 2.6, 0.9, false], [2.98, 2.8, 0.8, false], [-4.15, -0.6, 0.7, false], [4.35, -1.6, 0.8, false], [-2.05, 3.85, 0.4, false]];
  function stepFlecks(dt) {
    const x = (random() - 0.5) * 10, H = along(height, x), F = along(front, x), V = along(frontV, x), K = along(curl, x);
    if (drawing && H > 1.2) for (let i = chance(26 * dt); i > 0; i--) fling(x, SEA + H + 0.05, F - 0.7, (random() - 0.5) * 0.7, 0.5 + random() * 0.8, 0.4 + random() * 0.9, 0.013);
    if (K > 0.25) for (let i = chance(210 * dt); i > 0; i--) { const u = x + (random() - 0.5) * 2; fling(u, SEA + H - 0.25 * K, F - 1.2 + K, (random() - 0.5) * 0.9, random() * 1.1, 1.4 + K * 1.2 + random(), 0.022); }
    if (V > 1.6 && F > -5) for (let i = chance(V * 46 * dt); i > 0; i--) { const u = (random() - 0.5) * 9, f = along(front, u); fling(u, bedBase(u, f) + 0.14, f - 0.12, (random() - 0.5) * 1.6, 0.8 + random() * V * 0.42, V * (0.5 + random() * 0.5), 0.02); }
    if (V < -1.4 && drawing) for (let i = chance(18 * dt); i > 0; i--) fling(x, bedBase(x, F) + 0.06, F, (random() - 0.5) * 0.4, 0.4 + random() * 0.5, 0.3, 0.011);
    for (const r of splashRocks) {
      const f = along(front, r[0]);
      if (!r[3] && f > r[1] - r[2] * 0.7) { r[3] = true; const v = along(frontV, r[0]); if (v > 1.2) for (let i = 0; i < Math.min(40, v * 9); i++) fling(r[0] + (random() - 0.5) * r[2] * 1.6, bedBase(r[0], r[1]) + 0.25, r[1] - r[2] * 0.75, (random() - 0.5) * 1.5, 1.3 + random() * v * 0.55, (random() - 0.35) * 1.1, 0.024); }
      else if (r[3] && f < r[1] - r[2] - 0.5) r[3] = false;
    }
    for (let i = 0; i < FLECKS; i++) {
      const f = flecks[i];
      if (f.life > 0) {
        f.life -= dt; f.vy -= 4.6 * dt;
        const drag = Math.exp(-dt * 0.5); f.vx = f.vx * drag + lean * 0.4 * dt; f.vz *= drag;
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        if (f.y < bedBase(f.x, f.z) || f.z > 6.4) f.life = 0;
      }
      fleckArrays.iPlace.setXYZW(i, f.x, f.y, f.z, f.life > 0 ? f.size * Math.min(1, f.life * 3) : 0);
      fleckArrays.iVel.setXYZ(i, f.vx, f.vy, f.vz);
    }
    fleckArrays.iPlace.needsUpdate = fleckArrays.iVel.needsUpdate = true;
  }

  // -------------------------------------------------------------------------------------------
  // The hand
  // -------------------------------------------------------------------------------------------
  const eye = new T.Vector3(0, 0, 8), aimed = new T.Vector3();
  const hand = { x: 0, y: SEA, z: 0, m: 0, reach: 0, wall: false, sky: false, vx: 0, stir: 0, lastX: 0, lastM: 0, travelled: 0, seen: false };
  const bedHand = { x: 0, z: 0 }, press = { x: 0, y: 0, moved: 0 };

  // Follow the pointer's ray into the bay and find what it touches first: the wall, open water or sand. — Claude Opus 5.6
  function readHand(frame, dt) {
    eye.copy(frame.camera.position).applyMatrix4(unroot);
    aimed.copy(frame.aim).applyMatrix4(unroot);
    const run = Math.max(0.5, eye.z - aimed.z), sx = (aimed.x - eye.x) / run, sy = (aimed.y - eye.y) / run;
    hand.reach = clamp(eye.x + sx * 13, -5.4, 5.4);
    hand.sky = sy > -0.035;
    // Pointing at the sky or horizon still finds water near enough to see the answer.
    let d = clamp(sy < -0.035 ? (eye.y - SEA) / -sy : 21, 2.5, 21);
    hand.wall = false;
    const f = along(front, hand.reach), H = along(height, hand.reach), wallD = eye.z - f + 0.75, wallY = eye.y + sy * wallD;
    if (H > 0.6 && wallD < d + 1.5 && wallY > SEA + 0.05 && wallY < SEA + H) { d = wallD; hand.wall = true; hand.sky = false; }
    const x = eye.x + sx * d;
    const y = hand.wall ? wallY : SEA;
    let z = eye.z - d;
    if (!hand.wall) z = Math.min(z, along(front, clamp(x, -9, 9)) - 0.35);
    hand.x = x; hand.y = y; hand.z = z; hand.m = y - z;
    const size = 0.42 + (eye.z - z) * 0.045, dx = x - hand.lastX, dm = hand.m - hand.lastM, step = hand.seen ? Math.hypot(dx, dm * 0.5) / size : 0;
    hand.vx = hand.seen && dt > 0 ? clamp(dx / dt, -6, 6) : 0;
    hand.stir += (clamp(dt > 0 ? step / dt * 0.25 : 0, 0, 1.4) - hand.stir) * (1 - Math.exp(-dt * 9));
    hand.travelled += step;
    if (hand.travelled > 0.55) {
      hand.travelled = 0;
      const g = gusts[nextGust];
      nextGust = nextGust % (gusts.length - 1) + 1;
      g.x = x; g.m = hand.m; g.age = 0; g.size = size * 1.15;
      g.vx = clamp(dx / Math.max(dt, 0.008) * 0.12, -0.9, 0.9); g.power = clamp(0.55 + hand.stir * 0.6, 0.5, 1.1);
      if (!hand.sky && hand.stir > 0.5) for (let i = 0; i < 2; i++) fling(x + (random() - 0.5) * size, y + 0.05, z + (hand.wall ? 0.2 : 0), hand.vx * 0.12, 0.4 + random() * 0.6, 0.3 + random() * 0.4, 0.010 + size * 0.004);
    }
    hand.lastX = x; hand.lastM = hand.m; hand.seen = true;
    const bz = clamp(eye.z - (sy < -0.05 ? (eye.y + 2) / -sy : 40), -4.5, 2.1);
    bedHand.z = bz; bedHand.x = clamp(eye.x + sx * (eye.z - bz), -3.4, 3.3);
    shared.uGust.value[0].set(x, hand.m, 0.32 + 0.5 * Math.min(hand.stir, 1), size);
    for (let i = 1; i < gusts.length; i++) {
      const g = gusts[i];
      g.age += dt; g.x += g.vx * dt; g.m -= 0.35 * dt;
      shared.uGust.value[i].set(g.x, g.m, g.power * smooth(0, 0.12, g.age) * (1 - smooth(0.5, 2.7, g.age)), g.size * (1 + g.age * 0.35));
    }
  }

  // The three brass bells mark the drowned stair. Skim a stone into each and the tide takes one
  // long breath, the same pull a player can take over at any moment by holding. — GPT-6.3 Astra
  function makeBells() {
    const offshore = -4.9;
    const fleet = new T.Group();
    fleet.name = 'Tide bells';
    root.add(fleet);
    const shell = makeShape();
    const profile = [[0, -0.18], [0.22, -0.10], [0.25, 0.055], [0.2, 0.13], [0.06, 0.14],
      [0.05, 0.24], [0.18, 0.25], [0.12, 0.32], [0.105, 0.45], [0.065, 0.5], [0.01, 0.515]];
    shell.loft(profile.length - 1, 18, (u, v, i) => {
      const [r, y] = profile[i];
      return [r * Math.cos(TAU * v), y, r * Math.sin(TAU * v)];
    }, (u, v, p) => p[1] < 0.1 ? [0.045, 0.123, 0.14] : [0.95, 0.48, 0.09]);
    const brass = [0.94, 0.63, 0.19];
    shell.tube(Array.from({ length: 19 }, (_, i) => {
      const a = i * Math.PI / 18;
      return [0.23 * Math.cos(a), 0.14 + 0.5 * Math.sin(a), 0];
    }), () => 0.025, 6, brass);
    const geometry = shell.build();
    const bells = [-2.55, 0, 2.55].map(x => {
      const body = place(geometry, paint, fleet);
      const light = glow('#ffbb3f', 1.2);
      light.position.set(0, 0.45, 0.18);
      light.renderOrder = 6;
      body.add(light);
      return { x, body, light, rung: false, wobble: 0 };
    });
    const pebble = new T.IcosahedronGeometry(0.114, 0);
    const ochre = new T.MeshBasicMaterial({ color: 0xffdb69 });
    const stones = bells.map(() => {
      const mesh = place(pebble, ochre, fleet);
      mesh.visible = false;
      mesh.scale.y = 0.46;
      return { mesh, age: 0, goal: 0, start: 0 };
    });
    let nextStone = 0, tide = 0;
    const aimX = () => clamp(eye.x + (aimed.x - eye.x) * (eye.z - offshore) / Math.max(0.5, eye.z - aimed.z), -3.75, 3.75);
    function skip() {
      // Start just offshore even during the bay's idle breath, when the normal
      // launch point is on sand but all three bells are still within reach.
      // Found and fixed by GPT-6.3 Astra.
      const start = Math.min(0.15, along(front, 0) - 0.75);
      if (tide > 0 || start < offshore + 0.4) return;
      const stone = stones[nextStone];
      nextStone = (nextStone + 1) % stones.length;
      stone.start = start;
      stone.goal = aimX();
      stone.age = 0;
      stone.mesh.visible = true;
    }
    function advance(dt) {
      if (tide > 0) {
        tide = Math.max(0, tide - dt);
        if (!tide) for (const bell of bells) bell.rung = false;
      }
      const aim = aimX();
      for (const bell of bells) {
        const surface = waterAt(bell.x, offshore);
        const show = smooth(0.35, 1.7, along(front, bell.x) - offshore) * (1 - smooth(0.2, 1.5, surface - SEA));
        bell.body.visible = show > 0.01;
        if (!bell.body.visible) continue;
        bell.body.position.set(bell.x, surface + 0.035 - (1 - show) * 0.85, offshore);
        bell.wobble *= Math.exp(-3 * dt);
        bell.body.rotation.z = 0.1 * Math.sin(clock * 2 + bell.x) + bell.wobble * Math.sin(clock * 18);
        const near = 1 - smooth(0.4, 0.9, Math.abs(bell.x - aim));
        bell.light.material.opacity = show * (bell.rung ? 0.94 : 0.18 + 0.34 * near + 0.09 * Math.sin(clock * 3 + bell.x));
        bell.light.scale.setScalar(bell.rung ? 1.65 : 0.86 + 0.36 * near);
      }
      for (const stone of stones) {
        if (!stone.mesh.visible) continue;
        const before = stone.age;
        stone.age = Math.min(1, before + dt / 1.08);
        const t = stone.age, x = stone.goal * t, z = mix(stone.start, offshore, t);
        const y = waterAt(x, z);
        if (y < SEA - 0.8) { stone.mesh.visible = false; continue; }
        const hop = (t * 3) % 1;
        stone.mesh.position.set(x, y + 0.06 + 4 * hop * (1 - hop) * (0.88 - 0.48 * t), z);
        stone.mesh.rotation.set(t * 5, t * 17, 0.24);
        if (Math.floor(before * 3) === Math.floor(t * 3)) continue;
        burst(12, x, y + 0.09, z, 1.35, 0.86, 0.022, -0.4);
        if (t < 1) continue;
        stone.mesh.visible = false;
        const hit = bells.find(b => b.body.visible && Math.abs(b.x - x) < 0.84);
        if (!hit || tide > 0) continue;
        hit.rung = true;
        hit.wobble = 0.96;
        launchSwell(hit.x, offshore, 0.26);
        if (bells.every(b => b.rung)) {
          tide = 2.5;
          for (const bell of bells) bell.wobble = 1;
          if (!pressing) { breath = 8.6; beginPull(GATE_X); }
        }
      }
    }
    return { skip, advance };
  }
  const bells = zonePlay ? makeBells() : null;

  function touch(frame) {
    pressing = true; press.x = frame.x; press.y = frame.y; press.moved = 0; quiet = 0; breath = 0; leanAim = 0; grabbed = null;
    const r = rings[nextRing];
    nextRing = (nextRing + 1) % rings.length;
    Object.assign(r, { x: hand.x, m: hand.m, age: 0, power: 1 });
    burst(24, hand.x, hand.y + 0.06, hand.z + (hand.wall ? 0.25 : 0), hand.wall ? 0.9 : 1.9, hand.wall ? 1.3 : 0.75, 0.012 + (eye.z - hand.z) * 0.0008, hand.wall ? 1.1 : 0);
    beginPull(hand.reach);
  }

  function follow(frame, dt) {
    press.moved = Math.max(press.moved, Math.hypot(frame.x - press.x, (frame.y - press.y) * 0.6));
    drawX += (hand.reach - drawX) * (1 - Math.exp(-dt * 7));
    leanAim = clamp((frame.x - press.x) * 1.15, -1, 1);
    if (grabbed || press.moved < 0.05 || drawAge < 0.15) return;
    let best = 2.7;
    for (const o of things) {
      if (along(front, o.x) > o.z - 0.12) continue;
      const d = Math.hypot(o.x - bedHand.x, (o.z - bedHand.z) * 0.6);
      if (d < best) { best = d; grabbed = o; }
    }
  }

  function letGo() {
    const tapped = drawAge < 0.3 && press.moved < 0.09;
    pressing = false; grabbed = null; quiet = 0; nextBreath = 15;
    endPull();
    if (!tapped) return;
    bells?.skip();
    launchSwell(hand.sky ? hand.reach : hand.x, hand.sky ? -6.5 : hand.z, 0.36);
    if (hand.sky) for (const b of birds) b.scare = Math.max(b.scare, 0.6);
  }

  // Left alone, the sea does by itself what the hand could do: it draws a short breath back from the
  // shore, shows a little of what lies under it, and lets go. That is the only instruction. — Claude Opus 5.6
  function breathe(dt) {
    if (pressing) return;
    quiet += dt;
    if (breath > 0) { breath -= dt; if (breath <= 0) { endPull(); quiet = 0; nextBreath = 17 + random() * 7; } }
    else if (quiet > nextBreath) {
      breathCount++;
      if (breathCount % 3 === 2) { launchSwell(-1.5 + random() * 2, -11, 0.42); launchSwell(1 - random() * 3, -13, 0.34); quiet = 0; nextBreath = 13; }
      else { breath = breathCount % 4 === 1 ? 1.55 : 1.9; beginPull(breathCount === 1 ? -1.1 : -2 + random() * 3); }
    }
  }

  function feedUniforms() {
    shared.uTime.value = clock;
    shared.uEye.value.copy(eye);
    shared.uLean.value = lean;
    shared.uTongue.value.z = tongue.reach;
    shared.uGate.value.z = gate.up;
    for (let i = 0; i < COLS; i++) shared.uCol.value[i].set(front[i], height[i], curl[i], foam[i]);
    swells.forEach((s, i) => shared.uSwell.value[i].set(s.x, s.z, s.amp, s.width));
    rings.forEach((r, i) => shared.uRing.value[i].set(r.x, r.m, r.age, r.power * (1 - smooth(0.3, 2.1, r.age))));
  }

  function update(frame) {
    const dt = clamp(frame.dt || 0, 0, 0.05);
    clock += dt;
    readHand(frame, dt);
    if (frame.pressed) touch(frame);
    if (pressing && (frame.down || frame.pressed)) follow(frame, dt);
    if (pressing && (frame.released || (!frame.down && !frame.pressed))) letGo();
    breathe(dt);

    const steps = Math.max(1, Math.ceil(dt / 0.0125)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (drawing) drawAge += h; else freeTime += h;
      stepSea(h); stepSwells(h); stepTongue(h);
      stepThings(h);
    }
    stepGate(dt);
    bells?.advance(dt);
    for (const r of rings) r.age += dt;

    if (drawing && !rillsDrawn && along(pull, drawX) > 0.14) { rillsDrawn = true; spawnRills(6, drawX, 3); }
    if (!drawing && !rillsDrained && freeTime > 0.6 && along(front, drawX) > REST + 0.35 && along(frontV, drawX) < -0.05) { rillsDrained = true; spawnRills(clamp(Math.round(2 + surgePower * 1.6), 2, 10), drawX, 3.2); }
    sortSand();
    stepRills();
    // A slow tide smooths the sand over a few quiet minutes, so there is always clean ground to write on.
    healing += dt;
    if (healing > 1.5) { for (let k = 0; k < total; k++) if (cut[k] > 0) cut[k] = cut[k] > 0.0015 ? cut[k] * 0.991 : 0; healing = 0; bedDirty = true; }
    if (bedDirty && --bedWait <= 0) { refreshBed(); bedDirty = false; bedWait = 2; }

    stepGardens(dt); stepWalkers(dt); stepSwimmers(dt); stepBirds(dt); stepFlecks(dt);
    feedUniforms();
    if (grabbed) return beam.set(grabbed.x, grabbed.y, grabbed.z).applyMatrix4(root.matrixWorld);
    return undefined;
  }

  refreshBed();
  feedUniforms();
  return { update };
}
