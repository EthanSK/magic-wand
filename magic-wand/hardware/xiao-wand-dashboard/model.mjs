// Hardware-independent wire protocol and display state. No device access.
// Read by app.mjs and the dashboard tests. — author unverified; GPT-6.1 Sol
import {INPUT_LIGHTS,TOUCH_LIGHT_COPY,SENSE_CONTROL_ROLES,senseRolePin,sensePinRole,sensePositionPin} from './control-roles.mjs';
export {senseRolePin,sensePinRole};
export const BUTTONS = [
  // Ethan: "They no longer have specific fingers, just have them like one,
  // two, and three going left to right." Visible names are numbers only.
  // wand-v1 keys are legacy wire channels (thumb=D8, index=D9, middle=D10),
  // not fingers; keep them for compatibility. Previously named by finger.
  // control was Middle, Bottom and Top before Ethan's 2026-10-30 rename.
  {key:'middle', name:'1', position:'left', control:'HUD button', role:'HUD', pin:'D10', printed:'10', colour:'#edc96d'},
  {key:'thumb', name:'2', position:'centre', control:'Mouse button', role:'Mouse', pin:'D8', printed:'8', colour:'#78b9fa'},
  {key:'index', name:'3', position:'right', control:'Speech button', role:'Recording', pin:'D9', printed:'9', colour:'#f27c88'},
];
// `firmware` arrives as the board's name with punctuation removed by Wand Receiver
// (wand-sense-14 -> wandsense14). null when the packet doesn't say.
export function firmwareNumber(packet) {
  const m=/^wandsense(\d{1,6})$/.exec(packet?.firmware ?? '');
  return m ? Number(m[1]) : null;
}
// Firmware 14 (R58 key holder) moved the mouse button from D8 to D6. D8 is now the
// OP1 resting contact, which is closed at rest; on firmware 13 that read as a held
// mouse button and blocked wireless updates. The wire channel (thumb) is unchanged,
// so only the visible pin label depends on the firmware. BUTTONS keeps the original
// three-switch pins because pin-plan.json and firmware 13 still use them.
const direct=SENSE_CONTROL_ROLES.directWired;
export const directWiring=firmware=>firmware>=direct.minimumFirmware ? direct : null;
export function inputColour(name){
  const rgb=INPUT_LIGHTS[name];
  return Array.isArray(rgb)?'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join(''):null;
}
export function positionsForFirmware(positions,firmware,calibration=null){
  if(!positions||!directWiring(firmware))return positions;
  const keys=Object.keys(direct.positions),allowed=new Set(Object.values(direct.positions));
  const valid=calibration && keys.every(key=>allowed.has(calibration[key])) && new Set(keys.map(key=>calibration[key])).size===keys.length;
  return Object.fromEntries(keys.map(position=>[position,valid?calibration[position]:direct.positions[position]]).map(([position,pin])=>
    [position,{pin,fitted:true,hasCurrentAssignment:true,evidence:'user-identified',minimumFirmware:direct.minimumFirmware}]));
}
export const buttonPin = (button, firmware) => directWiring(firmware)
  ? ({thumb:direct.mouse,index:direct.positions['top-left'],middle:direct.positions['bottom-left']})[button.key]
  : button.key==='middle' && firmware>=17 ? 'D2' : button.key==='thumb' && firmware!==null && firmware>=14 ? (firmware>=15?'D0':'D6') : button.pin;
// The firmware to label pins for. Packets say it directly. With no packet (wand
// asleep, or the page opened before the first one), a received pin report is
// evidence of firmware 14 or later, which introduced them; without this a reload
// during sleep showed the stale D8 mouse label next to the R58 panel.
export const labelFirmware = (packetFirmware, hasPinReports, previous=null) => packetFirmware ?? previous ?? (hasPinReports ? 14 : null);

// Ethan’s "(Bad)" list. Add only a flag he actually rejected, with his
// specific reason. Group, search, name and hover text all follow this entry.
// A default-off choice alone says nothing about whether a flag was bad.
const BAD_REASONS = Object.freeze({
  smoothPageScroll:'The old version sent sideways swipes as page scroll. At an edge or with no room to scroll, you lost trackpad-style Back and Forward. Sideways gestures now work the same in both modes.',
  pointerSmoothing:'Aiming felt further behind your hand with the extra averaging.',
  pointerOutputInterpolation:'Spreading a movement over several steps felt less responsive.',
  pointerCatchup:'You felt the pointer keep moving after your hand stopped. This combines late steps. The cause of the trailing movement was never confirmed.',
  touchToAimHUD:'You wanted to aim the HUD with its button alone. Requiring a second finger on the pad got in the way.',
  rainbowScreenshot:'You disliked the changing colours and preferred a single sky-blue line.'
});

// Only a delay in the indicated interaction earns the badge. Additional
// arithmetic or a different route alone does not imply a wait.
// Ethan wants to see how much delay and when, even in More. A rise,
// a smoothing time and an ignored movement are not cumulative timers. — GPT-6.3 Astra
const DELAYS = Object.freeze({
  tinyShakeSmoothing:['≈20 ms · tiny reversals','Only a shaky axis trails your hand. Steady movement, drags and click recognition do not wait.'],
  steadyAim:['Variable · small reversals','A small change of direction can disappear entirely. There is no timer. This replaces Tiny shake smoothing and Holding still detection.'],
  pointerSmoothing:['8 ms · averaging','The pointer follows a rolling average. It can trail a turn. Tiny shake smoothing can also affect that turn.'],
  pointerOutputInterpolation:['Up to 3 ms · output','The last part of a step can arrive later, even after movement has been smoothed. Play back late movement replaces this.'],
  holdingStillDetection:['Up to 60 ms · restart','The Wand checks for a consistent direction after a stop. A brisk movement passes immediately. This replaces Tiny shake smoothing.'],
  pointerFiltering:['2–8 ms · variable response','Fast movement gets less smoothing. Small movements also have to overcome a movement threshold, so there is no fixed total. This replaces the direct pointer controls.'],
  pointerPlayback:['Up to 50 ms · late steps','Only late steps can queue. The Wand plays them at double speed. This replaces Catch up late movement and Output-rate smoothing.'],
  buttonJoltGuard:['50 / 10 / 70 ms · clicks','Motion is ignored for 50 ms after a press, 10 ms instead on the second press to drag, and 70 ms after release. The Wand discards those shakes. It never plays them back.'],
  heldScrolling:['220 ms · hold decision','A clear scroll can start earlier. Slow movement can need more travel. The hold starts at the press, so click protection runs inside that time.'],
  tapToClick:['200 ms · settled aim','An automatic click normally waits for a pause. A qualifying fast stop can click sooner. The pointer keeps moving normally.'],
  heldScrollSmoothing:['40 ms · speed averaging','The Wand averages movement before deciding the scroll speed. A second flick can then ease into the new speed.'],
  smoothPageScroll:['90 ms · extra flick','The added speed builds while the page is already moving. This replaces Native scroll curve. Release still stops scrolling immediately.'],
  nativeScrollCurve:['80 ms · extra flick','Hold the button, scroll up or down and flick again the same way without letting go. Only the extra speed ramps up. The first flick, turns, sideways swipes and release stay the same.']
});

export function featureHint(flag){
  const heading=flag.state==='on'?'On':flag.state==='off'?'Off':flag.state==='inactive'?'Inactive':'Waiting for the receiver';
  const timing=flag.delay ? (flag.state==='on'?'':flag.selected?'When active · ':'If on · ')+flag.delay.badge : '';
  return [heading+' · '+flag.label,timing,flag.reason,flag.bad,flag.note,flag.delay?.detail,flag.processingPath].filter(Boolean);
}

// Sonnet 5.5 drafted these hover explanations; code limits verified by GPT-6.1 Sol. Timing and rotation updates by GPT-6.3 Astra.
export const FEATURE_PROCESSING_PATHS = {
  "pointerSmoothing": "ON: longer path · smooths Sense movement with an 8 ms average. OFF uses the current rate.",
  "pointerOutputInterpolation": "ON: longer path · splits output into smaller steps over a 2 ms ramp (3 ms expiry). OFF posts immediately. The delay is intentional.",
  "upwardAim": "Above 60°, the Wand gradually relies more on wrist rotation. Near the ceiling it follows twist alone. Start lower, then raise the Wand. Starting straight up gives it no reliable reference. No extra wait.",
  "gyroRotation": "ON tracks each calibrated report and corrects gently during quiet motion. OFF uses gravity alone about 10 times a second. Neither delays the pointer. Near the ceiling, Pointing upwards can keep following wrist turns.",
  "steadyAim": "ON: different path · small reversals cancel on each axis. No timer. A tiny correction back the other way can be absorbed.",
  "screenshotCursor": "Same movement path · ON asks macOS to include the real pointer in the selected area.",
  "tinyShakeSmoothing": "ON averages tiny reversals over 40 ms. OFF passes them straight through.",
  "holdingStillDetection": "ON: longer path · checks small motion against averaged evidence and short windows (up to 60 ms for small restarts). OFF passes pointer rates through. Brisk motion passes straight away.",
  "pointerFiltering": "ON: different path · uses the older Puck averaging and intent filter. OFF converts Sense movement directly. Both still compute gesture and click evidence.",
  "pointerAcceleration": "ON: longer path · applies a slow/fast gain curve. OFF uses constant gain. It does not wait.",
  "heldScrollSmoothing": "ON: longer path · averages scroll rates over 40 ms before the stroke classifier. OFF uses the current rate. V3 only.",
  "pointerPlayback": "ON: longer path · keeps accepted pointer steps in order and spaces out late bursts. Releasing touch or changing actions cancels pending movement.",
  "pointerCatchup": "ON: different path · combines overdue steps already in one delivery into one net move. OFF delivers each step. It does not clear OS or Bluetooth queues or add a timer wait.",
  "orientationCompensation": "ON keeps left and right level as you roll your wrist. OFF follows the board axes, so moving sideways can also move the pointer up or down. Neither waits.",
  "touchToMove": "ON: different path · skips pointer output while untouched. OFF allows movement without pad touch.",
  "touchToAimHUD": "ON: different path · blocks HUD navigation while untouched. OFF allows it without touch. The pointer touch setting is separate.",
  "nativeDragging": "ON: different path · allows native mouse drag after target classification. OFF suppresses dragging.",
  "heldScrolling": "ON: different path · resolves the scroll target and sends holds as wheel events. OFF sends allowed holds as normal dragging.",
  "flickScroll": "ON: longer path · runs the V1 flick classifier. OFF bypasses flick behavior. No effect in V3.",
  "quietMouseHold": "ON: longer path · checks for a quiet hold on older follow controls. OFF skips that stop action. Not used on touch-owned follow.",
  "tapToClick": "ON: different path · enables automatic stop-to-click. OFF uses manual mouse clicks. Movement conversion is the same.",
  "reviewAxisGestures": "ON: different path · chooses nod/shake instead of the existing review circles. Applies only in review.",
  "wandGuide": "Same movement path · ON shows an instruction panel. Movement processing does not change.",
  "verticalInversion": "Same movement path · ON reverses vertical direction from the adopted mounting. OFF is normal.",
  "touchLight": "Same movement path · ON shows touch and click colours even while actions are paused. OFF restores the usual mode light.",
  "touchRecenter": "Same movement path · ON watches touch double taps for the centre command. OFF skips that command.",
  "hudRightClick": "Same movement path · ON treats a closed-HUD double press as a native right click. OFF: the double press only closes.",
  "nativeScrollCurve": "ON adds 34%, 63%, 84% and 100% of the extra speed over four 20 ms wheel ticks. OFF restores the immediate jump. The app still owns sideways swipes. Turn off Smooth scrolling to compare.",
  "smoothPageScroll": "ON adds smaller page steps and a speed transition. OFF restores the wheel and Fine scroll steps. Sideways swipes are independent.",
  "finePageScroll": "ON: longer path · Splits slow vertical scrolling into smaller steps after the first line. Faster scrolling and sideways swipes stay the same.",
  "rainbowScreenshot": "Same movement path · ON changes the drawing colours. OFF uses a single cyan line.",
  "circleScreenshot": "Same movement path · Hold the top-left key, draw any stroke and release to save its bounds.",
  "automaticCalibration": "Same movement path · ON checks all three gyro axes while the Wand rests. Off keeps the last calibration.",
  "singleHoldResize": "ON checks the front window edge before scrolling, even over a web page. OFF leaves the second press available to drag. Same pointer speed.",
  "op1Aim": "Same movement path · ON measures ordinary taps on the Mac. It never delays or redirects the click.",
  "nativeTripleClick": "Same movement path · ON marks the third click for the app. No extra wait.",
  "screenshotTripleClick": "Same movement path · ON treats a triple mouse-button click as the native screenshot selector. OFF omits that shortcut. HUD screenshot remains.",
  "pointerDuringHUD": "ON: different path · allows pointer output during held HUD selection if touch allows. OFF suppresses it. No intentional wait.",
  "sustainedScroll": "ON: different path · in V3, keeps wheel speed while still and held. OFF uses held angular-rate scrolling.",
  "fractionalPointer": "ON: longer path · carries a direct-pointer remainder under 1 movement unit per axis until whole units form. OFF drops each step's fraction. No timer or queue.",
  "longGapProtection": "ON: different path · caps each movement step at the chosen maximum (25 ms default). OFF uses the accepted input interval (1–50 ms). It does not drop old packets or wait.",
  "buttonJoltGuard": "ON uses the same movement path with extra checks around each click. OFF lets the pointer follow button jolts.",
  "swapBottomKeys": "Same movement path · ON sends bottom-left to Agent Flow and bottom-right to HUD. OFF is the original: bottom-left HUD, bottom-right Agent Flow."
};

// Display Ethan's feature flags from applied receiver facts. Missing or stale
// facts stay unknown; a saved choice never substitutes for effective behavior. — GPT-6.1 Sol
// Ethan's offset arrow lives in fixed board coordinates. A right-handed
// orthographic view shows the rate being subtracted, independent of pose.
// A dot or cross distinguishes a vector pointing straight at or away from us.
export function gyroOffsetArrow(rates) {
  if(!Array.isArray(rates)||rates.length!==3||!rates.every(v=>Number.isFinite(v)&&Math.abs(v)<=10))return null;
  const [x,y,z]=rates,n=Math.hypot(x,y,z);
  const degrees=rates.map((v,i)=>'XYZ'[i]+' '+(v<0?'−':v>0?'+':'')+Math.abs(v).toFixed(3)).join('   ');
  const u=n?32*Math.sqrt(0.5)*(x-y)/n:0;
  const v=n?32*(x+y-2*z)/Math.sqrt(6)/n:0;
  const length=Math.hypot(u,v);
  // Positive X points down-right and positive Y down-left, with Z up.
  // The camera is on the negative diagonal in this right-handed frame.
  const kind=n===0?'zero':length>=6?'arrow':x+y+z<0?'toward':'away';
  return {degrees,kind,length,angle:Math.atan2(v,u)*180/Math.PI};
}

export function receiverFeatures(actions,ageMs=0){
  const facts=actions?.features;
  const available=actions?.available===true&&facts&&Number.isFinite(ageMs)&&ageMs>=0&&ageMs<3000;
  const live=available&&actions.ready===true&&actions.connected===true;
  const sense=live&&facts.device==='sense',direct=sense&&actions.pointerPath==='direct';
  // Ethan: promote to the main switches, relegate to More. Placement and
  // selection are independent. Historical controls stay searchable in More.
  const large=new Set(['native-curve','op1-aim','desk-calibration','rotation','gyro-rotation','upward-aim','stillness','single-resize','tiny-shake','jolt','sensor-step-limit','steady-aim','filtering']);
  const older=new Set(['fine-page','flick','quiet-hold','output-interpolation','playback','catchup','scroll-smoothing','review-axis','inversion']);
  const playback=sense&&facts.settings?.values?.pointerPlayback===true;
  const stillness=facts?.settings?.values?.holdingStillDetection??facts?.directPointerStillnessRejection;
  const fractional=facts?.settings?.values?.fractionalPointer!==false;
  const steady=direct&&fractional&&facts.settings?.values?.steadyAim===true;
  const rotation=(facts?.settings?.values?.orientationCompensation??facts?.options?.orientationCompensation)===true;
  const rotationNeeds=[];
  if(!rotation)rotationNeeds.push('Rotation compensation');
  if(!facts?.deskCalibration?.known&&!facts?.settings?.values?.automaticCalibration)rotationNeeds.push('Automatic calibration');
  const rotationReason=gyro=>{
    const needs=gyro&&!facts?.settings?.values?.gyroRotation?[...rotationNeeds,'Gyro rotation']:rotationNeeds;
    return [needs.length?'Turn on '+needs.join(' and ')+'.':'',!facts?.deskCalibration?.known?'Set the Wand on the desk until calibration finishes.':''].filter(Boolean).join(' ');
  };
  const keys={'native-curve':'nativeScrollCurve','op1-aim':'op1Aim','desk-calibration':'automaticCalibration','smooth-page':'smoothPageScroll','single-resize':'singleHoldResize','native-triple':'nativeTripleClick','gyro-rotation':'gyroRotation','upward-aim':'upwardAim','steady-aim':'steadyAim','shot-cursor':'screenshotCursor','tiny-shake':'tinyShakeSmoothing',smoothing:'pointerSmoothing','output-interpolation':'pointerOutputInterpolation',stillness:'holdingStillDetection',filtering:'pointerFiltering',catchup:'pointerCatchup',playback:'pointerPlayback',rotation:'orientationCompensation','hud-touch':'touchToAimHUD',flick:'flickScroll','review-axis':'reviewAxisGestures',guide:'wandGuide',touch:'touchToMove',drag:'nativeDragging',scroll:'heldScrolling',acceleration:'pointerAcceleration','scroll-smoothing':'heldScrollSmoothing','quiet-hold':'quietMouseHold','auto-click':'tapToClick',inversion:'verticalInversion','touch-light':'touchLight','touch-centre':'touchRecenter','hud-right-click':'hudRightClick',screenshot:'screenshotTripleClick','fine-page':'finePageScroll','circle-shot':'circleScreenshot','rainbow-shot':'rainbowScreenshot','held-hud-pointer':'pointerDuringHUD','scroll-latch':'sustainedScroll','fractional-steps':'fractionalPointer','sensor-step-limit':'longGapProtection',jolt:'buttonJoltGuard',swap:'swapBottomKeys'};
  const flag=(id,label,value,note='',inactive=false)=>{
    const setting=keys[id],control=facts?.settings,inverted=id==='auto-click';
    const selected=control?.values?.[setting],baseline=control?.defaults?.[setting];
    if(typeof selected==='boolean')value=inverted?!selected:selected;
    const state=(!live&&!(available&&typeof selected==='boolean'))||typeof value!=='boolean'?'unknown':!live||inactive?'inactive':value?'on':'off';
    const reason=!available?'Waiting for the receiver':!live?'Applies when the Wand connects.':!setting?'Fixed mounting direction for this wand.':!control?.sessionSupported?.includes(setting)?'Needs receiver session controls':
      !sense&&inactive?'This feature needs a Sense Wand.':
      !direct&&['smoothing','stillness','output-interpolation','tiny-shake','steady-aim','acceleration','sensor-step-limit','fractional-steps'].includes(id)?'Turn off Pointer filtering to use the direct pointer controls.':
      id==='desk-calibration'&&inactive?control.unavailable?.[setting]||'Waiting for calibration controls from the Wand.':
      id==='flick'&&inactive?'Flick scrolling needs Control V1. This Wand uses V'+facts.controlVersion+'.':
      id==='auto-click'&&inactive?'Stop to click needs Control V2 or later.':
      ['quiet-hold','touch-light'].includes(id)&&inactive?(id==='quiet-hold'?'Touch to move uses the pad to stop following.':'Turn on Touch to move to see the light on contact.'):
      ['scroll-latch','scroll-smoothing'].includes(id)&&inactive?'This scroll control needs Control V3.':
      ['smooth-page','native-curve','fine-page'].includes(id)&&!pageScrolling?(facts.controlVersion!==3?'Page scrolling needs Control V3.':control.values?.heldScrolling===false?'Turn on Hold to scroll first.':'Turn on Keep scrolling while held first.'):
      id==='op1-aim'&&actions?.paused?'Resume actions to measure a tap':
      id==='op1-aim'&&!contextual?'Needs Hold to scroll on a touch wand':
      id==='single-resize'&&!contextual?'Needs Hold to scroll on a touch wand':
      id==='single-resize'&&control.values?.nativeDragging===false?'Turn on dragging first':
      id==='native-triple'&&control.values?.screenshotTripleClick===true?'Inactive while Screenshot triple-click is on':
      id==='native-triple'&&native!==true?'Needs native mouse clicks on a touch wand':
      smooth&&id==='native-curve'?'Inactive while Smooth scrolling is on':
      id==='fine-page'&&control.values?.smoothPageScroll===true?'Inactive while Smooth scrolling is on':
      ['gyro-rotation','upward-aim'].includes(id)&&inactive?rotationReason(id==='upward-aim'):
      id==='stillness'&&stillness&&!steady&&control.values?.tinyShakeSmoothing?'Holding still detection takes priority. Turn it off to use Tiny shake smoothing.':
      id==='steady-aim'&&!fractional?'Needs Fractional pointer movement':
      steady&&['stillness','tiny-shake'].includes(id)?'Inactive while Steady aim is on':
      ['shot-cursor','rainbow-shot'].includes(id)&&control.values?.circleScreenshot===false?'Needs Draw to screenshot':
      id==='tiny-shake'&&stillness?'Holding still detection takes priority. Turn it off to try Tiny shake smoothing. Your choice is kept.':playback&&['catchup','output-interpolation'].includes(id)?'Inactive while Play back late movement is on':(control.sessionSelectable?.includes(setting)?undefined:control.unavailable?.[setting])??(inactive?'Inactive in this control setup':'');
    const bad=BAD_REASONS[setting],timing=DELAYS[setting];
    const delay=timing && {badge:timing[0],detail:timing[1]};
    return {id,label:bad?'(Bad) '+label:label,bad,delay,state,processingPath:FEATURE_PROCESSING_PATHS[setting],selected:typeof selected==='boolean'?(inverted?!selected:selected):undefined,defaultValue:typeof baseline==='boolean'?(inverted?!baseline:baseline):undefined,inverted,note,large:large.has(id),older:!bad&&older.has(id),setting,canToggle:available&&(control?.sessionSelectable??control?.sessionSupported?.filter(key=>!control.unavailable?.[key]))?.includes(setting)===true&&typeof control?.values?.[setting]==='boolean',reason,sessionOnly:control?.sessionOnly?.includes(setting)===true};
  };
  const native=sense?facts.nativeMouseDrag:undefined,touch=sense?facts.touchFollow?.required:undefined,contextual=sense&&facts.hasContextualMouseHold===true;
  const dragLabel=!live?'Hold to drag':contextual?'Tap + hold second click to drag':'Single hold to drag';
  const scrollLabel=!live?'Hold to scroll':contextual?'Hold to scroll · scroll areas':'Double click + hold to scroll';
  const smooth=facts?.settings?.values?.smoothPageScroll===true;
  const pageScrolling=sense&&facts.controlVersion===3&&facts.settings?.values?.sustainedScroll!==false&&facts.settings?.values?.heldScrolling!==false;
  const zero=sense?facts.deskCalibration:null;
  const auto=facts?.settings?.values?.automaticCalibration;
  const motionNotice=zero?.known===false && typeof zero.motionNotice==='string'?zero.motionNotice:'';
  const calibrationNote=motionNotice || (!sense?'Connect a touch-pad Sense wand to check calibration.':
    !zero?'Waiting for calibration status.':
    !auto?(zero.saved?'Off. Using the last saved calibration.':'Off. No saved calibration for this wand.'):
    zero.phase==='checking'?'Calibrating… Leave the wand on the desk.':
    !zero.known?'Not calibrated. Set the wand on a desk and take your finger off the pad.':
    !zero.saved?'Using this calibration, but it couldn’t be saved.':
    zero.phase==='mismatch'?'Reading changed too much. Kept the previous calibration.':
    zero.phase==='checked'?'Calibrated on the desk. Saved for this wand.':
    zero.phase==='retry'?'Kept your calibration. Waiting for a steady reading.':
    'Using saved calibration. Checks again when the wand rests on a desk.');
  const aim=facts?.op1Aim;
  const aimNote=!sense?'Connect a touch-pad Sense wand.':actions.paused?'Resume actions to compare clicks.':
    !contextual?'Turn on Hold to scroll to compare short taps.':
    !facts?.settings?.values?.op1Aim?'Compare your aim at the press with the click sent to the Mac. Your clicks stay the same.':
    !aim?.samples?'Aim at a small target and tap once. Waiting for a short click…':
    'Last '+aim.last.toFixed(1)+' pt · Average '+aim.mean.toFixed(1)+' pt · '+aim.samples+(aim.samples===1?' tap':' taps')+
      (aim.legacy?(Number.isFinite(aim.early)?' · From rest contact '+aim.early.toFixed(1)+' pt':' · No separate rest edge'): ' · One switch signal');
  const flags=[
    flag('op1-aim','Mouse click accuracy',facts?.settings?.values?.op1Aim,aimNote,!contextual||actions?.paused===true),
    flag('desk-calibration','Automatic calibration',auto,calibrationNote,!sense||!facts?.settings?.sessionSelectable?.includes('automaticCalibration')),
    flag('gyro-rotation','Gyro rotation',facts?.settings?.values?.gyroRotation,'Tracks wrist turns as you move. Uses gravity to correct the angle only after at least 40 ms of quiet readings.',!sense||!rotation||zero?.known!==true),
    flag('upward-aim','Pointing upwards',facts?.settings?.values?.upwardAim,'Keep left and right steady when you point towards the ceiling. Turn off to compare the original rotation tracking.',!sense||!rotation||facts?.settings?.values?.gyroRotation!==true||zero?.known!==true),
    flag('single-resize','Single hold to resize',facts?.settings?.values?.singleHoldResize,'Hold and drag a window edge or divider. If the handle is hidden, click once and hold the second click.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('native-curve','Native scroll curve',facts?.settings?.values?.nativeScrollCurve,'Flick again in the same direction to speed up. The extra speed builds over 80 ms instead of arriving all at once. Same first step, top speed, turns and release. Pages use wheel events. Sideways swipes let the app scroll or go Back and Forward. Smooth scrolling overrides this trial.',!pageScrolling||smooth),
    flag('smooth-page','Smooth scrolling',facts?.settings?.values?.smoothPageScroll,'Uses smaller page steps at low speeds. Flick again to speed up. Release to stop.',!pageScrolling),
    flag('steady-aim','Steady aim',facts?.settings?.values?.steadyAim,'Reduces wobble while aiming slowly. Small reversals can feel sticky. Replaces Holding still detection and Tiny shake smoothing.',!direct||!fractional),
    flag('tiny-shake','Tiny shake smoothing',sense?facts.settings?.values?.tinyShakeSmoothing:undefined,'Softens small shakes. As you move faster, the pointer follows your hand more closely.',!direct||steady||stillness===true),
    flag('smoothing','Pointer smoothing',sense?facts.directPointerSmoothing:undefined,'Uses an 8 ms movement average to soften hand jitter. Adds a small delay to aiming.',!direct),
    flag('output-interpolation','Output-rate smoothing',sense?facts.pointerOutputInterpolation:undefined,'Spreads each new pointer step into smaller steps. Trial: up to 3 ms added delay, no prediction; late steps are discarded.',!direct||playback),
    flag('stillness','Holding still detection',sense?facts.directPointerStillnessRejection:undefined,'Keeps tiny hand wobble from moving the pointer. Small deliberate restarts may need up to 60 ms; larger movement passes immediately.',!direct||steady),
    flag('filtering','Pointer filtering',sense&&['direct','tuned'].includes(actions.pointerPath)?actions.pointerPath==='tuned':undefined,'Uses Puck smoothing for small movements. The pointer can feel steadier but slower to respond. Bypasses direct pointer controls.'),
    flag('acceleration','Speed response',facts?.settings?.values?.pointerAcceleration,'Move slowly for fine control or faster to travel farther. Turn off for the same sensitivity at every speed.',!direct),
    flag('scroll-smoothing','Scroll-speed smoothing',facts?.settings?.values?.heldScrollSmoothing,'Averages held-scroll speed over 40 ms. Off: the scroll classifier uses each new angular rate directly.',facts?.controlVersion!==3),
    flag('native-triple','Native triple-click',facts?.settings?.values?.nativeTripleClick,'Click three times in the same spot. The app decides what to select. Off sends ordinary clicks.',!sense||native!==true||facts?.settings?.values?.screenshotTripleClick===true),
    flag('catchup','Catch up late movement',sense?facts.pointerCatchup:undefined,'Combines steps more than 25 ms late in the same delivery into one move. Adds no wait.',playback),
    flag('playback','Play back late movement',sense?facts.settings?.values?.pointerPlayback:undefined,'Plays late pointer steps in order at double speed. Can add up to 50 ms of waiting. Overrides catch-up and output smoothing.',!sense),
    flag('rotation','Rotation compensation',facts?.options?.orientationCompensation,'Keeps the pointer, HUD and scrolling upright when you roll the Wand. Turn this on to use Gyro rotation.'),
    flag('touch','Touch to move',touch,'Touch the pad to move the pointer. Lift to stop. When off, the pointer follows without touch.'),
    flag('hud-touch','Touch to aim HUD',sense?(facts.touchToAimHUD??touch):undefined,'Touch the pad to move the HUD selection. When off, you can aim without touching the pad.'),
    flag('drag',dragLabel,native,!live?'Allows normal dragging when connected. The live wand reports which hold gesture applies.':contextual?'Click, then hold the second press to drag or select, including over scroll areas. A first hold also drags a proven non-scroll target. Off: holds do not drag. Release to drop.':'Hold the mouse button to drag; release to drop. Off: holds do not drag.'),
    flag('scroll',scrollLabel,sense?(contextual||facts.hasDoubleClickHoldScroll):undefined,!live?'Allows held scrolling when connected. The live wand reports which hold gesture applies.':contextual?'On: a first hold scrolls over a scroll area. Off: holds use normal dragging. Release stops.':'Click, then hold the second press and move the wand to scroll. Release stops.'),
    flag('flick','Flick scrolling · V1',facts?.options?.flickScroll,'In Control V1, flick up then lower slowly to scroll up. No buttons needed.',facts?.controlVersion!==1),
    flag('quiet-hold','Quiet hold stops follow',facts?.options?.quietMouseHold,'While following, hold the mouse button still then release to stop following. Kept off with touch to move.',sense&&touch===true),
    flag('auto-click','Stop to click',typeof facts?.manualClickApplied==='boolean'?!facts.manualClickApplied:undefined,'Automatically clicks when pointer movement settles. Off: use the mouse button to click.',facts?.controlVersion===1),
    flag('review-axis','Nod/shake review gestures',facts?.options?.reviewAxisGestures,'In VS Code review, nod up/down for next and shake sideways for previous. Replaces review circles.'),
    flag('guide','Wand Guide',facts?.guideVisible,'Shows wand controls in a small panel at the top right.'),
    flag('inversion','Vertical inversion',sense?facts.touchFollow?.hasVerticalInversion:undefined,'Off matches the adopted wire-side-up mounting. On reverses up and down for a session comparison.'),
  ];
  const fixed=(id,label,value,note,inactive=false)=>flags.push(flag(id,label,value,note,inactive));
  fixed('touch-light',TOUCH_LIGHT_COPY.label,facts?.settings?.values?.touchLight,TOUCH_LIGHT_COPY.note,!touch);
  fixed('touch-centre','Touch double-tap to centre',sense&&touch,'Two short touch-pad taps centre the pointer. Held mouse/HUD actions suppress this gesture.');
  fixed('hud-right-click','HUD double-click to right-click',typeof native==='boolean'?true:undefined,'Double-click the HUD button from closed for a normal right-click. With the HUD open, double-click closes it.');
  fixed('screenshot','Screenshot triple-click',typeof native==='boolean'?true:undefined,'Three mouse-button clicks enter screenshot selection. Screenshot HUD controls are also available.');
  fixed('held-hud-pointer','Pointer while HUD is held',sense&&touch,'Touching the pad still moves the pointer while the widgets HUD is open. Holding the HUD key keeps selection mode open.');
  fixed('scroll-latch','Keep scrolling while held',Number.isInteger(facts?.controlVersion)?facts.controlVersion===3:undefined,'In V3 a stroke sets scroll speed; holding still continues it. Another stroke changes it; release stops.',facts?.controlVersion!==3);
  fixed('fractional-steps','Fractional pointer movement',sense&&typeof native==='boolean'?true:undefined,'On keeps fractions until they form a whole step. Off truncates every direct pointer step and loses tiny motion. Switching clears the remainder; no timer or replay queue.',!direct);
  fixed('sensor-step-limit','Long-gap protection',sense&&typeof native==='boolean'?true:undefined,'Limits jumps after a late reading. By default, a 50 ms gap counts as 25 ms.',!direct);
  fixed('jolt','Button jolt guards',facts?.settings?.values?.buttonJoltGuard,'Reduces pointer movement when you press and release the button and between clicks. Helps keep a double-click in one spot.');
  fixed('fine-page','Fine scroll steps',facts?.settings?.values?.finePageScroll,'With Smooth scrolling off, splits slow scrolling into pixels after the first wheel step.',!pageScrolling||smooth);
  fixed('circle-shot','Draw to screenshot',facts?.settings?.values?.circleScreenshot,'Hold the top-left key and draw any shape. Release to save the rectangle around the whole stroke.',!sense);
  fixed('shot-cursor','Show cursor in Wand screenshots',facts?.settings?.values?.screenshotCursor,'Include the Mac pointer if it’s inside the area you draw with the top-left button. The pointer stays where you start drawing.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('rainbow-shot','Rainbow screenshot line',facts?.settings?.values?.rainbowScreenshot,'Off draws in cyan. The line fades when the result appears. Green means saved. An orange cross means the screenshot failed.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('swap','Swap bottom keys',facts?.settings?.values?.swapBottomKeys,'Off: bottom-left HUD, bottom-right Agent Flow. On: bottom-left Agent Flow, bottom-right HUD.');
  const gap=flags.find(row=>row.id==='sensor-step-limit');
  gap.parameter={setting:'maximumPointerStepMilliseconds',label:'Max step (ms)',value:facts?.settings?.values?.maximumPointerStepMilliseconds,minimum:1,maximum:50};
  // Stable order within each group. Switching a trial must never move its card.
  const rank=flag=>flag.id==='native-curve'?-2:flag.id==='op1-aim'?-1:flag.large?0:flag.bad?3:flag.older?2:1;
  flags.sort((a,b)=>rank(a)-rank(b)||Number(b.defaultValue===true)-Number(a.defaultValue===true));
  // These are processing explanations, not invented on/off runtime flags.
  // Actual independently switchable features remain above. — GPT-6.1 Sol
  const processing=[
    'Delays only apply to the movement shown. Pointer smoothing can combine with output smoothing. Click protection overlaps the hold decision. An extra flick changes speed while scrolling is already underway.',
    'Pointer smoothing averages all direct movement over 8 ms. Tiny shake smoothing works separately on small reversals, one axis at a time.',
    'Steady aim checks left and right separately from up and down. It replaces Holding still detection and Tiny shake smoothing while on.',
    'Holding still detection can stop movement entirely. It takes priority over Tiny shake smoothing. Both leave click and gesture detection separate.',
    'Calibration, mounting direction, sensitivity and the continuous speed-response curve still shape movement. Fractional movement is retained before whole-count mouse steps.',
    'V3 held scrolling has its own 40 ms wheel-speed average. Click and gesture classifiers keep their own evidence; these are separate from pointer-output smoothing.',
    'Catch up late movement sums overdue steps already in a transport delivery. Fresh steps remain immediate; it does not remove OS or Bluetooth delays.',
    'Output-rate smoothing is the optional 3 ms interpolation trial, not a faster sensor. With all three output options off, each accepted step goes straight to the pointer. Late or cancelled interpolation is discarded.'
  ];
  const rate=(key,suffix)=>typeof facts?.rates?.[key]==='number'?`${Math.round(facts.rates[key])} ${suffix}`:'Unknown';
  const calibration=live&&zero?.known&&Array.isArray(zero.zeroDps)&&zero.zeroDps.length===3&&
    zero.zeroDps.every(v=>Number.isFinite(v)&&Math.abs(v)<=10)?zero:null;
  return {live:!!live,available:!!available,flags,processing,calibration,motionNotice,summary:live?`Live receiver · Control V${facts.controlVersion??'?'}`:available?'Receiver available · Waiting for wand':'Waiting for live receiver state',
    rates:live?`Sensor: ${rate('sensorHz','Hz')} · Motion reports: ${rate('reportsPerSecond','/s')} · Pointer events: ${rate('pointerEventsPerSecond','/s')}`:'Motion rate unknown'};
}

// R58 key holder inputs on firmware 14 (prototypes/sense-r58.json is the wiring record).
// source 'report': the board's `Ein` pin reports, read from Wand Receiver's log by
//   bridge.py. `active` is the level that means closed, pressed or touched: switches
//   use pull-ups (closed reads 0); the DFRobot touch output drives the pin high (1).
// source 'wire': a wand-v1 button channel, because D9 and D10 are not in pin reports.
// Order is the card layout: centre click, touch, then keys as they sit physically.
export const R58_INPUTS = [
  {pin:'D6', group:'click', name:'Press contact', trace:'Press D6', source:'report', active:0, colour:'#78b9fa'},
  {pin:'D8', group:'click', name:'Resting contact', trace:'Resting D8', source:'report', active:0, colour:'#9bd7b8'},
  {pin:'D4', group:'touch', name:'Touch sensor', trace:'Touch D4', source:'report', active:1, colour:'#c9a7f5'},
  {pin:'D0', group:'key', name:'Upper left', trace:'Key D0', source:'report', active:0, fitted:false, colour:'#edc96d'},
  {pin:'D9', group:'key', name:'Upper right', role:'Speech', trace:'Key D9', source:'wire', key:'index', fitted:false, colour:'#f27c88'},
  {pin:'D10', group:'key', name:'Lower left', role:'HUD', trace:'Key D10', source:'wire', key:'middle', fitted:false, colour:'#edc96d'},
  {pin:'D1', group:'key', name:'Lower right', trace:'Key D1', source:'report', active:0, fitted:true, colour:'#edc96d'},
];
export const R58_TRACE_ORDER = ['D6','D8','D4','D0','D1','D9','D10'];
// Replacement physical positions and evidence belong to replacement-keys.json.
// Ethan's “two OP1 data wires” are electrical contacts, not two click gestures.
export const REPLACEMENT_INPUTS = [
  {pin:'D6',group:'click',name:'Rest contact',trace:'Rest D6',source:'report',active:0,colour:'#9bd7b8'},
  {pin:'D0',group:'click',name:'Press/click contact',trace:'Press D0',source:'report',active:0,colour:'#78b9fa'},
  {pin:'D4',group:'touch',name:'Touchpad',trace:'Touch D4',source:'report',active:1,colour:'#c9a7f5'},
  ...['D7','D8','D9','D10'].map(pin=>({pin,group:'key',name:pin,trace:`Key ${pin}`,source:'report',active:0,colour:'#edc96d'})),
];
export const observedRestContact = pin => ['D7','D8'].includes(pin)?pin:null;
export const inputsForFirmware = (firmware,observedRest=null) => {
  if(directWiring(firmware))return [
    {pin:direct.mouse,group:'click',name:'Mouse button',trace:`Click ${direct.mouse}`,source:'report',active:direct.mousePressed,colour:'#78b9fa'},
    {pin:direct.touch,group:'touch',name:'Touchpad',trace:`Touch ${direct.touch}`,source:'report',active:1,colour:'#c9a7f5'},
    ...Object.values(direct.positions).map(pin=>({pin,group:'key',name:pin,trace:`Key ${pin}`,source:'report',active:0,colour:'#edc96d'})),
  ];
  if(!(firmware>=15))return R58_INPUTS;
  if(firmware>=SENSE_CONTROL_ROLES.mouse.optionalRestFromFirmware)
    observedRest=SENSE_CONTROL_ROLES.mouse.rest;
  // Only firmware 19 used D5; later builds retain Ethan's physically wired D6.
  // Found and fixed by GPT-6.1 Sol.
  const bottomRight=sensePositionPin('bottom-right',firmware)??'D6';
  const inputs=firmware>=17?REPLACEMENT_INPUTS.map(input=>input.pin==='D10'?{...input,pin:'D2',name:'D2',trace:'Key D2'}:input.pin==='D6'?{...input,pin:bottomRight,group:'key',name:bottomRight,trace:`Key ${bottomRight}`,colour:'#edc96d'}:input.pin==='D9'?{...input,role:'Unassigned'}:input):REPLACEMENT_INPUTS;
  return observedRestContact(observedRest)?inputs.map(input=>input.pin===observedRest?{...input,group:'click',name:'Observed rest contact',trace:`Rest ${observedRest}`,colour:'#9bd7b8'}:input.pin==='D6'&&firmware<17?{...input,name:'Firmware rest contact',trace:'FW rest D6'}:input):inputs;
};
export function contactsForFirmware(firmware,observedRest=null) {
  if(directWiring(firmware))return {press:direct.mouse,rest:null};
  const mouse=SENSE_CONTROL_ROLES.mouse;
  if(firmware>=mouse.optionalRestFromFirmware)return {press:mouse.press,rest:null};
  return firmware>=15?{press:mouse.press,rest:observedRestContact(observedRest)??'D6'}:{press:'D6',rest:'D8'};
}
// Actual pin reports remain visible even without an assigned app command. — GPT-6.1 Sol
function reportedInput(pin,inputs){
  return {active:0,...(inputs.find(input=>input.pin===pin)??{pin,group:'unknown',name:'Unknown command'}),source:'report'};
}
// No additional GPIO reads: unsampled/reserved pins remain explicitly unknown.
export function rawGPIO(levels,firmware,fresh,positions=null,observedRest=null,calibration=null){
  const inputs=inputsForFirmware(firmware,observedRest);
  positions=positionsForFirmware(positions,firmware,calibration);
  return Array.from({length:11},(_,n)=>{
    const pin=`D${n}`,value=levels?.[pin],input=value?reportedInput(pin,inputs):inputs.find(i=>i.pin===pin&&i.source==='report');
    if(!input)return {pin,level:'Not sampled',changes:'—',meaning:'Not sampled',active:null};
    if(!fresh||!value)return {pin,level:'Unknown',changes:'—',meaning:input.name,active:null};
    const active=input.group==='unknown'?null:value.level===input.active;
    const position=Object.entries(positions??{}).find(([,entry])=>entry.pin===pin)?.[0]?.replaceAll('-',' ');
    const meaning=input.group==='unknown'?input.name:input.group==='touch'?(active?'Touched':'Not touched'):input.group==='click'?(directWiring(firmware)?`Mouse button ${active?'pressed':'released'}`:`${input.name} ${active?'closed':'open'}`):position?`${position[0].toUpperCase()+position.slice(1)} key ${active?'closed':'open'}`:`Key wire ${active?'closed':'open'} · position unverified`;
    return {pin,level:value.level?'HIGH (1)':'LOW (0)',changes:String(value.changes),meaning,active};
  });
}
export function validateKeyPositions(value){
  if(value?.schemaVersion!==1||value.minimumFirmware!==15)throw Error('Unknown key position record.');
  const result={};
  for(const position of ['top-left','top-right','bottom-left','bottom-right']){
    const row=value.positions?.[position];
    if(!row||typeof row.fitted!=='boolean'||!(row.pin===null||['D2','D5','D6','D7','D8','D9','D10'].includes(row.pin))||!['unassigned','no-change','user-identified','isolated-test','elimination'].includes(row.evidence))throw Error('Invalid key position.');
    if(row.pin!==null&&!['user-identified','isolated-test','elimination'].includes(row.evidence))throw Error('Key pin needs evidence.');
    if(row.connection!==undefined&&row.connection!=='disconnected')throw Error('Invalid key connection evidence.');
    if(row.hasCurrentAssignment!==undefined&&typeof row.hasCurrentAssignment!=='boolean')throw Error('Invalid current key assignment.');
    if(row.minimumFirmware!==undefined&&(!Number.isInteger(row.minimumFirmware)||row.minimumFirmware<15))throw Error('Invalid key firmware requirement.');
    result[position]={fitted:row.fitted,pin:row.pin,evidence:row.evidence,...(row.minimumFirmware?{minimumFirmware:row.minimumFirmware}:{}),...(row.hasCurrentAssignment!==undefined?{hasCurrentAssignment:row.hasCurrentAssignment}:{}),...(row.connection?{connection:row.connection}:{})};
  }
  const assigned=Object.values(result).map(row=>row.pin).filter(Boolean);
  if(new Set(assigned).size!==assigned.length)throw Error('Key pins must be distinct.');
  return result;
}
// The board sends a pin report on every change and every 10 s even when idle, so
// no report for 12.5 s means the levels are unknown, never released.
export const PIN_REPORT_STALE_MS = 12500;
export const TIMELINE_MS = 10000;
const REPORT_PINS = new Set(Array.from({length:11},(_,n)=>`D${n}`));
export function validatePinReport(levels) {
  if (!levels || typeof levels!=='object' || Array.isArray(levels)) throw Error('Expected a pin report.');
  const report={};
  for (const [pin,value] of Object.entries(levels)) {
    if (!value || (value.level!==0 && value.level!==1) || !uint32(value.changes)) throw Error('Invalid pin level.');
    // Reported physical pins are visible even without a command mapping. — GPT-6.1 Sol
    if (REPORT_PINS.has(pin)) report[pin]={level:value.level, changes:value.changes};
  }
  return report;
}
// The two centre-click contacts together. The switch breaks one contact before
// making the other, so "Between contacts" is a normal brief state and both closed is
// not. On the bench (23 November 2026) D8 opened in an earlier report than D6 closed
// on 78 of 89 presses; on the other 11 both changed within one 25 ms report.
export function clickState(press, rest, firmware) {
  // A disconnected rest wire reads high even after release. On the two-wire
  // profile, only the press contact determines the centre paddle's state.
  if(directWiring(firmware))return press===0||press===1?(press===direct.mousePressed?'Pressed':'Released'):null;
  if(firmware>=SENSE_CONTROL_ROLES.mouse.optionalRestFromFirmware)
    return press===0?'Pressed':press===1?'Released':null;
  if (press===null || press===undefined || rest===null || rest===undefined) return null;
  const pressed=press===0, resting=rest===0;
  return pressed && !resting ? 'Pressed' : !pressed && resting ? 'Released' : !pressed ? 'Between contacts' : 'Both closed · check wiring';
}
// Battery readout (header and R58 card). Ethan asked for battery wording that fits
// the 100 mAh pack he bought (prototypes/sense-r58.json → battery). Charge is
// Wand Receiver's generic estimate from voltage; nothing here turns capacity into a
// runtime, because runtime hasn't been measured on this wand.
// A reading counts as live only while the wand is connected and it is at most
// 5 minutes old (the board sends one every 10 s); otherwise show its age instead.
export const BATTERY_LIVE_SECONDS = 300;
export const batteryLive = (battery, connected) => !!battery && connected===true && battery.ageSeconds<=BATTERY_LIVE_SECONDS;
const batteryAge = seconds => seconds<60 ? 'just now' : `${Math.round(seconds/60)} min ago`;
export function batteryHeader(battery, connected) {
  if (!battery) return 'Battery unknown';
  if (!batteryLive(battery, connected)) return `Battery \u2248${battery.percent}% \u00b7 ${batteryAge(battery.ageSeconds)}`;
  // The charger's status pin, only while live; a stale "charging" could be long over.
  return `Battery \u2248${battery.percent}% \u00b7 ${battery.volts.toFixed(2)} V${battery.charging===true?' \u00b7 charging':''}`;
}
export function batteryCard(battery, connected) {
  const live=batteryLive(battery, connected);
  return {
    charge: !battery ? 'Unknown' : live ? `\u2248${battery.percent}% \u00b7 ${battery.volts.toFixed(2)} V` : `\u2248${battery.percent}% \u00b7 ${batteryAge(battery.ageSeconds)}`,
    // Seeed documents the status pin as not charging once a charge finishes, even on
    // USB; not yet observed on this wand.
    charger: live && typeof battery.charging==='boolean' ? (battery.charging ? 'Charging' : 'Not charging') : 'Unknown',
    runtime: 'Not measured',
  };
}
// The pack line, built only from the record's own fields (served by bridge.py at
// /api/r58). Empty when the record is unavailable, so the card hides the line.
export function packLine(pack) {
  if (!pack || typeof pack.label!=='string' || !pack.label) return '';
  const parts=[];
  if (Number.isFinite(pack.capacityMah)) parts.push(`${pack.capacityMah} mAh`);
  if (Number.isFinite(pack.nominalVolts)) parts.push(`${pack.nominalVolts} V nominal`);
  const cell=[pack.cells===1?'single-cell':'', typeof pack.chemistry==='string'?pack.chemistry:''].filter(Boolean).join(' ');
  if (cell) parts.push(cell+(pack.protectionCircuit===true?' with protection circuit':''));
  return parts.length ? `${pack.label} \u00b7 ${parts.join(', ')}` : pack.label;
}
function pinEventText(input, level, firmware=14,positions=null) {
  if(input.group==='unknown')return `${input.pin} ${level?'HIGH':'LOW'} · Unknown command`;
  if(firmware>=15){
    if(input.group==='click'&&directWiring(firmware))return `Mouse button ${level===input.active?'pressed':'released'} · ${input.pin}`;
    if(input.group==='click')return `${input.pin} ${input.name.toLowerCase()} ${level===input.active?'closed':'opened'}`;
    if(input.group==='touch')return `${input.pin} ${level===input.active?'touched':'not touched'}`;
    const position=Object.entries(positions??{}).find(([,entry])=>entry.pin===input.pin)?.[0]?.replaceAll('-',' ');
    return `${position?`${position[0].toUpperCase()+position.slice(1)} (${input.pin})`:input.pin} ${level===input.active?'pressed':'released'}`;
  }
  if (input.group==='click') return `${input.name} ${level===input.active?'closed':'opened'} · ${input.pin}`;
  if (input.group==='touch') return `${level===input.active?'Touched':'Not touched'} · ${input.pin}`;
  return `Key ${level===input.active?'pressed':'released'} · ${input.pin}`;
}
// Firmware 14 pin reports, timed by when this page received them (the bridge's
// age_ms), not when the input changed on the board.
// Ethan keeps Debug pinned. Settings and calibration are live data. Only a
// changed page bundle needs navigation; a new observer just needs a baseline.
export function debugRefresh({page,revision,previousReader,reader,attempted,busy}){
  if(page && revision && page!==revision && attempted!==revision && !busy)return 'reload';
  if(previousReader && reader && previousReader!==reader)return 'baseline';
  return 'live';
}

// The firmware can send a second electrical level without using it to
// trigger a click. In particular a high optional rest pin on v27 proves
// neither a fitted lead nor a pressed switch.
export function liveContacts(firmware,observedRest){
  const inputs=inputsForFirmware(firmware,observedRest);
  const {press,rest}=contactsForFirmware(firmware,observedRest);
  const second=rest??inputs.find(i=>i.group==='click'&&i.pin!==press)?.pin??null;
  return {press,second,optional:!rest&&!!second,touch:inputs.find(i=>i.group==='touch')?.pin};
}

export class PinReports {
  constructor(firmware=14) { this.firmware=firmware;this.observedRest=null;this.keyPositions=null;this.touchSignalOnly=false;this.reset(); }
  reset({keepHistory=false}={}) { this.rows=[]; this.latest=null; this.received=null;this.changesAt={};if(!keepHistory)this.contactHistory=[]; }
  setObservedRest(pin){
    const next=observedRestContact(pin);
    if(next!==this.observedRest){this.observedRest=next;this.latest=null;this.received=null;this.changesAt={};}
  }
  setFirmware(firmware) { if(firmware!==null && firmware!==this.firmware){this.firmware=firmware;this.reset();} }
  fresh(now) { return this.received!==null && now-this.received<PIN_REPORT_STALE_MS; }
  level(pin, now) { return this.fresh(now) ? this.latest?.[pin]?.level ?? null : null; }
  // Returns activity texts for changes since the previous report. Change counters
  // show changes merged into one report (reports are at least 25 ms apart). No
  // changes are invented across a stale gap or a board restart (counter went down).
  accept(levels, now) {
    const report=validatePinReport(levels), texts=[];
    // The bridge's first answer can repeat a report already shown (placed at its log
    // time after a bridge restart); keep the timeline in order and skip it.
    if (this.received!==null && now<=this.received) return texts;
    let previous=this.fresh(now) ? this.latest : null;
    if(previous&&Object.entries(report).some(([pin,value])=>previous[pin]&&(value.changes<previous[pin].changes||(value.level!==previous[pin].level&&value.changes===previous[pin].changes))))previous=null;
    const inputs=inputsForFirmware(this.firmware,this.observedRest);
    const reported=[...inputs.filter(input=>report[input.pin]).map(input=>input.pin),...Object.keys(report).filter(pin=>!inputs.some(input=>input.pin===pin))];
    // Ethan's Live Inputs shows when a physical contact last changed. Never
    // timestamp the first reading as a click, even after a gap or restart.
    if(!previous)this.changesAt={};
    for(const pin of Object.keys(this.changesAt))if(!report[pin])delete this.changesAt[pin];
    if (previous) for (const input of reported.map(pin=>reportedInput(pin,inputs))) {
      const a=previous[input.pin], b=report[input.pin];
      if (input.source!=='report' || !a || !b || b.changes<a.changes) continue;
      const seen=a.level!==b.level ? 1 : 0, count=b.changes-a.changes;
      if (count>0)this.changesAt[input.pin]={now,count};
      if (seen) texts.push(input.group==='touch'&&this.touchSignalOnly?`${input.pin} ${b.level?'HIGH':'LOW'} · touch source unverified`:pinEventText(input,b.level,this.firmware,positionsForFirmware(this.keyPositions,this.firmware,this.calibration)));
      if (count>seen) texts.push(`${input.pin}: ${count} level changes reported by board`);
    }
    const {press,rest}=contactsForFirmware(this.firmware,this.observedRest),a=previous?.[press],b=previous?.[rest],p=report[press],r=report[rest];
    if(p&&(rest===null||r)){
      const baseline=!a||p.changes<a.changes||(rest!==null&&(!b||r.changes<b.changes));
      const pressChanges=baseline?0:p.changes-a.changes;
      const restChanges=baseline||!r?0:r.changes-b.changes;
      if(baseline||pressChanges||restChanges){
        const merged=pressChanges+restChanges>1;
        this.contactHistory.unshift({now,state:clickState(p.level,r?.level,this.firmware),press:p.level,rest:r?.level??null,pressPin:press,restPin:rest,baseline,merged});
        this.contactHistory.length=Math.min(this.contactHistory.length,32);
      }
    }
    this.latest=report; this.received=now; this.rows.push({now,report});
    while (this.rows.length && now-this.rows[0].now>PIN_REPORT_STALE_MS+TIMELINE_MS) this.rows.shift();
    return texts;
  }
}
// Step trace for one input over the timeline window: [{start,end,active}] segments.
// A level holds from one sample until the next, but no longer than `holdMs` (when
// the source counts as stale); gaps are unknown and drawn as nothing.
export function traceSegments(samples, activeOf, now, holdMs, windowMs=TIMELINE_MS) {
  const out=[];
  for (let i=0;i<samples.length;i++) {
    const active=activeOf(samples[i]);
    const start=Math.max(samples[i].now, now-windowMs), end=Math.min(samples[i+1]?.now ?? now, samples[i].now+holdMs, now);
    if (active===null || end<=start) continue;
    const last=out.at(-1);
    if (last && last.active===active && last.end===start) last.end=end; else out.push({start,end,active});
  }
  return out;
}
export const AXES = ['ax','ay','az','gx','gy','gz'];
export const MOTION_WINDOW_MS = 2000;
export const hasSensorAxis = (packet,key) => !!packet.imu && (((packet.imuFlags ?? 3) & (key[0]==='g'?2:1)) !== 0);
const uint32 = v => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
export function validatePacket(value) {
  if (!value || value.schema !== 1 || value.sensor !== 'wand' || !uint32(value.ms) || !uint32(value.seq)) throw Error('Expected a wand-v1 telemetry packet.');
  if (!value.buttons || BUTTONS.some(b => typeof value.buttons[b.key] !== 'boolean')) throw Error('Three explicit button states are required.');
  if (value.imu !== null && (!value.imu || AXES.some(k => typeof value.imu[k] !== 'number' || !Number.isFinite(value.imu[k]) || Math.abs(value.imu[k]) > 10000))) throw Error('Invalid motion reading.');
  if (value.imuFlags !== undefined && (!Number.isInteger(value.imuFlags) || value.imuFlags<0 || value.imuFlags>3)) throw Error('Invalid motion flags.');
  if (value.presses !== undefined && (!value.presses || BUTTONS.some(b => !uint32(value.presses[b.key])))) throw Error('Invalid press counter.');
  // Keep the firmware label (bridge.py already limits it to short letters and
  // digits); the pin labels for the mouse button depend on it.
  const firmware=typeof value.firmware==='string' && /^[A-Za-z0-9]{1,64}$/.test(value.firmware) ? value.firmware : undefined;
  return {schema:1, sensor:'wand', seq:value.seq, ms:value.ms, ...(firmware ? {firmware} : {}),
    buttons:Object.fromEntries(BUTTONS.map(b => [b.key,value.buttons[b.key]])),
    imu:value.imu === null ? null : Object.fromEntries(AXES.map(k => [k,value.imu[k]])),
    ...(Array.isArray(value.gyroZero)&&value.gyroZero.length===3&&value.gyroZero.every(x=>Number.isFinite(x)&&Math.abs(x)<=10)?{gyroZero:value.gyroZero.slice()}:{}),
    ...(value.imuFlags !== undefined ? {imuFlags:value.imuFlags} : {}),
    ...(value.presses ? {presses:Object.fromEntries(BUTTONS.map(b => [b.key,value.presses[b.key]]))} : {})};
}
// Keep small raw readings visible: the old 30 deg/s minimum flattened normal
// slow aiming. The scale still expands to include every sample, without clipping
// or changing the data sent to the receiver. This is display scaling only.
export function motionPlotLimit(rows, keys) {
  let limit=keys[0][0]==='a'?1.25:0.5;
  for (const row of rows) for (const key of keys) limit=Math.max(limit,Math.abs(row.imu[key]));
  return limit*1.15;
}
export class LineFramer {
  constructor(receive, invalid = () => {}) { this.receive=receive; this.invalid=invalid; this.buffer=''; this.dropping=false; }
  push(text) {
    for (const part of text.split(/(?<=\n)/)) {
      const end=part.endsWith('\n');
      if (!this.dropping) this.buffer+=part;
      if (this.buffer.length>2048) { this.buffer=''; this.dropping=true; this.invalid(); }
      if (end) {
        if (!this.dropping && this.buffer.trim()) {
          try { this.receive(validatePacket(JSON.parse(this.buffer))); } catch { this.invalid(); }
        }
        this.buffer=''; this.dropping=false;
      }
    }
  }
}
export class WandState {
  constructor() { this.reset('None'); }
  reset(source) {
    this.source=source; this.connected=false; this.latest=null; this.received=null; this.latestMotion=null; this.motionReceived=null; this.latestGyro=null; this.gyroReceived=null; this.latestAccel=null; this.frames=[]; this.history=[]; this.events=[]; this.buttonTrace=[];
    this.total=0; this.invalid=0; this.duplicates=0; this.previous=null; this.counterLast=null;
    this.counts={thumb:0,index:0,middle:0}; this.orientation=[0,0,0]; this.arrivals=[];
  }
  connect(source,keepEvents=false) { const events=keepEvents?this.events:[];this.reset(source);this.events=events;this.connected=true; }
  disconnect() { this.connected=false; this.previous=null; }
  fresh(now) { return this.connected && this.received!==null && now-this.received<1500; }
  motionFresh(now) { return this.fresh(now) && this.motionReceived!==null && now-this.motionReceived<1500; }
  zero() { this.orientation=[0,0,0]; }
  event(text,now,source='other',pin=null) { this.events.unshift({text,now,source,pin});this.events.sort((a,b)=>b.now-a.now);this.events.length=Math.min(this.events.length,120); }
  accept(value,now) {
    const p=validatePacket(value);
    if (this.latest) {
      const seqDelta=(p.seq-this.latest.seq)>>>0;
      if (!seqDelta || seqDelta>0x7fffffff) { ++this.duplicates; return false; }
    }
    const wasFresh=this.fresh(now);
    if (!wasFresh) this.previous=null;
    if (this.previous) for (const b of BUTTONS) if (p.buttons[b.key]!==this.previous.buttons[b.key]) {
      if (!p.presses && p.buttons[b.key]) ++this.counts[b.key];
      this.event(firmwareNumber(p)>=15?`${buttonPin(b,firmwareNumber(p))} ${p.buttons[b.key]?'pressed':'released'}`:`${b.name} ${p.buttons[b.key]?'pressed':'released'} · ${buttonPin(b,firmwareNumber(p))}`,now,'button',buttonPin(b,firmwareNumber(p)));
    }
    if (p.presses) {
      if (this.counterLast) for (const b of BUTTONS) {
        const d=(p.presses[b.key]-this.counterLast[b.key])>>>0;
        if (d && d<100000) { this.counts[b.key]+=d; if (d>1 || !wasFresh || !this.previous || this.previous.buttons[b.key] || !p.buttons[b.key]) this.event(`${firmwareNumber(p)>=15?buttonPin(b,firmwareNumber(p)):b.name}: ${d} press${d===1?'':'es'} reported by board`,now,'button',buttonPin(b,firmwareNumber(p))); }
      }
      this.counterLast=p.presses;
    } else this.counterLast=null;
    // Button-only heartbeats do not erase the last motion reading. Keep motion
    // freshness separate so the idle sensor cannot flash numbers on and off.
    if (this.latestGyro && this.gyroReceived!==null && now-this.gyroReceived<1500 && hasSensorAxis(p,'gx')) {
      const dt=((p.ms-this.latestGyro.ms)>>>0)/1000;
      if (dt>0 && dt<=0.2) ['gx','gy','gz'].forEach((k,i)=>{this.orientation[i]=(this.orientation[i]+(p.imu[k]-(p.gyroZero?.[i]??0))*dt)%360;});
    }
    if (p.imu) { this.latestMotion=p; this.motionReceived=now; }
    if (hasSensorAxis(p,'gx')) { this.latestGyro=p; this.gyroReceived=now; }
    if (hasSensorAxis(p,'ax')) this.latestAccel=p;
    this.previous=p; this.latest=p; this.received=now; ++this.total;
    this.frames.push(p); if(this.frames.length>3000)this.frames.shift();
    this.history.push({now,imu:p.imu,imuFlags:p.imuFlags}); if(this.history.length>500)this.history.shift();
    // Button channels for the R58 timeline. Wand Receiver forwards several hundred
    // packets a second, so keep every change plus one sample per 250 ms; that is
    // enough to end a trace within 250 ms of the 1.5 s staleness limit.
    const traced=this.buttonTrace.at(-1);
    if (!traced || now-traced.now>=250 || BUTTONS.some(b=>traced.buttons[b.key]!==p.buttons[b.key])) this.buttonTrace.push({now,buttons:p.buttons});
    while(this.buttonTrace.length && now-this.buttonTrace[0].now>TIMELINE_MS+1500) this.buttonTrace.shift();
    this.arrivals.push(now); this.arrivals=this.arrivals.filter(t=>now-t<=2000);
    return true;
  }
  rate(now) { const t=this.arrivals.filter(t=>now-t<=2000); return t.length>1?(t.length-1)*1000/(t.at(-1)-t[0]||1):0; }
}

// A direct pin report owns that pin's activity; keep other legacy channels.
export function activityEvents(events,reportedPins=[]){
  const pins=new Set(reportedPins);
  return events.filter(event=>event.source!=='button'||!pins.has(event.pin));
}


// Hardware presence and firmware telemetry answer different questions.
// Telemetry pauses by design during a firmware update. The native updater
// owns the deadlines, verification and failure result, including timeouts.
export function firmwareUpdateView(actions,ageMs=0){
  if(!actions?.available||!(ageMs>=0&&ageMs<3000))return null;
  const {state,acknowledgedBytes:done,imageBytes:total}=actions.firmwareUpdate??{};
  const label='Updating firmware';
  switch(state){
    case 'preparing':case 'challenging':case 'authorizing':
      return {label,detail:'Preparing the update'};
    case 'handingOver':return {label,detail:'Connecting to the updater'};
    case 'transferring':{
      const valid=Number.isSafeInteger(done)&&Number.isSafeInteger(total)&&total>0&&done>=0&&done<=total;
      return {label:valid?label+' · '+Math.min(99,Math.floor(100*done/total))+'%':label,detail:'Sending firmware to the wand'};
    }
    case 'restarting':return {label:'Reconnecting',detail:'Waiting for the wand to restart'};
    case 'verifying':case 'reconciling':return {label:'Checking firmware',detail:'Confirming the installed version'};
    case 'failed':return {label:'Firmware update failed',detail:actions.connected&&actions.ready?'Wand connected':'Wand not connected',failed:true};
    default:return null;
  }
}

export function connectionLabels(hardware,liveStatus,transport){
  const fresh=hardware?.state&&Number.isFinite(hardware.age_ms)&&hardware.age_ms<=2500;
  const value=fresh?hardware.state:null;
  const usb={absent:'Not detected',firmware:'Detected',bootloader:'Bootloader · upload mode',multiple:'Multiple XIAO devices'};
  const bluetooth={connected:'Connected',connecting:'Connecting',disconnected:'Not connected',searching:'Searching',off:'Off',updating:'Firmware update'};
  const matched=/^wand-sense-(\d+)$/.exec(value?.firmware??'');
  return {
    usb:value?(usb[value.usb]??'Unknown'):'Unknown',
    bluetooth:value?(bluetooth[value.bluetooth]??'Unknown'):'Unknown',
    firmware:matched?`Firmware ${matched[1]} · recognized`:value?.usb==='bootloader'?'Application not running':value?'Not recognized':'Unknown',
    readings:liveStatus==='live'&&transport?`${transport} · live`:'No live readings',
  };
}


// The switch level and the reported click can come from the same pin.
// Show one event per change, even when both views are visible. — GPT-6.3 Astra
export function mouseContactSummary(firmware,observedRest){
  const {press,second,optional,touch}=liveContacts(firmware,observedRest);
  if(!second)return `Mouse button ${press} · No second contact sampled · Touchpad ${touch}`;
  return `Mouse press ${press} · Rest ${second}${optional?' (optional)':''} · Touchpad ${touch}`;
}
export function debugVersion(page,server){
  if(!page)return 'Debug preview';
  const state=server===false?'Can’t check':!server?'Checking':page===server?'Current':'Update available';
  return 'Debug '+page.slice(0,6).toUpperCase()+' · '+state;
}
export function activityPresentation(text){
  const pins=[...new Set(text.match(/\bD(?:10|[0-9])\b/g)??[])];
  const prefix='Same report · edge order unknown: ';
  const combined=text.startsWith(prefix);
  const clean=part=>part
    .replace(/^(Top (?:left|right)|Bottom (?:left|right)) \(D(?:10|[0-9])\)/,'$1')
    .replace(/^D(?:10|[0-9]) press\/click contact/,'Mouse press contact')
    .replace(/^D(?:10|[0-9]) observed rest contact/,'Mouse rest contact')
    .replace(/^D(?:10|[0-9]) firmware rest contact/,'Firmware rest contact')
    .replace(/^D(?:10|[0-9]) (touched|not touched)$/,'Touchpad $1')
    .replace(/^D(?:10|[0-9]) (HIGH|LOW) · touch source unverified$/,'Touch signal $1 · source unverified');
  return {label:combined?prefix+text.slice(prefix.length).split('; ').map(clean).join('; '):clean(text),pins};
}

// Ethan wants installed versions beside the live inputs, not desired source values.
export function versionLabels({firmware=null,fresh=false,source='',receiver=null,schema=null}={}) {
  const labels=[Number.isInteger(firmware)?`Firmware ${firmware}${source==='Demo'?' · demo':fresh?'':' · last seen'}`:'Firmware unknown'];
  labels.push(receiver?.receiver&&receiver?.build?`Receiver ${receiver.receiver} (${receiver.build})`:'Receiver unknown');
  return labels;
}
export function technicalVersionLabels({receiver=null,schema=null}={}) {
  const labels=['Dashboard V2'];
  if(Number.isInteger(receiver?.controls))labels.push(`Controls V${receiver.controls}`);
  if(receiver?.controlCode)labels.push(`Control code ${receiver.controlCode}`);
  if(receiver?.bootloader)labels.push(`Bootloader ${receiver.bootloader}`);
  if(Number.isInteger(receiver?.updater))labels.push(`Updater ${receiver.updater}`);
  if(Number.isInteger(schema))labels.push(`Data format ${schema}`);
  return labels;
}

// Firmware confirmation, the chosen trial and ordinary defaults are distinct.
export function sensorRateView(actions,view) {
  const facts=actions?.features,choices=facts?.sensorRates??[],settings=facts?.settings;
  const rates=facts?.rates??{},chosen=settings?.values?.sensorRate,normal=settings?.defaults?.sensorRate;
  const live=view.live&&facts?.device==='sense',selected=Number.isInteger(chosen)?chosen:null;
  const visible=choices.length>0&&facts?.device==='sense';
  const editable=live&&settings?.sessionSelectable?.includes('sensorRate')===true;
  const actual=live&&Number.isInteger(rates.sensorHz)?rates.sensorHz:null;
  const result=actual===null?'Waiting for the wand':rates.state==='rejected'?'Change rejected':
    rates.state==='timeout'?'No confirmation':rates.state==='offline'?'Rate control unavailable':
    actual!==selected||rates.state!=='confirmed'?'Waiting for confirmation':'';
  const current=[actual!==null?`Wand ${actual} Hz`:'',Number.isInteger(normal)?`Default ${normal} Hz`:'',
    settings?.sessionOnly?.includes('sensorRate')?`Session ${selected} Hz`:'',result].filter(Boolean).join(' · ');
  const note=rates.storageProblem?'Battery history unavailable.':
    !editable?'Connect a compatible wand and release the buttons to change the rate.':
    actions.paused?'Debug keeps the sensor active. Battery comparison resumes with wand actions.':
    'Lower rates take fewer readings. Higher rates pick up changes sooner.';
  const rows=choices.map(hz=>{
    const row=facts.rateComparison?.find(t=>t.hz===hz);
    const time=row?.activeSeconds??0,seconds=row?.comparedSeconds??0;
    const used=time<60?'<1 min':time<3600?`${Math.floor(time/60)} min`:`${(time/3600).toFixed(1)} h`;
    const drop=seconds>=1800&&Number.isFinite(row.dropMV)?row.dropMV*3600/seconds:null;
    const loss=drop===null?'Collecting data':drop<=0?'No net drop':`${drop.toFixed(1)} mV/h`;
    return {hz,selected:view.available&&hz===selected,detail:!row||rates.storageProblem?'No data':`${time?used:'0 min'} active · ${loss}`};
  });
  return {visible,editable,current,note,rows};
}
