import {SENSE_CONTROL_ROLES} from './control-roles.mjs';
// The receiver owns behaviour. These panels sample the existing Debug feed.
// Examples have their own player and cannot send input or change a setting.
import {hasSensorAxis,thumbState} from './model.mjs';
import {channels,drawInstrument,firstScrollReading,quietSample} from './live-instruments.mjs';
import {openFilm,poster} from './films.mjs';

export const showDemo=f=>f.large||f.state==='on';
export const labels={
  intervals:'Steps checked',limited:'Shortened',over:'Over the limit',limit:'Limit',longest:'Biggest gap',used:'Time used for that step',
  gx:'Turn X',gy:'Turn Y',gz:'Turn Z',ax:'Force X',ay:'Force Y',az:'Force Z',speed:'Turn speed',gravity:'Force',quiet:'Steady sample',
  press:'Mouse button',touch:'Touch pad',tl:'Top left',tr:'Top right',bl:'Bottom left',br:'Bottom right',
  sensor:'Sensor',reports:'Reports',pointer:'Pointer moves',shift:'Last click shift',zero:'Gyro offsets',mean:'Average shift',clicks:'Taps measured',
  scrollX:'Sideways target',scrollY:'Vertical target',braking:'Braking',verticalLock:'Vertical lock',ignoredSideways:'Sideways strokes ignored',
  drag:'Dragging',follow:'Following',hud:'HUD open',paused:'Actions paused',recording:'Recording inputs',travel:'Pointer travel',path:'Pointer mode',
  elevation:'Tip angle',roll:'Wrist roll',gyroSteady:'Steady at receiver',guide:'Guide visible',swap:'Bottom keys swapped',
  hudKey:'HUD button',speechKey:'Agent Flow button',screenshotKey:'Screenshot button',lateDropped:'Late readings skipped',combined:'Moves combined',
  nod:'Nod speed',shake:'Sideways speed',inverted:'Up and down reversed',boost:'Sideways multiplier',phase:'Desk check',saved:'Calibration saved',heldMs:'Mouse button held',
};
const units={limit:' ms',longest:' ms',used:' ms',speed:'°/s',gx:'°/s',gy:'°/s',gz:'°/s',gravity:' g',ax:' g',ay:' g',az:' g',
  nod:'°/s',shake:'°/s',boost:'×',sensor:' Hz',reports:'/s',pointer:'/s',shift:' pt',mean:' pt',travel:' pt',scrollX:' lines/s',scrollY:' lines/s',elevation:'°',roll:'°',heldMs:' ms'};
const phases={checking:'Checking',waiting:'Waiting',checked:'Checked',retry:'Trying again later',mismatch:'Reading changed too much'};
export function reading(key,v){
  if(v==null)return '—';
  if(key==='phase')return phases[v]??'—';
  if(key==='path')return v==='direct'?'Direct':v==='tuned'?'Filtered':'—';
  if(typeof v==='boolean'){
    if(key==='touch')return v?'Touched':'Not touched';
    if(['press','tl','tr','bl','br','hudKey','speechKey','screenshotKey'].includes(key))return v?'Down':'Up';
    return v?'Yes':'No';
  }
  if(['intervals','over','limited','ignoredSideways','lateDropped','combined','clicks'].includes(key))return v.toLocaleString();
  if(key==='zero')return v.map(n=>n.toFixed(2)).join(' / ')+'°/s';
  if(!Number.isFinite(v))return '—';
  return v.toFixed(['pointer','reports','sensor','heldMs'].includes(key)?0:units[key]===' g'?2:1).replace(/^-0(?=\.0+$|$)/,'0')+(units[key]??'');
}

// Ethan wants to know what happened, including during holds longer than
// the visible history. Only count from an observed edge or give a lower bound.
const contacts={'top-left':'tl','top-right':'tr','bottom-left':'bl','bottom-right':'br'};
const roles=SENSE_CONTROL_ROLES.positions;
function buttonState(row,prior){
  const {press,swap,time}=row;
  row.hudKey=swap==null?null:row[contacts[swap?roles.speech:roles.hud]];
  row.speechKey=swap==null?null:row[contacts[swap?roles.hud:roles.speech]];
  row.screenshotKey=row[contacts[roles.circleScreenshot]];
  row.sinceDown=press===true&&(prior?.press===false||prior?.sinceDown===true);
  row.downTime=press===true?(prior?.downTime??time):null;
  row.heldMs=press===true?time-row.downTime:null;
  return row;
}

export function measurement({time,facts,packet,motionTime=time,press=null,touch=null,tl=null,tr=null,bl=null,br=null,
    usage,usageTime=time,pointerPath},prior){
  if(prior&&(time<prior.time||time-prior.time>500))prior=null;
  if(!Number.isFinite(motionTime)||time-motionTime>250)packet=null;
  const gyro=packet&&hasSensorAxis(packet,'gx')&&packet.gyroZero;
  const accel=packet&&hasSensorAxis(packet,'ax');
  const [gx,gy,gz]=['gx','gy','gz'].map((k,i)=>gyro?packet.imu[k]-gyro[i]:null);
  const [ax,ay,az]=['ax','ay','az'].map(k=>accel?packet.imu[k]:null);
  const speed=gyro?Math.hypot(gx,gy,gz):null,gravity=accel?Math.hypot(ax,ay,az):null;
  const rates=facts?.rates,g=facts?.pointerIntervals,settings=facts?.settings?.values;
  const gapEnabled=settings?.longGapProtection,path=usage?.pointerPath??pointerPath??facts?.pointerPath??null;
  const valid=g&&typeof gapEnabled==='boolean'&&g.limitUs===settings.maximumPointerStepMilliseconds*1000&&
    g.limited===(gapEnabled?g.over:0)&&path!=='tuned';
  const largest=valid&&g.total?g.longestUs/1000:null;
  // The mounted, gravity-corrected reference is already in the receiver's
  // axes. Wrist roll becomes ambiguous near vertical, so leave a gap there.
  const up=packet?.priorUp,rad=180/Math.PI;
  const elevation=up?Math.asin(Math.max(-1,Math.min(1,up[1])))*rad:null;
  const roll=up&&Math.hypot(up[0],up[2])>=.12?Math.atan2(up[0],up[2])*rad:null;
  const mounted=i=>gyro&&packet.poseAxes?Math.abs([gx,gy,gz]['xyz'.indexOf(packet.poseAxes[i])]):null;
  const compensating=settings?.orientationCompensation??facts?.options?.orientationCompensation;
  const boost=compensating===false||settings?.elevationGain===false?1:up&&settings?.elevationGain&&compensating?1/Math.max(.5,Math.hypot(up[0],up[2])):null;
  const d=facts?.deskCalibration,aim=facts?.op1Aim;
  // Only successive receiver reports prove movement or a stationary pointer.
  // Painting the same report twice must not manufacture a zero-distance step.
  const total=usage?.pointerTravel??null;
  const travel=total!=null&&prior?.total!=null&&total>=prior.total&&usageTime>prior.usageTime&&usageTime-prior.usageTime<=500?total-prior.total:null;
  return buttonState({time,present:!!(facts||packet||usage||press!=null||touch!=null||tl!=null||tr!=null||bl!=null||br!=null),
    early:facts?.earlyStart??null,
    intervals:valid?g.total:null,limited:valid?g.limited:null,over:valid?g.over:null,
    limit:valid?g.limitUs/1000:null,longest:largest,used:largest==null?null:gapEnabled?Math.min(largest,g.limitUs/1000):largest,gapEnabled,
    gx,gy,gz,ax,ay,az,speed,gravity,press,touch,tl,tr,bl,br,light:settings?.touchLight,
    quiet:quietSample(speed,gravity),gyroSteady:facts?.steadyReading??null,elevation,roll,
    sensor:rates?.sensorHz??null,reports:rates?.reportsPerSecond??null,pointer:rates?.pointerEventsPerSecond??null,
    nod:mounted(1),shake:mounted(5),inverted:facts?.touchFollow?.hasVerticalInversion??null,boost,
    zero:d?.known?d.zeroDps??null:null,saved:d?.saved??null,phase:d?.phase??null,
    shift:aim?.last??null,mean:aim?.mean??null,clicks:aim?.samples??null,
    total,usageTime,travel,path,follow:usage?.follow??null,drag:usage?.drag??null,hud:usage?.hud??null,
    recording:usage?.recording??null,paused:usage?.paused??null,lateDropped:usage?.lateDropped??null,
    combined:facts?.pointerCatchupCombined??null,swap:settings?.swapBottomKeys??null,guide:facts?.guideVisible??null,
    scrollX:usage?.scrollX??null,scrollY:usage?.scrollY??null,braking:usage?.braking??null,brakeReady:usage?.brakeReady??null,verticalLock:usage?.verticalLock??null,ignoredSideways:usage?.ignoredSideways??null},prior);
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
    if(changed){
      if('travel' in next){
        next.contactOnly=true;
        next.travel=next.scrollX=next.scrollY=null;
        buttonState(next,prev);
      }
      edges.push(next);
    }
  }
  return edges;
}

// Ethan wants one picture per card, then no sampling or painting until hover.
// The pop-out owns the same feed exclusively. No per-card timer or polling.
export function chartDemand(){
  const visible=new Set(),pending=new Set(),drawn=new WeakSet();
  let hover=null,selected=null,source;
  return {
    visible(card,yes){
      if(yes){visible.add(card);if(!drawn.has(card))pending.add(card)}
      else {visible.delete(card);pending.delete(card);if(hover===card)hover=null}
    },
    refresh(card){drawn.delete(card);if(visible.has(card))pending.add(card)},
    select(card){selected=selected===card?null:card;return selected},
    enter(card){hover=card},
    leave(card){if(!card||hover===card)hover=null},
    next(signal,expanded,frozen,blocked){
      if(source!==signal){
        source=signal;
        for(const card of visible)pending.add(card);
      }
      if(blocked||frozen)return null;
      if(expanded)return {active:expanded,stills:[]};
      const active=visible.has(selected)?selected:visible.has(hover)?hover:null;
      if(!active&&!pending.size)return null;
      if(active){pending.delete(active);drawn.add(active)}
      const stills=[...pending];pending.clear();
      for(const card of stills)drawn.add(card);
      return {active,stills};
    },
  };
}

// The title and the “what to look for” instruction are shared by both sizes.
// The live sentence describes the measured result separately from the example.
export const graphGuides={
  'recording-eight':['Figure eight to cast while recording','While recording, trace a brisk figure eight in either direction. Then try moving freely until you lift your thumb.'],
  'zone-play':['More to do in the Debug sky','Try clicking and dragging in the scene above the controls. Each world responds differently.'],
  'outer-levels':['Beyond the white room','Hold still in the Debug sky to travel beyond the white room. Move to play where you are.'],
  'flow-circling':['Agent Flow circling','During a recording, circle a word once. Widen the loop to update its screenshot.'],
  'recording-preview':['Preview trails in Agent Flow','Click the bolt, flame or leaf to try a trail while recording. Click it again for Auto.'],
  'bedtime-trail':['It’s your bedtime','See the same movement in daylight, near bedtime and after waking up.'],
  'spell-stats':['Show spell stats','Draw circles to see frame rate, timing and CPU use in the corner. Stop to clear the figures.'],
  'cinematic-spells':['Cinematic spells','Change direction briskly for a blue mouse spell. During recording, draw a brisk figure eight for a flame spell. Circle twice with the HUD open.'],
  'nature-trail':['Realivy mode','Open the HUD to see the leaves sway around the buttons. On Latest, the trail stays independent.'],
  'trail-transitions':['Trail transitions','Watch one trail turn into the next as you switch between the HUD, recording and aiming.'],
  'landing-aim':['Slowing down','Aim at a small button. Compare the pointer distance as you ease off after a fast move.'],
  'free-aim':['A fine correction','Move in a small, slow curve. Check that the pointer keeps moving through the turn and stops when you do.'],
  'slow-aim':['A slow start','Try a small, steady movement toward the edge of a button.'],
  'live-voice':['Recording light','Listen for changes in your voice and watch the light. The meter stays private.'],
  'voice-notice':['Speech button','Check for the recording light or a brief notice.'],
  'app-gestures':['Back and forth','Watch the left and mouse buttons stay down as you turn the Wand.'],
  'debug-shortcut':['Hold both buttons','Watch both lower buttons together. The mouse button stays up.'],
  'held-shortcuts':['Open Current app','Hold the left button until Home opens. Keep holding it and click the mouse button.'],
  'ink-exit':['Close the page','Double-click the HUD button while moving the pen. Check that Draw to Text closes without sending anything.'],
  'ink-screenshot':['Keep your draft','Write part of a word and use the screenshot shortcut. Check that you can finish your word.'],
  'ink-reader':['Check the preview','Write two words with a gap and a short pause between them. Check that both appear in order before you submit.'],
  'ink-history':['Keep a few attempts','Try a short word. Debug shows button presses and keeps the handwriting itself private.'],
  'move-hud':['Moving the menu','Drag a card with the Wand or mouse. Double-click to reset the HUD on this screen.'],
  'pause-hud':['Touch to pause HUD aim','Touch to hold your place. Reposition your wrist, then lift to continue.'],
  'switch-wands':['Wand in use','The graph shows the active Wand. Watch for its name to change after you release a button on the other Wand.'],
  'editor-history':['Back and forward in VS Code','Swipe sideways over a short file, then try a wide one. The graph shows the movement sent to the editor.'],
  'review-outline':['Review circle','In Review changes, turn the Wand in a circle. Follow the green tip as you change direction.'],
  'pause-review':['Pause review circles on touch','Touch for pointer control in Review changes or Stage files. Lift to navigate.'],
  'hud-transitions':['HUD transitions','Reach out past a button. Watch the outer buttons open and the one you reach lift.'],
  'hud-backgrounds':['HUD backgrounds','Turn the Home pictures on or off. Your ivy, trail and close-up choices stay the same.'],
  'calm-hud':['HUD close-ups','Open Home and compare how much of the landscape you see behind each label.'],
  'nearest-hud':['First HUD selection','Aim up and lean slightly right as you reach the ring. Compare the first choice with the same movement.'],
  'smooth-hud':['HUD highlight','Aim at a HUD item and lean slightly towards the next one. Watch the outline stretch as you move.'],
  'hud-aim':['Menu and hand movement','Aim at the same item at two sensitivities. Watch how far you need to move.'],
  'hud-follow-up':['What stays open','Release on Select All. The menu should stay open when the key goes up.'],
  'pulse-speed':['What drives the light','Watch the blue pulse while changing page speed. A button press alone doesn’t confirm recording.'],
  'better-taps':['Two touches, no click','Tap lightly twice without clicking. Try again with a small wobble.'],
  'update-room':['Input during updates','This shows the connection to the Receiver. The white room only appears for a change of version.'],
  'relative-brake':['Turn speed and page speed','Brake to a crawl and flick again. At a confirmed page end, flick back once.'],
  'scroll-brake':['Hand speed and page speed','Flick down, then ease back up. Look for Braking as the page slows down.'],
  'direct-scroll':['Hand movement and page travel','Hold the mouse button, move up, then stop. Direct stops sending movement. With Direct off, a flick keeps scrolling.'],
  'native-curve':["Scroll speed during one hold","Flick twice, pause, then move slowly the same way. Look for a faster target, then a slower one."],
  'pointer-trail':['Fast sweep, quiet aim','Try a sweep, then a single, double and triple click. The readout follows your input. Look at the desktop pointer to see the light.'],
  'press-point':['Click where you aimed','Press once on a small button. If your hand shifts, the tap still uses the spot you pressed. Compare with Mouse click accuracy.'],
  'op1-aim':["How far your click shifted","Tap once. A smaller shift means the click landed closer to your starting point."],
  'calibration-notice':['Desk check result','A new saved reading can show a confirmation. Restored or unchanged readings stay quiet.'],
  'desk-calibration':["Desk check and gyro readings","Rest the Wand on the desk. Leave the pad and buttons alone while the receiver checks the offsets."],
  'gyro-rotation':["When gravity can help","Hold steady for 40 ms. Gravity can help if you turn slower than 12° per second and the force stays between 0.96 and 1.04 g."],
  'upward-aim':["How high you’re pointing","The tip angle goes up to 90° then falls on either side. Move to the right as you come back down to check your aim."],
  'header-drag':["Dragging a window","Hold the title bar and move. Check that the window follows your pointer."],
  'control-drag':["Dragging a slider or scroll bar","Press a slider or scroll bar handle. Move it without scrolling the page."],
  'notification-drag':["Holding a notification","Hold a banner and move. Check when the button lifts."],
  'beam-drag':["Aiming the beam","Hold over the sky and move. Check for a drag here and the beam in the header."],
  'early-scroll':["When the scroll starts","Try a steady page scroll or a sideways swipe. Compare the last early decision with the usual 220 ms. This measures recognition, not when the app drew the page."],
  'elevation-gain':["Tip angle and sideways speed","Raise the tip and move sideways. The boost can reach 2× at 60°."],
  'single-resize':["Holding a resize handle","Press when a resize arrow appears. Move and check that the window resizes."],
  'scroll-direction-lock':["When sideways movements are ignored","Start vertically, then wobble sideways. Watch the lock and the count of ignored strokes. Release to start a sideways swipe."],
  'smooth-page':["Slow movement while scrolling","Hold and move slowly. Look for smaller steps on the page."],
  'smoothing':["Your hand and the pointer","Turn sharply and stop. Check how closely the pointer follows your hand."],
  'stillness':["What gets through","Move slowly left, then let your hand wobble up and down. Compare the pointer with the hand trace. A clear turn should take you in a new direction."],
  'filtering':["Which pointer controls are active","Direct uses the individual pointer controls. Filtered replaces them with its own settings."],
  'scroll-smoothing':["Turn speed and scroll speed","Hold and change speed quickly. Compare your hand speed with the scroll target."],
  'on-pad-double':['Two clicks on the pad','Watch for two button presses while your thumb stays on the pad. Try moving on the second press.'],
  'pad-free-double':["Two clicks off the pad","Click twice on the black strip just above the pad, within 300 ms. Look for two presses without touching the pad."],
  'scroll':["Holding the button to scroll","Press the black strip above the pad and move up or down. Keep your thumb off the pad."],
  'sensor-step-limit':["How often a step was shortened","Compare the biggest gap with the time used. The gold line marks your limit."],
  'drop-guard':["Lifting your thumb","Drag a window and release. Compare the small upward movement with how far the pointer actually travelled."],
  'jolt':["Movement around a click","Click once. Watch for a bump as you press and release. Did the pointer move too?"],
  'acceleration':["Slow and fast turns","Turn the same distance twice, slowly then quickly. Compare how far the pointer travels."],
  'native-triple':["Three clicks in one spot","Click three times. Look for three presses close together and little pointer movement."],
  'playback':["Movement after your hand stops","Move, then stop. Check if pointer travel continues after hand movement settles."],
  'rotation':["Wrist angle and screen level","Roll your wrist and move sideways. Check whether the pointer stays level. Roll is hard to measure near vertical."],
  'touch':["When the pointer follows","Touch to aim. Lift your thumb, keep moving and watch the pointer stop."],
  'drag':["Tap, hold and move","Tap once, then hold the second click and move. Keep your thumb on the pad."],
  'auto-click':["When your pointer stops","Aim at a target and stop. Watch the pointer distance drop to zero. Check the app for a click."],
  'guide':["Where the guide appears","Look at the top right of your screen. Press each key and check its position here."],
  'touch-light':["Touch and click colours","Touch the pad, press it, then press just above it. Compare the expected colour here with the light on the Wand."],
  'touch-centre':["Two taps without a click","Tap the pad twice. Look for two touches with the mouse button up throughout."],
  'hud-right-click':["Double-click the HUD button","By default this opens a shortcut menu from closed. V1 switches apps instead."],
  'screenshot':["Three clicks for a screenshot","Click three times. Look for the Mac’s selection crosshair."],
  'hud-colours':["Compare the menu colours","Open the Wand menu. See which key opened it and compare the highlight with the original palette."],
  'resume-hud':['Choose again','Change chats and let go. Off keeps you on Chat selection. On lets you point elsewhere when you touch the pad again.'],
  'parked-hud':["Aim after letting go","Release in the centre and touch the pad. With this off, move the desktop pointer. With it on, move the highlight and click to select."],
  'held-hud-pointer':["Pointer movement with the HUD open","Hold the HUD button and touch the pad. Watch the pointer and the selector separately."],
  'scroll-latch':["Scroll speed after you stop moving","Start scrolling. Hold the button and stop your hand. Check whether the scroll target stays above zero."],
  'fractional-steps':["Very small pointer movements","Move very slowly in one direction. Watch for small steps. Each step shows actual pointer travel."],
  'circle-shot':["Drawing a screenshot","Hold the screenshot key, draw and release. Look for the green outline on screen to confirm the save."],
  'shot-preview':["Preview screenshot area","Hold the screenshot key. Trace two sides of a box. Watch the faint border grow on screen, then brighten when the picture saves."],
  'shot-cursor':["Cursor at the starting point","With the cursor on, start at the detail you want to show. Draw around that spot."],
  'swap':["What the bottom keys do","Check the labels, then press each key to see which side lights up."],
  'flick':["The V1 flick and return","On V1, flick up and lower the Wand slowly. Watch the difference in speed."],
  'quiet-hold':["Following after release","Hold the mouse button still and release. Check if the pointer stops following."],
  'review-axis':["Nods and sideways shakes","In a VS Code review, nod for next or shake sideways for previous. Compare the two speeds."],
  'inversion':["Which way is up","Move the Wand up and down. When reversed, the pointer should move the other way."],
  'page-ramp':["Page speed in Codex and Chrome","Slow down and speed up again. The graph shows the speed the Wand asks for. Check the page for jumps."],
  'fine-page':["Start with a small step","Start slowly and keep holding. Check that the page starts with one small step."],
  'output-interpolation':["Reports and pointer moves","Move steadily. Compare the two rates. They can differ even when no moves were split."],
  'catchup':["Late moves combined","Watch the combined count. It rises when the receiver sends several late steps as one move."],
  'hud-touch':["Touch while aiming the HUD","With the HUD open, touch the pad to aim. Lift your thumb and watch the selector stop."],
  'rainbow-shot':["Screenshot line colour","Hold the screenshot key and draw. Look at the colour at the tip of the line."],
};

export function feedback(flag,rows){
  const r=rows.at(-1);
  const [title,look]=graphGuides[flag.id];
  const [short,detail]=r&&r.present!==false?observe(flag.id,rows,r):['No live input','Waiting for the Wand to send a reading.'];
  const inactive=flag.state==='inactive',paused=r?.paused&&flag.id!=='touch-light'&&flag.id!=='guide';
  const prefix=inactive?'Inactive':paused?'Actions paused':flag.state==='off'?'Off':null;
  return {title,look:inactive&&flag.reason?flag.reason:look,caption:prefix?prefix+' · '+short:short,
    message:[prefix,short,detail].filter(Boolean).join(' · ')};
}

function observe(id,rows,r){
  const val=k=>reading(k,r[k]);
  const hand=r.speed==null?'No turn reading':'Turning '+val('speed');
  const pointer=r.travel==null?'Waiting for movement data':r.travel===0?'Pointer still':'Pointer moved '+val('travel');
  const following=r.follow==null?'Follow state unknown':r.follow?'Following':'Follow stopped';
  const hud=r.hud==null?'HUD state unknown':r.hud?'HUD open':'HUD closed';
  const touch=r.touch==null?'Touch unknown':r.touch?'Touching':'Off the pad';
  const button=r.press==null?'Button unknown':!r.press?'Button up':r.heldMs>0?'Held '+(r.sinceDown?'':'≥')+duration(r.heldMs):'Button down';
  const target=scrollTarget(r);
  const drag=r.drag==null?'Drag state unknown':r.drag?'Dragging':'No drag';
  const presses=key=>{
    let n=0;
    for(let i=1;i<rows.length;i++)if(rows[i-1][key]===false&&rows[i][key]===true)n++;
    return n;
  };
  const count=(n,one,many)=>n+' '+(n===1?one:many);
  const taps=(key='press',one='press',many='presses')=>r[key]==null?'Waiting for input':
    !rows.some(row=>row[key]===false)?(key==='touch'?touch:'Button down'):count(presses(key),one,many)+' in view';
  switch(id){
    case 'sensor-step-limit':{
      if(r.intervals==null)return ['No gap data','Waiting for the direct pointer readings.'];
      if(!r.intervals)return ['No steps yet','Move the pointer to check the time between steps.'];
      const action=r.gapEnabled?'shortened':'over the limit';
      const hits=r.gapEnabled?r.limited:r.over;
      return [hits.toLocaleString()+' of '+r.intervals.toLocaleString()+' '+action,
        (hits*100/r.intervals).toLocaleString(undefined,{maximumSignificantDigits:3})+'% · Biggest gap '+val('longest')+' · Used '+val('used')];
    }
    case 'pointer-trail':return [pointer,button];
    case 'press-point':return [button, pointer+' · '+taps()];
    case 'op1-aim':return r.shift==null?[button,'Waiting for a measured tap.']:
      ['Last shift '+val('shift'),'Average '+val('mean')+' over '+count(r.clicks,'tap','taps')];
    case 'calibration-notice':
    case 'desk-calibration':return [phases[r.phase]??'No desk reading',r.zero?r.saved?'Using saved offsets':'Using unsaved offsets':'Waiting for offsets'];
    case 'gyro-rotation':return [r.quiet==null?'No steady reading':r.quiet?'Inside steady range':'Outside steady range',
      hand+' · Force '+val('gravity')+' · One sample can’t confirm an angle correction.'];
    case 'upward-aim':return r.elevation==null?['No tip angle','Wait for the Wand to find level.']:
      ['Tip '+val('elevation'),r.elevation>60?'Above 60° · Check that moving right still feels level.':
        r.elevation>40?'Between 40° and 60° · The direction depends on how you got here.':'At or below 40° · Level reference range'];
    case 'elevation-gain':return [r.boost==null?'No angle reading':'Sideways ×'+r.boost.toFixed(2),
      'Tip '+val('elevation')+' · Calculated from the angle and settings.'];
    case 'rotation':return [r.roll!=null?'Wrist roll '+val('roll'):r.elevation!=null?'Almost vertical':'No wrist angle',
      r.roll==null&&r.elevation!=null?'Gravity alone can’t tell which way is level.':hand];
    case 'inversion':return [r.inverted==null?'Direction unknown':r.inverted?'Up means down':'Up means up',
      hand+' · The receiver reports distance only, so check the direction on screen.'];
    case 'filtering':return [r.path==null?'Mode unknown':val('path')+' pointer',pointer];
    case 'touch':return [touch+' · '+following,pointer];
    case 'flow-circling':return [hand,pointer];
    case 'recording-preview':return [hand,pointer];
    case 'bedtime-trail':return [pointer,hand+' · The light changes with the time of day.'];
    case 'recording-eight': case 'zone-play': case 'outer-levels': case 'nature-trail': case 'trail-transitions': case 'spell-stats': case 'cinematic-spells':return [hand,pointer];
    case 'landing-aim':return [hand,pointer+' · Watch the last few steps as your hand slows.'];
    case 'free-aim':case 'slow-aim':case 'stillness':return [pointer,hand+' · '+following+' · See the movement summary for readings held still.'];
    case 'smoothing':return [pointer,hand+' · Compare the two traces as you stop.'];
    case 'fractional-steps':return [pointer,hand+' · Fractions left over between steps aren’t reported.'];
    case 'acceleration':return [hand,pointer+' · Compare the same turn at different speeds.'];
    case 'drop-guard':return [button+' · '+touch,hand+' · '+pointer];
    case 'jolt':return [button+' · '+pointer,hand+' · A still pointer alone can’t confirm a bump was blocked.'];
    case 'playback':return [pointer,hand+' · '+val('lateDropped')+' late readings skipped. No replay count is available.'];
    case 'catchup':return [r.combined==null?'No combined count':val('combined')+' moves combined',
      'Separate count of skipped readings · '+val('lateDropped')];
    case 'output-interpolation':return [r.pointer==null?'No pointer rate':'Pointer '+val('pointer'),'Reports '+val('reports')+' · Sensor '+val('sensor')];
    case 'auto-click':return [pointer,hand+' · Automatic clicks aren’t reported here.'];
    case 'quiet-hold':return [button+' · '+following,pointer];
    case 'update-room':return [val('reports')+' reports/s','A quiet sensor alone doesn’t indicate an update.'];
    case 'pulse-speed':return [target,button+' · Agent Flow key '+val('speechKey')+' · Light speed isn’t sampled here.'];
    case 'relative-brake':
    case 'scroll-brake':{
      const cue=r.braking?'Braking':r.brakeReady?'Ready · ease back gently':r.brakeReady==null?'No brake reading':
        !r.scrollY?'Flick up or down to start':'Start a vertical page scroll';
      return [cue,button+' · '+target+' · '+hand];
    }
    case 'direct-scroll':return [target,button+' · '+hand+' · Compare the vertical request with your hand speed.'];
    case 'native-curve':return [target,button+' · '+hand+' · This is the requested speed. The app controls the page.'];
    case 'scroll-direction-lock':return [r.verticalLock==null?'Lock unknown':r.verticalLock?'Locked up/down':'Free to turn',
      target+' · Sideways strokes ignored '+val('ignoredSideways')];
    case 'scroll':return [target,button+' · '+touch+' · '+drag];
    case 'scroll-latch':return [button+' · '+target,hand+' · Watch the target while your hand is still.'];
    case 'scroll-smoothing':return [target,hand+' · Compare the turn with the change in target speed.'];
    case 'smooth-page':return [target,button+' · The app shows the size of each step.'];
    case 'page-ramp':return [target,button+' · Compare the same small push in Codex or Chrome.'];
    case 'fine-page':return [target,button+' · Look for evenly spaced small steps.'];
    case 'early-scroll':{
      if(r.early)return [button,'Last early '+(r.early.vertical?'scroll':'swipe')+' · '+r.early.ms+' ms · '+r.early.beforeHold+' ms before the usual hold'];
      const first=firstScrollReading(rows);
      return [button,first?'First target seen after '+duration(first.heldMs)+' · '+target:
        target+(r.press&&!r.sinceDown?' · Press began before this view.':'')];
    }
    case 'flick':return [hand,'Flick recognition isn’t reported. Check for a scroll on screen.'];
    case 'review-axis':return ['Nod '+val('nod')+' · Shake '+val('shake'),'These are hand speeds. Check the selection in VS Code.'];
    case 'drag':return [drag+' · '+button,pointer+' · '+touch];
    case 'header-drag':case 'control-drag':case 'notification-drag':case 'beam-drag':case 'single-resize':{
      const targetName={'header-drag':'window','control-drag':'handle','notification-drag':'banner','beam-drag':'beam','single-resize':'window edge'}[id];
      return [drag+' · '+button,pointer+' · '+target+' · Check the '+targetName+' on screen.'];
    }
    case 'touch-light':return [thumbState(r.touch,r.press,r.light),'Expected from the two contacts. A recording can bring the red light back.'];
    case 'better-taps':
    case 'touch-centre':return [taps('touch','touch','touches'),button+' · '+touch+' · Check the pointer for centring.'];
    case 'on-pad-double':
    case 'pad-free-double':return [taps(),touch+' · '+button+' · The app decides what opens.'];
    case 'native-triple':return [taps(),pointer+' · Check the selection in the app.'];
    case 'screenshot':return [taps(),button+' · Check for the Mac’s selection crosshair.'];
    case 'guide':{
      const keys=['tl','tr','bl','br','touch','press'];
      return [r.guide==null?'Guide state unknown':r.guide?'Guide open':'Guide hidden',
        keys.filter(k=>r[k]).map(k=>labels[k]).join(' + ')||(keys.some(k=>r[k]==null)?'Waiting for all inputs':'All buttons up')];
    }
    case 'swap':return [r.swap==null?'Layout unknown':r.swap?'HUD right · Agent Flow left':'HUD left · Agent Flow right',
      'Bottom left '+val('bl')+' · Bottom right '+val('br')];
    case 'live-voice':case 'voice-notice':return ['Speech key '+val('speechKey'),'Look for red when recording starts.'];
    case 'app-gestures':return ['Left '+val('bl')+' · Mouse button '+val('press'),'Keep both down and move sideways, then back.'];
    case 'debug-shortcut':return ['Left '+val('bl')+' · Right '+val('br'),'Mouse button '+val('press')+' · Hold both for half a second.'];
    case 'held-shortcuts':return [taps('hudKey','HUD press','HUD presses'),'Click while you’re still holding the left button.'];
    case 'ink-exit':return [taps('hudKey','HUD press','HUD presses'),'Check that Draw to Text closes after the second release.'];
    case 'ink-screenshot':return [button,'Screenshot key '+val('screenshotKey')+' · Check that the draft stays open.'];
    case 'ink-reader':case 'ink-history':return [button+' · '+touch,'Check the preview in Draw to Text.'];
    case 'pause-hud':return [hud+' · '+touch,'Watch the highlighted button as you touch and lift.'];
    case 'switch-wands':return [button,'Release all controls before you switch. The next press on the new Wand works as usual.'];
    case 'editor-history':return [button+' · '+target,'Release over the editor. Check where the cursor goes in VS Code.'];
    case 'review-outline':return [hud+' · '+touch,'Look for the green circle at the edge of VS Code.'];
    case 'pause-review':return [hud+' · '+touch,'Watch the current change as you touch and lift.'];
    case 'hud-transitions':return [hud+' · HUD key '+val('hudKey'),'Move through the buttons to see which one lifts.'];
    case 'hud-backgrounds':return [hud+' · HUD key '+val('hudKey'),'Open Home to see the pictures behind the labels.'];
    case 'calm-hud':return [hud+' · HUD key '+val('hudKey'),'Look at the Home cards. The ivy stays in place.'];
    case 'nearest-hud':return [hud+' · HUD key '+val('hudKey'),'Only the first choice near the edge of an item changes. The same wrist movement reaches the ring.'];
    case 'smooth-hud':return [hud+' · HUD key '+val('hudKey'),'Compare the highlight with this on and off. The selection stays the same.'];
    case 'move-hud':case 'hud-aim':case 'hud-follow-up':
    case 'hud-colours':return [hud,'HUD key '+val('hudKey')+' · App key '+val('appKey')];
    case 'resume-hud':return [hud+' · '+touch,'HUD key '+val('hudKey')+' · '+pointer];
    case 'parked-hud':return [hud+' · '+touch,button+' · '+pointer];
    case 'hud-touch':return [hud+' · '+touch,'HUD key '+val('hudKey')+' · Check the selector in the HUD.'];
    case 'held-hud-pointer':return [hud+' · '+pointer,'HUD key '+val('hudKey')+' · '+touch];
    case 'hud-right-click':return [hud,taps('hudKey','HUD press','HUD presses')+' · Two taps from closed use the selected shortcut.'];
    case 'circle-shot':case 'shot-preview':case 'shot-cursor':case 'rainbow-shot':{
      const input=r.screenshotKey?'Screenshot key down':r.speechKey&&r.press?'Both buttons down':
        r.screenshotKey==null?'Key unknown':'Screenshot key up';
      const check={'shot-preview':'Faint green marks the area. Bright green confirms a save.','circle-shot':'Check the green outline for a saved image.','shot-cursor':'Check for the cursor at the start point.','rainbow-shot':'Look at the line on screen for its colour.'};
      return [input,hand+' · '+check[id]];
    }
  }
}

function duration(ms){
  return ms<1000?Math.round(ms)+' ms':(ms/1000).toFixed(1)+' s';
}

function scrollTarget({scrollX:x,scrollY:y}){
  if(x==null||y==null)return 'No scroll data';
  if(!x&&!y)return 'No scroll target';
  const axis=x&&y?'Diagonal':x?'Sideways':'Vertical';
  return axis+' target '+Math.hypot(x,y).toFixed(1)+' lines/s';
}

export function instruments(hint,controls){
  const demand=chartDemand(),cards=new Map(),series=[];
  let owner;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries)demand.visible(e.target,e.isIntersecting);
  });
  const dialog=document.createElement('dialog');
  dialog.className='instrument-stage';dialog.setAttribute('aria-labelledby','live-name');
  dialog.innerHTML=`<section><div class="live-heading"><h2 id="live-name"></h2><button aria-label="Close live view">×</button></div>
    <p class="live-note"></p><div class="live-heading"><span class="live-title"></span><span class="live-mode"></span><button class="freeze">Freeze</button></div>
    <p class="live-feedback"></p>
    <canvas width="1120" height="420" aria-hidden="true"></canvas><dl></dl>
    <p class="live-legend">Timelines show the last four seconds. A gap means a reading was missing. A very quick tap can fall between readings.</p>
    <p class="live-how"></p></section>`;
  document.body.append(dialog);
  const find=sel=>dialog.querySelector(sel),freeze=find('.freeze'),close=find('button');
  const mode=find('.live-mode'),graph=find('canvas'),note=find('.live-note'),message=find('.live-feedback');
  const set=(el,value)=>{if(el.textContent!==value)el.textContent=value};
  let focus,session,held=false,values=[];
  hint(close,'Go back to the feature flags.');
  hint(freeze,()=>held?'Resume live readings in this graph.':'Pause this graph. The Wand keeps working.');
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
    const status=feedback(f,series);
    set(mode,(signal?'Live inputs':'Waiting for a reading')+' · '+(f.state==='inactive'?'Inactive':f.state==='on'?'On':f.state==='off'?'Off':'Waiting for Wand'));
    set(note,status.look);
    set(message,status.message);
    for(const [k,el] of values)set(el,k==='heldMs'&&last[k]!=null&&!last.sinceDown?'≥'+reading(k,last[k]):reading(k,last[k]));
    drawInstrument(graph,f.id,series,{large:true,reduced:motion.matches||document.documentElement?.dataset?.wandStill==='1'});
  }
  const defaultLegend=find('.live-legend').textContent;
  function expand(node){
    focus=node;held=false;freeze.textContent='Freeze';
    const f=node.flag;
    controls?.(node,find('.live-heading'),close);
    find('h2').textContent=f.label;
    const status=feedback(f,[]);
    find('.live-title').textContent=status.title;
    note.textContent=status.look;
    message.textContent=status.message;
    find('.live-legend').textContent=f.id==='sensor-step-limit'?'A late reading can make the pointer jump. The gold line marks your limit. Turning protection off lets the whole step through, up to 50 ms.':defaultLegend;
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
    hint(chart,()=> 'Open the live readings for '+node.flag.name+'. You can freeze the graph without pausing the Wand.');
    hint(film,()=> 'Watch an example of '+node.flag.name+'. The demo leaves your settings alone.');
    // Keep the live readout quiet until asked, just like the help icon.
    chart.onclick=()=>expand(node);
    film.onclick=()=>openFilm(id,node.flag.label,hint,(header,close)=>controls?.(node,header,close));
    film.hidden=!showDemo(node.flag);
    const labelNode=slot.querySelector('span');
    labelNode.textContent='Live inputs';
    const entry={node,chart,film,labelNode,canvas:chart.firstChild,painted:false,state:node.flag.state};
    const {card}=node;
    cards.set(card,entry);
    // One pinned live graph at a time. Hidden and offscreen cards still
    // sleep. Selecting a graph does not change the feature's session value.
    card.tabIndex=0;
    card.setAttribute('aria-description','Select to keep this graph live. Select again to stop.');
    const select=()=>{
      const active=demand.select(card);
      for(const other of cards.keys()){
        other.classList.toggle('graph-selected',other===active);
        if(other===active)other.setAttribute('aria-current','true');
        else other.removeAttribute('aria-current');
      }
    };
    entry.select=select;
    card.addEventListener('click',event=>{
      if(event.target.closest('button,input,a,label,summary,[data-help]')||!window.getSelection()?.isCollapsed)return;
      select();
    });
    card.addEventListener('keydown',event=>{
      if(event.target===card&&!event.repeat&&['Enter',' '].includes(event.key)){event.preventDefault();select()}
    });
    card.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')demand.enter(card)});
    for(const event of ['pointerleave','pointercancel'])card.addEventListener(event,()=>demand.leave(card));
    observer.observe(card);
  }
  function sync(node){
    const entry=cards.get(node.card);
    if(!entry)return;
    if(entry.state!==node.flag.state){
      entry.state=node.flag.state;
      demand.refresh(node.card);
    }
    const {film}=entry;
    film.hidden=!showDemo(node.flag);
    if(!film.hidden&&!entry.painted){poster(film.firstChild,node.flag.id);entry.painted=true}
  }
  function paint(card,history){
    const {node,canvas,labelNode}=cards.get(card),id=node.flag.id;
    set(labelNode,feedback(node.flag,history).caption);
    drawInstrument(canvas,id,history,{reduced:motion.matches||document.documentElement?.dataset?.wandStill==='1'});
  }
  function tick(read,signal){
    const plan=demand.next(signal,dialog.open&&focus?.card,held,!!document.querySelector('dialog[open]:not(.instrument-stage)'));
    if(!plan){if(!held){owner=null;series.length=0}return}
    const raw=read();
    if(owner!==plan.active||raw.session!==session||!raw.facts||raw.time-series.at(-1)?.time>500)series.length=0;
    const latest=measurement(raw,series.at(-1));
    for(const card of plan.stills){sync(cards.get(card).node);paint(card,[latest])}
    if(!plan.active)return;
    owner=plan.active;session=raw.session;
    const edges=contactEdges(raw.rows,raw.inputs,series.at(-1),latest);
    series.push(...edges,buttonState(latest,edges.at(-1)??series.at(-1)));
    while(series.length>1&&series[0].time<raw.time-4000)series.shift();
    if(dialog.open)plot();
    else {sync(cards.get(owner).node);paint(owner,series)}
  }
  function restoreSelection(id){
    const entry=Array.from(cards.values()).find(item=>item.node.flag.id===id);
    if(entry&&!entry.node.card.classList.contains('graph-selected'))entry.select();
  }
  return {tick,attach,sync,restoreSelection};
}
