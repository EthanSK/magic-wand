import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {jumpLight,historic} from './arrivals.mjs';
import {deepSky} from './phenomena.mjs';
import {encounter,salvage,brokenShips} from './visitors.mjs';
import {universe,aimPoint,halfHeight,visiting} from './orbit.mjs';
import {tidalUniforms,tidalVertex} from './tides.mjs';
import {celestial,wanderer,brokenWorlds,looseRings,grain,solid} from './worlds.mjs';
import {debris,moonTrails} from './flares.mjs';
import {galaxy} from './galaxy.mjs';
import {spaceflight} from './rocket.mjs';

const TAU=2*Math.PI;
const panel=`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
function glow(size,shader,uniforms={}){
  return new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms,
    vertexShader:panel,fragmentShader:'varying vec2 v;'+shader
  }));
}

// Ethan on the last sky: "I don't want like the new nebula added now, the
// brown stuff just stuck at the bottom. Remove that." A nebula is not a
// backdrop here. Each is a thing in the sky, in real depth and in colour. It
// can be caught, thrown, stirred with the hand, flown through, and drawn
// into a black hole a thread at a time. It is only particles, so there is no
// surface to fold or go angular while that happens.
const motes=12500,puffs=2100;
const nebulaVertex=grain+solid+tidalVertex+/* glsl */`
  attribute float chance;
  uniform int form;
  uniform float time,scale,share,vigour,seed,beams;
  uniform vec3 inner,middle,outer,lag;
  uniform vec4 touch,guest;
  varying vec3 ink;
  varying float kind;
  vec3 swirl(vec3 p){
    return vec3(noise3(p),noise3(p+17.3),noise3(p+41.9))*2.-1.;
  }
  vec3 heading(float a,float b){
    float h=2.*b-1.;return vec3(sqrt(max(0.,1.-h*h))*vec2(cos(TAU*a),sin(TAU*a)),h);
  }
  // Push gas out of the way of something passing through, and round it.
  vec3 part(vec3 p,vec4 by,float grip,out float lit){
    vec3 away=p-by.xyz;
    lit=by.w*exp(-dot(away,away)*grip);
    vec3 n=away/max(.05,length(away));
    return lit*(.26*n+.34*vec3(-n.y,n.x,.2*n.z));
  }
  void main(){
    float id=float(gl_VertexID),u=position.x,v=position.y,w=position.z,x=chance;
    bool star=id<30.,puff=!star&&id<${puffs+30}.;
    kind=star?2.:puff?1.:0.;
    float a=TAU*u,h=2.*v-1.;
    // hue: 0 inner, 1 middle, 2 outer. lum: how brightly this bit glows.
    float hue=1.,lum=1.,spread=(w+x-1.);
    vec3 dir=heading(u,v),p=dir;
    if(form==0){
      // Ring and Helix: a barrel of gas seen down its length, so the middle
      // looks hollow. Blue inside, where the dead star's light is hardest.
      float knot=noise3(vec3(3.*cos(a),3.*sin(a),seed));
      float r=.60+.17*spread+.10*(knot-.5);
      p=vec3(r*cos(a),.88*r*sin(a),.36*h*(1.-.5*spread*spread));
      hue=2.*smoothstep(.45,.76,r);lum=.45+1.1*knot;
      if(x<.2){r=.47*sqrt(w);p=vec3(r*cos(a),.88*r*sin(a),.3*h);hue=.1;lum=.42;}
      else if(x>.86){
        // Knots of gas pointing back at the star, each with a faint tail.
        float k=floor(u*46.),b=TAU*(k+hash(vec2(k,seed)))/46.;
        r=.74+.32*w;p=vec3(r*cos(b+.014*h),.88*r*sin(b+.014*h),.22*(hash(vec2(k,9.))-.5));
        hue=2.;lum=.95*exp(-3.4*w)+.12;
      }
    }else if(form==1){
      // Crab: a cage of bright filaments round a ball of blue light.
      if(x<.34){
        p=dir*.60*pow(w,.45)*vec3(1.,.74,.82);hue=0.;lum=.75;
      }else{
        float k=floor(u*34.);
        vec3 from=heading(hash(vec2(k,1.+seed)),hash(vec2(k,2.+seed)));
        vec3 to=heading(hash(vec2(k,3.+seed)),hash(vec2(k,4.+seed)));
        p=normalize(mix(from,to,v)+.001)*(.96-.36*sin(PI*v)*hash(vec2(k,5.)));
        p+=.13*swirl(p*3.2+k)+.018*(2.*vec3(w,x,fract(w*91.7))-1.);
        p*=vec3(1.,.74,.82);hue=.9+1.1*hash(vec2(k,6.));lum=.35+1.6*noise3(p*7.+k);
      }
    }else if(form==2){
      // Orion: a bright hollow in a cloud, opened by a handful of new stars.
      p=dir*pow(w,.5);
      p+=.42*swirl(p*1.7+seed)+.16*swirl(p*4.4+seed);
      float fibre=fold(p*3.1+seed),near=length(p-vec3(-.12,.06,.1));
      lum=2.6*sq(smoothstep(.3,.68,fibre))*(.35+1.1*exp(-2.2*near))+.05;
      hue=clamp(1.75*near+.9*(fibre-.48),0.,2.);p*=.92;
    }else if(form==3){
      // Butterfly: two lobes blown out of a tight waist.
      float s=sign(h),t=pow(abs(h),.8),grooves=noise3(vec3(5.*cos(a),5.*sin(a),1.4*t+seed));
      float r=(.05+.62*pow(t,1.25)*(1.15-.5*t))*(.84+.2*w+.14*(grooves-.5));
      p=vec3(r*cos(a),s*1.02*t,.8*r*sin(a));
      p+=.05*swirl(p*5.+seed);
      hue=2.*smoothstep(.12,.95,t+.3*(grooves-.5));lum=(.3+1.7*sq(grooves))*(1.25-.75*t);
    }else if(form==4){
      // Cat's Eye: shells inside shells, each thrown off at a new angle.
      float k=floor(x*5.);
      if(k<3.){
        p=dir*(1.+.03*spread)*vec3(.27+.09*k,.54-.03*k,.30+.06*k);
        p.xy=turn(.75*k+seed)*p.xy;p+=.03*swirl(p*8.+k);
        hue=.55*k;lum=.8+.6*noise3(p*9.);
      }else{
        k=floor(w*5.);p=dir*(.58+.095*k+.006*spread);hue=1.35+.13*k;lum=.42-.04*k;
      }
    }else if(form==5){
      // Veil: what is left of a star that blew up. Sheets seen edge-on make
      // bright ropes, blue where it is hottest and red where it has cooled.
      float ripple=noise3(dir*2.6+seed),rope=1.-abs(2.*noise3(dir*4.2+1.4*ripple+seed)-1.);
      p=dir*(.90+.11*(ripple-.5)+.012*spread);
      lum=2.2*pow(rope,5.)*smoothstep(.28,.62,noise3(dir*1.6+seed+8.))+.03;
      hue=clamp(3.2*(ripple-.2),0.,2.);
    }else{
      // Rosette: petals round a clearing with a young cluster in it.
      float petal=noise3(vec3(2.3*cos(a),2.3*sin(a),seed)),r=.33+.62*sqrt(w)*(.68+.6*petal);
      p=vec3(r*cos(a),r*sin(a),.3*h*(.4+r));p+=.12*swirl(p*3.6+seed);
      float fibre=fold(p*4.+seed);
      lum=2.4*sq(smoothstep(.3,.66,fibre))+.06;hue=clamp(.6+1.9*(r-.36),0.,2.);
    }
    if(star){
      // The star that made it, then any cluster still inside.
      bool first=id<1.,cluster=form==2||form==6;
      p=first?vec3(0.):.34*(vec3(u,v,w)*2.-1.)*(.3+x);
      lum=first?1.:cluster?.25+.75*x*x:0.;
    }
    // Slow turbulence, larger when it has just been knocked about.
    p+=(.018+.05*vigour)*swirl(p*2.3+vec3(0.,.07*time,seed));
    // Loose outer gas is left behind when the whole cloud is thrown.
    p-=lag*(.05+.4*x*x)*dot(p,p);
    float lit,pass;
    p+=part(p,touch,7.,lit);p+=part(p,guest,9.,pass);
    vec4 q=displace(p*(1.+.12*vigour));
    float seen=star?1.:1.-smoothstep(share-.06,share,fract(id*.618034));
    if(q.w<=0.||seen<=0.||lum<=.02){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
    vec3 tint=hue<1.?mix(inner,middle,hue):mix(middle,outer,hue-1.);
    float bright=pow(fract(id*.7548777+w),6.);
    ink=tint*lum*(puff?.082:(.17+1.5*bright)/sqrt(share));
    if(!puff&&!star)ink=mix(ink,vec3(dot(ink,vec3(.4))),.35*bright);
    if(star)ink=mix(inner,vec3(1.),.72)*lum*(1.+beams*.4*sin(time*8.));
    ink*=1.+1.5*vigour+2.4*lit+1.2*pass;
    // It heats up as it is squeezed into the stream.
    float squeeze=1.-smoothstep(.06,.75,q.w);
    ink=mix(ink,vec3(1.,.72,.44)*(.10+.5*bright)*(puff?.3:1.),.7*squeeze)*seen*smoothstep(0.,.05,q.w);
    float size=puff?scale*(.10+.09*x)*(.25+.75*q.w):star?(lum>.9?17.:7.)*sqrt(scale/150.):(.95+1.5*bright)*sqrt(scale/150.);
    gl_PointSize=clamp(size,1.,puff?72.:30.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
  }`;
const nebulaFragment=/* glsl */`
  varying vec3 ink;varying float kind;
  void main(){
    vec2 p=gl_PointCoord-.5;
    float d=dot(p,p)*4.;
    if(d>1.)discard;
    float soft=(1.-d)*(1.-d);
    float light=kind<.5?soft:kind<1.5?soft*soft:exp(-34.*d)+.3*soft*exp(-min(abs(p.x),abs(p.y))*38.);
    gl_FragColor=vec4(ink*light,1.);
  }`;

export function nebula(r,surface,random,bodies){
  const count=30+puffs+motes,seeds=new Float32Array(3*count),chance=new Float32Array(count);
  for(let i=0;i<count;i++){
    chance[i]=random();
    for(let k=0;k<3;k++)seeds[3*i+k]=random();
  }
  const cloud=new T.BufferGeometry();
  cloud.setAttribute('position',new T.BufferAttribute(seeds,3));
  cloud.setAttribute('chance',new T.BufferAttribute(chance,1));
  const tides=tidalUniforms(),v3=()=>({value:new T.Vector3()});
  const u={...tides.u,form:{value:0},time:{value:0},scale:{value:1},share:{value:1},vigour:{value:0},
    seed:{value:0},beams:{value:0},inner:v3(),middle:v3(),outer:v3(),lag:v3(),
    touch:{value:new T.Vector4()},guest:{value:new T.Vector4()}};
  const points=new T.Points(cloud,new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:nebulaVertex,fragmentShader:nebulaFragment}));
  points.frustumCulled=false;points.renderOrder=1;
  const gas=new T.Group(),size=2.25*r;gas.scale.setScalar(size);gas.add(points);surface.add(gas);
  const turned=new T.Quaternion(),local=new T.Vector3();
  let worn=null,last=null,warmth=0;
  return (time,body,sun,pixels,companion,camera,aim,hover)=>{
    const {look,stream}=body,dt=last===null?0:Math.max(0,Math.min(.6,time-last));last=time;
    if(look!==worn){
      worn=look;gas.rotation.set(0,0,0);
      for(const [key,value] of Object.entries(look.paint)){
        if(Array.isArray(value))u[key].value.fromArray(value);else u[key].value=value;
      }
    }
    if(!stream)gas.rotation.y+=dt*look.day;
    const unit=size*surface.parent.scale.x,wide=pixels*2.25;
    turned.copy(surface.parent.quaternion).multiply(surface.quaternion).multiply(gas.quaternion).invert();
    u.time.value=time;u.scale.value=wide;u.vigour.value=body.excited;
    u.share.value=Math.min(1.06,Math.max(.4,.24+wide/330));
    u.lag.value.copy(body.wake).applyQuaternion(turned).divideScalar(unit).clampLength(0,3.4).multiplyScalar(.45);
    // The hand reaches the gas along the line of sight, at the gas's depth.
    const depth=1-body.p.z/8;
    const pointing=stream?0:hover;
    warmth+=(pointing-warmth)*(1-Math.exp(-dt*7));
    local.set(aim.x*depth-body.p.x,aim.y*depth-body.p.y,0).applyQuaternion(turned).divideScalar(unit);
    u.touch.value.set(local.x,local.y,local.z,warmth);
    // Whatever solid thing is deepest inside opens a channel.
    let nearest=null,gap=1.5;
    for(const other of bodies){
      if(other===body||other.kind==='cloud'||other.phase!=='orbit'||other.scale<.5)continue;
      const d=other.p.distanceTo(body.p)/unit;
      if(d<gap){gap=d;nearest=other;}
    }
    if(nearest)local.subVectors(nearest.p,body.p).applyQuaternion(turned).divideScalar(unit);
    u.guest.value.set(local.x,local.y,local.z,nearest?.9*(1-T.MathUtils.smoothstep(gap,.8,1.5)):0);
    tides.update(body,gas,unit);
  };
}

// A few bright foreground stars, placed by eye in the gaps between the
// worlds. Six long spikes and two short ones are what Webb's mirror makes.
// x, y, size and warmth, at the brass rim.
const beacons=[
  [-2.75,1.75,.86,.05],[2.62,1.92,.74,.75],[-.95,2.05,.46,.2],[1.02,2.3,.38,.6],
  [.98,.22,.42,.1],[-3.2,.45,.36,.9],[3.25,.1,.54,.15],[-1.05,.05,.28,.7],
  [-.1,-1.55,.32,1],[2.45,-1.65,.44,.3],[-2.9,-1.35,.38,.8],[.72,-.55,.24,.4],
  [-2.2,2.6,.34,.5],[1.75,2.9,.5,.05],[-.35,3.1,.42,.35],[-3.1,-2.3,.32,.6],
  [.9,-2.6,.44,.1],[-1.3,-2.9,.36,.9],[2.9,-2.4,.34,.45]
];
const beaconVertex=/* glsl */`
  attribute vec4 glare;
  uniform float scale,phase;
  varying vec3 ink;varying float size;
  void main(){
    ink=glare.rgb*(1.+.05*sin(phase*1.3+position.x*9.));
    size=clamp(glare.a*scale*.92,9.,320.);
    gl_PointSize=size;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const beaconFragment=/* glsl */`
  varying vec3 ink;varying float size;
  float line(float d,float w){d/=w;return exp(-d*d);}
  void main(){
    // Measure in pixels so that a spike stays a hairline at any zoom.
    vec2 p=(gl_PointCoord-.5)*size;
    float r=2.*length(p)/size;
    if(r>1.)discard;
    float w=max(.55,max(.62,size*.0055)*(1.15-r));
    float spikes=line(p.x,w)+line(dot(p,vec2(.5,.8660254)),w)+line(dot(p,vec2(.5,-.8660254)),w);
    float light=.8*spikes*exp(-5.2*r)+.4*line(p.y,w)*exp(-11.*r)+.14*exp(-11.*r);
    float core=line(length(p),max(.9,size*.018));
    gl_FragColor=vec4((ink*light+mix(ink,vec3(1.),.8)*1.3*core)*(1.-smoothstep(.7,1.,r)),1.);
  }`;

function brightStars(){
  const u={phase:{value:0},scale:{value:1}};
  const places=new Float32Array(3*beacons.length),glare=new Float32Array(4*beacons.length);
  const cold=new T.Vector3(.60,.80,1),hot=new T.Vector3(1,.66,.38),ink=new T.Vector3();
  beacons.forEach(([x,y,size,warmth],i)=>{
    const z=-4.2-.9*(i%5);
    places.set([x*(1-z/8),y*(1-z/8),z],3*i);
    glare.set([...ink.lerpVectors(cold,hot,warmth).toArray(),size],4*i);
  });
  const points=new T.BufferGeometry();
  points.setAttribute('position',new T.BufferAttribute(places,3));
  points.setAttribute('glare',new T.BufferAttribute(glare,4));
  const stars=new T.Points(points,new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:beaconVertex,fragmentShader:beaconFragment}));
  stars.frustumCulled=false;stars.renderOrder=-1;
  return {stars,update(time,scale){u.phase.value=time;u.scale.value=scale;}};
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
    // Real skies have a few bright stars and a great many faint ones. An
    // even spread of brightness is what made this look like static.
    const c=.06+.82*random()**7;
    colours.set(random()<.24?[c,c*.76,c*.49]:[c*.70,c*.86,c],3*i);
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
        ray=smoothstep(.69,.84,color.g);
        ink=color*strength*(.94+.08*pulse+.67*ray);
        gl_PointSize=clamp(size*(.85+1.75*color.g),1.,5.)*(1.+ray*3.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ink;varying float ray;
      void main(){
        vec2 q=gl_PointCoord-.5;float d=length(q);
        float light=exp(-dot(q,q)*(13.+144.*ray));
        // Same six spikes as the bright stars. One telescope took this view.
        float spike=min(abs(q.x),min(abs(dot(q,vec2(.5,.8660254))),abs(dot(q,vec2(.5,-.8660254)))));
        light+=ray*(exp(-spike*65.)+.21)*exp(-d*7.);
        gl_FragColor=vec4(ink*light,1.);}`}));
  const trails=new T.LineSegments(cloud(tails,tints),new T.LineBasicMaterial(paint));
  points.frustumCulled=trails.frustumCulled=false;
  space.add(points,trails);
  let pull=0;
  return (dt,aim,hole,height,hover,cast,second=null,quake=0)=>{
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
      let ax=tide*(-drag*dx-dy)+sink*(hy-.41*hx)+4*(home[j]-x);
      let ay=tide*(-drag*dy+dx)+sink*(-hx-.41*hy)+4*(home[j+1]-y);
      if(second){
        // The smaller hole turns the other way, so the stars between the
        // two are pulled into a visible shear.
        const sx=x-second.x,sy=y-second.y,s=.42/(.09+sx*sx+sy*sy);
        ax-=s*(sy+.41*sx);ay+=s*(sx-.41*sy);
      }
      if(quake>0){
        // The merger rings space. A front of moving stars runs outwards.
        const far=Math.sqrt(hx*hx+hy*hy)+.001,front=(far-quake*2.1)*3.2;
        const kick=26*Math.exp(-front*front-quake*1.1)/far;
        ax+=kick*hx;ay+=kick*hy;
      }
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

export function cosmos(scene,random,maps,skyScene,discs,guests,lighting,firstPass,seed,outerLevels=()=>false,zonePlay=()=>true){
  const sim=universe(firstPass,seed,salvage(guests)),space=new T.Group(),aim=new T.Vector3();
  const lamps=brightStars();skyScene.add(lamps.stars);
  space.position.z=-2.6;space.scale.setScalar(10.6/8);scene.add(space);
  const distant=new T.Group();
  distant.position.copy(space.position);distant.scale.copy(space.scale);skyScene.add(distant);
  const eye=new T.Vector3();
  const sun=sim.bodies.find(body=>body.kind==='sun');
  const models=sim.bodies.map(body=>{
    const {kind,radius:r}=body,group=new T.Group(),surface=new T.Group();
    group.add(surface);
    const spiral=kind==='spiral'||kind==='whorl',warm=['void','rogue','sun','whorl','rings'].includes(kind);
    // Gas and galaxies go behind the lens, so a hole passing in front of one
    // bends it. Planets, stars and ships stay sharp in front.
    const deep=spiral||kind==='cloud';
    (deep?distant:space).add(group);
    const visitor=visiting.includes(kind)||historic.includes(kind);
    const paint=visitor?encounter(surface,r,guests,lighting,sim.bodies):spiral?galaxy(kind,r,surface,discs)
      :kind==='cloud'?nebula(r,surface,random,sim.bodies)
      :kind==='world'||kind==='star'?wanderer(kind,r,surface)
      :celestial(body.axis?'void':kind,r,surface,maps);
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
    // The meshes are built once at this size. A new occupant of the slot, or
    // a hole that has just grown, only changes the scale.
    return {group,surface,paint,shine,body,rest,companion,spiral,visitor,base:r,worn:null};
  });
  const jump=jumpLight(space);
  const flares=sim.flares.map(()=>debris(space,random));
  // Ethan wants a crash to leave "realistic parts that are in physics
  // objects". Each piece in the simulation has one mesh here while it lasts.
  const ruin=brokenWorlds(space,maps),scrap=brokenShips(space,guests,lighting);
  const ringsAdrift=looseRings(space),wreckage=new Map(),moons=moonTrails(space);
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
  const releaseAim=new T.Vector3(),target=new T.Vector3();
  const [blackHole,rogue]=sim.wells,visible=body=>body&&body.phase!=='waiting'&&body.scale>.01;
  const centres=sim.wells.map(()=>new T.Vector3());
  // Missions belong to this sky. Wait for the opt-in before building the
  // vehicles or requesting the photographs. The normal scene traversal
  // keeps owning their resources across pauses and cleans up on teardown.
  let history=null,missions=null,missionTime=0;
  let lastBody=null,brightness=0;
  let previousTime=null;
  return (time,x,y,cast,open,height,aspect,hover,camera,zoom=0)=>{
    const dt=previousTime===null?0:Math.max(0,time-previousTime);previousTime=time;
    const half=halfHeight(open,aspect,hover,zoom);
    aimPoint(x,y,open,aim,aspect,hover,zoom);
    const flick=cast?.age===0&&!cast.held&&Number.isFinite(cast.x)&&Number.isFinite(cast.y);
    if(flick)aimPoint(cast.x*2-1,cast.y*2-1,open,releaseAim,aspect,hover,zoom);
    // The scheduler now advances every sky effect on the same eased clock.
    const selected=sim.update(dt,aim,cast,open,flick?releaseAim:null,half,zonePlay());
    jump(sim.bodies.at(-1));
    visit(time);
    const quake=blackHole.quake??9;
    field(dt,aim,blackHole.p,height,hover,cast,visible(rogue)?rogue.p:null,quake<2.6?quake:0);
    event(time,cast,aim,selected,height,half);
    eye.subVectors(camera,space.position).divide(space.scale);
    const scale=height/(2*half);
    lamps.update(time,scale);
    for(const model of models){
      const {group,surface,paint,shine,body,rest,companion,spiral,visitor,base}=model;
      group.position.copy(body.p);
      group.visible=!!body.breakup||body.phase!=='gone'&&body.scale>.001;
      if(!group.visible)continue;
      if(body.look&&body.look!==model.worn){
        const {tilt,pitch,beam}=model.worn=body.look;
        surface.rotation.set(0,0,0);group.rotation.set(pitch,0,tilt);
        shine.material.uniforms.tint.value.set(beam.a.r,beam.a.g,beam.a.b);
      }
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
      group.scale.setScalar(body.breakup?1:body.scale*(1+body.hit*.065)*body.radius/base);
      const pixels=base*group.scale.x*scale/(1-body.p.z/8);
      paint(time,body,sun,pixels,companion,eye,aim,cast?1:hover);
      shine.material.uniforms.energy.value=visitor?0:(body.breakup?Math.exp(-body.elapsed*9):(body.axis?.25:.82)*body.hit)+(body===selected?.21*sim.grip:0);
    }
    // The touchdown pad needs this frame’s actual radius and location.
    if(outerLevels()){
      if(!history){
        history=new T.Group();
        history.name='Spaceflight';
        space.add(history);
        missions=spaceflight(history,models);
      }
      if(history.visible)missionTime+=dt;
      history.visible=true;
      missions(missionTime,aim,hover,selected,eye);
    }else if(history)history.visible=false;
    // A jet stays with the hole that made it, along the axis it has now.
    sim.flares.forEach((event,i)=>{
      const well=event.source?.axis?event.source:blackHole;
      flares[i](event,well.p,well.axis.roll,height);
    });
    // Hand back the meshes of the pieces that have gone before taking any more.
    for(const [piece,view] of wreckage)if(piece.phase!=='orbit'){view.release();wreckage.delete(piece);}
    for(const piece of sim.pieces){
      if(!wreckage.has(piece))wreckage.set(piece,(piece.faces?scrap:ruin)(piece,time));
      wreckage.get(piece).paint(sun,eye,scale,time,blackHole);
    }
    ringsAdrift(sim.rings,sun,eye,scale);
    moons(sim,time,scale);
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
    const {merger}=sim;
    const holes=sim.wells.filter(visible).map((well,i)=>({
      centre:centres[i].copy(well.p).applyMatrix4(space.matrixWorld),
      radius:well.radius*space.scale.x*well.scale*(1+well.hit*.065),
      charge:Math.min(1,well.hit+(sim.caught===well?.76*grip:0)),
      roll:well.axis.roll,turn:well.axis.turn<0?-1:1,
      quake:well===blackHole?quake:9,merger:well===blackHole?merger:null
    }));
    // Blend the beam endpoint in world space, including on a second
    // catch. Empty sky is a perfectly valid place to cast.
    target.copy(aim);
    if(selected)target.lerp(selected.p,grip);
    target.applyMatrix4(space.matrixWorld);
    return {target,holes,grip,swallowed:sim.swallowed,wellHeld:!!sim.caught?.axis,kind:selected?.kind||'sky',tone:selected?.look?.beam,
      radius:(selected?.radius||.06)*space.scale.x};
  };
}
