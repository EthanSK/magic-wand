// The receiver owns behaviour. These panels sample the existing Debug feed.
// Examples have their own player and cannot send input or change a setting.
import {hasSensorAxis} from './model.mjs';
import {channels,drawInstrument,quietSample} from './live-instruments.mjs';
import {openFilm,poster} from './films.mjs';

export const showDemo=f=>f.large||f.state==='on';
const labels={gx:'Turn X',gy:'Turn Y',gz:'Turn Z',ax:'Force X',ay:'Force Y',az:'Force Z',speed:'Turn speed',gravity:'Force',quiet:'Steady reading',
  press:'Mouse button',touch:'Pad',tl:'Top left',tr:'Top right',bl:'Bottom left',br:'Bottom right',sensor:'Sensor',reports:'Reports',pointer:'Pointer moves',shift:'Last click shift',zero:'Gyro offsets'};
const units={speed:'°/s',gx:'°/s',gy:'°/s',gz:'°/s',gravity:' g',ax:' g',ay:' g',az:' g',sensor:' Hz',reports:'/s',pointer:'/s',shift:' pt'};
export function reading(key,v){
  if(v==null)return '—';
  if(typeof v==='boolean')return key==='quiet'?(v?'Yes':'No'):key==='touch'?(v?'Touched':'Free'):(v?'Down':'Up');
  if(key==='zero')return v.map(n=>n.toFixed(2)).join(' / ')+'°/s';
  return v.toFixed(['pointer','reports','sensor'].includes(key)?0:units[key]===' g'?2:1).replace(/^-0(?=\.0+$|$)/,'0')+(units[key]??'');
}
export function measurement({time,facts,packet,motionTime=time,press=null,touch=null,tl=null,tr=null,bl=null,br=null}){
  if(!Number.isFinite(motionTime)||time-motionTime>250)packet=null;
  const gyro=packet&&hasSensorAxis(packet,'gx')&&packet.gyroZero;
  const accel=packet&&hasSensorAxis(packet,'ax');
  const [gx,gy,gz]=['gx','gy','gz'].map((k,i)=>gyro?packet.imu[k]-gyro[i]:null);
  const [ax,ay,az]=['ax','ay','az'].map(k=>accel?packet.imu[k]:null);
  const speed=gyro?Math.hypot(gx,gy,gz):null,gravity=accel?Math.hypot(ax,ay,az):null;
  const rates=facts?.rates;
  return {time,gx,gy,gz,ax,ay,az,speed,gravity,press,touch,tl,tr,bl,br,
    quiet:quietSample(speed,gravity),
    sensor:rates?.sensorHz??null,reports:rates?.reportsPerSecond??null,pointer:rates?.pointerEventsPerSecond??null,
    zero:facts?.deskCalibration?.known?facts.deskCalibration.zeroDps??null:null,shift:facts?.op1Aim?.last??null};
}

// A tap can fit between browser paints. Insert the actual intermediate
// electrical levels in time order. Never stretch a tap into a held press,
// interpolate unknown transitions or draw across a reconnect.
export function contactEdges(rows,inputs,prior,latest){
  if(!prior||!rows||!inputs||latest.time-prior.time>500)return [];
  const edges=[];
  let index=rows.length;
  while(index&&rows[index-1].now>prior.time)--index;
  for(;index<rows.length;index++){
    const {now,report}=rows[index];
    if(now>=latest.time)break;
    const prev=edges.at(-1)??prior,next={...prev,time:now};
    let changed=false;
    for(const [name,input] of Object.entries(inputs)){
      if(!input||input.source!=='report'||latest[name]==null||prev[name]==null)continue;
      const level=report[input.pin]?.level;
      if(level==null)continue;
      next[name]=level===input.active;
      if(prev[name]!==next[name])changed=true;
    }
    if(changed)edges.push(next);
  }
  return edges;
}

// Ethan wants one picture per card, then no sampling or painting until hover.
// The pop-out owns the same feed exclusively. No per-card timer or polling.
export function chartDemand(){
  const visible=new Set(),pending=new Set(),drawn=new WeakSet();
  let hover=null,source;
  return {
    visible(card,yes){
      if(yes){visible.add(card);if(!drawn.has(card))pending.add(card)}
      else {visible.delete(card);pending.delete(card);if(hover===card)hover=null}
    },
    enter(card){hover=card},
    leave(card){if(!card||hover===card)hover=null},
    next(signal,expanded,frozen,blocked){
      if(source!==signal){
        source=signal;
        for(const card of visible)pending.add(card);
      }
      if(blocked||frozen)return null;
      if(expanded)return {active:expanded,stills:[]};
      const active=visible.has(hover)?hover:null;
      if(!active&&!pending.size)return null;
      if(active){pending.delete(active);drawn.add(active)}
      const stills=[...pending];pending.clear();
      for(const card of stills)drawn.add(card);
      return {active,stills};
    },
  };
}

export function instruments(hint){
  const demand=chartDemand(),cards=new Map(),series=[];
  let owner;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries)demand.visible(e.target,e.isIntersecting);
  });
  const dialog=document.createElement('dialog');
  dialog.className='instrument-stage';dialog.setAttribute('aria-labelledby','live-name');
  dialog.innerHTML=`<section><div class="live-heading"><h2 id="live-name"></h2><button aria-label="Close live view">×</button></div>
    <p class="live-note"></p><div class="live-heading"><span class="live-mode"></span><button class="freeze">Freeze</button></div>
    <canvas width="1120" height="420" aria-hidden="true"></canvas><dl></dl>
    <p class="live-legend">Inputs over the last four seconds. Gaps mean a reading was unavailable. A tap shorter than a hardware report may be missing.</p>
    <p class="live-how"></p></section>`;
  document.body.append(dialog);
  const find=sel=>dialog.querySelector(sel),freeze=find('.freeze'),close=find('button');
  const mode=find('.live-mode'),graph=find('canvas');
  let focus,session,held=false,values=[];
  hint(close,'Go back to the feature flags.');
  hint(freeze,'Pause this graph. The Wand keeps working.');
  close.onclick=()=>dialog.close();
  const idle=()=>{owner=null;series.length=0;demand.leave()};
  window.addEventListener('blur',idle);
  document.addEventListener('visibilitychange',idle);
  dialog.onclose=()=>{focus=null;held=false;idle()};
  freeze.onclick=()=>{held=!held;freeze.textContent=held?'Resume':'Freeze';if(held)mode.textContent='Frozen'};
  function plot(){
    if(!focus||held||!series.length)return;
    const {flag:f}=focus;
    const last=series.at(-1);
    const signal=values.some(([k])=>last[k]!=null);
    mode.textContent=(signal?'Live inputs':'Waiting for a reading')+' · '+(f.state==='inactive'?'Inactive':f.state==='on'?'On':f.state==='off'?'Off':'Waiting for Wand');
    find('.live-note').textContent=f.reason||f.note;
    for(const [k,el] of values)el.textContent=reading(k,last[k]);
    drawInstrument(graph,f.id,series,{large:true,reduced:motion.matches});
  }
  function expand(node){
    focus=node;held=false;freeze.textContent='Freeze';
    const f=node.flag;
    find('h2').textContent=f.label;
    find('.live-how').textContent=[f.processingPath,f.delay?.detail].filter(Boolean).join(' ');
    const dl=find('dl');dl.replaceChildren();
    values=channels(f.id).map(k=>{
      const dt=document.createElement('dt'),dd=document.createElement('dd'),pair=document.createElement('div');
      dt.textContent=labels[k];dt.dataset.input=k;dd.textContent='—';pair.append(dt,dd);dl.append(pair);return [k,dd];
    });
    if(owner!==node.card)series.length=0;
    mode.textContent='Waiting for a reading';graph.width=graph.width;dialog.showModal();plot();
  }
  function attach(slot,node){
    const {id,label}=node.flag;
    slot.innerHTML=`<button class="live-chart"><canvas width="384" height="112" aria-hidden="true"></canvas><span></span></button>
      <button class="film-preview"><canvas width="192" height="96" aria-hidden="true"></canvas></button>`;
    const [chart,film]=slot.querySelectorAll('button');
    chart.setAttribute('aria-label','Live inputs for '+label);
    film.setAttribute('aria-label','Watch demo of '+label);
    // Keep the live readout quiet until asked, just like the help icon.
    chart.onclick=()=>expand(node);
    film.onclick=()=>openFilm(id,node.flag.label,hint);
    film.hidden=!showDemo(node.flag);
    const labelNode=slot.querySelector('span');
    labelNode.textContent='Live inputs';
    const entry={node,chart,film,labelNode,canvas:chart.firstChild,painted:false};
    const {card}=node;
    cards.set(card,entry);
    card.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')demand.enter(card)});
    for(const event of ['pointerleave','pointercancel'])card.addEventListener(event,()=>demand.leave(card));
    observer.observe(card);
  }
  function sync(node){
    const entry=cards.get(node.card);
    if(!entry)return;
    const {film}=entry;
    film.hidden=!showDemo(node.flag);
    if(!film.hidden&&!entry.painted){poster(film.firstChild,node.flag.id);entry.painted=true}
  }
  function paint(card,history){
    const {node,canvas,labelNode}=cards.get(card),id=node.flag.id;
    const latest=history.at(-1),k=channels(id).find(k=>latest[k]!=null);
    const label=k?labels[k]+' · '+reading(k,latest[k]):'No live input';
    if(labelNode.textContent!==label)labelNode.textContent=label;
    drawInstrument(canvas,id,history,{reduced:motion.matches});
  }
  function tick(read,signal){
    const plan=demand.next(signal,dialog.open&&focus?.card,held,!!document.querySelector('dialog[open]:not(.instrument-stage)'));
    if(!plan){if(!held){owner=null;series.length=0}return}
    const raw=read(),latest=measurement(raw);
    for(const card of plan.stills){sync(cards.get(card).node);paint(card,[latest])}
    if(!plan.active)return;
    if(owner!==plan.active||raw.session!==session||!raw.facts||raw.time-series.at(-1)?.time>500)series.length=0;
    owner=plan.active;session=raw.session;
    series.push(...contactEdges(raw.rows,raw.inputs,series.at(-1),latest),latest);
    while(series.length>1&&series[0].time<raw.time-4000)series.shift();
    if(dialog.open)plot();
    else {sync(cards.get(owner).node);paint(owner,series)}
  }
  return {tick,attach,sync};
}
