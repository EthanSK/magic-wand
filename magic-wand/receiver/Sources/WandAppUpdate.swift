#if WAND_SPARKLE
import AppKit
import Security
import Sparkle

private enum WandUpdateCopy {
    static let check = "Check for Updates…"
    static let automaticChecks = "Check for updates automatically"
    static let automaticInstalls = "Install updates automatically"
    static let checkHelp = "Check for a new version of Wand Receiver."
    static let checksHelp = "Look for Receiver updates in the background. The Wand can stay asleep."
    static let installsHelp = "Install when the Wand is idle and Agent Flow has finished recording and processing. Firmware updates are separate."

    static func restart(_ version: String) -> String {
        "Wand Receiver \(version) is ready to install. Wand input will pause briefly while the app restarts."
    }

    static func waiting(_ reason: WandAppUpdatePolicy.Wait) -> String {
        switch reason {
        case .wand: return "The update will wait until you finish using the Wand."
        case .agentFlow: return "The update will wait for Agent Flow to finish recording or processing."
        case .firmware: return "Updating the firmware first."
        case .session: return "Your temporary settings are still in use. The update can install when this session ends."
        }
    }
}

extension WandReceiver {
    // Reuse the same hardware-owner boundary as switching Wands. Take the
    // snapshot on the input lane without asking it to wait for UI or IPC.
    var appUpdateActivity: WandAppUpdatePolicy.Activity {
        let flow = senseUpdate.flow
        let unresolved = flow.state != .idle && !(flow.state == .done &&
            senseInfo?.update.firmwareNumber == flow.target && senseInfo?.update.pendingTarget == nil &&
            senseInfo?.update.result == "none")
        let firmware = selectionLocked || unresolved || senseInfo?.update.pendingTarget != nil ||
            (senseInfo?.update.result ?? "none") != "none" ||
            updateWork.active(at: Date().timeIntervalSince1970)
        let inputBusy = !canSwitchWand || senseLink?.switching == true || restoring ||
            buttons != 0 || pointerInputPolicy.touched == true || hudActive || scrollActive ||
            wandShortcutMode != nil || pendingRecenter?.isValid == true || reviewTrace.enabled ||
            loadingRuntime || loadingBridge || loadingPowerPolicy || configuring ||
            (deviceConnected && !ready)
        return .init(updatingFirmware: firmware, usingWand: inputBusy,
                     recording: recording.isRecording, temporarySettings: !settings.sessionValues.isEmpty)
    }
}

/// A signed build can be started by either the user or the existing direct
/// KeepAlive job. Never edit, unload, start or claim an unrelated job.
/// — GPT-6.3 Astra
enum WandAppHandoff {
    private typealias Handoff = WandAppUpdatePolicy.Handoff
    private static var file: URL { support.appendingPathComponent("pending-app-restart.json") }
    private static var background: Bool { CommandLine.arguments.dropFirst().elementsEqual(["--background"]) }

    static var available: Bool {
        // An unsupported or externally managed login item stays under its
        // owner's control. Never arm an install we cannot hand back.
        !background || loadedJob()
    }

    private static func loadedJob() -> Bool {
        let label = "com.ethansk.wand-receiver"
        let plist = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/LaunchAgents/\(label).plist")
        guard let path = Bundle.main.executableURL?.path,
              let data = try? Data(contentsOf: plist),
              let job = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
              job["Label"] as? String == label, job["KeepAlive"] as? Bool == true,
              job["ProgramArguments"] as? [String] == [path, "--background"] else { return false }
        let check = Process(), pipe = Pipe()
        check.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        check.arguments = ["print", "gui/\(getuid())/\(label)"]
        check.standardOutput = pipe
        check.standardError = FileHandle.nullDevice
        guard (try? check.run()) != nil else { return false }
        let info = pipe.fileHandleForReading.readDataToEndOfFile()
        check.waitUntilExit()
        return check.terminationStatus == 0 && String(decoding: info, as: UTF8.self)
            .split(separator: "\n").contains { $0.trimmingCharacters(in: .whitespaces) == "program = \(path)" }
    }

    static func prepare(target: String) -> Bool {
        guard background else { return true }
        guard loadedJob(), let outgoing = Bundle.main.infoDictionary?["CFBundleVersion"] as? String,
              let previous = UInt64(outgoing), let next = UInt64(target), previous < next else { return false }
        do {
            let handoff = Handoff(outgoing: outgoing, incoming: target,
                                  deadline: ProcessInfo.processInfo.systemUptime + 45)
            try JSONEncoder().encode(handoff).write(to: file, options: .atomic)
            return true
        } catch { return false }
    }

    static func clear() { try? FileManager.default.removeItem(at: file) }

    // Only a fresh managed update can reach this wait. Run before AppKit,
    // receiver.lock, sensor ownership or the input lane. An abandoned install
    // leaves the old app usable. A replaced process exits for launchd to start
    // the new executable with its original --background arguments.
    static func yieldIfNeeded() {
        guard let data = try? Data(contentsOf: file), data.count < 512,
              let handoff = try? JSONDecoder().decode(Handoff.self, from: data),
              let running = Bundle.main.infoDictionary?["CFBundleVersion"] as? String,
              loadedJob() else { return }
        let plist = Bundle.main.bundleURL.appendingPathComponent("Contents/Info.plist")
        while true {
            let disk = (try? Data(contentsOf: plist)).flatMap {
                try? PropertyListSerialization.propertyList(from: $0, format: nil) as? [String: Any]
            }
            switch handoff.action(running: running, installed: disk?["CFBundleVersion"] as? String,
                                  now: ProcessInfo.processInfo.systemUptime, managed: true, background: background) {
            case .yieldToJob, .retireOldImage: exit(0)
            case .awaitReplacement: Thread.sleep(forTimeInterval: 0.1)
            case .proceed: clear(); return
            }
        }
    }
}
#endif

#if WAND_SPARKLE
/// The app that owns transcription decides when it has finished delivering.
/// A missing reply never counts as idle. Preserve the PID across the notice.
/// — GPT-6.3 Astra
@MainActor private final class WandFlowProbe {
    typealias Flow = WandAppUpdatePolicy.Flow
    private static let bundleID = "com.ethansk.VoiceInkPlusPlus"
    private static let channel = "com.ethansk.AgentFlow.updateReadiness."
    private var observer: NSObjectProtocol?
    private var finish: ((Bool) -> Void)?

    static func running() -> Flow? {
        let apps = NSRunningApplication.runningApplications(withBundleIdentifier: bundleID)
            .filter { !$0.isTerminated }
        if apps.isEmpty { return WandRecordingState.agentFlowSession() == nil ? .absent : nil }
        guard apps.count == 1, let app = apps.first, let url = app.bundleURL,
              let executable = app.executableURL,
              WandRecordingState.agentFlowSession()?.hasPrefix("\(app.processIdentifier):") == true,
              executable == url.appendingPathComponent("Contents/MacOS/AgentFlow"),
              let data = try? Data(contentsOf: url.appendingPathComponent("Contents/Info.plist")),
              let plist = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
              plist["CFBundleIdentifier"] as? String == bundleID,
              let build = plist["CFBundleVersion"] as? String, !build.isEmpty else { return nil }
        return .running(pid: app.processIdentifier, build: build)
    }

    static func idle() async -> Flow? {
        guard let snapshot = running() else { return nil }
        if snapshot == .absent { return snapshot }
        let probe = WandFlowProbe()
        let ready = await withCheckedContinuation { continuation in
            let request = UUID().uuidString
            let center = DistributedNotificationCenter.default()
            probe.finish = { allowed in
                if let observer = probe.observer { center.removeObserver(observer) }
                probe.finish = nil
                probe.observer = nil
                continuation.resume(returning: allowed)
            }
            probe.observer = center.addObserver(forName: .init(channel + "reply.v1"), object: nil,
                                                queue: .main) { note in
                guard let json = note.object as? String, json.utf8.count <= 1_024,
                      snapshot.accepts(Data(json.utf8), request: request) else { return }
                Task { @MainActor in probe.finish?(true) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { probe.finish?(false) }
            center.postNotificationName(.init(channel + "request.v1"), object: request,
                                        userInfo: nil, deliverImmediately: true)
        }
        return ready && running() == snapshot ? snapshot : nil
    }
}

/// Ethan's "auto update" here means the Mac app only. Manual and automatic
/// installs share the same pending task, warning and last check before exit.
/// No Sparkle code is linked into the ordinary ad-hoc developer build.
/// — GPT-6.3 Astra
@MainActor final class WandAppUpdate: NSObject, SPUUpdaterDelegate, NSMenuItemValidation {
    static let shared = WandAppUpdate()
    private var controller: SPUStandardUpdaterController?
    private var receiver: WandReceiver?
    private var pending: Task<Void, Never>?
    private var install: SUAppcastItem?
    private var quitting = false
    private var automaticPending = false
    private var approval: WandAppUpdatePolicy.Approval?
    private var lastWait: WandAppUpdatePolicy.Wait?
    private let feedback = WandNavigationFeedback()

    private static func configured() -> Bool {
        let plist = Bundle.main.infoDictionary
        guard let key = plist?["SUPublicEDKey"] as? String,
              let data = Data(base64Encoded: key), data.count == 32, data.contains(where: { $0 != 0 }),
              let feed = plist?["SUFeedURL"] as? String, let url = URL(string: feed),
              url.scheme == "https", url.host != nil, url.user == nil, url.password == nil else { return false }
        var code: SecCode?, requirement: SecRequirement?
        let flags = SecCSFlags(rawValue: 0)
        let developerID = #"anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and identifier "com.ethansk.wand-receiver""#
        guard SecCodeCopySelf(flags, &code) == errSecSuccess, let code,
              SecRequirementCreateWithString(developerID as CFString, flags, &requirement) == errSecSuccess,
              let requirement else { return false }
        return SecCodeCheckValidity(code, flags, requirement) == errSecSuccess
    }

    func start(_ receiver: WandReceiver) {
        guard controller == nil, Self.configured(), WandAppHandoff.available else { return }
        self.receiver = receiver
        let standard = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)
        do { try standard.updater.start(); controller = standard }
        catch { log("RECEIVER_APP_UPDATE", "configuration failed") }
    }

    func addItems(to menu: NSMenu) {
        guard controller != nil else { return }
        for (title, help, action) in [
            (WandUpdateCopy.check, WandUpdateCopy.checkHelp, #selector(check)),
            (WandUpdateCopy.automaticChecks, WandUpdateCopy.checksHelp, #selector(toggleChecks)),
            (WandUpdateCopy.automaticInstalls, WandUpdateCopy.installsHelp, #selector(toggleInstalls))
        ] {
            let item = menu.addItem(withTitle: title, action: action, keyEquivalent: "")
            item.target = self
            item.toolTip = help
        }
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard let updater = controller?.updater else { return false }
        switch item.action {
        case #selector(check): return updater.canCheckForUpdates && !quitting
        case #selector(toggleChecks):
            item.state = updater.automaticallyChecksForUpdates ? .on : .off
            return !quitting
        case #selector(toggleInstalls):
            item.state = updater.automaticallyDownloadsUpdates ? .on : .off
            return !quitting && updater.automaticallyChecksForUpdates
        default: return false
        }
    }

    @objc private func check() {
        if controller?.updater.canCheckForUpdates == true { controller?.checkForUpdates(nil) }
    }

    @objc private func toggleChecks() {
        guard let updater = controller?.updater else { return }
        updater.automaticallyChecksForUpdates.toggle()
        if !updater.automaticallyChecksForUpdates { approval = nil }
    }

    @objc private func toggleInstalls() {
        controller?.updater.automaticallyDownloadsUpdates.toggle()
        approval = nil
    }

    func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit item: SUAppcastItem,
                 immediateInstallationBlock handler: @escaping () -> Void) -> Bool {
        // Sparkle can install on ordinary Quit even before a manual relaunch.
        offer(item, automatic: true, handler)
        return true
    }

    func updater(_ updater: SPUUpdater, shouldPostponeRelaunchForUpdate item: SUAppcastItem,
                 untilInvokingBlock handler: @escaping () -> Void) -> Bool {
        offer(item, automatic: automaticPending && install?.versionString == item.versionString, handler)
        return true
    }

    func updater(_ updater: SPUUpdater, willInstallUpdate item: SUAppcastItem) { install = item }

    func updater(_ updater: SPUUpdater, didAbortWithError error: Error) {
        pending?.cancel(); pending = nil
        install = nil; approval = nil; lastWait = nil; automaticPending = false
        feedback.dismiss()
        WandAppHandoff.clear()
        if quitting { quitting = false; NSApp.reply(toApplicationShouldTerminate: false) }
    }

    private func offer(_ item: SUAppcastItem, automatic: Bool, _ handler: @escaping () -> Void) {
        guard !quitting else { return }
        install = item
        automaticPending = automatic
        pending?.cancel()
        pending = Task { [weak self] in
            guard let self, let updater = controller?.updater else { return }
            while !Task.isCancelled {
                guard !automatic || (updater.automaticallyChecksForUpdates && updater.automaticallyDownloadsUpdates) else {
                    approval = nil
                    try? await Task.sleep(nanoseconds: 5_000_000_000)
                    continue
                }
                if await permitted(item), !Task.isCancelled,
                   !automatic || (updater.automaticallyChecksForUpdates && updater.automaticallyDownloadsUpdates) {
                    pending = nil
                    handler()
                    return
                }
                try? await Task.sleep(nanoseconds: approval == nil ? 2_000_000_000 : 50_000_000)
            }
        }
    }

    private func wait(_ reason: WandAppUpdatePolicy.Wait) -> Bool {
        approval = nil
        if lastWait != reason { feedback.showUpdate(WandUpdateCopy.waiting(reason)); lastWait = reason }
        return false
    }

    private func permitted(_ item: SUAppcastItem) async -> Bool {
        guard let receiver, !Task.isCancelled else { return false }
        let ending = quitting && !automaticPending
        let activity = await withCheckedContinuation { continuation in
            WandInputLane.shared.async { continuation.resume(returning: receiver.appUpdateActivity) }
        }
        guard !Task.isCancelled else { return false }
        if let reason = activity.blocker(endingSession: ending) { return wait(reason) }
        guard NSEvent.pressedMouseButtons == 0,
              CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .mouseMoved) >= 1
        else { return wait(.wand) }
        let snapshot = await WandFlowProbe.idle()
        guard !Task.isCancelled else { return false }
        guard let snapshot else { return wait(.agentFlow) }
        let now = ProcessInfo.processInfo.systemUptime
        if approval?.valid(for: item.versionString, flow: snapshot, now: now) == true { return true }
        lastWait = nil
        approval = .init(build: item.versionString, flow: snapshot, announced: now)
        feedback.showUpdate(WandUpdateCopy.restart(item.displayVersionString))
        try? await Task.sleep(nanoseconds: 5_000_000_000)
        guard !Task.isCancelled else { return false }
        return false
    }

    // Do not rely solely on shouldPostponeRelaunch. Sparkle may skip it for
    // a previously staged update. The final input check and stop are one
    // ordered operation with no gap for a new hold or firmware request.
    func terminateIfUpdating() -> Bool {
        guard let item = install, let receiver else { return false }
        if quitting { return true }
        // A normal Quit explicitly ends temporary settings. An automatic
        // restart still has to leave a newly started trial alone.
        if pending != nil { automaticPending = false }
        quitting = true
        pending?.cancel()
        pending = Task { [weak self] in
            guard let self else { return }
            while !Task.isCancelled {
                if await permitted(item), !Task.isCancelled {
                    guard WandAppHandoff.prepare(target: item.versionString) else {
                        log("RECEIVER_APP_UPDATE", "startup handoff unavailable")
                        quitting = false
                        approval = nil
                        NSApp.reply(toApplicationShouldTerminate: false)
                        return
                    }
                    guard approval?.flow == WandFlowProbe.running(), NSEvent.pressedMouseButtons == 0 else {
                        WandAppHandoff.clear(); approval = nil
                        continue
                    }
                    let ending = !automaticPending
                    let accepted = await withCheckedContinuation { continuation in
                        WandInputLane.shared.async {
                            let idle = receiver.appUpdateActivity.blocker(endingSession: ending) == nil
                            if idle { receiver.stop() }
                            continuation.resume(returning: idle)
                        }
                    }
                    if accepted { return }
                    WandAppHandoff.clear()
                    approval = nil
                }
                try? await Task.sleep(nanoseconds: approval == nil ? 2_000_000_000 : 50_000_000)
            }
        }
        return true
    }
}
#endif
