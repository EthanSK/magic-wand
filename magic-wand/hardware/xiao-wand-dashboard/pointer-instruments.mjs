// The pointer cards share the dashboard's four seconds of observations. Keep
// “what's going on in real time” separate from the example in the player.
// Two traces can show a difference, never which filter or app caused it.
export function pointerRecipes({box,text,line,disc,ring,xAt,num,bool,ink,muted,cyan,gold,calm,lavender,edge,GAP,WINDOW,QUIET_SPEED,QUIET_FORCE}){
  const motion=['speed','travel','follow','paused'];
  return {
    rotation:[[wrist,'roll']],
    'gyro-rotation':[[steady,'speed','gravity','gyroSteady']],
    'upward-aim':[[pitch,'elevation']],
    'elevation-gain':[[gain,'elevation','boost']],
    'calibration-notice':[[calibration,'phase','saved','zero']],
    'desk-calibration':[[calibration,'phase','saved','zero']],
    inversion:[[inversion,'inverted','elevation']],
    'review-axis':[[review,'nod','shake']],
    stillness:[[movement('stillness'),...motion]],
    smoothing:[[movement('smoothing'),...motion]],
    filtering:[[route,'path','speed','travel']],
    acceleration:[[movement('acceleration'),...motion]],
    jolt:[[movement('jolt'),...motion,'press']],
    'auto-click':[[movement('auto-click'),...motion]],
    'output-interpolation':[[rates,'reports','pointer']],
    catchup:[[catchup,'combined','reports','pointer']],
    playback:[[movement('playback'),...motion,'lateDropped']],
    'fractional-steps':[[movement('fractional'),...motion]]
  };

  // Look down the shaft. The dot on the upper face disambiguates a half turn.
  function wrist(v,r){
    const {c,k}=v,angle=num(v.last,'roll'),x=r.x+r.w*.22,y=r.y+r.h/2,R=r.h*.43;
    ring(c,x,y,R,edge,1.5*k);
    line(c,[[x-R*1.45,y],[x+R*1.45,y]],gold,k);
    if(angle!==null){
      const theta=angle*Math.PI/180,dx=R*Math.cos(theta),dy=R*Math.sin(theta);
      line(c,[[x-dx,y+dy],[x+dx,y-dy]],cyan,4*k);
      disc(c,x-dy*.6,y-dx*.6,2.8*k,cyan);
    }
    pair(v,r,'Wrist '+units(angle,'°'), 'Screen level',cyan,gold);
  }

  function steady(v,r){
    const {large:b,last}=v;
    const rows=[
      ['Turn',num(last,'speed'),'°/s',0,QUIET_SPEED,0,QUIET_SPEED*2],
      ['Force',num(last,'gravity'),' g',...QUIET_FORCE,.88,1.12]
    ];
    rows.forEach(([name,value,suffix,lo,hi,min,max],i)=>{
      const y=r.y+r.h*((b ? .20 : .26)+i*(b ? .34 : .48)),x=r.x+r.w*.23,w=r.w*(b ? .52 : .41);
      const at=n=>x+w*clamp((n-min)/(max-min));
      text(v,name,r.x,y,b?27:10,muted);
      line(v.c,[[x,y],[x+w,y]],edge,b?20:6);
      line(v.c,[[at(lo),y],[at(hi),y]],calm,b?20:6,.67);
      if(value!==null)disc(v.c,at(value),y,b?13:4,ink);
      text(v,units(value,suffix,i?2:undefined),r.x+r.w,y,b?27:10,ink,'right');
      if(b)text(v,i?lo+' to '+hi+' g':'Under '+hi+'°/s',x+w/2,y+45,21,calm,'center');
    });
    if(b){
      const state=bool(last,'gyroSteady');
      text(v,state===null?'Waiting for a steady reading check':state?'Steady reading':'Outside the steady range',
        r.x,r.y+r.h*.87,27,state?calm:muted);
      text(v,'40 ms in range lets gravity help',r.x+r.w,r.y+r.h*.87,22,muted,'right');
    }
  }

  // priorUp's forward component gives tip elevation. An angle alone cannot
  // tell us which heading the receiver kept on its way back from vertical.
  function pitch(v,r){
    const {c,k,large:b}=v,angle=num(v.last,'elevation');
    const x=r.x+r.w*.03,y=r.y+r.h*.50,R=r.h*.43;
    ring(c,x,y,R,edge,2*k,1,-Math.PI/2,Math.PI/2);
    line(c,[[x,y],[x+R,y]],muted,k);
    const point=(a,d)=>[x+Math.cos(a*Math.PI/180)*d,y-Math.sin(a*Math.PI/180)*d];
    for(const a of [40,60])line(c,[point(a,R*.86),point(a,R*1.08)],gold,k*1.5);
    if(angle!==null){
      line(c,[[x,y],point(angle,R)],cyan,k*2.8);
      disc(c,...point(angle,R),k*2.6,cyan);
    }
    const tx=r.x+r.w*.23;
    text(v,'Tip '+units(angle,'°'),tx,r.y+r.h*.27,b?31:10,cyan);
    text(v,'60° up',tx,r.y+r.h*.53,b?24:10,gold);
    text(v,'40° back',tx,r.y+r.h*.83,b?24:10,gold);
    const p={x:r.x+r.w*.55,y:r.y+r.h*.09,w:r.w*.43,h:r.h*.82};
    for(const a of [0,40,60]){
      const level=p.y+p.h*(90-a)/180;
      line(c,[[p.x,level],[p.x+p.w,level]],a?gold:muted,k,.52);
      if(b)text(v,a+'°',p.x-14,level,18,muted,'right');
    }
    series(v,p,'elevation',cyan,90,-90);
  }

  function gain(v,r){
    const {last}=v,boost=num(last,'boost'),tip=num(last,'elevation');
    pair(v,r,'Tip '+units(tip,'°'),units(boost,'×',2)+' sideways',cyan,gold,true);
    // Equal horizontal input at the two scales, not measured mouse travel.
    for(const [i,factor] of [1,boost].entries()){
      if(factor===null)continue;
      const x=r.x+r.w*.57,y=r.y+r.h*(.28+i*.44),end=x+r.w*.20*factor,d=v.large?16:4;
      const colour=i?gold:cyan;
      line(v.c,[[x,y],[end,y]],colour,2*v.k);
      line(v.c,[[end-d,y-d],[end,y],[end-d,y+d]],colour,2*v.k);
    }
  }

  function calibration(v,r){
    const {last,large:b}=v;
    const state={waiting:'Waiting',checking:'Checking',checked:'Checked',retry:'Retry later',mismatch:'Mismatch'}[last.phase]??'No reading';
    const saved=bool(last,'saved');
    text(v,state,r.x,r.y+r.h*.2,b?32:11,ink);
    text(v,saved===null?'—':saved?'Saved':'Not saved',r.x+r.w,r.y+r.h*.2,b?30:11,saved?calm:muted,'right');
    for(let i=0;i<3;i++){
      const n=num(last.zero,i),x=r.x+r.w*(i+.5)/3;
      if(b)text(v,'XYZ'[i]+' offset',x,r.y+r.h*.48,23,muted,'center');
      text(v,units(n,'°/s',b?3:2),x,r.y+r.h*.72,b?32:10,lavender,'center');
    }
  }

  function inversion(v,r){
    const {large:b,last}=v,inverted=bool(last,'inverted');
    const hint=inverted===null?'—':inverted?'Down':'Up';
    text(v,'Tip '+units(num(last,'elevation'),'°'),r.x,r.y+r.h*.22,b?30:11,cyan);
    text(v,'Example',r.x+r.w,r.y+r.h*.22,b?24:10,muted,'right');
    text(v,'Hand ↑',r.x,r.y+r.h*.71,b?34:11,cyan);
    text(v,'Pointer '+(hint==='Up'?'↑':hint==='Down'?'↓':hint),r.x+r.w,r.y+r.h*.71,b?34:11,gold,'right');
  }

  function review(v,r){
    const {large:b}=v;
    const limit=scale(v,['nod','shake']);
    for(const [i,key,title,colour] of [[0,'nod',b?'Nod for next':'Nod',cyan],[1,'shake',b?'Shake for previous':'Shake',gold]]){
      const n=num(v.last,key),y=r.y+r.h*(.26+i*.48);
      text(v,title,r.x,y,b?25:10,colour);
      text(v,units(n,'°/s'),r.x+r.w,y,b?26:10,ink,'right');
      const x=r.x+(b?330:39),w=r.w-(b?510:94);
      line(v.c,[[x,y],[x+w,y]],edge,6*v.k);
      if(n>0)line(v.c,[[x,y],[x+w*n/limit,y]],colour,6*v.k);
    }
  }

  // Compare observed movement in aligned time lanes. Hand speed includes
  // wrist roll, so their heights are not a gain ratio or a lag measurement.
  function movement(kind){
    return (v,r)=>{
      const {large:b,last}=v;
      const stopped=last.paused===true?'Actions paused':last.follow===false?'Pointer follow off':null;
      const timelines=lanes(v,r,[
        ['speed',b?'Hand speed':'Hand','°/s',cyan],
        ['travel',b?'Pointer travel':'Pointer',' pt',gold]
      ],kind);
      if(b){
        const hints={
          stillness:'Green marks hand motion with no pointer travel.',
          smoothing:'Turn and stop. Compare the two traces.',
          acceleration:'Turn the same distance slowly, then quickly.',
          jolt:'Purple marks the time you pressed the button.',
          'auto-click':'Watch the pointer stop. Automatic clicks are not reported.',
          playback:'Marks show when skipped readings were reported.',
          fractional:'Each bar shows pointer travel since the previous reading.'
        };
        text(v,stopped??hints[kind],r.x,r.y+21,21,stopped?gold:ink);
        if(kind==='playback')text(v,units(num(last,'lateDropped'),' late readings skipped',0),r.x+r.w,r.y+21,19,muted,'right');
      }
      if(kind==='jolt'||kind==='stillness'||kind==='playback'){
        const {y,h}=timelines;
        for(let i=1;i<v.rows.length;i++){
          const a=v.rows[i-1],z=v.rows[i];
          if(z.time-a.time>GAP)continue;
          if(kind==='playback'){
            if(num(a,'lateDropped')!==null&&num(z,'lateDropped')>a.lateDropped){
              const x=xAt(v,timelines,z.time);
              line(v.c,[[x,y],[x,y+h]],lavender,v.k);
            }
            continue;
          }
          const click=kind==='jolt';
          if(click?a.press!==true:
            !(z.follow===true&&z.paused===false&&z.speed>0&&z.travel===0))continue;
          const left=xAt(v,timelines,a.time),right=xAt(v,timelines,z.time);
          box(v.c,left,y,Math.max(.6,right-left),h,0,click?lavender:calm,null,1,.22);
          if(click&&z.press===false)line(v.c,[[right,y],[right,y+h]],lavender,v.k);
        }
      }
    };
  }

  function route(v,r){
    const {c,large:b,last,k}=v;
    const x=r.x+r.w*.5;
    for(const [i,path,label] of [[0,'direct','Direct'],[1,'tuned','Filtered']]){
      const y=r.y+r.h*(.25+.5*i),active=last.path===path,colour=active?calm:muted;
      const h=r.h*.34,w=b?230:54;
      line(c,[[r.x+r.w*.21,r.y+r.h/2],[x-w/2,y],[x+w/2,y],[r.x+r.w*.79,r.y+r.h/2]],active?calm:edge,k*1.6);
      box(c,x-w/2,y-h/2,w,h,h*.27,edge,colour,k);
      text(v,label,x,y,b?26:10,colour,'center');
    }
    for(const [i,name,value,colour] of [[0,'Hand',units(num(last,'speed'),'°/s'),cyan],[1,'Pointer',units(num(last,'travel'),' pt'),gold]]){
      const xx=r.x+r.w*(i ? .88 : .12);
      text(v,name,xx,r.y+r.h*.32,b?28:10,colour,'center');
      text(v,value,xx,r.y+r.h*.71,b?27:10,colour,'center');
    }
  }

  function rates(v,r){
    lanes(v,r,[['reports','Reports','/s',cyan],['pointer',v.large?'Pointer moves':'Pointer','/s',gold]],'rates');
    if(v.large)text(v,'Events per second on the same scale',r.x,r.y+21,22,ink);
  }

  function catchup(v,r){
    const {large:b,last}=v;
    const n=num(last,'combined'),title=n===null?'No combined count':n.toLocaleString()+' combined';
    text(v,title,r.x,r.y+r.h*.19,b?32:11,ink);
    // A counter change proves a merge was reported, not when each step ran.
    const p={x:r.x,y:r.y+r.h*.39,w:r.w,h:r.h*.22};
    line(v.c,[[p.x,p.y+p.h],[p.x+p.w,p.y+p.h]],edge,2*v.k);
    for(let i=1;i<v.rows.length;i++){
      const row=v.rows[i],prev=v.rows[i-1];
      if(row.time-prev.time>GAP||num(prev,'combined')===null||num(row,'combined')===null||row.combined<=prev.combined)continue;
      const x=xAt(v,p,row.time);
      line(v.c,[[x,p.y],[x,p.y+p.h]],calm,2*v.k);
    }
    if(b)text(v,'Marks show increases in the count',r.x+r.w,r.y+r.h*.19,22,calm,'right');
    text(v,'In '+units(num(last,'reports'),'/s',0),r.x,r.y+r.h*.83,b?26:11,cyan);
    text(v,'Out '+units(num(last,'pointer'),'/s',0),r.x+r.w,r.y+r.h*.83,b?26:11,gold,'right');
  }

  function lanes(v,r,entries,kind){
    const {large:b}=v;
    const p={x:r.x+(b?325:69),y:r.y+(b?64:0),w:r.w-(b?334:72),h:r.h-(b?99:0)};
    const same=kind==='rates'?scale(v,['reports','pointer']):null;
    if(b){
      for(let i=0;i<=4;i++){
        const x=p.x+i*p.w/4;
        line(v.c,[[x,p.y],[x,p.y+p.h]],edge,1);
        text(v,i===4?'Now':'−'+(1-i/4)*WINDOW/1000+' s',x,p.y+p.h+19,17,muted,i===0?'left':i===4?'right':'center');
      }
    }
    entries.forEach(([key,label,suffix,colour],i)=>{
      const limit=same??scale(v,[key]),n=num(v.last,key);
      const lane={...p,y:p.y+p.h*(i*.52+.04),h:p.h*.38};
      text(v,label,r.x,lane.y+lane.h*.18,b?24:10,colour);
      text(v,units(n,suffix,kind==='rates'?0:undefined),r.x,lane.y+lane.h*.80,b?25:10,ink);
      const floor=lane.y+lane.h;
      line(v.c,[[p.x,floor],[p.x+p.w,floor]],edge,v.k);
      if(b)text(v,limit+suffix,p.x-14,lane.y,16,muted,'right');
      series(v,lane,key,colour,limit,0,kind==='fractional'&&key==='travel');
    });
    return p;
  }

  function series(v,p,key,colour,top,bottom=0,bars=false){
    let points=[],lastTime;
    const finish=()=>{if(points.length)line(v.c,points,colour,v.k*1.55);points=[]};
    for(const row of v.rows){
      const n=num(row,key);
      if(n===null||row.time-lastTime>GAP)finish();
      if(n===null)continue;
      const x=xAt(v,p,row.time),y=p.y+p.h*(1-clamp((n-bottom)/(top-bottom)));
      if(bars)line(v.c,[[x,p.y+p.h],[x,y]],colour,1.6*v.k);
      else points.push([x,y]);
      if(row===v.last)disc(v.c,x,y,2.4*v.k,colour);
      lastTime=row.time;
    }
    finish();
  }

  function pair(v,r,first,second,a,b,left=false){
    const x=left?r.x:r.x+r.w*.44;
    text(v,first,x,r.y+r.h*.28,v.large?33:10,a);
    text(v,second,x,r.y+r.h*.72,v.large?30:10,b);
  }

  function scale(v,keys){
    let max=0;
    for(const row of v.rows)for(const key of keys)max=Math.max(max,num(row,key)??0);
    return [1,2,5,10,20,50,100,200,500,1000,2000].find(n=>n>=max)??Math.ceil(max);
  }
  function units(n,suffix,digits=Math.abs(n)<10?1:0){
    if(n===null)return '—';
    return +n.toFixed(digits)+suffix;
  }
  function clamp(n){return Math.max(0,Math.min(1,n))}
}
