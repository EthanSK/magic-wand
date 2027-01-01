import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Shepherd Moon. Ethan asked for a museum of places where the Wand controls a different part of
// each world. Zone 1 is about smashing rocks, so this one is about herding them: one small mass
// leads thousands, and nothing here explodes. — Claude Opus 5.6

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Everything is simulated in ring coordinates: u runs along the orbit, v runs inwards towards the
// planet and h is height above the ring. One curved mapping turns that into space, so rocks, dust,
// moons and shadows can never disagree about where a lane goes. — Claude Opus 5.6
const RING_R = 44;
const RING_XC = 6;
const RING_PHI = -Math.asin(RING_XC / RING_R);
const RING_Z = RING_R * (1 - Math.cos(RING_PHI));
const PLANET_R = 20;
const V_NEAR = -5.4;
const V_FAR = 8.6;
const V_INNER = 17;

// Half-length of the simulated stretch of each lane. It follows the view, so rocks wrap round
// beyond the frame instead of being wasted out of sight. — Claude Opus 5.6
const laneHalf = (v) => 4.9 + 0.55 * v + 0.045 * v * v;
// Inner lanes overtake outer ones, as they do in a real ring. — Claude Opus 5.6
const laneFlow = (v) => 0.05 + 0.03 * (v - 1.5);

function ringToLocal(u, h, v, out) {
  const r = RING_R - v, a = RING_PHI + u / RING_R;
  return out.set(RING_XC + r * Math.sin(a), h, RING_Z - RING_R + r * Math.cos(a));
}

const num = (x) => x.toFixed(5);

/* ------------------------------------------------------------------ shaders */

const GLSL_RING = `
const float RING_R=${num(RING_R)};
const float RING_XC=${num(RING_XC)};
const float RING_PHI=${num(RING_PHI)};
const float RING_Z=${num(RING_Z)};
const float PLANET_R=${num(PLANET_R)};
vec3 ringToLocal(float u,float h,float v){
  float r=RING_R-v; float a=RING_PHI+u/RING_R;
  return vec3(RING_XC+r*sin(a),h,RING_Z-RING_R+r*cos(a));
}
float ringLane(vec3 p){ return RING_R-length(p.xz-vec2(RING_XC,RING_Z-RING_R)); }
`;

const GLSL_NOISE = `
float smHash(vec3 p){
  p=fract(p*.1031); p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
float smNoise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(smHash(i),smHash(i+vec3(1.,0.,0.)),f.x),
                 mix(smHash(i+vec3(0.,1.,0.)),smHash(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(smHash(i+vec3(0.,0.,1.)),smHash(i+vec3(1.,0.,1.)),f.x),
                 mix(smHash(i+vec3(0.,1.,1.)),smHash(i+vec3(1.,1.,1.)),f.x),f.y),f.z);
}
float smFbm(vec3 p){
  return smNoise(p)*.54+smNoise(p*2.07+vec3(7.1,3.7,1.9))*.29+smNoise(p*4.19+vec3(2.3,9.1,5.3))*.17;
}
`;

// Shadows are worked out from the known sun and the few large bodies. That gives very long,
// steady shadows without a shadow map, which the host does not provide. — Claude Opus 5.6
const GLSL_LIGHT = `
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uCamL;
uniform vec4 uMoon[3];
uniform vec4 uLane;
float moonShade(vec3 p){
  float light=1.;
  for(int i=0;i<3;i++){
    float r=max(uMoon[i].w,.001);
    vec3 d=p-uMoon[i].xyz;
    float along=-dot(d,uSun);
    float perp=length(d+uSun*along);
    float soft=r*.12+.012*max(along,0.)+.002;
    float s=(1.-smoothstep(r-soft,r+soft,perp))*smoothstep(r*.45,r*1.15,along);
    light*=1.-.94*s*exp(-max(along,0.)*.075)*step(.01,uMoon[i].w);
  }
  return light;
}
float planetShade(vec3 p){
  vec3 d=p-vec3(RING_XC,0.,RING_Z-RING_R);
  float along=-dot(d,uSun);
  float perp=length(d+uSun*along);
  return 1.-.96*(1.-smoothstep(PLANET_R-1.6,PLANET_R+1.2,perp))*smoothstep(0.,5.,along);
}
float laneOpen(float u,float v){
  float hw=uLane.y*(1.+.17*sin(u*2.1-uTime*.33)*exp(-abs(u)*.03));
  float m=1.-smoothstep(hw-.09,hw+.09,abs(v-uLane.x));
  return m*uLane.z*(1.-smoothstep(uLane.w-4.,uLane.w+.01,abs(u)));
}
vec3 finishColour(vec3 col,float dist){
  col=mix(col,vec3(.235,.185,.165),1.-exp(-max(dist-8.,0.)*.0125));
  return 1.-exp(-col*1.18);
}
vec3 litSolid(vec3 alb,vec3 n,vec3 p,vec3 view,float gloss){
  float sun=max(0.,(dot(n,uSun)+.05)/1.05)*moonShade(p)*planetShade(p);
  vec3 light=vec3(3.15,2.42,1.62)*sun;
  light+=vec3(.27,.165,.095)*max(0.,dot(n,vec3(.13,.17,-.976))*.6+.4);
  light+=mix(vec3(.155,.115,.085),vec3(.085,.115,.195),n.y*.5+.5);
  float ld=(ringLane(p)-uLane.x)/.95;
  float lane=exp(-ld*ld)*uLane.z*exp(-max(p.y,0.)*.85);
  light+=vec3(1.75,.98,.46)*lane*(.22+.78*clamp(.45-n.y*.6,0.,1.));
  vec3 col=alb*light;
  vec3 hv=normalize(uSun+view);
  col+=vec3(1.5,1.25,.95)*sun*gloss*pow(max(dot(n,hv),0.),42.);
  float rim=1.-max(dot(n,view),0.);
  col+=alb*vec3(.9,.62,.4)*rim*rim*rim*max(0.,dot(n,uSun)+.35)*.55;
  return col;
}
`;

const GLSL_BAND = `
float ringBand(float v,float fw){
  float a=smNoise(vec3(v*.62,3.1,.5))*.44+smNoise(vec3(v*2.3,9.2,.5))*.30;
  a+=mix(.5,smNoise(vec3(v*8.5,1.7,.5)),1.-smoothstep(.05,.16,fw))*.16;
  a+=mix(.5,smNoise(vec3(v*31.,6.4,.5)),1.-smoothstep(.012,.045,fw))*.10;
  float dens=.30+.95*smoothstep(.24,.78,a);
  float cut=(v-10.9)/.24; dens*=1.-.93*exp(-cut*cut);
  float thin=(v-13.6)/.10; dens*=1.-.8*exp(-thin*thin);
  dens*=1.-.78*smoothstep(12.4,15.6,v);
  return dens*(1.-smoothstep(16.5,17.,v));
}
`;

const SOLID_VERTEX = `
${GLSL_RING}
uniform float uTime;
varying vec3 vL; varying vec3 vN; varying vec3 vO; varying vec4 vTint; varying float vSize;
#ifndef FIXED
attribute vec4 aRock; attribute vec4 aTint;
#ifdef POSED
attribute vec4 aQuat;
vec3 turned(vec3 p){ return p+2.*cross(aQuat.xyz,cross(aQuat.xyz,p)+aQuat.w*p); }
#else
attribute vec4 aSpin;
vec3 turned(vec3 p){
  float a=aSpin.w*uTime+aTint.w*6.2832; float c=cos(a), s=sin(a);
  return p*c+cross(aSpin.xyz,p)*s+aSpin.xyz*dot(aSpin.xyz,p)*(1.-c);
}
#endif
#endif
#ifdef BUILT
attribute vec3 aCol; attribute vec2 aGlow; varying vec3 vCol; varying vec2 vGlow;
#endif
#ifdef GEM
attribute float aInner; varying float vInner;
#endif
void main(){
  vO=position;
  #ifdef FIXED
    vL=position; vN=normal; vTint=vec4(1.); vSize=1.;
  #else
    vTint=aTint; vSize=aRock.w; vN=turned(normal);
    #ifdef ORBITING
      vL=ringToLocal(aRock.x,aRock.y,aRock.z)+turned(position)*aRock.w;
    #else
      vL=aRock.xyz+turned(position)*aRock.w;
    #endif
  #endif
  #ifdef BUILT
    vCol=aCol; vGlow=aGlow;
  #endif
  #ifdef GEM
    vInner=aInner;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.);
}
`;

const SOLID_FRAGMENT = `
${GLSL_RING}
${GLSL_NOISE}
${GLSL_LIGHT}
uniform float uWake; uniform float uSeedPulse;
varying vec3 vL; varying vec3 vN; varying vec3 vO; varying vec4 vTint; varying float vSize;
#ifdef BUILT
varying vec3 vCol; varying vec2 vGlow;
#endif
#ifdef GEM
varying float vInner;
#endif
float stoneHeight(vec3 q){
  float pits=smoothstep(.58,.80,smNoise(q*2.6+vec3(9.,4.,1.)));
  return smNoise(q*1.7)*.42+smNoise(q*5.3)*.34+smNoise(q*12.)*.16-pits*.46;
}
void main(){
  vec3 n=normalize(vN);
  vec3 toCam=uCamL-vL; float dist=length(toCam); vec3 view=toCam/dist;
  vec3 emit=vec3(0.); float gloss=.03;
  #ifdef BUILT
    float worn=smNoise(vO*9.)*.6+smNoise(vO*27.)*.4;
    vec3 alb=vCol*(.66+.62*worn);
    float on=vGlow.y<0.?uSeedPulse:smoothstep(vGlow.y,vGlow.y+.09,uWake);
    alb*=mix(1.,.08+.55*min(on,1.),step(.01,vGlow.x));
    emit=vCol*vGlow.x*on; gloss=.22;
  #else
    float b=stoneHeight(vO*TEXTURE_SCALE+vTint.w*41.);
    vec3 dpx=dFdx(vL), dpy=dFdy(vL);
    float hx=dFdx(b), hy=dFdy(b);
    vec3 r1=cross(dpy,n), r2=cross(n,dpx);
    float det=dot(dpx,r1);
    float relief=vSize*RELIEF;
    #ifdef GEM
      relief*=1.-step(.25,vInner);
    #endif
    vec3 bent=abs(det)*n-sign(det)*(hx*r1+hy*r2)*relief;
    n=normalize(bent+n*1e-9);
    vec3 alb=vTint.rgb*(.74+.66*b);
  #endif
  #ifdef GEM
    vec3 gem=vTint.x<.5?vec3(.33,.085,.66):(vTint.x<1.5?vec3(.86,.27,.085):vec3(.10,.44,.82));
    alb=mix(vec3(.40,.30,.215),vec3(.25,.255,.29),vTint.z)*(.74+.66*b);
    if(vInner>.75){
      float deep=clamp(length(vO.xz)*1.15,0.,1.);
      float fres=1.-abs(dot(n,view));
      float glint=smoothstep(.80,.93,smNoise(vO*21.+view*8.));
      alb=mix(gem*.55,gem*1.25+.05,deep);
      emit=gem*(.20+.55*fres*fres)*vTint.y+(gem+.35)*glint*.55*vTint.y;
      gloss=1.3;
    } else if(vInner>.25){
      float rr=length(vO.xz);
      float rings=.5+.5*sin(rr*58.+smNoise(vO*6.)*7.);
      alb=mix(gem*.55+vec3(.10,.09,.09),vec3(.74,.66,.56),rings*.75);
      emit=gem*.07*vTint.y; gloss=.5;
    }
  #endif
  vec3 col=litSolid(alb,n,vL,view,gloss)+emit;
  gl_FragColor=vec4(finishColour(col,dist),1.);
  #include <colorspace_fragment>
}
`;

// The dust sheet is translucent close up and solid at a shallow angle, because that is what makes
// it read as a ring and not as ground. — Claude Opus 5.6
const SHEET_VERTEX = `
${GLSL_RING}
attribute vec2 aRing;
#ifdef NEAR_SHEET
attribute vec4 aWake;
#endif
varying vec2 vRing; varying vec4 vWake; varying vec3 vL;
void main(){
  vRing=aRing;
  #ifdef NEAR_SHEET
    vWake=aWake;
  #else
    vWake=vec4(0.);
  #endif
  vL=ringToLocal(aRing.x,vWake.y,aRing.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.);
}
`;

// Two overlapping copies of the grain are carried along each lane and cross-faded, so lanes that
// slide past each other never wind the pattern into hairlines. — Claude Opus 5.6
const SHEET_FRAGMENT = `
${GLSL_RING}
${GLSL_NOISE}
${GLSL_LIGHT}
${GLSL_BAND}
varying vec2 vRing; varying vec4 vWake; varying vec3 vL;
vec2 gravel(vec2 p,float k){
  return vec2(smNoise(vec3(p.x*1.5,p.y*5.2,k)),smNoise(vec3(p.x*8.,p.y*17.,k+4.)));
}
void main(){
  float u=vRing.x, v=vRing.y;
  float fw=fwidth(v);
  #ifndef NEAR_SHEET
    float edge=4.9+.55*v+.045*v*v;
    if(v<${num(V_FAR)}&&v>${num(V_NEAR)}&&abs(u)<edge) discard;
  #endif
  vec3 toCam=uCamL-vL; float dist=length(toCam);
  float slant=abs(toCam.y)/dist;
  float carry=.05+.03*(v-1.5);
  float pa=fract(uTime/26.), pb=fract(uTime/26.+.5);
  float wa=1.-abs(2.*pa-1.);
  vec2 ga=gravel(vec2(u-carry*(pa-.5)*26.,v),1.);
  vec2 gb=gravel(vec2(u-carry*(pb-.5)*26.,v),13.);
  vec2 grain=mix(gb,ga,wa);
  float close=1.-smoothstep(7.,17.,dist);
  float speck=smoothstep(.60,.86,grain.y)*close;
  float dens=ringBand(v,fw);
  dens*=.62+.76*grain.x; dens*=1.+(grain.y-.5)*1.1*close;
  float gap=clamp(max(vWake.x,laneOpen(u,v)),0.,1.);
  dens*=1.-.975*gap;
  dens+=clamp(vWake.y,0.,1.)*1.15*(1.-gap);
  float alpha=1.-exp(-max(dens,0.)*.37/max(slant,.035));
  float tone=smNoise(vec3(v*1.35,5.7,2.))*.65+smNoise(vec3(v*5.1,2.1,2.))*.35;
  vec3 alb=mix(vec3(.215,.225,.275),vec3(.56,.40,.265),smoothstep(.28,.52,tone));
  alb=mix(alb,vec3(.80,.665,.49),smoothstep(.52,.78,tone));
  alb*=.80+.42*grain.x+speck*.5;
  float slope=clamp(1.+vWake.z*4.6,.05,2.7);
  float sun=moonShade(vL)*planetShade(vL)*slope;
  vec3 col=alb*(vec3(1.18,.93,.655)*sun+vec3(.075,.095,.155));
  float ld=(v-uLane.x)/(uLane.y+.55);
  col+=alb*vec3(1.25,.68,.31)*exp(-ld*ld)*uLane.z*(1.-smoothstep(uLane.w-4.,uLane.w+.01,abs(u)));
  col=finishColour(col,dist);
  alpha*=smoothstep(1.2,3.4,dist);
  gl_FragColor=vec4(col,clamp(alpha,0.,.985));
  #include <colorspace_fragment>
}
`;

// Each rock lays one long streak on the dust. A rock that has been lifted into a wall throws its
// shadow further away, which is what makes the walls look tall. — Claude Opus 5.6
const STREAK_VERTEX = `
${GLSL_RING}
uniform vec3 uSun;
attribute vec4 aRock;
varying vec2 vS; varying float vDark;
void main(){
  vec2 away=-normalize(uSun.xz); vec2 side=vec2(-away.y,away.x);
  float reach=length(uSun.xz)/uSun.y;
  vec3 c=ringToLocal(aRock.x,0.,aRock.z);
  float s=aRock.w; float lift=max(aRock.y,0.);
  float along=min(lift*reach,4.2)+position.x*s*7.2;
  vec2 xz=c.xz+away*along+side*position.y*s*(1.75-.55*position.x);
  vS=position.xy;
  vDark=smoothstep(-.16,-.02,aRock.y)*(1.-.45*smoothstep(.1,.8,lift))*step(.002,s);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(xz.x,.004,xz.y,1.);
}
`;

const STREAK_FRAGMENT = `
varying vec2 vS; varying float vDark;
void main(){
  float across=1.-smoothstep(.22,.5,abs(vS.y));
  float a=across*(1.-vS.x)*(1.-.35*vS.x)*smoothstep(0.,.05,vS.x)*vDark*.80;
  gl_FragColor=vec4(.020,.022,.040,a);
  #include <colorspace_fragment>
}
`;

const PLANET_VERTEX = `
varying vec3 vNl; varying vec3 vL;
uniform vec3 uCentre;
void main(){
  vNl=normal; vL=position+uCentre;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.);
}
`;

const PLANET_FRAGMENT = `
${GLSL_RING}
${GLSL_NOISE}
${GLSL_LIGHT}
${GLSL_BAND}
varying vec3 vNl; varying vec3 vL;
void main(){
  vec3 n=normalize(vNl); vec3 view=normalize(uCamL-vL);
  float turn=uTime*.0021*(1.+.45*sin(n.y*23.));
  float c=cos(turn), s=sin(turn);
  vec3 q=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);
  vec3 ds=(q-vec3(-.447,.135,.884))*vec3(1.,2.3,1.);
  float sd=length(ds)/.105; float storm=exp(-sd*sd*.8);
  float roll=smFbm(vec3(q.x*6.,q.y*30.,q.z*6.));
  float lace=smFbm(vec3(q.x*17.,q.y*74.,q.z*17.)+roll*2.6);
  float l=n.y+(roll-.5)*.034+(lace-.5)*.012+storm*.030*sin(sd*5.5+roll*3.);
  float b1=smNoise(vec3(l*15.,2.3,.5)), b2=smNoise(vec3(l*37.,7.7,.5)), b3=smNoise(vec3(l*105.,4.1,.5));
  vec3 alb=mix(vec3(.50,.255,.095),vec3(.80,.595,.36),smoothstep(.25,.72,b1));
  alb=mix(alb,vec3(.135,.185,.275),smoothstep(.50,.74,b2*.62+(1.-b1)*.38)*.88);
  alb=mix(alb,vec3(.36,.13,.06),smoothstep(.66,.88,b2)*.62);
  alb*=.80+.30*b3+.28*(lace-.5)*2.;
  alb=mix(alb,mix(vec3(.80,.64,.46),vec3(.17,.23,.33),.5+.5*sin(sd*6.+roll*4.)),storm*.8);
  float nl=dot(n,uSun);
  float day=smoothstep(-.05,.62,nl);
  float shade=1.;
  if(n.y<0.){
    vec3 p=n*PLANET_R; vec3 hit=p-uSun*(p.y/uSun.y);
    float lane=RING_R-length(hit.xz);
    shade=1.-.80*clamp(ringBand(lane,.03)*1.1,0.,1.)*step(-14.,lane)*(1.-laneOpen(0.,lane));
  }
  vec3 col=alb*vec3(1.42,1.16,.86)*day*shade;
  col+=alb*vec3(.55,.17,.07)*smoothstep(-.16,.12,nl)*(1.-day);
  col+=alb*vec3(.050,.066,.108);
  float limb=clamp(1.-dot(n,view),0.,1.);
  col=mix(col,vec3(.60,.52,.46)*(day+.03),pow(limb,3.2)*.62);
  gl_FragColor=vec4(1.-exp(-col*1.12),1.);
  #include <colorspace_fragment>
}
`;

const HALO_FRAGMENT = `
uniform vec3 uSun; uniform vec3 uCamL;
varying vec3 vNl; varying vec3 vL;
void main(){
  vec3 n=normalize(vNl); vec3 view=normalize(uCamL-vL);
  float depth=clamp(-dot(n,view)*3.4,0.,1.);
  float day=smoothstep(-.25,.55,dot(n,uSun));
  gl_FragColor=vec4(vec3(.62,.56,.54)*depth*depth*day*.24,1.);
  #include <colorspace_fragment>
}
`;

const SKY_VERTEX = `
varying vec3 vDir;
void main(){
  vDir=position;
  vec4 p=projectionMatrix*viewMatrix*vec4(position*30.+cameraPosition,1.);
  gl_Position=p.xyww;
}
`;

const SKY_FRAGMENT = `
${GLSL_NOISE}
uniform vec3 uSun; uniform float uTilt;
varying vec3 vDir;
void main(){
  vec3 d=normalize(vDir);
  float c=cos(uTilt), s=sin(uTilt);
  vec3 q=vec3(d.x,d.y*c+d.z*s,d.z*c-d.y*s);
  float veil=smFbm(q*vec3(2.1,5.5,2.1)+3.);
  float sunward=smoothstep(-.42,.62,dot(q,uSun));
  float plane=exp(-q.y*q.y*9.);
  vec3 col=mix(vec3(.010,.014,.030),vec3(.036,.049,.088),smoothstep(-.35,.45,q.y));
  col+=vec3(.052,.046,.074)*smoothstep(.42,.82,veil);
  col+=vec3(.42,.235,.125)*sunward*sunward*plane*(.62+.6*veil);
  vec3 g=q*58.; vec3 cell=floor(g); float pick=smHash(cell+3.);
  vec3 off=vec3(smHash(cell+11.),smHash(cell+23.),smHash(cell+37.))*.5+.25;
  float star=1.-smoothstep(.02,.11,length(fract(g)-off));
  col+=mix(vec3(1.,.82,.64),vec3(.72,.84,1.),smHash(cell+51.))*star*step(.955,pick)*(pick-.95)*19.*(1.-.75*sunward*plane);
  gl_FragColor=vec4(1.-exp(-col*1.2),1.);
  #include <colorspace_fragment>
}
`;

// Planet light rising through the opened lane: a curtain with uneven, slowly moving folds, kept
// faint so that the rocks it lights do most of the work. — Claude Opus 5.6
const CURTAIN_VERTEX = `
${GLSL_RING}
uniform vec4 uLane;
varying vec2 vC;
void main(){
  vC=position.xy;
  vec3 p=ringToLocal(position.x,position.y*1.9-.12,uLane.x);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;

const CURTAIN_FRAGMENT = `
${GLSL_NOISE}
uniform float uTime; uniform vec4 uLane;
varying vec2 vC;
void main(){
  float fold=smNoise(vec3(vC.x*1.9+uTime*.05,vC.y*.7,uTime*.045));
  float fine=smNoise(vec3(vC.x*7.5-uTime*.04,vC.y*1.1,uTime*.03+5.));
  float up=1.-vC.y; float body=up*up*smoothstep(0.,.07,vC.y);
  float a=body*(.20+.80*smoothstep(.32,.82,fold)*(.55+.45*fine));
  a*=uLane.z*(1.-smoothstep(uLane.w-4.,uLane.w+.01,abs(vC.x)))*.20;
  gl_FragColor=vec4(vec3(1.,.60,.29)*a,1.);
  #include <colorspace_fragment>
}
`;

const FAN_VERTEX = `
uniform float uTime;
attribute vec4 aFan; attribute vec4 aBase; attribute vec4 aPose;
varying vec3 vL; varying vec3 vN; varying vec4 vFan; varying float vHue;
void main(){
  float fold=aPose.y; vec3 p=position; vec3 nn=normal;
  if(aFan.x>.5){
    float a=aFan.y*1.32*fold+sin(uTime*.9+aPose.z*9.+aFan.y*2.)*.035*fold;
    float r=aFan.z*(.55+.45*fold)*(1.-.10*aFan.y*aFan.y);
    p=vec3(sin(a)*r,.10+cos(a)*r,aFan.w*.055*aFan.z*(1.25-fold)-.10*aFan.z*aFan.z*fold);
    nn=normalize(vec3(cos(a)*aFan.w*.55,.22,1.));
  }
  float c=cos(aPose.x), s=sin(aPose.x);
  float lean=aPose.w; float cl=cos(lean), sl=sin(lean);
  p=vec3(p.x*cl-p.y*sl,p.x*sl+p.y*cl,p.z);
  p=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); nn=vec3(nn.x*c+nn.z*s,nn.y,nn.z*c-nn.x*s);
  vL=aBase.xyz+p*aBase.w; vN=nn; vFan=aFan; vHue=aPose.z;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vL,1.);
}
`;

const FAN_FRAGMENT = `
${GLSL_RING}
${GLSL_LIGHT}
varying vec3 vL; varying vec3 vN; varying vec4 vFan; varying float vHue;
void main(){
  vec3 n=normalize(vN); vec3 toCam=uCamL-vL; float dist=length(toCam); vec3 view=toCam/dist;
  if(dot(n,view)<0.) n=-n;
  vec3 alb=vec3(.10,.095,.10); vec3 through=vec3(0.);
  if(vFan.x>.5){
    float rib=pow(abs(vFan.w),6.);
    vec3 tip=mix(vec3(.10,.50,.42),vec3(.16,.40,.56),vHue);
    alb=mix(vec3(.86,.77,.60),tip,smoothstep(.45,.92,vFan.z));
    alb=mix(alb,vec3(.93,.90,.76),smoothstep(.93,.97,vFan.z));
    alb*=1.-.45*rib*step(.05,vFan.z);
    through=alb*vec3(1.25,.98,.68)*.62*moonShade(vL)*planetShade(vL);
  }
  vec3 col=litSolid(alb,n,vL,view,.12)+through;
  gl_FragColor=vec4(finishColour(col,dist),1.);
  #include <colorspace_fragment>
}
`;

const MOTE_VERTEX = `
${GLSL_RING}
uniform float uTime;
attribute vec2 aMote;
varying float vA;
void main(){
  float v=position.z; float w=4.9+.55*v+.045*v*v;
  float u=mod(position.x+(.09+.03*(v-1.5))*uTime+w,2.*w)-w;
  vec4 mv=modelViewMatrix*vec4(ringToLocal(u,position.y+.07*sin(uTime*.2+aMote.y*6.28),v),1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(aMote.x*13./max(-mv.z,.5),1.2,4.6);
  vA=smoothstep(1.,3.,-mv.z)*(.30+.55*aMote.y);
}
`;

const MOTE_FRAGMENT = `
varying float vA;
void main(){
  float d=length(gl_PointCoord-.5);
  gl_FragColor=vec4(.86,.68,.47,(1.-smoothstep(.25,.5,d))*vA);
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------- geometry */

function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); fz *= fz * (3 - 2 * fz);
  const layer = (k) => mix(
    mix(hash3(ix, iy, k), hash3(ix + 1, iy, k), fx),
    mix(hash3(ix, iy + 1, k), hash3(ix + 1, iy + 1, k), fx), fy);
  return mix(layer(iz), layer(iz + 1), fz);
}

// Pushes a unit sphere out to radius(direction). Normals come from the same function, so low
// triangle counts still look rounded and never show hard facets. — Claude Opus 5.6
function sculptSphere(geometry, radius) {
  const pos = geometry.attributes.position, nor = geometry.attributes.normal;
  const d = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), q = new T.Vector3();
  const p0 = new T.Vector3(), p1 = new T.Vector3(), p2 = new T.Vector3();
  const place = (dir, out) => out.copy(dir).multiplyScalar(radius(dir));
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    a.set(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize();
    b.crossVectors(d, a);
    place(d, p0);
    place(q.copy(d).addScaledVector(a, 0.04).normalize(), p1).sub(p0);
    place(q.copy(d).addScaledVector(b, 0.04).normalize(), p2).sub(p0);
    p1.cross(p2).normalize();
    pos.setXYZ(i, p0.x, p0.y, p0.z);
    nor.setXYZ(i, p1.x, p1.y, p1.z);
  }
  return geometry;
}

function rockShape(random, pits = 5) {
  const ax = mix(0.86, 1.22, random()), ay = mix(0.66, 0.92, random()), az = mix(0.78, 1.05, random());
  const seed = random() * 40, holes = [];
  for (let i = 0; i < pits; i++) {
    const y = random() * 2 - 1, t = random() * TAU, s = Math.sqrt(1 - y * y);
    holes.push([s * Math.cos(t), y, s * Math.sin(t), mix(0.04, 0.16, random()), mix(0.10, 0.22, random())]);
  }
  return (d) => {
    let r = 1 / Math.sqrt((d.x / ax) ** 2 + (d.y / ay) ** 2 + (d.z / az) ** 2);
    r *= 0.80 + 0.40 * noise3(d.x * 1.45 + seed, d.y * 1.45 + 5, d.z * 1.45);
    r += 0.11 * (noise3(d.x * 3.6 + seed, d.y * 3.6, d.z * 3.6 + 9) - 0.5);
    for (const h of holes) {
      const away = (1 - (d.x * h[0] + d.y * h[1] + d.z * h[2])) / h[3];
      if (away < 2) r -= h[4] * (1 - ease(0.2, 1.05, away)) - 0.035 * Math.exp(-((away - 1.2) ** 2) * 9);
    }
    return r;
  };
}

// Real shepherd moons gather a ridge of ring dust round the equator. It gives this one an
// identity that a plain cratered ball would not have. — Claude Opus 5.6
function moonShape(random) {
  const craters = [];
  for (let i = 0; i < 17; i++) {
    const y = (random() * 2 - 1) * 0.92, t = random() * TAU, s = Math.sqrt(1 - y * y);
    craters.push([s * Math.cos(t), y, s * Math.sin(t), mix(0.010, 0.075, random() ** 2)]);
  }
  return (d) => {
    const ridge = Math.exp(-((d.y / 0.17) ** 2)) * (0.21 + 0.09 * noise3(d.x * 3, 2, d.z * 3));
    let r = 0.90 - 0.08 * d.y * d.y + ridge + 0.09 * (noise3(d.x * 2.4 + 8, d.y * 2.4, d.z * 2.4) - 0.5);
    for (const c of craters) {
      const away = (1 - (d.x * c[0] + d.y * c[1] + d.z * c[2])) / c[3];
      if (away < 2.4) r += Math.sqrt(c[3]) * (-0.36 * (1 - ease(0.15, 1, away)) + 0.10 * Math.exp(-((away - 1.15) ** 2) * 8));
    }
    return r;
  };
}

// Collects transformed primitives into one buffer, so the station and haulers cost one draw
// each. Glow is (strength, moment it lights); a negative moment follows the seed. — Claude Opus 5.6
function partsBuilder() {
  const P = [], N = [], C = [], G = [];
  const v = new T.Vector3(), nm = new T.Matrix3();
  return {
    add(source, matrix, color, glow = 0, moment = 0) {
      const g = source.index ? source.toNonIndexed() : source;
      nm.getNormalMatrix(matrix);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(color[0], color[1], color[2]); G.push(glow, moment);
      }
      return this;
    },
    finish(target = new T.BufferGeometry()) {
      target.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      target.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
      target.setAttribute('aCol', new T.Float32BufferAttribute(C, 3));
      target.setAttribute('aGlow', new T.Float32BufferAttribute(G, 2));
      return target;
    },
  };
}

const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(
  new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));

function strut(from, to, radius, sides = 6) {
  const a = new T.Vector3(...from), b = new T.Vector3(...to), d = b.clone().sub(a);
  const m = new T.Matrix4().compose(a.add(b).multiplyScalar(0.5),
    new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()), new T.Vector3(1, 1, 1));
  return [new T.CylinderGeometry(radius, radius, d.length(), sides, 1), m];
}

// Two halves of one stone. Both are cut from the same radius function at the same plane, so they
// really do match when closed. — Claude Opus 5.6
function geodeHalf(shape, sign, random) {
  const P = [], N = [], I = [];
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(), e = new T.Vector3();
  const d = new T.Vector3();
  const tri = (p, q, r, inner, inward) => {
    n.crossVectors(e.copy(q).sub(p), c.copy(r).sub(p)).normalize();
    const flip = n.dot(inward) < 0; if (flip) n.negate();
    for (const w of flip ? [p, r, q] : [p, q, r]) { P.push(w.x, w.y, w.z); N.push(n.x, n.y, n.z); I.push(inner); }
  };
  const sides = 22, rings = 6;
  const shell = (i, j, out) => {
    const t = (i / rings) * Math.PI / 2, f = ((j % sides) / sides) * TAU;
    d.set(Math.sin(t) * Math.cos(f), sign * Math.cos(t), Math.sin(t) * Math.sin(f));
    if (i === rings) d.y = 0;
    return out.copy(d).multiplyScalar(shape(d));
  };
  const outward = new T.Vector3(), p = [0, 1, 2, 3].map(() => new T.Vector3());
  // Outer shell, with smooth normals taken from the direction of each corner.
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    shell(i, j, p[0]); shell(i + 1, j, p[1]); shell(i + 1, j + 1, p[2]); shell(i, j + 1, p[3]);
    for (const t of [[0, 1, 2], [0, 2, 3]]) {
      if (i === 0 && t[1] === 2) continue;
      const start = N.length;
      outward.copy(p[t[0]]).add(p[t[1]]).add(p[t[2]]);
      tri(p[t[0]], p[t[1]], p[t[2]], 0, outward);
      for (let k = 0; k < 3; k++) {
        a.set(P[start + k * 3], P[start + k * 3 + 1], P[start + k * 3 + 2]).normalize();
        b.set(N[start + k * 3], N[start + k * 3 + 1], N[start + k * 3 + 2]).multiplyScalar(0.35).add(a).normalize();
        N[start + k * 3] = b.x; N[start + k * 3 + 1] = b.y; N[start + k * 3 + 2] = b.z;
      }
    }
  }
  // Cut face: a polished banded rim, then a hollow lined with crystal.
  const face = new T.Vector3(0, -sign, 0);
  const bowl = (k, j, out) => {
    const f = ((j % sides) / sides) * TAU; d.set(Math.cos(f), 0, Math.sin(f));
    const rim = shape(d);
    if (k === 0) return out.copy(d).multiplyScalar(rim);
    const t = (k - 1) / 4, ragged = 0.70 + 0.05 * Math.sin(f * 5 + 1) + 0.03 * Math.sin(f * 11);
    return out.copy(d).multiplyScalar(rim * ragged * Math.cos(t * Math.PI / 2)).setY(sign * 0.46 * Math.sin(t * Math.PI / 2));
  };
  for (let k = 0; k < 5; k++) for (let j = 0; j < sides; j++) {
    bowl(k, j, p[0]); bowl(k + 1, j, p[1]); bowl(k + 1, j + 1, p[2]); bowl(k, j + 1, p[3]);
    const inner = k === 0 ? 0.5 : 1;
    outward.copy(face); if (k > 0) outward.multiplyScalar(0.6).sub(a.copy(p[0]).setY(0));
    tri(p[0], p[1], p[2], inner, outward);
    if (k < 4) tri(p[0], p[2], p[3], inner, outward);
  }
  const tip = new T.Vector3(), root = new T.Vector3(), u = new T.Vector3(), w = new T.Vector3();
  for (let s = 0; s < 17; s++) {
    const f = s * 2.399 + random() * 0.4, out = 0.08 + 0.50 * Math.sqrt((s + 0.5) / 17);
    root.set(Math.cos(f) * out, sign * 0.46 * Math.sqrt(Math.max(0.05, 1 - (out / 0.72) ** 2)), Math.sin(f) * out);
    tip.set(-Math.cos(f) * out * 0.55, -sign * 0.55, -Math.sin(f) * out * 0.55).normalize();
    const long = mix(0.20, 0.42, random()), wide = mix(0.045, 0.085, random());
    u.set(1, 0, 0).cross(tip).normalize(); w.crossVectors(tip, u);
    const corner = (k, h, r, dest) => {
      const g = (k / 5) * TAU;
      return dest.copy(root).addScaledVector(tip, h).addScaledVector(u, Math.cos(g) * r).addScaledVector(w, Math.sin(g) * r);
    };
    for (let k = 0; k < 5; k++) {
      corner(k, -0.05, wide, p[0]); corner(k + 1, -0.05, wide, p[1]);
      corner(k + 1, long * 0.68, wide * 0.9, p[2]); corner(k, long * 0.68, wide * 0.9, p[3]);
      outward.copy(p[0]).add(p[1]).multiplyScalar(0.5).sub(root).addScaledVector(tip, 0.05);
      tri(p[0], p[1], p[2], 1, outward); tri(p[0], p[2], p[3], 1, outward);
      corner(0, long, 0, p[0]);
      tri(p[3], p[2], p[0], 1, outward);
    }
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
  g.setAttribute('aInner', new T.Float32BufferAttribute(I, 1));
  return g;
}

const METAL = [0.17, 0.18, 0.205], BONE = [0.50, 0.435, 0.35], RUST = [0.30, 0.125, 0.065];
const TEAL = [0.085, 0.24, 0.235], STONE = [0.36, 0.27, 0.19], LAMP = [0.78, 1.0, 0.90];

// An old quarry: a terraced rock, a crane, a loading tray and a dock shaped like the makers' open
// ring. It is plainly there from the start, but dark, so waking it changes something the visitor
// has already seen. — Claude Opus 5.6
function stationGeometry(random) {
  const b = partsBuilder(), arc = TAU * 0.86, a0 = 1.225;
  const onRing = (k, r, z) => [Math.cos(a0 + arc * k) * r, Math.sin(a0 + arc * k) * r, z];
  b.add(new T.TorusGeometry(0.80, 0.072, 9, 60, arc), at(0, 0, 0, 0, 0, a0), BONE);
  b.add(new T.TorusGeometry(0.665, 0.020, 5, 54, arc), at(0, 0, 0.05, 0, 0, a0), RUST);
  b.add(new T.TorusGeometry(0.80, 0.022, 5, 54, arc), at(0, 0, -0.16, 0, 0, a0), METAL);
  const box = new T.BoxGeometry(1, 1, 1);
  for (let k = 0; k <= 12; k++) {
    const p = onRing(k / 12, 0.80, -0.03), end = k === 0 || k === 12;
    b.add(box, at(p[0], p[1], p[2], 0, 0, a0 + arc * k / 12, end ? 0.27 : 0.215, end ? 0.075 : 0.045, end ? 0.30 : 0.245), end ? RUST : METAL);
    const q = onRing(k / 12, 0.665, 0.05);
    b.add(...strut(p, q, 0.014, 4), METAL);
  }
  for (let k = 0; k < 24; k++) {
    if (k % 2 === 0 && random() < 0.12) continue;
    const p = onRing((k + 0.5) / 24, 0.80, 0.071);
    b.add(box, at(p[0], p[1], p[2], 0, 0, a0 + arc * (k + 0.5) / 24, 0.034, 0.075, 0.016), LAMP, 1.5, 0.10 + 0.60 * k / 24);
  }
  for (const k of [0, 1]) {
    const p = onRing(k, 0.80, 0.13);
    b.add(new T.SphereGeometry(0.045, 8, 6), at(...p), LAMP, 2.1, 0.74);
  }
  const base = rockShape(random, 3);
  const quarry = sculptSphere(new T.IcosahedronGeometry(1, 5), base);
  const pos = quarry.attributes.position;
  // Cut the sunlit side into terraces, leaving the rest of the rock wild.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), step = Math.floor((y + 1) * 5.5) / 5.5;
    const face = 0.62 - 0.30 * step;
    if (x > face) pos.setX(i, face);
    if (y > 0.52) pos.setY(i, 0.52);
  }
  quarry.computeVertexNormals();
  b.add(quarry, at(-0.72, -0.86, -0.20, 0.1, -0.35, 0.08, 0.66), STONE);
  b.add(...strut([-0.42, -0.72, -0.1], onRing(0.50, 0.80, -0.05), 0.045), METAL);
  b.add(...strut([-0.95, -0.50, -0.1], onRing(0.36, 0.80, -0.05), 0.040), METAL);
  b.add(...strut([-0.30, -0.95, -0.05], onRing(0.62, 0.80, -0.05), 0.040), METAL);
  const top = [-0.98, -0.18, 0.12], tip = [0.98, -0.50, 0.30];
  b.add(...strut([-0.92, -0.70, 0.05], top, 0.034), RUST);
  b.add(...strut(top, tip, 0.020, 5), RUST);
  b.add(...strut([-0.95, -0.34, 0.12], [0.96, -0.60, 0.30], 0.020, 5), RUST);
  for (let k = 0; k < 11; k++) {
    const t = k / 11, s = (k + 1) / 11;
    const u = [mix(top[0], tip[0], t), mix(top[1], tip[1], t), mix(0.12, 0.30, t)];
    const l = [mix(-0.95, 0.96, s), mix(-0.34, -0.60, s), mix(0.12, 0.30, s)];
    b.add(...strut(u, l, 0.010, 4), METAL);
  }
  b.add(...strut([0.84, -0.56, 0.29], [0.84, -0.80, 0.29], 0.007, 4), METAL);
  b.add(box, at(0.84, -0.82, 0.29, 0, 0, 0, 0.09, 0.06, 0.07), RUST);
  b.add(box, at(0.52, -1.06, 0.10, 0, 0, 0, 0.78, 0.055, 0.50), BONE);
  b.add(box, at(0.52, -1.115, 0.10, 0, 0, 0, 0.62, 0.06, 0.36), METAL);
  b.add(...strut([-0.40, -1.02, -0.02], [0.25, -1.10, 0.10], 0.045), METAL);
  b.add(...strut([0.50, -1.10, 0.0], onRing(0.78, 0.80, -0.08), 0.030), METAL);
  for (let k = 0; k < 5; k++) b.add(box, at(0.20 + k * 0.16, -1.055, 0.355, 0, 0, 0, 0.05, 0.022, 0.014), LAMP, 1.7, 0.72 + k * 0.03);
  for (let k = 0; k < 3; k++) {
    const x = -1.18 + k * 0.20, y = -0.34 + (k % 2) * 0.05;
    b.add(new T.CylinderGeometry(0.088, 0.088, 0.36, 12), at(x, y, -0.32), k === 1 ? TEAL : BONE);
    b.add(new T.ConeGeometry(0.094, 0.10, 12), at(x, y + 0.23, -0.32), METAL);
    b.add(box, at(x, y + 0.06, -0.226, 0, 0, 0, 0.03, 0.05, 0.02), LAMP, 1.4, 0.62 + k * 0.05);
  }
  b.add(...strut(onRing(0.20, 0.86, 0), onRing(0.20, 1.24, 0), 0.012, 4), METAL);
  b.add(new T.SphereGeometry(0.028, 8, 6), at(...onRing(0.20, 1.25, 0)), LAMP, 2.0, 0.86);
  return b.finish();
}

function haulerGeometry() {
  const b = partsBuilder(), box = new T.BoxGeometry(1, 1, 1);
  b.add(new T.SphereGeometry(0.5, 12, 8), at(0, 0, -0.05, 0, 0, 0, 0.62, 0.50, 0.95), BONE);
  b.add(box, at(0, 0.02, -0.20, 0, 0, 0, 0.72, 0.13, 0.30), RUST);
  b.add(new T.SphereGeometry(0.5, 8, 6), at(0, 0.14, 0.26, 0, 0, 0, 0.26, 0.20, 0.26), LAMP, 1.3, 0.55);
  for (const s of [-1, 1]) {
    b.add(new T.CylinderGeometry(0.10, 0.13, 0.42, 8), at(s * 0.40, 0, -0.26, Math.PI / 2), METAL);
    b.add(new T.SphereGeometry(0.075, 6, 5), at(s * 0.40, 0, -0.49, 0, 0, 0, 1, 1, 0.5), LAMP, 1.6, 0.55);
    b.add(...strut([s * 0.22, -0.06, 0.28], [s * 0.36, -0.14, 0.58], 0.035, 5), METAL);
    b.add(...strut([s * 0.36, -0.14, 0.58], [s * 0.20, -0.18, 0.82], 0.028, 5), RUST);
  }
  return b.finish(new T.InstancedBufferGeometry());
}

// The seed every zone shares: six dark bronze ribs over an amber core. — Claude Opus 5.6
function seedGeometry() {
  const b = partsBuilder(), girth = (t) => 0.31 * Math.sin(Math.PI * t ** 0.72) ** 0.9 + 0.004;
  const profile = [];
  for (let i = 0; i <= 14; i++) profile.push(new T.Vector2(girth(clamp(i / 14, 0.001, 0.999)), i / 14 - 0.5));
  b.add(new T.LatheGeometry(profile, 18), at(0, 0, 0), [1.0, 0.45, 0.058], 1.1, -1);
  const points = [];
  for (let i = 0; i <= 9; i++) points.push(new T.Vector3(girth(clamp(i / 9, 0.001, 0.999)) + 0.016, i / 9 - 0.5, 0));
  const rib = new T.TubeGeometry(new T.CatmullRomCurve3(points), 14, 0.036, 6);
  for (let k = 0; k < 6; k++) b.add(rib, at(0, 0, 0, 0, k * TAU / 6, 0), [0.105, 0.042, 0.016]);
  return b.finish(new T.InstancedBufferGeometry());
}

// A sail-hopper: a small shelled animal that basks with a pleated fan, folds it in shadow, and
// leaps to another rock when crowded. It lives here whatever the visitor does. — Claude Opus 5.6
function hopperGeometry() {
  const P = [], N = [], F = [], ribs = 18, rows = 5;
  const corner = (i, j) => { P.push(0, 0, 0); N.push(0, 0, 1); F.push(1, (i / ribs) * 2 - 1, j / rows, i % 2 ? 1 : -1); };
  for (let i = 0; i < ribs; i++) for (let j = 0; j < rows; j++) {
    corner(i, j); corner(i + 1, j); corner(i + 1, j + 1);
    corner(i, j); corner(i + 1, j + 1); corner(i, j + 1);
  }
  const m = at(0, 0.02, 0.05, 0, 0, 0, 0.30, 0.20, 0.46), nm = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3();
  const add = (geo, matrix) => {
    const g = geo.index ? geo.toNonIndexed() : geo; nm.getNormalMatrix(matrix);
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix); P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      F.push(0, 0, 0, 0);
    }
  };
  add(new T.SphereGeometry(0.5, 10, 7), m);
  for (const s of [-1, 1]) {
    add(...strut([s * 0.12, 0, -0.06], [s * 0.27, 0.13, -0.14], 0.018, 4));
    add(...strut([s * 0.27, 0.13, -0.14], [s * 0.30, -0.14, -0.02], 0.014, 4));
    add(...strut([s * 0.05, 0.06, 0.26], [s * 0.13, 0.20, 0.44], 0.009, 3));
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
  g.setAttribute('aFan', new T.Float32BufferAttribute(F, 4));
  return g;
}

/* -------------------------------------------------------------------- zone */

// Rock tiers: [count, shapes, smallest, largest]. Triangles go to the stones big enough to show
// them; the tiny ones only need a rounded outline. — Claude Opus 5.6
const TIERS = [[1000, 2, 0.019, 0.046], [640, 3, 0.048, 0.098], [160, 3, 0.10, 0.195]];
const ROCKS = 1800;
const MEDIUM = 1640;
const NU = 84;
const NV = 48;
const GEODES = 7;
const SHARDS = 56;
const HOPPERS = 14;
const HAULERS = 8;
const BLOCKS = 36;
const CLUMP_ROCKS = 46;
// Natural swing rates. The distance between scallops is moon speed divided by these, so a fast
// pass leaves long low waves and a slow one leaves short crowded walls with no special
// case. — Claude Opus 5.6
const SWING = 2.4 ** 2;
const HEAVE = 3.6 ** 2;

export function create({ scene, random, glow, zonePlay = true }) {
  const between = (a, b) => a + (b - a) * random();
  scene.background = new T.Color(0x0b101c);
  const world = new T.Group();
  scene.add(world);

  const U = {
    uTime: { value: 0 },
    uSun: { value: new T.Vector3(-0.92, 0.15, 0.24).normalize() },
    uCamL: { value: new T.Vector3(0, 1.3, 8) },
    uMoon: { value: [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)] },
    uLane: { value: new T.Vector4(1.6, 0.5, 0, 0) },
    uWake: { value: 0 },
    uSeedPulse: { value: 0.4 },
    uTilt: { value: 0 },
    uCentre: { value: new T.Vector3(RING_XC, 0, RING_Z - RING_R) },
  };
  const shader = (vertexShader, fragmentShader, options = {}, defines = {}) =>
    new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, defines, ...options });
  const stone = (defines = {}) => shader(SOLID_VERTEX, SOLID_FRAGMENT, {}, { TEXTURE_SCALE: '1.6', RELIEF: '0.17', ...defines });
  // Every mesh here is placed inside its vertex shader, so culling by geometry bounds would be
  // wrong. — Claude Opus 5.6
  const show = (geometry, material, order = 0) => {
    geometry.boundingSphere = new T.Sphere(new T.Vector3(), 60);
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.renderOrder = order;
    world.add(mesh);
    return mesh;
  };
  const instanced = (source, count, attributes) => {
    const g = source.isInstancedBufferGeometry ? source : new T.InstancedBufferGeometry();
    if (g !== source) {
      for (const name of Object.keys(source.attributes)) g.setAttribute(name, source.attributes[name]);
      if (source.index) g.setIndex(source.index);
    }
    const live = [];
    for (const [name, array, size, moving] of attributes) {
      const a = new T.InstancedBufferAttribute(array, size);
      if (moving) { a.setUsage(T.DynamicDrawUsage); live.push(a); }
      g.setAttribute(name, a);
    }
    g.instanceCount = count;
    return { geometry: g, live };
  };
  const moving = [];
  const track = (made) => { moving.push(...made.live); return made.geometry; };

  /* ---- far view */
  const sky = new T.Mesh(new T.IcosahedronGeometry(1, 3), shader(SKY_VERTEX, SKY_FRAGMENT, { side: T.BackSide, depthWrite: false, depthTest: false }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  show(new T.SphereGeometry(PLANET_R, 72, 48), shader(PLANET_VERTEX, PLANET_FRAGMENT), -5);
  show(new T.SphereGeometry(PLANET_R * 1.022, 64, 32), shader(PLANET_VERTEX, HALO_FRAGMENT,
    { side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), -4);

  /* ---- ring sheet: one fine patch that remembers, inside one whole ring that does not need to */
  const rowV = new Float32Array(NV), rowW = new Float32Array(NV), rowOff = new Float32Array(NV);
  for (let j = 0; j < NV; j++) { rowV[j] = mix(V_NEAR, V_FAR, j / (NV - 1)); rowW[j] = laneHalf(rowV[j]); }
  const patchGrid = (columns, rows, place) => {
    const pos = new Float32Array(columns * rows * 3), ring = new Float32Array(columns * rows * 2), index = [];
    const p = new T.Vector3();
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const k = j * columns + i, [u, v] = place(i, j);
      ring[k * 2] = u; ring[k * 2 + 1] = v;
      ringToLocal(u, 0, v, p).toArray(pos, k * 3);
      if (i + 1 < columns && j + 1 < rows) index.push(k, k + 1, k + columns, k + 1, k + columns + 1, k + columns);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aRing', new T.BufferAttribute(ring, 2));
    g.setIndex(index);
    return g;
  };
  const wake = new Float32Array((NU + 1) * NV * 4);
  const nearSheet = patchGrid(NU + 1, NV, (i, j) => [(i / NU * 2 - 1) * rowW[j], rowV[j]]);
  const wakeAttribute = new T.BufferAttribute(wake, 4).setUsage(T.DynamicDrawUsage);
  nearSheet.setAttribute('aWake', wakeAttribute); moving.push(wakeAttribute);
  const sheetLook = { transparent: true, depthWrite: false, side: T.DoubleSide };
  show(patchGrid(221, 18, (i, j) => [(i / 110 - 1) * Math.PI * RING_R, mix(-13, V_INNER, j / 17)]), shader(SHEET_VERTEX, SHEET_FRAGMENT, sheetLook), 2);
  show(nearSheet, shader(SHEET_VERTEX, SHEET_FRAGMENT, sheetLook, { NEAR_SHEET: '' }), 3);

  /* ---- rocks */
  const rockAt = new Float32Array(ROCKS * 4), rockSpin = new Float32Array(ROCKS * 4), rockTint = new Float32Array(ROCKS * 4);
  const f32 = () => new Float32Array(ROCKS);
  const ru = f32(), ry = f32(), rv = f32(), wu = f32(), wy = f32(), wv = f32();
  const lane = f32(), lane0 = f32(), lift = f32(), rest = f32(), size = f32(), vis = f32(), whim = f32();
  const captive = new Uint8Array(ROCKS), slot = new Uint8Array(ROCKS);
  const STONES = [[0.52, 0.355, 0.22], [0.68, 0.555, 0.41], [0.215, 0.23, 0.285], [0.40, 0.185, 0.095], [0.31, 0.205, 0.135], [0.50, 0.40, 0.30]];
  {
    let i = 0;
    const axis = new T.Vector3();
    for (const [count, shapes, small, large] of TIERS) {
      for (let k = 0; k < count; k++, i++) {
        const v = mix(V_NEAR + 0.7, V_FAR - 0.35, random() ** 1.1);
        lane[i] = lane0[i] = rv[i] = v; ru[i] = between(-1, 1) * laneHalf(v);
        rest[i] = ry[i] = (random() + random() + random() - 1.45) * 0.15;
        size[i] = mix(small, large, random() ** 1.7) * (v < -2 ? 0.72 : 1);
        vis[i] = 1; whim[i] = random();
        axis.set(between(-1, 1), between(-1, 1), between(-1, 1)).normalize().toArray(rockSpin, i * 4);
        rockSpin[i * 4 + 3] = between(0.05, 0.32) * (random() < 0.5 ? -1 : 1) * (large > 0.1 ? 0.5 : 1);
        const c = STONES[Math.floor(random() ** 1.25 * STONES.length)], b = between(0.8, 1.15);
        rockTint.set([c[0] * b, c[1] * b, c[2] * b, random()], i * 4);
      }
    }
  }
  const rockMaterial = stone({ ORBITING: '' });
  let smallRock = null;
  {
    let start = 0;
    TIERS.forEach(([count, shapes], tier) => {
      for (let s = 0; s < shapes; s++) {
        const n = Math.floor(count * (s + 1) / shapes) - Math.floor(count * s / shapes);
        const base = tier === 0 ? new T.OctahedronGeometry(1, 1) : new T.IcosahedronGeometry(1, tier);
        const form = sculptSphere(base, rockShape(random, tier === 0 ? 1 : 4));
        if (tier === 1) smallRock = form;
        const part = (a) => a.subarray(start * 4, (start + n) * 4);
        show(track(instanced(form, n, [['aRock', part(rockAt), 4, true], ['aSpin', part(rockSpin), 4], ['aTint', part(rockTint), 4]])), rockMaterial);
        start += n;
      }
    });
    const strip = new T.BufferGeometry();
    strip.setAttribute('position', new T.Float32BufferAttribute([0, -0.5, 0, 1, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0], 3));
    strip.setIndex([0, 1, 2, 1, 3, 2]);
    show(track(instanced(strip, ROCKS, [['aRock', rockAt, 4, true]])),
      shader(STREAK_VERTEX, STREAK_FRAGMENT, { transparent: true, depthWrite: false, side: T.DoubleSide }), 4);
  }

  /* ---- moons */
  const moonAt = new Float32Array(12), moonSpin = new Float32Array(12), moonTint = new Float32Array(12);
  const moons = [0, 1, 2].map((i) => {
    const tilt = new T.Vector3(0.10 - i * 0.07, 1, 0.06 + i * 0.05).normalize();
    tilt.toArray(moonSpin, i * 4); moonSpin[i * 4 + 3] = [0.11, -0.09, 0.13][i];
    moonTint.set([[0.80, 0.72, 0.60, 0.13], [0.60, 0.285, 0.15, 0.47], [0.33, 0.41, 0.53, 0.81]][i], i * 4);
    return {
      alive: i === 0, full: [0.37, 0.29, 0.26][i], r: 0, grow: i === 0 ? 1 : 0,
      u: -0.7, v: 1.5, h: 0.10, vu: 0, vv: 0, homeU: -0.7, homeV: 1.5, held: false, thrown: false,
      dx: 1, dz: 0, speed: 0, act: 0, slow: 1, reach: 0.4, heave: 0, wall: 0, bob: 9, at: new T.Vector3(),
    };
  });
  show(track(instanced(sculptSphere(new T.IcosahedronGeometry(1, 8), moonShape(random)), 3,
    [['aRock', moonAt, 4, true], ['aSpin', moonSpin, 4], ['aTint', moonTint, 4]])), stone({ TEXTURE_SCALE: '2.9', RELIEF: '0.06' }));

  /* ---- foreground boulders, kept to the upper and lower edges so they frame and never block */
  const giants = [
    { x: -1.1, z: 4.1, side: -1, speed: 0.085, s: 0.40 }, { x: -1.6, z: 3.3, side: 1, speed: -0.050, s: 0.50 },
    { x: 0.7, z: 5.2, side: -1, speed: 0.140, s: 0.15 }, { x: 1.5, z: 4.5, side: 1, speed: -0.080, s: 0.17 },
  ];
  const giantAt = new Float32Array(16), giantSpin = new Float32Array(16), giantTint = new Float32Array(16);
  giants.forEach((g, i) => {
    new T.Vector3(between(-1, 1), between(-0.4, 1), between(-1, 1)).normalize().toArray(giantSpin, i * 4);
    giantSpin[i * 4 + 3] = between(0.022, 0.045);
    giantTint.set([...STONES[[4, 2, 0, 3][i]], random()], i * 4);
  });
  show(track(instanced(sculptSphere(new T.IcosahedronGeometry(1, 6), rockShape(random, 9)), 4,
    [['aRock', giantAt, 4, true], ['aSpin', giantSpin, 4], ['aTint', giantTint, 4]])), stone({ TEXTURE_SCALE: '3.1', RELIEF: '0.11' }));

  /* ---- split rocks, their chips and the seed */
  const cut = rockShape(random, 2);
  const halves = [1, -1].map((sign) => {
    const rock = new Float32Array(GEODES * 4), quat = new Float32Array(GEODES * 4), tint = new Float32Array(GEODES * 4);
    for (let i = 0; i < GEODES; i++) { rock[i * 4 + 3] = 0.0001; quat[i * 4 + 3] = 1; }
    return { sign, rock, quat, tint };
  });
  const gemMaterial = stone({ POSED: '', GEM: '' });
  for (const half of halves) {
    show(track(instanced(geodeHalf(cut, half.sign, random), GEODES,
      [['aRock', half.rock, 4, true], ['aQuat', half.quat, 4, true], ['aTint', half.tint, 4, true]])), gemMaterial);
  }
  const geodes = Array.from({ length: GEODES }, () => ({ on: false, t: 0, u: 0, v: 0, h: 0, su: 0, sv: 0, size: 0, kind: 0, roll: 0, shade: 0, rnd: 0, shrink: 1, seed: false, at: new T.Vector3() }));
  // Crystals picked up by the moon share the existing splinter draw. Keep
  // their slots separate so opening rocks never evicts a catch. — GPT-6.3 Astra
  const BANDS = 3, JEWELS = 5, shardCount = SHARDS + (zonePlay ? moons.length * BANDS * JEWELS : 0);
  const shardAt = new Float32Array(shardCount * 4), shardSpin = new Float32Array(shardCount * 4), shardTint = new Float32Array(shardCount * 4);
  const shards = Array.from({ length: SHARDS }, (_, i) => {
    new T.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize().toArray(shardSpin, i * 4);
    shardSpin[i * 4 + 3] = between(0.5, 1.4); shardAt[i * 4 + 3] = 0.0001;
    return { on: false, t: 0, p: new T.Vector3(), w: new T.Vector3(), s: 0, long: 8 };
  });
  const splinter = new T.OctahedronGeometry(1, 0).scale(0.42, 1, 0.34);
  splinter.computeVertexNormals(); splinter.deleteAttribute('uv');
  splinter.setAttribute('aInner', new T.Float32BufferAttribute(new Float32Array(splinter.attributes.position.count).fill(1), 1));
  show(track(instanced(splinter, shardCount, [['aRock', shardAt, 4, true], ['aSpin', shardSpin, 4], ['aTint', shardTint, 4, true]])), stone({ GEM: '' }));
  const garlands = zonePlay ? moons.map((moon, m) => Array.from({ length: BANDS }, (_, index) => {
    const first = SHARDS + (m * BANDS + index) * JEWELS;
    for (let j = 0; j < JEWELS; j++) {
      const k = (first + j) * 4;
      shardSpin.set([0, 1, 0, 1.3 + j * 0.2], k);
      shardAt[k + 3] = 0.0001;
    }
    return { moon, index, first, age: 0, on: false, destination: null, origin: new T.Vector3(), launch: new Float32Array(JEWELS * 4) };
  })) : [];
  const seedAt = new Float32Array([0, 0, 0, 0.0001]), seedQuat = new Float32Array([0, 0, 0, 1]);
  const builtMaterial = stone({ POSED: '', BUILT: '' });
  show(track(instanced(seedGeometry(), 1, [['aRock', seedAt, 4, true], ['aQuat', seedQuat, 4, true], ['aTint', new Float32Array(4).fill(1), 4]])), builtMaterial);
  const seedGlow = glow('#ffb347', 0.5, 0.2);
  seedGlow.renderOrder = 6; world.add(seedGlow);

  /* ---- the quarry */
  const stationMatrix = new T.Matrix4().compose(ringToLocal(-4.25, 1.22, 5.6, new T.Vector3()),
    new T.Quaternion().setFromEuler(new T.Euler(-0.06, 0.34, 0.05)), new T.Vector3(1.04, 1.04, 1.04));
  show(stationGeometry(random).applyMatrix4(stationMatrix), stone({ FIXED: '', BUILT: '' }));
  const haulAt = new Float32Array(HAULERS * 4), haulQuat = new Float32Array(HAULERS * 4), haulTint = new Float32Array(HAULERS * 4).fill(1);
  show(track(instanced(haulerGeometry(), HAULERS, [['aRock', haulAt, 4, true], ['aQuat', haulQuat, 4, true], ['aTint', haulTint, 4]])), builtMaterial);
  const cargoAt = new Float32Array(HAULERS * 4), cargoTint = new Float32Array(HAULERS * 4);
  const blockAt = new Float32Array(BLOCKS * 4), blockQuat = new Float32Array(BLOCKS * 4), blockTint = new Float32Array(BLOCKS * 4);
  for (let i = 0; i < HAULERS; i++) { cargoTint.set([...STONES[i % 5], random()], i * 4); cargoAt[i * 4 + 3] = 0.0001; }
  show(track(instanced(smallRock, HAULERS, [['aRock', cargoAt, 4, true], ['aQuat', haulQuat, 4, true], ['aTint', cargoTint, 4]])), stone({ POSED: '' }));
  const blockGrow = new Float32Array(BLOCKS);
  {
    const p = new T.Vector3(), q = new T.Quaternion(), base = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(stationMatrix));
    for (let i = 0; i < BLOCKS; i++) {
      p.set(0.52 + (i % 4 - 1.5) * 0.168, -0.982 + Math.floor(i / 12) * 0.096, 0.10 + (Math.floor(i / 4) % 3 - 1) * 0.142).applyMatrix4(stationMatrix).toArray(blockAt, i * 4);
      q.setFromEuler(new T.Euler(0, between(-0.09, 0.09), 0)).premultiply(base).toArray(blockQuat, i * 4);
      blockAt[i * 4 + 3] = 0.0001;
      blockTint.set([...STONES[[0, 1, 5, 1][i % 4]], random()], i * 4);
    }
  }
  show(track(instanced(new T.BoxGeometry(0.146, 0.092, 0.122), BLOCKS, [['aRock', blockAt, 4, true], ['aQuat', blockQuat, 4], ['aTint', blockTint, 4]])),
    stone({ POSED: '', TEXTURE_SCALE: '13.0', RELIEF: '0.012' }));
  const haulers = Array.from({ length: HAULERS }, (_, i) => {
    const a = 1.75 + i * 0.63, p = [];
    for (let k = 0; k < 4; k++) p.push(new T.Vector3());
    return {
      leg: 0, t: 0, long: 1, load: 0, curve: p, pos: new T.Vector3(Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.13).applyMatrix4(stationMatrix),
      quat: new T.Quaternion().setFromEuler(new T.Euler(0, Math.PI / 2 + 0.34, a, 'ZYX')), target: new T.Quaternion(), wait: 0.6 + i * 1.3, side: i % 2 ? 1 : -1,
    };
  });

  /* ---- planet light, inhabitants and dust */
  {
    const pos = [], index = [];
    for (let i = 0; i <= 150; i++) for (const y of [0, 1]) pos.push((i / 75 - 1) * 46, y, 0);
    for (let i = 0; i < 150; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 2, i * 2 + 3, i * 2 + 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(index);
    show(g, shader(CURTAIN_VERTEX, CURTAIN_FRAGMENT, { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }), 5);
  }
  const hopAt = new Float32Array(HOPPERS * 4), hopPose = new Float32Array(HOPPERS * 4);
  show(track(instanced(hopperGeometry(), HOPPERS, [['aBase', hopAt, 4, true], ['aPose', hopPose, 4, true]])), shader(FAN_VERTEX, FAN_FRAGMENT, { side: T.DoubleSide }));
  const hoppers = Array.from({ length: HOPPERS }, (_, i) => ({
    rock: MEDIUM + i * 11, geode: -1, leaping: false, t: 0, long: 1, high: 0.4, wait: between(4, 15), fold: 1,
    yaw: between(-0.55, 0.45), hue: random(), lean: between(-0.18, 0.18), s: between(0.17, 0.235), from: new T.Vector3(), at: new T.Vector3(),
  }));
  {
    const pos = [], info = [];
    for (let i = 0; i < 420; i++) {
      const v = mix(V_NEAR, V_FAR, random() ** 1.2);
      pos.push(between(-1, 1) * laneHalf(v), 0.05 + 0.85 * random() ** 2, v); info.push(between(0.5, 1.5), random());
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aMote', new T.Float32BufferAttribute(info, 2));
    g.boundingSphere = new T.Sphere(new T.Vector3(), 60);
    const dust = new T.Points(g, shader(MOTE_VERTEX, MOTE_FRAGMENT, { transparent: true, depthWrite: false }));
    dust.frustumCulled = false; dust.renderOrder = 7; world.add(dust);
  }

  /* ---------------------------------------------------------- simulation */

  // The sheet keeps its gaps and walls in cells that ride with their own lane. Nothing is copied
  // from cell to cell, so marks shear with the ring but never blur away. — Claude Opus 5.6
  const cells = NU * NV;
  const gap = new Float32Array(cells), pile = new Float32Array(cells), wave = new Float32Array(cells), waveV = new Float32Array(cells);
  const high = new Float32Array((NU + 1) * NV);
  const rowFade = Float32Array.from(rowV, (v) => ease(V_FAR, V_FAR - 1.3, v) * ease(V_NEAR, V_NEAR + 0.6, v));
  const pulses = Array.from({ length: 5 }, () => ({ on: false, t: 0, u: 0, v: 0, force: 0 }));
  const pointer = { u: 0, v: 1.5, pu: 0, pv: 0, speed: 0, known: false };
  const parting = { v: 1.6, strength: 0, reach: 0, opened: false, steady: 0 };
  const clumps = [];
  let clock = 0, heldMoon = null, gathered = 0, wakeAmount = 0, spread = 0;

  const depthScale = (v) => (8 + v) / 8;
  const homeLimit = (u, v) => clamp(u, -2.35 * depthScale(v), 1.65 * depthScale(v));
  const edgeFade = (u, v) => clamp((laneHalf(v) - Math.abs(u)) / 0.9, 0, 1);

  // One soft ring of lift travelling outwards. Taps, splits and new moons all use it, so every
  // touch gets an answer at once. — Claude Opus 5.6
  function pulse(u, v, force) {
    let pick = pulses[0];
    for (const p of pulses) { if (!p.on) { pick = p; break; } if (p.t > pick.t) pick = p; }
    pick.on = true; pick.t = 0; pick.u = u; pick.v = v; pick.force = force;
  }

  // Turns a moon's speed into the way it disturbs the ring. Slow: a broad gap and tall lasting
  // walls. Fast: a narrow cut and a hard kick that leaves long waves. — Claude Opus 5.6
  function readMoon(M) {
    const s = M.speed, scale = Math.sqrt(M.r / 0.37);
    M.act = s / (s + 0.13);
    M.slow = 1 / (1 + (s / 1.35) ** 2);
    M.reach = (0.34 + 0.25 * M.slow) * scale;
    M.heave = (1.9 + 2.3 * s) * M.act * scale;
    M.wall = (0.09 + 0.33 * M.slow) * scale;
    M.tow = 2.2 * Math.min(1, s) * scale;
  }

  function stepMoon(M, index, h) {
    if (M.held) {
      M.vu += ((pointer.u - M.u) * 80 - 17.5 * M.vu) * h;
      M.vv += ((pointer.v - M.v) * 80 - 17.5 * M.vv) * h;
      const fast = Math.hypot(M.vu, M.vv), top = 6.6;
      if (fast > top) { M.vu *= top / fast; M.vv *= top / fast; }
    } else {
      const phase = parting.steady > 0 ? 0 : index * 2.1;
      const hv = M.homeV + 0.11 * Math.sin(clock * 0.29 + phase);
      if (M.thrown) {
        // Thrown moons coast right round the planet and come back into view. — Claude Opus 5.6
        M.vu *= Math.exp(-0.30 * h);
        M.vv += ((hv - M.v) * 1.5 - 2.1 * M.vv) * h;
        const edge = laneHalf(M.v);
        if (Math.abs(M.u) > edge * 0.72) { if (Math.abs(M.vu) < 1) M.vu = M.vu < 0 ? -1 : 1; } else if (Math.abs(M.vu) < 0.55) M.thrown = false;
      } else {
        const hu = M.homeU + 0.42 * Math.sin(clock * 0.21 + phase);
        M.vu += ((hu - M.u) * 0.5 - 1.45 * M.vu) * h;
        M.vv += ((hv - M.v) * 0.8 - 1.8 * M.vv) * h;
      }
      for (const other of moons) {
        if (other === M || !other.alive) continue;
        const dx = M.u - other.u, dz = M.v - other.v, d = Math.hypot(dx, dz), room = 1.15;
        if (d < room) {
          const push = (room - d) * 6.5 / Math.max(d, 0.08);
          M.vu += dx * push * h; M.vv += dz * push * h;
        }
      }
    }
    M.u += M.vu * h;
    M.v = clamp(M.v + M.vv * h, -2.7, 7.7);
    if (!M.held) {
      const far = laneHalf(M.v) + 1.2;
      if (M.u > far) M.u -= 2 * far; else if (M.u < -far) M.u += 2 * far;
    }
    M.bob += h;
    const vx = M.vu * (RING_R - M.v) / RING_R, s = Math.hypot(vx, M.vv);
    M.speed += (s - M.speed) * (1 - Math.exp(-h * 13));
    if (s > 0.04) {
      const k = 1 - Math.exp(-h * 11), nx = M.dx + (vx / s - M.dx) * k, nz = M.dz + (M.vv / s - M.dz) * k, l = Math.hypot(nx, nz);
      if (l > 0.05) { M.dx = nx / l; M.dz = nz / l; } else { M.dx = vx / s; M.dz = M.vv / s; }
    }
    readMoon(M);
  }

  function stepSheet(h) {
    for (let j = 0; j < NV; j++) {
      const v = rowV[j], W = rowW[j], P = 2 * W, du = P / NU, row = j * NU, m = (RING_R - v) / RING_R;
      let off = (rowOff[j] + laneFlow(v) * h) % P; if (off < 0) off += P;
      rowOff[j] = off;
      const cellU = (i) => { const u = i * du + off; return (u >= P ? u - P : u) - W; };
      for (const M of moons) {
        const dz = v - M.v;
        if (!M.alive || dz > 1.7 || dz < -1.7) continue;
        for (let i = 0; i < NU; i++) {
          const dx = (cellU(i) - M.u) * m;
          if (dx > 1.7 || dx < -1.7) continue;
          const along = dx * M.dx + dz * M.dz, across = Math.abs(dz * M.dx - dx * M.dz), k = row + i;
          const near = Math.exp(-((along / 0.45) ** 2)), a = (across - M.reach * 1.25) / 0.25, wall = near * Math.exp(-a * a);
          const cleared = 1 - Math.exp(-h * 10 * near * M.act * (1 - ease(0.70 * M.reach, 1.06 * M.reach, across)));
          gap[k] += (1 - gap[k]) * cleared - gap[k] * wall * M.act * h * 1.6;
          pile[k] -= pile[k] * cleared * 0.9;
          if (pile[k] < M.wall) pile[k] += (M.wall - pile[k]) * (1 - Math.exp(-h * 4.5 * wall * M.act));
          waveV[k] += wall * M.heave * h;
        }
      }
      for (const p of pulses) {
        const dz = v - p.v, r = p.t * 2.5;
        if (!p.on || Math.abs(dz) > r + 0.6) continue;
        const force = p.force * Math.exp(-r * 0.55) * h;
        for (let i = 0; i < NU; i++) {
          const dx = (cellU(i) - p.u) * m, d = (Math.sqrt(dx * dx + dz * dz) - r) / 0.25;
          if (d < 2.4 && d > -2.4) waveV[row + i] += force * Math.exp(-d * d);
        }
      }
      if (pointer.speed > 0.05 && Math.abs(v - pointer.v) < 1.1) {
        for (let i = 0; i < NU; i++) {
          const dx = (cellU(i) - pointer.u) * m, dz = v - pointer.v, d = dx * dx + dz * dz;
          if (d < 1.2) waveV[row + i] += Math.exp(-d / 0.22) * Math.min(pointer.speed, 3) * 1.1 * h;
        }
      }
    }
    for (let k = 0; k < cells; k++) {
      waveV[k] += (-HEAVE * wave[k] - 0.42 * waveV[k]) * h;
      wave[k] = clamp(wave[k] + waveV[k] * h, -0.6, 0.75);
    }
  }

  function recycleRock(i) {
    const v = lane0[i];
    captive[i] = 0; lane[i] = rv[i] = v; ru[i] = (random() < 0.5 ? -0.999 : 0.999) * laneHalf(v); ry[i] = rest[i];
    wu[i] = wv[i] = wy[i] = lift[i] = vis[i] = 0;
  }

  // A captured rock spirals on to its own place in the growing heap. — Claude Opus 5.6
  function stepCaptive(i, h) {
    const C = clumps[captive[i] - 1], s = slot[i];
    const up = ((s * 0.618) % 1) * 2 - 1, turn = s * 2.4 + clock * 0.32, flat = Math.sqrt(1 - up * up);
    const r = 0.035 + 0.205 * Math.cbrt((s + 0.5) / CLUMP_ROCKS);
    const du = C.u + Math.cos(turn) * flat * r - ru[i], dv = C.v + Math.sin(turn) * flat * r - rv[i], dy = 0.11 + up * r * 0.85 - ry[i];
    const swirl = 0.55 * Math.min(1, Math.hypot(du, dv));
    wu[i] += (du * 5 - dv * swirl - 3.7 * wu[i]) * h; wv[i] += (dv * 5 + du * swirl - 3.7 * wv[i]) * h; wy[i] += (dy * 9 - 5 * wy[i]) * h;
    ru[i] += wu[i] * h; rv[i] += wv[i] * h; ry[i] += wy[i] * h;
  }

  const laneWidth = (u) => U.uLane.value.y * (1 + 0.17 * Math.sin(u * 2.1 - clock * 0.33));
  const laneWall = (u, away) => {
    const e = (away - laneWidth(u) - 0.17) / 0.21;
    return e > 2.6 || e < -2.6 ? 0 : (0.17 + 0.15 * Math.sin(u * 2.1 - clock * 0.33)) * Math.exp(-e * e);
  };

  // Every rock is a small mass on a spring about its lane. Moons only add smooth forces, so rocks
  // swing, overshoot and settle, and nothing ever snaps or trembles. Moving a rock's lane is what
  // makes a gap last. — Claude Opus 5.6
  function stepRocks(h) {
    const drag = Math.exp(-0.42 * h);
    for (let i = 0; i < ROCKS; i++) {
      if (captive[i]) { stepCaptive(i, h); continue; }
      let u = ru[i]; const v = rv[i], y = ry[i], own = whim[i], m = (RING_R - v) / RING_R;
      let au = -0.9 * wv[i], av = 0.9 * wu[i] + SWING * (lane[i] - v), ay = 0, slide = 0, level = rest[i] + lift[i];
      if (parting.strength > 0.01) {
        const d = lane[i] - parting.v, away = Math.abs(d);
        if (away < 1.5) {
          const s = parting.strength * ease(0, 4, parting.reach - Math.abs(u)), room = laneWidth(u) + 0.10;
          if (away < room) lane[i] += (d < 0 ? -1 : 1) * (room - away) * h * 1.15 * s;
          level += s * laneWall(u, away) * (0.4 + 1.2 * own);
        }
      }
      for (let k = 0; k < 3; k++) {
        const M = moons[k];
        if (!M.alive) continue;
        const dx = (u - M.u) * m, dz = v - M.v, d2 = dx * dx + dz * dz;
        if (d2 > 5.76) continue;
        const fall = (1 - d2 / 5.76) ** 2;
        const force = 13 * Math.exp(-d2 / (M.r * M.r * 1.25 + 0.001)) - 4 * M.r * fall / (d2 + 0.20);
        au += dx * force; av += dz * force;
        const along = dx * M.dx + dz * M.dz, cross = dz * M.dx - dx * M.dz, across = Math.abs(cross);
        const near = Math.exp(-((along / 0.45) ** 2));
        if (across < M.reach * 1.1) {
          const shove = cross / (across + 0.05) * (M.reach * 1.1 - across) * near * M.act * 7.5;
          lane[i] += M.dx * shove * h; slide -= M.dz * shove;
        }
        const a = (across - M.reach * 1.25) / 0.27, wall = near * Math.exp(-a * a), want = M.wall * (0.35 + 1.35 * own);
        ay += wall * M.heave * (0.7 + 0.7 * own);
        if (lift[i] < want) lift[i] += (want - lift[i]) * (1 - Math.exp(-h * 4.5 * wall * M.act));
        const tow = Math.exp(-d2 / 0.6) * M.tow * clamp(0.5 - along * 1.2, 0, 1);
        au += tow * (M.vu * 0.62 - wu[i]); av += tow * (M.vv * 0.35 - wv[i]);
      }
      for (const p of pulses) {
        if (!p.on) continue;
        const dx = (u - p.u) * m, dz = v - p.v, r = p.t * 2.5, l = Math.sqrt(dx * dx + dz * dz), d = (l - r) / 0.25;
        if (d < 2.4 && d > -2.4) {
          const f = p.force * Math.exp(-r * 0.55 - d * d);
          ay += f * (0.8 + 0.6 * own); au += dx / (l + 0.1) * f * 0.35; av += dz / (l + 0.1) * f * 0.35;
        }
      }
      if (pointer.speed > 0.05) {
        const dx = (u - pointer.u) * m, dz = v - pointer.v, d2 = dx * dx + dz * dz;
        if (d2 < 1.6) {
          const f = Math.exp(-d2 / 0.32);
          au += f * pointer.pu * 1.5; av += f * pointer.pv * 1.5; ay += f * Math.min(pointer.speed, 3) * 1.5 * (0.5 + own);
        }
      }
      ay += HEAVE * (level - y) * (y < level ? 1.9 : 1);
      wu[i] = clamp((wu[i] + au * h) * drag, -2.6, 2.6);
      wv[i] = clamp((wv[i] + av * h) * drag, -2.4, 2.4);
      wy[i] = clamp((wy[i] + ay * h) * drag, -2.2, 2.2);
      u += (laneFlow(v) + wu[i] + slide / m) * h;
      const W = laneHalf(v);
      ru[i] = u > W ? u - 2 * W : u < -W ? u + 2 * W : u;
      rv[i] = clamp(v + wv[i] * h, V_NEAR, V_FAR);
      ry[i] = y + wy[i] * h;
      lane[i] = clamp(lane[i], V_NEAR + 0.5, V_FAR - 0.25);
    }
  }

  function step(h) {
    clock += h;
    for (const p of pulses) if (p.on && (p.t += h) > 2.6) p.on = false;
    for (let k = 0; k < 3; k++) if (moons[k].alive) stepMoon(moons[k], k, h);
    stepSheet(h);
    stepRocks(h);
  }

  // Marks fade over minutes, which quietly renews the ring without wiping anyone's work. — Claude Opus 5.6
  function settle(dt) {
    const soft = Math.exp(-dt / 210), back = 1 - Math.exp(-dt / 230);
    for (let k = 0; k < cells; k++) { gap[k] *= soft; pile[k] *= soft; }
    for (let i = 0; i < ROCKS; i++) {
      lane[i] += (lane0[i] - lane[i]) * back; lift[i] *= soft;
      if (vis[i] < 1 && !captive[i]) vis[i] = Math.min(1, vis[i] + dt * 0.45);
    }
  }

  function startClump(M) {
    const v = clamp(M.v - M.dz * 1.3 + (M.v > 2.4 ? -0.35 : 0.35), -0.8, 5.2);
    let u = homeLimit(M.u - M.dx * 1.3, v);
    for (const other of moons) if (other.alive && Math.hypot(u - other.u, v - other.v) < 1.1) u = homeLimit(other.u + (other.u > -0.4 ? -1.5 : 1.5), v);
    clumps.push({ state: 1, mass: 0.08, count: 0, u, v, fuse: 0, moon: null });
  }

  function captureRock(C, id) {
    let best = -1, nearest = 36;
    for (let i = 0; i < ROCKS; i++) {
      if (captive[i] || size[i] < 0.034 || size[i] > 0.115 || vis[i] < 0.9 || edgeFade(ru[i], rv[i]) < 1) continue;
      const d = (ru[i] - C.u) ** 2 + (rv[i] - C.v) ** 2;
      if (d < nearest) { nearest = d; best = i; }
    }
    if (best < 0) return;
    captive[best] = id; slot[best] = C.count++; wu[best] += laneFlow(rv[best]);
  }

  // Lingering with the moon lets loose rock pile up behind it. Once the heap is big enough it
  // pulls itself round and becomes a moon in its own right. — Claude Opus 5.6
  function feedClumps(dt) {
    let growing = null;
    for (const C of clumps) if (C.state === 1) growing = C;
    if (heldMoon) {
      const s = heldMoon.speed, gentle = s < 0.1 ? 0.5 : 1 / (1 + (s / 1.6) ** 3);
      if (growing) growing.mass += dt * (0.18 + 0.82 * gentle) / 7;
      else if (clumps.length < 2 && !clumps.some((C) => C.state === 2)) {
        gathered += dt * (0.25 + 0.75 * gentle);
        if (gathered > 1) { startClump(heldMoon); gathered = 0; }
      }
    } else if (growing && growing.mass > 0.3) growing.mass += dt * 0.024;
    clumps.forEach((C, index) => {
      if (C.state === 1) {
        for (let k = 0; k < 2 && C.count < Math.min(1, C.mass) * CLUMP_ROCKS; k++) captureRock(C, index + 1);
        if (C.mass >= 1.12) {
          C.state = 2; C.moon = moons.find((M) => !M.alive); pulse(C.u, C.v, 5);
          Object.assign(C.moon, { alive: true, u: C.u, v: C.v, homeU: C.u, homeV: C.v, vu: 0, vv: 0, speed: 0, grow: 0 });
          readMoon(C.moon);
        }
      } else if (C.state === 2) {
        C.fuse += dt / 2.6;
        const t = clamp(C.fuse, 0, 1) - 1;
        C.moon.grow = Math.max(0.02, 1 + 2.1 * t * t * t + 1.1 * t * t);
        C.u = C.moon.u; C.v = C.moon.v;
        if (C.fuse >= 1) {
          C.state = 3; C.moon.grow = 1; pulse(C.u, C.v, 3.5);
          for (let i = 0; i < ROCKS; i++) if (captive[i] === index + 1) recycleRock(i);
        }
      }
    });
  }

  const stepOrder = [0, 1, 2];
  // Three moons sharing one lane fall into step and clear it right round the planet. Two in one
  // lane begin the job, which is the only hint this needs. — Claude Opus 5.6
  function partRing(dt) {
    let alive = 0, busy = false, mean = 0, off = 0, pair = 9;
    for (const M of moons) { if (!M.alive) continue; alive++; mean += M.homeV; if (M.held || M.thrown || M.grow < 0.9) busy = true; }
    mean /= alive;
    for (const M of moons) for (const N of moons) if (M !== N && M.alive && N.alive && !M.held && !N.held && Math.abs(M.homeV - N.homeV) < 0.3) pair = (M.homeV + N.homeV) / 2;
    if (alive === 3 && !busy) {
      for (const M of moons) off = Math.max(off, Math.abs(M.homeV - mean));
      const k = 1 - Math.exp(-dt * (off < 0.6 ? 0.9 : 0.02));
      for (const M of moons) M.homeV += (mean - M.homeV) * k;
      if (off < 0.6) {
        stepOrder.sort((a, b) => moons[a].homeU - moons[b].homeU);
        stepOrder.forEach((id, place) => { moons[id].homeU += ([-1.85, -0.1, 1.55][place] * depthScale(mean) - moons[id].homeU) * k; });
      }
      parting.steady = off < 0.25 ? parting.steady + dt : 0;
      if (parting.steady > 1.6 && !parting.opened) { parting.opened = true; for (const M of moons) pulse(M.u, M.v, 4.5); }
    } else parting.steady = 0;
    const started = parting.strength > 0.03, goalV = parting.steady > 0 || (parting.opened && !busy) ? mean : pair < 9 ? pair : parting.v;
    if (!started) parting.v = goalV; else if (alive === 3 && !busy || !parting.opened) parting.v += clamp(goalV - parting.v, -0.14 * dt, 0.14 * dt);
    const goal = parting.opened ? 1 : pair < 9 ? 0.32 : 0;
    parting.strength += (goal - parting.strength) * (1 - Math.exp(-dt * (goal > 0.5 ? 0.55 : 0.4)));
    const far = parting.opened ? 150 : pair < 9 ? 7 : parting.reach;
    if (parting.reach < far) parting.reach = Math.min(far, parting.reach + dt * (2.2 + parting.reach * 0.42));
    if (parting.opened && parting.strength > 0.6) wakeAmount = Math.min(1, wakeAmount + dt / 8.5);
    U.uLane.value.set(parting.v, 0.50, parting.strength, Math.max(0.01, parting.reach));
    U.uWake.value = wakeAmount;
  }

  function writeSheet() {
    for (let j = 0; j < NV; j++) {
      const W = rowW[j], du = 2 * W / NU, q = rowOff[j] / du, row = j * NU, v = rowV[j], fromLane = Math.abs(v - parting.v);
      for (let i = 0; i <= NU; i++) {
        const x = i - q, f0 = Math.floor(x), f = x - f0, a = row + ((f0 % NU) + NU) % NU, b = row + (((f0 + 1) % NU) + NU) % NU;
        const u = i * du - W, k = j * (NU + 1) + i, fade = clamp((W - Math.abs(u)) / 0.9, 0, 1) * rowFade[j];
        const w = mix(wave[a], wave[b], f);
        let y = mix(pile[a], pile[b], f) + (w > 0 ? w * 0.75 : w * 0.3);
        if (parting.strength > 0.01 && fromLane < 1.4) y += parting.strength * ease(0, 4, parting.reach - Math.abs(u)) * laneWall(u, fromLane) * 0.9;
        wake[k * 4] = mix(gap[a], gap[b], f) * fade;
        high[k] = wake[k * 4 + 1] = y * fade;
      }
    }
    const dv = rowV[1] - rowV[0];
    for (let j = 0; j < NV; j++) {
      const du = 2 * rowW[j] / NU * (RING_R - rowV[j]) / RING_R, up = Math.min(NV - 1, j + 1), down = Math.max(0, j - 1);
      for (let i = 0; i <= NU; i++) {
        const k = j * (NU + 1) + i, l = Math.max(0, i - 1), r = Math.min(NU, i + 1);
        const hu = (high[j * (NU + 1) + r] - high[j * (NU + 1) + l]) / (du * (r - l));
        const hv = (high[up * (NU + 1) + i] - high[down * (NU + 1) + i]) / (dv * (up - down));
        wake[k * 4 + 2] = 0.956 * hu + 0.249 * hv;
      }
    }
  }

  /* ----------------------------------------------------- hollow rocks */

  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Zed = new T.Vector3(0, 0, 1);
  const tmp = new T.Vector3(), tmp2 = new T.Vector3(), quat = new T.Quaternion(), quat2 = new T.Quaternion();
  const upright = new T.Quaternion().setFromAxisAngle(Zed, -Math.PI / 2);
  let seedRock = MEDIUM + 23, seedGeode = null, splits = 0, lastSplit = null, splitGlance = 0;

  // A tap always opens something: the best stone near the point, preferring larger ones, so the
  // Wand never needs fine aim. — Claude Opus 5.6
  function splitRock(u, v) {
    let best = -1, score = 1e9;
    for (let i = 0; i < ROCKS; i++) {
      if (captive[i] || vis[i] < 0.9 || size[i] < 0.03 || edgeFade(ru[i], rv[i]) < 0.8) continue;
      const m = (RING_R - rv[i]) / RING_R, d = Math.hypot((ru[i] - u) * m, (rv[i] - v) * 0.62) - size[i] * 3.4 - (i === seedRock && !seedGeode ? 0.35 : 0);
      if (d < score) { score = d; best = i; }
    }
    if (best < 0) return;
    let open = 0, oldest = null, G = null;
    for (const g of geodes) {
      if (!g.on) { G = G || g; continue; }
      open++;
      if (!g.seed && (!oldest || g.t > oldest.t)) oldest = g;
    }
    if (!G) G = oldest; else if (open >= GEODES - 2 && oldest) oldest.shrink = Math.min(oldest.shrink, 0.999);
    splits++;
    const holdsSeed = !seedGeode && (best === seedRock || splits >= 5);
    const p = depthScale(rv[best]);
    G.on = true; G.collected = false; G.t = 0; G.u = ru[best]; G.v = rv[best]; G.h = ry[best]; G.su = wu[best] * 0.4; G.sv = 0;
    G.size = clamp(Math.max(0.195 * p, size[best] * 1.12), 0.15, 0.40); G.from = size[best] / G.size; G.kind = (splits - 1) % 3;
    G.roll = between(-0.42, 0.42); G.shade = random(); G.rnd = random(); G.shrink = 1; G.seed = holdsSeed;
    if (holdsSeed) { seedGeode = G; seedRock = -1; }
    recycleRock(best);
    pulse(G.u, G.v, 3.4);
    ringToLocal(G.u, G.h, G.v, G.at);
    let made = 0;
    for (let i = 0; i < SHARDS && made < 8; i++) {
      const s = shards[i];
      if (s.on) continue;
      const a = random() * TAU, f = between(0.25, 0.75) * p;
      s.on = true; s.t = 0; s.s = between(0.022, 0.050) * p; s.long = between(6, 11); s.p.copy(G.at);
      s.w.set(Math.cos(a) * f, between(0.15, 0.8) * p, Math.sin(a) * f);
      shardTint.set([G.kind, 1, 0, random()], i * 4); made++;
    }
    lastSplit = G; splitGlance = 0.45;
    // Whatever lives nearby comes to look at the new crystal. — Claude Opus 5.6
    let guests = 0;
    for (const H of hoppers) if (guests < 3 && !H.leaping && H.geode < 0 && H.at.distanceTo(G.at) < 6) { leap(H, -1, geodes.indexOf(G)); H.t = -0.12 * guests; guests++; }
  }

  function updateGeodes(dt, time) {
    for (let i = 0; i < GEODES; i++) {
      const G = geodes[i];
      if (!G.on) { for (const half of halves) half.rock[i * 4 + 3] = 0.0001; continue; }
      G.t += dt;
      const m = (RING_R - G.v) / RING_R;
      for (const M of moons) {
        if (!M.alive) continue;
        const dx = (G.u - M.u) * m, dz = G.v - M.v, d = Math.hypot(dx, dz), room = M.r + G.size + 0.28;
        if (d < room) { G.su += dx / (d + 0.1) * (room - d) * 7 * dt; G.sv += dz / (d + 0.1) * (room - d) * 7 * dt; }
      }
      const slow = Math.exp(-dt * 0.8); G.su *= slow; G.sv *= slow;
      G.u += (laneFlow(G.v) * 0.25 + G.su) * dt; G.v = clamp(G.v + G.sv * dt, -2.4, 6.8);
      if (G.seed) G.u += (homeLimit(G.u, G.v) - G.u) * (1 - Math.exp(-dt * 0.8));
      else if (edgeFade(G.u, G.v) < 0.9) G.shrink = Math.min(G.shrink, 0.999);
      if (G.shrink < 1) { G.shrink -= dt / 3.2; if (G.shrink <= 0) { G.on = false; continue; } }
      G.h += (0.16 + G.size * 0.55 + 0.03 * Math.sin(time * 0.6 + i) - G.h) * (1 - Math.exp(-dt * 1.7));
      const open = 1 - Math.exp(-3.1 * G.t) * (Math.cos(3.4 * G.t) + 0.7 * Math.sin(3.4 * G.t));
      const grown = G.size * mix(G.from, 1, ease(0, 0.5, G.t)) * ease(0, 1, G.shrink);
      ringToLocal(G.u, G.h, G.v, G.at);
      const roll = G.roll + 0.07 * Math.sin(time * 0.31 + i * 2);
      for (const half of halves) {
        const side = half.sign, gapWide = grown * (0.02 + 0.80 * open), k = i * 4;
        half.rock[k] = G.at.x + Math.cos(roll) * gapWide * side; half.rock[k + 1] = G.at.y + Math.sin(roll) * gapWide * side;
        half.rock[k + 2] = G.at.z; half.rock[k + 3] = Math.max(0.0001, grown);
        quat.setFromAxisAngle(Zed, roll).multiply(quat2.setFromAxisAngle(X, 0.30 * open))
          .multiply(quat2.setFromAxisAngle(Y, side * (1.02 * open + 0.06 * Math.sin(time * 0.43 + i)))).multiply(upright).toArray(half.quat, k);
        half.tint[k] = G.kind; half.tint[k + 1] = clamp(open, 0, 1) * (!zonePlay ? 1 : G.collected ? 0.26 : 1.6 + 0.6 * Math.sin(time * 4 + i));
        half.tint[k + 2] = G.shade; half.tint[k + 3] = G.rnd;
      }
    }
    for (let i = 0; i < SHARDS; i++) {
      const s = shards[i], k = i * 4;
      if (!s.on) { shardAt[k + 3] = 0.0001; continue; }
      s.t += dt; if (s.t > s.long) { s.on = false; continue; }
      s.w.multiplyScalar(Math.exp(-dt * 0.9)); s.w.y += (0.08 - s.p.y) * 1.5 * dt; s.p.addScaledVector(s.w, dt);
      s.p.toArray(shardAt, k); shardAt[k + 3] = s.s * ease(0, 0.15, s.t) * ease(s.long, s.long - 3, s.t) + 0.0001;
    }
    const pulseNow = 0.5 + 0.5 * Math.sin(time * TAU / 4);
    U.uSeedPulse.value = 0.55 + 1.05 * pulseNow * pulseNow;
    if (seedGeode) {
      const G = seedGeode, open = ease(0.2, 1.8, G.t);
      tmp.copy(G.at); tmp.y += 0.03 + 0.09 * open; tmp.z += G.size * 0.55 * open;
      tmp.toArray(seedAt); seedAt[3] = 0.185 * depthScale(G.v) * ease(0.05, 0.8, G.t);
      quat.setFromAxisAngle(Zed, 0.22).multiply(quat2.setFromAxisAngle(Y, time * 0.35)).toArray(seedQuat);
      seedGlow.position.copy(tmp); seedGlow.scale.setScalar(0.62 * depthScale(G.v)); seedGlow.material.opacity = (0.16 + 0.24 * pulseNow) * open;
    } else {
      // Until it is found, the seed only warms the outside of its rock. — Claude Opus 5.6
      ringToLocal(ru[seedRock], ry[seedRock], rv[seedRock], seedGlow.position);
      seedGlow.scale.setScalar(size[seedRock] * 4.2);
      seedGlow.material.opacity = 0.26 * pulseNow * edgeFade(ru[seedRock], rv[seedRock]) * (captive[seedRock] ? 0 : vis[seedRock]);
    }
  }

  // A tap still cracks a rock. Now the exposed colour can be swept up
  // and carried to the nursery, one orbit per rock. — GPT-6.3 Astra
  function gatherJewels(M) {
    const bands = garlands[moons.indexOf(M)];
    for (const G of geodes) {
      if (!G.on || G.collected || G.t < 0.18 || G.shrink < 0.7) continue;
      if (Math.hypot((G.u - M.u) / depthScale(M.v), (G.v - M.v) * 0.47) > 0.85) continue;
      const band = bands.find(b => !b.on);
      if (!band) break;
      G.collected = true;
      band.origin.copy(G.at); band.on = true; band.age = 0;
      for (let j = 0; j < JEWELS; j++) shardTint.set([G.kind, 3.2, 0, G.rnd], (band.first + j) * 4);
      pulse(G.u, G.v, 2.3);
    }
  }

  // Tapping a laden moon sends the crystals to the growing moon. Once
  // both moons have formed, the quarry can use the same delivery. — GPT-6.3 Astra
  function sendJewels(M) {
    const bands = garlands[moons.indexOf(M)];
    if (!bands.some(b => b.on && !b.destination)) return;
    if (clumps.length < 2 && clumps.every(c => c.state === 3)) { startClump(M); gathered = 0; }
    const nursery = clumps.find(c => c.state === 1);
    const destination = nursery ? ringToLocal(nursery.u, 0.23, nursery.v, new T.Vector3()) :
      new T.Vector3(0.52, -0.60, 0.16).applyMatrix4(stationMatrix);
    for (const band of bands) if (band.on && !band.destination) {
      band.destination = destination; band.nursery = nursery; band.age = 0;
      band.launch.set(shardAt.subarray(band.first * 4, (band.first + JEWELS) * 4));
    }
  }

  function orbitJewels(dt, time) {
    if (heldMoon) gatherJewels(heldMoon);
    for (const bands of garlands) for (const band of bands) {
      if (!band.on) continue;
      const { moon, index, destination, nursery } = band;
      band.age += dt;
      const progress = ease(index * 0.12, 0.85 + index * 0.12, band.age);
      const radius = moon.r + 0.18 + index * 0.115;
      for (let j = 0; j < JEWELS; j++) {
        const k = (band.first + j) * 4;
        if (destination) {
          // Let the player move on with the moon mid-delivery.
          tmp.fromArray(band.launch, j * 4).lerp(destination, progress);
          tmp.y += Math.sin(progress * Math.PI) * (0.64 + index * 0.24);
        } else {
          const a = (1.9 - index * 0.3) * time + j * TAU / JEWELS + index;
          const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
          tmp.set(x, 0.23 + x * (index - 1) * 0.37 + z * 0.21, z * 0.88).add(moon.at).lerp(band.origin, 1 - progress);
        }
        tmp.toArray(shardAt, k);
        shardAt[k + 3] = 0.0001 + 0.098 * (destination ? ease(1, 0.82, progress) : ease(0, 0.2, band.age));
      }
      if (destination && progress === 1) {
        if (nursery) {
          if (nursery.state === 1) nursery.mass += 0.36;
          pulse(nursery.u, nursery.v, 3);
        } else {
          wakeAmount = Math.min(1, wakeAmount + 0.36);
          stacked = Math.min(BLOCKS, stacked + 1);
        }
        band.on = false; band.destination = band.nursery = null;
      }
    }
  }

  scene.userData.shepherd = () => ({
    rings: garlands.flat().filter(band => band.on && !band.destination).length,
    delivering: garlands.flat().filter(band => band.destination).length,
    moons: moons.filter(moon => moon.alive).length, nursery: clumps.find(c => c.state === 1)?.mass ?? 0
  });

  /* -------------------------------------------------------- sail-hoppers */

  function perch(H, out) {
    if (H.geode >= 0) { const G = geodes[H.geode]; out.copy(G.at); out.y += G.size * 0.80; out.x += (H.hue - 0.5) * G.size * 2.2; return out; }
    return ringToLocal(ru[H.rock], ry[H.rock] + size[H.rock] * 0.62, rv[H.rock], out);
  }

  function nextRock(H) {
    let best = H.rock, nearest = 1e9;
    for (let k = 0; k < 14; k++) {
      const i = MEDIUM + Math.floor(random() * (ROCKS - MEDIUM));
      if (i === H.rock || captive[i] || vis[i] < 0.9 || rv[i] < -2.4 || rv[i] > 6.4 || Math.abs(ru[i]) > laneHalf(rv[i]) * 0.66) continue;
      ringToLocal(ru[i], 0, rv[i], tmp2);
      const d = Math.abs(tmp2.distanceTo(H.at) - 1.6) + (hoppers.some((o) => o !== H && o.rock === i) ? 5 : 0);
      if (d < nearest) { nearest = d; best = i; }
    }
    return best;
  }

  function leap(H, rock, geode) {
    H.from.copy(H.at); H.geode = geode;
    if (rock >= 0) H.rock = rock;
    perch(H, tmp2);
    const far = tmp2.distanceTo(H.at);
    H.leaping = true; H.t = 0; H.long = clamp(0.75 + far * 0.24, 0.8, 2.4); H.high = clamp(0.25 + far * 0.20, 0.3, 1.1);
  }

  function updateHoppers(dt) {
    for (let i = 0; i < HOPPERS; i++) {
      const H = hoppers[i]; let folded = 0;
      if (H.leaping) {
        H.t += dt / H.long;
        const k = clamp(H.t, 0, 1);
        perch(H, tmp); H.at.copy(H.from).lerp(tmp, k * k * (3 - 2 * k)); H.at.y += 4 * k * (1 - k) * H.high;
        folded = k > 0.72 ? 0.3 : 0.92;
        if (k >= 1) {
          H.leaping = false; H.wait = H.geode >= 0 ? between(9, 16) : between(6, 19);
          if (H.geode < 0) { wy[H.rock] -= 0.32; H.yaw = between(-0.55, 0.45); }
        }
      } else {
        perch(H, H.at); H.wait -= dt;
        let crowded = false;
        for (const M of moons) {
          if (!M.alive) continue;
          tmp.copy(H.at).sub(M.at);
          if (tmp.length() < M.r + 0.55) crowded = true;
          const along = -tmp.dot(U.uSun.value);
          if (along > 0 && tmp.addScaledVector(U.uSun.value, along).length() < M.r * 1.25) folded = 0.85;
        }
        if (pointer.speed > 0.5) { ringToLocal(pointer.u, 0.1, pointer.v, tmp); if (tmp.distanceTo(H.at) < 0.42) { folded = 0.8; H.wait -= dt * 9; } }
        if (crowded) { folded = 0.9; H.wait = Math.min(H.wait, 0.3); }
        const lost = H.geode >= 0 ? !geodes[H.geode].on || geodes[H.geode].shrink < 1 : captive[H.rock] > 0 || vis[H.rock] < 0.4;
        if (lost || H.wait <= 0) { const n = nextRock(H); if (n !== H.rock || lost) leap(H, n, -1); else H.wait = 3; }
      }
      H.fold += (1 - folded - H.fold) * (1 - Math.exp(-dt * (folded > 0.4 ? 9 : 1.9)));
      const fade = H.geode >= 0 || H.leaping ? 1 : edgeFade(ru[H.rock], rv[H.rock]);
      H.at.toArray(hopAt, i * 4); hopAt[i * 4 + 3] = H.s * fade * clamp(mix(1, (8 - H.at.z) / 8, 0.7), 0.7, 1.6) + 0.0001;
      hopPose[i * 4] = H.yaw; hopPose[i * 4 + 1] = Math.max(0.06, H.fold); hopPose[i * 4 + 2] = H.hue; hopPose[i * 4 + 3] = H.lean;
    }
  }

  /* ------------------------------------------------------------- haulers */

  const matrix = new T.Matrix4(), zero = new T.Vector3();
  let stacked = 0;
  function sendHauler(H, leg) {
    const c = H.curve; H.leg = leg; H.t = 0; c[0].copy(H.pos);
    if (leg === 1) {
      const v = parting.v + H.side * between(0.68, 0.95);
      ringToLocal(between(-5.2, 1.4), 0.36, v, c[3]);
    } else c[3].set(0.52 + between(-0.26, 0.26), -0.60, 0.16).applyMatrix4(stationMatrix);
    const far = c[0].distanceTo(c[3]);
    c[1].copy(c[0]).lerp(c[3], 0.22); c[1].y += 0.30 + far * 0.10; c[1].z += 0.55;
    c[2].copy(c[3]).lerp(c[0], 0.20); c[2].y += 0.42 + far * 0.08; c[2].z += 0.25;
    H.long = 1.4 + far / 0.95;
  }

  // Once planet light reaches them, the old machines simply go back to work: out to the new wall,
  // home with a stone, and on to the stack, which keeps growing. — Claude Opus 5.6
  function updateHaulers(dt, time) {
    for (let i = 0; i < HAULERS; i++) {
      const H = haulers[i], k4 = i * 4;
      if (H.leg === 0) { if (wakeAmount > 0.62 && (H.wait -= dt) < 0) sendHauler(H, 1); } else {
        H.t += dt / (H.leg === 2 ? 1.5 : H.leg === 4 ? 1.1 : H.long);
        if (H.leg === 1 || H.leg === 3) {
          const t = clamp(H.t, 0, 1), k = t * t * (3 - 2 * t), n = 1 - k, c = H.curve;
          tmp.copy(c[1]).sub(c[0]).multiplyScalar(n * n).addScaledVector(tmp2.copy(c[2]).sub(c[1]), 2 * n * k).addScaledVector(tmp2.copy(c[3]).sub(c[2]), k * k);
          H.pos.set(0, 0, 0).addScaledVector(c[0], n * n * n).addScaledVector(c[1], 3 * n * n * k).addScaledVector(c[2], 3 * n * k * k).addScaledVector(c[3], k * k * k);
          tmp.y *= 0.45;
          if (tmp.lengthSq() > 1e-4 && t < 0.94) H.target.setFromRotationMatrix(matrix.lookAt(tmp, zero, Y));
        } else H.load += ((H.leg === 2 ? ease(0.35, 0.95, H.t) : 1 - ease(0.2, 0.7, H.t)) - H.load) * (1 - Math.exp(-dt * 10));
        if (H.t >= 1) { if (H.leg === 4) stacked++; if (H.leg % 2 === 1) { H.leg++; H.t = 0; } else sendHauler(H, H.leg === 2 ? 3 : 1); }
        H.quat.slerp(H.target, 1 - Math.exp(-dt * 2.6));
      }
      H.pos.toArray(haulAt, k4); haulAt[k4 + 3] = 0.215; H.quat.toArray(haulQuat, k4);
      if (H.leg > 0) haulAt[k4 + 1] += 0.012 * Math.sin(time * 1.3 + i * 2);
      tmp.set(0, -0.16, 0.78).applyQuaternion(H.quat).multiplyScalar(0.215);
      cargoAt[k4] = haulAt[k4] + tmp.x; cargoAt[k4 + 1] = haulAt[k4 + 1] + tmp.y; cargoAt[k4 + 2] = haulAt[k4 + 2] + tmp.z;
      cargoAt[k4 + 3] = 0.062 * H.load + 0.0001;
    }
    for (let i = 0; i < BLOCKS; i++) {
      blockGrow[i] += ((i < stacked ? 1 : 0) - blockGrow[i]) * (1 - Math.exp(-dt * 3));
      blockAt[i * 4 + 3] = blockGrow[i] + 0.0001;
    }
  }

  /* --------------------------------------------------------------- frame */

  const eye = new T.Vector3(), ray = new T.Vector3(), beam = new T.Vector3();
  let sinT = 0, cosT = 1, height = -1.3;
  const toLocal = (p) => { const y = p.y - height, z = p.z; p.y = y * cosT + z * sinT; p.z = z * cosT - y * sinT; return p; };
  const toWorld = (p) => { const y = p.y, z = p.z; p.y = y * cosT - z * sinT + height; p.z = y * sinT + z * cosT; return p; };
  const press = { on: false, time: 0, travel: 0, x: 0, y: 0, near: null, laden: null };

  function readPointer(frame, dt) {
    eye.copy(frame.camera.position); toLocal(eye);
    ray.copy(frame.aim); toLocal(ray).sub(eye);
    // Pointing at the planet still means something: it reaches the far lanes below it. — Claude Opus 5.6
    const furthest = (eye.z + 7.9) / Math.max(0.05, -ray.z);
    const hit = Math.min(ray.y < -1e-4 ? -eye.y / ray.y : furthest, furthest);
    tmp.copy(eye).addScaledVector(ray, hit);
    const dx = tmp.x - RING_XC, dz = tmp.z - RING_Z + RING_R;
    const v = clamp(RING_R - Math.hypot(dx, dz), -2.5, 7.3);
    const u = clamp((Math.atan2(dx, dz) - RING_PHI) * RING_R, -laneHalf(v) * 0.94, laneHalf(v) * 0.94);
    if (pointer.known && dt > 0) {
      const k = 1 - Math.exp(-dt * 14), m = (RING_R - v) / RING_R;
      pointer.pu += (clamp((u - pointer.u) * m / dt, -5, 5) - pointer.pu) * k;
      pointer.pv += (clamp((v - pointer.v) / dt, -5, 5) - pointer.pv) * k;
      pointer.speed = Math.hypot(pointer.pu, pointer.pv);
    }
    pointer.u = u; pointer.v = v; pointer.known = true;
  }

  function nearestMoon() {
    let best = null, nearest = 1e9;
    for (const M of moons) {
      if (!M.alive || M.grow < 0.6) continue;
      const d = Math.hypot(M.u - pointer.u, (M.v - pointer.v) * 0.75) / depthScale(M.v);
      if (d < nearest) { nearest = d; best = M; }
    }
    return { moon: best, distance: nearest };
  }

  // The moon sits above the ring. A ray through its face can miss its
  // lane completely when the header is shallow. — GPT-6.3 Astra
  function ladenMoonAtTip() {
    let nearest = Infinity, pick = null;
    for (const bands of garlands) {
      if (!bands.some(b => b.on && !b.destination)) continue;
      const M = bands[0].moon;
      tmp.copy(M.at).sub(eye);
      const depth = tmp.dot(ray) / ray.lengthSq();
      if (depth < nearest && tmp.addScaledVector(ray, -depth).length() < M.r * 1.4) {
        nearest = depth; pick = M;
      }
    }
    return pick;
  }

  function grab(M) { if (!M || heldMoon === M) return; if (heldMoon) letGo(); heldMoon = M; M.held = true; M.thrown = false; }

  // Letting go hands the moon back to its orbit. Near another moon's lane it settles into that
  // lane, so lining up three of them needs intent but not precision. — Claude Opus 5.6
  function letGo() {
    const M = heldMoon; if (!M) return;
    heldMoon = null; M.held = false; M.thrown = Math.abs(M.vu) > 1.1;
    let v = clamp(M.v + M.vv * 0.35, -0.7, 5.8), closest = 1.5;
    for (const N of moons) if (N !== M && N.alive && Math.abs(N.homeV - v) < closest) { closest = Math.abs(N.homeV - v); v = N.homeV; }
    M.homeV = v;
    if (!M.thrown) M.homeU = homeLimit(M.u + M.vu * 0.6, v);
  }

  function readTouch(frame, dt) {
    if (frame.pressed) {
      if (heldMoon) letGo();
      const near = nearestMoon();
      press.on = true; press.time = 0; press.travel = 0; press.x = frame.x; press.y = frame.y;
      press.laden = zonePlay ? ladenMoonAtTip() : null;
      press.near = press.laden || (near.distance < 1.0 ? near.moon : null);
      if (press.near && frame.down) grab(press.near); else pulse(pointer.u, pointer.v, 1.7);
    }
    if (!press.on) return;
    press.time = Math.max(press.time + dt, frame.down && frame.age || 0);
    press.travel = Math.max(press.travel, Math.hypot((frame.x - press.x) * Math.min(frame.aspect || 1.8, 2), frame.y - press.y));
    if (frame.down && !heldMoon && (press.time > 0.20 || press.travel > 0.05)) grab(nearestMoon().moon);
    if (frame.released || !frame.down) {
      press.on = false;
      const tapped = press.time < 0.30 && press.travel < 0.06;
      letGo();
      if (!tapped) return;
      const M = press.near;
      if (M && (press.laden || Math.hypot(M.u - pointer.u, M.v - pointer.v) < M.r * 1.9)) {
        M.bob = 0; pulse(M.u, M.v, 6);
        if (zonePlay) sendJewels(M);
      } else splitRock(pointer.u, pointer.v);
    }
  }

  function placeGiants(dt, half) {
    const shown = clamp(half || 2, 0.8, 2.5), scale = mix(0.32, 1, spread);
    for (let i = 0; i < giants.length; i++) {
      const g = giants[i], k = (8 - g.z) / 8, far = 4 * k + g.s + 0.25;
      g.x += g.speed * dt; if (g.x > far) g.x = -far; else if (g.x < -far) g.x = far;
      tmp.set(g.x, g.side * (shown * k * 1.06 + g.s * 0.18) + 0.03 * Math.sin(clock * 0.17 + i * 2), g.z);
      toLocal(tmp).toArray(giantAt, i * 4); giantAt[i * 4 + 3] = g.s * scale;
    }
  }

  function writeRocks() {
    for (let i = 0; i < ROCKS; i++) {
      const k = i * 4, id = captive[i];
      let s = size[i] * vis[i] * edgeFade(ru[i], rv[i]);
      if (id && clumps[id - 1].state === 2) s *= 1 - ease(0.10, 0.85, clumps[id - 1].fuse);
      rockAt[k] = ru[i]; rockAt[k + 1] = ry[i]; rockAt[k + 2] = rv[i]; rockAt[k + 3] = s;
    }
  }

  function writeMoons() {
    for (let i = 0; i < 3; i++) {
      const M = moons[i], k = i * 4;
      if (!M.alive) { moonAt[k + 3] = 0.0001; continue; }
      M.r = M.full * Math.max(0.02, M.grow);
      ringToLocal(M.u, M.h + 0.17 * Math.exp(-M.bob * 1.9) * Math.sin(M.bob * 5.5), M.v, M.at).toArray(moonAt, k);
      moonAt[k + 3] = M.r; U.uMoon.value[i].set(M.at.x, M.at.y, M.at.z, M.r * 0.97);
    }
  }

  function advance(dt) {
    const n = Math.max(1, Math.ceil(dt * 60 - 1e-6));
    for (let k = 0; k < n; k++) step(dt / n);
  }

  // The moon has already been at work before anyone arrives, so the very first frame shows a gap,
  // raised walls and a scalloped wake explaining what this place does. — Claude Opus 5.6
  {
    const M = moons[0]; M.r = M.full;
    const finish = M.homeU;
    M.u = -6.9; M.v = 1.75; M.homeU = finish; M.vu = 1.5;
    for (let k = 0; k < 260; k++) {
      M.thrown = false;
      if (M.u < finish - 0.5) { M.vu = 1.5; M.vv = 0.30 * Math.cos(k * 0.045); }
      step(1 / 45);
    }
    writeMoons(); writeRocks(); writeSheet();
    for (const H of hoppers) perch(H, H.at);
  }

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, 0.05), time = frame.time || 0;
      // A shallow window sees the ring nearly edge-on, as one bright line. As it opens the plane
      // tips up and the planet climbs behind it. — Claude Opus 5.6
      const aspect = frame.aspect || 1.8, open = ease(3.7, 2.35, aspect);
      spread += (open - spread) * (1 - Math.exp(-dt * 1.15));
      const portrait = ease(1.3, 0.7, aspect);
      const tilt = mix(0.050, 0.212 + portrait * 0.05, spread);
      height = mix(-0.30, -1.30, spread); sinT = Math.sin(tilt); cosT = Math.cos(tilt);
      world.rotation.x = tilt; world.position.y = height; U.uTilt.value = tilt; U.uTime.value = time;

      readPointer(frame, dt); U.uCamL.value.copy(eye);
      if (dt > 0 || frame.pressed || frame.released) readTouch(frame, dt);
      // Keep the rocks' clock equal to the shader's, so lane edges line up in both. — Claude Opus 5.6
      clock = time - dt;
      if (dt > 0) { advance(dt); settle(dt); feedClumps(dt); partRing(dt); }
      writeMoons(); writeRocks(); writeSheet();
      updateGeodes(dt, time);
      if (zonePlay) orbitJewels(dt, time);
      updateHoppers(dt); updateHaulers(dt, time); placeGiants(dt, frame.half);
      for (const a of moving) a.needsUpdate = true;

      if (heldMoon) return toWorld(beam.copy(heldMoon.at));
      if (splitGlance > 0 && lastSplit) { splitGlance -= dt; return toWorld(beam.copy(lastSplit.at)); }
      return undefined;
    },
  };
}
