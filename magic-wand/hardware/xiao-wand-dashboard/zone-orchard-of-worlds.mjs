// Zone 20, the Orchard of Worlds. Ethan asked for a "museum game with different
// worlds that you can explore", so the last room holds all the others. Eighteen
// fruits each carry one small place. Pick one, drop it, and what it was made of
// goes into the ground. The museum's opening sky turns out to have been planted
// here, so the last picture is built from the same things as the first room:
// a black hole with an amber ring, a blue world, a ringed gold one, and stars.
//
// Only four numbers live in the ground: heat, water, light and life. Every
// plant, stone, crust and cloud reads those four and nothing else. Lava beside
// ice therefore makes steam, rain and flowers with no rule written for that
// pair, and no two visits need the same script. — Claude Opus 5.6
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const WATER=-1.5,HX=-.8,HY=.2,SIZE=.205,COUNT=18,SEED=18;
const NX=56,NZ=36,X0=-4.2,Z0=-3.4,SX=8.4,SZ=5.3,TAU=Math.PI*2;
const HANG=0,HELD=1,LOOSE=2,FREE=3,GONE=4;

const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const mix=(a,b,t)=>a+(b-a)*t;
const ease=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const chase=(rate,dt)=>1-Math.exp(-rate*dt);
const uniform=value=>({value});
const lattice=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s);};
function rough(x,y){
  const a=Math.floor(x),b=Math.floor(y);
  let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
  return mix(mix(lattice(a,b),lattice(a+1,b),u),mix(lattice(a,b+1),lattice(a+1,b+1),u),v);
}

// The hill leans towards the viewer. On level ground, seen from this height,
// a spilled world was a thin smear nobody could read. Water lies on the right,
// behind a low bank, and runs back to the horizon. — Claude Opus 5.6
function heightAt(x,z){
  const front=Math.max(0,z),back=Math.max(0,-z),lip=z-.95;
  const land=-1.2-.24*front-.02*front*front+.2*(1-Math.exp(-back*.9))-.75*ease(2.6,6.2,back);
  const pool=lip<0?mix(WATER+.05,WATER-.24,ease(0,.5,-lip)):WATER+.05-.4*lip-.03*lip*lip;
  const right=ease(.2,1.55,x-.22*Math.sin(z*1.5+.4));
  const bumps=.07*(rough(x*1.1+9,z*1.1)-.5)+.03*(rough(x*3.1,z*3.1+5)-.5);
  return mix(land,pool,right)+bumps*(1-.7*right);
}
const surfaceAt=(x,z)=>{const h=heightAt(x,z);return z<.98&&h<WATER?WATER:h;};

// Sky, haze and water all ask the same function for their colour, so distance
// always fades into the sky that is really behind it. — Claude Opus 5.6
const AIR=/* glsl */`
  uniform float uTime,uDay,uSpace;
  uniform vec3 uSun;
  const float LEVEL=-1.5;
  float rnd(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1130,.1377));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float mottle(vec2 p){
    vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
    return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),f.x),mix(rnd(i+vec2(0.,1.)),rnd(i+vec2(1.,1.)),f.x),f.y);
  }
  float mottle3(vec3 p){
    vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
    vec2 a=i.xy+i.z*vec2(37.,17.),b=a+vec2(37.,17.);
    return mix(mix(mix(rnd(a),rnd(a+vec2(1.,0.)),f.x),mix(rnd(a+vec2(0.,1.)),rnd(a+vec2(1.,1.)),f.x),f.y),
               mix(mix(rnd(b),rnd(b+vec2(1.,0.)),f.x),mix(rnd(b+vec2(0.,1.)),rnd(b+vec2(1.,1.)),f.x),f.y),f.z);
  }
  // Averages about .47.
  float billow(vec2 p){
    float s=0.,a=.5;
    for(int i=0;i<4;i++){s+=a*mottle(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(9.7,3.1);a*=.5;}
    return s;
  }
  float sunward(vec3 d){return d.x/max(.2,-d.z)-uSun.x/max(.2,-uSun.z);}
  vec3 skyTint(vec3 d){
    float e=max(d.y,0.),off=sunward(d),warm=exp(-off*off*7.);
    vec3 top=mix(vec3(.013,.028,.125),vec3(.030,.066,.25),uDay);
    top=mix(top,vec3(.006,.010,.042),uSpace*smoothstep(.08,.24,e));
    vec3 mid=mix(vec3(.080,.165,.48),vec3(.22,.40,.78),uDay);
    vec3 rim=mix(mix(vec3(.22,.31,.64),vec3(.72,.39,.44),warm),mix(vec3(.80,.47,.52),vec3(1.55,.80,.34),warm),uDay);
    vec3 c=mix(top,mid,exp(-e*8.5));
    return mix(c,rim,exp(-e*mix(30.,17.,uDay)));
  }
  vec3 stillWater(vec3 d){
    vec3 c=skyTint(vec3(d.x,abs(d.y)+.003,d.z))*vec3(.80,.87,.93);
    float off=sunward(d),path=exp(-off*off*900.);
    c+=vec3(1.6,.80,.34)*uDay*uDay*path*(.25+.9*mottle(vec2(off*170.,d.y*620.+uTime*.8)));
    return c;
  }
  // Roll highlights off here, since nothing later in the frame will.
  vec3 film(vec3 c){return 1.-exp(-1.28*max(c,vec3(0.)));}
  vec3 airy(vec3 c,vec3 world){
    vec3 way=world-cameraPosition;
    float reach=length(way);
    vec3 d=way/max(reach,.001);
    float haze=1.-exp(-max(0.,reach-9.)*.030);
    haze+=(1.-haze)*.5*exp(-max(0.,world.y-LEVEL)*1.5)*smoothstep(11.,32.,reach);
    return mix(c,skyTint(normalize(vec3(d.x,max(d.y,0.)+.012,d.z))),haze);
  }
  vec3 skylight(vec3 n){return mix(vec3(.27,.38,.80),vec3(.62,.78,1.05),uDay)*(.62+.38*n.y);}
  vec3 dawnlight(vec3 n){
    return vec3(1.9,.96,.46)*uDay*max(0.,dot(n,normalize(vec3(uSun.x*2.4,.30,uSun.z))));
  }
  vec3 ember(float t){
    return vec3(1.9,.20,.03)*smoothstep(.02,.5,t)+vec3(1.1,.85,.28)*smoothstep(.35,1.,t);
  }
`;

// Every fruit is a small lamp. So are the bud and the hand. — Claude Opus 5.6
const LAMPS=/* glsl */`
  uniform vec4 uLamp[20];
  uniform vec3 uLampInk[20];
  vec3 lamplight(vec3 p,vec3 n){
    vec3 s=vec3(0.);
    for(int i=0;i<20;i++){
      vec3 o=uLamp[i].xyz-p;float q=dot(o,o);
      s+=uLampInk[i]*uLamp[i].w*(.35+.65*max(0.,dot(n,o)/sqrt(q+.0001)))/(1.+q*10.);
    }
    return s;
  }
`;

// x heat from ice to lava, y water, z light, w life. — Claude Opus 5.6
const FIELD=/* glsl */`
  uniform sampler2D uField;
  vec4 ground(vec2 p){
    vec2 at=(p-vec2(-4.2,-3.4))/vec2(8.4,5.3);
    vec4 g=texture2D(uField,clamp(at,.012,.988));
    vec2 k=smoothstep(vec2(0.),vec2(.07),at)*(1.-smoothstep(vec2(.93),vec2(1.),at));
    return mix(vec4(0.,.2,.05,.34),vec4((g.r-.502)*2.5,g.gba),k.x*k.y);
  }
`;

// The last eight blows to the ground, still spreading. — Claude Opus 5.6
const SHOVES=/* glsl */`
  uniform vec4 uWaves[8];
  uniform vec3 uPalm;
  vec2 shove(vec2 p){
    vec2 s=vec2(0.);
    for(int i=0;i<8;i++){
      vec4 w=uWaves[i];float age=uTime-w.z;
      if(w.w>0.&&age>0.&&age<5.){
        vec2 o=p-w.xy;float r=length(o)+.001,k=r-age*1.5;
        s+=o/r*w.w*exp(-age*1.1-k*k*16.);
      }
    }
    vec2 o=p-uPalm.xy;float q=dot(o,o);
    return s+o/sqrt(q+.01)*uPalm.z*exp(-q*6.);
  }
`;
const TURN=/* glsl */`
  vec3 swivel(vec3 p,float yaw,float pitch){
    float c=cos(pitch),s=sin(pitch);p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);
    c=cos(yaw);s=sin(yaw);return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);
  }
`;
const SAP=/* glsl */`
  uniform vec4 uSap;
  float sapAt(float order){vec4 k=(vec4(order)-uSap)*15.;return dot(exp(-k*k),vec4(1.));}
`;
const END=/* glsl */`
    #include <colorspace_fragment>
  }`;

// A tapering tube along a smooth path. The ring of vertices closes on itself,
// so there is no seam down any root, branch or tentacle. — Claude Opus 5.6
function limb(points,segments,sides,radius){
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(p[0],p[1],p[2])),false,'centripetal');
  const frames=path.computeFrenetFrames(segments,false),at=new T.Vector3(),length=path.getLength();
  const position=[],normal=[],trail=[],index=[];
  for(let i=0;i<=segments;i++){
    const t=i/segments,r=typeof radius==='number'?radius:radius(t),N=frames.normals[i],B=frames.binormals[i];
    path.getPointAt(t,at);
    for(let j=0;j<sides;j++){
      const a=j/sides*TAU,c=Math.cos(a),s=Math.sin(a);
      const x=c*N.x+s*B.x,y=c*N.y+s*B.y,z=c*N.z+s*B.z;
      position.push(at.x+x*r,at.y+y*r,at.z+z*r);normal.push(x,y,z);trail.push(t,c,s);
      if(i<segments){
        const a0=i*sides+j,a1=i*sides+(j+1)%sides;
        index.push(a0,a1,a0+sides,a1,a1+sides,a0+sides);
      }
    }
  }
  return {position,normal,trail,index,length,path};
}
function solid({position,normal,index}){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setIndex(index);
  return g;
}
// One shape drawn many times, with a few numbers of its own for each copy.
// — Claude Opus 5.6
function many(base,count,attributes,moving=false){
  const g=new T.InstancedBufferGeometry();
  if(base.index)g.setIndex(base.index);
  for(const name of Object.keys(base.attributes))g.setAttribute(name,base.attributes[name]);
  for(const [name,data,size] of attributes){
    const a=new T.InstancedBufferAttribute(data,size);
    if(moving)a.setUsage(T.DynamicDrawUsage);
    g.setAttribute(name,a);
  }
  g.instanceCount=count;
  return g;
}

// Collects small painted parts into one mesh. A deed is how a part moves: its
// kind, how much, and where in the cycle it starts. — Claude Opus 5.6
function workshop(){
  const bin={position:[],normal:[],ink:[],deed:[],tag:[],index:[]};
  const colour=new T.Color(),place=new T.Matrix4(),tilt=new T.Matrix3(),spin=new T.Quaternion(),euler=new T.Euler();
  const p=new T.Vector3(),n=new T.Vector3(),raw=new T.Vector3(),origin=new T.Vector3(),scale=new T.Vector3();
  const up=new T.Vector3(0,1,0),way=new T.Vector3();
  const kit={tag:0};
  kit.put=(source,{at=[0,0,0],turn=[0,0,0],look,size=1,ink=0xffffff,glow=0,deed=[0,0,0],shape,crisp}={})=>{
    let geometry=source;
    if(shape){
      const q=geometry.attributes.position;
      for(let i=0;i<q.count;i++){raw.fromBufferAttribute(q,i);shape(raw);q.setXYZ(i,raw.x,raw.y,raw.z);}
      geometry.computeVertexNormals();
    }
    if(crisp&&geometry.index)geometry=geometry.toNonIndexed();
    origin.set(at[0],at[1],at[2]);
    if(typeof size==='number')scale.setScalar(size);else scale.set(size[0],size[1],size[2]);
    if(look)spin.setFromUnitVectors(up,way.set(look[0],look[1],look[2]).normalize());
    else spin.setFromEuler(euler.set(turn[0],turn[1],turn[2]));
    place.compose(origin,spin,scale);tilt.getNormalMatrix(place);
    const q=geometry.attributes.position,m=geometry.attributes.normal,base=bin.position.length/3;
    for(let i=0;i<q.count;i++){
      raw.fromBufferAttribute(q,i);p.copy(raw).applyMatrix4(place);
      n.fromBufferAttribute(m,i).applyMatrix3(tilt).normalize();
      bin.position.push(p.x,p.y,p.z);bin.normal.push(n.x,n.y,n.z);
      if(crisp){
        // Paint whole facets, so a hedge or a brick has a clean edge. — Claude Opus 5.6
        const first=i-i%3;
        raw.fromBufferAttribute(q,first);
        raw.add(way.fromBufferAttribute(q,first+1)).add(way.fromBufferAttribute(q,first+2)).divideScalar(3);
        p.copy(raw).applyMatrix4(place);
      }
      colour.set(typeof ink==='function'?ink(p,raw):ink);
      const d=typeof deed==='function'?deed(p,raw):deed;
      bin.ink.push(colour.r,colour.g,colour.b,typeof glow==='function'?glow(p,raw):glow);
      bin.deed.push(d[0],d[1],d[2]);bin.tag.push(kit.tag);
    }
    if(geometry.index)for(let i=0;i<geometry.index.count;i++)bin.index.push(base+geometry.index.getX(i));
    else for(let i=0;i<q.count;i++)bin.index.push(base+i);
  };
  kit.finish=()=>{
    const g=solid(bin);
    g.setAttribute('aInk',new T.Float32BufferAttribute(bin.ink,4));
    g.setAttribute('aDeed',new T.Float32BufferAttribute(bin.deed,3));
    g.setAttribute('aTag',new T.Float32BufferAttribute(bin.tag,1));
    return g;
  };
  return kit;
}

// Where each fruit hangs, what it pours into the ground, and the sky inside
// it. Ice and lava hang side by side low on the right, because the first thing
// most hands will do is drop both. nature is heat, water, light and life; a
// negative number dries out or drives away. — Claude Opus 5.6
const WORLDS=[
  {name:'tideMoon',bough:'lowRight',x:.62,y:0,nature:[-1.1,.75,.25,-.2],tint:0xa9dcf5,low:0xbfe6f7,high:0x2f5f9c},
  {name:'coolingRiver',bough:'lowRight',x:.9,y:-.66,nature:[1.2,-.1,.2,-.6],tint:0xff5a1f,low:0x3b1420,high:0x7c5cc0},
  {name:'kelpSky',bough:'lowRight',x:1.16,y:-.2,nature:[0,.62,.3,1],tint:0xff9d7a,low:0xffb48c,high:0x4fc4c0,hover:.1},
  {name:'hillside',bough:'lowRight',x:1.62,y:-.04,nature:[0,.42,.4,1.1],tint:0xf79ab0,low:0xf7b7c4,high:0xffe0d2},
  {name:'heldSea',bough:'lowRight',x:2.1,y:-.24,nature:[-.1,1.1,.1,.25],tint:0x2f9e7f,low:0x8fb8a8,high:0xdfe9e4},
  {name:'hungryStar',bough:'lowRight',x:2.58,y:-.04,nature:[.95,0,.9,0],tint:0xff4d5e,low:0x16051c,high:0x3a0d2c,hover:.5},
  {name:'builders',bough:'highRight',x:.44,y:1.13,nature:[0,-.2,1,.1],tint:0x2b4bd6,low:0xe6ecf8,high:0x7fa4ee},
  {name:'glassStorm',bough:'highRight',x:.92,y:.96,nature:[.78,.1,.95,0],tint:0x9b6bff,low:0xd88a5a,high:0x3a2460},
  {name:'twoSidedLake',bough:'highRight',x:1.42,y:1.17,nature:[-.18,.85,.8,.3],tint:0xf4e27a,low:0x06343f,high:0xf8e88c,sharp:1,hover:.2},
  {name:'livingDark',bough:'highRight',x:1.92,y:.98,nature:[.08,.8,.6,.7],tint:0x1fd6c8,low:0x04101f,high:0x0d3f66},
  {name:'insideOut',bough:'highRight',x:2.42,y:1.09,nature:[.05,.36,.5,1],tint:0x5aa9e6,low:0x7fc4f0,high:0xbfe6ff,hover:.2},
  {name:'mirrorHarbour',bough:'highLeft',x:-2.2,y:1.09,nature:[.18,0,1.1,.2],tint:0x6fe3ff,low:0x0c2742,high:0x1d5c86,hover:.3},
  {name:'rainCanopy',bough:'highLeft',x:-2.66,y:.94,nature:[0,1,.1,.95],tint:0x3fc75a,low:0x2f7a3a,high:0xf0d27a},
  {name:'buriedMachine',bough:'highLeft',x:-3.14,y:1.05,nature:[.5,-.7,.6,-.2],tint:0xf2a65a,low:0xf0a860,high:0xf7cfae},
  {name:'viaduct',bough:'lowLeft',x:-2.2,y:.09,nature:[.1,-.2,1.1,0],tint:0xd9673b,low:0xd9683c,high:0x7fc0ee},
  {name:'daylightCave',bough:'lowLeft',x:-2.66,y:-.14,nature:[0,.5,1,.4],tint:0xf2c14e,low:0x3a2412,high:0x8a5a22},
  {name:'shepherdMoon',bough:'lowLeft',x:-3.12,y:.05,nature:[-.42,.25,1,0],tint:0xc9a27c,low:0x120c0a,high:0x2a1d1c,hover:.5},
  {name:'oneDrop',bough:'lowLeft',x:-2.42,y:-.74,nature:[0,1,.35,.7],tint:0xc2347a,low:0xfff3dc,high:0xfdf9f0,hover:.2}
];

// The eighteen miniatures. At about ninety pixels across only a silhouette and
// two or three colours survive, so each is one bold thing and not a small
// copy of a landscape. All of them also stand up without their glass, because
// a dropped world stays on in the grass. — Claude Opus 5.6
function furnish(kit,dice){
  const {put}=kit;
  const ball=(w=12,h=8)=>new T.SphereGeometry(1,w,h),drum=(n=16)=>new T.CylinderGeometry(1,1,1,n);
  const brick=()=>new T.BoxGeometry(1,1,1),bead=()=>new T.OctahedronGeometry(1,0);
  const vine=(points,radius,options,segments=8,sides=5)=>put(solid(limb(points,segments,sides,radius)),options);
  const taper=(r,end=.15)=>t=>r*(1-(1-end)*t);
  const pick=list=>list[Math.floor(dice(0,list.length-.001))];

  const makers={
    // An island in the air with its forest growing up out of it.
    kelpSky(){
      put(ball(16,10),{at:[0,-.28,0],size:[.54,.36,.42],shape:p=>{
        const under=Math.max(0,-p.y),w=1-.62*under*under+.16*Math.sin(p.x*5+p.z*7);
        p.y*=p.y>0?.42:1.15;p.x*=w;p.z*=w;
      },ink:p=>p.y>-.25?0x86a83c:p.y>-.38?0x7a6146:0x5a4238});
      for(let i=0;i<8;i++){
        const x=-.4+.8*i/7,h=dice(.62,.9),z=dice(-.14,.16);
        vine([[x,-.24,z],[x*1.05+.05,h*.3-.2,z],[x*1.1-.04,h*.65-.2,z],[x*1.15,h-.22,z]],
          t=>.012+.05*Math.sin(Math.PI*(.1+.86*t)),{ink:i%2?0xd99a2c:0x97a034,deed:[1,.16,i*.9]},8,4);
      }
      for(const [phase,y] of [[0,.3],[2.6,.02]])put(ball(8,5),{at:[.56,y,.2],size:[.16,.025,.09],
        shape:p=>{const a=Math.abs(p.x);p.z-=.7*a;p.y+=1.6*a*a;},ink:0xfff2df,glow:.2,deed:[3,.55,phase]});
    },
    // A hall of rock with one shaft of sun and one pool.
    daylightCave(){
      vine([[-.62,-.66,0],[-.7,-.05,-.05],[-.44,.46,-.1],[.08,.62,-.1],[.54,.36,-.05],[.68,-.2,0],[.6,-.66,0]],
        t=>.15+.04*Math.sin(t*31),{ink:p=>rough(p.x*7+3,p.y*11)>.5?0xc99250:0x94602f},20,8);
      for(let i=0;i<8;i++){
        const x=-.46+.13*i;
        put(new T.ConeGeometry(1,1,6),{at:[x,.36-.5*x*x-(i%3)*.05,dice(-.16,.12)],turn:[Math.PI,0,0],size:[.055,dice(.26,.5),.055],ink:0xd9ab6a});
      }
      for(const [x,h] of [[-.4,.3],[-.27,.18],[.46,.26]])
        put(new T.ConeGeometry(1,1,7),{at:[x,-.6+h/2,.06],size:[.07,h,.07],ink:0xe0b878});
      put(ball(16,6),{at:[0,-.64,0],size:[.64,.11,.5],ink:0x7a4f2a});
      put(drum(20),{at:[.06,-.52,.16],size:[.36,.03,.27],ink:0x2fd0c6,glow:.6,deed:[5,1.2,0]});
      put(new T.TorusGeometry(1,.1,5,22),{at:[.06,-.505,.16],turn:[Math.PI/2,0,0],size:[.38,.29,.5],ink:0xf6dfae});
      vine([[-.36,.66,-.08],[.06,-.5,.16]],t=>.045+.07*t,{ink:0xffe9b0,glow:1},2,8);
      for(let i=0;i<5;i++)put(ball(6,4),{at:[-.3+.16*i,-.52+.02*(i%2),.34],size:[.06,.05,.04],ink:0x6fae3f});
    },
    // Three huge wet leaves, a trunk, a red flower and falling drops.
    rainCanopy(){
      const leaf=(options,droop=.5)=>put(new T.PlaneGeometry(2,1,4,8),{...options,shape:p=>{
        const y=p.y+.5,w=Math.sin(Math.PI*Math.pow(y,.7))*.5+.01;
        p.x*=w;p.z=Math.abs(p.x)*.5-droop*y*y;p.y=y;
      }});
      const skin=(p,raw)=>Math.abs(raw.x)<.02?0xd2f07a:raw.y>.5?0x46bf4f:0x2b9646;
      vine([[.1,-.8,-.36],[.04,0,-.42],[.16,.78,-.36]],.14,{ink:p=>rough(p.y*13,3)>.5?0x5f6f3c:0x46552f},7,7);
      leaf({at:[-.66,.22,.02],turn:[-.5,0,-1.3],size:[.7,1.2,.7],ink:skin,deed:[1,.05,0]});
      leaf({at:[.62,-.1,.22],turn:[-.45,0,1.25],size:[.6,1.05,.6],ink:skin,deed:[1,.06,2]});
      leaf({at:[-.42,-.62,.3],turn:[-.5,0,-1.02],size:[.5,.9,.5],ink:skin,deed:[1,.05,4]});
      for(let i=0;i<6;i++)put(ball(6,5),{at:[-.4+.17*i,0,.34],size:.036,ink:0xe4faff,glow:.6,deed:[4,.5,dice()]});
      for(let i=0;i<5;i++){
        const a=i*TAU/5;
        put(ball(7,5),{at:[-.08+.1*Math.cos(a),.34+.1*Math.sin(a),.34],size:[.075,.075,.03],ink:0xf0304a,glow:.15});
      }
      put(ball(6,4),{at:[-.08,.34,.38],size:.045,ink:0xffe08a});
    },
    // An ice floe under a planet far too big for its sky.
    tideMoon(){
      put(ball(22,14),{at:[.16,.26,-.26],size:.47,ink:(p,raw)=>
        [0xf4e3c0,0xc98b4c,0xf0d6a2,0x8a93a6,0xe8c48e,0xb8764a][Math.abs(Math.floor((raw.y+.07*Math.sin(raw.x*4))*4.4+9))%6]});
      put(drum(18),{at:[0,-.52,0],size:[.68,.2,.58],shape:p=>{p.x*=1+.07*Math.sin(Math.atan2(p.z,p.x)*5);},
        ink:p=>p.y>-.44?0xf2fbff:0x63bce6});
      for(const s of [-1,1])vine([[-.6,-.41,.18*s],[-.2,-.39,.05*s+.1],[.2,-.39,.2*s],[.58,-.41,.1*s+.06]],.022,{ink:0xb0623a},8,4);
      for(const [x,z,r,h] of [[-.42,.18,.5,.44],[-.26,.3,-.28,.3],[.44,.26,-.5,.36],[-.55,-.1,.2,.5]])
        put(brick(),{at:[x,-.34+h*.3,z],turn:[.2,r,r*.8],size:[.13,h,.05],ink:p=>p.y>-.2?0xe6f8ff:0x86d0f2,glow:.12});
      vine([[.1,-.42,.24],[.12,-.2,.24],[.2,-.02,.22],[.32,.04,.2]],t=>.014+.05*t,{ink:0xffffff,glow:.35,deed:[1,.12,0]},7,6);
    },
    // One jellyfish carrying its own light between smoking chimneys.
    livingDark(){
      for(const [x,z,h] of [[-.5,-.1,.86],[.5,-.16,.66],[-.24,-.36,.5]]){
        vine([[x,-.72,z],[x*.96,-.72+h*.5,z],[x*.88,-.72+h,z]],t=>(.13-.06*t)*(1+.2*Math.sin(t*26)),{ink:p=>rough(p.y*15,x)>.5?0x3f5f80:0x2c4562},12,7);
        put(ball(6,4),{at:[x*.88,-.72+h,z],size:[.05,.025,.05],ink:0xff7a4a,glow:1,deed:[5,1.1,x*5]});
      }
      put(new T.SphereGeometry(1,18,8,0,TAU,0,Math.PI*.56),{at:[.06,.2,.18],size:[.34,.36,.34],
        ink:(p,raw)=>raw.y>.55?0x9bfff2:0x27d9cc,glow:(p,raw)=>.5+.5*Math.pow(Math.abs(Math.sin(Math.atan2(raw.z,raw.x)*4)),6),deed:[2,.05,0]});
      for(let i=0;i<8;i++){
        const a=i*TAU/8,x=.06+.27*Math.cos(a),z=.18+.27*Math.sin(a);
        vine([[x,.18,z],[x*.92+.03,-.05,z],[x*.8-.03,-.28,z],[x*.7+.03,-.5+.1*(i%3),z]],taper(.02,.3),{ink:i%2?0x7ff5ff:0x8f8bff,glow:.75,deed:[1,.13,i]},7,4);
      }
      for(let i=0;i<14;i++)put(bead(),{at:[dice(-.62,.62),dice(-.4,.62),dice(-.2,.4)],size:dice(.014,.03),
        ink:pick([0x6ffff0,0xff6fae,0xa58bff,0x9dff7a]),glow:1.2,deed:[5,1.6,dice(0,6)]});
    },
    // Two arches, a gap, and the stones that belong in it.
    viaduct(){
      const block=(x,y,w,h,roll=0,deed)=>put(brick(),{at:[x,y,0],size:[w,h,.22],turn:[0,0,roll],crisp:true,
        ink:rough(x*19+y*7,y*23)>.5?0xfff4e0:0xe8d2b0,deed});
      for(const s of [-1,1]){
        put(ball(14,8),{at:[.62*s,-.66,0],size:[.36,.3,.44],ink:p=>p.y>-.46?0xd87443:0xa8492b});
        for(const k of [.29,.69])block(k*s,-.24,.085,.52);
        for(let i=0;i<7;i++){const a=Math.PI*(i+.5)/7;block(.49*s+.2*Math.cos(a),.03+.2*Math.sin(a),.085,.1,a);}
        block(.5*s,.29,.54,.075);
        for(let i=0;i<4;i++)block((.3+.13*i)*s,.36,.07,.06);
      }
      for(const [x,y,r,q] of [[-.13,.36,.4,0],[.04,.2,-.5,1.7],[.16,.46,.8,3.1],[0,.56,-.2,4.4]])block(x,y,.13,.1,r,[2,.06,q]);
      put(ball(12,5),{at:[0,-.74,.02],size:[.42,.035,.4],ink:0x3fa3dc,glow:.35});
      for(const [x,z] of [[-.74,.2],[.7,.22],[.56,.32]])put(ball(6,6),{at:[x,-.28,z],size:[.045,.17,.045],ink:0x2f4a30});
    },
    // The red one is being eaten by the small white one.
    hungryStar(){
      put(ball(22,14),{at:[-.3,.02,0],size:.47,shape:p=>{const x=Math.max(0,p.x);p.x+=.36*x*x*x;},
        ink:p=>{const k=rough(p.x*7+p.z*5,p.y*8);return k>.62?0xffa05c:k>.36?0xff4a3a:0xd01f3c;},glow:.85});
      vine([[.24,.04,.02],[.38,.24,.14],[.54,.22,.2],[.64,.06,.18],[.56,-.03,.12]],taper(.06,.2),
        {ink:p=>p.x>.5?0xffd0a0:0xff7a4a,glow:1,deed:p=>[8,1,p.x*.6]},12,6);
      put(new T.RingGeometry(.3,1,30,2),{at:[.54,-.01,.12],turn:[-1.12,.3,0],size:.26,
        ink:(p,raw)=>Math.hypot(raw.x,raw.y)<.6?0xfff4e0:0xb35cff,glow:1,deed:[5,2.2,0]});
      put(ball(10,8),{at:[.54,-.01,.12],size:.07,ink:0xf4fbff,glow:1.6});
      for(let i=0;i<9;i++)put(bead(),{at:[dice(-.5,.6),pick([-1,1])*dice(.5,.68),dice(-.3,.2)],size:.013,ink:0xffe8f0,glow:1.4});
    },
    // Stained glass on white. The only fruit with no sky in it.
    oneDrop(){
      put(ball(26,14),{at:[-.2,.1,.08],size:[.46,.4,.2],shape:p=>{
        const a=Math.atan2(p.y,p.x),k=1+.2*Math.sin(3*a+1)+.12*Math.sin(5*a);p.x*=k;p.y*=k;
      },ink:(p,raw)=>raw.z<.3?0x6d0f45:raw.z<.62?0xc2347a:0xf07ab8,deed:[2,.035,0]});
      put(ball(10,7),{at:[-.12,.12,.25],size:[.13,.11,.07],ink:0x4a0b46,deed:[2,.035,0]});
      put(ball(12,8),{at:[.42,-.32,.2],size:.15,ink:(p,raw)=>raw.z>.4?0x6f94ff:0x2142c4,deed:[2,.06,2]});
      for(let i=0;i<12;i++){
        const a=i*TAU/12,c=Math.cos(a),s=Math.sin(a);
        vine([[.42+.14*c,-.32+.14*s,.2],[.42+.27*c,-.32+.27*s,.2]],taper(.018,.2),{ink:0x12246e,deed:[2,.06,2]},2,4);
      }
      for(const [x,y,r,q] of [[.42,.38,.6,1],[-.36,-.52,-.3,3]])
        put(ball(14,7),{at:[x,y,.12],turn:[0,0,r],size:[.25,.075,.07],ink:(p,raw)=>raw.z<.35?0x07503a:Math.abs(raw.x)<.12?0xd6ffe0:0x1fb878,deed:[2,.04,q]});
      for(let i=0;i<7;i++)put(ball(7,5),{at:[-.02+.085*i,-.62+.03*i*i*.4,.18],size:.05,ink:i%2?0x8fd03a:0x5fa01e,deed:[1,.05,i*.5]});
    },
    // Black six-sided steps with one bright river coming down them.
    coolingRiver(){
      put(new T.CylinderGeometry(.2,1,1,14,2),{at:[.3,.04,-.46],size:[.44,.74,.26],ink:p=>p.y>.24?0x8a4a58:0x543a62});
      put(ball(8,5),{at:[.3,.4,-.46],size:[.1,.035,.06],ink:0xff6a2a,glow:1.2,deed:[5,1.3,0]});
      for(let j=-2;j<=2;j++)for(let i=-3;i<=3;i++){
        const x=.19*i+(j&1?.095:0),z=.165*j;
        if(x*x+z*z>.4)continue;
        const h=Math.max(.1,Math.round((.9-.8*(x+.6)/1.2-.12*Math.abs(j))*6)/6+dice(-.03,.03));
        put(drum(6),{at:[x,-.66+h/2,z],size:[.108,h,.108],crisp:true,ink:p=>p.y>-.68+h?0x5a5266:0x2f2a38});
      }
      vine([[-.56,.36,-.06],[-.36,.3,.08],[-.2,.14,.2],[0,.06,.28],[.14,-.14,.34],[.34,-.2,.36],[.48,-.44,.36],[.56,-.62,.3]],
        t=>.075+.02*Math.sin(t*20),{ink:p=>rough(p.x*13,p.y*11)>.5?0xffb04a:0xff5a18,glow:1.1,deed:p=>[8,1,(p.x-p.y)*.5]},20,6);
    },
    // Fields all the way round the inside of a drum.
    insideOut(){
      const round=[6,.12,0],across=z=>.62+.24*z;
      put(new T.CylinderGeometry(.78,.44,.8,28,7,true),{turn:[Math.PI/2,0,0],crisp:true,deed:round,ink:p=>{
        const a=Math.floor((Math.atan2(p.y,p.x)+Math.PI)/TAU*28+.01),b=Math.floor((p.z+.4)*8.75);
        if((a+Math.round(1.4*Math.sin(b)))%14===3)return 0x3d9be0;
        return [0xf0c84e,0x8fbf4a,0x63a546,0xe0a83c,0xa8d05a][Math.floor(lattice(Math.floor(a/2),b)*4.99)];
      }});
      for(let i=0;i<11;i++){
        const a=i*TAU/11+.2,z=.3-.2*(i%3),r=across(z)-.05,x=Math.cos(a),y=Math.sin(a);
        put(brick(),{at:[x*r,y*r,z],turn:[0,0,a+Math.PI/2],size:[.09,.09,.08],ink:0xfffaf0,deed:round});
        put(new T.ConeGeometry(1,1,4),{at:[x*(r-.075),y*(r-.075),z],turn:[0,0,a+Math.PI/2],size:[.08,.07,.07],ink:0xd8502e,deed:round});
        put(ball(6,4),{at:[Math.cos(a+.24)*r,Math.sin(a+.24)*r,z-.05],size:.045,ink:0x3f7f3a,deed:round});
      }
      vine([[0,0,-.42],[0,0,.1]],.04,{ink:0xfff6d6,glow:1.4},1,8);
      put(ball(12,8),{at:[0,0,-.42],size:[.2,.2,.03],ink:0xeaf6ff,glow:.8});
    },
    // A wall of green water that has not fallen yet, and a red boat.
    heldSea(){
      const s=new T.Shape();
      s.moveTo(.76,-.44);s.bezierCurveTo(.52,-.3,.44,.3,.02,.52);s.bezierCurveTo(-.22,.62,-.5,.46,-.46,.16);
      s.bezierCurveTo(-.34,.34,-.16,.3,-.1,.1);s.bezierCurveTo(-.04,-.2,-.3,-.36,-.74,-.42);
      s.lineTo(-.6,-.62);s.lineTo(.6,-.62);s.closePath();
      put(new T.ExtrudeGeometry(s,{depth:.62,bevelEnabled:false,curveSegments:10,steps:1}),{at:[0,0,-.36],
        ink:p=>p.y>.4?0xc8f8e2:p.y>.12?0x3fc9a0:p.y>-.2?0x1f8f74:0x0f5a50,glow:p=>.10+.35*clamp(p.y+.1)});
      for(let i=0;i<13;i++){
        const t=i/12,x=mix(.2,-.47,t),y=.5-1.1*(x+.1)*(x+.1)+(t>.85?-.12:0)-(t>.95?.1:0);
        put(ball(7,5),{at:[x,y,.24+.03*(i%2)],size:dice(.05,.085),ink:0xffffff,glow:.15,deed:[2,.02,i]});
      }
      put(ball(12,6),{at:[-.5,-.34,.24],size:[.17,.08,.08],shape:p=>{if(p.y>0)p.y*=.15;},ink:0xe04428,deed:[2,.045,1]});
      put(new T.ConeGeometry(1,1,4),{at:[-.5,-.2,.24],size:[.08,.22,.02],ink:0xfff6e6,deed:[2,.045,1]});
      put(ball(16,5),{at:[0,-.64,0],size:[.6,.08,.44],ink:0xe6cf94});
    },
    // White tower, blue doors, and no two storeys quite straight.
    builders(){
      const tower=(x0,z0,tiers,wide,lean)=>{
        for(let k=0;k<tiers;k++){
          const r=wide*(1-.13*k),h=.25,y=-.62+h*(k+.5),x=x0+lean*k*k;
          put(new T.CylinderGeometry(.9,1,1,16),{at:[x,y,z0],size:[r,h,r],ink:k%2?0xf2ede2:0xfffdf6});
          put(new T.CylinderGeometry(1,1,1,16),{at:[x,y+h/2,z0],size:[r*1.03,.03,r*1.03],ink:0xd8dcea});
          for(let i=0;i<5;i++){
            const a=-1.15+.575*i+k*.2;
            put(new T.CircleGeometry(1,9),{at:[x+Math.sin(a)*r*.985,y-.01,z0+Math.cos(a)*r*.985],turn:[0,a,0],size:[r*.17,.075,1],ink:0x2b4bd6});
          }
        }
        const x=x0+lean*tiers*tiers;
        put(ball(12,6),{at:[x,-.62+.25*tiers,z0],size:[wide*.5,wide*.55,wide*.5],ink:0x3559ea});
      };
      tower(-.16,-.06,5,.36,.014);tower(.5,.06,3,.18,-.008);
      vine([[.02,-.1,.12],[.18,.04,.16],[.34,.02,.14],[.46,-.08,.1]],.045,{ink:0xfffdf6},8,6);
      put(ball(16,5),{at:[0,-.66,0],size:[.64,.06,.5],ink:0xf4f1ea});
      for(let i=0;i<9;i++)put(bead(),{at:[dice(.5,.62),-.57,0],size:[.03,.045,.03],ink:0x1a2f8f,deed:[3,.3,i*.7]});
    },
    // A banded planet and the rocks its little moon is leading.
    shepherdMoon(){
      put(ball(24,14),{size:.42,ink:(p,raw)=>[0xe6b878,0xa86a44,0xf0d2a0,0x7a7f92,0xc98a55,0xf4dcb0][Math.abs(Math.floor(raw.y*5.2+12))%6],deed:[9,.12,0]});
      for(let i=0;i<54;i++){
        const a=i*2.399,r=dice(.56,.82);
        put(bead(),{at:[Math.cos(a)*r,dice(-.02,.02),Math.sin(a)*r],turn:[dice(0,3),dice(0,3),0],size:[dice(.02,.05),dice(.02,.04),dice(.02,.05)],
          ink:pick([0xe8c69a,0xb08e74,0xf6e2c4,0x8f7a86]),glow:.12,deed:[9,.34,0]});
      }
      put(ball(10,7),{at:[.68,.05,.2],size:.085,ink:0xfff3e0,glow:.35,deed:[9,.62,0]});
    },
    // A wheel of ribs that has nearly dug itself out.
    buriedMachine(){
      put(new T.TorusGeometry(.46,.06,7,34,TAU*.87),{at:[0,-.06,-.02],turn:[0,.3,.95],ink:p=>rough(p.x*17,p.y*17)>.5?0x6a4230:0x432a24});
      for(let i=0;i<9;i++){
        const a=-.1+i*.42,c=Math.cos(a),s=Math.sin(a);
        vine([[.44*c,-.06+.44*s,0],[.58*c-.05*s,-.06+.58*s+.05*c,.05],[.68*c-.14*s,-.06+.68*s+.14*c,.02]],taper(.035,.3),{ink:0x8a5a3c,deed:[1,.04,i]},4,5);
        vine([[.42*c,-.06+.42*s,0],[.12*c,-.06+.12*s,.02]],.012,{ink:0x55362a},1,4);
      }
      put(ball(8,6),{at:[0,-.06,.03],size:.1,ink:0xffe2b8,glow:.9,deed:[5,1.4,0]});
      put(ball(24,10),{at:[0,-.64,.02],size:[.72,.38,.6],shape:p=>{p.y+=.07*Math.sin(p.x*7+p.z*3);},
        ink:p=>Math.sin(p.x*34+p.z*13)>.3?0xffd08a:0xe89c54});
      put(ball(10,8),{at:[-.46,.54,-.3],size:.11,ink:0xfff6da,glow:1.3});
      put(ball(10,8),{at:[.54,.4,-.32],size:.075,ink:0xff9fb0,glow:1.1});
    },
    // A tree above the line and a coral below it, growing from one root.
    twoSidedLake(){
      put(drum(30),{size:[.92,.03,.84],ink:0xfffdf4});
      vine([[0,0,0],[.04,.16,0],[-.02,.34,0]],taper(.06,.6),{ink:0x6a4a52},5,6);
      for(const [x,y,r,c] of [[-.18,.36,.18,0xf7a6b0],[.16,.4,.2,0xff8f9c],[0,.55,.17,0xffc2b8]])
        put(ball(10,7),{at:[x,y,0],size:[r,r*.72,r],shape:p=>{const k=1+.12*Math.sin(p.x*7+p.y*9);p.multiplyScalar(k);},ink:c,deed:[1,.03,x]});
      for(let i=0;i<7;i++){
        const a=-1.2+.4*i,x=Math.sin(a);
        vine([[0,0,0],[x*.12,-.2,.05*(i%2)],[x*.32,-.36,.1*(i%2)],[x*.44,-.56+.08*Math.abs(i-3),.06]],taper(.045,.45),{ink:i%2?0x35f0da:0xff7ac8,glow:.6,deed:[5,1.3,i]},6,5);
      }
      put(ball(12,7),{at:[.5,-.3,.2],size:[.2,.07,.07],shape:p=>{if(p.x<-.4)p.y*=1.6+p.x;},ink:0xbfe6ff,glow:.25,deed:[2,.05,0]});
      put(new T.ConeGeometry(1,1,3),{at:[-.5,.22,.2],turn:[0,0,.5],size:[.09,.17,.02],ink:0x3f7ff0,deed:[2,.05,2]});
    },
    // Cloud above, black sand below, and one line joining them.
    glassStorm(){
      for(const [x,y,z,r] of [[-.42,.42,0,.24],[-.12,.5,.06,.3],[.24,.46,0,.28],[.5,.36,-.04,.2],[.06,.36,.2,.22],[-.3,.32,.18,.18],[.34,.3,.16,.17]])
        put(ball(10,7),{at:[x,y,z],size:[r,r*.76,r],ink:p=>p.y>y?0x6a55a0:0x9a7be0,glow:p=>p.y<y-r*.3?.28:0});
      const bolt=[[.06,.3,.2],[-.1,.12,.2],[.03,.05,.22],[-.13,-.14,.22],[.0,-.2,.24],[-.08,-.44,.24]];
      for(let i=1;i<bolt.length;i++)vine([bolt[i-1],bolt[i]],.032-.003*i,{ink:0xf6ecff,glow:1.5,deed:[5,1.8,0]},1,5);
      vine([bolt[3],[.08,-.22,.2],[.14,-.34,.2]],taper(.018),{ink:0xe6d4ff,glow:1.2,deed:[5,1.8,0]},3,4);
      put(ball(20,8),{at:[0,-.66,0],size:[.7,.24,.56],shape:p=>{p.y+=.12*Math.sin(p.x*5+1);},ink:p=>Math.sin(p.x*30+p.z*12)>.4?0x3a3148:0x1c1826});
      for(let i=0;i<6;i++){
        const a=-1+.4*i,x=.4+.05*i*.3;
        vine([[x,-.52,.14],[x+.04*Math.sin(a*3),-.36,.14],[x+.2*Math.sin(a),-.22+.05*(i%2),.14],[x+.27*Math.sin(a),-.06+.07*(i%3),.12]],taper(.03,.25),
          {ink:i%2?0xa8ffd8:0xcaa8ff,glow:.55,deed:[5,1.1,i]},6,5);
      }
    },
    // A ribbon of mirrors bending round a white star.
    mirrorHarbour(){
      put(ball(20,14),{at:[-.36,.05,-.1],size:.36,ink:p=>rough(p.x*11,p.y*11+p.z*5)>.5?0xffffff:0x9fe0ff,glow:1.1});
      const path=new T.CatmullRomCurve3([[-.5,-.6,.34],[.1,-.56,.5],[.58,-.24,.36],[.72,.2,.02],[.44,.6,-.3],[-.1,.78,-.44]].map(v=>new T.Vector3(...v)));
      const v=new T.Vector3();
      for(let i=0;i<17;i++)for(let k=0;k<2;k++){
        path.getPointAt((i+.5*k)/17,v);
        const out=k?.09:-.09,x=v.x*(1+out),y=v.y*(1+out),z=v.z+out*.9;
        put(drum(6),{at:[x,y,z],look:[-.36-x,.05-y,.5-z],size:[.082,.016,.082],crisp:true,
          ink:(i*2+k)%7===3?0xff5a34:0xe6edf4,glow:.35,deed:[5,2.2,-i*.55]});
      }
      put(new T.ConeGeometry(1,1,3),{at:[.18,.04,.36],turn:[0,0,-.8],size:[.07,.22,.03],ink:0xfff0dc,glow:.2,deed:[2,.05,0]});
    },
    // Moss, flowers and birds. Then you see that it is looking at you.
    hillside(){
      put(ball(26,14),{at:[0,-.52,0],size:[.78,.72,.62],shape:p=>{p.y+=.06*Math.sin(p.x*6+p.z*4);},
        ink:p=>{const k=rough(p.x*13+4,p.y*13+p.z*9);return k>.6?0x8cc45c:k>.3?0x68a64c:0x4f8a44;}});
      put(ball(16,10),{at:[0,-.12,.44],size:[.33,.23,.17],ink:0x33200f});
      put(new T.CircleGeometry(1,24),{at:[0,-.12,.612],size:[.185,.185,1],ink:0xffb02e,glow:.75});
      put(new T.CircleGeometry(1,24),{at:[0,-.12,.618],size:[.13,.13,1],ink:0xffd77a,glow:.6});
      put(new T.CircleGeometry(1,16),{at:[0,-.125,.624],size:[.062,.125,1],shape:p=>{p.x*=1-.55*p.y;},ink:0x140a05});
      put(ball(6,4),{at:[.06,-.05,.63],size:.026,ink:0xffffff,glow:1});
      vine([[-.38,-.12,.36],[-.2,.08,.54],[0,.14,.6],[.2,.08,.54],[.38,-.12,.36]],t=>.03+.045*Math.sin(Math.PI*t),{ink:0x4a8040,deed:[7,.17,0]},12,7);
      vine([[-.38,-.12,.36],[-.2,-.29,.54],[0,-.34,.58],[.2,-.29,.54],[.38,-.12,.36]],t=>.03+.035*Math.sin(Math.PI*t),{ink:0x457a3c},12,7);
      for(let i=0;i<16;i++){
        const a=dice(0,TAU),q=dice(.3,.8),x=Math.cos(a)*q*.7,z=Math.abs(Math.sin(a))*q*.4;
        put(bead(),{at:[x,-.52+.74*Math.sqrt(Math.max(0,1-x*x/.61-z*z/.39)),z],size:.032,ink:pick([0xff8fb4,0xffffff,0xffc4d6]),glow:.2});
      }
      for(const [x,q] of [[.5,0],[.42,2.2],[.58,4]])for(const s of [-1,1])
        put(brick(),{at:[x+.05*s,.46,.1],turn:[0,0,.45*s],size:[.12,.018,.04],ink:0xffffff,glow:.3,deed:[3,.45,q]});
    }
  };
  WORLDS.forEach((world,i)=>{
    kit.tag=i;makers[world.name]();
    // A leafy cap where the stalk joins, so it reads as fruit and not a lamp. — Claude Opus 5.6
    for(let k=0;k<5;k++){
      const a=k*TAU/5+i;
      put(new T.PlaneGeometry(2,1,2,3),{at:[0,1.0,0],turn:[0,a,0],deed:[11,0,0],shape:p=>{
        const y=p.y+.5;p.x*=.17*Math.sin(Math.PI*(.2+.8*y));p.y=.06-.2*y*y;p.z=.06+.46*y;
      },ink:0x5d7a48});
    }
    put(ball(8,5),{at:[0,1.04,0],size:[.11,.09,.11],ink:0x7a5636,deed:[11,0,0]});
  });
  // The seed that has turned up once in every room. Here it lies in the roots
  // of the tree it once grew into. — Claude Opus 5.6
  kit.tag=SEED;
  const profile=[[.01,-1],[.34,-.8],[.5,-.42],[.47,0],[.31,.4],[.13,.74],[.01,1]];
  put(new T.LatheGeometry(profile.map(v=>new T.Vector2(v[0],v[1])),16),{ink:0xffb347,glow:1,deed:[10,1,0]});
  for(let i=0;i<6;i++){
    const a=i*TAU/6;
    vine(profile.map(v=>[Math.cos(a)*(v[0]+.02),v[1],Math.sin(a)*(v[0]+.02)]),t=>.035+.05*Math.sin(Math.PI*t),{ink:0x5b3a22},10,5);
  }
}

const BOUGHS={
  highRight:[[-.95,1.17,0],[-.35,1.34,-.05],[.35,1.56,-.12],[1.15,1.68,-.16],[2,1.63,-.18],[2.9,1.44,-.25],[3.9,1.2,-.4]],
  highLeft:[[-.65,1.17,.04],[-1.25,1.35,0],[-1.9,1.57,-.1],[-2.6,1.62,-.14],[-3.4,1.45,-.25],[-4.4,1.15,-.4]],
  lowRight:[[.17,.42,.02],[.34,.7,.12],[.8,.79,.24],[1.45,.67,.3],[2.15,.57,.3],[2.85,.37,.24],[3.45,.1,.15]],
  lowLeft:[[-1.78,.36,.02],[-1.95,.65,.1],[-2.35,.71,.22],[-2.85,.59,.25],[-3.35,.4,.2],[-3.9,.1,.1]],
  crownRight:[[-.8,1.18,0],[-.65,1.6,-.15],[-.1,2.15,-.4],[.7,2.7,-.7]],
  crownLeft:[[-.85,1.18,0],[-1.1,1.65,-.2],[-1.8,2.2,-.5],[-2.7,2.7,-.9]],
  crownBack:[[-.8,1.2,0],[-.45,1.75,-.7],[.6,2.15,-1.4],[2,2.4,-2]],
  crownFront:[[-.8,1.18,0],[-1,1.62,.4],[-1.7,2.05,1],[-2.7,2.2,1.6]]
};

// The makers' mark was a circle with one gap. This tree closes it. The trunk
// is ten strands, and each one is a root, half of the ring and part of a bough
// in a single unbroken line, crossing its neighbours over the top. That is why
// it reads as something that grew and not as a hoop with a tree stuck on.
// — Claude Opus 5.6
function growTree(dice){
  const bin={position:[],normal:[],index:[]},bark=[],sprigs=[],boughs={};
  function add(points,segments,sides,radius,from,to){
    const part=limb(points,segments,sides,radius),base=bin.position.length/3,own=dice(0,40);
    for(const v of part.position)bin.position.push(v);
    for(const v of part.normal)bin.normal.push(v);
    for(const v of part.index)bin.index.push(base+v);
    for(let i=0;i<part.trail.length;i+=3)
      bark.push(own+part.trail[i]*part.length*6,part.trail[i+1],part.trail[i+2],mix(from,to,part.trail[i]));
    return part;
  }
  for(const side of [-1,1])for(let j=0;j<5;j++){
    const a=(side>0?0:Math.PI)+mix(-1.25,1.25,j/4),c=Math.cos(a),s=Math.sin(a)*.9,reach=dice(.6,1.1),phase=j/5*TAU;
    const root=(d,lift)=>[HX+c*d,heightAt(HX+c*d,s*d)+lift,s*d];
    const points=[root(reach,-.05),root(reach*.66,.03),root(.3,.09),[HX+c*.15,-1,s*.14],[HX+c*.085+side*.03,-.87,s*.1]];
    for(let k=20;k<=172;k+=15.2){
      const angle=-Math.PI/2+side*k*Math.PI/180,twist=phase+side*k*.044,r=1+.066*Math.cos(twist);
      points.push([HX+Math.cos(angle)*r,HY+Math.sin(angle)*r,.075*Math.sin(twist)]);
    }
    points.push([HX-side*.42,HY+1.1+.02*j,.04*Math.sin(phase)],[HX-side*.85,HY+1.24+.03*j,-.04]);
    add(points,66,7,t=>.012+.058*ease(0,.22,t)-.034*ease(.7,1,t)+.006*Math.sin(t*37+j),0,.62);
  }
  const hoop=[];
  for(let i=0;i<=26;i++){const a=-Math.PI/2+i/26*TAU;hoop.push([HX+Math.cos(a),HY+Math.sin(a),0]);}
  add(hoop,60,9,t=>.088+.012*Math.sin(t*TAU*5),.2,.5);
  add([[HX,-1.36,0],[HX,-1.02,0],[HX,-.74,0]],5,10,t=>.21-.1*t,.05,.2);
  for(const [name,points] of Object.entries(BOUGHS)){
    const low=name.startsWith('low'),crown=name.startsWith('crown');
    const part=add(points,24,7,t=>mix(low?.062:.085,.014,Math.pow(t,.8)),low?.42:.52,.95);
    boughs[name]=part.path;
    const v=new T.Vector3(),twigs=low?7:crown?12:10;
    for(let i=0;i<twigs;i++){
      const t=mix(.2,.98,(i+dice(0,.8))/twigs),order=mix(low?.45:.55,.96,t),reach=dice(.22,.5)*(crown?1.4:low?.7:1);
      part.path.getPoint(t,v);
      const a=dice(0,TAU),x=Math.cos(a)*reach,z=Math.sin(a)*reach*.7,y=reach*(low?dice(-.1,.35):dice(-.15,.8));
      const tip=[v.x+x,v.y+y,v.z+z];
      add([[v.x,v.y,v.z],[v.x+x*.5,v.y+y*.5+.06,v.z+z*.5],tip],4,4,q=>.016-.012*q,order,order+.04);
      sprigs.push([...tip,order,1],[v.x+x*.6,v.y+y*.6+.04,v.z+z*.6,order,.8]);
      if(!low)sprigs.push([v.x+x*.3,v.y+y*.3+.1,v.z+z*.3,order,1.2]);
      if(crown)for(let k=0;k<4;k++)sprigs.push([tip[0]+dice(-.4,.4),tip[1]+dice(-.25,.3),tip[2]+dice(-.35,.35),order,1.4]);
    }
  }
  // A roof of leaves across the top of the view, past both of its edges. — Claude Opus 5.6
  for(let i=0;i<90;i++)sprigs.push([dice(-4.6,4.4),dice(1.72,2.5),dice(-1,.3),dice(.7,1),1.5]);
  const geometry=solid(bin);
  geometry.setAttribute('aBark',new T.Float32BufferAttribute(bark,4));
  return {geometry,boughs,sprigs};
}

// The same tree, seen from a mile off. — Claude Opus 5.6
function distantTree(kit,dice){
  const hoop=[];
  for(let i=0;i<=20;i++){const a=-Math.PI/2+i/20*TAU,r=1+.03*Math.sin(a*3+1);hoop.push([Math.cos(a)*r,1.5+Math.sin(a)*r,0]);}
  kit.put(solid(limb(hoop,34,5,t=>.12+.03*Math.sin(t*TAU*4))),{ink:0x4a3b44});
  kit.put(solid(limb([[0,-.1,0],[.03,.25,0],[0,.56,0]],3,6,t=>.36-.24*t)),{ink:0x40333c});
  for(const [x,y,z,w,h] of [[-1.1,2.75,0,.95,.36],[.05,3.05,-.1,1.15,.46],[1.2,2.7,.05,.95,.34],[-1.95,2.3,.1,.55,.22],[2,2.25,0,.55,.22]])
    kit.put(new T.SphereGeometry(1,10,6),{at:[x,y,z],size:[w,h,w*.7],
      shape:p=>{p.multiplyScalar(.8+.5*rough(p.x*4+x*3+9,p.y*4+p.z*3+9));if(p.y<0)p.y*=.55;},ink:p=>p.y>y?0x4d7a74:0x2f5054});
  for(let i=0;i<10;i++){
    const x=dice(-2.2,2.2);if(Math.abs(x)<.2)continue;
    kit.put(new T.OctahedronGeometry(1,0),{at:[x,(Math.abs(x)>1.1?1.9:2.35)-dice(0,.35),dice(-.1,.3)],size:.085,ink:WORLDS[i*5%COUNT].tint,glow:1});
  }
  kit.put(new T.SphereGeometry(1,14,5),{at:[0,-.06,0],size:[2.6,.22,1.2],ink:0x39504f});
}

// Low ranges round the lake, open where the sun will come up. — Claude Opus 5.6
function ranges(){
  const bin={position:[],normal:[],index:[]},ink=[],colour=new T.Color();
  [[-38,1.1,0x54648f],[-44,2.1,0x5f6fa0],[-48.6,3.3,0x7182b4]].forEach(([z,tall,hue],k)=>{
    const base=bin.position.length/3,wide=(8-z)*1.15,steps=84;
    for(let i=0;i<=steps;i++){
      const u=mix(-1,1,i/steps),x=u*wide,open=(u*1.15-.17)/.15;
      const rise=(.25+.55*rough(u*7+k*9,k)+.2*rough(u*23+k*5,k+4)+.08*rough(u*61,k))*(1-.93*Math.exp(-open*open));
      for(const [y,shade] of [[WATER-.1,.7],[WATER+tall*rise*.55,.9],[WATER+tall*rise,1.1]]){
        bin.position.push(x,y,z-(y-WATER)*.4);bin.normal.push(0,.6,.8);
        colour.set(hue).multiplyScalar(shade);ink.push(colour.r,colour.g,colour.b,0);
      }
      if(i<steps)for(let r=0;r<2;r++){const a=base+i*3+r,b=a+3;bin.index.push(a,b,a+1,b,b+1,a+1);}
    }
  });
  const g=solid(bin);
  g.setAttribute('aInk',new T.Float32BufferAttribute(ink,4));
  return g;
}

// Hills in the near and middle ground, with most of their detail where the
// fruits come down. — Claude Opus 5.6
function meadow(){
  const W=108,D=58,position=[],normal=[],index=[],n=new T.Vector3(),e=.06;
  for(let j=0;j<=D;j++)for(let i=0;i<=W;i++){
    const u=mix(-1,1,i/W),s=mix(1,-1,j/D),x=4.6*u+10.4*u*u*u,z=-.75+3.2*s+3.9*s*s*s;
    position.push(x,heightAt(x,z),z);
    n.set(heightAt(x-e,z)-heightAt(x+e,z),2*e,heightAt(x,z-e)-heightAt(x,z+e)).normalize();
    normal.push(n.x,n.y,n.z);
    if(i<W&&j<D){const a=j*(W+1)+i,b=a+W+1;index.push(a,a+1,b,a+1,b+1,b);}
  }
  return solid({position,normal,index});
}

const flat=(position,normal,index,extra)=>{
  const g=solid({position,normal,index});
  if(extra)g.setAttribute('aPart',new T.Float32BufferAttribute(extra,1));
  return g;
};
// Two pairs of triangles folded along a midrib. — Claude Opus 5.6
const leafShape=()=>flat([0,0,0, -.32,.48,.09, 0,.5,0, .32,.48,.09, 0,1,-.1],
  [0,.1,1, -.3,.1,.95, 0,.1,1, .3,.1,.95, 0,.3,.95],[0,2,1, 0,3,2, 1,2,4, 2,3,4]);
function blossomShape(){
  const p=[],n=[],k=[];
  for(let i=0;i<5;i++){
    const a=i*TAU/5,c=Math.cos(a),s=Math.sin(a),b=p.length/3;
    for(const [x,y,z] of [[0,.04,.02],[-.36,.6,.14],[0,1,.1],[.36,.6,.14]]){p.push(c*x-s*y,s*x+c*y,z);n.push(c*x*.6-s*y*.3,s*x*.6+c*y*.3,.9);}
    k.push(b,b+3,b+1,b+1,b+3,b+2);
  }
  return flat(p,n,k);
}
// A ribbon that starts at the ground: x is across, y is along. — Claude Opus 5.6
function ribbon(rows){
  const p=[],n=[],k=[];
  for(let i=0;i<=rows;i++)for(const x of [-1,1]){p.push(x,i/rows,0);n.push(0,0,1);}
  for(let i=0;i<rows;i++){const a=i*2;k.push(a,a+1,a+2,a+1,a+3,a+2);}
  return flat(p,n,k);
}
function bladeShape(){
  const p=[],n=[],rows=[0,.38,.74];
  for(const y of rows)for(const x of [-1,1]){p.push(x,y,0);n.push(0,0,1);}
  p.push(0,1,0);n.push(0,0,1);
  return flat(p,n,[0,1,2, 1,3,2, 2,3,4, 3,5,4, 4,5,6]);
}
function flowerShape(){
  const p=[-.03,0,0, .03,0,0, -.03,1,0, .03,1,0],n=[0,0,1, 0,0,1, 0,0,1, 0,0,1],k=[0,1,2, 1,3,2],part=[0,0,0,0];
  for(let i=0;i<6;i++){
    const a=i*TAU/6,c=Math.cos(a),s=Math.sin(a),b=p.length/3;
    for(const [x,y,z] of [[0,.05,0],[-.3,.62,.2],[0,1,.16],[.3,.62,.2]]){p.push(c*x-s*y,s*x+c*y,z);n.push(0,0,1);part.push(1);}
    k.push(b,b+3,b+1,b+1,b+3,b+2);
  }
  return flat(p,n,k,part);
}
function mothShape(){
  const p=[],n=[],k=[];
  for(const s of [-1,1]){
    const b=p.length/3;
    p.push(0,0,.3, s,0,.62, s*.86,0,-.12, 0,0,-.1, s*.62,0,-.72, 0,0,-.4);
    for(let i=0;i<6;i++)n.push(0,1,0);
    k.push(b,b+1,b+2,b,b+2,b+3,b+3,b+2,b+4,b+3,b+4,b+5);
  }
  return flat(p,n,k);
}

// ---- Shaders for the place itself ----
const domeVertex=/* glsl */`
  varying vec3 vWay;
  void main(){vWay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const domeFragment=AIR+/* glsl */`
  varying vec3 vWay;
  float star(vec2 p,float many,float w){
    vec2 cell=floor(p),f=p-cell-.5;
    float pick=rnd(cell+3.1);
    vec2 o=(vec2(rnd(cell+11.7),rnd(cell+23.9))-.5)*.7;
    float big=.022+.06*rnd(cell+5.3)*rnd(cell+7.9),size=max(big,w*.9);
    float lit=1.-smoothstep(0.,size*1.7,length(f-o));
    return step(1.-many,pick)*lit*lit*min(1.,1.7*big*big/(size*size))*(.78+.22*sin(uTime*.5+pick*90.));
  }
  void main(){
    vec3 d=normalize(vWay);
    float side=d.x/max(.2,-d.z),rise=d.y/max(.2,-d.z),off=sunward(d);
    float w=max(fwidth(side),fwidth(rise));
    vec2 s=vec2(side,rise)*15.;
    vec3 c;
    if(d.y<0.)c=stillWater(d);
    else{
      c=skyTint(d);
      float warm=exp(-off*off*6.);
      vec2 q=vec2(side*3.1+uTime*.0035,d.y*25.);
      float body=billow(q+.7*vec2(mottle(q*.6+5.),mottle(q*.6+17.)));
      float veil=smoothstep(.46,.72,body)*smoothstep(.004,.04,d.y)*(1.-smoothstep(.13,.30,d.y));
      vec3 under=mix(mix(vec3(.30,.27,.52),vec3(.86,.44,.48),warm),mix(vec3(.98,.58,.58),vec3(2.0,.98,.50),warm),uDay);
      c=mix(c,under,veil*.55);
      float deep=smoothstep(.05,.22,d.y),many=.16+.46*uSpace;
      float lights=star(s*2.,many,w*30.)+.8*star(s*3.7+9.,many,w*55.5)+.55*star(s*6.3+31.,many,w*94.5)*uSpace;
      c+=vec3(.92,1.,1.22)*lights*deep*(.4*(1.-uDay)+1.5*uSpace)*(1.-veil);
      float band=exp(-pow(abs(rise-.30-.35*side),1.6)*60.)*billow(s*.8+3.);
      c+=vec3(.20,.17,.44)*uSpace*deep*band*.9;
      // The sun is a hard edge with light round it, never a soft blob.
      float away=length(d-uSun);
      c+=vec3(1.3,.62,.25)*uDay*(exp(-away*17.)*.75+exp(-away*5.)*.18);
      c=mix(c,mix(vec3(2.6,1.15,.42),vec3(3.6,2.5,1.3),smoothstep(-.02,.02,d.y-uSun.y)),1.-smoothstep(.0215,.0230,away));
    }
    gl_FragColor=vec4(film(c),1.);`+END;

const waterVertex=/* glsl */`
  varying vec3 vAt;
  void main(){vec4 p=modelMatrix*vec4(position,1.);vAt=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const waterFragment=AIR+LAMPS+FIELD+/* glsl */`
  varying vec3 vAt;
  uniform vec4 uWaves[8];
  void main(){
    vec3 way=vAt-cameraPosition;float reach=length(way);vec3 d=way/reach;
    vec2 p=vAt.xz;
    vec2 slope=vec2(mottle(p*vec2(1.6,3.4)+uTime*vec2(.10,.24))-.5,mottle(p*vec2(1.3,3.9)+vec2(7.,3.)-uTime*vec2(.08,.17))-.5);
    slope+=.5*vec2(mottle(p*vec2(5.,9.)-uTime*vec2(.2,.3))-.5,mottle(p*vec2(4.,11.)+uTime*vec2(.17,.35))-.5);
    slope*=.045/(1.+reach*.05);
    float crest=0.;
    for(int i=0;i<8;i++){
      vec4 w=uWaves[i];float age=uTime-w.z;
      if(w.w>0.&&age>0.&&age<6.){
        vec2 o=p-w.xy;float r=length(o)+.001,k=r-age*.8;
        float s=w.w*exp(-age*.7-k*k*9.)*cos(k*25.);
        slope+=o/r*s*.20;crest+=max(0.,s);
      }
    }
    vec4 g=ground(p);
    float a=billow(p*2.6),b=mottle(p*9.);
    float ice=smoothstep(.16,.30,-g.x+.30*(a-.47)),fire=smoothstep(.16,.34,g.x+.30*(a-.47));
    slope*=1.-.85*max(ice,fire);
    vec3 r=normalize(reflect(d,normalize(vec3(-slope.x,1.,-slope.y))));r.y=abs(r.y)+.001;
    float grazing=pow(1.-clamp(-d.y,0.,1.),5.);
    vec3 c=mix(mix(vec3(.012,.055,.10),vec3(.03,.16,.20),uDay),skyTint(r)*vec3(.88,.93,.97),.34+.66*grazing);
    c+=crest*vec3(.10,.15,.22);
    float s=max(0.,dot(r,uSun));
    c+=vec3(2.2,1.15,.48)*uDay*uDay*(pow(s,1100.)*2.2+pow(s,110.)*.16);
    // Fruits hang over their own reflections.
    if(reach<11.)for(int i=0;i<20;i++){
      vec3 o=uLamp[i].xyz-vAt;float t=dot(o,r);
      if(t>0.)c+=uLampInk[i]*uLamp[i].w*.34*exp(-max(0.,dot(o,o)-t*t)*34.);
    }
    float web=pow(1.-abs(2.*mottle(p*4.4+vec2(uTime*.13,-uTime*.1))-1.),4.);
    c+=vec3(.42,.66,.62)*g.z*(.06+.45*web)*(1.-fire);
    // Lily pads spread wherever there is enough life.
    vec2 cell=floor(p*4.6),f=fract(p*4.6)-.5;
    float grown=smoothstep(.34,.62,g.w-.22*rnd(cell+2.))*(1.-max(ice,fire));
    vec2 o=f-(vec2(rnd(cell+5.),rnd(cell+8.))-.5)*.3;
    float size=(.20+.14*rnd(cell+1.))*grown,gone=length(o);
    float pad=(1.-smoothstep(size-.03,size,gone))*step(.02,size);
    pad*=1.-(1.-smoothstep(.0,.05,abs(o.x-.3*o.y)))*step(0.,o.y);
    c=mix(c,mix(vec3(.05,.17,.09),vec3(.16,.34,.15),rnd(cell+4.))*(skylight(vec3(0.,1.,0.))+dawnlight(vec3(0.,1.,0.))),pad);
    // Floes, with dark water in the cracks.
    float crack=pow(1.-abs(2.*mottle(p*3.4+a*1.6)-1.),14.);
    vec3 floe=vec3(.60,.80,.96)*(.72+.35*b)*(skylight(vec3(0.,1.,0.))+.6*dawnlight(vec3(0.,1.,0.)));
    c=mix(c,mix(floe,vec3(.03,.13,.22),crack*.85),ice*.94);
    float seam=pow(1.-abs(2.*mottle(p*3.8+a*1.7+vec2(uTime*.05,0.))-1.),5.);
    c=mix(c,vec3(.030,.022,.028)+ember(clamp(seam*(.5+.9*g.x)+smoothstep(.6,1.1,g.x+.5*(a-.47))*.8,0.,1.3)),fire);
    c=mix(airy(c,vAt),stillWater(d),smoothstep(24.,46.,reach));
    gl_FragColor=vec4(film(c),1.);`+END;

// Far trees and hills, and the same shapes again upside down in the lake. The
// reflections are drawn over the water before any land, so land hides them.
// — Claude Opus 5.6
const farVertex=AIR+/* glsl */`
  attribute vec4 aInk,aPlace;attribute float aYaw;
  uniform float uFlip;
  varying vec3 vAt,vN;varying vec4 vInk;varying float vUnder;
  void main(){
    float c=cos(aYaw),s=sin(aYaw);
    vec3 p=vec3(c*position.x+s*position.z,position.y,c*position.z-s*position.x)*aPlace.w+aPlace.xyz;
    vN=vec3(c*normal.x+s*normal.z,normal.y,c*normal.z-s*normal.x);
    vUnder=max(0.,p.y-LEVEL);
    if(uFlip>.5){p.y=2.*LEVEL-p.y;p.x+=sin(p.y*7.+uTime*.9)*.018*aPlace.w;}
    vAt=p;vInk=aInk;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const farFragment=AIR+FIELD+/* glsl */`
  uniform float uFlip,uAll;
  varying vec3 vAt,vN;varying vec4 vInk;varying float vUnder;
  void main(){
    vec3 n=normalize(vN),d=normalize(vAt-cameraPosition);
    vec3 c=vInk.rgb*(skylight(n)*.8+dawnlight(n));
    c+=vInk.rgb*vInk.a*(.7+1.5*uAll);
    c+=skyTint(d)*pow(max(0.,1.-abs(dot(n,d))),3.)*.22;
    c=airy(c,vAt);
    float a=1.;
    if(uFlip>.5){
      if(vAt.y>LEVEL-.01)discard;
      vec3 q=cameraPosition+d*((LEVEL-cameraPosition.y)/min(d.y,-.001));
      vec4 g=ground(q.xz);
      a=.62*exp(-vUnder*.16)*(.78+.22*sin(q.z*21.+uTime*1.1+3.*mottle(q.xz*3.)))*(1.-smoothstep(.12,.30,abs(g.x)));
      c*=.86;
    }
    gl_FragColor=vec4(film(c),a);`+END;

const landVertex=AIR+LAMPS+/* glsl */`
  varying vec3 vAt,vN,vLamp;
  void main(){vAt=position;vN=normal;vLamp=lamplight(position,normal);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const landFragment=AIR+FIELD+/* glsl */`
  varying vec3 vAt,vN,vLamp;
  void main(){
    vec2 p=vAt.xz;
    float a=billow(p*2.6),b=mottle(p*13.),e=mottle(p*31.);
    vec4 g=ground(p+(vec2(mottle(p*4.+3.),mottle(p*4.+19.))-.5)*.16);
    vec3 n=normalize(vN+vec3(b-.5,0.,a-.47)*.5);
    float lush=smoothstep(.2,.62,g.w+.35*(a-.47));
    vec3 soil=mix(vec3(.17,.13,.125),vec3(.09,.215,.105),lush)*(.55+.55*b+.3*e);
    float hot=smoothstep(.16,.34,g.x+.30*(a-.47)),cold=smoothstep(.16,.32,-g.x+.30*(a-.47));
    float wet=smoothstep(.40,.72,g.y+.3*(a-.47))*(1.-hot)*(1.-cold);
    soil=mix(soil,vec3(.045,.034,.042),hot);
    soil=mix(soil,vec3(.62,.80,.95)*(.70+.35*b),cold);
    soil*=1.-.45*wet;
    vec2 o=p-vec2(-.8,0.);
    vec3 c=soil*(skylight(n)+dawnlight(n)+vLamp)*(1.-.45*exp(-dot(o,o)*3.5));
    vec3 d=normalize(vAt-cameraPosition);
    vec3 gloss=skyTint(reflect(d,normalize(vec3((b-.5)*.10,1.,(e-.5)*.10))));
    c=mix(c,gloss*.75,wet*.5);
    float vein=1.-abs(2.*mottle(p*6.5+a*2.)-1.);
    c+=cold*(vec3(.30,.52,.75)*pow(vein,9.)*.5+gloss*.18);
    // Crust with fire in the cracks. It creeps downhill, slowly.
    vec2 q=p*3.6+vec2(-uTime*.02,-uTime*.05)+a*1.7;
    float seam=1.-abs(2.*mottle(q)-1.),fine=1.-abs(2.*mottle(q*2.7+7.)-1.);
    float fire=hot*(pow(seam,5.)*.9+pow(fine,7.)*.5)+smoothstep(.55,1.05,g.x+.5*(a-.47))*.85;
    c+=ember(clamp(fire*(.45+.8*max(0.,g.x)),0.,1.3));
    float web=pow(1.-abs(2.*mottle(p*5.+vec2(uTime*.12,-uTime*.09))-1.),4.);
    c+=vec3(.62,.55,.36)*g.z*(.09+.5*web)*(1.-hot);
    gl_FragColor=vec4(film(airy(c,vAt)),1.);`+END;

const barkVertex=AIR+LAMPS+/* glsl */`
  attribute vec4 aBark;
  varying vec3 vAt,vN,vLamp;varying vec4 vBark;
  void main(){vAt=position;vN=normal;vBark=aBark;vLamp=lamplight(position,normal);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const barkFragment=AIR+SAP+/* glsl */`
  uniform float uBloom;
  varying vec3 vAt,vN,vLamp;varying vec4 vBark;
  void main(){
    vec3 n=normalize(vN),d=normalize(vAt-cameraPosition);
    float h=.62*mottle3(vec3(vBark.yz*5.2,vBark.x*1.5+3.))+.38*mottle3(vec3(vBark.yz*1.9,vBark.x*2.4));
    vec3 dx=dFdx(vAt),dy=dFdy(vAt),r1=cross(dy,n),r2=cross(n,dx);
    float det=dot(dx,r1);
    vec3 lean=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    n=normalize((abs(det)+1e-9)*n-lean*.026);
    vec3 wood=mix(vec3(.105,.078,.088),vec3(.42,.33,.31),smoothstep(.2,.8,h));
    float moss=smoothstep(.15,.85,n.y+.6*(h-.5))*(1.-smoothstep(-1.1,.3,vAt.y));
    wood=mix(wood,vec3(.13,.24,.10),moss*.8);
    vec3 c=wood*(skylight(n)+dawnlight(n)*1.2+vLamp*1.2);
    c+=skyTint(d)*pow(max(0.,1.-abs(dot(n,d))),3.)*.32;
    float groove=pow(clamp(1.-h,0.,1.),3.);
    c+=vec3(1.7,1.0,.52)*sapAt(vBark.w)*(.16+2.2*groove);
    c+=vec3(.38,.55,1.05)*groove*uBloom*.35;
    gl_FragColor=vec4(film(airy(c,vAt)),1.);`+END;

// ---- Everything that grows ----
const plantFragment=AIR+/* glsl */`
  varying vec3 vInk,vAt;
  void main(){gl_FragColor=vec4(film(airy(vInk,vAt)),1.);`+END;

const leafVertex=AIR+LAMPS+TURN+SAP+/* glsl */`
  attribute vec4 aBase,aPose;
  uniform vec3 uHand;uniform float uGust,uBloom,uFlower;
  varying vec3 vInk,vAt;
  void main(){
    float seed=aPose.z,order=aPose.w;
    vec2 o=aBase.xy-uHand.xy;
    float stir=exp(-3.*dot(o,o))*uGust;
    float flap=sin(uTime*(1.1+seed)+seed*40.)*.15+stir*sin(uTime*9.+seed*30.)*.45;
    float size=aBase.w;
    if(uFlower>.5)size*=smoothstep(order*.80,order*.80+.20,uBloom*1.02)*(1.+.12*sin(uTime*.8+seed*20.));
    vec3 p=swivel(position*size,aPose.x+flap*.6,aPose.y+flap),n=swivel(normal,aPose.x+flap*.6,aPose.y+flap);
    vAt=aBase.xyz+p;vAt.x+=.018*sin(uTime*.6+aBase.x*2.);
    vec3 d=normalize(vAt-cameraPosition);
    if(n.z<0.)n=-n;
    vec3 light=skylight(n)+dawnlight(n)+lamplight(vAt,n)*.9;
    // Thin things are lit from behind as well.
    vec3 through=skyTint(vec3(d.x,abs(d.y)*.4,d.z))*(.5+.8*uDay);
    if(uFlower>.5){
      float r=length(position.xy);
      vec3 ink=mix(vec3(.95,.38,.52),mix(vec3(.82,.88,1.),vec3(1.,.84,.88),seed),smoothstep(.05,.7,r));
      vInk=ink*(light*.72+through*.45+.10);
    }else{
      vec3 ink=mix(vec3(.055,.15,.13),vec3(.13,.25,.13),seed);
      vInk=ink*(light*.95+through*vec3(.9,1.05,.55));
    }
    vInk+=vec3(1.4,.9,.5)*sapAt(order)*.35;
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;

const grassVertex=AIR+LAMPS+FIELD+SHOVES+/* glsl */`
  attribute vec4 aBase,aTwig;
  varying vec3 vInk,vAt;
  void main(){
    vec3 base=aBase.xyz;vec4 g=ground(base.xz);
    float seed=aTwig.w,t=position.y;
    float scorch=smoothstep(.12,.36,g.x),frost=smoothstep(.12,.36,-g.x);
    float tall=aBase.w*(.50+1.25*g.w+.2*g.y)*(1.-.84*scorch)*(1.-.4*frost);
    vec2 face=vec2(cos(aTwig.x),sin(aTwig.x));
    float gust=mottle(base.xz*.8-vec2(uTime*.42,uTime*.12));
    vec2 bend=face*aTwig.y+vec2(.75,.18)*(gust-.35)*(1.-.8*frost)+shove(base.xz)*1.1;
    float lean=length(bend);bend*=min(1.,1.15/max(lean,.001));lean=min(lean,1.15);
    vec3 p=base;
    // Tall reeds are stiffer than turf, or they would sweep across the view.
    p.xz+=bend*min(tall,.22+.12*tall)*t*t;
    p.y+=tall*t*(1.-.36*lean*lean*t*min(1.,.4/max(tall,.01)));
    p.xz+=vec2(mix(.55,1.,abs(face.y)),face.x*.5)*position.x*aTwig.z*(1.-t*.55);
    vAt=p;
    vec3 n=normalize(vec3(bend.x,1.2,bend.y+.5));
    vec3 ink=mix(vec3(.045,.10,.075),mix(vec3(.17,.34,.17),vec3(.30,.44,.19),seed),t);
    ink=mix(ink,vec3(.30,.27,.16)*(.4+.8*t),1.-smoothstep(.10,.30,g.w));
    ink=mix(ink,vec3(.55,.74,.95)*(.45+.6*t),frost);
    ink=mix(ink,vec3(.035,.027,.03),scorch);
    vec3 d=normalize(p-cameraPosition);
    vInk=ink*(skylight(n)+dawnlight(n)*.8+lamplight(base,vec3(0.,1.,0.))*(.35+.65*t)+skyTint(vec3(d.x,.03,d.z))*t*(.25+.9*uDay));
    vInk+=vec3(1.5,.24,.03)*scorch*smoothstep(.55,1.,t)*step(.6,seed)*(1.-smoothstep(.5,.9,g.x));
    vInk+=vec3(.45,.42,.28)*g.z*t*.35;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

const flowerVertex=AIR+LAMPS+FIELD+SHOVES+TURN+/* glsl */`
  attribute vec4 aBase,aTwig;attribute float aPart;
  varying vec3 vInk,vAt;
  void main(){
    vec3 base=aBase.xyz;vec4 g=ground(base.xz);
    float seed=aTwig.w,mild=1.-smoothstep(.12,.30,abs(g.x));
    float open=smoothstep(.36+.16*seed,.54+.16*seed,g.w)*smoothstep(.12,.26,g.y)*mild;
    float tall=aBase.w*(.35+.65*open)*step(.01,open);
    vec2 bend=vec2(.35,.1)*(mottle(base.xz*.8-vec2(uTime*.42,uTime*.12))-.35)+shove(base.xz)*.7+vec2(cos(aTwig.x),sin(aTwig.x))*.2;
    bend*=min(1.,1./max(length(bend),.001));
    vec3 p=base,n=vec3(0.,.6,.8),ink;
    if(aPart<.5){
      p+=vec3(bend.x*position.y*position.y*tall,position.y*tall,bend.y*position.y*position.y*tall);
      p.x+=position.x*.22;ink=vec3(.09,.22,.10);
    }else{
      vec3 q=position*aTwig.z*open;q.z*=1.6-.9*open;
      q=swivel(q,aTwig.x*.2+bend.x*.5,-.75+aTwig.y+bend.y*.4);
      p+=vec3(bend.x*tall,tall,bend.y*tall)+q;
      float r=length(position.xy);
      vec3 hue=seed<.3?vec3(.92,.95,1.):seed<.55?vec3(1.,.46,.60):seed<.78?vec3(.62,.50,1.):vec3(1.,.80,.45);
      ink=mix(vec3(1.,.72,.25),hue,smoothstep(.12,.42,r));
    }
    vAt=p;
    vec3 d=normalize(p-cameraPosition);
    vInk=ink*(skylight(n)*1.05+dawnlight(n)+lamplight(base,vec3(0.,1.,0.))+skyTint(vec3(d.x,.03,d.z))*.5*uDay+.10+.35*g.z);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

// Kelp needs a great deal of both water and life, on land or in the lake.
// — Claude Opus 5.6
const kelpVertex=AIR+LAMPS+FIELD+SHOVES+/* glsl */`
  attribute vec4 aBase,aTwig;
  varying vec3 vInk,vAt;
  void main(){
    vec3 base=aBase.xyz;vec4 g=ground(base.xz);
    float seed=aTwig.w,t=position.y;
    float grown=smoothstep(.50+.14*seed,.80+.12*seed,g.w)*smoothstep(.26,.46,g.y)*(1.-smoothstep(.2,.4,abs(g.x)));
    float tall=aBase.w*grown;
    vec2 bend=vec2(.35*(mottle(base.xz*.8-vec2(uTime*.42,uTime*.12))-.3),0.)+shove(base.xz)*.6;
    float wave=sin(t*5.2-uTime*1.15+seed*30.);
    vec3 p=base;
    p.y+=tall*t;
    p.x+=(bend.x*t*t+.085*wave*t*(.4+t))*tall*1.3;
    p.z+=(bend.y*t*t+.05*cos(t*4.-uTime*.9+seed*17.)*t)*tall;
    float wide=aTwig.z*grown*sin(3.1416*(.10+.88*t))*(1.+.28*sin(t*46.+seed*9.));
    p.x+=position.x*wide;p.z+=position.x*wide*.35*sin(aTwig.x+t*3.);
    vAt=p;
    vec3 n=normalize(vec3(.4*wave,.45,.8)),d=normalize(p-cameraPosition);
    vec3 ink=mix(vec3(.16,.17,.05),mix(vec3(.62,.40,.09),vec3(.38,.42,.12),seed),t);
    vInk=ink*(skylight(n)*.9+dawnlight(n)+lamplight(base,vec3(0.,1.,0.))*.7+skyTint(vec3(d.x,abs(d.y)*.4,d.z))*(.5+.9*uDay)*t+.25*g.z);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

// Cold and heat both build in sixes. Frozen ground pushes up leaning crystals
// and molten ground pushes up flat black columns, from the same prisms.
// — Claude Opus 5.6
const prismVertex=AIR+LAMPS+FIELD+/* glsl */`
  attribute vec4 aBase,aPose;
  varying vec3 vN,vAt,vLamp;varying vec4 vKind;
  void main(){
    vec4 g=ground(aBase.xz);
    float ice=smoothstep(.20,.62,-g.x-.20*aPose.w)*smoothstep(.05,.2,g.y);
    float rock=smoothstep(.30,.80,g.x-.22*aPose.w);
    float cold=step(rock,ice),up=max(ice,rock);
    vec3 p=position,n=normal;
    p.xz*=mix(1.,.20,cold*step(.5,position.y));
    n.y+=.4*cold*step(abs(n.y),.5);
    float wide=mix(.062,.042,cold)*(.6+.7*aPose.w)*smoothstep(0.,.25,up);
    p=vec3(p.x*wide,p.y*aBase.w*up*mix(.5,1.,cold),p.z*wide);
    p.x+=p.y*aPose.y*cold;p.z+=p.y*aPose.z*cold;
    float c=cos(aPose.x),s=sin(aPose.x);
    p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);
    vN=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);
    vAt=aBase.xyz+p;vKind=vec4(cold,position.y,g.x,aPose.w);
    vLamp=lamplight(vAt,normalize(vN));
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;
const prismFragment=AIR+/* glsl */`
  varying vec3 vN,vAt,vLamp;varying vec4 vKind;
  void main(){
    vec3 n=normalize(vN),d=normalize(vAt-cameraPosition);
    float edge=pow(max(0.,1.-abs(dot(n,d))),2.5);
    vec3 r=reflect(d,n);
    vec3 light=skylight(n)+dawnlight(n)+vLamp;
    vec3 ice=mix(vec3(.16,.46,.72),vec3(.80,.94,1.),.25+.65*vKind.y)*light*.85;
    ice+=skyTint(vec3(r.x,abs(r.y),-abs(r.z)))*(.18+.6*edge)+vec3(.10,.24,.34)*(1.-vKind.y);
    vec3 rock=mix(vec3(.05,.042,.052),vec3(.15,.13,.15),smoothstep(.6,.95,n.y))*light;
    float seam=pow(1.-abs(2.*mottle(vec2((vAt.x+vAt.z)*17.,vAt.y*13.-uTime*.06))-1.),6.);
    rock+=ember(clamp((1.-vKind.y)*.75*vKind.z+seam*.7*vKind.z,0.,1.2))*(1.-smoothstep(.7,.95,n.y));
    gl_FragColor=vec4(film(airy(mix(rock,ice,vKind.x),vAt)),1.);`+END;

// Fallen blocks lie in the grass until light lifts them. They stand up into a
// closed ring, bottom stones first. — Claude Opus 5.6
const stoneVertex=AIR+LAMPS+FIELD+/* glsl */`
  attribute vec4 aSeat,aLie;
  varying vec3 vN,vAt,vLamp;varying float vRise;
  void main(){
    float seed=aLie.w,angle=aSeat.w,high=.5+.5*sin(angle);
    vec4 g=ground(aSeat.xz);
    float e=smoothstep(.26+.22*high,.46+.22*high,g.z);
    vec3 stand=aSeat.xyz+vec3(cos(angle)*.25,.30+sin(angle)*.25,0.);
    stand.y+=.012*sin(uTime*.9+angle*2.)*e;
    vec3 at=mix(aLie.xyz,stand,e);at.y+=sin(3.1416*e)*.16;
    float roll=mix(seed*6.28,angle,e)+sin(3.1416*e)*3.;
    vec3 p=position*vec3(.050,.076,.055)*(.85+.3*seed),n=normal;
    float c=cos(roll),s=sin(roll);
    p=vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);n=vec3(c*n.x-s*n.y,s*n.x+c*n.y,n.z);
    vAt=at+p;vN=n;vRise=e;vLamp=lamplight(vAt,n);
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;
const stoneFragment=AIR+/* glsl */`
  varying vec3 vN,vAt,vLamp;varying float vRise;
  void main(){
    vec3 n=normalize(vN),d=normalize(vAt-cameraPosition);
    float grit=mottle(vAt.xy*38.)*.5+mottle(vAt.zy*71.+vAt.x*20.)*.5;
    vec3 rock=mix(vec3(.24,.24,.27),vec3(.72,.66,.56),vRise)*(.65+.6*grit);
    vec3 c=rock*(skylight(n)+dawnlight(n)+vLamp);
    c+=skyTint(d)*pow(max(0.,1.-abs(dot(n,d))),3.)*.25;
    c+=vec3(1.1,.78,.42)*vRise*max(0.,-n.y)*.35;
    gl_FragColor=vec4(film(airy(c,vAt)),1.);`+END;

// ---- Fruit ----
// All eighteen miniatures are one mesh in one draw. Each vertex knows which
// fruit it belongs to and looks up where that fruit is now. A clock that runs
// faster while a fruit is awake drives every motion inside it. — Claude Opus 5.6
const miniVertex=AIR+/* glsl */`
  attribute vec4 aInk;attribute vec3 aDeed;attribute float aTag;
  uniform vec4 uPose[19],uTurn[19];
  uniform float uCap;
  varying vec3 vInk,vN,vAt;varying float vGlow,vWake;
  bool isKind(float k){return abs(aDeed.x-k)<.5;}
  void main(){
    int id=int(aTag+.5);
    vec4 pose=uPose[id],turn=uTurn[id];
    vec3 p=position,n=normal;
    float amount=aDeed.y,phase=aDeed.z,k=turn.z,glow=aInk.a,c,s;
    if(isKind(1.)){
      float lift=max(0.,p.y+.35);
      p.x+=amount*lift*sin(k*1.7+phase+p.y*2.6);p.z+=.6*amount*lift*cos(k*1.3+phase);
    }else if(isKind(2.))p.y+=amount*sin(k*1.5+phase);
    else if(isKind(3.)||isKind(9.)){
      c=cos(k*amount+phase);s=sin(k*amount+phase);
      p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);
      if(isKind(9.)){
        c=.927;s=.375;
        p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);n=vec3(n.x,c*n.y-s*n.z,s*n.y+c*n.z);
        c=.962;s=-.272;
        p=vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);n=vec3(c*n.x-s*n.y,s*n.x+c*n.y,n.z);
      }
    }else if(isKind(4.))p.y+=.55-1.15*fract(k*amount+phase);
    else if(isKind(5.))glow*=.40+.75*(.5+.5*sin(k*amount+phase));
    else if(isKind(6.)){
      c=cos(k*amount+phase);s=sin(k*amount+phase);
      p=vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);n=vec3(c*n.x-s*n.y,s*n.x+c*n.y,n.z);
    }else if(isKind(7.))p.y-=amount*pow(max(0.,sin(k*.8)),24.)*smoothstep(-.12,.1,p.y);
    else if(isKind(8.))glow*=.50+.75*(.5+.5*sin(phase*22.-k*4.));
    else if(isKind(10.))glow*=.30+.95*pow(.5+.5*cos(uTime*1.5708),4.);
    float cap=isKind(11.)?1.:0.;
    p*=mix(1.,uCap,cap);
    c=cos(turn.x);s=sin(turn.x);
    p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);
    c=cos(turn.y);s=sin(turn.y);
    p=vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);n=vec3(c*n.x-s*n.y,s*n.x+c*n.y,n.z);
    vAt=pose.xyz+p*pose.w;vN=n;vInk=aInk.rgb;vGlow=glow;vWake=turn.w;
    vec4 m=viewMatrix*vec4(vAt,1.);
    gl_Position=projectionMatrix*m;
    // The cap sits outside the glass, so bring it in front of the glass.
    vec4 near_=projectionMatrix*(m+vec4(0.,0.,1.3*pose.w*cap,0.));
    gl_Position.z=near_.z/near_.w*gl_Position.w;
  }`;
const miniFragment=AIR+/* glsl */`
  uniform float uInside,uAll;
  varying vec3 vInk,vN,vAt;varying float vGlow,vWake;
  void main(){
    vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
    vec3 v=normalize(cameraPosition-vAt);
    float key=max(0.,dot(n,normalize(vec3(-.45,.72,.60))));
    vec3 own=vec3(.40,.43,.52)*(.6+.4*n.y)+vec3(1.05,.98,.88)*key;
    vec3 dusk=skylight(n)*1.15+dawnlight(n)+vec3(.32,.35,.46)*key;
    vec3 c=vInk*mix(dusk,own,uInside)*(1.+.30*vWake+.25*uAll);
    c+=vInk*vGlow*(1.15+.5*uAll);
    c+=mix(skyTint(-v),vec3(.5),uInside)*pow(max(0.,1.-abs(dot(n,v))),3.)*.15;
    gl_FragColor=vec4(film(airy(c,vAt)),1.);`+END;

// Glass is worked out per pixel on a flat card, so its edge is a true curve at
// any size. The card behind holds the sky of that world. — Claude Opus 5.6
const glassShape=/* glsl */`
  varying vec2 vP;varying vec4 vTurn,vMore,vLow,vHigh;varying float vTag;
  // More: how hard it is ringing, which way it is stretched, by how much, light.
  vec2 fruitShape(vec2 p){
    float c=cos(vMore.y),s=sin(vMore.y);
    vec2 a=vec2(c*p.x+s*p.y,c*p.y-s*p.x);
    a/=vec2(1.+vMore.z,1.-.5*vMore.z);
    p=vec2(c*a.x-s*a.y,s*a.x+c*a.y);
    c=cos(vTurn.y);s=sin(vTurn.y);
    vec2 q=vec2(c*p.x+s*p.y,c*p.y-s*p.x);
    q.x*=1.+.11*q.y;
    return q*(1.+vMore.x*.055*sin(uTime*30.)*(q.x*q.x-q.y*q.y)/(dot(q,q)+.0001));
  }
`;
const glassVertex=/* glsl */`
  attribute float aTag;
  uniform vec4 uPose[19],uTurn[19],uMore[19],uLow[18],uHigh[18];
  uniform float uPush;
  varying vec2 vP;varying vec4 vTurn,vMore,vLow,vHigh;varying float vTag;
  void main(){
    int id=int(aTag+.5);
    vec4 pose=uPose[id];
    vTurn=uTurn[id];vMore=uMore[id];vLow=uLow[id];vHigh=uHigh[id];vTag=aTag;
    vP=position.xy*1.28;
    vec4 m=viewMatrix*vec4(pose.xyz,1.);
    vec4 moved=projectionMatrix*(m+vec4(0.,0.,uPush*pose.w,0.));
    m.xy+=vP*pose.w;
    gl_Position=projectionMatrix*m;
    gl_Position.z=moved.z/moved.w*gl_Position.w;
  }`;
const backFragment=AIR+glassShape+/* glsl */`
  void main(){
    vec2 q=fruitShape(vP);float r=length(q);
    if(r>.975)discard;
    float soft=mix(.62,.045,vLow.a);
    float y=q.y+(1.-vLow.a)*.24*(mottle(q*2.6+vTag*7.+vTurn.z*.06)-.5);
    vec3 c=mix(vLow.rgb,vHigh.rgb,smoothstep(-soft,soft,y));
    c*=(.50+.50*sqrt(max(0.,1.-r*r)))*(.86+.35*vTurn.w+.55*vMore.w);
    gl_FragColor=vec4(film(c),1.);`+END;
const glassFragment=AIR+glassShape+/* glsl */`
  void main(){
    vec2 q=fruitShape(vP);
    float r=length(q),w=max(fwidth(r),.0005);
    float cover=1.-smoothstep(1.-w*1.5,1.,r);
    if(cover<.004)discard;
    float z=sqrt(max(0.,1.-r*r));
    vec3 n=normalize(vec3(q,z+.001));
    vec3 m=reflect(vec3(0.,0.,-1.),n);
    vec3 sheen=mix(vec3(.03,.06,.06),skyTint(m),smoothstep(-.12,.14,m.y));
    float fresnel=.03+.90*pow(1.-z,2.6);
    // A ball of glass turns the bright horizon upside down along its foot.
    float foot=smoothstep(.70,.96,r)*smoothstep(.15,.95,-q.y);
    // One curved window of sky and its small echo opposite.
    vec2 h=q-vec2(-.42,.46),t=vec2(.74,.67);
    float glint=1.-smoothstep(.62,1.,length(vec2(dot(h,t)/.27,dot(h,vec2(-t.y,t.x))/.085)));
    h=q-vec2(.50,-.48);
    glint+=.4*(1.-smoothstep(.4,1.,length(vec2(dot(h,t)/.15,dot(h,vec2(-t.y,t.x))/.045))));
    float sun=pow(max(0.,dot(q,normalize(vec2(uSun.x-q.x*.02,.12)))),7.)*smoothstep(.72,.97,r)*uDay;
    float rings=vMore.x*pow(.5+.5*sin(r*24.-uTime*15.),5.);
    float line=smoothstep(.90,.985,r);
    float a=clamp(fresnel*.85+foot*.40+glint*.85+rings*.45+line*.75+sun*.7,0.,1.);
    vec3 c=sheen*(fresnel*1.5+line*.45)+skyTint(vec3(q.x*.3,.03,-1.))*foot*.75;
    c+=vec3(.95,1.05,1.25)*glint*1.1+vec3(2.2,1.3,.6)*sun;
    c+=mix(vHigh.rgb,vec3(1.),.4)*rings*.8+vHigh.rgb*line*(.22+.5*vTurn.w+.9*vMore.w);
    gl_FragColor=vec4(film(c/max(a,.05)),a*cover);`+END;

const stalkVertex=AIR+LAMPS+/* glsl */`
  attribute vec4 aFrom,aTo;
  varying vec3 vInk,vAt;
  void main(){
    vec3 d=aTo.xyz-aFrom.xyz;float reach=length(d)+.0001;d/=reach;
    vec3 s=normalize(cross(d,vec3(0.,0.,1.))+vec3(.0002,0.,0.)),u=cross(s,d);
    float t=position.y,strain=clamp(aTo.w,0.,1.),mid=sin(t*3.1416);
    float r=aFrom.w*(1.+1.1*exp(-t*9.)+.6*exp(-(1.-t)*12.))*(1.-.6*strain*mid);
    vec3 n=s*position.x+u*position.z;
    vAt=aFrom.xyz+d*reach*t+s*(position.x*r+mid*.05*(1.-strain)*sin(aFrom.x*17.))+u*position.z*r;
    vec3 ink=mix(vec3(.15,.19,.10),vec3(.30,.22,.17),step(.5,fract(t*7.))*.35);
    vInk=ink*(skylight(n)+dawnlight(n)+lamplight(vAt,n)*.8);
    // It pales in the middle as it is about to part.
    vInk+=vec3(1.3,1.0,.62)*strain*strain*mid*.9;
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;

// ---- The bud, and what is in it ----
const budVertex=AIR+/* glsl */`
  attribute vec3 aPetal;
  uniform float uOpen,uRim,uShiver;
  varying vec3 vAt,vN;varying vec3 vLeaf;
  // Closed, the petals wrap a hanging drop. Open, they lie back against the
  // wood and hold the rim of the sky.
  vec3 pose(float u,float v){
    float late=aPetal.y*.28+aPetal.z*.12;
    float k=clamp(uOpen*1.4-late,0.,1.);k=k*k*(3.-2.*k);
    float a=aPetal.x+v*(.46-.10*u)+u*.9;
    float fat=.150*pow(max(0.,sin(3.1416*pow(clamp(u,0.,1.),.82)))+.0001,.72)+.006+.010*aPetal.y;
    fat*=1.+.06*uShiver*sin(uTime*21.+u*5.);
    vec3 shut=vec3(cos(a)*fat,.23-u*.50,sin(a)*fat);
    float b=aPetal.x+v*.36*sin(3.1416*(.18+.74*u));
    float wide=uRim*.95+u*(.20+.05*aPetal.y);
    vec3 flat_=vec3(cos(b)*wide,sin(b)*wide,.03+.05*aPetal.y+.20*u*u-.05*v*v);
    vec3 p=mix(shut,flat_,k);
    p.z+=.30*sin(3.1416*k)*u;
    p.x+=.02*sin(uTime*.7)*(1.-k);
    return p+vec3(-.8,.2,0.);
  }
  void main(){
    float u=position.y,v=position.x;
    vec3 p=pose(u,v),a=pose(u+.03,v)-p,b=pose(u,v+.06)-p;
    vN=normalize(cross(b,a)+vec3(0.,0.,1e-6));
    vAt=p;vLeaf=vec3(v,u,aPetal.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const budFragment=AIR+/* glsl */`
  uniform float uOpen,uBloom,uFeed;
  varying vec3 vAt,vN;varying vec3 vLeaf;
  void main(){
    vec3 n=normalize(vN),d=normalize(vAt-cameraPosition);
    if(dot(n,d)>0.)n=-n;
    float vein=pow(max(0.,1.-abs(sin(vLeaf.x*9.+vLeaf.x*vLeaf.y*4.))),6.);
    vec3 ink=mix(vec3(.50,.60,.92),vec3(1.,.90,.92),smoothstep(.1,.9,vLeaf.y));
    vec3 c=ink*(skylight(n)*.75+dawnlight(n)*.8+.10)*(1.-.18*vein);
    // The more worlds have been spilled, the more starlight shows at the seams.
    float seam=smoothstep(.45,1.,abs(vLeaf.x));
    c+=vec3(.42,.62,1.35)*seam*(.12+.75*uBloom)*(1.-.6*uOpen)*(.85+.15*sin(uTime*1.5));
    c+=vec3(.40,.55,1.2)*(1.-vLeaf.y)*uOpen*(.30+.5*uFeed);
    c+=ink*pow(max(0.,1.-abs(dot(n,d))),2.5)*.3;
    gl_FragColor=vec4(film(c),1.);`+END;

const windowVertex=/* glsl */`
  varying vec3 vAt;
  void main(){vec4 p=modelMatrix*vec4(position,1.);vAt=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
// Deep space, a little way behind the ring, so it shifts as you look round it.
// A spiral galaxy, and a black hole with the amber light that opened the
// museum. Its gravity bends the galaxy. — Claude Opus 5.6
const windowFragment=AIR+/* glsl */`
  uniform float uRim,uSpin,uFeed,uGrow;
  varying vec3 vAt;
  float speck(vec2 p,float many,float w){
    vec2 cell=floor(p),f=p-cell-.5,o=(vec2(rnd(cell+11.7),rnd(cell+23.9))-.5)*.7;
    float big=.03+.07*rnd(cell+5.3)*rnd(cell+7.9),size=max(big,w*.9);
    float lit=1.-smoothstep(0.,size*1.7,length(f-o));
    return step(1.-many,rnd(cell+3.1))*lit*lit*min(1.,1.7*big*big/(size*size));
  }
  void main(){
    vec2 o=vAt.xy-vec2(-.8,.2);
    float r=length(o),w=fwidth(o.x)+.00001;
    float cover=1.-smoothstep(uRim-.012,uRim+.002,r);
    if(cover<.01||uRim<.004)discard;
    vec3 d=normalize(vAt-cameraPosition);
    vec2 p=(vAt.xy+d.xy/max(.2,-d.z)*1.6-vec2(-.96,.24))/1.2;
    float big=1.+.45*uGrow;
    vec2 h=(p-vec2(-.17,-.13))/big;float l=length(h);
    vec2 q=p-h*(.0095*big/(l*l+.004));
    vec3 c=vec3(.006,.010,.032)+vec3(.075,.055,.19)*billow(q*4.+2.)*billow(q*2.1+7.)+vec3(.03,.09,.13)*pow(billow(q*3.2-4.),3.);
    // The arms are wound by one fixed curve and turn as a piece, so they never
    // wind tighter and break into fuzz.
    vec2 g=q-vec2(.17,.15);
    g=vec2(.825*g.x+.565*g.y,.825*g.y-.565*g.x);g.y/=.52;
    float m=length(g),a=atan(g.y,g.x+.00001)+2.4*log(m+.035)-uSpin;
    vec2 wound=vec2(cos(a),sin(a))*m;
    float arm=.5+.5*cos(2.*a),dust=.6*mottle(wound*21.+5.)+.4*mottle(wound*47.);
    vec3 whirl=vec3(1.6,1.12,.66)*exp(-m*17.)+vec3(.52,.70,1.35)*pow(arm,2.1)*exp(-m*5.6)*(.25+1.25*dust);
    whirl+=vec3(1.2,.38,.56)*pow(arm,5.)*exp(-m*6.)*smoothstep(.62,.80,dust);
    c+=whirl*(1.+.7*uFeed);
    c+=vec3(.92,1.,1.2)*(speck(q*17.,.30,w*17.)+.8*speck(q*31.+7.,.34,w*31.)+.5*speck(q*58.+3.,.4,w*58.));
    // The hole itself, then its disc. The far side is lifted over the top.
    c*=smoothstep(.072,.085,l);
    vec2 k=vec2(.955*h.x+.296*h.y,.955*h.y-.296*h.x);
    float f=length(vec2(k.x,k.y/.24));
    float disc=smoothstep(.098,.122,f)*(1.-smoothstep(.17,.31,f));
    disc*=1.-step(0.,k.y)*(1.-smoothstep(.074,.090,l));
    vec3 heat=mix(vec3(1.5,.40,.09),vec3(1.9,1.35,.80),exp(-max(0.,f-.1)*17.));
    float lap=atan(k.y/.24,k.x+.00001),line=mottle(vec2(f*58.,2.5))*.6+mottle(vec2(f*121.,9.5))*.4;
    disc*=.42+.95*line+.22*cos(lap*2.-uSpin*9.);
    c=mix(c,vec3(0.),clamp(disc,0.,1.)*.6);
    c+=heat*disc*(1.-2.2*k.x)*(1.+.8*uFeed);
    c+=vec3(1.8,.86,.32)*(exp(-abs(l-.087)*110.)+.45*exp(-abs(l-.112)*46.)*smoothstep(-.03,.05,k.y))*(1.+.6*uFeed);
    c+=vec3(.26,.42,.95)*pow(clamp(r/uRim,0.,1.),9.)*(.4+.5*uFeed);
    gl_FragColor=vec4(film(c),cover);`+END;

// Small planets that went round inside the bud, and later go round the tree.
// — Claude Opus 5.6
const planetVertex=/* glsl */`
  attribute float aTag;
  uniform vec4 uOrbs[3];
  varying vec3 vN,vAt;varying float vTag;
  void main(){
    vec4 o=uOrbs[int(aTag+.5)];
    vN=normal;vAt=o.xyz+position*o.w;vTag=aTag;
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;
const planetFragment=AIR+/* glsl */`
  varying vec3 vN,vAt;varying float vTag;
  void main(){
    vec3 n=normalize(vN),v=normalize(cameraPosition-vAt);
    float spin=uTime*.12,c0=cos(spin),s0=sin(spin);
    vec3 q=vec3(c0*n.x+s0*n.z,n.y,c0*n.z-s0*n.x),c;
    float sun=max(0.,dot(n,normalize(vec3(.62,.38,.68)))+.06);
    if(vTag<.5){
      float land=smoothstep(.50,.56,.6*mottle3(q*2.3+4.)+.4*mottle3(q*5.7));
      c=mix(vec3(.03,.20,.52),mix(vec3(.13,.34,.12),vec3(.48,.38,.20),mottle3(q*4.)),land);
      c=mix(c,vec3(.95,.97,1.),smoothstep(.50,.66,.55*mottle3(q*vec3(3.,6.,3.)+uTime*.05)+.45*mottle3(q*vec3(7.,13.,7.))));
      c=c*(.05+1.25*sun)+vec3(.20,.50,1.1)*pow(clamp(1.-dot(n,v),0.,1.),3.)*(.1+sun);
    }else if(vTag<1.5){
      float belt=mottle(vec2(n.y*9.+.5*mottle3(q*3.),3.));
      c=mix(vec3(.46,.25,.14),vec3(1.,.84,.58),belt)*(.05+1.2*sun);
    }else{
      c=mix(vec3(.38,.12,.09),vec3(.86,.42,.25),mottle3(q*3.6)*.6+mottle3(q*9.)*.4)*(.05+1.2*sun);
      c=mix(c,vec3(.95)*sun,smoothstep(.80,.88,abs(n.y)));
    }
    gl_FragColor=vec4(film(c),1.);`+END;
const hoopFragment=AIR+/* glsl */`
  varying vec3 vAt,vHoop;
  void main(){
    float r=length(vHoop.xy);
    float a=smoothstep(1.30,1.36,r)*(1.-smoothstep(2.16,2.22,r))*(.45+.55*mottle(vec2(r*19.,2.)));
    a*=1.-.85*smoothstep(1.80,1.83,r)*(1.-smoothstep(1.88,1.91,r));
    vec3 c=mix(vec3(.62,.46,.34),vec3(1.05,.92,.74),mottle(vec2(r*31.,7.)));
    gl_FragColor=vec4(film(c),a);`+END;
const hoopVertex=/* glsl */`
  varying vec3 vAt,vHoop;
  void main(){vHoop=position;vec4 p=modelMatrix*vec4(position,1.);vAt=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;

// ---- Things in the air ----
// Petals leave the crown, circle in, and are drawn through the ring and away
// into the sky behind it. — Claude Opus 5.6
const petalVertex=AIR+TURN+/* glsl */`
  attribute vec4 aSeed;attribute float aRank;
  uniform float uStream;
  varying vec3 vInk,vAt;
  void main(){
    float t=fract(aSeed.x+uTime*.040*(.7+.6*aSeed.y));
    vec3 from=vec3(mix(-3.6,2.8,aSeed.z),1.5+1.1*aSeed.y,.4+1.8*aSeed.w)-vec3(-.8,.2,0.);
    float inward=smoothstep(0.,.74,t),away=max(0.,(t-.72)/.28);
    float start=atan(from.y,from.x),turn=start+(aSeed.w>.5?1.:-1.)*4.2*inward*inward;
    float out_=mix(length(from.xy),.08+.42*aSeed.w,inward);
    vec3 p=vec3(cos(turn)*out_,sin(turn)*out_*(1.+.1*sin(t*30.)),mix(from.z,.03,inward)-away*away*9.);
    p+=vec3(-.8,.2,0.);
    p.y=max(p.y,-1.15+.2*aSeed.w);
    float shown=step(aRank,uStream)*smoothstep(0.,.06,t)*(1.-smoothstep(.93,1.,t));
    vec3 q=vec3(position.x,position.y-.5,position.z)*(.050+.035*aSeed.y)*shown;
    float a=uTime*(.8+aSeed.z)+aSeed.w*40.;
    q=swivel(q,a,a*1.3);
    vec3 n=swivel(vec3(0.,0.,1.),a,a*1.3);
    vAt=p+q;
    vec3 d=normalize(vAt-cameraPosition);
    vInk=mix(vec3(.96,.66,.76),vec3(.90,.93,1.),aSeed.z)*(skylight(vec3(0.,abs(n.y),0.))*.75+dawnlight(vec3(0.,.3,-1.))*.35+skyTint(vec3(d.x,.05,d.z))*.4);
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;

// Every tree lets go of its seeds. They rise amber and arrive white, and each
// one stays where it stops, as a star. — Claude Opus 5.6
const seedVertex=/* glsl */`
  attribute vec3 aFrom,aGoal;attribute vec4 aWhen;
  uniform float uLift,uShape,uSpan,uTime;
  varying vec2 vP;varying vec3 vInk;
  void main(){
    float t=clamp((uLift-aWhen.x)/aWhen.y,0.,1.),k=t*t*(3.-2.*t);
    vec3 p=mix(aFrom,aGoal,k*k);
    p.y+=sin(3.1416*k)*(1.4+aWhen.w);
    p.x+=sin(t*7.+aWhen.w*20.)*.35*sin(3.1416*t);
    float landed=(t-.96)*26.,shown=smoothstep(0.,.03,t)*(1.+.8*exp(-landed*landed));
    float size=mix(.024,.013+.012*aWhen.z,k)*shown;
    vP=position.xy;
    vInk=mix(vec3(1.7,.86,.28),mix(vec3(.75,.88,1.35),vec3(1.2,1.05,.9),aWhen.w),smoothstep(.35,.95,k))*(.75+.6*aWhen.z)*(.88+.12*sin(uTime*.7+aWhen.w*60.));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    gl_Position.xy+=position.xy*size/uSpan*vec2(1./uShape,1.)*gl_Position.w;
  }`;
const seedFragment=AIR+/* glsl */`
  varying vec2 vP;varying vec3 vInk;
  void main(){
    float r=dot(vP,vP);if(r>1.)discard;
    gl_FragColor=vec4(film(vInk*(1.6*exp(-r*22.)+.35*exp(-r*5.)*(1.-r))),1.);`+END;

// Splinters, splashes, sparks and rain share one pool. — Claude Opus 5.6
const bitVertex=AIR+TURN+/* glsl */`
  attribute vec4 aSpot,aFly,aHue;attribute float aSeed;
  varying vec3 vInk,vAt;
  void main(){
    float kind=aFly.w,speed=length(aFly.xyz);
    vec3 p=position,n=normal;
    if(kind<.5){
      p*=vec3(.42,1.25,.14);
      float a=uTime*(4.+5.*aSeed)+aSeed*50.;
      p=swivel(p,a,a*.7);n=swivel(n,a,a*.7);
    }else{
      vec3 d=speed>.01?aFly.xyz/speed:vec3(0.,1.,0.);
      vec3 s=normalize(cross(d,vec3(0.,0.,1.))+vec3(.0003,0.,0.)),u=cross(s,d);
      float reach=kind>2.5?1.+speed*1.5:1.+min(1.6,speed*.35);
      n=normalize(position);
      p=s*p.x+u*p.z+d*p.y*reach;n=s*n.x+u*n.z+d*n.y;
    }
    vAt=aSpot.xyz+p*aSpot.w;
    vec3 light=skylight(n)+dawnlight(n)+vec3(.25)*max(0.,dot(n,normalize(vec3(-.4,.7,.6))));
    vInk=aHue.rgb*(light*.8+aHue.a);
    if(kind<.5)vInk+=skyTint(reflect(normalize(vAt-cameraPosition),n))*.55;
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;

const steamVertex=/* glsl */`
  attribute vec4 aSpot;attribute vec2 aFade;
  varying vec2 vP;varying vec2 vFade;varying vec3 vAt;
  void main(){
    vP=position.xy;vFade=aFade;vAt=aSpot.xyz;
    vec4 m=viewMatrix*vec4(aSpot.xyz,1.);m.xy+=position.xy*aSpot.w*vec2(1.25,.9);
    gl_Position=projectionMatrix*m;
  }`;
const steamFragment=AIR+/* glsl */`
  varying vec2 vP;varying vec2 vFade;varying vec3 vAt;
  void main(){
    float r=length(vP);
    vec2 q=vP*1.7+vFade.y*9.+vec2(0.,-uTime*.16);
    float n=billow(q),m=billow(q+vec2(-.16,.24));
    float a=clamp((1.-r)*1.7-(.95-n)*1.15,0.,1.)*vFade.x;
    if(a<.004)discard;
    vec3 c=mix(vec3(.34,.44,.78),vec3(.92,.80,.80),uDay)*(.62+1.7*clamp(n-m+.12,0.,.5)+.25*vP.y);
    c+=skyTint(vec3(0.,.02,-1.))*.35;
    gl_FragColor=vec4(film(c),a*.62);`+END;

const mothVertex=AIR+/* glsl */`
  attribute vec4 aSpot,aWay;
  varying vec3 vInk,vAt;
  void main(){
    float f=.35+.95*sin(aWay.y),side=sign(position.x),l=abs(position.x);
    vec3 p=vec3(side*l*cos(f),l*sin(f),position.z*(1.-.25*l*abs(f)));
    vec3 n=vec3(-side*sin(f),cos(f),0.);
    float c=cos(aWay.z),s=sin(aWay.z);p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);
    c=cos(aWay.x);s=sin(aWay.x);p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);n=vec3(c*n.x,n.y,-s*n.x);
    vAt=aSpot.xyz+p*aSpot.w;
    vec3 ink=mix(vec3(.90,.95,1.05),mix(vec3(.60,.72,1.),vec3(1.,.72,.78),aWay.w),smoothstep(.35,1.,l));
    vInk=ink*(skylight(vec3(0.,abs(n.y),0.))*1.1+dawnlight(vec3(0.,.4,-1.))*.4+.14);
    gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
  }`;

export function create({scene,random,zonePlay=true}){
  const dice=(a=0,b=1)=>a+(b-a)*random();
  scene.background=new T.Color(0x1c2c5c);

  // ---- One set of dials, shared by every material ----
  const dial={
    uTime:uniform(0),uDay:uniform(0),uSpace:uniform(0),uSun:uniform(new T.Vector3(.1625,-.05,-1).normalize()),
    uLamp:uniform(new Float32Array(80)),uLampInk:uniform(new Float32Array(60)),
    uWaves:uniform(new Float32Array(32)),uPalm:uniform(new T.Vector3(0,-90,0)),
    uSap:uniform(new T.Vector4(9,9,9,9)),uHand:uniform(new T.Vector3(0,0,0)),uGust:uniform(0),
    uBloom:uniform(0),uAll:uniform(0),uOpen:uniform(0),uRim:uniform(0),uFeed:uniform(0),uShiver:uniform(0),
    uSpin:uniform(0),uGrow:uniform(0),uStream:uniform(0),uLift:uniform(0),uShape:uniform(1.8),uSpan:uniform(2),
    uMore:uniform(new Float32Array(76)),uLow:uniform(new Float32Array(72)),uHigh:uniform(new Float32Array(72)),
    uOrbs:uniform(new Float32Array(12)),uField:uniform(null)
  };
  const paint=(vertexShader,fragmentShader,own={},options={})=>
    new T.ShaderMaterial({uniforms:{...dial,...own},vertexShader,fragmentShader,...options});
  // Everything here is moved by its shader, so three.js cannot know its true
  // bounds. Never let it cull. — Claude Opus 5.6
  const show=(geometry,material,order=0)=>{
    const mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;mesh.renderOrder=order;scene.add(mesh);
    return mesh;
  };
  const both={side:T.DoubleSide};
  const sheer={transparent:true,depthWrite:false};
  // Blended, yet drawn in order with the solid things. — Claude Opus 5.6
  const inlay={blending:T.CustomBlending,depthWrite:false};

  // ---- Ground values ----
  const cells=NX*NZ;
  let heat=new Float32Array(cells),wet=new Float32Array(cells),lume=new Float32Array(cells),life=new Float32Array(cells);
  let heat2=new Float32Array(cells),wet2=new Float32Array(cells),lume2=new Float32Array(cells),life2=new Float32Array(cells);
  const rest=new Float32Array(cells),home=new Float32Array(cells),level=new Float32Array(cells),pond=new Uint8Array(cells);
  const cellX=i=>X0+(i+.5)*SX/NX,cellZ=j=>Z0+(j+.5)*SZ/NZ;
  const field=new T.DataTexture(new Uint8Array(cells*4),NX,NZ,T.RGBAFormat);
  field.minFilter=field.magFilter=T.LinearFilter;
  dial.uField.value=field;
  for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){
    const c=j*NX+i,x=cellX(i),z=cellZ(j),h=heightAt(x,z);
    level[c]=h;pond[c]=z<.95&&h<WATER?1:0;
    rest[c]=wet[c]=pond[c]?.8:.17+.16*(1-ease(0,.22,h-WATER))+.06*rough(x*2,z*2);
    home[c]=life[c]=pond[c]?.2:.27+.16*rough(x*1.7+3,z*1.7);
    lume[c]=.05;
  }
  function uploadField(){
    const data=field.image.data;
    for(let c=0;c<cells;c++){
      data[4*c]=clamp(heat[c]*.4+.502)*255;data[4*c+1]=clamp(wet[c])*255;
      data[4*c+2]=clamp(lume[c])*255;data[4*c+3]=clamp(life[c])*255;
    }
    field.needsUpdate=true;
  }
  uploadField();

  // ---- Sky, water and land ----
  const dome=show(new T.SphereGeometry(50,40,28),paint(domeVertex,domeFragment,{},{side:T.BackSide,depthWrite:false,depthTest:false}),-30);
  const sheet=new T.PlaneGeometry(130,49.9);sheet.rotateX(-Math.PI/2);
  show(sheet,paint(waterVertex,waterFragment),-29).position.set(0,WATER,.98-24.95);
  const far=workshop();distantTree(far,dice);
  // The first two stand in line with the ring, so that through it you see
  // another ring, and another through that. The third waits for the sun. — Claude Opus 5.6
  const avenue=[[-1.78,-11,1.32,.1],[-3.25,-27,1.6,-.1],[6.83,-34,2,.06],[6.9,-12.5,1.2,.4],[-9.6,-14,1.4,-.35],[-14,-24,1.75,.2],
    [12.4,-22,1.6,-.3],[-7.4,-34,1.8,.3],[18,-37,2.1,.2],[-21,-38,2.2,-.2],[13.4,-42,2,.3],[1.2,-41,1.8,0],[-13.5,-43,2,.1]];
  const spots=new Float32Array(avenue.length*4),yaws=new Float32Array(avenue.length);
  avenue.forEach(([x,z,s,a],i)=>{spots.set([x,WATER-.03,z,s],4*i);yaws[i]=a;});
  const farShape=far.finish(),place=[['aPlace',spots,4],['aYaw',yaws,1]];
  const hills=ranges(),still=[['aPlace',new Float32Array([0,0,0,1]),4],['aYaw',new Float32Array(1),1]];
  const mirrored={...inlay,side:T.DoubleSide,depthTest:false};
  show(many(hills,1,still),paint(farVertex,farFragment,{uFlip:uniform(1)},mirrored),-28);
  show(many(farShape,9,place),paint(farVertex,farFragment,{uFlip:uniform(1)},mirrored),-27);
  show(many(hills,1,still),paint(farVertex,farFragment,{uFlip:uniform(0)},both),-26);
  show(many(farShape,avenue.length,place),paint(farVertex,farFragment,{uFlip:uniform(0)}),-25);
  show(meadow(),paint(landVertex,landFragment),-20);

  // ---- The tree ----
  const tree=growTree(dice);
  show(tree.geometry,paint(barkVertex,barkFragment),-14);
  function dress(count,size,flowers){
    const base=new Float32Array(count*4),pose=new Float32Array(count*4);
    for(let i=0;i<count;i++){
      const [x,y,z,order,bulk]=tree.sprigs[Math.floor(dice(0,tree.sprigs.length-.001))],r=flowers?.09:.13*bulk;
      base.set([x+dice(-r,r)*1.4,y+dice(-r,r),z+dice(-r,r)*1.2,size*dice(.75,1.3)*(flowers?1:.7+.35*bulk)],4*i);
      pose.set(flowers?[dice(-.9,.9),dice(-.8,.5),random(),order]:[dice(0,TAU),dice(1.1,2.7),random(),order],4*i);
    }
    return [['aBase',base,4],['aPose',pose,4]];
  }
  show(many(leafShape(),1750,dress(1750,.15,false)),paint(leafVertex,plantFragment,{uFlower:uniform(0)},both),-13);
  show(many(blossomShape(),900,dress(900,.062,true)),paint(leafVertex,plantFragment,{uFlower:uniform(1)},both),-13);

  // ---- Plants that answer the ground ----
  // Scatter a few numbers per plant over wherever it is allowed to stand. — Claude Opus 5.6
  function sow(count,spot,own){
    const base=new Float32Array(count*4),extra=new Float32Array(count*4);
    for(let i=0,tries=0;i<count&&tries<count*30;tries++){
      const p=spot();
      if(!p)continue;
      base.set(p,4*i);extra.set(own(p),4*i);i++;
    }
    return [base,extra];
  }
  const onLand=(x,z,tall)=>{const h=heightAt(x,z);return z<1.02&&h<WATER+.02?null:[x,h-.015,z,tall];};
  const grass=sow(4700,()=>{
    const z=random()<.86?1.9-5.4*Math.pow(random(),1.1):dice(1.7,3.5),x=dice(-1,1)*4.8*(8-z)/8;
    const shade=Math.hypot(x-HX,z)<.26;
    return shade?null:onLand(x,z,dice(.10,.20)*(z>1.3?1.15:1));
  },p=>[dice(0,TAU),dice(.15,.65),dice(.006,.011)*(8/(8-p[2]))**.3,random()]);
  show(many(bladeShape(),4700,[['aBase',grass[0],4],['aTwig',grass[1],4]]),paint(grassVertex,plantFragment,{},both),-18);
  // A few tall reeds stand close to us in the corners. — Claude Opus 5.6
  const reeds=sow(30,()=>{
    const z=dice(3.3,4.6),left=random()<.68,x=(left?-1:1)*dice(2.95,4.1)*(8-z)/8;
    return [x,heightAt(x,z)-.05,z,(-heightAt(x,z)-dice(1.02,1.5)*(8-z)/8)*1.02];
  },()=>[dice(0,TAU),dice(.1,.3),dice(.007,.012),random()]);
  show(many(ribbon(9),30,[['aBase',reeds[0],4],['aTwig',reeds[1],4]]),paint(grassVertex,plantFragment,{},both),-1);
  const flowers=sow(440,()=>onLand(dice(-3.9,2.2),dice(-2.2,1.5),dice(.10,.21)),()=>[dice(-1,1),dice(-.25,.25),dice(.034,.056),random()]);
  show(many(flowerShape(),440,[['aBase',flowers[0],4],['aTwig',flowers[1],4]]),paint(flowerVertex,plantFragment,{},both),-18);
  const kelp=sow(130,()=>{const x=dice(-3.7,3.6),z=dice(-1.9,.95);return [x,heightAt(x,z)-.02,z,dice(.55,1.2)];},
    ()=>[dice(0,TAU),0,dice(.022,.040),random()]);
  show(many(ribbon(13),130,[['aBase',kelp[0],4],['aTwig',kelp[1],4]]),paint(kelpVertex,plantFragment,{},both),-18);
  const prism=new T.CylinderGeometry(1,1,1,6).toNonIndexed();prism.translate(0,.5,0);prism.computeVertexNormals();
  const prisms=sow(190,()=>{const x=dice(-3.7,3.6),z=dice(-1.7,1.25);return [x,surfaceAt(x,z)-.03,z,dice(.12,.42)];},
    ()=>[dice(0,TAU),dice(-.45,.45),dice(-.3,.35),random()]);
  show(many(prism,190,[['aBase',prisms[0],4],['aPose',prisms[1],4]]),paint(prismVertex,prismFragment),-17);
  const seats=[[-3,.25],[-1.95,.7],[-.25,.72],[.5,.2],[1.45,.3],[2.35,.05],[-2.45,-.75],[.35,-1]];
  const seat=new Float32Array(320),lie=new Float32Array(320);
  seats.forEach(([x,z],k)=>{
    for(let i=0;i<10;i++){
      const at=4*(k*10+i),a=dice(0,TAU),r=dice(.12,.5),lx=x+Math.cos(a)*r,lz=clamp(z+Math.sin(a)*r*.7,-2,1.3);
      seat.set([x,surfaceAt(x,z)-.01,z,i*TAU/10+.3],at);lie.set([lx,heightAt(lx,lz)+.012,lz,random()],at);
    }
  });
  const block=new T.SphereGeometry(1,8,6),corner=block.attributes.position;
  for(let i=0;i<corner.count;i++){
    const round=v=>Math.sign(v)*Math.pow(Math.abs(v),.62);
    corner.setXYZ(i,round(corner.getX(i)),round(corner.getY(i)),round(corner.getZ(i)));
  }
  block.computeVertexNormals();
  show(many(block,80,[['aSeat',seat,4],['aLie',lie,4]]),paint(stoneVertex,stoneFragment),-17);

  // ---- Fruit ----
  const kit=workshop();furnish(kit,dice);
  const minis=kit.finish();
  // Hung fruits and planted worlds use the same mesh with different places. — Claude Opus 5.6
  const hungPose=new Float32Array(76),hungTurn=new Float32Array(76),soilPose=new Float32Array(76),soilTurn=new Float32Array(76);
  const hung={uPose:uniform(hungPose),uTurn:uniform(hungTurn)};
  show(minis,paint(miniVertex,miniFragment,{uPose:uniform(soilPose),uTurn:uniform(soilTurn),uCap:uniform(0),uInside:uniform(0)},both),-12);
  show(minis,paint(miniVertex,miniFragment,{...hung,uCap:uniform(1),uInside:uniform(1)},both),1);
  const tags=new Float32Array(COUNT).map((_,i)=>i),card=()=>many(new T.PlaneGeometry(2,2),COUNT,[['aTag',tags,1]]);
  show(card(),paint(glassVertex,backFragment,{...hung,uPush:uniform(-.92)}),0);
  show(card(),paint(glassVertex,glassFragment,{...hung,uPush:uniform(.95)},sheer),4);
  const more=dial.uMore.value,tint=new T.Color(),tints=[];
  WORLDS.forEach((w,i)=>{
    tint.set(w.low);dial.uLow.value.set([tint.r,tint.g,tint.b,w.sharp||0],4*i);
    tint.set(w.high);dial.uHigh.value.set([tint.r,tint.g,tint.b,1],4*i);
    tint.set(w.tint);dial.uLampInk.value.set([tint.r,tint.g,tint.b],3*i);tints.push([tint.r,tint.g,tint.b]);
  });
  dial.uLampInk.value.set([.45,.62,1.2],54);dial.uLampInk.value.set([.62,.74,1.05],57);
  const vine=new T.CylinderGeometry(1,1,1,5,10,true);vine.translate(0,.5,0);
  const stalkFrom=new Float32Array(76),stalkTo=new Float32Array(76);
  const stalks=many(vine,19,[['aFrom',stalkFrom,4],['aTo',stalkTo,4]],true);
  show(stalks,paint(stalkVertex,plantFragment),0);

  // ---- The bud and its sky ----
  const petals=12,rows=9,across=4,budBin={position:[],normal:[],index:[]},petalOf=[];
  for(let i=0;i<petals;i++){
    const b=budBin.position.length/3;
    for(let r=0;r<=rows;r++)for(let s=0;s<=across;s++){
      budBin.position.push(mix(-1,1,s/across),r/rows,0);budBin.normal.push(0,0,1);
      petalOf.push(i*TAU/petals,i%2,lattice(i,3));
      if(r<rows&&s<across){const a=b+r*(across+1)+s,c=a+across+1;budBin.index.push(a,a+1,c,a+1,c+1,c);}
    }
  }
  const budShape=solid(budBin);budShape.setAttribute('aPetal',new T.Float32BufferAttribute(petalOf,3));
  show(new T.CircleGeometry(.9,40),paint(windowVertex,windowFragment,{},inlay),-5).position.set(HX,HY,-.02);
  show(budShape,paint(budVertex,budFragment,{},both),2);
  show(many(new T.SphereGeometry(1,28,18),3,[['aTag',new Float32Array([0,1,2]),1]]),paint(planetVertex,planetFragment),2);
  const hoop=show(new T.RingGeometry(1.28,2.24,64,1),paint(hoopVertex,hoopFragment,{},{...sheer,side:T.DoubleSide}),3);

  // ---- Petals, seeds, splinters, steam and moths ----
  const drift=new Float32Array(460*4),rank=new Float32Array(460);
  for(let i=0;i<460;i++){drift.set([random(),random(),random(),random()],4*i);rank[i]=(i+.5)/460;}
  show(many(leafShape(),460,[['aSeed',drift,4],['aRank',rank,1]]),paint(petalVertex,plantFragment,{},both),2);
  const SEEDS=640,from=new Float32Array(SEEDS*3),goal=new Float32Array(SEEDS*3),when=new Float32Array(SEEDS*4);
  for(let i=0;i<SEEDS;i++){
    const near=i<170;
    if(near)from.set([dice(-3.4,2.8),random()<.3?-1.15:dice(1,1.9),dice(-.6,.5)],3*i);
    else{const [x,z,s]=avenue[i%avenue.length];from.set([x+dice(-2.1,2.1)*s,WATER+s*dice(1.6,3.1),z+dice(-.5,.5)],3*i);}
    const side=dice(-.95,.95),high=.045+.42*Math.pow(random(),1.25);
    goal.set([side*46,high*46,8-46],3*i);
    // Near trees first, then the ones behind, all the way to the horizon. — Claude Opus 5.6
    const back=near?0:-avenue[i%avenue.length][1]/43;
    when.set([.6+back*6.5+dice(0,3.2),dice(6,9.5),Math.pow(random(),3),random()],4*i);
  }
  show(many(new T.PlaneGeometry(2,2),SEEDS,[['aFrom',from,3],['aGoal',goal,3],['aWhen',when,4]]),
    paint(seedVertex,seedFragment,{},{...sheer,blending:T.AdditiveBlending}),3);
  const BITS=340,bitSpot=new Float32Array(BITS*4),bitFly=new Float32Array(BITS*4),bitHue=new Float32Array(BITS*4);
  const bitLife=new Float32Array(BITS),bitSize=new Float32Array(BITS);
  const bits=many(new T.OctahedronGeometry(1,0),BITS,[['aSpot',bitSpot,4],['aFly',bitFly,4],['aHue',bitHue,4]],true);
  bits.setAttribute('aSeed',new T.InstancedBufferAttribute(new Float32Array(BITS).map(()=>random()),1));
  show(bits,paint(bitVertex,plantFragment,{},both),2);
  const PUFFS=34,puffSpot=new Float32Array(PUFFS*4),puffFade=new Float32Array(PUFFS*2);
  const steam=many(new T.PlaneGeometry(2,2),PUFFS,[['aSpot',puffSpot,4],['aFade',puffFade,2]],true);
  show(steam,paint(steamVertex,steamFragment,{},sheer),5);
  const MOTHS=14,mothSpot=new Float32Array(MOTHS*4),mothWay=new Float32Array(MOTHS*4);
  const wings=many(mothShape(),MOTHS,[['aSpot',mothSpot,4],['aWay',mothWay,4]],true);
  show(wings,paint(mothVertex,plantFragment,{},both),2);

  // ---- What the place remembers ----
  const HEART=new T.Vector3(HX,HY,0);
  const fruits=WORLDS.map((w,i)=>{
    const path=tree.boughs[w.bough],a=new T.Vector3(),v=new T.Vector3();
    let best=9;
    for(let k=0;k<=90;k++){
      path.getPoint(k/90,v);
      const miss=Math.abs(v.x-w.x);
      if(miss<best){best=miss;a.copy(v);}
    }
    a.x=w.x;a.y-=.03;a.z+=w.y<-.5?.2:.05;
    return {i,a,reach:a.y-w.y,p:new T.Vector3(w.x,w.y,a.z),v:new T.Vector3(),tip:new T.Vector3(),tipV:new T.Vector3(),
      state:HANG,size:1,strain:0,over:0,ring:0,wake:0,clock:dice(0,30),roll:0,chosen:false,gone:0,flash:0};
  });
  const planted=WORLDS.map(()=>({live:false,x:0,y:0,z:0,age:0,wake:0,clock:dice(0,30),turn:0}));
  const spills=Array.from({length:12},()=>({live:false,x:0,z:0,age:0,nature:WORLDS[0].nature,strength:1,wide:1,seed:0}));
  const airs=Array.from({length:8},()=>({live:false,x:0,y:0,r:0,power:0,owner:null}));
  const puffs=Array.from({length:PUFFS},()=>({live:false,x:0,y:0,z:0,age:0,seed:0,load:0,drip:0,size:0}));
  const moths=Array.from({length:MOTHS},(_,i)=>({p:new T.Vector3(dice(-3,3),dice(-.8,1.2),dice(.2,.8)),v:new T.Vector3(),
    goal:new T.Vector3(dice(-2,2),dice(-.5,1),.5),wait:dice(0,4),beat:dice(0,6),tone:random(),i}));
  const seen=new Uint8Array(COUNT),waves=dial.uWaves.value,sap=dial.uSap.value,lamps=dial.uLamp.value,orbs=dial.uOrbs.value;
  const seedHome=new T.Vector3(HX+.06,heightAt(HX+.06,.34)+.085,.34),seedStar=new T.Vector3(12.75,2.4,-26);
  const ray=new T.Vector3(),hand=new T.Vector3(),swing=new T.Vector3(),lastAim=new T.Vector3(),held=new T.Vector3(),beam=new T.Vector3(),work=new T.Vector3();
  const tale={variety:0,repeats:0,open:0,opening:false,wait:0,fuel:0,finale:false,ebb:0,day:0,all:0,feed:0,bloom:0,space:0,lift:0,wide:0,quiet:0,shiver:0,seedPulse:0,fallIn:3.2,shown:false};
  let grip=null,pressAge=0,first=true,touched=false,nextWave=0,nextBit=0,nextSap=0,tick=0,bank=0,clock=0,hoverRipple=0;

  function ripple(x,z,power){
    waves.set([x,z,clock,power],4*nextWave);nextWave=(nextWave+1)%8;
  }
  // Sound would do this job elsewhere. Here a struck fruit rings in its glass,
  // and the ring crosses the tree and sets its neighbours swinging. — Claude Opus 5.6
  function airwave(x,y,power,owner=null){
    const a=airs.find(v=>!v.live)||airs[0];
    a.live=true;a.x=x;a.y=y;a.r=0;a.power=power;a.owner=owner;
  }
  function sapPulse(){sap.setComponent(nextSap,-.05);nextSap=(nextSap+1)%4;}
  function toss(kind,x,y,z,vx,vy,vz,size,r,g,b,shine,span){
    const i=nextBit,a=4*i;nextBit=(nextBit+1)%BITS;
    bitSpot[a]=x;bitSpot[a+1]=y;bitSpot[a+2]=z;bitSpot[a+3]=size;
    bitFly[a]=vx;bitFly[a+1]=vy;bitFly[a+2]=vz;bitFly[a+3]=kind;
    bitHue[a]=r;bitHue[a+1]=g;bitHue[a+2]=b;bitHue[a+3]=shine;
    bitLife[i]=span;bitSize[i]=size;
  }
  function spill(x,z,nature,strength=1,wide=1){
    let s=spills[0];
    for(const v of spills)if(s.live&&(!v.live||v.age>s.age))s=v;
    s.live=true;s.x=x;s.z=z;s.age=0;s.nature=nature;s.strength=strength;s.wide=wide;s.seed=dice(0,50);
  }
  function leafFall(x,y,z,count){
    for(let i=0;i<count;i++)toss(0,x+dice(-.16,.16),y+dice(-.1,.1),z+dice(0,.2),dice(-.7,.7),dice(-.2,.9),dice(-.2,.6),dice(.028,.05),.12,.27,.16,.1,dice(1.2,2.2));
  }

  // A fruit's little world does not vanish. It takes root where it broke, in
  // the nearest clear space, and stays there for the visit. — Claude Opus 5.6
  function plant(i,x,z){
    const s=planted[i];
    if(graft&&(graft.from===i||graft.to===i||graft.picked===i))graft.clear();
    let px=x,pz=z,best=-9;
    for(let k=0;k<11;k++){
      const a=k*2.4,r=k?.18+.055*k:0,tx=clamp(x+Math.cos(a)*r,-3.6,3.4),tz=clamp(z+Math.sin(a)*r*.7,-1.5,1);
      let room=.68;
      for(const o of planted)if(o!==s&&o.live)room=Math.min(room,Math.hypot(o.x-tx,(o.z-tz)*1.4));
      const score=room-r*.4;
      if(score>best){best=score;px=tx;pz=tz;}
    }
    s.live=true;s.x=px;s.z=pz;s.age=0;s.wake=1;s.turn=dice(-.35,.35);
    s.y=surfaceAt(px,pz)+.17+(WORLDS[i].hover||0)*.3;
  }

  // Dropping, throwing and knocking down all count alike, and even throwing
  // the same few fruits again and again still gets there. — Claude Opus 5.6
  function credit(f){
    if(!f.chosen)return;
    if(seen[f.i])tale.repeats++;else{seen[f.i]=1;tale.variety++;}
    if(tale.opening)tale.fuel+=.22;
    sapPulse();
  }
  function burst(f){
    const x=clamp(f.p.x,-3.8,3.7),z=clamp(f.p.z,-2.6,1.4),y=surfaceAt(x,z),c=tints[f.i],speed=f.v.length();
    f.state=GONE;f.gone=0;f.size=0;f.flash=1;
    for(let i=0;i<18;i++){
      const a=dice(0,TAU),r=dice(.5,1.9);
      toss(0,x+Math.cos(a)*.1,y+.08+dice(0,.2),z+Math.sin(a)*.08,Math.cos(a)*r+f.v.x*.2,dice(.8,2.4)+speed*.08,Math.sin(a)*r*.7,dice(.02,.055),.62,.76,.95,.35,dice(1.6,3.6));
    }
    for(let i=0;i<26;i++){
      const a=dice(0,TAU),r=dice(.2,1.5);
      toss(1,x,y+.12,z,Math.cos(a)*r+f.v.x*.25,dice(1,3.1),Math.sin(a)*r*.7,dice(.012,.034),c[0],c[1],c[2],.75,1.8);
    }
    spill(x,z,WORLDS[f.i].nature);plant(f.i,x,z);
    ripple(x,z,1);airwave(x,y,.8);credit(f);
    if(f===grip)grip=null;
  }
  // Once the bud is open its black hole has a real pull. A fruit let go near
  // the ring falls in instead of down. — Claude Opus 5.6
  function swallow(f){
    const c=tints[f.i];
    for(let i=0;i<20;i++){
      const a=dice(0,TAU);
      toss(2,HX+Math.cos(a)*.3,HY+Math.sin(a)*.3,.1,-Math.sin(a)*1.6,Math.cos(a)*1.6,dice(.1,.6),dice(.012,.026),c[0],c[1],c[2],1.6,1.3);
    }
    f.state=GONE;f.gone=0;f.size=0;if(f.chosen)tale.fuel+=.14;airwave(HX,HY,1);credit(f);
  }
  function snap(f){
    f.state=f===grip?LOOSE:FREE;f.strain=0;f.over=0;
    f.tipV.set((f.a.x-f.p.x)*3,3.2,0);
    leafFall(f.a.x,f.a.y,f.a.z,6);airwave(f.a.x,f.a.y,.55,f);
    f.ring=Math.max(f.ring,.5);
  }
  function chime(f,power){
    f.ring=Math.min(1.2,f.ring+power);f.wake=1;f.v.y+=.35*power;f.v.x+=dice(-.4,.4)*power;
    airwave(f.p.x,f.p.y,power,f);
  }
  const hanging=f=>f.state===HANG&&f.size>.7;

  // Several small steps a frame. Every spring here is far inside the limit at
  // which it could run away, even at the longest frame. — Claude Opus 5.6
  function stepFruits(h){
    for(const f of fruits){
      const p=f.p,v=f.v;
      if(f.state>HELD){
        f.tipV.x+=((f.a.x-f.tip.x)*46-f.tipV.x*3)*h;
        f.tipV.y+=((f.a.y-.4*f.reach-f.tip.y)*46-f.tipV.y*3)*h;
        f.tipV.z+=((f.a.z-f.tip.z)*46-f.tipV.z*3)*h;
        f.tip.addScaledVector(f.tipV,h);
      }
      if(f.state===GONE)continue;
      let ax=-v.x*.5,ay=-v.y*.5,az=-v.z*.8;
      if(f.state<=HELD){
        const dx=p.x-f.a.x,dy=p.y-f.a.y,dz=p.z-f.a.z,len=Math.max(.02,Math.hypot(dx,dy,dz));
        const over=len-f.reach*(.4+.6*f.size);
        const pull=(over>0?150:45)*over/len+2.4*(v.x*dx+v.y*dy+v.z*dz)/(len*len);
        ax-=dx*pull;ay-=dy*pull+4.6;az-=dz*(pull+1.5);
        f.over=Math.max(0,over);
        if(f.state===HELD){
          f.strain+=h*(.55+6*f.over);
          if(f.strain>1||over>.32)snap(f);
        }else f.strain=Math.max(0,f.strain-h*.03);
      }else if(f.state===FREE){
        ay-=5;
        if(Math.abs(p.x)>3.6)ax-=Math.sign(p.x)*14*(Math.abs(p.x)-3.6);
        if(p.y>2.6)ay-=6*(p.y-2.6);
        const dx=HX-p.x,dy=HY-p.y,q=Math.max(.02,Math.hypot(dx,dy));
        if(tale.open>.6&&q<1.3&&Math.abs(p.z)<1.3){
          const g=19*(1-q/1.3)/q;
          ax+=dx*g-dy/q*3;ay+=dy*g+dx/q*3;az-=p.z*8;
          if(q<.34){swallow(f);continue;}
        }
      }
      if(f===grip){
        const k=f.state===LOOSE?230:120,c=f.state===LOOSE?29:15;
        ax+=(held.x-p.x)*k-v.x*c;ay+=(held.y-p.y)*k-v.y*c;az+=(held.z-p.z)*k-v.z*c;
      }
      v.x+=ax*h;v.y+=ay*h;v.z+=az*h;v.clampLength(0,11);
      p.addScaledVector(v,h);
      if(f.state>=LOOSE)for(const g of fruits)if(g!==f&&g.state===HANG&&g.size>.4)knock(f,g);
      if(f.state===FREE&&p.y<-.4&&p.y-SIZE*.92<surfaceAt(p.x,p.z))burst(f);
    }
  }
  function knock(f,g){
    const x=g.p.x-f.p.x,y=g.p.y-f.p.y,z=g.p.z-f.p.z,d=Math.hypot(x,y,z),touch=SIZE*(f.size+g.size)*.96;
    if(d>=touch||d<.0001)return;
    const nx=x/d,ny=y/d,nz=z/d,gap=touch-d,closing=(f.v.x-g.v.x)*nx+(f.v.y-g.v.y)*ny+(f.v.z-g.v.z)*nz;
    g.p.x+=nx*gap*.6;g.p.y+=ny*gap*.6;g.p.z+=nz*gap*.6;
    f.p.x-=nx*gap*.4;f.p.y-=ny*gap*.4;f.p.z-=nz*gap*.4;
    if(closing<=0)return;
    const j=closing*.85;
    g.v.x+=nx*j;g.v.y+=ny*j;g.v.z+=nz*j;
    f.v.x-=nx*j*.8;f.v.y-=ny*j*.8;f.v.z-=nz*j*.8;
    if(closing>.5){g.ring=Math.min(1.2,g.ring+closing*.25);f.ring=Math.min(1.2,f.ring+closing*.2);g.wake=1;}
    // A good hard throw can bring others down with it. — Claude Opus 5.6
    if(f.state===FREE&&closing>3.2&&g.size>.9){g.chosen=f.chosen;snap(g);}
  }

  // ---- The ground ----
  const blend=(list,c,want,rate)=>{
    if(want>0){if(list[c]<want)list[c]+=(Math.min(1.1,want)-list[c])*Math.min(.6,rate*(.4+.6*want));}
    else if(want<0)list[c]-=list[c]*Math.min(.6,rate*-want);
  };
  function pour(s,d){
    s.age+=d;
    if(s.age>3){s.live=false;return;}
    const front=(.24+.70*(1-Math.exp(-s.age*1.5)))*s.wide,rate=(1-ease(1.7,3,s.age))*d*3.4*s.strength;
    const [warm,rain,glow_,grow]=s.nature;
    const i0=Math.max(0,Math.floor((s.x-front*1.3-X0)/SX*NX)),i1=Math.min(NX-1,Math.ceil((s.x+front*1.3-X0)/SX*NX));
    const j0=Math.max(0,Math.floor((s.z-front*1.3-Z0)/SZ*NZ)),j1=Math.min(NZ-1,Math.ceil((s.z+front*1.3-Z0)/SZ*NZ));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=cellX(i),z=cellZ(j),r=Math.hypot(x-s.x,z-s.z),edge=front*(.72+.56*rough(x*3.2+s.seed,z*3.2));
      if(r>edge)continue;
      const c=j*NX+i,g=rate*(1-.55*r/edge);
      if(warm)heat[c]+=(warm-heat[c])*Math.min(.6,g*Math.min(1,.35+Math.abs(warm)));
      blend(wet,c,rain,g);blend(lume,c,glow_,g);blend(life,c,grow,g);
    }
  }
  const lean=v=>1+clamp(v*24,-.9,.9);
  // Every rule here is about one or two of the four numbers. Heat runs downhill
  // and fades. Heat and water use each other up and make steam. Thawing gives
  // water. Life creeps into ground that is mild and damp. Nothing below knows
  // which fruit was dropped. — Claude Opus 5.6
  function stepGround(d){
    for(const s of spills)if(s.live)pour(s,d);
    let boil=0,bx=0,bz=0;
    const glowRest=.05+.10*tale.day;
    for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){
      const c=j*NX+i,l=i?c-1:c,r=i<NX-1?c+1:c,u=j?c-NX:c,b=j<NZ-1?c+NX:c;
      let H=heat[c],W=wet[c],L=lume[c],F=life[c];
      const y=level[c],before=H;
      H+=((heat[l]-H)*lean(level[l]-y)+(heat[r]-H)*lean(level[r]-y)+(heat[u]-H)*lean(level[u]-y)+(heat[b]-H)*lean(level[b]-y))*(H>0?.20:.07)*d;
      H-=H*d/(H>0?120:210);
      if(before<0&&H>before)W+=(H-before)*.6;
      W+=(wet[l]+wet[r]+wet[u]+wet[b]-4*W)*.08*d+(rest[c]-W)*d/(pond[c]?6:240);
      if(H>.08&&W>.07){
        const q=Math.min(H,W)*.26*d;
        H-=q*.8;W-=q;boil+=q;
        if(random()*boil<q){bx=cellX(i);bz=cellZ(j);}
      }
      L+=(lume[l]+lume[r]+lume[u]+lume[b]-4*L)*.03*d+(glowRest-L)*d/260;
      const harsh=Math.abs(H),mild=1-ease(.2,.45,harsh),drink=ease(.08,.24,W);
      const cap=clamp(home[c]+.55*(W-rest[c])+.35*(L-.05),.04,1);
      F+=mild*drink*((life[l]+life[r]+life[u]+life[b]-4*F)*.08*d+(cap>F?(cap-F)*.10*d:(cap-F)*d/320));
      if(H>.26)F-=F*1.5*d;else if(H<-.4)F-=F*.08*d;
      heat2[c]=clamp(H,-1.2,1.2);wet2[c]=clamp(W);lume2[c]=clamp(L);life2[c]=clamp(F);
    }
    let swap=heat;heat=heat2;heat2=swap;swap=wet;wet=wet2;wet2=swap;
    swap=lume;lume=lume2;lume2=swap;swap=life;life=life2;life2=swap;
    bank=Math.min(bank+boil,30);
    if(bank>5.5&&boil>0){bank-=5.5;rise(bx,bz);}
    for(let k=0;k<3;k++){
      const c=Math.floor(random()*cells*.999);
      if(heat[c]>.45)toss(2,cellX(c%NX),surfaceAt(cellX(c%NX),cellZ(Math.floor(c/NX)))+.03,cellZ(Math.floor(c/NX)),dice(-.2,.2),dice(.3,.9),0,dice(.007,.014),1.6,.45,.10,1.2,dice(.8,1.9));
    }
  }
  function rise(x,z){
    const q=puffs.find(v=>!v.live);
    if(!q)return;
    q.live=true;q.x=x;q.z=z;q.y=surfaceAt(x,z)+.08;q.age=0;q.seed=random();q.load=8;q.drip=0;q.size=dice(.8,1.2);
  }
  // Steam climbs, cools, and gives its water back somewhere downwind. — Claude Opus 5.6
  function stepSteam(dt){
    puffs.forEach((q,i)=>{
      let fade=0;
      if(q.live){
        q.age+=dt;
        q.y+=dt*.62*Math.exp(-q.age*.45);q.x+=dt*(.05+.07*Math.sin(q.seed*20+q.age*.5));
        if(q.age>2.7&&q.load>0){
          q.drip-=dt;
          if(q.drip<0){
            q.drip=.16;q.load--;
            toss(3,q.x+dice(-.24,.24),q.y-.08,q.z+dice(-.12,.16),.05,-1.2,0,.0105,.62,.80,1.05,.5,3);
          }
        }
        fade=ease(0,.7,q.age)*(1-ease(3.4,6.4,q.age));
        if(q.age>6.4)q.live=false;
      }
      puffSpot[4*i]=q.x;puffSpot[4*i+1]=q.y;puffSpot[4*i+2]=q.z;puffSpot[4*i+3]=q.live?q.size*(.16+.06*Math.min(5,q.age)):0;
      puffFade[2*i]=fade;puffFade[2*i+1]=q.seed;
    });
    steam.attributes.aSpot.needsUpdate=steam.attributes.aFade.needsUpdate=true;
  }
  function rainAt(x,z){
    const i=Math.floor((x-X0)/SX*NX),j=Math.floor((z-Z0)/SZ*NZ);
    if(i<1||j<1||i>NX-2||j>NZ-2)return;
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
      const c=(j+b)*NX+i+a,k=a||b?.45:1;
      wet[c]=Math.min(1,wet[c]+.16*k);life[c]=Math.min(1,life[c]+.17*k);heat[c]*=1-.12*k;
    }
    if(pond[j*NX+i]&&random()<.3)ripple(x,z,.16);
  }
  function stepBits(dt){
    for(let i=0;i<BITS;i++){
      if(bitLife[i]<=0)continue;
      const a=4*i,kind=bitFly[a+3],drag=kind===2?1.5:kind===3?.05:.5,fall=kind===2?-.3:kind===3?5:4.6;
      bitLife[i]-=dt;
      bitFly[a]-=bitFly[a]*drag*dt;bitFly[a+1]-=(fall+bitFly[a+1]*drag)*dt;bitFly[a+2]-=bitFly[a+2]*drag*dt;
      bitSpot[a]+=bitFly[a]*dt;bitSpot[a+1]+=bitFly[a+1]*dt;bitSpot[a+2]+=bitFly[a+2]*dt;
      if(kind!==2&&bitSpot[a+1]<-.8){
        const s=surfaceAt(bitSpot[a],bitSpot[a+2]);
        if(bitSpot[a+1]<s){
          if(kind===0){bitSpot[a+1]=s+.004;bitFly[a+1]=Math.abs(bitFly[a+1])*.26;bitFly[a]*=.5;bitFly[a+2]*=.5;}
          else{if(kind===3)rainAt(bitSpot[a],bitSpot[a+2]);bitLife[i]=0;}
        }
      }
      bitSpot[a+3]=bitLife[i]>0?bitSize[i]*Math.min(1,bitLife[i]*2.6):0;
    }
    bits.attributes.aSpot.needsUpdate=bits.attributes.aFly.needsUpdate=bits.attributes.aHue.needsUpdate=true;
  }

  // Pale moths live here. They go to whatever is awake or in flower, leave a
  // little life where they settle, and keep clear of a fast hand. — Claude Opus 5.6
  function stepMoths(dt,nearest,speed,aim){
    for(const m of moths){
      m.wait-=dt;
      if(m.wait<0){
        m.wait=dice(3,8);
        const pickOne=random(),o=planted[Math.floor(dice(0,COUNT-.001))],f=fruits[Math.floor(dice(0,COUNT-.001))];
        if(nearest&&pickOne<.4)m.goal.copy(nearest.p);
        else if(o.live&&pickOne<.8){m.goal.set(o.x,o.y+.3,o.z+.1);if(random()<.5)pollinate(o.x,o.z);}
        else if(f.state===HANG)m.goal.copy(f.p);
        else m.goal.set(dice(-3,2.4),dice(-.9,.9),dice(.2,.7));
        m.goal.x+=dice(-.3,.3);m.goal.y+=dice(-.1,.35);m.goal.z=Math.max(m.goal.z+dice(.1,.4),.1);
      }
      const near=m.v,s=clock*1.3+m.tone*40;
      near.x+=((m.goal.x+.22*Math.sin(s)-m.p.x)*2.2-near.x*1.6)*dt;
      near.y+=((m.goal.y+.14*Math.sin(s*1.7)-m.p.y)*2.2-near.y*1.6)*dt;
      near.z+=((m.goal.z+.12*Math.cos(s)-m.p.z)*2.2-near.z*1.6)*dt;
      const dx=m.p.x-aim.x,dy=m.p.y-aim.y,q=Math.hypot(dx,dy);
      if(q<.7&&speed>3){near.x+=dx/(q+.05)*9*dt;near.y+=dy/(q+.05)*9*dt;}
      near.clampLength(0,1.7);m.p.addScaledVector(near,dt);
      m.p.y=Math.max(m.p.y,surfaceAt(m.p.x,m.p.z)+.08);
      m.beat+=dt*(9+5*near.length());
      const a=4*m.i;
      mothSpot[a]=m.p.x;mothSpot[a+1]=m.p.y;mothSpot[a+2]=m.p.z;mothSpot[a+3]=.045+.022*m.tone;
      mothWay[a]=Math.atan2(near.x,near.z+.15);mothWay[a+1]=m.beat;mothWay[a+2]=clamp(-near.y*.7,-.9,.9)-.35;mothWay[a+3]=m.tone;
    }
    wings.attributes.aSpot.needsUpdate=wings.attributes.aWay.needsUpdate=true;
  }
  function pollinate(x,z){
    const i=clamp(Math.floor((x-X0)/SX*NX),0,NX-1),j=clamp(Math.floor((z-Z0)/SZ*NZ),0,NZ-1),c=j*NX+i;
    if(Math.abs(heat[c])<.2)life[c]=Math.min(1,life[c]+.12);
  }

  // How far a point is from the line of sight through the pointer. Judging in
  // depth like this lets a loosely aimed Wand still take what it points at.
  // — Claude Opus 5.6
  function missBy(p,eye){
    const x=p.x-eye.x,y=p.y-eye.y,z=p.z-eye.z,t=x*ray.x+y*ray.y+z*ray.z;
    return Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t));
  }
  const along=(eye,z,out)=>out.copy(ray).multiplyScalar((z-eye.z)/Math.min(ray.z,-.05)).add(eye);
  const palm={hit:false,x:0,z:0};
  function findPalm(eye){
    palm.hit=false;
    if(ray.y>-.012)return;
    let y=-1.3;
    for(let k=0;k<3;k++){
      const t=(y-eye.y)/ray.y;
      palm.x=eye.x+ray.x*t;palm.z=eye.z+ray.z*t;
      if(palm.z<-9)return;
      y=surfaceAt(palm.x,palm.z);
    }
    palm.hit=palm.z>-7&&palm.z<4;
  }

  // Dropping a fruit opens up a second game. Draw from its little world to carry
  // its climate across dry soil, or join two worlds and tap either end to send
  // another crop back. One living vine replaces the last so the view stays clear.
  // — GPT-6.3 Astra
  const graft=zonePlay?makeGraft():null;
  function makeGraft(){
    const sections=48,geometry=new T.BufferGeometry(),indices=[];
    const position=new T.BufferAttribute(new Float32Array(12*(sections+1)),3).setUsage(T.DynamicDrawUsage);
    const colour=new T.BufferAttribute(new Float32Array(position.array.length),3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position',position);geometry.setAttribute('color',colour);
    for(let i=0;i<sections;i++)for(let k=4*i;k<4*i+4;k+=2)indices.push(k,k+1,k+4,k+1,k+5,k+4);
    geometry.setIndex(indices);
    const vine=show(geometry,new T.MeshBasicMaterial({...both,...sheer,vertexColors:true,forceSinglePass:true}),3);
    vine.name='Orchard graft';vine.visible=false;
    const start=new T.Vector3(),end=new T.Vector3(),shoot=new T.Vector3(),leafTint=[.84,1,.63];
    let drawing=false,age=0,travel=0,pours=0;
    const link={picked:null,from:null,to:null,clear,pick,step};
    function clear(){
      link.picked=link.from=link.to=null;
      drawing=vine.visible=false;
    }
    function pick(i,aim){
      link.picked=i;start.copy(aim);
    }
    function send(){
      const a=planted[link.from];
      travel=.7+.26*Math.hypot(a.x-end.x,a.z-end.z);
      age=pours=0;
      sapPulse();
    }
    function step(frame,dt,canReachRoot){
      const aim=frame.aim;
      if(link.picked!==null){
        if((frame.down||frame.released&&frame.cast)&&start.distanceToSquared(aim)>.25*.25)drawing=true;
        if(drawing){
          link.from=link.picked;
          link.to=nearestRoot(frame.camera.position,link.from,.45);
          if(link.to!==null){
            const b=planted[link.to];
            end.set(b.x,b.y,b.z);
          }else{
            const aimSoil=palm.hit&&aim.y<-.45,x=clamp(aimSoil?palm.x:aim.x,-3.65,3.45);
            const z=clamp(aimSoil?palm.z:0,-1.5,1);
            end.set(x,surfaceAt(x,z)+.08,z);
          }
        }
        if(frame.released){
          if(drawing)send();
          else if(link.to!==null&&(link.from===link.picked||link.to===link.picked)){
            if(link.to===link.picked){
              link.to=link.from;link.from=link.picked;
              const b=planted[link.to];
              end.set(b.x,b.y,b.z);
            }
            send();
          }
          link.picked=null;drawing=false;
        }
      }
      if(link.from===null){
        // A tiny tendril leans out of the hovered world so a new player sees where
        // to pull, even before growing a second world. — GPT-6.3 Astra
        const hint=canReachRoot&&aim.y<-.4?nearestRoot(frame.camera.position):null;
        vine.visible=hint!==null;
        if(vine.visible){
          const root=planted[hint],reach=.48+.13*Math.sin(clock*3);
          shoot.set(root.x+(root.x<0?reach:-reach),root.y+.18,root.z+.12);
          vine.material.opacity=.75;
          braid(root,shoot,tints[hint],tints[hint],clock*1.3%1,.13);
        }
        return;
      }
      const source=planted[link.from],target=link.to===null?null:planted[link.to];
      const distance=Math.hypot(source.x-end.x,source.z-end.z);
      if(!drawing)age+=dt;
      const rest=travel+(target?12:3);
      if(!drawing&&age>rest&&link.picked===null){clear();return;}
      const progress=drawing?.5+.5*Math.sin(clock*4):age/travel;
      if(!drawing){
        // Feed the existing heat, water, light and life simulation along the route.
        // At a meeting of worlds their real ingredients decide what grows or boils.
        // No extra fruit or free credit towards opening the bud. — GPT-6.3 Astra
        const count=clamp(Math.ceil(distance/.55),1,7);
        while(pours<count&&progress>=(pours+1)/count){
          const t=++pours/count,x=mix(source.x,end.x,t),z=mix(source.z,end.z,t);
          spill(x,z,WORLDS[link.from].nature,t===1?1:.64,t===1?1:.54);
          ripple(x,z,t===1?.8:.28);
          if(t===1&&target){
            target.age=.22;target.wake=1;
            spill(x,z,WORLDS[link.to].nature,.75,.8);
            airwave(x,target.y,.72);sapPulse();
          }
        }
      }
      vine.visible=true;vine.material.opacity=drawing?.82:(1-ease(rest-1.5,rest,age))*(.9-.48*ease(1,1.6,progress));
      braid(source,end,tints[link.from],target?tints[link.to]:leafTint,progress,.24+Math.min(.68,distance*.16));
      if(drawing)return end;
    }
    // The two stems intertwine in the colours of the linked worlds. Their
    // leaf tips widen in sequence to show the direction of travel. — GPT-6.3 Astra
    function braid(source,tip,a,b,progress,height){
      const dx=tip.x-source.x;
      for(let i=0;i<=sections;i++){
        const t=i/sections,bow=Math.sin(t*Math.PI),x=mix(source.x,tip.x,t);
        const y=mix(source.y,tip.y,t)+height*bow,z=mix(source.z,tip.z,t)+.10*bow;
        const phase=t*TAU*3-clock*.9,light=Math.exp(-((t-progress)**2)*190);
        const leaf=Math.pow(Math.max(0,Math.sin(t*TAU*6)),4)*bow;
        const w=.009+leaf*(.028+.023*light)+.022*light;
        const dy=tip.y-source.y+height*Math.PI*Math.cos(t*Math.PI);
        const scale=w/Math.max(.01,Math.hypot(dx,dy));
        for(let j=0;j<2;j++){
          const k=4*i+j*2,c=j?a:b,side=j?1:-1,twist=.063*bow*side;
          const twistY=y+twist*Math.sin(phase),twistZ=z+twist*Math.cos(phase);
          position.setXYZ(k,x+dy*scale,twistY-dx*scale,twistZ);
          position.setXYZ(k+1,x-dy*scale,twistY+dx*scale,twistZ);
          colour.setXYZ(k,c[0]+light,c[1]+light,c[2]+light);
          colour.setXYZ(k+1,c[0]*.72+light,c[1]*.72+light,c[2]*.72+light);
        }
      }
      position.needsUpdate=colour.needsUpdate=true;
    }
    return link;
  }

  function nearestRoot(eye,except=null,best=.36){
    let nearest=null;
    planted.forEach((o,i)=>{
      if(!o.live||i===except)return;
      const d=missBy(work.set(o.x,o.y,o.z),eye);
      if(d<best){best=d;nearest=i;}
    });
    return nearest;
  }

  // A press always does something where it lands: it takes a fruit, stirs the
  // bud, wakes a planted world, wakes the ground, or shakes the tree. — Claude Opus 5.6
  function touch(eye,aim,fruit,overBud,overSeed){
    if(fruit){
      grip=fruit;grip.chosen=true;
      if(grip.state===FREE)grip.state=LOOSE;else grip.state=HELD;
      return;
    }
    if(overBud){tale.shiver=1;airwave(HX,HY,.7);sapPulse();return;}
    if(overSeed){tale.seedPulse=1;sapPulse();ripple(seedHome.x,seedHome.z,.7);return;}
    const tapped=nearestRoot(eye);
    if(tapped!==null){
      graft?.pick(tapped,aim);
      const o=planted[tapped],c=tints[tapped];
      o.age=.22;o.wake=1;spill(o.x,o.z,WORLDS[tapped].nature,.55,.75);ripple(o.x,o.z,.8);
      for(let i=0;i<14;i++){const a=dice(0,TAU);toss(1,o.x,o.y+.1,o.z,Math.cos(a)*dice(.2,1),dice(1,2.4),Math.sin(a)*.6,dice(.01,.024),c[0],c[1],c[2],.8,1.6);}
      return;
    }
    if(palm.hit&&aim.y<-.45){
      ripple(palm.x,palm.z,1);spill(palm.x,palm.z,touchNature,.5,.6);
      const water=surfaceAt(palm.x,palm.z)===WATER;
      for(let i=0;i<12;i++){
        const a=dice(0,TAU),y=surfaceAt(palm.x,palm.z)+.05;
        toss(water?1:2,palm.x,y,palm.z,Math.cos(a)*dice(.2,.7),dice(.7,1.9),Math.sin(a)*.5,dice(.009,.018),.75,.86,1.1,.8,1.5);
      }
      return;
    }
    airwave(aim.x,aim.y,.9);leafFall(aim.x,aim.y,.1,aim.y>.9?9:4);
  }
  const touchNature=[0,.42,.42,.62];
  function letGo(){
    const f=grip;grip=null;
    if(f.state===LOOSE){
      f.state=FREE;f.v.multiplyScalar(1.05).clampLength(0,6.6);
      f.v.z=-clamp(f.v.y,0,4.5)*.25;
    }else if(f.state===HELD){
      f.state=HANG;
      // Tap the same fruit three times and it comes away. — Claude Opus 5.6
      if(pressAge<.3){chime(f,.9);f.strain+=.42;if(f.strain>1)snap(f);}
      else{chime(f,.45);f.strain*=.6;}
    }
  }

  // Bloom follows what has been spilled, the bud follows the bloom, and the sun
  // follows the light held in the ring. Each stage shows the next one coming,
  // so there is nothing to explain and nothing to fail. — Claude Opus 5.6
  function tell(dt,frame,ringMiss){
    const t=tale,score=t.variety+.34*t.repeats;
    t.bloom+=(Math.min(1,score/5)-t.bloom)*chase(.9,dt);
    if(score>=5&&!t.opening){t.opening=true;t.wait=1.6;airwave(HX,HY,1);for(let i=0;i<4;i++)sap.setComponent(i,-.05-.22*i);}
    if(t.opening){t.wait-=dt;if(t.wait<0)t.open=Math.min(1,t.open+dt/4.2);}
    const holding=t.open>.5&&frame.down&&!grip;
    t.feed+=((holding&&ringMiss<1.05?1:0)-t.feed)*chase(5,dt);
    if(holding)t.fuel+=dt/(ringMiss<1.05?3.6:11);
    // Left alone, an open bud still brings the light up part of the way. — Claude Opus 5.6
    if(t.open>=1&&!t.finale)t.fuel=Math.max(t.fuel,Math.min(.4,t.fuel+dt/70));
    if(t.fuel>=1&&t.open>=1&&!t.finale){
      t.finale=true;airwave(HX,HY,1.2);
      for(let i=0;i<4;i++)sap.setComponent(i,-.05-.22*i);
      for(const f of fruits)f.wake=1;
    }
    if(t.finale){
      t.lift+=dt;
      // Much later the day softens again, but nothing planted is taken away. — Claude Opus 5.6
      t.ebb=clamp(t.ebb+(t.quiet>75?dt/50:-dt/3));
    }
    const day=t.finale?1-.40*t.ebb:.07*t.bloom+.05*t.open+.50*Math.min(1,t.fuel);
    t.day+=(day-t.day)*chase(t.finale?.42:1.3,dt);
    t.all+=((t.finale?1-.6*t.ebb:.35*t.feed)-t.all)*chase(.9,dt);
    t.space=ease(3,15,t.lift);t.wide+=((t.finale?1:0)-t.wide)*chase(.28,dt);
    t.shiver*=Math.exp(-2.2*dt);t.seedPulse*=Math.exp(-1.4*dt);
    const stream=t.finale?1-.65*t.ebb:.05*t.bloom+.25*t.feed;
    dial.uStream.value+=(stream-dial.uStream.value)*chase(.8,dt);
    dial.uBloom.value=t.bloom;dial.uOpen.value=t.open;dial.uDay.value=t.day;dial.uSpace.value=t.space;
    dial.uAll.value=t.all;dial.uFeed.value=t.feed;dial.uLift.value=t.lift;dial.uGrow.value=t.wide;
    dial.uRim.value=.62*ease(.12,1,t.open)*(1+.012*Math.sin(clock*.8));
    dial.uShiver.value=Math.min(1,t.shiver+.5*t.feed*(1-t.open)+(t.opening&&t.open<.2?.7:0));
    dial.uSpin.value+=dt*(.10+.75*t.feed+.10*t.wide);
    dial.uSun.value.set(.1625,mix(-.05,.036,ease(.08,1,t.day)),-1).normalize();
    for(let i=0;i<4;i++){const s=sap.getComponent(i);if(s<8)sap.setComponent(i,s>1.3?9:s+dt*.42);}
    // The planets keep inside the bud until sunrise, then swing out round the
    // whole ring, in front of the wood and behind it. — Claude Opus 5.6
    for(let i=0;i<3;i++){
      const a=clock*(.34-.07*i)+i*2.1,r=mix(.27+.10*i,1.26+.17*i,t.wide),c=Math.cos(a)*r,s=Math.sin(a)*r;
      orbs[4*i]=HX+c;orbs[4*i+1]=HY+s*.30+c*(.20-.17*i);orbs[4*i+2]=s*mix(.35,.92,t.wide)+.05;
      orbs[4*i+3]=(i===0?.066:i===1?.056:.040)*(1+.75*t.wide)*ease(.45,.9,t.open);
    }
    hoop.position.set(orbs[4],orbs[5],orbs[6]);hoop.scale.setScalar(Math.max(.0001,orbs[7]));
    hoop.rotation.set(-1.18,.28,0);
  }

  // Copy where everything is into the numbers the shaders read. — Claude Opus 5.6
  function pose(dt,aim,down){
    const day=tale.day;
    fruits.forEach((f,i)=>{
      const a=4*i,p=f.p,scale=SIZE*f.size,speed=f.v.length();
      const ux=f.a.x-p.x,uy=f.a.y-p.y,uz=f.a.z-p.z,far_=Math.max(.02,Math.hypot(ux,uy,uz));
      if(f.state<=HELD){
        f.roll+=(Math.atan2(-ux,Math.max(.05,uy))-f.roll)*chase(16,dt);
        f.tip.set(p.x+ux/far_*scale*1.05,p.y+uy/far_*scale*1.05,p.z+uz/far_*scale*1.05);f.tipV.set(0,0,0);
      }else if(f.state===LOOSE)f.roll+=(clamp(-f.v.x*.09,-.8,.8)-f.roll)*chase(8,dt);
      else if(f.state===FREE)f.roll-=f.v.x*1.1*dt;
      f.ring*=Math.exp(-1.7*dt);f.flash*=Math.exp(-.9*dt);
      f.clock+=dt*(.35+2.3*f.wake+.9*tale.all);
      const yaw=.45*Math.sin(f.clock*.31+i);
      hungPose[a]=p.x;hungPose[a+1]=p.y;hungPose[a+2]=p.z;hungPose[a+3]=scale;
      hungTurn[a]=yaw;hungTurn[a+1]=f.roll;hungTurn[a+2]=f.clock;hungTurn[a+3]=f.wake;
      more[a]=f.ring;
      const pulled=f.state===HELD?Math.min(.14,f.over*.55):0;
      more[a+1]=pulled>.02?Math.atan2(uy,ux):Math.atan2(f.v.y,f.v.x+.0001);
      more[a+2]=pulled>.02?pulled:Math.min(.13,speed*.022);
      more[a+3]=tale.all+.5*f.flash;
      stalkFrom[a]=f.a.x;stalkFrom[a+1]=f.a.y+.03;stalkFrom[a+2]=f.a.z-.04;stalkFrom[a+3]=.0085;
      stalkTo[a]=f.tip.x;stalkTo[a+1]=f.tip.y;stalkTo[a+2]=f.tip.z;
      stalkTo[a+3]=f.state===HELD?Math.max(clamp(f.strain),f.over*3):f.state===HANG?f.strain*.5+f.wake*.12:0;
      const o=planted[i];
      if(o.live){
        o.age+=dt;o.clock+=dt*(.45+2*o.wake+.5*tale.all);
        soilPose[a]=o.x;soilPose[a+1]=o.y+(WORLDS[i].hover?.012*Math.sin(clock*.9+i):0);soilPose[a+2]=o.z;
        soilPose[a+3]=.30*(1-Math.exp(-3.1*o.age)*Math.cos(6.5*o.age));
        soilTurn[a]=o.turn+.25*Math.sin(o.clock*.2);soilTurn[a+1]=.10*Math.exp(-1.5*o.age)*Math.sin(9*o.age);soilTurn[a+2]=o.clock;soilTurn[a+3]=o.wake;
      }
      // Until a fruit has grown back, its lamp stays with the world it became. — Claude Opus 5.6
      if(f.state===GONE&&o.live){lamps[a]=o.x;lamps[a+1]=o.y+.2;lamps[a+2]=o.z+.15;lamps[a+3]=.22+1.1*f.flash;}
      else{lamps[a]=p.x;lamps[a+1]=p.y;lamps[a+2]=p.z;lamps[a+3]=f.size*(.34+.30*f.wake+.55*tale.all+.4*f.ring);}
    });
    // The seed in the roots. At sunrise it goes up through the ring and out. — Claude Opus 5.6
    const s=4*SEED,up=ease(1,6,tale.lift),out=ease(5,13,tale.lift);
    work.copy(seedHome).lerp(HEART,up);work.z+=.5*Math.sin(up*Math.PI)+.25*up*(1-out);work.lerp(seedStar,out*out);
    hungPose[s]=work.x;hungPose[s+1]=work.y;hungPose[s+2]=work.z;hungPose[s+3]=.09*(1+.4*tale.seedPulse+.5*out);
    hungTurn[s]=clock*.2;hungTurn[s+1]=mix(1.05,0,up);hungTurn[s+3]=tale.seedPulse*2;
    lamps[72]=HX;lamps[73]=HY;lamps[74]=.28;lamps[75]=.16+.16*tale.bloom+.75*tale.open+.6*tale.feed;
    lamps[76]=aim.x;lamps[77]=aim.y;lamps[78]=.45;lamps[79]=(down?.62:.36)*(1-.35*day);
    stalkFrom[s]=HX+.02;stalkFrom[s+1]=HY+.93;stalkFrom[s+2]=0;stalkFrom[s+3]=.013;
    stalkTo[s]=HX;stalkTo[s+1]=HY+mix(.21,.80,ease(.1,.8,tale.open));stalkTo[s+2]=mix(0,.03,tale.open);stalkTo[s+3]=0;
    stalks.attributes.aFrom.needsUpdate=stalks.attributes.aTo.needsUpdate=true;
  }

  function update(frame){
    const dt=clamp(frame.dt||0,0,.05),aim=frame.aim,eye=frame.camera.position,t=tale;
    clock=frame.time;dial.uTime.value=clock;
    dial.uShape.value=frame.aspect||1.8;dial.uSpan.value=frame.half||2;
    dome.position.copy(eye);
    ray.copy(aim).sub(eye).normalize();
    if(first){lastAim.copy(aim);first=false;}
    if(dt>0){swing.copy(aim).sub(lastAim).divideScalar(dt).clampLength(0,14);hand.lerp(swing,chase(18,dt));}
    lastAim.copy(aim);
    const speed=hand.length();
    t.quiet=speed>.25||frame.down||frame.pressed?0:t.quiet+dt;
    findPalm(eye);
    const wind=dial.uPalm.value,strong=palm.hit?.45+Math.min(1.1,speed*.22):0;
    if(palm.hit){wind.x=palm.x;wind.y=palm.z;}
    wind.z+=(strong-wind.z)*chase(9,dt);
    dial.uHand.value.copy(aim);
    dial.uGust.value+=((frame.down&&!grip?.8:Math.min(1,speed*.3))-dial.uGust.value)*chase(6,dt);
    hoverRipple-=dt;
    if(palm.hit&&speed>1.2&&hoverRipple<0&&palm.z<.95&&surfaceAt(palm.x,palm.z)===WATER){hoverRipple=.3;ripple(palm.x,palm.z,.22);}

    // Which fruit is the hand nearest to?
    let nearest=null,miss=9;
    for(const f of fruits){
      if(f===grip||!(hanging(f)||f.state===FREE))continue;
      const d=missBy(f.p,eye);
      if(d<miss){miss=d;nearest=f;}
    }
    const ringMiss=missBy(HEART,eye);
    // A fruit or the seed in front still takes the press. Don't invite a pull
    // on the root behind it when the same gesture would pick that fruit. — GPT-6.3 Astra
    const portal=tale.open>.5&&ringMiss<.85;
    const fruit=miss<(portal?.2:.37)?nearest:null;
    const overBud=ringMiss<(tale.open>.3?1:.36),overSeed=missBy(seedHome,eye)<.2;
    if(frame.pressed){touched=true;pressAge=0;if(!grip)touch(eye,aim,fruit,overBud,overSeed);}
    const rootTip=graft?.step(frame,dt,!grip&&!fruit&&!overBud&&!overSeed);
    pressAge+=dt;
    if(grip&&(frame.released||!frame.down&&!frame.pressed))letGo();
    if(grip){
      along(eye,grip.state===LOOSE?.5:grip.a.z,held);
      held.x=clamp(held.x,-3.9,3.9);held.y=clamp(held.y,surfaceAt(held.x,held.z)+SIZE*1.15,3.2);
    }

    // Moving air, and a slight lean towards the hand that invites a pull. — Claude Opus 5.6
    for(const f of fruits){
      const awake=f===grip||f===nearest&&miss<.6?1:0;
      // With nobody near, they stir one after another by themselves. — Claude Opus 5.6
      const dream=.65*Math.pow(Math.max(0,Math.sin(clock*.23+f.i*2.4)),9);
      f.wake+=(Math.max(awake,.8*t.all,dream)-f.wake)*chase(awake?7:.9,dt);
      if(f.state===GONE){
        f.gone+=dt;
        if(f.gone>6.5){f.state=HANG;f.size=.02;f.p.set(f.a.x,f.a.y-.42*f.reach,f.a.z);f.v.set(0,0,0);f.strain=0;f.ring=0;f.roll=0;f.chosen=false;}
        continue;
      }
      if(f.size<1)f.size=Math.min(1,f.size+dt/11);
      if(f.state!==HANG)continue;
      const dx=aim.x-f.p.x,dy=aim.y-f.p.y,q=dx*dx+dy*dy,near=Math.exp(-q*4.5);
      f.v.x+=(hand.x*3.0*near+.10*Math.sin(clock*.62+f.i*1.7))*dt;
      f.v.y+=hand.y*1.4*near*dt;
      f.v.z+=.05*Math.cos(clock*.5+f.i)*dt;
      const pull=(frame.down&&!grip?5*Math.exp(-q*.7):1.6*near)*dt;
      f.v.x+=dx*pull;f.v.y+=dy*pull*.6;
    }
    for(const a of airs){
      if(!a.live)continue;
      const was=a.r;a.r+=2.5*dt;
      if(a.r>4.5){a.live=false;continue;}
      for(const f of fruits){
        if(f===a.owner||f.state!==HANG)continue;
        const x=f.p.x-a.x,y=f.p.y-a.y,d=Math.hypot(x,y);
        if(d<was||d>=a.r)continue;
        const k=a.power*Math.exp(-d*.62)/(d+.05);
        f.v.x+=x*k*1.25;f.v.y+=y*k*.7;f.ring=Math.min(1.2,f.ring+a.power*.5*Math.exp(-d*.7));f.wake=Math.max(f.wake,.85*a.power*Math.exp(-d*.4));
      }
    }
    planted.forEach(o=>{
      if(!o.live)return;
      work.set(o.x,o.y,o.z);
      const on=missBy(work,eye)<.42;
      o.wake+=((on?1:0)-o.wake)*chase(on?6:.8,dt);
    });

    // An overripe fruit falls soon after you arrive, which shows what fruit is
    // for. After that one lets go whenever the orchard has been left alone, so
    // the ground is always changing. These never count towards the ending. — Claude Opus 5.6
    t.fallIn-=dt;
    if(t.fallIn<0){
      const lesson=!touched&&!t.shown,f=lesson?fruits[2]:fruits[Math.floor(dice(0,COUNT-.001))];
      if(!lesson&&t.quiet<30)t.fallIn=2;
      else if(!hanging(f)||f===grip)t.fallIn=.5;
      else{f.chosen=false;snap(f);t.shown=true;t.fallIn=34;}
    }

    const steps=Math.max(1,Math.ceil(dt/.0125)),h=dt/steps;
    if(dt>0)for(let i=0;i<steps;i++)stepFruits(h);
    tick+=dt;
    for(let n=0;n<2&&tick>1/15;n++){tick-=1/15;stepGround(1/15);uploadField();}
    tick=Math.min(tick,1/15);
    stepSteam(dt);stepBits(dt);stepMoths(dt,miss<.8?nearest:null,speed,aim);
    tell(dt,frame,ringMiss);
    pose(dt,aim,frame.down);

    // The beam holds on to a fruit, or to the open bud, while it is in use. — Claude Opus 5.6
    if(grip)return beam.copy(grip.p);
    if(rootTip)return beam.copy(rootTip);
    if(t.feed>.3&&frame.down)return beam.copy(HEART);
    return undefined;
  }
  // Fill every number once, so the first frame is already complete. — Claude Opus 5.6
  pose(0,HEART,false);
  return {update};
}
