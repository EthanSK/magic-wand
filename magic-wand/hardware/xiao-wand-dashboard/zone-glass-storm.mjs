import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// GLASS STORM. One law: lightning takes the easiest path, and it remembers.
// The visitor draws where the next bolt should go. Sand it touches becomes
// glass, glass is easier than air, and so every strike changes where the
// following ones want to run. — Claude Opus 5.6

const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const bell=v=>Math.exp(-v*v);
const near=(v,goal,rate,dt)=>goal+(v-goal)*Math.exp(-rate*dt);
const step=(v,goal,by)=>v<goal?Math.min(goal,v+by):Math.max(goal,v-by);

// The land falls gently away from us, which puts the horizon a little below the
// middle of the view and leaves the larger half to the storm. — Claude Opus 5.6
const FLOOR=-1.08,FALL=.03,AIR=-1.5;

// Four old stumps, then room for eleven trees the visitor makes. Three slots
// stay free, so a new strike never waits for an old tree to go.
// — Claude Opus 5.6
const STUMPS=[
  {x:-2.35,z:-.9,height:.92,girth:.135,spread:.46,crown:.70,scale:1.18,hue:.22,grow:1.0},
  {x:-.72,z:-2.6,height:.98,girth:.085,spread:.42,crown:.74,scale:1.05,hue:.10,grow:1.3},
  {x:1.08,z:-1.7,height:.74,girth:.090,spread:.44,crown:.72,scale:1.10,hue:.62,grow:1.0},
  {x:2.72,z:-3.1,height:.95,girth:.095,spread:.44,crown:.74,scale:1.20,hue:.34,grow:1.18}
];
const SITES=15,SPARE=3,LINKS=26;
const FREE=0,RISING=1,FUSED=2,STANDING=3,BURIED=4,SETTLING=5;

// Baked land heights, for the lines of static that can start anywhere.
const LAND_X=-8,LAND_Z=-7,LAND_W=16,LAND_D=13,LAND_NX=224,LAND_NZ=182;

const SKY=`
uniform float uTime,uFlash,uRift,uGlow;
uniform sampler2D uMap;
uniform vec4 uStrike[2];
const vec3 WEST=vec3(-.1192,.0400,-.9921);
float grit(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rise(vec3 d){return d.y/max(length(d.xz),.02)+.03;}
// The slit of light under the storm, by height above the horizon and by how
// far round we look from the place where the sun went down.
vec3 dusk(float h,float side){
  float w=exp(-side*side*2.6);
  vec3 c=mix(vec3(1.50,.47,.165),vec3(.62,.150,.150),smoothstep(-.005,.050,h));
  c=mix(c,vec3(.155,.050,.150),smoothstep(.034,.110,h));
  c=mix(c,vec3(.020,.015,.055),smoothstep(.09,.30,h));
  return mix(c*vec3(.32,.27,.52),c,w);
}
// A smooth summary of the whole sky, for glass, wet-looking sand and haze.
vec3 heavens(vec3 d){
  float h=rise(d),ahead=smoothstep(-.15,.5,-d.z);
  vec3 low=dusk(h,d.x/max(-d.z,.15)+.11);
  vec3 deck=mix(vec3(.090,.036,.105),vec3(.017,.012,.038),smoothstep(.08,.55,h));
  vec3 c=mix(vec3(.020,.014,.044),mix(low,deck,smoothstep(.05,.15,h)),ahead);
  c+=vec3(.30,.19,.62)*(uGlow*.32+uFlash*.50)*smoothstep(-.02,.4,h);
  c+=vec3(.10,.145,.28)*uRift*smoothstep(.1,.6,h);
  return c;
}
vec3 haze(vec3 c,vec3 p){
  vec3 r=p-cameraPosition;float a=length(r)*.023;
  float f=1.-exp(-a*sqrt(a)),side=r.x/max(-r.z,.2)+.11;
  vec3 air=mix(dusk(.026,side)*.40,vec3(.050,.030,.090),.36)+vec3(.12,.08,.25)*uFlash;
  return mix(c,air,f);
}
// Cooling glass: white, then red, then a last dull crimson. It skips the
// honey colour in between, which belongs to the seed alone.
vec3 ember(float h){
  return vec3(1.15,.125,.045)*smoothstep(.04,.42,h)
    +vec3(.55,.52,.24)*smoothstep(.40,.80,h)+vec3(.5,.95,1.35)*smoothstep(.70,1.05,h);
}
vec3 settle(vec3 c){return 1.-exp(-1.2*max(c,0.));}
`;

// Everything that raises or lowers the sand after the land was laid. The same
// sum is done in script by heapAt, so contact is always exact.
// — Claude Opus 5.6
const HEAP=`
uniform vec4 uMound[${SITES+1}];
uniform vec4 uSite[${SITES+1}];
float heap(vec2 p){
  float y=0.;
  for(int i=0;i<${SITES+1};i++){
    vec2 e=p-uMound[i].xy;float q=dot(e,e);
    if(q<5.){
      float k=max(0.,1.-sqrt(q)/uMound[i].w);
      y+=uMound[i].z*k*k+uSite[i].x*(-.13*exp(-q*5.5)+.07*exp(-(e.x-.85)*(e.x-.85)*1.9-e.y*e.y*9.));
    }
  }
  return y;
}
`;

const DOME_VERT=`
varying vec3 vWay;
void main(){
  vWay=position;
  vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position=vec4(p.xy,p.w*.999999,p.w);
}
`;

// The storm is a slab of hanging cloud over our heads. Each ray climbs through
// it in sixteen steps, so near lumps hide far ones and the light inside is
// really inside. Coordinates are lateral and forward distance on the slab.
// — Claude Opus 5.6
const DOME_FRAG=SKY+`
uniform vec4 uCell[4];
uniform vec4 uSwell;
varying vec3 vWay;

float hang(vec2 q,out float a,out float b,out float groove){
  vec2 w=q+vec2(uTime*.010,-uTime*.004);
  a=textureLod(uMap,w*.21,0.).r;
  b=textureLod(uMap,w*.57+vec2(a*.10,.37),0.).g;
  // The mother cell: a broad lowering with bands wound around it.
  vec2 m=(q-vec2(-.32,3.))*vec2(1.,1.2);
  float d=length(m)+.001,mother=exp(-d*d*.75);
  float wind=d*13.-atan(m.y,m.x+.0001)*2.-uTime*.10;
  groove=cos(wind)*mother;
  vec2 e=q-uSwell.xy;
  return .13+.46*a+.20*b+mother*(.25+.055*sin(wind))+uSwell.z*.42*exp(-dot(e,e)*2.6);
}
// Where the storm has been split. A long wandering tear, ragged at its lips.
float tear(vec2 q,float b){
  if(uRift<.002)return 0.;
  float line=abs(q.x+.22+.30*sin(q.y*1.35+1.)+.11*sin(q.y*3.7));
  float wide=uRift*.84*smoothstep(.3,1.3,q.y)*(1.-.75*smoothstep(4.4,6.,q.y));
  return (1.-smoothstep(-.15,.15,line-wide+.16+(b-.5)*.34))*smoothstep(0.,.10,uRift);
}
float starField(vec2 p,float cells,float rare,float size){
  vec2 g=p*cells,i=floor(g),o=fract(g)-.5;
  float n=grit(i);
  if(n<rare)return 0.;
  vec2 s=o-(vec2(grit(i+7.3),grit(i+19.1))-.5)*.7;
  float m=grit(i+31.7),r=length(s)/cells/size;
  return exp(-r*r)*(.18+m*m*m*1.5)*(.86+.14*sin(uTime*(.5+m)+m*40.));
}
vec3 beyond(float u,float h){
  vec2 p=vec2(u,h);
  vec3 c=vec3(.0045,.0065,.020);
  float across=(h-.17)-.42*(u+.03);
  float dust=texture2D(uMap,p*1.7+.13).b,fine=texture2D(uMap,p*4.1+.6).b;
  float river=exp(-across*across*95.);
  c+=mix(vec3(.050,.075,.190),vec3(.210,.165,.250),river)*river*smoothstep(.25,.85,dust*.6+fine*.45);
  c*=1.-.65*exp(-across*across*900.)*smoothstep(.40,.62,fine);
  c+=vec3(.92,.95,1.10)*starField(p,44.,.52,.00050)*1.5;
  c+=vec3(.80,.86,1.15)*starField(p+3.7,105.,.45,.00033);
  c+=vec3(1.05,.88,.84)*starField(p+9.1,150.,.55-.35*river,.00026)*.7;
  return c;
}
void main(){
  vec3 d=normalize(vWay);
  float h=rise(d),u=d.x/max(-d.z,.12);
  vec2 f=vec2(d.x,-d.z)/max(length(d.xz),.02);
  vec3 c=dusk(h,u+.11);
  c+=vec3(1.,.42,.17)*exp(-(u+.11)*(u+.11)*60.-h*h*900.)*.8;

  // Long bars of torn cloud lie across the light, lit along their lower edges.
  float bar=texture2D(uMap,vec2(u*.45+uTime*.0012,h*4.5+.13)).b;
  float low=smoothstep(.004,.022,h)*(1.-smoothstep(.07,.14,h));
  c=mix(c,c*vec3(.32,.24,.42)+vec3(.014,.005,.014),smoothstep(.50,.66,bar)*low*.82);
  c+=vec3(.75,.20,.10)*smoothstep(.42,.50,bar)*(1.-smoothstep(.50,.57,bar))*low*.20*exp(-(u+.11)*(u+.11)*5.);

  if(uRift>.002&&h>.04)c=mix(c,beyond(u,h),smoothstep(.06,.15,h)*min(1.,uRift*3.));

  // Rain hangs from the far edge in slanting veils.
  float fall=smoothstep(-.012,.012,h)*(1.-smoothstep(.13,.24,h)),lean=u-h*.55;
  float r1=(lean-.31)/.085,r2=(lean+.40)/.055,r3=(lean+.045)/.028;
  float streak=texture2D(uMap,vec2(lean*4.6,h*.75+uTime*.016)).b;
  float wet=clamp((exp(-r1*r1)*.92+exp(-r2*r2)*.75+exp(-r3*r3)*.42)*(.45+.95*streak),0.,.93)*fall;
  c=mix(c,c*.22+vec3(.070,.030,.078)+vec3(.12,.08,.26)*(uCell[0].z+uCell[1].z)*.22,wet);

  float s=max(h,-.05)+.06;
  vec3 cloud=vec3(0.);float clear=1.;
  if(h>.012){
    float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float dy=.54/16.,y=.46+dy*grain;
    float warmth=.30+.70*exp(-(u+.11)*(u+.11)*2.6);
    for(int i=0;i<16;i++){
      float r=y/s;
      if(r>7.||clear<.03)break;
      vec2 q=f*r;
      float a,b,groove;
      float H=hang(q,a,b,groove),under=y-1.+.5*H;
      if(under>-.03){
        float torn=tear(q,b);
        float rho=smoothstep(-.03,.07,under)*(1.-smoothstep(4.9,6.5,q.y+1.5*(a-.5)+.6*(b-.5)))*(1.-torn);
        if(rho>.003){
          // Compare with the cloud standing between here and the west.
          float ahead=textureLod(uMap,(q+vec2(uTime*.010-.04,.32-uTime*.004))*.21,0.).r;
          float slope=clamp(.46+(a-ahead)*1.7+(b-.5)*.45+groove*.24,0.,1.);
          float skin=exp(-max(under,0.)*9.),west=smoothstep(1.7,5.6,q.y);
          vec3 l=mix(vec3(.0085,.006,.0190),vec3(.066,.036,.124),slope*(.30+.70*smoothstep(.2,.9,H)));
          l+=vec3(.90,.250,.145)*west*west*slope*skin*warmth*.85;
          l+=vec3(.20,.045,.115)*west*(.35+.65*slope)*warmth*.55;
          vec2 e=q-uSwell.xy;float inside=exp(-dot(e,e)*1.6)*uSwell.z;
          l*=1.-.68*inside;
          l+=vec3(.36,.20,1.)*uSwell.w*exp(-dot(e,e)*4.5)*(1.-b)*(1.-b)*1.3;
          // Light inside leaks out through the thin creases between lumps.
          float thin=.22+1.35*(1.-a)*(1.-a)+1.5*max(under,0.);
          for(int j=0;j<4;j++){
            vec2 g=q-uCell[j].xy;float k=uCell[j].z*exp(-dot(g,g)/uCell[j].w);
            l+=mix(vec3(.30,.15,.80),vec3(.88,.66,1.06),clamp(k,0.,1.))*k*thin;
          }
          l+=vec3(.13,.09,.28)*uFlash*(.3+slope);
          l+=vec3(.20,.27,.52)*uRift*4.*torn*(1.-torn);
          float cover=1.-exp(-rho*11.*dy/s);
          cloud+=clear*cover*l;clear*=1.-cover;
        }
      }
      y+=dy;
    }
  }
  c=c*clear+cloud;
  gl_FragColor=vec4(settle(c)+(grit(gl_FragCoord.xy)-.5)*.0016,1.);
  #include <colorspace_fragment>
}
`;

const SAND_VERT=HEAP+`
attribute vec3 aLand;
uniform vec4 uRing[3];
uniform float uTime;
varying vec3 vP;
varying vec3 vN;
varying vec4 vFire;
void main(){
  vec2 p=position.xz;
  float y=heap(p),e=.04,x1=heap(p+vec2(e,0.)),z1=heap(p+vec2(0.,e));
  vec2 slope=aLand.yz+vec2(x1-y,z1-y)/e;
  for(int i=0;i<3;i++){
    float age=uTime-uRing[i].z;
    if(uRing[i].w>0.&&age>=0.&&age<2.){
      vec2 g=p-uRing[i].xy;float d=length(g)+.001,w=(d-age*1.7)*7.5;
      float hop=uRing[i].w*.045*exp(-w*w-age*2.6);
      y+=hop;slope+=g/d*(-2.*w*7.5*hop);
    }
  }
  vec4 fire=vec4(0.);
  for(int i=0;i<${SITES+1};i++){
    vec2 g=p-uMound[i].xy;float q=dot(g,g);
    if(q<4.){
      fire.x+=uSite[i].y*exp(-q*4.5);
      fire.y=max(fire.y,uSite[i].y*exp(-q*34.)*smoothstep(.05,.3,uMound[i].z));
      fire.z=max(fire.z,uSite[i].z*exp(-q*3.2));
      fire.w=max(fire.w,uSite[i].w*exp(-q*15.));
    }
  }
  vFire=fire;
  vP=vec3(p.x,aLand.x+y,p.y);
  vN=vec3(-slope.x,1.,-slope.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}
`;
const SAND_FRAG=SKY+`
uniform vec4 uMound[${SITES+1}];
uniform vec4 uSite[${SITES+1}];
varying vec3 vP;
varying vec3 vN;
varying vec4 vFire;
void main(){
  vec3 V=cameraPosition-vP;float away=length(V);V/=away;
  vec3 N=normalize(vN);vec2 q=vP.xz;
  float n1=texture2D(uMap,q*.085+.21).b,n2=texture2D(uMap,q*.31).b,fine=texture2D(uMap,q*1.9).a;
  float vein=1.-abs(texture2D(uMap,q*.62+.4).b*2.-1.);
  float steep=length(N.xz)/max(N.y,.05);
  // Around every strike the grains have run together: a dark mirror at the
  // foot of the tree that breaks up into veins further out.
  float fused=smoothstep(.10,.30,vFire.z-(1.-smoothstep(.72,.97,vein))*.62);

  const vec2 WAY=vec2(.966,.259);
  float ph=dot(q,WAY)*44.+n1*15.+n2*6.;
  float seen=1.-smoothstep(.8,2.2,fwidth(ph));
  float calm=seen*(1.-smoothstep(.36,.66,steep))*(1.-fused)*(.45+.9*n2);
  float wave=cos(ph)+.35*cos(ph*2.+.9),close=1.-smoothstep(5.,14.,away);
  N=normalize(N-vec3(WAY.x,0.,WAY.y)*wave*.17*calm+vec3(fine-.5,0.,n2-.5)*.12*(1.-fused)*close);

  float pale=smoothstep(-.2,.9,-sin(ph))*calm;
  vec3 grain=mix(vec3(.020,.018,.027),vec3(.062,.054,.080),clamp(pale*.75+.25*n1,0.,1.))*(.72+.56*fine);
  float NV=max(dot(N,V),0.),graze=1.-NV;graze*=graze;graze*=graze;
  vec3 R=reflect(-V,N);
  float toWest=max(dot(R,WEST),0.);
  vec3 c=grain*(vec3(.30,.20,.56)*(.55+.45*N.y)+vec3(.55,.38,1.02)*max(dot(N,vec3(-.532,.790,.305)),0.)*1.15);
  c+=grain*vec3(2.6,.80,.38)*max(dot(N,WEST),0.)*2.;
  c+=vec3(.58,.175,.130)*pow(toWest,8.)*(.012+.155*graze);
  c+=vec3(1.,.36,.20)*pow(toWest,90.)*.12*graze;
  c+=grain*vec3(.72,.52,1.5)*(uGlow*1.3+uFlash*2.5)*(.4+.6*N.y);
  c+=grain*vec3(.70,.95,1.75)*uRift*1.35*N.y;
  for(int i=0;i<2;i++){
    vec3 L=uStrike[i].xyz-vP;float d2=dot(L,L);
    c+=(grain*5.+.05*fused)*vec3(.62,.48,1.02)*uStrike[i].w*max(dot(N,L)/sqrt(d2+.0001),0.)/(.22+d2*1.5);
  }

  // The low light passes through standing glass and lies down in front of it.
  float shade=0.,caustic=0.;
  for(int i=0;i<${SITES};i++){
    vec2 e=q-uMound[i].xy;
    if(uSite[i].w>.01&&e.y>0.&&e.y<3.4){
      float w=e.x-.12*e.y,m=uSite[i].w*exp(-e.y*.85)*smoothstep(0.,.12,e.y),k=w*w/(1.+e.y*1.4);
      shade=max(shade,m*exp(-k*70.));caustic+=m*exp(-k*900.);
    }
  }
  c*=1.-.55*shade;
  c+=vec3(.085,.080,.090)*caustic*(.5+.5*fine);

  float F=.05+.95*graze;
  c=mix(c,heavens(R)*(.10+.80*F)+vec3(.003,.005,.004),fused*.86);

  // Single grains that happen to face a light.
  if(away<13.){
    vec2 g=q*82.,id=floor(g);float k=grit(id);
    if(k>.982){
      float at=1.-smoothstep(.10,.44,length(fract(g)-.5)),turn=grit(id+17.);
      float lit=.035+uFlash*.9+uGlow*.16+uRift*.42*smoothstep(.3,1.,sin(uTime*.6+turn*30.));
      c+=vec3(.72,.66,1.05)*at*lit*(.4+turn)*(1.-smoothstep(8.,13.,away))*(1.-fused);
    }
  }

  // Thin snakes of sand run ahead of the wind.
  vec2 v=vec2(dot(q,WAY),dot(q,vec2(-WAY.y,WAY.x)));
  float snake=smoothstep(.52,.80,texture2D(uMap,vec2(v.x*.11-uTime*.085,v.y*.72+n1*.35)).b);
  c+=vec3(.070,.043,.068)*snake*(.35+.65*n2)*(1.-smoothstep(12.,26.,away))*(1.-.7*uRift);

  c+=vec3(1.,.15,.06)*vFire.x*(.035+grain*5.);
  float melt=vFire.y*(.62+.70*fine);
  c=mix(c,ember(melt),smoothstep(.08,.5,melt));
  c*=1.-.55*vFire.w*(1.-smoothstep(.1,.5,vFire.x));
  gl_FragColor=vec4(settle(haze(c,vP))+(grit(gl_FragCoord.xy)-.5)*.0016,1.);
  #include <colorspace_fragment>
}
`;

// Each glass tube is a line of centres that swells outwards as its turn to
// grow arrives. Nothing is rebuilt while the forest grows. — Claude Opus 5.6
const GLASS_VERT=`
attribute vec4 aTube;
uniform float uGrow,uThick;
varying vec3 vP;
varying vec3 vN;
varying vec4 vTube;
void main(){
  float front=smoothstep(0.,aTube.y<1.?.10:.20,uGrow-aTube.y);
  float r=aTube.x*front*(1.+(uThick-1.)*(1.-.45*aTube.z));
  vec4 w=modelMatrix*vec4(position+normal*r,1.);
  vTube=vec4(r,aTube.yzw);vP=w.xyz;vN=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
// Glass without a picture of what is behind it: a rod of glass bends light
// twice, so the ray is bent twice and looked up in the summary of the sky. That
// gives true dark sides and a bright inverted heart. — Claude Opus 5.6
const GLASS_FRAG=SKY+`
uniform float uGrow,uSize,uHeat,uSnap,uHue,uJolt,uMemory,uCorona,uFresh;
uniform vec4 uPulse,uSeed;
varying vec3 vP;
varying vec3 vN;
varying vec4 vTube;
vec3 around(vec3 d){
  vec3 g=vec3(.012,.009,.017)+vec3(.032,.011,.011)*smoothstep(-.3,0.,d.y);
  return mix(g,heavens(d),smoothstep(-.05,.01,d.y+.03));
}
void main(){
  float order=vTube.y,along=vTube.z;
  vec2 skin=vec2(vTube.w*2.,along*2.6+order*4.);
  vec4 m=texture2D(uMap,skin*vec2(1.,.33)),w=texture2D(uMap,skin*vec2(2.,.9)+.4);
  // An old stump ends in a jagged, hollow rim until lightning heals it.
  if(order<.345&&along>1.-uSnap*(.03+.50*m.b*m.b))discard;
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
  if(!gl_FrontFacing)N=-N;
  N=normalize(N+(vec3(m.b,w.b,m.a)-.5)*.55);
  float nv=clamp(dot(N,V),0.,1.),edge=1.-nv,e3=edge*edge*edge,F=.04+.96*e3*edge*edge;
  float chord=2.*vTube.x*uSize*nv/.07;
  chord=2.2*(1.-exp(-chord/2.2));
  float hue=clamp(uHue+(order-1.)*.28+(w.b-.5)*.7,0.,1.);
  vec3 tint=mix(vec3(.87,.46,.78),vec3(.50,.95,.17),hue),body=exp(-tint*1.5);
  vec3 bent=refract(-V,N,.685);
  vec3 c=around(normalize(2.*bent+V))*exp(-tint*chord)*1.15;
  c+=body*(vec3(.036,.030,.052)+vec3(.12,.08,.20)*uGlow+vec3(.34,.27,.52)*uFlash+vec3(.05,.08,.15)*uRift)
    *(.35+.65*w.r)*min(chord,1.5)*.6;
  vec3 R=reflect(-V,N);
  c+=around(R)*F*1.1;
  float side=-V.x/max(V.z,.1)+.11;
  c+=dusk(.02,side)*e3*.26+vec3(.045,.034,.085)*edge*edge;
  c+=body*smoothstep(.80,.92,w.a)*.16*nv;
  for(int i=0;i<2;i++){
    vec3 L=uStrike[i].xyz-vP;float d2=dot(L,L);
    c+=(vec3(.75,.66,1.10)*pow(max(dot(R,L)/sqrt(d2+.0001),0.),36.)*1.6+body*.22)*uStrike[i].w/(.35+d2);
  }
  // Glass that has carried a bolt keeps a little of it, moving slowly upwards.
  float drift=.5+.5*sin(uTime*.8-order*3.4-along*2.);
  c+=mix(body,vec3(.40,.28,.95),.35)*uMemory*(.055+.16*drift*drift*drift)*(.35+nv);
  if(uPulse.w>=0.){
    float a=max(uPulse.w-distance(vP,uPulse.xyz)*.22,0.);
    float run=(1.-exp(-a*24.))*exp(-a*2.3)*uJolt,n2=nv*nv;
    c+=(vec3(.62,.42,1.25)*(.45+.80*n2)*(.65+.7*w.b)+vec3(1.3,1.2,1.4)*n2*n2*n2*1.5)*run;
  }
  float tip=smoothstep(.5,1.,along)*step(1.,order);
  c+=vec3(.45,.27,1.25)*uCorona*(tip*.85+edge*edge*.30);
  float hot=uHeat*(.70+.5*clamp(vTube.x*uSize/.06,0.,1.))+uFresh*exp(-max(uGrow-order,0.)*5.)*step(.9,order);
  float on=smoothstep(.06,.46,hot);
  c=mix(c,ember(hot*(.80+.34*w.b))*(.60+.40*nv),on*.93);
  // The oldest stump is clear enough, just there, to show what it holds.
  float alpha=1.;
  if(uSeed.w>0.){
    vec3 e=uSeed.xyz-cameraPosition;float miss=length(e+V*dot(e,-V));
    float window=1.-smoothstep(.055,.15,miss);
    if(!gl_FrontFacing&&window>.01)discard;
    alpha=mix(1.-window*uSeed.w*(.86-.6*F),1.,on);
  }
  gl_FragColor=vec4(settle(haze(c,vP)),alpha);
  #include <colorspace_fragment>
}
`;

// One ribbon shader serves the bolts, the trail behind the hand and the threads
// of static between trees. — Claude Opus 5.6
const RIBBON_VERT=HEAP+`
attribute vec3 aWay;
attribute vec4 aLine;
attribute vec4 aWhen;
uniform float uT,uKind;
varying vec4 vLine;
varying vec4 vWhen;
void main(){
  vec3 p=position;
  if(aWhen.w>.5)p.y+=heap(p.xz);
  else if(uKind<.5){
    float cool=clamp(uT-aWhen.y,0.,2.);
    p+=vec3(.9,.06,.25)*cool*cool*.030*(1.+.7*sin(aLine.w*5.));
  }else if(uKind>1.5){
    p+=vec3(sin(uT*.9+aWhen.y*9.+aLine.w*2.),sin(uT*1.3+aWhen.y*5.+aLine.w*3.),0.)*.022*sin(3.1416*aWhen.x);
  }
  vec3 side=cross(aWay,aWhen.w>.5?vec3(0.,1.,0.):normalize(cameraPosition-p));
  p+=side/max(length(side),.0001)*aLine.x*aLine.y;
  vLine=aLine;vWhen=aWhen;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`;
const RIBBON_FRAG=SKY+`
uniform float uT,uKind,uPower;
varying vec4 vLine;
varying vec4 vWhen;
void main(){
  float x=vLine.x*vLine.x,core=exp(-x*150.),sheath=exp(-x*20.),halo=(1.-x)*(1.-x);
  halo*=halo;sheath*=1.-x;
  vec3 c;
  if(uKind<.5){
    // A dim leader feels its way down, then the real current runs once. There
    // is no second blink. The channel cools into beads instead.
    float ta=uT-vWhen.x,ts=uT-vWhen.y;
    if(ta<0.)discard;
    float lead=(.10+1.1*exp(-ta*15.))*(1.-smoothstep(0.,.05,ts)),run=0.,late=0.;
    if(ts>0.){
      run=(1.-exp(-ts*50.))*exp(-ts*5.2/vWhen.z);
      late=smoothstep(.10,.5,ts)*exp(-ts*1.5/vWhen.z)*smoothstep(.44,.60,textureLod(uMap,vec2(vLine.w*.9,.37),0.).b)*.55;
    }
    c=vec3(.50,.36,1.)*(core*.9+sheath*.35+halo*.05)*lead;
    c+=(vec3(1.,.97,1.)*core*1.5+vec3(.66,.50,1.)*sheath*.75+vec3(.40,.24,.95)*halo*.18)*run*uPower;
    c+=mix(vec3(.85,.42,.95),vec3(.90,.16,.16),smoothstep(.3,1.6,ts))*(core*.8+sheath*.22)*late;
  }else if(uKind<1.5){
    float bead=.5+.5*sin(vLine.w*46.-uT*5.);bead*=bead;bead*=bead;
    float stray=textureLod(uMap,vec2(vLine.w*.7-uT*.05,.71),0.).b;
    c=vec3(.52,.38,1.)*(core*(.22+1.2*bead)+sheath*(.10+.34*stray))*uPower;
  }else if(uKind<2.5){
    float w=(vWhen.x-fract(uT*.21+vWhen.y))*13.,pearl=exp(-w*w);
    c=vec3(.36,.24,.90)*(core*.34+sheath*.05)+vec3(.86,.76,1.10)*(core+sheath*.22)*pearl;
    c*=uPower;
  }else{
    float lip=1.-smoothstep(.04,.20,abs(abs(vLine.x)-.73));
    vec3 amber=mix(vec3(.98,.25,.06),vec3(1.,.80,.23),vWhen.z);
    c=amber*(.37*core+.32*sheath+.36*halo+.30*lip);
  }
  gl_FragColor=vec4(c*vLine.z,1.);
  #include <colorspace_fragment>
}
`;

// Sand standing on end. A dense patch of lines belongs to a tile of ground that
// repeats, so the hand always has plenty of them but no line ever slides with
// it. A second set is spread wide for wakes and for the great discharge.
// — Claude Opus 5.6
const STATIC_VERT=HEAP+`
attribute vec4 aHome;
attribute vec4 aBead;
uniform sampler2D uLand;
uniform vec4 uTouch[10];
uniform vec4 uAnchor;
uniform float uTime;
varying vec3 vP;
varying vec3 vN;
varying vec2 vCharge;
float landAt(vec2 p){
  vec2 g=(p-vec2(${LAND_X.toFixed(1)},${LAND_Z.toFixed(1)}))/vec2(${LAND_W.toFixed(1)},${LAND_D.toFixed(1)})*vec2(${LAND_NX.toFixed(1)},${LAND_NZ.toFixed(1)})-.5;
  g=clamp(g,vec2(0.),vec2(${(LAND_NX-1.01).toFixed(2)},${(LAND_NZ-1.01).toFixed(2)}));
  ivec2 i=ivec2(floor(g));vec2 f=fract(g);
  float a=texelFetch(uLand,i,0).r,b=texelFetch(uLand,i+ivec2(1,0),0).r;
  float c=texelFetch(uLand,i+ivec2(0,1),0).r,d=texelFetch(uLand,i+ivec2(1,1),0).r;
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
void main(){
  vec2 home=aHome.xy;float inside=1.;
  if(aHome.z<.5){
    home+=floor((uAnchor.xy-home)/2.4+.5)*2.4;
    vec2 g=abs(home-uAnchor.xy);
    inside=1.-smoothstep(.85,1.16,max(g.x,g.y));
  }
  float e=uAnchor.z*(.45+.55*aBead.y);vec2 lean=vec2(0.);
  for(int i=0;i<10;i++){
    vec2 g=uTouch[i].xy-home;float k=uTouch[i].z*exp(-dot(g,g)/max(uTouch[i].w,.001));
    e+=k;lean+=g*k;
  }
  e=min(e,1.25)*inside;
  float f=fract(aBead.x+uTime*(.06+.08*aBead.y)),tall=e*(.15+.52*aBead.y*aBead.y);
  vec3 p=vec3(home.x,landAt(home)+heap(home)+.004+f*tall,home.y);
  p.xz+=lean*f*f*.6;
  p.x+=sin(uTime*1.6+aHome.w*40.+f*5.)*.016*f*e;
  vec3 up=normalize(vec3(lean.x*f*1.2,tall+.02,lean.y*f*1.2));
  vec3 a=normalize(cross(up,vec3(.31,.12,.94))),b=cross(up,a);
  float size=aBead.z*smoothstep(.03,.20,e)*sqrt(max(sin(3.14159*f),0.));
  vec3 q=position*size;
  p+=a*q.x+b*q.y+up*q.z*1.9;
  vP=p;vN=a*normal.x+b*normal.y+up*normal.z;
  float beat=.5+.5*sin(uTime*(1.1+aBead.w*1.7)+aBead.w*60.);
  vCharge=vec2(e,beat*beat*beat*beat*beat*beat);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`;
const STATIC_FRAG=SKY+`
varying vec3 vP;
varying vec3 vN;
varying vec2 vCharge;
void main(){
  vec3 N=normalize(vN);
  float k=.6+.4*N.y;
  vec3 c=vec3(.050,.040,.070)*k+vec3(.30,.19,.84)*vCharge.x*(.22+.45*vCharge.y)*k;
  c+=vec3(.80,.74,1.)*vCharge.y*vCharge.x*.34+vec3(.30,.25,.5)*uFlash+vec3(.12,.17,.32)*uRift;
  gl_FragColor=vec4(settle(haze(c,vP)),1.);
  #include <colorspace_fragment>
}
`;

const GRAIN_VERT=`
attribute vec4 aAt;
attribute vec4 aGo;
varying vec3 vP;
varying vec3 vN;
varying float vHeat;
void main(){
  float speed=length(aGo.xyz);
  vec3 up=speed>.01?aGo.xyz/speed:vec3(0.,1.,0.);
  vec3 a=normalize(cross(up,vec3(.13,.31,.94))),b=cross(up,a),q=position*aAt.w;
  vP=aAt.xyz+a*q.x+b*q.y+up*q.z*(1.+min(speed*1.1,3.2));
  vN=a*normal.x+b*normal.y+up*normal.z;vHeat=aGo.w;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}
`;
const GRAIN_FRAG=SKY+`
varying vec3 vP;
varying vec3 vN;
varying float vHeat;
void main(){
  vec3 N=normalize(vN);
  vec3 c=vec3(.075,.055,.085)*(.55+.45*N.y)+heavens(vec3(N.x*.2,.02,-1.))*.10+vec3(.3,.25,.5)*uFlash;
  c=mix(c,ember(vHeat),smoothstep(.05,.3,vHeat));
  gl_FragColor=vec4(settle(haze(c,vP)),1.);
  #include <colorspace_fragment>
}
`;

// Kites: a skin on two spars with a bowed tail. They have no face. What makes
// them alive is how they lean into turns and drink from warm glass.
// — Claude Opus 5.6
const KITE_VERT=`
attribute vec4 aLife;
varying vec3 vP;
varying vec3 vN;
varying vec4 vSkin;
varying float vFeed;
vec3 wing(float u,float v){
  float w=v<.34?pow(max(sin(v/.34*1.5708),0.),.75):mix(1.,.05,pow((v-.34)/.66,.82));
  float x=u*w,s=abs(x),beat=sin(aLife.x-s*1.1);
  return vec3(x*(1.-.10*beat*s),pow(s,1.7)*(beat*.34+.05)+(1.-u*u)*w*.11,.52-v*1.16-.30*pow(s,1.8));
}
void main(){
  float u=position.x,v=position.y,part=position.z,turn=aLife.z;
  vec3 p,n=vec3(0.,1.,0.);
  if(part<.5){
    p=wing(u,v);
    vec3 du=wing(min(u+.04,1.),v)-wing(max(u-.04,-1.),v),dv=wing(u,min(v+.04,1.))-wing(u,max(v-.04,0.));
    n=cross(dv,du);n=length(n)>.00001?normalize(n):vec3(0.,1.,0.);
  }else if(part<1.5){
    float bow=abs(sin(v*14.137));bow*=bow;bow*=bow;
    p=vec3(turn*v*v*1.1+sin(aLife.x*.55-v*7.)*.17*v,-.12*v+sin(aLife.x*.45-v*5.)*.11*v,-.62-2.3*v);
    p.x+=u*(.012+.075*bow*bow)*(1.-.35*v);
  }else{
    float s=part<2.5?-1.:1.;
    p=vec3(s*(.05+.12*v)+u*.007,-(.12+.34*aLife.y)*v*v+.03*sin(aLife.x*.7+s+v*4.)*v,.48+.30*v);
  }
  vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);
  vP=w.xyz;vN=mat3(instanceMatrix)*n;vSkin=vec4(u,v,part,aLife.w);vFeed=aLife.y;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
const KITE_FRAG=SKY+`
varying vec3 vP;
varying vec3 vN;
varying vec4 vSkin;
varying float vFeed;
void main(){
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
  if(dot(N,V)<0.)N=-N;
  float u=vSkin.x,v=vSkin.y,part=vSkin.z,spar=0.;
  vec3 skin=mix(vec3(.60,.52,.68),vec3(.66,.56,.55),vSkin.w);
  if(part<.5){
    spar=max(1.-smoothstep(.02,.07,abs(u)),1.-smoothstep(.010,.034,abs(v-.34-.05*u*u)));
    float rib=abs(fract(v*7.+abs(u)*1.6)-.5);
    skin*=.90+.10*smoothstep(.02,.12,rib);
    skin=mix(skin,vec3(.16,.09,.17),spar*.78);
    skin*=1.-.45*smoothstep(.82,1.,abs(u))*(1.-spar);
  }else skin*=.62;
  vec3 c=skin*(vec3(.115,.092,.180)*(.55+.45*N.y)+heavens(N)*1.3);
  c+=skin*heavens(-V)*.55*(1.-.8*spar);
  c+=skin*(vec3(.34,.27,.52)*uFlash+vec3(.10,.08,.18)*uGlow+vec3(.10,.15,.28)*uRift);
  for(int i=0;i<2;i++){
    vec3 L=uStrike[i].xyz-vP;float d2=dot(L,L);
    c+=skin*vec3(.62,.50,1.)*uStrike[i].w*(.35+.65*abs(dot(N,L))/sqrt(d2+.0001))/(.6+d2);
  }
  // Static drawn in at the whiskers runs back along the body and down the tail.
  float where=part<.5?v:(part<1.5?1.+v*2.:-v*.4),sip=.5+.5*sin(where*7.-uTime*3.4);
  sip*=sip;sip*=sip;
  c+=vec3(.50,.32,1.15)*vFeed*sip*(part<.5?(.16+.6*spar):.85);
  gl_FragColor=vec4(settle(haze(c,vP)),1.);
  #include <colorspace_fragment>
}
`;

const SEED_VERT=`
attribute float aRib;
varying vec3 vP;
varying vec3 vN;
varying float vRib;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz;vN=mat3(modelMatrix)*normal;vRib=aRib;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
const SEED_FRAG=SKY+`
varying vec3 vP;
varying vec3 vN;
varying float vRib;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);
  float nv=max(dot(N,V),0.),beat=.5+.5*sin(uTime*1.5708);beat*=beat;
  vec3 core=vec3(1.,.451,.063)*(.42+.55*beat)*(.45+.75*nv);
  vec3 rib=vec3(.105,.042,.016)*(.8+1.4*N.y*N.y)+heavens(reflect(-V,N))*vec3(.9,.6,.4)*.35+vec3(.20,.08,.015)*beat*.35;
  gl_FragColor=vec4(settle(mix(core,rib,vRib)),1.);
  #include <colorspace_fragment>
}
`;

export function create({scene,random,glow,zonePlay=true}){
  const eye=new T.Vector3(0,0,8);

  // ---------------------------------------------------------------- noise
  const perm=new Uint8Array(512),GX=new Float32Array(16),GY=new Float32Array(16);
  for(let i=0;i<256;i++)perm[i]=i;
  for(let i=255;i>0;i--){const j=Math.floor(random()*(i+1)),k=perm[i];perm[i]=perm[j];perm[j]=k;}
  for(let i=0;i<256;i++)perm[i+256]=perm[i];
  for(let i=0;i<16;i++){GX[i]=Math.cos(i/16*TAU);GY[i]=Math.sin(i/16*TAU);}
  const ease=t=>t*t*t*(t*(t*6-15)+10);
  function perlin(x,y,period=256){
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    const i0=((i%period)+period)%period,j0=((j%period)+period)%period,i1=(i0+1)%period,j1=(j0+1)%period;
    const a=perm[perm[i0]+j0]&15,b=perm[perm[i1]+j0]&15,c=perm[perm[i0]+j1]&15,d=perm[perm[i1]+j1]&15,s=ease(u);
    return 1.4*mix(mix(GX[a]*u+GY[a]*v,GX[b]*(u-1)+GY[b]*v,s),mix(GX[c]*u+GY[c]*(v-1),GX[d]*(u-1)+GY[d]*(v-1),s),ease(v));
  }
  function fbm(u,v,cells,octaves){
    let sum=0,amp=1,all=0;
    for(let o=0;o<octaves;o++){sum+=amp*perlin(u*cells,v*cells,cells);all+=amp;amp*=.5;cells*=2;}
    return sum/all;
  }
  // A dome in every cell. Hanging cloud is made of these. — Claude Opus 5.6
  function domes(u,v,cells){
    const x=u*cells,y=v*cells,i=Math.floor(x),j=Math.floor(y);
    let best=9;
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
      const h=perm[perm[(i+a+cells)%cells]+(j+b+cells)%cells],k=perm[h+57];
      const dx=i+a+h/255-x,dy=j+b+k/255-y;
      best=Math.min(best,dx*dx+dy*dy);
    }
    return Math.sqrt(Math.max(0,1-best*.92));
  }
  const map=(()=>{
    const n=256,rgba=new Uint8Array(n*n*4),byte=v=>Math.round(255*clamp(v,0,1));
    for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k+=4){
      const u=x/n,v=y/n;
      rgba[k]=byte(.60*domes(u,v,5)+.40*(.5+.6*fbm(u,v,3,3)));
      rgba[k+1]=byte(.50*domes(u,v,10)+.28*domes(u,v,21)+.22*(.5+.6*fbm(u,v,7,2)));
      rgba[k+2]=byte(.5+.62*fbm(u,v,6,4));
      rgba[k+3]=byte(.5+.60*fbm(u,v,40,2));
    }
    const t=new T.DataTexture(rgba,n,n);
    t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;
    return t;
  })();

  // ---------------------------------------------------------------- land
  // Wind dunes: a long climb, a crisp crest and a short slip face. Their crests
  // run away from us and lead the eye to the slit of light. — Claude Opus 5.6
  function crest(t){
    t-=Math.floor(t);
    if(t<.7){const u=t/.7;return u*u*(3-2*u)*.78+u*u*.22;}
    return Math.pow((1-t)/.3,1.55);
  }
  function dune(x,z){
    const bend=perlin(x*.16+4.1,z*.16+9.3)*1.5+perlin(x*.42+1.7,z*.42+2)*.35,far=smooth(-4,-16,z);
    const size=.24+.12*perlin(x*.21+7.2,z*.21+.4)+.18*far;
    let y=size*crest((x+.42*z+bend*1.6)/3.1+.18);
    if(far>0)y+=far*.92*crest((x*.8-.25*z+bend*1.1)/9+.3);
    y+=.045*perlin(x*.9+.3,z*.9+5.1);
    y+=.34*bell((x+3.5)/1.1)*bell((z-2.4)/1.2);
    return y-.10;
  }
  const land=(x,z)=>FLOOR+FALL*z+dune(x,z);

  const mound=[],site=[];
  for(let i=0;i<=SITES;i++){mound.push(new T.Vector4(0,-40,0,.9));site.push(new T.Vector4());}
  const HAND_HEAP=SITES;
  function heapAt(x,z){
    let y=0;
    for(let i=0;i<=SITES;i++){
      const m=mound[i],a=x-m.x,b=z-m.y,q=a*a+b*b;
      if(q>5)continue;
      const k=Math.max(0,1-Math.sqrt(q)/m.w);
      y+=m.z*k*k+site[i].x*(-.13*Math.exp(-q*5.5)+.07*Math.exp(-(a-.85)*(a-.85)*1.9-b*b*9));
    }
    return y;
  }
  const ground=(x,z)=>land(x,z)+heapAt(x,z);

  const air={
    uTime:{value:0},uFlash:{value:0},uRift:{value:0},uGlow:{value:0},uMap:{value:map},
    uStrike:{value:[new T.Vector4(0,-9,0,0),new T.Vector4(0,-9,0,0)]}
  };
  const relief={uMound:{value:mound},uSite:{value:site}};
  const rings=[0,1,2].map(()=>new T.Vector4(0,0,-9,0));
  const still=mesh=>{mesh.frustumCulled=false;scene.add(mesh);return mesh;};

  // One unbroken sheet of sand. It is fine where strikes land and widens with
  // distance, so there is no seam between the stage and the horizon.
  // — Claude Opus 5.6
  (()=>{
    const core=120,wing=22,cols=core+1+wing*2,rows=[];
    for(let i=0;i<14;i++)rows.push(mix(7.7,2.6,i/14));
    for(let i=0;i<=91;i++)rows.push(mix(2.6,-4.2,i/91));
    for(let i=1;i<=48;i++)rows.push(-4.2-45.8*(Math.pow(1.085,i)-1)/(Math.pow(1.085,48)-1));
    const count=rows.length*cols,position=new Float32Array(count*3),shape=new Float32Array(count*3);
    const index=new Uint16Array((rows.length-1)*(cols-1)*6),e=.035;
    let n=0,k=0;
    rows.forEach((z,j)=>{
      const middle=4.2*Math.max(1,(8-z)/12.5),edge=Math.max(middle+1.5,1.08*(8-z)+1.2);
      for(let i=0;i<cols;i++,n++){
        const a=i-wing-core/2;
        let x=Math.min(Math.abs(a),core/2)/(core/2)*middle;
        const out=Math.abs(a)-core/2;
        if(out>0)x=middle+(edge-middle)*Math.pow(out/wing,1.7);
        if(a<0)x=-x;
        const y=land(x,z);
        position[n*3]=x;position[n*3+2]=z;
        shape[n*3]=y;shape[n*3+1]=(land(x+e,z)-y)/e;shape[n*3+2]=(land(x,z+e)-y)/e;
        if(j<rows.length-1&&i<cols-1){
          const c=n+cols;
          index[k++]=n;index[k++]=n+1;index[k++]=c;index[k++]=n+1;index[k++]=c+1;index[k++]=c;
        }
      }
    });
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(position,3));
    geometry.setAttribute('aLand',new T.BufferAttribute(shape,3));
    geometry.setIndex(new T.BufferAttribute(index,1));
    still(new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...air,...relief,uRing:{value:rings}},vertexShader:SAND_VERT,fragmentShader:SAND_FRAG
    })));
  })();

  const cells=[0,1,2,3].map(()=>new T.Vector4(0,3,0,.6)),swell=new T.Vector4(0,2.4,0,0);
  const dome=still(new T.Mesh(new T.SphereGeometry(40,36,24),new T.ShaderMaterial({
    uniforms:{...air,uCell:{value:cells},uSwell:{value:swell}},
    vertexShader:DOME_VERT,fragmentShader:DOME_FRAG,side:T.BackSide,depthWrite:false
  })));
  // The sky is the costliest surface, so it is drawn last of the solid things
  // and only where nothing stands in front of it. — Claude Opus 5.6
  dome.renderOrder=5;

  // ---------------------------------------------------------------- glass
  // A fulgurite is a cast of a lightning bolt. Below: a hollow trunk standing on
  // the roots it melted into the dune. Above, after more strikes: the same bolt
  // branching upwards. So each tree is a frozen flash. — Claude Opus 5.6
  function growGlass(look){
    const P=[],N=[],U=[],I=[],joints=[];
    const joint=(p,parent,order)=>joints.push(p.x,p.y,p.z,parent,order)/5-1;
    const roll=amount=>(random()-.5)*2*amount;
    function wander(from,dir,length,count,kink,lift=0){
      const out=[from.clone()],home=dir.clone().normalize(),d=new T.Vector3();
      for(let i=1;i<=count;i++){
        d.set(home.x+roll(kink),home.y+roll(kink)+lift*i/count,home.z+roll(kink)).normalize();
        out.push(out[i-1].clone().addScaledVector(d,length/count*(.75+.5*random())));
      }
      return out;
    }
    function tube(points,r0,r1,o0,o1,sides,open=false){
      const curve=new T.CatmullRomCurve3(points,false,'centripetal');
      const count=Math.max(5,Math.round((points.length-1)*2.4)),start=P.length/3,knob=random()*50;
      const c=new T.Vector3(),along=new T.Vector3(),side=new T.Vector3(),other=new T.Vector3();
      curve.getTangent(0,along);
      side.set(Math.abs(along.y)>.7?1:0,Math.abs(along.y)>.7?0:1,0);
      for(let i=0;i<=count;i++){
        const t=i/count;
        curve.getPoint(t,c);curve.getTangent(t,along);
        side.addScaledVector(along,-side.dot(along)).normalize();other.crossVectors(along,side);
        let r=mix(r0,r1,Math.pow(t,.8))*(1+.30*perlin(t*points.length*1.3+knob,knob*.7));
        if(!open)r*=Math.sqrt(Math.max(0,1-Math.pow(t,9)));
        for(let a=0;a<=sides;a++){
          const x=Math.cos(a/sides*TAU),y=Math.sin(a/sides*TAU);
          const lump=1+.16*perlin(x*1.3+knob,y*1.3+t*points.length*1.7);
          P.push(c.x,c.y,c.z);N.push(side.x*x+other.x*y,side.y*x+other.y*y,side.z*x+other.z*y);
          U.push(r*lump,mix(o0,o1,t),t,a/sides);
          if(i<count&&a<sides){
            const v=start+i*(sides+1)+a,w=v+sides+1;
            I.push(v,v+1,w,v+1,w+1,w);
          }
        }
      }
    }
    function limb(from,dir,length,count,kink,lift,r0,r1,o0,o1,sides,parent){
      const points=wander(from,dir,length,count,kink,lift),ids=[];
      tube(points,r0,r1,o0,o1,sides);
      for(let i=1,last=parent;i<points.length;i++)ids.push(last=joint(points[i],last,mix(o0,o1,i/(points.length-1))));
      return {points,ids};
    }
    const {height,girth,spread,crown}=look;
    const trunk=wander(new T.Vector3(0,-.18,0),new T.Vector3(roll(.13),1,roll(.10)),height+.18,5,.12);
    trunk[5].y=height;
    tube(trunk,girth*1.3,girth*.82,.34,0,11,true);
    const neck=trunk[5],heart=trunk[3].clone().lerp(trunk[4],.2);
    joint(neck,-1,0);
    const spine=[trunk[4],trunk[3],trunk[2],trunk[1]];

    for(let i=0;i<6;i++){
      const a=(i+.35*random())/6*TAU,x=Math.cos(a),z=Math.sin(a),out=spread*(.75+.5*random());
      const h=height*(.26+.40*random()),at=(h+.18)/(height+.18)*5,k=Math.min(4,Math.floor(at));
      const from=trunk[k].clone().lerp(trunk[k+1],at-k);
      const leg=(d,y)=>new T.Vector3(from.x+x*out*d+roll(.022),y,from.z+z*out*d+roll(.022));
      tube([from,leg(.30,h*.76),leg(.62,h*.36+.03),leg(.92,-.04),leg(1.12,-.24)],girth*.60,girth*.20,.36,1,7);
    }
    for(let i=0;i<5;i++){
      const a=(i+.5*random())/4*TAU,tilt=.55+.45*random();
      const dir=i?new T.Vector3(Math.cos(a)*Math.sin(tilt),Math.cos(tilt),Math.sin(a)*Math.sin(tilt)*.8)
        :new T.Vector3(roll(.18),1,roll(.14));
      const main=limb(neck,dir,crown*(i?.55+.3*random():.82),6,.34,.25,girth*(i?.56:.80),girth*.24,1,2,8,0);
      for(let t=0;t<3;t++){
        const j=1+t+(random()<.5?1:0),o=mix(1,2,(j+1)/6);
        const out=dir.clone().add(new T.Vector3(roll(1),roll(.5)+.15,roll(.8)));
        limb(main.points[j+1],out,.15+.16*random(),3,.35,.1,girth*.27,girth*.06,o,Math.min(3,o+.45),5,main.ids[j]);
      }
      for(let f=0;f<2;f++){
        const swing=(f?1:-1)*(.35+.4*random());
        const out=new T.Vector3(dir.x*Math.cos(swing)-dir.y*Math.sin(swing),dir.x*Math.sin(swing)+dir.y*Math.cos(swing)+.15,dir.z+roll(.4));
        const fork=limb(main.points[6],out,crown*(.32+.2*random()),4,.36,.2,girth*.26,girth*.07,2,3,6,main.ids[5]);
        if(random()<.75)limb(fork.points[2],out.clone().add(new T.Vector3(roll(1),roll(.6),roll(.8))),.14+.1*random(),3,.35,.1,
          girth*.14,girth*.05,2.5,3,4,fork.ids[1]);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(P,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(N,3));
    geometry.setAttribute('aTube',new T.Float32BufferAttribute(U,4));
    geometry.setIndex(I);
    return {geometry,joints:Float32Array.from(joints),count:joints.length/5,spine,heart};
  }
  function glassMesh(form,values){
    const uniforms={...air,uGrow:{value:0},uThick:{value:1},uSize:{value:1},uHeat:{value:0},uSnap:{value:0},uHue:{value:.3},
      uJolt:{value:0},uMemory:{value:0},uCorona:{value:0},uFresh:{value:0},
      uPulse:{value:new T.Vector4(0,0,0,-1)},uSeed:{value:new T.Vector4()}};
    for(const key in values)uniforms[key].value=values[key];
    const mesh=still(new T.Mesh(form.geometry,new T.ShaderMaterial({
      uniforms,vertexShader:GLASS_VERT,fragmentShader:GLASS_FRAG,side:T.DoubleSide,transparent:true,forceSinglePass:true
    })));
    return {mesh,uniforms};
  }

  const glass=[];
  for(let i=0;i<SITES;i++){
    const old=STUMPS[i];
    const look=old||{height:.54+.15*random(),girth:.050+.018*random(),spread:.34+.15*random(),crown:.62+.22*random()};
    const form=growGlass(look),hue=old?old.hue:random()*.9;
    const g={i,old:!!old,look,...form,...glassMesh(form,{uHue:hue}),state:FREE,clock:0,x:0,y:0,z:0,scale:1,turn:random()*TAU,
      grow:0,goal:0,thick:1,fat:1,heat:0,memory:0,snap:0,corona:0,near:0,heap:0,from:0,tall:0,moat:0,fused:0,
      strokeAt:0,lead:1,due:-1,duePower:0,pulseAt:-9,jolt:0,made:0,power:0};
    if(old){
      Object.assign(g,{state:STANDING,x:old.x,z:old.z,y:land(old.x,old.z),scale:old.scale,grow:old.grow,goal:old.grow,
        snap:1,moat:.8,fused:.55,memory:.16,turn:i*1.9+.4});
    }
    seat(g);
    glass.push(g);
  }
  function seat(g){
    g.mesh.position.set(g.x,g.y,g.z);g.mesh.rotation.y=g.turn;g.mesh.scale.setScalar(g.scale);
    g.uniforms.uSize.value=g.scale;g.mesh.visible=g.state!==FREE;
  }

  // Old glass leans in from the left edge, close to us. — Claude Opus 5.6
  const frameGlass=(()=>{
    const form=growGlass({height:.70,girth:.075,spread:.44,crown:.78});
    const g=glassMesh(form,{uGrow:2.55,uThick:1.15,uSize:1.75,uHue:.42,uMemory:.10});
    g.mesh.position.set(-3.36,land(-3.36,2.1)-.04,2.1);g.mesh.scale.setScalar(1.75);g.mesh.rotation.set(0,2.2,-.10);
    return g;
  })();

  // The seed: amber behind six dark ribs, sealed in the oldest stump.
  const seed=(()=>{
    const profile=t=>.052*Math.pow(Math.sin(Math.PI*Math.pow(t,.72)),.9)*(1-.25*t);
    const P=[],N=[],R=[],I=[];
    const add=(fn,rows,cols,rib)=>{
      const start=P.length/3,p=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
      for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
        const u=i/rows,v=j/cols,e=.004;
        fn(u,v,p);fn(Math.min(1,u+e),v,a);fn(Math.max(0,u-e),v,b);a.sub(b);
        const c=new T.Vector3(),d=new T.Vector3();
        fn(u,v+e,c);fn(u,v-e,d);c.sub(d).cross(a);
        if(c.lengthSq()<1e-14)c.set(0,i?1:-1,0);
        c.normalize();P.push(p.x,p.y,p.z);N.push(c.x,c.y,c.z);R.push(rib);
        if(i<rows&&j<cols){const k=start+i*(cols+1)+j,w=k+cols+1;I.push(k,w,k+1,k+1,w,w+1);}
      }
    };
    add((u,v,p)=>{const r=profile(clamp(u,.001,.999))*.93;p.set(Math.cos(v*TAU)*r,u*.18-.09,Math.sin(v*TAU)*r);},20,18,0);
    for(let k=0;k<6;k++){
      const a=k/6*TAU,x=Math.cos(a),z=Math.sin(a);
      add((u,v,p)=>{
        const r=profile(clamp(u,.001,.999)),w=.0075*Math.sqrt(Math.max(0,Math.sin(Math.PI*clamp(u,.01,.99)))),s=Math.sin(v*TAU)*w,o=Math.cos(v*TAU)*w;
        p.set(x*(r+o)-z*s,u*.186-.093,z*(r+o)+x*s);
      },14,5,1);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(P,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(N,3));
    geometry.setAttribute('aRib',new T.Float32BufferAttribute(R,1));
    geometry.setIndex(I);
    return still(new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:air,vertexShader:SEED_VERT,fragmentShader:SEED_FRAG,side:T.DoubleSide})));
  })();
  const spot=new T.Vector3();
  function outOf(g,x,y,z){ // a place in a tree's own frame, out in the world
    const c=Math.cos(g.turn),s=Math.sin(g.turn);
    return spot.set(g.x+(x*c+z*s)*g.scale,g.y+y*g.scale,g.z+(z*c-x*s)*g.scale);
  }
  let clarity=.42;
  const oldest=glass[0];
  seed.position.copy(outOf(oldest,oldest.heart.x,oldest.heart.y,oldest.heart.z));
  seed.rotation.z=.16;
  oldest.uniforms.uSeed.value.set(seed.position.x,seed.position.y,seed.position.z,clarity);

  // ---------------------------------------------------------------- ribbons
  function ribbon(max,kind){
    const at=new Float32Array(max*6),way=new Float32Array(max*6),line=new Float32Array(max*8),when=new Float32Array(max*8);
    const strip=new Uint16Array(max),index=new Uint16Array(max*6),geometry=new T.BufferGeometry(),parts=[];
    for(const [name,array,size] of [['position',at,3],['aWay',way,3],['aLine',line,4],['aWhen',when,4]]){
      const a=new T.BufferAttribute(array,size);a.setUsage(T.DynamicDrawUsage);geometry.setAttribute(name,a);parts.push(a);
    }
    const order=new T.BufferAttribute(index,1);order.setUsage(T.DynamicDrawUsage);geometry.setIndex(order);parts.push(order);
    geometry.setDrawRange(0,0);
    const uniforms={...air,...relief,uKind:{value:kind},uT:{value:0},uPower:{value:1}};
    const mesh=still(new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader:RIBBON_VERT,fragmentShader:RIBBON_FRAG,
      side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true})));
    mesh.renderOrder=4;
    let n=0,id=0,run=0;
    return {mesh,uniforms,
      clear(){n=0;id=0;run=0;},
      cut(){id++;run=0;},
      put(x,y,z,width,light,arrive,stroke,linger=1,lie=0){
        if(n>=max)return;
        const k=n*6,o=k-6,m=n*8;
        if(n&&strip[n-1]===id)run+=Math.hypot(x-at[o],y-at[o+1],z-at[o+2]);
        strip[n]=id;
        at[k]=at[k+3]=x;at[k+1]=at[k+4]=y;at[k+2]=at[k+5]=z;
        for(let s=0;s<8;s+=4){
          line[m+s]=s?1:-1;line[m+s+1]=width;line[m+s+2]=light;line[m+s+3]=run;
          when[m+s]=arrive;when[m+s+1]=stroke;when[m+s+2]=linger;when[m+s+3]=lie;
        }
        n++;
      },
      close(){
        let q=0;
        for(let i=0;i<n;i++){
          const a=i&&strip[i-1]===strip[i]?i-1:i,b=i<n-1&&strip[i+1]===strip[i]?i+1:i,k=i*6;
          for(let c=0;c<3;c++)way[k+c]=way[k+c+3]=at[b*6+c]-at[a*6+c];
          if(b!==i){const v=i*2;index[q++]=v;index[q++]=v+1;index[q++]=v+2;index[q++]=v+1;index[q++]=v+3;index[q++]=v+2;}
        }
        geometry.setDrawRange(0,q);
        for(const p of parts)p.needsUpdate=true;
      }
    };
  }
  const POINTS=1200;
  const bolts=[0,1,2].map(()=>({ribbon:ribbon(POINTS,0),t0:-99}));
  const distant={ribbon:ribbon(260,0),t0:-99};
  const allBolts=[...bolts,distant];
  let nextBolt=0;
  const TRAIL=128,wake=ribbon(TRAIL,1),threads=ribbon(LINKS*12,2);

  // ---------------------------------------------------------------- static
  const touches=Array.from({length:10},()=>new T.Vector4(0,-40,0,.3)),anchor=new T.Vector4(0,-1.5,0,0);
  const chip=new T.TetrahedronGeometry(1);
  (()=>{
    const heights=new Float32Array(LAND_NX*LAND_NZ);
    for(let j=0;j<LAND_NZ;j++)for(let i=0;i<LAND_NX;i++)
      heights[j*LAND_NX+i]=land(LAND_X+(i+.5)/LAND_NX*LAND_W,LAND_Z+(j+.5)/LAND_NZ*LAND_D);
    const relievo=new T.DataTexture(heights,LAND_NX,LAND_NZ,T.RedFormat,T.FloatType);
    relievo.magFilter=relievo.minFilter=T.NearestFilter;relievo.needsUpdate=true;
    const home=[],bead=[];
    const line=(x,z,family,beads)=>{
      const seedling=random(),vigour=random();
      for(let i=0;i<beads;i++){
        home.push(x,z,family,seedling);
        bead.push((i+.7*random())/beads,vigour,.0062+.0062*random(),random());
      }
    };
    for(let i=0;i<225;i++)line(((i%15)+random())/15*2.4,(Math.floor(i/15)+random())/15*2.4,0,9);
    for(let i=0;i<176;i++)line(mix(-4.8,4.8,((i%16)+random())/16),mix(-4.4,2.4,(Math.floor(i/16)+random())/11),1,7);
    const geometry=new T.InstancedBufferGeometry();
    geometry.setAttribute('position',chip.getAttribute('position'));
    geometry.setAttribute('normal',chip.getAttribute('normal'));
    geometry.setAttribute('aHome',new T.InstancedBufferAttribute(new Float32Array(home),4));
    geometry.setAttribute('aBead',new T.InstancedBufferAttribute(new Float32Array(bead),4));
    geometry.instanceCount=home.length/4;
    still(new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...air,...relief,uLand:{value:relievo},uTouch:{value:touches},uAnchor:{value:anchor}},
      vertexShader:STATIC_VERT,fragmentShader:STATIC_FRAG})));
  })();

  // ---------------------------------------------------------------- loose grains
  const GRAINS=340,grain=Array.from({length:GRAINS},()=>({life:0,heat:0,size:0,x:0,y:0,z:0,vx:0,vy:0,vz:0}));
  let nextGrain=0;
  const grainAt=new T.InstancedBufferAttribute(new Float32Array(GRAINS*4),4),grainGo=new T.InstancedBufferAttribute(new Float32Array(GRAINS*4),4);
  const grainShape=new T.InstancedBufferGeometry();
  grainAt.setUsage(T.DynamicDrawUsage);grainGo.setUsage(T.DynamicDrawUsage);
  grainShape.setAttribute('position',chip.getAttribute('position').clone());
  grainShape.setAttribute('normal',chip.getAttribute('normal').clone());
  grainShape.setAttribute('aAt',grainAt);grainShape.setAttribute('aGo',grainGo);
  still(new T.Mesh(grainShape,new T.ShaderMaterial({uniforms:air,vertexShader:GRAIN_VERT,fragmentShader:GRAIN_FRAG})));
  function fling(x,y,z,vx,vy,vz,size,heat,life){
    const g=grain[nextGrain];nextGrain=(nextGrain+1)%GRAINS;
    g.x=x;g.y=y;g.z=z;g.vx=vx;g.vy=vy;g.vz=vz;g.size=size;g.heat=heat;g.life=life;
  }
  function flyGrains(dt){
    const A=grainAt.array,G=grainGo.array;
    let n=0;
    for(const g of grain){
      if(g.life<=0)continue;
      g.life-=dt;
      if(g.heat>.02){g.vy-=2.7*dt;g.heat*=Math.exp(-dt*.95);}
      else{
        // Cold sand is light enough for the wind to own it.
        const hold=1-Math.exp(-dt*1.9);
        g.vx+=(1.05-g.vx)*hold;g.vz+=(.30-g.vz)*hold;g.vy+=(-.16-g.vy)*hold;
      }
      g.x+=g.vx*dt;g.y+=g.vy*dt;g.z+=g.vz*dt;
      const floor=ground(g.x,g.z)+.006;
      if(g.y<floor){g.y=floor;if(g.heat>.02){g.vx*=.4;g.vz*=.4;g.vy=0;g.life=Math.min(g.life,.9);}else g.vy=.10+.1*random();}
      const k=n++*4;
      A[k]=g.x;A[k+1]=g.y;A[k+2]=g.z;A[k+3]=g.size*Math.min(1,Math.max(0,g.life)*3);
      G[k]=g.vx;G[k+1]=g.vy;G[k+2]=g.vz;G[k+3]=g.heat;
    }
    if(!n){A[0]=0;A[1]=-30;A[2]=0;A[3]=.001;G[0]=0;G[1]=1;G[2]=0;G[3]=0;n=1;}
    grainShape.instanceCount=n;grainAt.needsUpdate=grainGo.needsUpdate=true;
  }

  // ---------------------------------------------------------------- kites
  const KITES=10;
  const kites=Array.from({length:KITES},(_,i)=>({p:new T.Vector3(mix(-3.4,3.4,random()),.3+.7*random(),-3-2*random()),v:new T.Vector3(.4,0,0),
    f:new T.Vector3(1,0,0),away:new T.Vector3(),seed:random(),a:i/KITES*TAU,size:.145+.055*random(),phase:random()*TAU,feed:0,fear:0,
    home:-1,think:.5+i*.35,turn:0}));
  const kiteLife=new T.InstancedBufferAttribute(new Float32Array(KITES*4),4);
  const kiteFlock=(()=>{
    const P=[],I=[];
    const patch=(us,vs,part)=>{
      const start=P.length/3;
      for(let j=0;j<=vs;j++)for(let i=0;i<=us;i++){
        P.push(i/us*2-1,j/vs,part);
        if(i<us&&j<vs){const k=start+j*(us+1)+i,w=k+us+1;I.push(k,k+1,w,k+1,w+1,w);}
      }
    };
    patch(14,12,0);patch(1,44,1);patch(1,8,2);patch(1,8,3);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(P,3));
    geometry.setIndex(I);
    kiteLife.setUsage(T.DynamicDrawUsage);geometry.setAttribute('aLife',kiteLife);
    const mesh=new T.InstancedMesh(geometry,new T.ShaderMaterial({uniforms:air,vertexShader:KITE_VERT,fragmentShader:KITE_FRAG,side:T.DoubleSide}),KITES);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return still(mesh);
  })();

  // One soft bloom where the bolt meets the sand.
  const splash=glow('#c3aaff',1.5,0);
  splash.renderOrder=6;scene.add(splash);

  // ---------------------------------------------------------------- views
  // The sheet is the flat picture at z=0, where the hand draws. Comparing the
  // trail with the trees there means "close" is what looks close to the
  // visitor, whatever the real distance. — Claude Opus 5.6
  const outX=(u,z)=>eye.x+(u-eye.x)*(eye.z-z)/eye.z,outY=(v,z)=>eye.y+(v-eye.y)*(eye.z-z)/eye.z;
  const inU=(x,z)=>eye.x+(x-eye.x)*eye.z/(eye.z-z),inV=(y,z)=>eye.y+(y-eye.y)*eye.z/(eye.z-z);
  const sand=new T.Vector3();
  function findSand(u,v){
    const dx=(u-eye.x)/eye.z,dy=(v-eye.y)/eye.z;
    if(dy>.015)return false;
    for(let t=1.3,last=1.1;t<13.1;last=t,t+=.2+t*.02){
      if(eye.y+dy*t<ground(eye.x+dx*t,eye.z-t)){
        let a=last,b=t;
        for(let i=0;i<7;i++){const m=(a+b)/2;if(eye.y+dy*m<ground(eye.x+dx*m,eye.z-m))b=m;else a=m;}
        sand.set(eye.x+dx*b,eye.y+dy*b,eye.z-b);
        return true;
      }
    }
    return false;
  }
  let half=1.86;
  const deck=new T.Vector2();
  function deckAt(u,v,far=4.6){ // the part of the cloud that lies behind a point on the sheet
    const dx=u-eye.x,level=Math.hypot(dx,eye.z),h=(v-eye.y)/level+.03;
    const r=Math.min(far,.74/(Math.max(h,.05)+.06));
    return deck.set(dx/level*r,eye.z/level*r);
  }

  // ---------------------------------------------------------------- the easiest path
  const topOf=g=>(g.grow<1?g.look.height*g.grow:g.look.height+g.look.crown*(.80*Math.min(1,g.grow-1)+.40*Math.max(0,g.grow-2)))*g.scale;
  const ready=g=>g.state===STANDING||g.state===FUSED&&g.clock>1.4;
  const reach=g=>.40+.25*Math.min(3,g.grow)+(g===flower.root ? .88 : 0);
  const linked=(a,b)=>Math.hypot(a.x-b.x,(a.z-b.z)*.7)<reach(a)+reach(b);

  // The guide is what was asked for. The path is what the bolt decides.
  const GUIDE=176,gu=new Float32Array(GUIDE),gv=new Float32Array(GUIDE),gz=new Float32Array(GUIDE);
  let gn=0;
  const impact=new T.Vector3();
  function guide(u,v,z){if(gn<GUIDE){gu[gn]=u;gv[gn]=v;gz[gn++]=z;}}
  function guideTo(u,v,z){
    const a=gu[gn-1],b=gv[gn-1],c=gz[gn-1],n=clamp(Math.ceil(Math.hypot(u-a,v-b)/.12),1,26);
    for(let i=1;i<=n;i++)guide(mix(a,u,i/n),mix(b,v,i/n),mix(c,z,i/n));
  }

  const NODES=420,nx=new Float32Array(NODES),ny=new Float32Array(NODES),nz=new Float32Array(NODES),na=new Float32Array(NODES);
  const nt=new Float32Array(NODES),nm=new Int16Array(NODES);
  let pn=0;
  function node(x,y,z,loose,mark=0){if(pn<NODES){nx[pn]=x;ny[pn]=y;nz[pn]=z;na[pn]=loose;nm[pn++]=mark;}}
  function openAir(i){
    const z=gz[i],x=outX(gu[i],z),floor=ground(x,z)+.02;
    node(x,Math.max(outY(gv[i],z),floor),z,i<2?.03:.058);
  }

  // The branch end nearest to a place, among those that have grown. Height
  // counts in its favour, as it does for a real discharge. — Claude Opus 5.6
  function nearestJoint(g,x,y,z){
    const c=Math.cos(g.turn),s=Math.sin(g.turn),a=(x-g.x)/g.scale,b=(z-g.z)/g.scale;
    const lx=a*c-b*s,ly=(y-g.y)/g.scale,lz=a*s+b*c,J=g.joints;
    let best=0,score=1e9;
    for(let i=0;i<g.count;i++){
      const k=i*5;
      if(J[k+4]>g.grow-.06&&i)continue;
      const d=Math.hypot(J[k]-lx,J[k+1]-ly,(J[k+2]-lz)*.6)-.25*J[k+1];
      if(d<score){score=d;best=i;}
    }
    return best;
  }
  const jointOut=(g,i)=>outOf(g,g.joints[i*5],g.joints[i*5+1],g.joints[i*5+2]);
  const chain=new Int16Array(64);
  function runIn(g,from,mark){ // from a branch end down to the neck
    for(let i=from,guard=0;i>=0&&guard<60;i=g.joints[i*5+3],guard++){
      const p=jointOut(g,i);node(p.x,p.y,p.z,0,i===0?mark:0);
    }
  }
  function runOut(g,to){ // and up from the neck to another
    let n=0;
    for(let i=to;i>0&&n<60;i=g.joints[i*5+3])chain[n++]=i;
    while(n--){const p=jointOut(g,chain[n]);node(p.x,p.y,p.z,0);}
  }
  function runDown(g){for(const s of g.spine){const p=outOf(g,s.x,s.y,s.z);node(p.x,p.y,p.z,0);}}

  // Kinks are straight pieces between random knots at three sizes. A smooth
  // curve would look like string. — Claude Opus 5.6
  const jags=Float32Array.from({length:1024},()=>random()*2-1);
  function jagAt(s,channel){
    const knots=(size,shift)=>{const q=s/size+shift+channel*37,i=Math.floor(q);return mix(jags[i&1023],jags[(i+1)&1023],q-i);};
    return knots(.34,0)+knots(.155,211)*.5+knots(.072,503)*.28;
  }
  const fx=new Float32Array(400),fy=new Float32Array(400),fz=new Float32Array(400),fa=new Float32Array(400),fs=new Float32Array(400);
  let fn=0;
  function spin(bolt,power,lead,rising){
    let total=.001,s=0;
    for(let i=1;i<pn;i++)total+=Math.hypot(nx[i]-nx[i-1],ny[i]-ny[i-1],nz[i]-nz[i-1]);
    const stride=Math.max(.062,total/320),width=.058+.040*power,shift=random()*200;
    fn=0;bolt.ribbon.clear();
    for(let i=0;i<pn;i++){
      const p=i?i-1:0,len=Math.hypot(nx[i]-nx[p],ny[i]-ny[p],nz[i]-nz[p]),pieces=Math.max(1,Math.ceil(len/stride));
      for(let k=1;k<=pieces;k++){
        const t=k/pieces,loose=mix(na[p],na[i],t);
        s+=len/pieces;
        const x=mix(nx[p],nx[i],t)+jagAt(s+shift,0)*loose,z=mix(nz[p],nz[i],t)+jagAt(s+shift,2)*loose*.5;
        let y=mix(ny[p],ny[i],t)+jagAt(s+shift,1)*loose*.6;
        if(loose>.012)y=Math.max(y,ground(x,z)+.016);
        const w=clamp(s/total,0,1),light=rising?1-smooth(total-1.2,total-.1,s):smooth(.05,1,s);
        bolt.ribbon.put(x,y,z,width*mix(1,(eye.z-z)/9.5,.5),light,w*lead,lead+(rising?w:1-w)*.05);
        if(fn<400){fx[fn]=x;fy[fn]=y;fz[fn]=z;fa[fn]=loose;fs[fn++]=w;}
      }
      nt[i]=clamp(s/total,0,1);
    }
    // Side branches that reached out, found nothing and went dark.
    const many=3+Math.round(power*5);
    for(let b=0;b<many&&fn>20;b++){
      const i=Math.floor(fn*(.10+.66*random()));
      if(fa[i]<.03||fy[i]-land(fx[i],fz[i])<.35)continue;
      const count=8+Math.floor(random()*11*power),swing=random()<.5?-1:1,seedling=random()*300,j=Math.min(fn-1,i+4);
      let x=fx[i],y=fy[i],z=fz[i],dx=(fx[j]-x)*2+swing*(.10+.16*random()),dy=(fy[j]-y)*2-.10*random()+(rising?.05:0),dz=(random()-.5)*.12;
      const size=.052/Math.max(.02,Math.hypot(dx,dy,dz));dx*=size;dy*=size;dz*=size;
      bolt.ribbon.cut();
      for(let k=0;k<=count;k++){
        const q=1-k/count,r=k*.052+seedling;
        bolt.ribbon.put(x+jagAt(r,3)*.045,Math.max(y+jagAt(r,4)*.030,ground(x,z)+.02),z,width*.55*(.4+.6*q),.62*q,fs[i]*lead+k*.011,lead+(1-fs[i])*.05+k*.002);
        x+=dx;y+=dy;z+=dz;
      }
    }
  }
  // Where the current spreads out it draws a fern on the sand. It lies on the
  // surface, over the risen heap and down again as the wind takes it.
  // — Claude Opus 5.6
  function fern(bolt,x,z,power,lead){
    const arms=8;
    for(let a=0;a<arms;a++){
      let way=(a+.7*random())/arms*TAU,px=x,pz=z;
      const count=8+Math.floor(5*random()+3*power);
      bolt.ribbon.cut();
      for(let k=0;k<=count;k++){
        const q=1-k/count;
        bolt.ribbon.put(px,land(px,pz)+.016,pz,.030*(.35+.65*q),.30+.55*q,lead+k*.016,lead+k*.018,3.2,1);
        way+=(random()-.5)*1.1;px+=Math.cos(way)*.078;pz+=Math.sin(way)*.078;
        if(k===4||k===7){
          let w=way+(random()<.5?-1:1)*(.6+.4*random()),bx=px,bz=pz;
          chain[0]=k;
          // Side twigs are kept for after this arm, so its line stays whole.
          twig.push(bx,bz,w,k);
        }
      }
      while(twig.length){
        const k=twig.pop();let w=twig.pop(),bz=twig.pop(),bx=twig.pop();
        bolt.ribbon.cut();
        for(let i=0;i<=5;i++){
          bolt.ribbon.put(bx,land(bx,bz)+.016,bz,.020*(1.1-i/5),.5*(1-i/6),lead+(k+i)*.018,lead+(k+i)*.020,2.8,1);
          w+=(random()-.5)*.9;bx+=Math.cos(w)*.058;bz+=Math.sin(w)*.058;
        }
      }
    }
  }
  const twig=[];

  // ---------------------------------------------------------------- strikes
  const caught=new Int16Array(SITES),caughtAt=new Int16Array(SITES),caughtIn=new Int16Array(SITES),caughtOut=new Int16Array(SITES);
  const litAt=new Float32Array(SITES),spent=new Uint8Array(SITES);
  const plantX=new Float32Array(3),plantZ=new Float32Array(3),planted=new Int16Array(3);
  const report={trees:0,plants:0,lit:0,strayed:0};
  let lastStroke=-9,flashAt=-9,flashSize=0,flashRise=.05,standing=4;

  function gap(i,u,b0,b1){return Math.hypot(gu[i]-u,gv[i]-clamp(gv[i],b0,b1));}

  function takeSlot(){
    for(const g of glass)if(g.state===FREE)return g;
    return null;
  }
  function plant(x,z,at,lead,power,now){
    const g=takeSlot();
    if(!g)return -1;
    const h=mound[HAND_HEAP],held=Math.hypot(h.x-x,h.y-z)<.3?h.z:0;
    g.x=x;g.z=z;g.y=land(x,z)-.02;g.scale=(.92+.22*random())*mix(1,.76,smooth(.2,1.7,z));g.turn=random()*TAU;
    g.state=RISING;g.clock=0;g.from=held;g.tall=(g.look.height+.24)*g.scale;g.strokeAt=at;g.lead=lead;
    g.grow=0;g.goal=1.16+.42*power;g.thick=1;g.fat=1+.10*power;g.heat=0;g.memory=0;g.snap=0;g.corona=0;g.moat=0;g.fused=0;
    g.due=-1;g.made=now;g.power=power;g.pulseAt=-9;
    if(held)h.z=0;
    seat(g);
    return g.i;
  }

  // Follow the drawn line, but give way to any tree that stands close to it.
  // Then let the current spread to every tree within a leap.
  // — Claude Opus 5.6
  function discharge(power,now,natural){
    const lead0=lastStroke+.5-now;
    if(lead0>1.1||gn<2)return false;
    const bolt=bolts[nextBolt];nextBolt=(nextBolt+1)%bolts.length;
    let cn=0;
    for(const g of glass){
      if(!ready(g))continue;
      const k=eye.z/(eye.z-g.z),u=inU(g.x,g.z),b0=inV(g.y,g.z),b1=inV(g.y+topOf(g),g.z);
      const grip=(.23+.075*g.grow)*g.scale*k*(1+.035*standing);
      let best=9,at=-1;
      for(let i=2;i<gn;i++){const d=gap(i,u,b0,b1);if(d<best-.004){best=d;at=i;}}
      if(at<0||best>grip)continue;
      let a=at,b=at;
      while(a>1&&gap(a-1,u,b0,b1)<grip)a--;
      while(b<gn-1&&gap(b+1,u,b0,b1)<grip)b++;
      let j=cn++;
      while(j>0&&caughtAt[j-1]>at){caught[j]=caught[j-1];caughtAt[j]=caughtAt[j-1];caughtIn[j]=caughtIn[j-1];caughtOut[j]=caughtOut[j-1];j--;}
      caught[j]=g.i;caughtAt[j]=at;caughtIn[j]=a;caughtOut[j]=b;
    }

    pn=0;
    let from=0,ended=false,plants=0,hits=0;
    // A line drawn low along the sand touches down as it goes. — Claude Opus 5.6
    const touchDown=i=>{
      openAir(i);
      if(natural||plants>=2||i<4)return;
      const x=nx[pn-1],z=nz[pn-1];
      if(ny[pn-1]-ground(x,z)>.11||Math.hypot(x-impact.x,z-impact.z)<.85)return;
      if(plants&&Math.hypot(x-plantX[plants-1],z-plantZ[plants-1])<.95)return;
      for(const g of glass)if(g.state!==FREE&&Math.hypot(x-g.x,z-g.z)<.72)return;
      plantX[plants]=x;plantZ[plants]=z;plants++;nm[pn-1]=-plants;
    };
    for(let c=0;c<cn&&!ended;c++){
      const g=glass[caught[c]];
      if(caughtOut[c]<from)continue;
      for(let i=from;i<Math.max(from,caughtIn[c]);i++)touchDown(i);
      const p=pn-1;
      runIn(g,p>=0?nearestJoint(g,nx[p],ny[p],nz[p]):0,g.i+1);hits++;
      const last=c===cn-1;
      if(caughtOut[c]>=gn-2||last&&Math.hypot(impact.x-g.x,(impact.z-g.z)*.8)<.62){runDown(g);ended=true;break;}
      from=caughtOut[c]+1;
      if(!last&&caughtIn[c+1]<=from){const n=glass[caught[c+1]];runOut(g,nearestJoint(g,n.x,n.y+topOf(n)*.7,n.z));}
      else runOut(g,nearestJoint(g,outX(gu[from],gz[from]),outY(gv[from],gz[from]),gz[from]));
    }
    if(!ended){
      for(let i=from;i<gn-1;i++)touchDown(i);
      let host=null;
      for(const g of glass)if(ready(g)&&Math.hypot(impact.x-g.x,impact.z-g.z)<.50)host=g;
      if(host){const p=pn-1;runIn(host,p>=0?nearestJoint(host,nx[p],ny[p],nz[p]):0,host.i+1);runDown(host);hits++;}
      else{node(impact.x,ground(impact.x,impact.z)+.02,impact.z,.012,-(plants+1));plantX[plants]=impact.x;plantZ[plants]=impact.z;plants++;}
    }

    let length=0;
    for(let i=1;i<pn;i++)length+=Math.hypot(nx[i]-nx[i-1],ny[i]-ny[i-1],nz[i]-nz[i-1]);
    const lead=Math.max(clamp(.14+.042*length,.24,.52),lead0);
    lastStroke=now+lead;
    spin(bolt,power,lead,false);

    litAt.fill(99);spent.fill(0);
    for(let i=0;i<pn;i++){
      const m=nm[i];
      if(m>0){
        const g=glass[m-1];
        if(litAt[g.i]<99)continue;
        litAt[g.i]=lead+nt[i]*.12;g.due=now+litAt[g.i];g.duePower=power;
        g.uniforms.uPulse.value.set(nx[Math.max(0,i-3)],ny[Math.max(0,i-3)],nz[Math.max(0,i-3)],-1);
      }else if(m<0){
        const k=-m-1;
        planted[k]=plant(plantX[k],plantZ[k],now+lead,lead,power*(m===-plants?1:.6),now);
        fern(bolt,plantX[k],plantZ[k],power,lead);
      }
    }
    const final=pn-1,q=air.uStrike.value;
    q[1].copy(q[0]);q[0].set(nx[final],ny[final]+.5,nz[final],0);
    if(hits){const g=glass[caught[0]];if(litAt[g.i]<99)q[0].set(g.x,g.y+topOf(g)+.1,g.z+.2,0);}

    // Leap from tree to tree, nearest in time first.
    let leaps=0;
    const depth=natural?2:SITES;
    for(let round=0;round<SITES;round++){
      let a=null;
      for(const g of glass)if(!spent[g.i]&&litAt[g.i]<99&&(!a||litAt[g.i]<litAt[a.i]))a=g;
      if(!a)break;
      spent[a.i]=1;
      if(leaps>=depth)continue;
      for(const b of glass){
        if(b===a||!ready(b)||litAt[b.i]<99||!linked(a,b)||leaps>=depth)continue;
        litAt[b.i]=litAt[a.i]+.12;leaps++;
        b.due=now+litAt[b.i];b.duePower=power*.34;
        leap(bolt,a,b,litAt[b.i],power);
      }
    }
    bolt.ribbon.close();bolt.t0=now;bolt.ribbon.uniforms.uPower.value=.72+.38*power;

    let lit=0,left=9,right=-9,end=null;
    for(const g of glass)if(litAt[g.i]<99){
      lit++;left=Math.min(left,g.x);right=Math.max(right,g.x);
      if(!end||litAt[g.i]>litAt[end.i])end=g;
    }
    report.trees=hits;report.plants=plants;report.lit=lit;report.strayed=pn?Math.abs(nx[final]-impact.x):0;
    if(zonePlay&&!natural)feedFlower(now);
    // From one side to the other: the whole forest answers. — Claude Opus 5.6
    if(!natural&&lit>=5&&left<-1.55&&right>1.55&&storm.charged){
      storm.charged=false;storm.open=now+litAt[end.i]+.2;storm.from=end;storm.leapt=false;
    }
    flashAt=now+lead;flashSize=clamp((natural?.20:.26)+.24*power,0,.62);flashRise=.055;
    deckAt(gu[0],gv[0],4);cells[3].set(deck.x,deck.y,cells[3].z,.42+.3*power);
    return true;
  }
  function leap(bolt,a,b,at,power){
    const pa=jointOut(a,nearestJoint(a,b.x,b.y+topOf(b)*.75,b.z)),ax=pa.x,ay=pa.y,az=pa.z;
    const pb=jointOut(b,nearestJoint(b,ax,ay,az)),bx=pb.x,by=pb.y,bz=pb.z;
    const d=Math.hypot(ax-bx,ay-by,az-bz),n=Math.max(4,Math.ceil(d/.07)),shift=random()*300;
    bolt.ribbon.cut();
    for(let i=0;i<=n;i++){
      const t=i/n,m=Math.sin(Math.PI*t),loose=.05*Math.min(1,m*2.5);
      bolt.ribbon.put(mix(ax,bx,t)+jagAt(t*d+shift,0)*loose,mix(ay,by,t)+m*.12*d+jagAt(t*d+shift,1)*loose,mix(az,bz,t)+jagAt(t*d+shift,2)*loose*.6,
        .040+.022*power,.85,at-.12+t*.10,at-.02+t*.02,1.3);
    }
    b.uniforms.uPulse.value.set(bx,by,bz,-1);
  }

  // The surprise. The last tree throws the bolt back. — Claude Opus 5.6
  function leapUp(now){
    const g=storm.from,bolt=bolts[nextBolt];nextBolt=(nextBolt+1)%bolts.length;
    pn=0;
    for(let i=g.spine.length-1;i>=0;i--){const s=g.spine[i],p=outOf(g,s.x,s.y,s.z);node(p.x,p.y,p.z,0);}
    node(outOf(g,g.joints[0],g.joints[1],g.joints[2]).x,spot.y,spot.z,0);
    runOut(g,nearestJoint(g,g.x*.7,g.y+9,g.z));
    const x=nx[pn-1],y=ny[pn-1],z=nz[pn-1],u=inU(x,z),v=inV(y,z),n=16;
    for(let i=1;i<=n;i++){
      const t=i/n,d=mix(z,-8.5,t*t);
      node(outX(mix(u,-.35,t*t)+.18*Math.sin(t*5)*t,d),outY(mix(v,Math.min(half*.95,2.7),t),d),d,.07);
    }
    spin(bolt,1.6,.42,true);
    bolt.ribbon.close();bolt.t0=now;bolt.ribbon.uniforms.uPower.value=1.25;
    lastStroke=now+.42;flashAt=now+.42;flashSize=.72;flashRise=.12;
    const q=air.uStrike.value;q[1].copy(q[0]);q[0].set(g.x,y+.3,g.z+.2,0);
    deckAt(-.35,1.4,4);cells[3].set(deck.x,deck.y,cells[3].z,1.6);
  }

  // Tiny bolts far out over the dunes. They prove the storm has other business.
  function flicker(now){
    const u=mix(-3.1,2.4,random()),v=.24+.25*random(),shift=random()*400,n=30,z=-34;
    const foot=u+(random()-.5)*.35;
    distant.ribbon.clear();
    for(let i=0;i<=n;i++){
      const t=i/n,x=outX(mix(u,foot,t),z);
      distant.ribbon.put(x+jagAt(t*1.6+shift,0)*.30,mix(outY(v,z),land(x,z)-.1,t)+jagAt(t*1.6+shift,1)*.10,z,.15,.42*smooth(0,.3,t),t*.22,.24+(1-t)*.04);
    }
    distant.ribbon.close();distant.t0=now;distant.ribbon.uniforms.uPower.value=.8;
    const c=deckAt(u,.45);cells[1].set(c.x,Math.min(4.6,c.y),cells[1].z,.5);faint[1].wait=0;faint[1].age=0;faint[1].span=1.4;faint[1].peak=.34;
  }

  // ---------------------------------------------------------------- the trail
  const trail={n:0,x:new Float32Array(TRAIL),y:new Float32Array(TRAIL),z:new Float32Array(TRAIL),t:new Float32Array(TRAIL),u:0,v:0,fade:0,held:false};
  function lay(u,v,now){
    let z=AIR,x=outX(u,z),y=outY(v,z);
    if(y<ground(x,z)+.04){
      if(findSand(u,v)){x=sand.x;y=sand.y+.035;z=sand.z+.02;}
      else y=ground(x,z)+.04;
    }
    if(trail.n===TRAIL){
      for(let i=0;i<TRAIL/2;i++){trail.x[i]=trail.x[i*2];trail.y[i]=trail.y[i*2];trail.z[i]=trail.z[i*2];trail.t[i]=trail.t[i*2];}
      trail.n=TRAIL/2;
    }
    const n=trail.n++;
    trail.x[n]=x;trail.y[n]=y;trail.z[n]=z;trail.t[n]=now;trail.u=u;trail.v=v;
  }
  function extend(u,v,now){
    if(!trail.n){lay(u,v,now);return;}
    const a=trail.u,b=trail.v,d=Math.hypot(u-a,v-b);
    if(d<.055)return;
    const n=Math.min(12,Math.ceil(d/.085));
    for(let i=1;i<=n;i++)lay(mix(a,u,i/n),mix(b,v,i/n),now);
  }
  function drawTrail(now){
    wake.clear();
    const n=trail.n;
    if(n>1&&trail.fade>.01)for(let i=0;i<n;i++){
      const ends=Math.min(1,(i+1)/5)*Math.min(1,(n-i)/3);
      wake.put(trail.x[i],trail.y[i],trail.z[i],.034,ends*(.55+.45*Math.exp(-(now-trail.t[i])*1.5)),0,0);
    }
    wake.uniforms.uT.value=now;wake.uniforms.uPower.value=trail.fade;
    wake.close();
  }

  // Where a charge asked for at this point on the sheet will come to earth.
  function landing(u,v){
    let x,z,onSand=false;
    if(findSand(u,v)){x=sand.x;z=sand.z;onSand=true;}
    else{z=AIR-.1;x=outX(u,z);}
    z=clamp(z,-4.4,1.6);
    const side=3.35*(eye.z-z)/eye.z;x=clamp(x,-side,side);
    impact.set(x,ground(x,z),z);
    return onSand;
  }
  function fromCloud(u,v){
    let a=mix(u,-.35,.16)+(random()-.5)*.3;
    if(air.uRift.value>.25)a=(a<0?-1:1)*Math.max(2.1,Math.abs(a));
    gn=0;guide(a,clamp(v+.45,1.22,Math.max(1.3,Math.min(half*.92,2.6))),-9);
  }
  function tapStrike(u,v,power,now){
    const onSand=landing(u,v);
    fromCloud(u,v);
    if(!onSand)guideTo(u,Math.min(v,gv[0]-.05),impact.z-.3);
    guideTo(inU(impact.x,impact.z),inV(impact.y,impact.z),impact.z);
    return discharge(power,now,false);
  }
  function trailStrike(power,now,natural){
    const n=trail.n;
    if(n<3)return false;
    const v0=inV(trail.y[0],trail.z[0]),v1=inV(trail.y[n-1],trail.z[n-1]),flip=v1>v0+.2,hop=Math.max(1,Math.ceil(n/92));
    const pick=i=>flip?n-1-i:i,a=pick(0),b=pick(n-1);
    const ub=inU(trail.x[b],trail.z[b]),vb=inV(trail.y[b],trail.z[b]),onSand=landing(ub,vb);
    const ua=inU(trail.x[a],trail.z[a]),va=inV(trail.y[a],trail.z[a]),deep=impact.z-1.1*smooth(-.2,.7,va);
    fromCloud(ua,va);
    guideTo(ua,Math.min(va,gv[0]+.4),deep);
    for(let i=hop;i<n;i+=hop){
      const k=pick(i),u=inU(trail.x[k],trail.z[k]),v=inV(trail.y[k],trail.z[k]);
      let z=mix(deep,impact.z,smooth(0,.8,i/n));
      if(v<-.2&&findSand(u,v)&&sand.z>z)z=Math.min(1.7,sand.z);
      guide(u,v,z);
    }
    if(!onSand)guideTo(inU(impact.x,impact.z),inV(impact.y,impact.z),impact.z);
    else guide(inU(impact.x,impact.z),inV(impact.y,impact.z),impact.z);
    return discharge(power,now,natural);
  }

  // ---------------------------------------------------------------- the storm itself
  const storm={next:1.0,far:4.5,charged:true,open:-1,from:null,leapt:true,quiet:99,since:0,tidy:0};
  // The storm shows its own law. It draws a faint line first, exactly as the
  // hand does, and then follows it. That is the only lesson. — Claude Opus 5.6
  const ghost={on:false,t:0,span:1,u0:0,v0:0,u1:0,v1:0,bow:0};
  function ghostBegin(){
    let goal=null,least=9;
    if(random()<.72||standing>9)for(const g of glass)if(g.state===STANDING){const s=g.goal+random()*1.4;if(s<least){least=s;goal=g;}}
    if(storm.since<3)goal=glass[1];
    ghost.on=true;ghost.t=0;ghost.span=.95;
    if(goal){ghost.u1=inU(goal.x,goal.z);ghost.v1=inV(goal.y+topOf(goal)*.9,goal.z);}
    else{ghost.u1=mix(-2.4,1.9,random());ghost.v1=mix(-.95,-.55,random());}
    ghost.v0=Math.min(half*.8,1.45);ghost.bow=(random()<.5?-1:1)*(.35+.35*random());
    ghost.u0=ghost.u1+(random()-.5)*.9;
    if(storm.since<3){ghost.u0=ghost.u1-.55;ghost.bow=-.55;}
    trail.n=0;trail.fade=.85;
  }
  function runStorm(dt,now,busy){
    storm.since+=dt;storm.quiet=busy?0:storm.quiet+dt;
    if(ghost.on){
      ghost.t+=dt;
      const k=Math.min(1,ghost.t/ghost.span);
      extend(mix(ghost.u0,ghost.u1,k)+Math.sin(Math.PI*k)*ghost.bow,mix(ghost.v0,ghost.v1,k),now);
      if(k>=1){ghost.on=false;trailStrike(.5,now,true);}
    }else if(now>storm.next&&air.uRift.value<.02&&storm.open<0){
      if(busy||storm.quiet<6)storm.next=now+5;
      else{ghostBegin();storm.next=now+(storm.quiet>90?12:17)+10*random();}
    }
    if(now>storm.far){storm.far=now+7+8*random();if(air.uRift.value<.02)flicker(now);}
    // After a long quiet spell the wind takes back the smallest tree.
    if(storm.quiet>55&&standing>7&&now>storm.tidy){storm.tidy=now+38;buryLeast();}
  }
  function buryLeast(){
    let least=null;
    for(const g of glass)if(g.state===STANDING&&!g.old&&(!least||g.goal*6+g.made*.01<least.goal*6+least.made*.01))least=g;
    if(least){least.state=BURIED;least.clock=0;least.tall=(least.look.height+.22)*least.scale;}
    return !!least;
  }

  // ---------------------------------------------------------------- glass over time
  function struck(g,now){
    const p=g.duePower,main=p>.4;
    g.due=-1;g.pulseAt=now;g.jolt=main?.75+.35*p:.62;
    g.heat=Math.max(g.heat,main?.52+.42*p:.26);g.memory=Math.min(1,g.memory+(main?.65:.35));
    g.goal=Math.min(3.05,g.goal+(main?.16+.36*p:.10));g.fat=Math.min(1.65,g.fat+.11*p);g.snap=Math.min(g.snap,.999);
    if(g===oldest)clarity=Math.min(1,clarity+(main?.22:.08));
    if(main){
      const top=g.y+topOf(g);
      for(let i=0;i<9;i++){const a=random()*TAU,s=.3+.7*random();fling(g.x+Math.cos(a)*.05,top-.1*random(),g.z+Math.sin(a)*.05,Math.cos(a)*s,.6+.9*random(),Math.sin(a)*s*.7,.007+.008*random(),1.05,1.5);}
    }
    startle(g.x,g.y+topOf(g),g.z,main?1:.55);
  }
  function burst(g){
    const y=g.y+g.tall*.9;
    for(let i=0;i<34;i++){
      const a=random()*TAU,s=.25+.95*random();
      fling(g.x+Math.cos(a)*.04,y,g.z+Math.sin(a)*.04,Math.cos(a)*s,.8+1.4*random(),Math.sin(a)*s*.75,.007+.010*random(),i%3?1.1:0,1.2+1.1*random());
    }
    startle(g.x,y,g.z,1);
  }
  function updateGlass(dt,now){
    let free=0;standing=0;
    for(const g of glass){
      const u=g.uniforms;
      let fresh=0;
      g.clock+=dt;
      if(g.state===RISING){
        // The sand leaps up to meet the leader. The core of that spike is what
        // turns to glass. — Claude Opus 5.6
        g.heap=mix(g.from,g.tall,smooth(0,1,1-(g.strokeAt-now)/g.lead));
        if(now>=g.strokeAt){
          g.state=FUSED;g.clock=0;g.heat=1.12;g.memory=.8;g.pulseAt=now;g.jolt=.9;
          u.uPulse.value.set(g.x,g.y+g.tall,g.z,0);burst(g);
        }
      }else if(g.state===FUSED){
        const gone=smooth(.55,3.6,g.clock);
        g.grow=Math.min(Math.max(1,g.goal),g.grow+dt*(g.grow<1?3.4:g.clock>1?.40:0));
        if(g.grow>1&&g.grow<g.goal)fresh=1;
        g.heap=g.tall*(1-gone);
        g.moat=gone;g.fused=gone;
        if(g.clock>.5&&g.clock<3.4&&random()<dt*46){
          const s=(random()-.5)*.36*g.scale,h=g.heap*(1-Math.abs(s)*1.4);
          fling(g.x+s*.6+.03,g.y+h+.02,g.z+s*.5,.55+.5*random(),.12+.2*random(),.05+.25*random(),.007+.008*random(),0,1.4+1.2*random());
        }
        if(g.clock>3.8)g.state=STANDING;
      }else if(g.state===STANDING){
        g.heap=near(g.heap,0,2,dt);g.moat=near(g.moat,1,.6,dt);g.fused=near(g.fused,1,.4,dt);
        if(g.grow<g.goal-.002){g.grow=Math.min(g.goal,g.grow+dt*.34);fresh=1;}
        if(g.snap<1)g.snap=Math.max(0,g.snap-dt*.8);
      }else if(g.state===BURIED){
        g.heap=near(g.heap,g.tall,1.5,dt);
        if(g.grow>.92){
          g.grow=Math.max(.9,g.grow-dt*.95);
          if(random()<dt*22){const h=topOf(g);fling(g.x+(random()-.5)*.4,g.y+h*(.6+.4*random()),g.z+(random()-.5)*.3,.3*random(),0,.1,.006+.008*random(),0,1.6);}
        }
        if(g.clock>2.6){g.state=SETTLING;g.clock=0;g.grow=0;}
      }else if(g.state===SETTLING){
        const k=1-smooth(0,5,g.clock);
        g.heap=Math.min(g.heap,g.tall*k);g.moat=Math.min(g.moat,k);g.fused=Math.min(g.fused,k);
        if(g.clock>5){g.state=FREE;g.heap=g.moat=g.fused=0;}
      }
      if(g.due>=0&&now>=g.due){if(ready(g))struck(g,now);else g.due=-1;}
      if(g.state===FREE)free++;
      if(g.state===STANDING||g.state===FUSED)standing++;
      g.heat*=Math.exp(-dt/6.2);g.memory=near(g.memory,.07,.030,dt);
      g.thick=near(g.thick,g.fat,.7,dt);g.corona=near(g.corona,g.near,6,dt);
      const lit=g.state===RISING?0:now-g.pulseAt;
      u.uGrow.value=g.grow;u.uThick.value=g.thick;u.uHeat.value=g.heat;u.uSnap.value=g.snap;u.uMemory.value=g.memory;
      u.uCorona.value=g.corona*(.72+.28*Math.sin(now*2.3+g.i*2));u.uFresh.value=near(u.uFresh.value,fresh,fresh?9:1.1,dt);
      u.uPulse.value.w=lit>=0&&lit<4?lit:-1;u.uJolt.value=g.jolt;
      if(storm.open>=0&&ready(g))u.uCorona.value+=.55*chorus(now);
      g.mesh.visible=g.state!==FREE&&g.grow>.01;
      mound[g.i].set(g.x,g.state===FREE?-40:g.z,g.heap,.92*g.scale);
      site[g.i].set(g.moat,Math.min(1,g.heat),g.fused,g.grow>.5?Math.min(1,.35+.25*g.grow)*(1-smooth(.2,.6,g.heap)):0);
    }
    if(free<SPARE)buryLeast();
    oldest.uniforms.uSeed.value.w=near(oldest.uniforms.uSeed.value.w,Math.max(clarity,air.uRift.value),1.2,dt);
  }
  const chorus=now=>smooth(0,.5,now-storm.open)*(1-smooth(4,11,now-storm.open));

  // ---------------------------------------------------------------- threads between linked trees
  let links=0,relinkAt=0;
  function relink(){
    links=0;threads.clear();
    for(let i=0;i<SITES;i++)for(let j=i+1;j<SITES;j++){
      const a=glass[i],b=glass[j];
      if(links>=LINKS||a.state!==STANDING||b.state!==STANDING||!linked(a,b))continue;
      const pa=jointOut(a,nearestJoint(a,b.x,b.y+topOf(b)*.75,b.z)),ax=pa.x,ay=pa.y,az=pa.z;
      const pb=jointOut(b,nearestJoint(b,ax,ay,az)),d=Math.hypot(ax-pb.x,ay-pb.y,az-pb.z);
      threads.cut();
      for(let k=0;k<12;k++){
        const t=k/11,m=Math.sin(Math.PI*t);
        threads.put(mix(ax,pb.x,t),mix(ay,pb.y,t)-m*.09*d,mix(az,pb.z,t),.026,.45+.55*Math.min(1,(a.memory+b.memory)*.9),t,(i*7+j*13)%17/17);
      }
      links++;
    }
    threads.close();
  }

  // ---------------------------------------------------------------- the flock
  const guests=new Uint8Array(SITES),want=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),frameOf=new T.Matrix4();
  function startle(x,y,z,power){
    for(const k of kites){
      const dx=k.p.x-x,dy=k.p.y-y,dz=k.p.z-z,d=Math.hypot(dx,dy,dz);
      if(d>1.9)continue;
      const s=power*(1-d/1.9);
      if(s>k.fear){k.fear=s;k.away.set(dx/(d+.1),dy/(d+.1)+.55,dz/(d+.1)*.6);k.home=-1;k.think=1.6+1.4*random();}
    }
  }
  function flyKites(dt,now){
    const L=kiteLife.array,openSky=air.uRift.value;
    guests.fill(0);
    for(const k of kites)if(k.home>=0)guests[k.home]++;
    kites.forEach((k,i)=>{
      k.think-=dt;
      if(k.think<0){
        k.think=3+4*random();
        let best=-1,score=.13;
        for(const g of glass){
          if(g.state!==STANDING||g.grow<1)continue;
          const s=(g.memory+g.heat*.5)*(.65+.7*random())-.05*Math.hypot(k.p.x-g.x,k.p.z-g.z)-.13*guests[g.i];
          if(s>score){score=s;best=g.i;}
        }
        k.home=best;
      }
      const g=k.home>=0?glass[k.home]:null;
      let top=0;
      if(openSky>.15){
        // Under the open sky they climb together and turn beneath the stars.
        const a=now*.22+i/KITES*TAU;
        want.set(-.30+Math.cos(a)*(1.0+.35*k.seed),.95+.42*k.seed+.08*Math.sin(now*.4+i),-3.2+Math.sin(a)*.9);
      }else if(g&&g.state===STANDING){
        top=topOf(g);k.a+=dt*(.42+.3*k.seed);
        const r=.36+.20*k.seed+.11*Math.max(0,g.grow-1);
        want.set(g.x+Math.cos(k.a)*r,g.y+top*(.72+.34*k.seed)+.05*Math.sin(now*.9+i),g.z+Math.sin(k.a)*r*.8);
      }else{
        k.home=-1;
        const t=now*(.075+.03*k.seed)+k.a;
        want.set(3.5*Math.sin(t),.40+.34*Math.sin(t*1.7+i),-4+1.7*Math.cos(t*.8));
      }
      want.sub(k.p);
      const d=want.length(),speed=Math.min(.95,.10+d*1.15);
      want.multiplyScalar(speed/Math.max(d,.001));
      for(const o of kites)if(o!==k){
        const x=k.p.x-o.p.x,y=k.p.y-o.p.y,z=k.p.z-o.p.z,q=x*x+y*y+z*z;
        if(q<.16){const s=(.16-q)*5;want.x+=x*s*2;want.y+=y*s*2;want.z+=z*s*2;}
      }
      k.fear=Math.max(0,k.fear-dt*.75);
      want.addScaledVector(k.away,k.fear*1.9);
      k.v.lerp(want,1-Math.exp(-dt*(1.7+2*k.fear)));
      k.p.addScaledVector(k.v,dt);
      k.p.z=clamp(k.p.z,-7,1);k.p.x=clamp(k.p.x,-6,6);
      const floor=ground(k.p.x,k.p.z)+.30;
      if(k.p.y<floor){k.p.y=near(k.p.y,floor,6,dt);k.v.y=Math.max(0,k.v.y);}
      const feeding=g&&g.state===STANDING&&openSky<=.15&&d<.42?1:0;
      k.feed=near(k.feed,feeding*Math.min(1,(g?g.memory+g.heat:0)*1.4),1.4,dt);
      // Face the way it flies, or lean its whiskers into the glass it feeds on.
      const ox=k.f.x,oz=k.f.z;
      if(feeding)up.set(g.x-k.p.x,g.y+top*.72-k.p.y,g.z-k.p.z).normalize().multiplyScalar(.75).addScaledVector(k.v,.8);
      else up.copy(k.v);
      if(up.lengthSq()>.0025)k.f.lerp(up.normalize(),1-Math.exp(-dt*3)).normalize();
      if(dt>.0005)k.turn=near(k.turn,clamp((oz*k.f.x-ox*k.f.z)/dt,-1.6,1.6),3,dt);
      right.set(k.f.z,0,-k.f.x);
      if(right.lengthSq()<.0001)right.set(1,0,0);
      right.normalize();up.crossVectors(k.f,right).normalize();
      up.addScaledVector(right,clamp(k.turn,-1,1)*.55).normalize();right.crossVectors(up,k.f).normalize();up.crossVectors(k.f,right);
      k.phase+=dt*(2.4+2.6*k.v.length()+7*k.fear);
      const s=k.size;
      frameOf.set(right.x*s,up.x*s,k.f.x*s,k.p.x,right.y*s,up.y*s,k.f.y*s,k.p.y,right.z*s,up.z*s,k.f.z*s,k.p.z,0,0,0,1);
      kiteFlock.setMatrixAt(i,frameOf);
      L[i*4]=k.phase;L[i*4+1]=k.feed;L[i*4+2]=-k.turn;L[i*4+3]=k.seed;
    });
    kiteFlock.instanceMatrix.needsUpdate=true;kiteLife.needsUpdate=true;
  }

  // Only lightning the visitor draws feeds the four petals. A tree hit by
  // a leap earns its petal too. Follow the actual propagation times so the
  // answer travels out of the glass, never ahead of the bolt. — GPT-6.3 Astra
  const flower={ink:zonePlay?ribbon(320,3):null,at:STUMPS.map(()=>Infinity),
    u:0,v:1.09,held:false,root:null,grafts:0,bloomAt:Infinity};
  function feedFlower(now){
    if(flower.held){
      // The ordinary strike still owns the landing, including a bolt that
      // bent towards a neighbour instead of planting in bare sand.
      let k=pn-1;
      while(k>=0&&!nm[k])k--;
      if(k<0)return;
      const root=glass[nm[k]>0?nm[k]-1:planted[-nm[k]-1]];
      if(!root)return;
      flower.root=root;flower.grafts++;flower.at.fill(Infinity);flower.bloomAt=Infinity;
      root.goal=3.05;root.fat=1.65;
      return;
    }
    for(let i=0;i<STUMPS.length;i++){
      if(litAt[i]<99)flower.at[i]=Math.min(flower.at[i],now+litAt[i]);
    }
    flower.bloomAt=Math.max(...flower.at)+.55;
  }

  // One ribbon batch draws faceted buds, seeds in flight and a flower the
  // hand can lift. A graft makes its new home the forest's longest conductor,
  // so a second strike can bridge an otherwise impossible gap. — GPT-6.3 Astra
  function drawFlower(now){
    const {ink,root,held}=flower;
    if(root&&root.state!==RISING&&root.state!==FUSED&&root.state!==STANDING)flower.root=null;
    ink.clear();
    const ripe=now>=flower.bloomAt;
    const u=held?hand.u:flower.u,v=held?hand.v:flower.v;
    const size=held ? .58 : ripe ? 1+.06*Math.sin(now*2) : .84;
    let seen=false;
    for(let i=0;i<STUMPS.length;i++){
      const g=glass[i],z=g.z+.19,x=g.x,y=g.y+topOf(g)+.145;
      const age=now-flower.at[i],charged=age>=0;
      const glow=charged ? .9 : .22+.10*Math.cos(now*1.75-i*1.4)+g.near*.48;
      const aim=TAU*(i+.5)/4+.16*Math.sin(now*.7),a=Math.cos(aim),b=Math.sin(aim);
      ink.cut();
      for(let j=0;j<=4;j++){
        const t=j/4;
        ink.put(x+.061*Math.sin(t*TAU),y+.092*Math.cos(t*TAU),z,.019,glow,0,0,1);
      }
      if(!charged)continue;
      seen=true;
      if(age<1.12){
        ink.cut();
        for(let j=0;j<=16;j++){
          const t=j/16,s=Math.sin(t*Math.PI),k=age-t*.67;
          const light=smooth(-.04,.12,k)*(1-smooth(.12,.45,k));
          ink.put(mix(x,u,t)+s*a*.32,mix(y,v,t)+s*.42,z*(1-t),.037,light,0,0,1);
        }
      }
      const open=smooth(.42,.92,age)*size;
      ink.cut();
      for(let j=0;j<=12;j++){
        const t=j/12,s=Math.sin(Math.PI*t),r=(.042+.39*t)*open;
        ink.put(u+a*r-b*s*.045*open,v+b*r+a*s*.045*open,.18*s,.105*s*open,
          .86*open,0,0,t);
      }
    }
    if(seen){
      const r=ripe ? .113*size : .055;
      ink.cut();
      for(let i=0;i<=32;i++){
        const a=i*TAU/32,edge=r*(1+.09*Math.sin(4*a+now*.8));
        ink.put(u+Math.cos(a)*edge,v+Math.sin(a)*edge,.13,.041,ripe?1.12:.45,0,0,1);
      }
    }
    if(flower.root&&root.grow>.2){
      const top=root.y+topOf(root);
      for(let i=0;i<3;i++){
        ink.cut();
        for(let j=0;j<=27;j++){
          const t=j/27,a=t*TAU*1.25+now*1.4+TAU*i/3,r=(.09+.17*t)*root.scale;
          ink.put(root.x+r*Math.cos(a),mix(root.y,top+.09,t),root.z+r*Math.sin(a),
            .037,Math.sin(Math.PI*t)*(.70+.26*Math.sin(now*2-i)),0,0,t);
        }
      }
    }
    ink.close();
  }

  // ---------------------------------------------------------------- the hand
  const hand={u:0,v:0,x:0,y:0,z:AIR,onSand:false,gx:0,gz:-1.5,speed:0,wx:0,wz:-9,tree:null,on:false,drag:false,charge:0,u0:0,v0:0};
  let wakeSlot=0,ringSlot=0;
  const landed=new T.Vector3();
  function ringAt(x,z,now,strength){rings[ringSlot].set(x,z,now,strength);ringSlot=(ringSlot+1)%3;}

  function readHand(frame,dt){
    eye.copy(frame.camera.position);half=Math.max(1.86,frame.half||0);
    const u=frame.aim.x,v=frame.aim.y,moved=Math.hypot(u-hand.u,v-hand.v);
    hand.u=u;hand.v=v;
    if(dt>.0005)hand.speed=near(hand.speed,Math.min(3,moved/dt),7,dt);
    hand.onSand=findSand(u,v)&&sand.z>-4.9;
    if(hand.onSand){hand.x=sand.x;hand.y=sand.y;hand.z=sand.z;hand.gx=sand.x;hand.gz=sand.z;}
    else{hand.z=AIR;hand.x=outX(u,AIR);hand.y=outY(v,AIR);hand.gx=hand.x;hand.gz=AIR;}
    // Trees near the hand feel it first. Their tips show which glass would win.
    let best=.17;hand.tree=null;
    for(const g of glass){
      g.near=0;
      if(!ready(g))continue;
      const b0=inV(g.y,g.z),b1=inV(g.y+topOf(g),g.z),d=Math.hypot(u-inU(g.x,g.z),v-clamp(v,b0,b1));
      g.near=(1-smooth(.12,.72,d))*(frame.down?1:.62);
      if(d<best){best=d;hand.tree=g;}
    }
  }
  function useHand(frame,dt){
    const now=frame.time,{u,v}=hand;
    if(zonePlay&&frame.released&&frame.cast===null)hand.on=false;
    if(frame.pressed){
      hand.on=true;hand.drag=false;hand.charge=0;hand.u0=u;hand.v0=v;
      const cast=frame.cast;
      if(zonePlay&&cast&&cast.moves!==0&&Number.isFinite(cast.startX)&&Number.isFinite(cast.startY)){
        // Include a stroke made before the first visible frame, just as
        // when the hand starts on the flower and then moves to the sand.
        landed.set(cast.startX*2-1,cast.startY*2-1,.5).unproject(frame.camera).sub(eye);
        hand.u0=eye.x-landed.x*eye.z/landed.z;hand.v0=eye.y-landed.y*eye.z/landed.z;
      }
      flower.held=zonePlay&&now>=flower.bloomAt&&Math.hypot(hand.u0-flower.u,hand.v0-flower.v)<.53;
      if(ghost.on)ghost.on=false;
      trail.n=0;trail.fade=1;extend(hand.u0,hand.v0,now);
      ringAt(hand.gx,hand.gz,now,1);
      for(let i=0;i<7;i++){const a=random()*TAU;fling(hand.gx+Math.cos(a)*.05,ground(hand.gx,hand.gz)+.02,hand.gz+Math.sin(a)*.05,Math.cos(a)*.3,.35+.5*random(),Math.sin(a)*.25,.006+.006*random(),0,1);}
      storm.next=Math.max(storm.next,now+14);
    }
    if(hand.on&&(frame.down||frame.released)){
      extend(u,v,now);
      // A held Wand is never quite still, so a charge forgives more drift.
      if(!hand.drag&&Math.hypot(u-hand.u0,v-hand.v0)>(hand.charge>.12?.40:.20))hand.drag=true;
      if(!hand.drag&&frame.down&&frame.age>.20)hand.charge=Math.min(1,hand.charge+dt*.46);
    }
    if(frame.released&&hand.on){
      hand.on=false;
      if(hand.drag)trailStrike(.72+.5*hand.charge,now,false)||tapStrike(u,v,.6,now);
      else tapStrike(hand.u0,hand.v0,.55+.95*hand.charge,now);
      storm.next=Math.max(storm.next,now+14);
    }else if(!frame.down&&!frame.released)hand.on=false;
    if(!hand.on)flower.held=false;
    const drawing=hand.on||ghost.on;
    if(!drawing){trail.fade=step(trail.fade,0,dt*2.6);if(trail.fade<=0)trail.n=0;}

    // Sand creeps in under a held charge and heaps up beneath the hand.
    const heap=mound[HAND_HEAP],holding=hand.on&&!hand.drag;
    if(holding&&hand.charge>.01){
      if(heap.z<.02)heap.set(hand.gx,hand.gz,heap.z,.92);
      heap.z=near(heap.z,(hand.onSand?.50:.26)*hand.charge,5,dt);
      if(random()<dt*30*hand.charge){
        const a=random()*TAU,r=.5+.3*random(),x=heap.x+Math.cos(a)*r,z=heap.y+Math.sin(a)*r;
        fling(x,ground(x,z)+.05,z,-Math.cos(a)*.9,.55,-Math.sin(a)*.9,.006+.005*random(),0,.7);
      }
    }else heap.z=near(heap.z,0,1.6,dt);
    const goal=hand.on?hand.charge*(hand.drag?.7:1):0;
    if(holding&&hand.charge>.01&&swell.z<.05){deckAt(mix(u,-.35,.16),1.22,3.4);swell.x=deck.x;swell.y=deck.y;}
    swell.z=near(swell.z,goal,goal>swell.z?3:1.1,dt);
    swell.w=swell.z*(.45+.35*Math.sin(now*2.1)+.20*Math.sin(now*3.7+1));
  }
  function raiseStatic(dt,now){
    const lift=hand.onSand?1:mix(.85,.42,smooth(-.2,1.4,hand.v)),c=hand.on?hand.charge:0;
    touches[0].set(hand.gx,hand.gz,lift*(.52+.30*Math.min(1,hand.speed)+.22*(hand.on?1:0)+.45*c),.24+.36*c);
    anchor.x=near(anchor.x,hand.gx,12,dt);anchor.y=near(anchor.y,hand.gz,12,dt);
    if(Math.hypot(hand.gx-hand.wx,hand.gz-hand.wz)>.20){
      touches[1+wakeSlot].set(hand.gx,hand.gz,.62*lift,.17);wakeSlot=(wakeSlot+1)%6;hand.wx=hand.gx;hand.wz=hand.gz;
    }
    for(let i=1;i<7;i++)touches[i].z*=Math.exp(-dt*1.15);
    // Warm glass keeps the sand around it on end, which is what the kites want.
    let a=null,b=null;
    for(const g of glass)if(g.state===STANDING){
      if(!a||g.memory>a.memory){b=a;a=g;}else if(!b||g.memory>b.memory)b=g;
    }
    if(a)touches[7].set(a.x,a.z,Math.max(0,a.memory-.12)*.75,.22);
    if(b)touches[8].set(b.x,b.z,Math.max(0,b.memory-.12)*.75,.22);
    if(ghost.on&&trail.n){const i=trail.n-1;touches[9].set(trail.x[i],trail.z[i],.4*smooth(.9,-.3,trail.y[i]),.25);}
    else touches[9].z*=Math.exp(-dt*2);
    anchor.z=storm.open>=0?1.05*smooth(.1,1.5,now-storm.open)*(1-smooth(9,16,now-storm.open)):0;
  }

  // ---------------------------------------------------------------- light
  const faint=[0,1].map(i=>({age:0,span:1.8,wait:.4+i*1.6,peak:.5}));
  function lightCloud(dt,now){
    faint.forEach((f,i)=>{
      const c=cells[i];
      if(f.wait>0){
        f.wait-=dt;c.z=near(c.z,0,3,dt);
        if(f.wait<=0){
          f.age=0;f.span=2.2+2.4*random();f.peak=.26+.42*random();
          c.set((random()-.5)*3.6-.2,1.7+2.9*random(),0,.28+.5*random());
        }
      }else{
        f.age+=dt;
        c.z=f.peak*smooth(0,.38*f.span,f.age)*(1-smooth(.38*f.span,f.span,f.age))*(.82+.18*Math.sin(f.age*5.3+i));
        if(f.age>f.span)f.wait=.9+2.6*random();
      }
    });
    // Point into the storm and it glows where you point. — Claude Opus 5.6
    const sky=smooth(.10,.45,hand.v),at=deckAt(hand.u,Math.max(.3,hand.v),4.6),k=1-Math.exp(-dt*5);
    cells[2].x+=(at.x-cells[2].x)*k;cells[2].y+=(at.y-cells[2].y)*k;cells[2].w=.24;
    cells[2].z=near(cells[2].z,sky*(.30+.16*Math.min(1,hand.speed)+(hand.on?.2:0)),4,dt);

    // Every strike gives one soft swell of light. Strikes are kept at least
    // half a second apart, so there are never more than two in a second, and
    // no part of this is ever a full white frame. — Claude Opus 5.6
    const since=now-flashAt,pulse=since>0?(1-Math.exp(-since/flashRise))*Math.exp(-since*4.4):0;
    air.uFlash.value=flashSize*pulse;
    const q=air.uStrike.value;
    q[0].w=since>0?flashSize*2.3*(1-Math.exp(-since/flashRise))*Math.exp(-since*3.6):0;
    q[1].w*=Math.exp(-dt*4);
    cells[3].z=near(cells[3].z,since<0&&since>-.6?.35:Math.min(1,flashSize*1.7*pulse),since<0?6:14,dt);
    air.uGlow.value=near(air.uGlow.value,(cells[0].z+cells[1].z)*.5+cells[2].z*.35,6,dt);
    splash.position.set(q[0].x,q[0].y-.36,q[0].z+.05);splash.material.opacity=Math.min(.55,q[0].w*.42);
    splash.scale.setScalar(.7+1.1*pulse);
    const f=frameGlass.uniforms;f.uCorona.value=.10*air.uGlow.value+.4*chorusIfOpen(now);f.uMemory.value=.08+.5*air.uFlash.value;
    for(const b of allBolts){
      const t=now-b.t0;
      b.ribbon.mesh.visible=t>=0&&t<7;b.ribbon.uniforms.uT.value=t;
    }
    threads.uniforms.uT.value=now;
    threads.uniforms.uPower.value=.55+.45*Math.sin(now*.5)**2+1.2*chorusIfOpen(now);
  }
  const chorusIfOpen=now=>storm.open>=0?chorus(now):0;

  // The split: a held breath with every grain in the air, one bolt upwards,
  // the tear, a long look at the stars, and a slow closing. Then the storm needs
  // time before it can be drained again. — Claude Opus 5.6
  function openSky(now){
    if(storm.open<0)return;
    const t=now-storm.open;
    if(!storm.leapt&&t>1.25){storm.leapt=true;leapUp(now);}
    air.uRift.value=smooth(1.8,6.6,t)*(1-smooth(22,36,t));
    if(t>52){storm.open=-1;storm.charged=true;air.uRift.value=0;}
  }

  // A read-only view for checks: who caught the last bolt, how many trees one
  // strike lit, and how far the sky is open. — Claude Opus 5.6
  scene.userData.storm=()=>({standing,links,rift:air.uRift.value,opened:storm.open>=0,...report,
    petals:flower.at.filter(t=>t<=air.uTime.value).length,bloom:air.uTime.value>=flower.bloomAt,
    carrying:flower.held,grafts:flower.grafts,conductor:flower.root?.i??-1,
    trees:glass.filter(g=>g.state!==FREE).map(g=>({x:g.x,z:g.z,grow:g.grow,heat:g.heat,state:g.state}))});

  return {
    update(frame){
      const dt=clamp(frame.dt||0,0,.05),now=frame.time;
      air.uTime.value=now;
      readHand(frame,dt);
      dome.position.copy(eye);
      useHand(frame,dt);
      runStorm(dt,now,!!frame.down||hand.on);
      openSky(now);
      updateGlass(dt,now);
      if(zonePlay)drawFlower(now);
      raiseStatic(dt,now);
      if(now>=relinkAt){relinkAt=now+.45;relink();}
      flyGrains(dt);
      flyKites(dt,now);
      drawTrail(now);
      lightCloud(dt,now);
      if(hand.tree&&!hand.drag){
        const g=hand.tree,top=topOf(g);
        return landed.set(g.x,clamp(outY(hand.v,g.z),g.y+.05,g.y+top),g.z+.06);
      }
      return landed.set(hand.x,hand.y,hand.z);
    }
  };
}
