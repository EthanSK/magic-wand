// The three spheres and the lens share the orbital frame. One unit of
// radius is the physical contact radius, independent of display scale.
// Light comes from the little sun. Rotate it into each planet's own frame
// so that clouds move over the globe and ring shadows stay attached.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {tidalUniforms,tidalVertex,tidalDust} from './tides.mjs';

export async function planetMaps(){
  const loader=new T.TextureLoader();
  const pairs=await Promise.all(['earth','night','clouds'].map(async name=>{
    const texture=await loader.loadAsync(new URL('./'+name+'.jpg',import.meta.url).href);
    texture.wrapS=T.RepeatWrapping;
    texture.anisotropy=8;
    return [name,texture];
  }));
  return Object.fromEntries(pairs);
}

// Smooth transitions in projected pixels keep the small view sharp and
// add microstructure as the portal opens or a body swings towards the eye.
export function detailAt(r){
  return Math.max(0,Math.min(1,(r-23)/83));
}

export const grain=/* glsl */`
  const float PI=3.141592654;
  const float TAU=6.283185307;
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float noise2(vec2 p){
    vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
               mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
  }
  float cloud(vec2 p){
    float sum=0.,s=.52;
    for(int i=0;i<6;i++){
      sum+=noise2(p)*s;p=mat2(1.62,-1.23,1.23,1.62)*p+31.;s*=.49;
    }
    return sum;
  }
  mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  float sq(float a){return a*a;}
`;

const bodyVertex=tidalVertex+/* glsl */`
  varying float width;
  varying vec3 pos;
  varying vec2 st;
  void main(){
    pos=position;st=uv;
    vec4 q=displace(position);
    width=q.w;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
  }`;
const bodyCommon=grain+/* glsl */`
  varying vec3 pos;
  varying vec2 st;
  uniform float time,detail;
  uniform vec3 light,eye;
  uniform float sunlight;
  varying float width;
  vec3 torn(vec3 c){
    if(width>.999)return c;
    float lane=noise2(vec2(atan(pos.y,pos.x+.0001)*22.,pos.z*31.));
    if(width<.021+.21*lane*lane)discard;
    float heat=(1.-smoothstep(.06,.69,width))*(.28+lane*.77);
    return mix(c,vec3(1.,.65,.29),heat)+.14*heat;
  }
  uniform vec4 source,blocker;
  // Cast through the other planet's silhouette. Widen the penumbra in
  // proportion to the apparent size of the moving sun.
  float incident(vec3 p){
    vec3 path=source.xyz-p,delta=blocker.xyz-p;
    float t=dot(delta,path)/max(.0001,dot(path,path));
    if(t<=0.||t>=1.||blocker.w<=0.)return sunlight;
    float edge=length(delta-path*t)-blocker.w;
    float penumbra=max(.022,t*source.w);
    float coverage=min(1.,sq(blocker.w/penumbra));
    return sunlight*(1.-coverage*(1.-smoothstep(-penumbra,penumbra,edge)));
  }
  vec3 viewAt(vec3 p){return normalize(eye-p);}
`;

const blueMarble=bodyCommon+/* glsl */`
  uniform sampler2D earth,night,clouds;
  void main(){
    vec3 n=normalize(pos);
    vec3 v=viewAt(n);
    float mu=max(0.,dot(n,v)),sun=dot(n,light);
    float exposure=incident(n);
    float day=smoothstep(-.17,.26,sun)*exposure;
    float grazing=pow(1.-mu,2.);
    vec2 uv=st+vec2(.19+.018*time,0.);
    vec3 land=texture2D(earth,uv).rgb;
    vec2 drift=vec2(.008*time+.026,.0);
    vec2 breeze=vec2(.004*sin(18.*uv.y+time*.09),.004*cos(16.*uv.x*TAU));
    vec2 weather=uv+drift+breeze;
    float water=smoothstep(.01,.22,land.b-land.r);
    float cloudsHere=texture2D(clouds,weather).r;
    float cirrus=texture2D(clouds,uv+vec2(-time*.003,.01)).r;
    // The solar terminator moves when a throw carries Earth past the sun.
    vec2 offset=vec2(dot(light,normalize(vec3(n.z,.0001,-n.x))),light.y);
    float shadow=texture2D(clouds,weather+.0035*offset).r;
    vec3 ocean=mix(vec3(.016,.082,.19),vec3(.035,.40,.49),smoothstep(.15,.68,land.g));
    vec3 daySide=mix(land*vec3(1.21,1.14,.96),ocean,water)*(1.-.47*shadow);
    float glint=pow(max(dot(reflect(-light,n),v),0.),86.);
    daySide+=water*glint*vec3(.98,.86,.61);
    daySide=mix(daySide,vec3(.93,.97,1.),clamp(cloudsHere*1.21+cirrus*.13,0.,1.));
    // Ethan: "a lot of it is a bit like fake". The planets had a bright blue
    // outline on every side, including the side facing away from the sun.
    // Air only glows where sunlight reaches it. Let the night go dark.
    vec3 ground=daySide*(.09+1.27*pow(max(sun,0.),.72));
    vec3 cities=texture2D(night,uv).rgb;
    float lights=max(0.,cities.r-.072)*smoothstep(.0,.16,cities.r-cities.b+.045);
    vec3 dark=daySide*vec3(.022,.044,.086)+vec3(.003,.007,.017)
      +vec3(1.,.65,.25)*lights*(1.9+detail*1.3)*(1.-.65*cloudsHere);
    vec3 c=mix(dark,ground,day);
    c+=vec3(.13,.38,.71)*grazing*(.05+.88*day);
    c+=vec3(.42,.84,1.)*pow(1.-mu,8.)*(.03+.72*day);
    c+=vec3(.67,.26,.065)*exposure*exp(-64.*sq(sun+.036))*(.06+.42*grazing);
    gl_FragColor=vec4(torn(c),1.);
  }`;

// Bands are defined in the equatorial plane of both meshes. The same
// density profile casts the rings' shadow, including gaps, on the planet.
const bands=/* glsl */`
  float interval(float x,float a,float b,float w){
    return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));
  }
  float rings(float r,float level){
    float a=interval(r,1.20,1.515,.009)*.32+interval(r,1.525,1.892,.006)*.90;
    a+=interval(r,1.944,2.16,.006)*.62+interval(r,2.165,2.23,.006)*.48;
    a+=interval(r,2.292,2.305,.003)*.72;
    float grit=noise2(vec2(r*97.,29.))*.47+noise2(vec2(r*38.,17.))*.45;
    grit+=level*.23*noise2(vec2(r*230.,6.));
    return a*(.4+.82*grit)*(1.-.74*interval(r,2.083,2.103,.005));
  }
`;

const saturn=bodyCommon+bands+/* glsl */`
  void main(){
    vec3 n=normalize(pos),v=viewAt(n);
    float sun=dot(n,light),mu=clamp(dot(n,v),0.,1.);
    // Let the belts slide back and forth past each other as the planet turns.
    // A constant difference in speed wound the small storms into fuzz, just
    // as it did to the gas round the black hole.
    vec2 q=n.xz; q=turn(time*.14+.34*sin(12.*n.y)*sin(.12*time))*q;
    vec2 a=vec2(q.x+q.y*.53,n.y);
    float storm=cloud(a*vec2(3.,9.)+.24*cloud(a*11.));
    float lat=n.y+.027*(storm-.47)+.007*cloud(a*vec2(17.,83.));
    float bands=noise2(vec2(15.*lat,2.))+.22*noise2(vec2(53.*lat,19.));
    bands+=.051*detail*noise2(vec2(lat*146.,q.y))+.06*sin(31.*lat+2.*q.y);
    vec3 c=mix(vec3(.42,.221,.126),vec3(1.,.86,.621),smoothstep(.18,.91,bands));
    c=mix(c,vec3(.42,.47,.49),smoothstep(.63,1.,abs(lat))*.82);
    c+=vec3(.10,.078,.046)*(.47+storm);
    float t=-n.y/(abs(light.y)<.001?.001:light.y);
    float ringShade=step(.0,t)*rings(length(n.xz+light.xz*t),detail);
    float lit=pow(max(sun+.032,0.),.55)*incident(n);
    c*=vec3(.026,.038,.060)+vec3(1.,.969,.90)*lit*(1.16-.90*ringShade);
    // A deep atmosphere gets darker towards its edge. A bright outline all
    // the way round made this look like a sticker.
    c*=mix(.52,1.,pow(mu,.5));
    c+=vec3(.25,.39,.6)*pow(1.-mu,3.)*(.02+.16*lit);
    c+=vec3(.83,.54,.24)*pow(1.-mu,4.)*lit*.24;
    gl_FragColor=vec4(torn(c),1.);
  }`;
// Fast swings give the rings a granular outer edge. Fixed per-grain
// orbits coast after the body stops, then fold back into the bands. — GPT-6.3 Astra
export function iceField(globe,u){
  const count=9700,seed=new Float32Array(3*count);
  let state=809;
  const sample=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  for(let i=0;i<count;i++)seed.set([sample(),sample(),sample()],3*i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(seed,3));
  const points=new T.Points(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:u,
    vertexShader:tidalVertex+`
      uniform float orbit,releaseIce,resolution;
      uniform vec3 lag;
      varying vec3 colour;
      void main(){
        float seed=position.z,energy=releaseIce*seed*seed;
        float r=mix(1.45,2.29,position.x),a=position.y*6.283185+orbit*pow(1.65/r,1.5);
        vec3 p=vec3(cos(a),0.,sin(a))*r;
        p+=energy*(.46*lag+vec3(p.x*.32,.27*sin(4.*a+28.*seed),p.z*.32));
        vec4 q=displace(p);
        if(q.w<.07){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        float sparkle=pow(.5+.5*sin(seed*146.+orbit*3.),6.);
        colour=mix(vec3(.59,.79,1.),vec3(1.,.78,.44),position.x)
          *(.037+.25*energy+sparkle*(.14+energy*.63))*q.w;
        gl_PointSize=clamp((.72+seed+sparkle*1.44)*resolution,1.,5.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
      }`,
    fragmentShader:`varying vec3 colour;
      void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(colour*exp(-dot(p,p)*13.),1.);}`
  }));
  points.frustumCulled=false;globe.add(points);
}

const ice=bodyCommon+bands+/* glsl */`
  uniform float releaseIce,orbit;
  void main(){
    float r=length(pos.xz);
    // Closest approach of the ray to the centre, in planet radii.
    float t=max(0.,-dot(pos,light));
    float sun=incident(pos)*smoothstep(.93,1.035,length(pos+light*t));
    float d=rings(r,detail);
    // Turn these waves as one piece. The individual grains above still
    // orbit at their own speeds without winding a texture ever tighter.
    float a=atan(pos.z,pos.x)-orbit;
    d*=1.-releaseIce*(.22+.55*smoothstep(1.69,2.28,r))*(.76+.24*sin(9.*a+31.*r));
    vec3 gravel=mix(vec3(.43,.32,.255),vec3(.94,.865,.73),.16+.48*d+.28*noise2(vec2(r*28.,3.)));
    // Match the planet's dark side, so the shadow falls across both alike.
    vec3 c=gravel*(vec3(.070,.094,.145)+sun*vec3(1.04,.97,.84));
    c+=sun*vec3(.32,.205,.093)*pow(max(dot(viewAt(pos),-light),0.),3.);
    gl_FragColor=vec4(torn(c),clamp(d*1.36*width,0.,1.));
  }`;
const star=bodyCommon+/* glsl */`
  void main(){
    vec3 n=normalize(pos);
    vec2 p=(n.xy+.62*n.z)*2.8;
    float flow=cloud(p*1.7+.21*time);
    float turbulence=cloud(p*4.+2.1*flow-.13*time);
    float grain=noise2(p*25.+turbulence*6.+time*.17);
    float mu=max(0.,dot(n,viewAt(n)));
    // Hotter in the middle and orange at the edge, where we see the cooler
    // gas higher up. The surface grain still shows through both.
    float heat=.04+.43*mu+.49*turbulence+.37*flow+.22*(grain-.5)*detail;
    vec3 c=mix(vec3(.87,.15,.023),vec3(1.18,.81,.27),smoothstep(.31,.79,heat));
    c=mix(c,vec3(1.,1.,.9),smoothstep(.71,.96,heat));
    gl_FragColor=vec4(torn(c),1.);
  }`;

export function billboard(size,uniforms,fragmentShader,additive=true){
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    blending:additive?T.AdditiveBlending:T.NormalBlending,
    vertexShader:`varying vec2 v;
      void main(){
        v=uv;
        vec4 centre=modelViewMatrix[3];
        centre.xy+=position.xy*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`varying vec2 v;uniform float time,detail;`+grain+fragmentShader
  });
  return new T.Mesh(new T.PlaneGeometry(size,size),mat);
}
const atmosphere=/* glsl */`
  uniform vec3 tint;uniform vec2 phase;uniform float sunlight;
  void main(){
    vec2 p=(v-.5)*3.;float r=length(p);
    // A thin crescent of air on the sunlit side, fading to nothing behind.
    float angle=.53+.47*dot(phase,normalize(p+vec2(.00001)));
    float air=exp(-abs(r-.99)*46.)*.52+exp(-abs(r-.98)*15.)*.17;
    gl_FragColor=vec4(tint*air*(.02+1.12*angle*angle*sunlight),1.);
  }`;
const corona=/* glsl */`
  void main(){
    vec2 p=(v-.5)*8.5;
    float r=length(p),a=atan(p.y,p.x+.00001);
    float d=abs(r-1.);
    vec2 q=vec2(cos(a),sin(a));
    float spicules=cloud(q*11.+r*.67+time*.39);
    float plasma=cloud(q*3.-vec2(r-.27*time));
    float fire=exp(-d*(3.1+spicules*12.))*(plasma+.84*spicules);
    float rays=pow(noise2(q*68.+time*.15),3.)*exp(-d*4.);
    float veil=exp(-d*1.95)*(.17+.58*plasma*plasma);
    float loop=0.;
    for(int i=0;i<6;i++){
      float f=float(i);
      float x=a-(f*1.13-2.96+time*.048);
      x=atan(sin(x),cos(x));
      float l=(.13+.27*noise2(vec2(f,7.)))*(.81+.2*sin(time*.6+f));
      float ring=length(vec2(x*1.26,d-.033))-l*(.87+.09*spicules);
      loop+=exp(-abs(ring)*98.)*(.2+.91*spicules);
    }
    // Keep the loops faint. At full strength they were a row of cartoon rings.
    vec3 col=vec3(1.,.34,.09)*(fire*.70+veil*.8+rays*.42+loop*.30);
    col+=vec3(1.,.82,.48)*(.60*exp(-47.*d)+.17*exp(-2.4*d));
    gl_FragColor=vec4(col*(1.-smoothstep(3.,4.22,r)),1.);
  }`;

// Ethan wants fast "lines being warped around", never lights that "look like
// copy and paste". The disc and the lens share these. Every light has its own
// lane, birthplace, speed, length and brightness, then dies and is replaced by
// a different one. Widths are in screen pixels so a line is as sharp in the
// small header as it is in the full portal.
export const lightLines=/* glsl */`
  // Fade detail out before it is finer than a pixel and turns to fuzz.
  float keep(float cells){return 1.-smoothstep(.45,1.1,cells);}
  // Noise that joins up after exactly one turn, with n cells in the circle.
  float ringNoise(float x,float turns,float n,float seed){
    vec2 p=vec2(x,fract(turns)*n),a=floor(p),f=p-a;
    f=f*f*(3.-2.*f);
    float here=min(a.y,n-1.),next=here+1.;
    next*=step(next,n-.5);
    vec2 s=vec2(a.x,a.x+1.)+seed*3.;
    here+=seed*7.;next+=seed*7.;
    return mix(mix(hash(vec2(s.x,here)),hash(vec2(s.y,here)),f.x),
               mix(hash(vec2(s.x,next)),hash(vec2(s.y,next)),f.x),f.y);
  }
  // A bright head and the path it has just taken. All four are in pixels:
  // distance from the path, distance behind the head, tail and thickness.
  float streak(float y,float trail,float reach,float girth){
    float glow=exp(-max(0.,trail)/reach)*smoothstep(0.,2.4,trail);
    return glow*exp(-sq(y/(girth*(.6+.5*glow))));
  }
  // One light per lane, winding inwards. The lane turns as a whole, so its
  // speed can differ from the next lane without ever shearing the line apart.
  // u is the orbit under this pixel, fine is how much of u one pixel covers.
  // Returns the light and a random number for its colour.
  vec2 orbiting(float u,float angle,float wide,float speed,float fine,float girth,float clock,float seed){
    float id=floor(u/wide),orbit=(id+.5)*wide;
    float a=hash(vec2(id,seed)),b=hash(vec2(id+37.,seed));
    float rate=.21+.15*a,life=clock*rate+b*9.;
    float born=floor(life),age=life-born;
    float c=hash(vec2(id+born*13.,seed+5.)),d=hash(vec2(id+born*29.,seed+11.));
    float omega=speed*(.86+.28*a)/pow(orbit,1.5);
    float behind=mod(TAU*c+omega*age/rate-angle,TAU);
    // The tail lies further out because that is where the light came from.
    float path=.27-.54*(age-behind*rate/omega);
    float y=(u/wide-id-.5-path)*wide/fine;
    float reach=min(1.45,omega*(.14+.44*d));
    float glow=streak(y,behind*orbit/fine,reach*orbit/fine,girth);
    glow*=smoothstep(0.,.13,age)*(1.-smoothstep(.76,1.,age));
    // A few bright lights among many faint ones, like a real star field.
    glow*=(.2+1.05*sq(fract(c*23.7)))*(1.-smoothstep(.2,.5,fine/wide));
    return vec2(glow,d);
  }
`;

// Curved image of both faces of the accretion disc. The near side crosses
// the horizon, the far side bends above and below it. This is an optical
// approximation for the toy, not a numerical relativity calculation.
const photonRing=lightLines+/* glsl */`
  uniform float tilt,roll,feeding;
  // Inner gas laps outer gas, so one texture wound by the clock gets tighter
  // for ever. Within a minute its stripes were thinner than a pixel, which is
  // where the fuzz came from. Let two sheets shear for a short while each and
  // hand over at their faintest. Every new sheet has a new pattern.
  float gas(float r,float angle,float fine){
    const float cycle=2.6;
    float speed=4.4/pow(max(.64,r),1.5),sum=0.,weight=0.;
    for(int i=0;i<2;i++){
      float life=time/cycle+.5*float(i),born=floor(life),age=life-born;
      float seed=mod(born,97.)+113.*float(i);
      float turns=(angle-speed*cycle*(age-.5))/TAU;
      float n=.50*(ringNoise(r*8.,turns,5.,seed)-.5)*keep(8.*fine);
      n+=.32*(ringNoise(r*21.,turns+.31,9.,seed+41.)-.5)*keep(21.*fine);
      n+=.22*(ringNoise(r*45.,turns+.67,17.,seed+73.)-.5)*keep(45.*fine);
      float w=1.-abs(2.*age-1.);
      sum+=n*w;weight+=w*w;
    }
    // Keep the contrast steady through the handover.
    return .5+sum/sqrt(weight);
  }
  // Colour, then how solid the gas is. The thin outer disc lets the bent
  // starlight behind it show through the gaps.
  vec4 plasma(float r,float angle,float fine,float girth,float side){
    float g=gas(r,angle,fine),fibre=smoothstep(.24,.79,g);
    float hot=min(1.,exp(-abs(r-1.12)*2.4)*(.57+.77*g));
    vec3 tint=mix(vec3(.8,.16,.028),vec3(1.,.60,.24),hot);
    tint=mix(tint,vec3(1.,.954,.79),hot*hot*hot);
    vec3 c=tint*(.2+1.06*fibre)*(.40+hot);
    float thread=orbiting(r,angle,.11,4.4,fine,girth,time,3.).x
      +orbiting(r,angle,.16,4.4,fine,girth,time,41.).x;
    c+=mix(vec3(1.,.73,.41),vec3(.79,.90,1.),.5-.5*side)*thread*(.34+.9*hot);
    // The left side comes towards us, so it is brighter than the right.
    c*=pow(1.+.15*side,-2.5)*(1.-smoothstep(1.41,2.91,r));
    return vec4(c,mix(1.,.3+.7*fibre,smoothstep(1.2,2.1,r)));
  }
  void main(){
    vec2 p=turn(roll)*((v-.5)*6.65);
    // Size of a screen pixel in horizon radii. Take it before any branch.
    float pixel=length(vec2(dFdx(p.x),dFdy(p.x)));
    float girth=max(1.,.009/pixel);
    float r=length(p),a=atan(p.y,p.x+.0001);
    float shadow=smoothstep(.828,.866,r);
    float edge=abs(r-.852);
    float side=clamp(p.x*.94,-1.,1.);
    float opticalTilt=tilt+.086;
    // At the tangent an image of the far side climbs over the horizon.
    // The near face stays in front, reflected once below the silhouette.
    float arc=length(vec2(p.x*.86,p.y-.053));
    float upper=1.+(arc-.913)*2.41;
    float arcMask=smoothstep(.81,1.,upper)*(1.-smoothstep(1.47,2.61,upper));
    float bent=arcMask*smoothstep(-.18,.25,p.y)*shadow;
    float lower=exp(-abs(r-.97)*28.)*smoothstep(.0,.7,-p.y)*shadow;
    // Follow the gas round the tilted disc, not round the screen. It then
    // races across the front and slows visibly as it turns at either end.
    vec2 plane=vec2(p.x*.88,p.y/opticalTilt);
    float outer=length(plane),azimuth=atan(plane.y,plane.x+.0001);
    float slant=length(vec2(plane.x*.88,plane.y/opticalTilt))/max(.01,outer);
    float stripe=1.-smoothstep(1.45,2.94,outer);
    float wings=smoothstep(.77,1.,outer)*stripe*shadow;
    float front=smoothstep(.69,1.,outer)*(1.-smoothstep(1.15,2.24,outer))*(1.-smoothstep(-.18,.018,p.y));
    // The far side moves left and the near side moves right. The image
    // underneath is the far side again, so it runs left as well. Most of this
    // square is empty, so only work out the gas where some is visible.
    vec3 col=vec3(0.);
    float cover=0.;
    if(bent>.002){
      vec4 far=plasma(upper,a,pixel*2.3,girth,side);
      col+=far.rgb*bent;cover+=far.a*bent;
    }
    if(lower>.002){
      col+=.62*plasma(1.+edge*3.,-a,pixel*3.,girth,side).rgb*lower;cover+=lower;
    }
    if(wings+front>.002){
      vec4 disc=plasma(outer,azimuth,pixel*slant,girth,side);
      col+=disc.rgb*(wings+front*(1.-.64*shadow));cover+=disc.a*(wings+front);
    }
    // A hard thin ring with little haze keeps the hole properly black.
    float ring=.95*exp(-edge*min(110.,.9/pixel))+.15*exp(-edge*16.)+.045*exp(-edge*3.);
    col+=vec3(1.,.48,.147)*(1.+feeding)*ring*(1.-.24*side);
    col+=vec3(1.,.79,.43)*exp(-abs(p.y+.12)*24.)*stripe*.10;
    float alpha=clamp(1.-shadow+cover+exp(-edge*8.)+max(col.r,.0),0.,1.);
    gl_FragColor=vec4(col/max(.001,alpha),alpha);
  }`;

// A roll changes the disc and the axes of its two jets together.
export function accretionRoll(rotation){
  return .19+.5*Math.sin(rotation.z)+.16*Math.sin(rotation.y);
}

// Light and sphere coordinates must transform together while the captured
// body tumbles. Keep the cloud layer independent of simulated spin.
export function celestial(kind,r,surface,maps){
  const tides=tidalUniforms();
  let stream,halo,last=0;
  const uniforms={...tides.u,lag:{value:new T.Vector3()},releaseIce:{value:0},orbit:{value:0},resolution:{value:1},time:{value:0},detail:{value:1},tilt:{value:.16},roll:{value:-.18},feeding:{value:0},
    source:{value:new T.Vector4()},blocker:{value:new T.Vector4()},sunlight:{value:1},
    light:{value:new T.Vector3()},eye:{value:new T.Vector3()},phase:{value:new T.Vector2()},
    tint:{value:kind==='ocean'?new T.Vector3(.22,.69,1.):new T.Vector3(.34,.25,.16)}};
  for(const [key,value] of Object.entries(maps))uniforms[key]={value};
  const globe=new T.Group();
  globe.scale.setScalar(r);surface.add(globe);
  if(kind==='void'){
    const disk=billboard(6.65,uniforms,photonRing,false);
    disk.renderOrder=2;globe.add(disk);
  }else{
    const material=new T.ShaderMaterial({uniforms,vertexShader:bodyVertex,
      fragmentShader:kind==='rings'?saturn:kind==='sun'?star:blueMarble});
    const mesh=new T.Mesh(new T.SphereGeometry(1,128,80),material);
    globe.add(mesh);
    if(kind==='rings'){
      globe.rotation.x=-.36;
      const ring=new T.RingGeometry(1.17,2.34,384,1);
      ring.rotateX(-Math.PI/2);
      const disk=new T.Mesh(ring,new T.ShaderMaterial({side:T.DoubleSide,uniforms,transparent:true,
        depthWrite:false,vertexShader:bodyVertex,fragmentShader:ice}));
      globe.add(disk);
      iceField(globe,uniforms);
    }
    halo=billboard(kind==='sun'?8.5:3,uniforms,kind==='sun'?corona:atmosphere);
    globe.add(halo);
    stream=tidalDust(globe,tides.u,kind==='ocean');
  }
  const rot=new T.Quaternion(),eye=uniforms.eye.value,light=uniforms.light.value;
  const relative=new T.Vector3();
  return (time,body,sun,pixels,companion,camera)=>{
    uniforms.time.value=time;
    uniforms.detail.value=detailAt(pixels);
    uniforms.feeding.value=body.hit;
    uniforms.roll.value=-accretionRoll(surface.rotation);
    uniforms.tilt.value=.098+.137*Math.abs(Math.sin(surface.rotation.x+.38));
    rot.copy(surface.parent.quaternion).multiply(surface.quaternion).multiply(globe.quaternion).invert();
    if(kind==='rings'){
      const energy=body.excited||0;
      uniforms.lag.value.copy(body.wake).sub(body.v).applyQuaternion(rot).clampLength(0,3.3);
      uniforms.releaseIce.value=energy;
      uniforms.orbit.value+=(time-last)*(.42+energy*2.15);
      uniforms.resolution.value=Math.sqrt(pixels/91);
      last=time;
    }
    const unit=r*surface.parent.scale.x;
    if(stream){
      tides.update(body,globe,unit);
      stream(pixels);halo.visible=!body.stream;
    }
    // Express both occluder and source in this rotating planet's local
    // radii. A disappearing sun leaves only city lights and sky fill.
    function locate(out,item){
      relative.subVectors(item.p,body.p).applyQuaternion(rot).divideScalar(unit);
      const radius=item.phase==='gone'?0:item.scale*item.radius;
      out.set(relative.x,relative.y,relative.z,radius/unit);
    }
    locate(uniforms.source.value,sun);
    locate(uniforms.blocker.value,companion);
    uniforms.sunlight.value=sun.phase==='gone'?0:sun.scale;
    light.subVectors(sun.p,body.p);
    uniforms.phase.value.set(light.x,light.y).normalize();
    light.normalize().applyQuaternion(rot);
    eye.subVectors(camera,body.p).divideScalar(unit).applyQuaternion(rot);
  };
}
