import Foundation
import Darwin
import ApplicationServices

/// Sense wand session lifecycle. The link owns USB/Bluetooth; the virtual Puck
/// runs the canonical program; every gesture, HUD, speech, scrolling, dwell,
/// rest and sleep decision stays in the existing receiver and Puck code.
extension WandReceiver {
    var senseSelectionURL: URL { support.appendingPathComponent("sense-device.json") }

    var selectionLocked:Bool {
        senseUpdate.flow.busy || senseUpdate.preparation.busy || senseUpdate.setup.keyBoardID != nil ||
            senseLink?.updater != nil
    }

    // A switch must not carry a held control, drawing or update
    // into another device's session. Check again on the input lane at commit.
    var canSwitchWand:Bool {
        guard switchRestriction == nil else{return false}
        if senseTransport == nil {return true}
        guard ready,!restoring else{return false}
        // No mapped outputs can cross a transport change in diagnostics.
        if flexibleWiring && senseRoleRouter.layout == nil {return true}
        // A newly connected Wand is muted until release. A stuck key must
        // not trap someone on that Wand. Never transfer a live gesture.
        if waitingForRelease {return true}
        if (senseInfo?.update.firmwareNumber ?? 0)<WandSenseControlRoles.minimumFirmware {return true}
        // Every key edge sends its own report. A quiet Wand repeats the
        // unchanged levels at the ten-second battery heartbeat. Reject a
        // missed heartbeat, not seven seconds of every resting interval.
        return deskInputsAtRest && pointerInputPolicy.touched != true &&
            WandPicker.currentReport(senseLatestInput?.time,now:ProcessInfo.processInfo.systemUptime)
    }

    // The picker explains the same restrictions that protect the actual switch.
    private var switchRestriction:String? {
        if selectionLocked {return "Finish the update before changing Wands."}
        if buttonCheck.active {
            return buttonCheck.learning != nil ? "Button setup is open. Actions are paused." :
                "Finish checking the buttons to switch Wands."
        }
        if deskCalibration.sampling {return "Wait for calibration to finish before switching Wands."}
        // The recording belongs to Agent Flow. A latched recording can
        // continue on the next Wand. Only a real outstanding press is busy.
        if controls.speechPressed {return "Release the recording button to switch Wands."}
        if hudSession || hudButtonHeld {return "Close the HUD to switch Wands."}
        if screenshotActive || screenshot.ownsPointer {return "Finish the screenshot to switch Wands."}
        if handwriting != nil {return "Finish drawing to switch Wands."}
        if heldScroll.active || pointerRouter.mouseButtonHeld || senseRoleRouter.hasHeldControls {
            return "Release the controls to switch Wands."
        }
        return nil
    }

    // Manual selection can rescue a stuck or unconfigured device. That
    // exception must never let a spare take over while Ethan is using one.
    private var automaticWandChoice:Bool { debugControlFlags[.autoSwitchWands]==true }
    private var listenForWands:Bool {
        automaticWandChoice && !actionPause.paused && !buttonCheck.active &&
        !selectionLocked && !learningWiring && !updateWork.active(at:Date().timeIntervalSince1970)
    }
    private var acceptsOtherWand:Bool {
        guard listenForWands,canSwitchWand,!waitingForRelease,buttons==0,
              !context.isActive,!scrollActive,selectedReviewMode==nil,wandShortcutMode==nil,
              !review.isHeld,!hiddenReviewPending,!hiddenReviewOperating,!writingButtons.draining,
              !senseRoleRouter.holdingDebug,senseRoleRouter.pendingSpeech==nil,
              hudButtonTap?.isValid != true,pendingRecenter?.isValid != true,
              !restoring,op1Aim==nil else{return false}
        return senseTransport==nil || (!flexibleWiring || senseRoleRouter.layout != nil)
    }

    var wandPicker:WandPicker {
        guard isSense,let link=senseLink else{return WandPicker()}
        var picker=WandPicker()
        let names=link.roster?.labels ?? [:]
        let symbols=WandPicker.symbols(known:Set(names.keys),visible:Set(link.choices.keys))
        let standby=link.standbyIDs
        picker.locked=selectionLocked || link.fixedID != nil || link.switching
        picker.blocked = !canSwitchWand
        // One answer in the menu, Settings and Debug. A radio connection
        // alone does not imply that this Wand can control the pointer.
        let controlState:String = {
            if selectionLocked {return "Updating"}
            if buttonCheck.active {return buttonCheck.learning != nil ? "Setting up" : "Checking buttons"}
            if actionPause.paused {return "Paused"}
            if flexibleWiring && senseRoleRouter.layout==nil {return "Needs setup"}
            if !ready || restoring {return "Starting"}
            return waitingForRelease ? "Release to start" : "In use"
        }()
        for id in link.choices.keys.sorted() {
            let count=link.wired.filter{$0==id}.count
            let active=link.info?.id==id
            let radio=standby.contains(id)
            let route=active ? link.active?.rawValue ?? "" : count==1 ? "USB" : radio ? "Bluetooth" : "Offline"
            let duplicate=count>1
            let fallback=link.radioEligible(id)
            let name=names[id] ?? "Wand "+String(id.suffix(6)).uppercased()
            picker.options.append(.init(token:link.choices[id]!,name:name,
                link:duplicate ? "Duplicate USB identity" : route,
                active:active,selected:link.pinnedID==id,preferred:link.roster?.preferred==id,
                available:!duplicate && (count==1 || fallback),connected:active || count==1 || radio,
                known:names[id] != nil,emoji:symbols[id] ?? "",
                state:active ? controlState : link.pinnedID==id ? "Waiting" : "",
                battery:duplicate ? "Battery unknown" : link.batteryLabel(id)))
        }
        picker.options.sort{$0.name.localizedStandardCompare($1.name) == .orderedAscending}
        if link.fixedID != nil {picker.note="The Receiver is configured for one specific Wand."}
        else if let reason=switchRestriction {picker.note=reason}
        else if link.switching {picker.note="Checking the selected Wand…"}
        else if senseTransport != nil && flexibleWiring && senseRoleRouter.layout==nil {picker.note="Connected. Set up buttons to start."}
        else if waitingForRelease {picker.note="Release the buttons and touchpad to start."}
        else if link.switchFailed {picker.note="Couldn’t connect. Restored your previous selection."}
        else if link.unavailablePorts>0 {picker.note="Checking USB. A busy or unidentified Wand can’t be selected."}
        else if let pending=picker.options.first(where:{$0.selected && !$0.active}) {picker.note="Waiting for "+pending.name+"."}
        else if picker.blocked {picker.note="Finish the current action and release the controls to switch."}
        else if link.pinnedID==nil && !link.wired.isEmpty {picker.note="Choose which Wand to use."}
        return picker
    }

    func chooseWand(_ command:String) -> Bool {
        guard let link=senseLink,!wandPicker.locked else{return false}
        let parts=command.split(separator:".")
        guard parts.count==2,let id=link.choices.first(where:{$0.value==parts[1]})?.key else{return false}
        if parts[0]=="use" { return canSwitchWand && link.choose(id) }
        guard var roster=link.roster else{return false}
        if parts[0]=="clear",roster.preferred==id {roster.preferred=nil}
        else if parts[0]=="prefer",roster.labels[id] != nil {roster.preferred=id}
        else {return false}
        return saveRoster(roster)
    }

    private func saveRoster(_ roster:WandSenseRoster) -> Bool {
        do {
            try roster.save(senseSelectionURL)
            senseLink?.saved(roster)
            return true
        } catch { log("SENSE_SELECTION_SAVE_FAILED",error.localizedDescription);return false }
    }

    func rememberSenseID(_ id:String) {
        var roster=senseLink?.roster ?? WandSenseRoster(id:id)
        var names=roster.labels
        if names[id]==nil {names[id]="Wand "+String(id.suffix(6)).uppercased()}
        roster.names=names
        if saveRoster(roster) {log("SENSE_SELECTED_OVER_USB")}
    }

    func startSense() {
        if mainQueueProbe == nil {mainQueueProbe=WandMainQueueProbe {delay in log("MAIN_QUEUE_DELAY_MS",Int(delay*1000))}}
        if inputQueueProbe == nil {inputQueueProbe=WandMainQueueProbe(enqueue: WandInputLane.shared.async) {delay in log("INPUT_QUEUE_DELAY_MS",Int(delay*1000))}}
        if senseLink == nil {
            let link = WandSenseLink()
            let timing=WandInputTiming.shared
            link.onArrival={timing.received(at:$0,started:$1)}
            link.onDelivered={timing.delivered(seconds:$0)}
            link.onScan={timing.scan(seconds:$0)}
            let writer=WandTimingFile()
            timing.publish={writer.replace($0)}

            link.roster=WandSenseRoster.load(senseSelectionURL)
            link.fixedID=deviceSettings.senseID
            // A name learned over USB alone isn't consent to pair a radio.
            // Use the same private store that already knows this board.
            link.hasRadioKey={ [weak self] id in self?.senseUpdateKeys.load(id) != nil }
            link.recentInputWindow=WandTripleClick.window
            link.automaticChoice={ [weak self] in self?.automaticWandChoice==true }
            link.autoEnabled={ [weak self] in self?.listenForWands==true }
            link.canTakeOver={ [weak self] in self?.acceptsOtherWand==true }
            link.automaticReady={ [weak self] in
                guard let self else{return false}
                return self.ready && !self.restoring && !self.waitingForRelease &&
                    self.senseTransport != nil && self.deskInputsAtRest
            }
            link.switched={ [weak self] name in self?.switchFeedback.showSelection(name) }
            link.canChangeTransport={ [weak self] in self?.canSwitchWand == true }
            link.updating={ [weak self] in self?.selectionLocked == true }
            link.onChoices={ [weak self] in self?.status() }
            link.onHardware = { [weak self] hardware in
                self?.senseDashboard.status(["type": "hardware", "hardware": hardware])
                self?.status()
            }
            link.onPin = { [weak self] id in self?.rememberSenseID(id) }
            link.onLog = { log($0) }
            // Reuse the update flow as the only owner of authorization state.
            // Its15-second timer still ends a silent attempt; this adds no
            // ordinary pointer delay or extra update wait. — GPT-6.1 Sol
            link.hasUpdateAuthorizationInProgress = { [weak self] in self?.senseUpdate.flow.state == .authorizing }
            link.onReady = { [weak self] info, transport in self?.senseReady(info, transport) }
            link.onLost = { [weak self] transport, reason in log("SENSE_DISCONNECTED", transport.rawValue, reason); self?.senseUpdateConnectionLost(); self?.endSenseSession() }
            link.onBatchBegin = { [weak self] in self?.pointerCatchup.begin() }
            link.onBatchEnd = { [weak self] in
                guard let self else { return }
                if self.pointerCatchup.end(),self.pointerCatchup.pending { self.flushPointerCatchup() }
            }
            link.onLine = { [weak self] line, arrival in
                guard let self else{return}
                self.sensePowerReport(line)
                self.senseLine(line, arrival)
            }
            senseLink = link
        }
        senseLink?.start()
    }

    private func sensePowerReport(_ line:WandSenseLine) {
        guard let info=senseInfo,let transport=senseTransport,
              let supplied=WandSensePower.supplied(line,firmware:info.update.firmwareNumber ?? 0,
                                                    wired:transport == .usb),
              supplied != deskSleep.usbPowered else{return}
        let pending=deskSleep.sleeping || standbyResume != nil
        deskSleep.setUSBPower(supplied)
        if supplied && pending {
            standbyResume=nil
            senseVirtual?.cancelAutomaticSleep()
        }
        log("SENSE_USB_POWER",supplied)
    }

    func senseReady(_ info: WandSenseInfo, _ transport: WandSenseLink.Transport) {
        endSenseSession()
        guard let sources = WandVirtualPuck.Sources.bundled(bridge: modeBridge), let virtual = WandVirtualPuck(sources: sources) else {
            // Do not fake a working wand: without the canonical program nothing is ready.
            log("SENSE_PROGRAM_UNAVAILABLE"); senseLink?.drop("program unavailable"); return
        }
        WandInputTiming.shared.reset()
        senseSessionNumber += 1
        deskSleep.setUSBPower(transport == .usb)
        batteryHistory.connect(board: info.id, wake: info.wake)
        if op1Aim != nil {op1Aim=nil;aimFeedback.dismiss()}
        let firmware=info.update.firmwareNumber ?? 0
        buttonCheck.reconnect(board:info.id,firmware:firmware,session:senseSessionNumber,now:ProcessInfo.processInfo.systemUptime)
        wiringState="";normallyOpenMouse=nil;restMouse=nil
        waitingForRelease = firmware>=WandSenseControlRoles.flexibleFirmware ||
            (firmware>=WandSenseControlRoles.minimumFirmware && (senseLink?.choices.count ?? 0)>1)
        let layout=WandSenseKeyLayout.read(in:support,board:info.id,firmware:firmware)
        senseRoleRouter=WandSenseRoleRouter(firmware:firmware,layout:layout)
        senseSpeechButtons=WandSenseSpeechButtons() // Older three-button layouts only.
        pointerInputPolicy.touchPin = senseRoleRouter.firmware >= WandSenseControlRoles.directFirmware
            ? WandSenseControlRoles.directTouch : "D4"
        pointerInputPolicy.requiresTouch = (info.update.firmwareNumber ?? 0) >= 17
        pointerInputPolicy.hasNativeMouseDrag = pointerInputPolicy.requiresTouch
        pointerInputPolicy.hasVerticalInversion = deviceSettings.hasVerticalInversion
        // Reconnection retains the native controller's session trials. Defaults
        // keep smoothing/filtering/catch-up OFF and holding-still detection ON;
        // sensor/report rate and the Puck path stay independent. — GPT-6.1 Sol
        refreshPointerTrials()
        pointerInputPolicy.resetTouch(); appliedSenseTouch=nil; touchRecenter.cancel()
        senseInfo = info; senseTransport = transport; senseSession.reset(); senseClock.reset(); senseLastReading = -.infinity; senseStaleReadings = 0; senseMouseButtonTimer.reset(); senseHUDButtonTimer.reset()
        // Ethan (2026-11-01): a still pointer repeats its stop-to-click about
        // once a second (`senseRepeatInterval`; he found 300 ms too fast).
        // Sense only; any movement or cancellation ends the repeats.
        dwell.repeatInterval = WandDwellClick.senseRepeatInterval
        senseUpdateIdentity(info, transport)
        experiment.connection(hz: info.odr, supportsRateControl: info.rateControl, now: ProcessInfo.processInfo.systemUptime)
        restDetection = WandRestDetection(cache: support.appendingPathComponent("desk-reference-sense-\(info.id).json"))
        virtual.onTimedText = { [weak self, weak virtual] text, times in
            guard let self, let virtual, self.senseVirtual === virtual else { return }
            self.receiveText(text, eventTimes:times)
        }
        // DEVICE_LIGHT is the intermediate control mode. Record the actual
        // colour request after input priority and brightness, never every
        // animation tick. A request is not a measurement of emitted light.
        var lastRGB:(UInt8,UInt8,UInt8)?
        virtual.onLight = { [weak self, weak virtual] r,g,b in
            guard let self,let link=self.senseLink else{return}
            let rgb=WandSenseLight.rgb(r,g,b),command=WandSenseCommand.light(rgb)
            link.send(command)
            // Mirror the red channel already sent to this Wand. Observing a
            // sample never writes another command or wakes the display.
            if let virtual, self.senseVirtual === virtual, self.recording.isRecording {
                let enabled = self.ready && !self.restoring && self.debugControlFlags[.activityPulses] == true
                    && self.debugControlFlags[.layeredRecording] == true
                (WandPointerEffects.sink as? WandPointerTrail)?.recordingLight(
                    red: rgb.0, peakPercent: self.recordingBrightness, enabled: enabled)
            }
            // Record each channel joining or leaving the mix, including
            // the start of a fade. Keep pulse frames off the disk. These
            // are real command samples, not a claim about the final hue.
            let sameChannels=lastRGB.map {
                ($0.0>0) == (rgb.0>0) && ($0.1>0) == (rgb.1>0) && ($0.2>0) == (rgb.2>0)
            } ?? false
            if !sameChannels {
                // Keep transitions useful without logging a voice-derived value.
                let summary = self.recording.isRecording && rgb.0 > 0 ? "L**" + command.suffix(4) : command
                log("SENSE_LIGHT_REQUEST",summary,"transition")
            }
            lastRGB=rgb
        }
        virtual.onSensor = { [weak self] mode in self?.senseLink?.send(WandSenseCommand.sensor(mode)) }
        virtual.onSleep = { [weak self, weak virtual] manual in
            guard let self,let virtual,self.senseVirtual === virtual,
                  manual || !self.deskSleep.usbPowered else{return}
            self.senseLink?.send(WandSensePower.standby(manual:manual,firmware:firmware))
            self.batteryHistory.disconnect(standby: true)
            log("SENSE_STANDBY_REQUESTED")
        }
        virtual.onLog = { log("SENSE_PROGRAM", $0) }
        senseVirtual = virtual
        let calibration = knownSenseZero()
        motionFilter.orientation.senseZero = calibration.map { SIMD3($0.x,$0.y,$0.z) }
        deskCalibrationSaved=calibration != nil
        calibrationSavedAt=nil
        if calibration != nil,let key=calibrationKey {
            let date=try? calibrationURL(for:key).resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate
            calibrationSavedAt=date?.timeIntervalSince1970
        }
        let zero = calibration?.json
        let booted = virtual.boot(sources, zero: zero, runtime: runtimeVersion, revision: bridgeRevision(sources.bridge),
                                  pointerGain: sensePointerGain, hasTouchFollow: pointerInputPolicy.requiresTouch,
                                  hasNativeMouseDrag: pointerInputPolicy.hasNativeMouseDrag)
        if booted {
            virtual.configureActivity(enabled:debugControlFlags[.activityPulses] == true,version:activityVersion)
            virtual.touchLightVersion=touchLightVersion
            virtual.touchLightEnabled = pointerInputPolicy.requiresTouch && debugControlFlags[.touchLight] == true
            virtual.setRecordingBrightness(recordingBrightness)
            virtual.setLayeredRecording(pointerInputPolicy.requiresTouch && debugControlFlags[.layeredRecording] == true)
            virtual.showTouch(false)
            virtual.send("global.wandHasButtonJoltGuard="+(debugControlFlags[.buttonJoltGuard] == true ? "true":"false")+";")
        }
        appliedSensePointerGain = booted ? sensePointerGain : nil
        if actionPause.paused { virtual.holdSensor(true) } // Debug pause keeps full-rate telemetry.
        log("SENSE_CONNECTED", transport.rawValue, info.firmware, "program", booted ? "complete" : "FAILED", "knownZero", zero != nil,
            "pointerGain", sensePointerGain)
        if !info.motion { log("SENSE_MOTION_SENSOR_UNAVAILABLE") }
        senseDashboard.status(["type": "status", "state": "live", "transport": transport.rawValue, "session": senseSessionNumber])
        loadingRuntime = false; bridgeLoadFailed = false; deadline(seconds: 60); status()
        startRuntimeHandshake()
    }

    /// This board's saved zero. A zero saved by the 2026-10-29a–c builds (134 per
    /// deg/s, key without "-c875") is converted once, never re-learned or shared.
    func knownSenseZero() -> WandCalibration? {
        guard let key = calibrationKey else { return nil }
        if let zero = WandCalibrationStore.read(calibrationURL(for: key), device: key) { return zero }
        let legacy = String(key.dropLast("-c875".count))
        guard key.hasSuffix("-c875"), let old = WandCalibrationStore.read(calibrationURL(for: legacy), device: legacy) else { return nil }
        let zero = WandSenseUnits.migrateLegacyZero(old)
        guard zero.valid else { return nil }
        // The restore prints WAND_CALIBRATED, which saves it under the new key.
        log("KNOWN_CALIBRATION_MIGRATED"); return zero
    }

    /// Lost link, transport switch or deadline: release every native button and
    /// pending lane through the existing reset, then discard the program and
    /// its timers. Nothing from this session is replayed into the next.
    func endSenseSession() {
        if screenshot.isTracing {endScreenshot(reason:"link ended",contextActive:false)}
        guard senseVirtual != nil || senseTransport != nil else { return }
        batteryHistory.disconnect()
        deskSleep.setUSBPower(false)
        cancelDeskCalibration()
        deskInputsAtRest=false;deskCalibrationSaved=false;calibrationSavedAt=nil
        motionFilter.orientation.senseZero=nil
        finishButtonCheck("disconnected");senseLatestInput=nil;waitingForRelease=false
        reset()
        senseVirtual?.teardown(); senseVirtual = nil; appliedSensePointerGain = nil
        experiment.disconnected(now: ProcessInfo.processInfo.systemUptime)
        pointerInputPolicy.resetTouch(); appliedSenseTouch=nil; touchRecenter.cancel()
        senseUpdate.batteryMillivolts=nil;senseUpdate.batteryStamp = -.infinity;senseUpdate.charging=false
        senseInfo = nil; senseTransport = nil; senseSession.reset(); senseClock.reset(); senseMouseButtonTimer.reset(); senseHUDButtonTimer.reset()
        senseSpeechButtons=WandSenseSpeechButtons()
        if op1Aim != nil {op1Aim=nil;aimFeedback.dismiss()}
        senseRoleRouter=WandSenseRoleRouter()
        dwell.repeatInterval = nil // A later Puck session stays single-shot.
        senseDashboard.status(["type": "status", "state": "searching", "session": senseSessionNumber])
        status()
    }

    /// The last mouse-button press's physical duration from Sense frame times, or
    /// nil without a live Sense link (the Puck keeps arrival timing).
    /// Previously bottomPhysicalTapDuration.
    func mouseButtonPhysicalTapDuration() -> Double? {
        senseTransport == nil ? nil : senseMouseButtonTimer.lastPressDuration
    }

    /// A quiet-hold decision needs physically held samples past the cutoff,
    /// not a Mac timer that merely ran before a delayed short release arrived.
    func mouseButtonPhysicalHoldDuration() -> Double? {
        guard senseTransport != nil,senseMouseButtonTimer.upAt == nil else{return nil}
        return senseMouseButtonTimer.currentPressDuration
    }

    func hudButtonPhysicalDuration() -> Double? {
        senseTransport == nil ? nil : senseHUDButtonTimer.currentPressDuration
    }

    /// Touch uses the same short-tap timing as the existing mouse recenter.
    /// Startup levels, repeated heartbeats, long holds and other held controls are not taps.
    func handleSenseTouchEvent(_ text:String, at arrival:Double) {
        let lifted = pointerInputPolicy.confirmedLift(at:arrival)
        let previousContact=pointerInputPolicy.touched
        guard pointerInputPolicy.observe(text,at:arrival) else{return}
        if previousContact != pointerInputPolicy.touched || pointerInputPolicy.resetTouchGesture {
            // A quick down/up may fall entirely between two NAV reports.
            // Consume a new baseline even if touch-to-move itself is disabled.
            if wandShortcutMode != nil {
                if pointerInputPolicy.pausesCircles(usingAxes:wandShortcutCircle.useAxisGestures) {
                    wandShortcutCircle.reset();navStream.suspend()
                }
            } else if hudSession && pointerInputPolicy.pausesHUD(held:hudButtonHeld,requireTouch:hasTouchGatedHUDAim) {
                navStream.suspend();moveStream.suspend();legacyHUDStream.suspend()
            }
        }
        let eligible=handwriting == nil && !senseRoleRouter.mouseClaimed && hasTouchRecenter && ready && !restoring && !actionPause.paused && !screenshot.ownsPointer &&
            !heldScroll.active && !pointerRouter.mouseButtonHeld && !hudSession
        if !eligible || pointerInputPolicy.resetTouchGesture {touchRecenter.cancel()}
        var center=false
        if let current=pointerInputPolicy.touched, let edge=pointerInputPolicy.touchEdgeTime {
            center=touchRecenter.edge(down:current,now:edge,eligible:eligible,touchOnly:hasBetterDoubleTap)
        }
        refreshSenseTouchFollowing()
        // A light touch is separate from a recenter or click. Require a real
        // down edge from a fresh, released pad, even when touch-to-move is off.
        if lifted, pointerInputPolicy.touched == true, pointerInputPolicy.touchEdgeTime != nil,
           ready, !restoring, !actionPause.paused, !screenshot.ownsPointer, handwriting == nil,
           !heldScroll.active, !pointerRouter.mouseButtonHeld, !senseRoleRouter.mouseClaimed {
            (WandPointerEffects.sink as? WandPointerTrail)?.padDown(at:arrival)
        }
        if center {
            recenterPointer()
            // Recentring is a discrete command; an unheld pad still cannot follow.
            if !pointerInputPolicy.allowsPointer(at:arrival) {
                dwell.follow(false);queue("setMouseFollow(false);")
            }
        }
    }

    func refreshSenseTouchFollowing() {
        guard pointerInputPolicy.requiresTouch else{return}
        // Pausing Mac actions must not hide Ethan's finger on the pad.
        let now=ProcessInfo.processInfo.systemUptime
        senseVirtual?.showTouch(pointerInputPolicy.isTouching(at:now))
        guard ready,!restoring,!actionPause.paused else{appliedSenseTouch=nil;return}
        let active=pointerInputPolicy.allowsPointer(at:now)
        guard appliedSenseTouch != active else{return}
        appliedSenseTouch=active
        if screenshot.isTracing || handwriting != nil {return}
        // A pad lift still stops the desktop pointer immediately. The
        // Current app shortcut owns its own stream through the final key up.
        if !active && !(hudSession && hudButtonHeld && pointerInputPolicy.steeringCurrentApp) {
            navStream.suspend();moveStream.suspend();legacyHUDStream.suspend()
        }
        invalidatePointerMotion(padContactChanged:true);performPointer(pointerRouter.interrupt())
        motionFilter.reset();rawLastArrival=0;rawLastSample=0
        if !screenshot.ownsPointer {dwell.follow(active);queue("setMouseFollow("+(active ? "true":"false")+");")}
        log("TOUCH_FOLLOW",active ? "ON":"OFF");status()
    }

    private func observeOP1(mask:Int?=nil,synthetic:Bool=false,report:String?=nil,at now:Double) {
        guard let op1Aim else{return}
        guard ready,!restoring,!actionPause.paused,!hudSession,!screenshot.ownsPointer,
              !buttonCheck.active,handwriting==nil,hasContextualMouseHold else{op1Aim.interrupt();return}
        // Do not call currentPointerOrigin here. It reconciles pointer state,
        // while the experiment only reads the position reported by macOS.
        if let mask {op1Aim.frame(mask:mask,synthetic:synthetic,at:now){CGEvent(source:nil)?.location}}
        if let report {op1Aim.report(report,at:now){CGEvent(source:nil)?.location}}
    }

    func senseLine(_ line: WandSenseLine, _ arrival: Double) {
        if case .update(let reply) = line { senseUpdateReply(reply); return }
        guard let virtual = senseVirtual, let info = senseInfo else { return }
        // A held or incorrectly wired key must never hide the raw inputs
        // needed to fix it. Block desktop routing, not diagnostics or battery.
        if case .event(let text)=line {
            // Firmware 32 preserves the logical mouse-down bit for previous
            // Receivers. Only the raw GPIO display needs its physical level.
            if text.hasPrefix("no "),senseRoleRouter.firmware>=32 {
                let parts=text.split(separator:" ")
                let layout=senseRoleRouter.layout
                if parts.count==3,let active=Int(parts[1]),let unused=Int(parts[2]),
                   (0...10).contains(active),(0...10).contains(unused),active != unused,
                   layout?.mouse=="D"+String(active),
                   layout?.checkInputs().contains(where:{$0.pin=="D"+String(unused)})==false {
                    normallyOpenMouse=layout?.mouse
                    restMouse="D"+String(unused)
                }
                return
            }
            if flexibleWiring && receiveWiring(text) {return}
            if text.hasPrefix("in ") {
                if let old=senseLatestInput?.text,old != text {senseLink?.selectedInput(at:arrival)}
                observeButtonCheck(text,at:arrival)
                if waitingForRelease,deskInputsAtRest,!learningWiring,
                   !flexibleWiring || (!wiringState.isEmpty && senseRoleRouter.layout != nil) {
                    waitingForRelease=false
                    status()
                }
                if waitingForRelease || learningWiring {log("SENSE_EVENT",text);return}
            }
        }
        // Only a fresh pair can take over a new HUD press. A parked menu
        // or an established recording still accepts the other button.
        var debugAllowed:Bool {
            debugControlFlags[.debugShortcut]==true && ready && !restoring &&
            !recording.isRecording && !actionPause.paused && !buttonCheck.active &&
            !waitingForRelease && !learningWiring && handwriting==nil && !writingButtons.draining &&
            !screenshot.ownsPointer && !scrollActive && !heldScroll.active && !pointerRouter.mouseButtonHeld
        }
        switch line {
        case .frame(let frame):
            refreshSenseTouchFollowing()
            // Value captures preserve this frame's state. Diagnostic dictionaries
            // are built only on the admitted observer worker, never on input.
            // Suggested by Gemini 4 Neon; implemented by GPT-6.1 Sol.
            senseDashboard.packet { [transport = senseTransport?.rawValue ?? "", session = senseSessionNumber,
                zero = motionFilter.orientation.senseZero, axes = deviceSettings.senseAxes,
                priorUp = motionFilter.orientation.displayUp,
                // Only the existing observer samples these decisions. A scroll
                // target is not proof that the foreground page actually moved.
                drag = heldScroll.dragging || heldScroll.hasNativeMouseDrag, scrollX = heldScroll.sustained.velocityX,
                scrollY = heldScroll.requestedVerticalRate, locked = heldScroll.sustained.directionLocked, braking = heldScroll.sustained.isBraking,
                brakeReady = heldScroll.sustained.canBrake,
                suppressed = heldScroll.sustained.summary.ignoredSideways,
                pointerPosts = movementCount, travel = pointerTravel,
                follow = dwell.following && pointerInputPolicy.allowsPointer(at:arrival), paused = actionPause.paused,
                recording = recording.isRecording, hud = hudSession || context.isActive,
                newTrail = (WandPointerEffects.sink as? WandPointerTrail)?.stories == true,
                visibleTrail = WandPointerEffects.sink != nil, mix = trailMix,
                selection = (WandPointerEffects.sink as? WandPointerTrail)?.showingSelection == true,
                pointerPath = motionFilter.path.rawValue, lateDropped = senseStaleReadings] in
                // Bind the illustration's correction to this frame, including
                // across reconnects. Raw diagnostic gyro readings stay raw.
                var packet=WandSenseDashboard.packet(frame, info: info)
                if frame.gyro != nil {
                    if let zero {packet["gyroZero"]=axes.boardZero(zero)}
                    // The observer is queued BEFORE this frame advances the
                    // tracker. Attach the reference to the start of the turn.
                    packet["poseAxes"]=axes.signature
                    packet["micros"]=Int(frame.micros)
                    if let v=priorUp {packet["priorUp"]=[v.x,v.y,v.z]}
                }
                let element: WandTrailElement = (scrollX != 0 || scrollY != 0) && mix.scroll > 0 ? .water :
                    .pointer(recording:recording && !(newTrail && hud && mix.hud > 0), hud:hud, mix:mix)
                return ["type": "packet", "transport": transport, "session": session,
                                   "packet": packet,
                                   "usage": ["pointerPosts":pointerPosts,"pointerTravel":travel,
                                             "selection":selection,"trailElement":visibleTrail ? element.rawValue : "off",
                                             "drag":drag,"scrollX":scrollX,"scrollY":scrollY,
                                             "verticalLock":locked,"braking":braking,"brakeReady":brakeReady,"ignoredSideways":suppressed,
                                             "follow":follow,"paused":paused,
                                             "recording":recording,"hud":hud,
                                             "pointerPath":pointerPath,"lateDropped":lateDropped]]
            }
            guard !waitingForRelease,!learningWiring else {
                // Deliberately ignored setup reports are not missing input.
                WandInputTiming.shared.interruptFrameTiming()
                return
            }
            guard let steps = senseSession.accept(frame, arrival: arrival) else { return }
            if senseSession.renewedMouseHold && heldScroll.restartPageAfterLostRelease(now:arrival) {
                log("SCROLL_RESTART", "fresh press while page held")
            }
            if frame.gyro != nil { experiment.received(readings: frame.count) }
            let time = senseClock.align(micros: frame.micros, arrival: arrival)
            let began=ProcessInfo.processInfo.systemUptime
            defer {
                WandInputTiming.shared.frame(sequence:frame.seq,micros:frame.micros,readings:frame.gyro == nil ? 0:frame.count,
                    age:arrival-time,elapsed:ProcessInfo.processInfo.systemUptime-began,
                    touch:pointerInputPolicy.allowsPointer(at:arrival),button:steps.last?.mask != 0)
            }
            let axes = deviceSettings.senseAxes
            let accel = frame.accel.map { WandSenseUnits.accel($0, info: info, axes: axes) }
            let gyro = frame.gyro.map { WandSenseUnits.gyro($0, info: info, axes: axes) }
            checkDeskCalibration(at:arrival,time:time,accel:accel,gyro:gyro,samples:frame.count,
                buttons:frame.wire != 0 || steps.count != 1)
            // Track one calibrated rotation per accepted report, including
            // touch-up regrips. Synthetic button edges add no time. — GPT-6.3 Astra
            let orientation=motionFilter.orientation
            if orientation.hasGyroRotation,let zero=orientation.senseZero,let accel,let gyro {
                let acceleration=SIMD3(Double(accel[0]),Double(accel[1]),Double(accel[2]))
                let counts=SIMD3(Double(gyro[0]),Double(gyro[1]),Double(gyro[2]))
                orientation.observeSense(micros:frame.micros,firstMicros:frame.firstMicros,acceleration:acceleration/WandSenseUnits.accelCountsPerG,
                    degreesPerSecond:(counts-zero)/WandSenseUnits.gyroCountsPerDps)
            }
            // Ethan: never buffer readings and replay them to catch up. This
            // applies to HUD/scroll/review as well as every cursor lane. Accept
            // each radio report once at its latest time; do not manufacture a
            // sequence of historical samples from the board's merged average.
            // Button edges still arrive independently so a release cannot stick.
            // Ethan requested natural per-report delivery, with no age-based
            // skipping or catch-up. Keep each accepted packet once in order.
            // A delayed valid sample is not a stream restart: nil gyro would
            // clear the virtual raw state and reset stillness on its next sample.
            let times = gyro == nil ? [time] : WandSenseReplay.times(last: time, frame: frame, after: senseLastReading,
                allowHistory: false)
            senseLastReading = time
            func motion(at reading: Double) -> [Int]? {
                // Even a normally fresh radio reading is obsolete if it was
                // sampled before a recenter or cancellation. Preserve its
                // physical button edges; do not move the new pointer origin.
                // On first pairing, do not let the old short gyro-only
                // calibration win before a quiet, untouched desk reading.
                if waitingForFirstCalibration() {return nil}
                if reading <= pointerMotionCutoff {return nil}
                return gyro
            }
            for rawStep in steps {
                if op1Aim != nil {observeOP1(mask:rawStep.mask,synthetic:rawStep.synthetic,at:arrival)}
                let wasDown=senseRoleRouter.circleDown
                let claimed=senseRoleRouter.mouseClaimed
                let spoke=senseRoleRouter.speechDown
                let allowReverse = !rawStep.synthetic && !actionPause.paused && !screenshot.ownsPointer &&
                    (handwriting == nil || (heldShortcuts && writingMayShoot && !writingButtons.drawing)) &&
                    !writingButtons.draining && !buttonCheck.active
                // The router checks this only on a fresh press. A change mid-click
                // must send the release to the same owner. — GPT-6.3 Astra
                let parked = hudSession && pointerInputPolicy.usesStayOpenControls && !hudButtonHeld &&
                    !actionPause.paused && !buttonCheck.active && !screenshot.ownsPointer &&
                    handwriting == nil && !writingButtons.draining && selectedReviewMode == nil
                let mapped = senseRoleRouter.frame(rawStep.mask,at:arrival,allowShortcut:allowReverse,parkedHUD:parked,heldShortcuts:heldShortcuts,shortcutVersion:shortcutVersion,
                    reviewing:selectedReviewMode != nil)
                if senseRoleRouter.holdingDebug {
                    let eligible=debugAllowed && !rawStep.synthetic && !hudSession &&
                        arrival-time<=WandSenseSession.liveGap && began-arrival<=WandSenseSession.liveGap
                    if senseRoleRouter.debugDue(at:arrival,interval:WandReviewExitGesture.holdSeconds,enabled:eligible) {
                        openDebugFromButtons(at:arrival)
                    }
                }
                if !claimed && senseRoleRouter.mouseClaimed {
                    // Do this before virtual.deliver can turn the old speech
                    // bit falling into an Agent Flow release.
                    if spoke {controls.cancelSpeechPress()}
                    invalidatePointerMotion()
                    if hudButtonHeld {
                        // Keep Home instant. If it briefly appeared, replace
                        // that page in place without using its highlighted item.
                        if senseRoleRouter.lastHUDWasApp {
                            handleHUDButton("1",currentApp:true,appShortcut:true)
                        }
                        else {closeHUD(reason:"screenshot shortcut")}
                    }
                }
                let consumed = writingMask(mapped, synthetic: rawStep.synthetic, at: arrival)
                let step=WandSenseSession.Step(mask:consumed ?? mapped,synthetic:rawStep.synthetic)
                if consumed == nil && !rawStep.synthetic && (wasDown || senseRoleRouter.circleDown) {
                    circleKey(wasDown:wasDown,down:senseRoleRouter.circleDown,other:step.mask,at:arrival)
                }
                let wasPressed=senseMouseButtonTimer.downAt != nil && senseMouseButtonTimer.upAt == nil
                let pressed=step.mask & WandSenseButtons.mouseButton != 0
                if pointerInputPolicy.jolts.enabled {
                    if step.synthetic || consumed != nil || !allowReverse || selectedReviewMode != nil ||
                        (hudSession && !pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD)) || buttonCheck.active ||
                        step.mask & ~WandSenseButtons.mouseButton != 0 {
                        if pointerInputPolicy.jolts.armed {pointerInputPolicy.jolts.reset()}
                    } else if wasPressed != pressed {
                        pointerInputPolicy.jolts.edge(pressing:pressed,at:arrival)
                    }
                }
                senseMouseButtonTimer.note(mask: step.mask, at: time, synthetic: step.synthetic)
                senseHUDButtonTimer.note(mask: step.mask, at: max(time,senseRoleRouter.eventTime ?? time), synthetic: step.synthetic)
                if step.synthetic { log("SENSE_SHORT_PRESS_RESTORED"); virtual.deliver(time: time, mask: step.mask, accel: nil, gyro: nil) }
                else {
                    for at in times.dropLast() { virtual.deliver(time: at, mask: step.mask, accel: accel, gyro: motion(at: at)) }
                    virtual.deliver(time: time, mask: step.mask, accel: accel, gyro: motion(at: time))
                }
            }
            // No light work before pointer delivery. During rest the last
            // sample fades without a synthetic zero or any additional frame.
            virtual.sampleTravel(pointerTravel,at:arrival)
        case .battery(let millivolts, let charging):
            senseUpdateBattery(millivolts: millivolts, charging: charging)
            // Single-cell LiPo estimate only; capacity and runtime are not measured.
            let reading=WandSenseBattery(millivolts,charging:charging)
            virtual.battery(volts:reading?.volts,percent:reading?.percent)
            if let percent=reading?.percent, let transport = senseTransport {
                batteryHistory.sample(millivolts: millivolts, percent: percent, charging: charging,
                    transport: transport.rawValue, mode: deskSleep.sleeping ? .deskSleep : restDetection.parked ? .resting : .active,
                    awakeUntil: updateWork.expiresAt)
            }
        case .event(let text):
            if op1Aim != nil {observeOP1(report:text,at:arrival)}
            var wasCircle=senseRoleRouter.circleDown
            let writingPair = writingChord(text,at:arrival)
            let allowShortcut = writingPair ||
                (!actionPause.paused && !screenshot.ownsPointer && handwriting == nil && !writingButtons.draining)
            let pending=senseRoleRouter.pendingSpeech
            let wasDebug=senseRoleRouter.holdingDebug
            let mayOpenDebug=debugAllowed && (!hudSession || (hudButtonHeld && navigationOpenedHUD && !hudButtonQualified))
            let fromParkedMouse=senseRoleRouter.mouseSteersHUD
            for key in senseRoleRouter.keySteps(text,at:arrival,allowShortcut:allowShortcut,
                    allowReverse:!writingPair,writingPair:writingPair,
                    writingSpeechFirst:heldShortcuts && writingMayShoot && !writingButtons.drawing && !writingPair,
                    heldMouse:heldShortcuts && !buttonCheck.active,
                    shortcutVersion:shortcutVersion,
                    committed:buttons != 0 || heldScroll.dragging || nativeScroll.active ||
                        heldScroll.wheelTicks > 0 || scrollActive, reviewing:selectedReviewMode != nil,
                    debugShortcut:mayOpenDebug) {
                if !wasDebug && senseRoleRouter.holdingDebug {
                    // Neutralise the first key before its virtual release.
                    // In review it may have armed, but never committed, a hold.
                    if hudButtonReviewExit {
                        reviewExitTimer?.invalidate();reviewExitTimer=nil
                        reviewExitGesture.reset();hudButtonReviewExit=false
                    } else if hudButtonHeld {closeHUD(reason:"Debug shortcut")}
                }
                if key.cancelMouse {
                    // End the mouse hold before either upper-key action sees
                    // the pointer. The receiver treats this edge as a cancel.
                    invalidatePointerMotion()
                    senseMouseButtonTimer.reset()
                    // The virtual device already has the HUD key down. Keep
                    // it down across a switch to Current app. Sending a
                    // spurious release here would select the previous item.
                    if fromParkedMouse {
                        if key.app {openWandHUD(now:arrival,currentApp:true,appShortcut:true)}
                        else {closeHUD(reason:"screenshot shortcut")}
                    } else {virtual.deliver(time:arrival,mask:0,accel:nil,gyro:nil)}
                }
                virtual.showCorner(key.light)
                let consumed=writingMask(key.mask, synthetic:false, at:arrival, top:key.circle)
                let mapped=consumed ?? key.mask
                if consumed == nil && (wasCircle || key.circle) {
                    circleKey(wasDown:wasCircle,down:key.circle,other:mapped,at:arrival)
                }
                wasCircle=key.circle
                senseHUDButtonTimer.note(mask:mapped,at:arrival)
                virtual.deliver(time:arrival,mask:mapped,accel:nil,gyro:nil)
            }
            if let token=senseRoleRouter.pendingSpeech, token != pending {
                // Only an Agent Flow press can start an irreversible action
                // before the second key arrives. No wait for HUD, mouse or touch.
                _ = WandRunLoop.commonTimer(interval:WandSenseRoleRouter.shortcutOverlap,repeats:false) { [weak self] _ in
                    guard let self, !self.actionPause.paused, let device=self.senseVirtual,
                          var mask=self.senseRoleRouter.commitSpeech(token) else {return}
                    // The pen can already be down by now. This skips
                    // writingMask, so never let its press out as a click.
                    if self.handwriting != nil || self.writingButtons.draining {mask &= WandSenseButtons.speechButton}
                    device.deliver(time:ProcessInfo.processInfo.systemUptime,mask:mask,accel:nil,gyro:nil)
                }
            }
            for step in senseRoleRouter.observe(text,at:arrival) {
                // Uncalibrated boards report the speech key separately. A
                // report can also contain the still-held pen. — GPT-6.3 Astra
                let writing = handwriting != nil || writingButtons.draining
                let mask = writing ? (writingMask(step, synthetic:false, at:arrival) ?? step) : step
                if !writing && senseRoleRouter.circleDown {circleKey(wasDown:true,down:true,other:mask,at:arrival)}
                senseHUDButtonTimer.note(mask:mask,at:arrival)
                virtual.deliver(time:arrival,mask:mask,accel:nil,gyro:nil)
            }
            for step in senseRoleRouter.appHUDSteps(text,at:arrival) {
                let mapped=(handwriting != nil || writingButtons.draining) ? step & ~WandSenseButtons.hudButton : step
                senseHUDButtonTimer.note(mask:mapped,at:arrival)
                virtual.deliver(time:arrival,mask:mapped,accel:nil,gyro:nil)
            }
            handleSenseTouchEvent(text,at:arrival)
            experiment.reply(text)
            log("SENSE_EVENT", text)
        case .info, .update: break
        }
    }

    /// Both physical speech keys use Agent Flow's established down/up action,
    /// including its normal tap/hold/double-click behavior and debug-pause gate.
    func sendSpeechButton(down:Bool) {
        guard !restoring else { return }
        guard AXIsProcessTrusted() else {
            if down { reportBlockedAction(.accessibility, speech:true) }
            return
        }
        guard actionPause.admit(.speechButton,down:down) else {
            if down && actionPause.paused { reportBlockedAction(.paused, speech:true) }
            log("SPEECH_BUTTON",down ? "1":"0","PAUSED");return
        }
        let sent = controls.speech(down:down)
        log("SPEECH_BUTTON",down ? "1":"0",sent ? "SENT":"UNAVAILABLE")
        if !sent && down { reportBlockedAction(.speechUnavailable, speech:true) }
    }

    func reportBlockedAction(_ reason:WandActionBlock, speech:Bool) {
        guard !speech || debugControlFlags[.speechUnavailable] == true else {return}
        let now = ProcessInfo.processInfo.systemUptime
        guard actionNotices.admit(reason, now:now) else {return}
        actionFeedback.showBlockedAction(reason.message, speech:speech, at:now)
    }
}

/// Read-only dashboard feed from the one hardware owner. The dashboard binds
/// this same-user datagram socket; the receiver only sends, never listens, and
/// drops a datagram rather than wait. Pointer input never depends on it.
final class WandSenseDashboardTap {
    private let path: String
    private var fd: Int32 = -1, checkedAt = -10.0, available = false
    private let delivery=DispatchQueue(label:"com.ethansk.wand.observer",qos:.utility)
    private let packetSlots=DispatchSemaphore(value:8)
    init(path: String) { self.path = path }
    deinit { if fd >= 0 { close(fd) } }

    /// Construct an immutable frame snapshot only after admission and socket
    /// availability. Capture values, not live receiver state. — GPT-6.1 Sol
    func packet(_ makeValue: @escaping () -> [String: Any]) {
        guard packetSlots.wait(timeout:.now()) == .success else{return}
        delivery.async { [self] in
            defer{packetSlots.signal()}
            guard ready() else{return}
            send(makeValue())
        }
    }
    func status(_ value: [String: Any]) { delivery.async { [self] in checkedAt = -10;send(value) } }

    private func ready() -> Bool {
        let now = ProcessInfo.processInfo.systemUptime
        if now - checkedAt >= 1 {
            checkedAt = now
            var info = stat()
            available = lstat(path, &info) == 0 && info.st_uid == geteuid() &&
                info.st_mode & S_IFMT == S_IFSOCK && info.st_mode & 0o077 == 0
            if available && fd < 0 {
                fd = socket(AF_UNIX, SOCK_DGRAM, 0)
                if fd >= 0 { _ = fcntl(fd, F_SETFL, O_NONBLOCK) }
            }
        }
        return available && fd >= 0
    }

    private func send(_ value: [String: Any]) {
        guard ready(), let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]), data.count <= 2048 else { return }
        var address = sockaddr_un(); address.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8) + [0]
        guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { return }
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        _ = data.withUnsafeBytes { payload in
            withUnsafePointer(to: &address) { pointer in
                pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    sendto(fd, payload.baseAddress, data.count, 0, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
                }
            }
        }
    }
}


/// Publish a short rolling diagnostic separately from raw recording. A slow
/// disk skips a snapshot, never backs up delivery or queues another writer.
private final class WandTimingFile {
    private let slot=DispatchSemaphore(value:1)
    func replace(_ history:[WandInputTiming.Window]) {
        guard slot.wait(timeout:.now()) == .success else{return}
        let written=Date().timeIntervalSince1970,uptime=ProcessInfo.processInfo.systemUptime
        DispatchQueue.global(qos:.utility).async { [self] in
            defer {slot.signal()}
            struct Snapshot:Encodable {
                let written,uptime:Double
                let windows:[WandInputTiming.Window]
                let trail:[WandTrailTiming.Sample]
                let scroll:[WandScrollTiming.Sample]
            }
            do {
                let data=try JSONEncoder().encode(Snapshot(written:written,uptime:uptime,windows:history,
                    trail:WandTrailTiming.shared.recent(at:uptime),scroll:WandScrollTiming.shared.recent(at:uptime)))
                try data.write(to:support.appendingPathComponent("input-timing.json"),options:.atomic)
            } catch {log("INPUT_TIMING_WRITE_FAILED")}
        }
    }
}

extension WandReceiver {
    // Only the touch layout has positive evidence that the pad is clear.
    var usesDeskCalibration:Bool {
        pointerInputPolicy.requiresTouch && senseRoleRouter.hasReplacementKeys &&
        debugControlFlags[.automaticCalibration] == true
    }

    // Ethan's "touchpad not moving the mouse": the switch can be working
    // while a new board has no gyro zero. Report the actual motion gate.
    func waitingForFirstCalibration() -> Bool {
        usesDeskCalibration && motionFilter.orientation.senseZero == nil
    }

    var motionNotice:String? {
        if flexibleWiring && senseRoleRouter.layout==nil && !buttonCheck.active {
            return "Choose Set up buttons to match the wires on this Wand."
        }
        guard isSense,ready,!restoring,waitingForFirstCalibration() else{return nil}
        if buttonCheck.active {
            return learningWiring || buttonCheck.setup != nil
                ? "Motion needs calibration. Finish button setup first."
                : "Motion needs calibration. Finish the button check first."
        }
        if recording.isRecording {return "Motion needs calibration. Calibration starts after recording."}
        return "Motion needs calibration. Leave the wand untouched on a desk for about 4 seconds."
    }

    func cancelDeskCalibration(whileParked:Bool=false) {
        let running=deskCalibration.sampling
        deskCalibration.interrupt(parked:whileParked)
        if running {releaseCalibrationSensor()}
    }

    func releaseCalibrationSensor() {
        deskCalibrationTimer?.invalidate();deskCalibrationTimer=nil
        // Debug pause independently owns high-rate telemetry.
        senseVirtual?.holdSensor(actionPause.paused)
        status()
    }

    // Rechecking the idle offset is one action, not a saved setting. Reuse
    // the live eligibility test for Settings, the button and every sample.
    func deskCheckUnavailable(at now:Double)->String? {
        guard isSense,ready,!restoring,senseVirtual != nil else{return "Connect the Wand to calibrate."}
        guard pointerInputPolicy.requiresTouch,senseRoleRouter.hasReplacementKeys else{return "This Wand needs a touchpad for desk calibration."}
        guard usesDeskCalibration else{return "Turn on automatic calibration first."}
        guard !recording.isRecording else{return "Wait for recording to finish."}
        guard !senseUpdate.flow.busy,!senseUpdate.preparation.busy else{return "Wait for the firmware update to finish."}
        guard !buttonCheck.active else{return "Finish the button check first."}
        guard !deskSleep.deepSleeping else{return "Wake the Wand first."}
        guard !hudButtonHeld,!scrollActive,!heldScroll.active,!pointerRouter.mouseButtonHeld,
              !screenshot.ownsPointer,selectedReviewMode==nil,!senseRoleRouter.hasHeldControls,
              !senseRoleRouter.circleDown else{return "Finish the current action first."}
        guard deskInputsAtRest,pointerInputPolicy.touched==false,let stamp=pointerInputPolicy.touchedAt,
              (0...WandPointerInputPolicy.touchLifetime).contains(now-stamp)
        else{return "Release the buttons and leave the touchpad clear."}
        // The first zero is required before motion can steer a menu. A recheck
        // keeps all of the stricter parked, unpaused and idle HUD conditions.
        if motionFilter.orientation.senseZero != nil {
            guard !actionPause.paused else{return "Resume Wand actions first."}
            guard !hudSession else{return "Close the Wand HUD first."}
            guard restDetection.parked else{return "Leave the Wand still on a desk."}
        }
        return nil
    }

    func recalibrateDesk(at now:Double) {
        guard !deskCalibration.sampling,deskCheckUnavailable(at:now)==nil else{return}
        // Rearm one bounded check. Starting it holds the gyro awake. Only
        // subsequent accepted hardware reports supply readings to the windows.
        deskCalibration.cancel()
        checkDeskCalibration(at:now,time:now,accel:nil,gyro:nil,samples:0,buttons:false)
    }

    func checkDeskCalibration(at now:Double,time:Double,accel:[Int]?,gyro:[Int]?,samples:Int,buttons:Bool) {
        guard usesDeskCalibration, let virtual=senseVirtual else{return}
        let current=motionFilter.orientation.senseZero
        guard !buttons,deskCheckUnavailable(at:now)==nil else {
            if deskCalibration.sampling || deskCalibration.phase != "waiting" {
                cancelDeskCalibration(whileParked:restDetection.parked && current != nil)
            }
            return
        }
        let counts=WandSenseUnits.gyroCountsPerDps
        let running=deskCalibration.sampling
        let value=deskCalibration.observe(now:now,time:time,eligible:true,parked:restDetection.parked,
            gravity:accel.map{SIMD3(Double($0[0]),Double($0[1]),Double($0[2]))/WandSenseUnits.accelCountsPerG},
            rate:gyro.map{SIMD3(Double($0[0]),Double($0[1]),Double($0[2]))/counts},samples:samples,
            previous:current.map{$0/counts})
        if !running && deskCalibration.sampling {
            virtual.holdSensor(true)
            deskCalibrationTimer=WandRunLoop.commonTimer(interval:6,repeats:false) { [weak self,weak virtual] _ in
                guard let self,let virtual,self.senseVirtual===virtual,self.deskCalibration.sampling else{return}
                self.deskCalibration.timeout(at:ProcessInfo.processInfo.systemUptime)
                self.releaseCalibrationSensor()
            }
            status()
        } else if running && !deskCalibration.sampling {
            defer {releaseCalibrationSensor()}
            guard let value else{log("DESK_CALIBRATION",deskCalibration.phase);return}
            let raw=value*counts
            let zero=WandCalibration(x:raw.x,y:raw.y,z:raw.z)
            guard let json=zero.json else{return}
            // The existing bridge resets fractions, emits a fresh @ZERO for
            // the pointer and reports WAND_CALIBRATED to the per-board store.
            // No synthetic movement or new transport.
            log("DESK_CALIBRATION","stable")
            deskCalibration.expect(raw)
            virtual.send("global.restoreWandCalibration("+json+");")
        }
    }
}

extension WandReceiver {
    func stopWriting() {
        guard let current = handwriting else { return }
        handwriting = nil
        current.end()
        writingButtons.cancel()
        // A submission can finish while Ethan is drawing a screenshot. The
        // screenshot keeps the sensor and gives it back when it ends. Pause and
        // disconnect end it themselves, straight after this. — Claude Opus 5.6
        if screenshot.ownsPointer { status(); return }
        invalidatePointerMotion()
        motionFilter.reset(); rawLastArrival = 0; rawLastSample = 0
        if ready && !restoring { queue("global.wandShot=0;sleepGyro();") }
        restoreCircleFollow()
        status()
    }

    /// Recognise two buttons that are already down. A lone speech down is
    /// sent now, never held for a possible second key in Draw to Text.
    func writingChord(_ text: String, at now: Double) -> Bool {
        guard writingMayShoot, writingButtons.canPair(at: now, overlap: WandSenseRoleRouter.shortcutOverlap) else { return false }
        var trial = senseRoleRouter
        let steps = trial.keySteps(text, at: now, allowShortcut: true, writingPair: true)
        return trial.mouseClaimed && steps.contains { $0.circle }
    }

    /// On the normal touch layout the top key is a screenshot and the bottom
    /// key opens the HUD. Do not intercept a swapped lower key's speech press.
    var writingSupported: Bool {
        if #available(macOS 27, *) {
            return senseRoleRouter.hasReplacementKeys && pointerInputPolicy.requiresTouch && !senseRoleRouter.hasSwappedControls
        }
        return false
    }

    /// Ethan: "while I'm in draw to text, I should still be able to do
    /// screenshots". Off, a screenshot closes the paper as it did before.
    var heldShortcuts: Bool {debugControlFlags[.heldShortcuts] == true}
    var hasWritingScreenshots: Bool { debugControlFlags[.writingScreenshots] == true }

    var writingMayShoot: Bool {
        hasWritingScreenshots && debugControlFlags[.circleScreenshot] == true && handwriting != nil &&
            !actionPause.paused && !screenshotActive && !screenshot.ownsPointer &&
            selectedReviewMode == nil && writingButtons.allowsScreenshot
    }

    /// Put the pencil away without closing the paper.
    func liftPen(at time: Double, discardStroke: Bool = false) {
        writingButtons.lift()
        handwriting?.send(discardStroke ? .discardStroke : .lift, at: time)
    }

    // Ethan’s Draw to Text widget borrows just the HUD key, so it also
    // works on the two-key grip. The chord keeps its original controls.
    func writeFromHUD() {
        // The sender can confirm delivery, but only this receiver knows
        // whether the pencil took over. Never log the drawing or destination.
        guard writingSupported else { log("DRAW_DECLINED","layout"); return }
        guard hudSession, acceptHUDContext, !hudButtonHeld else { log("DRAW_DECLINED","HUD"); return }
        guard writingAvailable, handwriting == nil, !writingButtons.draining,
              !senseRoleRouter.hasHeldControls, !screenshot.ownsPointer else { log("DRAW_DECLINED","busy"); return }
        writingButtons.beginFromHUD()
        beginWriting(at: ProcessInfo.processInfo.systemUptime, fromHUD: true)
    }

    private var writingAvailable: Bool {
        // Dictation lights the Wand red. It doesn't own the pen. Ethan
        // can draw while speaking, even if recording starts mid-stroke.
        // Only an explicit Send to the same editable field inserts text.
        ready && !restoring && !actionPause.paused &&
            !screenshotActive && (!screenshot.ownsPointer || screenshot.isTracing) &&
            !scrollActive && !heldScroll.active && !pointerRouter.mouseButtonHeld && buttons == 0 &&
            selectedReviewMode == nil
    }

    private func beginWriting(at time: Double, fromHUD: Bool) {
        if screenshot.isTracing { endScreenshot(reason: "writing", contextActive: false) }
        if hudSession || hudButtonHeld { closeHUD(reason: "writing", notifyNative: !fromHUD) }
        hudButtonLastRelease = -100
        hudButtonTap?.invalidate(); hudButtonTap = nil; hudButtonClosedTap = false
        let session = WandWritingSession(fromHUD: fromHUD) { [weak self] finished in
            WandInputLane.shared.async { [weak self] in
                if self?.handwriting === finished { self?.stopWriting() }
            }
        }
        session.history = writingHistory
        handwriting = session
        touchRecenter.cancel()
        takeScreenshotPointer(follow: "moveLatched")
        dwell.follow(false); dwellTimer?.invalidate(); dwellTimer = nil
        session.send(.open, at: time)
        session.showExitHint(debugControlFlags[.writingDoubleClickExit] == true)
        log("DRAW_STARTED",fromHUD ? "HUD" : "keys")
        status()
    }

    func writingMask(_ mapped: Int, synthetic: Bool, at time: Double, top: Bool? = nil) -> Int? {
        guard writingSupported else {
            stopWriting(); return nil
        }
        let bottom = WandSenseButtons.hudButton
        // macOS's own screenshot selector needs the real mouse button. The pen
        // let go when it opened, so pass the switch on until it closes. The
        // menu stays out of the way.
        if handwriting != nil && hasWritingScreenshots && !writingButtons.draining &&
            (screenshotActive || (screenshot.ownsPointer && !screenshot.isTracing)) { return mapped & ~bottom }
        // Ethan's mouse switch becomes the pen inside Draw to Text. Take it
        // before the native click/scroll router, including the final release.
        // A mouse press alone outside writing must never arm a new chord.
        let mouse = WandSenseButtons.mouseButton
        let owned = bottom | (handwriting != nil || writingButtons.draining ? mouse : 0)
        // Ethan's speech button stays independent in Draw to Text. Allow
        // its physical edges during a session, but never consume them or
        // let them start the handwriting shortcut. — GPT-6.3 Astra
        let allowed = handwriting == nil ? owned : owned | WandSenseButtons.speechButton
        let available = writingAvailable && (!hudSession || hudButtonHeld) && mapped & ~allowed == 0
        // Letting go after a screenshot can look like another control in use
        // for a moment. Don't close the paper over that. Pausing, losing the
        // Wand or quitting still closes it at once.
        let settling = writingButtons.lifted && writingButtons.draining && ready && !restoring && !actionPause.paused
        if !available && handwriting != nil && !settling { stopWriting() }
        let key = top ?? senseRoleRouter.circleDown
        // A reconstructed short press never starts or ends a screenshot.
        if !synthetic {
            if screenshot.isTracing && (handwriting != nil || writingButtons.draining) {
                circleKey(wasDown: true, down: key, other: mapped, at: time)
            } else if mapped == 0, writingMayShoot,
                      writingButtons.startsScreenshot(top: key, chord: senseRoleRouter.mouseClaimed) {
                liftPen(at: time, discardStroke: senseRoleRouter.mouseClaimed && writingButtons.drawing)
                startTrace(at: handwriting?.penPoint ?? currentPointerOrigin(), now: time)
            }
        }
        // Keep the normal tap window. A held speech button remains independent.
        let exit: Bool
        if handwriting != nil, debugControlFlags[.writingDoubleClickExit] == true,
           !synthetic, !key, mapped & mouse == 0, !writingButtons.lifted,
           !writingButtons.draining, !screenshot.ownsPointer, !senseRoleRouter.mouseClaimed {
            exit = writingButtons.exitOnDoubleClick(down: mapped & bottom != 0, at: time,
                tapLimit: hudHoldSeconds + 0.08, interval: hudDoubleClickInterval)
        } else {
            writingButtons.cancelExit()
            exit = false
        }
        let action = writingButtons.route(top: key, bottom: mapped & bottom != 0,
            synthetic: synthetic, eligible: available, open: handwriting != nil, mouse: mapped & mouse != 0, now: time)
        // Consume both releases before returning the buttons to the desktop.
        // Invalidate the session synchronously, including any queued read.
        if exit { stopWriting(); return mapped & ~owned }
        switch action {
        case .pass: return nil
        case .open: beginWriting(at: time, fromHUD: false)
        case .consume: break
        default: handwriting?.send(action, at: time)
        }
        return mapped & ~owned
    }
}
