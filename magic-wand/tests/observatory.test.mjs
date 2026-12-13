import test from 'node:test';
import assert from 'node:assert/strict';
import {animateBackdrop} from '../hardware/xiao-wand-dashboard/backdrop.mjs';

// Use the actual scheduler with a stand-in renderer. No display, sensor or
// connection of any kind is required to exercise the visibility boundaries.
function fixture(t,{motion=true,context=true}={}){
  const events={},classes=new Set(),draws=[],sizes=[];
  let tick=null,loads=0,disposals=0;
  const listen=(name,fn)=>{events[name]=fn};
  const media={matches:!motion,addEventListener:listen};
  const page={hidden:false,addEventListener:listen};
  const scope={window:{addEventListener:listen},document:page,matchMedia:()=>media,
    requestAnimationFrame:fn=>{tick=fn;return 1},cancelAnimationFrame:()=>{tick=null},
    ResizeObserver:class{constructor(fn){events.resize=fn}observe(){}},
    IntersectionObserver:class{constructor(fn){events.visible=v=>fn([{isIntersecting:v}])}observe(){}}
  };
  for(const [name,value] of Object.entries(scope)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else delete globalThis[name]});
  }
  const canvas={clientWidth:950,clientHeight:240,getContext:()=>context?{}:null,
    classList:{add:s=>classes.add(s),remove:s=>classes.delete(s),contains:s=>classes.has(s)},
    addEventListener:listen};
  animateBackdrop(canvas,async()=>{
    loads++;
    return {observatory:()=>({draw:(...args)=>draws.push(args),resize:(...args)=>sizes.push(args),dispose:()=>{disposals++}})};
  });
  return {page,events,canvas,media,sizes,draws,frame:now=>tick?.(now),active:()=>tick!==null,
    lit:()=>classes.has('lit'),loads:()=>loads,disposals:()=>disposals};
}

test('a still poster needs neither a renderer nor a motion loop',async t=>{
  const a=fixture(t,{motion:false});
  await a.events.visible(true);
  assert.equal(a.loads(),0);assert.ok(!a.active());
  a.media.matches=false;await a.events.change();a.frame(200);
  assert.ok(a.lit());assert.equal(a.draws.length,1);
  a.media.matches=true;await a.events.change();
  assert.ok(!a.lit());assert.ok(!a.active());
});

test('no WebGL leaves the header and poster alone',async t=>{
  const a=fixture(t,{context:false});await a.events.visible(true);
  assert.ok(!a.lit());assert.ok(!a.active());assert.deepEqual(a.draws,[]);
});

test('the lair stops offscreen, resizes, and returns without replaying elapsed time',async t=>{
  const a=fixture(t);
  await a.events.visible(true);a.frame(100);a.frame(110);a.frame(151);
  assert.deepEqual(a.sizes,[[950,240]]);assert.equal(a.draws.length,2);
  await a.events.visible(false);assert.ok(!a.active());
  a.canvas.clientWidth=375;a.events.resize();
  await a.events.visible(true);a.frame(50000);
  assert.equal(a.draws[1][0],a.draws[2][0]);
  assert.deepEqual(a.sizes.at(-1),[375,240]);assert.equal(a.loads(),1);
  a.page.hidden=true;await a.events.visibilitychange();assert.ok(!a.active());
  a.page.hidden=false;await a.events.visibilitychange();a.frame(51000);
  a.events.webglcontextlost({preventDefault(){}});
  assert.equal(a.disposals(),1);assert.ok(!a.lit());assert.ok(!a.active());
  a.events.webglcontextrestored();await Promise.resolve();a.frame(52000);assert.ok(a.lit());
});
