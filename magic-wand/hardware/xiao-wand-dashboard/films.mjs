const offPad={'pad-free-double':[0,1,2],'touch-light':[2,3],scroll:[1,2,3,4,5],touch:[4]};
// Ethan wants a small demonstration on each main flag and each active option
// in More. One seekable player, with no timers or animation on the cards.
import {drawHand} from './film-hand.mjs';
import {drawEffect,circlingPose} from './film-effects.mjs';
import {SENSE_CONTROL_ROLES} from './control-roles.mjs';
import {stories} from './film-stories.mjs';

const beat=8;
const phase=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const segment=(t,start,end)=>phase((t-start)/(end-start));
const tap=(t,n)=>{const u=(t-.17)*2;return u<0||u>=1?0:Math.min(1,Math.sin((u*n%1)*Math.PI)*2)};
const corners=['top-right','top-left','bottom-left','bottom-right'];
const heldPages=['editor-history','page-ramp','relative-brake','scroll-brake','direct-scroll','early-scroll','native-curve','scroll-smoothing','smooth-page','fine-page','scroll-latch'];
export function handPose(id,i,t){
  const [,action]=stories[id][i],u=segment(t,.13,.84),x=2*u-1;
  const p={pitch:10,yaw:0,roll:0,touch:1,press:0};
  if(heldPages.includes(id)&&action!=='release'&&!(i===0&&action==='rest'))p.press=1;
  switch(action){
    case 'lift':p.touch=1-segment(t,0,.24);p.yaw=16*x;break;
    case 'rest':p.touch=0;break;
    case 'point':p.yaw=17*x;p.pitch+=8*Math.sin(u*Math.PI);break;
    case 'slow':p.yaw=10*x;break;
    case 'fast':p.yaw=42*segment(t,.25,.48)-21;break;
    case 'shake':p.yaw=3*Math.sin(43*t);p.pitch+=1.2*Math.cos(29*t);break;
    case 'reverse':p.yaw=-18*Math.cos(u*2*Math.PI);break;
    case 'roll':case 'twist':p.roll=32*x;break;
    case 'raise':p.pitch+=u*(id==='upward-aim'?95:25);break;
    case 'click':case 'double':case 'triple':
      p.press=tap(t,{click:1,double:2,triple:3}[action]);
      if(id==='hud-right-click'){p.key=p.press?'bottom-left':undefined;p.touch=p.press=0}

      break;
    case 'hold':p.press=i===0?segment(t,0,.19):1;break;
    case 'drag':p.yaw=18*x;p.press=1;break;
    case 'release':p.press=1-segment(t,0,.18);break;
    case 'scroll':p.press=1;p.pitch+=24*u;break;
    case 'flick':p.pitch+=32*segment(t,.23,.49);break;
    case 'swipe':p.yaw=22*x;break;
    case 'circle':case 'draw':p.yaw=18*Math.cos(u*6.28);p.pitch+=13*Math.sin(u*6.28);break;
    case 'nod':p.pitch+=16*Math.sin(u*6.28);break;
    default:if(corners.includes(action))p.key=action;
  }
  if(id==='app-gestures')return {...p,touch:1,press:i===3?0:1,key:'bottom-left',yaw:i===1?16*u:i===2?16*(1-u):0};
  if(id==='debug-shortcut')return {...p,touch:0,press:0,key:['rest','release'].includes(action)?undefined:'bottom-pair'};
  // The example follows a free pointer. A mouse press would cancel circling.
  if(id==='pointer-trail'&&action==='touch')return {...p,touch:segment(t,.1,.17)};
  if(id==='flow-circling'){
    if(action==='click')return {...p,touch:0,press:0,key:p.press?SENSE_CONTROL_ROLES.positions.speech:undefined};
    const {end,k}=circlingPose(action,t);
    return {...p,press:0,yaw:17*k*Math.cos(2*Math.PI*end),pitch:action==='reverse'?10:10-9*k*Math.sin(2*Math.PI*end)};
  }
  if(id==='hud-transitions'||id==='hud-backgrounds'||id==='calm-hud'){p.key='bottom-left';p.pitch=20;p.yaw=0;}
  if(id==='nearest-hud'){
    p.key='bottom-left';p.pitch=i%2?19+8*u:10+9*u;p.yaw=i%2?6*u:0;
  }
  if(id==='smooth-hud'){
    // Use the exact same hand motion before and after. Only the outline changes.
    p.key='bottom-left';p.pitch=i===0?10+17*u:27;
    p.yaw=i%2?4*Math.sin(Math.PI*u):0;
  }
  if(id==='landing-aim'){
    p.touch=1;p.yaw=[-16+23*u,7+6*u,13+2*u,15][i];
    p.pitch=10;
  }
  if(id==='held-shortcuts'){
    if(i<3)p.key='bottom-left';
    if(i===3)p.press=0;
  }
  if(offPad[id]?.includes(i)){p.touch=0;p.padFree=true}
  if(id==='elevation-gain'&&i>0)p.pitch=i===1?10+50*u:60;
  if(id==='rotation'&&i===2)p.roll=32;
  if(id==='desk-calibration'||id==='calibration-notice')p.onDesk=i?1:segment(t,.08,.39);
  if((id==='touch-centre'||id==='better-taps')&&i>0)p.touch=i===2?0:tap(t,1);
  if(id==='upward-aim'&&i>2){p.pitch=i===5?105-95*u:105;if(i===4)p.roll=32}
  if(id==='native-curve'&&action==='slow'){p.pitch+=10*u;p.yaw=0}
  if(id==='page-ramp'){p.yaw=0;p.pitch=[10,10,10+5*u,15+20*u,35-7*u,28][i]}
  if(id==='scroll-brake'||id==='relative-brake'){p.yaw=0;p.pitch=[10,10+22*segment(t,.23,.49),32-9*u,23,23-23*segment(t,.23,.49),0][i]}
  if(['circle-shot','shot-preview','shot-cursor','rainbow-shot'].includes(id)&&action==='draw')p.key='top-left';
  if(id==='scroll'&&action==='reverse'){p.pitch=37-25*u;p.press=1;p.yaw=0}
  return p;
}
export function frame(canvas,id,at){
  const ctx=canvas.getContext('2d'),i=Math.min(stories[id].length-1,Math.floor(at/beat)),t=at/beat-i;
  ctx.save();
  ctx.scale(canvas.width/960,canvas.height/480);
  ctx.fillStyle='#0b1725';ctx.fillRect(0,0,960,480);
  drawHand(ctx,handPose(id,i,t));
  ctx.translate(480,0);
  const [line,action,effect]=stories[id][i];
  drawEffect(ctx,effect,t,id,action);
  ctx.restore();
  return line;
}
const durations=id=>stories[id].length*beat;
export function poster(canvas,id){
  const i=stories[id].findIndex(([,motion])=>!['rest','point','lift'].includes(motion));
  frame(canvas,id,(Math.max(i,0)+.56)*beat);
}
const stamp=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
let player;
export function openFilm(id,name,hint,controls){
  player??=createPlayer(hint);
  player(id,name,controls);
}
function createPlayer(hint){
  const dialog=document.createElement('dialog');
  dialog.className='feature-film';dialog.setAttribute('aria-labelledby','demo-name');
  dialog.innerHTML=`<header><h2 id="demo-name"></h2><button aria-label="Close demo">×</button></header>
    <section class="illustration"><div class="demo-labels"><span>Your hand</span><span>What happens</span></div>
    <canvas width="1440" height="720" aria-hidden="true"></canvas><p></p>
    <nav aria-label="Demo steps"></nav><footer><button>Play</button><input aria-label="Demo position" type="range" min="0" step=".01"><time></time></footer></section>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s);
  const canvas=find('canvas'),close=find('header button'),play=find('footer button'),progress=find('input'),time=find('time'),caption=find('p');
  let id,duration,at=0,request=null,start=0,video=null,channel=null;
  const reduced=()=>document.documentElement?.dataset?.wandStill==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Ethan wants the full film only after opening its preview. Keep the
  // switch and title on the same dialog. No media element on the cards.
  function open(idToPlay,name,controls){
    if(!Object.hasOwn(stories,idToPlay))return;
    release();
    id=idToPlay;
    controls?.(find('header'),close);
    find('h2').textContent=name;
    if(!dialog.open)dialog.showModal();
    if(document.documentElement.dataset.localBridge==='1'&&location.protocol==='http:'&&
        (location.hostname==='127.0.0.1'||location.hostname==='localhost')){
      playVideo(name);
    }else illustrate();
  }
  function playVideo(name){
    const clip=document.createElement('video');
    const base='/api/feature-videos/'+id;
    video=clip;
    // Set a quiet starting level once. Native volume controls own subsequent changes, even on a loop.
    clip.volume=0.45;
    clip.controls=clip.loop=clip.playsInline=true;
    clip.disableRemotePlayback=clip.disablePictureInPicture=true;
    clip.preload='metadata';
    clip.setAttribute('aria-label',name);
    // A missing film or unsupported codec uses the existing illustration.
    // A stale error from an earlier opening must never replace a new film.
    clip.onerror=()=>{
      if(video!==clip||!dialog.open)return;
      release();
      illustrate();
    };
    clip.onloadedmetadata=()=>{
      if(video!==clip||!dialog.open||clip.querySelector('track'))return;
      const track=document.createElement('track');
      track.kind='captions';track.label='English';track.srclang='en';
      track.src=base+'.vtt';
      clip.append(track);
    };
    // A second Debug tab on this origin should take over the soundtrack.
    if(globalThis.BroadcastChannel){
      channel=new BroadcastChannel('wand-feature-video');
      channel.onmessage=()=>clip.pause();
    }
    clip.onplay=()=>{
      if(video!==clip||!dialog.open||document.hidden){clip.pause();return}
      channel?.postMessage('playing');
    };
    dialog.classList.add('showing-video');
    dialog.append(clip);
    clip.src=base+'.mp4';
    clip.focus();
    // Native controls stay available if the web view requires another tap.
    if(!document.hidden&&!reduced())clip.play().catch(()=>{});
  }
  function release(){
    stop();
    if(!video)return;
    const clip=video;
    video=null;
    channel?.close();channel=null;
    clip.onerror=clip.onloadedmetadata=clip.onplay=null;
    clip.pause();
    clip.replaceChildren();clip.removeAttribute('src');clip.load();clip.remove();
    dialog.classList.remove('showing-video');
  }
  function dismiss(){release();dialog.close()}
  function illustrate(){
    duration=durations(id);at=reduced() ? .55*beat : 0;
    progress.max=String(duration);
    const nav=find('nav');nav.replaceChildren();delete nav.dataset.scene;
    stories[id].forEach(([line],i)=>{
      const button=document.createElement('button');
      button.textContent=String(i+1);button.setAttribute('aria-label','Step '+(i+1)+'. '+line);
      button.onclick=()=>{stop();at=(i+.55)*beat;paint()};
      nav.append(button);
    });
    paint();play.focus();
    if(!reduced()&&!document.hidden)toggle();
  }
  function paint(){
    const line=frame(canvas,id,at);
    if(caption.textContent!==line)caption.textContent=line;
    progress.value=String(at);
    const scene=Math.min(stories[id].length-1,Math.floor(at/beat));
    if(find('nav').dataset.scene!==String(scene)){
      find('nav').dataset.scene=String(scene);
      [...find('nav').children].forEach((el,i)=>el.setAttribute('aria-current',i===scene?'step':'false'));
    }
    time.textContent=stamp(at)+' / '+stamp(duration);
    play.textContent=request!==null?'Pause':at>=duration?'Replay':'Play';
  }
  function stop(){cancelAnimationFrame(request);request=null;play.textContent=at>=duration?'Replay':'Play'}
  function tick(now){
    if(!dialog.open||document.hidden||video){stop();return}
    at=Math.max(0,(now-start)/1000)%duration;
    request=requestAnimationFrame(tick);
    paint();
  }
  function toggle(){
    if(request!==null){stop();return}
    if(at>=duration)at=0;
    start=performance.now()-at*1000;tick(performance.now());
  }
  hint(close,'Close the demo. Your settings stay the same.');
  hint(play,()=>play.textContent+' this demo.');
  hint(progress,'Drag to replay any step.');
  close.onclick=dismiss;
  dialog.onclose=()=>{if(!dialog.open)release()};
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
  });
  dialog.onkeydown=e=>{if(!video&&e.code==='Space'&&!e.target.matches('button,input')){e.preventDefault();toggle()}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){video?.pause();stop()}});
  // A user can still step through a diagram or explicitly play an example.
  document.addEventListener('wand-motion-change',()=>{
    if(reduced()){video?.pause();stop()}
  });
  play.onclick=toggle;
  progress.oninput=()=>{at=Number(progress.value);start=performance.now()-at*1000;paint()};
  return open;
}
