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
    private var animationsEnabled = true
    func setAnimations(_ enabled: Bool) {
        animationsEnabled = enabled
        receiver.experiment.animationsEnabled = enabled
        WandNavigationFeedback.allowMotion(enabled)
        diagnostics?.animationsEnabled = enabled
    }
    private var pageHealth = WandPageHealth()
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
        dashboardService.onHealthCheck = { [weak self] ready in self?.checkDiagnostics(ready: ready) }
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
        #if WAND_SPARKLE
        if WandAppUpdate.shared.terminateIfUpdating() { return .terminateLater }
        #endif
        WandInputLane.shared.async { self.receiver.stop() }; return .terminateLater
    }

    @objc func showWindow() { show(pane: .diagnostics) }
    @objc func showSettingsPane() { show(pane: .settings) }
    @objc func showDiagnosticsPane() { show(pane: .diagnostics) }

    // WebKit can stall in a graphics call without crashing. Recreate only
    // this pane, as closing and reopening it would. Never touch the server,
    // input owner, session flags or other windows. — GPT-6.3 Astra
    private func checkDiagnostics(ready: Bool) {
        guard let page = diagnostics, let window else { return }
        let visible = ready && window.contentView === page && window.occlusionState.contains(.visible)
            && !window.isMiniaturized && window.attachedSheet == nil && page.canProbe
        switch pageHealth.check(visible: visible) {
        case .probe(let id):
            page.probe { [weak self, weak page] in
                guard let self, let page, self.diagnostics === page else { return }
                self.pageHealth.replied(id)
            }
        case .replace:
            log("RECEIVER_DIAGNOSTICS_RECOVERY", "renderer-unresponsive")
            replaceDiagnostics()
        case .wait: break
        }
    }

    private func replaceDiagnostics() {
        diagnostics?.stop()
        diagnostics = nil
        _ = windowForPane(.diagnostics)
    }

    @objc private func adjustZoom(_ item: NSMenuItem) {
        WindowZoom.change(item.tag)
        diagnostics?.refreshZoom()
    }

    @objc private func reloadDiagnostics() {
        guard let window, window.isVisible, currentPane == .diagnostics, window.attachedSheet == nil else { return }
        pageHealth.reset()
        if let diagnostics { diagnostics.requestReload() }
        else { replaceDiagnostics() }
    }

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
            page.setupPreview = { [weak self] preview in self?.connectPreview(preview) }
            // AppKit owns conversion and focus. The input lane receives only
            // the rectangle, never a synchronous call back to the window.
            page.previewChanged = { [weak receiver] area in
                WandPointerTrail.sampleBounds = area
                WandInputLane.shared.async { [weak receiver] in
                    WandPointerEffects.sampleBounds = area
                    receiver?.circling.cancel()
                }
            }
            page.animationsEnabled = animationsEnabled
            diagnostics = page
            page.refreshZoom()
            view = page
        case .settings:
            if let settingsView {
                view = settingsView
            } else {
                let controller = WandInputLane.shared.sync { self.receiver.settings }
                let model = WandSettingsModel(controller: controller)
                // Settings scrolls its own sections. At high zoom the outer
                // container must still leave the Wand picker in view.
                let settings = NSHostingView(rootView: WandSettingsView(model: model)
                    .windowZoom(minWidth: 400, minHeight: 160))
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

    // The sampler owns the swatch and chosen mode only. The existing
    // controller applies one explicit choice and supplies all readbacks.
    // No file requests, extra polling or new WebKit privileges. — GPT-6.3 Astra
    private func connectPreview(_ preview: WandTrailTester) {
        let settings = WandInputLane.shared.sync { self.receiver.settings }
        preview.readSelection = { [weak settings] target in
            guard let state = settings?.state else { return nil }
            let key = target.flatMap(WandSetting.init(rawValue:)) ?? state.facts.trailTarget
            guard key.trailLook != nil else { return nil }
            let current = state.number(key)
            let saved: Int
            if case .number(let original) = state.resetValues[key] { saved = original }
            else { saved = current }
            return WandTrailTester.Selection(active:state.facts.trailTarget.rawValue,
                value:current,saved:saved,trial:state.sessionValues[key] != nil,
                reason:state.unavailableReason(key),power:state.flag(.wandAnimations),visible:state.flag(.pointerTrail))
        }
        preview.changeSelection = { [weak settings] target, action, value in
            guard let settings, let key = WandSetting(rawValue:target), key.trailLook != nil
            else { return "Waiting for Wand Receiver to confirm this trail." }
            do {
                let before = settings.state
                let saved = before.resetValues[key] ?? before.value(key)
                switch action {
                case .trial: try settings.change(key,.number(value),scope:.session)
                case .save: try settings.change(key,.number(value),scope:.saved)
                case .restore: try settings.restoreTrailLook(key)
                }
                let state = settings.state
                guard state.value(key) == (action == .restore ? saved : .number(value)),
                      action == .trial ? (state.resetValues[key] ?? state.value(key)) == saved :
                        state.sessionValues[key] == nil else {
                    return "Check the current trail before trying again."
                }
                return nil
            } catch {
                return (error as? WandSettingError)?.message ?? "Couldn’t change this trail."
            }
        }
        settings.onChangeForTrail = { [weak preview] in preview?.refreshSelection() }
        preview.refreshSelection(initial:true)
    }

    func windowWillClose(_ notification: Notification) {
        // Window close is not Quit. Keep the singleton receiver and observer,
        // its calibration, pause choice and connection unchanged.
        diagnostics?.stop()
        if window?.contentView === diagnostics { window?.contentView = NSView() }
        diagnostics = nil
        pageHealth.reset()
        log("RECEIVER_WINDOW_CLOSED")
    }

    @objc private func paneSwitched(_ sender: NSToolbarItemGroup) {
        show(pane: Pane(rawValue: sender.selectedIndex) ?? .diagnostics)
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        if menuItem.action == #selector(reloadDiagnostics) {
            return currentPane == .diagnostics && window?.isVisible == true && window?.attachedSheet == nil
        }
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
        #if WAND_SPARKLE
        MainActor.assumeIsolated { WandAppUpdate.shared.addItems(to: appMenu) }
        #endif
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Wand Receiver", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let viewItem = NSMenuItem(); menu.addItem(viewItem)
        let viewMenu = NSMenu(title: "View"); viewItem.submenu = viewMenu
        let settingsPane = NSMenuItem(title: "Settings", action: #selector(showSettingsPane), keyEquivalent: "1")
        settingsPane.target = self; viewMenu.addItem(settingsPane)
        let diagnosticsPane = NSMenuItem(title: "Diagnostics", action: #selector(showDiagnosticsPane), keyEquivalent: "2")
        diagnosticsPane.target = self; viewMenu.addItem(diagnosticsPane)
        let reload = NSMenuItem(title: "Reload Diagnostics", action: #selector(reloadDiagnostics), keyEquivalent: "r")
        reload.target = self; viewMenu.addItem(reload)
        viewMenu.addItem(.separator())
        for (label,key,direction) in [("Zoom In","+",1), ("Zoom In","=",1), ("Zoom Out","-",-1), ("Actual Size","0",0)] {
            let item = viewMenu.addItem(withTitle: label, action: #selector(adjustZoom(_:)), keyEquivalent: key)
            item.target = self
            item.tag = direction
            if key == "=" { item.isHidden = true; item.allowsKeyEquivalentWhenHidden = true }
        }
        let windowItem = NSMenuItem(); menu.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window"); windowItem.submenu = windowMenu
        let show = NSMenuItem(title: "Wand Receiver", action: #selector(showWindow), keyEquivalent: "0")
        show.keyEquivalentModifierMask = [.command, .control]
        show.target = self; windowMenu.addItem(show)
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApplication.shared.mainMenu = menu; NSApplication.shared.windowsMenu = windowMenu
    }

}

// Ethan's resize arrows can appear on an app's custom divider even when
// Accessibility only returns a web page. Compare the system-provided image
// and hot spot to this Mac's own cursors, never to screen pixels. No match
// (including no system cursor) leaves the native hit test in charge. — GPT-6.3 Astra
enum WandResizeCursor {
    private static let cursors: [NSCursor] = {
        if #available(macOS 15, *) {
            let positions: [NSCursor.FrameResizePosition] = [
                .top, .left, .bottom, .right, .topLeft, .topRight, .bottomLeft, .bottomRight
            ]
            return [.columnResize, .rowResize, .columnResize(directions:.left),
                    .columnResize(directions:.right), .rowResize(directions:.up),
                    .rowResize(directions:.down)] + positions.flatMap { position in
                [.all,.inward,.outward].map { NSCursor.frameResize(position:position, directions:$0) }
            }
        }
        return [.resizeLeftRight,.resizeUpDown,.resizeLeft,.resizeRight,.resizeUp,.resizeDown]
    }()
    // An app such as OBS can use the same AppKit arrow on an interior
    // handle. The system copy may have a different backing scale, transparent
    // padding or image metadata. Compare actual glyphs around the hot spot,
    // never the encoded TIFF container or the role of the page behind it.
    private struct Glyph {
        let pixels:[UInt8]
        let mass:Int
        init?(_ cursor:NSCursor,scale:CGFloat){
            let image=cursor.image,hot=cursor.hotSpot
            guard image.size.width>0,image.size.width<=256,image.size.height>0,image.size.height<=256,
                  let cg=image.cgImage(forProposedRect:nil,context:nil,hints:nil),
                  let context=CGContext(data:nil,width:64,height:64,bitsPerComponent:8,bytesPerRow:256,
                    space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue),
                  let data=context.data else{return nil}
            context.interpolationQuality = .high
            context.draw(cg,in:CGRect(x:32-hot.x*scale,y:32-(image.size.height-hot.y)*scale,
                                      width:image.size.width*scale,height:image.size.height*scale))
            let rgb=data.assumingMemoryBound(to:UInt8.self)
            var values=[UInt8](),area=0
            values.reserveCapacity(8192)
            for i in stride(from:0,to:16384,by:4){
                let alpha=rgb[i+3]
                area+=Int(alpha)
                values.append(alpha);values.append(rgb[i+1])
            }
            guard area>255*8 else{return nil}
            pixels=values;mass=area
        }
        func matches(_ candidate:Glyph)->Bool {
            // Only allow small rasterisation differences. Size, position,
            // opaque outline and fill must all agree with a system arrow.
            let limit=candidate.mass/6
            guard abs(mass-candidate.mass)<=limit else{return false}
            var delta=0
            for i in pixels.indices {
                delta+=abs(Int(pixels[i])-Int(candidate.pixels[i]))
                if delta>limit{return false}
            }
            return true
        }
    }
    private static let references=cursors.compactMap{Glyph($0,scale:1)}
    enum Match:String {
        case moved, unavailable, identity, image, other
        var isResize:Bool { self == .identity || self == .image }
    }
    static func identify(_ cursor:NSCursor?)->Match {
        guard let cursor else{return .unavailable}
        if cursors.contains(where:{$0 === cursor}) {return .identity}
        for scale:CGFloat in [1,0.5,2] {
            if let glyph=Glyph(cursor,scale:scale),references.contains(where:{glyph.matches($0)}) {return .image}
        }
        return .other
    }
    static func matches(_ cursor:NSCursor?)->Bool { identify(cursor).isResize }
    static func atPress(_ point: CGPoint) -> Match {
        guard let current=CGEvent(source:nil)?.location else{return .unavailable}
        guard abs(current.x-point.x)<=1,abs(current.y-point.y)<=1 else {return .moved}
        return identify(NSCursor.currentSystem)
    }
}

// A plain, local WebKit client. It never opens a second device connection,
// injects a settings API or launches a browser on ordinary app activation.
final class WandDiagnosticsView: NSView, WKNavigationDelegate, WKDownloadDelegate, WandDebugHitTesting {
    var setupPreview: ((WandTrailTester) -> Void)?
    var previewChanged: ((CGRect) -> Void)?
    private var sampler: WandTrailTester?
    var animationsEnabled = true {
        didSet { if !animationsEnabled { sampler?.closePreview() } }
    }
    private final class SamplerButton: NSObject, WKScriptMessageHandlerWithReply {
        weak var owner: WandDiagnosticsView?
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard let page = owner, message.webView === page.browser, message.frameInfo.isMainFrame,
                  message.body as? String == "open", let url = page.browser.url,
                  WandHoldTargetProbe.isDebugBeamPage(url,dashboard:WandReceiverDashboard.url),
                  let source = message.frameInfo.request.url,
                  WandHoldTargetProbe.isDebugBeamPage(source,dashboard:WandReceiverDashboard.url)
            else { return replyHandler(nil,"Open the local Debug View to try a trail.") }
            guard page.animationsEnabled else { return replyHandler(nil,"Turn on Power Mode to try a trail.") }
            guard page.canProbe, let window = page.window, window.isKeyWindow, window.isVisible,
                  !window.isMiniaturized, window.attachedSheet == nil, window.contentView === page
            else { return replyHandler(nil,"Return to the Debug window and try again when it’s ready.") }
            let preview = WandTrailTester(frame:page.bounds)
            page.setupPreview?(preview)
            preview.boundsChanged = page.previewChanged
            page.sampler = preview
            preview.onClose = { [weak page] in
                page?.sampler = nil
                if let page { page.window?.makeFirstResponder(page.browser) }
            }
            page.addSubview(preview)
            window.makeFirstResponder(preview)
            replyHandler("opened",nil)
        }
    }
    override func viewWillMove(toWindow newWindow: NSWindow?) {
        if newWindow !== window { sampler?.closePreview() }
        super.viewWillMove(toWindow:newWindow)
    }
    private let service: WandReceiverDashboard
    // WKWebView owns diagnostics layout. Settings reads the same size through AppStorage.
    func refreshZoom() {
        let percent = UserDefaults.standard.object(forKey: WindowZoom.preference) as? Int ?? 100
        browser.pageZoom = CGFloat(WindowZoom.bounded(percent)) / 100
    }
    private let browser: WKWebView
    private let message = NSTextField(labelWithString: "Starting Diagnostics…")
    private var stopped = false
    private var recovery: DispatchWorkItem?
    private var deadline: DispatchWorkItem?
    private var recoveredLoading = false
    private var navigationFailures = 0

    init(service: WandReceiverDashboard) {
        self.service = service
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let trigger = SamplerButton()
        configuration.userContentController.addScriptMessageHandler(trigger, contentWorld: .page, name: "tryTrail")
        browser = WKWebView(frame: .zero, configuration: configuration)
        super.init(frame: .zero)
        trigger.owner = self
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

    var canProbe: Bool { sampler == nil && !stopped && recovery == nil && !browser.isHidden && !browser.isLoading }

    // Ethan: hold to catch a world, even outside the universe. A self AX
    // lookup can fail immediately. Ask the currently visible DOM instead,
    // including hit occlusion, scroll offset, page zoom and flipped screens.
    func debugDrag(at point:CGPoint, reply:@escaping (Bool)->Void) {
        guard canProbe, let window, window.isVisible, window.attachedSheet == nil,
              window.contentView === self, let url=browser.url,
              WandHoldTargetProbe.isDebugBeamPage(url,dashboard:WandReceiverDashboard.url)
        else { reply(false); return }
        let screen=CGPoint(x:point.x,y:CGDisplayBounds(CGMainDisplayID()).height-point.y)
        let local=window.convertPoint(fromScreen:screen)
        let p=browser.convert(local,from:nil), bounds=browser.bounds
        guard bounds.contains(p), bounds.width>0, bounds.height>0,
              let hit=hitTest(convert(local,from:nil)), hit === browser || hit.isDescendant(of:browser)
        else { reply(false); return }
        let x=(p.x-bounds.minX)/bounds.width
        let y=(browser.isFlipped ? p.y-bounds.minY:bounds.maxY-p.y)/bounds.height
        browser.callAsyncJavaScript("""
            const hit = document.elementFromPoint(x*innerWidth,y*innerHeight);
            const control = hit?.closest('button');
            if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return '';
            return control.id;
            """,arguments:["x":x,"y":y],in:nil,in:.defaultClient) { [weak self,weak window] result in
            guard let self, let window, window.contentView === self, self.canProbe,
                  window.isVisible, window.attachedSheet == nil, self.browser.url==url,
                  case .success(let id)=result else {reply(false);return}
            reply(WandHoldTargetProbe.isDebugDragControl(id as? String))
        }
    }

    func probe(_ reply: @escaping () -> Void) {
        // A constant in an isolated world tests the renderer's event loop.
        // No page, device or user data leaves WebKit. — GPT-6.3 Astra
        browser.evaluateJavaScript("true", in: nil, in: .defaultClient) { result in
            if case .success = result { reply() }
        }
    }

    // Command-R and the visible Reload button share the same tab state.
    // A dead renderer cannot answer. The separate health check still
    // covers that case and the load deadline covers a stuck navigation.
    func requestReload() {
        guard !stopped else { return }
        navigationFailures = 0
        recovery?.cancel()
        recovery = nil
        if browser.isLoading || browser.isHidden {
            browser.stopLoading()
            recoveredLoading = false
            loadWhenReady()
            return
        }
        browser.evaluateJavaScript("(() => {const b=document.getElementById('reload-view'); if(!b||b.disabled)return false; b.click(); return true;})()") { [weak self] value, error in
            guard let self, !self.stopped, !self.browser.isLoading else { return }
            if error != nil || value as? Bool != true {self.loadWhenReady()}
        }
    }

    private func loadWhenReady() {
        service.whenReady(recheck: true) { [weak self] in
            guard let self, !self.stopped else { return }
            self.browser.load(URLRequest(url: self.service.url, cachePolicy: .reloadIgnoringLocalCacheData))
        }
    }

    func stop() {
        sampler?.closePreview()
        stopped = true
        recovery?.cancel()
        deadline?.cancel()
        browser.navigationDelegate = nil
        browser.stopLoading()
    }

    private func retry() {
        sampler?.closePreview()
        guard !stopped, recovery == nil else { return }
        browser.isHidden = true
        message.isHidden = false
        navigationFailures += 1
        guard navigationFailures <= 2 else {
            message.stringValue = "Diagnostics couldn’t load. Press ⌘R to try again."
            return
        }
        message.stringValue = "Reconnecting to Diagnostics…"
        let task = DispatchWorkItem { [weak self] in
            guard let self, !self.stopped else { return }
            self.recovery = nil
            self.loadWhenReady()
        }
        recovery = task
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: task)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        sampler?.closePreview()
        deadline?.cancel()
        let task = DispatchWorkItem { [weak self] in
            guard let self, !self.stopped, self.browser.isLoading else { return }
            self.browser.stopLoading()
            if self.recoveredLoading {
                self.message.stringValue = "Diagnostics couldn’t load. Press ⌘R to try again."
                self.message.isHidden = false
                self.browser.isHidden = true
            } else {
                self.recoveredLoading = true
                self.retry()
            }
        }
        deadline = task
        DispatchQueue.main.asyncAfter(deadline: .now() + 16, execute: task)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        deadline?.cancel()
        recoveredLoading = false
        guard !stopped, webView.url == service.url else { return }
        navigationFailures = 0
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
