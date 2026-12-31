// Use the actual receiver input preamble and actual filter; native output is inert.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const source=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
function method(name){let a=source.indexOf('    func '+name+'(');assert(a>=0,name);let b=source.indexOf('{',a)+1,n=1;while(n){if(source[b]==='{')n++;if(source[b]==='}')n--;b++;}return source.slice(a,b);}
test('continuous physical readings preserve smoothing and stillness across a host stall',()=>{
 let raw=method('handleRaw');
 raw=raw.slice(0,raw.indexOf('        // Held Switch App'))+'        recorded.append(sample)\n    }';
 // Control host time while preserving the real input/reset logic.
 raw=raw.replace('let now=ProcessInfo.processInfo.systemUptime','let now=hostTime');
 assert(source.includes('sampleTime:eventTimes.isEmpty ? nil:eventTime'),'physical sample time reaches the raw handler');
 let shot=method('handleScreenshotRaw').replace('AXIsProcessTrusted()','true');
 shot=shot.replace('let point=deliveryPoint ?? currentPointerOrigin()', 'recorded.append(sample)\n        let point=deliveryPoint ?? currentPointerOrigin()');
 const code=`import Foundation
func AXIsProcessTrusted()->Bool {true}
final class Harness {
 enum PenAction {case lower}
 final class Pen { func send(_ a:PenAction,at:Double){}; func move(_ dx:Double, _ dy:Double, at:Double) {} }
 var selectedReviewMode:String?
 var handwriting:Pen?
 struct PenButtons {var draining=false,drawing=false;func lower()->Bool{false};func noteMotion(_ x: Double,_ y: Double){}}
 var writingButtons=PenButtons()
 var screenshotActive=false
 func stopWriting() { handwriting=nil }
 var hasContextualMouseHold=true,hasTouchGatedHUDAim=true
 var hasNativeDragging=true,hasHeldScrolling=true
 var hasPointerDuringHUD=true,hasSustainedScrolling=true,hasHUDRightClick=true,hasScreenshotTripleClick=true
 var ready=true,restoring=false,scrollActive=false
 // The continuity trace is ordinary aim. No menu, competing flick or
 // recording owns the pointer when the receiver checks slow-start recovery.
 var buttons=0,hudSession=false,hudButtonHeld=false,hudEntryPress=false
 var pointerInHUD=false,recordingPointerPaused=false
 let flickScroll=WandFlickScroll()
 var rawLastArrival=0.0,rawLastSample=0.0,hostTime=1.0
 var recorded:[WandMotionFilter.Result]=[]
 var pointerInputPolicy=WandPointerInputPolicy()
 var nativeClicks=WandNativeClicks()
 let recenterGesture=WandRecenterGesture(),pointerRouter=WandPointerRouter()
 let motionFilter=WandMotionFilter(),heldScroll=WandHeldScroll(),screenshot=WandScreenshotGesture()
 var deliveryPoint:CGPoint?
 func reconcileMouseButtonHold(down:Bool,now:Double,reason:String){}
 func currentPointerOrigin()->CGPoint{.zero}
 func flushPointerCatchup(){}
 func postPointerMove(dx:Int,dy:Int,from p:CGPoint)->CGPoint{p}
 ${raw}
 ${shot}
}
func make()->Harness {let h=Harness();h.motionFilter.path = .direct;precondition(h.motionFilter.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]));return h}
func trace(_ h:Harness,stalled:Bool,screenshot:Bool=false){
 for i in 0..<100 {
  let physical=1+Double(i)*0.01
  h.hostTime=physical+(stalled && i>=30 ? 0.4:0)
  let x=i<29 ? 400 : (i<40 ? 0: (i%2==0 ? 25 : -25))
  if i==29 {h.motionFilter.holdAfterAutomaticClick()}
  if screenshot {h.handleScreenshotRaw([10000,x,0,0],now:h.hostTime,sampleTime:physical)}
  else {h.handleRaw("10000,\\(x),0,0",sampleTime:physical)}
 }
}
// Force a 3-second delivery stall while samples span the first release.
let jitter=make();jitter.hostTime=4;jitter.pointerInputPolicy.hasNativeMouseDrag=true
jitter.motionFilter.hasDirectPointerSmoothing=false;jitter.motionFilter.hasPointerAcceleration=false
_=jitter.recenterGesture.edge(down:true,now:1);_=jitter.recenterGesture.edge(down:false,now:1.03)
// The tap ends at 1.03. The physical sample clock owns the 200 ms hold.
jitter.handleRaw("10000,268,0,0",sampleTime:1.229)
precondition(jitter.recorded.last!.x==0)
jitter.handleRaw("10000,268,0,0",sampleTime:1.231)
precondition(jitter.recorded.last!.x != 0)
let normal=make(),delayed=make();trace(normal,stalled:false);trace(delayed,stalled:true)
func signature(_ h:Harness)->[String]{h.recorded.map{"\\($0.x),\\($0.y),\\($0.highX),\\($0.quietForClick),\\($0.fineMoving)"}}
// The bridge measures between readings, including any time before
// a lift and regrip. Only the fresh portion can move the free pointer.
func regrip(_ x:Int,_ y:Int,_ span:Int,_ since:Int,held:Bool=false,hud:Bool=false,
            gated:Bool=true,delayed:Bool=false) -> Harness {
 let h=make()
 h.motionFilter.hasDirectPointerSmoothing=false
 h.motionFilter.hasPointerAcceleration=false
 h.pointerInputPolicy.requiresTouch=true;h.pointerInputPolicy.touchGateEnabled=gated
 h.pointerInputPolicy.jolts.enabled=true
 h.hudSession=hud
 for turn in 0..<3 {
  let at=Double(turn+2)
  precondition(h.pointerInputPolicy.observe("in D4=0:"+String(2*turn),at:at-0.04))
  precondition(h.pointerInputPolicy.observe("in D4=1:"+String(2*turn+1),at:at))
  h.motionFilter.reset();h.rawLastSample=0;h.rawLastArrival=0
  let t=at+Double(since)*0.000001
  h.hostTime=t+(delayed ? 0.08:0)
  let packet=[span,x,y,held ? 3:2].map(String.init).joined(separator:",")
  h.handleRaw(packet,sampleTime:t)
 }
 return h
}
for (x,y) in [(4020,0),(-4020,0),(0,4020),(0,-4020),(268,-268),(0,0)] {
 let fresh=regrip(x,y,2000,2000)
 for width in [2404,4808,9615,25000,50000] {
  let overlapping=regrip(x,y,width,2000,delayed:true)
  precondition(signature(overlapping)==signature(fresh),"free pointer included time before contact")
  precondition(overlapping.motionFilter.gapCounts["lastUs"]==2000)
 }
 for other in [regrip(x,y,10000,2000,held:true),regrip(x,y,10000,2000,hud:true),regrip(x,y,10000,2000,gated:false),regrip(x,y,10000,12000)] {
  precondition(other.motionFilter.gapCounts["lastUs"]==10000,"unrelated input was shortened")
 }
 let h=regrip(x,y,10000,2000)
 h.hostTime+=0.01
 h.handleRaw("10000,2680,0,0",sampleTime:h.hostTime)
 precondition(h.motionFilter.gapCounts["lastUs"]==10000,"ordinary travel stays whole")
}
precondition(signature(normal)==signature(delayed),"host delivery stall reset smoothing/stillness despite continuous sensor time")
let sn=make(),sd=make();trace(sn,stalled:false,screenshot:true);trace(sd,stalled:true,screenshot:true)
precondition(signature(sn)==signature(sd),"screenshot aiming reset on host delay")
// A true physical interruption must still clear filter carry, matching reset.
let gap=make(),explicit=make();gap.handleRaw("10000,400,0,0",sampleTime:1);explicit.handleRaw("10000,400,0,0",sampleTime:1)
gap.hostTime=1.01;explicit.hostTime=1.01
gap.handleRaw("10000,0,0,0",sampleTime:1.4);explicit.handleRaw("10000,0,0,2",sampleTime:1.01)
precondition(signature(gap).last==signature(explicit).last,"real sensor gap keeps reset")
// Legacy Puck delivery still uses the host gap, without new timing assumptions.
let puck=make(),puckReset=make();puck.handleRaw("10000,400,0,0");puckReset.handleRaw("10000,400,0,0")
puck.hostTime=1.4;puckReset.hostTime=1.01;puck.handleRaw("10000,0,0,0");puckReset.handleRaw("10000,0,0,2")
precondition(signature(puck).last==signature(puckReset).last,"Puck gap behavior remains")
print("PASS continuous Sense timing, stillness, screenshot, real gaps and Puck")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-raw-continuity.noindex-'));
 try {
 writeFileSync(join(dir,'main.swift'),code);
 const built=spawnSync('swiftc',['-Onone',new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url).pathname,new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url).pathname,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
 assert.equal(built.status,0,built.stderr);
 const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stdout+run.stderr);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
