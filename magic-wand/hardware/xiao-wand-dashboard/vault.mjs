// From the library side of the portal, the sky is framed by a mechanical
// astrolabe. The clockwork, books and lamps have their own physical depths.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {finish as f,workshop} from './finishes.mjs';
import {furnish,stations,deskHeight} from './furnishings.mjs';
import {billboard} from './worlds.mjs';

const TAU=2*Math.PI;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const up=v(0,1),front=v(0,0,1);
const turn=(a,axis=front)=>new T.Quaternion().setFromAxisAngle(axis,a);
const polar=(a,r,z)=>v(r*Math.cos(a),r*Math.sin(a),z);
const size=v(1,1,1);
const straight=new T.Quaternion();

function parts(material,random){
  const groups=new Map(),block=new T.BoxGeometry(),ball=new T.SphereGeometry(1,32,18);
  const shaft=new T.CylinderGeometry(1,1,1,48),wire=new T.CylinderGeometry(1,1,1,10);
  function part(geo,type,p,s=size,q=straight,ao=1,seed=random()){
    if(!groups.has(geo))groups.set(geo,[]);
    groups.get(geo).push([new T.Matrix4().compose(p,q,s),new T.Color().setRGB(type,seed,ao)]);
  }
  // Batch all copies of a given shape, including different finishes. A
  // decorative bead or a book spine never needs a draw call of its own.
  function flush(parent){
    for(const [geo,items] of groups){
      const mesh=new T.InstancedMesh(geo,material,items.length);
      items.forEach(([matrix,data],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,data);});
      parent.add(mesh);
    }
    groups.clear();
  }
  function rod(type,a,b,r,ao=1){
    const axis=b.clone().sub(a);
    const rotation=new T.Quaternion().setFromUnitVectors(up,axis.clone().normalize());
    part(r>.065?shaft:wire,type,a.clone().lerp(b,.5),v(r,axis.length(),r),rotation,ao);
  }
  function pillar(type,x,y,z,r,h,ao=1){
    part(r>.065?shaft:wire,type,v(x,y,z),v(r,h,r),straight,ao);
  }
  return {part,flush,block,ball,shaft,wire,rod,pillar,random};
}

function astrolabe(arch,parts){
  const {part,flush,block,ball}=parts;
  const disc=new T.Group(),hours=new T.Group(),iris=new T.Group();
  arch.add(disc,hours,iris);
  const band=(r,w,z,m,ao=1)=>part(new T.RingGeometry(r-w/2,r+w/2,384),m,v(0,0,z),size,straight,ao);
  const bead=(r,t,z,m,ao=1)=>part(new T.TorusGeometry(r,t,t>.04?20:10,320),m,v(0,0,z),size,straight,ao);
  const tick=(a,r,z,length,w,h,m,ao=1)=>part(block,m,polar(a,r,z),v(length,w,h),turn(a),ao);
  const jewel=(a,r,z,rx,ry,h,m,ao=1)=>part(ball,m,polar(a,r,z),v(rx,ry,h),turn(a),ao);
  // Deep casing and sculpted steps behind the two independent moving rings.
  band(4.84,2.08,-.64,f.ebony,.54);
  bead(5.145,.41,-.43,f.wood,.66);
  bead(4.947,.092,-.025,f.bronze);
  bead(4.805,.054,-.047,f.gold);
  band(4.63,.339,-.108,f.bronze,.76);
  bead(4.72,.027,-.063,f.steel);
  bead(4.648,.012,-.063,f.gold);
  bead(4.525,.084,-.043,f.bronze);
  bead(4.461,.022,.012,f.gold);
  bead(4.031,.046,.014,f.bronze);
  bead(3.956,.025,-.024,f.steel);
  bead(3.817,.046,-.147,f.gold);
  bead(3.764,.008,-.143,f.gold);
  for(let i=0;i<192;i++){
    const a=TAU*i/192;
    tick(a,4.678,-.065,.325,.082,.046,f.bronze,i%2?.81:1);
    tick(a,4.63,-.025,.172,.009,.022,f.gold);
    if(i%3===0)jewel(a,4.82,.015,.043,.043,.034,f.gold);
  }
  // Recessed ornaments and raised eight-point stars in the outer frame.
  for(let i=0;i<12;i++){
    const a=i*TAU/12;
    jewel(a,4.61,.042,.284,.219,.079,f.steel);
    jewel(a,4.61,.077,.235,.191,.066,f.bronze);
    jewel(a,4.61,.101,.202,.157,.056,f.blue);
    for(let j=0;j<4;j++){
      const d=a+j*TAU/8;
      part(block,f.gold,polar(a,4.61,.155),v(j%2?.227:.36,.02,.023),turn(d));
    }
    jewel(a,4.61,.18,.082,.082,.037,f.gold);
    jewel(a,4.61,.204,.059,.059,.047,f.glass);
    for(const sign of [-1,1]){
      tick(a+sign*.051,4.61,.015,.144,.075,.062,f.gold);
      jewel(a+sign*.051,4.61,.078,.026,.026,.02,f.star);
    }
  }
  flush(disc);
  band(4.245,.38,.007,f.dial);
  bead(4.073,.015,.038,f.gold);
  bead(4.414,.016,.039,f.gold);
  for(let i=0;i<96;i++)jewel(TAU*i/96,4.458,.052,.016,.016,.013,f.gold);
  flush(hours);
  // A fine rotating rete reaches out over the edge of the star field.
  bead(3.915,.021,-.057,f.gold);
  bead(3.878,.009,-.065,f.bronze);
  bead(3.691,.008,-.115,f.gold);
  for(let i=0;i<144;i++){
    const a=TAU*i/144,major=i%12===0;
    tick(a,major?3.838:3.876,-.022,major?.396:i%3?.072:.133,major?.023:.009,.023,major?f.gold:f.bronze);
    if(!major)continue;
    for(const s of [-1,1]){
      const q=polar(a,3.817,-.015);
      part(block,f.bronze,q,v(.29,.014,.026),turn(a+s*.77));
    }
    jewel(a,3.823,.003,.072,.072,.041,f.gold);
    jewel(a,3.823,.04,.047,.047,.027,f.glass);
    jewel(a,3.647,-.015,.022,.022,.022,f.star);
  }
  flush(iris);
  return (time,x,y,open,cast)=>{
    arch.position.y=-.39*(1-open);
    hours.rotation.z=.042*Math.sin(time*.12)+x*.073+open*.21;
    iris.rotation.z=-time*.008-x*.134-open*.32-cast*.057;
    disc.rotation.z=y*.016;
  };
}

function stacks(parts){
  const {part,block,random}=parts;
  const spine=new T.CylinderGeometry(1,1,1,14,1,false,-Math.PI/2,Math.PI);
  // The backs of the cases step towards us. Each bay has a different shelf
  // height and depth. Neighbouring books can form a set, lean or lie flat.
  for(const side of [-1,1]){
    let x=5.19,z=-1.54;
    for(let bay=0;bay<4;bay++){
      const phi=.233+bay*.089,baySize=3.18+random()*.71;
      const frame=turn(-side*phi,up);
      const at=(u,y,w)=>v(side*u,y,w).applyQuaternion(frame).add(v(side*x,0,z));
      const shelf=(u,y,w,width,height,depth,m,ao=1)=>
        part(block,m,at(u,y,w),v(width,height,depth),frame,ao);
      shelf(baySize/2,0,-.65,baySize+.12,13,.37,f.ebony,.12);
      for(const edge of [0,baySize]){
        shelf(edge,0,-.28,.175,12,.77,f.wood,.62);
        shelf(edge,0,.13,.113,12,.08,f.ebony);
        shelf(edge+.05,0,.2,.016,12,.029,f.bronze);
        shelf(edge-.05,0,.2,.016,12,.029,f.bronze);
      }
      for(let j=-6;j<=5;j++){
        const step=.784+.032*bay;
        const y=(j-.44)*step;
        shelf(baySize/2,y,-.245,baySize,.078,.78,f.wood,.84);
        shelf(baySize/2,y+.012,.165,baySize,.071,.046,f.ebony);
        shelf(baySize/2,y+.026,.194,baySize,.012,.013,f.bronze);
        shelf(baySize/2,y-.056,-.018,baySize,.052,.28,f.ebony,.42);
        let u=.106;
        while(u<baySize-.22){
          if(u<baySize-.81&&random()<.052){
            const n=2+Math.floor(random()*3);
            for(let k=0;k<n;k++){
              const w=.40+.1*random(),height=.115,mid=u+.281+random()*.06;
              const level=y+.095+k*(height+.014);
              const m=random()<.6?f.wood:f.blue;
              shelf(mid,level,-.11,w,height,.33,f.pages,.63);
              for(const s of [-1,1])shelf(mid,level+s*height*.47,-.11,w+.034,.019,.38,m,.73);
            }
            u+=.639;continue;
          }
          const width=.055+.122*random()**1.2,h=step*(.535+.337*random());
          const amount=random()<.086&&u<baySize-.55?(.099+.176*random()):0;
          const series=random()<.153?Math.min(5,Math.floor((baySize-.115-u)/width)):1;
          const seed=random(),angle=frame.clone().multiply(turn(-amount*side));
          for(let copy=0;copy<series;copy++){
            const depth=.078-.156*random(),left=u+width*.5+h*amount*.5;
            const centre=y+.043+h*.5;
            part(block,f.ebony,at(left,centre,depth-.217),v(width*.96,h,.432),angle,.31,seed);
            part(spine,f.binding,at(left,centre,depth),v(width*.497,h,.043),angle,.79+.34*random(),seed);
            u+=width+.004;
          }
          u+=h*amount;
        }
      }
      x+=baySize*Math.cos(phi);z+=baySize*Math.sin(phi);
    }
  }
}

function gallery(scene,parts){
  const {part,flush,rod,pillar,ball,block}=parts;
  stacks(parts);
  for(const s of [-1,1]){
    const x=5.433*s,z=-.671;
    // Narrow fluted walnut columns frame a double-height book gallery.
    pillar(f.ebony,x,0,z,.421,12,.81);
    for(let i=0;i<32;i++){
      const a=i*TAU/32;
      pillar(i%8?f.wood:f.bronze,x+.424*Math.sin(a),0,z+.427*Math.cos(a),i%8?.043:.032,10,.81);
    }
    for(const sign of [-1,1]){
      for(const [y,r,h,m] of [
        [1.26,.492,.063,f.bronze],[1.316,.513,.022,f.gold],
        [1.391,.486,.114,f.ebony],[1.466,.515,.035,f.gold],
        [1.547,.562,.132,f.wood],[1.628,.584,.036,f.bronze],
        [1.741,.618,.186,f.ebony],[1.885,.676,.089,f.bronze],
        [1.965,.702,.053,f.gold],[2.09,.751,.201,f.wood],
        [2.236,.769,.067,f.bronze],[2.78,.56,1.12,f.wood],
        [3.35,.662,.061,f.bronze],[3.42,.68,.065,f.gold]
      ])pillar(m,x,y*sign,z,r,h);
      for(let i=0;i<42;i++){
        const a=i*TAU/42;
        part(ball,f.gold,v(x+.601*Math.cos(a),sign*1.74,z+.605*Math.sin(a)),v(.033,.073,.033));
      }
    }
    for(let i=0;i<3;i++){
      const r=1.76+i*.091;
      const arc=new T.TorusGeometry(r,.025+i*.027,12,96,Math.PI);
      part(arc,i===1?f.gold:f.wood,v(7.279*s,1.486,-.126),v(1,1.37,1),turn(-s*.284,up));
    }
    // A gallery ladder stands in front of the distant cases.
    const ladder=(u,y)=>v(s*(8.51+u-.126*y),y,1.18-.177*y);
    for(const side of [-1,1]){
      rod(f.wood,ladder(.327*side,2.68),ladder(.327*side,-3.86),.061);
      rod(f.gold,ladder(.327*side,2.64),ladder(.327*side,2.79),.078);
    }
    for(let i=-6;i<=6;i++)rod(f.bronze,ladder(-.31,i*.415),ladder(.31,i*.415),.029);
    // The metal tracery and flames are in the shared Blender scene.
    // Only a faint, diffuse veil of light sits in front of each cage.
    const pane=billboard(2.89,{time:{value:0},detail:{value:1}},`
      void main(){
        vec2 p=v-.5;float r=length(p*vec2(1.21,.879));
        float candle=exp(-length(vec2(p.x,max(0.,abs(p.y)-.039)))*26.);
        float glow=.69*exp(-r*9.)+.36*exp(-r*4.);
        float flicker=.94+.04*cos(time*6.)+.042*sin(time*11.);
        vec3 fire=vec3(1.,.48,.16)*glow*.68+vec3(1.,.71,.28)*candle*.43;
        gl_FragColor=vec4(fire*flicker*(1.-smoothstep(.26,.5,r)),1.);
      }`);
    pane.position.set(x,.31,.401);pane.renderOrder=6;
    pane.material.uniforms.time=parts.time;
    scene.add(pane);
  }
  flush(scene);
  const rail=new T.Group();scene.add(rail);
  for(const [y,w,h,z,m] of [
    [-2.68,54,1.25,.91,f.ebony],[-2.09,54,.084,1.27,f.wood],
    [-2.042,54,.037,1.267,f.bronze],[-2.002,54,.018,1.332,f.gold],
    [-1.965,54,.078,1.031,f.wood]
  ])part(block,m,v(0,y,z),v(w,h,.732));
  part(block,f.desk,v(0,deskHeight-.007,.836),v(54,.014,1.414));
  flush(rail);
  return rail;
}

// Tiny motes are confined to the warm shafts of light either side of
// the opening. Distance gives the closest flecks a soft circle of confusion.
function motes(scene,random,uniforms){
  const count=1140,data=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    data.set([(i%2?1:-1)*(3.48+random()*6.84),random()*8.-4.,.35+random()*2.95],3*i);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(data,3));
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,
    vertexShader:`
      uniform float time,pulse,pixels;
      varying float light,blur;
      void main(){
        float seed=position.x*108.+position.y;
        vec3 p=position;
        float angle=sin(seed*16.4)+.13*time;
        p.x+=.21*cos(seed+time*.317)+pulse*.04*sin(seed);
        p.y=mod(p.y+4.+time*(.052+.035*sin(seed))+sin(angle)*.21,8.)-4.;
        p.z+=.18*cos(angle);
        float r=length(vec3(abs(p.x),p.y,p.z)-vec3(5.36,.21,.32));
        blur=smoothstep(1.63,3.27,p.z);
        float shine=.5+.5*sin(1.14*time+seed*83.);
        light=(.048+.951*exp(-.67*r))*(.12+shine*shine*.89)*(1.-blur*.76);
        gl_PointSize=clamp((.91+.43*sin(seed)+5.7*blur*blur)*pixels/597.,1.,22.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float light,blur;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float alpha=mix(exp(-16.*dot(q,q)),1.-smoothstep(.25,.5,length(q)),blur);
        // Dust you only just notice in the lamplight, not gold glitter.
        gl_FragColor=vec4(vec3(.93,.72,.44)*.46*light*alpha,1.);
      }`
  });
  const dust=new T.Points(geometry,material);
  dust.renderOrder=5;scene.add(dust);
}

export function vault(scene,maps,random,library){
  const material=workshop(maps,stations,library.contact.span),u=material.uniforms;
  const kit=parts(material,random);
  kit.time=u.time;
  const arch=new T.Group();scene.add(arch);
  const clock=astrolabe(arch,kit);
  const rail=gallery(scene,kit);
  // The sill and everything resting on it must descend together. — GPT-6.3 Astra
  const orbit=furnish(scene,rail,material,library);
  u.pixels={value:1};
  motes(scene,random,u);
  return (time,x,y,open,force,tip,height,cast,spell)=>{
    u.pixels.value=height;
    orbit(time,x,y,cast);
    u.time.value=time;u.pulse.value=force;u.spell.value.copy(spell);
    u.tip.value.copy(tip);
    rail.position.y=-1.61*open;
    clock(time,x,y,open,force);
  };
}
