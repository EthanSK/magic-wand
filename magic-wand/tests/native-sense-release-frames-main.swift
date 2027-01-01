import Foundation
import CryptoKit
setbuf(stdout, nil)
// Arguments: component root, repository root. The receiver's own senseLine
// (inserted by the test) routes synthetic Sense frames into the canonical
// program in JavaScriptCore. Its @RAW output goes through the real pointer
// filter. No transport, hardware or native input.
let root = URL(fileURLWithPath: CommandLine.arguments[1]), repo = URL(fileURLWithPath: CommandLine.arguments[2])
func text(_ url: URL) -> String { try! String(contentsOf: url, encoding: .utf8) }
func log(_ values: Any...) {}
func spin(_ seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
var clock: Double { ProcessInfo.processInfo.systemUptime }
func until(_ t: Double) { while clock < t { RunLoop.main.run(until: Date().addingTimeInterval(min(0.002, max(0.0002, t - clock)))) } }

let info: WandSenseInfo = {
    guard case .info(let value)? = WandSenseLine.parse(#"I{"protocol":"wand-sense-1","firmware":"wand-sense-test","id":"0123456789ABCDEF","imu":true,"gyroDpsPerLsb":0.00875,"accelGPerLsb":0.000122,"odr":104,"wake":false}"#) else { fatalError("identity") }
    return value
}()
let bridge = text(root.appendingPathComponent("device/generated/wand-mode-bridge.compact.js"))
let sources = WandVirtualPuck.Sources(shim: text(repo.appendingPathComponent("docs/sim/espruino.js")),
    host: text(root.appendingPathComponent("device/sense/wand-sense-host.js")),
    base: text(root.appendingPathComponent("device/wand-mouse-prototype.js")), bridge: bridge,
    power: text(root.appendingPathComponent("device/generated/wand-power-policy.compact.js")))
let runtime = text(root.appendingPathComponent("device/generated/wand-runtime-version.txt")).trimmingCharacters(in: .whitespacesAndNewlines)
let revision = SHA256.hash(data: Data(bridge.utf8)).map { String(format: "%02x", $0) }.joined()

// Receiver state the extracted senseLine reads. Gesture state changes only when
// the program's output is handled on a later turn, as in the receiver.
final class Flag {
 var wheelTicks = 0
 func restartPageAfterLostRelease(now:Double)->Bool {false}
 var active = false, dragging = false, hasNativeMouseDrag=false; let sustained=WandSustainedScroll(); var requestedVerticalRate: Double { sustained.velocityY } }
final class Router { var mouseButtonHeld = false }
final class Shot { var ownsPointer = false }
final class Dwell { var following = false }
final class Pause { var paused = false }
final class Recording { var isRecording = false }
struct PathName { var rawValue = "direct" }
final class PathHolder { let orientation=WandOrientation(); var path = PathName() }
struct Settings { var senseAxes = WandSenseAxes.standard }
final class Dashboard { func packet(_ v: @escaping () -> [String: Any]) {} }
enum Transport: String { case bluetooth = "Bluetooth" }
final class Receiver {
    // This replay only supplies motion and button edges. Keep battery collection
    // disabled and use the isolated executable's directory for any side effects.
    struct PowerState { let sleeping = false, parked = false, expiresAt = 0.0 }
    let deskSleep = PowerState(), restDetection = PowerState(), updateWork = PowerState()
    let batteryHistory = WandBatteryHistory(directory: URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent(), enabled: false)
    let op1Aim:Bool?=nil
    func observeOP1(mask:Int?=nil,synthetic:Bool=false,report:String?=nil,at now:Double) {}
    var waitingForRelease=false, flexibleWiring=false, deskInputsAtRest=true, learningWiring=false, wiringState=""
    func receiveWiring(_ text:String)->Bool {false}
    func status() {}
    let buttonCheck=Flag()
    var pointerInputPolicy=WandPointerInputPolicy()
    func refreshSenseTouchFollowing() {}
    func handleSenseTouchEvent(_ text:String,at arrival:Double) {}
    struct Experiment { func received(readings:Int){}; func reply(_ event:String){} }
    let experiment=Experiment()
    var senseVirtual: WandVirtualPuck?
    var senseInfo: WandSenseInfo?
    var normallyOpenMouse:String?,restMouse:String?
    var senseLatestInput:(text:String,time:Double)?
    final class TestLink {
        var selected:[Double]=[]
        func selectedInput(at time:Double){selected.append(time)}
    }
    let senseLink:TestLink?=TestLink()
    let senseDashboard = Dashboard()
    var senseTransport: Transport? = .bluetooth
    var senseSessionNumber = 1, movementCount = 0, pointerTravel = 0.0
    let dwell = Dwell(), actionPause = Pause(), recording = Recording(), motionFilter = PathHolder()
    var hudSession = false, scrollActive = false
    let nativeScroll = Flag(), shortcutVersion = 0, buttons = 0
    var hudButtonHeld = false, hudEntryPress = false, pointerInHUD = false
    var senseStaleReadings = 0
    var senseSession = WandSenseSession(), senseClock = WandSenseClock()
    let deviceSettings = Settings()
    let heldScroll = Flag(), pointerRouter = Router(), screenshot = Shot()
    var pointerMotionCutoff = -Double.infinity
    var senseLastReading = -Double.infinity
    var senseMouseButtonTimer = WandSenseMouseButtonTimer()
    var senseHUDButtonTimer = WandSenseMouseButtonTimer(logicalButton:WandSenseButtons.hudButton)
    var senseSpeechButtons = WandSenseSpeechButtons()
    var senseRoleRouter = WandSenseRoleRouter()
    // The legacy, non-touch fixture never owns the handwriting HUD.
    var handwriting:Bool?
    struct PenButtons { let draining = false, drawing=false }
    enum TestSetting {case debugShortcut}
    var debugControlFlags=[TestSetting:Bool]()
    var ready=true,restoring=false,navigationOpenedHUD=false,hudButtonReviewExit=false,hudButtonQualified=false
    var reviewExitTimer:Timer?, reviewExitGesture=WandReviewExitGesture()
    var debugOpens=0
    func openDebugFromButtons(at:Double){debugOpens+=1}
    var heldShortcuts=false, writingMayShoot=false
    final class Commands { var cancelled=0; func cancelSpeechPress(){cancelled+=1} }
    let controls=Commands()
    var appSwitches=0
    func handleHUDButton(_ value:String,currentApp:Bool,appShortcut:Bool){
        precondition(value=="1" && currentApp && appShortcut)
        appSwitches+=1
    }
    struct Trail { var scroll=0, hud=0 }
    let trailMix = Trail()
    var context: (isActive:Bool,other:Bool) { (false,false) }
    func writingChord(_ text:String,at:Double)->Bool {false}
    let writingButtons = PenButtons()
    func stopWriting() { handwriting=nil }
    func writingMask(_ mapped:Int,synthetic:Bool,at:Double,top:Bool?=nil)->Int? { nil }
    var selectedReviewMode:String?=nil
    var invalidations=0
    func invalidatePointerMotion(){invalidations+=1}
    func openWandHUD(now:Double,currentApp:Bool,appShortcut:Bool){precondition(currentApp && appShortcut)}
    func closeHUD(reason:String){hudButtonHeld=false;hudSession=false;navigationOpenedHUD=false}
    var circles = [Bool]()
    func circleKey(wasDown:Bool,down:Bool,other:Int,at:Double) {
        if wasDown != down {
            precondition(!heldScroll.active && other == 0)
            circles.append(down)
        }
    }
    func sendSpeechButton(down: Bool) {}
    func observeButtonCheck(_ text:String,at now:Double) {senseLatestInput=(text,now)}
    func senseUpdateReply(_ reply: WandSenseUpdateReply) {}
    func senseUpdateBattery(millivolts: Int, charging: Bool) {}
// This fixture is actively dragging. The separate desktop calibration
    // tests exercise quiet samples and rejection of active input.
    let usesDeskCalibration=false
    func checkDeskCalibration(at:Double,time:Double,accel:[Int]?,gyro:[Int]?,samples:Int,buttons:Bool) {}
    /*SENSE_LINE*/
}

/// One receiver + program. Output lines are handled when the program flushes them
/// (the next main-queue turn): @BOTTOM 1 starts the host hold, @BOTTOM 0 ends it and
/// sends the completed-scroll follow command, and @RAW drives the real filter.
final class Rig {
    let r = Receiver(), filter = WandMotionFilter()
    let puck: WandVirtualPuck
    var lines: [String] = []
    /// Posted |x|+|y| per @RAW line, in output order, with its flags.
    var raws: [(index: Int, counts: Int, flags: Int, rawX: Int)] = []
    private var seq: UInt32 = 0, presses: UInt32 = 0, wire = 0
    private let t0 = clock
    init(touch:Bool=false) {
        guard let p = WandVirtualPuck(sources: sources) else { fatalError("JavaScriptCore") }
        puck = p
        filter.path = .direct
        p.onText = { [unowned self] chunk in
            for line in chunk.split(separator: "\n").map(String.init) {
                self.lines.append(line)
                if line == "@MIDDLE 1" { self.r.navigationOpenedHUD = !self.r.hudSession; self.r.hudButtonHeld = true; self.r.hudSession = true; self.puck.send("setHUDOpen(true);") }
                if line == "@MIDDLE 0" { self.r.hudButtonHeld = false }
                if line == "@BOTTOM 1" { self.r.heldScroll.active = true }
                if line == "@BOTTOM 0" && self.r.heldScroll.active {
                    self.r.heldScroll.active = false
                    // Deliberately force the former auto-follow release here:
                    // this stress fixture isolates stale replay even when follow
                    // becomes enabled immediately. The actual release policy is
                    // covered separately by native-hold-release.test.mjs.
                    self.puck.send("global.wandPointerPauseUntil=0;setMouseFollow(true);")
                }
                if let m = line.range(of: "@ZERO "), let d = String(line[m.upperBound...]).data(using: .utf8),
                   let v = try? JSONDecoder().decode([Double].self, from: d) { precondition(self.filter.configure(v), line) }
                if let m = line.range(of: "@RAW ") {
                    let v = line[m.upperBound...].split(separator: ",").compactMap { Int($0) }
                    precondition(v.count == 4, line)
                    let s = self.filter.sample(rawX: v[1], rawY: v[2], microseconds: v[0], held: v[3] & 1 != 0, resetState: v[3] & 2 != 0)
                    self.raws.append((self.lines.count - 1, v[3] & 1 != 0 ? 0 : abs(s?.x ?? 0) + abs(s?.y ?? 0), v[3], v[1]))
                }
            }
        }
        precondition(p.boot(sources, zero: #"{"x":0,"y":0,"z":0}"#, runtime: runtime, revision: revision, pointerGain: 1.52425,
                            hasTouchFollow:touch, hasNativeMouseDrag:touch))
        p.send("if(global.WAND_RUNTIME_VERSION===\"" + runtime + "\"){if(!global.wandBridgeOriginalSend)global.wandBridgeOriginalSend=mouse.send;mouse.send=function(x,y,b,cb){Bluetooth.println(\"@WAND \"+x+\",\"+y+\",\"+b);if(cb)cb();};if(!connected)onConnect();print(\"WAND_BRIDGE_READY\");}else print(\"WAND_NEEDS_CONFIG\");")
        p.send("if(global.WAND_BRIDGE_REVISION==='" + revision + "'&&global.wandMotionReady!==false)print('WAND_MODE_ROUTING_READY');else print('WAND_PATCH_NEEDED');")
        spin(0.2)
        precondition(lines.contains("WAND_MODE_ROUTING_READY"), lines.joined(separator: "\n"))
        p.send("global.wandShot=0;global.wandRawPointer=true;global.wandRawBias=undefined;global.wandRawActive=false;global.WAND_UPDATING=false;setHUDOpen(false);updateLights();")
        p.send("global.wandHostHeldScroll=true;global.wandDoubleClickSeconds=0.3;")
        r.senseVirtual = p; r.senseInfo = info
    }
    /// One frame whose last reading is at device time `t` (host clock). `gz`: deg/s
    /// about the board's z axis (pointer x). `span` > 0 makes a merged run.
    func send(wire w: Int, gz: Double, at t: Double, count: Int = 1, span: Double = 0, arrival: Double? = nil) {
        if w & 1 != 0 && wire & 1 == 0 { presses += 1 }
        wire = w; seq += 1
        let us = UInt32(((t - t0) + 1) * 1_000_000), g = Int((gz / 0.00875).rounded())
        var body = "S\(seq),\(us),\(w),\(presses),0,0,3,0,0,8197,0,0,\(g)"
        if count > 1 { body += ",\(count),\(us &- UInt32(span * 1_000_000))" }
        guard case .frame(let f)? = WandSenseLine.parse(body) else { fatalError(body) }
        r.senseLine(.frame(f), arrival ?? clock)
    }
    /// On-time frames every 1/104 s for `seconds`; returns the last reading time.
    @discardableResult func paced(wire w: Int, gz: Double, seconds: Double, from start: Double) -> Double {
        var t = start
        for k in 1...max(1, Int((seconds * 104).rounded())) { t = start + Double(k) / 104; until(t + 0.001); send(wire: w, gz: gz, at: t) }
        return t
    }
    /// Idle, a tap that turns follow on, then a fast held stroke of 0.35 s.
    func heldStroke() -> Double {
        var t = paced(wire: 0, gz: 0, seconds: 0.1, from: clock)
        t = paced(wire: 1, gz: 0, seconds: 0.03, from: t)
        t = paced(wire: 0, gz: 0, seconds: 0.45, from: t)
        precondition(lines.contains("@BOTTOM 0") && !r.heldScroll.active, "tap handled")
        r.dwell.following = true
        r.heldScroll.active = false
        t = paced(wire: 1, gz: -120, seconds: 0.35, from: t)
        precondition(r.heldScroll.active && raws.contains { $0.flags & 1 != 0 }, "host-held stroke streams held @RAW: \(lines.suffix(5))")
        return t
    }
    func rawsAfter(_ index: Int) -> [(index: Int, counts: Int, flags: Int, rawX: Int)] { raws.filter { $0.index >= index } }
}

func json(_ v: [String: Any]) -> String { String(data: try! JSONSerialization.data(withJSONObject: v, options: [.sortedKeys]), encoding: .utf8)! }

// 1. Pure policy. Every lane that moves the cursor is current-only (Ethan,
//    2026-10-31: "no old sensor readings should be buffered then replayed;
//    continuous current motion only"): follow, a released frame, a native drag
//    and a screenshot drag. HUD, chord scroll and a held page scroll keep history.
var differs: [String] = []
for bits in 0..<128 {
    let b = (0..<7).map { bits & (1 << $0) != 0 }
    let (following, hud, scroll, holding, down, shot, dragging) = (b[0], b[1], b[2], b[3], b[4], b[5], b[6])
    let fixed = WandSensePointerFrames.pointerOwns(following: following, hudSession: hud, scrollActive: scroll, hostHolding: holding,
        frameMouseButtonDown: down, hostDragging: dragging, screenshot: shot)
    let original = following && !hud && !scroll && !holding && !shot
    if shot { precondition(fixed == !scroll, "a screenshot drag is current-only unless the chord scroll owns the readings: \(b)"); continue }
    if dragging && holding && down && !scroll { precondition(fixed == !hud, "a native drag is current-only: \(b)"); continue }
    if fixed != original { differs.append("\(b.map { $0 ? 1 : 0 })") }
}
precondition(differs == ["[1, 0, 0, 1, 0, 0, 0]", "[1, 0, 0, 1, 0, 0, 1]"], "otherwise only following + host holding + frame released changes: \(differs)")
print("PASS: cursor lanes (follow, release, native drag, screenshot) are current-only; HUD, chord scroll and held page scroll keep history")

// 2. A merged run that contains the release (radio stall during the stroke's end).
do {
    let g = Rig()
    let t = g.heldStroke()
    // Held merged frame: history kept and every reading still reaches the scroll.
    until(t + 0.04 + 0.001)
    let heldMark = g.lines.count
    g.send(wire: 1, gz: -120, at: t + 0.04, count: 4, span: 0.03); spin(0.01)
    let heldReplayed = g.rawsAfter(heldMark).filter { $0.flags & 1 != 0 }.count
    let releaseT = t + 0.04 + 0.6
    until(releaseT + 0.003)
    let mark = g.lines.count, staleBefore = g.r.senseStaleReadings
    g.send(wire: 0, gz: -80, at: releaseT, count: 60, span: 0.58)
    let alignedRelease = g.r.senseLastReading
    spin(0.01)
    guard let edge = g.lines[mark...].firstIndex(of: "@BOTTOM 0") else { fatalError("release delivered: \(g.lines[mark...])") }
    let obsolete = g.rawsAfter(edge)
    // Fresh readings delivered on time after the release has been handled.
    var firstFresh: Double?, firstFreshFlags = -1, freshCounts = 0
    for k in 1...25 {
        let tk = releaseT + Double(k) / 104
        until(tk + 0.002)
        let before = g.raws.count
        g.send(wire: 0, gz: -20, at: tk); spin(0.002)
        let new = g.raws[before...]
        if firstFresh == nil, let first = new.first { firstFresh = g.r.senseLastReading - alignedRelease; firstFreshFlags = first.flags }
        freshCounts += new.map { $0.counts }.reduce(0, +)
    }
    print("RESULT merged " + json(["heldReplayed": heldReplayed, "obsoleteRaw": obsolete.count,
        "obsoleteCounts": obsolete.map { $0.counts }.reduce(0, +), "staleDropped": g.r.senseStaleReadings - staleBefore,
        "firstFreshMs": (firstFresh ?? -1) * 1000, "firstFreshFlags": firstFreshFlags, "freshCounts": freshCounts]))
}

// 3. A stall ends with the release and 50 post-release readings in one batch.
do {
    let g = Rig()
    let t = g.heldStroke()
    let releaseT = t + 1.0 / 104
    until(releaseT + 0.5)
    let arrival = clock, mark = g.lines.count, staleBefore = g.r.senseStaleReadings
    g.send(wire: 0, gz: -120, at: releaseT, arrival: arrival)
    let alignedRelease = g.r.senseLastReading
    var aligned: [Double] = []
    for k in 1...50 { g.send(wire: 0, gz: -20, at: releaseT + Double(k) / 104, arrival: arrival); aligned.append(g.r.senseLastReading) }
    spin(0.01)
    guard let edge = g.lines[mark...].firstIndex(of: "@BOTTOM 0") else { fatalError("release delivered") }
    let batch = g.rawsAfter(edge)
    // This stress rig clears the pointer pause in its release callback. Input
    // delivery now completes that callback before the next physical frame,
    // leaving only the existing 70 ms switch-settle boundary, not an invented
    // 300 ms wait for the former output queue. — GPT-6.1 Sol
    let pastPause = aligned.filter { $0 >= alignedRelease + 0.07 }
    let fresh = pastPause.filter { arrival - $0 <= WandSenseStaleness.limit }
    let stale = ([alignedRelease] + aligned).filter { arrival - $0 > WandSenseStaleness.limit }.count
    print("RESULT batch " + json(["batchRaw": batch.count, "batchCounts": batch.map { $0.counts }.reduce(0, +),
        "expectedAllPastPause": pastPause.count, "expectedFreshPastPause": fresh.count,
        "staleDropped": g.r.senseStaleReadings - staleBefore, "expectedStale": stale]))
}
// A separate D6 speech press must still reach Agent Flow while the HUD
// stays open or its D2 key is down. D2 alone must never stop dictation.
for held in [false,true] {
    let g=Rig()
    g.r.senseRoleRouter=WandSenseRoleRouter(firmware:26)
    var t=g.paced(wire:0,gz:0,seconds:0.08,from:clock)
    g.puck.send("setHUDOpen(true);")
    g.r.hudSession=true
    if held { t=g.paced(wire:4,gz:0,seconds:0.08,from:t) }
    let d2=held ? 0:1
    for (value,count) in [(1,6),(1,6),(0,7),(0,7),(1,8)] {
        g.r.senseLine(.event("in D0=1:16 D4=0:22 D6=\(value):\(count) D7=0:16 D8=1:0 D9=1:4 D2=\(d2):20 t4=558486"),clock)
        spin(0.03)
    }
    let edges=g.lines.filter{$0.hasPrefix("@STT ")}
    precondition(edges==["@STT 1","@STT 0"],"speech while HUD visible, held=\(held): \(edges)")
    precondition(g.r.hudSession)
}
// 4. Merely leaving the HUD visible must not opt ordinary pointing into
// historical replay. The HUD button is up in both runs; only visibility differs.
for open in [false, true] {
    let g = Rig()
    var t = g.paced(wire: 0, gz: 0, seconds: 0.1, from: clock)
    g.puck.send("setMouseFollow(true);")
    g.r.dwell.following = true
    if open { g.puck.send("setHUDOpen(true);"); g.r.hudSession = true }
    t = g.paced(wire: 0, gz: -80, seconds: 0.15, from: t)
    until(t + 0.6)
    let mark = g.lines.count
    g.send(wire: 0, gz: -80, at: t + 0.6, count: 60, span: 0.58)
    spin(0.01)
    let output = g.rawsAfter(mark)
    print("RESULT \(open ? "hudOpen" : "hudClosed") " + json([
        "reports": output.count, "counts": output.reduce(0) { $0 + $1.counts }]))
    g.puck.teardown()
}
// 5. The HUD release is carried by this frame before the host handles @MIDDLE0.
// Preserve held history, but never replay that history as released pointer input.
do {
    let g = Rig()
    var t = g.paced(wire: 0, gz: 0, seconds: 0.1, from: clock)
    g.puck.send("setMouseFollow(true);"); g.r.dwell.following = true
    t = g.paced(wire: 0, gz: -80, seconds: 0.15, from: t)
    t = g.paced(wire: 4, gz: -80, seconds: 0.3, from: t)
    precondition(g.r.hudButtonHeld)
    until(t + 0.04)
    let heldMark = g.lines.count
    g.send(wire: 4, gz: -80, at: t + 0.04, count: 4, span: 0.03); spin(0.01)
    let heldReports = g.rawsAfter(heldMark).count
    t += 0.04
    until(t + 0.6)
    let mark = g.lines.count
    g.send(wire: 0, gz: -80, at: t + 0.6, count: 60, span: 0.58); spin(0.02)
    let released = g.rawsAfter(mark).count
    let freshMark = g.lines.count
    _ = g.paced(wire: 0, gz: -20, seconds: 0.2, from: t + 0.6); spin(0.01)
    print("RESULT hudRelease " + json(["held": heldReports, "released": released, "fresh": g.rawsAfter(freshMark).count]))
    g.puck.teardown()
}
// 6. A native drag moves the cursor, so radio backlog must not catch up into it:
//    a merged run is applied once and late readings are skipped, as in follow.
do {
    let g = Rig()
    let t = g.heldStroke()
    g.r.heldScroll.dragging = true // the host started a native drag on this hold
    until(t + 0.6 + 0.001)
    let mark = g.lines.count
    g.send(wire: 1, gz: -120, at: t + 0.6, count: 60, span: 0.58); spin(0.01)
    let merged = g.rawsAfter(mark).count
    // A 0.5 s stall delivered as one batch of 50 held readings.
    let t2 = t + 0.6 + 1.0 / 104
    until(t2 + 0.5)
    let arrival = clock, batchMark = g.lines.count, staleBefore = g.r.senseStaleReadings
    var aligned: [Double] = []
    for k in 0..<50 { g.send(wire: 1, gz: -120, at: t2 + Double(k) / 104, arrival: arrival); aligned.append(g.r.senseLastReading) }
    spin(0.01)
    let fresh = aligned.filter { arrival - $0 <= WandSenseStaleness.limit }.count
    print("RESULT drag " + json(["merged": merged, "batchRaw": g.rawsAfter(batchMark).count, "expectedFresh": fresh,
        "staleDropped": g.r.senseStaleReadings - staleBefore, "expectedStale": aligned.count - fresh]))
    g.puck.teardown()
}
// 7. A screenshot drag moves the cursor too: the same current-only rule.
do {
    let g = Rig()
    var t = g.paced(wire: 0, gz: 0, seconds: 0.1, from: clock)
    g.puck.send("global.wandShot=1;setMouseFollow(false);wakeGyro();") // the receiver's screenshot entry
    g.r.screenshot.ownsPointer = true
    let streamMark = g.lines.count
    t = g.paced(wire: 0, gz: -80, seconds: 0.15, from: t)
    let streamed = g.rawsAfter(streamMark).count
    until(t + 0.6)
    let mark = g.lines.count
    g.send(wire: 0, gz: -80, at: t + 0.6, count: 60, span: 0.58); spin(0.01)
    print("RESULT shot " + json(["streamed": streamed, "reports": g.rawsAfter(mark).count]))
    g.puck.teardown()
}
print("DONE")

do {
 let g=Rig()
 g.r.senseRoleRouter=WandSenseRoleRouter(firmware:27)
 for (i,edge) in ["1:0","0:1","0:1","1:2"].enumerated() {
    g.r.senseLine(.event("in D0=1:0 D6=1:0 D8="+edge+" D9=1:0 D2=1:0"),clock+Double(i)*0.01)
 }
 spin(0.04)
 precondition(g.lines.filter{$0.hasPrefix("@MIDDLE ")}==["@MIDDLE 1","@MIDDLE 0"] && g.r.senseRoleRouter.lastHUDWasApp)
 precondition(!g.lines.contains{$0.hasPrefix("@STT ")})
 g.puck.teardown()
}

// The review shortcut consumes the same real frame and calibrated key reports
// as a normal manual screenshot. Both orders and both releases must be safe.
for mode in ["changes","files"] {
    for rightFirst in [false,true] {
        for releaseRight in [false,true] {
            let g=Rig(touch:true)
            g.r.selectedReviewMode=mode;g.r.heldShortcuts=true
            g.r.senseRoleRouter=WandSenseRoleRouter(firmware:31,layout:WandSenseKeyLayout(firmware:31,code:"2735--")!)
            g.r.senseLine(.event("in D3=1:0 D5=1:0 D2=0:0"),clock)
            var t=g.paced(wire:0,gz:0,seconds:0.08,from:clock)
            if rightFirst {g.r.senseLine(.event("in D5=0:1 D2=0:0"),clock)}
            t=g.paced(wire:1,gz:0,seconds:rightFirst ? 0.05:0.15,from:t)
            if !rightFirst {g.r.senseLine(.event("in D5=0:1 D2=1:1"),clock)}
            t=g.paced(wire:1,gz:0,seconds:0.04,from:t)
            if releaseRight {g.r.senseLine(.event("in D5=1:2 D2=1:1"),clock)}
            t=g.paced(wire:0,gz:0,seconds:0.04,from:t)
            if !releaseRight {g.r.senseLine(.event("in D5=1:2 D2=0:2"),clock)}
            g.paced(wire:0,gz:0,seconds:0.04,from:t)
            let edges=g.lines.filter{$0.hasPrefix("@BOTTOM ") || $0.hasPrefix("@MIDDLE ") || $0.hasPrefix("@STT ")}
            precondition(edges == (rightFirst ? []:["@BOTTOM 1","@BOTTOM 0"]),"review leaked another action \(edges)")
            precondition(g.r.circles==[true,false] && g.r.selectedReviewMode==mode)
            precondition(!g.r.senseRoleRouter.mouseClaimed && !g.r.heldScroll.active && g.r.appSwitches==0)
            g.puck.teardown()
        }
    }
}
// Real frame -> key report -> canonical script. Borrow the upper action
// only after ending the OP1 hold, without passing a stray speech press.
for (pin,app) in [("D9",true),("D7",false)] {
    let g=Rig(touch:true)
    let pins=["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]
    g.r.senseRoleRouter=WandSenseRoleRouter(firmware:28,layout:WandSenseKeyLayout(firmware:28,positions:pins)!)
    g.r.senseLine(.event("in D9=1:0 D7=1:0 D6=1:0 D8=1:0"),clock)
    let t=g.paced(wire:0,gz:0,seconds:0.08,from:clock)
    let down=g.paced(wire:1,gz:0,seconds:0.06,from:t)
    precondition(g.r.heldScroll.active)
    g.r.senseLine(.event("in \(pin)=0:1"),clock)
    let held=g.paced(wire:1,gz:0,seconds:0.05,from:down)
    g.r.senseLine(.event("in \(pin)=1:2"),clock)
    g.paced(wire:0,gz:0,seconds:0.08,from:held)
    spin(0.04)
    let edges=g.lines.filter{$0.hasPrefix("@BOTTOM ") || $0.hasPrefix("@MIDDLE ") || $0.hasPrefix("@STT ")}
    let expected=["@BOTTOM 1","@BOTTOM 0"] + (app ? ["@MIDDLE 1","@MIDDLE 0"] : [])
    precondition(edges == expected, "\(edges)")
    precondition(g.r.circles == (app ? []:[true,false]) && g.r.senseRoleRouter.lastHUDWasApp == app)
    precondition(!g.r.heldScroll.active && !g.r.senseRoleRouter.mouseClaimed)
    g.puck.teardown()
}

// Through the real virtual program, key-first shortcuts own the release and
// never leak a primary press into the app or a recording into Agent Flow.
for (pin,app) in [("D9",true),("D7",false)] {
    let g=Rig(touch:true)
    let pins=["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]
    g.r.senseRoleRouter=WandSenseRoleRouter(firmware:28,layout:WandSenseKeyLayout(firmware:28,positions:pins)!)
    g.r.senseLine(.event("in D9=1:0 D7=1:0 D6=1:0 D8=1:0"),clock)
    let t=g.paced(wire:0,gz:0,seconds:0.08,from:clock)
    g.r.senseLine(.event("in \(pin)=0:1"),clock)
    let held=g.paced(wire:1,gz:0,seconds:0.1,from:t)
    g.r.senseLine(.event("in \(pin)=1:2"),clock)
    g.paced(wire:0,gz:0,seconds:0.08,from:held)
    spin(0.03)
    let edges=g.lines.filter{$0.hasPrefix("@BOTTOM ") || $0.hasPrefix("@MIDDLE ") || $0.hasPrefix("@STT ")}
    precondition(edges == (app ? ["@MIDDLE 1","@MIDDLE 0"] : []),"reverse shortcut \(edges)")
    precondition(g.r.circles == (app ? []:[true,false]) && g.r.senseRoleRouter.lastHUDWasApp == app)
    precondition(!g.r.senseRoleRouter.mouseClaimed && g.r.invalidations==1)
    g.puck.teardown()
}

// No UI renderer runs in this physical frame replay.
final class WandPointerTrail { let showingSelection=false, stories=false }
enum WandTrailElement:String {
    case water, electricity
    static func pointer(recording:Bool,hud:Bool,mix:Any)->Self {.electricity}
}

// The virtual mouse remains entirely up even if the speech down was already
// delivered or Home was already visible. Exercise both physical release orders.
for (pin,app) in [("D9",true),("D7",false)] {
    for mouseUpFirst in [true,false] {
        let g=Rig(touch:true)
        g.r.heldShortcuts=true
        let pins=["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]
        g.r.senseRoleRouter=WandSenseRoleRouter(firmware:28,layout:WandSenseKeyLayout(firmware:28,positions:pins)!)
        g.r.senseLine(.event("in D9=1:0 D7=1:0 D6=1:0 D8=1:0"),clock)
        var time=g.paced(wire:0,gz:0,seconds:0.08,from:clock)
        g.r.senseLine(.event("in \(pin)=0:1"),clock)
        time=g.paced(wire:0,gz:0,seconds:0.41,from:time)
        time=g.paced(wire:1,gz:0,seconds:0.05,from:time)
        if mouseUpFirst {time=g.paced(wire:0,gz:0,seconds:0.05,from:time)}
        g.r.senseLine(.event("in \(pin)=1:2"),clock)
        g.paced(wire:0,gz:0,seconds:0.1,from:time)
        spin(0.03)
        let edges=g.lines.filter{$0.hasPrefix("@BOTTOM ") || $0.hasPrefix("@MIDDLE ") || $0.hasPrefix("@STT ")}
        precondition(edges == (app ? ["@MIDDLE 1","@MIDDLE 0"] : ["@STT 1","@STT 0"]),"late shortcut \(edges)")
        precondition(g.r.appSwitches==(app ? 1:0) && g.r.controls.cancelled==(app ? 0:1))
        precondition(g.r.circles == (app ? []:[true,false]) && !g.r.senseRoleRouter.hasHeldControls)
        g.puck.teardown()
    }
}

// Full virtual button path. No real activation, input or recording.
for left in [false,true] {
    let g=Rig(touch:true)
    g.r.debugControlFlags[.debugShortcut]=true
    g.r.heldShortcuts=true
    g.r.senseRoleRouter=WandSenseRoleRouter(firmware:31,layout:WandSenseKeyLayout(firmware:31,code:"2735--")!)
    g.r.senseLine(.event("in D3=1:0 D5=1:0 D2=0:0"),clock)
    var t=g.paced(wire:0,gz:0,seconds:0.035,from:clock)
    g.r.senseLine(.event(left ? "in D3=0:1 D5=1:0 D2=0:0":"in D3=1:0 D5=0:1 D2=0:0"),clock)
    t=g.paced(wire:0,gz:0,seconds:0.035,from:t)
    g.r.senseLine(.event("in D3=0:1 D5=0:1 D2=0:0"),clock)
    t=g.paced(wire:0,gz:0,seconds:0.44,from:t)
    precondition(g.r.debugOpens==0 && g.r.senseRoleRouter.holdingDebug)
    t=g.paced(wire:0,gz:0,seconds:0.26,from:t)
    g.r.senseLine(.event("in D3=1:2 D5=1:2 D2=0:0"),clock)
    g.paced(wire:0,gz:0,seconds:0.03,from:t)
    precondition(g.r.debugOpens==1 && !g.r.senseRoleRouter.holdingDebug)
    precondition(!g.r.hudButtonHeld && !g.r.hudSession && g.r.appSwitches==0 && g.r.circles.isEmpty)
    precondition(!g.lines.contains{$0.hasPrefix("@STT ") || $0.hasPrefix("@BOTTOM ")})
    g.puck.teardown()
}

// Existing activity keeps the ordinary two-button meaning. In an idle
// review a fresh lower pair cancels the pending stage before the key-up.
for test in ["paused","writing","recording","parked","setup","screenshot","off","review","change"] {
    let g=Rig(touch:true)
    g.r.debugControlFlags[.debugShortcut]=(test != "off")
    g.r.heldShortcuts=true
    g.r.senseRoleRouter=WandSenseRoleRouter(firmware:31,layout:WandSenseKeyLayout(firmware:31,code:"2735--")!)
    g.r.senseLine(.event("in D3=1:0 D5=1:0 D2=0:0"),clock)
    g.paced(wire:0,gz:0,seconds:0.025,from:clock)
    switch test {
    case "recording":g.r.recording.isRecording=true
    case "paused":g.r.actionPause.paused=true
    case "writing":g.r.handwriting=true
    case "screenshot":g.r.screenshot.ownsPointer=true
    case "parked":g.r.hudSession=true
    case "setup":g.r.learningWiring=true
    case "review":
        g.r.selectedReviewMode="files"
        g.r.senseLine(.event("in D3=0:1 D5=1:0 D2=0:0"),clock)
        g.r.hudButtonReviewExit=true
        g.r.reviewExitGesture.down(now:clock)
        g.r.hudButtonHeld=false;g.r.hudSession=false
    default:break
    }
    g.r.senseLine(.event("in D3=0:1 D5=0:1 D2=0:0"),clock)
    precondition(g.r.senseRoleRouter.holdingDebug==(test=="review" || test=="change"),test)
    if test=="review" {
        precondition(!g.r.hudButtonReviewExit && !g.r.reviewExitGesture.commitIfHeld(now:clock+1))
        precondition(g.r.selectedReviewMode=="files")
    }
    if test=="change" {
        g.r.recording.isRecording=true
        g.paced(wire:0,gz:0,seconds:0.06,from:clock)
        g.r.recording.isRecording=false
        g.paced(wire:0,gz:0,seconds:0.5,from:clock)
    }
    precondition(g.r.debugOpens==0 && g.r.circles.isEmpty)
    g.puck.teardown()
}
