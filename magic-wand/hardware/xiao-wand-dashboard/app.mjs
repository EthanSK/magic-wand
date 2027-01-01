// Render raw wand telemetry and controls; display precision never filters pointer input.
// The native receiver owns feature state and session changes; this page explains it. — GPT-6.1 Sol
import {delayBreakdown,movePin,pinnedOrder,restorePins,savePins,thumbState,posterTurn,featureHint,impactHint,switchHint,linkedState,liveContacts,debugRefresh, sensorRateView, gyroOffsetArrow, trailStatus,receiverFeatures, firmwareUpdateView} from './model.mjs';
import {versionName,resetHint,featureAge,debugVersion,mouseContactSummary,inputColour,directWiring,physicalWiring,flexibleWiring,positionsForFirmware,sensePinRole,technicalVersionLabels,versionLabels, activityPresentation, reportedPins, connectionLabels, BUTTONS, WandState, LineFramer, motionPlotLimit, MOTION_WINDOW_MS, hasSensorAxis, firmwareNumber, buttonPin, labelFirmware, inputsForFirmware, contactsForFirmware, observedRestContact, rawGPIO, physicalLevel, activityEvents, validateKeyPositions, PinReports, PIN_REPORT_STALE_MS, TIMELINE_MS, clickState, traceSegments, batteryLive, batteryHeader, batteryCard, packLine} from './model.mjs';
import {batteryPanel} from './battery-history.mjs';
import {libraryKeys} from './library.mjs';
import {installTrailPreview} from './trail-preview.mjs';
import {openSerial, openBluetooth, UART_SERVICE} from './transports.mjs';
const $=id=>document.getElementById(id), state=new WandState(), pins=new PinReports();
function setBlocked(button,blocked){
  if(button.disabled)button.disabled=false;
  if(button.ariaDisabled!==String(blocked))button.setAttribute('aria-disabled',String(blocked));
}
const blocked=button=>button.disabled||button.getAttribute('aria-disabled')==='true';
document.addEventListener('click',event=>{
  if(event.target.closest('button[aria-disabled="true"]')){event.preventDefault();event.stopImmediatePropagation();}
},true);
let owner=null, generation=0, busy=false, demoTimer=null, demoPaused=false, demoSeq=0;
const demoHeld={thumb:false,index:false,middle:false}, demoCounts={thumb:0,index:0,middle:0};
let displayedEvents=[],gpioKey='',contactKey='';
const eventNodes=new WeakMap();
// Ethan's “Magic Wand Debug View” names the tool. The firmware tells us
// which inputs to show, never what to call the page or tab.
const localMode=document.documentElement.dataset.localBridge==='1';
// The Receiver owns the setting. Wait for the first snapshot so a saved
// Off never flashes the observatory on a new page. A lost poll cannot opt in.
const still=()=>document.documentElement.dataset.wandStill==='1';
if(localMode)document.documentElement.dataset.wandStill='1';
function applyMotion(values){
  if(!localMode||!values)return;
  const paused=values.wandAnimations===false;
  if(paused===still())return;
  if(paused)document.documentElement.dataset.wandStill='1';
  else delete document.documentElement.dataset.wandStill;
  if(paused&&finishRoom)finishRoom();
  document.dispatchEvent(new Event('wand-motion-change'));
}
const updateKeys=libraryKeys($('wand-keys'),localMode);
let localCursor=-1,localSession=null,localMeta=null,inputCursor=-1,lastKnownFirmware=null;
const activityPins=new Set();
function notice(text,kind=''){if($('notice').textContent!==text)$('notice').textContent=text;$('notice').className=`notice ${kind}`;}
// Ethan wants the sky to keep moving while the CPU rests. Replacing an
// unchanged status can repaint the artwork behind it in WebKit.
// Keep checking for new readings at the same rate. — GPT-6.3 Astra
function setLabel(id,text){
  const node=$(id);
  if(node.textContent!==text)node.textContent=text;
}
// The receiver selects the transport. Only the standalone dashboard
// offers connection buttons. Decide once so idle polls leave these alone.
if(localMode){
  $('routes').hidden=false;
  $('connection-buttons').hidden=true;
  setBlocked($('usb'),true);setBlocked($('ble'),true);
  $('action-state').hidden=false;

}
function support() {
  if(localMode){
    const primary=localMeta?.usb_present||localMeta?.transport==='USB';
    setLabel('usb-role',!localMeta?'Unknown':primary?'Primary':'Waiting');
    setLabel('ble-role',!localMeta?'Unknown':primary?'Standby':'Fallback');
    setLabel('capabilities','Wand Receiver uses USB first and switches to Bluetooth when USB is unplugged.');
  }else{
    const missing=[];if(!navigator.serial)missing.push('USB');if(!navigator.bluetooth)missing.push('Bluetooth');
    setLabel('capabilities',missing.length?`${missing.join(' and ')} browser access is unavailable here. For hardware, open this page in Chrome or Edge on this Mac. Demo works here.`:'USB and Bluetooth readers are available. Each connection starts only after you choose a device.');
    setBlocked($('usb'),busy||!navigator.serial);setBlocked($('ble'),busy||!navigator.bluetooth);
  }
  setBlocked($('demo'),busy);setBlocked($('stop'),!state.connected&&!busy);
  $('pause').hidden=state.source!=='Demo'||!state.connected;
  for(const b of document.querySelectorAll('[data-hold]'))b.hidden=state.source!=='Demo'||!state.connected;
}
async function closeCurrent(){if(demoTimer!==null){clearInterval(demoTimer);demoTimer=null;}for(const b of BUTTONS)demoHeld[b.key]=false;const old=owner;owner=null;await old?.close();}
async function stop(){++generation;state.disconnect();busy=false;support();notice('Disconnected. Button states are unknown until fresh readings arrive.');await closeCurrent();}
function framerFor(ticket){return new LineFramer(p=>{if(ticket===generation)state.accept(p,performance.now());},()=>{if(ticket===generation)++state.invalid;});}
async function connect(kind){
  if(busy)return;
  if(kind==='USB'&&!navigator.serial||kind==='Bluetooth'&&!navigator.bluetooth)return;
  busy=true;support();const before=generation;
  try{
    // Ask inside the click gesture. Keep the current source until a choice is made.
    const choice=kind==='USB'?await navigator.serial.requestPort({filters:[{usbVendorId:0x2886}]}):await navigator.bluetooth.requestDevice({filters:[{namePrefix:'Magic Wand Sense'}],optionalServices:[UART_SERVICE]});
    if(before!==generation)return;
    const ticket=++generation;await closeCurrent();
    if(ticket!==generation)return;
    state.connect(kind);const frame=framerFor(ticket);let ended=false;
    const end=error=>{if(ticket!==generation||ended)return;ended=true;state.disconnect();owner=null;notice(error?`Connection ended: ${error.message}`:'Connection ended. Choose Connect to reconnect.','problem');support();};
    notice(`Opening ${kind}. Waiting for wand telemetry…`);
    const opened=kind==='USB'?await openSerial(choice,t=>frame.push(t),end):await openBluetooth(choice,t=>frame.push(t),end);
    if(ticket!==generation||ended){await opened.close();return;}
    owner=opened;notice(`${kind} connected. Waiting for the matching wand diagnostic sketch; no commands are sent to the board.`);
  }catch(error){if(before===generation||state.source===kind){notice(error.name==='NotFoundError'?'No device selected.':`Could not connect: ${error.message}`,'problem');if(!owner&&demoTimer===null)state.disconnect();}}
  finally{busy=false;support();}
}
function demoPacket(){
  if(demoPaused)return;
  const now=performance.now(),t=now/1000;
  state.accept({schema:1,sensor:'wand',seq:++demoSeq,ms:Math.floor(now)>>>0,
    buttons:{...demoHeld},presses:{...demoCounts},imu:{ax:.28*Math.sin(t*.8),ay:.22*Math.cos(t*.7),az:.98+.05*Math.sin(t),gx:18*Math.sin(t*.6),gy:12*Math.cos(t*.8),gz:9*Math.sin(t*.4)}},now);
}
async function startDemo(){const ticket=++generation;state.disconnect();await closeCurrent();if(ticket!==generation)return;state.connect('Demo');demoSeq=0;demoPaused=false;for(const b of BUTTONS)demoCounts[b.key]=0;$('pause').textContent='Pause demo data';demoPacket();demoTimer=setInterval(demoPacket,20);notice('Simulated motion. Hold a demo button or press 1, 2 or 3. No hardware is connected.','demo');support();}
function hold(key,pressed){if(state.source!=='Demo'||!state.connected||demoPaused)return;if(pressed&&!demoHeld[key])++demoCounts[key];demoHeld[key]=pressed;demoPacket();}
for(const button of document.querySelectorAll('[data-hold]')){
  button.addEventListener('pointerdown',e=>{button.setPointerCapture(e.pointerId);hold(button.dataset.hold,true);});
  for(const name of ['pointerup','pointercancel','lostpointercapture','blur'])button.addEventListener(name,()=>hold(button.dataset.hold,false));
  button.addEventListener('keydown',e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();hold(button.dataset.hold,true);}});
  button.addEventListener('keyup',e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();hold(button.dataset.hold,false);}});
}
const keys=Object.fromEntries(BUTTONS.map((b,i)=>['Digit'+(i+1),b.key]));
window.addEventListener('keydown',e=>{if(state.source==='Demo'&&state.connected&&!demoPaused&&!e.target.closest?.('input,textarea,select,[contenteditable]')&&keys[e.code]&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();hold(keys[e.code],true);}});
window.addEventListener('keyup',e=>{if(keys[e.code])hold(keys[e.code],false);});
window.addEventListener('blur',()=>{for(const b of BUTTONS)hold(b.key,false);});
$('usb').addEventListener('click',()=>connect('USB'));$('ble').addEventListener('click',()=>connect('Bluetooth'));$('demo').addEventListener('click',startDemo);$('stop').addEventListener('click',stop);
$('pause').addEventListener('click',()=>{for(const b of BUTTONS)hold(b.key,false);demoPaused=!demoPaused;$('pause').textContent=demoPaused?'Resume demo data':'Pause demo data';notice(demoPaused?'Demo paused. Inputs show Unknown after 1.5 seconds. Resume to see simulated readings.':'Demo resumed. Readings are simulated.','demo');});
// Enlarge the existing live view without creating another renderer or
// changing the relative zero. The marker holds the card's layout on return.
const detail=$('wand-detail'),scene=$('pose-scene'),enlarge=$('enlarge-wand');
const marker=document.createElement('div');
marker.className='pose-scene';
enlarge.addEventListener('click',()=>{
  marker.style.height=scene.clientHeight+'px';
  scene.replaceWith(marker);detail.append(scene);detail.showModal();
});
detail.addEventListener('close',()=>{
  marker.replaceWith(scene);enlarge.focus({preventScroll:true});
});
let showPose;
const poseCanvas=$('pose-view');
function rotateView(pose){
  $('wand').style.transform=posterTurn(pose);
  showPose?.(pose);
}
rotateView(state.pose);
if(poseCanvas && typeof IntersectionObserver!=='undefined' && typeof ResizeObserver!=='undefined'){
  import('./assembly.mjs').then(({mountPose})=>{
    showPose=mountPose(poseCanvas);showPose(state.pose);
  }).catch(()=>{}); // The fitted poster works even without WebGL.
}
$('zero').addEventListener('click',()=>{state.zero();rotateView(state.pose);state.event('View zeroed · sensor calibration unchanged',performance.now());});
$('export').addEventListener('click',()=>{if(!state.frames.length)return;const text=state.frames.map(p=>JSON.stringify(p)).join('\n')+'\n',url=URL.createObjectURL(new Blob([text],{type:'application/x-ndjson'}));const a=document.createElement('a');a.href=url;a.download=`Magic_Wand_Sense_${state.source}_${new Date().toISOString().replace(/[:.]/g,'-')}.jsonl`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
// Skip the offscreen diagnostics canvases while the sky is visible.
// Packet history still advances. Paint the latest window on the next tick.
const outside=new WeakSet();
if(typeof IntersectionObserver!=='undefined'){
  const plots=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)outside.delete(target);
      else outside.add(target);
    }
  },{rootMargin:'180px'});
  for(const id of ['gyro-chart','accel-chart','r58-timeline'])plots.observe($(id));
}
// Draw in CSS pixels so reading a scale on a narrow view doesn't require zoom.
function plot(id,keys,now,fresh){
  const canvas=$(id);
  if(outside.has(canvas))return;
  const {width:w,height:h}=canvas.getBoundingClientRect();
  if(!w||!h)return;
  const scale=window.devicePixelRatio||1;
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  }
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);
  const rows=state.history.filter(p=>hasSensorAxis(p,keys[0])&&now-p.now<=MOTION_WINDOW_MS);
  const max=motionPlotLimit(rows,keys);
  const left=43,right=w-6,top=13,bottom=h-24;
  c.font='11px ui-monospace,monospace';c.fillStyle='#9ba9bf';c.lineWidth=1;
  for(const n of [-1,-.5,0,.5,1]){
    const y=top+(bottom-top)*(1-n)/2;
    c.strokeStyle=n===0?'#47526b':'#2a3141';
    c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();
    c.textAlign='right';
    if(Number.isInteger(n))c.fillText((max*n).toFixed(max<10?1:0),left-7,y+4);
  }
  for(const step of [0,.5,1]){
    const x=right-step*(right-left);
    c.textAlign=step===0?'right':step===1?'left':'center';
    c.fillText(step===0?'now':`−${step*MOTION_WINDOW_MS/1000} s`,x,h-4);
  }
  ['#ef9296','#9bd7b8','#8bbdf1'].forEach((colour,i)=>{
    c.strokeStyle=colour;c.lineWidth=1.8;c.beginPath();let previous=null;
    for(const row of rows){
      const x=right-(now-row.now)/MOTION_WINDOW_MS*(right-left);
      const y=(top+bottom)/2-row.imu[keys[i]]/max*(bottom-top)/2;
      if(previous===null||row.now-previous>300)c.moveTo(x,y);
      else c.lineTo(x,y);
      previous=row.now;
    }
    c.stroke();
  });
  if(!fresh||!rows.length){
    c.fillStyle='#cad6dc';c.font='13px system-ui';c.textAlign='center';
    c.fillText(state.latest?'No recent readings':'Waiting for motion readings',(left+right)/2,h/2-17,right-left);
  }
}
// R58 key holder view (firmware 14). Each input is on, off or unknown (null):
// pin reports go unknown after PIN_REPORT_STALE_MS, wire channels after 1.5 s.
// Unknown is never shown as released or open.
const R58_TEXT={click:['Closed','Open'],touch:['Touched','Not touched'],key:['Pressed','Released']};
const WIRING_THREE='Wiring, left to right: 1 \u2192 D10 (10), 2 \u2192 D8 (8), 3 \u2192 D9 (9). Each switch\u2019s other contact \u2192 GND. No 3V3 connection.';
const WIRING_R58='R58 wiring: keys D0, D1, D9, D10 and press contact D6 \u2192 GND. Resting contact D8 is closed at rest. Touch output \u2192 D4; sensor powered from 3V3.';
let renderedProfile=null,keyPositions=null,keyAssemblyNote='',hasCurrentKeyMap=false,observedRestPin=null,touchSignalOnly=false;
// A request interrupted by an update must not strand a poll chain. Only
// repeat idempotent reads. Commands always need their own receipt.
function readDebug(url){
  return fetch(url,{cache:'no-store',signal:AbortSignal.timeout(3500)});
}
async function loadKeyPositions(){
  try{const response=await readDebug('./replacement-keys.json');if(response.ok){const record=await response.json();keyPositions=validateKeyPositions(record);keyAssemblyNote=typeof record.assemblyNote==='string'?record.assemblyNote:'';hasCurrentKeyMap=record.hasCurrentKeyMap!==false;observedRestPin=observedRestContact(record.observedOP1?.rest);pins.setObservedRest(observedRestPin);touchSignalOnly=record.touchPower?.status==='user-reported-detached';pins.touchSignalOnly=touchSignalOnly;pins.keyPositions=hasCurrentKeyMap?keyPositions:null;}}catch{keyPositions=null;}
  if(localMode && !keyPositions)setTimeout(loadKeyPositions,3000);
}
loadKeyPositions();
function inputRow(input,withCount=false){
  const row=document.createElement('div');row.className='r58-row';row.dataset.input=input.pin;
  const led=document.createElement('span');led.className='led';
  const label=document.createElement('span');label.textContent=input.group==='touch'&&touchSignalOnly?`Touch signal · ${input.pin}`:input.name===input.pin?input.pin:`${input.name} · ${input.pin}`;
  if(input.fitted===false){const small=document.createElement('small');small.textContent='Not fitted';label.append(small);}
  const value=document.createElement('b');value.dataset.state='';value.textContent='Unknown';
  row.append(led,label,value);
  if(withCount){const count=document.createElement('small');count.dataset.reportCount='';row.append(count);}
  if(directWiring(pins.firmware)){
    if(input.group==='touch')controlHint(row,'Shows when the DFRobot pad feels your thumb. The black strip just above it reads Not touched even when you press it.',true);
    if(input.group==='click')controlHint(row,'Shows when you push the touch board down. The pad and the black strip press the same mouse button.',true);
  }
  return row;
}
// Move the original nodes: their IDs, event listeners and state remain intact.
function placeInputPanels(firmware){
  const replacement=firmware>=15,feed=$('button-activity-feed'),raw=$('raw-gpio');
  const feedTarget=replacement?$('keys-live'):$('activity-panel'),rawTarget=replacement?$('activity-panel'):$('keys-live');
  if(feed.parentElement!==feedTarget)feedTarget.append(feed);
  if(raw.parentElement!==rawTarget)rawTarget.append(raw);
  raw.hidden=!replacement;
  const keyTarget=replacement?$('unmapped-key-slot'):$('keys-live'),keyRows=$('key-inputs');
  if(keyRows.parentElement!==keyTarget)keyTarget.append(keyRows);
  keyRows.hidden=replacement&&hasCurrentKeyMap;
  $('unmapped-key-heading').hidden=!replacement||hasCurrentKeyMap;
}
function activePositions(){
  if(!localMode)return null;
  if(flexibleWiring(actions?.versions?.firmware))return actions?.buttonCheck?.active&&actions.buttonCheck.setup?null:actions?.features?.wiring;
  return actions?.features?.keyPositions;
}
function configureInputs(firmware){
  const wiring=physicalWiring(firmware,activePositions());
  const positions=positionsForFirmware(keyPositions,firmware,activePositions());
  const replacement=firmware>=15,profile=replacement?15:14;
  const profileKey=JSON.stringify([positions,wiring,firmware,observedRestPin,touchSignalOnly,hasCurrentKeyMap]);
  if(renderedProfile===profileKey)return;
  renderedProfile=profileKey;
  if(replacement){
    const pair=wiring&&positions&&Object.values(positions).filter(p=>p.fitted).length===2;
    setLabel('pin-summary',flexibleWiring(firmware)?'XIAO nRF52840 Sense · D0 to D10':pair?'XIAO nRF52840 Sense · two keys, mouse button and touchpad':'XIAO nRF52840 Sense · four keys, mouse button and touchpad');
  }
  const touchPin=inputsForFirmware(firmware,observedRestPin,activePositions()).find(i=>i.group==='touch')?.pin??'Unassigned';
  $('touch-heading').textContent=`Touchpad · ${touchPin}`;
  $('common-wire').textContent=wiring?'GND · Keys LOW, mouse button HIGH':'GND · active LOW';
  $('raw-note').textContent=(wiring?'The side keys read LOW when pressed. The mouse button reads HIGH when pressed.':'LOW closes a switch contact.')+' The touchpad reads HIGH when touched. Unknown means readings are missing or stale. This firmware skips pins marked Not sampled.';
  $('r58').dataset.profile=String(profile);
  const overview=$('live-overview');overview.classList.toggle('replacement',replacement);
  overview.insertBefore($('r58'),overview.querySelector('.motion-head'));
  $('r58').setAttribute('aria-labelledby','input-heading');
  $('input-heading').textContent=replacement?'Live inputs':'R58 key holder';
  $('input-note').textContent=`Firmware ${firmware} · Times show when the Mac received each report. An input may have changed earlier.`;
  $('key-layout').hidden=!replacement;
  $('key-heading').hidden=replacement&&!positions;
  $('holder-controls').parentElement.hidden=!positions;
  $('key-heading').textContent=replacement?(hasCurrentKeyMap||Object.values(keyPositions??{}).some(entry=>entry.hasCurrentAssignment)?'Physical key map':'Last verified key map'):'Keys';
  $('keys-live').classList.toggle('unmapped',replacement);
  $('raw-gpio').hidden=!replacement; $('key-inputs').hidden=replacement&&hasCurrentKeyMap;
  for(const group of ['click','touch','key']){
    const container=$(group+'-inputs');container.replaceChildren();
    for(const input of inputsForFirmware(firmware,observedRestPin,activePositions()).filter(i=>i.group===group))container.append(inputRow(input));
  }
  const descriptions={'isolated-test':'Isolated test',elimination:'By elimination','user-identified':'User identified','no-change':'No recorded change'};
  $('key-evidence').replaceChildren();
  if(replacement)for(const [position,entry] of Object.entries(positions??{})){
    const row=document.createElement('div'),name=document.createElement('dt'),info=document.createElement('dd');
    name.textContent=document.querySelector(`[data-position="${position}"] span`).textContent;
    info.textContent=[entry.pin,entry.fitted?'Fitted':wiring?'Off':'Not fitted',entry.fitted?descriptions[entry.evidence]??'Pin unverified':null].filter(Boolean).join(' · ');
    row.append(name,info);$('key-evidence').append(row);
  }
  $('activity-contacts').hidden=false;
  const centre=$('holder-controls'),layout=liveContacts(firmware,observedRestPin,activePositions());
  const inputs=inputsForFirmware(firmware,observedRestPin,activePositions());
  if(activeHint&&centre.contains(activeHint))hideFeatureHint();
  centre.replaceChildren();
  if(wiring&&!touchSignalOnly){
    const row=document.createElement('div'),title=document.createElement('span'),value=document.createElement('b');
    row.className='r58-row logical';title.textContent='Your thumb';value.id='thumb-state';value.textContent='Unknown';
    row.append(title,value);centre.append(row);
    controlHint(row,'Shows what you’re pressing and its usual Wand colour. On the hinged DFRobot, press the black strip above the pad to click without touch. Scrolling, recording or the HUD can change the light.',true);
  }
  for(const pin of [layout.press,layout.second,layout.touch]){
    const input=inputs.find(i=>i.pin===pin);
    if(!input){
      if(wiring&&!pin)continue;
      const missing=document.createElement('div');missing.className='r58-row missing';
      missing.textContent='Second mouse contact · Not sampled';
      centre.append(missing);continue;
    }
    const name=pin===layout.touch?'DFRobot touch':pin===layout.press?
      (wiring?'Mouse button':'Mouse press contact'):layout.optional?'Mouse rest · Optional':'Mouse rest contact';
    centre.append(inputRow({...input,name},true));
  }
  const logical=document.createElement('div');
  logical.className='r58-row logical';
  const label=document.createElement('span');label.textContent=wiring&&!layout.press?'Mouse button unassigned':wiring?'Click from '+layout.press:'Reported mouse button';
  const value=document.createElement('b');value.id='live-mouse-state';
  logical.append(label,value);centre.append(logical);
  if(wiring)controlHint(logical,'The click comes from the mouse switch. Touching the pad alone moves the pointer without clicking.',true);
  const note=document.createElement('p');note.className='note';
  note.textContent=wiring?'The switch and the reported click use the same signal. GND is the return wire.':
    layout.optional?'Only the press signal controls the click. A steady HIGH doesn’t prove a rest wire is fitted.':
    'The two switch contacts can change in the same report.';
  centre.append(note);
  const contacts=contactsForFirmware(firmware,observedRestPin,activePositions());
  $('contact-note').hidden=contacts.rest===null;
  $('contact-history').parentElement.querySelector('.note').hidden=contacts.rest===null;
  $('contact-note').textContent=firmware>=17&&observedRestPin!==null?`Observed sequence: ${observedRestPin} leaves rest, then D0 confirms press. D0 opens before ${observedRestPin} returns, or both arrive in one report.`:replacement&&observedRestPin!==null?`Observed after rewire: ${observedRestPin} leaves rest, then D0 confirms press; D0 opens before ${observedRestPin} returns. Firmware 15 still expects D6 as rest; D6 is shown separately. This display does not remap firmware.`:replacement?'Downstroke: D6 leaves rest → both open → D0 confirms press. Return: D0 opens → both open → D6 returns to rest.':'Downstroke: D8 leaves rest → both open → D6 confirms press. Return reverses this sequence.';
  $('aim-state').textContent=wiring?'The switch opens on press. The click comparison uses this one signal.':'See Mouse click accuracy in Feature Flags to compare taps.';
}
function r58Active(input,now){
  if(input.source==='wire')return state.fresh(now)?state.latest.buttons[input.key]:null;
  if(localMode&&!state.fresh(now))return null;
  const level=pins.level(input.pin,now);return level===null?null:level===input.active;
}
function drawTimeline(now){
  // Size the canvas to its displayed size so labels aren't stretched.
  const canvas=$('r58-timeline');
  if(outside.has(canvas))return;
  const box=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
  if(!box.width||!box.height)return;
  const W=Math.round(box.width*dpr),H=Math.round(box.height*dpr);if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  const c=canvas.getContext('2d'),w=box.width,h=box.height;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  const inputs=inputsForFirmware(pins.firmware,observedRestPin,activePositions());
  if(!inputs.length){
    // Before setup only electrical levels are known. High is a voltage, not a press.
    for(const pin of reportedPins(pins.latest))inputs.push({pin,trace:pin+' HIGH',source:'report',active:1,colour:'#9baeb9'});
    if(!inputs.length)return;
  }
  const left=86,right=w-8,top=6,bottom=h-22,rowH=(bottom-top)/inputs.length,x=t=>right-(now-t)/TIMELINE_MS*(right-left);
  c.font='12px system-ui';c.textBaseline='middle';c.lineWidth=1;
  for(let s=0;s<=TIMELINE_MS/1000;s++){const gx=right-s*1000/TIMELINE_MS*(right-left);c.strokeStyle=s%5?'#1f2a31':'#2e3c45';c.beginPath();c.moveTo(gx,top);c.lineTo(gx,bottom);c.stroke();if(s%5===0){c.fillStyle='#9baeb9';c.textAlign=s?(s===10?'left':'center'):'right';c.fillText(s?`\u2212${s} s`:'now',gx,h-10);}}
  inputs.forEach((input,i)=>{
    const pin=input.pin,y0=top+i*rowH,hi=y0+5,lo=y0+rowH-5,mid=(hi+lo)/2;
    c.textAlign='left';c.fillStyle='#cad6dc';c.fillText(input.group==='touch'&&touchSignalOnly?`Signal ${input.pin}`:input.trace,4,mid);
    // A dashed line marks unknown time; known levels are drawn over it.
    c.setLineDash([3,4]);c.strokeStyle='#3a4852';c.beginPath();c.moveTo(left,mid);c.lineTo(right,mid);c.stroke();c.setLineDash([]);
    const segments=input.source==='wire'?traceSegments(state.buttonTrace,r=>r.buttons[input.key],now,1500):traceSegments(pins.rows,r=>r.report[pin]?r.report[pin].level===input.active:null,now,PIN_REPORT_STALE_MS);
    c.strokeStyle=input.colour;c.fillStyle=input.colour;c.lineWidth=2;c.beginPath();let previous=null;
    for(const s of segments){
      const x0=x(s.start),x1=x(s.end),y=s.active?hi:lo;c.clearRect(x0,mid-2,x1-x0,4);
      if(s.active){c.globalAlpha=.2;c.fillRect(x0,hi,x1-x0,lo-hi);c.globalAlpha=1;}
      if(previous&&previous.end===s.start)c.lineTo(x0,y);else c.moveTo(x0,y);c.lineTo(x1,y);previous=s;
    }
    c.stroke();
  });
}
const reportClock=new Intl.DateTimeFormat([],{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3});
const reportTime=now=>reportClock.format(performance.timeOrigin+now);
function renderR58(now,firmware){
  // Firmware 13 and the three-switch layout keep their original page.
  const show=firmware!==null&&firmware>=14;$('r58').hidden=!show;placeInputPanels(firmware);
  const mouse=contactsForFirmware(firmware,observedRestPin,activePositions());
  $('wiring-note').textContent=flexibleWiring(firmware)&&!mouse.press?'Set up buttons to assign D pins.':mouse.rest===null?`Mouse button ${mouse.press} / GND · Touchpad ${physicalWiring(firmware,activePositions())?.touch??'D4'}`:firmware>=17&&observedRestPin!==null?`Mouse press D0 / rest ${observedRestPin}; Touchpad D4. ${hasCurrentKeyMap?'The physical key positions above match the labelled test.':'Current physical key positions are unverified.'} Holder fit and joint security are separate checks.`:firmware>=15&&observedRestPin!==null?`Observed Mouse press D0 / rest ${observedRestPin}; firmware 15 expects rest D6. Current key assignments and touch-power repair remain unverified. The earlier key positions are retained above as history.`:firmware>=15?'Replacement loom: Mouse rest D6, press D0; Touchpad D4; keys D7, D8, D9, D10. Physical key positions are shown above. Key returns and switch common use GND; individual ground joints still need verification.':show?WIRING_R58:WIRING_THREE;
  // Keep hardware status available even before the first firmware packet.
  $('input-details').hidden=!localMode&&!show;
  if($('input-details').dataset.profile!==String(show)){
    $('input-details').dataset.profile=String(show);
    for(const child of $('input-details').children){
      if(child.matches('summary,#hardware-status,#pin-summary,#key-fit-note'))continue;
      child.hidden=!show;
    }
  }
  if(!show){$('key-fit-note').hidden=true;$('activity-contacts').hidden=true;return;}
  configureInputs(firmware);
  const positions=positionsForFirmware(keyPositions,firmware,activePositions());
  const fresh=pins.fresh(now)&&(!localMode||state.fresh(now));
  const monitored=fresh?reportedPins(pins.latest):[];
  const rest=actions?.features?.restMouse;
  const detail=rest?(monitored.includes(rest)?rest+' is for readings only.':rest+' · not sampled'):'';
  setLabel('activity-contacts',[monitored.length?'Raw D pins · '+monitored.join(' · '):mouseContactSummary(firmware,observedRestPin,activePositions()),detail].filter(Boolean).join('. '));
  setLabel('r58-freshness',fresh?`${Math.round((now-pins.received)/1000)} s since last pin report`:localMode&&!state.fresh(now)?'No live connection':pins.latest?'No pin report for over 12 seconds':firmware===14?'Waiting for firmware 14 pin reports':`Waiting for firmware ${firmware} pin reports`);
  $('r58-freshness').classList.toggle('problem',!fresh&&pins.latest!==null);
  for(const input of inputsForFirmware(firmware,observedRestPin,activePositions())){
    const on=r58Active(input,now);
    for(const row of document.querySelectorAll(`.r58-row[data-input="${input.pin}"]`)){
    const identity=input.group==='key'?Object.keys(positions??{}).find(k=>positions[k].pin===input.pin):input.group==='click'?(pins.level(physicalWiring(firmware,activePositions())?.touch,now)===1?'touchAndPress':'press'):'touch';
    row.style.setProperty('--input-colour',directWiring(firmware)&&inputColour(identity)||input.colour);row.classList.toggle('on',on===true);row.classList.toggle('unknown',on===null);
    const reading=pins.latest?.[input.pin];
    const count=row.querySelector('[data-report-count]');
    if(count){
      const edge=pins.changesAt[input.pin];
      const raw=reading&&physicalLevel(input.pin,reading.level,firmware,pins.normallyOpenMouse);
      const key=on===null||!reading?(fresh?'Not reported':'No current reading'):[raw,reading.changes,edge?.now].join('/');
      if(count.dataset.reportCount!==key){
        count.dataset.reportCount=key;
        const connection=input.group==='click'?(raw?' · open':' · closed'):'';
        const when=edge?` · ${edge.count>1?'grouped ':''}${reportTime(edge.now)}`:'';
        count.textContent=on===null||!reading?key:`${raw?'HIGH':'LOW'}${connection} · ${reading.changes} changes${when}`;
      }
    }
    row.querySelector('[data-state]').textContent=on===null?'Unknown':input.group==='touch'&&touchSignalOnly?`${on?'HIGH':'LOW'} · source unverified`:(firmware>=15&&input.group==='key'?(on?'Closed':'Open'):directWiring(firmware)&&input.group==='click'?(on?'Pressed':'Released'):R58_TEXT[input.group][on?0:1])+(firmware>=15&&input.group==='key'?` · ${reading.level?'HIGH':'LOW'} · ${reading.changes} changes`:'');
    const fitted=row.querySelector('[data-fitted]');if(fitted)fitted.textContent=input.fitted===false?'Not fitted':'';
    }
  }
  if(firmware>=15){
    $('key-fit-note').textContent=directWiring(firmware)?'':keyAssemblyNote;$('key-fit-note').hidden=!!directWiring(firmware)||!keyAssemblyNote;
    for(const [position,entry] of Object.entries(positions??{})){
      const hasCurrentAssignment=hasCurrentKeyMap||entry.hasCurrentAssignment===true;
      const hasFirmware=firmware>=(entry.minimumFirmware??15);
      const tile=document.querySelector(`[data-position="${position}"]`),level=entry.pin&&fresh&&hasCurrentAssignment&&hasFirmware&&entry.connection!=='disconnected'?pins.level(entry.pin,now):null;
      // Keep the measured pin, physical position and current command together.
      // Historical wiring must never light a key as if it were verified today.
      const standardPin=directWiring(firmware)?.positions[position]??entry.pin;
      const role=entry.pin&&sensePinRole(standardPin,firmware,actions?.features?.settings?.values?.swapBottomKeys===true);
      const command=role==='appHUD'?'Current app HUD':role==='hud'?'HUD':role==='speech'?'Agent Flow':role==='circleScreenshot'&&actions?.features?.settings?.values?.circleScreenshot===true?'Draw to screenshot':'No app command';
      const assignment=!hasCurrentAssignment?'Last verified':!entry.fitted?(directWiring(firmware)?'Off · Set up buttons to add':'Not fitted'):entry.pin?command:'Pin unverified';
      tile.querySelector('small').textContent=[entry.pin,assignment].filter(Boolean).join(' · ');
      tile.querySelector('[data-key-level]').textContent=entry.pin?(entry.connection==='disconnected'?'Detached · repair pending':hasCurrentAssignment&&!hasFirmware?`Needs firmware ${entry.minimumFirmware}`:!hasCurrentAssignment?'Unverified after rewire':level===null?'Unknown':level===0?'LOW · closed':'HIGH · open'):'';
      if(directWiring(firmware))tile.style.setProperty('--input-colour',inputColour(position));
      else tile.style.removeProperty('--input-colour');
      tile.classList.toggle('on',level===0);
      tile.classList.toggle('unfitted',!entry.fitted);
    }
    const readings=rawGPIO(pins.latest,firmware,fresh,hasCurrentKeyMap?keyPositions:null,observedRestPin,activePositions(),actions?.features?.normallyOpenMouse);
    const signature=JSON.stringify(readings);
    if(signature!==gpioKey){
      gpioKey=signature;
      const table=$('raw-gpio-rows');
      table.replaceChildren(...readings.map(reading=>{
        const row=document.createElement('tr');row.classList.toggle('active',reading.active===true);
        for(const text of [reading.pin,reading.level,reading.changes,reading.meaning]){
          const cell=document.createElement('td');cell.textContent=text;row.append(cell);
        }
        return row;
      }));
    }
  }
  const contacts=mouse,click=fresh?clickState(pins.level(contacts.press,now),pins.level(contacts.rest,now),firmware):null;$('click-state').textContent=click??'Unknown';$('click-state').classList.toggle('unknown',click===null);
  const logical=state.fresh(now)?(state.latest.buttons.thumb?'Pressed':'Released'):'Unknown';
  const wiring=physicalWiring(firmware,activePositions());
  if(wiring&&document.getElementById('thumb-state')){
    const on=pin=>fresh&&[0,1].includes(pins.level(pin,now))?pins.level(pin,now)===1:null;
    setLabel('thumb-state',thumbState(on(wiring.touch),on(contacts.press),actions?.features?.settings?.values?.touchLight));
  }
  setLabel('logical-mouse-state',logical);setLabel('live-mouse-state',logical);
  const signature=JSON.stringify([contacts,pins.contactHistory]);
  if(signature!==contactKey){
    contactKey=signature;
    const reports=pins.contactHistory.map(event=>`${reportTime(event.now)} · ${event.state} · ${event.restPin===null?'':`${event.restPin??contacts.rest} ${event.rest?'open':'closed'} / `}${event.pressPin??contacts.press} ${physicalLevel(event.pressPin??contacts.press,event.press,firmware,pins.normallyOpenMouse)?'open':'closed'}${event.baseline?' · baseline':event.merged?' · coalesced: edge order and gap unknown':''}`);
    if(!reports.length)reports.push(contacts.rest===null?'No current reading':'Waiting for both contact readings');
    $('contact-history').replaceChildren(...reports.map(text=>{
      const li=document.createElement('li');li.textContent=text;return li;
    }));
  }
  drawTimeline(now);
}
let renderedHardwareKey=null;
function renderHardware(update){
  $('hardware-status').hidden=!localMode;
  if(!localMode)return;
  const labels=connectionLabels(localMeta?.hardware,localMeta?.status,localMeta?.transport);
  if(update&&!update.failed){labels.readings=update.label;labels.firmware=update.detail;labels.bluetooth=update.label;}
  const key=JSON.stringify([labels,(localMeta?.hardware?.history??[]).slice(0,12).map(entry=>[entry.state,Math.floor(entry.age_ms/1000)])]);
  if(key===renderedHardwareKey)return;renderedHardwareKey=key;
  for(const key of ['usb','bluetooth','firmware','readings'])$('hardware-'+key).textContent=labels[key];
  const history=$('hardware-history');history.replaceChildren();
  for(const entry of (localMeta?.hardware?.history??[]).slice(0,12)){
    const label=connectionLabels({state:entry.state,age_ms:0},null,null),row=document.createElement('li');
    row.textContent=`USB: ${label.usb} · Bluetooth: ${label.bluetooth} · ${label.firmware} · ${Math.floor(entry.age_ms/1000)} s ago`;
    history.append(row);
  }
  if(!history.children.length){const row=document.createElement('li');row.textContent='Waiting for receiver hardware status';history.append(row);}
}
let actions=null,actionsReceived=-Infinity,actionsBusy=false,actionsProblem='',actionsProblemUntil=0,r58Profile=null,renderedFeatures=null;
let featureBusy=false,featureUnknown=false;
// Debug only saves the named visual choices. Trial and restore apply to
// one mode at a time. Wait for the native receipt before reporting it. — GPT-6.3 Astra
function savedControl(setting){
  if(setting==='wandAnimations')return '/api/power-mode';
  if(setting==='hudBackgrounds')return '/api/hud-backgrounds';
  return null;
}
async function toggleFeature(flag){
  if(featureBusy||featureUnknown||!flag.canToggle)return;
  featureBusy=true;++actionsEpoch;renderedFeatures=null;renderActions();renderFeatures(performance.now());
  $('feature-result').textContent=`Changing ${flag.label.toLowerCase()}…`;
  try{
    const saved=savedControl(flag.setting);
    const url=flag.trailLook?'/api/trail-look':saved??'/api/features';
    const request=flag.trailLook??(saved?{enabled:!flag.selected}:flag.reset?{resetSession:true}:flag.parameterSetting?{setting:flag.parameterSetting,value:flag.parameterValue}:{setting:flag.setting,enabled:flag.inverted?flag.selected===true:flag.selected!==true});
    const response=await fetch(url,{method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
    const result=await response.json();
    if(result.confirmed!==true){
      featureUnknown=result.outcome==='unknown';
      const id=featureUnknown&&/^[0-9a-f]{32}$/.test(result.id??'')?` Request ${result.id}.`:'';
      throw Error((result.reason??'The receiver could not confirm this change.')+id);
    }
    ++actionsEpoch;actions=result.state;actionsReceived=performance.now();
    if(flag.trailLook){
      $('feature-result').textContent=result.error??flag.confirmation;
      return {message:$('feature-result').textContent,problem:!!result.error};
    }
    $('feature-result').textContent=result.error??(saved?flag.name+' saved in Settings.':flag.reset?'Session overrides cleared. Saved settings restored.':flag.parameterSetting==='sensorRate'?`${flag.label} selected for this session. Check the sensor rate for confirmation.`:flag.parameterSetting?`${flag.label} set for this receiver session.`:`${flag.label} ${flag.selected===true?'off':'on'} for this receiver session.`);
  }catch(error){
    $('feature-result').textContent=error.message??'Could not confirm the change.';
    if(flag.trailLook)return {message:$('feature-result').textContent,problem:true};
  }
  finally{featureBusy=false;renderedFeatures=null;renderActions();renderFeatures(performance.now());}
}
$('feature-reset').addEventListener('click',()=>toggleFeature({reset:true,canToggle:actions?.available===true,label:'Session overrides'}));
// Keep the same keyboard targets while the receiver publishes new totals.
function renderSensorRate(view,busy){
  const group=$('sensor-choices'),panel=$('sensor-trial');
  panel.hidden=!view.visible;
  if(!view.visible)return;
  const write=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  write($('sensor-current'),view.current);
  write($('sensor-note'),view.note);
  const keys=view.rows.map(row=>row.hz).join(',');
  if(group.dataset.rates!==keys){
    group.dataset.rates=keys;
    group.replaceChildren(...view.rows.map(({hz})=>{
      const entry=document.createElement('div'),choice=document.createElement('button'),detail=document.createElement('span');
      choice.type='button';choice.textContent=hz+' Hz';
      choice.addEventListener('click',()=>toggleFeature({canToggle:!blocked(choice),label:hz+' Hz',parameterSetting:'sensorRate',parameterValue:hz}));
      controlHint(choice,'Try '+hz+' motion readings per second for this session. The screen refresh rate stays the same.');
      entry.append(choice,detail);return entry;
    }));
  }
  view.rows.forEach((row,i)=>{
    const [button,detail]=group.children[i].children;
    button.setAttribute('aria-pressed',String(row.selected));setBlocked(button,busy||!view.editable);
    write(detail,row.detail);
  });
}
// Keep card nodes and their geometry across telemetry updates. Replacing the
// whole list removed the browser's scroll anchor and the focused control.
const featureNodes=new Map();
// One help surface for all flag sizes. Native title bubbles were too
// small in the screen share. Keep the switch and its hit area clear. — GPT-6.3 Astra
const flagTip=document.createElement('aside');
flagTip.className='feature-tooltip';flagTip.id='debug-tip';
flagTip.setAttribute('role','tooltip');
flagTip.hidden=true;
const tipBody=document.createElement('div');
tipBody.className='help-body';flagTip.append(tipBody);
document.body.append(flagTip);
let hideTimer;
function keepHint(){clearTimeout(hideTimer);}
function leaveHint(anchor){
  keepHint();
  // Leave enough time to cross the short gap from the control to the bubble.
  hideTimer=setTimeout(()=>{if(activeHint===anchor&&!pinnedHint&&!flagTip.matches(':hover'))hideFeatureHint();},180);
}
flagTip.addEventListener('pointerenter',keepHint);
// Clicking inside any help bubble pins it, even for a normal button.
// A click on the control itself still performs its usual action.
flagTip.addEventListener('click',()=>{
  if(!activeHint||pinnedHint)return;
  keepHint();pinnedHint=activeHint;activeHint.dataset.pinned='true';
  flagTip.classList.add('pinned');
});
flagTip.addEventListener('pointerleave',()=>leaveHint(activeHint));
// Information can stay open for reading. An ordinary button always
// performs its own action on the first click. — GPT-6.3 Astra
let activeHint=null,pinnedHint=null,hintContent=null,described=null;
function describe(anchor){
  if(described===anchor)return;
  if(described)described.removeAttribute('aria-describedby');
  described=anchor;
  if(anchor)anchor.setAttribute('aria-describedby',flagTip.id);
}
// This preference is local to the viewer, like pinned order. Only a hover
// waits. Keyboard help, clicks and all device input remain immediate.
const waitPicker=$('help-wait'),waitKey='magic-wand.help-wait.v1';
let hovering=null,hoverTimer;
function cancelHover(target){
  if(target&&hovering!==target)return;
  clearTimeout(hoverTimer);hovering=null;
}
function applyWait(value){
  cancelHover();
  waitPicker.value=[...waitPicker.options].some(o=>o.value===value)?value:'300';
}
try{applyWait(localStorage.getItem(waitKey))}catch{}
waitPicker.addEventListener('change',()=>{
  cancelHover();hideFeatureHint();
  try{localStorage.setItem(waitKey,waitPicker.value)}catch{}
});
window.addEventListener('storage',event=>{if(event.key===waitKey)applyWait(event.newValue)});
function hoverHelp(target,show){
  if(hovering===target||document.hidden||pinnedHint&&target!==pinnedHint)return;
  cancelHover();
  hovering=target;
  const finish=()=>{
    hovering=null;
    if(!document.hidden&&target.isConnected&&target.matches(':hover'))show();
  };
  if(waitPicker.value==='0')finish();
  else hoverTimer=setTimeout(finish,Number(waitPicker.value));
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelHover()});
window.addEventListener('blur',()=>cancelHover());
function hideFeatureHint(){
  keepHint();
  if(pinnedHint)pinnedHint.removeAttribute('data-pinned');
  describe(null);flagTip.hidden=true;
  activeHint=pinnedHint=hintContent=null;
  flagTip.classList.remove('pinned');
}
document.addEventListener('close',e=>{
  if(activeHint&&e.target.contains(activeHint))hideFeatureHint();
},true);
function placeHint(){
  if(!activeHint)return;
  const b=activeHint.getBoundingClientRect();
  if(!b.width||!b.height)return hideFeatureHint();
  const top=Math.min(52,innerHeight/5);
  const above=b.top-top-8,below=innerHeight-b.bottom-18;
  const space=Math.max(above,below);
  tipBody.style.maxHeight=Math.min(innerHeight-top-14,Math.max(82,space-6))+'px';
  const height=flagTip.offsetHeight;
  const left=b.left+(b.width-flagTip.offsetWidth)/2;
  const down=below>=height||above<=below;
  const y=down?b.bottom+10:b.top-height-10;
  const x=Math.max(10,Math.min(left,innerWidth-flagTip.offsetWidth-10));
  flagTip.dataset.side=down?'below':'above';
  flagTip.style.setProperty('--arrow',Math.max(16,Math.min(flagTip.offsetWidth-16,b.left+b.width/2-x))+'px');
  flagTip.style.left=x+'px';
  flagTip.style.top=Math.max(top,Math.min(innerHeight-height-10,y))+'px';
}
function showFeatureHint(anchor,lines,links=[]){
  if(pinnedHint && pinnedHint!==anchor)return;
  if(!lines.length||anchor.closest('[hidden]'))return hideFeatureHint();
  keepHint();
  const container=anchor.closest('dialog[open]')??document.body;
  if(flagTip.parentElement!==container)container.append(flagTip);
  const focused=anchor.contains(document.activeElement)?document.activeElement:anchor;
  describe(focused);
  const key=lines.join('\n');
  if(activeHint===anchor&&key===hintContent)return;
  // A live update can rewrite pinned help while a link inside has focus.
  const focusedLink=tipBody.contains(document.activeElement)?document.activeElement.dataset.flag:null;
  activeHint=anchor;hintContent=key;
  tipBody.replaceChildren(...lines.flatMap((text,i)=>{
    const heading=i&&['Decision history','How it works','Why it’s here','Why it was marked bad','When it works','Timing'].includes(text);
    const why=i&&text.startsWith('Why it takes time · ');
    const row=document.createElement(i&&!heading?'p':'strong');
    if(heading)row.className='help-section';
    row.textContent=why?text.slice('Why it takes time · '.length):text;
    if(!why)return [row];
    const title=document.createElement('strong');
    title.className='help-section';title.textContent='Why it takes time';
    return [title,row];
  }),...(links.length?[relatedControls(links,true)]:[]));
  flagTip.setAttribute('role',links.length?'group':'tooltip');
  flagTip.hidden=false;
  if(focusedLink)tipBody.querySelector('[data-flag="'+focusedLink+'"]')?.focus({preventScroll:true});
  tipBody.scrollTop=0;
  placeHint();
}
function bindFeatureHint(anchor,content,info=false,links=()=>[]){
  anchor.dataset.help=info?'information':'action';
  const show=()=>{if(!movingPin)showFeatureHint(anchor,content(),links())};
  const hide=()=>{cancelHover(anchor);if(!pinnedHint&&activeHint===anchor)leaveHint(anchor);};
  const pin=()=>{
    cancelHover();
    if(pinnedHint===anchor)return hideFeatureHint();
    hideFeatureHint();
    pinnedHint=anchor;anchor.dataset.pinned='true';
    flagTip.classList.add('pinned');show();
  };
  anchor.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')hoverHelp(anchor,show);});
  anchor.addEventListener('pointerleave',hide);
  anchor.addEventListener('pointerover',event=>{
    if(event.target.closest('[data-help]')===anchor&&activeHint!==anchor&&event.pointerType!=='touch')hoverHelp(anchor,show);
  });
  anchor.addEventListener('focusin',event=>{if(event.target.matches(':focus-visible')&&event.target.closest('[data-help]')===anchor)show();});
  anchor.addEventListener('focusout',hide);
  if(!info)return;
  anchor.addEventListener('click',event=>{
    if(event.target.closest('[data-help]')!==anchor || !window.getSelection().isCollapsed)return;
    if(!anchor.matches('button')&&event.target.closest('button,a,input,label,summary'))return;
    pin();
  });
  if(!anchor.matches('button,.feature-flag')){
    anchor.tabIndex=0;
    anchor.addEventListener('keydown',event=>{
      if(event.target===anchor&&['Enter',' '].includes(event.key)){event.preventDefault();pin();}
    });
  }
}
// Ethan: a click outside should close help. Cancel a pending hover too,
// otherwise its timer can put the bubble back after the click. Keep clicks
// inside the bubble and let the information button toggle its own pin.
function dismissOutsideHelp(event){
  if(flagTip.contains(event.target))return;
  cancelHover();
  if(!activeHint)return;
  const owner=event.target.closest('[data-help]');
  if(owner===activeHint && owner.dataset.help==='information' &&
     (owner.matches('button') || !event.target.closest('button,a,input,label,summary')))return;
  hideFeatureHint();
}
document.addEventListener('pointerdown',dismissOutsideHelp,true);
// Keyboard and accessibility activation can send a click without pointerdown.
document.addEventListener('click',dismissOutsideHelp,true);
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')cancelHover();
  if(event.key==='Escape'&&activeHint){
    // A hover hint must not consume Escape meant for the open player.
    if(pinnedHint||!activeHint.closest('dialog[open]')){event.preventDefault();event.stopPropagation()}
    if(flagTip.contains(document.activeElement))activeHint.focus({preventScroll:true});
    hideFeatureHint();return;
  }
  // Help sits at the end of the page. Tab from its control into the links,
  // then back out to the card, so the reading order stays where you were.
  if(event.key==='Tab'&&pinnedHint){
    const stops=[...tipBody.querySelectorAll('a')],at=stops.indexOf(document.activeElement);
    if(at>=0||stops.length&&!event.shiftKey&&document.activeElement===pinnedHint){
      const next=stops[at+(event.shiftKey?-1:1)];
      if(next){event.preventDefault();next.focus();return;}
      pinnedHint.focus({preventScroll:true});
      if(event.shiftKey){event.preventDefault();return;}
    }
  }
  if(event.key==='Tab'||event.key==='Enter'&&event.target.matches('button:not([data-help=information])'))hideFeatureHint();
},true);
window.addEventListener('resize',placeHint);
// Scrolling a control into view can finish just after pointerenter. Keep
// the bubble attached while the pointer is still over its own control.
window.addEventListener('scroll',()=>{if(pinnedHint||activeHint?.matches(':hover')||flagTip.matches(':hover')||activeHint?.contains(document.activeElement)&&document.activeElement.matches(':focus-visible'))placeHint();else hideFeatureHint();},{passive:true});
window.addEventListener('blur',()=>{if(!pinnedHint)hideFeatureHint();});
document.addEventListener('input',hideFeatureHint);
document.addEventListener('close',hideFeatureHint,true);
document.addEventListener('toggle',event=>{
  if(activeHint&&event.target.contains(activeHint)&&!event.target.open)hideFeatureHint();
},true);
bindFeatureHint(waitPicker,()=>['Tooltip delay','Choose how long to hover before help appears here. Click a help icon or use the keyboard for instant help. This never delays the pointer or clicks.']);
function controlHint(element,detail,info=false){
  element.removeAttribute('title');
  if(typeof detail==='string')element.setAttribute('aria-description',detail);
  bindFeatureHint(element,()=>[typeof detail==='function'?detail():detail],info);
}
const power=$('wand-power');
const customise=$('wand-customise'),effects=$('wand-effects'),reveal=$('trail-reveal');
customise.hidden=!localMode;
controlHint(customise,'Choose the pointer trail, HUD pictures and leaf border separately.');
customise.addEventListener('click',()=>{
  effects.hidden=!effects.hidden;
  customise.setAttribute('aria-expanded',String(!effects.hidden));
});
const visualChoices=[
  [$('wand-trail'),'pointerTrail','Magic Trail','Show or hide the trail for this session. Your saved choice stays the same.'],
  [$('wand-backgrounds'),'hudBackgrounds','HUD backgrounds','Save the Home pictures separately from the border and trail.'],
  [$('wand-ivy'),'natureTrail','Realivy border','Try the leaf border around the HUD for this session. This leaves the HUD trail alone.']
];
for(const [button,setting,,hint] of visualChoices){
  controlHint(button,hint);
  button.addEventListener('click',()=>{
    if(blocked(button))return;
    const flag=receiverFeatures(actions,performance.now()-actionsReceived).flags.find(item=>item.setting===setting);
    if(flag?.canToggle)toggleFeature(flag);
  });
}
controlHint(reveal,'Show the trail for this session. Keep the other effects as they are.');
reveal.addEventListener('click',()=>{
  const flag=receiverFeatures(actions,performance.now()-actionsReceived).flags.find(item=>item.setting==='pointerTrail');
  if(flag?.canToggle&&flag.selected===false)toggleFeature(flag);
});
controlHint(power,()=>$('power-hint').textContent);
power.addEventListener('click',()=>{
  if(blocked(power))return;
  const mode=receiverFeatures(actions,performance.now()-actionsReceived).flags.find(item=>item.setting==='wandAnimations');
  if(mode?.canToggle)toggleFeature(mode);
});
const updateTrailPreview=installTrailPreview({
  page:document,localMode,native:window.webkit?.messageHandlers?.tryTrail,controlHint,setBlocked,
  readSettings:()=>({settings:actions?.features?.settings,busy:featureBusy||actionsBusy,
    problem:featureUnknown?unconfirmed:performance.now()-actionsReceived>=3000?'Waiting for Wand Receiver.':''}),
  applyLook:(trailLook,label,confirmation)=>toggleFeature({trailLook,label,confirmation,canToggle:true})
});
const beamControl=$('wand-debug-observatory-beam');
// Ethan: Pinned and More fold separately. Preserve the actual nodes, including
// active charts and edits. The same stable names survive a Receiver update.
const sectionKey=node=>node.dataset.section||node.id;
const sections=[...document.querySelectorAll('details')].filter(sectionKey);
const sectionState=()=>Object.fromEntries(sections.map(node=>[sectionKey(node),node.open]));
const sectionStore='magic-wand.debug.sections.v1';
function restoreSections(saved){
  for(const node of sections){
    const value=saved?.[sectionKey(node)];
    if(typeof value==='boolean')node.open=value;
  }
}
function rememberSections(){
  try{sessionStorage.setItem(sectionStore,JSON.stringify(sectionState()));}catch{}
}
try{restoreSections(JSON.parse(sessionStorage.getItem(sectionStore)));}catch{}
// Native disclosure handles Enter and Space. Observe the open attribute so
// a burst of changes settles together, including reveals from a feature link.
const disclosureObserver=new MutationObserver(rememberSections);
for(const node of sections)disclosureObserver.observe(node,{attributes:true,attributeFilter:['open']});
for(const [id,open] of [['collapse-all',false],['expand-all',true]]){
  const button=$(id);
  controlHint(button,open?'Show every section in this tab. Your settings stay the same.':'Fold every section in this tab. Readings and logging continue as before.');
  button.addEventListener('click',()=>{
    hideFeatureHint();
    for(const node of sections)node.open=open;
    // Battery history owns its refresh and session state. Use its disclosure
    // only when available. Never touch the separate logging control.
    if((!open||!$('battery').hidden)&&$('battery-history').hidden===open)$('battery-toggle').click();
  });
}
for(const [selector,hint] of [
  ['[data-section=pinned]','Show or hide pinned flags. Keep your order and session settings.'],
  ['#sensor-trial','Compare sensor rates and battery use. Folding this section keeps your current rate.'],
  ['[data-section=switches]','Show or hide live switch readings.'],
  ['#r58','Show the button layout and live key readings.'],
  ['#raw-gpio','Inspect the level and recent changes on each pin.'],
  ['[data-section=motion]','See the Wand’s orientation, rotation speed and acceleration.'],
  ['#button-activity-feed','Review recent button presses and releases.'],
  ['[data-section=data]','Check how often readings arrive and how many were rejected.']
])controlHint(document.querySelector(selector+' > summary'),hint);

// The zone label, current action and power state come from the scene.
// Read them on demand so the controls stay accurate after each visit.
const zonePicker=document.querySelector('#zone-nav select'),skyIdle=$('sky-idle');
controlHint($('zone-previous'),'Go back one zone. From Deep Space, go straight to the last numbered zone.');
controlHint($('zone-next'),'Explore the next zone. After the last numbered zone, go back to Deep Space.');
controlHint(zonePicker,'Jump straight to a zone. Choose Outside the universe to explore the white space beyond the sky.');
bindFeatureHint(skyIdle,()=>[skyIdle.getAttribute('aria-label'),'Holding the beam wakes the sky. This only affects Debug View.']);
controlHint(beamControl,()=>zonePicker.selectedIndex>0?beamControl.getAttribute('aria-label'):
  'Drag to swing the beam. Hold still anywhere in the sky for about 10 seconds to leave the universe. Choose Outside the universe to go straight there.');
// Keep help on hover, but clear the line of sight when the sky opens.
beamControl.addEventListener('pointerdown',hideFeatureHint);
beamControl.addEventListener('keydown',event=>{if(event.key===' ')hideFeatureHint();});
const skyScroll=$('sky-scroll');
controlHint(skyScroll,'Shrink the sky and go to the Wand controls.');
skyScroll.addEventListener('click',()=>{
  hideFeatureHint();
  const controls=$('debug-controls');
  controls.focus({preventScroll:true});
  controls.scrollIntoView({block:'start',behavior:still()||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
});
controlHint($('source'),'The Receiver chooses the connection. USB takes priority when a data cable is available.',true);
controlHint($('wand-options'),()=>$('wand-options').options.length<2?
  'Only one Wand is listed. A second Wand will appear here when the Receiver finds it.':
  'Choose a Wand to see its options. Your current Wand stays in use until you switch.');
function wandHint(preference){
  const picker=actions?.wandSelection,row=picker?.options?.find(item=>item.token===$('wand-options').value);
  if(!row)return 'Waiting for Wand Receiver.';
  if(actionsBusy||featureBusy||picker.locked)return picker.note||'Wait for the current change to finish.';
  if(preference){
    if(!row.known)return 'Use this Wand first so the Receiver can recognise it next time.';
    return (row.preferred?'Clear the startup preference.':'Start with this Wand when several are plugged in.')+' Your current connection stays the same.';
  }
  if(row.selected)return row.active?'The Receiver has already selected this Wand.':
    'The Receiver is already waiting for this Wand. Turn it on or plug it in.';
  if(!row.available&&row.link==='Offline')return 'Plug this Wand in to use it.';
  if(picker.blocked||!row.available)return picker.note||'Wait until this Wand is available to switch.';
  return (row.connected?'Switch to this Wand now.':
    'Turn this Wand on, then try to reconnect. If it doesn’t connect, the Receiver goes back to your current Wand.')+
    ' Your startup preference stays the same.';
}
controlHint($('wand-use'),()=>wandHint(false));
controlHint($('wand-prefer'),()=>wandHint(true));
// Say who has the input, what it still needs, and which Wand is only the
// default. Those are separate facts and can name different Wands.
function currentWandHint(){
  const picker=actions?.wandSelection,row=currentWand();
  if(!row)return ['No Wand is selected.','Click to choose one.'];
  const state=wandState(row),name=wandName(row),preferred=picker.options.find(item=>item.preferred);
  return [
    state==='In use'?name+' controls your Mac.'+(actions?.features?.settings?.values?.autoSwitchWands?' When idle, press and release a button on another saved Wand to switch.':' Choose Use Wand to switch.'):
      state==='Updating'?name+' is updating. Keep it nearby.':
      row.active?name+' is connected, but it isn’t controlling your Mac yet.':
      'Waiting for '+name+'. Turn it on or plug it in.',
    !row.active||state==='In use'||state==='Updating'?'':
      state==='Paused'?'Wand actions are paused. Choose Resume to use it.':picker.note,
    !preferred?'':preferred===row?'It’s also your default when several are plugged in.':
      'Your default when several are plugged in is '+wandName(preferred)+'.',
    'Click to go to the Wand list.'
  ].filter(Boolean);
}
bindFeatureHint($('wand-current-open'),currentWandHint);
$('wand-current-open').addEventListener('click',()=>{
  hideFeatureHint();
  $('wand-options').focus({preventScroll:true});
  $('wand-picker').scrollIntoView({block:'center',behavior:still()||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
});
controlHint($('routes'),'Shows what this Mac receives over each connection. Only one connection drives the pointer.',true);
controlHint($('freshness'),'Time since this page last received readings. A sleeping Wand sends fewer updates.',true);
for(const [id,text] of Object.entries({
  packets:'Reports received by this view. One Bluetooth report can contain several readings.',
  rate:'Reports arriving each second. This can be lower than the sensor rate.',
  rejected:'Invalid reports and repeats. Repeats do not count as new movement.',
  'pointer-path':'Direct uses the individual pointer controls. Tuned uses Pointer filtering.',
  'common-wire':'The common connection is the reference for the other switch contacts.'
}))controlHint($(id).parentElement,text,true);
const resetHelp=()=>featureUnknown?[unconfirmed]:!actions?.available?['Waiting for Wand Receiver.']:
  resetHint(actions.features?.settings,[...featureNodes.values()].map(node=>node.flag));
bindFeatureHint($('feature-reset'),resetHelp);
controlHint($('flag-filter'),'Search More by feature, timing or effect. Try “delay” or “40 ms”.');
controlHint($('flag-descriptions').parentElement,'Show how each feature in More works without hovering.');
controlHint(document.querySelector('[data-section=more] > summary'),'Compare the other session settings, including older trials.');
controlHint(document.querySelector('.feature-processing > summary'),'See how the delays overlap and which settings take priority.');
controlHint(document.querySelector('#sensor-trial details summary'),'See which readings count towards battery use at each rate.');

controlHint($('actions'),()=>actions?.buttonCheck?.pauseReason||(!actions?.available?'Waiting for Wand Receiver.':actions.paused?'Resume pointer movement and Wand commands.':'Pause pointer movement, clicks, scrolling, HUD, screenshots and dictation commands. Live readings and any recording continue.'));
controlHint($('actions-notice'),()=>actions?.buttonCheck?.pauseReason||'Wand actions are paused. The keys, touchpad and motion sensor still report readings.',true);
controlHint($('button-setup'),'Teach the Receiver which key is which on this Wand. Your current layout stays in use until you save. This leaves motion calibration alone.');
controlHint($('setup-top'),'Top left takes screenshots. Top right opens the current app menu. Both actions also have two-button shortcuts.');
controlHint($('setup-start'),'Pause Wand actions and follow the prompts. Use a separate mouse or trackpad to save or cancel.');
controlHint($('setup-close'),'Close setup without changing anything.');
controlHint($('setup-recover'),'Check the last complete setup that timed out during recording. This Wand will check for released buttons before you can save.');
controlHint($('setup-save'),()=>actions?.buttonCheck?.blocked||(!actions?.ready||!actions?.connected?'Waiting for the Wand to be ready before saving.':'Save on the selected Wand. Wait for the Wand to confirm, then restore the previous pause setting.'));
controlHint($('button-check'),()=>!actions?.available?'Waiting for Wand Receiver.':!actions?.connected?'Wake the Wand to check its controls.':actions?.buttonCheck?.saving?(actions.buttonCheck.pauseReason||'The Wand is saving the button layout. Wait for confirmation.'):actions?.buttonCheck?.active&&actions.buttonCheck.setup?'Cancel button setup without changing the saved layout and restore the previous pause setting.':actions?.buttonCheck?.active?'End the button check and restore the previous pause setting.':flexibleWiring(actions?.versions?.firmware)&&!actions?.features?.wiring?'Set up buttons on this Wand before checking them.':'Temporarily pause actions to test the keys. Touch the pad lightly, then lift. Press the pad or the black strip above it to test the mouse button.');
const batteryView=batteryPanel({controlHint,readDebug,setBlocked,setLabel,change:changeLogging});
// The open hint otherwise covers Pause logging as the chart expands.
for(const button of [$('battery-toggle'),...$('battery-history').querySelectorAll('button')]){
  button.addEventListener('click',()=>{cancelHover(button);hideFeatureHint();});
}
controlHint($('battery-graph'),'Point to a reading or use the left and right arrow keys to compare battery levels over time.');
controlHint($('zero'),'Make this angle the starting point for the 3D view. Your pointer and the saved calibration stay the same.');
controlHint($('enlarge-wand'),'Open a larger view of the Wand and its live rotation.');
controlHint(document.querySelector('#wand-detail button[autofocus]'),'Return to the normal size view.');
controlHint($('usb'),()=>navigator.serial?'Connect directly with a USB data cable.':'This browser does not support a direct USB connection.');
controlHint($('ble'),()=>navigator.bluetooth?'Connect directly to a nearby Wand.':'This browser does not support a direct Bluetooth connection.');
controlHint($('demo'),'See simulated readings without a Wand.');
controlHint($('stop'),()=>!state.connected&&!busy?'Connect a Wand or start the demo first.':'Disconnect this page from the device or stop the demo.');
controlHint($('pause'),()=>demoPaused?'Resume simulated movement.':'Freeze the demo without disconnecting.');
controlHint($('export'),()=>blocked($('export'))?'Waiting for readings to export.':'Download the readings held by this page.');
for(const button of document.querySelectorAll('.demo-key'))controlHint(button,'Hold to simulate this key. Release to let go.');
controlHint(document.querySelector('#input-details > summary'),'Inspect raw levels, changes and recent mouse clicks.');
controlHint(document.querySelector('#hardware-status summary'),'See recent USB and Bluetooth connection changes.');
controlHint(document.querySelector('.technical-versions summary'),'Check the control code, protocol and other diagnostic versions.');
controlHint($('debug-version'),'This is the version of the page you opened. Current means it matches the Debug View served by your Receiver.',true);
controlHint($('versions'),'Firmware runs on the Wand. Receiver runs on this Mac.',true);
controlHint($('reload-view'),()=>changingSettings()?'Finish the current change before reloading.':'Reload this view. Session settings stay the same. Charts and unsaved readings start over.');
controlHint($('debug-reload'),'Load the new Debug View now. Session settings stay the same.');
controlHint($('activity-contacts'),'Each entry records changes. A click shown in two places can come from one switch. Touch is a separate signal. Pressing the black strip on the hinged DFRobot shows a click without a touch.',true);

const unconfirmed='The Receiver didn’t confirm the last change. Reload to check the current settings.';
const cardHelp=flag=>featureUnknown?[unconfirmed,...featureHint(flag)]:featureHint(flag);
// The links say the same thing as the "Can add…" line, with exact names.
const flagLinks=flag=>flag.delay?.links??[];
const linkedHelp=flag=>flagLinks(flag).length?cardHelp(flag).filter(line=>line!==flag.delay.combines):cardHelp(flag);
// Ethan: click the feature named in a badge to go to its card, open the group
// it's in and blink twice. A link never changes a setting. — Claude Opus 5.6
let revealed=null;
// A copied link can arrive before the first Receiver poll builds the cards.
// Reveal it once. A later poll must never undo a deliberate collapse.
const linkedFeature=()=>location.hash.match(/^#feature-card-([a-z0-9-]+)$/i)?.[1];
let pendingFeature=history.state?.wandDebug?null:linkedFeature();
function followFeatureLink(){
  if(!pendingFeature||!featureNodes.has(pendingFeature))return;
  const id=pendingFeature;pendingFeature=null;
  revealFeature(id);
}
window.addEventListener('hashchange',()=>{pendingFeature=linkedFeature();followFeatureLink();});
function endReveal(){
  if(!revealed)return;
  revealed.observer.disconnect();clearTimeout(revealed.timer);
  revealed.card.classList.remove('link-target');revealed=null;
}
function revealFeature(id){
  const node=featureNodes.get(id);
  if(!node)return;
  const {card}=node;
  endReveal();hideFeatureHint();
  // Only the search box hides a card. Keep the search if it already shows this one.
  if(card.hidden){
    $('flag-filter').value='';filterFeatures();
    $('feature-result').textContent='Search cleared to show '+node.flag.name+'.';
  }
  for(let group=card.closest('details');group;group=group.parentElement.closest('details'))group.open=true;
  // Focus the card, not its switch, so another press can't change the setting.
  card.tabIndex=-1;
  card.addEventListener('blur',()=>card.removeAttribute('tabindex'),{once:true});
  card.focus({preventScroll:true});
  card.scrollIntoView({block:'center',behavior:still()||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  // Wait until the card is on screen, or a long scroll hides the blinks.
  const observer=new IntersectionObserver(entries=>{
    if(!entries.some(entry=>entry.isIntersecting)||revealed?.card!==card)return;
    observer.disconnect();card.classList.add('link-target');
    revealed.timer=setTimeout(endReveal,2600);
  },{rootMargin:'-10% 0px'});
  revealed={card,observer,timer:0};observer.observe(card);
}
function linkFacts(flag){
  const status=linkedState(flag);
  return ['Go to '+flag.name,status==='On'?'This is on now.':status==='Off'?'This is off, so it has no effect now.':
    status==='Unknown'?'Waiting for the Receiver.':flag.reason||'This choice is saved, but it isn’t running now.'];
}
function flagLink(id,inHelp){
  const link=document.createElement('a'),name=document.createElement('span'),status=document.createElement('span');
  link.className='flag-link';link.dataset.flag=id;link.href='#feature-card-'+id;
  name.className='flag-link-name';status.className='flag-link-state';link.append(name,' ',status);
  link.addEventListener('click',event=>{event.preventDefault();revealFeature(id);});
  // Help can't open over the help that contains it.
  if(!inHelp)bindFeatureHint(link,()=>{const flag=featureNodes.get(id)?.flag;return flag?linkFacts(flag):[];});
  syncFlagLink(link);return link;
}
// Use the same named section in cards and help. Keep each destination
// and its live state inside one link, even when its name wraps.
function relatedControls(rows,inHelp=false){
  const section=document.createElement('div'),heading=document.createElement('h4');
  section.className='related-controls';
  heading.textContent='Related controls';
  section.append(heading,...rows.map(row=>flagRelation(row,inHelp)));
  return section;
}
function flagRelation(row,inHelp=false){
  const line=document.createElement(inHelp?'p':'span');line.className='flag-relation';
  if(row.relation){
    const label=document.createElement('span');label.textContent=row.relation;line.append(label);
  }
  if(row.group&&!inHelp){
    // A set of controls has no single destination. List them, each with its own link.
    const button=document.createElement('button');button.type='button';button.className='flag-group';
    button.dataset.flags=row.ids.join(' ');button.dataset.group=row.group;
    button.setAttribute('aria-controls',flagTip.id);
    bindFeatureHint(button,()=>['Replaces '+row.group,'Only one set runs. Your choices here are saved for when you turn Pointer filtering off.'],true,()=>[row]);
    syncFlagLink(button);line.append(button);return line;
  }
  row.ids.forEach((id,i)=>{if(i&&row.either)line.append('or');line.append(flagLink(id,inHelp));});
  return line;
}
function syncFlagLink(link){
  const write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  if(link.dataset.flags){
    const ids=link.dataset.flags.split(' '),on=ids.filter(id=>featureNodes.get(id)?.flag.state==='on').length;
    write(link,ids.length+' '+link.dataset.group+' · '+(on?on+' on':'None on'));return;
  }
  const flag=featureNodes.get(link.dataset.flag)?.flag;
  // The first render creates cards in order. A later card fills in its name below.
  if(!flag)return;
  const status=linkedState(flag);
  write(link.firstElementChild,flag.name);write(link.lastElementChild,status);
  link.dataset.state=status.toLowerCase();
}
// Match AIMVS relative time. One wake-up for the next label change,
// independent of sensor reports, with no regular poll.
let ageTimer;
function refreshAges(){
  clearTimeout(ageTimer);
  const now=Date.now();let next=Infinity;
  for(const [id,node] of featureNodes)for(const age of [node.age,node.updated]){
    const stamp=featureAge(id,now,age===node.updated);
    age.hidden=!stamp;
    if(!stamp)continue;
    if(age.textContent!==stamp.label){
      age.textContent=stamp.label;
      age.dateTime=new Date(stamp.added).toISOString();
    }
    next=Math.min(next,stamp.next);
  }
  if(Number.isFinite(next))ageTimer=setTimeout(refreshAges,Math.min(2147483647,Math.max(50,next-now)));
}
// The controls and reload button work even if an optional illustration fails.
let visuals,latestUsage,pendingGraph;
const visualCards=new Map();
function attachVisual(node,status){
  const slot=document.createElement('div');slot.className='feature-visuals';
  status.append(slot);visualCards.set(node.flag.id,{node,slot});
  if(visuals)visuals.attach(slot,node);
}
function liveUsage(now){
  return latestUsage?.session===localSession&&now-latestUsage.time<350?latestUsage.value:null;
}
// The optional sky reads the same Receiver snapshot as the cards, and only
// while casting. No extra listener, polling, or state carried over on reconnect.
const skyCanvas=document.querySelector('canvas[data-lair]');
// The picker, missions and journey share the live state of the Receiver’s
// Beyond the white room switch. A demo or an older Receiver starts without it.
if(localMode&&skyCanvas)skyCanvas.wandOuterLevels=()=>featureNodes.get('outer-levels')?.flag.state==='on';
if(localMode&&skyCanvas)skyCanvas.wandBeam=now=>{
  const current=actions?.available&&now-actionsReceived<3000;
  const live=current&&actions.connected&&actions.ready&&state.fresh(now)&&!actions.paused;
  return {settings:current?actions.features?.settings:null,usage:live?liveUsage(now):null};
};
function liveSample(now,firmware){
  const fresh=state.fresh(now)&&actions?.available&&actions.connected&&actions.ready&&now-actionsReceived<3000;
  if(!fresh)return {time:now};
  const inputs=inputsForFirmware(firmware,observedRestPin,activePositions());
  const layout=positionsForFirmware(keyPositions,firmware,activePositions());
  const active=input=>input?r58Active(input,now):null;
  const key=name=>inputs.find(i=>i.group==='key'&&i.pin===layout?.[name]?.pin);
  const contacts={touch:touchSignalOnly?null:inputs.find(i=>i.group==='touch'),
    press:inputs.find(i=>i.group==='click'&&!/rest/i.test(i.name)),
    tl:key('top-left'),tr:key('top-right'),bl:key('bottom-left'),br:key('bottom-right')};
  return {time:now,packet:state.latestMotion,motionTime:state.motionReceived,facts:actions.features,
    session:pins.rows,rows:pins.rows,inputs:contacts,usageTime:latestUsage?.time,pointerPath:actions.pointerPath,
    usage:liveUsage(now),
    ...Object.fromEntries(Object.entries(contacts).map(([k,input])=>[k,active(input)]))};
}
// One setting, one receiver receipt. The preview and the live view both
// follow the same card even if a different window changes the session.
// The card and enlarged view read the same session receipt. Do not
// cache a choice in the tab or write a preview when building the menu.
function versionControl(container,getFlag,compact=false){
  const field=document.createElement('label'),picker=document.createElement('select'),detail=document.createElement('span');
  field.className='version-control'+(compact?' compact-version':' feature-parameter');
  field.append(picker,detail);container.append(field);
  detail.setAttribute('role','status');
  // Ethan wants to read every version while the Wand sleeps. The menu
  // is never a queue. A disconnected choice must not apply on reconnect.
  let inspection='',lastReceipt='',opened;
  const blocked=m=>featureUnknown?unconfirmed:featureBusy?'Waiting for the Receiver to confirm the change.':
    performance.now()-actionsReceived>=3000?'Waiting for fresh Receiver status.':m.blocked;
  const describe=m=>{
    const reason=blocked(m);
    const text=[inspection,reason,m.session].filter(Boolean).join(' ');
    if(detail.textContent!==text)detail.textContent=text;
    picker.setAttribute('aria-description',m.summary+'. '+(reason||'Changes this Receiver session only.'));
  };
  const start=()=>{
    const flag=getFlag(),m=flag?.version;
    opened=m&&{key:m.key,writable:m.allowed&&!blocked(m)};
    hideFeatureHint();
  };
  picker.addEventListener('pointerdown',start);
  picker.addEventListener('keydown',event=>{
    if(!opened || !['ArrowDown','ArrowUp','Enter',' '].includes(event.key))start();
  });
  picker.addEventListener('blur',()=>{opened=undefined;});
  picker.addEventListener('change',()=>{
    const flag=getFlag(),menu=flag?.version;
    if(!menu)return;
    const v=Number(picker.value),entry=opened;
    opened=undefined;
    picker.value=String(menu.value);
    if(!Number.isInteger(v)||v<0||v>=menu.labels.length)return;
    if(!menu.allowed||blocked(menu)||entry&&(!entry.writable||entry.key!==menu.key)){
      const index=(v||menu.labels.length)-1;
      inspection=versionName(menu,v)+' · '+menu.labels[index]+'. No change made.';
      describe(menu);
      return;
    }
    inspection='';describe(menu);
    if(v!==menu.value)toggleFeature({canToggle:true,label:flag.name+' · '+versionName(menu,v),parameterSetting:menu.key,parameterValue:v});
  });
  bindFeatureHint(picker,()=>{
    const flag=getFlag(),m=flag?.version;
    if(!m)return [];
    return [m.summary,'Preview an earlier version without changing On or Off. All Debug windows share this choice. Reload keeps it. Reset overrides or restart the Receiver to return to Latest.',
      ...m.labels.map((label,i)=>versionName(m,i+1===m.labels.length?0:i+1)+' · '+label),
      blocked(m)].filter(Boolean);
  });
  return ()=>{
    const flag=getFlag(),m=flag?.version;
    field.hidden=!m;
    field.classList.toggle('has-rollback',!!m?.restores);
    if(!m){inspection='';opened=undefined;return;}
    const signature=JSON.stringify([m.key,m.labels,m.restores,compact]);
    if(picker.dataset.menu!==signature){
      const option=(i,label)=>new Option(label,String(i));
      picker.replaceChildren(option(0,versionName(m,0)),
        ...m.labels.slice(0,-1).map((label,i)=>option(i+1,versionName(m,i+1)+' · '+label)));
      picker.dataset.menu=signature;
    }
    picker.setAttribute('aria-label','Version of '+flag.name);
    const receipt=JSON.stringify([signature,m.value,blocked(m)]);
    if(lastReceipt!==receipt){
      if(opened)opened.writable=false;
      lastReceipt=receipt;inspection='';
      picker.value=String(m.value);
    }
    field.classList.toggle('previewing',m.value>0);
    describe(m);
  };
}
function contradictionBadge(flag){
  const tag=document.createElement('button');
  tag.type='button';tag.className='contradiction-badge';
  tag.textContent=flag.contradiction[0];
  tag.setAttribute('aria-label',tag.textContent+' · '+flag.name);
  tag.setAttribute('aria-description',flag.contradiction.slice(1).join(' '));
  bindFeatureHint(tag,()=>flag.contradiction,true);
  return tag;
}
let dialogBinding;
function dialogControl(node,header,close){
  // Focus the heading when opening a dialog. Otherwise the first version
  // picker can put its help over the neighbouring controls before any hover.
  const heading=header.querySelector('h2');
  heading.tabIndex=-1;heading.setAttribute('autofocus','');
  cancelHover();hideFeatureHint();
  let button=header.querySelector('.dialog-switch');
  if(!button){
    button=document.createElement('button');button.type='button';button.className='dialog-switch';
    bindFeatureHint(button,()=>dialogBinding?switchHint(dialogBinding.node.flag):[]);
    header.insertBefore(button,close);
  }
  // Both enlarged views reuse their header when another card opens.
  const previous=header.querySelector('.contradiction-badge');
  if(previous&&activeHint===previous)hideFeatureHint();
  previous?.remove();
  if(node.flag.contradiction)header.insertBefore(contradictionBadge(node.flag),button);
  dialogBinding={node,button};
  if(!header.syncVersion){
    header.syncVersion=versionControl(header,()=>dialogBinding?.node.flag,true);
    header.insertBefore(header.lastElementChild,button);
  }
  dialogBinding.syncVersion=header.syncVersion;
  button.onclick=()=>toggleFeature(node.flag);
  refreshDialogControl();
}
function refreshDialogControl(){
  if(!dialogBinding)return;
  dialogBinding.syncVersion();
  const {node,button}=dialogBinding,selected=node.button.getAttribute('aria-pressed');
  button.setAttribute('aria-label',node.button.getAttribute('aria-label'));
  if(selected===null)button.removeAttribute('aria-pressed');
  else button.setAttribute('aria-pressed',selected);
  button.textContent=featureBusy?'Updating…':selected==='true'?'On':selected==='false'?'Off':'Unavailable';
  button.setAttribute('aria-description',node.flag.reason||(savedControl(node.flag.setting)?'Saved in Settings.':'Changes this Receiver session.'));
  setBlocked(button,blocked(node.button));
}

// Only an explicit press asks macOS for a banner. Never send on hover,
// when opening a demo, on page load or in response to a status update.
// These are choices within one feature. The Receiver owns each value,
// including its availability and what reset will restore.
const featureChoices=new Map();
function attachChoice(status,id,setting,label,choices,reason){
  const group=document.createElement('div');
  group.setAttribute('role','group');group.setAttribute('aria-label',label);
  group.className='feature-choice recording-light';
  for(const [enabled,name,help] of choices){
    const choice=document.createElement('button');choice.type='button';choice.textContent=name;
    choice.onclick=()=>{
      if(blocked(choice)||choice.getAttribute('aria-pressed')==='true')return;
      toggleFeature({setting,label,canToggle:true,selected:!enabled});
    };
    bindFeatureHint(choice,()=>[label,help,'24 Dec 2026 · '+reason,choice.reason].filter(Boolean));
    group.append(choice);
    featureChoices.set(choice,{id,setting,enabled});
  }
  status.append(group);
}
function refreshChoices(){
  const control=actions?.features?.settings;
  for(const [choice,{id,setting,enabled}] of featureChoices){
    const parent=featureNodes.get(id)?.flag;
    choice.setAttribute('aria-pressed',String(control?.values?.[setting]===enabled));
    choice.reason=!control?.sessionSelectable?.includes(setting)?control?.unavailable?.[setting]||'Waiting for Wand Receiver.':
      parent?.state!=='on'?'Turn on '+parent?.name+' to try this.':'';
    setBlocked(choice,featureBusy||featureUnknown||!!choice.reason);
  }
}
// Each test uses one sender. Never switch senders or prompt on a hover.
// macOS and the browser grant permission separately. An accepted request
// does not prove that a banner was visible (Focus can hide it).
let bannerTest;
function attachBannerTest(status){
  const button=document.createElement('button'),result=document.createElement('span');
  const browser=typeof window.Notification==='function' && typeof window.Notification.requestPermission==='function';
  button.className='test-banner';button.type='button';
  button.textContent=browser?'Send from Wand Receiver':'Send test notification';
  result.setAttribute('role','status');
  controlHint(button,'Ask Wand Receiver for a Mac banner. Hold the mouse button over it and move sideways. Your Mac can group banners or hide them during Focus.');
  if(browser){
    const test=document.createElement('button'),report=document.createElement('span');
    test.className='test-banner';test.type='button';test.textContent='Send test notification';
    report.setAttribute('role','status');
    controlHint(test,'Send a banner from this browser. It has its own permission, separate from Wand Receiver.');
    test.onclick=async()=>{
      if(blocked(test))return;
      setBlocked(test,true);
      try{
        const access=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
        if(access!=='granted'){
          report.textContent=access==='denied'?'Allow notifications for this page in your browser settings.':'No browser notification sent.';
          return;
        }
        const entry=new Notification('Wand drag test',{body:'Hold the mouse button over this banner and move the Wand sideways.'});
        bannerTest.latest=entry;
        report.textContent='Sent to the browser. Focus can hide banners.';
        entry.onerror=()=>{if(bannerTest.latest===entry)report.textContent='The browser couldn’t show the banner. Check its notification settings.';};
      }catch{report.textContent='This browser couldn’t send a banner. Try Wand Receiver.';}
      finally{setBlocked(test,false);}
    };
    status.append(test,report);
  }
  status.append(button,result);bannerTest={button,result};
  button.onclick=async()=>{
    if(blocked(button))return;
    bannerTest.busy=true;refreshBannerTest();
    try{
      const response=await fetch('/api/actions',{method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json'},body:JSON.stringify({testNotification:true})});
      const receipt=await response.json();
      if(receipt.confirmed!==true)throw Error();
      actions={...actions,testNotification:receipt.notification};
    }catch{actions={...actions,testNotification:'failed'};}
    finally{bannerTest.busy=false;refreshBannerTest();}
  };
}
function refreshBannerTest(){
  if(!bannerTest)return;
  const {button,result,busy}=bannerTest,stage=busy?'pending':actions?.testNotification;
  setBlocked(button,!actions?.available||!!busy||actionsBusy);
  result.textContent=({pending:'Waiting for macOS…',sent:'Sent by Wand Receiver. Focus can hide banners.',denied:'Mac banners are off for Wand Receiver. Turn them on in System Settings → Notifications → Wand Receiver.',busy:'Check the Mac notification permission prompt.',failed:'Couldn’t confirm delivery. Check the Receiver.'})[stage]??'';
}

// Pinned order belongs to this view. Never write a setting for a drag.
// Move only at drop so telemetry, keyboard focus and pointer capture survive.
const pinList=$('feature-flags'),pinKey='magic-wand.pinned-order.v1';
let savedPins=[],movingPin=null;
try{savedPins=restorePins(JSON.parse(localStorage.getItem(pinKey)))}catch{}
function orderCards(parent,ordered){
  ordered.forEach((card,i)=>{if(parent.children[i]!==card)parent.insertBefore(card,parent.children[i]??null)});
}
function applyPins(main){
  const cards=new Map(main.map(card=>[card.dataset.feature,card]));
  orderCards(pinList,pinnedOrder([...cards.keys()],savedPins).map(id=>cards.get(id)));
}
function placePin(grip,card,to){
  const cards=[...pinList.children],from=cards.indexOf(card);
  if(from<0||to<0||to>=cards.length||from===to)return;
  savedPins=movePin(cards.map(item=>item.dataset.feature),from,to);
  let message='Moved to position '+(to+1)+' of '+cards.length+'.';
  try{localStorage.setItem(pinKey,JSON.stringify(savePins(savedPins)))}catch{message+=' Order lasts until reload.'}
  applyPins(cards);grip.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});
  $('feature-result').textContent=message;
}
function trackPin(){
  const drag=movingPin;
  if(!drag)return;
  // Keep a steady hand near the window edge from running past the
  // desired position. Slow edge scroll only in the last few pixels.
  const {x,y}=drag,edge=22;
  if(!drag.preview)return;
  drag.preview.style.transform='translate('+Math.max(4,Math.min(innerWidth-drag.width-5,x+14))+'px,'+Math.max(4,y>innerHeight-66?y-60:y+14)+'px)';
  const dy=y<edge?-1:y>innerHeight-edge?1:0;
  if(dy)window.scrollBy({top:dy*5,behavior:'instant'});
  // A drop on the seam, in the empty half of a row or just outside
  // the list still has a clear destination. Don't steal unrelated drops.
  const list=pinList.getBoundingClientRect();
  let target=null;
  if(x>=list.left-12&&x<=list.right+12&&y>=list.top-12&&y<=list.bottom+12){
    let best=Infinity;
    for(const card of pinList.children){
      if(card.hidden)continue;
      const rect=card.getBoundingClientRect();
      const distance=Math.max(0,rect.left-x,x-rect.right)**2+Math.max(0,rect.top-y,y-rect.bottom)**2;
      if(distance<best){target=card;best=distance}
      if(!best)break;
    }
  }
  if(drag.target!==target){
    drag.target?.classList.remove('pin-target');
    drag.target=target;
    if(target&&target!==drag.card)target.classList.add('pin-target');
    drag.preview.textContent=drag.name+(target?' · Position '+([...pinList.children].indexOf(target)+1):' · Outside list');
  }
  if(dy && (dy<0?list.top<0:list.bottom>innerHeight))drag.frame=requestAnimationFrame(trackPin);
}
function finishPin(commit){
  const drag=movingPin;
  if(!drag)return;
  movingPin=null;cancelAnimationFrame(drag.frame);drag.preview?.remove();
  drag.target?.classList.remove('pin-target');drag.card.classList.remove('pin-moving');
  if(drag.grip.hasPointerCapture(drag.pointer))drag.grip.releasePointerCapture(drag.pointer);
  if(commit&&drag.target)placePin(drag.grip,drag.card,[...pinList.children].indexOf(drag.target));
}
window.addEventListener('blur',()=>finishPin(false));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&movingPin){finishPin(false);hideFeatureHint();e.preventDefault()}},true);
function attachHandle(card,flag){
  const grip=document.createElement('button');
  grip.type='button';grip.id='wand-debug-reorder-'+flag.id;grip.className='pin-grip';
  grip.setAttribute('aria-label','Move '+flag.label);
  controlHint(grip,'Hold the dots and drag onto another card. Let go when you see the new position. With the Wand, keep touching the pad. You can also use the arrow keys, Home or End. Escape cancels.');
  card.append(grip);
  grip.onkeydown=e=>{
    if(movingPin||e.metaKey||e.altKey||e.ctrlKey)return;
    const i=[...pinList.children].indexOf(card),count=pinList.children.length;
    const columns=getComputedStyle(pinList).gridTemplateColumns.split(' ').length;
    const to=({ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-columns,ArrowDown:i+columns,Home:0,End:count-1})[e.key];
    if(to!==undefined){e.preventDefault();placePin(grip,card,to)}
  };
  grip.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||movingPin)return;
    e.preventDefault();hideFeatureHint();grip.setPointerCapture(e.pointerId);
    movingPin={grip,card,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,name:flag.label};
  };
  grip.onpointermove=e=>{
    if(movingPin?.pointer!==e.pointerId||movingPin.grip!==grip)return;
    if(!movingPin.preview){
      if(Math.hypot(e.clientX-movingPin.startX,e.clientY-movingPin.startY)<3)return;
      hideFeatureHint();
      const preview=document.createElement('div');
      preview.className='pin-preview';preview.setAttribute('aria-hidden','true');
      document.body.appendChild(preview);
      card.classList.add('pin-moving');
      movingPin.width=preview.offsetWidth;movingPin.preview=preview;
    }
    movingPin.x=e.clientX;movingPin.y=e.clientY;
    cancelAnimationFrame(movingPin.frame);movingPin.frame=requestAnimationFrame(trackPin);
  };
  grip.onpointerup=e=>{
    if(movingPin?.pointer!==e.pointerId)return;
    if(!movingPin.preview)return finishPin(false);
    movingPin.x=e.clientX;movingPin.y=e.clientY;cancelAnimationFrame(movingPin.frame);trackPin();finishPin(true);
  };
  grip.onpointercancel=grip.onlostpointercapture=e=>{if(movingPin?.pointer===e.pointerId)finishPin(false)};
}

function createFeatureCard(flag){
  const card=document.createElement('article'),label=document.createElement(flag.large?'h3':'span'),value=document.createElement('strong');
  card.className=flag.large?'feature-flag':'feature-flag feature-chip';card.dataset.feature=flag.id;
  const baseline=document.createElement('p');baseline.className='feature-default';
  const note=document.createElement('p');note.className='feature-description';note.id=`feature-description-${flag.id}`;
  const button=document.createElement('button');button.type='button';button.className='feature-toggle';
  const trial=document.createElement('span');trial.className='feature-trial';
  const reason=document.createElement('span');reason.className='feature-effective';
  if(flag.large){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use=document.createElementNS(svg.namespaceURI,'use');
    svg.setAttribute('aria-hidden','true');svg.classList.add('signal');
    use.setAttribute('href','#icon-'+flag.id);svg.append(use);card.append(svg);
  }
  const status=document.createElement('div');status.className='feature-status';
  for(const kind of flag.impact){
    const tag=document.createElement('button');
    tag.type='button';tag.className='impact-badge';tag.textContent=kind;
    tag.dataset.impact=kind;
    tag.setAttribute('aria-label',kind+' · '+flag.name);
    bindFeatureHint(tag,()=>impactHint(node.flag,kind),true);
    status.append(tag);
  }
  if(flag.contradiction)status.append(contradictionBadge(flag));
  if(flag.diagnostic){
    const tag=document.createElement('button');
    tag.type='button';tag.className='debug-badge';tag.textContent='Debug';
    bindFeatureHint(tag,()=>['Debug',node.flag.diagnostic],true);
    status.append(tag);
  }
  if(flag.experiment){
    const tag=document.createElement('button');
    tag.type='button';tag.className='trial-badge';tag.textContent='Experimental';
    bindFeatureHint(tag,()=>['Experimental',node.flag.experiment],true);
    status.append(tag);
  }
  if(flag.accessibility){
    const tag=document.createElement('button');
    tag.type='button';tag.className='ax-badge';tag.textContent='Uses Accessibility API';
    bindFeatureHint(tag,()=>['Uses Accessibility API',flag.accessibility,'The check runs at the press. It does not record the text on the page.'],true);
    status.append(tag);
  }
  const related=flagLinks(flag).filter(row=>!row.help);
  let timing;
  if(flag.delay){
    const badge=document.createElement('span');
    badge.className='feature-delay';
    const parts=[
      ['when','When it applies',d=>d.when==='Ongoing'?'Applies while you move. Each new reading updates the result. It does not keep adding time with each step.':'Only during this part of the action. Ordinary pointing outside it is unaffected.'],
      ['badge','Why it takes time',d=>d.why],
      ['contribution','What this adds',d=>d.marginal],
      ['rank','Timing rank',d=>'Number '+d.rank+' of '+d.count+' by the longest time shown ('+d.ms+' ms). Longer windows come first. This compares settings, not measured lag. A gradual speed change can take longer than a pause and still feel faster.']
    ];
    timing=parts.map(([key,title,explain])=>{
      const part=document.createElement('button');
      part.type='button';part.className='delay-part';
      bindFeatureHint(part,()=>{
        const d=node.flag.delay;
        return [title,explain(d),d.detail,d.combines];
      },true,()=>flagLinks(node.flag));
      badge.append(part);
      return d=>{
        const text=key==='when'&&d.when!=='Ongoing'?'Temporary · '+d.when:key==='rank'?'(#'+d.rank+' of '+d.count+')':d[key];
        if(part.textContent!==text){
          part.textContent=text; part.setAttribute('aria-label',title+' · '+text);
        }
      };
    });
    status.append(badge);
  }
  bindFeatureHint(trial,()=>[trial.textContent,baseline.textContent,'This choice survives a page reload. Reset overrides or restart the Receiver to use the saved setting.'],true);
  const stateRow=document.createElement('div');
  stateRow.className='flag-defaults';stateRow.append(baseline,trial,reason);
  status.append(stateRow);
  if(flag.scrollPeers){
    card.dataset.family='scroll-speed';
    const ids=flag.scrollPeers.filter(id=>!related.some(row=>row.ids.includes(id)));
    if(ids.length)related.push({ids,relation:'Scroll speed'});
  }
  if(related.length)status.append(relatedControls(related));
  if(flag.id==='touch-light')attachChoice(status,flag.id,'layeredRecording','While recording',[
    [true,'Keep red on','Red stays on through touch and clicks. With voice levels on, it brightens as you speak. A click adds steady blue. One light mixes the colours, so it may look purple. This is the default.'],
    [false,'Fade to blue','Touch to fade between red and blue. A click briefly takes over the light.']
  ],'You wanted to see clicks without losing the recording signal.');
  if(flag.id==='notification-drag')attachBannerTest(status);
  const description=document.createElement('span');
  note.append(description);
  card.append(label,value,button,note,status);
  if(flag.large)attachHandle(card,flag);
  const info=document.createElement('button'),name=document.createElement('span');
  info.type='button';info.className='flag-help';info.textContent='?';
  info.setAttribute('aria-controls',flagTip.id);label.append(name,info);
  card.id='feature-card-'+flag.id;name.id='feature-name-'+flag.id;card.setAttribute('aria-labelledby',name.id);
  const dates=document.createElement('div');dates.className='flag-dates';status.append(dates);
  const age=document.createElement('time');age.className='flag-age';dates.append(age);
  const updated=document.createElement('time');updated.className='flag-age flag-updated';updated.hidden=true;dates.append(updated);
  controlHint(updated,()=>featureAge(flag.id,Date.now(),true)?.note??'',true);
  const node={card,timing,label:name,info,age,updated,value,baseline,note:description,button,trial,reason,flag};
  controlHint(age,'Time since this feature was first added. Moving it between Pinned and More leaves its age unchanged.',true);
  controlHint(reason,()=>node.flag.reason||'This choice is saved, but the current mode doesn’t use it.',true);
  controlHint(baseline,'The normal setting when the Receiver starts. Session changes last until you reset them or restart the Receiver.',true);
  bindFeatureHint(info,()=>linkedHelp(node.flag),true,()=>flagLinks(node.flag));
  // Ethan’s developer notes sit next to help. The note is about the trial,
  // separate from today's live state. Pin it with the same click or keyboard.
  if(flag.good||flag.bad){
    const notes=document.createElement('button');
    notes.type='button';notes.className='flag-help developer-note';
    notes.setAttribute('aria-label','Developer notes for '+flag.label);
    notes.setAttribute('aria-controls',flagTip.id);
    notes.innerHTML='<svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M4 2h12v10l-6 6H4zM10 18v-6h6M7 6h6M7 9h4"/></svg>';
    label.append(notes);
    bindFeatureHint(notes,()=>['Developer notes',node.flag.good||node.flag.bad],true);
  }
  // Ethan wants only the actual switch to change the setting. Leave the
  // entire card, text and status available for ordinary selection.
  bindFeatureHint(button,()=>switchHint(node.flag));
  bindFeatureHint(value,()=>switchHint(node.flag),true);
  button.addEventListener('click',()=>toggleFeature(node.flag));
  if(flag.id==='op1-aim'){
    const help=document.createElement('button');
    help.type='button';help.textContent='How to try it';help.className='aim-help';
    status.append(help);
    const instructions=[
      'Does pressing the switch move your aim?',
      'Turn this on and click once on a safe spot. Look near the bottom of the screen for the result. Try a few clicks on the pad, then try the black strip. Holds, drags and scrolls do not count.',
      'Last and Average show how far the pointer moved, in screen points, between the first press report and the click. Zero can mean click protection held the pointer still.',
      'A two-wire switch has one switch contact and ground. With a three-wire switch, you’ll also see the distance from the rest contact if it changed in an earlier report.',
      'This measures movement after the report arrives. It can’t tell when your finger started moving or prove better aim. Clicks and pointer movement stay the same. Turn it off to clear the results.'
    ];
    help.setAttribute('aria-description',instructions.join(' '));
    bindFeatureHint(help,()=>instructions,true);
  }
  if(flag.id==='desk-calibration'){
    note.setAttribute('role','status');
    node.zero=document.createElement('p');node.zero.className='calibration-readout';
    card.append(node.zero);
  }
  if(flag.parameter){
    const field=document.createElement('label'),input=document.createElement('input');field.className='feature-parameter';field.textContent=flag.parameter.label+' ';input.type='number';input.min=flag.parameter.minimum;input.max=flag.parameter.maximum;input.step='1';input.setAttribute('aria-label',flag.parameter.label);field.append(input);card.append(field);node.input=input;
    controlHint(input,'Use 1 to 50 ms. This limits how much movement a single late reading can add. It never waits for a reading.');
    input.addEventListener('change',()=>{const number=Number(input.value),parameter=node.flag.parameter;if(!Number.isInteger(number)||number<parameter.minimum||number>parameter.maximum){input.value=parameter.value;return;}toggleFeature({...node.flag,parameterSetting:parameter.setting,parameterValue:number});});
  }
  attachVisual(node,status);
  featureNodes.set(flag.id,node);return node;
}
// Filter the existing controls in place. The receiver refreshes continuously
// during a search or while the user edits the long-gap interval.
function filterFeatures(){
  const query=$('flag-filter').value.toLowerCase().trim();
  let count=0,shown=0,older=0,bad=0;
  for(const {card,flag} of featureNodes.values()){
    if(flag.large)continue;
    count++;
    card.hidden=![flag.label,flag.setting,flag.note,flag.good,flag.bad,...flag.impact,...(flag.contradiction??[]),flag.experiment&&'Experimental',flag.diagnostic&&'Debug',flag.delay?.badge,flag.delay?.detail,flag.delay&&'Adds delay'].some(text=>text?.toLowerCase().includes(query));
    if(card.hidden&&activeHint&&card.contains(activeHint))hideFeatureHint();
    if(!card.hidden){shown++;if(flag.older)older++;if(flag.bad)bad++;}
  }
  $('more-count').textContent=query?`${shown} / ${count}`:String(count);
  $('older-flags').hidden=older===0;
  $('bad-flags').hidden=bad===0;
  $('no-flags').hidden=shown>0;
}
$('flag-filter').addEventListener('input',filterFeatures);
$('flag-descriptions').addEventListener('change',event=>{
  $('feature-flags-compact').classList.toggle('expanded',event.target.checked);
});
// The gauge can show the current calibration while the gyro sleeps. Never
// apply this status snapshot to recorded frames. Those carry their own zero.
const gauge=$('bias-gauge'),biasButton=$('gyro-bias'),biasTip=$('bias-tip');
let pinnedBias=false;
function hideBias(){pinnedBias=false;biasTip.hidden=true;}
biasButton.addEventListener('focus',()=>{biasTip.hidden=false;});
biasButton.addEventListener('blur',hideBias);
gauge.addEventListener('pointerenter',()=>hoverHelp(gauge,()=>{if(!pinnedHint)biasTip.hidden=false;}));
gauge.addEventListener('pointerleave',()=>{cancelHover(gauge);if(!pinnedBias&&document.activeElement!==biasButton)hideBias();});
biasButton.addEventListener('click',()=>{pinnedBias=!pinnedBias;biasTip.hidden=!pinnedBias;});
document.addEventListener('pointerdown',event=>{if(!gauge.contains(event.target))hideBias();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideBias();});

function renderOffset(zero){
  const arrow=gyroOffsetArrow(zero?.zeroDps);
  gauge.hidden=!arrow;
  if(!arrow){hideBias();biasTip.textContent='';return;}
  const {length,angle,kind,degrees}=arrow;
  $('bias-vector').style.display=kind==='arrow'?'':'none';
  $('bias-vector').setAttribute('transform','rotate('+angle+')');
  $('bias-shaft').setAttribute('d','M0 0H'+Math.max(0,length-5));
  $('bias-tip-shape').setAttribute('transform','translate('+length+' 0)');
  $('bias-normal').setAttribute('d',kind==='toward'?'M-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0':kind==='away'?'M-5 -5L5 5M-5 5L5 -5':'');
  const direction={zero:'No offset.',toward:'Toward you.',away:'Away from you.',arrow:'The arrow shows the offset direction.'}[kind];
  biasTip.textContent=(zero.saved?'Saved':'Current')+' gyro offset · board axes (°/s)\n'+degrees+'\n'+direction+' The view subtracts these rates from the raw readings. The charts stay raw.';
}
controlHint(document.querySelector('#delay-budget > summary'),'Compare movement and click timings. See which settings can slow movement and which waits overlap.');
controlHint(document.querySelector('#delay-counts > summary'),'See how often the pointer stayed still. These counts can’t tell you how long a move took.');
controlHint(document.querySelector('#delay-by-action > summary'),'See timings for scrolling and automatic clicks.');
let delaySource,delayLive,delayEffects;
function renderDelay(view){
  if(actions===delaySource&&view.live===delayLive)return;
  delaySource=actions;delayLive=view.live;
  const result=delayBreakdown(actions,view);
  const {click}=result,ready=view.live&&!actions.paused;
  setLabel('delay-total',result.average??'—');
  setLabel('delay-click',click?.average??'—');setLabel('delay-press',click?.held??'—');
  setLabel('delay-recognise',click?.recognise??'—');setLabel('delay-dispatch',click?.dispatch??'—');
  setLabel('delay-status',ready?'Averages · Last 10 seconds':result.total);
  $('delay-context').hidden=!ready;
  $('delay-budget').classList.toggle('unavailable',!ready);
  setLabel('delay-motion-note',result.motionNote);setLabel('delay-click-note',result.clickNote);
  setLabel('delay-click-window',click?`${click.count} short ${click.count===1?'tap':'taps'} sent on release. Drags and automatic clicks are excluded.`:
    ready?'No recent tap measured. Press and release the mouse button once.':result.total);
  setLabel('delay-window',result.sample);
  $('delay-counts').hidden=!result.counts;
  $('delay-jolts').parentElement.hidden=result.jolts===null;
  if(result.jolts!==null)setLabel('delay-jolts',String(result.jolts));
  if(result.counts)['still','taps','pixels','other'].forEach((id,i)=>setLabel('delay-'+id,String(result.counts[i])));
  ['queue','process','post'].forEach((part,i)=>setLabel('delay-'+part,result.parts[i]));
  // Don't rebuild links on telemetry updates. A reader may be hovering or using Tab.
  const key=JSON.stringify([ready,result.effects]);
  if(key===delayEffects)return;
  delayEffects=key;
  const row=id=>{
    const {time,relationship}=result.effects.find(e=>e.id===id);
    const item=document.createElement('li'),detail=document.createElement('span');
    const when=view.flags.find(f=>f.id===id)?.delay?.when;
    detail.textContent=[when,time,relationship].filter(Boolean).join(' · ');
    item.append(flagLink(id,false),detail);
    return item;
  };
  for(const [group,ids] of Object.entries(result.groups)){
    const list=$(group==='other'?'delay-effects':'delay-'+group+'-effects');
    list.replaceChildren(...ids.map(row));
    list.hidden=!ids.length;
  }
  $('delay-by-action').hidden=!result.groups.other.length;
}
function renderFeatures(now){
  $('feature-panel').hidden=!localMode;if(!localMode)return;
  applyMotion(actions?.features?.settings?.values);
  const view=receiverFeatures(actions,now-actionsReceived),key=JSON.stringify([actions?.features?.settings,view.flags,view.calibration,view.summary,featureBusy,featureUnknown,actions?.testNotification,actionsBusy]);
  updateTrailPreview(view);
  const mode=view.flags.find(item=>item.setting==='wandAnimations');
  const status=trailStatus(view,actions?.features?.settings);
  for(const [button,setting,name] of visualChoices){
    const flag=view.flags.find(item=>item.setting===setting);
    const known=view.available&&typeof flag?.selected==='boolean';
    const label=known?(flag.selected?'On':'Off'):'';
    button.hidden=false;
    setBlocked(button,!known||!flag?.canToggle||featureBusy||featureUnknown);
    setLabel(button.id,name+(label?' · '+label:''));
    if(known)button.setAttribute('aria-pressed',String(flag.selected));
    else button.removeAttribute('aria-pressed');
  }
  reveal.hidden=!view.available||mode?.selected!==true||status.chosen!==false;
  setBlocked(reveal,blocked($('wand-trail')));
  setLabel('trail-state',status.message);
  $('trail-state').hidden=false;
  power.hidden=false;
  setBlocked(power,!mode?.canToggle||featureBusy||featureUnknown);
  const selected=view.available?mode?.selected:undefined;
  setLabel('wand-power',typeof selected==='boolean'?'Power Mode · '+(selected?'On':'Off'):'Power Mode');
  if(typeof selected==='boolean')power.setAttribute('aria-pressed',String(selected));
  else power.removeAttribute('aria-pressed');
  const needsWiring=view.live&&flexibleWiring(actions?.versions?.firmware)&&!actions?.features?.wiring&&!actions?.buttonCheck?.active;
  setLabel('motion-notice',needsWiring?(actions?.buttonCheck?.recoverable?'Previous button setup is ready to review. Choose Review previous setup to check it, or Set up buttons to start again.':view.motionNotice||'Choose Set up buttons to match the wires on this Wand.'):view.motionNotice);
  renderSensorRate(sensorRateView(actions,view),featureBusy||featureUnknown);
  setBlocked($('feature-reset'),!view.available||featureBusy||featureUnknown);
  $('feature-rates').hidden=false;
  if($('feature-rates').textContent!==view.rates)$('feature-rates').textContent=view.rates;
  if(key===renderedFeatures){renderDelay(view);return;}
  renderedFeatures=key;
  setLabel('feature-freshness',view.summary);
  // Keep focus and text selection across telemetry updates. Reorder only
  // when compiled defaults arrive or the connected controller changes.
  const main=[],more=[],older=[],bad=[];
  const updateAges=featureNodes.size!==view.flags.length;
  const previousSky=skyCanvas?.wandOuterLevels?.();
  for(const flag of view.flags){
    const node=featureNodes.get(flag.id)??createFeatureCard(flag);node.flag=flag;visuals?.sync(node);
    const {card,label,value,baseline,note,button,trial,reason}=node;
    card.dataset.state=flag.state;
    if(node.timing&&flag.delay)for(const update of node.timing)update(flag.delay);
    const help=cardHelp(flag);
    if(activeHint===button||activeHint===value||(dialogBinding?.node===node&&dialogBinding.button===activeHint))
      showFeatureHint(activeHint,switchHint(flag));
    if(activeHint===node.info)showFeatureHint(node.info,linkedHelp(flag),flagLinks(flag));
    const disabled=!flag.canToggle||featureBusy||featureUnknown;
    const selected=view.available?flag.selected:undefined;
    const hasSelection=typeof selected==='boolean';
    (flag.large?main:flag.bad?bad:flag.older?older:more).push(card);
    if(node.zero){
      const zero=view.calibration;
      renderOffset(zero);
      const stamp=zero?.savedAt&&Number.isFinite(zero.savedAt)?new Date(zero.savedAt*1000):null;
      const when=stamp?'Saved '+stamp.toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'';
      const values=zero?.zeroDps.map((v,i)=>'XYZ'[i]+' '+v.toFixed(3)).join('   ');
      const line=zero?['Gyro offsets (°/s)',when].filter(Boolean).join(' · ')+'\n'+values:'';
      if(node.zero.textContent!==line)node.zero.textContent=line;
      node.zero.hidden=!line;
      card.classList.toggle('calibrating',view.live && actions?.features?.deskCalibration?.phase==='checking');
    }
    if(flag.state!=='unknown'||!label.textContent)label.textContent=flag.label;
    value.textContent=hasSelection?(selected?'On':'Off'):flag.state[0].toUpperCase()+flag.state.slice(1);
    baseline.textContent=typeof flag.defaultValue==='boolean'?(flag.defaultValue?'Default on':'Default off'):'';
    if(note.textContent!==flag.note)note.textContent=flag.note;
    node.info.setAttribute('aria-label','About '+label.textContent);
    button.setAttribute('aria-label',savedControl(flag.setting)?label.textContent+' · Saved in Settings':`${label.textContent} for this session`);
    if(hasSelection)button.setAttribute('aria-pressed',String(selected));
    else button.removeAttribute('aria-pressed');
    // Preserve keyboard focus through a pending receipt. The shared request
    // guard also blocks duplicate changes while the receipt is pending.

    setBlocked(button,disabled);
    trial.hidden=!hasSelection||!flag.sessionOnly;
    trial.textContent=trial.hidden?'':value.textContent+' this session';
    trial.classList.toggle('differs',!trial.hidden&&typeof flag.defaultValue==='boolean'&&selected!==flag.defaultValue);
    reason.textContent=flag.state==='inactive'&&hasSelection?'Inactive'+(flag.selected&&view.live&&flag.reason?' · '+flag.reason:''):'';
    button.setAttribute('aria-description',[baseline.textContent,trial.textContent,...help.slice(1)].filter(Boolean).join('. '));
    if(flag.version&&!node.syncVersion)node.syncVersion=versionControl(card,()=>node.flag);
    node.syncVersion?.();
    if(node.input){node.input.disabled=disabled;if(document.activeElement!==node.input)node.input.value=flag.parameter.value??'';}
  }
  if(previousSky!==skyCanvas?.wandOuterLevels?.())skyCanvas.dispatchEvent(new Event('wand-outer-levels'));
  renderDelay(view);
  if(updateAges)refreshAges();
  const reset=$('feature-reset');
  reset.setAttribute('aria-description',resetHelp().join(' '));
  if(activeHint===reset)showFeatureHint(reset,resetHelp());
  // One flag can be named on several cards and in open help. Update them all
  // from the same receiver state, after every card exists.
  document.querySelectorAll('.flag-link,.flag-group').forEach(syncFlagLink);
  refreshDialogControl();
  refreshChoices();refreshBannerTest();
  if(!movingPin)applyPins(main);
  orderCards($('feature-flags-compact'),[...more,$('older-flags'),...older,$('bad-flags'),...bad]);
  filterFeatures();
  if(!$('feature-processing').children.length)$('feature-processing').append(...view.processing.map(text=>{const row=document.createElement('li');row.textContent=text;return row;}));
}

function render(){
  const now=performance.now(),fresh=state.fresh(now),firmware=labelFirmware(state.latest?firmwareNumber(state.latest):null,pins.latest!==null,lastKnownFirmware);
  renderFeatures(now);
  // Firmware 14 moved the mouse button to D6; label pins from the packet's firmware.
  if(firmware<15)setLabel('pin-summary',`XIAO nRF52840 Sense \u00b7 left to right: ${BUTTONS.map(b=>`${b.name} ${buttonPin(b,firmware,activePositions())}`).join(' \u00b7 ')}`);
  const hideLegacy=firmware>=15||(localMode&&firmware===null);
  document.querySelector('[data-section=switches]').hidden=hideLegacy;
  $('count-note').hidden=hideLegacy||!localMode;
  for(const b of BUTTONS)document.querySelector(`[data-key="${b.key}"] .pin`).textContent=`${buttonPin(b,firmware,activePositions())} \u00b7 ${b.role}`;
  renderR58(now,firmware);
  if(visuals&&!document.hidden)visuals.tick(()=>liveSample(now,firmware),
    fresh&&actions?.available&&actions.connected&&actions.ready&&now-actionsReceived<3000
      ?(state.latestMotion?pins.rows:true):false);
  const update=localMode&&firmwareUpdateView(actions,now-actionsReceived);
  renderHardware(update);
  // Pin layout inference is not a verified firmware version after a cold load.
  const versions=versionLabels({firmware:state.latest?firmwareNumber(state.latest):lastKnownFirmware,fresh,source:state.source,receiver:actions?.available?actions.versions:null,schema:state.latest?.schema});
  const technical=technicalVersionLabels({receiver:actions?.available?actions.versions:null,schema:state.latest?.schema});
  const technicalRow=$('technical-versions');
  if(technicalRow.textContent!==technical.join(''))technicalRow.replaceChildren(...technical.map(text=>{const item=document.createElement('span');item.textContent=text;return item;}));
  setLabel('debug-version',debugVersion(pageRevision,now-lastRevisionAt<3000?serverRevision:now>4000?false:null,document.documentElement.dataset.debugBuild));
  const versionRow=$('versions');
  if(versionRow.textContent!==versions.join(''))versionRow.replaceChildren(...versions.map(text=>{const item=document.createElement('span');item.textContent=text;return item;}));

  document.body.classList.toggle('stale',!fresh);
  if(update){
    setLabel('source',update.label);
    $('source').className=update.failed?'pill problem':'pill demo';
    setLabel('freshness',update.detail);
  }else{
    setLabel('source',state.connected?`${state.source}${state.source==='Demo'?' · simulated':fresh?' · live':' · waiting'}`:'Not connected');$('source').className=`pill ${state.connected?(state.source==='Demo'?'demo':fresh?'live':''):''}`;
    setLabel('freshness',fresh?`${Math.round(now-state.received)} ms since last packet`:state.connected?(state.latest?'No recent readings':'Waiting for a wand packet'):'Waiting for a connection');
  }
  for(const b of BUTTONS){const card=document.querySelector(`[data-key="${b.key}"]`),pressed=fresh?state.latest.buttons[b.key]:null;card.classList.toggle('pressed',pressed===true);card.querySelector('[data-state]').textContent=pressed===null?'Unknown':pressed?'Pressed':'Released';card.querySelector('[data-level]').textContent=pressed===null?'No current reading':pressed?'LOW · joined to GND':'HIGH · pull-up';const count=localMode&&state.latest?.presses?state.latest.presses[b.key]:state.counts[b.key];card.querySelector('[data-count]').textContent=count;card.querySelector('[data-count]').parentElement.lastChild.textContent=count===1?' press':' presses';}
  for(const [id,keys] of [['gyro-values',['gx','gy','gz']],['accel-values',['ax','ay','az']]]){
    const reading=id==='gyro-values'?state.latestGyro:state.latestAccel;
    document.querySelectorAll(`#${id} b`).forEach((el,i)=>{
      el.textContent=fresh&&reading?reading.imu[keys[i]].toFixed(3):'—';
    });
  }
  const note=state.latestGyro?.gyroZero?'This view can drift after calibration. Zero view resets the illustration only.':'This view can drift. Zero view resets the illustration only.';
  if($('orientation-note').textContent!==note)$('orientation-note').textContent=note;
  if(fresh){const [x,y,z]=state.orientation;rotateView(state.pose);setLabel('angles',`X ${x.toFixed(2)}° · Y ${y.toFixed(2)}° · Z ${z.toFixed(2)}°`);}else{setLabel('angles','X —° · Y —° · Z —°');}
  plot('gyro-chart',['gx','gy','gz'],now,fresh);plot('accel-chart',['ax','ay','az'],now,fresh);
  setLabel('gyro-note',fresh&&state.gyroReceived!==null&&now-state.gyroReceived<1500?`Raw gyro readings · last ${MOTION_WINDOW_MS/1000} seconds`:'Last readings · no fresh data');
  $('packets').textContent=`${state.total} packets`;$('rate').textContent=fresh?`${state.rate(now).toFixed(1)} packets/s`:'—';$('rejected').textContent=`${state.invalid} / ${state.duplicates}`;setBlocked($('export'),!state.frames.length);
  const events=activityEvents(state.events,localMode&&firmware>=14?activityPins:[]);
  renderActivity(events);
  if(localMode&&restoring)restoreDebug();
  if(localMode&&pendingFeature&&!restoring)followFeatureLink();
}

function activityItem(event){
  const li=document.createElement('li'),rows=activityPresentation(event);
  for(const [index,row] of rows.entries()){
    const line=document.createElement('div'),detail=document.createElement('span');
    if(row.pin){
      const pin=document.createElement('strong');
      pin.className='event-pin';pin.textContent=row.pin;line.append(pin);
    }
    if(row.transition){
      const transition=document.createElement('b');
      transition.textContent=row.transition;detail.append(transition,' · ');
    }
    detail.append(row.label);line.append(detail);
    if(!index){
      const time=document.createElement('time');
      time.textContent=reportTime(event.now);line.append(time);
    }
    li.append(line);
  }
  if(rows.length>1){
    const note=document.createElement('small');
    note.textContent='Same report · edge order unknown';li.append(note);
  }
  return li;
}

// Keep rows and the reading position when someone scrolls back to compare
// pins. Only follow incoming activity when already at the newest report.
function renderActivity(events){
  if(events.length===displayedEvents.length&&events.every((event,i)=>event===displayedEvents[i]))return;
  const list=$('events'),keep=new Set(events);
  const edge=list.getBoundingClientRect().top;
  const anchor=list.scrollTop>0&&[...list.children].find(row=>row.getBoundingClientRect().bottom>edge);
  const top=anchor&&anchor.getBoundingClientRect().top;
  if(!displayedEvents.length)list.replaceChildren();
  for(const event of displayedEvents)if(!keep.has(event)){
    eventNodes.get(event).remove();
    eventNodes.delete(event);
  }
  for(const [index,event] of events.entries()){
    if(eventNodes.has(event))continue;
    const row=activityItem(event);
    eventNodes.set(event,row);
    list.insertBefore(row,list.children[index]??null);
  }
  if(!events.length){
    const empty=document.createElement('li');
    empty.textContent='No button changes received.';list.append(empty);
  }
  displayedEvents=events;
  if(anchor?.isConnected)list.scrollTop+=anchor.getBoundingClientRect().top-top;
}

// Keep the pinned Debug tab usable through a receiver replacement. Remember
// view state only, never hardware actions or settings. A stale document can
// attempt a given bundle just once, even if a cache returns the old page.
const pageRevision=document.documentElement.dataset.debugRevision;
let serverRevision=null,lastRevisionAt=-Infinity;
let previousReader=null,actionsEpoch=0,restoring=localMode?history.state?.wandDebug:null;
let pendingRevision=null,showedUpdateAt=0,lastEditAt=-Infinity,navigating=false;
document.addEventListener('input',()=>{lastEditAt=performance.now()});
const updateNotice=$('debug-update'),reloadButton=$('debug-reload'),reloadView=$('reload-view');
// Version changes get a room of their own. No animation timer can hold
// up navigation, a settings write or input. Repeated live samples and
// ordinary Reload do not start it. Continue a short transition across reload.
let finishRoom=null,roomDeadline=0,shownRevision=null;
function showUpdateRoom(revision,until=Date.now()+4300){
  if(!localMode||still()||!revision||revision===shownRevision||actions?.features?.settings?.values?.updateRoom===false)return;
  const left=Math.min(4300,until-Date.now());
  if(!(left>0))return;
  finishRoom?.();
  shownRevision=revision;roomDeadline=Date.now()+left;
  const host=document.createElement('div');
  host.className='update-gallery';host.setAttribute('aria-hidden','true');
  document.querySelector('.observatory')?.before(host);
  if(!host.isConnected)return;
  const root=document.documentElement;
  root.setAttribute('data-updating-sky','');
  document.dispatchEvent(new Event('wand-room-change'));
  let dispose,done=false;
  const close=()=>{
    if(done)return;
    done=true;clearTimeout(timer);
    window.removeEventListener('pagehide',close);
    try{dispose?.()}finally{
      host.remove();root.removeAttribute('data-updating-sky');finishRoom=null;
      document.dispatchEvent(new Event('wand-room-change'));
    }
  };
  const timer=setTimeout(close,left);
  window.addEventListener('pagehide',close);
  finishRoom=close;
  import('./update-room.mjs').then(({createUpdateRoom})=>{
    if(!done)dispose=createUpdateRoom(host);
  }).catch(()=>{ /* Glossy white CSS fallback. Reload must still work. */ });
}
const changingSettings=()=>featureBusy||actionsBusy||!!document.querySelector('dialog[open]');
// Never write form values to the Receiver while recovering the page.
// Each tab owns its own navigation state, including the current search.
let checkingPage=false,retryAfter=0,failedRevision=null;
function saveView(data){
  try{history.replaceState(data,'');return true;}catch{return false;}
}
async function reloadDebug(button=null){
  if(navigating||checkingPage||changingSettings())return;
  const target=pendingRevision;
  if(localMode){
    checkingPage=true;
    try{
      const response=await fetch('/index.html',{cache:'no-store',signal:AbortSignal.timeout(2400)});
      const html=await response.text();
      const latest=html.match(/data-debug-revision="([a-f0-9]{24})"/)?.[1];
      if(!response.ok||!latest||target&&latest!==target)throw Error();
    }catch{
      retryAfter=performance.now()+4000;
      if(button)showFeatureHint(button,['Waiting for Wand Receiver. This view will reconnect automatically.']);
      return;
    }finally{checkingPage=false;}
    // A control can change during the preflight. Never interrupt a write,
    // an open demo or a pin drag, even when a new version has arrived.
    if(navigating||target!==pendingRevision||changingSettings()||
        (!button&&(performance.now()-lastEditAt<4000||document.querySelector(':active'))))return;
  }
  const wandDebug={updatingUntil:target?roomDeadline:0,revision:target??pageRevision,x:scrollX,y:scrollY,focus:document.activeElement?.id,
    sections:sectionState(),
    graph:document.querySelector('.graph-selected')?.dataset.feature,
    filter:$('flag-filter').value,descriptions:$('flag-descriptions').checked};
  if(!saveView({...history.state,wandDebug})&&!button){
    failedRevision=target;return;
  }
  navigating=true;
  const retry=history.state?.wandRetry===target;
  // Keep this page usable when navigation never commits. Only one
  // automatic retry can follow a stalled navigation to a given release.
  const recover=()=>{
    if(!navigating)return;
    navigating=false;
    window.stop();
    if(target&&!retry&&target===pendingRevision&&history.state?.wandDebug?.revision===target){
      const {wandDebug,...other}=history.state;
      if(!saveView({...other,wandRetry:target}))failedRevision=target;
      showedUpdateAt=performance.now();
    }
  };
  setTimeout(recover,5000);
  try{location.reload()}catch{recover()}
}
for(const button of [reloadButton,reloadView])button.addEventListener('click',()=>reloadDebug(button));
function refreshDebug(response){
  const revision=response.headers.get('X-Wand-Debug'),reader=response.headers.get('X-Wand-Reader');
  serverRevision=revision;lastRevisionAt=performance.now();
  const stale=pageRevision && revision && pageRevision!==revision;
  if(stale && revision!==pendingRevision){
    showedUpdateAt=performance.now();
    if(!changingSettings())showUpdateRoom(revision);
  }
  if(finishRoom&&actions?.features?.settings?.values?.updateRoom===false)finishRoom();
  pendingRevision=stale?revision:null;
  updateNotice.hidden=!stale;
  setBlocked(reloadView,changingSettings());setBlocked(reloadButton,changingSettings());
  // Keep polling through a stalled navigation. A failed automatic attempt
  // leaves Reload available, without repeatedly navigating the same tab.
  const action=debugRefresh({page:pageRevision,revision,previousReader,reader,
    attempted:failedRevision===revision?failedRevision:history.state?.wandDebug?.revision,
    busy:blocked(reloadButton)||performance.now()<retryAfter||
      (performance.now()-showedUpdateAt<12000&&(!!pinnedHint||!!pinnedBias||!window.getSelection()?.isCollapsed))||
      performance.now()-showedUpdateAt<4000 || !!document.querySelector(':active') ||
      performance.now()-lastEditAt<4000});
  previousReader=reader;
  if(action==='reload')reloadDebug();
  if(action==='baseline'){
    // A new reader can already have higher cursors and the same session ID.
    // Fetch only its current baseline. Never replay pre-reconnect edges.
    localSession=null;localCursor=inputCursor=-1;lastKnownFirmware=null;
    state.reset('None');pins.reset();activityPins.clear();actionsEpoch++;
    actions=null;renderedProfile=renderedFeatures=gpioKey=null;
    loadR58Profile();
    return true;
  }
  return false;
}
function restoreDebug(){
  if(!restoring || !localMeta || !keyPositions || !actions)return;
  const view=restoring;restoring=null;
  if(view.updatingUntil && view.revision===pageRevision)showUpdateRoom(pageRevision,view.updatingUntil);
  // A newer version may have landed while the browser was navigating.
  const {wandDebug,wandRetry,...other}=history.state;
  if(view.revision===pageRevision)saveView(other);
  if(lastEditAt!==-Infinity)return;
  // Older releases saved booleans by position. The delay breakdown
  // inserted ahead of More must never move the search into Battery.
  const legacy=['battery','more','processing','input-details','history','technical'];
  if(view.open?.length===7)legacy.unshift('delay-budget');
  const saved=view.sections??Object.fromEntries(legacy.map((k,i)=>[k,view.open?.[i]]));
  restoreSections(saved);
  $('flag-filter').value=view.filter;
  $('flag-descriptions').checked=view.descriptions;
  $('feature-flags-compact').classList.toggle('expanded',view.descriptions);
  filterFeatures();
  if(view.graph){
    if(visuals)visuals.restoreSelection(view.graph);
    else pendingGraph=view.graph;
  }
  if(view.focus)$(view.focus)?.focus({preventScroll:true});
  window.scrollTo({left:view.x,top:view.y,behavior:'instant'});
}

if(localMode)$('dashboard-mode').textContent='Wand Receiver manages the connection automatically.';
support();render();setInterval(render,100);
if(localMode)import('./feature-visuals.mjs').then(({instruments})=>{
  visuals=instruments(controlHint,dialogControl);
  for(const {node,slot} of visualCards.values())visuals.attach(slot,node);
  if(pendingGraph){visuals.restoreSelection(pendingGraph);pendingGraph=null}
}).catch(error=>console.warn('Feature previews unavailable',error));

// Local bridge mode is enabled only by the opt-in local hardware server.
// Close, hide or scroll past both views to stop renewing the three-second
// firmware lease. Multiple local views share the Receiver's rate limit.
let nextProbe=0;
function watchButtonActivity(now){
  if(now<nextProbe||document.hidden||!actions?.ready||!actions?.features?.restMouse||
     !(actions.versions?.firmware>=33)||actions.buttonCheck?.setup)return;
  const token=actions.wandSelection?.options?.find(row=>row.active)?.token;
  if(!token)return;
  const visible=node=>{
    if(node.tagName==='DETAILS'&&!node.open)return false;
    const box=node.getBoundingClientRect();
    return box.height>0&&box.width>0&&box.bottom>0&&box.top<window.innerHeight;
  };
  if(!visible($('button-activity-feed'))&&!visible($('raw-gpio')))return;
  nextProbe=now+1000;
  fetch('/api/button-activity',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(1000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({token})}).catch(()=>{});
}
async function pollLocal(){
  try{
    const requestedInputCursor=inputCursor;
    const response=await readDebug(`/api/wand?after=${localCursor}&inputs_after=${inputCursor}`);
    if(!response.ok)throw Error('Reader unavailable');
    const meta=await response.json();if(meta.bridge!=='wand-local-v1')throw Error('Unexpected reader');
    if(refreshDebug(response)){setTimeout(pollLocal,150);return;}
    localMeta=meta;const now=performance.now();
    // A restarted reader can reuse a session number but resets its cursor.
    if(meta.cursor<localCursor){latestUsage=null;localSession=null;inputCursor=-1;pins.reset({keepHistory:true});}
    if(meta.transport && (meta.session!==localSession || state.source!==meta.transport)){state.connect(meta.transport,true);localSession=meta.session;latestUsage=null;pins.reset();state.event(`${meta.transport} connection · new baseline`,now,'connection');}
    for(const row of meta.packets){if(row.session===meta.session)state.accept(row.packet,now-row.age_ms);}
    // Keep one snapshot for the existing graph reader. No per-flag listeners.
    const last=meta.packets.at(-1);
    if(last?.session===meta.session&&last)latestUsage={session:last.session,time:now-last.age_ms,value:last.usage};
    localCursor=meta.cursor;
    const known=state.latest?firmwareNumber(state.latest):null;
    if(known!==null){if(known!==pins.firmware)activityPins.clear();lastKnownFirmware=known;}
    pins.calibration=activePositions();
    pins.setFirmware(known);
    pins.normallyOpenMouse=pins.calibration?.mouse===actions?.features?.normallyOpenMouse?pins.calibration?.mouse:null;
    pins.restMouse=pins.normallyOpenMouse?actions.features.restMouse:null;
    watchButtonActivity(now);
    // Firmware 14 pin reports have their own cursor. A restarted bridge starts
    // again from 0; ask for its latest report instead of waiting for new ids.
    const inputs=meta.inputs;
    if(inputs&&Number.isInteger(inputs.cursor)){
      if(inputs.cursor<inputCursor){inputCursor=-1;pins.reset({keepHistory:true});activityPins.clear();}
      else{
        for(const row of inputs.rows??[]){
          if(!(row.id>inputCursor))continue;
          try{
            // Keep all monitored pins in Button activity, even with Wand
            // actions paused or no key assigned. Never infer a pin from a label.
            const changes=pins.accept(row.levels,now-row.age_ms,row.id);
            for(const pin of Object.keys(pins.latest??{}))activityPins.add(pin);
            if(changes.length)state.addEvent({source:'pin',now:pins.received,changes});
          }catch{++state.invalid;}
          inputCursor=row.id;
        }
        if(inputCursor<0&&requestedInputCursor<0)inputCursor=inputs.cursor;
      }
    }
    if(['searching','usb_error','bluetooth_error','bootloader','ambiguous','disabled'].includes(meta.status))state.disconnect();
    else if(meta.transport)state.connected=true;
    notice(firmwareUpdateView(actions,performance.now()-actionsReceived)||meta.status==='live'?'':meta.message,meta.status.endsWith('error')?'problem':'');
    support();
  }catch{localMeta=null;support();state.disconnect();notice('The local reader is unavailable. Retrying the connection…','problem');}
  setTimeout(pollLocal,150);
}
if(localMode){notice('Looking for the connected Sense through the local reader…');pollLocal();}

// Ethan's debug pause: Wand Receiver owns the state. The page shows only what
// the receiver reports and never assumes a request worked. Every tab polls the
// same state; closing a tab never resumes actions.

// Selecting a row only inspects it. The checkmark follows the verified
// connection, including when a stale second tab tries to switch.
let wandRows='',inspectedWand='',activeWand='';
// Ethan: "assign a different emoji to each wand so I can easily identify it."
// The Receiver chooses it, and sends none when there is only one Wand.
function wandName(row){return [row.emoji,row.name].filter(Boolean).join(' ');}
function currentWand(){
  const rows=actions?.wandSelection?.options??[];
  return rows.find(x=>x.active)??rows.find(x=>x.selected);
}
// Use the same state as native Settings. For older Receivers that only
// send connection facts the compatibility path still distinguishes setup.
function wandState(row){
  if(row.state)return row.state;
  if(!row.active&&!row.selected)return '';
  const update=firmwareUpdateView(actions,performance.now()-actionsReceived);
  if(update&&!update.failed)return 'Updating';
  if(!row.active)return 'Waiting';
  if(actions.buttonCheck?.active)return actions.buttonCheck.setup?'Setting up':'Checking buttons';
  if(actions.paused)return 'Paused';
  if(flexibleWiring(actions.versions?.firmware)&&!actions.features?.wiring)return 'Needs setup';
  if(!actions.ready)return 'Starting';
  return /^Release /.test(actions.wandSelection.note)?'Release to start':'In use';
}
function renderCurrentWand(){
  const badge=$('wand-current'),show=localMode&&(actions?.wandSelection?.options?.length??0)>1;
  if(badge.hidden===show)badge.hidden=!show;
  if(!show)return;
  const row=currentWand(),state=row?wandState(row):'';
  setLabel('wand-current-emoji',row?.emoji??'');
  setLabel('wand-current-name',row?.name??'No Wand selected');
  setLabel('wand-current-state',!row?'Choose one':row.active?[state,row.battery,row.link].filter(Boolean).join(' · '):state==='Waiting'?'Waiting to connect':state);
  badge.toggleAttribute('data-live',state==='In use');
}
function renderWandPicker(){
  renderCurrentWand();
  const picker=actions?.wandSelection, rows=picker?.options??[], root=$('wand-picker'), menu=$('wand-options');
  root.hidden=!localMode||(!rows.length&&!picker?.note);
  if(root.hidden)return;
  const active=rows.find(x=>x.active),name=active?wandName(active):'';
  if(activeWand!==name){activeWand=name;inspectedWand='';wandRows='';}
  const labels=rows.map(row=>[wandName(row),wandState(row),row.battery||'Battery unknown',row.link,row.preferred?'Default':''].filter(Boolean).join(' · '));
  const key=JSON.stringify(rows.map((row,index)=>[row.token,labels[index]]));
  if(wandRows!==key){
    // Every row gets a new token when any Wand connects or drops. Keep the
    // one being looked at, so the list can't jump back in the middle of a choice.
    const previous=inspectedWand?rows.find(x=>wandName(x)===inspectedWand):null;
    menu.replaceChildren(...rows.map((row,index)=>new Option(labels[index],row.token)));
    menu.value=(previous??active??rows.find(x=>x.selected)??rows[0])?.token??'';
    wandRows=key;
  }
  const row=rows.find(item=>item.token===menu.value), busy=actionsBusy||featureBusy||picker.locked;
  if(row?.selected)inspectedWand='';
  const simple=rows.length===1&&rows[0].selected;
  menu.disabled=rows.length<2||actionsBusy;
  $('wand-use').hidden=$('wand-prefer').hidden=simple||!row;
  // Blocked buttons still explain themselves on hover. Disabled ones can't.
  setBlocked($('wand-use'),!!(busy||picker.blocked||!row?.available||row.selected));
  setLabel('wand-use',row?.connected?'Use now':'Reconnect');
  setBlocked($('wand-prefer'),!!(busy||!row?.known));
  setLabel('wand-prefer',row?.preferred?'Clear default':'Make default');
  const current=rows.find(x=>x.active),preferred=rows.find(x=>x.preferred);
  const note=[current&&current!==row?wandState(current)+' — '+[wandName(current),current.battery,current.link].filter(Boolean).join(' · ')+'.':'',
    picker.note||(rows.length>1?(preferred?'When several are plugged in, start with '+wandName(preferred)+'.':'Choose a default for the next time several are plugged in.'):'')].filter(Boolean).join(' ');
  if($('wand-note').textContent!==note)$('wand-note').textContent=note;
}
$('wand-options').addEventListener('change',()=>{
  const row=actions?.wandSelection?.options.find(item=>item.token===$('wand-options').value);
  inspectedWand=row?wandName(row):'';
  renderWandPicker();
});
$('wand-use').addEventListener('click',()=>{
  const token=$('wand-options').value;
  inspectedWand='';wandRows='';
  renderWandPicker();
  buttonRequest({wandChoice:'use.'+token});
});
$('wand-prefer').addEventListener('click',()=>{
  const token=$('wand-options').value, row=actions?.wandSelection?.options.find(item=>item.token===token);
  if(row)buttonRequest({wandChoice:(row.preferred?'clear.':'prefer.')+token});
});
function renderActions(){
  renderWandPicker();
  updateKeys(actions?.features?.settings?.values);
  const button=$('actions'),banner=$('actions-notice'),available=actions?.available===true,paused=available&&actions.paused===true;
  button.hidden=!localMode;
  setBlocked(button,actionsBusy||!available||!!actions?.buttonCheck?.pauseReason);
  const check=actions?.buttonCheck,checkButton=$('button-check');checkButton.hidden=!localMode;
  setBlocked(checkButton,actionsBusy||featureBusy||!available||!actions?.connected||!check||!!check.saving);
  const learning=check?.active&&check.setup;
  const flexible=flexibleWiring(actions?.versions?.firmware);
  $('setup-optional').hidden=!flexible;
  $('setup-top').parentElement.hidden=flexible;
  $('setup-old').hidden=flexible;
  $('setup-flexible').hidden=!flexible;
  if(flexible&&!check?.active&&!actions?.features?.wiring)setBlocked(checkButton,true);
  setLabel('button-check',learning?'Cancel setup':check?.active?'Cancel button check':'Check buttons');
  const offer=localMode&&!!directWiring(actions?.versions?.firmware)&&!!check&&!check.active;
  $('button-setup').hidden=!offer;
  $('setup-recover').hidden=!offer||!check?.recoverable;
  setBlocked($('setup-recover'),!offer||!check?.recoverable||actionsBusy||featureBusy||!actions?.ready||!actions.connected);
  setBlocked($('button-setup'),actionsBusy||!actions?.ready||!actions.connected);
  if(!offer)showSetup(false);
  setBlocked($('setup-start'),!offer||actionsBusy||featureBusy||!actions?.ready||!actions.connected);
  setBlocked($('setup-close'),actionsBusy);
  $('setup-top').disabled=$('setup-upper').disabled=actionsBusy||featureBusy;
  $('setup-save').hidden=!learning||!check.canSave;
  setBlocked($('setup-save'),actionsBusy||featureBusy||!actions?.ready||!actions.connected||!!check?.blocked);
  $('button-check-panel').hidden=!check||check.phase==='idle'||!$('setup-options').hidden;
  if(check){
    setLabel('button-check-title',check.setup?'Button setup':'Button check');
    const message=check.setup?(learning?`Wand actions paused · ${check.blocked||check.instruction}`:
      check.phase==='saved'?'Button layout saved for this Wand. Previous pause setting restored.':
      check.phase==='saveFailed'?'The Wand didn’t confirm the layout. Check the D numbers before trying again.':
      check.phase==='timedOut'?'Setup expired. Review the previous setup if available, or set up the buttons again.':
      'Setup ended. Check the layout when the Wand is connected.'):
      check.active?`${check.completed} / ${check.total} checked · Wand actions paused. Press and release each key, click the mouse button and touch the pad. Finishes when every control is released.`:check.phase==='complete'?'All controls checked. Previous pause setting restored.':check.phase==='timedOut'?'Button check timed out after 3 minutes. Previous pause setting restored.':check.phase==='pauseChanged'?'Button check ended. Your latest pause choice is active.':`Button check ${check.phase}. Previous pause setting restored.`;
    setLabel('button-check-state',message);
    const container=$('button-check-inputs'),signature=JSON.stringify([check.phase,!!check.setup,!!check.active,check.inputs]);
    if(container.dataset.readings!==signature){
      container.dataset.readings=signature;
      container.replaceChildren();
      if(!check.setup||learning||check.phase==='saved'||check.phase==='saveFailed')for(const input of check.inputs??[]){
        const row=document.createElement('span');row.dataset.checkPin=input.pin;
        row.textContent=`${input.complete?'✓':'○'} ${input.label} · ${input.pin}`;
        row.classList.toggle('complete',input.complete);container.append(row);
      }
    }
  }

  setLabel('actions',learning?'Paused for setup':paused?'Resume':'Pause wand actions');
  const pauseText=banner.querySelector('span');
  const why=check?.pauseReason||'Readings and any current recording continue.';
  if(pauseText&&pauseText.textContent!==why)pauseText.textContent=why;
  const actionLabel=learning?'Paused for setup':paused?'Resume wand actions':'Pause wand actions';
  if(button.getAttribute('aria-label')!==actionLabel)button.setAttribute('aria-label',actionLabel);
  button.classList.toggle('primary',paused);

  if(banner.hidden===paused)banner.hidden=!paused;
  // A failed request should never hide the last confirmed pause state.
  if(actionsProblem&&Date.now()>actionsProblemUntil)actionsProblem='';
  if($('actions-error').hidden===!!actionsProblem)$('actions-error').hidden=!actionsProblem;
  setLabel('actions-error',actionsProblem);
  // The receiver's actual pointer conversion, so readings are compared knowingly.
  $('pointer-row').hidden=!localMode;
  // Ethan's battery readout: the receiver's voltage estimate, its age and the
  // charger flag only (model.mjs batteryHeader/batteryCard).
  const battery=available?actions.battery:null,connected=available&&actions.connected===true;
  $('battery').hidden=!localMode;$('battery').classList.toggle('stale',!batteryLive(battery,connected));
  setLabel('battery',batteryHeader(battery,connected));
  const charge=Number.isFinite(battery?.percent)?Math.min(100,Math.max(0,battery.percent)):0;
  $('battery').style.setProperty('--charge',charge+'%');
  batteryView.update(actions?.batteryHistory,actionsBusy||featureBusy,actions?.connected);
  // R58 battery card: the bought pack from the published record, then the same estimate.
  // Only the local reader has the receiver's estimate, so the card stays hidden in the
  // browser's own USB or Bluetooth mode (renderActions runs only in local mode).
  $('battery-card').hidden=!localMode;
  const card=batteryCard(battery,connected);
  for(const [key,text] of Object.entries(card)){const cell=document.querySelector(`[data-battery="${key}"]`);if(cell.textContent!==text)cell.textContent=text;cell.classList.toggle('unknown',text==='Unknown');}
  const pack=packLine(r58Profile?.battery);$('battery-pack').hidden=!pack;setLabel('battery-pack',pack);
  setLabel('pointer-path',!available?'Unknown':actions.pointerPath==='direct'?'Sense':actions.pointerPath==='tuned'?(actions.features?.device==='sense'?'Sense · filtered':'Puck tuning'):'Unknown');
}
async function changeLogging(enabled){
  if(actionsBusy||featureBusy||!actions?.batteryHistory)return false;
  actionsBusy=true;
  ++actionsEpoch;
  renderActions();
  try{
    const response=await fetch('/api/battery-history',{method:'POST',signal:AbortSignal.timeout(6000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})});
    if(!response.ok)return false;
    const result=await response.json();
    if(!result.confirmed||result.error||result.state?.batteryHistory?.enabled!==enabled)return false;
    ++actionsEpoch;
    actions=result.state;actionsReceived=performance.now();
    return true;
  }catch{return false;}
  finally{actionsBusy=false;renderActions();}
}
async function pollActions(){
  const epoch=actionsEpoch;
  try{
    const response=await readDebug('/api/actions'),next=response.ok?await response.json():null;
    if(epoch===actionsEpoch){actions=next;actionsReceived=performance.now();}
  }catch{if(epoch===actionsEpoch)actions=null;}
  setTimeout(pollActions,1000);renderActions();
}
// Keep setup opt-in. Opening the panel, testing and cancelling never
// replace a working layout. Save confirms only the Receiver’s own readings.
function setupNote(){
  if(flexibleWiring(actions?.versions?.firmware)){
    setLabel('setup-note','Use a separate mouse or trackpad to save. The Wand remembers the layout when unplugged.');return;
  }
  setLabel('setup-note',$('setup-top').checked?
    'Add top left for screenshots and top right for the current app menu. Use a separate mouse or trackpad to save.':
    'Saving turns off the two top keys. Hold the mouse button and press bottom left for the current app menu or bottom right for a screenshot. Use a separate mouse or trackpad to save.');
}
function showSetup(open){
  $('setup-options').hidden=!open;
  $('button-setup').setAttribute('aria-expanded',String(open));
  if(open){$('setup-top').checked=false;$('setup-upper').value='three';setupNote()}
}
$('button-setup').addEventListener('click',()=>{showSetup($('setup-options').hidden);renderActions()});
$('setup-top').addEventListener('change',setupNote);
$('setup-close').addEventListener('click',()=>{showSetup(false);renderActions()});
$('setup-recover').addEventListener('click',()=>buttonRequest({setupButtons:'recover'}));
$('setup-start').addEventListener('click',()=>buttonRequest({setupButtons:flexibleWiring(actions?.versions?.firmware)?$('setup-upper').value:$('setup-top').checked?'five':'three'}));
$('setup-save').addEventListener('click',()=>buttonRequest({setupButtons:'save'}));
$('button-check').addEventListener('click',()=>buttonRequest({checking:!actions?.buttonCheck?.active}));
async function buttonRequest(request){
  if(actionsBusy||featureBusy||(request.wandChoice?!actions?.available:(!actions?.buttonCheck||!actions.connected||
    (request.setupButtons==='recover'&&!actions.buttonCheck.recoverable)||
    (request.setupButtons==='save'&&(!actions.buttonCheck.canSave||!!actions.buttonCheck.blocked))||
    (request.checking!==undefined&&!!actions.buttonCheck.saving))))return;
  actionsBusy=true;++actionsEpoch;actionsProblem='';renderActions();
  try{
    const response=await fetch('/api/actions',{method:'POST',signal:AbortSignal.timeout(request.setupButtons==='save'?9500:6000),cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
    const result=await response.json().catch(()=>null);
    if(result&&typeof result.available==='boolean'){++actionsEpoch;actions=result;actionsReceived=performance.now()}
    if(!result?.confirmed){actionsProblem=result?.reason||'The Receiver didn’t confirm this request. Check the selected Wand and connection.';return}
    if(request.setupButtons==='save'&&result.buttonCheck?.phase!=='saved'){
      if(result.buttonCheck?.active)actionsProblem='Still waiting to save. Release the controls, finish any recording and try again.';
      else if(!result.buttonCheck||result.buttonCheck.phase==='idle')actionsProblem='Setup ended before saving. Start setup again.';
    }
    else if(request.setupButtons&&request.setupButtons!=='save'&&!result.buttonCheck?.active)actionsProblem='Setup needs an idle Wand. Close the menu and finish any recording or calibration first.';
    else if(request.checking===true&&!result.buttonCheck?.active)actionsProblem='Button check needs a ready Wand with saved buttons.';
  }catch{actionsProblem='Wand Receiver didn’t confirm the request. Check the current state before trying again.'}
  finally{if(actionsProblem)actionsProblemUntil=Date.now()+6000;actionsBusy=false;renderActions()}
}
$('actions').addEventListener('click',async()=>{
  if(actionsBusy||actions?.available!==true||actions.buttonCheck?.pauseReason)return;
  actionsBusy=true;++actionsEpoch;actionsProblem='';renderActions();
  try{
    const response=await fetch('/api/actions',{method:'POST',signal:AbortSignal.timeout(6000),cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({paused:actions.paused!==true})});
    const value=await response.json().catch(()=>null);
    if(value&&typeof value.available==='boolean'){++actionsEpoch;actions=value;actionsReceived=performance.now();}
    if(!value?.confirmed){actionsProblem=value?.reason||'The Receiver didn’t confirm the request. Check the connection and the action status above.';actionsProblemUntil=Date.now()+6000;}
  }catch{actionsProblem='Couldn’t reach the Receiver. Check the Wand action status before trying again.';actionsProblemUntil=Date.now()+6000;}
  finally{actionsBusy=false;renderActions();}
});
// The R58 record (pack ratings) changes only when the repository does; fetch it once.
async function loadR58Profile(){try{const response=await readDebug('/api/r58');r58Profile=response.ok?await response.json():null;}catch{r58Profile=null;}renderActions();}
if(localMode){pollActions();loadR58Profile();}

window.addEventListener('pagehide',()=>{++generation;closeCurrent();});

// Reach this only once the controls and their recovery handlers exist.
if(localMode){
  document.documentElement.dataset.debugReady='true';
  if(history.state?.wandStartup){const {wandStartup,...rest}=history.state;saveView(rest);}
}
