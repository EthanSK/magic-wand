// Both views use one fitted assembly. Only the Orientation panel uses the
// existing relative gyro angles. Mouse motion never reaches that panel.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Debug only. The fitted reference mesh, printed models, board, USB shell
// and the carbon shader keep their original geometry and materials. The
// palette separates these actors; the exporter test guards that contract.
const gold=0xe9ab36,ink=0x17191f,red=0xf6363e,white=0xf5f4ed,green=0x19c76b;
export function debugFinish(original){
  switch(original){
    case 0xe5dbc9:return ink; // Four keycaps
    case 0x9d4139:case 0xbf6351:case 0xd78845:case 0xba75ae:case 0x6fcf7f:
    case 0x68ac89:case 0x29a5b7:case 0xd9822b:return gold; // Printed holders and retainers
    case 0xc0392b:return red;
    case 0x222222:return white;
    case 0xe0a030:return green;
    default:return original;
  }
}

// Continue the fitted loom through the cable clip. The three visible runs
// illustrate the bundle, not the pinout. The original leads at each end
// retain their own finishes; wire colours do not identify individual pads.
export function withLoom({index,positions,colour}){
  const strands=[];
  for(const [lane,hex] of [[-1,red],[0,white],[1,green]]){
    const offset=lane*1.7;
    const route=[
      [offset,130,18],[offset+.6,135,16.8],[6+offset,143,9],
      [8.9+offset,151,2],[9.2+offset,155,1],[9.2+offset,181,1],
      [9+offset,185,4],[7+offset,186,11],[3+offset*1.6,182,16],
      [offset*2.4,180.9,18]
    ];
    const spine=new T.CatmullRomCurve3(route.map(p=>new T.Vector3(...p)));
    strands.push({tube:new T.TubeGeometry(spine,48,.78,8,false),hex});
  }
  // Merge once during decoding so both animated views retain one draw call.
  const length=(n,count)=>n+strands.reduce((sum,s)=>sum+count(s.tube),0);
  const points=new Float32Array(length(positions.length,t=>t.attributes.position.array.length));
  const colours=new Float32Array(points.length);
  const triangles=new Uint32Array(length(index.length,t=>t.index.count));
  points.set(positions);colours.set(colour);triangles.set(index);
  let vertex=positions.length/3,corner=index.length;
  for(const {tube,hex} of strands){
    const pigment=new T.Color(hex);
    points.set(tube.attributes.position.array,vertex*3);
    for(let i=0;i<tube.attributes.position.count;i++)pigment.toArray(colours,3*(vertex+i));
    for(const i of tube.index.array)triangles[corner++]=vertex+i;
    vertex+=tube.attributes.position.count;tube.dispose();
  }
  return {index:triangles,positions:points,colour:colours};
}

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
    if(!i||palette[i]!==palette[i-1])pigment.setHex(debugFinish(palette[i]));
    pigment.toArray(colour,3*i);
  }
  return withLoom({index,positions,colour});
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
