// Ethan wants the carbon-fibre rod and the actual printed parts in Debug.
// Export just the final fitted pose from the assembly viewer, never the
// intermediate exploded parts. No change to any editable or printable CAD.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {assemblyComponents} from '../hardware/carbon-rod-holders/assembly/assembly-data.mjs';
import {parseBinaryStl} from '../hardware/printed-loop-wand/preview/stl-geometry.mjs';

const revision='r103'; // Last fitted flush paddle. Keep prototype-only changes separate.
const base=new URL('../hardware/carbon-rod-holders/assembly/',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('catalog.json',base)));
const entry=catalog.versions.find(v=>v.id===revision);
const source=new URL(entry.guide,base);
const guide=JSON.parse(readFileSync(source));
const whole=assemblyComponents(guide,entry.groupKeys).whole;
const {actors,steps}=whole.views[whole.defaultView];
const fit=steps.at(-1).samples.at(-1);
const names=[],vertices=[],indices=[],colours=[];
function positions(record){
  if(record.geometry){
    return record.geometry.vertices.flat();
  }
  const data=readFileSync(new URL(record.file,record.baseUrl||source));
  return parseBinaryStl(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)).attributes.position.array;
}
for(const [name,actor] of Object.entries(actors)){
  if(!Object.hasOwn(fit,name))continue;
  const matrix=fit[name],rest=positions(actor);
  const targets=actor.morphGeometries?.map(geometry=>({geometry}))??
    (actor.morphFile||actor.morphGeometry?[{file:actor.morphFile,geometry:actor.morphGeometry,baseUrl:actor.baseUrl}]:[]);
  const deformed=Float64Array.from(rest);
  targets.forEach((target,i)=>{
    const weights=fit.morphs?.[name];
    const weight=Array.isArray(weights)?weights[i]:weights;
    if(!weight)return;
    const delta=positions(target);assert.equal(delta.length,rest.length);
    for(let j=0;j<rest.length;j++)deformed[j]+=weight*(delta[j]-rest[j]);
  });
  const points=actor.geometry?.faces
    ? actor.geometry.faces.flat().flatMap(i=>[deformed[3*i],deformed[3*i+1],deformed[3*i+2]]) : deformed;
  assert.ok(!actor.lines && points.length%9===0,name);
  // Hundredths of a millimetre, centred on the stock tube. Retain every
  // triangle. Deduplicate within each part so the finish never bleeds.
  const unique=new Map();
  let minY=Infinity,maxY=-Infinity;
  const rgb=Number.parseInt(actor.color.slice(1),16);
  assert.ok(Number.isInteger(rgb));names.push(name);
  for(let i=0;i<points.length;i+=3){
    const transform=j=>matrix[j]*points[i]+matrix[j+1]*points[i+1]+matrix[j+2]*points[i+2]+matrix[j+3];
    const x=Math.round(100*transform(0)), y=Math.round(100*(transform(4)+75)), z=Math.round(100*transform(8));
    assert.ok(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<32768,[name,x,y,z,matrix]);
    minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    const key=x*4294967296+y*65536+z;
    if(!unique.has(key)){
      unique.set(key,colours.length);vertices.push(x,y,z);
      colours.push(rgb);
    }
    indices.push(unique.get(key));
  }
  if(name==='rod')assert.deepEqual([minY,maxY],[-25000,25000]);
}
assert.equal(indices.length%3,0);
for(const part of ['rod','keys_carrier','keys_cap','keys_battery','keys_op1_mask','xiao_board','xiao_holder','xiao_board_usb_c','cable_clip'])assert.ok(names.includes(part),part);
assert.equal(names.filter(n=>n.startsWith('keys_switch_')).length,4);
const bytes=a=>Buffer.from(a.buffer);
const raw=Buffer.concat([bytes(new Uint32Array([1,colours.length,indices.length])),
  bytes(Uint32Array.from(indices)),bytes(Uint32Array.from(colours)),bytes(Int16Array.from(vertices))]);
const asset=new URL('../hardware/xiao-wand-dashboard/assembly.bin',import.meta.url);
if(process.argv.includes('--check')){
  const {gunzipSync}=await import('node:zlib');
  assert.ok(raw.equals(gunzipSync(readFileSync(asset))),'Rebuild the Debug assembly with node scripts/debug_assembly.mjs');
}else writeFileSync(asset,gzipSync(raw,{level:9}));
console.log(guide.revision,names.length,'parts,',indices.length/3,'triangles,',colours.length,'vertices');
