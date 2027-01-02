import {runInNewContext} from 'node:vm';
// Check raw telemetry, display precision and connection state without opening hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {featureAge,firmwareUpdateView,versionLabels,activityPresentation,connectionLabels,WandState,validatePacket,LineFramer,BUTTONS,motionPlotLimit,MOTION_WINDOW_MS,hasSensorAxis,firmwareNumber,buttonPin,labelFirmware,R58_INPUTS,R58_TRACE_ORDER,PinReports,PIN_REPORT_STALE_MS,TIMELINE_MS,clickState,traceSegments,validatePinReport,batteryLive,batteryHeader,batteryCard,packLine,REPLACEMENT_INPUTS,inputsForFirmware,contactsForFirmware,rawGPIO,activityEvents,validateKeyPositions} from '../hardware/xiao-wand-dashboard/model.mjs';
import {openSerial,openBluetooth,UART_SERVICE,UART_TX} from '../hardware/xiao-wand-dashboard/transports.mjs';
import {versionName,gyroOffsetArrow,receiverFeatures,pinnedOrder,restorePins,savePins,movePin,movedToMore,experimentHelp,impactHint} from '../hardware/xiao-wand-dashboard/model.mjs';
const packet=(seq=1,ms=20)=>({schema:1,sensor:'wand',seq,ms,buttons:{thumb:false,index:false,middle:false},imu:{ax:0,ay:0,az:1,gx:2,gy:3,gz:4}});
const setup=()=>{const s=new WandState();s.connect('USB');return s;};
test('feature flags separate output smoothing, filtering, effective options and unknown state',()=>{
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',controlVersion:3,pointerOutputInterpolation:false,directPointerSmoothing:true,directPointerStillnessRejection:true,nativeMouseDrag:true,hasDoubleClickHoldScroll:true,touchFollow:{required:true,hasVerticalInversion:false},options:{orientationCompensation:true,flickScroll:false,quietMouseHold:false,reviewAxisGestures:false},manualClickApplied:true,guideVisible:false,rates:{sensorHz:416,reportsPerSecond:224,pointerEventsPerSecond:170}}};
 const view=receiverFeatures(actions),flags=Object.fromEntries(view.flags.map(f=>[f.id,f.state]));
 assert.equal(flags.smoothing,'on');assert.equal(flags.stillness,'on');assert.equal(flags.filtering,'off');assert.equal(flags.flick,'inactive');assert.equal(flags['quiet-hold'],'inactive');assert.equal(flags['auto-click'],'off');assert.equal(flags.scroll,'on');assert.equal(flags['hud-touch'],'on');assert.match(view.rates,/Sensor: 416 Hz · Motion reports: 224 \/s · Pointer events: 170 \/s/);
 for(const result of [receiverFeatures(null),receiverFeatures(actions,3000),receiverFeatures({...actions,connected:false}),receiverFeatures({...actions,features:null})])assert(result.flags.every(f=>f.state==='unknown'));
 const missing=receiverFeatures({...actions,pointerPath:null,features:{device:'sense'}});assert(missing.flags.every(f=>f.state==='unknown'),'absent flags never look off');
 const tuned=receiverFeatures({...actions,pointerPath:'tuned'});assert.equal(tuned.flags.find(f=>f.id==='smoothing').state,'inactive');assert.equal(tuned.flags.find(f=>f.id==='filtering').state,'on');
 const zero=receiverFeatures({...actions,features:{...actions.features,rates:{sensorHz:416,reportsPerSecond:0,pointerEventsPerSecond:0}}});assert.match(zero.rates,/Motion reports: 0 \/s/,'resting is not labelled 416 motion reports per second');
 const pins=view.flags.filter(f=>f.large);
 assert.deepEqual(pins.slice(0,31).map(f=>f.id),['review-outline','pointer-trail','cinematic-spells','recording-eight','zone-play','switch-wands','notification-drag','page-ramp','early-scroll','better-taps','editor-history','upward-aim','pause-hud','pause-review','hud-transitions','hud-right-click','relative-brake','on-pad-double','nature-trail','hud-backgrounds','pulse-speed','app-gestures','held-shortcuts','debug-shortcut','calibration-notice','calm-hud','flow-circling','header-drag','move-hud','recording-preview','spell-stats']);
 for(const id of ['recording-eight','outer-levels','cinematic-spells','nature-trail','trail-transitions','landing-aim'])
   assert(pins.slice(0,39).some(f=>f.id===id&&f.experiment),id);
 for(const id of ['drop-guard','direct-scroll','stillness'])assert(view.flags.find(f=>f.id===id)?.large,id);
 assert(view.flags.every(f=>!f.delay||f.large||movedToMore.includes(f.id)));
 for(const id of ['smoothing','output-interpolation']){
  const f=view.flags.find(row=>row.id===id);
  assert(f.large===(id==='smoothing') && !f.questioning);
 }
 assert(view.flags.every(f=>!f.canToggle),'older receivers never get pretend switches');
 const trial=receiverFeatures({...actions,features:{...actions.features,touchToAimHUD:false,settings:{sessionSupported:['pointerSmoothing','pointerOutputInterpolation','touchToAimHUD','flickScroll','wandGuide','orientationCompensation','reviewAxisGestures'],values:{pointerSmoothing:true,pointerOutputInterpolation:false,touchToAimHUD:false,flickScroll:true,wandGuide:false,orientationCompensation:true,reviewAxisGestures:false},unavailable:{flickScroll:'Use Control V1.'},sessionOnly:['pointerSmoothing']}}});
 assert.equal(trial.flags.find(f=>f.id==='hud-touch').state,'off','HUD trial is independent of touch-to-move');
 assert(trial.flags.find(f=>f.id==='smoothing').canToggle && trial.flags.find(f=>f.id==='smoothing').sessionOnly);
 for(const id of ['output-interpolation','rotation','review-axis','guide'])assert(trial.flags.find(f=>f.id===id).canToggle,id);
 assert.match(trial.processing.join(' '),/over 8 ms/);
 const smart=receiverFeatures({...actions,features:{...actions.features,hasContextualMouseHold:true,hasDoubleClickHoldScroll:false}});assert.equal(smart.flags.find(f=>f.id==='scroll').state,'on');assert.match(smart.flags.find(f=>f.id==='scroll').label,/Hold to scroll/);
 assert(!trial.flags.find(f=>f.id==='flick').canToggle && !trial.flags.find(f=>f.id==='drag').canToggle);
});
test('Sense dashboard pin mapping matches the wiring plan and stays separate from Puck',()=>{
 const plan=JSON.parse(fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/pin-plan.json',import.meta.url)));
 assert.deepEqual(BUTTONS.map(b=>b.pin),plan.buttons.map(b=>b.board_pin));
 assert.deepEqual(BUTTONS.map(b=>[b.name,b.position,b.control,b.role,b.pin]),[['1','left','HUD button','HUD','D10'],['2','centre','Mouse button','Mouse','D8'],['3','right','Speech button','Recording','D9']]);
 assert.deepEqual(BUTTONS.map(b=>b.key),plan.buttons.map(b=>b.wire_key),'already-flashed v1 wire channels stay compatible');
 assert.equal(JSON.parse(fs.readFileSync(new URL('../wand.json',import.meta.url))).buttons[0].pin,'D30');
});
test('rejects hand/Puck packets, missing buttons, non-finite axes and malformed counters',()=>{
 for(const modify of [p=>p.sensor='hand',p=>delete p.buttons.thumb,p=>p.buttons.thumb=0,p=>p.imu.ax=NaN,p=>p.seq=-1,p=>p.imu.gx=Infinity,p=>p.presses={thumb:0,index:false,middle:0}]){const p=packet();modify(p);assert.throws(()=>validatePacket(p));}
 assert.equal(validatePacket({...packet(),imu:null}).imu,null,'button-only readings are allowed when the IMU fails');
});
test('frames split across notifications and oversized frames resynchronise at a newline',()=>{
 const out=[];let bad=0;const f=new LineFramer(p=>out.push(p),()=>++bad),line=JSON.stringify(packet())+'\n';
 f.push(line.slice(0,19));f.push(line.slice(19));assert.equal(out.length,1);
 f.push('x'.repeat(2100));f.push('garbage\n'+line);assert.equal(bad,1);assert.equal(out.length,2);
 f.push('{bad}\n');assert.equal(bad,2);
});
test('a held input becomes unknown on staleness and disconnect; stale gaps do not integrate rotation',()=>{
 const s=setup(),p=packet();p.buttons.thumb=true;s.accept(p,0);assert(s.fresh(1499));assert(!s.fresh(1500));
 s.accept({...packet(2,10020),buttons:{thumb:false,index:false,middle:false}},10000);
 assert.deepEqual(s.orientation,[0,0,0]);assert.equal(s.events.length,0,'do not invent a release across an unseen gap');
 s.disconnect();assert(!s.fresh(10001));assert(s.latest,'last data may be retained only as history');
});
test('counts independent simultaneous buttons and rejects duplicates/out-of-order packets',()=>{
 const s=setup();s.accept(packet(),0);const p=packet(2,40);p.buttons={thumb:true,index:true,middle:true};s.accept(p,20);
 assert.deepEqual(s.counts,{thumb:1,index:1,middle:1});assert.equal(s.events.length,3);
 assert(!s.accept(p,21));assert(!s.accept(packet(),22));assert.equal(s.total,2);assert.equal(s.duplicates,2);
});
test('authoritative counters include a short press between received frames and handle counter wrap',()=>{
 const s=setup();s.accept({...packet(),presses:{thumb:0xffffffff,index:3,middle:0}},0);
 s.accept({...packet(2,40),presses:{thumb:0,index:5,middle:0}},20);
 assert.deepEqual(s.counts,{thumb:1,index:2,middle:0});assert(s.events.some(e=>e.text.includes('2 presses')));
});
test('sequence and milliseconds wrap naturally; view zero and reconnection have independent state',()=>{
 const s=setup();s.accept(packet(0xffffffff,0xfffffff0),0);s.accept(packet(0,4),20);
 assert.equal(s.total,2);assert(s.orientation[0]>0);s.zero();assert.deepEqual(s.orientation,[0,0,0]);s.connect('Bluetooth');assert.equal(s.total,0);assert.equal(s.latest,null);
});
test('USB reader rejects the bootloader without opening it',async()=>{
 let opened=false;await assert.rejects(openSerial({getInfo:()=>({usbProductId:0x0045}),open:()=>{opened=true;}},()=>{},()=>{}),/bootloader/);assert(!opened);
});
test('USB reader cancellation releases its lock and closes the port without a late end event',async()=>{
 let resolveRead,closed=0,released=0,ended=0;const reader={read:()=>new Promise(r=>resolveRead=r),cancel:async()=>resolveRead({done:true}),releaseLock:()=>++released};
 const port={getInfo:()=>({usbProductId:0x8045}),open:async()=>{},readable:{getReader:()=>reader},close:async()=>++closed};
 const handle=await openSerial(port,()=>{},()=>++ended);await handle.close();assert.equal(closed,1);assert.equal(released,1);assert.equal(ended,0);
});
test('Bluetooth receives only UART notifications and removes handlers before disconnecting',async()=>{
 const listeners=new Map(),deviceListeners=new Map();let stopped=0,disconnected=0,output='';
 const characteristic={addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),startNotifications:async()=>{},stopNotifications:async()=>++stopped};
 const device={addEventListener:(k,v)=>deviceListeners.set(k,v),removeEventListener:k=>deviceListeners.delete(k),gatt:{connect:async()=>({getPrimaryService:async id=>{assert.equal(id,UART_SERVICE);return {getCharacteristic:async id=>{assert.equal(id,UART_TX);return characteristic;}};}}),disconnect:()=>++disconnected}};
 const h=await openBluetooth(device,text=>output+=text,()=>assert.fail('intentional close must not report a disconnection'));
 const bytes=new TextEncoder().encode('prefix\nhello\n'),view=new DataView(bytes.buffer,7,6);listeners.get('characteristicvaluechanged')({target:{value:view}});assert.equal(output,'hello\n');await h.close();assert.equal(stopped,1);assert.equal(disconnected,1);assert.equal(listeners.size,0);assert.equal(deviceListeners.size,0);
});

test('a short press between packets is logged even when both received states are released',()=>{
 const s=setup();s.accept({...packet(),presses:{thumb:0,index:0,middle:0}},0);s.accept({...packet(2,40),presses:{thumb:1,index:0,middle:0}},20);assert.equal(s.counts.thumb,1);assert(s.events.some(e=>e.text.includes('1 press')));
});
test('an unexpected Bluetooth disconnect clears handlers and reports the end without an exception',async()=>{
 const listeners=new Map(),deviceListeners=new Map();let ended=0;
 const characteristic={addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),startNotifications:async()=>{},stopNotifications:async()=>{}};
 const device={addEventListener:(k,v)=>deviceListeners.set(k,v),removeEventListener:k=>deviceListeners.delete(k),gatt:{connect:async()=>({getPrimaryService:async()=>({getCharacteristic:async()=>characteristic})}),disconnect:()=>{}}};
 await openBluetooth(device,()=>{},()=>++ended);deviceListeners.get('gattserverdisconnected')();assert.equal(ended,1);assert.equal(listeners.size,0);assert.equal(deviceListeners.size,0);
});

test('automatic transport roles are readouts and standalone connection controls stay separate',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 const routes=html.match(/<div id="routes"[^>]*hidden>([\s\S]*?)<\/div>/)?.[1];
 assert.match(routes,/USB <small id="usb-role"/);
 assert.match(routes,/Bluetooth <small id="ble-role"/);
 assert.doesNotMatch(routes,/<button/);
 assert.match(html,/<button id="usb">Connect USB/);
 assert.match(html,/<button id="ble">Connect Bluetooth/);
 assert.match(app,/if\(localMode\)\{[^}]*\$\('routes'\).hidden=false;[^}]*\$\('connection-buttons'\).hidden=true/);
 assert.doesNotMatch(app,/setLabel\('(usb|ble)',/);
});

test('debug pause control starts hidden and shows only the receiver-reported state',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert.match(html,/<button id="actions" hidden disabled>Pause wand actions<\/button>/);
 assert.match(html,/<div id="actions-notice" role="status" hidden>\s*<strong>Wand actions paused<\/strong>/);
 assert.match(html,/<p id="actions-error" class="notice problem" role="alert" hidden>/);
 assert.match(app,/banner\.hidden=!paused/,'errors must not replace a confirmed pause');
 assert.match(html,/Readings and any current recording continue/);
 assert.match(app,/Resume wand actions/);
 const posts=[...app.matchAll(/fetch\(([^,]+),\{method:'POST'/g)].map(m=>m[1]);
 assert.ok(app.includes("const url=flag.trailLook?'/api/trail-look':saved??'/api/features';"));
 assert.deepEqual(posts,["url","'/api/actions'","'/api/button-activity'","'/api/battery-history'","'/api/actions'","'/api/actions'"],'only Power Mode, backgrounds, trail choices, trials, the battery log, a test banner, pin observation, button checks and pause requests can write')
 assert.match(app,/body:JSON\.stringify\(\{testNotification:true\}\)/);
 assert.match(app,/body:JSON\.stringify\(\{paused:actions\.paused!==true\}\)/);
 assert(!/sendBeacon|beforeunload|pagehide[^\n]*actions/.test(app),'closing a tab never resumes actions');
 assert(!/whether/i.test(html+app));
});

test('debug page names the receiver-reported pointer path only',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert.match(html,/<div id="pointer-row" hidden><dt>Pointer mode<\/dt><dd id="pointer-path">Unknown<\/dd><\/div>/);
 assert.match(app,/actions\.pointerPath==='direct'\?'Sense':actions\.pointerPath==='tuned'\?\(actions.features\?\.device==='sense'\?'Sense · filtered':'Puck tuning'\):'Unknown'/);
});

test('idle diagnostics leave unchanged header labels in place while still polling',()=>{
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert.match(app,/if\(node\.textContent!==text\)node\.textContent=text/);
 for(const id of ['source','freshness','usb-role','ble-role','capabilities','battery']){
   assert.ok(app.includes(`setLabel('${id}',`));
   assert.ok(!app.includes(`$('${id}').textContent=`));
 }
 assert.ok(app.includes('setInterval(render,100)'));
 assert.ok(app.includes('setTimeout(pollLocal,150)'));
});

test('battery at the top shows only the receiver estimate, its age or unknown',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 const model=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/model.mjs',import.meta.url),'utf8');
 assert.match(html,/<header>.*<button type="button" id="battery-toggle"[^>]*aria-controls="battery-history">\s*<span id="battery" class="battery" hidden>Battery unknown<\/span>/s);
 assert.match(app,/setLabel\('battery',batteryHeader\(battery,connected\)\)/);
 const live={percent:94,volts:4.099,ageSeconds:20,charging:true};
 assert.equal(batteryHeader(null,true),'Battery unknown');
 assert.equal(batteryHeader(live,true),'Battery \u224894% \u00b7 4.10 V \u00b7 charging');
 assert.equal(batteryHeader({...live,charging:false},true),'Battery \u224894% \u00b7 4.10 V');
 assert.equal(batteryHeader({...live,charging:null},true),'Battery \u224894% \u00b7 4.10 V');
 // Older or disconnected readings show their age, never live and never charging.
 assert.equal(batteryHeader({...live,ageSeconds:301},true),'Battery \u224894% \u00b7 5 min ago');
 assert.equal(batteryHeader({...live,ageSeconds:20},false),'Battery \u224894% \u00b7 just now');
 assert(batteryLive(live,true)&&!batteryLive(live,false)&&!batteryLive({...live,ageSeconds:301},true)&&!batteryLive(null,true));
 // “24 hours” selects a history range. It never predicts runtime.
 const summary=html.replace(/data-hours="(24|72)"/g,'').replace('>24 hours<','>History<');
 // The two-hour bedtime fade, like the history range, is a duration the user chose.
 const withoutBedtime=model.replaceAll(/two hours before (?:your (?:saved|usual) bedtime|bed)/g,'');
 assert(!/hours|remaining/i.test(app+withoutBedtime+summary),'no runtime is invented');
});

// Ethan's 100 mAh pack (prototypes/sense-r58.json → battery). The page shows the
// supplier's ratings and the receiver's estimate; runtime stays unmeasured.
test('R58 battery card shows the bought pack, estimated charge, charger and unmeasured runtime',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const r58=JSON.parse(fs.readFileSync(new URL('../prototypes/sense-r58.json',import.meta.url))).r58;
 assert.equal(r58.battery.capacityMah,100);assert.equal(r58.battery.nominalVolts,3.7);assert.equal(r58.battery.cells,1);
 assert.match(r58.battery.runtime,/^Not measured\./);
 assert.equal(packLine(r58.battery),'Micron 72217 \u00b7 100 mAh, 3.7 V nominal, single-cell LiPo with protection circuit');
 assert.equal(packLine(null),'');assert.equal(packLine({}),'');
 assert(html.includes('<article id="battery-card" class="r58-card" data-group="battery" hidden>'),'hidden outside the local reader');
 assert.match(fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8'),/\$\('battery-card'\)\.hidden=!localMode;/);
 for(const text of ['<h3>Battery</h3>','<p id="battery-pack" class="battery-pack" hidden></p>','<span>Estimated charge</span>','<span>Charger</span>','<span>Runtime</span><b data-battery="runtime">Not measured</b>','Charge is estimated from voltage and reads high while charging. The estimate isn’t calibrated for this pack. Ratings come from the supplier.'])assert(html.includes(text),text);
 const live={percent:68,volts:3.881,ageSeconds:30,charging:false};
 assert.deepEqual(batteryCard(live,true),{charge:'\u224868% \u00b7 3.88 V',charger:'Not charging',runtime:'Not measured'});
 assert.equal(batteryCard({...live,charging:true},true).charger,'Charging');
 assert.deepEqual(batteryCard({...live,ageSeconds:720,charging:true},true),{charge:'\u224868% \u00b7 12 min ago',charger:'Unknown',runtime:'Not measured'},'a stale charger flag is unknown');
 assert.deepEqual(batteryCard({...live,charging:null},true).charger,'Unknown','a Puck or missing flag is never shown as not charging');
 assert.deepEqual(batteryCard(null,true),{charge:'Unknown',charger:'Unknown',runtime:'Not measured'});
});

// Raw sub-degree motion must survive the display path even below pointer thresholds.
test('slow raw movement remains measurable and gets a readable chart scale',()=>{
 const s=setup();const a=packet(1,20),b=packet(2,40);a.imu.gx=.0525;b.imu.gx=.0875;
 s.accept(a,0);s.accept(b,20);
 assert.equal(s.latest.imu.gx,.0875);assert(Math.abs(s.orientation[0]-.00175)<1e-12);
 const keys=['gx','gy','gz'];
 assert(motionPlotLimit([{imu:{gx:.0525,gy:.0175,gz:-.035}}],keys)<1);
 assert(motionPlotLimit([{imu:{gx:83,gy:0,gz:0}}],keys)>83,'large readings stay in view');
 assert(motionPlotLimit([],keys)>0,'empty chart has a finite scale');
});

test('button-only heartbeats keep the last motion display steady without faking freshness',()=>{
 const s=setup();s.accept(packet(1,20),0);
 s.accept({...packet(2,40),imu:null},20);
 assert.equal(s.latest.imu,null);assert.equal(s.latestMotion.imu.gx,2);assert(s.motionFresh(20));
 s.accept(packet(3,60),40);assert(Math.abs(s.orientation[0]-.08)<1e-12,'integrate between motion frames');
 s.accept({...packet(4,1620),imu:null},1600);
 assert(s.fresh(1600));assert(!s.motionFresh(1600));assert.equal(s.latestMotion.imu.gx,2);
 s.accept({...packet(5,1640),imu:null},1620);assert(!s.motionFresh(1620));
 s.connect('Bluetooth');assert.equal(s.latestMotion,null);assert.equal(s.motionReceived,null);
});

test('idle accelerometer packets never invent a gyro measurement or rotation',()=>{
 const s=setup();s.accept({...packet(1,20),imuFlags:3},0);const before=[...s.orientation];
 const idle=packet(2,40);idle.imuFlags=1;idle.imu.gx=idle.imu.gy=idle.imu.gz=0;s.accept(idle,20);
 assert.equal(s.latestGyro.seq,1);assert.equal(s.latestAccel.seq,2);assert.deepEqual(s.orientation,before);
 assert.equal(s.history.filter(p=>hasSensorAxis(p,'gx')).length,1);
 assert.equal(s.history.filter(p=>hasSensorAxis(p,'ax')).length,2);
 assert.equal(MOTION_WINDOW_MS,2000,'a large stroke no longer flattens ten seconds of fine motion');
 assert.throws(()=>validatePacket({...packet(),imuFlags:4}));
});

// Firmware 14 (R58 key holder). The fixture is the receiver's own pin report sequence
// for one centre-click press and release: D8 opens before D6 closes, and on release
// D6 opens first. Levels are the board's debounced pin levels; 0 is LOW.
const report=(d6,d8,c6,c8,extra={})=>({D0:{level:1,changes:0},D1:{level:1,changes:52},D4:{level:0,changes:80},D6:{level:d6,changes:c6},D8:{level:d8,changes:c8},...extra});
test('R58 inputs match the published wiring record, including which keys are fitted',()=>{
 const r58=JSON.parse(fs.readFileSync(new URL('../prototypes/sense-r58.json',import.meta.url))).r58;
 assert.deepEqual(R58_INPUTS.map(i=>i.pin).sort(),Object.keys(r58.pins).sort());
 assert.deepEqual([...R58_TRACE_ORDER].sort(),Object.keys(r58.pins).sort(),'every input has a trace');
 for(const i of R58_INPUTS.filter(i=>i.group==='key')){assert.equal(r58.pins[i.pin].part,`${i.name.toLowerCase().replace(' ','-')} key`);assert.equal(i.fitted,!/not fitted/.test(r58.fittedKeys[i.pin]),i.pin);}
 assert.match(r58.pins.D6.part,/press contact/);assert.match(r58.pins.D8.part,/resting contact/);assert.match(r58.pins.D4.part,/touch/);
 assert.deepEqual(R58_INPUTS.filter(i=>i.source==='wire').map(i=>[i.pin,i.key]),[['D9','index'],['D10','middle']],'D9 and D10 are not in pin reports');
 assert.equal(R58_INPUTS.find(i=>i.pin==='D4').active,1,'touch output is high while touched');
 for(const pin of ['D6','D8','D0','D1'])assert.equal(R58_INPUTS.find(i=>i.pin===pin).active,0,'switches close to GND');
});
test('firmware 14 labels the mouse button D6; firmware 13 and unknown keep D8',()=>{
 const p=validatePacket({...packet(),firmware:'wandsense14'});assert.equal(p.firmware,'wandsense14');assert.equal(firmwareNumber(p),14);
 assert.equal(firmwareNumber(validatePacket({...packet(),firmware:'wand-sense-14'})),null,'only the receiver\'s cleaned label is accepted');
 assert.equal(firmwareNumber(validatePacket(packet())),null);
 const mouse=BUTTONS.find(b=>b.key==='thumb');assert.deepEqual([14,15,13,null].map(f=>buttonPin(mouse,f)),['D6','D0','D8','D8']);
 for(const b of BUTTONS.filter(b=>b.key!=='thumb'))assert.equal(buttonPin(b,14),b.pin);
 assert.deepEqual([[14,false],[13,true],[null,true],[null,false]].map(([f,r])=>labelFirmware(f,r)),[14,13,14,null],'packets win; pin reports alone mean firmware 14 (wand asleep after a reload)');
 assert.equal(buttonPin(mouse,labelFirmware(null,true)),'D6');
 const s=setup();s.accept({...packet(1,20),firmware:'wandsense14'},0);s.accept({...packet(2,40),firmware:'wandsense14',buttons:{thumb:true,index:false,middle:false}},20);
 assert.equal(s.events[0].text,'2 pressed · D6');
});
test('centre click state follows both contacts; unknown is never released',()=>{
 assert.deepEqual([[1,0],[1,1],[0,1],[0,0]].map(([p,r])=>clickState(p,r)),['Released','Between contacts','Pressed','Both closed · check wiring']);
 assert.equal(clickState(null,0),null);assert.equal(clickState(1,undefined),null);
 const r=new PinReports();assert.equal(r.level('D6',0),null,'no report yet');
 r.accept(report(1,0,178,178),1000);assert.equal(clickState(r.level('D6',1000),r.level('D8',1000)),'Released');
 assert.equal(r.level('D8',1000+PIN_REPORT_STALE_MS-1),0);assert.equal(r.level('D8',1000+PIN_REPORT_STALE_MS),null,'a missing 10 s report makes it unknown');
});
test('pin report fixture gives contact order, merged changes and no invented changes',()=>{
 const r=new PinReports(),events=[];const add=(levels,now)=>events.push(...r.accept(levels,now).map(row=>[row.pin,row.count,row.label]));
 add(report(1,0,178,178),0);assert.deepEqual(events,[],'the first report is a baseline');
 add(report(1,1,178,179),5000);add(report(0,1,179,179),5030);add(report(1,1,180,179),5200);add(report(1,0,180,180),5230);
 assert.deepEqual(events,[['D8',1,'Resting contact opened'],['D6',1,'Press contact closed'],['D6',1,'Press contact opened'],['D8',1,'Resting contact closed']]);
 events.length=0;add(report(1,0,182,182),5400);assert.deepEqual(events,[['D6',2,'Press contact opened'],['D8',2,'Resting contact closed']],'a press merged into one report still counts');
 events.length=0;add(report(1,0,182,182,{D4:{level:1,changes:81},D1:{level:0,changes:53}}),5500);assert.deepEqual(events,[['D1',1,'Key pressed'],['D4',1,'Touchpad touched']]);
 events.length=0;add(report(0,1,5,5),40000);assert.deepEqual(events,[],'no changes across a stale gap');
 add(report(0,1,0,0),41000);assert.deepEqual(events,[],'a board restart resets counters without events');
 assert.deepEqual(r.accept(report(1,0,9,9),41000),[],'a repeated or older report is skipped');assert.equal(r.latest.D6.level,0);
 assert.throws(()=>validatePinReport({D6:{level:2,changes:0}}));assert.throws(()=>validatePinReport({D6:{level:1,changes:-1}}));assert.throws(()=>validatePinReport(null));
 assert.deepEqual(validatePinReport({D11:{level:1,changes:3},D6:{level:0,changes:1}}),{D6:{level:0,changes:1}},'unknown pins from later firmware are ignored');
});
test('step traces hold a level until the next report and leave stale time unknown',()=>{
 const rows=[{now:0,v:true},{now:100,v:false},{now:200,v:null},{now:300,v:false}];
 assert.deepEqual(traceSegments(rows,r=>r.v,1000,PIN_REPORT_STALE_MS),[{start:0,end:100,active:true},{start:100,end:200,active:false},{start:300,end:1000,active:false}]);
 assert.deepEqual(traceSegments([{now:0,v:true},{now:0,v:false}],r=>r.v,50,1500),[{start:0,end:50,active:false}],'reports received together show only the result');
 assert.deepEqual(traceSegments([{now:0,v:true}],r=>r.v,5000,1500),[{start:0,end:1500,active:true}],'a stale wire channel stops after 1.5 s');
 assert.deepEqual(traceSegments([{now:0,v:true},{now:20000,v:true}],r=>r.v,25000,PIN_REPORT_STALE_MS),[{start:20000,end:25000,active:true}],'only the last 10 seconds');
 const s=setup();for(let i=1;i<=6000;i++)s.accept({...packet(i,i*2),buttons:{thumb:i===3000,index:false,middle:false}},i*2);
 assert(s.buttonTrace.length<=Math.ceil((TIMELINE_MS+1500)/250)+3,'bounded at several hundred packets a second');assert(s.buttonTrace.some(r=>r.buttons.thumb),'a 2 ms press is kept');
});
test('R58 page text matches the reviewed wording and keeps the three-switch page for firmware 13',()=>{
 const html=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/index.html',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert.match(html,/<details open id="r58" class="r58" aria-label="R58 key holder" hidden>/);
 assert.match(html,/id="touch-heading">Touchpad/);
 assert.match(app,/Touchpad · \$\{touchPin\}/);
 assert.deepEqual([14,27,28].map(f=>inputsForFirmware(f).find(i=>i.group==='touch').pin),['D4','D4','D0']);
 for(const text of ['DFRobot output, high while touched','Recent mouse button reports','Last 10 seconds','Times are when the Mac received each report, not when the input changed.'])assert(html.includes(text),text);
 for(const text of ['No pin report for over 12 seconds','Waiting for firmware 14 pin reports',"click:['Closed','Open']","touch:['Touched','Not touched']","key:['Pressed','Released']"])assert(app.includes(text),text);
 assert.match(app,/const show=firmware!==null&&firmware>=14;/);
 assert.match(app,/firmware=labelFirmware\(state\.latest\?firmwareNumber\(state\.latest\):null,pins\.latest!==null,lastKnownFirmware\)/,'labels use pin reports when no packet arrived');
 assert(!/Resting[^.·]*D9|D9[^.·,]*resting/i.test(html+app),'D9 is never the resting contact');
 assert(!/whether/i.test(html+app));
});

test('replacement reports retain both contact paths, coalescing and unknown gaps without assigning key positions',()=>{
 const r=new PinReports(15), sample=(p,r,pc,rc)=>({D0:{level:p,changes:pc},D6:{level:r,changes:rc},D7:{level:0,changes:0},D8:{level:1,changes:0},D9:{level:1,changes:0},D10:{level:1,changes:0}});
 assert.deepEqual(contactsForFirmware(15),{press:'D0',rest:'D6'});
 assert.equal(inputsForFirmware(14),R58_INPUTS);
 assert.deepEqual(REPLACEMENT_INPUTS.filter(i=>i.group==='key').map(i=>i.pin),['D7','D8','D9','D10']);
 assert(REPLACEMENT_INPUTS.filter(i=>i.group==='key').every(i=>i.name===i.pin),'no physical key position inferred from a wire label');
 r.accept(sample(1,0,0,0),0);r.accept(sample(1,1,0,1),30);r.accept(sample(0,1,1,1),60);r.accept(sample(1,1,2,1),90);r.accept(sample(1,0,2,2),120);
 assert.deepEqual(r.contactHistory.slice(0,4).map(e=>[e.state,e.merged]),[['Released',false],['Between contacts',false],['Pressed',false],['Between contacts',false]]);
 r.accept(sample(0,1,3,3),150);assert.equal(r.contactHistory[0].merged,true,'same report gives no precise contact order');
 r.accept(sample(0,1,5,5),180);assert.equal(r.contactHistory[0].merged,true,'hidden complete cycle is not invented');
 r.accept(sample(1,0,0,0),210);assert.equal(r.contactHistory[0].baseline,true,'restart is a baseline');
 r.accept(sample(1,0,4,4),20000);assert.equal(r.contactHistory[0].baseline,true,'stale gaps are a baseline');
 for(let i=1;i<60;i++)r.accept(sample(i%2,1,i,0),20000+i*30);
 assert.equal(r.contactHistory.length,32);r.reset();assert.equal(r.contactHistory.length,0);
});

test('raw list names every D pin without sampling reserved pins or calling rest a click',()=>{
 const levels={D0:{level:1,changes:2},D4:{level:1,changes:3},D6:{level:0,changes:4},D7:{level:0,changes:0},D8:{level:1,changes:16},D9:{level:1,changes:42},D10:{level:1,changes:16}};
 const rows=rawGPIO(levels,15,true);
 assert.deepEqual(rows.map(r=>r.pin),Array.from({length:11},(_,i)=>`D${i}`));
 for(const pin of ['D1','D2','D3','D5'])assert.equal(rows.find(r=>r.pin===pin).level,'Not sampled');
 assert.equal(rows[6].meaning,'Rest contact closed');assert.equal(rows[6].level,'LOW (0)');
 assert.equal(rows[4].meaning,'Touched');assert.equal(rows[7].changes,'0');assert.equal(rows[8].changes,'16');
 assert(rawGPIO(levels,15,false).filter(r=>r.level!=='Not sampled').every(r=>r.level==='Unknown'));
});

test('position evidence is explicit and never upgrades a user label into an isolated test',()=>{
 const record=JSON.parse(fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/replacement-keys.json',import.meta.url)));
 const positions=validateKeyPositions(record);
 assert.deepEqual(Object.fromEntries(Object.entries(positions).map(([name,row])=>[name,row.pin])),{'top-left':'D9','top-right':'D8','bottom-left':'D2','bottom-right':'D6'});
 assert.equal(positions['bottom-right'].evidence,'isolated-test');assert.equal(record.hasCurrentKeyMap,true);assert.equal(record.observedOP1.rest,'D7');
 const inferred=validateKeyPositions({...record,positions:{...record.positions,'bottom-right':{fitted:true,pin:'D6',evidence:'elimination'}}});assert.equal(inferred['bottom-right'].evidence,'elimination');
 const userLabel=validateKeyPositions({...record,positions:{...record.positions,'top-right':{fitted:true,pin:'D8',evidence:'user-identified'}}});
 assert.equal(userLabel['top-right'].evidence,'user-identified');
 assert.throws(()=>validateKeyPositions({...record,positions:{...record.positions,'bottom-right':{fitted:true,pin:'D9',evidence:'elimination'}}}));
 const levels=Object.fromEntries(['D7','D8','D9','D10'].map(pin=>[pin,{level:1,changes:2}]));
 assert.equal(rawGPIO(levels,17,true,positions,'D7').find(row=>row.pin==='D8').meaning,'Top right key open');
 assert.throws(()=>validateKeyPositions({...record,positions:{...record.positions,'top-right':{fitted:true,pin:'D3',evidence:'user-identified'}}}));
 assert.throws(()=>validateKeyPositions({...record,positions:{...record.positions,'top-left':{fitted:true,pin:'D7',evidence:'unassigned'}}}));
});


test('observed D8 rest is diagnostic only, with D6 still independently visible',()=>{
 const r=new PinReports(15);r.setObservedRest('D8');
 const sample=(d0,d8,n0,n8)=>({D0:{level:d0,changes:n0},D6:{level:1,changes:0},D8:{level:d8,changes:n8}});
 assert.deepEqual(r.accept(sample(1,0,0,0),0),[]);
 assert.deepEqual(r.accept(sample(1,1,0,1),30),[{pin:'D8',from:0,to:1,count:1,label:'Mouse rest contact opened'}]);
 assert.deepEqual(r.accept(sample(0,1,1,1),60),[{pin:'D0',from:1,to:0,count:1,label:'Mouse press contact closed'}]);
 assert.equal(r.contactHistory[0].state,'Pressed');assert.equal(r.contactHistory[0].restPin,'D8');
 r.accept(sample(1,1,2,1),90);r.accept(sample(1,0,2,2),120);
 assert.equal(r.contactHistory[0].state,'Released');assert.equal(r.level('D6',120),1);
 assert.deepEqual(contactsForFirmware(15),{press:'D0',rest:'D6'},'source firmware contract stays D6');
 assert.equal(inputsForFirmware(15,'D8').find(i=>i.pin==='D8').name,'Observed rest contact');
 assert.equal(rawGPIO(sample(1,0,2,2),15,true,null,'D8').find(i=>i.pin==='D8').meaning,'Observed rest contact closed');
});

test('a whole counter-reset report is a baseline, including unchanged counters on other pins',()=>{
 const r=new PinReports(15);
 r.accept({D0:{level:0,changes:5},D9:{level:1,changes:0}},0);
 assert.deepEqual(r.accept({D0:{level:1,changes:0},D9:{level:0,changes:0}},30),[]);
 assert.deepEqual(r.accept({D0:{level:0,changes:0},D9:{level:1,changes:0}},60),[],'unchanged zero counters cannot establish physical edges after an unobserved reset');
});

test('reconnect keeps recent activity without reusing levels or duplicating direct pin edges',()=>{
 const s=setup();s.event('D9 pressed',10,'pin','D9');s.event('D9 pressed',11,'button','D9');s.event('D10 pressed',12,'button','D10');
 assert.deepEqual(activityEvents(s.events,['D9']).map(e=>e.text),['D10 pressed','D9 pressed']);
 s.connect('USB',true);assert.equal(s.events.length,3);assert.equal(s.latest,null);assert.equal(s.previous,null);
 const r=new PinReports(15);r.accept({D0:{level:1,changes:4},D6:{level:0,changes:4}},0);r.reset({keepHistory:true});
 assert.equal(r.contactHistory.length,1);assert.equal(r.latest,null);
 assert.deepEqual(r.accept({D0:{level:0,changes:10},D6:{level:1,changes:10}},50),[],'first new-session report does not replay old edges');
});


test('reported detached touch power keeps a real GPIO transition separate from physical touch acceptance',()=>{
 const r=new PinReports(15);r.touchSignalOnly=true;
 r.accept({D4:{level:0,changes:0}},0);
 assert.deepEqual(r.accept({D4:{level:1,changes:1}},30),[{pin:'D4',from:0,to:1,count:1,label:'Touch signal · source unverified'}]);
 assert.equal(r.level('D4',30),1);
});


test('last verified firmware and receive-time order survive a reconnect without inventing a newer firmware',()=>{
 assert.equal(labelFirmware(null,true,15),15);assert.equal(labelFirmware(null,false,15),15);
 assert.equal(labelFirmware(14,true,15),14);assert.equal(labelFirmware(null,true),14);
 const s=setup();s.event('newer',20);s.event('older report',10);assert.deepEqual(s.events.map(e=>e.text),['newer','older report']);
 for(let i=0;i<200;i++)s.event(String(i),30+i);assert.equal(s.events.length,120);
});

test('two-wire OP1 follows the press contact and keeps optional readings out of click history',()=>{
 const r=new PinReports(27);r.setObservedRest('D7');
 const sample=(level,changes,rest)=>({D0:{level,changes},...(rest===undefined?{}:{D7:{level:rest,changes}})});
 r.accept(sample(1,0,1),0);r.accept(sample(0,1,1),30);r.accept(sample(1,2,1),60);
 r.accept(sample(1,2),90);r.accept(sample(0,3),120);r.accept(sample(1,4),150);
 assert.deepEqual(r.contactHistory.map(row=>row.state),['Released','Pressed','Released','Pressed','Released']);
 assert.equal(clickState(null,1,27),null);
 assert.equal(clickState(1,1,26),'Between contacts');
 assert.equal(contactsForFirmware(27,'D7').rest,null);
 assert.equal(contactsForFirmware(26,'D7').rest,'D7');
});

 test('latest D7 resting contact keeps D8 available as an unmapped key signal',()=>{
 const r=new PinReports(15);r.setObservedRest('D7');
 const sample=(d0,d7,n)=>({D0:{level:d0,changes:n},D7:{level:d7,changes:n},D6:{level:1,changes:0},D8:{level:1,changes:0}});
 r.accept(sample(1,0,0),0);r.accept(sample(0,1,1),30);r.accept(sample(1,0,2),60);
 assert.equal(r.contactHistory[0].restPin,'D7');assert.equal(r.contactHistory[0].state,'Released');
 assert.equal(inputsForFirmware(15,'D7').find(i=>i.pin==='D8').group,'key');
 assert.equal(inputsForFirmware(15,'D7').find(i=>i.pin==='D7').group,'click');
 assert.deepEqual(contactsForFirmware(15,'D7'),{press:'D0',rest:'D7'});
 assert.deepEqual(contactsForFirmware(15,'D5'),{press:'D0',rest:'D6'});
});


test('the current four-key map requires matching firmware and preserves isolated-test evidence',()=>{
 const record=JSON.parse(fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/replacement-keys.json',import.meta.url)));
 const positions=validateKeyPositions(record);
 assert.equal(record.hasCurrentKeyMap,true);
 assert.equal(positions['bottom-left'].hasCurrentAssignment,true);
 assert.equal(positions['bottom-left'].pin,'D2');
 assert.equal(positions['bottom-left'].minimumFirmware,17);
 assert.equal(positions['bottom-left'].connection,undefined);
 assert.equal(positions['top-left'].hasCurrentAssignment,true);
 assert.throws(()=>validateKeyPositions({...record,positions:{...record.positions,'bottom-left':{...record.positions['bottom-left'],hasCurrentAssignment:'yes'}}}));
});


test('D2 bottom-left firmware keeps the older D10 profile separate',()=>{
 const old=inputsForFirmware(15,'D7'),next=inputsForFirmware(17,'D7');
 assert(old.some(input=>input.pin==='D10'));assert(!old.some(input=>input.pin==='D2'));
 assert(next.some(input=>input.pin==='D2'&&input.group==='key'));assert(next.some(input=>input.pin==='D6'&&input.group==='key'));assert.deepEqual(next.filter(input=>input.group==='click').map(input=>input.pin),['D0','D7']);assert(!next.some(input=>input.pin==='D10'));
 assert.equal(buttonPin(BUTTONS.find(button=>button.key==='middle'),17),'D2');
 assert.equal(buttonPin(BUTTONS.find(button=>button.key==='middle'),15),'D10');
 const levels=validatePinReport({D2:{level:0,changes:1}});
 assert.equal(rawGPIO(levels,17,true).find(row=>row.pin==='D2').level,'LOW (0)');
 assert.equal(rawGPIO(levels,17,true).find(row=>row.pin==='D10').level,'Not sampled');
 assert.equal(rawGPIO(levels,15,true).find(row=>row.pin==='D2').level,'LOW (0)','actual reports remain visible even when absent from an older profile');
});


test('USB detection, bootloader, Bluetooth and firmware remain distinct',()=>{
 const status=state=>({state,age_ms:0});
 const boot=connectionLabels(status({usb:'bootloader',bluetooth:'disconnected',firmware:'',transport:''}),'searching',null);
 assert.equal(boot.usb,'Bootloader · upload mode');assert.equal(boot.firmware,'Application not running');assert.equal(boot.readings,'No live readings');
 const radio=connectionLabels(status({usb:'absent',bluetooth:'connected',firmware:'',transport:''}),'waiting',null);
 assert.equal(radio.bluetooth,'Connected');assert.equal(radio.firmware,'Not recognized');
 const live=connectionLabels(status({usb:'firmware',bluetooth:'disconnected',firmware:'wand-sense-17',transport:'USB'}),'live','USB');
 assert.equal(live.firmware,'Firmware 17 · recognized');assert.equal(live.readings,'USB · live');
 assert.equal(connectionLabels({...status({usb:'firmware'}),age_ms:3000},'stale','USB').usb,'Unknown');
});


test('direct reports keep each pin with its own transition and one time, even without mapped controls',()=>{
 const pins=new PinReports(30);
 pins.calibration={'bottom-left':'D9','bottom-right':'D7'};
 const levels=n=>Object.fromEntries(Array.from({length:11},(_,i)=>['D'+i,{level:n%2,changes:n}]));
 pins.accept(levels(0),1000,21);
 pins.setObservedRest('D7'); // The key record can finish loading after the first poll.
 assert.equal(pins.level('D9',1000),0);
 const changes=pins.accept(levels(1),1000,22);
 const rows=activityPresentation({changes});
 assert.deepEqual(rows.map(r=>r.pin),Array.from({length:11},(_,i)=>'D'+i));
 assert(rows.every(r=>r.transition==='LOW → HIGH'));
 assert.equal(rows[9].label,'Bottom left released');
 assert.equal(rows[6].label,'Key released','an unassigned top key is still sampled');
 assert.equal(rows[2].label,'Mouse button pressed');
 assert.equal(rows[0].label,'Touchpad touched');
 for(const i of [1,3,4,5,10])assert.equal(rows[i].label,'Unknown command');
 assert.deepEqual(pins.accept(levels(2),1010,22),[],'ignore a repeated cursor');
 assert.equal(pins.accept(levels(2),999,23).length,11,'new cursor survives clock jitter');
 assert.equal(pins.received,1000);
 const merged=activityPresentation({changes:pins.accept(levels(5),1100,24)});
 assert.equal(merged.length,11);
 assert.equal(merged[10].transition,'3 changes · HIGH');
 pins.reset();
 assert.deepEqual(pins.accept(levels(0),1200,1),[]);
 assert.equal(pins.accept(levels(1),1225,2).length,11);
 assert.deepEqual(activityPresentation({pin:'D10',text:'D10 pressed'}),[{pin:'D10',label:'pressed'}]);
 assert.deepEqual(activityPresentation({pin:'D6',text:'2 pressed · D6'}),[{pin:'D6',label:'2 pressed'}]);
});

test('top version row identifies actual receiver and stale or simulated firmware',()=>{
 assert.deepEqual(versionLabels(),['Firmware unknown','Receiver unknown']);
 const receiver={receiver:'1.2.202',build:'207',controls:3,controlCode:'wand-abc',bootloader:'0.6.1',updater:1};
 assert.deepEqual(versionLabels({firmware:17,fresh:true,receiver,schema:1}),['Firmware 17','Receiver 1.2.202 (207)']);
 assert.equal(versionLabels({firmware:17,fresh:false})[0],'Firmware 17 · last seen');
 assert.equal(versionLabels({firmware:17,fresh:true,source:'Demo'})[0],'Firmware 17 · demo');
});

test('new D5 firmware samples the adopted key pad without relabelling D6 history',()=>{
 const record=JSON.parse(fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/replacement-keys.json',import.meta.url)));
 assert.equal(record.positions['bottom-right'].pin,'D6','last confirmed physical wiring remains separate');
 assert.equal(record.adoptedNextAssignment.pin,'D5');
 assert.equal(record.adoptedNextAssignment.hasPhysicalMoveConfirmation,false);
 assert(inputsForFirmware(18).some(row=>row.pin==='D6'));
 assert(!inputsForFirmware(18).some(row=>row.pin==='D5'));
 assert(inputsForFirmware(19).some(row=>row.pin==='D5'&&row.group==='key'));
 assert(!inputsForFirmware(19).some(row=>row.pin==='D6'));
 const rows=rawGPIO({D5:{level:0,changes:1},D6:{level:0,changes:1}},19,true);
 assert.equal(rows.find(row=>row.pin==='D5').level,'LOW (0)');
 assert.equal(rows.find(row=>row.pin==='D6').level,'LOW (0)','an actual unexpected pin report remains visible');
 assert.equal(rows.find(row=>row.pin==='D6').meaning,'Unknown command');
});

test('current D6 firmware reports press and release activity after the historical D5 build',()=>{
 for(const firmware of [20,25]){
  assert(inputsForFirmware(firmware).some(row=>row.pin==='D6'&&row.group==='key'));
  assert(!inputsForFirmware(firmware).some(row=>row.pin==='D5'));
  const pins=new PinReports(firmware);pins.setObservedRest('D7');
  const sample=(level,changes)=>({D0:{level:1,changes:0},D7:{level:0,changes:0},D6:{level,changes}});
  assert.deepEqual(pins.accept(sample(1,10),1000),[]);
  assert.deepEqual(pins.accept(sample(0,11),1100),[{pin:'D6',from:1,to:0,count:1,label:'Key pressed'}]);
  assert.deepEqual(pins.accept(sample(1,12),1200),[{pin:'D6',from:0,to:1,count:1,label:'Key released'}]);
  assert.equal(rawGPIO(sample(0,13),firmware,true,null,'D7').find(row=>row.pin==='D6').level,'LOW (0)');
 }
});

test('reported pins without an app mapping still produce activity and electrical readings',()=>{
 const pins=new PinReports(25);
 assert.deepEqual(pins.accept({D3:{level:1,changes:2}},1000),[]);
 assert.deepEqual(pins.accept({D3:{level:0,changes:3}},1100),[{pin:'D3',from:1,to:0,count:1,label:'Unknown command'}]);
 assert.deepEqual(pins.accept({D3:{level:1,changes:4}},1200),[{pin:'D3',from:0,to:1,count:1,label:'Unknown command'}]);
 assert.deepEqual(pins.accept({D3:{level:1,changes:6}},1300),[{pin:'D3',from:1,to:1,count:2,label:'Unknown command'}]);
 const row=rawGPIO({D3:{level:0,changes:7}},25,true).find(row=>row.pin==='D3');
 assert.equal(row.level,'LOW (0)');assert.equal(row.meaning,'Unknown command');assert.equal(row.active,null);
 assert.deepEqual(pins.accept({D3:{level:0,changes:7}},1300+PIN_REPORT_STALE_MS+1),[],'a stale gap is a new baseline, not replayed activity');
});

test('known native session choices remain editable while the wand sleeps without claiming live effects',()=>{
 const actions={available:true,ready:false,connected:false,pointerPath:'direct',features:{device:'sense',settings:{sessionSupported:['pointerSmoothing'],sessionSelectable:['pointerSmoothing'],values:{pointerSmoothing:false},defaults:{pointerSmoothing:false},unavailable:{}}}};
 const view=receiverFeatures(actions),flag=view.flags.find(f=>f.id==='smoothing');
 assert.equal(view.live,false);assert.equal(flag.state,'inactive');assert.equal(flag.selected,false);assert(flag.canToggle);assert.match(flag.reason,/when the wand connects/i);
 assert.equal(receiverFeatures(actions,3000).flags.find(f=>f.id==='smoothing').canToggle,false);
});


test('offline feature labels do not promise a live scroll gesture or invert stop-to-click costs',()=>{
 const actions={available:true,ready:false,connected:false,features:{device:'sense',settings:{values:{heldScrolling:true,nativeDragging:true,tapToClick:true},defaults:{},sessionSelectable:['heldScrolling','nativeDragging','tapToClick']}}};
 const flags=receiverFeatures(actions).flags;
 assert.equal(flags.find(f=>f.id==='scroll').label,'Hold to scroll');
 assert.equal(flags.find(f=>f.id==='drag').label,'Hold to drag');
 assert.equal(flags.find(f=>f.id==='auto-click').selected,false);
 assert.match(flags.find(f=>f.id==='auto-click').processingPath,/mouse button yourself/);
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert.match(app,/versionLabels\(\{firmware:state\.latest\?firmwareNumber\(state\.latest\):lastKnownFirmware/,'version row must not turn a pin-layout fallback into an observed firmware number');
});

test('Magic Wand Debug View keeps its name across firmware and connection changes',()=>{
  const file=name=>fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/'+name,import.meta.url),'utf8');
  const html=file('index.html'),app=file('app.mjs');
  for(const tag of ['title','h1'])assert(html.includes(`<${tag}>Magic Wand Debug View</${tag}>`));
  assert.doesNotMatch(app,/document\.title\s*=|querySelector\(['"]h1['"]\)\.textContent\s*=/);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(ids.length,new Set(ids).size,'live updates must address exactly one element');
  for(const [,id] of app.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(id),id);
  for(const flag of receiverFeatures(null).flags.filter(flag=>flag.large))assert(ids.includes('icon-'+flag.id));
  assert.match(html,/<input type="search" id="flag-filter"/);
  assert.match(html,/<html lang="en">/,'the local bridge marks this exact tag');
});

test('Gradual scrolling has its own switch and leaves braking available',()=>{
 const keys=['pageRamp','scrollBrake','relativeScrollBrake'];
 const values={pageRamp:true,scrollBrake:true,relativeScrollBrake:true,heldScrolling:true,sustainedScroll:true};
 const settings={values,defaults:{...values},sessionSelectable:keys,sessionSupported:keys};
 const features={device:'sense',controlVersion:3,hasContextualMouseHold:true,touchFollow:{required:true},settings};
 const row=(id='page-ramp')=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.find(f=>f.id===id);
 assert(row().large && row().experiment && row().canToggle && row().defaultValue);
 assert.equal(row().state,'on');
 assert.equal(row('relative-brake').state,'on');
 assert.doesNotMatch(row().processingPath,/fresh flick/);
 settings.previews={pageRamp:{key:'pageRampVersion',labels:['Small steps','Normal start']}};
 keys.push('pageRampVersion');
 values.pageRampVersion=0;
 assert.match(row().processingPath,/fresh flick uses normal wheel steps/);
 assert.equal(row().version.current,'Normal start');
 values.pageRampVersion=1;
 assert.match(row().processingPath,/moderate first flick/);
 assert.equal(row().version.current,'Small steps');
 assert.equal(row().state,'on');
 values.pageRampVersion=0;
 values.pageRamp=false;
 assert.equal(row().state,'off');
 assert.equal(row('relative-brake').state,'on');
 values.pageRamp=true;
 for(const key of ['nativeScrollCurve','smoothPageScroll','directScrolling']){
  values[key]=true;assert.equal(row().state,'inactive',key);values[key]=false;
 }
 values.finePageScroll=true;values.finePageVersion=1;assert.equal(row().state,'inactive');
 values.finePageVersion=0;assert.equal(row().state,'on');
 features.hasContextualMouseHold=false;assert.equal(row().state,'inactive');
 features.hasContextualMouseHold=true;features.controlVersion=2;assert.equal(row().state,'inactive');
 features.controlVersion=3;delete values.pageRamp;
 assert.equal(row().state,'unknown');assert(!row().canToggle);
});

test('Smooth scrolling remains selectable under Bad and overrides Fine scroll steps',()=>{
 const keys=['smoothPageScroll','finePageScroll'];
 const values={smoothPageScroll:true,finePageScroll:true,heldScrolling:true,sustainedScroll:true};
 const settings={values,defaults:{...values},sessionSelectable:keys,sessionSupported:keys};
 const features={device:'sense',controlVersion:3,settings};
 const row=id=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.find(f=>f.id===id);
 const main=row('smooth-page');
 assert(!main.large&&main.bad&&main.canToggle&&main.defaultValue&&main.processingPath);
 assert.equal(main.state,'on');
 assert.equal(row('fine-page').state,'inactive');
 assert.match(row('fine-page').reason,/Smooth scrolling/);
 values.smoothPageScroll=false;
 assert.equal(row('smooth-page').state,'off');
 assert.equal(row('fine-page').state,'on');
 values.smoothPageScroll=true;
 for(const key of ['sustainedScroll','heldScrolling']){
  values[key]=false;assert.equal(row('smooth-page').state,'inactive');values[key]=true;
 }
 features.controlVersion=2;assert.equal(row('smooth-page').state,'inactive');
 features.controlVersion=3;delete values.smoothPageScroll;
 assert.equal(row('smooth-page').state,'unknown');assert(!row('smooth-page').canToggle);
});

test('circle and fine steps follow live values, defaults, hover notes and session support',()=>{
 const keys=['circleScreenshot','finePageScroll'];
 const values={circleScreenshot:true,finePageScroll:false};
 const settings={values,defaults:{...values,finePageScroll:true},sessionSelectable:keys,sessionSupported:keys};
 const flags=receiverFeatures({available:true,connected:true,ready:true,features:{device:'sense',controlVersion:3,settings}}).flags;
 for(const key of keys){
  const row=flags.find(f=>f.setting===key);
  assert(row.canToggle&&row.defaultValue&&row.processingPath);
  assert.equal(row.state,values[key]?'on':'off');
 }
});

test('debug status follows the native update through offline handoff, progress, verification and timeout',()=>{
 const view=(state,fields={},age=0)=>firmwareUpdateView({available:true,ready:false,connected:false,firmwareUpdate:{state,...fields}},age);
 for(const stage of ['preparing','challenging','authorizing','handingOver','transferring'])assert.equal(view(stage).label,'Updating firmware');
 assert.equal(view('transferring',{acknowledgedBytes:17,imageBytes:40}).label,'Updating firmware · 42%');
 assert.equal(view('transferring',{acknowledgedBytes:41,imageBytes:40}).label,'Updating firmware');
 assert.equal(view('restarting').label,'Reconnecting');
 for(const stage of ['verifying','reconciling'])assert.equal(view(stage).label,'Checking firmware');
 assert.equal(view('failed').detail,'Wand not connected');
 assert.equal(view('failed').failed,true);
 for(const stage of ['idle','unknown','done'])assert.equal(view(stage),null);
 assert.equal(view('transferring',{},3000),null);
 assert.equal(firmwareUpdateView({available:false,firmwareUpdate:{state:'restarting'}}),null);
});
test('Single hold to resize is a More session switch with an independent default',()=>{
 const settings={values:{singleHoldResize:true,nativeDragging:true},defaults:{singleHoldResize:true},sessionSupported:['singleHoldResize'],sessionSelectable:['singleHoldResize']};
 const features={device:'sense',controlVersion:3,hasContextualMouseHold:true,nativeMouseDrag:true,settings};
 const flag=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.find(f=>f.id==='single-resize');
 assert(!flag().large && flag().defaultValue && flag().canToggle && flag().selected);
 assert.equal(flag().state,'on');assert.match(flag().processingPath,/window edge/);
 settings.values.singleHoldResize=false;settings.sessionOnly=['singleHoldResize'];
 assert(flag().sessionOnly && flag().defaultValue && !flag().selected);assert.equal(flag().state,'off');
 settings.values.nativeDragging=false;assert.equal(flag().state,'inactive');assert.match(flag().reason,/dragging/);
 features.hasContextualMouseHold=false;assert.match(flag().reason,/scroll/);
 settings.sessionSelectable=[];assert(!flag().canToggle);
});
test('Native triple-click stays in More and yields to the screenshot shortcut',()=>{
 const defaults={nativeTripleClick:true,screenshotTripleClick:false};
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults)};
 const features={device:'sense',nativeMouseDrag:true,settings};
 const actions={available:true,ready:true,connected:true,features};
 const flag=()=>receiverFeatures(actions).flags.find(f=>f.id==='native-triple');
 assert(!flag().large && flag().canToggle && flag().processingPath && flag().defaultValue);
 assert.equal(flag().state,'on');
 settings.values.nativeTripleClick=false;assert.equal(flag().state,'off');
 settings.values={...defaults,screenshotTripleClick:true};
 assert.equal(flag().state,'inactive');assert.equal(flag().selected,true);
 assert.match(flag().reason,/Screenshot triple-click/);
 settings.values={...defaults};features.nativeMouseDrag=false;
 assert.equal(flag().state,'inactive');
 delete settings.values.nativeTripleClick;
 assert.equal(flag().state,'unknown');assert(!flag().canToggle);
});
test('both late movement comparisons stay selectable in More with playback precedence',()=>{
 const defaults={pointerPlayback:false,pointerCatchup:false,pointerOutputInterpolation:false};
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults)};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',settings}};
 const flag=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 for(const id of ['playback','catchup']){
   assert(flag(id).canToggle && !flag(id).large && flag(id).processingPath);
   assert.equal(flag(id).defaultValue,false);assert.equal(flag(id).state,'off');
 }
 settings.values={pointerPlayback:true,pointerCatchup:true,pointerOutputInterpolation:true};
 assert.equal(flag('playback').state,'on');
 for(const id of ['catchup','output-interpolation']){
   assert.equal(flag(id).state,'inactive');assert.equal(flag(id).selected,true);
   assert.match(flag(id).reason,/Play back/);
 }
 settings.values.pointerPlayback=false;assert.equal(flag('catchup').state,'on');
});


test('Holding still detection is the single active choice even with old settings. Screenshot cursor stays separate',()=>{
 const defaults={steadyAim:true,tinyShakeSmoothing:true,holdingStillDetection:true,circleScreenshot:true,screenshotCursor:false};
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults),sessionSelectable:Object.keys(defaults)};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',settings}};
 const flag=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 assert(!flag('tiny-shake')&&!flag('steady-aim'));
 assert(flag('stillness').large&&flag('stillness').canToggle&&flag('stillness').defaultValue);
 assert.equal(flag('stillness').state,'on');
 assert(!flag('shot-cursor').large&&flag('shot-cursor').canToggle&&!flag('shot-cursor').defaultValue);
 settings.values.screenshotCursor=true;assert.equal(flag('shot-cursor').state,'on');
 actions.pointerPath='tuned';assert.equal(flag('stillness').state,'inactive');
 settings.values.circleScreenshot=false;assert.equal(flag('shot-cursor').state,'inactive');
});

test('Gyro rotation stays on by default with Rotation compensation in More',()=>{
 const settings={values:{gyroRotation:true,orientationCompensation:true},defaults:{gyroRotation:true},sessionSelectable:['gyroRotation'],sessionSupported:['gyroRotation']};
 const actions={available:true,ready:true,connected:true,pointerPath:'tuned',features:{device:'sense',settings}};
 const flag=()=>receiverFeatures(actions).flags.find(f=>f.id==='gyro-rotation');
 assert(!flag().large && flag().canToggle && flag().processingPath && flag().defaultValue);
 assert(!receiverFeatures(actions).flags.find(f=>f.id==='rotation').large);
 assert.match(flag().note,/40 ms/);
 assert.equal(flag().state,'inactive');
 actions.features.deskCalibration={known:true};
 assert.equal(flag().state,'on');
 settings.values.gyroRotation=false;assert.equal(flag().state,'off');
 settings.values.orientationCompensation=false;assert.equal(flag().state,'inactive');
 assert.match(flag().reason,/Rotation compensation/);
 delete settings.values.gyroRotation;assert.equal(flag().state,'unknown');assert(!flag().canToggle);
});

test('Automatic calibration is a More session control showing confirmed desk checks only',()=>{
 const settings={values:{automaticCalibration:true},defaults:{automaticCalibration:true},
   sessionSelectable:['automaticCalibration'],sessionSupported:['automaticCalibration']};
 const state={known:false,saved:false,phase:'waiting'};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',settings,deskCalibration:state}};
 const first=()=>receiverFeatures(actions).flags.find(f=>f.id==='desk-calibration');
 assert.equal(first().id,'desk-calibration');assert(!first().large && first().canToggle && first().defaultValue && first().processingPath);
 assert.match(first().note,/Not calibrated/);
 state.motionNotice='Leave the wand on the desk.';
 assert.equal(receiverFeatures(actions).motionNotice,state.motionNotice);
 assert.equal(first().note,state.motionNotice);
 assert.equal(receiverFeatures(actions,3500).motionNotice,'');
 assert.equal(receiverFeatures({...actions,connected:false}).motionNotice,'');
 state.known=true;assert.equal(receiverFeatures(actions).motionNotice,'');
 state.known=false;delete state.motionNotice;
 state.phase='checking';assert.match(first().note,/Calibrating/);
 state.known=true;state.phase='checked';assert.match(first().note,/couldn’t be saved/);
 state.saved=true;assert.match(first().note,/Saved/);
 state.phase='mismatch';assert.match(first().note,/previous/);
 settings.values.automaticCalibration=false;assert.equal(first().state,'off');assert.match(first().note,/last saved/);
 actions.connected=false;assert.equal(first().state,'inactive');assert.doesNotMatch(first().note,/Saved/);
});

test('New pins keep their slots above the earlier default-on order, independent of current selection',()=>{
 const keys=['clickAtPress','wandAnimations','steadyAim','gyroRotation','buttonJoltGuard','holdingStillDetection','nativeTripleClick','longGapProtection','finePageScroll','tinyShakeSmoothing','flickScroll'];
 const defaults=Object.fromEntries(keys.map(k=>[k,!['steadyAim','holdingStillDetection','finePageScroll','flickScroll'].includes(k)]));
 const settings={defaults,values:{...defaults},sessionSupported:keys,sessionSelectable:keys};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const rows=()=>receiverFeatures(actions).flags;
 const flags=rows();
 const recent=['review-outline','pointer-trail','cinematic-spells','recording-eight','zone-play','switch-wands','notification-drag','page-ramp','early-scroll','better-taps','editor-history','upward-aim','pause-hud','pause-review','hud-transitions','hud-right-click','relative-brake','on-pad-double','nature-trail','hud-backgrounds','pulse-speed','app-gestures','held-shortcuts','debug-shortcut','calibration-notice','calm-hud','flow-circling','header-drag','move-hud','recording-preview','spell-stats','bedtime-trail','free-aim','ink-reader','ink-exit','nearest-hud','outer-levels','trail-transitions','landing-aim','live-voice','voice-notice','ink-screenshot','ink-history'];
 const pins=flags.filter(f=>f.large).map(f=>f.id);
 assert.deepEqual(pins.slice(0,recent.length),recent);
 const saved=pins.slice(recent.length).reverse();
 assert.deepEqual(pinnedOrder(pins,['gone',...saved]),[...recent,...saved]);
 for(const group of [f=>f.large&&!recent.includes(f.id),f=>!f.large&&!f.older&&!f.bad,f=>f.older,f=>f.bad]){
  const order=flags.filter(f=>![...movedToMore,'op1-aim','native-curve'].includes(f.id)&&group(f)).map(f=>Number(f.defaultValue===true));
  assert.deepEqual(order,order.slice().sort((a,b)=>b-a));
 }
 for(const key of keys)settings.values[key]=!settings.values[key];
 assert.deepEqual(flags.map(f=>f.id),rows().map(f=>f.id));
 assert(!flags.find(f=>f.id==='native-triple').large);for(const id of ['auto-click','flick','rotation','playback','output-interpolation'])assert(!flags.find(f=>f.id===id).large,id);
 for(const key of ['jolt','stillness'])assert(flags.find(f=>f.id===key).large);
 assert(!flags.find(f=>f.id==='fine-page').older);
 assert(flags.find(f=>f.id==='fine-page').large);
 assert.deepEqual(pins.slice(recent.length,recent.length+1),['press-point']);
 assert(flags.find(f=>f.id==='pointer-trail').large);
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 assert(!app.includes("card.addEventListener('click'"));
 assert(app.includes("button.addEventListener('click',()=>toggleFeature(node.flag))"));
});

test('The preview uses the zero for each report, and the chart keeps its raw rate',()=>{
 const s=setup();
 const p=packet(1,100);
 const sample={...p,imu:{...p.imu,gx:2,gy:-1,gz:0.5},gyroZero:[2,-1,0.5]};
 s.accept(sample,0);s.accept({...sample,seq:2,ms:150},50);
 assert.deepEqual(s.orientation,[0,0,0]);assert.equal(s.latestGyro.imu.gx,2);
 s.accept({...sample,seq:3,ms:200,gyroZero:[1,-1,0.5]},100);
 assert.deepEqual(s.orientation,[0.05,0,0]);
 s.accept({...sample,seq:4,ms:250,gyroZero:[NaN,3,4]},150);
 assert(Number.isFinite(s.orientation[0])&&s.orientation[0]>0.14);
});

test('Offset gauge uses signed board rates, fixed 3D axes and a safe empty state',()=>{
 for(const bad of [null,undefined,[0],[1,2,NaN],[11,0,0]])assert.equal(gyroOffsetArrow(bad),null);
 assert.equal(gyroOffsetArrow([0,0,0]).kind,'zero');
 assert.equal(gyroOffsetArrow([1,1,1]).kind,'away');
 assert.equal(gyroOffsetArrow([-1,-1,-1]).kind,'toward');
 assert.equal(gyroOffsetArrow([0,0,1]).angle,-90);
 const a=gyroOffsetArrow([1,-2,0.5]);
 assert.equal(a.degrees,'X +1.000   Y −2.000   Z +0.500');
 assert.equal(a.length,gyroOffsetArrow([2,-4,1]).length);
 assert(a.angle<0 && a.angle>-90);
 const s=setup(),raw=packet(1,100);
 s.accept(raw,0);s.accept({...raw,seq:2,ms:150},50);
 assert.equal(s.orientation[0],0.1);
 s.accept({...raw,seq:3,ms:200,gyroZero:[2,3,4]},100);
 assert.equal(s.orientation[0],0.1);
 s.zero();assert.deepEqual(s.orientation,[0,0,0]);assert.deepEqual(s.latestGyro.gyroZero,[2,3,4]);
 s.accept({...raw,seq:4,ms:3000,gyroZero:[1,1,1]},2900);
 assert.deepEqual(s.orientation,[0,0,0]);
 s.connect('Bluetooth');assert.equal(s.latestGyro,null);
});

import {sensorRateView} from '../hardware/xiao-wand-dashboard/model.mjs';
test('Sensor rate shows the actual and requested rates separately and qualifies voltage history',()=>{
 const features={device:'sense',sensorRates:[104,208,416],rates:{sensorHz:416,state:'pending'},
  settings:{values:{sensorRate:208},defaults:{sensorRate:416},sessionOnly:['sensorRate'],sessionSelectable:['sensorRate']},
  rateComparison:[{hz:104,activeSeconds:4500,comparedSeconds:3600,dropMV:24},{hz:208,activeSeconds:600,comparedSeconds:550,dropMV:3}]};
 const a={features,available:true,connected:true,ready:true};
 const view=()=>sensorRateView(a,receiverFeatures(a,0));
 assert.equal(view().editable,true);assert.equal(view().rows[1].selected,true);
 assert.match(view().current,/Wand 416 Hz.*Default 416 Hz.*Session 208 Hz.*Waiting/);
 assert.match(view().rows[0].detail,/24.0 mV/);assert.match(view().rows[1].detail,/Collecting/);
 features.rates.state='rejected';assert.match(view().current,/rejected/);
 features.rates.state='timeout';assert.match(view().current,/No confirmation/);
 features.rates.sensorHz=208;features.rates.state='confirmed';assert.doesNotMatch(view().current,/Waiting/);
 a.paused=true;assert.match(view().note,/Debug keeps the sensor active/);
 a.connected=false;assert.equal(view().editable,false);assert.doesNotMatch(view().current,/Wand 208/);
 assert.equal(sensorRateView(null,receiverFeatures(null,0)).visible,false);
});

test('direct wiring routes all four keys plus the normally closed mouse and touch pad',()=>{
 for(const version of [28]){
  const pins=new PinReports(version);pins.keyPositions={};
  const idle={D2:0,D0:0,D8:1,D6:1,D7:1,D9:1};
  const levels=Object.fromEntries(Object.entries(idle).map(([k,level])=>[k,{level,changes:0}]));
  assert.deepEqual(pins.accept(structuredClone(levels),0),[]);
  assert.deepEqual(contactsForFirmware(version),{press:'D2',rest:null});
  assert.equal(clickState(0,null,version),'Released');
  assert.equal(clickState(1,null,version),'Pressed');
  for(const [key,pin] of Object.entries({thumb:'D2',index:'D8',middle:'D7'}))
    assert.equal(buttonPin(BUTTONS.find(b=>b.key===key),version),pin);
  let now=0;
  for(const [pin,label] of Object.entries({D8:'Top left',D6:'Top right',D7:'Bottom left',D9:'Bottom right',D2:'Mouse button',D0:'touch'})){
    for(const changes of [1,2]){
      const down=changes===1,edge=down?'pressed':'released';
      levels[pin]={level:down?1-idle[pin]:idle[pin],changes};
      const message=pin==='D0'?(down?'Touchpad touched':'Touchpad not touched'):label+' '+edge;
      assert.deepEqual(pins.accept(structuredClone(levels),now+=25),[{pin,label:message,count:1,from:1-levels[pin].level,to:levels[pin].level}]);
    }
  }
 }
});

test('Mouse click accuracy is an optional diagnostic in More, starts off and distinguishes separate reports from one signal',()=>{
 const settings={values:{op1Aim:false},defaults:{op1Aim:false},sessionSupported:['op1Aim'],sessionSelectable:['op1Aim']};
 const actions={available:true,ready:true,connected:true,paused:false,features:{device:'sense',hasContextualMouseHold:true,settings}};
 const flag=()=>receiverFeatures(actions).flags.find(f=>f.id==='op1-aim');
 assert.deepEqual(receiverFeatures(actions).flags.filter(f=>f.diagnostic).map(f=>f.id).sort(),['calibration-notice','op1-aim','spell-stats','update-room']);
 assert(flag().canToggle && !flag().large && flag().processingPath);
 assert.match(flag().diagnostic,/won’t steady your aim/);assert.equal(flag().experiment,null);
 assert.equal(flag().defaultValue,false);assert.equal(flag().state,'off');
 settings.values.op1Aim=true;settings.sessionOnly=['op1Aim'];
 assert.equal(flag().state,'on');assert(flag().sessionOnly);assert.match(flag().note,/Ready.*Click once/);
 actions.features.op1Aim={samples:3,mean:1.5,last:2.8,legacy:false};
 assert.match(flag().note,/Last 2.8 pt · Average 1.5 pt · 3 taps · One switch signal/);
 actions.features.op1Aim.legacy=true;assert.match(flag().note,/No separate rest signal/);
 actions.features.op1Aim.early=4;assert.match(flag().note,/rest contact 4.0 pt/);
 actions.paused=true;assert.equal(flag().state,'inactive');assert(flag().canToggle);
 actions.connected=false;assert.doesNotMatch(flag().note,/2.8 pt/);
});

test('Touch and click light remains available during pause independently of touch to move',()=>{
 const settings={values:{touchLight:true,touchToMove:false},defaults:{touchLight:true},sessionSupported:['touchLight'],sessionSelectable:['touchLight']};
 const actions={available:true,ready:true,connected:true,paused:true,features:{device:'sense',touchFollow:{required:true},settings}};
 const flag=()=>receiverFeatures(actions).flags.find(f=>f.id==='touch-light');
 assert.equal(flag().state,'on');assert.equal(flag().defaultValue,true);
 assert(flag().canToggle && flag().processingPath);assert.match(flag().note,/Touch the pad for dim blue.*bright blue.*Blue pulses.*dim green.*Red stays on/);
 actions.features.touchFollow.required=false;
 assert.equal(flag().state,'on');
 settings.values.touchLight=false;settings.sessionOnly=['touchLight'];
 assert.equal(flag().state,'off');assert(flag().sessionOnly);
 actions.features.touchFollow.required=false;settings.sessionSelectable=[];
 assert.equal(flag().state,'inactive');assert(!flag().canToggle);
});

test('Receiver calibration labels the same four contacts in activity and the raw grid',async()=>{
 const {positionsForFirmware,inputColour}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const map={'bottom-left':'D9','top-left':'D6','top-right':'D8','bottom-right':'D7'};
 const pins=new PinReports(28);
 pins.keyPositions={};pins.calibration=map;
 assert.equal(positionsForFirmware({},28)['bottom-left'].pin,'D7');
 assert.equal(positionsForFirmware({},28,{...map,'top-left':'D9'})['bottom-left'].pin,'D7');
 assert.equal(new Set([...Object.keys(map),'touch','press','touchAndPress'].map(inputColour)).size,6);
 assert.equal(inputColour("press"),inputColour("touchAndPress"));
 const levels=Object.fromEntries(Object.values(map).map(pin=>[pin,{level:1,changes:0}]));
 let t=0; pins.accept(levels,t++);
 for(const [position,pin] of Object.entries(map)){
   const label=position.replace('-',' ');
   for(const level of [0,1]){
     const value={...levels,[pin]:{level,changes:level+1}};
     const [event]=pins.accept(value,t++);
     assert.ok(event.label.toLowerCase().includes(label)&&event.pin===pin);
     assert.ok(rawGPIO(value,28,true,{},null,map).find(r=>r.pin===pin).meaning.toLowerCase().includes(label));
     levels[pin]=value[pin];
   }
 }
});

test('pinned Debug stays live for calibration, rebaselines on restart and reloads only changed page code',async()=>{
 const {debugRefresh}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const live={page:'bundleA',revision:'bundleA',previousReader:'old',reader:'old'};
 assert.equal(debugRefresh(live),'live');
 assert.equal(debugRefresh({...live,previousReader:null}),'live');
 assert.equal(debugRefresh({...live,reader:'new'}),'baseline');
 assert.equal(debugRefresh({...live,revision:null}),'live');
 const updated={...live,revision:'bundleB',reader:'new'};
 assert.equal(debugRefresh(updated),'reload');
 assert.equal(debugRefresh({...updated,busy:true}),'baseline');
 assert.equal(debugRefresh({...updated,attempted:'bundleB'}),'baseline');
 assert.equal(debugRefresh({...updated,previousReader:'new',attempted:'bundleB'}),'live');
 assert.equal(debugRefresh({...updated,page:'bundleB',previousReader:'new'}),'live');
});

test('Physical key map separates both switch contacts from pad and reported button',async()=>{
 const {liveContacts,PinReports}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 assert.deepEqual(liveContacts(28,'D7'),{press:'D2',second:null,optional:false,touch:'D0'});
 assert.deepEqual(liveContacts(26,'D7'),{press:'D0',second:'D7',optional:false,touch:'D4'});
 assert.deepEqual(liveContacts(27),{press:'D0',second:'D7',optional:true,touch:'D4'});
 const r=new PinReports(28),row=(n,t)=>({D0:{level:1,changes:522},D2:{level:n%2,changes:n},D9:{level:1,changes:t}});
 r.accept(row(466,2),10);assert.deepEqual(r.changesAt,{});
 r.accept(row(467,2),70);assert.deepEqual(r.changesAt,{D2:{now:70,count:1}});
 r.accept(row(468,2),200);assert.equal(r.changesAt.D2.now,200);
 r.accept(row(470,2),225);assert.deepEqual(r.changesAt.D2,{now:225,count:2});
 r.accept(row(0,0),250);assert.deepEqual(r.changesAt,{});
});
test('Native curve has a single owner, old trial overrides it, bad feedback and delays are separate',()=>{
 const values={nativeScrollCurve:true,smoothPageScroll:false,heldScrolling:true,sustainedScroll:true,resumeHUDSelection:false,parkedHUDTouch:false,scrollBrake:true,directScrolling:false};
 const keys=Object.keys(values);
 const settings={values,defaults:{...values},sessionSelectable:keys,sessionSupported:keys};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const view=()=>receiverFeatures(actions).flags,row=id=>view().find(f=>f.id===id);
 assert(!row('native-curve').large && row('native-curve').canToggle);
 const speed=view().filter(f=>f.scrollPeers);
 assert.deepEqual(speed.map(f=>f.id).sort(),['direct-scroll','native-curve','relative-brake','scroll-brake','scroll-latch','smooth-page']);
 assert(row('native-curve').scrollPeers.includes('smooth-page'),'the competing curve is in More, reachable from the card');
 for(const f of speed) {
   assert.equal(view().filter(other=>other.id===f.id).length,1);
   for(const id of f.scrollPeers)assert(id!==f.id && row(id).scrollPeers);
 }
 assert.match(row('direct-scroll').processingPath,/Off uses Enhanced/);
 const parked=row('parked-hud');
 assert(parked.large && parked.canToggle && parked.selected===false && parked.defaultValue===false);
 assert.equal(parked.setting,'parkedHUDTouch');
 assert.match(parked.processingPath,/double-click to close/);
 assert.match(parked.processingPath,/Off uses the HUD key/);
 assert.match(parked.processingPath,/move the desktop pointer/);
 assert.match(row('resume-hud').processingPath,/Off keeps .* selected/);
 values.resumeHUDSelection=false;
 assert.equal(row('resume-hud').state,'off');
 values.resumeHUDSelection=true;
 values.parkedHUDTouch=true;
 assert.equal(row('parked-hud').state,'on');
 values.parkedHUDTouch=false;
 assert.equal(row('parked-hud').state,'off');
 assert(row('parked-hud').large && row('resume-hud').selected);
 assert(!row('pad-free-double').large && row('pad-free-double').good);
 assert(row('direct-scroll').experiment.includes('Enhanced'));
 assert(row('scroll-brake').large && row('scroll-brake').experiment.includes('fast flick'));
 assert(row('early-scroll').large && row('early-scroll').experiment && !row('single-resize').large);
 values.directScrolling=true;
 assert.equal(row('scroll-brake').reason,row('native-curve').reason);
 assert.equal(row('direct-scroll').selected,true);
 assert.equal(row('native-curve').state,'inactive');
 assert.equal(row('smooth-page').state,'inactive');
 assert.match(row('native-curve').reason,/Direct scrolling/);
 values.directScrolling=false;
 assert(row('scroll-brake').large && row('scroll-brake').defaultValue && row('scroll-brake').canToggle);
 assert(!row('desk-calibration').large);
 assert.deepEqual(view().filter(f=>f.bad).map(f=>f.id).sort(),['catchup','hud-touch','output-interpolation','rainbow-shot','smooth-page']);
 for(const f of view().filter(f=>f.bad)){assert(f.large===(!!f.delay&&!movedToMore.includes(f.id)) && !f.older && f.bad.length>20);assert.match(f.label,/^\(Bad\) /)}
 assert.match(row('smooth-page').bad,/Back and Forward/);
 assert.equal(row('smooth-page').defaultValue,false);
 assert.equal(row('native-curve').state,'on');
 assert.equal(row('native-curve').defaultValue,true);
 assert.equal(row('native-curve').selected,true);
 assert(!row('resume-hud').large && row('resume-hud').canToggle);
 assert.equal(row('resume-hud').defaultValue,false);
 assert.equal(row('resume-hud').experiment,null);assert.match(row('resume-hud').processingPath,/After Copy or Paste.*Enter either way/);
 assert.match(row('scroll-brake').label,/back to slow/i);
 assert.match(row('native-curve').label,/speed up or slow down/i);
 assert.match(row('native-curve').processingPath,/same direction/);
 values.nativeScrollCurve=false;
 assert(!row('native-curve').selected&&!row('smooth-page').selected);
 assert.match(row('native-curve').processingPath,/immediate boost/);
 assert.equal(row('native-curve').defaultValue,true);
 values.nativeScrollCurve=true;
 values.smoothPageScroll=true;
 assert.equal(row('smooth-page').state,'on');
 assert.equal(row('native-curve').state,'inactive');assert.equal(row('native-curve').selected,true);
 assert.match(row('native-curve').reason,/Smooth scrolling/);
 values.smoothPageScroll=false;assert.equal(row('native-curve').state,'on');
 values.nativeScrollCurve=false;assert.equal(row('native-curve').state,'off');
 for(const id of ['native-curve','smooth-page','scroll','output-interpolation','smoothing','playback','jolt','stillness','scroll-smoothing','filtering','auto-click'])assert(row(id).delay,id);
 for(const id of ['op1-aim','catchup','rainbow-shot','gyro-rotation','touch-light','single-resize','desk-calibration','fractional-steps'])assert(!row(id).delay,id);
});

test('every flag has hover help and only its effective interaction gets a timing',async()=>{
 const {featureHint,switchHint,FEATURE_PROCESSING_PATHS}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const keys=Object.keys(FEATURE_PROCESSING_PATHS);
 const values=Object.fromEntries(keys.map(key=>[key,true]));
 const settings={values,defaults:{...values},sessionSelectable:keys,sessionSupported:keys};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',controlVersion:3,settings}};
 const view=()=>receiverFeatures(actions).flags;
 for(const f of view()){
   assert(f.processingPath && featureHint(f).includes(f.processingPath),f.id);
   const lines=featureHint(f);
   assert(lines.indexOf('How it works')>0&&lines.indexOf('Why it’s here')>0&&lines[lines.indexOf('Why it’s here')+1].length>20,f.id);
   assert(switchHint(f).some(line=>/^\d{1,2} [A-Z][a-z]{2} 20\d{2} · /.test(line)),f.id);
   if(f.delay)assert(f.delay.why&&f.delay.marginal&&f.delay.rank<=f.delay.count&&f.delay.when);

   if(f.bad)assert(featureHint(f).includes(f.bad));
   if(f.delay){
     assert.match(f.delay.badge,/ms|Variable/);
     assert((f.large||movedToMore.includes(f.id)) && /^(Overlaps|Replaces|Can add|Can follow)/.test(f.delay.combines),f.id);
     assert(featureHint(f).includes(f.delay.combines));
     const hint=featureHint(f);
     assert.equal(hint[1],f.note);
     const timing=hint.find(line=>line.endsWith(f.delay.badge));
     assert(timing && hint.indexOf(f.delay.detail)<hint.indexOf(timing));
     assert.equal(/^(If on|When active)/.test(timing),f.state!=='on');
   }
 }
 const row=id=>view().find(f=>f.id===id);
 assert.equal(row('native-curve').state,'inactive');
 values.directScrolling=values.smoothPageScroll=values.holdingStillDetection=false;
 assert(featureHint(row('native-curve')).some(line=>/^80 ms/.test(line)));
 assert.match(row('jolt').delay.badge,/50 .*70 ms.*200 ms.*220 ms/);
 assert.equal(row('jolt').delay.ms,220);
 assert.match(row('jolt').processingPath,/200 ms.*220 ms/);
 assert.match(row('jolt').delay.marginal,/small selection can lose/);
 assert.match(row('scroll').delay.detail,/Both start at the press/);
 assert(!row('gyro-rotation').delay);
 assert(featureHint(row('smooth-page')).includes(row('smooth-page').bad));
});

test('debug identifies the loaded page and does not turn one mouse contact into two',async()=>{
 const {debugVersion,mouseContactSummary}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 assert.equal(debugVersion('abce543','abce543',279),'Debug (279) · Current');
 assert.equal(debugVersion('abce543','abce544',279),'Debug (279) · Update available');
 assert.match(debugVersion('abce543',false),/Can’t check/);
 assert.match(mouseContactSummary(28,'D7'),/Mouse button D2 · No second contact sampled · Touchpad D0/);
 assert.match(mouseContactSummary(26,'D7'),/Mouse press D0 · Rest D7 · Touchpad D4/);
});

test('instant help explains the winning aim control without turning off session choices',async()=>{
 const {featureHint,FEATURE_PROCESSING_PATHS}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const keys=Object.keys(FEATURE_PROCESSING_PATHS),values=Object.fromEntries(keys.map(key=>[key,false]));
 const settings={values,defaults:{...values,upwardAim:true},sessionSelectable:keys,sessionSupported:keys};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',controlVersion:3,deskCalibration:{known:true},settings}};
 const row=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 values.fractionalPointer=values.upwardAim=true;
 assert(row('stillness').large);
 assert.equal(row('upward-aim').defaultValue,true);
 assert.match(row('upward-aim').reason,/Rotation compensation.*Gyro rotation/);
 values.orientationCompensation=values.gyroRotation=true;
 assert.equal(row('upward-aim').state,'on');
 actions.features.deskCalibration.known=false;
 assert.match(row('upward-aim').reason,/Automatic calibration/);
 for(const filtering of [false,true])for(const still of [false,true]){
   actions.pointerPath=filtering?'tuned':'direct';
   values.holdingStillDetection=still;
   const active=row('stillness');
   assert.equal(active.selected,still);
   assert.equal(active.state,filtering?'inactive':still?'on':'off');
   if(filtering)assert.match(active.reason,/Pointer filtering/);
   assert(featureHint(active).includes(active.note));
   assert(featureHint(row('smooth-page')).includes(row('smooth-page').note));
 }
});

test('each feature shows when it first appeared in Debug, independent of its state',async()=>{
 const {featureAge,receiverFeatures}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 for(const {id} of receiverFeatures(null).flags){
  const added=featureAge(id,Date.now())?.added;
  assert(Number.isFinite(added),id);
  for(const [seconds,label] of [[0,'Just added'],[60,'Added 1 minute ago'],[7200,'Added 2 hours ago'],[86400,'Added 1 day ago'],[1209600,'Added 2 weeks ago']]){
   const now=added+seconds*1000,age=featureAge(id,now);
   assert.equal(age.label,label);assert(age.next>now);
  }
 }
});

test('every flag has a dated example and real inputs, including inactive controls',async()=>{
 const {stories}=await import('../hardware/xiao-wand-dashboard/film-stories.mjs');
 const {handPose}=await import('../hardware/xiao-wand-dashboard/films.mjs');
 const {channels}=await import('../hardware/xiao-wand-dashboard/live-instruments.mjs');
 const {showDemo,measurement,reading}=await import('../hardware/xiao-wand-dashboard/feature-visuals.mjs');
 const {featureAge}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const rows=receiverFeatures(null).flags;
 assert.deepEqual(Object.keys(stories).sort(),rows.map(row=>row.id).sort());
 const blank=measurement({time:10});
 assert.equal(blank.press,null);assert.equal(blank.speed,null);assert.equal(blank.quiet,null);
 for(const f of rows){
  const fields=channels(f.id);
  assert(fields.length&&fields.every(k=>k in blank),f.id);
  assert.equal(showDemo(f),f.large,f.id);
  assert(showDemo({...f,state:'on'}));
  assert(!showDemo({...f,large:false,selected:true,state:'inactive'}));
  const {added}=featureAge(f.id,Date.now());
  for(const [elapsed,label] of [[10,'Just added'],[60,'1 minute ago'],[7200,'2 hours ago'],[86400,'1 day ago'],[604800,'1 week ago']]){
   assert(featureAge(f.id,added+elapsed*1000).label.endsWith(label));
  }
  assert(stories[f.id].length>=4);
  for(const [i,[caption]] of stories[f.id].entries()){
   assert(caption.length>10);
   for(const t of [0,.1,.42,.7,1]){
     const pose=handPose(f.id,i,t);
     for(const k of ['pitch','yaw','roll','press','touch'])assert(Number.isFinite(pose[k]),f.id);
   }
  }
 }
 assert.equal(handPose('pad-free-double',1,.42).touch,0);
 assert.equal(handPose('pad-free-double',3,.42).touch,1);
 assert.equal(handPose('upward-aim',3,.42).pitch,105);
 assert.equal(handPose('pointer-trail',0,0).touch,0);
 assert.equal(handPose('pointer-trail',0,.25).touch,1);
 assert.equal(handPose('pointer-trail',0,.25).press,0);
 assert.match(stories['flow-circling'][5][0],/back and forth/);
 for(const [index,key] of [undefined,'bottom-pair','bottom-pair',undefined].entries()){
   const pose=handPose('debug-shortcut',index,.46);
   assert.equal(pose.key,key);assert.equal(pose.press,0);assert.equal(pose.touch,0);
 }
 assert.equal(handPose('flow-circling',0,.42).key,'bottom-right');
 for(let step=1;step<stories['flow-circling'].length;step++){
   const poses=Array.from({length:21},(_,i)=>handPose('flow-circling',step,i/20));
   assert(poses.every(p=>p.touch===1&&p.press===0&&!p.key));
   assert(poses.some(p=>p.yaw<0)&&poses.some(p=>p.yaw>0));
   if(step===5)assert(poses.every(p=>p.pitch===10));
   else assert(poses.some(p=>p.pitch<10)&&poses.some(p=>p.pitch>10));
 }
 assert(handPose('flow-circling',4,1).yaw>handPose('flow-circling',1,1).yaw);
 const packet={imuFlags:3,imu:{gx:4,gy:1,gz:-3,ax:0,ay:1,az:0},gyroZero:[1,1,1]};
 const input=measurement({time:20,packet,press:false,touch:true,facts:{steadyReading:true,rates:{sensorHz:416,reportsPerSecond:188,pointerEventsPerSecond:0}}});
 assert.equal(input.speed,5);assert.equal(input.gravity,1);assert.equal(input.quiet,true);
 assert.equal(reading('pointer',input.pointer),'0/s');assert.equal(reading('press',input.press),'Up');
 assert.equal(reading('touch',input.touch),'Touched');
 const asleep=measurement({packet:{...packet,imuFlags:1},time:30});
 assert.equal(asleep.speed,null);assert.equal(asleep.gravity,1);assert.equal(asleep.quiet,null);
});

test('double-click off the pad is separate from native triple-click and respects screenshot ownership',()=>{
 const values={padFreeDoubleClick:true,nativeTripleClick:false,screenshotTripleClick:false};
 const settings={values,defaults:{...values},sessionSelectable:Object.keys(values)};
 const flag=()=>receiverFeatures({connected:true,available:true,ready:true,pointerPath:'direct',features:{device:'sense',nativeMouseDrag:true,settings}}).flags.find(f=>f.id==='pad-free-double');
 assert(flag().canToggle&&!flag().large&&flag().defaultValue&&flag().state==='on');
 values.screenshotTripleClick=true;assert.equal(flag().state,'inactive');
 values.screenshotTripleClick=false;values.padFreeDoubleClick=false;assert.equal(flag().state,'off');
});

test('live readings show short taps, separate motion gaps and use one sample for the steady box and point',async()=>{
 const {measurement,contactEdges}=await import('../hardware/xiao-wand-dashboard/feature-visuals.mjs');
 const packet={imuFlags:3,imu:{gx:12,gy:0,gz:0,ax:0,ay:1,az:0},gyroZero:[0,0,0]};
 const raw={packet,time:500,motionTime:250,facts:{steadyReading:true}};
 assert.equal(measurement(raw).quiet,false);
 packet.imu.gx=11.99;packet.imu.ay=.96;
 assert.equal(measurement({...raw,facts:{steadyReading:false}}).quiet,true);
 packet.imu.ay=1.05;assert.equal(measurement(raw).quiet,false);
 assert.equal(measurement({...raw,time:501}).speed,null);
 const rows=[{now:110,report:{D2:{level:1}}},{now:128,report:{D2:{level:0}}}];
 const inputs={press:{pin:'D2',active:1,source:'report'}};
 const start={press:false,time:100},end={press:false,time:200};
 assert.deepEqual(contactEdges(rows,inputs,start,end),[{press:true,time:110},{press:false,time:128}]);
 assert.deepEqual(contactEdges(rows,inputs,null,end),[]);
 assert.deepEqual(contactEdges(rows,inputs,start,{time:200,press:null}),[]);
 assert.deepEqual(contactEdges(rows,inputs,end,{time:300,press:false}),[]);
});

test('chart previews take one reading, then only the hovered card or an open live view samples',async()=>{
 const {chartDemand,reading}=await import('../hardware/xiao-wand-dashboard/feature-visuals.mjs');
 const a={},b={},feed={},charts=chartDemand();
 charts.visible(a,true);charts.visible(b,true);
 assert.deepEqual(charts.next(feed),{active:null,stills:[a,b]});
 for(let i=0;i<500;i++)assert.equal(charts.next(feed),null);
 charts.enter(a);assert.deepEqual(charts.next(feed),{active:a,stills:[]});
 charts.enter(b);charts.leave(a);assert.equal(charts.next(feed).active,b);
 charts.leave(b);charts.visible(a,false);charts.visible(a,true);
 assert.equal(charts.next(feed),null);
 assert.equal(charts.next(feed,a,true),null);
 assert.equal(charts.next(feed,a,false).active,a);
 assert.equal(charts.next(feed,null,false,true),null);
 assert.equal(charts.next(feed),null);
 assert.deepEqual(charts.next(false).stills,[b,a]);
 assert.equal(charts.next(false),null);
 assert.deepEqual(charts.next(feed).stills,[b,a]);
 assert.equal(reading('gx',-0.001),'0.0°/s');
 charts.select(a);charts.enter(b);assert.equal(charts.next(feed).active,a);
 charts.visible(a,false);assert.equal(charts.next(feed).active,b);
 charts.visible(a,true);charts.leave(b);assert.equal(charts.next(feed).active,a);
 charts.select(b);assert.equal(charts.next(feed).active,b);
 charts.select(b);assert.equal(charts.next(feed),null);
});

test('each drag and motion exception has a switch with its own default and help',()=>{
 const keys={headerDrag:'header-drag',controlDrag:'control-drag',notificationDrag:'notification-drag',
   debugBeamDrag:'beam-drag',earlyScroll:'early-scroll',elevationGain:'elevation-gain'};
 const defaults=Object.fromEntries(Object.keys(keys).map(k=>[k,true]));
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(keys),sessionSelectable:Object.keys(keys)};
 const actions={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',hasContextualMouseHold:true,settings}};
 for(const [key,id] of Object.entries(keys)){
  const flag=()=>receiverFeatures(actions).flags.find(f=>f.id===id);
  assert.equal(flag().large,!['control-drag','beam-drag','elevation-gain'].includes(id));
  assert(flag().canToggle && flag().processingPath && flag().defaultValue,key);
  assert.equal(flag().selected,true);
  settings.values[key]=false;
  assert.equal(flag().selected,false);
  assert(flag().defaultValue);
 }
});

test('thumb feedback separates contact, click and stale readings',async()=>{
 const {thumbState}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 assert.equal(thumbState(false,false,true),'Off the pad');
 assert.equal(thumbState(null,true,true),'Unknown');
 assert.equal(thumbState(true,false,true),'Touching the pad · Dim blue');
 assert.equal(thumbState(true,true,true),'Pressing the pad · Bright blue');
 assert.equal(thumbState(false,true,true),'Pressing off the pad · Bright blue');
 assert.equal(thumbState(false,true,false),'Pressing off the pad');
});

test('developer notes reflect explicit feedback independently from ranking and selection',()=>{
 const flags=receiverFeatures({available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',settings:{values:{holdingStillDetection:false},defaults:{holdingStillDetection:true}}}}).flags;
 assert.deepEqual(flags.filter(x=>x.good).map(x=>x.setting).sort(),['controlDrag','customHUDAim','debugBeamDrag','elevationGain','gyroRotation','holdingStillDetection','padFreeDoubleClick','screenshotPreview','scrollDirectionLock','upwardAim']);
 for(const f of flags) {
  assert.equal(f.label.startsWith('(Good) '),!!f.good);
  assert.ok(!(f.bad && f.good));
 }
 for(const id of ['auto-click','flick','rotation','playback','output-interpolation'])assert.equal(flags.find(f=>f.id===id)?.large,false,id);
 assert.equal(flags.find(f=>f.id==='scroll-direction-lock')?.large,false);
 assert(!flags.find(f=>f.id==='early-scroll').good);
 assert.ok(!flags.some(f=>['tinyShakeSmoothing','steadyAim'].includes(f.setting)));
});

test('More remembers demotion order independently of switches, and saved pins ignore previous editions',()=>{
 const flags=receiverFeatures(null).flags;
 const order=['hud-aim','native-curve','hud-colours','op1-aim','shot-preview','elevation-gain','resume-hud','sensor-step-limit','single-resize','smooth-page','scroll-smoothing','pad-free-double','scroll-direction-lock','desk-calibration','gyro-rotation','control-drag','beam-drag','output-interpolation','playback','rotation','flick','auto-click'];
 assert.deepEqual(movedToMore,order);
 for(const id of order)assert.equal(flags.find(f=>f.id===id).large,false,id);
 for(const bad of [false,true]){
   const group=flags.filter(f=>!f.large&&!!f.bad===bad);
   const ids=order.filter(id=>group.some(f=>f.id===id));
   assert.deepEqual(group.slice(0,ids.length).map(f=>f.id),ids);
 }
 const pins=flags.filter(f=>f.large).map(f=>f.id);
 const saved=movePin(pins,0,pins.length-1);
 assert.equal(saved.at(-1),pins[0]);
 assert.deepEqual(movePin(saved,saved.length-1,0),pins);
 assert.deepEqual(pinnedOrder(['new',...pins],['gone',...saved,saved[1],'control-drag']),['new',...saved]);
 for(const bad of [null,{},'bad',[],['gone']])assert.deepEqual(pinnedOrder(pins,bad),pins);
 for(const i of [-1,NaN,1.2,pins.length])assert.deepEqual(movePin(pins,0,i),pins);
 assert.equal(flags.find(f=>f.id==='notification-drag').large,true);
 const header=flags.find(f=>f.id==='header-drag');
 assert(header.large && header.experiment);
 assert.match(featureAge('header-drag',Date.now(),true).note,/scroll through Codex tabs.*hold and drag.*custom header/);
 assert.deepEqual(flags.filter(f=>f.accessibility).map(f=>f.id).sort(),
  ['beam-drag','control-drag','drag','early-scroll','header-drag','notification-drag','pointer-trail','scroll','single-resize']);
});

test('the measured delay adds matching stages only and links active timing choices',async()=>{
 const {delayBreakdown}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const count={events:20,queue:0.2,process:0.673,post:0.007,max:3};
 const actions={features:{pointerDelay:count},paused:false};
 const delay={badge:'80 ms to speed up',combines:'Can follow scroll smoothing'};
 const view={live:true,flags:['on','inactive','off','unknown'].map(state=>({id:state,state,delay}))};
 const data=delayBreakdown(actions,view);
 assert.equal(data.total,'0.88 ms average');
 assert.deepEqual(data.parts,['0.20 ms','0.67 ms','<0.01 ms']);
 assert.match(data.sample,/20 immediate moves.*3.00 ms/);
 assert.deepEqual(data.effects,[{id:'on',time:delay.badge,relationship:delay.combines}]);
 assert.equal(delayBreakdown(actions,{...view,live:false}).total,'Waiting for the Receiver');
 assert.equal(delayBreakdown({...actions,paused:true},view).total,'Actions paused');
 for(const missing of [null,{...count,events:0},{...count,max:NaN},{...count,queue:-1}]){
   assert.equal(delayBreakdown({features:{pointerDelay:missing}},view).total,'Waiting for movement');
 }
});

test('Reset previews the saved value with inactive, inverted and numeric choices',async()=>{
 const {resetHint,featureAge}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const lines=resetHint({sessionOnly:['tapToClick','sensorRate','longGapProtection','pointerFiltering'],values:{tapToClick:true,sensorRate:208,longGapProtection:true,pointerFiltering:false},defaults:{longGapProtection:true},resetValues:{tapToClick:false,sensorRate:416,longGapProtection:false,pointerFiltering:false}},[
  {name:'Automatic click',setting:'tapToClick',inverted:true},{name:'Long-gap protection',setting:'longGapProtection'}]);
 assert.deepEqual(lines.slice(1,-1),['Automatic click · Off → On','Sensor rate · 208 Hz → 416 Hz','Long-gap protection · On → Off','Pointer Filtering · Off (stays the same)']);
 assert.equal(resetHint({sessionOnly:[]},[])[0],'No overrides to reset');
 assert.match(featureAge('filtering',1798078185000+7200000,true).label,/Updated 2 hours ago/);
 assert.equal(featureAge('shot-preview',1798078185000,true),null);
});

test('Debug controls use the shared tooltip, including zone navigation, the moon and the Wand selector',()=>{
 const source=file=>fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/'+file,import.meta.url),'utf8');
 const app=source('app.mjs');
 for(const id of ['zone-previous','zone-next','wand-options','wand-use','wand-prefer','battery-graph'])
   assert(app.includes("controlHint($('"+id+"'),"),id);
 assert.match(app,/controlHint\(zonePicker,/);
 assert.match(app,/bindFeatureHint\(skyIdle,.*aria-label/);
 const moon=source('index.html').match(/<button[^>]*id="sky-idle"[^>]*>[^]*?<\/button>/);
 assert(moon && !moon[0].includes('role="tooltip"'),'only the shared tooltip appears');
 const preview=source('feature-visuals.mjs');
 assert.match(preview,/hint\(chart,/);assert.match(preview,/hint\(film,/);
 // Exercise the actual dismissal handler with both browser event paths.
 const start=app.indexOf('function dismissOutsideHelp('),end=app.indexOf("document.addEventListener('keydown'",start);
 const handlers={},document={addEventListener(event,callback,capture){assert(capture);handlers[event]=callback}};
 const action={dataset:{help:'action'}},info={dataset:{help:'information'},matches:()=>true},bubble={};
 const state={document,flagTip:{contains:target=>target===bubble},
   cancelHover(){state.hovering=false},hideFeatureHint(){state.activeHint=null}};
 runInNewContext(app.slice(start,end),state);
 function exercise(handler,active,target){
   state.activeHint=active;state.hovering=true;
   handler({target:target===bubble?bubble:{closest:()=>target}});
   return [state.activeHint,state.hovering];
 }
 for(const handler of [handlers.pointerdown,handlers.click]){
   assert.deepEqual(exercise(handler,info,null),[null,false]);
   assert.deepEqual(exercise(handler,info,action),[null,false]);
   assert.deepEqual(exercise(handler,action,action),[null,false]);
   assert.deepEqual(exercise(handler,info,info),[info,false]);
   assert.deepEqual(exercise(handler,null,null),[null,false]);
   assert.deepEqual(exercise(handler,info,bubble),[info,true]);
 }
});

test('Smooth HUD selection only animates the outline and leaves the chosen sensitivity alone',async()=>{
 const {stories}=await import('../hardware/xiao-wand-dashboard/film-stories.mjs');
 const {handPose}=await import('../hardware/xiao-wand-dashboard/films.mjs');
 assert.match(stories['smooth-hud'].at(-1)[0],/outline stretches.*same item/);
 for(let i=0;i<=100;i++){
   assert.deepEqual(handPose('smooth-hud',1,i/100),handPose('smooth-hud',3,i/100),'use the same motion in both examples');
 }
 const values={nearestHUDSelection:true,smoothHUDSelection:false,customHUDAim:true,hudAimSensitivity:125};
 const settings={values,defaults:{...values},sessionSelectable:['nearestHUDSelection','smoothHUDSelection','customHUDAim']};
 const actions={available:true,connected:true,ready:true,features:{device:'sense',controlVersion:3,settings}};
 for(const on of [false,true,false]){
   values.smoothHUDSelection=on;
   for(const nearest of [false,true]){
     values.nearestHUDSelection=nearest;
     const first=receiverFeatures(actions).flags.find(f=>f.setting==='nearestHUDSelection');
     assert(first.large && first.experiment && first.canToggle && !first.delay);
     assert.equal(first.defaultValue,true);
     assert.equal(first.state,nearest?'on':'off');
     assert.deepEqual(first.impact,['Behaviour']);
     assert.match(first.processingPath,/first reach/);
   }
   const flags=receiverFeatures(actions).flags;
   const row=flags.find(f=>f.setting==='smoothHUDSelection');
   assert(row.large && row.experiment && row.canToggle && !row.delay);
   assert.equal(row.defaultValue,false);
   assert.equal(row.state,on?'on':'off');
   assert.deepEqual(row.impact,['Visual']);
   assert.match(row.processingPath,/outline stretches.*same item at the same time/);
   assert.doesNotMatch([row.note,row.processingPath,row.experiment].join(' '),/first reach|quarter|nearest item|sooner/i);
   const gain=flags.find(f=>f.id==='hud-aim');
   assert(!gain.large && gain.selected && !gain.experiment);
   assert.match(gain.note,/125%/);
 }
});

test('The saved Home pictures and close-ups are independent of ivy, movement and trail length',async()=>{
 const {featureHint,switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={hudBackgrounds:true,calmHUDScenes:true,natureTrail:false,pointerTrail:false,wandAnimations:false};
 const settings={values,defaults:{...values,hudBackgrounds:false},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values)};
 const features={device:'sense',controlVersion:3,settings,supportsHUDBackgrounds:true,supportsCalmHUDScenes:true};
 const cards=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.filter(f=>f.large);
 const row=()=>cards().find(f=>f.id==='hud-backgrounds');
 assert.equal(cards()[19].id,'hud-backgrounds');
 assert.ok(row().experiment && row().canToggle && row().defaultValue===false);
 assert.match(featureHint(row()).join(' '),/Realivy mode/);
 assert.match(switchHint(row()).join(' '),/Settings.*31 Dec/);
 for(const wandAnimations of [false,true])for(const natureTrail of [false,true])for(const pointerTrail of [false,true])for(const hudBackgrounds of [false,true]){
   Object.assign(values,{wandAnimations,natureTrail,pointerTrail,hudBackgrounds});
   assert.equal(row().state,hudBackgrounds?'on':'off');
   assert.equal(cards().find(f=>f.id==='calm-hud').state,hudBackgrounds?'on':'inactive');
   assert.equal(row().sessionOnly,false);
 }
 features.supportsHUDBackgrounds=false;
 assert.equal(row().state,'inactive');
 assert.match(row().reason,/557/);
 assert.equal(values.hudBackgrounds,true);
});
test('Home close-ups are a separate visual trial and never change the saved ivy choice',async()=>{
 const {featureHint,switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={calmHUDScenes:true,natureTrail:true,wandAnimations:true,pointerTrailVersion:0};
 const settings={values,defaults:{...values},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values)};
 const features={device:'sense',controlVersion:3,settings,supportsCalmHUDScenes:true,hudPicturesEnabled:true};
 const actions={available:true,ready:true,connected:true,features};
 const cards=()=>receiverFeatures(actions).flags.filter(f=>f.large);
 const card=()=>cards().find(f=>f.id==='calm-hud');
 assert.equal(cards()[25].id,'calm-hud');
 assert.equal(card().state,'on');
 assert.ok(card().experiment && card().canToggle && card().defaultValue);
 assert.match(featureHint(card()).join(' '),/HUD backgrounds.*full scene/);
 assert.match(switchHint(card()).join(' '),/29 Dec.*full pictures/);
 const pins=cards().map(c=>c.id),saved=pins.slice(26).reverse();
 assert.deepEqual(pinnedOrder(pins,saved),['review-outline','pointer-trail','cinematic-spells','recording-eight','zone-play','switch-wands','notification-drag','page-ramp','early-scroll','better-taps','editor-history','upward-aim','pause-hud','pause-review','hud-transitions','hud-right-click','relative-brake','on-pad-double','nature-trail','hud-backgrounds','pulse-speed','app-gestures','held-shortcuts','debug-shortcut','calibration-notice','calm-hud',...saved]);
 const manual=movePin(pins,pins.indexOf('pulse-speed'),pins.length-1);
 assert.deepEqual(pinnedOrder(pins,restorePins(manual)),pins);
 assert.deepEqual(pinnedOrder(pins,restorePins({order:manual})),pins);
 const custom=movePin(manual,manual.indexOf('pointer-trail'),3);
 assert.deepEqual(pinnedOrder(pins,restorePins({order:custom})),pins);
 const oldSave=savePins(custom);
 delete oldSave.brake;
 assert.deepEqual(pinnedOrder(pins,restorePins(oldSave)),custom.filter(id=>id!=='relative-brake').toSpliced(pins.indexOf('relative-brake'),0,'relative-brake'));
 assert.deepEqual(pinnedOrder(pins,restorePins(JSON.parse(JSON.stringify(savePins(custom))))),custom);
 const light=cards().find(f=>f.id==='pulse-speed');
 assert.equal(light.id,'pulse-speed');
 assert.match(featureHint(light).join(' '),/gradually/);
 const beforeLight=savePins(custom);
 delete beforeLight.light;
 assert.deepEqual(pinnedOrder(pins,restorePins(beforeLight)),movePin(custom,custom.indexOf('pulse-speed'),pins.indexOf('pulse-speed')));
 const brake=cards().find(f=>f.id==='relative-brake');
 assert.ok(brake.experiment);
 assert.match(brake.contradiction.join(' '),/25 Dec 2026.*V3.*29 Dec 2026.*brake.*flick again.*V4.*30 Dec 2026.*first return only/);
 values.calmHUDScenes=false;
 assert.equal(card().state,'off');
 assert.equal(values.natureTrail,true);
 features.supportsCalmHUDScenes=false;
 assert.equal(card().state,'inactive');assert.match(card().reason,/548/);
 features.supportsCalmHUDScenes=true;
 values.natureTrail=false;
 assert.match(card().reason,/Realivy/);
 values.natureTrail=true;features.hudPicturesEnabled=false;
 assert.match(card().reason,/intensity/);
 features.hudPicturesEnabled=true;values.pointerTrailVersion=8;
 assert.match(card().reason,/Magic Trail/);
 values.pointerTrailVersion=0;actions.connected=false;
 assert.equal(card().state,'inactive');
 actions.connected=true;
 assert.equal(card().state,'off');assert.equal(card().selected,false);
});

test('Closed HUD keeps right-click until an explicit tap-count trial, even on upgrade',()=>{
 const values={hudRightClick:true};
 const settings={values,defaults:{...values},sessionOnly:[],sessionSupported:['hudRightClick','hudTapVersion'],sessionSelectable:['hudRightClick','hudTapVersion']};
 const features={device:'sense',controlVersion:3,settings,touchFollow:{required:true},supportsHUDTaps:false};
 const card=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.find(f=>f.id==='hud-right-click');
 const original=()=>{
  const f=card();
  assert.equal(f.name,'HUD double-click to right-click');
  assert.ok(f.selected && f.canToggle && !f.delay);
  assert.match(f.processingPath,/right-click at the pointer/);
 };
 original();
 settings.previews={hudRightClick:{key:'hudTapVersion',labels:['Switch apps instead of right-click','Right-click at the pointer']}};
 values.hudTapVersion=0;
 original();
 features.supportsHUDTaps=true;
 original();
 values.hudTapVersion=1;
 const trial=card();
 assert.equal(trial.name,'Switch apps with HUD taps');
 assert.match(trial.processingPath,/replaces right-click/);
 assert.match(trial.delay.badge,/250–300 ms/);
 values.hudTapVersion=0;
 original();
 values.hudRightClick=false;
 assert.equal(card().selected,false);
 assert(!card().delay);
});

test('One saved power choice controls the trail and the temporary status',async()=>{
 const {trailStatus}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={wandAnimations:false,touchRecenter:true,betterDoubleTap:true,touchTapVersion:0};
 const settings={values,defaults:{...values},sessionOnly:['wandAnimations'],resetValues:{wandAnimations:true},
   sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values),previews:{betterDoubleTap:{key:'touchTapVersion',labels:['Tap timing only','Ignore moving touches','Allow a small tap wobble','Check both taps together','Allow a larger tap jolt','Check for a deliberate sweep','Keep moving on two sideways sweeps']}}};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings,touchFollow:{required:true}}};
 const status=()=>trailStatus(receiverFeatures(actions),settings);
 const taps=()=>receiverFeatures(actions).flags.find(f=>f.id==='better-taps');
 assert.equal(status().state,'Off');
 assert.match(status().message,/Saved choice is On/);
 values.wandAnimations=false;
 assert.doesNotMatch(status().message,/Show trail|then choose/);
 values.wandAnimations=true;
 assert.ok(taps().large&&taps().experiment&&taps().canToggle);
 assert.equal(taps().version.current,'Keep moving on two sideways sweeps');
 assert.match(taps().processingPath,/300 ms.*second lift.*both touches.*sideways in the same direction/);
 assert.doesNotMatch(taps().processingPath,/30 points|clear tap/);
 values.touchTapVersion=6;
 assert.equal(taps().version.current,'Check for a deliberate sweep');
 assert.match(taps().processingPath,/300 ms.*clear tap.*sweep.*30 points/);
 assert.match(taps().processingPath,/up or down.*sweep to the side/);
 assert.doesNotMatch(taps().processingPath,/170 ms/);
 values.touchTapVersion=5;
 assert.equal(taps().version.current,'Allow a larger tap jolt');
 assert.match(taps().processingPath,/170 ms/);
 assert.match(taps().processingPath,/second kick/);
 values.touchTapVersion=4;
 assert.equal(taps().version.current,'Check both taps together');
 assert.match(taps().processingPath,/40 points/);
 values.touchTapVersion=3;
 assert.equal(taps().version.current,'Allow a small tap wobble');
 assert.match(taps().processingPath,/halfway back/);
 values.touchTapVersion=2;
 assert.match(taps().processingPath,/four points/);
 values.touchTapVersion=1;
 assert.match(taps().processingPath,/even if you move/);
 settings.resetValues.wandAnimations=false;
 assert.match(status().message,/Saved choice is Off/);
 values.wandAnimations=false;
 assert.equal(status().state,'Off');
 assert.equal(status().chosen,false);
 values.wandAnimations=true;
 assert.equal(status().state,'On');
 assert.equal(trailStatus(receiverFeatures(actions,60000),settings).chosen,undefined);
});

test('Power Mode pauses the effects, independently of input, capture and the saved mix',async()=>{
 const {featureHint,switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={wandAnimations:true,agentFlowCircling:true,smoothHUDSelection:true,natureTrail:true,pointerTrailVersion:0};
 const settings={values,defaults:{...values},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values)};
 const features={device:'sense',controlVersion:3,settings,touchFollow:{required:true}};
 const actions={available:true,ready:true,connected:true,features};
 const card=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 const main=card('pointer-trail');
 assert.equal(main.state,'on');
 assert.ok(main.large&&main.experiment&&main.canToggle&&main.defaultValue);
 assert.match(featureHint(main).join(' '),/screenshots/);
 assert.match(switchHint(main).join(' '),/29 Dec/);
 assert.match(switchHint(main).join(' '),/saves your choice/);
 actions.connected=false;
 assert.equal(card('pointer-trail').state,'on');
 assert.equal(card('pointer-trail').canToggle,true);
 actions.connected=true;
 const before=card('flow-circling').state;
 values.wandAnimations=false;
 assert.equal(card('pointer-trail').state,'off');
 for(const id of ['smooth-hud','nature-trail']){
   assert.equal(card(id).state,'inactive');assert.match(card(id).reason,/Power Mode/);
   assert.equal(card(id).selected,true);
 }
 assert.equal(card('flow-circling').state,before);
 values.wandAnimations=true;
 assert.equal(card('pointer-trail').state,'on');
 assert.equal(receiverFeatures(actions).flags.filter(f=>['pointerTrail','wandAnimations'].includes(f.setting)).length,1);
 assert.equal(card('wand-animations'),undefined);
 assert.equal(card('pointer-trail').name,'Power Mode (Magic Trail)');
 assert.match(featureHint(card('pointer-trail')).join(' '),/recording flames/);
 assert.ok(!featureHint(card('pointer-trail')).join(' ').includes('Show trail'));
});
test('every flag states what changes in Pinned and More, including mixed changes',()=>{
 const visual=new Set(['review-outline','hud-transitions','hud-backgrounds','calibration-notice','calm-hud','recording-preview','bedtime-trail','spell-stats','outer-levels','cinematic-spells','nature-trail','trail-transitions','pointer-trail','smooth-hud','update-room','pulse-speed','live-voice','voice-notice','hud-colours','op1-aim','shot-preview','guide','touch-light','rainbow-shot']);
 const both=new Set(['zone-play','hud-follow-up','move-hud','shot-cursor']);
 for(const f of receiverFeatures(null).flags){
   assert.deepEqual(f.impact,both.has(f.id)?['Visual','Behaviour']:visual.has(f.id)?['Visual']:['Behaviour'],f.id);
   for(const kind of f.impact){
     const [name,...detail]=impactHint(f,kind);
     assert(name.includes(f.name)&&name.includes(kind));
     assert(detail.join(' ').length>22,f.id);
   }
 }
});
test('Slow down near a target requires direct Speed response and adds no waiting',()=>{
 const values={landingAim:true,pointerAcceleration:true,pointerFiltering:false};
 const settings={values,defaults:{...values},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values)};
 const action={available:true,ready:true,connected:true,pointerPath:'direct',features:{device:'sense',controlVersion:3,settings}};
 const flag=()=>receiverFeatures(action).flags.find(f=>f.setting==='landingAim');
 assert(flag().canToggle&&flag().defaultValue&&flag().experiment&&flag().large&&!flag().delay);
 assert.deepEqual(flag().impact,['Behaviour']);
 assert.equal(flag().state,'on');
 values.landingAim=false;
 assert.equal(flag().state,'off');
 values.landingAim=true;values.pointerAcceleration=false;
 assert.equal(flag().state,'inactive');assert.match(flag().reason,/Speed response/);
 values.pointerAcceleration=true;values.pointerFiltering=true;
 assert.equal(flag().state,'inactive');assert.match(flag().reason,/Pointer filtering/);
 values.pointerFiltering=false;action.pointerPath='tuned';
 assert.equal(flag().state,'inactive');
 action.pointerPath='direct';assert.equal(flag().state,'on');
});
test('new controls start Experimental, independent of their default, rating and pin',()=>{
 const flags=receiverFeatures(null).flags;
 const row=id=>flags.find(f=>f.id===id);
 assert.equal(row('pointer-trail').name,'Power Mode (Magic Trail)');
 assert.equal(row('pointer-trail').setting,'wandAnimations');
 assert.equal(row('hud-aim').experiment,null);
 assert.equal(row('hud-aim').large,false);
 assert.match(row('hud-aim').good,/125%/);
 // Fine aim returns as a revised trial. All outstanding trials are in Main.
 const backfill=['held-shortcuts','live-voice','voice-notice','ink-exit','ink-screenshot','ink-reader','ink-history','free-aim'];
 for(const id of backfill)assert(flags.some(f=>f.id===id&&f.large&&f.experiment),id);
 assert.deepEqual(flags.filter(f=>!f.large&&f.experiment).map(f=>f.id),[]);
 assert.equal(flags.filter(f=>!f.large&&!f.experiment&&f.id!=='hud-aim').length,42);
 assert.match(experimentHelp('future-control','Future control','Try it.'),/Future control/);
 for(const f of flags.filter(f=>f.large)) {
   if(['scroll','smoothing','press-point'].includes(f.id))assert.equal(f.experiment,null);
   else assert(f.experiment?.length>50,f.id);
 }
 assert.equal(flags.find(f=>f.id==='sensor-step-limit').large,false);
 assert.match(flags.find(f=>f.id==='parked-hud').experiment,/desktop pointer/);
});

test('three-button setup keeps raw wires visible without assigning either top key',async()=>{
 const {positionsForFirmware}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const map={'bottom-left':'D6','bottom-right':'D7'};
 const actual=positionsForFirmware(null,28,map);
 assert.equal(actual['top-left'].pin,null);assert.equal(actual['top-right'].fitted,false);
 assert.equal(actual['bottom-left'].pin,'D6');
 const levels=Object.fromEntries(['D6','D7','D8','D9'].map(pin=>[pin,{level:0,changes:2}]));
 const grid=rawGPIO(levels,28,true,{},null,map);
 assert.match(grid.find(r=>r.pin==='D6').meaning,/bottom left/i);
 assert.doesNotMatch(grid.find(r=>r.pin==='D8').meaning,/top|bottom/i);
 assert.equal(positionsForFirmware({},28,{...map,'bottom-right':'D6'})['top-left'].fitted,true);
});

test('Previous contradiction explains the dated change without treating a broader example as a specific request',async()=>{
 const {switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 for(const resumeHUDSelection of [false,true]){
  const settings={values:{resumeHUDSelection,heldShortcuts:true},defaults:{resumeHUDSelection:false,heldShortcuts:true},sessionSelectable:['resumeHUDSelection','heldShortcuts']};
  const flags=receiverFeatures({available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,touchFollow:{required:true},settings}}).flags;
  const row=id=>flags.find(f=>f.id===id),chat=row('resume-hud'),keys=row('held-shortcuts');
  assert.equal(chat.selected,resumeHUDSelection);
  assert.equal(chat.large,false);
  assert.equal(keys.large,true);
  assert.equal(row('smooth-hud').contradiction,null);
  for(const flag of [chat,keys]){
   const [label,...lines]=flag.contradiction;
   assert.equal(label,'Previous contradiction');
   assert(lines.every(line=>switchHint(flag).includes(line)));
   assert.equal(lines.filter(line=>/^\d+ Dec 2026 · /.test(line)).length,flag===chat?4:2);
  }
  assert.match(chat.contradiction[1],/24 Dec 2026.*stay on Copy and Paste/);
  assert.match(chat.contradiction[2],/29 Dec 2026.*Enter/);
  assert.match(chat.contradiction[3],/Possible conflict.*Copy and Paste.*didn’t mention Chat selection/);
  assert.match(chat.contradiction.at(-1),/29 Dec 2026.*Chat selection.*Tap/);
  assert.match(chat.processingPath,/Hold again.*tap/);
  assert.match(keys.contradiction.at(-1),/80 ms.*either order/);
 }
});

test('The same-direction curve and opposite-motion brake report separate live choices',async()=>{
 const {switchHint,linkedState,featureHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={nativeScrollCurve:true,scrollBrake:false,directScrolling:false,smoothPageScroll:false,heldScrolling:true,sustainedScroll:true};
 const settings={values,defaults:{...values,scrollBrake:true},sessionOnly:['scrollBrake','nativeScrollCurve'],sessionSelectable:Object.keys(values),sessionSupported:Object.keys(values)};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,touchFollow:{required:true},settings}};
 const row=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 const same=row('native-curve'),back=row('scroll-brake');
 assert.equal(linkedState(same),'On');assert.equal(linkedState(back),'Off');
 assert(back.sessionOnly && back.defaultValue && !back.selected);
 assert.match(same.note,/pause your hand, then move slowly down/);
 assert.match(back.note,/ease the Wand up.*slower speed.*on Latest, ease off and flick up again to reverse/);
 assert.match(featureHint(back).join(' '),/on Latest, ease off and flick up again to reverse/);
 assert.match(featureHint(back).join(' '),/off, one firm flick can reverse/);
 assert.match(switchHint(back).join(' '),/outline keeps the graph live/);
 values.scrollBrake=true;values.nativeScrollCurve=false;
 assert.equal(linkedState(row('native-curve')),'Off');assert.equal(linkedState(row('scroll-brake')),'On');
 values.directScrolling=true;
 assert.equal(linkedState(row('scroll-brake')),'Inactive');
 assert.match(row('scroll-brake').reason,/Direct scrolling/);
 actions.connected=false;
 // A reachable Receiver still knows which switch is selected while the Wand is away.
 assert.equal(linkedState(row('scroll-brake')),'Inactive');
 assert.match(row('scroll-brake').reason,/connects/);
 actions.available=false;
 assert.equal(linkedState(row('scroll-brake')),'Unknown');
});

test('preview menus are session metadata, never another switch or a browser fallback',()=>{
  const settings={values:{relativeScrollBrake:true,scrollBrake:true,brakeVersion:1},defaults:{relativeScrollBrake:true,scrollBrake:true,brakeVersion:0},
    sessionSupported:['relativeScrollBrake','scrollBrake','brakeVersion'],sessionSelectable:['relativeScrollBrake','scrollBrake','brakeVersion'],
    previews:{scrollBrake:{key:'brakeVersion',labels:['First brake','Current brake']}}};
  const view=()=>receiverFeatures({available:true,connected:true,ready:true,pointerPath:'direct',features:{device:'sense',controlVersion:3,touchFollow:{required:true},settings}}).flags;
  const controls=view();
  assert.equal(controls.filter(row=>row.version).length,1);
  assert.equal(controls.find(row=>row.id==='scroll-brake').version.choice,'V1');
  const relative=controls.find(row=>row.id==='relative-brake');
  assert.equal(relative.selected,true);assert.equal(relative.state,'inactive');assert.match(relative.reason,/Latest/);
  settings.values.brakeVersion=0;
  assert.equal(view().find(row=>row.id==='relative-brake').state,'on');
  assert.equal(view().find(row=>row.id==='scroll-brake').version.choice,'Latest');
  settings.previews.relativeScrollBrake={key:'relativeBrakeVersion',labels:['Original','Quicker','Rising','Brake first','Always brake on the first return','Turn after fine control','Easier second flick after slowing','Reverse only at a crawl','Flick away from the page edge']};
  settings.sessionSelectable.push('relativeBrakeVersion');
  for(const n of [0,1,2,3,4,5,6,7,8,0]){
    settings.values.relativeBrakeVersion=n;
    const row=view().find(f=>f.id==='relative-brake');
    assert.equal(row.version.choice,n?'V'+n:'Latest');
    assert.ok(row.version.allowed && row.selected && row.experiment && row.large);
    assert.match(row.experiment, n ? /first stroke/ : /slow the page.*flick up again/);
    assert.doesNotMatch(view().find(f=>f.id==='scroll-brake').experiment ?? '',/match your starting speed/i);
    assert.match(row.processingPath,[/2.5 lines.*confirmed top or bottom.*ease your hand and flick again.*already.*four scroll lines/,/longer to move/,/sooner than in V1/,/rising return/,/much faster return/,/45 ms/,/more firmly/,/still moving quickly/,/Brake first even at the end/][n]);
  }
  delete settings.previews.relativeScrollBrake;
  settings.values.brakeVersion=999;
  assert.equal(view().filter(row=>row.version).length,0);
  delete settings.previews;
  assert.equal(view().filter(row=>row.version).length,0);
});

test('fine aim and slow start recovery use separate live choices and share the stillness requirement',()=>{
 const keys=['freeAimCorrections','slowAimRecovery'];
 const values={freeAimCorrections:true,slowAimRecovery:false,stillnessVersion:0};
 const settings={values,defaults:{...values},sessionSupported:keys,sessionSelectable:keys};
 const facts={device:'sense',controlVersion:3,directPointerStillnessRejection:true,settings,pointerFiltering:false};
 const cards=()=>receiverFeatures({available:true,ready:true,connected:true,pointerPath:'direct',features:facts}).flags.filter(x=>keys.includes(x.setting));
 assert.deepEqual(cards().map(x=>x.state),['on','off']);
 const fine=cards().find(x=>x.setting==='freeAimCorrections');
 const recovery=cards().find(x=>x.setting==='slowAimRecovery');
 assert(fine.large && fine.experiment && fine.canToggle);
 assert(!recovery.large && !recovery.experiment && recovery.canToggle);
 Object.assign(values,{freeAimCorrections:false,slowAimRecovery:true});
 assert.deepEqual(cards().map(x=>x.state),['off','on']);
 values.stillnessVersion=5;
 assert(cards().every(x=>x.state==='inactive' && /latest/i.test(x.reason)));
});

test('spell stats stay separate from the optional Metal, ivy and transition choices',()=>{
 const settings={values:{wandAnimations:true,spellStats:true,natureTrail:true,trailTransitions:true,cinematicSpells:true},defaults:{spellStats:false}};
 settings.sessionSupported=settings.sessionSelectable=Object.keys(settings.values);
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 for(const v of [0,1,8,9,10,11,12,13,14,15,16,17,18,19,20,21,0]){
   settings.values.pointerTrailVersion=v;
   const flags=receiverFeatures(actions).flags;
   const card=flags.find(f=>f.id==='spell-stats');
   if(v===17)assert.match(flags.find(f=>f.id==='cinematic-spells').note,/uses circles/);
   if(v>=14&&v<17)assert.match(flags.find(f=>f.id==='cinematic-spells').note,/changes of direction/);
   assert.equal(card.state,[0,9,10,11,12,13,14,15,16,17,18,19,20,21].includes(v)?'on':'inactive');
   assert.equal(card.defaultValue,false);
   assert.ok(card.diagnostic&&card.experiment&&card.large);
   for(const id of ['cinematic-spells','nature-trail','trail-transitions'])
     assert.equal(flags.find(f=>f.id===id).state,[0,10,11,12,13,14,15,16,17,18,19,20,21].includes(v)?'on':'inactive');
 }
 settings.values.wandAnimations=false;
 assert.equal(receiverFeatures(actions).flags.find(f=>f.id==='spell-stats').state,'inactive');
 assert.equal(settings.values.spellStats,true);
 // The border keeps its own choice while Power Mode is off.
 settings.values.pointerTrailVersion=0;
 const ivy=()=>receiverFeatures(actions).flags.find(f=>f.id==='nature-trail');
 assert.equal(ivy().state,'inactive');
 assert.equal(ivy().state,'inactive');
 assert.equal(ivy().selected,true);
 settings.values.wandAnimations=true;
 assert.equal(ivy().state,'on');
 settings.values.pointerTrailVersion=22;
 assert.equal(ivy().state,'on');
 settings.values.wandAnimations=false;
 assert.equal(ivy().state,'inactive');
});

test('circling once and casting with changes of direction are independent, including after upgrading a saved pin order',async()=>{
 const {featureHint,switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const {stories}=await import('../hardware/xiao-wand-dashboard/film-stories.mjs');
 const values={wandAnimations:true,pointerTrailVersion:0,agentFlowCircling:true,circlingVersion:0,movableHUD:true,natureTrail:true,cinematicSpells:true};
 const settings={defaults:{...values},values,sessionSelectable:Object.keys(values),
   previews:{agentFlowCircling:{key:'circlingVersion',labels:['Two and a half loops','First clear loop','Circles and repeated sweeps','Whole subject']}}};
 const actions={available:true,connected:true,ready:true,features:{device:'sense',controlVersion:3,settings}};
 const rows=()=>receiverFeatures(actions).flags;
 const flag=id=>rows().find(f=>f.id===id);
 const pins=rows().filter(f=>f.large).map(f=>f.id);
 const revised=['review-outline','pointer-trail','cinematic-spells','recording-eight','zone-play','switch-wands','notification-drag','page-ramp','early-scroll','better-taps','editor-history','upward-aim','pause-hud','pause-review','hud-transitions','hud-right-click','relative-brake','on-pad-double','nature-trail','hud-backgrounds','pulse-speed','app-gestures','held-shortcuts','debug-shortcut','calibration-notice','calm-hud','flow-circling','header-drag','move-hud'];
 const oldOrder=pins.filter(id=>!['review-outline','recording-eight','zone-play','switch-wands','editor-history','pause-hud','pause-review','hud-transitions'].includes(id)&&id!=='page-ramp'&&id!=='app-gestures'&&id!=='hud-backgrounds'&&id!=='debug-shortcut'&&id!=='on-pad-double'&&id!=='calibration-notice'&&id!=='move-hud'&&id!=='calm-hud'&&id!=='wand-animations').reverse();
 assert.deepEqual(pinnedOrder(pins,oldOrder),[...revised,...oldOrder.filter(id=>!revised.includes(id))]);
 const changed=movePin(pins,0,7);
 assert.deepEqual(pinnedOrder(pins,changed),changed);
 assert.match(featureHint(flag('move-hud')).join(' '),/straight away.*Each screen.*Double-click/);
 assert.match(featureHint(flag('nature-trail')).join(' '),/sway.*Reduce Motion/);
 const trail=flag('pointer-trail');
 assert.match(featureHint(trail).join(' '),/changing direction.*[Cc]ircles stay clear.*HUD.*V18.*lightning/);
 assert.match(trail.contradiction.join(' '),/Previous contradiction.*Three circles.*wandering stroke.*Quick changes.*third.*V16/);
 assert.ok(trail.contradiction.slice(1).every(line=>switchHint(trail).includes(line)));
 assert.match(stories['flow-circling'][1][0],/once/);
 assert.match(stories['cinematic-spells'][1][0],/changing direction/);
 for(const selected of [true,false,true])for(const v of [0,1,2,3,0]){
   Object.assign(values,{agentFlowCircling:selected,circlingVersion:v,wandAnimations:!selected});
   const row=flag('flow-circling');
   assert(row.version.allowed && row.canToggle && row.large && row.experiment && row.defaultValue);
   assert.equal(row.state,selected?'on':'off');
   assert.equal(row.version.value,v);
   assert.equal(row.version.choice,v?'V'+v:'Latest');
   assert.match(row.processingPath,v===1?/V1 needs about two and a half matching loops/:v===2?/V2 needs one loop.*HUD closed/:v===3?/V3 takes the first clear loop/:/once.*small word.*sweep.*HUD open.*green outline.*keeps the edges.*another subject/);
   assert.equal(flag('pointer-trail').selected,!selected);
   assert.equal(values.pointerTrailVersion,0);
 }
 actions.connected=false;
 assert.equal(flag('flow-circling').state,'inactive');
 assert(!flag('flow-circling').version.allowed);
 actions.connected=true;
 assert.equal(flag('flow-circling').version.current,'Whole subject');
});

test('Magic Trail keeps its on/off choice through earlier previews and back to separate HUD loops',async()=>{
 const {featureAge}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const menu={key:'pointerTrailVersion',labels:['Single streak','Streams and bursts of light','Anchored trails and recording embers','Circles, lava and scroll limits','Expanding circle trails','Lift for flames','Elemental trails','Highlight selections','Circle spells','Double and triple clicks','Figure eights and longer spells','Fire bends with movement','Forked lightning and a smaller flame','Clear circles and wild spells','A spark on touch','Solar flares on turns','Loop spells and forked lightning','A glint on touch','Spells across screens','Drag start and calmer blue waves','Echo Bells and Snapline Sling','Circle in the HUD and change direction elsewhere']};
 const settings={defaults:{wandAnimations:true,pointerTrailVersion:0},values:{wandAnimations:true,pointerTrailVersion:0},
   previews:{wandAnimations:menu},sessionSupported:['wandAnimations',menu.key],sessionSelectable:['wandAnimations',menu.key]};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const card=()=>receiverFeatures(actions).flags.find(f=>f.id==='pointer-trail');
 assert.equal(card().version.choice,'Latest');
 assert(card().large && card().version.allowed);
 assert.match(card().processingPath,/storm.*solar system.*forest/);
 assert.match(featureAge('pointer-trail',Date.now(),true).note,/crumbs of earth/);
 for(const on of [false,true])for(const v of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,0]){
   Object.assign(settings.values,{wandAnimations:on,pointerTrailVersion:v});
   assert.equal(card().state,on?'on':'off');
   assert.equal(card().version.current,menu.labels[v?v-1:menu.labels.length-1]);
   assert.equal(card().processingPath.includes('Two arcs'),v===0);
   if(!v)assert.match(card().processingPath,/bends back.*V11/);
   if(!v)assert.match(card().processingPath,/second press.*brackets.*purple trail/);
   assert.deepEqual(card().impact,['Visual']);
   if(!v)assert.match(card().processingPath,/eight scenes.*Echo Bells.*Snapline Sling.*V20/);
   if(v===20)assert.match(card().processingPath,/six earlier scenes.*drag brackets.*rough circle.*Latest/);
   if(v===19)assert.match(card().processingPath,/six earlier scenes.*earlier blue waves.*drag without/);
   if(v===18)assert.match(card().processingPath,/third circle/);
   if(v===17)assert.match(card().processingPath,/blue glint.*Latest/);
   if(v===16)assert.match(card().processingPath,/circles clear.*changes of direction/);
   if(v===15)assert.match(card().processingPath,/sparks.*aim/);
   if(v===11)assert.match(card().processingPath,/upright/);
   if(v===12)assert.match(card().processingPath,/taller flame/);
 }
});

test('the two-key grip needs no manual flip and still supports four-key setup',async()=>{
 const {positionsForFirmware,directWiring}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const {senseRolePin}=await import('../hardware/xiao-wand-dashboard/control-roles.mjs');
 const pair={'bottom-left':'D9','bottom-right':'D7'};
 const four={...pair,'top-left':'D6','top-right':'D8'};
 const assigned=(v,setup)=>Object.fromEntries(Object.entries(positionsForFirmware({},v,setup)).filter(([,a])=>a.fitted).map(([p,a])=>[p,a.pin]));
 assert.deepEqual(assigned(28),{'bottom-left':'D7','bottom-right':'D9','top-left':'D8','top-right':'D6'});
 for (const fw of [29,30]){
   assert.deepEqual(assigned(fw),pair);
   assert.deepEqual(assigned(fw,{'bottom-left':'D6'}),pair);
   assert.deepEqual(assigned(fw,four),four);
   assert.deepEqual(assigned(fw,directWiring(28).positions),directWiring(28).positions);
   assert.equal(senseRolePin('hud',fw),'D9');
   assert.equal(senseRolePin('speech',fw),'D7');
   assert.equal(senseRolePin('hud',fw,true),'D7');
   assert.equal(senseRolePin('speech',fw,true),'D9');
   assert.equal(clickState(1,null,fw),'Pressed');
   for(const [key,pin] of Object.entries({thumb:'D2',index:'D6',middle:'D9'}))
     assert.equal(buttonPin(BUTTONS.find(b=>b.key===key),fw),pin);
 }
});

test('Debug sections fold independently and remember only their view in this tab',()=>{
 const source=name=>fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/'+name,import.meta.url),'utf8');
 const html=source('index.html'),app=source('app.mjs');
 const nodes=[...html.matchAll(/<details\b([^>]*)>/g)].map(([,attrs])=>({
  dataset:{section:attrs.match(/data-section="(.*?)"/)?.[1]},id:attrs.match(/id="(.*?)"/)?.[1],open:/\bopen\b/.test(attrs)
 }));
 const keyed=Object.fromEntries(nodes.map(n=>[n.dataset.section||n.id,n]));
 assert.equal(Object.keys(keyed).length,nodes.length);
 assert(!('undefined' in keyed));
 const {pinned,more}=keyed;
 assert(pinned.open&&!more.open);
 assert.match(html,/<details data-section="pinned"[^>]*>[\s\S]*?id="feature-flags" class="feature-flags"><\/div>\s*<\/details>/);
 assert.match(app,/card\.closest\('details'\).*group\.open=true/);
 const actions={},saved=new Map(),battery={hidden:false};
 let notify;
 const context={
  document:{querySelectorAll:name=>{assert.equal(name,'details');return nodes},querySelector:()=>({})},
  $:id=>id==='battery-history'?battery:id==='battery'?{hidden:false}:id==='battery-toggle'?{click:()=>battery.hidden=!battery.hidden}:
   {addEventListener:(_,callback)=>actions[id]=callback},
  sessionStorage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)},
  MutationObserver:class{constructor(callback){notify=callback}observe(){}},controlHint(){},hideFeatureHint(){}
 };
 const init=()=>runInNewContext(app.slice(app.indexOf('const sectionKey='),app.indexOf('// The zone label,')),{...context});
 init();actions['collapse-all']();
 assert(nodes.every(n=>!n.open)&&battery.hidden);
 more.open=true;notify();
 actions['expand-all']();assert(nodes.every(n=>n.open)&&!battery.hidden);
 // On reload, reordering the DOM cannot exchange Pinned and More.
 nodes.reverse();init();assert(!pinned.open&&more.open);
 assert(nodes.every(n=>n.open===(n===more)));
 context.sessionStorage.getItem=()=>{throw Error('blocked')};
 context.sessionStorage.setItem=context.sessionStorage.getItem;
 init();actions['expand-all']();notify();assert(nodes.every(n=>n.open));
});

test('version menus stay readable when offline or stale, only a current Receiver can apply a preview',()=>{
 const menu={key:'notificationVersion',labels:['Drag','Reverse','Swipe','Short flick','Reversed short flick']};
 const values={notificationDrag:true,notificationVersion:0};
 const settings={previews:{notificationDrag:menu},values,defaults:{...values},sessionSelectable:[menu.key],sessionSupported:[menu.key]};
 const actions={available:true,ready:true,connected:false,features:{device:'sense',controlVersion:3,settings}};
 const version=(age=0)=>receiverFeatures(actions,age).flags.find(row=>row.setting==='notificationDrag').version;
 assert.equal(version().allowed,false);
 assert.match(version().blocked,/Connect the Wand/);
 assert.equal(version().labels.length,5);
 actions.connected=true;
 assert.equal(version().allowed,true);
 values.notificationVersion=4;
 assert.equal(version().current,'Short flick');
 assert.equal(version(3000).allowed,false);
 assert.match(version(3000).blocked,/fresh/);
 actions.ready=false;
 assert.equal(version().allowed,false);
 assert.equal(version().choice,'V4');
 actions.ready=true;
 settings.sessionSelectable=[];
 settings.unavailable={notificationVersion:'Release the mouse button first.'};
 assert.equal(version().blocked,settings.unavailable.notificationVersion);
 settings.sessionSelectable=[menu.key];
 assert.equal(version().blocked,'');
 assert.equal(version().value,4);
 values.notificationVersion=0;
 assert.equal(version().current,'Reversed short flick');
 const banner=()=>receiverFeatures(actions).flags.find(row=>row.setting==='notificationDrag');
 menu.labels.push('Drag with one press');
 assert.doesNotMatch(banner().processingPath,/returns to where/);
 menu.labels.push('Return the pointer after dragging');
 for(let v=1;v<=6;v++){
   values.notificationVersion=v;
   assert.equal(banner().version.current,menu.labels[v-1]);
   assert.doesNotMatch(banner().processingPath,/returns to where/);
 }
 assert.match(banner().processingPath,/leaves the pointer/);
 values.notificationVersion=0;
 assert.match(banner().processingPath,/returns to where/);
 const pins=receiverFeatures(actions).flags.filter(f=>f.large).map(f=>f.id);
 const custom=pins.slice().reverse(),before=savePins(custom);
 assert.equal(pins[6],'notification-drag');
 assert.deepEqual(pinnedOrder(pins,restorePins(before)),custom);
 delete before.banner;
 assert.deepEqual(pinnedOrder(pins,restorePins(before)),custom.filter(id=>id!=='notification-drag').toSpliced(pins.indexOf('notification-drag'),0,'notification-drag'));
 assert.equal(values.notificationDrag,true);
});

test('a shipped rollback keeps its own number through trials, resets and later releases',async()=>{
 const {resetHint,featureHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const menu={key:'upwardAimVersion',labels:['Twist','Keep right','Past vertical','Earlier aim'],restores:{4:2}};
 const values={upwardAim:false,upwardAimVersion:0},keys=Object.keys(values);
 const settings={values,defaults:{...values},sessionSelectable:keys,sessionSupported:keys,previews:{upwardAim:menu}};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const flag=()=>receiverFeatures(actions).flags.find(f=>f.setting==='upwardAim');
 const latest='Latest · V4 (restores V2)';
 assert.equal(versionName(menu,0),latest);
 assert.equal(flag().version.summary,latest+' · Earlier aim');
 assert.ok(featureHint(flag()).join(' ').includes(latest));
 for(const on of [true,false]){
  values.upwardAim=on;values.upwardAimVersion=2;
  settings.sessionOnly=[menu.key];settings.resetValues={[menu.key]:0};
  assert.equal(flag().selected,on);
  assert.equal(flag().version.session,'V2 this session. '+latest);
  assert.equal(flag().version.value,2);
  assert.ok(resetHint(settings,[flag()]).includes('Pointing upwards · V2 → '+latest));
 }
 values.upwardAimVersion=3;
 assert.match(flag().processingPath,/reversed after pickup/);
 menu.labels.push('New aim');values.upwardAimVersion=4;
 assert.equal(flag().version.choice,'V4 (restores V2)');
 assert.equal(flag().version.current,'Earlier aim');
 assert.equal(flag().version.session,'V4 (restores V2) this session. Latest · V5');
 assert.ok(resetHint(settings,[flag()]).includes('Pointing upwards · V4 (restores V2) → Latest · V5'));
 menu.restores[5]=1;values.upwardAimVersion=0;
 assert.equal(versionName(flag().version,0),'Latest · V5 (restores V1)');
 assert.equal(flag().version.session,'');
 delete menu.restores;
 assert.equal(versionName(flag().version,4),'V4','do not infer a rollback by feature, version, or label');
 assert.equal(versionName(flag().version,0),'Latest · V5');
});

test('both version controls inspect offline and never replay a choice on reconnect',()=>{
 const app=fs.readFileSync(new URL('../hardware/xiao-wand-dashboard/app.mjs',import.meta.url),'utf8');
 const source=app.slice(app.indexOf('function versionControl('),app.indexOf('let dialogBinding;'));
 class Item {
  children=[]; dataset={}; events={}; classList={toggle(){}};
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,f){this.events[k]=f}
 }
 const calls=[],env={versionName,document:{createElement:()=>new Item()},Option:class{
  constructor(text,value){this.text=text;this.value=value}
 },featureBusy:false,featureUnknown:false,
  actionsReceived:0,performance:{now:()=>0},hideFeatureHint(){},bindFeatureHint(){},toggleFeature:request=>calls.push(request)};
 const control=runInNewContext(source+'\nversionControl',env);
 const v={key:'activityVersion',labels:['Pulse','Follow voice'],value:0,allowed:false,blocked:'Connect the Wand.'};
 const flag={name:'Match the light to your speed',version:v};
 const views=[false,true].map(compact=>{
  const card=new Item(),sync=control(card,()=>flag,compact);sync();
  const [menu,info]=card.children[0].children;
  assert(!menu.disabled && menu.children.length===2);
  assert.match(menu['aria-label'],/Match the light/);
  const choose=value=>{menu.value=String(value);menu.events.change()};
  menu.events.pointerdown();choose(1);
  assert.match(info.textContent,/V1 · Pulse.*No change.*Connect/);
  assert.equal(menu.value,'0');
  menu.events.pointerdown();
  const classes=new Set();
  card.children[0].classList.toggle=(key,on)=>on?classes.add(key):classes.delete(key);
  return {sync,menu,info,choose,classes};
 });
 v.allowed=true;v.blocked='';
 for(const {sync,menu,info,choose} of views){
  sync();assert.equal(info.textContent,'');choose(1);
  assert.equal(calls.length,0,'a menu opened offline cannot change a live session');
  assert.equal(menu.value,'0');
 }
 views[0].menu.events.pointerdown();views[0].choose(1);
 assert.equal(calls.length,1);
 v.value=1;for(const view of views){view.sync();assert.equal(view.menu.value,'1')}
 views[1].menu.events.pointerdown();views[1].choose(0);
 assert.deepEqual(calls.map(c=>[c.parameterSetting,c.parameterValue]),[['activityVersion',1],['activityVersion',0]]);
 env.performance.now=()=>3000;
 views[1].choose(0);
 assert.equal(calls.length,2,'an expired receipt never authorises a write');
 Object.assign(v,{value:0,labels:['First','Follow voice','Later','Earlier'],restores:{4:2}});
 for(const {sync,menu,info,choose,classes} of views){
  sync();
  assert(classes.has('has-rollback'));
  assert.equal(menu.children[0].text,'Latest · V4 (restores V2)');
  assert.equal(menu.children[2].text,'V2 · Follow voice');
  choose(0);assert.match(info.textContent,/Latest · V4 \(restores V2\).*No change/);
 }
 v.labels.push('Later still');
 for(const {sync,menu,info,choose} of views){
  sync();assert.equal(menu.children[0].text,'Latest · V5');
  assert.equal(menu.children[4].text,'V4 (restores V2) · Earlier');
  choose(4);assert.match(info.textContent,/V4 \(restores V2\).*No change/);
 }
 delete v.restores;
 for(const {sync,menu,classes} of views){
  sync();assert.equal(menu.children[4].text,'V4 · Earlier');
  assert(!classes.has('has-rollback'),'reused demo header drops the rollback layout');
 }
 assert.equal(calls.length,2);
});

test('Desk confirmations have their own quiet default and depend only on automatic calibration',()=>{
 const defaults={automaticCalibration:true,calibrationNotice:false,wandAnimations:false};
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults),sessionSelectable:Object.keys(defaults)};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const card=()=>receiverFeatures(actions).flags.find(f=>f.id==='calibration-notice');
 assert.equal(card().state,'off');
 assert.equal(card().defaultValue,false);
 assert.ok(card().large && card().canToggle && card().experiment && card().diagnostic);
 settings.values.calibrationNotice=true;
 assert.equal(card().state,'on');
 settings.values.automaticCalibration=false;
 assert.equal(card().state,'inactive');
 assert.match(card().reason,/Automatic calibration/);
 assert.equal(settings.values.calibrationNotice,true);
});

test('on-pad double-click is an independent Main trial with a conditional second-press delay',()=>{
 const defaults={onPadDoubleClick:true,padFreeDoubleClick:true,nativeDragging:true,heldScrolling:true,screenshotTripleClick:false};
 const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults),sessionSelectable:Object.keys(defaults)};
 const features={device:'sense',hasContextualMouseHold:true,nativeMouseDrag:true,controlVersion:3,settings};
 const actions={available:true,ready:true,connected:true,features};
 const view=()=>receiverFeatures(actions);
 const card=()=>view().flags.find(f=>f.id==='on-pad-double');
 assert.equal(card().state,'on');
 assert.equal(card().defaultValue,true);
 assert.ok(card().large && card().canToggle && card().experiment && !card().diagnostic);
 assert.deepEqual(card().impact,['Behaviour']);
 assert.match(card().contradiction.join(' '),/29 Dec.*30 Dec.*220 ms/);
 assert.equal(card().delay.ms,220);
 assert.match(card().processingPath,/300 ms.*drag.*220 ms/);
 assert.match(card().note,/turn this off/i);
 assert.equal(card().version,undefined);
 for(const key of ['nativeDragging','screenshotTripleClick']){
   settings.values[key]=!defaults[key];
   assert.equal(card().state,'inactive');assert.ok(card().reason);
   settings.values[key]=defaults[key];
 }
 features.hasContextualMouseHold=false;assert.equal(card().state,'inactive');features.hasContextualMouseHold=true;
 settings.values.onPadDoubleClick=false;
 assert.equal(card().state,'off');
 assert.equal(view().flags.find(f=>f.id==='pad-free-double').state,'on');
 settings.values.onPadDoubleClick=true;settings.values.padFreeDoubleClick=false;
 assert.equal(card().state,'on');
 actions.connected=false;assert.equal(card().state,'inactive');
 assert.match(card().reason,/connect/);
 actions.connected=true;assert.equal(card().state,'on');
 delete settings.values.onPadDoubleClick;
 assert.equal(card().state,'unknown');
});

test('the lower pair is a separate Debug shortcut at the top of Main',()=>{
  const defaults={debugShortcut:true,heldShortcuts:true};
  const settings={defaults,values:{...defaults},sessionSupported:Object.keys(defaults),sessionSelectable:Object.keys(defaults)};
  const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
  const cards=()=>receiverFeatures(actions).flags.filter(f=>f.large);
  const card=()=>cards().find(f=>f.id==='debug-shortcut');
  assert.equal(cards()[23].id,'debug-shortcut');
  assert.ok(card().experiment && !card().diagnostic && card().canToggle && card().defaultValue);
  assert.deepEqual(card().impact,['Behaviour']);
  assert.equal(card().state,'on');
  assert.match(card().processingPath,/80 ms.*half second/);
  assert.match(card().note,/middle.*Settings/);
  const pins=cards().map(f=>f.id);
  assert.deepEqual(pinnedOrder(pins,pins.filter(id=>id!=='debug-shortcut').reverse())[pins.indexOf('debug-shortcut')],'debug-shortcut');
  settings.values.debugShortcut=false;
  assert.equal(card().state,'off');
  assert.equal(cards().find(f=>f.id==='held-shortcuts').state,'on');
  delete settings.values.debugShortcut;
  assert.equal(card().state,'unknown');
});

test('held pair and second-press versions describe the actual release and pickup rules',()=>{
 const values={onPadDoubleClick:true,padClickVersion:0,earlyScroll:true,earlyScrollVersion:0,heldShortcuts:true,shortcutVersion:0,
   nativeDragging:true,heldScrolling:true,screenshotTripleClick:false};
 const previews={onPadDoubleClick:{key:'padClickVersion',labels:['First movement','Allow a jolt','Settle one jump']},
   earlyScroll:{key:'earlyScrollVersion',labels:['Strong','Slow','Rising','One step']},
   heldShortcuts:{key:'shortcutVersion',labels:['Overlap','Short','Side up','Both up']}};
 const settings={values,defaults:{...values},previews,sessionSelectable:Object.keys(values),sessionSupported:Object.keys(values)};
 const features={device:'sense',controlVersion:3,nativeMouseDrag:true,hasContextualMouseHold:true,settings};
 const rows=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.filter(f=>f.large);
 const pins=rows().map(f=>f.id);
 assert.deepEqual(pins.slice(0,18),['review-outline','pointer-trail','cinematic-spells','recording-eight','zone-play','switch-wands','notification-drag','page-ramp','early-scroll','better-taps','editor-history','upward-aim','pause-hud','pause-review','hud-transitions','hud-right-click','relative-brake','on-pad-double']);
 const custom=pins.slice().reverse(),saved=savePins(custom);
 assert.deepEqual(pinnedOrder(pins,restorePins(saved)),custom);
 delete saved.pad;delete saved.start;
 assert.deepEqual(pinnedOrder(pins,restorePins(saved)),custom.filter(id=>!['early-scroll','on-pad-double'].includes(id))
   .toSpliced(pins.indexOf('early-scroll'),0,'early-scroll').toSpliced(pins.indexOf('on-pad-double'),0,'on-pad-double'));
 const pick=id=>rows().find(f=>f.id===id);
 const click=pick('on-pad-double'),pair=pick('held-shortcuts');
 assert.match(pick('early-scroll').processingPath,/sooner than 180 ms.*first step matches/);
 assert.equal(pick('early-scroll').version.current,'One step');
 const oldRamp=savePins(custom);
 delete oldRamp.ramp;
 assert.deepEqual(pinnedOrder(pins,restorePins(oldRamp)),custom.filter(id=>id!=='page-ramp').toSpliced(pins.indexOf('page-ramp'),0,'page-ramp'));
 const oldStart=savePins(custom);
 oldStart.start=1798727347000;
 assert.deepEqual(pinnedOrder(pins,restorePins(oldStart)),custom.filter(id=>id!=='early-scroll').toSpliced(pins.indexOf('early-scroll'),0,'early-scroll'));
 values.earlyScrollVersion=3;
 assert.match(pick('early-scroll').processingPath,/sooner than 180 ms.*50 ms of movement/);
 assert.equal(pick('early-scroll').selected,true);
 values.earlyScrollVersion=0;
 previews.earlyScroll.labels.pop();
 assert.doesNotMatch(pick('early-scroll').processingPath,/first step matches/);
 previews.earlyScroll.labels.push('One step');
 assert.match(click.processingPath,/4–8 points.*20 ms.*220 ms/);
 assert.match(click.delay.marginal,/20 ms.*220 ms/);
 assert.equal(click.delay.ms,220);
 assert.match(click.processingPath,/3 points/);
 assert.match(click.delay.marginal,/30 ms/);
 assert.match(pair.processingPath,/Release both/);
 values.padClickVersion=1;values.shortcutVersion=3;
 const old=pick('on-pad-double'),previous=pick('held-shortcuts');
 assert.match(old.processingPath,/first movement/);
 assert.doesNotMatch(old.delay.detail+old.delay.marginal,/3 points/);
 assert.match(previous.processingPath,/Release the side button/);
 values.padClickVersion=2;values.earlyScrollVersion=2;
 const v2=pick('on-pad-double');
 assert.match(v2.processingPath,/more than 3 points/);
 assert.doesNotMatch(v2.delay.detail+v2.delay.marginal+v2.processingPath,/\b20 ms/);
 assert.match(pick('early-scroll').processingPath,/after 180 ms/);
});


test('Current app gestures have a separate Main switch and a live button example',async()=>{
 const {featureHint,switchHint}=await import('../hardware/xiao-wand-dashboard/model.mjs');
 const values={appGestures:true,heldShortcuts:true};
 const settings={values,defaults:{...values},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values)};
 const features={device:'sense',controlVersion:3,settings,supportsAppGestures:true};
 const rows=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.filter(f=>f.large);
 const first=()=>rows().find(row=>row.id==='app-gestures');
 assert.equal(rows()[21].id,'app-gestures');
 assert.ok(first().experiment && first().defaultValue && first().canToggle);
 assert.equal(first().state,'on');
 assert.match(featureHint(first()).join(' '),/Each stroke.*one forward cycle.*either button/);
 assert.match(switchHint(first()).join(' '),/31 Dec/);
 const ids=rows().map(row=>row.id), prior=ids.filter(id=>id!=='app-gestures').reverse();
 assert.deepEqual(pinnedOrder(ids,prior),prior.toSpliced(ids.indexOf('app-gestures'),0,'app-gestures'));
 values.appGestures=false;
 assert.equal(first().state,'off');
 assert.equal(rows().find(row=>row.id==='held-shortcuts').state,'on');
 values.appGestures=true;features.supportsAppGestures=false;
 assert.equal(first().state,'inactive');
 assert.match(first().reason,/559/);
 const {handPose}=await import('../hardware/xiao-wand-dashboard/films.mjs');
 for(const step of [0,1,2]){
  const pose=handPose('app-gestures',step,.55);
  assert.equal(pose.key,'bottom-left');
  assert.equal(pose.press,1);
 }
 assert.equal(handPose('app-gestures',3,.55).press,0);
});

test('VS Code editor history uses the saved choice and requires the companion and the single hold route',()=>{
 const values={editorHistory:true,heldScrolling:true,sustainedScroll:true};
 const keys=Object.keys(values);
 const settings={values,defaults:{...values},sessionOnly:[],sessionSupported:keys,sessionSelectable:keys};
 const features={device:'sense',controlVersion:3,settings,touchFollow:{required:true},supportsEditorHistory:true,hasContextualMouseHold:true};
 const card=()=>receiverFeatures({available:true,ready:true,connected:true,features}).flags.find(f=>f.id==='editor-history');
 const trial=card();
 assert.ok(trial.large && trial.experiment && trial.canToggle && trial.defaultValue && !trial.delay);
 assert.equal(trial.state,'on');
 assert.match(trial.processingPath,/VS Code extension.*normal scrolling/);
 for(const [object,key] of [[features,'supportsEditorHistory'],[features,'hasContextualMouseHold'],[values,'heldScrolling'],[values,'sustainedScroll']]){
  object[key]=false;
  assert.equal(card().state,'inactive');
  assert.equal(card().selected,true);
  object[key]=true;
 }
 values.editorHistory=false;
 assert.equal(card().state,'off');
});

test('Switch Wands shows the saved choice, and a resting open switch reports its physical level',()=>{
 const settings={values:{autoSwitchWands:true},defaults:{autoSwitchWands:true},sessionSelectable:['autoSwitchWands'],sessionSupported:['autoSwitchWands']};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const card=()=>receiverFeatures(actions).flags.find(f=>f.id==='switch-wands');
 assert.equal(card().state,'on');
 assert.ok(card().large && card().experiment && card().canToggle);
 settings.values.autoSwitchWands=false;
 assert.equal(card().state,'off');
 const map={mouse:'D4',touch:'D0','bottom-left':'D9','bottom-right':'D7','top-left':'D6','top-right':'D8'};
 for(const level of [0,1]){
   const sample={D4:{level,changes:2+level}};
   const rows=rawGPIO(sample,32,true,null,null,map,'D4');
   assert.equal(rows[4].level,level?'LOW (0)':'HIGH (1)');
   assert.equal(rows[4].active,Boolean(level));
   assert.equal(rows[4].meaning,level?'Mouse button pressed':'Mouse button released');
   assert.equal(rows[2].level,'Not sampled');
   assert.equal(rawGPIO(sample,31,true,null,null,map)[4].level,level?'HIGH (1)':'LOW (0)');
 }
});

test('Raw reports on the two centre contacts are independent and D4 alone controls the mouse',()=>{
 const r=new PinReports(33);
 r.calibration={mouse:'D4',touch:'D0','bottom-left':'D9','bottom-right':'D7','top-left':'D6','top-right':'D8'};
 r.normallyOpenMouse='D4';r.restMouse='D2';
 const report=(mouse,rest)=>({D4:{level:mouse%2,changes:mouse},...(rest==null?{}:{D2:{level:rest%2,changes:rest}})});
 r.accept(report(0,null),10);
 assert.deepEqual(r.accept(report(0,0),30),[]);
 const down=r.accept(report(1,1),50);
 assert.deepEqual(down.map(x=>[x.pin,x.from,x.to]),[['D2',0,1],['D4',1,0]]);
 assert.match(down[1].label,/pressed/);
 assert.equal(r.level('D4',50),1);
 assert.deepEqual(r.accept(report(1,2),70).map(x=>x.pin),['D2']);
 assert.deepEqual(r.accept(report(2,2),90).map(x=>[x.pin,x.from,x.to]),[['D4',0,1]]);
 assert.deepEqual(r.accept(report(2,null),110),[]);
 assert.equal(rawGPIO(r.latest,33,true,null,null,r.calibration,'D4')[2].level,'Not sampled');
});

test('The sky above Debug and the spell on the pointer can each return to their earlier versions',()=>{
 const labels=['First','Beyond','Changing','Safari','Electric tesseract and folding flames','Folding shapes and casting through drags','Flowing lightning and living flames'];
 const values={recordingEight:true,zonePlay:true,wandAnimations:true,pointerTrailVersion:0,cinematicSpells:true,cinematicVersion:0};
 const settings={values,defaults:{...values},sessionSupported:Object.keys(values),sessionSelectable:Object.keys(values),
   previews:{cinematicSpells:{key:'cinematicVersion',labels}}};
 const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings}};
 const card=id=>receiverFeatures(actions).flags.find(f=>f.id===id);
 const sky=()=>card('zone-play'),spell=()=>card('cinematic-spells');
 assert.ok(sky().large && sky().selected && sky().canToggle && sky().defaultValue);
 assert.equal(sky().setting,'zonePlay');
 const eight=()=>card('recording-eight');
 assert.ok(eight().large && eight().selected && eight().defaultValue && eight().canToggle);
 assert.equal(eight().setting,'recordingEight');
 assert.match(spell().note,/During recording, trace a figure eight/);
 values.recordingEight=false;
 assert.equal(eight().state,'off');
 assert.equal(spell().state,'on');
 assert.doesNotMatch(spell().note,/During recording, trace a figure eight/);
 values.recordingEight=true;
 assert.equal(spell().version.labels.length,7);
 assert.match(spell().note,/Start briskly/);
 assert.match(spell().note,/six living spells/);
 values.cinematicVersion=6;
 assert.match(spell().processingPath,/V6 keeps branching/);
 assert.doesNotMatch(spell().note,/Start briskly/);
 values.cinematicVersion=0;
 assert.match(spell().note,/click, drag or scroll/);
 assert.match(spell().note,/all 15/);
 values.cinematicVersion=5;
 assert.doesNotMatch(spell().note,/all 15/);
 assert.match(spell().processingPath,/V5 ends the spell when you drag/);
 assert.doesNotMatch(spell().note,/click, drag or scroll/);
 assert.equal(eight().state,'on');
 values.cinematicVersion=6;
 assert.match(spell().note,/V6 preview · Folding shapes and casting through drags/);
 values.cinematicVersion=0;
 values.zonePlay=false;
 assert.equal(sky().state,'off');
 assert.equal(spell().state,'on');
 values.cinematicVersion=4;
 assert.match(spell().note,/V4 preview · Safari/);
 assert.equal(sky().selected,false);
 values.cinematicVersion=0;
 values.pointerTrailVersion=22;
 assert.doesNotMatch(spell().note,/figure eights/);
 values.pointerTrailVersion=0;
 labels.pop();
 assert.match(spell().note,/figure eights.*underline.*half a second/);
 assert.doesNotMatch(spell().note,/Start briskly/);
 assert.match(spell().note,/click, drag or scroll/);
 labels.pop();
 assert.doesNotMatch(spell().note,/click, drag or scroll/);
 assert.match(spell().note,/figure eights/);
 labels.pop();
 assert.doesNotMatch(spell().note,/figure eights/);
});
