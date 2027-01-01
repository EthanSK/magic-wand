// Ethan wants the view from *inside* the lair. The aperture, masonry, brass
// scale and wand sit at different depths. The sky is Roman’s view of Abell 3128.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

import {readVisitors,sunCamera} from './visitors.mjs';
import {cosmos} from './cosmos.mjs';
import {readFurnishings} from './furnishings.mjs';
import {vault} from './vault.mjs';
import {chamberMaps} from './finishes.mjs';
import {planetMaps} from './worlds.mjs';
import {courseCount} from './flights.mjs';
import {halfHeight,step,visiting} from './orbit.mjs';
import {createLens} from './lens.mjs';
import {galaxyMaps} from './galaxy.mjs';
import {createBeam,resonance} from './beam.mjs';
import {fittedWand} from './assembly.mjs';
import {tour,collapseLight} from './zone-tour.mjs';
import {destinations as zones} from './zones.mjs';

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
  const material=new T.ShaderMaterial({
    uniforms:{sky:{value:image},dimensions:{value:new T.Vector2(width,height)}},
    vertexShader:`varying vec2 xy;
      void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 xy;uniform sampler2D sky;uniform vec2 dimensions;
      void main(){
        vec3 c=texture2D(sky,.5+xy/dimensions).rgb;
        gl_FragColor=vec4(c*vec3(.247,.312,.424),1.);
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(new T.PlaneGeometry(width*9,height*3),material);
}

// One small diffraction star anchors the threads to the tip.
const novaShader=`
  varying vec2 v;
  uniform float time,power,phase,flare;
  uniform vec3 primary,secondary;
  void main(){
    vec2 q=v-.5,p=abs(q);float d=length(p);
    float ray=exp(-min(p.x,p.y)*230.);
    float a=phase*.15+.48;
    vec2 k=abs(mat2(cos(a),sin(a),-sin(a),cos(a))*q);
    float spike=exp(-min(k.x,k.y)*314.);
    float pulse=.9+.1*sin(phase*1.4+time);
    // A tight glint at rest. It only flares when the Wand is doing something.
    vec3 c=primary*exp(-d*13.)*(.22+power*.72);
    c+=(primary*ray+secondary*spike*(.2+flare))*exp(-d*12.)*(.5+.95*power);
    c+=vec3(1.,.94,.84)*exp(-d*57.)*(2.1+power);
    gl_FragColor=vec4(c*pulse*(1.-smoothstep(.34,.5,d)),1.);
  }`;

const up=new T.Vector3(0,1,0);
const vector=(x,y,z)=>new T.Vector3(x,y,z);
export function fitGrip(scene,model){
  // Ethan's wrist stays put. The keys are 84 mm up the fitted tube from
  // centre. Rotate the whole assembly around that point, including the tip.
  const wand=new T.Group(),axis=vector(-.70,.46,-.55).normalize();
  const scale=5.14/500,lever=(250-84)*scale;
  model.scale.setScalar(scale);
  model.position.copy(axis).multiplyScalar(-84*scale);
  model.quaternion.setFromUnitVectors(up,axis);
  model.rotateY(-.65);
  wand.add(model);scene.add(wand);
  const aim=new T.Vector3();
  const rest=model.quaternion.clone();
  return (camera,cursorX,cursorY,point,zoom=0,cast=null)=>{
    const span=9.4/camera.projectionMatrix.elements[5];
    const size=1-zoom+zoom*Math.min(1,span/3.64);
    wand.scale.setScalar(size);
    const pivot=wand.position.set(Math.min(.39,camera.aspect*.42)*span,-.34*span,-4.7)
      .applyMatrix4(camera.matrixWorld);
    // Ethan wants the shaft to point at the actual cursor. Put its target
    // twice as far from the camera as the wrist, on the cursor's exact ray.
    // The sky's parallax, orbit limits and the Motion view cannot steer it.
    aim.set(cursorX*span*camera.aspect,cursorY*span,-9.4)
      .applyMatrix4(camera.matrixWorld).sub(pivot).normalize();
    wand.quaternion.setFromUnitVectors(axis,aim);
    // Roll the grip into the cast and draw it back along the barrel. Keep
    // the beam attached to the physical tip, including during release.
    const pressure=cast ? (1-cast.fade)*(1-Math.exp(-cast.age*26)) : 0;
    model.quaternion.copy(rest);
    if(pressure){
      const sweep=Math.max(-1,Math.min(1,(cast.x-cast.startX)*3));
      model.rotateY(pressure*(.52+.48*sweep));
      pivot.addScaledVector(aim,-.16*size*pressure);
    }
    point.copy(pivot).addScaledVector(aim,(lever+.08)*size);
  };
}

// Three reserves a backing buffer for the whole window. Scale both axes
// together only when the real device reports a limit.
export function backingScale(w,h,density,viewport,buffer){
  return Math.min(density,viewport[0]/w,viewport[1]/h,buffer/Math.max(w,h));
}

// Shared still-frame renderer for the native header, no-WebGL fallback and
// reduced motion. The interactive page advances only while actually visible.
// The seed decides everything the generation engine makes, so each visit gets
// its own sky. Pass one to see the same sky again.
export async function observatory(canvas,context,{firstPass=Math.floor(Math.random()*courseCount*visiting.length),
  seed=Math.floor(Math.random()*4294967296),outerLevels=false,zonePlay=true}={}){
  const [sky,model,maps,finishes,library,discs,guests]=await Promise.all([
    makeSky(),fittedWand(),planetMaps(),chamberMaps(),readFurnishings(),galaxyMaps(),readVisitors()
  ]);
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,powerPreference:'low-power'});
  // A failed GPU program must leave the static picture in place.
  renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
    throw new Error('Observatory shader unavailable '+gl.getShaderInfoLog(vertex)+gl.getShaderInfoLog(fragment));
  };
  const scene=new T.Scene(),skyScene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.12,60);
  sky.position.z=-14.6;skyScene.add(sky);
  const lighting=sunCamera(renderer,sky.material.uniforms.sky.value);
  // The portal, cursor and fitted Wand survive every trip. The universe keeps
  // its debris and orbits without simulating the whole trip on return. — GPT-6.3 Astra
  let image=null;
  const journey=tour(zones,world=>renderer.compileAsync(world,camera),
    {outerLevels,zonePlay,seed,home:()=>image?.texture}),universe=new T.Group();
  scene.add(universe);
  const planets=cosmos(universe,randomSequence(106),maps,skyScene,discs,guests,lighting,firstPass,seed,
    ()=>journey.outerLevels,()=>journey.zonePlay);
  let universeTime=0,previous=null,away=false;
  finishes.contact=library.contact.texture;
  const chamber=vault(scene,finishes,randomSequence(864),library);
  const pose=fitGrip(scene,model),point=new T.Vector3();
  const halo=new T.PlaneGeometry(1.2,1.2);
  const nova=new T.Mesh(halo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{time:{value:0},phase:{value:0},primary:{value:null},secondary:{value:null},power:{value:0},flare:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:novaShader
  }));
  nova.material.depthTest=false;nova.renderOrder=8;scene.add(nova);
  const flash=new T.PointLight(0xffdaa7,15,12,1.65);
  scene.add(flash);
  const blue=new T.DirectionalLight(0x80cafa,1.25);
  blue.position.set(-5,5,2);
  const rim=new T.DirectionalLight(0xffc884,1.35);
  rim.position.set(2,3,-5);
  scene.add(blue,rim,new T.HemisphereLight(0xb6d9ff,0x745137,.54));
  const beam=createBeam(scene,renderer,camera);
  let width,height,opening,scale;
  // Prepare every shader while the still picture is up, including the ones
  // for things that are not here yet. Otherwise the first pulsar or ringed
  // planet to arrive would stutter in the middle of a throw.
  renderer.compile(skyScene,camera);renderer.compile(scene,camera);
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
  const lens=createLens(renderer,camera),absorb=resonance(),escape=collapseLight(seed);
  // Look back through the home drop at the actual surviving worlds. A single
  // small GPU-only photograph per visit keeps their physics frozen. Leave
  // the physical Wand and window in front of the scene out of the drop.
  function homePhoto(){
    if(!journey.stage||!journey.outerLevels){
      image?.dispose();image=null;
    }else if(!image){
      const target=new T.WebGLRenderTarget(384,Math.round(384/Math.min(3,Math.max(1,camera.aspect))));
      try{
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(skyScene,camera);
        renderer.clearDepth();
        universe.visible=true;
        renderer.render(universe,camera);
        image=target;
      }finally{
        renderer.setRenderTarget(null);
        if(!image)target.dispose();
      }
    }
  }
  function draw(time,x=0,y=0,scroll=0,cast=null,open=0,hover=0,zoom=0,cursorX=x,cursorY=y){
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
    const room=journey.room;
    homePhoto();
    universe.visible=!room;
    if(!room && !away)universeTime+=previous===null?time:Math.max(0,time-previous);
    previous=time;away=!!room;
    const half=room?Math.max(1.86,3.78/camera.aspect):halfHeight(open,camera.aspect,hover,zoom);
    camera.fov=2*Math.atan(half/8)*180/Math.PI;
    camera.updateProjectionMatrix();
    camera.position.set(.23*x,.14*y,8);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const contact=room?
      room.update(time,cursorX,cursorY,cast,half,camera,opening):
      planets(universeTime,x,y,cast,open,opening,camera.aspect,hover,camera.position,zoom);
    const {target,holes,kind,tone,radius,grip}=contact;
    const energy=absorb(time,kind,hover,cast,tone);
    pose(camera,cursorX,cursorY,point,zoom,cast);
    nova.position.copy(point);nova.position.z+=.08;
    flash.position.copy(nova.position);flash.position.y+=.11;flash.position.z+=.23;
    nova.quaternion.copy(camera.quaternion);
    nova.scale.setScalar(.49+.42*energy.power);
    const u=nova.material.uniforms;
    u.time.value=time;u.primary.value=energy.a;u.secondary.value=energy.b;
    for(const k of ['phase','flare','power'])u[k].value=energy[k];
    flash.intensity=2.86+energy.power*5.2;
    flash.color.copy(energy.a);
    chamber(time,x,y,open,energy.power,flash.position,opening,cast,energy.a);
    beam(cast,point,target,radius,camera,opening,energy,grip);
    renderer.render(room?.scene??skyScene,camera);
    holes.forEach((hole,i)=>lens.draw(hole,i,width,height,bottom,opening,universeTime));
    renderer.clearDepth();
    renderer.render(scene,camera);
    return escape.draw(renderer,camera,contact,cast,time,!!room);
  }
  function dispose(){
    escape.dispose();journey.dispose();
    image?.dispose();
    lighting.dispose();lens.dispose();
    for(const layer of [skyScene,scene])layer.traverse(obj=>{
      obj.geometry?.dispose();obj.material?.dispose();
      if(obj.isInstancedMesh)obj.dispose();
    });
    sky.material.uniforms.sky.value.dispose();
    for(const texture of Object.values({...maps,...finishes,...discs.maps}))texture.dispose();
    renderer.dispose();
  }
  return {resize,draw,dispose,step,zones,journey,setOuterLevels:journey.setOuterLevels};
}
