import {circlingGate} from './fixtures/circling.mjs';
// Exercise receiver HUD ownership, tap and release behavior using inert native stubs.
import {fileURLToPath as wandSourcePath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Compile the actual receiver methods with inert transports. No BLE owner,
// native mouse events or installed Agentic Mouse process is involved.
test('native HUD close cancels actions, rejects stale context and closes any child', {skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 // The version is a trial only. No preference, reset and restart all use right-click.
 assert.match(source,/let useTapCount = settings\.sessionNumber\(\.hudTapVersion, otherwise: 0\) == 1/);
 const method=(name)=>{
  const start=source.indexOf('    '+(name==='mouseMovementEvent'?'static ':'')+'func '+name+'(');assert(start>=0,name);
  const open=source.indexOf('{',start);let depth=1,end=open+1;
  while(depth){if(source[end]==='{')depth++;if(source[end]==='}')depth--;end++;}
  return source.slice(start,end);
 };
 const a=source.indexOf('        context.onChange = '),b=source.indexOf('\n        context.start()',a);
 const callback=source.slice(a,b);
 const modeStart=source.indexOf('        context.onModeChange = '),modeEnd=source.indexOf('        // Review selection',modeStart);
 const modeCallback=source.slice(modeStart,modeEnd);
 const selectionStart=source.indexOf('        context.onSelectionChange = '),selectionEnd=source.indexOf('        context.onScreenshotChange',selectionStart);
 const selectionCallback=source.slice(selectionStart,selectionEnd);
 const code=`import Foundation
func AXIsProcessTrusted()->Bool {true}
func log(_ parts:Any...) {}
enum CGEventType {case leftMouseDragged,rightMouseDragged,mouseMoved}
enum CGMouseButton {case left,right}
enum CGEventField {case mouseEventDeltaX,mouseEventDeltaY}
enum EventTap {case cghidEventTap}
final class CGEvent {
 static var posted=0
 init?(mouseEventSource:Int?,mouseType:CGEventType,mouseCursorPosition:CGPoint,mouseButton:CGMouseButton){}
 func setIntegerValueField(_ field:CGEventField,value:Int64){}
 func post(tap:EventTap){Self.posted+=1}
}
final class Recording {var isRecording=false}
final class Rest {var parked=false;func pointerActivated(){parked=false};func pointerStopped(){}}
final class Context {var isActive=false,isFresh=true;var onChange:((Bool)->Void)?;var onModeChange:((String?)->Void)?;var onSelectionChange:((String?)->Void)?;func set(_ v:Bool){isActive=v;onChange?(v)}}
final class Application {var bundleIdentifier="com.microsoft.VSCode"}
final class NSWorkspace {static let shared=NSWorkspace();var frontmostApplication:Application?=Application()}
final class Trace {var boundaries:[String]=[];func boundary(_ reason:String,mode:String?=nil,now:Double=0){boundaries.append(reason)}}
final class Controls {
 var supportsHUDTaps=true, switches=[Int]()
 func switchApps(steps:Int,origin:pid_t)->Bool {precondition(origin==223);switches.append(steps);return true}
 var phases:[String]=[];var points:[CGPoint]=[];func persistent(_ phase:String,x:Double=0,y:Double=0,mouseX:Double?=nil){phases.append(phase);points.append(CGPoint(x:x,y:y))}}
final class Review {func cancel()->[Int]{[]};var isHeld=false;var committed=false;var starts:[String]=[];var modeChanges:[String]=[];var endings:[Bool]=[];var inputs=0;func beginDetents(mode:String,now:Double){starts.append(mode)};func changeMode(_ mode:String,now:Double)->[Int]{modeChanges.append(mode);return[]};func tick(now:Double)->[Int]{[]};func motion(y:Double,now:Double)->[Int]{[]};func detents(_ count:Int32,now:Double)->[Int]{inputs+=1;return[]};func endDetents(commit:Bool)->[Int]{endings.append(commit);committed=commit;return[]}}
final class Harness {
 ${circlingGate}
 var hasPointerPlayback=false
 // Passive experiment counting has no input effect in this inert harness.
 struct Experiment {func postedPointerEvent(){}}
 let experiment=Experiment()
 func catchUpPointerMove(dx:Int,dy:Int,from point:CGPoint)->(point:CGPoint,handled:Bool){(point,false)}
 func pointerCatchupButtonPoint(next:Int)->CGPoint?{nil}
 func flushPointerCatchup(){}
 var hasPointerOutputInterpolation=false,isSense=false
 func queueInterpolatedPointerMove(dx:Int,dy:Int)->CGPoint {fatalError("default-off interpolation unexpectedly used")}
 var physicalHUDDuration:Double?
 func hudButtonPhysicalDuration()->Double?{physicalHUDDuration}
 func invalidatePointerMotion(){}
 func cancelMouseExitClick(){}
 var scrollFollowBefore=false
 func finishNativeScroll(cancelled:Bool){}

 var pointerTravel=0.0
 var pointerInputPolicy=WandPointerInputPolicy();var actionPause=WandActionPause()
 let screenshot=WandScreenshotGesture();var screenshotRaw=0;func handleScreenshotRaw(_ v:[Int],now:Double,sampleTime:Double?=nil){screenshotRaw+=1}
 let context=Context(),controls=Controls(),review=Review(),motionFilter=WandMotionFilter(),reviewTrace=Trace(),recording=Recording(),dwell=WandDwellClick()
 var deskSleep=WandDeskSleep()
 var recordingPointerPaused=false,recordingRestoreFollow:Bool?
 var clickFollowChoice:(following:Bool,paused:Bool,restore:Bool?,rest:WandRestFollowMemory)?
${source.includes('var restFollow=WandRestFollowMemory()')?' var restFollow=WandRestFollowMemory()':''}
 let restDetection=Rest()
 var buttonCheck=WandButtonCheck(),restoredButtonChecks=0
 func restoreAfterButtonCheck(){restoredButtonChecks+=1}
 var ready=true,restoring=false,scrollActive=false,acceptHUDContext=true
 let touchRecenter=WandRecenterGesture(),rawLastSample=0.0
 var nativeClicks=WandNativeClicks()
 func commitPadPress(releasing:Bool,at:CGPoint)->Bool {fatalError("ordinary HUD movement cannot commit a deferred press")}
 var buttons=0,movementCount=0,pointerDisplays=[CGRect(x:0,y:0,width:1000,height:1000)]
 var pointerEventsPosted=0
 var selectedReviewMode:String?,hiddenReviewOperating=false,hiddenReviewPending=false,screenshotActive=false,screenshotHUD=false
 var hudSession=false,hudEntryPress=false,hudActive=false,pointerInHUD=false,hudButtonOperating=false,hudButtonSecondTap=false,navigationOpenedHUD=false
 var hudButtonHeld=false,hudButtonQualified=false,hudOpenedAt=0.0;let hudHoldSeconds=0.14
 var hudButtonMouseX=0.0,hudButtonMouseSampleAt = -100.0; var hudButtonMouseOffset:Double? {let age=ProcessInfo.processInfo.systemUptime-hudButtonMouseSampleAt;return age>=0 && age<=0.25 ? hudButtonMouseX:nil}
 var wandShortcutMode:String?,wandShortcutX=0.0,wandShortcutY=0.0,wandShortcutTime=0.0
 var wandShortcutCircle=WandReviewNavigation();var hudButtonReviewExit=false
 var reviewExitGesture=WandReviewExitGesture();var reviewExitTimer:Timer?
 var pointerRouter=WandPointerRouter()
 class ClickLight { var sent=0;func clickLight(){sent+=1} }
 let senseVirtual:ClickLight?=ClickLight()
 var deliveryPoint:CGPoint?
 var pointerOrigin=WandPointerOrigin(),systemCursor=CGPoint.zero;func currentPointerOrigin()->CGPoint{pointerOrigin.origin(system:systemCursor,now:ProcessInfo.processInfo.systemUptime)}
 func performPointer(_ actions:[WandPointerRouter.Action]){}
 func scheduleDwell(){}
 func syncRecordingLight(){}
 func status(){}
 var appMode:String?,reviewTimer:Timer?,hudButtonTap:Timer?,hudButtonHold:Timer?,hudWatchdog:Timer?
 var hudButtonLastRelease = -100.0,hudButtonPressedAt=0.0,hudButtonDoubleConsumed=false,hudEntryPressStarted=0.0
 var hudButtonClosedTap=false
 var hasHUDAppTaps=false,hudAppTaps=0,lastActivePID:pid_t?=223
 struct Writing {var draining=false}
 struct Roles {var mouseClaimed=false,holdingDebug=false,speechDown=false}
 var writingButtons=Writing(),senseRoleRouter=Roles()
 let hasContextualMouseHold=false
 let heldScroll=WandHeldScroll()
 var transitions:[(buttons:Int,at:CGPoint)]=[]
 func transition(to next:Int,at point:CGPoint){let allowed=actionPause.paused ? next & buttons : next;transitions.append((allowed,point));buttons=allowed}
 var reviewOriginY=0.0,navX=0.0,navY=0.0,navOriginX=0.0,navOriginY=0.0,operationOriginX=0.0,operationOriginY=0.0,hudButtonX=0.0,hudButtonY=0.0
 var navStream=WandAngularStream(),moveStream=WandAngularStream(),legacyHUDStream=WandAngularStream()
 var hasTouchGatedHUDAim=true
 var hasPointerDuringHUD=true,hasSustainedScrolling=true,hasHUDRightClick=true,hasScreenshotTripleClick=true
 var hudLastUpdate=Date.distantPast,commands:[String]=[]
 var hudDoubleClickInterval:Double {0.3}
 func queue(_ s:String){commands.append(s)}
 func cancelCircleScroll(){}
 func sendReview(_ v:[Int]){}
 var traceInputs=0
 func recordReviewInput(rawX:Double,rawY:Double,dx:Double,dy:Double,now:Double,blocked:String?,step:Int32){traceInputs+=1}
 var cancelledScreenshotHold=false
 func finishMouseButtonHold(now:Double,released:Bool=true){cancelledScreenshotHold = !released}
 var screenshotContexts:[Bool]=[]
 func screenshotContextChanged(_ active:Bool){screenshotContexts.append(active)}
 func releaseButtons(){}
 init(){${callback}
${modeCallback}
${selectionCallback}}
 ${['setScreenshotActive','setWandShortcut','switchWandShortcut','finishWandShortcut','exitSelectedReview','commitSelectedReview','beginReviewCommitHold','commitReviewHold','scheduleReviewTapTimeout','expireReviewTap','cancelReviewTap','requestReviewToggle','closeHUD','hudAppTapsAllowed','countHUDAppTap','finishHUDAppTaps','cancelHUDAppTaps','hudButtonWasTap','enterPointerMode','clearMissingHUD','openWandHUD','handleHUDButton','hudDoubleRightClick','handleMove','handleNavigation','resumeHUDNavigation','handleHUD','startHUDWatchdog','stopHUDWatchdog','postPointerMove','deliverPointerStep','emitPointerMovement','mouseMovementEvent','recordingChanged','manualPointerDuringRecording'].map(method).join('\n')}
}
func settle(_ seconds:Double){RunLoop.main.run(until:Date().addingTimeInterval(seconds))}
do {
 let missing=Harness()
 missing.handleHUDButton("1",currentApp:true)
 missing.handleHUDButton("0",currentApp:true)
 let opened=missing.hudOpenedAt
 precondition(!missing.clearMissingHUD(now:opened+0.95))
 precondition(missing.clearMissingHUD(now:opened+1.1) && !missing.hudSession)
 precondition(missing.controls.phases==["appSpecific","navigate","motion","park"],"no activation or dismiss to an absent menu")
 let longPress=Harness()
 longPress.handleHUDButton("1");longPress.context.set(true)
 longPress.hudButtonPressedAt-=4
 longPress.handleHUDButton("1",currentApp:true,appShortcut:true)
 longPress.hudButtonPressedAt-=2
 longPress.handleHUDButton("0",currentApp:true,appShortcut:false,switchedWhileHeld:true)
 precondition(longPress.hudSession && !longPress.hudButtonHeld && longPress.hudButtonTap==nil)
 precondition(longPress.controls.phases.suffix(5)==["appSpecific","park","navigate","motion","park"])
 precondition(!longPress.controls.phases.contains("choose") && !longPress.controls.phases.contains("activate"))
 longPress.closeHUD(reason:"test")
 let shortcut=Harness()
 shortcut.handleHUDButton("1");shortcut.context.set(true)
 shortcut.hudButtonPressedAt-=0.5;shortcut.handleHUDButton("0")
 precondition(shortcut.hudSession)
 shortcut.handleHUDButton("1",currentApp:true,appShortcut:true)
 precondition(shortcut.hudSession && shortcut.hudButtonHeld && shortcut.controls.phases.suffix(2)==["appSpecific","navigate"])
 precondition(!shortcut.controls.phases.contains("activate") && !shortcut.controls.phases.contains("dismiss"))
 shortcut.handleHUDButton("0",currentApp:true,appShortcut:true)
 shortcut.closeHUD(reason:"test")
 let app=Harness()
 app.handleHUDButton("1",currentApp:true)
 precondition(app.hudSession && app.hudButtonHeld && app.hudActive && app.commands.contains("setHUDOpen(true);"))
 precondition(app.controls.phases==["appSpecific","navigate"] && app.transitions.isEmpty)
 app.context.set(true)
 app.handleHUDButton("0",currentApp:true)
 precondition(app.hudSession && app.hudButtonTap==nil)
 app.handleHUDButton("1",currentApp:true)
 app.handleHUDButton("0",currentApp:true)
 precondition(!app.hudSession && app.controls.phases.last=="dismiss" && app.transitions.isEmpty)
 let held=Harness();held.physicalHUDDuration=0.4
 held.handleHUDButton("1",currentApp:true)
 held.context.set(true);held.handleHUDButton("0",currentApp:true)
 precondition(held.controls.phases.last=="choose")
 let blocked=Harness()
 blocked.buttonCheck.start(inputs:[],paused:false,now:ProcessInfo.processInfo.systemUptime)
 blocked.recordingChanged(true)
 precondition(blocked.buttonCheck.active && blocked.restoredButtonChecks==0)
 blocked.handleHUDButton("1",currentApp:true)
 blocked.buttonCheck.finish("cancelled");blocked.buttons=1;blocked.handleHUDButton("1",currentApp:true)
 blocked.buttons=0;blocked.screenshotActive=true;blocked.handleHUDButton("1",currentApp:true)
 blocked.screenshotActive=false;blocked.actionPause.pause();blocked.handleHUDButton("1",currentApp:true)
 precondition(blocked.controls.phases.isEmpty && !blocked.hudSession)
 let expired=Harness()
 expired.buttonCheck.start(inputs:[],paused:false,now:ProcessInfo.processInfo.systemUptime-181)
 expired.recordingChanged(false)
 expired.recordingChanged(false)
 precondition(expired.restoredButtonChecks==1 && !expired.buttonCheck.active)
}
// Ethan's hold-to-show HUD. Holding the HUD button shows and steers it; releasing
// uses the outlined card; Agentic Mouse closes it after an ordinary action
// and keeps it open only for a submenu or a card that needs more motion.
let h=Harness()
h.handleHUDButton("1")
precondition(h.hudSession && h.hudButtonHeld && Array(h.controls.phases.suffix(2))==["open","navigate"] && h.commands.contains("setHUDOpen(true);"),"holding the HUD button shows and steers the HUD")
h.context.set(true);h.handleNavigation("8000,0")
precondition(!h.controls.phases.contains("qualify"),"a short hold does not qualify")
h.hudButtonPressedAt-=0.2;h.handleNavigation("9000,0")
precondition(h.controls.phases.filter{$0=="qualify"}.count==1,"qualify while still held")
h.handleNavigation("10000,0")
precondition(h.controls.phases.filter{$0=="qualify"}.count==1,"qualify once per hold")
precondition(h.controls.phases.last=="motion","held motion steers the outline")
h.hudButtonPressedAt-=0.3;h.handleHUDButton("0")
precondition(Array(h.controls.phases.suffix(3))==["motion","park","choose"] && !h.hudButtonHeld && !h.hudActive,"releasing a hold uses the outlined card at once")
let beforeClose=h.controls.phases.count
h.context.set(false)
precondition(!h.hudSession && !h.controls.phases.dropFirst(beforeClose).contains("dismiss"),"Agentic Mouse closed it, so no dismiss cuts short the action's follow-up")
h.context.set(true);h.handleNavigation("20000,0");h.handleHUD("B,0,0");h.handleMove("B,0,0");settle(0.35)
precondition(!h.hudSession && h.controls.phases.count==beforeClose,"a stale positive heartbeat never reopens or steers a closed HUD")

let menu=Harness();menu.handleHUDButton("1");menu.context.set(true);menu.hudButtonPressedAt-=0.3;menu.handleHUDButton("0")
precondition(menu.hudSession && !menu.hudActive,"a kept-open HUD waits for the next hold")
let waiting=menu.controls.phases.count
menu.handleNavigation("9000,0")
precondition(Array(menu.controls.phases.suffix(2))==["hover","motion"] && menu.hudWatchdog==nil,"unheld input is passive hover; native app accepts it only for an armed Switch App")
menu.hudLastUpdate=Date.distantPast;settle(1.1)
precondition(menu.hudSession && !menu.controls.phases.contains("dismiss"),"passive hover must not expire after a pause")
_=menu.pointerRouter.mouseButton(down:true)
menu.handleNavigation("19000,0")
precondition(!menu.hudActive && menu.controls.phases.last=="park","the mouse button parks passive hover before scrolling or dragging")
let parkedCount=menu.controls.phases.count
menu.handleNavigation("29000,0")
precondition(menu.controls.phases.count==parkedCount,"The mouse button movement cannot leak into the HUD")
_=menu.pointerRouter.mouseButton(down:false)
menu.handleNavigation("39000,0")
precondition(Array(menu.controls.phases.suffix(2))==["hover","motion"] && menu.controls.points.last==CGPoint.zero,"release starts from a new origin without replaying mouse-button movement")
menu.handleHUDButton("1")
precondition(Array(menu.controls.phases.suffix(2))==["park","navigate"] && menu.hudButtonHeld && menu.hudWatchdog != nil && !menu.controls.phases.dropFirst(waiting).contains("open"),"the next hold steers the page or adjusts the armed card")
menu.handleNavigation("0,7000");menu.hudButtonPressedAt-=0.3;menu.handleHUDButton("0")
precondition(menu.controls.phases.last=="choose")

// A hard quick tap may jolt while the HUD opens. It must remain a tap even
// when the Mac delivers its release late. Native Agentic Mouse selects
// Switch App for this opening tap; the receiver never delays live aiming.
let hard=Harness();hard.physicalHUDDuration=0.1
hard.handleHUDButton("1");hard.context.set(true);hard.hudButtonPressedAt-=1
hard.handleNavigation("90000,0");hard.handleHUDButton("0")
precondition(hard.hudButtonTap != nil && !hard.controls.phases.contains("choose"),"physical short tap stays a tap under host lag")
precondition(hard.controls.points.contains{abs($0.x)>0},"live HUD aiming is not delayed while classifying a tap")
settle(0.35);precondition(hard.controls.phases.last=="activate")
let physicalHold=Harness();physicalHold.physicalHUDDuration=0.4
physicalHold.handleHUDButton("1");physicalHold.context.set(true);physicalHold.handleNavigation("90000,0");physicalHold.handleHUDButton("0")
precondition(physicalHold.controls.phases.contains("qualify") && physicalHold.controls.phases.last=="choose","real holds still steer and select")

// The real Receiver owns counting and cleanup. An active switcher
// must never be held across the silence between two short presses.
func closedTaps(_ n:Int) -> Harness {
    let receiver=Harness()
    receiver.hasHUDAppTaps=true
    receiver.physicalHUDDuration=0.09
    for i in 0..<n {
        receiver.handleHUDButton("1")
        if i==0 { receiver.context.set(true) }
        if i==1 { receiver.context.set(false) }
        receiver.handleHUDButton("0")
        precondition(receiver.hudAppTaps==i+1)
        precondition(receiver.controls.switches.isEmpty && !receiver.controls.phases.contains("activate"))
        precondition(receiver.transitions.isEmpty)
    }
    return receiver
}
let counts=[1,2,3,4,7].map(closedTaps)
for h in counts { precondition(h.hudButtonTap != nil) }
let bad=(0..<12).map{_ in closedTaps(2)}
bad[0].closeHUD(reason:"lost")
bad[1].actionPause.pause()
bad[2].selectedReviewMode="changes"
bad[3].screenshotActive=true
bad[4].handwriting=1
bad[5].isSense=true;bad[5].senseRoleRouter.speechDown=true
bad[6].hasHUDAppTaps=false
bad[7].cancelHUDAppTaps()
bad[8].hudButtonLastRelease-=1
bad[9].ready=false
bad[10].controls.supportsHUDTaps=false
bad[11].buttons=1
let longThird=closedTaps(2)
longThird.handleHUDButton("1");longThird.physicalHUDDuration=0.45;longThird.handleHUDButton("0")
let parked=Harness();parked.hasHUDAppTaps=true
parked.hudSession=true;parked.context.set(true)
for _ in 1...2 { parked.handleHUDButton("1");parked.handleHUDButton("0") }
settle(0.37)
precondition(counts[0].controls.phases.last=="activate" && counts[0].controls.switches.isEmpty)
for (h,n) in zip(counts.dropFirst(),[2,3,4,7]) {
    precondition(h.controls.switches==[n] && h.hudAppTaps==0 && h.hudButtonTap==nil)
    precondition(!h.hudSession && !h.controls.phases.contains("activate") && h.transitions.isEmpty)
    h.finishHUDAppTaps(now:ProcessInfo.processInfo.systemUptime)
    precondition(h.controls.switches==[n])
}
precondition((bad+[longThird,parked]).allSatisfy{$0.controls.switches.isEmpty && !$0.controls.phases.contains("activate") && $0.transitions.isEmpty})
precondition(!parked.hudSession)
// Ethan (2026-10-30): double-clicking the HUD button from closed "should do
// the right mouse menu, like right click". He approved the closed-HUD single
// tap waiting up to 300 ms, so Switch App waits out the double-click window.
let instant=Harness();instant.handleHUDButton("1");instant.context.set(true);instant.handleHUDButton("0")
precondition(instant.hudButtonTap != nil && !instant.controls.phases.contains("activate"),"a tap from closed waits out the double-click window")
let outlined=instant.controls.phases.count
for point in ["9000,0","-8000,7000"] {instant.handleNavigation(point)}
precondition(instant.controls.phases.count==outlined,"motion while it waits cannot change the card it will use")
settle(0.35)
precondition(instant.hudButtonTap == nil && instant.controls.phases.last=="activate" && instant.transitions.isEmpty && instant.hudSession,"a lone tap from closed then switches app, never right-clicks")
let unconfirmed=Harness();unconfirmed.handleHUDButton("1");unconfirmed.handleHUDButton("0");settle(0.35)
precondition(unconfirmed.controls.phases.last=="activate","as before, a closed tap does not need the HUD's first heartbeat")
for following in [false,true] {
 let right=Harness();right.controls.supportsHUDTaps=following;right.dwell.follow(following);right.systemCursor=CGPoint(x:321,y:654)
 right.handleHUDButton("1");right.context.set(true);right.handleHUDButton("0");right.handleHUDButton("1")
 precondition(right.transitions.map{$0.buttons}==[2,0] && right.transitions.allSatisfy{$0.at==CGPoint(x:321,y:654)},"a double click from closed right-clicks once at the visible pointer")
 precondition(right.senseVirtual?.sent==1,"the sent right click triggers one LED acknowledgement")
 precondition(!right.hudSession && right.hudButtonTap == nil && right.controls.phases.last=="dismiss" && right.buttons==0,"and dismisses the HUD the first press showed")
 right.handleHUDButton("0");settle(0.35)
 precondition(!right.controls.phases.contains("activate") && !right.controls.phases.contains("choose") && right.controls.switches.isEmpty && right.transitions.count==2,"Switch App never fires and the second release is consumed")
 precondition(right.dwell.following==following,"mouse follow stays as it was")
 right.handleHUDButton("1")
 precondition(right.hudSession && right.hudButtonHeld && right.transitions.count==2,"the next press is an ordinary hold-to-show")
}
let heldFirst=Harness();heldFirst.handleHUDButton("1");heldFirst.context.set(true);heldFirst.hudButtonPressedAt-=0.3;heldFirst.handleHUDButton("0")
heldFirst.handleHUDButton("1")
precondition(heldFirst.transitions.isEmpty && heldFirst.hudSession && heldFirst.hudButtonHeld,"a hold that opened the HUD is never the first click of a right-click")
let lateClosed=Harness();lateClosed.handleHUDButton("1");lateClosed.context.set(true);lateClosed.handleHUDButton("0")
lateClosed.hudButtonLastRelease = -100;lateClosed.handleHUDButton("1")
precondition(lateClosed.transitions.isEmpty && lateClosed.hudButtonTap == nil && Array(lateClosed.controls.phases.suffix(2))==["activate","navigate"],"a closed tap whose window ended (late timer) switches app before the next hold")
let closedEarly=Harness();closedEarly.handleHUDButton("1");closedEarly.context.set(true);closedEarly.handleHUDButton("0")
closedEarly.closeHUD(reason:"disconnect");closedEarly.handleHUDButton("1")
precondition(closedEarly.transitions.isEmpty && !closedEarly.hudButtonClosedTap,"a HUD closed meanwhile (disconnect, native close) cancels the right-click")
settle(0.35);precondition(!closedEarly.controls.phases.contains("activate"))
let dragging=Harness();dragging.handleHUDButton("1");dragging.context.set(true);dragging.handleHUDButton("0")
_=dragging.pointerRouter.mouseButton(down:true);dragging.handleHUDButton("1")
precondition(dragging.transitions.isEmpty && !dragging.hudSession && dragging.controls.phases.last=="dismiss","while the mouse button is held the double click only dismisses")
let paused=Harness();paused.handleHUDButton("1");paused.context.set(true);paused.handleHUDButton("0")
paused.actionPause.pause();paused.handleHUDButton("1")
precondition(paused.buttons==0 && paused.transitions.allSatisfy{$0.buttons==0},"the debug pause never presses a native button")
// Inside an already open HUD a tap still waits out the double-click window.
let tap=Harness();tap.handleHUDButton("1");tap.context.set(true);tap.hudButtonPressedAt-=0.3;tap.handleHUDButton("0")
precondition(tap.controls.phases.last=="choose","the opening hold's release")
tap.handleHUDButton("1");tap.handleHUDButton("0")
precondition(tap.hudButtonTap != nil && tap.controls.phases.last=="park","a tap waits out the double-click window")
let selectedAtRelease=tap.controls.phases.count
for point in ["9000,0","-8000,7000","0,-9000"] {tap.handleNavigation(point)}
precondition(tap.controls.phases.count==selectedAtRelease && !tap.hudActive,"wand movement during click qualification cannot move the selected wedge")
settle(0.35)
precondition(tap.controls.phases.last=="activate" && tap.hudButtonTap == nil,"a lone tap then uses the original outlined card")
tap.handleNavigation("30000,15000")
precondition(Array(tap.controls.phases.suffix(2))==["hover","motion"] && tap.controls.points.last==CGPoint.zero,"after activation aim restarts at a fresh origin without replaying click-window motion")
// A double click inside an open HUD dismisses without acting. (From closed,
// the first tap acts at once; Agentic Mouse ignores it when that press only
// reopened a remembered submenu, so a double click still resets to home.)
let double=Harness();double.handleHUDButton("1");double.context.set(true);double.hudButtonPressedAt-=0.3;double.handleHUDButton("0")
let beforeDouble=double.controls.phases.count
double.handleHUDButton("1");double.handleHUDButton("0");double.handleHUDButton("1")
precondition(!double.hudSession && double.controls.phases.last=="dismiss","double click still dismisses")
double.handleHUDButton("0");settle(0.35)
precondition(!double.controls.phases.dropFirst(beforeDouble).contains("activate") && !double.controls.phases.dropFirst(beforeDouble).contains("choose") && !double.hudSession,"and never acts")
precondition(double.transitions.isEmpty,"a double click inside an open HUD only closes it, never right-clicks")
let lateTap=Harness();lateTap.handleHUDButton("1");lateTap.context.set(true);lateTap.hudButtonPressedAt-=0.3;lateTap.handleHUDButton("0")
lateTap.handleHUDButton("1");lateTap.handleHUDButton("0")
lateTap.hudButtonLastRelease = -100;lateTap.handleHUDButton("1")
precondition(lateTap.hudButtonTap == nil && Array(lateTap.controls.phases.suffix(2))==["activate","navigate"],"a tap whose window ended is used before the next hold, never lost")
let hidden=Harness();hidden.handleHUDButton("1");hidden.context.set(true);hidden.hudButtonPressedAt-=0.3;hidden.handleHUDButton("0")
hidden.handleHUDButton("1");hidden.handleHUDButton("0");hidden.context.set(false);settle(0.4)
precondition(!hidden.controls.phases.contains("activate"),"a closed HUD cancels the pending tap")
let racing=Harness();racing.handleHUDButton("1");racing.context.set(true);racing.context.set(false)
precondition(racing.hudSession && racing.hudButtonHeld,"a close during a live hold waits for its release")
racing.hudButtonPressedAt-=0.3;racing.handleHUDButton("0")
precondition(racing.controls.phases.last=="choose")
let lost=Harness();lost.handleHUDButton("1");lost.hudLastUpdate=Date.distantPast;settle(0.3)
precondition(!lost.hudSession && !lost.acceptHUDContext && lost.controls.phases.last=="dismiss","lost telemetry during a hold clears the whole session")
lost.context.set(true);precondition(!lost.hudSession)
let stale=Harness();stale.hudSession=true;stale.hudOpenedAt=ProcessInfo.processInfo.systemUptime-5;stale.handleHUDButton("1")
precondition(stale.hudSession && stale.hudButtonHeld && stale.controls.phases.contains("open"),"a session Agentic Mouse no longer shows restarts as a fresh HUD")
let shortcut=Harness();shortcut.hudSession=true;shortcut.pointerInHUD=true;shortcut.hudButtonOperating=true;shortcut.wandShortcutMode="changes"
shortcut.handleHUDButton("0")
precondition(shortcut.wandShortcutMode==nil && shortcut.review.committed,"physical HUD-button release immediately finishes review")
shortcut.wandShortcutMode="files";shortcut.closeHUD(reason:"disconnect")
precondition(shortcut.wandShortcutMode==nil && !shortcut.review.committed,"lost HUD cancels review")
// A capture that ends while Agentic Mouse still shows the HUD returns to it.
let screenshot=Harness();screenshot.hudSession=true;screenshot.hudActive=true;screenshot.context.set(true)
screenshot.setScreenshotActive(true);screenshot.enterPointerMode()
precondition(!screenshot.hudSession && screenshot.screenshotHUD)
precondition(!screenshot.controls.phases.contains("dismiss"))
screenshot.setScreenshotActive(false)
precondition(screenshot.cancelledScreenshotHold,"screenshot exit cancels any held drag before restoring the HUD")
precondition(screenshot.hudSession && !screenshot.hudActive && !screenshot.screenshotHUD,"the HUD returns waiting, never steering unheld")
precondition(screenshot.screenshotContexts==[true,false],"the context reaches screenshot ownership")
precondition(screenshot.commands.last=="setHUDOpen(true);" && !screenshot.commands.contains{$0.contains("setMouseFollow")},"returning to the HUD leaves the mouse-follow choice alone")
// Ethan, 2026-10-30 00:54: the HUD's own Screenshot card hides the HUD (its
// context ends) before the capture ends. No ghost session may come back: it
// blocked every stop-to-click ("it's straight up not clicking").
let ghost=Harness();ghost.hudSession=true;ghost.hudActive=true;ghost.context.set(true)
ghost.setScreenshotActive(true);ghost.enterPointerMode();ghost.context.set(false)
ghost.setScreenshotActive(false)
precondition(!ghost.hudSession && !ghost.screenshotHUD,"a hidden HUD never returns as a session")
precondition(!ghost.commands.contains("setHUDOpen(true);"),"the wand is never told a HUD is open")
// A long manual screenshot must feed the live review watchdog without
// navigating, staging, exiting or accumulating one last phantom step.
for mode in ["changes","files"] {
 let r=Harness();r.selectedReviewMode=mode;r.wandShortcutMode=mode
 r.wandShortcutTime=ProcessInfo.processInfo.systemUptime-2
 let t=ProcessInfo.processInfo.systemUptime
 r.screenshot.beginTrace(WandCircleTrace(origin:.zero,displays:[CGRect(x:0,y:0,width:100,height:100)]){_,_ in},now:t)
 for i in 1...90 {r.handleNavigation("\\(i*1000),\\(i*450)")}
 precondition(r.wandShortcutTime>=t && r.review.inputs==0 && r.navX==0 && r.navY==0)
 _=r.screenshot.end(contextActive:false)
 r.handleNavigation("94000,46000")
 precondition(r.navX==0 && r.navY==0 && r.review.inputs==1)
 precondition(r.wandShortcutMode==mode && r.selectedReviewMode==mode && !r.review.committed && r.review.endings.isEmpty)
 // Swapped lower keys can present the right key as a review press first.
 r.handleHUDButton("1")
 r.handleHUDButton("0",currentApp:false,appShortcut:true)
 precondition(!r.reviewExitGesture.pending && !r.reviewExitGesture.awaitingSecond && !r.review.committed)
}
let pinned=Harness();pinned.selectedReviewMode="changes";pinned.wandShortcutMode="changes";pinned.handleHUDButton("1")
precondition(pinned.reviewExitGesture.pending && !pinned.review.committed,"HUD button down freezes the existing working set")
for i in 1...80 {pinned.handleNavigation("\\(i*1000),\\(i*2000)")}
precondition(pinned.review.inputs==0,"held motion never reaches Better Git")
pinned.commitReviewHold(now:ProcessInfo.processInfo.systemUptime+0.6)
precondition(pinned.selectedReviewMode=="changes" && pinned.wandShortcutMode=="changes" && !pinned.controls.phases.contains("exitReview") && pinned.review.committed)
precondition(pinned.review.starts==["changes"] && pinned.reviewExitGesture.pending,"long press arms the next set but remains frozen until release")
for i in 81...160 {pinned.handleNavigation("\\(i*1000),\\(i*2000)")}
pinned.commitReviewHold(now:ProcessInfo.processInfo.systemUptime+2)
precondition(pinned.review.inputs==0 && pinned.review.starts.count==1,"continued holding neither edits nor commits the next set")
pinned.handleHUDButton("0");settle(0.36)
precondition(!pinned.hudSession && pinned.selectedReviewMode=="changes" && !pinned.reviewExitGesture.pending,"release stays in review and unfreezes")
pinned.handleNavigation("161000,322000")
precondition(pinned.review.inputs==1,"new motion after release resumes review")
precondition(pinned.traceInputs==161,"accepted and blocked review points both reach diagnostic capture count="+String(pinned.traceInputs)+"")
NSWorkspace.shared.frontmostApplication?.bundleIdentifier="other"
pinned.handleNavigation("162000,324000")
precondition(pinned.review.inputs==1,"focus loss blocks review immediately, before the timer")
NSWorkspace.shared.frontmostApplication?.bundleIdentifier="com.microsoft.VSCode"
pinned.context.isFresh=false;pinned.handleNavigation("163000,326000")
precondition(pinned.review.inputs==1,"expired context cannot deliver a review step")
pinned.context.isFresh=true
pinned.handleHUDButton("1");pinned.handleHUDButton("0")
precondition(pinned.selectedReviewMode=="changes" && pinned.reviewExitGesture.awaitingSecond,"single review tap waits for double-click")
settle(0.35)
precondition(pinned.selectedReviewMode==nil && !pinned.review.committed,"a later short tap cancels and exits")
let cancel=Harness();cancel.selectedReviewMode="files";cancel.wandShortcutMode="files";cancel.handleHUDButton("1");cancel.handleHUDButton("0");settle(0.6)
precondition(cancel.selectedReviewMode==nil && cancel.wandShortcutMode==nil && !cancel.review.committed,"short tap cancels the timer without staging later")
let late=Harness();late.selectedReviewMode="files";late.wandShortcutMode="files";late.hudButtonReviewExit=true
late.beginReviewCommitHold(now:ProcessInfo.processInfo.systemUptime-0.6);late.handleHUDButton("0")
precondition(late.review.committed && late.review.starts==["files"] && late.selectedReviewMode=="files","long release works even when the timer was delayed")
let toggled=Harness();toggled.selectedReviewMode="changes";toggled.wandShortcutMode="changes"
for expected in ["files","changes","files"] {
 toggled.handleHUDButton("1");toggled.handleHUDButton("0")
 precondition(toggled.reviewExitGesture.awaitingSecond && toggled.selectedReviewMode != nil)
 let before=toggled.review.inputs;toggled.handleNavigation("1000,1000")
 precondition(toggled.review.inputs==before,"waiting double-click freezes review, not pointer")
 toggled.handleHUDButton("1");toggled.handleHUDButton("0")
 precondition(toggled.controls.phases.last=="toggleReview" && !toggled.review.committed,"double click requests mode toggle without staging")
 precondition(toggled.selectedReviewMode != expected,"only native acknowledgement changes local mode")
 toggled.context.onSelectionChange?(expected)
 precondition(toggled.selectedReviewMode==expected && toggled.wandShortcutMode==expected)
 settle(0.32)
 precondition(toggled.selectedReviewMode==expected && !toggled.controls.phases.contains("exitReview"),"old tap timer cannot exit new mode")
}
precondition(toggled.controls.phases.filter{$0=="toggleReview"}.count==3)
precondition(toggled.transitions.isEmpty,"review double clicks toggle the mode, never right-click")
precondition(toggled.review.modeChanges==["files","changes","files"] && toggled.review.endings.isEmpty && toggled.review.starts.isEmpty,"mode switches preserve the live review transaction: no cancel, finish or begin")
let secondHold=Harness();secondHold.selectedReviewMode="files";secondHold.wandShortcutMode="files"
secondHold.handleHUDButton("1");secondHold.handleHUDButton("0");secondHold.handleHUDButton("1")
secondHold.commitReviewHold(now:ProcessInfo.processInfo.systemUptime+0.6);secondHold.handleHUDButton("0");settle(0.35)
precondition(secondHold.review.committed && secondHold.selectedReviewMode=="files" && !secondHold.controls.phases.contains("toggleReview"),"long second press stages and stays")
let changed=Harness();changed.selectedReviewMode="changes";changed.wandShortcutMode="changes"
changed.handleHUDButton("1");changed.handleHUDButton("0");changed.context.onSelectionChange?(nil);settle(0.35)
precondition(changed.selectedReviewMode==nil && !changed.controls.phases.contains("exitReview"),"native cancellation clears pending exit")
let submenu=Harness();submenu.hudSession=true;submenu.context.set(true);submenu.resumeHUDNavigation()
let navigationStarts=submenu.controls.phases.filter{$0=="navigate"}.count
submenu.context.onModeChange?("vsCode")
precondition(submenu.appMode=="vsCode" && submenu.hudSession && submenu.hudActive)
precondition(submenu.controls.phases.filter{$0=="navigate"}.count==navigationStarts,"app-specific submenu must retain one navigation owner")
let asleep=Harness();asleep.hudSession=true;asleep.resumeHUDNavigation()
for i in 0...600 {_=asleep.deskSleep.sample(parked:true,buttons:false,now:100+Double(i))}
precondition(asleep.deskSleep.sleeping)
asleep.hudLastUpdate=Date.distantPast;settle(1)
precondition(asleep.hudSession && asleep.hudActive,"sleep stops NAV heartbeat without closing the HUD")
asleep.deskSleep.reset();asleep.closeHUD(reason:"test done")
let independent=Harness();independent.hudSession=true;independent.enterPointerMode();precondition(independent.hudSession,"the mouse button leaves the HUD alone")

// Every HUD-button hold, including the second hold that adjusts an armed card
// such as Switch App, preserves the touch-controlled pointer lane.
// Use the real pointer posting and the HUD button/navigation handlers with inert events.
let switching=Harness(),anchor=CGPoint(x:400,y:400)
switching.pointerInputPolicy.requiresTouch=true
switching.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
precondition(switching.postPointerMove(dx:20,dy:10,from:anchor)==CGPoint(x:420,y:410))
switching.handleHUDButton("1")
let entryPosts=CGEvent.posted
for _ in 0..<100 {precondition(switching.postPointerMove(dx:30,dy:-15,from:anchor)==CGPoint(x:430,y:385),"touch pointing remains available during a held widgets HUD")}
switching.handleNavigation("10000,0")
precondition(CGEvent.posted==entryPosts+100 && switching.controls.phases.last=="motion","the hold steers the HUD and also permits touch pointing")
switching.context.set(true);switching.hudButtonPressedAt-=0.3;switching.handleHUDButton("0")
precondition(switching.postPointerMove(dx:-20,dy:10,from:anchor)==CGPoint(x:380,y:410),"off restores desktop movement on releasing the HUD key")
switching.pointerInputPolicy.touchAfterRelease=true
precondition(switching.postPointerMove(dx:-20,dy:10,from:anchor)==anchor,"a parked HUD owns motion even in the legacy simultaneous pointer trial")
switching.handleHUDButton("1")
let pressPosts=CGEvent.posted
precondition(switching.postPointerMove(dx:60,dy:40,from:anchor)==anchor,"pressing the parked HUD key again cannot move the system pointer")
switching.handleNavigation("-20000,0");switching.handleNavigation("20000,0")
precondition(switching.controls.phases.last=="motion" && CGEvent.posted==pressPosts,"left and right reach the armed card without moving the system pointer")
switching.hudButtonPressedAt-=0.3;switching.handleHUDButton("0")
precondition(switching.postPointerMove(dx:5,dy:0,from:anchor)==anchor,"a second release stays parked until the HUD closes")
switching.handleHUDButton("1");switching.closeHUD(reason:"context ended")
precondition(switching.postPointerMove(dx:7,dy:0,from:anchor)==CGPoint(x:407,y:400),"a cancelled hold cannot leave the pointer frozen")
let independentReview=Harness();independentReview.selectedReviewMode="changes";independentReview.handleHUDButton("1")
precondition(independentReview.postPointerMove(dx:8,dy:0,from:anchor)==CGPoint(x:408,y:400),"independent review commit holds retain the mouse button pointer lane")
let heldSelection=Harness();heldSelection.hudSession=true;heldSelection.hudButtonHeld=true;heldSelection.hudActive=true
heldSelection.handleHUD("E,0,0")
precondition(heldSelection.hudActive && heldSelection.hudButtonHeld,"a legacy stream end cannot end a physically held selection")
heldSelection.hudButtonHeld=false;heldSelection.handleHUD("E,0,0")
precondition(!heldSelection.hudActive,"the ordinary stream end still parks an unheld selection")


// Speech changes only its light/status. Preserve follow, live drag/movement,
// the tuned dwell deadline and the screenshot/rest choice on start AND stop.
for following in [false,true] {
 let speech=Harness();speech.dwell.follow(following)
 speech.pointerRouter=WandPointerRouter(lowDelay:0.09)
 _=speech.pointerRouter.mouseButton(down:true)
 _=speech.pointerRouter.frame(dx:25,dy:0,buttons:0,hud:false,now:1)
 speech.dwell.move(dx:40,dy:0,now:1,eligible:true)
 let armed=speech.dwell.armed
 speech.deliveryPoint=CGPoint(x:900,y:900)
 for active in [true,false] {
  speech.recording.isRecording=active;speech.recordingChanged(active)
  precondition(speech.dwell.following==following && !speech.recordingPointerPaused && speech.dwell.armed==armed)
  precondition(speech.pointerRouter.pendingCount==1 && speech.deliveryPoint==CGPoint(x:900,y:900),"speech is not a pointer ownership transition")
  precondition(speech.postPointerMove(dx:3,dy:-2,from:anchor)==CGPoint(x:403,y:398),"recording itself never blocks the pointer emitter")
 }
}
let manual=Harness();manual.dwell.follow(true)
manual.recording.isRecording=true;manual.recordingChanged(true)
manual.manualPointerDuringRecording();manual.dwell.follow(true)
precondition(!manual.recordingPointerPaused && manual.recording.isRecording)
precondition(manual.postPointerMove(dx:6,dy:2,from:anchor)==CGPoint(x:406,y:402),"manual mouse-button re-entry allows pointer movement while recording")
manual.dwell.follow(false);manual.recording.isRecording=false;manual.recordingChanged(false)
precondition(!manual.dwell.following,"recording end preserves a manual switch off")
// Touch-controlled HUD aim is a clutch: regripping neither steers nor replays
// hidden travel, while HUD button release still finishes the same interaction.
let touchHUD=Harness();touchHUD.pointerInputPolicy.requiresTouch=true
touchHUD.handleHUDButton("1");touchHUD.context.set(true)
touchHUD.handleNavigation("5000,1000")
precondition(touchHUD.navX==0 && touchHUD.navY==0,"unknown touch must not steer")
_=touchHUD.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
touchHUD.handleNavigation("6000,2000")
precondition(touchHUD.navX==0 && touchHUD.navY==0,"touch resumes from a fresh baseline")
touchHUD.handleNavigation("7000,3000")
let aim=CGPoint(x:touchHUD.navX,y:touchHUD.navY)
precondition(aim.x != 0 && aim.y != 0,"touched motion still steers")
_=touchHUD.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)
touchHUD.navStream.suspend()
let sent=touchHUD.controls.phases.count
touchHUD.handleNavigation("90000,90000")
precondition(touchHUD.navX==aim.x && touchHUD.navY==aim.y && touchHUD.controls.phases.count==sent,"regripping leaves the selection and motion output still")
_=touchHUD.pointerInputPolicy.observe("in D4=1:3",at:ProcessInfo.processInfo.systemUptime)
touchHUD.handleNavigation("100000,100000")
precondition(touchHUD.navX==aim.x && touchHUD.navY==aim.y,"re-entry never catches up")
touchHUD.handleNavigation("101000,101000")
precondition(touchHUD.navX>aim.x && touchHUD.navY>aim.y,"fresh touched movement resumes")
_=touchHUD.pointerInputPolicy.observe("in D4=0:4",at:ProcessInfo.processInfo.systemUptime)
touchHUD.hudButtonPressedAt-=0.5;touchHUD.handleHUDButton("0")
precondition(touchHUD.controls.phases.last=="choose" && !touchHUD.hudButtonHeld,"finger off never swallows the HUD button release")
print("PASS: HUD ownership, touch clutch without catch-up, tap/double click and review")
for app in [false,true] {
 let parked=Harness();parked.pointerInputPolicy.requiresTouch=true
 parked.pointerInputPolicy.touchAfterRelease=true
 parked.hasTouchGatedHUDAim=false;parked.pointerInputPolicy.touchGateEnabled=false
 parked.handleHUDButton("1",currentApp:app);parked.context.set(true)
 parked.handleNavigation("1000,1000");parked.handleNavigation("2000,2000")
 let initial=parked.navX
 precondition(initial != 0)
 parked.hudButtonPressedAt-=0.5;parked.handleHUDButton("0",currentApp:app)
 parked.handleNavigation("7000,7000");parked.handleNavigation("9000,9000")
 precondition(parked.navX==initial,"parked selector followed an untouched pad")
 _=parked.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
 parked.handleNavigation("12000,12000")
 precondition(parked.navX==initial,"untouched motion replayed")
 parked.handleNavigation("13000,13000")
 precondition(parked.navX>initial)
 for active in [true,false] { for oldTrial in [true,false] {
  precondition(!parked.pointerInputPolicy.permitsPointer(hudOpen:true,operating:active,allowHeldPointer:oldTrial))
 }}
 parked.pointerInputPolicy.touchAfterRelease=false
 precondition(parked.pointerInputPolicy.permitsPointer(hudOpen:true,operating:false,allowHeldPointer:false))
 precondition(!parked.pointerInputPolicy.permitsPointer(hudOpen:true,operating:true,allowHeldPointer:false))
 parked.pointerInputPolicy.resetTouch()
 precondition(parked.pointerInputPolicy.allowsHUDMotion(held:false,requireTouch:false,at:0))
 parked.pointerInputPolicy.touchAfterRelease=true
 parked.pointerInputPolicy.touchGateEnabled=true
 precondition(!parked.pointerInputPolicy.allowsHUDMotion(held:false,requireTouch:false,at:0))
 parked.pointerInputPolicy.resumesSelection=true
 precondition(parked.pointerInputPolicy.allowsHUDMotion(held:false,requireTouch:false,at:0))
 precondition(!parked.pointerInputPolicy.allowsHUDMotion(held:false,requireTouch:true,at:0))
 precondition(!parked.pointerInputPolicy.permitsPointer(hudOpen:true,operating:false,allowHeldPointer:true))
 parked.pointerInputPolicy.parkedHUD=true
 precondition(!parked.pointerInputPolicy.resumesSelection)
 parked.closeHUD(reason:"test")
 precondition(parked.pointerInputPolicy.permitsPointer(hudOpen:false,operating:false,allowHeldPointer:false))
 precondition(!parked.pointerInputPolicy.parkedHUD)
}
// The pad is part of the middle button. The whole shortcut can aim,
// even after one key lifts. Only its final virtual release ends that hold.
for alreadyOpen in [true,false] {
 for padDown in [true,false] {
    let app=Harness()
    app.pointerInputPolicy.requiresTouch=true;app.hasTouchGatedHUDAim=false
    app.pointerInputPolicy.pauseHUDOnTouch=true
    let now=ProcessInfo.processInfo.systemUptime
    _=app.pointerInputPolicy.observe(padDown ? "in D4=1:1":"in D4=0:1",at:now)
    if alreadyOpen {app.handleHUDButton("1");app.context.set(true)}
    app.handleHUDButton("1",currentApp:true,appShortcut:true)
    app.context.set(true);app.physicalHUDDuration=2
    precondition(app.hudButtonHeld && app.pointerInputPolicy.steeringCurrentApp)
    app.handleNavigation("9000,-1000")
    precondition(app.navX==9 && app.navY == -1)
    for i in 2...121 {
        let down=(i%2==1)==padDown
        let level=down ? "1":"0"
        _=app.pointerInputPolicy.observe("in D4="+level+":"+String(i),at:now+Double(i)*0.025)
        precondition(!app.pointerInputPolicy.pausesHUD(held:app.hudButtonHeld,requireTouch:false))
        let x=app.navX
        app.handleNavigation(String(9000+i*25)+",-1000")
        precondition(app.navX>x && app.controls.phases.last=="motion")
    }
    precondition(!app.pointerInputPolicy.permitsPointer(hudOpen:true,operating:true,allowHeldPointer:false))
    app.handleHUDButton("0",currentApp:true,appShortcut:false,switchedWhileHeld:alreadyOpen)
    precondition(!app.hudButtonHeld && !app.pointerInputPolicy.steeringCurrentApp)
    // A switch from an older Home hold keeps its existing park-only release.
    // A new hold chooses once. Neither can activate the previous Home card.
    precondition(app.controls.phases.filter{$0=="choose"}.count==(alreadyOpen ? 0:1))
    precondition(!app.controls.phases.contains("activate"))
    precondition(app.pointerInputPolicy.pausesHUD(held:false,requireTouch:false))
    precondition(app.transitions.isEmpty && app.controls.switches.isEmpty)
 }
}
do {
 let single=Harness()
 single.pointerInputPolicy.requiresTouch=true;single.hasTouchGatedHUDAim=false
 single.pointerInputPolicy.pauseHUDOnTouch=true
 single.handleHUDButton("1",currentApp:true)
 precondition(single.pointerInputPolicy.pausesHUD(held:true,requireTouch:false))
 precondition(!single.pointerInputPolicy.renewPausedHold(at:0))
 precondition(!single.pointerInputPolicy.renewPausedHold(at:0.24))
 precondition(single.pointerInputPolicy.renewPausedHold(at:0.25))
 single.closeHUD(reason:"context lost")
 precondition(!single.pointerInputPolicy.renewPausedHold(at:1.5))
}
// Use the real NAV path, no keyboard, workspace or Better Git action.
for held in [true,false] {
 let pause=Harness();pause.pointerInputPolicy.requiresTouch=true;pause.hasTouchGatedHUDAim=false
 pause.pointerInputPolicy.pauseHUDOnTouch=true
 pause.handleHUDButton("1");pause.context.set(true)
 pause.hudButtonHeld=held;pause.hudActive=true
 pause.pointerInputPolicy.parkedHUD = !held
 let now=ProcessInfo.processInfo.systemUptime
 _=pause.pointerInputPolicy.observe("in D4=0:1",at:now)
 pause.handleNavigation("12000,-10000")
 let beforeX=pause.navX,beforeY=pause.navY
 precondition(beforeX != 0 && beforeY != 0)
 for raw in ["29000,32000","-70000,33000"] {
    let n=pause.controls.points.count, priorX=pause.navX,priorY=pause.navY
    _=pause.pointerInputPolicy.observe("in D4=1:2",at:now)
    precondition(pause.pointerInputPolicy.allowsPointer(at:now))
    for _ in 0..<120 {pause.handleNavigation(raw)}
    precondition(pause.navX==priorX && pause.navY==priorY && pause.controls.points.count==n)
    _=pause.pointerInputPolicy.observe("in D4=0:3",at:now)
    pause.handleNavigation("34000,45000")
    precondition(pause.navX==priorX && pause.navY==priorY)
    pause.handleNavigation("35000,43000")
    precondition(pause.navX != priorX && pause.navY != priorY)
 }
 pause.closeHUD(reason:"test")
}
for mode in ["files","changes"] {
 let select=Harness()
 select.pointerInputPolicy.requiresTouch=true;select.pointerInputPolicy.pauseReviewOnTouch=true
 select.selectedReviewMode=mode;select.wandShortcutMode=mode
 _=select.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
 for _ in 0..<3 {
    for raw in ["5000,0","0,5000","-5000,0","0,-5000","5000,0","0,-5000","-5000,0","0,5000"] {select.handleNavigation(raw)}
 }
 precondition(select.navX==0 && select.navY==0 && select.review.inputs==0 && select.wandShortcutMode==mode)
 _=select.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)
 select.handleNavigation("80000,50000")
 precondition(select.navX==0 && select.navY==0 && select.review.inputs==1)
 select.handleNavigation("86000,52000")
 precondition(select.navX != 0 && select.navY != 0 && select.review.inputs==2 && select.review.endings.isEmpty)
 _=select.pointerInputPolicy.observe("in D4=1:3",at:ProcessInfo.processInfo.systemUptime)
 select.wandShortcutCircle.useAxisGestures=true;select.handleNavigation("90000,60000")
 precondition(select.review.inputs==3)
 select.wandShortcutCircle.useAxisGestures=false;select.pointerInputPolicy.pauseReviewOnTouch=false
 select.handleNavigation("94000,72000")
 precondition(select.review.inputs==4)
}
let hudTrial=Harness();hudTrial.pointerInputPolicy.requiresTouch=true;hudTrial.hasTouchGatedHUDAim=false
hudTrial.handleHUDButton("1");hudTrial.context.set(true)
hudTrial.handleNavigation("1000,1000");hudTrial.handleNavigation("2000,2000")
precondition(hudTrial.navX != 0 && hudTrial.pointerInputPolicy.requiresTouch,"HUD trial does not disable pointer touch following")
hudTrial.hasTouchGatedHUDAim=true;let trialX=hudTrial.navX
hudTrial.handleNavigation("9000,9000")
precondition(hudTrial.navX==trialX,"restoring HUD touch gate immediately consumes untouched movement")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-hud-'));
 try {
  writeFileSync(join(dir,'main.swift'),code);
  const compile=spawnSync('swiftc',[wandSourcePath(new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url)),'-Onone',new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandActionPause.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url).pathname,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(compile.status,0,compile.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('complete published receiver typechecks together', {skip:process.platform!=='darwin'},()=>{
 const directory=new URL('../receiver/Sources/',import.meta.url);
 // Compile the same complete Sources folder as build_receiver.sh; new device
 // adapters must not be omitted by a separately maintained file list.
 const files=readdirSync(directory).filter(name=>name.endsWith('.swift')).sort().map(name=>new URL(name,directory).pathname);
 const result=spawnSync('swiftc',['-typecheck',...files],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});

// Exercise the real IMU receiver method with inert transports. A table report
// may park the pointer, but never owns the recording lifecycle or an open HUD.
test('table rest never stops dictation or closes an explicit HUD', {skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 const start=source.indexOf('    func handleIMU('),open=source.indexOf('{',start);let depth=1,end=open+1;
 while(depth){if(source[end]==='{')depth++;if(source[end]==='}')depth--;end++;}
 const code=`import Foundation
func log(_ values:Any...){}
struct Filter {var configured=true;func observeGravity(x:Double,y:Double,z:Double,rotation:Double=0){}}
final class Dwell {var following=true;func intent(_ value:Bool,now:Double){};func follow(_ value:Bool){following=value};func inhibit(until:Double){}}
final class Rest {var parked=false;var deskQuietSince:Double?;var hasReference=true;var sawButtons=false;enum Event{case probe,pickedUp,settling,putDown};func update(x:Double,y:Double,z:Double,gyro:Double,now:Double,buttons:Bool,idle:Bool)->[Event]{sawButtons=buttons;if buttons{return []};parked=true;deskQuietSince=now-61;return [.putDown]}}
final class Controls {var speechEvents=0;func speech(down:Bool)->Bool{speechEvents+=1;return true}}
final class Recording {var isRecording=true}
final class Harness {
 func invalidatePointerMotion(){}
 func cancelMouseExitClick(){}
 var pointerInputPolicy=WandPointerInputPolicy();var actionPause=WandActionPause()
 let screenshot=WandScreenshotGesture();var screenshotRaw=0;func handleScreenshotRaw(_ v:[Int],now:Double,sampleTime:Double?=nil){screenshotRaw+=1}
 var ready=true,restoring=false,scrollActive=false,buttons=0,restDiagnosticsRemaining=0,hudSession=false
 var recordingPointerPaused=false
${source.includes('var restFollow=WandRestFollowMemory()')?' var restFollow=WandRestFollowMemory()':''}
 var motionFilter=Filter();let dwell=Dwell(),restDetection=Rest(),controls=Controls(),recording=Recording()
 var powerPolicyReady=true,standbyResume:Bool?,selectedReviewMode:String?
 struct Sleep {var sleeping=false,deepSleeping=true;mutating func sample(parked:Bool,buttons:Bool,now:Double)->Bool?{sleeping=parked && !buttons;return sleeping}}
 var deskSleep=Sleep()
 var probeTimer:Timer?,queued:[String]=[],entered=0
 func reconcileMouseButtonHold(down:Bool,now:Double,reason:String){};func scheduleDwell(){};func cancelCircleScroll(){};func releaseButtons(){}
 func enterPointerMode(){entered+=1;hudSession=false};func queue(_ text:String){queued.append(text)}
 ${source.slice(start,end)}
}
let h=Harness();h.handleIMU("0,0,8192,0,0,0,0")
precondition(!h.dwell.following && h.entered==1)
precondition(h.controls.speechEvents==0 && h.recording.isRecording)
precondition(!h.queued.contains{$0.contains("wandEnterDeepStandby")},"recording blocks radio-off sleep")
let hud=Harness();hud.hudSession=true;hud.handleIMU("0,0,8192,0,0,0,0")
precondition(hud.hudSession && hud.entered==0 && !hud.restDetection.sawButtons)
precondition(hud.controls.speechEvents==0 && hud.recording.isRecording)
precondition(!hud.queued.contains{$0.contains("wandEnterDeepStandby")},"an explicit HUD blocks radio-off sleep")
precondition(hud.deskSleep.sleeping && hud.queued.contains{ $0.contains("setWandDeskSleeping(true)") },"desk sleep preserves HUD and recording")
hud.recording.isRecording=false
hud.handleIMU("0,0,8192,0,0,0,0")
precondition(hud.hudSession && hud.standbyResume==nil,"HUD alone keeps connection")
h.recording.isRecording=false
h.selectedReviewMode="files"
h.handleIMU("0,0,8192,0,0,0,0")
precondition(h.standbyResume==nil && h.selectedReviewMode=="files")
h.selectedReviewMode=nil
h.powerPolicyReady=false
h.handleIMU("0,0,8192,0,0,0,0")
precondition(h.standbyResume==nil,"no deep sleep command on unsupported board")
h.powerPolicyReady=true
for _ in 0..<3 {h.handleIMU("0,0,8192,0,0,0,0")}
precondition(h.queued.filter{$0.contains("wandEnterDeepStandby")}.count==1,"one request when protection ends")
print("PASS: table rest cannot stop recording or dismiss open HUD")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-rest-'));
 try {writeFileSync(join(dir,'main.swift'),code);const build=spawnSync('swiftc',[wandSourcePath(new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url)),new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandActionPause.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url).pathname,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(build.status,0,build.stderr);const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr);}finally{rmSync(dir,{recursive:true,force:true});}
});

test('HUD ivy is opt-in, clears live and stays out of older appearance packets', {skip:process.platform!=='darwin'},()=>{
 const code=`import Foundation
let transport = WandControlTransport(agenticPath:"inert")
var packets = [[String:Any]]()
transport.deliver = { packet, path, limit in
    let data = try! JSONSerialization.data(withJSONObject: packet)
    precondition(path == "inert" && data.count <= limit && limit == (packet["command"] as? String == "agentic_mouse_wand_switch" ? 256 : 512))
    packets.append(try! JSONSerialization.jsonObject(with:data) as! [String:Any])
    return true
}
func apply(_ ivy: Bool) {
    transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true,natureTrail:ivy)
}
let original: Set<String> = ["command","version","phase","newColors"]
let aimed = original.union(["aimPercent","keepFollowUpsOpen"])
let movable = aimed.union(["trailIntensity","movable"])
let smooth = movable.union(["smoothHUDSelection"])
let nature = smooth.union(["natureTrail"])
transport.hudApplicationChanged(build:524)
transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true)
transport.persistent("open")
precondition(packets.first?["natureTrail"] as? Bool == false)
apply(true); apply(true)
transport.persistent("appSpecific")
apply(false)
let appearance = packets.filter{$0["phase"] as? String == "appearance"}
precondition(appearance.count == 4 && appearance.compactMap{$0["natureTrail"] as? Bool} == [false,true,true,false])
precondition(appearance.allSatisfy{Set($0.keys) == nature && $0["aimPercent"] as? Int == 125
    && $0["smoothHUDSelection"] as? Bool == true && $0["trailIntensity"] as? Int == 3})
precondition(packets.compactMap{$0["seq"] as? Int} == [1,1])
precondition(packets.filter{$0["seq"] != nil}.allSatisfy{$0["natureTrail"] == nil})
for (build, keys) in [(523,smooth),(522,movable),(519,movable),(518,aimed),(512,aimed),(502,original)] {
    packets.removeAll()
    transport.hudApplicationChanged(build:build)
    apply(true); apply(false)
    transport.persistent("open")
    precondition(packets.count == 3 && packets.prefix(2).allSatisfy{Set($0.keys) == keys})
}
packets.removeAll()
transport.hudApplicationChanged(build:nil)
apply(true)
precondition(packets.isEmpty)
transport.hudApplicationChanged(build:525)
precondition(packets.count == 1 && packets.last?["natureTrail"] as? Bool == true)
transport.suspended = true
apply(false)
precondition(packets.count == 1)
transport.suspended = false
transport.persistent("appSpecific")
precondition(packets.count == 3 && packets[1]["natureTrail"] as? Bool == false)
packets.removeAll()
for build in [525,526] {
    transport.hudApplicationChanged(build:build)
    packets.removeAll()
    for first in [false,true] {
        transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true,nearestOnReach:first)
    }
    if build < 526 {precondition(packets.isEmpty)}
    else {
        precondition(packets.compactMap{$0["nearestHUDSelection"] as? Bool} == [false,true])
        precondition(packets.allSatisfy{$0["aimPercent"] as? Int == 125 && $0["smoothHUDSelection"] as? Bool == true})
    }
}
func closeUp(_ on: Bool) {
    transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true,calmScenes:on,natureTrail:true)
}
transport.hudApplicationChanged(build:547)
closeUp(false)
precondition(!transport.supportsCalmHUDScenes && packets.last?["calmHUDScenes"] == nil)
packets.removeAll()
closeUp(true)
precondition(packets.isEmpty)
transport.hudApplicationChanged(build:548)
precondition(transport.supportsCalmHUDScenes && transport.hudPicturesEnabled)
closeUp(true); closeUp(false); closeUp(false); closeUp(true)
precondition(packets.count == 3 && packets.compactMap{$0["calmHUDScenes"] as? Bool} == [true,false,true])
let common=packets.map { packet in packet.filter{$0.key != "calmHUDScenes"} as NSDictionary }
precondition(common.allSatisfy{$0 == common[0] && $0["natureTrail"] as? Bool == true && $0["aimPercent"] as? Int == 125})
transport.persistent("open")
precondition(packets.last?["calmHUDScenes"] == nil)
transport.hudApplicationChanged(build:547)
precondition(packets.last?["calmHUDScenes"] == nil && packets.last?["natureTrail"] as? Bool == true)
transport.hudApplicationChanged(build:549)
precondition(packets.last?["calmHUDScenes"] as? Bool == true)
func motion(_ on:Bool) {
    transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true,animations:on,calmScenes:true,natureTrail:true)
}
motion(false)
precondition(packets.last?["hudAnimations"] as? Bool == false)
precondition(packets.last?["aimPercent"] as? Int == 125 && packets.last?["natureTrail"] as? Bool == true)
transport.hudApplicationChanged(build:548)
precondition(packets.last?["hudAnimations"] == nil && packets.last?["natureTrail"] as? Bool == false)
precondition(packets.last?["smoothHUDSelection"] as? Bool == false && packets.last?["trailIntensity"] as? Int == 0)
motion(true)
precondition(packets.last?["smoothHUDSelection"] as? Bool == true && packets.last?["trailIntensity"] as? Int == 3)
transport.hudApplicationChanged(build:549)
precondition(packets.last?["hudAnimations"] as? Bool == true && packets.last?["natureTrail"] as? Bool == true)
func home(_ pictures:Bool,_ ivy:Bool,animations:Bool=true) {
    transport.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true,
        animations:animations,backgrounds:pictures,calmScenes:true,natureTrail:ivy)
}
transport.hudApplicationChanged(build:556)
home(true,false)
precondition(!transport.supportsHUDBackgrounds && !transport.hudPicturesEnabled)
precondition(packets.last?["hudBackgrounds"] == nil && packets.last?["natureTrail"] as? Bool == false)
transport.hudApplicationChanged(build:557)
precondition(transport.supportsHUDBackgrounds && transport.hudPicturesEnabled)
precondition(packets.last?["hudBackgrounds"] as? Bool == true)
for motion in [true,false,true] {
    for ivy in [false,true] {
        for pictures in [true,false,true] {
            home(pictures,ivy,animations:motion)
            precondition(transport.hudPicturesEnabled == pictures)
            let item=packets.last!
            precondition(item["natureTrail"] as? Bool == ivy && item["hudBackgrounds"] as? Bool == pictures)
            precondition(item["hudAnimations"] as? Bool == motion && item["calmHUDScenes"] as? Bool == true)
            precondition(item["aimPercent"] as? Int == 125 && item["trailIntensity"] as? Int == 3)
            precondition(try! JSONSerialization.data(withJSONObject:item).count <= 512)
            let count=packets.count
            home(pictures,ivy,animations:motion)
            precondition(packets.count == count)
        }
    }
}
home(true,false)
transport.hudApplicationChanged(build:556)
precondition(packets.last?["hudBackgrounds"] == nil && packets.last?["natureTrail"] as? Bool == false)
transport.hudApplicationChanged(build:557)
precondition(packets.last?["hudBackgrounds"] as? Bool == true && packets.last?["natureTrail"] as? Bool == false)
transport.hudApplicationChanged(build:563)
precondition(packets.last?["hudTransitions"]==nil && !transport.switchApps(steps:2,origin:223))
transport.hudApplicationChanged(build:564)
precondition(packets.last?["hudTransitions"] as? Bool == true)
transport.hudPreferences(aim:125,followUps:false,colours:false,animations:false,transitions:true)
precondition(packets.last?["hudTransitions"] as? Bool == true && packets.last?["hudAnimations"] as? Bool == false)
transport.hudPreferences(aim:125,followUps:false,colours:false,animations:false,transitions:false)
precondition(packets.last?["hudTransitions"] as? Bool == false)
transport.monotonicNow={20}
let previous=packets.count
precondition(transport.switchApps(steps:4,origin:223))
precondition(packets.last?["command"] as? String == "agentic_mouse_wand_switch"
             && packets.last?["steps"] as? Int == 4 && packets.last?["sent"] as? Double == 20
             && packets.last?["origin"] as? Int == 223)
precondition(!transport.switchApps(steps:1,origin:223) && !transport.switchApps(steps:2,origin:-1))
precondition(packets.count==previous+1)
// Consent applies to the physical overlap only, and only to new Mouse builds.
var overlap:Int?=41
transport.physicalGestureRun={overlap}
transport.monotonicNow={820.25}
for build in [558,559,560,558] {
    transport.hudApplicationChanged(build:build)
    for phase in ["appSpecific","navigate","motion","park","activate"] {
        overlap=41
        transport.persistent(phase,x:7.5,y:-0.5)
        let message=packets.last!
        let accepts=build>=559 && ["motion","navigate"].contains(phase)
        precondition(message["phase"] as? String == phase)
        precondition(message["gestureRun"] as? Int == (accepts ? 41 : nil))
        precondition(message["gestureSent"] as? Double == (accepts ? 820.25 : nil))
        overlap=nil
        transport.persistent("motion",x:15,y:-1.5)
        precondition(packets.last!["gestureRun"] == nil && packets.last!["gestureSent"] == nil)
    }
}

// A selection is an echo of a real motion, never a menu heartbeat.
// Stale, out-of-order and duplicate messages may never replay a flash.
var instant = 1000.0
transport.monotonicNow = { instant }
transport.hudApplicationChanged(build:560)
transport.selectionLight = true
for phase in ["navigate","hover"] {
    transport.persistent(phase)
    let id = packets.last!["id"] as! String
    transport.persistent("motion",x:1)
    transport.persistent("motion",x:5)
    precondition(!transport.acceptHighlight(id, sequence:1))
    precondition(!transport.acceptHighlight("stale", sequence:3))
    precondition(transport.acceptHighlight(id, sequence:3))
    precondition(!transport.acceptHighlight(id, sequence:2))
    precondition(!transport.acceptHighlight(id, sequence:3))
    transport.persistent("motion",x:6)
    instant += 0.125
    precondition(!transport.acceptHighlight(id, sequence:4))
    transport.persistent("motion",x:8)
    transport.persistent("park")
    precondition(!transport.acceptHighlight(id, sequence:5))
}
for stop in ["dismiss","choose","activate","park","open","off","suspend","replace","build"] {
    transport.persistent("hover")
    let id = packets.last!["id"] as! String
    transport.persistent("motion", x:22)
    switch stop {
    case "off": transport.selectionLight = false; transport.selectionLight = true
    case "suspend": transport.suspended = true; transport.suspended = false
    case "replace": transport.discardPendingPersistent()
    case "build": transport.hudApplicationChanged(build:559);transport.hudApplicationChanged(build:560)
    default: transport.persistent(stop)
    }
    precondition(!transport.acceptHighlight(id, sequence:2))
}

`;
 const dir=mkdtempSync(join(tmpdir(),'wand-ivy-'));
 try {
   const source=name=>wandSourcePath(new URL('../receiver/Sources/'+name,import.meta.url));
   writeFileSync(join(dir,'main.swift'),code);
   const build=spawnSync('swiftc',[source('WandRunLoop.swift'),source('WandControlTransport.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
   assert.equal(build.status,0,build.stderr);
   const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
   assert.equal(run.status,0,run.stdout+run.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('receiver selection taps have independent identities after navigation and previous taps', {skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/WandControlTransport.swift',import.meta.url),'utf8');
 const start=source.indexOf('    private var persistentID');
 const end=source.indexOf('\n    func speech(',start);
 assert(start>=0&&end>start);
 const code=`import Foundation
final class Transport {
 var suspended=false
 func allowed()->Bool {!suspended}
 let agenticPath="test-only"
 var packets:[[String:Any]]=[]
 func send(_ packet:[String:Any],path:String,limit:Int)->Bool {packets.append(packet);return true}
 ${source.slice(start,end)}
}
let t=Transport()
t.persistent("navigate");t.persistent("motion",x:12);t.persistent("park")
t.persistent("activate");t.persistent("activate")
let ids=t.packets.map{$0["id"] as! String}
precondition(ids[0]==ids[1] && ids[1]==ids[2],"navigation packets must share identity")
precondition(ids[3] != ids[2],"selection after navigation must not be rejected as duplicate")
precondition(ids[4] != ids[3],"a second physical tap must be independently selectable")
precondition(t.packets[3]["seq"] as! Int==1 && t.packets[4]["seq"] as! Int==1)
t.persistent("toggleReview");t.persistent("toggleReview")
let toggles=t.packets.filter{$0["phase"] as? String == "toggleReview"}
precondition(toggles.count==2 && toggles[0]["id"] as! String != toggles[1]["id"] as! String,"every review toggle must have a fresh identity")
precondition(toggles.allSatisfy{$0["seq"] as? Int == 1},"toggle sequences start independently")
let prefs = Transport()
prefs.hudApplicationChanged(build:523)
prefs.hudPreferences(aim:125,followUps:true,colours:false,powder:3,movable:true,smooth:true)
prefs.persistent("open")
prefs.hudPreferences(aim:100,followUps:false,colours:false)
precondition(prefs.packets.compactMap{$0["aimPercent"] as? Int} == [125,100])
precondition(prefs.packets.compactMap{$0["keepFollowUpsOpen"] as? Bool} == [true,false])
precondition(prefs.packets.compactMap{$0["trailIntensity"] as? Int} == [3,0])
precondition(prefs.packets.compactMap{$0["movable"] as? Bool} == [true,false])
precondition(prefs.packets.compactMap{$0["smoothHUDSelection"] as? Bool} == [true,false])
precondition(prefs.packets.allSatisfy{$0["natureTrail"] == nil})
let ui = Transport()
ui.hudColours = true
ui.persistent("appSpecific")
ui.hudColours = false
ui.persistent("open")
precondition(ui.packets.compactMap{$0["phase"] as? String} == ["appearance","appSpecific","appearance","appearance","open"])
precondition(ui.packets.compactMap{$0["newColors"] as? Bool} == [true,false,false])
precondition(ui.packets.compactMap{$0["seq"] as? Int} == [1,1])
ui.suspended=true;ui.hudColours=true;ui.persistent("open")
precondition(ui.packets.count==5)
let free=Transport()
free.persistent("choose")
precondition(!free.acceptAdjustment(free.packets.last!["id"] as! String))
free.persistent("hover")
precondition(free.packets.last!["resumeAdjustment"] == nil,"leave Copy/Paste selected when the option is off")
free.resumesAfterAdjustment=true
free.persistent("choose")
let prior=free.packets.last!["id"] as! String
free.persistent("dismiss");free.persistent("open");free.persistent("choose")
let choice=free.packets.last!["id"] as! String
precondition(!free.acceptAdjustment(prior))
precondition(free.acceptAdjustment(choice) && !free.acceptAdjustment(choice))
free.persistent("hover")
precondition(free.packets.last!["resumeAdjustment"] as? String == choice)
free.persistent("hover")
precondition(free.packets.last!["resumeAdjustment"] == nil)
free.persistent("activate")
let tapped=free.packets.last!["id"] as! String
precondition(free.acceptAdjustment(tapped) && !free.releasedAfterHold)
free.persistent("hover")
precondition(free.packets.last!["resumeAdjustment"] as? String == tapped)
let tip=Transport()
tip.persistent("navigate")
tip.touchHint(true);tip.touchHint(true)
tip.persistent("motion")
tip.touchHint(false);tip.touchHint(false)
tip.persistent("park")
tip.suspended=true;tip.touchHint(true)
precondition(tip.packets.compactMap{$0["phase"] as? String} == ["navigate","touch","motion","touch","park"])
precondition(tip.packets.compactMap{$0["needed"] as? Bool} == [true,false])
precondition(tip.packets.compactMap{$0["seq"] as? Int} == [1,2,3])
precondition(Set(tip.packets[1].keys)==["command","version","phase","needed"])
print("PASS: real receiver generates independent selection identities")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-tap-id-'));
 try {writeFileSync(join(dir,'main.swift'),code);const build=spawnSync('swiftc',[wandSourcePath(new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url)),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(build.status,0,build.stderr);const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr);}finally{rmSync(dir,{recursive:true,force:true});}
});

test('actual UART marker handler ignores echoed source and never hides a failed upload', {skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 const start=source.indexOf('            if line.contains("Error")');
 const end=source.indexOf('            if line.hasPrefix("WAND_DIAG ")',start);
 assert(start>=0&&end>start);
 const handler=source.slice(start,end);
 const code=`import Foundation
import AppKit
func log(_ values:Any...) {}
struct Filter {func reset(){};func resetGapCounts(){}}
struct Context {var isActive=false}
final class Dwell {func follow(_ on:Bool){}}
struct Recording {var isRecording=false}
struct Version {var usesHeldScroll=true}
final class Harness {
 var manualClickExperiment=false;func refreshManualClickExperiment(){}

 func invalidatePointerMotion(){}
 func cancelMouseExitClick(){}
 var loadingBridge=false,loadingRuntime=false,bridgeLoadFailed=false,ready=false,lightMode="",generation=0,rawLastArrival=0.0,rawLastSample=0.0,hudSession=false,hudOpenedAt=0.0
 let commands=["PROGRAM"],modeBridge="bridge",context=Context(),motionFilter=Filter()
 var selectedReviewMode:String?
 var controlVersion=Version()
 var pointerInputPolicy=WandPointerInputPolicy()
 var standbyResume:Bool?
 let dwell=Dwell(),recording=Recording()
 func restoreKnownCalibration(){};func checkPowerPolicy(){};func requestBattery(){}
 func setWandShortcut(_ mode:String){}
 var sent:[String]=[];var loads=0
 func queue(_ value:String){sent.append(value)}
 func loadModeBridge(){loads+=1;loadingBridge=true}
 func bridgeRevision(_ value:String)->String{"revision"}
 func status(){};func syncRecordingLight(){};func resumeHUDNavigation(){}
 func receive(_ value:String){for line in [value]{${handler}}}
}
let h=Harness()
h.receive("if (...) print(\\\"WAND_NEEDS_CONFIG\\\");")
precondition(h.sent.isEmpty)
h.receive("WAND_NEEDS_CONFIG");h.receive(">WAND_NEEDS_CONFIG")
precondition(h.sent == ["PROGRAM"])
h.receive("OUT OF MEMORYUncaught SyntaxError: Got EOF expected '}'")
h.receive("WAND_BRIDGE_READY BOTTOM=D1")
h.receive("WAND_MODE_ROUTING_READY")
precondition(!h.ready && h.bridgeLoadFailed)
let valid=Harness();valid.receive(">WAND_BRIDGE_READY");precondition(valid.sent.count==1)
valid.receive("WAND_MODE_ROUTING_READY");precondition(valid.ready)
precondition(valid.sent.contains("global.wandHostHeldScroll=true;global.wandManualClickExperiment=false;"),"new sessions explicitly keep the optional manual mode off until applied")
print("UART regression passed")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-uart-'));
 try {const file=join(dir,'main.swift'),bin=join(dir,'test');writeFileSync(file,code);
 const build=spawnSync('swiftc',[wandSourcePath(new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url)),wandSourcePath(new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url)),file,'-o',bin],{encoding:'utf8'});assert.equal(build.status,0,build.stderr);
 const run=spawnSync(bin,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
