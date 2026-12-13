// Native Settings remain in the app; Ethan's Diagnostics action opens Chrome.
// The read-only debug service belongs to the receiver lifetime, not this window.
import AppKit
import SwiftUI

final class WandReceiverApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, NSToolbarDelegate,
                                     NSMenuItemValidation {
    enum Pane: Int { case settings, diagnostics }
    private let receiver: WandReceiver
    private var window: NSWindow?
    private var settingsModel: WandSettingsModel?
    private let dashboardService = WandReceiverDashboard()
    private var hasPendingChromeOpen = false
    private var didFinishLaunching = false

    init(receiver: WandReceiver) { self.receiver = receiver }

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

    /// Ordinary app open/reopen shows native Settings. Diagnostics is the same
    /// receiver-owned debug page in Chrome, as Ethan requested.
    @objc func showWindow() { show(pane: .settings) }
    func show(pane requested: Pane?) {
        if requested == .diagnostics { showDiagnosticsPane(); return }
        let window = window ?? makeWindow(); self.window = window
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
        log("RECEIVER_WINDOW_OPEN", "settings")
    }
    @objc func showSettingsPane() { show(pane: .settings) }
    @objc func showDiagnosticsPane() {
        guard !hasPendingChromeOpen else { return }
        hasPendingChromeOpen = true
        dashboardService.whenReady { [weak self] in
            guard let self else { return }; self.hasPendingChromeOpen = false
            guard let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.Chrome") else {
                log("RECEIVER_DASHBOARD_CHROME_UNAVAILABLE"); return
            }
            let configuration = NSWorkspace.OpenConfiguration(); configuration.activates = true
            NSWorkspace.shared.open([WandReceiverDashboard.url], withApplicationAt: chrome, configuration: configuration) { _, error in
                if let error { log("RECEIVER_DASHBOARD_CHROME_FAILED", error.localizedDescription) }
                else { log("RECEIVER_DASHBOARD_CHROME_OPENED") }
            }
        }
    }
    func stopDashboard() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.stopDashboard() }; return }
        hasPendingChromeOpen = false; dashboardService.stop()
    }

    func windowWillClose(_ notification: Notification) {
        // Window close is not Quit. Keep the singleton receiver and observer,
        // its calibration, pause choice and connection unchanged.
        log("RECEIVER_WINDOW_CLOSED")
    }

    @objc private func paneSwitched(_ sender: NSToolbarItemGroup) {
        let requested = Pane(rawValue: sender.selectedIndex) ?? .settings
        sender.selectedIndex = Pane.settings.rawValue
        if requested == .diagnostics { showDiagnosticsPane() }
        else { showSettingsPane() }
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        if menuItem.action == #selector(showSettingsPane) || menuItem.action == #selector(showDiagnosticsPane) {
            menuItem.state = window?.isVisible == true && menuItem.action == #selector(showSettingsPane) ? .on : .off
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
        switcher.selectedIndex = Pane.settings.rawValue
        return switcher
    }

    // MARK: Window

    private func makeWindow() -> NSWindow {
        let size = NSSize(width: 620, height: 760)
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
        window.title = "Wand Receiver"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 0.035, green: 0.059, blue: 0.086, alpha: 1)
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
        settings.sizingOptions = []
        settings.frame = container.bounds; settings.autoresizingMask = [.width, .height]
        container.addSubview(settings); window.contentView = container
        settingsModel = model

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

}
