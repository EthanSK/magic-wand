// The ordinary Mac window for the existing Sense dashboard. Open Wand Receiver
// from Finder/Spotlight or its menu; closing the window leaves reception running.
// It observes the receiver's feed and never opens Bluetooth/USB. — GPT-6.1 Sol
import AppKit
import WebKit

final class WandReceiverApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate {
    private let receiver: WandReceiver
    private var window: NSWindow?
    private var dashboard: WKWebView?
    private var reader: Process?
    private var output: Pipe?
    private var pendingOutput = Data()
    private var starting = false
    private let dashboardURL = URL(string: "http://127.0.0.1:8872/")!

    init(receiver: WandReceiver) { self.receiver = receiver }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Login runs the same receiver with --background; only an ordinary app
        // open (including reopening a closed window) brings the monitor forward.
        if !CommandLine.arguments.contains("--background") { showWindow() }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow(); return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        receiver.stop(); return .terminateLater
    }

    @objc func showWindow() {
        let window = window ?? makeWindow()
        self.window = window
        NSApplication.shared.setActivationPolicy(.regular)
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
        if reader == nil && !starting { startDashboard() }
        log("RECEIVER_WINDOW_OPEN")
    }

    func stopDashboard() {
        output?.fileHandleForReading.readabilityHandler = nil
        if reader?.isRunning == true { reader?.terminate() }
        reader = nil; output = nil
        starting = false
    }

    func windowWillClose(_ notification: Notification) {
        // Window close is not Quit. Keep the singleton receiver and observer,
        // its calibration, pause choice and connection unchanged.
        NSApplication.shared.setActivationPolicy(.accessory)
        log("RECEIVER_WINDOW_CLOSED")
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        decisionHandler(url?.scheme == "http" && url?.host == "127.0.0.1" && url?.port == 8872 ? .allow : .cancel)
    }

    private func makeWindow() -> NSWindow {
        let frame = NSRect(x: 0, y: 0, width: 1100, height: 820)
        let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
        window.title = "Wand Receiver"
        window.minSize = NSSize(width: 640, height: 500)
        window.isReleasedWhenClosed = false
        window.delegate = self
        let webView = WKWebView(frame: frame)
        webView.navigationDelegate = self
        window.contentView = webView; dashboard = webView
        if let screen = NSScreen.screens.first(where: { $0.localizedName == "Built-in Retina Display" }) {
            let usable = screen.visibleFrame.insetBy(dx: 24, dy: 24)
            let size = NSSize(width: min(frame.width, usable.width), height: min(frame.height, usable.height))
            window.setFrame(NSRect(x: usable.midX - size.width / 2, y: usable.midY - size.height / 2,
                                   width: size.width, height: size.height), display: false)
        }
        let menu = NSMenu()
        let appItem = NSMenuItem(); menu.addItem(appItem)
        let appMenu = NSMenu(title: "Wand Receiver"); appItem.submenu = appMenu
        appMenu.addItem(withTitle: "Quit Wand Receiver", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let windowItem = NSMenuItem(); menu.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window"); windowItem.submenu = windowMenu
        let show = NSMenuItem(title: "Wand Receiver", action: #selector(showWindow), keyEquivalent: "0")
        show.target = self; windowMenu.addItem(show)
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApplication.shared.mainMenu = menu; NSApplication.shared.windowsMenu = windowMenu
        return window
    }

    private func startDashboard() {
        starting = true
        // Reuse an existing dashboard before creating an observer. A separate
        // browser page may already be monitoring this same receiving end.
        let request = URLRequest(url: dashboardURL, cachePolicy: .reloadIgnoringLocalCacheData)
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async { [weak self] in
                guard let self, self.starting else { return }
                if let response = response as? HTTPURLResponse, response.statusCode == 200,
                   let data, String(decoding: data, as: UTF8.self).contains("data-local-bridge=\"1\""),
                   response.url?.host == "127.0.0.1", response.url?.port == 8872 {
                    self.starting = false
                    self.dashboard?.load(URLRequest(url: self.dashboardURL))
                    log("RECEIVER_DASHBOARD_REUSED")
                } else if error != nil { self.launchDashboard() }
                else {
                    self.starting = false
                    if let window = self.window { NSAlert(error: NSError(domain: "WandReceiver.Dashboard", code: 8872)).beginSheetModal(for: window) }
                }
            }
        }.resume()
    }

    private func launchDashboard() {
        guard let resources = Bundle.main.resourceURL else { return }
        let assets = resources.appendingPathComponent("magic-wand/hardware/xiao-wand-dashboard")
        let process = Process(), pipe = Pipe()
        let interpreters = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"]
        guard let python = interpreters.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return }
        process.executableURL = URL(fileURLWithPath: python)
        process.arguments = ["-u", "-B", assets.appendingPathComponent("bridge.py").path,
                             "--receiver", "--no-record", "--parent-pid", String(getpid())]
        // Existing --receiver mode consumes only the receiver's accepted feed.
        // No second device owner, extra capture or changed control settings.
        process.standardOutput = pipe; process.standardError = FileHandle.nullDevice
        output = pipe; pendingOutput = Data()
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            DispatchQueue.main.async { [weak self] in
                guard let self, !data.isEmpty else { return }
                self.pendingOutput.append(data)
                if self.pendingOutput.count > 4096 { self.pendingOutput = self.pendingOutput.suffix(4096) }
                if String(decoding: self.pendingOutput, as: UTF8.self).contains("Magic Wand live dashboard:") {
                    self.pendingOutput.removeAll()
                    self.starting = false
                    self.dashboard?.load(URLRequest(url: self.dashboardURL))
                    log("RECEIVER_DASHBOARD_READY")
                }
            }
        }
        process.terminationHandler = { [weak self] process in
            DispatchQueue.main.async { [weak self] in
                guard let self, self.reader === process else { return }
                self.output?.fileHandleForReading.readabilityHandler = nil
                self.reader = nil; self.output = nil
                self.starting = false
                log("RECEIVER_DASHBOARD_EXIT", process.terminationStatus)
                if process.terminationStatus != 0, let window = self.window {
                    NSAlert(error: NSError(domain: "WandReceiver.Dashboard", code: Int(process.terminationStatus))).beginSheetModal(for: window)
                }
            }
        }
        do { try process.run(); reader = process }
        catch {
            stopDashboard(); log("RECEIVER_DASHBOARD_START_FAILED", error.localizedDescription)
            if let window { NSAlert(error: error).beginSheetModal(for: window) }
        }
    }
}
