// Ethan wants the view from *inside* the lair. The aperture, masonry, brass
// scale and wand sit at different depths. Only the distant sky is baked once.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const TAU = 2 * Math.PI;
function randomSequence(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
}

// A distant molecular cloud, scattered starlight and a blue limb on the
// airless world at the left. Only the sky pass samples the octave stack.
const skyShader = `
  varying vec2 coord;
  float hash(vec2 p){
    vec3 v=fract(p.xyx * vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
  }
  float cloud(vec2 p){
    float r=0.,a=.52;
    for(int i=0;i<8;i++){
      r+=a*noise(p);
      p=mat2(1.6,1.27,-1.27,1.6)*p+32.72;
      a*=.52;
    }
    return r;
  }
  void main(){
    vec2 p=(coord-.5)*vec2(8.,1.3);
    vec2 u=mat2(.94,.342,-.342,.94)*p;
    float haze=cloud(u*3.+9.);
    float vein=cloud(u*vec2(8.,5.)+4.*haze);
    float smoke=cloud(u*vec2(14.,27.)+vec2(4.*vein,3.*haze));
    float rift=abs(u.y+.05+.32*(haze-.5)+.13*(vein-.5));
    float lane=exp(-rift*4.);
    float flecks=pow(max(0.,smoke*.7+vein*.5-.14),2.8);
    float gas=(.16+.84*lane)*(.19+flecks*6.);
    float ice=smoothstep(.22,.68,haze+.09*vein);
    vec3 col=vec3(.012,.027,.051)+vec3(.023,.078,.145)*haze;
    col+=gas*mix(vec3(.33,.13,.056),vec3(.028,.221,.36),ice);
    col+=vec3(.50,.57,.58)*pow(lane,2.)*flecks*2.2;
    col*=1.-.63*smoothstep(.40,.73,smoke)*exp(-rift*18.);
    for(int n=0;n<3;n++){
      float k=float(n);
      vec2 q=p*(54.+k*96.)+8.7*k;
      vec2 id=floor(q);
      float h=hash(id+18.);
      vec2 centre=vec2(hash(id),hash(id-423.))*.66+.17;
      vec2 d=fract(q)-centre;
      float s=exp(-dot(d,d)*(96.-30.*k));
      col+=mix(vec3(.65,.82,1.),vec3(1.,.84,.59),hash(id+11.))*
        s*pow(h,34.-lane*14.)*(1.74-.6*k);
    }
    vec2 moon=(p-vec2(-.37,.097))/.122;
    float r=length(moon);
    float edge=exp(-abs(r-1.)*17.);
    vec3 normal=vec3(moon,sqrt(max(0.,1.-r*r)));
    float day=max(0.,dot(normal,normalize(vec3(1.,.32,-.49))));
    float terrain=cloud(moon*5.+haze*.42);
    vec3 rock=vec3(.024,.048,.077)+day*vec3(.73,.86,.91)*(.22+.91*terrain);
    col=mix(col,rock,1.-smoothstep(.994,1.004,r));
    col+=vec3(.39,.72,.93)*edge*pow(max(0.,dot(normal.xy,vec2(.93,.30))),2.);
    col+=vec3(.033,.064,.086)*exp(-length(p-vec2(.085,.036))*2.);
    col+=.021*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(col,1.);
  }`;

function makeSky(renderer) {
  const target = new T.WebGLRenderTarget(3072, 512, {depthBuffer:false});
  target.texture.wrapS=T.MirroredRepeatWrapping;
  target.texture.wrapT=T.MirroredRepeatWrapping;
  const pass = new T.Scene();
  const plane = new T.PlaneGeometry(2,2);
  const ink = new T.ShaderMaterial({
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:skyShader
  });
  pass.add(new T.Mesh(plane,ink));
  renderer.setRenderTarget(target);
  renderer.render(pass,new T.OrthographicCamera(-1,1,1,-1,.1,10));
  renderer.setRenderTarget(null);
  plane.dispose(); ink.dispose();
  // The pass is already authored in display colours.
  const mat = new T.ShaderMaterial({
    uniforms:{field:{value:target.texture}},
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 coord;uniform sampler2D field;void main(){gl_FragColor=texture2D(field,(coord-.5)*vec2(2.,1.3)+.5);}'
  });
  return {target, mesh:new T.Mesh(new T.PlaneGeometry(256,27.04),mat)};
}

// Soft diffraction around the tip. Very thin gold ejections travel out from
// a white core while the wand itself stays still in the observer's hand.
const novaShader = `
  varying vec2 v;
  uniform float time;
  float rnd(float n){return fract(sin(n*311.13)*43758.5453);}
  float spokes(float a,float n){
    float p=a*n;
    float amp=pow(rnd(floor(p)),4.);
    return amp*pow(max(0.,1.-abs(fract(p)-.5)*2.),6.);
  }
  void main(){
    vec2 p=v-.5;
    float d=length(p), a=atan(p.y,p.x)/6.2831853+.5;
    float pulse=.96+.04*sin(time*1.2);
    float r=d/pulse;
    float rays=spokes(a+.003*sin(time*.2),157.)+.47*spokes(a-.0008*time,283.);
    float filaments=spokes(a+.006*cos(r*24.-time*.32),92.);
    float x=abs(p.x),y=abs(p.y);
    float blades=exp(-y*620.)*exp(-x*8.)+exp(-x*810.)*exp(-y*18.);
    float flare=.018/(.0006+r*r*11.)+.6*exp(-r*14.);
    // Fine expanding threads around the source, with a cool inner edge.
    float warp=sin(a*51.+r*28.-time*.27)*.09+sin(a*113.-time*.39)*.05+.04*sin(a*278.+r*38.);
    float filigree=0.;
    for(int k=1;k<=5;k++){
      float n=float(k);
      float span=.036+n*.014+.013*cos(a*18.85+n*.8-time*.32);
      filigree+=exp(-abs(span*(1.+warp)-r)*450.)*(1.+cos(a*25.13+n*.74))*.25;
    }
    float shells=0.;
    for(int i=0;i<3;i++){
      float t=fract(time*.113+float(i)/3.);
      float edge=.20*t*(1.+.10*sin(a*37.+t*8.)+.02*sin(a*231.));
      shells+=.27*exp(-abs(edge-r)*225.)*(1.-t)*(.2+filaments);
    }
    vec3 c=vec3(.18,.55,1.)*(.38*exp(-r*6.)+shells+filigree*.75);
    c+=vec3(1.,.49,.17)*(flare*.39+4.*rays*exp(-r*10.)+filaments*exp(-r*9.));
    c+=vec3(.72,.93,1.)*(flare*.46+blades*1.7+exp(-r*109.)*5.);
    gl_FragColor=vec4(c*(1.-smoothstep(.35,.5,d)),1.);
  }`;

const Z = new T.Vector3(0,0,1);
const up = new T.Vector3(0,1,0);
const vector = (x,y,z) => new T.Vector3(x,y,z);
function buildChamber(scene) {
  // Batch the hundreds of repeated machined details by geometry and finish.
  const groups = new Map();
  const cube=new T.BoxGeometry(), shaft=new T.CylinderGeometry(1,1,1,32);
  const sphere=new T.SphereGeometry(1,20,14);
  const alloy=(color,specular,shininess=32) => new T.MeshPhongMaterial({color,specular,shininess});
  const stone=alloy(0x23313d,0x343b41,9), iron=alloy(0x18222b,0x67777f);
  const brass=alloy(0x875733,0xf6bc6a,24), gold=alloy(0xc98c48,0xffdf96,28);
  const enamel=alloy(0x06121c,0x8ca3a7,50), lit=new T.MeshBasicMaterial({color:0xfbd095});
  function part(geo,mat,pos,size,q=new T.Quaternion()) {
    if(!groups.has(geo)) groups.set(geo,new Map());
    const finishes=groups.get(geo);
    if(!finishes.has(mat)) finishes.set(mat,[]);
    finishes.get(mat).push(new T.Matrix4().compose(pos,q,size));
  }
  function rod(mat,a,b,r) {
    const axis=b.clone().sub(a);
    part(shaft,mat,a.clone().lerp(b,.5),vector(r,axis.length(),r),new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
  }
  const pillar=(mat,x,y,z,r,h) => part(shaft,mat,vector(x,y,z),vector(r,h,r));
  const archAt=-1.12;
  function ring(r,t,z,mat){
    part(new T.TorusGeometry(r,t,10,224),mat,vector(0,archAt,z),vector(1,1,1));
  }
  // Concentric clockwork recessed into the opening. Teeth are separate solids.
  for (const [r,t,z,m] of [
    [5.28,.42,-.68,stone],[4.93,.092,-.21,brass],[4.82,.044,-.18,gold],
    [4.55,.26,-.32,iron],[4.29,.06,-.21,brass],[4.17,.026,-.18,gold],
    [4.03,.013,-.10,gold],[3.91,.018,-.11,brass],[3.67,.008,-.12,brass]
  ]) ring(r,t,z,m);
  for(let i=0;i<240;i++){
    const a=i*TAU/240,major=i%10===0;
    const pos=r=>vector(r*Math.cos(a),archAt+r*Math.sin(a),-.04);
    const q=new T.Quaternion().setFromAxisAngle(Z,a);
    part(cube,major?gold:brass,pos(major?4.52:4.48),vector(major?.34:i%5?.086:.18,major?.045:.016,.046),q);
    if(major){
      part(sphere,gold,pos(4.65),vector(.075,.075,.075));
      part(cube,brass,pos(3.94),vector(.41,.036,.054),q);
      part(sphere,lit,pos(3.91),vector(.024,.024,.024));
    }
  }
  const lightGlass=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 v;
      void main(){
        vec2 p=v-.5;float r=length(vec2(p.x,p.y*.85));
        float glow=.4*exp(-r*6.)+.75*exp(-length(vec2(p.x,max(0.,abs(p.y)-.062)))*23.);
        gl_FragColor=vec4(vec3(1.,.49,.17)*glow*(1.-smoothstep(.32,.5,r)),1.);
      }`
  });
  const lampPane=new T.PlaneGeometry(1,1);
  // Colonnade, window mullions, fluted piers and bands on both sides.
  for(const side of [-1,1]){
    for(let bay=0;bay<4;bay++){
      const x=side*(5.4+bay*2.9),z=.42-bay*1.18;
      pillar(stone,x,0,z,.61,10);
      for(let i=0;i<18;i++){
        const a=i*TAU/18;
        pillar(iron,x+.59*Math.sin(a),0,z+.59*Math.cos(a),.085,9);
      }
      for (const sign of [-1,1]){
        for(const [y,rad,h,m] of [[1.71,.69,.08,brass],[1.83,.71,.14,iron],[1.95,.74,.037,gold],[2.07,.79,.16,brass],[2.31,.89,.31,stone],[2.54,.94,.095,gold]]){
          pillar(m,x,sign*y,z,rad,h);
        }
      }
      for(const offset of [-.3,.3]){
        const mid=x+side*1.42+offset;
        pillar(brass,mid,0,z-.7,.032,9);
      }
      for (const level of [-1.46,1.17]){
        rod(brass,vector(x,level,z-.25),vector(x+side*2.94,level,z-1.46),.039);
      }
      for(const off of [-.23,0,.23]){
        pillar(gold,x+off,.18,z+.69,.033,2.55);
      }
      if(bay%2!==0)continue;
      part(lampPane,lightGlass,vector(x,0,z+1.04),vector(3.3,4.2,1));
      // Frosted light behind the vertical brass cage of each wall sconce.
      pillar(iron,x,0,z+.69,.17,1.06);
      pillar(lit,x,0,z+.84,.105,.77);
      for(const h of [-.48,.48])pillar(brass,x,h,z+.80,.217,.108);
      for(let i=0;i<6;i++){
        const a=i*TAU/6;
        pillar(brass,x+.16*Math.sin(a),0,z+.84+.16*Math.cos(a),.019,.92);
      }
    }
    // Chains and a suspended armillary hanging forward of the window.
    const x=side*3.12, y=side===1 ? .72 : 1.38, z=1.4, radius=side===1 ? .42 : .24;
    rod(brass,vector(x,y,z),vector(x,5,z),.011);
    for(let i=0;i<3;i++){
      const q=new T.Quaternion().setFromEuler(new T.Euler(i*.75,.4+i*.61,i*.63));
      part(new T.TorusGeometry(radius+.032*i,.013,8,64),gold,vector(x,y,z),vector(1,1,1),q);
    }
    part(sphere,brass,vector(x,y,z),vector(.107,.107,.107));
    for(const h of [radius+.06,-radius-.06])pillar(gold,x,y+h,z,.045,.12);
    rod(brass,vector(x,y-radius,z),vector(x,y-radius-.22,z),.009);
    part(sphere,gold,vector(x,y-radius-.22,z),vector(.028,.05,.028));
  }
  // Window returns and vaulted ribs at the edges enclose the line of sight.
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const x=side*(6.85+i*2.9),z=-.36-i*1.18;
      for(let j=0;j<4;j++){
        const arc=new T.TorusGeometry(1.39+j*.085,j===0?.034:.068,8,56,Math.PI);
        part(arc,j%2?iron:brass,vector(x,1.12,z),vector(1,1.12,1),new T.Quaternion().setFromAxisAngle(up,side*.385));
      }
    }
  }
  // The near rail and brass inlay anchor the viewer above the sill.
  for(const [y,h,z,m] of [[-2.5,1.05,1.05,stone],[-1.97,.11,1.08,brass],[-1.9,.046,1.08,gold],[-1.83,.08,.99,iron]]){
    part(cube,m,vector(0,y,z),vector(60,h,.8));
  }
  // Reflections from the recessed lamps fall on the near lip.
  for(const side of [-1,1]) {
    const warm=new T.PointLight(0xffad54,4.1,4.45,1.6);
    warm.position.set(side*5.32,.05,1.95);
    scene.add(warm);
  }
  // A first-person sight line, with a tapered dark shaft and a wound grip.
  const tip=vector(.47,.24,1.33), grip=vector(2.41,-1.48,4.36);
  const axis=tip.clone().sub(grip).normalize(),q=new T.Quaternion().setFromUnitVectors(up,axis);
  const along=t=>grip.clone().lerp(tip,t);
  const length=tip.distanceTo(grip);
  function taper(a,b,r,R,m){
    part(new T.CylinderGeometry(R,r,length*(b-a),32),m,along((a+b)/2),vector(1,1,1),q);
  }
  taper(-.2,.41,.165,.119,enamel);taper(.39,.96,.106,.035,iron);
  taper(.92,1,.052,.009,gold);
  for(const [a,b,r,R,m] of [
    [.25,.29,.16,.153,brass],[.282,.30,.17,.17,gold],[.3,.36,.14,.11,iron],
    [.36,.4,.13,.14,brass],[.396,.409,.154,.154,gold],[.41,.47,.13,.092,brass],
    [.47,.48,.10,.10,gold],[.52,.529,.098,.098,brass],[.536,.54,.096,.096,gold],
    [.81,.822,.069,.069,brass],[.825,.83,.065,.065,gold],[.90,.923,.06,.053,gold]
  ])taper(a,b,r,R,m);
  for(let i=0;i<15;i++){
    const t=.01+i*.016;taper(t,t+.005,.159-t*.1,.159-t*.1,brass);
  }
  const coil=[];
  for(let j=0;j<=165;j++) {
    const t=j/165,a=t*TAU*5.5,r=.107-.064*t;
    coil.push(vector(r*Math.cos(a),0,r*Math.sin(a)).applyQuaternion(q).add(along(.445+.46*t)));
  }
  part(new T.TubeGeometry(new T.CatmullRomCurve3(coil),180,.008,6,false),gold,vector(0,0,0),vector(1,1,1));
  for(const [geo,finishes] of groups)for(const [mat,transforms] of finishes){
    const mesh=new T.InstancedMesh(geo,mat,transforms.length);
    transforms.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));scene.add(mesh);
  }
  return tip;
}

function ejecta(tip){
  const rng=randomSequence(92044),seeds=[];
  for(let i=0;i<520;i++)seeds.push(rng(),rng(),rng(),rng());
  const data=new T.BufferGeometry();
  data.setAttribute('position',new T.BufferAttribute(new Float32Array(520*3),3));
  data.setAttribute('seed',new T.Float32BufferAttribute(seeds,4));
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{time:{value:0},scale:{value:1}},
    vertexShader:`
      attribute vec4 seed;
      varying vec3 color;
      uniform float time,scale;
      void main(){
        float age=fract(seed.x+time*(.05+seed.w*.14));
        float angle=seed.y*6.283185+age*.22;
        float rise=(1.-pow(1.-age,3.))*(.18+2.48*seed.z*seed.z);
        vec3 travel=vec3(cos(angle),sin(angle),seed.w-.5)*rise;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(travel,1.);
        gl_PointSize=scale*(1.2+2.8*seed.w);
        color=mix(vec3(.35,.78,1.),vec3(1.,.63,.29),seed.y*seed.w*1.8)*pow(1.-age,1.7);
      }`,
    fragmentShader:`varying vec3 color;void main(){float v=max(0.,1.-length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(color,v);}`
  });
  const points=new T.Points(data,mat);points.position.copy(tip);
  points.frustumCulled=false;
  return points;
}

// Shared still-frame renderer for the native header, no-WebGL fallback and
// reduced motion. The interactive page advances only while actually visible.
export function observatory(canvas,context){
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,powerPreference:'low-power'});
  // A failed GPU program must leave the static picture in place.
  renderer.debug.onShaderError=()=>{throw new Error('Observatory shader unavailable');};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.12,60);
  const sky=makeSky(renderer);
  sky.mesh.position.z=-14.6; scene.add(sky.mesh);
  const tip=buildChamber(scene),sparks=ejecta(tip);
  const halo=new T.PlaneGeometry(3.9,3.9);
  const nova=new T.Mesh(halo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:novaShader
  }));
  nova.position.copy(tip);nova.position.z+=.14;
  scene.add(nova,sparks);
  const flash=new T.PointLight(0xffdaa7,15,12,1.65);
  flash.position.copy(tip).add(vector(0,.11,.37)); scene.add(flash);
  const blue=new T.DirectionalLight(0x80cafa,1.25);
  blue.position.set(-5,5,2);
  const rim=new T.DirectionalLight(0xffc884,1.35);
  rim.position.set(2,3,-5);
  scene.add(blue,rim,new T.HemisphereLight(0xb6d9ff,0x745137,.54));
  function resize(w,h,density=devicePixelRatio||1){
    const scale=Math.min(2,density,2560/w,830/h);
    const width=Math.max(1,Math.round(w*scale)), height=Math.max(1,Math.round(h*scale));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.fov=2*Math.atan(Math.max(.354, .88/camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();
    sparks.material.uniforms.scale.value=height/385;
  }
  function draw(time,x=0,y=0){
    camera.position.set(.35*x,.19*y,8);
    camera.lookAt(0,0,0);
    nova.quaternion.copy(camera.quaternion);
    sparks.material.uniforms.time.value=nova.material.uniforms.time.value=time;
    flash.intensity=14+Math.sin(time*1.2);
    renderer.render(scene,camera);
  }
  function dispose(){
    scene.traverse(obj=>{
      obj.geometry?.dispose();obj.material?.dispose();
      if(obj.isInstancedMesh)obj.dispose();
    });
    sky.target.dispose();renderer.dispose();
  }
  return {resize,draw,dispose};
}
