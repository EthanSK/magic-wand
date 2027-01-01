import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Zone 19, The Hillside. The visitor should first see a pretty slope at dawn, then notice it is
// breathing, then earn its trust by touching it gently until it looks back at them.
// One law runs everything: how you move decides how it feels about you, and it remembers.
// Every plant, pool, perch, stone and eyelid is stored in the animal's own resting coordinates and
// goes through the same movement function (hsMove in the shaders, carry in script), so nothing can
// slide across the skin. — Claude Opus 5.6

const DEG = Math.PI / 180;

// The head lies along x like a log: rump to the left, muzzle falling away to the right. Rolling is a
// turn about this line, which is how the other flank comes into the sun. — Claude Opus 5.6
const AXIS_Y = -4.3;
const AXIS_Z = -4.4;
const FLANK_ROLL = -75 * DEG;
const GAZE_ROLL = -43 * DEG;
const GAZE_LIFT = 1.3;

// At rest the eye points mostly at the sky, up on the crest, so the visitor sees it edge-on as a long
// ridge of rock. To look at them the whole head has to tip forward and rise, which is what makes the
// hill become an animal. Its plane also leans along the taper of the head (EYE_SLANT), so both corners
// lie flush with the moss and give nothing away. — Claude Opus 5.6
const EYE_PHI = 74 * DEG;
const EYE_AIM = 56 * DEG;
const EYE_SLANT = .15;
const EYE_X = -.35;
const EYE_W = 2.05;
const RIM_X = 2.38;
const RIM_UP = 1.32;
const RIM_LOW = 1.2;

const LEAN_SPREAD = 2.1;
const TOUCHES = 16;
// Three ways the skin can move after a touch: a slow stroke, a shiver, and the great ring that
// answers a soft tap. The shader and the script read this one table. — Claude Opus 5.6
const WAVES = [
  { speed: .9, width: .33, amp: .062, fade: .95, beat: 1.9 },
  { speed: 4.2, width: .55, amp: .05, fade: 2.6, beat: 7 },
  { speed: 1.75, width: .55, amp: .085, fade: .38, beat: 2.2 },
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const sq = v => v * v;
const num = v => v.toFixed(5);

const girth = x => (5.3 - .185 * x - .0116 * x * x)
  * Math.sqrt(Math.max(.0004, 1 - sq(Math.max(x - 6.4, 0) / 3.5)));

const EYE_R = girth(EYE_X) + .1;
const EYE = { x: EYE_X, y: EYE_R * Math.sin(EYE_PHI), z: EYE_R * Math.cos(EYE_PHI) };
const OUT_Y = Math.sin(EYE_AIM);
const OUT_Z = Math.cos(EYE_AIM);
const UP_Y = Math.cos(EYE_AIM);
const UP_Z = -Math.sin(EYE_AIM);

// Shape of the closed eyeball in the eye plane, without its slant or the clear bulge over the iris.
const ballRest = (x, y) => 2.4 * Math.sqrt(Math.max(.02, 1 - x * x / 11.56 - y * y / 5.76)) - 1.98;

// Pools keep an irregular shore. The bowl in the terrain and the water sheet both use this outline.
const shore = (angle, seed) => 1 + .12 * Math.sin(2 * angle + seed) + .07 * Math.sin(3 * angle + seed * 1.7);

/* ------------------------------------------------------------------ shared shader pieces */

const AIR = `
uniform sampler2D uNoise;
uniform float uTime;
const vec3 HS_SUN=vec3(-.8782,.3676,.3063);
float hsSq(float v){return v*v;}
float hsNoise(vec3 x){
  vec3 p=floor(x),f=fract(x);
  f=f*f*(3.-2.*f);
  vec2 uvq=(p.xy+vec2(37.,17.)*p.z)+f.xy;
  vec2 rg=textureLod(uNoise,(uvq+.5)/256.,0.).yx;
  return mix(rg.x,rg.y,f.z);
}
vec3 hsSky(vec3 d){
  float e=d.y;
  vec3 c=mix(vec3(1.,.735,.575),vec3(.955,.520,.500),smoothstep(0.,.085,e));
  c=mix(c,vec3(.70,.455,.600),smoothstep(.06,.19,e));
  c=mix(c,vec3(.335,.405,.690),smoothstep(.15,.46,e));
  c=mix(c,vec3(.60,.47,.58),smoothstep(0.,.22,-e));
  float g=max(dot(normalize(d.xz+vec2(.0001,0.)),vec2(-.62,-.785)),0.);
  return c+vec3(.34,.17,.06)*pow(g,5.)*exp(-abs(e)*9.);
}
vec3 hsAir(vec3 c,vec3 w){
  vec3 v=w-cameraPosition;
  float d=max(length(v),.001);
  v/=d;
  float f=1.-exp(-pow(d*.0205,1.75));
  float low=(1.-smoothstep(-4.2,-1.6,w.y))*smoothstep(5.,13.,d)*.55;
  f+=(1.-f)*low;
  return mix(c,hsSky(vec3(v.x,max(v.y,.018),v.z)),f);
}
vec3 hsFinish(vec3 c){
  c=max(c,vec3(0.));
  vec3 over=max(c-.6,vec3(0.));
  return min(c,vec3(.6))+.4*(1.-exp(-over/.4));
}
vec3 hsLit(vec3 alb,vec3 n,float sh,float ao,float wrap){
  float k=clamp((dot(n,HS_SUN)+wrap)/(1.+wrap),0.,1.);
  vec3 sky=mix(vec3(.50,.34,.36),vec3(.46,.55,.86),.5+.5*n.y)*ao;
  return alb*(vec3(2.75,1.86,1.32)*k*sh+sky);
}
`;

const TURN = `
#ifndef BACK
uniform float uRoll;
vec3 hsTurn(vec3 v){float c=cos(uRoll),s=sin(uRoll);return vec3(v.x,v.y*c+v.z*s,v.z*c-v.y*s);}
#else
vec3 hsTurn(vec3 v){return v;}
#endif
`;

const wave4 = w => `vec4(${num(w.speed)},${num(w.width)},${num(w.amp)},${num(w.fade)})`;

// Keep the breathing rhythm, sigh and touch envelopes shared between the
// surface shader, the perching birds and the tip of the beam. — GPT-6.3 Astra
const breathShape = {
  delay:.13, inflection:.42, falloff:.42, start:-1, end:6.5,
  origin:-6, travel:.09, rise:1.8, crest:2.3, settle:5.6
};
const waveShape = { threshold:.001, life:9, attack:12, falloff:.18, epsilon:.0001 };

// hsMove is the whole animal: breath, answering sigh, the lean towards the hand and the travelling
// touches. BACK marks its far shoulder, tail and near paw, which only breathe. — Claude Opus 5.6
const MOVE = `
uniform float uBreath,uBreathAmp,uSighAge,uSighAmp,uLift;
float hsSwell(float x){
  float p=uBreath-x*${num(breathShape.delay)};
  float b=sin(p+${num(breathShape.inflection)}*sin(p))*uBreathAmp*
    (1.-${num(breathShape.falloff)}*smoothstep(${num(breathShape.start)},${num(breathShape.end)},x));
  float a=uSighAge-${num(breathShape.travel)}*(x-(${num(breathShape.origin)}));
  return b+uSighAmp*smoothstep(0.,${num(breathShape.rise)},a)*
    (1.-smoothstep(${num(breathShape.crest)},${num(breathShape.settle)},a));
}
#ifdef BACK
vec3 hsMove(vec3 p,vec3 n,out vec3 nn,out float cr){
  nn=n;cr=0.;
  return p+normalize(n+vec3(0.,1.3,0.))*hsSwell(${num(breathShape.origin)})*BACK;
}
vec3 hsWorld(vec3 q){return q;}
#else
uniform vec3 uLeanP,uLeanV;
uniform vec4 uTouch[${TOUCHES}];
uniform vec2 uTouchK[${TOUCHES}];
vec3 hsMove(vec3 p,vec3 n,out vec3 nn,out float cr){
  vec3 er=normalize(vec3(0.,p.y,p.z)+vec3(0.,.00001,0.));
  float h=hsSwell(p.x);
  vec3 g=vec3(0.);
  cr=0.;
  for(int i=0;i<${TOUCHES};i++){
    float s=uTouchK[i].x,kd=uTouchK[i].y,age=uTime-uTouch[i].w;
    if(s<${num(waveShape.threshold)}||age<0.||age>${num(waveShape.life)}) continue;
    vec4 w=kd<.5?${wave4(WAVES[0])}:kd<1.5?${wave4(WAVES[1])}:${wave4(WAVES[2])};
    float beat=kd<.5?${num(WAVES[0].beat)}:kd<1.5?${num(WAVES[1].beat)}:${num(WAVES[2].beat)};
    vec3 dv=p-uTouch[i].xyz;
    float d=length(dv)+${num(waveShape.epsilon)};
    float x=(d-w.x*age)/w.y;
    float env=exp(-x*x-w.w*age)*min(age*${num(waveShape.attack)},1.)*s/(1.+d*${num(waveShape.falloff)});
    float cx=cos(beat*x);
    h+=w.z*env*cx;
    g+=(dv/d)*w.z*env*(-2.*x*cx-beat*sin(beat*x))/w.y;
    cr+=env*cx;
  }
  vec3 lv=p-uLeanP;
  float le=exp(-dot(lv,lv)/${num(LEAN_SPREAD)});
  g-=lv*(2./${num(LEAN_SPREAD)})*dot(uLeanV,er)*le;
  nn=normalize(n-(g-er*dot(g,er)));
  return p+er*h+uLeanV*le;
}
vec3 hsWorld(vec3 q){return hsTurn(q)+vec3(0.,${num(AXIS_Y)}+uLift,${num(AXIS_Z)});}
#endif
`;

const FRAME = `
const vec3 EYE=vec3(${num(EYE.x)},${num(EYE.y)},${num(EYE.z)});
const vec3 EUP=vec3(0.,${num(UP_Y)},${num(UP_Z)});
const vec3 EOUT=vec3(0.,${num(OUT_Y)},${num(OUT_Z)});
`;

// Lids and eyeball share these curves. At uOpen 0 both margins sit on one crooked seam, which is what
// reads as a crevice in rock. The iris pushes the lids out as it moves underneath. — Claude Opus 5.6
const LIDS = `
uniform float uOpen;
uniform vec2 uGaze;
float hsSeam(float c){float k=max(1.-c*c,0.);return k*(-.16+.055*sin(c*6.3+.7)+.03*sin(c*15.));}
float hsLidUp(float c){
  float k=max(1.-c*c,0.);
  return mix(hsSeam(c),.93*pow(k,.56)*(1.+.09*c),uOpen);
}
float hsLidLow(float c){
  float k=max(1.-c*c,0.);
  return mix(hsSeam(c),-.75*pow(k,.74)*(1.-.07*c),uOpen*.94);
}
float hsBall(vec2 e){
  float q=max(1.-e.x*e.x/11.56-e.y*e.y/5.76,.02);
  vec2 d=(e-uGaze)/1.04;
  float b=max(1.-dot(d,d),0.);
  return 2.4*sqrt(q)-1.98+.17*b*b-${num(EYE_SLANT)}*e.x;
}
vec3 hsLid(float psi,float t,vec3 rim){
  float c=cos(psi),s=sin(psi);
  vec2 m=vec2(${num(EYE_W)}*c,s>=0.?hsLidUp(c):hsLidLow(c));
  vec2 e=mix(m,rim.xy,t);
  float r=clamp(t/.1,0.,1.);
  float z=hsBall(e)-.02+.115*r*(2.-r);
  float u=max(s,0.),l=max(-s,0.);
  z+=u*mix(.30,1.,uOpen)*(.15*exp(-hsSq((t-.40)/.13))-.06*exp(-hsSq((t-.62)/.07)));
  z+=l*.07*exp(-hsSq((t-.36)/.17));
  return vec3(e,mix(z,rim.z,smoothstep(.55,1.,t)));
}
`;

const END = `
  gl_FragColor=vec4(hsFinish(hsAir(c,vW)),1.);
  #include <colorspace_fragment>
}`;

/* ------------------------------------------------------------------ skin, lids and eye */

const GROUND_VERTEX = AIR + TURN + MOVE + FRAME + `
#ifdef LID
${LIDS}
attribute vec3 aRim,aRimD;
attribute vec4 aRimM;
varying vec2 vLid;
#else
attribute vec4 aMask;
#endif
#ifdef HOLE
attribute float aCare;
#endif
#ifdef BACK
uniform float uTail;
#endif
varying vec3 vP,vN,vW;
varying vec4 vM;
varying float vCrest,vCare;
void main(){
  vec3 nn;float cr;
  vCare=0.;
#ifdef LID
  float psi=position.x,t=position.y;
  vec3 a=hsLid(psi,t,aRim);
  vec3 b=hsLid(psi+.014,t,aRim+aRimD*.014);
  vec3 d=hsLid(psi,t+.012,aRim);
  vec3 ln=normalize(cross(d-a,b-a)+vec3(0.,0.,.000004));
  vec3 rest=EYE+vec3(a.x,0.,0.)+EUP*a.y+EOUT*a.z;
  vec3 rn=vec3(ln.x,0.,0.)+EUP*ln.y+EOUT*ln.z;
  float c0=cos(psi);
  vec3 skin=mix(vec3(${num(EYE_W)}*c0,max(1.-c0*c0,0.)*-.16,.35),aRim,t);
  vP=EYE+vec3(skin.x,0.,0.)+EUP*skin.y+EOUT*skin.z;
  vM=mix(vec4(.74,.95,0.,0.),aRimM,smoothstep(.6,1.,t));
  vLid=vec2(psi,t);
  vec3 q=hsMove(rest,rn,nn,cr);
#else
  vec3 q=hsMove(position,normal,nn,cr);
  vP=position;vM=aMask;
#endif
#ifdef BACK
  q.y+=uTail*aMask.z;vM.z=0.;
#endif
#ifdef HOLE
  vCare=aCare;
#endif
  vCrest=clamp(cr,-1.,1.);
  vN=hsTurn(nn);
  vW=hsWorld(q);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

// Moss is drawn as rounded cushions with creases between them. Rock is drawn as long bedding lines,
// and the same lines are the wrinkles of the eyelids: that is the disguise. — Claude Opus 5.6
const GROUND_FRAGMENT = AIR + TURN + FRAME + `
uniform vec3 uHand;
uniform float uHandI,uTrust,uSpill;
#ifdef LID
uniform float uOpen;
varying vec2 vLid;
#endif
varying vec3 vP,vN,vW;
varying vec4 vM;
varying float vCrest,vCare;
float hsCushion(vec3 p){
  return abs(2.*hsNoise(p*3.3)-1.)*.55+abs(2.*hsNoise(p*8.7+5.)-1.)*.30+hsNoise(p*25.)*.15;
}
float hsStrata(vec3 p){
  float y=dot(p,EUP),w=hsNoise(p*1.3);
  float a=abs(2.*hsNoise(vec3(p.x*.8,y*6.2+w*1.6,p.x*.2))-1.);
  float b=abs(2.*hsNoise(vec3(p.x*2.6+7.,y*15.+w*2.2,3.))-1.);
  return sqrt(a)*.6+b*.28+hsNoise(p*19.)*.12;
}
float hsRelief(vec3 p,float rk){
  if(rk<.02) return hsCushion(p);
  if(rk>.98) return hsStrata(p);
  return mix(hsCushion(p),hsStrata(p),rk);
}
void main(){
#ifdef HOLE
  vec3 ee=vP-EYE;
  vec2 er=vec2(ee.x,dot(ee,EUP));
  er/=vec2(${num(RIM_X)},er.y>0.?${num(RIM_UP)}:${num(RIM_LOW)});
  if(dot(er,er)<.955&&dot(ee,EOUT)>-1.3) discard;
#endif
  float patchy=hsNoise(vP*4.1+17.),spread=.42;
#ifdef LID
  // Islands of moss grow on the closed lids too, and stay there when they lift.
  spread=mix(.95,.42,smoothstep(.6,1.,vLid.y));
#endif
  float rock=smoothstep(.34,.66,vM.x+(patchy-.5)*spread);
  vec3 gr=vec3(0.);
  float h=0.;
  for(int k=0;k<4;k++){
    vec3 o=k==0?vec3(1.,-1.,-1.):k==1?vec3(-1.,-1.,1.):k==2?vec3(-1.,1.,-1.):vec3(1.);
    float v=hsRelief(vP+o*.018,rock);
    gr+=o*v;h+=v*.25;
  }
  gr/=.072;
  vec3 Nr=normalize(vN),V=normalize(cameraPosition-vW);
  vec3 g=hsTurn(gr);
  vec3 N=normalize(Nr-(g-Nr*dot(g,Nr))*mix(.036,.044,rock));

  float big=hsNoise(vP*.6+11.),mid=hsNoise(vP*1.9);
  vec3 moss=mix(vec3(.040,.112,.064),vec3(.150,.250,.060),smoothstep(.25,.8,mid*.55+big*.5));
  moss=mix(moss,vec3(.36,.39,.100),smoothstep(.35,.85,h)*(.42+.28*uTrust));
  moss=mix(moss,vec3(.42,.135,.185),vM.w*(.30+.6*h));
  moss=mix(moss,vec3(.17,.34,.075),vCare*.45);
  moss*=.80+.40*hsNoise(vP*52.);
  float bloom=smoothstep(.79,.86,hsNoise(vP*17.+2.))*vCare;
  moss=mix(moss,vec3(.85,.56,.62),bloom*.8);
  vec3 stone=mix(vec3(.140,.108,.130),vec3(.44,.350,.350),h*.8+.2*big);
  float lichen=smoothstep(.60,.72,hsNoise(vP*2.6+40.))*smoothstep(.35,.6,hsNoise(vP*14.));
  stone=mix(stone,vec3(.43,.42,.28),lichen*.55);
  vec3 alb=mix(moss,stone,rock);
  // Distrust drains the green a little, so a jab is visible in the whole hill.
  alb=mix(vec3(dot(alb,vec3(.33))),alb,.68+.32*smoothstep(0.,.4,uTrust));

  float wet=vM.z;
  float gloss=0.;
  float ao=mix(.5,1.,vM.y)*(.58+.55*h),sh=vM.y;
#ifdef LID
  float t=vLid.y,upper=smoothstep(-.1,.3,sin(vLid.x));
  float bare=(1.-smoothstep(.03,.14,t))*smoothstep(.02,.16,uOpen);
  alb=mix(alb,vec3(.215,.078,.074),bare);
  gloss=bare;
  ao*=.35+.65*smoothstep(0.,.06,t);
  ao*=1.-.55*uOpen*upper*exp(-hsSq((t-.62)/.055));
  sh*=1.-.40*uOpen*upper*smoothstep(.5,.8,t);
#endif
  alb*=1.-.38*wet;
  vec3 c=hsLit(alb,N,sh,ao,mix(.30,.12,rock));
  // Velvet edge: thousands of moss tips catching the low sun along every contour.
  float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
  c+=mix(alb*2.0,vec3(.20,.17,.16),.25)*rim*(1.-rock*.7)*sh
    *(vec3(1.5,1.0,.80)*clamp(dot(Nr,HS_SUN)+.45,0.,1.)+vec3(.20,.25,.40));
  c*=1.+vCrest*.85;
  vec3 hv=uHand-vW;
  c+=alb*vec3(1.9,1.62,1.45)*uHandI*exp(-dot(hv,hv)*1.5)*(.55+.45*clamp(dot(N,normalize(hv+V*1.2)),0.,1.));
  vec3 R=reflect(-V,N);
  float fr=.04+.96*pow(1.-clamp(dot(N,V),0.,1.),5.);
  float shine=max(gloss*.9,wet*.55);
  float run=smoothstep(.50,.78,hsNoise(vec3(vP.x*10.,atan(vP.y,vP.z)*9.+uTime*2.6,4.)));
  shine+=wet*uSpill*run*1.3;
  c+=hsSky(vec3(R.x,abs(R.y),R.z))*shine*(fr+.10)+vec3(1.4,1.1,.95)*shine*pow(max(dot(R,HS_SUN),0.),40.);
` + END;

const EYE_VERTEX = AIR + TURN + MOVE + FRAME + LIDS + `
varying vec2 vE;
varying vec3 vW;
void main(){
  vec2 e=position.xy;
  vec3 nn;float cr;
  vec3 rest=EYE+vec3(e.x,0.,0.)+EUP*e.y+EOUT*hsBall(e);
  vE=e;
  vW=hsWorld(hsMove(rest,EOUT,nn,cr));
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

// The eye is the craft centre of the zone. A clear dome bends the view before it reaches an iris set
// well behind it, so the fibres shift against each other as the camera or the gaze moves. The pupil is
// the museum's seed: a teardrop with six bronze ribs and a faint amber heart that breathes every four
// seconds. It must read as calm and very old. — Claude Opus 5.6
const EYE_FRAGMENT = AIR + TURN + FRAME + LIDS + `
uniform vec3 uHand;
uniform float uHandI,uPupil;
varying vec2 vE;
varying vec3 vW;
void main(){
  vec2 e=vE;
  float sq=sqrt(max(1.-e.x*e.x/11.56-e.y*e.y/5.76,.02));
  vec2 d=(e-uGaze)/1.04;
  float b=max(1.-dot(d,d),0.);
  float z=2.4*sq-1.98+.17*b*b;
  vec2 sl=-2.4*vec2(e.x/11.56,e.y/5.76)/sq-.654*b*d-vec2(${num(EYE_SLANT)},0.);
  vec3 n=normalize(vec3(-sl,1.));
  vec3 up=hsTurn(EUP),front=hsTurn(EOUT);
  vec3 V=normalize(cameraPosition-vW);
  vec3 v=normalize(vec3(V.x,dot(V,up),max(dot(V,front),.05)));
  vec3 r=refract(-v,n,.75);
  float zi=2.4*sqrt(max(1.-uGaze.x*uGaze.x/11.56-uGaze.y*uGaze.y/5.76,.02))-1.98-.17;
  float k=max(z-zi,0.)/max(-r.z-${num(EYE_SLANT)}*r.x,.3);
  vec2 i=(e+r.xy*k-uGaze)/.98;
  float rr=length(i);
  vec2 dr=i/max(rr,.001);
  float ph=.50*uPupil,pw=.30*uPupil;
  float pr=1./length(dr/vec2(pw,ph));
  float rho=clamp((rr-pr)/max(1.-pr,.1),0.,1.);

  float wob=hsNoise(vec3(dr*3.,rho*3.+4.))-.5;
  vec2 dw=normalize(dr+vec2(-dr.y,dr.x)*wob*.17);
  float f1=1.-abs(2.*hsNoise(vec3(dw*11.,rho*1.3))-1.);
  float f2=1.-abs(2.*hsNoise(vec3(dw*25.+9.,rho*2.1+3.))-1.);
  vec2 i2=(e+r.xy*(k+.16)-uGaze)/.98;
  float f3=1.-abs(2.*hsNoise(vec3(normalize(i2+vec2(.0003))*44.,length(i2)*2.4+7.))-1.);
  float fib=f1*f1*.52+f2*f2*.36+f3*.24;
  float crypt=smoothstep(.55,.78,hsNoise(vec3(dw*5.5,rho*4.+11.)))*smoothstep(.10,.30,rho)*(1.-smoothstep(.65,.90,rho));
  float pulse=.5+.5*sin(uTime*1.5708);
  pulse*=pulse;

  vec3 iris=mix(vec3(1.,.50,.085),vec3(.52,.165,.024),smoothstep(.05,.85,rho));
  iris*=.36+1.18*fib;
  iris=mix(iris,vec3(.105,.042,.016),crypt*.75);
  iris+=vec3(.72,.42,.12)*(1.-smoothstep(0.,.10,abs(rho-.22-.2*wob)))*(.35+.45*f2);
  iris*=.34+.66*smoothstep(0.,.10,rho);
  iris*=1.-.88*smoothstep(.72,1.0,rr);
  // Sun entering the dome on the left pools on the far side of the iris, as it does in a real eye.
  float pool=smoothstep(-.9,.95,dot(i,vec2(.74,-.52)));
  iris*=(.46+1.05*pool)*(1.18+.12*pulse);

  vec2 ip=(e+r.xy*(k+.05)-uGaze)/.98;
  float yy=ip.y/ph;
  float th=acos(clamp(yy,-1.,1.));
  float w=pw*sin(th)*pow(max(sin(th*.5),0.),1.5)/.70;
  float pup=(1.-smoothstep(-.020,.024,abs(ip.x)-w))*(1.-smoothstep(.985,1.0,abs(yy)));
  float ux=clamp(ip.x/max(w,.002),-1.,1.);
  float rib=smoothstep(.70,.98,cos(asin(ux)*6.));
  vec3 pc=vec3(.010,.006,.005)+vec3(.105,.042,.016)*rib*.50+vec3(1.,.451,.063)*(1.-rib)*(1.-ux*ux)*(.012+.075*pulse);

  vec3 Nw=normalize(vec3(n.x,0.,0.)+up*n.y+front*n.z);
  vec3 sc=mix(vec3(.31,.190,.160),vec3(.125,.058,.054),smoothstep(1.0,1.9,abs(e.x)));
  float vein=1.-abs(2.*hsNoise(vec3(e.x*3.+hsNoise(vec3(e*5.,1.)),e.y*8.,2.))-1.);
  sc=mix(sc,vec3(.34,.085,.075),smoothstep(.90,1.,vein)*.45);
  sc=hsLit(sc,Nw,.85,1.,.35)*.62;

  float cc=clamp(e.x/${num(EYE_W)},-1.,1.);
  float du=hsLidUp(cc)-e.y,dl=e.y-hsLidLow(cc);
  float shade=mix(.20,1.,smoothstep(0.,.52,du))*mix(.50,1.,smoothstep(0.,.13,dl));
  vec3 c=mix(mix(iris,pc,pup),sc,smoothstep(.92,1.05,rr));
  c*=shade;
  // Before it trusts you fully, the seam lets out one thread of this amber.
  c+=vec3(.95,.42,.07)*(1.-smoothstep(.04,.30,uOpen))*(1.-smoothstep(.7,1.2,rr))*(.30+.5*fib);

  Nw=normalize(Nw+up*(hsNoise(vec3(e*7.,uTime*.12))-.5)*.022);
  vec3 R=reflect(-V,Nw);
  float fr=.03+.97*pow(1.-clamp(dot(Nw,V),0.,1.),5.);
  float clear=smoothstep(.01,.22,du);
  vec3 env=hsSky(R)*(.55+.45*smoothstep(-.02,.05,R.y-.05*hsNoise(vec3(R.x*9.,0.,2.))));
  c+=env*(fr*.9+.030+.055*smoothstep(.12,.55,R.y))*clear;
  vec3 K=vec3(-.5714,.6452,.5069);
  vec3 K1=normalize(cross(vec3(0.,1.,0.),K)),K2=cross(K,K1);
  vec2 kc=vec2(dot(R,K1),dot(R,K2));
  float catchl=step(0.,dot(R,K))*(1.-smoothstep(.15,.25,length(kc*vec2(1.,1.35))));
  c+=vec3(1.45,1.22,1.12)*catchl*(.72+1.4*kc.y)*clear;
  vec3 H=normalize(uHand+vec3(0.,.25,1.5)-vW);
  c+=vec3(1.1,.98,.86)*pow(max(dot(R,H),0.),420.)*uHandI*clear;
  // The wet edge: a thin tear lying along the lower lid, and a fainter one above.
  float tear=exp(-hsSq((dl-.032)/.017))*(.45+.55*hsNoise(vec3(e.x*4.,uTime*.05,8.)));
  tear+=.30*exp(-hsSq((du-.024)/.013));
  c+=hsSky(vec3(-.35,.32,.88))*tear*.62*smoothstep(.04,.2,uOpen);
` + END;

const LASH_VERTEX = AIR + TURN + MOVE + FRAME + LIDS + `
attribute vec4 aLash;
attribute vec3 aRim;
varying vec3 vC,vW;
void main(){
  vec3 nn;float cr;
  float psi=aLash.x,len=aLash.y,l=position.y,top=step(0.,sin(psi));
  vec3 a=hsLid(psi,.055,aRim);
  vec3 dir=normalize(vec3(aLash.z*.55,mix(-.55,.05,top),1.));
  vec3 at=a+dir*l*len+vec3(0.,-1.,0.)*l*l*len*mix(.35,.62,top);
  at.x+=position.x*(1.-l)*.020+sin(uTime*.8+psi*5.)*l*l*len*.05;
  vec3 rest=EYE+vec3(at.x,0.,0.)+EUP*at.y+EOUT*at.z;
  vW=hsWorld(hsMove(rest,EOUT,nn,cr));
  vec3 straw=mix(vec3(.20,.16,.075),vec3(.10,.17,.06),aLash.w);
  vC=hsLit(straw*(.45+.75*l),normalize(hsTurn(EOUT)+vec3(-.5,.4,0.)),1.,1.,.4);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const PLAIN_FRAGMENT = AIR + `
varying vec3 vC,vW;
void main(){
  vec3 c=vC;
` + END;

/* ------------------------------------------------------------------ plants */

const PLANT_TOP = AIR + TURN + MOVE + `
uniform vec3 uHand;
uniform float uHandI,uTrust,uHackle;
attribute vec3 aAnchor,aUp;
attribute vec4 aVar;
varying vec3 vC,vW;
float hsWind(vec3 p){return hsNoise(vec3(p.x*.7-uTime*.55,p.y*.6,p.z*.7+uTime*.1));}
`;

// Grass shows the invisible part of each touch: it combs over along the slope of a passing ripple,
// reaches for a trusted hand and stands up like hackles after a jab. — Claude Opus 5.6
const GRASS_VERTEX = PLANT_TOP + `
void main(){
  vec3 nn;float cr;
  vec3 q=hsMove(aAnchor,aUp,nn,cr);
  vec3 root=hsWorld(q),n0=hsTurn(aUp),n=hsTurn(nn);
  vec3 up=normalize(mix(n,vec3(0.,1.,0.),.5)+vec3(0.,0.,.12));
  vec3 sx=normalize(cross(up,vec3(0.,.15,1.))),sz=cross(sx,up);
  float cy=cos(aVar.x),sy=sin(aVar.x),y=position.y;
  vec3 l=vec3(position.x*cy-position.z*sy,y,position.x*sy+position.z*cy);
  float size=aVar.y*(1.+uHackle*.5);
  vec3 bend=vec3(.55,0.,.08)*(hsWind(root)-.28)+(n-n0)*2.4;
  vec3 hv=uHand-root;
  bend+=normalize(hv+vec3(0.,0.,.35))*exp(-dot(hv,hv)*1.3)*uHandI*.55*(uTrust*1.3-.2);
  bend+=vec3(sin(uTime*31.+aVar.x*9.),0.,cos(uTime*27.+aVar.x*7.))*.24*uHackle;
  vW=root+(sx*l.x+up*l.y+sz*l.z)*size+bend*y*y*size*.85;
  float big=hsNoise(aAnchor*.6+11.),mid=hsNoise(aAnchor*1.9);
  vec3 low=mix(vec3(.050,.125,.066),vec3(.150,.250,.062),smoothstep(.25,.8,mid*.55+big*.5));
  vec3 tip=mix(vec3(.40,.44,.12),vec3(.52,.30,.24),aVar.z);
  vec3 alb=mix(low,tip,y*y*(.55+.35*uTrust));
  alb=mix(vec3(dot(alb,vec3(.33))),alb,.70+.30*smoothstep(0.,.4,uTrust));
  vec3 N=normalize(up+(sx*l.x+sz*l.z)*.9);
  vC=hsLit(alb,N,.92,.55+.45*y,.45)*(1.+clamp(cr,-1.,1.)*.75);
  vC+=alb*vec3(.9,.62,.42)*y*y*.5;
  vC+=alb*vec3(1.9,1.62,1.45)*uHandI*exp(-dot(hv,hv)*1.5)*(.4+.6*y);
#ifdef SHADE
  vC*=SHADE;
#endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const FLOWER_VERTEX = PLANT_TOP + `
attribute float aPart;
attribute vec3 aTint;
attribute vec2 aDyn;
void main(){
  vec3 nn;float cr;
  vec3 q=hsMove(aAnchor,aUp,nn,cr);
  vec3 root=hsWorld(q),n0=hsTurn(aUp),n=hsTurn(nn);
  vec3 up=normalize(mix(n,vec3(0.,1.,0.),.55));
  float o=aDyn.x,S=aVar.y*aDyn.y,H=aVar.z*aDyn.y;
  vec3 hv=uHand-root;
  float hf=exp(-dot(hv,hv)*1.1)*uHandI;
  vec3 sway=vec3(.5,0.,.1)*(hsWind(root)-.3)+(n-n0)*1.7;
  sway+=normalize(hv+vec3(0.,.1,.5))*hf*.38*uTrust+vec3(sin(uTime*29.+aVar.w*9.),0.,0.)*uHackle*.15;
  vec3 head=root+up*H+sway*H*.6;
  vec3 V=normalize(cameraPosition-head);
  vec3 F=normalize(up*.62+V*.62+HS_SUN*.25+sway*.4);
  vec3 fx=normalize(cross(vec3(0.,1.,.02),F)),fy=cross(F,fx);
  vec3 N,alb;
  float l=position.x,w=position.y;
  if(aPart<.5){
    vec3 side=normalize(cross(up,V));
    vW=root-up*.03*(1.-l)+up*H*l+sway*H*.6*l*l+side*w*(.010+.05*S);
    N=normalize(V+up*.5);
    alb=mix(vec3(.045,.11,.05),vec3(.13,.24,.07),l);
  }else if(aPart<1.5){
    float a=position.z+aVar.x;
    vec3 out1=fx*cos(a)+fy*sin(a),across=fy*cos(a)-fx*sin(a);
    float tilt=mix(1.42,.46-.62*l,o);
    vW=head+S*(out1*l*cos(tilt)+F*(l*sin(tilt)+abs(w)*.55)+across*w*mix(.55,1.,o));
    N=normalize(F*cos(tilt)-out1*sin(tilt)+across*w*1.4);
    alb=mix(aTint*vec3(.62,.42,.52),aTint,smoothstep(.05,.7,l));
    alb=mix(alb,vec3(1.,.93,.90),smoothstep(.6,1.,l)*.30);
  }else{
    float a=position.z;
    vW=head+S*((fx*cos(a)+fy*sin(a))*l*.17+F*(w*.13+.03));
    N=normalize(F+(fx*cos(a)+fy*sin(a))*l);
    alb=vec3(.86,.80,.42);
  }
  vC=hsLit(alb,N,.95,1.,.55)*(1.+clamp(cr,-1.,1.)*.3);
  if(aPart>.5) vC+=alb*vec3(.55,.36,.32)*.35*(1.-clamp(dot(N,HS_SUN),0.,1.));
  vC+=alb*vec3(1.2,1.05,.95)*hf*.6;
#ifdef SHADE
  vC*=SHADE;
#endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const TREE_VERTEX = PLANT_TOP + `
attribute vec3 aKind;
attribute float aGrow;
void main(){
  vec3 nn;float cr;
  vec3 q=hsMove(aAnchor,aUp,nn,cr);
  vec3 root=hsWorld(q),n=hsTurn(nn);
  vec3 up=normalize(mix(n,vec3(0.,1.,0.),.8)+(n-hsTurn(aUp))*.8);
  vec3 sx=normalize(cross(up,vec3(0.,.12,1.))),sz=cross(sx,up);
  float cy=cos(aVar.x),sy=sin(aVar.x);
  vec3 l=vec3(position.x*cy-position.z*sy,position.y,position.x*sy+position.z*cy);
  vec3 ln=vec3(normal.x*cy-normal.z*sy,normal.y,normal.x*sy+normal.z*cy);
  float size=aVar.y*aGrow,y=position.y;
  float gust=hsWind(root+l*.5)-.35;
  vec3 bend=vec3(1.,-.18,.12)*gust*y*y*.16+vec3(sin(uTime*24.+aVar.w*8.),0.,0.)*uHackle*y*y*.03;
  bend+=aKind.x*vec3(sin(uTime*2.1+aKind.z*40.),cos(uTime*1.7+aKind.z*31.),0.)*.010;
  vW=root-up*.035*size+(sx*l.x+up*l.y+sz*l.z)*size+bend*size;
  vec3 N=normalize(sx*ln.x+up*ln.y+sz*ln.z);
  vec3 leaf=mix(vec3(.060,.150,.075),vec3(.24,.30,.085),aKind.z);
  leaf=mix(leaf,mix(vec3(.62,.24,.32),vec3(.92,.60,.64),aKind.z),aVar.z);
  vec3 alb=mix(vec3(.135,.090,.085),leaf,aKind.x);
  vC=hsLit(alb,N,aKind.y,aKind.y,.42);
  vC+=alb*vec3(1.0,.62,.42)*aKind.x*.45*max(dot(N,HS_SUN)+.5,0.);
  vec3 hv=uHand-vW;
  vC+=alb*vec3(1.5,1.3,1.15)*uHandI*exp(-dot(hv,hv)*1.3)*.8;
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

/* ------------------------------------------------------------------ water, stone, sky life */

// Water stays level in a cup that is carried by the skin, slops on its own spring, and runs out down
// the moss when the animal rolls too far. — Claude Opus 5.6
const POOL_VERTEX = AIR + TURN + MOVE + `
attribute vec3 aAnchor,aUp,aCup;
attribute vec4 aDyn;
attribute float aFill;
varying vec2 vQ;
varying vec3 vW,vNw,vT;
varying vec4 vD;
void main(){
  vec3 nn;float cr;
  vec3 root=hsWorld(hsMove(aAnchor,aUp,nn,cr));
  vec3 n=hsTurn(aUp),t2=cross(n,vec3(1.,0.,0.));
  float a=position.y,r=position.x;
  vec2 dirq=vec2(cos(a),sin(a));
  float edge=1.+.12*sin(2.*a+aCup.y)+.07*sin(3.*a+aCup.y*1.7);
  float reach=r*aCup.x*edge*aFill*1.02;
  float lift=-aCup.z*(1.-aFill*aFill)+.006+dot(aDyn.xy,dirq)*r*aCup.x;
  lift+=sin(r*5.-uTime*5.)*length(aDyn.xy)*.05*r;
  vW=root+(vec3(1.,0.,0.)*dirq.x+t2*dirq.y)*reach+n*lift;
  vQ=dirq*r;vD=aDyn;
  vNw=normalize(n-vec3(1.,0.,0.)*aDyn.x-t2*aDyn.y);
  vT=t2;
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const POOL_FRAGMENT = AIR + `
uniform vec3 uHand;
uniform float uHandI;
varying vec2 vQ;
varying vec3 vW,vNw,vT;
varying vec4 vD;
void main(){
  float rr=length(vQ);
  vec2 dq=vQ/max(rr,.001);
  float age=uTime-vD.z,ring=0.;
  if(age>0.&&age<9.) ring=vD.w*cos(24.*(rr-age*.55))*exp(-age*.62)*(1.-smoothstep(age*.55,age*.55+.14,rr));
  vec2 tilt=dq*ring*.42;
  tilt+=(vec2(hsNoise(vec3(vQ*5.+vW.xy,uTime*.5)),hsNoise(vec3(vQ*5.+9.,uTime*.5+4.)))-.5)*(.10+.9*length(vD.xy));
  vec3 N=normalize(vNw+vec3(tilt.x,0.,0.)+vT*tilt.y);
  vec3 V=normalize(cameraPosition-vW);
  vec3 R=reflect(-V,N);
  float fr=.05+.95*pow(1.-clamp(dot(N,V),0.,1.),3.6);
  vec3 env=hsSky(normalize(vec3(R.x,abs(R.y)*.8+.01,R.z)));
  float deep=1.-rr*rr;
  vec3 body=mix(vec3(.30,.40,.27),vec3(.020,.155,.165),smoothstep(.05,.8,deep));
  body*=.85+.30*hsNoise(vec3(vQ*4.,2.));
  vec3 c=mix(body,env,clamp(fr,0.,.9));
  c+=vec3(1.5,1.2,1.0)*pow(max(dot(R,HS_SUN),0.),90.);
  c+=vec3(.95,.82,.80)*max(ring,0.)*.55;
  vec3 hv=uHand-vW;
  c+=body*vec3(1.8,1.5,1.4)*exp(-dot(hv,hv)*1.4)*uHandI;
  c+=vec3(.62,.50,.50)*smoothstep(.84,.93,rr)*(1.-smoothstep(.93,1.,rr))*.5;
  gl_FragColor=vec4(hsFinish(hsAir(c,vW)),(1.-smoothstep(.90,1.,rr))*.97);
  #include <colorspace_fragment>
}`;

const FALL_VERTEX = AIR + TURN + MOVE + `
attribute vec3 aFlow;
varying vec3 vF,vW;
void main(){
  vec3 nn;float cr;
  vF=aFlow;
  vW=hsWorld(hsMove(position,normal,nn,cr));
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const FALL_FRAGMENT = AIR + `
varying vec3 vF,vW;
void main(){
  float u=vF.x,v=vF.y;
  float s=hsNoise(vec3(u*3.2+vF.z*9.,v*2.6-uTime*2.3,vF.z*5.))*.6+hsNoise(vec3(u*8.+vF.z*4.,v*6.-uTime*4.1,2.))*.5;
  s=smoothstep(.32,.80,s);
  vec3 c=mix(vec3(.50,.58,.74),vec3(1.25,1.04,.98),s);
  float a=(.40+.60*s)*(1.-smoothstep(.45,1.,abs(u)+.25*(hsNoise(vec3(v*3.-uTime,u,vF.z))-.5)));
  gl_FragColor=vec4(hsFinish(hsAir(c,vW)),a);
  #include <colorspace_fragment>
}`;

const VILLAGE_VERTEX = AIR + TURN + MOVE + `
attribute vec3 aAnchor;
attribute vec2 aTone;
varying vec3 vN,vW,vP;
varying vec2 vTone;
void main(){
  vec3 nn;float cr;
  vec3 up=normalize(vec3(0.,aAnchor.y,aAnchor.z));
  vW=hsWorld(hsMove(aAnchor,up,nn,cr))+hsTurn(position);
  vN=hsTurn(normal);vP=aAnchor+position;vTone=aTone;
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const VILLAGE_FRAGMENT = AIR + `
uniform vec3 uHand;
uniform float uHandI;
varying vec3 vN,vW,vP;
varying vec2 vTone;
void main(){
  float n=hsNoise(vP*26.),m=hsNoise(vP*9.+3.);
  vec3 alb=mix(vec3(.36,.285,.275),vec3(.66,.545,.500),n*.6+m*.4)*vTone.x;
  alb=mix(alb,vec3(.10,.19,.065),smoothstep(.35,.75,vTone.y+(m-.5)*.8)*.85);
  vec3 c=hsLit(alb,normalize(vN),1.,.9,.12);
  vec3 hv=uHand-vW;
  c+=alb*vec3(1.6,1.4,1.25)*uHandI*exp(-dot(hv,hv)*1.5);
` + END;

const BIRD_VERTEX = AIR + `
attribute vec2 aPart;
attribute vec3 aPos,aFwd;
attribute vec4 aSt;
attribute float aBank;
varying vec3 vC,vW;
void main(){
  vec3 F=normalize(aFwd),R=normalize(cross(vec3(0.,1.,0.),F)),U=cross(F,R);
  U=normalize(U+R*aBank);R=cross(U,F);
  float s=abs(aPart.x),fold=aSt.z;
  vec3 p=position,n=normal;
  if(s>.001){
    float side=sign(aPart.x),ang=.10+aSt.y*sin(aSt.x-s*1.15)*(1.+.35*s);
    vec3 fly=vec3(side*(.06+s*.94*cos(ang)),.04+s*.94*sin(ang),p.z);
    vec3 shut=vec3(side*(.088+.022*sin(s*3.)),.045+p.z*.36,.13-s*.62);
    p=mix(fly,shut,fold);
    n=normalize(mix(vec3(-side*sin(ang),cos(ang),0.),vec3(side,.35,0.),fold));
  }
  if(aPart.y<.05) p.y=mix(-.05,p.y,fold);
  p.y+=fold*.25;
  vW=aPos+(R*p.x+U*p.y+F*p.z)*aSt.w;
  vec3 N=normalize(R*n.x+U*n.y+F*n.z);
  vec3 alb=mix(vec3(.17,.085,.075),vec3(.92,.88,.88),smoothstep(.1,.6,aPart.y));
  alb*=1.-.35*smoothstep(.80,1.,s);
  vC=hsLit(alb,N,.62,.85,.5)+alb*vec3(.20,.12,.12)*smoothstep(.1,.9,s);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const MOTE_VERTEX = AIR + `
attribute vec3 aPos;
attribute vec4 aSpin;
varying vec3 vC,vW;
void main(){
  float a=aSpin.x,b=aSpin.y;
  vec3 p=position;
  p=vec3(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a),p.z);
  p=vec3(p.x,p.y*cos(b)-p.z*sin(b),p.y*sin(b)+p.z*cos(b));
  vW=aPos+p*aSpin.z;
  vec3 N=normalize(vec3(sin(a)*.3,cos(b),sin(b)));
  vec3 alb=mix(vec3(.93,.52,.60),vec3(.97,.90,.88),aSpin.w);
  vC=hsLit(alb,N,.55,.8,.7);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const BIT_VERTEX = AIR + `
attribute vec3 aPos;
attribute vec3 aBit;
varying vec3 vC,vW;
void main(){
  float a=aBit.y;
  vec3 p=vec3(position.x*cos(a)-position.y*sin(a),position.x*sin(a)+position.y*cos(a),position.z);
  vW=aPos+p*aBit.x;
  vec3 alb=mix(vec3(.12,.19,.065),vec3(.26,.15,.12),aBit.z);
  vC=hsLit(alb,normalize(p+vec3(0.,.0001,0.)),1.,1.,.3);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const PUFF_VERTEX = AIR + `
attribute vec4 aPuff;
attribute vec2 aHaze;
varying vec2 vQ,vH;
varying vec3 vW;
void main(){
  vec4 mv=viewMatrix*vec4(aPuff.xyz,1.);
  mv.xy+=position.xy*aPuff.w;
  vQ=position.xy;vH=aHaze;vW=aPuff.xyz;
  gl_Position=projectionMatrix*mv;
}`;

const PUFF_FRAGMENT = AIR + `
varying vec2 vQ,vH;
varying vec3 vW;
void main(){
  float r=length(vQ);
  float n=hsNoise(vec3(vQ*1.7+vH.y*7.,uTime*.16+vH.y))*.6+hsNoise(vec3(vQ*4.1-vH.y*3.,uTime*.24))*.4;
  float a=(1.-smoothstep(.15,1.,r+(n-.5)*.75))*vH.x;
  a*=1.-smoothstep(.86,1.,r);
  vec3 c=mix(vec3(.66,.53,.62),vec3(1.,.82,.76),clamp(n*1.3-.25*vQ.x,0.,1.));
  gl_FragColor=vec4(hsFinish(c),a);
  #include <colorspace_fragment>
}`;

const SKY_VERTEX = `
varying vec3 vD;
void main(){
  vec4 far1=inverse(projectionMatrix)*vec4(position.xy,1.,1.);
  vD=transpose(mat3(viewMatrix))*(far1.xyz/far1.w);
  gl_Position=vec4(position.xy,1.,1.);
}`;

const SKY_FRAGMENT = AIR + `
varying vec3 vD;
void main(){
  vec3 d=normalize(vD);
  vec3 c=hsSky(d);
  float s=hsNoise(vec3(d.x*5.+d.y*9.,d.y*34.,uTime*.006))*.7+hsNoise(vec3(d.x*16.+d.y*20.,d.y*70.,3.+uTime*.004))*.3;
  c=mix(c,vec3(1.,.80,.74),smoothstep(.50,.86,s)*smoothstep(.03,.12,d.y)*.42);
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  gl_FragColor=vec4(hsFinish(c),1.);
  #include <colorspace_fragment>
}`;

const PEAK_VERTEX = `
attribute float aHigh;
varying vec3 vN,vW;
varying float vH;
void main(){vN=normal;vW=position;vH=aHigh;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;

const PEAK_FRAGMENT = AIR + `
varying vec3 vN,vW;
varying float vH;
void main(){
  vec3 g=vec3(0.);
  for(int k=0;k<4;k++){
    vec3 o=k==0?vec3(1.,-1.,-1.):k==1?vec3(-1.,-1.,1.):k==2?vec3(-1.,1.,-1.):vec3(1.);
    vec3 p=vW+o*.09;
    g+=o*(abs(2.*hsNoise(p*.85)-1.)*.75+abs(2.*hsNoise(p*2.3+7.)-1.)*.30);
  }
  vec3 N=normalize(normalize(vN)-g/.36*.42);
  float snow=smoothstep(.22,.46,N.y+.35*(hsNoise(vW*1.4)-.5)+(vH-.5)*.30);
  vec3 alb=mix(vec3(.215,.155,.225),vec3(.93,.87,.90),snow);
  vec3 c=alb*(vec3(1.85,1.05,.82)*max(dot(N,HS_SUN),0.)+vec3(.25,.27,.50)*(.6+.4*N.y));
` + END;

const CLOUD_VERTEX = AIR + `
uniform vec3 uCloud;
varying vec3 vN,vW;
varying float vH;
float hsCloud(vec2 p){
  vec2 q=p*.16+vec2(-uTime*.012,uTime*.004);
  float a=abs(2.*hsNoise(vec3(q,uTime*.010+3.))-1.),b=abs(2.*hsNoise(vec3(q*2.6+5.,uTime*.018))-1.);
  float away=smoothstep(9.,52.,8.-p.y);
  vec2 d=p-uCloud.xy;
  return -4.2+3.3*away+(a*1.45+b*.55)*(1.-.35*away)-uCloud.z*exp(-dot(d,d)*.22)*(1.1+.8*cos(length(d)*2.4));
}
void main(){
  vec2 p=position.xz;
  float h=hsCloud(p),e=.35;
  vN=normalize(vec3(h-hsCloud(p+vec2(e,0.)),e,h-hsCloud(p+vec2(0.,e))));
  vH=h;vW=vec3(p.x,h,p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

// The cloud sea has to lap against a moving body without a hard cut. The body is nearly round, so its
// distance is a formula and the cloud thins out by that instead of needing a depth pass. — Claude Opus 5.6
const CLOUD_FRAGMENT = AIR + `
uniform float uLift;
varying vec3 vN,vW;
varying float vH;
void main(){
  vec3 g=vec3(hsNoise(vW*vec3(.9,.9,.9)+vec3(-uTime*.05,0.,0.)),0.,hsNoise(vW*.9+21.))-.5;
  g+=(vec3(hsNoise(vW*2.3+4.),0.,hsNoise(vW*2.3+33.))-.5)*.6;
  vec3 N=normalize(vN+g*vec3(.75,0.,.75));
  float l=clamp((dot(N,HS_SUN)+.30)/1.30,0.,1.);
  vec3 c=mix(vec3(.42,.375,.59),vec3(1.12,.81,.72),smoothstep(.10,.80,l));
  c*=.90+.12*smoothstep(-4.2,-2.2,vH);
  float x=vW.x;
  float girthG=(5.3-.185*x-.0116*x*x)*sqrt(max(0.,1.-hsSq(max(x-6.4,0.)/3.5)))-smoothstep(8.,10.,x)*3.;
  float clear=length(vec2(vW.y-(${num(AXIS_Y)}+uLift),vW.z-(${num(AXIS_Z)})))-girthG;
  float a=smoothstep(.05,1.25,clear+(hsNoise(vW*1.1+vec3(uTime*.06,0.,0.))-.5)*.7);
  gl_FragColor=vec4(hsFinish(hsAir(c,vW)),a);
  #include <colorspace_fragment>
}`;

/* ------------------------------------------------------------------ geometry helpers */

function geometry(index, attributes, instanced = null, count = 0) {
  const g = instanced ? new T.InstancedBufferGeometry() : new T.BufferGeometry();
  g.setIndex(index);
  for (const [name, [data, size]] of Object.entries(attributes)) {
    g.setAttribute(name, new T.BufferAttribute(data instanceof Float32Array ? data : new Float32Array(data), size));
  }
  if (instanced) {
    for (const [name, [data, size]] of Object.entries(instanced)) {
      g.setAttribute(name, new T.InstancedBufferAttribute(data, size));
    }
    g.instanceCount = count;
  }
  // Shaders move everything, so bounds are fixed by hand and culling stays off.
  g.boundingSphere = new T.Sphere(new T.Vector3(), 60);
  return g;
}

function gridIndex(cols, rows) {
  const index = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, d = a + cols + 1;
      index.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }
  return index;
}

function tuftShape(blades, rnd) {
  const position = [], index = [];
  for (let b = 0; b < blades; b++) {
    const a = (b + rnd(-.3, .3)) / blades * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const tall = rnd(.68, 1), wide = rnd(.055, .085), splay = rnd(.25, .55), first = position.length / 3;
    for (const [y, w] of [[0, 1], [.52, .72], [1, 0]]) {
      const out = .10 + splay * y * y;
      const cx = ca * out, cz = sa * out;
      if (w > 0) {
        position.push(cx - sa * wide * w, y * tall, cz + ca * wide * w, cx + sa * wide * w, y * tall, cz - ca * wide * w);
      } else position.push(cx, y * tall, cz);
    }
    index.push(first, first + 1, first + 3, first, first + 3, first + 2, first + 2, first + 3, first + 4);
  }
  return { position, index };
}

function flowerShape() {
  const position = [], part = [], index = [];
  const put = (l, w, a, p) => { position.push(l, w, a); part.push(p); return part.length - 1; };
  for (let k = 0; k < 3; k++) { put(k / 2, -.5, 0, 0); put(k / 2, .5, 0, 0); }
  for (let k = 0; k < 2; k++) index.push(k * 2, k * 2 + 1, k * 2 + 3, k * 2, k * 2 + 3, k * 2 + 2);
  for (let p = 0; p < 5; p++) {
    const a = p / 5 * Math.PI * 2;
    const base = put(.04, 0, a, 1);
    const l1 = put(.42, -.21, a, 1), c1 = put(.44, 0, a, 1), r1 = put(.42, .21, a, 1);
    const l2 = put(.80, -.24, a, 1), c2 = put(.82, 0, a, 1), r2 = put(.80, .24, a, 1);
    const tip = put(1, 0, a, 1);
    index.push(base, l1, c1, base, c1, r1, l1, l2, c2, l1, c2, c1, c1, c2, r2, c1, r2, r1, l2, tip, c2, c2, tip, r2);
  }
  const top = put(0, 1, 0, 2);
  const ring = [];
  for (let k = 0; k < 6; k++) ring.push(put(1, 0, k / 6 * Math.PI * 2, 2));
  for (let k = 0; k < 6; k++) index.push(top, ring[k], ring[(k + 1) % 6]);
  return { position, part, index };
}

// Trees have spent their lives in one wind. Trunk and canopy both stream to the right, away from the
// rising sun, in flat separate pads that keep gaps of sky between them. — Claude Opus 5.6
function treeShape(rnd) {
  const position = [], normal = [], kind = [], index = [];
  const put = (p, n, k) => { position.push(...p); normal.push(...n); kind.push(...k); return position.length / 3 - 1; };
  const tube = (points, radii, sides) => {
    const first = position.length / 3;
    points.forEach((p, i) => {
      const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
      const tx = b[0] - a[0], ty = b[1] - a[1], len = Math.hypot(tx, ty) || 1;
      const sx = ty / len, sy = -tx / len;
      for (let s = 0; s <= sides; s++) {
        const t = s / sides * Math.PI * 2, c = Math.cos(t), z = Math.sin(t), r = radii[i] * (1 + .18 * Math.sin(s * 2.4 + i));
        put([p[0] + sx * c * r, p[1] + sy * c * r, p[2] + z * r], [sx * c, sy * c, z], [0, .55 + .4 * i / points.length, .5]);
      }
    });
    for (let i = 0; i < points.length - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const a = first + i * (sides + 1) + s, d = a + sides + 1;
        index.push(a, d, d + 1, a, d + 1, a + 1);
      }
    }
  };
  const trunk = [], girths = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    trunk.push([.46 * Math.pow(t, 1.7) + .035 * Math.sin(t * 7), .70 * t + .05 * Math.sin(t * 5), .05 * Math.sin(t * 6)]);
    girths.push(.056 * Math.pow(1 - t, .8) + .014);
  }
  girths[0] = .085;
  tube(trunk, girths, 6);
  const pads = [
    [.20, .78, -.05, .20, .075], [.46, .90, .04, .25, .085], [.72, .80, -.02, .27, .08],
    [.44, .68, .15, .22, .07], [.95, .70, .05, .19, .06],
  ];
  tube([trunk[4], [.32, .56, .09], [.44, .66, .14]], [.026, .018, .01], 4);
  tube([trunk[6], [.62, .70, 0], [.88, .69, .03]], [.022, .016, .008], 4);
  for (const [cx, cy, cz, wide, high] of pads) {
    const jx = cx + rnd(-.04, .04), jy = cy + rnd(-.03, .03), first = position.length / 3;
    for (let j = 0; j <= 4; j++) {
      for (let i = 0; i <= 6; i++) {
        const b = j / 4 * Math.PI, a = i / 6 * Math.PI * 2;
        const n = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
        put([jx + n[0] * wide * .84, jy + n[1] * high * .8, cz + n[2] * wide * .62], n, [1, .28 + .34 * (n[1] * .5 + .5), .12]);
      }
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const a = first + j * 7 + i;
      index.push(a, a + 1, a + 8, a, a + 8, a + 7);
    }
    for (let k = 0; k < 44; k++) {
      const u = rnd(-.75, 1), a = rnd(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
      const n = [s * Math.cos(a), u, s * Math.sin(a)], far = rnd(.86, 1.14);
      const p = [jx + n[0] * wide * far, jy + n[1] * high * far * 1.15, cz + n[2] * wide * .72 * far];
      const q = rnd(0, Math.PI * 2), len = rnd(.030, .054), half = len * .42;
      const dx = Math.cos(q) * len, dy = Math.sin(q) * len * .6, ex = -Math.sin(q) * half, ey = Math.cos(q) * half;
      const tone = [1, .55 + .45 * (u * .5 + .5), rnd(0, 1)], at = position.length / 3, lift = rnd(-.02, .02);
      put([p[0] - dx, p[1] - dy, p[2] - lift], n, tone);
      put([p[0] + ex, p[1] + ey, p[2]], n, tone);
      put([p[0] + dx, p[1] + dy, p[2] + lift], n, tone);
      put([p[0] - ex, p[1] - ey, p[2]], n, tone);
      index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
  return { position, normal, kind, index };
}

function birdShape() {
  const position = [], normal = [], part = [], index = [];
  const put = (x, y, z, nx, ny, nz, wing, tone) => {
    position.push(x, y, z); normal.push(nx, ny, nz); part.push(wing, tone); return position.length / 3 - 1;
  };
  const body = [[-.46, .012, .02], [-.33, .05, .012], [-.14, .10, 0], [.07, .112, 0], [.23, .08, .03], [.33, .05, .085], [.42, .062, .115], [.49, .032, .108], [.62, .004, .088]];
  body.forEach(([z, r, y], i) => {
    for (let s = 0; s <= 8; s++) {
      const a = s / 8 * Math.PI * 2;
      put(Math.cos(a) * r * .86, y + Math.sin(a) * r, z, Math.cos(a), Math.sin(a), 0, 0, i > 6 ? .1 : 1);
    }
  });
  for (let i = 0; i < body.length - 1; i++) for (let s = 0; s < 8; s++) {
    const a = i * 9 + s; index.push(a, a + 1, a + 10, a, a + 10, a + 9);
  }
  for (const side of [-1, 1]) {
    const first = position.length / 3;
    for (const [s, lead, mid, trail] of [[.02, .17, .02, -.15], [.36, .23, .04, -.15], [.70, .14, -.03, -.17], [1, -.08, -.11, -.15]]) {
      for (const z of [lead, mid, trail]) put(side * s, .04, z, 0, 1, 0, side * s, 1);
    }
    for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) {
      const a = first + i * 3 + k; index.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
    const leg = position.length / 3;
    put(side * .035 - .009, -.07, .02, 0, 0, 1, 0, 0); put(side * .035 + .009, -.07, .02, 0, 0, 1, 0, 0);
    put(side * .035 + .009, -.27, .04, 0, 0, 1, 0, 0); put(side * .035 - .009, -.27, .04, 0, 0, 1, 0, 0);
    index.push(leg, leg + 1, leg + 2, leg, leg + 2, leg + 3);
  }
  const tail = position.length / 3;
  put(0, .02, -.36, 0, 1, 0, 0, 1); put(-.09, .015, -.64, 0, 1, 0, 0, 1); put(0, .025, -.67, 0, 1, 0, 0, 1); put(.09, .015, -.64, 0, 1, 0, 0, 1);
  index.push(tail, tail + 1, tail + 2, tail, tail + 2, tail + 3);
  return { position, normal, part, index };
}

/* ------------------------------------------------------------------ the world */

export function create({ scene, random, zonePlay = true }) {
  const rnd = (a, b) => a + (b - a) * random();
  scene.background = new T.Color(0xe9a6a6);

  /* --- noise: one small tile for the shaders, one lattice for script --- */
  const lattice = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) lattice[i] = random();
  const cell = (x, y, z) => {
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h ^= h >>> 13;
    return lattice[h & 4095];
  };
  function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = lerp(lerp(cell(i, j, k), cell(i + 1, j, k), u), lerp(cell(i, j + 1, k), cell(i + 1, j + 1, k), u), v);
    const b = lerp(lerp(cell(i, j, k + 1), cell(i + 1, j, k + 1), u), lerp(cell(i, j + 1, k + 1), cell(i + 1, j + 1, k + 1), u), v);
    return lerp(a, b, w);
  }
  const grains = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 65536; i++) grains[i * 4 + 1] = Math.floor(random() * 256);
  // Red repeats green one lattice layer up, which gives smooth 3D noise from a single texture read.
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4;
    grains[i] = grains[(((y + 17) & 255) * 256 + ((x + 37) & 255)) * 4 + 1];
    grains[i + 3] = 255;
  }
  const noiseTile = new T.DataTexture(grains, 256, 256, T.RGBAFormat);
  noiseTile.wrapS = noiseTile.wrapT = T.RepeatWrapping;
  noiseTile.minFilter = noiseTile.magFilter = T.LinearFilter;
  noiseTile.needsUpdate = true;

  const touchAt = new Float32Array(TOUCHES * 4);
  const touchKind = new Float32Array(TOUCHES * 2);
  const U = {
    uNoise: { value: noiseTile }, uTime: { value: 0 },
    uRoll: { value: 0 }, uLift: { value: 0 },
    uBreath: { value: 0 }, uBreathAmp: { value: .13 }, uSighAge: { value: 99 }, uSighAmp: { value: 0 },
    uLeanP: { value: new T.Vector3(0, 4, 4) }, uLeanV: { value: new T.Vector3() },
    uTouch: { value: touchAt }, uTouchK: { value: touchKind },
    uHand: { value: new T.Vector3(0, 0, 0) }, uHandI: { value: 0 },
    uTrust: { value: .2 }, uHackle: { value: 0 }, uSpill: { value: 0 }, uTail: { value: 0 },
    uOpen: { value: 0 }, uGaze: { value: new T.Vector2(-.3, .1) }, uPupil: { value: 1 },
    uCloud: { value: new T.Vector3(0, -20, 0) },
  };
  const material = (vertexShader, fragmentShader, options = {}) =>
    new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, ...options });
  const add = (g, m, order = 0) => {
    const mesh = new T.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };

  /* --- the resting shape of the head --- */

  // Several ordinary outcrops share the eyelids' stone, so the real one hides among them.
  const outcrops = [
    [3.75, 63, .75, .30, .30], [-4.9, 60, .85, .34, .30], [-3.5, 30, .95, .30, .26], [2.6, 27, .8, .28, .24],
    [.1, 26, .85, .24, .20], [-3.2, 138, .6, .3, .22], [3.3, 128, .8, .34, .3], [-5.6, 112, .8, .3, .3],
  ];
  const pools = [];
  const soil = { rock: 0, wet: 0, heather: 0, eye: 9, water: 9 };

  // Height of the skin above its smooth log shape, in the animal's own coordinates. Everything that
  // stands on the hill asks this one function where the ground is. — Claude Opus 5.6
  function land(x, phi) {
    const R = girth(x), s = Math.sin(phi), c = Math.cos(phi), py = R * s, pz = R * c;
    let h = (noise(x * .42 + 9, py * .42, pz * .42) - .5) * .80 + (noise(x * 1.1, py * 1.1 + 4, pz * 1.1) - .5) * .20;
    let rock = smooth(.70, .84, noise(x * .8 + 30, py * 1.2, pz * 1.2)) * .5;
    let wet = 0, eye = 9, water = 9;
    for (const [ox, op, len, high, lift] of outcrops) {
      const dx = (x - ox) / len, dy = (phi - op * DEG) * R / high + dx * .3, g = Math.exp(-dx * dx - dy * dy);
      h += lift * g;
      if (g > .2) rock = Math.max(rock, smooth(.25, .72, g));
    }
    // The far flank is stepped, so its streams have ledges to fall from.
    const flank = smooth(99 * DEG, 111 * DEG, phi);
    if (flank > 0) {
      const u = (phi / DEG + (noise(x * .55 + 3, phi * 3, 1) - .5) * 13) / 14.5, f = u - Math.floor(u);
      h += flank * ((f < .2 ? smooth(0, .2, f) : 1 - (f - .2) / .8) - .5) * .36;
      rock = Math.max(rock, flank * smooth(.02, .07, f) * (1 - smooth(.17, .26, f)) * .85);
    }
    const X = x - EYE.x;
    const turn = phi - EYE_PHI;
    if (Math.abs(X) < 4.4 && Math.abs(turn) < .5) {
      // Blend weights use the angle, not the solved height, so the steep back of the brow has one
      // clear answer. The rim then falls at about 11.5 degrees above the eye and 12.8 below it.
      eye = Math.hypot(X / RIM_X, turn / ((turn > 0 ? 11.5 : 12.8) * DEG));
      if (eye < 1.75) {
        const y0 = (py - EYE.y) * UP_Y + (pz - EYE.z) * UP_Z, z0 = (py - EYE.y) * OUT_Y + (pz - EYE.z) * OUT_Z;
        const dy = s * UP_Y + c * UP_Z, dz = s * OUT_Y + c * OUT_Z;
        let lifted = 0;
        for (let k = 0; k < 5; k++) {
          const Y = y0 + lifted * dy, fit = Math.max(1, Math.hypot(X / RIM_X, Y / (Y > 0 ? RIM_UP : RIM_LOW)));
          lifted = (ballRest(X / fit, Y / fit) + .1 - EYE_SLANT * X - z0) / dz;
        }
        lifted += turn > 0
          ? .20 * Math.exp(-sq((eye - 1.28) / .17)) * smooth(.02, .15, turn) * (1 - .1 * Math.abs(X))
          : .08 * Math.exp(-sq((eye - 1.26) / .16));
        h = lerp(h, lifted, 1 - smooth(1.08, 1.75, eye));
        rock = lerp(rock, .92, 1 - smooth(1.03, 1.36, eye));
      }
    }
    for (const q of pools) {
      if (Math.abs(x - q.x) > q.r * 2.4) continue;
      const along = (phi - q.phi) * R;
      if (q.home === 0 && along < 0 && along > -2.4) {
        const drift = q.x + .10 * Math.sin(along * 3 + q.seed);
        wet = Math.max(wet, .8 * Math.exp(-sq((x - drift) / .085)) * smooth(-2.4, -1.2, along));
      }
      if (Math.abs(along) > q.r * 2.7 + .15) continue;
      const en = s * q.ny + c * q.nz, et = s * q.ty + c * q.tz;
      const n0 = (py - q.cy) * q.ny + (pz - q.cz) * q.nz, t0 = (py - q.cy) * q.ty + (pz - q.cz) * q.tz;
      const a = x - q.cx;
      let held = h, e = 9;
      for (let k = 0; k < 3; k++) {
        const b = t0 + held * et;
        e = Math.hypot(a, b) / (q.r * shore(Math.atan2(b, a), q.seed));
        const z = e < 1 ? -q.depth * (1 - e * e) : .05 * smooth(1, 1.22, e);
        held = lerp(h, (z - n0) / en, 1 - smooth(1.22, 2, e));
      }
      h = held;
      water = Math.min(water, e);
      wet = Math.max(wet, 1 - smooth(1.0, 1.35, e));
      rock *= smooth(1, 1.7, e);
    }
    soil.rock = rock; soil.wet = wet; soil.eye = eye; soil.water = water;
    soil.heather = smooth(.56, .74, noise(x * .5 + 50, py * .5, pz * .5)) * (1 - rock);
    return h;
  }

  const ground = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, rock: 0, eye: 9, water: 9 };
  function spot(x, phi) {
    const dp = .014, dx = .07;
    let r = girth(x) + land(x, phi);
    ground.rock = soil.rock; ground.eye = soil.eye; ground.water = soil.water;
    ground.x = x; ground.y = r * Math.sin(phi); ground.z = r * Math.cos(phi);
    r = girth(x) + land(x, phi + dp);
    const by = r * Math.sin(phi + dp) - ground.y, bz = r * Math.cos(phi + dp) - ground.z;
    r = girth(x + dx) + land(x + dx, phi);
    const ay = r * Math.sin(phi) - ground.y, az = r * Math.cos(phi) - ground.z;
    const nx = ay * bz - az * by, ny = -dx * bz, nz = dx * by, l = Math.hypot(nx, ny, nz) || 1;
    ground.nx = nx / l; ground.ny = ny / l; ground.nz = nz / l;
    return ground;
  }

  // Pools tip a little towards the visitor. True level would be a thin line from this eye height, and
  // the cup is shaped to match, so the eye accepts it as a terrace. — Claude Opus 5.6
  const poolSpecs = [
    [-3.35, 50, .52, 0], [-4.4, 38, .36, 0], [2.75, 50, .46, 0], [-.35, 42, .50, 0], [-1.75, 30, .44, 0], [1.25, 33, .46, 0], [3.5, 36, .32, 0],
    [-2.3, 132, .50, 1], [-1.9, 116, .42, 1], [1.6, 142, .36, 1], [1.95, 120, .50, 1], [-.1, 110, .40, 1], [-4.2, 124, .40, 1],
  ];
  const dug = poolSpecs.map(([x, deg, r, far], i) => {
    const phi = deg * DEG, rad = girth(x) + land(x, phi) - .03, seed = i * 1.9 + 1;
    const home = far ? FLANK_ROLL : 0, level = 90 * DEG - home;
    const face = lerp(phi, level, .42), ny = Math.sin(face), nz = Math.cos(face);
    return {
      x, phi, r, seed, home, depth: .11, cx: x, cy: rad * Math.sin(phi), cz: rad * Math.cos(phi),
      ny, nz, ty: nz, tz: -ny, tiltX: 0, tiltY: 0, velX: 0, velY: 0, fill: 1, drip: rnd(1, 9),
    };
  });
  pools.push(...dug);

  const COLS = 166, ROWS = 150, PHI_LOW = -16 * DEG, PHI_HIGH = 172 * DEG;
  const columns = new Float32Array(COLS + 1);
  for (let i = 0; i <= COLS; i++) { const u = i / COLS * 2 - 1; columns[i] = 9.8 * (.55 * u + .45 * u * u * u); }
  const vertexCount = (COLS + 1) * (ROWS + 1);
  const bodyPosition = new Float32Array(vertexCount * 3);
  const bodyMask = new Float32Array(vertexCount * 4);
  const bodyHeight = new Float32Array(vertexCount);
  const care = new Float32Array(vertexCount);

  // Two small trees stand on the brow itself. They are what gives the eye its scale when it opens.
  const treeSpecs = [
    [-5.4, 70, 1.0], [-4.7, 74, .85], [-6.1, 62, .85], [-4.15, 68, .6], [-3.4, 82, .68], [-1.35, 89, .50], [.85, 89, .42],
    [2.95, 75, .92], [3.5, 79, .7], [4.35, 70, .78], [5.3, 66, .62], [-6.9, 72, 1.1], [-4.75, 32, .70], [-4.3, 104, .7], [3.2, 101, .6],
    [-3.4, 143, .82], [-3.95, 149, .7], [2.95, 137, .86], [3.6, 146, .7], [-1.15, 154, .62], [.45, 158, .72], [1.0, 151, .5],
    [4.5, 132, .72], [-5.3, 136, .92], [-1.05, 117, .42], [2.85, 112, .5], [-.2, 145, .46],
  ];
  for (let j = 0; j <= ROWS; j++) {
    const phi = lerp(PHI_LOW, PHI_HIGH, j / ROWS), s = Math.sin(phi), c = Math.cos(phi);
    for (let i = 0; i <= COLS; i++) {
      const k = j * (COLS + 1) + i, x = columns[i], h = land(x, phi), r = girth(x) + h;
      bodyPosition.set([x, r * s, r * c], k * 3);
      bodyHeight[k] = h;
      // Long morning shadows, baked to the right of each tree because the sun stays low on the left.
      let shade = 1;
      for (const [tx, tp, size] of treeSpecs) {
        const dx = (x - tx - .52 * size) / (.62 * size), dy = (phi - tp * DEG) * r / (.17 * size);
        shade -= .42 * Math.exp(-dx * dx - dy * dy);
      }
      bodyMask.set([soil.rock, shade, soil.wet, soil.heather], k * 4);
    }
  }
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
    const k = j * (COLS + 1) + i, w = COLS + 1;
    const i0 = Math.max(i - 3, 0), i1 = Math.min(i + 3, COLS), j0 = Math.max(j - 3, 0), j1 = Math.min(j + 3, ROWS);
    const around = (bodyHeight[j * w + i0] + bodyHeight[j * w + i1] + bodyHeight[j0 * w + i] + bodyHeight[j1 * w + i]) / 4;
    bodyMask[k * 4 + 1] = clamp(bodyMask[k * 4 + 1] * clamp(1 + (bodyHeight[k] - around) * 2.6, .42, 1.12), .25, 1.08);
  }
  const bodyGeometry = geometry(gridIndex(COLS, ROWS), { position: [bodyPosition, 3], aMask: [bodyMask, 4], aCare: [care, 1] });
  bodyGeometry.computeVertexNormals();
  const careAttribute = bodyGeometry.attributes.aCare;
  careAttribute.setUsage(T.DynamicDrawUsage);
  add(bodyGeometry, material(GROUND_VERTEX, GROUND_FRAGMENT, { defines: { HOLE: 1 } }), 1);

  /* --- the eye --- */
  function rimPoint(psi) {
    const x = EYE.x + RIM_X * 1.035 * Math.cos(psi), sn = Math.sin(psi), target = (sn > 0 ? RIM_UP : RIM_LOW) * 1.035 * sn;
    let low = EYE_PHI - .55, high = EYE_PHI + .6, y = 0, z = 0;
    for (let k = 0; k < 20; k++) {
      const phi = (low + high) / 2, r = girth(x) + land(x, phi);
      y = r * Math.sin(phi) - EYE.y; z = r * Math.cos(phi) - EYE.z;
      if (y * UP_Y + z * UP_Z < target) low = phi; else high = phi;
    }
    return [x - EYE.x, y * UP_Y + z * UP_Z, y * OUT_Y + z * OUT_Z - .022];
  }
  const LID_SPAN = 140, LID_ROWS = 20;
  const rims = [], rimMasks = [];
  for (let i = 0; i <= LID_SPAN; i++) {
    rims.push(rimPoint(i / LID_SPAN * Math.PI * 2));
    rimMasks.push([soil.rock, .95, 0, soil.heather]);
  }
  {
    const position = [], rim = [], rimSlope = [], mask = [];
    const step = Math.PI * 2 / LID_SPAN;
    for (let j = 0; j <= LID_ROWS; j++) for (let i = 0; i <= LID_SPAN; i++) {
      const a = rims[(i + LID_SPAN - 1) % LID_SPAN], b = rims[(i + 1) % LID_SPAN];
      position.push(i * step, Math.pow(j / LID_ROWS, 1.55), 0);
      rim.push(...rims[i]);
      rimSlope.push((b[0] - a[0]) / (2 * step), (b[1] - a[1]) / (2 * step), (b[2] - a[2]) / (2 * step));
      mask.push(...rimMasks[i]);
    }
    add(geometry(gridIndex(LID_SPAN, LID_ROWS), { position: [position, 3], aRim: [rim, 3], aRimD: [rimSlope, 3], aRimM: [mask, 4] }),
      material(GROUND_VERTEX, GROUND_FRAGMENT, { defines: { LID: 1 }, side: T.DoubleSide }), 1);

    const ball = [], RINGS = 26, SEGS = 84;
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEGS; i++) {
      const a = i / SEGS * Math.PI * 2, r = j / RINGS, s = Math.sin(a);
      ball.push(Math.cos(a) * r * 2.18, s * r * (s > 0 ? 1.14 : 1.0), 0);
    }
    add(geometry(gridIndex(SEGS, RINGS), { position: [ball, 3] }), material(EYE_VERTEX, EYE_FRAGMENT, { side: T.DoubleSide }), 1);

    const LASHES = 92, lash = new Float32Array(LASHES * 4), lashRim = new Float32Array(LASHES * 3);
    for (let i = 0; i < LASHES; i++) {
      const upper = i < 68;
      const psi = upper ? lerp(.34, Math.PI - .34, (i + rnd(-.4, .4)) / 67) : lerp(Math.PI + .6, Math.PI * 2 - .6, (i - 68 + rnd(-.4, .4)) / 23);
      const at = clamp(Math.round(psi / (Math.PI * 2) * LID_SPAN), 0, LID_SPAN);
      lash.set([psi, upper ? rnd(.16, .34) * (.55 + .45 * Math.sin(psi)) : rnd(.06, .13), rnd(-1, 1) + Math.cos(psi) * .8, random()], i * 4);
      lashRim.set(rims[at], i * 3);
    }
    add(geometry([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4], { position: [[-1, 0, 0, 1, 0, 0, -1, .5, 0, 1, .5, 0, -1, 1, 0, 1, 1, 0], 3] },
      { aLash: [lash, 4], aRim: [lashRim, 3] }, LASHES), material(LASH_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);
  }

  /* --- the rest of the animal: shoulder, tail and the paw in the near frame --- */
  function hump(spec, a, b, out) {
    const [cx, cy, cz, A, B, D, rough, toes] = spec;
    const dx = -Math.cos(a), dy = Math.sin(a) * Math.sin(b), dz = Math.sin(a) * Math.cos(b);
    let nx = dx / A, ny = dy / B, nz = dz / D;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const X = cx + dx * A, Y = cy + dy * B, Z = cz + dz * D;
    const push = (noise(X * .45 + 60, Y * .45, Z * .45) - .5) * rough + toes * (Math.abs(Math.sin(X * 1.55)) - .6);
    out[0] = X + nx * push; out[1] = Y + ny * push; out[2] = Z + nz * push; out[3] = nx; out[4] = ny; out[5] = nz;
    return out;
  }
  const shoulder = [-9.5, -5.5, -17, 13, 10.2, 6.5, 1.5, 0], paw = [-2.5, -4.9, 2.5, 3.6, 3.7, 1.7, .35, .22];
  const humpAt = [0, 0, 0, 0, 1, 0];
  function humpMesh(spec, cols, rows, breathing) {
    const position = [], mask = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      hump(spec, lerp(.06, Math.PI - .06, i / cols), lerp(-.35, 1.9, j / rows), humpAt);
      position.push(humpAt[0], humpAt[1], humpAt[2]);
      mask.push(smooth(.66, .8, noise(humpAt[0] * .6, humpAt[1] * .7 + 80, humpAt[2] * .6)) * .8, .95, 0, smooth(.56, .74, noise(humpAt[0] * .4 + 5, humpAt[1] * .4, 7)));
    }
    const g = geometry(gridIndex(cols, rows), { position: [position, 3], aMask: [mask, 4] });
    g.computeVertexNormals();
    add(g, material(GROUND_VERTEX, GROUND_FRAGMENT, { defines: { BACK: breathing } }), 1);
  }
  humpMesh(shoulder, 56, 30, '2.2');
  humpMesh(paw, 40, 20, '.5');
  {
    // A row of hills far out in the cloud turns out to be the tail. It only stirs once the eye is open.
    const position = [], mask = [];
    for (let j = 0; j <= 9; j++) for (let i = 0; i <= 54; i++) {
      const s = i / 54, b = lerp(-.7, Math.PI + .7, j / 9), arch = Math.sin(s * Math.PI);
      const r = (1.35 * (1 - .62 * s) + .2) * (1 + .14 * Math.sin(s * 34));
      position.push(5.6 + 9.6 * s, -4.1 + 3.5 * Math.pow(arch, .8) + Math.sin(b) * r, -21 + 2.4 * s + Math.cos(b) * r);
      mask.push(.35 * noise(s * 14, j, 3), 1, arch, .3);
    }
    const g = geometry(gridIndex(54, 9), { position: [position, 3], aMask: [mask, 4] });
    g.computeVertexNormals();
    add(g, material(GROUND_VERTEX, GROUND_FRAGMENT, { defines: { BACK: '1.2' } }), 1);
  }

  /* --- planting --- */
  const upright = n => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a[i * 3 + 1] = 1; return a; };
  const nearVillage = (x, phi) => Math.abs(x - .05) < 1.15 && phi > 122 * DEG && phi < 138 * DEG;
  function scatter(count, clumps, spread, accept, place) {
    const centres = [];
    for (let i = 0; i < clumps; i++) centres.push([rnd(-6.2, 5.8), rnd(22, 163) * DEG]);
    let made = 0;
    for (let tries = 0; made < count && tries < count * 6; tries++) {
      const loose = random() < .28, c = centres[Math.floor(random() * clumps)];
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * spread;
      const x = loose ? rnd(-6.5, 6.2) : c[0] + Math.cos(a) * d, phi = loose ? rnd(16, 165) * DEG : c[1] + Math.sin(a) * d / 5.3;
      if (phi < 10 * DEG || phi > 168 * DEG) continue;
      const g = spot(x, phi);
      if (!accept(g, x, phi)) continue;
      place(made++, g, x, phi);
    }
    return made;
  }

  const TUFTS = 2050;
  {
    const shape = tuftShape(4, rnd);
    const anchor = new Float32Array(TUFTS * 3), up = upright(TUFTS), vary = new Float32Array(TUFTS * 4);
    const made = scatter(TUFTS, 66, .60, g => g.rock < .5 && g.eye > 1.08 && g.water > 1.12, (i, g) => {
      anchor.set([g.x, g.y, g.z], i * 3); up.set([g.nx, g.ny, g.nz], i * 3);
      vary.set([rnd(0, 6.28), rnd(.085, .19) * (g.water < 1.7 ? 1.25 : 1), random() * random(), random()], i * 4);
    });
    add(geometry(shape.index, { position: [shape.position, 3] }, { aAnchor: [anchor, 3], aUp: [up, 3], aVar: [vary, 4] }, made),
      material(GRASS_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);

    const NEAR = 54, nearAnchor = new Float32Array(NEAR * 3), nearUp = new Float32Array(NEAR * 3), nearVary = new Float32Array(NEAR * 4);
    for (let i = 0; i < NEAR; i++) {
      hump(paw, rnd(.8, 2.3), rnd(.95, 1.65), humpAt);
      nearAnchor.set(humpAt.slice(0, 3), i * 3); nearUp.set(humpAt.slice(3, 6), i * 3);
      nearVary.set([rnd(0, 6.28), rnd(.26, .58), random() * .6, random()], i * 4);
    }
    add(geometry(shape.index, { position: [shape.position, 3] }, { aAnchor: [nearAnchor, 3], aUp: [nearUp, 3], aVar: [nearVary, 4] }, NEAR),
      material(GRASS_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide, defines: { BACK: '.5', SHADE: '.62' } }), 1);
  }

  const tints = [[.92, .80, .78], [.92, .43, .53], [.74, .11, .28], [.50, .41, .82], [.95, .62, .67]];
  const WILD = 336, SOWN = 48, MEADOW = WILD + SOWN, TRAIL = zonePlay ? 14 : 0, FLOWERS = MEADOW + TRAIL;
  const flower = {
    anchor: new Float32Array(FLOWERS * 3), up: upright(FLOWERS), vary: new Float32Array(FLOWERS * 4),
    tint: new Float32Array(FLOWERS * 3), dyn: new Float32Array(FLOWERS * 2),
    want: new Float32Array(FLOWERS), rank: new Float32Array(FLOWERS), grow: new Float32Array(FLOWERS),
  };
  function setFlower(i, g, tint, size) {
    flower.anchor.set([g.x, g.y, g.z], i * 3); flower.up.set([g.nx, g.ny, g.nz], i * 3);
    const t = tints[tint % tints.length], j = rnd(.88, 1.08);
    flower.tint.set([Math.min(t[0] * j, .97), t[1] * j, t[2] * j], i * 3);
    flower.vary.set([rnd(0, 6.28), size, size * rnd(1.1, 2.0), random()], i * 4);
    flower.rank[i] = random();
  }
  scatter(WILD, 30, .50, g => g.rock < .4 && g.eye > 1.14 && g.water > 1.2, (i, g, x, phi) => {
    setFlower(i, g, Math.floor(noise(x * .8, phi * 5, 9) * 4.9 + rnd(0, .6)), rnd(.055, .12));
    flower.grow[i] = 1;
  });
  const bloomShape = flowerShape();
  const bloomGeometry = geometry(bloomShape.index, { position: [bloomShape.position, 3], aPart: [bloomShape.part, 1] }, {
    aAnchor: [flower.anchor, 3], aUp: [flower.up, 3], aVar: [flower.vary, 4], aTint: [flower.tint, 3], aDyn: [flower.dyn, 2],
  }, FLOWERS);
  bloomGeometry.attributes.aDyn.setUsage(T.DynamicDrawUsage);
  if (zonePlay) bloomGeometry.attributes.aTint.setUsage(T.DynamicDrawUsage);
  add(bloomGeometry, material(FLOWER_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);
  {
    const N = 11, anchor = new Float32Array(N * 3), up = new Float32Array(N * 3), vary = new Float32Array(N * 4), tint = new Float32Array(N * 3), dyn = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      hump(paw, rnd(.95, 2.1), rnd(1.0, 1.5), humpAt);
      anchor.set(humpAt.slice(0, 3), i * 3); up.set(humpAt.slice(3, 6), i * 3);
      const size = rnd(.09, .16);
      vary.set([rnd(0, 6.28), size, rnd(.34, .74), random()], i * 4);
      tint.set(tints[i % 2 ? 1 : 4], i * 3); dyn.set([rnd(.55, 1), 1], i * 2);
    }
    add(geometry(bloomShape.index, { position: [bloomShape.position, 3], aPart: [bloomShape.part, 1] },
      { aAnchor: [anchor, 3], aUp: [up, 3], aVar: [vary, 4], aTint: [tint, 3], aDyn: [dyn, 2] }, N),
    material(FLOWER_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide, defines: { BACK: '.5', SHADE: '.72' } }), 1);
  }

  const SAPLINGS = 4, groves = [];
  const treeShapes = [treeShape(rnd), treeShape(rnd)];
  const treeMaterial = material(TREE_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide });
  function setTree(grove, i, g, size, blossom) {
    grove.anchor.set([g.x, g.y, g.z], i * 3); grove.up.set([g.nx, g.ny, g.nz], i * 3);
    grove.vary.set([rnd(-.55, .55), size, blossom, random()], i * 4);
  }
  for (let v = 0; v < 2; v++) {
    const own = treeSpecs.filter((_, i) => i % 2 === v), count = own.length + SAPLINGS, shape = treeShapes[v];
    const grove = {
      anchor: new Float32Array(count * 3), up: upright(count), vary: new Float32Array(count * 4),
      grow: new Float32Array(count), next: own.length, count, geometry: null,
    };
    own.forEach(([x, deg, size], i) => { setTree(grove, i, spot(x, deg * DEG), size, i % 4 === 1 ? .9 : 0); grove.grow[i] = 1; });
    grove.geometry = geometry(shape.index, { position: [shape.position, 3], normal: [shape.normal, 3], aKind: [shape.kind, 3] },
      { aAnchor: [grove.anchor, 3], aUp: [grove.up, 3], aVar: [grove.vary, 4], aGrow: [grove.grow, 1] }, count);
    add(grove.geometry, treeMaterial, 1);
    groves.push(grove);
  }
  {
    const N = 10, anchor = new Float32Array(N * 3), up = new Float32Array(N * 3), vary = new Float32Array(N * 4), grow = new Float32Array(N).fill(1);
    for (let i = 0; i < N; i++) {
      hump(shoulder, rnd(1.25, 2.2), rnd(1.15, 1.5), humpAt);
      anchor.set(humpAt.slice(0, 3), i * 3); up.set(humpAt.slice(3, 6), i * 3);
      vary.set([rnd(-.5, .5), rnd(.8, 1.45), i % 5 === 2 ? .8 : 0, random()], i * 4);
    }
    const s = treeShapes[0];
    add(geometry(s.index, { position: [s.position, 3], normal: [s.normal, 3], aKind: [s.kind, 3] },
      { aAnchor: [anchor, 3], aUp: [up, 3], aVar: [vary, 4], aGrow: [grow, 1] }, N),
    material(TREE_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide, defines: { BACK: '2.2' } }), 1);
  }

  /* --- water --- */
  const poolDyn = new Float32Array(pools.length * 4), poolFill = new Float32Array(pools.length).fill(1);
  let poolGeometry;
  {
    const position = [], RINGS = 7, SEGS = 30, n = pools.length;
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEGS; i++) position.push(j / RINGS, i / SEGS * Math.PI * 2, 0);
    const anchor = new Float32Array(n * 3), up = new Float32Array(n * 3), cup = new Float32Array(n * 3);
    pools.forEach((q, i) => {
      anchor.set([q.cx, q.cy, q.cz], i * 3); up.set([0, q.ny, q.nz], i * 3); cup.set([q.r, q.seed, q.depth], i * 3);
      poolDyn[i * 4 + 2] = -99;
    });
    poolGeometry = geometry(gridIndex(SEGS, RINGS), { position: [position, 3] },
      { aAnchor: [anchor, 3], aUp: [up, 3], aCup: [cup, 3], aDyn: [poolDyn, 4], aFill: [poolFill, 1] }, n);
    poolGeometry.attributes.aDyn.setUsage(T.DynamicDrawUsage);
    poolGeometry.attributes.aFill.setUsage(T.DynamicDrawUsage);
    add(poolGeometry, material(POOL_VERTEX, POOL_FRAGMENT, { transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }), 2);
  }
  {
    // Each stream runs from the lip of one pool to the next. Its sheet rides over the highest nearby
    // ground, so it leaves the rock at a ledge and falls clear. — Claude Opus 5.6
    const runs = [
      [-2.75, 157, -2.4, 137.6, .075], [-2.25, 126.4, -1.95, 120.6, .085], [-1.88, 111.4, -1.7, 98, .075],
      [1.45, 164, 1.6, 146, .065], [1.65, 138, 1.88, 125.5, .070], [2.0, 114.4, 2.2, 98, .085],
      [-4.5, 157, -4.25, 128.4, .060], [-4.2, 119.6, -4.45, 94, .060],
    ];
    const position = [], normal = [], flow = [], index = [];
    runs.forEach(([x0, d0, x1, d1, wide], id) => {
      const steps = Math.max(8, Math.round(Math.abs(d0 - d1) * .9));
      let length = 0, ly = 0, lz = 0;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, phi = lerp(d0, d1, t) * DEG;
        const x = lerp(x0, x1, t) + .055 * Math.sin(t * 9 + id * 2) * Math.sin(t * Math.PI);
        let h = -9;
        for (const [o, less] of [[0, 0], [1.2, .012], [2.4, .05], [-1.2, .02]]) h = Math.max(h, land(x, phi + o * DEG) - less);
        const r = girth(x) + h + .022, y = r * Math.sin(phi), z = r * Math.cos(phi);
        if (k) length += Math.hypot(y - ly, z - lz);
        ly = y; lz = z;
        const w = wide * (.75 + .45 * noise(k * .5, id * 7, 2)) * (1 + .35 * t), first = position.length / 3;
        for (const u of [-1, 0, 1]) {
          const lift = u ? 0 : .02;
          position.push(x + u * w, y + Math.sin(phi) * lift, z + Math.cos(phi) * lift);
          normal.push(0, Math.sin(phi), Math.cos(phi)); flow.push(u, length, id * .37);
        }
        if (k < steps) for (const u of [0, 1]) index.push(first + u, first + u + 1, first + u + 4, first + u, first + u + 4, first + u + 3);
      }
    });
    add(geometry(index, { position: [position, 3], normal: [normal, 3], aFlow: [flow, 3] }),
      material(FALL_VERTEX, FALL_FRAGMENT, { transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }), 3);
  }

  /* --- the makers' village on the far flank --- */
  {
    const level = 90 * DEG - FLANK_ROLL, uy = Math.sin(level), uz = Math.cos(level), fy = -uz, fz = uy;
    const position = [], normal = [], anchors = [], tone = [], index = [];
    let at = null;
    const put = (x, y, z, nx, ny, nz, bright, moss) => {
      position.push(x, uy * y + fy * z, uz * y + fz * z); normal.push(nx, uy * ny + fy * nz, uz * ny + fz * nz);
      anchors.push(at.x, at.y, at.z); tone.push(bright, moss);
      return position.length / 3 - 1;
    };
    const settle = (x, deg) => { const g = spot(x, deg * DEG); at = { x: g.x, y: g.y, z: g.z }; };
    const block = (cx, cy, cz, hx, hy, hz, tip = 0, yaw = 0, bright = 1, moss = 0) => {
      const ct = Math.cos(tip), st = Math.sin(tip), ca = Math.cos(yaw), sa = Math.sin(yaw);
      const turn = (x, y, z) => { const a = x * ct - y * st, b = x * st + y * ct; return [a * ca + z * sa, b, z * ca - a * sa]; };
      for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
        const m = turn(...n), first = position.length / 3;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = turn((n[0] + u[0] * a + v[0] * b) * hx, (n[1] + u[1] * a + v[1] * b) * hy, (n[2] + u[2] * a + v[2] * b) * hz);
          put(cx + p[0], cy + p[1], cz + p[2], ...m, bright, moss);
        }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    };
    const house = (x, deg, r, high, broken) => {
      settle(x, deg);
      const S = 14, first = position.length / 3, yaw = rnd(-.4, .4);
      for (let i = 0; i <= S; i++) {
        const a = i / S * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), top = high * (1 - (broken ? .35 * Math.abs(Math.sin(a * 1.5 + x)) : 0));
        put(c * r * 1.08, -.16, s * r * 1.08, c, 0, s, .78, .75); put(c * r, top * .4, s * r, c, .05, s, .95, .15); put(c * r * .94, top, s * r * .94, c, .1, s, 1.05, .1);
      }
      for (let i = 0; i < S; i++) for (let k = 0; k < 2; k++) { const a = first + i * 3 + k; index.push(a, a + 3, a + 4, a, a + 4, a + 1); }
      const inside = put(0, high * .3, 0, 0, 1, 0, .16, 0);
      for (let i = 0; i <= S; i++) put(Math.cos(i / S * 6.2832) * r * .88, high * .5, Math.sin(i / S * 6.2832) * r * .88, 0, 1, 0, .20, 0);
      for (let i = 0; i < S; i++) index.push(inside, inside + 1 + i, inside + 2 + i);
      // Corbelled roofs, some fallen in: nobody has lived here for a very long time.
      for (let i = 0; i < S; i++) {
        if (broken && i % 7 > 2) continue;
        const a0 = i / S * Math.PI * 2, a1 = (i + 1) / S * Math.PI * 2, f = position.length / 3, m = (a0 + a1) / 2;
        for (const [rad, y] of [[1.16, .94], [.82, 1.34], [.40, 1.62], [.03, 1.72]]) for (const a of [a0, a1]) {
          put(Math.cos(a) * r * rad, high * y, Math.sin(a) * r * rad, Math.cos(m) * .75, .66, Math.sin(m) * .75, .82, y > 1.2 ? .55 : .3);
        }
        for (let k = 0; k < 3; k++) index.push(f + k * 2, f + k * 2 + 1, f + k * 2 + 3, f + k * 2, f + k * 2 + 3, f + k * 2 + 2);
      }
      const dw = r * .30, dh = high * .72, dz = r * 1.07, dx = Math.sin(yaw) * r, door = position.length / 3;
      for (const [px, py] of [[-dw, -.05], [dw, -.05], [dw, dh * .7], [dw * .5, dh], [-dw * .5, dh], [-dw, dh * .7]]) put(dx + px, py, dz * Math.cos(yaw) + .012, 0, 0, 1, .10, 0);
      index.push(door, door + 1, door + 2, door, door + 2, door + 3, door, door + 3, door + 4, door, door + 4, door + 5);
      block(dx, dh + .012, dz * Math.cos(yaw), dw * 1.35, .014, .022, rnd(-.05, .05), 0, 1.05, .1);
    };
    house(-.92, 131.5, .150, .165, false); house(-.62, 127, .125, .135, true); house(-.50, 134.5, .165, .180, false);
    house(.72, 133.5, .155, .170, false); house(1.02, 129, .130, .140, true); house(.98, 136, .110, .125, false);
    house(-1.18, 126.5, .100, .110, true); house(.10, 138.5, .125, .140, false); house(-.15, 139.5, .090, .100, true);

    // The makers' mark, standing as a gate: a ring with one gap. It is still open here. When the head
    // tips forward to look, this same ring comes up on the skyline above the brow. — Claude Opus 5.6
    settle(.12, 127.5);
    const RADIUS = .385, STONES = 25, GAP = 46 * DEG, GAP_AT = 50 * DEG;
    for (let i = 0; i < STONES; i++) {
      const a = GAP_AT + GAP / 2 + (i + .5) / STONES * (Math.PI * 2 - GAP);
      block(Math.cos(a) * RADIUS, .40 + Math.sin(a) * RADIUS, rnd(-.006, .006), .046 * rnd(.92, 1.08), (Math.PI * 2 - GAP) / STONES * RADIUS * .48, .050,
        a, 0, rnd(1.0, 1.18), Math.sin(a) < -.7 ? .6 : .08);
    }
    block(-.26, .02, 0, .085, .13, .075, .05, .1, .95, .5); block(.27, .015, 0, .085, .12, .075, -.06, -.1, .95, .5);
    for (let k = 0; k < 9; k++) {
      settle(.12 + .11 * Math.sin(k * .7), 125.6 - k * 1.15);
      block(0, .004, 0, .115 - k * .003, .018, .052, rnd(-.05, .05), rnd(-.12, .12), rnd(.9, 1.1), .25);
    }
    for (let k = 0; k < 13; k++) {
      settle(-1.45 + k * .235, 123.6 + 1.1 * Math.sin(k * .8));
      if (k > 5 && k < 8) continue;
      block(0, .008, 0, .085, rnd(.030, .058), .036, rnd(-.12, .12), rnd(-.2, .2), rnd(.82, 1.08), .4);
    }
    add(geometry(index, { position: [position, 3], normal: [normal, 3], aAnchor: [anchors, 3], aTone: [tone, 2] }),
      material(VILLAGE_VERTEX, VILLAGE_FRAGMENT, { side: T.DoubleSide }), 1);
  }

  /* --- sky, peaks, cloud sea --- */
  add(geometry([0, 1, 2], { position: [[-1, -1, 0, 3, -1, 0, -1, 3, 0], 3] }), material(SKY_VERTEX, SKY_FRAGMENT, { depthTest: false, depthWrite: false }), -10);
  {
    const ranges = [
      { z: -27, depth: 6, tops: [[13.5, 1.5, 5], [6.2, .3, 4], [22, 2, 7], [-10, 1, 8], [31, 1.6, 7]] },
      { z: -36, depth: 9, tops: [[11.5, 7.0, 8.5], [17.6, 5.0, 7], [4.4, 3.5, 6], [25.5, 4.4, 8], [-3, 3.0, 7], [-14, 5, 9]] },
      { z: -47, depth: 9, tops: [[7.0, 6.5, 10], [21, 8.3, 11], [-4.5, 5.3, 9], [-17, 7, 10], [32, 6.8, 10]] },
    ];
    const position = [], high = [], index = [], C = 140, R = 11;
    ranges.forEach((range, id) => {
      const first = position.length / 3;
      for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
        const x = lerp(-31, 38, i / C), v = j / R, z = range.z + (.6 - v) * range.depth;
        let env = .4;
        for (const [px, top, w] of range.tops) env = Math.max(env, (top + 3.8) * Math.pow(Math.max(0, 1 - Math.abs(x - px) / w), 1.12));
        const body = v < .62 ? Math.pow(v / .62, .85) : 1 - (v - .62) / .38 * .8;
        const ridge = 1 - Math.abs(2 * noise(x * .42 + id * 20, z * .5, 3) - 1), fine = 1 - Math.abs(2 * noise(x * 1.1, z * 1.1 + id * 9, 6) - 1);
        const y = -3.8 + env * body * (.80 + .16 * ridge + .07 * fine);
        position.push(x + (noise(x * .6, z * .6, 8) - .5) * .5, y, z);
        high.push(clamp((y + 3.8) / 10, 0, 1));
      }
      for (const k of gridIndex(C, R)) index.push(k + first);
    });
    const g = geometry(index, { position: [position, 3], aHigh: [high, 1] });
    g.computeVertexNormals();
    add(g, material(PEAK_VERTEX, PEAK_FRAGMENT, { side: T.DoubleSide }), 1);
  }
  {
    const C = 96, R = 54, position = [];
    // Far rows first, so nearer billows paint over the ones behind them.
    for (let j = 0; j <= R; j++) {
      const away = 4 * Math.pow(14.5, 1 - j / R), z = 8 - away, wide = 6 + away * .72;
      for (let i = 0; i <= C; i++) position.push((i / C * 2 - 1) * wide, 0, z);
    }
    add(geometry(gridIndex(C, R), { position: [position, 3] }), material(CLOUD_VERTEX, CLOUD_FRAGMENT, { transparent: true, side: T.DoubleSide, forceSinglePass: true }), 4);
  }

  /* --- birds, petals, crumbs, seeds, breath --- */
  const BIRDS = 24, birds = [];
  const birdPos = new Float32Array(BIRDS * 3), birdFwd = new Float32Array(BIRDS * 3), birdSt = new Float32Array(BIRDS * 4), birdBank = new Float32Array(BIRDS);
  const roosts = [[-1.9, 87.5], [-.75, 89], [-.25, 89.5], [.3, 89.5], [1.35, 88], [-2.6, 45], [2.1, 43], [-3.7, 71], [3.15, 67], [-.9, 33]];
  const FLY = 0, LAND = 1, PERCH = 2, FORAGE = 3;
  for (let i = 0; i < BIRDS; i++) {
    const roost = roosts[i], g = roost ? spot(roost[0], roost[1] * DEG) : null;
    birds.push({
      x: rnd(-1, 5), y: rnd(.8, 1.8), z: rnd(-5, 0), vx: rnd(-.5, .5), vy: 0, vz: 0, fx: random() < .5 ? -1 : 1, fy: 0, fz: .4, bank: 0,
      px: g ? g.x : 0, py: g ? g.y : 0, pz: g ? g.z : 0, state: g ? PERCH : FLY, fold: g ? 1 : 0, amp: .3, beat: rnd(0, 6), yaw: rnd(-1.4, 1.4),
      timer: g ? rnd(14, 46) : 0, flee: 0, spooked: false, orbit: rnd(0, 6.28), reach: rnd(2.1, 3.7), turn: random() < .7 ? 1 : -1, high: rnd(-.3, .45), size: rnd(.185, .235), guideEmphasis: 0,
    });
  }
  const birdMesh = birdShape();
  const birdGeometry = geometry(birdMesh.index, { position: [birdMesh.position, 3], normal: [birdMesh.normal, 3], aPart: [birdMesh.part, 2] },
    { aPos: [birdPos, 3], aFwd: [birdFwd, 3], aSt: [birdSt, 4], aBank: [birdBank, 1] }, BIRDS);
  for (const name of ['aPos', 'aFwd', 'aSt', 'aBank']) birdGeometry.attributes[name].setUsage(T.DynamicDrawUsage);
  add(birdGeometry, material(BIRD_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);

  const MOTES = 90, motePos = new Float32Array(MOTES * 3), moteSpin = new Float32Array(MOTES * 4), moteVel = new Float32Array(MOTES * 3), moteRate = new Float32Array(MOTES * 2);
  for (let i = 0; i < MOTES; i++) {
    motePos.set([rnd(-6, 6), rnd(-1.8, 2.4), rnd(-4, 3)], i * 3);
    moteSpin.set([rnd(0, 6.28), rnd(0, 6.28), rnd(.018, .042), random() < .4 ? 1 : rnd(0, .5)], i * 4);
    moteRate.set([rnd(-1.3, 1.3), rnd(.5, 1.7)], i * 2);
  }
  let moteNext = 0;
  const moteGeometry = geometry([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1], { position: [[0, 0, .25, -1, 0, 0, 0, -.62, .1, 1, 0, 0, 0, .62, .1], 3] },
    { aPos: [motePos, 3], aSpin: [moteSpin, 4] }, MOTES);
  moteGeometry.attributes.aPos.setUsage(T.DynamicDrawUsage);
  moteGeometry.attributes.aSpin.setUsage(T.DynamicDrawUsage);
  add(moteGeometry, material(MOTE_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);

  const CRUMBS = 44, SEEDS = 10, BITS = CRUMBS + SEEDS;
  const bitPos = new Float32Array(BITS * 3), bitLook = new Float32Array(BITS * 3), bits = [];
  for (let i = 0; i < BITS; i++) {
    bits.push({ live: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, size: 0, spin: rnd(-6, 6), age: 0 });
    bitLook[i * 3 + 2] = i < CRUMBS ? random() * .6 : 1;
    bitPos[i * 3 + 1] = -9;
  }
  const bitGeometry = geometry([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5],
    { position: [[1, .1, 0, -1, 0, .2, 0, 1.2, 0, .1, -1, 0, 0, 0, .9, 0, .2, -.9], 3] }, { aPos: [bitPos, 3], aBit: [bitLook, 3] }, BITS);
  bitGeometry.attributes.aPos.setUsage(T.DynamicDrawUsage);
  bitGeometry.attributes.aBit.setUsage(T.DynamicDrawUsage);
  add(bitGeometry, material(BIT_VERTEX, PLAIN_FRAGMENT, { side: T.DoubleSide }), 1);

  const PUFFS = 16, puffAt = new Float32Array(PUFFS * 4), puffHaze = new Float32Array(PUFFS * 2), puffs = [];
  for (let i = 0; i < PUFFS; i++) { puffs.push({ age: 99, x: 0, y: -9, z: 0, vx: 0, vy: 0, strength: 0, life: 5 }); puffHaze[i * 2 + 1] = random(); puffAt[i * 4 + 1] = -9; }
  let puffNext = 0;
  const puffGeometry = geometry([0, 1, 2, 0, 2, 3], { position: [[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3] }, { aPuff: [puffAt, 4], aHaze: [puffHaze, 2] }, PUFFS);
  puffGeometry.attributes.aPuff.setUsage(T.DynamicDrawUsage);
  puffGeometry.attributes.aHaze.setUsage(T.DynamicDrawUsage);
  add(puffGeometry, material(PUFF_VERTEX, PUFF_FRAGMENT, { transparent: true, depthWrite: false }), 5);

  /* ---------------------------------------------------------------- state */

  let trust = .2, hackle = 0, recoil = 0, hush = 0, sulk = 0;
  let breath = -1.2, breathAmp = .13, sighAge = 99, lastSwell = 0;
  let flank = 0, gaze = false, gazeAge = 0, open = 0, wary = 0, blinkAge = 99, nextBlink = 3;
  let rollAim = 0, roll = 0, liftAim = 0, lift = 0, flinch = 0, flinchV = 0, settle = 0, tail = 0;
  let rollNow = 0, liftNow = 0;
  let seen = false, aimX = 0, aimY = 0, speed = 0, pressTravel = 0, pressAge = 0, lastPress = -9, pressed = false, pressRough = false;
  let jabCool = 0, still = 0, heldTurn = false, calm = 0, idle = 0, sinceTurn = 0, strokeBank = 0, bankNeed = 1.2;
  let strokeClock = 0, strokeDistance = 0, careClock = 0, lureClock = 0, seedClock = 5, sownCount = 0, crumbClock = 0, handGlow = 0;
  const cursor = [5, 2, 0], slots = [[5, TOUCHES], [2, 5], [0, 2]];
  const hit = { on: false, x: 0, y: 4, z: 4, phi: .9 }, ray = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  const hand = { gentle: false, down: false, mx: 0, my: 0 };
  let lastPuff = -9, restX = 0, restY = 0;
  const lean = U.uLeanP.value, leanV = U.uLeanV.value;
  const contact = new T.Vector3(), eyeAt = new T.Vector3(), scratch = new T.Vector3();

  function swell(x) {
    const shape = breathShape, p = breath - x * shape.delay;
    const b = Math.sin(p + shape.inflection * Math.sin(p)) * breathAmp *
      (1 - shape.falloff * smooth(shape.start, shape.end, x));
    const a = sighAge - shape.travel * (x - shape.origin);
    return b + U.uSighAmp.value * smooth(0, shape.rise, a) * (1 - smooth(shape.crest, shape.settle, a));
  }

  // Evaluate the same waves for contact points outside the vertex shader. — GPT-6.3 Astra
  function carry(x, y, z, now, out) {
    const r = Math.hypot(y, z) || 1, ey = y / r, ez = z / r;
    let h = swell(x);
    for (let i = 0; i < TOUCHES; i++) {
      const s = touchKind[i * 2], age = now - touchAt[i * 4 + 3];
      if (s < waveShape.threshold || age < 0 || age > waveShape.life) continue;
      const w = WAVES[touchKind[i * 2 + 1]];
      const d = Math.hypot(x - touchAt[i * 4], y - touchAt[i * 4 + 1], z - touchAt[i * 4 + 2]) + waveShape.epsilon;
      const q = (d - w.speed * age) / w.width;
      h += w.amp * Math.exp(-q * q - w.fade * age) * Math.min(age * waveShape.attack, 1) *
        s / (1 + d * waveShape.falloff) * Math.cos(w.beat * q);
    }
    const g = Math.exp(-(sq(x - lean.x) + sq(y - lean.y) + sq(z - lean.z)) / LEAN_SPREAD);
    const qy = y + ey * h + leanV.y * g, qz = z + ez * h + leanV.z * g, c = Math.cos(rollNow), s = Math.sin(rollNow);
    return out.set(x + leanV.x * g, AXIS_Y + liftNow + qy * c + qz * s, AXIS_Z + qz * c - qy * s);
  }

  // Height of a point on the pointer's ray above the skin as it is standing right now.
  function above(t) {
    const x = ray.x + ray.dx * t, y = ray.y + ray.dy * t, z = ray.z + ray.dz * t, r = Math.hypot(y, z), base = girth(x);
    if (Math.abs(x) > 9.4 || r > base + 1.7) return 1;
    const phi = Math.atan2(y, z);
    if (phi < PHI_LOW || phi > PHI_HIGH) return 1;
    const g = Math.exp(-(sq(x - lean.x) + sq(y - lean.y) + sq(z - lean.z)) / LEAN_SPREAD);
    return r - base - land(x, phi) - swell(x) - (leanV.y * y + leanV.z * z) / (r || 1) * g;
  }

  // Where the pointer's ray meets the moving hill, answered in the hill's own coordinates so a touch
  // stays on the same patch of moss while the animal breathes or rolls. — Claude Opus 5.6
  function probe(eye, aim) {
    const c = Math.cos(rollNow), s = Math.sin(rollNow);
    let dx = aim.x - eye.x, dy = aim.y - eye.y, dz = aim.z - eye.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    const wy = eye.y - AXIS_Y - liftNow, wz = eye.z - AXIS_Z;
    const oy = wy * c - wz * s, oz = wz * c + wy * s, ry = dy * c - dz * s, rz = dz * c + dy * s;
    ray.x = eye.x; ray.y = oy; ray.z = oz; ray.dx = dx; ray.dy = ry; ray.dz = rz;
    hit.on = false;
    let before = 4.5;
    for (let t = 4.8; t < 17; t += .3) {
      if (above(t) < 0) {
        let far = t;
        for (let k = 0; k < 7; k++) { const m = (before + far) / 2; if (above(m) < 0) far = m; else before = m; }
        const x = eye.x + dx * far, phi = Math.atan2(oy + ry * far, oz + rz * far), r = girth(x) + land(x, phi);
        hit.on = true; hit.x = x; hit.phi = phi; hit.y = r * Math.sin(phi); hit.z = r * Math.cos(phi);
        return;
      }
      before = t;
    }
  }

  function touch(kind, strength, now) {
    const i = cursor[kind], [first, end] = slots[kind];
    cursor[kind] = i + 1 < end ? i + 1 : first;
    touchAt[i * 4] = hit.x; touchAt[i * 4 + 1] = hit.y; touchAt[i * 4 + 2] = hit.z; touchAt[i * 4 + 3] = now;
    touchKind[i * 2] = strength; touchKind[i * 2 + 1] = kind;
  }

  function puff(strength) {
    const p = puffs[puffNext];
    puffNext = (puffNext + 1) % PUFFS;
    p.age = 0; p.life = rnd(4.2, 6.4); p.strength = strength;
    p.x = 4.3 + rnd(-.3, .4); p.y = -1.25 + liftNow * .55 + rnd(-.25, .2); p.z = rnd(.1, .9); p.vx = -rnd(.45, .95) * (.6 + strength); p.vy = rnd(.12, .34);
  }

  function release(x, y, z) {
    const i = moteNext;
    moteNext = (moteNext + 1) % MOTES;
    motePos[i * 3] = x; motePos[i * 3 + 1] = y; motePos[i * 3 + 2] = z;
    moteVel[i * 3] = rnd(-.1, .5); moteVel[i * 3 + 1] = rnd(.35, .8); moteVel[i * 3 + 2] = rnd(0, .4);
  }

  // A soft tap is answered by the whole animal: one long breath, and a slow swell that reaches each
  // pool in turn and rings it as it passes. — Claude Opus 5.6
  function answer(now) {
    touch(2, 1, now);
    if (sighAge > 7.2) sighAge = 0;
    trust = Math.min(1, trust + .02);
    pools.forEach((q, i) => {
      poolDyn[i * 4 + 2] = now + Math.hypot(q.cx - hit.x, q.cy - hit.y, q.cz - hit.z) / WAVES[2].speed;
      poolDyn[i * 4 + 3] = 1;
    });
    if (gaze && open > .4) nextBlink = Math.min(nextBlink, .5);
    if (zonePlay && hit.on) {
      let nearest = -1, distance = .76;
      for (let j = 0; j < trail.length; j++) {
        const k = trail[j] * 3;
        const d = Math.hypot(hit.x - flower.anchor[k], hit.y - flower.anchor[k + 1], hit.z - flower.anchor[k + 2]);
        if (d < distance) { nearest = j; distance = d; }
      }
      if (nearest >= 0) callBird(nearest < trail.length / 2 ? 1 : -1, now);
    }
  }

  function flee(b, away) {
    b.state = FLY; b.flee = away; b.spooked = false;
    b.vx = (b.x - contact.x) * .8 + rnd(.2, 1.1); b.vy = rnd(1.0, 1.7); b.vz = rnd(-.7, .5);
  }

  // A jab costs trust at once and shows it everywhere: skin, grass, flowers, water, birds and eye.
  function strike(force, now) {
    if (zonePlay) stopFlight();
    jabCool = .55; sulk = 1.3 * force;
    trust = Math.max(0, trust - .17 * force);
    touch(1, .6 + .9 * force, now);
    hackle = Math.min(1, hackle + .9 * force); recoil = Math.min(1, recoil + force); hush = Math.min(1, hush + .9 * force);
    flinchV += 1.5 * force;
    if (force > .6) { wary = 3.4; strokeBank = 0; still = 0; }
    pools.forEach((q, i) => {
      const d = Math.hypot(q.cx - hit.x, q.cy - hit.y, q.cz - hit.z), f = force * 2.1 / (1 + d * .45), a = rnd(0, 6.28);
      q.velX += Math.cos(a) * f; q.velY += Math.sin(a) * f;
      poolDyn[i * 4 + 2] = now + d / WAVES[1].speed; poolDyn[i * 4 + 3] = .7 * force;
    });
    for (let i = 0; i < FLOWERS; i++) {
      const d = Math.hypot(flower.anchor[i * 3] - hit.x, flower.anchor[i * 3 + 1] - hit.y, flower.anchor[i * 3 + 2] - hit.z);
      if (d < 1.2 + 1.9 * force) flower.want[i] = 0;
    }
    for (const b of birds) {
      if (b.state === FLY) { if (force > .6) b.flee = Math.max(b.flee, 3); continue; }
      const d = Math.hypot(b.px - hit.x, b.py - hit.y, b.pz - hit.z);
      if (d < 1.6 + 4 * force) { b.spooked = true; b.timer = Math.min(b.timer, d * .13); }
    }
  }

  // Birds carry seeds between places you have been kind to. What they drop takes root for the visit.
  function sow(x, phi) {
    if (Math.abs(x) > 6 || phi < 12 * DEG || phi > 166 * DEG || nearVillage(x, phi)) return;
    const g = spot(x, phi);
    if (g.rock > .5 || g.eye < 1.12 || g.water < 1.2) return;
    sownCount++;
    if (sownCount % 5 === 3) {
      const grove = groves[sownCount % 2];
      if (grove.next < grove.count) {
        setTree(grove, grove.next, g, rnd(.42, .62), random() < .5 ? .9 : 0);
        grove.grow[grove.next++] = .02;
        for (const name of ['aAnchor', 'aUp', 'aVar']) grove.geometry.attributes[name].needsUpdate = true;
        return;
      }
    }
    if (sownCount >= SOWN * 1.25) return;
    let free = -1;
    for (let i = WILD; i < MEADOW; i++) if (flower.grow[i] === 0) { free = i; break; }
    if (free < 0) return;
    setFlower(free, g, Math.floor(rnd(0, 5)), rnd(.12, .19));
    flower.grow[free] = .01; flower.want[free] = 1; flower.rank[free] = 0;
    for (const name of ['aAnchor', 'aUp', 'aVar', 'aTint']) bloomGeometry.attributes[name].needsUpdate = true;
  }

  function dropSeed(b) {
    for (let i = CRUMBS; i < BITS; i++) {
      const s = bits[i];
      if (s.live) continue;
      s.live = true; s.age = 0; s.size = .030; s.x = b.x; s.y = b.y - .05; s.z = b.z; s.vx = b.vx * .4; s.vy = -.1; s.vz = b.vz * .4;
      return;
    }
  }

  function turnOver() {
    if (zonePlay) stopFlight();
    flank = 1 - flank; sinceTurn = 0; strokeBank = 0;
    if (gaze) { gaze = false; bankNeed = 2.6; } else bankNeed = 1.2;
  }

  // Give the visitor a route to draw, then a reason to touch it again. Buds ride the same
  // moving moss as the wild flowers. Only the newest stroke is a path, so a long visit
  // never fills the hill or crowds out seeds dropped by the flock. — GPT-6.3 Astra
  const trail = [];
  let painting = false, guide = null, destination = 0, direction = 1;
  function stopFlight() {
    if (guide) { guide.state = FLY; guide.flee = 0; guide = null; }
  }
  function paintTrail(frame, now) {
    if (frame.pressed) painting = false;
    if (frame.released) {
      if (painting && sulk <= 0) callBird(1, now);
      painting = false;
    }
    if (!pressed || frame.pressed || !hand.gentle || pressTravel < .3 || Math.abs(hit.x) > 6 || nearVillage(hit.x, hit.phi)) return;
    if (painting) {
      const k = trail[trail.length - 1] * 3;
      if (Math.hypot(hit.x - flower.anchor[k], hit.y - flower.anchor[k + 1], hit.z - flower.anchor[k + 2]) < .43) return;
    }
    const g = spot(hit.x, hit.phi);
    if (g.eye < 1.10 || g.water < 1.08) return;
    if (!painting) {
      stopFlight();
      for (const i of trail) flower.grow[i] = flower.dyn[i * 2 + 1] = 0;
      trail.length = 0;
      painting = true;
    }
    const i = trail.length === TRAIL ? trail.shift() : MEADOW + trail.length;
    trail.push(i);
    setFlower(i, g, 1, .17);
    flower.vary[i * 4 + 2] = .23;
    flower.want[i] = 0; flower.grow[i] = .05; flower.dyn[i * 2] = .15;
    for (const name of ['aAnchor', 'aUp', 'aVar', 'aTint']) bloomGeometry.attributes[name].needsUpdate = true;
  }

  // Tap either end to send the bird the other way. Let it reach each actual blossom
  // before handing on the pollen, even during a breath or a slow frame. — GPT-6.3 Astra
  function callBird(step, now) {
    if (!trail.length) return;
    direction = step;
    destination = step > 0 ? 0 : trail.length - 1;
    const k = trail[destination] * 3;
    carry(flower.anchor[k], flower.anchor[k + 1], flower.anchor[k + 2], now, scratch);
    if (!guide) {
      let nearest = Infinity;
      for (const bird of birds) {
        const d = sq(bird.x - scratch.x) + sq(bird.y - scratch.y) + sq(bird.z - scratch.z);
        if (!bird.spooked && bird.flee <= 0 && d < nearest) { nearest = d; guide = bird; }
      }
    }
    if (!guide) return;
    guide.state = FORAGE; guide.timer = 4;
    for (const i of trail) flower.want[i] = 0;
  }
  function visitFlower(b, now, dt) {
    b.timer -= dt;
    if (b.timer <= 0) { stopFlight(); return; }
    const i = trail[destination], k = i * 3;
    carry(flower.anchor[k], flower.anchor[k + 1], flower.anchor[k + 2], now, scratch);
    const dx = scratch.x - b.x, dy = scratch.y + .32 - b.y, dz = scratch.z + .24 - b.z;
    const d = Math.hypot(dx, dy, dz), pace = Math.min(3.7, 1.25 + 1.3 * d) / Math.max(.1, d);
    const steer = ease(15, dt);
    b.vx += (dx * pace - b.vx) * steer;
    b.vy += (dy * pace + .82 * smooth(.15, .65, d) - b.vy) * steer;
    b.vz += (dz * pace - b.vz) * steer;
    b.amp += (.78 - b.amp) * steer;
    if (d > .17) return;
    b.timer = 4;
    flower.want[i] = 1;
    for (let p = 0; p < 3; p++) release(scratch.x, scratch.y + .18, scratch.z + .12);
    destination += direction;
    if (destination < 0 || destination >= trail.length) {
      dropSeed(b);
      b.vy = 1.4;
      stopFlight();
    }
  }

  /* ---------------------------------------------------------------- one frame */

  function readHand(frame, dt, now) {
    const { aim } = frame;
    if (!seen) { seen = true; aimX = aim.x; aimY = aim.y; }
    let mx = aim.x - aimX, my = aim.y - aimY, moved = Math.hypot(mx, my);
    aimX = aim.x; aimY = aim.y;
    // On touch screens a new press arrives from nowhere; that is not a fast movement.
    if (frame.pressed && moved > .5) { mx = my = moved = 0; }
    const raw = dt > .0005 ? Math.min(moved / dt, 30) : speed;
    speed += (raw - speed) * ease(12, dt);
    probe(frame.camera.position, aim);
    jabCool -= dt; sulk -= dt; sinceTurn += dt;

    if (frame.pressed) {
      pressRough = now - lastPress < .4 || speed > 5.5;
      pressed = true; pressTravel = 0; pressAge = 0; lastPress = now; still = 0; heldTurn = false;
      if (pressRough) strike(1, now); else if (hit.on) touch(0, 1.15, now);
    }
    const down = frame.down || frame.pressed;
    if (pressed) {
      // The approach to a flower belongs to the previous hover. Counting that
      // step used to swallow a tap just beside the last bud at some zoom levels.
      // Found and fixed by GPT-6.3 Astra.
      if (!frame.pressed || !trail.length) pressTravel += moved;
      pressAge += dt;
    }
    if (hit.on && jabCool <= 0) {
      if (down && speed > 6.8) strike(1, now);
      else if (!down && speed > 13) strike(.3, now);
    }
    if (frame.released) {
      if (pressed && !pressRough && pressAge < .42 && pressTravel < .3) answer(now);
      pressed = false; still = 0; heldTurn = false;
    }

    // The lower limits keep an unsteady but resting hand from counting as a stroke.
    const gentle = hit.on && speed > (down ? .14 : .26) && speed < 3.9 && sulk <= 0;
    if (gentle) {
      // About eight seconds of pressed stroking, or fifteen of hovering, is enough to meet the eye.
      trust = Math.min(1, trust + dt * (down ? .066 : .036));
      strokeBank += dt;
      strokeClock -= dt; strokeDistance += moved;
      if (strokeClock <= 0 && strokeDistance > .12) { touch(0, down ? 1 : .55, now); strokeClock = .30; strokeDistance = 0; }
    } else if (hit.on && speed < .3 && sulk <= 0 && trust < .6) trust += dt * .010;
    if (trust < .25) trust += dt * .010;
    calm = hit.on && speed < .9 && sulk <= 0 ? calm + dt : speed > 2.5 ? 0 : Math.max(0, calm - dt * 2);
    idle = speed < .26 && !down ? idle + dt : 0;
    if (idle > 20 && trust > .66) trust -= dt * .010;

    // Holding still lets it settle, and once settled it turns its other side to the sun. Stillness is
    // judged by distance from where the hand came to rest, so the slowest stroke is still a stroke and
    // a hand-held wand does not have to be perfectly steady. — Claude Opus 5.6
    if (!down || !hit.on || sulk > 0 || Math.hypot(aim.x - restX, aim.y - restY) > .26) { restX = aim.x; restY = aim.y; still = 0; } else still += dt;
    if (still > (gaze ? 2.8 : 2.0) && !heldTurn) { heldTurn = true; turnOver(); }
    if (!gaze && idle > 18 && sinceTurn > 38) turnOver();
    if (gaze && idle > 32) { gaze = false; strokeBank = 0; bankNeed = 1.2; sinceTurn = 0; }
    if (!gaze && trust > .7 && strokeBank > bankNeed && !heldTurn) { gaze = true; gazeAge = 0; crumbClock = 0; nextBlink = 5; }
    if (gaze && trust < .48) { gaze = false; strokeBank = 0; sinceTurn = 0; }
    hand.gentle = gentle; hand.down = down; hand.mx = mx; hand.my = my;
  }

  function moveBody(dt, now) {
    hackle *= Math.exp(-dt * 1.5); recoil *= Math.exp(-dt * 1.0); hush = Math.max(0, hush - dt * .16);
    settle += (smooth(.2, 1.7, still) - settle) * ease(2.2, dt);
    const nervous = clamp(hackle * 1.2 + (1 - trust) * .12, 0, 1);
    breath += dt * (.97 + .9 * nervous - .22 * settle);
    breathAmp += ((.13 - .05 * nervous + .03 * settle) - breathAmp) * ease(1.2, dt);
    const sighBefore = sighAge;
    sighAge += dt;
    U.uSighAmp.value = .27;
    if (sighBefore < 2.6 && sighAge >= 2.6) for (let k = 0; k < 9; k++) puff(rnd(.5, 1));
    const s = swell(2);
    if (s < lastSwell && lastSwell > .055 && now - lastPuff > 4) { lastPuff = now; puff(.4); puff(.28); }
    lastSwell = s;

    const rollGoal = gaze ? GAZE_ROLL : flank ? FLANK_ROLL : 0, liftGoal = gaze ? GAZE_LIFT : flank ? .15 : 0;
    rollAim += (rollGoal - rollAim) * ease(.55, dt); roll += (rollAim - roll) * ease(1.05, dt);
    liftAim += (liftGoal - liftAim) * ease(.6, dt); lift += (liftAim - lift) * ease(1.1, dt);
    for (let k = 0; k < 2; k++) { flinchV += (-62 * flinch - 8.5 * flinchV) * dt / 2; flinch += flinchV * dt / 2; }
    const rollBefore = rollNow;
    rollNow = roll - flinch * .20; liftNow = lift + flinch * .35 - settle * .10;

    // The bulge follows the hand like a back arching under a palm, and pulls away after a jab.
    const nearEye = hit.on ? Math.exp(-(sq(hit.x - EYE.x) / 4 + sq(hit.y - EYE.y) + sq(hit.z - EYE.z)) * .7) : 0;
    let amp = hit.on ? (.11 + .17 * trust) * (hand.down ? 1.4 : 1) * (1 - .65 * nearEye * open) : 0;
    amp -= recoil * .34;
    const follow = ease(Math.abs(amp) > .02 && leanV.lengthSq() > .0009 ? 5 : 40, dt);
    if (hit.on) { lean.x += (hit.x - lean.x) * follow; lean.y += (hit.y - lean.y) * follow; lean.z += (hit.z - lean.z) * follow; }
    const lr = Math.hypot(lean.y, lean.z) || 1, sy = lean.y / lr, sz = lean.z / lr;
    const dragX = hand.gentle && dt > .0005 ? clamp(hand.mx / dt * .035, -.10, .10) : 0, dragY = hand.gentle && dt > .0005 ? clamp(hand.my / dt * .035, -.10, .10) : 0;
    const le = ease(3.4, dt);
    leanV.x += (dragX - leanV.x) * le; leanV.y += (sy * amp + sz * dragY - leanV.y) * le; leanV.z += (sz * amp - sy * dragY - leanV.z) * le;
    return dt > .0005 ? (rollNow - rollBefore) / dt : 0;
  }

  function moveEye(frame, dt, now) {
    wary = Math.max(0, wary - dt);
    let want = 0, rate = .42;
    if (gaze) {
      gazeAge += dt;
      want = gazeAge > 1.7 ? lerp(.52, .97, smooth(.5, .84, trust)) : 0;
      if (hand.gentle && hand.down) want *= .86;
      if (wary > 0) { want = wary > 1.7 ? 0 : .30; rate = 2.8; }
    } else {
      want = .048 * smooth(.42, .68, trust) * (.5 + .5 * Math.sin(now * .8)) * (1 - Math.min(1, wary));
      if (wary > 0) rate = 2.8;
    }
    open = Math.max(0, open + clamp((want - open) * ease(4, dt), -dt * rate, dt * (gaze ? .30 : .08)));
    if (gaze && open > .04 && open < .5 && wary <= 0) {
      crumbClock -= dt;
      if (crumbClock <= 0) {
        crumbClock = .045;
        for (let i = 0; i < CRUMBS; i++) if (!bits[i].live) {
          const c = rnd(-.95, .95), b = bits[i], k = 1 - c * c;
          const X = EYE_W * c, Y = k * .3 + rnd(-.1, .5) * k, Z = ballRest(X, Y) - EYE_SLANT * X + .16;
          carry(EYE.x + X, EYE.y + UP_Y * Y + OUT_Y * Z, EYE.z + UP_Z * Y + OUT_Z * Z, now, scratch);
          b.live = true; b.age = 0; b.size = rnd(.012, .038); b.x = scratch.x; b.y = scratch.y; b.z = scratch.z + .06;
          b.vx = rnd(-.15, .15); b.vy = rnd(-.1, .25); b.vz = rnd(.15, .5);
          break;
        }
      }
    }
    // It wakes looking past you, then finds the hand, slowly, and stays with it.
    carry(EYE.x, EYE.y, EYE.z, now, eyeAt);
    const found = gaze && open > .55 && gazeAge > 5.4;
    const lookX = found ? clamp((frame.aim.x - eyeAt.x) * .30 - .14, -.76, .62) : -.52, lookY = found ? clamp((frame.aim.y - eyeAt.y) * .24 - .09, -.32, .26) : .12;
    const g = U.uGaze.value, turn = ease(found ? 2.5 : .8, dt);
    g.x += (lookX - g.x) * turn; g.y += (lookY - g.y) * turn;
    blinkAge += dt;
    if (gaze && open > .45) { nextBlink -= dt; if (nextBlink <= 0) { blinkAge = 0; nextBlink = rnd(5.5, 9.5); } }
    const blink = smooth(0, .62, blinkAge) * (1 - smooth(.80, 1.95, blinkAge));
    U.uOpen.value = open * (1 - .985 * blink);
    U.uPupil.value += ((.90 + .16 * trust - .18 * hackle + .03 * Math.sin(now * .6)) - U.uPupil.value) * ease(1.5, dt);
    tail += ((gaze ? smooth(.4, .9, open) * (.55 + .45 * Math.sin(now * .33)) * 1.25 : 0) - tail) * ease(.7, dt);
  }

  function movePools(dt, now, rollSpeed) {
    let spill = 0;
    for (let i = 0; i < pools.length; i++) {
      const q = pools[i], k = i * 4;
      if (hand.gentle) {
        const d = Math.hypot(q.cx - hit.x, q.cy - hit.y, q.cz - hit.z);
        if (d < 1.1) { q.velX -= hand.mx * (1.1 - d) * 1.6; q.velY -= hand.my * (1.1 - d) * 1.6; }
      }
      q.velY += rollSpeed * dt * 5;
      q.velX += (-27 * q.tiltX - 1.9 * q.velX) * dt; q.velY += (-27 * q.tiltY - 1.9 * q.velY) * dt;
      q.tiltX = clamp(q.tiltX + q.velX * dt, -.30, .30); q.tiltY = clamp(q.tiltY + q.velY * dt, -.30, .30);
      const off = Math.abs(rollNow - q.home), full = 1 - smooth(24 * DEG, 44 * DEG, off);
      q.fill += (full - q.fill) * ease(full > q.fill ? .5 : 2, dt);
      if (!q.home) spill = Math.max(spill, smooth(.1, .5, q.fill - full));
      q.drip -= dt;
      if (q.drip <= 0 && now - poolDyn[k + 2] > 3.2) { poolDyn[k + 2] = now; poolDyn[k + 3] = q.home ? .32 : .22; q.drip = q.home ? rnd(3.2, 5) : rnd(7, 16); }
      poolDyn[k] = q.tiltX; poolDyn[k + 1] = q.tiltY; poolFill[i] = Math.max(.02, q.fill);
    }
    U.uSpill.value += (spill - U.uSpill.value) * ease(1.6, dt);
    poolGeometry.attributes.aDyn.needsUpdate = true;
    poolGeometry.attributes.aFill.needsUpdate = true;
  }

  function growPlants(dt, now) {
    for (const i of trail) {
      flower.grow[i] = Math.min(1, flower.grow[i] + dt * 3);
      const j = i * 2, open = flower.want[i], gleam = .5 + .5 * Math.sin(now * 3 - i * .7);
      flower.dyn[j] += ((open ? 1 : .25 + .10 * gleam) - flower.dyn[j]) * ease(10, dt);
      flower.dyn[j + 1] = smooth(0, 1, flower.grow[i]) * (1 + .13 * gleam);
      flower.tint[i * 3] = 1;
      flower.tint[i * 3 + 1] = .25 + .58 * flower.dyn[j];
      flower.tint[i * 3 + 2] = .65 - .50 * flower.dyn[j];
    }
    if (trail.length) bloomGeometry.attributes.aTint.needsUpdate = true;
    for (let i = 0; i < MEADOW; i++) {
      const k = i * 3;
      if (hand.gentle) {
        const d = sq(flower.anchor[k] - hit.x) + sq(flower.anchor[k + 1] - hit.y) + sq(flower.anchor[k + 2] - hit.z);
        if (d < (hand.down ? .95 : .5) && flower.want[i] < 1 && flower.grow[i] > .5) {
          flower.want[i] = 1;
          if (random() < .6) { carry(flower.anchor[k], flower.anchor[k + 1], flower.anchor[k + 2], now, scratch); release(scratch.x, scratch.y + .1, scratch.z + .1); }
        }
      }
      const mood = smooth(flower.rank[i] * .95, flower.rank[i] * .95 + .18, trust) * .92;
      const goal = Math.max(mood, flower.want[i]) * (1 - .9 * hush) + .05, j = i * 2;
      flower.dyn[j] += (goal - flower.dyn[j]) * ease(goal < flower.dyn[j] ? 5 : 1.5, dt);
      if (flower.grow[i] > 0 && flower.grow[i] < 1) flower.grow[i] = Math.min(1, flower.grow[i] + dt / 6);
      const g = flower.grow[i];
      flower.dyn[j + 1] = g <= 0 ? 0 : g < 1 ? smooth(0, .85, g) * (1 + .14 * Math.sin(g * Math.PI)) : 1;
    }
    bloomGeometry.attributes.aDyn.needsUpdate = true;
    for (const grove of groves) {
      let changed = false;
      for (let i = 0; i < grove.next; i++) if (grove.grow[i] < 1) { grove.grow[i] = Math.min(1, grove.grow[i] + dt * .085); changed = true; }
      if (changed) grove.geometry.attributes.aGrow.needsUpdate = true;
    }
    // Stroked moss keeps a greener, flowering trail for the rest of the visit.
    careClock -= dt;
    if (hand.gentle && careClock <= 0) {
      careClock = .12;
      let i0 = 0, i1 = COLS;
      while (i0 < COLS && columns[i0] < hit.x - .6) i0++;
      while (i1 > 0 && columns[i1] > hit.x + .6) i1--;
      const pitch = (PHI_HIGH - PHI_LOW) / ROWS, mid = Math.round((hit.phi - PHI_LOW) / pitch), half = 7;
      for (let j = Math.max(0, mid - half); j <= Math.min(ROWS, mid + half); j++) for (let i = i0; i <= i1; i++) {
        const v = j * (COLS + 1) + i, d = sq(bodyPosition[v * 3] - hit.x) + sq(bodyPosition[v * 3 + 1] - hit.y) + sq(bodyPosition[v * 3 + 2] - hit.z);
        care[v] = Math.min(1, care[v] + .20 * (hand.down ? 1 : .5) * Math.exp(-d * 7));
      }
      careAttribute.needsUpdate = true;
    }
  }

  function moveBirds(dt, now, frame) {
    let near = 0;
    for (const b of birds) if (b.state !== FLY && b !== guide && sq(b.px - hit.x) + sq(b.py - hit.y) + sq(b.pz - hit.z) < 2) near++;
    // Calm company brings them down, one at a time, near the light.
    lureClock -= dt;
    if (hit.on && calm > .9 && trust > .1 && near < 7 && lureClock <= 0) {
      lureClock = 1.0 - .55 * trust;
      let best = null, score = 1e9;
      for (const b of birds) if (b.state === FLY && b.flee <= 0) { const d = sq(b.x - contact.x) + sq(b.y - contact.y); if (d < score) { score = d; best = b; } }
      for (let k = 0; best && k < 6; k++) {
        const a = rnd(0, 6.28), r = rnd(.42, 1.1), g = spot(hit.x + Math.cos(a) * r, hit.phi + Math.sin(a) * r / 5.3);
        if (g.eye < 1.06 || g.water < 1.2) continue;
        best.state = LAND; best.timer = 0; best.px = g.x; best.py = g.y; best.pz = g.z; best.yaw = Math.atan2(contact.x - best.x, .6) + rnd(-.5, .5);
        break;
      }
    }
    seedClock -= dt;
    for (let i = 0; i < BIRDS; i++) {
      const b = birds[i];
      let dx = 0, dy = 0, dz = 0;
      const ovx = b.vx, ovz = b.vz;
      if (b.state === PERCH) {
        carry(b.px, b.py, b.pz, now, scratch);
        b.x = scratch.x; b.y = scratch.y; b.z = scratch.z; b.vx = b.vy = b.vz = 0;
        b.fold = Math.min(1, b.fold + dt * 2.6); b.amp *= Math.exp(-dt * 6); b.timer -= dt; b.bank *= Math.exp(-dt * 5);
        if (random() < dt * .22) b.yaw += rnd(-.9, .9);
        const e = ease(6, dt);
        b.fx += (Math.sin(b.yaw) - b.fx) * e; b.fz += (Math.cos(b.yaw) - b.fz) * e; b.fy += (.10 * Math.sin(now * 1.1 + b.orbit * 5) - b.fy) * e;
        const close = sq(b.x - contact.x) + sq(b.y - contact.y) + sq(b.z - contact.z);
        if (hit.on && speed > 4.5 && close < 1.4) b.timer = 0;
        // Birds rolled out of sight take to the air rather than riding underneath.
        if (b.y < -3.2) b.timer = 0;
        if (b.timer <= 0) flee(b, b.spooked ? rnd(4, 7) + (1 - trust) * 7 : .6);
      } else {
        b.fold = Math.max(0, b.fold - dt * 4);
        if (b.state === FORAGE) visitFlower(b, now, dt);
        else if (b.state === LAND) {
          carry(b.px, b.py, b.pz, now, scratch);
          dx = scratch.x - b.x; dy = scratch.y - b.y; dz = scratch.z - b.z;
          const flat = Math.hypot(dx, dz), dist = Math.hypot(flat, dy);
          dy += Math.min(.5, flat * .32);
          const go = Math.min(2.4, dist * 1.7 + .28) / (Math.hypot(dx, dy, dz) || 1), e = ease(3.6, dt);
          b.vx += (dx * go - b.vx) * e; b.vy += (dy * go - b.vy) * e; b.vz += (dz * go - b.vz) * e;
          b.amp += ((dist < .8 ? .85 : .4) - b.amp) * ease(4, dt); b.timer += dt;
          if (dist < .10) { b.state = PERCH; b.timer = rnd(16, 40); if (random() < .5) sow(b.px + rnd(-.25, .25), Math.atan2(b.py, b.pz) + rnd(-.05, .05)); }
          else if (b.timer > 9) { b.state = FLY; b.flee = 1; }
        } else {
          b.flee -= dt;
          const a = now * .20 * b.turn + b.orbit, away = b.flee > 0 ? 1 : 0;
          let tx = .9 + Math.cos(a) * b.reach * 1.15 + away * 3.2, ty = 1.12 + liftNow * .5 + Math.sin(a * 2 + b.orbit) * .28 + b.high + away * .9, tz = -2.1 + Math.sin(a) * 2.1 - away * 5;
          if (!hit.on && !away && speed < 2) { tx = lerp(tx, frame.aim.x, .45); ty = lerp(ty, frame.aim.y + .15, .45); }
          for (const o of birds) if (o !== b && o.state === FLY) {
            const ox = b.x - o.x, oy = b.y - o.y, oz = b.z - o.z, d = ox * ox + oy * oy + oz * oz;
            if (d < .3 && d > 1e-5) { dx += ox / d * .22; dy += oy / d * .22; dz += oz / d * .22; }
          }
          dx += (tx - b.x) * 1.25 - b.vx * 1.05; dy += (ty - b.y) * 1.6 - b.vy * 1.3; dz += (tz - b.z) * 1.0 - b.vz * 1.0;
          const pull = Math.hypot(dx, dy, dz), cap = pull > 7 ? 7 / pull : 1;
          b.vx += dx * cap * dt; b.vy += dy * cap * dt; b.vz += dz * cap * dt;
          const v = Math.hypot(b.vx, b.vy, b.vz), top = away ? 3.4 : 1.9;
          if (v > top) { const k = top / v; b.vx *= k; b.vy *= k; b.vz *= k; }
          const work = clamp(.16 + .22 * smooth(-.6, .8, Math.sin(now * .5 + b.orbit * 3)) + b.vy * .5 + (away ? .35 : 0), .06, .85);
          b.amp += (work - b.amp) * ease(3, dt);
          if (seedClock <= 0 && trust > .3 && b.x > -3.4 && b.x < 2.4) { seedClock = rnd(5, 9); dropSeed(b); }
          // Left alone, some come down by themselves on whichever side is facing the visitor.
          if (b.flee <= 0 && random() < dt * .022 * (trust + .25)) {
            const g = spot(rnd(-3.4, 3), -rollNow + rnd(36, 78) * DEG);
            if (g.eye > 1.06 && g.water > 1.2) { b.state = LAND; b.timer = 0; b.px = g.x; b.py = g.y; b.pz = g.z; b.yaw = rnd(-1.4, 1.4); }
          }
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        // The head can rise into the flock's path, so flying birds are eased off the moving skin.
        const wy = b.y - AXIS_Y - liftNow, wz = b.z - AXIS_Z, out = Math.hypot(wy, wz) || 1, base = girth(b.x);
        if (Math.abs(b.x) < 9 && out < base + 1.4) {
          const under = base + land(b.x, Math.atan2(wy, wz) - rollNow) + (b.state === FLY ? .26 : -.04) - out;
          if (under > 0) {
            const step = Math.min(under, dt * 3.6), push = Math.min(under, .5) * dt * 9;
            b.y += wy / out * step; b.z += wz / out * step; b.vy += wy / out * push; b.vz += wz / out * push;
          }
        }
        const v = Math.hypot(b.vx, b.vz);
        if (v > .08) {
          const e = ease(5, dt);
          b.fx += (b.vx / v - b.fx) * e; b.fz += (b.vz / v - b.fz) * e; b.fy += (clamp(b.vy / v * .6, -.7, .7) - b.fy) * e;
          const swerve = dt > .0005 ? clamp(((b.vx - ovx) * -b.vz + (b.vz - ovz) * b.vx) / dt * -.35, -.8, .8) : 0;
          b.bank += (swerve - b.bank) * ease(2.5, dt);
        }
      }
      if (Math.hypot(b.fx, b.fz) < .05) b.fz = .3;
      b.beat += dt * (6.5 + 5 * b.amp);
      birdPos[i * 3] = b.x; birdPos[i * 3 + 1] = b.y; birdPos[i * 3 + 2] = b.z;
      birdFwd[i * 3] = b.fx; birdFwd[i * 3 + 1] = b.fy; birdFwd[i * 3 + 2] = b.fz;
      if (zonePlay) b.guideEmphasis += ((b === guide ? .3 : 0) - b.guideEmphasis) * ease(6, dt);
      birdSt[i * 4] = b.beat; birdSt[i * 4 + 1] = b.amp; birdSt[i * 4 + 2] = smooth(0, 1, b.fold); birdSt[i * 4 + 3] = b.size * (1 + b.guideEmphasis);
      birdBank[i] = b.bank;
    }
    const a = birdGeometry.attributes;
    a.aPos.needsUpdate = a.aFwd.needsUpdate = a.aSt.needsUpdate = a.aBank.needsUpdate = true;
  }

  function moveSmallThings(dt, now, frame) {
    const drag = ease(1.1, dt), hx = hit.on ? contact.x : frame.aim.x, hy = hit.on ? contact.y : frame.aim.y;
    for (let i = 0; i < MOTES; i++) {
      const k = i * 3, x = motePos[k], y = motePos[k + 1], z = motePos[k + 2];
      const wx = .30 + .20 * Math.sin(now * .3 + y * 1.4 + i), wy = -.035 + .13 * Math.sin(now * .47 + x * 1.1 + i * 2.1), wz = .10 * Math.sin(now * .37 + i);
      moteVel[k] += (wx - moteVel[k]) * drag; moteVel[k + 1] += (wy - moteVel[k + 1]) * drag; moteVel[k + 2] += (wz - moteVel[k + 2]) * drag;
      // Petals ignore depth when the hand passes, so any movement anywhere stirs something. — Claude Opus 5.6
      const dx = x - hx, dy = y - hy, f = Math.exp(-(dx * dx + dy * dy) * 2.2);
      if (f > .02) { moteVel[k] += clamp(hand.mx, -.3, .3) * f * 3.2 - dy * f * speed * dt * .9; moteVel[k + 1] += clamp(hand.my, -.3, .3) * f * 3.2 + dx * f * speed * dt * .9; }
      motePos[k] = x + moteVel[k] * dt; motePos[k + 1] = y + moteVel[k + 1] * dt; motePos[k + 2] = z + moteVel[k + 2] * dt;
      if (motePos[k] > 6.6 || motePos[k + 1] < -3.4 || motePos[k + 1] > 5 || motePos[k] < -8) { motePos[k] = rnd(-6.8, -5.4); motePos[k + 1] = rnd(-1.4, 2.6); motePos[k + 2] = rnd(-4, 3); moteVel[k] = moteVel[k + 1] = 0; }
      const spin = 1 + Math.min(3, Math.hypot(moteVel[k], moteVel[k + 1]));
      moteSpin[i * 4] += moteRate[i * 2] * spin * dt; moteSpin[i * 4 + 1] += moteRate[i * 2 + 1] * spin * dt;
    }
    moteGeometry.attributes.aPos.needsUpdate = moteGeometry.attributes.aSpin.needsUpdate = true;

    const c = Math.cos(rollNow), s = Math.sin(rollNow);
    for (let i = 0; i < BITS; i++) {
      const b = bits[i];
      if (b.live) {
        b.age += dt; b.vy -= (i < CRUMBS ? 3.4 : 1.5) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (i >= CRUMBS && b.age > .15) {
          const wy = b.y - AXIS_Y - liftNow, wz = b.z - AXIS_Z, y = wy * c - wz * s, z = wz * c + wy * s, phi = Math.atan2(y, z);
          if (Math.abs(b.x) < 6 && phi > PHI_LOW && Math.hypot(y, z) < girth(b.x) + land(b.x, phi) + swell(b.x) + .02) { b.live = false; sow(b.x, phi); }
        }
        if (b.y < -5 || b.age > 6) b.live = false;
      }
      const k = i * 3;
      bitPos[k] = b.x; bitPos[k + 1] = b.y; bitPos[k + 2] = b.z;
      bitLook[k] = b.live ? b.size * (i < CRUMBS ? 1 - smooth(1, 2.2, b.age) : 1) : 0; bitLook[k + 1] += b.spin * dt;
    }
    bitGeometry.attributes.aPos.needsUpdate = bitGeometry.attributes.aBit.needsUpdate = true;

    for (let i = 0; i < PUFFS; i++) {
      const p = puffs[i];
      p.age += dt;
      const t = p.age / p.life, slow = Math.exp(-dt * .75);
      p.vx = p.vx * slow + .12 * (1 - slow); p.vy = p.vy * slow + .10 * (1 - slow);
      p.x += p.vx * dt; p.y += p.vy * dt;
      puffAt[i * 4] = p.x; puffAt[i * 4 + 1] = p.y; puffAt[i * 4 + 2] = p.z; puffAt[i * 4 + 3] = .32 + 1.15 * Math.sqrt(clamp(t, 0, 1));
      puffHaze[i * 2] = t < 1 ? p.strength * .40 * smooth(0, .14, t) * (1 - smooth(.35, 1, t)) : 0;
    }
    puffGeometry.attributes.aPuff.needsUpdate = puffGeometry.attributes.aHaze.needsUpdate = true;

    // Away from the hill the hand still does something: it presses a slow dent into the cloud sea.
    const cam = frame.camera.position, cloud = U.uCloud.value, fall = frame.aim.y - cam.y;
    let dent = 0;
    if (!hit.on && fall < -.12) {
      const t = (-3 - cam.y) / fall, x = cam.x + (frame.aim.x - cam.x) * t, z = cam.z + (frame.aim.z - cam.z) * t;
      if (z > -34) { const e = ease(3, dt); cloud.x += (x - cloud.x) * e; cloud.y += (z - cloud.y) * e; dent = hand.down ? 1 : .45; }
    }
    cloud.z += (dent - cloud.z) * ease(1.6, dt);
  }

  function publish(now) {
    U.uTime.value = now; U.uRoll.value = rollNow; U.uLift.value = liftNow; U.uBreath.value = breath; U.uBreathAmp.value = breathAmp;
    U.uSighAge.value = sighAge; U.uTrust.value = trust; U.uHackle.value = hackle; U.uTail.value = tail;
    U.uHand.value.copy(contact); U.uHandI.value = handGlow;
  }

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, .05), now = frame.time;
      readHand(frame, dt, now);
      const rollSpeed = moveBody(dt, now);
      if (hit.on) carry(hit.x, hit.y, hit.z, now, contact);
      handGlow += ((hit.on ? (hand.down ? 1 : .55) * (1 - .6 * recoil) : 0) - handGlow) * ease(5, dt);
      moveEye(frame, dt, now);
      movePools(dt, now, rollSpeed);
      if (zonePlay) paintTrail(frame, now);
      growPlants(dt, now);
      moveBirds(dt, now, frame);
      moveSmallThings(dt, now, frame);
      publish(now);
      return hit.on ? contact : undefined;
    },
  };
}
