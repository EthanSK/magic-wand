// Ethan wants Diagnostics at home, showing the actual localhost page.
// The read-only debug service belongs to the receiver lifetime, not this window.
import AppKit
import SwiftUI
import WebKit

// The animated sky accepts a drag in WebKit. In the clear title bar the
// same press belongs to AppKit, even when the page has scrolled underneath.
final class WandReceiverWindow: NSWindow {
    static func dragArea(size: NSSize, contentTop: CGFloat, controlsEnd: CGFloat, switcherStart: CGFloat) -> NSRect {
        let left = max(84, controlsEnd + 8)
        let right = min(size.width - 12, switcherStart - 8)
        // Keep the resizing edge, traffic lights and pane selector native.
        return NSRect(x: left, y: contentTop, width: max(0, right - left), height: max(0, size.height - contentTop - 4))
    }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown, event.clickCount == 1, !event.modifierFlags.contains(.control),
           isMovable, !styleMask.contains(.fullScreen), attachedSheet == nil,
           contentView is WandDiagnosticsView {
            let lights = standardWindowButton(.zoomButton)
            let selector = toolbar?.items.first { $0.itemIdentifier == WandReceiverApplication.paneSwitcherIdentifier }?.view
            let area = Self.dragArea(size: frame.size, contentTop: contentLayoutRect.maxY,
                controlsEnd: lights.map { $0.convert($0.bounds, to: nil).maxX } ?? 84,
                switcherStart: selector.map { $0.convert($0.bounds, to: nil).minX } ?? frame.width - 192)
            if area.contains(event.locationInWindow) {
                performDrag(with: event)
                return
            }
        }
        super.sendEvent(event)
    }
}

final class WandReceiverApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, NSToolbarDelegate,
                                     NSMenuItemValidation {
    enum Pane: Int { case diagnostics, settings }
    private let receiver: WandReceiver
    private var window: NSWindow?
    private var settingsModel: WandSettingsModel?
    private let dashboardService: WandReceiverDashboard
    private var diagnostics: WandDiagnosticsView?
    private var currentPane: Pane = .diagnostics
    private weak var paneSwitcher: NSToolbarItemGroup?
    private var settingsView: NSView?
    private var didFinishLaunching = false

    init(receiver: WandReceiver, dashboardService: WandReceiverDashboard = WandReceiverDashboard()) {
        self.receiver = receiver
        self.dashboardService = dashboardService
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Login runs the same receiver with --background; only an ordinary app
        // open (including reopening a closed window) brings the window forward.
        dashboardService.start()
        if !CommandLine.arguments.contains("--background") { showWindow() }
        didFinishLaunching = true
    }

    // Ethan wants to switch back to Magic Wand even after closing Settings.
    // An explicit activation can be Cmd-Tab or a voice app switch, without a
    // reopen Apple event. Quiet login and the receiver's own panels stay quiet.
    func applicationDidBecomeActive(_ notification: Notification) {
        guard didFinishLaunching, NSApp.keyWindow == nil,
              window?.isVisible != true || window?.isMiniaturized == true else { return }
        showWindow()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow(); return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        WandInputLane.shared.async { self.receiver.stop() }; return .terminateLater
    }

    @objc func showWindow() { show(pane: .diagnostics) }
    @objc func showSettingsPane() { show(pane: .settings) }
    @objc func showDiagnosticsPane() { show(pane: .diagnostics) }

    func show(pane: Pane) {
        let window = windowForPane(pane)
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
        log("RECEIVER_WINDOW_OPEN", pane == .diagnostics ? "diagnostics" : "settings")
    }

    func windowForPane(_ pane: Pane) -> NSWindow {
        let window = window ?? makeWindow()
        self.window = window
        currentPane = pane
        paneSwitcher?.selectedIndex = pane.rawValue
        let view: NSView
        switch pane {
        case .diagnostics:
            let page = diagnostics ?? WandDiagnosticsView(service: dashboardService)
            diagnostics = page
            view = page
        case .settings:
            if let settingsView {
                view = settingsView
            } else {
                let controller = WandInputLane.shared.sync { self.receiver.settings }
                let model = WandSettingsModel(controller: controller)
                let settings = NSHostingView(rootView: WandSettingsView(model: model))
                settings.sizingOptions = []
                settingsModel = model
                settingsView = settings
                view = settings
            }
        }
        if window.contentView !== view {
            view.frame = window.contentView?.bounds ?? window.contentLayoutRect
            view.autoresizingMask = [.width, .height]
            window.contentView = view
        }
        return window
    }

    func stopDashboard() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.stopDashboard() }; return }
        diagnostics?.stop()
        dashboardService.stop()
    }

    func windowWillClose(_ notification: Notification) {
        // Window close is not Quit. Keep the singleton receiver and observer,
        // its calibration, pause choice and connection unchanged.
        diagnostics?.stop()
        if window?.contentView === diagnostics { window?.contentView = NSView() }
        diagnostics = nil
        log("RECEIVER_WINDOW_CLOSED")
    }

    @objc private func paneSwitched(_ sender: NSToolbarItemGroup) {
        show(pane: Pane(rawValue: sender.selectedIndex) ?? .diagnostics)
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        if menuItem.action == #selector(showSettingsPane) || menuItem.action == #selector(showDiagnosticsPane) {
            let selected = currentPane == .settings ? #selector(showSettingsPane) : #selector(showDiagnosticsPane)
            menuItem.state = window?.isVisible == true && menuItem.action == selected ? .on : .off
        }
        return true
    }

    static let paneSwitcherIdentifier = NSToolbarItem.Identifier("WandReceiverPane")

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        [.flexibleSpace, Self.paneSwitcherIdentifier]
    }

    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        toolbarDefaultItemIdentifiers(toolbar)
    }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier,
                 willBeInsertedIntoToolbar flag: Bool) -> NSToolbarItem? {
        guard itemIdentifier == Self.paneSwitcherIdentifier else { return nil }
        let switcher = NSToolbarItemGroup(itemIdentifier: itemIdentifier, titles: ["Diagnostics", "Settings"],
                                          selectionMode: .selectOne, labels: ["Diagnostics", "Settings"],
                                          target: self, action: #selector(paneSwitched(_:)))
        switcher.paletteLabel = "View"
        paneSwitcher = switcher
        switcher.selectedIndex = currentPane.rawValue
        return switcher
    }

    // MARK: Window

    private func makeWindow() -> NSWindow {
        let size = NSSize(width: 1280, height: 720)
        let window = WandReceiverWindow(contentRect: NSRect(origin: .zero, size: size),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                              backing: .buffered, defer: false)
        window.title = "Wand Receiver"
        // Ethan wants the scene to run all the way to the top. Keep AppKit's
        // title for Window and VoiceOver, and the standard drag area and buttons.
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 0.035, green: 0.059, blue: 0.086, alpha: 1)
        window.contentMinSize = NSSize(width: 640, height: 360)
        window.isReleasedWhenClosed = false
        window.delegate = self
        let toolbar = NSToolbar(identifier: "WandReceiverWindow")
        toolbar.delegate = self
        toolbar.displayMode = .iconOnly
        toolbar.allowsUserCustomization = false
        window.toolbar = toolbar
        window.toolbarStyle = .unifiedCompact

        // The page and the window now share one landscape frame.
        window.contentAspectRatio = NSSize(width: 16, height: 9)
        let builtIn = NSScreen.screens.first(where: { $0.localizedName == "Built-in Retina Display" })
        if let screen = builtIn ?? NSScreen.main {
            let usable = screen.visibleFrame.insetBy(dx: 24, dy: 24)
            let chrome = window.frame.height - (window.contentView?.bounds.height ?? 0)
            let units = max(40, floor(min(80, usable.width / 16, (usable.height - chrome) / 9)))
            window.setContentSize(NSSize(width: 16 * units, height: 9 * units))
            window.setFrameOrigin(NSPoint(x: usable.midX - window.frame.width / 2,
                                          y: usable.midY - window.frame.height / 2))
        } else { window.setContentSize(size); window.center() }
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

}

// A plain, local WebKit client. It never opens a second device connection,
// injects a settings API or launches a browser on ordinary app activation.
final class WandDiagnosticsView: NSView, WKNavigationDelegate, WKDownloadDelegate {
    private let service: WandReceiverDashboard
    private let browser: WKWebView
    private let message = NSTextField(labelWithString: "Starting Diagnostics…")
    private var stopped = false
    private var recovery: DispatchWorkItem?

    init(service: WandReceiverDashboard) {
        self.service = service
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        browser = WKWebView(frame: .zero, configuration: configuration)
        super.init(frame: .zero)
        browser.navigationDelegate = self
        browser.underPageBackgroundColor = NSColor(srgbRed: 0.035, green: 0.059, blue: 0.086, alpha: 1)
        browser.frame = bounds
        browser.autoresizingMask = [.width, .height]
        // Keep the first document laid out even before it becomes visible.
        browser.isHidden = true
        addSubview(browser)
        message.translatesAutoresizingMaskIntoConstraints = false
        addSubview(message)
        NSLayoutConstraint.activate([message.centerXAnchor.constraint(equalTo: centerXAnchor),
                                     message.centerYAnchor.constraint(equalTo: centerYAnchor)])
        loadWhenReady()
    }

    required init?(coder: NSCoder) { nil }

    private func loadWhenReady() {
        service.whenReady(recheck: true) { [weak self] in
            guard let self, !self.stopped else { return }
            self.browser.load(URLRequest(url: self.service.url, cachePolicy: .reloadIgnoringLocalCacheData))
        }
    }

    func stop() {
        stopped = true
        recovery?.cancel()
        browser.navigationDelegate = nil
        browser.stopLoading()
    }

    private func retry() {
        guard !stopped, recovery == nil else { return }
        browser.isHidden = true
        message.isHidden = false
        message.stringValue = "Reconnecting to Diagnostics…"
        let task = DispatchWorkItem { [weak self] in
            guard let self, !self.stopped else { return }
            self.recovery = nil
            self.loadWhenReady()
        }
        recovery = task
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: task)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard !stopped, webView.url == service.url else { return }
        recovery?.cancel()
        recovery = nil
        message.isHidden = true
        webView.isHidden = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { retry() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        // The four key links go to their dependencies in the default
        // browser. Keep Diagnostics on its verified local page.
        if action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
           webView.url == service.url, let destination = url,
           Self.isKeyLink(destination) {
            decisionHandler(.cancel)
            NSWorkspace.shared.open(destination)
            return
        }
        if action.shouldPerformDownload, url?.scheme == "blob",
           url?.absoluteString.hasPrefix("blob:" + service.url.absoluteString) == true {
            decisionHandler(.download)
        } else {
            decisionHandler(action.targetFrame?.isMainFrame == true && url == service.url ? .allow : .cancel)
        }
    }

    // External navigation is a separate trust boundary. Match complete
    // destinations, including path and scheme. — GPT-6.3 Astra
    static func isKeyLink(_ url: URL) -> Bool {
        switch url.absoluteString {
        case "https://ethansk.github.io/agentic-mouse/", "https://ethansk.github.io/AgentFlow/",
             "https://support.apple.com/en-gb/guide/mac-help/mchl592e5686/mac": return true
        default: return false
        }
    }

    // Preserve the dashboard's existing “Save readings” JSONL export. A save
    // sheet appears only after the user asks for a download from this page.
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard let window, suggestedFilename.hasSuffix(".jsonl") else { completionHandler(nil); return }
        let save = NSSavePanel()
        save.nameFieldStringValue = suggestedFilename
        save.beginSheetModal(for: window) { result in completionHandler(result == .OK ? save.url : nil) }
    }
}
