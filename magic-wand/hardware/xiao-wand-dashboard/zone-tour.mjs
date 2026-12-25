import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {zones} from './zones.mjs';

// Reuse one radial texture for lights within a zone. Make a fresh one on entry
// so that no other room depends on a disposed map. — GPT-6.3 Astra
function lamp(){
  const n=96,rgba=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r=Math.hypot(x+.5-n/2,y+.5-n/2)*2/n;
    rgba.set([255,255,255,Math.round(255*Math.max(0,1-r)**2.9)],(y*n+x)*4);
  }
  const texture=new T.DataTexture(rgba,n,n);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Many organisms share a single material or mesh. Release the final forest,
// including shader textures and instance attributes, exactly once. — GPT-6.3 Astra
function release(scene,map){
  const resources=new Set(),materials=new Set();
  scene.traverse(node=>{
    if(node.geometry)resources.add(node.geometry);
    if(node.isInstancedMesh)resources.add(node);
    for(const material of [node.material].flat())if(material)materials.add(material);
  });
  for(const material of materials){
    resources.add(material);
    for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
    for(const u of Object.values(material.uniforms||{})){
      const value=u?.value;
      if(value?.isTexture)resources.add(value);
      if(Array.isArray(value))for(const item of value)if(item?.isTexture)resources.add(item);
    }
  }
  for(const texture of [map,scene.background,scene.environment])if(texture?.isTexture)resources.add(texture);
  for(const resource of resources)resource.dispose();
  scene.clear();
}

// The tip and picking share a camera ray even while the aperture is opening.
// A quick click can supply both edges in one frame. Distinguish a beam's
// visible afterglow from a button still being held. — GPT-6.3 Astra
export function createRoom(zone,create){
  const scene=new T.Scene(),aim=new T.Vector3(),ray=new T.Vector3();
  const ink=new T.Color(zone.accent).convertLinearToSRGB();
  const tone={a:ink,b:ink.clone().lerp(new T.Color(1,1,1),.68),twist:1.6,flare:.33};
  let seed=zone.title.split('').reduce((s,c)=>Math.imul(s^c.charCodeAt(0),16777619),2166136261);
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  let map,exhibit,previous=null,held=false,dropped=false,beam;
  const frame={time:0,dt:0,aim,age:0,pressed:false,released:false,down:false};
  function glow(color,size,opacity=1){
    const sprite=new T.Sprite(new T.SpriteMaterial({color,opacity,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending,map:map??=lamp()}));
    sprite.scale.setScalar(size);
    return sprite;
  }
  function dispose(){
    if(dropped)return;
    dropped=true;
    try{exhibit?.dispose?.();}finally{release(scene,map);}
  }
  try{
    exhibit=create({scene,random,glow});
    if(typeof exhibit?.update!=='function')throw new Error('Missing zone animation');
  }catch(error){dispose();throw error;}
  const contact={kind:'sky',tone,radius:.064,grip:1,holes:[],target:aim};
  function update(time,x,y,cast,half,camera){
    frame.dt=previous===null?0:Math.min(.05,Math.max(0,time-previous));
    previous=time;
    frame.time+=frame.dt;
    frame.half=half;frame.aspect=camera.aspect;frame.camera=camera;
    frame.down=!!cast?.held;
    frame.pressed=!!cast&&cast!==beam&&(frame.down||cast.age===0);
    frame.released=(held||frame.pressed)&&!frame.down;
    frame.age=frame.down||frame.released?(cast?.age??frame.age):0;
    held=frame.down;beam=cast;
    const aiming=frame.down||frame.released;
    frame.x=aiming&&cast?cast.x*2-1:x;
    frame.y=aiming&&cast?cast.y*2-1:y;
    ray.set(frame.x,frame.y,.5).unproject(camera).sub(camera.position);
    aim.copy(camera.position).addScaledVector(ray,-camera.position.z/ray.z);
    aim.z=0;
    const point=exhibit.update(frame);
    contact.target=point?.isVector3&&Number.isFinite(point.lengthSq())&&point.z<7.8?point:aim;
    return contact;
  }
  return {scene,update,dispose};
}

// The first zone is Ethan's original universe. Keep its simulation frozen
// while away. Only the most recent destination may take over the viewport,
// including when someone rapidly clicks through a cold module cache. — GPT-6.3 Astra
export function tour(catalogue=zones,prepare=null){
  let current=0,room=null,generation=0,closed=false,loading=null;
  async function visit(index){
    if(closed||!catalogue[index])return false;
    const token=++generation;
    if(index===current)return true;
    let next=null;
    if(index){
      const zone=catalogue[index];
      const {create}=await zone.load();
      if(token!==generation)return false;
      // Leave the previous world moving during shader compilation. Coalesce
      // rapid presses so at most one more scene ever occupies GPU memory.
      // — GPT-6.3 Astra
      if(loading)await loading;
      if(token!==generation)return false;
      next=createRoom(zone,create);
      if(prepare){
        try{
          const pending=prepare(next.scene);
          loading=pending.catch(()=>{});
          await pending;
        }catch(error){next.dispose();throw error;}
        finally{loading=null;}
        if(token!==generation){next.dispose();return false;}
      }
    }
    room?.dispose();
    room=next;current=index;
    return true;
  }
  return {
    get current(){return current;},get room(){return room;},
    visit,
    reset(){generation++;room?.dispose();room=null;current=0;},
    dispose(){closed=true;this.reset();}
  };
}
