import AppKit
import QuartzCore

// A small card shown once, after someone sets up their first Wand. Power Mode is
// on by default and can be a lot, so the card says so, shows the trail it means
// and has the switch right there.
//
// It owns no setting. The switch reads and changes the saved Power Mode choice
// through WandSettingsController (see WandReceiverSettings.swift), and nothing
// here imports that type, so the tests build this file alone. — Claude Opus 5.6

enum WandPowerCopy {
    static let name = "Power Mode (Magic Trail)"
    static let detail = "Trails, spells and HUD decoration"
    static let hint = "You can change this in Settings."
    static func title(_ on: Bool) -> String { name + (on ? " on" : " off") }
}

/// Decides who still needs the card. The first launch of a build with this file
/// looks for anything only a connected Wand leaves behind. If it finds any, this
/// is an existing setup and the card is never offered. Otherwise a private marker
/// remembers that setup is still under way, so quitting halfway through doesn't
/// make a new user look like an existing one.
///
/// `pending`, `begin` and `finish` belong to the input lane. Only `init` and
/// `claim` touch the disk.
final class WandPowerIntroduction {
    static let fileName = "power-mode-introduction"
    private enum Mark: String { case waiting, done }

    private let file: URL
    private(set) var pending = false
    private var offering = false

    /// `hasChoice`: Power Mode was already saved, on or off. They've found it.
    init(in directory: URL, hasChoice: Bool) {
        file = directory.appendingPathComponent(Self.fileName)
        // Unreadable means unknown. Never introduce the app to someone who may know it.
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: directory.path) else { return }
        if names.contains(Self.fileName) {
            let saved = (try? Data(contentsOf: file)).flatMap { String(data: $0, encoding: .utf8) }
            guard saved == Mark.waiting.rawValue else { return }
            pending = !hasChoice
            if hasChoice { try? save(.done) }
        } else {
            pending = !hasChoice && !names.contains(where: Self.showsEarlierSetup)
            try? save(pending ? .waiting : .done)
        }
    }

    /// Files written only once a Wand has connected. The log, status and
    /// device.json don't count: they exist before the first connection.
    static func showsEarlierSetup(_ name: String) -> Bool {
        ["sense-device.json", "battery-history.json", "calibrations", "active-bridge.json"].contains(name)
            || ["desk-reference", "key-layout-", "rate-totals-"].contains { name.hasPrefix($0) }
    }

    /// One offer at a time.
    func begin() -> Bool {
        guard pending, !offering else { return false }
        offering = true
        return true
    }

    /// `settled` false: there was no clear space, so a later status change may try again.
    func finish(settled: Bool) {
        offering = false
        if settled { pending = false }
    }

    /// Record the card before showing it. If this can't be saved the card stays
    /// away, because the next launch would offer it again.
    func claim() -> Bool {
        do { try save(.done); return true } catch { return false }
    }

    private func save(_ mark: Mark) throws {
        try Data(mark.rawValue.utf8).write(to: file, options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }
}

/// A corner clear of the Receiver's own controls. The centred HUD and the
/// bottom-centre notices never use the corners.
enum WandPowerPlacement {
    static let size = CGSize(width: 420, height: 112)
    static let margin: CGFloat = 16

    static func frame(visible: CGRect, avoiding: [CGRect]) -> CGRect? {
        let area = visible.insetBy(dx: margin, dy: margin)
        guard area.width >= size.width, area.height >= size.height else { return nil }
        let right = area.maxX - size.width, top = area.maxY - size.height
        let corners = [CGPoint(x: right, y: top), CGPoint(x: right, y: area.minY),
                       CGPoint(x: area.minX, y: top), CGPoint(x: area.minX, y: area.minY)]
        return corners.map { CGRect(origin: $0, size: size) }.first { spot in
            !avoiding.contains { $0.insetBy(dx: -8, dy: -8).intersects(spot) }
        }
    }

    /// nil while someone is still busy in the Receiver window and it leaves no
    /// room. Once they move to another app that window no longer counts.
    static func current() -> CGRect? {
        guard let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier,
              !["com.apple.loginwindow", "com.apple.ScreenSaver.Engine", "com.apple.ScreenSaver"].contains(front)
        else { return nil }
        let pointer = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(pointer) }) ?? NSScreen.main else { return nil }
        let active = NSApp.isActive
        let controls = NSApp.windows.filter {
            $0.isVisible && $0.isOnActiveSpace && !$0.ignoresMouseEvents && (active || $0.level != .normal)
        }
        return frame(visible: screen.visibleFrame, avoiding: controls.map(\.frame))
    }
}

/// The trail's own colours, as in the Settings pictures.
private enum WandPowerInk {
    static let ice = 0x00CCFF, blue = 0x3162FF, violet = 0xB071FF, gold = 0xFFB95E
    static func colour(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
        NSColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                blue: CGFloat(hex & 255) / 255, alpha: alpha)
    }
}

/// A pointer with the trail behind it, or on its own when effects are off.
/// The finished picture is the resting state. Turning on draws it in once, on the
/// render server, with no timer and nothing left running.
final class WandPowerArt: NSView {
    static let drawTime: TimeInterval = 0.9
    private static let tail = CGPoint(x: 5, y: 16), head = CGPoint(x: 66, y: 58)

    private let ribbon = CALayer(), sparks = CALayer(), arrow = CAShapeLayer()
    private var strands: [CAShapeLayer] = []
    private(set) var isLit = false
    var isMoving: Bool { !(arrow.animationKeys() ?? []).isEmpty }

    override init(frame: NSRect) {
        super.init(frame: frame)
        layer = CALayer()
        wantsLayer = true
        setAccessibilityElement(false)
        build()
        show(lit: false, moving: false)
    }

    required init?(coder: NSCoder) { nil }

    func show(lit: Bool, moving: Bool) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        stop()
        isLit = lit
        ribbon.isHidden = !lit
        sparks.isHidden = !lit
        arrow.opacity = lit ? 1 : 0.6
        if lit && moving { play() }
    }

    func stop() {
        strands.forEach { $0.removeAllAnimations() }
        sparks.removeAllAnimations()
        arrow.removeAllAnimations()
    }

    func setScale(_ scale: CGFloat) {
        for shape in strands + [arrow] { shape.contentsScale = scale }
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        if let scale = window?.backingScaleFactor { setScale(scale) }
    }

    /// A point along the sweep, `off` to one side of it.
    private static func point(_ t: CGFloat, off: CGFloat = 0) -> CGPoint {
        let dx = head.x - tail.x, dy = head.y - tail.y
        let long = hypot(dx, dy)
        let lift = -9 * sin(CGFloat.pi * t) + off
        return CGPoint(x: tail.x + dx * t - dy / long * lift, y: tail.y + dy * t + dx / long * lift)
    }

    /// Strands wind round each other and meet at the pointer, like the real trail.
    private static func strand(_ index: Int) -> CGPath {
        let f = CGFloat(index)
        let way: CGFloat = index % 2 == 0 ? 1 : -1
        let reach: CGFloat = index == 0 ? 1.2 : 2.5 + 2.2 * f
        let path = CGMutablePath()
        for step in 0...40 {
            let t = CGFloat(step) / 40
            let fan = min(1, (1 - t) * 3)
            let angle = way * t * (7 + 0.9 * f) + f * 2.4
            let p = point(t, off: fan * reach * sin(angle))
            if step == 0 { path.move(to: p) } else { path.addLine(to: p) }
        }
        return path
    }

    private func build() {
        let area = CGRect(origin: .zero, size: bounds.size)
        ribbon.frame = area
        sparks.frame = area
        let colours = [WandPowerInk.ice, WandPowerInk.blue, WandPowerInk.violet, WandPowerInk.ice]
        for (index, colour) in colours.enumerated() {
            let path = Self.strand(index)
            stroke(path, WandPowerInk.colour(colour, 0.18), width: 5)
            stroke(path, WandPowerInk.colour(colour, 0.95), width: 1.5)
        }
        stroke(Self.strand(0), NSColor.white.withAlphaComponent(0.85), width: 0.7)

        // It fades before the tip, so the pointer stays clear.
        let fade = CAGradientLayer()
        fade.frame = area
        fade.startPoint = CGPoint(x: Self.tail.x / area.width, y: Self.tail.y / area.height)
        fade.endPoint = CGPoint(x: Self.head.x / area.width, y: Self.head.y / area.height)
        fade.colors = [0, 1, 1, 0].map { NSColor.white.withAlphaComponent($0).cgColor }
        fade.locations = [0, 0.55, 0.86, 1]
        ribbon.mask = fade

        let dots: [(t: CGFloat, off: CGFloat, radius: CGFloat, colour: Int)] = [
            (0.20, 12, 1.1, WandPowerInk.gold), (0.34, -11, 0.9, WandPowerInk.ice),
            (0.48, 15, 1.3, WandPowerInk.violet), (0.60, -12, 1.0, WandPowerInk.gold),
            (0.74, 13, 0.9, WandPowerInk.ice), (0.84, -13, 1.2, WandPowerInk.violet)]
        for dot in dots {
            let spark = CALayer()
            spark.bounds = CGRect(x: 0, y: 0, width: 2 * dot.radius, height: 2 * dot.radius)
            spark.cornerRadius = dot.radius
            spark.position = Self.point(dot.t, off: dot.off)
            spark.backgroundColor = WandPowerInk.colour(dot.colour).cgColor
            sparks.addSublayer(spark)
        }

        let outline = CGMutablePath()
        outline.addLines(between: [CGPoint(x: 0, y: 0), CGPoint(x: 0, y: -15), CGPoint(x: 3.5, y: -11.8),
                                   CGPoint(x: 5.9, y: -17), CGPoint(x: 8.1, y: -16), CGPoint(x: 5.9, y: -10.9),
                                   CGPoint(x: 10.6, y: -10.9)])
        outline.closeSubpath()
        arrow.path = outline
        arrow.position = Self.head
        arrow.fillColor = NSColor.black.cgColor
        arrow.strokeColor = NSColor.white.cgColor
        arrow.lineWidth = 1.2
        arrow.lineJoin = .round

        layer?.addSublayer(ribbon)
        layer?.addSublayer(sparks)
        layer?.addSublayer(arrow)
    }

    private func stroke(_ path: CGPath, _ colour: NSColor, width: CGFloat) {
        let shape = CAShapeLayer()
        shape.path = path
        shape.fillColor = nil
        shape.strokeColor = colour.cgColor
        shape.lineWidth = width
        shape.lineCap = .round
        shape.lineJoin = .round
        ribbon.addSublayer(shape)
        strands.append(shape)
    }

    private func play() {
        let ease = CAMediaTimingFunction(name: .easeOut)
        for strand in strands {
            let draw = CABasicAnimation(keyPath: "strokeEnd")
            draw.fromValue = 0
            draw.toValue = 1
            draw.duration = Self.drawTime
            draw.timingFunction = ease
            strand.add(draw, forKey: "draw")
        }
        let route = CGMutablePath()
        for step in 0...20 {
            let p = Self.point(CGFloat(step) / 20)
            if step == 0 { route.move(to: p) } else { route.addLine(to: p) }
        }
        let travel = CAKeyframeAnimation(keyPath: "position")
        travel.path = route
        travel.calculationMode = .paced
        travel.duration = Self.drawTime
        travel.timingFunction = ease
        arrow.add(travel, forKey: "travel")
        let glow = CAKeyframeAnimation(keyPath: "opacity")
        glow.values = [0, 0, 1]
        glow.keyTimes = [0, 0.45, 1]
        glow.duration = Self.drawTime + 0.3
        sparks.add(glow, forKey: "glow")
    }
}

/// Drawn here because the card never becomes the key window, and AppKit draws a
/// standard switch in such a window grey, so on would look like off.
final class WandPowerSwitch: NSView {
    private static let track = CGSize(width: 48, height: 28)
    var onPress: (() -> Void)?
    var isOn = false {
        didSet {
            needsDisplay = true
            if isOn != oldValue { NSAccessibility.post(element: self, notification: .valueChanged) }
        }
    }
    private var pressed = false { didSet { needsDisplay = true } }

    override init(frame: NSRect) {
        super.init(frame: frame)
        setAccessibilityElement(true)
        setAccessibilityRole(.checkBox)
        setAccessibilityLabel(WandPowerCopy.name)
        setAccessibilityHelp(WandPowerCopy.hint)
    }

    required init?(coder: NSCoder) { nil }

    override func accessibilityValue() -> Any? { NSNumber(value: isOn) }
    override func accessibilityPerformPress() -> Bool { press(); return true }

    /// The first click counts, and a press never drags the card.
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func mouseDown(with event: NSEvent) { pressed = true }
    override func mouseUp(with event: NSEvent) {
        guard pressed else { return }
        pressed = false
        if bounds.contains(convert(event.locationInWindow, from: nil)) { press() }
    }

    func press() { onPress?() }

    override func draw(_ dirtyRect: NSRect) {
        let track = NSRect(x: bounds.midX - Self.track.width / 2, y: bounds.midY - Self.track.height / 2,
                           width: Self.track.width, height: Self.track.height)
        let pill = NSBezierPath(roundedRect: track.insetBy(dx: 0.5, dy: 0.5),
                                xRadius: Self.track.height / 2, yRadius: Self.track.height / 2)
        NSColor.white.withAlphaComponent(0.14).setFill()
        pill.fill()
        if isOn {
            // The trail streams out behind the knob.
            NSGradient(colors: [WandPowerInk.colour(WandPowerInk.violet, 0.55), WandPowerInk.colour(WandPowerInk.blue),
                                WandPowerInk.colour(WandPowerInk.ice)])?.draw(in: pill, angle: 0)
        }
        NSColor.white.withAlphaComponent(isOn ? 0.5 : 0.38).setStroke()
        pill.lineWidth = 1
        pill.stroke()
        let side = Self.track.height - 6
        let x = isOn ? track.maxX - side - 3 : track.minX + 3
        NSColor.white.withAlphaComponent(pressed ? 0.75 : (isOn ? 1 : 0.85)).setFill()
        NSBezierPath(ovalIn: NSRect(x: x, y: track.minY + 3, width: side, height: side)).fill()
    }
}

private final class WandPowerCloseButton: NSButton {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
}

/// The card's contents. `isOn` reads the state actually in use, including a
/// session trial. `change` saves a new choice and returns why it couldn't.
final class WandPowerCard: NSView {
    let art = WandPowerArt(frame: NSRect(x: 12, y: 14, width: 96, height: 84))
    let toggle = WandPowerSwitch(frame: NSRect(x: 350, y: 34, width: 56, height: 44))
    private let title = NSTextField(labelWithString: "")
    private let note = NSTextField(labelWithString: "")
    private let isOn: () -> Bool
    private let change: (Bool) -> String?
    private let close: () -> Void
    private let allowsMotion: () -> Bool
    private var shown: Bool?
    private(set) var problem: String?
    var titleText: String { title.stringValue }
    var noteText: String { note.stringValue }

    init(isOn: @escaping () -> Bool, change: @escaping (Bool) -> String?, close: @escaping () -> Void,
         allowsMotion: @escaping () -> Bool = { !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }) {
        self.isOn = isOn
        self.change = change
        self.close = close
        self.allowsMotion = allowsMotion
        super.init(frame: NSRect(origin: .zero, size: WandPowerPlacement.size))
        build()
        toggle.onPress = { [weak self] in self?.pressed() }
        refresh()
    }

    required init?(coder: NSCoder) { nil }

    /// Settings, Debug or an agent may have changed it too.
    func refresh() {
        let on = isOn()
        if on != shown { problem = nil }
        render(on)
    }

    private func pressed() {
        problem = change(!(shown ?? isOn()))
        // Always show what is really in use, so a failed save springs back.
        render(isOn())
        if let problem {
            NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested,
                                 userInfo: [.announcement: problem, .priority: NSAccessibilityPriorityLevel.high.rawValue])
        }
    }

    private func render(_ on: Bool) {
        note.stringValue = problem ?? WandPowerCopy.hint
        note.textColor = problem == nil ? NSColor.white.withAlphaComponent(0.68) : .systemOrange
        note.toolTip = problem
        guard on != shown else { return }
        shown = on
        title.stringValue = WandPowerCopy.title(on)
        toggle.isOn = on
        art.show(lit: on, moving: allowsMotion())
        layer?.borderColor = (on ? WandPowerInk.colour(WandPowerInk.ice, 0.45) : NSColor.white.withAlphaComponent(0.2)).cgColor
    }

    @objc private func closePressed() { close() }

    private func build() {
        wantsLayer = true
        // The Settings window's night sky.
        layer?.backgroundColor = NSColor(srgbRed: 0.05, green: 0.085, blue: 0.125, alpha: 0.96).cgColor
        layer?.cornerRadius = 18
        layer?.borderWidth = 1

        let heading = NSFont.systemFont(ofSize: 15, weight: .semibold)
        title.font = heading.fontDescriptor.withDesign(.rounded).flatMap { NSFont(descriptor: $0, size: 15) } ?? heading
        title.textColor = .white
        title.frame = NSRect(x: 118, y: 65, width: 228, height: 20)
        let detail = NSTextField(labelWithString: WandPowerCopy.detail)
        detail.font = .systemFont(ofSize: 12)
        detail.textColor = NSColor.white.withAlphaComponent(0.88)
        detail.frame = NSRect(x: 118, y: 47, width: 228, height: 16)
        note.font = .systemFont(ofSize: 12)
        note.lineBreakMode = .byWordWrapping
        note.maximumNumberOfLines = 2
        note.cell?.truncatesLastVisibleLine = true
        note.frame = NSRect(x: 118, y: 12, width: 228, height: 32)

        let dismiss = WandPowerCloseButton(frame: NSRect(x: 390, y: 82, width: 24, height: 24))
        dismiss.title = ""
        dismiss.image = NSImage(systemSymbolName: "xmark.circle.fill", accessibilityDescription: "Dismiss")
        dismiss.imagePosition = .imageOnly
        dismiss.isBordered = false
        dismiss.contentTintColor = NSColor.white.withAlphaComponent(0.7)
        dismiss.target = self
        dismiss.action = #selector(closePressed)
        dismiss.setAccessibilityLabel("Dismiss")

        for view in [art, title, detail, note, toggle, dismiss] as [NSView] { addSubview(view) }
    }
}

/// A floating panel that never takes focus or activates the app. It stays until
/// dismissed, and can be dragged out of the way.
final class WandPowerPanel {
    private final class Surface: NSPanel {
        override var canBecomeKey: Bool { false }
        override var canBecomeMain: Bool { false }
    }

    private let panel: NSPanel
    private var card: WandPowerCard?
    private let onClose: () -> Void

    /// Main thread only.
    init(frame: CGRect, isOn: @escaping () -> Bool, change: @escaping (Bool) -> String?, onClose: @escaping () -> Void) {
        self.onClose = onClose
        panel = Surface(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.title = WandPowerCopy.name
        panel.appearance = NSAppearance(named: .darkAqua)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.isMovableByWindowBackground = true
        panel.animationBehavior = .none
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let card = WandPowerCard(isOn: isOn, change: change, close: { [weak self] in self?.close() })
        self.card = card
        panel.contentView = card
        card.art.setScale(panel.backingScaleFactor)
        panel.orderFrontRegardless()
    }

    func refresh() { card?.refresh() }

    func close() {
        guard let card else { return }
        self.card = nil
        card.art.stop()
        panel.orderOut(nil)
        onClose()
    }
}
