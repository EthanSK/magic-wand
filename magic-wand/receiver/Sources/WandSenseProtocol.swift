import Foundation

// Sense wire protocol "wand-sense-1" (device/sense/wand_sense/wand_sense.ino).
// Pure parsing and state; no transport, timers or native input here.
//
// Device lines (each preceded by a newline for framing recovery):
//   I{json}  identity: protocol, firmware, id, gyroDpsPerLsb, accelGPerLsb, odr, wake
//   S seq,us,buttons,pressD8,pressD9,pressD10,imuFlags,ax,ay,az,gx,gy,gz[,count,firstUs]
//     count > 1: the board merged readings the radio could not take at once;
//     gx..gz are their mean, firstUs the first reading's time (firmware d+).
//   V millivolts,charging
//   E text   firmware event (logged only)
// Host commands: ? identity, H heartbeat, Lrrggbb light, M0/M1/M2 sensor, Z idle sleep, ZM manual sleep, WD rest probe, X end.
//
// Wire channel names stay the dashboard's legacy wand-v1 keys: thumb=D8,
// index=D9, middle=D10. They are compatibility aliases for the wire channels
// and do NOT name fingers or buttons. Ethan's assembled wand: D10 = button 1,
// left = HUD button (HUD/review), D8 = button 2, centre = mouse button, D9 =
// button 3, right = speech button. Physical check — 2026-10-29. The buttons
// were formerly called Middle, Bottom and Top (renamed 2026-10-30).

struct WandSenseInfo: Equatable {
    static let protocolName = "wand-sense-1"
    let firmware: String
    let id: String
    let gyroDpsPerLsb: Double
    let accelGPerLsb: Double
    let odr: Double
    let wake: Bool
    /// False when the board's built-in IMU did not start: buttons still work,
    /// pointing does not. The receiver reports it instead of implying motion.
    var motion = true
    /// Firmware13 supports reversible, verified runtime IMU-rate experiments.
    var rateControl = false
    /// Wireless update support from firmware 6 on (WandSenseUpdate.swift).
    var update = WandSenseUpdateSupport.none
    static func parse(_ json: String) -> WandSenseInfo? {
        guard json.utf8.count <= 512, let data = json.data(using: .utf8),
              let v = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let wireProtocol = v["protocol"] as? String,
              let firmware = v["firmware"] as? String, firmware.count <= 48,
              let id = v["id"] as? String, id.count == 16, id.allSatisfy({ $0.isHexDigit }),
              let gyro = (v["gyroDpsPerLsb"] as? NSNumber)?.doubleValue, gyro > 0, gyro < 1,
              let accel = (v["accelGPerLsb"] as? NSNumber)?.doubleValue, accel > 0, accel < 0.01 else { return nil }
        let odr = (v["odr"] as? NSNumber)?.doubleValue ?? 104
        var info = WandSenseInfo(firmware: firmware, id: id.lowercased(), gyroDpsPerLsb: gyro, accelGPerLsb: accel,
                                 odr: odr, wake: v["wake"] as? Bool ?? false)
        info.motion = v["imu"] as? Bool ?? false
        info.rateControl = v["rateControl"] as? Bool ?? false
        info.update = .parse(v)
        // Old Receivers must never interpret a physical D number as a fixed role.
        let flexible = (info.update.firmwareNumber ?? 0) >= WandSenseControlRoles.flexibleFirmware
        guard wireProtocol == (flexible ? "wand-sense-2" : protocolName) else {return nil}
        return info
    }
}

struct WandSenseFrame: Equatable {
    let seq: UInt32
    let micros: UInt32
    /// Physical channels: bit0 D8, bit1 D9, bit2 D10 (pressed = 1).
    let wire: Int
    let presses: [UInt32]
    let accel: [Int]?
    let gyro: [Int]?
    /// Readings represented: 1, or several merged while the radio was busy.
    var count = 1
    var firstMicros: UInt32?
    static func parse(_ body: Substring) -> WandSenseFrame? {
        let f = body.split(separator: ",", omittingEmptySubsequences: false)
        guard f.count == 13 || f.count == 15, let seq = UInt32(f[0]), let us = UInt32(f[1]), let wire = Int(f[2]), (0...7).contains(wire),
              let p0 = UInt32(f[3]), let p1 = UInt32(f[4]), let p2 = UInt32(f[5]), let flags = Int(f[6]), (0...3).contains(flags) else { return nil }
        let axes = f[7...12].compactMap { Int($0) }
        guard axes.count == 6, axes.allSatisfy({ (-32768...32767).contains($0) }) else { return nil }
        var frame = WandSenseFrame(seq: seq, micros: us, wire: wire, presses: [p0, p1, p2],
                     accel: flags & 1 != 0 ? Array(axes[0...2]) : nil, gyro: flags & 2 != 0 ? Array(axes[3...5]) : nil)
        if f.count == 15 {
            guard let count = Int(f[13]), (1...255).contains(count), let first = UInt32(f[14]), us &- first < 5_000_000 else { return nil }
            frame.count = count; frame.firstMicros = count > 1 ? first : nil
        }
        return frame
    }
}

enum WandSenseLine: Equatable {
    case info(WandSenseInfo), frame(WandSenseFrame), battery(millivolts: Int, charging: Bool), event(String)
    case update(WandSenseUpdateReply)
    static func parse(_ raw: String) -> WandSenseLine? {
        let line = raw.trimmingCharacters(in: CharacterSet(charactersIn: "\r\n "))
        guard let head = line.first, line.utf8.count <= 600 else { return nil }
        let body = line.dropFirst()
        switch head {
        case "I": return WandSenseInfo.parse(String(body)).map { .info($0) }
        case "S": return WandSenseFrame.parse(body).map { .frame($0) }
        case "V":
            let f = body.split(separator: ",")
            guard f.count == 2, let mv = Int(f[0]), (0...6000).contains(mv), f[1] == "0" || f[1] == "1" else { return nil }
            return .battery(millivolts: mv, charging: f[1] == "1")
        case "E": return .event(String(body.prefix(body.hasPrefix("in ") ? 240 : 80)))
        case "U": return WandSenseUpdateReply.parse(body).map { .update($0) }
        default: return nil
        }
    }
}

/// The same single-cell estimate for the selected Wand, spare and history.
/// Never copy a sample into a different board or refresh its date on a poll.
struct WandSenseBattery {
    let millivolts:Int, charging:Bool, measured:Date
    init?(_ mv:Int, charging:Bool, measured:Date=Date()) {
        guard (2500...4500).contains(mv) else{return nil}
        millivolts=mv;self.charging=charging;self.measured=measured
    }
    var volts:Double {Double(millivolts)/1000}
    var percent:Int {Int(max(0,min(100,((volts-3.3)/0.85*100).rounded())))}
    func label(live:Bool, now:Date=Date())->String {
        let age=now.timeIntervalSince(measured)
        guard age>=0 else{return "Battery unknown"}
        let charge="≈\(percent)%" + (charging ? " · charging" : "")
        if live && age<=15 {return charge}
        let ago=age<60 ? "\(Int(age))s" : age<3600 ? "\(Int(age/60))m" :
            age<86400 ? "\(Int(age/3600))h" : "\(Int(age/86400))d"
        return "Last \(charge) · \(ago) ago"
    }
}

/// USB power and the charging LED are separate. Full batteries and a
/// power-only cable still count. Older boards can only report charging.
enum WandSensePower {
    static let vbusFirmware = 33
    static func supplied(_ line:WandSenseLine, firmware:Int, wired:Bool) -> Bool? {
        switch line {
        case .event(let report) where firmware >= vbusFirmware:
            guard report == "vbus 0" || report == "vbus 1" else{return nil}
            return wired || report == "vbus 1"
        case .battery(_,let charging) where firmware < vbusFirmware:
            return wired || charging
        default:return nil
        }
    }
    static func standby(manual:Bool, firmware:Int) -> String {
        manual && firmware >= vbusFirmware ? "ZM" : WandSenseCommand.sleep
    }
}

enum WandSenseCommand {
    static let identify = "?", heartbeat = "H", sleep = "Z", end = "X"
    static func ending(restarting: Bool) -> String { restarting ? "XU" : end }
    static func sensor(_ mode: Int) -> String { "M" + String(max(0, min(2, mode))) }
    static func light(_ rgb: (UInt8, UInt8, UInt8)) -> String { String(format: "L%02x%02x%02x", rgb.0, rgb.1, rgb.2) }
}

/// Wire channel to canonical control. Logical mask: mouse button 1, HUD button 2,
/// speech button 4, the Puck's own @IMU mask (D1 MOVE, D2 HUD, D30 STT).
enum WandSenseButtons {
    // Previously bottom, middle and top (Ethan renamed the buttons, 2026-10-30).
    static let mouseButton = 1, hudButton = 2, speechButton = 4
    /// D8 mouse button, D9 speech button, D10 HUD button (Ethan's assembled wiring).
    static let wireToLogical = [mouseButton, speechButton, hudButton]
    static func logical(_ wire: Int) -> Int {
        (0..<3).reduce(0) { wire & (1 << $1) != 0 ? $0 | wireToLogical[$1] : $0 }
    }
    /// Electrical identity of the unchanged firmware lanes, independent of role.
    static func sourceBit(pin: String?, firmware: Int) -> Int {
        // The wire aliases are stable across moves to different physical pins.
        if firmware >= WandSenseControlRoles.directFirmware {
            if pin == WandSenseControlRoles.directMouse { return mouseButton }
            if pin == WandSenseControlRoles.pin("circleScreenshot", firmware: firmware) { return speechButton }
            if pin == WandSenseControlRoles.pin("hud", firmware: firmware) { return hudButton }
            return 0
        }
        switch pin {
        case firmware >= 15 ? "D0" : firmware >= 14 ? "D6" : "D8": return mouseButton
        case "D9": return speechButton
        case firmware >= 17 ? "D2" : "D10": return hudButton
        default: return 0 // Other reported pins use their own raw edge stream.
        }
    }
}

// BEGIN GENERATED SENSE CONTROL ROLES
// Generated from wand.json roles and replacement-keys.json electrical identities.
enum WandSenseControlRoles {
    static let minimumFirmware = 17
    static let rolePositions = ["speech":"bottom-right", "hud":"bottom-left", "circleScreenshot":"top-left", "appHUD":"top-right"]
    static let previousContacts = ("D0", "D7")
    static let flexibleFirmware = 31
    static let directFirmware = 28
    static let twoKeyFirmware = 29
    static let directMouse = "D2", directTouch = "D0"
    static let mouseRest = 0
    static func pin(_ requestedRole: String, firmware: Int, swapped: Bool = false) -> String? {
        guard firmware >= minimumFirmware else {return nil}
        let role = swapped ? (requestedRole == "hud" ? "speech" : requestedRole == "speech" ? "hud" : requestedRole):requestedRole
        if firmware >= directFirmware {
            switch role {
            case "speech": return firmware >= twoKeyFirmware ? "D7" : "D9"
            case "hud": return firmware >= twoKeyFirmware ? "D9" : "D7"
            case "circleScreenshot": return firmware >= twoKeyFirmware ? "D6" : "D8"
            case "appHUD": return firmware >= twoKeyFirmware ? "D8" : "D6"
            default: return nil
            }
        }
        if firmware == 19 && role == "speech" {return "D5"}
        switch role {
        case "speech": return "D6"
        case "hud": return "D2"
        case "circleScreenshot": return "D9"
        case "appHUD": return "D8"
        default: return nil
        }
    }
    static func reportedKeyPin(firmware: Int) -> String? {
        guard firmware >= minimumFirmware else {return nil}
        if firmware >= directFirmware {return pin("speech",firmware:firmware)}
        return firmware == 19 ? "D5" : ("D6")
    }
    static func checkInputs(firmware: Int) -> [(pin:String,label:String,rest:Int)] {
        if firmware >= directFirmware {
            return [
                (pin("circleScreenshot", firmware: firmware)!, "Top Left", 1),
                (pin("appHUD", firmware: firmware)!, "Top Right", 1),
                (pin("hud", firmware: firmware)!, "Bottom Left", 1),
                (pin("speech", firmware: firmware)!, "Bottom Right", 1),
                (directMouse, "Mouse button", mouseRest),
                (directTouch, "Touch pad", 0)
            ]
        }
        var inputs: [(pin:String,label:String,rest:Int)] = [
            ("D9", "Top Left", 1),
            ("D8", "Top Right", 1),
            ("D2", "Bottom Left", 1),
            (firmware == 19 ? "D5" : ("D6"), "Bottom Right", 1),
            ("D0", "Mouse button", 1),
        ]
        if firmware < 27 {
            inputs.append(("D7", "Mouse rest contact", 0))
        }
        inputs.append(("D4", "Touch pad", 0))
        return inputs
    }
}
enum WandTouchLightCopy {
    static let label = "Touch and click light"
    static let note = "Touch the pad for dim blue. Press the pad or the black strip for bright blue. Blue pulses as you scroll. The left key glows dim green until the menu opens. Red stays on while you record. Colours mix when you do both."
    static let scrollTip = "Point at a page. Hold the black strip just above the DFRobot touch pad until the mouse button clicks. Keep your thumb off the pad. Move the Wand up or down to scroll. Let go to stop."
    static let move = "Rest your thumb on the touch pad to move the pointer. Lift it to stop."
    static let off = "Touch to move is off. The pointer follows without touch."
    static let version = "Choose what happens when you press and hold the pad or the black strip above it."
    static let click = "Press the pad or the black strip and let go to click. When this is off, stopping the pointer can also click."
}
enum WandRecordingLight {
    static let defaultPeak = 65
    static let range = 10...100
}
// END GENERATED SENSE CONTROL ROLES

/// Sense IMU axes into the Puck's body frame (x right, y toward the tip, z up),
/// so the unchanged Puck CONFIG, gains, calibration and gravity logic apply.
/// Each entry names the Sense axis and sign for Puck x, y and z.
struct WandSenseAxes: Equatable {
    /// Unverified default: board along the shaft, USB toward the tip, parts up.
    /// Check physically and set "axes" in device.json if the pointer is rotated.
    static let standard = WandSenseAxes(map: [(1, -1), (0, 1), (2, 1)])!
    let map: [(axis: Int, sign: Int)]
    static func == (a: WandSenseAxes, b: WandSenseAxes) -> Bool { a.signature == b.signature }
    init?(map: [(Int, Int)]) {
        guard map.count == 3, Set(map.map { $0.0 }) == [0, 1, 2], map.allSatisfy({ abs($0.1) == 1 }) else { return nil }
        // A rotation, not a mirror: x = y × z must hold for the Puck frame.
        var m = [[Int]](repeating: [0, 0, 0], count: 3)
        for (row, entry) in map.enumerated() { m[row][entry.0] = entry.1 }
        let det = m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1]) - m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0]) + m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0])
        guard det == 1 else { return nil }
        self.map = map.map { (axis: $0.0, sign: $0.1) }
    }
    /// ["-y", "+x", "+z"] style text from device.json.
    init?(text: [String]) {
        var entries: [(Int, Int)] = []
        for t in text {
            guard t.count == 2, let s = t.first, s == "+" || s == "-", let a = "xyz".firstIndex(of: t.last!) else { return nil }
            entries.append(("xyz".distance(from: "xyz".startIndex, to: a), s == "+" ? 1 : -1))
        }
        self.init(map: entries)
    }
    var signature: String { map.map { ($0.sign > 0 ? "p" : "n") + ["x", "y", "z"][$0.axis] }.joined() }
    // The saved zero is in mounted axes. Debug plots the original board axes.
    // Undo sign and permutation exactly once for the orientation preview.
    func boardZero(_ counts: SIMD3<Double>) -> [Double] {
        var raw = [Double](repeating: 0, count: 3)
        for (i, entry) in map.enumerated() {
            raw[entry.axis] = Double(entry.sign) * counts[i] / WandSenseUnits.gyroCountsPerDps
        }
        return raw
    }
    func apply(_ v: [Double]) -> [Double] { map.map { Double($0.sign) * v[$0.axis] } }
}

/// Converts physical Sense readings to the counts the Puck itself produces.
/// Both boards carry the same LSM6DS3TR-C (Espruino Puck.js page; Seeed XIAO
/// wiki). Espruino runs it at 245 dps, ±4 g (jswrap_puck.c), where one gyro
/// count is 8.75 mdps (ST sensitivity), i.e. 114.29 counts per deg/s. The
/// documented "divide by 134" is full scale / 32768, not the chip's
/// sensitivity. Until 2026-10-29 the Sense used 134 per true deg/s: 17% more
/// pointer gain than the Puck and every speed/stillness threshold 15% tighter.
/// Puck counts make all canonical thresholds physically identical; extra
/// pointer sensitivity is the explicit Sense pointerGain instead.
enum WandSenseUnits {
    static let gyroCountsPerDps = 1 / 0.00875
    static let accelCountsPerG = 8192.0
    /// The 2026-10-29a–c builds' gyro units (saved zeros are migrated from them).
    static let legacyGyroCountsPerDps = 134.0
    /// Gyro headroom above the Puck's int16 clip (286.7 deg/s), for the Sense's
    /// 500 deg/s range. The receiver's raw validation accepts this range.
    static let gyroLimit = 65535.0
    static func puck(_ value: Double, scale: Double, limit: Double = 32767) -> Int {
        guard value.isFinite else { return 0 }
        return Int(max(-limit, min(limit, (value * scale).rounded())))
    }
    static func accel(_ raw: [Int], info: WandSenseInfo, axes: WandSenseAxes) -> [Int] {
        axes.apply(raw.map { Double($0) * info.accelGPerLsb }).map { puck($0, scale: accelCountsPerG) }
    }
    static func gyro(_ raw: [Int], info: WandSenseInfo, axes: WandSenseAxes) -> [Int] {
        axes.apply(raw.map { Double($0) * info.gyroDpsPerLsb }).map { puck($0, scale: gyroCountsPerDps, limit: gyroLimit) }
    }
    /// A zero saved in the legacy 134-per-deg/s units, in current Puck counts.
    static func migrateLegacyZero(_ zero: WandCalibration) -> WandCalibration {
        let k = gyroCountsPerDps / legacyGyroCountsPerDps
        return WandCalibration(x: zero.x * k, y: zero.y * k, z: zero.z * k)
    }
}

/// Sense-only pointer tuning; every other canonical value is unchanged.
enum WandSenseTuning {
    /// Ethan, 2026-10-29: "make the sensitivity the same again. I know I asked to
    /// increase it, but now it's ... back on the other rod. So go back to the old
    /// sensitivity." Default: the installed firmware-c-era Sense feel, 86.4 counts
    /// per true degree at full speed. With Puck-equivalent units that is
    /// 134 × 0.00875 = 1.1725 × the canonical gain, not 1.0. The 25% boost
    /// (previously 1.466) is retired; an explicit device.json pointerGain still wins.
    /// Applied to CONFIG.gain before @ZERO; HUD, review and scrolling use angles
    /// and are unaffected. No filtering, buffering or delay is added.
    static let defaultPointerGain = 1.1725
    static let pointerGainRange = 0.25...4.0
}

/// Historical expansion retained for offline reference tests only. Live
/// senseLine always passes allowHistory:false: one report at its latest time,
/// for every mode. Never enable old-sample catch-up in the live input path.
enum WandSenseReplay {
    static func times(last: Double, frame: WandSenseFrame, after previous: Double, allowHistory: Bool = false) -> [Double] {
        guard allowHistory, frame.count > 1, let first = frame.firstMicros else { return [last] }
        let span = Double(frame.micros &- first) / 1_000_000
        let start = max(last - span, min(last, previous + 0.0005))
        let step = (last - start) / Double(frame.count - 1)
        return (0..<frame.count).map { start + step * Double($0) }
    }
}

/// Historical 75 ms age-gate experiment, retained for offline comparison tests.
/// This is NOT an active input or output policy. Receiver 185 removed intake
/// age-skipping: substituting nil gyro reset continuous smoothing/stillness.
/// Ethan's "replay" also meant queued live catch-up, which this old predicate
/// alone cannot diagnose. Its old threshold is not an approved new policy.
enum WandSenseStaleness {
    static let limit = 0.075
    static func isStale(readingTime: Double, arrival: Double) -> Bool { arrival - readingTime > limit }
}

/// Historical pointer-ownership predicate retained for release-frame fixtures.
/// Live intake does not call this predicate or age-drop packets. It processes
/// each real report once, with synthetic history disabled in every mode.
/// The historical release bug expanded a merged pre-release stroke into old
/// readings after its button release. Tests preserve that regression evidence;
/// this helper is not a current freshness gate and never changes live delivery.
enum WandSensePointerFrames {
    static func pointerOwns(following: Bool, hudSession: Bool, scrollActive: Bool, hostHolding: Bool,
                            frameMouseButtonDown: Bool, hostDragging: Bool = false, screenshot: Bool) -> Bool {
        // The program integrates chord scrolling from every reading; no cursor moves.
        if scrollActive { return false }
        // A screenshot drag posts each reading as cursor motion.
        if screenshot { return true }
        // A held mouse button: a native drag moves the cursor (current only); a
        // page scroll or still-unresolved hold uses ordinary per-report input.
        if hostHolding && frameMouseButtonDown { return hostDragging && !hudSession }
        return following && !hudSession
    }
}

/// Device reading time on the host's uptime clock. Uses the least-delayed
/// arrival as the offset, so a burst of readings keeps its real spacing.
/// It never waits for later data and never returns a future time.
struct WandSenseClock {
    private var offset: Double?, last: Double = -.infinity, lastArrival = 0.0
    private var high: UInt64 = 0, previous: UInt32?
    mutating func reset() { self = WandSenseClock() }
    mutating func align(micros: UInt32, arrival: Double) -> Double {
        if let p = previous, micros < p, p - micros > 0x8000_0000 { high += 1 << 32 }
        previous = micros
        let device = Double(high + UInt64(micros)) / 1_000_000
        let candidate = arrival - device
        if let o = offset, candidate >= o {
            // Allow 500 ppm crystal drift so the offset cannot become stale.
            offset = o + min(candidate - o, max(0, arrival - lastArrival) * 0.0005)
        } else { offset = candidate }
        lastArrival = arrival
        var t = device + (offset ?? candidate)
        t = min(t, arrival); t = max(t, last)
        last = t
        return t
    }
}

/// One host session's input safety. New sessions start with every held
/// button masked until it is physically released, so startup or reconnect
/// while held never presses, clicks or replays. Duplicate or old frames are
/// rejected. A press seen only in the board counter is restored as one short
/// press, and only inside continuous live telemetry.
struct WandSenseSession {
    struct Step: Equatable { let mask: Int; let synthetic: Bool }
    private var lastSeq: UInt32?, lastArrival: Double?, lastPresses: [UInt32]?
    private var masked = 0, lastWire = 0
    // Two down reports may straddle a lost release. The hardware counter
    // advances on a real press. It must never create a synthetic mouse click.
    private(set) var renewedMouseHold=false
    private(set) var rejected = 0, restoredPresses = 0, droppedPresses = 0
    mutating func reset() { self = WandSenseSession() }
    static let liveGap = 0.25
    mutating func accept(_ f: WandSenseFrame, arrival: Double) -> [Step]? {
        renewedMouseHold=false
        if let s = lastSeq {
            let delta = f.seq &- s
            guard delta != 0, delta < 0x8000_0000 else { rejected += 1; return nil }
        }
        let first = lastSeq == nil
        let live = lastArrival.map { arrival - $0 <= Self.liveGap } ?? false
        lastSeq = f.seq; lastArrival = arrival
        var steps: [Step] = []
        if first { masked = f.wire }
        masked &= f.wire // A release always unmasks that channel.
        if let before = lastPresses, !first {
            renewedMouseHold = live && lastWire==1 && f.wire==1 && masked==0 &&
                f.presses[0] &- before[0] == 1
            for channel in 0..<3 {
                let bit = 1 << channel, gained = f.presses[channel] &- before[channel]
                guard gained > 0, gained < 0x8000_0000 else { continue }
                // Seen as an edge already: it was up and is now down.
                let seen = lastWire & bit == 0 && f.wire & bit != 0
                let missing = Int(gained) - (seen ? 1 : 0)
                guard missing > 0, masked & bit == 0, f.wire & bit == 0 else { continue }
                if missing == 1 && live && lastWire & bit == 0 {
                    steps.append(.init(mask: WandSenseButtons.logical((lastWire & ~masked) | bit), synthetic: true))
                    restoredPresses += 1
                } else { droppedPresses += missing }
            }
        }
        lastPresses = f.presses; lastWire = f.wire
        steps.append(.init(mask: WandSenseButtons.logical(f.wire & ~masked), synthetic: false))
        return steps
    }
}

/// The mouse button's physical press duration in device-aligned time. The Mac sees a
/// Bluetooth release late whenever the radio stalls, so arrival time turns a
/// ~200 ms tap into a qualified hold (2026-10-29: Ethan "couldn't exit mouse
/// mode"; 207 ms taps were judged as held scrolls that turned follow back on).
/// The frame times describe the physical edges; a restored short press (seen
/// only in the board counter) has no known duration and counts as a tap.
/// Previously WandSenseBottomTimer.
struct WandSenseMouseButtonTimer {
    private(set) var downAt: Double?, upAt: Double?
    private var held = false
    private var lastAt: Double?
    private let logicalButton: Int
    // The same physical clock serves the HUD button too; the old type name is
    // retained for the mouse callers. No threshold or delivery delay is added.
    init(logicalButton: Int = WandSenseButtons.mouseButton) { self.logicalButton = logicalButton }
    mutating func reset() { self = Self(logicalButton: logicalButton) }
    mutating func note(mask: Int, at time: Double, synthetic: Bool = false) {
        lastAt = time
        let down = mask & logicalButton != 0
        if synthetic && down { downAt = time; upAt = time; held = false; return }
        if down && !held { downAt = time; upAt = nil }
        if !down && held { upAt = time }
        held = down
    }
    /// Device time through the latest frame, including a completed release.
    var currentPressDuration: Double? {
        guard let downAt, let end = held ? lastAt : upAt, end >= downAt else { return nil }
        return end - downAt
    }
    /// The last completed press's physical duration, or nil while held or unknown.
    var lastPressDuration: Double? {
        guard !held, let downAt, let upAt, upAt >= downAt else { return nil }
        return upAt - downAt
    }
}

/// Puck light levels to the Sense RGB LED. Same meanings, Sense colours:
/// the bridge’s 45% neutral marker means orange (update, calibration,
/// disconnected); all full is the all-colours sleep warning.
enum WandSenseLight {
    static let orange: (UInt8, UInt8, UInt8) = (255, 80, 0)
    static func rgb(_ r: Double, _ g: Double, _ b: Double) -> (UInt8, UInt8, UInt8) {
        let v = [r, g, b].map { $0.isFinite ? max(0, min(1, $0)) : 0 }
        // The legacy bridge sends exactly .45 for loading. Other neutral
        // levels, including brightness-limited white key cues, are literal RGB.
        if v[0] == 0.45 && v[1] == 0.45 && v[2] == 0.45 {return orange}
        let c = v.map { UInt8(($0 * 255).rounded()) }
        return (c[0], c[1], c[2])
    }
}

/// The dashboard's existing wand-v1 packet, from the receiver's own data.
enum WandSenseDashboard {
    static func packet(_ f: WandSenseFrame, info: WandSenseInfo) -> [String: Any] {
        var imu: Any = NSNull()
        if let a = f.accel {
            let g = f.gyro ?? [0, 0, 0]
            imu = ["ax": Double(a[0]) * info.accelGPerLsb, "ay": Double(a[1]) * info.accelGPerLsb, "az": Double(a[2]) * info.accelGPerLsb,
                   "gx": Double(g[0]) * info.gyroDpsPerLsb, "gy": Double(g[1]) * info.gyroDpsPerLsb, "gz": Double(g[2]) * info.gyroDpsPerLsb]
        }
        return ["schema": 1, "sensor": "wand", "seq": Int(f.seq), "ms": Int(f.micros / 1000),
                "sampleCount": f.count, "firstMicros": Int(f.firstMicros ?? f.micros),
                "imuFlags": (f.accel == nil ? 0 : 1) | (f.gyro == nil ? 0 : 2),
                "buttons": ["thumb": f.wire & 1 != 0, "index": f.wire & 2 != 0, "middle": f.wire & 4 != 0],
                "presses": ["thumb": Int(f.presses[0]), "index": Int(f.presses[1]), "middle": Int(f.presses[2])],
                "imu": imu, "firmware": info.firmware.filter { $0.isLetter || $0.isNumber }]
    }
}

/// Streaming newline framer with a bounded line length.
struct WandSenseFramer {
    private var buffer = [UInt8](), dropping = false
    mutating func reset() { buffer.removeAll(keepingCapacity: true); dropping = false }
    mutating func feed(_ bytes: UnsafeRawBufferPointer, _ line: (String) -> Void) {
        for byte in bytes {
            if byte == 10 {
                if !dropping && !buffer.isEmpty, let text = String(bytes: buffer, encoding: .utf8) { line(text) }
                buffer.removeAll(keepingCapacity: true); dropping = false
            } else if !dropping {
                buffer.append(byte)
                if buffer.count > 600 { buffer.removeAll(keepingCapacity: true); dropping = true }
            }
        }
    }
    mutating func feed(_ data: Data, _ line: (String) -> Void) { data.withUnsafeBytes { feed($0, line) } }
}
