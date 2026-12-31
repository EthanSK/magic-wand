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
    // Ethan calls a long hold followed by release the Stay-open HUD.
    // Its lifetime and who owns touch are separate. Switching the feature
    // off must give back BOTH normal clicks and desktop movement. Never
    // infer ownership just because the menu is still visible.
    var resumesSelection = false
    var parkedHUD = false { didSet {
        resumesSelection=false
        steeringCurrentApp=false
        lastHoldProof=nil
    } }
    var touchAfterRelease = false
    var usesStayOpenControls: Bool { parkedHUD && touchAfterRelease }
    // Keep held shortcuts separate. The same decision also guards queued
    // movement, so enabling HUD control can't let an old pointer step out.
    func permitsPointer(hudOpen: Bool, operating: Bool, allowHeldPointer: Bool) -> Bool {
        guard hudOpen else { return true }
        if usesStayOpenControls { return false }
        return !operating || (requiresTouch && allowHeldPointer)
    }
    // Ethan rests a thumb on the pad to move his wrist without moving his
    // selection. Touch-to-aim and the older parked controls keep their ownership.
    // Ethan's middle + left shortcut owns aim until its virtual button
    // comes up. Lifting or resting the thumb is part of that same grip.
    var steeringCurrentApp=false
    private var lastHoldProof:Double?
    // Agentic Mouse expires a held selection after one second without input.
    // Only real NAV samples renew a paused hold. Never replay a position.
    mutating func renewPausedHold(at now:Double) -> Bool {
        guard let lastHoldProof else {self.lastHoldProof=now;return false}
        guard now-lastHoldProof>=0.25 else{return false}
        self.lastHoldProof=now
        return true
    }
    var pauseHUDOnTouch = false
    var pauseReviewOnTouch = false
    func pausesHUD(held:Bool, requireTouch:Bool) -> Bool {
        requiresTouch && pauseHUDOnTouch && !requireTouch && !(held && steeringCurrentApp) && (held || !usesStayOpenControls)
    }
    func pausesCircles(usingAxes:Bool) -> Bool {
        requiresTouch && pauseReviewOnTouch && !usingAxes
    }
    func allowsHUDMotion(held:Bool, requireTouch:Bool, at now:Double) -> Bool {
        if pausesHUD(held:held,requireTouch:requireTouch) { return touched != true }
        if usesStayOpenControls && !resumesSelection && !held && requiresTouch {return isTouching(at:now)}
        return !requireTouch || allowsPointer(at:now)
    }
    // Ethan's reversible normal-click/drag trial; older profiles keep contextual holds.
    // Written by GPT-6.1 Sol.
    var hasNativeMouseDrag = false
    // A visible wheel is not a mouse mode. Ethan lost double clicks because the
    // parked HUD fell through to the old single-click path on every edge.
    // Keep native click counts, tap-then-drag, aiming and scroll together.
    func nativeMouseOwnsButton(hudOpen: Bool, operating: Bool) -> Bool {
        hasNativeMouseDrag && (!hudOpen || (!operating && !usesStayOpenControls))
    }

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
    // Release comparison only. Keep the press edge independent.
    var releaseVersion=0 {didSet {if oldValue != releaseVersion {reset()}}}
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
        // A reversal or sideways stroke ends this check immediately. The
        // edge window is just where a kick may begin, never a timed freeze.
        guard now>=start,now-start < (pressing ? 0.035:0.120) else {reset();return true}
        if x==0 && y==0 {return true}
        let vertical=Double(y)*(pressing ? 1 : -1)
        // A hard tap can jump farther than eight points in one report.
        // Ethan wants even that flick rejected. Taper the existing 16 ms
        // burst by angle instead of letting a large distance bypass it.
        // Straight up gets all 16 ms, 30 degrees gets 8, 45 gets none.
        let side=abs(Double(x))
        let legacy = !pressing && (releaseVersion==1 || releaseVersion==2)
        guard vertical > side*(pressing || releaseVersion==1 ? 1.5 : 1) else {reset();return true}
        if legacy {
            // V1 counts eight points. V2 spends the same budget faster off-axis.
            let length=hypot(side,vertical)
            let weight=releaseVersion==1 ? 1 : (vertical*vertical-side*side)/(length*length)
            distance+=length/weight
            guard distance<=8 else {reset();return true}
        }
        let share=pressing || legacy ? 1 : (vertical*vertical-side*side)/(vertical*vertical+side*side)
        if firstMove==nil {firstMove=now}
        guard now-(firstMove ?? now)<0.016*share else {reset();return true}
        ignored &+= 1
        return false
    }
}
