// Ethan wants the view from *inside* the lair. The aperture, masonry, brass
// scale and wand sit at different depths. The sky is Roman’s view of Abell 3128.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {cosmos,nebula} from './cosmos.mjs';
import {halfHeight} from './orbit.mjs';
import {createBeam} from './beam.mjs';
import {fittedWand} from './assembly.mjs';

const TAU = 2 * Math.PI;
function randomSequence(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
}

async function makeSky(){
  // NASA / Caltech-IPAC / STScI. Preserve the original framing and colour
  // profile inside the aperture. The arches hide the mirrored outer edges.
  const image=await new T.TextureLoader().loadAsync(new URL('./roman.jpg',import.meta.url).href);
  image.colorSpace=T.SRGBColorSpace;
  image.anisotropy=4;
  image.wrapS=image.wrapT=T.MirroredRepeatWrapping;
  image.repeat.set(9,3);
  const height=21.2,width=height*image.image.width/image.image.height;
  // Bend the distant sky around the projected hole without distorting the
  // foreground Wand or chamber. The lens is an artistic approximation.
  const material=new T.ShaderMaterial({
    uniforms:{sky:{value:image},lens:{value:new T.Vector2()},dimensions:{value:new T.Vector2(width,height)}},
    vertexShader:`varying vec2 xy;
      void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 xy;uniform sampler2D sky;uniform vec2 lens,dimensions;
      void main(){
        vec2 d=xy-lens;
        float r=dot(d,d);
        vec2 bend=.74*d/(.19+r)*(1.-smoothstep(.7,6.,r));
        vec3 c=texture2D(sky,.5+(xy-bend)/dimensions).rgb;
        gl_FragColor=vec4(c*vec3(.32,.37,.46),1.);
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(new T.PlaneGeometry(width*9,height*3),material);
}

// One small diffraction star anchors the threads to the tip.
const novaShader=`
  varying vec2 v;
  uniform float time;
  void main(){
    vec2 p=abs(v-.5);float d=length(p);
    float crossLight=exp(-min(p.x,p.y)*250.)*exp(-d*8.);
    vec3 c=vec3(.34,.74,1.)*.41*exp(-d*9.);
    c+=vec3(1.,.79,.53)*(crossLight*.76+exp(-d*55.)*2.);
    gl_FragColor=vec4(c*(.92+.08*sin(time*2.)),1.);
  }`;

const Z = new T.Vector3(0,0,1);
const up = new T.Vector3(0,1,0);
const vector = (x,y,z) => new T.Vector3(x,y,z);
function buildChamber(scene,model) {
  // Batch the hundreds of repeated machined details by geometry and finish.
  const groups = new Map();
  function flush(parent) {
    for(const [geo,finishes] of groups)for(const [mat,transforms] of finishes){
      const mesh=new T.InstancedMesh(geo,mat,transforms.length);
      transforms.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));parent.add(mesh);
    }
    groups.clear();
  }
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
  const arch=new T.Group();flush(arch);scene.add(arch);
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
  flush(scene);
  const rail=new T.Group();scene.add(rail);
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
  flush(rail);
  // The model is centred on the 500 mm tube. Pivot at the fitted keys,
  // with the XIAO near the tip. The back of the rod extends below the sill.
  const wand=new T.Group(),tip=vector(.38,.69,1.33);
  const axis=vector(-.70,.46,-.55).normalize(),size=5.14;
  model.scale.setScalar(size/500);
  model.position.copy(tip).addScaledVector(axis,-size/2);
  model.quaternion.setFromUnitVectors(up,axis);
  model.rotateY(-.65);
  wand.add(model);scene.add(wand);
  return {wand,tip,axis,arch,rail};
}

// Shared still-frame renderer for the native header, no-WebGL fallback and
// reduced motion. The interactive page advances only while actually visible.
export async function observatory(canvas,context){
  const [sky,model]=await Promise.all([makeSky(),fittedWand()]);
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,powerPreference:'low-power'});
  // A failed GPU program must leave the static picture in place.
  renderer.debug.onShaderError=()=>{throw new Error('Observatory shader unavailable');};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.12,60);
  sky.position.z=-14.6;scene.add(sky,nebula());
  const planets=cosmos(scene,randomSequence(106));
  const {wand,tip,axis,arch,rail}=buildChamber(scene,model),point=new T.Vector3();
  const halo=new T.PlaneGeometry(1.2,1.2);
  const nova=new T.Mesh(halo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:novaShader
  }));
  nova.position.copy(tip);nova.position.z+=.14;
  scene.add(nova);
  const flash=new T.PointLight(0xffdaa7,15,12,1.65);
  flash.position.copy(tip).add(vector(0,.11,.37)); scene.add(flash);
  const blue=new T.DirectionalLight(0x80cafa,1.25);
  blue.position.set(-5,5,2);
  const rim=new T.DirectionalLight(0xffc884,1.35);
  rim.position.set(2,3,-5);
  scene.add(blue,rim,new T.HemisphereLight(0xb6d9ff,0x745137,.54));
  const beam=createBeam(scene,renderer,camera);
  let width,height,opening,edge,scale;
  renderer.setClearColor(0x090f16);
  renderer.autoClear=false;
  function resize(w,h,density=devicePixelRatio||1,skyHeight=h,margin=0,open=0){
    scale=Math.min(2,density,2560/w,1720/h,Math.sqrt(2900000/(w*h)));
    width=Math.max(1,Math.round(w*scale));height=Math.max(1,Math.round(h*scale));
    opening=Math.max(1,Math.round(skyHeight*scale));
    edge=margin>=16 ? Math.min(width/2,Math.round(margin*scale)) : 0;
    arch.position.y=.71+.41*open;rail.position.y=-1.46*open;
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    camera.aspect=width/opening;

  }
  const aim=new T.Vector3(),castLight=new T.Color(),pivot=vector(1.83,-1.19,3.66);
  function draw(time,x=0,y=0,scroll=0,cast=null,open=0,hover=0,playing=true){
    // Same canvas and GL context for the view ahead and both sides. Don't
    // render anything behind the controls when the aperture has scrolled away.
    const shift=Math.round(scroll*scale);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);

    if(shift>=opening)return;
    const bottom=height-opening+shift;
    renderer.setViewport(0,bottom,width,opening);
    renderer.setScissor(edge,bottom,width-2*edge,opening);
    camera.fov=2*Math.atan(halfHeight(open,camera.aspect,hover)/8)*180/Math.PI;
    camera.updateProjectionMatrix();
    camera.position.set(.23*x,.14*y,8);
    camera.lookAt(0,0,0);
    const {direction,target,holeCentre,radius,tether}=planets(time,x,y,cast,open,opening,camera.aspect,hover,playing);
    const eye=camera.position,depth=(sky.position.z-eye.z)/(holeCentre.z-eye.z);
    sky.material.uniforms.lens.value.set(eye.x+(holeCentre.x-eye.x)*depth,eye.y+(holeCentre.y-eye.y)*depth);
    const force=cast?(1-cast.fade)*(1-Math.exp(-cast.age*18)):0;
    // The grip floats up, down and sideways with the hand. Maintain
    // space between the near tip and the far end, even on short casts.
    const lift=.038*Math.sin(time*1.83);
    pivot.set(1.47+.405*direction.x,-1.08+.405*direction.y+lift,3.66+.08*Math.cos(time));
    aim.subVectors(direction,pivot).normalize();
    wand.quaternion.setFromUnitVectors(axis,aim);
    point.copy(pivot).lerp(direction,.30+.019*force);
    wand.position.copy(tip).applyQuaternion(wand.quaternion).negate().add(point);
    nova.position.copy(point);nova.position.z+=.15;
    flash.position.copy(nova.position);flash.position.y+=.11;flash.position.z+=.23;
    nova.quaternion.copy(camera.quaternion);
    nova.material.uniforms.time.value=time;
    flash.intensity=5+force*4;
    flash.color.setHex(0xffdaa7);
    if(cast)flash.color.lerp(castLight.setHSL((.51+cast.age*.09)%1,.6,.68),force);
    beam(tether?cast:null,point,target,radius,camera,opening);
    renderer.render(scene,camera);
  }
  function dispose(){
    scene.traverse(obj=>{
      obj.geometry?.dispose();obj.material?.dispose();
      if(obj.isInstancedMesh)obj.dispose();
    });
    sky.material.uniforms.sky.value.dispose();renderer.dispose();
  }
  return {resize,draw,dispose};
}
