// The three spheres and the lens share the orbital frame. One unit of
// radius is the physical contact radius, independent of display scale.
// Light comes from the little sun. Rotate it into each planet's own frame
// so that clouds move over the globe and ring shadows stay attached.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {tidalUniforms,tidalVertex,tidalDust,tidalStretch} from './tides.mjs';
import {carve} from './wreckage.mjs';
import {genesis} from './arrivals.mjs';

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
  varying vec2 st,strand;
  void main(){
    pos=position;st=uv;strand=vec2(1.,0.);
    vec4 q=displace(position);
    if(falling){
      // Which side of the stream this is on, for streaks along its length.
      vec3 ref=abs(outward.z)>.9?vec3(1.,0.,0.):vec3(0.,0.,1.);
      vec3 a=normalize(cross(ref,outward));
      strand=vec2(dot(position,a),dot(position,cross(outward,a)));
    }
    width=q.w;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
  }`;
const bodyCommon=grain+/* glsl */`
  varying vec3 pos;
  varying vec2 st,strand;
  uniform float time,detail;
  uniform vec3 light,eye;
  uniform float sunlight;
  varying float width;
  // Cutting ragged gaps in the surface left hard-edged patches with nothing
  // behind them. Keep it whole. As it is squeezed it draws out into glowing
  // strands along the stream, and the loose gas around it softens the edge.
  vec3 torn(vec3 c){
    if(width>.999)return c;
    vec2 q=normalize(strand+vec2(.0001,0.));
    float lane=.62*noise2(q*7.+3.)+.38*noise2(q*17.+9.);
    float heat=1.-smoothstep(.05,.82,width);
    vec3 glow=mix(vec3(.95,.27,.06),vec3(1.,.84,.58),clamp(heat*heat*(.45+1.1*lane),0.,1.));
    return mix(c,glow*(.38+1.05*lane),heat*.9)+glow*.12*heat;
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
// Every star shares one surface. A red supergiant has a few boiling patches
// as wide as a planet's orbit. A white dwarf is smooth and very nearly white.
const star=bodyCommon+/* glsl */`
  uniform vec3 ember,flame,core;
  uniform float cells;
  void main(){
    vec3 n=normalize(pos);
    vec2 p=(n.xy+.62*n.z)*2.8*cells;
    float flow=cloud(p*1.7+.21*time);
    float turbulence=cloud(p*4.+2.1*flow-.13*time);
    float grain=noise2(p*25.+turbulence*6.+time*.17);
    float mu=max(0.,dot(n,viewAt(n)));
    // Hotter in the middle and orange at the edge, where we see the cooler
    // gas higher up. The surface grain still shows through both.
    float heat=.04+.43*mu+.49*turbulence+.37*flow+.22*(grain-.5)*detail;
    vec3 c=mix(ember,flame,smoothstep(.31,.79,heat));
    c=mix(c,core,smoothstep(.71,.96,heat));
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
  uniform vec3 tint;uniform vec2 phase;uniform float sunlight,air,fade;
  void main(){
    vec2 p=(v-.5)*3.;float r=length(p);
    // A thin crescent of air on the sunlit side, fading to nothing behind.
    float angle=.53+.47*dot(phase,normalize(p+vec2(.00001)));
    float haze=exp(-abs(r-.99)*46.)*.52+exp(-abs(r-.98)*15.)*.17;
    gl_FragColor=vec4(tint*haze*air*fade*(.02+1.12*angle*angle*sunlight),1.);
  }`;
const corona=/* glsl */`
  uniform vec3 aura,rim;uniform float air,fade;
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
    vec3 col=aura*(fire*.70+veil*.8+rays*.42+loop*.30);
    col+=rim*(.60*exp(-47.*d)+.17*exp(-2.4*d));
    gl_FragColor=vec4(col*air*fade*(1.-smoothstep(3.,4.22,r)),1.);
  }`;
// A pulsar is a lighthouse. Two beams sweep round with a tiny, very dense
// star, and it flashes when one of them crosses us. They swing in depth as
// well, so they shorten and brighten as they come towards the viewer.
const lighthouse=/* glsl */`
  uniform vec3 aura;uniform float beams,fade,seed;
  void main(){
    vec2 p=(v-.5)*26.;
    float a=time*2.6+seed,r=length(p);
    vec3 way=vec3(.86*cos(a),.51,.86*sin(a));
    way.xy=turn(.7*sin(seed*2.3))*way.xy;
    float reach=max(.12,length(way.xy));
    vec2 along=way.xy/reach;
    float x=dot(p,along),y=dot(p,vec2(-along.y,along.x)),d=abs(x);
    float cone=.13+.075*d;
    float beam=exp(-sq(y/cone))+.45*exp(-sq(y/(cone*.3)));
    beam*=exp(-d/(5.4*reach))*smoothstep(.7,1.7,d)*(.8+.2*sin(d*3.-time*9.));
    float flash=pow(abs(way.z)/.86,14.);
    vec3 c=mix(aura,vec3(1.),.35)*beam*(.62+.5*flash);
    c+=mix(aura,vec3(1.),.6)*flash*(.7*exp(-r*.85)+.5*exp(-min(abs(p.x),abs(p.y))*3.2-r*.5));
    gl_FragColor=vec4(c*beams*fade*(1.-smoothstep(9.,13.,r)),1.);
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
  uniform float tilt,roll,feeding,turnway;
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
    // The second hole turns clockwise. Its bright side swaps over as well.
    p.x*=turnway;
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
    // From higher up we see the far side directly, so less of it is bent
    // over the top. The disc now swings through all of these views.
    float above=smoothstep(.22,.55,tilt);
    float bent=arcMask*smoothstep(-.18,.25,p.y)*shadow*(1.-.72*above);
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
    col+=vec3(1.,.79,.43)*exp(-abs(p.y+.12)*24.)*stripe*.10*(1.-above);
    float alpha=clamp(1.-shadow+cover+exp(-edge*8.)+max(col.r,.0),0.,1.);
    gl_FragColor=vec4(col/max(.001,alpha),alpha);
  }`;

// A roll changes the disc and the axes of its two jets together.
export function accretionRoll(rotation){
  return .19+.5*Math.sin(rotation.z)+.16*Math.sin(rotation.y);
}

// Noise through the solid body, so there is no seam and no pinched pole.
export const solid=/* glsl */`
  float leaf(vec2 a,vec2 f){
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),f.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),f.x),f.y);
  }
  float noise3(vec3 p){
    vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
    vec2 a=i.xy+i.z*vec2(37.,17.);
    return mix(leaf(a,f.xy),leaf(a+vec2(37.,17.),f.xy),f.z);
  }
  // Averages about .48.
  float fold(vec3 p){
    float n=0.,s=.5;
    for(int i=0;i<5;i++){n+=s*noise3(p);p=p.yzx*2.03+vec3(11.3,5.7,19.1);s*=.5;}
    return n;
  }
`;

// Uranus has thin dark hoops with clear space between them. The others get
// the same broad ice as Saturn. Less than zero means the thin kind.
const hoops=/* glsl */`
  uniform float ring;
  float hoop(float r){
    if(ring>=0.)return ring*rings(r,detail);
    float w=mix(.018,.006,detail);
    return -ring*(.8*interval(r,1.98,2.015,w)+.34*interval(r,1.85,1.865,w)
      +.28*interval(r,1.735,1.748,w)+.24*interval(r,1.62,1.63,w));
  }
`;

// Ethan asked for "way more planets, really cool planets" and "famous
// planets". One shader draws six kinds of surface. The engine supplies the
// colours and traits, so a planet nobody has seen costs no more than Mars.
const foreign=bodyCommon+bands+solid+hoops+/* glsl */`
  uniform int family;
  uniform vec3 deep,mid,pale,accent,tint,quirks;
  uniform vec4 traits;
  uniform float seed,air;
  // Bowls with raised rims. Below zero is the floor of one.
  float pits(vec3 p){
    vec3 i=floor(p-.5);
    float h=0.;
    for(int x=0;x<2;x++)for(int y=0;y<2;y++)for(int z=0;z<2;z++){
      vec3 c=i+vec3(float(x),float(y),float(z));
      vec2 k=c.xy+c.z*vec2(37.,17.);
      float a=hash(k+.37),b=hash(k+7.91),e=hash(k+19.3);
      float size=.13+.31*b*b;
      float d=length(p-c-.5-.36*(2.*vec3(a,b,e)-1.))/size;
      h+=size*step(.3,e)*(.42*exp(-sq((d-1.05)*4.5))-.95*max(0.,1.-d*d));
    }
    return h;
  }
  float terrain(vec3 n){
    float h=.5*fold(n*2.3+seed)+.2*detail*noise3(n*17.+seed);
    if(family==1)h+=traits.x*(.62*pits(n*2.7+seed)+.36*pits(n*6.3+seed+5.)+.2*detail*pits(n*14.+seed+9.));
    return h;
  }
  float veins(vec3 p){
    float n=0.,s=1.;
    for(int i=0;i<3;i++){
      n=max(n,s*pow(1.-abs(2.*noise3(p)-1.),16.));p=p.zxy*1.9+7.3;s*=.72;
    }
    return n;
  }
  void main(){
    vec3 n=normalize(pos),v=viewAt(n),c,fire=vec3(0.);
    float mu=clamp(dot(n,v),0.,1.),sun=dot(n,light),lat=abs(n.y);
    float bump=1.,gloss=0.;
    if(family==0){
      // Belts slide past each other and back. They never wind up.
      vec2 q=turn(.3*sin(9.*n.y+seed)*sin(.1*time+seed))*n.xz;
      float churn=fold(vec3(q*1.7,n.y*6.)+seed);
      float y=n.y+.09*traits.y*(churn-.48);
      float belts=.72*noise2(vec2(y*traits.x+seed,3.))+.28*noise2(vec2(y*traits.x*3.7,seed));
      float eddy=fold(vec3(q.x*3.4,y*21.,q.y*3.4)+2.2*churn+seed);
      float b=belts+.42*traits.y*(eddy-.48);
      c=mix(deep,mid,smoothstep(.2,.48,b));
      c=mix(c,pale,smoothstep(.5,.78,b));
      c*=.84+.34*eddy;
      // One great storm that has been turning for centuries.
      vec3 s=normalize(vec3(cos(seed),-.36,sin(seed)));
      if(traits.z>0.&&dot(n,s)>0.){
        vec2 o=vec2(dot(n,normalize(vec3(-s.z,0.,s.x)))/.27,(n.y-s.y)/.135);
        float gyre=length(o)+.12*(eddy-.48);
        float curl=.5+.5*sin(9.*gyre-2.*atan(o.y,o.x+.0001)+.5*time);
        c=mix(c,pale,traits.z*.6*exp(-sq((gyre-1.13)*5.)));
        c=mix(c,accent*(.78+.3*curl),traits.z*(1.-smoothstep(.74,1.02,gyre)));
      }
      c=mix(c,deep*.7+tint*.2,traits.w*smoothstep(.66,.98,lat));
      // The hottest giants glow through the gaps in their own clouds.
      fire=accent*quirks.z*sq(1.-smoothstep(.2,.62,b));
    }else if(family==1){
      float plains=fold(n*traits.y+seed*1.3),fine=fold(n*7.+seed);
      c=mix(deep,mid,smoothstep(.36,.54,plains+.2*(fine-.48)));
      c=mix(c,pale,.7*smoothstep(.44,.7,fine));
      if(quirks.x>0.){
        // Io's volcanoes, dark in the middle with a red ring of sulphur.
        float vent=pits(n*3.1+seed);
        c=mix(c,accent,quirks.x*.75*smoothstep(.02,.09,vent));
        c=mix(c,deep*.3,quirks.x*smoothstep(.05,.18,-vent));
      }
      if(quirks.y>0.&&n.z>0.){
        // Pluto's bright heart, a plain of frozen nitrogen.
        vec2 h=(n.xy+vec2(-.05,.08)+.05*(fine-.48))*2.2;
        float a=dot(h,h)-1.;
        c=mix(c,accent,quirks.y*(1.-smoothstep(-.03,.03,a*a*a-h.x*h.x*h.y*h.y*h.y)));
      }
      if(traits.z>0.){
        float edge=traits.z+.12*(fine-.48);
        c=mix(c,vec3(.94,.96,1.),smoothstep(edge,edge+.03,lat));
      }
    }else if(family==2){
      float lines=veins(n*traits.x*2.+.6*noise3(n*3.+seed)+seed);
      c=mix(mid,pale,smoothstep(.34,.6,fold(n*3.+seed)));
      c=mix(c,deep,.55*smoothstep(.48,.62,fold(n*1.5+seed+4.)));
      c=mix(c,accent,traits.y*lines);gloss=.55;
    }else if(family==3){
      float plate=fold(n*traits.x+seed);
      float seam=pow(clamp(1.-abs(2.*fold(n*traits.x*1.6+.5*plate+seed)-.96),0.,1.),10.);
      c=mix(mix(deep,mid,smoothstep(.3,.6,plate)),pale,.5*smoothstep(.5,.7,fold(n*9.+seed)));
      fire=mix(accent,vec3(1.,.93,.7),smoothstep(.55,1.,seam))*seam*traits.y*(.82+.18*sin(.6*time+20.*plate));
    }else if(family==4){
      vec3 q=vec3(n.x,2.3*n.y+.55*lat,n.z);
      float w=fold(q*traits.x+1.7*fold(q*1.3+seed)+seed+vec3(0.,0.,.03*time));
      c=mix(deep,mid,smoothstep(.3,.48,w));
      c=mix(mid,mix(c,pale,smoothstep(.46,.66,w)),traits.y);
    }else{
      float land=fold(n*traits.x+.35*noise3(n*5.+seed)+seed),fine=fold(n*7.+seed);
      float shore=smoothstep(-.008,.008,land-traits.y);
      vec3 sea=mix(deep*2.1,deep,smoothstep(0.,.13,traits.y-land));
      c=mix(sea,mix(accent,mid,smoothstep(.0,.13,land-traits.y+.3*(fine-.48)))*(.7+.6*fine),shore);
      float edge=traits.z+.14*(fine-.48);
      c=mix(c,vec3(.95,.97,1.),smoothstep(edge,edge+.03,lat));
      vec3 q=n;q.xz=turn(.014*time)*q.xz;
      float sky=smoothstep(.47,.64,fold(q*vec3(2.4,4.2,2.4)+.9*fold(q*3.+seed)+seed));
      c=mix(c,vec3(.96,.98,1.),sky*traits.w);gloss=(1.-shore)*(1.-sky);
    }
    if(family==1||family==2){
      // Real height, lit from the real sun, so every crater throws a shadow
      // the right way and it swings round as the planet moves.
      vec3 up=light-n*sun;
      bump=clamp(1.+13.*traits.w*(terrain(n)-terrain(normalize(n+.02*up))),.12,1.9);
    }
    float lit=pow(max(sun+.03,0.),.72)*incident(n);
    if(ring!=0.){
      float t=-n.y/(abs(light.y)<.001?.001:light.y);
      lit*=1.-.82*step(0.,t)*min(1.,hoop(length(n.xz+light.xz*t)));
    }
    c*=vec3(.022,.032,.055)+vec3(1.,.97,.92)*lit*bump*1.28;
    c+=gloss*lit*pow(max(dot(reflect(-light,n),v),0.),60.)*vec3(.9,.86,.7);
    c*=mix(1.,mix(.55,1.,sqrt(mu)),min(1.,air));
    c+=tint*air*pow(1.-mu,3.)*(.015+.75*lit);
    c+=fire*(1.-.55*min(1.,lit));
    gl_FragColor=vec4(torn(c),1.);
  }`;
const hoopLight=bodyCommon+bands+hoops+/* glsl */`
  uniform vec3 mid,pale;
  void main(){
    float r=length(pos.xz),t=max(0.,-dot(pos,light)),d=hoop(r);
    float sun=incident(pos)*smoothstep(.93,1.035,length(pos+light*t));
    vec3 c=mix(mid,pale,clamp(.3+.6*d,0.,1.))*(vec3(.06,.08,.12)+sun*vec3(1.02,.97,.9));
    gl_FragColor=vec4(torn(c),clamp(d*1.3*width,0.,1.));
  }`;

// Copy one of the engine's looks onto a shader. Our own Sun has none, and
// keeps the colours it starts with until it is swallowed or blown apart.
function wear(u,{paint}){
  for(const [key,value] of Object.entries(paint)){
    if(!u[key])continue;
    if(Array.isArray(value))u[key].value.fromArray(value);
    else u[key].value=value;
  }
  if(paint.aura)u.rim.value.copy(u.aura.value).lerp(u.core.value,.65);
}
const v3=(x,y,z)=>({value:new T.Vector3(x,y,z)});
const starColours=()=>({ember:v3(.87,.15,.023),flame:v3(1.18,.81,.27),core:v3(1,1,.9),
  aura:v3(1,.34,.09),rim:v3(1,.82,.48),cells:{value:1},air:{value:1},fade:{value:1},beams:{value:0},seed:{value:0}});

// A generated planet or star, with whatever goes round it. The same meshes
// are used again for the next one, so a new arrival compiles nothing.
let ball=null;
export function wanderer(slot,r,surface){
  const stellar=slot==='star',tides=tidalUniforms();
  ball??=new T.SphereGeometry(1,128,80);
  const dressing=drag=>({...drag,...starColours(),time:{value:0},detail:{value:1},
    source:{value:new T.Vector4()},blocker:{value:new T.Vector4()},sunlight:{value:1},
    light:v3(0,0,1),eye:v3(0,0,8),phase:{value:new T.Vector2(1,0)},family:{value:1},
    deep:v3(.28,.27,.27),mid:v3(.55,.53,.51),pale:v3(.86,.84,.8),accent:v3(1,1,1),tint:v3(0,0,0),
    quirks:v3(0,0,0),traits:{value:new T.Vector4(1,2.2,0,1.4)},ring:{value:0}});
  const u=dressing(tides.u),m=dressing(tidalUniforms().u);
  const globe=new T.Group();globe.scale.setScalar(r);surface.add(globe);
  const skin=uniforms=>new T.ShaderMaterial({uniforms,vertexShader:bodyVertex,fragmentShader:stellar?star:foreign});
  const mesh=new T.Mesh(ball,skin(u)),moon=new T.Mesh(ball,skin(m));
  mesh.frustumCulled=false;globe.add(mesh);surface.add(moon);
  const halo=billboard(stellar?8.5:3,u,stellar?corona:atmosphere);globe.add(halo);
  let hoopMesh=null,rays=null;
  if(stellar){
    rays=billboard(26,u,lighthouse);globe.add(rays);
    moon.add(billboard(8.5,m,corona));
  }else{
    const plane=new T.RingGeometry(1.17,2.34,256,14);plane.rotateX(-Math.PI/2);
    hoopMesh=new T.Mesh(plane,new T.ShaderMaterial({side:T.DoubleSide,uniforms:u,transparent:true,
      depthWrite:false,vertexShader:bodyVertex,fragmentShader:hoopLight}));
    hoopMesh.frustumCulled=false;globe.add(hoopMesh);
  }
  const dust=tidalDust(globe,tides.u,!stellar);
  const outer=new T.Quaternion(),inner=new T.Quaternion(),at=new T.Vector3(),toSun=new T.Vector3(),toEye=new T.Vector3(),other=new T.Vector3();
  let worn=null,last=null,day=0,lap=0;
  // Where the moon is and how fast it is going round, in case its planet is
  // smashed. Nothing holds it after that, so it flies on.
  const satellite={p:new T.Vector3(),v:new T.Vector3(),q:new T.Quaternion(),size:0};
  return (time,body,sun,pixels,companion,camera)=>{
    const {look,stream}=body;
    if(look!==worn){
      worn=look;wear(u,look);day=0;lap=look.lead;
      if(stellar){
        // Two stars that were born together, or a gold one and a blue one.
        wear(m,look);m.cells.value*=1.5;m.beams.value=0;
        if(look.cold){m.ember.value.set(.3,.52,1);m.flame.value.set(.72,.87,1);m.core.value.set(1,1,1);
          m.aura.value.set(.35,.6,1);m.rim.value.set(.75,.88,1);}
      }else m.seed.value=look.paint.seed+11;
      if(hoopMesh)hoopMesh.visible=!!look.paint.ring;
    }
    const dt=last===null?0:Math.max(0,Math.min(.6,time-last));last=time;
    // Stop turning once it is coming apart. The stream now owns the shape.
    if(!stream){day+=dt*look.day;lap+=dt*look.pace;}
    globe.rotation.y=day;
    const unit=r*surface.parent.scale.x,fade=stream?Math.exp(-4.5*body.elapsed):1;
    u.time.value=m.time.value=time;u.detail.value=detailAt(pixels);u.fade.value=m.fade.value=fade;
    halo.visible=fade>.01&&look.paint.air>0;
    if(rays)rays.visible=fade>.01&&look.paint.beams>0;
    outer.copy(surface.parent.quaternion).multiply(surface.quaternion).invert();
    inner.copy(globe.quaternion).invert();
    toSun.subVectors(sun.p,body.p);
    u.phase.value.set(toSun.x,toSun.y).normalize();
    toSun.applyQuaternion(outer).divideScalar(unit);
    toEye.subVectors(camera,body.p).applyQuaternion(outer).divideScalar(unit);
    const glow=sun.lit??(sun.phase==='gone'?0:sun.scale),wide=sun.radius/unit;
    u.sunlight.value=m.sunlight.value=glow;
    // The moon and its planet can each cast a shadow on the other.
    const size=look.moon*fade,far=stellar?1.35+look.moon:look.paint.ring?2.8:2.15;
    moon.visible=size>.01;
    if(moon.visible){
      at.set(Math.cos(lap)*far,.3*Math.sin(lap)*far,Math.sin(lap)*far);
      moon.position.copy(at).multiplyScalar(r);moon.scale.setScalar(size*r);
      moon.updateMatrix();
      const place=(out,p)=>out.copy(p).sub(at).divideScalar(size);
      place(other,toSun);m.source.value.set(other.x,other.y,other.z,wide/size);
      m.light.value.copy(other).normalize();
      place(m.eye.value,toEye);
      other.copy(at).multiplyScalar(-1/size);m.blocker.value.set(other.x,other.y,other.z,1/size);
      m.detail.value=detailAt(pixels*size);
      other.copy(at).applyQuaternion(inner);
      u.blocker.value.set(other.x,other.y,other.z,size);
    }else{
      other.subVectors(companion.p,body.p).applyQuaternion(outer).applyQuaternion(inner).divideScalar(unit);
      u.blocker.value.set(other.x,other.y,other.z,companion.phase==='gone'?0:companion.scale*companion.radius/unit);
    }
    toSun.applyQuaternion(inner);
    u.source.value.set(toSun.x,toSun.y,toSun.z,wide);
    u.light.value.copy(toSun).normalize();
    u.eye.value.copy(toEye).applyQuaternion(inner);
    outer.invert();body.pose?.copy(outer).multiply(globe.quaternion);
    body.moon=moon.visible&&!stellar&&!stream?satellite:null;
    if(body.moon){
      satellite.p.copy(at).applyQuaternion(outer).multiplyScalar(unit).add(body.p);
      satellite.v.set(-Math.sin(lap),.3*Math.cos(lap),Math.cos(lap)).multiplyScalar(far*look.pace*unit).applyQuaternion(outer);
      satellite.q.copy(outer);satellite.size=size*unit;
    }
    tides.update(body,globe,unit);dust(pixels);
  };
}

// Light and sphere coordinates must transform together while the captured
// body tumbles. Keep the cloud layer independent of simulated spin.
export function celestial(kind,r,surface,maps){
  const tides=tidalUniforms();
  let stream,halo,last=0,worn=null;
  const uniforms={...tides.u,...starColours(),turnway:{value:1},lag:{value:new T.Vector3()},releaseIce:{value:0},orbit:{value:0},resolution:{value:1},time:{value:0},detail:{value:1},tilt:{value:.16},roll:{value:-.18},feeding:{value:0},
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
    // A stream is far longer than the planet it came from.
    mesh.frustumCulled=false;
    globe.add(mesh);
    if(kind==='rings'){
      globe.rotation.x=-.36;
      // Enough rows across to curve. With one, a stretched ring went angular.
      const ring=new T.RingGeometry(1.17,2.34,384,18);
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
    uniforms.roll.value=body.axis?-body.axis.roll:-accretionRoll(surface.rotation);
    uniforms.turnway.value=body.axis?.turn<0?-1:1;
    uniforms.tilt.value=body.axis?body.axis.tilt:.098+.137*Math.abs(Math.sin(surface.rotation.x+.38));
    if(body.look&&body.look!==worn){worn=body.look;wear(uniforms,worn);}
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
      // Its light dies down over a moment. Switching it off was a visible pop.
      uniforms.fade.value=body.stream?Math.exp(-4.5*body.elapsed):1;
      stream(pixels);halo.visible=uniforms.fade.value>.01;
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
    uniforms.sunlight.value=sun.lit??(sun.phase==='gone'?0:sun.scale);
    light.subVectors(sun.p,body.p);
    uniforms.phase.value.set(light.x,light.y).normalize();
    light.normalize().applyQuaternion(rot);
    eye.subVectors(camera,body.p).divideScalar(unit).applyQuaternion(rot);
    body.pose?.copy(rot).invert();
  };
}

// ---- Broken worlds ----
// Ethan wants planets that crash to "break up into parts, like a demolition
// simulation". wreckage.mjs cuts and moves the parts. This draws them. The
// outside of a part is painted by the shader that painted the whole planet,
// from the same place on it, so a coastline or a cloud belt runs on across the
// break. A cut face shows what was underneath: crust, mantle, then a hot core.
//
// Bend every part with one shared crumple. It keeps the outside round and it
// moves both sides of a crack together, so they still fit. The straight cuts
// underneath looked like slices of fruit. — Claude Opus 5.6
const ruinVertex=grain+solid+tidalStretch+/* glsl */`
  attribute vec3 cut;
  uniform vec3 heart,shape;
  varying vec3 pos,face;
  vec3 crumple(vec3 p){
    float r=length(p);
    if(r<.0001)return p;
    vec3 a=p*2.7,b=p*6.6;
    vec3 aside=.12*(vec3(noise3(a+3.1),noise3(a+17.7),noise3(a+29.3))-.5)
      +.034*(vec3(noise3(b+5.3),noise3(b+11.9),noise3(b+23.7))-.5);
    // Nothing moves in or out at the surface, only sideways.
    return normalize(p/r+aside)*r*(1.+.24*(1.-r*r)*(noise3(p*3.3+41.)-.5));
  }
  void main(){
    pos=crumple(position);face=cut;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(stretch(pos*shape-heart),1.);
  }`;

const interior=/* glsl */`
  varying vec3 face;
  uniform vec3 shape,shellA,shellB,mantle,lava,depths;
  uniform vec4 strike,bruise;
  uniform float embers,bare;
  // From a dull red, through the colour of this world's own lava, to white. — Claude Opus 5.6
  vec3 incandescent(float t){
    vec3 c=lava*1.1*smoothstep(.06,.55,t);
    c=mix(c,mix(lava,vec3(1.,.84,.46),.72)*1.15,smoothstep(.45,.9,t));
    return mix(c,vec3(1.,.96,.86)*1.2,smoothstep(.9,1.35,t));
  }
  float ridge(float n){return 1.-abs(2.*n-1.);}
  float crag(vec3 p){
    return .5*ridge(noise3(p*5.3+7.))+.3*(.4+.6*detail)*ridge(noise3(p*12.7+3.))+.2*detail*noise3(p*29.+11.);
  }
  float struck(vec3 p){
    vec3 a=p-strike.xyz,b=p-bruise.xyz;
    return max(strike.w*exp(-4.*dot(a,a)),bruise.w*exp(-16.*dot(b,b)));
  }
  void inside(){
    // Real relief, lit from the real sun, so a broken face is rough rock and
    // not a flat polygon with a picture on it. — Claude Opus 5.6
    vec3 n=normalize(face/shape);
    vec3 s=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))),t=cross(n,s);
    float h=crag(pos);
    const float e=.012;
    vec3 slope=(s*(crag(pos+s*e)-h)+t*(crag(pos+t*e)-h))/e;
    vec3 m=normalize(n-.034*slope);
    float r=length(pos)+.05*(noise3(pos*4.1+2.)-.5)+.02*(h-.5);
    float shell=smoothstep(depths.x-.012,depths.x+.012,r);
    float core=1.-smoothstep(depths.y-.08,depths.y+.08,r);
    // The outer layers were laid down one on top of another. — Claude Opus 5.6
    float bed=.6*noise2(vec2(r*34.,3.))+.4*noise2(vec2(r*83.,9.));
    vec3 stone=mix(mantle*(.6+.7*h),mix(shellB,shellA,smoothstep(.2,.8,bed)),shell)*(.55+.75*h);
    stone*=1.-.5*exp(-sq((r-depths.x)*55.));
    // While a crack is still narrow no daylight gets down it. — Claude Opus 5.6
    float sun=max(0.,dot(m,light))*sunlight*bare;
    vec3 v=viewAt(pos);
    vec3 c=stone*(vec3(.05,.064,.1)*(.35+.65*bare)+vec3(1.,.96,.9)*1.25*sun);
    c+=depths.z*sun*pow(max(dot(reflect(-light,m),v),0.),34.)*vec3(.9,.95,1.);
    // It cools from the outside in. The skin goes dark first and the glow is
    // left in the cracks, like the crust on a lava flow. — Claude Opus 5.6
    float warm=core+.5*(1.-shell)*(1.-smoothstep(depths.y,depths.x+.05,r))+.8*struck(pos);
    float seam=pow(ridge(noise3(pos*6.1+19.)),7.);
    float hot=warm*(.68+.45*h)+.5*seam*min(1.,1.6*warm)-1.15*(1.-embers);
    c*=1.-.75*smoothstep(0.,.6,hot);
    gl_FragColor=vec4(c+incandescent(hot),1.);
  }
  void main(){
    if(dot(face,face)>.2){inside();return;}
    vec3 p=normalize(pos);
    st=vec2(atan(p.z,-p.x)/TAU,1.-acos(clamp(p.y,-1.,1.))/PI);
    skin();
    // Scorched where it was struck, and glowing there for a while. — Claude Opus 5.6
    float soot=struck(pos)*(.5+.7*noise3(pos*9.+5.));
    gl_FragColor.rgb=gl_FragColor.rgb*(1.-.8*min(1.,soot))+incandescent(1.25*soot-1.15*(1.-embers));
  }`;

// Open one of the surface shaders up, so it can be called for the outside of
// a part. These parts never fall in a stream, so its varyings can go. — Claude Opus 5.6
const opened=source=>source
  .replace('varying vec2 st,strand;','vec2 st=vec2(0.),strand=vec2(1.,0.);')
  .replace('varying float width;','float width=1.;')
  .replace('void main(){','void skin(){');
// A part has no mesh coordinates, so longitude comes from the position. It
// jumps by one whole turn at the date line. Take that jump out of the texture
// gradient, or a thin blurred seam runs from pole to pole. — Claude Opus 5.6
const chart=/* glsl */`
  vec4 chart(sampler2D map,vec2 at){
    vec2 dx=dFdx(at),dy=dFdy(at);
    dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
    return textureGrad(map,at,dx,dy);
  }
`;
const ruins={
  world:opened(foreign)+interior,
  ocean:chart+opened(blueMarble).replaceAll('texture2D(','chart(')+solid+interior,
  rings:opened(saturn)+solid+interior
};

// The colour of the outer layers, of the rock below and of anything molten.
// Then how deep the layers go, where the core starts and how glassy it is.
// Gas, rock, ice, molten, haze and living, as in arrivals.mjs. — Claude Opus 5.6
const strata=[
  p=>[p.pale,p.mid,[.30,.36,.50],[1,.52,.17],[.62,.27,.5]],
  p=>[p.mid,p.deep,[.31,.21,.17],[1,.33,.06],[.86,.38,.04]],
  p=>[p.pale,p.deep,[.27,.26,.29],[1,.40,.12],[.66,.24,.9]],
  p=>[p.pale,p.mid,[.20,.09,.06],p.accent,[.93,.72,0]],
  p=>[p.mid,p.deep,[.34,.20,.13],[1,.36,.07],[.88,.42,.05]],
  ()=>[[.52,.45,.37],[.25,.21,.21],[.36,.15,.09],[1,.36,.07],[.90,.47,.06]]
];
const plain={paint:{family:1,deep:[.29,.26,.24],mid:[.48,.45,.42],pale:[.67,.63,.58],accent:[.8,.76,.7],
  tint:[0,0,0],traits:[1,1.3,0,1.6],air:0,ring:0,quirks:[0,0,0],seed:7.5}};
// Every moon is the same grey rock, whatever its planet is like. These are the
// colours a wanderer starts with. Only the pattern of craters differs. — Claude Opus 5.6
const lunar={paint:{...plain.paint,deep:[.28,.27,.27],mid:[.55,.53,.51],pale:[.86,.84,.8],accent:[1,1,1],
  traits:[1,2.2,0,1.4],air:1}};
const golden={family:0,deep:[.42,.22,.13],mid:[.71,.50,.32],pale:[1,.86,.62]};

// Light falls on each part from where the sun really is, as the part turns. — Claude Opus 5.6
const daylight=sun=>sun.lit??(sun.phase==='gone'?0:sun.scale);

export function brokenWorlds(space,maps){
  const spare={world:[],ocean:[],rings:[]},moments=new Map();
  const inverse=new T.Quaternion(),at=new T.Vector3();
  function build(kind){
    const u={time:{value:0},detail:{value:1},sunlight:{value:1},light:v3(0,0,1),eye:v3(0,0,8),
      source:{value:new T.Vector4()},blocker:{value:new T.Vector4()},family:{value:1},
      deep:v3(0,0,0),mid:v3(0,0,0),pale:v3(0,0,0),accent:v3(0,0,0),tint:v3(0,0,0),quirks:v3(0,0,0),
      traits:{value:new T.Vector4()},seed:{value:0},air:{value:0},ring:{value:0},
      heart:v3(0,0,0),shape:v3(1,1,1),strain:{value:new T.Vector4(1,0,0,0)},embers:{value:1},bare:{value:1},
      strike:{value:new T.Vector4()},bruise:{value:new T.Vector4()},
      shellA:v3(0,0,0),shellB:v3(0,0,0),mantle:v3(0,0,0),lava:v3(0,0,0),depths:v3(0,0,0)};
    for(const [key,value] of Object.entries(maps))u[key]={value};
    const mesh=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({uniforms:u,
      vertexShader:ruinVertex,fragmentShader:ruins[kind]}));
    mesh.frustumCulled=false;mesh.visible=false;space.add(mesh);
    return {mesh,u};
  }
  // One of each from the start, so that the first crash compiles nothing and
  // the fine sphere is ready to cut. Parts go back on the shelf afterwards.
  for(const kind of Object.keys(spare))spare[kind].push(build(kind));
  carve([]);
  return (piece,time)=>{
    const kind=piece.kind==='ocean'||piece.kind==='rings'?piece.kind:'world';
    const item=spare[kind].pop()??build(kind),{mesh,u}=item;
    const look=piece.moon?lunar:piece.look??plain,paint=kind==='rings'?golden:kind==='ocean'?{family:5}:look.paint;
    if(kind==='world'){
      wear(u,look);
      // The rings have gone, and with them their shadow.
      u.ring.value=0;
      if(piece.moon)u.seed.value=(piece.look??plain).paint.seed+11;
    }
    // Belts and oceans are drawn by the clock. Stop it where the planet broke.
    if(!moments.has(piece.wreck))moments.set(piece.wreck,time);
    if(moments.size>40)moments.delete(moments.keys().next().value);
    u.time.value=moments.get(piece.wreck)??time;
    strata[paint.family](paint).forEach((value,i)=>u[['shellA','shellB','mantle','lava','depths'][i]].value.fromArray(value));
    u.strike.value.set(...piece.wound.at,piece.wound.depth);
    u.bruise.value.set(...(piece.bruise?.at??[0,0,0]),piece.bruise?.depth??0);
    u.heart.value.copy(piece.heart);u.shape.value.fromArray(piece.shape);
    const {position,cut,index}=carve(piece.cuts||[]),geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geometry.setAttribute('cut',new T.Float32BufferAttribute(cut,3));
    geometry.setIndex(index);
    mesh.geometry.dispose();mesh.geometry=geometry;mesh.visible=true;
    const local=(p,out)=>out.subVectors(p,piece.p).applyQuaternion(inverse).divideScalar(piece.size);
    return {
      paint(sun,eye,scale){
        mesh.position.copy(piece.p);mesh.quaternion.copy(piece.q);mesh.scale.setScalar(piece.size);
        inverse.copy(piece.q).conjugate();
        u.light.value.copy(local(sun.p,at)).normalize();
        at.add(piece.heart);u.source.value.set(at.x,at.y,at.z,sun.radius/piece.size);
        local(eye,u.eye.value).add(piece.heart);
        u.sunlight.value=daylight(sun);u.embers.value=piece.heat;
        u.detail.value=detailAt(scale*piece.size/(1-piece.p.z/8));
        // How far it has come away from its neighbours by now.
        u.bare.value=piece.generation?1:1-Math.exp(-piece.age*piece.stray/(.3*piece.size));
        if(piece.well)local(piece.well.p,at).normalize();else at.set(1,0,0);
        u.strain.value.set(at.x,at.y,at.z,piece.strain);
      },
      release(){mesh.visible=false;mesh.geometry.dispose();spare[kind].push(item);}
    };
  };
}

// Gravity was all that kept a ring going round. Once the planet is gone every
// grain carries straight on at the speed it had, so the ring opens out into a
// widening wheel, with a dent where the blow went through it. — Claude Opus 5.6
const loose=/* glsl */`
  uniform float since;
  uniform vec4 strike;
  // Let the impact travel across the ring. The arc closest to the blow
  // breaks into individual grains first. — GPT-6.3 Astra
  float arrival(vec3 p){
    return max(0.,since-.115*distance(p,strike.xyz));
  }
  vec3 fling(vec3 p,float chance){
    float r=length(p.xz);
    vec3 from=p-strike.xyz;
    float reach=arrival(p)*strike.w;
    float impulse=1.95/(.65+dot(from,from));
    vec3 orbit=vec3(-p.z,0.,p.x)/r*.76*sqrt(1.65/r);
    vec3 kick=normalize(from+.001)*impulse*(.35+1.3*chance);
    kick.y+=(chance-.5)*(.74+impulse);
    return p+since*orbit*(.72+.56*chance)+reach*kick;
  }
`;
const looseRing=source=>opened(source)
  // Nor is there a planet left to throw its shadow across them.
  .replace('*smoothstep(.93,1.035,length(pos+light*t))','')+/* glsl */`
  varying float thin;
  void main(){skin();gl_FragColor.a*=thin;}`;

export function looseRings(space){
  const plane=new T.RingGeometry(1.17,2.34,256,14);plane.rotateX(-Math.PI/2);
  const count=4200,seeds=new Float32Array(3*count),grains=new T.BufferGeometry();
  const {random}=genesis(71093);
  for(let i=0;i<seeds.length;i++)seeds[i]=random();
  grains.setAttribute('position',new T.BufferAttribute(seeds,3));
  const inverse=new T.Quaternion(),at=new T.Vector3();
  const sets=[0,1].map(()=>{
    const u={time:{value:0},detail:{value:1},sunlight:{value:1},light:v3(0,0,1),eye:v3(0,0,8),
      source:{value:new T.Vector4()},blocker:{value:new T.Vector4()},releaseIce:{value:0},orbit:{value:0},
      ring:{value:1},mid:v3(.5,.5,.5),pale:v3(.8,.8,.8),since:{value:0},strike:{value:new T.Vector4()},resolution:{value:1}};
    const group=new T.Group();group.visible=false;space.add(group);
    const sheet=source=>{
      const mesh=new T.Mesh(plane,new T.ShaderMaterial({side:T.DoubleSide,uniforms:u,transparent:true,depthWrite:false,
        vertexShader:loose+`varying vec3 pos;varying float thin;
          void main(){
            pos=position;
            vec3 p=fling(position,.5);
            float gone=distance(p,position);
            // The same ice spread over more and more sky. — Claude Opus 5.6
            float fracture=arrival(position)*(.76+.24*strike.w);
            thin=(1.-smoothstep(0.,.42,fracture))/(1.+2.4*gone*gone);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          }`,fragmentShader:looseRing(source)}));
      mesh.frustumCulled=false;group.add(mesh);
      return mesh;
    };
    const broad=sheet(ice),thin=sheet(hoopLight);
    const points=new T.Points(grains,new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,vertexShader:loose+`
        uniform float ring,resolution,sunlight;
        varying vec3 ink;
        void main(){
          float u=position.x,a=position.y*6.283185,seed=position.z;
          float r=ring<0.?mix(1.6,2.02,u):mix(1.24,2.29,u);
          vec3 ice=vec3(cos(a)*r,0.,sin(a)*r);
          vec3 p=fling(ice,seed);
          float glint=pow(.5+.5*sin(seed*146.+since*(2.+9.*u)),6.);
          ink=mix(vec3(.62,.80,1.),vec3(1.,.83,.58),u)*(.07+.7*glint)*(.2+.8*sunlight)
            *smoothstep(0.,.19,arrival(ice))*(1.-smoothstep(2.,5.4,since));
          gl_PointSize=clamp((.8+seed+1.4*glint)*resolution,1.,5.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,fragmentShader:`varying vec3 ink;
        void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(ink*exp(-dot(p,p)*13.),1.);}`}));
    points.frustumCulled=false;group.add(points);
    return {u,group,broad,thin,owner:null};
  });
  return (rings,sun,eye,scale)=>{
    for(const set of sets)if(!rings.includes(set.owner))set.owner=null;
    for(const ring of rings)if(!sets.some(set=>set.owner===ring)){
      const set=sets.find(set=>!set.owner),{u}=set,paint=ring.look?.paint;
      set.owner=ring;set.broad.visible=!paint;set.thin.visible=!!paint;
      u.ring.value=paint?.ring??1;
      if(paint){u.mid.value.fromArray(paint.mid);u.pale.value.fromArray(paint.pale);}
      u.strike.value.set(...ring.strike,ring.depth);
      set.group.quaternion.copy(ring.q);set.group.scale.setScalar(ring.size);
    }
    for(const {u,group,owner:ring} of sets){
      group.visible=!!ring;
      if(!ring)continue;
      group.position.copy(ring.p);inverse.copy(ring.q).conjugate();
      const local=(p,out)=>out.subVectors(p,ring.p).applyQuaternion(inverse).divideScalar(ring.size);
      u.light.value.copy(local(sun.p,at)).normalize();
      u.source.value.set(at.x,at.y,at.z,sun.radius/ring.size);
      local(eye,u.eye.value);
      const pixels=scale*ring.size/(1-ring.p.z/8);
      u.sunlight.value=daylight(sun);u.detail.value=detailAt(pixels);
      u.since.value=ring.age;u.releaseIce.value=ring.excited;u.resolution.value=Math.sqrt(pixels/91);
    }
  };
}
