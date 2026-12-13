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

// The new path retains sub-unit signed distance even when the opposite
// axis shakes. Neither ordinary movement nor classifier evidence changes.
func fine(_ enabled:Bool)->WandMotionFilter {
    let f=filter()
    f.hasDirectPointerStillnessRejection=false;f.hasDirectPointerSmoothing=false
    f.hasTinyShakeSmoothing=enabled
    return f
}
for axis in 0..<2 {
    for sign in [-1,1] {
        let smoothed=fine(true),plain=fine(false)
        var sum=0,reference=0,travel=0,unfiltered=0
        for i in 0..<4000 {
            let tiny=sign,shake=(i%8<4 ? 210:-210)
            let x=axis==0 ? tiny:shake,y=axis==1 ? tiny:shake
            let a=smoothed.sample(rawX:x,rawY:y,microseconds:5000,held:false,resetState:false)!
            let b=plain.sample(rawX:x,rawY:y,microseconds:5000,held:false,resetState:false)!
            sum+=axis==0 ? a.x:a.y;reference+=axis==0 ? b.x:b.y
            travel+=abs(axis==0 ? a.y:a.x);unfiltered+=abs(axis==0 ? b.y:b.x)
            precondition(sum==reference && a.stopX==b.stopX && a.stopY==b.stopY && a.highX==b.highX && a.highY==b.highY && a.quietForClick==b.quietForClick)
        }
        precondition(abs(sum)>=5 && travel*10<unfiltered)
    }
}
do {
    let trial=fine(true),plain=fine(false)
    for i in 0..<20000 {
        let x=i%2==0 ? 301:-301,y=(i*17)%2401-1200
        let dt=[2404,4808,9615,23750,32000,50000][i%6]
        let a=trial.sample(rawX:x,rawY:y,microseconds:dt,held:false,resetState:false)!
        let b=plain.sample(rawX:x,rawY:y,microseconds:dt,held:false,resetState:false)!
        precondition(a.x==b.x && a.y==b.y)
    }
}
for hz in [4,6,8,10,12,20,25,35] {
    var f=WandTinyShake(),peak=0.0,plain=0.0,filtered=0.0,travel=0.0,expected=0.0
    for i in 0..<1200 {
        let d=sin(Double(i)*Double(hz)*Double.pi/100)*0.23+0.004
        let (x,y)=f.filter(x:d,y:-d,seconds:0.005)
        precondition(x == -y)
        travel+=x;expected+=d;plain+=d*d;filtered+=x*x;peak=max(peak,abs(x))
    }
    for _ in 0..<10 {travel+=f.filter(x:0,y:0,seconds:0.005).0}
    precondition(abs(travel-expected)<0.000001 && filtered<plain && peak<=0.26)
    f.reset()
    precondition(f.filter(x:0,y:0,seconds:0.005)==(0,0))
}
do {
    var f=WandTinyShake(),wanted=0.0,out=0.0
    for i in 0..<10000 {
        let dt=[0.002404,0.004808,0.012,0.016,0.0024][i%5]
        let x=(i%2==0 ? 20.0:-19.8)*dt
        wanted+=x;out+=f.filter(x:x,y:-x,seconds:dt).0
    }
    for _ in 0..<20 {out+=f.filter(x:0,y:0,seconds:0.004).0}
    precondition(abs(out-wanted)<0.000001)
}
print("PASS: tiny reversals, signed drift, shake, mixed cadence, direct first step and unchanged click evidence")
do {
    let f=fine(true),direct=fine(false)
    for _ in 0..<10000 {
        let a=f.sample(rawX:1,rawY:-1,microseconds:2404,held:false,resetState:false)!
        let b=direct.sample(rawX:1,rawY:-1,microseconds:2404,held:false,resetState:false)!
        precondition(a.x==b.x && a.y==b.y)
    }
    for i in 0..<30 {
        _=f.sample(rawX:i%2==0 ? -160:160,rawY:0,microseconds:4800,held:false,resetState:false)
    }
    let first=f.sample(rawX:4000,rawY:4000,microseconds:4800,held:false,resetState:false)!
    let regular=direct.sample(rawX:4000,rawY:4000,microseconds:4800,held:false,resetState:false)!
    precondition(abs(first.x-regular.x)<=1 && first.y==regular.y)
    for _ in 0..<100 {
        let idle=f.sample(rawX:0,rawY:0,microseconds:4800,held:false,resetState:false)!
        precondition(idle.x==0 && idle.y==0)
    }
}
