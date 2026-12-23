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

// Ethan asked for "beautiful colored nebula, like from actual images", then
// for "3JS particles". The model is Webb's Cosmic Cliffs in Carina: hot young
// stars above have blown a cavity into a wall of dust. The dust that survives
// points back at them in spires, its lit edge glows, and the rest falls into
// its own shadow. Nothing here is painted on. The dust has a density, and
// the light is followed through it, so every ridge is lit for a reason.
//
// All of that is too slow to repeat every frame, so it is sculpted once while
// the still picture is showing. Each frame then only reads two images and
// moves the particles, which costs far less than the noise it replaces.
const SPAN=9.5; // Width of the sculpted square, in units at the brass rim.
const sculpture=grain+/* glsl */`
  varying vec2 v;
  uniform bool nearby;
  // The star cluster is out of frame, above and a little to the right.
  const vec2 cluster=vec2(1.1,8.5);
  vec2 slope(vec2 i){float a=TAU*hash(i);return vec2(cos(a),sin(a));}
  // Gradient noise, about -1 to 1. It has none of the square blotches that
  // made the old gas look like marble.
  float wave(vec2 p){
    vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
    return 1.4*mix(
      mix(dot(slope(i),f),dot(slope(i+vec2(1.,0.)),f-vec2(1.,0.)),u.x),
      mix(dot(slope(i+vec2(0.,1.)),f-vec2(0.,1.)),dot(slope(i+1.),f-1.),u.x),u.y);
  }
  float drift(vec2 p){
    float n=0.,s=.55;
    for(int i=0;i<4;i++){n+=s*wave(p);p=mat2(1.6,-1.2,1.2,1.6)*p+17.3;s*=.48;}
    return n;
  }
  // How deep a point is inside one bank of dust, then its lumpiness. Work
  // outwards from the cluster, not up the screen. The front then curves round
  // the cavity and every spire leans towards the light that carved it.
  vec2 bank(vec2 p,vec2 sway,float level,float id){
    vec2 d=vec2(p.x+sway.x-cluster.x,cluster.y-p.y-sway.y);
    float s=length(d),a=atan(d.x,d.y)*9.,k=id*13.7+2.3;
    // Broad shoulders, then narrow spires in some places and not others.
    float some=smoothstep(-.35,.45,wave(vec2(a*.34-k,k)));
    float rise=.92*pow(1.-abs(wave(vec2(a*.46+k,s*.22+k))),3.);
    rise+=some*.44*pow(1.-abs(wave(vec2(a*1.27+k*1.7,s*.31+.4))),4.);
    rise+=some*.19*pow(1.-abs(wave(vec2(a*3.4-k,s*.55+.7))),5.);
    float lumps=0.,w=.5;
    vec2 r=vec2(a*1.8,s*1.15)+k;
    for(int i=0;i<6;i++){
      lumps+=w*abs(wave(r));r=mat2(1.6,-1.2,1.2,1.6)*r+9.1;w*=.57;
    }
    return vec2(s-level+rise-.5+.85*(lumps-.3),lumps);
  }
  // Colour is already multiplied by coverage.
  vec4 cliff(vec2 p,float level,float id){
    vec2 w=p*.55+id*7.3;
    vec2 sway=.75*vec2(drift(w),drift(w+31.7));
    sway.x+=.16*drift(p*1.9+id);
    vec2 here=bank(p,sway,level,id);
    float f=here.x,rough=.5+1.6*here.y;
    // Add up the dust between this point and the cluster. Short steps come
    // first, because they decide how crisp the lit edge looks.
    vec2 up=normalize(cluster-p);
    float dust=0.,t=0.,h=.014;
    for(int i=0;i<10;i++){
      vec2 b=bank(p+up*(t+.5*h),sway,level,id);
      dust+=h*smoothstep(0.,.08,b.x)*(.3+1.4*b.y);
      t+=h;h*=1.5;
    }
    float cover=smoothstep(-.008,.035,f);
    // Rust, ochre and plum in broad regions, as different grains and gases.
    vec3 tint=mix(vec3(.34,.10,.055),vec3(.66,.31,.12),clamp(.5+1.5*drift(p*.9+id*5.1+60.),0.,1.));
    tint=mix(tint,vec3(.34,.085,.17),.75*smoothstep(.05,.42,drift(p*.5+id*3.3+90.)));
    float sun=.45+.95*smoothstep(-.3,.35,drift(p*.6+id*2.1+120.));
    // Red light travels furthest into dust. The skin is almost white, then
    // gold, then rust, then near black.
    vec3 c=tint*(.05+.92*exp(-2.3*dust))*rough;
    c+=vec3(1.,.50,.19)*.34*exp(-11.*dust)+vec3(1.,.87,.68)*.42*exp(-46.*dust);
    c*=sun;
    // A little cool light from our side gives the shadows some form without
    // lifting their blacks.
    float beside=bank(p+vec2(-.036,.044),sway,level,id).x;
    float face=clamp(.5-5.*(beside-f),0.,1.);
    c+=vec3(.026,.042,.074)*face*face*rough;
    // Gas boils off the lit edge and streams away, rose first and then teal.
    vec2 d=vec2(p.x-cluster.x,cluster.y-p.y);
    float off=max(0.,-f),stream=.5+.5*wave(vec2(atan(d.x,d.y)*45.,length(d)*.55)+sway*3.+id*11.);
    vec3 mist=mix(vec3(.85,.36,.24),vec3(.13,.40,.50),smoothstep(0.,.5,off));
    mist*=.42*stream*stream*exp(-4.*off-2.5*dust)*sun*(1.-cover);
    return vec4((1.-exp(-1.15*c))*cover+mist,.985*cover);
  }
  // The hollow above. Mostly near black, so the hole and the worlds have
  // somewhere dark to sit, opening into teal towards the cluster.
  vec4 cavity(vec2 p){
    vec2 w=vec2(drift(p*.42+3.1),drift(p*.42+44.7));
    float veil=clamp(.46+1.5*drift(p*.5+w*1.7+8.),0.,1.);
    float silk=clamp(.5+1.4*drift(p*1.9+w*3.+23.),0.,1.);
    float body=smoothstep(.2,.95,.7*veil+.4*silk);
    float thread=pow(1.-abs(wave(p*.9+w*2.6+70.)),9.)*veil;
    float lit=exp(-.36*length(p-vec2(2.1,3.2)));
    vec3 c=vec3(.035,.10,.22)*veil*veil+vec3(.10,.36,.43)*body*body*lit;
    c+=vec3(.060,.021,.066)*(1.-veil)*silk*silk+vec3(.032,.067,.080)*thread;
    return vec4(1.-exp(-1.4*c),.08+.5*body);
  }
  void main(){
    vec2 p=(v-.5)*${SPAN.toFixed(1)};
    if(length(p)>${(SPAN/2+.03).toFixed(2)}){gl_FragColor=vec4(0.);return;}
    vec4 c;
    if(nearby){
      vec4 wall=cliff(p,9.,1.),fore=cliff(p,10.,2.);
      fore.rgb*=.8;
      c=fore+wall*(1.-fore.a);
    }else{
      // The far ridge is seen through more gas, so it is dimmer and bluer.
      vec4 ridge=cliff(p,8.45,0.);
      ridge.rgb=ridge.rgb*.62+ridge.a*vec3(.016,.036,.058);
      c=ridge+cavity(p)*(1.-ridge.a);
    }
    // Half a level of noise stops the dark gradients breaking into bands.
    gl_FragColor=vec4(c.rgb+(hash(gl_FragCoord.xy)-.5)/255.,c.a);
  }`;

// Thousands of specks take their colour and height from the gas beneath them,
// so they thicken along the lit ridges and nearly vanish in shadow. A third
// of them come loose and drift towards the cluster. They sit at different
// depths, which is what makes the wall feel solid when the view moves.
const speckCount=26000;
const speck=/* glsl */`
  uniform sampler2D gas;
  uniform float phase,scale,share;
  varying vec3 ink;
  void main(){
    float seed=position.z,id=float(gl_VertexID)/${speckCount}.,a=6.283185*position.y;
    vec2 p=4.55*sqrt(position.x)*vec2(cos(a),sin(a));
    vec4 g=textureLod(gas,p/${SPAN.toFixed(1)}+.5,1.);
    float light=dot(g.rgb,vec3(.35,.5,.15)),young=step(.988,seed)*step(.5,g.a);
    float seen=1.-smoothstep(share-.05,share,id);
    // Skip unlit specks here, before the graphics chip has to blend them.
    if(seen<=0.||max(light-.035,young)<=0.){
      gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
    }
    float bright=pow(fract(id*971.3+seed),5.);
    float loose=step(fract(seed*13.7),.34)*(1.-young);
    float age=fract(id*617.3+phase*mix(.008,.019,fract(seed*91.3)));
    p+=loose*age*(.5*age*normalize(vec2(1.1,8.5)-p)
      +.035*vec2(sin(phase*.21+seed*40.),cos(phase*.17+seed*63.)));
    float fade=mix(1.,4.*age*(1.-age),loose);
    ink=g.rgb*(.10+1.6*bright)*fade;
    // A few stars are still being born inside the dust, and look red.
    ink=mix(ink,mix(vec3(1.,.38,.20),vec3(1.,.84,.66),fract(id*411.7))*(.24+.7*bright),young);
    ink*=seen;
    float z=-5.1+2.3*(fract(seed*37.1)-.3)+.8*light;
    gl_PointSize=clamp((.8+.9*bright+1.1*young)*sqrt(scale/150.),1.,4.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p*(1.-z/8.),z,1.);
  }`;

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

export async function nebula(renderer,random){
  const carving=new T.ShaderMaterial({uniforms:{nearby:{value:false}},fragmentShader:sculpture,
    depthTest:false,depthWrite:false,blending:T.NoBlending,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'});
  const sheet=new T.Mesh(new T.PlaneGeometry(2,2),carving),bench=new T.Scene(),view=new T.Camera();
  sheet.frustumCulled=false;bench.add(sheet);
  // Carve in strips and let go between them. One long draw could stall the
  // page or be cut off by the graphics driver.
  async function carve(nearby,wanted){
    const size=Math.min(wanted,renderer.capabilities.maxTextureSize),rows=128;
    const target=new T.WebGLRenderTarget(size,size,{depthBuffer:false,generateMipmaps:false,
      minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
    target.scissorTest=true;
    carving.uniforms.nearby.value=nearby;
    for(let y=0;y<size;y+=rows){
      target.scissor.set(0,y,size,Math.min(rows,size-y));
      // Build the smaller copies for the short header once, at the end.
      target.texture.generateMipmaps=y+rows>=size;
      renderer.setRenderTarget(target);
      try{renderer.render(bench,view);}finally{renderer.setRenderTarget(null);}
      await new Promise(done=>setTimeout(done));
    }
    return target;
  }
  const far=await carve(false,1536),near=await carve(true,2560);
  carving.dispose();sheet.geometry.dispose();
  const group=new T.Group();
  const u={gas:{value:near.texture},phase:{value:0},scale:{value:1},share:{value:1},sill:{value:0}};
  for(const [target,depth,order,shade] of [[far,-9.4,-4,0],[near,-5.1,-3,.62]]){
    const layer=new T.Mesh(new T.CircleGeometry(SPAN/2*(1-depth/8),128),new T.ShaderMaterial({
      transparent:true,premultipliedAlpha:true,depthWrite:false,vertexShader:panel,
      uniforms:{gas:{value:target.texture},shade:{value:shade},sill:u.sill},
      // The thick brass rim shades the sky just inside it. Without that the
      // view looks stuck onto the frame, not seen through it.
      fragmentShader:`uniform sampler2D gas;uniform float shade,sill;varying vec2 v;
        void main(){
          vec4 c=texture2D(gas,v);
          float k=shade*smoothstep(2.9,4.05,length((v-.5)*${SPAN.toFixed(1)}-vec2(0.,sill)));
          gl_FragColor=vec4(c.rgb*(1.-k),mix(c.a,1.,k));
        }`
    }));
    layer.position.z=depth;layer.renderOrder=order;group.add(layer);
  }
  const paint={uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending};
  const seeds=new Float32Array(3*speckCount);
  for(let i=0;i<seeds.length;i++)seeds[i]=random();
  const cloud=new T.BufferGeometry();
  cloud.setAttribute('position',new T.BufferAttribute(seeds,3));
  const specks=new T.Points(cloud,new T.ShaderMaterial({...paint,vertexShader:speck,
    fragmentShader:`varying vec3 ink;
      void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(ink*exp(-11.*dot(p,p)),1.);}`}));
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
  const bright=new T.Points(points,new T.ShaderMaterial({...paint,
    vertexShader:beaconVertex,fragmentShader:beaconFragment}));
  specks.frustumCulled=bright.frustumCulled=false;
  specks.renderOrder=-2;bright.renderOrder=-1;
  group.add(specks,bright);
  return {group,gas:near.texture,update(time,scale,open){
    u.phase.value=time;u.scale.value=scale;u.sill.value=-.39*(1-open);
    // Fewer specks in the small header, where they would crowd into noise.
    const share=u.share.value=Math.min(1.05,Math.max(.22,(scale/420)**1.25));
    cloud.setDrawRange(0,Math.min(speckCount,Math.ceil(share*speckCount)));
  },dispose(){far.dispose();near.dispose();}};
}

// The Roman image stays intact behind a second sky of individual stars.
// Each has a depth, a resting position and momentum. Short exposures trace
// their paths instead of drawing a single rotating picture. — GPT-6.3 Astra
function starfield(space,random,gas){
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
    uniforms:{size:{value:1},strength:{value:1},clock:{value:0},gas:{value:gas}},
    vertexShader:`uniform sampler2D gas;uniform float size,strength,clock;varying vec3 ink;varying float ray;
      void main(){
        float id=float(gl_VertexID);
        float pulse=sin(id*67.+clock*(.75+color.g*1.4));
        ray=smoothstep(.69,.84,color.g);
        ink=color*strength*(.94+.08*pulse+.67*ray);
        // Most of these stars are behind the dust. It dims and reddens them
        // as they pass, so the cliffs read as solid. One in six is in front.
        vec2 at=position.xy/(1.-position.z/8.);
        float wall=textureLod(gas,at/${SPAN.toFixed(1)}+.5,2.).a*step(.16,fract(id*.618034));
        ink*=mix(vec3(1.),vec3(.16,.08,.04),wall);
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

export function cosmos(scene,random,maps,skyScene,discs,guests,lighting,firstPass,gas){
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
  const field=starfield(distant,random,gas),visit=visitors(distant);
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
  const releaseAim=new T.Vector3(),target=new T.Vector3(),holeCentre=new T.Vector3();
  const blackHole=sim.bodies.find(b=>b.kind==='void');
  const disc=models.find(({body})=>body===blackHole).surface;
  let lastBody=null,brightness=0;
  let previousTime=null;
  return (time,x,y,cast,open,height,aspect,hover,camera,zoom=0)=>{
    const dt=previousTime===null?0:Math.max(0,time-previousTime);previousTime=time;
    const half=halfHeight(open,aspect,hover,zoom);
    aimPoint(x,y,open,aim,aspect,hover,zoom);
    const flick=cast?.age===0&&!cast.held&&Number.isFinite(cast.x)&&Number.isFinite(cast.y);
    if(flick)aimPoint(cast.x*2-1,cast.y*2-1,open,releaseAim,aspect,hover,zoom);
    // The scheduler now advances every sky effect on the same eased clock.
    const selected=sim.update(dt,aim,cast,open,flick?releaseAim:null,half);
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
    // Blend the beam endpoint in world space, including on a second
    // catch. Empty sky is a perfectly valid place to cast.
    target.copy(aim);
    if(selected)target.lerp(selected.p,grip);
    target.applyMatrix4(space.matrixWorld);
    return {target,holeCentre,grip,roll,kind:selected?.kind||'sky',
      holeRadius:blackHole.radius*space.scale.x*(1+blackHole.hit*.065),
      charge:Math.min(1,blackHole.hit+(sim.caught===blackHole?.76*grip:0)),
      radius:(selected?.radius||.06)*space.scale.x};
  };
}
