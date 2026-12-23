const offPad={'pad-free-double':[0,1,2],'touch-light':[2,3],scroll:[1,2,3,4,5],touch:[4]};
// Ethan wants a small demonstration on each main flag and each active option
// in More. One seekable player, with no timers or animation on the cards.
import {drawHand} from './film-hand.mjs';
import {drawEffect} from './film-effects.mjs';
import {stories} from './film-stories.mjs';

const beat=8;
const phase=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const segment=(t,start,end)=>phase((t-start)/(end-start));
const tap=(t,n)=>{const u=(t-.17)*2;return u<0||u>=1?0:Math.min(1,Math.sin((u*n%1)*Math.PI)*2)};
const corners=['top-right','top-left','bottom-left','bottom-right'];
const heldPages=['early-scroll','native-curve','scroll-smoothing','smooth-page','fine-page','scroll-latch'];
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
    case 'raise':p.pitch+=u*(id==='upward-aim'?74:25);break;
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
  if(offPad[id]?.includes(i)){p.touch=0;p.padFree=true}
  if(id==='elevation-gain'&&i>0)p.pitch=i===1?10+50*u:60;
  if(id==='rotation'&&i===2)p.roll=32;
  if(id==='desk-calibration')p.onDesk=i?1:segment(t,.08,.39);
  if(id==='touch-centre'&&i>0)p.touch=i===2?0:tap(t,1);
  if(id==='upward-aim'&&i>2){p.pitch=i===5?84-74*u:84;if(i===4)p.roll=32}
  if(id==='native-curve'&&action==='slow'){p.pitch+=10*u;p.yaw=0}
  if(['circle-shot','shot-cursor','rainbow-shot'].includes(id)&&action==='draw')p.key='top-left';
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
    <div class="demo-labels"><span>Your hand</span><span>What happens</span></div>
    <canvas width="1440" height="720" aria-hidden="true"></canvas><p></p>
    <nav aria-label="Demo steps"></nav><footer><button>Play</button><input aria-label="Demo position" type="range" min="0" step=".01"><time></time></footer>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s);
  const canvas=find('canvas'),close=find('header button'),play=find('footer button'),progress=find('input'),time=find('time'),caption=find('p');
  let id,duration,at=0,request=null,start=0;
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
    if(!dialog.open||document.hidden){stop();return}
    at=Math.min(duration,Math.max(0,(now-start)/1000));
    if(at>=duration)stop();else request=requestAnimationFrame(tick);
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
  close.onclick=()=>dialog.close();
  dialog.onclose=stop;
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  dialog.onkeydown=e=>{if(e.code==='Space'&&!e.target.matches('button,input')){e.preventDefault();toggle()}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  play.onclick=toggle;
  progress.oninput=()=>{at=Number(progress.value);start=performance.now()-at*1000;paint()};
  return (key,name,controls)=>{
    stop();id=key;duration=durations(id);at=0;
    controls?.(find('header'),close);
    find('h2').textContent=name;progress.max=String(duration);
    const nav=find('nav');nav.replaceChildren();delete nav.dataset.scene;
    stories[id].forEach(([line],i)=>{
      const button=document.createElement('button');
      button.textContent=String(i+1);button.setAttribute('aria-label','Step '+(i+1)+'. '+line);
      button.onclick=()=>{stop();at=(i+.55)*beat;paint()};
      // The caption already explains the selected step. Keep the accessible name.
      nav.append(button);
    });
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)at=.55*beat;
    paint();dialog.showModal();play.focus();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)toggle();
  };
}
