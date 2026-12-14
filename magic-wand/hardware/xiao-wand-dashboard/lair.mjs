// Ethan wants the view from *inside* the lair. The aperture, masonry, brass
// scale and wand sit at different depths. The sky is Roman’s view of Abell 3128.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {cosmos,nebula} from './cosmos.mjs';
import {readFurnishings} from './furnishings.mjs';
import {vault} from './vault.mjs';
import {chamberMaps} from './finishes.mjs';
import {planetMaps} from './worlds.mjs';
import {halfHeight} from './orbit.mjs';
import {createBeam} from './beam.mjs';
import {fittedWand} from './assembly.mjs';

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
  const height=26.78,width=height*image.image.width/image.image.height;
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
        gl_FragColor=vec4(c*vec3(.247,.312,.424),1.);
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
    vec3 c=vec3(.34,.74,1.)*.39*exp(-d*9.);
    c+=vec3(1.,.79,.53)*(crossLight*.76+exp(-d*55.)*2.);
    gl_FragColor=vec4(c*(.92+.08*sin(time*2.)),1.);
  }`;

const up=new T.Vector3(0,1,0);
const vector=(x,y,z)=>new T.Vector3(x,y,z);
function fitGrip(scene,model){
  // The model is centred on the 500 mm tube. Pivot at the fitted keys,
  // with the XIAO near the tip. The back of the rod extends below the sill.
  const wand=new T.Group(),tip=vector(.38,.69,1.33);
  const axis=vector(-.70,.46,-.55).normalize(),size=5.14;
  model.scale.setScalar(size/500);
  model.position.copy(tip).addScaledVector(axis,-size/2);
  model.quaternion.setFromUnitVectors(up,axis);
  model.rotateY(-.65);
  wand.add(model);scene.add(wand);
  return {wand,tip,axis};
}

// Three reserves a backing buffer for the whole window. Scale both axes
// together only when the real device reports a limit.
export function backingScale(w,h,density,viewport,buffer){
  return Math.min(density,viewport[0]/w,viewport[1]/h,buffer/Math.max(w,h));
}

// Shared still-frame renderer for the native header, no-WebGL fallback and
// reduced motion. The interactive page advances only while actually visible.
export async function observatory(canvas,context){
  const [sky,model,maps,finishes,library]=await Promise.all([
    makeSky(),fittedWand(),planetMaps(),chamberMaps(),readFurnishings()
  ]);
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,powerPreference:'low-power'});
  // A failed GPU program must leave the static picture in place.
  renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
    throw new Error('Observatory shader unavailable '+gl.getShaderInfoLog(vertex)+gl.getShaderInfoLog(fragment));
  };
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.12,60);
  const clouds=nebula();
  sky.position.z=-14.6;scene.add(sky,clouds);
  const planets=cosmos(scene,randomSequence(106),maps);
  finishes.contact=library.contact.texture;
  const chamber=vault(scene,finishes,randomSequence(864),library);
  const {wand,tip,axis}=fitGrip(scene,model),point=new T.Vector3();
  const halo=new T.PlaneGeometry(1.2,1.2);
  const nova=new T.Mesh(halo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:novaShader
  }));
  nova.position.copy(tip);nova.position.z+=.14;
  nova.material.depthTest=false;nova.renderOrder=8;scene.add(nova);
  const flash=new T.PointLight(0xffdaa7,15,12,1.65);
  flash.position.copy(tip).add(vector(0,.11,.37)); scene.add(flash);
  const blue=new T.DirectionalLight(0x80cafa,1.25);
  blue.position.set(-5,5,2);
  const rim=new T.DirectionalLight(0xffc884,1.35);
  rim.position.set(2,3,-5);
  scene.add(blue,rim,new T.HemisphereLight(0xb6d9ff,0x745137,.54));
  const beam=createBeam(scene,renderer,camera);
  let width,height,opening,scale;
  renderer.setClearColor(0x090f16);
  renderer.autoClear=false;
  // Honour the display's backing scale all the way out to the limits of
  // the WebGL drawing buffer. Projected object size controls detail within it.
  const limits=context.getParameter(context.MAX_VIEWPORT_DIMS);
  const max=context.getParameter(context.MAX_RENDERBUFFER_SIZE);
  function resize(w,h,density=devicePixelRatio||1,skyHeight=h){
    scale=backingScale(w,h,density,limits,max);
    width=Math.max(1,Math.round(w*scale));height=Math.max(1,Math.round(h*scale));
    opening=Math.max(1,Math.round(skyHeight*scale));
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    camera.aspect=width/opening;
  }
  const aim=new T.Vector3(),castLight=new T.Color(),pivot=vector(1.83,-1.19,3.66);
  function draw(time,x=0,y=0,scroll=0,cast=null,open=0,hover=0,playing=true){
    // One continuous frame, cropped at the bottom of the header. Skip it
    // entirely once the aperture has scrolled away.
    const shift=Math.round(scroll*scale);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);

    if(shift>=opening)return;
    const bottom=height-opening+shift;
    renderer.setViewport(0,bottom,width,opening);
    renderer.setScissor(0,bottom,width,opening);
    camera.fov=2*Math.atan(halfHeight(open,camera.aspect,hover)/8)*180/Math.PI;
    camera.updateProjectionMatrix();
    camera.position.set(.23*x,.14*y,8);
    camera.lookAt(0,0,0);
    const {direction,target,holeCentre,radius,tether}=planets(time,x,y,cast,open,opening,camera.aspect,hover,playing,camera.position);
    const eye=camera.position,depth=(sky.position.z-eye.z)/(holeCentre.z-eye.z);
    sky.material.uniforms.lens.value.set(eye.x+(holeCentre.x-eye.x)*depth,eye.y+(holeCentre.y-eye.y)*depth);
    for(const layer of clouds.children){
      const z=(layer.position.z-eye.z)/(holeCentre.z-eye.z),u=layer.material.uniforms;
      u.phase.value=time;
      u.lens.value.set(eye.x+(holeCentre.x-eye.x)*z,eye.y+(holeCentre.y-eye.y)*z)
        .multiplyScalar(8/(8-layer.position.z));
    }
    const force=cast?(1-cast.fade)*(1-Math.exp(-cast.age*18)):0;
    // The grip floats up, down and sideways with the hand. Maintain
    // space between the near tip and the far end, even on short casts.
    const lift=.038*Math.sin(time*1.83);
    pivot.set(1.47+.405*direction.x,-1.08+.405*direction.y+lift,3.66+.08*Math.cos(time));
    aim.subVectors(direction,pivot).normalize();
    wand.quaternion.setFromUnitVectors(axis,aim);
    point.copy(pivot).lerp(direction,.30+.019*force);
    wand.position.copy(tip).applyQuaternion(wand.quaternion).negate().add(point);
    // Keep the diffraction spike just ahead of the PCB in the viewer's ray.
    nova.position.copy(point).addScaledVector(aim,.116);nova.position.z+=.176;
    flash.position.copy(nova.position);flash.position.y+=.11;flash.position.z+=.23;
    nova.quaternion.copy(camera.quaternion);
    nova.scale.setScalar(.41+.25*force);
    nova.material.uniforms.time.value=time;
    flash.intensity=2.86+force*3.5;
    flash.color.setHex(0xffdaa7);
    if(cast)flash.color.lerp(castLight.setHSL((.51+cast.age*.09)%1,.6,.68),force);
    chamber(time,x,y,open,force,flash.position,opening,cast);
    beam(tether?cast:null,point,target,radius,camera,opening);
    renderer.render(scene,camera);
  }
  function dispose(){
    scene.traverse(obj=>{
      obj.geometry?.dispose();obj.material?.dispose();
      if(obj.isInstancedMesh)obj.dispose();
    });
    sky.material.uniforms.sky.value.dispose();
    for(const texture of Object.values({...maps,...finishes}))texture.dispose();
    renderer.dispose();
  }
  return {resize,draw,dispose};
}
