import test from 'node:test';
import assert from 'node:assert/strict';
import {animateBackdrop} from '../hardware/xiao-wand-dashboard/backdrop.mjs';

// Use the actual scheduler with a stand-in renderer. No display, sensor or
// connection of any kind is required to exercise the visibility boundaries.
function fixture(t,{motion=true,context=true,load=null}={}){
  const events={},classes=new Set(),draws=[],sizes=[];
  let tick=null,loads=0,disposals=0;
  const listen=(name,fn)=>{events[name]=fn};
  const media={matches:!motion,addEventListener:listen};
  const panel={offsetLeft:16};
  const page={hidden:false,addEventListener:listen,querySelector:()=>panel};
  const scope={window:{addEventListener:listen,innerWidth:950,innerHeight:600,scrollY:0},document:page,matchMedia:()=>media,
    requestAnimationFrame:fn=>{tick=fn;return 1},cancelAnimationFrame:()=>{tick=null},
    ResizeObserver:class{constructor(fn){events.resize=fn}observe(){}},
    IntersectionObserver:class{constructor(fn){events.visible=v=>fn([{isIntersecting:v}])}observe(){}}
  };
  for(const [name,value] of Object.entries(scope)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else delete globalThis[name]});
  }
  const canvas={clientWidth:950,clientHeight:240,parentElement:{clientHeight:240},getContext:()=>context?{}:null,
    classList:{add:s=>classes.add(s),remove:s=>classes.delete(s),contains:s=>classes.has(s)},
    addEventListener:listen};
  animateBackdrop(canvas,async()=>{
    loads++;
    return {observatory:load??(()=>({draw:(...args)=>draws.push(args),resize:(...args)=>sizes.push(args),dispose:()=>{disposals++}}))};
  });
  return {page,events,canvas,media,panel,sizes,draws,frame:now=>{const f=tick;tick=null;f?.(now);},active:()=>tick!==null,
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
  assert.deepEqual(a.sizes,[[950,240,1,240,0]]);assert.equal(a.draws.length,2);
  await a.events.visible(false);assert.ok(!a.active());
  a.canvas.clientWidth=375;a.events.resize();
  await a.events.visible(true);a.frame(50000);
  assert.equal(a.draws[1][0],a.draws[2][0]);
  assert.deepEqual(a.sizes.at(-1),[375,240,1,240,0]);assert.equal(a.loads(),1);
  a.page.hidden=true;await a.events.visibilitychange();assert.ok(!a.active());
  a.page.hidden=false;await a.events.visibilitychange();a.frame(51000);
  a.events.webglcontextlost({preventDefault(){}});
  assert.equal(a.disposals(),1);assert.ok(!a.lit());assert.ok(!a.active());
  await a.events.webglcontextrestored();a.frame(52000);assert.ok(a.lit());
});

test('the mouse aims the wand, touch leaves it alone and the side shelves sleep below the header',async t=>{
  const a=fixture(t);
  a.panel.offsetLeft=76;a.canvas.clientHeight=600;
  await a.events.visible(true);a.frame(100);
  assert.deepEqual(a.sizes,[[950,600,1,240,60]]);
  a.events.pointermove({pointerType:'touch',clientX:0,clientY:0});
  a.frame(160);assert.deepEqual(a.draws.at(-1).slice(1),[0,0,0]);
  a.events.pointermove({pointerType:'mouse',clientX:950,clientY:0});
  a.frame(210);const [,x,y]=a.draws.at(-1);
  assert.ok(x>0&&x<1&&y>0&&y<1);
  window.scrollY=450;a.events.scroll();
  for(let now=270;now<1300;now+=50)a.frame(now);
  assert.equal(a.draws.at(-1)[3],450);assert.ok(!a.active());
  a.events.pointermove({pointerType:'mouse',clientX:0,clientY:620});
  assert.ok(a.active());a.frame(1400);a.frame(1500);
  assert.ok(a.draws.at(-1)[1]<0&&a.draws.at(-1)[2]<0);
  a.events.pointerleave();
  for(let now=1600;now<2600;now+=50)a.frame(now);
  assert.ok(!a.active());
  window.scrollY=0;a.events.scroll();a.frame(2700);
  assert.equal(a.draws.at(-1)[3],0);assert.ok(a.active());
  assert.ok(Math.abs(a.draws.at(-1)[1])<.004);
});

test('the fitted Debug mesh matches all the R103 parts and the 50 cm rod',async()=>{
  const {execFileSync}=await import('node:child_process');
  const {fileURLToPath}=await import('node:url');
  const output=execFileSync(process.execPath,['--no-warnings',fileURLToPath(new URL('../scripts/debug_assembly.mjs',import.meta.url)),'--check'],{encoding:'utf8'});
  assert.match(output,/R103 69 parts/);
});

test('the 3D pose keeps the axis signs and order of the existing relative view',async()=>{
  const {setPose}=await import('../hardware/xiao-wand-dashboard/assembly.mjs');
  const mesh={rotation:{set(...values){this.values=values;}}};
  for(const [x,y,z] of [[0,0,0],[90,0,0],[0,-90,0],[0,0,180],[47,-19,128]]){
    setPose(mesh,[x,y,z]);
    const [a,b,c,order]=mesh.rotation.values;
    assert.equal(order,'XYZ');
    for(const [angle,degrees] of [[a,-x],[b,-y],[c,-z]])assert.ok(Math.abs(angle-degrees*Math.PI/180)<1e-12);
  }
});

test('a hidden view or failed model load never promotes a partial frame',async t=>{
  let resolve;
  const a=fixture(t,{load:()=>new Promise(r=>{resolve=r})});
  const opening=a.events.visible(true);
  await Promise.resolve();
  await a.events.visible(false);
  resolve({resize(){},draw(){throw Error('model unavailable')},dispose(){}});
  await opening;
  assert.ok(!a.active());assert.ok(!a.lit());
  await a.events.visible(true);a.frame(100);
  assert.ok(!a.active());assert.ok(!a.lit());
});
