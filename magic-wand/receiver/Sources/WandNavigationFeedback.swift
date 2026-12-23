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

/// Ethan: every wand notification should have "a cool core animations based
/// background instead of just like cyan ... specific to its function and
/// purpose". Back and Forward drive chevrons and light streaks the way the
/// page moves. Calibration tumbles gyro rings and a gimbal that settle level,
/// then one ring locks round the pill.
///
/// Decisions:
/// - Core Animation layers only. The render server moves them, so this adds
///   no timer, and each animation is finite and shorter than its notice.
/// - The ink is white and the text black, so the art can only raise the text's
///   contrast. A mask also quiets the ink behind the words.
/// - Model values are the finished picture. Reduce Motion shows that picture
///   with no animation, and a finished animation has nothing to jump back to.
/// - It is a plain class around a layer, in this file, because the native test
///   compiles an explicit source list and no view behaviour is needed.
/// — Claude Opus 5.6
final class WandPulseBackdrop {
    enum Motif: Equatable { case calibration, back, forward }

    let layer = CALayer()
    private(set) var motif: Motif?
    /// Every drawn mark, back to front, for tests and for `stop`.
    private(set) var marks: [CAShapeLayer] = []
    /// When the last animation ends, in seconds after `play`. 0 when still.
    private(set) var settlesAfter: TimeInterval = 0
    private let depth = CAGradientLayer()
    private let ink = CALayer()
    private let well = CAGradientLayer()
    private let gimbal = CALayer()
    private var built: (motif: Motif, size: CGSize, scale: CGFloat)?

    init() {
        layer.masksToBounds = true
        layer.addSublayer(depth)
        layer.addSublayer(ink)
        well.startPoint = CGPoint(x: 0, y: 0.5); well.endPoint = CGPoint(x: 1, y: 0.5)
        well.colors = [1, 0.42, 0.42, 1].map { NSColor.white.withAlphaComponent($0).cgColor }
        well.locations = [0, 0.3, 0.7, 1]
        ink.mask = well
    }

    /// Restarts the motif. A repeated gesture reuses the layers already built.
    func play(_ motif: Motif, size: CGSize, scale: CGFloat,
              reduceMotion: Bool = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        stop()
        self.motif = motif
        if built.map({ $0.motif != motif || $0.size != size || $0.scale != scale }) ?? true {
            build(motif, size: size, scale: scale)
            built = (motif, size, scale)
        }
        guard !reduceMotion else { return }
        switch motif {
        case .calibration: animateCalibration()
        case .forward: animateTravel(1, size)
        case .back: animateTravel(-1, size)
        }
    }

    func stop() {
        for mark in marks { mark.removeAllAnimations() }
        gimbal.removeAllAnimations()
        settlesAfter = 0
        motif = nil
    }

    // MARK: Drawing

    private func build(_ motif: Motif, size: CGSize, scale: CGFloat) {
        let bounds = CGRect(origin: .zero, size: size)
        marks.forEach { $0.removeFromSuperlayer() }
        marks = []
        gimbal.removeFromSuperlayer()
        let planes: [CALayer] = [layer, depth, ink, well]
        for plane in planes { plane.frame = bounds; plane.contentsScale = scale }
        layer.cornerRadius = size.height / 2
        // The bright end leads even with Reduce Motion. Give each direction
        // its own hue as well, so it reads before the first moving chevron.
        let sky = NSColor(srgbRed: 0.20, green: 0.75, blue: 1, alpha: 1).cgColor
        let mint = NSColor(srgbRed: 0.46, green: 1, blue: 0.75, alpha: 1).cgColor
        let gold = NSColor(srgbRed: 1, green: 0.68, blue: 0.20, alpha: 1).cgColor
        let violet = NSColor(srgbRed: 0.70, green: 0.65, blue: 1, alpha: 1).cgColor
        depth.startPoint = CGPoint(x: 0, y: 0.5); depth.endPoint = CGPoint(x: 1, y: 0.5)
        switch motif {
        case .calibration:
            let light = NSColor(srgbRed: 1, green: 0.92, blue: 0.56, alpha: 1).cgColor
            depth.colors = [gold, light, gold]
            drawCalibration(size, scale)
        case .forward:
            depth.colors = [sky, mint]
            drawTravel(1, size, scale)
        case .back:
            depth.colors = [NSColor(srgbRed: 0.65, green: 0.91, blue: 1, alpha: 1).cgColor, violet]
            drawTravel(-1, size, scale)
        }
    }

    /// Paths are drawn round `centre`, so turns and scales pivot there.
    @discardableResult
    private func mark(_ path: CGPath, at centre: CGPoint, width: CGFloat?, opacity: Float,
                      scale: CGFloat, in parent: CALayer? = nil) -> CAShapeLayer {
        let shape = CAShapeLayer()
        shape.path = path
        shape.position = centre
        shape.contentsScale = scale
        shape.lineCap = .round; shape.lineJoin = .round
        shape.fillColor = width == nil ? NSColor.white.cgColor : nil
        shape.strokeColor = width == nil ? nil : NSColor.white.cgColor
        shape.lineWidth = width ?? 0
        shape.opacity = opacity
        (parent ?? ink).addSublayer(shape)
        marks.append(shape)
        return shape
    }

    private static let chevrons = 7
    private static let streaks: [(height: CGFloat, length: CGFloat)] = [(0.2, 64), (0.78, 88), (0.36, 40), (0.64, 52), (0.9, 34)]

    private func drawTravel(_ way: CGFloat, _ size: CGSize, _ scale: CGFloat) {
        let half = size.height / 2, step = size.width / CGFloat(Self.chevrons - 1)
        for index in 0..<Self.chevrons {
            let path = CGMutablePath()
            path.move(to: CGPoint(x: -way * half * 0.45, y: half * 1.1))
            path.addLine(to: CGPoint(x: way * half * 0.45, y: 0))
            path.addLine(to: CGPoint(x: -way * half * 0.45, y: -half * 1.1))
            // Index 0 trails; the last chevron is the brightest, at the lead end.
            let x = way > 0 ? CGFloat(index) * step : size.width - CGFloat(index) * step
            mark(path, at: CGPoint(x: x, y: half), width: 6,
                 opacity: 0.1 + 0.5 * Float(index) / Float(Self.chevrons - 1), scale: scale)
        }
        // Streaks only cross the pill. At rest they are invisible.
        for streak in Self.streaks {
            let path = CGMutablePath()
            path.move(to: CGPoint(x: -streak.length / 2, y: 0))
            path.addLine(to: CGPoint(x: streak.length / 2, y: 0))
            mark(path, at: CGPoint(x: size.width / 2, y: size.height * streak.height), width: 2, opacity: 0, scale: scale)
        }
    }

    private func drawCalibration(_ size: CGSize, _ scale: CGFloat) {
        let centre = CGPoint(x: size.width / 2, y: size.height / 2)
        // Three gyro rings seen almost edge on.
        let rings: [(rise: CGFloat, opacity: Float)] = [(0.34, 0.75), (0.72, 0.5), (1.15, 0.32)]
        for (rise, opacity) in rings {
            let radius = CGSize(width: size.width * 0.47, height: size.height * rise)
            mark(CGPath(ellipseIn: CGRect(x: -radius.width, y: -radius.height, width: radius.width * 2, height: radius.height * 2),
                        transform: nil), at: centre, width: 1.75, opacity: opacity, scale: scale)
        }
        // The gimbal's level marks sit at the two ends only. A full horizon
        // line would strike through the words.
        gimbal.bounds = CGRect(origin: .zero, size: size)
        gimbal.position = centre
        ink.addSublayer(gimbal)
        for side in [CGFloat(-1), 1] {
            let path = CGMutablePath()
            path.move(to: CGPoint(x: -11, y: 0)); path.addLine(to: CGPoint(x: 11, y: 0))
            for tick in [CGFloat(-8), 8] {
                path.move(to: CGPoint(x: -4, y: tick)); path.addLine(to: CGPoint(x: 4, y: tick))
            }
            mark(path, at: CGPoint(x: centre.x + side * (size.width / 2 - 20), y: centre.y), width: 2.5, opacity: 0.95,
                 scale: scale, in: gimbal)
        }
        // The lock: one ring just inside the pill's own edge.
        let lock = CGRect(x: 4 - centre.x, y: 4 - centre.y, width: max(1, size.width - 8), height: max(1, size.height - 8))
        mark(CGPath(roundedRect: lock, cornerWidth: lock.height / 2, cornerHeight: lock.height / 2, transform: nil),
             at: centre, width: 2, opacity: 0.7, scale: scale)
    }

    // MARK: Motion

    private func animate(_ target: CALayer, _ key: String, _ values: [CGFloat], after delay: TimeInterval,
                         for duration: TimeInterval, _ curve: CAMediaTimingFunctionName = .easeOut) {
        let motion = CAKeyframeAnimation(keyPath: key)
        motion.values = values
        motion.duration = duration
        motion.beginTime = target.convertTime(CACurrentMediaTime(), from: nil) + delay
        // Hold the first value until a staggered mark starts.
        motion.fillMode = .backwards
        motion.timingFunction = CAMediaTimingFunction(name: curve)
        target.add(motion, forKey: key)
        settlesAfter = max(settlesAfter, delay + duration)
    }

    private func animateTravel(_ way: CGFloat, _ size: CGSize) {
        for (index, chevron) in marks.prefix(Self.chevrons).enumerated() {
            let delay = 0.03 * Double(index)
            animate(chevron, "transform.translation.x", [-way * 70, way * 7, 0], after: delay, for: 0.42)
            animate(chevron, "opacity", [0, min(1, CGFloat(chevron.opacity) * 1.7), CGFloat(chevron.opacity)], after: delay, for: 0.42)
        }
        for (index, streak) in marks.dropFirst(Self.chevrons).enumerated() {
            let delay = 0.05 * Double(index)
            animate(streak, "transform.translation.x", [-way * size.width * 0.7, way * size.width * 0.7], after: delay, for: 0.46, .linear)
            animate(streak, "opacity", [0, 0.95, 0.95, 0], after: delay, for: 0.46, .linear)
        }
    }

    private func animateCalibration() {
        // Damped values, not a spring: every path ends exactly at rest.
        for (index, ring) in marks.prefix(3).enumerated() {
            let turn: CGFloat = index % 2 == 0 ? 1 : -1
            let delay = 0.06 * Double(index)
            animate(ring, "transform.scale.y", [-turn, turn * 0.1, 1.5, 0.7, 1.12, 0.96, 1], after: delay, for: 1.15)
            animate(ring, "transform.rotation.z", [turn * 0.22, -turn * 0.13, turn * 0.07, -turn * 0.03, 0], after: delay, for: 1.15)
            animate(ring, "opacity", [0, CGFloat(ring.opacity)], after: delay, for: 0.2)
        }
        animate(gimbal, "transform.rotation.z", [-0.16, 0.11, -0.065, 0.03, -0.01, 0], after: 0, for: 1.2)
        if let lock = marks.last {
            animate(lock, "transform.scale", [0.72, 1.02, 1], after: 1.0, for: 0.45)
            animate(lock, "opacity", [0, 1, CGFloat(lock.opacity)], after: 1.0, for: 0.6)
        }
    }
}

// Ethan’s boot-up: uncover the whole pill through a narrow luminous line.
// Mask the content rather than resizing a panel or stretching the lettering.
// The two transitions fit inside the existing lifetime. No input waits on them.
enum WandNoticeReveal {
    static let closeTime:TimeInterval=0.14
    static let key="wand-aperture"
    static func show(on layer:CALayer, size:CGSize, duration:TimeInterval, reduceMotion:Bool) {
        layer.mask=nil
        guard !reduceMotion, size.width>0, size.height>0 else{return}
        let aperture=CALayer()
        aperture.backgroundColor=NSColor.black.cgColor
        aperture.cornerRadius=size.height/2
        aperture.frame=CGRect(origin:.zero,size:size)
        layer.mask=aperture
        let shapes=CAKeyframeAnimation(keyPath:"bounds")
        let end=duration-closeTime
        shapes.keyTimes=[0,0.045/duration,0.095/duration,0.185/duration,end/duration,(end+0.094)/duration,1].map{NSNumber(value:$0)}
        shapes.values=[CGSize(width:6,height:3),CGSize(width:size.width*0.32,height:4),
            CGSize(width:size.width*0.88,height:18),size,size,CGSize(width:size.width*0.32,height:4),.zero]
            .map{NSValue(rect:CGRect(origin:.zero,size:$0))}
        shapes.duration=duration
        shapes.timingFunctions=Array(repeating:CAMediaTimingFunction(name:.easeInEaseOut),count:6)
        // The run loop may be busy at expiry. Never flash the open state again.
        shapes.fillMode = .forwards
        shapes.isRemovedOnCompletion=false
        aperture.add(shapes,forKey:key)
    }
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
    let backdrop = WandPulseBackdrop()
    private(set) var timer: Timer?
    private var closing: Timer?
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
        present(panel, direction == .back ? .back : .forward, screen, WandNavigationPulse.duration)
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
        present(panel,.calibration,screen,Self.calibrationDuration)
    }

    private func present(_ panel:NSPanel,_ motif:WandPulseBackdrop.Motif,_ screen:NSScreen,_ duration:TimeInterval) {
        closing?.invalidate();closing=nil
        let reduced=NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        panel.alphaValue=1
        panel.ignoresMouseEvents=dismissButton==nil
        panel.contentView?.layoutSubtreeIfNeeded()
        backdrop.play(motif,size:panel.frame.size,scale:screen.backingScaleFactor,reduceMotion:reduced)
        if let layer=panel.contentView?.layer {
            WandNoticeReveal.show(on:layer,size:panel.frame.size,duration:duration,reduceMotion:reduced)
        }
        panel.orderFrontRegardless()
        CATransaction.commit()
        scheduleDismissal(after:duration)
    }

    private(set) var dismissButton:NSButton?
    func scheduleDismissal(after duration:TimeInterval=calibrationDuration) {
        timer?.invalidate()
        let timer=Timer(timeInterval:duration,repeats:false){[weak self] fired in
            if self?.timer === fired {self?.dismiss()}
        }
        self.timer=timer
        RunLoop.main.add(timer,forMode:.common)
    }

    @objc func dismiss() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.dismiss() }; return }
        timer?.invalidate(); timer = nil
        closing?.invalidate();closing=nil
        panel?.orderOut(nil)
        panel?.contentView?.layer?.mask=nil
        backdrop.stop()
        direction = nil
    }

    @objc private func closeNow() {
        guard closing==nil, let panel,let mask=panel.contentView?.layer?.mask,
              !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else {dismiss();return}
        // Manual dismissal starts exactly where the opening animation got to.
        panel.ignoresMouseEvents=true
        timer?.invalidate();timer=nil
        let shrink=CABasicAnimation(keyPath:"bounds")
        shrink.fromValue=NSValue(rect:mask.presentation()?.bounds ?? mask.bounds)
        shrink.toValue=NSValue(rect:.zero)
        shrink.duration=WandNoticeReveal.closeTime
        shrink.timingFunction=CAMediaTimingFunction(name:.easeInEaseOut)
        shrink.fillMode = .forwards
        shrink.isRemovedOnCompletion=false
        mask.add(shrink,forKey:WandNoticeReveal.key)
        let timer=Timer(timeInterval:shrink.duration,repeats:false){[weak self] fired in
            if self?.closing === fired {self?.dismiss()}
        }
        closing=timer
        RunLoop.main.add(timer,forMode:.common)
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
        view.layer?.cornerRadius = 22
        view.layer?.borderWidth = 1
        view.layer?.borderColor = NSColor.white.withAlphaComponent(0.28).cgColor
        // The first subview, so the art is always behind the words and the
        // close button, including when the notice is dismissed mid-animation.
        let field = NSView()
        field.wantsLayer = true
        field.autoresizingMask = [.width, .height]
        field.layer?.addSublayer(backdrop.layer)
        view.addSubview(field)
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
                               target:self,action:#selector(closeNow))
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
