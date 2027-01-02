// Right half of a feature film. Derive each drawing from the same playhead as
// the hand, so pausing, seeking and poster frames never depend on prior frames.
import {INPUT_LIGHTS} from './control-roles.mjs';

export function drawEffect(ctx,effect,t,id,action) {
  ctx.save();
  ctx.lineCap='round';
  ctx.lineJoin='round';
  panel(ctx,26,44,428,392,24,navy,edge);
  for(let i=0;i<3;i++) dot(ctx,55+i*21,70,5,i===0?gold:edge);
  line(ctx,28,94,452,94,edge,2);
  ctx.beginPath();
  ctx.roundRect(29,96,422,337,[0,0,21,21]);
  ctx.clip();
  // Stationary beats keep their subject visible through a press or release.
  if(effect==='still'&&['page-ramp','relative-brake','scroll-brake','direct-scroll','early-scroll','native-curve','smooth-page','scroll','scroll-latch','scroll-smoothing','fine-page','flick'].includes(id)){
    effect='scroll';
    action='rest';
  }
  if(id==='inversion')effect='pointer';
  if(id==='fractional-steps'&&effect==='pointer')effect='fractional';
  if(id==='sensor-step-limit'&&effect==='aim')effect='jump';
  if(id==='single-resize')effect='resize';
  if(id==='held-hud-pointer')effect='hud';
  switch(effect){
    case 'debug':{
      const down=action==='bottom-left';
      ctx.textAlign='center';
      ctx.font='600 23px system-ui';
      if(down||action==='rest'){
        for(const x of [122,358]){
          panel(ctx,x-32,166,64,65,14,slate,down?cyan:edge);
          dot(ctx,x,199,10,down?cyan:edge);
        }
        panel(ctx,204,153,72,91,26,navy,edge);
        ctx.fillStyle=white;
        ctx.fillText(down?'Hold both':'Left + right',240,295);
        ctx.font='20px system-ui';
        ctx.fillText(down?'½ second':'Leave the middle button up',240,331);
        if(down)line(ctx,119,359,119+242*Math.min(1,t*2),359,cyan,5);
      }else{
        ctx.fillStyle=white;
        ctx.fillText('Debug',240,169);
        for(let i=0;i<3;i++){
          const y=203+i*56;
          panel(ctx,101,y,278,44,10,slate,edge);
          line(ctx,122,y+22,212+23*i,y+22,white,5);
          panel(ctx,307,y+11,48,22,11,i===1?edge:cyan);
          dot(ctx,i===1?319:343,y+22,8,navy);
        }
      }
      break;
    }
    case 'scroll': case 'swipe': case 'flick':
      page(ctx,effect,t,id,action); break;
    case 'slider':case 'banner':case 'beam':case 'gain':case 'boost': {
      grid(ctx);
      const u=action==='release'?1:action==='drag'?phase(t,.13,.82):0;
      if(effect==='banner'){
        panel(ctx,63+176*u,164,203,92,19,slate,cyan);
        dot(ctx,92+176*u,206,13,gold);
        line(ctx,126+176*u,203,218+176*u,203,cyan,5);
        pointer(ctx,149+176*u,221);
      }else if(effect==='slider'){
        line(ctx,86,252,394,252,edge,9);
        line(ctx,86,252,148+184*u,252,cyan,9);
        dot(ctx,148+184*u,252,16,gold);pointer(ctx,148+184*u,252);
      }else if(effect==='beam'){
        dot(ctx,236,202,42,gold);
        line(ctx,349,390,296,328,cyan,13);
        if(action==='hold'||action==='drag')line(ctx,296,328,101+236*u,173,cyan,6);
        pointer(ctx,101+236*u,173);
      }else{
        const span=action==='raise'?66+66*t:effect==='gain'&&action==='slow'?66:132;
        line(ctx,240-span,233,240+span,233,gold,4);
        pointer(ctx,240+span*(2*phase(t,.13,.82)-1),233);
      }
      break;
    }
    case 'drag': case 'resize':
      windowGesture(ctx,effect,t,action); break;
    case 'shot': case 'rainbow':
      capture(ctx,effect,t,id,action); break;
    case 'tilt': case 'level':
      orientation(ctx,effect,t,id,action); break;
    case 'hud': case 'guide': case 'review': case 'menu': case 'flow':
      controls(ctx,effect,t,id,action); break;
    case 'click': case 'contact': case 'text': case 'aim': case 'light':
      press(ctx,effect,t,id,action); break;
    case 'pointer': case 'still': case 'jitter': case 'smooth': case 'lag':
    case 'jump': case 'playback': case 'centre': case 'fractional': case 'calibration':
      motion(ctx,effect,t,id,action); break;
  }
  ctx.restore();
}

function motion(c,effect,t,id,action){
  grid(c);
  const u=phase(t,.08,.84);
  if(effect==='fractional'&&id==='output-interpolation'){
    for(let i=0;i<=12;i++)dot(c,90+i*24,248,i%4===0?11:5,i%4===0?gold:cyan);
    pointer(c,90+24*Math.floor(u*12),248);
    return;
  }
  if(effect==='fractional'){
    // Four quarter movements are one illustrative whole cursor step.
    const count=action==='reverse'?Math.floor(3*(1-Math.abs(2*u-1))):Math.floor(u*4);
    for(let i=0;i<4;i++)panel(c,104+i*70,333,60,19,8,i<count?gold:edge);
    for(let i=0;i<2;i++)ring(c,150+180*i,229,18,i===1&&count===4?cyan:edge,4);
    pointer(c,count===4?330:150,229);
    return;
  }
  if(effect==='calibration'){
    const correction=phase(t,.25,.8);
    line(c,69,262,411,262,cyan,3);
    trail(c,1,p=>[70+340*p,262-(1-correction)*68+5*Math.sin(75*p)],gold);
    cross(c,240,262,48);
    return;
  }
  if(effect==='centre'&&id!=='inversion'){
    cross(c,240,263,55);
    pointer(c,...(t<.53?[105,174]:[240,263]));
    pulse(c,240,263,phase(t,.53,.96));
    return;
  }
  const fixed=effect==='still'||action==='lift';
  if(fixed||effect==='jitter'){
    cross(c,238,252,50);
    const wobble=p=>[238+28*Math.sin(33*p),252+19*Math.sin(55*p)];
    if(action==='shake'||effect==='jitter')trail(c,t,wobble,gold,3,Math.max(0,t-.23));
    pointer(c,...(fixed?[238,252]:wobble(t)));
    return;
  }
  if(id==='inversion'){
    line(c,236,148,236,368,edge);
    if(action==='swipe')pointer(c,90+280*u,252);
    else pointer(c,236,action==='raise'?252+105*u:action==='reverse'?357-200*u:252);
    return;
  }
  const path=p=>[81+296*p,id==='rotation'||id==='gyro-rotation'?252:300-87*p-46*Math.sin(p*Math.PI*2)];
  const raw=p=>{
    const [x,y]=path(p);
    return [x,y+Math.sin(65*p)*16];
  };
  const comparison=['smooth','lag','jump','playback'].includes(effect);
  const delayed=effect==='lag'||effect==='playback';
  const turn=p=>action==='reverse'?1-Math.abs(1-2*p):p;
  const source=turn(delayed?phase(t,.08,.59):u);
  if(comparison){
    const reference=effect==='smooth'?raw:path;
    trail(c,source,reference,gold,3);
    dot(c,...reference(source),8,gold);
  }
  let result=delayed?phase(t,effect==='playback'? .28 : .17,.94):u;
  if(action==='fast')result=phase(t,.08,.46);
  if(id==='acceleration'&&action==='slow')result*=.48;
  result=turn(result);
  if(effect==='jump'){
    const stop=.29;
    const resume=id==='sensor-step-limit'&&action!=='fast'? .46 : .76;
    result=u<stop?u:u<.71?stop:resume+(1-resume)*(u-.71)/.29;
    trail(c,Math.min(result,stop),path,cyan);
    if(result>=resume)trail(c,result,path,cyan,5,resume);
  }else trail(c,result,path,cyan);
  pointer(c,...path(result));
}

function orientation(c,effect,t,id,action){
  grid(c);
  const u=phase(t,.08,.87);
  if(effect==='tilt'&&id==='upward-aim'){
    // Elevation changes the reference. Axial twist alone stays at the same
    // elevation, even when the tip is nearly over the user's head.
    const angle=(action==='raise'?u:1)*84*Math.PI/180;
    const point=(a,r)=>[122+r*Math.cos(a),367-r*Math.sin(a)];
    const rad=Math.PI/180;
    arc(c,122,367,210,-90*rad,0,edge,7);
    arc(c,122,367,210,-90*rad,-60*rad,gold,12);
    for(const a of [40,60]){
      const r=a*rad;
      line(c,...point(r,184),...point(r,224),gold,3);
      c.fillStyle=gold;
      c.textAlign='center';
      c.font='bold 24px system-ui';
      c.fillText(a+'°',...point(r,249));
    }
    line(c,122,367,365,367,edge,4);
    line(c,122,367,...point(angle,185),cyan,10);
    dot(c,...point(angle,185),11,white);
    dot(c,122,367,15,gold);
    if(action==='twist'){
      const a=u*2.3;
      ring(c,334,262,49,edge,7);
      line(c,334,262,334+43*Math.sin(a),262-43*Math.cos(a),gold,9);
    }
    return;
  }
  const angle=action==='roll'||action==='twist'? .85*Math.sin(u*Math.PI) : 0;
  ring(c,240,265,130,edge,3);
  const dx=126*Math.cos(angle),dy=126*Math.sin(angle);
  line(c,240-dx,265-dy,240+dx,265+dy,gold,4);
  line(c,83,265,397,265,cyan,6);
  pointer(c,action==='point'||action==='slow'?134+197*u:240,265);
}

function page(c,effect,t,id,action){
  const horizontal=effect==='swipe'||action==='swipe';
  const u=phase(t,.08,.91);
  if(horizontal){
    const shift=422*u;
    article(c,0,-shift,cyan);
    article(c,0,422-shift,gold);
    line(c,103,271,164,271,white,9);
    line(c,103,271,128,245,white,9);
    line(c,103,271,128,297,white,9);
    return;
  }
  let distance=u*288;
  if(effect==='flick'||action==='flick')distance=540*(1-(1-u)**2);
  if(action==='reverse')distance=288*Math.sin(u*Math.PI);
  if(action==='slow')distance=u*(id==='fine-page'?82:136);
  if(action==='hold')distance=id==='fine-page'?0:t*300;
  if(action==='release'||action==='rest')distance=0;
  if(id==='flick')distance*=-1;
  if(id==='page-ramp'){
    if(action==='slow')distance=72*t;
    if(action==='scroll')distance=72+72*t+180*t*t;
    if(action==='reverse')distance=324+432*t-180*t*t;
  }
  if(id==='scroll-brake'||id==='relative-brake'){
    if(action==='scroll')distance=504*(t-.4*t*t);
    if(action==='hold')distance=101*t;
    if(action==='reverse')distance=-340*phase(t,.28,1);
  }
  article(c,distance,0,cyan);
  panel(c,426,119,7,278,3,edge);
  panel(c,423,133+(distance+540)*.181,13,58,6,gold);
  pointer(c,258,265);
}

function article(c,offset,x,accent){
  const first=Math.floor(offset/144);
  for(let i=first;i<first+4;i++){
    const y=117+i*144-offset;
    panel(c,x+56,y,342,128,15,slate);
    const highlight=i%3===0?accent:edge;
    panel(c,x+75,y+20,84,87,10,highlight);
    if(i%3===0)ring(c,x+117,y+63,21,navy,7);
    else line(c,x+98,y+83,x+135,y+45,navy,9);
    for(let k=0;k<3;k++)panel(c,x+181,y+25+28*k,[160,189,111][k],11,5,k===0?white:edge);
  }
}

function windowGesture(c,effect,t,action){
  grid(c);
  const u=action==='release'?1:action==='drag'?phase(t,.13,.82):0;
  const resizing=effect==='resize';
  const x=resizing?63:61+124*u,y=resizing?150:132+83*u;
  const w=resizing?187+138*u:209;
  panel(c,x,y,w,176,14,slate,cyan);
  line(c,x+2,y+43,x+w-2,y+43,cyan,3);
  for(let k=0;k<3;k++)panel(c,x+24,y+68+k*30,w-(k===2?106:52),12,6,edge);
  if(!resizing){pointer(c,x+w*.5,y+20);return;}
  const right=x+w;
  line(c,right-31,238,right+31,238,gold,7);
  for(const d of [-1,1])for(const vertical of [-1,1])
    line(c,right+31*d,238,right+17*d,238+14*vertical,gold,6);
}

function capture(c,effect,t,id,action){
  article(c,0,0,cyan);
  const u=['release','rest'].includes(action)?1:['hold','top-left'].includes(action)?0:phase(t,.08,.85);
  if(id==='screenshot'){
    if(u>0)panel(c,96,170,276*u,188*u,0,'#8dd7ff20',white);
    const x=96+276*u,y=170+188*u;
    line(c,x-22,y,x+22,y,white,3);
    line(c,x,y-22,x,y+22,white,3);
    return;
  }
  const point=p=>[96+276*p,264+94*Math.sin(p*Math.PI*2)];
  if(id==='shot-preview'&&action==='draw'){
    const top=u>=.75?170:Math.min(264,point(u)[1]),bottom=u>=.25?358:point(u)[1];
    if(276*u>=18&&bottom-top>=18)panel(c,96,top,276*u,bottom-top,2,'transparent','#61ff9c76',3);
  }else if(u===1){
    panel(c,96,170,276,188,3,'#39ffc416','#6cffa0',6);
    if(id==='shot-cursor'&&action!=='rest')pointer(c,224,232);
    return;
  }
  if(id==='shot-cursor')pointer(c,224,232);
  if(effect==='rainbow'){
    for(let i=0;i<64*u;i++)line(c,...point(i/64),...point(Math.min(u,(i+1)/64)),
      'hsl('+((210+320*i/64+80*t)%360)+' 95% 68%)',8);
  }else trail(c,u,point,gold,7);
  if(id==='shot-cursor')dot(c,...point(u),9,gold);
  else pointer(c,...point(u));
}

export function circlingPose(action,t){
  const u=phase(t,.1,.81), expand=action==='drag';
  return {end:action==='reverse'?2*u:action==='point'?u:action==='click'?0:1+u, k:expand?1+.4*Math.min(1,u*4):1};
}

function press(c,effect,t,id,action){
  const u=phase(t,.1,.81);
  if(id==='flow-circling'){
    const {end,k}=circlingPose(action,t), expand=action==='drag';
    const sweep=action==='reverse';
    const path=s=>[235+107*k*Math.cos(2*Math.PI*s),sweep?248:230+52*k*Math.sin(2*Math.PI*s)];
    c.save();
    c.fillStyle='#e9f8ff'; c.font='600 20px system-ui'; c.textAlign='center';
    c.fillText(sweep?'Another line':'Subject',235,237);
    if(sweep&&end>1.65){c.strokeStyle='#6bf9ad';c.lineWidth=3;c.strokeRect(122,216,226,56);}
    if(end>0)trail(c,end,path,'#69d5ff',4,Math.max(0,end-0.87));
    if(action==='slow'||(expand&&u>.83)){c.strokeStyle='#6bf9ad';c.lineWidth=3;c.strokeRect(235-113*k,230-58*k,226*k,116*k);}
    pointer(c,...path(end)); c.restore();
    return;
  }
  if(id==='recording-preview'){
    const colour=action==='point'?'#42cbff':action==='slow'?'#61f991':'#ff7829';
    const at=.45+.5*u, path=s=>[70+328*s,232+40*Math.cos(10*s)];
    trail(c,at,path,colour+'40',30,at-.43);
    trail(c,at,path,colour,7,at-.43);
    pointer(c,...path(at));
    return;
  }
  if(id==='bedtime-trail'){
    // Compress two hours into one beat. Keep the pointer itself at full contrast.
    const light=effect==='light'?1:action==='hold'?.3:action==='slow'?1-.7*u:1;
    const path=s=>[69+336*s,252+44*Math.sin(s*7.5)];
    const at=.55+.43*u, start=at-.52;
    c.save();
    c.globalAlpha=light;
    trail(c,at,path,'#3965ff40',33,start);
    trail(c,at,path,'#538aff',11,start);
    trail(c,at,path,cyan,4,start);
    c.restore();
    pointer(c,...path(at));
    return;
  }
  if(id==='cinematic-spells'||id==='spell-stats'){
    const path=v=>[233+97*Math.cos(9*v),247+64*Math.sin(15*v)];
    trail(c,u,path,'#538aff',6,Math.max(0,u-.29));
    const [x,y]=path(u);
    for(let i=0;i<36;i++){
      const a=i*2.4+u, r=(1+i%9)*(6+16*u);
      dot(c,x+Math.cos(a)*r,y+Math.sin(a)*r*.64,1+i%3,i%2?white:cyan);
    }
    if(id==='spell-stats'&&t>.15){
      panel(c,243,108,192,69,10,slate,edge);
      c.fillStyle=cyan;c.font='bold 15px system-ui';c.textAlign='left';
      c.fillText('Helix jet · GPT Astra',254,132);
      c.fillStyle=white;c.fillText('fps   CPU   GPU',254,157);
    }
    pointer(c,x,y);
    return;
  }
  if(id==='review-outline'){
    panel(c,94,170,280,156,8,slate,edge);
    for(let i=0;i<7;i++)line(c,120+(i%3)*9,193+i*18,205+(i*39)%55,193+i*18,i===3?cyan:edge,3);
    const a=-Math.PI/2+(u<.51?u-.16:.86-u)*16;
    if(u>.16&&u<.94){
      c.save();
      c.globalAlpha*=Math.min(1,(u-.16)*14,(.94-u)*12);
      c.beginPath();c.arc(316,245,36,0,Math.PI*2);c.strokeStyle='#76dfa481';c.lineWidth=1;c.stroke();
      for(let i=9;i>=0;i--){
        const b=a+i*(u<.51?-.07:.07);
        dot(c,316+36*Math.cos(b),245+36*Math.sin(b),2.6-.22*i,'#86e7a6');
      }
      c.restore();
    }
    return;
  }
  if(id==='recording-eight'){
    const path=v=>{
      if(v<.2)return [100+v*665,250];
      if(v<.62){
        const a=(v-.2)*2*Math.PI/.42;
        return [233+120*Math.sin(a),250+53*Math.sin(2*a)];
      }
      return [233+96*Math.sin(18*(v-.62)),250+57*Math.sin(29*(v-.62))];
    };
    const end=Math.min(.87,u), [x,y]=path(end);
    if(u<.98)trail(c,end,path,'#ff7548',4,Math.max(0,Math.min(end,u-.41)));
    const r=65*Math.max(0,Math.min(1,(u-.62)*10,(.93-u)*13));
    if(r>0)for(let i=0;i<6;i++){
      const point=k=>[x+r*Math.cos(u*9+k*Math.PI/3),y+r*Math.sin(u*9+k*Math.PI/3)];
      line(c,...point(i),...point(i+2),gold,2);
    }
    dot(c,x,y,7,'#ff7040');
    pointer(c,x,y);
    return;
  }
  if(id==='zone-play'){
    const x=152+169*u,y=258-66*Math.sin(Math.PI*u);
    dot(c,154,260,47,'#142649');
    dot(c,154,260,27,'#85a4f4');
    for(let i=0;i<5;i++){
      const phase=i*2.4+3*u,r=(12+7*i)*Math.sin(Math.PI*u);
      dot(c,x+r*Math.cos(phase),y+r*Math.sin(phase),3+i, i%2?white:cyan);
    }
    dot(c,x,y,13,white);
    pointer(c,x+3,y+3);
    return;
  }
  if(id==='outer-levels'){
    dot(c,240,250,117,white);
    for(let i=0;i<30;i++){
      const a=i*2.4+u*2,r=24+i*2.9;
      dot(c,240+Math.cos(a)*r,250+Math.sin(a)*r*.71,2+i%8,
          'hsl('+((310*u+21*i)%360)+' 78% 48%)');
    }
    dot(c,240,250,21,navy);
    pointer(c,240+112*Math.cos(u*6.28),250+103*Math.sin(u*6.28));
    return;
  }
  if(id==='nature-trail'||id==='trail-transitions'){
    const ivy=id==='nature-trail';
    const x=64+338*u;
    for(let i=0;i<=32*u;i++){
      const at=64+i*10.55,y=252+31*Math.sin(i*.19);
      if(ivy){
        dot(c,at,y,6,'#26643c');
        if(i%3===0)dot(c,at,y+(i%2?8:-8),8,'#90da74');
      }else dot(c,at,y,2+4*Math.sin(i*.4)**2,i>16?'#ff7540':cyan);
    }
    pointer(c,x,252+31*Math.sin(u*6.08));
    return;
  }
  if(id==='landing-aim'){
    grid(c);
    const start=73,goal=371;
    const x=action==='fast'?start+220*u:action==='point'?293+65*u:action==='slow'?358+13*u:goal;
    cross(c,goal,251,28);
    line(c,start,251,x,251,cyan,3);
    for(const mark of [73,183,293,330,358,366,371])if(mark<=x)dot(c,mark,251,4,gold);
    pointer(c,x,251);
    return;
  }
  if(effect==='light'||id==='touch-light'){
    const key=effect==='contact'?'press':action==='touch'?'touch':action==='click'?'touchAndPress':'press';
    const tint=id==='rainbow-shot'?'hsl('+((210+400*t)%360)+' 95% 68%)':
      action==='release'?edge:'rgb('+INPUT_LIGHTS[key].join(',')+')';
    ring(c,240,265,103,edge,12);
    dot(c,240,265,77,action==='lift'?slate:tint);
    if(action!=='lift'&&action!=='release')pulse(c,240,265,u,78,tint);
    return;
  }
  if(effect==='text'){
    for(let j=0;j<4;j++){
      const y=170+54*j;
      if(j===1&&action!=='point')panel(c,65,y-12,action==='drag'?12+318*u:action==='click'?109:330,45,8,'#206ca7');
      for(let k=0;k<3;k++)panel(c,77+110*k,y,88,21,6,j===1?white:edge);
    }
    pointer(c,94+(action==='drag'?259*u:0),234);
    return;
  }
  grid(c);
  if(id==='upward-aim'||id==='rotation'){
    line(c,79,252,402,252,cyan,5);
    pointer(c,96+268*u,252);
    return;
  }
  if(id!=='pointer-trail'||effect!=='click')cross(c,238,252,58);
  let x=238,y=252;
  if(effect==='aim'&&action!=='release'){
    x-=143*(1-u);
    y+=87*(1-u);
  }
  if(id==='op1-aim'&&action==='release'){
    x+=64*u;
    y-=29*u;
    line(c,238,252,x,y,gold,4);
    ring(c,238,252,10,gold,4);
    ring(c,x,y,12,cyan,5);
  }
  if(effect==='click'||effect==='contact'){
    const count=action==='triple'?3:action==='double'?2:1;
    if(id==='pointer-trail'){
      if(action==='touch'){
        const age=phase(t,.17,.54);
        if(age>0&&age<1){
          c.save();c.globalAlpha=1-age;
          line(c,x+7,y-6,x+15+age*8,y-11,cyan,3);
          line(c,x+15+age*8,y-11,x+14+age*8,y-6,cyan,2);
          line(c,x+14+age*8,y-6,x+21+age*8,y-9,cyan,2);c.restore();
        }
        pointer(c,x,y);return;
      }
      // The latest click replaces the previous mark. Leave the middle clear.
      const active=Math.min(count,Math.max(0,Math.floor((t-.17)*2*count)+1));
      if(active===1)pulse(c,x,y,phase(t,.17,.52),5,cyan);
      if(active>1){
        const age=phase(t,.17+(active-1)/count*.5,1);
        for(const side of [-1,1])for(let i=0;i<active;i++){
          const a=side*Math.PI/2;
          if(age<1)arc(c,x,y,28+14*i+32*age,a-.87,a+.87,cyan,5*(1-age*age));
        }
      }
      pointer(c,x,y);return;
    }
    for(let i=0;i<count;i++){
      const p=phase(t,.13+i*.23,.46+i*.23);
      pulse(c,x,y,p);
      if(count>1)dot(c,x+(i-(count-1)/2)*40,361,10,p>0?gold:edge);
    }
  }
  pointer(c,x,y);
}

function controls(c,effect,t,id,action){
  const u=phase(t,.1,.8);
  if(effect==='flow'){
    panel(c,78,195,324,140,70,slate,edge);
    dot(c,143,265,23,'#ff637a');
    for(let i=0;i<13;i++){
      const h=9+33*Math.abs(Math.sin(11*t+i*.57)*Math.sin(i*.25));
      line(c,196+i*13,265-h,196+i*13,265+h,cyan,7);
    }
    return;
  }
  if(id==='hud-backgrounds'||id==='calm-hud'){
    // The viewfinder crops the landscape only. The labels never move.
    const transition=action==='slow'?u:action==='rest'?1:0;
    const zoom=id==='calm-hud'?1+1.35*transition:1;
    for(let i=-1;i<=1;i++){
      const x=240+133*i,y=242+36*Math.abs(i);
      c.save();
      panel(c,x-61,y-76,122,152,18,['#427e89','#316481','#62547c'][i+1],null);
      c.clip();
      if(id==='hud-backgrounds')c.globalAlpha*=transition;
      const sun=x+19*zoom;
      dot(c,sun,y-37*zoom,13*zoom,'#ffe4a9');
      for(let n=-3;n<=3;n++){
        const hill=x+(n*39+4)*zoom;
        dot(c,hill,y+(66+16*Math.sin(3*i+n*2))*zoom,57*zoom,['#18453c','#0a3845','#35274a'][i+1]);
      }
      c.restore();
      panel(c,x-61,y-76,122,152,18,null,i===0?gold:edge,3);
      line(c,x-28,y+19,x+28,y+19,white,6);
      line(c,x-19,y+31,x+19,y+31,white,4);
    }
    return;
  }
  if(id==='nearest-hud'){
    const x=240,y=265,moving=action==='point'||action==='slow';
    const a=moving ? .305*u:0,r=123*(moving ? .69+.31*u:.69*u);
    const chosen=action==='slow'&&a>Math.PI/12?1:0;
    ring(c,x,y,123,edge,2);
    for(let i=0;i<12;i++){
      const theta=i*Math.PI/6,X=x+Math.sin(theta)*123,Y=y-Math.cos(theta)*123;
      panel(c,X-20,Y-17,40,34,9,i===chosen?'#644525':slate,i===chosen?gold:edge,i===chosen?4:2);
      line(c,X-7,Y,X+7,Y,i===chosen?white:edge,4);
    }
    line(c,x,y,x+Math.sin(a)*r,y-Math.cos(a)*r,cyan,4);
    dot(c,x+Math.sin(a)*r,y-Math.cos(a)*r,6,cyan);
    return;
  }
  if(id==='smooth-hud'){
    // Ethan asked to smooth only the live stretch of the highlight. The
    // same card remains lit, and the centre line follows the same motion.
    const x=240,y=265,swing=action==='point'||action==='slow';
    const aim=swing?Math.sin(Math.PI*u):0;
    const stretch=action==='slow'?aim:Math.round(aim*5)/5;
    ring(c,x,y,123,edge,2);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,px=x+Math.sin(a)*123,py=y-Math.cos(a)*123;
      panel(c,px-20,py-17,40,34,9,i?slate:'#644525',edge,2);
      line(c,px-7,py,px+7,py,i?edge:gold,4);
    }
    panel(c,x-24+6*stretch,y-144,48+18*stretch,42,13,null,white,5);
    line(c,x,y,x+20*aim,y-120,cyan,4);
    dot(c,x,y,6,cyan);
    ring(c,x+20*aim,y-120,9,cyan,4);
    return;
  }
  if(effect==='hud'){
    const travel=action==='lift'?1:action==='point'?u:action==='slow'?1-u*.42:0;
    const index=Math.min(2,Math.floor(travel*3));
    for(let i=0;i<3;i++){
      const x=54+i*128;
      const colour=index===i?gold:edge;
      panel(c,x,199,112,121,18,slate,colour,5);
      if(i===0)ring(c,x+56,258,26,colour,7);
      if(i===1)panel(c,x+33,236,46,46,5,null,colour,7);
      if(i===2)for(let j=0;j<3;j++)line(c,x+34,238+20*j,x+78,238+20*j,colour,6);
    }
    if(id==='held-hud-pointer')pointer(c,98+256*travel,288);
    return;
  }
  article(c,0,0,edge);
  const guide=effect==='guide';
  const x=guide?177:101,y=guide?107:143;
  const active=effect==='review'&&['shake','nod','circle'].includes(action)?1+(action==='shake'?-1:1)*Math.round(u):1;
  if(effect!=='menu'||u>.26){
    panel(c,x,y,259,224,16,navy,edge);
    for(let i=0;i<4;i++){
      const yy=y+21+i*49;
      if(!guide&&i===active)panel(c,x+11,yy-5,237,42,8,'#206ca7');
      dot(c,x+36,yy+16,9,i===active?gold:cyan);
      panel(c,x+61,yy+10,[117,161,103,139][i],12,6,white);
    }
  }
  if(effect==='menu')pointer(c,x-9,y-11);
}

function grid(c){
  for(let x=80;x<=400;x+=40)for(let y=144;y<=384;y+=40)dot(c,x,y,1.9,edge);
}

function pointer(c,x,y){
  c.beginPath();
  c.moveTo(x,y);
  for(const [dx,dy] of [[3,49],[15,38],[26,58],[38,52],[27,32],[44,30]])c.lineTo(x+dx,y+dy);
  c.closePath();
  c.fillStyle=white;
  c.fill();
  stroke(c,navy,4);
}

function cross(c,x,y,r){
  ring(c,x,y,r,edge,4);
  ring(c,x,y,r*.54,cyan,4);
  dot(c,x,y,7,gold);
  for(let i=-1;i<=1;i+=2){
    line(c,x+r*.81*i,y,x+r*1.2*i,y,cyan,4);
    line(c,x,y+r*.81*i,x,y+r*1.2*i,cyan,4);
  }
}

function pulse(c,x,y,u,r=8,colour=gold){
  if(u<=0||u>=1)return;
  c.save();
  c.globalAlpha*=1-u;
  ring(c,x,y,r+70*u,colour,8);
  c.restore();
}

function trail(c,u,path,colour,width=5,start=0){
  c.beginPath();
  c.moveTo(...path(start));
  for(let i=1;i<=64;i++)c.lineTo(...path(start+(u-start)*i/64));
  stroke(c,colour,width);
}

function panel(c,x,y,w,h,r,fill,border,width=3){
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  if(fill){c.fillStyle=fill;c.fill();}
  if(border)stroke(c,border,width);
}

function line(c,x,y,ex,ey,colour,width=5){
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(ex,ey);
  stroke(c,colour,width);
}

function arc(c,x,y,r,start,end,colour,width){
  c.beginPath();
  c.arc(x,y,r,start,end);
  stroke(c,colour,width);
}

function ring(c,x,y,r,colour,width){
  arc(c,x,y,r,0,Math.PI*2,colour,width);
}

function dot(c,x,y,r,colour){
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fillStyle=colour;
  c.fill();
}

function stroke(c,colour,width){
  c.strokeStyle=colour;
  c.lineWidth=width;
  c.stroke();
}

function phase(t,start,end){
  return Math.max(0,Math.min(1,(t-start)/(end-start)));
}

const navy='#0b1629',slate='#172c44',edge='#41617c',cyan='#65eaf4',gold='#ffca71',white='#f2f9ff';
