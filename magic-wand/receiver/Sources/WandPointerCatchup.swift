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
