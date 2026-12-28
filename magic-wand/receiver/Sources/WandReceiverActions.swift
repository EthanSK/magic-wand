import Foundation
import CryptoKit
import Darwin
import UserNotifications

/// Ethan's debug pause (WandActionPause), owned by this receiver: the dashboard
/// asks through a private request file and displays status.json, never its own guess.
extension WandReceiver {
    var actionRequestPath: String { support.appendingPathComponent(WandActionPauseRequest.fileName).path }
    var lightDemoRequestPath: String { support.appendingPathComponent("light-demo.request").path }

    /// Watch the private support directory for the dashboard's request file.
    /// Discard old requests; restore the saved pause before any device callback runs.
    func startActionRequests() {
        if WandActionPause.saved() { setActionsPaused(true) }
        unlink(actionRequestPath)
        unlink(lightDemoRequestPath) // Never replay an old physical demo at launch.
        // Update permissions are scoped to this receiver run, including failure acknowledgement.
        unlink(firmwareUpdateRequestPath)
        // Like update consent, USB reset permission belongs to this run.
        // Found by GPT-6.1 Sol after Gemini requested the startup check.
        unlink(support.appendingPathComponent(WandSenseBootloaderEntryRequest.fileName).path)
        unlink(support.appendingPathComponent(WandSenseUpdateReconcileRequest.fileName).path)
        unlink(settingsRequestPath) // A settings change left while stopped is stale (WandReceiverSettings.swift).
        let fd = open(support.path, O_EVTONLY)
        guard fd >= 0 else { log("ACTIONS_REQUESTS_UNAVAILABLE"); return }
        let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write], queue: WandInputLane.shared.bluetoothCallbacks)
        source.setEventHandler { [weak self] in WandInputLane.shared.sync { self?.readActionRequest(); self?.readGuideRequest(); self?.readFirmwareUpdateRequest(); self?.readLightDemoRequest(); self?.readSettingsRequest(); self?.refreshUpdateWork() } }
        source.setCancelHandler { close(fd) }
        source.resume(); actionRequestSource = source
    }

    func readActionRequest() {
        guard let request = WandActionPauseRequest.take(at: actionRequestPath) else { return }
        if let choice=request.wandChoice {
            if chooseWand(choice) {actionPause.acknowledge(request.id);status()}
            return
        }
        if request.testNotification {
            // The dedicated button is the only path that can ask for
            // permission. Never touch the physical controls or saved pause.
            actionPause.acknowledge(request.id)
            testNotificationRequest=request.id;testNotificationResult="pending";status()
            // A permission sheet or a delayed OS receipt must not strand the
            // button. Late callbacks may update only their own request.
            DispatchQueue.main.asyncAfter(deadline:.now()+8) { [weak self] in
                WandInputLane.shared.async {
                    guard let self,self.testNotificationRequest==request.id,self.testNotificationResult=="pending" else{return}
                    self.testNotificationResult="failed";self.status()
                }
            }
            DispatchQueue.main.async { [weak self] in
                WandBannerTest.shared.send { [weak self] result in
                    WandInputLane.shared.async {
                        guard let self,self.testNotificationRequest==request.id else{return}
                        self.testNotificationResult=result;self.status()
                    }
                }
            }
            return
        }
        if let mode=request.setupButtons {
            if mode=="save",flexibleWiring {saveWiring(request.id);return}
            if mode=="save" {saveButtonSetup(request:request.id)}
            else {startButtonCheck(setup:mode)}
            actionPause.acknowledge(request.id);status();return
        }
        if let checking=request.checking {
            if !checking,buttonCheck.active {buttonCheck.finish("cancelled");restoreAfterButtonCheck(request:request.id);return}
            if checking {startButtonCheck()}
            actionPause.acknowledge(request.id);status();return
        }
        guard !buttonCheck.active || buttonCheck.learning==nil else{return}
        setActionsPaused(request.paused, request: request.id)
    }

    // Check tests the saved assignment without writing it. Setup learns only
    // from the connected Wand and saves only after a separate confirmation.
    // The dashboard can never post a pin, board ID or file path. — GPT-6.3 Astra
    private func saveButtonSetup(request:String) {
        guard buttonCheck.active,let plan=buttonCheck.setup else{return}
        let now=ProcessInfo.processInfo.systemUptime
        guard !buttonCheck.tick(now:now) else{restoreAfterButtonCheck(request:request);return}
        guard plan.canSave,ready,isSense,!restoring,actionPause.paused,!recording.isRecording,
              senseInfo?.id==plan.board,senseInfo?.update.firmwareNumber==plan.firmware,
              let input=senseLatestInput,now-input.time<=3,
              WandButtonCheck.allAtRest(input.text,inputs:WandSenseControlRoles.checkInputs(firmware:plan.firmware)),
              let layout=WandSenseKeyLayout(firmware:plan.firmware,positions:plan.positions,includeTop:plan.includeTop)
              else{return}
        do {
            try layout.save(in:support,board:plan.board)
            var next=WandSenseRoleRouter(firmware:plan.firmware,swapped:senseRoleRouter.hasSwappedControls,layout:layout)
            // Adopt the released counters, never replay presses from setup.
            _=next.keySteps(input.text,at:input.time,allowShortcut:false)
            senseRoleRouter=next
            senseMouseButtonTimer.reset();senseHUDButtonTimer.reset()
            senseVirtual?.showCorner("")
            buttonCheck.finish("saved")
        } catch {buttonCheck.finish("saveFailed")}
        restoreAfterButtonCheck(request:request)
    }
    func startButtonCheck(setup:String?=nil) {
        guard ready,isSense,!buttonCheck.active,let firmware=senseInfo?.update.firmwareNumber,
              firmware>=WandSenseControlRoles.minimumFirmware else{return}
        let now=ProcessInfo.processInfo.systemUptime
        let physical=WandSenseControlRoles.checkInputs(firmware:firmware)
        if flexibleWiring {
            if let setup {
                guard !restoring,!recording.isRecording,!hudSession,!screenshot.ownsPointer,
                      handwriting==nil,!selectionLocked,!deskCalibration.sampling else{return}
                let upper = setup=="five" ? ["Top left","Top right"] : setup=="left" ? ["Top left"] : setup=="right" ? ["Top right"] : []
                buttonCheck.startLearning(WandPinLearning(upper:upper),paused:actionPause.paused,now:now)
                waitingForRelease=true;deskInputsAtRest=false;senseLatestInput=nil
                wiringState=""
                senseLink?.send("WL")
            } else {
                guard let layout=senseRoleRouter.layout else{return}
                buttonCheck.start(inputs:layout.checkInputs().map{.init(pin:$0.pin,label:$0.label,rest:$0.rest)},paused:actionPause.paused,now:now)
            }
        } else {
        guard setup != "left",setup != "right" else{return}
        let selected=setup==nil ? senseRoleRouter.layout?.checkInputs() ?? physical : physical
        let inputs=selected.map {WandButtonCheck.Input(pin:$0.pin,label:$0.label,rest:$0.rest)}
        if let setup {
            guard firmware>=WandSenseControlRoles.directFirmware,let board=senseInfo?.id,
                  board.count==16,board.allSatisfy({$0.isHexDigit}),!restoring,!recording.isRecording,
                  !hudSession,!screenshot.ownsPointer,handwriting==nil,!deskCalibration.sampling else{return}
            let plan=WandButtonSetup(board:board,firmware:firmware,inputs:inputs,mouse:WandSenseControlRoles.directMouse,
                                     touch:WandSenseControlRoles.directTouch,includeTop:setup=="five")
            buttonCheck.startSetup(plan,paused:actionPause.paused,now:now)
        } else {buttonCheck.start(inputs:inputs,paused:actionPause.paused,now:now)}
        }
        if let previous=senseLatestInput,now-previous.time<=3 {_=buttonCheck.observe(previous.text,now:now)}
        // The test pause is deliberately not persisted: a receiver restart
        // restores the user's normal saved pause, never a stranded test mode.
        setActionsPaused(true,persist:false)
        buttonCheckTimer=WandRunLoop.commonTimer(interval:1,repeats:true){[weak self] _ in
            guard let self else{return}
            if self.buttonCheck.tick(now:ProcessInfo.processInfo.systemUptime) {self.restoreAfterButtonCheck()}
        }
        log("BUTTON_CHECK","started");status()
    }
    func physicalSwitchActivity(_ event:String,firmware:Int) -> Bool {
        let high = firmware >= WandSenseControlRoles.directFirmware && WandSenseControlRoles.mouseRest == 0
            ? WandSenseControlRoles.directMouse : nil
        let mouse=flexibleWiring ? senseRoleRouter.layout?.mouse : high
        let pins = activeInputs(firmware).filter{$0.rest==1 || $0.pin==mouse}.map(\.pin)
        return WandButtonCheck.wakeActivity(event,previous:senseLatestInput?.text,switches:pins,activeHigh:mouse)
    }
    func observeButtonCheck(_ event:String,at now:Double) {
        guard event.hasPrefix("in ") else{return}
        // Ethan: ANY physical button wakes, including a key with no command.
        // Ethan's two-wire direct OP1 rests low. Never count the touch pad as a wake key.
        // Observe them before role routing, regardless of the debug action pause.
        if let firmware=senseInfo?.update.firmwareNumber,firmware>=WandSenseControlRoles.minimumFirmware,
           !learningWiring,physicalSwitchActivity(event, firmware:firmware) {
            let wasAsleep=deskSleep.sleeping
            deskSleep.reset()
            if wasAsleep || standbyResume != nil {
                queue("if(!global.wandPowerManual&&!global.wandPowerStandby){if(global.wandPowerWarnCancel)global.wandPowerWarnCancel();global.setWandDeskSleeping(false);}")
                if wasAsleep {log("DESK_WAKE","button")}
            }
        }
        if let firmware=senseInfo?.update.firmwareNumber,firmware>=WandSenseControlRoles.minimumFirmware {
            deskInputsAtRest = !learningWiring && WandButtonCheck.allAtRest(event,inputs:activeInputs(firmware))
            if !deskInputsAtRest {cancelDeskCalibration(whileParked:restDetection.parked)}
        }
        senseLatestInput=(event,now)
        guard buttonCheck.active,buttonCheck.observe(event,now:now) else{return}
        if let command=buttonCheck.learning?.touchCommand {senseLink?.send(command)}
        if !buttonCheck.active {restoreAfterButtonCheck()}else{status()}
    }
    func finishButtonCheck(_ reason:String) {
        guard buttonCheck.active else{return}
        buttonCheck.finish(reason);restoreAfterButtonCheck()
    }
    func restoreAfterButtonCheck(request:String? = nil) {
        if buttonCheck.learning != nil {
            wiringSaveID=nil
            if buttonCheck.phase != "saved" && buttonCheck.phase != "disconnected" {
                wiringState=""; waitingForRelease=true
                senseLink?.send("WR")
            }
        }
        buttonCheckTimer?.invalidate();buttonCheckTimer=nil
        setActionsPaused(buttonCheck.previouslyPaused,request:request,persist:false)
        log("BUTTON_CHECK",buttonCheck.phase);status()
    }

    /// Ethan’s dead-man switch: renew for one hour on wand changes/discussion.
    /// The remaining hour survives installation and the end of a reply.
    /// Refreshes only run on directory changes or the existing heartbeat, never
    /// on sensor delivery. An expired lease gives a fresh ordinary rest period.
    func refreshUpdateWork() {
        let wall=Date().timeIntervalSince1970
        guard updateWork.refresh(from:support.appendingPathComponent(WandUpdateWork.fileName),now:wall) else{return}
        let active=updateWork.active(at:wall)
        let now=ProcessInfo.processInfo.systemUptime
        deskSleep.keepAwakeForUpdate(until:active ? now+updateWork.expiresAt-wall : nil,now:now)
        if active && ready {
            // Cancel an automatic warning already in progress, never a user's
            // three-button shutdown. A radio already off still needs a button.
            standbyResume=nil
            queue("if(!global.wandPowerManual&&typeof global.wandPowerWarnCancel==='function')global.wandPowerWarnCancel();")
        }
        log("UPDATE_WORK",active ? "active":"ended")
        status()
    }

    /// Reuse the guide's strict private show/hide envelope and safe file reader.
    /// Here `visible` starts/stops only the bounded RGB demonstration.
    func readLightDemoRequest() {
        guard let request = WandGuideRequest.take(at: lightDemoRequestPath) else { return }
        guard isSense, ready, !restoring, let virtual = senseVirtual else { log("LIGHT_DEMO_NOT_READY"); return }
        log("LIGHT_DEMO_REQUEST", virtual.lightDemo(request.visible) ? "accepted" : "rejected")
    }

    func setActionsPaused(_ paused: Bool, request: String? = nil, persist:Bool = true) {
        if persist {
            if buttonCheck.active {buttonCheck.finish("pauseChanged");buttonCheckTimer?.invalidate();buttonCheckTimer=nil}
            WandActionPause.save(paused)
        }
        actionPauseGeneration += 1
        if paused {
            pauseActions()
            if let request { actionPause.acknowledge(request) }
            status()
        } else { resumeActions(request: request) }
    }

    /// Finish every outward lane once, then send nothing more until resumed:
    /// release native buttons; cancel recentre, screenshot, scroll, dwell, drag,
    /// HUD and review timers. Agent Flow is not contacted, so dictation in
    /// progress continues. Sensors, lights, power and calibration keep running.
    private func pauseActions() {
        senseRoleRouter.cancelPendingShortcut()
        stopWriting(); writingButtons.cancel()
        controls.suspended = true
        if isSense { senseVirtual?.holdSensor(true) }
        guard !actionPause.paused else { return }
        invalidatePointerMotion()
        controls.suspended = false // Cleanup below may still close the wand's own HUD session.
        pendingRecenter?.invalidate(); pendingRecenter = nil; tripleClick.cancel(); recenterGesture.cancel()
        clickFollowChoice = nil; recenterSuppressButtons = false
        endScreenshot(reason: "actions paused", contextActive: screenshotActive, forgetPress: true)
        if hudSession || screenshotHUD { closeHUD(reason: "actions paused") }
        hudButtonTap?.invalidate(); hudButtonTap = nil; hudButtonHold?.invalidate(); hudButtonHold = nil
        hudButtonHeld = false; hudButtonQualified = false; hudEntryPress = false; pointerInHUD = false
        hudButtonOperating = false; hudButtonDoubleConsumed = false
        reviewExitTimer?.invalidate(); reviewExitTimer = nil; reviewExitGesture.reset(); hudButtonReviewExit = false
        hiddenReviewPending = false; hiddenReviewOperating = false
        finishWandShortcut(commit: false); sendReview(review.cancel()); reviewTimer?.invalidate(); reviewTimer = nil
        cancelCircleScroll(); finishScroll()
        performPointer(pointerRouter.cancelAll()); lowDelayTimer?.invalidate(); lowDelayTimer = nil
        dwell.reset(); dwellTimer?.invalidate(); dwellTimer = nil
        releaseButtons(); motionFilter.reset()
        actionPause.pause(); controls.suspended = true
        aimFeedback.dismiss()
        log("ACTIONS_PAUSED")
    }

    /// Drop any wand gesture begun while paused and restore this receiver's own
    /// follow choice. The program's reply to that reset is still ignored: the
    /// unpause happens on the next input-run-loop turn, after the virtual Puck's
    /// output for it. Afterwards each lane needs a fresh press (WandActionPause.admit).
    private func resumeActions(request: String?) {
        guard actionPause.paused else {
            if let request { actionPause.acknowledge(request) }
            status(); return
        }
        if ready && !restoring { queue("global.wandShot=0;setMouseFollow(" + (dwell.following ? "true" : "false") + ");") }
        invalidatePointerMotion()
        // Resuming actions must not cut a first desk measurement in half.
        if isSense { senseVirtual?.holdSensor(deskCalibration.sampling) }
        motionFilter.reset(); rawLastArrival = 0
        let generation = actionPauseGeneration
        WandInputLane.shared.async { [weak self] in
            guard let self, self.actionPauseGeneration == generation, self.actionPause.paused else { return }
            self.actionPause.resume(); self.controls.suspended = false
            self.dwell.reset(); self.scheduleDwell()
            if let mode = self.selectedReviewMode { self.setWandShortcut(mode) }
            if let request { self.actionPause.acknowledge(request) }
            log("ACTIONS_RESUMED"); self.status()
        }
    }
}

// A genuine macOS banner exercises both trackpad-style scrolling and
// click-drag. A custom HUD cannot stand in for Notification Centre.
private final class WandBannerTest: NSObject, UNUserNotificationCenterDelegate {
    static let shared=WandBannerTest()
    private let prefix="wand-notification-drag-test-"
    private var requestingAccess=false
    private var recent:[String]=[]
    func send(_ report:@escaping(String)->Void) {
        let center=UNUserNotificationCenter.current()
        if center.delegate==nil {center.delegate=self}
        center.getNotificationSettings { settings in
            DispatchQueue.main.async {
                switch settings.authorizationStatus {
                case .denied:report("denied")
                case .notDetermined:
                    if self.requestingAccess {report("busy");return}
                    self.requestingAccess=true
                    center.requestAuthorization(options:[.alert]) { allowed,error in
                        DispatchQueue.main.async {
                            self.requestingAccess=false
                            guard error==nil && allowed else {report(error==nil ? "denied":"failed");return}
                            self.post(center,report)
                        }
                    }
                default:self.post(center,report)
                }
            }
        }
    }
    private func post(_ center:UNUserNotificationCenter,_ report:@escaping(String)->Void) {
        // Reusing a single identifier replaces the previous banner, which
        // makes fast comparisons look like missing clicks. Trim our tests only.
        let identifier=prefix+UUID().uuidString
        recent.append(identifier)
        if recent.count>4 {
            let expired=recent.removeFirst()
            center.removePendingNotificationRequests(withIdentifiers:[expired])
            center.removeDeliveredNotifications(withIdentifiers:[expired])
        }
        let content=UNMutableNotificationContent()
        content.title="Wand drag test"
        content.body="Hold the mouse button over this banner and move the Wand sideways."
        center.add(UNNotificationRequest(identifier:identifier,content:content,trigger:nil)) { error in
            report(error==nil ? "sent":"failed")
        }
    }
    func userNotificationCenter(_ center:UNUserNotificationCenter,willPresent notification:UNNotification,
                                withCompletionHandler completionHandler:@escaping(UNNotificationPresentationOptions)->Void) {
        completionHandler(notification.request.identifier.hasPrefix(prefix) ? [.banner]:[])
    }
}

// A wiring change is a board transaction. No client-supplied pin list and no
// second saved layout on the Mac. Await the board's post-rename readback.
extension WandReceiver {
    var flexibleWiring:Bool {senseRoleRouter.firmware>=WandSenseControlRoles.flexibleFirmware}
    var learningWiring:Bool {buttonCheck.active && buttonCheck.learning != nil}
    func activeInputs(_ firmware:Int) -> [(pin:String,label:String,rest:Int)] {
        flexibleWiring ? senseRoleRouter.layout?.checkInputs() ?? [] : WandSenseControlRoles.checkInputs(firmware:firmware)
    }
    private func saveWiring(_ id:String) {
        if buttonCheck.tick(now:ProcessInfo.processInfo.systemUptime) {
            restoreAfterButtonCheck(request:id);return
        }
        guard learningWiring,let plan=buttonCheck.learning,let code=plan.code,!plan.saving,
              actionPause.paused,!recording.isRecording,ready,!restoring,!selectionLocked,
              wiringState==plan.expected,senseInfo?.id==senseLink?.info?.id else {
            actionPause.acknowledge(id);status();return
        }
        wiringSaveID=id;buttonCheck.learning?.beginSave()
        senseLink?.send(senseTransport == .usb ? "WS"+code : "WC")
        WandInputLane.shared.asyncAfter(deadline:.now()+1.5) { [weak self] in
            guard let self,self.wiringSaveID==id else{return}
            self.finishWiring(false)
        }
    }
    private func finishWiring(_ success:Bool) {
        let id=wiringSaveID
        buttonCheck.finish(success ? "saved":"saveFailed")
        restoreAfterButtonCheck(request:id)
    }
    func receiveWiring(_ text:String) -> Bool {
        if text.hasPrefix("wire ") {
            let nonce=String(text.dropFirst(5))
            guard nonce.count==32,nonce.allSatisfy({$0.isHexDigit}),senseTransport == .bluetooth,
                  wiringSaveID != nil,learningWiring,let code=buttonCheck.learning?.code,
                  let board=senseInfo?.id,let key=senseUpdateKeys.load(board) else{return true}
            let message="wand-map-1|\(board)|\(nonce)|\(code)"
            let tag=HMAC<SHA256>.authenticationCode(for:Data(message.utf8),using:key).map{String(format:"%02x",$0)}.joined()
            senseLink?.send("WS"+code+tag)
            return true
        }
        guard text.hasPrefix("map ") else{return false}
        let value=String(text.dropFirst(4))
        if value=="failed" {
            if wiringSaveID != nil {finishWiring(false)}
            return true
        }
        if learningWiring && value.hasPrefix("learn") {
            guard buttonCheck.learning?.expected==value else{return true}
            wiringState=value;buttonCheck.learning?.acknowledge(value)
            status();return true
        }
        if learningWiring && (wiringSaveID==nil || buttonCheck.learning?.code != value) {return true}
        guard value != wiringState else{return true}
        let fw=senseRoleRouter.firmware
        let layout=WandSenseKeyLayout(firmware:fw,code:value)
        wiringState=value;waitingForRelease=true;senseLatestInput=nil;deskInputsAtRest=false
        senseRoleRouter=WandSenseRoleRouter(firmware:fw,swapped:senseRoleRouter.hasSwappedControls,layout:layout)
        pointerInputPolicy.resetTouch();appliedSenseTouch=nil
        if let layout {pointerInputPolicy.touchPin=layout.touch}
        senseSession.reset();senseMouseButtonTimer.reset();senseHUDButtonTimer.reset()
        if wiringSaveID != nil {finishWiring(layout != nil)}
        status()
        return true
    }
}
