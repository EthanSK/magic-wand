import {circlingGate} from './fixtures/circling.mjs';
// Deterministic production interpolation replay. All events are inert; no input or hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('optional output trial preserves fresh deltas, deadlines, cancellation and native edges',{skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 function method(name){const a=source.indexOf('    func '+name+'(');assert(a>=0,name);let b=source.indexOf('{',a)+1,d=1;while(d){if(source[b]==='{')d++;if(source[b]==='}')d--;b++;}return source.slice(a,b);}
 const code=`import Foundation
import CoreGraphics
func log(_ x:Any...){}
enum Tap {case cghidEventTap}
struct Posted {let kind:String,from:CGPoint,to:CGPoint}
final class Event {
 var location:CGPoint {value.to}
 let value:Posted;var flags=CGEventFlags();init(_ value:Posted){self.value=value};func post(tap:Tap){Harness.events.append(value)};func getIntegerValueField(_ field:CGEventField)->Int64{1}}
enum WandRunLoop {static var last:Timer?; static func commonTimer(interval:TimeInterval,repeats:Bool=true,_ block:@escaping(Timer)->Void)->Timer {let timer=Timer(timeInterval:interval,repeats:repeats,block:block);last=timer;return timer}}
final class Harness {
 ${circlingGate}
 struct Capture {var isRecording=false}
 struct Router {var mouseButtonHeld=false}
 var recording=Capture(),pointerRouter=Router(),hudActive=false,selectedReviewMode:String?
 var hasPointerPlayback=false
 var hasContextualMouseHold=false
 let heldScroll=WandHeldScroll()
 var op1Aim:WandClickAim?
 // The passive click test is off. Any attempt to show its feedback is a failure.
 struct Feedback {func showClickAim(_ text:String){preconditionFailure("Unexpected click feedback")}}
 let aimFeedback=Feedback()
 var nativeClicks=WandNativeClicks()
 static var events:[Posted]=[],counts:[Int64]=[]
 static var testsCounts=false, failNextButton=false
 struct Experiment {func postedPointerEvent(){}}
 let experiment=Experiment()
 func catchUpPointerMove(dx:Int,dy:Int,from point:CGPoint)->(point:CGPoint,handled:Bool){(point,false)}
 func pointerCatchupButtonPoint(next:Int)->CGPoint?{nil}
 func flushPointerCatchup(){}
 let motionFilter=WandMotionFilter()
 var pointerInputPolicy=WandPointerInputPolicy(),actionPause=WandActionPause(),screenshot=WandScreenshotGesture()
 var hasPointerDuringHUD=true
 var hasPointerOutputInterpolation=true,isSense=true,ready=true,restoring=false,recordingPointerPaused=false,scrollActive=false
 var hudSession=false,hudButtonHeld=false,hudEntryPress=false,pointerInHUD=false
 var buttons=0,pointerTravel=0.0,pointerEventsPosted=0,movementCount=0
 var pointerDisplays=[CGRect(x:0,y:0,width:1000,height:1000)],deliveryPoint:CGPoint?
 var pointerOrigin=WandPointerOrigin(),pointerInterpolation=WandPointerInterpolation(),pointerInterpolationTimer:Timer?
 var external:CGPoint?
 func currentPointerOrigin()->CGPoint {external ?? pointerOrigin.origin(system:CGPoint(x:100,y:100),now:ProcessInfo.processInfo.systemUptime)}
 static func mouseMovementEvent(buttons:Int,from:CGPoint,to:CGPoint)->Event? {Event(.init(kind:buttons & 1 != 0 ? "drag":"move",from:from,to:to))}
 static func mouseButtonEvent(button:CGMouseButton,down:Bool,at:CGPoint,clickCount:Int64)->Event? {
  if failNextButton {failNextButton=false;return nil}
  if testsCounts {counts.append(clickCount)} else {precondition(clickCount==1,"interpolated movement cannot create a multi-click")}
  return Event(.init(kind:down ? "down":"up",from:at,to:at))
 }
 ${['cancelPointerInterpolation','queueInterpolatedPointerMove','tickPointerInterpolation','emitPointerMovement','postPointerMove','commitPadPress','postMouseEdge','transition'].map(method).join('\n')}
 init(){motionFilter.path = .direct}
}
func p(_ x:Double,_ y:Double=100)->CGPoint {CGPoint(x:x,y:y)}
// Real default-off path: immediate, separate moves; no timer or future endpoint.
let off=Harness();off.hasPointerOutputInterpolation=false;Harness.events=[]
_=off.postPointerMove(dx:5,dy:0,from:p(100));_=off.postPointerMove(dx:-3,dy:0,from:p(105))
precondition(Harness.events.map{$0.to} == [p(105),p(102)] && off.pointerInterpolationTimer == nil)
// A ramp emits whole-count relative steps and reaches exactly the measured endpoint.
let h=Harness();Harness.events=[]
_=h.queueInterpolatedPointerMove(dx:11,dy:-7,now:0)
precondition(Harness.events.isEmpty && h.pointerInterpolationTimer != nil)
h.tickPointerInterpolation(now:0.001);h.tickPointerInterpolation(now:0.002)
precondition(Harness.events.map{$0.to} == [p(105,97),p(111,93)])
precondition(Harness.events.reduce(0){$0+Int(($1.to.x-$1.from.x).rounded())} == 11)
precondition(h.pointerInterpolationTimer == nil && !h.pointerInterpolation.pending)
// Separate receive turns retain each fresh delta exactly once before a tick.
let burst=Harness();Harness.events=[]
_=burst.queueInterpolatedPointerMove(dx:10,dy:0,now:0)
burst.deliveryPoint=nil
_=burst.queueInterpolatedPointerMove(dx:6,dy:0,now:0.0005)
burst.tickPointerInterpolation(now:0.0015)
_=burst.queueInterpolatedPointerMove(dx:-4,dy:0,now:0.0018)
burst.tickPointerInterpolation(now:0.003)
precondition(Harness.events.last?.to == p(112), "fresh reversal accumulated once")
precondition(!burst.pointerInterpolation.pending, "retargeting never extends the original 3 ms bound")
// Late callback discards debt; a later reading starts from actual output.
let late=Harness();Harness.events=[]
_=late.queueInterpolatedPointerMove(dx:40,dy:0,now:0)
late.tickPointerInterpolation(now:0.0031)
precondition(Harness.events.isEmpty && late.pointerInterpolationTimer == nil)
_=late.queueInterpolatedPointerMove(dx:2,dy:0,now:1)
late.tickPointerInterpolation(now:1.0021)
precondition(Harness.events.last?.to == p(102))
// Late reading before a timer also discards the old unfinished target.
let expired=Harness();Harness.events=[]
_=expired.queueInterpolatedPointerMove(dx:50,dy:0,now:0)
_=expired.queueInterpolatedPointerMove(dx:3,dy:0,now:0.004)
expired.tickPointerInterpolation(now:0.0061)
precondition(Harness.events.last?.to == p(103))
// Click edges use the actually emitted point, cancel pending motion, retain drag.
let edge=Harness();Harness.events=[]
_=edge.queueInterpolatedPointerMove(dx:10,dy:0,now:0)
edge.tickPointerInterpolation(now:0.001)
edge.transition(to:1,at:p(110))
edge.tickPointerInterpolation(now:0.002)
precondition(Harness.events.map{$0.kind} == ["move","down"] && Harness.events.last?.to == p(105))
_=edge.queueInterpolatedPointerMove(dx:8,dy:0,now:1)
edge.tickPointerInterpolation(now:1.0011)
edge.transition(to:0,at:p(113))
edge.tickPointerInterpolation(now:1.002)
precondition(Array(Harness.events.suffix(2)).map{$0.kind} == ["drag","up"] && Harness.events.last?.to == p(109))
// A pending interpolation can neither move the accepted physical tap
// nor play its residual motion after both click edges. — GPT-6.3 Astra
let aimed=Harness();Harness.events=[]
aimed.heldScroll.clickAtPress=true
aimed.heldScroll.begin(now:0,hasContextualMouseHold:true)
_=aimed.queueInterpolatedPointerMove(dx:10,dy:0,now:0)
aimed.tickPointerInterpolation(now:0.001)
aimed.transition(to:1,at:p(100),op1Tap:true)
aimed.transition(to:0,at:p(100),op1Tap:true)
aimed.tickPointerInterpolation(now:0.005)
precondition(Harness.events.map{$0.kind} == ["move","down","up"])
precondition(Harness.events.suffix(2).allSatisfy{$0.to == p(100)})
// Native gates cancel instead of replaying when reopened; no idle timer survives.
for gate in 0..<6 {
 let g=Harness();Harness.events=[]
 _=g.queueInterpolatedPointerMove(dx:30,dy:0,now:0)
 switch gate {
 case 0:g.ready=false
 case 1:g.restoring=true
 case 2:g.scrollActive=true
 case 3:g.recordingPointerPaused=true
 case 4:g.hasPointerOutputInterpolation=false
 default:g.external=p(700)
 }
 g.tickPointerInterpolation(now:0.001)
 precondition(Harness.events.isEmpty && !g.pointerInterpolation.pending && g.pointerInterpolationTimer == nil)
}
let widgets=Harness();Harness.events=[]
widgets.hudSession=true;widgets.hudButtonHeld=true
widgets.hudActive=true;widgets.recording.isRecording=true;widgets.debugControlFlags[.agentFlowCircling]=true
widgets.pointerInputPolicy.requiresTouch=true;widgets.pointerInputPolicy.observe("in D4=1:1",at:0)
_=widgets.queueInterpolatedPointerMove(dx:8,dy:0,now:0);widgets.tickPointerInterpolation(now:0.002)
precondition(Harness.events.last?.to==p(108),"held widgets HUD does not suppress touch pointing")
precondition(widgets.circling.points.last == p(108),"actual pointing still counts in a held HUD")
for block in 0...9 {
 let live=Harness()
 live.hudSession=true;live.hudActive=true;live.hudButtonHeld=true
 live.recording.isRecording=true;live.debugControlFlags[.agentFlowCircling]=true
 live.emitPointerMovement(from:p(104),to:p(106))
 live.emitPointerMovement(from:p(106),to:p(106))
 precondition(live.circling.points == [p(106)])
 switch block {
 case 0: live.circling.acceptsHUDPointer=false
 case 1: live.debugControlFlags[.agentFlowCircling]=false
 case 2: live.recording.isRecording=false
 case 3: live.pointerInHUD=true
 case 4: live.pointerRouter.mouseButtonHeld=true
 case 5: live.selectedReviewMode="review"
 case 6: live.hasPointerPlayback=true
 case 7: live.scrollActive=true
 case 8: live.trailAllowed=false
 default: live.buttons=1
 }
 live.emitPointerMovement(from:p(106),to:p(108))
 precondition(live.circling.points.isEmpty,"clip an incomplete gesture on an ineligible event")
}
for control in [false,true] {
 let menu=Harness();Harness.events=[]
 menu.hudSession=true;menu.hasPointerDuringHUD=false
 menu.pointerInputPolicy.requiresTouch=true;menu.pointerInputPolicy.parkedHUD=true
 menu.pointerInputPolicy.touchAfterRelease=control
 menu.pointerInputPolicy.observe("in D4=1:1",at:0)
 _=menu.queueInterpolatedPointerMove(dx:8,dy:0,now:0);menu.tickPointerInterpolation(now:0.002)
 precondition(control ? Harness.events.isEmpty : Harness.events.last?.to==p(108))
}
for held in [false,true] {
 let live=Harness();Harness.events=[]
 live.recording.isRecording=true;live.debugControlFlags[.agentFlowCircling]=true
 live.hudActive=true;live.hudSession=true;live.hudButtonHeld=held
 live.pointerInputPolicy.requiresTouch=true;live.hasPointerOutputInterpolation=false
 let now=ProcessInfo.processInfo.systemUptime
 live.pointerInputPolicy.observe("in D4=1:1",at:now)
 _=live.postPointerMove(dx:8,dy:0,from:p(100))
 precondition(Harness.events.last?.to==p(108) && live.circling.points==[p(108)])
 live.pointerInputPolicy.parkedHUD=true;live.pointerInputPolicy.touchAfterRelease=true
 _=live.postPointerMove(dx:15,dy:0,from:p(108))
 precondition(Harness.events.count==1 && live.circling.points==[p(108)])
}
let touch=Harness();Harness.events=[]
touch.pointerInputPolicy.requiresTouch=true;touch.pointerInputPolicy.observe("in D4=1:1",at:0)
_=touch.queueInterpolatedPointerMove(dx:15,dy:0,now:0)
touch.pointerInputPolicy.observe("in D4=0:2",at:0.0005)
touch.tickPointerInterpolation(now:0.001)
precondition(Harness.events.isEmpty && !touch.pointerInterpolation.pending)
// Pure core: button mismatch, NaN, explicit cancellation, no pending movement.
var core=WandPointerInterpolation()
core.enqueue(from:p(100),target:p(110),buttons:0,now:0)
precondition(core.next(at:0.001,buttons:1) == nil && !core.pending)
core.enqueue(from:p(100),target:p(110),buttons:0,now:Double.nan)
precondition(!core.pending)
core.enqueue(from:p(100),target:p(110),buttons:0,now:0);core.cancel()
precondition(core.next(at:0.001,buttons:0) == nil)
// Compare the physical run against real posts, including a held second
// press. No preview, duplicate on release or additional native event. — GPT-6.3 Astra
final class ClickWitness:WandPointerFeedback {
 var counts=[Int64]()
 func click(at point:CGPoint,count:Int64,tap:Bool) {
  precondition(Harness.events.last?.kind=="down" && Harness.counts.last==count)
  counts.append(!tap && count==1 ? -1 : count)
 }
 func move(to point:CGPoint,dragging:Bool,selectionOrigin:CGPoint?){}
 func endSelection(){}
 func scroll(at point:CGPoint,x:Double,y:Double){}
 func endScrollFeedback(){}
 func reset(){}
}
let witness=ClickWitness(),sequence=Harness()
WandPointerEffects.sink=witness
Harness.events=[];Harness.testsCounts=true
func press(_ down:Bool,_ time:Double,_ event:Int?,_ tap:Bool=false,lifted:Bool=true,x:Double=100,travel:Double=0) {
 sequence.nativeClicks.beginEdge(down:down,now:time,travel:travel,padLifted:lifted)
 if let event {sequence.transition(to:event,at:p(x),op1Tap:tap)}
 if tap {sequence.transition(to:0,at:p(x),op1Tap:true)}
 sequence.nativeClicks.endEdge()
}
press(true,0,nil)
precondition(witness.counts.isEmpty)
press(false,0.06,1,true)
press(true,0.12,1)
precondition(witness.counts==[1,2] && sequence.buttons==1)
press(false,0.19,0)
press(true,0.25,1)
precondition(witness.counts==[1,2,3] && sequence.buttons==1)
press(false,0.35,0)
precondition(Harness.counts==[1,1,2,2,3,3])
press(true,0.43,nil);press(false,0.6,nil)
press(true,0.7,1);press(false,0.9,0)
precondition(witness.counts==[1,2,3] && Harness.counts.suffix(2)==[1,1])
func beginRun(lifted:Bool=false) {
 sequence.nativeClicks.cancel()
 Harness.events=[];Harness.counts=[];witness.counts=[]
 press(true,0,nil,lifted:lifted);press(false,0.085,1,true,lifted:lifted)
 precondition(witness.counts==[1])
}
for lifted in [false,true] {
 beginRun(lifted:lifted)
 sequence.heldScroll.begin(now:0.185,hasNativeMouseDrag:true)
 press(true,0.185,1,lifted:lifted)
 precondition(sequence.buttons==1 && witness.counts==(lifted ? [1,2]:[1,-1]) && Harness.events.count==3)
 press(false,0.27,0,lifted:lifted)
 sequence.heldScroll.reset()
 press(true,0.37,nil,lifted:lifted);press(false,0.455,1,true,lifted:lifted)
 precondition(witness.counts==(lifted ? [1,2,3]:[1,-1,3]) && Harness.events.count==6)
 precondition(Harness.counts == (lifted ? [1,1,2,2,3,3] : [1,1,1,1,3,3]))
}
for (gap,x) in [(0.01,100.0),(0.31,100),(0.1,105)] {
 beginRun()
 press(true,0.085+gap,nil,lifted:false,x:x)
 press(false,0.17+gap,1,true,lifted:false,x:x)
 precondition(witness.counts==[1,1] && Harness.counts==[1,1,1,1])
}
beginRun()
sequence.heldScroll.begin(now:0.185,hasNativeMouseDrag:true)
press(true,0.185,1,lifted:false)
press(false,0.27,0,lifted:false,travel:6)
press(true,0.37,nil,lifted:false);press(false,0.455,1,true,lifted:false)
precondition(witness.counts==[1,-1,1] && Harness.counts==[1,1,1,1,1,1])
beginRun()
Harness.failNextButton=true
press(true,0.185,1,lifted:false);press(false,0.27,0,lifted:false)
precondition(witness.counts==[1])

// Replay the receiver's real button transition, movement and timer against
// inert posts. Count only what an app receives, including each up edge.
sequence.pointerInputPolicy.hasNativeMouseDrag=true
sequence.hasContextualMouseHold=true
sequence.hasPointerOutputInterpolation=false
sequence.pointerOrigin=WandPointerOrigin()
func second(_ gap:Double=0.1,on:Bool=true,contact:Bool=true,lifted:Bool=false) -> Double {
 sequence.heldScroll.reset()
 sequence.nativeClicks.onPadDoubleClick=on
 sequence.nativeClicks.cancel()
 Harness.events=[];Harness.counts=[];witness.counts=[]
 sequence.nativeClicks.beginEdge(down:true,now:1,travel:0,padLifted:lifted,padTouched:contact)
 sequence.nativeClicks.endEdge()
 sequence.nativeClicks.beginEdge(down:false,now:1.085,travel:0,padLifted:lifted,padTouched:contact)
 sequence.transition(to:1,at:p(100),op1Tap:true)
 sequence.transition(to:0,at:p(100),op1Tap:true)
 sequence.nativeClicks.endEdge()
 precondition(Harness.counts==[1,1])
 let at=1.085+gap
 sequence.heldScroll.begin(now:at,hasNativeMouseDrag:true)
 sequence.nativeClicks.beginEdge(down:true,now:at,travel:0,padLifted:lifted,padTouched:contact)
 sequence.transition(to:1,at:p(100))
 sequence.nativeClicks.endEdge()
 return at
}
func up(_ end:Double,at x:Double=100,travel:Double=0) {
 sequence.nativeClicks.beginEdge(down:false,now:end,travel:travel,padTouched:true)
 sequence.transition(to:0,at:p(x))
 sequence.nativeClicks.endEdge()
 precondition(sequence.buttons==0 && sequence.nativeClicks.pending == nil)
}
for gap in [0.031,0.100,0.299] {
 let t=second(gap)
 precondition(sequence.buttons==1 && Harness.counts==[1,1] && witness.counts==[1])
 up(t+0.219)
 precondition(Harness.counts==[1,1,2,2] && witness.counts==[1,2])
 press(true,t+0.31,nil,lifted:false);press(false,t+0.395,1,true,lifted:false)
 precondition(Harness.counts==[1,1,2,2,3,3])
}
for gap in [0.01,0.301] {
 let t=second(gap)
 precondition(Harness.counts==[1,1,1])
 up(t+0.03)
 precondition(Harness.counts==[1,1,1,1])
}
for direction in [-1,1] {
 let t=second()
 let first=sequence.postPointerMove(dx:direction,dy:0,from:p(100))
 let end=sequence.postPointerMove(dx:-direction,dy:0,from:first)
 up(t+0.060,travel:2)
 precondition(end==p(100) && first==p(100+Double(direction)))
 precondition(Harness.events.map{$0.kind}==["down","up","down","drag","drag","up"])
 precondition(Harness.events[2].from==p(100) && Harness.events[3].to==first)
 precondition(Harness.counts==[1,1,1,1] && witness.counts==[1,-1])
}
for (on,pad,lifted) in [(false,true,false),(true,false,false),(true,false,true)] {
 let t=second(on:on,contact:pad,lifted:lifted)
 let c:Int64=lifted ? 2:1
 precondition(Harness.counts==[1,1,c])
 up(t+0.08)
 precondition(Harness.counts==[1,1,c,c])
}
let heldTime=second()
precondition(Harness.counts==[1,1])
WandRunLoop.last!.fire()
precondition(Harness.counts==[1,1,1])
up(heldTime+0.34)
precondition(Harness.counts==[1,1,1,1])
for duration in [0.22,0.35] {
 let t=second()
 up(t+duration)
 precondition(Harness.counts==[1,1,1,1])
}
let tBeforeCancel=second()
let oldTimer=WandRunLoop.last!
sequence.nativeClicks.cancel()
up(tBeforeCancel+0.05)
precondition(Harness.counts==[1,1])
let tAfterCancel=second(0.19)
oldTimer.fire()
precondition(Harness.counts==[1,1])
up(tAfterCancel+0.05)
precondition(Harness.counts==[1,1,2,2])
_=second()
sequence.transition(to:0,at:p(100))
precondition(Harness.counts==[1,1] && sequence.nativeClicks.pending == nil)
for timer in [false,true] {
 let t=second()
 Harness.failNextButton=true
 if timer {WandRunLoop.last!.fire()}
 precondition(sequence.postPointerMove(dx:1,dy:0,from:p(100))==p(100))
 up(t+0.3)
 precondition(Harness.counts==[1,1] && Harness.events.map{$0.kind}==["down","up"])
}
let failed=second()
Harness.failNextButton=true
up(failed+0.070)
precondition(Harness.counts==[1,1])

WandPointerEffects.sink=nil
print("PASS: default off, exact deltas, retargeting bound, stale discard, native click/drag, guards and cancellation")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-interpolation-'));
 try {
  writeFileSync(join(dir,'main.swift'),code);
  const S=name=>fileURLToPath(new URL('../receiver/Sources/'+name,import.meta.url));
  const result=spawnSync('swiftc',['-Onone',S('WandPointerInterpolation.swift'),S('WandClickAim.swift'),S('WandPointerControl.swift'),S('WandPointerInputPolicy.swift'),S('WandActionPause.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr+'\n'+code.split('\n').map((line,index)=>`${index+1}: ${line}`).filter((_,index)=>index>=150&&index<180).join('\n'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
