import {circlingGate} from './fixtures/circling.mjs';
// Fresh input stays immediate. Ethan's later request permits net output only for overdue movement already delivered together.
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Regress the withdrawn delta-combining experiment against real receiver methods.
// Accepted movements must remain separate, including back-and-forth strokes in
// one receive turn. Inert native events preserve order, drag state and bounds.
test('accepted movements stay separate through burst, drag, reversal and click',{skip:process.platform!=='darwin'},()=>{
 const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 function method(name){const a=source.indexOf('    func '+name+'(');assert(a>=0,name);let b=source.indexOf('{',a)+1,depth=1;while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}return source.slice(a,b);}
 const receive=method('receiveText');
 assert(receive.includes('deliveryPoint=currentPointerOrigin()') && receive.includes('defer {deliveryPoint=nil;pointerCatchupSampleTime=nil}'));
 assert(!/pendingMove|moveCoalescing|flushPendingMove/.test(source),'the withdrawn general combining queue stays removed');
 const catchup=readFileSync(new URL('../receiver/Sources/WandReceiverPointerCatchup.swift',import.meta.url),'utf8');
 function catchupMethod(name){const a=catchup.indexOf('    func '+name+'(');assert(a>=0,name);let b=catchup.indexOf('{',a)+1,depth=1;while(depth){if(catchup[b]==='{')depth++;if(catchup[b]==='}')depth--;b++;}return catchup.slice(a,b);}
 const code=`import Foundation
import CoreGraphics
func log(_ v:Any...) {}
enum Tap {case cghidEventTap}
struct Posted:Equatable {let kind:String,at:CGPoint,dx:Int,dy:Int}
final class Event {
 var location:CGPoint {p.at}
 let p:Posted;var flags=CGEventFlags()
 init(_ p:Posted){self.p=p}
 func post(tap:Tap){Harness.posted.append(p)}
 func getIntegerValueField(_ f:CGEventField)->Int64 {1}
}
final class CGEvent {static var system=CGPoint.zero;var location:CGPoint {CGEvent.system};init?(source:Int?){}}
// An inert visibility lease. The real balanced hide, failure and timeout
// paths are exercised separately by the screenshot cursor tests.
final class WandInkCursor {
 static var hidden=0
 init(visible:Bool){precondition(!visible && Self.hidden==0);Self.hidden+=1}
 func finish(){Self.hidden-=1;precondition(Self.hidden==0)}
 func releaseIfStalled(notify:@escaping ()->Void) {}
}
final class Harness {
 var bannerCursor:WandInkCursor?
 var invalidations=0
 func invalidatePointerMotion(){
  invalidations+=1;cancelPointerCatchup();cancelPointerInterpolation()
 }
 ${method('bannerPointer')}
 ${circlingGate}
 struct Capture {var isRecording=false}
 struct Router {var mouseButtonHeld=false}
 var recording=Capture(),pointerRouter=Router(),hudActive=false,selectedReviewMode:String?
 let heldScroll=WandHeldScroll()
 let hasContextualMouseHold=false
 var op1Aim:WandClickAim?
 // The passive click test is off. Any attempt to show its feedback is a failure.
 struct Feedback {func showClickAim(_ text:String){preconditionFailure("Unexpected click feedback")}}
 let aimFeedback=Feedback()
 let touchRecenter=WandRecenterGesture(),rawLastSample=0.0
 var nativeClicks=WandNativeClicks()
 // Passive experiment counting has no input effect in this inert harness.
 struct Experiment {func postedPointerEvent(){}}
 let experiment=Experiment()
 struct Interpolation {var pending=false}
 var pointerInterpolation=Interpolation()
 func cancelPointerInterpolation(){}
 var ready=true,restoring=false,scrollActive=false
 var hasPointerPlayback=false,pointerPlayback=WandPointerPlayback(),pointerPlaybackTimer:Timer?
 var hasPointerCatchup=true,pointerCatchup=WandPointerCatchup(),pointerCatchupSampleTime:Double?,pointerCatchupCombined=0
 var hasPointerDuringHUD=true
 var hasPointerOutputInterpolation=false,isSense=false
 func queueInterpolatedPointerMove(dx:Int,dy:Int)->CGPoint {fatalError("default-off interpolation unexpectedly used")}
 static var posted:[Posted]=[]
 let motionFilter=WandMotionFilter()
 var pointerInputPolicy=WandPointerInputPolicy();var actionPause=WandActionPause();let screenshot=WandScreenshotGesture()
 var recordingPointerPaused=false,hudSession=false,hudButtonHeld=false,hudEntryPress=false,pointerInHUD=false
 var buttons=0,pointerTravel=0.0,movementCount=0,pointerEventsPosted=0
 var pointerDisplays=[CGRect(x:0,y:0,width:1000,height:800),CGRect(x:1000,y:-300,width:600,height:400)]
 var pointerOrigin=WandPointerOrigin(),deliveryPoint:CGPoint?
 static func mouseMovementEvent(buttons:Int,from:CGPoint,to:CGPoint)->Event? {
  Event(Posted(kind:buttons & 1 != 0 ? "drag":"move",at:to,dx:Int((to.x-from.x).rounded()),dy:Int((to.y-from.y).rounded())))
 }
 static func mouseButtonEvent(button:CGMouseButton,down:Bool,at point:CGPoint,clickCount:Int64)->Event? {
  precondition(clickCount==1,"queued motion cannot create a multi-click")
  return Event(Posted(kind:down ? "down":"up",at:point,dx:0,dy:0))
 }
 ${method('currentPointerOrigin')}
 ${['catchUpPointerMove','flushPointerCatchup','cancelPointerCatchup','pointerCatchupButtonPoint','cancelPointerPlayback','playPointerMove','postPlayback','tickPointerPlayback'].map(catchupMethod).join('\n')}
 ${method('postPointerMove')}
 ${method('deliverPointerStep')}
 ${method('emitPointerMovement')}
 ${method('commitPadPress')}
 ${method('postMouseEdge')}
 ${method('transition')}
 /// One receive turn exactly as receiveText wraps it (pinned above).
 func turn(_ body:()->Void){
  deliveryPoint=pointerCatchup.targetPoint ?? currentPointerOrigin()
  defer {deliveryPoint=nil}
  body()
 }
 func move(_ dx:Int,_ dy:Int){deliveryPoint=postPointerMove(dx:dx,dy:dy,from:deliveryPoint!)}
}
func p(_ x:Double,_ y:Double)->CGPoint {CGPoint(x:x,y:y)}
// Use the real drag, click, coalescing, visibility, return and origin
// code. Only event creation and the cursor itself are inert.
for version in [0,6,7] {
 for scenario in ["left","right","edge","other","cancel","display","foreign","turn","queued","repeat","still","reset","interrupted","tap"] {
  let w=Harness(),c=w.heldScroll
  w.pointerDisplays=[CGRect(x:-1200,y:-200,width:1200,height:900)]
  c.onBannerPointer={ [weak w] in w?.bannerPointer($0) }
  var expected=0
  for _ in 0..<(scenario=="repeat" ? 3:1) {
   let start=p(scenario=="edge" ? -3:-550,-42)
   CGEvent.system=start;Harness.posted=[]
   c.notificationVersion=version
   c.begin(now:10,scrollable:false,hasContextualMouseHold:true)
   if scenario=="interrupted" {c.interruptBanner(at:10.1)}
   if scenario != "other" {c.claimBanner()}
   c.interruptBanner(at:9.9) // delayed observation predating the press
   if scenario=="tap" || scenario=="still" || c.lostBannerPointer {
    c.finishBanner(at:start,released:true);c.end(now:10.4)
    precondition(Harness.posted.isEmpty && WandInkCursor.hidden==0)
    continue
   }
   precondition(c.startDrag(now:10.3))
   let returning=version != 6 && scenario != "other"
   w.turn {
    w.transition(to:1,at:start)
    if scenario=="queued" {
     w.isSense=true;w.pointerCatchup.begin()
     w.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
    }
    let step=c.dragStep(dx:scenario=="left" ? -12:12,dy:0)
    w.move(step.x,step.y)
    if scenario=="turn" {w.move(c.dragStep(dx:-12,dy:0).x,0)}
    if scenario != "queued" {precondition(WandInkCursor.hidden==(returning ? 1:0))}
    if scenario=="foreign" {c.interruptBanner(at:10.31)}
    if scenario=="display" {w.pointerDisplays=[CGRect(x:0,y:0,width:800,height:600)]}
    if scenario=="reset" {c.reset()}
    w.transition(to:0,at:w.deliveryPoint!)
    c.finishBanner(at:start,released:scenario != "cancel")
    c.finishBanner(at:start,released:true)
    if scenario=="queued" {_=w.pointerCatchup.end();w.flushPointerCatchup()}
    let shouldReturn=returning && ["left","right","edge","queued","repeat"].contains(scenario)
    let kinds=Harness.posted.map{$0.kind}
    precondition(kinds==["down","drag"]+(scenario=="turn" ? ["drag"]:[])+["up"]+(shouldReturn ? ["move"]:[]))
    let up=Harness.posted.first{$0.kind=="up"}!
    precondition(up.at==Harness.posted.last{$0.kind=="drag"}!.at)
    if shouldReturn {
     expected+=1
     let last=Harness.posted.last!
     precondition(last.at==start && last.dx==0 && last.dy==0 && w.deliveryPoint==start)
     CGEvent.system=up.at
     precondition(w.currentPointerOrigin()==start,"late endpoint displaced the return")
     precondition(up.at.x==(scenario=="edge" ? -1:start.x+(scenario=="left" ? -28:28)))
    }
    precondition(w.invalidations==expected && w.buttons==0 && WandInkCursor.hidden==0)
    c.end(now:10.4)
   }
  }
 }
}
// 1. A burst retains every accepted step, instead of a single large jump.
let h=Harness();CGEvent.system=p(100,100)
h.turn {for (dx,dy) in [(5,1),(7,2),(9,2),(6,1),(3,0),(1,0)] {h.move(dx,dy)}}
precondition(Harness.posted.map{$0.at}==[p(105,101),p(112,103),p(121,105),p(127,106),p(130,106),p(131,106)],"\\(Harness.posted)")
precondition(h.movementCount==6 && h.pointerEventsPosted==6 && h.pointerTravel==37,"every reading is still counted")
// macOS reporting the turn's start late is the wand's own lag (receiver 172).
CGEvent.system=p(100,100)
precondition(h.currentPointerOrigin()==p(131,106),"a late report of the turn start never rewinds the pointer")
// 2. A press inside a turn: motion before it lands first, the drag after it
//    stays a drag, and the release follows the drag. Exact order and places.
let d=Harness();CGEvent.system=p(200,200);Harness.posted=[]
d.turn {
 d.move(4,0);d.move(4,0)
 d.transition(to:1,at:d.deliveryPoint!)
 d.move(0,6);d.move(0,6)
 d.transition(to:0,at:d.deliveryPoint!)
 d.move(3,0)
}
precondition(Harness.posted.map{$0.kind}==["move","move","down","drag","drag","up","move"] &&
 Harness.posted.map{$0.at}==[p(204,200),p(208,200),p(208,200),p(208,206),p(208,212),p(208,212),p(211,212)],"\\(Harness.posted)")
// 3. Display edges: each reading is clamped where it happens, as before.
//    Pushing out then back lands 5 px inside, not at the edge, and never
//    passes through the gap beside the second display.
let e=Harness();CGEvent.system=p(990,700);Harness.posted=[]
e.turn {e.move(30,0);e.move(-5,0)}
precondition(Harness.posted.map{$0.at}==[p(999,700),p(994,700)],"sequential edge clamping is preserved: \\(Harness.posted)")
let g=Harness();CGEvent.system=p(995,10);Harness.posted=[]
g.turn {g.move(20,-200);g.move(0,-50)}
precondition(Harness.posted.count==2 && Harness.posted.allSatisfy{event in g.pointerDisplays.contains{$0.contains(event.at)}},"each move ends on a real display: \\(Harness.posted)")
// 4. A reversal in one turn remains two real movements, never netted to zero.
let z=Harness();CGEvent.system=p(300,300);Harness.posted=[]
z.turn {z.move(5,0);z.move(-5,0)}
precondition(Harness.posted.map{$0.at}==[p(305,300),p(300,300)] && z.movementCount==2,"both directions survive")
// 5. Latest instruction: touching keeps pointer motion available with HUD held.
let u=Harness();CGEvent.system=p(400,400);Harness.posted=[];u.hudSession=true;u.hudButtonHeld=true
u.pointerInputPolicy.requiresTouch=true;u.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
u.turn {u.move(30,0);u.move(30,0)}
u.hudButtonHeld=false
u.turn {u.move(2,0)}
precondition(Harness.posted.count==3 && Harness.posted.last?.at==p(462,400),"HUD state never blocks pointer output")
// Hold and release in the centre. The original stay-open bug also
// blocked movement when both optional controls were off.
u.hasPointerDuringHUD=false;u.pointerInputPolicy.parkedHUD=true
u.pointerInputPolicy.touchAfterRelease=true
u.turn {u.move(40,0)}
precondition(Harness.posted.count==3,"touch controls own the pointer when on")
u.pointerInputPolicy.touchAfterRelease=false
u.turn {u.move(3,0)}
precondition(Harness.posted.count==4 && Harness.posted.last?.at==p(465,400),"the desktop moves immediately without replay")
u.hudButtonHeld=true
u.turn {u.move(3,0)}
precondition(Harness.posted.count==4,"held HUD gestures still own the pointer")
u.hudButtonHeld=false
u.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)
u.turn {u.move(3,0)}
precondition(Harness.posted.count==4,"finger lift still stops the pointer")
// Older Puck/non-touch profiles keep their previous held-HUD ownership.
let legacy=Harness();CGEvent.system=p(400,400);Harness.posted=[];legacy.hudSession=true;legacy.hudButtonHeld=true
legacy.turn {legacy.move(30,0)};precondition(Harness.posted.isEmpty)
// 6. A stop-to-click after the turn presses where the combined move ended.
let c=Harness();CGEvent.system=p(500,500);Harness.posted=[]
c.turn {c.move(10,0);c.move(10,0)}
CGEvent.system=p(500,500)
let press=c.currentPointerOrigin();c.transition(to:1,at:press);c.transition(to:0,at:press)
precondition(Harness.posted.map{$0.at}==[p(510,500),p(520,500),p(520,500),p(520,500)] && Harness.posted.map{$0.kind}==["move","move","down","up"],"\\(Harness.posted)")
// 7. Outside a receive turn (timer-driven motion) each move is shown at once.
let o=Harness();CGEvent.system=p(50,50);Harness.posted=[]
o.deliveryPoint=o.currentPointerOrigin()
o.move(1,0);o.move(1,0)
precondition(Harness.posted.count==2,"no combining outside a receive turn")
// 8. One overdue delivery combines all accepted endpoints; no timer or replay.
let late=Harness();late.isSense=true;CGEvent.system=p(100,100);Harness.posted=[]
late.pointerCatchup.begin();late.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
late.turn {late.move(10,0)}
late.turn {late.move(-3,4)}
precondition(Harness.posted.isEmpty && late.pointerCatchup.targetPoint==p(107,104))
precondition(late.pointerCatchup.end());late.flushPointerCatchup()
precondition(Harness.posted.map{$0.at}==[p(107,104)] && late.pointerCatchupCombined==1)
// Flush movement before down/up; combine held movement as drag, not plain move.
let edge=Harness();edge.isSense=true;CGEvent.system=p(200,200);Harness.posted=[]
edge.pointerCatchup.begin();edge.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
edge.turn {edge.move(5,0);edge.transition(to:1,at:edge.deliveryPoint!);edge.move(0,4);edge.move(0,3);edge.transition(to:0,at:edge.deliveryPoint!)}
_=edge.pointerCatchup.end();edge.flushPointerCatchup()
precondition(Harness.posted.map{$0.kind}==["move","down","drag","up"])
precondition(Harness.posted.map{$0.at}==[p(205,200),p(205,200),p(205,207),p(205,207)])
// Sequential display clamping and reversals still determine the net endpoint.
let bounds=Harness();bounds.isSense=true;CGEvent.system=p(990,700);Harness.posted=[]
bounds.pointerCatchup.begin();bounds.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
bounds.turn {bounds.move(30,0);bounds.move(-5,0)}
_=bounds.pointerCatchup.end();bounds.flushPointerCatchup()
precondition(Harness.posted.map{$0.at}==[p(994,700)])
// Cancellation discards unposted movement and never overwrites another mouse.
let cancel=Harness();cancel.isSense=true;CGEvent.system=p(400,400);Harness.posted=[]
cancel.pointerCatchup.begin();cancel.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
cancel.turn {cancel.move(30,0)};cancel.cancelPointerCatchup();_=cancel.pointerCatchup.end();cancel.flushPointerCatchup()
precondition(Harness.posted.isEmpty)
let other=Harness();other.isSense=true;CGEvent.system=p(500,500)
other.pointerCatchup.begin();other.pointerCatchupSampleTime=ProcessInfo.processInfo.systemUptime-0.1
other.turn {other.move(30,0)};CGEvent.system=p(800,600);_=other.pointerCatchup.end();other.flushPointerCatchup()
precondition(Harness.posted.isEmpty)
// Keep every accepted late step, even if catch-up and interpolation are selected.
let player=Harness();player.isSense=true;player.hasPointerPlayback=true;player.hasPointerOutputInterpolation=true
CGEvent.system=p(100,100)
func burst() {
 let start=ProcessInfo.processInfo.systemUptime-1
 player.turn {
  player.pointerCatchupSampleTime=start;player.move(5,0)
  player.pointerCatchupSampleTime=start+0.016;player.move(-3,0)
  player.pointerCatchupSampleTime=start+0.032;player.move(1,0)
 }
}
burst()
precondition(Harness.posted.map{$0.at}==[p(105,100)] && player.pointerPlayback.pending)
player.tickPointerPlayback(now:ProcessInfo.processInfo.systemUptime+0.06)
precondition(Harness.posted.map{$0.at}==[p(105,100),p(102,100),p(103,100)])
CGEvent.system=p(103,100);burst()
_=player.pointerCatchupButtonPoint(next:1)
precondition(!player.pointerPlayback.pending && player.pointerPlaybackTimer==nil)
burst();CGEvent.system=p(700,700);player.tickPointerPlayback()
precondition(!player.pointerPlayback.pending && Harness.posted.count==5)
burst();player.pointerInputPolicy.requiresTouch=true;player.tickPointerPlayback()
precondition(!player.pointerPlayback.pending && Harness.posted.count==6)
print("PASS: fresh immediate input; late net movement, edges, clamping, HUD and cancellation")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-pointer-coalescing-'));
 try {
  writeFileSync(join(dir,'main.swift'),code);
  const S=f=>fileURLToPath(new URL('../receiver/Sources/'+f,import.meta.url));
  const built=spawnSync('swiftc',['-Onone',S('WandRunLoop.swift'),S('WandPointerCatchup.swift'),S('WandPointerInputPolicy.swift'),S('WandActionPause.swift'),S('WandClickAim.swift'),S('WandPointerControl.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);
  assert.match(run.stdout,/PASS/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
