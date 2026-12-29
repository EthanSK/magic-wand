// Ethan's reusable bottom-left experiment label. Configuration is private and
// polled by the receiver's existing housekeeping tick, never by sensor input.
import AppKit

private final class WandExperimentPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// The panel's animated background, one motif per wand state: a tap sends rings
/// out, automatic clicks draw rings in to a target, a pending change turns a
/// dashed dial, and a lost wand leaves broken amber rings. Ethan asked for
/// every wand status to have its own look.
///
/// The housekeeping tick re-renders this panel, so `show` does nothing unless
/// the state or size changed. The motion is Core Animation only and stops
/// after a few beats: this panel can stay open all day. The rings sit at the
/// right and fade toward the words. It lives in this file because the native
/// test compiles an explicit source list. — Claude Opus 5.6
final class WandExperimentBackdrop {
    enum State: Equatable { case tapping, automatic, changing, offline }
    static let beats: Float = 4

    let layer = CALayer()
    private(set) var state: State?
    private(set) var rings: [CAShapeLayer] = []
    private let fade = CAGradientLayer()
    private var size = CGSize.zero, scale: CGFloat = 0
    private var reduced = false

    init() {
        layer.masksToBounds = true
        layer.cornerRadius = 16
        fade.startPoint = CGPoint(x: 0, y: 0.5); fade.endPoint = CGPoint(x: 1, y: 0.5)
        fade.colors = [0, 0.35, 1].map { NSColor.white.withAlphaComponent($0).cgColor }
        fade.locations = [0.4, 0.72, 0.9]
        layer.mask = fade
    }

    func show(_ next: State, size: CGSize, scale: CGFloat,
              reduceMotion: Bool = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion) {
        guard next != state || size != self.size || scale != self.scale || reduceMotion != reduced else { return }
        reduced = reduceMotion
        state = next; self.size = size; self.scale = scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        layer.frame = CGRect(origin: .zero, size: size)
        fade.frame = layer.bounds
        rings.forEach { $0.removeFromSuperlayer() }
        let colour = next == .offline || next == .changing ? NSColor.systemOrange : NSColor.systemCyan
        rings = (0..<4).map { index in
            let ring = CAShapeLayer()
            let radius = 16 + 20 * CGFloat(index)
            ring.path = CGPath(ellipseIn: CGRect(x: -radius, y: -radius, width: radius * 2, height: radius * 2), transform: nil)
            ring.position = CGPoint(x: size.width - 92, y: size.height / 2)
            ring.contentsScale = scale
            ring.fillColor = nil
            ring.strokeColor = colour.cgColor
            ring.lineWidth = 3
            ring.lineCap = .round
            ring.opacity = 0.5 - 0.09 * Float(index)
            // Broken rings are a lost link; the dial's notches are a change
            // waiting for the wand. Neither depends on colour alone.
            if next == .offline { ring.lineDashPattern = [NSNumber(value: 10 + 6 * index), 14] }
            if next == .changing { ring.lineDashPattern = [2, 9] }
            layer.addSublayer(ring)
            return ring
        }
        if !reduceMotion { animate(next) }
    }

    func stop() {
        rings.forEach { $0.removeAllAnimations() }
        state = nil
    }

    private func animate(_ state: State) {
        for (index, ring) in rings.enumerated() {
            let rest = ring.opacity
            switch state {
            // Each beat starts and ends at the resting picture.
            case .tapping: loop(ring, "transform.scale", [1, 1.3, 1], 1.8, 0.14 * Double(index))
                loop(ring, "opacity", [rest, min(1, rest * 2), rest], 1.8, 0.14 * Double(index))
            case .automatic: loop(ring, "transform.scale", [1, 0.8, 1], 2.4, 0.14 * Double(3 - index))
                loop(ring, "opacity", [rest, min(1, rest * 1.8), rest], 2.4, 0.14 * Double(3 - index))
            case .changing: loop(ring, "transform.rotation.z", [0, index % 2 == 0 ? -Float.pi * 2 : Float.pi * 2], 6, 0)
            case .offline: loop(ring, "opacity", [rest, rest * 0.25, rest], 2.8, 0.2 * Double(index))
            }
        }
    }

    private func loop(_ ring: CAShapeLayer, _ key: String, _ values: [Float], _ beat: Double, _ delay: Double) {
        let motion = CAKeyframeAnimation(keyPath: key)
        motion.values = values
        motion.duration = beat
        motion.repeatCount = Self.beats
        motion.beginTime = ring.convertTime(CACurrentMediaTime(), from: nil) + delay
        motion.timingFunctions = values.dropFirst().map { _ in
            CAMediaTimingFunction(name: values.count == 2 ? .linear : .easeInEaseOut)
        }
        ring.add(motion, forKey: key)
    }
}

final class WandExperiment {
    let configurationURL: URL
    private var configuration: WandExperimentConfiguration?
    private var source: Data?
    private var connected = false, rateControl = false, rejected = false
    private var confirmedHz: Int?
    private var sessionHz: Int?
    private var initialHz: Int?
    private var restoreUnconfigured = false
    var canChangeRate: Bool { connected && rateControl && confirmedHz != nil }
    var baselineHz: Int { configuration?.sensorHz ?? initialHz ?? 104 }
    private var requestedHz: Int? { sessionHz ?? configuration?.sensorHz ?? (restoreUnconfigured ? initialHz : nil) }
    // Run the existing acknowledged R command on the normal tick. A reset
    // while the previous request is in flight must still reconcile its reply.
    func setRateTrial(_ hz: Int?) {
        guard hz != sessionHz else {return}
        if let hz, !WandExperimentConfiguration.comparisonRates.contains(hz) {return}
        if hz == nil {restoreUnconfigured = configuration?.sensorHz == nil}
        sessionHz=hz
        attempts=0; rejected=false; sentAt = -.infinity
        batteryComparison.interrupt()
    }
    private var batteryComparison = WandRateComparison()

    // One check on the existing housekeeping tick. Private per-device/firmware
    // totals only. No logs of motion, button presses or screen contents.
    private let storage=DispatchQueue(label:"wand.rate-comparison",qos:.utility)
    private var ledgerURL:URL?
    private var ledgerLoaded=false, storageProblem=false, saving=false
    private var lastSaved:WandRateComparison.Totals=[:]
    private var lastWrite = -Double.infinity
    func compareBattery(board:String,firmware:Int,now:Double,measured:Double,mV:Int?,eligible:Bool) {
        guard board.count==16,board.allSatisfy({$0.isHexDigit}),firmware>0 else{batteryComparison.interrupt();return}
        let file=configurationURL.deletingLastPathComponent().appendingPathComponent("rate-totals-\(board)-\(firmware).json")
        if file != ledgerURL {
            ledgerURL=file;ledgerLoaded=false;storageProblem=false
            batteryComparison.restore([:]);lastWrite=now
            storage.async { [weak self] in
                let totals=try? WandRateComparison.load(file)
                WandInputLane.shared.async {
                    guard let self,self.ledgerURL==file else{return}
                    guard let totals else{self.storageProblem=true;return}
                    self.lastSaved=totals;self.batteryComparison.restore(totals);self.ledgerLoaded=true
                }
            }
        }
        guard ledgerLoaded else{return}
        let usable=eligible && connected && !rejected && (requestedHz==nil || confirmedHz==requestedHz)
        batteryComparison.tick(now:now,wall:Date().timeIntervalSince1970,hz:confirmedHz,
            readings:rates?.readings ?? 0,measured:measured,mV:mV ?? 0,eligible:usable)
        if now-lastWrite>=60 {persistComparison(now:now)}
    }
    private func persistComparison(now:Double) {
        guard ledgerLoaded,!saving,let file=ledgerURL,batteryComparison.totals != lastSaved else{return}
        let snapshot=batteryComparison.totals
        lastWrite=now;saving=true
        storage.async { [weak self] in
            let written=(try? WandRateComparison.save(snapshot,to:file)) != nil
            WandInputLane.shared.async {
                guard let self else{return}
                self.saving=false
                if file==self.ledgerURL {
                    self.storageProblem = !written
                    if written {self.lastSaved=snapshot}
                }
            }
        }
    }

    private var attempts = 0, sentAt = -Double.infinity
    private var counter = WandExperimentRateCounter()
    private var rates: WandExperimentRates?
    private var panel: NSPanel?
    private var title: NSTextField?, sensor: NSTextField?, delivery: NSTextField?
    private var screenID: NSNumber?
    private var toggle: NSButton?
    private let backdrop = WandExperimentBackdrop()
    var animationsEnabled = true {
        didSet { if !animationsEnabled { backdrop.stop() } }
    }
    var onChange: (() -> Void)?
    var manualClick: Bool { configuration?.manualClick ?? false }
    private var appliedManualClick = false, manualClickSupported = false
    private var manualClickUnavailableReason = "Use Control V2 or V3 for Tap to click"
    func setManualClickSupport(_ supported: Bool, reason: String) {
        guard manualClickSupported != supported || manualClickUnavailableReason != reason else { return }
        manualClickSupported = supported; manualClickUnavailableReason = reason; render()
    }
    func setAppliedManualClick(_ enabled: Bool) {
        guard appliedManualClick != enabled else { return }
        appliedManualClick = enabled; render()
    }

    init(url: URL) { configurationURL = url }

    func connection(hz: Double, supportsRateControl: Bool, now: Double) {
        connected = true; rateControl = supportsRateControl
        confirmedHz = hz.isFinite && hz >= 1 && hz <= 6660 ? Int(hz) : nil
        if initialHz == nil {initialHz=confirmedHz}
        batteryComparison.interrupt()
        attempts = 0; rejected = false; sentAt = -.infinity
        counter.reset(now: now); rates = nil
    }
    func disconnected(now: Double) {
        persistComparison(now:now)
        connected = false; confirmedHz = nil; rateControl = false
        batteryComparison.interrupt()
        attempts = 0; rejected = false; sentAt = -.infinity
        counter.reset(now: now); rates = nil
    }
    func received(readings: Int) { counter.frame(readingCount: readings) }
    func postedPointerEvent() { counter.postedPointerEvent() }
    func reply(_ event: String) {
        guard connected, let value = WandExperimentRateReply.parse(event) else { return }
        if confirmedHz != value.hz {batteryComparison.interrupt()}
        confirmedHz = value.hz
        // Never claim a requested rate is active before firmware readback.
        rejected = !value.accepted
        if rejected { attempts = 3 }
    }

    func tick(now: Double, maySend: Bool, send: (String) -> Void) {
        // Bound the file read before allocation. Invalid edits retain the last
        // valid configuration; no settings or hardware state change on parse failure.
        if let attributes = try? FileManager.default.attributesOfItem(atPath: configurationURL.path),
           let size = attributes[.size] as? NSNumber, size.intValue <= 2048,
           let data = try? Data(contentsOf: configurationURL), data != source,
           let next = WandExperimentConfiguration.parse(data) {
            if configuration?.sensorHz != next.sensorHz { attempts = 0; rejected = false; sentAt = -.infinity }
            source = data; configuration = next; onChange?()
        }
        if let value = counter.measure(now: now) { rates = value }
        if connected, rateControl, maySend, let desired = requestedHz,
           desired != confirmedHz, attempts < 3, now - sentAt >= 2 {
            // Presentation/configuration only. Existing BLE ownership sends the
            // one runtime command; there is no extra radio connection or input queue.
            send("R\(desired)"); attempts += 1; sentAt = now
        }
        render()
    }

    var status: [String: Any] {
        var value: [String: Any] = ["visible": configuration?.visible ?? false, "connected": connected,
                                   "rateControl": rateControl, "attempts": attempts, "rejected": rejected,
                                   "inputPath": "macOS events", "virtualMouse": "Not available in this build"]
        if let configuration { value["label"] = configuration.label; value["manualClickSupported"] = manualClickSupported; value["manualClickUnavailableReason"] = manualClickUnavailableReason; value["manualClickDesired"] = configuration.manualClick; value["manualClickApplied"] = appliedManualClick; value["manualClick"] = appliedManualClick }
        if let requestedHz { value["requestedHz"] = requestedHz }
        value["rateComparison"]=batteryComparison.rows
        value["rateStorageProblem"]=storageProblem
        value["rateState"] = !canChangeRate ? "offline" : rejected ? "rejected" :
            requestedHz == nil || requestedHz == confirmedHz ? "confirmed" : attempts>=3 && ProcessInfo.processInfo.systemUptime-sentAt>=2 ? "timeout":"pending"
        if let confirmedHz { value["sensorHz"] = confirmedHz }
        if let rates { value["readingsPerSecond"] = rates.readings; value["reportsPerSecond"] = rates.frames; value["pointerEventsPerSecond"] = rates.pointerEvents }
        return value
    }

    func stop() { DispatchQueue.main.async { self.panel?.orderOut(nil); self.backdrop.stop() } }

    /// Save Tap to click. The panel checkbox, the Settings window and agent
    /// requests all use this one writer on the same canonical file. Preserve
    /// the settled 416 Hz request and the panel's visibility; switching click
    /// mode never retunes or shows them. Without a file it starts a hidden one.
    /// It reads the saved file itself, so a change made before the first
    /// housekeeping tick or just after an outside edit keeps that file's
    /// values. A file that no longer parses is refused rather than replaced.
    /// — author unverified; Claude Opus 5.5
    func setManualClick(_ enabled: Bool) throws {
        var current = WandExperimentConfiguration(visible: false, label: "Tap to click", sensorHz: nil)
        if FileManager.default.fileExists(atPath: configurationURL.path) {
            let size = (try FileManager.default.attributesOfItem(atPath: configurationURL.path)[.size] as? NSNumber)?.intValue ?? .max
            guard size <= 2048, let saved = WandExperimentConfiguration.parse(try Data(contentsOf: configurationURL)) else {
                throw CocoaError(.fileReadCorruptFile, userInfo: [NSFilePathErrorKey: configurationURL.path])
            }
            current = saved
        }
        var value: [String: Any] = ["version": 1, "visible": current.visible,
                                   "label": current.label, "manualClick": enabled]
        if let hz = current.sensorHz { value["sensorHz"] = hz }
        let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
        try data.write(to: configurationURL, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: configurationURL.path)
        // Update retry state only after saving succeeds. Found and fixed by GPT-6.1 Sol.
        if configuration?.sensorHz != current.sensorHz { attempts = 0; rejected = false; sentAt = -.infinity }
        source = data
        configuration = .init(visible: current.visible, label: current.label,
                              sensorHz: current.sensorHz, manualClick: enabled)
        onChange?()
        render()
    }

    @objc private func toggleManualClick(_ sender: NSButton) {
        let enabled = sender.state == .on
        if WandInputLane.shared.isCurrent {
            do { try setManualClick(enabled) }
            catch { render() }
            return
        }
        WandInputLane.shared.async {
            do { try self.setManualClick(enabled) }
            catch { self.render() }
        }
    }

    /// Presentation is derived on input, then rendered only by AppKit's owner.
    /// No UI callback reads the live gesture model. — GPT-6.1 Sol
    private func render() {
        let visible = configuration?.visible == true
        let manual = configuration?.manualClick == true
        let sensorText: String, deliveryText: String
        // The background follows the same state the words below describe.
        let look: WandExperimentBackdrop.State = !connected ? .offline
            : manual != appliedManualClick || (manual && !manualClickSupported) ? .changing
            : appliedManualClick ? .tapping : .automatic
        if connected && manual && !manualClickSupported {
            sensorText = manualClickUnavailableReason
            deliveryText = "Automatic clicks on"
        } else if connected && manual != appliedManualClick {
            sensorText = "Release mouse button to change mode"
            deliveryText = appliedManualClick ? "Automatic clicks off" : "Automatic clicks on"
        } else if connected {
            sensorText = appliedManualClick
                ? "Tap mouse button to click · Hold mouse button without scrolling to stop following"
                : "Automatic clicks on"
            deliveryText = appliedManualClick
                ? "Pointer off: tap to follow · Automatic clicks off"
                : "Tap mouse button to stop following"
        } else {
            sensorText = "Wand disconnected"
            deliveryText = "Waiting for Bluetooth or USB"
        }
        DispatchQueue.main.async {
            guard visible else { self.panel?.orderOut(nil); self.backdrop.stop(); return }
            let panel = self.panel ?? self.makePanel()
            self.panel = panel
            self.title?.stringValue = "Experiment · Tap to click"
            self.toggle?.state = manual ? .on : .off
            self.sensor?.stringValue = sensorText
            self.delivery?.stringValue = deliveryText
            self.place(panel)
            if !panel.isVisible { panel.orderFrontRegardless() }
            self.backdrop.show(look, size: panel.frame.size, scale: panel.backingScaleFactor,
                               reduceMotion: !self.animationsEnabled || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion)
        }
    }

    private static func number(_ value: Double) -> String {
        String(format: "%.0f", value)
    }

    private func place(_ panel: NSPanel) {
        guard let primary = NSScreen.screens.first else { return }
        let key = NSDeviceDescriptionKey("NSScreenNumber")
        let selected: NSScreen
        if let existing = NSScreen.screens.first(where: { $0.deviceDescription[key] as? NSNumber == screenID }) {
            selected = existing
        } else {
            let p = CGEvent(source: nil)?.location ?? .zero
            let cocoa = CGPoint(x: p.x, y: primary.frame.maxY - p.y)
            selected = NSScreen.screens.first(where: { $0.frame.contains(cocoa) }) ?? NSScreen.main ?? primary
            screenID = selected.deviceDescription[key] as? NSNumber
        }
        let visible = selected.visibleFrame
        let width = min(570, max(1, visible.width - 32))
        let frame = CGRect(x: visible.minX + 16, y: visible.minY + 16, width: width, height: 184)
        if panel.frame != frame { panel.setFrame(frame, display: true) }
    }

    private func makePanel() -> NSPanel {
        let panel = WandExperimentPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = true
        panel.hidesOnDeactivate = false; panel.ignoresMouseEvents = false
        panel.level = NSWindow.Level(rawValue: NSWindow.Level.floating.rawValue + 3)
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isReleasedWhenClosed = false
        let view = NSView(); view.wantsLayer = true
        view.layer?.backgroundColor = NSColor(calibratedWhite: 0.08, alpha: 0.94).cgColor
        view.layer?.cornerRadius = 16
        view.layer?.borderColor = NSColor.systemCyan.withAlphaComponent(0.6).cgColor
        view.layer?.borderWidth = 1
        // First subview: always behind the words and the checkbox.
        let field = NSView()
        field.wantsLayer = true
        field.autoresizingMask = [.width, .height]
        field.layer?.addSublayer(backdrop.layer)
        view.addSubview(field)
        func label(_ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor) -> NSTextField {
            let value = NSTextField(labelWithString: "")
            value.font = .monospacedDigitSystemFont(ofSize: size, weight: weight)
            value.textColor = color; value.maximumNumberOfLines = 1; value.lineBreakMode = .byTruncatingTail
            return value
        }
        let title = label(20, .semibold, .white)
        let sensor = label(16, .medium, .systemCyan)
        sensor.maximumNumberOfLines = 2; sensor.lineBreakMode = .byWordWrapping
        sensor.preferredMaxLayoutWidth = 534
        let delivery = label(15, .regular, .white.withAlphaComponent(0.85))
        let toggle = NSButton(checkboxWithTitle: "Enable experiment", target: self, action: #selector(toggleManualClick(_:)))
        toggle.font = .systemFont(ofSize: 17)
        toggle.attributedTitle = NSAttributedString(string: "Enable experiment", attributes: [.font: NSFont.systemFont(ofSize: 17), .foregroundColor: NSColor.white])
        toggle.state = configuration?.manualClick == true ? .on : .off
        toggle.contentTintColor = .white
        self.toggle = toggle
        // The current build posts CGEvents. CoreHID is not a selectable backend
        // here; keep that limitation visible without inventing an active path.
        let inputStatus = label(13, .regular, .secondaryLabelColor)
        inputStatus.stringValue = "Input: macOS events · Virtual mouse: Not available in this build"
        let row = NSStackView(views: [title, toggle, sensor, delivery, inputStatus])
        row.orientation = .vertical; row.alignment = .leading; row.spacing = 5
        row.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(row)
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 18),
            row.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -18),
            row.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
        self.title = title; self.sensor = sensor; self.delivery = delivery
        panel.contentView = view
        return panel
    }
}
