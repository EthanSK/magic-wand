// Two miniature recoveries, not interchangeable vehicles. The first stage
// of Falcon 9 unfolds four legs. Super Heavy is caught high on its barrel.
// https://www.spacex.com/assets/media/falcon-users-guide-2025-05-09.pdf
// https://www.spacex.com/launches/starship-flight-5/
// The trajectories are art directed for the moving planets in Deep Space.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const {cos,sin,PI}=Math, tau=2*PI;
const step=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
const steel=0xb5c2cb, soot=0x212731, carbon=0x11161c, shell=0xeae9de,
      rust=0xb45325, concrete=0x73818b, warm=0xffbc47, ice=0x91e5ff;

// Merge the static parts of each joint once. One unit is a stage height,
// including its engine bells. Feet and catch points meet their supports.
function assembly(parent,name,build){
  const positions=[],normals=[],colours=[],triangles=[],colour=new T.Color();
  const up=new T.Vector3(0,1,0),from=new T.Vector3(),to=new T.Vector3(),rotation=new T.Quaternion();
  // Each truss has hundreds of similar struts. Use one indexed unit mesh
  // per profile and transform each unique vertex only once on first use.
  const tubes=new Map(),size=new T.Vector3(),vertex=new T.Vector3();
  let cube;
  function cylinder(n,ratio=1){
    const key=n+':'+ratio;
    if(!tubes.has(key))tubes.set(key,new T.CylinderGeometry(ratio,1,1,n));
    return tubes.get(key);
  }
  function add(shape,tint,x,y,z,w,h,d,q){
    size.set(w,h,d);
    const {position,normal}=shape.attributes;
    colour.setHex(tint);
    const first=positions.length/3;
    for(const i of shape.index.array)triangles.push(first+i);
    for(let i=0;i<position.count;i++){
      vertex.fromBufferAttribute(position,i).multiply(size);
      if(q)vertex.applyQuaternion(q);
      positions.push(vertex.x+x,vertex.y+y,vertex.z+z);
      vertex.fromBufferAttribute(normal,i).divide(size).normalize();
      if(q)vertex.applyQuaternion(q);
      normals.push(vertex.x,vertex.y,vertex.z);
      colours.push(colour.r,colour.g,colour.b);
    }
  }
  build({
    box:(t,x,y,z,w,h,d)=>add(cube??=new T.BoxGeometry(),t,x,y,z,w,h,d),
    tube:(t,x,y,z,r,h,base=r,n=24)=>add(cylinder(n,r/base),t,x,y,z,base,h,base),
    strut(t,a,b,r){
      from.fromArray(a);to.fromArray(b).sub(from);
      const l=to.length();
      from.addScaledVector(to,.5);
      rotation.setFromUnitVectors(up,to.normalize());
      add(cylinder(5),t,from.x,from.y,from.z,r,l,r,rotation);
    },
  });
  cube?.dispose();
  for(const shape of tubes.values())shape.dispose();
  const geometry=new T.BufferGeometry();
  geometry.setIndex(triangles);
  for(const [attr,list] of [['position',positions],['normal',normals],['color',colours]]){
    geometry.setAttribute(attr,new T.Float32BufferAttribute(list,3));
  }
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,metalness:.25,roughness:.42}));
  mesh.name=name;
  parent.add(mesh);
  return mesh;
}

function booster(parent,heavy){
  const radius=heavy?.067:.045;
  return assembly(parent,heavy?'Super Heavy':'Falcon 9',({tube,box,strut})=>{
    // Stainless rings versus the soot-darkened skirt and black interstage.
    tube(heavy?steel:shell,0,.532,0,radius,.926);
    tube(heavy?concrete:soot,0,.09,0,radius+.003,.096);
    tube(heavy?steel:carbon,0,.941,0,radius+.001,.118);
    tube(carbon,0,1.001,0,radius*.95,.004);
    tube(steel,0,1.005,0,radius,.004,radius);
    tube(soot,0,1.008,0,radius*.91,.004);
    for(const t of [.18,.53,.574,.873,.967])tube(heavy?concrete:steel,0,t,0,radius+.002,.008);
    if(heavy){
      for(let i=0;i<23;i++)tube(0x9aaab8,0,.17+i*.031,0,radius+.0007,.002,undefined,16);
      // The rail ends support the two catch points rather than pinching the tank.
      box(steel,0,.861,0,.03,.018,.219);
      for(const sign of [-1,1])box(rust,0,.866,sign*.092,.029,.026,.032);
    }
    for(const sign of [-1,1]){
      box(heavy?steel:soot,radius*sign,.492,0,.009,.68,.013);
      box(heavy?concrete:shell,0,.493,sign*radius,.009,.683,.005);
    }
    // Open lattices on all four fins, including their projecting hinge blocks.
    for(let i=0;i<4;i++){
      const v=i%2===0,sign=i<2?1:-1;
      const at=(x,z)=>v?[x*sign,.919,z]:[z,.919,x*sign];
      const beam=(x,z,X,Z,r)=>strut(soot,at(x,z),at(X,Z),r);
      const size=heavy?.078:.048;
      for(let j=0;j<5;j++){
        const offset=(j-2)*size*.25;
        beam(radius,offset,radius+size,offset,.0035);
        beam(radius+.5*size+offset,-.5*size,radius+.5*size+offset,.5*size,.0035);
      }
    }
    function bell(x,z,r){
      tube(soot,x,.028,z,r*.60,.052,r,9);
      tube(0x483229,x,.003,z,r*1.01,.006,r,9);
    }
    if(!heavy)bell(0,0,.0108);
    for(const [count,offset,r] of (heavy?[[3,.011,.0088],[10,.031,.0084],[20,.052,.0078]]:[[8,.028,.0108]])){
      for(let j=0;j<count;j++)bell(offset*cos(j*tau/count),offset*sin(j*tau/count),r);
    }
  });
}

function platform(parent,heavy){
  assembly(parent,'Recovery platform',({box,tube,strut})=>{
    tube(concrete,0,-.055,0,.289,.096,.193,24);
    tube(soot,0,-.012,0,.302,.013);
    tube(steel,0,-.005,0,.268,.008);
    tube(0x3e464b,0,-.002,0,.253,.004);
    if(!heavy){
      tube(shell,0,0,0,.148,.002);
      tube(concrete,0,.001,0,.139,.002);
      tube(warm,0,.002,0,.047,.002);
    }
    for(let j=0;j<16;j++){
      const x=.279*cos(j*PI/8),z=.279*sin(j*PI/8);
      strut(steel,[x*.62,-.17,z*.62],[x,-.015,z],.011);
      box(j%4?ice:warm,x,0,z,.015,.019,.015);
    }
  });
}

function outriggers(hull){
  // A long carbon spar opens from a lower hinge. Its upper hydraulic
  // brace telescopes between the fixed collar and the moving foot.
  const legs=[],hinge=.081,span=.203,clearance=.05;
  const extended=Math.acos(-(hinge+clearance-.009)/span);
  for(let i=0;i<4;i++){
    const mount=new T.Group();
    mount.rotation.y=i*PI/2+.46;
    hull.add(mount);
    const leg=assembly(mount,'Landing leg',({box,strut})=>{
      for(const side of [-1,1])strut(carbon,[0,0,side*.022],[0,span,side*.006],.0055);
      box(carbon,0,span,0,.013,.015,.032);
    });
    leg.position.set(.049,hinge,0);
    const piston=assembly(mount,'Telescoping brace',({tube})=>{
      tube(steel,0,.5,0,.004,1,undefined,6);
      tube(soot,0,.19,0,.006,.38,undefined,6);
    });
    piston.position.set(.05,.323,0);
    legs.push({leg,piston});
  }
  return deployment=>{
    const angle=extended*deployment;
    const dx=span*sin(angle)-.001,dy=hinge+span*cos(angle)-.323;
    for(const {leg,piston} of legs){
      leg.rotation.z=-angle;
      piston.scale.y=Math.hypot(dx,dy);
      piston.rotation.z=-Math.atan2(dx,dy);
    }
    return clearance;
  };
}

function catchTower(parent){
  const pivot=-.247,rail=.023,level=1.16;
  assembly(parent,'Launch and catch tower',({box,strut})=>{
    box(concrete,pivot,.02,0,.221,.131,.273);
    box(soot,pivot,1.506,0,.183,.047,.19);
    for(const sign of [-1,1]){
      for(const side of [-1,1]){
        const x=pivot+sign*.069,z=side*.069;
        box(steel,x,.765,z,.016,1.49,.016);
        for(let i=0;i<9;i++){
          const y=.071+.157*i;
          const b=pivot-sign*.069;
          strut(concrete,[x,y,z],[b,y+.157,z],.006);
          strut(steel,[x,y,z],[x,y+.157,-z],.005);
          strut(steel,[x,y,z],[b,y,z],.004);
        }
      }
      box(warm,pivot+sign*.065,1.542,.061,.016,.034,.016);
    }
    box(rust,pivot+.018,.714,.078,.016,1.39,.009);
    box(steel,pivot,1.402,0,.229,.027,.167);
    strut(steel,[pivot,1.51,0],[pivot,1.674,0],.005);
  });
  const sled=new T.Group();
  parent.add(sled);
  assembly(sled,'Catch carriage',({box})=>{
    box(soot,pivot,-.049,0,.18,.133,.18);
    box(rust,pivot,.011,0,.193,.014,.192);
  });
  const arms=[-1,1].map(sign=>{
    const arm=assembly(sled,'Chopstick',({box,strut})=>{
      box(steel,.197,-.008,0,.394,.016,.024);
      box(0x303640,.194,-.038,0,.388,.011,.016);
      box(warm,.393,-.009,0,.014,.021,.026);
      for(let j=0;j<7;j++){
        strut(concrete,[j*.055,-.008,0],[(j+.5)*.055,-.037,0],.005);
        strut(concrete,[(j+.5)*.055,-.037,0],[(j+1)*.055,-.008,0],.005);
      }
    });
    arm.position.set(pivot,0,sign*rail);
    return {arm,sign};
  });
  return (closure,compression)=>{
    sled.position.y=level-.036*compression;
    for(const {arm,sign} of arms)arm.rotation.y=-sign*T.MathUtils.lerp(.657,.261,closure);
    return sled.position.y-.852;
  };
}

// The blue core pinches into hot diamonds, with entrained gas outside.
// The plume ends at deck height. A second, horizontal pass curls out
// from the point of contact instead of drawing through the host planet.
const plumeVertex=`
  varying vec2 sheet;
  void main(){
    sheet=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const plumeFragment=`
  varying vec2 sheet;
  uniform float clock,thrust,skirt,deck;
  void main(){
    vec2 p=sheet*2.-1.;
    vec3 c;
    if(deck>.5){
      float r=length(p);
      float a=atan(p.y,p.x+.00001);
      float gust=.5+.26*sin(9.*a+clock*6.)+.23*cos(17.*a-.9*clock);
      float mist=exp(-84.*pow(abs(r-.29-.12*gust-.23*skirt),2.));
      c=vec3(1.,.32,.05)*exp(-r*6.)+vec3(.45,.48,.55)*(.23+gust)*mist;
    }else{
      float y=1.-sheet.y;
      float u=p.x+.12*y*sin(y*26.-clock*54.);
      float burn=abs(u)/(.14+.43*y);
      float shock=.78+.22*cos(42.*y-clock*28.);
      float taper=1.-smoothstep(.33,1.,y);
      c=vec3(1.,.29,.046)*exp(-burn*burn)*taper;
      c+=vec3(.58,.83,1.)*exp(-7.*burn*burn/shock)*(3.-2.*y)*taper;
      c*=.8+shock;
    }
    gl_FragColor=vec4(thrust*c,1.);
  }`;
function exhaust(parent,hull,heavy){
  const jet=deck=>{
    const material=new T.ShaderMaterial({
      uniforms:{clock:{value:0},thrust:{value:0},skirt:{value:0},deck:{value:deck?1:0}},
      vertexShader:plumeVertex,fragmentShader:plumeFragment,blending:T.AdditiveBlending,
      depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true
    });
    const mesh=new T.Mesh(new T.PlaneGeometry(1,1),material);
    (deck?parent:hull).add(mesh);
    return mesh;
  };
  const fire=jet(false),dust=jet(true);
  dust.rotation.x=-PI/2;
  dust.position.y=.009;
  return (t,altitude,power)=>{
    const close=1-step(.04,.65,altitude);
    const skirt=step(2.3,3.36,t);
    const height=Math.min(altitude-.004,(heavy?.56:.42)*(.93+.06*sin(t*47)));
    fire.visible=power>.002;
    dust.visible=skirt>0&&t<4.05;
    if(fire.visible){
      fire.position.y=-height*.5;
      fire.scale.set((heavy?.29:.143)*(.93+.07*cos(t*76)),height,1);
      fire.material.uniforms.clock.value=t;
      fire.material.uniforms.thrust.value=power;
    }
    if(dust.visible){
      const width=.25+.67*skirt;
      dust.scale.set(width,width,1);
      const u=dust.material.uniforms;
      u.clock.value=t;u.skirt.value=skirt;
      u.thrust.value=.67*close*skirt*(1-step(3.11,4.05,t));
    }
  };
}

// Evaluated directly from the observatory clock. No animation loops or
// accumulated device input. Jumping to a time produces the same pose.
export function recoveryPose(t,heavy){
  const u=Math.max(0,1-t/3);
  const contact=step(3,3.18,t);
  return {
    fall:u*u*(2.74+2.4*u),
    drift:step(0,.78,u)*(heavy?.54:-.29),
    lean:sin(4*t)*u*.061,
    joint:heavy?step(1.78,2.91,t):step(1.98,2.81,t),
    load:contact+.11*step(3.12,3.24,t)*(1-step(3.24,3.39,t)),
    thrust:step(.23,.63,t)*(1-step(2.94,heavy?3.17:3.04,t))
  };
}

function recovery(space,heavy){
  const rig=new T.Group();
  rig.name=heavy?'Starbase catch':'Falcon touchdown';
  space.add(rig);
  const stand=new T.Group();
  rig.add(stand);
  platform(stand,heavy);
  const hull=booster(rig,heavy);
  const deploy=heavy?catchTower(stand):outriggers(hull);
  const ignite=exhaust(rig,hull,heavy);
  // A small yaw shows both tower arms. Forward pitch exposes the landing pad.
  rig.rotation.order='ZXY';
  rig.rotation.y=heavy?-.51:.188;
  rig.rotation.x=.255;
  return {
    rig,
    land(t,world,tilt){
      const {fall,drift,lean,joint,load,thrust}=recoveryPose(t,heavy);
      const radius=world.base*world.group.scale.x;
      const unit=Math.min(1.06,radius*2.42)*(1-step(4.83,5.53,t));
      rig.rotation.z=tilt;
      rig.scale.setScalar(unit);
      // The pad grows out of the world. Keep the falling stage on its own
      // trajectory so that it never appears to launch out of a growing pad.
      stand.scale.setScalar(step(0,.49,t));
      hull.scale.setScalar(step(0,.23,t));
      // For these miniature worlds the footprint is supported on struts.
      rig.position.set(0,radius*.988,0).applyEuler(rig.rotation).add(world.group.position);
      const y=deploy(joint,load)+fall;
      hull.position.set(drift,y,0);
      hull.rotation.z=lean;
      ignite(t,y,thrust);
    }
  };
}

// Original images used without alteration. Each print travels in a brass
// transparency mount. Resource paths remain explicit for the offline build.
// Romanian Laika issue, Colectivul Dumitrana, scanned by Neozoon, PD on
// https://commons.wikimedia.org/wiki/File:Posta_Romana_-_1959_-_Laika_120_B.jpg
// https://www.nasa.gov/history/60-years-ago-the-first-animal-in-orbit/
// NASA/JSC photographs are from the NASA Images API's small renditions.
// https://images.nasa.gov/details/as08-14-2383
// https://images.nasa.gov/details/ast-01-056
// https://www.nasa.gov/nasa-brand-center/images-and-media/
const archive=[
  ['Laika · Sputnik 2',new URL('./rocket-laika.jpg',import.meta.url),811/505],
  ['Earthrise · Apollo 8',new URL('./rocket-earthrise.jpg',import.meta.url),1],
  ['Soyuz 19 · Apollo-Soyuz',new URL('./rocket-soyuz.jpg',import.meta.url),640/635]
];

function keepsake(space,title,url,aspect){
  const mount=new T.Group();
  mount.name=title;
  space.add(mount);
  const h=1/aspect;
  assembly(mount,'Slide holder',({box})=>{
    box(0x544737,0,0,-.023,1.078,h+.078,.039);
    for(const sign of [-1,1]){
      box(0xe0ac60,0,sign*(h/2+.013),0,1.045,.015,.009);
      box(0xc88742,.513*sign,0,0,.015,h+.03,.009);
      for(const side of [-1,1]){
        box(0xffd98e,.492*side,sign*(h/2+.014),.003,.061,.027,.012);
      }
    }
  });
  const frame=new T.Mesh(new T.PlaneGeometry(1,h),new T.MeshBasicMaterial({toneMapped:false}));
  frame.visible=false;
  mount.add(frame);
  // Optional pictures must never block WebGL startup or hide the other objects.
  // The same parent traversal that drops the scene also releases this texture.
  if(typeof document!=='undefined'){
    const photo=new T.TextureLoader().load(url.href,()=>{frame.visible=true;});
    photo.colorSpace=T.SRGBColorSpace;
    frame.material.map=photo;
    frame.material.addEventListener('dispose',()=>photo.dispose());
  }
  return {mount,frame};
}

const interval=11.4;
function available(model){
  const {body,group}=model;
  return group.visible&&body.phase==='orbit'&&!body.stream&&!body.breakup&&body.scale>.78;
}

// Two alternating sites. Prefer the visible blue marble and generated solid
// worlds. Never draw on a star, a visitor, a gas cloud or a dismantled planet.
export function spaceflight(space,models){
  const sites=models.filter(({body})=>body.kind==='ocean'||body.kind==='world');
  const vehicles=[recovery(space,false),recovery(space,true)];
  const slides=archive.map(entry=>keepsake(space,...entry));
  let pass=-1,site=null,tilt=0,last=0,paused=0,close=0;
  return (time,aim,hover,selected,eye)=>{
    const dt=Math.min(.1,Math.max(0,time-last));
    last=time;
    const now=time-paused,index=Math.floor(now/interval),age=now-index*interval;
    const heavy=index%2;
    if(index!==pass){
      pass=index;
      let best=-Infinity;
      site=null;
      for(const model of sites){
        if(!available(model))continue;
        const {body}=model,p=body.p;
        const score=body.radius*3-.47*Math.max(0,p.y)-.21*Math.abs(p.x)
          +(heavy===(body.kind==='world'?1:0)?.55:0);
        if(score>best){best=score;site=model;}
      }
      if(site)tilt=.19*Math.sign(site.body.p.x||1);
      close=0;
    }
    if(site&&!available(site))site=null;
    for(let i=0;i<vehicles.length;i++){
      const flight=vehicles[i];
      flight.rig.visible=!!site&&i===heavy&&age>0&&age<5.53;
      if(flight.rig.visible)flight.land(age,site,tilt);
    }
    // Light sweeps over each print as the mount turns. It steadies and
    // draws nearer to the eye briefly under a hand, without stealing a throw.
    for(let i=0;i<slides.length;i++){
      const {mount,frame}=slides[i];
      mount.visible=frame.visible&&age>5.52&&index%slides.length===i;
      if(!mount.visible)continue;
      const t=(age-5.52)/(interval-5.52);
      const side=heavy?-1:1;
      const x=side*(t-.5)*5.53,y=.94*sin(t*PI+index*2.4)+.32*cos(index*5);
      const z=.75+.64*sin(PI*t);
      const depth=1-z/8;
      const near=Math.hypot(x-aim.x,y-aim.y);
      const focus=selected?0:hover*(1-step(.23,.83,near));
      close+=(focus-close)*(1-Math.exp(-dt*8));
      paused+=Math.min(.09,dt*.88*close);
      mount.position.set(x*depth,y*depth,z);
      mount.lookAt(eye);
      mount.rotateY((1-close)*(.56*sin(t*5.1)-.21));
      mount.rotateZ((1-close)*(.55*t-.33));
      mount.scale.setScalar((.82+.65*close)*step(0,.18,t)*(1-step(.81,1,t)));
    }
  };
}
