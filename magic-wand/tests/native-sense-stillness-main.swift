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

// Neighbouring buttons: sideways shake must not erase a deliberate up/down
// adjustment, including one raw unit. The new trial owns only the output.
// A real hold, screenshot and normal movement still use their original paths.
func aim(_ steady:Bool,hold:Bool=false,tiny:Bool=false)->WandMotionFilter {
    let f=fine(tiny)
    f.hasDirectPointerStillnessRejection=hold
    f.hasSteadyAim=steady
    return f
}
for dt in [2404,4808,9615] {
    for axis in [0,1] {
        for bias in [-20,-1,1,20] {
            let plain=aim(false),trial=aim(true,hold:true,tiny:true),hard=aim(false,hold:true)
            var signed=0,reference=0,strict=0,noise=0,visible=0
            for i in 0..<(5_000_000/dt) {
                let wobble=Int((174*cos(Double(i*dt)*0.000001*6*2*Double.pi)).rounded())
                let x=axis==0 ? bias:wobble,y=axis==0 ? wobble:bias
                let p=plain.sample(rawX:x,rawY:y,microseconds:dt,held:false,resetState:false)!
                let q=trial.sample(rawX:x,rawY:y,microseconds:dt,held:false,resetState:false)!
                let r=hard.sample(rawX:x,rawY:y,microseconds:dt,held:false,resetState:false)!
                signed+=axis==0 ? q.x:q.y
                reference+=axis==0 ? p.x:p.y
                strict+=axis==0 ? r.x:r.y
                precondition(signed==reference && q.resting==p.resting && q.stopX==p.stopX && q.stopY==p.stopY && q.highX==p.highX && q.highY==p.highY && q.quietForClick==p.quietForClick)
                noise+=abs(axis==0 ? p.y:p.x);visible+=abs(axis==0 ? q.y:q.x)
            }
            precondition(abs(signed)>0 && visible*5<noise,"cross-axis \(dt) \(axis) \(bias) \(noise) \(visible)")
            if abs(bias)==1 && dt>2404 {precondition(strict==0)}
        }
    }
}
for bias in [-19.0,0.0,19.0] {
    let trial=aim(true),plain=aim(false)
    var x=0,raw=0,travel=0,rawTravel=0,settled=0
    for i in 0..<2400 {
        let speed=Int((bias+140*sin(Double(i)*2*Double.pi/40)).rounded())
        let p=plain.sample(rawX:speed,rawY:0,microseconds:5000,held:false,resetState:false)!
        let q=trial.sample(rawX:speed,rawY:0,microseconds:5000,held:false,resetState:false)!
        x+=q.x;raw+=p.x;travel+=abs(q.x);rawTravel+=abs(p.x)
        if i>=80 {settled+=abs(q.x)}
        precondition(abs(raw-x)<=3 && (q.x==0 || q.x*speed<0))
    }
    if bias==0 {precondition(settled==0 && rawTravel>50)}
    else {precondition(abs(x)>40 && travel<rawTravel)}
    for _ in 0..<1000 {
        let stop=trial.sample(rawX:0,rawY:0,microseconds:2404,held:false,resetState:false)!
        precondition(stop.x==0 && stop.y==0,"no replay at rest")
    }
    trial.reset()
    let normal=aim(false)
    for i in 0..<10000 {
        let speed=i%2==0 ? 355:-403,dt=[2404,4808,9615,25000,50000][i%5]
        let p=normal.sample(rawX:speed,rawY:-speed,microseconds:dt,held:false,resetState:false)!
        let q=trial.sample(rawX:speed,rawY:-speed,microseconds:dt,held:false,resetState:false)!
        precondition(q.x==p.x && q.y==p.y)
    }
}
for scenario in ["shot","held","between","fractionOff","tuned"] {
    let plain=aim(false),trial=aim(true)
    if scenario=="tuned" {plain.path = .tuned;trial.path = .tuned}
    if scenario=="fractionOff" {plain.hasFractionalPointer=false;trial.hasFractionalPointer=false}
    for i in 0..<600 {
        let result=[plain,trial].map{$0.sample(rawX:i%32<16 ? 180:-170,rawY:1,microseconds:7500,held:scenario=="held",resetState:i%200==0,applyStillness:scenario != "shot",betweenClicks:scenario=="between")!}
        precondition(result[0].x==result[1].x && result[0].y==result[1].y)
    }
}
print("PASS: steady aim, centred wobble, slow travel on both axes, no replay, bypasses and click evidence")

// A burst of rapid sideways movement between balanced shakes used to
// discard one side of every return. Cross the quiet-speed boundary on
// purpose. The endpoint may settle off centre but must not keep drifting.
for vertical in [true,false] {
    for pulse in [260,268,600] {
        for direction in [-1,1] {
            let f=aim(true)
            var net=0,afterTen=0
            for i in 0..<(100*42) {
                let k=i%42
                let sweep=k>=36 ? (i/42%2==0 ? pulse:-pulse):0
                let shake=k>=36 ? 0:direction*Int((160*sin(2*Double.pi*Double(k)/36)).rounded())
                let out=f.sample(rawX:vertical ? sweep:shake,rawY:vertical ? shake:sweep,microseconds:4808,held:false,resetState:false)!
                net+=vertical ? out.y:out.x
                if i==10*42-1 {afterTen=net}
                if k==41 {precondition(abs(net)<=2,"a balanced shake gained distance during a sideways burst")}
            }
            precondition(net==afterTen)
        }
    }
}

// Ethan: moving quickly from side to side should stay level even when the
// accelerometer sees a sideways force at each reversal. — GPT-6.3 Astra
do {
    func orientation(_ enabled:Bool=true)->WandOrientation {
        let o=WandOrientation()
        o.enabled=true;o.strictGravity=true;o.hasGyroRotation=enabled;o.senseZero = .zero
        return o
    }
    let level=SIMD3<Double>(0,0,1)
    func tick(_ o:WandOrientation,_ t:UInt32,_ gravity:SIMD3<Double>,_ rate:SIMD3<Double> = .zero) {
        o.observeSense(micros:t,acceleration:gravity,degreesPerSecond:rate)
    }
    // Check lateral motion with the wrist rolled at different elevations,
    // including the capped heading gain and the near-vertical limit. — GPT-6.3 Astra
    for degrees in [0.0,45,60,75,82,85,90] {
        let radians=degrees*Double.pi/180,roll=Double.pi/6,across=cos(radians)
        let gravity=SIMD3(across*sin(roll),sin(radians),across*cos(roll))
        let o=orientation()
        for i in 0...12 { tick(o,UInt32(i*5000),gravity) }
        let p=o.project(x:cos(roll),y:sin(roll))
        if degrees<=82 {
            precondition(abs(p.y)<1e-8 && abs(p.x-min(2,1/across))<1e-8)
        } else {
            precondition(abs(p.y-0.5)<1e-8 && p.x.isFinite)
        }
        o.enabled=false
        let raw=o.project(x:cos(roll),y:sin(roll))
        precondition(abs(raw.y-0.5)<1e-8 && abs(raw.x-cos(roll))<1e-8)
    }
    for rate in [104,208,416] {
        let step=UInt32(1_000_000/rate),dt=Double(step)*1e-6
        let original=orientation(),ceiling=orientation()
        ceiling.hasUpwardAim=true
        var now:UInt32=0
        func both(_ acceleration:SIMD3<Double>,_ gyro:SIMD3<Double> = .zero) {
            now+=step
            for o in [original,ceiling] { tick(o,now,acceleration,gyro) }
        }
        for _ in 0...rate/10 {both(level)}
        // Raise it from level, through the ceiling and seven degrees beyond.
        // Old projection reverses when gravity reappears on the far side.
        for angle in 1...100 {
            let a=Double(angle)*Double.pi/180
            both(SIMD3(0,sin(a),cos(a)),SIMD3(1/dt,0,0))
            let p=ceiling.project(x:1,y:1),q=original.project(x:1,y:1)
            if angle<=60 {precondition(p.x==q.x && p.y==q.y)}
            precondition(abs(p.y-1)<1e-8 && p.x>0)
        }
        precondition(original.project(x:0,y:1).y<0)
        for _ in 1...10 {both(.zero,SIMD3(-1/dt,0,0))}
        for _ in 1...30 {both(.zero,SIMD3(0,-1/dt,0))}
        let sideways=ceiling.project(x:sqrt(0.75),y:0.5)
        precondition(abs(sideways.y)<1e-8 && abs(sideways.x-2)<1e-8)
        ceiling.hasElevationGain=false
        let levelSpeed=ceiling.project(x:sqrt(0.75),y:0.5)
        precondition(abs(levelSpeed.x-1)<1e-8 && abs(levelSpeed.y)<1e-8)
        ceiling.hasElevationGain=true
        ceiling.hasUpwardAim=false
        precondition(ceiling.project(x:1,y:0)==original.project(x:1,y:0))
        ceiling.hasUpwardAim=true
        precondition(abs(ceiling.project(x:sqrt(0.75),y:0.5).y)<1e-8)
        now+=2_000_000
        let high=SIMD3<Double>(0,1,0)
        for _ in 0...rate/10 {both(high)}
        precondition(abs(ceiling.project(x:sqrt(0.75),y:0.5).y)<1e-8)
        now+=100000
        both(level,SIMD3(0,720,0))
        for _ in 0...rate/10 {both(level)}
        precondition(ceiling.project(x:1,y:0)==(1,0))
    }
    for degrees in [65.0,70,80,90,100] {
        let o=orientation();o.hasUpwardAim=true
        var clock:UInt32=0
        func sample(_ g:SIMD3<Double>,_ rate:SIMD3<Double> = .zero){
            clock+=5000;tick(o,clock,g,rate)
        }
        for _ in 0...14 {sample(level)}
        for _ in 0..<Int(degrees) {sample(.zero,SIMD3(200,0,0))}
        let a=degrees*Double.pi/180,raised=SIMD3(0,sin(a),cos(a))
        for _ in 0..<10 {
            for sign in [-1.0,1.0,1.0,-1.0] {
                for _ in 0..<22 {sample(.zero,SIMD3(0,0,200*sign))}
                precondition(abs(o.project(x:1,y:0).y)<1e-7)
            }
        }
        clock+=2_000_000
        for _ in 0...16 {sample(raised)}
        precondition(o.project(x:0,y:1).y>0.99)
        o.observeSense(micros:clock+100_000,firstMicros:clock+5_000,acceleration:raised,degreesPerSecond:SIMD3(0,-300,0))
        precondition(abs(o.project(x:sqrt(0.75),y:0.5).y)<1e-7)
    }
    for acceleration in [false,true] {
        for sign in [-1.0,1.0] {
            var results=[Int]()
            for tracking in [false,true] {
                let f=filter(),o=f.orientation
                o.strictGravity=true;o.enabled=true;o.hasGyroRotation=tracking;o.senseZero = .zero
                f.hasPointerAcceleration=acceleration;f.hasDirectPointerStillnessRejection=false
                f.hasTinyShakeSmoothing=false;f.hasDirectPointerSmoothing=false
                var y=0
                for i in -42..<126 {
                    let phase=Double(i)*Double.pi/21,rate=i<0 ? 0:100*sin(phase)
                    let force=i<0 ? 0:sign*0.01*cos(phase)
                    tick(o,UInt32(i+42)*4808,SIMD3(force,0,1),SIMD3(0,0,rate))
                    if i%21==0 {o.observeGravity(x:force,y:0,z:1,rotation:abs(rate))}
                    let p=f.sample(rawX:Int((rate/0.00875).rounded()),rawY:0,microseconds:4808,held:false,resetState:false)!
                    if tracking {precondition(p.y==0)}
                    y+=p.y
                }
                results.append(y)
            }
            precondition(abs(results[0])>35 && results[1]==0,"sideways reversals: \(results)")
        }
    }
    // Cross the 32-bit device clock wrap, with real wrist roll and no usable
    // accelerometer. A duplicate or a sleep must never add a second turn.
    let o=orientation()
    var t=UInt32.max-60_000
    for _ in 0..<11 {tick(o,t,level);t &+= 5000}
    for _ in 0..<100 {
        tick(o,t,.zero,SIMD3(0,-120,0));tick(o,t,level,SIMD3(0,-120,0))
        t &+= 5000
    }
    func checkRoll(_ degrees:Double,scale:Double=1) {
        let angle=degrees*Double.pi/180
        let p=o.project(x:cos(angle),y:sin(angle))
        precondition(abs(p.x-scale)<1e-8 && abs(p.y)<1e-8,"wrist roll \(p)")
    }
    checkRoll(60)
    tick(o,t+500_000,level,SIMD3(0,180,0));checkRoll(60)
    t+=500_000
    let e=75.0*Double.pi/180
    for _ in 0..<12 {t+=5000;tick(o,t,SIMD3(0,sin(e),cos(e)))}
    checkRoll(0,scale:2)
    for _ in 0..<50 {t+=5000;tick(o,t,level,SIMD3(0,-120,0))}
    checkRoll(30,scale:2)
    t+=500_000;tick(o,t,level)
    for _ in 0..<12 {t+=5000;tick(o,t,SIMD3(0,1,0))}
    checkRoll(30,scale:2)
    o.enabled=false;checkRoll(0);o.enabled=true
    o.observeGravity(x:0,y:0,z:1)
    o.hasGyroRotation=false;checkRoll(0)
    o.hasGyroRotation=true;checkRoll(0)
    o.senseZero=nil;o.observeGravity(x:1,y:0,z:0);checkRoll(90)
    print("PASS: calibrated rotation, both reversal signs, acceleration, roll, vertical, gaps, wrap and fallback")
}

// Ethan's transition from tiny shake smoothing to ordinary aim.
for sign in [-1.0,1.0] {
 var shake=WandTinyShake(),distance=0.0,expected=0.0
 for i in 0..<180 {
    let v=i<40 ? (i%4<2 ? -1.5:1.5) : i<140 ? 1.5+Double(i-40)*0.012 : 0
    let dx=v*sign*0.005*35
    let share=WandTinyShake.share(speed:abs(v),quiet:2)
    let step=shake.filter(x:dx,y:0,seconds:0.005,strength:share)
    precondition(step.1==0)
    distance+=step.0;expected+=dx
 }
 precondition(abs(distance-expected)<1e-8)
}
precondition(WandTinyShake.share(speed:1.6,quiet:2)==1 && WandTinyShake.share(speed:2,quiet:2)==0)
precondition(abs(WandTinyShake.share(speed:1.8,quiet:2)-0.5)<0.00001)
for value in [402,536,1340] {
 let guardOn=fine(false),guardOff=fine(false)
 guardOff.hasButtonJoltGuard=false
 var guarded=0,normal=0
 for _ in 0..<60 {
    guarded+=guardOn.sample(rawX:value,rawY:0,microseconds:5000,held:false,resetState:false,betweenClicks:true)!.x
    normal+=guardOff.sample(rawX:value,rawY:0,microseconds:5000,held:false,resetState:false,betweenClicks:true)!.x
 }
 precondition(value==402 ? abs(guarded)*2<abs(normal) : guarded==normal)
}
