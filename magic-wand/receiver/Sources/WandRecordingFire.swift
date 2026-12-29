import AppKit
import Foundation

/// Agent Flow can borrow the recording fire, even with no Wand in the room. Its switch is
/// off by default. This is only the link: Agent Flow owns the switch and its microphone,
/// and Magic Trail's settings here own every choice about how the fire looks.
///
/// `WandRecordingState` can't do this job. The names it follows pause browser playback and
/// say nothing when the microphone pauses. Its light, dashboard and update rules still
/// follow those names. — Claude Opus 5.6
///
/// The input lane owns the state. Notifications arrive on main and cross over, and nothing
/// here waits for the other thread. Every message carries the whole state, so a repeat is
/// harmless and the next one repairs a loss.
final class WandRecordingFire {
    /// The reasons Agent Flow's settings can explain.
    enum Status: String { case ready, trailOff, fireOff, paused }

    static let request = Notification.Name("com.ethansk.agentflow.recordingFire.v1")
    static let reply = Notification.Name("com.ethansk.wand-receiver.recordingFire.v1")
    /// Two of the Receiver's five-second checks without an answer, and a little over.
    static let patience = 12.0

    // Ethan wants to see a custom trail while talking about it. Preview
    // changes the appearance only, never the microphone, HUD or device light.
    enum Appearance: String { case electric, fire, nature }
    private(set) var appearance: Appearance?
    private var offersPreview = false
    private(set) var enabled = false, capturing = false
    var burning: Bool { enabled && capturing }
    /// Runs on the input lane, after a real change.
    var onChange: (() -> Void)?

    typealias Watch = (pid_t, @escaping () -> Void) -> (() -> Void)
    private let center: NotificationCenter
    private let send: (Notification) -> Void
    private let isAgentFlow: (pid_t) -> Bool
    private let watch: Watch
    private let now: () -> Double
    private var observer: NSObjectProtocol?
    private var status = Status.ready, told: Status?
    private var owner: pid_t?, unwatch: (() -> Void)?, heard = 0.0

    init(center: NotificationCenter = DistributedNotificationCenter.default(),
         send: @escaping (Notification) -> Void = { note in
             DistributedNotificationCenter.default().postNotificationName(
                 note.name, object: nil, userInfo: note.userInfo, deliverImmediately: true)
         },
         isAgentFlow: @escaping (pid_t) -> Bool = {
             NSRunningApplication(processIdentifier: $0)?.bundleIdentifier == "com.ethansk.VoiceInkPlusPlus"
         },
         watch: @escaping Watch = WandRecordingFire.watchExit,
         now: @escaping () -> Double = { ProcessInfo.processInfo.systemUptime }) {
        self.center = center; self.send = send
        self.isAgentFlow = isAgentFlow; self.watch = watch; self.now = now
    }

    /// Agent Flow may have been running for days, or recording already. Ask it once.
    func start(status: Status) {
        guard observer == nil else { return }
        self.status = status
        observer = center.addObserver(forName: Self.request, object: nil, queue: .main) { [weak self] note in
            self?.receive(note)
        }
        post(asking: true)
    }

    /// Quitting. Put the fire out before anything else winds down.
    func stop() {
        if let observer { center.removeObserver(observer) }
        observer = nil
        forget()
    }

    /// Called by the Receiver's own five-second check. There is no timer here, and nothing
    /// is sent while the switch is off or nobody is recording. `recording` is the older
    /// public notice, so a lost start is found as well as a lost stop.
    func refresh(recording: Bool) {
        guard enabled, capturing || recording else { return }
        if capturing && now() - heard > Self.patience {
            capturing = false; appearance = nil
            onChange?()
        }
        post(asking: true)
    }

    /// Called often, sends only a real change, and only while Agent Flow is interested.
    func offerPreview(_ value: Bool) {
        guard offersPreview != value else { return }
        offersPreview = value
        if !value && appearance != nil { appearance = nil; onChange?() }
        if enabled { post(asking: false) }
    }

    func report(_ next: Status) {
        status = next
        if enabled && told != next { post(asking: false) }
    }

    private func post(asking: Bool) {
        told = status
        var info: [String:Any] = ["version":1, "pid":Int(getpid()), "status":status.rawValue, "asks":asking]
        if offersPreview { info["trailPreview"] = true }
        send(Notification(name: Self.reply, object:nil, userInfo:info))
    }

    /// Main thread. Launch Services answers here, never on the input lane.
    private func receive(_ note: Notification) {
        guard let info = note.userInfo, Self.whole(info["version"]) == 1,
              let number = Self.whole(info["pid"]), let pid = pid_t(exactly: number), pid > 0,
              let enabled = Self.flag(info["enabled"]), let capturing = Self.flag(info["capturing"]),
              let asks = Self.flag(info["asks"]), isAgentFlow(pid) else { return }
        let look = (info["appearance"] as? String).flatMap(Appearance.init(rawValue:))
        let accept = { [weak self] in
            guard let self, self.observer != nil else { return }
            self.accept(pid: pid, enabled: enabled, capturing: enabled && capturing, look:look)
            if asks { self.post(asking: false) }
        }
        if WandInputLane.shared.isCurrent { accept() } else { WandInputLane.shared.async(accept) }
    }

    private func accept(pid: pid_t, enabled: Bool, capturing: Bool, look:Appearance?) {
        heard = now()
        // A quit, a crash and an update all end the process, and macOS says so at once.
        // Watching starts before the change, so an app that is already gone lights nothing.
        if !enabled { unwatch?(); unwatch = nil; owner = nil }
        else if owner != pid {
            unwatch?()
            owner = pid
            unwatch = watch(pid) { [weak self] in
                let ended = { [weak self] in
                    guard let self, self.owner == pid else { return }
                    self.forget()
                }
                if WandInputLane.shared.isCurrent { ended() } else { WandInputLane.shared.async(ended) }
            }
            // It may have ended during the call above, before `unwatch` was stored.
            guard owner == pid else { unwatch?(); unwatch = nil; return }
        }
        change(enabled: enabled, capturing: capturing, look:look)
    }

    private func forget() {
        unwatch?(); unwatch = nil; owner = nil
        change(enabled: false, capturing: false)
    }

    private func change(enabled: Bool, capturing: Bool, look:Appearance? = nil) {
        let next = offersPreview && capturing && status == .ready ? look : nil
        guard self.enabled != enabled || self.capturing != capturing || appearance != next else { return }
        appearance = next
        self.enabled = enabled; self.capturing = capturing
        onChange?()
    }

    /// One kernel event when that process ends. No polling, and no permission needed.
    static func watchExit(_ pid: pid_t, _ ended: @escaping () -> Void) -> (() -> Void) {
        let source = DispatchSource.makeProcessSource(identifier: pid, eventMask: .exit, queue: .main)
        source.setEventHandler { source.cancel(); ended() }
        source.resume()
        // A process that ended before this line may never send its event.
        if kill(pid, 0) != 0 && errno == ESRCH { source.cancel(); ended() }
        return { source.cancel() }
    }

    // A Boolean and a number are both NSNumber once they arrive. Keep them apart.
    private static func flag(_ value: Any?) -> Bool? {
        guard let number = value as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID() else { return nil }
        return number.boolValue
    }
    private static func whole(_ value: Any?) -> Int? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        return Int(exactly: number.doubleValue)
    }

    deinit {
        unwatch?()
        if let observer { center.removeObserver(observer) }
    }
}
