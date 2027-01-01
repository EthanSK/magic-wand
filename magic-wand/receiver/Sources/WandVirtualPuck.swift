import Foundation
import JavaScriptCore

/// Ethan's Sense wand runs the canonical Puck program here ("virtual Puck"):
/// the unchanged base, mode bridge and power policy, in JavaScriptCore through
/// the website's Espruino shim and device/sense/wand-sense-host.js. The
/// receiver talks to it exactly as to a Puck: queue(JS) commands in, UART
/// lines out. One instance per Sense session; teardown cancels every timer.
final class WandVirtualPuck {
    struct Sources {
        let shim: String, host: String, base: String, bridge: String, power: String
        static func bundled(bridge: String) -> Sources? {
            func resource(_ name: String, _ ext: String) -> String? {
                Bundle.main.url(forResource: name, withExtension: ext).flatMap { try? String(contentsOf: $0, encoding: .utf8) }
            }
            guard let shim = resource("wand-espruino", "js"), let host = resource("wand-sense-host", "js"),
                  let base = resource("wand-base", "js"), let power = resource("wand-power-policy", "js"), !bridge.isEmpty else { return nil }
            return .init(shim: shim, host: host, base: base, bridge: bridge, power: power)
        }
    }
    /// UART lines from one completed input callback share a delivery point.
    /// Boot and console output retain their deferred lifecycle. — GPT-6.1 Sol
    var onText: ((String) -> Void)?
    /// Physical frame times accompany lines through the completed-callback hand-off.
    /// They classify clicks and sensor continuity; they never schedule, pace
    /// or replay pointer motion.
    var onTimedText: ((String, [Double]) -> Void)?
    var onLight: ((Double, Double, Double) -> Void)?
    var onSensor: ((Int) -> Void)?
    var onSleep: ((Bool) -> Void)?
    var onLog: ((String) -> Void)?
    private let context: JSContext
    private var api: JSValue?
    private var timers: [Int: Timer] = [:]
    private struct Output { var line: String; let time: Double }
    private var pending: [Output] = []
    private var flushScheduled = false, dead = false, flushing = false
    private var inputDepth = 0
    private let clock: () -> Double

    init?(sources: Sources, clock: @escaping () -> Double = { ProcessInfo.processInfo.systemUptime }) {
        guard let context = JSContext() else { return nil }
        self.context = context; self.clock = clock
        context.name = "Magic Wand Sense"
        context.exceptionHandler = { [weak self] _, exception in self?.onLog?("JS_EXCEPTION " + (exception?.toString() ?? "?")) }
        let native = JSValue(newObjectIn: context)!
        let now: @convention(block) () -> Double = { [weak self] in self?.clock() ?? 0 }
        let schedule: @convention(block) (Int, Double, Bool) -> Void = { [weak self] id, ms, repeating in self?.schedule(id, ms: ms, repeating: repeating) }
        let cancel: @convention(block) (Int) -> Void = { [weak self] id in self?.timers.removeValue(forKey: id)?.invalidate() }
        let text: @convention(block) (String, Double) -> Void = { [weak self] line, time in self?.emit(line, at: time) }
        let light: @convention(block) (Double, Double, Double) -> Void = { [weak self] r, g, b in self?.onLight?(r, g, b) }
        let sensor: @convention(block) (Int) -> Void = { [weak self] mode in self?.onSensor?(mode) }
        let sleep: @convention(block) (Bool) -> Void = { [weak self] manual in self?.onSleep?(manual) }
        let logger: @convention(block) (String) -> Void = { [weak self] line in self?.onLog?(line) }
        for (name, block) in [("now", now as Any), ("schedule", schedule), ("cancel", cancel), ("text", text),
                              ("light", light), ("imu", sensor), ("sleep", sleep), ("log", logger)] {
            native.setObject(block, forKeyedSubscript: name as NSString)
        }
        context.setObject(native, forKeyedSubscript: "__wandNative" as NSString)
        context.evaluateScript(sources.shim, withSourceURL: URL(string: "wand://docs/sim/espruino.js"))
        context.evaluateScript(sources.host, withSourceURL: URL(string: "wand://device/sense/wand-sense-host.js"))
        guard let api = context.evaluateScript("WandSenseHost.create(globalThis, __wandNative)"), api.isObject else { return nil }
        self.api = api
    }

    /// The Puck's saved boot, on the Mac. Returns false if any part failed:
    /// the receiver's handshake then reports the bridge as not ready.
    func boot(_ s: Sources, zero: String?, runtime: String, revision: String, pointerGain: Double = 1, hasTouchFollow: Bool = false, hasNativeMouseDrag: Bool = false) -> Bool {
        guard let api, !dead else { return false }
        let options: [String: Any] = ["pointerGain": pointerGain, "hasTouchFollow": hasTouchFollow, "hasNativeMouseDrag": hasNativeMouseDrag]
        let result = api.invokeMethod("boot", withArguments: [s.base, s.bridge, s.power, zero ?? "", runtime, revision, options])
        return result?.toBool() ?? false
    }

    /// One receiver queue() command, with Espruino console semantics.
    func send(_ command: String) { guard !dead else { return }; api?.invokeMethod("repl", withArguments: [command]) }

    /// Power may arrive during the warning or the last radio exchange.
    /// A real switch chord still owns its own warning and standby.
    func cancelAutomaticSleep() {
        send("if(!global.wandPowerManual){if(global.wandPowerWarnCancel)global.wandPowerWarnCancel();global.wandPowerStandby=false;if(global.setWandDeskSleeping)global.setWandDeskSleeping(false);if(typeof wandGyro==='function')wandGyro();}")
    }

    /// Reapply mounting and pointer-only gain after loading a fresh bridge.
    /// Debug pause: keep the board streaming 104 Hz gyro and accelerometer for
    /// the dashboard. The canonical program still sees only its own requested rate.
    func holdSensor(_ on: Bool) {
        guard !dead else { return }
        api?.invokeMethod("holdSensor", withArguments: [on])
    }
    func configurePointer(_ gain: Double) {
        guard !dead else { return }
        api?.invokeMethod("configurePointer", withArguments: [gain])
    }

    /// LED-only, eight-second demonstration; it never evaluates supplied code.
    func lightDemo(_ on: Bool) -> Bool {
        guard !dead else { return false }
        return api?.invokeMethod("lightDemo", withArguments: [on])?.toBool() ?? false
    }

    // One sample of actual posted distance, not raw gyro speed or cursor
    // coordinates. The virtual device owns the light, including its fades.
    private var activityLight = false
    private var activitySample: (at:Double, travel:Double)?
    func configureActivity(enabled:Bool, version:Int) {
        guard !dead else {return}
        activityLight = enabled && version != 1
        activitySample = nil
        _ = api?.invokeMethod("activityLight",withArguments:[
            activityLight, version != 1, activityLight && (version == 0 || version >= 3),
            activityLight && (version == 0 || version >= 4), activityLight && version == 0
        ])
    }
    func sampleTravel(_ travel:Double, at now:Double) {
        guard activityLight, !dead else {return}
        guard let old=activitySample, now>=old.at, now-old.at<0.2, travel>=old.travel else {
            activitySample=(now,travel);return
        }
        guard now-old.at>=0.04 else {return}
        activitySample=(now,travel)
        guard travel>old.travel else {return}
        _ = api?.invokeMethod("pointerPace",withArguments:[(travel-old.travel)/(now-old.at)])
    }
    func hudLight(_ phase:String) {
        guard activityLight, !dead else {return}
        _ = api?.invokeMethod("hudLight",withArguments:[phase])
    }

    func setPulseRate(voice: Bool, rate: Double) {
        guard !dead, rate.isFinite, rate >= 0 else {return}
        _ = api?.invokeMethod("pulseRate", withArguments: [voice ? "voice" : "scroll", rate])
    }

    /// A normalised brightness target, sampled only on the existing light clock.
    func clearRecordingLevel() {
        guard !dead else {return}
        _ = api?.invokeMethod("recordingLevel", withArguments: [NSNull()])
    }
    func setRecordingLevel(_ level: Double) {
        guard !dead, layeredRecording == true, level.isFinite, (0...1).contains(level) else { return }
        _ = api?.invokeMethod("recordingLevel", withArguments: [level])
    }

    func setRecordingBrightness(_ percent: Int) {
        guard !dead else { return }
        _ = api?.invokeMethod("recordingBrightness", withArguments: [percent])
    }

    // Only cross into JavaScript when the contact or its setting changes.
    // nil restores the original mode lights. This cache dies with the link.
    var touchLightEnabled = false
    // A new virtual device starts with the same setting as the real controller.
    // The host owns the clock, so changing a choice never restarts the pulse.
    private var layeredRecording: Bool?
    func setLayeredRecording(_ enabled:Bool) {
        guard !dead, layeredRecording != enabled else {return}
        layeredRecording=enabled
        _ = api?.invokeMethod("layeredRecording",withArguments:[enabled])
    }
    func drawingLight(_ rgb:Int?) {
        guard !dead else {return}
        _ = api?.invokeMethod("drawingLight", withArguments:[rgb ?? -1])
    }
    func showCorner(_ position:String) {
        guard !dead else {return}
        _ = api?.invokeMethod("cornerLight", withArguments:[position])
    }
    var touchLightVersion=0
    private var shownTouchVersion=0
    private var shownTouch: Bool?
    func showTouch(_ touched: Bool) {
        let contact = touchLightEnabled ? touched : nil
        guard !dead, contact != shownTouch || shownTouchVersion != touchLightVersion else { return }
        shownTouchVersion=touchLightVersion
        shownTouch = contact
        _ = api?.invokeMethod("touchLight", withArguments: [touchLightEnabled, touched, touchLightVersion])
    }

    /// Outside the contact display, a sent click briefly acknowledges in blue.
    func clickLight() {
        guard !dead else { return }
        _ = api?.invokeMethod("clickLight", withArguments: [])
    }

    /// Use the second press's sample time, even if its delivery to the Mac was late. — GPT-6.3 Astra
    func shortenDragPressGuard(at time: Double) {
        guard !dead, time.isFinite else { return }
        api?.invokeMethod("shortenDragPressGuard", withArguments: [time])
    }

    /// Apply one Sense frame at its device-aligned time. Values are already
    /// in Puck units and the Puck body frame.
    func deliver(time: Double, mask: Int, accel: [Int]?, gyro: [Int]?) {
        guard !dead else { return }
        inputDepth += 1
        api?.invokeMethod("deliver", withArguments: [time, mask, accel.map { $0 as Any } ?? NSNull(), gyro.map { $0 as Any } ?? NSNull()])
        inputDepth -= 1
        if inputDepth == 0 { flushPending() }
    }

    func battery(volts: Double?, percent: Int?) {
        api?.invokeMethod("battery", withArguments: [volts.map { $0 as Any } ?? NSNull(), percent.map { $0 as Any } ?? NSNull()])
    }

    func evaluate(_ expression: String) -> JSValue? { dead ? nil : context.evaluateScript(expression) }

    /// A host recenter/cancel invalidates only queued pointer displacement.
    /// Keep button releases, dictation, HUD and power messages in their order.
    func discardPendingPointerMotion() {
        pending=pending.compactMap { output -> Output? in
            let line=output.line
            if line.range(of:"@RAW ") != nil {return nil}
            if let marker=line.range(of:"@WAND ") {
                let values=line[marker.upperBound...].split(separator:",")
                if values.count==3,let button=Int(values[2]),(0...3).contains(button) {
                    return Output(line:String(line[..<marker.lowerBound])+"@WAND 0,0,"+String(button),time:output.time)
                }
            }
            return output
        }
    }

    func teardown() {
        guard !dead else { return }
        dead = true; pending.removeAll()
        api?.invokeMethod("teardown", withArguments: [])
        for timer in timers.values { timer.invalidate() }
        timers.removeAll(); api = nil
    }
    deinit { teardown() }

    private func schedule(_ id: Int, ms: Double, repeating: Bool) {
        guard !dead else { return }
        timers.removeValue(forKey: id)?.invalidate()
        let interval = max(0.001, ms / 1000)
        let timer = WandRunLoop.commonTimer(interval: repeating ? interval : max(0, ms / 1000), repeats: repeating) { [weak self] _ in
            guard let self, !self.dead else { return }
            if !repeating { self.timers.removeValue(forKey: id) }
            self.inputDepth += 1
            self.api?.invokeMethod("fire", withArguments: [id])
            self.inputDepth -= 1
            if self.inputDepth == 0 { self.flushPending() }
        }
        timers[id] = timer
    }

    /// Keep JavaScript non-reentrant, then deliver sensor/timer output as soon
    /// as its outer callback returns. No extra scheduling turn delays movement.
    /// Console/boot output stays deferred so its callers can finish setup.
    /// Suggested by Gemini 4 Neon; implemented by GPT-6.1 Sol. — GPT-6.1 Sol
    private func emit(_ line: String, at time: Double) {
        guard !dead else { return }
        let at = time.isFinite ? time : clock()
        pending.append(contentsOf:line.split(separator:"\n",omittingEmptySubsequences:false).map{Output(line:String($0),time:at)})
        guard inputDepth == 0, !flushing, !flushScheduled else { return }
        flushScheduled = true
        WandInputLane.shared.async { [weak self] in
            guard let self else { return }
            self.flushScheduled = false
            self.flushPending()
        }
    }

    /// Drain only after JavaScript returns; callbacks may enqueue more output
    /// without re-entering the current receiver callback. — GPT-6.1 Sol
    private func flushPending() {
        guard !dead, !flushing, inputDepth == 0 else { return }
        flushing = true
        defer { flushing = false }
        while !dead, !pending.isEmpty {
            let batch = self.pending; self.pending.removeAll(keepingCapacity:true)
            let text = batch.map(\.line).joined(separator:"\n") + "\n"
            if let timed = self.onTimedText { timed(text,batch.map(\.time)) }
            else { self.onText?(text) }
        }
    }
}
