// Ethan: the debug view should always be up while the receiver is running.
// One app-owned, read-only observer serves both Chrome and diagnostics clients.
// Its lifecycle and HTTP checks never run on the pointer input lane.
import Foundation

// A working local server doesn't mean WebKit is painting. At most one
// round trip to the visible page may be in flight. Two missed service
// checks distinguish a stall from a single busy frame. — GPT-6.3 Astra
struct WandPageHealth {
    enum Action: Equatable { case probe(UUID), wait, replace }
    private var pending: UUID?
    private var missed = 0
    private var recovered = false

    mutating func check(visible: Bool) -> Action {
        guard visible else { missed = 0; return .wait }
        if pending == nil {
            let id = UUID()
            pending = id
            return .probe(id)
        }
        guard !recovered else { return .wait }
        missed += 1
        guard missed >= 2 else { return .wait }
        // Do not loop if a replacement can't reply either.
        reset(recovered: true)
        return .replace
    }

    mutating func replied(_ id: UUID) {
        if pending == id { reset() }
    }

    mutating func reset(recovered: Bool = false) {
        pending = nil
        missed = 0
        self.recovered = recovered
    }
}

final class WandReceiverDashboard {
    static let url = URL(string: "http://127.0.0.1:8872/")!
    let url: URL
    private let makeProcess: () throws -> Process
    private let checkInterval: TimeInterval
    private let report: (String) -> Void
    private var required = false, checking = false, ready = false, waitingForStartup = false
    private var reader: Process?, output: Pipe?, timer: Timer?, retry: DispatchWorkItem?
    private var checkID = UUID(), pendingOutput = Data(), readyActions: [() -> Void] = []
    private var lastProblem: String?
    private var startupDeadline: DispatchWorkItem?
    var onHealthCheck: ((Bool) -> Void)?

    init(url: URL = WandReceiverDashboard.url, checkInterval: TimeInterval = 5,
         makeProcess: @escaping () throws -> Process = WandReceiverDashboard.observerProcess,
         report: @escaping (String) -> Void = { log($0) }) {
        self.url = url; self.checkInterval = checkInterval
        self.makeProcess = makeProcess; self.report = report
    }

    func start() {
        guard !required else { return }
        required = true
        // The process exit callback handles our child immediately. This small
        // HTTP health check also covers a reused observer and a stalled server.
        let timer = Timer(timeInterval: checkInterval, repeats: true) { [weak self] _ in
            guard let self, self.required else { return }
            self.onHealthCheck?(self.ready)
            self.check()
        }
        RunLoop.main.add(timer, forMode: .common); self.timer = timer
        check()
    }

    func whenReady(recheck: Bool = false, _ action: @escaping () -> Void) {
        if ready && !recheck { action(); return }
        // Re-probe before showing a page. A previously healthy observer may
        // have disappeared between two regular health checks.
        readyActions.append(action); start(); check()
    }

    func stop() {
        required = false; ready = false; checking = false; waitingForStartup = false; checkID = UUID()
        startupDeadline?.cancel(); startupDeadline = nil
        timer?.invalidate(); timer = nil; retry?.cancel(); retry = nil
        readyActions.removeAll(); output?.fileHandleForReading.readabilityHandler = nil
        reader?.terminationHandler = nil
        if reader?.isRunning == true { reader?.terminate() }
        reader = nil; output = nil; pendingOutput.removeAll()
    }

    private func check() {
        guard required, !checking, !waitingForStartup else { return }
        checking = true; let id = UUID(); checkID = id
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2)
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async { [weak self] in
                guard let self, self.required, self.checkID == id else { return }
                self.checking = false
                if let response = response as? HTTPURLResponse, response.statusCode == 200,
                   response.url?.host == self.url.host, response.url?.port == self.url.port,
                   let data, String(decoding: data, as: UTF8.self).contains("data-local-bridge=\"1\"") {
                    if !self.ready { self.report("RECEIVER_DASHBOARD_READY") }
                    self.ready = true; self.lastProblem = nil
                    self.retry?.cancel(); self.retry = nil
                    let actions = self.readyActions; self.readyActions.removeAll()
                    actions.forEach { $0() }
                } else {
                    self.ready = false
                    if error != nil {
                        if self.reader?.isRunning == true { self.reader?.terminate() }
                        else { self.launch() }
                    } else {
                        // A different service owns the port. Never terminate it
                        // or claim that its response is our debug view.
                        self.problem("RECEIVER_DASHBOARD_UNEXPECTED_RESPONSE")
                    }
                }
            }
        }.resume()
    }

    private func launch() {
        guard required, reader == nil else { return }
        do {
            let process = try makeProcess(), pipe = Pipe()
            process.standardOutput = pipe; process.standardError = FileHandle.nullDevice
            output = pipe; pendingOutput.removeAll()
            pipe.fileHandleForReading.readabilityHandler = { [weak self, weak process] handle in
                let data = handle.availableData
                if data.isEmpty { handle.readabilityHandler = nil; return }
                DispatchQueue.main.async { [weak self, weak process] in
                    // A replaced observer cannot release its successor's startup guard.
                    guard let self, let process, self.required, self.reader === process, !data.isEmpty else { return }
                    self.pendingOutput.append(data)
                    if self.pendingOutput.count > 4096 { self.pendingOutput = self.pendingOutput.suffix(4096) }
                    if String(decoding: self.pendingOutput, as: UTF8.self).contains("Magic Wand live dashboard:") {
                        self.pendingOutput.removeAll(); self.waitingForStartup = false
                        self.startupDeadline?.cancel(); self.startupDeadline = nil; self.check()
                    }
                }
            }
            process.terminationHandler = { [weak self] process in
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.reader === process else { return }
                    self.output?.fileHandleForReading.readabilityHandler = nil
                    self.reader = nil; self.output = nil; self.ready = false
                    self.waitingForStartup = false; self.startupDeadline?.cancel(); self.startupDeadline = nil
                    self.checking = false; self.checkID = UUID()
                    self.problem("RECEIVER_DASHBOARD_EXIT \(process.terminationStatus)")
                    self.scheduleRetry()
                }
            }
            try process.run(); reader = process; waitingForStartup = true
            // A health probe must not kill a newly launched interpreter before
            // its HTTP listener binds. Bound startup separately from liveness.
            let deadline = DispatchWorkItem { [weak self, weak process] in
                guard let self, let process, self.required, self.reader === process, self.waitingForStartup else { return }
                self.problem("RECEIVER_DASHBOARD_START_TIMEOUT"); process.terminate()
            }
            startupDeadline = deadline; DispatchQueue.main.asyncAfter(deadline: .now() + 10, execute: deadline)
        } catch {
            output?.fileHandleForReading.readabilityHandler = nil
            output = nil; reader = nil
            problem("RECEIVER_DASHBOARD_START_FAILED \(error.localizedDescription)")
            scheduleRetry()
        }
    }

    private func scheduleRetry() {
        guard required, retry == nil else { return }
        let work = DispatchWorkItem { [weak self] in self?.retry = nil; self?.check() }
        retry = work; DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: work)
    }

    private func problem(_ value: String) {
        if value != lastProblem { report(value); lastProblem = value }
    }

    static func observerProcess() throws -> Process {
        guard let resources = Bundle.main.resourceURL,
              let python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"]
                .first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            throw CocoaError(.fileNoSuchFile)
        }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: python)
        process.arguments = ["-u", "-B", resources.appendingPathComponent("magic-wand/hardware/xiao-wand-dashboard/bridge.py").path,
                             "--receiver", "--no-record", "--parent-pid", String(getpid()),
                             "--debug-build", Bundle.main.object(forInfoDictionaryKey:"CFBundleVersion") as? String ?? "0"]
        return process
    }
}
