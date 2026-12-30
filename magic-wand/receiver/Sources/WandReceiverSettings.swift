import Foundation

/// The receiver's half of the everyday settings (WandSettings.swift): the facts
/// each owner already holds and the one save-and-apply action per setting.
/// Every change applies to the running receiver at once; only Sensitivity
/// waits for a connected Sense program when none is running. — Claude Opus 5.5
extension WandReceiver: WandSettingsOwner {
    var deviceConfigurationURL: URL { support.appendingPathComponent("device.json") }
    var settingsRequestPath: String { support.appendingPathComponent(WandSettingsRequest.fileName).path }

    /// In-memory only: status() runs on the input path and must not read disk. — Claude Opus 5.5
    var settingsFacts: WandSettingsFacts {
        let connection: WandSettingsConnection = ready
            ? .ready(transport: senseTransport?.rawValue ?? (device?.state == .connected ? "Bluetooth" : nil))
            : (deviceConnected ? .starting : .searching)
        return WandSettingsFacts(
            isSense: isSense, controlVersion: controlVersion, flickScroll: flickScrollChoice,
            orientationCompensation: motionFilter.orientationCompensation, reviewAxisGestures: reviewAxisEnabled,
            pointerFiltering: motionFilter.path == .tuned, tapToClick: experiment.manualClick,
            pointerGain: sensePointerGain, wandGuide: guide?.visible ?? false,
            connection: connection, touchOnly: senseTransport == nil ? nil : pointerInputPolicy.requiresTouch,
            pointerSmoothing: motionFilter.hasDirectPointerSmoothing,
            holdingStillDetection: motionFilter.hasDirectPointerStillnessRejection,
            touchToAimHUD: hasTouchGatedHUDAim,
            pointerCatchup: hasPointerCatchup, pointerOutputInterpolation: hasPointerOutputInterpolation,
            touchToMove: pointerInputPolicy.touchGateEnabled, nativeDragging: hasNativeDragging, heldScrolling: hasHeldScrolling,
            pointerAcceleration: motionFilter.hasPointerAcceleration, heldScrollSmoothing: heldScroll.sustained.hasSmoothing,
            quietMouseHold: quietMouseHoldChoice, controlFlags:debugControlFlags,
            trailMix: trailMix.rawValue, trailLength: trailMix.length, screenshotLineColor: screenshotLineColor, hudAimSensitivity: hudAimSensitivity, recordingBrightness: recordingBrightness,
            maximumPointerStepMilliseconds:Int((motionFilter.maximumPointerStep*1000).rounded()),
            batteryHistory: batteryHistory.enabled, sensorRateBaseline:experiment.baselineHz,canSetSensorRate:ready && !restoring && experiment.canChangeRate && !senseUpdate.flow.busy && !senseUpdate.preparation.busy,
            roleButtonHeld:senseRoleRouter.hasHeldControls, mouseHoldActive: heldScroll.active || pointerRouter.mouseButtonHeld,
            calibrationSummary: calibrationSummary,
            recalibrationUnavailable: deskCalibration.sampling ? "Calibrating… Leave the wand on the desk." :
                deskCheckUnavailable(at:ProcessInfo.processInfo.systemUptime),picker:wandPicker,
            recordingFire: recordingFire.enabled)
    }

    private var calibrationSummary: String? {
        guard isSense,ready else {return nil}
        if let motionNotice {return motionNotice}
        if deskCalibration.sampling {return "Calibrating… Leave the wand on the desk."}
        if let result=deskCalibration.result {return result}
        if deskCalibration.phase=="retry" {return "Keep the wand still and try again."}
        if deskCalibration.phase=="mismatch" {return "Reading differs too much. Try again on a stable surface."}
        if deskCalibrationSaved {return "Calibrated"}
        if motionFilter.orientation.senseZero != nil {return "Calibration in use · Not saved"}
        return "Not calibrated"
    }

    /// Each setting saves through its existing owner, then reuses the receiver's
    /// existing refresh path, so a menu toggle, an agent request and the window
    /// behave identically. A failed save throws before anything is applied. — Claude Opus 5.5
    func persistAndApply(_ setting: WandSetting, _ value: WandSettingValue) throws {
        switch (setting, value) {
        case (.controlVersion, .number(let version)):
            try options.setValue("controlVersion", version)
            refreshFeatureFlags(); log("CONTROL_VERSION", version)
        case (.maximumPointerStepMilliseconds, .number(let milliseconds)):
            try options.setValue(setting.rawValue, milliseconds);refreshFeatureFlags()
        case (.trailMix,.number(let bits)):
            try options.setValue(setting.rawValue, bits)
            var next = WandTrailMix(rawValue: bits)
            next.length = trailMix.length
            trailMix = next
            refreshTrail()
        case (.trailLength,.number(let length)):
            try options.setValue(setting.rawValue, length)
            trailMix.length = length
            refreshTrail()
        case (.screenshotLineColor,.number(let rgb)):
            try options.setValue(setting.rawValue,rgb)
            screenshotLineColor=rgb
        case (.recordingBrightness, .number(let percent)):
            // Changing a lamp must never reset an ongoing drag or change follow.
            try options.setValue(setting.rawValue, percent)
            recordingBrightness = percent
            senseVirtual?.setRecordingBrightness(percent)
        case (.batteryHistory, .flag(let enabled)):
            try options.set(setting.rawValue, enabled)
            batteryHistory.setEnabled(enabled)
        case (.hudAimSensitivity, .number(let percent)):
            try options.setValue(setting.rawValue, percent)
            refreshFeatureFlags()
        case (.pointerSensitivity, .number(let percent)):
            try applySensePointerGain(WandPointerSensitivity.gain(percent: percent))
        case (.tapToClick, .flag(let enabled)):
            // experiment.onChange applies it now, or at release if a hold owns input.
            try experiment.setManualClick(enabled); log("OPTION_CHANGED", "manualClick", enabled)
        case (.pointerFiltering, .flag(let tuned)):
            try options.setValue("sensePointer", tuned ? WandPointerPath.tuned.rawValue : WandPointerPath.direct.rawValue)
            refreshFeatureFlags(); log("OPTION_CHANGED", "sensePointer", motionFilter.path.rawValue)
        case (.swapBottomKeys, .flag(let enabled)), (.verticalInversion, .flag(let enabled)), (.touchRecenter, .flag(let enabled)), (.touchLight, .flag(let enabled)), (.layeredRecording, .flag(let enabled)), (.hudRightClick, .flag(let enabled)), (.screenshotTripleClick, .flag(let enabled)), (.nativeScrollCurve, .flag(let enabled)),(.scrollDirectionLock, .flag(let enabled)), (.smoothPageScroll, .flag(let enabled)), (.finePageScroll, .flag(let enabled)), (.circleScreenshot, .flag(let enabled)), (.rainbowScreenshot, .flag(let enabled)), (.movableHUD,.flag(let enabled)), (.writingScreenshots,.flag(let enabled)), (.smoothHUDSelection,.flag(let enabled)), (.nearestHUDSelection,.flag(let enabled)), (.wandAnimations,.flag(let enabled)), (.calmHUDScenes,.flag(let enabled)), (.heldShortcuts,.flag(let enabled)), (.landingAim,.flag(let enabled)), (.outerLevels,.flag(let enabled)), (.cinematicSpells,.flag(let enabled)), (.bedtimeTrail,.flag(let enabled)),(.recordingPreview,.flag(let enabled)),(.agentFlowCircling,.flag(let enabled)), (.calibrationNotice,.flag(let enabled)), (.spellStats,.flag(let enabled)), (.natureTrail,.flag(let enabled)), (.trailTransitions,.flag(let enabled)), (.writingDoubleClickExit,.flag(let enabled)), (.writingHistory,.flag(let enabled)), (.localInkReader,.flag(let enabled)), (.recordingLevel,.flag(let enabled)), (.speechUnavailable,.flag(let enabled)), (.freeAimCorrections,.flag(let enabled)), (.slowAimRecovery,.flag(let enabled)), (.customHUDAim, .flag(let enabled)), (.keepFollowUpsOpen, .flag(let enabled)), (.activityPulses, .flag(let enabled)), (.updateRoom, .flag(let enabled)), (.betterDoubleTap, .flag(let enabled)), (.relativeScrollBrake, .flag(let enabled)), (.clickAtPress, .flag(let enabled)), (.pointerTrail, .flag(let enabled)), (.hudColours, .flag(let enabled)), (.parkedHUDTouch, .flag(let enabled)), (.pointerDuringHUD, .flag(let enabled)), (.sustainedScroll, .flag(let enabled)), (.fractionalPointer, .flag(let enabled)), (.longGapProtection, .flag(let enabled)), (.buttonJoltGuard, .flag(let enabled)), (.dropJoltGuard, .flag(let enabled)), (.resumeHUDSelection, .flag(let enabled)), (.directScrolling, .flag(let enabled)), (.scrollBrake, .flag(let enabled)),
             (.touchToMove, .flag(let enabled)), (.nativeDragging, .flag(let enabled)), (.heldScrolling, .flag(let enabled)),
             (.pointerAcceleration, .flag(let enabled)), (.heldScrollSmoothing, .flag(let enabled)), (.quietMouseHold, .flag(let enabled)),
             (.flickScroll, .flag(let enabled)), (.orientationCompensation, .flag(let enabled)),
             (.reviewAxisGestures, .flag(let enabled)), (.pointerSmoothing, .flag(let enabled)),
             (.holdingStillDetection, .flag(let enabled)), (.touchToAimHUD, .flag(let enabled)),
             (.pointerCatchup, .flag(let enabled)), (.pointerOutputInterpolation, .flag(let enabled)):
            // These feature-flags.json keys already share the setting's name.
            try options.set(setting.rawValue, enabled)
            refreshFeatureFlags(); log("OPTION_CHANGED", setting.rawValue, enabled)
        case (.wandGuide, .flag(let visible)):
            guard let guide, try guide.setPersisted(visible) else {
                throw WandSettingError.unavailable(setting, "Wand Guide content is missing from this build.")
            }
            log("OPTION_CHANGED", "wandGuide", visible)
        default:
            throw WandSettingError.invalid(setting)
        }
        status()
    }

    /// A temporary flag has no disk write. Refresh composes the existing saved
    /// options with the controller's process-lifetime overlay. — GPT-6.1 Sol
    func applyForSession(_ setting: WandSetting, _ value: WandSettingValue) throws {
        guard setting.supportsSession else { throw WandSettingError.unavailable(setting, "This setting needs a saved change.") }
        if case (.sensorRate,.number(let hz)) = (setting,value) {
            experiment.setRateTrial(hz)
        } else if case (.wandGuide,.flag(let visible)) = (setting,value) {
            guard let guide,guide.setForSession(visible) else {throw WandSettingError.unavailable(setting,"Wand Guide content is missing from this build.")}
        } else {refreshFeatureFlags()}
        status()
        log("SETTING_SESSION", setting.rawValue, value.json)
    }

    /// Reload saved choices without writing them; restart and Reset agree. — GPT-6.1 Sol
    func restoreSavedSettings() throws {
        experiment.setRateTrial(nil)
        refreshFeatureFlags()
        if let guide {guide.restoreSavedChoice()}
        status()
    }

    /// Menu-bar Options actions. Same validation and saving as the window. — Claude Opus 5.5
    func changeSetting(_ setting: WandSetting, _ value: WandSettingValue) {
        if !WandInputLane.shared.isCurrent {
            WandInputLane.shared.async { self.changeSetting(setting,value) }
            return
        }
        do {
            try settings.change(setting, value)
            refreshConnectionTitle(saveFailed:false)
        } catch {
            refreshConnectionTitle(saveFailed:true)
            log("OPTION_SAVE_FAILED", setting.rawValue, (error as? WandSettingError)?.message ?? error.localizedDescription)
        }
    }

    /// An agent's private settings request (WandSettingsRequest). Requests left
    /// while the receiver was stopped are discarded at launch, like the debug
    /// pause: a stale change never surprises Ethan on the next start. — Claude Opus 5.5
    func readSettingsRequest() {
        guard let request = WandSettingsRequest.take(at: settingsRequestPath) else { return }
        settings.apply(request)
        log("SETTINGS_REQUEST", "applied", settings.lastRequest?.applied.joined(separator: ",") ?? "",
            "errors", settings.lastRequest?.errors.keys.sorted().joined(separator: ",") ?? "")
        status()
    }

    /// Save the new gain, then apply it to a running Sense program without a
    /// reconnect. The program multiplied its canonical CONFIG.gain by the gain
    /// it booted or last reloaded with (`appliedSensePointerGain`), so the
    /// ratio sets the new gain exactly; it also re-sends @ZERO, which resets
    /// only the native filter's in-flight state. Nothing is buffered or delayed.
    /// Without a running program the saved gain applies at the next connection. — Claude Opus 5.5
    func applySensePointerGain(_ gain: Double) throws {
        try WandDeviceConfiguration.savePointerGain(gain, to: deviceConfigurationURL)
        sensePointerGain = gain
        if let applied = appliedSensePointerGain, applied > 0, let virtual = senseVirtual, !restoring {
            virtual.configurePointer(gain / applied)
            appliedSensePointerGain = gain
            log("SENSE_POINTER_GAIN", gain, "applied")
        } else {
            log("SENSE_POINTER_GAIN", gain, "saved for next connection")
        }
    }

    @objc func showSettings() { receiverApplication.show(pane: .settings) }
}
