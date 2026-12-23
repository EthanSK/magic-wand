import Foundation

/// Ethan calls this the "last known time it was resting on the desk".
/// Observe a short burst after parking. Never adapt to someone's fine aim.
/// Device time measures stillness; host time independently bounds sensor power.
struct WandDeskCalibration {
    typealias Vector = SIMD3<Double>
    private struct Window {
        var first:Double?,last:Double?,count=0,weight=0.0
        var sum=Vector.zero,squares=Vector.zero,gravity=Vector.zero,gravitySquares=Vector.zero
        mutating func add(_ a:Vector,_ g:Vector,at time:Double,weight n:Double) {
            if first == nil {first=time}
            last=time;count+=1;weight+=n
            sum+=g*n;squares+=g*g*n;gravity+=a*n;gravitySquares+=a*a*n
        }
        var mean:Vector {sum/weight}
        var pose:Vector {gravity/weight}
        var span:Double {(last ?? 0)-(first ?? 0)}
        var stationary:Bool {
            guard count>=12,span>0.8 else{return false}
            let variance=squares/weight-mean*mean
            let noise=gravitySquares/weight-pose*pose
            return variance.max()<0.16*0.16 && noise.sum()<0.014*0.014
        }
    }
    private var first=Window(),second=Window()
    private var began:Double?,lastArrival:Double?,lastReading:Double?
    private var nextAttempt = -Double.infinity
    // Only acknowledge a fresh, accepted desk measurement. The same
    // WAND_CALIBRATED message also arrives from boot and profile restores.
    private var pending:Vector?
    private(set) var result:String?
    mutating func expect(_ raw:Vector) {
        pending=raw
        result=nil
    }
    mutating func acknowledge(_ raw:Vector,previous:Vector?,saved:Bool)->Bool {
        guard let pending else{return false}
        self.pending=nil
        guard pending==raw else{return false}
        guard saved else{result="Calibration in use · Not saved";return false}
        let changed=previous.map{let d=raw-$0;return (d*d).max()>1e-18} ?? true
        result=changed ? "Calibrated" : "Calibration unchanged"
        return changed
    }
    private var checked=false
    private var retryDelay=12.0
    private(set) var sampling=false
    private(set) var phase="waiting"
    mutating func cancel(rearm:Bool=true) {
        sampling=false;began=nil;lastReading=nil;lastArrival=nil
        pending=nil;result=nil
        first=Window();second=Window()
        if rearm {checked=false;phase="waiting";nextAttempt = -.infinity;retryDelay=12}
    }
    // Do not wake the gyro again after an unrelated key press or dictation
    // while parked. A pickup, disconnect or explicit reset rearms the check.
    mutating func interrupt(parked:Bool) {
        if !parked {cancel();return}
        if sampling {cancel(rearm:false);phase="waiting"}
    }
    mutating func timeout(at now:Double) {
        cancel(rearm:false);phase="retry";nextAttempt=now+retryDelay
        retryDelay=min(60,2*retryDelay)
    }

    /// No known zero yet? The old IMU desk detector needs a calibrated gyro.
    /// In that case use two independent, longer quiet halves with no contact.
    /// All accelerations are in g and rates in degrees per second.
    mutating func observe(now:Double,time:Double,eligible:Bool,parked:Bool,
                          gravity a:Vector?,rate g:Vector?,samples:Int,previous:Vector?) -> Vector? {
        guard eligible,parked || previous==nil,now.isFinite,time.isFinite else{cancel();return nil}
        guard !checked,now>=nextAttempt else{return nil}
        if !sampling {
            sampling=true;phase="checking";began=now;result=nil
            return nil
        }
        guard let began,now>=began,now-began<6 else{timeout(at:now);return nil}
        // Ignore the sensor power transition and the first stale readings.
        guard now-began>=0.35 else{return nil}
        guard let a,let g else {
            if lastReading != nil {timeout(at:now)}
            return nil
        }
        guard (1...255).contains(samples),abs((a*a).sum()-1)<0.13,
              (g*g).max()<=64, now-time <= 0.15, time-now <= 0.05,
              lastReading.map({time>$0 && time-$0<0.16}) ?? true,
              lastArrival.map({now >= $0 && now-$0<0.20}) ?? true else{timeout(at:now);return nil}
        lastReading=time;lastArrival=now
        let half = previous==nil ? 1.75:1.1
        if first.span<half {first.add(a,g,at:time,weight:Double(samples));return nil}
        second.add(a,g,at:time,weight:Double(samples))
        guard second.span>=half else{return nil}
        let shift=first.pose-second.pose,drift=first.mean-second.mean
        guard first.stationary,second.stationary,(shift*shift).sum()<0.004*0.004,
              (drift*drift).max()<0.06*0.06 else{timeout(at:now);return nil}
        let result=(first.sum+second.sum)/(first.weight+second.weight)
        // Never replace a good zero with a turn around gravity. A large
        // disagreement requires another rest, not a series of small steps.
        if let previous,((result-previous)*(result-previous)).max()>0.45*0.45 {
            cancel(rearm:false);checked=true;phase="mismatch";return nil
        }
        cancel(rearm:false);checked=true;phase="checked"
        return result
    }
}
