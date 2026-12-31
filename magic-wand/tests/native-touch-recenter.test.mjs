import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('touch double tap recentres once; baseline, heartbeat, hold and paused inputs cannot',{skip:process.platform!=='darwin'},()=>{
 const root=fileURLToPath(new URL('../receiver/Sources/',import.meta.url));
 const source=readFileSync(root+'WandReceiverSense.swift','utf8');
 const a=source.indexOf('    func handleSenseTouchEvent(');let b=source.indexOf('{',a)+1,depth=1;
 while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}
 const main=readFileSync(root+'main.swift','utf8');const x=main.indexOf('    func recognizeMouseButtonRecenter(');let y=main.indexOf('{',x)+1,n=1;while(n){if(main[y]==='{')n++;if(main[y]==='}')n--;y++;}
 const dir=mkdtempSync(join(tmpdir(),'wand-touch-center-'));
 try{
  writeFileSync(join(dir,'main.swift'),`import Foundation
final class WandPointerTrail: WandPointerFeedback {
 func move(to point:CGPoint,dragging:Bool,selectionOrigin:CGPoint?){}
 func endSelection(){}
 func click(at point:CGPoint,count:Int64,tap:Bool){}
 func scroll(at point:CGPoint,x:Double,y:Double){}
 func endScrollFeedback(){}
 func reset(){}
 var landings:[Double]=[]
 func padDown(at time:Double){landings.append(time)}
}

struct Pause {var paused=false}
struct Shot {var ownsPointer=false}
struct Hold {var active=false}
struct Router {var mouseButtonHeld=false}
struct Dwell {var following=false;mutating func follow(_ value:Bool){following=value}}
final class Rig {
 struct Shortcut {var mouseClaimed=false}
 var senseRoleRouter=Shortcut()
 var wandShortcutMode:String?,hudButtonHeld=false,hasTouchGatedHUDAim=false
 struct Circle {var useAxisGestures=false,resets=0;mutating func reset(){resets+=1}}
 struct Stream {var paused=false;mutating func suspend(){paused=true}}
 var wandShortcutCircle=Circle(),navStream=Stream(),moveStream=Stream(),legacyHUDStream=Stream()
 var handwriting:Bool?
 var pointerInputPolicy=WandPointerInputPolicy(),touchRecenter=WandRecenterGesture()
 var ready=true,restoring=false,actionPause=Pause(),screenshot=Shot(),heldScroll=Hold(),pointerRouter=Router(),hudSession=false,dwell=Dwell()
 var hasTouchRecenter=true,hasBetterDoubleTap=true
 var centers=0,commands:[String]=[]
 var recenterSuppressButtons=false,recenterGesture=WandRecenterGesture();var pendingRecenter:Timer?
 func recenterPointer(){centers+=1;dwell.follow(true)}
 func refreshSenseTouchFollowing(){dwell.follow(pointerInputPolicy.touched==true)}
 func queue(_ text:String){commands.append(text)}
 ${source.slice(a,b)}
 ${main.slice(x,y)}
 func touch(_ down:Bool,_ t:Double){handleSenseTouchEvent("in D4="+(down ? "1":"0")+":1",at:t)}
}
// Replay both kinds of delivery skew. Physical milliseconds decide the
// gesture, and only local arrival refreshes touch. — GPT-6.3 Astra
func replay(_ ticks:[UInt32], _ arrivals:[Double], count:UInt32 = 0, skip:Int? = nil, writing:Bool = false, shortcut:Bool = false,better:Bool = true)->Rig {
 let rig=Rig();rig.pointerInputPolicy.requiresTouch=true;rig.handwriting=writing ? true : nil
 rig.hasBetterDoubleTap=better;rig.senseRoleRouter.mouseClaimed=shortcut
 rig.handleSenseTouchEvent("in D4=0:\\(count) t4=\\(ticks[0] &- 900)",at:0)
 for i in ticks.indices {
  let c=count &+ UInt32(i+1+(skip.map{i >= $0 ? 2:0} ?? 0))
  let line="in D4=\\(1-i%2):\\(c) t4=\\(ticks[i])"
  rig.handleSenseTouchEvent(line,at:arrivals[i])
  rig.handleSenseTouchEvent(line,at:arrivals[i]+0.001)
 }
 return rig
}
let compressed=replay([1000,1080,1450,1530],[1,1.17,1.45,1.53])
precondition(compressed.centers==0)
let ticks:[UInt32]=[1000,1080,1300,1380], late=[1.0,1.08,1.6,1.61]
precondition(replay(ticks,late).centers==1)
precondition(replay(ticks,late,shortcut:true).centers==0,"regripping during a borrowed upper-key action cannot recenter")
precondition(replay([1000,1268,1371,1502],late,better:false).centers==0)
precondition(replay([1000,1220,1300,1380],late).centers==1)
precondition(replay([1000,1268,1371,1502],late).centers==1)
precondition(replay([1000,1300,1600,1900],[1,1.30,1.60,1.90]).centers==1)
precondition(replay([1000,1301,1400,1500],[1,1.301,1.4,1.5]).centers==0)
precondition(replay([1000,1100,1200,1501],[1,1.1,1.2,1.501]).centers==0)
precondition(replay([1000,1100,1401,1500],[1,1.1,1.401,1.5]).centers==0)
precondition(replay(ticks,late,skip:2).centers==0)
precondition(replay(ticks,late,writing:true).centers==0,"two regrips while writing must not recenter")
let wrap=replay(ticks.map{$0 &- 1200},late,count:UInt32.max-1)
precondition(wrap.centers==1)
precondition(!wrap.pointerInputPolicy.observe("in D4=1:1 t4=100",at:2))
precondition(!wrap.pointerInputPolicy.observe("in D4=1:3 t4=bad",at:2))
precondition(!wrap.pointerInputPolicy.allowsPointer(at:2))
wrap.pointerInputPolicy.resetTouch()
wrap.handleSenseTouchEvent("in D4=1:0 t4=0",at:4)
precondition(wrap.pointerInputPolicy.allowsPointer(at:4) && !wrap.pointerInputPolicy.allowsPointer(at:17))
// Real light-touch edges. A moving contact invalidates the pair even if
// the next heartbeat is still down. Tiny wobble on both taps remains fine.
for moving in [0,1,2,3] {
 for current in [false,true] {
  let pad=Rig()
  pad.pointerInputPolicy.requiresTouch=true
  pad.touchRecenter.ignoreMovingTouches=current
  pad.touch(false,0)
  for i in 0...1 {
   let start=1+0.2*Double(i)
   pad.touch(true,start)
   pad.touchRecenter.acceptedTravel(dx:1,dy:-1)
   if moving & (1<<i) != 0 {
    pad.touchRecenter.acceptedTravel(dx:-6,dy:0)
    pad.touchRecenter.acceptedTravel(dx:6,dy:0)
   }
   pad.touch(true,start+0.05)
   pad.touch(false,start+0.1)
  }
  precondition(pad.centers == (current && moving != 0 ? 0 : 1))
  pad.touch(true,3);pad.touch(false,3.1);pad.touch(true,3.2);pad.touch(false,3.3)
  precondition(pad.centers == (current && moving != 0 ? 1 : 2))
 }
}
// V3: a small knock that springs roughly back is still a tap. Each case
// lists accepted pointer steps for both contacts, spread over some seconds.
typealias Steps=[(Int,Int)]
func taps(_ first:Steps,_ second:Steps,over seconds:Double=0.04,rebound:Bool=true,timed:Bool=true)->Int {
 let pad=Rig()
 pad.pointerInputPolicy.requiresTouch=true
 pad.touchRecenter.ignoreMovingTouches=true
 pad.touchRecenter.allowTapRebound=rebound
 pad.touch(false,0)
 for (i,steps) in [first,second].enumerated() {
  let start=1+0.4*Double(i)
  pad.touch(true,start)
  for (n,step) in steps.enumerated() {
   let at=start+0.01+seconds*Double(n)/Double(max(1,steps.count-1))
   pad.touchRecenter.acceptedTravel(dx:step.0,dy:step.1,at:timed ? at:nil)
  }
  pad.touch(false,start+0.28)
 }
 return pad.centers
}
let still:Steps=[(1,0)]
let knocks:[Steps]=[
 [(3,0),(-3,0)],
 [(3,1),(-2,-2)],
 [(5,0),(-6,1)],
 [(1,0),(-1,0),(4,2),(-3,-1)]
]
for knock in knocks {
 for timed in [false,true] {
  precondition(taps(knock,still,timed:timed)==1 && taps(still,knock,timed:timed)==1 && taps(knock,knock,timed:timed)==1,"a knock on either contact \\(knock)")
 }
 precondition(taps(knock,knock,rebound:false)==0,"V2 keeps its own rule")
}
let strokes:[Steps]=[
 [(6,0)],                              // one regrip stroke
 [(5,0),(-1,0)],                       // a stroke that barely gives way
 Array(repeating:(1,0),count:8),       // the same stroke in fine steps
 [(12,0),(-12,0)],                     // a drag out and back
 [(3,0),(-3,0),(3,0),(-3,0)],          // two short strokes
 [(2,0),(-2,0),(2,0),(-2,0)],
 [(3,0),(-6,0),(3,0)],                 // the same, across the landing
 [(1,0),(-1,0),(1,0),(-1,0),(1,0),(-1,0)]
]
for stroke in strokes {
 for timed in [false,true] {
  precondition(taps(stroke,still,timed:timed)==0 && taps(still,stroke,timed:timed)==0 && taps(stroke,stroke,timed:timed)==0,"travel on either contact \\(stroke)")
 }
}
// The same hand movement in whole points at every report rate.
func trace(_ hz:Double,_ seconds:Double,_ at:(Double)->(Double,Double))->Steps {
 var x=0,y=0,steps=Steps()
 let count=Int(hz*seconds)
 for n in 1...count {
  let p=at(Double(n)/Double(count)),nx=Int(p.0.rounded()),ny=Int(p.1.rounded())
  steps.append((nx-x,ny-y));x=nx;y=ny
 }
 return steps
}
func imperfect(_ u:Double)->(Double,Double) {
 if u<0.4 {return (12.5*u,5*u)}
 let back=(u-0.4)/0.6
 return (5-4*back,2-2*back)
}
func contactAndLift(_ u:Double)->(Double,Double) {
 if u<0.1 {return (40*u,0)}
 return (u<0.9 ? 4 : 40*(1-u),0)
}
func outAndBack(_ points:Double)->(Double)->(Double,Double) {
 return {u in (2*points*min(u,1-u),0)}
}
func twoStrokes(_ u:Double)->(Double,Double) {
 let wave=sin(2*Double.pi*u)
 return (3*abs(wave),0)
}
for hz in [104.0,167,208,416] {
 func both(_ seconds:Double,_ at:(Double)->(Double,Double))->Int {
  let steps=trace(hz,seconds,at)
  let first=taps(steps,still,over:seconds),second=taps(still,steps,over:seconds)
  precondition(first==second,"both contacts agree at \\(hz)")
  return first
 }
 precondition(both(0.06,imperfect)==1,"imperfect return")
 precondition(both(0.24,contactAndLift)==1,"knocked at contact, sprung back at the lift")
 precondition(both(0.26,outAndBack(5))==0,"a slow small drag out and back")
 precondition(both(0.12,outAndBack(20))==0,"a quick drag out and back")
 precondition(both(0.12,twoStrokes)==0,"two short strokes")
 precondition(both(0.05){u in (6*u,0)}==0,"a quick regrip")
}
do {
 // A stroke never leaves a half-finished pair behind for the next tap.
 let pad=Rig()
 pad.pointerInputPolicy.requiresTouch=true
 pad.touchRecenter.ignoreMovingTouches=true;pad.touchRecenter.allowTapRebound=true
 pad.touch(false,0)
 pad.touch(true,1);pad.touch(false,1.1)
 pad.touch(true,1.2);pad.touchRecenter.acceptedTravel(dx:5,dy:0,at:1.22);pad.touch(false,1.3)
 pad.touch(true,1.4);pad.touch(false,1.5)
 precondition(pad.centers==0)
 pad.touch(true,1.6);pad.touch(false,1.7)
 precondition(pad.centers==1)
}
for mode in ["changes","files"] {
 let review=Rig();review.pointerInputPolicy.requiresTouch=true;review.pointerInputPolicy.pauseReviewOnTouch=true
 review.wandShortcutMode=mode;review.touch(true,1);review.touch(false,1.05)
 precondition(review.wandShortcutCircle.resets==2 && review.navStream.paused && !review.legacyHUDStream.paused)
}
let reach=Rig();reach.hudSession=true;reach.pointerInputPolicy.requiresTouch=true;reach.pointerInputPolicy.pauseHUDOnTouch=true
reach.touch(true,1);reach.touch(false,1.05)
precondition(reach.navStream.paused && reach.moveStream.paused && reach.legacyHUDStream.paused && reach.centers==0)
let r=Rig();r.pointerInputPolicy.requiresTouch=true
r.touch(false,0);r.touch(true,1);r.touch(true,1.05);r.touch(false,1.1);r.touch(true,1.2);r.touch(false,1.3)
precondition(r.centers==1 && !r.dwell.following,"double tap is discrete and ends with touch released")
r.touch(false,1.31);precondition(r.centers==1,"heartbeat is not another tap")
r.touch(true,2);r.touch(false,3);r.touch(true,3.1);r.touch(false,3.2)
precondition(r.centers==1,"a held movement is not a tap")
r.actionPause.paused=true;r.touch(true,4);r.touch(false,4.1);r.touch(true,4.2);r.touch(false,4.3)
precondition(r.centers==1,"pause blocks the gesture")
r.actionPause.paused=false;r.hudSession=true;r.touch(true,5);r.touch(false,5.1);r.touch(true,5.2);r.touch(false,5.3)
precondition(r.centers==1,"HUD ownership is preserved")
let start=Rig();start.pointerInputPolicy.requiresTouch=true
start.touch(true,0);start.touch(false,0.1);start.touch(true,0.2);start.touch(false,0.3)
precondition(start.centers==0,"startup held state is not a first tap")
precondition(!r.recognizeMouseButtonRecenter(down:true,now:6))
precondition(!r.recognizeMouseButtonRecenter(down:false,now:6.1))
precondition(!r.recognizeMouseButtonRecenter(down:true,now:6.2))
precondition(!r.recognizeMouseButtonRecenter(down:false,now:6.3))
precondition(r.pendingRecenter==nil,"mouse-button double click is no longer recenter on this Sense")
// D7 edges arrive separately from travel. Replay the same gestures with
// normal spacing and with consecutive reports delivered in one batch.
do {
func pair(_ timing:[Int], _ latest:Bool, _ samples:[(Int,Int)], _ span:Double, _ which:Int=3,_ blocked:Int=0,_ batched:Bool=false,_ larger:Bool=true,_ other:Steps?=nil)->Int {
 let pad=Rig();pad.pointerInputPolicy.requiresTouch=true
 pad.pointerInputPolicy.touchPin="D7"
 pad.touchRecenter.ignoreMovingTouches=true; pad.touchRecenter.allowTapRebound=true
 pad.touchRecenter.recognizesTapPair=latest;pad.touchRecenter.acceptsLargerKnocks=larger && latest
 func edge(_ n:Int) {
   let ms=n==0 ? timing[0]-700 : timing[n-1]
   let t=batched ? 1.0+Double(n)*0.0001 : Double(ms)/1000
   let line="in D2=0:0 D7=\\(n%2):\\(n) D9=1:0 t7=\\(ms)"
   pad.handleSenseTouchEvent(line,at:t)
   pad.handleSenseTouchEvent(line,at:t+0.00001)
 }
 edge(0)
 for i in 0..<2 {
   edge(1+i*2)
   if which & (1<<i) != 0 {
    let start=Double(timing[2*i])/1000
    let samples=i==1 ? (other ?? samples):samples
    for (n,v) in samples.enumerated(){
     let t=start+Double(n+1)/Double(samples.count+1)*min(span,Double(timing[2*i+1]-timing[2*i])/1000)
     pad.touchRecenter.acceptedTravel(dx:v.0,dy:v.1,at:t)
    }
   }
   if blocked>0 && i==1 {
    pad.pointerRouter.mouseButtonHeld=blocked==1;pad.hudSession=blocked==2;pad.actionPause.paused=blocked==3
    pad.screenshot.ownsPointer=blocked==4;pad.handwriting=blocked==5 ? true:nil;pad.senseRoleRouter.mouseClaimed=blocked==6
    pad.heldScroll.active=blocked==7
   }
   if blocked==8 && i==1 {pad.touchRecenter.cancel()}
   edge(2+i*2)
 }
 return pad.centers
}

 // Wider, uneven impulses and incomplete rebounds at actual tap intervals.
 for times in [[1000,1109,1171,1278],[1000,1107,1152,1261]] {
    let large:Steps=[(22,15),(24,25),(15,6),(-4,-18),(-33,-17),(-12,3)]
    let other:Steps=[(10,-24),(17,-21),(4,-7),(-25,15),(-5,18)]
    for batch in [false,true] {
      precondition(pair(times,true,large,0.058,3,0,batch,false)==0,"V4 rejects a longer knock")
      for which in 1...3 {
        precondition(pair(times,true,large,0.058,which,0,batch,true,other)==1,"uneven tap pair")
        for hz in [104.0,167,208,416] {
          for sign in [-1.0,1] {
            let shake=trace(hz,0.046){u in
              (sign*85*sin(Double.pi*0.92*u),sign*45*sin(Double.pi*1.34*u))
            }
            precondition(pair(times,true,shake,0.046,which,0,batch)==1,"larger diagonal rebound")
            for size in [9.0,55,118,168] {
              let sweep=trace(hz,0.09){u in (sign*size*u,0.7*size*u)}
              precondition(pair(times,true,sweep,0.09,which,0,batch)==0,"quick regrip")
            }
          }
        }
        for block in 1...8 {precondition(pair(times,true,large,0.06,which,block,batch)==0)}
      }
    }
 }
 for times in [[1000,1121,1195,1302],[1000,1076,1181,1274],[1000,1090,1164,1257]] {
  let diagonal:Steps=[(3,2),(-1,0),(-1,0)]
  precondition(pair(times,false,diagonal,0.03)==0,"V3 comparison")
  for batch in [false,true] {
   for contact in 1...3 {
    for wobble in [diagonal,[(3,3),(4,4),(3,5),(-3,-3),(-4,-4),(-2,-4),(2,-1)]] {
     precondition(pair(times,true,wobble,0.05,contact,0,batch)==1,"short tap with rebound")
     for block in 1...8 {precondition(pair(times,true,wobble,0.05,contact,block,batch)==0)}
    }
    for hz in [104.0,167,208,416] {
     for points in [6.0,18,48] {
      let sweep=trace(hz,0.07){u in (points*u,0)}
      precondition(pair(times,true,sweep,0.07,contact,0,batch)==0,"regrip")
     }
     for seconds in [0.05,0.12] {
      precondition(pair(times,true,trace(hz,seconds,outAndBack(18)),seconds,contact,0,batch)==0,"backtracking")
     }
    }
   }
  }
 }
}
// The visual sees a real, recent release-to-contact edge only. No heartbeats,
// connection baselines, stale reports or gaps should manufacture a touch.
do {
 let rig=Rig(), trail=WandPointerTrail()
 WandPointerEffects.sink=trail
 rig.pointerInputPolicy.requiresTouch=true;rig.hasTouchRecenter=false
 func edge(_ n:Int,_ t:Double){
    rig.handleSenseTouchEvent("in D4="+String(n%2)+":"+String(n)+" t4="+String(100*n),at:t)
 }
 edge(1,0);edge(1,1);edge(2,2);edge(5,3)
 edge(6,4);edge(7,20)
 precondition(trail.landings.isEmpty)
 edge(8,21);edge(9,22);edge(9,22.1)
 rig.actionPause.paused=true;edge(10,23);edge(11,24)
 rig.actionPause.paused=false;edge(11,25)
 rig.pointerInputPolicy.touchGateEnabled=false;rig.hudSession=true
 edge(12,26);edge(13,27)
 rig.pointerInputPolicy.resetTouch();edge(15,28)
 precondition(trail.landings == [22,27] && rig.centers==0)
 WandPointerEffects.sink=nil
}
print("PASS")`);
  const built=spawnSync('swiftc',[root+'WandPointerInputPolicy.swift',root+'WandPointerControl.swift',root+'WandRunLoop.swift',join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
