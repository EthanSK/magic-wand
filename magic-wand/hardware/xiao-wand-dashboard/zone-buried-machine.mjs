import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// THE BURIED MACHINE. One law: sand slides at its own angle, and the hand is
// the wind. Everything a visitor sees move here is sand looking for its slope,
// or something underneath deciding it has been still for long enough.
// — Claude Opus 5.6

const TAU=Math.PI*2,HALF=Math.PI/2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const ease=v=>{const t=clamp(v,0,1);return t*t*t*(t*(t*6-15)+10);};
const wrap=a=>a-TAU*Math.round(a/TAU);
const bell=v=>Math.exp(-v*v);

// The world leans a little towards the visitor, as if we stood on a neighbouring
// crest. That shows the face of the dune rather than its edge. — Claude Opus 5.6
const LEAN=.11,GROUND=-1.65;

// The living sand is a 120 by 72 grid with 10 cm cells. It is drawn at twice
// that detail through a smooth spline, so no cell is ever visible.
// — Claude Opus 5.6
const NX=120,NZ=72,CELL=.1,DIAG=CELL*Math.SQRT2,X0=-5.95,Z0=-4.15,CELLS=NX*NZ;
const EDGE=2,TOOL=6,OPEN=1e3;
const FX=NX*2-1,FZ=NZ*2-1,FINE=CELL/2;

// Machine proportions. The wheel lies 39 degrees above flat, near the angle of
// the dune that hides it. — Claude Opus 5.6
const PLATES=15,STEP=.3723,RIM=.95,REST_R=1.02,WALK_R=.9,STAND=1.34;
const GAP=(TAU-PLATES*STEP)/2,LIE=-(HALF-.68),ARM=.44,PADDLE=.52,PROUD=.26;
const REST=0,SHRUG=1,RISE=2,BASK=3,WALK=4,FOLD=5;

// Shading directions exaggerate how far apart the suns stand, so that raking
// light finds every ripple and the two shadows clearly part. — Claude Opus 5.6
const SUN_A=new T.Vector3(-.70,.55,-.45).normalize();
const SUN_B=new T.Vector3(.93,.32,-.14).normalize();

const AIR=`
uniform float uTime;
uniform vec3 uEye,uSunA,uSunB,uSeenA,uSeenB;
const vec3 LIGHT_A=vec3(2.25,1.98,1.50);
const vec3 LIGHT_B=vec3(1.50,.60,.64);
float sandHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sandNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(sandHash(i),sandHash(i+vec2(1.,0.)),f.x),mix(sandHash(i+vec2(0.,1.)),sandHash(i+vec2(1.,1.)),f.x),f.y);
}
vec3 skyTint(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(vec3(1.,.70,.45),vec3(.82,.47,.50),smoothstep(0.,.055,h));
  c=mix(c,vec3(.36,.46,.72),smoothstep(.03,.17,h));
  c=mix(c,vec3(.11,.24,.56),smoothstep(.15,.5,h));
  float a=max(dot(d,uSeenA),0.),b=max(dot(d,uSeenB),0.);
  c+=vec3(1.,.78,.46)*(.30*pow(a,30.)+.30*pow(a,420.));
  c+=vec3(1.,.34,.40)*(.16*pow(b,60.)+.30*pow(b,1500.));
  return c;
}
vec3 throughAir(vec3 c,vec3 p){
  vec3 r=p-uEye;float d=max(length(r),.001);r/=d;
  float f=1.-exp(-pow(d*.028,1.35));
  return mix(c,skyTint(normalize(vec3(r.x,.018,r.z)))*vec3(.97,.93,.95),f);
}
vec3 shoulder(vec3 c){vec3 k=max(c-.6,0.);return min(c,vec3(.6))+.4*(1.-exp(-k/.4));}
`;

const SKY_VERT=`
varying vec3 vWay;
void main(){vWay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const SKY_FRAG=AIR+`
varying vec3 vWay;
void main(){
  vec3 d=normalize(vWay),c=skyTint(d);
  float h=max(d.y,0.);
  // High thin cloud, drawn out by the same wind that shapes the dunes.
  vec2 q=vec2(d.x,1.)/(h+.11);q.x+=uTime*.006;
  float m=sandNoise(q*vec2(.9,1.7));
  float s=sandNoise(vec2(q.x*1.6+q.y*.7+m*2.,q.y*5.2-q.x*.9))*.62+sandNoise(vec2(q.x*4.+m*3.,q.y*13.))*.38;
  float veil=smoothstep(.46,.80,s*.72+m*.36)*smoothstep(.012,.06,h);
  c=mix(c,mix(vec3(1.,.72,.60),vec3(1.,.93,.86),smoothstep(-.3,.1,-d.x)),veil*.5);
  float ra=length(d-uSeenA),rb=length(d-uSeenB);
  c=mix(c,vec3(2.3,2.1,1.7),1.-smoothstep(.0330,.0362,ra));
  c=mix(c,vec3(1.30,.68,.72),1.-smoothstep(.0128,.0148,rb));
  gl_FragColor=vec4(shoulder(c)+(sandHash(gl_FragCoord.xy)-.5)*.004,1.);
  #include <colorspace_fragment>
}
`;

const SAND_VERT=AIR+`
attribute vec4 aSand;
attribute vec4 aLight;
uniform vec4 uThump[6];
varying vec3 vP;
varying vec3 vShape;
varying vec4 vLight;
void main(){
  vec3 p=vec3(position.x,aSand.x,position.z);
  for(int i=0;i<6;i++){
    vec4 t=uThump[i];float age=uTime-t.z;
    if(t.w>0.&&age>=0.&&age<1.6){
      float ring=(distance(p.xz,t.xy)-age*2.4)*5.;
      p.y+=t.w*.055*exp(-ring*ring-age*2.6);
    }
  }
  vP=p;vShape=aSand.yzw;vLight=aLight;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const SAND_FRAG=AIR+`
uniform vec4 uThump[6];
uniform vec4 uGust;
uniform vec3 uGustWay;
varying vec3 vP;
varying vec3 vShape;
varying vec4 vLight;
float crackle(vec2 p){
  vec2 i=floor(p),f=fract(p);float a=8.,b=8.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    float d=length(g+vec2(sandHash(i+g),sandHash(i+g+41.7))-f);
    if(d<a){b=a;a=d;}else if(d<b)b=d;
  }
  return b-a;
}
void main(){
  vec3 V=uEye-vP;float dist=length(V);V/=dist;
  vec2 q=vP.xz,slope=vShape.xy;
  float steep=length(slope),lit1=vLight.x,lit2=vLight.y,fresh=vLight.z,flow=vLight.w;
  float n1=sandNoise(q*.85+3.7),n2=sandNoise(q*2.6+11.);
  const vec2 WIND=vec2(.9397,.342);

  // Wind ripples. They never form on a face that has just slid, and they take
  // their time to come back over sand the visitor has disturbed.
  float ph=dot(q,WIND)*68.+n1*11.+n2*4.;
  float sharp=1.-smoothstep(.7,2.2,fwidth(ph));
  float keep=(1.-smoothstep(.46,.64,steep))*(1.-fresh);
  vec2 ripple=WIND*(cos(ph)+.4*cos(2.*ph+.8))*.135*keep*sharp*(.55+.9*n2);

  // A thump makes the ripples jump into a standing pattern of six-sided cells,
  // like sand on a struck plate. The wind slowly combs it out again.
  vec2 figure=vec2(0.);float mute=0.;
  for(int i=0;i<6;i++){
    vec4 t=uThump[i];float age=uTime-t.z;
    if(t.w>0.&&age>=0.&&age<18.){
      vec2 e=q-t.xy;float d=length(e);
      float amp=t.w*smoothstep(0.,.4,age*2.4-d)*exp(-age*.17)*(1.-smoothstep(.45,1.25,d));
      if(amp>.01){
        float turn=fract(t.z*.37)*1.0472;vec2 n=vec2(cos(turn),sin(turn)),g=vec2(0.);
        for(int j=0;j<3;j++){g-=n*sin(dot(e,n)*46.);n=vec2(-.5*n.x-.8660254*n.y,.8660254*n.x-.5*n.y);}
        figure+=g*amp;mute=max(mute,amp);
      }
    }
  }
  float fine=1.-smoothstep(7.,14.,dist);
  vec2 relief=ripple*(1.-min(1.,mute*1.4))+figure*.085*(1.-smoothstep(9.,16.,dist))*(1.-smoothstep(.5,.75,steep));
  vec3 N=normalize(vec3(-slope.x-relief.x,1.,-slope.y-relief.y));

  vec3 body=mix(vec3(.82,.53,.27),vec3(.80,.41,.31),smoothstep(.35,.75,n1*.55+sandNoise(q*.31+20.)*.55));
  body*=1.+(sandNoise(q*150.)-.5)*.16*fine;
  body*=1.-.10*fresh;
  // Moving sheets: two copies of the grain run downhill and trade places.
  if(flow>.02){
    vec2 down=-slope/max(steep,.001);
    float p0=fract(uTime*.8),p1=fract(uTime*.8+.5);
    float s=mix(sandNoise(q*24.-down*p0*4.),sandNoise(q*24.-down*p1*4.+7.3),abs(1.-2.*p0));
    body*=1.+(s-.42)*.75*flow;
  }
  // Below the last of the sand is an old lake bed.
  float pan=1.-smoothstep(.012,.065,vShape.z);
  if(pan>.01){
    vec3 clay=mix(vec3(.40,.18,.14),vec3(.60,.33,.22),n2)*(.5+.5*smoothstep(.02,.13,crackle(q*6.5)));
    body=mix(body,clay,pan);
  }

  float a=max(dot(N,uSunA),0.),b=max(dot(N,uSunB),0.);
  vec3 light=LIGHT_A*a*lit1+LIGHT_B*b*lit2;
  light+=mix(vec3(.30,.17,.12),vec3(.30,.37,.60),.5+.5*N.y)*.82;
  // Each sun fills the shadow of the other: one is left cool, one warm.
  light*=mix(vec3(1.),vec3(.80,.95,1.22),(1.-lit2)*lit1*.9);
  light*=mix(vec3(1.),vec3(1.12,.86,.94),(1.-lit1)*lit2);
  vec3 col=body*light;
  float edge=1.-max(dot(N,V),0.);
  col+=vec3(1.,.66,.36)*pow(edge,6.)*.32*(.3+.7*lit1);

  // Sparse glints: single facets that happen to face the white sun.
  if(dist<15.){
    vec2 gq=q*95.,id=floor(gq);
    if(sandHash(id)>.984){
      vec3 facet=normalize(vec3(sandHash(id+7.1)-.5,.55,sandHash(id+19.4)-.5)+N*.6);
      float s=pow(max(dot(facet,normalize(uSunA+V)),0.),80.);
      col+=vec3(1.,.93,.80)*s*(1.-smoothstep(.12,.46,length(fract(gq)-.5)))*lit1*2.4*(1.-smoothstep(9.,15.,dist));
    }
  }

  // Thin snakes of blown sand cross everything, and thicken under the hand.
  vec2 sv=vec2(dot(q,WIND),dot(q,vec2(-WIND.y,WIND.x)));
  float snake=smoothstep(.62,.95,sandNoise(vec2(sv.x*.9-uTime*.9,sv.y*6.+n1*4.)));
  float veil=snake*sandNoise(vec2(sv.x*.25-uTime*.25,sv.y*.5+40.))*.34*(1.-smoothstep(16.,30.,dist));
  vec2 e=q-uGust.xy;float near=exp(-dot(e,e)/(uGust.w*uGust.w))*uGust.z;
  if(near>.01){
    vec2 way=uGustWay.xy;float al=dot(e,way),ac=dot(e,vec2(-way.y,way.x));
    float s=sandNoise(vec2(al*1.8-uGustWay.z*1.8,ac*15.))*.6+sandNoise(vec2(al*4.-uGustWay.z*4.,ac*38.))*.4;
    veil=max(veil,smoothstep(.42,.85,s)*near*.62);
  }
  col=mix(col,vec3(1.,.72,.48)*(.45+.35*lit1+.2*lit2),veil);
  gl_FragColor=vec4(shoulder(throughAir(col,vP)),1.);
  #include <colorspace_fragment>
}
`;

const HULL_VERT=AIR+`
attribute vec4 aState;
attribute vec2 aLit;
uniform float uPart;
varying vec3 vP;
varying vec3 vN;
varying vec2 vU;
varying vec4 vState;
varying vec2 vLit;
void main(){
  vec3 p=position;
  if(uPart>4.5&&uPart<5.5){
    float beat=uTime*9.+aState.w*6.283;
    p.z+=sin(uv.x*5.5-beat)*.024*uv.x;
    p.y+=abs(p.z)*sin(beat*.8)*.4;
  }
  vec4 q=instanceMatrix*vec4(p,1.);
  vP=q.xyz;vN=mat3(instanceMatrix)*normal;vU=uv;vState=aState;vLit=aLit;
  gl_Position=projectionMatrix*modelViewMatrix*q;
}
`;
// The makers' material is dark slate-teal enamel over a worn rosy metal. Under
// dust it passes for stone. Pale inlay carries light once a sun can reach it.
// aState holds charge, light front, dust and position around the ring.
// — Claude Opus 5.6
const HULL_FRAG=AIR+`
uniform float uPart;
varying vec3 vP;
varying vec3 vN;
varying vec2 vU;
varying vec4 vState;
varying vec2 vLit;
float inlay(float x,float w){return 1.-smoothstep(w*.45,w+fwidth(x),abs(x));}
vec3 emboss(vec3 N,float h){
  vec3 sx=dFdx(vP),sy=dFdy(vP),r1=cross(sy,N),r2=cross(N,sx);
  float det=dot(sx,r1);
  return normalize(abs(det)*N-sign(det)*(dFdx(h)*r1+dFdy(h)*r2)+N*1e-9);
}
void main(){
  vec3 V=normalize(uEye-vP),N=normalize(vN);
  float u=vU.x,v=vU.y,seed=vState.w,groove=0.,soft=0.,wear=0.;
  if(uPart<.5){
    float s=abs(v-.25),live=smoothstep(.08,.18,u)*(1.-smoothstep(.85,.93,u));
    groove=max(inlay(s-.085-.012*sin(u*12.566),.012),max(inlay(s-.165,.013),inlay(s-.222,.007)*.6))*live;
    soft=(1.-smoothstep(0.,.05,abs(s-.085)))*live+(1.-smoothstep(0.,.05,abs(s-.165)))*live;
    wear=exp(-pow((v-.25)*26.,2.))+smoothstep(.88,.98,u);
  }else if(uPart<1.5){
    float s=abs(fract(v*2.)-.5);
    groove=inlay(s,.055)*(1.-smoothstep(.90,.98,u));soft=(1.-smoothstep(0.,.2,s))*.6;
    wear=smoothstep(.80,1.,abs(cos(v*6.2832)));
  }else if(uPart<2.5){
    groove=inlay(abs(fract(v*2.)-.5),.06)*.8;wear=1.-smoothstep(.06,.14,min(u,1.-u));
  }else if(uPart<3.5){
    float s=abs(fract(v*2.)-.5);
    groove=max(inlay(s,.04),inlay(fract(u*7.-s*3.)-.5,.07)*.55*(1.-smoothstep(.25,.42,s)))*(1.-smoothstep(.88,.97,u));
    soft=(1.-smoothstep(0.,.25,s))*.4;wear=smoothstep(.72,1.,abs(cos(v*6.2832)))+smoothstep(.90,.99,u);
  }else if(uPart<4.5){
    float s=abs(v-.25);groove=inlay(s-.10,.028);soft=1.-smoothstep(0.,.09,abs(s-.10));wear=exp(-pow((v-.25)*20.,2.))*.6;
  }
  float gloss=1.,grain=sandNoise(vec2(u*13.+seed*7.,v*22.));
  vec3 base;
  if(uPart>5.5){base=vec3(.105,.042,.016);gloss=.8;}
  else if(uPart>4.5){
    // Swimmers: coral backs with cream bars, cream bellies.
    float bar=smoothstep(.35,.65,.5+.5*sin(u*26.+abs(v-.25)*9.));
    base=mix(vec3(.88,.66,.47),mix(vec3(.62,.20,.13),vec3(.90,.62,.42),bar*.7),smoothstep(-.1,.45,sin(v*6.2832)));
    gloss=.35;
  }else{
    float growth=sin(u*64.+grain*4.),even=1.-smoothstep(.6,1.8,fwidth(u)*64.);
    N=emboss(N,growth*.0016*even-groove*.006+grain*.004);
    base=mix(vec3(.028,.058,.085),vec3(.055,.140,.150),smoothstep(.3,.8,sandNoise(vec2(u*3.+seed*11.,v*5.))));
    if(uPart>3.5)base=mix(vec3(.10,.19,.21),vec3(.42,.17,.14),smoothstep(.35,.7,sandNoise(vec2(u*4.+seed*9.,v*3.))));
    base=mix(base,vec3(.17,.31,.27),smoothstep(.62,.9,sandNoise(vec2(u*5.+seed*3.,v*30.)))*.5);
    wear=clamp(wear*.8+(grain-.62)*1.2,0.,1.);
    base=mix(base,vec3(.42,.245,.17),wear);
    base*=1.-groove*.55;
    gloss=(1.-wear*.45)*(1.-grain*.4);
  }
  float a=max(dot(N,uSunA),0.)*vLit.x,b=max(dot(N,uSunB),0.)*vLit.y;
  vec3 fill=mix(vec3(.36,.21,.13),vec3(.34,.42,.66),smoothstep(-.6,.8,N.y));
  vec3 light=LIGHT_A*a+LIGHT_B*b+fill,col=base*light;
  vec3 R=reflect(-V,N),env=mix(vec3(.55,.32,.19),skyTint(R),smoothstep(-.25,.05,R.y));
  float facing=max(dot(N,V),0.),fres=.05+.95*pow(1.-facing,5.);
  col=mix(col,env,fres*gloss*.72);
  col+=LIGHT_A*pow(max(dot(N,normalize(uSunA+V)),0.),70.)*.5*vLit.x*gloss;
  col+=LIGHT_B*pow(max(dot(N,normalize(uSunB+V)),0.),50.)*.35*vLit.y*gloss;
  // Sand lies on whatever faces up, until the machine shakes it off.
  float coat=smoothstep(.35,.95,N.y+(sandNoise(vP.xz*11.+seed)-.5)*.9)*vState.z;
  col=mix(col,vec3(.80,.47,.28)*light,coat*.92);
  float front=vState.y,run=exp(-pow((u-front)*8.,2.));
  float beat=fract(uTime*.13)*1.4-.2,tour=exp(-pow(((seed+u)/15.-beat)*14.,2.));
  float glowing=(1.-smoothstep(front-.09,front+.05,u))*(.72+.9*tour)+run*1.05;
  glowing*=vState.x*(1.-coat*.8);
  col+=vec3(1.,.78,.50)*soft*glowing*.10;
  col=mix(col,vec3(1.12,.95,.70),clamp(groove*glowing,0.,1.));
  gl_FragColor=vec4(shoulder(throughAir(col,vP)),1.);
  #include <colorspace_fragment>
}
`;
const SEED_FRAG=AIR+`
varying vec3 vP;
varying vec3 vN;
void main(){
  float face=max(dot(normalize(vN),normalize(uEye-vP)),0.),beat=.5+.5*sin(uTime*1.5708);
  vec3 c=vec3(1.,.45,.063)*(.65+.55*beat)*(.55+.75*face)+vec3(1.,.8,.4)*pow(face,4.)*(.22+.3*beat);
  gl_FragColor=vec4(shoulder(throughAir(c,vP)),1.);
  #include <colorspace_fragment>
}
`;
const ROCK_VERT=`
varying vec3 vP;
varying vec3 vN;
void main(){vP=position;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const ROCK_FRAG=AIR+`
varying vec3 vP;
varying vec3 vN;
void main(){
  vec3 N=normalize(vN);
  float band=sandNoise(vec2(vP.y*3.4+sandNoise(vP.xz*.4)*.8,1.7)),fine=sandNoise(vec2(vP.x*2.1+vP.z,vP.y*9.));
  vec3 base=mix(vec3(.38,.16,.13),vec3(.72,.40,.26),smoothstep(.25,.75,band))*(.8+.4*fine);
  vec3 light=LIGHT_A*max(dot(N,uSunA)*.8+.2,0.)*.75+LIGHT_B*max(dot(N,uSunB),0.)+vec3(.30,.36,.56)*(.6+.4*N.y);
  gl_FragColor=vec4(shoulder(throughAir(base*light,vP)),1.);
  #include <colorspace_fragment>
}
`;
const GRAIN_VERT=`
attribute vec4 aGrain;
attribute vec4 aDrift;
varying vec2 vC;
varying float vTint;
varying vec3 vP;
void main(){
  vec4 mv=modelViewMatrix*vec4(aGrain.xyz,1.);
  vec2 way=(modelViewMatrix*vec4(aDrift.xyz,0.)).xy;
  float sp=length(way);way=sp>.01?way/sp:vec2(1.,0.);
  vec2 c=position.xy;
  mv.xy+=way*c.x*(aGrain.w+sp*.022)+vec2(-way.y,way.x)*c.y*aGrain.w;
  vC=c*2.;vTint=aDrift.w;vP=aGrain.xyz;
  gl_Position=projectionMatrix*mv;
}
`;
const GRAIN_FRAG=AIR+`
varying vec2 vC;
varying float vTint;
varying vec3 vP;
void main(){
  float a=1.-smoothstep(.45,1.,length(vC));
  vec3 c=mix(vec3(1.05,.70,.40),vec3(.98,.52,.40),vTint)*(.75+.35*vTint);
  gl_FragColor=vec4(shoulder(throughAir(c,vP)),a*.92);
  #include <colorspace_fragment>
}
`;
const PUFF_VERT=`
attribute vec4 aPuff;
attribute vec2 aFade;
varying vec2 vC;
varying vec2 vFade;
varying vec3 vP;
void main(){
  vec4 mv=modelViewMatrix*vec4(aPuff.xyz,1.);
  mv.xy+=position.xy*2.*aPuff.w;
  vC=position.xy*2.;vFade=aFade;vP=aPuff.xyz;
  gl_Position=projectionMatrix*mv;
}
`;
const PUFF_FRAG=AIR+`
varying vec2 vC;
varying vec2 vFade;
varying vec3 vP;
void main(){
  float d=length(vC),s=vFade.y*37.;
  float n=sandNoise(vC*2.1+s)*.6+sandNoise(vC*5.3-s)*.4;
  float a=(1.-smoothstep(.15,1.,d+(.55-n)*.9))*(1.-smoothstep(.8,1.,d))*vFade.x;
  float sun=.62+.34*dot(vC,vec2(-.78,.62))+.25*(n-.5);
  vec3 c=mix(vec3(.78,.42,.34),vec3(1.05,.74,.48),clamp(sun,0.,1.));
  gl_FragColor=vec4(shoulder(throughAir(c,vP)),a);
  #include <colorspace_fragment>
}
`;
const WHIRL_VERT=AIR+`
uniform vec4 uWhirl;
varying vec2 vC;
varying vec3 vP;
void main(){
  float h=position.y+.5,a=uv.x*6.2831853,s=uWhirl.w;
  float r=(.07+.05*h+.30*h*h)*s+.0005;
  vec3 p=uWhirl.xyz+vec3(cos(a)*r,h*1.55*s,sin(a)*r);
  p.x+=sin(h*4.-uTime*3.)*.08*h*s;p.z+=cos(h*3.4-uTime*2.6)*.06*h*s;
  vC=vec2(a,h);vP=p;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const WHIRL_FRAG=AIR+`
uniform vec4 uWhirl;
varying vec2 vC;
varying vec3 vP;
void main(){
  float h=vC.y,t=vC.x-uTime*7.+h*5.;
  vec2 way=vec2(cos(t),sin(t));
  float n=sandNoise(way*2.6+vec2(h*6.,-h*3.))*.6+sandNoise(way*5.5+vec2(-h*13.,h*8.))*.4;
  float a=smoothstep(.30,.80,n)*smoothstep(0.,.06,h)*(1.-smoothstep(.62,1.,h))*uWhirl.w*.55;
  vec3 c=mix(vec3(.80,.44,.32),vec3(1.05,.74,.46),.5+.5*cos(vC.x+2.4));
  gl_FragColor=vec4(shoulder(throughAir(c,vP)),a);
  #include <colorspace_fragment>
}
`;

// ---- The lie of the land ----------------------------------------------------

const crestLine=x=>-1.12+.30*Math.sin(x*.62+.9)+.09*Math.sin(x*1.55+2);
const pile=t=>t>=1?0:Math.pow(1-t,1.5);

// A smaller dune with a gentle back and a face near its slipping angle.
// — Claude Opus 5.6
function slipDune(x,z,cx,cz,ax,az,tall,half,lee,back){
  const dx=x-cx,dz=z-cz,along=(dx*ax+dz*az)/half;
  if(Math.abs(along)>=1)return 0;
  const across=-dx*az+dz*ax+.3*along*along,t=across>0?across/lee:-across/back;
  if(t>=1)return 0;
  const taper=1-along*along;
  return tall*taper*(across>0?1-t:.5+.5*Math.cos(Math.PI*t));
}

// The untouched shape of the desert. The wind works back towards this, so the
// composition heals without ever snapping. — Claude Opus 5.6
function duneHeight(x,z){
  let h=.12+.05*Math.sin(x*.8+z*.5)+.04*Math.sin(z*1.3-x*.3);
  const off=z-crestLine(x),tall=Math.max(.3,1.46+.13*Math.sin(x*.9+2.2)-.018*x*x);
  h+=tall*pile(off>0?off/4:-off/3.6);
  h+=slipDune(x,z,-2.7,1.25,.86,-.51,.50,2.2,1.35,1.9);
  h+=slipDune(x,z,2.95,1.55,.90,.436,.36,1.9,1.1,1.7);
  const mid=z+5.4-.5*Math.sin(x*.4);
  return h+.55*pile(mid>0?mid/2.2:-mid/2.4);
}

// ---- Geometry helpers -------------------------------------------------------

const ends=(u,n)=>Math.sqrt(Math.max(0,1-Math.pow(Math.abs(2*u-1),n)));
const bend=(v,p)=>Math.sign(v)*Math.pow(Math.abs(v),p);

// One closed, smoothly shaded body from a profile function: u runs along it,
// v runs around it. Every solid thing here is made this way.
// — Claude Opus 5.6
function loft(nu,nv,shape){
  const row=nv+1,count=(nu+1)*row,position=new Float32Array(count*3),uv=new Float32Array(count*2),index=[],p=[0,0,0];
  for(let i=0,n=0;i<=nu;i++)for(let j=0;j<=nv;j++,n++){
    shape(i/nu,j/nv,p);position.set(p,n*3);uv[n*2]=i/nu;uv[n*2+1]=j/nv;
  }
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*row+j,b=a+row;index.push(a,b,a+1,b,b+1,a+1);}
  let volume=0;
  for(let n=0;n<index.length;n+=3){
    const a=index[n]*3,b=index[n+1]*3,c=index[n+2]*3,q=position;
    volume+=q[a]*(q[b+1]*q[c+2]-q[b+2]*q[c+1])+q[a+1]*(q[b+2]*q[c]-q[b]*q[c+2])+q[a+2]*(q[b]*q[c+1]-q[b+1]*q[c]);
  }
  if(volume<0)for(let n=0;n<index.length;n+=3){const b=index[n+1];index[n+1]=index[n+2];index[n+2]=b;}
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(position,3));
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normal=geometry.attributes.normal.array;
  for(let i=0;i<=nu;i++){
    const a=i*row*3,b=(i*row+nv)*3;
    const x=normal[a]+normal[b],y=normal[a+1]+normal[b+1],z=normal[a+2]+normal[b+2],l=Math.hypot(x,y,z)||1;
    normal[a]=normal[b]=x/l;normal[a+1]=normal[b+1]=y/l;normal[a+2]=normal[b+2]=z/l;
  }
  return geometry;
}

function join(parts){
  let count=0;const index=[];
  for(const g of parts)count+=g.attributes.position.count;
  const out=new T.BufferGeometry(),sizes={position:3,normal:3,uv:2};
  const data={position:new Float32Array(count*3),normal:new Float32Array(count*3),uv:new Float32Array(count*2)};
  let base=0;
  for(const g of parts){
    for(const name in sizes)data[name].set(g.attributes[name].array,base*sizes[name]);
    for(const i of g.index.array)index.push(i+base);
    base+=g.attributes.position.count;
    g.dispose();
  }
  for(const name in sizes)out.setAttribute(name,new T.BufferAttribute(data[name],sizes[name]));
  out.setIndex(index);
  return out;
}

// A great overlapping plate of the rim. Its fin rakes back, so a single one
// above the sand is easily taken for rock. — Claude Opus 5.6
function plateShape(u,v,p){
  const a=v*TAU,c=Math.cos(a),s=Math.sin(a),w=ends(u,10);
  const swell=.80+.28*Math.sin(Math.PI*Math.pow(u,1.35)),lip=smooth(.78,.93,u);
  const fin=bell(wrap(a-HALF)/.17)*smooth(.08,.7,u)*(1-smooth(.9,1,u))*.17;
  const y=(s>0?.105*swell*Math.pow(s,.85)+.018*lip:-.07*swell*Math.pow(-s,.8))+fin;
  const turn=((u-.5)*.43+fin*.55)/RIM,rad=RIM+y*w;
  p[0]=rad*Math.sin(turn);p[1]=rad*Math.cos(turn)-RIM;p[2]=.185*(swell+.1*lip)*bend(c,.72)*w;
}

// Curved ribs sweep from the rim to the hub like the walls of a nautilus.
// — Claude Opus 5.6
function ribLine(s,p){
  const r=RIM-.05-(RIM-.22)*s,turn=-.95*Math.pow(s,1.3);
  p[0]=r*Math.sin(turn);p[1]=r*Math.cos(turn)-RIM+.05;
}
function ribShape(){
  const a=[0,0],b=[0,0],c=[0,0];
  return (u,v,p)=>{
    ribLine(u,c);ribLine(Math.max(0,u-.01),a);ribLine(Math.min(1,u+.01),b);
    let tx=b[0]-a[0],ty=b[1]-a[1];const l=Math.hypot(tx,ty)||1;tx/=l;ty/=l;
    const e=ends(u,14),wide=(.105*Math.pow(1-u,.8)+.02)*e,thick=(.034*(1-u)+.012+.02*bell(u/.1))*e;
    const s=Math.sin(v*TAU)*thick;
    p[0]=c[0]-ty*s;p[1]=c[1]+tx*s;p[2]=Math.cos(v*TAU)*wide;
  };
}
function shaftShape(u,v,p){
  const r=(.020+.016*(bell(u/.12)+bell((1-u)/.12)))*ends(u,12);
  p[0]=Math.sin(v*TAU)*r;p[1]=u*ARM;p[2]=Math.cos(v*TAU)*r*1.25;
}
function paddleShape(u,v,p){
  const wide=(.018+.088*Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(u,1.6))),.9))*ends(u,18);
  const c=Math.cos(v*TAU),x=Math.sin(v*TAU)*.014*ends(u,18)+.05*Math.sin(Math.PI*u)-.03*c*c*wide/.1,z=wide*c;
  const cs=Math.cos(.62),sn=Math.sin(.62);
  p[0]=x*cs+z*sn;p[1]=u*PADDLE;p[2]=z*cs-x*sn;
}
function hubGeometry(){
  const parts=[loft(26,8,(u,v,p)=>{
    const t=.34+u*(TAU-.68),r=.17+Math.cos(v*TAU)*.026*ends(u,16);
    p[0]=Math.cos(t)*r;p[1]=Math.sin(t)*r;p[2]=Math.sin(v*TAU)*.042*ends(u,16);
  })];
  for(let k=0;k<3;k++){
    const t=k*TAU/3+.9;
    parts.push(loft(7,5,(u,v,p)=>{
      const r=.165*(1-u*.62),w=.014*(1.15-u*.6)*ends(u,12),out=.055*Math.sin(u*Math.PI)+.05*u;
      const s=Math.sin(v*TAU)*w;
      p[0]=Math.cos(t+u*.7)*r-Math.sin(t)*s;p[1]=Math.sin(t+u*.7)*r+Math.cos(t)*s;p[2]=out+Math.cos(v*TAU)*w;
    }));
  }
  return join(parts);
}
const seedRadius=t=>.058*Math.pow(Math.max(0,Math.sin(Math.PI*t)),.72)*(1.18-.72*t);
function seedRibs(){
  const parts=[];
  for(let k=0;k<6;k++){
    const t=k*TAU/6;
    parts.push(loft(10,5,(u,v,p)=>{
      const r=seedRadius(.02+u*.96)*1.05+.003+Math.sin(v*TAU)*.005,s=Math.cos(v*TAU)*.0075*ends(u,8);
      p[0]=Math.cos(t)*r-Math.sin(t)*s;p[1]=(u-.5)*.186;p[2]=Math.sin(t)*r+Math.cos(t)*s;
    }));
  }
  return join(parts);
}
// The young are the same idea made small: a beaded open ring that rolls.
// — Claude Opus 5.6
function youngShape(u,v,p){
  const t=.36+u*(TAU-.72),bead=.5+.5*Math.pow(Math.abs(Math.sin(u*9*Math.PI)),.6),e=ends(u,16);
  const a=v*TAU,s=Math.sin(a),size=.25*bead*(.72+.4*u)*e;
  const r=.76+s*size*.8+(s>.99?.16*bead*bead*e:0);
  p[0]=Math.cos(t)*r;p[1]=Math.sin(t)*r;p[2]=Math.cos(a)*size*1.1;
}
function swimmerShape(u,v,p){
  const body=.036*Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(u,.75))),.7);
  const wide=body+.085*bell((u-.36)/.10)*smooth(0,.12,u)+.045*bell((u-.93)/.05)*(u<1?1:0);
  p[0]=(.5-u)*.36-.05*Math.abs(Math.cos(v*TAU))*bell((u-.36)/.12);
  p[1]=Math.sin(v*TAU)*(body*.85+.002);p[2]=Math.cos(v*TAU)*wide;
}

// ---- The exhibit ------------------------------------------------------------

export function create({scene,random,glow,zonePlay=true}){
  scene.background=new T.Color('#f0c39c');
  const world=new T.Group();
  world.position.y=GROUND;world.rotation.x=LEAN;scene.add(world);world.updateMatrixWorld(true);
  const toWorld=world.matrixWorld.clone(),toLocal=toWorld.clone().invert();

  const eye=new T.Vector3(0,0,8).applyMatrix4(toLocal);
  const shared={
    uTime:{value:0},uEye:{value:eye},uSunA:{value:SUN_A.clone()},uSunB:{value:SUN_B.clone()},
    uSeenA:{value:new T.Vector3(-2.55,1.52,-8).transformDirection(toLocal)},
    uSeenB:{value:new T.Vector3(2.42,1.06,-8).transformDirection(toLocal)}
  };
  function shader(vertexShader,fragmentShader,uniforms={},options={}){
    return new T.ShaderMaterial({uniforms:{...shared,...uniforms},vertexShader,fragmentShader,...options});
  }
  function place(object,order=0){object.frustumCulled=false;object.renderOrder=order;world.add(object);return object;}

  const dome=place(new T.Mesh(new T.SphereGeometry(52,40,24),
    shader(SKY_VERT,SKY_FRAG,{},{side:T.BackSide,depthWrite:false,depthTest:false})),-10);

  // ---- Sand: state ----------------------------------------------------------

  // sand is the only store of material. It moves between cells, grains in
  // flight and "aloft", which is dust the wind has yet to put down. The three
  // always add up to the same total. — Claude Opus 5.6
  const sand=new Float64Array(CELLS),bed=new Float32Array(CELLS),home=new Float32Array(CELLS);
  const surf=new Float32Array(CELLS),skin=new Float32Array(CELLS),depth=new Float32Array(CELLS);
  const cap=new Float32Array(CELLS).fill(OPEN),solid=new Float32Array(CELLS),repose=new Float32Array(CELLS);
  const agit=new Float32Array(CELLS),flow=new Float32Array(CELLS),fresh=new Float32Array(CELLS);
  let aloft=0,quiet=0,bury=0,tick=0;

  // The machine is a floor with sand below it as well as above. A cell fills to
  // the underside first (cap), then anything more has to lie on top of the
  // solid part. That lets the machine sink into a dune or climb out of one
  // without creating or losing a grain. — Claude Opus 5.6
  function level(k){const s=sand[k];return bed[k]+s+(solid[k]>0&&s>cap[k]+1e-5?solid[k]:0);}

  function settlePair(a,b,run,rate,limit){
    let from=a,to=b,diff=surf[a]-surf[b];
    if(diff<0){from=b;to=a;diff=-diff;}
    const hold=repose[from]*run;let q=0;
    if(diff>hold){
      let room=OPEN,up=surf[to];
      if(solid[to]>0){const left=cap[to]-sand[to];if(left>1e-5)room=left;else up=bed[to]+sand[to]+solid[to];}
      const spare=surf[from]-up-hold;
      if(spare<=0)return;
      q=Math.min(spare*rate,limit,room);
    }else if(diff>.0005&&fresh[from]>.35&&solid[from]===0&&solid[to]===0)q=diff*.006;
    if(q<=0)return;
    const over=sand[from]-cap[from],can=solid[from]>0&&over>1e-5?over:sand[from];
    if(q>can)q=can;
    sand[from]-=q;sand[to]+=q;surf[from]=level(from);surf[to]=level(to);
    if(q>.0012){
      const f=q*16,g=Math.min(1,q*110);
      flow[from]=Math.min(1,flow[from]+f);flow[to]=Math.min(1,flow[to]+f);
      if(fresh[from]<g)fresh[from]=g;
      if(fresh[to]<g)fresh[to]=g;
    }
  }
  // Alternate the sweep direction so that slides have no favourite side.
  // — Claude Opus 5.6
  let sweep=0;
  function slidePass(rate,limit){
    const flip=sweep++;
    for(let r=EDGE;r<NZ-EDGE;r++){
      const j=flip&1?NZ-1-r:r;
      for(let c=EDGE;c<NX-EDGE;c++){
        const i=flip&2?NX-1-c:c,a=j*NX+i,right=i+1<NX-EDGE;
        if(right)settlePair(a,a+1,CELL,rate,limit);
        if(j+1<NZ-EDGE){
          settlePair(a,a+NX,CELL,rate,limit);
          if(right)settlePair(a,a+NX+1,DIAG,rate*.7,limit);
          if(i>EDGE)settlePair(a,a+NX-1,DIAG,rate*.7,limit);
        }
      }
    }
  }

  for(let j=0,k=0;j<NZ;j++)for(let i=0;i<NX;i++,k++){
    const x=X0+i*CELL,z=Z0+j*CELL,h=duneHeight(x,z);
    bed[k]=-.16+.05*Math.sin(x*1.3+z*.7)+.03*Math.sin(z*2.1-x);
    sand[k]=h-bed[k];surf[k]=h;repose[k]=.62;
  }
  for(let n=0;n<70;n++)slidePass(.24,1);
  home.set(surf);skin.set(surf);flow.fill(0);fresh.fill(0);

  function sample(field,x,z){
    const fx=(x-X0)/CELL,fz=(z-Z0)/CELL;
    if(fx<0||fz<0||fx>=NX-1||fz>=NZ-1)return duneHeight(x,z);
    const i=fx|0,j=fz|0,u=fx-i,v=fz-j,k=j*NX+i;
    return (field[k]*(1-u)+field[k+1]*u)*(1-v)+(field[k+NX]*(1-u)+field[k+NX+1]*u)*v;
  }
  const surfaceAt=(x,z)=>sample(skin,x,z);
  function cellOf(x,z){
    return clamp(Math.round((z-Z0)/CELL),TOOL,NZ-1-TOOL)*NX+clamp(Math.round((x-X0)/CELL),TOOL,NX-1-TOOL);
  }

  function take(k,want){
    const s=sand[k],can=solid[k]>0&&s>=cap[k]-1e-6?Math.max(0,s-cap[k]):s,q=want<can?want:can;
    if(q<=0)return 0;
    sand[k]=s-q;surf[k]=level(k);return q;
  }
  function give(k,q){sand[k]+=q;surf[k]=level(k);}
  const kernel=new Float32Array(25);
  function giveAt(x,z,m){
    const fi=(x-X0)/CELL,fj=(z-Z0)/CELL;
    if(!(fi>=TOOL&&fj>=TOOL&&fi<=NX-1-TOOL&&fj<=NZ-1-TOOL)){aloft+=m;return;}
    const ci=Math.round(fi),cj=Math.round(fj);let sum=0,n=0;
    for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++,n++){
      const w=Math.max(0,1-((ci+di-fi)**2+(cj+dj-fj)**2)/6.2);sum+=kernel[n]=w*w;
    }
    n=0;
    for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++,n++)if(kernel[n]>0)give((cj+dj)*NX+ci+di,m*kernel[n]/sum);
  }
  function shake(x,z,r,amount){
    const ci=(x-X0)/CELL,cj=(z-Z0)/CELL,R=r/CELL;
    const i0=Math.max(EDGE,Math.ceil(ci-R)),i1=Math.min(NX-1-EDGE,Math.floor(ci+R));
    const j0=Math.max(EDGE,Math.ceil(cj-R)),j1=Math.min(NZ-1-EDGE,Math.floor(cj+R));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const w=amount*(1-((i-ci)**2+(j-cj)**2)/(R*R)),k=j*NX+i;
      if(w>agit[k])agit[k]=w;
    }
  }
  // Pushing down moves sand out to a raised lip: feet, thumps and burrows all
  // leave their marks this way. — Claude Opus 5.6
  function press(x,z,r,amount){
    const ci=(x-X0)/CELL,cj=(z-Z0)/CELL,R=r/CELL,far=R*1.8;let load=0,share=0;
    const i0=Math.max(TOOL,Math.ceil(ci-far)),i1=Math.min(NX-1-TOOL,Math.floor(ci+far));
    const j0=Math.max(TOOL,Math.ceil(cj-far)),j1=Math.min(NZ-1-TOOL,Math.floor(cj+far));
    for(let pass=0;pass<2;pass++){
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const d=Math.hypot(i-ci,j-cj)/R,k=j*NX+i;
        if(d<1){if(!pass){load+=take(k,amount*(1-d*d));fresh[k]=1;}}
        else{const w=1-Math.abs(d-1.35)/.45;if(w>0){if(pass)give(k,load*w/share);else share+=w;}}
      }
      if(load<=0)return;
      if(share<=0){aloft+=load;return;}
    }
  }

  // ---- Grains: every one in the air is carrying real sand -------------------

  const GRAINS=2400;
  const gx=new Float32Array(GRAINS),gy=new Float32Array(GRAINS),gz=new Float32Array(GRAINS);
  const gu=new Float32Array(GRAINS),gv=new Float32Array(GRAINS),gw=new Float32Array(GRAINS);
  const gm=new Float64Array(GRAINS),glife=new Float32Array(GRAINS),gsize=new Float32Array(GRAINS),gtint=new Float32Array(GRAINS);
  const gkind=new Uint8Array(GRAINS);let cursor=0;
  const quad=()=>{
    const g=new T.InstancedBufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3));
    g.setIndex([0,1,2,0,2,3]);return g;
  };
  const instanced=(g,name,count,size)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(count*size),size);
    a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);return a;
  };
  const grainShape=quad(),grainAt=instanced(grainShape,'aGrain',GRAINS,4),grainWay=instanced(grainShape,'aDrift',GRAINS,4);
  grainShape.instanceCount=1;
  place(new T.Mesh(grainShape,shader(GRAIN_VERT,GRAIN_FRAG,{},{transparent:true,depthWrite:false})),4);

  function toss(x,y,z,vx,vy,vz,m,kind=0){
    for(let n=0;n<48;n++){
      const i=cursor;cursor=(cursor+1)%GRAINS;
      if(glife[i]>0)continue;
      gx[i]=x;gy[i]=y;gz[i]=z;gu[i]=vx;gv[i]=vy;gw[i]=vz;gm[i]=m;glife[i]=kind?3.2:5;
      gsize[i]=.015+.016*random();gtint[i]=random();gkind[i]=kind;return;
    }
    giveAt(x+vx*.35,z+vz*.35,m);
  }

  const PUFFS=40,puffs=Array.from({length:PUFFS},()=>({x:0,y:-9,z:0,vx:0,vy:0,vz:0,size:.1,life:0,span:1,alpha:0,seed:random()}));
  const puffShape=quad(),puffAt=instanced(puffShape,'aPuff',PUFFS,4),puffFade=instanced(puffShape,'aFade',PUFFS,2);
  puffShape.instanceCount=PUFFS;
  place(new T.Mesh(puffShape,shader(PUFF_VERT,PUFF_FRAG,{},{transparent:true,depthWrite:false})),3);
  let puffNext=0;
  function puff(x,z,size,alpha,vx=0,vz=0,vy=.25){
    const p=puffs[puffNext];puffNext=(puffNext+1)%PUFFS;
    p.x=x;p.z=z;p.y=surfaceAt(x,z)+size*.35;p.vx=vx;p.vy=vy;p.vz=vz;p.size=size;p.alpha=alpha;p.span=p.life=1.3+random()*1.1;p.seed=random();
  }

  // ---- Sand: drawing --------------------------------------------------------

  const thumps=Array.from({length:6},()=>new T.Vector4(0,0,0,0));let thumpNext=0;
  const gust={value:new T.Vector4(0,0,0,.7)},gustWay={value:new T.Vector3(1,0,0)};
  const sandMaterial=shader(SAND_VERT,SAND_FRAG,{uThump:{value:thumps},uGust:gust,uGustWay:gustWay});

  // One continuous sheet: fine over the living grid, then stretching far past
  // every edge of the view, so there is no seam to hide. — Claude Opus 5.6
  const xs=[],zs=[],OUT_X=10,OUT_BACK=6,OUT_FRONT=8;
  for(let i=0;i<FX;i++)xs.push(X0+i*FINE);
  for(let n=0,step=.08;n<OUT_X;n++,step*=1.5){xs.unshift(xs[0]-step);xs.push(xs[xs.length-1]+step);}
  for(let j=0;j<FZ;j++)zs.push(Z0+j*FINE);
  for(let n=0,step=.12;n<OUT_BACK;n++,step*=1.55)zs.unshift(zs[0]-step);
  for(let n=0,step=.08;n<OUT_FRONT;n++,step*=1.55)zs.push(zs[zs.length-1]+step);
  const COLS=xs.length,ROWS=zs.length;
  function sheet(cols,rows,fill){
    const n=cols*rows,position=new Float32Array(n*3),shape=new Float32Array(n*4),light=new Uint8Array(n*4),index=new Uint32Array((cols-1)*(rows-1)*6);
    for(let k=0;k<n;k++){light[k*4]=light[k*4+1]=255;fill(k%cols,(k/cols)|0,k,position,shape);}
    for(let j=0,n6=0;j<rows-1;j++)for(let i=0;i<cols-1;i++,n6+=6){
      const a=j*cols+i;index.set([a,a+cols,a+1,a+1,a+cols,a+cols+1],n6);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(position,3));
    g.setAttribute('aSand',new T.BufferAttribute(shape,4));
    g.setAttribute('aLight',new T.BufferAttribute(light,4,true));
    g.setIndex(new T.BufferAttribute(index,1));
    return g;
  }
  const field=sheet(COLS,ROWS,(i,j,k,position,shape)=>{
    const x=xs[i],z=zs[j],inner=i>=OUT_X+3&&i<OUT_X+FX-3&&j>=OUT_BACK+3&&j<OUT_BACK+FZ-3;
    position[k*3]=x;position[k*3+2]=z;shape[k*4+3]=1;
    if(inner)return;
    shape[k*4]=duneHeight(x,z);
    shape[k*4+1]=(duneHeight(x+.04,z)-duneHeight(x-.04,z))/.08;
    shape[k*4+2]=(duneHeight(x,z+.04)-duneHeight(x,z-.04))/.08;
  });
  const fieldShape=field.attributes.aSand,fieldLight=field.attributes.aLight;
  fieldShape.setUsage(T.DynamicDrawUsage);fieldLight.setUsage(T.DynamicDrawUsage);
  place(new T.Mesh(field,sandMaterial));

  // Distant dunes each follow their own crest line, which keeps the crests
  // crisp however far away they are. — Claude Opus 5.6
  const RIDGES=[
    {z:-10,tall:1.0,sway:1.2,f:.33,ph:.6,front:4.2,back:3},
    {z:-15.5,tall:1.65,sway:1.6,f:.21,ph:2.4,front:5,back:4},
    {z:-22,tall:2.2,sway:2.2,f:.16,ph:4.4,front:6,back:5},
    {z:-30,tall:2.9,sway:2.6,f:.12,ph:1.3,front:8,back:6}
  ];
  const ridgeLine=(r,x)=>r.z+r.sway*Math.sin(r.f*x+r.ph)+.35*r.sway*Math.sin(2.3*r.f*x+r.ph*2.1);
  function ridgeHeight(r,x,z){
    const off=z-ridgeLine(r,x),t=off>0?off/r.front:-off/r.back;
    if(t>=1)return .02;
    return .02+r.tall*(.72+.3*Math.sin(r.f*.71*x+r.ph*1.7)+.12*Math.sin(r.f*2.9*x+r.ph))*Math.pow(1-t,1.4);
  }
  const PROFILE=[-1,-.55,-.2,-.05,0,.05,.16,.34,.6,1];
  for(const r of RIDGES){
    place(new T.Mesh(sheet(120,PROFILE.length,(i,j,k,position,shape)=>{
      const x=(i/119*2-1)*((8-r.z)*1.15+2),t=PROFILE[j],z=ridgeLine(r,x)+(t<0?t*r.back:t*r.front);
      // On the crest itself take the slope of the lit side, not an average.
      const zz=t===0?z+.12:z;
      position[k*3]=x;position[k*3+2]=z;shape[k*4]=ridgeHeight(r,x,z);shape[k*4+3]=1;
      shape[k*4+1]=(ridgeHeight(r,x+.1,zz)-ridgeHeight(r,x-.1,zz))/.2;
      shape[k*4+2]=(ridgeHeight(r,x,zz+.1)-ridgeHeight(r,x,zz-.1))/.2;
    }),sandMaterial));
  }
  place(new T.Mesh(sheet(9,5,(i,j,k,position,shape)=>{
    position[k*3]=(i/8*2-1)*62;position[k*3+2]=-48+j/4*42.2;shape[k*4+3]=1;
  }),sandMaterial));

  const MESA=[[1.75,0],[1.42,.16],[1.16,.36],[1.06,.40],[1.02,.66],[.95,.68],[.91,.97],[.84,1],[0,1.01]];
  const mesas=[[-19,-37,3.6,5.6],[-12.2,-42,2.5,7.2],[-3.5,-45,4.6,5.0],[5.2,-40,1.7,6.6],[13.5,-43,4.4,5.9],[24,-38,3.4,7.0]].map(([cx,cz,r,h],n)=>{
    const s=n*2.7+random()*3;
    return loft(MESA.length-1,36,(u,v,p)=>{
      const m=MESA[Math.round(u*(MESA.length-1))],a=v*TAU;
      const lobes=1+.12*Math.sin(a*3+s)+.07*Math.sin(a*5+s*2.3)+.045*Math.sin(a*11+s*4.1);
      p[0]=cx+Math.cos(a)*r*m[0]*lobes;p[1]=m[1]*h*(1+.05*Math.sin(a*2+s));p[2]=cz+Math.sin(a)*r*m[0]*lobes*.8;
    });
  });
  place(new T.Mesh(join(mesas),shader(ROCK_VERT,ROCK_FRAG)));

  // ---- The machine: parts ---------------------------------------------------

  function hull(geometry,count,part,fragment=HULL_FRAG){
    const state=instanced(geometry,'aState',count,4),lit=instanced(geometry,'aLit',count,2);
    lit.array.fill(1);
    const mesh=place(new T.InstancedMesh(geometry,shader(HULL_VERT,fragment,{uPart:{value:part}}),count));
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return {mesh,state,lit};
  }
  const setState=(part,i,charge,front,dust,seed)=>{const a=part.state.array,k=i*4;a[k]=charge;a[k+1]=front;a[k+2]=dust;a[k+3]=seed;};
  const setLit=(part,i,a,b)=>{part.lit.array[i*2]=a;part.lit.array[i*2+1]=b;};

  const ELDER_PLATES=9,ELDER_RIBS=2;
  const rim=hull(loft(14,20,plateShape),PLATES+ELDER_PLATES*2,0);
  const ribs=hull(loft(18,8,ribShape()),PLATES+1+ELDER_RIBS*2,1);
  const shafts=hull(loft(8,7,shaftShape),PLATES*2,2);
  const paddles=hull(loft(12,8,paddleShape),PLATES*2,3);
  const hub=hull(hubGeometry(),1,2);
  const seedCore=hull(loft(12,14,(u,v,p)=>{
    const r=seedRadius(u);p[0]=Math.cos(v*TAU)*r;p[1]=(u-.5)*.18;p[2]=Math.sin(v*TAU)*r;
  }),1,6,SEED_FRAG);
  const seedCage=hull(seedRibs(),1,6);
  setState(hub,0,0,-1,.2,7);
  const halo=glow('#ffb347',.42,.3);halo.renderOrder=5;world.add(halo);

  const m4=new T.Matrix4(),m5=new T.Matrix4(),ringM=new T.Matrix4(),hubM=new T.Matrix4();
  const euler=new T.Euler(),turnQ=new T.Quaternion(),spot=new T.Vector3(),size3=new T.Vector3(1,1,1);

  // Two far larger wheels wait on the horizon, and one great broken rib leans
  // into the near corner. They answer once the machine has stood in the light,
  // and they stay awake afterwards. — Claude Opus 5.6
  const elders=[{x:4.9,y:.45,z:-12.2,yaw:.55,tilt:.16,scale:1.9,charge:0},{x:-8.2,y:.25,z:-25.6,yaw:-.4,tilt:-.1,scale:3.6,charge:0}];
  elders.forEach((elder,e)=>{
    euler.set(elder.tilt,elder.yaw,0,'YXZ');
    ringM.compose(spot.set(elder.x,elder.y,elder.z),turnQ.setFromEuler(euler),size3.setScalar(elder.scale));
    for(let k=0;k<ELDER_PLATES;k++){
      const t=.16+k*STEP*.98,i=PLATES+e*ELDER_PLATES+k;
      m4.makeRotationZ(t-HALF).setPosition(Math.cos(t)*RIM,Math.sin(t)*RIM,0);
      if(e===0&&k===6)m4.makeRotationZ(t-HALF+.35).setPosition(Math.cos(t)*RIM*.93,Math.sin(t)*RIM*.90,.05);
      m5.multiplyMatrices(ringM,m4);rim.mesh.setMatrixAt(i,m5);
      if(k%4===1){
        m4.makeRotationZ(t-HALF).setPosition(Math.cos(t)*(RIM-.05),Math.sin(t)*(RIM-.05),0);
        m5.multiplyMatrices(ringM,m4);ribs.mesh.setMatrixAt(PLATES+1+e*ELDER_RIBS+(k>>2),m5);
        setState(ribs,PLATES+1+e*ELDER_RIBS+(k>>2),0,-1,.85,k);
      }
    }
  });
  euler.set(.10,Math.PI+.45,Math.PI-.10,'YXZ');
  m4.compose(spot.set(-1.82,-.35,3.5),turnQ.setFromEuler(euler),size3.setScalar(2.8));
  ribs.mesh.setMatrixAt(PLATES,m4);setState(ribs,PLATES,0,-1,.7,4);
  size3.setScalar(1);

  const SITES=[-1.2,1.4,-1.5,1.15].map(x=>({x,z:crestLine(x)+.66}));
  const machine={
    mode:REST,t:0,site:0,x:SITES[0].x,y:0,z:SITES[0].z,yaw:0,tilt:LIE,roll:0,gap:-.35,stand:0,open:0,iris:0,flex:0,
    couple:1,armed:true,rest:3,work:0,clear:0,lean:0,leanV:0,startle:0,ground:0,far:0,len:1,sign:1,crossings:0,
    walkYaw:0,proud:0,fromX:0,fromZ:0,fromYaw:0,furrow:0,hx:0,hy:0,hz:0
  };
  // Leave the rim just under the dune so the diggers get a chance to
  // uncover it before the wheel starts its walk. — GPT-6.3 Astra
  const lieY=s=>sample(home,s.x,s.z-.79)-(zonePlay?.78:.64);
  machine.y=lieY(SITES[0]);

  const plateM=Array.from({length:PLATES},()=>new T.Matrix4()),angle=new Float32Array(PLATES);
  const charge=new Float32Array(PLATES),dust=new Float32Array(PLATES).fill(1),flash=new Float32Array(PLATES),due=new Float32Array(PLATES);
  const litA=new Float32Array(PLATES).fill(1),litB=new Float32Array(PLATES).fill(1);
  const oar=new Float32Array(PLATES*2),planted=new Uint8Array(PLATES*2);
  const RIB_AT=[.12,.32,.52,.72,.92].map(s=>{const p=[0,0];ribLine(s,p);return p;});

  // Points along every solid part, reused for the floor the sand rests on, for
  // finding what is uncovered, and for both cast shadows. — Claude Opus 5.6
  const POINTS=460,pts=new Float32Array(POINTS*4),SOLIDS=PLATES*9+1;let count=0;
  function point(x,y,z,r){if(count<POINTS){const k=count++*4;pts[k]=x;pts[k+1]=y;pts[k+2]=z;pts[k+3]=r;}}
  const pointIn=(e,x,y,z,r)=>point(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14],r);

  function limb(mesh,i,ox,oy,oz,dx,dy,dz,e){
    let zx=e[8],zy=e[9],zz=e[10];const s=zx*dx+zy*dy+zz*dz;
    zx-=dx*s;zy-=dy*s;zz-=dz*s;const l=Math.hypot(zx,zy,zz)||1;zx/=l;zy/=l;zz/=l;
    m4.set(dy*zz-dz*zy,dx,zx,ox,dz*zx-dx*zz,dy,zy,oy,dx*zy-dy*zx,dz,zz,oz,0,0,0,1);
    mesh.setMatrixAt(i,m4);
  }

  function poseMachine(dt,time){
    const m=machine;count=0;
    euler.set(m.tilt+m.lean,m.yaw,0,'YXZ');
    ringM.compose(spot.set(m.x,m.y,m.z),turnQ.setFromEuler(euler),size3);
    const radius=mix(REST_R,WALK_R,m.stand);
    for(let k=0;k<PLATES;k++){
      const t=m.gap+GAP+(k+.5)*STEP+m.roll,grow=.80+.34*k/(PLATES-1);
      const perk=(1-m.stand)*.10*bell(wrap(t-HALF)/.34);
      const rad=radius+perk+m.flex*.7*Math.sin(time*4.1-k*1.1),sway=perk*.6+m.flex*Math.sin(time*3.3+k*.85);
      angle[k]=t;
      m4.makeRotationZ(t-HALF).setPosition(Math.cos(t)*rad,Math.sin(t)*rad,sway);
      plateM[k].multiplyMatrices(ringM,m4);
      m4.makeScale(grow,grow,grow);m5.multiplyMatrices(plateM[k],m4);rim.mesh.setMatrixAt(k,m5);
      const e=plateM[k].elements;
      for(let n=0;n<4;n++){const x=(n-1.5)*.1*grow;pointIn(e,x,.02-x*x*.5,0,.15*grow);}
    }
    for(let k=0;k<PLATES;k++){
      // Three ribs always hold the hub. The others open around it like an iris.
      const hold=k%5===2,swing=hold?0:-.78*m.iris;
      m4.makeRotationZ(swing).setPosition(0,-.05,0);m5.multiplyMatrices(plateM[k],m4);ribs.mesh.setMatrixAt(k,m5);
      const e=m5.elements;
      for(let n=0;n<5;n++)pointIn(e,RIB_AT[n][0],RIB_AT[n][1],0,.095-.012*n);
    }
    m4.makeRotationZ(m.roll+m.gap);hubM.multiplyMatrices(ringM,m4);
    hub.mesh.setMatrixAt(0,hubM);seedCore.mesh.setMatrixAt(0,hubM);seedCage.mesh.setMatrixAt(0,hubM);
    m.hx=m.x;m.hy=m.y;m.hz=m.z;halo.position.set(m.x,m.y,m.z);
    point(m.x,m.y,m.z,.15);

    for(let i=0;i<PLATES*2;i++){
      const k=i>>1,side=i&1?1:-1,e=plateM[k].elements,grow=.80+.34*k/(PLATES-1),oz=side*.155*grow;
      const hx=e[4]*.02+e[8]*oz+e[12],hy=e[5]*.02+e[9]*oz+e[13],hz=e[6]*.02+e[10]*oz+e[14];
      const down=Math.abs(wrap(angle[k]+HALF)),win=(1-smooth(.62,1.0,down))*smooth(.25,.9,m.stand);
      const flare=m.startle*.75*smooth(.5,1,m.stand)*(1-win);
      oar[i]+=(Math.max(win,m.open*.94,flare)-oar[i])*(1-Math.exp(-dt*7));
      // The lowest oars look for the real sand, so the wheel stands on uneven
      // ground and its feet meet the slope. — Claude Opus 5.6
      let reach=.8;
      if(win>.01&&e[5]<-.2){
        let g=.42;
        for(let n=0;n<2;n++)g=clamp((surfaceAt(hx+e[4]*g,hz+e[6]*g)-.035-hy)/e[5],.16,.93);
        reach=mix(.8,g,win);
      }
      const o=oar[i];
      const hip=Math.acos(clamp((ARM*ARM+reach*reach-PADDLE*PADDLE)/(2*ARM*reach),-1,1));
      const knee=Math.acos(clamp((PADDLE*PADDLE+reach*reach-ARM*ARM)/(2*PADDLE*reach),-1,1));
      const a1=mix(1.5,hip,o),a2=mix(-1.46,-knee,o),splay=side*(.05+.2*o);
      let sx=Math.sin(a1),cy=Math.cos(a1),l=1/Math.hypot(1,splay);
      let dx=(e[0]*sx+e[4]*cy+e[8]*splay)*l,dy=(e[1]*sx+e[5]*cy+e[9]*splay)*l,dz=(e[2]*sx+e[6]*cy+e[10]*splay)*l;
      limb(shafts.mesh,i,hx,hy,hz,dx,dy,dz,e);
      for(let n=0;n<3;n++){const s=ARM*(.2+.3*n);point(hx+dx*s,hy+dy*s,hz+dz*s,.06);}
      const kx=hx+dx*ARM,ky=hy+dy*ARM,kz=hz+dz*ARM;
      sx=Math.sin(a2);cy=Math.cos(a2);
      dx=(e[0]*sx+e[4]*cy+e[8]*splay)*l;dy=(e[1]*sx+e[5]*cy+e[9]*splay)*l;dz=(e[2]*sx+e[6]*cy+e[10]*splay)*l;
      limb(paddles.mesh,i,kx,ky,kz,dx,dy,dz,e);
      for(let n=0;n<6;n++){const s=PADDLE*(.1+.17*n);point(kx+dx*s,ky+dy*s,kz+dz*s,n>1&&n<5?.08:.055);}
      const tx=kx+dx*PADDLE,tz=kz+dz*PADDLE;
      if(m.mode===WALK&&win>.72&&!planted[i]){
        planted[i]=1;press(tx,tz,.19,.17);shake(tx,tz,.42,.55);scatter(tx,tz,3,.7);
        if(random()<.5)puff(tx,tz,.16,.20,(random()-.5)*.3,.1);
      }else if(win<.3)planted[i]=0;
    }
  }

  // Lift a little sand from here and let it fall. — Claude Opus 5.6
  function scatter(x,z,n,power){
    for(let i=0;i<n;i++){
      const a=random()*TAU,r=random()*.12,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r,m=take(cellOf(px,pz),.004);
      if(m>0)toss(px,surfaceAt(px,pz)+.02,pz,Math.cos(a)*.5*power,(.7+random()*.9)*power,Math.sin(a)*.5*power,m);
    }
  }

  // ---- The machine as a floor -----------------------------------------------

  const seat=new Int32Array(CELLS),marked=new Uint8Array(CELLS),lowAt=new Float32Array(CELLS),topAt=new Float32Array(CELLS);
  let seated=0;
  function seatMachine(){
    for(let n=0;n<seated;n++){const k=seat[n];cap[k]=OPEN;solid[k]=0;marked[k]=0;}
    seated=0;
    if(machine.couple>.01){
      for(let n=0;n<SOLIDS;n++){
        const x=pts[n*4],y=pts[n*4+1],z=pts[n*4+2],r=Math.max(.075,pts[n*4+3]);
        const ci=(x-X0)/CELL,cj=(z-Z0)/CELL,R=r/CELL;
        const i0=Math.max(TOOL,Math.ceil(ci-R)),i1=Math.min(NX-1-TOOL,Math.floor(ci+R));
        const j0=Math.max(TOOL,Math.ceil(cj-R)),j1=Math.min(NZ-1-TOOL,Math.floor(cj+R));
        for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
          const d=((i-ci)**2+(j-cj)**2)/(R*R);if(d>1)continue;
          const k=j*NX+i,h=pts[n*4+3]*Math.sqrt(1-d);
          if(!marked[k]){marked[k]=1;seat[seated++]=k;lowAt[k]=y-h;topAt[k]=y+h;}
          else{if(y-h<lowAt[k])lowAt[k]=y-h;if(y+h>topAt[k])topAt[k]=y+h;}
        }
      }
      for(let n=0;n<seated;n++){
        const k=seat[n],low=Math.max(lowAt[k],bed[k]+.02);
        cap[k]=low-bed[k];solid[k]=clamp(topAt[k]-low,.02,.46)*machine.couple;
      }
    }
    for(let k=0;k<CELLS;k++)surf[k]=level(k);
  }
  // Start with the dune already drawn over it, exactly as deep as it looks.
  // — Claude Opus 5.6
  poseMachine(0,0);seatMachine();
  for(let n=0;n<seated;n++){
    const k=seat[n],over=home[k]-(bed[k]+cap[k]+solid[k]);
    sand[k]=over>0?cap[k]+over:Math.min(cap[k],home[k]-bed[k]);surf[k]=level(k);
  }

  // ---- Light and shadow on the sand -----------------------------------------

  const horizonA=new Float32Array(CELLS),horizonB=new Float32Array(CELLS),dayA=new Float32Array(CELLS).fill(1),dayB=new Float32Array(CELLS).fill(1);
  const maskA=new Float32Array(FX*FZ),maskB=new Float32Array(FX*FZ);
  const skewA=Math.abs(SUN_A.z/SUN_A.x),dropA=Math.abs(SUN_A.y/SUN_A.x)*CELL;
  const skewB=Math.abs(SUN_B.z/SUN_B.x),dropB=Math.abs(SUN_B.y/SUN_B.x)*CELL;
  // Walk away from each sun once, carrying the height of its shadow. The whole
  // desert is shadowed twice for about the cost of drawing it once.
  // — Claude Opus 5.6
  function sweepSun(horizon,day,first,step,skew,drop){
    for(let j=0;j<NZ;j++){horizon[j*NX+first]=-9;day[j*NX+first]=1;}
    for(let n=1,i=first+step;n<NX;n++,i+=step)for(let j=0;j<NZ;j++){
      const k=j*NX+i,a=k-step,b=j>0?a-NX:a;
      const s=Math.max(horizon[a],skin[a])*(1-skew)+Math.max(horizon[b],skin[b])*skew-drop;
      horizon[k]=s;day[k]=clamp((skin[k]-s)/(drop*.6),0,1);
    }
  }
  function throwShadow(x,y,z,r,sun,reach,mask){
    let t=0,px=x,pz=z,gap=y-surfaceAt(x,z);
    if(gap<-r*.6)return;
    for(let n=0;n<9&&gap>.02;n++){
      t+=gap*reach;px=x-sun.x*t;pz=z-sun.z*t;gap=y-sun.y*t-surfaceAt(px,pz);
      if(t>9)return;
    }
    const softness=r+t*.012,dark=clamp(1.15*r/softness,.35,1),R=Math.max(1.5,softness*1.3/FINE);
    const ci=(px-X0)/FINE,cj=(pz-Z0)/FINE;
    const i0=Math.max(0,Math.ceil(ci-R)),i1=Math.min(FX-1,Math.floor(ci+R)),j0=Math.max(0,Math.ceil(cj-R)),j1=Math.min(FZ-1,Math.floor(cj+R));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const d=Math.hypot(i-ci,j-cj)/R;if(d>=1)continue;
      const v=1-dark*(1-smooth(.45,1,d)),k=j*FX+i;if(mask[k]>v)mask[k]=v;
    }
  }
  const reachOf=s=>1/(s.y+.65*Math.hypot(s.x,s.z)),reachA=reachOf(SUN_A),reachB=reachOf(SUN_B);
  const litAt=(horizon,x,y,z)=>clamp((y-horizon[cellOf(x,z)])*7+.5,0,1);

  const lift=new Float32Array(NX*FZ),fineH=new Float32Array(FX*FZ);
  function drawSand(){
    for(let r=0;r<FZ;r++){
      const j=r>>1,b=j*NX,a=Math.max(0,j-1)*NX,c=Math.min(NZ-1,j+1)*NX,d=Math.min(NZ-1,j+2)*NX,o=r*NX;
      if(r&1)for(let i=0;i<NX;i++)lift[o+i]=(skin[a+i]+23*(skin[b+i]+skin[c+i])+skin[d+i])/48;
      else for(let i=0;i<NX;i++)lift[o+i]=(skin[a+i]+4*skin[b+i]+skin[c+i])/6;
    }
    for(let r=0;r<FZ;r++){
      const o=r*NX,f=r*FX;
      for(let i=0;i<NX;i++){
        const a=lift[o+(i>0?i-1:0)],b=lift[o+i],c=lift[o+(i<NX-1?i+1:i)];
        fineH[f+i*2]=(a+4*b+c)/6;
        if(i<NX-1)fineH[f+i*2+1]=(a+23*(b+c)+lift[o+(i<NX-2?i+2:NX-1)])/48;
      }
    }
    maskA.fill(1);maskB.fill(1);
    for(let n=0;n<count;n++){
      const k=n*4;
      throwShadow(pts[k],pts[k+1],pts[k+2],pts[k+3],SUN_A,reachA,maskA);
      throwShadow(pts[k],pts[k+1],pts[k+2],pts[k+3],SUN_B,reachB,maskB);
    }
    const S=fieldShape.array,L=fieldLight.array,inv=1/(2*FINE);
    for(let r=3;r<FZ-3;r++){
      const row=(r>>1)*NX,down=r&1?NX:0;
      for(let c=3;c<FX-3;c++){
        const f=r*FX+c,o=((r+OUT_BACK)*COLS+c+OUT_X)*4,k=row+(c>>1),side=c&1;
        const k1=k+side,k2=k+down,k3=k2+side;
        S[o]=fineH[f];S[o+1]=(fineH[f+1]-fineH[f-1])*inv;S[o+2]=(fineH[f+FX]-fineH[f-FX])*inv;
        S[o+3]=Math.min(1,(depth[k]+depth[k1]+depth[k2]+depth[k3])*.25);
        L[o]=(dayA[k]+dayA[k1]+dayA[k2]+dayA[k3])*63.75*maskA[f];
        L[o+1]=(dayB[k]+dayB[k1]+dayB[k2]+dayB[k3])*63.75*maskB[f];
        L[o+2]=(fresh[k]+fresh[k1]+fresh[k2]+fresh[k3])*63.75;
        L[o+3]=(flow[k]+flow[k1]+flow[k2]+flow[k3])*63.75;
      }
    }
    fieldShape.needsUpdate=true;fieldLight.needsUpdate=true;
  }

  // ---- The hand is the wind -------------------------------------------------

  const hand={x:0,y:0,z:0,px:0,pz:0,vx:0,vz:0,speed:0,ax:0,ay:0,hit:false,seen:false};
  const ray=new T.Vector3(),touch=new T.Vector3();
  function readHand(frame,dt){
    eye.copy(frame.camera.position).applyMatrix4(toLocal);
    ray.copy(frame.aim).applyMatrix4(toLocal).sub(eye).normalize();
    let t=3,last=3,best=1e9,bestT=9,hit=false;
    for(let n=0;n<130&&t<22;n++){
      const gap=eye.y+ray.y*t-surfaceAt(eye.x+ray.x*t,eye.z+ray.z*t);
      if(gap<0){hit=true;break;}
      if(gap<best){best=gap;bestT=t;}
      last=t;t+=Math.max(.05,gap*.42);
    }
    if(hit){
      let a=last,b=t;
      for(let n=0;n<7;n++){const c=(a+b)/2;if(eye.y+ray.y*c<surfaceAt(eye.x+ray.x*c,eye.z+ray.z*c))b=c;else a=c;}
      t=b;
    }else t=bestT;
    // Pointing at the sky or the far dunes moves the crest beneath instead. The
    // hidden side of the dune would swallow the reply. — Claude Opus 5.6
    let x=eye.x+ray.x*t,z=eye.z+ray.z*t;
    const beyond=!hit||z<crestLine(x)-.6;
    if(beyond){
      const reach=(crestLine(eye.x+ray.x*9)-eye.z)/Math.min(-.2,ray.z);
      x=eye.x+ray.x*reach;z=crestLine(x)+.1;
    }
    hand.px=hand.x;hand.pz=hand.z;
    hand.x=clamp(x,-5.2,5.2);hand.z=clamp(z,-3.4,2.25);
    hand.hit=!beyond&&t>3.05&&hand.x===x&&hand.z===z;
    hand.y=surfaceAt(hand.x,hand.z);
    // Take the wind from the movement on screen. The contact point can leap
    // from a crest to the far valley, and the wind should not leap with it.
    // — Claude Opus 5.6
    if(!hand.seen||frame.pressed){hand.px=hand.x;hand.pz=hand.z;hand.vx=hand.vz=0;hand.seen=true;}
    else if(dt>1e-4){
      const k=1-Math.exp(-dt*14),d=Math.max(dt,.008);
      hand.vx+=(clamp((frame.aim.x-hand.ax)/d,-12,12)-hand.vx)*k;
      hand.vz+=(clamp(-(frame.aim.y-hand.ay)*1.7/d,-12,12)-hand.vz)*k;
    }
    hand.ax=frame.aim.x;hand.ay=frame.aim.y;
    hand.speed=Math.hypot(hand.vx,hand.vz);
  }

  // Lift sand from one patch and send it downwind as grains. With crests set,
  // only the sharp edges give anything up. — Claude Opus 5.6
  function scour(x,z,r,power,wx,wz,speed,crests){
    const ci=(x-X0)/CELL,cj=(z-Z0)/CELL,R=r/CELL;let load=0;
    const i0=Math.max(TOOL,Math.ceil(ci-R)),i1=Math.min(NX-1-TOOL,Math.floor(ci+R));
    const j0=Math.max(TOOL,Math.ceil(cj-R)),j1=Math.min(NZ-1-TOOL,Math.floor(cj+R));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const d=1-((i-ci)**2+(j-cj)**2)/(R*R);if(d<=0)continue;
      const k=j*NX+i;let q=power*d*d;
      if(crests)q*=clamp((surf[k]-.25*(surf[k-3]+surf[k+3]+surf[k-3*NX]+surf[k+3*NX]))*14,0,1);
      q=take(k,q);load+=q;
      if(q>.0004)fresh[k]=Math.max(fresh[k],crests?.35:1);
    }
    if(load<1e-6){aloft+=load;return 0;}
    const n=Math.min(crests?5:22,Math.ceil(load/(crests?.004:.02)));
    for(let i=0;i<n;i++){
      const a=random()*TAU,s=Math.sqrt(random())*r*.85,px=x+Math.cos(a)*s,pz=z+Math.sin(a)*s;
      const go=(1.1+random()*1.9)*(.55+.18*Math.min(speed,5)),jitter=(random()-.5)*.7;
      toss(px,surfaceAt(px,pz)+.02,pz,wx*go-wz*jitter,(crests?.15:.45)+random()*(crests?.3:1.1),wz*go+wx*jitter,load/n);
    }
    return load;
  }

  const whirl={x:0,y:0,z:0,s:0},whirlUniform={value:new T.Vector4(0,0,0,0)};
  place(new T.Mesh(new T.CylinderGeometry(1,1,1,28,14,true),
    shader(WHIRL_VERT,WHIRL_FRAG,{uWhirl:whirlUniform},{transparent:true,depthWrite:false,side:T.DoubleSide})),3);

  function spin(dt){
    const w=whirl,R=.42/CELL,ci=(w.x-X0)/CELL,cj=(w.z-Z0)/CELL;let load=0;
    const i0=Math.max(TOOL,Math.ceil(ci-R)),i1=Math.min(NX-1-TOOL,Math.floor(ci+R));
    const j0=Math.max(TOOL,Math.ceil(cj-R)),j1=Math.min(NZ-1-TOOL,Math.floor(cj+R));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const d=1-((i-ci)**2+(j-cj)**2)/(R*R);if(d<=0)continue;
      const k=j*NX+i,q=take(k,1.05*dt*w.s*d);load+=q;if(q>0)fresh[k]=1;
    }
    if(load<=0)return;
    const n=clamp(Math.ceil(load/.02),1,14);
    for(let i=0;i<n;i++){
      const a=random()*TAU,s=.06+random()*.26,x=w.x+Math.cos(a)*s,z=w.z+Math.sin(a)*s;
      toss(x,surfaceAt(x,z)+.02,z,-Math.sin(a)*2,.5+random()*.6,Math.cos(a)*2,load/n,1);
    }
    shake(w.x,w.z,.75,.35*w.s);
  }

  // One thump, everywhere the same: faces near their limit let go, grains hop,
  // and anything buried nearby answers. — Claude Opus 5.6
  function thump(x,z,time){
    thumps[thumpNext].set(x,z,time,1);thumpNext=(thumpNext+1)%thumps.length;
    shake(x,z,1.35,.8);press(x,z,.26,.05);
    for(let n=0;n<26;n++){
      const a=random()*TAU,r=.08+random()*.85,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r,m=take(cellOf(px,pz),.005);
      if(m>0)toss(px,surfaceAt(px,pz)+.02,pz,Math.cos(a)*.25,(1.7-r)*(.6+random()*.7),Math.sin(a)*.25,m);
    }
    puff(x,z,.2,.26,0,.1);
    fleeFrom(x,z,1.5,1);
    for(const y of young)if(y.mode===0&&Math.hypot(y.x-x,y.z-z)<1.1)y.peek=1.1;
    // Tapping near the machine makes sand dance above each buried plate in turn.
    // It draws the hidden ring without a word. — Claude Opus 5.6
    const m=machine,d=Math.hypot(m.x-x,m.z-z);
    if(m.mode===REST&&(d<2.3||zonePlay)){
      let near=0,best=1e9;
      for(let k=0;k<PLATES;k++){const e=plateM[k].elements,q=Math.hypot(e[12]-x,e[14]-z);if(q<best){best=q;near=k;}}
      if(d<2.3)for(let k=0;k<PLATES;k++)due[k]=time+.12+Math.abs(k-near)*.075;
      if(zonePlay)callDigger(x,z,near,time);
    }else if(zonePlay&&(m.mode===BASK||m.mode===WALK)){
      // Once it stands, knock at either end of the parade to send a
      // travelling jump back along the line.
      const tailFirst=(x-m.x)*m.sign<0;
      for(const y of young){
        if(y.jumpAt!==null)continue;
        rouse(y);
        const ready=y.mode===1?.65-y.t:0;
        y.jumpAt=time+Math.max(0,ready)+(tailFirst?YOUNG-1-y.slot:y.slot)*.14;
      }
    }
    const q=closeness();if(m.stand>.6&&q<1.25)m.startle=1;
  }
  // How near the line of sight passes to the standing hub. — Claude Opus 5.6
  function closeness(){
    const x=machine.hx-eye.x,y=machine.hy-eye.y,z=machine.hz-eye.z,t=x*ray.x+y*ray.y+z*ray.z;
    return Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t));
  }

  function useHand(frame,dt){
    if(frame.pressed)thump(hand.x,hand.z,frame.time);
    const speed=hand.speed,moving=speed>.25,wx=moving?hand.vx/speed:gustWay.value.x,wz=moving?hand.vz/speed:gustWay.value.y;
    if(frame.down||frame.pressed||speed>.7)quiet=0;else quiet+=dt;
    const holding=frame.down&&!frame.pressed;
    let wind=0;
    if(holding&&moving){
      wind=Math.min(1,speed/2.2);
      const dx=hand.x-hand.px,dz=hand.z-hand.pz,n=clamp(Math.ceil(Math.hypot(dx,dz)/.22),1,8);
      const power=1.3*dt*Math.min(1.6,.25+speed*.35)*(1-.8*whirl.s)/n;
      for(let i=1;i<=n;i++)scour(hand.px+dx*i/n,hand.pz+dz*i/n,.62,power*(n>1?1.5:1),wx,wz,speed,false);
      shake(hand.x,hand.z,.7,.3*wind);
      if(random()<dt*9*wind)puff(hand.x+(random()-.5)*.5,hand.z+(random()-.5)*.4,.15+random()*.12,.17,wx*1.1,wz*1.1,.3);
      const m=machine;if(m.mode===REST&&Math.hypot(hand.x-m.x,hand.z-m.z)<1.5)m.work+=dt;
    }else if(!holding&&speed>.3){
      // An open hand is only a breeze. It frays the crests and nudges faces that
      // were already about to go. — Claude Opus 5.6
      wind=Math.min(.42,speed*.12);
      scour(hand.x,hand.z,.55,.06*dt*Math.min(speed,4),wx,wz,speed*.6,true);
      shake(hand.x,hand.z,.55,Math.min(.42,speed*.13));
    }
    const target=holding?smooth(.18,.75,frame.age)*(1-smooth(.6,1.9,speed)):0;
    whirl.s+=(target-whirl.s)*(1-Math.exp(-dt*(target>whirl.s?5:4)));
    if(target>.01||whirl.s<.05){const k=whirl.s<.05?1:1-Math.exp(-dt*9);whirl.x+=(hand.x-whirl.x)*k;whirl.z+=(hand.z-whirl.z)*k;}
    whirl.y=surfaceAt(whirl.x,whirl.z);
    if(target>.05&&whirl.s>.1){spin(dt);const m=machine;if(m.mode===REST&&Math.hypot(whirl.x-m.x,whirl.z-m.z)<1.4)m.work+=dt;}
    whirlUniform.value.set(whirl.x,whirl.y,whirl.z,whirl.s<.004?0:whirl.s);

    const g=gust.value;g.z+=(wind-g.z)*(1-Math.exp(-dt*(wind>g.z?16:3)));g.x=hand.x;g.y=hand.z;g.w=holding?.95:.7;
    if(moving){
      const w=gustWay.value,k=1-Math.exp(-dt*12);w.x+=(wx-w.x)*k;w.y+=(wz-w.y)*k;
      const l=Math.hypot(w.x,w.y);if(l<.05){w.x=wx;w.y=wz;}else{w.x/=l;w.y/=l;}
    }
    gustWay.value.z=(gustWay.value.z+dt*(1.6+Math.min(speed,6)*.5))%512;

    const q=closeness();
    if(machine.stand>.6&&q<1.25)machine.leanV-=hand.vz*(1-q/1.25)*dt*(holding?1.5:.45);
  }

  // ---- The wind mends the desert --------------------------------------------

  // Each row is visited every 1.2 seconds. High places lose a little, low places
  // gain it. After a quiet spell it works faster, and it works fastest over a
  // machine that has just lain down. — Claude Opus 5.6
  let mendRow=0,mendClock=0;
  function mend(dt){
    bury=Math.max(0,bury-dt);
    mendClock+=dt*NZ/1.2;
    const gain=1.2/mix(170,42,smooth(6,28,quiet)),m=machine;
    while(mendClock>=1){
      mendClock--;mendRow=(mendRow+1)%NZ;
      if(mendRow<TOOL||mendRow>=NZ-TOOL)continue;
      const z=Z0+mendRow*CELL;let need=0;
      for(let pass=0;pass<2;pass++){
        const scale=pass?Math.min(1,aloft/Math.max(need,1e-9)):0;
        if(pass&&need<=0)break;
        for(let i=TOOL;i<NX-TOOL;i++){
          const k=mendRow*NX+i,s=sand[k];let high;
          if(solid[k]>0&&s>=cap[k]-1e-5)high=s-cap[k]-Math.max(0,home[k]-bed[k]-cap[k]-solid[k]);
          else{high=surf[k]-home[k];if(solid[k]>0)high=Math.max(high,s-cap[k]);}
          const x=X0+i*CELL,near=bury>0&&m.mode===REST&&(x-m.x)**2+(z-m.z)**2<2.9;
          if(high>.004){if(!pass&&aloft<16)aloft+=take(k,Math.min(.03,high*(near?.10:gain)));}
          else if(high<-.004){
            const q=-high*(near?.17:gain);
            if(pass){const give1=Math.min(aloft,q*scale);if(give1>0){aloft-=give1;give(k,give1);}}else need+=q;
          }
        }
      }
    }
    // A few grains always leave the crest. — Claude Opus 5.6
    if(random()<dt*22){
      const x=(random()*2-1)*4.4,z=crestLine(x)+(random()-.4)*.3,q=take(cellOf(x,z),.0035);
      if(q>0)toss(x,surfaceAt(x,z)+.015,z,.8+random()*.7,.12+random()*.35,.25+random()*.4,q);
    }
  }

  // ---- What the machine does ------------------------------------------------

  const path={ax:0,az:0,bx:0,bz:0,cx:0,cz:0},way=[0,0,0,0];
  // Position and direction along the walk. Before the start it trails off
  // sideways, which gives the young somewhere to queue. — Claude Opus 5.6
  function along(p){
    const a=path;
    if(p<0){way[0]=a.ax+machine.sign*p*machine.len;way[1]=a.az+.25;way[2]=machine.sign;way[3]=0;return way;}
    const t=Math.min(1,p),s=1-t;
    way[0]=s*s*a.ax+2*s*t*a.bx+t*t*a.cx;way[1]=s*s*a.az+2*s*t*a.bz+t*t*a.cz;
    way[2]=2*s*(a.bx-a.ax)+2*t*(a.cx-a.bx);way[3]=2*s*(a.bz-a.az)+2*t*(a.cz-a.bz);
    return way;
  }
  const headingYaw=(dx,dz)=>machine.sign>0?Math.atan2(-dz,dx):Math.atan2(dz,-dx);
  function planWalk(){
    const m=machine,next=SITES[(m.site+1)%SITES.length];
    path.ax=m.x;path.az=m.z;path.cx=next.x;path.cz=next.z+.35;path.bx=(path.ax+path.cx)/2;path.bz=Math.max(path.az,path.cz)+1.05;
    m.sign=path.cx>path.ax?1:-1;m.len=0;m.far=0;
    let x=path.ax,z=path.az;
    for(let i=1;i<=20;i++){along(i/20);m.len+=Math.hypot(way[0]-x,way[1]-z);x=way[0];z=way[1];}
    along(0);m.walkYaw=headingYaw(way[2],way[3]);
  }
  function groundUnder(x,z){return (surfaceAt(x,z)*2+surfaceAt(x-.35,z)+surfaceAt(x+.35,z)+surfaceAt(x,z+.25))/5;}
  function shakeRing(amount){for(let k=0;k<PLATES;k++){const e=plateM[k].elements;shake(e[12],e[14],.36,amount);}}
  // Sand pours off whatever is lifting it. — Claude Opus 5.6
  function shed(rate,dt){
    for(let k=0;k<PLATES;k++)for(let n=rate*dt*dust[k]+random();n>=1;n--){
      const p=(k*4+((random()*4)|0))*4,x=pts[p]+(random()-.5)*.24,z=pts[p+2]+(random()-.5)*.24;
      const q=take(cellOf(x,z),.012),floor=surfaceAt(x,z);
      if(q>0)toss(x,Math.max(pts[p+1]-.02+random()*.12,floor+.03),z,(random()-.5)*.7,random()*.4,(random()-.5)*.5+.15,q);
    }
  }
  function begin(mode){
    const m=machine;m.mode=mode;m.t=0;
    if(mode===SHRUG){
      fleeFrom(m.x,m.z,3.6,3);
      for(let k=0;k<PLATES;k+=2){const e=plateM[k].elements;puff(e[12],e[14],.2+random()*.1,.3,(e[12]-m.x)*.3,(e[14]-m.z)*.3);}
    }else if(mode===RISE)m.ground=groundUnder(m.x,m.z+.35);
    else if(mode===BASK)planWalk();
    else if(mode===WALK){planted.fill(0);m.furrow=0;}
    else if(mode===FOLD){m.fromX=m.x;m.fromZ=m.z;m.fromYaw=m.yaw;}
  }

  function updateMachine(dt,time){
    const m=machine,here=SITES[m.site];m.t+=dt;
    m.startle=Math.max(0,m.startle-dt*.8);
    m.leanV+=(-m.lean*26-m.leanV*5)*dt;m.lean=clamp(m.lean+m.leanV*dt,-.3,.3);
    let shaking=0;
    if(m.mode===REST){
      // It lies down proud of the sand, then settles for half a minute while the
      // wind closes over it. — Claude Opus 5.6
      m.proud=Math.max(0,m.proud-dt*PROUD/28);
      m.rest+=dt;m.stand=m.open=0;m.couple=1;m.tilt=LIE;m.yaw=0;m.x=here.x;m.z=here.z;m.y=lieY(here)+m.proud;
      // It stirs in its sleep well before it wakes. — Claude Opus 5.6
      const eager=smooth(.18,.36,m.clear);
      m.flex+=(eager*.024-m.flex)*Math.min(1,dt*2);m.iris+=(eager*.12-m.iris)*Math.min(1,dt*2);
      if(eager>.1)shed(eager*4,dt);
      if(m.clear<.2||(m.rest>12&&m.work>2.5))m.armed=true;
      if(m.armed&&m.rest>2.5&&m.clear>.34)begin(SHRUG);
      for(let k=0;k<PLATES;k++)dust[k]=Math.min(1,dust[k]+dt*.03);
    }else if(m.mode===SHRUG){
      const u=m.t/2.8;m.flex=.075*Math.sqrt(Math.max(0,Math.sin(Math.PI*Math.min(1,u*.9+.05))));m.iris=mix(m.iris,.25,Math.min(1,dt*3));
      shaking=.9;shed(34,dt);
      if(u>=1)begin(RISE);
    }else if(m.mode===RISE){
      const e=ease(m.t/4.6);
      m.ground+=(groundUnder(m.x,m.z)-m.ground)*(1-Math.exp(-dt*3));
      m.stand=e;m.tilt=LIE*(1-e);m.iris=mix(.25,1,e);m.flex=.045*(1-e);m.couple=1-smooth(.12,.5,e);
      m.y=mix(lieY(here)+m.proud,m.ground+STAND,e);m.z=here.z+.35*e;
      if(m.t<3.6){shaking=.6*(1-e);shed(46*(1-e*.7),dt);}
      if(m.t<2.6&&random()<dt*7){const k=(random()*PLATES)|0,q=plateM[k].elements;puff(q[12],q[14],.24+random()*.16,.3,(q[12]-m.x)*.35,.15,.4);}
      if(m.t>=4.6)begin(BASK);
    }else if(m.mode===BASK){
      // It faces one sun, then the other, with every oar open. — Claude Opus 5.6
      const t=m.t;m.stand=1;m.couple=0;m.iris=1;m.flex=.012;
      m.yaw=t<3.1?mix(0,-.95,ease(t/1.8)):t<5.5?mix(-.95,.85,ease((t-3.1)/1.8)):mix(.85,m.walkYaw,ease((t-5.5)/1.3));
      m.open=ease((t-.2)/1.7)*(1-ease((t-5.2)/1.3));m.tilt=-.16*m.open;
      m.ground+=(groundUnder(m.x,m.z)-m.ground)*(1-Math.exp(-dt*3));m.y=m.ground+STAND;
      if(t>2.6)gather();
      if(t>=6.8)begin(WALK);
    }else if(m.mode===WALK){
      const pace=.52*smooth(-.1,1.5,m.t)*(.22+.78*smooth(0,.5,m.len-m.far))*(1-.92*m.startle);
      m.far=Math.min(m.len,m.far+pace*dt);along(m.far/m.len);
      const step=Math.hypot(way[0]-m.x,way[1]-m.z);m.x=way[0];m.z=way[1];
      m.roll-=m.sign*step/STAND;m.yaw+=wrap(headingYaw(way[2],way[3])-m.yaw)*(1-Math.exp(-dt*4));
      m.open*=Math.exp(-dt*3);m.tilt=0;m.stand=1;m.iris=1;m.flex=.018;
      // It dips each time the gap in the ring comes round underneath. The wheel
      // learned to walk, but it still has a limp. — Claude Opus 5.6
      const limp=.07*bell(wrap(m.gap+m.roll+HALF)/.32);
      m.ground+=(groundUnder(m.x,m.z)-m.ground)*(1-Math.exp(-dt*4));
      m.y=m.ground+STAND-limp+.018*Math.sin(m.roll*TAU/STEP);
      m.furrow+=step;if(m.furrow>.1){m.furrow=0;press(m.x,m.z,.22,.05);}
      if(m.far>=m.len-1e-4)begin(FOLD);
    }else{
      const next=SITES[(m.site+1)%SITES.length],u=m.t/4.8,e=1-ease(u);
      m.stand=e;m.tilt=LIE*(1-e);m.iris=e;m.open=0;m.flex=.03*Math.sin(Math.PI*clamp(u,0,1));m.couple=1-smooth(.08,.42,e);
      m.yaw=m.fromYaw*e;m.x=mix(next.x,m.fromX,e);m.z=mix(next.z,m.fromZ,e);
      m.ground+=(groundUnder(m.x,m.z)-m.ground)*(1-Math.exp(-dt*2));m.y=mix(lieY(next)+PROUD,m.ground+STAND,e);
      if(u>.4){shaking=.55;if(random()<dt*9){const k=(random()*PLATES)|0,q=plateM[k].elements;puff(q[12],q[14],.2+random()*.12,.26,(q[12]-m.x)*.4,.1);}}
      if(u>=1){
        m.site=(m.site+1)%SITES.length;m.crossings++;m.rest=0;m.work=0;m.armed=false;m.proud=PROUD;bury=40;begin(REST);
      }
    }
    if(m.mode!==REST){const k=m.mode===SHRUG||m.mode===RISE?.3:.02;for(let n=0;n<PLATES;n++)dust[n]=Math.max(.1,dust[n]-dt*k);}
    poseMachine(dt,time);
    if(shaking>0)shakeRing(shaking);
    feelLight(dt,time);
  }

  // Light runs along a plate once it is clear of sand and a sun can reach it.
  // — Claude Opus 5.6
  function feelLight(dt,time){
    const m=machine;let total=0;
    for(let k=0;k<PLATES;k++){
      let bare=0;
      for(let n=0;n<4;n++){const p=(k*4+n)*4;if(pts[p+1]+.09>surfaceAt(pts[p],pts[p+2]))bare+=.25;}
      total+=bare;
      const p=(k*4+1)*4,s=1-Math.exp(-dt*8);
      litA[k]+=(litAt(horizonA,pts[p],pts[p+1]+.1,pts[p+2])-litA[k])*s;
      litB[k]+=(litAt(horizonB,pts[p],pts[p+1]+.1,pts[p+2])-litB[k])*s;
      const bright=m.stand>.5||(bare>.3&&litA[k]+litB[k]>.35);
      charge[k]=clamp(charge[k]+dt*(bright?.75:-.22),0,1);
      if(due[k]>0&&time>=due[k]){
        due[k]=0;flash[k]=1;
        for(let n=0;n<5;n++){
          const q=(k*4+(n&3))*4,x=pts[q]+(random()-.5)*.1,z=pts[q+2]+(random()-.5)*.1,g=take(cellOf(x,z),.004);
          if(g>0)toss(x,surfaceAt(x,z)+.02,z,(random()-.5)*.12,1.1+random()*.5,(random()-.5)*.12,g);
        }
      }
      flash[k]=Math.max(0,flash[k]-dt*1.3);
      const show=Math.max(charge[k],flash[k]),front=Math.max(-.15+1.35*charge[k],flash[k]>.02?1.2-1.35*flash[k]:-1);
      setState(rim,k,show,front,dust[k],k);setState(ribs,k,show*.95,front,dust[k]*.8,k);
      setLit(rim,k,litA[k],litB[k]);setLit(ribs,k,litA[k],litB[k]);
      for(let n=0;n<2;n++){const i=k*2+n;setState(shafts,i,show*.6,front,dust[k]*.7,k);setState(paddles,i,show*.75,front,dust[k]*.7,k);setLit(shafts,i,litA[k],litB[k]);setLit(paddles,i,litA[k],litB[k]);}
    }
    m.clear=total/PLATES;
    const hubBare=smooth(-.05,.12,m.y+.08-surfaceAt(m.x,m.z));
    halo.material.opacity=hubBare*(.20+.16*Math.sin(time*1.5708));
    const h=horizonA,k0=litAt(h,m.x,m.y+.1,m.z);setLit(hub,0,k0,1);setLit(seedCage,0,k0,1);
    // The elders wake one at a time, and keep a low light from then on.
    elders.forEach(answer);
    for(const part of [rim,ribs,shafts,paddles,hub,seedCore,seedCage]){part.mesh.instanceMatrix.needsUpdate=true;part.state.needsUpdate=true;part.lit.needsUpdate=true;}
    function answer(elder,e){
      const calling=m.crossings%2===e&&((m.mode===BASK&&m.t>2.1)||m.mode===WALK);
      const rest=m.crossings>e?.5:0;
      elder.charge+=clamp((calling?1:rest)-elder.charge,-dt*.08,dt*.42);
      for(let k=0;k<ELDER_PLATES;k++){
        const v=clamp(elder.charge*2.6-k*.18,0,1);
        setState(rim,PLATES+e*ELDER_PLATES+k,v,-.15+1.35*v,.9-.4*v,k+2);
      }
    }
  }

  // ---- The young ------------------------------------------------------------

  // Dig almost anywhere and there may be a small one. It rolls off to hide
  // again. When the great wheel walks, they all come up and follow it.
  // — Claude Opus 5.6
  const YOUNG=6,youngMesh=hull(loft(54,8,youngShape),YOUNG,4);
  const young=[[-2.95,.95,.8],[.45,.85,.75],[2.05,.15,1.0],[-.25,1.65,.6],[1.15,1.5,1.1],[-3.1,-.35,.7]].map(([x,z,sink],i)=>{
    const r=.135+.012*(i%3);
    return {x,z,r,y:sample(home,x,z)-r*sink,mode:0,t:3,yaw:random()*TAU,roll:random()*TAU,tilt:-.95,peek:0,charge:0,tx:0,tz:0,v:0,base:0,trail:0,slot:i,plate:-1,jumpAt:null};
  });
  let wander=24;
  function rouse(y,wait=0){if(y.mode===0){y.mode=1;y.t=-wait;y.base=y.y;}}
  function gather(){for(const y of young)if(y.mode===0)rouse(y,y.slot*.2);}
  function hide(y){
    // Pick a clear spot to dig, away from the machine and inside the view.
    const m=machine;
    for(let n=0;n<8;n++){
      const a=random()*TAU,d=.9+random()*1.1;y.tx=clamp(y.x+Math.cos(a)*d,-3.2,2.6);y.tz=clamp(y.z+Math.sin(a)*d*.8,-.4,1.8);
      if(Math.hypot(y.tx-m.x,y.tz-m.z)>1.35&&Math.hypot(y.tx-y.x,y.tz-y.z)>.5)break;
    }
  }

  // Every knock calls a little wheel from that side. More knocks split
  // the excavation into separate jobs around the buried rim. — GPT-6.3 Astra
  let digs=0,landings=0;
  function callDigger(x,z,near,time){
    let helper=null,best=Infinity;
    for(const y of young){
      if(y.plate>=0||y.follow)continue;
      const d=Math.hypot(x-y.x,z-y.z);
      if(d<best){best=d;helper=y;}
    }
    if(!helper)return;
    helper.way=x<machine.x?1:-1;
    helper.jobs=4;
    seekPlate(helper,near,time);
    if(helper.mode===3)helper.mode=0;
    rouse(helper);
  }

  function seekPlate(y,first,time){
    for(let i=0;i<PLATES;i++){
      const k=(first+i*y.way+PLATES*2)%PLATES;
      if(young.some(other=>other.plate===k))continue;
      const e=plateM[k].elements;
      // Skip inlays already out in the daylight. Their real surface
      // height also decides when to stop excavating.
      if(surfaceAt(e[12],e[14])<e[13]+.06)continue;
      y.plate=k;y.tx=e[12];y.tz=e[14];y.dig=0;y.scoop=0;
      due[k]=time+.12;
      return;
    }
    y.plate=-1;
  }

  function digPlate(y,dt,time){
    const k=y.plate,e=plateM[k].elements,x=e[12],z=e[14];
    const dx=x-machine.x,dz=z-machine.z,d=Math.max(.1,Math.hypot(dx,dz));
    y.dig+=dt;y.scoop-=dt;
    y.roll-=dt*15;y.tilt=-.43*Math.sin(y.dig*10);
    if(y.scoop<=0){
      // Move actual grains outward, just like the visitor's wind. The
      // wheel wakes only if enough of its plates really emerge.
      y.scoop+=.12;
      scour(x,z,.42,.155,dx/d,dz/d,2,false);
      flash[k]=1;
      shake(x,z,.48,.32);
      if(y.dig>.42&&(y.dig>1.25||surfaceAt(x,z)<e[13]+.06)){
        // A fresh excavation counts at the next dune too. Otherwise a
        // wheel resting above the sand can wait forever for reburial.
        digs++;machine.armed=true;
        thumps[thumpNext].set(x,z,time,1);thumpNext=(thumpNext+1)%thumps.length;
        if(--y.jobs>0)seekPlate(y,k+y.way,time);else y.plate=-1;
        if(y.plate<0)hide(y);
      }
    }
  }

  function updateYoung(dt,time){
    const m=machine,parade=m.mode===BASK||m.mode===WALK;
    if(quiet>12&&(wander-=dt)<0){wander=16+random()*12;const y=young[(random()*YOUNG)|0];if(y.mode===0){if(random()<.5)y.peek=1.1;else rouse(y);}}
    for(const y of young){
      const ground=surfaceAt(y.x,y.z);let lift=0;y.t+=dt;
      if(y.plate>=0&&m.mode!==REST){y.plate=-1;hide(y);}
      if(y.mode===0){
        y.peek=Math.max(0,y.peek-dt);
        const bare=(y.y+y.r-ground)/(2*y.r);
        y.charge+=clamp((bare>.12||y.peek>0?1:0)-y.charge,-dt*.5,dt*2);
        lift=y.r*.8*Math.sin(Math.PI*clamp(y.peek/1.1,0,1));
        if(bare>.62&&y.t>1.5)rouse(y);
      }else if(y.mode===1){
        if(y.t>=0){
          if(y.t-dt<0)scatter(y.x,y.z,9,1);
          const u=Math.min(1,y.t/.65);
          y.y=mix(y.base,ground+y.r,smooth(0,.7,u))+.42*u*(1-u);y.tilt=-.95*(1-smooth(0,.8,u));y.roll-=dt*9*u;
          if(u>=1){y.mode=2;y.v=0;if(!parade&&y.plate<0)hide(y);}
        }
      }else if(y.mode===2){
        const slot=y.slot;
        if(parade){
          const w=along((m.mode===WALK?m.far:0)/m.len-(.95+.33*slot)/m.len);
          y.tx=w[0];y.tz=w[1]+(slot%2?.17:-.13);y.follow=true;
        }else if(y.follow&&(m.mode===REST||m.t>1.2)){
          // Settle in a loose arc around wherever it has lain down.
          const next=m.mode===REST?SITES[m.site]:SITES[(m.site+1)%SITES.length],a=.15+slot/(YOUNG-1)*2.7;
          y.follow=false;y.tx=clamp(next.x-Math.cos(a)*1.5,-3.2,2.75);y.tz=next.z+.25+Math.sin(a)*1.25;
        }
        const dx=y.tx-y.x,dz=y.tz-y.z,d=Math.hypot(dx,dz),wish=Math.min(y.plate>=0?2:parade?1.5:1.05,d*(y.plate>=0?5:2.6));
        y.v+=(wish-y.v)*(1-Math.exp(-dt*6));
        if(d>.02)y.yaw+=wrap(-Math.atan2(dz,dx)-y.yaw)*(1-Math.exp(-dt*9));
        const go=Math.min(d,y.v*dt);if(d>1e-4){y.x+=dx/d*go;y.z+=dz/d*go;}
        y.roll-=go/y.r;y.trail+=go;y.tilt=0;y.charge=Math.min(1,y.charge+dt);
        if(y.trail>.14){y.trail=0;press(y.x,y.z,.12,.02);}
        const stand=surfaceAt(y.x,y.z)+y.r*.95;
        y.y+=(stand-y.y)*(1-Math.exp(-dt*16));lift=Math.abs(Math.sin(time*7+slot*2))*.035*Math.min(1,y.v);
        if(y.plate>=0){
          if(d<.14)digPlate(y,dt,time);
          y.charge=1.65+.35*Math.cos(time*9+slot);
        }else if(!y.follow&&!parade&&d<.07){y.mode=3;y.t=0;}
      }else{
        // Digging in: spin on the spot, throw sand, sink.
        if(parade){y.mode=2;continue;}
        const u=y.t/1.5;y.roll-=dt*15*(1-u*.7);y.tilt=-.95*smooth(.3,1,u);
        y.y=ground+y.r*(.95-1.5*smooth(0,1,u));y.charge=Math.max(.15,y.charge-dt*.4);
        if(random()<dt*24)scatter(y.x,y.z,2,.8);
        if(u>=1){y.mode=0;y.t=0;y.peek=0;y.y=ground-y.r*.55;}
      }
      if(y.jumpAt!==null&&time>=y.jumpAt){
        const u=(time-y.jumpAt)/.63;
        if(u<1){
          lift+=2.4*u*(1-u);
          y.roll-=dt*TAU/.63;y.charge=1.8;
        }else{
          y.jumpAt=null;landings++;
          scatter(y.x,y.z,8,1);fleeFrom(y.x,y.z,.85,1);
          thumps[thumpNext].set(y.x,y.z,time,1);thumpNext=(thumpNext+1)%thumps.length;
        }
      }
      const i=y.slot;
      euler.set(y.tilt,y.yaw,y.roll,'YXZ');
      m4.compose(spot.set(y.x,y.y+lift,y.z),turnQ.setFromEuler(euler),size3.setScalar(y.r));youngMesh.mesh.setMatrixAt(i,m4);
      setState(youngMesh,i,y.charge,-.15+1.35*y.charge,y.mode===0?.9:.25,i*2);
      setLit(youngMesh,i,litAt(horizonA,y.x,y.y+lift+y.r,y.z),litAt(horizonB,y.x,y.y+lift+y.r,y.z));
      if(y.mode||y.peek>0){point(y.x,y.y+lift+y.r*.55,y.z,y.r*.5);point(y.x,y.y+lift-y.r*.3,y.z,y.r*.6);}
    }
    size3.setScalar(1);
    youngMesh.mesh.instanceMatrix.needsUpdate=youngMesh.state.needsUpdate=youngMesh.lit.needsUpdate=true;
  }

  // ---- Sand-swimmers --------------------------------------------------------

  const SWIM=9,swimMesh=hull(loft(22,8,swimmerShape),SWIM,5);
  const swimmers=Array.from({length:SWIM},(_,i)=>({
    x:-3.4+i*.78+random()*.3,z:.1+random()*1.6,y:0,way:random()*TAU,vy:0,go:.4,leaping:false,wait:.8+random()*7,scared:0,phase:random()
  }));
  function fleeFrom(x,z,radius,times){
    for(const s of swimmers){
      const dx=s.x-x,dz=s.z-z,d=Math.hypot(dx,dz);if(d>radius)continue;
      s.way=Math.atan2(dz,dx)+(random()-.5)*.8;s.wait=Math.min(s.wait,.03+random()*.3+d*.15);s.scared=Math.max(s.scared,times);
    }
  }
  function splash(s,power){scatter(s.x,s.z,6,power);puff(s.x,s.z,.09,.2,0,0,.15);}
  const fwd=new T.Vector3(),flank=new T.Vector3(),back=new T.Vector3(),UP=new T.Vector3(0,1,0);
  function updateSwimmers(dt,time){
    const m=machine;
    for(let i=0;i<SWIM;i++){
      const s=swimmers[i];let pitch=0;
      if(!s.leaping){
        s.way+=Math.sin(time*.5+s.phase*9)*.6*dt;
        // Stay in the open sand, and give the sleeping machine a wide berth.
        const away=Math.hypot(s.x-m.x,s.z-m.z);let want=null;
        if(s.x<-4||s.x>3.6||s.z<-.5||s.z>2)want=Math.atan2(.8-s.z,-.4-s.x);
        else if(away<1.25)want=Math.atan2(s.z-m.z,s.x-m.x);
        if(want!==null)s.way+=wrap(want-s.way)*Math.min(1,dt*3);
        const pace=s.scared?1.0:.38;s.x+=Math.cos(s.way)*pace*dt;s.z+=Math.sin(s.way)*pace*dt;
        s.y=surfaceAt(s.x,s.z)-.028;s.wait-=dt;
        if(hand.speed>1.4&&quiet<.1&&!s.scared&&Math.hypot(s.x-hand.x,s.z-hand.z)<.55)fleeFrom(hand.x,hand.z,.7,1);
        if(s.wait<=0){s.leaping=true;s.vy=1.35+random()*.75;s.go=1.05+random()*.6;s.y+=.03;splash(s,1);}
      }else{
        s.vy-=4.2*dt;s.y+=s.vy*dt;s.x+=Math.cos(s.way)*s.go*dt;s.z+=Math.sin(s.way)*s.go*dt;
        s.x=clamp(s.x,-4.6,4.4);s.z=clamp(s.z,-1.4,2.2);pitch=Math.atan2(s.vy,s.go);
        if(s.vy<0&&s.y<surfaceAt(s.x,s.z)){
          s.leaping=false;s.scared=Math.max(0,s.scared-1);s.wait=s.scared?.2+random()*.4:5+random()*11;splash(s,.8);
        }else point(s.x,s.y,s.z,.07);
      }
      fwd.set(Math.cos(s.way)*Math.cos(pitch),Math.sin(pitch),Math.sin(s.way)*Math.cos(pitch));
      flank.crossVectors(fwd,UP).normalize();back.crossVectors(flank,fwd);
      m4.makeBasis(fwd,back,flank).setPosition(s.x,s.y,s.z);swimMesh.mesh.setMatrixAt(i,m4);
      setState(swimMesh,i,0,-1,0,s.phase);
      setLit(swimMesh,i,litAt(horizonA,s.x,s.y+.08,s.z),litAt(horizonB,s.x,s.y+.08,s.z));
    }
    swimMesh.mesh.instanceMatrix.needsUpdate=swimMesh.state.needsUpdate=swimMesh.lit.needsUpdate=true;
  }

  // ---- Per-frame physics ----------------------------------------------------

  let spare=0;
  function stepSand(dt){
    const calm=Math.exp(-dt*1.6),still=Math.exp(-dt*3.2),heal=dt/14;
    for(let k=0;k<CELLS;k++){
      const f=flow[k]*=still;agit[k]*=calm;if(fresh[k]>0)fresh[k]=Math.max(0,fresh[k]-heal);
      // Enamel is slippery, moving sand keeps moving, shaken sand lets go.
      repose[k]=(solid[k]>0&&sand[k]>cap[k]?.42:.645-.07*f)-.3*agit[k];
    }
    spare=Math.min(.05,spare+dt);
    while(spare>=1/60){spare-=1/60;slidePass(.24,.013);slidePass(.24,.013);}
    // Fast slides smoke a little.
    for(let n=0;n<5;n++){
      const i=TOOL+((random()*(NX-2*TOOL))|0),j=TOOL+((random()*(NZ-2*TOOL))|0),k=j*NX+i;
      if(flow[k]<.35)continue;
      const sx=surf[k-1]-surf[k+1],sz=surf[k-NX]-surf[k+NX],l=Math.hypot(sx,sz)||1,x=X0+i*CELL,z=Z0+j*CELL,q=take(k,.004);
      if(q>0)toss(x,surfaceAt(x,z)+.02,z,sx/l*.9,.25+random()*.3,sz/l*.9,q);
      if(random()<.12)puff(x,z,.12+random()*.08,.16,sx/l*.4,sz/l*.4,.15);
    }
  }

  function flyGrains(dt){
    const A=grainAt.array,D=grainWay.array;let n=0;
    const hold=whirl.s>.2,settle=Math.exp(-dt*.5);
    for(let i=0;i<GRAINS;i++){
      if(glife[i]<=0)continue;
      glife[i]-=dt;
      if(gkind[i]===1&&hold){
        const dx=gx[i]-whirl.x,dz=gz[i]-whirl.z,r=Math.hypot(dx,dz)+1e-4,h=Math.max(0,gy[i]-whirl.y)/1.45;
        const ring=.08+.05*h+.30*h*h,spinRate=(1.7+1.6*h)*whirl.s,pull=clamp((ring-r)*7,-2.5,2.5),k=1-Math.exp(-dt*10);
        gu[i]+=((-dz*spinRate+dx*pull)/r-gu[i])*k;gw[i]+=((dx*spinRate+dz*pull)/r-gw[i])*k;gv[i]+=(1.25-gv[i])*(1-Math.exp(-dt*4));
        if(h>.82+gtint[i]*.22){gkind[i]=0;gu[i]=dx/r*(1.0+gtint[i]*1.1)-dz/r*.9;gw[i]=dz/r*(1.0+gtint[i]*1.1)+dx/r*.9;gv[i]=.3;}
      }else{gkind[i]=0;gv[i]-=4.4*dt;gu[i]*=settle;gw[i]*=settle;}
      gx[i]+=gu[i]*dt;gy[i]+=gv[i]*dt;gz[i]+=gw[i]*dt;
      const floor=surfaceAt(gx[i],gz[i]);
      if(gkind[i]===1&&glife[i]>0){if(gy[i]<floor+.02)gy[i]=floor+.02;}
      else if(gy[i]<floor||glife[i]<=0){giveAt(gx[i],gz[i],gm[i]);gm[i]=0;glife[i]=0;continue;}
      const o=n++*4;A[o]=gx[i];A[o+1]=gy[i];A[o+2]=gz[i];A[o+3]=gsize[i];D[o]=gu[i];D[o+1]=gv[i];D[o+2]=gw[i];D[o+3]=gtint[i];
    }
    if(!n){A.fill(0,0,4);D.fill(0,0,4);A[1]=-9;n=1;}
    grainShape.instanceCount=n;grainAt.needsUpdate=grainWay.needsUpdate=true;
  }

  function flyPuffs(dt){
    const A=puffAt.array,F=puffFade.array,slow=Math.exp(-dt*1.3);
    puffs.forEach((p,i)=>{
      const k=i*4;
      if(p.life>0){
        p.life-=dt;p.vx=p.vx*slow+.25*dt;p.vz*=slow;p.vy*=slow;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.size+=dt*(.10+p.size*.35);
        const u=Math.max(0,p.life/p.span);
        A[k]=p.x;A[k+1]=p.y;A[k+2]=p.z;A[k+3]=p.size;F[i*2]=p.alpha*smooth(0,.55,u)*smooth(0,.12,1-u);F[i*2+1]=p.seed;
      }else{A[k]=0;A[k+1]=-9;A[k+2]=0;A[k+3]=.001;F[i*2]=0;}
    });
    puffAt.needsUpdate=puffFade.needsUpdate=true;
  }

  // What the eye sees: sand on top where there is any, otherwise the sand
  // below the machine, with the machine itself filling the space between.
  // Swimmers push up a small moving ridge. — Claude Opus 5.6
  function shapeSkin(){
    for(let k=0;k<CELLS;k++){
      const s=sand[k],over=s-cap[k];
      if(solid[k]>0&&over>0){skin[k]=bed[k]+cap[k]+over+solid[k]*smooth(0,.045,over);depth[k]=over+.07;}
      else{skin[k]=bed[k]+s;depth[k]=s;}
    }
    for(const s of swimmers){
      if(s.leaping)continue;
      const ci=(s.x-X0)/CELL,cj=(s.z-Z0)/CELL,i0=Math.ceil(ci-2),j0=Math.ceil(cj-2);
      for(let j=j0;j<j0+4;j++)for(let i=i0;i<i0+4;i++){
        if(i<TOOL||j<TOOL||i>=NX-TOOL||j>=NZ-TOOL)continue;
        const d=((i-ci)**2+(j-cj)**2)/4;if(d<1)skin[j*NX+i]+=.045*(1-d)*(1-d);
      }
    }
  }

  function advance(dt,time){
    updateMachine(dt,time);
    updateYoung(dt,time);
    updateSwimmers(dt,time);
    seatMachine();
    mend(dt);
    stepSand(dt);
    flyGrains(dt);
    flyPuffs(dt);
    shapeSkin();
    // In a quiet desert nothing changes fast enough to need every frame.
    const busy=quiet<4||machine.mode!==REST||swimmers.some(leaps);
    if(busy||(tick++&1)===0){
      sweepSun(horizonA,dayA,0,1,skewA,dropA);
      sweepSun(horizonB,dayB,NX-1,-1,skewB,dropB);
      drawSand();
    }
  }
  const leaps=s=>s.leaping;

  // A read-only view for checks. The three amounts must always add up to the
  // starting total. — Claude Opus 5.6
  scene.userData.sand=()=>{
    let ground=0,flying=0;
    for(let k=0;k<CELLS;k++)ground+=sand[k];
    for(let i=0;i<GRAINS;i++)if(glife[i]>0)flying+=gm[i];
    return {ground,flying,aloft,total:ground+flying+aloft,mode:machine.mode,site:machine.site,clear:machine.clear,crossings:machine.crossings,
      digging:young.filter(y=>y.plate>=0).length,digs,landings};
  };

  shapeSkin();
  advance(0,0);

  return {
    update(frame){
      const dt=clamp(frame.dt||0,0,.05);
      shared.uTime.value=frame.time;
      readHand(frame,dt);
      dome.position.copy(eye);
      useHand(frame,dt);
      advance(dt,frame.time);
      if(!hand.hit)return undefined;
      return touch.set(hand.x,hand.y,hand.z).applyMatrix4(toWorld);
    }
  };
}
