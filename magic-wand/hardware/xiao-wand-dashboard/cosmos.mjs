import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {universe,aimPoint} from './orbit.mjs';

const TAU=2*Math.PI;
const noise=`
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float grain(vec2 p){
    vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
               mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
  }
  float cloud(vec2 p){
    float sum=0.,s=.52;
    for(int i=0;i<5;i++){
      sum+=grain(p)*s;p=mat2(1.62,-1.23,1.23,1.62)*p+31.;s*=.49;
    }
    return sum;
  }`;
const panel=`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
function glow(size,shader,uniforms={}){
  return new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms,
    vertexShader:panel,fragmentShader:'varying vec2 v;'+shader
  }));
}

// A cloud of interstellar dust behind the bodies. Sample the full-resolution
// Roman sky through the gaps, with no stretch or baked-in enlargement. — GPT-6.3 Astra
export function nebula(){
  const dust=glow(18,noise+`
    void main(){
      vec2 p=v*7.;
      float fog=cloud(p*1.35+cloud(p+29.)*2.7);
      float vein=cloud(p*4.+fog*3.);
      vec3 c=mix(vec3(.09,.36,.72),vec3(.74,.31,.135),smoothstep(.46,.71,vein));
      float mask=1.-smoothstep(.26,.5,length(v-.5));
      gl_FragColor=vec4(c*mask*(.035+.74*pow(fog,3.)+.26*pow(vein,4.)),1.);
    }`);
  dust.position.z=-8;dust.renderOrder=-4;
  return dust;
}

function world(kind,r){
  const sphere=new T.Mesh(new T.SphereGeometry(r,56,36),new T.ShaderMaterial({
    uniforms:{planet:{value:kind==='ocean'?0:kind==='sun'?1:2}},
    vertexShader:`varying vec3 n,p;
      void main(){p=position;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:noise+`
      varying vec3 n,p;
      uniform int planet;
      void main(){
        vec3 N=normalize(n),P=normalize(p);
        float limb=pow(1.-max(0.,N.z),2.7);
        vec2 q=P.xy+vec2(.84,.47)*P.z;
        float storm=cloud(q*6.);
        float light=max(0.,dot(N,normalize(vec3(.84,.42,.33))));
        vec3 color;
        if(planet==0){
          float continent=cloud(q*2.4+storm*.68);
          color=mix(vec3(.025,.22,.6),vec3(.14,.79,.77),smoothstep(.34,.56,continent));
          color=mix(color,mix(vec3(.13,.32,.23),vec3(.88,.64,.34),storm),smoothstep(.55,.595,continent));
          color=mix(color,vec3(.94,1.,1.),smoothstep(.49,.74,cloud(q*9.+storm*3.)));
          color=color*(.19+light)+vec3(.24,.8,1.)*limb;
        }else if(planet==1){
          color=mix(vec3(1.,.19,.02),vec3(1.,.99,.62),cloud(q*14.+storm)+.28)-vec3(0.,.43,.23)*limb;
        }else{
          float bands=cloud(vec2(q.x*1.7,P.y*30.+storm*2.2));
          color=mix(vec3(.66,.24,.1),vec3(1.,.89,.66),smoothstep(.26,.71,bands));
          color=color*(.26+light)+limb*vec3(.94,.55,.32);
        }
        gl_FragColor=vec4(color,1.);
      }`
  }));
  return sphere;
}

function disc(radius,hole){
  const disc=new T.Mesh(new T.RingGeometry(radius*(hole?.89:1.24),radius*2.02,136,2),
    new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,vertexShader:panel,
      uniforms:{hole:{value:hole}},fragmentShader:noise+`
      varying vec2 v;uniform bool hole;
      void main(){
        vec2 p=2.*v-1.;float r=length(p);
        float bands=grain(vec2(r*120.,4.));
        float grit=grain(vec2(r*32.,atan(p.y,p.x)*1.5));
        float alpha=.37+.5*bands;
        if(!hole&&abs(r-.827)<.023)alpha*=.04;
        if(!hole&&r>.96)alpha*=.25;
        vec3 c=hole?mix(vec3(1.,.22,.04),vec3(1.,.94,.67),bands*grit+.24):mix(vec3(.35,.26,.23),vec3(1.,.88,.68),grit*.4+bands*.62);
        gl_FragColor=vec4(c,alpha);
      }`}));
  disc.rotation.x=hole?1.36:1.16;
  return disc;
}

// The stars occupy a rotating disc with a thicker central bulge. A second,
// tilted galaxy rotates the opposite way. — GPT-6.3 Astra
function galaxy(warm,random){
  const geometry=new T.BufferGeometry(),positions=[],colours=[];
  for(let i=0;i<6400;i++){
    const r=Math.pow(random(),1.54),theta=(i%3)*TAU/3+r*6.1+(random()+random()-1)*(.69-r*.42);
    const jitter=(.036+.047*(1-r))*(random()+random()-1);
    positions.push(r*Math.cos(theta)+jitter,r*Math.sin(theta)+.09*(random()-random()),(.15-r*.12)*(random()-random()));
    const f=(.13+random()**4)*(.86-r*.39);
    colours.push(f*(warm?1.34:.56),f*(warm?.65:.86),f*(warm?.38:1.43));
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  return new T.Points(geometry,new T.ShaderMaterial({vertexColors:true,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,uniforms:{density:{value:1}},
    vertexShader:`uniform float density;varying vec3 ink;void main(){
      ink=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=max(1.,density*(.86+color.g*1.8));}`,
    fragmentShader:`varying vec3 ink;void main(){
      float d=length(gl_PointCoord-.5);gl_FragColor=vec4(ink,exp(-15.*d*d));}`}));
}

function impact(random){
  const pos=[];
  for(let i=0;i<230;i++){
    const theta=random()*TAU,r=.39+.85*random();
    pos.push(r*Math.cos(theta),r*Math.sin(theta),random()-.5);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  return new T.Points(geometry,new T.PointsMaterial({size:.024,transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,color:0xffc375}));
}

// The Roman image stays intact behind a second sky of individual stars.
// Each has a depth, a resting position and momentum. Short exposures trace
// their paths instead of drawing a single rotating picture. — GPT-6.3 Astra
function starfield(space,random){
  const count=5200,home=new Float32Array(count*3),velocity=new Float32Array(count*2);
  const stars=new Float32Array(home.length),colours=new Float32Array(home.length);
  const tails=new Float32Array(count*6),tints=new Float32Array(count*6);
  for(let i=0;i<count;i++){
    const r=Math.sqrt(random())*4.42,theta=random()*TAU,z=-1.4-1.7*random();
    home.set([r*Math.cos(theta),r*Math.sin(theta),z],3*i);
    const c=.21+.68*random()**4;
    colours.set(random()<.24?[c,c*.76,c*.49]:[c*.63,c*.85,c],3*i);
    for(let j=0;j<3;j++)tints[6*i+j]=colours[3*i+j]*.4;
  }
  stars.set(home);
  for(let j=0;j<stars.length;j+=3){
    const depth=1-stars[j+2]/8;
    stars[j]*=depth;stars[j+1]*=depth;
  }
  function cloud(data,ink){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(data,3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('color',new T.BufferAttribute(ink,3));
    return g;
  }
  const paint={depthWrite:false,transparent:true,vertexColors:true,blending:T.AdditiveBlending};
  const points=new T.Points(cloud(stars,colours),new T.ShaderMaterial({...paint,
    uniforms:{size:{value:1}},
    vertexShader:`uniform float size;varying vec3 ink;
      void main(){ink=color;gl_PointSize=clamp(size*(.74+1.72*color.g),1.,4.6);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ink;void main(){vec2 q=gl_PointCoord-.5;
      gl_FragColor=vec4(ink*exp(-dot(q,q)*13.),1.);}`}));
  const trails=new T.LineSegments(cloud(tails,tints),new T.LineBasicMaterial(paint));
  points.frustumCulled=trails.frustumCulled=false;
  space.add(points,trails);
  let pull=0;
  return (dt,aim,hole,height,hover,cast,playing)=>{
    const gain=cast?1-cast.fade:0;
    pull+=(gain-pull)*(1-Math.exp(-dt*5));
    const force=.28*hover+pull,falloff=Math.exp(-dt*4);
    const exposure=.016+.037*force;
    const n=playing||pull>.01?count:1600;
    points.geometry.setDrawRange(0,n);
    trails.geometry.setDrawRange(0,n*2);
    points.material.uniforms.size.value=Math.max(.88,height/520);
    trails.material.opacity=.26+.46*force;
    for(let i=0;i<n;i++){
      const j=i*3,k=i*2,t=j*2;
      // A star at depth z projects into the same sky coordinate as its
      // neighbours. Integrate it there, then return to its own depth.
      const depth=1-home[j+2]/8;
      const x=stars[j]/depth,y=stars[j+1]/depth;
      const dx=x-aim.x,dy=y-aim.y,r2=dx*dx+dy*dy;
      const hx=x-hole.x,hy=y-hole.y;
      const tide=force*25/(.31+r2*r2);
      const sink=.89/(.13+hx*hx+hy*hy);
      const ax=tide*(-.62*dx-dy)+sink*(hy-.41*hx)+4*(home[j]-x);
      const ay=tide*(-.62*dy+dx)+sink*(-hx-.41*hy)+4*(home[j+1]-y);
      const vx=velocity[k]=velocity[k]*falloff+ax*(1-falloff)*.25;
      const vy=velocity[k+1]=velocity[k+1]*falloff+ay*(1-falloff)*.25;
      tails[t]=stars[j]=(x+dt*vx)*depth;
      tails[t+1]=stars[j+1]=(y+dt*vy)*depth;
      tails[t+2]=tails[t+5]=home[j+2];
      tails[t+3]=stars[j]-vx*exposure*depth;
      tails[t+4]=stars[j+1]-vy*exposure*depth;
    }
    points.geometry.attributes.position.needsUpdate=trails.geometry.attributes.position.needsUpdate=true;
  };
}

// Shards tumble away with the impact velocity. Infall instead produces a
// pair of narrow stardust jets. One reusable mesh per simultaneous event.
function debris(space,random){
  const dust=impact(random),ring=new T.Mesh(new T.RingGeometry(.987,1,88),
    new T.MeshBasicMaterial({blending:T.AdditiveBlending,transparent:true,depthWrite:false,color:0xffca78}));
  const rock=new T.InstancedMesh(new T.TetrahedronGeometry(1,0),
    new T.MeshPhongMaterial({flatShading:true,transparent:true,depthWrite:false,side:T.DoubleSide}),24);
  rock.frustumCulled=false;
  const chips=Array.from({length:rock.count},()=>{
    const angle=random()*TAU;
    return {dir:new T.Vector3(Math.cos(angle),Math.sin(angle),random()-.5),
      size:.04+.16*random(),speed:.5+random()*1.4};
  });
  const tmp=new T.Object3D();
  space.add(dust,ring,rock);
  return event=>{
    const jet=event.type==='jet',crash=event.type==='shards';
    const t=Math.min(1,event.age/(jet?1.32:crash?1.05:.47));
    dust.visible=t<1;ring.visible=t<1&&!jet;rock.visible=t<1&&crash;
    if(t>=1)return;
    ring.position.copy(event.p);dust.position.copy(event.p);
    const distance=1-(1-t)**3;
    if(jet){
      dust.rotation.z=.31;
      dust.scale.set(.22*distance+.04,2.36*distance,.18);
      dust.material.color.setHex(0xb3dcff);
    }else{
      dust.rotation.z=0;
      dust.material.color.setHex(0xffc98c);
      dust.scale.setScalar(distance*event.energy*1.18);
      ring.scale.setScalar((1-(1-t)**2)*event.energy*1.15);
      ring.material.opacity=.46*(1-t)**3;
    }
    dust.material.opacity=(jet?.81:.48)*(1-t)**1.4;
    if(!rock.visible)return;
    rock.position.copy(event.p).addScaledVector(event.v,t);
    rock.material.color.setHex(['spiral','ocean'].includes(event.kind)?0x8adfff:0xffb666);
    rock.material.opacity=1-t*t;
    chips.forEach(({dir,size,speed},i)=>{
      tmp.position.copy(dir).multiplyScalar(.17+distance*event.energy*speed);
      tmp.position.y-=.36*t*t;
      tmp.rotation.set(i+t*6,t*speed*7,i+t*3);
      tmp.scale.set(1,.72,.5).multiplyScalar(size*(1-t*t));
      tmp.updateMatrix();rock.setMatrixAt(i,tmp.matrix);
    });
    rock.instanceMatrix.needsUpdate=true;
  };
}

export function cosmos(scene,random){
  const sim=universe(),space=new T.Group(),aim=new T.Vector3();
  space.position.z=-2.6;space.scale.setScalar(10.6/8);scene.add(space);
  const models=sim.bodies.map(body=>{
    const {kind,radius:r}=body,group=new T.Group(),surface=new T.Group();
    group.add(surface);space.add(group);
    const hole=kind==='void',sun=kind==='sun',spiral=kind==='spiral'||kind==='whorl';
    let stars,arms;
    if(spiral){
      stars=galaxy(kind==='whorl',random);
      stars.scale.setScalar(r*1.92);surface.add(stars);
      surface.rotation.x=kind==='whorl'?.80:.54;
      arms=glow(r*3.84,noise+`
        uniform vec3 tint;
        void main(){
          vec2 p=(v-.5)*2.;float r=length(p);
          float a=atan(p.y,p.x+.00001)-r*6.1;
          float dust=cloud(p*8.);
          float density=pow(.5+.5*cos(a*3.+dust*1.5-.73),4.);
          float spiral=density*(.55+dust)*(1.-smoothstep(.36,1.,r));
          vec3 c=mix(tint,vec3(1.,.84,.57),exp(-r*4.));
          gl_FragColor=vec4(c*(spiral*.64+.16*exp(-r*3.)+.95*exp(-r*9.)),1.);
        }`,
        {tint:{value:kind==='whorl'?new T.Vector3(1.,.47,.14):new T.Vector3(.17,.64,1.)}});
      surface.add(arms);
    }else if(hole){
      const core=new T.Mesh(new T.SphereGeometry(r*.87,42,32),new T.MeshBasicMaterial({color:0x010205}));
      surface.add(core,disc(r,true));
      const crescent=glow(3.9*r,`
        void main(){
          vec2 p=v-.5;float r=length(p);
          float a=abs(r-.23);
          float light=exp(-a*138.)+.41*exp(-a*31.);
          gl_FragColor=vec4(vec3(1.,.70,.34)*light*(1.35+p.x),1.);
        }`);
      group.add(crescent);
    }else{
      surface.add(world(kind,r));
      if(kind==='rings')surface.add(disc(r,false));
    }
    group.rotation.z=hole?.31:kind==='rings'?-.34:-.47;
    const shade=(hole||sun||kind==='whorl')?[1,.43,.14]:[.18,.6,1];
    const shine=glow(r*5.4,`
      uniform float energy,core;uniform vec3 tint;void main(){
        vec2 p=v-.5;float d=length(p);
        float ray=exp(-min(abs(p.x),abs(p.y))*275.)*exp(-d*8.);
        float l=energy*exp(-d*6.)+core*(exp(-d*28.)*1.9+ray*.45);
        gl_FragColor=vec4(tint*l*(1.-smoothstep(.27,.5,d)),1.);
      }`,{tint:{value:new T.Vector3(...shade)},core:{value:spiral?1:sun?1.7:0},energy:{value:0}});
    group.add(shine);
    return {group,surface,stars,arms,shine,body,sun,hole,spiral};
  });
  const flares=sim.flares.map(()=>debris(space,random));
  const field=starfield(space,random);
  const cursor=glow(2,`
    void main(){
      vec2 p=v-.5;float a=atan(p.y,p.x),r=length(p);
      float marks=smoothstep(.52,.66,cos(a*4.));
      float c=exp(-abs(r-.402)*174.)*(.21+1.72*marks);
      gl_FragColor=vec4(vec3(.65,.96,1.)*c,1.);
    }`);
  const sight=glow(.44,`void main(){vec2 p=v-.5;
    float c=exp(-length(p)*22.)*2.+exp(-min(abs(p.x),abs(p.y))*110.)*max(0.,1.-2.*length(p));
    gl_FragColor=vec4(vec3(.92,.97,1.)*c,1.);}`);
  space.add(cursor,sight);
  // A short trail records the caught world's actual path through depth.
  // Stopping the hand lets the tail catch up instead of drawing a fixed arc.
  const trail=Array.from({length:30},()=>new T.Vector3());
  const thread=new T.BufferGeometry(),vertices=new Float32Array(trail.length*3);
  thread.setAttribute('position',new T.BufferAttribute(vertices,3));
  const wake=new T.Points(thread,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{scale:{value:1},power:{value:0}},
    vertexShader:`uniform float scale;varying float t;
      void main(){t=1.-float(gl_VertexID)/30.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=scale*(.6+t*.4);}`,
    fragmentShader:`uniform float power;varying float t;
      void main(){vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(mix(vec3(.14,.36,1.),vec3(1.,.55,.14),t)*power*t*exp(-dot(p,p)*17.),1.);}`
  }));
  wake.frustumCulled=false;space.add(wake);
  const releaseAim=new T.Vector3(),direction=new T.Vector3(),target=new T.Vector3(),holeCentre=new T.Vector3();
  const blackHole=sim.bodies.find(b=>b.kind==='void');
  let lastBody=null,brightness=0;
  let previousTime=null;
  return (time,x,y,cast,open,height,aspect,hover,playing)=>{
    const dt=previousTime===null?0:Math.max(0,time-previousTime);previousTime=time;
    aimPoint(x,y,open,aim,aspect,hover);
    const flick=cast?.age===0&&!cast.held&&Number.isFinite(cast.x)&&Number.isFinite(cast.y);
    if(flick)aimPoint(cast.x*2-1,cast.y*2-1,open,releaseAim,aspect,hover);
    const selected=sim.update(playing?dt:0,aim,cast,open,flick?releaseAim:null);
    field(dt,aim,blackHole.p,height,hover,cast,playing);
    for(const {group,surface,stars,arms,shine,body,sun,hole,spiral} of models){
      group.position.copy(body.p);
      group.visible=body.phase!=='gone';
      surface.rotation.x+=body.spin.x*dt;surface.rotation.y+=body.spin.y*dt;
      surface.rotation.z+=body.spin.z*dt;
      if(body.spin.lengthSq()<.04){
        // After a flip, the spiral arms must eventually come back into view.
        const relax=1-Math.exp(-dt*.82);
        const rest=spiral?(body.kind==='whorl'?.80:.54):0;
        for(const key of ['x','y','z']){
          const angle=surface.rotation[key]-(key==='x'?rest:0);
          surface.rotation[key]-=Math.atan2(Math.sin(angle),Math.cos(angle))*relax;
        }
      }
      if(stars){
        arms.rotation.z=stars.rotation.z=time*(body.kind==='whorl'?-.39:.31);
        stars.material.uniforms.density=Math.min(2,height/480);
      }else if(!hole)surface.children[0].rotation.y=time*.19;
      shine.material.uniforms.energy.value=(sun?.79:spiral?.31:hole?.18:.08)+body.hit+
        (body===selected?(cast?.22:.12):0);
      group.scale.setScalar(body.scale*(1+body.hit*.065));
    }
    sim.flares.forEach((event,i)=>flares[i](event));
    const tether=selected.phase==='orbit';
    cursor.position.copy(selected.p);cursor.position.z+=.15;
    cursor.scale.setScalar(selected.radius*2.01);cursor.rotation.z=time*.49;
    cursor.visible=sight.visible=!cast&&hover>.1;
    sight.position.copy(aim);sight.position.z+=.62;
    if(lastBody&&lastBody.phase!=='orbit'){lastBody=null;brightness=0;}
    if(cast&&tether&&lastBody!==selected){
      for(const q of trail)q.copy(selected.p);
      lastBody=selected;brightness=0;
    }
    if(lastBody){
      const follow=1-Math.exp(-dt*78);
      for(let i=trail.length-1;i>=1;i--)trail[i].lerp(trail[i-1],follow);
      trail[0].copy(lastBody.p);
      trail.forEach((q,i)=>q.toArray(vertices,i*3));
      thread.attributes.position.needsUpdate=true;
      brightness+=((cast?Math.min(1,lastBody.v.length()*.19):0)-brightness)*(1-Math.exp(-dt*9));
      if(!cast&&brightness<.01)lastBody=null;
    }
    wake.visible=brightness>.01;
    wake.material.uniforms.scale.value=height*.014;
    wake.material.uniforms.power.value=brightness*.13;
    space.updateMatrixWorld();
    holeCentre.copy(blackHole.p).applyMatrix4(space.matrixWorld);
    direction.copy(aim).applyMatrix4(space.matrixWorld);
    target.copy(selected.p).applyMatrix4(space.matrixWorld);
    return {direction,target,holeCentre,tether,radius:selected.radius*space.scale.x};
  };
}
