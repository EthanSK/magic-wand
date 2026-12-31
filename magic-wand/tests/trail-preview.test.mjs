// Run the actual browser preview against an isolated page. No server,
// browser, input events on the desktop or live Receiver. — GPT-6.3 Astra
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {setImmediate as flushed} from 'node:timers/promises';
import {installTrailPreview} from '../hardware/xiao-wand-dashboard/trail-preview.mjs';
import {receiverFeatures} from '../hardware/xiao-wand-dashboard/model.mjs';

const dashboard=new URL('../hardware/xiao-wand-dashboard/',import.meta.url);
const html=readFileSync(new URL('index.html',dashboard),'utf8');
const choices=[{id:'electricity',name:'Electricity'},{id:'fire',name:'Recording fire'},{id:'nature',name:'Realivy'}];
const sample={width:512,height:192,frames:60,fps:30,columns:6,choices};
const manifest='./trail-samples.noindex/manifest.json';

test('browser selects, plays and scrubs a real sample layout while only requesting the selected sheet',async()=>{
  const {click,get,change,requests,frames,draws,closed,tick}=fixture();
  click('try-trail');
  await flushed();
  assert.deepEqual(requests,[manifest,'./trail-samples.noindex/electricity.jpg']);
  assert.equal(get('trail-lab').hidden,false);
  assert.deepEqual(get('trail-choice').children.map(o=>o.textContent),choices.map(o=>o.name));
  assert.equal(get('trail-position').max,'59');
  assert.equal(get('trail-play').textContent,'Pause');
  tick(0);tick(1000);
  assert.equal(get('trail-position').value,'30');
  assert.deepEqual(draws.at(-1).slice(1),[0,960,512,192,0,0,512,192]);
  change('trail-position','11','input');
  assert.equal(frames.size,0);
  assert.deepEqual(draws.at(-1).slice(1),[2560,192,512,192,0,0,512,192]);
  click('trail-play');tick(0);tick(2000);
  assert.equal(get('trail-play').textContent,'Replay');
  assert.equal(frames.size,0);
  click('trail-play');assert.equal(get('trail-position').value,'0');
  change('trail-choice','fire');
  await flushed();
  assert.equal(requests.at(-1),'./trail-samples.noindex/fire.jpg');
  assert.equal(get('trail-pad').label,'Recording fire sample');
  click('trail-random');
  await flushed();
  assert.notEqual(get('trail-choice').value,'fire');
  assert.equal(requests.length,4);
  click('trail-done');
  assert.equal(frames.size,0);
  assert.equal(get('trail-lab').hidden,true);
  assert.equal(closed.length,3);
  assert.equal(get('try-trail').focused,true);
});

test('Session overrides and saved choices stay independent of preview, including while recording or asleep',async()=>{
  for(const power of [false,true])for(const trail of [false,true]){
    const settings={values:{wandAnimations:power,pointerTrail:trail,natureTrail:false,agentFlowCircling:false},
      resetValues:{pointerTrail:!trail,natureTrail:true,agentFlowCircling:true},
      sessionOnly:['pointerTrail','natureTrail','agentFlowCircling'],sessionSupported:['pointerTrail','natureTrail','agentFlowCircling']};
    const original=structuredClone(settings);
    const view=receiverFeatures({available:true,connected:false,ready:true,recording:true,features:{device:'sense',settings}});
    assert.equal(view.live,false);
    assert.equal(view.available,true);
    const {update,click,get,requests,closed,frames}=fixture();
    update(view);
    click('try-trail');
    await flushed();
    assert.equal(requests.length,power?2:0);
    assert.equal(get('trail-lab').hidden,!power);
    if(!power)assert.match(get('trail-location').textContent,/Power Mode/);
    update(receiverFeatures({available:true,features:{settings}},3000));
    assert.equal(get('trail-lab').hidden,true);
    assert.equal(closed.length,power?1:0);
    assert.equal(frames.size,0);
    click('try-trail');
    assert.equal(requests.length,power?2:0);
    assert.deepEqual(settings,original);
  }
});

test('loading and active samples stop for Power Mode off, page hide, visibility loss, Escape and collapse',async()=>{
  for(const reason of ['power','pagehide','hidden','escape','collapse']){
    const {update,click,get,host,page,frames,closed}=fixture();
    click('try-trail');
    await flushed();
    assert.equal(frames.size,1);
    if(reason==='power')update(state(false));
    if(reason==='pagehide')host.dispatchEvent(new Event('pagehide'));
    if(reason==='hidden'){page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));}
    if(reason==='escape')get('trail-lab').dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
    if(reason==='collapse')click('try-trail');
    assert.equal(get('trail-lab').hidden,true,reason);
    assert.equal(closed.length,1);
    assert.equal(frames.size,0);
    update(state(true));
    assert.equal(frames.size,0);
  }
});

test('Reduce Motion starts on a still frame, allows manual scrubbing and immediately stops playback',async()=>{
  const {click,change,get,frames,draws,reduced}=fixture({reduce:true});
  click('try-trail');await flushed();
  assert.equal(get('trail-play').hidden,true);
  assert.equal(draws.length,1);
  assert.equal(frames.size,0);
  change('trail-position','18','input');
  assert.equal(draws.length,2);
  reduced.matches=false;reduced.dispatchEvent(new Event('change'));
  click('trail-play');
  assert.equal(frames.size,1);
  reduced.matches=true;reduced.dispatchEvent(new Event('change'));
  assert.equal(frames.size,0);
  click('trail-random');await flushed();
  assert.equal(frames.size,0);
});

test('late decoding after switching or turning off Power Mode cannot paint the old sample',async()=>{
  const {host,click,get,frames,draws,change,update}=fixture();
  const pending=[];
  host.createImageBitmap=blob=>new Promise(resolve=>pending.push(resolve));
  click('try-trail');await flushed();
  change('trail-choice','nature');await flushed();
  let cleared=0;
  const image={width:3072,height:1920,close(){cleared++;}};
  assert.equal(pending.length,2);
  pending[0](image);await flushed();
  assert.equal(cleared,1);
  assert.equal(draws.length,0);
  update(state(false));
  pending[1](image);await flushed();
  assert.equal(cleared,2);
  assert.equal(get('trail-lab').hidden,true);
  assert.equal(draws.length,0);
  assert.equal(frames.size,0);
});

test('native acknowledgement, refusal and timeout never start a second preview or a browser request',async()=>{
  let settle;
  const calls=[];
  const native={postMessage(value){calls.push(value);return new Promise((resolve,reject)=>{settle={resolve,reject};});}};
  const {click,requests,get,update,timers}=fixture({native});
  update(state(false));click('try-trail');assert.equal(calls.length,0);
  update(state(true));click('try-trail');click('try-trail');
  assert.deepEqual(calls,['open']);
  settle.resolve('opened');await flushed();
  assert.equal(get('trail-location').hidden,true);
  assert.equal(timers.size,0);
  click('try-trail');settle.reject(new Error('Return to the Debug window.'));await flushed();
  assert.match(get('trail-location').textContent,/Return to/);
  click('try-trail');const timeout=timers.values().next().value;timeout();await flushed();
  assert.match(get('trail-location').textContent,/Try again/);
  assert.equal(get('try-trail').blocked,false);
  assert.equal(get('trail-lab').hidden,true);
  assert.equal(requests.length,0);
});

test('invalid catalogues and missing sheets report a retry, never request an arbitrary path',async()=>{
  const {host,get,click,requests,frames}=fixture();
  const fetch=host.fetch;
  host.fetch=async url=>({ok:true,json:async()=>({...sample,choices:[{id:'../test',name:'Bad'}]})});
  click('try-trail');await flushed();
  assert.equal(get('trail-lab').hidden,true);
  assert.match(get('trail-location').textContent,/unavailable/);
  host.fetch=(url,args)=>url===manifest?fetch(url,args):Promise.resolve({ok:false});
  click('try-trail');await flushed();
  assert.match(get('trail-location').textContent,/Electricity/);
  assert.deepEqual(requests,[manifest]);
  assert.equal(frames.size,0);
  host.fetch=fetch;
  click('trail-random');await flushed();
  assert.equal(frames.size,1);
});

test('Debug ships its preview module with the native build and only advertises safe packaged sample names',()=>{
  const build=readFileSync(new URL('../scripts/build_receiver.sh',import.meta.url),'utf8');
  const app=readFileSync(new URL('app.mjs',dashboard),'utf8');
  assert.match(build,/trail-preview\.mjs/);
  assert.match(build,/trail_samples\.py.*trail-samples\.noindex/);
  assert.match(app,/installTrailPreview\(/);
  assert.match(app,/updateTrailPreview\(view\)/);
  assert.doesNotMatch(html,/Open Debug View in Wand Receiver on your Mac and choose Try a trail/);
  execFileSync('python3',['-B','-c',`
import bridge,json
def routes(keys):
    data={'choices':[{'id':key} for key in keys]}
    return bridge.trail_sample_routes({bridge.TRAIL_MANIFEST:json.dumps(data)})
assert routes(['fire'])=={'/trail-samples.noindex/fire.jpg':('trail-samples.noindex/fire.jpg','image/jpeg')}
for key in ('', '.','../x','file://anything','x.jpg','other/asset',1,None,'a'*33,'fire'):
    assert routes(['fire',key])=={}
assert not bridge.trail_sample_routes({})
assert not bridge.trail_sample_routes({bridge.TRAIL_MANIFEST:b'invalid JSON'})
`],{cwd:dashboard});
});

const state=power=>({available:true,flags:[{setting:'wandAnimations',selected:power}]});
function fixture({reduce=false,native}={}){
  const page=new EventTarget(),host=new EventTarget(),reduced=new EventTarget();
  const requests=[],closed=[],draws=[],frames=new Map(),timers=new Map(),nodes=new Map();
  let next=0;
  class Element extends EventTarget{
    setAttribute(name,value){if(name==='aria-label')this.label=value;}
    removeAttribute(){}
    replaceChildren(...children){this.children=children;this.value=children[0].value;}
    getContext(){return {drawImage:(...args)=>draws.push(args)};}
    focus(){this.focused=true;}
  }
  function get(id){
    assert(html.includes('id="'+id+'"'),id);
    if(!nodes.has(id))nodes.set(id,Object.assign(new Element(),{hidden:id==='trail-lab'}));
    return nodes.get(id);
  }
  Object.assign(page,{defaultView:host,getElementById:get,createElement:()=>new Element()});
  reduced.matches=reduce;
  Object.assign(host,{
    matchMedia:()=>reduced,
    requestAnimationFrame:callback=>{frames.set(++next,callback);return next;},
    cancelAnimationFrame:id=>frames.delete(id),
    setTimeout:callback=>{timers.set(++next,callback);return next;},
    clearTimeout:id=>timers.delete(id),
    async fetch(url,{mode,signal}){
      requests.push(url);
      assert.equal(mode,'same-origin');
      assert(!signal.aborted);
      return {ok:true,json:async()=>sample,blob:async()=>url};
    },
    async createImageBitmap(url){return {width:3072,height:1920,close:()=>closed.push(url)};}
  });
  const update=installTrailPreview({page,localMode:true,native,controlHint(){},setBlocked:(button,value)=>{button.blocked=value;}});
  update(state(true));
  const click=id=>get(id).dispatchEvent(new Event('click'));
  const change=(id,value,type='change')=>{get(id).value=value;get(id).dispatchEvent(new Event(type));};
  const tick=ms=>{for(const [id,callback] of [...frames]){frames.delete(id);callback(ms);}};
  return {page,host,reduced,requests,closed,draws,frames,timers,get,update,click,change,tick};
}
