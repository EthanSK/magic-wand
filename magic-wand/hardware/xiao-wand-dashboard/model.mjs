// Hardware-independent wire protocol and display state. No device access.
// Read by app.mjs and the dashboard tests. — author unverified; GPT-6.1 Sol
import {INPUT_LIGHTS,TOUCH_LIGHT_COPY,SENSE_CONTROL_ROLES,directWiring,senseRolePin,sensePinRole,sensePositionPin} from './control-roles.mjs';
export {senseRolePin,sensePinRole};
// A reading describes contact, not the LED output. Recording or another
// mode may own the light, and a missing report is never an inferred lift.
export function thumbState(touch,press,light){
  if(typeof touch!=='boolean'||typeof press!=='boolean')return 'Unknown';
  if(!touch&&!press)return 'Off the pad';
  const [description,colour]=press?(touch?['Pressing the pad','Bright blue']:['Pressing off the pad','Bright blue']):['Touching the pad','Dim blue'];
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
export {directWiring};
export function inputColour(name){
  const rgb=INPUT_LIGHTS[name];
  return Array.isArray(rgb)?'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join(''):null;
}
// Read the same physical layout as the Receiver. A missing map means raw
// readings only. Never label a D port by falling back to the old grip.
export const flexibleWiring=firmware=>firmware>=SENSE_CONTROL_ROLES.flexibleFirmware;
export function physicalWiring(firmware,calibration){
  const legacy=directWiring(firmware);
  if(!flexibleWiring(firmware))return legacy;
  const keys=Object.keys(legacy.positions);
  const values=Object.values(calibration??{});
  const valid=['mouse','touch','bottom-left','bottom-right'].every(k=>calibration?.[k])&&
    Object.keys(calibration).every(k=>keys.includes(k)||k==='mouse'||k==='touch')&&
    values.every(pin=>/^D(?:10|[0-9])$/.test(pin))&&new Set(values).size===values.length;
  const pin=key=>valid?calibration[key]??null:null;
  return {...legacy,mouse:pin('mouse'),touch:pin('touch'),positions:Object.fromEntries(keys.map(k=>[k,pin(k)]))};
}
export function positionsForFirmware(positions,firmware,calibration=null){
  const direct=physicalWiring(firmware,calibration);
  if(!direct)return positions;
  if(flexibleWiring(firmware))return Object.fromEntries(Object.entries(direct.positions).map(([key,pin])=>
    [key,{pin,fitted:!!pin,hasCurrentAssignment:true,evidence:pin?'user-identified':'unassigned',minimumFirmware:SENSE_CONTROL_ROLES.flexibleFirmware}]));
  const keys=Object.keys(direct.positions),allowed=new Set(Object.values(direct.positions));
  const selected=Object.keys(calibration??{});
  const lower=selected.length===2&&selected.includes('bottom-left')&&selected.includes('bottom-right');
  const valid=(lower||selected.length===keys.length)&&selected.every(k=>keys.includes(k)&&allowed.has(calibration[k]))&&
    new Set(Object.values(calibration)).size===selected.length;
  const pair=firmware>=SENSE_CONTROL_ROLES.twoKeyGrip.minimumFirmware;
  if(!positions&&!valid&&!pair)return positions;
  return Object.fromEntries(keys.map(position=>{
    const pin=valid?calibration[position]??null:pair&&position.startsWith('top-')?null:direct.positions[position];
    return [position,{pin,fitted:!!pin,hasCurrentAssignment:true,evidence:pin?'user-identified':'unassigned',minimumFirmware:direct.minimumFirmware}];
  }));
}
export const buttonPin = (button, firmware, calibration=null) => flexibleWiring(firmware)
  ? (calibration?.[({thumb:'mouse',middle:'bottom-left',index:'top-left'})[button.key]]??'—')
  : directWiring(firmware)
  ? ({thumb:directWiring(firmware).mouse,index:directWiring(firmware).positions['top-left'],middle:directWiring(firmware).positions['bottom-left']})[button.key]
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
  pointerOutputInterpolation:'Spreading a movement over several steps felt less responsive.',
  pointerCatchup:'You felt the pointer keep moving after your hand stopped. This combines late steps. The cause of the trailing movement was never confirmed.',
  touchToAimHUD:'You wanted to aim the HUD with its button alone. Requiring a second finger on the pad got in the way.',
  rainbowScreenshot:'You disliked the changing colours and preferred a single sky-blue line.'
});

// The developer notes record first-hand feedback. A setting being on
// doesn't mean it felt good. Changing a rating must never change a setting.
const GOOD_REASONS = Object.freeze({
  customHUDAim:'You liked reaching the menu with less wrist movement at 125%.',
  padFreeDoubleClick:'Two clicks off the touch pad worked well for selecting a word without moving the pointer.',
  upwardAim:'Aiming towards the ceiling felt good with this on.',
  scrollDirectionLock:'Keeping a scroll on one axis felt right. A small wobble to the side should not take you back a page.',
  controlDrag:'One hold worked well for dragging a slider inside a page.',
  debugBeamDrag:'The sky felt easier to control when the Wand followed the pointer.',
  screenshotPreview:'You liked seeing the area you’ll capture before letting go.',
  elevationGain:'Sideways aiming felt more natural with the tip raised. It was easier to move across the screen.',
  holdingStillDetection:'The pointer stayed put while aiming at one spot. This felt better than smoothing the shakes.',
  gyroRotation:'Moving the Wand while turning the wrist felt much more accurate with this on.'
});

// Only a delay in the indicated interaction earns the badge. Additional
// arithmetic or a different route alone does not imply a wait.
// Ethan wants to see how much delay and when, even in More. A rise,
// a smoothing time and an ignored movement are not cumulative timers. — GPT-6.3 Astra
const DELAYS = Object.freeze({
  hudRightClick:['250–300 ms after the last tap','Replaces the first tap window when you tap again','Start with the HUD closed. Tap twice for two apps back, three times for three.',
    'After the last quick tap','Up to +300 ms after a repeat','The Mac needs the whole count before it can go straight to the right app.',
    'One tap keeps its usual timing. Each repeat restarts the same window. A hold still responds as you aim.'],
  onPadDoubleClick:['Up to 220 ms on the second press','Overlaps the tap check on the second press','Release quickly to double-click. Move more than 3 points to drag from the original spot. If you hold still, the app gets a single press at 220 ms.',
    'Second press only','Up to +220 ms','The app needs a double-click to open an item and a single press to drag by one character.',
    'The 220 ms runs from the second press. It overlaps the tap check. Moving past 3 points or releasing early ends the wait immediately. At 100 points per second a drag takes about 30 ms to start. A shorter, quick drag can count as a double-click. There is no wait for a third click.'],
  pointerSmoothing:['8 ms average','Can add to other smoothing','The pointer can trail your hand on turns. Output-rate smoothing can add to this.',
    "Ongoing","8 ms smoothing","A few recent movements count so a shake looks smaller. Faster turns can feel a little behind.","This is the blend time. There is no fixed pause per reading. Output smoothing can add a separate delay."],
  pointerOutputInterpolation:['Up to 3 ms per step','Can add to pointer smoothing','Only the end of a step arrives later. Play back late movement takes priority.',
    "Ongoing","+0–3 ms","Spreading a step out fills brief gaps between reports.","The first part can go out now. The end can arrive up to 3 ms later, even with pointer smoothing on."],
  holdingStillDetection:['Up to 60 ms of evidence','Can add to smoothing','A clear move gets through immediately. After a stop, the Wand can use up to 60 ms of readings to tell a tiny move from wobble. There is no timer that forces the pointer to restart.',
    "After a stop","+0–60 ms","A tiny move needs enough direction to distinguish it from hand wobble.","Clear fast motion has no restart wait. A tiny straight restart can use the 60 ms evidence window. Continued wobble can stay still indefinitely."],
  pointerFiltering:['1–6 ms of smoothing','Replaces direct controls','A gentle filter takes the wobble out of sideways movement. Fast movement gets less help. It starts on the first reading.',
    "Ongoing","1–6 ms smoothing","Taking more than one reading softens shaky aim.","This replaces the direct controls. The 1–6 ms describes the filter response, not a wait before you can move."],
  pointerPlayback:['Up to 50 ms for late moves','Can add to input delay','Late steps play in order at double speed. This replaces Catch up late movement and Output-rate smoothing.',
    "Late moves only","+0–50 ms","Late steps need time to play in order.","On-time moves do not wait. This can add up to 50 ms after a stall. It replaces output smoothing and catch-up."],
  dropJoltGuard:['35 ms on contact · 120 ms on release','Overlaps click protection','Watch for a dip on contact or a bump up on release. Ignore up to 16 ms of that bump, even if it’s sharp. The click and drop happen immediately.',
    "Contact or release","+0 ms to drop","These are the brief moments when your thumb can tip the Wand. The pointer never waits for a future touch.","Only the brief vertical bump is ignored. It is never played back. With Touch to move on, lifting already stops the pointer. This cannot undo motion that happened before the pad reported a change."],
  buttonJoltGuard:['50 ms on press · 70 ms on release · up to 200 ms after a tap · 220 ms on a repeat press','Overlaps the hold decision','A tap takes effect immediately. A short move after a tap or at the start of a repeat press can be ignored.',
    "After taps","+0 ms to click · up to 200 ms to move","An accidental bump can split one triple click into separate clicks. The pointer stays on target while you tap.","The release guard fits inside 200 ms. A repeat press starts its own window of up to 220 ms. A longer stroke breaks through, but a small selection can lose its first movement. The Wand discards blocked movement. Scrolling stays responsive."],
  heldScrolling:['220 ms to tell a tap from a hold','Overlaps click protection','Both start at the press. A clear scroll can start sooner. Slow movement can take longer to recognise.',
    "Start of a hold","Up to +220 ms","The same button can click, drag or scroll. Moving clearly in one direction helps the Wand decide earlier.","Both clocks start when you press. This compares the usual hold threshold with any overlapping press guard. Movement may still be too small to recognise."],
  tapToClick:['200 ms of stillness','Can follow pointer smoothing','A fast stop can click sooner. This only affects automatic clicks.',
    "On a stop","Up to +200 ms","Stopping for a moment helps avoid clicks as you pass over a button.","The dwell starts once the pointer settles. A clear fast stop can trigger an earlier click."],
  heldScrollSmoothing:['40 ms average','Can add to a scroll ramp','Averages how fast you move the Wand. A second flick can then take time to reach full speed.',
    "While scrolling","40 ms smoothing","Blending recent speeds makes a bumpy flick feel more even.","The 40 ms blend affects speed changes. It is not a 40 ms pause. A repeat flick can also have its own speed curve."],
  smoothPageScroll:['90 ms to speed up','Replaces Speed up or slow down in the same direction','The page is already moving. Scroll-speed smoothing can also affect it. Releasing stops it immediately.',
    "Repeat flick","+0 ms to start","Adding speed gradually keeps a second flick from jolting the page.","The boost builds over 90 ms. It replaces the 80 ms curve, so the two never add up."],
  nativeScrollCurve:['80 ms to speed up','Can follow scroll smoothing','The first flick is unchanged. Another flick speeds up the page immediately. It reaches the new speed over 80 ms. Smooth scrolling takes priority.',
    "Repeat flick","+0 ms to start","An instant boost can feel like a jump. The page is already moving while the boost builds.","No wait to start. About a third of the extra speed is there by 20 ms, and all of it by 80 ms. Off applies the full boost at once. A separate speed average can soften both modes."]
});
// Rank the size of the setting, never claim a predicted or measured
// total. A ramp, a skipped wobble and a buffer have different effects.
// Read the numbers on the timing label so there is no second table of times.
const windows=Object.values(DELAYS).map(([badge])=>Math.max(...badge.match(/\d+/g).map(Number)));
const timings=Object.fromEntries(Object.keys(DELAYS).map((key,i)=>[key,{
  rank:1+windows.filter(ms=>ms>windows[i]).length,ms:windows[i],count:windows.length
}]));
function timingFor(setting,active,values){
  const timing=DELAYS[setting];
  if(!timing || (setting==='hudRightClick' && values?.hudTapVersion!==1))return;
  const [badge,combines,detail,when,extra,why,marginal]=timing;
  const firstPoint=setting==='onPadDoubleClick'&&values?.padClickVersion===1;
  const settle=setting==='onPadDoubleClick'&&(values?.padClickVersion===0||values?.padClickVersion>=3);
  const {rank,count,ms}=timings[setting];
  const overlap=setting==='heldScrolling'&&values?.buttonJoltGuard===true;
  const drop=setting==='dropJoltGuard'&&values?.buttonJoltGuard===true;
  const contribution=active&&drop?'Up to 50 ms more after a drop':active?(overlap?'Up to +170 ms':extra):'+0 ms now';
  const explanation=drop?'On a click release, the existing 70 ms fits inside this 120 ms window. Only the final 50 ms is extra, and only a brief upward kick is affected. Touch alone gets its own window. ':overlap?'The first 50 ms of the 220 ms hold overlap click protection. That leaves up to 170 ms beyond it. ':'';
  return {badge,combines,detail:firstPoint?'The first movement starts a drag. Release before 220 ms without moving to double-click.':
      settle?'Release quickly to double-click. A sudden jump of 4–8 points can take up to 20 ms to settle. Keep moving to drag sooner.':detail,when,why,rank,count,ms,contribution,
    marginal:(active?'':('No delay from this setting right now. If active, '+(overlap?'up to +170 ms':extra)+'. '))+explanation+(firstPoint?'Moving or releasing ends the wait immediately. There is no wait for a third click.':
      settle?'Up to 3 points of wobble are ignored. At 100 points per second, crossing 3 points takes about 30 ms. A sudden jump of 4–8 points gets up to 20 ms inside the same 220 ms limit. A short, quick drag may double-click instead. There is no wait for a third click.':marginal),
    links:DELAY_LINKS[setting]??[]};
}
// Pointer filtering replaces this whole set. The inactive reason below
// uses the same list, so the links and the explanation can't disagree.
const directControls=['landing-aim','smoothing','stillness','output-interpolation','acceleration','sensor-step-limit','fractional-steps'];
// Ethan: the part of a timing badge that names another flag is its own link.
// Point to card IDs, never to words in the copy. "Scroll smoothing" means
// scroll-smoothing (an average of hand speed that runs before the curve).
// smooth-page is the older Smooth scrolling, which replaces the curve.
// help: only the explanation mentions it. either: only one of these can run.
// Play back's "input delay" is a late report, not a flag, so it has no badge link.
const relate=(relation,ids,extra)=>({relation,ids,...extra});
const DELAY_LINKS=Object.freeze({
  onPadDoubleClick:[relate('Needs',['drag','scroll']),relate('Separate setting',['pad-free-double'])],
  calibrationNotice:[relate('Needs',['desk-calibration'])],
  pointerSmoothing:[relate('Can add to',['output-interpolation'])],
  pointerOutputInterpolation:[relate('Can add to',['smoothing']),relate('Replaced by',['playback'],{help:true})],
  holdingStillDetection:[relate('Can add to',['smoothing'])],
  pointerFiltering:[relate('Replaces',directControls,{group:'direct controls'})],
  pointerPlayback:[relate('Replaces',['catchup','output-interpolation'],{help:true})],
  dropJoltGuard:[relate('Overlaps',['jolt'])],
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
  [1798848826, 'review-outline'],
  [1798840069, 'recording-eight'],
  [1798838405, 'zone-play'],
  [1798829631, 'switch-wands'],
  [1798742100, 'editor-history'],
  [1798738801, 'pause-hud'],
  [1798738800, 'pause-review'],
  [1798737600, 'hud-transitions'],
  [1798732800, 'page-ramp'],
  [1798683958, 'app-gestures'],
  [1798680483, 'hud-backgrounds'],
  [1798655671, 'debug-shortcut'],
  [1798653560, 'on-pad-double'],
  [1798597370, 'calibration-notice'],
  [1798585340, 'calm-hud'],
  [1798502785, 'flow-circling'],
  [1798502784, 'recording-preview'],
  [1798416943, 'bedtime-trail'],
  [1798405800, 'nearest-hud'],
  [1798405300, 'spell-stats'],
  [1798337820, 'outer-levels cinematic-spells nature-trail trail-transitions'],
  [1798335800,'jolt','Move again 200 ms after a tap. Double and triple clicks still have 300 ms.'],
  [1798335799,'ink-reader','The second reader starts getting ready as soon as you turn it on. It checks joined letters a second way.'],
  [1798333694, 'landing-aim'],
  [1798329700, 'live-voice voice-notice'],
  [1798332676, 'smooth-hud'],
  [1798332100, 'held-shortcuts'],
  [1798331200, 'ink-exit'],
  [1798329300, 'ink-history ink-screenshot ink-reader'],
  [1798316088, 'free-aim'],
  [1798235350, 'slow-aim'],
  [1798234880, 'move-hud'],
  [1798163751, 'pointer-trail'],
  [1798162057, 'press-point'],
  [1796933175, 'smoothing stillness filtering rotation touch hud-touch drag scroll flick quiet-hold auto-click review-axis guide inversion'],
  [1796944708, 'output-interpolation'],
  [1796948811, 'catchup'],
  [1796952535, 'acceleration scroll-smoothing touch-centre hud-right-click screenshot held-hud-pointer scroll-latch fractional-steps sensor-step-limit'],
  [1796955734, 'jolt swap'],
  [1798156680, 'update-room hud-aim hud-follow-up pulse-speed better-taps relative-brake'],
  [1798078960, 'scroll-brake'],
  [1798077180, 'shot-preview'],
  [1798076410, 'direct-scroll'],
  [1798075064, 'resume-hud'],
  [1798074095, 'drop-guard'],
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
export const movedToMore=['hud-aim','native-curve','hud-colours','op1-aim','shot-preview','elevation-gain','resume-hud','sensor-step-limit','single-resize','smooth-page','scroll-smoothing','pad-free-double','scroll-direction-lock','desk-calibration','gyro-rotation','control-drag','beam-drag','output-interpolation','playback','rotation','flick','auto-click'];
// Ethan wants new features marked Experimental until explicitly accepted.
// A default, a pin, or a positive rating says nothing about trial status.
// Keep the pre-trial controls here so even a brand-new ID gets the badge.
const establishedFlags=new Set((
  // On 27 Dec Ethan accepted the existing More list. These were the last
  // nine trials in those 48 cards. New arrivals in More are still trials.
  'native-curve hud-colours op1-aim shot-preview elevation-gain resume-hud slow-aim '+
  'press-point hud-aim smoothing scroll single-resize scroll-smoothing pad-free-double scroll-direction-lock desk-calibration '+
  'gyro-rotation control-drag beam-drag playback rotation flick auto-click acceleration native-triple '+
  'touch drag guide touch-light touch-centre screenshot held-hud-pointer scroll-latch fractional-steps '+
  'circle-shot shot-cursor swap quiet-hold output-interpolation catchup hud-touch rainbow-shot review-axis inversion smooth-page sensor-step-limit'
).split(' '));
// Ethan: distinguish a visual change from a change to how the Wand works.
// Classify the feature itself, independently of its placement or trial status.
const visual=['Visual'],behaviour=['Behaviour'],both=['Visual','Behaviour'];
const visualChanges=new Set([
  'review-outline', 'calibration-notice',
  'recording-preview', 'bedtime-trail',
  'spell-stats',
  'hud-transitions','hud-backgrounds','calm-hud','outer-levels','cinematic-spells','nature-trail','trail-transitions',
  'pointer-trail','smooth-hud','update-room','pulse-speed','live-voice','voice-notice',
  'hud-colours','op1-aim','shot-preview','guide','touch-light','rainbow-shot'
]);
const mixedChanges={
  'zone-play':['New details appear as you play in the Debug sky.','Each scene responds to your clicks and drags in new ways.'],
  'hud-follow-up':['An arc marks an item that keeps the HUD open.','Select All leaves the HUD open so you can choose another action.'],
  'move-hud':['The HUD stays where you place it.','Drag a card to move the HUD. Double-click without dragging to reset it on this screen.'],
  'shot-cursor':['You can see the pointer as you draw.','The saved screenshot includes the pointer if it falls inside your selection.']
};
function flagImpact(id){
  return mixedChanges[id]?both:visualChanges.has(id)?visual:behaviour;
}
export function impactHint(flag,kind){
  const mixed=mixedChanges[flag.id];
  if(mixed)return [kind+' · '+flag.name,mixed[both.indexOf(kind)]];
  return [kind+' · '+flag.name,kind==='Visual'?'Only what you see changes. The controls work the same way.':'This changes how the Wand works.',flag.note];
}
const experiments={
  'switch-wands':'Release the controls on one Wand. Press and release a button on another saved Wand. Wait for its name. If you’re recording, the same recording continues. Use the new Wand to finish.',
  'pointer-trail':'Turn this off mid-trail. The effects stop and your HUD still responds. Power Mode saves your choice here and in Settings.',
  'editor-history':'In a short file in VS Code, visit two locations. Hold the mouse button, swipe sideways and release. Compare with an unwrapped line wider than the editor.',
  'pause-hud':'Open Home. Reach out to an outer button. Touch the pad, move your wrist back, then lift and continue from that button.',
  'review-outline':'Open Review changes in VS Code and circle the Wand. Turn the other way. The green tip follows you. Stop moving and watch the ring fade.',
  'pause-review':'Open Review changes or Stage files. Rest your thumb on the pad and draw circles. Lift it and start a new circle to navigate.',
  'hud-transitions':'Move out through VS Code mode to Review changes. Go all the way out for Stage files. Sweep back towards the centre. Compare with Power Mode off.',
  'hud-right-click':'With the HUD closed, point at a safe spot and double-click the HUD button to open the shortcut menu. With the HUD open, double-click to close it.',
  'hud-backgrounds':'Open Home. Turn Realivy mode off and switch the pictures on and off. Try HUD close-ups for a tighter crop.',
  'calm-hud':'Open the Home HUD and compare the cards. Close-ups show less of each scene. Turn this off to see the full landscapes again.',
  'bedtime-trail':'Try switching this off in the two hours before bed. If you find the dimmer trail harder to follow, leave it off.',
  'live-voice':'While recording, speak quietly and then louder. Compare the red light and the flames.',
  'on-pad-double':'Click twice on a word with your thumb on the pad. Then drag on the second press to select part of the word.',
  'calibration-notice':'Turn this on, set the Wand down and leave the buttons free. Look for “Wand calibrated” when a new reading is saved.',
  'voice-notice':'If Agent Flow is closed, press the speech button. A notice tells you how to try again.',
  'nearest-hud':'Start towards the top item. Lean slightly towards the next one just as you reach the ring. Compare the first choice with this off and on.',
  'smooth-hud':'Aim at one item, then lean slightly towards its neighbour. Compare how the outline stretches with this on and off. The same movement selects the same item.',
  'app-gestures':'Open Codex. Hold the mouse and left buttons. Move sideways and back. Each return should show Cycle speed sent. Let go of either button to stop.',
  'debug-shortcut':'Close the HUD. Press the left and right buttons together without clicking the middle. Hold for half a second. Let go of both before trying again.',
  'held-shortcuts':'Hold the left button and press the mouse button. Release the left button. Current app stays open until you release the mouse button too.',
  'ink-exit':'Double-click the HUD button while your hand is moving. The page closes without sending the draft. Two very quick pen strokes can also close it.',
  'ink-screenshot':'Write half a word, take a screenshot, then finish the word.',
  'ink-history':'Write a test word. Adding another stroke updates that attempt. Turning this off deletes the saved attempts.',
  'ink-reader':'Write two words with a pause and a gap. Check the preview before you submit. If a word is missing, add a stroke or undo it.',
  'recording-eight':'Start recording and trace a loose figure eight at any angle. Move as you like. Lift your thumb and try underlining a word. The flame follows without starting another spell.',
  'zone-play':'Try a few moves in the same scene. Turn this off to play the original version. You can still travel between scenes.',
  'outer-levels':'Hold the beam still in the sky until the colour changes. Drag a world to stay there. You can also pick a scene from the sky menu.',
  'flow-circling':'Record in Agent Flow. Circle a sentence and go a little past the start. Open the HUD and sweep back and forth twice along a different line. Look for two screenshots in the recording.',
  'recording-preview':'While recording in Agent Flow, click the bolt, flame or leaf to try a trail. Click it again to go back to Auto.',
  'spell-stats':'Try a long spell. The figures update twice a second and clear with the spell. Turn this off to keep the corner clear.',
  'cinematic-spells':'Choose Latest for both settings. Change direction briskly to cast a mouse spell, then click and drag. Hold still and let go of the button. Keep moving with your thumb on the pad, then lift it to finish.',
  'nature-trail':'Turn the HUD border off. On the latest Magic Trail, the leaves still follow your pointer in the HUD.',
  'trail-transitions':'Try turning while moving quickly. Blue sparks shoot past the turn, while a green trail sheds leaves.',
  'landing-aim':'Sweep towards a small button, then slow your hand to line up the last few points. Turn this off if you prefer the usual sensitivity as you slow down.',
  'free-aim':'Aim at a small button. Move towards it slowly, then change direction slightly. Compare the last few points with this off.',
  'slow-aim':'Move slowly toward a small target. Compare how far the pointer gets with this on and off.',
  'move-hud':'Drag a card with the Wand or your mouse. Double-click without moving to reset this screen. Turn this off to click through the HUD.',
  'page-ramp':'In Codex or Chrome, slow down to a crawl and give the Wand a small push. Try it again with this off to compare the jump in speed.',
  'fine-page':'Start a very slow scroll. The first step should feel as small as the next one. Fast scrolls stay the same.',
  'update-room':'Look for the white room when a new version of Debug View arrives. A normal reload skips it.',
  "hud-follow-up":"Look for the short arc on Select All. Other single actions still close the menu when you release.",
  "pulse-speed":"Rest your thumb on the pad, then move the pointer faster. Blue gets brighter. Move between HUD items for a green pulse. Record a few words to see red change with your voice. Blue dims alongside either colour.",
  "upward-aim":"Pick up the Wand, point forwards and move right. Raise the tip towards the ceiling, then move right again.",
  "better-taps":"Tap twice after a fast sweep. Try again with a firm tap. Then move right, lift and move right again. Only the two rightward sweeps should keep the pointer moving.",
  "relative-brake":"Start scrolling down slowly. Flick up hard to slow the page or stop it. Ease off at a crawl and flick up again to reverse. Now scroll to the bottom. If the app reports the end, flick up once to turn.",
  'scroll-brake':'After a fast flick down, ease back up gently. The page should keep moving down more slowly. Try it again after a pause. With Reverse gradually or quickly on Latest, ease off and flick up again to reverse. With it off, flick back firmly. A sideways swipe still goes to the app.',
  'direct-scroll':'This is a trial. Scroll a little, then hold your hand still. The page should stop. Turn this off to keep scrolling while you hold the button (Enhanced).',
  'native-curve':'Flick twice in the same direction. The second boost builds over 80 ms. Pause your hand, then move slowly the same way to slow down. Turn this off for the whole boost at once.',
  'op1-aim':'Tap a small target and check the distance in the pop-up. This measures movement without correcting it. Turn it off to stop measuring.',
  'notification-drag':'Send a test notification. Press once and hold over the banner, then flick sideways and release.',
  'elevation-gain':'Try the same sideways movement with the Wand level and raised. A small movement can go farther when tilted. Turn this off to compare.',
  'shot-preview':'Draw around a small area. The faint box previews the crop but can cover details. Turn this off to see only the final box.',
  'stillness':'Try aiming at two tiny buttons. Holding still should look steadier, but a tiny correction may be harder. Turn this off to compare.',
  filtering:'Move slowly along a line. The filter softens sideways wobble but may soften a turn too. Turn this off to compare.',
  'hud-colours':'Open the same menu over a dark and a light window. If a label is harder to read, turn this off for the original colours.',
  'resume-hud':'Try changing chats with this off. Release and bring the Wand back. Hold again to change chats or tap to choose another item.',
  'parked-hud':'Hold the HUD key and release in the centre. On gives the pad and mouse click to the menu. Turn this off to use the desktop pointer.',
  'drop-guard':'Tap or lift your thumb. The Wand ignores small bumps, which may also hide a tiny correction. Turn this off to compare.',
  jolt:'Try three taps on a word. Then tap, hold the next press and move far enough to select text.',
};
// Ethan calls a switch Debug when it measures something without changing
// control behaviour. An experiment can also be a diagnostic. Keep both cues.
// Frame timing is separate from click and pointer latency.
const diagnosticHelp={
  'calibration-notice':'Watch for a new desk reading. A restore or an unchanged reading stays quiet. Check Automatic calibration for the current status.',
  'spell-stats':'Measures animation work while you cast. Skips count discarded trail movements. The Receiver still sends your pointer movements as usual.',
  'update-room':'Only the Debug View changes. The room never delays your input or a Receiver update.',
  'op1-aim':'This test shows how far the pointer moved during each click. It won’t steady your aim. Turn it off to stop measuring and clear the results.'
};
export function experimentHelp(id,label,note){
  if(establishedFlags.has(id))return null;
  return experiments[id]||('Try '+label+' with the switch on and off. '+(note||'')+' Change it back if the result feels worse.');
}
const accessibility={
  'pointer-trail':'Checks the scroll bar while scrolling to see if the page has reached its limit. If the app doesn’t share a range, the lines keep showing the Wand’s input. No page text or images are read.',
  'header-drag':'Hold on a title bar or a custom header and move the Wand. On a Codex tab, move sideways to scroll. To move a tab, tap it, then hold and drag.',
  'control-drag':'Reads the type of control under the pointer. A slider or scroll bar can take priority over the page.',
  'single-resize':'Looks for handles or edges while the Wand checks the resize arrow. Either can start a drag. The Wand doesn’t wait for both answers.',
  'notification-drag':'Checks for a banner or stack under your pointer. If the first check fails, the Receiver checks the banner’s position. Without a confirmed banner, a sideways flick can still navigate the app.',
  'beam-drag':'Checks the button ID and local Debug address so the beam and card handles can drag inside a scrolling page.',
  'early-scroll':'Needs a confirmed scroll area. The check runs during the usual hold, never for every movement.',
  'scroll':'When you hold the mouse button, the Wand checks what is under the pointer to choose a drag or scroll.',
  'drag':'Checks controls and scroll areas when you press. Once a drag starts, it follows ordinary pointer movement.'
};
export const powerName='Power Mode (Magic Trail)';
export function trailStatus(view,settings){
  const mode=view.flags.find(item=>item.setting==='wandAnimations');
  const chosen=view.available?mode?.selected:undefined;
  if(typeof chosen!=='boolean')return {message:'Waiting for Wand Receiver to confirm Power Mode.'};
  const saved=settings?.resetValues?.wandAnimations;
  const trial=mode.sessionOnly?' For this session.'+(typeof saved==='boolean'?' Saved choice is '+(saved?'On.':'Off.'):''):'';
  const message=chosen?'Try a trail to change the look for each mode.':'Your trail, spells and recording flames are off. Your choices are saved.';
  return {chosen,state:chosen?'On':'Off',message:message+trial};
}
// Show each revised control once, then respect any new order Ethan picks.
const revisionKeys = {
  'cinematic-spells':'evolution','notification-drag':'banner','page-ramp':'ramp',
  'on-pad-double':'pad','early-scroll':'start','held-shortcuts':'pair','pulse-speed':'light','pointer-trail':'trail',
  'upward-aim':'ceiling','better-taps':'taps','relative-brake':'brake','nature-trail':'ivy','hud-backgrounds':'pictures',
  'hud-right-click':'switchApps',
};
export function savePins(order){
  const saved={order};
  for(const [id,key] of Object.entries(revisionKeys)) saved[key]=updatedAt.get(id).time;
  return saved;
}
export function restorePins(saved){
  const order=Array.isArray(saved)?saved:saved?.order;
  if(!Array.isArray(order))return [];
  return order.filter(id=>!Object.hasOwn(revisionKeys,id)||saved[revisionKeys[id]]===updatedAt.get(id).time);
}
const revisedPins=new Set([...Object.keys(revisionKeys),'header-drag','flow-circling','move-hud']);
// Keep only visible IDs, once each. New pins keep their default slots.
// This stores presentation order in this viewer, never a receiver setting.
export function pinnedOrder(ids,saved){
  if(!Array.isArray(saved))return ids.slice();
  // Orders saved before Move the Wand HUD returned to Main lack that
  // pin. Surface the revised controls once. The next manual order
  // includes the returned pin and wins over these suggested positions.
  const earlier=ids.includes('move-hud')&&!saved.includes('move-hud');
  const retained=[...new Set(saved.filter(k=>ids.includes(k)&&!(earlier&&revisedPins.has(k))))],known=new Set(retained);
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
// Record the most recent change a person can feel or use. A build,
// reordered pin or copy edit alone is not a new version of a feature.
const updatedAt=new Map([
  [1798854605,'pointer-trail','Scroll to send out neon drops, fireballs while recording or flowers in the HUD. A slow scroll gives them longer to travel. V24 keeps the earlier effects.'],
  [1798848826,'review-outline','A faint green ring follows the direction you turn in Review changes.'],
  [1798848825,'pointer-trail','Small crumbs of earth fall from the green HUD vine. The trail follows your scroll speed. V23 keeps the brown stem and earlier speed.'],
  [1798848824,'cinematic-spells','Start with a brisk movement. Blue lightning opens into a long arc. The recording flame moves through six living spells. V6 keeps the branching lightning and folding flame.'],
  [1798845362,'cinematic-spells','The mouse spell cycles through 15 shapes. Fine lightning branches out behind the pointer. Keep your thumb on the pad to click, drag or scroll during a mouse or recording spell. V5 ends the spell on a drag.'],
  [1798840069,'recording-eight','Start a recording spell with a figure eight so you can point things out with just the flame.'],
  [1798838530,'cinematic-spells','Keep moving to turn lightning into a rotating 4D cube or draw new shapes out of the recording flame. V4 keeps the earlier spells.'],
  [1798838405,'zone-play','Explore new ways to play in every Debug scene.'],
  [1798834115,'pointer-trail','Power Mode (Magic Trail) is one saved switch. Your trail comes back with the looks you chose.'],
  [1798829631,'switch-wands','Use the first press on another saved Wand to switch to it.'],
  [1798807429,'notification-drag','After you flick a banner away, the pointer returns to where you pressed.'],
  [1798769960,'page-ramp','A fresh flick starts with normal wheel steps. Smaller steps make it easier to speed up again after slowing down.'],
  [1798745083,'early-scroll','A steady tilt could start with a jump. The first wheel step now matches the speed of your tilt.'],
  [1798744264,'better-taps','Tap twice to centre the pointer. Only two deliberate sideways sweeps in the same direction keep it moving.'],
  [1798742100,'editor-history','Go back or forward in a VS Code editor with a sideways swipe. Text that extends off the side keeps scrolling.'],
  [1798741620,'better-taps','A big knock can still be a tap. A deliberate sweep on either touch keeps the pointer moving.'],
  [1798739960,'upward-aim','Back to the V2 aiming behaviour. With V3 the pointer could stay reversed after pickup.'],
  [1798738801,'pause-hud','Touch to keep your place on the HUD. Lift to continue aiming.'],
  [1798738800,'pause-review','Use the pointer in a review without jumping to another change.'],
  [1798737600,'hud-transitions','Open the outer buttons smoothly and see which one lifts as you aim, even with Power Mode off.'],
  [1798737510,'hud-right-click','Double-click from closed to right-click. Trying V1 replaces right-click with switching back one app per tap.'],
  [1798736391,'better-taps','Two light taps can count even when the tip jumps further. A matching second jolt moves the pointer less.'],
  [1798736364,'relative-brake','Ease back to a slower crawl. At a confirmed top or bottom, one flick can take you back. V8 needs a brake first.'],
  [1798734983,'upward-aim','Keep moving the pointer in the same direction as you go past straight up and come back down. V2 can turn it around.'],
  [1798734726,'better-taps','Two light taps can centre the pointer even if the tip wobbles in different directions. V3 checks one tap at a time.'],
  [1798727347,'early-scroll','On a page, a clear tilt that picks up speed can scroll sooner. In V2 a small movement usually waits 180 ms.'],
  [1798727346,'on-pad-double','A sudden jump of 4–8 points on your second press gets up to 20 ms to settle. Keep moving to drag straight away. V2 starts a drag past 3 points.'],
  [1798723775,'relative-brake','The page must already be crawling or stopped before a fresh flick can reverse it. V7 can turn while it’s still moving quickly.'],
  [1798723773,'pointer-trail','Use Try a trail to choose a look for each mode. Electricity builds more gently. V22 keeps the earlier effects.'],
  [1798723772,'nature-trail','On Latest, switch the ivy around the HUD on or off and keep the moving Realivy trail either way.'],
  [1798723771,'hud-backgrounds','Home pictures start off. If you already chose to show them, they stay on.'],
  [1798723770,'pulse-speed','Blue dims alongside red or green. The Wand pulses green when you move to another HUD item with Agentic Mouse 560 or later.'],
  [1798723769,'better-taps','A small jolt that springs back can count as a tap. V2 rejects more than four points of movement.'],
  [1798678292,'on-pad-double','A jolt of up to 3 points on the second press can still count as a double-click. V1 starts dragging on the first movement.'],
  [1798678201,'held-shortcuts','Hold either button to stay in Current app or keep drawing a screenshot. V3 ends the shortcut when you release the side button.'],
  [1798677368,'better-taps','Moving the pointer on either touch cancels centring. V1 only checks the timing.'],
  [1798677367,'pointer-trail','Circle twice in the HUD for a journey through space. With the HUD closed, keep changing direction to cast. A brief thumb lift keeps your progress if you keep shaking. V21 uses the same gesture everywhere.'],
  [1798653791,'relative-brake','The page must slow first. A lighter second flick can then turn it. V6 takes a firmer flick.'],
  [1798598400,'pulse-speed','Blue brightens more gradually. Even a quick sweep starts gently. Choose V3 for the earlier response.'],
  [1798597800,'relative-brake','Once the page slows, a fresh flick can reverse it while you are still adjusting the speed. V5 needs a longer pause or a deeper dip in speed.'],
  [1798593960,'relative-brake','The first move back only slows or stops the page, even after a slow start. Ease off and flick again to reverse. V4 allows one much faster flick to reverse.'],
  [1798589280,'pointer-trail','Echo Bells and Snapline Sling join the six earlier scenes. A sharp turn into a rough circle is less likely to start a spell. Choose V20 for the previous response.'],
  [1798587500,'relative-brake','A return at about the same speed slows the page. Ease off and flick again to turn. V3 turns sooner on a single return.'],
  [1798584726,'pointer-trail','A pair of small brackets closes around the pointer when a drag starts. Extra blue waves appear a little later. Choose V19 for the previous response.'],
  [1798584364,'pointer-trail','Change direction several times to cast. Circles keep a spell going once it starts. Choose V18 to cast on the third circle.'],
  [1798583198,'header-drag','Hold and move sideways to scroll through Codex tabs. Tap, then hold and drag to move a tab. A title bar or custom header still takes one press.'],
  [1798582731,'pointer-trail','Touch the pad for a glint beside the pointer, even before you move. Choose V17 for the earlier touch response.'],
  [1798583812,'flow-circling','Complete the loop and keep going a little way. Tiny loops need a second turn. A wider outline can keep both edges in the same screenshot.'],
  [1798582730,'flow-circling','Sweep back and forth along a line or circle a subject while recording, even with the HUD open. V2 keeps circles alone outside the HUD.'],
  [1798580415,'pointer-trail','Circle a spot three times to cast. Blue lightning forks at turns. Choose V16 to cast with quick changes of direction.'],
  [1798580414,'flow-circling','One clear loop can add a screenshot during a recording. V1 waits for about two and a half loops.'],
  [1798580413,'move-hud','Drag a card straight away with the Wand or mouse. Double-click to reset just this screen.'],
  [1798580412,'nature-trail','Watch leaves sway around the HUD. While recording, flames run along the ivy trail.'],
  [1798508212,'pointer-trail','Turn sharply while recording to send a loop of fire past the sparks. Choose V15 for sparks alone.'],
  [1798508211,'cinematic-spells','Keep casting with the HUD open to watch a herd cross the river at sunset. V3 keeps the forest throughout the opening.'],
  [1798505373,'header-drag','You can drag a custom header in apps that mark it for the Wand. The buttons beside it still work.'],
  [1798502783,'notification-drag','A single press and a short sideways flick now drag the banner. V5 sends a swipe without moving the pointer.'],
  [1798505357,'pointer-trail','Touch the pad for a spark and keep aiming with a small flame. Choose V14 to hide the flame on contact.'],
  [1798505356,'cinematic-spells','Keep going past the opening for changing landscapes and waves. V2 keeps the earlier sky.'],
  [1798505355,'flow-circling','Keep circling in a bigger loop to replace the screenshot in Agent Flow.'],
  [1798502782,'pointer-trail','Circle a word to point it out. Quick changes of direction build a spell. Choose V13 for spells that start with circles.'],
  [1798502781,'spell-stats','See timing during line spells and early turns, even before a scene opens.'],
  [1798502780,'cinematic-spells','A lit storm, forest or solar system builds as you keep changing direction.'],
  [1798491195,'pointer-trail','The flame bends back at the foot of the pointer to leave text clear. The blue trail crackles near the tip and settles behind it. Choose V12 for the taller flame or V11 for the upright flame.'],
  [1798491194,'cinematic-spells','Keep circling past the white room while recording. A new orbit bends the light, pulls gas from a companion and changes with each cast. Choose V1 to compare.'],
  [1798418701,'pointer-trail','While recording, the flame bends back as you move and rises again when you stop. Choose V11 for the upright flame.'],
  [1798413030,'free-aim','Once you start moving, you can slow down or turn without having to get moving again.'],
  [1798413020,'ink-reader','Checks for missed words after a pause and a gap in your writing. An ellipsis shows where a word is missing.'],
  [1798413010,'ink-exit','A quick double-click still closes the page if your hand moves.'],
  [1798413000,'landing-aim','Off by default. You preferred the usual slowdown near a target.'],
  [1798405300,'pointer-trail','Scroll from the leading edge of the pointer. Lightning changes to sparks while recording and leaves with the HUD open.'],
  [1798333694, 'landing-aim'],
  [1798330700,'pointer-trail','Keep circling to build a storm, a forest or a solar system. The longer you circle, the longer it takes to fade.'],
  [1798329300,'pointer-trail','Purple dots mark a selection drag over the coloured streams. In Debug the beam follows the same colours.'],
  [1798329300,'free-aim','Small movements count towards a slow drag, even before you pick up speed.'],
  [1798377635,'notification-drag','Reversed short swipes and kept the same speed.'],
  [1798405950,'pulse-speed','The light stays faint red between words so speech stands out at the same peak brightness.'],
  [1798332500,'pulse-speed','Blue follows pointer speed. Green responds to the HUD. Red follows your voice and stays dim in silence.'],
  [1798332500,'fine-page','A slow scroll starts with one pixel instead of a whole line.'],
  [1798332500,'notification-drag','A shorter swipe can dismiss a notification.'],
  [1798329300,'pulse-speed','The flames follow the red recording light. Even a quiet moment has a visible beat.'],
  [1798328478,'pointer-trail','Build up streams of light as your circles drift across the screen. Try quick sweeps for a streak of lightning.'],
  [1798328478,'free-aim','Trace a slow curve or make a tiny adjustment from rest.'],
  [1798328478,'move-hud','Drag on the first or second press. Release a still double-click to reset.'],
  [1798315586,'pointer-trail','Lift your thumb while recording and flames rise from the red streams. Touch the pad to aim.'],
  [1798315586,'slow-aim','Off by default so the pointer adds no extra travel while you adjust your aim.'],
  [1798310000,'pointer-trail','Only the Wand leaves streams of light. Switching to your mouse clears them.'],
  [1798249251,'pointer-trail','The streams spread out and throw off sparks as you draw circles.'],
  [1798239701,'pointer-trail','Blue streams build up as you circle. The trail turns to lava during recording.'],
  [1798234880,'pointer-trail','The streams stay where you drew them. Adjust individual effects in Settings.'],
  [1797646237,'desk-calibration','Improved how the Wand checks for a resting position.'],
  [1797992258,'smooth-page','Kept sideways swipes available.'],
  [1798045745,'single-resize','Added the resize arrow check.'],
  [1798158058,'native-curve','Off by default. The opposite-direction brake works independently.'],
  [1798160041,'fine-page','On by default to smooth out very slow scrolling.'],
  [1798160041,'jolt','A steady second press can start a small selection sooner.'],
  [1798236247,'relative-brake','Speed up on the way back to turn sooner, even just after the page slows to a stop.'],
  [1798158240,'stillness','Follow the distance you cover, even when your speed varies.'],
  [1798046822,'native-curve','A slower stroke can slow down a fast scroll.'],
  [1798051347,'native-triple','Steadier aim between taps.'],
  [1798067801,'circle-shot','Smoothed the line while drawing.'],
  [1798156900,'jolt','Repeat taps are protected until you move far enough to drag.'],
  [1798156680,'scroll-brake','Choose how fast to move back to reverse. A slower return keeps slowing the page.'],
  [1798149120,'hud-colours','The original menu colours are back by default.'],
  [1798149081,'op1-aim','Moved to More and marked Debug.'],
  [1798149055,'scroll-brake','A short, gentle return slows the page even after a pause. Flick back to reverse.'],
  [1798148120,'parked-hud','Off gives you back the desktop pointer and ordinary clicks after you release the HUD key.'],
  [1798148120,'resume-hud','Now off by default so Copy and Paste stays selected when you release the HUD key.'],
  [1798150000,'touch-light','Dim blue on touch, bright blue on click and a blue pulse while scrolling.'],
  [1798078185,'stillness','Keeps a slow, steady movement going through small wobbles.'],
  [1798149240,'drop-guard','A sharp vertical bump can no longer slip through just because it moved far.'],
  [1798078185,'filtering','Lighter smoothing keeps more of your movement.'],
  [1798150000,'notification-drag','Swipe a banner without moving the pointer.'],
  [1798078185,'sensor-step-limit','Now off by default. The 25 ms limit is still available.'],
  [1798078185,'early-scroll','Shows when a clear gesture beats the usual hold time.'],
  [1798149240,'jolt','A fast flick on the next press no longer starts a selection drag.']
].sort((a,b)=>a[0]-b[0]).map(([seconds,id,note])=>[id,{time:seconds*1000,note}]));
export function featureAge(id,now,updated=false){
  const change=updatedAt.get(id);
  if(updated&&(!change||!addedAt.has(id)||change.time<=addedAt.get(id)))return null;
  const added=updated?change.time:addedAt.get(id);
  if(!added)return null;
  const elapsed=Math.max(0,now-added);
  const [seconds,unit]=ageUnits.find(([s])=>s*1000<=elapsed)??ageUnits.at(-1);
  const n=Math.floor(elapsed/(1000*seconds));
  return {added,...(updated?{note:change.note}:{}),label:n?(updated?'Updated ':'Added ')+n+' '+unit+(n===1?'':'s')+' ago':updated?'Just updated':'Just added',
    next:added+Math.min((n+1)*seconds,ageUnits[ageUnits.findIndex(row=>row[1]===unit)-1]?.[0]??Infinity)*1000};
}

// The original problem behind each control. Describe the design purpose
// where there was no specific request. Keep private history out of Debug.
const purposes=Object.freeze({
  'hud-backgrounds':'You wanted to keep the Home pictures while the ivy was off.',
  'calm-hud':'You found it hard to tell the cards apart when each showed a whole landscape.',
  'pointer-trail':'You wanted the lights in the Debug sky to follow quick movements without covering a precise target.',
  'press-point':'You aim as you press. A small wobble while lifting your thumb could put the click beside the target.',
  "native-curve": "A second flick could make the page jump straight to a much faster speed. This eases into the extra speed and lets you slow down with a gentle stroke in the same direction.",
  "op1-aim": "Pressing the switch can nudge your aim off a small target. This measures how far the pointer moves between the first available switch signal and the click, without correcting it.",
  "early-scroll": "A deliberate scroll could feel slow to start. Once you’re moving steadily up or down on a page, scrolling can begin before the usual hold time runs out.",
  "elevation-gain": "When you point the tip up, the same sweep can move the pointer less far sideways. This keeps it from feeling sluggish when you lean back.",
  "single-resize": "It’s easy to slip off a narrow resize handle while double-clicking. One hold lets you resize as soon as you see the arrows.",
  "scroll-direction-lock": "A sideways wobble while scrolling down could take you back a page. Once a scroll starts, little movements across it won’t switch you to the other direction.",
  "stillness": "A little hand wobble can take the pointer off a small target. The aim is to keep it still there while letting a slow, deliberate move in one direction through.",
  "on-pad-double": "You can open an item without moving your thumb to the black strip. You can still select part of a word by moving on the second press.",
  "pad-free-double": "With your thumb off the pad, you’re more likely to be opening something than starting a selection. You can double-click on the black strip and keep the pointer still.",
  "scroll": "One button needs to handle both clicking and scrolling. A quick tap clicks, and holding it on a page lets you scroll without dragging the text.",
  "sensor-step-limit": "If a reading goes missing, the next one can make the pointer jump as if you moved at that speed the whole time. This limits how far one late reading can take you.",
  "jolt": "Pressing the button can bump the pointer off a small target. Even a little movement between taps can turn a double-click into two separate clicks.",
  "notification-drag": "Drag a notification with one press and a short sideways flick.",
  "smooth-page": "Slow scrolling could still jump between steps, especially right at the start. This trial uses smaller steps from the very first movement.",
  "smoothing": "The pointer could look jagged during a steady sweep. Averaging a few readings softens those jumps, though it can make turns feel a little late.",
  "filtering": "You wanted tiny straight movements to come through without every sideways tremor moving the pointer.",
  "scroll-smoothing": "One shaky reading could set the speed for a whole scroll. Averaging a few readings makes a brief bump matter less.",
  "desk-calibration": "Each sensor can read a little differently even when it’s still. The Wand learns its own resting readings on the desk so you don’t have to calibrate it by hand.",
  "gyro-rotation": "A fast sideways sweep can make the Wand misjudge which way is up. Tracking your wrist turn between steady readings helps keep the pointer from climbing or dipping.",
  "upward-aim": "Near the ceiling, the Wand remembers which way is right. If you go past straight up, the pointer can reverse. Lower the tip to point forwards again.",
  "header-drag": "Grabbing the top of a window should move it in one go. You shouldn’t have to do a second click just because the window contains a page that scrolls.",
  "control-drag": "A slider or scroll bar can sit inside a page that also scrolls. When you grab the control, it should move under your hand without scrolling the page underneath.",
  "beam-drag": "Aiming the beam in the sky could take you back a page or scroll Debug away. A hold here lets you play with the sky or move a card by its handle.",
  "playback": "Jumping straight to the latest position loses the path your hand took. This lets you see recent moves in order, even if the pointer has to catch up after you stop.",
  "rotation": "You should be able to hold the Wand at a comfortable angle and still move straight up. This keeps a twist of your wrist from turning an upward movement into a diagonal one.",
  "flick": "The first control layout let you scroll up without holding a button. A quick upward flick followed by a slow return kept that gesture separate from normal pointing.",
  "auto-click": "You can click just by stopping on a target. You don’t have to press a button and risk nudging the pointer.",
  "acceleration": "A small movement should let you aim at a tiny button. A quick sweep should still take you across the screen.",
  "native-triple": "Three clicks on text can select a whole line or paragraph. The app decides what to select, just as it does with a regular mouse.",
  "touch": "You can move the Wand back to a comfortable position without moving the pointer. Lift your thumb while you reposition, then touch the pad to carry on.",
  "drag": "Trying to scroll through text could select it by mistake. A tap followed by a hold gives you a separate way to select text or drag something.",
  "touch-light": "A light touch and a full click do different things. The blue light gets brighter when you press down.",
  "touch-centre": "You can bring the pointer back to the middle of the screen and keep the mouse button free for double-clicks. Tap the pad twice, lightly enough that the switch doesn’t click.",
  "hud-right-click": "One tap switches apps. Two taps from a closed HUD open the shortcut menu at the pointer.",
  "pause-hud": "Keep your place while you move your wrist back. You can reach a distant button in two short movements.",
  "switch-wands": "Checks for a new press and release on a saved Wand. Touching it, moving it or plugging it in keeps the current Wand in control. Release any held buttons first. Your recording carries on when you switch.",
  "editor-history": "A sideways swipe can go back or forward in VS Code. The Wand leaves long lines, review sessions and areas it cannot identify alone.",
  'review-outline':'Follow clockwise and anticlockwise turns without looking away from your code. This only draws a guide.',
  "pause-review": "While you select text, moving the pointer around should leave the current change or file alone.",
  "hud-transitions": "You wanted the buttons to open smoothly without turning the trail, ivy or pictures back on.",
  "screenshot": "You can start a screenshot while using Agent Flow without reaching for the keyboard. Three clicks open the Mac’s crosshair so you can drag out the area.",
  "held-hud-pointer": "Sometimes you want to move the pointer while holding the menu button. This switch only applies while you hold the key.",
  "scroll-latch": "Keeping a long page moving used to mean drawing circles with your wrist. Now you can make one stroke, rest your hand and keep holding until you want to stop.",
  "fractional-steps": "At low speed, one reading can be too small to move the pointer. Keeping those tiny amounts lets them add up instead of disappearing.",
  "circle-shot": "You can draw around something without dragging from one exact corner to another. The widest and tallest parts of your line set the frame, even if you leave a gap.",
  "guide": "You can check which button to press without leaving what you’re doing. The guide stays on screen, clear of the other menus.",
  "shot-preview": "You wanted to check what would be in the picture before letting go. An open line can cover more than it looks like.",
  "shot-cursor": "The pointer can mark the exact button or detail you want someone to see. Leave it there and draw the screenshot around it.",
  "swap": "You can try the HUD and Agent Flow buttons the other way round without rewiring your Wand. Turn this off to return to the original layout.",
  "quiet-hold": "You could end up clicking something just to stop the pointer following the Wand. A still hold lets you stop without first finding an empty spot.",
  "review-axis": "A nod for next and a sideways shake for previous can be easier to tell apart than two directions of a circle. Think yes to move on and no to go back.",
  "inversion": "If raising the tip moves the pointer down, you can swap up and down without changing left and right.",
  "page-ramp": "Just above a crawl, Codex and Chrome could move the page four times as far. Small steps now grow gradually until normal wheel scrolling takes over.",
  "fine-page": "You liked the smaller steps, but sometimes the page jumped before slowing down. The first step now matches the rest.",
  "output-interpolation": "The pointer can look jumpy when a whole movement arrives at once. Splitting it into smaller steps lets you try a smoother path between readings.",
  "hud-touch": "Moving your hand could change the highlighted item when you wanted to keep your place. Lift your thumb to pause the selection, then touch again to aim.",
  "catchup": "When the Mac falls behind, replaying every move can leave the pointer chasing your hand. This gets it to the latest position in one jump.",
  "rainbow-shot": "You can paint a trail that changes colour as you draw. The Wand light follows the colour at the tip.",
  "update-room":"You wanted a clear sign that the view is updating when the page changes underneath you.",
  "live-voice":"A quiet part of a recording could leave the red light appearing almost still. You wanted the light and fire to respond as you speak.",
  "calibration-notice":"A banner after every desk check was distracting. You can still see the result in Debug.",
  "voice-notice":"Several button presses during an Agent Flow update gave no sign that recording had not started.",
  'recording-eight':'The recording flame follows immediately. Trace a figure eight to cast. Lift your thumb to end the spell and keep recording.',
  'zone-play':'Adds more things to do in the sky at the top of Debug. The Wand controls stay the same.',
  'outer-levels':'Explore the space outside the universe without leaving a scene while you play.',
  'bedtime-trail':'Keep the glow gentle while you wind down for bed.',
  'flow-circling':'Include what you point out while you talk, without reaching for the screenshot buttons.',
  'recording-preview':'Try a different trail while you describe it in Agent Flow.',
  'spell-stats':'See how smoothly a spell runs without looking away from it.',
  'cinematic-spells':'Let light travel out from your trail, even onto another screen.',
  'nature-trail':'See the same green vines on the wheel and the trail.',
  'trail-transitions':'See a change of mode even when the pointer is still.',
  "landing-aim":"You wanted a little more control when slowing down to line up a small target.",
  "nearest-hud":"You wanted to compare the earlier selection with the newer one at the same HUD sensitivity.",
  "smooth-hud":"You liked how the HUD selected items and wanted the outline to move more smoothly as you aim.",
  'app-gestures':'Repeat a shortcut without aiming at a small HUD item. A straight reach still lets you choose an item.',
  "debug-shortcut":"You can open Debug without reaching for the menu bar. An active recording keeps its buttons.",
  "held-shortcuts":"You wanted both shortcuts to work for as long as you hold the first button.",
  "ink-exit":"You wanted to leave Draw to Text without reaching for the close button.",
  "ink-history":"A failed word was hard to investigate because the strokes disappeared when you closed Draw to Text.",
  "ink-screenshot":"You wanted to take a screenshot without losing the word you were writing.",
  "ink-reader":"The handwriting service sometimes returned nothing, even for a clear test word.",
  "free-aim":"You often make a tiny turn just before you reach a target. Following only the first direction can flatten that turn.",
  "slow-aim":"When you start very slowly, Holding still detection can mistake the start of your movement for hand shake.",
  "move-hud":"The menu could cover the very thing you needed to see.",
  "hud-aim":"You needed too much travel to reach the menu. At 125%, the same item takes a fifth less movement.",
  "hud-follow-up":"After selecting everything you often want one more action, such as Space.",
  "pulse-speed":"You wanted more room to speed up before blue gets bright. A steady red light keeps a quiet recording visible.",
  "better-taps":"The tip can jump on either tap. The pointer centres when you lift the second time unless both touches move steadily to the same side.",
  "relative-brake":"You wanted to control the speed first. Even a hard brake after a slow start should keep the page from going backwards.",
  "scroll-brake": "You wanted to ease off a fast scroll without the page suddenly going the other way. The earlier speed control only slowed down after a pause and another stroke in the same direction.",
  "direct-scroll": "A flick is handy on long pages. For a small adjustment, you may want the page to stop the moment your hand stops.",
  "resume-hud": "Keep a control selected if you use it several times in a row. After Copy or Paste, you can aim straight at Enter.",
  "parked-hud": "When the menu stays open, choose whether the touchpad and mouse button control the desktop or the menu.",
  "hud-colours": "You can compare the new menu colours with the original ones while keeping all the buttons and gestures the same.",
  "drop-guard": "Lifting your thumb after a drag could nudge the pointer up. Pressing down to click could knock it the other way."
});
// Dated choices and trials are context, never a source of defaults or
// effective state. Only the native controller can supply those values.
// “Previous contradiction” belongs to a pair of requests, not to a changed
// default. Keep the dated wording here for both the switch and the badge.
const changeOfMind=(before,after,qualification)=>({before,after,qualification});
const decisionHistory=Object.freeze({
  'live-voice':['27 Dec 2026 · You asked for an optional link to the recording volume in Agent Flow.'],
  'app-gestures':['31 Dec 2026 · Added per-app gestures. Both buttons must stay down for a gesture. One button can still keep Current app open.'],
  'debug-shortcut':['30 Dec 2026 · Hold both lower buttons together to bring up Debug, even from Settings. Use the same half-second hold as in code review.'],
  'on-pad-double':[changeOfMind(
    '29 Dec 2026 · You wanted the second press on the pad to start a precise drag straight away.',
    '30 Dec 2026 · You chose to double-click on the pad too. Only the second press can wait up to 220 ms. Turn this off for the earlier immediate press.'),
    '31 Dec 2026 · A small jolt could select one letter. You approved up to 3 points of movement before a drag starts. Choose V1 for the first point.',
    '31 Dec 2026 · A sharper bump still started a drag. You approved up to 20 ms for it to settle, inside the same 220 ms limit.'],
  'calibration-notice':['30 Dec 2026 · You trust automatic calibration and only want these confirmations when troubleshooting.'],
  'voice-notice':['27 Dec 2026 · You wanted to know when an update stops the speech button working.'],
  'recording-eight':['1 Jan 2027 · You wanted to highlight text with just the flame. Starts on for recording only. Turn it off to cast by changing direction as you move.'],
  'zone-play':['1 Jan 2027 · You wanted more to discover in every scene in the Debug sky. Starts on.'],
  'outer-levels':['27 Dec 2026 · Now on by default and pinned so you can try it straight away.','27 Dec 2026 · First released switched off. Explore the space outside the universe without leaving a scene while you play.'],
  'bedtime-trail':['28 Dec 2026 · On by default. You wanted a gentle change over the two hours before your usual bedtime.'],
  'flow-circling':['29 Dec 2026 · The first curl could capture too soon and miss the far edge. V3 keeps that earlier timing.', '29 Dec 2026 · You also point out a line by moving back and forth, sometimes with the HUD open. Only actual pointer movement counts.', '29 Dec 2026 · Two and a half turns took too long and the outlines had to match too closely. Try one rough loop. V1 keeps the longer gesture.', '29 Dec 2026 · You wanted the larger area to replace the first screenshot when you widen a loop.', '29 Dec 2026 · Circle something during a recording to add one screenshot. Your screenshot buttons still work at any time.'],
  'recording-preview':['29 Dec 2026 · Starts on so you can try different trails while talking about them. Your recording and the light on your Wand stay the same.'],
  'spell-stats':['29 Dec 2026 · You wanted larger figures with the name and author of each new effect.', '29 Dec 2026 · A line spell or the first turns of a circle can show the figures too.','27 Dec 2026 · Off by default. Show the frame rate, timing and Receiver CPU in a corner while casting.'],
  'cinematic-spells':['2 Jan 2027 · You wanted to follow text slowly without casting, keep the maths in mouse mode and see the blue trail spread out and fade. V6 keeps the old spell starts and folding flame.', '1 Jan 2027 · You wanted a quieter trail with more branches and a different shape each time you cast. Keep your thumb on the pad to click and drag during a spell. V5 ends the spell when you drag.', '1 Jan 2027 · You wanted the electricity to spread farther and the recording flame to grow into new shapes as you keep moving. V4 keeps the previous effects.', '29 Dec 2026 · You wanted the trail to be the centre of a transparent scene and light to travel between screens.', '29 Dec 2026 · You wanted to see elephants and other animals on safari as you cast with the HUD open.', '29 Dec 2026 · You liked the story and wanted something different after the black hole. The storm also moves on sooner.', '28 Dec 2026 · You wanted a different world to form as you keep circling beyond the white room.', '27 Dec 2026 · Now on by default and pinned so you can try it straight away.','27 Dec 2026 · Magic Trail now lights all three worlds. Choose V10 for the original fire spell and simpler storm and forest.','27 Dec 2026 · First released switched off. Give the sun, planets and clouds of dust more depth while you cast.'],
  'hud-backgrounds':['31 Dec 2026 · The pictures felt too busy. New setups start with plain buttons.','31 Dec 2026 · Home pictures now have their own switch. You can keep the pictures, the ivy, both or neither.'],
  'calm-hud':['29 Dec 2026 · You wanted fewer details behind each label and a way to bring back the full pictures. The ivy stays either way.'],
  'nature-trail':['31 Dec 2026 · You liked the moving leaves and wanted to keep them with the HUD border off.','29 Dec 2026 · The leaves looked still. You wanted them to move in the wind while you use the HUD.', '27 Dec 2026 · Now on by default and pinned so you can try it straight away.','27 Dec 2026 · First released switched off. See the same green vines on the wheel and the trail.'],
  'trail-transitions':['27 Dec 2026 · Now on by default and pinned so you can try it straight away.','27 Dec 2026 · First released switched off. See a change of mode even when the pointer is still.'],
  'landing-aim':['27 Dec 2026 · Off by default again. You noticed the pointer slowed down too quickly.','27 Dec 2026 · Moved to Main and switched on for a trial.','27 Dec 2026 · First released switched off. You wanted smaller steps as you slow down at the end of a move.'],
  'nearest-hud':['27 Dec 2026 · You found the first choice easier and more decisive with the nearest item. Keep it on by default. Turn it off to compare the earlier rule at the same sensitivity.'],
  'smooth-hud':['27 Dec 2026 · You asked for a smoother highlight with the same selection behaviour. Off by default.'],
  'held-shortcuts':[changeOfMind(
    '27 Dec 2026 · You asked for a short window when you pressed the mouse button first.',
    '27 Dec 2026 · The 80 ms limit made screenshots too hard. You asked to restore slow presses in either order. Keep the first button down until you press the second.'),'27 Dec 2026 · You wanted to switch from Home to Current app or start a screenshot even after a long hold.'],
  'ink-exit':['27 Dec 2026 · Moving your hand could turn both taps into short pen marks. A quick pair now closes the page.','27 Dec 2026 · You asked for a double-click on the HUD button to close Draw to Text.'],
  'ink-history':['26 Dec 2026 · You wanted to keep just the last few attempts for debugging and clear older ones automatically.'],
  'ink-screenshot':['26 Dec 2026 · You wanted screenshot shortcuts to work during Draw to Text.'],
  'ink-reader':['27 Dec 2026 · A whole page could come back as just the first word. Check the preview before submitting.','26 Dec 2026 · The first reader failed on a test word. The second reader is a trial.'],
  'free-aim':['27 Dec 2026 · Tiny movements were stopping mid-turn. Once you start moving, less motion keeps the pointer going.','26 Dec 2026 · A slow curve could stop partway through. You wanted fine aim to follow your hand around the bend.', "26 Dec 2026 · On for trials. You wanted to steer around a small target without adding back movement in the old direction."],
  'move-hud':['29 Dec 2026 · Drag a card straight away. Reset the HUD on one screen without moving it on the others.', '26 Dec 2026 · Holding a card could scroll instead. You wanted both the first and second press to let you move it.', "25 Dec 2026 · On. Drag the menu out of the way and double-click to reset it."],
  'pointer-trail':[
    '2 Jan 2027 · You wanted a slow scroll to take longer without shrinking the drops or shortening their path. A fast flick keeps its speed.',
    '2 Jan 2027 · You wanted the brown streak to break up into bits of earth. V23 keeps the original stem.',
    changeOfMind('31 Dec 2026 · You could switch the trail off separately. This left Power Mode on without a trail.',
      '1 Jan 2027 · You wanted one switch. Power Mode (Magic Trail) now saves the same choice in Settings and Debug.'),
    '29 Dec 2026 · You wanted one switch for trail effects and previews.',
    '31 Dec 2026 · You wanted to try a look with the real pointer. The blue electricity also reached full strength too quickly.',
    changeOfMind('29 Dec 2026 · Changing direction cast particle spells in all three modes.',
      '31 Dec 2026 · Circles should stay clear while you point things out. In the HUD, two loose loops now start the illustrated journey. V21 keeps the same gesture everywhere.'),
    '30 Dec 2026 · You wanted more variety as you cast and a clear view when you circle something to point it out. V21 adds two scenes and recognises a rough circle even after a sharp turn.',
    '29 Dec 2026 · You wanted to see when a drag starts, even before you move. The brackets keep that separate from a double click. You also wanted less blue over text when underlining.',
    changeOfMind('29 Dec 2026 · Three circles around one spot used to start a spell.',
      '29 Dec 2026 · You wanted to circle something as long as you like while explaining it. Now a wandering stroke starts a spell. After that, shrinking or widening circles keep it going.'),
    '29 Dec 2026 · You wanted a subtle sign the Wand felt your thumb, even before the pointer moves.',
    changeOfMind('29 Dec 2026 · You wanted circles to stay clear while pointing things out. Quick changes of direction cast spells instead.',
      '29 Dec 2026 · You usually move on after pointing something out. Now the first two circles stay clear and the third around the same spot starts a spell. V16 keeps quick changes of direction.'),
    '29 Dec 2026 · You wanted longer blue waves, forks of lightning beyond a turn and fire on the ivy when the HUD is open during a recording.',
    '29 Dec 2026 · You wanted leaves to float down and flames to curl at sharp turns. Brief crossings keep your place in the story.', '29 Dec 2026 · You wanted a little spark when you touch the pad and the small flame to stay visible as you aim.', '28 Dec 2026 · You wanted a smaller flame that follows the wind and leaves text clear. Sharp blue peaks settle quickly behind the pointer.', '28 Dec 2026 · You wanted the flame above the pointer to lean with the wind as you move.','27 Dec 2026 · Scroll particles used to start beside the pointer and stay blue in every mode.','27 Dec 2026 · You wanted to see when a double or triple click registered, before you finish dragging.', '27 Dec 2026 · You wanted each circle to keep changing the scene, and light to shoot past a turn even without a spell.', '26 Dec 2026 · Rough circles lost their charge. You wanted them to keep building and quick sweeps to light up the line you drew.', '26 Dec 2026 · You wanted fire to look different from the blue streams. Lift your thumb for flames and touch the pad to keep the tip clear.', '26 Dec 2026 · You saw fire on your regular mouse. Recording now turns a moving Wand trail red and the fire fades when you stop.', '26 Dec 2026 · Kept the blue with a hint more purple. You wanted the trail itself to grow around your circles instead of cycling through shapes.', '25 Dec 2026 · Kept a deeper blue for pointing. Recording now has its own red trail so you can tell the two apart.', '25 Dec 2026 · Kept precise aim clear and lowered the speed needed to leave a trail.', '25 Dec 2026 · On. A single streak missed the effect in the Debug sky. Fast sweeps now leave several streams with small bursts of light.'],
  'press-point':['25 Dec 2026 · On. Remember the press position and wait for release so a scroll or shortcut cannot accidentally click the app.'],
  "smoothing": [
    "29 Oct 2026 · Approved smoothing to steady jagged pointer movement.",
    "10 Dec 2026 · Tried it on and switched it back off because the pointer felt worse.",
    "11 Dec 2026 · Chose off by default because the pointer felt more responsive without it.",
    "23 Dec 2026 · Left off and moved to More."
  ],
  "stillness": [
    "1 Nov 2026 · Asked to restore it because the pointer still wobbled when aiming at one spot.",
    "11 Dec 2026 · Chose on by default to steady the pointer while holding still.",
    "13 Dec 2026 · Switched the default off to try smoothing tiny shakes while keeping very slow movement.",
    "23 Dec 2026 · Turned back on in place of Steady aim and Tiny shake smoothing to hold still between small corrections."
  ],
  "filtering": [
    "24 Dec 2026 · Kept it pinned to try much lighter smoothing. The default stays off.",
    "11 Dec 2026 · Tried it on and saw other pointer controls become inactive.",
    "11 Dec 2026 · Preferred the direct feel and chose off by default."
  ],
  "rotation": [
    "18 Oct 2026 · Asked to turn it back on so up still worked with the Wand held at an angle.",
    "23 Dec 2026 · Tried it off to check whether twisting the Wand affected aim.",
    "23 Dec 2026 · Asked to keep it on and move it to More."
  ],
  "touch": [
    "11 Dec 2026 · Kept on by default. Lifting your thumb lets you reposition the Wand without moving the pointer."
  ],
  "hud-touch": [
    "10 Dec 2026 · Asked to require touch so you could pause the selection without leaving the HUD.",
    "10 Dec 2026 · Later switched it off to keep choosing items while holding the HUD key."
  ],
  "drag": [
    "19 Oct 2026 · Chose a tap then a hold for dragging, so a single hold could scroll over text without selecting it.",
    "11 Dec 2026 · On by default when the switch was added."
  ],
  "scroll": [
    "18 Oct 2026 · Chose a hold for scrolling so a quick tap could still click. The 220 ms safeguard was a design choice.",
    "11 Dec 2026 · On by default when the switch was added."
  ],
  "flick": [
    "18 Oct 2026 · Asked for button-free flicks, then chose a hold for the newer controls.",
    "23 Dec 2026 · Kept off by default. This gesture only works with the first control layout."
  ],
  "quiet-hold": [
    "31 Oct 2026 · Tried it on to stop following without clicking whatever was under the pointer.",
    "31 Oct 2026 · Turned off when a short press could exit without clicking again.",
    "1 Nov 2026 · Asked to try a still hold again alongside manual clicks.",
    "10 Dec 2026 · Switched to touch alone. A still hold could stop the pointer even with a finger on the pad."
  ],
  "auto-click": [
    "16 Oct 2026 · Asked for automatic clicks after stopping in follow mode.",
    "31 Oct 2026 · Asked to turn it off and use the button to click.",
    "31 Oct 2026 · Went back to automatic clicks. Using one press to click and exit felt confusing.",
    "1 Nov 2026 · Asked to try clicking by hand again for more control over when to click."
  ],
  "review-axis": [
    "19 Oct 2026 · Chose to leave this off while trying circles. Nods and shakes were a backup if circles felt fiddly."
  ],
  "guide": [
    "29 Oct 2026 · Asked to show the guide so the controls stayed in view while you worked."
  ],
  "inversion": [
    "10 Dec 2026 · Turned off the old reversal after flipping the board. It made up and down run backwards.",
    "11 Dec 2026 · Added the switch with the default off."
  ],
  "output-interpolation": [
    "10 Dec 2026 · Approved a trial starting off to see if smaller pointer steps were worth up to 3 ms of delay.",
    "23 Dec 2026 · Kept off and moved to More because the smoother output didn’t feel good."
  ],
  "catchup": [
    "11 Dec 2026 · Started on to combine late moves into one jump to the latest position.",
    "11 Dec 2026 · Chose off by default because the pointer seemed to keep moving after the hand stopped."
  ],
  "acceleration": [
    "11 Dec 2026 · Started on to keep fine aiming slow and longer sweeps fast."
  ],
  "scroll-smoothing": [
    "11 Dec 2026 · Started on to stop one shaky reading from setting the speed.",
    "11 Dec 2026 · Changed the default to off.",
    "23 Dec 2026 · Left off. The speed felt good without extra averaging."
  ],
  "touch-centre": [
    "10 Dec 2026 · Chose two light taps to centre the pointer, keeping the mouse button free for double-clicks."
  ],
  "hud-right-click": [
    changeOfMind("31 Dec 2026 · You asked to go back one app per tap when the HUD starts closed.",
      "31 Dec 2026 · You kept double-click to right-click. V1 replaces it with switching apps until you choose Latest or restart.")
  ],
  "pause-hud":["31 Dec 2026 · Let Current app keep aiming through the whole two-button shortcut, even with your thumb on the pad.","31 Dec 2026 · Hold your aim on the pad. Touch to aim HUD still takes priority if you use it."],
  "switch-wands":["1 Jan 2027 · The first press selects the Wand. Its name appears when you can use it. Use Wand still lets you choose manually."],
  "editor-history":["31 Dec 2026 · When the text fits, use a sideways swipe to return to a previous location. Keep sideways scrolling for wider content, even at either end."],
  'review-outline':['2 Jan 2027 · You asked for a fine green outline with a few leaves to show which way you turn in Review changes.'],
  "pause-review":["31 Dec 2026 · Pause clockwise and anticlockwise jumps while using the touchpad in both VS Code review modes."],
  "hud-transitions":[changeOfMind("30 Dec 2026 · Power Mode turned off all HUD motion together with the trail.",
      "31 Dec 2026 · Keep the usual opening and selection movement with Power Mode off. Turn off HUD transitions too for a still HUD.")],
  "screenshot": [
    "12 Dec 2026 · Turned off the screenshot triple-click and kept the top-left drawing shortcut."
  ],
  "held-hud-pointer": [
    "11 Dec 2026 · Started on so you could still point by touching the pad while holding the HUD key.",
    "23 Dec 2026 · Default changed to off after the pointer and selector moved together. The pointer always stays put after release."
  ],
  "scroll-latch": [
    "19 Oct 2026 · Chose to keep scrolling while held because drawing circles to keep moving felt unreliable.",
    "11 Dec 2026 · On by default when the switch was added."
  ],
  "fractional-steps": [
    "11 Dec 2026 · Started on so very small movements still add up."
  ],
  "sensor-step-limit": [
    "24 Dec 2026 · Chose off by default. Counting the full time between readings felt closer to your hand movement.",
    "11 Dec 2026 · Started on with a 25 ms limit to reduce jumps after missing readings.",
    "23 Dec 2026 · Tried it off and thought the pointer might be more accurate. The default stayed on."
  ],
  "jolt": [
    "25 Dec 2026 · Rapid taps still jolted, so each tap now restarts protection. A long movement can release it. Speed alone cannot.",
    "24 Dec 2026 · A quick movement could still split a triple click. You chose a firm hold between taps and kept the exception for a deliberate drag.",
    "11 Dec 2026 · On by default to keep a button press from nudging the pointer.",
    "12 Dec 2026 · Extended protection to cover bumps between the two taps of a double-click."
  ],
  "swap": [
    "11 Dec 2026 · Initially asked to put Agent Flow on the left and the HUD on the right.",
    "11 Dec 2026 · Changed your mind and chose off by default to keep the original layout."
  ],
  "drop-guard": [
    "24 Dec 2026 · Starts on to catch a brief bump up when you let go or down when you press."
  ],
  "page-ramp": [
    "1 Jan 2027 · You wanted normal wheel steps when you flick to start. The smaller steps help when you slow down and speed up again in one hold. V1 used them on moderate first flicks too.",
    "31 Dec 2026 · You noticed a jump between the two slowest speeds. You wanted smaller steps for longer, with the same fast flicks and braking."],
  "fine-page": [
    "27 Dec 2026 · Kept on. You liked slow scrolling and wanted the first step to stop jumping.",
    "12 Dec 2026 · Started on to make slow scrolling feel less jerky.",
    "13 Dec 2026 · Changed the default to off. Smooth scrolling was already handling the small steps.",
    "25 Dec 2026 · Back on by default. At very low speeds the page moved in jumps while Smooth scrolling was off."
  ],
  "circle-shot": [
    "12 Dec 2026 · Kept drawing on to use the top-left key for screenshots without a triple-click."
  ],
  "playback": [
    "13 Dec 2026 · Started off. Replaying the path can leave the pointer moving after your hand stops.",
    "23 Dec 2026 · Asked to keep it off and move it to More."
  ],
  "rainbow-shot": [
    "12 Dec 2026 · Chose to try a trail that changes colour as you draw.",
    "13 Dec 2026 · Switched back to cyan because it looked nicer while drawing.",
    "23 Dec 2026 · Asked for rainbow to be an option again. The default stayed cyan."
  ],
  "shot-preview": ["24 Dec 2026 · You liked seeing the crop as you draw. Kept on and moved to More."],
  "shot-cursor": [
    "23 Dec 2026 · Chose off by default so the pointer stays hidden during screenshots, as usual."
  ],
  "gyro-rotation": [
    "13 Dec 2026 · Started on to help sideways sweeps stay level as your wrist turns.",
    "23 Dec 2026 · Compared off and on, then kept it on because wrist turns felt better."
  ],
  "native-triple": [
    "13 Dec 2026 · Tried it off to see whether three ordinary clicks already selected a whole line.",
    "13 Dec 2026 · Turned back on and kept it. The app didn’t recognise a triple-click without it."
  ],
  "smooth-page": [
    "13 Dec 2026 · Chose on to smooth out stops and starts at low speed.",
    "23 Dec 2026 · Tried off, then chose off by default. The old version could scroll sideways instead of going back or forward."
  ],
  "desk-calibration": [
    "13 Dec 2026 · Chose on by default so each Wand could learn its resting readings on the desk.",
    "23 Dec 2026 · Kept on and moved to More because it was working quietly in the background."
  ],
  "single-resize": [
    "24 Dec 2026 · Kept both checks on and moved this to More. Two Codex resizes needed the arrow. The same Accessibility check already finds sliders, window headers and the Debug sky without arrows.",
    "13 Dec 2026 · Started on because a double-click made narrow resize handles hard to grab."
  ],
  "op1-aim": [
    "24 Dec 2026 · Kept off and moved to More. You wanted a Debug badge so you could spot settings that only measure what happens.",
    "19 Dec 2026 · Started off. You can turn on this test to check whether pressing the switch throws off your aim."
  ],
  "touch-light": [
    "24 Dec 2026 · Touch and scroll looked too similar. Blue now pulses as you scroll. Each colour fades independently so you can see which controls are active together.",
    "24 Dec 2026 · Kept the red pulse independent so a click can still show blue.",
    "19 Dec 2026 · Chose to keep the light on while touching the pad so you could tell a touch from a click."
  ],
  "hud-colours": [
    "24 Dec 2026 · Off by default and moved to More. You preferred the original menu colours.",
    "23 Dec 2026 · The new colours started on, with a switch to try the original ones again."
  ],
  "update-room":["25 Dec 2026 · On by default to make a change of version easy to spot."],
  "slow-aim":["26 Dec 2026 · Off by default. You often change direction as you line up a small target. Adding distance along the first direction can get in the way.", "25 Dec 2026 · On for trials. Recover a little of a slow start once the direction is clear."],
  "hud-aim":["27 Dec 2026 · You liked the sensitivity at 125% and moved it to More.", "25 Dec 2026 · You needed too much travel to reach the menu. At 125%, the same item takes a fifth less movement. On by default at 125%."],
  "hud-follow-up":["25 Dec 2026 · After selecting everything you often want one more action, such as Space. On by default."],
  "pulse-speed":["31 Dec 2026 · Blue overpowered the other lights. You wanted green feedback while choosing an item, before clicking.", "30 Dec 2026 · Blue got bright too quickly during everyday movements. V3 keeps the earlier response.", "27 Dec 2026 · A fainter red light between words makes it easier to see when you speak.", "27 Dec 2026 · You wanted dim blue at rest, brighter blue in motion and a red light that follows speech without pulsing.", "25 Dec 2026 · You wanted the light to tell you how fast you’re scrolling and follow the recording outline. On by default."],
  "better-taps":["31 Dec 2026 · One sideways jolt could still cancel a double tap. Latest restores the original timing and only skips centring after two sideways sweeps in the same direction.","31 Dec 2026 · Big jolts still missed, especially after a fast sweep. V6 checks for a deliberate sweep across each whole touch.","31 Dec 2026 · V4 still missed larger jolts. V5 looks for a quick change of direction and softens a matching second jolt.","31 Dec 2026 · Two light taps could still miss. V4 checks how the tip moves across both touches.","31 Dec 2026 · A tap can knock the Wand and then spring back. V2 counted the full trip both ways.","31 Dec 2026 · Lifting your thumb to keep moving was centring the pointer. Latest checks both touches for movement.","25 Dec 2026 · One of your taps lasted 268 ms. The old limit missed it even though you lifted your thumb between taps. On by default."],
  "relative-brake":[
    "31 Dec 2026 · You wanted more control between a crawl and a stop. At the top or bottom, the page may already have stopped. You wanted to flick back without braking first.",
    "31 Dec 2026 · V7 could reverse while the page was still moving quickly. You wanted to brake until the page is barely moving before a new flick can turn it.",
    changeOfMind(
    "25 Dec 2026 · You wanted to turn as you approached the speed of your first stroke. Choose V3 to try that again.",
    "29 Dec 2026 · A quick brake could send the page backwards. You wanted to ease off and flick again, with a shortcut for a much faster turn."),
    changeOfMind("29 Dec 2026 · V4 could reverse in one much faster flick or with a steady return through a stop.",
    "30 Dec 2026 · You liked the brake at first. After a slow start, a hard brake still reversed too easily. In V5, the first return only slows or stops the page. Ease off and flick again to reverse."),
    "30 Dec 2026 · You wanted to rule out a turn on the first brake and make the next flick easier. Choose V6 for the stronger second flick.",
    "30 Dec 2026 · After fine adjustments, a second flick sometimes failed. You wanted to reverse without stopping your hand first.",
    "25 Dec 2026 · A fixed speed made it too hard to reverse a slow scroll. A pause could also make a gentle return reverse it unexpectedly. On by default when Ease back to slow down is on.",
    "25 Dec 2026 · At a crawl, the page moved in jumps. Keep easing back to go smoothly through a stop without a flick."],
  "scroll-brake": ["24 Dec 2026 · A gentle return could reverse the page after a pause. You wanted only a deliberate flick to reverse it while you keep holding.", "24 Dec 2026 · On by default. You asked for a gentle return to slow a fast page while a deliberate flick still reverses it."],
  "direct-scroll": ["24 Dec 2026 · Started off. You like scrolling while holding still and wanted to try controlling the distance by hand."],
  "resume-hud": [
    changeOfMind("24 Dec 2026 · You chose to stay on Copy and Paste after letting go.",
      "29 Dec 2026 · After Copy or Paste, aim straight at Enter. You usually want to send what you pasted. Other items can stay selected for repeat actions."),
    changeOfMind("24 Dec 2026 · You wanted to move straight to another item after adjusting up or down.",
      "29 Dec 2026 · With this off, stay on Chat selection whether you hold the HUD open or leave it open. Tap the HUD button to leave it.",
      "Possible conflict. Your earlier example was Copy and Paste. You didn’t mention Chat selection specifically.")],
  "parked-hud": [
    "23 Dec 2026 · Chose to keep it on. After a long hold and release, touching the pad should move only the selector.",
    "24 Dec 2026 · Left on and moved to More.",
    "24 Dec 2026 · Pinned again. You found the extra touch and click controls distracting, so they now start off.",
    "24 Dec 2026 · Off also needs to let you move the desktop pointer while the menu stays open."
  ],
  "scroll-direction-lock": [
    "23 Dec 2026 · Chose on by default after a sideways wobble took you back a page while scrolling down.",
    "24 Dec 2026 · Kept on. The direction lock felt right, so it could move to More."
  ],
  "native-curve": [
    "23 Dec 2026 · Chose on by default so a second flick adds speed gradually and sideways swipes still work.",
    "24 Dec 2026 · Tried it off to feel the immediate speed change. Renamed to make clear that the Wand sets the speed either way.",
    "25 Dec 2026 · Chose off. The immediate boost felt better and you could still slow down by easing back. Moved to More."
  ],
  "upward-aim": [
    "31 Dec 2026 · Restored V2 behaviour after a report of reversed aim on pickup. V3 remains available to compare.",
    "31 Dec 2026 · Back in Main to try aiming past straight up. The pointer could reverse and stay reversed on the way back.",
    "23 Dec 2026 · Started on to keep track of up and down when aiming near the ceiling.",
    "23 Dec 2026 · Kept on and moved to More after trying it.",
    "29 Dec 2026 · Kept this for upward aiming only. Using the same correction when pointing down could turn an ordinary movement by up to 27° in a test."
  ],
  "pad-free-double": [
    "23 Dec 2026 · Started on so two presses off the pad can open an item without starting a text selection.",
    "24 Dec 2026 · Two clicks off the pad worked well. Kept on and moved to More."
  ],
  "header-drag": [
    "29 Dec 2026 · A Codex tab could move on the first hold because the tab row sits in the title bar. One hold now scrolls the row.",
    "29 Dec 2026 · Apps can mark an existing drag area so the first press moves the window, even above a scrolling page.",
    "23 Dec 2026 · Kept on so holding a window’s title bar still moves the window."
  ],
  "control-drag": [
    "27 Dec 2026 · A press on the track should drag the slider just like a press on the handle. Keep page scrolling when the target is unclear.",
    "23 Dec 2026 · Kept on. One hold worked well for dragging a slider inside a page."
  ],
  "notification-drag": [
    "1 Jan 2027 · You wanted to dismiss a notification without having to move the pointer back. V6 left it at the end of the drag.",
    "29 Dec 2026 · You could dismiss a banner after a double press. One press now uses the same kind of drag and keeps the short flick.",
    "27 Dec 2026 · The speed felt right in V4, but the direction felt backwards. V5 reverses the swipe at the same speed.",
    "27 Dec 2026 · The direction felt right. You wanted a short flick to move the banner further.",
    "24 Dec 2026 · Kept the swipe direction and stopped moving the pointer backwards.",
    "24 Dec 2026 · You confirmed that turning it off stopped the drag. Kept it on and flipped sideways movement because banners went the wrong way.",
    "23 Dec 2026 · Started on so you could drag a notification away like you would with a mouse.",
    "23 Dec 2026 · Tried it off, then changed the default to off. The notification still moved and the direction felt wrong."
  ],
  "beam-drag": [
    "23 Dec 2026 · Started on so holding over the sky aims the beam without scrolling the page."
  ],
  "early-scroll": [
    "31 Dec 2026 · Sometimes a page started fast and immediately slowed down. The first wheel step included the time spent recognising the hold. Latest starts at the same time with one normal step. V3 keeps the bigger first step.",
    "31 Dec 2026 · A steady tilt could still feel late. When the speed builds clearly on a page, scrolling can start sooner. V2 keeps the previous timing.",
    "13 Dec 2026 · Asked to recognise a clear direction, even when moving slowly. The 220 ms safeguard for clicks already existed.",
    "23 Dec 2026 · Kept on because steady movement in one direction could start a scroll sooner.",
    "24 Dec 2026 · Tried off for a predictable start. It was hard to feel a difference.",
    "24 Dec 2026 · Kept on and moved to More after five vertical scrolls registered in 180–183 ms. That’s 37–40 ms before the usual 220 ms hold. This measures recognition, not screen response."
  ],
  "elevation-gain": [
    "23 Dec 2026 · Started on. Sideways movement felt better when the Wand was tilted.",
    "24 Dec 2026 · Kept on and moved to More."
  ]
});
// A shipped return to V2 and a manual preview of V2 are distinct choices.
// Every view uses the Receiver's history, including when a later build ships.
export function versionName(menu,value){
  const version=value||menu.labels.length,source=menu.restores?.[version];
  const restored=Number.isInteger(source)&&source>0&&source<version;
  return (value?'':'Latest · ')+'V'+version+(restored?' (restores V'+source+')':'');
}

// A reset goes back to the saved settings on this Receiver. Never infer
// its result from factory defaults or from the state of an inactive card.
export function resetHint(settings,flags){
  const keys=settings?.sessionOnly;
  if(!Array.isArray(keys))return ['Waiting for the Receiver’s session choices.'];
  const rows=new Map(flags.filter(f=>f.setting).map(f=>[f.setting,f]));
  const names={layeredRecording:'Independent recording light',sensorRate:'Sensor rate',maximumPointerStepMilliseconds:'Long-gap limit'};
  const revisions=new Map(Object.entries(settings?.previews??{}).map(([owner,menu])=>[menu.key,{name:rows.get(owner)?.name??owner,menu}]));
  const display=(key,value)=>{
    const revision=revisions.get(key);
    if(revision)return Number.isInteger(value)&&value>=0&&value<revision.menu.labels.length?
      versionName(revision.menu,value):'Unknown version';
    if(typeof value==='boolean')return (rows.get(key)?.inverted?!value:value)?'On':'Off';
    if(Number.isInteger(value))return String(value)+(key==='sensorRate'?' Hz':key==='maximumPointerStepMilliseconds'?' ms':'');
    return 'Saved setting';
  };
  const choices=keys.map(key=>{
    const name=revisions.get(key)?.name??names[key]??rows.get(key)?.name??key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
    const from=display(key,settings.values?.[key]),to=display(key,settings.resetValues?.[key]);
    return name+' · '+from+(to===from?' (stays the same)':' → '+to);
  });
  return [choices.length?'Reset overrides · now → after reset':'No overrides to reset',...choices,
    'Temporary choices live in the Receiver. They apply to every Debug window and survive a page reload. Reset or a normal Receiver restart clears them. Your pinned order stays in this browser.'];
}

function decisionLines(id){
  return decisionHistory[id]?.flatMap(entry=>typeof entry==='string'?[entry]:[entry.after,entry.before,entry.qualification].filter(Boolean))??['No earlier decision recorded.'];
}

function contradictionHint(id){
  const revisions=decisionHistory[id]?.filter(entry=>typeof entry!=='string');
  if(!revisions?.length)return null;
  return ['Previous contradiction',...revisions.flatMap(({before,after,qualification})=>[qualification,before,after].filter(Boolean))];
}

export function switchHint(flag){
  const choice=flag.selected===true?'On':flag.selected===false?'Off':'Waiting for the receiver';
  return [flag.name+' · '+choice,'The outline keeps the graph live. Only the switch changes this setting.',flag.id==='pointer-trail'?'Power Mode saves your choice here and in Settings.':flag.id==='hud-backgrounds'?'Your background choice is saved here and in Settings.':flag.id==='bedtime-trail'&&flag.processingPath,flag.reason,flag.sessionOnly?'This change lasts until you reset the session or restart the Receiver.':'',
    'Decision history',...decisionLines(flag.id)].filter(Boolean);
}

export function featureHint(flag){
  const tip=!flag.experiment&&!flag.version?.value&&experiments[flag.id];
  const heading=flag.state==='on'?'On':flag.state==='off'?'Off':flag.state==='inactive'?'Inactive':'Waiting for the receiver';
  const timing=flag.delay ? (flag.state==='on'?'':flag.selected?'When active · ':'If on · ')+flag.delay.badge : '';
  return [...new Set([heading+' · '+flag.label,flag.note,flag.version?.summary,'How it works',flag.processingPath,tip&&'How to try it',tip,flag.reason&&'When it works',flag.reason,flag.bad&&'Why it was marked bad',flag.bad,'Why it’s here',purposes[flag.id],flag.delay&&'Timing',flag.delay?.detail,flag.delay?.why&&'Why it takes time · '+flag.delay.why,timing,flag.delay?.combines].filter(Boolean))];
}

// Explain what a person will notice first. Keep the switch and its explanation together. — GPT-6.3 Astra
export const FEATURE_PROCESSING_PATHS = {
  "pointerSmoothing": "More work per step. Off uses the latest movement.",
  "pointerOutputInterpolation": "More steps. It fills a short gap without predicting where your hand will go.",
  "upwardAim": "The Wand keeps track of right near the ceiling. Past straight up, the pointer can still reverse. V3 can leave it reversed after pickup.",
  "gyroRotation": "Steady means turning less than 12° per second with a force close to normal gravity (0.96 to 1.04 g). Only the angle correction waits 40 ms. The pointer responds as you move.",
  "screenshotPreview": "The faint box grows to include every point on your line. It appears once the selection is large enough. Bright green means the picture was saved. An orange outline with a slash means it failed. The guide stays out of the picture.",
  "screenshotCursor": "The pointer stays at the starting point as the pen moves. With this on, it appears in the image only if it’s inside the area you draw.",
  "holdingStillDetection": "You can start slowly, even with a little wobble. Once you’re moving, the Wand follows how far you get, even around a bend. It settles when you stop or wobble around one spot. The last 60 ms help the Wand decide, with no extra wait to keep going. Movements smaller than a pixel can add up. Off lets hand wobble through too.",
  "pointerFiltering": "It follows the direction you’re aiming and softens movement across it. You can still turn quickly. Switch it off to use the individual controls, including Pointer smoothing.",
  'reviewOutline':'Off hides the green ring. Circles still move your selection.',
  'recordingEight':'During recording, trace a figure eight first, then move freely until you lift your thumb. Off lets you cast by changing direction. Mouse and HUD spells stay the same.',
  'zonePlay':'The scenes respond to what you do as you play. Turn this off to return to the earlier interactions. Your other Debug settings stay the same.',
  'outerLevels':'The sky only advances during a steady hold. Dragging resets the hold. The extra scenes run in Debug.',
  'bedtimeTrail':'Magic Trail gradually dims over the two hours before your saved bedtime in Agent Flow Settings. It reaches 30% at bedtime and stays there until your wake-up time. Turn it off to get your usual brightness back. Without a saved schedule, nothing changes. Speech can stay on. Your pointer speed and trail settings stay the same.',
  'agentFlowCircling':'While the mic is recording in Agent Flow, circle the subject once and go a little past the start. Make two turns around a small word or icon. Rough ovals and squares count. You can also sweep back and forth twice along a line in any direction. Both work with the HUD open if the pointer moves. Adjusting a control or scrolling won’t take a screenshot. A green outline and “Screenshot taken” confirm the capture. Widen the loop to include more of the same subject. The larger screenshot keeps the edges of your first loop. Circle another subject to add one. Small changes won’t add copies. Stop moving to finish. V3 takes the first clear loop. Choose V2 for circles alone outside the HUD. V1 waits for about two and a half matching loops. Wand Receiver needs Screen Recording access. The screenshot buttons still work separately.',
  'recordingPreview':'Turn on Power Mode (Magic Trail) and the recording fire in Agent Flow. During a recording, use the bolt, flame or leaf beside the recorder controls. Only the trail changes. Click the same button again to return to Auto. A new recording always starts on Auto.',
  'spellStats':'With both settings on Latest, the larger display names each effect and its author. Cast a spell to see trail frames per second, average preparation time, the longest frame gap and gaps over 25 ms. Receiver CPU includes all its work and can exceed one core. Metal shows its own frame rate and the last measured GPU time. These figures don’t measure display delay.',
  'cinematicSpells':'Choose Latest here and in Power Mode (Magic Trail). Change direction briskly to cast a mouse spell. During recording, trace a brisk figure eight to cast. With the HUD open, circle twice for the illustrated journey. Slow down after casting to keep the spell going.',
  'hudBackgrounds':'Show a picture behind each Home label. Realivy mode controls the ivy separately. Pictures start off and work even with Power Mode off.',
  'calmHUDScenes':'With HUD backgrounds on, each Home card shows a close-up of its own picture. Turn this off for the full scene. The ivy, labels, aiming and app menus stay the same.',
  'natureTrail':'Agentic Mouse grows ivy around the HUD. The leaves sway unless Reduce Motion is on. On Latest, this changes only the border. Choose Realivy in Try a trail to bring leaves back along your path. V22 links the trail and the border.',
  'trailTransitions':'The new colour starts straight away. The old light breaks into sparks or leaves. This has no effect on when buttons work.',
  "landingAim":"As your hand slows after a faster move, the pointer travels less with each small turn. It uses your speed, so it works anywhere on screen. Starting slowly feels the same. It never waits or adds back earlier movement.",
  "pointerAcceleration": "More work per step. Off gives you the same sensitivity at every speed.",
  "heldScrollSmoothing": "Off uses your current speed. This setting only affects scrolling.",
  "pointerPlayback": "Off sends each movement as it arrives unless another output option is on.",
  "pointerCatchup": "Off sends the steps separately. Neither choice fixes a slow Bluetooth connection.",
  "orientationCompensation": "Off makes movement follow the angle of the board. Gyro rotation then has no effect.",
  "touchToMove": "Off lets the pointer follow your hand without touching the pad. The black strip then can’t hold it still before and after a scroll.",
  "touchToAimHUD": "Off lets you aim while holding the HUD button without touching the pad. Touch and click in the open HUD can still require touch after release.",
  "nativeDragging": "Hold on a resize arrow or a control that can’t scroll to drag it. On a page, tap then hold to drag. Off prevents a hold from dragging. It does not change pointer speed.",
  "heldScrolling": "Release to stop. A new press starts at zero speed, even straight away. Flick again without releasing to add speed. Only the direction of the last scroll helps recognise a very short repeat. To slow down or turn around, see Ease back to slow down. A tap still clicks. Hold to scroll on a page, or tap then hold to drag. If the Accessibility API confirms there’s no scrolling here, a hold drags instead. If the Mac can’t identify the target, you can still scroll after 220 ms. A missing reply, a timeout or too many nested controls all count as unknown. Shorter presses can still click. Without Accessibility permission the Wand can’t reliably control other apps. Off lets you drag on a scrollable page.",
  "flickScroll": "Only Control V1 uses this gesture. V2 and V3 use the mouse button.",
  "quietMouseHold": "Touch to move takes priority. Lift your finger to stop the pointer.",
  "tapToClick": "Off means you click with the mouse button yourself.",
  "reviewAxisGestures": "Off lets you circle the Wand to change your selection.",
  "wandGuide": "Hiding the guide leaves all controls working.",
  "verticalInversion": "For a Wand mounted with the wires facing up, leave this off.",
  "touchLight": "The black strip presses the same mouse button but can’t feel touch. Red stays on while you record. One light mixes the colours, so a click during recording can look purple. The light works with actions paused.",
  "touchRecenter": "A held button blocks this gesture so you can keep dragging.",
  "hudRightClick": "Double-click with the HUD closed to right-click at the pointer. With the HUD open, double-click to close it. Choosing V1 replaces right-click with switching apps for this session.",
  "pauseHUDOnTouch": "Rest a thumb on the pad to pause aiming. Lift to continue. When you open Current app with two buttons, you can aim until you release both. Touch to aim HUD and the older stay-open touch controls take priority.",
  "editorHistory": "Hold the mouse button and swipe sideways in the active VS Code editor. Release to go back or forward once. Requires Agentic Mouse and its VS Code extension. If the Wand cannot tell whether the text fits, it keeps normal scrolling.",
  "pauseReviewOnTouch": "In Review changes or Stage files, touch the pad to use the pointer. Lift and begin a fresh circle to move through changes again.",
  "hudTransitions": "The outer buttons open as you reach them. Reduce Motion keeps them still. Smooth HUD selection adjusts how the outline follows your aim.",
  "scrollDirectionLock": "Off lets you turn a page scroll into a sideways swipe during the same hold.",
  "updateRoom":"A new Debug version briefly replaces the sky with a white room. You can still use the controls. Reduce Motion keeps the scene still.",
  "nearestHUDSelection":"Off gives the item you were aiming at a little more room before the next one takes over. On picks the closest item when you first reach the ring. This can correct a sideways start or switch items after a small wobble. Sensitivity and Smooth HUD selection stay the same.",
  "smoothHUDSelection":"On smooths the way the outline stretches as you aim. Off follows each movement directly. Both select the same item at the same time. Your HUD sensitivity stays the same. Reduce Motion skips the animation.",
  "autoSwitchWands": "On by default. Press a button on another saved Wand to switch when you’re idle. Turn it off to choose with Use Wand instead.",
  "customHUDAim": "On by default at 125%. Turn it off to use 100% without losing the percentage you saved. The pointer, volume and zoom keep their usual speed.",
  "keepFollowUpsOpen": "On by default. A menu you already left open stays open either way.",
  "recordingLevel":"Agent Flow shares a volume reading while recording. The Wand receives no audio or words and saves no levels. In silence or without a fresh reading, the light stays dim and steady. Requires Match the light to your speed and independent recording lights.",
  "speechUnavailable":"If the Wand cannot reach Agent Flow, a brief notice tells you to open it. Your button press is never saved for later. Agent Flow handles its own startup notices.",
  'appGestures':'Hold the mouse and left buttons in Codex. Move left and right to cycle speed. Each stroke after the first sends one forward cycle. Let go of either button to stop. In Agentic Mouse, choose Edit gestures to record, try or change shortcuts for each app.',
  "debugShortcut":"Press both lower buttons within 80 ms of each other. The half second starts on the second press. Releasing either button early cancels the shortcut. The usual timing for single buttons stays the same.",
  "heldShortcuts":"Hold the left button and click the mouse button to open Current app. Use the right button instead for a screenshot. Once it starts, keep either button down. Release both to finish. If Agent Flow has started recording, it keeps recording. You can hold the mouse button first instead. Press the other button before you start scrolling or dragging. With this off, press the two buttons within 80 ms.",
  "writingDoubleClickExit":"Double-click the HUD button to close Draw to Text without sending the draft. A quick pair works while your hand moves. Turn this off if two short strokes close the page by mistake.",
  "writingScreenshots":"During Draw to Text, press the mouse and speech buttons together. You can press the mouse first. The shortcut removes the mark from that press. Your pen lifts and your draft stays open. Finish or cancel the screenshot to write again.",
  "writingHistory":"Keep up to five attempts on this Mac for up to a day. Each includes your pen strokes and the text the reader found. Turning this off deletes the saved attempts.",
  "localInkReader":"If a word is missing, the second reader checks groups of strokes on this Mac. Leave a short pause and a clear gap between words. An ellipsis marks a gap in the preview. Add a stroke or undo before submitting.",
  "activityPulses":"Blue brightens gradually as you move faster. A quick sweep builds up over about a quarter of a second. Scrolling still pulses blue. With Agentic Mouse 560 or later, moving to a new HUD item gives a short green pulse. Choosing it gives a longer one. Blue dims while red or green is on. V4 keeps blue at full strength. With Light up as you speak on, red follows your voice. Choose V1 for the previous recording pulse.",
  "freeAimCorrections":"With Holding still detection on, start moving and trace a slow curve. A smaller movement keeps the pointer going once you start. You can turn back without returning to the original direction. If the pointer moves when you hold still, try the previous version.",
  "slowAimRecovery":"Holding still detection can mistake the first part of a slow move for shake. Turn this on to add back up to 8 points as you keep moving in that direction. Leave it off for small corrections near a target. Holding still detection can still filter sideways shake either way. Turning this on switches off Fine aim in any direction.",
  "movableHUD":"Press a card and drag straight away with the Wand or mouse. Each screen remembers its own position. Double-click without moving to reset just that screen on release. Off lets clicks pass through to the app behind it.",
  "wandAnimations":"Power Mode (Magic Trail) controls the trail, spells, click and scroll effects, recording flames and HUD decoration. The HUD selector and pictures work independently. You can still move, click, draw and take screenshots. Choose a look in Try a trail. Set it for this session or save it for one mode. This changes the moving trail. Clicks, gestures and recording cues still follow the actual mode. V22 keeps the previous effects. Touch the pad for a blue glint by the pointer, a flick of leaves with the HUD open or a spark while recording. V17 keeps the earlier recording response. Click once to draw lightning to the pointer. During recording, a short burst of fire marks the click. Two arcs on each side confirm a double click. Three confirm a triple click. With your thumb on the pad, a second press can start a drag instead. Two small brackets close around the pointer before you move. The purple trail follows when you drag. Extra blue waves build up over a longer sweep so you can underline text. V19 keeps the previous click and wave effects. Drag for a stronger trail. After a sweep the light spreads along the path. With the HUD closed, keep changing direction to cast a spell, even slowly. Circles stay clear while you talk. In the HUD, circle twice for a journey through space. Realivy can stay off. Once a spell starts, keep moving to carry it along. Bigger and smaller circles work too. Stop or lift your thumb to finish. With Cinematic spells on Latest, light can travel onto another screen. Keep moving to see eight scenes in a changing order. Watch rings of light meet in Echo Bells and swing past the pointer in Snapline Sling. Choose V20 for six scenes and the earlier response to rough circles. Choose V18 for the storm, solar system or forest on the third circle. The HUD takes priority. The usual HUD trail grows leaves even with the border off. Fire runs along the ivy while recording. Turn sharply to send forks of lightning past the corner. Stop suddenly to let the light spill ahead. V16 uses quick changes of direction for spells. Scrolling sends out ripples. While recording, the trail turns red. A sharp turn sends a loop of fire out past the sparks. A sharp turn in the HUD sends a leaf floating down. Choose V15 for sparks alone. A small flame stays near the pointer while you aim. Touch the pad for a spark and a slightly brighter flame. Lift to let it settle. Choose V14 to hide it while touching. If you use recording fire with a mouse or trackpad, the flame follows your pointer too. It bends back as you move. Move quickly to blow it sideways or down. It rises again at rest. The blue light crackles briefly, then softens into longer waves. Choose V12 for the taller flame or V11 for the upright flame. Tap, press again and drag. Two purple lines follow the drag even over flames or leaves. The app decides what gets selected. Choose V7 for the earlier trail. Light leaves the edge facing the scroll direction. Scroll to send out neon drops. Flowers follow your scroll in the HUD. While recording, you get little fireballs even with the HUD open. Scroll slowly and they take longer to travel the same distance. A fast flick sends them flying. V24 keeps the earlier sparks and leaves. V10 keeps blue drops on both sides. The speed lines fade when an app reports the end of a scroll area. Without a scroll bar, the Wand looks for content that moved and then stopped. If the app shares neither, the lines can keep going. Adjust the effects in Settings. Reduce Motion hides them.",
  "clickAtPress": "Press to mark the spot. Release to click there. A scroll, drag or shortcut still takes over without an extra click. Keep clicks steady helps between taps. This adds no wait.",
  "betterDoubleTap": "Tap twice without clicking. Each touch and the gap can last up to 300 ms. The pointer centres on the second lift unless both touches move steadily sideways in the same direction. A jolt, one sweep or a change of direction still counts as a double tap. Off requires each tap to last less than 220 ms.",
  "relativeScrollBrake": "On by default with Ease back to slow down. On Latest, ease back to a crawl. Below 2.5 lines a second you have more room to slow down before you stop. At a confirmed top or bottom, flick back once. Otherwise the first move back slows or stops the page. Hold still to keep a slower speed. To reverse without letting go, ease your hand and flick again in the same direction as the brake. Before that new flick, the page must already be stopped or crawling at four scroll lines a second or less. V8 always needs the first brake and gives you less room at low speeds. V7 can turn after a smaller slowdown. V6 takes a firmer second flick. V5 needs a clearer dip in speed. You can also let go and start again. Choose V4 to reverse with one much faster flick or a steady return. Off uses a firm flick instead.",
  "scrollBrake": "Scrolling down? Ease back up to slow the page, even after a pause. Hold still to keep the slower speed. With Reverse gradually or quickly on Latest, ease off and flick up again to reverse. With it off, one firm flick can reverse. Both directions work the same way. Look for Braking as you ease back. Turn this off to change direction without braking.",
  "directScrolling": "Direct sends small pixel movements as you move the Wand. Twice the distance sends twice the movement. Off uses Enhanced scrolling. Flick to set the speed and hold to keep scrolling, even with your hand still. Both use the same click protection. Your app handles sideways swipes.",
  "nativeScrollCurve": "This only changes speed in the same direction. Moving back uses a separate switch. A second flick adds speed over 80 ms. The first flick is unchanged. For an immediate boost, turn off both this and Smooth scrolling. Both use Wand speed and acceleration. The Wand sends a stream of wheel steps for vertical scrolling and swipe events for sideways motion. The app decides whether a swipe scrolls or goes back. Turning this on switches off Smooth scrolling.",
  "smoothPageScroll": "Turning this on switches off Speed up or slow down in the same direction. With both off, the Wand applies the full boost immediately. For smaller steps at low speed, try Fine scroll steps.",
  "pageRamp": "Uses Accessibility API to check what you pressed. Works in Codex and Chrome. If the Wand can’t identify the app, it keeps the usual steps. Medium scrolls can cover less ground. Turn this off for the previous wheel steps.",
  "finePageScroll": "Off by default because the first step in V1 could jump a whole line. With Latest on, slow scrolling starts at one pixel. Faster scrolling and sideways swipes stay the same.",
  "rainbowScreenshot": "Off uses your line colour from Settings. Previous strokes keep their original colour.",
  "circleScreenshot": "You can draw an open shape. The screenshot includes everything between the four outermost points.",
  "calibrationNotice": "A fresh saved desk reading can show a banner. Restoring the last reading stays quiet.",
  "automaticCalibration": "Checks all three directions while resting. Off keeps your last calibration.",
  "headerDrag": "On checks the title bar and any drag area the app marks for the Wand. Off skips both checks. Other drag controls still work.",
  "controlDrag": "Press anywhere on a recognised slider track, including either side of the handle. Hold and move to drag. The app decides how the slider responds. If the Wand can’t identify the control, a hold can still scroll the page. Off checks what’s behind the control. You can still tap and hold the second click to drag.",
  "notificationDrag": "Press the mouse button once over a banner. Keep holding as you flick sideways, then release. The pointer follows your hand for the first four points, then moves three times as far. Your Mac decides whether to dismiss it. Off uses ordinary scrolling. Use Send test notification to practise.",
  "debugBeamDrag": "On lets you drag the beam and pinned card handles with one hold. Off lets the page scroll. The Wand in the sky follows your pointer either way.",
  "earlyScroll": "Off gives a click the usual 220 ms. On can recognise a clear page stroke or sideways swipe sooner. A short stroke in the same direction just after scrolling can still scroll on release. A still tap followed by a hold still drags. It affects when you start. Direction lock keeps the other axis quiet. Neither changes your scrolling speed.",
  "elevationGain": "On makes up for sideways motion lost when pointing up. Off keeps the same speed multiplier at all angles. Pointing upwards controls direction separately.",
  "singleHoldResize": "Checks the macOS resize arrow. If the cursor has a different name, the Wand compares its shape with known arrows. The Accessibility API also checks for handles and window edges. If a handle is missed, tap once and hold the second click to drag.",
  "op1Aim": "Each single click shows how far the pointer moved from press to click. Smaller numbers mean less movement. This test never changes where you click. Switch it off and on to start a new average.",
  "nativeTripleClick": "The third click tells the app it’s a triple-click. It can select a whole line or paragraph.",
  "onPadDoubleClick": "Press again within 300 ms of letting go. A quick release within 3 points of the press sends the double-click. Move farther to drag from where you pressed, including the first few points. Hold still for 220 ms to start a normal press. Some apps have a shorter double-click window. Double-click off the pad works separately.",
  "padFreeDoubleClick": "Start with your thumb off the pad. Click twice in the same place, up to 300 ms apart. The second press counts as a double-click immediately. Touch the pad for a normal selection drag. Off keeps both presses as single clicks.",
  "screenshotTripleClick": "Off frees the third click for text selection. You can still use the HUD for screenshots.",
  "pointerDuringHUD": "On lets you move the pointer while holding a HUD key. After you release it, Touch and click in the open HUD decides what the pad controls.",
  "hudColours": "The original colours are on by default. Turn this on to try a different palette in either menu. Your controls and the light on the Wand stay the same.",
  "resumeHUDSelection": "Off keeps the chat control selected when you let go. Hold again to change chats or tap the HUD button to choose another item. On lets you choose another item when you touch the pad again. After Copy or Paste, you can point straight at Enter either way.",
  "parkedHUDTouch": "Hold either HUD key and release in the centre. Off uses the HUD key to select or double-click to close. Touch the pad to move the desktop pointer and click as usual. On keeps the pointer still and uses the pad and mouse button to control the menu.",
  "sustainedScroll": "Off scrolls only as you move. The Wand still checks direction and sets how far to scroll. It does not send raw finger movements to a trackpad.",
  "fractionalPointer": "Off drops the fraction left after each movement. Very small moves can disappear.",
  "longGapProtection": "On counts at most 25 ms of a 50 ms gap at the usual limit. That can shorten a steady move. Off counts the full gap, which can overshoot if your speed changed. Neither waits for a reading.",
  "dropJoltGuard": "On release, a sharp kick straight up is ignored for up to 16 ms, a kick at 30° for 8 ms and a sideways move for none. Keep clicks steady handles the longer pause between taps. Up means up on screen, even when you twist the Wand. It never delays the drop.",
  "buttonJoltGuard": "After each tap the pointer stays put for up to 200 ms. The next click can still count for 300 ms. The start of a repeat press is protected for up to 220 ms. Between taps, move about 8° to take control. On the next press, a short, steady movement can start a fine drag from where you are. The Wand discards the first tiny movement so the pointer won’t jump. Holding still detection handles tiny movements while aiming. Better double tap detection only helps you centre the pointer. A single sharp jolt is ignored. Off lets you drag immediately.",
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

// Average the same set of immediately dispatched moves at every stage.
// Timing badges describe choices, not measurements of the user's last motion.
export function delayBreakdown(actions,view){
  const ms=value=>value>0&&value<.01?'<0.01 ms':value.toFixed(2)+' ms';
  const data=view.live&&!actions.paused&&actions.features?.pointerDelay;
  const keys=['queue','process','post'];
  const valid=Number.isInteger(data?.events)&&data.events>0&&[...keys,'max'].every(k=>Number.isFinite(data[k])&&data[k]>=0);
  const active=view.live&&!actions.paused?view.flags.filter(f=>f.state==='on'&&f.delay).sort((a,b)=>a.delay.rank-b.delay.rank):[];
  const effects=active.map(f=>({
    id:f.id,time:[f.delay.badge,f.delay.contribution].filter(Boolean).join(' · '),relationship:f.delay.combines
  }));
  // Ethan wants the flags he can feel during ordinary travel and a real
  // click first. Automatic clicks and scroll curves run on different paths.
  const groups={movement:[],click:[],other:[]},motion=[];
  for(const f of active){
    if(['smoothing','output-interpolation','filtering','playback','stillness'].includes(f.id)){
      groups.movement.push(f.id);
      motion.push(f.id==='stillness'?f.delay.badge+' after a stop':f.id==='smoothing'?f.delay.contribution:f.delay.badge);
    }else if(['jolt','drop-guard','scroll','on-pad-double'].includes(f.id))groups.click.push(f.id);
    else groups.other.push(f.id);
  }
  const guard=active.find(f=>f.id==='jolt');
  const press=Number.isSafeInteger(data?.clicks)&&data.clicks>0&&data.press>0&&
      ['press','recognise','dispatch'].every(k=>Number.isFinite(data[k])&&data[k]>=0);
  const click=press?{count:data.clicks,held:ms(data.press),average:ms(data.recognise+data.dispatch),
    recognise:ms(data.recognise),dispatch:ms(data.dispatch)}:null;
  const idle=!view.live?'Waiting for the Receiver':actions.paused?'Actions paused':'Waiting for movement';
  // Held readings can explain a slow start, but don't tell us when the
  // hand started moving. Never turn their count into a time or add it here.
  const counts=['stillnessHeld','tapHeld','belowPixel','otherZero'].map(k=>data?.[k]);
  const hasCounts=(valid||data?.events===0)&&counts.every(n=>Number.isSafeInteger(n)&&n>=0);
  const average=valid?ms(data.queue+data.process+data.post):null;
  return {effects,groups,click,parts:keys.map(key=>valid?ms(data[key]):'—'),
    motionNote:motion.join(' · ')||'No active movement delay flags',
    clickNote:[guard?guard.delay.contribution:'A short tap clicks on release',active.find(f=>f.id==='on-pad-double')?.delay.badge].filter(Boolean).join(' · '),
    average,peak:valid?ms(data.max):null,counts:hasCounts?counts:null,
    jolts:hasCounts&&Number.isSafeInteger(data.joltDrops)&&data.joltDrops>=0?data.joltDrops:null,
    total:valid?average+' average':idle,
    sample:valid?`${data.events} immediate ${data.events===1?'move':'moves'} in the last 10 seconds · Slowest ${ms(data.max)}. Buffered and timed output is excluded.`:
      'Only immediate pointer moves count. A pause or a missing reading isn’t a zero.'};
}

// "Enhanced" means Direct is off. "Immediate boost" means both speed
// curves are off. Neither needs a separate switch. Keep the real flag
// cards linked even if the user separates them or moves one to More.
const scrollPeers={
  'direct-scroll':['native-curve','scroll-latch'],
  'native-curve':['smooth-page','direct-scroll','scroll-brake'],
  'smooth-page':['direct-scroll'],
  'relative-brake':['scroll-brake'],
  'scroll-brake':['native-curve','direct-scroll','relative-brake'],
  'scroll-latch':['direct-scroll']
};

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
  // Ethan calls Pinned "Main". Only earlier More cards need an exception.
  // A new control appears at the top, regardless of its default or rating.
  const previousMore=new Set(('slow-aim acceleration native-triple touch drag guide touch-light touch-centre screenshot '+
    'held-hud-pointer scroll-latch fractional-steps circle-shot shot-cursor swap quiet-hold review-axis inversion catchup hud-touch rainbow-shot').split(' '));
  const older=new Set(['flick','quiet-hold','output-interpolation','playback','catchup','scroll-smoothing','review-axis','inversion']);
  const playback=sense&&facts.settings?.values?.pointerPlayback===true;
  const rotation=(facts?.settings?.values?.orientationCompensation??facts?.options?.orientationCompensation)===true;
  const rotationNeeds=[];
  if(!rotation)rotationNeeds.push('Rotation compensation');
  if(!facts?.deskCalibration?.known&&!facts?.settings?.values?.automaticCalibration)rotationNeeds.push('Automatic calibration');
  const rotationReason=gyro=>{
    const needs=gyro&&!facts?.settings?.values?.gyroRotation?[...rotationNeeds,'Gyro rotation']:rotationNeeds;
    return [needs.length?'Turn on '+needs.join(' and ')+'.':'',!facts?.deskCalibration?.known?'Set the Wand on the desk until calibration finishes.':''].filter(Boolean).join(' ');
  };
  const keys={'review-outline':'reviewOutline','recording-eight':'recordingEight','zone-play':'zonePlay','switch-wands':'autoSwitchWands','hud-backgrounds':'hudBackgrounds','pause-hud':'pauseHUDOnTouch','editor-history':'editorHistory','pause-review':'pauseReviewOnTouch','hud-transitions':'hudTransitions','calm-hud':'calmHUDScenes','flow-circling':'agentFlowCircling','recording-preview':'recordingPreview','bedtime-trail':'bedtimeTrail','nearest-hud':'nearestHUDSelection','spell-stats':'spellStats','outer-levels':'outerLevels','cinematic-spells':'cinematicSpells','nature-trail':'natureTrail','trail-transitions':'trailTransitions',"landing-aim":"landingAim","live-voice":"recordingLevel","voice-notice":"speechUnavailable","app-gestures":"appGestures","debug-shortcut":"debugShortcut","held-shortcuts":"heldShortcuts","ink-exit":"writingDoubleClickExit","ink-screenshot":"writingScreenshots","ink-reader":"localInkReader","ink-history":"writingHistory","pointer-trail":"wandAnimations","press-point":"clickAtPress","update-room":"updateRoom","move-hud":"movableHUD","free-aim":"freeAimCorrections","slow-aim":"slowAimRecovery","smooth-hud":"smoothHUDSelection","hud-aim":"customHUDAim","hud-follow-up":"keepFollowUpsOpen","pulse-speed":"activityPulses","better-taps":"betterDoubleTap","relative-brake":"relativeScrollBrake",'scroll-brake':'scrollBrake','direct-scroll':'directScrolling','resume-hud':'resumeHUDSelection','hud-colours':'hudColours','parked-hud':'parkedHUDTouch','scroll-direction-lock':'scrollDirectionLock','header-drag':'headerDrag','control-drag':'controlDrag','notification-drag':'notificationDrag','beam-drag':'debugBeamDrag','early-scroll':'earlyScroll','elevation-gain':'elevationGain',
    'page-ramp':'pageRamp',
    'native-curve':'nativeScrollCurve','op1-aim':'op1Aim','calibration-notice':'calibrationNotice','desk-calibration':'automaticCalibration','smooth-page':'smoothPageScroll','single-resize':'singleHoldResize','on-pad-double':'onPadDoubleClick','pad-free-double':'padFreeDoubleClick','native-triple':'nativeTripleClick','gyro-rotation':'gyroRotation','upward-aim':'upwardAim','shot-preview':'screenshotPreview','shot-cursor':'screenshotCursor',smoothing:'pointerSmoothing','output-interpolation':'pointerOutputInterpolation',stillness:'holdingStillDetection',filtering:'pointerFiltering',catchup:'pointerCatchup',playback:'pointerPlayback',rotation:'orientationCompensation','hud-touch':'touchToAimHUD',flick:'flickScroll','review-axis':'reviewAxisGestures',guide:'wandGuide',touch:'touchToMove',drag:'nativeDragging',scroll:'heldScrolling',acceleration:'pointerAcceleration','scroll-smoothing':'heldScrollSmoothing','quiet-hold':'quietMouseHold','auto-click':'tapToClick',inversion:'verticalInversion','touch-light':'touchLight','touch-centre':'touchRecenter','hud-right-click':'hudRightClick',screenshot:'screenshotTripleClick','fine-page':'finePageScroll','circle-shot':'circleScreenshot','rainbow-shot':'rainbowScreenshot','held-hud-pointer':'pointerDuringHUD','scroll-latch':'sustainedScroll','fractional-steps':'fractionalPointer','sensor-step-limit':'longGapProtection',jolt:'buttonJoltGuard','drop-guard':'dropJoltGuard',swap:'swapBottomKeys'};
  const flag=(id,label,value,note='',inactive=false)=>{
    const setting=keys[id],control=facts?.settings,inverted=id==='auto-click';
    const pausedArt=control?.values?.wandAnimations===false &&
      ['bedtime-trail','spell-stats','cinematic-spells','nature-trail','trail-transitions','recording-preview','smooth-hud','recording-eight','zone-play','outer-levels','update-room'].includes(id);
    if(pausedArt)inactive=true;
    const oldBrake=control?.values?.brakeVersion;
    const legacyBrake=Number.isInteger(oldBrake)&&oldBrake>0&&oldBrake<control?.previews?.scrollBrake?.labels?.length;
    if(id==='relative-brake'&&legacyBrake)inactive=true;
    const selected=control?.values?.[setting],baseline=control?.defaults?.[setting];
    if(typeof selected==='boolean')value=inverted?!selected:selected;
    const state=(!live&&!(available&&typeof selected==='boolean'))||typeof value!=='boolean'?'unknown':(!live&&id!=='pointer-trail'&&id!=='hud-backgrounds')||inactive?'inactive':value?'on':'off';
    const reason=!available?'Waiting for the receiver':!live&&id!=='pointer-trail'&&id!=='hud-backgrounds'?'Applies when the Wand connects.':!setting?'Fixed mounting direction for this wand.':!control?.sessionSupported?.includes(setting)?'Needs receiver session controls':
      !sense&&inactive?'This feature needs a Sense Wand.':
      !direct&&directControls.includes(id)?'Turn off Pointer filtering to use the direct pointer controls.':
      pausedArt?'Turn on Power Mode (Magic Trail) at the top of Settings to see this effect. Your choice here stays the same.':
      id==='app-gestures'&&inactive?'Open Agentic Mouse build 559 or later. Your gesture setting stays saved.':
      id==='pause-hud'&&inactive?'Turn off Touch to aim HUD to pause on touch.':
      id==='editor-history'&&inactive?(facts?.supportsEditorHistory!==true?'Open Agentic Mouse 565 or later and use its VS Code extension.':'Use Hold to scroll and Sustained scrolling with Control V3.'):
      (id==='pause-review'||id==='review-outline')&&inactive?'Turn off Nods and shakes for reviews to use circles.':
      (id==='hud-transitions'||id==='hud-right-click')&&inactive?'Open Agentic Mouse 564 or later to use this.':
      id==='hud-backgrounds'&&inactive?'Open Agentic Mouse build 557 or later to control pictures separately. Your choice is saved.':
      id==='calm-hud'&&inactive?sceneReason:
      id==='recording-preview'&&inactive?'Turn on Power Mode (Magic Trail) and choose V9 or later.':
      id==='bedtime-trail'&&inactive?(noTrail?'Turn on Power Mode (Magic Trail).':'Set your bedtime and wake-up time in Agent Flow Settings.'):
      id==='recording-eight'&&inactive?'Turn on Power Mode (Magic Trail) and Cinematic spells. Choose Latest for both.':
      id==='spell-stats'&&inactive?'Turn on Power Mode (Magic Trail) and choose V9 or later to cast spells.':
      ['cinematic-spells','nature-trail','trail-transitions'].includes(id)&&inactive?'Turn on Power Mode (Magic Trail) and choose V10 or later.':
      id==='landing-aim'&&inactive?(facts.pointerFiltering||control.values?.pointerFiltering?'Turn off Pointer filtering to use the direct pointer controls.':'Turn on Speed response first.'):
      id==='on-pad-double'&&control.values?.screenshotTripleClick!==true&&native===true&&!contextual?'Turn on Hold to scroll to use the second press.':
      id==='on-pad-double'&&control.values?.screenshotTripleClick!==true&&native===true&&control.values?.nativeDragging===false?'Turn on dragging to use the second press.':
      id==='calibration-notice'&&auto===false?'Turn on Automatic calibration to see new desk readings.':
      id==='desk-calibration'&&inactive?control.unavailable?.[setting]||'Waiting for calibration controls from the Wand.':
      id==='flick'&&inactive?'Flick scrolling needs Control V1. This Wand uses V'+facts.controlVersion+'.':
      id==='auto-click'&&inactive?'Stop to click needs Control V2 or later.':
      ['quiet-hold','touch-light'].includes(id)&&inactive?(id==='quiet-hold'?'Touch to move uses the pad to stop following.':'Needs a Sense Wand with a touch pad.'):
      ['scroll-latch','scroll-smoothing'].includes(id)&&inactive?'This scroll control needs Control V3.':
      ['relative-brake','scroll-brake','direct-scroll','smooth-page','native-curve','page-ramp','fine-page','scroll-direction-lock'].includes(id)&&!pageScrolling?(facts.controlVersion!==3?'Page scrolling needs Control V3.':control.values?.heldScrolling===false?'Turn on Hold to scroll first.':'Turn on Keep scrolling while held first.'):
      handScroll&&['relative-brake','scroll-brake','smooth-page','native-curve','page-ramp','fine-page'].includes(id)?'Direct scrolling follows hand movement. Turn off Direct scrolling to use this control.':
      id==='relative-brake'&&legacyBrake?'Choose Latest on Ease back to slow down. Older brakes have their own reversal rule.':
      id==='relative-brake'&&smooth?'Inactive while Smooth scrolling is on':
      id==='relative-brake'&&control?.values?.scrollBrake!==true?'Turn on Ease back to slow down to use this.':
      ['slow-aim','free-aim'].includes(id)&&inactive?'Use the latest Holding still detection with direct pointer movement.':
      id==='better-taps'&&inactive?'Turn on Touch to move and Touch double-tap to centre first.':
      id==='op1-aim'&&actions?.paused?'Resume actions to measure a tap':
      id==='op1-aim'&&!contextual?'Needs Hold to scroll on a touch wand':
      ['header-drag','control-drag','notification-drag','beam-drag'].includes(id)&&inactive?(!contextual?'Needs Hold to scroll on a touch wand':'Turn on dragging first'):
      id==='elevation-gain'&&inactive?'Turn on Rotation compensation first.':
      id==='early-scroll'&&inactive?'Use Control V3 with Hold to scroll and Keep scrolling while held.':
      id==='single-resize'&&!contextual?'Needs Hold to scroll on a touch wand':
      id==='single-resize'&&control.values?.nativeDragging===false?'Turn on dragging first':
      ['native-triple','pad-free-double','on-pad-double'].includes(id)&&control.values?.screenshotTripleClick===true?'Inactive while Screenshot triple-click is on':
      ['native-triple','pad-free-double','on-pad-double'].includes(id)&&native!==true?'Needs native mouse clicks on a touch wand':
      smooth&&['relative-brake','scroll-brake','native-curve'].includes(id)?'Inactive while Smooth scrolling is on':
      id==='page-ramp'&&smooth?'Smooth scrolling already controls the size of each step. Turn it off to use this.':
      id==='page-ramp'&&facts.settings?.values?.nativeScrollCurve?'Turn off Speed up or slow down in the same direction to use this.':
      id==='page-ramp'&&!contextual?'Needs Hold to scroll on a touch wand.':
      id==='page-ramp'&&oldFine?'Choose Latest for Fine scroll steps to use this.':
      id==='fine-page'&&control.values?.smoothPageScroll===true?'Inactive while Smooth scrolling is on':
      ['gyro-rotation','upward-aim'].includes(id)&&inactive?rotationReason(id==='upward-aim'):
      ['shot-preview','shot-cursor','rainbow-shot'].includes(id)&&control.values?.circleScreenshot===false?'Needs Draw to screenshot':
      playback&&['catchup','output-interpolation'].includes(id)?'Inactive while Play back late movement is on':(control.sessionSelectable?.includes(setting)?undefined:control.unavailable?.[setting])??(inactive?'Inactive in this control setup':'');
    const bad=BAD_REASONS[setting],good=GOOD_REASONS[setting];
    const delay=timingFor(setting,state==='on',control?.values);
    return {id,contradiction:contradictionHint(id),impact:flagImpact(id),scrollPeers:scrollPeers[id],name:label,label:bad?'(Bad) '+label:good?'(Good) '+label:label,bad,good,delay,diagnostic:diagnosticHelp[id],experiment:experimentHelp(id,label,note),accessibility:accessibility[id],state,processingPath:[FEATURE_PROCESSING_PATHS[setting],touch&&({
      scroll:'The pointer stays put until you touch the pad again. If you hold the pad instead, the pointer follows as soon as you let go. Over a title bar or slider, the same hold drags.',
      drag:'Keep your thumb on the pad while you select text so the pointer can move.',
      'pad-free-double':'Try two clicks on the black strip just above the pad.',
      'touch-centre':'If the light turns bright blue, you pressed hard enough to click.'
    })[id]].filter(Boolean).join(' '),selected:typeof selected==='boolean'?(inverted?!selected:selected):undefined,defaultValue:typeof baseline==='boolean'?(inverted?!baseline:baseline):undefined,inverted,note,large:!demoted.has(id)&&!previousMore.has(id),older:!demoted.has(id)&&!delay&&!bad&&older.has(id),setting,canToggle:available&&(control?.sessionSelectable??control?.sessionSupported?.filter(key=>!control.unavailable?.[key]))?.includes(setting)===true&&typeof control?.values?.[setting]==='boolean',reason,sessionOnly:control?.sessionOnly?.includes(setting)===true};
  };
  const native=sense?facts.nativeMouseDrag:undefined,touch=sense?facts.touchFollow?.required:undefined,contextual=sense&&facts.hasContextualMouseHold===true;
  const dragLabel=!live?'Hold to drag':contextual?'Tap + hold second click to drag':'Single hold to drag';
  const scrollLabel=!live?'Hold to scroll':contextual?'Hold to scroll · scroll areas':'Double click + hold to scroll';
  const handScroll=facts?.settings?.values?.directScrolling===true;
  const smooth=!handScroll&&facts?.settings?.values?.smoothPageScroll===true;
  const pageScrolling=sense&&facts.controlVersion===3&&facts.settings?.values?.sustainedScroll!==false&&facts.settings?.values?.heldScrolling!==false;
  const oldFine=facts?.settings?.values?.finePageScroll===true && facts.settings.values.finePageVersion===1;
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
    !facts?.settings?.values?.op1Aim?'See how far the pointer moves during each click. This measures your aim without changing it.':
    !aim?.samples?'Ready. Click once on a safe spot. Your result appears on screen.':
    'Last '+aim.last.toFixed(1)+' pt · Average '+aim.mean.toFixed(1)+' pt · '+aim.samples+(aim.samples===1?' tap':' taps')+
      (aim.legacy?(Number.isFinite(aim.early)?' · From rest contact '+aim.early.toFixed(1)+' pt':' · No separate rest signal'): ' · One switch signal')+' · Less movement is better.';
  const trailPreview=facts?.settings?.values?.pointerTrailVersion||0;
  const noTrail=!sense||facts?.settings?.values?.wandAnimations!==true;
  const noStoryOptions=noTrail||(trailPreview!==0&&trailPreview<10);
  // Older Mouse builds still use Realivy for both the pictures and the vines.
  const sceneReason=facts?.supportsHUDBackgrounds===true?
    (facts?.settings?.values?.hudBackgrounds===true?null:'Turn on HUD backgrounds to see close-ups.'):
    noStoryOptions?'Turn on Power Mode (Magic Trail) and choose V10 or later.':
    facts?.settings?.values?.natureTrail!==true?'Turn on Realivy mode to see the Home pictures.':
    facts?.hudPicturesEnabled===false?'In Settings, raise the HUD trail intensity above Off.':
    facts?.supportsCalmHUDScenes!==true?'Open Agentic Mouse build 548 or later to see the close-ups.':null;
  const film=facts?.settings?.values?.cinematicVersion||0;
  const films=facts?.settings?.previews?.cinematicSpells?.labels?.length||0;
  const hasLooks=trailPreview===0||trailPreview>=23;
  const currentSpell=hasLooks&&(film===0||film>=5)&&films>=5;
  const pressSpell=currentSpell&&(film===0||film>=6)&&films>=6;
  const livingSpell=pressSpell&&(film===0||film>=7)&&films>=7;
  const canUseEight=currentSpell&&!noTrail&&facts?.settings?.values?.cinematicSpells===true;
  const recordingEntry=canUseEight&&facts?.settings?.values?.recordingEight===true?
    'During recording, trace a figure eight to cast. Lift your thumb to end the spell. ':'';
  const castHint=livingSpell?
    'Start briskly. In mouse mode, change direction several times to cast. Move slowly to follow text. Keep casting to see all 15 maths spells and the long blue arc. '+
    recordingEntry+'The recording flame moves through six living spells. With the HUD open, circle twice for the illustrated journey. Once you cast, slow down or click, drag or scroll with your thumb on the pad. Lift to finish.':
    (!trailPreview||trailPreview>=22)?
    'In mouse mode, keep changing direction to cast. '+(currentSpell?'Trace loose figure eights in any direction to spread the lightning farther. Move side to side to underline. If your thumb slips while waving, touch again within half a second and keep moving. ':'If your thumb slips, touch the pad again within 0.36 seconds and keep shaking. ')+
    recordingEntry+(pressSpell?'Each mouse spell starts with a different shape. Keep moving to see all 15 and watch the lightning branch out behind the pointer. Once you cast, click, drag or scroll with your thumb on the pad. Let go of the button to keep casting. Lift your thumb to finish. ':'')+'The pointer stops as soon as you lift. Circles stay clear while recording. With the HUD open, draw two loose loops to start the illustrated journey.':trailPreview>=19?'Keep changing direction to cast. Circles alone leave the page clear.':
    'Magic Trail V'+trailPreview+' uses '+(trailPreview>=14&&trailPreview<17?'quick changes of direction':'circles')+' to cast.';
  const flags=[
    flag('switch-wands','Switch Wands automatically',facts?.settings?.values?.autoSwitchWands,'Press a button on another saved Wand to switch. The first press only switches Wands. Recording continues. Wait for its name before pressing again. Listening uses more battery on the spare.',!sense),
    flag('pointer-trail',powerName,facts?.settings?.values?.wandAnimations,'Use the switch at the top of Debug or Settings. '+castHint),
    flag('press-point','Click where I pressed',facts?.settings?.values?.clickAtPress,'A short tap clicks the spot where you pressed. It still waits for release so you can scroll or use a shortcut.',!contextual),
    flag('page-ramp','Gradual scrolling in Codex and Chrome',facts?.settings?.values?.pageRamp,'After you slow down, smaller steps grow gradually as you speed up again.',!pageScrolling||!contextual||smooth||handScroll||facts?.settings?.values?.nativeScrollCurve===true||oldFine),
    flag('fine-page','Fine scroll steps',facts?.settings?.values?.finePageScroll,'Use smaller steps from the start of a slow scroll.',!pageScrolling||smooth||handScroll),
    flag('op1-aim','Mouse click accuracy',facts?.settings?.values?.op1Aim,aimNote,!contextual||actions?.paused===true),
    flag('calibration-notice','Show “Wand calibrated”',facts?.settings?.values?.calibrationNotice,'Show a brief confirmation after the Wand saves a changed desk reading. Off by default. The Wand still calibrates and warns you if it needs attention.',!sense||auto===false),
    flag('desk-calibration','Automatic calibration',auto,calibrationNote,!sense||!facts?.settings?.sessionSelectable?.includes('automaticCalibration')),
    flag('gyro-rotation','Gyro rotation',facts?.settings?.values?.gyroRotation,'Tracks wrist turns as you move. After 40 ms of steady readings, gravity helps correct the angle.',!sense||!rotation||zero?.known!==true),
    flag('upward-aim','Pointing upwards',facts?.settings?.values?.upwardAim,'Keep track of left and right as you raise the tip towards the ceiling.',!sense||!rotation||facts?.settings?.values?.gyroRotation!==true||zero?.known!==true),
    flag('header-drag','Drag window headers',facts?.settings?.values?.headerDrag,'Hold the mouse button on the title bar or a custom header in a supported app. Move the Wand to drag the window.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('control-drag','Drag sliders and scroll bars',facts?.settings?.values?.controlDrag,'Hold the track or handle to drag a slider or scroll bar inside a page.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('notification-drag','Drag notifications',facts?.settings?.values?.notificationDrag,'Press once and hold over a banner. Flick sideways to drag it away. Turn this off for ordinary scrolling.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('beam-drag','Drag in Debug',facts?.settings?.values?.debugBeamDrag,'Hold over the sky to aim the beam or drag a handle to move a pinned card.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('early-scroll','Start scrolling sooner',facts?.settings?.values?.earlyScroll,'A clear stroke can start scrolling before the usual hold time.',!pageScrolling||!contextual),
    flag('elevation-gain','Sideways speed when tilted',facts?.settings?.values?.elevationGain,'Boost sideways movement as the tip rises, up to twice as much.',!rotation||!sense),
    flag('single-resize','Single hold to resize',facts?.settings?.values?.singleHoldResize,'Hold the mouse button and drag when you see a resize arrow.',!contextual||facts?.settings?.values?.nativeDragging===false),
    flag('shot-preview','Preview screenshot area',facts?.settings?.values?.screenshotPreview,'See the edges of your screenshot in faint green while you draw.',!sense||facts?.settings?.values?.circleScreenshot===false),
    flag('update-room','Update room',facts?.settings?.values?.updateRoom,'Show the white room when Debug View has a new version.'),
    flag("live-voice","Light up as you speak",facts?.settings?.values?.recordingLevel,"Let the red light and fire follow your voice volume during recording.",!sense||!facts?.settings?.values?.activityPulses||!facts?.settings?.values?.layeredRecording),
    flag("voice-notice","Agent Flow unavailable",facts?.settings?.values?.speechUnavailable,"Show a notice if the speech button can’t reach Agent Flow.",!sense),
    flag('app-gestures','Current app gestures',facts?.settings?.values?.appGestures,
      'Hold both buttons and move back and forth to use a shortcut. Choose Edit gestures in Agentic Mouse to change it.',!sense||facts?.supportsAppGestures!==true),
    flag("debug-shortcut","Hold both buttons for Debug",facts?.settings?.values?.debugShortcut,
      "Press the left and right buttons together for half a second. Leave the middle button up. Debug opens once, even from Settings. Finish recording or drawing first.",!sense),
    flag("held-shortcuts","Hold a button, then click",facts?.settings?.values?.heldShortcuts,"Press the mouse button with the left button for Current app or the right for a screenshot. Hold either one to continue. Release both to finish.",!sense),
    flag("ink-exit","Double-click to close Draw to Text",facts?.settings?.values?.writingDoubleClickExit,"Double-click the HUD button to close the page without sending your draft.",!sense),
    flag("ink-screenshot","Screenshots while writing",facts?.settings?.values?.writingScreenshots,"Keep your Draw to Text draft open while you take a screenshot.",!sense),
    flag("ink-reader","Try a second handwriting reader",facts?.settings?.values?.localInkReader,"Check for missing words with Apple Vision on this Mac.",!sense),
    flag("ink-history","Recent handwriting",facts?.settings?.values?.writingHistory,"Keep the last five Draw to Text attempts on this Mac for up to a day. Turn off to delete them.",!sense),
    flag("move-hud","Move the Wand HUD",facts?.settings?.values?.movableHUD,"Drag a card with the Wand or mouse. Double-click to reset the HUD on this screen.",!sense),
    flag("nearest-hud","Choose the nearest HUD item",facts?.settings?.values?.nearestHUDSelection,"Choose the closest item when you first reach the ring. Turn off to try the earlier aiming rule with Agentic Mouse 526 or later.",!sense),
    flag("smooth-hud","Smooth HUD selection",facts?.settings?.values?.smoothHUDSelection,"Smooth the way the highlight stretches as you aim. The selected item stays the same.",!sense),
    flag("hud-aim","Custom HUD sensitivity",facts?.settings?.values?.customHUDAim,"Reach a menu item with a smaller wrist movement. Set the percentage in Wand Settings."+(Number.isFinite(facts?.settings?.values?.hudAimSensitivity)?' Saved at '+facts.settings.values.hudAimSensitivity+'%.':''),!sense),
    flag("hud-follow-up","Keep the HUD open after Select All",facts?.settings?.values?.keepFollowUpsOpen,"Hold the HUD key, aim at Select All and release. Move in to Space and press again.",!sense),
    flag("pulse-speed","Match the light to your speed",facts?.settings?.values?.activityPulses,"Blue brightens gradually as you move faster and pulses as you scroll. Blue dims when you record or open the HUD. Green pulses when you move to another item. Red follows your voice.",!sense),
    flag("better-taps","Better double tap detection",facts?.settings?.values?.betterDoubleTap,"Tap twice to centre the pointer, even if the tip jumps. To keep moving, sweep left twice or right twice with a lift in between.",!sense||!touch||facts?.settings?.values?.touchRecenter!==true),
    flag("relative-brake","Reverse gradually or quickly",facts?.settings?.values?.relativeScrollBrake,"Ease back to slow right down. At a crawl or a stop, flick again to reverse. If the app confirms you’ve reached the top or bottom, one flick back is enough.",!pageScrolling||!touch||smooth||handScroll||facts?.settings?.values?.scrollBrake!==true),
    flag('scroll-brake','Ease back to slow down',facts?.settings?.values?.scrollBrake,'Scrolling down? Keep holding and ease the Wand up. Stop your hand to keep that slower speed. With Reverse gradually or quickly on Latest, ease off and flick up again to reverse.',!pageScrolling||!touch||smooth||handScroll),
    flag('direct-scroll','Direct scrolling',facts?.settings?.values?.directScrolling,'Move the Wand to scroll. Stop your hand to stop the page. Off keeps scrolling after a flick.',!pageScrolling||!touch),
    flag('native-curve','Speed up or slow down in the same direction',facts?.settings?.values?.nativeScrollCurve,'Scrolling down? Flick down again to speed up. To slow down, keep holding, pause your hand, then move slowly down.',!pageScrolling||smooth||handScroll),
    flag('scroll-direction-lock','Scroll direction lock',facts?.settings?.values?.scrollDirectionLock,'Once you’re scrolling up or down, a sideways wobble won’t take you back a page. Release and start sideways to swipe.',!pageScrolling),
    flag('smooth-page','Smooth scrolling',facts?.settings?.values?.smoothPageScroll,'Scroll in smaller steps at low speed. This takes over from Speed up or slow down in the same direction.',!pageScrolling||handScroll),
    flag('smoothing','Pointer smoothing',sense?facts.directPointerSmoothing:undefined,'Averages the whole movement. The pointer can follow a little behind your hand. Turning on Pointer filtering replaces this setting.',!direct),
    flag('output-interpolation','Output-rate smoothing',sense?facts.pointerOutputInterpolation:undefined,'Splits each movement into smaller steps. The pointer can feel a little behind.',!direct||playback),
    flag('flow-circling','Agent Flow circling',facts?.settings?.values?.agentFlowCircling,'Circle a subject or sweep back and forth along a line to add a screenshot while recording in Agent Flow.', !sense),
    flag('recording-preview','Preview trails in Agent Flow',facts?.settings?.values?.recordingPreview,'Try electricity, fire or nature while recording. Click again for Auto.',noTrail||(trailPreview!==0&&trailPreview<9)),
    flag('bedtime-trail','It’s your bedtime',facts?.settings?.values?.bedtimeTrail,
      facts?.settings?.values?.bedtimeTrail===true&&Number.isInteger(facts?.bedtimeTrailPercent)
        ? 'Magic Trail is at '+facts.bedtimeTrailPercent+'% of your usual brightness.'
        : 'Let Magic Trail dim as bedtime approaches.',
      noTrail||facts?.settings?.values?.bedtimeTrail===true&&!Number.isInteger(facts?.bedtimeTrailPercent)),
    flag('spell-stats','Show spell stats',facts?.settings?.values?.spellStats,'See the frame rate and timing in a corner during a spell, including short sweeps.',noTrail||(trailPreview!==0&&trailPreview<9)),
    flag('recording-eight','Figure eight to cast while recording',facts?.settings?.values?.recordingEight,
      'Trace a loose figure eight briskly at any angle, then move freely. Lift your thumb to end the spell. Recording continues. Turn this off to cast by changing direction.',!canUseEight),
    flag('zone-play','More to do in the Debug sky',facts?.settings?.values?.zonePlay,'Play in the sky above the controls. Try moving, clicking and dragging in each scene.'),
    flag('outer-levels','Beyond the white room',facts?.settings?.values?.outerLevels,'Hold still in the Debug sky to travel beyond the white room. Move to play where you are.',!sense),
    flag('cinematic-spells','Cinematic spells',facts?.settings?.values?.cinematicSpells,castHint,noStoryOptions),
    flag('pause-hud','Touch to pause HUD aim',facts?.settings?.values?.pauseHUDOnTouch,'Rest your thumb on the pad to pause. The two-button shortcut for Current app keeps aiming until you release both.',facts?.touchToAimHUD===true),
    flag('editor-history','Back and forward in VS Code',facts?.settings?.values?.editorHistory,'Hold the mouse button, swipe sideways over the text and release. If a line extends off the side, keep scrolling instead.',!pageScrolling||!contextual||facts?.supportsEditorHistory!==true),
    flag('review-outline','Review circle',facts?.settings?.values?.reviewOutline,'A faint green ring follows your turns in Review changes in VS Code. The ring fades when you stop. Reduce Motion hides it.',!sense||facts?.options?.reviewAxisGestures===true),
    flag('pause-review','Pause review circles on touch',facts?.settings?.values?.pauseReviewOnTouch,'Select text in VS Code without jumping between changes or files. Lift your thumb to navigate again.',facts?.options?.reviewAxisGestures===true),
    flag('hud-transitions','HUD transitions',facts?.settings?.values?.hudTransitions,'Move between buttons smoothly with Power Mode on or off. Reduce Motion takes priority.',facts?.supportsHUDTaps!==true),
    flag('hud-backgrounds','HUD backgrounds',facts?.settings?.values?.hudBackgrounds,'Show Home pictures with or without the ivy. Saved in Settings.',facts?.supportsHUDBackgrounds!==true),
    flag('calm-hud','HUD close-ups',facts?.settings?.values?.calmHUDScenes,'See one detail of each Home picture behind the label.',!!sceneReason),
    flag('nature-trail','Realivy mode',facts?.settings?.values?.natureTrail,!hasLooks?'Show ivy around the HUD and along the trail.':'Show ivy around the HUD. The moving Realivy trail has its own setting.',!hasLooks?noStoryOptions:!sense),
    flag('trail-transitions','Trail transitions',facts?.settings?.values?.trailTransitions,'Watch one trail turn into the next as you switch between the HUD, recording and aiming.',noStoryOptions),
    flag('landing-aim','Slow down near a target',facts?.settings?.values?.landingAim,'Take smaller steps as you slow down after a fast move. Slow starts feel the same.',!direct||facts.pointerFiltering===true||facts.settings?.values?.pointerFiltering===true||facts.settings?.values?.pointerAcceleration!==true),
    flag('free-aim','Fine aim in any direction',facts?.settings?.values?.freeAimCorrections,'Start moving, then slowly circle a target. Small movements keep the pointer going as you turn. Turn it off if you notice more shake.',!direct||!facts?.directPointerStillnessRejection||!!facts?.settings?.values?.stillnessVersion),
    flag('slow-aim','Recover slow starts',facts?.settings?.values?.slowAimRecovery,'When a tiny movement turns into steady aiming, recover a little of the distance missed at the start. No extra wait.',!direct||!facts?.directPointerStillnessRejection||!!facts?.settings?.values?.stillnessVersion),
    flag('stillness','Holding still detection',sense?facts.directPointerStillnessRejection:undefined,'Hold still to steady the pointer. Once you aim in one direction, even tiny steps along that line count. The Wand filters out sideways wobble.',!direct),
    flag('filtering','Pointer filtering',sense&&['direct','tuned'].includes(actions.pointerPath)?actions.pointerPath==='tuned':undefined,'Softens sideways wobble as you aim. It uses its own settings, so Pointer smoothing and the other direct controls pause.'),
    flag('acceleration','Speed response',facts?.settings?.values?.pointerAcceleration,'Move slowly to aim. Move faster to travel farther.',!direct),
    flag('scroll-smoothing','Scroll-speed smoothing',facts?.settings?.values?.heldScrollSmoothing,'Smooths changes in scroll speed while you hold the mouse button.',facts?.controlVersion!==3),
    flag('on-pad-double','Double-click on the pad',facts?.settings?.values?.onPadDoubleClick,
      'Keep your thumb on the pad. Click twice in the same place and release the second press in under 220 ms. Keep moving on the second press to drag. Turn this off to send the second press straight away.',
      !contextual||native!==true||facts?.settings?.values?.nativeDragging===false||facts?.settings?.values?.screenshotTripleClick===true),
    flag('pad-free-double','Double-click off the pad',facts?.settings?.values?.padFreeDoubleClick,'Lift your finger and click twice to open an item. Keep touching to drag and select.',!sense||native!==true||facts?.settings?.values?.screenshotTripleClick===true),
    flag('native-triple','Native triple-click',facts?.settings?.values?.nativeTripleClick,'Click three times in one place. The app decides what to select.',!sense||native!==true||facts?.settings?.values?.screenshotTripleClick===true),
    flag('catchup','Catch up late movement',sense?facts.pointerCatchup:undefined,'Combines moves that arrive together more than 25 ms late. The pointer can jump ahead.',playback),
    flag('playback','Play back late movement',sense?facts.settings?.values?.pointerPlayback:undefined,'Replays late movements in order. The pointer may keep moving after your hand stops.',!sense),
    flag('rotation','Rotation compensation',facts?.options?.orientationCompensation,'Keeps movement upright when you roll your wrist.'),
    flag('touch','Touch to move',touch,'Rest your thumb on the pad to move the pointer. Lift it to stop. Press the black strip above it to click without moving the pointer.'),
    flag('hud-colours','HUD colours',facts?.settings?.values?.hudColours,'Compare the new menu colours with the original palette.'),
    flag('resume-hud','Keep choosing after an adjustment',facts?.settings?.values?.resumeHUDSelection,'Off keeps you on Chat selection. On lets you aim again on touch. After Copy or Paste, aim straight at Enter either way.',!sense),
    flag('parked-hud','Touch and click in the open HUD',facts?.settings?.values?.parkedHUDTouch,'Off keeps your mouse working normally. On lets you aim and click in the menu while the pointer stays still.',!sense),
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
  fixed('touch-centre','Touch double-tap to centre',sense&&touch&&facts?.settings?.values?.touchRecenter!==false,'Tap the pad twice to centre the pointer. Tap lightly so it doesn’t click.');
  const switchBack=facts?.settings?.values?.hudTapVersion===1;
  fixed('hud-right-click',switchBack?'Switch apps with HUD taps':'HUD double-click to right-click',facts?.settings?.values?.hudRightClick,
    switchBack?'This trial replaces right-click. Start with the HUD closed. Tap twice for two apps back, three times for three. Choose Latest to restore right-click.':'With the HUD closed, double-click its button for a right-click.',
    switchBack&&facts?.supportsHUDTaps!==true);
  fixed('screenshot','Screenshot triple-click',typeof native==='boolean'?true:undefined,'Click three times to select an area for a screenshot.');
  fixed('held-hud-pointer','Pointer while HUD is held',sense&&touch,'Move the pointer while you hold the HUD button.');
  fixed('scroll-latch','Keep scrolling while held',Number.isInteger(facts?.controlVersion)?facts.controlVersion===3:undefined,handScroll?'Enables the V3 controls. Direct scrolling stops with your hand. Turning this off returns to circle scrolling.':'Keep scrolling at the same speed when your hand stops. Turn off to use circle scrolling.',facts?.controlVersion!==3);
  fixed('fractional-steps','Fractional pointer movement',sense&&typeof native==='boolean'?true:undefined,'Keep tiny movements until they add up to a full pointer step.',!direct);
  fixed('sensor-step-limit','Long-gap protection',sense&&typeof native==='boolean'?true:undefined,'Limit how far the pointer can jump after a late reading.',!direct);
  fixed('drop-guard','Steady taps and releases',facts?.settings?.values?.dropJoltGuard,'Ignore a quick dip when you press and an upward kick when you let go.',!sense);
  fixed('jolt','Keep clicks steady',facts?.settings?.values?.buttonJoltGuard,'Keep the pointer still between taps. A long movement starts a drag sooner.');
  fixed('circle-shot','Draw to screenshot',facts?.settings?.values?.circleScreenshot,'Hold the top-left key to draw. Release to save the area.',!sense);
  fixed('shot-cursor','Show cursor in Wand screenshots',facts?.settings?.values?.screenshotCursor,'Keep the pointer visible while drawing and include it in the screenshot. Off hides it until you finish.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('rainbow-shot','Rainbow screenshot line',facts?.settings?.values?.rainbowScreenshot,'Change colour as you draw. The Wand light follows the tip.',!sense||facts?.settings?.values?.circleScreenshot===false);
  fixed('swap','Swap bottom keys',facts?.settings?.values?.swapBottomKeys,'Swap the HUD and Agent Flow buttons.');
  for(const row of flags){
    const settings=facts?.settings,menu=settings?.previews?.[row.setting];
    if(!menu||!Array.isArray(menu.labels)||menu.labels.length<2)continue;
    const value=settings.values?.[menu.key];
    if(!Number.isInteger(value)||value<0||value>=menu.labels.length)continue;
    const choice=value?versionName(menu,value):'Latest';
    const latest=versionName(menu,0);
    const current=menu.labels[(value||menu.labels.length)-1];
    const allowed=live&&settings.sessionSelectable?.includes(menu.key)===true;
    const blocked=allowed?'':!available?'Waiting for fresh Receiver status.':
      !actions.connected?'Connect the Wand to try a version.':!actions.ready?'Wait for the Wand to be ready.':
      settings.unavailable?.[menu.key]||'Release the buttons to try a version.';
    const session=value?choice+' this session'+(menu.restores?'. '+latest:''):'';
    row.version={key:menu.key,labels:menu.labels,restores:menu.restores,value,choice,current,allowed,blocked,session,
      summary:value?'Previewing '+choice+' · '+current+(menu.restores?'. '+latest:''):latest+' · '+current};
    if(row.id==='notification-drag'&&menu.labels.length>=7&&!value){
      row.processingPath+=' The pointer briefly hides during the drag. It returns to where you pressed when you let go, unless you use another mouse or trackpad, switch apps or change displays.';
      row.experiment='Send a test notification. Flick it away with one press. Compare where the pointer ends up with V6.';
    }
    if(row.id==='page-ramp'&&!value){
      row.processingPath+=' A fresh flick uses normal wheel steps. Start gently or slow down to use smaller steps. Release the button to start fresh.';
      row.experiment='Flick to start. Slow down, then push again without letting go. Compare the first flick with V1.';
    }
    if(row.id==='on-pad-double'&&menu.labels.length>=3&&!value){
      row.processingPath='Press again within 300 ms of letting go. Up to 3 points can still count as a double-click. A sudden jump of 4–8 points gets up to 20 ms to settle. Keep moving to drag from the original spot. A quick release can double-click instead. The 220 ms limit still starts at the second press.';
      row.experiment='Click twice on a word. Then start dragging on the second press. Compare a small nudge with V2.';
    }
    if(row.id==='early-scroll'&&menu.labels.length>=3&&!value) {
      row.processingPath+=' On a known page with direction lock on, tilt steadily and build speed. A small tilt can start sooner than 180 ms. Direct and smooth scrolling keep their own timing.';
    }
    if(row.id==='early-scroll'&&menu.labels.length>=4) {
      if(!value){
        row.processingPath+=' With the standard wheel, the first step matches your tilt. A small tilt still moves the page straight away.';
        row.experiment='Hold the mouse button and tilt at a steady speed. Compare the first step with V3.';
      }
    }
    if(!value)continue;
    // State, history and the version menu refer to the same receiver.
    // Do not pass off Latest's prediction or delay as a legacy result.
    row.note=choice+' preview · '+current+'. '+(row.state==='on'?'':'Applies when active.');
    row.processingPath='This comparison lasts until you choose Latest, reset overrides or restart the Receiver. The On/Off switch is independent.';
    if(row.id==='notification-drag'){
      row.processingPath=value===6?'V6 uses the same short drag and leaves the pointer where you let go.':
        value<=2?'V'+value+' drags the pointer '+(value===1?'with your hand.':'in the opposite direction.'):
        'V'+value+' sends a swipe without moving the pointer. Notification Centre can ignore it.';
    }
    if(row.id==='page-ramp'&&value===1){
      row.processingPath='V1 uses small steps even on a moderate first flick. At 50 lines per second it switches to normal wheel steps.';
      row.experiment='Compare a moderate first flick with Latest. Then slow down and speed up again.';
    }
    if(row.id==='early-scroll'){
      if(value===1)row.processingPath='A strong flick can start the scroll early. Smaller movements wait for the usual hold.';
      else if(value===2)row.processingPath='A steady, smaller movement can start a scroll after 180 ms. A strong flick can start earlier.';
      else if(value===3){
        row.processingPath='A tilt that builds speed can start scrolling sooner than 180 ms. V3 can add up to 50 ms of movement to the first wheel step, which can make the page jump.';
        row.experiment='Keep your tilt steady. Compare the first step with Latest.';
      }
    }
    if(row.id==='pulse-speed'){
      row.experiment=value===4?'Move between HUD items. V4 keeps the earlier blue level and only pulses green when you start aiming or choose an item.':
        value===1?'Scroll to see blue pulse. Pointer movement alone keeps a steady light.':
        'Compare a slow movement with a quick sweep. Blue gets bright sooner than on Latest.';
    }
    if(row.id==='relative-brake'){
      const rule=value===8?'Brake first even at the end of a page. A new flick can turn once the page is barely moving or stopped.':
        value===7?'A new flick can reverse once the page slows, even if it’s still moving quickly.':
        value===6?'After slowing down, flick more firmly to reverse, especially from fine adjustments.':
        value===5?'Your first return only brakes. Ease to half the return speed or less for at least 45 ms before you flick again.':
        value===4?'A much faster return than your first stroke can reverse straight away. A steady return can move through a stop.':
        value===3?'A rising return can turn the page just before you match the speed of your first stroke.':
        value===2?'Match the first stroke to reverse quickly. A gentle return moves through a stop sooner than in V1.':
        'Match the first stroke to reverse quickly. A gentle return takes longer to move through a stop.';
      row.processingPath=choice+' · '+rule+' '+row.processingPath;
      row.experiment='Try one return at the speed of your first stroke. '+rule;
    }
    if(row.id==='flow-circling'&&value===3){
      row.processingPath='V3 takes the first clear loop, even around a tiny target. You can also sweep along a line with the HUD open during an Agent Flow recording. '+row.processingPath;
      row.experiment='Record in Agent Flow. Circle a small icon once. Compare the timing with Latest.';
    }
    if(row.id==='flow-circling'&&value===2){
      row.processingPath='V2 needs one loop with the HUD closed while the mic is recording in Agent Flow. Sweeping along a line won’t take a screenshot. '+row.processingPath;
      row.experiment='While recording, circle a word once with the HUD closed. Choose Latest to try a sweep or use the HUD.';
    }
    if(row.id==='flow-circling'&&value===1){
      row.processingPath='V1 needs about two and a half matching loops while the mic is recording in Agent Flow. '+row.processingPath;
      row.experiment='While recording, circle a word three times with the Wand. Choose Latest to try a shorter gesture.';
    }
    if(row.id==='on-pad-double'&&value===2){
      row.processingPath='V2 starts a drag as soon as you move more than 3 points. Release in under 220 ms within that distance to double-click.';
      row.experiment='Compare clicking twice on a word with a short drag on the second press.';
    }
    if(row.id==='on-pad-double'&&value===1){
      row.processingPath='V1 starts dragging on the first movement. Keep still and release in under 220 ms to double-click.';
      row.experiment='Try a small drag on the second press. On V1 even one point starts a selection.';
    }
    if(row.id==='held-shortcuts'){
      row.processingPath=(value===2?'V2 needs the side button within 80 ms when you press the mouse button first. ':
        value===1?'V1 lets you add the side button during a mouse hold. ':'V3 lets you add the side button before you start scrolling or dragging. ')+
        'Release the side button to finish, even if the mouse button is still down.';
      row.experiment='Open Current app with the left and mouse buttons. Release the left button first and compare with Latest.';
    }
    if(row.id==='upward-aim'&&value===3){
      row.processingPath='V3 follows a turn past straight up. It can leave the pointer reversed after pickup. Choose Latest to leave this trial.';
    }
    if(row.id==='upward-aim'&&value===2){
      row.processingPath='V2 remembers which way is right near the ceiling. The pointer can reverse past straight up.';
    }
    if(row.id==='upward-aim'&&value===1){
      row.processingPath='V1 follows the twist of the handle as you raise the tip. It can lose track of level on the way back down.';
    }
    if(row.id==='hud-right-click'&&value===1){
      row.processingPath='This trial replaces right-click. The Mac switches once, 250–300 ms after the last tap. Double-click an open HUD to close it. Choose Latest for right-click.';
      row.experiment='Close the HUD. Tap its button twice to go back two apps, then try three taps.';
    }
    if(row.id==='better-taps'&&value===6){
      row.processingPath="Tap twice without clicking. Each touch and the gap can last up to 300 ms. A quick knock that springs back can count on either touch. If one touch is hard to tell, the other needs to be a clear tap. A sharp up or down jolt can count. A steady sweep to the side still cancels centring. With touch jolt protection on, a fast second movement after a knock can start up to 30 points shorter. Off requires each tap to last less than 220 ms.";
      row.experiment='Try a firm double tap after a fast sweep. Compare with Latest if the pointer stays put.';
    }
    if(row.id==='better-taps'&&value===5){
      row.processingPath='V5 allows a larger knock on a touch lasting up to 170 ms. With touch jolt protection on, a matching second kick moves the pointer less. It can still miss taps after a fast sweep.';
      row.experiment='Move quickly, lift and tap twice. Compare a firm tap with Latest.';
    }
    if(row.id==='better-taps'&&value===4){
      row.processingPath='V4 checks both taps together. A jolt past 40 points cancels centring. It leaves the second movement at full size.';
      row.experiment='Tap twice and compare a firmer knock on the second touch with Latest.';
    }
    if(row.id==='better-taps'&&value===3){
      row.processingPath='V3 checks each touch separately. A quick wobble of up to eight points can count if it comes at least halfway back.';
      row.experiment='Tap lightly twice. Try the same taps on Latest if a small wobble stops the pointer centring.';
    }
    if(row.id==='better-taps'&&value===2){
      row.processingPath='V2 counts all movement on each touch, even if the pointer comes back. More than four points cancels centring.';
      row.experiment='Tap twice. Compare a small jolt that springs back with Latest.';
    }
    if(row.id==='better-taps'&&value===1){
      row.processingPath='V1 counts two short touches even if you move across the screen.';
      row.experiment='Sweep twice with a quick lift between sweeps. V1 can centre the pointer. Latest keeps it moving.';
    }

    if(row.id==='pointer-trail'&&value===24)row.processingPath='V24 keeps the earlier sparks and leaves. They follow your scroll speed and finish sooner on a slow scroll.';
    if(row.id==='pointer-trail'&&value===23)row.processingPath='V23 keeps the solid brown stem on the HUD vine. You can still choose a trail for each mode.';
    if(row.id==='pointer-trail'&&value===22)row.processingPath='V22 uses the original three trails. Electricity builds up sooner and Realivy mode controls both the moving leaves and the HUD border.';
    if(row.id==='pointer-trail'&&value===21)row.processingPath='V21 casts particle spells with changes of direction in all three modes. Circle twice in the HUD on Latest for an illustrated journey.';
    if(row.id==='pointer-trail'&&value===20)row.processingPath='V20 keeps the six earlier scenes, drag brackets and quieter blue waves. A sharp turn into a rough circle can start a spell more easily. Choose Latest for Echo Bells and Snapline Sling. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===19)row.processingPath='V19 keeps the six earlier scenes and the earlier blue waves. A second press with your thumb on the pad can start a drag without the brackets. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===18)row.processingPath='V18 keeps the glint on touch and casts on the third circle. Choose Latest to cast with a wandering stroke. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===17)row.processingPath='V17 keeps the touch response while recording. The blue glint and leaf twitch need V18 or Latest. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===16)row.processingPath='V16 keeps circles clear. Quick changes of direction cast spells. Sharp turns send out loops of fire or falling leaves. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===15)row.processingPath='V15 keeps the sparks at each turn and the small flame while you aim. Quick changes of direction cast spells. '+row.processingPath;
    if(row.id==='cinematic-spells'&&value===6)row.processingPath='V6 keeps branching lightning and the folding flame. A slow gesture can start a spell. ';
    if(row.id==='cinematic-spells'&&value===5)row.processingPath='V5 ends the spell when you drag or scroll. '+row.processingPath;
    if(row.id==='cinematic-spells'&&value===4)row.processingPath='V4 keeps the earlier spells and the safari in the HUD. '+row.processingPath;
    if(row.id==='cinematic-spells'&&value===3)row.processingPath='V3 keeps the forest and the changing worlds without the safari. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===14)row.processingPath='V14 hides the small flame during contact. Quick changes of direction cast spells. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===13)row.processingPath='V13 casts spells with circles and figure eights. '+row.processingPath;
    if(row.id==='cinematic-spells'&&value===2)row.processingPath='V2 keeps the earlier worlds after the white room. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===12)row.processingPath='V12 keeps the taller flame above the pointer and the previous lightning. '+row.processingPath;
    if(row.id==='cinematic-spells'&&value===1)row.processingPath='V1 keeps the first recording spell after the white room. '+row.processingPath;
    if(row.id==='pointer-trail'&&value===11)row.processingPath='V11 keeps the flame upright as the pointer moves. Choose Latest to see it bend in the wind. '+row.processingPath;
    if(row.id==='jolt'&&(value===2||value===3)&&row.delay){
      row.delay={...row.delay,badge:row.delay.badge.replace('200 ms','300 ms'),ms:300,
        rank:1+windows.filter(ms=>ms>300).length,contribution:row.delay.contribution.replace('200 ms','300 ms'),
        marginal:row.delay.marginal.replaceAll('200 ms','300 ms')};
    }
    if(row.id==='jolt'&&value===1&&row.delay){
      row.delay={...row.delay,badge:'Up to 200 ms between taps',ms:200,detail:'A recognised drag moves immediately. A tap holds the pointer for up to 200 ms.',
        contribution:row.state==='on'?'Up to 200 ms after release':'+0 ms now',marginal:'This hold restarts on a tap. It does not defer a click.'};
    }
    if(row.id==='filtering'&&row.delay)row.delay={...row.delay,badge:'Earlier filter · variable',ms:null,
       detail:'The original filter changes how early steps move. Its separate delay has not been measured.',contribution:'Not measured',marginal:'Depends on hand movement.'};
  }
  const gap=flags.find(row=>row.id==='sensor-step-limit');
  gap.parameter={setting:'maximumPointerStepMilliseconds',label:'Max step (ms)',value:facts?.settings?.values?.maximumPointerStepMilliseconds,minimum:1,maximum:50};
  // Stable order within each group. Switching a trial must never move its card.
  const rank=flag=>flag.large?0:flag.bad?3:flag.older?2:1;
  const freshness=flag=>{
    // Ethan wants new pins above the existing order, including opt-in diagnostics.
    // Give revised and overlooked trials their place among the new
    // cards. Keep a manual ordering of the other pins intact.
    if(flag.large){
      const since=addedAt.get(flag.id);
      if(revisedPins.has(flag.id)||['spell-stats','cinematic-spells','free-aim','ink-exit','ink-reader'].includes(flag.id))return -updatedAt.get(flag.id).time;
      if(since>=addedAt.get('landing-aim'))return -since;
      if(['held-shortcuts','live-voice','voice-notice','ink-screenshot','ink-history'].includes(flag.id))
        return -since;
      return 0;
    }
    const i=movedToMore.indexOf(flag.id);return i<0?Infinity:i;
  };
  flags.sort((a,b)=>rank(a)-rank(b)||(freshness(a)-freshness(b))||Number(b.defaultValue===true)-Number(a.defaultValue===true));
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
export const inputsForFirmware = (firmware,observedRest=null,calibration=null) => {
  const direct=physicalWiring(firmware,calibration);
  if(direct&&!direct.mouse)return [];
  if(direct)return [
    {pin:direct.mouse,group:'click',name:'Mouse button',trace:`Click ${direct.mouse}`,source:'report',active:direct.mousePressed,colour:'#78b9fa'},
    {pin:direct.touch,group:'touch',name:'Touchpad',trace:`Touch ${direct.touch}`,source:'report',active:1,colour:'#c9a7f5'},
    ...Object.values(direct.positions).filter(Boolean).map(pin=>({pin,group:'key',name:pin,trace:`Key ${pin}`,source:'report',active:0,colour:'#edc96d'})),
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
export function contactsForFirmware(firmware,observedRest=null,calibration=null) {
  if(directWiring(firmware))return {press:physicalWiring(firmware,calibration).mouse,rest:null};
  const mouse=SENSE_CONTROL_ROLES.mouse;
  if(firmware>=mouse.optionalRestFromFirmware)return {press:mouse.press,rest:null};
  return firmware>=15?{press:mouse.press,rest:observedRestContact(observedRest)??'D6'}:{press:'D6',rest:'D8'};
}
// Actual pin reports remain visible even without an assigned app command. — GPT-6.1 Sol
function reportedInput(pin,inputs){
  return {active:0,...(inputs.find(input=>input.pin===pin)??{pin,group:'unknown',name:'Unknown command'}),source:'report'};
}
// The board keeps the mouse bit logical for older Receivers. Undo only
// that encoding for raw pin displays. The other lead is sampled separately.
export function physicalLevel(pin,level,firmware,normallyOpenMouse){
  return firmware>=32&&pin===normallyOpenMouse?1-level:level;
}
// No additional GPIO reads: unsampled/reserved pins remain explicitly unknown.
export function rawGPIO(levels,firmware,fresh,positions=null,observedRest=null,calibration=null,normallyOpenMouse=null){
  const inputs=inputsForFirmware(firmware,observedRest,calibration);
  positions=positionsForFirmware(positions,firmware,calibration);
  return Array.from({length:11},(_,n)=>{
    const pin=`D${n}`,value=levels?.[pin],input=value?reportedInput(pin,inputs):inputs.find(i=>i.pin===pin&&i.source==='report');
    if(!input)return {pin,level:'Not sampled',changes:'—',meaning:'Not sampled',active:null};
    if(!fresh||!value)return {pin,level:'Unknown',changes:'—',meaning:input.name,active:null};
    const active=input.group==='unknown'?null:value.level===input.active;
    const position=Object.entries(positions??{}).find(([,entry])=>entry.pin===pin)?.[0]?.replaceAll('-',' ');
    const meaning=input.group==='unknown'?input.name:input.group==='touch'?(active?'Touched':'Not touched'):input.group==='click'?(directWiring(firmware)?`Mouse button ${active?'pressed':'released'}`:`${input.name} ${active?'closed':'open'}`):position?`${position[0].toUpperCase()+position.slice(1)} key ${active?'closed':'open'}`:`Key wire ${active?'closed':'open'} · position unverified`;
    const physical=physicalLevel(pin,value.level,firmware,normallyOpenMouse);
    return {pin,level:physical?'HIGH (1)':'LOW (0)',changes:String(value.changes),meaning,active};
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
// Numeric pin order is stable across firmware and never implies edge order.
export function reportedPins(report){
  return Object.keys(report??{}).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
}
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
  if(directWiring(firmware))return press===0||press===1?(press===directWiring(firmware).mousePressed?'Pressed':'Released'):null;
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
// The pin and electrical transition are evidence. Position and action names
// are secondary and can be absent during setup or on an unfamiliar board.
function pinLabel(input,level,firmware,positions) {
  if(input.group==='unknown')return input.name;
  const active=level===input.active;
  if(input.group==='touch')return active?'Touchpad touched':'Touchpad not touched';
  if(input.group==='click'&&!directWiring(firmware)){
    const name=({'Press/click contact':'Mouse press contact','Observed rest contact':'Mouse rest contact','Rest contact':'Firmware rest contact'})[input.name]??input.name;
    return name+(active?' closed':' opened');
  }
  const position=firmware>=15&&Object.entries(positions??{}).find(([,entry])=>entry.pin===input.pin)?.[0]?.replaceAll('-',' ');
  const name=input.group==='click'?input.name:position?position[0].toUpperCase()+position.slice(1):'Key';
  return name+(active?' pressed':' released');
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
export function liveContacts(firmware,observedRest,calibration=null){
  const inputs=inputsForFirmware(firmware,observedRest,calibration);
  const {press,rest}=contactsForFirmware(firmware,observedRest,calibration);
  const second=rest??inputs.find(i=>i.group==='click'&&i.pin!==press)?.pin??null;
  return {press,second,optional:!rest&&!!second,touch:inputs.find(i=>i.group==='touch')?.pin};
}

export class PinReports {
  constructor(firmware=14) { this.firmware=firmware;this.observedRest=null;this.keyPositions=null;this.touchSignalOnly=false;this.reset(); }
  reset({keepHistory=false}={}) { this.lastReportId=null; this.rows=[]; this.latest=null; this.received=null;this.changesAt={};if(!keepHistory)this.contactHistory=[]; }
  setObservedRest(pin){
    // Loading the contact label after the first poll isn't a reconnect.
    // Clearing raw levels here loses the first real edge. Found and fixed by GPT-6.3 Astra.
    this.observedRest=observedRestContact(pin);
  }
  setFirmware(firmware) { if(firmware!==null && firmware!==this.firmware){this.firmware=firmware;this.reset();} }
  fresh(now) { return this.received!==null && now-this.received<PIN_REPORT_STALE_MS; }
  level(pin, now) { return this.fresh(now) ? this.latest?.[pin]?.level ?? null : null; }
  // The bridge cursor orders reports. Reconstructed receive times can tie
  // or move backwards slightly between polls. Never discard a new ID for that.
  // Found and fixed by GPT-6.3 Astra.
  accept(levels, now, id=null) {
    const report=validatePinReport(levels), changes=[];
    if(id!==null){
      if(this.lastReportId!==null&&id<=this.lastReportId)return changes;
      this.lastReportId=id;
      if(this.received!==null)now=Math.max(now,this.received);
    }else if(this.received!==null&&now<=this.received)return changes;
    let previous=this.fresh(now) ? this.latest : null;
    if(previous&&Object.entries(report).some(([pin,value])=>previous[pin]&&(value.changes<previous[pin].changes||(value.level!==previous[pin].level&&value.changes===previous[pin].changes))))previous=null;
    const inputs=inputsForFirmware(this.firmware,this.observedRest,this.calibration);
    const reported=reportedPins(report);
    const positions=positionsForFirmware(this.keyPositions,this.firmware,this.calibration);
    // Ethan's Live Inputs shows when a physical contact last changed. Never
    // timestamp the first reading as a click, even after a gap or restart.
    if(!previous)this.changesAt={};
    for(const pin of Object.keys(this.changesAt))if(!report[pin])delete this.changesAt[pin];
    if (previous) for (const input of reported.map(pin=>reportedInput(pin,inputs))) {
      const a=previous[input.pin], b=report[input.pin];
      if (input.source!=='report' || !a || !b || b.changes<a.changes) continue;
      const count=b.changes-a.changes;
      if(!count)continue;
      this.changesAt[input.pin]={now,count};
      const label=input.group==='touch'&&this.touchSignalOnly?'Touch signal · source unverified':
        pinLabel(input,b.level,this.firmware,positions);
      const physical=level=>physicalLevel(input.pin,level,this.firmware,this.normallyOpenMouse);
      changes.push({pin:input.pin,from:physical(a.level),to:physical(b.level),count,
        label:input.pin===this.restMouse?'Rest contact · readings only':label});
    }
    const {press,rest}=contactsForFirmware(this.firmware,this.observedRest,this.calibration),a=previous?.[press],b=previous?.[rest],p=report[press],r=report[rest];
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
    return changes;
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
  event(text,now,source='other',pin=null) { this.addEvent({text,now,source,pin}); }
  addEvent(event) {
    this.events.unshift(event);
    this.events.sort((a,b)=>b.now-a.now);
    this.events.length=Math.min(this.events.length,120);
  }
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
      if(!flexibleWiring(firmwareNumber(p)))this.event(firmwareNumber(p)>=15?`${buttonPin(b,firmwareNumber(p))} ${p.buttons[b.key]?'pressed':'released'}`:`${b.name} ${p.buttons[b.key]?'pressed':'released'} · ${buttonPin(b,firmwareNumber(p))}`,now,'button',buttonPin(b,firmwareNumber(p)));
    }
    if (p.presses) {
      if (this.counterLast) for (const b of BUTTONS) {
        const d=(p.presses[b.key]-this.counterLast[b.key])>>>0;
        if (d && d<100000) { this.counts[b.key]+=d; if (!flexibleWiring(firmwareNumber(p))&&(d>1 || !wasFresh || !this.previous || this.previous.buttons[b.key] || !p.buttons[b.key])) this.event(`${firmwareNumber(p)>=15?buttonPin(b,firmwareNumber(p)):b.name}: ${d} press${d===1?'':'es'} reported by board`,now,'button',buttonPin(b,firmwareNumber(p))); }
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
export function mouseContactSummary(firmware,observedRest,calibration=null){
  const {press,second,optional,touch}=liveContacts(firmware,observedRest,calibration);
  if(!press)return "Set up buttons to assign D pins.";
  if(!second)return `Mouse button ${press} · No second contact sampled · Touchpad ${touch}`;
  return `Mouse press ${press} · Rest ${second}${optional?' (optional)':''} · Touchpad ${touch}`;
}
export function debugVersion(page,server,build){
  if(!page)return 'Debug preview';
  const state=server===false?'Can’t check':!server?'Checking':page===server?'Current':'Update available';
  return 'Debug'+(/^[1-9][0-9]*$/.test(build)?' ('+build+')':'')+' · '+state;
}
// One board report has one receipt time. Don't turn a merged count into
// invented intermediate presses or imply the order of different pins.
export function activityPresentation(event){
  if(!event.changes){
    const {pin,text}=event;
    const label=pin?text.replace(/^D(?:10|[0-9])[: ]+| · D(?:10|[0-9])$/g,''):text;
    return [{pin,label}];
  }
  const level=value=>value?'HIGH':'LOW';
  return event.changes.map(({pin,from,to,count,label})=>({
    pin,transition:count===1?`${level(from)} → ${level(to)}`:`${count} changes · ${level(to)}`,label
  }));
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
