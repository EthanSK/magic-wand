// Both views use one fitted assembly. Only the Orientation panel uses the
// existing relative gyro angles. Mouse motion never reaches that panel.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

let shared;
async function readAssembly(){
  const response=await fetch(new URL('./assembly.bin',import.meta.url));
  if(!response.ok)throw Error('Assembly unavailable');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [version,n,tri]=new Uint32Array(bytes,0,3);
  if(version!==1 || 12+4*tri+10*n!==bytes.byteLength || tri%3)throw Error('Unknown assembly');
  const index=new Uint32Array(bytes,12,tri);
  const palette=new Uint32Array(bytes,12+4*tri,n);
  const positions=Float32Array.from(new Int16Array(bytes,12+4*tri+4*n),v=>v*.01);
  const colour=new Float32Array(n*3),pigment=new T.Color();
  for(let i=0;i<n;i++){
    if(!i||palette[i]!==palette[i-1])pigment.setHex(palette[i]);
    pigment.toArray(colour,3*i);
  }
  return {index,positions,colour};
}

export async function fittedWand(){
  shared??=readAssembly().catch(error=>{shared=null;throw error;});
  const {index,positions,colour}=await shared;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.BufferAttribute(colour,3));
  geometry.setIndex(new T.BufferAttribute(index,1));
  const finish=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide,
    specular:0x464c54,shininess:24});
  // Carbon fibre on the 8 mm tube. Follow the shaft in model coordinates,
  // fading out subpixel weave to keep the surface steady at a distance.
  finish.onBeforeCompile=program=>{
    program.vertexShader='varying vec3 stock;\n'+program.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n stock = position;');
    program.fragmentShader='varying vec3 stock;\n'+program.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float grain=stock.y*3.5;
      float width=fwidth(grain);
      if (abs(length(stock.xz)-4.)<.04 && abs(diffuseColor.r-.0356)<.002) {
        float a=atan(stock.x,stock.z)*14.;
        float weave=sin(grain+a)*sin(grain-a);
        diffuseColor.rgb*=1.4+.48*weave*(1.-smoothstep(.5,3.,width));
      }`);
  };
  return new T.Mesh(geometry,finish);
}

export function setPose(wand,[x,y,z]){
  // Same axes as the CSS poster. Three.js Y points up, CSS Y points down.
  const radians=-Math.PI/180;
  wand.rotation.set(x*radians,y*radians,z*radians,'XYZ');
}

export async function poseScene(canvas){
  const mesh=await fittedWand();
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  const scene=new T.Scene(),camera=new T.OrthographicCamera();
  const rim=new T.DirectionalLight(0x91c8ff,2),key=new T.DirectionalLight(0xffedd8,2.45);
  rim.position.set(-4,3,-2);key.position.set(3,5,4);
  scene.add(mesh,rim,key,new T.HemisphereLight(0xcadfff,0xb8c9d9,1.65));
  camera.position.z=700;
  function draw(angles,w,h){
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const scale=267/Math.min(w,h);
    Object.assign(camera,{left:-w*scale,right:w*scale,top:h*scale,bottom:-h*scale});
    camera.updateProjectionMatrix();
    setPose(mesh,angles);
    renderer.render(scene,camera);
  }
  function dispose(){mesh.geometry.dispose();mesh.material.dispose();renderer.dispose();}
  return {draw,dispose};
}

export function mountPose(canvas){
  const poster=canvas.previousElementSibling;
  let view,visible=false,busy=false,angles=[0,0,0],failed=false;
  function fallback(){
    failed=true;view?.dispose();view=null;
    poster.hidden=false;canvas.hidden=true;
  }
  async function update(){
    if(!visible||busy||document.hidden||failed)return;
    busy=true;
    try{
      view??=await poseScene(canvas);
      if(failed){fallback();return;}
      if(!visible||document.hidden)return;
      const factor=Math.min(2,window.devicePixelRatio||1);
      const w=Math.round(canvas.clientWidth*factor),h=Math.round(canvas.clientHeight*factor);
      if(!w||!h)return;
      view.draw(angles,w,h);
      poster.hidden=true;
    }catch{fallback();}
    finally{busy=false;}
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();});
  canvas.addEventListener('webglcontextrestored',()=>{failed=false;canvas.hidden=false;update();});
  new ResizeObserver(update).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();}).observe(canvas);
  document.addEventListener('visibilitychange',update);
  return xyz=>{
    if(xyz.every((v,i)=>angles[i]===v))return;
    angles=[...xyz];update();
  };
}
