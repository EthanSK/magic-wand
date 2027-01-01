// Native navigation belongs to the receiving app. Only calibration and click diagnostics present notices here.
import AppKit

enum WandNavigationDirection: Equatable {
    case back, forward

    init?(horizontalDelta: Int64) {
        guard horizontalDelta != 0 else { return nil }
        // Native positive horizontal scroll drags content right: Back.
        self = horizontalDelta > 0 ? .back : .forward
    }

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
    enum Motif: Equatable { case calibration, click, back, forward }

    let layer = CALayer()
    private(set) var motif: Motif?
    /// Every drawn mark, back to front, for tests and for `stop`.
    private(set) var marks: [CAShapeLayer] = []
    /// End of the initial motif. A quieter light sweep may continue until dismissal.
    private(set) var settlesAfter: TimeInterval = 0
    private let depth = CAGradientLayer()
    private let light = CAGradientLayer()
    private let ink = CALayer()
    private let well = CAGradientLayer()
    private let gimbal = CALayer()
    private var built: (motif: Motif, size: CGSize, scale: CGFloat)?

    init() {
        layer.masksToBounds = true
        layer.addSublayer(depth)
        layer.addSublayer(light)
        layer.addSublayer(ink)
        light.name = "wand-notice-light"
        // Fade to zero before the edges of the moving layer. Otherwise the
        // oblique gradient can reveal its rectangular boundary against the pill.
        light.startPoint = CGPoint(x: 0.17, y: 0.43)
        light.endPoint = CGPoint(x: 0.83, y: 0.57)
        light.colors = [0, 0.08, 0.88, 0.36, 0].map { NSColor.white.withAlphaComponent($0).cgColor }
        light.locations = [0, 0.18, 0.46, 0.61, 1]
        light.opacity = 0
        well.startPoint = CGPoint(x: 0, y: 0.5); well.endPoint = CGPoint(x: 1, y: 0.5)
        well.colors = [1, 0.42, 0.42, 1].map { NSColor.white.withAlphaComponent($0).cgColor }
        well.locations = [0, 0.3, 0.7, 1]
        ink.mask = well
    }

    /// Restarts the motif. A repeated gesture reuses the layers already built.
    func play(_ motif: Motif, size: CGSize, scale: CGFloat,
              duration: TimeInterval = WandNavigationFeedback.calibrationDuration,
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
        case .calibration:
            illuminate(size, duration: duration)
            animateCalibration()
        case .click:
            illuminate(size, duration: duration)
            for (index, ring) in marks.enumerated() {
                animate(ring, "transform.scale", [1.6, 0.88, 1], after: Double(index % 3) * 0.055, for: 0.44)
                animate(ring, "opacity", [0, CGFloat(ring.opacity)], after: Double(index % 3) * 0.055, for: 0.22)
            }
        case .forward: animateTravel(1, size)
        case .back: animateTravel(-1, size)
        }
    }

    func stop() {
        for mark in marks { mark.removeAllAnimations() }
        gimbal.removeAllAnimations()
        light.removeAllAnimations()
        depth.removeAllAnimations()
        settlesAfter = 0
        motif = nil
    }

    // Ethan wants the backdrop itself to move through the opening, a quieter
    // idle and the close. Keep one finite timeline on the render server. Only
    // the light moves under the words. Short notices skip the idle drift.
    private func illuminate(_ size: CGSize, duration: TimeInterval) {
        guard duration > 0.4, size.width > 0 else { return }
        let close = 1 - WandNoticeReveal.closeTime / duration
        let arrival = min(0.42 / duration, close * 0.65)
        let times = [0, arrival, close, 1].map { NSNumber(value: $0) }
        func sweep(_ layer: CALayer, _ key: String, _ values: [Any]) {
            let animation = CAKeyframeAnimation(keyPath: key)
            animation.values = values
            animation.keyTimes = times
            animation.timingFunctions = [.easeOut, .easeInEaseOut, .easeIn].map {
                CAMediaTimingFunction(name: $0)
            }
            animation.duration = duration
            layer.add(animation, forKey: key)
        }
        let w = size.width
        let rest: CGFloat = duration > 1.2 ? 0.73 : 0.34
        sweep(light, "position.x", [-0.25*w, 0.34*w, rest*w, 0.50*w])
        sweep(light, "opacity", [0.9, 0.34, 0.25, 0.0])
        let start: [NSNumber] = [0, 0.5, 1]
        let left: [NSNumber] = [0, 0.26, 1]
        let right: [NSNumber] = [0, 0.74, 1]
        sweep(depth, "locations", [start, left, duration > 1.2 ? right : left, start])
    }

    // Interrupt the ongoing sweep at its visible position. Discard the
    // scheduled exit too, so a close during entry cannot play a second exit.
    func beginDismissal() {
        guard light.animation(forKey: "opacity") != nil else { return }
        let visible = light.presentation() ?? light
        let from = visible.position.x
        let intensity = visible.opacity
        let stops = depth.presentation()?.locations ?? depth.locations
        depth.removeAllAnimations()
        light.removeAllAnimations()
        func settle(_ target: CALayer, _ key: String, from value: Any) {
            let motion = CABasicAnimation(keyPath: key)
            motion.fromValue = value
            motion.toValue = target.value(forKeyPath: key)
            motion.duration = WandNoticeReveal.closeTime
            motion.timingFunction = CAMediaTimingFunction(name: .easeIn)
            target.add(motion, forKey: key)
        }
        settle(light, "position.x", from: from)
        settle(light, "opacity", from: intensity)
        if let stops { settle(depth, "locations", from: stops) }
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
        light.contentsScale = scale
        light.bounds = CGRect(x: 0, y: 0, width: size.width * 0.84, height: size.height)
        light.position = CGPoint(x: size.width / 2, y: size.height / 2)
        depth.locations = nil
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
            depth.locations = [0, 0.5, 1]
            drawCalibration(size, scale)
        case .click:
            depth.colors = [sky, NSColor(srgbRed: 0.77, green: 1, blue: 0.96, alpha: 1).cgColor, mint]
            depth.locations = [0, 0.5, 1]
            for x in [size.height * 0.42, size.width - size.height * 0.42] {
                for fraction: CGFloat in [0.22, 0.48, 0.82] {
                    let r = size.height * fraction
                    let path = CGPath(ellipseIn: CGRect(x: -r, y: -r, width: 2*r, height: 2*r), transform: nil)
                    mark(path, at: CGPoint(x: x, y: size.height / 2), width: 1.5, opacity: 0.6, scale: scale)
                }
            }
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

/// One dismissible calibration notice. A fresh calibration replaces it.
final class WandNavigationFeedback {
    // The same permission covers calibration, clicks and update notices.
    // Keep their text, duration, buttons and static symbols unchanged.
    // Only present() registers a window, on the main thread. Never retain one.
    private static let shown = NSHashTable<WandNavigationFeedback>.weakObjects()
    private static var motion = true
    static func allowMotion(_ enabled: Bool) {
        motion = enabled
        guard !enabled else { return }
        for notice in shown.allObjects {
            if notice.closing != nil { notice.dismiss(); continue }
            notice.backdrop.stop()
            notice.panel?.contentView?.layer?.mask = nil
        }
    }
    // A brief acknowledgement is enough even if you miss it. — GPT-6.3 Astra
    static let calibrationDuration:TimeInterval=3
    static let calibrationTitle="Wand calibrated"
    private var panel: NSPanel?
    private var label: NSTextField?
    private var arrow: NSImageView?
    let backdrop = WandPulseBackdrop()
    private(set) var timer: Timer?
    private var closing: Timer?

    func showSelection(_ name:String) {
        guard Thread.isMainThread else {DispatchQueue.main.async {self.showSelection(name)};return}
        showMessage("Switched to "+name,isClick:true,blockedSymbol:"arrow.left.arrow.right")
    }

    func showCalibration() {
        guard Thread.isMainThread else {DispatchQueue.main.async {self.showCalibration()};return}
        showMessage(Self.calibrationTitle,isClick:false)
    }

    /// Mouse click accuracy is a running comparison. Show the result by the
    /// pointer user's usual notices without intercepting the next click.
    func showClickAim(_ text:String) {
        guard Thread.isMainThread else {DispatchQueue.main.async {self.showClickAim(text)};return}
        showMessage(text,isClick:true)
    }
    #if WAND_SPARKLE
    // A restart warning needs the version and interruption in the same
    // glance, without moving focus or blocking the cursor. — GPT-6.3 Astra
    func showUpdate(_ text: String) {
        guard let screen = NSScreen.main else { return }
        let panel = self.panel ?? makePanel()
        self.panel = panel
        label?.stringValue = text
        label?.lineBreakMode = .byWordWrapping
        label?.maximumNumberOfLines = 3
        arrow?.image = NSImage(systemSymbolName: "arrow.down.circle", accessibilityDescription: nil)
        var frame = WandNavigationPulse.frame(in: screen.visibleFrame)
        frame.size = NSSize(width: min(560, screen.visibleFrame.width), height: 96)
        frame.origin.x = screen.visibleFrame.midX - frame.width / 2
        frame.origin.y = min(screen.visibleFrame.maxY - frame.height, frame.minY + 104)
        panel.setFrame(frame, display: true)
        present(panel, .calibration, screen, 5)
    }
    #endif

    func showBlockedAction(_ text:String, speech:Bool, at:Double) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.showBlockedAction(text, speech:speech, at:at) }
            return
        }
        // Do not surface a stale refusal on a later desktop or over login.
        guard ProcessInfo.processInfo.systemUptime - at < 2,
              let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier,
              !front.isEmpty, !["com.apple.loginwindow","com.apple.ScreenSaver.Engine","com.apple.ScreenSaver"].contains(front)
        else {return}
        showMessage(text,isClick:true,blockedSymbol:speech ? "mic.slash.fill" : "camera.fill")
    }
    private func showMessage(_ text:String,isClick:Bool,blockedSymbol:String?=nil) {
        let cursor=NSEvent.mouseLocation
        guard let screen=NSScreen.screens.first(where:{$0.frame.contains(cursor)}) ?? NSScreen.main else{return}
        let panel=self.panel ?? makePanel(dismissible:!isClick)
        self.panel=panel
        label?.stringValue=text
        arrow?.image=NSImage(systemSymbolName:blockedSymbol ?? (isClick ? "scope":"checkmark.circle.fill"),accessibilityDescription:nil)
        var frame=WandNavigationPulse.frame(in:screen.visibleFrame)
        frame.size.width=min(isClick ? 470:268,screen.visibleFrame.width)
        if blockedSymbol != nil {
            label?.lineBreakMode = .byWordWrapping
            label?.maximumNumberOfLines = 2
            frame.size.height = max(frame.height,72)
        }
        frame.origin.x=screen.visibleFrame.midX-frame.width/2
        frame.origin.y+=(frame.height+8)*(isClick ? 2:1)
        panel.setFrame(frame,display:true)
        present(panel,isClick ? .click : .calibration,screen,Self.calibrationDuration)
    }

    private func present(_ panel:NSPanel,_ motif:WandPulseBackdrop.Motif,_ screen:NSScreen,_ duration:TimeInterval) {
        closing?.invalidate();closing=nil
        Self.shown.add(self)
        let reduced = !Self.motion || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        panel.alphaValue=1
        panel.ignoresMouseEvents=dismissButton==nil
        panel.contentView?.layoutSubtreeIfNeeded()
        backdrop.play(motif,size:panel.frame.size,scale:screen.backingScaleFactor,duration:duration,reduceMotion:reduced)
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
    }

    @objc private func closeNow() {
        guard Self.motion, closing==nil, let panel,let mask=panel.contentView?.layer?.mask,
              !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else {dismiss();return}
        // Manual dismissal starts exactly where the opening animation got to.
        panel.ignoresMouseEvents=true
        timer?.invalidate();timer=nil
        backdrop.beginDismissal()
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

    deinit { timer?.invalidate(); closing?.invalidate() }
}
