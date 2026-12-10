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
    static let started = "com.ethansk.voiceink.recordingStarted"
    static let stopped = ["com.ethansk.voiceink.recordingStopped", "com.ethansk.voiceink.recordingStoppedPreservingPlayback"]
    init(center: NotificationCenter = DistributedNotificationCenter.default(), cache: URL, session: Session? = nil) {
        self.center=center; self.cache=cache; self.session=session ?? WandRecordingState.agentFlowSession;self.usesNativeSession=session == nil
    }
    private static let agentFlowIdentity=WandAgentFlowIdentity()
    static func agentFlowSession() -> String? {agentFlowIdentity.session}
    func start() {
        owner=session()
        if let data=try? Data(contentsOf:cache),
           let value=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           let savedOwner=value["session"] as? String, savedOwner == owner {
            isRecording=value["recording"] as? Bool ?? false
        }
        observers.append(center.addObserver(forName:Notification.Name(Self.started),object:nil,queue:.main){[weak self] _ in self?.receive(true)})
        for name in Self.stopped {
            observers.append(center.addObserver(forName:Notification.Name(name),object:nil,queue:.main){[weak self] _ in self?.receive(false)})
        }
        persist()
    }
    func refresh() {
        let current=session()
        guard current != owner else{return}
        owner=current; set(false)
    }
    private func receive(_ active: Bool) {
        // A first recording notification can race the workspace launch notice.
        if active && usesNativeSession {Self.agentFlowIdentity.refreshIfMissing()}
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
    private var observers:[NSObjectProtocol]=[]
    private var pid:pid_t?
    private(set) var session:String?
    init() {
        let center=workspace.notificationCenter
        observers.append(center.addObserver(forName:NSWorkspace.didLaunchApplicationNotification,object:nil,queue:.main){[weak self] note in
            guard let app=note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else{return}
            self?.accept(app)
        })
        observers.append(center.addObserver(forName:NSWorkspace.didTerminateApplicationNotification,object:nil,queue:.main){[weak self] note in
            guard let self,let app=note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,app.processIdentifier==self.pid else{return}
            self.pid=nil;self.session=nil
        })
        // One initial lookup happens before the receiver connects to the wand.
        for app in workspace.runningApplications {accept(app)}
    }
    func refreshIfMissing() {
        guard session == nil else{return}
        for app in workspace.runningApplications {accept(app)}
    }
    private func accept(_ app:NSRunningApplication) {
        guard app.bundleURL?.standardizedFileURL.path=="/Applications/AgentFlow.app",let date=app.launchDate else{return}
        pid=app.processIdentifier;session="\(app.processIdentifier):\(date.timeIntervalSince1970)"
    }
    deinit {for observer in observers {workspace.notificationCenter.removeObserver(observer)}}
}
