import AppKit

/// The receiver's wand guide lifecycle; the panel and its rules are WandGuidePanel.swift.
extension WandReceiver {
    var guideRequestPath: String { support.appendingPathComponent(WandGuideRequest.fileName).path }

    /// Opens at launch only if left open, or if an agent asked while the
    /// receiver was not running.
    func startGuide() {
        let controller = WandGuideController(
            preference: support.appendingPathComponent("guide.json"), presenter: WandGuidePanelPresenter(),
            content: { [weak self] in
                guard let self, let url = Bundle.main.url(forResource: "wand-guide", withExtension: "json"),
                      let data = try? Data(contentsOf: url) else { return nil }
                return WandGuideContent.parse(data, sense: self.isSense,swapped:self.senseRoleRouter.hasSwappedControls,hasReplacementKeys:self.senseRoleRouter.hasReplacementKeys,circle:self.debugControlFlags[.circleScreenshot]==true,writing:self.writingSupported,
                    touch:self.pointerInputPolicy.requiresTouch && self.pointerInputPolicy.touchGateEnabled,
                    contextual:self.hasContextualMouseHold,centre:self.debugControlFlags[.touchRecenter]==true,
                    touchLight:self.pointerInputPolicy.requiresTouch && self.debugControlFlags[.touchLight]==true,
                    onPadDouble:self.nativeClicks.onPadDoubleClick && self.hasNativeDragging && !self.hasScreenshotTripleClick,
                    offPadDouble:self.hasPadFreeDoubleClick && !self.hasScreenshotTripleClick)
            })
        controller.deliverUserClose = WandInputLane.shared.async
        controller.onChange = { [weak self] in self?.guideChanged() }
        guide = controller
        if let request = WandGuideRequest.take(at: guideRequestPath) { controller.apply(request) } else { controller.restore() }
        guideChanged()
    }

    func readGuideRequest() {
        guard let request = WandGuideRequest.take(at: guideRequestPath) else { return }
        guide?.apply(request); log("GUIDE_REQUEST", request.visible ? "show" : "hide")
    }

    func guideChanged() {
        let visible = guide?.visible == true
        settings.observeSessionFlag(.wandGuide,visible)
        DispatchQueue.main.async { [weak self] in self?.guideMenuItem?.state = visible ? .on : .off }
        status()
    }

    /// The menu item shares the Settings window’s Wand Guide switch and saving path. — Claude Opus 5.5
    @objc func toggleGuide() { if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.toggleGuide()};return}; changeSetting(.wandGuide, .flag(!(guide?.visible ?? false))) }
}
