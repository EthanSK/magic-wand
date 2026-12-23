import AppKit
import PencilKit

/// Ethan's "both left buttons". Start from a real all-up frame, never a
/// reconstructed press. A chord owns both releases, in either order. No timer
/// competes with a quick dot, screenshot or HUD press. — GPT-6.3 Astra
struct WandWritingButtons {
    enum Action: Equatable { case pass, consume, open, down, up, undo, submit }
    private var previous = 0
    private var armed = false
    private(set) var draining = false
    private(set) var drawing = false

    private var fromHUD = false

    mutating func beginFromHUD() {
        // The HUD has already consumed the opening press and release.
        self = WandWritingButtons()
        fromHUD = true
    }

    mutating func cancel() {
        fromHUD = false
        drawing = false
        draining = previous != 0
        armed = false
    }

    mutating func route(top: Bool, bottom: Bool, synthetic: Bool, eligible: Bool, open: Bool) -> Action {
        if synthetic { return open || draining ? .consume : .pass }
        let keys = (top ? 1 : 0) | (bottom ? 2 : 0)
        defer { previous = keys }
        if keys == 0 { armed = eligible || open }
        if draining {
            if keys == 0 { draining = false }
            return .consume
        }
        if !open && !eligible { armed = false; return .pass }
        if fromHUD && open {
            if bottom && previous & 2 == 0 { drawing = true; return .down }
            if !bottom && drawing { drawing = false; return .up }
            return .consume
        }
        if keys == 3 && armed && previous != 3 {
            draining = true
            drawing = false
            return open ? .submit : .open
        }
        guard open else { return .pass }
        if keys == 1 && previous != 1 { drawing = true; return .down }
        if drawing && !top { drawing = false; return .up }
        if previous == 2 && keys == 0 { return .undo }
        return .consume
    }
}

struct WandWritingPad {
    struct Sample {
        let point: CGPoint
        let time: Double
    }
    typealias Stroke = [Sample]
    static let size = CGSize(width: 832, height: 292)
    static let origin = CGPoint(x: 96, y: 148)
    var tip = origin
    private(set) var strokes: [Stroke] = []
    private(set) var current: Stroke = []
    private(set) var revision = 0
    private(set) var preview = ""
    private(set) var limitReached = false
    private var count = 0
    // Only a lifted pen may leave the paper for the buttons below it.
    // Reaching the bottom of a stroke must never submit the word.
    var overPaper: Bool { tip.y < Self.size.height }
    mutating func move(_ dx: CGFloat, _ dy: CGFloat, _ now: Double, extraHeight: CGFloat = 0) {
        guard dx.isFinite, dy.isFinite else { return }
        let bottom = Self.size.height + (current.isEmpty ? extraHeight : 0)
        tip = CGPoint(x: max(5, min(Self.size.width - 5, tip.x + dx)),
                      y: max(5, min(bottom - 5, tip.y + dy)))
        if let last = current.last, last.point != tip {
            if count + current.count >= 24000 { limitReached = true; return }
            current.append(Sample(point: tip, time: now))
        }
    }
    mutating func down(_ now: Double) {
        guard overPaper else { return }
        guard strokes.count < 128, count < 24000 else { limitReached = true; return }
        current = [Sample(point: tip, time: now)]
    }
    mutating func discardTip() {
        if let start = current.first { tip = start.point }
        current.removeAll()
    }
    mutating func up() {
        guard !current.isEmpty else { return }
        count += current.count
        strokes.append(current)
        current = []
        changed()
    }
    mutating func undo() {
        guard let last = strokes.popLast() else { return }
        count -= last.count
        tip = last[0].point
        limitReached = false
        changed()
    }
    mutating func clear() {
        strokes = []; current = []; count = 0; limitReached = false
        tip = Self.origin
        changed()
    }
    private mutating func changed() { revision += 1; preview = "" }
    @discardableResult mutating func accept(_ text: String?, for version: Int) -> Bool {
        guard version == revision, !strokes.isEmpty else { return false }
        // Insert text only. Never send Return or a control character.
        preview = (text ?? "").components(separatedBy: .controlCharacters.union(.whitespacesAndNewlines))
            .filter { !$0.isEmpty }.joined(separator: " ")
        return true
    }
}

@available(macOS 27, *)
enum WandPencil {
    /// One scale for the whole line. Preserve the position and order of dots,
    /// crosses and spaces. PencilKit expects paper points, with y increasing down.
    static func drawing(_ strokes: [WandWritingPad.Stroke]) -> PKDrawing {
        guard let first = strokes.first?.first else { return PKDrawing() }
        var left = first.point.x, top = first.point.y, bottom = top
        for sample in strokes.joined() {
            left = min(left, sample.point.x)
            top = min(top, sample.point.y)
            bottom = max(bottom, sample.point.y)
        }
        let scale = 20 / max(1, bottom - top)
        let pen = PKInk(.pen, color: .black)
        return PKDrawing(strokes: strokes.compactMap { stroke in
            guard let start = stroke.first else { return nil }
            var elapsed = -0.001
            var path = [PKStrokePoint]()
            for sample in stroke {
                elapsed = max(elapsed + 0.001, sample.time - start.time)
                let location = CGPoint(x: 32 + scale * (sample.point.x - left), y: 32 + scale * (sample.point.y - top))
                path.append(PKStrokePoint(location: location, timeOffset: elapsed, size: CGSize(width: 1.1, height: 1.1),
                    opacity: 1, force: 1, azimuth: 0, altitude: .pi / 2))
            }
            let date = Date(timeIntervalSinceReferenceDate: start.time)
            return PKStroke(ink: pen, path: PKStrokePath(controlPoints: path, creationDate: date))
        })
    }
}

/// Hold the focused control, never its contents. Changing app or field must
/// not turn Submit into typing in an unrelated window. No clipboard or Return.
struct WandWritingTarget {
    let pid: pid_t
    let field: AXUIElement
    let app: String
    static func focused() -> Self? {
        guard let running = NSWorkspace.shared.frontmostApplication,
              running.processIdentifier != getpid(), AXIsProcessTrusted() else { return nil }
        let root = AXUIElementCreateApplication(running.processIdentifier)
        AXUIElementSetMessagingTimeout(root, 0.15)
        func attribute(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
            var value: CFTypeRef?
            guard AXUIElementCopyAttributeValue(element, key as CFString, &value) == .success else { return nil }
            return value
        }
        guard let value = attribute(root, kAXFocusedUIElementAttribute),
              CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        let field = value as! AXUIElement
        AXUIElementSetMessagingTimeout(field, 0.15)
        guard (attribute(field, kAXSubroleAttribute) as? String) != kAXSecureTextFieldSubrole,
              let role = attribute(field, kAXRoleAttribute) as? String,
              [kAXTextAreaRole, kAXTextFieldRole, kAXComboBoxRole].contains(role) ||
                attribute(field, kAXSelectedTextRangeAttribute) != nil else { return nil }
        return Self(pid: running.processIdentifier, field: field, app: running.localizedName ?? "app")
    }

    func insert(_ text: String, alive: () -> Bool) -> Bool {
        guard !text.isEmpty, let now = Self.focused(), now.pid == pid, CFEqual(now.field, field) else { return false }
        let key = kAXSelectedTextAttribute as CFString
        var writable = DarwinBoolean(false)
        if AXUIElementIsAttributeSettable(field, key, &writable) == .success, writable.boolValue {
            // A timeout is ambiguous. Never retry through a second path after a write.
            return alive() && AXUIElementSetAttributeValue(field, key, text as CFString) == .success
        }
        // Some web editors expose the caret but only accept keyboard input.
        // One pair addressed to that process, with no clipboard or modifiers.
        var range: CFTypeRef?
        guard AXUIElementCopyAttributeValue(field, kAXSelectedTextRangeAttribute as CFString, &range) == .success,
              range != nil, let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
              let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else { return false }
        let units = Array(text.utf16)
        down.flags = []; up.flags = []
        down.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        up.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        guard let last = Self.focused(), last.pid == pid, CFEqual(last.field, field), alive() else { return false }
        down.postToPid(pid); up.postToPid(pid)
        return true
    }
}

@available(macOS 27, *)
private final class WandPaper: NSView {
    var pad = WandWritingPad()
    override var isFlipped: Bool { true }
    override func draw(_ dirtyRect: NSRect) {
        let paper = NSBezierPath(roundedRect: bounds, xRadius: 17, yRadius: 17)
        NSColor(calibratedRed: 0.08, green: 0.11, blue: 0.17, alpha: 1).setFill()
        paper.fill()
        NSColor.white.withAlphaComponent(0.12).setStroke()
        for line in [78, 146, 214] {
            let guide = NSBezierPath()
            if line != 214 { guide.setLineDash([3, 5], count: 2, phase: 0) }
            guide.move(to: CGPoint(x: 18, y: line))
            guide.line(to: CGPoint(x: Int(bounds.width) - 18, y: line))
            guide.stroke()
        }
        let ink = NSColor(calibratedRed: 0.48, green: 0.92, blue: 1, alpha: 1)
        ink.setStroke(); ink.setFill()
        func paint(_ stroke: WandWritingPad.Stroke) {
            guard let first = stroke.first else { return }
            if stroke.count == 1 {
                NSBezierPath(ovalIn: CGRect(x: first.point.x-3, y: first.point.y-3, width: 6, height: 6)).fill()
                return
            }
            let path = NSBezierPath()
            path.lineWidth = 4; path.lineCapStyle = .round; path.lineJoinStyle = .round
            path.move(to: first.point)
            for sample in stroke.dropFirst() { path.line(to: sample.point) }
            path.stroke()
        }
        pad.strokes.forEach(paint)
        paint(pad.current)
        guard pad.overPaper else { return }
        let ring = NSBezierPath(ovalIn: NSRect(x: pad.tip.x-7, y: pad.tip.y-7, width: 14, height: 14))
        NSColor.white.setStroke(); ring.lineWidth = 2; ring.stroke()
    }
}

private final class WandFooterTip: NSView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func draw(_ dirtyRect: NSRect) {
        let ring = NSBezierPath(ovalIn: bounds.insetBy(dx: 3, dy: 3))
        NSColor.black.setStroke(); ring.lineWidth = 4; ring.stroke()
        NSColor.white.setStroke(); ring.lineWidth = 2; ring.stroke()
    }
}

@available(macOS 27, *)
@MainActor private final class WandWritingHUD: NSObject {
    let panel: NSPanel
    let paper = WandPaper()
    let preview = NSTextField(labelWithString: "")
    let hint = NSTextField(labelWithString: "")
    let submit = NSButton()
    var target: WandWritingTarget?
    var finish: () -> Void
    let alive: () -> Bool
    let reader = PKStrokeRecognizer(preferredLanguages: [Locale.Language(identifier: "en")])
    var reading = false, pending = false
    var worker: Task<Void, Never>?

    private let fromHUD: Bool
    private let footerTip = WandFooterTip(frame: NSRect(x: 0, y: 0, width: 20, height: 20))
    private var footerPress = false
    private weak var pressedButton: NSButton?

    init?(fromHUD: Bool, finish: @escaping () -> Void, alive: @escaping () -> Bool) {
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(mouse) }) ?? NSScreen.main else { return nil }
        self.fromHUD = fromHUD
        self.finish = finish; self.alive = alive
        target = WandWritingTarget.focused()
        let area = screen.visibleFrame
        let size = NSSize(width: 880, height: 486)
        let scale = min(1, (area.width-20)/size.width, (area.height-20)/size.height)
        let frame = NSRect(x: area.midX-size.width*scale/2, y: area.midY-size.height*scale/2,
                           width: size.width*scale, height: size.height*scale)
        panel = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        super.init()
        panel.isOpaque = false; panel.backgroundColor = .clear; panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false; panel.hasShadow = true; panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.appearance = NSAppearance(named: .darkAqua)
        let root = NSView(frame: NSRect(origin: .zero, size: frame.size))
        panel.contentView = root
        root.bounds = NSRect(origin: .zero, size: size)
        root.wantsLayer = true; root.layer?.cornerRadius = 25
        root.layer?.backgroundColor = NSColor(calibratedRed: 0.035, green: 0.055, blue: 0.095, alpha: 0.99).cgColor
        root.layer?.borderWidth = 1; root.layer?.borderColor = NSColor.white.withAlphaComponent(0.19).cgColor
        func label(_ field: NSTextField, _ rect: NSRect, _ font: NSFont) {
            field.frame = rect; field.font = font; field.lineBreakMode = .byTruncatingTail
            field.textColor = .white; root.addSubview(field)
        }
        let heading = NSTextField(labelWithString: "Handwriting")
        label(heading, NSRect(x: 24,y: 438,width: 190,height: 30), .systemFont(ofSize: 23, weight: .semibold))
        label(hint, NSRect(x: 200,y: 443,width: 648,height: 20), .systemFont(ofSize: 15))
        hint.textColor = .secondaryLabelColor; hint.alignment = .right
        paper.frame = NSRect(origin: CGPoint(x: 24, y: 128), size: WandWritingPad.size)
        root.addSubview(paper)
        label(preview, NSRect(x: 24,y: 73,width: 615,height: 38), .systemFont(ofSize: 25, weight: .medium))
        func button(_ b: NSButton, _ title: String, _ rect: NSRect, _ action: Selector) {
            b.title = title; b.frame = rect; b.bezelStyle = .regularSquare
            b.font = .systemFont(ofSize: b === submit ? 23 : 15, weight: .semibold)
            b.target = self; b.action = action; b.wantsLayer = true
            b.layer?.cornerRadius = 12; b.layer?.masksToBounds = true
            b.contentTintColor = .white
            if b === submit {
                b.isBordered = false
                b.layer?.backgroundColor = NSColor(calibratedRed: 0.07, green: 0.36, blue: 0.83, alpha: 1).cgColor
            }
            root.addSubview(b)
        }
        button(NSButton(), "Undo", NSRect(x: 24,y: 21,width: 88,height: 40), #selector(undo))
        button(NSButton(), "Clear", NSRect(x: 122,y: 21,width: 88,height: 40), #selector(clear))
        button(NSButton(), "Cancel", NSRect(x: 220,y: 21,width: 96,height: 40), #selector(cancel))
        button(submit, "Submit", NSRect(x: 655,y: 21,width: 201,height: 87), #selector(commit))
        let help = NSTextField(labelWithString: fromHUD
            ? "Point at a button and press the HUD key."
            : "Bottom left to undo   ·   Both left to submit")
        label(help, NSRect(x: 334,y: 29,width: 320,height: 22), .systemFont(ofSize: 15))
        help.textColor = .secondaryLabelColor
        if fromHUD { root.addSubview(footerTip) }
        update()
        // PencilKit needs a visible client. Leave the editing app in front.
        panel.orderFrontRegardless(); panel.displayIfNeeded()
    }

    func update(_ message: String? = nil) {
        let pad = paper.pad
        paper.needsDisplay = true
        updateTip()
        hint.stringValue = fromHUD
            ? "Hold the HUD button to write. Release and touch the pad to move."
            : "Hold the top left button to write. Release and touch the pad to move."
        preview.stringValue = message ?? (pad.limitReached ? "Undo or clear to make room." :
            !pad.preview.isEmpty ? pad.preview : pad.strokes.isEmpty ? "Write a word or a short phrase" : "Reading…")
        preview.toolTip = pad.preview.isEmpty ? nil : pad.preview
        submit.isEnabled = !pending && !pad.strokes.isEmpty && pad.current.isEmpty && !pad.limitReached
    }

    func move(_ x: CGFloat, _ y: CGFloat, _ now: Double) {
        guard !pending else { return }
        paper.pad.move(x, y, now, extraHeight: fromHUD ? paper.frame.minY : 0)
        paper.needsDisplay = true
        updateTip()
    }

    private var tipPosition: CGPoint {
        CGPoint(x: paper.frame.minX + paper.pad.tip.x, y: paper.frame.maxY - paper.pad.tip.y)
    }
    private var hovered: NSButton? {
        panel.contentView?.subviews.compactMap { $0 as? NSButton }.first { $0.frame.contains(tipPosition) && $0.isEnabled }
    }
    private func updateTip() {
        guard fromHUD else { return }
        footerTip.isHidden = paper.pad.overPaper
        footerTip.setFrameOrigin(CGPoint(x: tipPosition.x - 10, y: tipPosition.y - 10))
        // Use the native buttons’ real frames as the only hit targets.
        for case let button as NSButton in panel.contentView?.subviews ?? [] {
            button.highlight(button === hovered && (!footerPress || button === pressedButton))
        }
    }
    func act(_ action: WandWritingButtons.Action, _ now: Double) {
        guard !pending else { return }
        switch action {
        case .down:
            footerPress = fromHUD && !paper.pad.overPaper
            if footerPress { pressedButton = hovered; return }
            paper.pad.down(now); update()
        case .up:
            if footerPress {
                footerPress = false
                let selected = pressedButton
                pressedButton = nil
                if let selected, selected === hovered, let action = selected.action {
                    selected.sendAction(action, to: selected.target)
                }
                return
            }
            paper.pad.up(); read()
        case .undo: undo()
        case .submit:
            // A top-first chord can look like the start of a new dot.
            paper.pad.discardTip()
            if paper.pad.strokes.isEmpty { cancel() } else { commit() }
        default: break
        }
    }

    func read() {
        update()
        guard !reading, !paper.pad.strokes.isEmpty, !paper.pad.limitReached else { return }
        reading = true
        worker = Task { [weak self] in
            guard let self else { return }
            // Coalesce fast edits. At most one request at a time, for the
            // newest complete set of strokes. A late answer cannot resurrect ink.
            while self.alive(), !Task.isCancelled, !paper.pad.strokes.isEmpty {
                let version = paper.pad.revision
                let snapshot = WandPencil.drawing(paper.pad.strokes)
                await reader.updateDrawing(snapshot)
                let text = await reader.recognizedText()
                guard alive(), !Task.isCancelled else { return }
                if !paper.pad.accept(text, for: version) { continue }
                reading = false
                if paper.pad.preview.isEmpty {
                    pending = false; update("Couldn’t read that. Add a stroke or try again.")
                } else if pending {
                    pending = false; commit()
                } else { update() }
                return
            }
            reading = false
        }
    }

    @objc func clear() { pending = false; paper.pad.clear(); update() }
    @objc func undo() {
        guard paper.pad.current.isEmpty else { return }
        pending = false; paper.pad.undo(); read()
    }
    @objc func cancel() { finish() }
    func close() {
        worker?.cancel(); worker = nil; pending = false
        panel.orderOut(nil); panel.close()
    }
    @objc func commit() {
        let pad = paper.pad
        guard !pending, alive(), !pad.strokes.isEmpty, pad.current.isEmpty, !pad.limitReached else { update(); return }
        if pad.preview.isEmpty { pending = true; read(); return }
        if target == nil { target = WandWritingTarget.focused() }
        guard let target else { update("Click in a text field, then submit again."); return }
        guard let focused = WandWritingTarget.focused(), focused.pid == target.pid, CFEqual(focused.field, target.field) else {
            update("Return to the original text field in " + target.app + ".")
            return
        }
        guard target.insert(pad.preview, alive: alive) else {
            update("Couldn’t insert the text. Check the field in " + target.app + ".")
            return
        }
        finish()
    }
}

/// Sensor delivery lives on WandInputLane. Only the main queue touches AppKit.
/// Invalidate synchronously on pause/disconnect, including queued recognition.
final class WandWritingSession {
    private let lock = NSLock()
    private var valid = true
    var active: Bool { lock.withLock { valid } }
    @MainActor private var display: AnyObject?
    private let didEnd: (WandWritingSession) -> Void
    private let fromHUD: Bool
    init(fromHUD: Bool = false, didEnd: @escaping (WandWritingSession) -> Void) {
        self.fromHUD = fromHUD
        self.didEnd = didEnd
    }
    func end() {
        guard lock.withLock({ if !valid { return false }; valid = false; return true }) else { return }
        DispatchQueue.main.async { [self] in
            if #available(macOS 27, *) { (display as? WandWritingHUD)?.close() }
            display = nil
        }
        didEnd(self)
    }
    func send(_ action: WandWritingButtons.Action, at time: Double) {
        DispatchQueue.main.async { [weak self] in
            guard #available(macOS 27, *), let self, self.active else { return }
            if action == .open {
                self.display = WandWritingHUD(fromHUD: self.fromHUD, finish: { [weak self] in self?.end() },
                    alive: { [weak self] in self?.active == true })
                if self.display == nil { self.end() }
            } else { (self.display as? WandWritingHUD)?.act(action, time) }
        }
    }
    func move(_ dx: Double, _ dy: Double, at time: Double) {
        DispatchQueue.main.async { [weak self] in
            guard #available(macOS 27, *), let self, self.active else { return }
            (self.display as? WandWritingHUD)?.move(dx, dy, time)
        }
    }
}
