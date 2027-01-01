import Foundation
var powered=WandDeskSleep()
powered.setUSBPower(true)
for i in 0...900 {
    if i==3 {powered.reset()}
    precondition(powered.sample(parked:true,buttons:false,now:Double(i))==nil)
    precondition(!powered.sleeping && !powered.deepSleeping)
}
powered.setUSBPower(false)
for i in 901..<1501 {precondition(powered.sample(parked:true,buttons:false,now:Double(i))==nil)}
precondition(powered.sample(parked:true,buttons:false,now:1501)==true)
powered.setUSBPower(true)
precondition(!powered.sleeping && !powered.deepSleeping)
var sleep=WandDeskSleep()
precondition(sleep.sample(parked:false,buttons:false,now:99)==nil)
precondition(WandDeskSleep.seconds == 600)
for i in 0..<1200 {
    // Crossing the old one- and five-minute deadlines must leave pickup available.
    precondition(sleep.sample(parked:true,buttons:false,now:100+Double(i)*0.5)==nil)
    precondition(!sleep.sleeping && !sleep.deepSleeping)
}
precondition(sleep.sample(parked:true,buttons:false,now:700)==true)
precondition(sleep.sleeping && sleep.deepSleeping)
precondition(sleep.sample(parked:true,buttons:false,now:701)==nil)
precondition(sleep.sample(parked:false,buttons:false,now:702)==false)
precondition(!sleep.sleeping && !sleep.deepSleeping)
// Each break needs continuous positive evidence again. A button on the
// deadline itself must win. Another board cannot inherit time already earned.
for stop in [59,60,299,300,496,599,600] {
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
        for i in 0..<600 {
            precondition(sleep.sample(parked:true,buttons:false,now:next+Double(i))==nil)
            precondition(!sleep.sleeping && !sleep.deepSleeping)
        }
        precondition(sleep.sample(parked:true,buttons:false,now:next+600)==true)
        precondition(sleep.sleeping && sleep.deepSleeping)
        precondition(sleep.sample(parked:true,buttons:true,now:next+601)==false)
        precondition(!sleep.sleeping && !sleep.deepSleeping)
    }
}
sleep.reset()
// Existing detector at the real sleeping rate supplies the timer's evidence.
let rest=WandRestDetection();var now=1.0
var start: Double?
// The Sense reports one in eight 12.5 Hz readings. At that cadence
// the first qualifying report can arrive just after the deadline.
while !sleep.deepSleeping {
 _=rest.update(x:0,y:0,z:1.055,gyro:0,now:now,buttons:false,idle:true)
 if rest.parked && start == nil {start=now}
 _=sleep.sample(parked:rest.parked,buttons:false,now:now)
 precondition(now < 625)
 if let start { precondition(sleep.sleeping == (now-start >= 600)) }
 now+=0.64
}
precondition(rest.parked && sleep.sleeping && now-0.64-start! < 600.64)
for _ in 0..<2 {
 _=rest.update(x:0.2,y:0.1,z:1.0,gyro:2,now:now,buttons:false,idle:true);now+=0.64
}
precondition(!rest.parked)
precondition(sleep.sample(parked:rest.parked,buttons:false,now:now)==false)
// No blind band between four-sample rest confirmation and the time window.
for interval in [0.1,0.4,0.5,0.56,0.625,0.7,0.9] {
 let detector=WandRestDetection()
 for i in 0..<40 {_=detector.update(x:0,y:0,z:1.055,gyro:0,now:1+Double(i)*interval,buttons:false,idle:true)}
 precondition(detector.parked,"rest missed at interval \(interval)")
}
print("PASS single ten-minute desk sleep, pickup, held buttons, reset and real rest detector")
