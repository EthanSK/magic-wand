// Swift main for native-slow-scroll.test.mjs: drive the production controller
// with inert angular inputs, without OS events or wand access. — GPT-6.1 Sol
import Foundation
var failures:[String]=[]
func check(_ ok:Bool,_ name:String){if !ok {failures.append(name)}}
for smoothing in [false,true] {
    for dt in [1.0/416,0.01,0.05] {
        for speed in [0.25,0.5,1.0,2.0,4.0] {
            for sign in [-1.0,1.0] {
                let hold=WandHeldScroll();hold.sustained.hasSmoothing=smoothing
                hold.begin(now:0,sustain:true)
                var time=0.0,total:Int64=0,firstDistance:Double?
                let duration=1.2/speed
                while time<duration {
                    time+=dt;hold.confirmHeld(now:time)
                    _=hold.sample(y:sign*speed,dt:dt,now:time)
                    let output=hold.continuation(now:time,pageUnitsPerLine:10)
                    total+=Int64(output.y)
                    if hold.hasScrollGesture && firstDistance==nil {firstDistance=speed*time}
                    check(output.x==0 && Double(output.y)*sign>=0,"slow stroke stays on chosen axis/direction")
                }
                let label="speed=\(sign*speed) dt=\(dt) smoothing=\(smoothing)"
                check(firstDistance != nil,"slow coherent travel recognized: "+label)
                if let distance=firstDistance {check(distance>=0.59 && distance<=0.6+speed*dt+0.001,"same distance threshold across speeds: "+label)}
                check(Double(total)*sign>0,"slow stroke emits page pixels: "+label)
                check(abs(hold.sustained.velocityY-hold.sustained.linesPerSecond(peak:speed)*sign)<1e-8,"slow rate follows unchanged speed curve: "+label)
                check(hold.sustained.summary.strokes==1,"steady slow movement cannot pump speed: "+label)
                _=hold.end(now:time)
                check(hold.continuation(now:time+0.02)==(0,0),"release stops slow scrolling")
            }
        }
    }
}
for smoothing in [false,true] {
    let scroll=WandSustainedScroll();scroll.hasSmoothing=smoothing
    // A balanced oscillation can travel far without coherent net displacement.
    for i in 0..<20_000 {
        let t=Double(i)*0.01
        scroll.sample(x:3*sin(2*Double.pi*9*t),y:2*cos(2*Double.pi*11*t),dt:0.01,now:t)
    }
    check(!scroll.started,"balanced tremor does not accumulate into slow scroll")
}
for smoothing in [false,true] {
    let hold=WandHeldScroll();hold.begin(now:0,sustain:true)
    hold.sustained.hasSmoothing=smoothing
    var time=0.0
    // Small deliberate steps separated by stationary readings still carry
    // distance. A quantized zero reading must not discard the earlier steps.
    for i in 0..<1000 {
        time+=0.01;hold.confirmHeld(now:time)
        _=hold.sample(x:0,y:i%2==0 ? 0.25:0,dt:0.01,now:time)
    }
    check(hold.sustained.velocityY>0,"slow motion separated by zero readings accumulates")
    let before=hold.sustained.velocityY
    for _ in 0..<400 {
        time+=0.01;hold.confirmHeld(now:time)
        _=hold.sample(y:0,dt:0.01,now:time)
    }
    check(hold.sustained.velocityY==before,"stillness preserves selected page speed")
    for _ in 0..<500 {
        time+=0.01;hold.confirmHeld(now:time)
        _=hold.sample(y:-0.5,dt:0.01,now:time)
    }
    check(hold.sustained.velocityY<0,"slow coherent reversal qualifies without a speed floor")
    let reverse=hold.sustained.velocityY
    check(hold.continuation(now:time+0.81)==(0,0),"stale held samples cannot sustain slow scroll")
    hold.begin(now:time+2,sustain:true)
    check(hold.sustained.velocityY==0 && reverse<0,"new hold cannot inherit slow scroll")
}
do {
    let scroll=WandSustainedScroll();scroll.hasSmoothing=false
    // A little lateral sensor noise must not turn a deliberate slow line into
    // either no scroll or a diagonal stroke.
    for i in 0..<500 {
        let t=Double(i)*0.01
        scroll.sample(x:0.1*sin(2*Double.pi*9*t),y:0.25,dt:0.01,now:t)
    }
    check(scroll.velocityX==0 && scroll.velocityY>0,"slow line tolerates small lateral tremor")
    let tap=WandHeldScroll();tap.begin(now:0,sustain:true)
    tap.confirmHeld(now:0.18)
    _=tap.sample(y:4,dt:0.05,now:0.18)
    check(tap.continuation(now:0.18)==(0,0),"slow motion cannot bypass tap/hold deadline")
    check(!tap.end(now:0.18),"short press keeps its ordinary click")
}
if failures.isEmpty {print("PASS: slow distance, cadence, direction, rate, tremor, no speed pumping and release")}
else {for name in failures.prefix(25){print("FAIL: "+name)};exit(1)}
