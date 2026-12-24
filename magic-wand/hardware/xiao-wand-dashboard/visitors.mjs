// The sky, moving sun and occluders use the same rotating frame as
// the geometry packed by scripts/observatory/encounters.py.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {visiting} from './orbit.mjs';
import {historic} from './arrivals.mjs';
import {tidalUniforms,tidalVertex,tidalDust,tidalStretch} from './tides.mjs';

export function decodeVisitors(bytes){
  const src=new DataView(bytes),out={};
  if(src.getUint32(0)!==0x56495332)throw new Error('Unknown visitor format');
  const names=new TextDecoder();
  let at=4;
  for(const expected of visiting){
    const name=names.decode(new Uint8Array(bytes,at,16)).replace(/\0+$/,'');
    if(name!==expected)throw new Error('Mismatched visitor mesh');
    at+=16;
    const count=src.getUint32(at,true),n=src.getUint32(at+4,true);
    at+=8;
    if(!count||!n||n%3||at+16*count+4*n>bytes.byteLength)throw new Error('Bad visitor mesh');
    const g=new T.BufferGeometry(),xyz=new Float32Array(3*count);
    const ambient=new Uint8Array(count);
    const normals=new Int8Array(3*count),colours=new Uint8Array(3*count),finish=new Uint8Array(3*count);
    for(let i=0;i<count;i++,at+=16){
      ambient[i]=src.getUint8(at+15);
      for(let k=0;k<3;k++){
        xyz[3*i+k]=src.getInt16(at+2*k,true)/32000;
        normals[3*i+k]=src.getInt8(at+6+k);
        colours[3*i+k]=src.getUint8(at+9+k);
        finish[3*i+k]=src.getUint8(at+12+k);
      }
    }
    g.setAttribute('position',new T.BufferAttribute(xyz,3));
    g.setAttribute('ambient',new T.BufferAttribute(ambient,1,true));
    g.setAttribute('normal',new T.BufferAttribute(normals,3,true));
    g.setAttribute('pigment',new T.BufferAttribute(colours,3,true));
    g.setAttribute('finish',new T.BufferAttribute(finish,3,true));
    const indices=new Uint32Array(bytes,at,n);
    if(indices.some(i=>i>=count))throw new Error('Invalid visitor index');
    g.setIndex(new T.BufferAttribute(indices,1));
    at+=n*4;
    out[name]=g;
  }
  if(at!==bytes.byteLength)throw new Error('Trailing visitor data');
  return out;
}
export async function readVisitors(){
  const file=await fetch(new URL('./visitors.bin',import.meta.url));
  return {...decodeVisitors(await file.arrayBuffer()),...historicFleet()};
}

// Ethan asked for "famous spacecraft". These are real ones, built here from
// simple solids in the shapes and proportions people know them by. Long thin
// parts are a little shorter or thicker than life, or they would vanish at
// this size. Same attributes as the Blender hulls, so they share one shader,
// one shadow and the same trip into the black hole.
const metal={foil:[0xe0a53a,[235,88,0]],silver:[0xd3d8de,[225,82,0]],white:[0xeeece4,[10,150,0]],
  black:[0x17181c,[30,130,0]],grey:[0x868a90,[150,110,0]],cell:[0x18285c,[120,70,0]],
  copper:[0xb8713e,[215,100,0]],mirror:[0xf5c04c,[250,50,0]],green:[0x5f6b50,[20,190,0]],
  violet:[0xb9a4d8,[200,80,0]],lamp:[0xfff0c8,[0,120,220]]};
function shipyard(){
  const parts=[],place=new T.Object3D(),up=new T.Vector3(0,1,0),a=new T.Vector3(),b=new T.Vector3();
  function add(shape,kind,p=[0,0,0],r=[0,0,0],s=[1,1,1],shade=245){
    const g=shape.index?shape.toNonIndexed():shape;
    place.position.set(...p);place.rotation.set(...r);place.scale.set(...s);place.updateMatrix();
    g.applyMatrix4(place.matrix);parts.push({g,kind,shade});
  }
  const yard={add,
    box:(w,h,d,kind,p,r)=>add(new T.BoxGeometry(w,h,d),kind,p,r),
    // Sizes run from the top (+y) to the bottom.
    tube:(top,bottom,h,kind,p,r,sides=28)=>add(new T.CylinderGeometry(top,bottom,h,sides),kind,p,r),
    ball:(size,kind,p,s)=>add(new T.SphereGeometry(size,32,20),kind,p,[0,0,0],s),
    rod(from,to,size,kind){
      a.set(...from);b.set(...to);
      const middle=a.clone().lerp(b,.5).toArray(),length=a.distanceTo(b);
      place.quaternion.setFromUnitVectors(up,b.sub(a).normalize());
      const {x,y,z}=place.rotation;
      add(new T.CylinderGeometry(size,size,length,8),kind,middle,[x,y,z]);
    },
    // A radio dish opening along +y, with its feed held up on three legs.
    dish(size,depth,kind,p,r=[0,0,0]){
      const curve=Array.from({length:11},(_,i)=>new T.Vector2(size*i/10,depth*(i/10)**2));
      add(new T.LatheGeometry(curve,40),kind,p,r);
      const root=new T.Object3D();root.position.set(...p);root.rotation.set(...r);root.updateMatrix();
      const at=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(root.matrix).toArray();
      for(let i=0;i<3;i++){
        const t=i*2.0944,c=size*.72;
        yard.rod(at(c*Math.cos(t),depth*.5,c*Math.sin(t)),at(0,size*.78,0),size*.016,'grey');
      }
      yard.rod(at(0,size*.7,0),at(0,size*.84,0),size*.085,'white');
    },
    // A solar wing, cell by cell, lying in the x-y plane.
    wing(w,h,columns,rows,p,r=[0,0,0]){
      const root=new T.Object3D();root.position.set(...p);root.rotation.set(...r);root.updateMatrix();
      add(new T.BoxGeometry(w,h,.008),'silver',p,r);
      for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
        const at=new T.Vector3((i+.5)/columns*w-w/2,(j+.5)/rows*h-h/2,0).applyMatrix4(root.matrix);
        add(new T.BoxGeometry(w/columns*.9,h/rows*.9,.016),'cell',at.toArray(),r,[1,1,1],i%2^j%2?245:225);
      }
    },
    // Join it all up, centre it and fit it in the unit cube.
    launch(){
      const n=parts.reduce((sum,{g})=>sum+g.attributes.position.count,0),out=new T.BufferGeometry();
      const xyz=new Float32Array(3*n),normal=new Float32Array(3*n);
      const pigment=new Uint8Array(3*n),finish=new Uint8Array(3*n),ambient=new Uint8Array(n),index=new Uint32Array(n);
      let i=0;
      for(const {g,kind,shade} of parts){
        const [hex,coat]=metal[kind],ink=[hex>>16&255,hex>>8&255,hex&255],count=g.attributes.position.count;
        xyz.set(g.attributes.position.array,3*i);normal.set(g.attributes.normal.array,3*i);
        for(let k=i;k<i+count;k++){pigment.set(ink,3*k);finish.set(coat,3*k);ambient[k]=shade;index[k]=k;}
        i+=count;g.dispose();
      }
      out.setAttribute('position',new T.BufferAttribute(xyz,3));
      out.setAttribute('normal',new T.BufferAttribute(normal,3));
      out.setAttribute('pigment',new T.BufferAttribute(pigment,3,true));
      out.setAttribute('finish',new T.BufferAttribute(finish,3,true));
      out.setAttribute('ambient',new T.BufferAttribute(ambient,1,true));
      out.setIndex(new T.BufferAttribute(index,1));
      out.center();out.computeBoundingSphere();
      const size=.99/out.boundingSphere.radius;out.scale(size,size,size);
      return out;
    }};
  return yard;
}
const {cos,sin,PI}=Math;
const blueprints={
  // 1957. A polished ball with four swept-back whips.
  sputnik(y){
    y.ball(.3,'silver');
    add4((c,s)=>{
      y.rod([.24*c,-.12,.24*s],[.52*c,-1.12,.52*s],.0125,'silver');
      y.tube(.03,.05,.09,'grey',[.25*c,-.15,.25*s],[0,0,0],12);
    });
    y.add(new T.TorusGeometry(.302,.013,10,48),'grey',[0,0,0],[PI/2,0,0]);
    for(let i=0;i<36;i++)y.ball(.009,'white',[.316*cos(i*PI/18),.0,.316*sin(i*PI/18)]);
    function add4(part){for(let i=0;i<4;i++)part(cos(PI/4+i*PI/2),sin(PI/4+i*PI/2));}
  },
  // 1969. Command and service module, docked nose to nose with the lander.
  apollo(y){
    y.tube(.3,.3,.72,'silver',[0,-.42,0]);
    for(let i=0;i<6;i++){const t=i*PI/3;y.box(.13,.6,.012,i%2?'white':'grey',[.302*sin(t),-.42,.302*cos(t)],[0,t,0]);}
    y.tube(.11,.3,.3,'silver',[0,.09,0]);y.tube(.07,.1,.1,'grey',[0,.28,0]);
    y.tube(.06,.19,.32,'copper',[0,-.93,0]);
    for(let i=0;i<4;i++){const t=PI/4+i*PI/2;y.box(.09,.07,.05,'grey',[.33*sin(t),-.2,.33*cos(t)],[0,t,0]);}
    y.rod([.2,-.76,.1],[.5,-.86,.2],.014,'grey');
    for(const [x,z] of [[0,0],[.1,0],[0,.1],[.1,.1]])y.dish(.065,.02,'white',[.47+x,-.9,.17+z],[PI,0,0]);
    y.tube(.24,.27,.3,'grey',[0,.5,0],[0,PI/8,0],8);y.box(.36,.2,.34,'silver',[0,.53,.03],[0,.3,0]);
    y.box(.12,.1,.03,'black',[.1,.47,.24]);y.box(.12,.1,.03,'black',[-.1,.47,.24]);
    y.tube(.36,.36,.24,'foil',[0,.79,0],[0,PI/8,0],8);y.tube(.17,.07,.13,'copper',[0,.96,0]);
    for(let i=0;i<4;i++){
      const t=i*PI/2,c=cos(t),s=sin(t);
      y.rod([.33*c,.7,.33*s],[.62*c,1.12,.62*s],.021,'foil');y.rod([.33*c,.9,.33*s],[.55*c,1.02,.55*s],.014,'foil');
      y.tube(.09,.07,.025,'foil',[.62*c,1.13,.62*s]);
    }
  },
  // Saturn, 2004. Huge white dish, gold body, with Huygens on its side.
  cassini(y){
    y.dish(.46,.13,'white',[0,.5,0]);y.tube(.2,.2,.16,'white',[0,.44,0]);
    y.tube(.2,.2,.26,'foil',[0,.25,0],[0,0,0],12);y.tube(.17,.17,.46,'foil',[0,-.1,0]);
    y.tube(.2,.23,.2,'foil',[0,-.4,0],[0,0,0],12);
    y.tube(.21,.13,.09,'copper',[.31,-.02,0],[0,0,-PI/2]);y.tube(.13,.05,.05,'foil',[.38,-.02,0],[0,0,-PI/2]);
    for(let i=0;i<3;i++){const t=.6+i*2.09;y.tube(.045,.045,.3,'black',[.3*cos(t),-.45,.3*sin(t)],[.5*sin(t),0,-.5*cos(t)],12);}
    y.tube(.03,.08,.15,'copper',[.08,-.58,0]);y.tube(.03,.08,.15,'copper',[-.08,-.58,0]);
    y.rod([-.18,.24,0],[-1.25,.34,.12],.011,'silver');y.box(.05,.05,.05,'foil',[-1.25,.34,.12]);y.box(.045,.045,.045,'foil',[-.8,.3,.07]);
    for(const [x,z] of [[.6,.8],[-.6,.8],[0,-1]])y.rod([.15*x,.1,.15*z],[.9*x,-.06,.9*z],.0075,'silver');
    y.box(.16,.12,.2,'black',[-.25,.06,.05]);y.tube(.05,.05,.2,'silver',[-.27,.08,.22],[PI/2,0,0],16);
  },
  // 2021. Eighteen gold hexagons over a kite of five foil sheets.
  webb(y){
    for(let layer=0;layer<5;layer++){
      const s=1-.045*layer,h=-.045*layer;
      const kite=new T.Shape();
      [[-1,0],[-.44,.5],[.44,.5],[1,0],[.44,-.5],[-.44,-.5]].forEach(([x,z],i)=>i?kite.lineTo(x*s,z*s):kite.moveTo(x*s,z*s));
      y.add(new T.ExtrudeGeometry(kite,{depth:.007,bevelEnabled:false}),layer?'violet':'silver',[0,h,0],[PI/2,0,0]);
    }
    for(const z of [-.5,.5])for(const x of [-.44,.44])y.rod([x,.02,z],[x*.9,-.2,z*.88],.012,'grey');
    y.box(.34,.12,.3,'foil',[0,-.28,0]);y.wing(.44,.17,6,2,[0,-.32,-.3],[1.1,0,0]);
    y.box(.24,.3,.12,'black',[0,.24,-.06]);
    const r=.128,lean=-.12;
    for(let q=-2;q<=2;q++)for(let k=-2;k<=2;k++){
      if(Math.abs(q+k)>2||(!q&&!k))continue;
      const x=1.5*r*q,v=Math.sqrt(3)*r*(k+q/2),d=x*x+v*v;
      y.add(new T.CylinderGeometry(r*.965,r*.965,.024,6),'mirror',[x,.6+v,.04+.16*d+v*lean],[PI/2-v*.3,PI/6,x*.3]);
    }
    y.box(.98,.07,.04,'black',[0,.6,-.02]);y.box(.07,1,.04,'black',[0,.6,-.02]);
    for(const [x,v] of [[0,.5],[-.44,-.3],[.44,-.3]])y.rod([x,.6+v,.08],[0,.6,.78],.012,'black');
    y.tube(.065,.065,.03,'mirror',[0,.6,.78],[PI/2,0,0]);y.tube(.05,.06,.16,'black',[0,.6,.12],[PI/2,0,0]);
  },
  // 1972. First to Jupiter, carrying the gold plaque.
  pioneer(y){
    y.dish(.5,.13,'white',[0,.05,0]);y.tube(.17,.17,.13,'foil',[0,-.03,0],[0,0,0],6);
    y.box(.1,.13,.1,'silver',[.2,-.03,.02]);y.box(.15,.1,.008,'mirror',[0,-.03,.17]);
    for(const t of [.5,2.6]){
      const c=cos(t),s=sin(t);
      y.rod([.15*c,-.05,.15*s],[.86*c,-.1,.86*s],.012,'silver');
      for(const d of [.8,.95]){y.tube(.035,.035,.12,'black',[d*c,-.1,d*s],[PI/2,0,PI/2-t],12);
        y.box(.13,.13,.008,'grey',[d*c,-.1,d*s],[0,-t,0]);y.box(.13,.008,.13,'grey',[d*c,-.1,d*s],[0,-t,0]);}
    }
    y.rod([0,-.05,-.15],[0,-.02,-1.3],.0085,'silver');y.box(.05,.04,.05,'foil',[0,-.02,-1.3]);
    y.rod([0,-.08,0],[0,-.4,0],.02,'silver');
  },
  // Pluto, 2015. A small gold grand piano with one black power unit.
  horizons(y){
    const deck=new T.Shape();
    [[-.42,-.3],[-.16,-.42],[.4,-.2],[.4,.2],[-.16,.42],[-.42,.3]].forEach(([x,z],i)=>i?deck.lineTo(x,z):deck.moveTo(x,z));
    y.add(new T.ExtrudeGeometry(deck,{depth:.2,bevelEnabled:true,bevelSize:.018,bevelThickness:.018,bevelSegments:2}),'foil',[0,.1,0],[PI/2,0,0]);
    y.dish(.42,.12,'white',[-.04,.16,0]);y.tube(.12,.16,.08,'grey',[-.04,.14,0]);
    y.tube(.075,.075,.52,'black',[.7,0,0],[0,0,PI/2],20);
    for(let i=0;i<8;i++){const t=i*PI/4;y.box(.46,.012,.09,'grey',[.7,.1*sin(t),.1*cos(t)],[-t,0,0]);}
    y.tube(.07,.08,.16,'black',[-.4,.02,.18],[0,0,PI/2],18);y.box(.14,.12,.12,'silver',[-.48,0,-.12]);
    y.tube(.045,.05,.12,'silver',[-.2,-.02,-.44],[PI/2,0,0],16);y.box(.1,.08,.06,'black',[.1,-.02,.33]);
  },
  // Jupiter, 2016. Three great wings turning round a six-sided vault.
  juno(y){
    y.tube(.19,.19,.2,'foil',[0,0,0],[0,0,0],6);y.box(.16,.12,.16,'silver',[0,.15,0]);
    y.dish(.2,.055,'white',[0,.2,0]);y.tube(.05,.1,.12,'copper',[0,-.16,0]);
    for(let i=0;i<3;i++){
      const t=PI/6+i*2*PI/3,c=cos(t),s=sin(t);
      for(let k=0;k<(i?4:3);k++){
        const d=.36+.285*k;
        y.wing(.265,k?.29:.22,4,4,[d*c,0,d*s],[-PI/2,0,-t]);
      }
      y.rod([.16*c,0,.16*s],[.26*c,0,.26*s],.018,'grey');
      if(!i){y.rod([1.05*c,0,1.05*s],[1.34*c,0,1.34*s],.02,'silver');y.box(.07,.05,.07,'foil',[1.34*c,0,1.34*s]);}
    }
  },
  // 1967 and still flying. Ball, bell and cylinder with two wings.
  soyuz(y){
    y.ball(.2,'green',[0,.56,0],[1,1.06,1]);y.tube(.06,.09,.12,'silver',[0,.8,0]);
    y.tube(.12,.22,.3,'green',[0,.27,0]);y.tube(.2,.2,.1,'grey',[0,.08,0]);
    y.tube(.205,.205,.34,'white',[0,-.14,0]);y.tube(.205,.26,.2,'green',[0,-.4,0]);y.tube(.08,.12,.08,'copper',[0,-.53,0]);
    for(const side of [-1,1]){y.rod([.2*side,-.2,0],[.34*side,-.2,0],.02,'grey');
      y.wing(.72,.24,9,3,[.7*side,-.2,0]);}
    y.rod([0,.62,.18],[0,.78,.42],.011,'silver');y.dish(.09,.025,'silver',[0,.78,.42],[.9,0,0]);
    y.rod([.1,-.44,.22],[.16,-.44,.5],.009,'silver');y.box(.05,.05,.02,'lamp',[-.1,.42,.17]);
    for(let i=0;i<5;i++)y.add(new T.TorusGeometry(.208,.006,8,40),'grey',[0,-.28+.07*i,0],[PI/2,0,0]);
  }
};
export function historicFleet(){
  return Object.fromEntries(historic.map(name=>{
    const yard=shipyard();blueprints[name](yard);
    return [name,yard.launch()];
  }));
}

// A whole solar panel can be two long triangles. Two triangles cannot bend,
// so a hull going into the hole folded into big flat shards. Split long edges
// before it falls. Each edge is judged by its own length, so neighbours always
// agree and no cracks open between them.
export function refine(source,limit=.085,ceiling=90000){
  const names=['position','normal','pigment','finish','ambient'];
  let faces=Array.from(source.index.array);
  const data=Object.fromEntries(names.map(name=>[name,Array.from(source.attributes[name].array)]));
  const p=data.position;
  for(let pass=0;pass<5;pass++){
    const middles=new Map(),next=[],before=faces.length;
    const long=(a,b)=>Math.hypot(p[3*a]-p[3*b],p[3*a+1]-p[3*b+1],p[3*a+2]-p[3*b+2])>limit;
    function middle(a,b){
      const key=a<b?a*1048576+b:b*1048576+a;
      let m=middles.get(key);
      if(m===undefined){
        m=p.length/3;middles.set(key,m);
        for(const name of names){
          const list=data[name],size=source.attributes[name].itemSize;
          for(let k=0;k<size;k++)list.push((list[size*a+k]+list[size*b+k])/2);
        }
      }
      return m;
    }
    for(let i=0;i<faces.length;i+=3){
      let [a,b,c]=[faces[i],faces[i+1],faces[i+2]];
      const cuts=[long(a,b),long(b,c),long(c,a)],n=cuts.filter(Boolean).length;
      if(!n){next.push(a,b,c);continue;}
      if(n===3){
        const x=middle(a,b),y=middle(b,c),z=middle(c,a);
        next.push(a,x,z,x,b,y,z,y,c,x,y,z);continue;
      }
      // Turn it so the first edge is cut, and the uncut one comes last.
      while(!(cuts[0]&&!cuts[2])){[a,b,c]=[b,c,a];cuts.push(cuts.shift());}
      const x=middle(a,b);
      if(n===1)next.push(a,x,c,x,b,c);
      else{const y=middle(b,c);next.push(a,x,c,x,y,c,x,b,y);}
    }
    faces=next;
    if(faces.length===before||faces.length>ceiling)break;
  }
  const out=new T.BufferGeometry();
  for(const name of names){
    const {array,itemSize,normalized}=source.attributes[name];
    out.setAttribute(name,new T.BufferAttribute(array.constructor.from(data[name]),itemSize,normalized));
  }
  out.setIndex(new T.BufferAttribute(Uint32Array.from(faces),1));
  return out;
}

// A single shadow map follows the current visitor. Draw the hull from
// the moving star, in hull coordinates, before the two sky passes.
// Reuse the target and restore the header's viewport and scroll crop.
export function sunCamera(renderer,sky){
  const depth=new T.DepthTexture(512,512,T.UnsignedIntType);
  const target=new T.WebGLRenderTarget(512,512,{depthTexture:depth});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const hull=new T.Mesh(new T.BufferGeometry(),new T.MeshDepthMaterial({colorWrite:false,side:T.DoubleSide}));
  hull.frustumCulled=false;scene.add(hull);
  const matrix=new T.Matrix4();
  return {sky,depth,matrix,draw(geometry,light){
    const d=light.length();
    if(d<1.06)return false;
    camera.position.copy(light);
    camera.up.set(0,1,0);
    if(Math.abs(light.y)>.98*d)camera.up.set(1,0,0);
    camera.lookAt(0,0,0);
    camera.near=d-1.04;camera.far=d+1.04;
    camera.fov=2*Math.asin(1.02/d)*180/Math.PI;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    hull.geometry=geometry;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try{renderer.clearDepth();renderer.render(scene,camera);}
    finally{renderer.setRenderTarget(previous);}
    return true;
  },dispose(){target.dispose();hull.material.dispose();}};
}

const hullLight=/* glsl */`
  varying vec3 base,coat,pt,shade;
  varying float intact,ao;
  uniform float time,energy,strength;
  uniform vec3 eye,star,well;
  uniform vec4 ocean,rings;
  uniform sampler2D sky,depthMap;
  uniform mat4 shadowMatrix;
  uniform mat3 toSky;
  uniform bool shadows;
  float sat(float x){return clamp(x,0.,1.);}
  float square(float x){return x*x;}

  float visibleSun(vec3 n,float nl){
    if(!shadows)return 1.;
    vec4 q=shadowMatrix*vec4(pt+n*(.002+.003*(1.-nl)),1.);
    vec3 uv=.5+.5*q.xyz/q.w;
    float seen=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      float d=texture2D(depthMap,uv.xy+vec2(float(i),float(j))/512.).x;
      seen+=step(uv.z-.00097,d);
    }
    return seen/9.;
  }
  float eclipse(vec4 body,vec3 l,float distanceToSun){
    vec3 delta=body.xyz-pt;
    float t=dot(delta,l);
    if(t<0.||t>distanceToSun||body.w<.001)return 1.;
    float rim=.014+.24*t/distanceToSun;
    return smoothstep(body.w-rim,body.w+rim,length(delta-l*t));
  }
  // GGX distribution, Smith masking and Schlick Fresnel. Packed albedos
  // were gamma encoded in Blender. Light and reflection stay linear here.
  vec3 brdf(vec3 n,vec3 v,vec3 l,vec3 albedo,vec3 f0,float rough){
    vec3 h=normalize(l+v);
    float nv=max(dot(n,v),.001),nl=sat(dot(n,l)),nh=sat(dot(n,h));
    float a2=square(rough*rough);
    float d=a2/max(.000001,square(1.+nh*nh*(a2-1.)));
    float k=square(rough+1.)*.125;
    float g=1./(4.*mix(k,1.,nv)*mix(k,1.,nl));
    vec3 f=f0+(1.-f0)*pow(1.-sat(dot(h,v)),5.);
    return nl*((1.-f)*(1.-coat.x)*albedo+f*d*g);
  }
  void main(){
    if(intact<.018)discard;
    vec3 n=normalize(shade)*(gl_FrontFacing?1.:-1.);
    vec3 v=normalize(eye-pt);
    vec3 toLight=star-pt,l=normalize(toLight);
    float d=length(toLight),nl=sat(dot(n,l));
    float visibility=visibleSun(n,nl)*eclipse(ocean,l,d)*eclipse(rings,l,d);
    float rough=clamp(coat.y,.19,.93);
    vec3 albedo=pow(base,vec3(2.2)),f0=mix(vec3(.041),albedo,coat.x);
    float occlusion=.09+.91*ao*ao;
    vec3 ray=toSky*reflect(-v,n);
    vec2 uv=vec2(.5)+ray.xy/(1.35+.98*abs(ray.z));
    vec3 nebula=texture2D(sky,uv,rough*5.).rgb;
    vec3 normalSky=toSky*n;
    float upper=sat(.5+.5*normalSky.y);
    float horizon=pow(1.-sat(dot(n,v)),4.);
    vec3 fill=mix(vec3(.048,.048,.055),vec3(.19,.24,.33),upper);
    vec3 env=fill*(.21+.16*ray.y)+nebula*vec3(.63,.8,1.05);
    vec3 c=occlusion*(albedo*fill*(1.-.59*coat.x)+env*mix(f0,vec3(.76),horizon)*(1.-.65*rough));
    float heat=strength*min(3.6,46./(3.+d*d))*visibility;
    c+=brdf(n,v,l,albedo,f0,rough)*vec3(1.,.88,.714)*heat;
    // Low reflected light from the blue planet and accretion disk.
    vec3 earth=ocean.xyz-pt,fire=well-pt;
    c+=albedo*occlusion*(vec3(.2,.38,.67)*sat(dot(normalize(earth),n))*ocean.w/(.5+dot(earth,earth))
      +vec3(1.,.43,.19)*sat(dot(normalize(fire),n))/(1.+dot(fire,fire)));
    c+=brdf(n,v,v,albedo,f0,max(.45,rough))*.11*energy;
    c+=coat.z*albedo*(.8+1.4*pow(.5+.5*cos(3.4*time+pt.x*4.),12.));
    // Gentle highlight roll-off lets small insulation seams survive.
    c=c/(1.+c);
    gl_FragColor=vec4(mix(vec3(.96,.49,.135),c,smoothstep(.015,.72,intact)),1.);
    #include <colorspace_fragment>
  }`;

export function encounter(group,r,geometries,lighting,worlds){
  const tide=tidalUniforms(),inverse=new T.Quaternion();
  const u={...tide.u,time:{value:0},energy:{value:0},strength:{value:0},
    sky:{value:lighting.sky},depthMap:{value:lighting.depth},shadowMatrix:{value:lighting.matrix},
    shadows:{value:false},toSky:{value:new T.Matrix3()},
    eye:{value:new T.Vector3()},star:{value:new T.Vector3()},well:{value:new T.Vector3()},
    ocean:{value:new T.Vector4()},rings:{value:new T.Vector4()}};
  const material=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
    vertexShader:tidalVertex+`
      attribute vec3 pigment,finish;
      attribute float ambient;
      varying vec3 shade,base,coat,pt;
      varying float intact,ao;
      void main(){
        vec4 q=displace(position);
        intact=q.w;ao=ambient;
        shade=swing(twist,normal);base=pigment;coat=finish;pt=q.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
      }`,
    fragmentShader:hullLight});
  const model=new T.Group();model.scale.setScalar(1.96*r);group.add(model);
  const meshes=Object.entries(geometries).map(([name,geo])=>{
    const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.frustumCulled=false;
    model.add(mesh);return mesh;
  });
  const supple=new Set();
  const dust=tidalDust(model,tide.u,true),tmp=new T.Vector3();
  const {ocean,rings,void:hole}=Object.fromEntries(worlds.map(w=>[w.kind,w]));
  return (time,body,sun,pixels,companion,camera)=>{
    for(const mesh of meshes){
      mesh.visible=mesh.name===body.kind;
      // Once per hull, and only for one that is actually being swallowed.
      if(mesh.visible&&body.stream&&!supple.has(mesh)){
        supple.add(mesh);
        const stiff=mesh.geometry;
        geometries[mesh.name]=mesh.geometry=refine(stiff);stiff.dispose();
      }
    }
    if(!body.stream){
      const roll=body.kind==='asteroid'?time*.25:body.kind==='habitat'?time*.12:.085*Math.sin(time*.65);
      model.rotation.set(.14*Math.sin(.61*time),.24*Math.cos(.44*time),roll+(body.approach?.bank??0)-.29*Math.tanh(body.v.x*.3));
    }
    model.updateMatrix();
    body.pose?.copy(model.quaternion);
    inverse.copy(model.quaternion).invert();
    u.toSky.value.getNormalMatrix(model.matrix).multiplyScalar(model.scale.x);
    const unit=model.scale.x*group.parent.scale.x;
    const local=p=>tmp.subVectors(p,body.p).applyQuaternion(inverse).divideScalar(unit);
    u.eye.value.copy(local(camera));u.star.value.copy(local(sun.p));u.well.value.copy(local(hole.p));
    for(const item of [ocean,rings]){
      const p=local(item.p);
      u[item.kind].value.set(p.x,p.y,p.z,item.phase==='orbit'?item.radius*item.scale/unit:0);
    }
    u.strength.value=sun.lit??sun.scale*(sun.phase==='infall'?Math.exp(-sun.elapsed*2.4):1);
    u.shadows.value=!body.stream&&u.strength.value>.01&&pixels>8&&
      lighting.draw(geometries[body.kind],u.star.value);
    u.time.value=time;u.energy.value=body.excited;
    tide.update(body,model,unit);dust(pixels);
  };
}

// ---- Broken spacecraft ----
// Rock breaks anywhere. A spacecraft comes apart where it was put together, so
// find the panels, dishes, tanks and booms it is made of. Corners with the same
// position belong together even when their colours or normals differ. — Claude Opus 5.6
function assemblies(geometry){
  const xyz=geometry.attributes.position.array,faces=geometry.index.array,count=xyz.length/3;
  const parent=new Int32Array(count),known=new Map();
  const grid=v=>Math.round((v+1.1)*4000);
  for(let i=0;i<count;i++){
    const key=(grid(xyz[3*i])*16384+grid(xyz[3*i+1]))*16384+grid(xyz[3*i+2]),twin=known.get(key);
    parent[i]=twin??i;
    if(twin===undefined)known.set(key,i);
  }
  const root=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
  for(let i=0;i<faces.length;i+=3){
    const a=root(faces[i]);
    parent[root(faces[i+1])]=a;parent[root(faces[i+2])]=a;
  }
  const parts=new Map();
  for(let i=0;i<faces.length;i+=3){
    const key=root(faces[i]);
    if(!parts.has(key))parts.set(key,heap());
    collect(parts.get(key),xyz,faces[i],faces[i+1],faces[i+2]);
  }
  return [...parts.values()];
}
const heap=()=>({min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],faces:[]});
function collect({min,max,faces},xyz,...corners){
  faces.push(...corners);
  for(const i of corners)for(let k=0;k<3;k++){
    const v=xyz[3*i+k];
    if(v<min[k])min[k]=v;
    if(v>max[k])max[k]=v;
  }
}
// Share those parts out between a few pieces, more of them near the blow. Only
// a hull that spans most of the ship is torn, along the edges of its plates. — Claude Opus 5.6
export function salvage(geometries){
  const known=new WeakMap();
  return (kind,plant,random)=>{
    const geometry=geometries[kind];
    if(!geometry?.index)return null;
    if(!known.has(geometry))known.set(geometry,assemblies(geometry));
    const xyz=geometry.attributes.position.array,every=geometry.index.array;
    const seeds=plant(()=>{
      const i=3*every[Math.floor(random()*every.length)];
      return [xyz[i],xyz[i+1],xyz[i+2]];
    });
    const heaps=seeds.map(heap);
    const nearest=(x,y,z)=>{
      let best=0,gap=Infinity;
      seeds.forEach((s,i)=>{const d=(s[0]-x)**2+(s[1]-y)**2+(s[2]-z)**2;if(d<gap){gap=d;best=i;}});
      return heaps[best];
    };
    for(const {min,max,faces} of known.get(geometry)){
      const whole=Math.max(max[0]-min[0],max[1]-min[1],max[2]-min[2])<.8||faces.length<240;
      const home=nearest((min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2);
      for(let i=0;i<faces.length;i+=3){
        const [a,b,c]=[faces[i],faces[i+1],faces[i+2]],middle=k=>(xyz[3*a+k]+xyz[3*b+k]+xyz[3*c+k])/3;
        collect(whole?home:nearest(middle(0),middle(1),middle(2)),xyz,a,b,c);
      }
    }
    return heaps.filter(({faces})=>faces.length);
  };
}

const scrapVertex=tidalStretch+/* glsl */`
  attribute vec3 pigment,finish;
  attribute float ambient;
  uniform vec3 heart;
  uniform vec4 strike;
  varying vec3 shade,base,coat,pt;
  varying float intact,ao,scorch;
  void main(){
    vec3 far=position-strike.xyz;
    intact=1.;ao=ambient;shade=normal;base=pigment;coat=finish;pt=position;
    scorch=strike.w*exp(-5.*dot(far,far));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(stretch(position-heart),1.);
  }`;
const scrapFragment=hullLight.replace('void main(){','void hull(){')+/* glsl */`
  varying float scorch;
  uniform float embers,bare;
  void main(){
    hull();
    // Now that it is open we can see in. There is no paint on the inside. A
    // dish is a single sheet and shows its back all along, so ease this in or
    // it changes colour in one frame.
    if(!gl_FrontFacing){
      vec3 raw=vec3(dot(gl_FragColor.rgb,vec3(.3,.5,.2)))*vec3(.46,.44,.42);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,raw,bare);
    }
    float hot=1.3*scorch-1.2*(1.-embers);
    gl_FragColor.rgb=gl_FragColor.rgb*(1.-.8*min(1.,scorch))
      +vec3(1.1,.36,.06)*smoothstep(.05,.6,hot)+vec3(.1,.5,.3)*smoothstep(.5,1.1,hot);
  }`;

// Every piece draws its own triangles of the one hull, so breaking a ship
// copies no corners and it looks exactly as it did a moment before. — Claude Opus 5.6
export function brokenShips(space,geometries,lighting){
  const spare=[],inverse=new T.Quaternion(),turn=new T.Matrix4(),towards=new T.Vector3();
  function build(){
    const u={time:{value:0},energy:{value:0},strength:{value:0},embers:{value:1},bare:{value:0},
      sky:{value:lighting.sky},depthMap:{value:lighting.depth},shadowMatrix:{value:lighting.matrix},
      shadows:{value:false},toSky:{value:new T.Matrix3()},
      eye:{value:new T.Vector3()},star:{value:new T.Vector3()},well:{value:new T.Vector3()},
      ocean:{value:new T.Vector4()},rings:{value:new T.Vector4()},
      heart:{value:new T.Vector3()},strike:{value:new T.Vector4()},strain:{value:new T.Vector4(1,0,0,0)}};
    const mesh=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
      vertexShader:scrapVertex,fragmentShader:scrapFragment}));
    mesh.frustumCulled=false;mesh.visible=false;space.add(mesh);
    return {mesh,u};
  }
  spare.push(build());
  // The corners are shared with the whole ship. Let go of them first, or
  // clearing up one piece would take them away from everything else. — Claude Opus 5.6
  function clear(geometry){
    for(const name of Object.keys(geometry.attributes))geometry.deleteAttribute(name);
    geometry.dispose();
  }
  return piece=>{
    const item=spare.pop()??build(),{mesh,u}=item,geometry=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(geometries[piece.kind].attributes))geometry.setAttribute(name,attribute);
    geometry.setIndex(piece.faces);
    clear(mesh.geometry);mesh.geometry=geometry;mesh.visible=true;
    u.heart.value.copy(piece.heart);u.strike.value.set(...piece.wound.at,piece.wound.depth);
    const local=(p,out)=>out.subVectors(p,piece.p).applyQuaternion(inverse).divideScalar(piece.size);
    return {
      paint(sun,eye,scale,time,hole){
        mesh.position.copy(piece.p);mesh.quaternion.copy(piece.q);mesh.scale.setScalar(piece.size);
        inverse.copy(piece.q).conjugate();
        u.toSky.value.setFromMatrix4(turn.makeRotationFromQuaternion(piece.q));
        local(eye,u.eye.value).add(piece.heart);
        local(sun.p,u.star.value).add(piece.heart);
        local(hole.p,u.well.value).add(piece.heart);
        u.strength.value=sun.lit??(sun.phase==='gone'?0:sun.scale);
        u.time.value=time;u.embers.value=piece.heat;u.bare.value=1-Math.exp(-3*piece.age);
        if(piece.well)local(piece.well.p,towards).normalize();else towards.set(1,0,0);
        u.strain.value.set(towards.x,towards.y,towards.z,piece.strain);
      },
      release(){mesh.visible=false;clear(mesh.geometry);spare.push(item);}
    };
  };
}
