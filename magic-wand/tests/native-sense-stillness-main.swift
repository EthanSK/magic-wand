// Runs the inert motion and click checks from native-sense-stillness.test.mjs. — GPT-6.3 Astra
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
                f.hasDirectPointerSmoothing=false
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

// Physical switch time, through lifts, determines the end of a tap.
// Equal net travel at different rates releases the pointer at the same
// distance. Opposing bumps and a one-frame kick cannot unlock it.
for hz in [104,167,208,416] {
 for mode in [0,1,2] {
    let us=1_000_000/hz
    for speed in [0.0,20.0,55.0] {
        let f=filter(),g=WandRecenterGesture()
        f.hasDirectPointerSmoothing=mode==1
        f.hasDirectPointerStillnessRejection=false
        if mode==2 {f.path = .tuned;f.hasSenseFiltering=true}
        func move(_ at:Double,_ rate:Double,_ drag:Bool=false)->Int {
            f.sample(rawX:Int(134*rate),rawY:0,microseconds:us,held:drag,resetState:false,
                applyStillness:!drag,tapGuard:g.tapGuard(at:at,dragging:drag))!.x
        }
        _=g.edge(down:true,now:0)
        precondition(g.tapGuard(at:0.05,dragging:true)==nil)
        _=g.edge(down:false,now:0.08)
        for i in 1...Int(80000/us) {
            precondition(move(0.08+Double(i*us)/1e6,i%2==0 ? -90:90)==0)
        }
        _=g.edge(down:true,now:0.17)
        var moved=false
        for i in 1...Int(190000/us) {
            let at=Double(i*us)/1e6
            let delta=move(0.17+at,speed==0 ? (i==1 ? 400:0):speed,true)
            if at*speed<0.179 {precondition(delta==0)}
            moved=moved || delta != 0
        }
        precondition(moved == (speed>0))
        _=g.edge(down:false,now:0.37)
        for i in 1...Int(299000/us) {
            let delta=move(0.37+Double(i*us)/1e6,i==1 ? 400:0)
            precondition(delta==0)
        }
        precondition(g.tapGuard(at:0.671,dragging:false)==nil)
        precondition(move(0.68,0)==0,"no catch-up")
    }
 }
}
// A small selection used to lose up to 2.4 degrees. No fixed delay:
 // at 2 degrees per second we should see movement within a tenth of a second.
for hz in [104,167,208,416] {
 let dt=1/Double(hz)
 let held=WandTapGuard(anchor:1,repeating:true)
 for sign in [-1.0,1] {
    var drag=WandTapGuard.Displacement(),bump=drag,still=drag,between=drag
    let lifted=WandTapGuard(anchor:2,repeating:false)
    var first:Double?
    for i in 1...Int(0.21/dt) {
        let dy=i%2==1 ? 0.7 : -0.7
        let blocked=drag.blocks(held,x:sign*2,y:dy,dt:dt)
        if !blocked && first==nil {first=Double(i)*dt}
        precondition(bump.blocks(held,x:i==1 ? sign*400:0,y:0,dt:dt))
        precondition(still.blocks(held,x:sign*dy*12,y:dy*5,dt:dt))
        precondition(between.blocks(lifted,x:sign*2,y:dy,dt:dt))
    }
    precondition(first != nil && first! <= 0.101)
    precondition(drag.blocks(lifted,x:0,y:0,dt:dt))
    precondition(!drag.blocks(nil,x:0,y:0,dt:dt))
 }
}
for gap in [0.070,0.199,0.200,0.201,0.299,0.300,0.301] {
 let g=WandRecenterGesture()
 _=g.edge(down:true,now:-0.04);_=g.edge(down:false,now:0)
 precondition(g.tapGuard(at:0.199,dragging:false) != nil)
 precondition(g.tapGuard(at:0.200,dragging:false)==nil)
 precondition(g.tapGuard(at:0.299,dragging:false,version:3) != nil)
 precondition(g.tapGuard(at:0.300,dragging:false,version:3)==nil)
 _=g.edge(down:true,now:gap)
 let press=g.tapGuard(at:gap+0.01,dragging:true)
 precondition((press != nil)==(gap<=0.300))
 precondition(g.tapGuard(at:gap+0.01,dragging:false) == (gap<=0.300 ? WandTapGuard(anchor:gap,repeating:true):nil))
 precondition(g.tapGuard(at:gap+0.221,dragging:true)==nil)
 g.cancel()
 precondition(g.tapGuard(at:gap+0.05,dragging:true)==nil)
}
for padUp in [true,false] {
 let g=WandRecenterGesture()
 var click=WandNativeClicks(),counts:[Int64]=[]
 for (i,t) in [0.0,0.22,0.485].enumerated() {
    _=g.edge(down:true,now:t)
    click.beginEdge(down:true,now:t,travel:0,padLifted:padUp)
    counts.append(click.count(down:true,at:.zero));click.endEdge()
    if i>0 {precondition(g.tapGuard(at:t+0.05,dragging:false) != nil)}
    let up=t+[0.150,0.168,0.088][i]
    _=g.edge(down:false,now:up)
    click.beginEdge(down:false,now:up,travel:0,padLifted:padUp)
    counts.append(click.count(down:false,at:.zero));click.endEdge()
    precondition(g.tapGuard(at:up+0.001,dragging:false) != nil)
 }
 precondition(counts == (padUp ? [1,1,2,2,3,3]:[1,1,1,1,3,3]))
}
// There is no pointer hold at +250 ms, but a new click in place
// must still join the chain and a held repeat must still support a drag.
for gap in [0.201,0.25,0.299] {
    let gesture = WandRecenterGesture()
    var chain = WandNativeClicks()
    for i in 0..<3 {
        let start=Double(i)*(gap+0.08)
        if i>0 { precondition(gesture.tapGuard(at:start,dragging:false)==nil) }
        for down in [true,false] {
            let at=start+(down ? 0:0.08)
            _=gesture.edge(down:down,now:at)
            chain.beginEdge(down:down,now:at,travel:0,padLifted:true)
            precondition(chain.count(down:down,at:.zero)==Int64(i+1))
            chain.endEdge()
            if down && i>0 {precondition(gesture.tapGuard(at:at+0.01,dragging:true) != nil)}
        }
    }
}
// A real stillness window at maximum cadence, then a fine correction.
// Wobble around a point must settle. Already moving in one direction
// tolerates 0.30 cross-axis noise (95.8% straight) but cannot start on it.
for hz in [104.0,208,416] {
    var stopped=WandPostClickStillness(),moving=WandPostClickStillness()
    for i in 0..<Int(hz) {
        let a=Double(i)*8*Double.pi/hz
        _=stopped.permits(x:0.6*cos(a),y:0.6*sin(a),seconds:1/hz,fastSpeed:2)
        if i>Int(hz*0.2) {precondition(stopped.active && !stopped.continuingAim)}
        _=moving.permits(x:1,y:i<Int(hz*0.2) ? 0:(i%2==0 ? 0.3:-0.3),seconds:1/hz,fastSpeed:2)
        if i>Int(hz*0.3) {precondition(moving.continuingAim && !moving.coherentMotion)}
    }
    moving.arm()
    precondition(!moving.continuingAim && moving.permits(x:40,y:0,seconds:1/hz,fastSpeed:2))
}

// Ethan: "sometimes my wobbles are a bit more ... if I'm not like going in any
// specific direction ... it should be holding it still more likely." These are
// slow enough to look straight for 60 ms. Compare with the ungated pointer
// after the hand has had time to show that it is only wandering. High gain
// keeps whole-pixel rounding from hiding a leak. — Claude Opus 5.6
struct Trace {var kept=0,raw=0}
func compare(_ hz:Double,from:Double,to:Double,corrections:Bool=false,_ rate:(Double)->(Double,Double))->Trace {
    let gated=WandMotionFilter(),open=WandMotionFilter()
    gated.hasFreeAimCorrections=corrections
    for f in [gated,open] {precondition(f.configure([0,0,1000,1,0.35,2,18,1.0/3,0.2,0.35,1,1,1]));f.path = .direct}
    open.hasDirectPointerStillnessRejection=false
    var trace=Trace()
    for i in 0..<Int(to*hz) {
        let t=Double(i)/hz,(x,y)=rate(t)
        let rx=Int((x*134).rounded()),ry=Int((y*134).rounded()),us=Int((1_000_000/hz).rounded())
        let a=gated.sample(rawX:rx,rawY:ry,microseconds:us,held:false,resetState:false)!
        let b=open.sample(rawX:rx,rawY:ry,microseconds:us,held:false,resetState:false)!
        if t>=from {trace.kept+=abs(a.x)+abs(a.y);trace.raw+=abs(b.x)+abs(b.y)}
    }
    return trace
}
let turn=2*Double.pi
for hz in [20.0,33,104,208,416] {
    let wanders:[(String,Double,(Double)->(Double,Double))]=[
        ("tremor 10 Hz",0.25,{(0.5*sin(turn*10*$0),0)}),
        ("side to side 3 Hz",0.25,{(sin(turn*3*$0),0)}),
        ("small sway 2 Hz",0.25,{(0.6*sin(turn*2*$0),0)}),
        ("diagonal sway 2 Hz",0.25,{(0.9*sin(turn*2*$0),0.9*sin(turn*2*$0))}),
        ("slower sway 1.5 Hz",0.5,{(sin(turn*1.5*$0),0)}),
        ("loop 4 Hz",0.5,{(0.6*sin(turn*4*$0),0.6*cos(turn*4*$0))}),
        ("loop 1.5 Hz",0.5,{(0.8*sin(turn*1.5*$0),0.8*cos(turn*1.5*$0))}),
        ("uneven loop 2 Hz",0.5,{(0.9*sin(turn*2*$0),0.6*cos(turn*2*$0))})
    ]
    // Merged 30–50 ms reports have only a few readings per swing. They should
    // still improve; very fast wander cannot be represented there at all.
    for (name,limit,rate) in wanders where hz>=100 || !name.contains("10 Hz") {
        let trace=compare(hz,from:1.5,to:6.5,rate)
        let allowed=hz>=100 ? limit:0.6
        let fine=compare(hz,from:1.5,to:6.5,corrections:true,rate)
        precondition(fine.raw==trace.raw && Double(fine.kept)<=Double(fine.raw)*allowed,"fine aim: \(name) at \(hz) Hz kept \(fine.kept) of \(fine.raw)")
        print("wander",name,hz,trace.kept,trace.raw)
        precondition(trace.raw>40 && Double(trace.kept)<=Double(trace.raw)*allowed,"\(name) at \(hz) Hz kept \(trace.kept) of \(trace.raw)")
    }
}
print("PASS: slow aimless wander stays quieter at every report cadence")

// Test the existing 60 ms restart window after a wobble as well as after rest.
for step in [1.0/416,1.0/208,1.0/104,0.01923,0.025,0.033333,0.050] {
    for wandered in [false,true] {
        for rate in [0.08,0.3,0.7,1.5] {
            for direction in stride(from:0.0,to:360,by:30) {
                var s=WandPostClickStillness(),t=0.0
                while wandered && t<2.2 {_=s.permits(x:sin(turn*2*t),y:0,seconds:step,fastSpeed:2);t+=step}
                if !wandered {s.arm()}
                let a=direction*Double.pi/180
                // The LAST held reading matters: once going, it stays going.
                var lastHeld=0.0
                for n in 1...Int(1.5/step) {
                    if !s.permits(x:rate*cos(a),y:rate*sin(a),seconds:step,fastSpeed:2) {lastHeld=Double(n)*step}
                }
                precondition(lastHeld<=0.0601,"\(rate) at \(direction)°, step \(step), wandered \(wandered): \(lastHeld)")
            }
        }
    }
}
print("PASS: tiny starts in every direction, and no freeze once moving")

for hz in [104.0,208,416] {
    // A winding but advancing path has many turns and must never stop.
    let f=filter(),dt=1/hz
    var chunk=0,chunks=[Int]()
    for i in 0..<Int(4*hz) {
        let t=Double(i)*dt
        let p=f.sample(rawX:Int((0.9*134).rounded()),rawY:Int((0.7*sin(turn*t)*134).rounded()),microseconds:Int((dt*1_000_000).rounded()),held:false,resetState:false)!
        chunk+=abs(p.x)
        if (i+1)%Int(hz/4)==0 {chunks.append(chunk);chunk=0}
    }
    precondition(chunks.dropFirst().allSatisfy{$0>0},"a winding aim keeps advancing: \(chunks)")
    // Quick flicks pass from their first reading, straight after a wander.
    // Their reversals keep nearly all of the ungated distance.
    let quick=compare(hz,from:2,to:3.2) {t in
        t<2 ? (sin(turn*2*t),0):(Int((t-2)/0.12)%2==0 ? 30:-30,0)
    }
    precondition(quick.raw>1000 && Double(quick.kept)>=Double(quick.raw)*0.95,"quick reversals: \(quick)")
    var s=WandPostClickStillness()
    for i in 0..<Int(2*hz) {_=s.permits(x:sin(turn*2*Double(i)*dt),y:0,seconds:dt,fastSpeed:2)}
    precondition(s.permits(x:20,y:0,seconds:dt,fastSpeed:2) && !s.active,"a quick move never waits")
    for _ in 0..<4 {_=s.permits(x:20,y:0,seconds:dt,fastSpeed:2)}
    // One overshoot and its slow correction are not a wander.
    s.reset()
    for _ in 0..<Int(0.25*hz) {_=s.permits(x:1,y:0,seconds:dt,fastSpeed:2)}
    var waited=0.0
    repeat {waited+=dt} while !(s.permits(x:-0.5,y:0,seconds:dt,fastSpeed:2) && s.coherentMotion) && waited<1
    precondition(waited<=0.125,"a slow correction keeps its existing response: \(waited)")
}
print("PASS: winding aim, quick reversals and slow corrections keep moving")
// Ethan: a slow correction used to stop partway through, especially when
// each sensor report was worth less than one pixel. Build a clear lead-in,
// carry on at a fraction of the initial speed with a little sideways shake,
// then stop, lift and turn. No deceleration tail or cross-contact memory.
for hz in [104.0, 167, 208, 416] {
    let us=Int((1_000_000/hz).rounded())
    let f=WandMotionFilter()
    f.path = .direct
    f.hasDirectPointerSmoothing=false
    precondition(f.configure([0,0,86.4,1,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
    func move(_ x:Int,_ y:Int)->Int {
        let o=f.sample(rawX:x,rawY:y,microseconds:us,held:false,resetState:false)!
        return o.x
    }
    for _ in 0..<Int(hz/5) { _=move(-81,0) }
    var deltas=[Int]()
    for _ in 0..<5 {
        var dx=0
        for n in 0..<Int(hz/2) {dx+=move(-18,(n/Int((hz*0.017).rounded()))%2==0 ? 13 : -13)}
        deltas.append(dx)
    }
    precondition(deltas.allSatisfy{$0 < 0},"lost a fine stroke at \(hz) Hz: \(deltas)")
    for _ in 0..<Int(hz/3) {precondition(move(0,0)==0)}
    var stopped=0
    for n in 0..<Int(hz) {stopped+=abs(move(-18,(n/Int((hz*0.017).rounded()))%2==0 ? 13 : -13))}
    precondition(stopped>0,"a fresh stroke through small wobble can restart after stopping")
    f.reset()
    var dx=0
    for n in 0..<Int(hz) {dx+=move(18,(n/Int((hz*0.017).rounded()))%2==0 ? 13 : -13)}
    precondition(dx>0,"fresh contact can earn its own direction without a fast lead-in")
}

// These two hand motions lost direction even after a clean start. Replay
// both at the sensor rates and at a typical Bluetooth reporting cadence.
for hz in [104,167,208,416] {
    let dt=1/Double(hz)
    for test in [0,1] {
        var s=WandPostClickStillness()
        for _ in 0..<hz/5 { _=s.permits(x:test==0 ? -0.6:-1.9,y:0,seconds:dt,fastSpeed:2) }
        var dropped=0
        for i in 0..<hz*2 {
            let fast=i==hz/5
            let rate=test==0 ? -0.6:(fast ? -2.1:-1.9)
            let side=test==0 ? ((i/max(1,Int((0.048*Double(hz)).rounded())))%2==0 ? 0.3:-0.3):(fast ? 0:(i%2==0 ? 0.5:-0.5))
            _=s.permits(x:rate,y:side,seconds:dt,fastSpeed:2)
            if !s.continuingAim {dropped+=1}
        }
        precondition(dropped==0,"wobble or a brief speed change interrupted sustained aim")
        for _ in 0..<hz/5 { _=s.permits(x:0,y:0,seconds:dt,fastSpeed:2) }
        precondition(!s.continuingAim,"a stop clears the direction")
    }
}

// Fine aim continues on uneven, curved travel despite a noisy 60ms
// window. Rest or balanced wandering has to earn a new direction.
for hz in [104,167,208,416] {
    let dt=1/Double(hz)
    for sign in [-1.0,1.0] {
        var s=WandPostClickStillness()
        for _ in 0..<hz/6 { _=s.permits(x:sign*0.5,y:0,seconds:dt,fastSpeed:2) }
        precondition(s.continuingAim)
        for i in 0..<hz {
            let angle=Double(i)*dt*Double.pi/2
            let step=0.30+0.16*sin(34*Double(i)*dt)
            let side=i%2==0 ? 0.40 : -0.40
            _=s.permits(x:sign*(step*cos(angle)-side*sin(angle)),y:step*sin(angle)+side*cos(angle),seconds:dt,fastSpeed:2)
            precondition(s.continuingAim,"uneven curve at \(hz) sample \(i)")
        }
        for i in 0..<hz/3 { _=s.permits(x:i%2==0 ? 0.35:-0.35,y:0,seconds:dt,fastSpeed:2) }
        precondition(!s.continuingAim && s.active)
        for _ in 0..<hz/4 { _=s.permits(x:0,y:0,seconds:dt,fastSpeed:2) }
        precondition(!s.continuingAim && s.active)
    }
}

// Full signed travel on the established line, even when an uneven
// lateral wobble dominates total distance. Never synthesize lost steps.
for hz in [104,167,208,416] {
    let dt=1/Double(hz)
    for sign in [-1.0,1.0] {
        var s=WandPostClickStillness()
        for _ in 0..<hz/6 {_=s.permits(x:sign*0.5,y:0,seconds:dt,fastSpeed:2)}
        var signed=0.0,side=0.0
        for i in 0..<hz {
            let x=sign*0.006,y=i%2==0 ? 0.23:-0.23
            _=s.permits(x:x,y:y,seconds:dt,fastSpeed:2)
            precondition(s.continuingAim,"slow travel masked by crosswise shake")
            let point=s.aimedStep(x:x,y:y)
            signed+=point.0*dt;side+=abs(point.1)*dt
        }
        precondition(abs(signed-sign*0.006)<0.0001 && side<0.01)
        for _ in 0..<hz/6 {_=s.permits(x:0,y:0,seconds:dt,fastSpeed:2)}
        precondition(!s.continuingAim)
        s.reset();precondition(!s.continuingAim)
    }
}

// A fast press alone never counts as deliberate travel on Latest.
// The old 200 ms and 300 ms behaviours are explicit comparisons only.
for version in [0,1,2,3,99] {
    var g=WandRecenterGesture()
    _=g.edge(down:true,now:0);_=g.edge(down:false,now:0.1)
    precondition((g.tapGuard(at:0.35,dragging:false,version:version) != nil) == (version==2 || version==3))
    _=g.edge(down:true,now:0.36)
    let press=g.tapGuard(at:0.37,dragging:true,version:version)
    precondition((press==nil)==(version==1))
    var run=WandTapGuard.Displacement()
    var blocked=false
    for _ in 0..<20 {blocked=run.blocks(press,x:2,y:0,dt:0.005,version:version)}
    precondition(blocked==(version==2),"older repeat press requires more distance")
}

// Recover only what this slow start actually lost, along its confirmed
// direction. Compare the full motion filter against the identical input
// with recovery off and against a direct pointer with no stillness gate.
for hz in [104,167,208,416] {
    let dt=1/Double(hz)
    for sign in [-1,1] {
        func stroke(_ on:Bool,gate:Bool=true,free:Bool=true,version:Int=0)->[Int] {
            let f=WandMotionFilter()
            precondition(f.configure([0,0,1000,1,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
            f.path = .direct
            f.hasFractionalPointer=true
            f.hasDirectPointerStillnessRejection=gate;f.stillnessVersion=version
            f.hasSlowAimRecovery=on
            return (0..<hz).map { i in
                // A straight stroke from a perfectly still start loses no distance.
                // Start with balanced crosswise shake so there is hidden motion to recover.
                let input = i>=hz/4 && i<hz*3/4 ? sign*160 : 0
                let noise = i<hz/4 ? (i%2==0 ? 100 : -100) : 0
                let r=f.sample(rawX:input,rawY:noise,microseconds:Int((dt*1e6).rounded()),held:false,resetState:false,freeAim:free)!
                return r.x*sign
            }
        }
        let baseline=stroke(false),active=stroke(true),raw=stroke(false,gate:false)
        precondition(stroke(true,gate:false)==raw && stroke(true,free:false)==baseline)
        precondition(stroke(true,version:1)==stroke(false,version:1))
        let off=baseline.reduce(0,+),on=active.reduce(0,+),target=raw.reduce(0,+)
        precondition(on>off && on<=target && on-off<=8 && active.suffix(hz/5).allSatisfy{$0==0},
                     "slow start at \(hz) produced \(on), expected more than \(off) up to \(target)")
    }
    for turn in [(0.0,0.0),(-1.0,0.0),(0.0,1.0)] {
        var recovery=WandSlowAimRecovery()
        for _ in 0..<hz/10 {recovery.remember(x:1,y:0,rateX:1,rateY:0,seconds:dt,hidden:true)}
        let first=recovery.extra(x:0.3,y:0,rateX:1,rateY:0,seconds:dt,aim:(1,0))
        precondition(first.x==0.15 && first.y==0)
        let change=recovery.extra(x:turn.0,y:turn.1,rateX:turn.0,rateY:turn.1,seconds:dt,aim:turn)
        precondition(change==(0,0))
        precondition(recovery.extra(x:1,y:0,rateX:1,rateY:0,seconds:dt,aim:(1,0))==(0,0))
    }
}

// Once the start is over, recovery must not steer the pointer. Compare
// identical corrections, with and without alternating sideways shake.
for hz in [104,167,208,416] {
    func turn(_ y:Int,_ noise:Int,_ recover:Bool,_ gate:Bool=true,_ corrections:Bool=false,_ version:Int=0)->(Int,Int) {
        let f=WandMotionFilter()
        precondition(f.configure([0,0,1000,1,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
        f.path = .direct
        f.hasFractionalPointer=true
        f.hasDirectPointerStillnessRejection=gate
        f.hasSlowAimRecovery=recover
        f.hasFreeAimCorrections=corrections;f.stillnessVersion=version
        var dx=0,dy=0
        for i in -hz/4..<(hz / 2 * 2) {
            let r=f.sample(rawX:50,rawY:i<0 ? 0:y+(i%2==0 ? noise : -noise),microseconds:Int((1e6/Double(hz)).rounded()),held:false,resetState:false,freeAim:true)!
            if i>=0 {dx+=r.x;dy+=r.y}
        }
        return (dx,dy)
    }
    for sign in [-1,1] {
        let y=4*sign
        let direct=turn(y,0,false,false)
        precondition(direct.1*sign>=9)
        precondition(turn(y,23,false,true,true)==direct,"carry the actual diagonal through shake")
        precondition(turn(0,23,false,true,true).1==0,"no sideways creep")
        precondition(turn(y,23,true,true,true)==turn(y,23,true),"the two experiments must not stack")
        for revision in 1...5 {
            precondition(turn(y,23,false,true,true,revision)==turn(y,23,false,true,false,revision))
        }
        for recover in [false,true] {
            precondition(turn(y,0,recover)==direct)
            precondition(abs(turn(0,23,recover).1)<=1)
            precondition(turn(y,23,recover)==turn(y,23,false))
            precondition(turn(12*sign,23,recover).1*sign>0)
        }
    }
}

// A tremor that starts after a quiet spell can look like a sudden deliberate
// correction. Compare it to a straight start from the very same quiet hand.
for hz in [104,167,208,416] {
    func firstStep(corrections:Bool,rotation:Int)->Int? {
        let f=WandMotionFilter()
        precondition(f.configure([0,0,1000,1,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
        f.path = .direct;f.hasFractionalPointer=true
        f.hasFreeAimCorrections=corrections;f.hasDirectPointerStillnessRejection=true
        for i in 0..<(hz*2) {
            let t=Double(i)/Double(hz)
            var x=0,y=0
            if t<0.25 {y=i%2==0 ? 6:-6}
            else if t<1.25 {
                if rotation==0 {x=50}
                else {x=rotation*Int(60*sin(8*Double.pi*t));y=Int(60*cos(8*Double.pi*t))}
            }
            let step=f.sample(rawX:x,rawY:y,microseconds:Int((1e6/Double(hz)).rounded()),held:false,resetState:false,freeAim:true)!
            if step.x != 0 || step.y != 0 {return i}
        }
        return nil
    }
    for direction in [-1,1] {
        precondition(firstStep(corrections:true,rotation:direction)==nil,"a circular tremor cannot earn a start")
    }
    precondition(firstStep(corrections:true,rotation:0)! < firstStep(corrections:false,rotation:0)!)
}

// Ethan's fine aim should follow a slow curve all the way round, even when
// the hand ends up moving opposite its initial heading. — GPT-6.3 Astra
for (hz,oldLoss) in [(104,30),(167,48),(208,61),(416,123)] {
    let us=Int((1e6/Double(hz)).rounded())
    // High gain exposes subpixel losses. Keep the same fine-speed curve
    // for both versions and the ungated reference. — GPT-6.3 Astra
    let gain=1000.0,fineGain=0.35
    func pointer(_ version:Int,gate:Bool=true,smoothing:Bool=true)->WandMotionFilter {
        let f=WandMotionFilter()
        precondition(f.configure([0,0,gain,1,fineGain,2,18,1.0/3,0.2,0.35,1,1,1]))
        f.path = .direct
        f.hasDirectPointerSmoothing=smoothing
        f.hasFractionalPointer=true
        f.hasSlowAimRecovery=false
        f.hasDirectPointerStillnessRejection=gate
        f.hasFreeAimCorrections=true
        f.freeAimVersion=version
        return f
    }
    func sample(_ f:WandMotionFilter,_ x:Int,_ y:Int)->WandMotionFilter.Result {
        f.sample(rawX:x,rawY:y,microseconds:us,held:false,resetState:false,freeAim:true)!
    }
    // Fine aim after a clear start can be smaller than the evidence
    // needed to leave rest. Test signed movement through complete curves.
    for sign in [-1,1] {
        let steady=pointer(4,smoothing:false),old=pointer(3,smoothing:false)
        for _ in 0..<(hz/2) { _=sample(steady,50,0);_=sample(old,50,0) }
        var held=0,prior=0,positiveX=0,negativeX=0,positiveY=0,negativeY=0
        for i in 0..<(hz*7/2) {
            let a=Double(i)*2*Double.pi*1.15/Double(hz)
            let x=Int((6*cos(a)).rounded()),y=sign*Int((6*sin(a)).rounded())
            let p=sample(steady,x,y)
            if p.pointerShare==0 {held+=1}
            if sample(old,x,y).pointerShare==0 {prior+=1}
            positiveX+=max(0,p.x);negativeX+=min(0,p.x)
            positiveY+=max(0,p.y);negativeY+=min(0,p.y)
        }
        precondition(held==0 && (hz != 416 || prior>hz*2))
        precondition(positiveX>0 && negativeX<0 && positiveY>0 && negativeY<0)
        for _ in 0..<(hz/2) {
            let p=sample(steady,0,0)
            precondition(p.x==0 && p.y==0,"no movement after a stop")
        }
        steady.reset()
        for i in 0..<hz {
            let p=sample(steady,0,sign*(i%2==0 ? 6:-6))
            precondition(p.x==0 && p.y==0,"no movement from balanced noise")
        }
    }
    for sign in [-1,1] {
        for shape in ["U","S","turn","reverse"] {
            let curves=[(50,false),(50,true),(6,false),(12,false),(18,false)]
            for (speed,noisy) in (shape=="U" || shape=="S" ? curves : [(50,false)]) {
                let smooth=speed==50
                let raw=pointer(2,gate:false,smoothing:smooth)
                let old=pointer(1,smoothing:smooth),latest=pointer(2,smoothing:smooth)
                let disabled=pointer(2,smoothing:smooth)
                disabled.hasFreeAimCorrections=false
                var dx=0,dy=0,rawX=0,rawY=0,lost=0,previousLoss=0,disabledLoss=0
                for i in -hz/2..<hz {
                    var x=speed,y=0
                    if i>=0 {
                        let t=Double(i)/Double(hz)
                        let angle=shape=="U" ? .pi*t : 1.4*sin(2 * .pi*t)
                        let pace=Double(speed)*(noisy ? 1+0.24*sin(15*t) : 1)
                        let side=noisy ? (i%2==0 ? 9.0 : -9.0) : 0
                        switch shape {
                        case "turn": x=0;y=speed
                        case "reverse": x = -speed
                        default:
                            x=Int((pace*cos(angle)-side*sin(angle)).rounded())
                            y=Int((pace*sin(angle)+side*cos(angle)).rounded())
                        }
                    }
                    if shape=="reverse" {x*=sign}
                    let a=sample(raw,x,sign*y),b=sample(old,x,sign*y),c=sample(latest,x,sign*y)
                    let base=sample(disabled,x,sign*y)
                    guard i>=0 else {continue}
                    if base.pointerShare==0 {disabledLoss+=1}
                    if b.pointerShare==0 {previousLoss+=1}
                    if c.pointerShare==0 {lost+=1}
                    rawX+=a.x;rawY+=a.y;dx+=c.x;dy+=c.y
                    // Check the signed path, not just its endpoint. A late
                    // catch-up or two missing opposite strokes can hide there.
                    precondition(abs(rawX-dx)<=1 && abs(rawY-dy)<=1,
                        "\(shape) speed \(speed) at \(hz) Hz, sample \(i), noise \(noisy): (\(dx),\(dy)) vs (\(rawX),\(rawY))")
                    precondition(b.stopX==c.stopX && b.stopY==c.stopY && b.quietForClick==c.quietForClick && b.resting==c.resting)
                }
                precondition(lost==0,"\(shape) speed \(speed) at \(hz) Hz held \(lost) readings")
                if shape=="U" && !noisy && speed==50 {
                    precondition(previousLoss==oldLoss && disabledLoss==oldLoss && sign*dy>=82 && abs(dx)<=5)
                    print("slow U",hz,sign,"held v1/latest",previousLoss,lost,"endpoint",dx,dy,"ungated",rawX,rawY)
                }
            }
        }

        // A one-count reach from rest needs enough actual travel to survive
        // whole-pixel rounding. Stop with the hand, without repaying a step.
        for rate in [6,12] {
            func reach(_ f:WandMotionFilter)->(total:Int,held:Int,rounded:Int,first:Int) {
                for i in 0..<hz/2 {
                    let q=sample(f,0,i%2==0 ? 6 : -6)
                    precondition(q.x==0 && q.y==0)
                }
                var total=0,held=0,rounded=0,first = -1
                var accepted=0.0
                for i in 0..<hz/10 {
                    let p=sample(f,sign*rate,0)
                    precondition(p.y==0 && (0...1).contains(p.x*sign))
                    total+=p.x*sign
                    if p.pointerShare==0 {held+=1}
                    else if p.x==0 {rounded+=1}
                    if p.x != 0 && first<0 {first=i}
                    accepted+=Double(sign)*p.angularX * Double(us)/1e6 * gain * fineGain * p.pointerShare
                    precondition(total==Int(accepted),"only the admitted fraction can move the pointer")
                }
                for _ in 0..<hz/5 {
                    let p=sample(f,0,0)
                    precondition(p.x==0 && p.y==0)
                }
                return (total,held,rounded,first)
            }
            let raw=reach(pointer(2,gate:false,smoothing:false))
            let old=reach(pointer(1,smoothing:false)),latest=reach(pointer(2,smoothing:false))
            precondition(raw.total==(rate==6 ? 1:3) && old.total==(rate==6 ? 0:1))
            precondition(latest.total>old.total && latest.total<=raw.total && latest.held<old.held &&
                         latest.first>=raw.first && (old.first<0 || latest.first<old.first),"tiny \(rate) at \(hz): \(latest) vs \(old)")
            if sign==1 {print("tiny",hz,rate,"v1/latest/ungated",old,latest,raw)}
        }

        // Fine aim v3 judges distance even below the old fine speed. The
        // fraction must come from accepted readings, never an earlier one.
        for (rate,seconds) in [(1,1.0),(3,0.30),(4,0.24)] {
            let latest=pointer(3,smoothing:false),old=pointer(2,smoothing:false)
            let raw=pointer(3,gate:false,smoothing:false)
            var dx=0,previous=0,reference=0,accepted=0.0,rounded=0
            for i in -hz/2..<Int(seconds*Double(hz)) {
                let x=i<0 ? 0:sign*rate,y=i<0 ? (i%2==0 ? 6:-6):0
                let a=sample(latest,x,y),b=sample(old,x,y),r=sample(raw,x,y)
                guard i>=0 else {continue}
                dx+=sign*a.x;previous+=sign*b.x;reference+=sign*r.x
                accepted+=Double(sign)*a.angularX * Double(us)/1e6 * gain * fineGain * a.pointerShare
                if a.pointerShare>0 && a.x==0 {rounded+=1}
                precondition(dx==Int(accepted) && dx<=reference && a.y==0)
            }
            precondition(reference==2 && dx==reference && rounded>0)
            if rate==1 || hz==416 {precondition(previous<dx)}
            for _ in 0..<hz/5 {precondition(sample(latest,0,0).x==0)}
        }
        // The thumb can slow down and steer back onto a small target.
        let curve=pointer(3,smoothing:false),raw=pointer(3,gate:false,smoothing:false)
        var x=0,y=0,sx=0,sy=0
        for i in -hz/2..<hz {
            let angle=Double.pi*Double(max(0,i))/Double(hz)
            let rx=i<0 ? 50:Int((4*cos(angle)).rounded()),ry=sign*Int((4*sin(angle)).rounded())
            let a=sample(curve,rx,ry),b=sample(raw,rx,ry)
            guard i>=0 else {continue}
            x+=a.x;y+=a.y;sx+=b.x;sy+=b.y
            precondition(a.pointerShare>0 && abs(x-sx)<=1 && abs(y-sy)<=1)
        }
        precondition(y*sign>=6)

        // Replay the switch, not just a displacement check. A second press
        // is ambiguous until it becomes a selection. Count actual output
        // before the usual maximum tap length and on through the drag.
        func selection(_ f:WandMotionFilter,_ rate:Int)->(early:Int,total:Int) {
            let g=WandRecenterGesture()
            _=g.edge(down:true,now:0);_=g.edge(down:false,now:0.1);_=g.edge(down:true,now:0.2)
            var early=0,total=0
            for i in 0..<hz/2 {
                let t=Double(i*us)/1e6
                let guardState=g.tapGuard(at:0.2+t,dragging:true,version:f.clickVersion)
                let p=f.sample(rawX:0,rawY:sign*rate,microseconds:us,held:false,resetState:false,
                    applyStillness:false,tapGuard:guardState,freeAim:false)!
                precondition(p.x==0 && p.y*sign>=0)
                total+=p.y*sign
                if t<WandTripleClick.tapSeconds {early+=p.y*sign}
                precondition(total<=Int(Double((i+1)*us)/1e6 * Double(rate)/134 * gain * fineGain))
            }
            return (early,total)
        }
        for rate in [3,12,50] {
            let current=selection(pointer(3,smoothing:false),rate)
            let prior=selection(pointer(2,smoothing:false),rate)
            precondition(prior.early==0 && current.early>0 && current.total>prior.total)
            if rate==50 {precondition(current.early>=23 && current.total>=60)}
        }
        for version in [1,2,3,0] {
            let f=pointer(version,smoothing:false)
            if version==3 {f.hasFreeAimCorrections=false}
            if version==0 {f.clickVersion=2}
            precondition(selection(f,50).early==0)
        }
    }

    // Settled alternating movement must not become a selection. Neither
    // one kick nor ordinary travel between taps can use the fine drag path.
    let press=WandTapGuard(anchor:1,repeating:true),between=WandTapGuard(anchor:2,repeating:false)
    var shaking=WandTapGuard.Displacement(),spike=shaking,lifted=shaking
    let dt=Double(us)/1e6
    for i in 0..<Int(0.22/dt) {
        precondition(shaking.blocks(press,x:i%2==0 ? 0.38:-0.38,y:0,dt:dt,distanceAim:true))
        precondition(spike.blocks(press,x:i==1 ? 400:0,y:0,dt:dt,distanceAim:true))
        precondition(lifted.blocks(between,x:0.38,y:0,dt:dt,distanceAim:true))
    }

    // A rolling shake looks straight at the top of every swing. It must
    // not keep earning a fresh start. Count travel even if it cancels out.
    for (speed,frequency,roll) in [(3.0,1,0.4),(4,1,0.4),(3,2,0),(4,1.5,0.4),(6,1.5,0.4),(12,2,0),(24,2,0),(24,4,0)] {
        let old=pointer(1,smoothing:false),previous=pointer(2,smoothing:false),latest=pointer(3,smoothing:false)
        var before=0,prior=0,after=0
        for i in -hz/2..<4*hz {
            let angle=2 * .pi*frequency*Double(i)/Double(hz)
            let x=i<0 ? 0:Int((speed*sin(angle)).rounded())
            let y=i<0 ? (i%2==0 ? 6:-6):Int((roll*speed*sin(2*angle)).rounded())
            let a=sample(old,x,y),b=sample(latest,x,y),c=sample(previous,x,y)
            if i>=2*hz {
                before+=abs(a.x)+abs(a.y)
                prior+=abs(c.x)+abs(c.y)
                after+=abs(b.x)+abs(b.y)
            }
        }
        precondition(after<=prior && prior<=before,"\(frequency) Hz shake at \(hz), speed \(speed): \(before), \(prior), \(after)")
    }

    // A lift or switching versions clears confidence and the partial pixel
    // together. Compare with a filter that never saw the previous stroke.
    for switching in [false,true] {
        let resumed=pointer(2,smoothing:false),fresh=pointer(2,smoothing:false)
        for _ in 0..<hz/2 {_=sample(resumed,50,0)}
        if switching {
            resumed.freeAimVersion=1
            resumed.freeAimVersion=2
        } else {
            resumed.cancelPostClickHold()
            resumed.reset()
        }
        for i in 0..<hz {
            let x=i%2==0 ? 12 : -12,y=i%4<2 ? 6 : -6
            let a=sample(resumed,x,y),b=sample(fresh,x,y)
            precondition(a.pointerShare==b.pointerShare && a.x==0 && a.y==0 && b.x==0 && b.y==0)
        }
        var dx=0,dy=0
        for _ in 0..<hz/2 {
            let a=sample(resumed,-12,6),b=sample(fresh,-12,6)
            precondition(a.pointerShare==b.pointerShare && a.x==b.x && a.y==b.y)
            dx+=a.x;dy+=a.y
        }
        precondition(dx<0 && dy>0,"after a lift, a small new diagonal earns its own confidence")
    }
}
print("PASS: slow turns, precise starts and touch boundaries")

// "Starting movement is fine." Compare the actual signed output on exactly
// the same strokes. Only free, decelerating pointer travel should change.
for hz in [104,167,208,416] {
    let us=Int((1e6/Double(hz)).rounded())
    for vertical in [false,true] {
        for sign in [-1,1] {
            for mode in ["free","steady","no response","drag","gesture","legacy","filtered"] {
                let a=filter(),b=filter()
                for f in [a,b] {
                    f.hasPointerAcceleration=mode != "no response"
                    f.hasDirectPointerSmoothing=false
                    f.hasFractionalPointer=true
                    f.hasDirectPointerStillnessRejection=false
                    if mode=="legacy" || mode=="filtered" {f.path = .tuned;f.hasSenseFiltering=mode=="filtered"}
                }
                b.hasLandingAim=true
                var usual=0,trial=0
                func step(_ rate:Double,_ decel:Bool=false,_ reset:Bool=false){
                    let counts=sign*Int((rate*134).rounded())
                    func post(_ f:WandMotionFilter)->WandMotionFilter.Result {
                        f.sample(rawX:vertical ? 0:counts,rawY:vertical ? counts:0,microseconds:us,
                                 held:mode=="drag",resetState:reset,applyStillness:mode != "gesture",freeAim:mode != "gesture")!
                    }
                    let p=post(a),q=post(b)
                    precondition(p.highX==q.highX && p.highY==q.highY && p.angularX==q.angularX && p.angularY==q.angularY)
                    let x=(vertical ? p.y : -p.x)*sign,y=(vertical ? q.y : -q.x)*sign
                    if !decel || mode != "free" {precondition(x==y,"starting, steady and gesture output must agree")}
                    if rate==0 && mode=="free" {precondition(x==0 && y==0)}
                    if decel {usual+=x;trial+=y}
                }
                for _ in 0..<hz/3 {step(1.0)}
                for n in 0..<hz/3 {step(1+44*Double(n)/Double(hz/3))}
                for _ in 0..<hz/4 {step(45)}
                if mode=="steady" {for _ in 0..<hz/2 {step(45)};continue}
                for n in 0..<hz/4 {step(45-43*Double(n+1)/Double(hz/4),true)}
                for _ in 0..<hz/8 {step(2,true)}
                for _ in 0..<hz/8 {step(0,true)}
                if mode=="free" {precondition(trial>0 && trial<usual,"deceleration should shorten travel")}
                else {precondition(usual==trial)}
                for n in 0..<hz/2 {step(-1,false,n==0)}
            }
        }
    }
}
print("Landing aim keeps the start, stop and gesture paths intact")

// A sideways adjustment or a new start from rest after decelerating
// must not inherit a reduced gain, even while the old mean is large.
for hz in [104,167,208,416] {
    var landing=WandLandingAim()
    func share(_ x:Double,_ y:Double)->Double {
        landing.share(x:x,y:y,seconds:1.0/Double(hz),blend:max(0,min(1,(abs(x)-2)/16)),
                      broad:18,currentX:x,currentY:y)
    }
    for i in 0...hz {precondition(share(45*Double(i)/Double(hz),0)==1)}
    precondition(share(2,0)<0.8)
    precondition(share(0,0.2)==1)
    for _ in 0..<hz {precondition(share(0,0.2)==1)}
    for _ in 0..<hz {precondition(share(-45,0)==1)}
    precondition(share(-1,0)<0.8 && share(0,0)==1 && share(-0.1,0)==1)
    for i in 0..<hz {precondition(share(i%2==0 ? 5 : -5,0)==1)}
}

// Turn about room-up, including the shaft component. A fixed X test cannot
// distinguish a turn from the same turn over the top. Use the real filtered
// pointer and also keep non-pointer consumers on the old axes.
do {
func aim(_ version:Int,_ hz:Int,_ peak:Double,_ roll:Double,_ wx:Double,_ wy:Double,_ body:Bool=false,_ back:Double?=nil,_ gap:Bool=false,_ gain:Bool=true,_ forPointer:Bool=true)->(Int,Int){
 let f=filter(),o=f.orientation
 f.hasDirectPointerSmoothing=false
 o.enabled=true;o.strictGravity=true;o.hasGyroRotation=true;o.hasUpwardAim=true;o.upwardAimVersion=version;o.hasElevationGain=gain;o.senseZero = .zero
 let step=UInt32((1e6/Double(hz)).rounded()), dt=Double(step)/1e6
 var clock=UInt32(0);var x=0,y=0
 let p=Double.pi/180, c=cos(p*roll),s=sin(p*roll)
 typealias Vec=SIMD3<Double>
 func gravity(_ a:Double)->Vec {Vec(cos(a*p)*s, sin(a*p), cos(a*p)*c)}
 func tick(_ a:Double, _ rate:Vec,_ move:Bool=false){
    clock &+= step
    o.observeSense(micros:clock,acceleration:gravity(a),degreesPerSecond:rate)
    if move{
        let v=f.sample(rawX:Int((rate.z/0.00875).rounded()),rawY:Int((rate.x/0.00875).rounded()),microseconds:Int(step),held:false,resetState:false,pointerAim:forPointer)!
        x+=v.x;y+=v.y
    }
 }
 func still(_ a:Double){for _ in 0...hz/10 {tick(a,.zero)}}
 func swing(_ a:Double,_ b:Double){
   let n=Int(0.34/dt)
   for i in 1...n {tick(a+(b-a)*Double(i)/Double(n),Vec(c,0,-s)*((b-a)/dt/Double(n)))}
 }
 still(0);swing(0,peak)
 if gap {clock &+= 350_000;tick(peak,.zero)}
 still(peak)
 if let back {swing(peak,back);}
 let a=back ?? peak
 let rate=(body ? Vec(s,0,c):gravity(a))*wx+Vec(c,0,-s)*wy
 for _ in 0...hz/14 {tick(a,rate,true)}
 return (x,y)
}

for hz in [104,167,208,416] {
 for roll in [-150.0,-30,0,45,125] {
  for sign in [-1.0,1] {
   let speed=35*sign
   for peak in [80.0,95,100,130,145,160] {
    for gap in [false,true] {
     precondition(aim(0,hz,peak,roll,speed,speed,false,nil,gap)==aim(2,hz,peak,roll,speed,speed,false,nil,gap),"Latest restores V2 on both axes")
    }
    let h=aim(3,hz,peak,roll,speed,0)
    let v=aim(3,hz,peak,roll,0,speed)
    let side=aim(3,hz,peak,roll,speed,0,true)
    precondition(Double(h.0)*sign<0 && abs(h.1)<20,"room yaw")
    precondition(Double(v.1)*sign>0 && abs(v.0)<20,"pitch")
    precondition(Double(side.0)*sign<0,"body sweep")
    precondition(Double(aim(3,hz,peak,roll,speed,0,false,nil,true,false).0)*sign<0,"same pose after a gap without gain")
    let previous=aim(2,hz,peak,roll,speed,0)
    precondition(aim(3,hz,peak,roll,speed,0,false,nil,false,true,false)==previous,"gesture axes")
   }
   for target in [95.0,75,54,50,40,20] {
    precondition(Double(aim(3,hz,150,roll,speed,0,false,target).0)*sign<0,"return through the top")
   }
   for target in [-105.0,-85,0,45,75] {
    precondition(aim(3,hz,target,roll,speed,0)==aim(2,hz,target,roll,speed,0),"ordinary yaw unchanged")
   }
  }
 }
 // A high, over-centre pose before a gap and a rolled grip after it can
 // have almost identical gravity. V3 can keep that old heading indefinitely.
 for version in [0,1,2,3] {
    let o=filter().orientation
    o.enabled=true;o.strictGravity=true;o.hasGyroRotation=true;o.hasUpwardAim=true
    o.upwardAimVersion=version;o.hasElevationGain=false;o.senseZero = .zero
    let step=UInt32((1e6/Double(hz)).rounded())
    var now=UInt32(0)
    func sample(_ pitch:Double,_ roll:Double,_ speed:Double=0) {
        let p=pitch * .pi/180, r=roll * .pi/180
        now &+= step
        o.observeSense(micros:now,acceleration:SIMD3(cos(p)*sin(r),sin(p),cos(p)*cos(r)),degreesPerSecond:SIMD3(speed,0,0))
    }
    for _ in 0..<hz/5 {sample(0,0)}
    let n=hz/4
    for i in 1...n { sample(145*Double(i)/Double(n),0,145e6/Double(step)/Double(n)) }
    for _ in 0..<hz/5 {sample(145,0)}
    now &+= 700_000
    for _ in 0...hz {sample(30,175)}
    let x=o.project(x:-1,y:0,pointer:true).x
    let y=o.project(x:0,y:-1,pointer:true).y
    precondition(o.project(x:-1,y:0).x>0.95 && o.project(x:0,y:-1).y>0.95,"gesture axes follow gravity")
    precondition(version==3 ? (x < -0.95 && y < -0.95) : (x>0.95 && y>0.95),"pickup orientation")
 }
 precondition(aim(2,hz,100,0,35,0).0>0 && aim(2,hz,145,0,35,0,false,75).0>0,"V2 comparison")
}
}
