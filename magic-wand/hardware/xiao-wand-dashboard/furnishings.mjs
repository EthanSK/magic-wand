// Turned brass, enamel and lanterns from scripts/observatory/build.py. Every
// pivot and cast curve comes from the same Blender rig as the polished mesh.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {finish} from './finishes.mjs';

export async function readFurnishings(){
  const file=await fetch(new URL('./furnishings.bin',import.meta.url));
  if(!file.ok)throw Error('Library unavailable');
  const data=await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return unpack(data);
}

export function unpack(data){
  const view=new DataView(data);
  if(view.getUint32(0)!==0x4d574232)throw Error('Unknown library export');
  let offset=8;
  const take=(Type,n)=>{
    const payload=new Type(data,offset,n);
    offset+=payload.byteLength;
    return payload;
  };
  const meta=JSON.parse(new TextDecoder().decode(take(Uint8Array,view.getUint32(4,true))));
  const palette=meta.materials.map(key=>finish[key]);
  if(!palette.every(Number.isInteger))throw Error('Unknown finish');
  for(const groups of Object.values(meta.models)){
    for(const piece of groups){
      const {count,indices}=piece;
      const g=piece.geometry=new T.BufferGeometry();
      const index=take(Uint32Array,indices);
      if(indices%3||index.some(i=>i>=count))throw Error('Invalid library geometry');
      g.setIndex(new T.BufferAttribute(index,1));
      const xyz=Float32Array.from(take(Int16Array,count*3),x=>x/meta.scale);
      g.setAttribute('position',new T.BufferAttribute(xyz,3));
      g.setAttribute('normal',new T.BufferAttribute(take(Int16Array,count*3),3,true));
      const properties=take(Uint8Array,count*3);
      for(let i=0;i<properties.length;i+=3){
        if(properties[i]>=palette.length)throw Error('Unknown library material');
        properties[i]=palette[properties[i]];
      }
      g.setAttribute('finish',new T.BufferAttribute(properties,3));
      g.setAttribute('local',new T.BufferAttribute(take(Int8Array,count*3),3,true));
      offset=(offset+3)&~3;
    }
  }
  const {size}=meta.contact;
  const texture=new T.DataTexture(take(Uint8Array,size*size*2),size,size,T.RGFormat);
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  meta.contact.texture=texture;
  if(offset!==data.byteLength)throw Error('Incomplete library export');
  return meta;
}

// Sample the angle, not a pair of quaternions. Otherwise a complete turn
// winds up looking like the shortest path between two identical poses.
export function sample(curve,frame){
  if(!curve.length||frame<0||frame>=curve.length-1)return 0;
  const i=Math.floor(frame);
  return curve[i]+(curve[i+1]-curve[i])*(frame-i);
}

// Anchors on the desk travel with the rail. The shader uses these same
// coordinates to keep their contact shadows registered while it descends.
export const stations=new T.Vector4(-6.69,1.01,6.61,.921);
export const deskHeight=-1.918;

export function furnish(scene,rail,material,library){
  const joints=[];
  function install(pieces,site,x,y,z){
    const root=new T.Group();
    root.position.set(x,y,z);site.add(root);
    for(const {geometry,name,axis,pivot,cast} of pieces){
      const mesh=new T.Mesh(geometry,material);
      mesh.name=name;
      if(!cast.length){root.add(mesh);continue;}
      const joint=new T.Group();joint.name=name+' spindle';
      joint.position.fromArray(pivot);
      mesh.position.copy(joint.position).negate();
      joint.add(mesh);root.add(joint);
      joints.push({joint,name,axis:new T.Vector3().fromArray(axis).normalize(),cast});
    }
  }
  const {armillary,refractor,sconce}=library.models;
  install(armillary,rail,stations.x,deskHeight,stations.y);
  install(refractor,rail,stations.z,deskHeight,stations.w);
  for(const side of [-1,1])install(sconce,scene,5.433*side,.23,.071);
  let began=-Infinity;
  return (time,x,y,cast)=>{
    // Let a gear complete its turn even when a tap is over between frames.
    // The beam itself responds to every press independently.
    if(cast?.age===0&&time-began>=1.5)began=time;
    const frame=(time-began)*library.fps;
    for(const {joint,name,axis,cast:clip} of joints){
      let angle=sample(clip,frame);
      if(name==='sky')angle+=.26*x+.23*Math.sin(.48*time);
      if(name==='atlas')angle+=.08*time;
      if(name==='solar')angle-=.22*time;
      if(name==='elevation')angle+=.083*y;
      joint.quaternion.setFromAxisAngle(axis,angle);
    }
  };
}
