import CoreGraphics

/// Ethan's "sum the net result" when input arrives late: combine only movement
/// already present in one transport delivery. Fresh input is never held for a
/// future report, timer or display tick. Raw classification still sees every
/// report in order; this stores one endpoint, never a history to play back.
/// — GPT-6.1 Sol
struct WandPointerCatchup {
    static let overdueSeconds = 0.025
    struct Movement {
        let from: CGPoint
        var target: CGPoint
        let buttons: Int
        var count: Int
    }
    private(set) var depth = 0
    private(set) var movement: Movement?
    var targetPoint: CGPoint? { movement?.target }
    var pending: Bool { movement != nil }

    mutating func begin() { depth += 1 }
    /// True ends the outermost existing delivery, so the caller must flush now.
    mutating func end() -> Bool { depth = max(0,depth-1); return depth == 0 }
    func accepts(sampleTime: Double?, now: Double) -> Bool {
        guard depth > 0, let sampleTime, sampleTime.isFinite, now.isFinite else { return false }
        return now-sampleTime > Self.overdueSeconds
    }
    /// `target` is clamped per original step, before combining, preserving edge
    /// behavior when an outward stroke reverses within a late batch.
    mutating func append(from: CGPoint, target: CGPoint, buttons: Int) {
        precondition(movement == nil || (movement!.target == from && movement!.buttons == buttons))
        if var value = movement { value.target=target; value.count += 1; movement=value }
        else { movement=Movement(from:from,target:target,buttons:buttons,count:1) }
    }
    mutating func take() -> Movement? { let value=movement; movement=nil; return value }
    mutating func cancel() { movement=nil }
}

/// Ethan's optional "every single point" comparison. Store only accepted
/// cursor destinations, never sensor input or actions. At double speed a late
/// burst can finish while new readings continue. A long pause isn't motion.
struct WandPointerPlayback {
    struct Step { let point:CGPoint; let due:Double }
    static let maximumCount=64, maximumWait=0.050
    private var steps=[Step]()
    private var previousSample:Double?
    private var previousDue=0.0
    private(set) var lastPosted:CGPoint?
    private(set) var buttons=0
    var pending:Bool { !steps.isEmpty }
    var nextDue:Double? { steps.first?.due }
    var target:CGPoint? { steps.last?.point }
    mutating func cancel(){self=Self()}

    /// Empty output means this step is waiting its turn. On overflow send
    /// the whole bounded batch now, in order, rather than dropping points.
    mutating func enqueue(from:CGPoint,to:CGPoint,sample:Double?,now:Double,buttons:Int)->[CGPoint] {
        if !pending {self.buttons=buttons;lastPosted=from}
        let timed=sample.flatMap{$0.isFinite ? $0:nil}
        let late=timed.map{now-$0>WandPointerCatchup.overdueSeconds} ?? false
        var due=now
        if (late || pending),let stamp=timed,let previous=previousSample,stamp>=previous {
            due=max(now,previousDue+min(0.008,max(0.001,(stamp-previous)*0.5)))
        } else if pending {due=max(now,previousDue)}
        previousSample=(late || pending) ? timed:nil
        previousDue=due
        steps.append(Step(point:to,due:due))
        if steps.count>=Self.maximumCount || due-now>Self.maximumWait {
            let batch=steps.map(\.point)
            cancel()
            return batch
        }
        return take(at:now)
    }
    mutating func take(at now:Double)->[CGPoint] {
        let count=steps.prefix(while:{$0.due<=now}).count
        guard count>0 else{return []}
        let batch=steps.prefix(count).map(\.point)
        lastPosted=batch.last
        steps.removeFirst(count)
        return batch
    }
}
