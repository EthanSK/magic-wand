// The ordinary Mac window: Settings first, with the existing Sense dashboard as
// a separate Diagnostics pane. Open Wand Receiver from Finder/Spotlight or its
// menu; closing the window leaves reception running. The dashboard observes the
// receiver's feed and never opens Bluetooth/USB. — GPT-6.1 Sol; Claude Opus 5.5
import AppKit
import SwiftUI
import WebKit

final class WandReceiverApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, NSToolbarDelegate,
                                     NSMenuItemValidation, WKNavigationDelegate {
    /// The window's two panes. Settings is the default for a fresh open; a
    /// reopen keeps whichever pane was last chosen, as Mac windows do. — Claude Opus 5.5
    enum Pane: Int { case settings, diagnostics }

    private let receiver: WandReceiver
    private var window: NSWindow?
    private var pane: Pane = .settings
    private var settingsModel: WandSettingsModel?
    private var settingsView: NSView?
    private var dashboard: WKWebView?
    private var paneSwitcher: NSToolbarItemGroup?
    /// Each pane keeps its own size: compact settings, a wide dashboard.
    /// Resizing a pane is remembered for this run. — Claude Opus 5.5
    private var paneSizes: [Pane: NSSize] = [.settings: NSSize(width: 620, height: 760),
                                             .diagnostics: NSSize(width: 1100, height: 820)]
    private var reader: Process?
    private var output: Pipe?
    private var pendingOutput = Data()
    private var starting = false
    private let dashboardURL = URL(string: "http://127.0.0.1:8872/")!

    init(receiver: WandReceiver) { self.receiver = receiver }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Login runs the same receiver with --background; only an ordinary app
        // open (including reopening a closed window) brings the window forward.
        if !CommandLine.arguments.contains("--background") { showWindow() }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow(); return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        WandInputLane.shared.async { self.receiver.stop() }; return .terminateLater
    }

    /// Ordinary open, reopen and the menu-bar name/version row: show the window
    /// on its current pane. — Claude Opus 5.5
    @objc func showWindow() { show(pane: nil) }

    /// Show the window, switching to `requested` when given. — Claude Opus 5.5
    func show(pane requested: Pane?) {
        let window = window ?? makeWindow()
        self.window = window
        if let requested { select(requested) }
        NSApplication.shared.setActivationPolicy(.regular)
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
        if pane == .diagnostics { startDashboardIfNeeded() }
        log("RECEIVER_WINDOW_OPEN", pane == .settings ? "settings" : "diagnostics")
    }

    @objc func showSettingsPane() { show(pane: .settings) }
    @objc func showDiagnosticsPane() { show(pane: .diagnostics) }

    func stopDashboard() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.stopDashboard() }; return }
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

    // MARK: Panes

    /// Show one pane, keeping the other loaded so the dashboard isn't restarted
    /// by switching. The window resizes to the pane's remembered size with its
    /// top-left corner fixed; Reduce Motion turns the resize animation off. — Claude Opus 5.5
    private func select(_ next: Pane) {
        paneSwitcher?.selectedIndex = next.rawValue
        guard next != pane else { return }
        if let window, let content = window.contentView { paneSizes[pane] = content.frame.size }
        pane = next
        settingsView?.isHidden = next != .settings
        dashboard?.isHidden = next != .diagnostics
        guard let window else { return }
        window.makeFirstResponder(next == .settings ? settingsView : dashboard as NSView?)
        if let size = paneSizes[next] {
            var frame = window.frameRect(forContentRect: NSRect(origin: .zero, size: size))
            frame.origin = NSPoint(x: window.frame.minX, y: window.frame.maxY - frame.height)
            if let visible = window.screen?.visibleFrame {
                frame.size.width = min(frame.width, visible.width); frame.size.height = min(frame.height, visible.height)
                frame.origin.x = min(max(frame.minX, visible.minX), visible.maxX - frame.width)
                frame.origin.y = min(max(frame.minY, visible.minY), visible.maxY - frame.height)
            }
            window.setFrame(frame, display: true, animate: window.isVisible && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion)
        }
        if next == .diagnostics && window.isVisible { startDashboardIfNeeded() }
    }

    @objc private func paneSwitched(_ sender: NSToolbarItemGroup) {
        select(Pane(rawValue: sender.selectedIndex) ?? .settings)
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        if menuItem.action == #selector(showSettingsPane) || menuItem.action == #selector(showDiagnosticsPane) {
            let target: Pane = menuItem.action == #selector(showSettingsPane) ? .settings : .diagnostics
            menuItem.state = window?.isVisible == true && pane == target ? .on : .off
        }
        return true
    }

    static let paneSwitcherIdentifier = NSToolbarItem.Identifier("WandReceiverPane")

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { [Self.paneSwitcherIdentifier] }
    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { [Self.paneSwitcherIdentifier] }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier,
                 willBeInsertedIntoToolbar flag: Bool) -> NSToolbarItem? {
        guard itemIdentifier == Self.paneSwitcherIdentifier else { return nil }
        let switcher = NSToolbarItemGroup(itemIdentifier: itemIdentifier, titles: ["Settings", "Diagnostics"],
                                          selectionMode: .selectOne, labels: ["Settings", "Diagnostics"],
                                          target: self, action: #selector(paneSwitched(_:)))
        switcher.paletteLabel = "View"
        switcher.selectedIndex = pane.rawValue
        paneSwitcher = switcher
        return switcher
    }

    // MARK: Window

    private func makeWindow() -> NSWindow {
        let size = paneSizes[pane] ?? NSSize(width: 620, height: 760)
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
        window.title = "Wand Receiver"
        window.minSize = NSSize(width: 520, height: 480)
        window.isReleasedWhenClosed = false
        window.delegate = self
        let toolbar = NSToolbar(identifier: "WandReceiverWindow")
        toolbar.delegate = self
        toolbar.displayMode = .iconOnly
        toolbar.allowsUserCustomization = false
        toolbar.centeredItemIdentifiers = [Self.paneSwitcherIdentifier]
        window.toolbar = toolbar
        window.toolbarStyle = .unified

        let container = NSView(frame: NSRect(origin: .zero, size: size))
        let controller = WandInputLane.shared.sync { self.receiver.settings }
        let model = WandSettingsModel(controller: controller)
        let settings = NSHostingView(rootView: WandSettingsView(model: model))
        // The window's minSize and per-pane sizes own the frame; SwiftUI size
        // constraints would fight the autoresizing mask when the panes switch.
        settings.sizingOptions = []
        let webView = WKWebView(frame: container.bounds)
        webView.navigationDelegate = self
        for view in [settings, webView] as [NSView] {
            view.frame = container.bounds; view.autoresizingMask = [.width, .height]
            container.addSubview(view)
        }
        settings.isHidden = pane != .settings; webView.isHidden = pane != .diagnostics
        window.contentView = container
        settingsModel = model; settingsView = settings; dashboard = webView

        if let screen = NSScreen.screens.first(where: { $0.localizedName == "Built-in Retina Display" }) {
            let usable = screen.visibleFrame.insetBy(dx: 24, dy: 24)
            let frame = window.frameRect(forContentRect: NSRect(origin: .zero, size: size))
            let fitted = NSSize(width: min(frame.width, usable.width), height: min(frame.height, usable.height))
            window.setFrame(NSRect(x: usable.midX - fitted.width / 2, y: usable.midY - fitted.height / 2,
                                   width: fitted.width, height: fitted.height), display: false)
        } else { window.center() }
        installMainMenu()
        return window
    }

    /// Keyboard routes to every pane: Settings… (⌘,) in the app menu, and
    /// Settings/Diagnostics (⌘1/⌘2) in View, alongside the existing window items. — Claude Opus 5.5
    private func installMainMenu() {
        let menu = NSMenu()
        let appItem = NSMenuItem(); menu.addItem(appItem)
        let appMenu = NSMenu(title: "Wand Receiver"); appItem.submenu = appMenu
        let settings = NSMenuItem(title: "Settings…", action: #selector(showSettingsPane), keyEquivalent: ",")
        settings.target = self; appMenu.addItem(settings)
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Wand Receiver", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let viewItem = NSMenuItem(); menu.addItem(viewItem)
        let viewMenu = NSMenu(title: "View"); viewItem.submenu = viewMenu
        let settingsPane = NSMenuItem(title: "Settings", action: #selector(showSettingsPane), keyEquivalent: "1")
        settingsPane.target = self; viewMenu.addItem(settingsPane)
        let diagnosticsPane = NSMenuItem(title: "Diagnostics", action: #selector(showDiagnosticsPane), keyEquivalent: "2")
        diagnosticsPane.target = self; viewMenu.addItem(diagnosticsPane)
        let windowItem = NSMenuItem(); menu.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window"); windowItem.submenu = windowMenu
        let show = NSMenuItem(title: "Wand Receiver", action: #selector(showWindow), keyEquivalent: "0")
        show.target = self; windowMenu.addItem(show)
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApplication.shared.mainMenu = menu; NSApplication.shared.windowsMenu = windowMenu
    }

    // MARK: Diagnostics dashboard

    /// Start (or reuse) the dashboard only once Diagnostics is shown, so a
    /// Settings-only visit never launches the observer process. — Claude Opus 5.5
    private func startDashboardIfNeeded() {
        if reader == nil && !starting { startDashboard() }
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
