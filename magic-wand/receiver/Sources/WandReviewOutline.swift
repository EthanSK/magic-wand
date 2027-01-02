import AppKit
import QuartzCore

/// Ethan wants a thin green circle that follows turns while reviewing code.
/// The only input here is the review classifier's last turn. Coalesce on the
/// way to the display, never in the path to Better Git. No event taps or AX.
final class WandReviewOutline {
    typealias Turn = WandReviewNavigation.Turn
    private let lock = NSLock()
    private var latest: Turn?
    private var boundary = false
    private var awake = false

    func receive(_ turn: Turn?) {
        lock.lock()
        if turn == nil && latest == nil { lock.unlock(); return }
        let start = !awake
        awake = true
        latest = turn
        if turn == nil { boundary = true }
        lock.unlock()
        // A lift, pause or exit clears immediately, also between two ticks.
        if start || turn == nil {
            DispatchQueue.main.async { [weak self] in self?.paint() }
        }
    }

    // Only paint() touches AppKit. The timer sleeps between gestures, and a
    // late frame can't start replaying movement after a focus or mode change.
    private var driver: Timer?
    private var glass: Glass?
    private func paint() {
        let workspace = NSWorkspace.shared
        let front = workspace.frontmostApplication
        let eligible = front?.bundleIdentifier == "com.microsoft.VSCode"
            && !workspace.accessibilityDisplayShouldReduceMotion
        lock.lock()
        let sample = latest
        let now = ProcessInfo.processInfo.systemUptime
        let reset = boundary
        boundary = false
        let amount = eligible ? Self.opacity(age: now - (sample?.time ?? 0)) : 0
        if amount <= 0 { latest = nil; awake = false }
        lock.unlock()
        if reset { glass?.vine.clear() }
        guard amount > 0, let sample, let front else {
            driver?.invalidate()
            driver = nil
            glass?.hide()
            return
        }
        let ink = glass ?? Glass()
        glass = ink
        if !ink.panel.isVisible {
            ink.place(for: front.processIdentifier)
        }
        ink.vine.show(angle: CGFloat(sample.degrees) * .pi / 180 - .pi / 2,
                      direction: sample.direction, amount: amount, scale: ink.panel.backingScaleFactor)
        if !ink.panel.isVisible { ink.panel.orderFrontRegardless() }
        guard driver == nil else { return }
        let timer = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] timer in
            guard let self else { timer.invalidate(); return }
            self.paint()
        }
        driver = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    static func opacity(age: Double) -> CGFloat {
        guard age >= 0, age < 0.32 else { return 0 }
        let t = min(1, (0.32 - age) / 0.2)
        return CGFloat(t * t * (3 - 2 * t))
    }

    // Prefer the minimap side of the actual editor, including split desktops
    // and displays above or left of the menu bar. Read bounds once per opening.
    static func position(in rect: CGRect) -> NSPoint {
        NSPoint(x: (rect.maxX - 118).rounded(), y: (rect.midY - 56).rounded())
    }

    private final class Glass {
        let vine = WandReviewVine()
        let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 112, height: 112),
                            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        init() {
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.ignoresMouseEvents = true
            panel.hidesOnDeactivate = false
            panel.isReleasedWhenClosed = false
            panel.animationBehavior = .none
            panel.level = .statusBar
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
            panel.sharingType = .none
            panel.setAccessibilityElement(false)
            panel.setAccessibilityHidden(true)
            let view = NSView(frame: panel.frame)
            view.layer = CALayer()
            view.wantsLayer = true
            panel.contentView = view
            // Convert the renderer's positive-down angle to Cocoa coordinates.
            vine.layer.setAffineTransform(CGAffineTransform(scaleX: 1, y: -1))
            view.layer?.addSublayer(vine.layer)
        }
        func hide() {
            vine.clear()
            if panel.isVisible { panel.orderOut(nil) }
        }
        func place(for owner: pid_t) {
            let screens = NSScreen.screens
            guard let first = screens.first else { return }
            let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                   kCGNullWindowID) as? [[String: Any]] ?? []
            for row in rows where row[kCGWindowOwnerPID as String] as? pid_t == owner {
                guard row[kCGWindowLayer as String] as? Int == 0,
                      let bounds = row[kCGWindowBounds as String] as? [String: Any],
                      var frame = CGRect(dictionaryRepresentation: bounds as CFDictionary) else { continue }
                frame.origin.y = first.frame.maxY - frame.maxY
                let parts = screens.map { $0.visibleFrame.intersection(frame) }
                guard let region = parts.max(by: { $0.width * $0.height < $1.width * $1.height }),
                      region.width >= 180, region.height >= 160 else { continue }
                panel.setFrameOrigin(WandReviewOutline.position(in: region))
                return
            }
            let mouse = NSEvent.mouseLocation
            let screen = screens.first { $0.frame.contains(mouse) } ?? first
            panel.setFrameOrigin(WandReviewOutline.position(in: screen.visibleFrame))
        }
    }
}
