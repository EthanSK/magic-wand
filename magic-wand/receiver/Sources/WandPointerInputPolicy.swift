import Foundation

/// Ethan: the mouse moves only while his finger is on the touch pad.
/// Touch gates output; it never accumulates motion to replay on re-entry.
struct WandPointerInputPolicy {
    var requiresTouch = false
    var touchGateEnabled = true
    // Ethan's reversible normal-click/drag trial; older profiles keep contextual holds.
    // Written by GPT-6.1 Sol.
    var hasNativeMouseDrag = false
    /// Ethan: dragging should use the exact same movement as normal aiming.
    /// The current touch-pad mouse must not inherit the old one-third LOW gain.
    /// Other device/control profiles retain their deliberate held precision.
    func usesHeldPointerPrecision(mouseButtonDown: Bool) -> Bool {
        mouseButtonDown && !hasNativeMouseDrag
    }
    var hasVerticalInversion = false
    private(set) var touched: Bool?
    private(set) var touchedAt: Double?
    static let touchLifetime = 12.5 // The board repeats unchanged pin state every 10 seconds.

    mutating func resetTouch() { touched = nil; touchedAt = nil }
    @discardableResult mutating func observe(_ event: String, at now: Double) -> Bool {
        guard event.hasPrefix("in "), now.isFinite else { return false }
        let fields = event.dropFirst(3).split(separator: " ")
        let values = fields.filter { $0.hasPrefix("D4=") }
        guard values.count == 1 else { return false }
        let parts = values[0].dropFirst(3).split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[0] == "0" || parts[0] == "1", UInt32(parts[1]) != nil else { return false }
        touched = parts[0] == "1"; touchedAt = now
        return true
    }
    func allowsPointer(at now: Double) -> Bool {
        guard requiresTouch && touchGateEnabled else { return true }
        guard touched == true, let touchedAt, now >= touchedAt else { return false }
        return now - touchedAt <= Self.touchLifetime
    }
    func delta(x: Int, y: Int, at now: Double) -> (x: Int, y: Int)? {
        guard allowsPointer(at: now) else { return nil }
        return (x, hasVerticalInversion ? -y : y)
    }
}
