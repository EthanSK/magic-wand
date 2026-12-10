import Foundation
import CoreGraphics

/// Ethan approved an optional output trial with at most 3 ms intentional delay.
/// One latest segment, no sample queue or prediction. A 2 ms ramp leaves a 1 ms
/// timer allowance; retargeting never extends the original 3 ms expiry. Late
/// callbacks discard unfinished movement. Whole-count steps preserve relative
/// mouse deltas as well as the final location. — GPT-6.1 Sol
struct WandPointerInterpolation {
    static let tickSeconds = 0.001
    static let rampSeconds = 0.002
    static let maximumSeconds = 0.003

    private struct Segment {
        var from: CGPoint
        var target: CGPoint
        var last: CGPoint
        var started: Double
        var ends: Double
        var expires: Double
        var buttons: Int
    }
    private var segment: Segment?
    var pending: Bool { segment != nil }
    var lastPoint: CGPoint? { segment?.last }
    var targetPoint: CGPoint? { segment?.target }
    func expired(at now: Double) -> Bool { segment.map { now > $0.expires } ?? false }
    mutating func cancel() { segment = nil }

    mutating func enqueue(from: CGPoint, target: CGPoint, buttons: Int, now: Double) {
        guard now.isFinite, [from.x,from.y,target.x,target.y].allSatisfy({$0.isFinite}), from != target else { cancel(); return }
        let expiry = segment.map { min($0.expires, now + Self.maximumSeconds) } ?? now + Self.maximumSeconds
        guard expiry > now else { cancel(); return }
        segment = Segment(from:from,target:target,last:from,started:now,
                          ends:min(now + Self.rampSeconds,expiry),expires:expiry,buttons:buttons)
    }

    mutating func next(at now: Double, buttons: Int) -> CGPoint? {
        guard var value=segment else { return nil }
        guard now.isFinite, now >= value.started, now <= value.expires, buttons == value.buttons else { cancel(); return nil }
        let progress = min(1,max(0,(now-value.started)/max(0.000001,value.ends-value.started)))
        let point: CGPoint
        if progress >= 1 { point=value.target; segment=nil }
        else {
            point=CGPoint(x:value.from.x+((value.target.x-value.from.x)*progress).rounded(.towardZero),
                          y:value.from.y+((value.target.y-value.from.y)*progress).rounded(.towardZero))
            value.last=point;segment=value
        }
        return point
    }
}
