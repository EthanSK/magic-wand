// Ethan wants "a visual, simple intuitive understanding of each feature flag"
// from the inputs it is based on, with "little signals and flashes" and a
// library of components for the different kinds of input.
//
// Every mark comes from the samples passed in. A missing reading breaks a line
// or becomes a dashed outline, never a zero or a released button. Nothing here
// shows whether a feature is on, what the pointer did or how late it was.
// There are no words in the drawings, only numbers and units. — Claude Opus 5.6
import {INPUT_LIGHTS} from './control-roles.mjs';

const WINDOW=4000; // milliseconds across every timeline
const GAP=400;     // do not join two samples across a longer silence
const FLASH=650;
const TAU=Math.PI*2;

const well='#0c141d',pane='#101c28',edge='#2b3b49',slate='#1b2b3a',dim='#3b5063',off='#7893a9';
const muted='#a5b8c9',ink='#f2f6fa',cyan='#65eaf4',gold='#ffca71',calm='#85ebcc',lavender='#c7b3ff';

// Full LED values are too dark to read on this background. Keep the hue.
function tint(rgb,white=.35){
  const top=Math.max(...rgb);
  return 'rgb('+rgb.map(n=>Math.round(n/top*255*(1-white)+255*white)).join(',')+')';
}
// The axis colours match the existing gyro and acceleration charts.
const colours={
  gx:'#ef9296',gy:'#9bd7b8',gz:'#8bbdf1',ax:'#ef9296',ay:'#9bd7b8',az:'#8bbdf1',
  speed:cyan,gravity:lavender,quiet:calm,shift:gold,zero:lavender,
  touch:tint(INPUT_LIGHTS.touch),press:gold,
  tl:tint(INPUT_LIGHTS['top-left']),tr:tint(INPUT_LIGHTS['top-right']),
  bl:tint(INPUT_LIGHTS['bottom-left']),br:tint(INPUT_LIGHTS['bottom-right']),
  sensor:'#8bbdf1',reports:cyan,pointer:gold,
};
const violet=tint(INPUT_LIGHTS.press),bothLights=tint(INPUT_LIGHTS.touchAndPress,.2);
const axisColours=[colours.gx,colours.gy,colours.gz];

const RATE=' °/s',FORCE=' g',HERTZ=' Hz',COUNT='/s';
const units={gx:RATE,gy:RATE,gz:RATE,speed:RATE,zero:RATE,ax:FORCE,ay:FORCE,az:FORCE,gravity:FORCE,sensor:HERTZ,reports:COUNT,pointer:COUNT};
// Fixed steps stop a scale from drifting with every sample.
const counts=[60,120,250,500,1000,2000];
const spans={[RATE]:[20,50,100,200,500,1000,2000],[FORCE]:[1.25,2,4,8],[HERTZ]:counts,[COUNT]:counts};
const fineRates=[5,10,20,50,100,200,500,1000,2000];
const offsetRates=[.5,1,2,5,10];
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
// Three numbers from separate axes, or the saved offset array.
function triple(row,keys){
  const values=keys.length===1?row?.[keys[0]]:keys.map(key=>num(row,key));
  return Array.isArray(values)&&values.length===3&&values.every(Number.isFinite)?values:null;
}
const reach=(v,read)=>v.rows.reduce((top,row)=>Math.max(top,Math.abs(read(row)??0)),0);
const stepFor=(top,steps)=>steps.find(n=>n>=top)??top;
const limitOf=(v,keys,steps=spans[units[keys[0]]])=>stepFor(Math.max(...keys.map(key=>reach(v,row=>num(row,key)))),steps);
const vectorLimit=(v,keys,steps)=>stepFor(reach(v,row=>{const xyz=triple(row,keys);return xyz&&Math.hypot(...xyz)}),steps);

// A level lasts until the next sample. Unknown time stays a separate run.
function levels(v,key){
  const out=[];
  v.rows.forEach((row,i)=>{
    const state=bool(row,key),before=v.rows[i-1],joined=!!before&&row.time-before.time<=GAP;
    const run=out.at(-1);
    if(joined)run.to=row.time;
    if(!joined||run.state!==state)out.push({state,from:row.time,to:row.time,joined,known:joined&&bool(before,key)!==null});
  });
  return out;
}
// The latest change we actually saw. Coming back from unknown is not one.
function switched(v,key){
  const run=levels(v,key).at(-1);
  return run?.known&&run.state!==null?{age:v.now-run.from}:null;
}
function revised(v,read){
  for(let i=v.rows.length-1;i>0;i--){
    const now=read(v.rows[i]),before=read(v.rows[i-1]);
    if(now===null||before===null)return null;
    if(now!==before)return {age:v.now-v.rows[i].time};
  }
  return null;
}
// Continuous stretches of one number, split where `state` changes.
function runs(v,key,state){
  const out=[];
  let run=null,before=null;
  for(const row of v.rows){
    if(num(row,key)===null){run=before=null;continue}
    if(before&&row.time-before.time>GAP)run=null;
    const now=state(row);
    if(!run||run.state!==now){
      run={state:now,rows:run?[before]:[]};
      out.push(run);
    }
    run.rows.push(row);
    before=row;
  }
  return out;
}

// ── Numbers ────────────────────────────────────────────────────────────────
function format(n,unit='',digits=Math.abs(n)<10?1:0){
  if(n===null)return '—';
  const size=Math.abs(n).toFixed(digits);
  return (n<0&&Number(size)?'−':'')+size+unit;
}
const plain=(n,unit)=>(n<0?'−':'')+Number(Math.abs(n).toFixed(2))+unit;
const digitsOf=key=>units[key]===FORCE?2:[HERTZ,COUNT].includes(units[key])?0:key==='zero'?3:undefined;
const reading=(v,key)=>format(num(v.last,key),units[key],digitsOf(key));

// ── Drawing ────────────────────────────────────────────────────────────────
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
function dashed(v,draw){
  v.c.setLineDash([2*v.k,3*v.k]);draw();v.c.setLineDash([]);
}
function text(v,value,x,y,size,colour=ink,align='left'){
  const {c}=v;
  c.font='600 '+size+'px ui-monospace,"SF Mono",Menlo,Consolas,monospace';
  c.textAlign=align;c.textBaseline='middle';
  c.strokeStyle=v.large?pane:well;c.lineWidth=size*.3;c.strokeText(value,x,y);
  c.fillStyle=colour;c.fillText(value,x,y);
}
function arrow(c,[x,y],angle,size,colour){
  c.beginPath();c.moveTo(x,y);
  for(const turn of [2.6,-2.6])c.lineTo(x+size*Math.cos(angle+turn),y+size*Math.sin(angle+turn));
  c.closePath();c.fillStyle=colour;c.fill();
}
// One ripple for a real change. Its age comes from the samples, so a paused or
// repeated drawing looks the same. Reduced motion gets a still outline.
function flash(v,x,y,r,colour,change){
  if(!change||change.age>FLASH)return;
  const p=change.age/FLASH,room=Math.min(r*.7,v.large?46:9);
  if(v.reduced)ring(v.c,x,y,r+room*.4,colour,1.3*v.k,.8);
  else ring(v.c,x,y,r+room*p,colour,(2-p)*v.k,1-p);
}
const circle=(v,r)=>({x:r.x+r.w/2,y:r.y+r.h/2,R:Math.min(r.w,r.h)/2-(v.large?6:1)});

// ── Shared timeline ────────────────────────────────────────────────────────
// Large plots keep room for a heading number, a scale and the seconds below.
const plot=(v,r)=>v.large?{x:r.x+76,y:r.y+40,w:r.w-84,h:r.h-66}:{x:r.x,y:r.y+3,w:r.w-3,h:r.h-5};
const xAt=(v,p,time)=>p.x+p.w*(1-(v.now-time)/WINDOW);
function seconds(v,p){
  if(!v.large)return;
  for(let s=0;s<=4;s++){
    const x=p.x+p.w*(1-s/4);
    line(v.c,[[x,p.y],[x,p.y+p.h]],edge,1,.7);
    text(v,s?'−'+s+' s':'0 s',x,p.y+p.h+15,14,muted,s===0?'right':s===4?'left':'center');
  }
}
function grid(v,p,limit,signed,unit){
  seconds(v,p);
  for(const n of signed?[1,0,-1]:[1,.5,0]){
    const y=p.y+p.h*(signed?(1-n)/2:1-n);
    if(v.large||n===0)line(v.c,[[p.x,y],[p.x+p.w,y]],n===0?dim:edge,1);
    if(v.large)text(v,plain(n*limit,n?unit:''),p.x-10,y,14,muted,'right');
  }
}
// Current values, coloured like their traces. Returns the space left over.
function readout(v,r,keys){
  if(!v.large)return r;
  const side=r.w>r.h*1.5,step=side?Math.min(34,r.h/keys.length):r.w/keys.length;
  keys.forEach((key,i)=>{
    const [x,y]=side?[r.x,r.y+r.h/2+(i-(keys.length-1)/2)*step]:[r.x+i*step,r.y+12];
    text(v,reading(v,key),x,y,18,colours[key]);
  });
  return side?{...r,x:r.x+108,w:r.w-108}:{...r,y:r.y+32,h:r.h-32};
}

// ── Motion over time ───────────────────────────────────────────────────────
// Speed as a filled hill. With a gate, the hill lights up only while that
// contact is down, so hand movement and the button read as one picture.
function area(v,r,key,gate,rainbow=false){
  const {c,k}=v,p=plot(v,r),limit=limitOf(v,[key]),floor=p.y+p.h;
  const at=row=>[xAt(v,p,row.time),p.y+p.h*(1-num(row,key)/limit)];
  let bright=colours[gate??key];
  if(rainbow){
    bright=c.createLinearGradient(p.x,0,p.x+p.w,0);
    for(let i=0;i<=6;i++)bright.addColorStop(i/6,'hsl('+i*50+',90%,70%)');
  }
  grid(v,p,limit,false,units[key]);
  for(const run of runs(v,key,row=>gate?bool(row,gate):true)){
    const points=run.rows.map(at),on=run.state===true,colour=on?bright:off;
    if(run.state!==null&&points.length>1){
      c.beginPath();c.moveTo(points[0][0],floor);
      for(const q of points)c.lineTo(...q);
      c.lineTo(points.at(-1)[0],floor);c.closePath();
      c.globalAlpha=on?.3:.09;c.fillStyle=colour;c.fill();c.globalAlpha=1;
    }
    const stroke=()=>line(c,points,colour,(on?1.9:1.2)*k);
    if(run.state===null)dashed(v,stroke);else stroke();
  }
  if(gate)for(const run of levels(v,gate)){
    if(!run.known||run.state===null)continue;
    const x=xAt(v,p,run.from);
    line(c,[[x,p.y],[x,floor]],colours[gate],k,run.state?.75:.35);
  }
  const now=num(v.last,key);
  if(v.large){
    // The highest reading still on the timeline.
    const top=v.rows.reduce((best,row)=>num(row,key)!==null&&(!best||num(row,key)>num(best,key))?row:best,null);
    if(top&&top!==v.last){
      const [x,y]=at(top),left=x>p.x+p.w/2;
      ring(c,x,y,6,ink,2);
      text(v,format(num(top,key),units[key]),x+(left?-14:14),Math.max(p.y+9,y),16,muted,left?'right':'left');
    }
  }
  if(now!==null)disc(c,...at(v.last),2.4*k,ink);
  if(v.large){
    text(v,reading(v,key),r.x,r.y+14,26);
    if(gate)glyph(v,gate,r.x+r.w-22,r.y+15,13,bool(v.last,gate));
  }else text(v,reading(v,key),r.x+1,r.y+6,r.h<20?10:11);
}
const ribbon=(v,r,key,gate)=>area(v,r,key,gate,true);

// Several channels on one scale: axis rates, axis force or reports a second.
function trace(v,r,...keys){
  const {c,k}=v,p=plot(v,r),signed=/^[ga][xyz]$/.test(keys[0]),limit=limitOf(v,keys);
  const y=n=>p.y+p.h*(signed?(1-n/limit)/2:1-n/limit);
  grid(v,p,limit,signed,units[keys[0]]);
  for(const key of keys){
    for(const run of runs(v,key,()=>true))line(c,run.rows.map(row=>[xAt(v,p,row.time),y(num(row,key))]),colours[key],1.6*k);
    const now=num(v.last,key);
    if(now!==null)disc(c,p.x+p.w,y(now),2.2*k,colours[key]);
  }
  if(v.large)keys.forEach((key,i)=>text(v,reading(v,key),r.x+i*Math.min(130,r.w/keys.length),r.y+14,20,colours[key]));
  else if(!signed)keys.forEach((key,i)=>text(v,reading(v,key),r.x+1+i*52,r.y+6,r.h<20?10:11,colours[key]));
}

// One band per axis. Fills rise and fall from each zero line, so a reversal is
// obvious even when the movement is small.
function strips(v,r,...keys){
  const {c,k}=v,limit=limitOf(v,keys,fineRates),p=plot(v,r);
  if(v.large){p.y=r.y+22;p.h=r.h-48;p.x+=30;p.w-=30}
  const band=p.h/keys.length;
  seconds(v,p);
  keys.forEach((key,i)=>{
    const middle=p.y+band*(i+.5),y=n=>middle-n/limit*band*.47;
    line(c,[[p.x,middle],[p.x+p.w,middle]],dim,1);
    for(const run of runs(v,key,()=>true)){
      const points=run.rows.map(row=>[xAt(v,p,row.time),y(num(row,key))]);
      if(points.length>1){
        c.beginPath();c.moveTo(points[0][0],middle);
        for(const q of points)c.lineTo(...q);
        c.lineTo(points.at(-1)[0],middle);c.closePath();
        c.globalAlpha=.38;c.fillStyle=colours[key];c.fill();c.globalAlpha=1;
      }
      line(c,points,colours[key],1.3*k);
    }
    if(v.large)text(v,reading(v,key),p.x-12,middle,18,colours[key],'right');
  });
  if(v.large)text(v,'±'+plain(limit,RATE),p.x+p.w,r.y+8,14,muted,'right');
}

// ── Direction and tilt ─────────────────────────────────────────────────────
// Board axes in the same view as the page's gyro offset arrow: X down-right,
// Y down-left and Z up. These are sensor axes, not named hand movements.
const directions=[[Math.SQRT1_2,1/Math.sqrt(6)],[-Math.SQRT1_2,1/Math.sqrt(6)],[0,-2/Math.sqrt(6)]];
const project=xyz=>[0,1].map(i=>xyz.reduce((sum,n,axis)=>sum+n*directions[axis][i],0));
function tripod(v,x,y,R){
  directions.forEach(([a,b],i)=>{
    line(v.c,[[x,y],[x-a*R,y-b*R]],axisColours[i],v.k,.2);
    line(v.c,[[x,y],[x+a*R,y+b*R]],axisColours[i],1.3*v.k,.7);
  });
}
function needle(v,x,y,scale,read,colour){
  const {c,k}=v,at=xyz=>{const [a,b]=project(xyz);return [x+a*scale,y+b*scale]};
  let before=null;
  if(!v.reduced)for(const row of v.rows){
    const xyz=read(row),now=xyz&&{time:row.time,tip:at(xyz)};
    if(now&&before&&now.time-before.time<=GAP)line(c,[before.tip,now.tip],colour,1.3*k,.65*(1-(v.now-row.time)/WINDOW));
    before=now;
  }
  const xyz=read(v.last);
  if(!xyz){dashed(v,()=>ring(c,x,y,4*k,off,k));return}
  const tip=at(xyz),length=Math.hypot(tip[0]-x,tip[1]-y);
  line(c,[[x,y],tip],colour,2*k);
  if(length>5*k)arrow(c,tip,Math.atan2(tip[1]-y,tip[0]-x),5.5*k,colour);
  disc(c,x,y,1.7*k,ink);
}
function scope(v,r,...keys){
  const {x,y,R}=circle(v,readout(v,r,keys)),limit=vectorLimit(v,keys,fineRates);
  for(const part of [1,.5])ring(v.c,x,y,R*part,part===1?dim:edge,v.k*.8);
  tripod(v,x,y,R);
  needle(v,x,y,R/limit,row=>triple(row,keys),cyan);
  if(v.large)text(v,plain(limit,RATE),x,y-R+14,14,muted,'center');
}
function offset(v,r,key){
  const {x,y,R}=circle(v,r),read=row=>triple(row,[key]),limit=vectorLimit(v,[key],offsetRates);
  for(const part of [1,.5])ring(v.c,x,y,R*part,part===1?dim:edge,v.k*.8);
  tripod(v,x,y,R);
  needle(v,x,y,R/limit,read,lavender);
  flash(v,x,y,R*.75,lavender,revised(v,row=>read(row)?.join()??null));
  if(v.large)text(v,plain(limit,RATE),x,y-R+16,15,muted,'center');
}
// Measured force on a one-g sphere. A still sensor points at the surface. A
// shove pulls the arrow off it.
function ball(v,r,...keys){
  const {c,k}=v,{x,y,R:room}=circle(v,readout(v,r,keys)),R=room*.82;
  const shade=c.createRadialGradient(x-R*.3,y-R*.4,R*.1,x,y,R);
  shade.addColorStop(0,'#25394b');shade.addColorStop(1,'#111d29');
  disc(c,x,y,R,shade);
  directions.forEach(([a,b])=>{
    c.beginPath();c.ellipse(x,y,R/Math.sqrt(3),R,Math.atan2(b,a),0,TAU);
    outlineWith(c,dim,.8*k,.75);
  });
  ring(c,x,y,R,off,k,.8);
  tripod(v,x,y,R);
  needle(v,x,y,R,row=>{
    const xyz=triple(row,keys),size=xyz&&Math.hypot(...xyz);
    return xyz&&(size>1.2?xyz.map(n=>n*1.2/size):xyz);
  },lavender);
}
// Each axis against the horizon. As one stands upright, the other two flatten.
// Pale sticks mean the reading includes more than gravity.
function tilt(v,r,...keys){
  const {c,k}=v,xyz=triple(v.last,keys),size=xyz?Math.hypot(...xyz):0,w=r.w/keys.length;
  const steady=size>=QUIET_FORCE[0]&&size<=QUIET_FORCE[1];
  keys.forEach((key,i)=>{
    const x=r.x+w*(i+.5),y=v.large?r.y+r.h*.42:r.y+16,L=v.large?Math.min(w*.32,r.h*.4):14;
    line(c,[[x-L*1.25,y],[x+L*1.25,y]],dim,k);
    if(size){
      const angle=Math.asin(Math.max(-1,Math.min(1,xyz[i]/size))),a=L*Math.cos(angle),b=-L*Math.sin(angle);
      ring(c,x,y,L*.55,colours[key],k,steady?.55:.2,Math.min(0,-angle),Math.max(0,-angle));
      line(c,[[x-a,y-b],[x+a,y+b]],colours[key],2.4*k,steady?1:.4);
      disc(c,x+a,y+b,3*k,colours[key],steady?1:.4);
      text(v,format(angle*180/Math.PI,'°',0),x,r.y+r.h-(v.large?18:6),v.large?26:11,steady?ink:off,'center');
    }else{
      dashed(v,()=>ring(c,x,y,L*.55,off,k));
      text(v,'—',x,r.y+r.h-(v.large?18:6),v.large?26:11,off,'center');
    }
  });
}

// ── Gauges ─────────────────────────────────────────────────────────────────
// Three turning rates. Twelve o'clock is zero and each arc grows either way.
function dials(v,r,...keys){
  const {c,k}=v,{x,y,R}=circle(v,readout(v,r,keys)),limit=limitOf(v,keys),half=TAU*.42,top=-Math.PI/2;
  keys.forEach((key,i)=>{
    const radius=R*(.9-i*.27),width=R*.15,n=num(v.last,key);
    const track=()=>ring(c,x,y,radius,slate,width,1,top-half,top+half);
    if(n===null){dashed(v,()=>ring(c,x,y,radius,dim,k,1,top-half,top+half));return}
    track();
    const turn=n/limit*half;
    ring(c,x,y,radius,colours[key],width,.95,top+Math.min(0,turn),top+Math.max(0,turn));
    disc(c,x+radius*Math.cos(top+turn),y+radius*Math.sin(top+turn),width*.28,well);
  });
  line(c,[[x,y-R*.98],[x,y-R*.27]],ink,.7*k,.45);
  if(v.large&&R>70)text(v,'±'+plain(limit,RATE),x,y+R*.93,15,muted,'center');
}
// Slow aiming and a fast flick both need to be readable, so this scale is
// logarithmic. The gold tick is the fastest reading still on the timeline.
function meter(v,r,key){
  const {c,k}=v,{x,y,R}=circle(v,r),n=num(v.last,key),width=R*.16,radius=R*.88;
  const angle=value=>Math.PI*5/6+Math.PI*4/3*Math.min(1,Math.log10(Math.max(1,value))/Math.log10(500));
  const spoke=(value,from,to,colour,w)=>{const a=angle(value);line(c,[from,to].map(q=>[x+R*q*Math.cos(a),y+R*q*Math.sin(a)]),colour,w)};
  if(n===null)dashed(v,()=>ring(c,x,y,radius,dim,k,1,angle(1),angle(500)));
  else{
    ring(c,x,y,radius,slate,width,1,angle(1),angle(500));
    if(n>1)ring(c,x,y,radius,colours[key],width,1,angle(1),angle(n));
    disc(c,x+radius*Math.cos(angle(n)),y+radius*Math.sin(angle(n)),width*.42,ink);
  }
  const top=reach(v,row=>num(row,key));
  if(top>1)spoke(top,.76,1,gold,1.6*k);
  if(v.large){
    for(const mark of [1,10,100,500]){
      spoke(mark,.7,.76,muted,2);
      const a=angle(mark);
      if(R>70)text(v,String(mark),x+R*.58*Math.cos(a),y+R*.58*Math.sin(a),15,muted,'center');
    }
    text(v,format(n),x,y,R>70?48:22,ink,'center');
    text(v,RATE.trim(),x,y+R*(R>70?.32:.5),R>70?20:14,muted,'center');
  }else text(v,format(n),x,y+1,12,ink,'center');
}
// "What does it mean by quiet readings?" Both conditions at once: slow enough
// from left to right, close enough to 1 g from top to bottom. Each dot is green
// inside the box. Use the same sample for the dot, the box and the number.
function gate(v,r,speed,force,quiet){
  const {c,k}=v,right=30,low=.9,high=1.1;
  const p=v.large?{x:r.x+76,y:r.y+34,w:r.w-92,h:r.h-62}:{x:r.x+2,y:r.y+2,w:r.w-6,h:r.h-4};
  const x=n=>p.x+p.w*Math.max(0,Math.min(1,n/right)),y=n=>p.y+p.h*(1-Math.max(0,Math.min(1,(n-low)/(high-low))));
  const state=bool(v.last,quiet),read=row=>num(row,speed)===null||num(row,force)===null?null:[num(row,speed),num(row,force)];
  const top=y(QUIET_FORCE[1]),bottom=y(QUIET_FORCE[0]);
  const inside=([turning,weight])=>quietSample(turning,weight);
  line(c,[[p.x,y(1)],[p.x+p.w,y(1)]],edge,1);
  box(c,p.x,top,x(QUIET_SPEED)-p.x,bottom-top,3*k,calm,null,0,state===true?.3:.1);
  box(c,p.x,top,x(QUIET_SPEED)-p.x,bottom-top,3*k,null,calm,1.2*k);
  for(const row of v.rows){
    const pair=read(row);
    if(!pair||row===v.last||v.reduced)continue;
    disc(c,x(pair[0]),y(pair[1]),1.2*k,inside(pair)?calm:off,.6*(1-(v.now-row.time)/WINDOW));
  }
  const pair=read(v.last);
  if(pair){
    // A hollow dot at the border is beyond this view.
    const beyond=pair[0]>right||pair[1]<low||pair[1]>high,colour=inside(pair)?calm:ink;
    if(beyond)ring(c,x(pair[0]),y(pair[1]),3*k,colour,1.4*k);
    else disc(c,x(pair[0]),y(pair[1]),3.2*k,colour);
  }
  if(!v.large){text(v,reading(v,speed),r.x+r.w,r.y+6,11,ink,'right');return}
  text(v,reading(v,speed),r.x,r.y+12,22,colours[speed]);
  text(v,reading(v,force),r.x+r.w,r.y+12,22,colours[force],'right');
  for(const n of [0,QUIET_SPEED,right])text(v,plain(n,n?RATE:''),x(n),p.y+p.h+15,14,muted,n===right?'right':'center');
  for(const n of QUIET_FORCE)text(v,n.toFixed(2)+FORCE,p.x-10,y(n),14,muted,'right');
}
// Centre-zero bars, one per axis. Also shows the three saved gyro offsets.
function bars(v,r,...keys){
  const {c,k}=v,saved=keys[0]==='zero',xyz=saved?triple(v.last,keys):keys.map(key=>num(v.last,key));
  const limit=saved?stepFor(reach(v,row=>{const all=triple(row,keys);return all&&Math.max(...all.map(Math.abs))}),offsetRates):limitOf(v,keys);
  const gutter=v.large?150:saved?66:48,h=(r.h-(v.large?26:0))/3,w=r.w-gutter,middle=r.x+w/2,thick=v.large?Math.min(24,h*.4):5;
  for(let i=0;i<3;i++){
    const y=r.y+h*(i+.5),n=xyz?.[i]??null;
    if(n===null)dashed(v,()=>line(c,[[r.x,y],[r.x+w,y]],dim,k));
    else{
      box(c,r.x,y-thick/2,w,thick,thick/2,slate);
      const x=middle+n/limit*w/2;
      box(c,Math.min(middle,x),y-thick/2,Math.max(1,Math.abs(x-middle)),thick,Math.min(thick/2,Math.abs(x-middle)/2),axisColours[i]);
    }
    text(v,format(n,units[keys[0]],saved?3:2),r.x+r.w,y,v.large?22:10,n===null?off:axisColours[i],'right');
  }
  line(c,[[middle,r.y+h*.14],[middle,r.y+h*2.86]],ink,.8*k,.5);
  if(v.large)[-1,0,1].forEach(side=>text(v,plain(side*limit,side?units[keys[0]]:''),middle+side*w/2,r.y+r.h-9,14,muted,side<0?'left':side?'right':'center'));
}
// Counts per second along the route from sensor to pointer. Bar length is the
// count, not a delay or a loss.
function flow(v,r,...keys){
  const {c,k}=v,limit=limitOf(v,keys),h=r.h/keys.length,s=v.large?Math.min(18,h*.24):5.5;
  const left=r.x+s*2+(v.large?26:7),gutter=v.large?140:48,w=r.x+r.w-gutter-left,thick=v.large?Math.min(34,h*.4):7;
  keys.forEach((key,i)=>{
    const y=r.y+h*(i+.5),n=num(v.last,key);
    glyph(v,key,r.x+s+1,y,s,n===null?null:true);
    if(n===null)dashed(v,()=>line(c,[[left,y],[left+w,y]],dim,k));
    else{
      box(c,left,y-thick/2,w,thick,thick/2,slate);
      if(n>0)box(c,left,y-thick/2,Math.max(thick,w*n/limit),thick,thick/2,colours[key]);
    }
    text(v,reading(v,key),r.x+r.w,y,v.large?28:11,n===null?off:colours[key],'right');
  });
}
// How far the last click landed from the aim point. We only have a distance, so
// it is a whole ring. A dot would invent a direction.
function target(v,r,key){
  const {c,k}=v,{x,y,R}=circle(v,r),n=num(v.last,key),limit=stepFor(reach(v,row=>num(row,key)),[5,10,20,50,100,200]);
  for(const part of [1,.6,.2])ring(c,x,y,R*part,part===1?dim:edge,k);
  for(const [a,b] of [[1,0],[0,1]])for(const side of [-1,1])line(c,[[x+a*side*R*.86,y+b*side*R*.86],[x+a*side*R,y+b*side*R]],off,k);
  disc(c,x,y,2*k,cyan);
  if(n!==null){
    const radius=Math.max(2.5*k,Math.abs(n)/limit*R);
    disc(c,x,y,radius,colours[key],.14);
    ring(c,x,y,radius,colours[key],2*k);
    flash(v,x,y,radius,colours[key],revised(v,row=>num(row,key)));
  }
  if(v.large)for(const part of [.2,.6,1])text(v,plain(part*limit,''),x+R*part*.707,y-R*part*.707,14,muted,'center');
  text(v,format(n,' pt',1),x,y+R*(v.large?.8:.72),v.large?30:10,ink,'center');
}

// ── Buttons and touch ──────────────────────────────────────────────────────
// Small pictures identify a row without putting words in the drawing.
const corners={tl:[-1,-1],tr:[1,-1],bl:[-1,1],br:[1,1]};
function glyph(v,key,x,y,s,state){
  const {c}=v,colour=state===true?colours[key]:state===false?off:dim,w=Math.max(1,s*.22);
  if(corners[key]){
    for(const [name,[a,b]] of Object.entries(corners))disc(c,x+a*s*.55,y+b*s*.55,s*(name===key?.45:.22),name===key?colour:dim);
    return;
  }
  if(state===null)c.setLineDash([s*.35,s*.5]);
  switch(key){
    case 'touch':
      ring(c,x,y,s*.9,colour,w);
      if(state)disc(c,x,y,s*.5,colour);else ring(c,x,y,s*.35,colour,w);
      break;
    case 'press':
      line(c,[[x,y-s*.9],[x,y+s*.3]],colour,w);
      line(c,[[x-s*.45,y-s*.15],[x,y+s*.3],[x+s*.45,y-s*.15]],colour,w);
      line(c,[[x-s*.85,y+s*.85],[x+s*.85,y+s*.85]],colour,w);
      break;
    case 'quiet':
      box(c,x-s,y-s*.48,s*2,s*.96,s*.48,null,colour,w);
      disc(c,x,y,s*.25,colour);
      break;
    case 'sensor':
      box(c,x-s*.55,y-s*.55,s*1.1,s*1.1,s*.2,null,colour,w);
      for(const side of [-1,1])for(const q of [-.28,.28]){
        line(c,[[x+side*s*.55,y+q*s],[x+side*s*.95,y+q*s]],colour,w);
        line(c,[[x+q*s,y+side*s*.55],[x+q*s,y+side*s*.95]],colour,w);
      }
      break;
    case 'reports':
      disc(c,x-s*.6,y,s*.22,colour);
      for(const radius of [.75,1.35])ring(c,x-s*.6,y,s*radius,colour,w,1,-.8,.8);
      break;
    case 'pointer':
      c.beginPath();
      [[-.45,-.9],[-.45,.65],[-.08,.32],[.18,.9],[.42,.78],[.17,.24],[.65,.2]].forEach(([a,b],i)=>i?c.lineTo(x+a*s,y+b*s):c.moveTo(x+a*s,y+b*s));
      c.closePath();c.fillStyle=colour;c.fill();
      break;
  }
  c.setLineDash([]);
}
// Which contacts are down, and when each changed.
function lanes(v,r,...keys){
  const {c,k}=v,h=(r.h-(v.large?26:0))/keys.length,s=Math.min(h*.4,v.large?15:5.5),shift=s*2+(v.large?18:6);
  const p={x:r.x+shift,y:r.y,w:r.w-shift-2,h:h*keys.length},tall=Math.min(h*.62,v.large?34:13);
  seconds(v,p);
  keys.forEach((key,i)=>{
    const y=r.y+h*(i+.5),colour=colours[key];
    glyph(v,key,r.x+s+1,y,s,bool(v.last,key));
    for(const run of levels(v,key)){
      const a=xAt(v,p,run.from),b=xAt(v,p,run.to);
      if(run.state)box(c,a,y-tall/2,Math.max(1.5*k,b-a),tall,Math.min(tall*.28,Math.max(1.5*k,b-a)/2),colour,null,0,.88);
      else if(run.state===false)line(c,[[a,y],[Math.max(b,a+1),y]],dim,1.2*k);
      else dashed(v,()=>line(c,[[a,y],[Math.max(b,a+1),y]],dim,k,.7));
    }
    // A hand near the limit crosses it often. Only real contacts flash.
    if(key!=='quiet')flash(v,r.x+s+1,y,s,colour,switched(v,key));
  });
}
// Separate presses as solid beats. Their spacing is easier to judge than a
// thin trace. The seconds between starts are only as exact as the samples.
function beats(v,r,...keys){
  const {c,k}=v,h=(r.h-(v.large?26:0))/keys.length,tall=Math.min(h*.72,v.large?64:24);
  const s=Math.min(h*.36,v.large?15:6),shift=s*2+(v.large?20:7);
  const p={x:r.x+shift,y:r.y,w:r.w-shift-tall*.5,h:h*keys.length};
  seconds(v,p);
  keys.forEach((key,i)=>{
    const y=r.y+h*(i+.5),colour=colours[key];
    const history=levels(v,key);
    let before=null;
    glyph(v,key,r.x+s+1,y,s,bool(v.last,key));
    for(const run of history){
      const a=xAt(v,p,run.from),b=xAt(v,p,run.to);
      if(run.state===null)dashed(v,()=>line(c,[[a,y],[Math.max(b,a+1),y]],dim,k,.7));
      else if(run.state===false)line(c,[[a,y],[Math.max(b,a+1),y]],dim,1.2*k);
    }
    for(const run of history){
      if(!run.joined||run.state===null)before=null;
      if(!run.state)continue;
      const a=xAt(v,p,run.from),b=Math.max(a+tall*.5,xAt(v,p,run.to));
      if(v.large&&run.known&&before&&a-before.end>74)text(v,format((run.from-before.from)/1000,' s',1),(a+before.end)/2,y,17,muted,'center');
      box(c,a,y-tall/2,b-a,tall,Math.min(tall,b-a)/2,colour,null,0,.92);
      before=run.known?{from:run.from,end:b}:null;
    }
    flash(v,r.x+s+1,y,s,colour,switched(v,key));
  });
}
// A press filling a ring. One full turn is the four seconds kept here.
function hold(v,r,key){
  const {c,k}=v,{x,y,R:room}=circle(v,r),R=room*(v.large?.8:.86),run=levels(v,key).at(-1),state=run?.state??null,colour=colours[key];
  if(state===null)dashed(v,()=>ring(c,x,y,R,dim,1.4*k));
  else ring(c,x,y,R,slate,R*.2);
  if(state===true){
    const held=v.now-run.from;
    disc(c,x,y,R*.84,colour,.14);
    ring(c,x,y,R,colour,R*.2,1,-Math.PI/2,-Math.PI/2+TAU*Math.min(1,Math.max(.01,held/WINDOW)));
    // A press already down when the history starts has no known beginning.
    text(v,run.known?format(held/1000,' s',1):'≥'+Math.floor(held/1000)+' s',x,y,v.large?Math.min(48,R*.44):10,ink,'center');
  }else if(state===false)disc(c,x,y,R*.16,off);
  else text(v,'—',x,y,v.large?36:12,off,'center');
  flash(v,x,y,R,colour,switched(v,key));
}
// The touch surface, with the button underneath when a feature uses both.
function pad(v,r,touch,press){
  const {c,k}=v,{x,y,R}=circle(v,r),state=bool(v.last,touch),down=press?bool(v.last,press):false,s=R*(down?.6:.66);
  if(press){
    const frame=()=>box(c,x-R*.84,y-R*.84,R*1.68,R*1.68,R*.36,down?gold:null,down?gold:dim,1.4*k,.16);
    if(down===null)dashed(v,frame);else frame();
    flash(v,x,y,R*.84,gold,switched(v,press));
  }
  const surface=()=>box(c,x-s,y-s,s*2,s*2,s*.38,state===null?null:slate,state?colours[touch]:state===false?off:dim,1.4*k);
  if(state===null)dashed(v,surface);else surface();
  for(let i=0;i<16;i++){
    const a=(i%4-1.5)*s*.42,b=(Math.floor(i/4)-1.5)*s*.42;
    disc(c,x+a,y+b,s*.055,state?colours[touch]:dim,state?Math.max(.25,1-Math.hypot(a,b)/s):1);
  }
  if(state){
    disc(c,x,y,s*.5,colours[touch],.3);
    disc(c,x,y,s*.3,colours[touch]);
  }
  flash(v,x,y,s*.62,colours[touch],switched(v,touch));
}
function cap(v,x,y,s,key,used=true){
  const {c,k}=v,colour=colours[key],state=used?bool(v.last,key):false;
  if(!used)return box(c,x-s,y-s,s*2,s*2,s*.45,null,edge,k);
  if(state===null)return dashed(v,()=>box(c,x-s,y-s,s*2,s*2,s*.45,null,off,1.2*k));
  box(c,x-s,y-s,s*2,s*2,s*.45,state?colour:slate,state?colour:off,1.2*k);
  if(state)box(c,x-s*.55,y-s*.62,s*1.1,s*.2,s*.1,'#fff',null,0,.6);
  flash(v,x,y,s*1.1,colour,switched(v,key));
}
// The four keys around the pad. Faint outlines show keys this feature ignores.
function keypad(v,r,...keys){
  const {c,k}=v,{x,y,R}=circle(v,r);
  for(const [key,[a,b]] of Object.entries(corners))cap(v,x+a*R*.62,y+b*R*.62,R*.31,key,keys.includes(key));
  const touch=keys.includes('touch'),press=keys.includes('press'),state=touch?bool(v.last,'touch'):false,down=press?bool(v.last,'press'):false;
  const outline=()=>ring(c,x,y,R*.21,down?gold:touch||press?off:edge,(down?2:1.1)*k);
  if(state===null||down===null)dashed(v,outline);else outline();
  if(state)disc(c,x,y,R*.14,colours.touch);
  if(touch)flash(v,x,y,R*.21,colours.touch,switched(v,'touch'));
  if(press)flash(v,x,y,R*.21,gold,switched(v,'press'));
}
// Two keys and a neutral exchange sign. It does not say which job each key has.
function exchange(v,r,left,right){
  const {c,k}=v,{x,y,R}=circle(v,r);
  cap(v,x-R*.56,y,R*.36,left);cap(v,x+R*.56,y,R*.36,right);
  for(const side of [-1,1]){
    c.beginPath();c.moveTo(x+side*R*.5,y+side*R*.56);
    c.quadraticCurveTo(x,y+side*R*1.02,x-side*R*.5,y+side*R*.56);
    outlineWith(c,muted,1.3*k,.9);
    arrow(c,[x-side*R*.56,y+side*R*.5],Math.atan2(-side*.46,-side*.5),4.6*k,muted);
  }
}
// Sky blue, violet and their turquoise overlap are the documented light colours for
// these contacts. Other modes can own the real light, so this is not a lamp.
function venn(v,r,touch,press){
  const {c,k}=v,{x,y,R}=circle(v,r),a=bool(v.last,touch),b=bool(v.last,press),radius=R*.62,gap=R*.36;
  if(a&&b){
    c.save();c.beginPath();c.arc(x-gap,y,radius,0,TAU);c.clip();
    disc(c,x+gap,y,radius,bothLights);c.restore();
  }else if(a)disc(c,x-gap,y,radius,colours.touch,.85);
  else if(b)disc(c,x+gap,y,radius,violet,.85);
  for(const [state,side,colour] of [[a,-1,colours.touch],[b,1,violet]]){
    const outline=()=>ring(c,x+side*gap,y,radius,state===null?dim:colour,1.5*k,state===false?.55:1);
    if(state===null)dashed(v,outline);else outline();
  }
  flash(v,x-gap,y,radius,colours.touch,switched(v,touch));
  flash(v,x+gap,y,radius,violet,switched(v,press));
}

// ── Which picture suits each feature ───────────────────────────────────────
// The first two parts make the small view. The rest join them when expanded.
// Field names live only here, so channels() always matches the drawing.
const turn=['gx','gy','gz'],force=['ax','ay','az'],calmTest=['speed','gravity','quiet'];
const recipes={
  // Wrist angle
  rotation:[[ball,...force],[bars,...force],[trace,...force]],
  'gyro-rotation':[[dials,...turn],[gate,...calmTest],[trace,...turn],[lanes,'quiet']],
  'upward-aim':[[ball,...force],[tilt,...force],[dials,...turn],[gate,...calmTest]],
  'desk-calibration':[[offset,'zero'],[bars,'zero'],[lanes,'touch'],[area,'speed']],
  inversion:[[scope,...turn],[strips,...turn]],
  'review-axis':[[dials,...turn],[strips,...turn]],
  // Steadiness and speed
  stillness:[[area,'speed'],[scope,...turn]],
  'tiny-shake':[[strips,...turn],[scope,...turn]],
  'steady-aim':[[scope,...turn],[trace,...turn],[area,'speed']],
  smoothing:[[trace,...turn],[area,'speed']],
  filtering:[[trace,...turn],[meter,'speed']],
  acceleration:[[meter,'speed'],[area,'speed'],[trace,...turn]],
  jolt:[[area,'speed','press'],[lanes,'press'],[trace,...turn]],
  'auto-click':[[area,'speed'],[meter,'speed'],[trace,'pointer']],
  // Reports from the sensor to the pointer
  'sensor-step-limit':[[flow,'sensor','reports'],[area,'speed']],
  'output-interpolation':[[flow,'reports','pointer'],[trace,'reports','pointer'],[area,'speed']],
  catchup:[[trace,'reports','pointer'],[flow,'reports','pointer'],[area,'speed']],
  playback:[[area,'speed'],[trace,'pointer'],[flow,'reports','pointer']],
  'fractional-steps':[[meter,'speed'],[trace,'pointer'],[area,'speed']],
  // Clicks
  'op1-aim':[[target,'shift'],[beats,'press'],[area,'speed']],
  'pad-free-double':[[pad,'touch'],[beats,'press'],[lanes,'touch','press']],
  'native-triple':[[beats,'press'],[area,'speed']],
  screenshot:[[beats,'press'],[scope,...turn],[area,'speed','press']],
  'hud-right-click':[[keypad,'bl','br'],[beats,'bl','br']],
  // Holding and scrolling
  'native-curve':[[hold,'press'],[area,'speed','press'],[strips,...turn]],
  'smooth-page':[[hold,'press'],[strips,...turn],[area,'speed','press']],
  'fine-page':[[meter,'speed'],[area,'speed','press'],[lanes,'press']],
  'scroll-smoothing':[[area,'speed','press'],[hold,'press'],[trace,...turn]],
  'scroll-latch':[[hold,'press'],[trace,...turn],[area,'speed','press']],
  scroll:[[scope,...turn],[area,'speed','press'],[hold,'press']],
  flick:[[meter,'speed'],[strips,...turn]],
  'quiet-hold':[[area,'speed','press'],[lanes,'press'],[hold,'press']],
  drag:[[pad,'touch','press'],[scope,...turn],[lanes,'touch','press'],[area,'speed','press']],
  'header-drag':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  'control-drag':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  'notification-drag':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  'beam-drag':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  'early-scroll':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  'elevation-gain':[[tilt,...force],[trace,...turn],[ball,...force]],
  'single-resize':[[hold,'press'],[scope,...turn],[area,'speed','press']],
  // Touch
  touch:[[pad,'touch'],[area,'speed','touch'],[scope,...turn]],
  'touch-centre':[[pad,'touch'],[beats,'touch']],
  'touch-light':[[venn,'touch','press'],[lanes,'touch','press']],
  // Keys. Swap can move the HUD between the two bottom keys, so show both.
  'hud-touch':[[keypad,'bl','br','touch'],[area,'speed','touch'],[lanes,'bl','br','touch']],
  'held-hud-pointer':[[keypad,'bl','br','touch'],[lanes,'bl','br','touch'],[area,'speed','touch']],
  swap:[[exchange,'bl','br'],[lanes,'bl','br']],
  guide:[[keypad,'tl','tr','bl','br','touch','press'],[lanes,'tl','tr','bl','br','touch','press']],
  'circle-shot':[[keypad,'tl'],[area,'speed','tl'],[scope,...turn]],
  'shot-cursor':[[keypad,'tl'],[scope,...turn],[area,'speed','tl']],
  'rainbow-shot':[[keypad,'tl'],[ribbon,'speed','tl'],[scope,...turn]],
};
const recipeOf=id=>Object.hasOwn(recipes,id)?recipes[id]:[];

// ── Layout ─────────────────────────────────────────────────────────────────
const square=new Set([ball,dials,scope,offset,meter,target,hold,pad,keypad,exchange,venn]);
const alone=new Set([flow]);
function part(v,r,[draw,...fields]){
  v.c.save();draw(v,r,...fields);v.c.restore();
}
function card(v,[first,second]){
  box(v.c,.5,.5,191,55,8,well,edge,1);
  const r={x:6,y:5,w:180,h:46};
  if(!second||alone.has(first[0])||alone.has(second[0]))return part(v,r,first);
  const a=square.has(first[0]),b=square.has(second[0]);
  if(!a&&!b){
    part(v,{...r,h:26},first);
    part(v,{...r,y:r.y+29,h:17},second);
    return;
  }
  const w=a&&b?86:a?r.h:r.w-r.h-8;
  part(v,{...r,w},first);
  part(v,{...r,x:r.x+w+8,w:r.w-w-8},second);
}
function framed(v,r,entry){
  const {c}=v;
  box(c,r.x,r.y,r.w,r.h,16,pane,edge,1.5);
  c.save();c.beginPath();c.roundRect(r.x,r.y,r.w,r.h,16);c.clip();
  part(v,{x:r.x+18,y:r.y+14,w:r.w-36,h:r.h-28},entry);
  c.restore();
}
function expanded(v,[first,...rest]){
  const all={x:12,y:12,w:1096,h:396},gap=12;
  if(!rest.length)return framed(v,all,first);
  const row=(r,entries)=>entries.forEach((entry,i)=>{
    const w=(r.w-gap*(entries.length-1))/entries.length;
    framed(v,{...r,x:r.x+i*(w+gap),w},entry);
  });
  const tall=Math.round((all.h-gap)*.56);
  const below=r=>({...r,y:r.y+tall+gap,h:all.h-tall-gap});
  if(!square.has(first[0])){
    framed(v,{...all,h:tall},first);
    row(below(all),rest);
    return;
  }
  const w=372,side={...all,x:all.x+w+gap,w:all.w-w-gap};
  framed(v,{...all,w},first);
  if(rest.length===1)return framed(v,side,rest[0]);
  framed(v,{...side,h:tall},rest[0]);
  row(below(side),rest.slice(1));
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
  const v={c,rows,now,last:rows.at(-1)??{},large,reduced,k:large?2.2:1};
  c.save();
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  c.clearRect(0,0,w,h);
  c.lineCap=c.lineJoin='round';
  if(recipe.length)(large?expanded:card)(v,recipe);
  c.restore();
}
