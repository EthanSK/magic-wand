// Exercise native hold, selection and recenter routing without posting macOS input.
import {fileURLToPath as wandSourcePath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Ethan's smart mouse-button hold: scroll over a real scroll area, native drag over
// a draggable target, and never a drag while the target is unknown. The real
// receiver methods run with an inert, scripted Accessibility answer.
const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
const pointer=readFileSync(new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url),'utf8');
const ready=pointer.includes('enum WandHoldTarget')&&source.includes('    func probeHoldTarget(');

test('mouse-button hold scrolls scroll areas, drags draggable targets and never drags on doubt',{skip:process.platform!=='darwin'||!ready},()=>{
 function method(name){const a=source.indexOf('    func '+name+'(');assert(a>=0,name);let b=source.indexOf('{',a)+1,depth=1;while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}return source.slice(a,b);}
 const edgeStart=source.indexOf('                    let finishingNativePress = ');assert(edgeStart>=0);
 let edgeEnd=source.indexOf('{',edgeStart)+1,edgeDepth=1;
 while(edgeDepth){if(source[edgeEnd]==='{')edgeDepth++;if(source[edgeEnd]==='}')edgeDepth--;edgeEnd++;}
 const nativeEdge=source.slice(edgeStart,edgeEnd);
 const code=`import Foundation
struct WandProbeWindow {
 let owner: Int32
 let frame: CGRect
 let number: Int?
 let aboveDesktopApp: Bool
 static func near(_ point:CGPoint) -> [Self] { [] }
 static func inspect(at:CGPoint,on worker:DispatchQueue,debug:Bool,notifications:Bool,tracks:Bool,_ inspect:@escaping ([Self])->Void){worker.async{inspect([])}}
}
func AXIsProcessTrusted()->Bool {true}
func CGMainDisplayID()->Int {1}
func CGDisplayBounds(_ id:Int)->CGRect {CGRect(x:0,y:0,width:1200,height:800)}
func CGWarpMouseCursorPosition(_ point:CGPoint){}
var logged:[String]=[]
func log(_ v:Any...) {logged.append(v.map{"\\($0)"}.joined(separator:" "))}
enum Tap {case cghidEventTap}
final class CGEvent {var location=CGPoint.zero;init?(source:Int?){ };func post(tap:Tap){}}
final class Rest {var activated=false;func pointerActivated(){activated=true};func pointerStopped(){activated=false}}
final class SwitchAppContext {var switchAppAdjusting=false,isActive=false;var movablePanels:[Int]=[]}
enum NSWindow {
 static var hit=0
 static var lastPoint=CGPoint.zero
 static func windowNumber(at p:CGPoint,belowWindowWithWindowNumber:Int)->Int {
  lastPoint=p
  return hit
 }
}
enum WandResizeCursor {
 static var hit=false
 struct Match { let rawValue:String;let isResize:Bool }
 static func atPress(_ point:CGPoint)->Match {Match(rawValue:hit ? "image":"other",isResize:hit)}
}
final class Harness {
 var nativeClicks=WandNativeClicks(),pointerTravel=0.0,counts:[Int64]=[]
 var hasTouchGatedHUDAim=true
 var holdOptions=WandHoldTargetProbe.Options()
 enum Flag {case movableHUD}
 var debugControlFlags:[Flag:Bool]=[.movableHUD:true]
 ${method('probeWandPanel')}
 var hasNativeDragging=true,hasHeldScrolling=true,allowsSingleHoldResize=true
 var hasPointerDuringHUD=true,hasSustainedScrolling=true,hasHUDRightClick=true,hasNativeTripleClick=true,hasPadFreeDoubleClick=true,hasScreenshotTripleClick=true
 // This legacy-ownership fixture keeps the manual experiment off; its active
 // mode is exercised by the dedicated native mode/tap/hold fixtures.
 var hasContextualMouseHold=false
 var manualClickExperiment=false
 var pointerInputPolicy=WandPointerInputPolicy()
 struct NativeStub {var active=false};var nativeScroll=NativeStub()
 var senseVirtual:WandVirtualPuck?
 func stopManualQuietHold(now:Double){}
 func refreshManualClickExperiment(){}

 var tripleClick=WandTripleClick(),pendingRecenter:Timer?
 var scrollFollowBefore=false,recordingPointerPaused=false
 let context=SwitchAppContext()
 var actionPause=WandActionPause()
 var selectedReviewMode:String?
 var handwriting:Bool?;let screenshot=WandScreenshotGesture();var screenshotRaw=0;func handleScreenshotRaw(_ v:[Int],now:Double,sampleTime:Double?=nil){screenshotRaw+=1}
 let restDetection=Rest()
 let heldScroll=WandHeldScroll(),pointerRouter=WandPointerRouter(),motionFilter=WandMotionFilter(),dwell=WandDwellClick(),recenterGesture=WandRecenterGesture(),flickScroll=WandFlickScroll()
 var heldSafetyTimer:Timer?,heldTargetToken=UUID(),heldScrollAnchor:CGPoint?,deliveryPoint:CGPoint?,flickAnchor:CGPoint?
 var pointerOrigin=WandPointerOrigin();func currentPointerOrigin()->CGPoint{pointerOrigin.origin(system:CGEvent(source:nil)?.location ?? .zero,now:ProcessInfo.processInfo.systemUptime)}
 var controlVersion=WandControlVersion.scrollV2,ready=true,restoring=false,scrollActive=false,hudSession=false,flickScrollEnabled=false,heldScrollDiagnostics=false
 var physicalTapDuration:Double?=nil;func mouseButtonPhysicalTapDuration()->Double?{physicalTapDuration}
 var screenshotActive=false,hudButtonHeld=false,hudButtonMouseX=0.0,hudButtonMouseSampleAt = -100.0
 var commands:[String]=[],scrollPostedX=0,scrollPostedY=0
 var scrollAnchor:CGPoint?,scrollWatchdog:Timer?
 var rawLastArrival=0.0,rawLastSample=0.0,rawWindowStart=0.0,rawReports=0,rawMaxGap=0.0,buttons=0,downs=0,light=false
 var resizeCounts=[String:Int]()
 let holdTargetQueue=DispatchQueue(label:"test.hold-target")
 static var banner=false
 static var scriptedRoles:[String]=[]
 static var debugPage=false,resizeEdge=false
 static var viewerCanvas=false
 static var probeDelay=0.0
 static var probes=0,misses=0
 static var pageReplies:[WandHoldTargetProbe]=[]
 static var simulatedHeader=false, codexTabs=false
 static var pageBudget=0.0
 static func holdTargetProbe(at point:CGPoint,windows:[WandProbeWindow],resize:Bool,contextual:Bool,options:WandHoldTargetProbe.Options,budget:TimeInterval=0.06,headerDeadline:Double?=nil)->WandHoldTargetProbe{
  probes+=1
  if simulatedHeader && headerDeadline != nil {
   precondition(contextual && options.header)
   if probeDelay>0 {Thread.sleep(forTimeInterval:probeDelay)}
   if codexTabs {return WandHoldTargetProbe(options:options,bundleIdentifier:"com.openai.codex",stop:"codex-tabs")}
   return WandHoldTargetProbe(options:options,stop:"header-frame",nativeTitleBar:true)
  }
  if !pageReplies.isEmpty {
   if pageReplies.count==1 {
    pageBudget=budget
    precondition(!resize && !options.wholeTrack)
    if probeDelay>0 {Thread.sleep(forTimeInterval:probeDelay)}
   }
   return pageReplies.removeFirst()
  }
  if misses>0 {misses-=1;return WandHoldTargetProbe(options:options,bundleIdentifier:"test.custom-list",stop:"budget",milliseconds:63)}
  if probeDelay>0 {Thread.sleep(forTimeInterval:probeDelay)}
  return WandHoldTargetProbe(options:options,roles:scriptedRoles,bundleIdentifier:banner ? "com.apple.notificationcenterui":"test.custom-list",stop:"boundary",milliseconds:2,debugBeam:contextual && debugPage,viewerCanvas:viewerCanvas,nativeResizeEdge:contextual && resizeEdge,singleHoldResize:resize)
 }
 var edges:[(Int,CGPoint)]=[],moveOrigins:[CGPoint]=[]
 func transition(to:Int,at:CGPoint,op1Tap:Bool=false){
  if to==1 && buttons==0 {downs+=1}
  if to != buttons {edges.append((to,at));counts.append(nativeClicks.count(down:to==1,at:at))}
  buttons=to
 }
 func queue(_ s:String){commands.append(s)}
 func enterPointerMode(){hudSession=false}
 func resumeHUDNavigation(){}
 var circleLight:Bool {light}
 func updateScrollPulse(at:Double){}
 func setCircleLight(_ b:Bool){light=b}
 func performPointer(_ actions:[WandPointerRouter.Action]){
  for case let .move(dx,dy) in actions {
   if buttons & 1 != 0 {dragMoves+=1}
   _=postPointerMove(dx:dx,dy:dy,from:.zero)
  }
 }
 func scheduleDwell(){}
 func releaseButtons(){buttons=0}
 func manualPointerDuringRecording(){}
 func receiveNativeEdge(_ value:String,at eventTime:Double=ProcessInfo.processInfo.systemUptime){for _ in 0..<1 {${nativeEdge}}}
 func flushPointerCatchup(){}
 var emitted:[String]=[]
 func postPointerMove(dx:Int,dy:Int,from p:CGPoint)->CGPoint{
  emitted.append("\\(dx),\\(dy)");moveOrigins.append(p)
  return heldScroll.fastBannerDrag ? CGPoint(x:p.x+CGFloat(dx),y:p.y+CGFloat(dy)):p
 }
 var recenterSuppressButtons=false,hudEntryPress=false,pointerInHUD=false,hudOpenedAt=0.0
 var reportCount=0,dragMoves=0
 func invalidatePointerMotion(){dwell.reset()}
 func cancelCircleScroll(){}
 func settleRecenteredCursor(at:CGPoint){}
 func closeHUD(reason:String,notifyNative:Bool){hudSession=false}
 func noteClickGate(_ gate:String?){}
 ${method('recenterPointer')}
 ${method('clearMissingHUD')}
 ${method('handleFrame')}
 static var wheelPairs:[(Int32,Int32)]=[]
 func finishNativeScroll(cancelled:Bool){}
 func postNativeScroll(x:Int32,y:Int32,at:CGPoint?){_ = Self.wheelEvents(x:x,y:y,at:at)}
 func postHeldScroll(x:Int32,y:Int32,at:CGPoint?){_ = Self.wheelEvents(x:x,y:y,at:at)}
 func postSustainedScroll(x:Int32,y:Int32,at:CGPoint?){_ = Self.wheelEvents(x:x,y:y,at:at)}
 static func wheelEvents(x:Int32,y:Int32,at:CGPoint?)->[CGEvent]{wheelPairs.append((x,y));return []}
 ${['beginMouseButtonHold','probeHoldTarget','restoreMouseAfterScroll','finishScroll','finishMouseButtonHold','reconcileMouseButtonHold','pickUpWandPanel','handleRaw','consumeEarlyScrollIntent','finishHorizontalStrokeIfNeeded'].map(method).join('\n')}
}
func wait(_ seconds:Double){RunLoop.main.run(until:Date().addingTimeInterval(seconds))}
func press(_ roles:[String],delay:Double=0,resize:Bool=true)->Harness {
 let h=Harness();precondition(h.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
 h.allowsSingleHoldResize=resize
 Harness.scriptedRoles=roles;Harness.probeDelay=delay
 _=h.recenterGesture.edge(down:true,now:ProcessInfo.processInfo.systemUptime)
 h.beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
 if h.heldScroll.resolving {h.probeHoldTarget(at:.zero,token:h.heldTargetToken)}
 _=h.pointerRouter.mouseButton(down:true)
 return h
}

// Title bars need positive native geometry; custom lists remain unknown.
let titleWindow=CGRect(x:100,y:100,width:800,height:600),closeButton=CGRect(x:112,y:110,width:14,height:14)
precondition(WandTitleBarHit.contains(CGPoint(x:500,y:115),window:titleWindow,closeButton:closeButton))
precondition(!WandTitleBarHit.contains(CGPoint(x:500,y:300),window:titleWindow,closeButton:closeButton))
precondition(!WandTitleBarHit.contains(CGPoint(x:500,y:115),window:titleWindow,closeButton:CGRect(x:112,y:210,width:14,height:14)))
precondition(WandHoldTargetProbe(roles:["AXWindow"],stop:"boundary",nativeTitleBar:true).target == .drag)
// Native and web media tracks. The handle is at the centre. Both
// extremes on either axis are real drag targets, adjacent text is not.
func testTrack(_ p:CGPoint,_ role:String="AXSlider",_ enabled:Bool=true,_ limit:Int=36,_ budget:Bool=true)->String? {
    let track=CGRect(x:8,y:40,width:200,height:14)
    let bar=CGRect(x:220,y:12,width:15,height:203)
    let window=CGRect(x:0,y:0,width:260,height:240)
    let frames=[window,window,window,window,track,bar]
    let roles=["AXWindow","AXScrollArea","AXWebArea","AXGroup",role,"AXScrollBar"]
    return WandHoldTargetProbe.track(at:p,root:0,limit:limit,frame:{frames[$0]},role:{roles[$0]},
        enabled:{_ in enabled},children:{i,_ in i<3 ? [i+1] : (i==3 ? [4,5]:[])},withinBudget:{budget})
}
for point in [CGPoint(x:9,y:47),CGPoint(x:207,y:47)] {
    precondition(testTrack(point)=="AXSlider")
    precondition(testTrack(point,"AXSlider",false)==nil && testTrack(point,"AXProgressIndicator")==nil)
    precondition(testTrack(point,"AXSlider",true,3)==nil && testTrack(point,"AXSlider",true,36,false)==nil)
}
for y in [13.0,214.0] {precondition(testTrack(CGPoint(x:230,y:y))=="AXScrollBar")}
precondition(testTrack(CGPoint(x:10,y:55))==nil)
precondition(!WandHoldTargetProbe.Options().checksTracks && WandHoldTargetProbe.Options(wholeTrack:true).checksTracks)
precondition(!WandHoldTargetProbe.Options(controls:false,wholeTrack:true).checksTracks)
let noExtras=WandHoldTargetProbe.Options(header:false,controls:false,notifications:false,beam:false)
precondition(WandHoldTargetProbe(options:noExtras,roles:["AXWindow"],stop:"boundary",nativeTitleBar:true).target == .unknown)
precondition(WandHoldTargetProbe(stop:"web-hit",debugBeam:true).target == .noScroll)
precondition(WandHoldTargetProbe(stop:"web-hit",debugBeam:false).target == .unknown)
precondition(WandHoldTargetProbe(options:noExtras,stop:"web-hit",debugBeam:true).target == .unknown)
precondition(WandHoldTargetProbe(options:noExtras,roles:["AXButton","AXWebArea"],stop:"boundary",debugBeam:true).target == .scroll)
for role in ["AXSlider","AXValueIndicator","AXScrollBar","AXNotificationCenterBanner"] {
 precondition(WandHoldTargetProbe(roles:[role]).target == .drag)
 precondition(WandHoldTargetProbe(options:noExtras,roles:[role]).target == .unknown)
}
precondition(WandHoldTargetProbe(options:noExtras,roles:["AXSlider","AXScrollArea"]).target == .scroll)
precondition(WandHoldTargetProbe(options:noExtras,roles:["AXSplitter"]).target == .drag)
precondition(WandHoldTargetProbe(options:noExtras,roles:["AXWindow"],nativeResizeEdge:true).target == .drag)
// Touch-to-aim OFF also restores Switch App's HIGH mouse-count stream.
for gated in [true,false] {
 let chooser=Harness();chooser.hudSession=true;chooser.hudButtonHeld=true;chooser.pointerInputPolicy.requiresTouch=true
 chooser.hasTouchGatedHUDAim=gated
 precondition(chooser.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
 for _ in 0..<100 {chooser.handleRaw("10000,2680,0,4")}
 precondition(gated ? chooser.hudButtonMouseX==0 : chooser.hudButtonMouseX != 0,"chooser counts obey the HUD touch flag, not pointer touch ownership")
}
// Classification: only a positive answer can drag.
precondition(WandHoldTarget.classify(roles:["AXStaticText","AXGroup","AXScrollArea"]) == .scroll)
precondition(WandHoldTarget.classify(roles:["AXGroup","AXWebArea"]) == .scroll,"web documents scroll")
precondition(WandHoldTarget.classify(roles:["AXValueIndicator","AXScrollBar","AXScrollArea"]) == .drag,"a scroll bar thumb drags")
precondition(WandHoldTarget.classify(roles:["AXSlider"]) == .drag && WandHoldTarget.classify(roles:["AXSplitter"]) == .drag)
for point in [CGPoint(x:100,y:300),CGPoint(x:899,y:400),CGPoint(x:450,y:101),CGPoint(x:450,y:700),CGPoint(x:902,y:701)] {
 precondition(WandResizeEdge.contains(point,window:titleWindow))
}
for point in [CGPoint(x:104,y:302),CGPoint(x:907,y:300),CGPoint(x:100,y:800),CGPoint(x:CGFloat.nan,y:300)] {
 precondition(!WandResizeEdge.contains(point,window:titleWindow))
}
let front=WandResizeEdge.Window(owner:7,frame:titleWindow)
let behind=WandResizeEdge.Window(owner:8,frame:CGRect(x:0,y:0,width:1400,height:900))
for p in [CGPoint(x:99,y:302),CGPoint(x:898,y:600),CGPoint(x:899,y:702),CGPoint(x:450,y:100),CGPoint(x:401,y:699)] {
 precondition(WandResizeEdge.frontEdge(p,windows:[front,behind])?.owner==7)
 precondition(WandResizeEdge.frontEdge(p,windows:[behind,front])==nil)
}
precondition(WandResizeEdge.frontEdge(CGPoint(x:106,y:250),windows:[front,behind])==nil)
precondition(WandResizeEdge.matches(titleWindow,frame:titleWindow.offsetBy(dx:0.5,dy:0)))
precondition(!WandResizeEdge.matches(titleWindow,frame:behind.frame))
precondition(!WandResizeEdge.contains(.zero,window:.zero))
precondition(WandHoldTargetProbe(roles:["AXWindow"],stop:"boundary",nativeResizeEdge:true).target == .drag)
precondition(WandHoldTarget.classify(roles:["AXSplitGroup","AXWebArea"]) == .scroll)
precondition(WandHoldTarget.classify(roles:["AXGroup","AXScrollArea","AXHandle"]) == .scroll)
// List-like containers, a bare window/app hit and layout-only chains stay unknown.
for roles in [["AXList","AXWindow"],["AXDockItem","AXList","AXApplication"],["AXStaticText","AXCell","AXRow","AXWindow"],["AXWindow"],["AXApplication"],["AXGroup","AXWindow"],["AXGroup","AXSplitGroup","AXWindow"]] {
 precondition(WandHoldTarget.classify(roles:roles) == .unknown,"an ancestor window alone does not prove there is no scroll: \\(roles)")
}
// Ethan, 2026-12-11: "Unless there's no scroll at all ... default naturally to
// the click and drag." A concrete element reaching the window without any
// scroll area, web document or list is that positive no-scroll evidence.
for roles in [["AXStaticText","AXGroup","AXWindow"],["AXTextField","AXGroup","AXWindow"],["AXToolbar","AXWindow"],["AXMenuBarItem","AXMenuBar"],["AXTextArea","AXSheet"]] {
 precondition(WandHoldTarget.classify(roles:roles) == .noScroll,"a concrete target with no scroll surface: \\(roles)")
}
precondition(WandHoldTarget.classify(roles:["AXTextField","AXGroup","AXWebArea","AXWindow"]) == .scroll,"a web document still scrolls")
precondition(WandHoldTarget.classify(roles:["AXTextArea","AXScrollArea","AXWindow"]) == .scroll,"a scrolling text view still scrolls")
precondition(WandHoldTarget.classify(roles:[]) == .unknown,"a failed hit test proves nothing")
precondition(WandHoldTarget.classify(roles:["AXTextField","AXGroup"]) == .unknown,"a broken chain proves nothing")
// A chain must have actually stopped at its boundary to prove "no scroll".
precondition(WandHoldTargetProbe(roles:["AXTextField","AXWindow"],stop:"boundary").target == .noScroll)
for stop in ["budget","role-error","parent-error","depth","hit-error","unavailable"] {
 precondition(WandHoldTargetProbe(roles:["AXTextField","AXWindow"],stop:stop).target == .unknown,"a failed or timed-out probe is never no-scroll: \\(stop)")
}
// Only the touch wand's contextual hold drags a no-scroll target.
precondition(WandHoldTarget.drag.startsNativeDrag(contextual:false) && WandHoldTarget.drag.startsNativeDrag(contextual:true))
precondition(WandHoldTarget.noScroll.startsNativeDrag(contextual:true) && !WandHoldTarget.noScroll.startsNativeDrag(contextual:false))
precondition(!WandHoldTarget.scroll.startsNativeDrag(contextual:true) && !WandHoldTarget.unknown.startsNativeDrag(contextual:true))

precondition(WandHoldTarget.classify(roles:["AXStaticText","AXGroup","AXNotificationCenterAlert","AXScrollArea"]) == .drag,"a notification is a native drag target")

// These exact subroles came from a live Notification Center banner probe.
for role in ["AXNotificationCenterBanner","AXNotificationCenterAlertStack","AXNotificationCenterAlert"] {
 precondition(WandHoldTarget.notificationRole(bundleIdentifier:"com.apple.notificationcenterui",role:"AXGroup",subrole:role)==role)
 precondition(WandHoldTarget.classify(roles:["AXStaticText",role,"AXScrollArea"]) == .drag)
 precondition(WandHoldTarget.notificationRole(bundleIdentifier:"test.editor",role:"AXGroup",subrole:role)==nil)
}
precondition(WandHoldTarget.notificationRole(bundleIdentifier:"com.apple.notificationcenterui",role:"AXGroup",subrole:"AXHostingView")==nil,"a widget is not a notification")

// Screenshot mode owns the mouse button before any ordinary hold (native-screenshot
// test). A screenshot context alone never turns an ordinary hold into a press.
let shot=Harness();shot.screenshotActive=true
precondition(shot.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
shot.beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
precondition(shot.buttons==0 && !shot.heldScroll.dragging && shot.heldScroll.resolving,"an ordinary hold keeps its target probe")
shot.finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
let owned=Harness();precondition(owned.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
owned.heldScroll.begin(now:ProcessInfo.processInfo.systemUptime);_=owned.screenshot.requestShortcut(now:ProcessInfo.processInfo.systemUptime)
owned.handleRaw("10000,0,0,0")
precondition(owned.screenshotRaw==1 && owned.heldScroll.active,"screenshot ownership precedes the raw button-up reconciliation")

// Over a scroll area: scrolls, never presses the mouse button.
let scroll=press(["AXStaticText","AXScrollArea"]);wait(0.05)
precondition(scroll.heldScroll.scrollable && !scroll.heldScroll.resolving,"the answer arrives before the hold decision")
wait(0.22);Harness.wheelPairs=[]
for _ in 0..<30 {scroll.handleRaw("10000,0,2680,1")}
precondition(!Harness.wheelPairs.isEmpty && scroll.downs==0,"a scroll area scrolls and never drags")
scroll.handleRaw("10000,0,2680,0");precondition(!scroll.heldScroll.active && scroll.buttons==0)

// One press with no prior tap must use the ordinary native mouse sequence.
for role in ["AXGrowArea","AXHandle","AXSplitter"] {
 let edge=press(["AXGroup",role,"AXWebArea"]);wait(0.26);Harness.wheelPairs=[]
 edge.handleRaw("10000,0,2680,1");edge.handleRaw("10000,0,2680,1")
 precondition(edge.downs==1 && edge.buttons==1 && edge.heldScroll.dragging && Harness.wheelPairs.isEmpty)
 edge.handleRaw("10000,0,2680,0");precondition(edge.buttons==0 && !edge.heldScroll.active)
}
for role in WandHoldTarget.resizeRoles {
 let off=press(["AXGroup",role,"AXWindow"],resize:false);wait(0.26)
 off.handleRaw("10000,0,2680,1")
 precondition(off.downs==0 && !off.heldScroll.dragging && off.heldScroll.scrollable)
 off.handleRaw("10000,0,2680,0");precondition(off.buttons==0)
}
precondition(WandHoldTargetProbe(roles:["AXWindow"],stop:"boundary",nativeResizeEdge:true,singleHoldResize:false).target == .unknown)
precondition(WandHoldTargetProbe(roles:["AXWindow"],stop:"boundary",nativeTitleBar:true,singleHoldResize:false).target == .drag)
precondition(WandHoldTarget.classify(roles:["AXScrollArea","AXSplitter"],singleHoldResize:false) == .scroll)
precondition(WandHoldTarget.classify(roles:["AXSlider","AXScrollArea"],singleHoldResize:false) == .drag)
func bannerMove(_ reverse: Bool, _ real: Bool=true, _ role:String="AXNotificationCenterBanner",version:Int=0)->[String] {
 Harness.banner=real
 let h=touchWand(["AXGroup",role])
 Harness.wheelPairs=[]
 h.holdOptions.swipeBanners=reverse
 h.heldScroll.notificationVersion=version
 let anchor=CGPoint(x:510,y:247)
 h.deliveryPoint=anchor
 h.receiveNativeEdge("1");wait(0.27)
 h.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
 h.deliveryPoint=CGPoint(x:454,y:254)
 for _ in 0..<12 {h.handleRaw("10000,2080,2680,1")}
 let confirmed=reverse && real && role=="AXNotificationCenterBanner"
 if confirmed && (3...5).contains(version) {precondition(h.downs==0)}
 let values=h.emitted
 h.receiveNativeEdge("0")
 if confirmed && (version==0 || version==6) {
  precondition(h.moveOrigins.first==anchor && h.edges.map{$0.0}==[1,0])
  precondition(h.edges.first?.1==anchor && h.edges.last?.1==h.deliveryPoint)
  precondition(h.deliveryPoint?.y==anchor.y && Harness.wheelPairs.isEmpty)
 }
 precondition(!h.heldScroll.bannerSwipe && !h.heldScroll.fastBannerDrag)
 Harness.banner=false
 return values
}
let regular=bannerMove(false)
precondition(!regular.isEmpty && regular==bannerMove(true,false) && regular==bannerMove(true,true,"AXSlider"))
let travel=regular.map { -Int32($0.split(separator:",")[0])! }.filter{$0 != 0}
let swiped=bannerMove(true,version:3)
precondition(swiped.isEmpty && !travel.isEmpty && Harness.wheelPairs.map{$0.0}==travel && Harness.wheelPairs.allSatisfy{$0.1==0},"swipe only, no pointer movement or vertical output")
precondition(bannerMove(true,version:4).isEmpty)
let original=travel.reduce(0,+),shorter=Harness.wheelPairs.map{$0.0}
precondition(abs(original)>4 && shorter.reduce(0,+)==3*original-(original>0 ? 8:-8))
precondition(bannerMove(true,version:5).isEmpty)
precondition(shorter.count==travel.count && Harness.wheelPairs.map{$0.0}==shorter.map{ -$0 } && Harness.wheelPairs.allSatisfy{$0.1==0},"flip V4 once, identical strength and count, no pointer movement")
for version in [0,6] {
 let moved=bannerMove(true,version:version)
 precondition(moved==shorter.map{"\\(-$0),0"},"one native drag, V5 gain, no inversion")
}
// Native down cannot leak a click on a still/vertical hold, or collect
// motion when the pad is released. Cancellation lifts an active drag once.
for kind in ["still","vertical","off-pad","cancel","tap"] {
 Harness.banner=true
 let b=touchWand(["AXGroup","AXNotificationCenterBanner"])
 b.holdOptions.swipeBanners=true
 Harness.wheelPairs=[]
 b.receiveNativeEdge("1")
 wait(kind=="tap" ? 0.04:0.27)
 if kind != "off-pad" {b.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)}
 for _ in 0..<4 {
  b.handleRaw(kind=="still" ? "10000,0,0,1":kind=="vertical" ? "10000,0,2680,1":"10000,2080,0,1")
 }
 if kind=="cancel" {
  precondition(b.buttons==1)
  b.reconcileMouseButtonHold(down:false,now:ProcessInfo.processInfo.systemUptime,reason:"cancel",released:false)
 }
 b.receiveNativeEdge("0")
 precondition(b.buttons==0 && !b.heldScroll.active && Harness.wheelPairs.isEmpty)
 precondition(b.edges.map{$0.0} == (kind=="cancel" || kind=="tap" ? [1,0]:[]),kind)
 precondition(b.emitted.isEmpty == (kind != "cancel"),kind)
 Harness.banner=false
}
// Single press-and-hold on a notification uses the very same native drag lane.
let notification=press(["AXStaticText","AXNotificationCenterBanner","AXScrollArea"]);wait(0.27)
notification.handleRaw("10000,0,2680,1")
precondition(notification.downs==1 && notification.heldScroll.dragging,"one hold drags a banner without a preparatory tap")
notification.handleRaw("10000,0,2680,0");precondition(notification.buttons==0)

// Over a draggable target: a native drag after the existing 220 ms decision.
let drag=press(["AXSlider","AXGroup","AXWindow"]);wait(0.05)
precondition(!drag.heldScroll.scrollable,"a positively identified slider is a drag target")
drag.handleRaw("10000,0,2680,1")
precondition(drag.downs==0,"a short tap can never become a drag")
wait(0.2);drag.handleRaw("10000,0,2680,1")
precondition(drag.downs==1 && drag.buttons==1 && drag.heldScroll.dragging,"one native button-down once the hold qualifies")
Harness.wheelPairs=[];drag.handleRaw("10000,0,2680,1");precondition(Harness.wheelPairs.isEmpty,"a drag never scrolls")
drag.handleRaw("10000,0,2680,0");precondition(drag.buttons==0 && !drag.heldScroll.active,"release always lifts the button")

// Custom app content under a window: scroll, never silently select/drag text.
let custom=press(["AXList","AXWindow"]);wait(0.27)
Harness.wheelPairs=[]
for _ in 0..<30 {custom.handleRaw("10000,0,2680,1")}
precondition(custom.heldScroll.scrollable && custom.downs==0 && !Harness.wheelPairs.isEmpty,"a custom list scrolls without AXScrollArea")
precondition(logged.contains{$0.contains("app=test.custom-list") && $0.contains("roles=AXList>AXWindow") && $0.contains("stop=boundary") && $0.contains("applied")},"one bounded role/app result explains the decision")
custom.handleRaw("10000,0,2680,0")

// Older profiles keep scrolling where there is no scroll surface.
let legacyPlain=press(["AXTextField","AXGroup","AXWindow"]);wait(0.27)
Harness.wheelPairs=[]
for _ in 0..<30 {legacyPlain.handleRaw("10000,0,2680,1")}
precondition(legacyPlain.heldScroll.scrollable && legacyPlain.downs==0 && !Harness.wheelPairs.isEmpty,"a non-contextual hold never drags a no-scroll target")
legacyPlain.handleRaw("10000,0,2680,0")

// Unknown answer: keeps scrolling, never selects text.
let unknown=press([]);wait(0.27)
for _ in 0..<30 {unknown.handleRaw("10000,0,2680,1")}
precondition(unknown.downs==0 && unknown.heldScroll.scrollable,"an unknown target scrolls")
unknown.handleRaw("10000,0,2680,0")

// Slow answer: the hold settles on scrolling at the decision and the late
// drag answer can never flip it mid-gesture.
let slow=press(["AXSlider","AXWindow"],delay:0.35);wait(0.25)
for _ in 0..<10 {slow.handleRaw("10000,0,2680,1")}
precondition(slow.heldScroll.scrollable && !slow.heldScroll.resolving && slow.downs==0,"unresolved at the decision: scroll")
wait(0.2);slow.handleRaw("10000,0,2680,1")
precondition(slow.heldScroll.scrollable && slow.downs==0,"a late drag answer is ignored")
precondition(logged.contains{ $0.contains("late") },"the late answer is recorded, not applied")
slow.handleRaw("10000,0,2680,0")

// Answer after release: the gesture token drops it.
let gone=press(["AXSlider","AXWindow"],delay:0.1)
gone.finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime);_=gone.pointerRouter.mouseButton(down:false)
wait(0.2)
precondition(!gone.heldScroll.active && gone.downs==0 && gone.buttons==0,"a reply for a finished hold never acts")
precondition(logged.contains{$0.contains("discarded") && $0.contains("roles=AXSlider>AXWindow")},"a cancelled reply remains attributable without changing the gesture")
let bounded=WandHoldTargetProbe(roles:Array(repeating:String(repeating:"A",count:100),count:100),bundleIdentifier:String(repeating:"B",count:500))
precondition(bounded.diagnostic.count<1800,"probe logs are bounded even for unexpected AX input")

// Explicit tap-then-hold: always a native drag, with no probe at all.
let explicit=Harness();precondition(explicit.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
let t=ProcessInfo.processInfo.systemUptime
_=explicit.recenterGesture.edge(down:true,now:t-1);_=explicit.recenterGesture.edge(down:false,now:t-0.95)
_=explicit.recenterGesture.edge(down:true,now:t-0.85)
let before=Harness.probes
explicit.beginMouseButtonHold(now:t-0.85)
precondition(!explicit.heldScroll.resolving && !explicit.heldScroll.scrollable && Harness.probes==before,"no probe for the explicit drag")
explicit.handleRaw("10000,0,2680,1");precondition(explicit.downs==1,"explicit drag still presses")
explicit.handleRaw("10000,0,2680,0");precondition(explicit.buttons==0)
// Ethan's normal mouse trial bypasses target guessing and starts native down
// immediately. The real raw/release boundaries preserve movement and release.
let normal=Harness();normal.pointerInputPolicy.hasNativeMouseDrag=true
precondition(normal.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
normal.beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
_=normal.pointerRouter.mouseButton(down:true)
precondition(normal.buttons==1 && normal.downs==1 && !normal.heldScroll.resolving && !normal.heldScroll.scrollable,"native down is immediate and has no target lookup")
let wheelsBefore=Harness.wheelPairs.count
normal.handleRaw("10000,0,4000,1")
precondition(normal.reportCount>0 && Harness.wheelPairs.count==wheelsBefore,"held raw movement reaches the normal pointer path, never wheel output")
normal.hudSession=true // A HUD opening mid-hold must not change who owns its release.
normal.finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
_=normal.pointerRouter.mouseButton(down:false)
precondition(normal.buttons==0 && normal.downs==1 && !normal.heldScroll.active,"release posts up without a second click")
let unavailable=Harness();unavailable.pointerInputPolicy.hasNativeMouseDrag=true
unavailable.ready=false;unavailable.receiveNativeEdge("1")
precondition(unavailable.downs==0 && !unavailable.heldScroll.active,"a starting receiver cannot press")
unavailable.ready=true;unavailable.restoring=true;unavailable.receiveNativeEdge("1")
precondition(unavailable.downs==0 && !unavailable.heldScroll.active,"a stopping receiver cannot press")
unavailable.restoring=false;unavailable.receiveNativeEdge("1")
precondition(unavailable.downs==1 && unavailable.buttons==1,"actual UART down starts the native press")
unavailable.restoring=true;unavailable.receiveNativeEdge("0")
precondition(unavailable.buttons==0 && !unavailable.heldScroll.active,"release remains available while stopping")
// A short first tap selects the second hold's old scrolling owner without
// delaying the first native down or sending a native down for the scroll.
for version in [WandControlVersion.pointerV1,.scrollV2,.sustainedV3] {
 let chord=Harness();chord.pointerInputPolicy.hasNativeMouseDrag=true;chord.pointerInputPolicy.requiresTouch=true
 chord.controlVersion=version
 precondition(chord.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
 let start=ProcessInfo.processInfo.systemUptime
 chord.receiveNativeEdge("1",at:start);chord.receiveNativeEdge("0",at:start+0.05)
 precondition(chord.downs==1 && chord.buttons==0,"first tap stays an immediate native click")
 chord.receiveNativeEdge("1",at:start+0.15)
 precondition(chord.heldScroll.hasExplicitMouseScroll && !chord.heldScroll.hasNativeMouseDrag && chord.heldScroll.scrollable && !chord.heldScroll.resolving && chord.downs==1,"the second press explicitly scrolls without a native drag or target probe")
 Harness.wheelPairs=[]
 for _ in 0..<10 {chord.handleRaw("10000,0,2680,1")}
 precondition(Harness.wheelPairs.isEmpty,"a short second press emits no vertical scroll")
 wait(0.23)
 for _ in 0..<30 {chord.handleRaw("10000,0,2680,1")}
 wait(0.04)
 precondition(!Harness.wheelPairs.isEmpty && chord.downs==1 && chord.buttons==0,"the old vertical scroll engine acts without dragging")
 chord.hudSession=true
 chord.receiveNativeEdge("0",at:start+0.6)
 precondition(!chord.heldScroll.active && chord.downs==1 && chord.buttons==0,"opening a HUD does not change second-hold release ownership or add a click")
}
let quick=Harness();quick.pointerInputPolicy.hasNativeMouseDrag=true;quick.pointerInputPolicy.requiresTouch=true
let qt=ProcessInfo.processInfo.systemUptime
quick.receiveNativeEdge("1",at:qt);quick.receiveNativeEdge("0",at:qt+0.04)
quick.receiveNativeEdge("1",at:qt+0.12);quick.receiveNativeEdge("0",at:qt+0.16)
precondition(quick.downs==2 && quick.buttons==0 && !quick.heldScroll.active,"a short second tap stays a click, never recenter or scroll")
let late=Harness();late.pointerInputPolicy.hasNativeMouseDrag=true
late.receiveNativeEdge("1",at:qt);late.receiveNativeEdge("0",at:qt+0.04)
late.receiveNativeEdge("1",at:qt+0.5)
precondition(late.heldScroll.hasNativeMouseDrag && late.downs==2,"a later ordinary hold remains normal dragging")
late.reconcileMouseButtonHold(down:false,now:ProcessInfo.processInfo.systemUptime,reason:"test lost telemetry",released:false)
precondition(late.buttons==0 && !late.recenterGesture.isSecondPress,"cancellation clears the pending second-press choice")
// Current touch setup restores the earlier target probe on the first press.
// Ethan, 2026-12-11: "single click and hold to do scroll. Unless there's no
// scroll at all, in which case it will just default naturally to the click and drag."
func touchWand(_ roles:[String],delay:Double=0)->Harness {
 let h=Harness();h.hasContextualMouseHold=true;h.pointerInputPolicy.hasNativeMouseDrag=true;h.pointerInputPolicy.requiresTouch=true
 h.controlVersion = .sustainedV3;Harness.scriptedRoles=roles;Harness.probeDelay=delay
 precondition(h.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
 return h
}
// A failed first hit in a busy scroll area can rob a short hold of
// early scroll. Only accept a positive hit for the very same app and PID.
do {
 let app="test.music"
 func hit(_ roles:[String],_ stop:String="boundary",pid:Int32?=41,
          bundle:String="test.music",ms:Int=3)->WandHoldTargetProbe {
  WandHoldTargetProbe(roles:roles,recipient:pid,bundleIdentifier:bundle,stop:stop,
    error:stop=="boundary" ? 0:-25204,milliseconds:ms)
 }
 let page=hit(["AXStaticText","AXScrollArea"])
 for reason in ["hit-error","role-error","parent-error"] {
  let miss=hit([],reason,ms:41)
  precondition(miss.retryPageHit && miss.confirmsPage(on:page))
  precondition(miss.confirmsPage(on:hit(["AXGroup","AXWebArea"])))
  for other in [hit(["AXScrollArea"],pid:42),hit(["AXScrollArea"],bundle:"test.other"),
                hit(["AXScrollArea"],pid:nil),hit(["AXScrollArea"],"budget"),
                hit(["AXSlider","AXScrollArea"]),hit(["AXWindow"]),hit(["AXList"]),hit([],reason)] {
   precondition(!miss.confirmsPage(on:other))
  }
  precondition(!hit([],reason,pid:nil).retryPageHit && !hit([],reason,ms:58).retryPageHit)
  precondition(!hit([],reason,bundle:"com.apple.notificationcenterui").retryPageHit)
 }
 for (delay,cancel,expected) in [(0.0,false,true),(0.08,false,false),(0.02,true,false)] {
  Harness.pageReplies=[hit([],"hit-error",bundle:app,ms:40),page]
  Harness.pageBudget=0
  let h=touchWand([],delay:delay)
  h.holdOptions.beam=false
  h.holdOptions.wholeTrack=true
  let n=Harness.probes
  h.receiveNativeEdge("1")
  if cancel {h.receiveNativeEdge("0")}
  wait(delay+0.055)
  precondition(Harness.probes==n+2 && Harness.pageBudget>0 && Harness.pageBudget<=0.06)
  precondition(h.heldScroll.sustained.hasConfirmedPage==expected)
  if !cancel {
   precondition(h.heldScroll.scrollable && !h.heldScroll.dragging && h.downs==0)
   h.receiveNativeEdge("0")
  }
  precondition(!h.heldScroll.active && h.buttons==0)
 }
}
// Compare cursor only and Accessibility without gating either result.
do {
 var counts=[String:Int]()
 for kind in ["unavailable","moved","identity","image","other"] {
  let study=WandResizeObservation()
  study.cursor=kind;study.cursorTime=200;study.cursorCost=18
  precondition(study.count(in:&counts)==nil)
  study.applied=kind=="identity" || kind=="image"
  study.target=kind=="identity" || kind=="other" ? "resize":"scroll"
  study.targetTime=53000;study.targetApplied=kind != "moved"
  precondition(study.count(in:&counts) != nil && study.count(in:&counts)==nil)
 }
 precondition(counts["decision.cursor.totalUs"]==400 && counts["decision.target.totalUs"]==106000)
 precondition(counts["decision.neither.count"]==1 && counts["resize.both"]==1 && counts["resize.arrowOnly"]==1 && counts["resize.accessibilityOnly"]==1)
 precondition(counts["read.image.maxUs"]==18 && counts["cursor.unavailable.totalUs"]==200 && counts["read.moved.count"]==1)
}
// An actual resize hit wins over a document, even on a horizontal
// stroke which would normally start Back/Forward. — GPT-6.3 Astra
for role in ["AXWebArea","AXScrollArea"] {
 for cursorOnly in [false,true] {
 Harness.resizeEdge = !cursorOnly
 WandResizeCursor.hit=cursorOnly
 let h=touchWand(["AXGroup",role])
 h.receiveNativeEdge("1");wait(0.25);Harness.wheelPairs=[]
 for _ in 0..<32 {h.handleRaw("10000,6700,0,1")}
 wait(0.04)
 precondition(h.heldScroll.dragging && Harness.wheelPairs.isEmpty && h.downs==1)
 precondition(h.resizeCounts["attempted"]==1)
 precondition(h.resizeCounts[cursorOnly ? "resize.arrowOnly":"resize.accessibilityOnly"]==1)
 precondition(h.resizeCounts[cursorOnly ? "decision.cursor.count":"decision.target.count"]==1)
 h.receiveNativeEdge("0")
 precondition(h.buttons==0 && !h.heldScroll.active)
 Harness.resizeEdge=false
 WandResizeCursor.hit=false
 }
}
do {
 let h=touchWand(["AXWebArea"])
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 precondition(h.heldScroll.setTarget(scrollable:true,now:0.005,confirmedPage:true))
 precondition(h.heldScroll.setTarget(scrollable:false,now:0.01,resizeCursor:true))
 precondition(!h.heldScroll.setTarget(scrollable:true,now:0.015,confirmedPage:true))
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.061,resizeCursor:true))
 h.heldScroll.reset()
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 precondition(h.heldScroll.setTarget(scrollable:true,now:0.005,confirmedPage:true))
 precondition(h.heldScroll.setTarget(scrollable:false,now:0.075,resizeCursor:true))
 precondition(!h.heldScroll.scrollable)
 h.heldScroll.reset()
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.225,resizeCursor:true))
 h.heldScroll.reset()
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.02,resizeCursor:true))
}
// Codex may report the full-window empty overlay, not the tab under it.
// The tiny semantic group and the drawn tabs are siblings in the banner.
do {
 typealias Part=WandHeaderProbe.Part<Int>
 let window=CGRect(x:-1200,y:-80,width:1200,height:800)
 let bar=CGRect(x:-1200,y:-80,width:1200,height:56)
 let tab=CGRect(x:-480,y:-70,width:90,height:34)
 let icon=CGRect(x:-390,y:-70,width:32,height:34)
 var nodes:[Part]=[
  Part(role:"AXWindow",subrole:"AXStandardWindow",frame:window,shellTab:false,children:[1]),
  Part(role:"AXWebArea",subrole:"",frame:window,shellTab:false,children:[2,3,7]),
  Part(role:"AXGroup",subrole:"AXEmptyGroup",frame:window,shellTab:false,children:[]),
  Part(role:"AXGroup",subrole:"AXLandmarkBanner",frame:bar,shellTab:false,children:[4,6]),
  Part(role:"AXTabGroup",subrole:"",frame:CGRect(x:-481,y:-54,width:2,height:2),shellTab:false,children:[5]),
  Part(role:"AXRadioButton",subrole:"AXTabButton",frame:tab,shellTab:false,children:[]),
  Part(role:"AXGroup",subrole:"",frame:icon,shellTab:true,children:[]),
  Part(role:"AXGroup",subrole:"AXLandmarkMain",frame:window,shellTab:false,children:[8]),
  Part(role:"AXRadioButton",subrole:"AXTabButton",frame:bar,shellTab:false,children:[])
 ]
 func lookup(_ x:CGFloat,skip:Int = -1)->WandHeaderProbe.Match {
  WandHeaderProbe.codexHeader(at:CGPoint(x:x,y:-55),window:0) { $0==skip ? nil:nodes[$0] }
 }
 precondition(lookup(-405) == .tabs && lookup(-374) == .tabs)
 precondition(lookup(-481) == .title && lookup(-355) == .title)
 precondition(lookup(-405,skip:4) == .unresolved)
 nodes[3]=Part(role:"AXGroup",subrole:"AXLandmarkMain",frame:bar,shellTab:false,children:[4,6])
 precondition(lookup(-405) == .title,"never infer a tab from an ordinary web page")
 nodes[1]=Part(role:"AXGroup",subrole:"",frame:window,shellTab:false,children:[1])
 precondition(lookup(-405) == .unresolved,"a malformed tree cannot stall a press")
 var result=WandHoldTargetProbe(bundleIdentifier:"com.openai.codex",stop:"codex-tabs")
 precondition(result.target == .scroll)
 result.options.header=false
 precondition(result.target == .unknown)
 result.options.header=true;result.bundleIdentifier="other.app"
 precondition(result.target == .unknown)
 Harness.simulatedHeader=true;Harness.codexTabs=true
 let row=touchWand(["AXGroup","AXWindow"])
 Harness.wheelPairs=[]
 row.receiveNativeEdge("1")
 wait(0.25)
 for _ in 0..<38 {row.handleRaw("10000,2080,0,1")}
 wait(0.04)
 precondition(row.heldScroll.scrollable && !row.heldScroll.dragging,"confirmed tab strip must scroll")
 row.receiveNativeEdge("0")
 precondition(!Harness.wheelPairs.isEmpty && row.downs==0 && row.buttons==0,"scroll, never pick up the tab on the first hold")
 precondition(Harness.wheelPairs.contains{$0.0 != 0},"sideways movement reaches the horizontal wheel")
 Harness.wheelPairs=[]
 let reorder=touchWand(["AXGroup","AXWindow"])
 let start=ProcessInfo.processInfo.systemUptime
 reorder.receiveNativeEdge("1",at:start);wait(0.025);reorder.receiveNativeEdge("0",at:start+0.05)
 precondition(reorder.downs==1 && reorder.buttons==0,"the initial tap still clicks the tab")
 let calls=Harness.probes
 reorder.receiveNativeEdge("1",at:start+0.15)
 for _ in 0..<32 {reorder.handleRaw("10000,2080,0,1")}
 reorder.receiveNativeEdge("0",at:start+0.7)
 precondition(Harness.probes==calls && Harness.wheelPairs.isEmpty && reorder.dragMoves>0)
 precondition(reorder.edges.map{$0.0} == [1,0,1,0])
 Harness.simulatedHeader=false;Harness.codexTabs=false
}
// A scroll area below a SwiftUI header can win the hit test above its own
// frame. Never convert a real scroll hit or a late answer to a drag. — GPT-6.3 Astra
do {
 let p=CGPoint(x:4738,y:-791)
 let body=CGRect(x:4473,y:-772,width:565,height:721)
 let window=CGRect(x:4473,y:-810,width:565,height:759)
 let close=CGRect(x:4486,y:-798,width:12,height:14)
 // Custom headers are opt-in even inside a scroll view, away from the
 // traffic lights. Only the actual hit counts, never a matching label.
 let handle=CGRect(x:4573,y:-600,width:220,height:40)
 let inside=CGPoint(x:4588,y:-580)
 // A transparent overlay may precede the window even after a valid hit.
 let target=WandProbeWindow(owner:12,frame:window,number:123,aboveDesktopApp:false)
 let layer=WandProbeWindow(owner:13,frame:window,number:456,aboveDesktopApp:true)
 let cover=WandProbeWindow(owner:13,frame:window,number:789,aboveDesktopApp:false)
 let moved=WandProbeWindow(owner:12,frame:window.offsetBy(dx:4,dy:0),number:123,aboveDesktopApp:false)
 let drag=WandHeaderProbe(candidate:target,deadline:ProcessInfo.processInfo.systemUptime+1,nativeStrip:true)
 // AppKit can need more than 20 ms under a clear overlay. The
 // original press deadline is the budget and a late reply is dropped.
 precondition(!drag.confirmsClick { fatalError("never wait on AppKit from its own thread") })
 let probes=DispatchGroup()
 DispatchQueue.global().async(group:probes) {
  precondition(drag.confirmsClick { Thread.sleep(forTimeInterval:0.035);return true })
  precondition(!drag.confirmsClick { false })
  let due=WandHeaderProbe(candidate:target,deadline:ProcessInfo.processInfo.systemUptime+0.02,nativeStrip:true)
  precondition(!due.confirmsClick { Thread.sleep(forTimeInterval:0.035);return true })
 }
 while probes.wait(timeout:.now()) != .success { RunLoop.current.run(until:Date(timeIntervalSinceNow:0.005)) }
 precondition(drag.stillUnderPointer(p,in:[target]) { _ in fatalError("No overlay") })
 precondition(drag.stillUnderPointer(p,in:[layer,target]) { $0==123 })
 precondition(!drag.stillUnderPointer(p,in:[layer,target]) { $0==456 })
 precondition(!drag.stillUnderPointer(p,in:[layer,moved]) { _ in true })
 precondition(!drag.stillUnderPointer(p,in:[cover,target]) { _ in true })
 precondition(!drag.stillUnderPointer(p,in:[layer]) { _ in true })
 let expired=WandHeaderProbe(candidate:target,deadline:0,nativeStrip:true)
 precondition(!expired.stillUnderPointer(p,in:[target]) { _ in true })
 let marker="MagicWand.WindowDrag"
 let logical=CGRect(x:100,y:80,width:565,height:759)
 let shown=logical.insetBy(dx:2,dy:4)
 precondition(WandHeaderProbe.sameWindow(shown,frame:logical,marked:true))
 precondition(!WandHeaderProbe.sameWindow(shown,frame:logical,marked:false))
 precondition(!WandHeaderProbe.sameWindow(shown.offsetBy(dx:1,dy:0),frame:logical,marked:true))
 precondition(!WandHeaderProbe.sameWindow(logical.insetBy(dx:6,dy:6),frame:logical,marked:true))
 precondition(!WandHeaderProbe.sameWindow(logical,frame:shown,marked:true))
 precondition(WandHeaderProbe.sameWindow(logical,frame:logical,marked:false))
 precondition(!WandTitleBarHit.contains(inside,window:window,closeButton:close))
 for role in ["AXHeading","AXGroup","AXStaticText","AXImage","AXButton"] {
  precondition(WandHeaderProbe.marked(marker,role:role,hit:handle,at:inside))
  precondition(!WandHeaderProbe.marked(nil,role:role,hit:handle,at:inside))
  precondition(!WandHeaderProbe.marked(marker+".other",role:role,hit:handle,at:inside))
  precondition(!WandHeaderProbe.marked(marker,role:role,hit:handle,at:p))
 }
 for role in ["AXApplication","AXWindow","AXScrollArea","AXWebArea","AXList","AXSlider","AXScrollBar","AXSplitter"] {
  precondition(!WandHeaderProbe.marked(marker,role:role,hit:handle,at:inside))
 }
 precondition(WandHeaderProbe.accepts(role:"AXScrollArea",hit:body,at:p))
 precondition(WandTitleBarHit.contains(p,window:window,closeButton:close))
 for role in ["AXToolbar","AXHeading","AXStaticText","AXWindow","AXGroup"] {
  precondition(WandHeaderProbe.accepts(role:role,hit:window,at:p))
 }
 for role in ["AXButton","AXWebArea","AXScrollArea","AXTable","AXTextField","AXSlider","AXList"] {
  precondition(!WandHeaderProbe.accepts(role:role,hit:window,at:p))
 }
 precondition(!WandHeaderProbe.accepts(role:"AXScrollArea",hit:.zero,at:p))
 precondition(!WandHeaderProbe.accepts(role:"AXScrollArea",hit:body,at:CGPoint(x:p.x,y:body.minY)))
 let h=touchWand(["AXScrollArea"])
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 let probe=WandHoldTargetProbe(stop:"header-frame",nativeTitleBar:true)
 precondition(probe.target == .drag)
 precondition(h.heldScroll.setTarget(scrollable:!probe.target.startsNativeDrag(contextual:true),now:0.10))
 precondition(!h.heldScroll.startDrag(now:0.19))
 precondition(h.heldScroll.startDrag(now:0.23))
 h.heldScroll.reset()
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.03))
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.23))
}
// One continuous press sends exactly one down, movement and release.
// A disabled header lookup must leave the underlying page alone. — GPT-6.3 Astra
for enabled in [true,false] {
 let h=touchWand(["AXScrollArea"])
 h.holdOptions.header=enabled
 Harness.simulatedHeader=true
 Harness.wheelPairs=[]
 h.receiveNativeEdge("1")
 wait(0.25)
 for _ in 0..<32 {h.handleRaw("10000,0,2680,1")}
 wait(0.04)
 precondition(h.heldScroll.dragging == enabled)
 if enabled {
  precondition(h.downs==1 && h.buttons==1 && !h.emitted.isEmpty && Harness.wheelPairs.isEmpty)
 } else {
  precondition(h.downs==0 && !Harness.wheelPairs.isEmpty)
 }
 h.receiveNativeEdge("0")
 precondition(h.buttons==0 && !h.heldScroll.active && h.downs==(enabled ? 1:0))
 Harness.simulatedHeader=false
 Harness.wheelPairs=[]
}
// Ethan moves immediately. Recognition of a possible scroll stroke
// can precede the header reply even when no wheel event has been sent.
for delay in [0.12,0.31] {
 let h=touchWand(["AXScrollArea"],delay:delay)
 h.holdOptions.header=true; Harness.simulatedHeader=true; Harness.wheelPairs=[]
 h.receiveNativeEdge("1")
 var provisional=false
 for _ in 0..<35 {
  wait(0.011); h.handleRaw("10000,0,2680,1")
  if h.heldScroll.resolving && h.heldScroll.hasScrollGesture && !h.heldScroll.hasEarlyScroll &&
     h.heldScroll.wheelTicks==0 { provisional=true }
 }
 wait(0.04)
 precondition(provisional,"exercise immediate movement before the target resolves")
 if delay<h.heldScroll.holdSeconds {
  precondition(h.heldScroll.dragging && h.downs==1 && h.buttons==1 && !h.emitted.isEmpty &&
               Harness.wheelPairs.isEmpty,"a timely confirmed header must own uncommitted motion")
 } else {
  precondition(!h.heldScroll.dragging && h.downs==0 && !Harness.wheelPairs.isEmpty,"never steal a late scroll")
 }
 h.receiveNativeEdge("0")
 precondition(!h.heldScroll.active && h.buttons==0)
 Harness.simulatedHeader=false; Harness.wheelPairs=[]; Harness.probeDelay=0
}
// The hit test runs on the main queue and may complete before or after
// the first reports. A card must pick up at the actual down location.
func panelHarness(_ roles:[String]=["AXGroup"])->Harness {
 let h=touchWand(roles)
 h.context.movablePanels=[31,42]; NSWindow.hit=42
 h.deliveryPoint=CGPoint(x:-550,y:175)
 h.hudSession=true;h.context.isActive=true
 h.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
 Harness.wheelPairs=[]
 return h
}
for firstMotion in [false,true] {
 let h=panelHarness(), anchor=h.deliveryPoint!
 h.receiveNativeEdge("1")
 if !firstMotion {wait(0.035)}
 precondition(h.downs==0, "No speculative down from a press")
 h.deliveryPoint=CGPoint(x:-447,y:225)
 for _ in 0..<3 {h.handleRaw("10000,2080,0,1")}
 if firstMotion {
  precondition(h.downs==0 && h.emitted.isEmpty,"unresolved press")
  wait(0.035)
 }
 precondition(NSWindow.lastPoint==CGPoint(x:anchor.x,y:800-anchor.y))
 precondition(h.heldScroll.dragging && h.buttons==1 && !h.heldScroll.qualified(now:ProcessInfo.processInfo.systemUptime))
 precondition(h.downs==1 && h.edges.first?.1==anchor && h.moveOrigins.first==anchor && !h.emitted.isEmpty)
 precondition(Harness.wheelPairs.isEmpty)
 h.receiveNativeEdge("0")
 precondition(h.edges.map{$0.0}==[1,0] && !h.heldScroll.active)
}
for kind in ["lift","stale","miss","disabled","cancel","tap","quiet","off-pad"] {
 let h=panelHarness(["AXScrollArea"])
 if kind=="disabled" {h.debugControlFlags[.movableHUD]=false}
 if kind=="miss" {NSWindow.hit=99}
 if kind=="off-pad" {h.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)}
 h.receiveNativeEdge("1")
 if kind != "quiet" && kind != "tap" {for _ in 0..<3 {h.handleRaw("10000,2080,0,1")}}
 if kind=="lift" {h.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)}
 if kind=="stale" {h.context.movablePanels=[31]}
 if kind=="cancel" {h.finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,released:false)}
 if kind=="tap" {h.receiveNativeEdge("0")}
 wait(0.035)
 precondition(!h.heldScroll.dragging && h.emitted.isEmpty && h.buttons==0,kind)
 if kind=="tap" {precondition(h.downs==1);continue}
 precondition(h.downs==0,kind)
 if kind=="quiet" {
  h.pickUpWandPanel(dx:2,dy:1,now:ProcessInfo.processInfo.systemUptime)
  h.pickUpWandPanel(dx:-2,dy:-1,now:ProcessInfo.processInfo.systemUptime)
  h.receiveNativeEdge("0")
  precondition(h.downs==1 && h.buttons==0 && h.emitted.isEmpty)
 } else {h.finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,released:false)}
}
for disappearing in [false,true] {
 let h=panelHarness()
 h.receiveNativeEdge("1");wait(0.035)
 precondition(h.heldScroll.confirmedPanel)
 if disappearing {h.context.movablePanels=[]} else {h.debugControlFlags[.movableHUD]=false}
 h.pickUpWandPanel(dx:22,dy:0,now:ProcessInfo.processInfo.systemUptime)
 h.context.movablePanels=[42]; h.debugControlFlags[.movableHUD]=true
 h.pickUpWandPanel(dx:8,dy:0,now:ProcessInfo.processInfo.systemUptime)
 h.receiveNativeEdge("0")
 precondition(h.downs==0 && h.emitted.isEmpty,"no click through a retired HUD")
}
// Count 1,1 is intentional for pad-down clicks. A real second-press
// drag still owns the pointer immediately and bypasses the panel lookup.
for moving in [false,true] {
 let h=panelHarness(), t=ProcessInfo.processInfo.systemUptime
 h.hasScreenshotTripleClick=false
 h.receiveNativeEdge("1",at:t);wait(0.03);h.receiveNativeEdge("0",at:t+0.12)
 h.receiveNativeEdge("1",at:t+0.23)
 precondition(h.buttons==1 && h.heldScroll.hasNativeMouseDrag && !h.heldScroll.probingPanel)
 if moving {
  for i in 0..<10 {h.handleRaw("10000,4200,0,1",sampleTime:t+0.23+Double(i)*0.01)}
  precondition(h.dragMoves>0)
 }
 h.receiveNativeEdge("0",at:t+0.35)
 precondition(h.edges.map{$0.0}==[1,0,1,0] && h.counts==[1,1,1,1] && Harness.wheelPairs.isEmpty)
}
// The Mouse identifies the actual card window. A generic AXGroup or
// a late page result must not make a card scroll. Off-card holds stay put.
for early in [false,true] {
 let h=touchWand(["AXGroup"])
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 if early {precondition(h.heldScroll.setTarget(scrollable:true,now:0.005))}
 precondition(h.heldScroll.setTarget(scrollable:false,now:0.015,wandPanel:true))
 precondition(!h.heldScroll.setTarget(scrollable:true,now:0.02,confirmedPage:true))
 precondition(!h.heldScroll.scrollable)
 h.heldScroll.reset()
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.03,wandPanel:true))
 h.heldScroll.begin(now:0,resolving:true,hasContextualMouseHold:true)
 precondition(!h.heldScroll.setTarget(scrollable:false,now:0.3,wandPanel:true))
 precondition(h.heldScroll.scrollable)
}
do {
 let local=URL(string:"http://127.0.0.1:8872/")!
 for (url,expected) in [("http://localhost:8872/index.html",true),("http://127.0.0.1:8872/",true),("http://127.0.0.1:8872/nested",false),("http://127.0.0.1:8873/",false),("https://other.example:8872/",false)] {
  precondition(WandHoldTargetProbe.isDebugBeamPage(URL(string:url),dashboard:local)==expected)
 }
 precondition(WandHoldTargetProbe.isDebugDragControl("wand-debug-reorder-scroll"))
 precondition(!WandHoldTargetProbe.isDebugDragControl("unrelated-button"))
 precondition(!WandHoldTargetProbe(stop:"not-trusted").retryDebugHit)
 for beam in [true,false] {
  Harness.misses=1
  Harness.debugPage=beam
  let h=touchWand(["AXButton","AXGroup","AXWebArea"])
  h.receiveNativeEdge("1");wait(0.25);Harness.wheelPairs=[]
  for _ in 0..<30 {h.handleRaw("10000,0,2680,1")}
  wait(0.04)
  precondition(h.heldScroll.dragging==beam && Harness.wheelPairs.isEmpty==beam)
  h.receiveNativeEdge("0")
  precondition(!h.heldScroll.active && h.buttons==0 && h.downs==(beam ? 1:0))
 }
}
let scrollArea=["AXStaticText","AXScrollArea"],plainText=["AXStaticText","AXTextField","AXGroup","AXWindow"]
// Touch owns centring. A native third click must not change the second
// press into word selection or require a third-click wait. — GPT-6.3 Astra
for roles in [scrollArea,plainText] {
 let h=touchWand(roles)
 h.hasScreenshotTripleClick=false
 for (index,start) in [1.0,1.12,1.24,1.36].enumerated() {
  h.receiveNativeEdge("1",at:start)
  if index==1 {precondition(h.buttons==1 && h.counts.last==1)}
  h.receiveNativeEdge("0",at:start+0.05)
  precondition(h.buttons==0 && h.downs==index+1)
 }
 precondition(h.counts==[1,1,1,1,3,3,1,1])
}
// The same canvas is a scroll target on press one, a normal selection on
// press two and an immediate held left button only on a verified third press.
do {
 let local="http://127.0.0.1:8849/magic-wand/hardware/carbon-rod-holders/assembly"
 for url in [local+"/?version=r144&component=keyboard",local+"/index.html","http://localhost:8849/docs/assembly/","https://ethansk.github.io/magic-wand/assembly/"] {
  precondition(WandHoldTargetProbe.isAssemblyPage(URL(string:url)))
 }
 for url in [local+"/other",local+"-preview/",local.replacingOccurrences(of:"8849",with:"8872"),"https://ethansk.github.io/magic-wand/","https://ethansk.github.io.example/magic-wand/assembly/","https://other@ethansk.github.io/magic-wand/assembly/"] {
  precondition(!WandHoldTargetProbe.isAssemblyPage(URL(string:url)))
 }
 for kind in ["match","unrelated","disabled","expired","released","moved"] {
  Harness.viewerCanvas=kind != "unrelated"
  let h=touchWand(["AXImage","AXGroup","AXWebArea"])
  h.hasScreenshotTripleClick=false;h.hasNativeTripleClick=kind != "disabled"
  h.motionFilter.path = .direct
  let t=ProcessInfo.processInfo.systemUptime-0.28
  h.receiveNativeEdge("1",at:t);wait(0.035)
  precondition(h.heldScroll.scrollable && h.buttons==0)
  h.receiveNativeEdge("0",at:t+0.05)
  h.receiveNativeEdge("1",at:t+0.14)
  precondition(h.buttons==1)
  h.receiveNativeEdge("0",at:t+0.19)
  if kind=="moved" {h.deliveryPoint=CGPoint(x:20,y:10)}
  let last=t+(kind=="expired" ? 0.65:0.28)
  h.receiveNativeEdge("1",at:last)
  if kind=="released" {h.receiveNativeEdge("0",at:last+0.03)}
  wait(0.06)
  if kind=="match" {
   precondition(h.buttons==1 && h.heldScroll.hasNativeMouseDrag && h.counts.last==3)
   Harness.wheelPairs=[]
   for i in 0..<40 {h.handleRaw("10000,0,2680,1",sampleTime:last+Double(i+1)*0.01)}
   precondition(h.dragMoves>0 && Harness.wheelPairs.isEmpty,"held viewer motion should pan")
  } else {precondition(h.buttons==0 && (kind=="released" || h.heldScroll.scrollable))}
  if kind != "released" {h.receiveNativeEdge("0",at:last+(kind=="match" ? 0.42:0.09))}
  precondition(h.downs==3 && h.buttons==0 && !h.heldScroll.active)
  if kind=="match" || kind=="released" {precondition(h.counts.suffix(2)==[3,3])}
 }
 Harness.viewerCanvas=false
}
// Ethan lifts the pad to double-click. The two physical taps still post
// exactly four edges. Touch, a stale report and the old mode preserve selection.
for parked in [true,false] {
for native in [true,false] {
 for kind in ["off","on","stale","touched","mixed","unknown"] {
    let h=touchWand(scrollArea),t=ProcessInfo.processInfo.systemUptime
    h.hasScreenshotTripleClick=false;h.hudSession=parked;h.pointerInputPolicy.parkedHUD=parked
    h.hasNativeTripleClick=native;h.hasPadFreeDoubleClick=kind != "off"
    if kind != "unknown" { h.pointerInputPolicy.observe(kind=="touched" ? "in D4=1:1" : "in D4=0:1",at:kind=="stale" ? t-13:t) }
    for i in 0...2 {
        if i==1 && kind=="mixed" {h.pointerInputPolicy.observe("in D4=1:2",at:t)}
        h.receiveNativeEdge("1",at:t+Double(i)*0.12)
        h.receiveNativeEdge("0",at:t+Double(i)*0.12+0.05)
    }
    let second:Int64=kind=="on" ? 2:1,third:Int64=native ? 3:1
    precondition(h.counts==[1,1,second,second,third,third] && h.buttons==0)
 }
}
}
// A deliberate first-press page flick can beat the tap deadline. Exercise
// the real target response, wheel timer, physical up and next click together.
for (smooth,sideways) in [(false,false),(true,false),(true,true)] {
 for sign in [-1,1] {
 let page=touchWand(scrollArea), t=ProcessInfo.processInfo.systemUptime
 page.heldScroll.hasSmoothPageScroll=smooth
 page.receiveNativeEdge("1",at:t)
 wait(0.03);Harness.wheelPairs=[]
 let raw=String(sign*134*120)
 for _ in 0..<10 {page.handleRaw(sideways ? "10000,"+raw+",0,1":"10000,0,"+raw+",1")}
 wait(0.05)
 precondition(page.heldScroll.hasEarlyScroll && page.heldScroll.earlyHorizontal==sideways)
 precondition(!Harness.wheelPairs.isEmpty && Harness.wheelPairs.allSatisfy{sideways ? ($0.0 != 0 && $0.1==0):($0.0==0 && $0.1 != 0)})
 page.physicalTapDuration=0.18
 page.receiveNativeEdge("0",at:t+0.18)
 let count=Harness.wheelPairs.count
 wait(0.04)
 precondition(page.downs==0 && Harness.wheelPairs.count==count,"no tap or scroll tail on early release")
 page.receiveNativeEdge("1",at:t+0.24)
 precondition(page.heldScroll.hasContextualMouseHold && !page.heldScroll.hasEarlyScroll,"the flick cannot arm a second-press drag")
 page.physicalTapDuration=0.07
 page.receiveNativeEdge("0",at:t+0.31)
 precondition(page.downs==1,"the next tap is independent")
 }
}

for (roles,scrolls) in [(scrollArea,true),(["AXSlider"],false),(plainText,false),(["AXList","AXWindow"],true),([],true),(["AXGroup","AXWindow"],true)] {
 let smart=touchWand(roles)
 smart.receiveNativeEdge("1")
 precondition(smart.downs==0 && smart.heldScroll.hasContextualMouseHold,"a smart hold cannot click the app before choosing scroll/drag")
 wait(0.05)
 smart.handleRaw("10000,0,2680,1")
 precondition(smart.downs==0,"nothing is pressed before the existing hold decision, even after a drag answer")
 wait(0.2)
 Harness.wheelPairs=[]
 for _ in 0..<30 {smart.handleRaw("10000,0,2680,1")}
 wait(0.04)
 precondition(scrolls ? (!Harness.wheelPairs.isEmpty && smart.downs==0 && !smart.heldScroll.dragging) : (smart.downs==1 && smart.buttons==1 && smart.heldScroll.dragging && Harness.wheelPairs.isEmpty),"first hold uses its actual target: \\(roles)")
 smart.hudSession=true
 smart.receiveNativeEdge("0")
 precondition(smart.buttons==0 && !smart.heldScroll.active && smart.downs == (scrolls ? 0:1),"HUD entry and release never add an endpoint click")
}
precondition(logged.contains{$0.contains("BOTTOM_HOLD_TARGET noScroll") && $0.contains("applied")},"a no-scroll answer is logged apart from unknown")

// A short tap clicks exactly once on every target, with no follow stop-state.
for roles in [scrollArea,plainText,["AXSlider"],[]] {
 let tap=touchWand(roles);let t=ProcessInfo.processInfo.systemUptime
 tap.receiveNativeEdge("1",at:t);wait(0.03)
 tap.receiveNativeEdge("0",at:t+0.05)
 precondition(tap.downs==1 && tap.buttons==0 && !tap.heldScroll.active,"a short tap clicks exactly once: \\(roles)")
 wait(0.25);tap.handleRaw("10000,0,0,0")
 precondition(tap.downs==1 && tap.buttons==0,"no late timer, answer or frame adds a second click")
 precondition(!tap.commands.contains{$0.contains("setMouseFollow(false)")},"a touch-wand tap never stops follow")
}

// Freeze between taps. Brief repeat presses are protected, including the native drag path.
do {
 let h=touchWand(plainText), t=ProcessInfo.processInfo.systemUptime
 h.hasScreenshotTripleClick=false
 let f=h.motionFilter
 f.path = .direct;f.hasDirectPointerSmoothing=false;f.hasPointerAcceleration=false
 func moves(_ units:Int,_ time:Double,fresh:Bool=false,down:Bool=false)->Bool {
  let before=h.emitted.count,flags=(down ? 1:0)+(fresh ? 2:0)
  h.handleRaw("10000,\\(134*units),0,\\(flags)",sampleTime:t+time)
  return h.emitted.count>before
 }
 func tap(_ time:Double) {h.receiveNativeEdge("1",at:t+time);h.receiveNativeEdge("0",at:t+time+0.05)}
 for start in [0.0,0.2,0.4] {
  tap(start)
  precondition(!moves(30,start+0.12,fresh:true) && !moves(30,start+0.13) && !moves(-25,start+0.14))
 }
 precondition(h.counts==[1,1,1,1,3,3] && h.buttons==0)
 precondition(!moves(2,0.649,fresh:true) && moves(2,0.651,fresh:true),"the last release renews 200 ms of pointer protection")
 tap(1)
 let stroke=(0..<6).map{moves(30,1.13+Double($0)*0.01,fresh:$0==0)}
 precondition(!stroke.contains(true),"a straight flick cannot escape between taps")
 h.receiveNativeEdge("1",at:t+1.2)
 precondition(h.buttons==1 && !moves(2,1.21,fresh:true,down:true),"a small jolt on the repeat press is blocked")
 let selection=(0..<7).map{moves(60,1.22+Double($0)*0.01,down:true)}
 precondition(selection.first==false && selection.last==true,"distance breaks through before the hold ends")
 h.receiveNativeEdge("0",at:t+1.29)
 precondition(!moves(30,1.33,fresh:true))
 tap(2);h.receiveNativeEdge("1",at:t+2.2)
 h.reconcileMouseButtonHold(down:false,now:ProcessInfo.processInfo.systemUptime,reason:"test lost input",released:false)
 precondition(h.buttons==0 && moves(2,2.21,fresh:true),"lost input leaves no hold")
 h.receiveNativeEdge("1",at:t+3);h.receiveNativeEdge("0",at:t+3.3)
 precondition(moves(2,3.31,fresh:true),"a long press is not a tap")
 f.hasButtonJoltGuard=false;tap(4)
 precondition(moves(2,4.12,fresh:true),"off is unchanged")
}
// Ethan: "double click to do the normal click and drag action". The first tap
// clicks; a held second press is an immediate native press, even over a
// scroll area, with no target probe and no wheel output.
for roles in [scrollArea,plainText] {
 let sel=touchWand(roles);let t=ProcessInfo.processInfo.systemUptime
 // Reproduce Ethan's "double click to select" after a touchpad double-tap.
 // Counting the down/up edges alone missed a guard discarding every drag move.
 // Found and fixed by GPT-6.3 Astra.
 sel.motionFilter.path = .direct
 sel.recenterPointer()
 sel.handleFrame(x:10,y:0,b:1)
 precondition(sel.downs==0 && sel.dragMoves==0,"ignore stale button data after centring")
 sel.receiveNativeEdge("1",at:t);wait(0.02);sel.receiveNativeEdge("0",at:t+0.05)
 precondition(sel.downs==1 && sel.buttons==0,"the first tap clicks")
 let probesBefore=Harness.probes
 sel.receiveNativeEdge("1",at:t+0.15)
 precondition(sel.downs==2 && sel.buttons==1 && sel.heldScroll.hasNativeMouseDrag && !sel.heldScroll.hasContextualMouseHold && !sel.heldScroll.resolving,"the held second press presses at once")
 wait(0.05)
 precondition(Harness.probes==probesBefore,"the second press never asks the target")
 Harness.wheelPairs=[];let framesBefore=sel.reportCount
 for _ in 0..<30 {sel.handleRaw("10000,0,2680,1")}
 wait(0.25)
 for _ in 0..<10 {sel.handleRaw("10000,0,2680,1")}
 precondition(Harness.wheelPairs.isEmpty && sel.reportCount>framesBefore && sel.dragMoves>0 && sel.buttons==1 && sel.downs==2,"after centring, held motion must drag the selection and never scroll")
 sel.hudSession=true // A HUD opening mid-drag keeps its release owner.
 sel.receiveNativeEdge("0",at:t+0.8)
 precondition(sel.buttons==0 && sel.downs==2 && !sel.heldScroll.active,"release lifts once, with no endpoint click")
}
precondition(logged.contains{$0.contains("DOUBLE_CLICK_HOLD_DRAG_DOWN")},"the explicit selection drag is attributable")

// The same held frames go through the actual Sense program and native recogniser.
// No wall-clock wait, posted events or hardware. — GPT-6.3 Astra
let root=URL(fileURLWithPath:CommandLine.arguments[1])
func readProgram(_ path:String)->String {try! String(contentsOf:root.appendingPathComponent(path),encoding:.utf8)}
let sources=WandVirtualPuck.Sources(shim:readProgram("../docs/sim/espruino.js"),host:readProgram("device/sense/wand-sense-host.js"),
 base:readProgram("device/wand-mouse-prototype.js"),bridge:readProgram("device/generated/wand-mode-bridge.compact.js"),power:readProgram("device/generated/wand-power-policy.compact.js"))
for native in [true,false] {
 let h=touchWand(scrollArea)
 h.hasScreenshotTripleClick=false
 h.hasNativeTripleClick=native
 let puck=WandVirtualPuck(sources:sources,clock:{100})!
 h.senseVirtual=puck
 defer {puck.teardown()}
 precondition(puck.boot(sources,zero:#"{"x":0,"y":0,"z":0}"#,runtime:"test",revision:"test",hasTouchFollow:true,hasNativeMouseDrag:true))
 puck.send("global.WAND_UPDATING=false;global.wandShot=0;global.wandHostHeldScroll=true;setMouseFollow(true);")
 puck.onTimedText={text,times in
  for (line,time) in zip(text.components(separatedBy:"\\n"),times) {
   if line.hasPrefix("@BOTTOM ") {h.receiveNativeEdge(String(line.suffix(1)),at:time)}
   if line.hasPrefix("@RAW ") {h.handleRaw(String(line.dropFirst(5)),sampleTime:time)}
  }
 }
 for frame in 0...450 {
  let held=[40,100,160,350].contains{frame >= $0 && frame < $0+24}
  puck.deliver(time:101+Double(frame)/416,mask:held ? 1:0,accel:[0,0,8192],gyro:[0,0,0])
 }
 precondition(h.counts==(native ? [1,1,1,1,3,3,1,1]:[1,1,1,1,1,1,1,1]) && h.buttons==0,"virtual Sense click counts \\(h.counts)")
}
for (enabled,dragging,firstSample) in [(true,true,1),(true,false,21),(false,true,0)] {
 let h=touchWand(scrollArea)
 h.hasNativeDragging=dragging
 let puck=WandVirtualPuck(sources:sources,clock:{100})!
 h.senseVirtual=puck
 defer {puck.teardown()}
 precondition(puck.boot(sources,zero:#"{"x":0,"y":0,"z":0}"#,runtime:"test",revision:"test",hasTouchFollow:true,hasNativeMouseDrag:true))
 puck.send("global.WAND_UPDATING=false;global.wandShot=0;global.wandHostHeldScroll=true;setMouseFollow(true);global.wandHasButtonJoltGuard=\\(enabled);")
 var sampleTimes:[Double]=[]
 puck.onTimedText={text,times in
  for (line,time) in zip(text.components(separatedBy:"\\n"),times) {
   if line.hasPrefix("@BOTTOM ") {h.receiveNativeEdge(String(line.suffix(1)),at:time)}
   if line.hasPrefix("@RAW ") {sampleTimes.append(time);h.handleRaw(String(line.dropFirst(5)),sampleTime:time)}
  }
 }
 func frame(_ time:Double,_ mask:Int) {puck.deliver(time:time,mask:mask,accel:[0,0,8192],gyro:[0,0,1600])}
 frame(101,0);sampleTimes=[]
 frame(101.1,1);frame(101.14,0)
 if enabled {precondition(sampleTimes.isEmpty,"the first tap keeps its full guard")}
 sampleTimes=[]
 for i in 0..<30 {frame(101.25+Double(i)/416,1)}
 precondition(h.buttons == (dragging ? 1:0))
 precondition(sampleTimes.first == 101.25+Double(firstSample)/416,"wrong first motion sample: \\(sampleTimes)")
 sampleTimes=[]
 for i in 0...30 {frame(101.4+Double(i)/416,0)}
 precondition(h.buttons==0 && sampleTimes.first == 101.4+Double(enabled ? 30:0)/416,"release must keep its own guard")
}

// Rapid on-pad taps with a bump BETWEEN presses. Include
// the successful observed 168 ms second press and 88 ms third press.
do {
 let h=touchWand(plainText), t=ProcessInfo.processInfo.systemUptime
 h.hasScreenshotTripleClick=false
 h.motionFilter.path = .direct;h.motionFilter.hasDirectPointerSmoothing=false
 for (start,duration) in [(0.0,0.15),(0.22,0.168),(0.485,0.088)] {
    h.receiveNativeEdge("1",at:t+start)
    h.handleRaw("10000,0,0,1",sampleTime:t+start+0.01)
    if start>0 {
      for i in 2...6 {
        let bump=i==2 ? 36000 : i%2==0 ? 2680:-2680
        h.handleRaw("10000,\(bump),0,1",sampleTime:t+start+Double(i)/100)
      }
    }
    h.receiveNativeEdge("0",at:t+start+duration)
    for i in 1...6 {h.handleRaw("10000,16000,0,0",sampleTime:t+start+duration+Double(i)/100)}
 }
 precondition(h.counts==[1,1,1,1,3,3] && h.buttons==0 && h.dragMoves==0 && h.emitted.isEmpty,"no pointer motion under taps")
}

// Active dragging keeps normal gain, acceleration and fractional response.
// Compare with free aiming without a rest gate from the first drag sample.
for path in [WandPointerPath.direct,.tuned] {
 let free=touchWand(plainText),drag=touchWand(plainText)
 let t=ProcessInfo.processInfo.systemUptime
 drag.receiveNativeEdge("1",at:t);drag.receiveNativeEdge("0",at:t+0.04)
 drag.receiveNativeEdge("1",at:t+0.12)
 precondition(drag.heldScroll.hasNativeMouseDrag && drag.buttons==1)
 for h in [free,drag] {h.motionFilter.path=path;h.motionFilter.hasDirectPointerSmoothing=false;h.emitted=[]}
 drag.motionFilter.hasButtonJoltGuard=false
 free.motionFilter.hasDirectPointerStillnessRejection=false
 for i in 0..<600 {
  let x=i<400 ? Int(2600*sin(Double(i)*0.037)):0
  let y=i<400 ? Int(1700*cos(Double(i)*0.051)):0
  free.handleRaw("10000,\\(x),\\(y),0",sampleTime:t+0.12+Double(i)*0.01)
  drag.handleRaw("10000,\\(x),\\(y),1",sampleTime:t+0.12+Double(i)*0.01)
 }
 precondition(free.reportCount==600 && drag.reportCount==600 && !free.emitted.isEmpty && free.emitted==drag.emitted,"native drag must exactly match aiming for \\(path)")
 drag.receiveNativeEdge("0",at:t+0.8)
}

// Reproduce a 165 ms tap followed by a 945 ms native drag with the
// user's guards off, and with them on. Warm rest detection before pressing.
for enabled in [false,true] {
 for rate in [1,20,100] {
  let h=touchWand(scrollArea),t=ProcessInfo.processInfo.systemUptime
  h.motionFilter.path = .direct;h.motionFilter.hasDirectPointerSmoothing=false
  h.motionFilter.hasButtonJoltGuard=enabled
  for i in 0..<50 {h.handleRaw("10000,0,0,0",sampleTime:t-0.51+Double(i)*0.01)}
  h.receiveNativeEdge("1",at:t);h.receiveNativeEdge("0",at:t+0.165)
  h.receiveNativeEdge("1",at:t+0.25)
  Harness.wheelPairs=[]
  for i in 0..<94 {
   h.handleRaw("10000,0,\\(134*rate),1",sampleTime:t+0.25+Double(i)*0.01)
   if !enabled && i == (rate==1 ? 3:0) {precondition(h.dragMoves>0,"with protection off the first whole point still gets through")}
   if enabled && i==0 {precondition(h.dragMoves==0)}
   if enabled && i == (rate==1 ? 27 : rate==20 ? 13:4) {precondition(h.dragMoves>0,"distance or held press permits real selection")}
  }
  h.receiveNativeEdge("0",at:t+1.195)
  precondition(h.downs==2 && h.buttons==0 && !h.heldScroll.active && Harness.wheelPairs.isEmpty)
 }
}

// A quick double tap is two ordinary clicks: no scroll, drag or recenter.
let double=touchWand(scrollArea);let dt=ProcessInfo.processInfo.systemUptime
double.receiveNativeEdge("1",at:dt);double.receiveNativeEdge("0",at:dt+0.04)
double.receiveNativeEdge("1",at:dt+0.12);double.receiveNativeEdge("0",at:dt+0.16)
precondition(double.downs==2 && double.buttons==0 && !double.heldScroll.active,"a double tap clicks twice")
wait(0.05)

// Outside the double-click window, or after a long first hold, the next press
// is an ordinary contextual hold again: no immediate press.
let slowSecond=touchWand(scrollArea);let st=ProcessInfo.processInfo.systemUptime
slowSecond.receiveNativeEdge("1",at:st);slowSecond.receiveNativeEdge("0",at:st+0.05)
slowSecond.receiveNativeEdge("1",at:st+0.5)
precondition(slowSecond.downs==1 && slowSecond.heldScroll.hasContextualMouseHold && !slowSecond.heldScroll.hasNativeMouseDrag,"a press after 300 ms scrolls contextually")
wait(0.05);slowSecond.receiveNativeEdge("0",at:st+0.9)
let afterScroll=touchWand(scrollArea);let at=ProcessInfo.processInfo.systemUptime
afterScroll.receiveNativeEdge("1",at:at);wait(0.25)
for _ in 0..<30 {afterScroll.handleRaw("10000,0,2680,1")}
afterScroll.receiveNativeEdge("0",at:at+0.5)
afterScroll.receiveNativeEdge("1",at:at+0.6)
precondition(afterScroll.downs==0 && afterScroll.heldScroll.hasContextualMouseHold,"a long first hold never arms the explicit drag")
wait(0.05);afterScroll.receiveNativeEdge("0",at:at+1)

// Lost telemetry ends a selection drag and clears the pending second press.
let lost=touchWand(scrollArea);let lt=ProcessInfo.processInfo.systemUptime
lost.receiveNativeEdge("1",at:lt);wait(0.02);lost.receiveNativeEdge("0",at:lt+0.05)
lost.receiveNativeEdge("1",at:lt+0.15)
precondition(lost.buttons==1 && lost.recenterGesture.isSecondPress)
lost.reconcileMouseButtonHold(down:false,now:ProcessInfo.processInfo.systemUptime,reason:"test lost telemetry",released:false)
precondition(lost.buttons==0 && !lost.heldScroll.active && !lost.recenterGesture.isSecondPress,"lost telemetry lifts the native button")
lost.receiveNativeEdge("1",at:lt+0.2)
precondition(lost.downs==2 && lost.heldScroll.hasContextualMouseHold,"after cancellation the next press is contextual again")
wait(0.05);lost.receiveNativeEdge("0",at:lt+0.6)

// A no-scroll drag whose button samples stop is released by the existing lease.
let lease=touchWand(plainText);lease.receiveNativeEdge("1");wait(0.27)
lease.handleRaw("10000,0,2680,1")
precondition(lease.heldScroll.dragging && lease.buttons==1)
wait(0.95)
precondition(lease.buttons==0 && !lease.heldScroll.active,"stale button telemetry releases a no-scroll drag")

// A slow no-scroll answer settles on scrolling and is never applied later.
let slowPlain=touchWand(plainText,delay:0.35);slowPlain.receiveNativeEdge("1");wait(0.25)
for _ in 0..<10 {slowPlain.handleRaw("10000,0,2680,1")}
wait(0.2);slowPlain.handleRaw("10000,0,2680,1")
precondition(slowPlain.heldScroll.scrollable && slowPlain.downs==0,"a timed-out probe scrolls; its late answer never drags")
slowPlain.receiveNativeEdge("0")
// An answer after a short tap is discarded; the tap still clicks once.
let tapped=touchWand(plainText,delay:0.1);let tt=ProcessInfo.processInfo.systemUptime
tapped.receiveNativeEdge("1",at:tt);tapped.receiveNativeEdge("0",at:tt+0.05)
wait(0.2)
precondition(tapped.downs==1 && tapped.buttons==0 && !tapped.heldScroll.active,"a released tap cannot be turned into a drag by its answer")
Harness.probeDelay=0
do {
let live=Harness();precondition(live.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))
live.controlVersion = .sustainedV3;live.heldScroll.hasDirectScrolling=true
live.beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
for _ in 0..<12 {live.handleRaw("10000,0,2680,1")}
wait(0.25);Harness.wheelPairs=[]
for _ in 0..<5 {live.handleRaw("10000,0,2680,1")}
precondition(Harness.wheelPairs.count==5,"Direct sends with the reading, not the next timer tick")
live.handleRaw("10000,0,2680,0")
}
print("PASS: contextual mouse-button hold and reversible normal native drag")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-context-hold-'));
 try {writeFileSync(join(dir,'main.swift'),code);const built=spawnSync('swiftc',[wandSourcePath(new URL('../receiver/Sources/WandHeaderProbe.swift',import.meta.url)),wandSourcePath(new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url)),wandSourcePath(new URL('../receiver/Sources/WandVirtualPuck.swift',import.meta.url)),'-Onone',new URL('../receiver/Sources/WandActionPause.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url).pathname,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);const run=spawnSync(join(dir,'check'),[wandSourcePath(new URL('..',import.meta.url))],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr);}finally{rmSync(dir,{recursive:true,force:true});}
});

// Match the public AppKit cursor snapshot without driving the real pointer.
test('standard resize arrows admit native dragging, other cursor images do not',{skip:process.platform!=='darwin'},()=>{
 const app=readFileSync(new URL('../receiver/Sources/WandReceiverApplication.swift',import.meta.url),'utf8');
 const start=app.indexOf('enum WandResizeCursor {');
 const finish=app.indexOf('// A plain, local WebKit client',start);
 assert(start>=0&&finish>start);
 const run=spawnSync('swift',['-'],{input:`import AppKit
${app.slice(start,finish)}
_ = NSApplication.shared
func copy(_ c:NSCursor)->NSCursor { NSCursor(image:c.image,hotSpot:c.hotSpot) }
func padded(_ c:NSCursor)->NSCursor {
 let size=c.image.size
 let result=NSImage(size:NSSize(width:size.width+12,height:size.height+12),flipped:false){_ in
   c.image.draw(at:NSPoint(x:6,y:6),from:.zero,operation:.copy,fraction:1);return true
 }
 return NSCursor(image:result,hotSpot:NSPoint(x:c.hotSpot.x+6,y:c.hotSpot.y+6))
}
precondition(!WandResizeCursor.matches(nil))
precondition(WandResizeCursor.identify(nil) == .unavailable)
precondition(WandResizeCursor.identify(copy(.resizeLeftRight)) == .image)
precondition(WandResizeCursor.identify(.arrow) == .other)
for cursor:NSCursor in [.arrow,.iBeam,.openHand,.closedHand,.pointingHand,.crosshair,.dragCopy,.operationNotAllowed] {
 precondition(!WandResizeCursor.matches(copy(cursor)) && !WandResizeCursor.matches(padded(cursor)))
}
if #available(macOS 15, *) {
 for cursor:NSCursor in [.columnResize,.rowResize,.columnResize(directions:.right),.rowResize(directions:.up)] {
  precondition(WandResizeCursor.matches(copy(cursor)))
 }
 for position:NSCursor.FrameResizePosition in [.left,.right,.top,.bottom,.topLeft,.topRight,.bottomLeft,.bottomRight] {
  for cursor:NSCursor in [.frameResize(position:position,directions:.all),.frameResize(position:position,directions:.outward),.frameResize(position:position,directions:.inward)] {
   precondition(WandResizeCursor.matches(copy(cursor)))
   precondition(WandResizeCursor.matches(padded(cursor)))
  }
 }
} else {
 precondition(WandResizeCursor.matches(copy(.resizeLeftRight)))
}
`,encoding:'utf8',timeout:60000});
 assert.equal(run.status,0,run.stderr);
});
