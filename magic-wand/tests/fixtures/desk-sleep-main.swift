import Foundation
var sleep=WandDeskSleep()
precondition(sleep.sample(parked:false,buttons:false,now:99)==nil)
for i in 0..<600 {
    // Includes the former light-off boundary at 59, 60 and 61 seconds.
    precondition(sleep.sample(parked:true,buttons:false,now:100+Double(i)*0.5)==nil)
    precondition(!sleep.sleeping && !sleep.deepSleeping)
}
precondition(sleep.sample(parked:true,buttons:false,now:400)==true)
precondition(sleep.sleeping && sleep.deepSleeping)
precondition(sleep.sample(parked:true,buttons:false,now:401)==nil)
precondition(sleep.sample(parked:false,buttons:false,now:402)==false)
precondition(!sleep.sleeping && !sleep.deepSleeping)
// Each break needs continuous positive evidence again. A button on the
// deadline itself must win. Another board cannot inherit time already earned.
for stop in [59,60,299,300] {
    for activity in ["pickup","held","gap","clock","switch"] {
        sleep.reset()
        for i in 0..<stop {
            precondition(sleep.sample(parked:true,buttons:false,now:Double(i))==nil)
        }
        let t=Double(stop)
        switch activity {
        case "pickup": _=sleep.sample(parked:false,buttons:false,now:t)
        case "held": _=sleep.sample(parked:true,buttons:true,now:t)
        case "gap": _=sleep.sample(parked:true,buttons:false,now:.nan)
        case "clock": _=sleep.sample(parked:true,buttons:false,now:t-2)
        default: sleep.reset()
        }
        precondition(!sleep.sleeping && !sleep.deepSleeping)
        let next=t+(activity=="gap" ? 2 : 1)
        for i in 0..<300 {
            precondition(sleep.sample(parked:true,buttons:false,now:next+Double(i))==nil)
            precondition(!sleep.sleeping && !sleep.deepSleeping)
        }
        precondition(sleep.sample(parked:true,buttons:false,now:next+300)==true)
        precondition(sleep.sleeping && sleep.deepSleeping)
        precondition(sleep.sample(parked:true,buttons:true,now:next+301)==false)
        precondition(!sleep.sleeping && !sleep.deepSleeping)
    }
}
sleep.reset()
// Existing detector at the real sleeping rate supplies the timer's evidence.
let rest=WandRestDetection();var now=1.0
for _ in 0..<493 {
 _=rest.update(x:0,y:0,z:1.055,gyro:0,now:now,buttons:false,idle:true)
 _=sleep.sample(parked:rest.parked,buttons:false,now:now)
 now+=0.625
}
precondition(rest.parked && sleep.sleeping)
for _ in 0..<2 {
 _=rest.update(x:0.2,y:0.1,z:1.0,gyro:2,now:now,buttons:false,idle:true);now+=0.625
}
precondition(!rest.parked)
precondition(sleep.sample(parked:rest.parked,buttons:false,now:now)==false)
// No blind band between four-sample rest confirmation and the time window.
for interval in [0.1,0.4,0.5,0.56,0.625,0.7,0.9] {
 let detector=WandRestDetection()
 for i in 0..<40 {_=detector.update(x:0,y:0,z:1.055,gyro:0,now:1+Double(i)*interval,buttons:false,idle:true)}
 precondition(detector.parked,"rest missed at interval \(interval)")
}
print("PASS single five-minute desk sleep, pickup, held buttons, reset and real rest detector")
