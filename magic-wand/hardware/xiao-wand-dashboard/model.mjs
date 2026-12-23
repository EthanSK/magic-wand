// Hardware-independent wire protocol and display state. No device access.
// Read by app.mjs and the dashboard tests. — author unverified; GPT-6.1 Sol
import {INPUT_LIGHTS,TOUCH_LIGHT_COPY,SENSE_CONTROL_ROLES,senseRolePin,sensePinRole,sensePositionPin} from './control-roles.mjs';
export {senseRolePin,sensePinRole};
// A reading describes contact, not the LED output. Recording or another
// mode may own the light, and a missing report is never an inferred lift.
export function thumbState(touch,press,light){
  if(typeof touch!=='boolean'||typeof press!=='boolean')return 'Unknown';
  if(!touch&&!press)return 'Off the pad';
  const [description,colour]=press?(touch?['Pressing the pad','Turquoise']:['Pressing off the pad','Violet']):['Touching the pad','Green'];
  return description+(light===true?' · '+colour:'');
}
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

// The developer notes record first-hand feedback. A setting being on
// doesn't mean it felt good. Changing a rating must never change a setting.
const GOOD_REASONS = Object.freeze({
  upwardAim:'Aiming towards the ceiling felt good with this on.',
  earlyScroll:'A clear stroke can get going sooner without slowing down ordinary scrolling.',
  controlDrag:'One hold worked well for dragging a slider inside a page.',
  debugBeamDrag:'The sky felt easier to control when the Wand followed the pointer.',
  elevationGain:'Sideways aiming felt more natural with the tip raised. It was easier to move across the screen.',
  holdingStillDetection:'The pointer stayed put while aiming at one spot. This felt better than smoothing the shakes.',
  gyroRotation:'Moving the Wand while turning the wrist felt much more accurate with this on.'
});

// Only a delay in the indicated interaction earns the badge. Additional
// arithmetic or a different route alone does not imply a wait.
// Ethan wants to see how much delay and when, even in More. A rise,
// a smoothing time and an ignored movement are not cumulative timers. — GPT-6.3 Astra
const DELAYS = Object.freeze({
  pointerSmoothing:['8 ms average','Can add to other smoothing','The pointer can trail your hand on turns. Output-rate smoothing can add to this.'],
  pointerOutputInterpolation:['Up to 3 ms per step','Can add to pointer smoothing','Only the end of a step arrives later. Play back late movement takes priority.'],
  holdingStillDetection:['Up to 60 ms to move again','Can add to smoothing','After a stop, a tiny move needs a clear direction. A bigger move gets through straight away. Any separate pointer smoothing still applies.'],
  pointerFiltering:['2–8 ms of smoothing','Replaces direct controls','Small movements get more smoothing. Some are too small to get through. There is no fixed total wait.'],
  pointerPlayback:['Up to 50 ms for late moves','Can add to input delay','Late steps play in order at double speed. This replaces Catch up late movement and Output-rate smoothing.'],
  buttonJoltGuard:['50 ms on press · 10 ms on second press · 70 ms on release','Overlaps the hold decision','These windows ignore hand movement around clicks. The second press uses 10 ms instead of 50. Release starts a separate 70 ms window. The click itself never waits for all three.'],
  heldScrolling:['220 ms to tell a tap from a hold','Overlaps click protection','Both start at the press. A clear scroll can start sooner. Slow movement can take longer to recognise.'],
  tapToClick:['200 ms of stillness','Can follow pointer smoothing','A fast stop can click sooner. This only affects automatic clicks.'],
  heldScrollSmoothing:['40 ms average','Can add to a scroll ramp','Averages how fast you move the Wand. A second flick can then take time to reach full speed.'],
  smoothPageScroll:['90 ms to speed up','Replaces Native scroll curve','The page is already moving. Scroll-speed smoothing can also affect it. Releasing stops it immediately.'],
  nativeScrollCurve:['80 ms to speed up','Can follow scroll smoothing','The first flick is unchanged. On another flick the page gains 34%, 63%, 84% and then all of the extra speed. Smooth scrolling takes priority.']
});
// Pointer filtering replaces this whole set. The inactive reason below
// uses the same list, so the links and the explanation can't disagree.
const directControls=['smoothing','stillness','output-interpolation','acceleration','sensor-step-limit','fractional-steps'];
// Ethan: the part of a timing badge that names another flag is its own link.
// Point to card IDs, never to words in the copy. "Scroll smoothing" means
// scroll-smoothing (an average of hand speed that runs before the curve).
// smooth-page is the older Smooth scrolling, which replaces the curve.
// help: only the explanation mentions it. either: only one of these can run.
// Play back's "input delay" is a late report, not a flag, so it has no badge link.
const relate=(relation,ids,extra)=>({relation,ids,...extra});
const DELAY_LINKS=Object.freeze({
  pointerSmoothing:[relate('Can add to',['output-interpolation'])],
  pointerOutputInterpolation:[relate('Can add to',['smoothing']),relate('Replaced by',['playback'],{help:true})],
  holdingStillDetection:[relate('Can add to',['smoothing'])],
  pointerFiltering:[relate('Replaces',directControls,{group:'direct controls'})],
  pointerPlayback:[relate('Replaces',['catchup','output-interpolation'],{help:true})],
  buttonJoltGuard:[relate('Overlaps',['scroll'])],
  heldScrolling:[relate('Overlaps',['jolt'])],
  tapToClick:[relate('Can follow',['smoothing'])],
  heldScrollSmoothing:[relate('Can add to',['native-curve','smooth-page'],{either:true})],
  smoothPageScroll:[relate('Replaces',['native-curve']),relate('Can follow',['scroll-smoothing'],{help:true})],
  nativeScrollCurve:[relate('Can follow',['scroll-smoothing']),relate('Replaced by',['smooth-page'],{help:true})]
});
// What a linked flag is doing now. A saved choice that the current mode
// bypasses is Inactive, never On, so nobody adds a delay that isn't running.
export function linkedState(flag){
  if(flag.state==='on')return 'On';
  if(flag.state==='unknown')return 'Unknown';
  return flag.state==='off'||flag.selected===false?'Off':'Inactive';
}

// First appearance in Debug on main, from the commit that introduced each
// card. Keep this date when renaming a control. New flags need one entry.
const addedAt=new Map([
  [1796933175, 'smoothing stillness filtering rotation touch hud-touch drag scroll flick quiet-hold auto-click review-axis guide inversion'],
  [1796944708, 'output-interpolation'],
  [1796948811, 'catchup'],
  [1796952535, 'acceleration scroll-smoothing touch-centre hud-right-click screenshot held-hud-pointer scroll-latch fractional-steps sensor-step-limit'],
  [1796955734, 'jolt swap'],
  [1797109653, 'fine-page circle-shot'],
  [1797120288, 'playback rainbow-shot'],
  [1797183175, 'shot-cursor'],
  [1797184449, 'gyro-rotation'],
  [1797188357, 'native-triple'],
  [1797188783, 'smooth-page'],
  [1797192866, 'desk-calibration'],
  [1797200009, 'single-resize'],
  [1797644022, 'op1-aim'],
  [1797724004, 'touch-light'],
  [1798068637, 'hud-colours'],
  [1798068010, 'parked-hud'],
  [1798063390, 'scroll-direction-lock'],
  [1797992258, 'native-curve'],
  [1798045745, 'upward-aim'],
  [1798046878, 'pad-free-double'],
  [1798049050, 'header-drag control-drag notification-drag beam-drag early-scroll elevation-gain'],
].flatMap(([seconds,ids])=>ids.split(' ').map(id=>[id,seconds*1000])));
// Last moved to More first. Keep this separate from the date a flag
// was introduced, the user's own pinned order and the native defaults.
export const movedToMore=['desk-calibration','gyro-rotation','upward-aim','header-drag','control-drag','beam-drag','output-interpolation','playback','rotation','flick','auto-click'];
const accessibility={
  'header-drag':'Checks the window around the press, including its title bar and window controls.',
  'control-drag':'Reads the type of control under the pointer. A slider or scroll bar can take priority over the page.',
  'single-resize':'Checks window edges and resize handles. The arrow under your pointer is checked separately by macOS.',
  'notification-drag':'Checks whether Notification Centre identifies a banner or stack under your pointer.',
  'beam-drag':'Checks the button ID and local Debug address so the beam and card handles can drag inside a scrolling page.',
  'early-scroll':'Needs a confirmed scroll area. The check runs during the usual hold, never for every movement.',
  'scroll':'When you hold the mouse button, the Wand checks what is under the pointer to choose a drag or scroll.',
  'drag':'Checks controls and scroll areas when you press. Once a drag starts, it follows ordinary pointer movement.'
};
// Keep only visible IDs, once each. New pins keep their default slots.
// This stores presentation order in this viewer, never a receiver setting.
export function pinnedOrder(ids,saved){
  if(!Array.isArray(saved))return ids.slice();
  const retained=[...new Set(saved.filter(k=>ids.includes(k)))],known=new Set(retained);
  let i=0;
  return ids.map(k=>known.has(k)?retained[i++]:k);
}
export function movePin(ids,from,to){
  const order=ids.slice();
  if(Number.isInteger(from)&&Number.isInteger(to)&&from>=0&&to>=0&&from<ids.length&&to<ids.length)
    order.splice(to,0,...order.splice(from,1));
  return order;
}
const ageUnits=[[365.25*86400,'year'],[365.25*7200,'month'],[604800,'week'],[86400,'day'],[3600,'hour'],[60,'minute']];
export function featureAge(id,now){
  const added=addedAt.get(id);
  if(!added)return null;
  const elapsed=Math.max(0,now-added);
  const [seconds,unit]=ageUnits.find(([s])=>s*1000<=elapsed)??ageUnits.at(-1);
  const n=Math.floor(elapsed/(1000*seconds));
  return {added,label:n?'Added '+n+' '+unit+(n===1?'':'s')+' ago':'Just added',
    next:added+Math.min((n+1)*seconds,ageUnits[ageUnits.findIndex(row=>row[1]===unit)-1]?.[0]??Infinity)*1000};
}

export function featureHint(flag){
  const heading=flag.state==='on'?'On':flag.state==='off'?'Off':flag.state==='inactive'?'Inactive':'Waiting for the receiver';
  const timing=flag.delay ? (flag.state==='on'?'':flag.selected?'When active · ':'If on · ')+flag.delay.badge : '';
  return [...new Set([heading+' · '+flag.label,flag.note,flag.processingPath,flag.reason,flag.bad,flag.delay?.detail,timing,flag.delay?.combines].filter(Boolean))];
}

// Explain what a person will notice first. Keep the switch and its explanation together. — GPT-6.3 Astra
export const FEATURE_PROCESSING_PATHS = {
  "pointerSmoothing": "More work per step. Off uses the latest movement.",
  "pointerOutputInterpolation": "More steps. It fills a short gap without predicting where your hand will go.",
  "upwardAim": "Above 60°, the Wand keeps track of which way was right as you turn. Below 40°, gravity takes over again. You don’t need to start level each time.",
  "gyroRotation": "Steady means turning less than 12° per second with a force close to normal gravity (0.96 to 1.04 g). Only the angle correction waits 40 ms. The pointer responds as you move.",
  "screenshotCursor": "The pointer stays at the starting point as the pen moves. With this on, it appears in the image only if it’s inside the area you draw.",
  "holdingStillDetection": "Off passes small movements through, including hand wobble.",
  "pointerFiltering": "Turn off to adjust the individual pointer controls.",
  "pointerAcceleration": "More work per step. Off gives you the same sensitivity at every speed.",
  "heldScrollSmoothing": "Off uses your current speed. This setting only affects scrolling.",
  "pointerPlayback": "Off sends each movement as it arrives unless another output option is on.",
  "pointerCatchup": "Off sends the steps separately. Neither choice fixes a slow Bluetooth connection.",
  "orientationCompensation": "Off makes movement follow the angle of the board. Gyro rotation then has no effect.",
  "touchToMove": "Off lets the pointer follow your hand without touching the pad. The black strip then can’t hold it still before and after a scroll.",
  "touchToAimHUD": "Off lets you aim with just the HUD button held. After release, Touch to aim after release can still require contact.",
  "nativeDragging": "Off prevents a hold from dragging. It does not change pointer speed.",
  "heldScrolling": "Off lets you drag on a scrollable page.",
  "flickScroll": "Only Control V1 uses this gesture. V2 and V3 use the mouse button.",
  "quietMouseHold": "Touch to move takes priority. Lift your finger to stop the pointer.",
  "tapToClick": "Off means you click with the mouse button yourself.",
  "reviewAxisGestures": "Off lets you circle the Wand to change your selection.",
  "wandGuide": "Hiding the guide leaves all controls working.",
  "verticalInversion": "For a Wand mounted with the wires facing up, leave this off.",
  "touchLight": "The black strip presses the same mouse button but can’t feel touch. During recording a press flashes its colour before red returns. The light works with actions paused.",
  "touchRecenter": "A held button blocks this gesture so you can keep dragging.",
  "hudRightClick": "With the HUD already open, a double-click closes it.",
  "scrollDirectionLock": "Off lets you turn a page scroll into a sideways swipe during the same hold.",
  "nativeScrollCurve": "Off lets an extra flick change speed immediately. In both modes the app handles sideways swipes, including Back and Forward.",
  "smoothPageScroll": "Off uses normal wheel steps. Turn on Fine scroll steps for smaller movements at low speed.",
  "finePageScroll": "More steps when moving slowly. Fast movement and sideways swipes stay the same.",
  "rainbowScreenshot": "Off uses your line colour from Settings. Previous strokes keep their original colour.",
  "circleScreenshot": "You can draw an open shape. The screenshot includes everything between the four outermost points.",
  "automaticCalibration": "Checks all three directions while resting. Off keeps your last calibration.",
  "headerDrag": "On checks the area around the window buttons when the app gives no clearer answer. Off skips that check. Drag speed stays the same.",
  "controlDrag": "On gives these controls priority over scrolling the page. Off checks what’s behind the control. You can still tap and hold the second click to drag.",
  "notificationDrag": "On drags a recognised banner with the pointer. Off leaves the swipe to macOS. A banner can still slide when you scroll over it. Try both with Send test notification.",
  "debugBeamDrag": "On lets you drag the beam and pinned card handles with one hold. Off lets the page scroll. The Wand in the sky follows your pointer either way.",
  "earlyScroll": "On checks for a steady direction. Off waits for the usual 220 ms hold. Speed and distance still matter. Once scrolling starts, the speed curve stays the same.",
  "elevationGain": "On makes up for sideways motion lost when pointing up. Off keeps the same speed multiplier at all angles. Pointing upwards controls direction separately.",
  "singleHoldResize": "Checks the resize arrow and the window edge. If you miss the handle, tap once and hold the second click to drag.",
  "op1Aim": "The test measures aim. It never delays or redirects a click.",
  "nativeTripleClick": "The third click tells the app it’s a triple-click. It can select a whole line or paragraph.",
  "padFreeDoubleClick": "Start with your thumb off the pad. Click twice in the same place, up to 300 ms apart. The second press counts as a double-click immediately. Touch the pad for a normal selection drag. Off keeps both presses as single clicks.",
  "screenshotTripleClick": "Off frees the third click for text selection. You can still use the HUD for screenshots.",
  "pointerDuringHUD": "On lets the pointer move while the HUD key is held. Once you leave the HUD open, only the selector moves.",
  "hudColours": "Open either Wand menu to see the new colours. Switch off for the original palette. Your controls and the light on the Wand stay the same.",
  "parkedHUDTouch": "Hold the HUD key and release without picking an item. Touch to aim and lift to change your grip. Off follows Touch to aim HUD. The pointer stays still either way.",
  "sustainedScroll": "Off scrolls only while you move the Wand.",
  "fractionalPointer": "Off drops the fraction left after each movement. Very small moves can disappear.",
  "longGapProtection": "For example, a 50 ms gap counts as 25 ms at the default limit. This never waits for data.",
  "buttonJoltGuard": "Off lets the pointer follow the small bumps from clicking.",
  "swapBottomKeys": "Off restores the bottom-left HUD and bottom-right Agent Flow buttons."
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
  // Ethan calls moving a flag to More "demoting". The delay remains
  // visible there. These explicit placements override general prominence.
  const demoted=new Set(movedToMore);
  const large=new Set(['hud-colours','parked-hud','scroll-direction-lock','header-drag','control-drag','notification-drag','beam-drag','early-scroll','elevation-gain','native-curve','op1-aim','desk-calibration','gyro-rotation','upward-aim','pad-free-double','stillness','single-resize','jolt','sensor-step-limit','filtering']);
  const older=new Set(['fine-page','flick','quiet-hold','output-interpolation','playback','catchup','scroll-smoothing','review-axis','inversion']);
  const playback=sense&&facts.settings?.values?.pointerPlayback===true;
  const rotation=(facts?.settings?.values?.orientationCompensation??facts?.options?.orientationCompensation)===true;
  const rotationNeeds=[];
  if(!rotation)rotationNeeds.push('Rotation compensation');
  if(!facts?.deskCalibration?.known&&!facts?.settings?.values?.automaticCalibration)rotationNeeds.push('Automatic calibration');
  const rotationReason=gyro=>{
    const needs=gyro&&!facts?.settings?.values?.gyroRotation?[...rotationNeeds,'Gyro rotation']:rotationNeeds;
    return [needs.length?'Turn on '+needs.join(' and ')+'.':'',!facts?.deskCalibration?.known?'Set the Wand on the desk until calibration finishes.':''].filter(Boolean).join(' ');
  };
  const keys={'hud-colours':'hudColours','parked-hud':'parkedHUDTouch','scroll-direction-lock':'scrollDirectionLock','header-drag':'headerDrag','control-drag':'controlDrag','notification-drag':'notificationDrag','beam-drag':'debugBeamDrag','early-scroll':'earlyScroll','elevation-gain':'elevationGain',
    'native-curve':'nativeScrollCurve','op1-aim':'op1Aim','desk-calibration':'automaticCalibration','smooth-page':'smoothPageScroll','single-resize':'singleHoldResize','pad-free-double':'padFreeDoubleClick','native-triple':'nativeTripleClick','gyro-rotation':'gyroRotation','upward-aim':'upwardAim','shot-cursor':'screenshotCursor',smoothing:'pointerSmoothing','output-interpolation':'pointerOutputInterpolation',stillness:'holdingStillDetection',filtering:'pointerFiltering',catchup:'pointerCatchup',playback:'pointerPlayback',rotation:'orientationCompensation','hud-touch':'touchToAimHUD',flick:'flickScroll','review-axis':'reviewAxisGestures',guide:'wandGuide',touch:'touchToMove',drag:'nativeDragging',scroll:'heldScrolling',acceleration:'pointerAcceleration','scroll-smoothing':'heldScrollSmoothing','quiet-hold':'quietMouseHold','auto-click':'tapToClick',inversion:'verticalInversion','touch-light':'touchLight','touch-centre':'touchRecenter','hud-right-click':'hudRightClick',screenshot:'screenshotTripleClick','fine-page':'finePageScroll','circle-shot':'circleScreenshot','rainbow-shot':'rainbowScreenshot','held-hud-pointer':'pointerDuringHUD','scroll-latch':'sustainedScroll','fractional-steps':'fractionalPointer','sensor-step-limit':'longGapProtection',jolt:'buttonJoltGuard',swap:'swapBottomKeys'};
  const flag=(id,label,value,note='',inactive=false)=>{
    const setting=keys[id],control=facts?.settings,inverted=id==='auto-click';
    const selected=control?.values?.[setting],baseline=control?.defaults?.[setting];
    if(typeof selected==='boolean')value=inverted?!selected:selected;
    const state=(!live&&!(available&&typeof selected==='boolean'))||typeof value!=='boolean'?'unknown':!live||inactive?'inactive':value?'on':'off';
    const reason=!available?'Waiting for the receiver':!live?'Applies when the Wand connects.':!setting?'Fixed mounting direction for this wand.':!control?.sessionSupported?.includes(setting)?'Needs receiver session controls':
      !sense&&inactive?'This feature needs a Sense Wand.':
      !direct&&directControls.includes(id)?'Turn off Pointer filtering to use the direct pointer controls.':
      id==='desk-calibration'&&inactive?control.unavailable?.[setting]||'Waiting for calibration controls from the Wand.':
      id==='flick'&&inactive?'Flick scrolling needs Control V1. This Wand uses V'+facts.controlVersion+'.':
      id==='auto-click'&&inactive?'Stop to click needs Control V2 or later.':
      ['quiet-hold','touch-light'].includes(id)&&inactive?(id==='quiet-hold'?'Touch to move uses the pad to stop following.':'Needs a Sense Wand with a touch pad.'):
      ['scroll-latch','scroll-smoothing'].includes(id)&&inactive?'This scroll control needs Control V3.':
      ['smooth-page','native-curve','fine-page','scroll-direction-lock'].includes(id)&&!pageScrolling?(facts.controlVersion!==3?'Page scrolling needs Control V3.':control.values?.heldScrolling===false?'Turn on Hold to scroll first.':'Turn on Keep scrolling while held first.'):
      id==='op1-aim'&&actions?.paused?'Resume actions to measure a tap':
      id==='op1-aim'&&!contextual?'Needs Hold to scroll on a touch wand':
      ['header-drag','control-drag','notification-drag','beam-drag'].includes(id)&&inactive?(!contextual?'Needs Hold to scroll on a touch wand':'Turn on dragging first'):
      id==='elevation-gain'&&inactive?'Turn on Rotation compensation first.':
      id==='early-scroll'&&inactive?'Use Control V3 with Hold to scroll and Keep scrolling while held.':
      id==='single-resize'&&!contextual?'Needs Hold to scroll on a touch wand':
      id==='single-resize'&&control.values?.nativeDragging===false?'Turn on dragging first':
      ['native-triple','pad-free-double'].includes(id)&&control.values?.screenshotTripleClick===true?'Inactive while Screenshot triple-click is on':
      ['native-triple','pad-free-double'].includes(id)&&native!==true?'Needs native mouse clicks on a touch wand':
      smooth&&id==='native-curve'?'Inactive while Smooth scrolling is on':
      id==='fine-page'&&control.values?.smoothPageScroll===true?'Inactive while Smooth scrolling is on':
      ['gyro-rotation','upward-aim'].includes(id)&&inactive?rotationReason(id==='upward-aim'):
      ['shot-cursor','rainbow-shot'].includes(id)&&control.values?.circleScreenshot===false?'Needs Draw to screenshot':
      playback&&['catchup','output-interpolation'].includes(id)?'Inactive while Play back late movement is on':(control.sessionSelectable?.includes(setting)?undefined:control.unavailable?.[setting])??(inactive?'Inactive in this control setup':'');
    const bad=BAD_REASONS[setting],good=GOOD_REASONS[setting],timing=DELAYS[setting];
    const delay=timing && {badge:timing[0],combines:timing[1],detail:timing[2],links:DELAY_LINKS[setting]??[]};
    return {id,name:label,label:bad?'(Bad) '+label:good?'(Good) '+label:label,bad,good,delay,accessibility:accessibility[id],state,processingPath:[FEATURE_PROCESSING_PATHS[setting],touch&&({
      scroll:'The pointer stays put until you touch the pad again. If you hold the pad instead, the pointer follows as soon as you let go. Over a title bar or slider, the same hold drags.',
      drag:'Keep your thumb on the pad while you select text so the pointer can move.',
      'pad-free-double':'Try two clicks on the black strip just above the pad.',
      'touch-centre':'If the light turns turquoise, you pressed hard enough to click.'
    })[id]].filter(Boolean).join(' '),selected:typeof selected==='boolean'?(inverted?!selected:selected):undefined,defaultValue:typeof baseline==='boolean'?(inverted?!baseline:baseline):undefined,inverted,note,large:!demoted.has(id)&&(!!delay||large.has(id)),older:!demoted.has(id)&&!delay&&!bad&&older.has(id),setting,canToggle:available&&(control?.sessionSelectable??control?.sessionSupported?.filter(key=>!control.unavailable?.[key]))?.includes(setting)===true&&typeof control?.values?.[setting]==='boolean',reason,sessionOnly:control?.sessionOnly?.includes(setting)===true};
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
    !facts?.settings?.values?.op1Aim?'See how far your aim shifts when you click.':
    !aim?.samples?'Aim at a small target and tap once. Waiting for a short click…':
    'Last '+aim.last.toFixed(1)+' pt · Average '+aim.mean.toFixed(1)+' pt · '+aim.samples+(aim.samples===1?' tap':' taps')+
      (aim.legacy?(Number.isFinite(aim.early)?' · From rest contact '+aim.early.toFixed(1)+' pt':' · No separate rest signal'): ' · One switch signal');
  const flags=[
    flag('op1-aim','Mouse click accuracy',facts?.settings?.values?.op1Aim,aimNote,!contextual||actions?.paused===true),
    flag('desk-calibration','Automatic calibration',auto,calibrationNote,!sense||!facts?.settings?.sessionSelectable?.includes('automaticCalibration')),
    flag('gyro-rotation','Gyro rotation',facts?.settings?.values?.gyroRotation,'Tracks wrist turns as you move. After 40 ms of steady readings, gravity helps correct the angle.',!sense||!rotation||zero?.known!==true),
    flag('upward-aim','Pointing upwards',facts?.settings?.values?.upwardAim,'Keeps your aim level when you point towards the ceiling. If you wake it pointing straight up and aim feels off, briefly lower the tip.',!sense||!rotation||facts?.settings?.values?.gyroRotation!==true||zero?.known!==true),
    flag('header-drag','Drag window headers',facts?.settings?.values?.headerDrag,'Hold once on a window title bar to move the window.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('control-drag','Drag sliders and scroll bars',facts?.settings?.values?.controlDrag,'Hold once to drag a slider or scroll bar inside a page.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('notification-drag','Drag notifications',facts?.settings?.values?.notificationDrag,'Hold once to drag a Mac notification.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('beam-drag','Drag in Debug',facts?.settings?.values?.debugBeamDrag,'Hold over the sky to aim the beam or drag a handle to move a pinned card.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('early-scroll','Start scrolling sooner',facts?.settings?.values?.earlyScroll,'A clear stroke can start scrolling before the usual hold time.',!pageScrolling||!contextual),
    flag('elevation-gain','Sideways speed when tilted',facts?.settings?.values?.elevationGain,'Boost sideways movement as the tip rises, up to twice as much.',!rotation||!sense),
    flag('single-resize','Single hold to resize',facts?.settings?.values?.singleHoldResize,'Hold the mouse button and drag when you see a resize arrow.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('native-curve','Native scroll curve',facts?.settings?.values?.nativeScrollCurve,'Flick again to speed up. To slow down, keep holding, pause your hand, then move slowly in the same direction.',!pageScrolling||smooth),
    flag('scroll-direction-lock','Scroll direction lock',facts?.settings?.values?.scrollDirectionLock,'Once you’re scrolling up or down, a sideways wobble won’t take you back a page. Release and start sideways to swipe.',!pageScrolling),
    flag('smooth-page','Smooth scrolling',facts?.settings?.values?.smoothPageScroll,'Scroll in smaller steps at low speed. This takes over from Native scroll curve.',!pageScrolling),
    flag('smoothing','Pointer smoothing',sense?facts.directPointerSmoothing:undefined,'Smooths the whole movement. The pointer can trail your hand.',!direct),
    flag('output-interpolation','Output-rate smoothing',sense?facts.pointerOutputInterpolation:undefined,'Splits each movement into smaller steps. The pointer can feel a little behind.',!direct||playback),
    flag('stillness','Holding still detection',sense?facts.directPointerStillnessRejection:undefined,'Stops the pointer when your hand wobbles around one spot. Move a little farther to start again.',!direct),
    flag('filtering','Pointer filtering',sense&&['direct','tuned'].includes(actions.pointerPath)?actions.pointerPath==='tuned':undefined,'Steadies your aim by averaging movement. It takes over from the individual pointer controls.'),
    flag('acceleration','Speed response',facts?.settings?.values?.pointerAcceleration,'Move slowly to aim. Move faster to travel farther.',!direct),
    flag('scroll-smoothing','Scroll-speed smoothing',facts?.settings?.values?.heldScrollSmoothing,'Smooths changes in scroll speed while you hold the mouse button.',facts?.controlVersion!==3),
    flag('pad-free-double','Double-click off the pad',facts?.settings?.values?.padFreeDoubleClick,'Lift your finger and click twice to open an item. Keep touching to drag and select.',!sense||native!==true||facts?.settings?.values?.screenshotTripleClick===true),
    flag('native-triple','Native triple-click',facts?.settings?.values?.nativeTripleClick,'Click three times in one place. The app decides what to select.',!sense||native!==true||facts?.settings?.values?.screenshotTripleClick===true),
    flag('catchup','Catch up late movement',sense?facts.pointerCatchup:undefined,'Combines moves that arrive together more than 25 ms late. The pointer can jump ahead.',playback),
    flag('playback','Play back late movement',sense?facts.settings?.values?.pointerPlayback:undefined,'Replays late movements in order. The pointer may keep moving after your hand stops.',!sense),
    flag('rotation','Rotation compensation',facts?.options?.orientationCompensation,'Keeps movement upright when you roll your wrist.'),
    flag('touch','Touch to move',touch,'Rest your thumb on the pad to move the pointer. Lift it to stop. Press the black strip above it to click without moving the pointer.'),
    flag('hud-colours','HUD colours',facts?.settings?.values?.hudColours,'Compare the new menu colours with the original palette.'),
    flag('parked-hud','Touch to aim after release',facts?.settings?.values?.parkedHUDTouch,'Leave the HUD open and touch the pad to move only the selector.'),
    flag('hud-touch','Touch to aim HUD',sense?(facts.touchToAimHUD??touch):undefined,'Touch the pad to move the HUD selection.'),
    flag('drag',dragLabel,native,!live?'Allows normal dragging when connected. The live wand reports which hold gesture applies.':contextual?'Click once, then hold the second press and drag to select text. On a window title or resize edge, hold once and drag.':'Hold to drag. Release to drop.'),
    flag('scroll',scrollLabel,sense?(contextual||facts.hasDoubleClickHoldScroll):undefined,!live?'Allows held scrolling when connected. The live wand reports which hold gesture applies.':contextual?(touch?TOUCH_LIGHT_COPY.scrollTip:'Hold and move the Wand over a scrollable page. Release to stop.'):'Click, then hold the second press and move the wand to scroll. Release stops.'),
    flag('flick','Flick scrolling · V1',facts?.options?.flickScroll,'Flick up and lower the Wand slowly to scroll without a button. V1 only.',facts?.controlVersion!==1),
    flag('quiet-hold','Quiet hold stops follow',facts?.options?.quietMouseHold,'Hold the mouse button still, then release to stop moving the pointer.',sense&&touch===true),
    flag('auto-click','Stop to click',typeof facts?.manualClickApplied==='boolean'?!facts.manualClickApplied:undefined,'Clicks for you when the pointer stops.',facts?.controlVersion===1),
    flag('review-axis','Nod/shake review gestures',facts?.options?.reviewAxisGestures,'In VS Code review, nod for next or shake sideways for previous.'),
    flag('guide','Wand Guide',facts?.guideVisible,'Show a quick guide to the controls at the top right.'),
    flag('inversion','Vertical inversion',sense?facts.touchFollow?.hasVerticalInversion:undefined,'Reverse up and down.'),
  ];
  const fixed=(id,label,value,note,inactive=false)=>flags.push(flag(id,label,value,note,inactive));
  fixed('touch-light',TOUCH_LIGHT_COPY.label,facts?.settings?.values?.touchLight,TOUCH_LIGHT_COPY.note,!sense||!(facts?.settings?.sessionSelectable??facts?.settings?.sessionSupported)?.includes("touchLight"));
  fixed('touch-centre','Touch double-tap to centre',sense&&touch,'Tap the pad twice to centre the pointer. Tap lightly so it doesn’t click.');
  fixed('hud-right-click','HUD double-click to right-click',typeof native==='boolean'?true:undefined,'Double-click the bottom-left HUD button while the HUD is closed to right-click.');
  fixed('screenshot','Screenshot triple-click',typeof native==='boolean'?true:undefined,'Click three times to select an area for a screenshot.');
  fixed('held-hud-pointer','Pointer while HUD is held',sense&&touch,'Move the pointer while you hold the HUD button.');
  fixed('scroll-latch','Keep scrolling while held',Number.isInteger(facts?.controlVersion)?facts.controlVersion===3:undefined,'Keep scrolling at the same speed when you stop moving your hand. Release the button to stop.',facts?.controlVersion!==3);
  fixed('fractional-steps','Fractional pointer movement',sense&&typeof native==='boolean'?true:undefined,'Keep tiny movements until they add up to a full pointer step.',!direct);
  fixed('sensor-step-limit','Long-gap protection',sense&&typeof native==='boolean'?true:undefined,'Limit how far the pointer can jump after a late reading.',!direct);
  fixed('jolt','Keep clicks steady',facts?.settings?.values?.buttonJoltGuard,'Ignore tiny bumps during a click and between taps for up to 300 ms. Double and triple clicks stay on target. You can still drag on the second press.');
  fixed('fine-page','Fine scroll steps',facts?.settings?.values?.finePageScroll,'Use smaller steps after the first line of a slow scroll.',!pageScrolling||smooth);
  fixed('circle-shot','Draw to screenshot',facts?.settings?.values?.circleScreenshot,'Hold the top-left key to draw. Release to save the area.',!sense);
  fixed('shot-cursor','Show cursor in Wand screenshots',facts?.settings?.values?.screenshotCursor,'Keep the pointer visible while drawing and include it in the screenshot. Off hides it until you finish.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('rainbow-shot','Rainbow screenshot line',facts?.settings?.values?.rainbowScreenshot,'Change colour as you draw. The Wand light follows the tip.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('swap','Swap bottom keys',facts?.settings?.values?.swapBottomKeys,'Swap the HUD and Agent Flow buttons.');
  const gap=flags.find(row=>row.id==='sensor-step-limit');
  gap.parameter={setting:'maximumPointerStepMilliseconds',label:'Max step (ms)',value:facts?.settings?.values?.maximumPointerStepMilliseconds,minimum:1,maximum:50};
  // Stable order within each group. Switching a trial must never move its card.
  const rank=flag=>flag.id==='native-curve'?-2:flag.id==='op1-aim'?-1:flag.large?0:flag.bad?3:flag.older?2:1;
  const freshness=flag=>{const i=movedToMore.indexOf(flag.id);return i<0?Infinity:i};
  flags.sort((a,b)=>rank(a)-rank(b)||(a.large?0:freshness(a)-freshness(b))||Number(b.defaultValue===true)-Number(a.defaultValue===true));
  // These are processing explanations, not invented on/off runtime flags.
  // Actual independently switchable features remain above. — GPT-6.1 Sol
  const processing=[
    'Only active settings count. Inactive means your choice is saved for later.',
    'Can add means one step happens after another. For example, the Wand can average your movement over 8 ms and then spread the result over smaller steps.',
    'Overlaps means both checks run at once. Click protection starts when you press, while the Wand is also checking for a hold.',
    'Replaces means only one runs. Pointer filtering takes over from the direct controls.',
    'Scroll timing affects the page. It does not slow your pointer.'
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
    ...(uint32(value.micros)?{micros:value.micros}:{}),
    ...(validMount(value.poseAxes)?{poseAxes:value.poseAxes}:{}),
    ...(Array.isArray(value.priorUp)&&value.priorUp.length===3&&value.priorUp.every(Number.isFinite)&&Math.abs(Math.hypot(...value.priorUp)-1)<.001?{priorUp:value.priorUp.slice()}:{}),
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
// One relative orientation for the small view, the enlarged view and
// the Observatory. The receiver owns the mounting and the gravity estimate.
// Older readers and demo packets already describe their own local axes.
const identity=[0,0,0,1],rad=Math.PI/180;
function validMount(s){
  if(typeof s!=='string'||!/^([pn][xyz]){3}$/.test(s))return false;
  const a=s[1]+s[3]+s[5],positive=(s[0]+s[2]+s[4]).split('n').length%2===1;
  return (positive?['xyz','yzx','zxy']:['xzy','zyx','yxz']).includes(a);
}
function unit(v){const n=Math.hypot(...v);return v.map(x=>x/n)}
function product([a,b,c,d],[x,y,z,w]){
  return [d*x+a*w+b*z-c*y,d*y+b*w+c*x-a*z,d*z+c*w+a*y-b*x,d*w-a*x-b*y-c*z];
}
function rotated([a,b,c,d],[x,y,z]){
  const t=product([a,b,c,d],[x,y,z,0]);
  return product(t,[-a,-b,-c,d]).slice(0,3);
}
function align(q,from,to){
  const [x,y,z]=from,[a,b,c]=to,dot=x*a+y*b+z*c;
  if(dot>1-1e-12||dot<-.999999)return q;
  // Smallest tilt correction. Gravity supplies no heading.
  return unit(product(unit([y*c-z*b,z*a-x*c,x*b-y*a,1+dot]),q));
}
function axisDegrees([x,y,z,w]){
  const n=Math.hypot(x,y,z);
  if(n<1e-12)return [0,0,0];
  const scale=2*Math.atan2(n,Math.abs(w))/n/rad*(w<0?-1:1);
  return [x,y,z].map(v=>Number((scale*v).toFixed(12)));
}
export function posterTurn([x,y,z,w]){
  // CSS y points down. The fitted poster, like the mesh, has its grip at +Y.
  const n=Math.hypot(x,y,z);
  return (n>1e-12?'rotate3d('+[-x,y,-z,2*Math.atan2(n,w)+'rad'].join(',')+') ':'')+'rotateZ(180deg)';
}

export class WandState {
  constructor() { this.reset('None'); }
  reset(source) {
    this.source=source; this.connected=false; this.latest=null; this.received=null; this.latestMotion=null; this.motionReceived=null; this.latestGyro=null; this.gyroReceived=null; this.latestAccel=null; this.frames=[]; this.history=[]; this.events=[]; this.buttonTrace=[];
    this.total=0; this.invalid=0; this.duplicates=0; this.previous=null; this.counterLast=null;
    this.counts={thumb:0,index:0,middle:0}; this.zero(); this.arrivals=[];
  }
  connect(source,keepEvents=false) { const events=keepEvents?this.events:[];this.reset(source);this.events=events;this.connected=true; }
  disconnect() { this.connected=false; this.previous=null; }
  fresh(now) { return this.connected && this.received!==null && now-this.received<1500; }
  motionFresh(now) { return this.fresh(now) && this.motionReceived!==null && now-this.motionReceived<1500; }
  zero() {
    this.pose=identity;this.referenceUp=null;this.face=null;this.poseClock=null;
  }
  get orientation(){return axisDegrees(this.pose)}
  turn(p,now){
    const previous=this.poseClock;
    this.poseClock={ms:p.ms,micros:p.micros,axes:p.poseAxes,now};
    if(!previous||now-previous.now>=1500||previous.axes!==p.poseAxes)return;
    const dt=p.micros!=null&&previous.micros!=null?((p.micros-previous.micros)>>>0)/1e6:((p.ms-previous.ms)>>>0)/1000;
    if(!(dt>0&&dt<=.2))return;
    const bias=p.gyroZero,imu=p.imu;
    const raw=[imu.gx-(bias?.[0]??0),imu.gy-(bias?.[1]??0),imu.gz-(bias?.[2]??0)];
    let q=this.pose;
    const axes=p.poseAxes;
    let rate=raw;
    if(axes){
      rate=[0,2,4].map(i=>raw['xyz'.indexOf(axes[i+1])]*(axes[i]==='n'?-1:1));
      // Wire-side-up can put the board's Z down. Fix the sign once per
      // reference, never flip it again while passing through the ceiling.
      if(this.face==null)this.face=(p.priorUp?.[2]??(hasSensorAxis(p,'az')?imu['a'+axes[5]]*(axes[4]==='n'?-1:1):0))<-.5?-1:1;
      const face=this.face;
      rate[0]*=face;rate[2]*=face;
      if(p.priorUp){
        const [x,y,z]=p.priorUp,seen=rotated(q,[x*face,y,z*face]);
        if(this.referenceUp)q=align(q,seen,this.referenceUp);
        else this.referenceUp=seen;
      }
    }
    const speed=Math.hypot(...rate);
    if(!speed){this.pose=q;return}
    const half=speed*dt*rad/2,k=Math.sin(half)/speed;
    this.pose=unit(product(q,[rate[0]*k,rate[1]*k,rate[2]*k,Math.cos(half)]));
  }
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
    if(hasSensorAxis(p,'gx'))this.turn(p,now);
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
export function debugVersion(page,server,build){
  if(!page)return 'Debug preview';
  const state=server===false?'Can’t check':!server?'Checking':page===server?'Current':'Update available';
  return 'Debug'+(/^[1-9][0-9]*$/.test(build)?' ('+build+')':'')+' · '+state;
}
export function activityPresentation(text){
  const pins=[...new Set(text.match(/\bD(?:10|[0-9])\b/g)??[])];
  const prefix='Same report · edge order unknown: ';
  const combined=text.startsWith(prefix);
  const clean=part=>part
    .replace(/^(Mouse button (?:pressed|released)) · D(?:10|[0-9])$/,'$1')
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
