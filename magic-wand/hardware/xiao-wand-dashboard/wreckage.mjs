// Ethan: "if you like kind of crash planets and objects into each other, they
// should break up into parts, like a demolition simulation, like realistic
// parts that are in physics objects ... almost a realistic way."
//
// So nothing in here is an effect that plays back. A blow cuts the body itself
// into solid pieces, small where it was struck and large on the far side, and
// they fit each other exactly. Each piece gets its share of the mass, a centre
// and a resistance to turning, all worked out from its shape. From then on it
// is an ordinary thing in the sky. It tumbles, knocks into others, falls, can
// be caught and thrown, and breaks again if it hits something hard enough.
import {Vector3,Quaternion,Matrix3,Matrix4,IcosahedronGeometry} from '../../../docs/lib/three-0.185.1/three.module.min.js';

const TAU=2*Math.PI;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

// The most pieces there can ever be, however much gets smashed at once. — Claude Opus 5.6
export const limit=64;
// Splinters below this volume, in body radii cubed, are left to the dust. — Claude Opus 5.6
const splinter=.0016;
const maxSpeed=12,maxSpin=9;

// ---- Cutting solids ----
// A solid is a list of flat faces, each a list of corners going anticlockwise
// seen from outside. A cut keeps the side where n·p is at most d. The face it
// leaves remembers the cut, so the picture of a piece can be drawn from it.

// Two directions across a plane, turning anticlockwise about its normal. — Claude Opus 5.6
function axes([x,y,z]){
  const s=Math.abs(y)<.9?[-z,0,x]:[0,z,-y],l=Math.hypot(s[0],s[1],s[2]);
  for(let k=0;k<3;k++)s[k]/=l;
  return [s,[y*s[2]-z*s[1],z*s[0]-x*s[2],x*s[1]-y*s[0]]];
}
function trim(face,{n,d},rim=null){
  const next=[];
  for(let i=0;i<face.length;i++){
    const p=face[i],q=face[(i+1)%face.length],a=dot(n,p)-d,b=dot(n,q)-d;
    if(a<=0)next.push(p);
    if(a*b<0){
      const t=a/(a-b),x=[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])];
      next.push(x);rim?.push(x);
    }
  }
  return next;
}
function slice(solid,cut){
  const kept=[],rim=[];
  for(const face of solid){
    const next=trim(face,cut,rim);
    if(next.length>2){next.cut=face.cut;kept.push(next);}
  }
  if(rim.length<3)return kept;
  const [s,t]=axes(cut.n),centre=[0,1,2].map(k=>rim.reduce((sum,p)=>sum+p[k],0)/rim.length);
  const angle=p=>{const v=[p[0]-centre[0],p[1]-centre[1],p[2]-centre[2]];return Math.atan2(dot(v,t),dot(v,s));};
  // Every point turns up twice, once from the face on either side of it.
  const lid=[];
  for(const {p} of rim.map(p=>({p,a:angle(p)})).sort((one,two)=>one.a-two.a)){
    if(!lid.length||gap(lid.at(-1),p)>1e-6&&gap(lid[0],p)>1e-6)lid.push(p);
  }
  if(lid.length>2){lid.cut=cut;kept.push(lid);}
  return kept;
}

const balls=new Map();
function ball(detail,size){
  const key=detail+'/'+size;
  if(!balls.has(key)){
    const xyz=new IcosahedronGeometry(size,detail).attributes.position.array,faces=[];
    for(let i=0;i<xyz.length;i+=9)faces.push([0,3,6].map(k=>[xyz[i+k],xyz[i+k+1],xyz[i+k+2]]));
    balls.set(key,faces);
  }
  return balls.get(key);
}
function box(min,max){
  const [x,y,z]=min.map((v,k)=>{
    // A solar panel is almost flat. Give it enough thickness to weigh.
    const spare=Math.max(0,.05-(max[k]-v))/2;
    return [v-spare,max[k]+spare];
  });
  const at=(i,j,k)=>[x[i],y[j],z[k]];
  return [
    [at(1,0,0),at(1,1,0),at(1,1,1),at(1,0,1)],[at(0,0,0),at(0,0,1),at(0,1,1),at(0,1,0)],
    [at(0,1,0),at(0,1,1),at(1,1,1),at(1,1,0)],[at(0,0,0),at(1,0,0),at(1,0,1),at(0,0,1)],
    [at(0,0,1),at(1,0,1),at(1,1,1),at(0,1,1)],[at(0,0,0),at(0,1,0),at(1,1,0),at(1,0,0)]
  ];
}

// Choose the middles of the pieces. Cracks crowd together near the blow. A
// light one leaves most of the body as a single lump, and a heavy one reaches
// right through it. — Claude Opus 5.6
function plant(random,strike,count,reach,grain,somewhere,first){
  const seeds=[first];
  for(let tries=0;tries<900&&seeds.length<count;tries++){
    const p=somewhere(),far=gap(p,strike);
    if(random()>Math.exp(-far/reach))continue;
    if(seeds.some(s=>gap(s,p)<.17*grain+.2*far))continue;
    seeds.push(p);
  }
  return seeds;
}
// Everything nearer to one middle than to any other is one piece. Neighbours
// share the very same cut, facing opposite ways, so nothing is lost between. — Claude Opus 5.6
export function crack(solid,seeds){
  return seeds.map(s=>{
    let cell=solid;
    for(const o of seeds.filter(o=>o!==s).sort((a,b)=>gap(a,s)-gap(b,s))){
      const r=gap(o,s),n=[(o[0]-s[0])/r,(o[1]-s[1])/r,(o[2]-s[2])/r];
      cell=slice(cell,{n,d:(dot(n,s)+dot(n,o))/2});
      if(cell.length<4)return null;
    }
    return {solid:cell,cuts:[...new Set(cell.map(face=>face.cut).filter(Boolean))]};
  }).filter(Boolean);
}

// Volume, centre of mass and resistance to turning, summed exactly over the
// tetrahedra between the origin and each face. — Claude Opus 5.6
export function measure(solid,shape=[1,1,1]){
  const corners=[],known=new Map();
  let planes=[];
  for(const face of solid){
    const side=[];
    for(const p of face){
      const key=Math.round(p[0]*1e5)+','+Math.round(p[1]*1e5)+','+Math.round(p[2]*1e5);
      let i=known.get(key);
      if(i===undefined){
        known.set(key,i=corners.length);
        corners.push(new Vector3(p[0]*shape[0],p[1]*shape[1],p[2]*shape[2]));
      }
      if(!side.includes(i))side.push(i);
    }
    if(side.length>2)planes.push({side,n:new Vector3(),d:0});
  }
  let volume=0,xx=0,yy=0,zz=0,xy=0,yz=0,zx=0;
  const heart=new Vector3(),s=new Vector3();
  for(const {side} of planes)for(let i=1;i<side.length-1;i++){
    const a=corners[side[0]],b=corners[side[i]],c=corners[side[i+1]];
    const v=a.dot(s.crossVectors(b,c))/6,w=v/20;
    s.copy(a).add(b).add(c);
    volume+=v;heart.addScaledVector(s,v/4);
    xx+=w*(a.x*a.x+b.x*b.x+c.x*c.x+s.x*s.x);xy+=w*(a.x*a.y+b.x*b.y+c.x*c.y+s.x*s.y);
    yy+=w*(a.y*a.y+b.y*b.y+c.y*c.y+s.y*s.y);yz+=w*(a.y*a.z+b.y*b.z+c.y*c.z+s.y*s.z);
    zz+=w*(a.z*a.z+b.z*b.z+c.z*c.z+s.z*s.z);zx+=w*(a.z*a.x+b.z*b.x+c.z*c.x+s.z*s.x);
  }
  const per=1/Math.max(1e-12,volume),{x,y,z}=heart.multiplyScalar(per);
  xx=xx*per-x*x;yy=yy*per-y*y;zz=zz*per-z*z;xy=xy*per-x*y;yz=yz*per-y*z;zx=zx*per-z*x;
  // Per unit of mass and for a body one unit across, so size comes in later.
  const inertia=new Matrix3().set(yy+zz,-xy,-zx, -xy,xx+zz,-yz, -zx,-yz,xx+yy);
  let far=0,girth=0;
  for(const p of corners){p.sub(heart);far=Math.max(far,p.length());girth+=p.length()/corners.length;}
  planes=planes.filter(plane=>{
    const {side,n}=plane;
    side.forEach((i,k)=>{
      const p=corners[i],q=corners[side[(k+1)%side.length]];
      n.x+=(p.y-q.y)*(p.z+q.z);n.y+=(p.z-q.z)*(p.x+q.x);n.z+=(p.x-q.x)*(p.y+q.y);
    });
    if(n.length()<1e-6)return false;
    plane.d=n.normalize().dot(corners[side[0]]);
    return true;
  });
  return {volume,heart,inertia,ease:inertia.clone().invert(),corners,planes,far,girth};
}

// ---- The picture of one piece ----
// The outside comes from a fine sphere cut along the same planes. It keeps
// its place on the old planet, so the shader can carry the same coastline or
// cloud belt right up to the break. Cut faces get rows of points across them,
// because the shader bends every piece with one shared crumple. Without that
// a broken world looked like sliced fruit. — Claude Opus 5.6
let globe=null;
function skin(){
  if(globe)return globe;
  const at=new IcosahedronGeometry(1,15).attributes.position.array,count=at.length/9;
  const middle=new Float64Array(3*count);
  let spread=0;
  for(let t=0;t<count;t++){
    for(let k=0;k<3;k++)middle[3*t+k]=(at[9*t+k]+at[9*t+3+k]+at[9*t+6+k])/3;
    for(let c=0;c<3;c++)spread=Math.max(spread,Math.hypot(...[0,1,2].map(k=>at[9*t+3*c+k]-middle[3*t+k])));
  }
  return globe={at,count,middle,spread:spread+1e-5};
}
export function carve(cuts){
  const {at,count,middle,spread}=skin(),position=[],cut=[],index=[];
  const flat=new Float64Array(4*cuts.length);
  cuts.forEach(({n,d},i)=>flat.set([n[0],n[1],n[2],d],4*i));
  for(let t=0;t<count;t++){
    const x=middle[3*t],y=middle[3*t+1],z=middle[3*t+2];
    let outside=false,crossed=null;
    for(let i=0;i<flat.length;i+=4){
      const s=flat[i]*x+flat[i+1]*y+flat[i+2]*z-flat[i+3];
      if(s>spread){outside=true;break;}
      if(s>-spread)(crossed??=[]).push(cuts[i/4]);
    }
    if(outside)continue;
    let face=[0,3,6].map(k=>[at[9*t+k],at[9*t+k+1],at[9*t+k+2]]);
    for(const c of crossed||[]){face=trim(face,c);if(face.length<3)break;}
    if(face.length<3)continue;
    const first=position.length/3;
    for(const p of face){position.push(p[0],p[1],p[2]);cut.push(0,0,0);}
    for(let i=1;i<face.length-1;i++)index.push(first,first+i,first+i+1);
  }
  for(const c of cuts){
    const {n,d}=c;
    if(Math.abs(d)>.9985)continue;
    // The plane meets the ball in a circle. The other cuts trim that down.
    const wide=Math.sqrt(1-d*d),[s,t]=axes(n),sides=Math.max(16,Math.ceil(TAU*wide/.055));
    let face=Array.from({length:sides},(_,i)=>{
      const u=wide*Math.cos(i/sides*TAU),v=wide*Math.sin(i/sides*TAU);
      return [0,1,2].map(k=>n[k]*d+s[k]*u+t[k]*v);
    });
    for(const other of cuts){
      if(other!==c)face=trim(face,other);
      if(face.length<3)break;
    }
    if(face.length<3)continue;
    const edge=[];
    face.forEach((p,i)=>{
      const q=face[(i+1)%face.length],steps=Math.max(1,Math.ceil(gap(p,q)/.09));
      for(let j=0;j<steps;j++)edge.push([0,1,2].map(k=>p[k]+(q[k]-p[k])*j/steps));
    });
    const m=edge.length,centre=[0,1,2].map(k=>edge.reduce((sum,p)=>sum+p[k],0)/m);
    const rows=clamp(Math.ceil(Math.max(...edge.map(p=>gap(p,centre)))/.13),1,5),first=position.length/3;
    for(let row=0;row<rows;row++)for(const p of edge){
      const f=1-row/rows;
      for(let k=0;k<3;k++){position.push(centre[k]+(p[k]-centre[k])*f);cut.push(n[k]);}
    }
    position.push(...centre);cut.push(...n);
    for(let row=0;row<rows;row++)for(let i=0;i<m;i++){
      const a=first+row*m+i,b=first+row*m+(i+1)%m;
      if(row===rows-1)index.push(a,b,first+rows*m);
      else index.push(a,b,b+m,a,b+m,a+m);
    }
  }
  return {position,cut,index};
}

// ---- Pieces in motion ---- — Claude Opus 5.6
const even=[1,1,1];
// The Blender asteroid is a long potato lying at an angle inside its hull. — Claude Opus 5.6
const boulder=[.94,.65,.6],lie=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(.894,-.229,.384),new Vector3(.447,.458,-.768),new Vector3(0,.858,.512))).normalize();
// Stands in for a spacecraft whose own parts are not loaded. — Claude Opus 5.6
const spares=[{min:[-.42,-.2,-.2],max:[.02,.2,.2]},{min:[.03,-.17,-.17],max:[.46,.17,.17]},
  {min:[-.2,.21,-.03],max:[.1,.92,.03]},{min:[-.2,-.92,-.03],max:[.1,-.21,.03]},{min:[-.62,-.12,-.12],max:[-.43,.12,.12]}];
// How hot the inside starts, for gas, rock, ice, molten, haze and living worlds. — Claude Opus 5.6
const warmth=[1,.85,.62,1,.92,1];

export function wreckage(random,{dismantle=null,feed=()=>{}}={}){
  const pieces=[],rings=[],breaks=[];
  const between=(a,b)=>a+(b-a)*random();
  let tick=0,wrecks=0,grip=null;
  const back=new Quaternion(),hop=new Quaternion();
  const line=new Vector3(),way=new Vector3(),spot=new Vector3(),centre=new Vector3();
  const lever=new Vector3(),turned=new Vector3(),swing=new Vector3(),force=new Vector3();
  const rel=new Vector3(),rub=new Vector3(),tmp=new Vector3();
  const nearest={depth:0,owner:null,face:0};

  // Keep angular momentum rather than spin. An uneven piece then wobbles and
  // flips over by itself as it turns, the way a thrown phone does. — Claude Opus 5.6
  function turning(b,momentum,out){
    return out.copy(momentum).applyQuaternion(back.copy(b.q).conjugate()).applyMatrix3(b.ease)
      .applyQuaternion(b.q).multiplyScalar(1/(b.mass*b.size*b.size));
  }
  function resize(b){b.size=b.base*b.scale;b.reach=b.far*b.size;b.radius=b.girth*b.size;}
  function melt(b,amount){
    const left=b.scale-amount;
    if(left<.2){b.phase='gone';return;}
    const ratio=left/b.scale;
    b.scale=left;b.mass*=ratio**3;b.L.multiplyScalar(ratio**5);resize(b);
  }
  function add(part,fields){
    const {corners,planes,inertia,ease,heart,far,girth}=part;
    const b={shard:true,phase:'orbit',scale:1,hit:0,excited:0,age:0,stamp:-1,strain:0,well:null,free:false,
      corners,planes,inertia,ease,heart,far,girth,points:corners.map(()=>new Vector3()),
      normals:planes.map(()=>new Vector3()),offsets:new Float64Array(planes.length),
      L:new Vector3(),spin:new Vector3(),stray:0,shy:0,moon:false,...fields};
    resize(b);
    b.stay??=between(9,14)+30*b.radius;
    pieces.push(b);
    return b;
  }
  // Make way by clearing the smallest pieces. It happens under the flash of
  // the next impact, and a few pixels of grit are the least missed. — Claude Opus 5.6
  function room(count){
    while(pieces.length+count>limit){
      let least=-1;
      pieces.forEach((b,i)=>{if(b!==grip&&(least<0||b.radius<pieces[least].radius))least=i;});
      if(least<0)return;
      pieces[least].phase='gone';pieces.splice(least,1);
    }
  }

  // Send the parts of one body on their way. The body's own motion and spin
  // carry on in every part. On top of that the shock drives them apart, hardest
  // beside the blow, and throws them the way the other body was sliding. That
  // extra motion is balanced so it adds no momentum or spin to the whole, and
  // its energy comes out of what the collision lost. — Claude Opus 5.6
  function scatter(parts,{mass,size,q,p,v,spin,anchor,blow,push,across,speed},common){
    room(parts.length);
    const all=parts.reduce((sum,part)=>sum+part.weight,0),middle=new Vector3();
    for(const part of parts){
      part.mass=mass*part.weight/all;
      middle.addScaledVector(part.heart,part.mass/mass);
    }
    const inward=q.clone().conjugate(),turn=spin.clone().applyQuaternion(inward);
    const drift=new Vector3(),twirl=new Vector3(),whole=new Matrix3().set(0,0,0,0,0,0,0,0,0),sum=whole.elements;
    for(const part of parts){
      const out=part.heart.clone().sub(middle),from=part.heart.clone().sub(blow),far=from.length();
      const near=Math.exp(-1.1*far)*between(.8,1.2),side=out.clone().addScaledVector(push,-out.dot(push));
      part.r=out.clone().multiplyScalar(size);
      part.fling=from.multiplyScalar(near/Math.max(.05,far)).addScaledVector(side,.9*near)
        .addScaledVector(out,.22).addScaledVector(across,1.3*near);
      // The edge nearer the blow is pushed harder, which sets a piece turning.
      part.whirl=new Vector3(between(-.7,.7),between(-.7,.7),between(-.7,.7))
        .addScaledVector(tmp.crossVectors(push,side),2.4).multiplyScalar(near/size);
      drift.addScaledVector(part.fling,part.mass/mass);
    }
    for(const {mass:m,r,fling,whirl,inertia} of parts){
      const k=m*size*size,g=inertia.elements,x=[r.x,r.y,r.z],rr=r.lengthSq();
      fling.sub(drift);
      twirl.addScaledVector(tmp.crossVectors(r,fling),m).addScaledVector(tmp.copy(whirl).applyMatrix3(inertia),k);
      for(let i=0;i<3;i++)for(let j=0;j<3;j++)sum[3*j+i]+=m*((i===j?rr:0)-x[i]*x[j])+k*g[3*j+i];
    }
    twirl.applyMatrix3(whole.invert());
    let energy=0;
    for(const {mass:m,r,fling,whirl,inertia} of parts){
      fling.sub(tmp.crossVectors(twirl,r));whirl.sub(twirl);
      energy+=m*fling.lengthSq()+m*size*size*whirl.dot(tmp.copy(whirl).applyMatrix3(inertia));
    }
    const gain=speed*Math.sqrt(mass/Math.max(1e-9,energy));
    const carried=middle.clone().sub(anchor).multiplyScalar(size).applyQuaternion(q);
    const base=v.clone().add(tmp.crossVectors(spin,carried));
    return parts.map(part=>{
      const {r,fling,whirl,inertia,mass:m}=part;
      const b=add(part,{...common,...part.own,mass:m,base:size,q:q.clone(),
        p:part.heart.clone().sub(anchor).multiplyScalar(size).applyQuaternion(q).add(p),
        v:fling.multiplyScalar(gain).add(tmp.crossVectors(turn,r)).applyQuaternion(q).add(base)});
      b.stray=b.v.distanceTo(base);
      b.L.copy(turn).addScaledVector(whirl,gain).applyMatrix3(inertia).applyQuaternion(q).multiplyScalar(m*size*size);
      turning(b,b.L,b.spin);
      return b;
    });
  }

  // Break a whole body. `way` is the direction it was pushed, `slide` how the
  // other one was crossing its surface (0 to 1 long), `power` how far past the
  // breaking point the blow was, and `was` its velocity just beforehand. — Claude Opus 5.6
  function smash(body,{way:pushed,slide,power,loss,was},held=null){
    grip=held;
    const rock=body.kind==='asteroid',ship=!!body.hull&&!rock,shape=rock?boulder:even;
    const size=body.radius*body.scale*(body.hull?1.96:1),q=body.pose.clone();
    if(rock)q.multiply(lie);
    const inward=q.clone().conjugate();
    const push=pushed.clone().applyQuaternion(inward),across=slide.clone().applyQuaternion(inward);
    const blow=push.clone().negate();
    if(ship)blow.multiplyScalar(body.radius*body.scale/size);
    else blow.set(blow.x/shape[0],blow.y/shape[1],blow.z/shape[2]).normalize();
    const strike=blow.toArray(),graze=Math.min(1,across.length());
    const family=body.kind==='ocean'?5:body.kind==='rings'?0:body.look?.paint?.family??1;
    let parts;
    if(ship){
      // Panels, dishes and tanks come off whole. See salvage in visitors.mjs.
      const count=clamp(Math.round(4+2.6*power),5,12);
      const heaps=dismantle?.(body.kind,some=>plant(random,strike,count,.5+.4*power,.9,some,some()),random)||spares;
      parts=heaps.map(({min,max,faces=null})=>{
        const made=measure(box(min,max));
        return {...made,weight:(made.volume+.0004)**.6,own:{faces,solid:null,cuts:null}};
      });
    }else{
      // A glancing blow bites off one side. Most of the world carries on.
      const count=clamp(Math.round((5+4.5*power)*(.62+1.3*body.radius)),6,22);
      const reach=(.35+.45*(power-1))*(1-.45*graze);
      const inside=()=>{
        const r=Math.cbrt(random()),h=2*random()-1,a=TAU*random(),w=Math.sqrt(1-h*h)*r;
        return [w*Math.cos(a),w*Math.sin(a),h*r];
      };
      const seeds=plant(random,strike,count,reach,1,inside,strike.map(v=>-.3*v));
      parts=crack(ball(1,1.03),seeds).map(({solid,cuts})=>{
        const made=measure(solid,shape);
        return {...made,weight:made.volume,own:{faces:null,solid,cuts}};
      }).filter(part=>part.volume>splinter);
    }
    const wreck=++wrecks,depth=clamp(.35+.25*power,0,1);
    const common={kind:body.kind,look:body.look,wreck,shape,generation:0,gas:!body.hull&&family===0,
      heat:rock?.3:ship?.8:warmth[family],shy:ship?.45:0,wound:{at:strike,depth},bruise:null};
    const made=scatter(parts,{mass:body.mass,size,q,p:body.p,v:body.v,spin:body.spin,anchor:new Vector3(),
      blow:new Vector3(strike[0]*shape[0],strike[1]*shape[1],strike[2]*shape[2]),push,across,
      speed:clamp(.45*Math.sqrt(2*loss/body.mass),.3,2.1)},common);
    // Nothing holds the rings or the moon any more. Neither was hit, so both
    // keep the speed they had.
    if(body.kind==='rings'||body.look?.paint?.ring){
      rings.push({age:0,kind:body.kind,look:body.look,size,q:q.clone(),p:body.p.clone(),v:was.clone(),
        strike,depth,excited:body.excited});
      if(rings.length>2)rings.shift();
    }
    if(body.moon){
      room(1);
      const {p,v,q:facing,size:width}=body.moon,part=measure(ball(1,1.03));
      add(part,{...common,shape:even,wreck:++wrecks,generation:1,gas:false,heat:0,shy:0,moon:true,
        wound:{at:strike,depth:0},faces:null,solid:ball(1,1.03),cuts:[],base:width,q:facing.clone(),
        mass:Math.max(.004,body.mass*(width/size)**3),p:p.clone(),v:was.clone().add(v)});
    }
    return made;
  }

  // A piece that hits something hard breaks along new cracks from that spot. — Claude Opus 5.6
  function split({b,at,way:to,closing}){
    if(b.phase!=='orbit')return;
    const {shape}=b,inward=b.q.clone().conjugate();
    const flat=v=>[v.x/shape[0],v.y/shape[1],v.z/shape[2]];
    const blow=at.clone().sub(b.p).applyQuaternion(inward).multiplyScalar(1/b.size).add(b.heart);
    const inside=()=>{
      // Any mixture of its corners lies within it.
      const p=new Vector3();let sum=0;
      for(let i=0;i<4;i++){
        const w=random()+.02;sum+=w;
        p.addScaledVector(b.corners[Math.floor(random()*b.corners.length)],w);
      }
      return flat(p.multiplyScalar(1/sum).add(b.heart));
    };
    const count=clamp(Math.round(1.5+4*b.girth+.35*closing),2,6);
    const seeds=plant(random,flat(blow),count,.9*b.girth+.1,b.girth,inside,flat(b.heart));
    const parts=crack(b.solid,seeds).map(({solid,cuts})=>{
      const made=measure(solid,shape);
      return {...made,weight:made.volume,own:{solid,cuts}};
    }).filter(part=>part.volume>splinter*.4);
    if(parts.length<2)return;
    b.phase='gone';pieces.splice(pieces.indexOf(b),1);
    const children=scatter(parts,{mass:b.mass,size:b.size,q:b.q,p:b.p,v:b.v,spin:b.spin,anchor:b.heart,blow,
      push:to.clone().negate().applyQuaternion(inward),across:new Vector3(),speed:clamp(.16*closing,.25,1.4)},
      {kind:b.kind,look:b.look,wreck:b.wreck,shape,generation:b.generation+1,gas:b.gas,moon:b.moon,faces:null,
        heat:Math.max(b.heat,Math.min(.75,.12*closing)),wound:b.wound,bruise:{at:flat(blow),depth:.6}});
    for(const child of children){
      child.v.clampLength(0,maxSpeed);
      limitSpin(child);
    }
  }

  // Where its corners and faces are at this moment. — Claude Opus 5.6
  function settle(b){
    if(b.stamp===tick)return;
    b.stamp=tick;
    b.corners.forEach((p,i)=>b.points[i].copy(p).multiplyScalar(b.size).applyQuaternion(b.q).add(b.p));
    b.planes.forEach(({n,d},i)=>{b.offsets[i]=d*b.size+b.normals[i].copy(n).applyQuaternion(b.q).dot(b.p);});
  }
  // Whole worlds are balls. Only a piece needs its exact shape to turn.
  const moving=(b,at,out)=>b.shard?out.crossVectors(b.spin,lever.subVectors(at,b.p)).add(b.v):out.copy(b.v);
  function give(b,at,along){
    if(!b.shard)return 1/b.mass;
    turned.crossVectors(lever.subVectors(at,b.p),along);
    return 1/b.mass+turned.dot(turning(b,turned,swing));
  }
  function knock(b,at,sign){
    b.v.addScaledVector(force,sign/b.mass);
    turned.crossVectors(lever.subVectors(at,b.p),force);
    if(b.shard){b.L.addScaledVector(turned,sign);turning(b,b.L,b.spin);}
    else{b.spin.addScaledVector(turned,sign/(.4*b.mass*b.radius*b.radius)).clampLength(0,7);b.v.clampLength(0,15);}
  }
  // Equal and opposite impulses at the point of contact. `along` points from
  // the first to the second. Friction can stop the sliding but never reverse it. — Claude Opus 5.6
  function collide(one,two,at,along,bounce,friction){
    moving(one,at,rel).sub(moving(two,at,rub));
    const closing=rel.dot(along);
    if(closing<=0)return 0;
    const j=(1+(closing<.12?0:bounce))*closing/(give(one,at,along)+give(two,at,along));
    rub.copy(rel).addScaledVector(along,-closing);
    force.copy(along).multiplyScalar(j);
    const sliding=rub.length();
    if(sliding>1e-5){
      rub.multiplyScalar(1/sliding);
      force.addScaledVector(rub,Math.min(friction*j,sliding/(give(one,at,rub)+give(two,at,rub))));
    }
    knock(one,at,-1);knock(two,at,1);
    return closing;
  }
  function suffer(b,at,to,closing){
    if(closing>.8)b.heat=Math.min(1,b.heat+.05*closing);
    if(closing>3.4&&b!==grip&&b.solid&&b.generation<2&&b.reach>.09&&b.age>.1)
      breaks.push({b,at:at.clone(),way:to.clone(),closing});
  }

  // Two convex solids are apart if either has a face with all of the other in
  // front of it. If not, push along the face that is closest to being one. — Claude Opus 5.6
  function clear(one,two){
    for(let k=0;k<one.normals.length;k++){
      const n=one.normals[k];
      let low=Infinity;
      for(const p of two.points){const s=n.dot(p);if(s<low)low=s;}
      low-=one.offsets[k];
      if(low>0)return true;
      if(low>nearest.depth){nearest.depth=low;nearest.owner=one;nearest.face=k;}
    }
    return false;
  }
  function meet(a,b,r){
    if(a.wreck===b.wreck&&a.age<a.shy)return;
    settle(a);settle(b);
    way.copy(line).multiplyScalar(1/Math.max(1e-6,r));
    let front=-Infinity,rear=Infinity;
    for(const p of a.points)front=Math.max(front,way.dot(p));
    for(const p of b.points)rear=Math.min(rear,way.dot(p));
    if(rear>front)return;
    nearest.depth=-Infinity;
    if(clear(a,b)||clear(b,a))return;
    const {owner,face,depth}=nearest,other=owner===a?b:a,{side}=owner.planes[face];
    way.copy(owner.normals[face]);
    // Press on the middle of whichever patch is smaller. A corner is a patch
    // too. Two flat faces then meet squarely instead of tipping each other.
    const level=owner.offsets[face]+depth+.006;
    let count=0,wide=0,own=0;
    spot.set(0,0,0);centre.set(0,0,0);
    for(const p of other.points)if(way.dot(p)<level){spot.add(p);count++;}
    spot.multiplyScalar(1/count);
    for(const p of other.points)if(way.dot(p)<level)wide=Math.max(wide,p.distanceTo(spot));
    for(const i of side)centre.addScaledVector(owner.points[i],1/side.length);
    for(const i of side)own=Math.max(own,owner.points[i].distanceTo(centre));
    if(own<wide)spot.copy(centre);
    if(owner===b)way.negate();
    const deep=-depth-.0015;
    if(deep>0){
      const move=Math.min(.004,.3*deep)/(a.mass+b.mass);
      a.p.addScaledVector(way,-move*b.mass);b.p.addScaledVector(way,move*a.mass);
    }
    const closing=collide(a,b,spot,way,.22,.5);
    if(a.mass<b.mass)suffer(a,spot,way,closing);
    else suffer(b,spot,way.negate(),closing);
  }

  // A piece and something that is still whole. What it is made of decides. — Claude Opus 5.6
  function visit(b,o,dt){
    line.subVectors(o.p,b.p);
    const r=Math.max(1e-6,line.length());
    if(o.axis){
      const mu=.28*o.mass;
      if(r<o.radius*1.02){
        b.phase='gone';b.well=o;
        o.hit=Math.max(o.hit,Math.min(.5,.12+.9*b.mass));
        // Crumbs only make it flicker. A proper meal lights the jets.
        o.meal=(o.meal||0)+b.mass;
        if(o.meal>.22){o.meal=0;feed(o);}
        return;
      }
      b.v.addScaledVector(line,mu*dt/Math.pow(r*r+.05,1.5));
      const deep=clamp(1-(r-o.radius)/(2.4*o.radius),0,1);
      if(deep>0){
        // The disc sweeps it round, a little too slowly to stay in orbit. It
        // glows, and the hole draws it out towards itself.
        const speed=.76*Math.sqrt(mu/r)*(o.axis.turn<0?-1:1);
        tmp.set(line.y,-line.x,0).multiplyScalar(speed/r).add(o.v);
        if(b!==grip)b.v.lerp(tmp,1-Math.exp(-dt*2.4*deep));
        b.heat=Math.max(b.heat,.95*deep);b.strain=1.7*deep*deep;b.well=o;
      }
      return;
    }
    const pull=.154*dt/Math.pow(r*r+.38,1.5);
    b.v.addScaledVector(line,pull*o.mass);o.v.addScaledVector(line,-pull*b.mass);
    if(o.kind==='cloud'||o.kind==='spiral'||o.kind==='whorl'){
      // Straight through gas and stars, slowing a little and stirring them.
      const overlap=1-r/(o.radius+.4*b.radius);
      if(overlap<=0)return;
      const share=1-Math.exp(-1.2*dt*overlap);
      rel.subVectors(o.v,b.v);
      b.v.addScaledVector(rel,share);o.v.addScaledVector(rel,-share*b.mass/o.mass);
      if(o.kind==='cloud')o.hit=Math.max(o.hit,Math.min(.4,.1*rel.length()*overlap));
      return;
    }
    if(o.kind==='star'||o.kind==='sun'){
      // Rock melts long before it lands, and nothing comes out again.
      const close=r/Math.max(.05,o.radius);
      if(close<.95){b.phase='gone';o.hit=Math.max(o.hit,Math.min(.6,.14+b.mass));}
      else if(close<2.8){
        const heat=(2.8-close)/1.85;
        b.heat=Math.max(b.heat,heat);melt(b,.7*heat*heat*dt);
      }
      return;
    }
    if(r>o.radius+b.reach)return;
    // The closest point of the piece, found by stepping back from the middle
    // of the world through each face that is still in the way.
    settle(b);spot.copy(o.p);
    for(let pass=0;pass<8;pass++){
      let worst=1e-6,face=-1;
      for(let k=0;k<b.normals.length;k++){
        const over=b.normals[k].dot(spot)-b.offsets[k];
        if(over>worst){worst=over;face=k;}
      }
      if(face<0)break;
      spot.addScaledVector(b.normals[face],-worst);
    }
    way.subVectors(o.p,spot);
    let far=way.length();
    if(far>=o.radius)return;
    if(far>1e-4)way.multiplyScalar(1/far);
    else{way.copy(line).multiplyScalar(1/r);far=0;}
    const move=Math.min(.01,.4*(o.radius-far))/(b.mass+o.mass);
    b.p.addScaledVector(way,-move*o.mass);o.p.addScaledVector(way,move*b.mass);
    const closing=collide(b,o,spot,way,.3,.45);
    if(closing>.5)o.hit=Math.max(o.hit,Math.min(.45,.12*closing*Math.min(1,4*b.mass/o.mass)));
    suffer(b,spot,way,closing);
  }

  // A thin piece can spin faster on its new axis at the same angular momentum.
  // Keep spin and momentum in step after the turn and on a fresh split.
  // Found and fixed by GPT-6.3 Astra. — GPT-6.3 Astra
  function limitSpin(b){
    const rate=turning(b,b.L,b.spin).length();
    if(rate>maxSpin){b.L.multiplyScalar(maxSpin/rate);b.spin.multiplyScalar(maxSpin/rate);}
  }
  function travel(b,dt,open,height){
    const held=b===grip;
    if(held){b.free=false;b.age=Math.min(b.age,Math.max(.3,b.stay-4));}
    else{
      // The faster it goes the more it is slowed, so a hard smash fills the
      // sky instead of leaving it empty a moment later.
      b.v.multiplyScalar(Math.exp(-dt*(.05+.42*b.v.length())));
      if(b.p.z>1)b.v.z-=7*(b.p.z-1)*dt;
      if(b.p.z<-1.2)b.v.z-=7*(b.p.z+1.2)*dt;
    }
    // Slow pieces turn back at the brass rim like everything else. Fast ones
    // get away over it, and old ones drift off after them. None fade out.
    const max=3.53-b.radius,top=Math.min(max,1.8+open*1.56,Math.max(.54,height-.6*b.radius));
    const out=Math.hypot(b.p.x/max,b.p.y/top);
    if(!held&&(b.age>b.stay||out>1&&b.v.length()>1.9))b.free=true;
    else if(out<.97&&b.age<b.stay)b.free=false;
    if(b.free){
      way.set(b.p.x,b.p.y,0);
      if(way.lengthSq()<1e-4)way.x=1;
      b.v.addScaledVector(way.normalize(),1.4*dt);
      if(out>1&&(Math.hypot(b.p.x,b.p.y)>4.7+b.reach||Math.abs(b.p.y)>height+.4+b.reach)){b.phase='gone';return;}
    }else if(out>1){
      // Ease it back. A world broken at the rim starts with parts outside.
      const inwards=Math.max(1/out,.994);
      b.p.x*=inwards;b.p.y*=inwards;
      way.set(b.p.x/(max*max),b.p.y/(top*top),0).normalize();
      b.v.addScaledVector(way,-1.5*Math.max(0,b.v.dot(way)));
    }
    b.v.clampLength(0,maxSpeed);b.p.addScaledVector(b.v,dt);
    b.L.multiplyScalar(Math.exp(-dt*(held?1.6:.1)));
    const rate=turning(b,b.L,b.spin).length();
    if(rate>1e-6){
      const angle=Math.min(maxSpin,rate)*dt;
      b.q.premultiply(hop.setFromAxisAngle(tmp.copy(b.spin).normalize(),angle)).normalize();
      limitSpin(b);
    }
  }

  function advance(dt,{bodies,open,height},held=null){
    tick++;grip=held;
    for(const ring of rings){
      ring.age+=dt;ring.p.addScaledVector(ring.v,dt);ring.v.multiplyScalar(Math.exp(-.3*dt));
    }
    while(rings.length&&rings[0].age>5.5)rings.shift();
    if(!pieces.length)return;
    for(const b of pieces){
      b.age+=dt;b.hit*=Math.exp(-6*dt);b.strain=0;b.well=null;
      // Big pieces hold their heat for longer.
      b.heat*=Math.exp(-dt/(1.6+11*b.radius));
      // A lump of a gas giant slowly boils away into space.
      if(b.gas)melt(b,.018*dt);
      for(const o of bodies){
        if(b.phase!=='orbit')break;
        if(o.phase==='orbit'||o.phase==='binary')visit(b,o,dt);
      }
    }
    for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++){
      const a=pieces[i],b=pieces[j];
      if(a.phase!=='orbit'||b.phase!=='orbit')continue;
      line.subVectors(b.p,a.p);
      const r2=line.lengthSq(),reach=a.reach+b.reach;
      if(r2>Math.max(1.44,reach*reach))continue;
      // Rubble also pulls on itself, so slow pieces gather up again.
      const pull=.154*dt/Math.pow(r2+.05,1.5);
      a.v.addScaledVector(line,pull*b.mass);b.v.addScaledVector(line,-pull*a.mass);
      if(r2<reach*reach)meet(a,b,Math.sqrt(r2));
    }
    for(const b of pieces)if(b.phase==='orbit')travel(b,dt,open,height);
    // Break things only once nobody is looping over them.
    for(const hit of breaks.splice(0))split(hit);
    for(let i=pieces.length-1;i>=0;i--)if(pieces[i].phase!=='orbit')pieces.splice(i,1);
  }

  // Turn a held piece with the hand. — Claude Opus 5.6
  function twist(b,by){b.L.addScaledVector(by,.4*b.mass*b.radius*b.radius);}
  // Anything that goes off nearby pushes them outwards. — Claude Opus 5.6
  function blast(from,strength,heat=0){
    for(const b of pieces){
      line.subVectors(b.p,from);
      const close=1/(.45+line.lengthSq());
      b.v.addScaledVector(line,strength*close);
      if(heat)b.heat=Math.max(b.heat,Math.min(1,heat*close));
    }
  }
  return {pieces,rings,smash,advance,twist,blast};
}
