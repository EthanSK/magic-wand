import Foundation

/// Ethan's bottom-right key is D6 in firmware 17/18; the adopted next layout
/// moves it to D5 in firmware 19 to keep its joint clear of the clip. Firmware20
/// is the updater-compatibility build for the still-fitted D6 loom. — GPT-6.1 Sol
/// Its existing debounced input reports join the normal speech lane; D9 keeps
/// its old action. Neither key can release the other while both are held.
struct WandSenseSpeechButtons {
    enum Pin: String { case d5 = "D5", d6 = "D6" }
    let bottomRightPin: Pin
    var hasBottomRightKey = false
    private var wireDown = false, extraDown = false, outputDown = false
    private var level: Bool?, changes: UInt32?, receivedAt: Double?
    private var masked = true

    init(hasBottomRightKey: Bool = false, bottomRightPin: Pin = .d6) {
        self.hasBottomRightKey = hasBottomRightKey
        self.bottomRightPin = bottomRightPin
    }

    static func bottomRightPin(firmwareNumber: Int) -> Pin {
        // Firmware19 is the historical D5 image; the current D6 source also
        // remains D6 after its next ordinary version bump. Gemini 4 Neon review.
        firmwareNumber == 19 ? .d5 : .d6
    }

    mutating func wire(down: Bool) -> [Bool] {
        wireDown = down
        return update()
    }

    mutating func observe(_ event: String, at now: Double) -> [Bool] {
        guard hasBottomRightKey, event.hasPrefix("in "), now.isFinite,
              receivedAt.map({ now >= $0 }) ?? true else { return [] }
        let fields = event.dropFirst(3).split(separator: " ").filter { $0.hasPrefix(bottomRightPin.rawValue + "=") }
        guard fields.count == 1 else { return [] }
        let parts = fields[0].dropFirst(3).split(separator: ":", omittingEmptySubsequences: false)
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
