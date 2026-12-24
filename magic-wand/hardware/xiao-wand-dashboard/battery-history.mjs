// app.mjs mounts this panel under the existing battery reading. The Receiver
// owns logging, including when Debug is closed. — GPT-6.3 Astra
export function batteryPanel({controlHint,readDebug,setBlocked,setLabel,change}){
  const $=id=>document.getElementById(id);
  const toggle=$('battery-toggle'),panel=$('battery-history'),log=$('battery-log');
  const plot=panel.querySelector('.battery-plot'),graph=$('battery-graph'),periods=panel.querySelectorAll('[data-hours]');
  let state=null,blocked=false,connected=false,entries=[],view=null,picked=null,loadError=false,saveError=false;
  let revision=null,loading=false,retryAt=0,lastMinute=0,hours=24;
  // This tab remembers presentation only. Reopening a chart cannot resume the log.
  try{
    hours=sessionStorage.getItem('battery-hours')==='72'?72:24;
    if(document.documentElement.dataset.localBridge==='1'&&sessionStorage.getItem('battery-open')==='yes')expand(true);
  }catch{}
  function expand(open){
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    try{sessionStorage.setItem('battery-open',open?'yes':'no');}catch{}
    if(open){revision=null;refresh();}
  }
  toggle.addEventListener('click',()=>expand(panel.hidden));
  controlHint(toggle,()=>panel.hidden?'See when the Wand rested, charged or stopped reporting. The percentage is an estimate.':'Close battery history. Logging stays as it is.');
  controlHint(log,()=>!state?'Waiting for Wand Receiver.':blocked?'Waiting for the current change.':state.enabled?
    'Pause battery history on this Mac. Live readings and Wand actions continue. It stays paused when the Receiver restarts.':
    'Save fresh battery readings again. The gap stays visible.');
  log.addEventListener('click',async()=>{
    if(blocked||!state)return;
    saveError=false;
    saveError=!await change(!state.enabled);
    refresh();
  });
  for(const button of periods){
    const range=Number(button.dataset.hours);
    controlHint(button,()=>range===24?'See the last 24 hours in local time.':'Compare the last 3 days in local time.');
    button.addEventListener('click',()=>{
      hours=range;picked=null;
      try{sessionStorage.setItem('battery-hours',String(hours));}catch{}
      draw();
    });
  }

  function update(next,busy,online){
    if(!next||!state||next.enabled!==state.enabled||next.otherBoard!==state.otherBoard)revision=null;
    state=next;blocked=busy;connected=online;
    setLabel('battery-disclosure',state?.enabled===false?'History paused':'History');
    if(!panel.hidden)refresh();
  }
  function refresh(){
    const paused=state?.enabled===false;
    setBlocked(log,!state||blocked);
    setLabel('battery-action',paused?'Resume logging':'Pause logging');
    log.querySelector('path').setAttribute('d',paused?'M7 5l11 7-11 7Z':'M8 5v14M16 5v14');
    const message=saveError?'The Receiver didn’t confirm the change. Check the current setting before trying again.':
      state?.storageProblem?'Couldn’t save the last reading. Check disk space and file access.':
      loadError?'Couldn’t read battery history. Retrying.':
      !state?'Waiting for Wand Receiver.':paused?'Logging paused on this Mac.':
      !connected?'Waiting for the Wand to reconnect.':state.awakeUntil>Date.now()/1000?
      'Bluetooth stays available for updates until '+stamp(state.awakeUntil)+'. The Wand can rest on the desk, but automatic deep sleep waits.':
      'Logging on this Mac. The Wand can sleep as usual.';
    $('battery-state').dataset.problem=String(!!(saveError||loadError||state?.storageProblem));
    setLabel('battery-state',message);
    if(document.hidden)return;
    if(state&&!loading&&state.revision!==revision&&Date.now()>=retryAt)load(state.revision);
    if(!view||lastMinute!==Math.floor(Date.now()/60000))draw();
  }
  async function load(requested){
    loading=true;
    try{
      const response=await readDebug('/api/battery-history');
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!Array.isArray(data.entries))throw Error();
      entries=data.entries;
      revision=requested;loadError=false;
    }catch{loadError=true;retryAt=Date.now()+5000;}
    finally{
      loading=false;
      if(!panel.hidden){draw();refresh();}
    }
  }
  function draw(){
    lastMinute=Math.floor(Date.now()/60000);
    for(const b of periods)b.setAttribute('aria-pressed',String(Number(b.dataset.hours)===hours));
    view=batteryTimeline(entries,Date.now()/1000,hours);
    const {samples,start,end,standby}=view;
    plot.hidden=!samples.length;
    panel.querySelector('.battery-key').hidden=plot.hidden;
    setLabel('battery-sleep',standby);
    $('battery-sleep').hidden=!standby;
    if(!samples.length){
      setLabel('battery-reading',loading?'Loading readings…':hours===24?'No readings in the last 24 hours.':'No readings in the last 3 days.');
      return;
    }
    setLabel('battery-high',volts(view.high));
    setLabel('battery-low',volts(view.low));
    $('battery-times').replaceChildren(...[start,(start+end)/2,end].map(time=>{
      const span=document.createElement('span');span.textContent=stamp(time,false);return span;
    }));
    graph.setAttribute('aria-valuemax',String(samples.length-1));
    const width=graph.clientWidth,height=graph.clientHeight;
    if(!width||!height)return;
    const x=time=>5+(width-10)*(time-start)/(end-start);
    const y=mv=>9+(height-18)*(view.high-mv)/(view.high-view.low);
    const point=row=>x(row.time).toFixed(1)+' '+y(row.millivolts).toFixed(1);
    const parts=[];
    for(const [power,intervals] of [['paused',view.pauses],['standby',view.standbys]]){
      for(const [from,to] of intervals)parts.push(svg('rect',{x:x(from),y:0,width:Math.max(1,x(to)-x(from)),height,'data-power':power}));
    }
    // One path per power state. Each M starts a new segment, so there is
    // no invented curve through a disconnect, pause or an overnight gap.
    const paths=new Map();
    for(const run of view.runs){
      const power=powerKey(run[0]);
      const path='M'+run.map(point).join('L')+(run.length===1?'h0.1':'');
      paths.set(power,(paths.get(power)??'')+path);
    }
    for(const [power,d] of paths)parts.push(svg('path',{d,'data-power':power}));
    const guide=svg('line',{y1:0,y2:height,'stroke-dasharray':'3 3',opacity:.6});
    const dot=svg('circle',{r:4,fill:'currentColor',stroke:'#0c141d'});
    graph.replaceChildren(...parts,guide,dot);
    view.select=index=>{
      const row=samples[index];
      const time=x(row.time),label=describeReading(row);
      guide.setAttribute('x1',time);guide.setAttribute('x2',time);
      dot.setAttribute('cx',time);dot.setAttribute('cy',y(row.millivolts));
      graph.setAttribute('aria-valuenow',index);graph.setAttribute('aria-valuetext',label);
      setLabel('battery-reading',label);
    };
    view.select(picked==null?samples.length-1:nearest(samples,picked));
  }
  function inspect(event){
    if(!view?.select)return;
    const rect=graph.getBoundingClientRect();
    const time=view.start+(event.clientX-rect.left-5)/(rect.width-10)*(view.end-view.start);
    const index=nearest(view.samples,time);
    picked=view.samples[index].time;
    view.select(index);
  }
  graph.addEventListener('pointerdown',inspect);
  graph.addEventListener('pointermove',inspect);
  graph.addEventListener('pointerleave',()=>{if(!graph.matches(':focus-visible')){picked=null;view?.select?.(view.samples.length-1);}});
  graph.addEventListener('keydown',event=>{
    if(!view?.select)return;
    const now=Number(graph.getAttribute('aria-valuenow')),end=view.samples.length-1;
    const target={ArrowLeft:now-1,ArrowRight:now+1,Home:0,End:end}[event.key];
    if(!Number.isInteger(target))return;
    event.preventDefault();
    const index=Math.max(0,Math.min(end,target));
    picked=index===end?null:view.samples[index].time;
    view.select(index);
  });
  new ResizeObserver(()=>{if(!panel.hidden&&!plot.hidden)draw();}).observe(graph);
  return {update};
}

// Firmware's wake bit describes the last boot, including on a later Bluetooth
// reconnect. Pair it only with a recorded standby and the next connection.
// Never treat time without readings as measured sleep or drain. — GPT-6.3 Astra
export function batteryTimeline(entries,end,hours){
  const start=end-hours*3600,samples=[],runs=[],pauses=[],standbys=[];
  let paused=null,before=null,command=null,wake=null,standby='',previous=null;
  for(const row of entries){
    if(row.time>end)continue;
    if(row.kind!=='sample'){
      if(row.kind==='paused')paused=Math.max(start,row.time);
      if(row.kind==='resumed'&&paused!==null){if(row.time>=start)pauses.push([paused,row.time]);paused=null;}
      if(row.kind==='standby'){
        command=row;before=previous;
        if(row.time>=start)standby='Deep sleep requested '+stamp(row.time)+'. No wake reading yet.';
      }else if(row.kind==='connected'&&command&&!wake&&row.wake){
        wake=row;
      }else{
        if(command&&command.time>=start)standby='Deep sleep requested '+stamp(command.time)+'. Wake unconfirmed.';
        command=null;wake=null;
      }
      previous=null;
      continue;
    }
    if(wake&&wake.time>=start){
      standbys.push([Math.max(start,command.time),wake.time]);
      standby='Deep sleep requested '+stamp(command.time)+' · Wake confirmed '+stamp(wake.time)+'.';
    }
    if(wake&&before&&before.time>=start&&command.time-before.time<=35){
      standby='Deep sleep · Last reading '+stamp(before.time)+' · '+level(before)+' → first after wake '+stamp(row.time)+' · '+level(row)+'.';
    }
    if(row.time>=start){
      samples.push(row);
      if(!previous||previous.time<start||row.time-previous.time>335||powerKey(row)!==powerKey(previous))runs.push([]);
      runs.at(-1).push(row);
    }
    previous=row;
    command=null;wake=null;
  }
  if(paused!==null)pauses.push([paused,end]);
  const levels=samples.map(p=>p.millivolts);
  const low=samples.length?Math.floor(Math.min(...levels)/10)*10:0;
  const high=Math.max(low+20,samples.length?Math.ceil(Math.max(...levels)/10)*10:20);
  return {samples,runs,pauses,standbys,start,end,low,high,standby};
}
const powerKey=row=>row.charging?'charging':row.transport==='USB'?'usb':row.mode;
const volts=mv=>(mv/1000).toFixed(3)+' V';
const level=row=>'≈'+row.percent+'% · '+volts(row.millivolts);
const dateOptions={day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'};
const shortDate=new Intl.DateTimeFormat('en-GB',dateOptions);
const fullDate=new Intl.DateTimeFormat('en-GB',{...dateOptions,second:'2-digit'});
const stamp=(time,seconds=true)=>(seconds?fullDate:shortDate).format(time*1000);

export function describeReading(row){
  const mode={active:'Active',resting:'At rest',deskSleep:'Desk sleep'}[row.mode];
  return [stamp(row.time),level(row),mode,row.transport,row.charging?'Charging':'Not charging',
    row.awakeUntil?'Deep sleep deferred for updates until '+stamp(row.awakeUntil):null].filter(Boolean).join(' · ');
}
function nearest(samples,time){
  let start=0,end=samples.length-1;
  while(start<end){
    const mid=(start+end)>>1;
    if(samples[mid].time<time)start=mid+1;else end=mid;
  }
  return start>0&&time-samples[start-1].time<samples[start].time-time?start-1:start;
}
function svg(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
}
