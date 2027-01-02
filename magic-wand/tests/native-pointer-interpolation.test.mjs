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
 let touchRecenter=WandRecenterGesture();var rawLastSample=0.0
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
 ${['cancelPointerInterpolation','queueInterpolatedPointerMove','tickPointerInterpolation','emitPointerMovement','postPointerMove','deliverPointerStep','commitPadPress','postMouseEdge','transition'].map(method).join('\n')}
 init(){motionFilter.path = .direct}
}
func p(_ x:Double,_ y:Double=100)->CGPoint {CGPoint(x:x,y:y)}
// Real default-off path: immediate, separate moves; no timer or future endpoint.
// Use the real post-filter route to check the visible jolt separately
// from what the detector receives. No later replay or unpaired steps.
do {
    func land(_ soft:Bool,_ held:Bool=false)->[Double] {
        let hand=Harness();hand.hasPointerOutputInterpolation=false
        let g=hand.touchRecenter;g.ignoreMovingTouches=true;g.allowTapRebound=true
        g.recognizesTapPair=true;g.acceptsLargerKnocks=soft
        hand.pointerInputPolicy.jolts.enabled=true
        hand.pointerInputPolicy.touchPin="D7"
        hand.pointerInputPolicy.requiresTouch=true
        _=hand.pointerInputPolicy.observe("in D7=0:0 t7=0",at:0)
        var reach=[Double]()
        let base=ProcessInfo.processInfo.systemUptime-1
        for phase in [1,2] {
            var point=p(100),peak=0.0
            let time=1+Double(phase)*0.16
            _=hand.pointerInputPolicy.observe("in D7=1:"+String(2*phase-1)+" t7="+String(Int(time*1000)),at:base+time-1)
            precondition(!g.edge(down:true,now:time,touchOnly:true))
            if held && phase==2 {g.cancel()}
            for (i,d) in [(16,2),(18,12),(14,5),(-7,-15),(-26,-5),(-12,0)].enumerated(){
                hand.rawLastSample=base+time-1+0.006*Double(i+1)
                point=hand.postPointerMove(dx:d.0,dy:d.1,from:point)
                peak=max(peak,abs(point.x-100))
            }
            reach.append(peak)
            _=hand.pointerInputPolicy.observe("in D7=0:"+String(2*phase)+" t7="+String(Int(time*1000)+107),at:base+time-1+0.107)
            let result=g.edge(down:false,now:time+0.107,touchOnly:true)
            precondition(result==(phase==2 && soft && !held),"unexpected tap "+String(phase)+" soft "+String(soft)+" held "+String(held))
        }
        return reach
    }
    let previous=land(false),latest=land(true)
    precondition(previous[0]==48 && latest[0]==48 && latest[1]>0 && latest[1]<20,"peak "+String(describing:previous)+" "+String(describing:latest))
    precondition(land(true,true)==previous,"cancel must restore the unmodified motion")
}
// V6 through the same route. Every reading of a touch arrives in one batch,
// so only the Wand's own times can space them.
do {
    typealias Readings=[(Double,Int,Int)] // ms after landing, x, y
    func play(_ touches:[Readings],latest:Bool=true,matching:Bool=false,baseline:Bool=false,from start:CGPoint=p(500,500))->[(end:CGPoint,peak:Double,hit:Bool)] {
        let hand=Harness();hand.hasPointerOutputInterpolation=false
        let g=hand.touchRecenter;g.ignoreMovingTouches=true;g.allowTapRebound=true
        g.recognizesTapPair=true;g.acceptsLargerKnocks=true;g.judgesDirection=latest
        if matching || baseline {
            g.ignoreMovingTouches=matching;g.allowTapRebound=false;g.recognizesTapPair=false
            g.acceptsLargerKnocks=false;g.judgesDirection=false;g.requiresMatchingSweeps=matching
        }
        hand.pointerInputPolicy.jolts.enabled=true
        hand.pointerInputPolicy.touchPin="D7"
        hand.pointerInputPolicy.requiresTouch=true
        _=hand.pointerInputPolicy.observe("in D7=0:0 t7=0",at:0)
        var results=[(end:CGPoint,peak:Double,hit:Bool)]()
        for (i,readings) in touches.enumerated() {
            let ms=1000+160*i,now=ProcessInfo.processInfo.systemUptime
            _=hand.pointerInputPolicy.observe("in D7=1:"+String(2*i+1)+" t7="+String(ms),at:now)
            _=g.edge(down:true,now:Double(ms)/1000,touchOnly:true)
            var point=start,peak=0.0
            for (age,x,y) in readings {
                hand.rawLastSample=now+age/1000
                point=hand.postPointerMove(dx:x,dy:y,from:point)
                peak=max(peak,hypot(Double(point.x-start.x),Double(point.y-start.y)))
            }
            _=hand.pointerInputPolicy.observe("in D7=0:"+String(2*i+2)+" t7="+String(ms+93),at:ProcessInfo.processInfo.systemUptime)
            let hit=g.edge(down:false,now:Double(ms+93)/1000,touchOnly:true)
            results.append((end:point,peak:peak,hit:hit))
        }
        return results
    }
    // The landing guard hides the dip. Its spring back must not then throw
    // the pointer upward by the same amount.
    let dip:Readings=[(4,1,32),(10,0,29),(18,2,-24),(25,-1,-27),(35,-2,-9)]
    // V7 sees the ordinary processed motion, just before clipping, with the
    // same displayed steps as V1. No second-touch speed cap or held steps.
    let swing:Readings=[(8,6,0),(21,4,0),(38,5,-1),(55,7,0),(72,5,0),(86,5,0)]
    let reverse=swing.map{($0.0,-$0.1,$0.2)}
    for pair in [[dip,dip],[swing,dip],[dip,swing],[swing,reverse],[swing,swing]] {
        let old=play(pair,baseline:true), latest=play(pair,matching:true)
        precondition(old.last!.hit)
        for (a,b) in zip(old,latest) {
            precondition(a.end==b.end && a.peak==b.peak)
        }
        let repeated=pair.allSatisfy{$0.first?.1==6}
        precondition(latest.last!.hit != repeated)
    }

    let dips=play([dip,dip])
    precondition(dips.map{$0.hit}==[false,true])
    for touch in dips {precondition(abs(touch.end.y-500)<=1 && abs(touch.end.x-500)<=1 && touch.peak<=3,"dip "+String(describing:touch))}
    precondition(play([dip],latest:false)[0].end.y==440,"V5 comparison")
    // A whole downward stroke in one batch keeps everything after 16 ms, and
    // counts as the stroke it is even where the guard hid its start.
    let down:Readings=[(4,1,32),(10,0,29),(21,2,28),(33,0,24),(50,1,30),(78,0,17)]
    let sweeps=play([down,down])
    precondition(sweeps.allSatisfy{!$0.hit && $0.end.y==599},"sweep "+String(describing:sweeps))
    // The first knock is untouched. The second reaches less than half as far
    // and still finishes exactly where the hand did.
    let knock:Readings=[(6,16,2),(12,18,12),(18,14,5),(24,-7,-15),(30,-26,-5),(36,-12,0)]
    let taps=play([knock,knock])
    precondition(taps.map{$0.hit}==[false,true])
    precondition(taps.allSatisfy{$0.end==p(503,499)},"ends "+String(describing:taps))
    precondition(taps[0].peak>51 && taps[1].peak<25,"peaks "+String(describing:taps))
    // A real stroke straight after a knock loses at most 30 points of 105.
    let stroke:Readings=[(5,32,8),(11,21,3),(22,17,2),(34,15,1),(46,10,0),(58,6,0),(68,4,0)]
    let mixed=play([knock,stroke])
    precondition(!mixed[1].hit && mixed[1].end.x>=574,"stroke "+String(describing:mixed))
    // Regrips lose nothing, and pushing against a display edge is still travel.
    precondition(play([stroke,stroke]).allSatisfy{!$0.hit && $0.end==p(605,514)},"regrips stay exact")
    precondition(play([stroke,stroke],from:p(999,500)).allSatisfy{!$0.hit},"display edge")
    // Sideways regrips with an upward jolt keep every point, on both touches.
    let regrip:Readings=[(9,6,-40),(18,6,-35),(27,6,-5),(36,6,25),(45,6,35),(54,6,12),(63,6,0),(72,6,0)]
    let regrips=play([regrip,regrip])
    precondition(regrips.allSatisfy{!$0.hit && $0.end==p(548,492)},"jolted regrips "+String(describing:regrips))
}
// A regrip must leave both the arrival point and the event sequence intact.
for leg in [0,1] {
 let hand=Harness()
 hand.hasPointerOutputInterpolation=false
 hand.touchRecenter.ignoreMovingTouches=true
 Harness.events=[]
 for phase in [0,1] {
  let t=Double(phase)*0.15
  precondition(!hand.touchRecenter.edge(down:true,now:t,touchOnly:true))
  if phase==leg {
   let to=hand.postPointerMove(dx:3,dy:0,from:p(100))
   _=hand.postPointerMove(dx:-3,dy:0,from:to)
  }
  precondition(!hand.touchRecenter.edge(down:false,now:t+0.1,touchOnly:true))
 }
 precondition(Harness.events.map{$0.to} == [p(103),p(100)])
}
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
 precondition(live.senseLink?.posts==1 && live.pointerEventsPosted==1)
 live.emitPointerMovement(from:p(106),to:p(106))
 precondition(live.circling.points == [p(106)])
 precondition(live.senseLink?.posts==2 && live.pointerEventsPosted==2)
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
 func scroll(_ output:WandScrollOutput){}
 func endScrollFeedback(){}
 func mousePressed(){}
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
func second(_ gap:Double=0.1,on:Bool=true,contact:Bool=true,lifted:Bool=false,base:Double=1) -> Double {
 sequence.heldScroll.reset()
 sequence.nativeClicks.onPadDoubleClick=on
 sequence.nativeClicks.cancel()
 Harness.events=[];Harness.counts=[];witness.counts=[]
 sequence.nativeClicks.beginEdge(down:true,now:base,travel:0,padLifted:lifted,padTouched:contact)
 sequence.nativeClicks.endEdge()
 sequence.nativeClicks.beginEdge(down:false,now:base+0.085,travel:0,padLifted:lifted,padTouched:contact)
 sequence.transition(to:1,at:p(100),op1Tap:true)
 sequence.transition(to:0,at:p(100),op1Tap:true)
 sequence.nativeClicks.endEdge()
 precondition(Harness.counts==[1,1])
 let at=base+0.085+gap
 sequence.heldScroll.begin(now:at,hasNativeMouseDrag:true)
 sequence.nativeClicks.beginEdge(down:true,now:at,travel:0,padLifted:lifted,padTouched:contact)
 sequence.transition(to:1,at:p(100))
 sequence.nativeClicks.endEdge()
 return at
}
func up(_ end:Double,at x:Double=100,y:Double=100,travel:Double=0) {
 sequence.nativeClicks.beginEdge(down:false,now:end,travel:travel,padTouched:true)
 sequence.transition(to:0,at:p(x,y))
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

// Ethan's hand jolts on the second click. With guardPressJolt on, a small net
// step on the unposted press posts nothing, so a quick release is still the
// double click. Synthetic edges only: a press dated ahead of the real clock
// is always inside its tap window, and one dated at 1 is always past it.
precondition(!sequence.nativeClicks.guardPressJolt,"a bare recogniser waits for its settings")
let ahead=ProcessInfo.processInfo.systemUptime+100
func guarded(_ base:Double=ahead,contact:Bool=true,lifted:Bool=false) -> Double {
 sequence.nativeClicks.guardPressJolt=true
 sequence.pointerOrigin=WandPointerOrigin()
 return second(contact:contact,lifted:lifted,base:base)
}
func kinds() -> [String] {Harness.events.map{$0.kind}}
// A dip, a sideways nudge and the kick back. Nothing moves and the run goes on to three.
var jt=guarded()
let travelBefore=sequence.pointerTravel
precondition(sequence.postPointerMove(dx:0,dy:2,from:p(100))==p(100))
precondition(sequence.postPointerMove(dx:1,dy:0,from:p(100))==p(100))
precondition(sequence.postPointerMove(dx:0,dy:-3,from:p(100))==p(100))
precondition(kinds()==["down","up"] && sequence.nativeClicks.pending != nil && sequence.pointerTravel==travelBefore)
up(jt+0.09)
precondition(Harness.counts==[1,1,2,2] && witness.counts==[1,2] && kinds()==["down","up","down","up"])
precondition(Harness.events.allSatisfy{$0.to==p(100)},"both clicks land on the original point")
press(true,jt+0.19,nil,lifted:false);press(false,jt+0.275,1,true,lifted:false)
precondition(Harness.counts==[1,1,2,2,3,3])
// The allowance is net distance in any direction, up to and including its edge.
for (x,y) in [(3,0),(0,-3),(-2,2)] {
 jt=guarded()
 precondition(sequence.postPointerMove(dx:x,dy:y,from:p(100))==p(100) && kinds()==["down","up"])
 up(jt+0.12)
 precondition(Harness.counts==[1,1,2,2] && witness.counts==[1,2])
}
// Genuine movement after a steady first click: one report beyond the
// allowance is a drag at once, from the original point, with nothing held.
for (x,y) in [(4,0),(-3,1),(0,-9)] {
 jt=guarded()
 let to=sequence.postPointerMove(dx:x,dy:y,from:p(100))
 precondition(to==p(100+Double(x),100+Double(y)))
 precondition(kinds()==["down","up","down","drag"] && Harness.events[2].to==p(100))
 precondition(Harness.events[3].from==p(100) && Harness.events[3].to==to)
 precondition(Harness.counts==[1,1,1] && witness.counts==[1,-1] && sequence.nativeClicks.pending == nil)
 up(jt+0.15,at:100+Double(x),y:100+Double(y),travel:Double(abs(x)+abs(y)))
 precondition(Harness.counts==[1,1,1,1])
}
// V3 gives just an abrupt 4–8 point displacement one short chance
// to return. Drive the real motion, transition, timer and release route.
sequence.nativeClicks.settlePressJump=true
for (dx,dy) in [(4,0),(-8,0),(0,-5),(-3,4),(0,8)] {
 jt=guarded()
 let stationary=WandRunLoop.last!
 let began=ProcessInfo.processInfo.systemUptime
 precondition(sequence.postPointerMove(dx:dx,dy:dy,from:p(100))==p(100))
 let settle=WandRunLoop.last!
 let until=sequence.nativeClicks.pending!.settleAt!
 precondition(stationary !== settle && until>=began+0.01999 && until<=ProcessInfo.processInfo.systemUptime+0.02001)
 precondition(sequence.postPointerMove(dx:-dx+1,dy:-dy+1,from:p(100))==p(100))
 settle.fire()
 precondition(kinds()==["down","up"])
 up(jt+0.122)
 stationary.fire()
 precondition(Harness.counts==[1,1,2,2] && witness.counts==[1,2])
}
// A release wins even when it beats the settle callback. No pending movement
// can follow the up or be inherited by the next click.
jt=guarded()
_=sequence.postPointerMove(dx:6,dy:0,from:p(100))
let releasedJumpTimer=WandRunLoop.last!
up(jt+0.106)
precondition(Harness.counts==[1,1,2,2])
jt=guarded(ahead+1)
_=sequence.postPointerMove(dx:6,dy:0,from:p(100))
releasedJumpTimer.fire()
precondition(kinds()==["down","up"])
let settle=WandRunLoop.last!
settle.fire()
precondition(kinds()==["down","up","down","drag"] && Harness.events[2].to==p(100) && Harness.events[3].to==p(106))
up(jt+0.162,at:106,travel:6)
precondition(Harness.counts==[1,1,1,1])
// Continued movement straight or round a corner, slow travel, and a
// decisive initial step are delivered in full without waiting for a timer.
for (dx,dy,x,y) in [(4,0,1,0),(0,-6,2,0),(2,0,2,0),(1,0,5,0),(0,0,0,9)] {
 jt=guarded()
 if dx != 0 || dy != 0 {precondition(sequence.postPointerMove(dx:dx,dy:dy,from:p(100))==p(100))}
 let t=WandRunLoop.last!
 let end=sequence.postPointerMove(dx:x,dy:y,from:p(100))
 precondition(end==p(100+Double(dx+x),100+Double(dy+y)))
 t.fire()
 precondition(kinds()==["down","up","down","drag"] && Harness.events[3].from==p(100) && Harness.events[3].to==end)
 up(jt+0.12,at:end.x,y:end.y,travel:6)
 precondition(Harness.counts==[1,1,1,1])
}
jt=guarded()
_=sequence.postPointerMove(dx:-5,dy:0,from:p(100))
sequence.nativeClicks.cancel()
WandRunLoop.last!.fire()
up(jt+0.15)
precondition(Harness.counts==[1,1])
jt=guarded()
var clocked=sequence.nativeClicks
precondition(clocked.padTravel(dx:4,dy:0,at:jt+0.211)==nil && clocked.pending?.settleAt==clocked.pending?.deadline)
precondition(clocked.padTravel(dx:1,dy:0,at:jt+0.220)!.dx==1)
up(jt+0.227)
precondition(Harness.counts==[1,1,1,1])
sequence.nativeClicks.settlePressJump=false
// A deliberate drag built from single points keeps its anchor and loses
// none of its travel. Everything after it is immediate.
jt=guarded()
var spot=p(100)
let slowBefore=sequence.pointerTravel
for step in 1...4 {
 spot=sequence.postPointerMove(dx:1,dy:0,from:spot)
 precondition(spot==(step<4 ? p(100):p(104)))
}
precondition(kinds()==["down","up","down","drag"] && Harness.events[2].to==p(100))
precondition(Harness.events[3].from==p(100) && Harness.events[3].to==p(104))
spot=sequence.postPointerMove(dx:1,dy:0,from:spot)
precondition(spot==p(105) && Harness.events.count==5 && sequence.pointerTravel==slowBefore+5)
up(jt+0.2,at:105,travel:5)
precondition(Harness.counts==[1,1,1,1] && witness.counts==[1,-1])
// A jolt and then a hold: the existing timer presses at the original
// point. Held travel is discarded, never replayed into the drag.
jt=guarded()
precondition(sequence.postPointerMove(dx:0,dy:2,from:p(100))==p(100))
WandRunLoop.last!.fire()
precondition(Harness.counts==[1,1,1] && kinds()==["down","up","down"] && Harness.events[2].to==p(100))
precondition(sequence.postPointerMove(dx:0,dy:2,from:p(100))==p(100,102))
up(jt+0.4,y:102,travel:2)
precondition(Harness.counts==[1,1,1,1] && witness.counts==[1,-1])
// Same short jolt, opposite sides of the existing stationary deadline.
for (elapsed, count) in [(0.164, Int64(2)),(0.227, Int64(1))] {
 jt=guarded()
 for (dx,dy) in [(1,0),(0,2),(-2,-1),(1,-1)] {
     precondition(sequence.postPointerMove(dx:dx,dy:dy,from:p(100))==p(100))
 }
 up(jt+elapsed)
 precondition(Harness.counts==[1,1,count,count] && kinds()==["down","up","down","up"])
}
// Exiting diagonally starts the drag. Returning to the anchor cannot
// turn it back into a double-click.
jt=guarded()
precondition(sequence.postPointerMove(dx:-2,dy:-2,from:p(100))==p(100))
precondition(sequence.postPointerMove(dx:-1,dy:0,from:p(100))==p(97,98))
precondition(sequence.postPointerMove(dx:3,dy:2,from:p(97,98))==p(100))
up(jt+0.12,travel:7.22)
precondition(Harness.counts==[1,1,1,1] && kinds()==["down","up","down","drag","drag","up"])
// The tap window is unchanged. A held jolt released at the deadline is one
// ordinary click, and a step after the deadline counts even if the timer is late.
jt=guarded()
precondition(sequence.postPointerMove(dx:2,dy:0,from:p(100))==p(100))
up(jt+0.22)
precondition(Harness.counts==[1,1,1,1] && Harness.events.allSatisfy{$0.to==p(100)})
jt=guarded(1)
precondition(sequence.postPointerMove(dx:1,dy:0,from:p(100))==p(101) && kinds()==["down","up","down","drag"])
up(jt+0.3,at:101,travel:1)
precondition(Harness.counts==[1,1,1,1])
// Off is the earlier rule inside the same window. Switching off during a
// press forgets what was held instead of releasing it.
sequence.nativeClicks.guardPressJolt=false
sequence.pointerOrigin=WandPointerOrigin()
jt=second(base:ahead)
precondition(sequence.postPointerMove(dx:0,dy:1,from:p(100))==p(100,101) && Harness.counts==[1,1,1])
up(jt+0.06,y:101,travel:1)
precondition(Harness.counts==[1,1,1,1])
jt=guarded()
precondition(sequence.postPointerMove(dx:0,dy:2,from:p(100))==p(100))
sequence.nativeClicks.guardPressJolt=false
precondition(sequence.nativeClicks.pending != nil && Harness.counts==[1,1])
precondition(sequence.postPointerMove(dx:1,dy:0,from:p(100))==p(101))
up(jt+0.1,at:101,travel:1)
precondition(Harness.counts==[1,1,1,1])
// A cancelled press posts nothing however far it then moves, and the next
// press starts with no travel from it.
jt=guarded()
precondition(sequence.postPointerMove(dx:0,dy:3,from:p(100))==p(100))
sequence.nativeClicks.cancel()
precondition(sequence.postPointerMove(dx:0,dy:3,from:p(100))==p(100) && sequence.postPointerMove(dx:9,dy:0,from:p(100))==p(100))
up(jt+0.05)
precondition(Harness.counts==[1,1] && kinds()==["down","up"])
jt=guarded()
precondition(sequence.postPointerMove(dx:0,dy:3,from:p(100))==p(100) && sequence.nativeClicks.pending != nil)
up(jt+0.08)
precondition(Harness.counts==[1,1,2,2] && witness.counts==[1,2])
// Only an unposted on-pad press is guarded. A lifted double click or a
// press off the pad is already down, so its first point drags as before.
for lifted in [true,false] {
 jt=guarded(contact:false,lifted:lifted)
 let c:Int64=lifted ? 2:1
 precondition(Harness.counts==[1,1,c] && sequence.nativeClicks.pending == nil)
 precondition(sequence.postPointerMove(dx:1,dy:0,from:p(100))==p(101) && kinds().last=="drag")
 up(jt+0.08,at:101,travel:1)
 precondition(Harness.counts==[1,1,c,c])
}
sequence.nativeClicks.guardPressJolt=false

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
