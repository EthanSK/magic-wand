import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {jumpLight} from './arrivals.mjs';
import {deepSky} from './phenomena.mjs';
import {encounter} from './visitors.mjs';
import {universe,aimPoint,halfHeight,visiting} from './orbit.mjs';
import {celestial,grain,accretionRoll} from './worlds.mjs';
import {debris} from './flares.mjs';
import {galaxy} from './galaxy.mjs';

const TAU=2*Math.PI;
const panel=`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
function glow(size,shader,uniforms={}){
  return new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms,
    vertexShader:panel,fragmentShader:'varying vec2 v;'+shader
  }));
}

// Near and far clouds use separate positions in the well. The colder
// filaments emerge from behind the warmer knots as the observer moves.
export function nebula(){
  const sky=new T.Group();
  for(const near of [false,true]){
    const depth=near?-5.1:-9.4;
    const size=10.4*(1-depth/8);
    const dust=new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
      vertexShader:panel,depthWrite:false,transparent:true,
      uniforms:{nearby:{value:near},phase:{value:0}},
      fragmentShader:grain+/* glsl */`
        uniform bool nearby;uniform float phase;
        varying vec2 v;
        // Wispy ridges on scales from a quarter of the aperture to a
        // single bright thread. Band-limit each octave in the short view.
        float filaments(vec2 p,float band){
          float n=0.,s=.5,a=1.;
          for(int k=0;k<8;k++){
            float line=sq(1.-abs(2.*noise2(p)-1.));
            float f=mix(.42,line,1.-smoothstep(.48,1.37,band));
            n+=s*f*a;
            a=.32+.68*f;
            p=mat2(1.6,1.14,-1.14,1.6)*p+vec2(9.5,18.);
            s*=.65;band*=1.96;
          }
          return n;
        }
        void main(){
          vec2 p=(v-.5)*10.4;
          float r=length(p);
          if(r>4.72)discard;
          vec2 uv=turn(nearby?.58:.47)*p;
          float width=fwidth(uv.x);
          vec2 q=uv*vec2(.67,1.);
          float shift=phase*(nearby?.006:.002);
          vec2 warp=vec2(cloud(q+18.+shift),cloud(q+4.31-shift))-.5;
          q+=warp*1.39;
          float veil=cloud(q*1.46+vec2(warp.x,shift));
          float ridges=filaments(q*2.+veil*.6,width*3.);
          float silk=filaments(q*4.+warp*1.186,width*5.);
          float shimmer=clamp(.57*ridges+.55*silk,0.,1.);
          float spine=uv.y+.47*uv.x-.4+.56*sin(1.64*uv.x)+2.1*warp.y;
          float edge=1.-smoothstep(3.64,4.72,r);
          vec3 c;float a;
          if(nearby){
            float gas=exp(-sq((spine+.27)*1.22));
            float fog=gas*smoothstep(.26,.97,ridges+.49*silk)*(.6+.31*veil);
            float spark=pow(shimmer,4.)*.87*gas;
            vec3 smoke=mix(vec3(.013,.031,.053),vec3(.285,.65,.88),smoothstep(.09,.76,fog));
            float warmth=smoothstep(.04,.86,veil+.39*warp.x);
            smoke=mix(smoke,vec3(.72,.337,.136)*(.26+fog),warmth);
            c=smoke+vec3(.633,.808,1.)*spark;
            a=fog*.64+spark*.27;
          }else{
            float arc=abs(length(uv*vec2(.76,.704)+warp*1.39+vec2(.16,.32))-2.07);
            float knot=exp(-arc*1.83);
            float colour=.17+.81*smoothstep(.0,.91,veil-.21*uv.y);
            vec3 blue=vec3(.019,.212,.498),ember=vec3(.596,.251,.107);
            float strength=(.39+.75*knot)*(.37+.97*shimmer);
            float rim=pow(ridges,4.)*.46*knot;
            c=mix(blue,ember,colour)*strength*strength+vec3(.74,.54,.35)*rim;
            c+=vec3(.024,.079,.134)*(.47+.36*veil);
            a=.14+.36*knot+.18*shimmer;
          }
          gl_FragColor=vec4(c,clamp(a*edge,0.,.71));
        }`
    }));
    dust.position.z=depth;dust.renderOrder=near?-3:-4;
    sky.add(dust);
  }
  return sky;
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
    uniforms:{size:{value:1},strength:{value:1},clock:{value:0}},
    vertexShader:`uniform float size,strength,clock;varying vec3 ink;varying float ray;
      void main(){
        float id=float(gl_VertexID);
        float pulse=sin(id*67.+clock*(.75+color.g*1.4));
        ray=smoothstep(.69,.89,color.g);
        ink=color*strength*(.94+.22*pulse+.67*ray);
        gl_PointSize=clamp(size*(.85+1.75*color.g),1.,5.)*(1.+ray*3.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ink;varying float ray;
      void main(){
        vec2 q=abs(gl_PointCoord-.5);float d=length(q);
        float light=exp(-dot(q,q)*(13.+144.*ray));
        light+=ray*(exp(-min(q.x,q.y)*65.)+.21)*exp(-d*7.);
        gl_FragColor=vec4(ink*light,1.);}`}));
  const trails=new T.LineSegments(cloud(tails,tints),new T.LineBasicMaterial(paint));
  points.frustumCulled=trails.frustumCulled=false;
  space.add(points,trails);
  let pull=0;
  return (dt,aim,hole,height,hover,cast)=>{
    const gain=cast?1-cast.fade:0;
    pull+=(gain-pull)*(1-Math.exp(-dt*5));
    const force=.26*hover+pull;
    const exposure=.018+.033*force;
    // Keep the same stars on the first hover, release and wake. Only the
    // length of their trails and luminance follow the hand. — GPT-6.3 Astra
    points.material.uniforms.clock.value+=dt;
    points.material.uniforms.strength.value=.81+.45*Math.min(1,force);
    points.material.uniforms.size.value=Math.max(.88,height/520);
    trails.material.opacity=.16+.29*force;
    for(let i=0;i<count;i++){
      const j=i*3,k=i*2,t=j*2;
      // A star at depth z projects into the same sky coordinate as its
      // neighbours. Integrate it there, then return to its own depth.
      const depth=1-home[j+2]/8;
      const x=stars[j]/depth,y=stars[j+1]/depth;
      const dx=x-aim.x,dy=y-aim.y,r2=dx*dx+dy*dy;
      const hx=x-hole.x,hy=y-hole.y;
      // Resolve individual streams within the vortex. The depth and
      // angular momentum of each star affect the radius it settles into.
      const layer=(-home[j+2]-1.4)/1.7;
      const damping=3.48+3.27*layer;
      const falloff=Math.exp(-dt*damping);
      const tide=force*(16.+22.*layer)/(.177+.86*layer*layer+r2*r2);
      const sink=.89/(.13+hx*hx+hy*hy);
      const drag=.22+.98*layer;
      const ax=tide*(-drag*dx-dy)+sink*(hy-.41*hx)+4*(home[j]-x);
      const ay=tide*(-drag*dy+dx)+sink*(-hx-.41*hy)+4*(home[j+1]-y);
      const vx=velocity[k]=velocity[k]*falloff+ax*(1-falloff)/damping;
      const vy=velocity[k+1]=velocity[k+1]*falloff+ay*(1-falloff)/damping;
      tails[t]=stars[j]=(x+dt*vx)*depth;
      tails[t+1]=stars[j+1]=(y+dt*vy)*depth;
      tails[t+2]=tails[t+5]=home[j+2];
      tails[t+3]=stars[j]-vx*exposure*depth;
      tails[t+4]=stars[j+1]-vy*exposure*depth;
    }
    points.geometry.attributes.position.needsUpdate=trails.geometry.attributes.position.needsUpdate=true;
  };
}

// A grazing comet crosses the quiet sky from time to time. Its dust
// trails the orbit while the ion tail fans away from the head. Draw it
// behind the lens, so an otherwise quiet crossing can split into arcs.
function visitors(space){
  const streak=glow(4.2,`
    uniform float age;
    void main(){
      vec2 p=(v-.5)*4.2;
      float back=max(0.,-p.x),d=length(p);
      float wake=exp(-back*1.56)*(1.-smoothstep(1.46,2.1,back))*smoothstep(0.,.068,back);
      float dust=abs(p.y+.103*back*back);
      float wide=exp(-dust/(.012+.061*back));
      float fine=exp(-abs(p.y-.022*back)/(.006+.011*back));
      vec3 c=(vec3(.69,.79,1.)*fine+.46*vec3(.53,.81,1.)*wide)*wake;
      c+=vec3(.48,.79,1.)*(exp(-d*13.)*.7+2.1*exp(-d*68.));
      c+=vec3(1.)*exp(-min(abs(p.x),abs(p.y))*190.)*exp(-d*14.);
      gl_FragColor=vec4(c*smoothstep(0.,.19,age)*(1.-smoothstep(.72,1.,age)),1.);
    }`,{age:{value:0}});
  space.add(streak);
  return time=>{
    const pass=(time+5)/11.6,index=Math.floor(pass),age=(pass-index)*3.65;
    streak.visible=age<1;
    if(!streak.visible)return;
    const side=index%2?-1:1;
    streak.position.set((age-.5)*10*side,1.44*Math.cos(4.5*index)+.58-3.6*age*age,-1.46);
    streak.rotation.z=Math.atan2(-7.2*age,10*side);
    streak.material.uniforms.age.value=age;
  };
}

export function cosmos(scene,random,maps,skyScene,discs,guests,lighting,firstPass){
  const sim=universe(firstPass),space=new T.Group(),aim=new T.Vector3();
  space.position.z=-2.6;space.scale.setScalar(10.6/8);scene.add(space);
  const distant=new T.Group();
  distant.position.copy(space.position);distant.scale.copy(space.scale);skyScene.add(distant);
  const eye=new T.Vector3();
  const sun=sim.bodies.find(body=>body.kind==='sun');
  const models=sim.bodies.map(body=>{
    const {kind,radius:r}=body,group=new T.Group(),surface=new T.Group();
    group.add(surface);
    const spiral=kind==='spiral'||kind==='whorl',warm=['void','sun','whorl','rings'].includes(kind);
    (spiral?distant:space).add(group);
    const visitor=visiting.includes(kind);
    const paint=visitor?encounter(surface,r,guests,lighting,sim.bodies):spiral?galaxy(kind,r,surface,discs):celestial(kind,r,surface,maps);
    const companion=sim.bodies.find(b=>b!==body&&['rings','ocean'].includes(b.kind));
    const rest=kind==='whorl'?1.08:spiral?.53:0;
    surface.rotation.x=rest;
    group.rotation.z=kind==='rings'?-.34:kind==='ocean'?.402:kind==='whorl'?.45:spiral?-.47:0;
    const shine=glow(r*5.4,`
      uniform float energy;uniform vec3 tint;
      void main(){
        float d=length(v-.5);
        gl_FragColor=vec4(tint*energy*exp(-d*6.)*(1.-smoothstep(.27,.5,d)),1.);
      }`,{tint:{value:warm?new T.Vector3(1,.56,.26):new T.Vector3(.19,.62,1)},energy:{value:0}});
    group.add(shine);
    return {group,surface,paint,shine,body,rest,companion,spiral,visitor};
  });
  const jump=jumpLight(space);
  const flares=sim.flares.map(()=>debris(space,random));
  const field=starfield(distant,random),visit=visitors(distant);
  const event=deepSky(distant,random,firstPass);
  // No reticle chasing the nearest world. The light at the end of the
  // strand settles onto the one the hand actually caught.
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
  const disc=models.find(({body})=>body===blackHole).surface;
  let lastBody=null,brightness=0;
  let previousTime=null;
  return (time,x,y,cast,open,height,aspect,hover,playing,camera,zoom=0)=>{
    const dt=previousTime===null?0:Math.max(0,time-previousTime);previousTime=time;
    const half=halfHeight(open,aspect,hover,zoom);
    aimPoint(x,y,open,aim,aspect,hover,zoom);
    const flick=cast?.age===0&&!cast.held&&Number.isFinite(cast.x)&&Number.isFinite(cast.y);
    if(flick)aimPoint(cast.x*2-1,cast.y*2-1,open,releaseAim,aspect,hover,zoom);
    // Ease into a slower drift between interactions. Keep picking, spin
    // and gravity in this one simulation, without replaying hidden time.
    const selected=sim.update(playing?dt:dt*.45,aim,cast,open,flick?releaseAim:null,half);
    jump(sim.bodies.at(-1));
    visit(time);
    field(dt,aim,blackHole.p,height,hover,cast);
    event(time,cast,aim,selected,height,half);
    eye.subVectors(camera,space.position).divide(space.scale);
    const scale=height/(2*half);
    for(const {group,surface,paint,shine,body,rest,companion,spiral,visitor} of models){
      group.position.copy(body.p);
      group.visible=!!body.breakup||body.phase!=='gone'&&body.scale>.001;
      if(!group.visible)continue;
      // Spin the arms around the disc normal. A flick never flips the whole galaxy.
      if(!spiral&&!visitor&&!body.breakup&&!body.stream){
        surface.rotation.x+=body.spin.x*dt;surface.rotation.y+=body.spin.y*dt;
        surface.rotation.z+=body.spin.z*dt;
        if(body.spin.lengthSq()<.04){
          // Let the equator settle after a flip.
          const relax=1-Math.exp(-dt*.82);
          for(const key of ['x','y','z']){
            const angle=surface.rotation[key]-(key==='x'?rest:0);
            surface.rotation[key]-=Math.atan2(Math.sin(angle),Math.cos(angle))*relax;
          }
        }
      }
      group.scale.setScalar(body.breakup?1:body.scale*(1+body.hit*.065));
      const pixels=body.radius*group.scale.x*scale/(1-body.p.z/8);
      paint(time,body,sun,pixels,companion,eye);
      shine.material.uniforms.energy.value=visitor?0:(body.breakup?Math.exp(-body.elapsed*9):.82*body.hit)+(body===selected?.21*sim.grip:0);
    }
    const roll=accretionRoll(disc.rotation);
    sim.flares.forEach((event,i)=>flares[i](event,blackHole.p,roll,height));
    const grip=sim.grip;
    if(lastBody&&lastBody.phase!=='orbit'){lastBody=null;brightness=0;}
    if(cast&&selected&&lastBody!==selected){
      for(const q of trail)q.copy(selected.p);
      lastBody=selected;brightness=0;
    }
    if(lastBody){
      const follow=1-Math.exp(-dt*78);
      for(let i=trail.length-1;i>=1;i--)trail[i].lerp(trail[i-1],follow);
      trail[0].copy(lastBody.p);
      trail.forEach((q,i)=>q.toArray(vertices,i*3));
      thread.attributes.position.needsUpdate=true;
      brightness+=((cast?grip*Math.min(1,lastBody.v.length()*.19):0)-brightness)*(1-Math.exp(-dt*9));
      if(!cast&&brightness<.01)lastBody=null;
    }
    wake.visible=brightness>.01;
    wake.material.uniforms.scale.value=height*.014;
    wake.material.uniforms.power.value=brightness*.13;
    space.updateMatrixWorld();
    holeCentre.copy(blackHole.p).applyMatrix4(space.matrixWorld);
    direction.copy(aim).applyMatrix4(space.matrixWorld);
    // Blend the beam endpoint in world space, including on a second
    // catch. Empty sky is a perfectly valid place to cast.
    target.copy(aim);
    if(selected)target.lerp(selected.p,grip);
    target.applyMatrix4(space.matrixWorld);
    return {direction,target,holeCentre,grip,roll,kind:selected?.kind||'sky',
      holeRadius:blackHole.radius*space.scale.x*(1+blackHole.hit*.065),
      charge:Math.min(1,blackHole.hit+(sim.caught===blackHole?.76*grip:0)),
      radius:(selected?.radius||.06)*space.scale.x};
  };
}
