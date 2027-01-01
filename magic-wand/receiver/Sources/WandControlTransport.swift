// Local Receiver commands to Agentic Mouse and the dictation controller.
import AppKit
import Foundation
import Darwin

/// Same-user local datagrams. Never impersonates an ordinary mouse source.
final class WandControlTransport {
    private let agenticPath: String
    private let speechPath: String
    private var gestureID: String?
    private var sequence = 0
    private var lastGestureID: String?
    private(set) var speechPressed = false

    init(agenticPath: String = "/Library/Application Support/org.pqrs/tmp/user/\(geteuid())/user_command_receiver.sock",
         speechPath: String = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/VoiceInkPlusPlus/MouseInput/p.sock").path) {
        self.agenticPath = agenticPath
        self.speechPath = speechPath
    }

    /// Test seam: replaces the socket write. Same contract as `socketSend`.
    var deliver: (([String: Any], String, Int) -> Bool)?
    @discardableResult
    private func send(_ object: [String: Any], path: String, limit: Int) -> Bool {
        if let deliver { return deliver(object, path, limit) }
        return socketSend(object, path: path, limit: limit)
    }
    private func socketSend(_ object: [String: Any], path: String, limit: Int) -> Bool {
        var metadata = stat()
        guard lstat(path, &metadata) == 0, metadata.st_uid == geteuid(),
              metadata.st_mode & S_IFMT == S_IFSOCK, metadata.st_mode & 0o022 == 0,
              let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
              data.count <= limit else { return false }
        let fd = socket(AF_UNIX, SOCK_DGRAM, 0)
        guard fd >= 0 else { return false }
        defer { close(fd) }
        _ = fcntl(fd, F_SETFL, O_NONBLOCK)
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8) + [0]
        guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { return false }
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        let result = data.withUnsafeBytes { payload in
            withUnsafePointer(to: &address) { pointer in
                pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    sendto(fd, payload.baseAddress, data.count, 0, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
                }
            }
        }
        return result == data.count
    }

    /// Ethan's debug pause (WandActionPause): no new HUD, review, screenshot or
    /// dictation command leaves the receiver. Closing the wand's own HUD session
    /// is still allowed, and nothing is sent to Agent Flow, so a recording in
    /// progress is never stopped. `refused` counts blocked commands for tests.
    var suspended = false { didSet { if suspended { resetAdjustment(); touchHint(false); discardPendingPersistent(keepingCleanup:true) } } }
    private(set) var refused = 0
    private func allowed() -> Bool { if suspended { refused += 1 }; return !suspended }

    func beginHUD() -> Bool {
        guard allowed() else { return false }
        cancelHUD(reason: "user")
        let id = UUID().uuidString
        gestureID = id; lastGestureID = id; sequence = 0
        let sent = send(["command":"agentic_mouse_wand_selection", "version":1,
                         "phase":"begin", "gesture_id":id, "seq":sequence], path:agenticPath, limit:512)
        if !sent { gestureID = nil; lastGestureID = nil }
        return sent
    }

    func updateHUD(x: Double, y: Double, ending: Bool = false) -> Bool {
        guard allowed(), let id = gestureID, x.isFinite, y.isFinite, abs(x) <= 7200, abs(y) <= 7200 else { return false }
        sequence += 1
        let sent = send(["command":"agentic_mouse_wand_selection", "version":1,
                         "phase":ending ? "end" : "update", "gesture_id":id, "seq":sequence,
                         "x_deg":x, "y_deg":y], path:agenticPath, limit:512)
        if ending || !sent { gestureID = nil }
        return sent
    }

    func cancelHUD(reason: String = "disconnect") {
        guard let id = gestureID ?? (reason == "disconnect" ? lastGestureID : nil) else { return }
        sequence += 1
        _ = send(["command":"agentic_mouse_wand_selection", "version":1,
                  "phase":"cancel", "gesture_id":id, "seq":sequence, "reason":reason], path:agenticPath, limit:512)
        gestureID = nil; lastGestureID = nil
    }

    // Agentic Mouse rejects a whole appearance packet for one unknown key.
    // Look up its build on launch, never on a press or pointer movement.
    // Keep Launch Services and bundle reads off the Wand input run loop.
    private var hudObservers: [NSObjectProtocol] = []
    func observeHUDApplication() {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.hudObservers.isEmpty else { return }
            let center = NSWorkspace.shared.notificationCenter
            let identifier = "com.ethan.agentic-mouse"
            let refresh = { [weak self] in
                let apps = NSRunningApplication.runningApplications(withBundleIdentifier: identifier)
                    .filter { !$0.isTerminated && $0.bundleURL?.standardizedFileURL.path == "/Applications/AgenticMouse.app" }
                let build = apps.count == 1 ? apps[0].bundleURL.flatMap(Self.hudBuild) : nil
                WandInputLane.shared.async { [weak self] in self?.hudApplicationChanged(build: build) }
            }
            for name in [NSWorkspace.didLaunchApplicationNotification, NSWorkspace.didTerminateApplicationNotification] {
                self.hudObservers.append(center.addObserver(forName: name, object: nil, queue: .main) { note in
                    guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                          app.bundleIdentifier == identifier else { return }
                    refresh()
                })
            }
            refresh()
        }
    }
    private static func hudBuild(_ url: URL) -> Int? {
        // Bundle caches Info.plist by URL, including across an in-place app update.
        guard let data = try? Data(contentsOf: url.appendingPathComponent("Contents/Info.plist")),
              let info = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
              info["CFBundleIdentifier"] as? String == "com.ethan.agentic-mouse",
              let value = info["CFBundleVersion"] as? String else { return nil }
        return Int(value)
    }
    deinit {
        for observer in hudObservers { NSWorkspace.shared.notificationCenter.removeObserver(observer) }
    }

    private var persistentID = UUID().uuidString
    private var persistentSequence=0
    // The Mouse owns the actual highlighted cell. Match its one-shot echo
    // to a delivered aim report, without another packet on the input path.
    // 64 covers 120 ms at the highest 416 Hz sensor rate.
    private var sentMotion = Array(repeating: (id: "", sequence: 0, time: 0.0), count: 64)
    private var throughHighlight = 0
    var selectionLight = false {
        didSet { if !selectionLight { throughHighlight = persistentSequence } }
    }
    func acceptHighlight(_ id:String, sequence:Int) -> Bool {
        guard selectionLight, !suspended, hudApplicationBuild >= 560,
              id == persistentID, sequence > throughHighlight, sequence <= persistentSequence else { return false }
        let record = sentMotion[sequence % sentMotion.count]
        guard record.id == id, record.sequence == sequence, (0...0.12).contains(monotonicNow() - record.time) else { return false }
        throughHighlight = sequence
        return true
    }
    // Associate the reply with this physical release only. Old Mouse builds
    // send no reply and retain the original touch-to-aim behaviour.
    var resumesAfterAdjustment=false { didSet { if !resumesAfterAdjustment { resetAdjustment() } } }
    private(set) var releasedAfterHold=false
    private var lastChoiceID:String?, resumeID:String?
    private func resetAdjustment() { lastChoiceID=nil;resumeID=nil }
    func acceptAdjustment(_ id:String)->Bool {
        guard resumesAfterAdjustment,!suspended,lastChoiceID==id else {return false}
        lastChoiceID=nil
        resumeID=id
        return true
    }
    /// State-changing HUD packets retain order only within the current live
    /// session. Motion is cumulative and never queued. Pause/dismiss/reset
    /// invalidate earlier actions; a busy main queue never extends the deadline.
    private struct Pending { let packet:[String:Any]; let queuedAt:TimeInterval }
    private var outbox:[Pending]=[]
    private var flushScheduled=false,flushGeneration:UInt64=0
    private(set) var droppedPackets=0
    var retryDelay:TimeInterval=0.015
    var monotonicNow:()->TimeInterval = {ProcessInfo.processInfo.systemUptime}
    private func cleanup(_ packet:[String:Any])->Bool { ["dismiss","park"].contains(packet["phase"] as? String ?? "") }
    func discardPendingPersistent(keepingCleanup:Bool=false) {
        throughHighlight = persistentSequence
        let before=outbox.count
        outbox=keepingCleanup ? outbox.filter{cleanup($0.packet)} : []
        droppedPackets+=before-outbox.count
        flushGeneration &+= 1;flushScheduled=false
        if !outbox.isEmpty {flushOutbox()}
    }
    // The Receiver owns Ethan’s HUD colours. Resend on entry so restarting
    // Agentic Mouse cannot reset the choice. Cosmetic feedback never queues
    // ahead of input or takes a sequence number from an active gesture.
    private var hudAimPercent = 100
    private var keepFollowUpsOpen = false
    private var movableHUD = false, smoothHUDSelection = false, natureTrail = false
    private var nearestHUDSelection = true
    // Ethan wants one quieter detail of each Home scene, independently
    // of the ivy. Older Mouse builds reject an unfamiliar field, including
    // the rest of the appearance packet. Never add it to input. — GPT-6.3 Astra
    private var hudAnimations = true
    private var hudTransitions = true
    var supportsHUDTaps: Bool { hudApplicationBuild >= 564 }

    /// A counted tap run is already complete. Never queue, retry or replay it.
    func switchApps(steps: Int, origin: pid_t) -> Bool {
        guard allowed(), supportsHUDTaps, (2...64).contains(steps), origin > 1, outbox.isEmpty else { return false }
        return send(["command":"agentic_mouse_wand_switch", "version":1, "steps":steps,
                     "origin":Int(origin), "sent":monotonicNow()], path:agenticPath, limit:256)
    }
    private var calmHUDScenes = false
    // Ethan wants the Home pictures even when the ivy is off. Only the new
    // Mouse understands that split. Never enable ivy to approximate it.
    private var hudBackgrounds = false
    var physicalGestureRun: (() -> Int?)?
    // A completed VS Code swipe is ephemeral. No HUD state, outbox, retry,
    // app launch or key fallback if a recipient is absent or too old.
    var supportsEditorHistory: Bool { hudApplicationBuild >= 565 }
    @discardableResult
    func editorHistory(id: UUID, back: Bool, pid: Int32, window: Int, viewportWidth: Int, lineHeight: Int, completedAt: TimeInterval) -> Bool {
        let age = monotonicNow() - completedAt
        guard allowed(), supportsEditorHistory, pid > 0, window > 0, UInt32(exactly: window) != nil,
              (1...65_535).contains(viewportWidth), (6...160).contains(lineHeight),
              (0...0.25).contains(age) else { return false }
        return send(["command":"agentic_mouse_wand_history", "version":1,
                     "direction":back ? "back":"forward", "id":id.uuidString,
                     "pid":Int(pid), "windowNumber":window,
                     "viewportWidth":viewportWidth, "lineHeight":lineHeight,
                     "sentAt":Int64((Date().timeIntervalSince1970 - age) * 1000)],
                    path:agenticPath, limit:256)
    }
    var supportsAppGestures: Bool { hudApplicationBuild >= 559 }
    var supportsHUDBackgrounds: Bool { hudApplicationBuild >= 557 }
    var hudPicturesEnabled: Bool { supportsHUDBackgrounds ? hudBackgrounds : natureTrail && supportsCalmHUDScenes }
    var supportsCalmHUDScenes: Bool { hudApplicationBuild >= 548 }
    private var hudApplicationBuild = 0
    func hudApplicationChanged(build: Int?) {
        let next = build ?? 0
        guard next != hudApplicationBuild else { return }
        throughHighlight = persistentSequence
        hudApplicationBuild = next
        if next > 0 { sendAppearance() }
    }
    private var hudPowder = 0
    func hudPreferences(aim: Int, followUps: Bool, colours: Bool, powder: Int = 0, movable: Bool = false,
                        smooth: Bool = false, nearestOnReach: Bool = true, animations: Bool = true, transitions: Bool = true, backgrounds: Bool = false,
                        calmScenes: Bool = false, natureTrail: Bool = false) {
        let changed = aim != hudAimPercent || followUps != keepFollowUpsOpen || hudPowder != powder ||
            movableHUD != movable || smoothHUDSelection != smooth || (hudApplicationBuild >= 524 && self.natureTrail != natureTrail)
            || (hudApplicationBuild >= 526 && nearestHUDSelection != nearestOnReach)
            || (supportsHUDBackgrounds && hudBackgrounds != backgrounds)
            || (supportsCalmHUDScenes && calmHUDScenes != calmScenes)
            || (supportsHUDTaps && hudTransitions != transitions)
            || hudAnimations != animations
        hudAnimations = animations
        hudTransitions = transitions
        hudBackgrounds = backgrounds
        calmHUDScenes = calmScenes
        nearestHUDSelection = nearestOnReach
        self.natureTrail = natureTrail
        smoothHUDSelection = smooth
        movableHUD = movable
        hudPowder = powder
        hudAimPercent = aim
        keepFollowUpsOpen = followUps
        if hudColours != colours { hudColours = colours }
        else if changed { sendAppearance() }
    }
    var hudColours: Bool? {
        didSet { if let oldValue, hudColours != oldValue { sendAppearance() } }
    }
    private func sendAppearance() {
        guard let hudColours, !suspended else { return }
        var packet: [String:Any] = ["command":"agentic_mouse_wand_control", "version":1,
                                    "phase":"appearance", "newColors":hudColours]
        if hudApplicationBuild >= 512 {
            packet["aimPercent"] = hudAimPercent
            packet["keepFollowUpsOpen"] = keepFollowUpsOpen
        }
        if hudApplicationBuild >= 519 {
            packet["trailIntensity"] = hudPowder
            packet["movable"] = movableHUD
        }
        if hudApplicationBuild >= 523 { packet["smoothHUDSelection"] = smoothHUDSelection }
        if hudApplicationBuild >= 526 { packet["nearestHUDSelection"] = nearestHUDSelection }
        // 549 can keep the still artwork. On older versions restrict only
        // the appearance fields they already understand. Never change aim.
        if hudApplicationBuild >= 549 {
            packet["hudAnimations"] = hudAnimations
        } else if !hudAnimations {
            if hudApplicationBuild >= 519 { packet["trailIntensity"] = 0 }
            if hudApplicationBuild >= 523 { packet["smoothHUDSelection"] = false }
        }
        if supportsHUDTaps { packet["hudTransitions"] = hudTransitions }
        if supportsHUDBackgrounds { packet["hudBackgrounds"] = hudBackgrounds }
        if supportsCalmHUDScenes { packet["calmHUDScenes"] = calmHUDScenes }
        if hudApplicationBuild >= 524 { packet["natureTrail"] = natureTrail && (hudAnimations || hudApplicationBuild >= 549) }
        _ = send(packet, path:agenticPath, limit:512)
    }
    // A hint describes the current input state. It cannot advance a
    // gesture or hold up a press. Never generate a stream of idle packets.
    private var hintShown=false
    func touchHint(_ needed:Bool) {
        guard needed != hintShown, !suspended || !needed else { return }
        if send(["command":"agentic_mouse_wand_control","version":1,"phase":"touch","needed":needed],
                path:agenticPath,limit:512) {hintShown=needed}
    }
    func persistent(_ phase:String,x:Double=0,y:Double=0,mouseX:Double?=nil) {
        guard phase == "dismiss" || phase == "park" || allowed() else {return}
        // A dismiss ends the journey; no older refused selection may precede it.
        if phase == "dismiss" || phase == "appSpecific" {discardPendingPersistent()}
        if phase == "open" || phase == "appSpecific" { sendAppearance() }
        if ["open","appSpecific","hover","navigate","press","activate","choose","dismiss","toggleReview"].contains(phase) {persistentID=UUID().uuidString;persistentSequence=0;throughHighlight=0}
        if phase != "hover" && phase != "motion" && phase != "park" {
            resetAdjustment()
            if resumesAfterAdjustment && (phase=="choose" || phase=="activate") {
                lastChoiceID=persistentID
                releasedAfterHold = phase=="choose"
            }
        }
        persistentSequence += 1
        var packet:[String:Any] = ["command":"agentic_mouse_wand_control","version":1,"phase":phase,"id":persistentID,
                "seq":persistentSequence,"x":x,"y":y]
        // Legacy Mouse rejects unknown keys. Preserve its exact wire format.
        if supportsAppGestures, phase == "motion" || phase == "navigate",
           let run = physicalGestureRun?() {
            packet["gestureRun"] = run
            packet["gestureSent"] = monotonicNow()
        }
        if phase=="hover",let resumeID {
            packet["resumeAdjustment"]=resumeID
            self.resumeID=nil
        }
        if phase=="motion",let mouseX,mouseX.isFinite,abs(mouseX)<=7_200_000 {packet["mouseX"]=mouseX}
        if phase == "motion" {
            guard outbox.isEmpty else { return }
            if !send(packet,path:agenticPath,limit:512) { droppedPackets += 1 }
            else if selectionLight && hudApplicationBuild >= 560 {
                sentMotion[persistentSequence % sentMotion.count] = (persistentID, persistentSequence, monotonicNow())
            }
            return
        }
        if phase != "qualify" { throughHighlight = persistentSequence }
        guard outbox.count<64 else {discardPendingPersistent();droppedPackets+=1;return}
        outbox.append(Pending(packet:packet,queuedAt:monotonicNow()))
        flushOutbox()
    }
    // Only a delivered HUD action can explain a subsequent app switch.
    var onHUDLight: ((String)->Void)?
    var onHUDAction: (() -> Void)?
    private func flushOutbox() {
        while let pending=outbox.first {
            guard monotonicNow()-pending.queuedAt<=1 else {discardPendingPersistent();return}
            if suspended && !cleanup(pending.packet) {outbox.removeFirst();droppedPackets+=1;continue}
            guard send(pending.packet,path:agenticPath,limit:512) else {
                guard !flushScheduled else {return}
                flushScheduled=true;let generation=flushGeneration
                WandInputLane.shared.asyncAfter(deadline:.now()+retryDelay){[weak self] in
                    guard let self,self.flushGeneration==generation else{return}
                    self.flushScheduled=false;self.flushOutbox()
                }
                return
            }
            if let phase = pending.packet["phase"] as? String,
               phase == "activate" || phase == "choose" || phase == "release" { onHUDAction?() }
            // Only successful transitions. Continuous motion and the
            // heartbeat cannot retrigger a hover or selection flash.
            if let phase=pending.packet["phase"] as? String {onHUDLight?(phase)}
            outbox.removeFirst()
        }
    }
    /// Pending state-changing HUD packets (for tests and diagnostics).
    var pendingPackets:Int {outbox.count}

    /// Ethan's mouse-button triple-click. Agentic Mouse starts its native selected-area
    /// screenshot for a fresh identity and ignores a repeated one; this request
    /// never cancels an active selection and sends no keyboard shortcut itself.
    @discardableResult
    func screenshotStart(id: String = UUID().uuidString) -> Bool {
        guard allowed() else { return false }
        return send(["command":"agentic_mouse_wand_screenshot_start", "version":1, "id":id],
             path:agenticPath, limit:256)
    }

    func speech(down: Bool) -> Bool {
        guard allowed() else { return false }
        guard down != speechPressed else { return true }
        let sent = send(["version":1, "action":"primaryRecordingMouse", "source":"wand",
                         "phase":down ? "down" : "up"], path:speechPath, limit:256)
        speechPressed = down && sent
        return sent
    }

    func cancel() {
        discardPendingPersistent()
        cancelHUD()
        persistent("dismiss")
        cancelSpeechPress()
    }

    /// Agent Flow's cancel drops this Wand press only. An existing recording
    /// stays live. Its normal up could submit the recording during a screenshot.
    func cancelSpeechPress() {
        // Paused: leave Agent Flow's button state alone rather than risk ending a recording.
        guard !suspended else { return }
        if speechPressed {
            _ = send(["version":1, "action":"primaryRecordingMouse", "source":"wand", "phase":"cancel"], path:speechPath, limit:256)
        }
        speechPressed = false
    }
}
