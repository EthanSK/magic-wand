import Foundation
import AppKit

// Observe recording without sending media/recording commands to Agent Flow.
final class WandRecordingState {
    typealias Session = () -> String?
    private let center: NotificationCenter
    private let cache: URL
    private let session: Session
    private let usesNativeSession:Bool
    private var observers: [NSObjectProtocol] = []
    private var owner: String?
    private(set) var isRecording = false
    var onChange: ((Bool) -> Void)?
    // Agent Flow publishes only the speed of its visible rainbow. A speed
    // is never permission to start recording or to turn on the red light.
    static let outlineSpeed = "com.ethansk.voiceink.recordingOutlineSpeed.v1"
    var onOutlineSpeed: ((Double) -> Void)?
    // A level is a transient visual hint from an already confirmed session.
    // No audio is requested and no level goes to status, cache or logs.
    static let meterLevel = "com.ethansk.voiceink.recordingLevel.v1"
    var onLevel: ((Double) -> Void)?
    static let started = "com.ethansk.voiceink.recordingStarted"
    static let stopped = ["com.ethansk.voiceink.recordingStopped", "com.ethansk.voiceink.recordingStoppedPreservingPlayback"]
    init(center: NotificationCenter = DistributedNotificationCenter.default(), cache: URL, session: Session? = nil) {
        self.center=center; self.cache=cache; self.session=session ?? WandRecordingState.agentFlowSession;self.usesNativeSession=session == nil
    }
    private static let agentFlowIdentity=WandAgentFlowIdentity()
    static func agentFlowSession() -> String? {agentFlowIdentity.session}
    /// Resolve native process metadata on main before the input owner starts.
    static func prepareNativeIdentity() { precondition(Thread.isMainThread); _ = agentFlowIdentity }
    func start() {
        owner=session()
        if let data=try? Data(contentsOf:cache),
           let value=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           let savedOwner=value["session"] as? String, savedOwner == owner {
            isRecording=value["recording"] as? Bool ?? false
        }
        observers.append(center.addObserver(forName:Notification.Name(Self.started),object:nil,queue:.main){[weak self] _ in self?.recordingNotice(true)})
        observers.append(center.addObserver(forName:Notification.Name(Self.outlineSpeed),object:nil,queue:.main){[weak self] note in
            guard let number=note.userInfo?["lapsPerSecond"] as? NSNumber,
                  CFGetTypeID(number) != CFBooleanGetTypeID() else{return}
            let rate=number.doubleValue
            guard rate.isFinite, rate>=0 else{return}
            if WandInputLane.shared.isCurrent { self?.receiveSpeed(rate) }
            else { WandInputLane.shared.async { [weak self] in self?.receiveSpeed(rate) } }
        })
        observers.append(center.addObserver(forName:Notification.Name(Self.meterLevel),object:nil,queue:.main){[weak self] note in
            guard note.object == nil, note.userInfo?.count == 1,
                  let number = note.userInfo?["level"] as? NSNumber,
                  CFGetTypeID(number) != CFBooleanGetTypeID(), number.doubleValue.isFinite,
                  (0...1).contains(number.doubleValue) else {return}
            let level = number.doubleValue, at = ProcessInfo.processInfo.systemUptime
            if WandInputLane.shared.isCurrent { self?.receiveLevel(level, at:at) }
            else { WandInputLane.shared.async { [weak self] in self?.receiveLevel(level, at:at) } }
        })
        for name in Self.stopped {
            observers.append(center.addObserver(forName:Notification.Name(name),object:nil,queue:.main){[weak self] _ in self?.recordingNotice(false)})
        }
        persist()
    }
    func refresh() {
        let current=session()
        guard current != owner else{return}
        owner=current; set(false)
    }
    private func recordingNotice(_ active: Bool) {
        // Resolve a launch-notice race on the notification's main owner. Only
        // the cached value crosses to input; main never waits for input here.
        if active && usesNativeSession {Self.agentFlowIdentity.refreshIfMissing()}
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.async { self.receive(active) }; return }
        receive(active)
    }
    private func receiveLevel(_ level: Double, at: Double) {
        guard isRecording, let owner, session()==owner, ProcessInfo.processInfo.systemUptime-at < 0.25 else { return }
        onLevel?(level)
    }
    private func receiveSpeed(_ speed:Double) {
        guard isRecording, let owner, session()==owner else{return}
        onOutlineSpeed?(speed)
    }
    private func receive(_ active: Bool) {
        owner=session()
        set(active && owner != nil)
    }
    private func set(_ active:Bool) {
        let changed=isRecording != active
        isRecording=active;persist()
        if changed {onChange?(active)}
    }
    private func persist() {
        let value:[String:Any] = ["session":owner ?? "", "recording":isRecording]
        if let data=try? JSONSerialization.data(withJSONObject:value) {try? data.write(to:cache,options:.atomic)}
    }
    deinit {for observer in observers {center.removeObserver(observer)}}
}


/// NSWorkspace owns process lifecycle. Repeated bundleURL/launchDate queries can
/// synchronously wait on Launch Services on the same thread as pointer input.
private final class WandAgentFlowIdentity {
    private let workspace=NSWorkspace.shared
    private let lock=NSLock()
    private var observers:[NSObjectProtocol]=[]
    private var pid:pid_t?,cachedSession:String?
    var session:String? {lock.lock();defer{lock.unlock()};return cachedSession}
    init() {
        if Thread.isMainThread { start() }
        else { DispatchQueue.main.async { self.start() } }
    }
    private func start() {
        let center=workspace.notificationCenter
        observers.append(center.addObserver(forName:NSWorkspace.didLaunchApplicationNotification,object:nil,queue:.main){[weak self] note in
            guard let app=note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else{return}
            self?.accept(app)
        })
        observers.append(center.addObserver(forName:NSWorkspace.didTerminateApplicationNotification,object:nil,queue:.main){[weak self] note in
            guard let self,let app=note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else{return}
            let endedPID=app.processIdentifier
            self.lock.lock();defer{self.lock.unlock()}
            if endedPID==self.pid {self.pid=nil;self.cachedSession=nil}
        })
        refreshIfMissing()
    }
    func refreshIfMissing() {
        guard Thread.isMainThread else {DispatchQueue.main.async {self.refreshIfMissing()};return}
        guard session == nil else{return}
        for app in workspace.runningApplications {accept(app)}
    }
    private func accept(_ app:NSRunningApplication) {
        precondition(Thread.isMainThread)
        guard app.bundleIdentifier=="com.ethansk.VoiceInkPlusPlus",
              app.bundleURL?.standardizedFileURL.path=="/Applications/AgentFlow.app",let date=app.launchDate else{return}
        let process=app.processIdentifier,value="\(app.processIdentifier):\(date.timeIntervalSince1970)"
        lock.lock();pid=process;cachedSession=value;lock.unlock()
    }
    deinit {for observer in observers {workspace.notificationCenter.removeObserver(observer)}}
}
