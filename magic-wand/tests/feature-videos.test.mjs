import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stories} from '../hardware/xiao-wand-dashboard/film-stories.mjs';
import {openFilm,poster} from '../hardware/xiao-wand-dashboard/films.mjs';

test('the private media routes follow the actual storyboard without another list of feature IDs',()=>{
  const cwd=fileURLToPath(new URL('../hardware/xiao-wand-dashboard/',import.meta.url));
  const routes=JSON.parse(execFileSync('python3',['-B','-c',`
import bridge,json,pathlib
name='film-stories.mjs'
print(json.dumps(sorted(bridge.feature_video_routes({name:pathlib.Path(name).read_bytes()}))))`],{cwd}));
  assert.deepEqual(routes,Object.keys(stories).flatMap(id=>['mp4','vtt'].map(ext=>'/api/feature-videos/'+id+'.'+ext)).sort());
});

test('the two braking demonstrations teach easing off before a second flick on Latest',()=>{
  for(const id of ['relative-brake','scroll-brake']){
    const frames=stories[id];
    assert.match(frames.find(([,action])=>action==='reverse')[0],/flick up again/i);
    assert.doesNotMatch(frames.map(([words])=>words).join(' '),/match your starting speed|speed to match/i);
  }
});

test('opening a film replaces the animation and closing it releases sound, tracks and media',t=>{
  const videos=[],frames=new Set(),elements=new Map(),channels=[];
  const listeners={};
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList={add(){},remove(){}}}
    setAttribute(k,v){this[k]=v}
    removeAttribute(k){delete this[k]}
    focus(){}
    addEventListener(k,v){listeners[k]=v}
    append(el){this.children.push(el)}
    replaceChildren(){this.children=[]}
    querySelector(selector){
      if(selector==='track')return this.children.find(c=>c.tag==='track');
      if(!elements.has(selector))elements.set(selector,new Element(selector));
      return elements.get(selector);
    }
    getContext(){return ctx}
    showModal(){this.open=true}
    close(){this.open=false;this.onclose()}
    play(){this.paused=false;this.onplay?.();return Promise.resolve()}
    pause(){this.paused=true}
    load(){this.loaded=true}
    remove(){this.removed=true}
  }
  const dialog=new Element('dialog');
  let reduced=false;
  const browser={
    location:{hostname:'127.0.0.1',protocol:'http:'},
    matchMedia:()=>({matches:reduced}),
    requestAnimationFrame:cb=>{frames.add(cb);return cb},
    cancelAnimationFrame:id=>frames.delete(id),
    BroadcastChannel:class{
      constructor(){channels.push(this)}
      postMessage(){this.sent=true}
      close(){this.closed=true}
    },
    document:{
      hidden:false,documentElement:{dataset:{localBridge:'1'}},body:new Element('body'),
      addEventListener:(k,v)=>{listeners[k]=v},
      createElement:tag=>{
        if(tag==='dialog')return dialog;
        const el=new Element(tag);
        if(tag==='video'){videos.push(el);el.paused=true}
        return el;
      }
    }
  };
  for(const [key,value] of Object.entries(browser)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else delete globalThis[key]});
  }
  const bound=[];
  const open=id=>openFilm(id,id,()=>{},(header,close)=>bound.push({id,header,close}));
  poster(new Element('canvas'),'touch');
  open('not-in-storyboard');
  assert.equal(videos.length,0);
  open('touch');
  const first=videos[0],staleError=first.onerror;
  assert.equal(first.volume,0.45);
  first.volume=0.2;
  assert(first.loop&&first.controls&&first.playsInline&&!first.paused);
  assert.equal(first.src,'/api/feature-videos/touch.mp4');
  assert.equal(frames.size,0);
  assert.equal(bound[0].header,elements.get('header'));
  assert.equal(bound[0].close,elements.get('header button'));
  first.onloadedmetadata();
  assert.equal(first.children[0].src,'/api/feature-videos/touch.vtt');
  assert.equal(first.children[0].srclang,'en');
  assert(channels[0].sent);
  channels[0].onmessage();
  assert(first.paused);
  first.play();
  assert.equal(first.volume,0.2);
  document.hidden=true;listeners.visibilitychange();
  assert(first.paused);
  document.hidden=false;
  elements.get('header button').onclick();
  assert(first.removed&&first.loaded&&channels[0].closed);
  assert.equal(first.children.length,0);
  assert.equal(first.src,undefined);
  open('scroll');
  staleError();
  assert.equal(frames.size,0);
  const second=videos[1];
  assert.equal(second.volume,0.45);
  assert.equal(second.src,'/api/feature-videos/scroll.mp4');
  assert(!second.paused);
  second.onerror();
  assert(second.removed&&second.paused);
  assert.equal(frames.size,1,'missing local film plays the illustrated fallback');
  open('drag');
  assert.equal(frames.size,0);
  dialog.close();
  assert(videos[2].paused&&videos[2].removed);
  reduced=true;
  open('touch');
  assert(videos[3].paused,'reduced motion waits for Play');
  dialog.close();
  reduced=false;
  location.hostname='example.test';
  open('touch');
  assert.equal(videos.length,4,'no film requests from a non-loopback page');
  assert.equal(frames.size,1);
  dialog.close();
  location.hostname='127.0.0.1';
  delete document.documentElement.dataset.localBridge;
  open('touch');
  assert.equal(videos.length,4,'a static preview never tries private media');
  assert.equal(frames.size,1);
  dialog.close();
  assert.equal(frames.size,0);
});
