// Compare the smooth page trial with the previous wheel output and native swipes.
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('V3 smooth page scrolling preserves the native horizontal gesture in both modes',{skip:process.platform!=='darwin'},()=>{
 const root=fileURLToPath(new URL('../receiver/Sources/',import.meta.url));
 const source=readFileSync(root+'main.swift','utf8');
 function method(name){const expression=new RegExp('    (?:static )?func '+name+'\\(');const a=source.search(expression);assert(a>=0,name);let b=source.indexOf('{',a)+1,depth=1;while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}return source.slice(a,b);}
 const a=source.indexOf('struct WandNativeScrollGesture {'),b=source.indexOf('\nfinal class WandReceiver',a);
 assert(method('beginMouseButtonHold').includes('self.heldScroll.continuation(now:now)'));
 assert(!method('beginMouseButtonHold').includes('pageUnitsPerLine:'));
 assert(method('beginMouseButtonHold').includes('self.postSustainedScroll('));
 assert(method('handleRaw').includes('postHeldScroll(x:x,y:y,at:heldScrollAnchor)'),'V2 retains its existing route');
 const methods=['postSustainedScroll','postHeldScroll','postNativeScroll','finishNativeScroll','finishHorizontalStrokeIfNeeded','wheelEvents'].map(method).join('\n').replaceAll('event.post(tap:.cghidEventTap)','posted.append(event)').replace('at:point,now:ProcessInfo.processInfo.systemUptime','at:point,now:edgeTime');
 assert(!methods.includes('.post('),'tests must not post live events');
 const code=`import Cocoa
func log(_ args:Any...){}
${source.slice(a,b)}
struct Pause {var paused=false}
final class Harness {
 var hasTouchGatedHUDAim=true
 var hasNativeDragging=true,hasHeldScrolling=true
 var hasPointerDuringHUD=true,hasSustainedScrolling=true,hasHUDRightClick=true,hasScreenshotTripleClick=true
 var actionPause=Pause(),nativeScroll=WandNativeScrollGesture()
 let heldScroll=WandHeldScroll()
 var posted:[CGEvent]=[]
 let anchor=CGPoint(x:20,y:30)
 func currentPointerOrigin()->CGPoint{anchor}
 ${methods}
 func sample(x:Double,y:Double,now:Double){heldScroll.confirmHeld(now:now);_=heldScroll.sample(x:x,y:y,dt:0.01,now:now);finishHorizontalStrokeIfNeeded();if heldScroll.hasDirectStep(now:now) {tick(now)}}
 var edgeTime=0.0
 func tick(_ now:Double){edgeTime=now;let v=heldScroll.continuation(now:now);if v.x != 0 || v.y != 0 {postSustainedScroll(x:v.x,y:v.y,at:anchor)}}
}
func expect(_ ok:Bool,_ message:String){if !ok {print("FAIL: "+message);fflush(stdout);exit(1)}}
func ordinaryPage(_ event:CGEvent)->Bool {let n=NSEvent(cgEvent:event)!;return !n.hasPreciseScrollingDeltas && n.phase.isEmpty && n.momentumPhase.isEmpty}
let wheel=Harness.wheelEvents(x:1,y:-2,at:CGPoint(x:20,y:30))
expect(wheel.count==2 && wheel.allSatisfy(ordinaryPage),"line builder has no precise deltas or swipe phase")
expect(wheel[0].getIntegerValueField(.scrollWheelEventDeltaAxis2)==1 && wheel[1].getIntegerValueField(.scrollWheelEventDeltaAxis1) == -2,"exact separate wheel line values")
expect(wheel.allSatisfy{$0.location==CGPoint(x:20,y:30)},"wheel builder preserves the anchor")

do {
    let h=Harness(),c=h.heldScroll
    c.hasDirectScrolling=true;c.hasEarlyRecognition=false
    c.begin(now:0,sustain:true,hasContextualMouseHold:true)
    for i in 1...21 {h.sample(x:0,y:10,now:Double(i)/100)}
    expect(h.posted.isEmpty,"tap window stays quiet")
    for i in 22...71 {
        let before=h.posted.count
        h.sample(x:0,y:10,now:Double(i)/100)
        expect(h.posted.count==before+1,"each reading moves the page on arrival")
    }
    expect(dy(h.posted[0])<=5 && abs(h.posted.map(dy).reduce(0,+)-240)<=1,"true travel, no opening jump")
    h.posted=[]
    for i in 0..<5 {h.sample(x:0,y:10,now:0.90+Double(i)/10000)}
    expect(h.posted.count==5 && h.posted.allSatisfy{dy($0)<=5},"late readings each count once")
    h.posted=[];h.tick(1.0);h.tick(1.02)
    expect(h.posted.isEmpty,"the timer has nothing to replay")
}
for sign in [-1.0,1.0] {
    func swipe(_ direct:Bool)->[NSEvent] {
        let h=Harness(),c=h.heldScroll
        c.hasDirectScrolling=direct;c.hasNativeScrollCurve=true
        c.begin(now:0,sustain:true,hasContextualMouseHold:true)
        expect(c.timerInterval==WandSustainedScroll.wheelInterval,"same swipe clock")
        for i in 1...200 {
            let t=Double(i)/100
            h.sample(x:i>=130 && i<160 ? sign*80:0,y:i<=40 ? 20:0,now:t)
            if i%2==0 {h.tick(t)}
        }
        return h.posted.map{NSEvent(cgEvent:$0)!}.filter{!$0.phase.isEmpty}
    }
    let a=swipe(true),b=swipe(false)
    expect(!a.isEmpty && a.map(\\.scrollingDeltaX)==b.map(\\.scrollingDeltaX) && a.map(\\.phase)==b.map(\\.phase),"same swipe after Direct")
}
do {
    let h=Harness(),c=h.heldScroll
    c.hasDirectScrolling=true;c.begin(now:0,sustain:true)
    for i in 1...50 {h.sample(x:10,y:10,now:Double(i)/100)}
    expect(!h.posted.isEmpty && !h.nativeScroll.active && h.posted.allSatisfy{
        dy($0) != 0 && $0.getIntegerValueField(.scrollWheelEventPointDeltaAxis2)==dy($0)},"diagonal keeps both axes")
}
do {
    let f=WandMotionFilter();f.path = .direct
    precondition(f.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
    let steady=WandHeldScroll(),raw=WandHeldScroll();var a=0,b=0
    for c in [steady,raw] {c.hasDirectScrolling=true;c.hasEarlyRecognition=false;c.begin(now:0,sustain:true)}
    for i in 1...300 {
        let t=Double(i)/100,rate=i<=50 ? 20:0.2+0.6*sin(t*20*Double.pi)
        let s=f.sample(rawX:0,rawY:Int((rate*134).rounded()),microseconds:10000,held:false,resetState:false)!
        steady.confirmHeld(now:t);raw.confirmHeld(now:t);_=steady.sample(y:s.angularY,dt:0.01,now:t,share:s.pointerShare);_=raw.sample(y:s.angularY,dt:0.01,now:t)
        let p=steady.continuation(now:t).y,q=raw.continuation(now:t).y
        if i>150 {a+=Int(abs(p));b+=Int(abs(q))}
    }
    expect(b>8 && a*4<=b,"a resting hand does not creep the page")
}

// Direct and Enhanced use the same click protection and native sideways path.
// Once qualified, twice the hand speed over half the time travels as far.
for hz in [100,104,208,416] {
    let dt=1/Double(hz)
    func directTravel(_ rate:Double,_ count:Int)->Int {
        let h=Harness(), c=h.heldScroll
        c.hasDirectScrolling=true;c.hasEarlyRecognition=false
        c.hasNativeScrollCurve=true;c.hasSmoothPageScroll=true
        c.begin(now:0,sustain:true,hasContextualMouseHold:true)
        var total=0
        var n=0
        func advance(_ speed:Double)->Int {
            n+=1
            let now=Double(n)*dt
            c.confirmHeld(now:now)
            _=c.sample(y:speed,dt:dt,now:now)
            let delta=c.continuation(now:now)
            expect(delta.x==0 && (delta.y==0 || c.lastStepWasFine),"direct uses only pixel units")
            return Int(delta.y)
        }
        for i in 1...hz/2 {let v=advance(12);if Double(i)*dt<0.22 {expect(v==0,"protect taps")}}
        for _ in 0..<count {total+=advance(rate)}
        for _ in 0..<hz/2 {expect(advance(0)==0,"no movement at rest")}
        var reverse=0
        for _ in 0..<hz/4 {reverse+=advance(-4)}
        expect(abs(reverse+48)<=1,"reverse without a flick")
        _=c.end(now:Double(n)*dt)
        expect(c.continuation(now:Double(n+1)*dt)==(0,0),"no release tail")
        return total
    }
    expect(abs(directTravel(4,hz/2)-96)<=1 && abs(directTravel(8,hz/4)-96)<=1,"equal distances, no acceleration")
}
do {
    let h=Harness(),c=h.heldScroll
    c.hasDirectScrolling=true;c.begin(now:0,sustain:true,hasContextualMouseHold:true)
    for i in 1...45 {let now=Double(i)/100;h.sample(x:0,y:6,now:now);h.tick(now)}
    expect(!h.posted.isEmpty && h.posted.allSatisfy{NSEvent(cgEvent:$0)?.hasPreciseScrollingDeltas==true},"native precise deltas")
    _=c.end(now:0.46);h.posted.removeAll()
    c.begin(now:1,sustain:true,hasContextualMouseHold:true)
    for i in 1...35 {let now=1+Double(i)/100;h.sample(x:120,y:0,now:now);h.tick(now)}
    expect(h.nativeScroll.active && !h.posted.isEmpty,"sideways native gesture stays active")
}
// A fast release and re-press must match a clean start reading for reading.
// Within one hold, deliberate repeat flicks should still build up speed.
do {
    for sign in [-1.0,1.0] {
        for interval in [0.001,0.035,0.110,0.295,0.56] {
            let c=WandHeldScroll(),fresh=WandHeldScroll()
            func begin(_ h:WandHeldScroll,_ at:Double) {
                h.hasFinePageScroll=true;h.hasScrollDirectionLock=true
                h.hasScrollBrake=true;h.hasRelativeBrake=true
                h.begin(now:at,sustain:true,resolving:true,hasContextualMouseHold:true)
                _=h.setTarget(scrollable:true,now:at,confirmedPage:true)
            }
            func advance(_ h:WandHeldScroll,_ now:Double,_ rate:Double)->Int32 {
                h.confirmHeld(now:now)
                _=h.sample(y:rate*sign,dt:0.01,now:now)
                return h.continuation(now:now).y
            }
            begin(c,0)
            for i in 1...35 {_=advance(c,Double(i)/100,i<21 ? 78:0)}
            let first=abs(c.sustained.velocityY)
            for i in 36...55 {_=advance(c,Double(i)/100,85)}
            expect(abs(c.sustained.velocityY)>first && first>0,"repeat boost inside one hold")
            _=c.finishPage(now:0.55,duration:0.55)
            _=c.end(now:0.55)
            expect(c.sustained.velocityY==0 && c.continuation(now:0.551).y==0,"immediate stop")
            let next=0.55+interval
            begin(c,next);begin(fresh,next)
            for i in 1...60 {
                let at=next+Double(i)/100,rate:Double=i<12 ? 0:9
                let y=advance(c,at,rate),baseline=advance(fresh,at,rate)
                expect(y==baseline && c.sustained.velocityY==fresh.sustained.velocityY,"fresh per-press rate and output")
            }
            expect(c.sustained.velocityY*sign>0 && abs(c.sustained.velocityY)<first,"separate slower press")
            expect(c.restartPageAfterLostRelease(now:next+0.61),"press count proves a missing up")
            expect(c.sustained.velocityY==0 && c.sustained.referenceSpeed==0 && c.continuation(now:next+0.63).y==0,"no inherited motion")
            for i in 1...35 {_=advance(c,next+0.64+Double(i)/100,-14)}
            expect(c.sustained.velocityY*sign<0,"fresh stroke chooses its own direction")
        }
    }
}
// Tiny straight attempts can finish before the hold qualifies. The first
// emitted line should depend on the stroke, not on where a timer fell.
for hz in [100.0,104,167,208,416] {
 for sign in [-1.0,1.0] {
  for rate in [3.9,5.9,6.1,7.5] {
   for mode in ["page","repeated","noise","drag","unconfirmed","tap","late","end","disabled","earlyOff","oldFlick"] {
    let c=WandHeldScroll()
    c.sustained.hasSmoothing=false;c.hasScrollDirectionLock=mode != "disabled"
    c.hasEarlyRecognition=mode != "earlyOff";c.earlyScrollVersion=mode=="oldFlick" ? 1:0
    c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    let duration=mode=="tap" ? 0.165 : mode=="repeated" ? 1.366 : mode=="end" ? 0.231:0.271
    var sent=0
    for i in 1...Int(duration*hz) {
        let now=Double(i)/hz
        if c.resolving && now>=(mode=="late" ? 0.24:0.012) {
            _=c.setTarget(scrollable:mode != "drag",now:now,confirmedPage:!["unconfirmed","earlyOff","oldFlick"].contains(mode))
        }
        c.settleTarget(now:now);c.confirmHeld(now:now)
        let start=mode=="repeated" ? 0.82:0.05
        let y=mode=="noise" ? (i%2==0 ? rate:-rate):
           (now>start && now<start+0.475/rate ? sign*rate:0.0)
        _=c.sample(x:0.18*sin(now*64),y:y,dt:1/hz,now:now)
        if mode != "end" && i%max(1,Int(hz/50))==0 {
            let out=c.continuation(now:now)
            expect(out.x==0 && Double(out.y)*sign>=0,"no unwanted direction")
            if ["unconfirmed","late","earlyOff","oldFlick"].contains(mode) && now<c.holdSeconds {expect(out==(0,0),"uncertain target cannot steal a tap")}
            sent+=Int(abs(out.y))
        }
    }
    let final=c.finishPage(now:duration,duration:duration)
    if sent>0 {expect(final==0,"never double-pay")}
    sent+=Int(abs(final))
    // Unknown and timed-out probes keep the normal held-scroll fallback;
    // Off and the original flick preview retain their earlier threshold.
    // Found and fixed by GPT-6.1 Sol.
    expect((sent>0)==["page","repeated","end","unconfirmed","late"].contains(mode),"short stroke "+mode+" "+String(hz)+" / "+String(rate))
   }
  }
  // A repeated 165 ms page stroke is not a stationary tap before a drag.
  for test in ["repeat","other","still","late","off","knock"] {
    let c=WandHeldScroll()
    c.sustained.hasSmoothing=false;c.hasScrollDirectionLock=true
    c.hasEarlyRecognition=test != "off"
    func run(_ start:Double, _ seconds:Double, _ initial:Bool)->Int32 {
        c.begin(now:start,sustain:true,resolving:true,hasContextualMouseHold:true)
        precondition(c.setTarget(scrollable:true,now:start+0.01,confirmedPage:true))
        for i in 1...Int(hz*seconds) {
            let now=start+Double(i)/hz
            c.confirmHeld(now:now)
            let rate=initial ? 25.0 : test=="knock" ? (i==3 ? 42:0) : test=="still" ? 0 : test=="other" ? -3:3
            _=c.sample(x:0,y:rate*sign,dt:1/hz,now:now)
            _=c.continuation(now:now)
        }
        let last=c.finishPage(now:start+seconds,duration:seconds)
        _=c.end(now:start+seconds)
        return last
    }
    _=run(0,0.31,true)
    let last=run(test=="late" ? 1.2:0.48,0.165,false)
    expect(test=="repeat" ? Double(last)==sign:last==0,"repeat requires a recent matching page stroke "+test)
  }
 }
}
// The output unit change must preserve the existing stroke-to-speed mapping.
// Fractional wheel travel remains in the controller; late ticks retain their cap.
let lines=WandHeldScroll(),pixels=WandHeldScroll();lines.begin(now:0,sustain:true);pixels.begin(now:0,sustain:true)
var lineTotal:Int32=0,pixelTotal:Int32=0
for i in 1...100 {
 let t=Double(i)*0.01
 for h in [lines,pixels] {h.confirmHeld(now:t);_=h.sample(x:0,y:i<=50 ? 8:0,dt:0.01,now:t)}
 if i%2==0 {lineTotal+=lines.continuation(now:t).y;pixelTotal+=pixels.continuation(now:t,pageUnitsPerLine:10).y}
 expect(lines.sustained.velocityY==pixels.sustained.velocityY,"same speed curve and stroke decisions")
}
expect(abs(Double(pixelTotal)-10*Double(lineTotal))<10,"fractional physical travel preserved within one line")
let before=lines.sustained.velocityY
let capped=lines.sustained.tick(now:100)
expect(capped.y<=Int32(ceil(before*0.05))+1,"late ticks keep the 50 ms cap, never replaying a backlog")
_=lines.end(now:100);expect(lines.continuation(now:100.02)==(0,0),"release stops output")

// Every vertical/diagonal page sample uses ordinary wheel events.
// Even a tick whose rounded y is zero remains a page, never a history swipe.
for pair in [(0.0,8.0),(12.0,12.0)] {
 let h=Harness();h.heldScroll.begin(now:0,sustain:true)
 for i in 1...100 {let t=Double(i)*0.01;h.sample(x:pair.0,y:pair.1,now:t);if i%2==0 {h.tick(t)}}
 expect(!h.posted.isEmpty && h.posted.allSatisfy(ordinaryPage),"vertical and diagonal pages use ordinary wheel events")
 expect(!h.nativeScroll.active && h.posted.allSatisfy{$0.location==h.anchor},"pages retain their anchor without native swipe state")
 h.posted=[];h.postSustainedScroll(x:1,y:0,at:h.anchor)
 expect(h.posted.count==1 && ordinaryPage(h.posted[0]),"a diagonal tick rounding to y=0 stays on the page transport")
}

// The first wheel tick owns a clear vertical flick. The later fine
// page steps and the existing 220 ms decision for other presses are separate.
func firstPage(_ dx:Double,_ dy:Double,confirmed:Bool=true,context:Bool=true,answer:Bool=true,
               release:Int=400,fine:Bool=true,changeAt:Int=1000,step:Int=5,early:Bool=true)->Int {
 let h=Harness(),c=h.heldScroll
 c.hasEarlyRecognition=early;c.hasFinePageScroll=fine;c.sustained.hasSmoothing=false
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:context)
 if answer {precondition(c.setTarget(scrollable:true,now:0.04,confirmedPage:confirmed))}
 var first=0
 for ms in 1..<release {
  let t=Double(ms)/1000
  if ms>=50 && ms%step==0 {
   c.confirmHeld(now:t);c.settleTarget(now:t)
   _=c.sample(x:dx,y:ms<changeAt ? dy:-dy,dt:Double(step)/1000,now:t)
  }
  if ms%20==0 {h.tick(t)}
  if !h.posted.isEmpty && first==0 {first=ms}
 }
 if first>0 && first<220 {
  let event=h.posted[0]
  expect(c.earlyVertical && !c.earlyHorizontal && (ordinaryPage(event) || (fine && precisePage(event) && abs(event.getIntegerValueField(.scrollWheelEventPointDeltaAxis1))==1)),"first page step, never a sideways swipe")
 }
 let count=h.posted.count
 let consumed=c.end(now:Double(release)/1000)
 expect(consumed==(first>0 || release>=220),"only an emitted early flick consumes a short tap")
 h.tick(Double(release)/1000+0.02)
 expect(h.posted.count==count,"no page tail after release")
 return first
}
// Use the actual held-scroll timer and the signed line events. Keep
// the same 50 ms press protection, with target lookup running in parallel.
func pageStart(hz:Int,sign:Double,peak:Double,probe:Double,version:Int,kind:String="rise")->Int {
 let h=Harness(), c=h.heldScroll
 c.hasEarlyRecognition=true;c.earlyScrollVersion=version
 c.hasScrollDirectionLock=true;c.hasScrollBrake=true;c.hasRelativeBrake=true
 c.sustained.hasSmoothing=false
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
 var tick=c.timerInterval, first=0
 for i in 1...Int(Double(hz)*0.40) {
  let t=Double(i)/Double(hz)
  while tick<t-1e-10 {
   if tick>=0.05 {
    let count=h.posted.count
    h.tick(tick)
    if h.posted.count>count && first==0 {
     first=Int((tick*1000).rounded())
     // A diagonal still builds a separate horizontal line event.
     let vertical=h.posted[count...].filter{$0.getIntegerValueField(.scrollWheelEventDeltaAxis1) != 0}
     expect(vertical.count==1 && (kind=="diagonal" || h.posted.count==count+1),"no burst of page events")
     let e=vertical[0]
     expect(ordinaryPage(e) && sign*Double(e.getIntegerValueField(.scrollWheelEventDeltaAxis1))>0 &&
            e.location==h.anchor,"signed page start")
    }
   }
   tick+=c.timerInterval
  }
  if c.resolving && t>=probe {
   _=c.setTarget(scrollable:true,now:t,confirmedPage:kind != "unknown")
  }
  c.confirmHeld(now:t);c.settleTarget(now:t)
  if t>=0.05 {
   let ramp=peak*min(1,(t-0.05)/0.090)
   let y=kind=="knock" ? (t<0.075 ? peak:0) : kind=="constant" ? peak :
          kind=="jitter" && i%2==0 ? -ramp : ramp
   _=c.sample(x:kind=="diagonal" ? y*0.6:0.08*sin(t*32),y:sign*y,dt:1/Double(hz),now:t)
  }
 }
 let end=h.posted.count
 _=c.end(now:0.4);h.tick(0.45)
 expect(end==h.posted.count,"start must not leave a tail")
 return first
}
for hz in [104,167,208,416] {
 for sign in [-1.0,1.0] {
  for peak in [8.0,16,25,60,120] {
   let old=pageStart(hz:hz,sign:sign,peak:peak,probe:0.029,version:2)
   let now=pageStart(hz:hz,sign:sign,peak:peak,probe:0.029,version:0)
   expect(now>0 && now<=old,"an established stroke never starts later")
   if peak>=16 && peak<=60 {expect(now<old && now>=110,"rising tilt starts earlier on a confirmed page")}
  }
  for kind in ["unknown","knock","jitter","diagonal","constant"] {
   let previous=pageStart(hz:hz,sign:sign,peak:25,probe:0.013,version:2,kind:kind)
   expect(pageStart(hz:hz,sign:sign,peak:25,probe:0.013,version:0,kind:kind)==previous,"reject or preserve "+kind)
  }
  expect(pageStart(hz:hz,sign:sign,peak:25,probe:0.240,version:0)>=220,"no guessed early scroll on an unresolved target")
 }
}
// A single physical knock must not qualify even if smaller samples
// carry the total past the travel and strong-reading thresholds.
var knock=WandEarlyScrollIntent()
for dy in [700.0,50,50,50,50] {knock.sample(x:0,y:dy,dt:0.01,canSwipe:false)}
expect(!knock.allowsPageFlick(velocity:90),"a single large sample dominates")
var sparse=WandEarlyScrollIntent()
for _ in 0..<3 {sparse.sample(x:0,y:300,dt:0.01,canSwipe:false)}
expect(!sparse.allowsPageFlick(velocity:90),"three readings cannot qualify")
sparse.sample(x:0,y:300,dt:0.01,canSwipe:false)
expect(sparse.allowsPageFlick(velocity:90) && !sparse.allowsPageFlick(velocity:-90),"only the intended direction")
var uncertain=WandEarlyScrollIntent()
for i in 0..<30 {uncertain.sample(x:i%2==0 ? -16:16,y:24,dt:0.005,canSwipe:false)}
expect(!uncertain.allowsPageFlick(velocity:9,held:0.20),"wobble over distance")
expect(!knock.allowsPageFlick(velocity:90,held:0.20),"a knock remains a knock after waiting")
for sign in [-1.0,1.0] {
 for fine in [true,false] {
  expect(firstPage(0,sign*120,release:180,fine:fine)==120,"fast straight stroke starts at next wheel tick")
  expect(firstPage(0,sign*120,release:180,fine:fine,step:10)==120,"same decision across sample rates")
  expect(firstPage(0,sign*60,release:180,fine:fine)==0,"moving tap which fooled the sideways rule remains a tap")
 }
 expect(firstPage(0,sign*120,release:119)==0,"release before wheel tick preserves the tap")
 expect(firstPage(0,sign*120,early:false)==220,"turn off early stroke recognition without disabling page scroll")
 expect(firstPage(0,sign*120,confirmed:false)==220,"unknown target waits")
 expect(firstPage(0,sign*120,answer:false)==220,"pending probe waits")
 expect(firstPage(0,sign*120,context:false)==220,"other control profiles wait")
 for step in [2,5,10,20] {
  expect(firstPage(0,sign*25,step:step)==180,"clear slow direction qualifies across report rates")
  expect(firstPage(0,sign*60,release:180,step:step)==0,"180 ms tap still clicks")
  expect(firstPage(0,sign*6,step:step)==180,"slow travel beyond the ordinary distance floor")
 }
 expect(firstPage(0,sign*25,release:179)==0,"released before confidence")
 expect(firstPage(0,sign*25,confirmed:false)==220,"uncertain area still waits")
 expect(firstPage(0,sign*25,release:215,changeAt:155)==0,"late reversal is not a sure direction")
 expect(firstPage(0,sign*0.5,release:210)==0,"straight drift too short to scroll")
 expect(firstPage(12,sign*25,release:210)==0,"diagonal motion remains ambiguous")
 expect(firstPage(0,sign*2)==360,"slow coherent travel unchanged")
 expect(firstPage(90,sign*120,release:180)==0,"diagonal tap waits")
 expect(firstPage(0,sign*120,release:155,changeAt:115)==0,"reversal before emission stays quiet")
}
// Preserve the original Fine preview, including the first wheel line and stop.
for rate in [-1.0,1.0,80.0] {
 let a=Harness(),b=Harness()
 b.heldScroll.hasFinePageScroll=true;b.heldScroll.finePageVersion=1
 for h in [a,b] {h.heldScroll.begin(now:0,sustain:true)}
 var firstA=0,firstB=0
 for i in 1...350 {
  let t=Double(i)/100
  for h in [a,b] {h.sample(x:0,y:rate,now:t);if i%2==0 {h.tick(t)}}
  if firstA==0 && !a.posted.isEmpty {firstA=i}
  if firstB==0 && !b.posted.isEmpty {firstB=i}
  expect(a.heldScroll.sustained.velocityY==b.heldScroll.sustained.velocityY,"speed must agree")
 }
 expect(firstA>0 && firstB==firstA && ordinaryPage(b.posted[0]),"same first line")
 if abs(rate)==1 {
  expect(b.posted.count>a.posted.count*2,"finer slow output")
  let finePixels=b.posted.dropFirst().reduce(0){$0+abs(Int($1.getIntegerValueField(.scrollWheelEventPointDeltaAxis1)))}
  let ordinaryPixels=(a.posted.count-1)*Int(WandSustainedScroll.pagePixelsPerLine)
  print("Fine replay",rate,"starts",firstA,firstB,"posts",a.posted.count,b.posted.count,"travel",ordinaryPixels,finePixels)
  expect(abs(finePixels-ordinaryPixels)<Int(WandSustainedScroll.pagePixelsPerLine),"same travel to within one pending line")
  expect(b.posted.dropFirst().allSatisfy{NSEvent(cgEvent:$0)!.hasPreciseScrollingDeltas && $0.location==b.anchor},"anchored pixels")
 } else {expect(b.posted.count==a.posted.count && b.posted.allSatisfy(ordinaryPage),"fast scrolling unchanged")}
 let before=b.posted.count;_=b.heldScroll.end(now:3.5);b.tick(3.52)
 expect(before==b.posted.count,"no release tail")
}
// Compare real events from an identical motion profile with the main flag on
// and off. The 50 ms press guard precedes the first accepted motion report.
func trial(_ rate:Double,_ smooth:Bool=true,x:Double=0,confirmed:Bool=true,release:Int=1001,step:Int=5,app:String?=nil,fineVersion:Int=0,startVersion:Int=0)->(Int,Harness) {
 let h=Harness(),c=h.heldScroll
 c.earlyScrollVersion=startVersion
 c.hasFinePageScroll=true;c.finePageVersion=fineVersion;c.hasSmoothPageScroll=smooth;c.sustained.hasSmoothing=false
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
 precondition(c.setTarget(scrollable:true,now:0.02,confirmedPage:confirmed,bundleIdentifier:app))
 var first=0
 for ms in 1..<release {
  let t=Double(ms)/1000
  if ms>=50 && ms%step==0 {
   c.confirmHeld(now:t)
   _=c.sample(x:x,y:rate,dt:Double(step)/1000,now:t)
  }
  if ms%Int((c.timerInterval*1000).rounded())==0 {h.tick(t)}
  if first==0 && !h.posted.isEmpty {first=ms}
 }
 return (first,h)
}
func precisePage(_ event:CGEvent)->Bool {
 let n=NSEvent(cgEvent:event)!
 return n.hasPreciseScrollingDeltas && n.phase.isEmpty && n.momentumPhase.isEmpty
}
func dy(_ e:CGEvent)->Int64 {e.getIntegerValueField(.scrollWheelEventPointDeltaAxis1)}
// Chromium uses the point field on a precise event and multiplies the
// Cocoa wheel delta by 40. Check the app-facing distance per second.
func chromium(_ e:CGEvent)->Double {
 let n=NSEvent(cgEvent:e)!
 return n.hasPreciseScrollingDeltas ? Double(dy(e)):Double(n.deltaY)*40
}
// Compare the real first delivered events with V3. Exactly one normal tick
// at a held speed, regardless of how long it took to confirm the target.
do {
 func start(_ app:String,_ lines:Double,_ version:Int,_ late:Bool=false,_ enabled:Bool=true,_ tilt:Double=0)->(Int,[Double],Double) {
  let h=Harness(),c=h.heldScroll
  c.hasPageRamp=true;c.hasEarlyRecognition=enabled;c.earlyScrollVersion=version
  c.hasScrollBrake=true;c.hasRelativeBrake=true;c.hasScrollDirectionLock=true
  c.sustained.hasSmoothing=false
  c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
  let known=app != "unknown"
  precondition(c.setTarget(scrollable:true,now:0.01,confirmedPage:known,bundleIdentifier:known ? app:nil))
  var low=0.0,high=400.0
  for _ in 1...48 {
   let mid=(low+high)/2
   if c.sustained.linesPerSecond(peak:mid)<abs(lines) {low=mid} else {high=mid}
  }
  var first=0,steps=[Double]()
  for i in 10...140 {
   let now=Double(i)/200,rate=copysign(high,lines)
   c.confirmHeld(now:now)
   _=c.sample(x:tilt*rate,y:rate,dt:0.005,now:now)
   if i%4 != 0 || (late && i<60) {continue}
   h.posted.removeAll();h.tick(now)
   if first==0 && h.posted.isEmpty {continue}
   if first==0 {first=i*5}
   steps.append(h.posted.map(chromium).reduce(0,+))
  }
  let count=h.posted.count;_=c.end(now:0.701);h.tick(0.72)
  expect(h.posted.count==count,"no tail on release")
  return(first,steps,steps.dropFirst().reduce(0,+))
 }
 for sign in [-1.0,1] {
  for app in ["com.openai.codex","com.google.Chrome","com.apple.TextEdit","unknown"] {
   for late in [false,true] {
    for tilt in [0.0,0.67] {
     let (first,steps,later)=start(app,sign*60,0,late,true,tilt)
     let (old,previous,prior)=start(app,sign*60,3,late,true,tilt)
     expect(first>0 && old==first && steps.count==previous.count,"same first response and clock")
     expect(steps.first==sign*40 && previous.first==sign*160,"one normal first wheel line instead of four")
     expect(abs(later-prior)<=40,"same held speed after first tick to within one line")
    }
   }
   for choice in [1,2,3] {
    expect(start(app,sign*60,choice).1.first==sign*160,"keep earlier first steps")
   }
   expect(start(app,sign*60,0,false,false).1.first==sign*160,"off keeps ordinary wheel")
   expect(start(app,sign*150,0).1.first==sign*120,"fast start can still send three lines")
  }
  for app in ["com.openai.codex","com.google.Chrome"] {
   expect(start(app,sign*49.9,0).1.first==sign*40 && start(app,sign*50.1,0).1.first==sign*40,"one wheel line on either side of handover")
   expect(start(app,sign*4,0).1==start(app,sign*4,3).1,"crawl unchanged")
  }
 }
}
for app in ["com.openai.codex","com.google.Chrome"] {
 let (_,slow)=trial(2,app:app)
 expect(slow.posted.map(dy)==trial(2).1.posted.map(dy),"same small steps for slow input")
 let (_,old)=trial(60,false,app:app,startVersion:3)
 expect(trial(60,app:app).1.posted.map(chromium)==old.posted.map(chromium),"same fast wheel in Chromium")
 var previous=0.0
 for rate in stride(from:26.0,through:30.0,by:0.25) {
  let (_,h)=trial(rate,app:app)
  let precise=precisePage(h.posted.last!)
  let distance=h.posted.suffix(precise ? 60:30).map(chromium).reduce(0,+)
  if previous>0 {expect(distance>=previous-40 && distance<previous*1.07,"no sudden jump between pixels and wheel")}
  previous=distance
 }
 let c=slow.heldScroll
 c.begin(now:2,sustain:true,resolving:true,hasContextualMouseHold:true)
 expect(!c.sustained.hasChromiumWheel,"no app identification inherited by the next hold")
 expect(!c.setTarget(scrollable:true,now:2.3,confirmedPage:true,bundleIdentifier:app) && !c.sustained.hasChromiumWheel,"late reply cannot change the scale")
}
// Use the real V3 button, brake, timer and CGEvent path. The same sample
// series must keep its hand speed and start time regardless of output units.
func pageRun(_ sign:Double,_ app:String?,_ enabled:Bool,_ brake:Double,_ boost:Double=0,
             start:Double=22,confirmed:Bool=true,ramp:Int=0)->(speed:Double,first:Int,travel:Double,precise:Bool) {
 let h=Harness(),c=h.heldScroll
 c.hasPageRamp=enabled;c.pageRampVersion=ramp;c.hasEarlyRecognition=true;c.hasScrollBrake=true
 c.hasRelativeBrake=true;c.hasScrollDirectionLock=true;c.sustained.hasSmoothing=false
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
 precondition(c.setTarget(scrollable:true,now:0.01,confirmedPage:confirmed,bundleIdentifier:app))
 c.pageRampVersion=ramp==1 ? 0:1
 c.hasPageRamp = !enabled // A settings change can't switch units during this hold.
 var first=0
 for i in 1...1300 {
  let t=Double(i)/200
  let y:Double = i<=10 ? 0:i<=104 ? start:i<=140 ? 0:i<=200 ? -brake:i<=240 ? 0:i<=292 ? boost*min(1,Double(i-240)/24):0
  c.confirmHeld(now:t)
  _=c.sample(x:0,y:y*sign,dt:0.005,now:t)
  h.finishHorizontalStrokeIfNeeded()
  if i%4==0 {h.tick(t)}
  if first==0 && !h.posted.isEmpty { first=i }
  if i==300 {h.posted.removeAll()}
 }
 let travel=h.posted.map(chromium).reduce(0,+)*sign/5
 expect(first>0 && travel>0 && h.posted.allSatisfy{chromium($0)*sign>0 && $0.location==h.anchor},"forward, anchored travel only")
 let precise=h.posted.allSatisfy(precisePage)
 expect(precise || h.posted.allSatisfy(ordinaryPage),"stable unit at a steady speed")
 return (c.sustained.velocityY*sign,first,travel,precise)
}
for sign in [-1.0,1] {
 for app in ["com.openai.codex","com.google.Chrome"] {
  let below=pageRun(sign,app,true,11.29502),above=pageRun(sign,app,true,11.14113)
  let old=pageRun(sign,app,false,11.14113)
  expect(below.precise && above.precise && !old.precise && old.travel>3.8*above.travel,"compare 352 at 10.1")
  expect(abs(below.travel-99)<0.3 && abs(above.travel-101)<0.3,"smooth across ten in either direction")
  expect(above.speed==old.speed && above.first==old.first,"no input wait or brake change")
  let push=pageRun(sign,app,true,17.74363,4)
  expect(push.precise && abs(push.speed-8.485)<0.01 && abs(push.travel-84.85)<0.3,"small push after braking to three stays precise")
  expect(pageRun(sign,app,true,0,4)==pageRun(sign,app,false,0,4),"an unbraked second flick stays on the wheel")
  let light=pageRun(sign,app,true,1.5)
  expect(light.precise && light.travel>light.speed*39,"a light brake avoids a sudden drop in scale")
  let again=pageRun(sign,app,true,17.74363,12)
  expect(again.speed>10 && again.speed<50 && again.precise && again==pageRun(sign,app,true,17.74363,12,ramp:1),"return through moderate speeds stays gradual")
  let uncertain=pageRun(sign,app,true,11.14113,confirmed:false)
  // A failed role lookup uses the normal fallback recognition timing.
  let fallback=pageRun(sign,app,false,11.14113,confirmed:false)
  expect(uncertain.speed==fallback.speed && uncertain.first==fallback.first,"keep fallback recognition")
  let u=max(0,(uncertain.speed-10)/40)
  expect(uncertain.precise && abs(uncertain.travel-uncertain.speed*(10+30*u*u*(3-2*u)))<0.25,"known window, unavailable role "+String(describing:uncertain))
  let fast=pageRun(sign,app,true,0,start:80)
  expect(!fast.precise && fast==pageRun(sign,app,false,0,start:80),"fast wheels are unchanged")
  for target in [4.0,9.9,10,10.1,15,25,35,45,49.9,50.1] {
   var lo=0.0,hi=80.0
   // Resolve the target more precisely than the rounding tolerance at 10.
   for _ in 0..<48 {
    let mid=(lo+hi)/2
    if WandSustainedScroll().linesPerSecond(peak:mid)<target {lo=mid}else{hi=mid}
   }
   let fresh=pageRun(sign,app,true,0,start:hi)
   let run=pageRun(sign,app,true,0,start:hi,ramp:1)
   expect(fresh.first==run.first && fresh.speed==run.speed,"unchanged first response and actual speed")
   if target<=10 {
    expect(fresh==run && fresh.precise,"a fresh crawl stays precise")
   } else {
    expect(fresh==pageRun(sign,app,false,0,start:hi) && !fresh.precise,"ordinary wheel on a fresh flick")
   }
   let u=max(0,min(1,(target-10)/40)),distance=target*(10+30*u*u*(3-2*u))
   expect(abs(run.speed-target)<0.001 && run.precise==(target<50),"expected speed and handover at "+String(target)+" got "+String(run.speed))
   expect(abs(run.travel-distance)<(run.precise ? 0.25:8.01),"held travel within one delivered unit")
  }
  let h=Harness(),c=h.heldScroll
  c.hasPageRamp=true;c.hasScrollDirectionLock=true;c.sustained.hasSmoothing=false
  c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
  precondition(c.setTarget(scrollable:true,now:0.02,confirmedPage:true,bundleIdentifier:app))
  for i in 1...23 {h.sample(x:0,y:i<=12 ? sign*4:0,now:Double(i)/100)}
  let step=c.finishPage(now:0.231,duration:0.231)
  expect(step==Int32(sign) && c.lastStepWasFine,"one precise pixel when releasing before the first tick")
  expect(c.finishPage(now:0.232,duration:0.232)==0,"no release tail")
  _=c.end(now:0.233)
  c.begin(now:0.5,sustain:true,resolving:true,hasContextualMouseHold:true)
  precondition(c.setTarget(scrollable:true,now:0.51,confirmedPage:true,bundleIdentifier:app))
  for i in 1...23 {h.sample(x:0,y:i<=12 ? sign*12:0,now:0.5+Double(i)/100)}
  expect(c.finishPage(now:0.731,duration:0.231)==Int32(sign) && !c.lastStepWasFine,"a fresh short flick releases one normal line")
  expect(c.finishPage(now:0.732,duration:0.232)==0,"normal line paid once")
  c.begin(now:1,sustain:true,resolving:true,hasContextualMouseHold:true)
  expect(!c.sustained.hasChromiumWheel && !c.setTarget(scrollable:true,now:1.3,confirmedPage:true,bundleIdentifier:app),"no stale or late target")
 }
 for app in ["com.apple.TextEdit",nil] {
  expect(pageRun(sign,app,true,11.14113)==pageRun(sign,app,false,11.14113),"unidentified and unrelated windows keep 352")
 }
}
for sign in [-1.0,1.0] {
 for step in [2,5,10,20] {
  let (first,h)=trial(sign*2,step:step)
  expect(first>=130 && first<=170,"coherent slow movement starts promptly across reporting rates")
  expect(h.posted.allSatisfy{precisePage($0) && dy($0)==Int64(sign) && $0.location==h.anchor},"single anchored pixel from the start")
  expect(h.heldScroll.sustained.summary.strokes==1,"no phantom extra flicks")
 }
 let (old,legacy)=trial(sign*2,false,fineVersion:1)
 expect(old==360 && ordinaryPage(legacy.posted[0]) && precisePage(legacy.posted[1]),"Fine V1 restores the original first notch and fine steps")
 for step in [2,5,10,20] {
  for rate in [2.0,3.0,5.0,8.0,60.0] {
   let (start,current)=trial(sign*rate,false,step:step,app:"com.openai.codex")
   let (previous,prior)=trial(sign*rate,false,step:step,app:"com.openai.codex",fineVersion:1)
   let speed=current.heldScroll.sustained.velocityY
   expect(start==previous && start>0 && speed==prior.heldScroll.sustained.velocityY,"Fine starts at the same time with unchanged speed")
   if abs(speed)<=WandSustainedScroll.fineRate {
    expect(current.posted.allSatisfy{precisePage($0) && $0.location==current.anchor && dy($0)*Int64(sign)>0},"all steps anchored, precise and signed")
    expect(dy(current.posted[0])==Int64(sign) && ordinaryPage(prior.posted[0]),"no opening wheel kick")
    let travel=current.posted.dropFirst().map(dy).reduce(0,+)
    expect(abs(Double(travel)-speed*10*Double(1000-start)/1000)<1.0001,"no opening debt or speed change")
   } else {
    expect(current.posted.map(chromium)==prior.posted.map(chromium),"fast path independent of fine version")
   }
  }
 }
 // The last few milliseconds of a tiny stroke can fall between page ticks.
 // Its sole release step must use the same unit as a timer-driven start.
 for version in [0,1,2] {
  let h=Harness(),c=h.heldScroll
  c.hasFinePageScroll=true;c.finePageVersion=version;c.hasScrollDirectionLock=true;c.sustained.hasSmoothing=false
  c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
  precondition(c.setTarget(scrollable:true,now:0.02,confirmedPage:true))
  c.finePageVersion=version==1 ? 0:1
  for i in 1...23 {h.sample(x:0,y:i<=12 ? sign*4:0,now:Double(i)/100)}
  let step=c.finishPage(now:0.231,duration:0.231)
  expect(step==Int32(sign) && c.lastStepWasFine==(version != 1),"short release keeps the version from press")
  h.postSustainedScroll(x:0,y:step,at:h.anchor)
  expect(h.posted.count==1 && precisePage(h.posted[0])==(version != 1),"short step reaches native event in correct units")
  expect(c.finishPage(now:0.232,duration:0.232)==0,"one release step")
 }
 let unknown=trial(sign*2,confirmed:false).0
 expect(unknown>=345 && unknown<=old,"unknown area still requires the full distance plus its next timer tick")
 expect(trial(sign*60,release:180).0==0,"moving tap stays a click")
 expect(trial(sign*0.5,release:210).0==0,"tiny movement cannot steal a tap")
 for rate in [0.5,1,2,5,7,8,20,25] {
  let (first,h)=trial(sign*rate)
  let speed=h.heldScroll.sustained.linesPerSecond(peak:rate)
  expect(first>0 && h.posted.allSatisfy(precisePage),"no change of units across the former ten-line boundary")
  expect(abs(h.heldScroll.sustained.velocityY-sign*speed)<0.00001,"same speed curve")
  let deltas=h.posted.map{Double(dy($0))*sign}
  expect(deltas.min()!>0 && deltas.max()!<=ceil(speed*0.1)+1,"no startup burst or catch-up")
  let expected=Double(1000-first)*speed/100
  expect(abs(deltas.dropFirst().reduce(0,+)-expected)<1.01,"fractional steps keep their speed")
  let count=h.posted.count
  _=h.heldScroll.end(now:1.001);h.tick(1.02)
  expect(h.posted.count==count,"release stops at once")
 }
 // The old line wheel and the 248 pixel path differed even with exactly
 // the same velocity. Compare what AppKit sees, from onset through the hold.
 for rate in [30.0,60,75,90,100,120,150,180,240] {
  let (first,h)=trial(sign*rate)
  let (old,legacy)=trial(sign*rate,false,startVersion:3)
  expect(first<=old && old-first<=10,"fast onset never waits for a later tick")
  let a=h.posted.map{NSEvent(cgEvent:$0)!.scrollingDeltaY}
  let b=legacy.posted.map{NSEvent(cgEvent:$0)!.scrollingDeltaY}
  expect(h.posted.allSatisfy(ordinaryPage) && a.first==b.first,"same fast first wheel step")
  expect(a.count==b.count && abs(a.reduce(0,+)-b.reduce(0,+))<=1,"normal wheel cadence and sustained travel")
  expect(h.heldScroll.sustained.velocityY==legacy.heldScroll.sustained.velocityY,"no extra gain")
 }
}
do {
 let (_,h)=trial(8,x:8)
 expect(!h.posted.isEmpty && h.posted.allSatisfy(precisePage) && !h.nativeScroll.active,"diagonal page never starts native history")
 expect(h.posted.contains{$0.getIntegerValueField(.scrollWheelEventPointDeltaAxis2) != 0 && dy($0) != 0},"both axes in one event")
 let c=h.heldScroll
 c.hasSmoothPageScroll=false
 expect(c.timerInterval==0.01,"switch change waits for the next hold")
 c.begin(now:2,sustain:true)
 expect(c.timerInterval==0.02 && c.continuation(now:2.25)==(0,0),"fresh press restores the old clock with no pending travel")
}
do {
 let (_,h)=trial(2)
 let c=h.heldScroll
 h.posted=[]
 for ms in 101...170 {
  let t=Double(ms)/100
  h.sample(x:0,y:ms<120 ? 0:ms<145 ? -35:0,now:t);h.tick(t)
 }
 expect(c.sustained.velocityY<0 && h.posted.contains{dy($0)<0},"reverses while held")
 let reversed=h.posted.filter{dy($0)<0}
 expect(reversed.allSatisfy(ordinaryPage) && dy(reversed[0]) == -10,"fast reversal starts cleanly on the new wheel direction")
 let v=abs(c.sustained.velocityY)
 c.confirmHeld(now:2.2)
 expect(Double(abs(c.continuation(now:2.2).y))<=ceil(v*0.03),"late callback cannot dump half a second of motion")
 expect(c.continuation(now:3.1)==(0,0),"lost input stops movement")
}
// A second stroke during one hold crosses the old ten-line cutoff.
// Holding still must keep the new speed, including between reports.
do {
 let (_,h)=trial(2)
 h.posted=[]
 for i in 101...160 {
  let t=Double(i)/100
  h.sample(x:0,y:i<110 ? 0:i<130 ? 18:0,now:t)
  let count=h.posted.count
  h.tick(t)
  if i>=120 {expect(h.posted.count==count+1,"no full-line stalls after accelerating")}
 }
 expect(h.heldScroll.sustained.velocityY>10 && h.posted.allSatisfy(precisePage),"medium restroke avoids long gaps between wheel events")
}
for sign in [-1.0,1.0] {
 let (_,h)=trial(sign*2)
 let c=h.heldScroll,s=c.sustained
 let original=s.velocityY
 h.posted=[]
 var steps=[Int64]()
 for i in 101...200 {
  let t=Double(i)/100
  let rate=i<110 ? 0.0 : i==110 ? 1.0 : i<119 ? 100.0 : 0.0
  h.sample(x:0,y:sign*rate,now:t)
  let count=h.posted.count
  h.tick(t)
  if s.summary.speedChanges>0 && h.posted.count>count {
   steps.append(abs(dy(h.posted.last!)))
   expect(sign*Double(dy(h.posted.last!))>0,"no reverse step in acceleration")
  }
 }
 expect(s.summary.speedChanges==1 && abs(s.velocityY-original-sign*s.linesPerSecond(peak:100))<0.001,"one extra flick earns one increase")
 expect(steps.count>40 && steps[0]>0 && steps[0]<steps[1] && steps[1]<steps[2] && steps[2]<steps[3] && steps[3]<steps[4],"extra flick accelerates over five small steps")
 expect(h.posted.suffix(30).allSatisfy(ordinaryPage),"maintains fast wheel after a slow start")
 expect(abs(Double(steps.suffix(30).reduce(0,+))-6*abs(s.velocityY))<=10,"held speed matches the old curve without compounding")
}
for sign in [-1.0,1.0] {
 let (_,h)=trial(sign*60)
 let s=h.heldScroll.sustained
 let before=s.velocityY
 h.posted=[]
 for i in 101...170 {
  let t=Double(i)/100
  h.sample(x:0,y:i<120 || i>=132 ? 0:sign*100,now:t)
  h.tick(t)
 }
 expect(s.summary.speedChanges==1 && abs(s.velocityY-before-sign*s.linesPerSecond(peak:100))<0.001,"an abrupt full-strength second flick after rest counts once")
 let rise=h.posted.filter(precisePage).map{abs(dy($0))}
 expect(h.posted.prefix(9).allSatisfy(ordinaryPage) && h.posted.suffix(19).allSatisfy(ordinaryPage),"steady fast travel keeps the wheel clock")
 expect(rise.count>=8 && rise.count<=10 && rise[1]<rise[3] && rise[3]<rise[5] && rise[5]<rise[7],"a faster flick uses small steps before returning to the wheel")
 for i in 171...210 {
  let t=Double(i)/100
  h.sample(x:0,y:i==183 ? sign*200:0,now:t);h.tick(t)
 }
 expect(s.summary.speedChanges==1,"one knock after rest cannot add speed")
}
do {
 let h=Harness(),c=h.heldScroll
 c.hasSmoothPageScroll=true
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
 precondition(c.setTarget(scrollable:true,now:0.01,confirmedPage:true))
 for i in 1...500 {
  let t=Double(i)/100
  h.sample(x:0,y:3*sin(t*2*Double.pi*9),now:t);h.tick(t)
 }
 expect(h.posted.isEmpty,"balanced hand shake does not start smooth scroll")
 c.begin(now:6,sustain:true,resolving:true,hasContextualMouseHold:true)
 precondition(c.setTarget(scrollable:true,now:6.01,confirmedPage:true))
 for i in 1...30 {
  let t=6+Double(i)/100
  h.sample(x:0,y:i==7 ? 120:0,now:t);h.tick(t)
 }
 expect(h.posted.isEmpty,"button knock cannot start smooth scroll")
}
// Axis ownership must apply before the horizontal Back/Forward sender.
for hz in [60.0,104,200,416] {
 for sign in [-1.0,1.0] {
  for smooth in [false,true] {
   let c=WandSustainedScroll()
   c.hasScrollDirectionLock=true;c.hasNativeScrollCurve = !smooth;c.hasSmoothPageScroll=smooth
   c.hasConfirmedPage=true;c.hasSmoothing=false
   func feed(_ x:Double,_ y:Double,_ seconds:Double,_ locked:Bool=false) {
    for _ in 0..<Int(hz*seconds) {
     c.sample(x:x,y:y,dt:1/hz)
     if locked {expect(c.velocityX==0 && !c.nativeSwipe && c.directionLocked,"no other axis, including halfway through a stroke")}
    }
   }
   feed(0,sign*50,0.25)
   expect(c.directionLocked && sign*c.velocityY>0,"decisive page stroke")
   feed(0,0,0.5,true);feed(80,0,0.2,true);feed(-100,5,0.25,true);feed(40,60,0.2,true)
   feed(0,0,0.45,true);feed(0,-sign*70,0.25,true)
   expect(sign*c.velocityY<0,"a real vertical reversal survives the lock")
   c.reset()
   feed(sign*60,0,0.2)
   expect(c.nativeSwipe && !c.directionLocked,"the next gesture still starts sideways")
  }
  for enabled in [true,false] {
   for page in [true,false] {
    let c=WandSustainedScroll()
    c.hasScrollDirectionLock=enabled;c.hasNativeScrollCurve=true;c.hasConfirmedPage=page;c.hasSmoothing=false
    for _ in 0..<Int(hz*0.35){c.sample(x:0,y:sign*1.25,dt:1/hz)}
    expect((c.velocityY != 0) == (enabled && page),"only clear slow motion on a confirmed page gets the shorter start")
    c.reset()
    for i in 0..<Int(hz*0.6){c.sample(x:0,y:i%2==0 ? 2:-2,dt:1/hz)}
    expect(c.velocityY==0 && !c.directionLocked,"noise is not a direction")
    c.reset()
    for _ in 0..<Int(hz*0.5){c.sample(x:0,y:sign*0.8,dt:1/hz)}
    expect(c.velocityY==0,"a very slow drift never gets the short start")
   }
  }
 }
}
// Added flicks earn their full speed just once. Compare the real hold
// classifier and its output, including the baseline, delegated app swipes
// and an explicit old Smooth trial. No simulated input leaves this harness.
for (i,expected) in [0.0,0.34375,0.625,0.84375,1.0,1.0].enumerated() {
 expect(abs(WandSustainedScroll.nativeRiseShare(Double(i)*0.02)-expected)<0.000001,"bounded 80 ms rise")
}
for sign in [-1.0,1.0] {
 for smooth in [false,true] {
  let baseline=Harness(),trial=Harness()
  for owner in [baseline,trial] {
   let c=owner.heldScroll
   c.hasNativeScrollCurve = owner === trial
   c.hasSmoothPageScroll=smooth
   c.sustained.hasSmoothing=false
   c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
   precondition(c.setTarget(scrollable:true,now:0.04,confirmedPage:true))
   expect(c.sustained.hasNativeScrollCurve == (owner===trial && !smooth),"one curve per hold")
  }
  var eased=false,finished=false
  for i in 1...180 {
   let t=Double(i)/100
   let input=sign*(i<35 ? 35:i<70 ? 0:i<92 ? Double(min(90,(i-69)*14)):i<120 ? 0:i<142 ? -55:0)
   for owner in [baseline,trial] {owner.sample(x:0,y:input,now:t)}
   if i%2 != 0 {continue}
   let a=baseline.heldScroll,b=trial.heldScroll
   let l=a.continuation(now:t),r=b.continuation(now:t)
   expect(a.lastStepWasFine==b.lastStepWasFine && a.sustained.velocityY==b.sustained.velocityY,"same decisions and speed targets")
   if i<=69 || smooth || i>125 {expect(l==r,"unchanged start, explicit override and reversal")}
   else if abs(r.y)<abs(l.y) {eased=true}
   else if eased && i>100 && r.y==l.y {finished=true}
  }
  expect(smooth || (eased && finished),"softer extra flick reaches the original target")
  for owner in [baseline,trial] {
   let c=owner.heldScroll
   expect(c.end(now:1.81) && c.continuation(now:1.84)==(0,0),"release cancels")
  }
 }
}
// Slow down a held page without reversing or mistaking a flick tail for a new stroke.
for sign in [-1.0,1.0] {
 for hz in [100.0,208,416] {
  for native in [true,false] {
   let page=WandSustainedScroll()
   page.hasSmoothing=false;page.hasNativeScrollCurve=native
   func feed(_ speed:Double,_ seconds:Double) {
    for _ in 0..<Int(hz*seconds) {page.sample(x:0,y:speed*sign,dt:1/hz)}
   }
   feed(85,0.15)
   let original=page.velocityY
   feed(18,0.18);feed(0,0.45)
   expect(original*sign>0 && page.velocityY==original,"tail and rest preserve speed")
   feed(8,0.04);feed(0,0.1)
   expect(page.velocityY==original,"a small bump must not slow the page")
   feed(12,0.3)
   expect(native ? abs(page.velocityY-sign*page.linesPerSecond(peak:12))<1e-7 : page.velocityY==original,"gentle repeat sets a slower rate only on native trial")
   if native {
    feed(0,0.1);feed(90,0.15)
    expect(abs(page.velocityY)>abs(original),"brisk repeat accelerates again")
    feed(0,0.4);feed(-55,0.2)
    expect(page.velocityY*sign<0,"real reversal still reverses")
   }
  }
 }
}
// Ethan could pause naturally, try to slow down, and get a reversal.
// The speed of the hand, not the current page speed, owns reversal.
// Neither reverse option may change the old 30 degree/s forward split.
for sign in [-1.0,1.0] {
 func forward31(_ brake:Bool,_ relative:Bool)->[Double] {
  let page=WandSustainedScroll()
  page.hasConfirmedPage=true;page.hasScrollBrake=brake;page.hasRelativeBrake=relative
  page.hasNativeScrollCurve=true;page.reset()
  var history=[Double](),time=0.0
  for v in [95.0,0,31] {
   for _ in 0..<60 {
    time+=0.005;page.sample(x:0,y:sign*v,dt:0.005,now:time);_=page.tick(now:time)
    history.append(page.velocityY)
   }
  }
  return history
 }
 let base=forward31(false,false)
 expect(base==forward31(false,true) && base==forward31(true,true) && base==forward31(true,false),"31 forward stays the same")
}
for v in [0,1,2,3,4,5,6,99] {
 let h=WandHeldScroll()
 h.resizeVersion=v
 expect(h.usesResizeCursor==(v != 1),"resize")
 h.notificationVersion=v
 h.begin(now:0,scrollable:false,sustain:false,hasContextualMouseHold:true)
 h.claimBanner()
 let swipe=(3...5).contains(v)
 let native=v==0 || v>=6
 expect(h.bannerSwipe==swipe && h.reversesBanner==(v==2),"banner")
 h.notificationVersion=native ? 5:0
 expect(h.bannerSwipe==swipe && h.fastBannerDrag==native && h.reversesBanner==(v==2),"banner in flight")
 expect(h.bannerSwipePixels(dx:24)==0,"no pre-hold swipe")
 if native {expect(h.dragStep(dx:24,dy:7).x==0,"no pre-hold drag")}
 precondition(h.startDrag(now:0.23))
 let signed=[2,-2,4,1,19,-20,-4].map{h.bannerSwipePixels(dx:$0)}
 let latest:[Int32]=[2,-2,4,3,57,-60,-4]
 let expected:[Int32] = !swipe ? Array(repeating:0,count:7):v==3 ? [-2,2,-4,-1,-19,20,4]:v==4 ? latest.map{ -$0 }:latest
 expect(signed==expected,"short swipe, tiny shake and exact reversal")
 if !swipe {
  let steps=[2,-2,4,1,19,-20,-4].map{h.dragStep(dx:$0,dy:7)}
  let expectedX=native ? latest.map{Int($0)}:[2,-2,4,1,19,-20,-4].map{v==2 ? -$0:$0}
  expect(steps.map{$0.x}==expectedX && steps.allSatisfy{$0.y==(native ? 0:7)},"direction, gain and axis")
 }
 _=h.end(now:1)
 expect(!h.bannerSwipe && !h.reversesBanner && !h.fastBannerDrag,"banner release")
 h.begin(now:2,scrollable:false)
 h.claimBanner();h.reset()
 expect(!h.bannerSwipe && !h.reversesBanner && !h.fastBannerDrag,"banner cancel")
 let d=WandDwellClick(fastStops:true)
 d.autoClickVersion=v;d.follow(true)
 d.move(dx:0,dy:0,now:0,eligible:true)
 for i in 1...8 {d.move(dx:6,dy:0,now:Double(i)*0.01,eligible:true)}
 for i in 9...11 {d.move(dx:0,dy:0,now:Double(i)*0.01,eligible:true)}
 expect(d.tick(now:0.111)==(v != 1),"brisk stop")
 expect(d.tick(now:0.3)==(v==1),"single stop")
 d.autoClickVersion=42
 expect(!d.tick(now:0.7) && d.nextDue==nil,"no stale actions")
 let smooth=WandSustainedScroll()
 smooth.hasSmoothing=false;smooth.hasSmoothPageScroll=true;smooth.smoothPageVersion=v
 for i in 1...22 {
  smooth.sample(x:0,y:90,dt:0.005)
  _=smooth.tick(now:Double(i)*0.005)
 }
 expect(smooth.velocityY>0 && smooth.sentPixels==(v==1),"vertical wheel vs pixels \\(v)")
 let horizontal=WandSustainedScroll()
 horizontal.hasSmoothing=false;horizontal.hasSmoothPageScroll=true;horizontal.smoothPageVersion=v
 for i in 1...20 {horizontal.sample(x:100,y:0,dt:0.005);_=horizontal.tick(now:Double(i)*0.005)}
 expect(horizontal.nativeSwipe && !horizontal.sentPixels,"native swipe")
}

// V1 (292) requires a fast flick. V2 (295) widens the range but loses
// braking at rest. V3 (296) requires 45°/s to reverse. Later versions
// accept a lighter burst. One explicit earlier brake owns the reversal.
for sign in [-1.0,1.0] {
    func oldBrake(_ version:Int,_ start:Double,_ rate:Double,_ pause:Double)->(Bool,Double){
        let page=WandSustainedScroll()
        page.hasScrollBrake=true;page.hasConfirmedPage=true;page.hasSmoothing=false
        page.brakeVersion=version
        var time=0.0
        func stroke(_ value:Double,_ duration:Double){
            for _ in 0..<Int(duration*200) {
                time+=0.005;page.sample(x:0,y:sign*value,dt:0.005,now:time);_=page.tick(now:time)
            }
        }
        page.reset();stroke(start,0.25);stroke(0,pause)
        let armed=page.canBrake
        stroke(-rate,0.4)
        return (armed,sign*page.velocityY)
    }
    expect(!oldBrake(1,17.2,10,0).0 && oldBrake(2,17.2,10,0).0,"first and second brake arming")
    expect(!oldBrake(2,95,10,0.4).0 && oldBrake(3,95,10,0.4).0,"only early versions lose braking after a pause")
    expect(oldBrake(3,95,38,0.4).1>0 && oldBrake(0,95,38,0.4).1<0,"earlier 45 degree threshold")
    expect(oldBrake(0,95,38,0.4)==oldBrake(99,95,38,0.4),"unknown does not select an earlier brake")
}
// Deliver real Quartz wheel objects into the harness, with an inert serial
// range reader. No live app, actual posting, trail or screenshot required.
do {
 func edgeCase(_ test:String,_ hz:Int,_ sign:Double,_ app:String,_ speed:Double,_ flick:Double) -> Bool {
    let harness=Harness(),h=harness.heldScroll,s=h.sustained
    h.hasEarlyRecognition=true;h.hasScrollDirectionLock=true;h.hasScrollBrake=true
    h.hasPageRamp=true;h.hasRelativeBrake=test != "disabled";s.hasSmoothing=false
    s.relativeBrakeVersion=test=="prior" ? 8:0
    var now=0.0,next=0.02,probes=0
    let dt=1.0/Double(hz)
    weak var scroll=s
    s.readPageEdge={p,pid,positive,done in
        probes+=1
        expect(pid==99 && p==CGPoint(x:20,y:30) && positive==(scroll!.velocityY>0),"probe the posted wheel owner, anchor and direction")
        let id:UInt?
        switch test {
        case "missing":id=nil
        case "late":id=now>=0.86 ? 1:nil
        case "changed":id=UInt(probes)
        case "growing":id=now<0.76 ? 1:nil
        case "bounce":id=probes%2==0 ? 1:nil
        default:id=1
        }
        done(id,now+(test=="stale" ? 0.07:0))
    }
    h.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    expect(h.setTarget(scrollable:true,now:0.005,confirmedPage:test != "unknown",bundleIdentifier:app,pageOwner:test=="noOwner" ? nil:99),"start")
    for n in 1...Int(Double(hz)*1.25) {
        now=Double(n)*dt
        let v=now<0.34 ? speed : now<0.86 ? 0:now<1.0 ? -flick:0
        h.confirmHeld(now:now)
        _=h.sample(x:0,y:sign*v,dt:dt,now:now)
        if now>=next {next+=0.02;harness.tick(now)}
    }
    expect(probes<=13,"limit AX work")
    if ["unknown","noOwner","prior","disabled"].contains(test) {expect(probes==0,"unexpected probe")}
    let deltas=harness.posted.map(dy)
    expect(deltas.contains{Double($0)*sign>0},"must start in original direction")
    _=h.end(now:now)
    let count=deltas.count
    harness.tick(now+0.02);expect(count==harness.posted.count,"no tail")
    return deltas.contains{Double($0)*sign<0}
 }
 for hz in [104,167,208,416] {
    for sign in [-1.0,1.0] {
        for app in ["com.openai.codex","com.google.Chrome","native"] {
            for speed in [12.0,60] {
                expect(edgeCase("edge",hz,sign,app,speed,42),"single turn at a confirmed edge "+app+" "+String(hz)+" "+String(speed))
                for test in ["missing","unknown","noOwner","prior","late","changed","growing","bounce","stale"] {
                    expect(!edgeCase(test,hz,sign,app,speed,42),"brake while unconfirmed "+test)
                }
                expect(!edgeCase("edge",hz,sign,app,speed,4),"gentle movement at the edge")
            }
        }
    }
 }
}
// Measure the brake range and actual slow steps, then hold still. Continuing
// past a full stop must clear fractions, and must never turn on this return.
do {
 func creep(_ version:Int,_ sign:Double,_ hz:Int,_ app:String) -> (Double,Double) {
    let harness=Harness(),h=harness.heldScroll,s=h.sustained
    h.hasEarlyRecognition=true;h.hasScrollDirectionLock=true;h.hasRelativeBrake=true;h.hasScrollBrake=true
    h.hasPageRamp=true;s.hasSmoothing=false;s.relativeBrakeVersion=version
    h.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    expect(h.setTarget(scrollable:true,now:0.005,confirmedPage:true,bundleIdentifier:app),"start")
    var now=0.0,next=0.02,travel=0.0,underOne=0.0,belowFour=0.0
    let dt=1.0/Double(hz)
    func move(_ rate:Double) {
        now+=dt;h.confirmHeld(now:now)
        _=h.sample(x:0,y:sign*rate,dt:dt,now:now)
        if now>=next {next+=0.02;harness.tick(now)}
    }
    for _ in 0..<(hz/3) {move(20)}
    for _ in 0..<(hz/5) {move(0)}
    while sign*s.velocityY>0.24 && now<12 {
        let rate=abs(s.velocityY)>5 ? 6.0:1.5
        move(-rate);travel+=rate*dt
        if abs(s.velocityY)<=4 && belowFour==0 {belowFour=travel}
        if abs(s.velocityY)<=1 && underOne==0 {underOne=travel}
    }
    let speed=sign*s.velocityY
    expect(speed>0.12 && speed<=0.24 && now<12,"reachable tiny speed "+String(speed))
    harness.posted=[]
    for i in 1...hz*4 {move(0.18*sin(Double(i)*0.5))}
    let steps=harness.posted.map(dy)
    expect(steps.allSatisfy{Double($0)*sign==1} && abs(Double(steps.count)-40*speed)<=1.1,"tiny single pixels "+String(steps.count))
    while sign*s.velocityY>1e-8 && now<20 {move(-1.5);travel+=1.5*dt}
    harness.posted=[]
    for _ in 0..<hz*2 {move(-1.5)}
    for _ in 0..<hz*2 {move(0)}
    expect(now<25 && abs(s.velocityY)<1e-8 && harness.posted.isEmpty,"a real stop")
    return (belowFour,travel-underOne)
 }
 for hz in [104,167,208,416] {
    for sign in [-1.0,1.0] {
        for app in ["com.openai.codex","com.google.Chrome","native"] {
            let previous=creep(8,sign,hz,app),latest=creep(0,sign,hz,app)
            expect(previous.0==latest.0 && latest.1>previous.1*1.8,"more room below one line a second")
        }
    }
 }
}
// Keep the thumb on the pad throughout. The mechanical release ends the
// scroll on its own. No intervening touch lift resets the input owner.
// Use Ethan's sequence of long and short holds, including failed AX hits,
// with synthetic motion. Compare each press with a fresh controller.
do {
 let lengths=[822,490,615,552,493,468,511,629,541,764]
 let known=[true,false,false,true,true,true,false,false,true,false]
 func run(_ h:Harness,_ length:Int,_ hz:Int,_ sign:Double,_ start:Double,_ confirmed:Bool,_ phase:Int,_ app:String)->[Int64] {
    let c=h.heldScroll,s=c.sustained
    c.hasEarlyRecognition=true;c.hasScrollBrake=true;c.hasRelativeBrake=true
    c.hasPageRamp=true;c.hasScrollDirectionLock=true;s.hasSmoothing=false
    c.begin(now:start,sustain:true,resolving:true,hasContextualMouseHold:true)
    expect(s.velocityX==0 && s.velocityY==0 && !s.canBrake && s.referenceSpeed==0,"fresh hold")
    let dt=1/Double(hz),duration=Double(length)/1000
    var clock=start, next=0.020
    let before=h.posted.count
    for i in 1...Int(duration*Double(hz)) {
       let elapsed=Double(i)*dt;clock=start+elapsed
       if (elapsed>=0.040 && elapsed-dt<0.040) {
         expect(c.setTarget(scrollable:true,now:clock,confirmedPage:confirmed,bundleIdentifier:app,pageOwner:99),"target")
       }
       let peak=phase==0 ? 60.0 : 14.0
       let hand:Double
       if elapsed<0.19 {hand=peak}
       else if elapsed<0.265 {hand=0}
       else if phase==0 {hand=0}
       else if phase==1 {hand = -65}
       else {hand = -(12+min(80,(elapsed-0.265)*450))}
       c.confirmHeld(now:clock)
       _=c.sample(x:0,y:hand*sign,dt:dt,now:clock)
       if elapsed>=next {next+=0.02;h.tick(clock)}
    }
    let end=start+duration
    let line=c.finishPage(now:end,duration:duration)
    _=c.end(now:end)
    let result=h.posted.dropFirst(before).map(dy)
    let count=h.posted.count
    h.tick(end+0.004)
    expect(h.posted.count==count,"no late wheel step after release")
    let out=result+[Int64(line)]
    expect(out.contains{sign*Double($0)>0} && !out.contains{sign*Double($0)<0},"fresh direction or single brake reversed at "+String(hz)+" length "+String(length))
    return out
 }
 for hz in [104,167,208,416] {
  for sign in [-1.0,1.0] {
   for app in ["com.openai.codex","com.google.Chrome","native"] {
    for gap in [0.015,0.075,0.30] {
     let h=Harness()
     var at=1.0
     for (i,length) in lengths.enumerated() {
       let dir=i%4<2 ? sign : -sign
       let reused=run(h,length,hz,dir,at,known[i],i%3,app)
       let clean=run(Harness(),length,hz,dir,at,known[i],i%3,app)
       expect(reused==clean,"a prior brake must not affect the next hold")
       at+=Double(length)/1000+gap
     }
    }
   }
  }
 }
}
// Ethan: the first return can be a brake even when it is faster. Only a
// distinct push after easing should turn the page at a lower hand speed.
// Exercise the real held path, including 60 Hz wheel output and release.
for hz in [104.0,167,208,416] {
 for sign in [-1.0,1.0] {
  for start in [12.0,30,60,120] {
   func counterstroke(_ kind:String,_ version:Int=0,scale:Double=1)->(reversed:Bool,rate:Double,when:Double) {
    let c=WandHeldScroll()
    c.hasFinePageScroll=false;c.hasScrollBrake=true;c.hasRelativeBrake=true
    c.hasNativeScrollCurve=false;c.hasScrollDirectionLock=true;c.sustained.hasSmoothing=false
    c.sustained.relativeBrakeVersion=version
    c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    expect(c.setTarget(scrollable:true,now:0.03,confirmedPage:true),"page target")
    var n=0,tick=0,begin=0.0,first=0.0
    func feed(_ seconds:Double,_ hand:(Double)->Double) {
     let count=Int((seconds*hz).rounded())
     for i in 1...count {
      n+=1
      let t=Double(n)/hz
      c.confirmHeld(now:t);c.settleTarget(now:t)
      _=c.sample(x:0,y:sign*hand(Double(i)/Double(count)),dt:1/hz,now:t)
      if Int(t*60)>tick {
       tick+=1
       let out=c.continuation(now:t,pageUnitsPerLine:scale)
       expect(out.x==0,"braking must not navigate")
       if sign*Double(out.y)<0 && first==0 {first=t-begin}
      }
     }
    }
    feed(0.35){start*$0};feed(0.15){_ in start};feed(0.06){_ in 0}
    begin=Double(n)/hz
    let original=c.sustained.velocityY*sign
    expect(original>0 && abs(c.sustained.referenceSpeed-start)<0.01,"hand pace")
    switch kind {
    case "creep", "creepControl", "overrun", "reboost", "above", "stillFast", "softCreep", "edgeFast", "newAfterStop":
      let target: Double
      if kind=="edgeFast" || kind=="newAfterStop" {target=4.45}
      else {target = kind=="overrun" ? 0.01 : kind=="above" ? 5.0 : kind=="stillFast" ? 7.0 : 3.8}
      // End the first brake on either side of the same absolute boundary.
      var loops=0
      while sign*c.sustained.velocityY>target && loops<Int(hz*3) {
        feed(1/hz){_ in -12}
        loops+=1
      }
      if kind=="newAfterStop" {
        expect(first==0,"first brake cannot turn")
        feed(0.15){_ in 0}
        feed(0.22){_ in -45}
        expect(first==0 && sign*c.sustained.velocityY>=0,"a fast second flick cannot turn as it crosses the threshold")
      }
      if kind=="creepControl" {feed(0.14){_ in -2}}
      else {feed(0.09){_ in 0}}
      if kind=="reboost" {feed(0.35){60*$0};feed(0.12){_ in 60};feed(0.10){_ in 0}}
      let fast = ["above","stillFast","reboost","edgeFast"].contains(kind)
      expect(fast == (sign*c.sustained.velocityY > 4),"wrong boundary fixture: "+kind+" "+String(start)+" at "+String(hz)+" "+String(c.sustained.velocityY))
      expect(first==0,"braking cannot turn on its own")
      feed(0.26){ t in kind=="softCreep" ? -11 : kind=="stillFast" ? -46-6*sin(t*32) : -45 }
      feed(0.08){_ in 0}
    case "match","faster","turn","continue":
      let multiplier = kind=="turn" ? 1.65:kind=="faster" ? 1.1:1
      feed(kind=="continue" ? 0.55:0.14){_ in -multiplier*start}
    case "hard","long","spikeDip","shortDip","longTail","throughZero","repeatedNoise":
      let top = start==12 ? 36.0:100.0
      if kind=="throughZero" {feed(0.50){_ in -16}}
      else if kind=="long" {feed(1.0){_ in -240}}
      else if kind=="repeatedNoise" {feed(0.55){-top*(1+0.18*sin(70*$0))}}
      else {
        feed(0.14){_ in -top}
        if kind=="longTail" {feed(0.35){-top*(1-$0)}}
        if kind=="spikeDip" || kind=="shortDip" {
          feed(kind=="spikeDip" ? 1/hz:0.025){_ in 0}
          feed(0.20){_ in -top}
        }
      }
    case "dent","briefDent","fasterTail","bumpyStop":
      let top=start==12 ? 36.0:100.0
      feed(0.15){_ in -top}
      feed(kind=="briefDent" ? 0.048:0.064){-top*(0.41+0.045*sin(8*$0))}
      feed(0.12){_ in -top*(kind=="fasterTail" ? 1.15:1)}
      if kind=="bumpyStop" {feed(0.3){-top*(1-$0)*(0.85+0.14*sin(18*$0))}}
    case "mildPause","mildControl","fineBump","gentleRamp","unused","steadyNoise","lateSurge":
      if kind=="unused" {feed(0.18){_ in -1.5}}
      else {feed(0.30){_ in -20}}
      if kind=="steadyNoise" {feed(0.8){-20+2*sin(80*$0)}}
      else if kind=="gentleRamp" {feed(0.70){-20-24*$0}}
      else {
       feed(0.12){_ in kind=="mildControl" || kind=="fineBump" ? -11:0}
       expect(first==0,"brake must come first")
       if kind=="fineBump" {feed(1/hz){_ in -28};feed(0.25){_ in -11}}
       else if kind=="lateSurge" {feed(0.5){_ in 0};feed(0.20){_ in -11}}
       else {feed(0.2){_ in kind=="mildControl" ? -21:-11}}
      }
      feed(0.16){_ in 0}
    case "adjust", "brief", "steady", "fineNoise", "risingAgain", "tailOnly", "bump":
      feed(0.30){_ in -20}
      if kind=="brief" {feed(0.03){_ in 0}}
      else if kind=="steady" {feed(0.1){_ in -20}}
      else if kind=="fineNoise" {feed(0.1){-11+sin(28*$0)*1.7}}
      else {feed(0.1){_ in -11}}
      expect(first==0,"control before a second flick")
      if kind=="bump" {feed(1/hz){_ in -240}}
      else if kind=="tailOnly" {feed(0.25){-11*(1-$0)}}
      else if kind=="risingAgain" {feed(0.12){ -11 - $0*34 };feed(0.08){_ in -45}}
      else {feed(0.14){_ in -45}}
      feed(0.16){_ in 0}
    case "precision","small","afterStop","afterEase","forward","brakeAgain":
      feed(0.16){_ in -12}
      if kind=="precision" || kind=="small" {feed(0.65){-3+sin(48*$0)}}
      else {feed(0.07){_ in kind=="afterEase" ? -3:kind=="forward" ? 3.5:0}}
      expect(first==0 && c.sustained.velocityY*sign>=0,"no reverse step before a new flick")
      feed(0.14){_ in kind=="small" ? -6:-36}
      if kind=="brakeAgain" {
        expect(first>0,"first direction change")
        feed(0.07){_ in 0};feed(0.25){_ in 180}
        expect(c.sustained.velocityY*sign<=0,"first return brakes again after a turn")
      }
    case "settled": feed(0.12){_ in -start*1.05};feed(1.0){_ in -start*0.55}
    case "fade": feed(0.10){_ in -start*1.1};feed(0.2){-start*1.1*(1-$0)}
    case "pump": feed(0.16){_ in -start*0.58};feed(0.06){_ in 0};feed(0.14){_ in -start*0.58}
    case "expired": feed(0.16){_ in -start*0.25};feed(0.52){_ in 0};feed(0.14){_ in -start*0.75}
    case "ramp": feed(0.12){-start*55/60*$0}
    case "singleRise": feed(0.17){-start*(0.15+0.95*$0)}
    case "recoil": feed(0.08){-start*0.5*(1-$0)};feed(0.06){_ in 0};feed(0.14){_ in -start}
    default:
      feed(0.16){_ in -start*0.25}
      if kind=="stop" || kind=="spike" || kind=="shock" {feed(0.06){_ in 0}}
      if kind=="ease" {feed(0.06){_ in -start*0.06}}
      if kind=="dip" {feed(1/hz){_ in 0}}
      if kind=="spike" || kind=="shock" {feed(1/hz){_ in -350}}
      if kind != "spike" {feed(0.14){_ in -start*0.75}}
    }
    let rate=c.sustained.velocityY*sign
    if version==0 {expect(rate<original,"a real counterstroke slows the page")}
    feed(0.08){_ in 0}
    let end=Double(n)/hz
    _=c.end(now:end)
    for i in 1...12 {expect(c.continuation(now:end+Double(i)/60)==(0,0),"release cannot replay a turn")}
    return(first>0,rate,first)
   }
   // Ethan can brake hard after a slow start. Neither speed nor continuous
   // travel grants a turn. Check real delivered steps, including the tail.
   for kind in ["match","faster","ramp","singleRise","recoil","spike","fade","hard","long","spikeDip","shortDip","longTail","throughZero","repeatedNoise","small","turn","continue","settled","dip","plateau"] {
    let result=counterstroke(kind)
    expect(!result.reversed && result.rate>=0,"one brake reversed: "+kind+" "+String(start)+" at "+String(hz))
   }
   // Keep the former relative-speed behaviour available as V7.
   for kind in ["ease","stop","precision","afterStop","afterEase","forward","expired"] {
    let result=counterstroke(kind,7)
    expect(result.reversed && result.rate<0,"missed turn: "+kind+" "+String(start)+" at "+String(hz))
   }
   expect(counterstroke("shock",7).rate==counterstroke("stop",7).rate,"a knock cannot set the next stroke speed")
   _=counterstroke("brakeAgain",7)
   for kind in ["creep","creepControl","overrun","softCreep","above","stillFast","reboost","edgeFast","newAfterStop"] {
     let actual=counterstroke(kind)
     let expected = ["creep","creepControl","overrun","softCreep","newAfterStop"].contains(kind)
     expect(actual.reversed==expected && (actual.rate<0)==expected,"V8 crawl test "+kind+" "+String(start)+" at "+String(hz))
     let prior=counterstroke(kind,8)
     expect(actual.reversed==prior.reversed && (actual.rate<0)==(prior.rate<0),"retain V8 reversal rules")
     // Slowing the page to a complete stop now takes more brake travel.
     if kind != "overrun" {expect(actual.when==prior.when,"no added wait for a fresh flick "+kind)}
     for scale in [3.0,10] {
        let scaled=counterstroke(kind,scale:scale)
        expect(scaled.reversed==expected && scaled.rate==actual.rate,"wheel scaling must not change reversal: "+kind)
     }
     if kind=="above" {expect(counterstroke(kind,7).reversed,"V7 could turn while moving faster")}
   }
   expect(counterstroke("hard",7)==counterstroke("hard",8),"V8 single braking unchanged")
   for kind in ["dent","briefDent","fasterTail","bumpyStop","fineBump","gentleRamp","steadyNoise","unused"] {
     expect(!counterstroke(kind).reversed,"no second flick: "+kind+" at "+String(hz))
   }
   for kind in ["mildControl","mildPause","lateSurge"] {
     let prior=counterstroke(kind,7)
     expect(prior.reversed && prior.rate<0,"V7 easier after braking: "+kind+" at "+String(hz))
     if start>=60 {expect(!counterstroke(kind).reversed,"V8 requires a prior crawl on both paths")}
     expect(!counterstroke(kind,6).reversed,"V6 retains its stronger flick: "+kind)
   }
   if start==60 {
    for kind in ["adjust","brief","steady","fineNoise","risingAgain"] {
     expect(counterstroke(kind,7).reversed,"V7 second flick after fine control: "+kind+" at "+String(hz))
    }
    for kind in ["adjust","brief"] {expect(!counterstroke(kind,5).reversed,"V5 retains its dip requirement")}
    for kind in ["bump","tailOnly"] {expect(!counterstroke(kind).reversed,"a bump or tail is not a new flick")}
   }
   if start==12 || start==60 {expect(counterstroke("hard",4).reversed,"V4 one hard flick")}
   if start==12 {expect(counterstroke("throughZero",4).reversed,"V4 steady crossing")}
   for kind in ["turn","ease","stop","continue","settled"] {
    expect(counterstroke(kind,4).reversed,"V4 retains "+kind)
   }
   for kind in ["pump","expired"] {expect(!counterstroke(kind,4).reversed,"V4 retains "+kind)}
   for kind in ["dip","plateau"] {
    let r=counterstroke(kind)
    expect(r.rate > -0.5*WandSustainedScroll().linesPerSecond(peak:start),"one low sample or steady effort cannot arm a flick")
   }
   if start==60 {
    expect(counterstroke("match",3).reversed && !counterstroke("stop",3).reversed,"V3 preserves the original two gestures")
    expect(counterstroke("turn",4).when<=0.075,"V4 turns on a single clear flick")
   }
  }
 }
}
// A 31-degree/s return can be a flick or a brake, depending on the start.
for hz in [100.0,167,208,416] {
 for sign in [-1.0,1.0] {
  for boost in [true,false] {
   for start in [8.0,17.2,95.0] {
    for pause in [0.0,0.35] {
     let s=WandSustainedScroll()
     s.hasConfirmedPage=true;s.hasScrollBrake=true;s.hasRelativeBrake=true;s.relativeBrakeVersion=4
     s.hasNativeScrollCurve=boost;s.hasScrollDirectionLock=true;s.hasSmoothing=false
     var clock=0.0
     func go(_ n:Double,_ seconds:Double,_ forward:Bool=false) {
      for _ in 0..<Int((seconds*hz).rounded()){
       clock+=1/hz;s.sample(x:0,y:sign*n,dt:1/hz,now:clock)
       let step=s.tick(now:clock)
       if forward {expect(Double(step.1)*sign>=0 && step.0==0,"brake stepped backwards")}
      }
     }
     s.reset();go(start,0.25);go(0,pause)
     let rate=abs(s.velocityY)
     go(-4.0,0.43,true)
     expect(s.velocityY*sign>0 && abs(s.velocityY)<rate && abs(s.referenceSpeed-start)<0.01,"first gentle correction slows")
     let reduced=s.velocityY
     go(0,0.4)
     for _ in 0..<8 {go(1.3,0.03);go(-1.3,0.03)}
     expect(abs(s.velocityY-reduced)<0.0001,"a pause or wiggle cannot turn the page")
     go(-4.0,0.2,true)
     expect(sign*s.velocityY>0 && abs(s.velocityY)<abs(reduced),"continue after a pause")
     var before=sign*s.velocityY, ticks=0
     while sign*s.velocityY>0 && ticks<Int(6*hz) {
      go(-4.0,1/hz);ticks+=1
      let v=sign*s.velocityY
      expect(v<=before+0.00001,"braking cannot speed up")
      if before<4 {expect(before-v<=4*8*log(2.0)/1.6/hz+1e-8,"one sample of the quicker slope at most")}
      before=v
     }
     expect(before<=0 && before > -0.09,"continued travel crosses smoothly")
     go(-4.0,0.22)
     expect(sign*s.velocityY < -1 && sign*s.velocityY > -2,"reverse grows from continued travel")
     let backwards=s.velocityY
     go(0,0.24)
     expect(abs(s.velocityY-backwards)<0.001,"holding still must not grow reverse speed")
     s.reset(now:clock);go(start,0.25);go(-4,0.4);go(0,0.4)
     go(-start,0.48)
     expect(s.velocityY*sign<0,"sustained travel after braking should reverse")
     s.reset(now:clock);go(start,0.25);go(-31,0.28)
     expect((s.velocityY*sign>0)==(start>31),"same return different reference")
     s.reset(now:clock);go(-8,0.32);expect(s.velocityY*sign<0,"new hold starts freely")
    }
   }
  }
 }
}
func reverseRamp(_ hz:Double,_ sign:Double,_ initial:Double,_ version:Int, kind:Int=0,_ enabled:Bool=true)->(Double,Double,Double) {
 let s=WandSustainedScroll()
 s.hasConfirmedPage=true;s.hasScrollBrake=true;s.hasRelativeBrake=enabled
 s.relativeBrakeVersion=version;s.hasNativeScrollCurve=false;s.hasScrollDirectionLock=true;s.hasSmoothing=false
 s.reset()
 var now=0.0
 func feed(_ rate:Double) {
   now+=1/hz;s.sample(x:0,y:sign*rate,dt:1/hz,now:now)
   let step=s.tick(now:now)
   expect(step.0==0,"a vertical turn must not navigate sideways")
 }
 for _ in 0..<Int(0.25*hz) {feed(initial)}
 for _ in 0..<Int(0.15*hz) {feed(-initial*0.25)}
 if kind==4 {
   for _ in 0..<Int(8*hz) {
     feed(-2)
     if s.velocityY*sign < -0.1 {break}
   }
 }
 var target = -1.0, first = -1.0
 for i in 1...Int(0.46*hz) {
    let t=Double(i)/hz
    let rate:Double
    switch kind {
    case 1: rate=initial*0.90
    case 5: rate=i==1 ? 120:2
    case 6: rate=initial*0.25
    case 2: rate=i<=max(1,Int(hz*0.01)) ? 120:2
    case 3: rate=initial*0.50
    default: rate=initial*min(1.7,0.25+3*t)
    }
    feed(-rate)
    if s.velocityY*sign<0 && first<0 {first=t}
    if s.velocityY*sign < -0.85*s.linesPerSecond(peak:initial) && target<0 {target=t}
 }
 return(first,target,s.velocityY*sign)
}
// A steady return still brakes through zero. When it accelerates we
// should turn sooner and regain ordinary speed, even past that crossing.
for hz in [100.0,167,208,416] {
 for sign in [-1.0,1.0] {
  for start in [8.0,17.2,60] {
   func replay(_ version:Int,_ kind:Int,_ enabled:Bool=true)->(Double,Double,Double) {
    reverseRamp(hz,sign,start,version,kind:kind,enabled)
   }
   let now=replay(3,0),prior=replay(2,0)
   expect(now.0>0 && now.0<=prior.0 && now.1>0 && now.1<=0.26,"speed up to reverse without a crawl")
   if start<60 {expect(prior.0-now.0>=0.04,"an accelerating return should turn sooner")}
   expect(replay(0,0)==replay(99,0) && replay(0,0,false)==replay(2,0,false),"unknown is latest, off stays off")
   for steady in [1,3,6] {expect(replay(3,steady)==replay(2,steady),"a steady return keeps the original braking curve")}
   expect(replay(3,5).0<0,"a single spike is insufficient")
   expect(replay(3,2)==replay(2,2),"an abrupt flick must not gain an earlier turn from acceleration")
   let crossed=replay(3,4)
   expect(crossed.1>0 && crossed.1<=0.26 && replay(2,4).1<0,"normal speed after a slow turn")
  }
 }
}
// Same recorded input for both revisions. Uneven gentle movement
// includes a dip below 1°/s and a tiny contrary reading every 50 ms.
for hz in [100.0,167,208,416] {
 for sign in [-1.0,1.0] {
  func cross(_ version:Int,_ uneven:Bool)->Double {
   let page=WandSustainedScroll()
   page.hasConfirmedPage=true;page.hasScrollBrake=true;page.hasRelativeBrake=true
   page.relativeBrakeVersion=version;page.hasScrollDirectionLock=true
   page.hasNativeScrollCurve=false;page.hasSmoothing=false
   page.reset()
   for i in 1...Int(8*hz) {
    let time=Double(i)/hz
    let step=i%Int((hz/20).rounded())
    let rate = time<0.25 ? 17.2:(time<0.6 ? 0.0:uneven && step==0 ? 0.2:uneven && step==1 ? -0.7:-2.0)
    page.sample(x:0,y:rate*sign,dt:1/hz,now:time)
    _=page.tick(now:time)
    if page.velocityY*sign<0 {return time}
   }
   return 8
  }
  let previous=cross(1,false),latest=cross(4,false)
  expect(latest+0.55<previous && cross(0,false)==8 && cross(99,false)==8,"quicker through zero at 2 degrees per second")
  expect(cross(4,true)<7 && cross(0,true)==8 && cross(1,true)==8,"tiny dips should not repeatedly recharge recoil")
 }
}
// Whole wheel lines used to stutter near zero. Test the actual transport
// choice with ordinary fine scrolling and same-direction easing both off.
for sign in [-1.0,1.0] {
 let c=WandHeldScroll()
 c.hasFinePageScroll=false;c.hasScrollBrake=true;c.hasRelativeBrake=true
 c.hasNativeScrollCurve=false;c.hasScrollDirectionLock=true;c.sustained.hasSmoothing=false
 c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
 expect(c.setTarget(scrollable:true,now:0.03,confirmedPage:true),"confirmed page")
 c.sustained.relativeBrakeVersion=4
 var before=0,after=0,turned=false
 for i in 1...1500 {
    let time=Double(i)*0.005
    c.confirmHeld(now:time);c.settleTarget(now:time)
    let v=i<91 ? 18.0 : -2.5
    _=c.sample(x:0,y:sign*v,dt:0.005,now:time)
    if i%4 != 0 {continue}
    let step=c.continuation(now:time)
    expect(step.x==0,"never send horizontal travel")
    if c.sustained.velocityY*sign<0 {turned=true}
    if step.y != 0 && abs(c.sustained.velocityY)<4 {
       expect(c.lastStepWasFine,"use precise steps only in the slow turn")
       expect((sign*Double(step.y)<0)==turned,"no pending step from other direction")
       if turned {after+=1} else {before+=1}
    }
 }
 expect(before>=6 && after>=6,"several smaller steps on each side of zero")
 c.sustained.reset()
 expect(!c.sustained.preciseReturn && !c.sustained.canBrake,"no inherited turn")
}
// Keep the original direction through quiet turns and fresh gentle returns.
for hz in [100.0, 167, 208, 416] {
 for sign in [-1.0,1.0] {
  for smoothed in [true,false] {
   for easedBoost in [false,true] {
   for enabled in [false,true] {
    let page=WandSustainedScroll()
    page.hasConfirmedPage=true;page.hasScrollBrake=enabled; page.hasSmoothing=smoothed; page.hasNativeScrollCurve=easedBoost
    page.hasScrollDirectionLock=true
    var time=0.0, forwardSteps=0, delivered=0.0
    func feed(_ y:Double,_ seconds:Double,check:Bool=false){
     for _ in 0..<Int((hz*seconds).rounded()) {
      time+=1/hz;page.sample(x:0,y:sign*y,dt:1/hz,now:time)
      let delta=page.tick(now:time)
      delivered+=sign*Double(delta.1)
      if check && enabled {
       expect(delta.0==0 && sign*Double(delta.1)>=0,"gentle return sent a reverse step at "+String(hz)+"Hz speed "+String(y)+" time "+String(time)+" smoothing "+String(smoothed))
       if delta.1 != 0 {forwardSteps+=1}
      }
     }
    }
    feed(95,0.22)
    let a=sign*page.velocityY
    feed(-15,0.32,check:true)
    let b=sign*page.velocityY
    feed(-15,0.25,check:true)
    let c=sign*page.velocityY
    if enabled {
     expect(a>b && b>c && c>0 && forwardSteps>0,"brake must reduce speed progressively")
     feed(0,0.25)
     expect(page.velocityY*sign==c,"hold slower speed")
     feed(-15,0.38)
     expect(page.velocityY*sign>0 && page.velocityY*sign<=c,"pause retains the brake")
     page.reset(now:time);feed(95,0.22);feed(-16,0.31);feed(-100,0.06)
     expect(page.velocityY*sign<0,"braking grows into a reversal")
     page.reset(now:time);feed(95,0.22);feed(-100,0.12)
     expect(page.velocityY*sign<0,"fast reversal")
     page.reset(now:time);feed(95,0.22);feed(-12,0.1)
     expect(page.velocityY*sign==a,"ignore short recoil")
     page.reset(now:time);feed(10,0.32);feed(-12,0.38)
     expect(page.velocityY*sign>0 && page.velocityY*sign<page.linesPerSecond(peak:10),"even a slower page brakes")
     page.reset(now:time);feed(95,0.22);feed(0,0.1);feed(-10,0.45)
     expect(page.velocityY*sign>0 && page.velocityY*sign<a,"after rest an opposite stroke still brakes")
    } else {expect(c<0,"off keeps the original reversal")}
    // A moderate page can already feel fast. A softer return slows it,
    // repeated short returns work before and after a pause.
    page.reset(now:time);feed(17.2,0.22)
    let moderate=sign*page.velocityY
    expect(moderate>25 && moderate<28 && page.canBrake==enabled,"moderate target")
    feed(0,0.04);feed(-8,0.30,check:true)
    if enabled {
     expect(page.isBraking && sign*page.velocityY>0 && sign*page.velocityY<moderate,"moderate brake")
     let held=sign*page.velocityY
     delivered=0;feed(0,0.5)
     expect(page.canBrake && !page.isBraking && sign*page.velocityY==held && delivered>0 && delivered<moderate*0.5,"the released hand keeps the lower rate")
     page.reset(now:time);feed(17.2,0.22);feed(-18,0.35)
     expect(page.velocityY*sign>0 && page.velocityY*sign<moderate,"a comparable steady stroke is not a flick")
     page.reset(now:time);feed(17.2,0.22);feed(0,1.0);feed(-6,0.18,check:true)
     let small=sign*page.velocityY
     expect(small>0 && small<moderate*0.82,"one degree should take off noticeable speed")
     feed(0,0.24); feed(-6,0.2,check:true)
     expect(sign*page.velocityY>0 && sign*page.velocityY<small*0.8,"each return keeps slowing down")
     feed(-120,1/hz,check:true);feed(-8,0.12,check:true)
     expect(sign*page.velocityY>0,"a spike on a long return is not a flick")
     feed(-95,0.12)
     expect(sign*page.velocityY<0,"a flick after light braking still turns immediately")
     page.reset(now:time);feed(17.2,0.22);feed(0,0.5)
     feed(-34,0.075)
     expect(sign*page.velocityY<0,"a moderate new flick should reverse without exceeding 45")
     page.reset(now:time);feed(17.2,0.22);feed(-12,0.5,check:true)
     // Long gentle travel and gradual acceleration can reach the minimum
     // speed. The floor must not behave like a direction switch.
     for i in 0..<25 {feed(-12-Double(i),0.045,check:true)}
     feed(-36,0.16,check:true)
     expect(sign*page.velocityY>0 && sign*page.velocityY<3,"the brake has a positive floor")
     feed(-62,0.09)
     expect(sign*page.velocityY<0,"an actual flick reverses after the floor")
     page.reset(now:time);feed(17.2,0.22);feed(-10,0.35,check:true)
     for _ in 0..<8 {feed(-34,0.01);feed(-27,0.01)}
     expect(sign*page.velocityY<0,"a flick stays recognised through sample jitter")
     page.reset(now:time);feed(-8,0.25)
     expect(sign*page.velocityY<0,"new hold can start either way")
     page.reset(now:time);feed(95,0.22);feed(0,0.4);feed(-32,0.8,check:true)
     expect(sign*page.velocityY>0 && sign*page.velocityY<moderate,"travel alone can never force a reversal")
    }
    page.reset(now:time);feed(95,0.22)
    let beforeRepeat=sign*page.velocityY
    for _ in 0..<20 {feed(1.4,0.01);feed(-1.4,0.01)}
    feed(9,0.25)
    if easedBoost {expect(sign*page.velocityY>0 && sign*page.velocityY<beforeRepeat*0.5,"a gentle repeat after a wobbly pause slows the page")}
    for hesitation in [0.0,0.02,0.04,0.06,0.15,0.6] {
     page.reset(now:time);feed(95,0.22)
     let fast=sign*page.velocityY
     feed(0,hesitation);feed(-15,0.16,check:true)
     let eased=sign*page.velocityY
     if enabled {
      expect(eased>0 && eased<fast*0.75,"a 2.4 degree return must slow down at "+String(hz)+" Hz, pause "+String(hesitation)+", smoothing "+String(smoothed))
      delivered=0;feed(-15,0.39,check:true)
      expect(delivered>0 && delivered<fast*0.37,"fewer actual wheel steps while braking, still going forward")
      expect(sign*page.velocityY>0 && sign*page.velocityY<eased,"a natural turnaround must not reverse the page")
      feed(-95,0.13)
      expect(sign*page.velocityY<0,"a deliberate flick can still reverse a gentle return")
     } else {
      if hesitation<0.4 {expect(eased==fast,"off preserves recoil protection")}
      feed(-15,0.39)
      expect(sign*page.velocityY<0,"off preserves reversal")
     }
    }
   }
   }
  }
 }
}
// The receiving app owns horizontal edges. Compare actual macOS event
// phases and movement, including a fresh stroke, reversals and release.
for sign in [-1.0,1.0] {
 for step in [2,5,10,20] {
  for rate in [0.5,2.0,8,20,28,60,100,240] {
   let on=Harness(),off=Harness()
   for owner in [on,off] {
    let c=owner.heldScroll
    c.hasSmoothPageScroll = owner === on && step>=10
    c.hasNativeScrollCurve = owner === on && step<10
    c.sustained.hasSmoothing=false
    c.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    precondition(c.setTarget(scrollable:true,now:0.04,confirmedPage:true,bundleIdentifier:"com.openai.codex"))
   }
   for ms in 50...2000 {
    let t=Double(ms)/1000
    if ms%step==0 {
     let speed=sign*(ms<500 ? rate:ms<800 ? 0:ms<960 ? 100:ms<1250 ? 0:ms<1500 ? -60:0)
     for owner in [on,off] {
      let c=owner.heldScroll
      c.confirmHeld(now:t)
      _=c.sample(x:speed,y:0,dt:Double(step)/1000,now:t)
      owner.finishHorizontalStrokeIfNeeded()
     }
    }
    if ms%10==0 {on.tick(t);off.tick(t)}
    expect(on.posted.count==off.posted.count && on.nativeScroll.active==off.nativeScroll.active,"matched gesture cadence")
    expect(on.heldScroll.sustained.velocityX==off.heldScroll.sustained.velocityX,"matched swipe speed")
    expect(on.heldScroll.earlyHorizontal==off.heldScroll.earlyHorizontal,"matched early intent")
   }
   expect(!on.posted.isEmpty && !on.nativeScroll.active,"swipe stops with hand")
   for (a,b) in zip(on.posted,off.posted) {
    let x=NSEvent(cgEvent:a)!,y=NSEvent(cgEvent:b)!
    expect(x.scrollingDeltaX==y.scrollingDeltaX && x.scrollingDeltaY==0 && x.phase==y.phase,"same horizontal movement")
    expect(!x.phase.isEmpty && x.hasPreciseScrollingDeltas && x.momentumPhase.isEmpty,"phased, never wheel or coasting")
   }
   for owner in [on,off] {
    let count=owner.posted.count,c=owner.heldScroll
    expect(c.end(now:2.001),"release consumes the hold")
    owner.tick(2.02)
    expect(owner.posted.count==count,"no release tail")
    c.begin(now:3,sustain:true)
    expect(!c.hasEarlyScroll && !c.end(now:3.04),"next tap remains independent")
   }
  }
 }
}
// With Smooth scrolling off, sideways input remains native navigation.
let a=WandHeldScroll(),b=WandHeldScroll();a.begin(now:0,sustain:true);b.begin(now:0,sustain:true)
for i in 1...100 {
 let t=Double(i)*0.01
 for h in [a,b] {h.confirmHeld(now:t);_=h.sample(x:i<60 ? 80:0,y:0,dt:0.01,now:t)}
 expect(a.continuation(now:t)==b.continuation(now:t,pageUnitsPerLine:10),"horizontal native units and stopped-stroke behavior remain identical")
}
// Observe the real handoff with posting replaced by the existing inert recorder.
// A future change to the native swipe multiplier must show up without editing
// any illustration code.
final class WheelWitness:WandPointerFeedback {
    var ticks:[WandScrollOutput]=[]
    func scroll(_ output:WandScrollOutput){ticks.append(output)}
    func endScrollFeedback(){}
    func move(to p:CGPoint,dragging:Bool,selectionOrigin:CGPoint?){}
    func endSelection(){}
    func click(at p:CGPoint,count:Int64,tap:Bool){}
    func mousePressed(){}
    func reset(){}
}
let light=WheelWitness()
WandPointerEffects.sink=light
let view=Harness()
for sign:Int32 in [-1,1] {
    view.postHeldScroll(x:sign*2,y:sign,at:view.anchor)
    let lines=light.ticks.last!
    expect(lines.unit == .lines && lines.delta == CGVector(dx:2*Double(sign),dy:Double(sign)), "two final axes in one observation")
    expect(lines.travel == CGVector(dx:20*Double(sign),dy:10*Double(sign)), "Core Graphics line points")
    view.postNativeScroll(x:sign,y:0,at:view.anchor)
    let swipe=light.ticks.last!
    let event=view.posted.last!
    expect(swipe.unit == .pixels && swipe.travel.dx == event.getDoubleValueField(.scrollWheelEventPointDeltaAxis2) && swipe.point==view.anchor,"event owns swipe scale and anchor")
    let pending=light.ticks.count
    view.finishNativeScroll(cancelled:sign<0)
    expect(light.ticks.count==pending,"zero end or cancel creates no trail")
    let original=Harness.wheelEvents(x:0,y:sign,at:view.anchor)
    WandPointerEffects.postedScroll(original,chromium:true)
    expect(light.ticks.last!.travel.dy==WandSustainedScroll.chromiumPixelsPerLine*Double(sign),"use the very same page conversion")
    for n:Int32 in [1,2,10,49,81,23,8,1,3,38,79] {
        let precise=CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:2,wheel1:n*sign,wheel2:0,wheel3:0)!
        WandPointerEffects.postedScroll([precise],chromium:true)
        let next=light.ticks.last!
        expect(next.travel.dy==Double(n*sign) && next.unit == .pixels && next.postedAt>=lines.postedAt,"precise travel, brake and reboost")
    }
}
let received=light.ticks.count
view.actionPause.paused=true
view.postHeldScroll(x:3,y:1,at:view.anchor)
expect(received==light.ticks.count,"nothing was posted")
WandPointerEffects.sink=nil
let v2=Harness();v2.postHeldScroll(x:0,y:1,at:v2.anchor)
expect(v2.posted.count==1 && !NSEvent(cgEvent:v2.posted[0])!.hasPreciseScrollingDeltas,"V2 still posts its ordinary line wheel event")
let h=Harness();h.heldScroll.begin(now:0,sustain:true)
for i in 1...50 {h.sample(x:80,y:0,now:Double(i)*0.01)}
h.postSustainedScroll(x:2,y:0,at:h.anchor)
expect(NSEvent(cgEvent:h.posted.last!)!.phase == .began && NSEvent(cgEvent:h.posted.last!)!.scrollingDeltaX==20,"horizontal native transport retains its ten-points-per-line scale")
h.posted=[];h.postSustainedScroll(x:1,y:1,at:h.anchor)
expect(h.posted.count==3 && NSEvent(cgEvent:h.posted[0])!.phase == .cancelled && h.posted.dropFirst().allSatisfy(ordinaryPage),"page motion cancels the old native swipe before wheel output")
h.actionPause.paused=true;h.posted=[];h.postSustainedScroll(x:0,y:1,at:h.anchor)
expect(h.posted.isEmpty,"paused debug mode never sends page actions")
print("PASS: ordinary page wheel, existing speed curve, unchanged physics/horizontal/V2, release and late-tick limits")
`;
 const dir=mkdtempSync(join(tmpdir(),'wand-page-pixels-'));
 try{writeFileSync(join(dir,'main.swift'),code);const c=spawnSync('swiftc',['-O',root+'WandPointerControl.swift',join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(c.status,0,c.stderr);const r=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(r.status,0,r.stdout+r.stderr);}finally{rmSync(dir,{recursive:true,force:true});}
});
