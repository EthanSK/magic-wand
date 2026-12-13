// Formerly the pixel transport test: verify restored wheel output with native sideways swipes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('V3 page scrolling restores ordinary wheel events without changing native horizontal swipes',{skip:process.platform!=='darwin'},()=>{
 const root=new URL('../receiver/Sources/',import.meta.url).pathname;
 const source=readFileSync(root+'main.swift','utf8');
 function method(name){const expression=new RegExp('    (?:static )?func '+name+'\\(');const a=source.search(expression);assert(a>=0,name);let b=source.indexOf('{',a)+1,depth=1;while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}return source.slice(a,b);}
 const a=source.indexOf('struct WandNativeScrollGesture {'),b=source.indexOf('\nfinal class WandReceiver',a);
 assert(method('beginMouseButtonHold').includes('self.heldScroll.continuation(now:now)'));
 assert(!method('beginMouseButtonHold').includes('pageUnitsPerLine:'));
 assert(method('beginMouseButtonHold').includes('self.postSustainedScroll('));
 assert(method('handleRaw').includes('postHeldScroll(x:x,y:y,at:heldScrollAnchor)'),'V2 retains its existing route');
 const methods=['postSustainedScroll','postHeldScroll','postNativeScroll','finishNativeScroll','finishHorizontalStrokeIfNeeded','wheelEvents'].map(method).join('\n').replaceAll('event.post(tap:.cghidEventTap)','posted.append(event)');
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
 func sample(x:Double,y:Double,now:Double){heldScroll.confirmHeld(now:now);_=heldScroll.sample(x:x,y:y,dt:0.01,now:now);finishHorizontalStrokeIfNeeded()}
 func tick(_ now:Double){let v=heldScroll.continuation(now:now);if v.x != 0 || v.y != 0 {postSustainedScroll(x:v.x,y:v.y,at:anchor)}}
}
func expect(_ ok:Bool,_ message:String){if !ok {print("FAIL: "+message);fflush(stdout);exit(1)}}
func ordinaryPage(_ event:CGEvent)->Bool {let n=NSEvent(cgEvent:event)!;return !n.hasPreciseScrollingDeltas && n.phase.isEmpty && n.momentumPhase.isEmpty}
let wheel=Harness.wheelEvents(x:1,y:-2,at:CGPoint(x:20,y:30))
expect(wheel.count==2 && wheel.allSatisfy(ordinaryPage),"line builder has no precise deltas or swipe phase")
expect(wheel[0].getIntegerValueField(.scrollWheelEventDeltaAxis2)==1 && wheel[1].getIntegerValueField(.scrollWheelEventDeltaAxis1) == -2,"exact separate wheel line values")
expect(wheel.allSatisfy{$0.location==CGPoint(x:20,y:30)},"wheel builder preserves the anchor")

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
               release:Int=400,fine:Bool=true,changeAt:Int=1000,step:Int=5)->Int {
 let h=Harness(),c=h.heldScroll
 c.hasFinePageScroll=fine;c.sustained.hasSmoothing=false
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
  expect(c.earlyVertical && !c.earlyHorizontal && ordinaryPage(h.posted[0]),"ordinary first line, never a sideways swipe")
 }
 let count=h.posted.count
 let consumed=c.end(now:Double(release)/1000)
 expect(consumed==(first>0 || release>=220),"only an emitted early flick consumes a short tap")
 h.tick(Double(release)/1000+0.02)
 expect(h.posted.count==count,"no page tail after release")
 return first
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
// Compare identical held input, including the first wheel line and stop.
for rate in [-1.0,1.0,80.0] {
 let a=Harness(),b=Harness()
 b.heldScroll.hasFinePageScroll=true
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
  expect(b.posted.dropFirst().allSatisfy{NSEvent(cgEvent:$0)!.hasPreciseScrollingDeltas && $0.location==b.anchor},"anchored pixels")
 } else {expect(b.posted.count==a.posted.count && b.posted.allSatisfy(ordinaryPage),"fast scrolling unchanged")}
 let before=b.posted.count;_=b.heldScroll.end(now:3.5);b.tick(3.52)
 expect(before==b.posted.count,"no release tail")
}
// Default and explicit pixel-page scaling are identical for horizontal input.
let a=WandHeldScroll(),b=WandHeldScroll();a.begin(now:0,sustain:true);b.begin(now:0,sustain:true)
for i in 1...100 {
 let t=Double(i)*0.01
 for h in [a,b] {h.confirmHeld(now:t);_=h.sample(x:i<60 ? 80:0,y:0,dt:0.01,now:t)}
 expect(a.continuation(now:t)==b.continuation(now:t,pageUnitsPerLine:10),"horizontal native units and stopped-stroke behavior remain identical")
}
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
