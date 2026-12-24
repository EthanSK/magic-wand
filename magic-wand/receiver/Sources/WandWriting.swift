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

    mutating func route(top: Bool, bottom: Bool, synthetic: Bool, eligible: Bool, open: Bool, mouse: Bool = false) -> Action {
        if synthetic { return open || draining ? .consume : .pass }
        let keys = (top ? 1 : 0) | (bottom ? 2 : 0) | ((open || draining) && mouse ? 4 : 0)
        defer { previous = keys }
        if keys == 0 { armed = eligible || open }
        if draining {
            if keys == 0 { draining = false }
            return .consume
        }
        if !open && !eligible { armed = false; return .pass }
        // Keep the old pen key. Overlapping it with the switch must still
        // produce exactly one stroke. Neither release can click underneath.
        if open && (fromHUD || mouse || previous & 4 != 0) {
            let pen = mouse || (fromHUD ? bottom : top)
            if pen && !drawing { drawing = true; return .down }
            if !pen && drawing { drawing = false; return .up }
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
    private(set) var canvas = size
    mutating func place(in size: CGSize, at start: CGPoint) {
        canvas = size
        tip = start
        move(0,0,0)
    }
    private(set) var strokes: [Stroke] = []
    private(set) var current: Stroke = []
    private(set) var revision = 0
    private(set) var preview = ""
    private(set) var limitReached = false
    private var count = 0
    // Only a lifted pen may leave the paper for the buttons below it.
    // Reaching the bottom of a stroke must never submit the word.
    var overPaper: Bool { tip.y < canvas.height }
    mutating func move(_ dx: CGFloat, _ dy: CGFloat, _ now: Double, extraHeight: CGFloat = 0) {
        guard dx.isFinite, dy.isFinite else { return }
        let bottom = canvas.height + (current.isEmpty ? extraHeight : 0)
        tip = CGPoint(x: max(5, min(canvas.width - 5, tip.x + dx)),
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

struct WandWritingDraft {
    private(set) var parts: [String] = []
    private(set) var shifted = false
    func text(_ word: String) -> String {
        parts.joined() + styled(word)
    }
    private func styled(_ word: String) -> String {
        shifted ? word.prefix(1).uppercased() + String(word.dropFirst()) : word
    }
    mutating func shift() { shifted.toggle() }
    mutating func separate(_ separator: String, pad: inout WandWritingPad) {
        guard pad.current.isEmpty, !pad.preview.isEmpty || pad.strokes.isEmpty,
              separator == " " || separator == "\n" else { return }
        parts.append(styled(pad.preview) + separator)
        shifted = false
        pad.clear()
    }
    mutating func undo() {
        guard var last = parts.popLast() else { return }
        last.removeLast()
        if !last.isEmpty { parts.append(last) }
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
        // New line is text only. Never turn a line break into a key press
        // in a browser or chat that could interpret it as Send.
        guard !text.contains("\n") else { return false }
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
    private var ink: [CAShapeLayer] = []
    private let tip = CAShapeLayer()
    // The pen tip follows each sample. Only the live stroke changes. Keep
    // finished quadratic curves frozen and the raw points intact for PencilKit.
    func refresh(scale: CGFloat) {
        guard let layer else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let count = pad.strokes.count + (pad.current.isEmpty ? 0 : 1)
        while ink.count > count { ink.removeLast().removeFromSuperlayer() }
        if count > ink.count {
            let mark = CAShapeLayer()
            mark.frame = bounds
            mark.contentsScale = scale
            mark.strokeColor = NSColor.cyan.cgColor
            mark.fillColor = nil
            mark.lineWidth = 3
            mark.lineJoin = .round
            mark.lineCap = .round
            layer.addSublayer(mark)
            ink.append(mark)
        }
        if let first = pad.current.first {
            let path = CGMutablePath()
            path.move(to: first.point)
            var last = first.point
            for sample in pad.current.dropFirst() {
                let p = sample.point
                path.addQuadCurve(to: CGPoint(x: (p.x+last.x)/2, y: (p.y+last.y)/2), control: last)
                last = p
            }
            path.addLine(to: CGPoint(x: last.x + (pad.current.count == 1 ? 0.01 : 0), y: last.y))
            ink.last?.path = path
        }
        if tip.superlayer == nil {
            // A pencil follows Ethan's pen point. The real Mac cursor
            // stays available to other apps and to the toolbar.
            tip.contentsScale = scale
            tip.strokeColor = NSColor.black.withAlphaComponent(0.78).cgColor
            tip.fillColor = NSColor.cyan.cgColor
            tip.lineWidth = 1.6
            tip.lineJoin = .round
            tip.zPosition = 1
            let pencil = CGMutablePath()
            pencil.addLines(between: [.zero, CGPoint(x:2,y:-9), CGPoint(x:17,y:-24),
                CGPoint(x:24,y:-17), CGPoint(x:9,y:-2)])
            pencil.closeSubpath()
            for inset in [0, 12] {
                pencil.move(to: CGPoint(x:2+inset,y:-9-inset))
                pencil.addLine(to: CGPoint(x:9+inset,y:-2-inset))
            }
            tip.path = pencil
            layer.addSublayer(tip)
        }
        tip.position = pad.tip
    }
}

@available(macOS 27, *)
@MainActor private final class WandWritingHUD: NSObject {
    let panel: NSPanel
    let canvas: NSPanel
    var draft = WandWritingDraft()
    let shiftButton = NSButton()
    let spaceButton = NSButton()
    let lineButton = NSButton()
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
    private var footerPress = false
    private weak var pressedButton: NSButton?

    init?(fromHUD: Bool, finish: @escaping () -> Void, alive: @escaping () -> Bool) {
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(mouse) }) ?? NSScreen.main else { return nil }
        self.fromHUD = fromHUD
        self.finish = finish; self.alive = alive
        target = WandWritingTarget.focused()
        let area = screen.visibleFrame
        let size = NSSize(width: 804, height: 150)
        let scale = min(1, (area.width-20)/size.width, (area.height-20)/size.height)
        let frame = NSRect(x: area.midX-size.width*scale/2, y: area.minY+16,
                           width: size.width*scale, height: size.height*scale)
        func floating(_ rect: CGRect) -> NSPanel {
            NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        }
        panel = floating(frame)
        canvas = floating(screen.frame)
        super.init()
        // Only the small toolbar receives physical mouse clicks. A full-size
        // transparent window must never block the desktop or take focus.
        canvas.isOpaque = false
        canvas.backgroundColor = .clear
        canvas.ignoresMouseEvents = true
        canvas.hasShadow = false
        canvas.hidesOnDeactivate = false
        canvas.isReleasedWhenClosed = false
        canvas.level = .floating
        canvas.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary]
        canvas.contentView = paper
        paper.frame = CGRect(origin:.zero,size:screen.frame.size)
        paper.wantsLayer = true
        paper.pad.place(in:screen.frame.size, at:CGPoint(x:mouse.x-screen.frame.minX, y:screen.frame.maxY-mouse.y))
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
        let heading = NSTextField(labelWithString: "Draw to Text")
        label(heading, NSRect(x: 19,y: 108,width: 158,height: 29), .systemFont(ofSize: 21, weight: .semibold))
        label(hint, NSRect(x: 182,y: 113,width: 602,height: 21), .systemFont(ofSize: 14))
        hint.textColor = .secondaryLabelColor; hint.alignment = .right
        label(preview, NSRect(x: 19,y: 60,width: 767,height: 39), .systemFont(ofSize: 23, weight: .medium))
        preview.lineBreakMode = .byTruncatingHead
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
        button(shiftButton, "⇧ Shift", NSRect(x: 15,y: 14,width: 88,height: 38), #selector(shift))
        button(spaceButton, "Space", NSRect(x: 110,y: 14,width: 102,height: 38), #selector(space))
        button(lineButton, "New line", NSRect(x: 219,y: 14,width: 109,height: 38), #selector(newLine))
        button(NSButton(), "Undo", NSRect(x: 335,y: 14,width: 84,height: 38), #selector(undo))
        button(NSButton(), "Clear", NSRect(x: 426,y: 14,width: 86,height: 38), #selector(clear))
        button(NSButton(), "Cancel", NSRect(x: 519,y: 14,width: 92,height: 38), #selector(cancel))
        button(submit, "Submit", NSRect(x: 620,y: 12,width: 168,height: 42), #selector(commit))
        shiftButton.toolTip = "Capitalise the first letter of this word."
        lineButton.toolTip = "Add a line break to the preview. This won’t send your message."
        spaceButton.toolTip = "Keep this word and start the next one with a clear screen."
        update()
        panel.orderFrontRegardless()
        canvas.orderFrontRegardless()
    }

    func update(_ message: String? = nil) {
        let pad = paper.pad
        let text = draft.text(pad.preview)
        hint.stringValue = "Touch to aim. Hold the Wand’s mouse button to write. Release to lift the pencil."
        let waiting = !pad.strokes.isEmpty && pad.preview.isEmpty
        preview.stringValue = message ?? (pad.limitReached ? "Undo or clear to make room." :
            text.isEmpty ? (waiting ? "Reading…" : "Write anywhere on this screen") :
            text.replacingOccurrences(of: "\n", with: " ↵ ") + (waiting ? " …" : ""))
        preview.toolTip = text.isEmpty ? nil : text
        shiftButton.title = draft.shifted ? "⇧ On" : "⇧ Shift"
        spaceButton.isEnabled = !waiting && !pending && pad.current.isEmpty
        lineButton.isEnabled = spaceButton.isEnabled
        submit.isEnabled = !pending && (!text.isEmpty || !pad.strokes.isEmpty) && pad.current.isEmpty && !pad.limitReached
        updateTip()
    }

    func move(_ x: CGFloat, _ y: CGFloat, _ now: Double) {
        paper.pad.move(x, y, now)
        updateTip()
    }

    private var tipPosition: CGPoint {
        let screen = CGPoint(x:canvas.frame.minX + paper.pad.tip.x, y:canvas.frame.maxY - paper.pad.tip.y)
        return panel.contentView!.convert(panel.convertPoint(fromScreen:screen),from:nil)
    }
    private var hovered: NSButton? {
        panel.contentView?.subviews.compactMap { $0 as? NSButton }.first { $0.frame.contains(tipPosition) && $0.isEnabled }
    }
    private func updateTip() {
        paper.refresh(scale:canvas.backingScaleFactor)
        let target = hovered
        for case let button as NSButton in panel.contentView?.subviews ?? [] {
            button.highlight(button === target && (!footerPress || button === pressedButton))
        }
    }
    @objc func shift() { draft.shift(); update() }
    @objc func space() { draft.separate(" ",pad:&paper.pad); update() }
    @objc func newLine() { draft.separate("\n",pad:&paper.pad); update() }

    func act(_ action: WandWritingButtons.Action, _ now: Double) {
        // A delayed recognition result can still be cancelled from the Wand.
        // Only the toolbar remains usable while a submission is waiting.
        if pending && action != .down && !footerPress { return }
        switch action {
        case .down:
            footerPress = panel.contentView?.bounds.contains(tipPosition) == true
            if pending && !footerPress { return }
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
                updateTip()
                return
            }
            paper.pad.up(); read()
        case .undo: undo()
        case .submit:
            // A top-first chord can look like the start of a new dot.
            paper.pad.discardTip()
            if paper.pad.strokes.isEmpty && draft.parts.isEmpty { cancel() } else { commit() }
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

    @objc func clear() { pending = false; draft = WandWritingDraft(); paper.pad.clear(); update() }
    @objc func undo() {
        guard paper.pad.current.isEmpty else { return }
        if paper.pad.strokes.isEmpty { draft.undo(); update(); return }
        pending = false; paper.pad.undo(); read()
    }
    @objc func cancel() { finish() }
    func close() {
        worker?.cancel(); worker = nil; pending = false
        canvas.orderOut(nil); canvas.close()
        panel.orderOut(nil); panel.close()
    }
    @objc func commit() {
        let pad = paper.pad
        guard !pending, alive(), pad.current.isEmpty, !pad.limitReached else { update(); return }
        if pad.preview.isEmpty && !pad.strokes.isEmpty { pending = true; read(); return }
        let result = draft.text(pad.preview)
        guard !result.isEmpty else { return }
        if target == nil { target = WandWritingTarget.focused() }
        guard let target else { update("Click in a text field, then submit again."); return }
        guard let focused = WandWritingTarget.focused(), focused.pid == target.pid, CFEqual(focused.field, target.field) else {
            update("Return to the original text field in " + target.app + ".")
            return
        }
        guard target.insert(result, alive: alive) else {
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
