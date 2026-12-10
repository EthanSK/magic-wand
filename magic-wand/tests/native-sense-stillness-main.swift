import Foundation
func filter()->WandMotionFilter {let f=WandMotionFilter();precondition(f.configure([0,0,100,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,1]));f.path = .direct;return f}
let normal=filter(),shot=filter(),beforeClick=filter();normal.holdAfterAutomaticClick();shot.holdAfterAutomaticClick()
var a=0,b=0,c=0
for n in 0..<208 {let q=Double(n)*2*Double.pi/26;let x=Int(0.6*sin(q)*134),y=Int(0.5*cos(q)*134)
let p=normal.sample(rawX:x,rawY:y,microseconds:9615,held:false,resetState:false)!
let s=shot.sample(rawX:x,rawY:y,microseconds:9615,held:false,resetState:false,applyStillness:false)!
let fresh=beforeClick.sample(rawX:x,rawY:y,microseconds:9615,held:false,resetState:false)!
a+=abs(p.x)+abs(p.y);b+=abs(s.x)+abs(s.y);c+=abs(fresh.x)+abs(fresh.y)}
precondition(a==0 && b>10,"screenshot bypasses ordinary rest output gate")
precondition(c<=2 && beforeClick.restingAfterClick,"balanced noise settles before any click, after initial evidence")
precondition(!shot.restingAfterClick,"screenshot does not inherit or arm rest")
print("PASS: native screenshot input bypasses rest; normal resting pointer stays fixed")

for step in [0.009615,0.01923,0.025,0.030,0.033333,0.050] {
 var s=WandPostClickStillness();s.arm();var elapsed=0.0,allowed=false
 while elapsed<0.061 {
  elapsed+=step
  allowed=s.permits(x:0.7,y:0,seconds:step,fastSpeed:2)
  if allowed {break}
 }
 precondition(allowed && elapsed<=0.060001,"tiny restart exceeded60ms at cadence \(step): \(elapsed)")
}
print("PASS: tiny restart stays within60ms across normal and merged report cadences")


// Ethan's output-only small-movement comparison leaves evidence untouched.
do {
 let enabled=WandMotionFilter(),bypass=WandMotionFilter()
 for f in [enabled,bypass] {f.path = .direct;f.hasDirectPointerSmoothing=false;precondition(f.configure([0,0,86.4,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,-1]))}
 bypass.hasDirectPointerStillnessRejection=false
 var kept=0,filtered=0
 for i in 0..<600 {
  let rate=(i/3)%2==0 ? 201:-201
  let a=enabled.sample(rawX:rate,rawY:0,microseconds:10000,held:false,resetState:false)!
  let b=bypass.sample(rawX:rate,rawY:0,microseconds:10000,held:false,resetState:false)!
  filtered+=abs(a.x)+abs(a.y);kept+=abs(b.x)+abs(b.y)
  precondition(a.stopX==b.stopX && a.stopY==b.stopY && a.quietForClick==b.quietForClick && a.resting==b.resting,"pointer trial preserves click/stillness evidence")
 }
 precondition(kept>filtered,"small-motion bypass emits previously rejected movement")
 print("PASS: small-movement rejection bypass preserves click evidence",filtered,kept)
}
