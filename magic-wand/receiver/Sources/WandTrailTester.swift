// A small, local Core Animation stage inside Debug. The only input is
// movement over this surface. No board, desktop, mic or gesture listeners.
import AppKit
import QuartzCore

/// A preview has its own copy of the same renderer, never the live overlay.
final class WandTrailSample {
    static let choices = [
        ["id":"electricity", "name":"Electricity"],
        ["id":"fire", "name":"Recording fire"],
        ["id":"nature", "name":"Realivy"]
    ] + WandTrailLab.catalog
    private var lab = WandTrailLab()
    private var ribbons: WandLightStreams?
    private var choice = ""
    private var prior: CGPoint?
    private var last = 0.0
    static func another(than id: String) -> String {
        choices.compactMap { $0["id"] }.filter { $0 != id }.randomElement() ?? "electricity"
    }
    func clear() {
        choice = ""; prior = nil; last = 0; ribbons = nil; lab.reset()
    }
    // Test the real motion code without charging spells. The same held
    // position gives one quiet flame, with no real recording or meter.
    func draw(_ id: String, point: CGPoint?, at now: Double, in image: inout WandLightStreams.Frame) -> Bool {
        guard now.isFinite, point.map({$0.x.isFinite && $0.y.isFinite}) ?? true else { clear(); return false }
        if id != choice || now < last || now-last > 0.18 {
            clear(); choice = id
        }
        if id != "electricity", id != "fire", id != "nature" {
            last = now
            return lab.draw(id:id, point:point, at:now, in:&image)
        }
        if ribbons == nil {
            guard point != nil else { return false }
            let pen = WandLightStreams(anchored:true,charged:true,expanding:true,jet:true,
                                       elemental:true,closeSpray:true,stories:true)
            pen.previewOnly()
            var mix = WandTrailMix()
            mix.elementScroll = true; mix.freshTrail = true; mix.windFlame = true
            mix.natureTrail = true; mix.touchFlame = true; mix.prominences = true; mix.fallingIvy = true
            pen.mix = mix
            ribbons = pen
        }
        guard let pen = ribbons else { return false }
        let dt = min(0.05, max(1.0/240, last > 0 ? now-last : 1.0/60))
        let p = point ?? prior ?? .zero
        pen.status(recording:id=="fire", touching:false, at:p,
                   emitting:point != nil, hud:id=="nature", desktop:true)
        if let next = point {
            let a = prior ?? next, delta = CGVector(dx:next.x-a.x,dy:next.y-a.y)
            let distance = hypot(delta.dx,delta.dy)
            if distance > 0.05 || prior == nil {
                pen.move(next,velocity:CGVector(dx:delta.dx/dt,dy:delta.dy/dt),
                         strength:min(1, distance/(dt*1150)),broke:prior == nil || distance>260,dragging:false)
            }
        }
        pen.advance(dt)
        image = pen.frame(head:p)
        prior = point; last = now
        return !pen.empty
    }
}

/// The timer wakes on motion and sleeps once the last stroke fades. It
/// never piles up work after a busy run loop or samples global input.
final class WandTrailPad: NSView {
    private let sample = WandTrailSample()
    private let world = CALayer()
    private lazy var ink = WandLightStreams.Ink(world)
    private var tracking: NSTrackingArea?
    private var timer: Timer?
    private var tip: CGPoint?
    private var stillSwatch = false
    private var latest = 0.0
    var id = "electricity" { didSet { reset() } }
    var timing: ((String) -> Void)?
    private var from = 0.0, elapsed = 0.0, count = 0
    override init(frame: NSRect) {
        super.init(frame:frame)
        wantsLayer = true
        layer?.backgroundColor = CGColor(srgbRed:0.027,green:0.046,blue:0.076,alpha:1)
        layer?.cornerRadius = 13
        layer?.masksToBounds = true
        layer?.addSublayer(world)
        world.setAffineTransform(CGAffineTransform(scaleX:1,y:-1))
        toolTip = "Move here to try a trail. This preview can’t cast spells or take screenshots."
        setAccessibilityElement(true); setAccessibilityRole(.group)
        setAccessibilityLabel("Trail preview")
    }
    required init?(coder: NSCoder) { nil }
    override func layout() {
        super.layout()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        world.position = CGPoint(x:0,y:bounds.height)
        CATransaction.commit()
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect:.zero,options:[.mouseMoved,.mouseEnteredAndExited,.inVisibleRect,.activeInKeyWindow,.enabledDuringMouseDrag],owner:self,userInfo:nil)
        addTrackingArea(area); tracking = area
    }
    override func viewWillMove(toWindow newWindow: NSWindow?) {
        if newWindow !== window { reset() }
        super.viewWillMove(toWindow:newWindow)
    }
    override func mouseEntered(with event:NSEvent) { mouseMoved(with:event) }
    override func mouseDragged(with event:NSEvent) { mouseMoved(with:event) }
    override func mouseDown(with event:NSEvent) { mouseMoved(with:event) }
    override func mouseExited(with event:NSEvent) { tip = nil }
    override func mouseMoved(with event:NSEvent) {
        let p = convert(event.locationInWindow,from:nil)
        guard bounds.contains(p) else { tip = nil; return }
        tip = CGPoint(x:p.x,y:bounds.height-p.y)
        latest = CACurrentMediaTime()
        if stillSwatch && NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { return }
        guard timer == nil else { return }
        from = latest
        let clock = Timer(timeInterval:1.0/60,repeats:true) { [weak self] clock in
            guard let self else { clock.invalidate(); return }
            self.drawStroke()
        }
        timer = clock
        RunLoop.main.add(clock,forMode:.common)
        drawStroke()
    }
    func reset() {
        timer?.invalidate(); timer = nil; tip = nil; stillSwatch = false
        count = 0; elapsed = 0; sample.clear()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        ink.clear()
        CATransaction.commit()
    }
    private func drawStroke() {
        let t = CACurrentMediaTime()
        guard let window, window.isKeyWindow, window.occlusionState.contains(.visible),
              !isHiddenOrHasHiddenAncestor, t-latest < 1.5 else { reset(); return }
        if t-latest > 0.2 { tip = nil }
        var image = WandLightStreams.Frame()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        stillSwatch = still
        if still {
            // A stationary swatch for Reduce Motion. No chasing the pointer.
            sample.clear()
            for i in 0...24 {
                let x=CGFloat(i)/24
                let p=CGPoint(x:bounds.width*(0.21+0.58*x), y:bounds.height*(0.5+0.16*cos(x*6.28)))
                image = WandLightStreams.Frame()
                _ = sample.draw(id,point:p,at:t-Double(24-i)/80,in:&image)
            }
        } else {
            _ = sample.draw(id,point:tip,at:t,in:&image)
        }
        ink.show(image,scale:window.backingScaleFactor)
        CATransaction.commit()
        count += 1; elapsed += CACurrentMediaTime()-t
        if still {
            timer?.invalidate(); timer = nil
            timing?("Still preview · Reduce Motion")
        } else if t-from >= 0.45 {
            timing?(String(format:"%.0f fps  ·  %.2f ms to prepare each frame",Double(count)/(t-from),1000*elapsed/Double(count)))
            from = t; count = 0; elapsed = 0
        }
    }
}

/// A child of the existing window. Escape, dismissal, navigation or leaving
/// Diagnostics tears down the preview. There is no secondary desktop overlay.
final class WandTrailTester: NSView {
    private let pad = WandTrailPad(frame:.zero)
    private let picker = NSPopUpButton(frame:.zero,pullsDown:false)
    private let timing = NSTextField(labelWithString:"Move here to try the trail.")
    private let card = NSVisualEffectView()
    var onClose: (() -> Void)?
    var boundsChanged: ((CGRect) -> Void)?
    private var published = CGRect.null
    private func publish(_ frame: CGRect) {
        if frame != published { published = frame; boundsChanged?(frame) }
    }
    @objc private func refreshBounds() {
        guard let window, window.isKeyWindow, window.occlusionState.contains(.visible),
              let top = NSScreen.screens.first?.frame.maxY else {
            publish(.null); pad.reset(); return
        }
        let area = window.convertToScreen(convert(card.frame,to:nil))
        publish(CGRect(x:area.minX,y:top-area.maxY,width:area.width,height:area.height))
    }
    override func layout() {
        super.layout()
        refreshBounds()
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        let hub=NotificationCenter.default
        hub.removeObserver(self)
        if let window {
            for name in [NSWindow.didMoveNotification, NSWindow.didResizeNotification,
                         NSWindow.didChangeOcclusionStateNotification, NSWindow.didBecomeKeyNotification,
                         NSWindow.didResignKeyNotification, NSWindow.didChangeScreenNotification] {
                hub.addObserver(self,selector:#selector(refreshBounds),name:name,object:window)
            }
            hub.addObserver(self,selector:#selector(refreshBounds),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        }
        refreshBounds()
    }
    override var acceptsFirstResponder: Bool { true }
    override init(frame:NSRect) {
        super.init(frame:frame)
        autoresizingMask = [.width,.height]
        wantsLayer = true
        layer?.backgroundColor = CGColor(gray:0,alpha:0.38)
        card.material = .popover; card.blendingMode = .withinWindow; card.state = .active
        card.wantsLayer = true; card.layer?.cornerRadius = 17; card.layer?.masksToBounds = true
        card.translatesAutoresizingMaskIntoConstraints = false
        addSubview(card)
        let title = NSTextField(labelWithString:"Try a trail")
        title.font = .boldSystemFont(ofSize:17)
        let shuffle = NSButton(title:"Random",target:self,action:#selector(randomise))
        let close = NSButton(title:"Done",target:self,action:#selector(closePreview))
        close.keyEquivalent = "\u{1b}"
        close.toolTip = "Close the preview. Your live trail stays the same."
        shuffle.toolTip = "Try a different trail at random."
        picker.toolTip = "Choose a trail to try here. Your settings stay the same."
        picker.setAccessibilityLabel("Trail")
        for item in WandTrailSample.choices {
            guard let name = item["name"], let id = item["id"] else { continue }
            picker.addItem(withTitle:name)
            picker.lastItem?.representedObject = id
        }
        picker.target = self; picker.action = #selector(selectTrail)
        timing.font = .monospacedDigitSystemFont(ofSize:12,weight:.regular)
        timing.textColor = .secondaryLabelColor
        timing.toolTip = "Preview frames per second and average time spent preparing the layers. This excludes the GPU and your live trail."
        pad.timing = { [weak self] in self?.timing.stringValue = $0 }
        let row = NSStackView(views:[title, NSView(), picker, shuffle, close])
        row.orientation = .horizontal; row.spacing = 8
        for v in [row,pad,timing] { v.translatesAutoresizingMaskIntoConstraints = false; card.addSubview(v) }
        let width = card.widthAnchor.constraint(equalToConstant:624)
        width.priority = .defaultHigh
        let height = pad.heightAnchor.constraint(equalToConstant:244)
        height.priority = .defaultHigh
        NSLayoutConstraint.activate([
            card.topAnchor.constraint(equalTo:topAnchor,constant:18),
            card.centerXAnchor.constraint(equalTo:centerXAnchor), width, height,
            card.widthAnchor.constraint(lessThanOrEqualTo:widthAnchor,constant:-28),
            card.bottomAnchor.constraint(lessThanOrEqualTo:bottomAnchor,constant:-14),
            row.topAnchor.constraint(equalTo:card.topAnchor,constant:14),
            row.leadingAnchor.constraint(equalTo:card.leadingAnchor,constant:16),
            row.trailingAnchor.constraint(equalTo:card.trailingAnchor,constant:-16),
            pad.topAnchor.constraint(equalTo:row.bottomAnchor,constant:12),
            pad.leadingAnchor.constraint(equalTo:row.leadingAnchor),
            pad.trailingAnchor.constraint(equalTo:row.trailingAnchor),
            timing.leadingAnchor.constraint(equalTo:row.leadingAnchor),
            timing.topAnchor.constraint(equalTo:pad.bottomAnchor,constant:10),
            timing.bottomAnchor.constraint(equalTo:card.bottomAnchor,constant:-12)
        ])
    }
    required init?(coder:NSCoder) { nil }
    @objc private func selectTrail() {
        guard let id = picker.selectedItem?.representedObject as? String else { return }
        pad.id = id; timing.stringValue = "Move here to try the trail."
    }
    @objc private func randomise() {
        let id = WandTrailSample.another(than:pad.id)
        if let item = picker.itemArray.first(where: { $0.representedObject as? String == id }) {
            picker.select(item); selectTrail()
        }
    }
    override func cancelOperation(_ sender:Any?) { closePreview() }
    override func mouseDown(with event:NSEvent) {
        if !card.frame.contains(convert(event.locationInWindow,from:nil)) { closePreview() }
    }
    @objc func closePreview() {
        pad.reset()
        removeFromSuperview()
        onClose?()
    }
}
