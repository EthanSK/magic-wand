import Foundation

/// Ethan's physical bottom-right key is D6 in the tested firmware-17 loom.
/// Its existing debounced input reports join the normal speech lane; D9 keeps
/// its old action. Neither key can release the other while both are held.
struct WandSenseSpeechButtons {
    var hasBottomRightKey = false
    private var wireDown = false, extraDown = false, outputDown = false
    private var level: Bool?, changes: UInt32?, receivedAt: Double?
    private var masked = true

    init(hasBottomRightKey: Bool = false) { self.hasBottomRightKey = hasBottomRightKey }

    mutating func wire(down: Bool) -> [Bool] {
        wireDown = down
        return update()
    }

    mutating func observe(_ event: String, at now: Double) -> [Bool] {
        guard hasBottomRightKey, event.hasPrefix("in "), now.isFinite,
              receivedAt.map({ now >= $0 }) ?? true else { return [] }
        let fields = event.dropFirst(3).split(separator: " ").filter { $0.hasPrefix("D6=") }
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
