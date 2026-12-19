import Foundation

/// Ethan's bottom-right key is D6 in firmware 17/18; the adopted next layout
/// moves it to D5 in firmware 19 to keep its joint clear of the clip. Firmware20
/// is the updater-compatibility build for the still-fitted D6 loom. — GPT-6.1 Sol
/// Firmware 28 moves bottom right to D9. The top-left channel stays independent.
/// Older layouts retain their existing wire speech channel. — GPT-6.1 Sol
struct WandSenseSpeechButtons {
    enum Pin: String { case d5 = "D5", d6 = "D6", d9 = "D9" }
    let bottomRightPin: Pin
    var hasBottomRightKey = false
    var hasWireSpeech: Bool { !hasBottomRightKey || bottomRightPin == .d5 }
    private var wireDown = false, extraDown = false, outputDown = false
    private var level: Bool?, changes: UInt32?, receivedAt: Double?
    private var masked = true

    init(hasBottomRightKey: Bool = false, bottomRightPin: Pin = .d6) {
        self.hasBottomRightKey = hasBottomRightKey
        self.bottomRightPin = bottomRightPin
    }

    static func bottomRightPin(firmwareNumber: Int) -> Pin {
        // Select the reported right-hand switch from the same wiring map as the HUD.
        WandSenseControlRoles.reportedKeyPin(firmware:firmwareNumber).flatMap(Pin.init(rawValue:)) ?? .d6
    }

    mutating func wire(down: Bool) -> [Bool] {
        guard hasWireSpeech else { return [] }
        wireDown = down
        return update()
    }

    mutating func observe(_ event: String, at now: Double) -> [Bool] {
        guard hasBottomRightKey else{return []}
        return observePin(bottomRightPin.rawValue, event, at:now)
    }

    // The right keys have separate switch counters. Each instance tracks its own
    // baseline, masked startup press and short pulses on the same report.
    mutating func observePin(_ pin:String, _ event:String, at now:Double) -> [Bool] {
        guard event.hasPrefix("in "), now.isFinite,
              receivedAt.map({ now >= $0 }) ?? true else { return [] }
        let fields = event.dropFirst(3).split(separator: " ").filter { $0.hasPrefix(pin + "=") }
        guard fields.count == 1 else { return [] }
        let parts = fields[0].dropFirst(pin.count+1).split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[0] == "0" || parts[0] == "1", let count = UInt32(parts[1]) else { return [] }
        let high = parts[0] == "1"
        guard let previousLevel = level, let previousCount = changes else {
            level = high; changes = count; receivedAt = now; masked = !high
            return [] // Startup/reconnect levels are never a new press.
        }
        let delta = count &- previousCount
        guard delta < 0x8000_0000, (delta % 2 == 0) == (high == previousLevel) else { return [] }
        let live = receivedAt.map { now - $0 <= WandSenseSession.liveGap } ?? false
        level = high; changes = count; receivedAt = now
        if masked {
            if high { masked = false }
            return []
        }
        // Like the ordinary wire channels, recover at most one fully observed
        // short pulse during continuous delivery. Never replay a stale backlog.
        if delta == 2, high, previousLevel, live {
            extraDown = true
            let press = update()
            extraDown = false
            return press + update()
        }
        extraDown = !high
        return update()
    }

    private mutating func update() -> [Bool] {
        let down = wireDown || extraDown
        guard down != outputDown else { return [] }
        outputDown = down
        return [down]
    }
}

/// Ethan's optional full role swap (2026-12-11), OFF by default.
/// The firmware's three historical channels remain electrical identities. Map
/// them once, before the canonical virtual controls, so every HUD gesture and
/// light follows the same role. The top-left wire channel never triggers speech.
struct WandSenseRoleRouter {
    let firmware: Int
    var hasSwappedControls = false
    private var sourceMask = 0, reportedDown = false
    private var appKey = WandSenseSpeechButtons()
    private var reportedKey: WandSenseSpeechButtons
    private(set) var eventTime: Double?
    var hasReplacementKeys: Bool {firmware >= WandSenseControlRoles.minimumFirmware}
    var hudPin: String? {WandSenseControlRoles.pin("hud",firmware:firmware,swapped:hasSwappedControls)}
    var speechPin: String? {WandSenseControlRoles.pin("speech",firmware:firmware,swapped:hasSwappedControls)}
    var circleDown:Bool {
        guard hasReplacementKeys else{return false}
        let pin=WandSenseControlRoles.pin("circleScreenshot",firmware:firmware)
        return sourceMask & WandSenseButtons.sourceBit(pin:pin,firmware:firmware) != 0
    }
    var hasHeldControls: Bool {sourceMask & WandSenseButtons.hudButton != 0 || reportedDown}
    init(firmware: Int = 0, swapped: Bool = false) {
        self.firmware=firmware
        hasSwappedControls=swapped
        let pin=WandSenseControlRoles.reportedKeyPin(firmware:firmware)
        reportedKey=WandSenseSpeechButtons(hasBottomRightKey:pin != nil,
            bottomRightPin:WandSenseSpeechButtons.bottomRightPin(firmwareNumber:firmware))
    }
    private var mask: Int {
        guard hasReplacementKeys else{return sourceMask}
        func down(_ pin:String?) -> Bool {
            let source=WandSenseButtons.sourceBit(pin:pin,firmware:firmware)
            return source == 0 ? reportedDown:sourceMask & source != 0
        }
        return sourceMask & WandSenseButtons.mouseButton |
            (down(speechPin) ? WandSenseButtons.speechButton:0) |
            (down(hudPin) ? WandSenseButtons.hudButton:0)
    }
    mutating func frame(_ legacyMask: Int) -> Int {sourceMask=legacyMask;return mask}
    // Ethan's top-right shortcut opens the current app HUD on the down
    // edge. It never joins the HUD button's double-click or hold recogniser.
    mutating func appHUDPress(_ text:String, at now:Double) -> Bool {
        guard let pin=WandSenseControlRoles.pin("appHUD",firmware:firmware) else{return false}
        let pressed=appKey.observePin(pin,text,at:now).contains(true)
        return pressed && sourceMask==0 && !reportedDown
    }
    mutating func observe(_ text: String, at now: Double) -> [Int] {
        guard hasReplacementKeys else{return []}
        return reportedKey.observe(text,at:now).map {down in
            reportedDown=down;eventTime=now;return mask
        }
    }
}
