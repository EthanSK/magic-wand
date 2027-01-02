// Owns the wand connection and routes its controls to native input and feedback.
import Foundation
import AppKit
import CoreBluetooth
import ApplicationServices
import CoreGraphics
import Darwin
import CryptoKit

let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/WandReceiver")
try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
#if WAND_SPARKLE
WandAppHandoff.yieldIfNeeded()
#endif
let diagnosticOutput = WandDiagnosticOutput(directory: support)
func log(_ values: Any...) {
    diagnosticOutput.record(values.map { String(describing: $0) }.joined(separator: " "))
}
/// Ethan's "two-finger drag": a native precise scroll gesture, not a guessed
/// Back/Forward shortcut. The receiving app owns scrolling and edge navigation.
/// Keep the existing wheel distance (one line is ten CoreGraphics points).
/// This is transport only: no pointer buffering, inertia or replay.
/// Used only for a held scroll's purely sideways output; page scrolling with
/// any vertical part uses the separate page transport (see postSustainedScroll).
struct WandNativeScrollGesture {
    static let pointsPerLine:Int64=10
    private(set) var active=false
    private var anchor=CGPoint.zero
    private var horizontalDelta:Int64=0
    private var hadVerticalOutput=false, onBanner=false
    // A completion acknowledgement only; no new recognition threshold or input
    // delay. Cancelled/page gestures must never look like accepted Back/Forward.
    var onCompletedHorizontal:((Int64,CGPoint)->Void)?
    mutating func update(x:Int32,y:Int32,at point:CGPoint,banner:Bool=false)->CGEvent? {
        guard x != 0 || y != 0 else{return nil}
        let phase:CGScrollPhase=active ? .changed:.began
        let position=active ? anchor:point
        guard let event=Self.event(x:x,y:y,phase:phase,at:position,scale:banner ? 1:Self.pointsPerLine) else{return nil}
        if !active {horizontalDelta=0;hadVerticalOutput=false;onBanner=banner}
        horizontalDelta += Int64(x)
        hadVerticalOutput = hadVerticalOutput || y != 0
        anchor=position;active=true
        return event
    }
    mutating func finish(cancelled:Bool)->CGEvent? {
        guard active else{return nil}
        let delta=horizontalDelta,wasHorizontal = !hadVerticalOutput
        active=false;horizontalDelta=0;hadVerticalOutput=false
        guard let event=Self.event(x:0,y:0,phase:cancelled ? .cancelled:.ended,at:anchor) else{return nil}
        if !cancelled,!onBanner,wasHorizontal,delta != 0 {onCompletedHorizontal?(delta,anchor)}
        return event
    }
    private static func event(x:Int32,y:Int32,phase:CGScrollPhase,at point:CGPoint,scale:Int64=pointsPerLine)->CGEvent? {
        guard let source=CGEventSource(stateID:.hidSystemState),
              let event=CGEvent(scrollWheelEvent2Source:source,units:.pixel,wheelCount:2,
                               wheel1:Int32(clamping:Int64(y)*scale),wheel2:Int32(clamping:Int64(x)*scale),wheel3:0) else{return nil}
        event.location=point
        event.setIntegerValueField(.scrollWheelEventScrollPhase,value:Int64(phase.rawValue))
        event.setIntegerValueField(.scrollWheelEventMomentumPhase,value:0)
        return event
    }
}

final class WandReceiver: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var manager: CBCentralManager!
    var device: CBPeripheral?
    var tx: CBCharacteristic?
    var chunks: [Data] = []
    var writing = false, configuring = false, uartPaused = false
    var input = "", buttons = 0, reportCount = 0, movementCount = 0
    // Real-life debug recordings: gyro motion alone does not prove mouse use.
    // This grows only when a native pointer event actually changes its position.
    var pointerTravel = 0.0
    var restoring = false, bridgeLoadFailed = false, loadingBridge = false, loadingRuntime = false, generation = 0, retry: DispatchWorkItem?
    var lastTrusted = false, ready = false, legacySignaled = false
    var lightMode = "unknown"
    var batteryPercent:Int?,batteryVolts:Double?,batterySampleAt:Date?
    var batteryRequested=Date.distantPast
    let batteryHistory: WandBatteryHistory
    var pointerDisplays:[CGRect]=[]
    var deliveryPoint:CGPoint?
    // A recenter/cancel invalidates movement prepared before that action,
    // not the later button releases and non-pointer control messages.
    var pointerMotionEpoch:UInt64=0
    var pointerMotionCutoff = -Double.infinity
    /// Actual pointer events posted; each accepted movement is sent separately.
    var pointerEventsPosted=0
    var circleAnchor:CGPoint?,scrollAnchor:CGPoint?
    var displayObserver:NSObjectProtocol?
    // LOW aiming delay, loop scrolling and consumed-click removal live in the
    // pure WandPointerRouter (wand-pointer-control.swift); this class only posts.
    let pointerRouter=WandPointerRouter()
    let recenterGesture=WandRecenterGesture()
    var recenterSuppressButtons=false
    // Ethan's mouse-button triple-click screenshot shortcut shares the double click's
    // first two clicks; that recentre now waits out the third press's window.
    var tripleClick=WandTripleClick()
    var nativeClicks=WandNativeClicks()
    // Ethan's Native triple-click comparison starts a fresh sequence. A press
    // already delivered still gets a matching release. — GPT-6.3 Astra
    var hasPadFreeDoubleClick=WandSetting.padFreeDoubleClick.defaultFlag {
        didSet {if oldValue != hasPadFreeDoubleClick {nativeClicks.cancel()}}
    }
    var hasNativeTripleClick=WandSetting.nativeTripleClick.defaultFlag {
        didSet {if oldValue != hasNativeTripleClick {nativeClicks.cancel()}}
    }
    var pendingRecenter:Timer?
    // Preserve the pre-gesture follow choice across screenshot triple-clicks.
    var clickFollowChoice:(following:Bool,paused:Bool,restore:Bool?,rest:WandRestFollowMemory)?
    // Screenshot mode: temporary pointer and mouse-button ownership while the native
    // selection is active. It never changes the ordinary follow choice.
    let writingHistory = WandWritingHistory(folder: support.appendingPathComponent("Writing.noindex"))
    var writingButtons = WandWritingButtons()
    var handwriting: WandWritingSession?
    let screenshot=WandScreenshotGesture()
    var touchLightVersion=0, activityVersion=0, shortcutVersion=0
    let circleOverlay=WandCircleOverlay()
    var screenshotTimer:Timer?
    let motionFilter=WandMotionFilter()
    // Cumulative unrounded HIGH mouse counts, scoped to the current HUD button
    // hold. Native Switch App alone consumes this; other HUD cards stay angular.
    // Previously middleMouseX and middleMouseSampleAt.
    var hudButtonMouseX=0.0,hudButtonMouseSampleAt = -100.0
    // Ethan's Switch App winding while Agentic Mouse reports dotted app switching.
    var hudButtonMouseOffset:Double? { // Previously middleMouseOffset.
        let age=ProcessInfo.processInfo.systemUptime-hudButtonMouseSampleAt
        return age>=0 && age<=0.25 && hudButtonMouseX.isFinite && abs(hudButtonMouseX)<=7_200_000 ? hudButtonMouseX : nil
    }
    let options=WandUserOptions(url:support.appendingPathComponent("feature-flags.json"))
    /// Everyday settings: one controller shared by the Settings window, the
    /// Options menu and agent requests (WandSettings.swift, WandReceiverSettings.swift).
    /// — Claude Opus 5.5
    lazy var settings=WandSettingsController(owner:self)
    /// The saved Flick to scroll choice; flickScrollEnabled is its effective V1-only value. — Claude Opus 5.5
    var flickScrollChoice=false
    var quietMouseHoldChoice=false
    let flickScroll=WandFlickScroll()
    let heldScroll:WandHeldScroll = {
        let hold=WandHeldScroll()
        let worker=DispatchQueue(label:"wand.scroll.edge",qos:.utility)
        let probe=WandScrollRange.Probe()
        hold.sustained.readPageEdge={point,owner,positive,reply in
            worker.async {
                let bar=probe.pageEdge(at:point,owner:owner,positive:positive)
                WandInputLane.shared.async {reply(bar,ProcessInfo.processInfo.systemUptime)}
            }
        }
        return hold
    }()
    private lazy var previousStoryTrail=WandPointerTrail(jet:true, elemental:true, selection:true, stories:true, counted:false, readRange: WandScrollRange.Probe(trackContent:true).read)
    private lazy var storyTrail=WandPointerTrail(jet:true, elemental:true, selection:true, stories:true, readRange: WandScrollRange.Probe(trackContent:true).read)
    private lazy var selectionTrail=WandPointerTrail(jet:true, elemental:true, selection:true, readRange: WandScrollRange.Probe(trackContent:true).read)
    private lazy var elementTrail=WandPointerTrail(jet:true, elemental:true, readRange: WandScrollRange.Probe(trackContent:true).read)
    private lazy var trail=WandPointerTrail(jet:true, readRange: WandScrollRange.Probe(trackContent:true).read)
    private lazy var lapTrail=WandPointerTrail(readRange: WandScrollRange.Probe().read)
    private lazy var figureTrail=WandPointerTrail(expanding:false, readRange: WandScrollRange.Probe().read)
    private lazy var anchoredTrail=WandPointerTrail(charged:false)
    private lazy var singleTrail=WandPointerTrail(single:true)
    private lazy var travellingTrail=WandPointerTrail(travelling:true)
    var trailMix = WandTrailMix()
    // Schedule lookups never run on the pointer lane. Publish only the visual
    // multiplier to Debug, never bedtime, wake-up time or the contents of the file.
    private var bedtimeLevel: Float?
    private lazy var bedtimeLight = WandTrailBedtime { [weak self] level in
        WandInputLane.shared.async { [weak self] in
            guard let self, self.debugControlFlags[.bedtimeTrail] == true,
                  let active = WandPointerEffects.sink as? WandPointerTrail else { return }
            self.bedtimeLevel = level
            DispatchQueue.main.async { active.setBedtimeIntensity(level ?? 1) }
            self.status()
        }
    }
    private var trailActivation: NSObjectProtocol?
    private var lastActivePID: pid_t?
    var nativeScroll=WandNativeScrollGesture()
    let actionFeedback=WandNavigationFeedback()
    var actionNotices=WandActionNotices()
    let switchFeedback=WandNavigationFeedback()
    let calibrationFeedback=WandNavigationFeedback()
    let aimFeedback=WandNavigationFeedback()
    let experiment=WandExperiment(url:support.appendingPathComponent("experiment.json"))
    var experimentTimer:Timer?
    var hasNativeDragging=true,hasHeldScrolling=true
    var holdOptions=WandHoldTargetProbe.Options()
    var manualClickExperiment=false
    var scrollFollowBefore=false
    var heldScrollAnchor:CGPoint?
    private var bannerCursor:WandInkCursor?
    var heldTargetToken=UUID()
    var heldSafetyTimer:Timer?
    var controlVersion:WandControlVersion = .pointerV1
    var controlV1Menu:NSMenuItem?,controlV2Menu:NSMenuItem?,controlV3Menu:NSMenuItem?
    var flickScrollEnabled=false
    var pointerFilterMenuItem:NSMenuItem?
    // Opt-in: one local line per Control V3 hold with stroke counts and wheel
    // rates, never positions. Off unless feature-flags.json enables it.
    var heldScrollDiagnostics=false
    var reviewAxisEnabled=false
    var reviewAxisMenuItem:NSMenuItem?
    var flickAnchor:CGPoint?
    /// Ethan's always-available instruction panel (WandGuidePanel.swift).
    var guide:WandGuideController?,guideMenuItem:NSMenuItem?
    /// The one-time Power Mode card after a first setup (WandPowerIntroduction.swift).
    /// The panel belongs to the main thread.
    let powerIntroduction:WandPowerIntroduction
    var powerPanel:WandPowerPanel?
    var statusItem:NSStatusItem?,connectionMenuItem:NSMenuItem?,flickMenuItem:NSMenuItem?,rotationMenuItem:NSMenuItem?
    var menuTitle=WandConnectionMenuTitle()

    var rawLastArrival=0.0,rawLastSample=0.0,rawReports=0,rawWindowStart=0.0,rawMaxGap=0.0
    // Ordinary stop-to-click stays single-shot (receiver 114 behaviour).
    // Ethan's 2026-10-30 "as little weirdness as possible" amendment pauses
    // the 300 ms repeat experiment; the captured no-click jumps were a
    // separate stale-origin defect, fixed by WandPointerOrigin below.
    // Ethan undid the temporary fastStops:false comparison (2026-10-31): the
    // jumps continued without quick clicks. They were a cursor-origin defect
    // (see WandPointerOrigin). Quick brisk-stop clicks and the ordinary 200 ms
    // stillness click are both back; filtering and gain are unchanged.
    let dwell=WandDwellClick(fastStops:true)
    /// Sense sessions set `dwell.repeatInterval` (Ethan, 2026-11-01); the Puck
    /// stays single-shot. One bounded log line per repeat chain.
    var repeatChainLogged=false
    // Per physical wand: the Sense profile swaps in its own learned desk pose.
    var restDetection=WandRestDetection(cache:support.appendingPathComponent("desk-reference.json"))
    var deskSleep=WandDeskSleep()
    var updateWork=WandUpdateWork()
    var powerPolicyReady=false,loadingPowerPolicy=false
    var standbyResume:Bool?
    func calibrationURL(for device:String)->URL {support.appendingPathComponent("calibrations").appendingPathComponent(device+".json")}
    var dwellTimer:Timer?,probeTimer:Timer?
    var restDiagnosticsRemaining=30
    let review=WandReviewGesture()
    private lazy var reviewDelivery = WandReviewDelivery(stillActive: { pid in
        NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
    }, failed: { [weak self] id, reason, finishing in
        WandInputLane.shared.async { [weak self] in
            guard let self else { return }
            log("VSCODE_REVIEW_FAILED", reason)
            // A late error may report an unconfirmed release, but it can
            // never close a newer selection or turn the next hold into Stage.
            if self.review.owns(id) {
                if self.selectedReviewMode != nil { self.exitSelectedReview(commit: false) }
                else { _ = self.review.cancel() }
                self.aimFeedback.showClickAim("Review connection lost. Open review again.")
            } else if finishing {
                self.aimFeedback.showClickAim("Check Source Control to see what staged.")
            }
        }
    })
    var reviewTimer:Timer?,reviewOriginY=0.0,appMode:String?
    var wandShortcutMode:String?,wandShortcutX=0.0,wandShortcutY=0.0,wandShortcutTime=0.0
    let reviewTrace = WandReviewTrace(directory:support.appendingPathComponent("review-traces"),
        configuration:support.appendingPathComponent("review-trace.json"),
        build:Bundle.main.object(forInfoDictionaryKey:"CFBundleVersion") as? String ?? "unknown")
    var wandShortcutCircle=WandReviewNavigation()
    private let reviewOutline = WandReviewOutline()
    var hudButtonReviewExit=false // Previously middleReviewExit.
    var reviewExitGesture=WandReviewExitGesture()
    var reviewExitTimer:Timer?
    var selectedReviewMode:String? {didSet { if oldValue != selectedReviewMode { heldScroll.cancelEditorHistory() } }}
    var hiddenReviewOperating=false
    var hiddenReviewPending=false
    var screenshotActive=false {didSet { if screenshotActive { heldScroll.cancelEditorHistory() } }}
    var screenshotHUD=false
    // Previously middleLastRelease, middlePressedAt and middleDoubleConsumed.
    var hudButtonLastRelease = -100.0,hudButtonPressedAt=0.0,hudButtonDoubleConsumed=false
    /// The pending `hudButtonTap` is a tap that opened the HUD from closed: a
    /// second press inside its double-click window right-clicks instead.
    var hudButtonClosedTap=false // Previously middleClosedTap.
    /// Finished short taps in a run that started from a closed Home HUD. Zero
    /// means no run. `hudButtonTap` is its only timer, so whatever cancels a
    /// pending tap also stops the run.
    var hudAppTaps=0, hasHUDAppTaps=false
    var circleLight=false
    var circleTimer:Timer?,lowDelayTimer:Timer?
    var heartbeat: Timer?
    // Ethan's debug pause (WandActionPause / WandReceiverActions.swift) survives updates.
    var actionPause=WandActionPause()
    var pointerInputPolicy=WandPointerInputPolicy() {
        didSet {
            if oldValue.touched != pointerInputPolicy.touched || oldValue.touchedAt != pointerInputPolicy.touchedAt {
                refreshTrailPresence()
            }
            if hudSession && (oldValue.parkedHUD != pointerInputPolicy.parkedHUD ||
                oldValue.resumesSelection != pointerInputPolicy.resumesSelection ||
                oldValue.touchAfterRelease != pointerInputPolicy.touchAfterRelease ||
                oldValue.touchGateEnabled != pointerInputPolicy.touchGateEnabled ||
                oldValue.requiresTouch != pointerInputPolicy.requiresTouch ||
                oldValue.touched != pointerInputPolicy.touched) { refreshHUDTouchHint() }
        }
    }
    var appliedSenseTouch:Bool?
    let touchRecenter=WandRecenterGesture()
    var inputQueueProbe:WandMainQueueProbe?,mainQueueProbe:WandMainQueueProbe?
    var testNotificationResult:String?
    var testNotificationRequest:String?
    var actionRequestSource:DispatchSourceFileSystemObject?
    var actionPauseGeneration=0
    let controls = WandControlTransport()
    let context = WandContextListener()
    let recording = WandRecordingState(cache:support.appendingPathComponent("recording-state.json"))
    let recordingFire = WandRecordingFire()
    let circling = WandCircling()
    var recordingPointerPaused=false
    var recordingRestoreFollow:Bool?
    var restFollow=WandRestFollowMemory()
    // One serial lane bounds the mouse-button-hold Accessibility probe off the
    // main thread; motion and posting never wait for it.
    var resizeCounts=[String:Int]()
    let holdTargetQueue=DispatchQueue(label:"wand.hold-target",qos:.userInitiated)
    var pointerInHUD=false, hudButtonOperating=false, hudButtonSecondTap=false // Previously middleOperating and middleSecondTap.
    var acceptHUDContext=true
    var navStream=WandAngularStream(),moveStream=WandAngularStream(),legacyHUDStream=WandAngularStream(),scrollStream=WandAngularStream()
    var hudSession=false {didSet { if oldValue != hudSession { heldScroll.cancelEditorHistory();refreshHUDTouchHint() } }}
    var hudEntryPress=false
    var hudEntryPressStarted=0.0
    // Ethan's hold-to-show HUD: true from HUD button down to HUD button up while the
    // HUD is steering. Agentic Mouse decides on release whether it stays open.
    var hudButtonHeld=false {didSet { if oldValue != hudButtonHeld { heldScroll.cancelEditorHistory();refreshHUDTouchHint() } }}
    var hudButtonQualified=false,hudOpenedAt=0.0 // Previously middleHeld and middleQualified.
    let hudHoldSeconds=0.14 // Existing received HUD-button hold cutoff; firmware already waits 80 ms.
    var navX=0.0,navY=0.0,navOriginX=0.0,navOriginY=0.0,operationOriginX=0.0,operationOriginY=0.0
    var hudButtonX=0.0,hudButtonY=0.0 // Previously middleX and middleY.
    var hudButtonHold:Timer?, hudButtonTap:Timer? // Previously middleHold and middleTap.
    var hudActive = false, hudLastUpdate = Date.distantPast
    var hudWatchdog: Timer?
    var navigationOpenedHUD=false,scrollActive=false
    var scrollX=0.0,scrollY=0.0,scrollFractionX=0.0,scrollFractionY=0.0
    var scrollPostedX=0,scrollPostedY=0
    var scrollUpdated=Date.distantPast
    var scrollWatchdog:Timer?
    // Public source: the installed build pinned one Puck here. Set yours in device.json
    // (see BUILDING.md); the identifier is optional and only skips scanning.
    let deviceSettings = WandDeviceConfiguration.load(from: support.appendingPathComponent("device.json"))
    var target: UUID? { deviceSettings.identifier }
    // XIAO nRF52840 Sense profile ("Sense wand"): one USB/Bluetooth owner plus
    // the canonical Puck program run on the Mac (WandVirtualPuck). See
    // WandReceiverSense.swift. Never active for the Puck profile.
    var isSense: Bool { deviceSettings.profile == .sense }
    var senseLink: WandSenseLink?
    var waitingForRelease=false
    var senseVirtual: WandVirtualPuck?
    var deskCalibration=WandDeskCalibration()
    var deskCalibrationTimer:Timer?
    var deskInputsAtRest=false
    var deskCalibrationSaved=false
    // Cache the file date on load/save. A status tick must never do disk I/O.
    var calibrationSavedAt:Double?
    /// The gain the running Sense program multiplied in at boot or bridge load.
    /// A live Sensitivity change applies the ratio from it; nil: no program. — Claude Opus 5.5
    var appliedSensePointerGain:Double?
    /// device.json's Sense pointer gain, kept current by Settings → Sensitivity.
    /// deviceSettings stays a constant: the public-import sanitiser anchors on it. — Claude Opus 5.5
    lazy var sensePointerGain=deviceSettings.sensePointerGain
    var senseInfo: WandSenseInfo?
    var senseTransport: WandSenseLink.Transport?
    var senseSession=WandSenseSession(),senseClock=WandSenseClock(),senseSessionNumber=0,senseLastReading = -Double.infinity
    var senseMouseButtonTimer=WandSenseMouseButtonTimer()
    var senseSpeechButtons=WandSenseSpeechButtons()
    var senseRoleRouter=WandSenseRoleRouter()
    var op1Aim:WandClickAim?
    var debugControlFlags: [WandSetting:Bool] = [:]
    var screenshotLineColor = WandLineColour.cyan.rawValue
    var hudAimSensitivity = WandSetting.standardHUDAim
    var recordingBrightness = WandRecordingLight.defaultPeak
    var hasTouchRecenter=true, hasBetterDoubleTap=true, hasHUDRightClick=true, hasScreenshotTripleClick=true
    var hasPointerDuringHUD=false, hasSustainedScrolling=true
    var wiringState=""
    var normallyOpenMouse:String?, restMouse:String?
    var lastRestProbe = -Double.infinity
    var wiringSaveID:String?
    var wiringOwner:(board:String, firmware:Int, session:Int)?
    var wiringStage:WandSaveStage?
    var lostSetup=WandLostSetup.load(in:support)
    var buttonCheck=WandButtonCheck()
    var buttonCheckTimer:Timer?
    var senseLatestInput:(text:String,time:Double)?
    var senseHUDButtonTimer=WandSenseMouseButtonTimer(logicalButton:WandSenseButtons.hudButton) // Previously senseBottomTimer.
    // Wireless Sense updates (WandReceiverSenseUpdate.swift).
    let senseUpdate=WandSenseUpdateSession()
    var stopAfterSenseUpdate = false
    var senseUpdateRefusal:String?
    var pointerOrigin=WandPointerOrigin()
    /// Passive observers of other mouse input (`startPointerObservation`).
    var pointerObservation:WandPointerObservation?
    var pointerGlobalMonitor:Any?,pointerLocalMonitor:Any?,pointerExternalLoggedAt = -Double.infinity
    /// Why stop-to-click cannot act right now (nil: it can).
    var clickGate:String?
    /// Legacy dashboard field, zero while age dropping is disabled. This is
    /// not a measurement of live input backlog or proof that output is current.
    var senseStaleReadings=0
    let senseDashboard=WandSenseDashboardTap(path:support.appendingPathComponent("sense-dashboard.sock").path)
    /// Calibration belongs to one physical wand; a Sense never reads a Puck zero.
    var calibrationKey:String? {
        // "-c875": Puck-equivalent gyro counts (8.75 mdps). The older key held 134-per-deg/s zeros.
        isSense ? senseInfo.map{"sense-"+$0.id+"-"+deviceSettings.senseAxes.signature+"-c875"} : device?.identifier.uuidString
    }
    var deviceConnected:Bool { isSense ? senseTransport != nil : device?.state == .connected }
    let uart = CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
    var restore: String {
        // Ethan's "blinking orange while restarting": an update keeps the device's
        // loading light blinking until the next receiver reports ready.
        let loading = FileManager.default.fileExists(atPath:support.appendingPathComponent("update.inprogress").path)
            ? "global.WAND_UPDATING=true;if(typeof updateLights==='function')updateLights();" : ""
        return loading + "global.wandShot=0;if(global.wandBridgeOriginalSend){mouse.send=global.wandBridgeOriginalSend;delete global.wandBridgeOriginalSend;}print('WAND_BRIDGE_RESTORED');"
    }
    let bridgeCache = support.appendingPathComponent("active-bridge.json")
    var receiverBuild:String {Bundle.main.object(forInfoDictionaryKey:"CFBundleVersion") as? String ?? "unknown"}
    var modeBridge:String {
        var metadata=stat()
        if lstat(bridgeCache.path,&metadata)==0,metadata.st_uid==geteuid(),metadata.st_mode & S_IFMT == S_IFREG,
           metadata.st_mode & 0o022 == 0,metadata.st_size<=65536,
           let data=try? Data(contentsOf:bridgeCache),let value=try? JSONSerialization.jsonObject(with:data) as? [String:String],
           value["runtime"]==runtimeVersion,value["build"]==receiverBuild,let code=value["code"] {return code}
        return (Bundle.main.url(forResource:"wand-mode-bridge",withExtension:"js").flatMap {try? String(contentsOf:$0,encoding:.utf8)}) ?? ""
    }
    func bridgeRevision(_ code:String)->String {SHA256.hash(data:Data(code.utf8)).map{String(format:"%02x",$0)}.joined()}
    func loadModeBridge(_ code:String?=nil) {
        let source=code ?? modeBridge
        bridgeLoadFailed=false;loadingBridge=true;ready=false
        deadline(seconds:60)
        // The placeholder keeps the saved base's loading blink running while the
        // bridge statements arrive; a pre-blink base keeps the old steady orange.
        queue("global.WAND_UPDATING=true;global.wandRawPointer=true;global.wandMotionReady=false;updateLights.replaceWith(function(){if(typeof loadingLight==='function')loadingLight();else{writeLight(LED1,0.45);writeLight(LED2,0.45);writeLight(LED3,0.45);}});updateLights();")
        // Each complete statement is small; the old single giant REPL function
        // exceeded the device's available memory during repeated live updates.
        for command in source.split(separator:"\n") where !command.contains("WAND_MODE_ROUTING_READY") {queue(String(command))}
        if isSense, let virtual=senseVirtual {virtual.configurePointer(sensePointerGain);appliedSensePointerGain=sensePointerGain}
        queue("if(global.wandMotionReady){global.WAND_BRIDGE_REVISION='"+bridgeRevision(source)+"';print('WAND_MODE_ROUTING_READY');}else print('WAND_UPDATE_FAILED');")
    }
    // Require the ordinary single-hold owner at both ends. No synthetic
    // keys, pointer changes or fallback commands. Native wheel events keep
    // their original scheduling even if the editor worker never answers.
    private var allowsEditorHistory: Bool {
        heldScroll.editorHistoryEnabled && controls.supportsEditorHistory && !controls.suspended &&
        ready && !restoring && !actionPause.paused && !hudSession && !hudButtonHeld && !context.isActive &&
        selectedReviewMode == nil && wandShortcutMode == nil && !review.isHeld && !scrollActive && !screenshotActive &&
        !screenshot.ownsPointer && handwriting == nil && !writingButtons.draining
    }
    private func configureEditorHistory() {
        heldScroll.onEditorPress = { [weak self] id, point, owner, window in
            guard let self, self.allowsEditorHistory, self.heldTargetToken==id else{return}
            let target=WandEditorHistory(owner:owner,window:window,anchor:point)
            target.inspect { [weak self] first in
                guard let self,self.heldTargetToken==id,self.allowsEditorHistory else{return}
                self.heldScroll.confirmEditor(id) { [weak self] delta, completedAt in
                    guard let self,self.allowsEditorHistory,
                          let direction=WandNavigationDirection(horizontalDelta:delta) else{return}
                    let boundary=self.heldTargetToken, editorBoundary=self.heldScroll.editorBoundary
                    target.inspect { [weak self] last in
                        guard let self, self.heldTargetToken==boundary, !self.heldScroll.active,
                              self.heldScroll.editorBoundary==editorBoundary, self.allowsEditorHistory,
                              WandEditorHistory.sameEditor(first,last) else{return}
                        self.controls.editorHistory(id:id,back:direction == .back,pid:owner,window:window,
                            viewportWidth:last.layout.viewportWidth,lineHeight:last.layout.lineHeight,completedAt:completedAt)
                    }
                }
            }
        }
    }

    let commands: [String]
    let runtimeVersion = (try? String(contentsOf: Bundle.main.url(forResource: "wand-runtime-version", withExtension: "txt")!, encoding: .utf8)) ?? ""
    override init() {
        // Opening the app while logging is paused must not write another pause.
        batteryHistory = WandBatteryHistory(directory: support,
            enabled: options.read()[WandSetting.batteryHistory.rawValue] as? Bool ?? WandSetting.batteryHistory.defaultFlag)
        // Look for an earlier setup before this launch can connect and leave its own files.
        powerIntroduction = WandPowerIntroduction(in: support,
            hasChoice: options.read()[WandSetting.wandAnimations.rawValue] != nil)
        commands = (try? JSONDecoder().decode([String].self, from: Data(contentsOf: Bundle.main.url(forResource: "wand-commands", withExtension: "json")!))) ?? []
        super.init()
        startPointerObservation()
        configureEditorHistory()
        heldScroll.onBannerPointer = { [weak self] action in self?.bannerPointer(action) }
        nativeScroll.onCompletedHorizontal = { [weak self] delta, point in
            self?.heldScroll.editorStrokeEnded(delta:delta,point:point)
            // Ethan wants the app's native swipe feedback alone. A completed
            // horizontal gesture alone is only diagnostic, never proof of navigation.
            // Snapshot the foreground app at send time; it is not proof of
            // the app under the fixed anchor, or of accepted page navigation.
            let frontmost=NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "unknown"
            WandInputLane.shared.async { [weak self] in
                guard let self,self.ready,!self.restoring,!self.actionPause.paused,
                      let direction=WandNavigationDirection(horizontalDelta:delta) else{return}
                log("NAVIGATION_GESTURE",direction == .back ? "back":"forward",
                    "nativePixels",delta*WandNativeScrollGesture.pointsPerLine,"anchorX",point.x,"anchorY",point.y,"frontmostBundle",frontmost)
            }
        }
        refreshPointerDisplays()
        displayObserver=NotificationCenter.default.addObserver(forName:NSApplication.didChangeScreenParametersNotification,object:nil,queue:.main){[weak self] _ in WandInputLane.shared.async {self?.refreshPointerDisplays()}}
        context.onBeginHandwriting = { [weak self] in self?.writeFromHUD() }
        context.onAdjustmentRelease = { [weak self] release in
            guard let self,self.hudSession,self.pointerInputPolicy.parkedHUD,
                  !self.hudButtonHeld,!self.pointerInHUD,!self.actionPause.paused,
                  self.controls.acceptAdjustment(release) else{return}
            // The next hover takes a fresh origin so motion used to adjust
            // the old item cannot accidentally select the neighbouring one.
            self.hudActive=false
            // In the stay-open HUD, touching alone must always let the
            // selector leave even a dotted card. A tap keeps the usual
            // touch rule. Only releasing a hold can continue hands-free.
            self.pointerInputPolicy.resumesSelection=self.controls.releasedAfterHold
        }
        context.onChange = {[weak self] active in
            guard let self,self.ready,!self.restoring else{return}
            // Agentic Mouse closes the HUD after a completed action. It already
            // knows, so this close sends no dismiss that would cut short the
            // action's follow-up. A live HUD button hold settles it on release.
            if !active {if self.hudSession && !self.hudButtonHeld {self.closeHUD(reason:"context ended",notifyNative:false)};return}
            guard self.acceptHUDContext else{return}
            // Waiting for the next hold: show the HUD, but never steer it unheld.
            if !self.hudSession {self.cancelCircleScroll();self.hudSession=true;self.hudOpenedAt=ProcessInfo.processInfo.systemUptime;self.navStream.reset();self.navX=0;self.navY=0}
            self.queue("if(typeof setHUDOpen==='function')setHUDOpen(true);")
        }
        context.start()
        context.onModeChange = {[weak self] mode in
            guard let self,self.acceptHUDContext,self.hudSession else{return};self.sendReview(self.review.cancel());self.appMode=mode
            self.queue("global.wandAppMode="+(mode.map{ "'"+$0+"'" } ?? "undefined")+";updateLights();")
            // App-specific entry is a submenu of the existing wand journey.
            // Its selection already resumed navigation. A second navigate ID
            // conflicts with that live hold and makes Agentic Mouse close it.
        }
        // Review selection, rather than a held HUD card, owns the independent session.
        context.onReviewChange = {_ in }
        context.onSelectionChange = {[weak self] mode in
            guard let self else{return}
            // Agentic Mouse alone owns the selection. Its acknowledgement of our
            // own Review/Stage toggle keeps presses made since; any other change
            // is newer than the review gesture and cancels it.
            if self.reviewExitGesture.acknowledgeToggle(from:self.selectedReviewMode,to:mode,now:ProcessInfo.processInfo.systemUptime) {
                log("WAND_REVIEW_TOGGLED",mode ?? "none")
            } else {
                self.reviewExitTimer?.invalidate();self.reviewExitTimer=nil;self.reviewExitGesture.reset()
            }
            self.selectedReviewMode=mode
            self.setWandShortcut(mode)
        }
        context.onScreenshotChange = {[weak self] active in
            self?.setScreenshotActive(active)
            // Take the fire out of the picture now, not at the next status check.
            self?.refreshTrailPresence()
        }
        // The held Switch App chooser starts or ends: a fresh cumulative
        // stream; Agentic Mouse rebases on its first sample, so nothing jumps
        // or replays. (The log key keeps its historical DOTTED name.)
        context.onSwitchAppAdjustingChange = {[weak self] adjusting in
            guard let self else{return}
            self.hudButtonMouseX=0;self.hudButtonMouseSampleAt = -100
            log("SWITCH_APP_DOTTED",adjusting)
        }
        recording.onChange = {[weak self] active in
            self?.recordingChanged(active)
        }
        recording.onOutlineSpeed = { [weak self] rate in
            guard let self, self.ready, !self.restoring, self.debugControlFlags[.activityPulses] == true else{return}
            self.senseVirtual?.setPulseRate(voice:true,rate:rate)
        }
        recording.onLevel = { [weak self] level in
            guard let self, self.ready, !self.restoring, self.recording.isRecording,
                  self.debugControlFlags[.activityPulses] == true, self.debugControlFlags[.layeredRecording] == true,
                  self.debugControlFlags[.recordingLevel] == true else { return }
            self.senseVirtual?.setRecordingLevel(level)
        }
        recording.start()
        controls.observeHUDApplication()
        // Ethan's Current app gestures need both physical buttons. The HUD
        // itself continues on one. Dedicated and virtual HUD keys never opt in.
        controls.physicalGestureRun = { [weak self] in
            guard let self, self.isSense, self.ready, !self.restoring, !self.actionPause.paused,
                  self.hudSession, self.hudButtonHeld, !self.buttonCheck.active, self.handwriting == nil,
                  !self.screenshot.ownsPointer, self.selectedReviewMode == nil,
                  self.debugControlFlags[.appGestures] == true else { return nil }
            return self.senseRoleRouter.gestureRun
        }
        context.onHighlight = { [weak self] id, sequence in
            guard let self, self.ready, !self.restoring, !self.actionPause.paused, !self.screenshotActive,
                  !self.screenshot.ownsPointer, self.handwriting == nil,
                  self.controls.acceptHighlight(id, sequence: sequence) else { return }
            self.senseVirtual?.hudLight("selection")
        }
        controls.onHUDLight = { [weak self] phase in self?.senseVirtual?.hudLight(phase) }
        controls.onHUDAction = { (WandPointerEffects.sink as? WandPointerTrail)?.hudAction() }
        // Only an actual foreground change triggers the puff. Don't poll
        // the frontmost process or ask Accessibility on the input path.
        lastActivePID = NSWorkspace.shared.frontmostApplication?.processIdentifier
        trailActivation = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
        ) { [weak self] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                  app.activationPolicy == .regular else { return }
            let pid = app.processIdentifier
            WandInputLane.shared.async { [weak self] in
                guard let self, self.lastActivePID != pid else { return }
                self.lastActivePID = pid
                if app.bundleIdentifier != "com.microsoft.VSCode" {
                    self.reviewDelivery.interrupt()
                    if self.wandShortcutMode != nil { self.finishWandShortcut(commit: false) }
                    else if self.review.isHeld { _ = self.review.cancel() }
                }
                self.heldScroll.interruptBanner()
                self.heldScroll.cancelEditorHistory()
                // "Back two apps" was counted from the app he was in.
                self.cancelHUDAppTaps()
                if self.trailAllowed { (WandPointerEffects.sink as? WandPointerTrail)?.switchedApp() }
            }
        }
        lastTrusted = AXIsProcessTrusted()
        setupOptionsMenu()
        refreshFeatureFlags()
        // The saved trail settings are in place, so the first answer is a true one.
        recordingFire.onChange = { [weak self] in
            guard let self else { return }
            self.refreshTrail()
            // Magic Trail's settings can now be used without a Wand, or no longer can.
            self.settings.stateMayHaveChanged()
            log("RECORDING_FIRE", self.recordingFire.enabled ? "on" : "off", self.recordingFire.capturing ? "recording" : "quiet")
        }
        recordingFire.start(status: fireStatus)
        refreshRecordingPreview()
        log("STARTED", ProcessInfo.processInfo.processIdentifier, "ACCESSIBILITY", lastTrusted)
        if CommandLine.arguments.contains("--request-permissions") {
            let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
            _ = AXIsProcessTrustedWithOptions(options)
        }
        // With no device configured, Magic Trail can draw for Agent Flow without
        // starting a Bluetooth session. Keep explicit permission setup available.
        if deviceSettings.isConfigured || CommandLine.arguments.contains("--request-permissions")
            || CommandLine.arguments.contains("--permissions-only") {
            manager = CBCentralManager(delegate: self, queue: WandInputLane.shared.bluetoothCallbacks)
        }
        if isSense { connect() }
        heartbeat = WandRunLoop.commonTimer(interval: 5, repeats: true) { [weak self] _ in
            guard let self else { return }
            self.refreshUpdateWork()
            let trusted = AXIsProcessTrusted()
            if self.lastTrusted != trusted { self.lastTrusted = trusted; log("ACCESSIBILITY", trusted); self.status() }
            self.recording.refresh()
            self.recordingFire.refresh(recording: self.recording.isRecording)
            self.refreshFeatureFlags()
            self.requestBattery()
            self.status()
            if !self.ready && (self.isSense || (self.manager?.state == .poweredOn && self.device == nil)) { self.connect() }
            self.readActionRequest()
            self.readSettingsRequest()
            self.readFirmwareUpdateRequest()
        }
        startActionRequests()
        refreshUpdateWork()
        startGuide()
        // One presentation tick: no extra sensor polling, input buffer or pointer timer.
        experiment.onChange = { [weak self] in self?.refreshManualClickExperiment() }
        experimentTimer=WandRunLoop.commonTimer(interval:1,repeats:true){[weak self] _ in
            guard let self else{return}
            let now=ProcessInfo.processInfo.systemUptime
            let online=self.ready && !self.restoring && !self.senseUpdate.flow.busy && !self.senseUpdate.preparation.busy
            // Also recover when no motion frames can arrive (first calibration).
            if online && !self.actionPause.paused {self.clearMissingHUD(now:now)}
            self.experiment.tick(now:now,maySend:online && !self.heldScroll.active && !self.senseRoleRouter.hasHeldControls && !self.deskCalibration.sampling,
                send:{self.senseLink?.send($0)})
            if let info=self.senseInfo,let firmware=info.update.firmwareNumber {
                self.experiment.compareBattery(board:info.id,firmware:Int(firmware),now:now,
                    measured:self.senseUpdate.batteryStamp,mV:self.senseUpdate.batteryMillivolts,
                    eligible:online && self.senseTransport == .bluetooth && !self.senseUpdate.charging &&
                        !self.deskSleep.sleeping && !self.actionPause.paused && !self.deskCalibration.sampling)
            }
        }
        status()
    }
    func restoreKnownCalibration() {
        guard let id=calibrationKey,
              let value=WandCalibrationStore.read(calibrationURL(for:id),device:id),let json=value.json else{return}
        queue("if(global.wandState&&!global.wandState().calibrated&&typeof global.restoreWandCalibration==='function')global.restoreWandCalibration("+json+");")
        log("KNOWN_CALIBRATION_RESTORE_REQUESTED")
    }
    func rememberCalibration(_ line:String) {
        guard let id=calibrationKey,let marker=line.range(of:"WAND_CALIBRATED "),
              let data=String(line[marker.upperBound...]).trimmingCharacters(in:.whitespacesAndNewlines).data(using:.utf8),
              let value=try? JSONDecoder().decode(WandCalibration.self,from:data),value.valid else{return}
        let raw=SIMD3(value.x,value.y,value.z)
        let previous=motionFilter.orientation.senseZero
        if isSense {motionFilter.orientation.senseZero=raw}
        defer {if isSense {status()}}
        if isSense {deskCalibrationSaved=false;calibrationSavedAt=nil}
        do {
            try WandCalibrationStore.write(value,to:calibrationURL(for:id),device:id)
            if isSense {deskCalibrationSaved=true;calibrationSavedAt=Date().timeIntervalSince1970}
            log("KNOWN_CALIBRATION_SAVED")
        }
        catch {log("KNOWN_CALIBRATION_SAVE_FAILED",error.localizedDescription)}
        // Ethan trusts the desk check. Acknowledge every result even when he
        // hides “Wand calibrated”, so Debug still reports unsaved readings.
        if isSense, deskCalibration.acknowledge(raw,previous:previous,saved:deskCalibrationSaved),
           debugControlFlags[.calibrationNotice] == true {
            calibrationFeedback.showCalibration()
        }
    }
    func checkPowerPolicy() {
        // Checking first matters even if the source guards its own version:
        // parsing the whole skipped function body can exhaust a warm Puck.
        powerPolicyReady=false
        queue("if(global.WAND_POWER_POLICY_VERSION===4&&typeof global.wandEnterDeepStandby==='function'&&global.wandPowerWatches&&global.wandPowerWatches.length===3)print('WAND_POWER_POLICY_READY');else print('WAND_POWER_POLICY_NEEDED');")
    }
    func loadPowerPolicy() {
        guard let url=Bundle.main.url(forResource:"wand-power-policy",withExtension:"js"),
              let source=try? String(contentsOf:url,encoding:.utf8) else{return}
        powerPolicyReady=false;loadingPowerPolicy=true
        for line in source.split(separator:"\n") where !line.trimmingCharacters(in:.whitespaces).hasPrefix("//") {queue(String(line))}
    }
    func syncRecordingLight() {
        guard ready,!restoring else{return}
        queue("setWandRecording("+(recording.isRecording ? "true":"false")+");")
    }
    func recordingChanged(_ active:Bool) {
        circling.cancel()
        // Ethan (2026-11-01): speech must preserve his current mouse-follow
        // choice. This is a light/status transition, not a pointer-mode change:
        // do not cancel movement, a held drag, stillness, rest memory or a
        // screenshot's first-tap snapshot. Stopping speech changes none either.
        if buttonCheck.active && buttonCheck.tick(now:ProcessInfo.processInfo.systemUptime,recording:active) {
            restoreAfterButtonCheck()
        }
        log("RECORDING_STATE",active);syncRecordingLight();status()
    }
    /// The device's own follow report (`@FOLLOW`).
    func deviceFollowChanged(_ requested:Bool) {
        let on=requested && pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime)
        if requested && !on {queue("setMouseFollow(false);")}
        guard !recordingPointerPaused,!screenshot.ownsPointer else{return}
        if dwell.following != on {invalidatePointerMotion()}
        if on {restDetection.pointerActivated()}else{restDetection.pointerStopped();flickScroll.reset();flickAnchor=nil;setCircleLight(false)}
        dwell.follow(on);scheduleDwell()
    }
    func manualPointerDuringRecording() {
        // Manual mouse-button input wins over automatic speech-time restoration,
        // including a later explicit switch off. Never stop Agent Flow here.
        recordingPointerPaused=false;recordingRestoreFollow=nil
        restFollow.manualChoice()
    }
    // Opt-in, local-only flag. A missing or invalid file restores the original
    // axes. Read off the motion path so pointer delivery never waits for disk.
    /// Apply only the independent processing flags when a Sense reconnects;
    /// do not refresh click ownership before its virtual program boots. — GPT-6.1 Sol
    func refreshPointerTrials(_ saved: [String:Any]? = nil) {
        let saved=saved ?? options.read()
        trailMix = WandTrailMix(rawValue: saved[WandSetting.trailMix.rawValue] as? Int ?? WandTrailMix().rawValue)
        trailMix.configureLooks(from: saved, settings: settings)
        if let length=saved[WandSetting.trailLength.rawValue] as? Int, WandTrailMix.lengthRange.contains(length) {
            trailMix.length=length
        }
        screenshotLineColor=WandLineColour(rawValue:saved[WandSetting.screenshotLineColor.rawValue] as? Int ?? 0)?.rawValue ?? WandLineColour.cyan.rawValue
        let aim = saved[WandSetting.hudAimSensitivity.rawValue] as? Int
        hudAimSensitivity = aim.flatMap { WandPointerSensitivity.percentRange.contains($0) ? $0 : nil } ?? WandSetting.standardHUDAim
        let peak = saved[WandSetting.recordingBrightness.rawValue] as? Int
        let brightness = peak.flatMap { WandRecordingLight.range.contains($0) ? $0 : nil } ?? WandRecordingLight.defaultPeak
        if brightness != recordingBrightness {
            recordingBrightness = brightness
            senseVirtual?.setRecordingBrightness(brightness)
        }
        let oldMotion=debugControlFlags[.wandAnimations]
        let oldExit=debugControlFlags[.writingDoubleClickExit]
        let oldMeter=debugControlFlags[.recordingLevel]
        let oldActivity=debugControlFlags[.activityPulses]
        let oldCircle=debugControlFlags[.circleScreenshot]
        for setting:WandSetting in [.swapBottomKeys,.verticalInversion,.touchRecenter,.touchLight,.layeredRecording,.hudRightClick,
            .screenshotTripleClick,.nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll,.finePageScroll,.circleScreenshot,.movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .debugShortcut, .appGestures, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours,.parkedHUDTouch,.pointerDuringHUD,.sustainedScroll,.fractionalPointer,.longGapProtection,.buttonJoltGuard,.dropJoltGuard,.resumeHUDSelection] {
            debugControlFlags[setting]=settings.sessionFlag(setting,otherwise:saved[setting.rawValue] as? Bool ?? setting.defaultFlag)
        }
        if oldMotion != debugControlFlags[.wandAnimations] {
            let enabled = animationsEnabled
            DispatchQueue.main.async { receiverApplication.setAnimations(enabled) }
        }
        if oldExit != debugControlFlags[.writingDoubleClickExit] {
            writingButtons.cancelExit()
            handwriting?.showExitHint(debugControlFlags[.writingDoubleClickExit] == true)
        }
        writingHistory.configure(isSense && debugControlFlags[.writingHistory] == true,
                                 secondReader: debugControlFlags[.localInkReader] == true)
        circling.configure(enabled:debugControlFlags[.agentFlowCircling] == true,
                           version:settings.sessionNumber(.circlingVersion,otherwise:0))
        if oldMeter == true && debugControlFlags[.recordingLevel] != true { senseVirtual?.clearRecordingLevel() }
        if oldActivity==true && debugControlFlags[.activityPulses] != true {
            senseVirtual?.setPulseRate(voice:true,rate:0)
            senseVirtual?.setPulseRate(voice:false,rate:0)
        }
        let oldSwap=senseRoleRouter.hasSwappedControls
        senseRoleRouter.hasSwappedControls=debugControlFlags[.swapBottomKeys] == true
        // Repaint the labels without reporting a visibility change from the
        // main thread into input-owned settings. Found and fixed by GPT-6.3 Astra.
        if oldSwap != senseRoleRouter.hasSwappedControls || oldCircle != debugControlFlags[.circleScreenshot] {guide?.refreshVisibleContent()}
        pointerInputPolicy.hasVerticalInversion=debugControlFlags[.verticalInversion] == true
        hasTouchRecenter=debugControlFlags[.touchRecenter] == true
        hasBetterDoubleTap=debugControlFlags[.betterDoubleTap] == true
        let taps = settings.sessionNumber(.touchTapVersion,otherwise:0)
        touchRecenter.ignoreMovingTouches = hasBetterDoubleTap && taps != 1
        // Ethan wants the original timing back. Latest (V7) only exempts two
        // deliberate sweeps the same way. Keep V6's pointer changes in V6.
        touchRecenter.allowTapRebound = hasBetterDoubleTap && (3...6).contains(taps)
        touchRecenter.recognizesTapPair = hasBetterDoubleTap && (4...6).contains(taps)
        touchRecenter.acceptsLargerKnocks = hasBetterDoubleTap && (5...6).contains(taps)
        touchRecenter.judgesDirection = hasBetterDoubleTap && taps == 6
        touchRecenter.requiresMatchingSweeps = hasBetterDoubleTap && taps == 0
        if WandTrailTiming.detailed {
            touchRecenter.rejectedTap = { reason in log("TOUCH_RECENTER_REJECT",reason) }
        }
        // Read only from this Receiver session. Always write zero on
        // reset as well as startup, even for a switch that is currently off.
        // Switching a flag never chooses a historical implementation.
        let previousDwell=dwell.autoClickVersion
        motionFilter.hasFreeAimCorrections=debugControlFlags[.freeAimCorrections] == true
        motionFilter.hasSlowAimRecovery=debugControlFlags[.slowAimRecovery] == true
        motionFilter.stillnessVersion=settings.sessionNumber(.stillnessVersion,otherwise:0)
        let aimVersion=settings.sessionNumber(.freeAimVersion,otherwise:0)
        motionFilter.freeAimVersion=(1...3).contains(aimVersion) ? aimVersion : 4
        motionFilter.filteringVersion=settings.sessionNumber(.filteringVersion,otherwise:0)
        motionFilter.orientation.upwardAimVersion=settings.sessionNumber(.upwardAimVersion,otherwise:0)
        pointerInputPolicy.jolts.releaseVersion=settings.sessionNumber(.releaseVersion,otherwise:0)
        heldScroll.earlyScrollVersion=settings.sessionNumber(.earlyScrollVersion,otherwise:0)
        heldScroll.sustained.nativeCurveVersion=settings.sessionNumber(.nativeCurveVersion,otherwise:0)
        motionFilter.clickVersion=settings.sessionNumber(.clickVersion,otherwise:0)
        heldScroll.sustained.brakeVersion=settings.sessionNumber(.brakeVersion,otherwise:0)
        heldScroll.sustained.relativeBrakeVersion=settings.sessionNumber(.relativeBrakeVersion,otherwise:0)
        dwell.autoClickVersion=settings.sessionNumber(.autoClickVersion,otherwise:0)
        heldScroll.sustained.smoothPageVersion=settings.sessionNumber(.smoothPageVersion,otherwise:0)
        heldScroll.resizeVersion=settings.sessionNumber(.resizeVersion,otherwise:0)
        heldScroll.notificationVersion=settings.sessionNumber(.notificationVersion,otherwise:0)
        heldScroll.finePageVersion=settings.sessionNumber(.finePageVersion,otherwise:0)
        shortcutVersion=settings.sessionNumber(.shortcutVersion,otherwise:0)
        activityVersion=settings.sessionNumber(.activityVersion,otherwise:0)
        controls.selectionLight = activityVersion == 0 && debugControlFlags[.activityPulses] == true
        touchLightVersion=settings.sessionNumber(.touchLightVersion,otherwise:0)
        circleOverlay.rainbowVersion=settings.sessionNumber(.rainbowVersion,otherwise:0)
        if previousDwell != dwell.autoClickVersion {scheduleDwell()}
        if let virtual=senseVirtual, pointerInputPolicy.requiresTouch {
            virtual.setLayeredRecording(debugControlFlags[.layeredRecording] == true)
            virtual.configureActivity(enabled:debugControlFlags[.activityPulses] == true,version:activityVersion)
            virtual.touchLightVersion=touchLightVersion
            virtual.touchLightEnabled = debugControlFlags[.touchLight] == true
            virtual.showTouch(pointerInputPolicy.isTouching(at:ProcessInfo.processInfo.systemUptime))
        }
        // Ethan kept closed-HUD right-click. Counting taps replaces it only
        // for a deliberate Debug trial, never on an upgrade or reset.
        let useTapCount = settings.sessionNumber(.hudTapVersion, otherwise: 0) == 1
        let tapShortcut = debugControlFlags[.hudRightClick] == true
        if useTapCount != hasHUDAppTaps || tapShortcut != hasHUDRightClick { cancelHUDAppTaps() }
        hasHUDRightClick = tapShortcut
        hasHUDAppTaps = useTapCount
        let shortcut=debugControlFlags[.screenshotTripleClick] == true
        if shortcut != hasScreenshotTripleClick {nativeClicks.cancel();tripleClick.cancel()}
        hasScreenshotTripleClick=shortcut
        let compare=settings.sessionFlag(.op1Aim,otherwise:WandSetting.op1Aim.defaultFlag)
        debugControlFlags[.op1Aim]=compare
        if compare && senseRoleRouter.hasReplacementKeys {
            if op1Aim == nil {
                let previous=senseRoleRouter.firmware < WandSenseControlRoles.directFirmware
                op1Aim=WandClickAim(legacyContacts:previous ? WandSenseControlRoles.previousContacts:nil)
                if !actionPause.paused { aimFeedback.showClickAim("Click test on · Click once to measure") }
            }
        } else if op1Aim != nil {op1Aim=nil;aimFeedback.dismiss()}
        debugControlFlags[.automaticCalibration]=settings.sessionFlag(.automaticCalibration,otherwise:WandSetting.automaticCalibration.defaultFlag)
        if !usesDeskCalibration { cancelDeskCalibration() }
        hasNativeTripleClick=settings.sessionFlag(.nativeTripleClick,otherwise:WandSetting.nativeTripleClick.defaultFlag)
        debugControlFlags[.nativeTripleClick]=hasNativeTripleClick
        nativeClicks.onPadDoubleClick=settings.sessionFlag(.onPadDoubleClick,otherwise:WandSetting.onPadDoubleClick.defaultFlag)
        let padVersion=settings.sessionNumber(.padClickVersion,otherwise:0)
        nativeClicks.guardPressJolt=padVersion != 1
        nativeClicks.settlePressJump=padVersion==0 || padVersion>=3
        debugControlFlags[.onPadDoubleClick]=nativeClicks.onPadDoubleClick
        hasPadFreeDoubleClick=settings.sessionFlag(.padFreeDoubleClick,otherwise:WandSetting.padFreeDoubleClick.defaultFlag)
        debugControlFlags[.padFreeDoubleClick]=hasPadFreeDoubleClick
        debugControlFlags[.singleHoldResize]=settings.sessionFlag(.singleHoldResize,otherwise:WandSetting.singleHoldResize.defaultFlag)
        func enabledForTouchWand(_ setting:WandSetting)->Bool {
            let selected=settings.sessionFlag(setting,otherwise:setting.defaultFlag)
            debugControlFlags[setting]=selected
            return !senseRoleRouter.hasReplacementKeys || selected
        }
        holdOptions = .init(header:enabledForTouchWand(.headerDrag),controls:enabledForTouchWand(.controlDrag),
                            notifications:enabledForTouchWand(.notificationDrag),beam:enabledForTouchWand(.debugBeamDrag),
                            swipeBanners:senseRoleRouter.hasReplacementKeys,
                            wholeTrack:senseRoleRouter.hasReplacementKeys && settings.sessionNumber(.controlDragVersion,otherwise:0)==0)
        heldScroll.hasEarlyRecognition=enabledForTouchWand(.earlyScroll)
        debugControlFlags[.scrollBrake]=settings.sessionFlag(.scrollBrake,otherwise:WandSetting.scrollBrake.defaultFlag)
        heldScroll.hasScrollBrake=senseRoleRouter.hasReplacementKeys && debugControlFlags[.scrollBrake] == true
        debugControlFlags[.directScrolling]=settings.sessionFlag(.directScrolling,otherwise:WandSetting.directScrolling.defaultFlag)
        heldScroll.hasDirectScrolling=senseRoleRouter.hasReplacementKeys && debugControlFlags[.directScrolling] == true
        motionFilter.orientation.hasElevationGain=enabledForTouchWand(.elevationGain)
        heldScroll.hasScrollDirectionLock=senseRoleRouter.hasReplacementKeys && debugControlFlags[.scrollDirectionLock] == true
        heldScroll.hasNativeScrollCurve=senseRoleRouter.hasReplacementKeys && debugControlFlags[.nativeScrollCurve] == true
        heldScroll.hasSmoothPageScroll=senseRoleRouter.hasReplacementKeys && debugControlFlags[.smoothPageScroll] == true
        // Ethan wants smaller steps in Codex without switching to Smooth
        // scrolling, which would also disable his brake. — GPT-6.3 Astra
        heldScroll.editorHistoryEnabled=senseRoleRouter.hasReplacementKeys && debugControlFlags[.editorHistory] == true
        heldScroll.pageRampVersion=settings.sessionNumber(.pageRampVersion,otherwise:0)
        heldScroll.hasPageRamp=senseRoleRouter.hasReplacementKeys && debugControlFlags[.pageRamp] == true
        heldScroll.hasFinePageScroll=senseRoleRouter.hasReplacementKeys && debugControlFlags[.finePageScroll] == true
        if screenshot.isTracing && debugControlFlags[.circleScreenshot] != true {
            endScreenshot(reason:"circle disabled",contextActive:false)
        }
        heldScroll.clickAtPress = debugControlFlags[.clickAtPress] == true
        refreshTrail()
        heldScroll.hasRelativeBrake = debugControlFlags[.relativeScrollBrake] == true
        controls.resumesAfterAdjustment=isSense && pointerInputPolicy.requiresTouch && debugControlFlags[.resumeHUDSelection] == true
        if !controls.resumesAfterAdjustment {pointerInputPolicy.resumesSelection=false}
        let pauseAim = debugControlFlags[.pauseHUDOnTouch] == true
        let pauseReview = debugControlFlags[.pauseReviewOnTouch] == true
        if pointerInputPolicy.pauseHUDOnTouch != pauseAim && hudSession {
            navStream.suspend();moveStream.suspend();legacyHUDStream.suspend()
        }
        if pointerInputPolicy.pauseReviewOnTouch != pauseReview && wandShortcutMode != nil && !wandShortcutCircle.useAxisGestures {
            navStream.suspend();wandShortcutCircle.reset()
        }
        pointerInputPolicy.pauseHUDOnTouch=pauseAim
        pointerInputPolicy.pauseReviewOnTouch=pauseReview
        pointerInputPolicy.touchAfterRelease=debugControlFlags[.parkedHUDTouch] == true
        hasPointerDuringHUD=debugControlFlags[.pointerDuringHUD] == true
        hasSustainedScrolling=debugControlFlags[.sustainedScroll] == true
        motionFilter.hasFractionalPointer=debugControlFlags[.fractionalPointer] == true
        pointerInputPolicy.jolts.enabled=isSense && pointerInputPolicy.requiresTouch && debugControlFlags[.dropJoltGuard] == true
        motionFilter.hasButtonJoltGuard=debugControlFlags[.buttonJoltGuard] == true
        motionFilter.hasLongGapProtection=debugControlFlags[.longGapProtection] == true
        let savedStep=saved["maximumPointerStepMilliseconds"] as? Int ?? 25
        let step=settings.sessionNumber(.maximumPointerStepMilliseconds,otherwise:(1...50).contains(savedStep) ? savedStep:25)
        motionFilter.maximumPointerStep=Double(step)/1000
        if let virtual=senseVirtual {
            virtual.send("global.wandHasButtonJoltGuard="+(debugControlFlags[.buttonJoltGuard] == true ? "true":"false")+";if(!global.wandHasButtonJoltGuard)global.wandSettleUntil=0;")
        }
        let smoothing=settings.sessionFlag(.pointerSmoothing, otherwise: saved["pointerSmoothing"] as? Bool ?? WandSetting.pointerSmoothing.defaultFlag)
        hasNativeDragging=settings.sessionFlag(.nativeDragging, otherwise: saved["nativeDragging"] as? Bool ?? true)
        hasHeldScrolling=settings.sessionFlag(.heldScrolling, otherwise: saved["heldScrolling"] as? Bool ?? true)
        motionFilter.hasPointerAcceleration=settings.sessionFlag(.pointerAcceleration, otherwise: saved["pointerAcceleration"] as? Bool ?? true)
        motionFilter.hasLandingAim = isSense && debugControlFlags[.landingAim] == true
        heldScroll.sustained.hasSmoothing=settings.sessionFlag(.heldScrollSmoothing, otherwise: saved["heldScrollSmoothing"] as? Bool ?? WandSetting.heldScrollSmoothing.defaultFlag)
        let touch=settings.sessionFlag(.touchToMove, otherwise: saved["touchToMove"] as? Bool ?? true)
        if pointerInputPolicy.touchGateEnabled != touch {
            pointerInputPolicy.touchGateEnabled=touch;appliedSenseTouch=nil
            refreshSenseTouchFollowing()
        }
        let stillness=settings.sessionFlag(.holdingStillDetection, otherwise: saved["holdingStillDetection"] as? Bool ?? WandSetting.holdingStillDetection.defaultFlag)
        debugControlFlags[.screenshotPreview]=settings.sessionFlag(.screenshotPreview,otherwise:WandSetting.screenshotPreview.defaultFlag)
        debugControlFlags[.screenshotCursor]=settings.sessionFlag(.screenshotCursor,otherwise:WandSetting.screenshotCursor.defaultFlag)
        hasTouchGatedHUDAim=settings.sessionFlag(.touchToAimHUD, otherwise: saved["touchToAimHUD"] as? Bool ?? true)
        // Explicit session trial only. Leave the other selections intact so
        // switching off playback restores the previous output mode immediately.
        let playback=settings.sessionFlag(.pointerPlayback,otherwise:false)
        if hasPointerPlayback != playback {
            cancelPointerCatchup();cancelPointerInterpolation()
            hasPointerPlayback=playback
        }
        debugControlFlags[.pointerPlayback]=playback
        debugControlFlags[.rainbowScreenshot]=settings.sessionFlag(.rainbowScreenshot,otherwise:saved[WandSetting.rainbowScreenshot.rawValue] as? Bool ?? WandSetting.rainbowScreenshot.defaultFlag)
        let catchup=settings.sessionFlag(.pointerCatchup, otherwise: saved["pointerCatchup"] as? Bool ?? WandSetting.pointerCatchup.defaultFlag)
        if hasPointerCatchup != catchup {cancelPointerCatchup();hasPointerCatchup=catchup}
        let interpolation=settings.sessionFlag(.pointerOutputInterpolation, otherwise: saved["pointerOutputInterpolation"] as? Bool ?? false)
        if hasPointerOutputInterpolation != interpolation {
            cancelPointerInterpolation();hasPointerOutputInterpolation=interpolation
        }
        if motionFilter.hasDirectPointerSmoothing != smoothing || motionFilter.hasDirectPointerStillnessRejection != stillness {
            cancelPointerInterpolation()
            motionFilter.hasDirectPointerSmoothing=smoothing
            motionFilter.hasDirectPointerStillnessRejection=stillness
            motionFilter.reset()
        }
    }
    func refreshFeatureFlags() {
        let saved=options.read()
        if isSense {
            batteryHistory.setEnabled(saved[WandSetting.batteryHistory.rawValue] as? Bool ?? WandSetting.batteryHistory.defaultFlag)
        }
        let enabled=settings.sessionFlag(.orientationCompensation, otherwise: saved["orientationCompensation"] as? Bool ?? false)
        refreshPointerTrials(saved)
        let selected=WandControlVersion.read(options.read()["controlVersion"])
        if controlVersion != selected {controlVersion=selected;heldSafetyTimer?.invalidate();heldSafetyTimer=nil;finishNativeScroll(cancelled:true);heldScroll.reset();heldScrollAnchor=nil;flickScroll.reset();flickAnchor=nil;performPointer(pointerRouter.cancelAll());setCircleLight(false);releaseButtons();motionFilter.reset();if ready {queue("global.wandHostHeldScroll="+(selected.usesHeldScroll || pointerInputPolicy.hasNativeMouseDrag ? "true":"false")+";")}}
        flickScrollChoice=settings.sessionFlag(.flickScroll, otherwise: saved["flickScroll"] as? Bool ?? false)
        let flick=selected == .pointerV1 && flickScrollChoice
        if flickScrollEnabled != flick {if flickScroll.active {setCircleLight(false);motionFilter.reset()};flickScrollEnabled=flick;flickScroll.reset();flickAnchor=nil}
        heldScrollDiagnostics=options.enabled("heldScrollDiagnostics")
        refreshManualClickExperiment()
        quietMouseHoldChoice=settings.sessionFlag(.quietMouseHold,otherwise:saved["quietMouseHold"] as? Bool ?? (pointerInputPolicy.requiresTouch ? false:manualClickExperiment))
        heldScroll.quietStopEnabled = !pointerInputPolicy.requiresTouch && quietMouseHoldChoice
        // Keep the saved "tuned" selection compatible. Sense uses the
        // light directional filter. The Puck retains its original maths.
        let hasFiltering=settings.sessionFlag(.pointerFiltering, otherwise: WandPointerPath.read(saved["sensePointer"],default:WandSetting.pointerFiltering.defaultFlag ? .tuned:.direct) == .tuned)
        let pointerPath:WandPointerPath = isSense ? (hasFiltering ? .tuned : .direct) : .tuned
        let senseFiltering=isSense && hasFiltering
        if motionFilter.path != pointerPath || motionFilter.hasSenseFiltering != senseFiltering {
            cancelPointerInterpolation()
            motionFilter.path=pointerPath;motionFilter.hasSenseFiltering=senseFiltering;motionFilter.reset();dwell.reset();scheduleDwell();log("POINTER_PATH",pointerPath.rawValue)
        }
        let reviewAxes=settings.sessionFlag(.reviewAxisGestures, otherwise: saved["reviewAxisGestures"] as? Bool ?? false)
        // Ethan's review circle follows the actual classifier, including every
        // touch, screenshot, mode and cancellation reset. It cannot send a step.
        if isSense && !reviewAxes && debugControlFlags[.reviewOutline] == true {
            wandShortcutCircle.onTurn = { [weak self] turn in
                guard let self else { return }
                self.reviewOutline.receive(self.wandShortcutMode == "changes" ? turn : nil)
            }
        } else {
            wandShortcutCircle.onTurn = nil
            reviewOutline.receive(nil)
        }
        if reviewAxisEnabled != reviewAxes {
            reviewTrace.record(.init(kind:"boundary",t:ProcessInfo.processInfo.systemUptime,
                                     reason:"axes changed",axisGestures:reviewAxes))
            reviewAxisEnabled=reviewAxes;wandShortcutCircle.useAxisGestures=reviewAxes;wandShortcutCircle.reset()
        }
        DispatchQueue.main.async { [weak self] in
            guard let self else{return}
            self.controlV1Menu?.state=selected == .pointerV1 ? .on : .off
            self.controlV2Menu?.state=selected == .scrollV2 ? .on : .off
            self.controlV3Menu?.state=selected == .sustainedV3 ? .on : .off
            self.flickMenuItem?.isEnabled=selected == .pointerV1
            self.flickMenuItem?.isHidden=selected.usesHeldScroll
            self.flickMenuItem?.state=flick ? .on : .off
            self.rotationMenuItem?.state=enabled ? .on : .off
            self.pointerFilterMenuItem?.state=pointerPath == .tuned ? .on : .off
            self.reviewAxisMenuItem?.state=reviewAxes ? .on : .off
        }
        let gyroRotation=settings.sessionFlag(.gyroRotation,otherwise:WandSetting.gyroRotation.defaultFlag)
        debugControlFlags[.gyroRotation]=gyroRotation
        motionFilter.orientation.hasGyroRotation=isSense && gyroRotation
        let upwardAim=settings.sessionFlag(.upwardAim,otherwise:WandSetting.upwardAim.defaultFlag)
        debugControlFlags[.upwardAim]=upwardAim
        motionFilter.orientation.hasUpwardAim=isSense && upwardAim
        motionFilter.orientation.strictGravity=isSense
        if motionFilter.orientationCompensation != enabled {
            motionFilter.orientationCompensation=enabled;motionFilter.reset()
            log("ORIENTATION_COMPENSATION",enabled)
        }
    }
    /// A checkbox request and the applied mode are separate while a physical
    /// hold/drag owns input. Release applies it promptly without stealing that
    /// gesture; the panel shows the previous mode until this boundary passes.
    func refreshManualClickExperiment() {
        // V1/Puck keep their original tap and automatic-click lifecycle. The
        // native manual tap/quiet hold owner exists only in ControlV2/V3.
        let supported=isSense && controlVersion.usesHeldScroll
        experiment.setManualClickSupport(supported,reason:isSense ? "Use Control V2 or V3 for Tap to click":"Tap to click needs a Sense wand")
        let manual=supported && settings.sessionFlag(.tapToClick, otherwise: experiment.manualClick)
        if manual != manualClickExperiment && !heldScroll.active && !pointerRouter.mouseButtonHeld && buttons==0 {
            manualClickExperiment=manual;dwell.reset();scheduleDwell()
            heldScroll.quietStopEnabled = !pointerInputPolicy.requiresTouch && settings.sessionFlag(.quietMouseHold, otherwise: pointerInputPolicy.requiresTouch ? false:manual || options.enabled("quietMouseHold"))
            if ready {queue("global.wandManualClickExperiment="+(manual ? "true":"false")+";")}
            log("MANUAL_CLICK_EXPERIMENT",manual)
        }
        experiment.setAppliedManualClick(manualClickExperiment)
    }
    func setupOptionsMenu() {
        guard Thread.isMainThread else { DispatchQueue.main.async { self.setupOptionsMenu() }; return }
        let item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        item.button?.image=NSImage(systemSymbolName:"wand.and.stars",accessibilityDescription:"Magic Wand")
        item.button?.image?.isTemplate=true
        item.button?.toolTip="Magic Wand"
        let menu=NSMenu(title:"Magic Wand")
        let version=Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "unknown"
        let title=NSMenuItem(title:"Magic Wand \(version)",action:#selector(showReceiverWindow),keyEquivalent:"");title.target=self;menu.addItem(title)
        let connection=NSMenuItem(title:"Connecting…",action:nil,keyEquivalent:"");connection.isEnabled=false;menu.addItem(connection);connectionMenuItem=connection
        menu.addItem(.separator())
        let guideItem=NSMenuItem(title:"Wand Guide",action:#selector(toggleGuide),keyEquivalent:"")
        guideItem.target=self;guideItem.toolTip="Show every wand control in a small panel at the top right."
        let settingsItem=NSMenuItem(title:"Settings…",action:#selector(showSettings),keyEquivalent:",")
        settingsItem.target=self;menu.addItem(settingsItem)
        menu.addItem(guideItem);guideMenuItem=guideItem
        let versions=NSMenu(title:"Control version")
        let v1=NSMenuItem(title:"V1 · Pointer",action:#selector(selectControlV1),keyEquivalent:"");v1.target=self;versions.addItem(v1);controlV1Menu=v1
        let v2=NSMenuItem(title:"V2 · Hold to scroll",action:#selector(selectControlV2),keyEquivalent:"");v2.target=self;versions.addItem(v2);controlV2Menu=v2
        let v3=NSMenuItem(title:"V3 · Hold to continue scrolling",action:#selector(selectControlV3),keyEquivalent:"");v3.target=self;versions.addItem(v3);controlV3Menu=v3
        let versionItem=NSMenuItem(title:"Control version",action:nil,keyEquivalent:"");versionItem.submenu=versions;menu.addItem(versionItem)
        let settings=NSMenu(title:"Options")
        let flick=NSMenuItem(title:"Flick to scroll",action:#selector(toggleFlickScroll),keyEquivalent:"")
        flick.target=self;flick.toolTip="In mouse mode, flick up then lower slowly to scroll up. No buttons needed."
        settings.addItem(flick);flickMenuItem=flick
        let rotation=NSMenuItem(title:"Rotation-independent controls",action:#selector(toggleRotation),keyEquivalent:"")
        rotation.target=self;rotation.toolTip="Keep mouse, HUD and scroll directions upright when you rotate the wand."
        settings.addItem(rotation);rotationMenuItem=rotation
        let pointer=NSMenuItem(title:"Pointer filtering",action:#selector(togglePointerFiltering),keyEquivalent:"")
        pointer.target=self;pointer.isHidden = !isSense
        pointer.toolTip="Puck smoothing, slack and slower speed for small movements. Off uses direct gyro movement."
        settings.addItem(pointer);pointerFilterMenuItem=pointer
        let reviewAxes=NSMenuItem(title:"Review with nods and shakes",action:#selector(toggleReviewAxes),keyEquivalent:"")
        reviewAxes.target=self
        reviewAxes.toolTip="Up/down goes next; side-to-side goes previous. Replaces review circles and flicks."
        settings.addItem(reviewAxes);reviewAxisMenuItem=reviewAxes
        let parent=NSMenuItem(title:"Options",action:nil,keyEquivalent:"");parent.submenu=settings;menu.addItem(parent)
        #if WAND_SPARKLE
        MainActor.assumeIsolated { WandAppUpdate.shared.addItems(to: menu) }
        #endif
        item.menu=menu;statusItem=item
    }
    func openDebugFromButtons(at now:Double) {
        DispatchQueue.main.async {
            // Never steal focus later if the main thread was stalled.
            guard ProcessInfo.processInfo.systemUptime-now<=WandSenseSession.liveGap,
                  let front=NSWorkspace.shared.frontmostApplication,
                  front.bundleIdentifier != "com.apple.loginwindow" else{return}
            receiverApplication.showDiagnosticsPane()
        }
    }
    @objc func showReceiverWindow() { receiverApplication.showWindow() }
    // The Options menu uses the Settings window's validation, saving and logs (changeSetting). — Claude Opus 5.5
    func selectControlVersion(_ version:WandControlVersion) {changeSetting(.controlVersion,.number(version.rawValue))}
    @objc func selectControlV1(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.selectControlV1()};return};selectControlVersion(.pointerV1)}
    @objc func selectControlV2(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.selectControlV2()};return};selectControlVersion(.scrollV2)}
    @objc func selectControlV3(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.selectControlV3()};return};selectControlVersion(.sustainedV3)}
    @objc func toggleFlickScroll(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.toggleFlickScroll()};return};changeSetting(.flickScroll,.flag(!flickScrollChoice))}
    @objc func toggleRotation(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.toggleRotation()};return};changeSetting(.orientationCompensation,.flag(!motionFilter.orientationCompensation))}
    @objc func togglePointerFiltering(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.togglePointerFiltering()};return};changeSetting(.pointerFiltering,.flag(motionFilter.path != .tuned))}
    @objc func toggleReviewAxes(){if !WandInputLane.shared.isCurrent {WandInputLane.shared.async {self.toggleReviewAxes()};return};changeSetting(.reviewAxisGestures,.flag(!reviewAxisEnabled))}
    // Developer maintenance uses the existing BLE owner, so diagnosis and small
    // device updates do not disconnect the user's working pointer. Only consume
    // a same-user regular file with private permissions; never follow symlinks.
    func maintenance() {
        guard !restoring,isSense ? senseVirtual != nil : device?.state == .connected && tx != nil else {log("MAINTENANCE_NOT_READY");return}
        let path=support.appendingPathComponent("maintenance.js").path
        let fd=open(path,O_RDONLY|O_NOFOLLOW)
        guard fd>=0 else{return}
        defer{close(fd)}
        var metadata=stat()
        guard fstat(fd,&metadata)==0, metadata.st_uid==geteuid(), metadata.st_mode & S_IFMT == S_IFREG,
              metadata.st_mode & 0o077 == 0, metadata.st_size>0,metadata.st_size<=32768 else{log("MAINTENANCE_REJECTED");return}
        var data=[UInt8](repeating:0,count:Int(metadata.st_size))
        let count=read(fd,&data,data.count)
        guard count==data.count,let command=String(bytes:data,encoding:.utf8) else{return}
        unlink(path);log("MAINTENANCE_QUEUED",count)
        let marker="// WAND_BRIDGE_UPDATE\n"
        if command.hasPrefix("// WAND_PATCH\n") {
            ready=false;loadingBridge=true;bridgeLoadFailed=false;status();deadline(seconds:60)
            // Quiet and pace each complete statement, as in the normal bridge loader.
            for line in command.dropFirst("// WAND_PATCH\n".count).split(separator:"\n") {queue(String(line))}
            queue("print('WAND_MODE_ROUTING_READY');")
        } else if command.hasPrefix(marker) {
            let code=String(command.dropFirst(marker.count))
            let previous=modeBridge
            let value=["runtime":runtimeVersion,"build":receiverBuild,"code":code]
            guard let encoded=try? JSONSerialization.data(withJSONObject:value) else{return}
            do {try encoded.write(to:bridgeCache,options:.atomic);try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:bridgeCache.path)}
            catch {log("BRIDGE_CACHE_FAILED",error);return}
            log("BRIDGE_CACHE_SAVED",bridgeRevision(code))
            if code != previous {loadModeBridge(code)}
        } else {queue(command)}
    }
    func refreshConnectionTitle(saveFailed:Bool?=nil) {
        guard let title=menuTitle.update(ready:ready,paused:actionPause.paused,saveFailed:saveFailed) else{return}
        DispatchQueue.main.async { [weak self] in self?.connectionMenuItem?.title=title }
    }
    // Ethan wants one switch for the artwork. Keep this out of trailAllowed:
    // Agent Flow uses that input safety check to recognise a screenshot.
    // Leave saved mixes, session trials and hand gestures intact.
    private var animationsEnabled: Bool { debugControlFlags[.wandAnimations] != false }
    private var trailAllowed: Bool {
        isSense && ready && !restoring && !actionPause.paused && !screenshotActive && !screenshot.ownsPointer && !deskSleep.sleeping
    }
    /// Agent Flow's switch puts the same fire at the Mac's own pointer. A Wand that is
    /// asleep, away or missing makes no difference. Every other rule still counts, and
    /// Magic Trail's own settings still decide how it looks. — Claude Opus 5.6
    private var desktopFire: Bool {
        animationsEnabled && recordingFire.burning && !actionPause.paused && !screenshotActive && !screenshot.ownsPointer
    }
    /// What Agent Flow's settings say when the fire can't show. The two oldest preview
    /// trails never had a recording fire.
    private var fireStatus: WandRecordingFire.Status {
        guard animationsEnabled,
              ![1, 2].contains(settings.sessionNumber(.pointerTrailVersion, otherwise: 0)) else { return .trailOff }
        if trailMix.recording == 0 { return .fireOff }
        return actionPause.paused ? .paused : .ready
    }

    private func refreshRecordingPreview() {
        let latest = settings.sessionNumber(.pointerTrailVersion, otherwise:0)
        recordingFire.offerPreview(debugControlFlags[.recordingPreview] == true &&
            fireStatus == .ready && (latest == 0 || latest >= 9))
    }

    func refreshTrail() {
        refreshRecordingPreview()
        let enabled = isSense && animationsEnabled
        let preview = settings.sessionNumber(.pointerTrailVersion, otherwise: 0)
        // Previews 1 and 2 have no recording fire, so Agent Flow has no use for them.
        let shows = enabled || (animationsEnabled && recordingFire.enabled && preview != 1 && preview != 2)
        controls.hudPreferences(aim: debugControlFlags[.customHUDAim] == true ? hudAimSensitivity : 100,
                                followUps: debugControlFlags[.keepFollowUpsOpen] == true,
                                colours: debugControlFlags[.hudColours] == true,
                                powder: enabled && (preview == 0 || preview >= 3) ? trailMix.hud : 0,
                                movable: isSense && debugControlFlags[.movableHUD] == true,
                                smooth: isSense && debugControlFlags[.smoothHUDSelection] == true,
                                nearestOnReach: !isSense || debugControlFlags[.nearestHUDSelection] == true,
                                animations: animationsEnabled,
                                transitions: debugControlFlags[.hudTransitions] == true,
                                backgrounds: isSense && debugControlFlags[.hudBackgrounds] == true,
                                calmScenes: isSense && debugControlFlags[.calmHUDScenes] == true,
                                natureTrail: debugControlFlags[.natureTrail] == true &&
                                    enabled && (WandTrailMix.offersLooks(preview) || (trailMix.hud > 0 && preview >= 10)))
        let selected: WandPointerTrail? = shows ? (preview == 1 ? singleTrail : preview == 2 ? travellingTrail : preview == 3 ? anchoredTrail : preview == 4 ? figureTrail : preview == 5 ? lapTrail : preview == 6 ? trail : preview == 7 ? elementTrail : preview == 8 ? selectionTrail : preview == 9 ? previousStoryTrail : storyTrail) : nil
        if WandPointerEffects.sink !== selected {
            WandPointerEffects.sink?.reset()
            WandPointerEffects.sink = selected
        }
        let dim = selected != nil && debugControlFlags[.bedtimeTrail] == true
        if !dim { bedtimeLevel = nil }
        bedtimeLight.setEnabled(dim)
        if let selected {
            let level = bedtimeLevel ?? 1
            DispatchQueue.main.async { selected.setBedtimeIntensity(level) }
        }
        refreshTrailPresence()
    }

    // “Set for this mode” follows the real controls, even during an
    // Agent Flow appearance preview or while the trail is hidden.
    var liveTrailMode: (hud: Bool, recording: Bool) {
        ((!desktopFire || trailAllowed) && (hudSession || context.isActive),
         recordingFire.enabled ? recordingFire.capturing : recording.isRecording)
    }

    private func refreshTrailPresence() {
        guard let active = WandPointerEffects.sink as? WandPointerTrail else {return}
        // Unknown contact is not a lift. Let even a stationary flame expire
        // if the board stops sending its normal touch heartbeat.
        let lifted = pointerInputPolicy.confirmedLift(at:ProcessInfo.processInfo.systemUptime)
        let until = lifted ? (pointerInputPolicy.touchedAt ?? 0) + WandPointerInputPolicy.touchLifetime : 0
        var mix = trailMix
        let preview = settings.sessionNumber(.pointerTrailVersion, otherwise: 0)
        // V10 already had the optional Metal scene, transitions and ivy.
        // Keep all three intact when comparing the two scroll styles.
        mix.elementScroll = preview == 0 || preview >= 11
        mix.windFlame = preview == 0 || preview >= 12
        mix.freshTrail = preview == 0 || preview >= 13
        mix.wildCasting = preview == 0 || preview >= 14
        mix.touchFlame = preview == 0 || preview >= 15
        mix.prominences = preview == 0 || preview >= 16
        mix.fallingIvy = preview == 0 || preview >= 16
        mix.keepChapter = preview == 0 || preview >= 16
        mix.loopCasting = preview == 0 || preview >= 17
        mix.touchGlint = preview == 0 || preview >= 18
        mix.configureRoamingTrail(version: preview)
        let film = settings.sessionNumber(.cinematicVersion, otherwise:0)
        if preview == 0 || preview >= 10 {
            // Ethan likes the Realivy trail even with the HUD border off.
            // Only earlier versions tie the moving leaves to the frame.
            mix.customLooks = WandTrailMix.offersLooks(preview)
            mix.configureSpells(version:film, enabled:debugControlFlags[.cinematicSpells] == true)
            mix.recordingEight = mix.evolvingSpells && debugControlFlags[.recordingEight] == true
            mix.natureTrail = mix.customLooks || debugControlFlags[.natureTrail] == true
            mix.trailTransitions = debugControlFlags[.trailTransitions] == true
        }
        // With the switch on, the fire follows Agent Flow's microphone, so a paused
        // recording has none. The lights and dashboard keep their own recording state.
        // Without a working Wand, an old touch or an open HUD can't hold the fire back.
        let desktop = desktopFire, allowed = trailAllowed
        let touching = (desktop || mix.touchFlame) ? allowed && pointerInputPolicy.isTouching(at:ProcessInfo.processInfo.systemUptime)
                               : pointerInputPolicy.touched == true
        let look = desktop && debugControlFlags[.recordingPreview] == true ? recordingFire.appearance : nil
        let real = liveTrailMode
        let lit = look.map { $0 == .fire } ?? real.recording
        let leaves = look.map { $0 == .nature } ?? real.hud
        active.configure(allowed:allowed, recording:lit,
                        touching:touching, mix:mix, liftedUntil:until,
                        hud:leaves, showStats:debugControlFlags[.spellStats] == true, desktop:desktop, previewing:look != nil)
    }

    func status() {
        refreshTrailPresence()
        recordingFire.report(fireStatus)
        refreshConnectionTitle()
        let traceState=reviewTrace.status
        let firmwareStatus: [String: Any] = isSense ? senseUpdateStatus : [:]
        let hardwareStatus = senseLink?.hardwareStatus ?? [:]
        let settingsState = settings.state
        var value: [String: Any] = ["pid": ProcessInfo.processInfo.processIdentifier, "connected": deviceConnected,
            // Ethan wants the actual running code versions beside the live inputs.
            "versions": ["receiver":Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "unknown", "build":receiverBuild, "controlCode":runtimeVersion],
            "device": isSense ? "sense" : "puck", "transport": senseTransport?.rawValue ?? (device?.state == .connected ? "Bluetooth" : ""),
            "senseHardware": hardwareStatus,
            "touchFollow": ["required":pointerInputPolicy.requiresTouch && pointerInputPolicy.touchGateEnabled,"hasTouchReading":pointerInputPolicy.touched != nil,"touched":pointerInputPolicy.touched ?? false,"allowsPointer":pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime),"hasVerticalInversion":pointerInputPolicy.hasVerticalInversion],
            "keyPositions":senseRoleRouter.layout?.positions ?? [:],
            "speechInputs": ["hasBottomRightD6":senseRoleRouter.speechPin == "D6","hasWireSpeech":!senseRoleRouter.hasReplacementKeys,
                "speechPin":senseRoleRouter.speechPin ?? (flexibleWiring ? "unassigned":"legacy"),"hudPin":senseRoleRouter.hudPin ?? (flexibleWiring ? "unassigned":"legacy")],
            "motionSensor": isSense ? (senseInfo?.motion ?? false) : true,
            "ready": ready, "options":["controlVersion":controlVersion.rawValue,"flickScroll":flickScrollEnabled,"quietMouseHold":heldScroll.quietStopEnabled,"reviewAxisGestures":reviewAxisEnabled,"orientationCompensation":motionFilter.orientationCompensation], "recording":recording.isRecording,"deskSleeping":deskSleep.sleeping, "lightMode":lightMode, "accessibility": AXIsProcessTrusted(), "bluetoothAuthorization": CBCentralManager.authorization.rawValue,
            "reviewTrace":traceState,
            "updateWork":["active":updateWork.active(at:Date().timeIntervalSince1970),"expiresAt":updateWork.expiresAt],
            // The debug pause's actual state; the dashboard only displays this.
            "actionsPaused":actionPause.paused,
            // The ordinary pointer conversion actually in use (WandPointerPath).
            "pointerPath":motionFilter.path.rawValue,
            "directPointerSmoothing":motionFilter.hasDirectPointerSmoothing,
            "pointerCatchup":hasPointerCatchup,"pointerCatchupCombined":pointerCatchupCombined,
            "pointerOutputInterpolation":hasPointerOutputInterpolation,
            "directPointerStillnessRejection":motionFilter.hasDirectPointerStillnessRejection,
            "touchToAimHUD":hasTouchGatedHUDAim,
            "nativeMouseDrag":pointerInputPolicy.hasNativeMouseDrag,
            "hasDoubleClickHoldScroll":pointerInputPolicy.hasNativeMouseDrag && !hasContextualMouseHold,
            "hasContextualMouseHold":hasContextualMouseHold,
            "inputExecution":["dedicated":WandInputLane.shared.isActive]]
        value["supportsAppGestures"] = controls.supportsAppGestures
        value["supportsEditorHistory"] = controls.supportsEditorHistory
        value["supportsHUDTaps"] = controls.supportsHUDTaps
        value["supportsHUDBackgrounds"] = controls.supportsHUDBackgrounds
        value["supportsCalmHUDScenes"] = controls.supportsCalmHUDScenes
        value["hudPicturesEnabled"] = controls.hudPicturesEnabled
        if let bedtimeLevel { value["bedtimeTrailPercent"] = Int((bedtimeLevel * 100).rounded()) }
        if let since=actionPause.since {value["actionsPausedAt"]=since.timeIntervalSince1970}
        if let result=testNotificationResult {value["testNotification"]=result}
        if let request=actionPause.lastRequest {value["actionsRequest"]=request}
        if let reason=actionPause.refusal {value["actionsRefusal"]=reason}
        value["buttonCheck"]=buttonCheckState
        if flexibleWiring {
            var pins=senseRoleRouter.layout?.positions ?? [:]
            pins["mouse"]=senseRoleRouter.layout?.mouse
            pins["touch"]=senseRoleRouter.layout?.touch
            value["wiring"]=pins
            if let pin=normallyOpenMouse,pin==senseRoleRouter.layout?.mouse {
                value["normallyOpenMouse"]=pin
                if let restMouse {value["restMouse"]=restMouse}
            }
        }
        if isSense,let picker=try? JSONEncoder().encode(wandPicker) {
            value["wandSelection"]=try? JSONSerialization.jsonObject(with:picker)
        }
        if let start=heldScroll.lastEarlyStart {value["earlyStart"]=start}
        if !resizeCounts.isEmpty {value["resizeCounts"]=resizeCounts}
        if let op1Aim {value["op1Aim"]=op1Aim.status}
        if let steady=motionFilter.orientation.steadyReading {value["steadyReading"]=steady}
        // The instruction panel's actual visibility; an agent's request id once applied.
        value["guideVisible"]=guide?.visible ?? false
        value["experiment"]=experiment.status
        // Why stop-to-click is blocked right now, and the HUD session behind it.
        value["clickGate"]=clickGate ?? "open"
        value["hudSession"]=hudSession
        value["writing"]=handwriting != nil
        if let request=guide?.lastRequest {value["guideRequest"]=request}
        // Everyday settings as applied, why any are unavailable, and an agent request's result.
        value["settings"]=settingsState.status
        value["pointerConfigurationGain"]=motionFilter.configuredPointerGain
        if isSense && ready && motionFilter.path == .direct {value["pointerIntervals"]=motionFilter.gapCounts}
        if isSense && ready && !actionPause.paused {
            value["pointerDelay"]=WandInputTiming.shared.delay(at:ProcessInfo.processInfo.systemUptime)
        }
        if let request=settings.lastRequest {value["settingsRequest"]=request.status}
        if isSense {
            value["batteryHistory"] = batteryHistory.status
            value["senseFirmwareUpdate"]=firmwareStatus
            let zero=motionFilter.orientation.senseZero
            var calibration:[String:Any]=["known":zero != nil,"saved":deskCalibrationSaved,"phase":deskCalibration.phase]
            if let motionNotice {calibration["motionNotice"]=motionNotice}
            if let zero,ready {
                calibration["zeroDps"]=deviceSettings.senseAxes.boardZero(zero)
                if deskCalibrationSaved,let calibrationSavedAt {calibration["savedAt"]=calibrationSavedAt}
            }
            value["deskCalibration"]=calibration
        }
        if isSense {
            if let reading=senseLink?.currentBattery {
                value["battery"]=["percent":reading.percent,"volts":reading.volts,
                                  "measuredAt":reading.measured.timeIntervalSince1970,"charging":reading.charging]
            }
        } else if let percent=batteryPercent,let volts=batteryVolts,let measured=batterySampleAt {
            value["battery"]=["percent":percent,"volts":volts,"measuredAt":measured.timeIntervalSince1970]
        }
        // Snapshot live state here; the bounded diagnostic owner compares and
        // publishes it without delaying input. Suggested by Gemini 4 Neon;
        // implemented by GPT-6.1 Sol. Keep settings actions on their native owner.
        diagnosticOutput.publish(value)
        settings.stateMayHaveChanged() // The Settings window refreshes on a later main turn.
        offerPowerIntroduction()
    }
    /// The Puck's own CR2032 voltage estimate, using the existing connection.
    /// Querying built-in functions adds no firmware helper or second BLE owner.
    func requestBattery() {
        guard !isSense,ready,!restoring,!deskSleep.deepSleeping,Date().timeIntervalSince(batteryRequested)>=60 else{return}
        batteryRequested=Date()
        queue("print('WAND_BATTERY '+JSON.stringify({percent:E.getBattery(),volts:NRF.getBattery()}));")
    }
    func handleBattery(_ payload:String) {
        guard let data=payload.data(using:.utf8),let v=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],
              let number=v["percent"] as? NSNumber,CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.rounded()==number.doubleValue,let volts=v["volts"] as? Double,
              let percent=Int(exactly:number.doubleValue),
              (0...100).contains(percent),volts.isFinite,(1...5).contains(volts) else{return}
        batteryPercent=percent;batteryVolts=volts;batterySampleAt=Date()
        log("BATTERY",percent,String(format:"%.3f",volts));status()
    }
    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManagerDidUpdateState(c) }; return }
        log("RADIO_STATE", c.state.rawValue)
        status()
        guard !isSense else { return } // The Sense link owns its own Bluetooth fallback.
        if c.state == .poweredOn { connect() }
        else { reset(); device = nil; status() }
    }
    func connect() {
        if isSense {
            guard !CommandLine.arguments.contains("--permissions-only"), AXIsProcessTrusted(), !restoring else { return }
            startSense(); return
        }
        guard !CommandLine.arguments.contains("--permissions-only"), deviceSettings.isConfigured, AXIsProcessTrusted(), !restoring, manager.state == .poweredOn, device == nil, !commands.isEmpty else { return }
        guard finishLegacyHandover() else { return }
        retry?.cancel(); manager.stopScan()
        if let target, let p = manager.retrievePeripherals(withIdentifiers: [target]).first { begin(p) }
        else { log("SCANNING_FOR_PUCK"); manager.scanForPeripherals(withServices: [uart]) }
    }
    func finishLegacyHandover() -> Bool {
        let file = support.appendingPathComponent("legacy-handover.json")
        guard let data = try? Data(contentsOf: file),
              let record = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let pid = record["pid"] as? Int32, let expected = record["executable"] as? String else { return true }
        var path = [CChar](repeating: 0, count: 4096)
        let length = proc_pidpath(pid, &path, UInt32(path.count))
        let actual = length > 0 ? String(cString: path) : ""
        guard actual == expected, URL(fileURLWithPath: actual).lastPathComponent == "wand-mac-receiver" else {
            try? FileManager.default.removeItem(at: file); log("LEGACY_HANDOVER_COMPLETE"); return true
        }
        if !legacySignaled {
            legacySignaled = true; log("STOPPING_LEGACY_RECEIVER", pid)
            if kill(pid, SIGTERM) != 0 { log("LEGACY_STOP_FAILED", errno) }
        }
        return false
    }
    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDiscover:p, advertisementData:advertisementData, rssi:RSSI) }; return }
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        guard p.identifier == target || deviceSettings.matches(name: name) else { return }
        c.stopScan(); begin(p)
    }
    func begin(_ p: CBPeripheral) {
        guard !restoring, device == nil else { return }
        device = p; p.delegate = self; manager.connect(p)
        log("CONNECTING", p.identifier); deadline(seconds: 30)
    }
    func deadline(seconds: Double) {
        generation += 1; let token = generation
        WandInputLane.shared.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self, self.generation == token, !self.ready, !self.restoring else { return }
            log("CONNECTION_TIMEOUT"); self.reconnect()
        }
    }
    func reset() {
        stopWriting(); writingButtons = WandWritingButtons()
        invalidatePointerMotion()
        powerPolicyReady=false;loadingPowerPolicy=false;batteryRequested=Date.distantPast
        reviewTrace.boundary("receiver reset",mode:wandShortcutMode)
        reviewExitTimer?.invalidate();reviewExitTimer=nil;reviewExitGesture.reset();hudButtonReviewExit=false
        heldSafetyTimer?.invalidate();heldSafetyTimer=nil;finishNativeScroll(cancelled:true);heldScroll.reset();heldScrollAnchor=nil
        flickScroll.reset();flickAnchor=nil
        sendReview(review.cancel());appMode=nil;reviewTimer?.invalidate();reviewTimer=nil;hudButtonLastRelease = -100;hudButtonDoubleConsumed=false
        wandShortcutMode=nil;wandShortcutCircle.reset()
        dwell.follow(false);dwellTimer?.invalidate();dwellTimer=nil
        probeTimer?.invalidate();probeTimer=nil;restDetection.reset(keepingReference:true);deskSleep.reset();restFollow.reset()
        recenterGesture.cancel();recenterSuppressButtons=false;performPointer(pointerRouter.cancelAll());setCircleLight(false)
        pendingRecenter?.invalidate();pendingRecenter=nil;tripleClick.cancel();clickFollowChoice=nil
        endScreenshot(reason:"receiver reset",contextActive:screenshotActive,forgetPress:true)
        lightMode="disconnected"
        hudSession=false;hudEntryPress=false
        finishScroll()
        controls.cancel(); hudActive = false; hudWatchdog?.invalidate(); hudWatchdog = nil
        generation += 1; hudButtonHold?.invalidate();hudButtonTap?.invalidate();hudButtonHold=nil;hudButtonTap=nil;hudButtonClosedTap=false;hudAppTaps=0;hudButtonOperating=false;pointerInHUD=false;hudButtonHeld=false;controls.persistent("dismiss");releaseButtons(); ready = false; tx = nil; chunks = []; input = ""; writing = false; configuring = false; uartPaused = false
    }
    func reconnect() {
        if isSense { senseLink?.drop("receiver deadline"); endSenseSession(); return }
        if let p = device { manager.cancelPeripheralConnection(p) }
        reset(); device = nil; status()
        retry?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.connect() }; retry = item
        // Button-wake standby must be ready to reconnect promptly; active
        // movement timing is unchanged.
        WandInputLane.shared.asyncAfter(deadline: .now() + (standbyResume == nil ? 3 : 0.2), execute: item)
    }
    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didConnect:p) }; return }
        guard device === p, !restoring else { c.cancelPeripheralConnection(p); return }
        loadingRuntime=false;bridgeLoadFailed=false;log("CONNECTED_TO_PUCK"); deadline(seconds: 60); status(); p.discoverServices([uart])
    }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didFailToConnect:p, error:error) }; return }
        guard device === p else { return }; log("CONNECT_FAILED", error?.localizedDescription ?? "unknown"); reconnect()
    }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDisconnectPeripheral:p, error:error) }; return }
        guard device === p else { return }; log("DISCONNECTED", error?.localizedDescription ?? "cleanly")
        if restoring { exitReceiver() }; reconnect()
    }
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didDiscoverServices:error) }; return }
        guard device === p else { return }
        guard error == nil, let s = p.services?.first(where: { $0.uuid == uart }) else { log("UART_UNAVAILABLE"); reconnect(); return }
        p.discoverCharacteristics([CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"), CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E")], for: s)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didDiscoverCharacteristicsFor:s, error:error) }; return }
        guard device === p else { return }
        guard error == nil else { reconnect(); return }
        for c in s.characteristics ?? [] {
            if c.uuid.uuidString.hasPrefix("6E400002") { tx = c }
            if c.uuid.uuidString.hasPrefix("6E400003") { p.setNotifyValue(true, for: c) }
        }
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didUpdateNotificationStateFor:c, error:error) }; return }
        guard device === p else { return }
        guard error == nil, c.isNotifying else { log("NOTIFY_FAILED"); reconnect(); return }
        guard !configuring else { return }; configuring = true
        let acknowledged=p.maximumWriteValueLength(for:.withResponse)
        let unacknowledged=p.maximumWriteValueLength(for:.withoutResponse)
        log("UART_WRITE_LIMIT",WandUART.payloadLimit(acknowledged:acknowledged,unacknowledged:unacknowledged),"acknowledged",acknowledged,"unacknowledged",unacknowledged)
        // One-shot local recovery: start from saved flash before loading a bridge.
        // A fresh connection is needed when memory exhaustion left UART XOFF stuck.
        let resetPath=support.appendingPathComponent("reload-on-connect").path
        var resetInfo=stat()
        if lstat(resetPath,&resetInfo)==0,resetInfo.st_uid==geteuid(),
           resetInfo.st_mode & S_IFMT == S_IFREG,resetInfo.st_mode & 0o077 == 0 {
            unlink(resetPath);log("RELOADING_SAVED_PROGRAM")
            queue("\u{03}\u{03}\n\u{10}load();")
            WandInputLane.shared.asyncAfter(deadline:.now()+2){[weak self] in
                guard let self,self.device === p,!self.ready,!self.restoring else{return}
                self.reconnect()
            }
            return
        }
        startRuntimeHandshake()
    }
    /// Extraction of the existing Puck runtime handshake, unchanged, shared by
    /// the Puck connection and the Sense profile's virtual Puck.
    func startRuntimeHandshake() {
        log("CHECKING_RUNTIME", runtimeVersion)
        let handshake = "if(global.WAND_RUNTIME_VERSION===\"" + runtimeVersion + "\"){if(!global.wandBridgeOriginalSend)global.wandBridgeOriginalSend=mouse.send;mouse.send=function(x,y,b,cb){Bluetooth.println(\"@WAND \"+x+\",\"+y+\",\"+b);if(cb)cb();};if(!connected)onConnect();print(\"WAND_BRIDGE_READY\");}else print(\"WAND_NEEDS_CONFIG\");"
        // An interrupted prior UART write can leave a partial REPL expression.
        // Cancel only that input before the handshake; keep saved code and calibration.
        // Loading blinks orange until ready; an older saved program shows steady orange.
        queue("\u{03}\u{03}\n\u{10}global.WAND_UPDATING=true;if(typeof loadingLight==='function')loadingLight();else if(typeof writeLight==='function'){writeLight(LED1,0.45);writeLight(LED2,0.45);writeLight(LED3,0.45);}" )
        queue(handshake)
    }
    func queue(_ command: String) {
        // Sense profile: the same JS commands go to the canonical program on the Mac.
        if isSense { senseVirtual?.send(command); return }
        chunks += WandUART.packets(command,
            acknowledged:device?.maximumWriteValueLength(for:.withResponse) ?? 0,
            unacknowledged:device?.maximumWriteValueLength(for:.withoutResponse) ?? 0)
        sendNext()
    }
    func sendNext() {
        guard !writing, !uartPaused, let p = device, p.state == .connected, let characteristic = tx, !chunks.isEmpty else { return }
        writing = true; p.writeValue(chunks.removeFirst(), for: characteristic, type: .withResponse)
    }
    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didWriteValueFor:c, error:error) }; return }
        guard device === p else { return }
        if let error {writing=false;log("WRITE_FAILED",error.localizedDescription);reconnect();return}
        // A GATT acknowledgement precedes the Puck parsing a large code fragment.
        // Pace installation only: FIFO_FULL otherwise drops bytes inside functions.
        if !ready || loadingPowerPolicy {
            WandInputLane.shared.asyncAfter(deadline:.now()+0.01){[weak self] in
                guard let self,self.device === p,!self.restoring else{return}
                self.writing=false;self.sendNext()
            }
        } else {writing=false;sendNext()}
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didUpdateValueFor:c, error:error) }; return }
        guard device === p,error == nil,let bytes=c.value else{return}
        // Espruino sends XOFF while parsing code and XON when its UART can accept
        // more bytes. A BLE acknowledgement alone is not this permission.
        for byte in bytes {
            if byte==0x13 {uartPaused=true}
            else if byte==0x11 {uartPaused=false}
        }
        sendNext()
        guard let text=String(data:Data(bytes.filter{$0 != 0x11 && $0 != 0x13}),encoding:.utf8) else{return}
        receiveText(text)
    }
    /// Extraction of the existing Puck UART line handler, unchanged, so the
    /// Sense profile's virtual Puck output reaches exactly the same code.
    func receiveText(_ text:String,eventTimes:[Double]=[]) {
        // Keep fresh movement immediate. Ethan later requested net output for
        // overdue movement already present in the same transport delivery.
        // No new input queue, timer, history replay or fresh-input wait.
        let pointerEpochAtEntry=pointerMotionEpoch
        deliveryPoint=currentPointerOrigin()
        if let target=pointerCatchup.targetPoint {deliveryPoint=target}
        defer {deliveryPoint=nil;pointerCatchupSampleTime=nil}
        input += text.replacingOccurrences(of: "\r", with: "")
        if input.count > 16384 { input = String(input.suffix(4096)) }
        var eventIndex=0
        while let newline = input.firstIndex(of: "\n") {
            let line = String(input[..<newline]); input.removeSubrange(...newline)
            // Sense carries the frame's physical time through the UART hand-off.
            // Main-queue delay must not turn separate taps into a double click.
            let eventTime=eventIndex<eventTimes.count ? eventTimes[eventIndex] : ProcessInfo.processInfo.systemUptime
            eventIndex+=1
            pointerCatchupSampleTime=eventTimes.isEmpty ? nil:eventTime
            // Discrete controls keep their exact position and ordering.
            if ["@BOTTOM ","@MIDDLE ","@FOLLOW ","@ZERO ","@HUD ","@STT ","@WAND ","@POINTER_MODE","@SCROLL "].contains(where:line.contains) {flushPointerCatchup()}
            if line.contains("Error") || line.contains("OUT OF MEMORY") || line.contains("Uncaught") { log("DEVICE_ERROR", line) }
            // Source echo may contain the word Error. Only actual runtime failures
            // invalidate a bridge load; a later ready marker cannot hide one.
            if (loadingBridge || loadingRuntime) && (line.contains("Uncaught ") || line.contains("OUT OF MEMORY") || line == "WAND_UPDATE_FAILED" || line == ">WAND_UPDATE_FAILED") {
                bridgeLoadFailed=true;ready=false;lightMode="update";status()
            }

            if line == "WAND_NEEDS_CONFIG" || line == ">WAND_NEEDS_CONFIG" {
                guard !loadingRuntime else {continue}
                loadingRuntime=true;bridgeLoadFailed=false
                log("UPLOADING_RUNTIME", commands.count); for command in commands { queue(command) }
            }
            if line.hasPrefix("WAND_BRIDGE_READY") || line.hasPrefix(">WAND_BRIDGE_READY") {
                guard !bridgeLoadFailed else {log("RUNTIME_LOAD_REJECTED");continue}
                loadingRuntime=false
                queue("E.setFlags({pretokenise:1});global.wandDoubleClickSeconds="+String(min(0.3,NSEvent.doubleClickInterval))+";if(global.WAND_BRIDGE_REVISION==='"+bridgeRevision(modeBridge)+"'&&global.wandMotionReady!==false)print('WAND_MODE_ROUTING_READY');else print('WAND_PATCH_NEEDED');")
            }
            if line == "WAND_PATCH_NEEDED" || line == ">WAND_PATCH_NEEDED" {loadModeBridge()}
            if line == "WAND_MODE_ROUTING_READY" || line == ">WAND_MODE_ROUTING_READY" {
                guard !bridgeLoadFailed else {queue("global.WAND_UPDATING=true;global.wandMotionReady=false;updateLights();");log("BRIDGE_LOAD_REJECTED");continue}
                loadingBridge=false;loadingRuntime=false;ready=true;motionFilter.resetGapCounts();motionFilter.reset();rawLastArrival=0;rawLastSample=0;generation+=1;log("RUNTIME_READY");syncRecordingLight();status()
                restoreKnownCalibration();checkPowerPolicy();refreshManualClickExperiment()
                requestBattery()
                if let remembered=standbyResume {let resume=remembered;standbyResume=nil;queue("setMouseFollow("+(resume ? "true":"false")+");");dwell.follow(resume);log("DEEP_STANDBY_RESUMED",resume)}
                if context.isActive {hudSession=true;hudOpenedAt=ProcessInfo.processInfo.systemUptime}
                if let mode=selectedReviewMode {setWandShortcut(mode)}
                queue("global.wandShot=0;global.wandRawPointer=true;global.wandRawBias=undefined;global.wandRawActive=false;global.WAND_UPDATING=false;setHUDOpen("+(context.isActive ? "true":"false")+");updateLights();")
                queue("global.wandHostHeldScroll="+(controlVersion.usesHeldScroll || pointerInputPolicy.hasNativeMouseDrag ? "true":"false")+";global.wandManualClickExperiment="+(manualClickExperiment ? "true":"false")+";")
            }
            if line.hasPrefix("WAND_DIAG ") || line.hasPrefix(">WAND_DIAG ") || line.hasPrefix("WAND_CALLBACK_MATCH ") || line.hasPrefix(">WAND_CALLBACK_MATCH ") {log("DEVICE",line)}
            if line.hasPrefix("WAND_BATTERY ") || line.hasPrefix(">WAND_BATTERY "),let range=line.range(of:"WAND_BATTERY ") {handleBattery(String(line[range.upperBound...]))}
            if line.hasPrefix("WAND_BUTTON_STATE ") || line.hasPrefix(">WAND_BUTTON_STATE ") {log("DEVICE",line)}
            if let marker=line.range(of:"WAND_LIGHT_STATE ") {
                let payload=String(line[marker.upperBound...])
                let mode=String(payload.prefix{!$0.isWhitespace})
                if ["update","calibration","disconnected","sleep","scroll","app","mouse","hud","recording","idle"].contains(mode),
                   let first=payload.firstIndex(of:"["),let last=payload[first...].firstIndex(of:"]"),
                   let levels=try? JSONDecoder().decode([Double].self,from:Data(payload[first...last].utf8)),levels.count==3 {
                    lightMode=mode;log("DEVICE_LIGHT",mode,levels);status()
                }
            }
            if line.hasSuffix("WAND_RECORDING_LIGHT 0") || line.hasSuffix("WAND_RECORDING_LIGHT 1") {log("DEVICE",line)}
            // Debug pause: telemetry and status lines continue; action lines stop here.
            let paused=actionPause.paused
            if line.hasSuffix("@POINTER_MODE"), !paused {manualPointerDuringRecording();enterPointerMode()}
            if let marker=line.range(of:"@FOLLOW "), !paused {
                let value=line[marker.upperBound...].trimmingCharacters(in:.whitespaces)
                if value=="0" || value=="1" {deviceFollowChanged(value=="1")}
            }
            if let marker=line.range(of:"@ZERO "),let data=String(line[marker.upperBound...]).data(using:.utf8),let config=try? JSONDecoder().decode([Double].self,from:data) {log("NATIVE_MOTION_CONFIG",motionFilter.configure(config))}
            // A two-key shortcut owns motion until both controls lift. The HUD
            // still receives @NAV and the screenshot pen still receives @RAW.
            let shortcutOwnsMotion = isSense && (senseRoleRouter.mouseClaimed || senseRoleRouter.mouseSteersHUD || circleOverlay.blocksMotion(sampledAt:eventTime))
            if let marker=line.range(of:"@RAW "), !paused, (!shortcutOwnsMotion || screenshot.ownsPointer), pointerEpochAtEntry==pointerMotionEpoch {handleRaw(String(line[marker.upperBound...]),sampleTime:eventTimes.isEmpty ? nil:eventTime)}
            if let marker=line.range(of:"@IMU ") {handleIMU(String(line[marker.upperBound...]))}
            // Legacy held app-page packets never own a selected persistent review set.
            if let marker=line.range(of:"@REVIEW "),!paused,appMode=="vsCode",selectedReviewMode==nil {
                let value=line[marker.upperBound...].trimmingCharacters(in:.whitespaces)
                if value=="0" || value=="1" {
                    if value=="1" {reviewOriginY=navY;if hudActive {controls.persistent("park");hudActive=false;stopHUDWatchdog()}}
                    let wasFiles=review.files
                    sendReview(review.button(down:value=="1",now:ProcessInfo.processInfo.systemUptime))
                    if value=="0" {resumeHUDNavigation()}
                    if wasFiles != review.files {queue("global.wandReviewFiles="+(review.files ? "true":"false")+";updateLights();");log("VSCODE_REVIEW_MODE",review.mode)}
                    if reviewTimer==nil {reviewTimer=WandRunLoop.commonTimer(interval:0.2,repeats:true){[weak self] _ in guard let self else{return};self.sendReview(self.review.tick(now:ProcessInfo.processInfo.systemUptime))}}
                }
            }
            if line.contains("WAND_CALIBRATED") { log(line);rememberCalibration(line) }
            if line=="WAND_POWER_POLICY_READY" || line==">WAND_POWER_POLICY_READY" {loadingPowerPolicy=false;powerPolicyReady=true;log("POWER_POLICY_READY")}
            if line=="WAND_POWER_POLICY_NEEDED" || line==">WAND_POWER_POLICY_NEEDED" {if !loadingPowerPolicy {loadPowerPolicy()}}
            if loadingPowerPolicy && line.contains("Uncaught ") {loadingPowerPolicy=false;powerPolicyReady=false;log("POWER_POLICY_FAILED")}
            if line=="WAND_POWER_STANDBY_DENIED" || line==">WAND_POWER_STANDBY_DENIED" {standbyResume=nil}
            if line=="WAND_POWER_STANDBY_CANCELLED" || line==">WAND_POWER_STANDBY_CANCELLED" {standbyResume=nil;log("DEEP_STANDBY_CANCELLED")}
            if line=="WAND_POWER_STANDBY_ENTERED" || line==">WAND_POWER_STANDBY_ENTERED" {log("DEEP_STANDBY_ENTERED")}
            // Wire names are unchanged for compatibility with the saved firmware:
            // @BOTTOM is the mouse button, @MIDDLE the HUD button, @STT the speech button.
            if let marker=line.range(of:"@BOTTOM ") {
                let value=String(line[marker.upperBound...]).trimmingCharacters(in:.whitespaces)
                // The device prints each edge before the click it emits on release,
                // so a consumed (scrolled) hold's endpoint click is dropped by order.
                if value=="0" || value=="1" {
                    if value=="1" {cancelHUDAppTaps()}
                    guard actionPause.admit(.mouseButton,down:value=="1") else {continue}
                    // A real switch click can begin and end entirely between
                    // touch edges. Ethan only recentres with two light taps.
                    if value=="1" && isSense && (touchRecenter.recognizesTapPair || touchRecenter.requiresMatchingSweeps) {touchRecenter.cancel()}
                    if value=="0" && isSense && senseRoleRouter.mouseClaimed {
                        // The click became Ethan's modifier. Its release must
                        // never click, drag, recenter or count as another tap.
                        finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,released:false)
                        nativeClicks.cancel()
                        recenterGesture.cancel()
                        touchRecenter.cancel()
                        performPointer(pointerRouter.cancelAll())
                        dwell.reset();scheduleDwell()
                        continue
                    }
                    if screenshotMouseButton(down:value=="1",now:eventTime) {nativeClicks.cancel();continue}
                    // Ethan restored the earlier smart hold: a scroll area scrolls,
                    // a drag target drags, and scrolling never sends a first click.
                    // Touch keeps recentering; other native profiles keep their trial.
                    // Written by GPT-6.1 Sol.
                    // Ethan, 2026-12-11: "double click to do the normal click and
                    // drag action, and single click and hold to do scroll". The
                    // first tap clicks as usual ("that's how a drag action begins"),
                    // then a held second press is an immediate native press, even
                    // over a scroll area, with no target probe. Reuse the physical-
                    // time tap recogniser, never its recenter action. — Claude Opus 5.5
                    let finishingNativePress = value=="0" && (heldScroll.hasNativeMouseDrag ||
                        heldScroll.hasExplicitMouseScroll || heldScroll.hasContextualMouseHold)
                    if pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD) || finishingNativePress {
                        if (hasNativeTripleClick || hasPadFreeDoubleClick || nativeClicks.onPadDoubleClick) && !hasScreenshotTripleClick {
                            let lifted=hasPadFreeDoubleClick && pointerInputPolicy.confirmedLift(at:ProcessInfo.processInfo.systemUptime)
                            nativeClicks.beginEdge(down:value=="1",now:eventTime,travel:pointerTravel,padLifted:lifted,triple:hasNativeTripleClick,
                                padTouched:hasContextualMouseHold && pointerInputPolicy.isTouching(at:ProcessInfo.processInfo.systemUptime))
                        } else {nativeClicks.cancel()}
                        defer {nativeClicks.endEdge()}
                        if value=="1" {
                            guard ready,!restoring,AXIsProcessTrusted() else{continue}
                            // A fresh native press ends the stale-button guard left by
                            // touchpad centring. This path skips the legacy recogniser
                            // that clears it, so "double click to select" lost every
                            // held move after a recenter. Found and fixed by GPT-6.3 Astra.
                            recenterSuppressButtons=false
                            _=recenterGesture.edge(down:true,now:eventTime)
                            let secondPress=recenterGesture.isSecondPress
                            manualPointerDuringRecording()
                            beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,explicitScroll:!hasContextualMouseHold && hasHeldScrolling && secondPress,contextual:hasContextualMouseHold && (!secondPress || !hasNativeDragging))
                            if heldScroll.hasNativeMouseDrag {
                                senseVirtual?.shortenDragPressGuard(at:eventTime)
                                if hasContextualMouseHold && secondPress {log("DOUBLE_CLICK_HOLD_DRAG_DOWN")}
                            }
                            if heldScroll.resolving {probeHoldTarget(at:heldScrollAnchor ?? .zero,token:heldTargetToken)}
                        } else {
                            finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)
                            _=recenterGesture.edge(down:false,now:eventTime)
                        }
                        dwell.reset();scheduleDwell()
                        performPointer(pointerRouter.mouseButton(down:value=="1"))
                        if value=="0" {refreshManualClickExperiment()}
                        continue
                    }
                    nativeClicks.cancel()
                    if value=="1" {
                        if !scrollActive && !heldScroll.active {scrollFollowBefore=dwell.following}
                        manualPointerDuringRecording()
                    }
                    // Finish the physical release before double-click recognition consumes it.
                    // Exiting follow never clicks; stillness clicking is independent.
                    if controlVersion.usesHeldScroll && value=="0" {finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime)}
                    if recognizeMouseButtonRecenter(down:value=="1",now:eventTime,receivedAt:ProcessInfo.processInfo.systemUptime) {
                        // Consuming a double-click must still release physical ownership.
                        // Otherwise the next frame fabricates a held-scroll recovery.
                        dwell.reset();scheduleDwell()
                        performPointer(pointerRouter.mouseButton(down:false))
                        refreshManualClickExperiment()
                        continue
                    }
                    if controlVersion.usesHeldScroll && !scrollActive {
                        if value=="1" {
                            beginMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,following:scrollFollowBefore)
                            if heldScroll.resolving {probeHoldTarget(at:heldScrollAnchor ?? .zero,token:heldTargetToken)}
                        }
                    }
                    if value=="1" && flickScroll.active {flickScroll.reset();flickAnchor=nil;setCircleLight(false);motionFilter.reset()}
                    let endedLegacyScroll=value=="0" && pointerRouter.circle.active
                    dwell.reset();scheduleDwell();performPointer(pointerRouter.mouseButton(down:value=="1"))
                    if endedLegacyScroll {restoreMouseAfterScroll()}
                    if value=="0" {refreshManualClickExperiment()}
                }
            }
            if let marker=line.range(of:"@MIDDLE "){
                nativeClicks.cancel()
                let value=String(line[marker.upperBound...])
                if handwriting == nil && !writingButtons.draining && actionPause.admit(.hudButton,down:value.trimmingCharacters(in:.whitespaces)=="1") {handleHUDButton(value,currentApp:isSense && senseRoleRouter.lastHUDWasApp,appShortcut:isSense && senseRoleRouter.mouseClaimed,
                    switchedWhileHeld:isSense && senseRoleRouter.switchedToAppWhileHeld)}
            }
            if let marker=line.range(of:"@NAV "), !paused {handleNavigation(String(line[marker.upperBound...]))}
            if let marker = line.range(of: "@SCROLL "), !paused { handleScroll(String(line[marker.upperBound...])) }
            if let marker = line.range(of: "@MOVE "), !paused { handleMove(String(line[marker.upperBound...])) }
            if let marker = line.range(of: "@HUD "), !paused { handleHUD(String(line[marker.upperBound...])) }
            if let marker = line.range(of: "@STT "), !restoring {
                let value=String(line[marker.upperBound...]).trimmingCharacters(in: .whitespaces)
                if value=="1" {cancelHUDAppTaps()}
                guard AXIsProcessTrusted() else {
                    if value == "1" { reportBlockedAction(.accessibility, speech:true) }
                    continue
                }
                nativeClicks.cancel()
                // Paused: nothing reaches Agent Flow, so a running recording keeps going.
                if value == "0" || value == "1" {
                    let edges=isSense && !senseRoleRouter.hasReplacementKeys ? senseSpeechButtons.wire(down:value=="1") : [value=="1"]
                    for down in edges {sendSpeechButton(down:down)}
                }
            }
            if let marker = line.range(of: "@WAND "), !paused, !shortcutOwnsMotion {
                let payload=String(line[marker.upperBound...])
                if pointerEpochAtEntry==pointerMotionEpoch {handle(payload)}
                else if let button=payload.split(separator:",").last {handle("0,0,"+button)}
            }
            if restoring && line.contains("WAND_BRIDGE_RESTORED") { log("STOPPED"); exitReceiver() }
        }
    }
    // Legacy @MOVE card operation. The HUD button itself now uses the hold-to-show
    // lifecycle in handleHUDButton: hold steers, release uses the card.
    var hudDoubleClickInterval:Double {max(0.25,min(0.3,NSEvent.doubleClickInterval))}
    /// Ethan's independent HUD trial never changes touch-to-move or button
    /// ownership. Untouched samples are consumed by the HUD stream. — GPT-6.1 Sol
    var hasTouchGatedHUDAim = true {
        didSet { if hudSession && oldValue != hasTouchGatedHUDAim { refreshHUDTouchHint() } }
    }
    // Ethan wants the reminder only when the untouched pad is the reason
    // a parked selector can't move. The HUD owns timing and presentation.
    func refreshHUDTouchHint() {
        let needed = hudSession && !hudButtonHeld && pointerInputPolicy.parkedHUD &&
            pointerInputPolicy.touched == false && !pointerInputPolicy.allowsHUDMotion(
                held:false,requireTouch:hasTouchGatedHUDAim,at:ProcessInfo.processInfo.systemUptime)
        controls.touchHint(needed)
    }
    func handleMove(_ payload:String,project:Bool=true) {
        guard !restoring,!scrollActive,AXIsProcessTrusted() else{return}
        let f=payload.split(separator:",",omittingEmptySubsequences:false)
        guard f.count==3,let x=Double(f[1]),let y=Double(f[2]),x.isFinite,y.isFinite,abs(x)<=7_200_000,abs(y)<=7_200_000 else{return}
        guard hudSession else{return}
        if f[0]=="B" {moveStream.reset()}
        let touched = pointerInputPolicy.allowsHUDMotion(held:hudButtonHeld,requireTouch:hasTouchGatedHUDAim,at:ProcessInfo.processInfo.systemUptime)
        let point=project ? moveStream.update(x:x/1000,y:y/1000,using:motionFilter,allowsMotion:touched) : (x:x/1000,y:y/1000)
        hudButtonX=point.x;hudButtonY=point.y
        if f[0]=="U" && !touched {hudLastUpdate=Date();return}
        switch f[0] {
        case "B":
            if hudButtonTap != nil {
                hudButtonTap?.invalidate();hudButtonTap=nil
                hudButtonHold?.invalidate();hudButtonHold=nil
                closeHUD(reason:"middle double click")
                return
            }
            guard context.isActive || hudSession else{return}
            pointerInHUD=true;hudButtonOperating=false
            hudButtonSecondTap=false
            hudButtonHold=WandRunLoop.commonTimer(interval:0.22,repeats:false){[weak self] _ in
                guard let self,self.pointerInHUD,(self.context.isActive || self.hudSession) else{return}
                self.hudButtonOperating=true;self.controls.persistent("press")
                self.controls.persistent("motion",x:self.hudButtonX,y:self.hudButtonY)
            }
            startHUDWatchdog()
        case "U":
            guard pointerInHUD else{return};hudLastUpdate=Date()
            if hudButtonOperating {controls.persistent("motion",x:hudButtonX,y:hudButtonY)}
        case "E":
            guard pointerInHUD else{return};pointerInHUD=false
            hudButtonHold?.invalidate();hudButtonHold=nil;stopHUDWatchdog()
            if hudButtonOperating {controls.persistent("motion",x:hudButtonX,y:hudButtonY);controls.persistent("release");resumeHUDNavigation()}
            else {
                hudButtonTap=WandRunLoop.commonTimer(interval:hudDoubleClickInterval,repeats:false){[weak self] _ in
                    guard let self else{return};self.hudButtonTap=nil
                    guard self.hudSession,self.acceptHUDContext,self.context.isActive,!self.restoring else{return}
                    self.controls.persistent("activate");self.resumeHUDNavigation()
                }
            }
            hudButtonOperating=false
        default:break
        }
    }
    /// Close the entire wand session, including delayed clicks and app-specific state.
    /// Ignore stale positive heartbeats until a fresh physical HUD button press opens it.
    /// `notifyNative` is false when Agentic Mouse itself closed the HUD.
    func closeHUD(reason:String,notifyNative:Bool=true) {
        pointerInputPolicy.parkedHUD=false
        finishWandShortcut(commit:false)
        // An explicit close is newer than a waiting review tap: it never exits later.
        if notifyNative {cancelReviewTap("HUD closed")}
        hiddenReviewPending=false;hiddenReviewOperating=false
        screenshotHUD=false
        acceptHUDContext=false
        sendReview(review.cancel());appMode=nil;reviewTimer?.invalidate();reviewTimer=nil
        hudSession=false;hudEntryPress=false;hudActive=false;pointerInHUD=false;hudButtonOperating=false;navigationOpenedHUD=false;hudButtonHeld=false
        hudButtonTap?.invalidate();hudButtonTap=nil;hudButtonHold?.invalidate();hudButtonHold=nil;hudButtonClosedTap=false;hudAppTaps=0
        stopHUDWatchdog();if notifyNative {controls.persistent("dismiss")}
        queue("global.wandAppMode=undefined;setHUDOpen(false);updateLights();")
        log("HUD_CLOSED",reason)
    }
    /// Ethan (2026-10-30): "the HUD button, if I double click it, I think it
    /// should do the right mouse menu, like right click basically", starting
    /// from a closed HUD (an open HUD's double click still only closes it).
    /// One native right press and release at the pointer he sees, with mouse
    /// follow on or off and without moving or warping it. Never while the mouse button,
    /// a scroll, a native button or screenshot mode owns the pointer.
    func hudDoubleRightClick() {
        let blocker = screenshot.ownsPointer ? "screenshot" : pointerRouter.mouseButtonHeld || heldScroll.active ? "bottom held" :
            buttons != 0 ? "button down" : nil
        if let blocker {log("HUD_RIGHT_CLICK_SKIPPED",blocker);return}
        let point=deliveryPoint ?? currentPointerOrigin()
        transition(to:buttons|2,at:point);transition(to:buttons & ~2,at:point)
        senseVirtual?.clickLight()
        log("HUD_RIGHT_CLICK")
    }
    /// Ethan: "if I double click or triple click the HUD button, it should
    /// switch app back that many times", "only if it starts off from closed".
    /// Nothing else may own the Wand's buttons, from the first tap to the switch.
    func hudAppTapsAllowed()->Bool {
        guard hasHUDRightClick,hasHUDAppTaps,controls.supportsHUDTaps,ready,!restoring,!actionPause.paused,!buttonCheck.active,
              selectedReviewMode==nil,!screenshotActive,!screenshot.ownsPointer,
              handwriting==nil,!writingButtons.draining,
              !scrollActive,!heldScroll.active,!pointerRouter.mouseButtonHeld,buttons==0 else{return false}
        if isSense && (senseRoleRouter.mouseClaimed || senseRoleRouter.holdingDebug || senseRoleRouter.speechDown) {return false}
        return AXIsProcessTrusted()
    }
    /// Another button, app or gesture came between the taps. A lone first tap
    /// keeps its own timer and still switches app once.
    func cancelHUDAppTaps() {
        if hudAppTaps>1 {
            hudButtonTap?.invalidate();hudButtonTap=nil
            // The HUD is already closed, so the next press opens it as usual.
            hudButtonLastRelease = -100
        }
        hudAppTaps=0
    }
    /// The second or later release. Only a real short tap counts. A hold drops
    /// the whole run, because it was not a request to switch apps.
    func countHUDAppTap(now:Double) {
        guard hudButtonWasTap(now:now),!hudSession,hudAppTapsAllowed() else{cancelHUDAppTaps();return}
        hudAppTaps+=1;hudButtonLastRelease=now
        hudButtonTap?.invalidate()
        hudButtonTap=WandRunLoop.commonTimer(interval:hudDoubleClickInterval,repeats:false){[weak self] _ in
            self?.finishHUDAppTaps(now:ProcessInfo.processInfo.systemUptime)
        }
    }
    /// Send the whole count once, so no app in between is ever activated.
    /// A count that waited behind a stalled Mac is dropped, not sent late.
    func finishHUDAppTaps(now:Double) {
        let count=hudAppTaps,age=now-hudButtonLastRelease
        guard count>1, hudButtonTap != nil else {return}
        cancelHUDAppTaps()
        guard !hudSession,hudAppTapsAllowed(),age>=0,age<=hudDoubleClickInterval+0.15 else{return}
        guard let origin=lastActivePID, controls.switchApps(steps:count,origin:origin) else {
            log("HUD_APP_TAPS_BLOCKED", String(count));return
        }
        log("HUD_APP_TAPS_SENT",String(count))
    }
    /// Sense uses the button's physical duration, so late delivery cannot turn
    /// a quick tap into a hold. Puck keeps its original arrival clock.
    func hudButtonWasTap(now:Double)->Bool {
        hudButtonPhysicalDuration().map{$0<hudHoldSeconds+0.08} ?? (now-hudButtonPressedAt<hudHoldSeconds)
    }
    func setScreenshotActive(_ active:Bool) {
        if active { circling.cancel() }
        // Cancelling the screenshot tool must not carry its mouse-down into
        // the underlying app, even if the mouse button has not been released yet.
        if screenshotActive && !active {finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,released:false)}
        screenshotActive=active
        screenshotContextChanged(active)
        if !active,screenshotHUD {
            screenshotHUD=false
            // Only a HUD Agentic Mouse still shows returns waiting. The HUD's
            // own Screenshot card hides it as a completed action, so its end
            // must leave no session behind: a restored ghost session blocked
            // every stop-to-click (2026-10-30, "it's straight up not clicking").
            // Screenshot mode never changed the mouse-follow choice.
            if context.isActive {
                hudSession=true;acceptHUDContext=true;hudOpenedAt=ProcessInfo.processInfo.systemUptime
                queue("setHUDOpen(true);")
            }
        }
    }
    /// Agentic Mouse's native selection started or ended. Its heartbeat repeats
    /// `true` without resetting progress; expiry or an end is a cancellation,
    /// never permission for an ordinary click in the app underneath.
    func screenshotContextChanged(_ active:Bool) {
        if active {
            // Ethan wants screenshots without losing what he has written. Put
            // the pencil away and keep the paper. A repeated heartbeat must not
            // take the mouse button from a selection already in progress.
            // — Claude Opus 5.6
            if !hasWritingScreenshots {stopWriting()}
            else if handwriting != nil && (!screenshot.ownsPointer || screenshot.isTracing) {
                liftPen(at:ProcessInfo.processInfo.systemUptime)
            }
        }
        if screenshot.isTracing {
            guard active else{return}
            endScreenshot(reason:"native selector",contextActive:false)
        }
        guard active else{
            endScreenshot(reason:"capture ended",contextActive:false)
            if handwriting != nil {
                // Back to the paper. A button still held from the selection
                // has to come up before it can write or click.
                liftPen(at:ProcessInfo.processInfo.systemUptime)
                takeScreenshotPointer(follow:"moveLatched")
            }
            return
        }
        guard ready,!restoring,!actionPause.paused,screenshot.contextActive(now:ProcessInfo.processInfo.systemUptime,pressed:pointerRouter.mouseButtonHeld) else{return}
        takeScreenshotPointer(follow:"moveLatched")
        enterPointerMode()
        log("SCREENSHOT_MODE",screenshot.shortcut ? "shortcut":"selection")
    }
    /// Take the pointer from every ordinary mouse-button lane and ask the wand for
    /// HIGH motion even with mouse follow off. `setMouseFollow` here only
    /// clears the wand's mouse-button gesture; `follow` is the unchanged choice.
    func takeScreenshotPointer(follow:String) {
        circling.cancel()
        invalidatePointerMotion()
        pendingRecenter?.invalidate();pendingRecenter=nil;tripleClick.cancel();recenterGesture.cancel()
        cancelCircleScroll();finishMouseButtonHold(now:ProcessInfo.processInfo.systemUptime,released:false)
        performPointer(pointerRouter.cancelAll());if buttons != 0 {releaseButtons()}
        motionFilter.reset();dwell.reset();scheduleDwell()
        queue("global.wandShot=1;setMouseFollow("+follow+");wakeGyro();")
        superviseScreenshot()
    }
    /// The Wand's own screenshot line from any starting point. Draw to Text
    /// starts at its pencil. `circleKey` starts at the Mac cursor and can call
    /// this too, so both always get the same line options. — Claude Opus 5.6
    func startTrace(at origin:CGPoint,now:Double) {
        guard screenshot.phase == .idle,!screenshot.isTracing,!pointerDisplays.isEmpty,
              let trace=circleOverlay.start(at:origin,displays:pointerDisplays,rainbow:debugControlFlags[.rainbowScreenshot] ?? false,showsCursor:debugControlFlags[.screenshotCursor] == true,
                preview:debugControlFlags[.screenshotPreview] != false,rgb:screenshotLineColor,light:{[weak self] in self?.senseVirtual?.drawingLight($0)}) else{return}
        screenshot.beginTrace(trace,now:now)
        takeScreenshotPointer(follow:"moveLatched")
    }
    /// Mouse-button edges before every ordinary lane. Screenshot mode owns the mouse button
    /// outright; otherwise watch for Ethan's triple-click shortcut.
    /// Previously screenshotBottom.
    func screenshotMouseButton(down:Bool,now:Double)->Bool {
        switch screenshot.mouseButton(down:down) {
        case .consumed: tripleClick.cancel();return true
        case .press: tripleClick.cancel();latchScreenshotIfReady();return true
        case .release: tripleClick.cancel();finishScreenshotDrag(reason:"Bottom release");return true
        case .pass: break
        }
        if !hasScreenshotTripleClick {tripleClick.cancel();return false}
        switch tripleClick.edge(down:down,now:now) {
        case .first: clickFollowChoice=(dwell.following,recordingPointerPaused,recordingRestoreFollow,restFollow)
        case .third: startScreenshotShortcut(now:now);return true
        case .none: break
        }
        // Any other press after a double click centres first, exactly as the
        // double click did before, then acts normally.
        if down,let waiting=pendingRecenter {waiting.invalidate();pendingRecenter=nil;recenterPointer()}
        return false
    }
    /// Ethan's mouse-button triple-click: start the ordinary native macOS selection.
    /// All three presses are consumed, cancelling the pending centre.
    /// The follow choice is restored. A fresh mouse-button press then drags the
    /// area like a mouse button and its release captures.
    func startScreenshotShortcut(now:Double) {
        circling.cancel()
        pendingRecenter?.invalidate();pendingRecenter=nil
        // Undo the first two clicks' follow and recording-override effects.
        if let choice=clickFollowChoice {
            dwell.follow(choice.following);recordingPointerPaused=choice.paused
            recordingRestoreFollow=choice.restore;restFollow=choice.rest
        }
        clickFollowChoice=nil
        let follow=dwell.following ? "true":"false"
        let refusal: WandActionBlock?
        if !ready || restoring { refusal = .starting }
        else if scrollActive { refusal = .scrolling }
        else if !AXIsProcessTrusted() { refusal = .accessibility }
        else if screenshot.phase != .idle { refusal = .selecting }
        else { refusal = controls.screenshotStart() ? nil : .screenshotUnavailable }
        if let refusal {
            screenshot.holdRelease();queue("setMouseFollow("+follow+");")
            if !restoring { reportBlockedAction(refusal, speech:false) }
            log("SCREENSHOT_SHORTCUT_UNAVAILABLE");return
        }
        _=screenshot.requestShortcut(now:now)
        takeScreenshotPointer(follow:follow)
        if screenshotActive {_=screenshot.contextActive(now:now,pressed:true);enterPointerMode()}
        log("SCREENSHOT_SHORTCUT")
    }
    /// One bounded supervisor while screenshot mode owns the pointer: native
    /// start, lost telemetry, and a mouse-button press made before the selector
    /// appeared. It never moves the pointer.
    func superviseScreenshot() {
        if screenshotTimer==nil {
            screenshotTimer=WandRunLoop.commonTimer(interval:0.05,repeats:true){[weak self] _ in self?.checkScreenshot()}
        }
        latchScreenshotIfReady()
    }
    func checkScreenshot() {
        if screenshot.isTracing && (actionPause.paused || hudButtonHeld || scrollActive) {
            endScreenshot(reason:"competing control",contextActive:false);return
        }
        guard screenshot.ownsPointer else{screenshotTimer?.invalidate();screenshotTimer=nil;return}
        if !ready || restoring {endScreenshot(reason:"receiver unavailable",contextActive:screenshotActive);return}
        if let reason=screenshot.expired(now:ProcessInfo.processInfo.systemUptime) {endScreenshot(reason:reason,contextActive:screenshotActive);return}
        latchScreenshotIfReady()
    }
    /// The mouse button is down: press the native button, but only once macOS's own
    /// selector is up; a press before it exists would click the app underneath.
    func latchScreenshotIfReady() {
        guard !actionPause.paused,screenshot.phase == .aiming,screenshot.pressHeld,AXIsProcessTrusted(),Self.screenshotSelectorVisible() else{return}
        let point=deliveryPoint ?? currentPointerOrigin()
        guard screenshot.latch(now:ProcessInfo.processInfo.systemUptime) else{return}
        transition(to:buttons|1,at:point)
        log("SCREENSHOT_DRAG_BEGIN",screenshot.shortcut ? "shortcut":"selection")
    }
    /// macOS's selected-area tracking surface, detected as Agentic Mouse does.
    static func screenshotSelectorVisible()->Bool {
        guard let windows=CGWindowListCopyWindowInfo([.optionAll,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] else{return false}
        return windows.contains{$0[kCGWindowOwnerName as String] as? String == "screencapture"}
    }
    /// Screenshot motion: the same HIGH sensor-space calculation and gain as
    /// normal mouse follow. Mouse button down is only a click here, never LOW, and the
    /// wand's HUD-only flag is expected because follow may be off.
    func handleScreenshotRaw(_ v:[Int],now:Double,sampleTime:Double?=nil) {
        screenshot.telemetry(now:now)
        guard !scrollActive,AXIsProcessTrusted() else{return}
        let sampledAt=sampleTime.flatMap{$0.isFinite ? $0:nil} ?? now
        let gap=rawLastSample>0 ? sampledAt-rawLastSample : 0
        guard let sample=motionFilter.sample(rawX:v[1],rawY:v[2],microseconds:v[0],held:false,resetState:v[3]&2 != 0 || gap>0.25,applyStillness:false) else{return}
        rawLastArrival=now;rawLastSample=sampledAt
        // Movement is held back until a finished screenshot has its pixels.
        // Bring the pencil back with the first reading after that, so it can
        // never appear in the picture. — Claude Opus 5.6
        if !screenshot.ownsPointer,!screenshotActive,let handwriting,writingButtons.lower() {handwriting.send(.lower,at:now)}
        guard sample.x != 0 || sample.y != 0 else{return}
        // A screenshot moves first. The pencil waits where Ethan left it.
        if let trace=screenshot.trace {
            trace.move(x:sample.x,y:sample.y,now:now)
            return
        }
        if let handwriting,!screenshot.ownsPointer {
            if !screenshotActive && !writingButtons.draining && (writingButtons.drawing || pointerInputPolicy.allowsPointer(at: now)) {
                writingButtons.noteMotion(Double(sample.x), Double(sample.y))
                handwriting.move(Double(sample.x), Double(sample.y), at: now)
            }
            return
        }
        let point=deliveryPoint ?? currentPointerOrigin()
        let moved=postPointerMove(dx:sample.x,dy:sample.y,from:point)
        if deliveryPoint != nil {deliveryPoint=moved}
    }
    func finishScreenshotDrag(reason:String) {
        guard screenshot.dragging else{return}
        endScreenshot(reason:reason,contextActive:screenshotActive)
    }
    /// Return the pointer: lift a latched native press (never a stuck
    /// leftDown), stop screenshot motion and keep the ordinary follow choice.
    func endScreenshot(reason:String,contextActive:Bool,forgetPress:Bool=false) {
        screenshotTimer?.invalidate();screenshotTimer=nil
        let tracing=screenshot.isTracing
        let owned=screenshot.ownsPointer
        if screenshot.end(contextActive:contextActive,forgetPress:forgetPress) {
            transition(to:buttons & ~1,at:deliveryPoint ?? currentPointerOrigin())
            log("SCREENSHOT_DRAG_END",reason)
        }
        guard owned else{return}
        // The final drag move and release above keep their order. Subsequent
        // queued movement belongs to the finished screenshot and is obsolete.
        invalidatePointerMotion()
        motionFilter.reset();dwell.reset();scheduleDwell()
        // Draw to Text still needs the sensor. It puts it to sleep on closing.
        if ready && !restoring && handwriting == nil {queue("global.wandShot=0;sleepGyro();")}
        if tracing {restoreCircleFollow()}
        log("SCREENSHOT_MODE_END",reason)
    }
    func enterPointerMode(){
        if screenshotActive && (hudSession || screenshotHUD) {
            screenshotHUD=true;controls.persistent("park");hudActive=false;hudSession=false
            pointerInHUD=false;hudButtonOperating=false;stopHUDWatchdog();queue("setHUDOpen(false);")
        } // The mouse button changes pointing only; it never closes the HUD or review owned by the HUD button.
        log("POINTER_MODE_ENTERED")
    }
    // Keep the existing one-second allowance for Agentic Mouse to show its
    // menu. Never dismiss a visible menu or interrupt a held selection.
    @discardableResult
    func clearMissingHUD(now:Double,newPress:Bool=false) -> Bool {
        guard hudSession, newPress || !hudButtonHeld, !context.isActive, now-hudOpenedAt>1 else{return false}
        closeHUD(reason:"context missing",notifyNative:false)
        return true
    }

    func openWandHUD(now:Double,currentApp:Bool=false,appShortcut:Bool=false) {
        pointerInputPolicy.parkedHUD=false
        pointerInputPolicy.steeringCurrentApp=currentApp && appShortcut
        acceptHUDContext=true;navStream.reset()
        hudSession=true;hudOpenedAt=now;navigationOpenedHUD=true;navX=0;navY=0
        controls.persistent(currentApp ? "appSpecific":"open")
        resumeHUDNavigation()
        queue("setHUDOpen(true);")
    }

    /// The HUD button's `@MIDDLE` edges (legacy wire name). Previously handleMiddle.
    func handleHUDButton(_ payload:String,currentApp:Bool=false,appShortcut:Bool=false,switchedWhileHeld:Bool=false){
        guard !restoring,!scrollActive,AXIsProcessTrusted() else{return}
        switch payload.trimmingCharacters(in:.whitespaces){
        case "1":
            if currentApp && !hudSession {
                guard ready,!actionPause.paused,!buttonCheck.active,!hudButtonOperating,!hudActive,!pointerInHUD,
                      selectedReviewMode==nil,!screenshotActive,!screenshot.ownsPointer,
                      !pointerRouter.mouseButtonHeld,buttons==0,!heldScroll.active else{return}
                cancelCircleScroll()
            }
            let now=ProcessInfo.processInfo.systemUptime;hudButtonPressedAt=now
            // A new press proves any earlier release happened, even if its
            // edge never arrived (2026-10-29: a double click's lost release
            // swallowed the next hold's release and left the HUD button "held",
            // blocking the pointer). Start every press from a clean state.
            if hudButtonDoubleConsumed || hudButtonHeld {log("MIDDLE_RELEASE_RECOVERED")}
            hudButtonDoubleConsumed=false
            // A first tap whose double-click window already ended (its timer ran
            // late) exits now, exactly as on time, before this press is judged.
            if selectedReviewMode != nil,reviewExitGesture.expiredTap(now:now) {expireReviewTap()}
            if selectedReviewMode != nil {
                guard !reviewExitGesture.pending else{return}
                hudButtonReviewExit=true;hudButtonLastRelease = -100
                reviewExitTimer?.invalidate();reviewExitTimer=nil
                beginReviewCommitHold(now:now)
                return
            }
            // The mouse switch + bottom left explicitly changes pages even
            // after parking Home. Never run the old highlighted card or let
            // a pending tap dismiss the new page. The dedicated key still
            // has the usual double-click and repeat behaviour.
            if appShortcut && currentApp && hudSession {
                guard ready,!actionPause.paused,!buttonCheck.active,!screenshotActive,!screenshot.ownsPointer else{return}
                hudButtonLastRelease = -100;hudButtonClosedTap=false;hudAppTaps=0
                hudButtonTap?.invalidate();hudButtonTap=nil;hudButtonHold?.invalidate();hudButtonHold=nil
                hudButtonHeld=true;hudButtonQualified=false;hudEntryPress=false
                hudButtonMouseX=0;hudButtonMouseSampleAt = -100
                openWandHUD(now:now,currentApp:true,appShortcut:true)
                return
            }
            // A run needs its timer still waiting. A lost release leaves none,
            // so an unproven press can never add to the count.
            let withinWindow=now-hudButtonLastRelease<=hudDoubleClickInterval
            let continuesTaps=withinWindow && hudAppTaps>0 && hudButtonTap != nil &&
                !currentApp && !appShortcut && hudAppTapsAllowed()
            if hudAppTaps>1 && !continuesTaps {
                // Either way this press then starts afresh from a closed HUD.
                if !withinWindow && hudButtonTap != nil {finishHUDAppTaps(now:now)} // Its timer ran late.
                else {cancelHUDAppTaps()}
            }
            if withinWindow && hudButtonLastRelease >= 0 {
                // Double click still dismisses, cancelling the first tap's pending use.
                // From closed, right-click on this press. Only the optional
                // tap-count trial can keep counting instead. Either way the
                // first press only showed the HUD, so close that.
                let rightClick=hasHUDRightClick && !hasHUDAppTaps && hudButtonClosedTap && hudButtonTap != nil
                let taps=continuesTaps ? hudAppTaps : 0
                hudButtonLastRelease = -100;hudButtonDoubleConsumed=true;hudButtonClosedTap=false
                hudButtonTap?.invalidate();hudButtonTap=nil;hudButtonHold?.invalidate();hudButtonHold=nil
                // From the third tap the HUD is already closed.
                if hudSession || !continuesTaps {
                    closeHUD(reason:rightClick || continuesTaps ? "middle double click from closed" : "middle double click")
                }
                hudAppTaps=taps // Closing clears it. The release decides whether this press counts.
                if rightClick {hudDoubleRightClick()}
                return
            }
            hudAppTaps=0
            let closedTapPending=hudButtonClosedTap;hudButtonClosedTap=false
            // A session Agentic Mouse no longer shows (it quit or lost the
            // lease) is stale: start a fresh HUD instead of steering nothing.
            if clearMissingHUD(now:now,newPress:true) {acceptHUDContext=true}
            if let pending=hudButtonTap {
                // A tap whose double-click window just ended: use it now, before
                // this new hold, rather than lose it to a late timer.
                pending.invalidate();hudButtonTap=nil
                if hudSession,acceptHUDContext,context.isActive || closedTapPending {controls.persistent("activate");log("HUD_TAP_USED")}
            }
            hudButtonHeld=true;hudButtonQualified=false;hudEntryPress=false
            hudButtonMouseX=0;hudButtonMouseSampleAt = -100
            if !hudSession {
                // Holding the HUD button shows the HUD and steers it from Switch App.
                openWandHUD(now:now,currentApp:currentApp,appShortcut:appShortcut)
                return
            }
            // The HUD stayed open for more: steer its page, or adjust the card
            // the last release armed. Agentic Mouse knows which.
            resumeHUDNavigation()
        case "0":
            if hudButtonReviewExit {
                hudButtonReviewExit=false
                reviewExitTimer?.invalidate();reviewExitTimer=nil
                // With swapped solo keys, right-first looked like a review
                // press until the mouse joined it. Its synthetic release must
                // never exit review, toggle the set or stage anything.
                if appShortcut && !currentApp {
                    reviewExitGesture.reset()
                    wandShortcutCircle.reset()
                    return
                }
                let now=ProcessInfo.processInfo.systemUptime
                // One short click exits unstaged once its double-click window
                // ends; a second short click toggles; a 0.5 s hold still stages.
                switch reviewExitGesture.up(now:now,window:hudDoubleClickInterval) {
                case .wait: scheduleReviewTapTimeout()
                case .toggle: requestReviewToggle(now:now)
                case .commit: commitSelectedReview()
                case .none: break
                }
                // Held movement is never replayed into the next working selection.
                wandShortcutCircle.reset()
                return
            }
            if hiddenReviewOperating {
                finishWandShortcut(commit:true);hiddenReviewOperating=false
                hudButtonHold?.invalidate();hudButtonHold=nil
                queue("setHUDOpen(false);");return
            }
            if hiddenReviewPending {
                hiddenReviewPending=false;hudButtonHold?.invalidate();hudButtonHold=nil
                // A tap reopens the main HUD without changing the selected review mode.
                acceptHUDContext=true;hudSession=true;hudEntryPress=false;navStream.reset();navX=0;navY=0
                controls.persistent("open");queue("setHUDOpen(true);");resumeHUDNavigation()
                hudButtonLastRelease=ProcessInfo.processInfo.systemUptime;return
            }
            // A bounced or duplicate release in a selected review set is not a
            // gesture: it must neither stage the set nor end a waiting tap.
            if selectedReviewMode != nil && !hudButtonHeld {hudButtonDoubleConsumed=false;return}
            finishWandShortcut(commit:true)
            // The double click's own release: it is still a release.
            if hudButtonDoubleConsumed {
                hudButtonDoubleConsumed=false;hudButtonHeld=false;hudButtonQualified=false
                // Another key joined this press, so it was not a plain HUD tap.
                if currentApp || appShortcut || switchedWhileHeld {cancelHUDAppTaps()}
                else if hudAppTaps>0 {countHUDAppTap(now:ProcessInfo.processInfo.systemUptime)}
                return
            }
            guard hudButtonHeld else{return}
            let openedByThisPress=navigationOpenedHUD
            hudButtonHeld=false;hudButtonQualified=false;navigationOpenedHUD=false
            // Puck still has its legacy 80 ms chord arbitration. Sense opens
            // immediately and uses the full physical tap interval below.
            let now=ProcessInfo.processInfo.systemUptime
            // Sense
            // frame time includes that interval; late Mac delivery must not turn
            // a physical quick tap into a hold. Puck keeps its original clock.
            let tap=hudButtonWasTap(now:now)
            hudButtonLastRelease=tap ? now : -100
            if hudActive {
                hudLastUpdate=Date();controls.persistent("motion",x:navX-navOriginX,y:navY-navOriginY,mouseX:hudButtonMouseOffset)
                controls.persistent("park")
            }
            hudActive=false;stopHUDWatchdog()
            // Top right opens Current app. A quick first tap leaves its cards
            // available. The shared second press above dismisses either page.
            // The held-key shortcut is one request to show Current app.
            // The age of the earlier Home press must never choose a card.
            if switchedWhileHeld && currentApp {
                hudButtonLastRelease = -100
                pointerInputPolicy.parkedHUD=true
                return
            }
            if tap && openedByThisPress && currentApp {return}
            if tap && openedByThisPress {
                // Ethan: "when I just quickly tap the HUD button, it should just
                // instantly switch app". Then (2026-10-30): "the HUD button, if I
                // double click it, I think it should do the right mouse menu".
                // He approved this closed-HUD tap waiting up to 300 ms
                // (`hudDoubleClickInterval` is at most 0.3 s) so the first click
                // of that double click never switches apps. Holds, pointer
                // movement and an already open HUD are not delayed. Unlike the
                // open-HUD tap it never needed the HUD's first heartbeat.
                hudButtonClosedTap=true
                hudAppTaps = !appShortcut && hudAppTapsAllowed() ? 1 : 0
                hudButtonTap=WandRunLoop.commonTimer(interval:hudDoubleClickInterval,repeats:false){[weak self] _ in
                    guard let self else{return};self.hudButtonTap=nil;self.hudButtonClosedTap=false;self.hudAppTaps=0
                    guard self.hudSession,self.acceptHUDContext,!self.restoring else{return}
                    self.controls.persistent("activate");log("HUD_TAP_USED")
                }
            } else if tap {
                // A tap uses the outlined card once the double-click window
                // passes, so a double click can still dismiss without acting.
                hudButtonTap=WandRunLoop.commonTimer(interval:hudDoubleClickInterval,repeats:false){[weak self] _ in
                    guard let self else{return};self.hudButtonTap=nil
                    guard self.hudSession,self.acceptHUDContext,self.context.isActive,!self.restoring else{return}
                    self.controls.persistent("activate");log("HUD_TAP_USED")
                }
            } else {
                // Releasing a hold uses the outlined card at once; a card that
                // needs more motion is armed for the next hold instead.
                pointerInputPolicy.parkedHUD=true
                controls.persistent("choose");log("HUD_HOLD_RELEASED")
                clearMissingHUD(now:now)
            }
        default:break
        }
    }
    func handleNavigation(_ payload:String){
        let f=payload.split(separator:",")
        guard f.count==2,let x=Double(f[0]),let y=Double(f[1]),x.isFinite,y.isFinite,abs(x)<=7_200_000,abs(y)<=7_200_000 else{return}
        // Ethan: the bottom-left HUD selection follows the touch pad too.
        // Consume untouched stream positions without replaying them on re-entry.
        // Review outside the HUD retains its independent controls. — GPT-6.1 Sol
        // Keep sending the review heartbeat and consume every raw position.
        // Selecting text must never add a clockwise or anticlockwise step.
        let reviewing = wandShortcutMode != nil
        let selecting = reviewing && pointerInputPolicy.pausesCircles(usingAxes:wandShortcutCircle.useAxisGestures) && pointerInputPolicy.touched == true
        let touched = reviewing ? !selecting : !hudSession || pointerInputPolicy.allowsHUDMotion(held:hudButtonHeld,requireTouch:hasTouchGatedHUDAim,at:ProcessInfo.processInfo.systemUptime)
        // Consume positions while drawing so the highlighted card neither
        // moves during the stroke nor catches up to it on release.
        let point=navStream.update(x:x/1000,y:y/1000,using:motionFilter,allowsMotion:touched && !screenshot.isTracing)
        navX=point.x;navY=point.y
        if screenshot.isTracing {
            // The screenshot borrows movement, not the Better Git transaction.
            // Only a real NAV report keeps it alive. Losing focus, context or
            // device reports must still cancel review normally.
            if wandShortcutMode != nil {
                wandShortcutX=navX;wandShortcutY=navY
                wandShortcutTime=ProcessInfo.processInfo.systemUptime
                wandShortcutCircle.reset()
            }
            return
        }
        if wandShortcutMode != nil {
            let now=ProcessInfo.processInfo.systemUptime
            let dx=navX-wandShortcutX,dy=navY-wandShortcutY
            wandShortcutX=navX;wandShortcutY=navY;wandShortcutTime=now
            // The mouse button retains its mouse gesture. Never interpret that held movement as review.
            // Review also holds still while one HUD button tap may become a double
            // click, and until Agentic Mouse acknowledges the resulting toggle.
            let blocked = selecting ? "touchpad held" : pointerRouter.mouseButtonHeld ? "bottom held" : reviewExitGesture.pending ? "middle held" :
                reviewExitGesture.awaitingSecond ? "double click pending" : reviewExitGesture.toggling(now:now) ? "toggle pending" :
                (!ready || restoring) ? "receiver unavailable" : !context.isFresh ? "context expired" :
                NSWorkspace.shared.frontmostApplication?.bundleIdentifier != "com.microsoft.VSCode" ? "app not frontmost" : nil
            if let blocked {
                wandShortcutCircle.reset()
                recordReviewInput(rawX:x/1000,rawY:y/1000,dx:dx,dy:dy,now:now,blocked:blocked,step:0)
                return
            }
            let step=wandShortcutCircle.sample(dx:dx,dy:dy,now:now)
            recordReviewInput(rawX:x/1000,rawY:y/1000,dx:dx,dy:dy,now:now,blocked:nil,step:step)
            sendReview(review.detents(step,now:now))
            return
        }
        if appMode=="vsCode" && review.isHeld && selectedReviewMode==nil {sendReview(review.motion(y:navY-reviewOriginY,now:ProcessInfo.processInfo.systemUptime));return}
        guard !restoring,!scrollActive,hudSession else{return}
        // Ethan wants the dotted Switch App outline while the first hold is
        // still down. Qualify the current gesture; release still owns choose.
        let physicalHUDDuration=hudButtonPhysicalDuration()
        let qualifies=physicalHUDDuration.map{$0>=hudHoldSeconds+0.08} ?? (ProcessInfo.processInfo.systemUptime-hudButtonPressedAt>=hudHoldSeconds)
        if hudButtonHeld && !hudButtonQualified && qualifies {
            hudButtonQualified=true;controls.persistent("qualify")
        }
        guard touched else {
            hudLastUpdate=Date()
            if hudButtonHeld && hudButtonQualified && hudActive && !pointerInHUD &&
                pointerInputPolicy.pausesHUD(held:true,requireTouch:hasTouchGatedHUDAim) &&
                pointerInputPolicy.renewPausedHold(at:ProcessInfo.processInfo.systemUptime) {
                controls.persistent("qualify")
            }
            return
        }
        // Ethan's mouse-button lane stays independent from the dotted Switch
        // App hover. Park before a drag/scroll, then start a fresh origin so
        // that movement cannot jump the outline when the mouse button is released.
        if !hudButtonHeld && pointerRouter.mouseButtonHeld {
            if hudActive {controls.persistent("park");hudActive=false;stopHUDWatchdog()}
            navOriginX=navX;navOriginY=navY
            return
        }
        // A short click has selected this outline already. While its existing
        // double-click window is pending, ignore aim movement; activate must use
        // the clicked wedge, never a later Back/Utilities outline. The next
        // stream takes a fresh origin, so this movement is dropped, not replayed.
        guard hudButtonTap == nil else{return}
        // Unheld movement aims within a submenu. A selected dotted control
        // adjusts only while held; native state owns that choice. Passive aim never times out.
        if !hudButtonHeld,!pointerInHUD,!hudActive,acceptHUDContext,context.isActive {
            navOriginX=navX;navOriginY=navY;hudActive=true
            stopHUDWatchdog();controls.persistent("hover")
        }
        if pointerInHUD {
            handleMove("U,"+String((navX-operationOriginX)*1000)+","+String((navY-operationOriginY)*1000),project:false)
        }else if hudActive {
            hudLastUpdate=Date();controls.persistent("motion",x:navX-navOriginX,y:navY-navOriginY,mouseX:hudButtonMouseOffset)
        }
    }
    func recordReviewInput(rawX:Double,rawY:Double,dx:Double,dy:Double,now:Double,blocked:String?,step:Int32) {
        guard reviewTrace.enabled else{return}
        let state=wandShortcutCircle.snapshot
        let metrics=WandReviewTrace.Metrics(event:state.event.rawValue,active:state.active,
            turn:state.turn,effective:state.effective,scale:state.scale,segment:state.segment,
            pending:state.pending,direction:state.direction,runSteps:state.runSteps,credit:state.credit,sideways:state.sideways)
        reviewTrace.record(.init(kind:"input",t:now,reason:blocked,mode:wandShortcutMode,
            rawX:rawX,rawY:rawY,x:navX,y:navY,dx:dx,dy:dy,eligible:blocked==nil,
            axisGestures:reviewAxisEnabled,step:Int(step),metrics:metrics))
    }
    func resumeHUDNavigation(){
        guard hudSession,!scrollActive,!restoring else{return}
        if hudActive { controls.persistent("park") }
        navOriginX=navX;navOriginY=navY;hudActive=true
        controls.persistent("navigate");startHUDWatchdog()
    }
    // MIDDLE opens the grid and directly moves its existing liquid outline.
    func handleHUD(_ payload:String) {
        guard !restoring,!scrollActive,hudSession,AXIsProcessTrusted() else{return}
        let f=payload.split(separator:",",omittingEmptySubsequences:false)
        guard f.count==3,let rawX=Double(f[1]),let rawY=Double(f[2]),rawX.isFinite,rawY.isFinite,abs(rawX)<=7_200_000,abs(rawY)<=7_200_000 else{return}
        if f[0]=="B" {legacyHUDStream.reset()}
        let touched = pointerInputPolicy.allowsHUDMotion(held:hudButtonHeld,requireTouch:hasTouchGatedHUDAim,at:ProcessInfo.processInfo.systemUptime)
        let point=legacyHUDStream.update(x:rawX,y:rawY,using:motionFilter,allowsMotion:touched)
        let x=point.x,y=point.y
        if f[0]=="U" && !touched {hudLastUpdate=Date();return}
        switch f[0] {
        case "B":
            hudButtonTap?.invalidate();hudButtonTap=nil;hudButtonHold?.invalidate();hudButtonHold=nil
            if hudButtonOperating {controls.persistent("release");hudButtonOperating=false}
            pointerInHUD=false;releaseButtons();hudActive=true
            navigationOpenedHUD = !context.isActive
            if navigationOpenedHUD {controls.persistent("open")}
            controls.persistent("navigate");startHUDWatchdog()
        case "U":
            guard hudActive else{return};hudLastUpdate=Date()
            controls.persistent("motion",x:x/1000,y:y/1000)
        case "E":
            // A legacy stream end is not the physical bottom-left release.
            // Keep the current selection while that key is held. — GPT-6.1 Sol
            if hudButtonHeld {hudLastUpdate=Date();return}
            guard hudActive else{return};hudActive=false;stopHUDWatchdog()
            controls.persistent("motion",x:x/1000,y:y/1000);controls.persistent("park")
        default:break
        }
    }
    func startHUDWatchdog() {
        hudLastUpdate=Date();hudWatchdog?.invalidate()
        hudWatchdog=WandRunLoop.commonTimer(interval:0.25,repeats:true){[weak self] timer in
            guard let self else{timer.invalidate();return}
            if self.deskSleep.sleeping {return}
            if Date().timeIntervalSince(self.hudLastUpdate)>0.8 {
                self.closeHUD(reason:"navigation timed out");timer.invalidate()
            }
        }
    }
    func stopHUDWatchdog(){hudWatchdog?.invalidate();hudWatchdog=nil}
    // Ordinary wheel events use the same line units as Agentic Mouse.
    // Keep fractional lines so slow motion still accumulates into wheel steps.
    func handleScroll(_ payload:String){
        guard !restoring,AXIsProcessTrusted() else{return}
        let f=payload.split(separator:",",omittingEmptySubsequences:false)
        guard f.count==3,let rawX=Double(f[1]),let rawY=Double(f[2]),rawX.isFinite,rawY.isFinite,abs(rawX)<=7_200_000,abs(rawY)<=7_200_000 else{return}
        if f[0]=="B" {scrollStream.reset()}
        let point=scrollStream.update(x:rawX,y:rawY,using:motionFilter,horizontalGain:1.4)
        let x=point.x,y=point.y
        switch f[0]{
        case "B":
            let followingBefore=heldScroll.active || pointerRouter.mouseButtonHeld ? scrollFollowBefore:dwell.following
            if screenshot.ownsPointer {endScreenshot(reason:"scroll chord",contextActive:screenshotActive)}
            cancelHUDAppTaps()
            sendReview(review.cancel());cancelCircleScroll();finishScroll();hudEntryPress=false;hudButtonTap?.invalidate();hudButtonTap=nil;hudButtonHold?.invalidate();hudButtonHold=nil
            if hudActive {controls.persistent("park");if navigationOpenedHUD{controls.persistent("dismiss");hudSession=false;queue("setHUDOpen(false);")}}
            else if hudButtonOperating {controls.persistent("release")}
            hudActive=false;pointerInHUD=false;hudButtonOperating=false;navigationOpenedHUD=false
            stopHUDWatchdog();releaseButtons()
            scrollAnchor=deliveryPoint ?? currentPointerOrigin()
            scrollFollowBefore=followingBefore
            scrollActive=true;scrollX=x/1000;scrollY=y/1000;scrollFractionX=0;scrollFractionY=0
            scrollPostedX=0;scrollPostedY=0
            scrollUpdated=Date();log("SCROLL_BEGIN")
            scrollWatchdog=WandRunLoop.commonTimer(interval:0.25,repeats:true){[weak self] _ in
                guard let self else{return};if Date().timeIntervalSince(self.scrollUpdated)>0.8{self.finishScroll()}
            }
        case "U","E":
            guard scrollActive else{return};scrollUpdated=Date()
            scrollFractionX+=(x/1000-scrollX)*0.8;scrollFractionY+=(y/1000-scrollY)*0.8
            scrollX=x/1000;scrollY=y/1000
            let dx=max(-4096,min(4096,scrollFractionX.rounded(.towardZero)))
            let dy=max(-4096,min(4096,scrollFractionY.rounded(.towardZero)))
            scrollFractionX-=dx;scrollFractionY-=dy
            if dx != 0 || dy != 0 {postScroll(x:Int32(dx),y:Int32(dy))}
            if f[0]=="E"{finishScroll(released:true)}
        default:break
        }
    }
    /// Ethan's smart hold: over a real scroll area it scrolls (V3 sustained),
    /// over a draggable target it becomes a native drag. Until the bounded
    /// target probe answers it behaves as a scroll and can never drag, and an
    /// unknown answer keeps scrolling. Tap-then-hold is always a native drag.
    /// On the touch wand a target proven to have no scroll at all also drags,
    /// at the same existing hold decision. Previously beginBottomHold.
    var hasContextualMouseHold:Bool {isSense && pointerInputPolicy.hasNativeMouseDrag && controlVersion.usesHeldScroll && hasHeldScrolling}
    func beginMouseButtonHold(now:Double,following:Bool?=nil,explicitScroll:Bool=false,contextual:Bool=false) {
        // The physical press comes before the tap, drag or scroll decision.
        // The paint gets no say in that decision or in posting the button.
        WandPointerEffects.sink?.mousePressed()
        scrollFollowBefore=following ?? dwell.following
        finishNativeScroll(cancelled:true)
        heldScrollAnchor=deliveryPoint ?? currentPointerOrigin()
        heldTargetToken=UUID()
        let native=pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD) && hasNativeDragging && !explicitScroll && !contextual
        let explicitDrag = hasNativeDragging && !explicitScroll && (native || (!contextual && recenterGesture.isSecondPress))
        heldScroll.begin(now:now,scrollable:hasHeldScrolling && !explicitDrag,sustain:hasSustainedScrolling && controlVersion == .sustainedV3 && !native,resolving:hasHeldScrolling && !explicitDrag && !explicitScroll,hasNativeMouseDrag:native,hasExplicitMouseScroll:explicitScroll,hasContextualMouseHold:contextual)
        heldSafetyTimer?.invalidate()
        heldSafetyTimer=WandRunLoop.commonTimer(interval:heldScroll.timerInterval,repeats:true){[weak self] _ in
            guard let self else{return};let now=ProcessInfo.processInfo.systemUptime
            if self.heldScroll.stale(now:now){self.reconcileMouseButtonHold(down:false,now:now,reason:"button telemetry timeout",released:false);return}
            // A pause mid-gesture cancels it at once rather than leaving it open.
            if self.actionPause.paused {self.finishNativeScroll(cancelled:true)}
            guard self.ready,!self.restoring,!self.actionPause.paused,AXIsProcessTrusted() else{return}
            self.stopManualQuietHold(now:now)
            let hadIntent=self.heldScroll.hasEarlyScroll
            let units=self.heldScroll.continuation(now:now)
            if !hadIntent && self.heldScroll.hasEarlyScroll {self.consumeEarlyScrollIntent(now:now)}
            if units.x != 0 || units.y != 0 {
                self.setCircleLight(true)
                self.postSustainedScroll(x:units.x,y:units.y,at:self.heldScrollAnchor)
            }
            if self.circleLight { self.updateScrollPulse(at:now) }
        }
        if native {
            transition(to:buttons | 1,at:heldScrollAnchor ?? currentPointerOrigin())
            log("NATIVE_MOUSE_DRAG_DOWN")
        } else {releaseButtons()}
        if explicitScroll {log("DOUBLE_CLICK_HOLD_SCROLL_DOWN")}
        if explicitDrag {log("BOTTOM_HOLD_TARGET","explicit drag")}
    }
    /// Ethan's touchpad experiment: an already-following quiet hold uses the
    /// existing220ms decision for non-touch controls, turns follow/blue off then, and is consumed until
    /// release. A recognised scroll, native drag or second-press drag wins.
    func stopManualQuietHold(now:Double) {
        guard !pointerInputPolicy.requiresTouch,manualClickExperiment,scrollFollowBefore,heldScroll.active,heldScroll.scrollable,
              (mouseButtonPhysicalHoldDuration() ?? 0)>=heldScroll.holdSeconds,heldScroll.qualified(now:now),!heldScroll.hasScrollGesture,
              !heldScroll.dragging,!recenterGesture.isSecondPress,!scrollActive,
              !screenshot.ownsPointer else{return}
        finishMouseButtonHold(now:now,released:false)
        dwell.follow(false);restDetection.pointerStopped();scheduleDwell()
        queue("global.wandPointerPauseUntil=0;setMouseFollow(false);updateLights();")
        log("MANUAL_CLICK_HOLD_STOP")
    }
    /// One bounded Accessibility hit test per hold, off the main thread. The
    /// gesture token drops any reply that arrives after the hold ended, and
    /// the hold itself rejects one that arrives after the tap/hold decision.
    // Capture Ethan’s “single hold to resize” choice before the asynchronous
    // hit test. Other profiles retain their existing native target policy.
    var allowsSingleHoldResize:Bool {
        !heldScroll.hasContextualMouseHold || debugControlFlags[.singleHoldResize] != false
    }
    // The AX role of a radial card is often just AXGroup. Resolve the actual
    // receiving window alongside AX. The Mouse presenter passes empty spaces
    // through, so neither a whole screen rectangle nor the app is a drag zone.
    func probeWandPanel(at point:CGPoint,token:UUID) {
        guard hasNativeDragging,debugControlFlags[.movableHUD]==true else{return}
        let panels=context.movablePanels
        guard !panels.isEmpty else{return}
        heldScroll.beginPanelProbe()
        DispatchQueue.main.async { [weak self] in
            let screenPoint=CGPoint(x:point.x,y:CGDisplayBounds(CGMainDisplayID()).maxY-point.y)
            let number=NSWindow.windowNumber(at:screenPoint,belowWindowWithWindowNumber:0)
            WandInputLane.shared.async { [weak self] in
                guard let self,self.heldTargetToken==token else{return}
                let now=ProcessInfo.processInfo.systemUptime
                guard panels.contains(number),self.context.movablePanels.contains(number),
                      self.debugControlFlags[.movableHUD]==true,self.hasNativeDragging,
                      self.heldScroll.setTarget(scrollable:false,now:now,wandPanel:true,panelWindow:number) else{
                    self.heldScroll.missPanel()
                    return
                }
                self.pickUpWandPanel(dx:0,dy:0,now:now)
                log("BOTTOM_HOLD_WAND_PANEL")
            }
        }
    }
    // Start as soon as BOTH the real card and deliberate travel are known,
    // in either order. Only the existing press anchor gets a native down.
    func pickUpWandPanel(dx:Int,dy:Int,now:Double) {
        let allowed=hasNativeDragging && ready && !restoring && !actionPause.paused &&
            !recordingPointerPaused && !screenshot.ownsPointer && handwriting==nil && !scrollActive &&
            buttons==0 && pointerInputPolicy.allowsPointer(at:now) &&
            pointerInputPolicy.permitsPointer(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD,allowHeldPointer:hasPointerDuringHUD)
        guard let step=heldScroll.panelStep(dx:dx,dy:dy,allowed:allowed),let point=heldScrollAnchor,
              let number=heldScroll.panelWindow else{return}
        // The wheel can disappear or become click-through between the hit
        // and first movement. Never press the newly exposed app underneath.
        guard debugControlFlags[.movableHUD]==true,context.movablePanels.contains(number),AXIsProcessTrusted()
            else{heldScroll.retirePanel();return}
        guard heldScroll.startDrag(now:now,immediate:true) else{return}
        finishNativeScroll(cancelled:true)
        transition(to:1,at:point)
        let moved=postPointerMove(dx:step.x,dy:step.y,from:point)
        if deliveryPoint != nil {deliveryPoint=moved}
    }
    func probeHoldTarget(at point:CGPoint,token:UUID) {
        probeWandPanel(at:point,token:token)
        let resize=allowsSingleHoldResize,contextual=heldScroll.hasContextualMouseHold
        // AppKit runs in parallel with the normal target probe. Only a
        // known resize cursor at the original press can overrule it, before
        // motion has been committed to scrolling or dragging. — GPT-6.3 Astra
        let study=contextual && resize && hasNativeDragging && heldScroll.usesResizeCursor ? WandResizeObservation():nil
        if let study {
            resizeCounts["attempted",default:0]+=1
            DispatchQueue.main.async { [weak self] in
                let began=ProcessInfo.processInfo.systemUptime
                let match=WandResizeCursor.atPress(point)
                let cost=Int((ProcessInfo.processInfo.systemUptime-began)*1_000_000)
                WandInputLane.shared.async { [weak self] in
                    guard let self else{return}
                    study.cursor=match.rawValue;study.cursorCost=cost
                    defer {
                        study.cursorTime=study.micros()
                        if let line=study.count(in:&self.resizeCounts) {log("RESIZE_USAGE",line)}
                    }
                    guard match.isResize, self.heldTargetToken==token,
                          self.heldScroll.setTarget(scrollable:false,now:ProcessInfo.processInfo.systemUptime,resizeCursor:true) else{return}
                    study.applied=true
                    log("BOTTOM_HOLD_RESIZE_CURSOR","id="+token.uuidString)
                }
            }
        } else {
            let reason = !contextual ? "otherMode":!resize ? "off":!hasNativeDragging ? "dragOff":"accessibilityOnly"
            resizeCounts["skipped."+reason,default:0]+=1
        }
        var requested=contextual ? holdOptions:WandHoldTargetProbe.Options()
        requested.viewerThird=contextual && hasNativeDragging && nativeClicks.thirdPress(at:point)
        let options=requested
        let now = ProcessInfo.processInfo.systemUptime
        let headerDeadline = contextual && options.header && hasNativeDragging
            ? now + heldScroll.holdSeconds - heldScroll.elapsed(now: now) : nil
        WandProbeWindow.inspect(at:point,on:holdTargetQueue,debug:contextual && options.beam,
                                notifications:contextual && options.notifications && options.swipeBanners,
                                tracks:contextual && (options.checksTracks || headerDeadline != nil)) { [weak self] windows in
            let started = ProcessInfo.processInfo.systemUptime
            let first=Self.holdTargetProbe(at:point,windows:windows,resize:resize,contextual:contextual,options:options,headerDeadline:headerDeadline)
            // Two Chrome hits timed out before reading any roles. A blank
            // answer mustn't turn a beam drag into history navigation. Try
            // once more off the input lane, at the original press, within
            // the normal hold decision. No sleep, no later deadline, no
            // guessing from the previous page or a remembered screen area.
            var result=first
            // Keep the original press and recipient. A page gets only
            // the unused portion of the first 60 ms. The Debug button's
            // existing recovery can use its own budget in the browser.
            let remaining = 0.06 - (ProcessInfo.processInfo.systemUptime - started)
            let beamRetry = first.retryDebugHit && (first.roles.first == "AXButton" ||
                first.recipient == nil || first.bundleIdentifier == "com.google.Chrome" ||
                first.bundleIdentifier == "com.apple.Safari" || first.bundleIdentifier == "org.mozilla.firefox")
            if contextual && (beamRetry || (first.retryPageHit && remaining > 0.003)) &&
                first.bundleIdentifier != "com.apple.notificationcenterui" {
                var retryOptions = options
                retryOptions.wholeTrack = false
                let retry=Self.holdTargetProbe(at:point,windows:windows,resize:false,contextual:true,
                    options:retryOptions,budget:beamRetry ? 0.06 : remaining)
                if retry.debugBeam && retry.target == .noScroll &&
                    first.recipient == retry.recipient &&
                    (first.bundleIdentifier=="unknown" || first.bundleIdentifier==retry.bundleIdentifier) {
                    result=retry
                    log("BOTTOM_HOLD_DEBUG_RECOVERED","id="+token.uuidString,first.stop)
                } else if first.confirmsPage(on: retry),
                          ProcessInfo.processInfo.systemUptime - started <= 0.06 {
                    result=retry
                    result.milliseconds=Int((ProcessInfo.processInfo.systemUptime-started)*1000)
                    log("BOTTOM_HOLD_PAGE_RECOVERED","id="+token.uuidString,first.stop,String(first.error))
                }
            }
            let probe=result
            WandInputLane.shared.async {
                guard let self else{return}
                if let study {
                    // Keep the independent AX answer distinct from the
                    // contextual no-scroll fallback and the window-edge rule.
                    if probe.nativeResizeEdge {study.target="edge"}
                    else if probe.target == .drag && WandHoldTarget.resizeRoles.contains(probe.roles.last ?? "") {study.target="resize"}
                    else {study.target=probe.target.rawValue}
                }
                let current=self.heldTargetToken==token && self.heldScroll.active
                // Only the touch wand's contextual hold drags where there is no
                // scroll at all; unknown and older profiles keep scrolling.
                let drags=self.hasNativeDragging && probe.target.startsNativeDrag(contextual:self.heldScroll.hasContextualMouseHold)
                // Ethan moves on the first press. A candidate stroke while AX
                // is resolving has not committed this hold to scrolling.
                // setTarget also requires an unresolved, unmoved, live press
                // before the cutoff. Keep real wheel and early swipe output.
                let headerSafe = !probe.nativeTitleBar || !contextual ||
                    (self.holdOptions.header && self.heldScroll.wheelTicks == 0 && !self.heldScroll.hasEarlyScroll)
                let applied=current && headerSafe && self.heldScroll.setTarget(scrollable:!drags,now:ProcessInfo.processInfo.systemUptime,
                    confirmedPage:probe.target == .scroll,bundleIdentifier:probe.bundleIdentifier,pageOwner:probe.recipient)
                // A deeply nested Code editor can run past the generic role
                // walk. A second, direct focus + hit check is mandatory even
                // when that first walk already found a scrollable web area.
                if applied, contextual, !drags, !self.recenterGesture.isSecondPress,
                   probe.bundleIdentifier == "com.microsoft.VSCode",
                   probe.target == .scroll || (probe.target == .unknown && probe.stop=="depth"),
                   let owner=probe.recipient, let hit=windows.first(where:{$0.frame.contains(point)}),
                   hit.owner==owner, let window=hit.number {
                    self.heldScroll.considerEditor(token,point:point,owner:owner,window:window)
                }
                // Post down while the third press is still held, even if the Wand
                // stays still. Waiting for motion could miss the viewer's click window.
                if applied && drags && probe.viewerDrag && self.ready && !self.restoring &&
                   !self.actionPause.paused && !self.heldScroll.hasEarlyScroll && !self.heldScroll.hasScrollGesture &&
                   self.nativeClicks.resumeThirdPress(at:point) {
                    defer {self.nativeClicks.endEdge()}
                    self.heldScroll.begin(now:ProcessInfo.processInfo.systemUptime,scrollable:false,hasNativeMouseDrag:true)
                    self.transition(to:self.buttons | 1,at:point)
                    log("VIEWER_THIRD_DRAG_DOWN")
                }
                // Only a confirmed Notification Centre banner can claim this hold.
                // A late answer must never turn a drag into a swipe.
                if applied && drags && contextual && options.notifications && options.swipeBanners,
                   probe.bundleIdentifier=="com.apple.notificationcenterui",
                   probe.roles.contains(where:WandHoldTarget.notificationSubroles.contains) {
                    self.heldScroll.claimBanner()
                }
                if let study {
                    study.targetTime=study.micros();study.targetApplied=applied
                    if let line=study.count(in:&self.resizeCounts) {log("RESIZE_USAGE",line)}
                }
                // Keep both independent checks. A resize arrow can win over
                // an AX scroll area, and this same AX lookup also handles
                // sliders, title bars and the Debug sky without resize arrows.
                // Neither should wait for the other.
                // One result per request, even when released or too late. No chat content.
                let disposition = applied ? "applied" : current ? (self.heldScroll.scrollable ? "late (scroll)" : "late (drag)") : "discarded"
                log("BOTTOM_HOLD_TARGET",probe.target.rawValue,"id="+token.uuidString,disposition,probe.diagnostic)
            }
        }
    }
    /// The regular role walk has 60 ms. Only an external header check can
    /// use the rest of the existing hold, without waiting on the input lane.
    /// Never log page addresses or DOM identifiers. — GPT-6.3 Astra
    static func holdTargetProbe(at point:CGPoint,windows:[WandProbeWindow],resize:Bool,contextual:Bool,options:WandHoldTargetProbe.Options,budget:TimeInterval=0.06,headerDeadline:Double?=nil)->WandHoldTargetProbe {
        var probe=WandHoldTargetProbe(options:options,singleHoldResize:resize)
        let start=ProcessInfo.processInfo.systemUptime
        func finished(_ stop:String,_ error:AXError = .success)->WandHoldTargetProbe {
            probe.stop=stop;probe.error=Int(error.rawValue)
            probe.milliseconds=Int((ProcessInfo.processInfo.systemUptime-start)*1000)
            return probe
        }
        guard AXIsProcessTrusted() else{return finished("not-trusted")}
        let deadline=start+budget
        // The touch Wand should resize even when the first role would be
        // AXWebArea or an overlapping page. Resolve the frame at press time,
        // within this same probe, before allowing sideways navigation. — GPT-6.3 Astra
        if contextual && resize, let owner = frontResizeOwner(at: point, windows: windows, deadline: deadline) {
            probe.bundleIdentifier = NSRunningApplication(processIdentifier: owner)?.bundleIdentifier ?? "unknown"
            probe.nativeResizeEdge = true
            return finished("front-resize")
        }
        guard let pid=WandProbeWindow.owner(at:point,windows:windows),
              pid != getpid() || Thread.isMainThread else { return finished("no-window") }
        probe.recipient=pid
        probe.bundleIdentifier=NSRunningApplication(processIdentifier:pid)?.bundleIdentifier ?? "unknown"
        if pid==getpid(), contextual, options.beam, windows.first(where:{$0.frame.contains(point)})?.debugDrag == true {
            probe.debugBeam=true
            probe.bundleIdentifier=Bundle.main.bundleIdentifier ?? "unknown"
            return finished("web-hit")
        }
        let application=AXUIElementCreateApplication(pid)
        let hitBudget = deadline - ProcessInfo.processInfo.systemUptime
        guard hitBudget > 0 else { return finished("budget") }
        let header = headerDeadline.flatMap { end in
            WandHeaderProbe.candidate(at: point, windows: windows, deadline: end, roleDeadline: deadline)
        }
        let timeout = header.flatMap { $0.nativeStrip ? $0.deadline - ProcessInfo.processInfo.systemUptime : nil } ?? min(0.02,hitBudget)
        AXUIElementSetMessagingTimeout(application,Float(max(0.001,timeout)))
        var hit:AXUIElement?
        var hitResult=AXUIElementCopyElementAtPosition(application,Float(point.x),Float(point.y),&hit)
        // An AX timeout can arrive in less than a millisecond, before any
        // role is known. Retry the same recipient once, using only time
        // left in this lookup. Never query our own window from the worker.
        let tracks=contextual && options.checksTracks && pid != getpid() && windows.first?.confirmedNotificationWindow != true
        let left=deadline-ProcessInfo.processInfo.systemUptime
        if tracks,hitResult == .cannotComplete,left>0.003 {
            AXUIElementSetMessagingTimeout(application,Float(min(0.01,left)))
            hit=nil
            hitResult=AXUIElementCopyElementAtPosition(application,Float(point.x),Float(point.y),&hit)
        }
        guard hitResult == .success,let hit else {
            // A window number can identify the recipient even when the AX
            // point lookup fails. Verify a real banner at the original press
            // within the remaining budget. Never infer it from a screen edge.
            if contextual,options.notifications,options.swipeBanners,
               windows.first?.confirmedNotificationWindow==true,
               NSRunningApplication(processIdentifier:pid)?.bundleIdentifier=="com.apple.notificationcenterui" {
                probe.bundleIdentifier="com.apple.notificationcenterui"
                let reader=HoldAttributes(deadline:deadline)
                if let role=reader.banner(at:point,in:application) {
                    probe.roles=["AXGroup",role]
                    return finished("banner-frame",hitResult)
                }
            }
            if tracks,let candidate=windows.first(where:{$0.frame.contains(point)}),candidate.owner==pid,
               let role=HoldAttributes(deadline:min(deadline,start+0.040)).track(at:point,in:application,window:candidate.frame) {
                probe.bundleIdentifier=NSRunningApplication(processIdentifier:pid)?.bundleIdentifier ?? "unknown"
                probe.roles=[role]
                return finished("track-frame",hitResult)
            }
            return finished("hit-error",hitResult)
        }
        var owner:pid_t=0
        if AXUIElementGetPid(hit,&owner) == .success {
            probe.recipient=owner
            if owner != pid {probe.bundleIdentifier=NSRunningApplication(processIdentifier:owner)?.bundleIdentifier ?? "unknown"}
        } else {probe.recipient=nil}
        var firstRole: String?
        if let header, owner == pid,
           let match = header.match(hit, at: point, role: &firstRole, bundle: probe.bundleIdentifier) {
            switch match {
            case .tabs:
                return finished("codex-tabs")
            case .unresolved:
                return finished("header-unresolved")
            case .title:
                probe.nativeTitleBar = true
                return finished("header-frame")
            }
        }
        if let role = firstRole, WandHoldTarget.scrollRoles.contains(role) {
            probe.roles = [role]
            return finished("boundary")
        }
        let notificationCenter=probe.bundleIdentifier=="com.apple.notificationcenterui"
        var beamButton=false,assemblyCanvas=false
        var current:AXUIElement?=hit
        // Codex can wrap a scrollable area in over 24 generic groups.
        // 31 roles reached the web area in local checks. Spend only the
        // original background budget, stop at the first decisive role, and
        // never delay input for a result. Unknown still permits scrolling.
        let depthLimit=probe.bundleIdentifier=="com.openai.codex" ? 32:24
        for _ in 0..<depthLimit {
            guard let item=current else{return finished("no-parent")}
            let remaining=deadline-ProcessInfo.processInfo.systemUptime
            guard remaining>0 else{return finished("budget")}
            AXUIElementSetMessagingTimeout(item,Float(max(0.001,min(0.01,remaining))))
            var role:CFTypeRef?
            let roleResult: AXError
            if probe.roles.isEmpty, let firstRole {
                role = firstRole as CFString
                roleResult = .success
            } else {
                roleResult = AXUIElementCopyAttributeValue(item,kAXRoleAttribute as CFString,&role)
            }
            guard roleResult == .success,let name=role as? String else{return finished("role-error",roleResult)}
            if tracks,owner==pid {
                let reader=HoldAttributes(deadline:deadline)
                if WandHoldTarget.controlRoles.contains(name),
                   (reader.attribute(item,kAXEnabledAttribute as CFString) as? Bool)==false {
                    return finished("disabled-control")
                }
                if probe.roles.isEmpty,WandHoldTarget.genericRoles.contains(name),
                   let role=HoldAttributes(deadline:min(deadline,ProcessInfo.processInfo.systemUptime+0.006)).track(at:point,in:item) {
                    probe.roles=[name,role]
                    return finished("track-child")
                }
            }
            probe.roles.append(name)
            // Use the hit at the original press. Never inherit the identity
            // from another tab, a parent container or a previous gesture.
            if options.viewerThird && probe.roles.count==1 {
                let reader=HoldAttributes(deadline:deadline)
                assemblyCanvas=reader.attribute(item,kAXDOMIdentifierAttribute as CFString) as? String == "wand-assembly-canvas"
            } else if assemblyCanvas && name=="AXWebArea" {
                let reader=HoldAttributes(deadline:deadline)
                let url=reader.attribute(item,kAXURLAttribute as CFString) as? URL
                probe.viewerCanvas=WandHoldTargetProbe.isAssemblyPage(url) && ProcessInfo.processInfo.systemUptime<=deadline
            }
            // Ethan's beam needs the normal click-and-drag events even in Chrome.
            // Only query the WebArea URL for this exact, directly hit control.
            // Never infer ownership from window titles, cursor shape or coordinates.
            if contextual && options.beam && probe.roles.count==1 && name=="AXButton" {
                let left=deadline-ProcessInfo.processInfo.systemUptime
                if left>0.001 {
                    AXUIElementSetMessagingTimeout(item,Float(min(0.005,left)))
                    var id:CFTypeRef?
                    beamButton=AXUIElementCopyAttributeValue(item,kAXDOMIdentifierAttribute as CFString,&id) == .success &&
                        WandHoldTargetProbe.isDebugDragControl(id as? String)
                }
            } else if beamButton && name=="AXWebArea" {
                let left=deadline-ProcessInfo.processInfo.systemUptime
                if left>0.001 {
                    AXUIElementSetMessagingTimeout(item,Float(min(0.005,left)))
                    var url:CFTypeRef?
                    if AXUIElementCopyAttributeValue(item,kAXURLAttribute as CFString,&url) == .success,
                       ProcessInfo.processInfo.systemUptime<=deadline {
                        probe.debugBeam=WandHoldTargetProbe.isDebugBeamPage(url as? URL,dashboard:WandReceiverDashboard.url)
                    }
                }
            }
            // Notification banners are positively draggable, even in a scroll area.
            if options.notifications,notificationCenter,name=="AXGroup" {
                let remaining=deadline-ProcessInfo.processInfo.systemUptime
                guard remaining>0 else{return finished("budget")}
                AXUIElementSetMessagingTimeout(item,Float(max(0.001,min(0.01,remaining))))
                var subrole:CFTypeRef?
                if AXUIElementCopyAttributeValue(item,kAXSubroleAttribute as CFString,&subrole) == .success,
                   let value=subrole as? String,
                   let notification=WandHoldTarget.notificationRole(bundleIdentifier:probe.bundleIdentifier,role:name,subrole:value) {
                    probe.roles.append(notification);return finished("decisive-role")
                }
            }
            if WandHoldTarget.ends(at:name) && (options.controls || !WandHoldTarget.controlRoles.contains(name)) {
                // Ethan: single-hold a native window header should move it.
                // Only generic wrappers need this positive geometry check;
                // custom collections and actual scroll surfaces keep their policy.
                if name=="AXWindow",probe.roles.dropLast().allSatisfy({WandHoldTarget.genericRoles.contains($0)}),
                   ProcessInfo.processInfo.systemUptime<deadline {
                    let chrome=nativeWindowHit(at:point,window:item,deadline:deadline,resize:resize,header:options.header)
                    probe.nativeTitleBar=chrome.title
                    probe.nativeResizeEdge=chrome.resize
                }
                return finished("boundary")
            }
            let parentRemaining=deadline-ProcessInfo.processInfo.systemUptime
            guard parentRemaining>0 else{return finished("budget")}
            AXUIElementSetMessagingTimeout(item,Float(max(0.001,min(0.01,parentRemaining))))
            var parent:CFTypeRef?
            let parentResult=AXUIElementCopyAttributeValue(item,kAXParentAttribute as CFString,&parent)
            guard parentResult == .success,let value=parent,CFGetTypeID(value)==AXUIElementGetTypeID() else{return finished("parent-error",parentResult)}
            current=(value as! AXUIElement)
        }
        return finished("depth")
    }
    private struct HoldAttributes {
        let deadline:Double
        func attribute(_ item:AXUIElement,_ name:CFString)->CFTypeRef? {
            let remaining=deadline-ProcessInfo.processInfo.systemUptime
            guard remaining>0 else{return nil}
            AXUIElementSetMessagingTimeout(item,Float(max(0.001,min(0.01,remaining))))
            var value:CFTypeRef?
            return AXUIElementCopyAttributeValue(item,name,&value) == .success ? value:nil
        }
        func rect(_ item:AXUIElement)->CGRect? {
            guard let p=attribute(item,kAXPositionAttribute as CFString),CFGetTypeID(p)==AXValueGetTypeID(),
                  let s=attribute(item,kAXSizeAttribute as CFString),CFGetTypeID(s)==AXValueGetTypeID() else{return nil}
            var origin=CGPoint.zero,size=CGSize.zero
            guard AXValueGetValue(p as! AXValue,.cgPoint,&origin),AXValueGetValue(s as! AXValue,.cgSize,&size) else{return nil}
            return CGRect(origin:origin,size:size)
        }
        func track(at point:CGPoint,in item:AXUIElement,window:CGRect?=nil)->String? {
            var root=item
            if let window {
                guard let all=attribute(item,kAXWindowsAttribute as CFString) as? [AXUIElement],all.count<=24 else{return nil}
                let matches=all.filter{element in
                    guard let frame=rect(element),frame.contains(point) else{return false}
                    return WandResizeEdge.matches(window,frame:frame)
                }
                guard matches.count==1,let first=matches.first else{return nil}
                root=first
            }
            // For a direct generic hit look only just beneath it. The
            // bounded window walk is reserved for a failed hit test.
            return WandHoldTargetProbe.track(at:point,root:root,limit:window==nil ? 8:36,
                frame:rect,role:{attribute($0,kAXRoleAttribute as CFString) as? String},
                enabled:{attribute($0,kAXEnabledAttribute as CFString) as? Bool},
                children:{ node,count in
                    let left=deadline-ProcessInfo.processInfo.systemUptime
                    guard left>0 else{return []}
                    AXUIElementSetMessagingTimeout(node,Float(min(0.006,left)))
                    var list:CFArray?
                    guard AXUIElementCopyAttributeValues(node,kAXChildrenAttribute as CFString,0,count,&list) == .success
                    else{return []}
                    return list as? [AXUIElement] ?? []
                },withinBudget:{ProcessInfo.processInfo.systemUptime<deadline})
        }
        func banner(at point:CGPoint,in application:AXUIElement)->String? {
            // Read only roles and geometry along the hit path. Never ask for
            // the message, click anything, or walk the notification history.
            guard let windows=attribute(application,kAXWindowsAttribute as CFString) as? [AXUIElement] else{return nil}
            var left=48
            func find(_ item:AXUIElement,_ depth:Int)->String? {
                guard depth<9,left>0,ProcessInfo.processInfo.systemUptime<deadline else{return nil}
                left-=1
                guard let frame=rect(item),frame.contains(point) else{return nil}
                if attribute(item,kAXRoleAttribute as CFString) as? String=="AXGroup",
                   let subrole=attribute(item,kAXSubroleAttribute as CFString) as? String,
                   WandHoldTarget.notificationSubroles.contains(subrole),
                   ProcessInfo.processInfo.systemUptime<deadline {return subrole}
                if let children=attribute(item,kAXChildrenAttribute as CFString) as? [AXUIElement] {
                    for child in children.prefix(left) {
                        if let role=find(child,depth+1) {return role}
                    }
                }
                return nil
            }
            for window in windows.prefix(left) {
                if let role=find(window,0) {return role}
            }
            return nil
        }
    }
    /// Read geometry only; let normal mouse events perform the window drag.
    /// This shares the existing probe deadline and adds no movement wait. — GPT-6.1 Sol
    static func nativeWindowHit(at point:CGPoint,window:AXUIElement,deadline:Double,resize:Bool,header:Bool=true,
                                matching candidate:CGRect?=nil)->(title:Bool,resize:Bool) {
        let reader=HoldAttributes(deadline:deadline)
        let attribute=reader.attribute,rect=reader.rect
        guard let frame=rect(window) else{return (false,false)}
        if let candidate, !WandResizeEdge.matches(candidate,frame:frame) { return (false,false) }
        if resize,WandResizeEdge.contains(point,window:frame),
           (attribute(window,"AXFullScreen" as CFString) as? Bool)==false {
            let remaining=deadline-ProcessInfo.processInfo.systemUptime
            guard remaining>0 else{return (false,false)}
            AXUIElementSetMessagingTimeout(window,Float(max(0.001,min(0.01,remaining))))
            var writable=DarwinBoolean(false)
            if AXUIElementIsAttributeSettable(window,kAXSizeAttribute as CFString,&writable) == .success,
               writable.boolValue,ProcessInfo.processInfo.systemUptime<deadline {return (false,true)}
        }
        guard header,candidate == nil, let close=attribute(window,kAXCloseButtonAttribute as CFString),CFGetTypeID(close)==AXUIElementGetTypeID(),
              let button=rect(close as! AXUIElement),
              ProcessInfo.processInfo.systemUptime<deadline else{return (false,false)}
        return (WandTitleBarHit.contains(point,window:frame,closeButton:button),false)
    }

    static func frontResizeOwner(at point: CGPoint, windows:[WandProbeWindow], deadline: Double) -> pid_t? {
        let frames = windows.lazy.map { WandResizeEdge.Window(owner:$0.owner,frame:$0.frame) }
        guard let candidate = WandResizeEdge.frontEdge(point, windows: frames),
              candidate.owner != getpid() || Thread.isMainThread else { return nil }
        let remaining = deadline - ProcessInfo.processInfo.systemUptime
        guard remaining > 0.001 else { return nil }
        let app = AXUIElementCreateApplication(candidate.owner)
        // The first window lookup can take more than 10 ms. Use the time
        // left in the existing background probe only for a frame hit.
        // Pointer output and hold recognition never wait for it. — GPT-6.3 Astra
        AXUIElementSetMessagingTimeout(app, Float(remaining))
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value) == .success,
              let candidates = value as? [AXUIElement] else { return nil }
        for window in candidates {
            guard ProcessInfo.processInfo.systemUptime < deadline else { break }
            if nativeWindowHit(at: point, window: window, deadline: deadline, resize: true,
                               matching: candidate.frame).resize { return candidate.owner }
        }
        return nil
    }
    // Ordinary mice deliver one wheel axis at a time. Mixed-axis line events
    // can be reduced to the dominant direction by native scrolling views.
    // Send both components back-to-back so diagonal wand motion retains both.
    static func wheelEvents(x:Int32,y:Int32,at point:CGPoint?=nil)->[CGEvent] {
        guard let source=CGEventSource(stateID:.hidSystemState) else{return []}
        var events:[CGEvent]=[]
        if x != 0, let event=CGEvent(scrollWheelEvent2Source:source,units:.line,wheelCount:2,wheel1:0,wheel2:x,wheel3:0) {events.append(event)}
        if y != 0, let event=CGEvent(scrollWheelEvent2Source:source,units:.line,wheelCount:2,wheel1:y,wheel2:0,wheel3:0) {events.append(event)}
        if let point {for event in events {event.location=point}}
        return events
    }
    /// Ethan, 2026-10-31: "make the up-down mechanism be different from the side
    /// scrolling" and "the same feeling as before". Output with any vertical part
    /// (vertical or diagonal page scrolling) uses the ordinary line wheel events his
    /// normal scroll feel was tuned on, exactly as before native gestures. Only a
    /// purely sideways output is a native precise phased gesture, so the app itself
    /// still decides horizontal scrolling or Back/Forward. Turning from sideways to
    /// page scrolling abandons that swipe: cancel it, so no history commits, before
    /// any line event. A later sideways stroke begins a fresh gesture. Same tick,
    /// same values: routing adds no delay, buffering or replay.
    func postHeldScroll(x:Int32,y:Int32,at point:CGPoint?) {
        guard !actionPause.paused else{finishNativeScroll(cancelled:true);return}
        guard x != 0 || y != 0 else{return}
        if y == 0 {postNativeScroll(x:x,y:0,at:point);return}
        finishNativeScroll(cancelled:true)
        let events=Self.wheelEvents(x:x,y:y,at:point)
        for event in events {
            let start=ProcessInfo.processInfo.systemUptime
            event.post(tap:.cghidEventTap)
            WandScrollTiming.shared.posted(since:start)
        }
        WandPointerEffects.postedScroll(events)
    }
    /// Smooth scrolling uses pixels for fine travel and wheel events for
    /// fast movement. Classify by the full stroke, before rounding deltas.
    /// A single horizontal tick of a diagonal page gesture must stay page input.
    func postSustainedScroll(x:Int32,y:Int32,at point:CGPoint?) {
        guard !actionPause.paused else{finishNativeScroll(cancelled:true);return}
        guard x != 0 || y != 0 else{return}
        if heldScroll.sustained.velocityY == 0 {postHeldScroll(x:x,y:y,at:point);return}
        finishNativeScroll(cancelled:true)
        func delivered(_ events:[CGEvent]) {
            if let point { heldScroll.sustained.postedWheel(x:x,y:y,at:point,now:ProcessInfo.processInfo.systemUptime) }
            WandPointerEffects.postedScroll(events,chromium:heldScroll.sustained.hasChromiumWheel)
        }
        if heldScroll.lastStepWasFine {
            // Keep diagonal page movement in one precise, unphased event.
            guard let event=CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:x==0 ? 1:2,
                                    wheel1:y,wheel2:x,wheel3:0) else{return}
            if let point {event.location=point}
            let start=ProcessInfo.processInfo.systemUptime
            event.post(tap:.cghidEventTap)
            WandScrollTiming.shared.posted(since:start)
            delivered([event])
            return
        }
        let events=Self.wheelEvents(x:x,y:y,at:point)
        for event in events {
            let start=ProcessInfo.processInfo.systemUptime
            event.post(tap:.cghidEventTap)
            WandScrollTiming.shared.posted(since:start)
        }
        if !events.isEmpty {delivered(events)}
    }
    /// A clear early flick owns this press, including its later up.
    /// Clear all tap recognizers now, before any physical-release ordering.
    func consumeEarlyScrollIntent(now:Double) {
        recenterGesture.cancel();tripleClick.cancel()
        pendingRecenter?.invalidate();pendingRecenter=nil
        heldScroll.recordEarlyStart(now:now)
        log(heldScroll.earlyVertical ? "VERTICAL_INTENT":"HORIZONTAL_INTENT", "ms", Int(heldScroll.elapsed(now:now)*1000), "reason", "clear stroke")
    }
    /// A completed sideways stroke hands its native gesture back to the app
    /// immediately. The held button may then start a fresh deliberate stroke.
    func finishHorizontalStrokeIfNeeded() {
        guard let boundary=heldScroll.sustained.takeHorizontalBoundary() else{return}
        if heldScroll.earlyHorizontal {
            log("HORIZONTAL_INTENT_END", "ms", Int(heldScroll.elapsed(now:ProcessInfo.processInfo.systemUptime)*1000),
                "reason", boundary == .cancelled ? "turn or interruption":"stroke ended")
        }
        finishNativeScroll(cancelled:boundary == .cancelled)
    }
    func postNativeScroll(x:Int32,y:Int32,at point:CGPoint?) {
        guard !actionPause.paused else{finishNativeScroll(cancelled:true);return}
        let beginning = !nativeScroll.active
        if let event=nativeScroll.update(x:x,y:y,at:point ?? currentPointerOrigin(),banner:heldScroll.bannerSwipe && heldScroll.dragging) {
            let start=ProcessInfo.processInfo.systemUptime
            event.post(tap:.cghidEventTap)
            WandScrollTiming.shared.posted(since:start)
            WandPointerEffects.postedScroll([event])
            if beginning {log("NATIVE_SCROLL_BEGIN")}
        }
    }
    /// Ends or cancels the open native gesture (a no-op when none is open).
    /// Every path that ends a held or chord scroll, starts a native drag, or
    /// tears the receiver down must come through here.
    func finishNativeScroll(cancelled:Bool) {
        if let event=nativeScroll.finish(cancelled:cancelled) {
            event.post(tap:.cghidEventTap)
            log(cancelled ? "NATIVE_SCROLL_CANCEL" : "NATIVE_SCROLL_END")
        }
    }
    func postScroll(x:Int32,y:Int32){
        // The two-button chord keeps its original line wheel events. Its raw
        // two-axis stream has no snapped axis, so it could not own a clean
        // sideways-only native gesture without flipping transports mid-chord.
        guard !actionPause.paused else{finishNativeScroll(cancelled:true);return}
        let events=Self.wheelEvents(x:x,y:y,at:scrollAnchor ?? circleAnchor)
        for event in events {event.post(tap:.cghidEventTap)}
        WandPointerEffects.postedScroll(events)
        scrollPostedX+=Int(x);scrollPostedY+=Int(y)
    }
    /// Formerly enableMouseAfterScroll; restoreMouseAfterScroll is retained as
    /// the existing release boundary. Ethan undid the scroll-turns-follow-off
    /// experiment (2026-11-01): restore the choice from before the scroll.
    /// A recording-start pause is newer and must still win. Touch controls use
    /// the current pad reading; older devices preserve the pre-scroll choice.
    /// Taps, native drags, lost telemetry and screenshots keep their own paths.
    func restoreMouseAfterScroll(hadScrollGesture:Bool=true){
        guard ready,!restoring else{return}
        // Ethan's touchpad owns follow, including a lift or touch during the
        // scroll. The old button-time choice belongs only to non-touch devices.
        // Found and fixed by GPT-6.1 Sol.
        let followAfter = (pointerInputPolicy.requiresTouch ? pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime) : scrollFollowBefore) && !recordingPointerPaused
        if followAfter {enterPointerMode()}
        motionFilter.reset();dwell.reset();dwell.follow(followAfter)
        dwell.requireFreshFastGesture()
        if followAfter {restDetection.pointerActivated()}else{restDetection.pointerStopped()}
        scheduleDwell()
        queue("global.wandPointerPauseUntil=0;setMouseFollow("+(followAfter ? "true":"false")+");")
        log(followAfter ? "SCROLL_FINISHED_MOUSE_ON":"SCROLL_FINISHED_MOUSE_OFF")
    }
    /// `released`: a physical release ended the chord scroll.
    func finishScroll(released:Bool=false){
        if scrollActive{log("SCROLL_END lines",scrollPostedX,scrollPostedY)}
        let wasActive=scrollActive
        scrollActive=false;scrollAnchor=nil;scrollWatchdog?.invalidate();scrollWatchdog=nil
        if wasActive {finishNativeScroll(cancelled:!released);WandPointerEffects.sink?.endScrollFeedback();if released {restoreMouseAfterScroll()}else{resumeHUDNavigation()}}
    }
    /// A mouse-button double tap is a global escape into pointing, not a mode action.
    /// Keep its recognition alive when the first tap closes a HUD or scroll.
    /// Ethan's triple-click screenshot shares its two clicks, so the centre
    /// waits out the third press's 0.3 s window rather than jumping before a
    /// screenshot anchor. No pointer motion is buffered or replayed meanwhile.
    /// Previously recognizeBottomRecenter.
    func recognizeMouseButtonRecenter(down:Bool,now:Double,receivedAt:Double?=nil)->Bool {
        if down {recenterSuppressButtons=false}
        // Ethan: this Sense build recentres on touchpad double-tap instead.
        guard !pointerInputPolicy.requiresTouch else{recenterGesture.cancel();return false}
        guard recenterGesture.edge(down:down,now:now) else{return false}
        pendingRecenter?.invalidate()
        let remaining=WandTripleClick.window-max(0,(receivedAt ?? now)-now)
        // The triple-click window starts at the physical second release. It
        // is not another300ms added after delayed delivery to the Mac.
        guard remaining >= -WandTripleClick.window else {pendingRecenter=nil;return true}
        let createdAt=ProcessInfo.processInfo.systemUptime
        let expires=createdAt+max(0,remaining)+WandTripleClick.window
        pendingRecenter=WandRunLoop.commonTimer(interval:max(0.001,remaining),repeats:false){[weak self] timer in
            guard let self,self.pendingRecenter === timer else{return}
            self.pendingRecenter=nil
            guard ProcessInfo.processInfo.systemUptime<=expires else{return}
            self.recenterPointer()
        }
        return true
    }
    /// Recenter only the mouse-button pointer lane; preserve the HUD button's HUD/review and speech.
    func recenterPointer() {
        guard ready,!restoring,!actionPause.paused,!screenshot.ownsPointer,AXIsProcessTrusted() else{return}
        invalidatePointerMotion()
        cancelCircleScroll();finishScroll();performPointer(pointerRouter.cancelAll());releaseButtons();motionFilter.reset()
        recenterSuppressButtons=true
        dwell.follow(true);restDetection.pointerActivated();scheduleDwell()
        queue("stopScroll();stopPointerTrack();scrollSuppress=false;global.wandCircleScrolling=false;setMouseFollow(true);")
        let bounds=CGDisplayBounds(CGMainDisplayID())
        let point=CGPoint(x:bounds.midX,y:bounds.midY)
        CGWarpMouseCursorPosition(point)
        settleRecenteredCursor(at:point)
        pointerOrigin.begin(at:point,now:ProcessInfo.processInfo.systemUptime)
        // Only a receive turn owns deliveryPoint. A timer-driven recenter
        // must not leave a stale centre for later timer-driven movement.
        if deliveryPoint != nil {deliveryPoint=point}
        log("POINTER_RECENTER")
    }
    /// One ordinary move to the centre through the same input queue as the
    /// wand's earlier events, so anything posted before the warp lands first
    /// and the cursor finishes at the centre.
    func settleRecenteredCursor(at point:CGPoint) {
        // Earlier movement was discarded before the warp. Sending it now
        // would briefly undo the centre, even if a centre event follows it.
        Self.mouseMovementEvent(buttons:0,from:point,to:point)?.post(tap:.cghidEventTap)
    }
    /// Ethan: double-click must never finish movements from before the reset.
    /// Keep the own-position history (late macOS feedback), but discard input
    /// work which has not been posted. Fresh physical movement stays immediate.
    func invalidatePointerMotion(padContactChanged:Bool=false) {
        circling.cancel()
        if !padContactChanged {
            WandPointerEffects.sink?.reset()
            // Resolve after the owning gesture updates its state. The recording
            // flame must resume after a recenter, never inside a screenshot.
            WandInputLane.shared.async { [weak self] in self?.refreshTrailPresence() }
        }
        // A pad edge invalidates queued movement, but it isn't a release
        // of the mechanical switch. A thumb can land halfway through tap one.
        // Keep clicks steady still checks travel and the actual click location.
        // Recentring, shortcuts and disconnects always break the sequence.
        if !padContactChanged || (!motionFilter.hasButtonJoltGuard && nativeClicks.pending == nil) {nativeClicks.cancel()}
        if nativeClicks.settlePressJump {nativeClicks.discardPadTravel()}
        cancelPointerCatchup()
        cancelPointerInterpolation()
        // A fresh follow/cancel/recenter boundary must not inherit a prior click hold.
        motionFilter.cancelPostClickHold()
        pointerMotionEpoch &+= 1
        pointerMotionCutoff=ProcessInfo.processInfo.systemUptime
        dwell.reset();dwellTimer?.invalidate();dwellTimer=nil
        senseVirtual?.discardPendingPointerMotion()
    }
    func refreshPointerDisplays() {
        heldScroll.interruptBanner()
        stopWriting()
        var ids=[CGDirectDisplayID](repeating:0,count:32),count:UInt32=0
        if CGGetActiveDisplayList(UInt32(ids.count),&ids ,&count) == .success {
            pointerDisplays=ids.prefix(Int(count)).map{CGDisplayBounds($0)}.filter{!$0.isEmpty}
        }
    }
    private var lastPulseUpdate = -Double.infinity
    private var lastPulseRate = -1.0
    private func updateScrollPulse(at now:Double) {
        // Use the existing continuation timer, never a per-IMU light packet.
        guard debugControlFlags[.activityPulses] == true,let senseVirtual,heldScroll.active,
              now-lastPulseUpdate>=0.05 else{return}
        let rate = heldScroll.lightSpeed
        guard abs(rate-lastPulseRate)>=0.5 || now-lastPulseUpdate>=0.5 else{return}
        lastPulseUpdate=now;lastPulseRate=rate
        senseVirtual.setPulseRate(voice:false,rate:rate)
    }
    func setCircleLight(_ active:Bool) {
        guard circleLight != active else{return};circleLight=active
        if !active {circleAnchor=nil;lastPulseUpdate = -Double.infinity;lastPulseRate = -1}
        if ready && !restoring {queue("global.wandCircleScrolling="+(active ? "true":"false")+";updateLights();")}
        if active && circleTimer == nil {
            circleTimer=WandRunLoop.commonTimer(interval:0.1,repeats:true){[weak self] _ in
                guard let self else{return}
                self.performPointer(self.pointerRouter.tick(now:ProcessInfo.processInfo.systemUptime))
            }
        } else if !active {circleTimer?.invalidate();circleTimer=nil}
    }
    /// Scroll chord, HUD and speech take over: drop unshown LOW motion and any circle.
    func cancelCircleScroll(){if heldScroll.dragging && !heldScroll.bannerSwipe {transition(to:0,at:deliveryPoint ?? currentPointerOrigin())};heldSafetyTimer?.invalidate();heldSafetyTimer=nil;finishNativeScroll(cancelled:true);heldScroll.reset();heldScrollAnchor=nil;flickScroll.reset();flickAnchor=nil;dwell.reset();scheduleDwell();performPointer(pointerRouter.interrupt());setCircleLight(false)}
    // Ethan: Review changes = eyes mode; Stage files = whole-file "bang" selection.
    // One Better Git selection across navigation, touch pauses and mode changes.
    func setWandShortcut(_ mode:String?) {
        guard let mode else {finishWandShortcut(commit:false);return}
        guard ready,!restoring,context.isFresh,["changes","files"].contains(mode),
              NSWorkspace.shared.frontmostApplication?.bundleIdentifier=="com.microsoft.VSCode" else{
            // A live session that cannot follow the newly selected mode is
            // cancelled now, never left running in the old one.
            if wandShortcutMode != nil && wandShortcutMode != mode {finishWandShortcut(commit:false)}
            return
        }
        if wandShortcutMode==mode{return}
        // Ethan's Review/Stage toggle keeps the same selection: switch the live
        // session in place rather than cancel it and start an empty one.
        if wandShortcutMode != nil {switchWandShortcut(to:mode);return}
        finishWandShortcut(commit:false)
        let now=ProcessInfo.processInfo.systemUptime
        wandShortcutMode=mode;wandShortcutX=navX;wandShortcutY=navY;wandShortcutTime=now
        wandShortcutCircle.reset();navStream.reset();navX=0;navY=0;wandShortcutX=0;wandShortcutY=0
        review.beginDetents(mode:mode,now:now)
        reviewTrace.boundary("begin",mode:mode,now:now)
        queue("setWandReviewTracking(true);")
        reviewTimer=WandRunLoop.commonTimer(interval:0.2,repeats:true){[weak self] _ in
            guard let self else{return}
            let now=ProcessInfo.processInfo.systemUptime
            if !self.context.isFresh || NSWorkspace.shared.frontmostApplication?.bundleIdentifier != "com.microsoft.VSCode" || now-self.wandShortcutTime>0.8 {
                self.finishWandShortcut(commit:false);return
            }
            _=self.review.detents(0,now:now)
            self.sendReview(self.review.tick(now:now))
        }
        log("WAND_REVIEW_SHORTCUT",mode)
    }
    /// Better Git keeps the existing selection and adds the file being
    /// viewed. Only the review circle restarts: the NAV stream, tracking
    /// light, heartbeat timer and transaction ID all carry on, so the next
    /// ratchet and the hold commit act in the new mode.
    func switchWandShortcut(to mode:String) {
        let now=ProcessInfo.processInfo.systemUptime
        sendReview(review.changeMode(mode,now:now))
        wandShortcutMode=mode;wandShortcutCircle.reset()
        reviewTrace.boundary("mode",mode:mode,now:now)
        log("WAND_REVIEW_MODE",mode)
    }
    func finishWandShortcut(commit:Bool) {
        guard wandShortcutMode != nil else{return}
        reviewTrace.boundary(commit ? "finish":"cancel",mode:wandShortcutMode)
        wandShortcutMode=nil;wandShortcutCircle.reset()
        sendReview(review.endDetents(commit:commit));reviewTimer?.invalidate();reviewTimer=nil
        if ready && !restoring {queue("setWandReviewTracking(false);")}
    }
    func exitSelectedReview(commit:Bool) {
        reviewExitTimer?.invalidate();reviewExitTimer=nil;reviewExitGesture.reset()
        finishWandShortcut(commit:commit);selectedReviewMode=nil
        controls.persistent("exitReview")
        log("WAND_REVIEW_EXIT",commit ? "stage set":"cancel set")
    }
    func beginReviewCommitHold(now:Double) {
        reviewTrace.boundary("middle down",mode:wandShortcutMode,now:now)
        reviewExitGesture.down(now:now)
        wandShortcutCircle.reset()
        reviewExitTimer=WandRunLoop.commonTimer(interval:WandReviewExitGesture.holdSeconds,repeats:false){[weak self] _ in
            self?.commitReviewHold(now:ProcessInfo.processInfo.systemUptime)
        }
    }
    func commitReviewHold(now:Double) {
        guard selectedReviewMode != nil,reviewExitGesture.commitIfHeld(now:now) else{return}
        commitSelectedReview()
    }
    /// Ethan's single HUD-button click in review waits out the double-click window
    /// (at most 0.3 s, approved) before exiting. Only review navigation pauses
    /// meanwhile; pointer motion is never buffered or delayed.
    func scheduleReviewTapTimeout() {
        guard let deadline=reviewExitGesture.tapDeadline else{return}
        reviewExitTimer?.invalidate()
        reviewExitTimer=WandRunLoop.commonTimer(interval:max(0.001,deadline-ProcessInfo.processInfo.systemUptime),repeats:false){[weak self] _ in
            // A superseded timer finds another deadline, or none, and does nothing.
            guard let self,self.reviewExitGesture.tapTimedOut(deadline:deadline) else{return}
            self.expireReviewTap()
        }
    }
    /// The window ended with one tap: leave the set unstaged, as a single
    /// click always did. This stays the local escape even if the context is stale.
    func expireReviewTap() {
        reviewExitTimer?.invalidate();reviewExitTimer=nil
        guard selectedReviewMode != nil,!restoring else{reviewExitGesture.reset();return}
        exitSelectedReview(commit:false)
    }
    func cancelReviewTap(_ reason:String) {
        guard reviewExitGesture.cancelTap() else{return}
        reviewExitTimer?.invalidate();reviewExitTimer=nil
        log("WAND_REVIEW_TAP_CANCELLED",reason)
    }
    /// A second short click asks Agentic Mouse, the one selection owner, to
    /// switch Review changes and Stage files. Nothing is staged here, and the
    /// local mode changes only on its selection acknowledgement.
    func requestReviewToggle(now:Double) {
        guard let mode=selectedReviewMode,ready,!restoring,context.isFresh else{log("WAND_REVIEW_TOGGLE_DROPPED");return}
        reviewExitGesture.toggleRequested(now:now)
        reviewTrace.boundary("toggle request",mode:wandShortcutMode,now:now)
        controls.persistent("toggleReview")
        log("WAND_REVIEW_TOGGLE_REQUESTED",mode)
    }
    func commitSelectedReview() {
        reviewExitTimer?.invalidate();reviewExitTimer=nil
        // Keep the held latch until HUD-button release: circling must not change the set,
        // including after this one staging action has already completed.
        guard let mode=selectedReviewMode else{return}
        sendReview(review.endDetents(commit:true))
        // Start another Better Git transaction lazily on the next ratchet. Keep
        // the live NAV stream, tracking timer and selected badge uninterrupted.
        review.beginDetents(mode:mode,now:ProcessInfo.processInfo.systemUptime)
        reviewTrace.boundary("commit",mode:mode)
        wandShortcutCircle.reset()
        log("WAND_REVIEW_COMMIT",mode,"continue")
    }
    func sendReview(_ requests:[WandReviewGesture.Request]){
        guard !requests.isEmpty else { return }
        let front = NSWorkspace.shared.frontmostApplication
        let code = front?.bundleIdentifier == "com.microsoft.VSCode" && front?.isActive == true ? front : nil
        let application = code?.bundleURL
        let pid = code?.processIdentifier ?? 0
        // A missed foreground check used to silently consume a sequence
        // number. Fail the whole selection, never send a later finish past it.
        let allowed = !actionPause.paused || requests.allSatisfy { $0.phase == "cancel" }
        reviewDelivery.submit(requests, app: allowed && application != nil ? pid : 0) { target, completion in
            guard let application, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
                completion(false); return
            }
            let config=NSWorkspace.OpenConfiguration();config.activates=false;config.addsToRecentItems=false
            NSWorkspace.shared.open([target],withApplicationAt:application,configuration:config){app,error in
                completion(error == nil && (app == nil || app?.processIdentifier == pid))
            }
        }
        for request in requests {
            reviewTrace.record(.init(kind:"request",t:ProcessInfo.processInfo.systemUptime,mode:request.mode,
                                    phase:request.phase,direction:request.direction))
            log("VSCODE_REVIEW_QUEUED",request.phase,request.direction,request.mode,"seq=\(request.seq)")
        }
    }
    func performPointer(_ actions:[WandPointerRouter.Action]) {
        // A drain can contain several frames. Carry a locally clamped point
        // through the batch; posting CGEvents need not update the system cursor
        // synchronously before the next frame is posted.
        var point=deliveryPoint ?? currentPointerOrigin()
        for action in actions {
            switch action {
            case .move(let dx,let dy): point=postPointerMove(dx:dx,dy:dy,from:point)
            case .scroll(let lines): postScroll(x:0,y:lines)
            case .circleLight(let on):
                if on {circleAnchor=point}
                setCircleLight(on)
            }
        }
        if deliveryPoint != nil {deliveryPoint=point}
        scheduleLowDelay()
    }
    // One one-shot timer for the earliest delayed LOW frame; never runs when idle.
    func scheduleLowDelay() {
        lowDelayTimer?.invalidate();lowDelayTimer=nil
        guard let due=pointerRouter.nextDue else{return}
        lowDelayTimer=WandRunLoop.commonTimer(interval:max(0,due-ProcessInfo.processInfo.systemUptime),repeats:false){[weak self] _ in
            guard let self else{return}
            self.lowDelayTimer=nil
            self.performPointer(self.pointerRouter.drain(now:ProcessInfo.processInfo.systemUptime))
        }
    }
    @discardableResult
    /// Where the next pointer event starts: the system cursor, unless it only
    /// lags the wand's own posted movement (`WandPointerOrigin`). macOS can
    /// report the wand's own position from several hundred ms earlier.
    func currentPointerOrigin()->CGPoint {
        return pointerOrigin.origin(system:WandPointerBounds.clamp(CGEvent(source:nil)?.location ?? .zero,to:pointerDisplays),
                                    now:ProcessInfo.processInfo.systemUptime)
    }
    /// Ethan's physical mouse and trackpad keep working alongside the wand.
    /// Observe only: these monitors never consume, delay or rewrite an event.
    /// Any mouse movement not posted by this receiver (physical devices report
    /// process 0; another app reports its own) ends the wand's ownership of the
    /// cursor at once, so a real mouse crossing the wand's recent path is never
    /// mistaken for macOS lagging behind the wand.
    func startPointerObservation() {
        let observation=WandPointerObservation { [weak self] event in
            if let native=NSEvent(cgEvent:event) {self?.observeExternalPointer(native)}
        }
        if observation.start() {
            pointerObservation=observation;log("POINTER_OWNERSHIP_OBSERVER","native passive");return
        }
        // Existing permissions may not permit the native listener. Preserve
        // physical mouse handover without opening a permission dialog.
        log("POINTER_OWNERSHIP_OBSERVER","AppKit fallback")
        DispatchQueue.main.async { [weak self] in
            guard let self else{return}
            let mask:NSEvent.EventTypeMask=[.mouseMoved,.leftMouseDragged,.rightMouseDragged,.otherMouseDragged,
                                              .leftMouseDown,.rightMouseDown,.otherMouseDown,.scrollWheel]
            self.pointerGlobalMonitor=NSEvent.addGlobalMonitorForEvents(matching:mask){[weak self] event in
                WandInputLane.shared.async {self?.observeExternalPointer(event)}
            }
            self.pointerLocalMonitor=NSEvent.addLocalMonitorForEvents(matching:mask){[weak self] event in
                WandInputLane.shared.async {self?.observeExternalPointer(event)}
                return event
            }
            log("POINTER_OWNERSHIP_MONITORS",self.pointerGlobalMonitor != nil,self.pointerLocalMonitor != nil)
        }
    }

    func observeExternalPointer(_ event:NSEvent) {
        guard let source=event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID),source != Int64(getpid()) else{return}
        // NSEvent.timestamp is seconds since startup, the clock of systemUptime.
        // (A raw HID-level CGEvent timestamp can use another clock; not used.)
        let now=ProcessInfo.processInfo.systemUptime
        // A late callback from before the Wand stroke must not erase it.
        let time = event.timestamp > 0 && event.timestamp <= now ? event.timestamp : now
        heldScroll.interruptBanner(at:time)
        if let pending=nativeClicks.pending,time>=pending.time {nativeClicks.cancel()}
        (WandPointerEffects.sink as? WandPointerTrail)?.externalPointer(at:time)
        // A stationary click or wheel takes the light away but does not
        // change the position used for the next real cursor movement.
        switch event.type {
        case .mouseMoved,.leftMouseDragged,.rightMouseDragged,.otherMouseDragged: break
        default: return
        }
        guard pointerOrigin.externalMovement(at:event.timestamp,now:now) else{return}
        // Bounded check for installed review: real mouse input, never the wand.
        if now-pointerExternalLoggedAt>=2 {
            pointerExternalLoggedAt=now
            log("POINTER_EXTERNAL_HANDOVER","pid",source,"ageMs",Int((now-event.timestamp)*1000))
        }
    }
    func stopPointerObservation() {
        pointerObservation?.stop();pointerObservation=nil
        DispatchQueue.main.async { [weak self] in
            guard let self else{return}
            if let monitor=self.pointerGlobalMonitor {NSEvent.removeMonitor(monitor);self.pointerGlobalMonitor=nil}
            if let monitor=self.pointerLocalMonitor {NSEvent.removeMonitor(monitor);self.pointerLocalMonitor=nil}
        }
    }
    func bannerPointer(_ action:WandHeldScroll.BannerPointer) {
        switch action {
        case .hide:
            // Use the same balanced hide as screenshot ink. A long hold
            // or a stalled input lane must never strand an invisible cursor.
            let cursor=WandInkCursor(visible:false)
            cursor.releaseIfStalled { }
            bannerCursor=cursor
        case .show:
            bannerCursor?.finish()
            bannerCursor=nil
        case .restore(let end,let press):
            guard ready,!restoring,!actionPause.paused,!recordingPointerPaused,
                  buttons==0,!screenshot.ownsPointer,!scrollActive,
                  pointerDisplays.contains(where:{$0.contains(press)}),
                  currentPointerOrigin()==end,pointerOrigin.latest==end,
                  let event=Self.mouseMovementEvent(buttons:0,from:press,to:press) else{return}
            // Same queue as the native drag and up, zero relative travel.
            // A separate synchronous warp can lose to an earlier queued drag.
            let receiving=deliveryPoint != nil
            invalidatePointerMotion()
            motionFilter.reset()
            event.post(tap:.cghidEventTap)
            pointerOrigin.moved(from:end,to:press,now:ProcessInfo.processInfo.systemUptime)
            if receiving {deliveryPoint=press}
            log("NOTIFICATION_POINTER_RETURN")
        }
    }
    func postPointerMove(dx:Int,dy:Int,from point:CGPoint)->CGPoint {
        guard !actionPause.paused else{return point}
        guard let delta=pointerInputPolicy.delta(x:dx,y:dy,at:ProcessInfo.processInfo.systemUptime) else{return point}
        var dx=delta.x,dy=delta.y
        guard !recordingPointerPaused || screenshot.ownsPointer else{return point}
        // Older non-touch devices retain their existing HUD ownership.
        guard pointerInputPolicy.permitsPointer(hudOpen:hudSession, operating:hudButtonHeld || hudEntryPress || pointerInHUD, allowHeldPointer:hasPointerDuringHUD) else{return point}
        // Judge a tap by what the hand did, before the landing guard, the
        // second-tap softening or a display edge changes what is shown.
        let readsTouch=touchRecenter.judgesDirection
        if readsTouch {touchRecenter.acceptedTravel(dx:dx,dy:dy,at:rawLastSample>0 ? rawLastSample:nil)}
        if pointerInputPolicy.jolts.armed && (!hudSession || pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD)) && !screenshot.ownsPointer {
            // Only a pad landing follows the Wand's clock. Switch edges and
            // earlier versions keep arrival time.
            let time=touchRecenter.landingTime(sample:rawLastSample,arrival:ProcessInfo.processInfo.systemUptime)
            if !pointerInputPolicy.jolts.allows(x:dx,y:dy,at:time) {
                touchRecenter.withheld(dx:dx,dy:dy)
                WandInputTiming.shared.droppedJolt()
                return point
            }
        }
        if readsTouch,buttons==0,!hudSession,!screenshot.ownsPointer,pointerInputPolicy.jolts.enabled,
           pointerInputPolicy.touched==true {
            (dx,dy)=touchRecenter.tapStep(dx:dx,dy:dy,age:0)
            if dx==0 && dy==0 {return point}
        }
        // Decide after aim filtering and before coalescing. Post the down
        // at the press point before the drag, including all held travel.
        if let held=nativeClicks.pending {
            guard dx != 0 || dy != 0 else{return point}
            let now=ProcessInfo.processInfo.systemUptime
            guard let travel=nativeClicks.padTravel(dx:dx,dy:dy,at:now) else {
                if held.settleAt==nil, let until=nativeClicks.pending?.settleAt, until<held.deadline {
                    _=WandRunLoop.commonTimer(interval:until-now,repeats:false){[weak self] _ in
                        guard let self,let step=self.nativeClicks.settledPadTravel(press:held.time,until:until),
                              self.pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime) else{return}
                        let origin=self.currentPointerOrigin()
                        guard self.commitPadPress(releasing:false,at:origin) else{return}
                        _=self.deliverPointerStep(dx:step.dx,dy:step.dy,from:origin)
                    }
                }
                return point
            }
            guard commitPadPress(releasing:false,at:point) else{return point}
            dx=travel.dx;dy=travel.dy
        }
        return deliverPointerStep(dx:dx,dy:dy,from:point)
    }
    func deliverPointerStep(dx:Int,dy:Int,from point:CGPoint)->CGPoint {
        // After ordinary aim and jolt checks, before coalescing or clipping.
        // V6 already read this step in `postPointerMove`. Never count it twice.
        let readsAfterGuard = !touchRecenter.judgesDirection
        if readsAfterGuard {touchRecenter.acceptedTravel(dx:dx,dy:dy,at:rawLastSample)}
        var dx=dx,dy=dy
        if readsAfterGuard, touchRecenter.acceptsLargerKnocks && touchRecenter.isSecondPress,
           buttons==0,!hudSession,!screenshot.ownsPointer,pointerInputPolicy.jolts.enabled,
           pointerInputPolicy.touched==true,let start=pointerInputPolicy.touchedAt {
            (dx,dy)=touchRecenter.tapStep(dx:dx,dy:dy,age:rawLastSample-start)
            if dx==0 && dy==0 {return point}
        }
        let delivery=catchUpPointerMove(dx:dx,dy:dy,from:point)
        if delivery.handled {return delivery.point}
        let point=delivery.point
        let newPoint=WandPointerBounds.clamp(CGPoint(x:point.x+CGFloat(dx),y:point.y+CGFloat(dy)),to:pointerDisplays)
        if hasPointerOutputInterpolation && isSense && motionFilter.path == .direct && !screenshot.ownsPointer {
            return queueInterpolatedPointerMove(dx:dx,dy:dy)
        }
        emitPointerMovement(from:point,to:newPoint,immediate:true)
        return newPoint
    }
    /// The same event emitter serves direct input and the approved interpolation
    /// trial. Only actual posts update own-position history and counters. — GPT-6.1 Sol
    func emitPointerMovement(from point:CGPoint,to newPoint:CGPoint,immediate:Bool=false) {
        // Fresh delivery keeps each accepted movement. Already-arrived overdue
        // steps may share one net event; optional interpolation divides only a
        // current step. Record actual posts, never an unposted click target. — GPT-6.1 Sol
        if let event=Self.mouseMovementEvent(buttons:buttons,from:point,to:newPoint) {
            if buttons==1 {heldScroll.bannerMovement(from:point,to:newPoint)}
            let start=ProcessInfo.processInfo.systemUptime
            event.post(tap:.cghidEventTap)
            // The ordinary movement average excludes drags and pen strokes.
            WandInputTiming.shared.posted(start:start,end:ProcessInfo.processInfo.systemUptime,
                immediate:immediate && buttons==0 && !screenshot.ownsPointer)
            pointerOrigin.moved(from:point,to:newPoint,now:ProcessInfo.processInfo.systemUptime)
            pointerTravel += abs(newPoint.x-point.x)+abs(newPoint.y-point.y)
            pointerEventsPosted += 1
            senseLink?.selectedInput(at:ProcessInfo.processInfo.systemUptime)
            experiment.postedPointerEvent()
            let inSample = WandPointerEffects.inPreview(newPoint)
            if !inSample, debugControlFlags[.agentFlowCircling] == true, recording.isRecording, trailAllowed,
               buttons == 0, !pointerRouter.mouseButtonHeld, !heldScroll.active, !scrollActive,
               !pointerInHUD, (circling.acceptsHUDPointer || (!hudSession && !hudButtonHeld && !hudActive)),
               selectedReviewMode == nil, handwriting == nil,
               !hasPointerPlayback {
                // A held HUD can still post ordinary pointer travel. Never
                // feed aim-only packets, a control adjustment, or cached deltas.
                if newPoint != point { circling.post(newPoint,at:ProcessInfo.processInfo.systemUptime) }
                else if !circling.acceptsHUDPointer { circling.cancel() }
            } else { circling.cancel() }
            if !inSample && !screenshot.ownsPointer && newPoint != point {
                // A second down alone can still be a double click. Wait for
                // an actual posted selection drag before marking it in purple.
                let selection = buttons & 1 != 0 && heldScroll.hasNativeMouseDrag && hasContextualMouseHold
                WandPointerEffects.sink?.move(to:newPoint,dragging:buttons != 0,selectionOrigin:selection ? point : nil)
            }
        }
        movementCount += 1
        if movementCount == 1 || movementCount % 100 == 0 { log("MOVEMENT_REPORTS_POSTED", movementCount, "events", pointerEventsPosted) }
    }
    var hasPointerPlayback=false
    var pointerPlayback=WandPointerPlayback()
    var pointerPlaybackTimer:Timer?
    var hasPointerCatchup = false
    var pointerCatchup = WandPointerCatchup()
    var pointerCatchupSampleTime: Double?
    var pointerCatchupCombined = 0
    var hasPointerOutputInterpolation = false
    var pointerInterpolation = WandPointerInterpolation()
    var pointerInterpolationTimer: Timer?

    /// Cancel at every input boundary, discarding the unposted target rather
    /// than moving to it on click, release, reconnect or a later reading. — GPT-6.1 Sol
    func cancelPointerInterpolation() {
        if pointerInterpolation.pending || pointerInterpolationTimer != nil {deliveryPoint=nil}
        pointerInterpolation.cancel()
        pointerInterpolationTimer?.invalidate();pointerInterpolationTimer=nil
    }
    func queueInterpolatedPointerMove(dx:Int,dy:Int,now:Double=ProcessInfo.processInfo.systemUptime)->CGPoint {
        let actual=currentPointerOrigin()
        if pointerInterpolation.expired(at:now) || (pointerInterpolation.pending && pointerInterpolation.lastPoint != actual) {
            cancelPointerInterpolation()
        }
        // Several fresh readings can arrive before a tick, including across
        // receive turns. Add each delta once to the pending endpoint, never
        // to a stale system cursor or a growing history of samples.
        let base=pointerInterpolation.targetPoint ?? actual
        let endpoint=WandPointerBounds.clamp(CGPoint(x:base.x+CGFloat(dx),y:base.y+CGFloat(dy)),to:pointerDisplays)
        pointerInterpolation.enqueue(from:actual,target:endpoint,buttons:buttons,now:now)
        if pointerInterpolation.pending && pointerInterpolationTimer == nil {
            pointerInterpolationTimer=WandRunLoop.commonTimer(interval:WandPointerInterpolation.tickSeconds) { [weak self] timer in
                guard let self,self.pointerInterpolationTimer === timer else {timer.invalidate();return}
                self.tickPointerInterpolation()
            }
        }
        return endpoint
    }
    func tickPointerInterpolation(now:Double=ProcessInfo.processInfo.systemUptime) {
        let actual=currentPointerOrigin()
        guard hasPointerOutputInterpolation,isSense,motionFilter.path == .direct,ready,!restoring,
              !actionPause.paused,!recordingPointerPaused,!scrollActive,!screenshot.ownsPointer,
              pointerInputPolicy.allowsPointer(at:now),
              pointerInputPolicy.permitsPointer(hudOpen:hudSession, operating:hudButtonHeld || hudEntryPress || pointerInHUD, allowHeldPointer:hasPointerDuringHUD),
              pointerInterpolation.lastPoint == actual else {cancelPointerInterpolation();return}
        guard let next=pointerInterpolation.next(at:now,buttons:buttons) else {cancelPointerInterpolation();return}
        let bounded=WandPointerBounds.clamp(next,to:pointerDisplays)
        if bounded != actual { emitPointerMovement(from:actual,to:bounded) }
        if !pointerInterpolation.pending {pointerInterpolationTimer?.invalidate();pointerInterpolationTimer=nil}
    }
    func handle(_ payload: String) {
        guard handwriting == nil else { return }
        // Raw motion and physical edges own the normal mouse trial; discard
        // legacy JavaScript click/drag packets so release cannot click twice.
        // Written by GPT-6.1 Sol.
        guard !pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD) else{return}
        let values = payload.split(separator: ",", omittingEmptySubsequences: false)
        guard values.count == 3, let x = Int(values[0]), let y = Int(values[1]), let b = Int(values[2]),
              (-4095...4095).contains(x), (-4095...4095).contains(y), (0...3).contains(b), !restoring, !scrollActive, AXIsProcessTrusted() else { return }
        handleFrame(x:x,y:y,b:b)
    }
    func handleFrame(x:Int,y:Int,b:Int,stopX:Int?=nil,stopY:Int?=nil,sampleSeconds:Double?=nil,pointerQuiet:Bool?=nil,fineMove:Bool=false,resting:Bool=false){
        // Screenshot mode owns the mouse button and the native button; the wand's legacy
        // button frames carry no motion in raw mode and must never act here.
        if screenshot.ownsPointer {return}
        // The device can finish an old release click after the global escape.
        if recenterSuppressButtons && b != 0 {return}
        if !heldScroll.hasNativeMouseDrag && (controlVersion.usesHeldScroll || heldScroll.hasExplicitMouseScroll) && (heldScroll.consumes(buttons:b) || pointerRouter.mouseButtonHeld) {dwell.reset();scheduleDwell();return}
        // V2/V3 owns native drags in the physical mouse-button hold. Firmware's
        // legacy drag/click queue must never relatch the Mac after release.
        if !heldScroll.hasNativeMouseDrag && (controlVersion.usesHeldScroll || heldScroll.hasExplicitMouseScroll) && b != 0 {return}
        reportCount += 1
        if reportCount == 1 { log("FIRST_DEVICE_REPORT_VALIDATED") }
        let point = deliveryPoint ?? currentPointerOrigin()
        // The router may drop a consumed hold's endpoint click; button changes are
        // applied before motion, at the position already shown.
        let routed=pointerRouter.frame(dx:x,dy:y,buttons:b,hud:false,now:ProcessInfo.processInfo.systemUptime)
        // A HUD session Agentic Mouse no longer shows never blocks clicks: the
        // same stale rule a HUD-button press applies, checked as the mouse moves.
        if hudSession {clearMissingHUD(now:ProcessInfo.processInfo.systemUptime)}
        // Stop-to-click follows the tuned stop counts on either pointer path.
        let gate = !pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime) ? "touch released" : manualClickExperiment ? "manual-click experiment" : WandClickGate.blocker(recordingPaused:recordingPointerPaused,mouseButtonHeld:pointerRouter.mouseButtonHeld,buttons:b,
                                       hudSession:hudSession,hudShown:context.isActive,scrollActive:scrollActive,
                                       hudOperating:hudButtonHeld || hudEntryPress || pointerInHUD)
        noteClickGate(gate)
        dwell.move(dx:stopX ?? x,dy:stopY ?? y,now:ProcessInfo.processInfo.systemUptime,eligible:gate == nil,pointerX:x,pointerY:y,sampleSeconds:sampleSeconds,pointerQuiet:pointerQuiet,fineMove:fineMove,resting:resting)
        scheduleDwell()
        if routed.buttons != b {log("CONSUMED_HOLD_CLICK_DROPPED")}
        transition(to: routed.buttons, at: point)
        performPointer(routed.actions)
    }
    /// `released`: the physical release, as opposed to lost telemetry or a
    /// screenshot taking over. A released scroll or quiet hold restores its prior follow choice.
    /// Previously finishBottomHold.
    func finishMouseButtonHold(now:Double,released:Bool=true) {
        heldSafetyTimer?.invalidate();heldSafetyTimer=nil;heldTargetToken=UUID()
        if pointerInputPolicy.hasNativeMouseDrag && !released {recenterGesture.cancel()}
        // Ethan: dragging is only while holding the mouse button. Release an orphaned
        // native down too, even if another path already cleared the hold.
        let releasingLeft=buttons & 1 != 0
        if buttons & 1 != 0 {transition(to:buttons & ~1,at:deliveryPoint ?? currentPointerOrigin())}
        if heldScroll.hasNativeMouseDrag {
            _=heldScroll.end(now:now);heldScrollAnchor=nil;setCircleLight(false)
            log("NATIVE_MOUSE_DRAG_UP",released ? "release":"cancelled")
            return
        }
        guard heldScroll.active else{
            // @BOTTOM 0 precedes @SCROLL E on the device. The chord owns
            // its open gesture until that end marker, not this mouse-button edge.
            if !scrollActive {finishNativeScroll(cancelled:true)}
            return
        }
        // A Sense press judged by its physical edges: a short tap that only
        // looked long because its release arrived late never counts as a
        // completed scroll, so it cannot turn mouse follow back on.
        let physicalDuration=released ? mouseButtonPhysicalTapDuration() : nil
        if released && ready && !restoring && !actionPause.paused && !screenshot.ownsPointer && AXIsProcessTrusted() {
            let first=heldScroll.finishPage(now:now,duration:physicalDuration)
            if first != 0 {
                if heldScroll.earlyVertical {consumeEarlyScrollIntent(now:now)}
                postSustainedScroll(x:0,y:first,at:heldScrollAnchor)
            }
        }
        let earlyScroll=heldScroll.hasEarlyScroll
        let physicalTap=(physicalDuration.map{$0<heldScroll.holdSeconds} ?? false) && !earlyScroll
        heldScroll.finishBanner(at:heldScrollAnchor,released:released && releasingLeft && !physicalTap)
        if physicalTap {log("BOTTOM_PHYSICAL_TAP",Int((physicalDuration ?? 0)*1000))}
        let completedScroll=heldScroll.scrollable && !heldScroll.dragging && (heldScroll.qualified(now:now) || earlyScroll) && !physicalTap
        let hadScrollGesture=heldScroll.hasScrollGesture
        // Legacy non-touch controls can stop follow without clicking. Touch
        // controls leave follow to the pad. Stillness stays in the dwell lane.
        // Physical duration wins when Bluetooth delivery is late; double/triple
        // taps retain their existing centring/screenshot behaviour.
        let shortRelease=physicalDuration.map{$0>=0 && $0<heldScroll.holdSeconds} ?? (heldScroll.elapsed(now:now)>=0 && !heldScroll.qualified(now:now))
        // Ethan: "long press ... don't do a scroll gesture ... turns off follow
        // mode without sending the click". Reuse the existing hold threshold and
        // physical timestamps: no new delay, and late delivery cannot turn a tap
        // into a quiet hold. Native dragging and lost telemetry keep their rules.
        // Ethan: "clicks should no longer do any stop-state stuff" now that
        // touch owns movement. A physical tap clicks even with the finger off;
        // it cannot stop or resume follow. Keep legacy non-touch choices intact.
        // Found and fixed by GPT-6.1 Sol.
        let stopWithoutClick = !pointerInputPolicy.requiresTouch && heldScroll.quietStopEnabled && released && !shortRelease && scrollFollowBefore && !heldScroll.hasScrollGesture && !heldScroll.dragging && !scrollActive
        let manualTap = !heldScroll.retiredPanel && (pointerInputPolicy.requiresTouch || manualClickExperiment) && released && shortRelease && !earlyScroll && (pointerInputPolicy.requiresTouch || scrollFollowBefore) && !heldScroll.dragging && !scrollActive
        let exitFollow = !pointerInputPolicy.requiresTouch && !manualClickExperiment && released && shortRelease && !earlyScroll && scrollFollowBefore && !heldScroll.dragging && !scrollActive
        if exitFollow && ready && !restoring && !actionPause.paused && !screenshot.ownsPointer && AXIsProcessTrusted() {
            dwell.follow(false);restDetection.pointerStopped();scheduleDwell()
            log("MOUSE_EXIT_WITHOUT_CLICK")
        }
        if manualTap && ready && !restoring && !actionPause.paused && !screenshot.ownsPointer && AXIsProcessTrusted() {
            // No double-click delay: the existing physical-time double/triple
            // recogniser follows this release and keeps its recenter/screenshot.
            WandInputTiming.shared.recognisedTap(duration:physicalDuration,at:ProcessInfo.processInfo.systemUptime)
            // Ethan aims on press. A down event then could activate a button
            // before we know this is a scroll, a HUD shortcut or a screenshot.
            // Keep the press location, post both edges there only for a tap.
            // No warp, queued travel, extra timer or speculative mouse down.
            let point=heldScroll.targetsPress ? (heldScrollAnchor ?? currentPointerOrigin()):currentPointerOrigin()
            transition(to:1,at:point,op1Tap:true);transition(to:0,at:point,op1Tap:true)
            senseVirtual?.clickLight();log("MANUAL_TAP_CLICK")
        }
        // A delayed short tap is not an accepted scroll. Cancel its native
        // phase so an app cannot commit history navigation on that release.
        if earlyScroll {
            log(heldScroll.earlyVertical ? "VERTICAL_INTENT_RELEASE":"HORIZONTAL_INTENT_RELEASE", "ms", Int(heldScroll.elapsed(now:now)*1000), "reason", released ? "release":"cancelled")
        }
        // Send only the unfinished current horizontal wheel interval, before
        // its ended event. Physical release caps it; stale tails are refused.
        if released && completedScroll && nativeScroll.active && heldScroll.sustaining {
            let physicalEnd=physicalDuration.map { now-heldScroll.elapsed(now:now)+$0 } ?? now
            let tail=heldScroll.sustained.finishHorizontalTick(now:min(now,physicalEnd))
            if tail.x != 0 {postSustainedScroll(x:tail.x,y:0,at:heldScrollAnchor)}
        }
        let completedBanner=heldScroll.bannerSwipe && heldScroll.dragging && !physicalTap
        finishNativeScroll(cancelled:!released || (!completedScroll && !completedBanner))
        WandPointerEffects.sink?.endScrollFeedback()
        heldScroll.finishEditorPress(accepted:released && completedScroll && !scrollActive,now:now)
        if heldScrollDiagnostics && heldScroll.sustaining && completedScroll {
            let reason=heldScroll.wheelTicks>0 ? (heldScroll.sustained.usedSmallPage ? "small-page":"sent") :
                heldScroll.sustained.summary.strokes==0 ? "no-stroke":"no-tick"
            log("V3_SCROLL_HOLD",heldScroll.sustained.report(seconds:heldScroll.elapsed(now:now),ended:released ? "release":"lost"),
                "ticks",heldScroll.wheelTicks,"result",reason,"page",heldScroll.sustained.hasConfirmedPage)
        }
        if heldScroll.dragging && !heldScroll.bannerSwipe {transition(to:0,at:deliveryPoint ?? currentPointerOrigin())}
        if heldScroll.end(now:now) {queue("global.wandPointerPauseUntil=0;")}
        heldScrollAnchor=nil;setCircleLight(false)
        if stopWithoutClick && ready && !restoring && !actionPause.paused && !screenshot.ownsPointer {
            dwell.follow(false);restDetection.pointerStopped();scheduleDwell()
            queue("global.wandPointerPauseUntil=0;setMouseFollow(false);")
            log("MOUSE_HOLD_STOP_WITHOUT_CLICK")
        } else if completedScroll && released {restoreMouseAfterScroll(hadScrollGesture:hadScrollGesture)}
    }
    /// Previously reconcileBottomHold.
    func reconcileMouseButtonHold(down:Bool,now:Double,reason:String,released:Bool=true) {
        // A latched screenshot drag outlives its tap's physical release.
        guard !screenshot.ownsPointer else{return}
        // V1's normal click pair is synchronous. After its physical release
        // edge, a later up sample can safely clear an orphaned device drag.
        if !controlVersion.usesHeldScroll && !heldScroll.hasNativeMouseDrag && !heldScroll.hasExplicitMouseScroll {
            if !down && !pointerRouter.mouseButtonHeld && buttons & 1 != 0 {
                transition(to:buttons & ~1,at:deliveryPoint ?? currentPointerOrigin())
                log("BOTTOM_HOLD_RECOVERED",reason)
            }
            return
        }
        guard controlVersion.usesHeldScroll || heldScroll.hasNativeMouseDrag || heldScroll.hasExplicitMouseScroll else{return}
        if down {heldScroll.confirmHeld(now:now);return}
        guard heldScroll.active || pointerRouter.mouseButtonHeld || buttons & 1 != 0 else{return}
        finishMouseButtonHold(now:now,released:released)
        performPointer(pointerRouter.mouseButton(down:false))
        dwell.reset();scheduleDwell();log("BOTTOM_HOLD_RECOVERED",reason)
    }
    func handleRaw(_ payload:String,sampleTime:Double?=nil){
        guard ready,!restoring else{return}
        let fields=payload.split(separator:",",omittingEmptySubsequences:false)
        guard fields.count==4 else{return}
        let v=fields.compactMap{Int($0)}
        // ±65535: the Sense's 500 deg/s range in Puck counts; a Puck never exceeds int16.
        guard v.count==4,(1...50000).contains(v[0]),(-65535...65535).contains(v[1]),(-65535...65535).contains(v[2]),(0...7).contains(v[3]) else{return}
        let now=ProcessInfo.processInfo.systemUptime
        WandInputTiming.shared.raw()
        // Screenshot mode precedes every ordinary mouse-button guard: its latched
        // drag must survive the latching tap's physical release.
        if handwriting != nil || screenshot.ownsPointer {handleScreenshotRaw(v,now:now,sampleTime:sampleTime);return}
        let released=heldScroll.active && v[3]&1 == 0
        reconcileMouseButtonHold(down:v[3]&1 != 0,now:now,reason:"motion button state")
        guard !released,!scrollActive,AXIsProcessTrusted() else{return}
        let gap=rawLastArrival>0 ? now-rawLastArrival : 0
        // Ethan's "playing catch-up" means delayed live delivery. A busy Mac
        // must not pretend the sensor stopped: keep smoothing/stillness state
        // across delivery stalls when physical readings remain continuous.
        // Puck has no per-line sample clock and retains its arrival-gap rule.
        // This neither skips nor combines motion, nor changes click timing.
        let sampledAt=sampleTime.flatMap{$0.isFinite ? $0:nil} ?? now
        let sensorGap=rawLastSample>0 ? sampledAt-rawLastSample : 0
        // Keep the physical held bit for scroll/click ownership above and below.
        // Ethan's native mouse drag uses normal aiming speed and processing;
        // the legacy LOW precision multiplier belongs only to older profiles.
        let heldPrecision=pointerInputPolicy.usesHeldPointerPrecision(mouseButtonDown:v[3]&1 != 0)
        // The drag has already won. Do not make a small selection prove
        // movement a second time to Holding still detection, even when both
        // click guards are off. Keep normal gain, touch and release checks.
        let pointerDrag=pointerInputPolicy.hasNativeMouseDrag && heldScroll.ownsPointerDrag(now:now)
        if pointerDrag && pointerInputPolicy.jolts.armed {pointerInputPolicy.jolts.reset()}
        // A held gesture uses the calibrated motion directly. No pointer
        // freeze or stillness gate, including on a fresh scroll after a tap.
        let gesture=pointerDrag || (heldScroll.active && heldScroll.scrollable && !heldScroll.hasDirectScrolling)
        // A second switch press starts a native drag before we can tell it
        // from a double click. Only that ambiguous path gets tap protection.
        // Scrolling and resolved single-hold drag targets always win.
        let repeatCandidate=pointerDrag && heldScroll.hasNativeMouseDrag && hasContextualMouseHold
        let tapGuard=pointerInputPolicy.hasNativeMouseDrag && (!heldScroll.active || repeatCandidate) ?
            recenterGesture.tapGuard(at:sampledAt,dragging:pointerDrag,version:motionFilter.clickVersion):nil
        // Only an ordinary free pointer can recover a slow start. Sharing
        // the raw feed with the HUD, a drag or a scroll must not give the
        // next aim any distance that belonged to that gesture.
        let ordinaryAim = v[3]&1 == 0 && buttons==0 && !heldScroll.active && !pointerRouter.mouseButtonHeld
            && !flickScroll.active && !hudSession && !hudButtonHeld && !hudEntryPress && !pointerInHUD
            && !recordingPointerPaused
            && (!pointerInputPolicy.requiresTouch || pointerInputPolicy.allowsPointer(at:now))
        let freeAim = ordinaryAim && !pointerInputPolicy.jolts.armed

        // Ethan lifts to reposition the Wand. The first @RAW after contact
        // can span that lift even though the filter and queued motion were
        // reset. Integrate only its time on the pad. Keep the reading itself,
        // including a deliberate instant reversal. No dead zone or wait.
        var interval=v[0]
        if rawLastSample==0, ordinaryAim, v[3]&4==0,
           pointerInputPolicy.requiresTouch, pointerInputPolicy.touchGateEnabled,
           let contact=pointerInputPolicy.touchedAt, let time=sampleTime, time.isFinite {
            // Both times are in Mac uptime. The board tap clock is relative.
            let elapsed=time-contact
            guard elapsed>0 else{return}
            if elapsed<Double(interval)*0.000001 {
                interval=max(1,Int((elapsed*1_000_000).rounded()))
            }
        }
        guard let sample=motionFilter.sample(rawX:v[1],rawY:v[2],microseconds:interval,held:heldPrecision,
            resetState:v[3]&2 != 0 || sensorGap>0.25,applyStillness:!gesture,tapGuard:tapGuard,freeAim:freeAim,
            pointerAim:ordinaryAim && selectedReviewMode==nil) else{return}
        rawLastArrival=now;rawLastSample=sampledAt
        // Held Switch App moves straight forward and back with real left/right
        // HIGH motion, reversals included. Ethan removed its circular latch:
        // "Just do normal scroll forward and backwards for the switch app
        // thing" (2026-10-29).
        if hudButtonHeld && !pointerRouter.mouseButtonHeld {
            if pointerInputPolicy.allowsHUDMotion(held:true,requireTouch:hasTouchGatedHUDAim,at:now) {hudButtonMouseX+=sample.highX}
            hudButtonMouseSampleAt=now
        }
        let startsWindow = rawWindowStart==0 || gap>0.25
        if startsWindow {
            rawWindowStart=now;rawReports=0;rawMaxGap=0
            if gap>0.25 {log("RAW_WINDOW_BOUNDARY_MS",Int(gap*1000),"follow",dwell.following,"held",v[3]&1 != 0)}
        }
        // A new window does not classify its preceding pause as a continuous
        // delivery maximum. Preserve that gap separately, without calling it
        // idle or a transport fault. Found by Gemini 4 Neon; fixed by GPT-6.1 Sol.
        rawReports+=1
        if !startsWindow {rawMaxGap=max(rawMaxGap,gap)}
        if now-rawWindowStart>=5 {
            log("RAW_DELIVERY",rawReports,"seconds",String(format:"%.2f",now-rawWindowStart),"maxGapMs",Int(rawMaxGap*1000))
            rawWindowStart=now;rawReports=0;rawMaxGap=0
        }
        // The mouse button owns its scroll/drag independently of follow. A HUD-only
        // flag must not discard those held samples when follow is off.
        if !heldScroll.hasNativeMouseDrag && (controlVersion.usesHeldScroll || heldScroll.hasExplicitMouseScroll) && heldScroll.active {
            dwell.reset();scheduleDwell()
            heldScroll.settleTarget(now:now)
            if heldScroll.probingPanel {
                pickUpWandPanel(dx:sample.x,dy:sample.y,now:now)
                if heldScroll.confirmedPanel {return}
            }
            if heldScroll.scrollable {
                let hadEarlyIntent=heldScroll.earlyHorizontal
                let lines=heldScroll.sample(x:sample.angularX,y:sample.angularY,dt:Double(v[0])/1_000_000,now:now,share:sample.pointerShare)
                if !hadEarlyIntent && heldScroll.earlyHorizontal {consumeEarlyScrollIntent(now:now)}
                finishHorizontalStrokeIfNeeded()
                // A Direct step goes out with the reading which produced it.
                // Reuse the timer's pause, ownership and expiry checks.
                if heldScroll.hasDirectStep(now:now) {heldSafetyTimer?.fire()}
                if lines != 0 {
                    setCircleLight(true)
                    let x: Int32=heldScroll.horizontal ? lines:0
                    let y: Int32=heldScroll.horizontal ? 0:lines
                    postHeldScroll(x:x,y:y,at:heldScrollAnchor)
                }
            } else {
                // V3–5 keep the press anchored and use only trackpad pixels.
                if heldScroll.bannerSwipe {
                    if hasNativeDragging && heldScroll.startDrag(now:now) {finishNativeScroll(cancelled:true)}
                    if heldScroll.dragging && sample.x != 0 {
                        postHeldScroll(x:heldScroll.bannerSwipePixels(dx:sample.x),y:0,at:heldScrollAnchor)
                    }
                    return
                }
                // A stationary hold must not open a notification on release.
                // Start the native down and first horizontal drag together, at
                // the press, without accumulating blocked or off-pad travel.
                let banner=heldScroll.fastBannerDrag
                if banner {
                    guard !heldScroll.lostBannerPointer,sample.x != 0, !actionPause.paused, !recordingPointerPaused,
                          pointerInputPolicy.allowsPointer(at:now),
                          pointerInputPolicy.permitsPointer(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD,allowHeldPointer:hasPointerDuringHUD) else{return}
                }
                // A native drag never starts inside an open scroll gesture.
                let started=hasNativeDragging && heldScroll.startDrag(now:now)
                if started {
                    finishNativeScroll(cancelled:true)
                    transition(to:1,at:heldScrollAnchor ?? deliveryPoint ?? .zero)
                }
                if heldScroll.dragging {
                    let point=(started && banner ? heldScrollAnchor:nil) ?? deliveryPoint ?? currentPointerOrigin()
                    let step=heldScroll.dragStep(dx:sample.x,dy:sample.y)
                    let moved=postPointerMove(dx:step.x,dy:step.y,from:point)
                    if deliveryPoint != nil {deliveryPoint=moved}
                }
            }
            return
        }
        // The touch pad owns Sense following, including a held widgets HUD.
        // Older profiles retain their HUD-only sample behavior. — GPT-6.1 Sol
        if v[3]&4 != 0 && !(pointerInputPolicy.requiresTouch && pointerInputPolicy.allowsPointer(at:now)) {return}
        if !heldScroll.hasNativeMouseDrag && (controlVersion.usesHeldScroll || heldScroll.hasExplicitMouseScroll) && pointerRouter.mouseButtonHeld {return}
        let wasFlick=flickScroll.active
        let flick=flickScroll.sample(x:sample.angularX,y:sample.angularY,dt:Double(v[0])/1_000_000,now:now,
            eligible:flickScrollEnabled && dwell.following && !pointerRouter.mouseButtonHeld && buttons==0)
        if flick.consumesPointer {
            // A flick turns motion readings into wheel lines mid-turn: show the
            // pointer motion before it first (currentPointerOrigin), then scroll there.
            flushPointerCatchup()
            if flickAnchor==nil {flickAnchor=currentPointerOrigin();setCircleLight(true)}
            dwell.reset();scheduleDwell()
            if flick.lines != 0 {for event in Self.wheelEvents(x:0,y:flick.lines,at:flickAnchor){event.post(tap:.cghidEventTap)}}
            return
        }
        flickAnchor=nil
        if wasFlick {setCircleLight(false);motionFilter.reset();dwell.reset();scheduleDwell();return}
        // The tuned filter's motion signal is the original click veto. Fine
        // Sense aiming extends the pause inside WandDwellClick, bounded by its
        // last visible step; an unbounded fine veto here (receiver186-190)
        // made invisible sub-pixel flicker postpone clicks after real stops.
        // While the Sense stillness gate holds the reading at rest, the tuned
        // filter's slowly decaying motion signal is not evidence of movement;
        // it would otherwise cancel stationary repeats and postpone stop clicks for
        // up to ~0.6 s after a stroke. Unchanged whenever the hand is not at rest.
        dwell.intent(sample.intent && !sample.resting,now:now)
        // Click settling is a separate decision from pointer output. Removing
        // Sense drift rejection must not silently disable the fast-stop click.
        handleFrame(x:sample.x,y:sample.y,b:buttons,stopX:sample.stopX,stopY:sample.stopY,sampleSeconds:Double(v[0])/1_000_000,pointerQuiet:sample.quietForClick,fineMove:sample.fineMoving,resting:sample.resting)
    }
    /// Bounded click telemetry: one line when the reason stop-to-click cannot
    /// act changes (never per frame), and the current reason in status.json.
    func noteClickGate(_ gate:String?) {
        guard gate != clickGate else{return}
        clickGate=gate
        log("CLICK_GATE",gate ?? "open")
        status()
    }
    func scheduleDwell(){
        dwellTimer?.invalidate();dwellTimer=nil
        guard ready,!restoring,!actionPause.paused,pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime),!manualClickExperiment,!recordingPointerPaused,!screenshot.ownsPointer,let due=dwell.nextDue else{return}
        dwellTimer=WandRunLoop.commonTimer(interval:max(0.001,due-ProcessInfo.processInfo.systemUptime),repeats:false){[weak self] _ in
            guard let self else{return};self.dwellTimer=nil
            guard self.ready,!self.restoring,!self.actionPause.paused,self.pointerInputPolicy.allowsPointer(at:ProcessInfo.processInfo.systemUptime),!self.manualClickExperiment,!self.screenshot.ownsPointer,!self.heldScroll.active,
                  WandClickGate.blocker(recordingPaused:self.recordingPointerPaused,mouseButtonHeld:self.pointerRouter.mouseButtonHeld,buttons:self.buttons,
                      hudSession:self.hudSession,hudShown:self.context.isActive,scrollActive:self.scrollActive,
                      hudOperating:self.hudButtonHeld || self.hudEntryPress || self.pointerInHUD)==nil,
                  AXIsProcessTrusted(),self.dwell.tick(now:ProcessInfo.processInfo.systemUptime) else{return}
            // Ethan (2026-10-31): "when I do a fast stop, it shouldn't move the
            // mouse back to the known position. It should just send the click.
            // Don't try and do anything clever." A stop-to-click, quick or
            // ordinary, is only a press and release where the cursor is shown
            // now. It never posts movement, warps, restores an earlier point or
            // replays readings. A mouse press carries an absolute position, so
            // the position must be the shown one: currentPointerOrigin() is the
            // system cursor, or, while macOS still reports any of the wand's own
            // earlier positions (measured up to 0.37 s late, 2026-10-31), the
            // newest of those moves. Do not use the raw system location here:
            // during that lag the press is queued after the moves and would
            // itself jump the cursor back to the click spot. Do not use
            // deliveryPoint, a hold anchor or a remembered
            // stop point. Any later pointer move belongs to the separate motion
            // path; this click must never reconstruct or restore a position.
            // tests/native-pointer-origin.test.mjs pins this.
            let point=self.currentPointerOrigin()
            self.transition(to:1,at:point);self.transition(to:0,at:point);log("HIGH_DWELL_CLICK")
            // The click freezes subsequent tremor, never warps back to a saved
            // click target. Deliberate movement releases the Sense-only hold.
            self.motionFilter.holdAfterAutomaticClick()
            self.senseVirtual?.clickLight()
            if self.dwell.lastClickWasFast {log("FAST_STOP_CLICK")}
            if self.dwell.lastClickWasSettled {log("SETTLED_STOP_CLICK")}
            // One line per repeat chain, not per 300 ms repeat.
            if self.dwell.lastClickWasRepeat && !self.repeatChainLogged {self.repeatChainLogged=true;log("REPEAT_STOP_CLICKS_STARTED")}
            if !self.dwell.lastClickWasRepeat {self.repeatChainLogged=false}
            if let diagnostic=self.dwell.lastClickDiagnostic {
                log("STOP_CLICK",self.dwell.lastClickWasFast ? "fast":(self.dwell.lastClickWasSettled ? "settled":"precision"),diagnostic)
            }
            // Re-arms only when repeats are enabled; single-shot schedules nothing.
            self.scheduleDwell()
        }
    }
    func handleIMU(_ payload:String){
        guard ready,!restoring else{return}
        let parts=payload.split(separator:",",omittingEmptySubsequences:false)
        guard (5...7).contains(parts.count),let x=Double(parts[0]),let y=Double(parts[1]),let z=Double(parts[2]),let gyro=Double(parts[3]),let held=Int(parts[4]),(0...1).contains(held),abs(x)<=32768,abs(y)<=32768,abs(z)<=32768,(0...100_000).contains(gyro) else{return}
        let now=ProcessInfo.processInfo.systemUptime
        if parts.count==7,let mask=Int(parts[6]),(0...7).contains(mask) {
            reconcileMouseButtonHold(down:mask&1 != 0,now:now,reason:"sensor button state")
        } else if held==0 {reconcileMouseButtonHold(down:false,now:now,reason:"all buttons released")}
        if !motionFilter.configured,parts.count>=6,parts[5]=="0" || parts[5]=="1" {dwell.intent(parts[5]=="1",now:now);scheduleDwell()}
        motionFilter.observeGravity(x:x/8192,y:y/8192,z:z/8192,rotation:gyro/100)
        if restDiagnosticsRemaining>0 {
            restDiagnosticsRemaining-=1
            log("REST_SAMPLE",x/8192,y/8192,z/8192,"gyro",gyro/100,"held",held,"follow",dwell.following,"parked",restDetection.parked)
        }
        let wasParked=restDetection.parked
        let events=restDetection.update(x:x/8192,y:y/8192,z:z/8192,gyro:gyro/100,now:now,buttons:held==1 || scrollActive || buttons != 0 || screenshot.ownsPointer,idle:!dwell.following && !hudSession)
        if !wasParked && restDetection.parked {
            // Remember the choice rest is about to hide, before put-down acts.
            restFollow.cameToRest(following:dwell.following)
            log("TABLE_REST_CONFIRMED", "reference",restDetection.hasReference,"follow",dwell.following,
                "sleepSeconds",Int(WandDeskSleep.seconds))
        }
        for event in events {
            switch event {
            case .probe:
                queue("wakeGyro();")
                probeTimer?.invalidate();probeTimer=WandRunLoop.commonTimer(interval:1.5,repeats:false){[weak self] _ in self?.queue("if(global.wandDeskSleeping)global.wandPowerDownGyro();else if(!moveLatched&&!hudOpen&&!scrollHeld)sleepGyro();")}
            case .pickedUp:
                probeTimer?.invalidate();probeTimer=nil
                // Ethan: waking returns to the state before rest. Mouse mode
                // comes back only if it was on, never while recording paused it.
                // Paused: rest detection still runs, but never changes follow or the HUD.
                guard !actionPause.paused else{log("AUTO_PICKUP_PAUSED");continue}
                let resume=restFollow.pickedUp(recordingPaused:recordingPointerPaused)
                guard !hudSession,resume else{log("AUTO_PICKUP_KEPT_STATE",dwell.following);continue}
                enterPointerMode();dwell.follow(true);queue("setMouseFollow(true);");log("AUTO_PICKUP")
            case .settling:
                dwell.inhibit(until:now+3);scheduleDwell()
            case .putDown:
                // Rest may sleep the LEDs, but an explicit HUD remains open.
                guard !hudSession,!actionPause.paused else{continue}
                cancelCircleScroll();enterPointerMode();dwell.follow(false);releaseButtons();queue("setMouseFollow(false);setHUDOpen(false);");log("AUTO_PUT_DOWN")
            }
        }
        if let sleeping=deskSleep.sample(parked:restDetection.parked,
                                        buttons:held==1 || scrollActive || buttons != 0 || screenshot.ownsPointer,now:now) {
            queue("if(typeof setWandDeskSleeping==='function')setWandDeskSleeping("+(sleeping ? "true":"false")+");")
            log(sleeping ? "DESK_SLEEP":"DESK_WAKE")
        }
        // Deep standby is button-wake only. Keep an explicit HUD,
        // review selection and dictation connected; sleep never owns those lanes.
        if deskSleep.deepSleeping,powerPolicyReady,standbyResume==nil,
           !hudSession,selectedReviewMode==nil,!recording.isRecording,!scrollActive,!screenshot.ownsPointer,held==0,buttons==0 {
            standbyResume=restFollow.remembered ?? dwell.following
            queue("if(typeof global.wandEnterDeepStandby!=='function'||!global.wandEnterDeepStandby())print('WAND_POWER_STANDBY_DENIED');")
            log("DEEP_STANDBY_REQUESTED")
        }
        // Rest detection owns pointer power only. It must never stop Agent Flow:
        // a still wand is not evidence that Ethan has finished speaking.

    }
    /// Ethan's "normal click": a plain single click, never inherited Command-click
    /// or an OS double-click made from two independent stop-to-click gestures.
    /// A mouse-button double-tap is classified by the wand router (recenter), not here.
    /// Ordinary native pointer motion includes relative distance as well as
    /// position. Some draggable controls consume deltaX/deltaY, not location.
    static func mouseMovementEvent(buttons:Int,from start:CGPoint,to end:CGPoint)->CGEvent? {
        let kind:CGEventType = buttons & 1 != 0 ? .leftMouseDragged : (buttons & 2 != 0 ? .rightMouseDragged : .mouseMoved)
        let button:CGMouseButton = buttons & 1 != 0 ? .left : (buttons & 2 != 0 ? .right : .left)
        guard let event=CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:end,mouseButton:button) else{return nil}
        event.setIntegerValueField(.mouseEventDeltaX,value:Int64((end.x-start.x).rounded()))
        event.setIntegerValueField(.mouseEventDeltaY,value:Int64((end.y-start.y).rounded()))
        return event
    }
    static func mouseButtonEvent(button:CGMouseButton,down:Bool,at point:CGPoint,clickCount:Int64=1)->CGEvent? {
        let kind:CGEventType = button == .left ? (down ? .leftMouseDown:.leftMouseUp) : (down ? .rightMouseDown:.rightMouseUp)
        guard let event=CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:button) else{return nil}
        event.flags=[]
        event.setIntegerValueField(.mouseEventClickState,value:clickCount)
        return event
    }
    func transition(to next: Int, at point: CGPoint, op1Tap:Bool=false) {
        // Paused: a held native button may still be released, never pressed.
        let next = actionPause.paused ? next & buttons : next
        if next != buttons { circling.cancel() }
        let pressPoint=op1Tap && heldScroll.targetsPress ? point:nil
        var point=pointerCatchupButtonPoint(next:next) ?? point
        if next != buttons && pointerInterpolation.pending {
            point=currentPointerOrigin();cancelPointerInterpolation()
        }
        // Drain the normal interpolation state, but never substitute a
        // pending animation destination for an accepted tap's press point.
        if let pressPoint {point=pressPoint}
        // Movement is posted immediately, so this edge naturally follows it.
        for (mask, button) in [(1, CGMouseButton.left), (2, CGMouseButton.right)] where buttons & mask != next & mask {
            let down = next & mask != 0
            if button != .left {nativeClicks.cancel()}
            if button == .left && !down && nativeClicks.pending != nil {
                guard commitPadPress(releasing:true,at:point) else{continue}
            }
            let count=button == .left ? nativeClicks.count(down:down,at:point,
                canWait:buttons==0 && next==1 && !op1Tap && heldScroll.hasNativeMouseDrag && hasContextualMouseHold) : 1
            if button == .left,down,let pending=nativeClicks.pending {
                // A quick release or confirmed drag resolves this earlier.
                // Never extend a press to wait for a jump or a third click.
                let delay=max(0,pending.deadline-ProcessInfo.processInfo.systemUptime)
                _=WandRunLoop.commonTimer(interval:delay,repeats:false){[weak self] _ in
                    guard let self,self.nativeClicks.pending?.time==pending.time else{return}
                    _=self.commitPadPress(releasing:false,at:self.currentPointerOrigin())
                }
                continue
            }
            postMouseEdge(button,down:down,at:point,count:count,op1Tap:op1Tap)
        }
        buttons = next
    }

    func commitPadPress(releasing:Bool,at point:CGPoint)->Bool {
        let allowed=buttons==1 && ready && !restoring && !actionPause.paused &&
            heldScroll.hasNativeMouseDrag && !screenshot.ownsPointer && !recordingPointerPaused &&
            pointerInputPolicy.nativeMouseOwnsButton(hudOpen:hudSession,operating:hudButtonHeld || hudEntryPress || pointerInHUD)
        guard let count=nativeClicks.commitPadPress(releasing:releasing,at:point,allowed:allowed) else{return false}
        guard postMouseEdge(.left,down:true,at:point,count:count,op1Tap:false) else{return false}
        nativeClicks.padDownPosted()
        return true
    }

    @discardableResult
    func postMouseEdge(_ button:CGMouseButton,down:Bool,at point:CGPoint,count:Int64,op1Tap:Bool)->Bool {
        let event=Self.mouseButtonEvent(button:button,down:down,at:point,clickCount:count)
        if event==nil {nativeClicks.cancel()}
        event?.post(tap:.cghidEventTap)
        if button == .left {heldScroll.bannerButton(down:down,at:point,posted:event != nil)}
        // Ethan wants to see a double click while the second press
        // is still down. The number already sent to macOS is the only
        // authority. Never infer a count from motion or pending taps.
        // Ethan wants the actual start of a drag to show while still.
        // A press on the pad can post count one. Preserve every native
        // count and let the trail distinguish this from a tap. — GPT-6.3 Astra
        if button == .left, down, event != nil,
           op1Tap || count > 1 || heldScroll.hasNativeMouseDrag || (heldScroll.dragging && !heldScroll.bannerSwipe) {
            WandPointerEffects.sink?.click(at:point,count:count,tap:op1Tap)
        }
        if button == .left && !down { WandPointerEffects.sink?.endSelection() }
        // Compare only the point sent for an accepted physical tap. Exclude
        // native drags, shortcuts, automatic clicks and failed event creation.
        if op1Tap,button == .left,down,let event {
            let sent=ProcessInfo.processInfo.systemUptime
            WandInputTiming.shared.postedTap(at:sent)
            if let result=op1Aim?.posted(event.location,at:sent) {
                aimFeedback.showClickAim(result)
            }
        }
        log("BUTTON",button == .left ? "LEFT":"RIGHT",down ? "DOWN":"UP","flags",event?.flags.rawValue ?? 0,"clickCount",event?.getIntegerValueField(.mouseEventClickState) ?? 0)
        return event != nil
    }
    func releaseButtons() { transition(to: 0, at: currentPointerOrigin()) }
    func stop() {
        // Ordinary quit and installer signals must not strand a partial image.
        // Complete (or fail) the bounded update before honoring this request.
        if senseUpdate.flow.busy {
            stopAfterSenseUpdate = true; log("STOP_DEFERRED_FOR_FIRMWARE_UPDATE"); return
        }
        receiverApplication.stopDashboard()
        cancelPointerCatchup()
        cancelPointerInterpolation()
        experimentTimer?.invalidate();experimentTimer=nil;experiment.stop()
        stopPointerObservation()
        recordingFire.stop()
        sendReview(review.cancel());reviewTimer?.invalidate();reviewTimer=nil
        dwell.follow(false);dwellTimer?.invalidate();dwellTimer=nil;probeTimer?.invalidate();probeTimer=nil
        pendingRecenter?.invalidate();pendingRecenter=nil;endScreenshot(reason:"receiver stopped",contextActive:false,forgetPress:true)
        guard !restoring else { return }; performPointer(pointerRouter.cancelAll());setCircleLight(false);restoring = true; retry?.cancel(); controls.cancel(); hudWatchdog?.invalidate(); releaseButtons()
        finishScroll();finishNativeScroll(cancelled:true);log("STOPPING"); status()
        if isSense {
            batteryHistory.disconnect()
            // Restore the program's sender, end the firmware session, then exit.
            if senseVirtual != nil { queue(restore) }
            senseLink?.end(restarting: FileManager.default.fileExists(atPath: support.appendingPathComponent("update.inprogress").path)); WandInputLane.shared.asyncAfter(deadline: .now() + 1) { self.batteryHistory.flush(); exitReceiver() }; return
        }
        // Preserve the low-power runtime, restoring only its original output sender.
        if device?.state == .connected && tx != nil { chunks = []; queue(restore); WandInputLane.shared.asyncAfter(deadline: .now() + 3) { exitReceiver() } }
        else { exitReceiver() }
    }
}
/// Finish diagnostic publication after input has stopped. — GPT-6.1 Sol
func exitReceiver() -> Never { diagnosticOutput.flush(); exit(0) }
let instanceLock = open(support.appendingPathComponent("receiver.lock").path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
guard instanceLock >= 0, flock(instanceLock, LOCK_EX | LOCK_NB) == 0 else { log("ALREADY_RUNNING"); exitReceiver() }
let application=NSApplication.shared
application.setActivationPolicy(.regular)
WandRecordingState.prepareNativeIdentity()
WandInputLane.shared.start()
let receiver = WandInputLane.shared.sync { WandReceiver() }
let receiverApplication = WandReceiverApplication(receiver: receiver)
application.delegate = receiverApplication
#if WAND_SPARKLE
MainActor.assumeIsolated { WandAppUpdate.shared.start(receiver) }
#endif
signal(SIGINT, SIG_IGN); signal(SIGTERM, SIG_IGN); signal(SIGUSR1, SIG_IGN)
let interrupt = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
let terminate = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
#if WAND_SPARKLE
func requestAppExit() {
    MainActor.assumeIsolated {
        if !WandAppUpdate.shared.terminateIfUpdating() { WandInputLane.shared.async { receiver.stop() } }
    }
}
interrupt.setEventHandler(handler: requestAppExit)
terminate.setEventHandler(handler: requestAppExit)
#else
interrupt.setEventHandler { WandInputLane.shared.async { receiver.stop() } }; terminate.setEventHandler { WandInputLane.shared.async { receiver.stop() } }
#endif
let maintenanceSignal = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
maintenanceSignal.setEventHandler { WandInputLane.shared.async { receiver.maintenance() } }
interrupt.resume(); terminate.resume(); maintenanceSignal.resume()
application.run()
