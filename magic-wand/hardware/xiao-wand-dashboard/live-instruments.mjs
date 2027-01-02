// Ethan asked for an explanation of what's happening as he moves.
// Pure canvas renderers. Reading, hover and pause belong to feature-visuals.
import {pointerRecipes} from './pointer-instruments.mjs';
import {INPUT_LIGHTS} from './control-roles.mjs';

const WINDOW=4000; // milliseconds across every timeline
const GAP=400;     // do not join two samples across a longer silence
const TAU=Math.PI*2;

const well='#0c141d',pane='#101c28',edge='#2b3b49';
const muted='#a5b8c9',ink='#f2f6fa',cyan='#65eaf4',gold='#ffca71',calm='#85ebcc',lavender='#c7b3ff';

// Full LED values are too dark to read on this background. Keep the hue.
function tint(rgb,white=.35){
  const top=Math.max(...rgb);
  return 'rgb('+rgb.map(n=>Math.round(n/top*255*(1-white)+255*white)).join(',')+')';
}
const colours={
  touch:tint(INPUT_LIGHTS.touch),
  tl:tint(INPUT_LIGHTS['top-left']),tr:tint(INPUT_LIGHTS['top-right']),
  bl:tint(INPUT_LIGHTS['bottom-left']),br:tint(INPUT_LIGHTS['bottom-right']),
};
const clickLight=tint(INPUT_LIGHTS.press);
// Same limits the receiver uses before gravity may correct the wrist angle:
// under 12 °/s and between 0.96 and 1.04 g. See WandGyroRotation.update.
const QUIET_SPEED=12,QUIET_FORCE=[.96,1.04];
export function quietSample(speed,force){
  return Number.isFinite(speed)&&Number.isFinite(force)
    ?speed<QUIET_SPEED&&force>=QUIET_FORCE[0]&&force<=QUIET_FORCE[1]:null;
}

// ── Readings ───────────────────────────────────────────────────────────────
const num=(row,key)=>Number.isFinite(row?.[key])?row[key]:null;
const bool=(row,key)=>typeof row?.[key]==='boolean'?row[key]:null;
function line(c,points,colour,width,alpha=1){
  if(points.length===1)return disc(c,...points[0],width*.7,colour,alpha);
  c.beginPath();
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  outlineWith(c,colour,width,alpha);
}
function outlineWith(c,colour,width,alpha){
  c.globalAlpha=alpha;c.strokeStyle=colour;c.lineWidth=width;c.stroke();c.globalAlpha=1;
}
function disc(c,x,y,r,colour,alpha=1){
  c.beginPath();c.arc(x,y,Math.max(0,r),0,TAU);
  c.globalAlpha=alpha;c.fillStyle=colour;c.fill();c.globalAlpha=1;
}
function ring(c,x,y,r,colour,width,alpha=1,from=0,to=TAU){
  c.beginPath();c.arc(x,y,Math.max(0,r),from,to);
  outlineWith(c,colour,width,alpha);
}
function box(c,x,y,w,h,r,fill,border,width=1,alpha=1){
  c.beginPath();c.roundRect(x,y,w,h,r);
  if(fill){c.globalAlpha=alpha;c.fillStyle=fill;c.fill();c.globalAlpha=1}
  if(border)outlineWith(c,border,width,1);
}
function text(v,value,x,y,size,colour=ink,align='left'){
  const {c}=v;
  c.font='600 '+size+'px ui-monospace,"SF Mono",Menlo,Consolas,monospace';
  c.textAlign=align;c.textBaseline='middle';
  c.strokeStyle=v.large?pane:well;c.lineWidth=size*.3;c.strokeText(value,x,y);
  c.fillStyle=colour;c.fillText(value,x,y);
}
const xAt=(v,p,time)=>p.x+p.w*(1-(v.now-time)/WINDOW);
// Only native intervals can answer “how often”. The two bars have one
// scale and represent the same reading before and after the real limit.
function gaps(v,r,total,limited,over,longest,limit,used){
  const row=v.last,n=num(row,total),wide=v.large;
  if(!n){
    text(v,n===0?'Move the Wand':'Waiting for readings',r.x+r.w/2,r.y+r.h/2,wide?28:12,muted,'center');return;
  }
  const ms=value=>Number(value.toFixed(2))+' ms';
  const count=row[limited],off=row.gapEnabled===false;
  const line=off?row[over]+' over the limit · 0 shortened':count.toLocaleString()+' of '+n.toLocaleString()+' shortened';
  text(v,wide?line:(off?'Off · '+row[over]+' over':count.toLocaleString()+' shortened'),r.x,r.y+(wide?30:6),wide?32:11,ink);
  const max=50,base=r.x+(wide?225:60),span=r.w-(wide?355:116);
  const mark=base+span*row[limit]/max;
  for(const [i,k,title] of [[0,longest,wide?'Biggest gap':'Gap'],[1,used,'Used']]){
    const y=r.y+(wide?125+i*99:22+i*16),h=wide?30:7;
    text(v,title,r.x,y,wide?25:10,muted);
    box(v.c,base,y-h/2,span,h,h/2,edge);
    const width=span*row[k]/max;
    if(width>0)box(v.c,base,y-h/2,width,h,Math.min(width,h)/2,i===0?lavender:cyan);
    text(v,ms(row[k]),r.x+r.w,y,wide?23:10,ink,'right');
  }
  box(v.c,mark-1,r.y+(wide?90:16),2,wide?172:29,1,gold);
  if(wide){
    text(v,'Limit '+ms(row[limit]),mark,r.y+286,21,gold,'center');
    text(v,'Since the last reconnect or change to this limit or pointer mode.',r.x,r.y+337,19,muted);
  }
}

// Ethan wants to see "what's going on in real time". Put each cause over
// its response on one clock. Never infer a click, save, page turn, window
// under the pointer, or actual page travel from input alone.
const bit=(key,label,short,colour=cyan,on='Down',off='Up')=>({key,label,short,colour,on,off});
const rate=(key,label,short,colour,unit,signed=false)=>({key,label,short,colour,unit,signed});
const button=bit('press','Mouse button','Button',gold);
const touch=bit('touch','Touch pad','Touch',colours.touch,'Touched','Off');
const speed=rate('speed','Wand speed','Wand',cyan,'°/s');
const travel=rate('travel','Pointer travel','Pointer',calm,' pt');
const vertical=rate('scrollY','Vertical target','Vertical',calm,' lines/s',true);
const sideways=rate('scrollX','Sideways target','Sideways',lavender,' lines/s',true);
const lock=bit('verticalLock','Vertical lock','Lock',gold,'Locked','Free');
const ignored=rate('ignoredSideways','Side moves blocked','Blocked',lavender,'');
const dragging=bit('drag','Drag mode','Drag',calm,'Dragging','Idle');
const follow=bit('follow','Follow mode','Follow',calm,'On','Off');
const paused=bit('paused','Wand actions','Actions',gold,'Paused','Enabled');
const hud=bit('hud','HUD','HUD',calm,'Open','Closed');
const hudKey=bit('hudKey','Main HUD key','HUD key',gold);
const appKey=bit('tr','Current app key','App key',colours.tr);
const shot=bit('screenshotKey','Top left','Top left',colours.tl);
const speech=bit('speechKey','Agent Flow key','Flow key',lavender);
const chord={...bit('chord','Mouse + Agent Flow','Shortcut',cyan),fields:['press','speechKey'],
  read:row=>row.press===false||row.speechKey===false?false:row.press===true&&row.speechKey===true?true:null};
const bottomLeft=bit('bl','Bottom left','Left',colours.bl),bottomRight=bit('br','Bottom right','Right',colours.br);

// First two rows also form the preview. Every extra report needed by a
// renderer is registered here for the accessible list of live readings.
function timeline(...parts){
  const lanes=parts.filter(part=>typeof part!=='string');
  return [[(v,r)=>historyChart(v,r,lanes),...parts.flatMap(part=>typeof part==='string'?[part]:part.fields??[part.key])]];
}
const dragTarget=timeline(button,dragging,travel,vertical,sideways);
const scrollTarget=timeline(speed,vertical,button,sideways);
const recipes={
  ...pointerRecipes({box,text,line,disc,ring,xAt,num,bool,colours,ink,muted,cyan,gold,calm,lavender,edge,GAP,WINDOW,QUIET_SPEED,QUIET_FORCE}),
  'sensor-step-limit':[[gaps,'intervals','limited','over','longest','limit','used']],
  'pointer-trail':timeline(travel,button,dragging,vertical),
  'press-point':timeline(button,travel,touch),
  'op1-aim':[[aimDistance,'shift','mean','clicks']],
  'on-pad-double':timeline(button,touch,travel),
  'pad-free-double':timeline(button,touch,travel),
  'native-triple':timeline(button,travel,touch),
  screenshot:timeline(button,touch,travel),
  'hud-right-click':timeline(hudKey,hud,appKey),
  'scroll-direction-lock':timeline(lock,ignored,vertical,sideways,button),
  'recording-eight':timeline(travel,speed,speech),
  'zone-play':timeline(button,travel,speed),
  'outer-levels':timeline(button,travel,speed),
  'flow-circling':timeline(travel,speed,speech),
  'recording-preview':timeline(speed,travel,speech),
  'bedtime-trail':timeline(speed,travel,button),
  'spell-stats':timeline(speed,travel,speech),
  'cinematic-spells':timeline(speed,travel,speech),
  'nature-trail':timeline(hud,travel,hudKey),
  'trail-transitions':timeline(speed,hud,speech),
  'landing-aim':timeline(speed,travel,touch),
  'free-aim':timeline(touch,travel,button),
  'slow-aim':timeline(touch,travel,button),
  'live-voice':timeline(speech,touch),
  'voice-notice':timeline(speech,button),
  'app-gestures':timeline(bottomLeft,button,speed),
  'debug-shortcut':timeline(bottomLeft,bottomRight,button),
  'held-shortcuts':timeline(hudKey,button,speech),
  'ink-exit':timeline(hudKey,button,touch),
  'ink-screenshot':timeline(shot,button,chord),
  'ink-reader':timeline(button,touch),
  'ink-history':timeline(button,touch),
  'move-hud':timeline(hud,button,dragging),
  'pause-hud':timeline(touch,hud,hudKey,speed),
  'switch-wands':timeline(button,touch,paused),
  'editor-history':timeline(button,sideways,vertical),
  'review-outline':timeline(touch,hud,speed),
  'pause-review':timeline(touch,hud,speed),
  'hud-transitions':timeline(hud,hudKey,speed),
  'hud-backgrounds':timeline(hud,hudKey,speed),
  'calm-hud':timeline(hud,hudKey,speed),
  'nearest-hud':timeline(hud,hudKey,speed),
  'smooth-hud':timeline(hud,hudKey,speed),
  'hud-aim':timeline(hud,speed,hudKey),
  'hud-follow-up':timeline(hud,hudKey,appKey),
  'pulse-speed':timeline(vertical,speech,button),
  'better-taps':timeline(touch,button,travel),
  'update-room':timeline(rate('reports','Reports per second','Reports',calm,'/s'),paused),
  'relative-brake':timeline(speed,vertical,bit('braking','Braking','Brake',gold,'Braking','Free'),button),
  'scroll-brake':timeline(speed,vertical,bit('braking','Braking','Brake',gold,'Braking','Free'),button),
  'direct-scroll':scrollTarget,
  'native-curve':scrollTarget,
  'smooth-page':scrollTarget,
  'page-ramp':timeline(vertical,speed,button),
  'fine-page':timeline(vertical,speed,button),
  'scroll-smoothing':scrollTarget,
  'scroll-latch':timeline(speed,vertical,button,sideways,lock),
  scroll:timeline(button,vertical,touch,speed,sideways),
  flick:timeline(rate('nod','Nod speed','Nod',cyan,'°/s'),speed),
  'quiet-hold':timeline(button,follow,speed,travel),
  drag:timeline(button,dragging,touch,travel,vertical),
  'drop-guard':timeline(touch,button,dragging,vertical,travel),
  'header-drag':dragTarget,
  'control-drag':dragTarget,
  'notification-drag':dragTarget,
  'beam-drag':dragTarget,
  'early-scroll':timeline(button,vertical,speed,sideways,'heldMs'),
  'single-resize':dragTarget,
  touch:timeline(touch,travel,speed,follow,paused),
  'touch-centre':timeline(touch,button,travel),
  'touch-light':timeline(touch,button),
  'hud-colours':timeline(hud,hudKey,appKey),
  'resume-hud':timeline(hud,hudKey,appKey,touch,travel),
  'parked-hud':timeline(touch,button,hud,hudKey,appKey,travel),
  'hud-touch':timeline(touch,hud,hudKey,appKey,speed),
  'held-hud-pointer':timeline(hud,travel,hudKey,appKey,touch,button),
  swap:timeline(bottomLeft,bottomRight,'swap'),
  guide:timeline(bit('guide','Wand Guide','Guide',calm,'Shown','Hidden'),button,touch,shot,appKey,bottomLeft,bottomRight),
  'circle-shot':timeline(shot,chord,speed,button,speech),
  'shot-preview':timeline(shot,travel,chord,button,speech),
  'shot-cursor':timeline(shot,travel,chord,button,speech),
  'rainbow-shot':timeline(shot,speed,chord,button,speech),
};

// The browser samples a speed target, not the first wheel event. Only mark
// the first observed target if this entire press is in the visible history.
export function firstScrollReading(rows){
  const last=rows.at(-1);
  if(!last?.sinceDown||!Number.isFinite(last.downTime)||last.time-last.downTime>WINDOW)return null;
  let previous;
  for(const row of rows){
    if(row.downTime!==last.downTime)continue;
    if(previous===undefined){
      if(row.time!==last.downTime)return null;
      previous=last.downTime;
    }
    if(row.time-previous>GAP)return null;
    if(row.contactOnly)continue;
    if(num(row,'scrollX')===null||num(row,'scrollY')===null)return null;
    if(row.scrollX||row.scrollY)return row;
    previous=row.time;
  }
  return null;
}

function historyChart(v,r,lanes){
  const wide=v.large,shown=wide?lanes:lanes.slice(0,2);
  const early=v.id==='early-scroll',start=early?firstScrollReading(v.rows):null;
  const height=(r.h-(wide?(early?84:40):0))/shown.length;
  const plot=wide?{x:r.x+262,w:r.w-500}:{x:r.x+55,w:r.w-131};
  if(wide){
    for(let i=0;i<=4;i++){
      const x=plot.x+i*plot.w/4;
      line(v.c,[[x,r.y+3],[x,r.y+height*shown.length-2]],edge,1.4);
      text(v,i===4?'Now':(4-i)+' s ago',x,r.y+height*shown.length+24,18,muted,'center');
    }
  }
  shown.forEach((lane,index)=>{
    const y=r.y+(index+.5)*height;
    const colour=laneColour(v,lane),numeric=lane.unit!==undefined;
    const read=lane.read??(row=>numeric?num(row,lane.key):bool(row,lane.key));
    const value=read(v.last);
    const label=laneLabel(v,lane);
    const h=Math.min(wide?60:16,height*.76);
    const size=wide?Math.min(22,395/label.length):10;
    text(v,label,r.x,y,size,muted);
    box(v.c,plot.x-3,y-h/2,plot.w+6,h,4,well,edge,1);
    if(numeric)traceRate(v,plot,y,h,lane,read,colour);
    else traceContact(v,plot,y,h,lane,read);
    const current=laneValue(v,lane,value);
    text(v,current,r.x+r.w,y,wide?Math.min(22,352/current.length):Math.min(10.5,115/current.length),
      value==null?muted:value===false?ink:colour,'right');
  });
  if(start){
    const x=xAt(v,plot,start.time);
    line(v.c,[[x,r.y+2],[x,r.y+shown.length*height-2]],gold,wide?2:1);
    if(wide){
      disc(v.c,r.x+11,r.y+r.h-14,6,gold);
      text(v,'First scroll target seen '+Math.round(start.heldMs)+' ms after the press',r.x+30,r.y+r.h-14,20,gold);
    }
  }else if(wide&&early){
    text(v,'The gold line marks the first scroll target seen during a hold.',r.x,r.y+r.h-14,20,muted);
  }
}

function laneLabel(v,lane){
  if(v.id==='swap'&&typeof v.last.swap==='boolean'){
    const left=lane===bottomLeft,job=left===v.last.swap?'Flow':'HUD';
    return v.large?lane.label+' · '+(job==='Flow'?'Agent Flow':job):(left?'L ':'R ')+job;
  }
  return v.large?lane.label:lane.short;
}
function laneColour(v,lane,row=v.last){
  if(v.id==='touch-light'&&lane===button)return row.touch==null?muted:clickLight;
  return lane.colour;
}
function laneValue(v,lane,value){
  if(value==null)return v.large?'No reading':'—';
  if(lane===button&&v.id==='early-scroll'&&value&&Number.isFinite(v.last.heldMs)){
    const duration=v.last.heldMs;
    return (v.last.sinceDown===true?'':'≥')+(duration>=1000?(duration/1000).toFixed(1)+' s':Math.round(duration)+' ms');
  }
  if(lane.unit===undefined)return value?lane.on:lane.off;
  const digits=Math.abs(value)<1?2:Math.abs(value)<100?1:0;
  const rounded=Number(value.toFixed(digits));
  return (value<0?'−':'')+(value!==0&&rounded===0?'<0.01':Math.abs(rounded))+lane.unit;
}

// Keep short taps visible at preview size. Draw only the observed interval,
// with a point at its end. Gaps and missing contact readings stay empty.
function traceContact(v,p,y,h,lane,read){
  const high=y-h*.23,low=y+h*.23,weight=v.large?3:1.5;
  let prev=null;
  for(const row of v.rows){
    const level=read(row);
    if(level==null){prev=null;continue}
    const x=xAt(v,p,row.time),end=level?high:low,colour=laneColour(v,lane,row);
    if(prev&&row.time-prev.time<=GAP){
      const start=prev.level?high:low;
      line(v.c,[[prev.x,start],[x,start]],prev.level?prev.colour:muted,weight,prev.level?1:.65);
      if(level!==prev.level)line(v.c,[[x,start],[x,end]],colour,weight);
    }
    if(!prev||level!==prev.level||row===v.last||row.time-prev.time>GAP){
      disc(v.c,x,end,v.large?4:1.7,level?colour:muted);
    }
    prev={time:row.time,level,x,colour};
  }
}

// Rate is the receiver's signed target before the app responds. A zero
// baseline makes reversals legible. Show readings even with the trial off.
function traceRate(v,p,y,h,lane,read,colour){
  const peak=v.rows.reduce((max,row)=>row.contactOnly?max:Math.max(max,Math.abs(read(row)??0)),0);
  const scale=[1,2,5,10,20,50,100,200,500,1000,2000].find(n=>n>=peak)??peak;
  const base=y+(lane.signed?0:h*.32),span=h*(lane.signed?.36:.67);
  line(v.c,[[p.x,base],[p.x+p.w,base]],edge,1.2);
  let points=[],last;
  const flush=()=>{
    if(points.length)line(v.c,points,colour,v.large?3:1.6);
    points=[];
  };
  for(const row of v.rows){
    if(row.contactOnly)continue;
    const amount=read(row);
    if(amount==null||row.time-last>GAP)flush();
    if(amount==null)continue;
    last=row.time;
    const point=[xAt(v,p,row.time),base-amount/scale*span];
    points.push(point);
    if(row===v.last)disc(v.c,...point,v.large?4:2,colour);
  }
  flush();
}

function aimDistance(v,r){
  const {large, last}=v;
  const x=r.x+(large?225:52),width=r.w-(large?465:118);
  const scale=Math.max(1,num(last,'shift')??0,num(last,'mean')??0);
  for(const [i,key,label] of [[0,'shift',large?'Last click':'Last'],[1,'mean','Average']]){
    const value=num(last,key),y=r.y+(large?88:11)+i*(large?112:23),h=large?32:7;
    text(v,label,r.x,y,large?25:10,muted);
    box(v.c,x,y-h/2,width,h,h/2,edge);
    if(value>0)box(v.c,x,y-h/2,width*value/scale,h,h/2,i===0?cyan:calm);
    text(v,value==null?'—':value.toFixed(1)+' pt',r.x+r.w,y,large?24:10,ink,'right');
  }
  if(large){
    const n=num(last,'clicks');
    text(v,n?('Aim shift over '+n+(n===1?' click':' clicks')):'Waiting for a short click',r.x,r.y+312,22,muted);
  }
}
const recipeOf=id=>Object.hasOwn(recipes,id)?recipes[id]:[];
function part(v,r,[draw,...fields]){
  v.c.save();draw(v,r,...fields);v.c.restore();
}
function card(v,[entry]){
  box(v.c,.5,.5,191,55,8,well,edge,1);
  part(v,{x:6,y:5,w:180,h:46},entry);
}
function expanded(v,[entry]){
  framed(v,{x:12,y:12,w:1096,h:396},entry);
}
function framed(v,r,entry){
  const {c}=v;
  box(c,r.x,r.y,r.w,r.h,16,pane,edge,1.5);
  c.save();c.beginPath();c.roundRect(r.x,r.y,r.w,r.h,16);c.clip();
  part(v,{x:r.x+18,y:r.y+14,w:r.w-36,h:r.h-28},entry);
  c.restore();
}
/** Ordered sample fields used by this feature's picture. */
export function channels(id){
  return [...new Set(recipeOf(id).flatMap(([,...fields])=>fields))];
}

/** Draw one still picture from chronological samples. No clock or state. */
export function drawInstrument(canvas,id,history,{large=false,reduced=false}={}){
  const c=canvas.getContext('2d'),recipe=recipeOf(id);
  if(!c)return;
  const [w,h]=large?[1120,420]:[192,56];
  const samples=(history??[]).filter(row=>Number.isFinite(row?.time)),now=samples.at(-1)?.time??0;
  const rows=samples.filter(row=>now-row.time<=WINDOW);
  const v={id,c,rows,now,last:rows.at(-1)??{},large,reduced,k:large?2.2:1};
  c.save();
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  c.clearRect(0,0,w,h);
  c.lineCap=c.lineJoin='round';
  if(recipe.length)(large?expanded:card)(v,recipe);
  c.restore();
}
