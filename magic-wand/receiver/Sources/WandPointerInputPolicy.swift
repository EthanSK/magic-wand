import Foundation

/// Ethan: the mouse moves only while his finger is on the touch pad.
/// Touch gates output; it never accumulates motion to replay on re-entry.
struct WandPointerInputPolicy {
    var requiresTouch = false
    var jolts = WandScreenJolts()
    var touchPin = "D4" {
        didSet { if oldValue != touchPin { resetTouch() } }
    }
    private var stampPrefix: String { "t" + touchPin.dropFirst() + "=" }
    var touchGateEnabled = true
    // Releasing a long hold parks the HUD. It stays at the last card while
    // the hand repositions, even for an untethered pointer or held-aim trial.
    // Ethan wants to keep choosing after e.g. Copy / Paste. The HUD owner
    // confirms what was released. A centre release still waits for touch.
    var resumesSelection = false
    var parkedHUD = false { didSet { resumesSelection=false } }
    var touchAfterRelease = false
    // In the Stay-open HUD, touching to aim and clicking to select are one
    // interaction. Switching it off leaves the physical HUD keys in charge.
    // Keeping the desktop pointer still is independent of this choice. — GPT-6.3 Astra
    var usesStayOpenControls: Bool { parkedHUD && touchAfterRelease }
    // Ethan wants one target per movement. A selector left on screen by a
    // long hold owns the cursor until the session closes, even in the old
    // simultaneous-pointer trial. Use this at every asynchronous output too.
    func permitsPointer(hudOpen: Bool, operating: Bool, allowHeldPointer: Bool) -> Bool {
        guard hudOpen else { return true }
        if parkedHUD { return false }
        return !operating || (requiresTouch && allowHeldPointer)
    }
    func allowsHUDMotion(held:Bool, requireTouch:Bool, at now:Double) -> Bool {
        if usesStayOpenControls && !resumesSelection && !held && requiresTouch {return isTouching(at:now)}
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
        jolts.reset()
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
        if resetTouchGesture { jolts.reset() }
        else if touchEdgeTime != nil { jolts.edge(pressing:level,at:now) }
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

/// Ethan calls the small dip on a tap and upward kick on release a "jolt".
/// Use screen coordinates AFTER projection and inversion. Only actual edges
/// count. Never look ahead, undo a posted move, delay mouse-up or queue travel.
/// The short press window and release window overlap the usual click guards.
/// Do not add a pre-roll delay to make this look smoother without explicit approval.
struct WandScreenJolts {
    var enabled=false {didSet { if oldValue != enabled {reset()} }}
    private var start: Double?
    private var pressing=false
    private var distance=0.0
    private var firstMove: Double?
    private(set) var ignored=0
    var armed:Bool { start != nil }
    mutating func reset() { start=nil;firstMove=nil;distance=0 }
    mutating func edge(pressing:Bool,at now:Double) {
        reset()
        guard enabled,now.isFinite else{return}
        self.pressing=pressing;start=now
    }
    mutating func allows(x:Int,y:Int,at now:Double)->Bool {
        guard let start else{return true}
        // Small screen-vertical kicks only. A clear stroke, a reversal or
        // sideways motion immediately ends this guard, even inside its window.
        guard now>=start,now-start < (pressing ? 0.035:0.120) else {reset();return true}
        if x==0 && y==0 {return true}
        let vertical=Double(y)*(pressing ? 1 : -1)
        // A release kick can lean left or right. Give a straight-up kick
        // the full eight points and taper to zero at 45° (cosine of twice
        // the angle). At 30° only four points qualify. This changes how
        // much we reject, never the direction or speed of accepted steps.
        // Keep the shorter downward tap check unchanged. — GPT-6.3 Astra
        let side=abs(Double(x))
        guard vertical > side*(pressing ? 1.5 : 1) else {reset();return true}
        let length=hypot(side,vertical)
        let share=pressing ? 1 : (vertical*vertical-side*side)/(length*length)
        distance+=length/share
        if firstMove==nil {firstMove=now}
        guard distance<=8,now-(firstMove ?? now)<0.016 else {reset();return true}
        ignored &+= 1
        return false
    }
}
