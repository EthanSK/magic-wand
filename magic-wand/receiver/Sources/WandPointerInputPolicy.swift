import Foundation

/// Ethan: the mouse moves only while his finger is on the touch pad.
/// Touch gates output; it never accumulates motion to replay on re-entry.
struct WandPointerInputPolicy {
    var requiresTouch = false
    var touchPin = "D4" {
        didSet { if oldValue != touchPin { resetTouch() } }
    }
    private var stampPrefix: String { "t" + touchPin.dropFirst() + "=" }
    var touchGateEnabled = true
    // Releasing a long hold parks the HUD. It stays at the last card while
    // the hand repositions, even for an untethered pointer or held-aim trial.
    var parkedHUD = false
    var touchAfterRelease = true
    // Ethan wants one target per movement. A selector left on screen by a
    // long hold owns the cursor until the session closes, even in the old
    // simultaneous-pointer trial. Use this at every asynchronous output too.
    func permitsPointer(hudOpen: Bool, operating: Bool, allowHeldPointer: Bool) -> Bool {
        guard hudOpen else { return true }
        if parkedHUD { return false }
        return !operating || (requiresTouch && allowHeldPointer)
    }
    func allowsHUDMotion(held:Bool, requireTouch:Bool, at now:Double) -> Bool {
        if parkedHUD && touchAfterRelease && !held && requiresTouch {return isTouching(at:now)}
        return !requireTouch || allowsPointer(at:now)
    }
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

    // Arrival still owns freshness. Only the tap recogniser uses relative board
    // time, independent of IMU delivery. Found and fixed by GPT-6.3 Astra.
    private var touchStamp: (count: UInt32, tick: UInt32)?
    private var elapsedMilliseconds: UInt64 = 0
    private(set) var touchEdgeTime: Double?
    private(set) var resetTouchGesture = false

    mutating func resetTouch() {
        touched = nil; touchedAt = nil; touchStamp = nil
        elapsedMilliseconds = 0; touchEdgeTime = nil; resetTouchGesture = true
    }
    @discardableResult mutating func observe(_ event: String, at now: Double) -> Bool {
        guard event.hasPrefix("in "), now.isFinite else { return false }
        let fields = event.dropFirst(3).split(separator: " ")
        let values = fields.filter { $0.hasPrefix(touchPin + "=") }
        guard values.count == 1 else { return false }
        let parts = values[0].dropFirst(touchPin.count+1).split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[0] == "0" || parts[0] == "1", let count = UInt32(parts[1]) else { return false }
        let level = parts[0] == "1"
        let stamps = fields.filter { $0.hasPrefix(stampPrefix) }
        touchEdgeTime = nil
        resetTouchGesture = false
        if stamps.isEmpty && touchStamp == nil {
            // Firmware through 25 has no edge clock. Keep its existing behaviour.
            if let touched, touched != level { touchEdgeTime = now }
        } else {
            guard stamps.count == 1, let tick = UInt32(stamps[0].dropFirst(stampPrefix.count)) else { return false }
            if let prior = touchStamp {
                let changes = count &- prior.count, delta = tick &- prior.tick
                if changes == 0 {
                    guard touched == level, tick == prior.tick else { return false }
                } else {
                    guard changes < 0x80000000, delta < 0x80000000 else { return false }
                    if changes == 1, touched != level, delta > 0 {
                        elapsedMilliseconds += UInt64(delta)
                        touchEdgeTime = Double(elapsedMilliseconds) / 1000
                    } else {
                        // A coalesced report is a new baseline, never invented taps.
                        resetTouchGesture = true
                    }
                }
            } else {
                resetTouchGesture = true
            }
            touchStamp = (count, tick)
        }
        touched = level; touchedAt = now
        return true
    }
    // The pad light follows physical contact, even when "Touch to move" is off.
    // A missing or stale pad report must never be taken as a deliberate lift.
    func confirmedLift(at now: Double) -> Bool {
        guard requiresTouch, touched == false, let touchedAt, now >= touchedAt else { return false }
        return now - touchedAt <= Self.touchLifetime
    }
    func isTouching(at now: Double) -> Bool {
        guard touched == true, let touchedAt, now >= touchedAt else { return false }
        return now - touchedAt <= Self.touchLifetime
    }
    func allowsPointer(at now: Double) -> Bool {
        !requiresTouch || !touchGateEnabled || isTouching(at: now)
    }
    func delta(x: Int, y: Int, at now: Double) -> (x: Int, y: Int)? {
        guard allowsPointer(at: now) else { return nil }
        return (x, hasVerticalInversion ? -y : y)
    }
}
