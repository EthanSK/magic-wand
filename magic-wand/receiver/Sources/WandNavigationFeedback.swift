// Displays the receiver's brief Back/Forward acknowledgement, independently of
// the destination app. It confirms a completed gesture, not that navigation loaded.
import AppKit

enum WandNavigationDirection: Equatable {
    case back, forward

    init?(horizontalDelta: Int64) {
        guard horizontalDelta != 0 else { return nil }
        // Native positive horizontal scroll drags content right: Back.
        self = horizontalDelta > 0 ? .back : .forward
    }

    var title: String { self == .back ? "Back" : "Forward" }
    /// Ethan asked for the ordinary browser arrows, alongside Back / Forward.
    var symbolName: String { self == .back ? "arrow.left" : "arrow.right" }
}

enum WandNavigationPulse {
    static let duration: TimeInterval = 0.85

    static func opacity(at elapsed: TimeInterval) -> CGFloat {
        guard elapsed >= 0, elapsed < duration else { return 0 }
        if elapsed < 0.08 { return CGFloat(elapsed / 0.08) }
        if elapsed < 0.45 { return 1 }
        let progress = (elapsed - 0.45) / (duration - 0.45)
        return CGFloat((1 - progress) * (1 - progress))
    }

    static func frame(in visible: CGRect) -> CGRect {
        let width = min(220, max(1, visible.width - 32))
        return CGRect(x: visible.midX - width / 2, y: visible.minY + 16,
                      width: width, height: 44)
    }
}

private final class WandNavigationPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// Compact, single-line cyan acknowledgement; Ethan asked for smaller text.
/// Only the calibration notice accepts a click to dismiss. A new gesture replaces
/// and re-pulses this one panel; there is no stale queue of acknowledgements.
final class WandNavigationFeedback {
    // A brief acknowledgement is enough even if you miss it. — GPT-6.3 Astra
    static let calibrationDuration:TimeInterval=3
    static let calibrationTitle="Wand calibrated"
    private var panel: NSPanel?
    private var label: NSTextField?
    private var arrow: NSImageView?
    private(set) var timer: Timer?
    private var started: TimeInterval = 0
    private(set) var direction: WandNavigationDirection?

    func show(_ direction: WandNavigationDirection, at screenPoint: CGPoint) {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.show(direction, at: screenPoint) }; return }
        guard let primary = NSScreen.screens.first else { return }
        let cocoaPoint = CGPoint(x: screenPoint.x, y: primary.frame.maxY - screenPoint.y)
        let screen = NSScreen.screens.first { $0.frame.contains(cocoaPoint) } ?? NSScreen.main ?? primary
        let panel = self.panel ?? makePanel()
        self.panel = panel
        self.direction = direction
        label?.stringValue = direction.title
        arrow?.image = NSImage(systemSymbolName: direction.symbolName, accessibilityDescription: nil)
        panel.setFrame(WandNavigationPulse.frame(in: screen.visibleFrame), display: true)
        timer?.invalidate()
        started = ProcessInfo.processInfo.systemUptime
        panel.alphaValue = 0
        panel.orderFrontRegardless()
        // The fade changes presentation only. It never holds a gesture or pointer
        // event, and common run-loop modes keep it running during menu tracking.
        let timer = Timer(timeInterval: 1.0 / 60.0, repeats: true) { [weak self] _ in
            self?.animate()
        }
        self.timer = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    // Same compact custom HUD as Back/Forward. A separate instance keeps
    // its lifetime independent of any navigation acknowledgement.
    func showCalibration() {
        guard Thread.isMainThread else {DispatchQueue.main.async {self.showCalibration()};return}
        let cursor=NSEvent.mouseLocation
        guard let screen=NSScreen.screens.first(where:{$0.frame.contains(cursor)}) ?? NSScreen.main else{return}
        let panel=self.panel ?? makePanel(dismissible:true)
        self.panel=panel
        label?.stringValue=Self.calibrationTitle
        arrow?.image=NSImage(systemSymbolName:"checkmark.circle.fill",accessibilityDescription:nil)
        var frame=WandNavigationPulse.frame(in:screen.visibleFrame)
        frame.size.width=min(268,screen.visibleFrame.width)
        frame.origin.x=screen.visibleFrame.midX-frame.width/2
        frame.origin.y+=frame.height+8
        panel.setFrame(frame,display:true)
        panel.alphaValue=1
        panel.orderFrontRegardless()
        scheduleDismissal()
    }

    private(set) var dismissButton:NSButton?
    func scheduleDismissal() {
        timer?.invalidate()
        let timer=Timer(timeInterval:Self.calibrationDuration,repeats:false){[weak self] fired in
            if self?.timer === fired {self?.dismiss()}
        }
        self.timer=timer
        RunLoop.main.add(timer,forMode:.common)
    }

    @objc func dismiss() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.dismiss() }; return }
        timer?.invalidate(); timer = nil
        panel?.orderOut(nil)
        direction = nil
    }

    private func animate() {
        let elapsed = ProcessInfo.processInfo.systemUptime - started
        if elapsed >= WandNavigationPulse.duration { dismiss(); return }
        panel?.alphaValue = WandNavigationPulse.opacity(at: elapsed)
    }

    private func makePanel(dismissible:Bool=false) -> NSPanel {
        let panel = WandNavigationPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                            backing: .buffered, defer: false)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.ignoresMouseEvents = !dismissible
        panel.level = NSWindow.Level(rawValue: NSWindow.Level.floating.rawValue + 3)
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isReleasedWhenClosed = false
        let view = NSView()
        view.wantsLayer = true
        view.layer?.backgroundColor = NSColor(calibratedRed: 0, green: 205.0 / 255, blue: 1, alpha: 1).cgColor
        view.layer?.cornerRadius = 22
        view.layer?.borderWidth = 1
        view.layer?.borderColor = NSColor.white.withAlphaComponent(0.28).cgColor
        let label = NSTextField(labelWithString: "")
        let font = NSFont.systemFont(ofSize: 18, weight: .semibold)
        label.font = font.fontDescriptor.withDesign(.rounded).flatMap { NSFont(descriptor: $0, size: 18) } ?? font
        label.textColor = .black
        label.alignment = .center
        label.lineBreakMode = .byClipping
        label.maximumNumberOfLines = 1
        let arrow = NSImageView()
        arrow.contentTintColor = .black
        arrow.symbolConfiguration = NSImage.SymbolConfiguration(pointSize: 18, weight: .semibold)
        arrow.setAccessibilityElement(false)
        let row = NSStackView(views: [arrow, label])
        if dismissible {
            let close=NSButton(image:NSImage(systemSymbolName:"xmark.circle.fill",accessibilityDescription:"Dismiss")!,
                               target:self,action:#selector(dismiss))
            close.isBordered=false
            close.contentTintColor = .black
            close.setAccessibilityLabel("Dismiss")
            close.widthAnchor.constraint(equalToConstant:26).isActive=true
            close.heightAnchor.constraint(equalToConstant:26).isActive=true
            row.addArrangedSubview(close)
            dismissButton=close
        }
        row.orientation = .horizontal
        row.alignment = .centerY
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(row)
        NSLayoutConstraint.activate([
            row.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            row.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            row.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 20),
            row.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -20)
        ])
        self.arrow = arrow
        panel.contentView = view
        self.label = label
        return panel
    }

    deinit { timer?.invalidate() }
}
