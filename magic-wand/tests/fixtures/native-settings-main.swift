// Inert Settings checks: the catalogue, validation, agent requests and the three
// file owners it saves through. No window, hardware, input or installed app. — Claude Opus 5.5
import AppKit

func log(_ values: Any...) {}

let folder = FileManager.default.temporaryDirectory.appendingPathComponent("wand-settings-" + UUID().uuidString)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: folder) }

/// Stands in for the receiver: holds the facts and records each save. — Claude Opus 5.5
final class FakeOwner: WandSettingsOwner {
    var settingsFacts: WandSettingsFacts
    var saved: [String] = []
    var failure: Error?
    var trailOptions: WandUserOptions?
    var recalibrations=0
    func recalibrateDesk(at now:Double){precondition(now.isFinite);recalibrations+=1}
    var resetCalled=false
    func restoreSavedSettings() throws {resetCalled=true}
    init(_ facts: WandSettingsFacts) { settingsFacts = facts }
    func persistAndApply(_ setting: WandSetting, _ value: WandSettingValue) throws {
        if let failure { throw failure }
        if let path = setting.trailLook, case .number(let look) = value {
            try trailOptions?.setValue(setting.rawValue, look)
            settingsFacts.trailMix[keyPath: path] = look
            saved.append(setting.rawValue)
            return
        }
        saved.append(setting.rawValue)
        switch (setting, value) {
        case (.controlVersion, .number(let version)):
            if let version = WandControlVersion(rawValue: version) { settingsFacts.controlVersion = version }
        case (.pointerSensitivity, .number(let percent)): settingsFacts.pointerGain = WandPointerSensitivity.gain(percent: percent)
        case (.batteryHistory, .flag(let enabled)): settingsFacts.batteryHistory = enabled
        case (.tapToClick, .flag(let enabled)): settingsFacts.tapToClick = enabled
        case (.pointerFiltering, .flag(let enabled)): settingsFacts.pointerFiltering = enabled
        case (.pointerSmoothing, .flag(let enabled)): settingsFacts.pointerSmoothing = enabled
        case (.pointerOutputInterpolation, .flag(let enabled)): settingsFacts.pointerOutputInterpolation = enabled
        case (.holdingStillDetection, .flag(let enabled)): settingsFacts.holdingStillDetection = enabled
        case (.touchToAimHUD, .flag(let enabled)): settingsFacts.touchToAimHUD = enabled
        case (.flickScroll, .flag(let enabled)): settingsFacts.flickScroll = enabled
        case (.orientationCompensation, .flag(let enabled)): settingsFacts.orientationCompensation = enabled
        case (.reviewAxisGestures, .flag(let enabled)): settingsFacts.reviewAxisGestures = enabled
        case (.wandGuide, .flag(let enabled)): settingsFacts.wandGuide = enabled
        case (.trailMix,.number(let value)): settingsFacts.trailMix.applyPreset(value)
        case (.trailLength,.number(let value)): settingsFacts.trailMix.length=value
        case (.screenshotLineColor,.number(let value)): settingsFacts.screenshotLineColor=value
        case (.hudAimSensitivity,.number(let value)): settingsFacts.hudAimSensitivity=value
        case (.recordingBrightness,.number(let value)): settingsFacts.recordingBrightness=value
        case (.maximumPointerStepMilliseconds,.number(let value)): settingsFacts.maximumPointerStepMilliseconds=value
        case (.pointerCatchup,.flag(let value)):settingsFacts.pointerCatchup=value
        case (.touchToMove,.flag(let value)):settingsFacts.touchToMove=value
        case (.nativeDragging,.flag(let value)):settingsFacts.nativeDragging=value
        case (.heldScrolling,.flag(let value)):settingsFacts.heldScrolling=value
        case (.pointerAcceleration,.flag(let value)):settingsFacts.pointerAcceleration=value
        case (.heldScrollSmoothing,.flag(let value)):settingsFacts.heldScrollSmoothing=value
        case (.quietMouseHold,.flag(let value)):settingsFacts.quietMouseHold=value
        case (.swapBottomKeys,.flag(let value)),(.verticalInversion,.flag(let value)),(.touchRecenter,.flag(let value)),(.touchLight,.flag(let value)),(.layeredRecording,.flag(let value)),(.hudRightClick,.flag(let value)),(.automaticCalibration,.flag(let value)),(.singleHoldResize,.flag(let value)),(.op1Aim,.flag(let value)),(.nativeTripleClick,.flag(let value)),(.screenshotTripleClick,.flag(let value)),(.nativeScrollCurve,.flag(let value)),(.scrollDirectionLock,.flag(let value)),(.pageRamp,.flag(let value)),(.smoothPageScroll,.flag(let value)),(.finePageScroll,.flag(let value)),(.pointerPlayback,.flag(let value)),(.gyroRotation,.flag(let value)),(.upwardAim,.flag(let value)),(.headerDrag,.flag(let value)),(.controlDrag,.flag(let value)),(.notificationDrag,.flag(let value)),(.debugBeamDrag,.flag(let value)),(.earlyScroll,.flag(let value)),(.elevationGain,.flag(let value)),(.appGestures,.flag(let value)),(.debugShortcut,.flag(let value)),(.onPadDoubleClick,.flag(let value)),(.padFreeDoubleClick,.flag(let value)),(.screenshotCursor,.flag(let value)),(.screenshotPreview,.flag(let value)),(.rainbowScreenshot,.flag(let value)),(.circleScreenshot,.flag(let value)),(.movableHUD,.flag(let value)), (.writingScreenshots,.flag(let value)), (.smoothHUDSelection,.flag(let value)), (.nearestHUDSelection,.flag(let value)), (.wandAnimations,.flag(let value)), (.pauseHUDOnTouch,.flag(let value)), (.pauseReviewOnTouch,.flag(let value)), (.editorHistory,.flag(let value)), (.hudTransitions,.flag(let value)), (.hudBackgrounds,.flag(let value)), (.calmHUDScenes,.flag(let value)), (.heldShortcuts,.flag(let value)), (.landingAim,.flag(let value)), (.reviewOutline,.flag(let value)), (.recordingEight,.flag(let value)), (.zonePlay,.flag(let value)), (.outerLevels,.flag(let value)), (.cinematicSpells,.flag(let value)), (.natureTrail,.flag(let value)), (.trailTransitions,.flag(let value)), (.writingDoubleClickExit,.flag(let value)), (.writingHistory,.flag(let value)), (.localInkReader,.flag(let value)), (.recordingLevel,.flag(let value)), (.speechUnavailable,.flag(let value)), (.freeAimCorrections,.flag(let value)), (.slowAimRecovery,.flag(let value)), (.customHUDAim,.flag(let value)), (.keepFollowUpsOpen,.flag(let value)), (.activityPulses,.flag(let value)), (.updateRoom,.flag(let value)), (.betterDoubleTap,.flag(let value)), (.relativeScrollBrake,.flag(let value)), (.clickAtPress,.flag(let value)), (.bedtimeTrail,.flag(let value)),(.recordingPreview,.flag(let value)),(.agentFlowCircling,.flag(let value)), (.calibrationNotice,.flag(let value)), (.spellStats,.flag(let value)), (.hudColours,.flag(let value)), (.parkedHUDTouch,.flag(let value)),(.pointerDuringHUD,.flag(let value)),(.sustainedScroll,.flag(let value)),(.fractionalPointer,.flag(let value)),(.longGapProtection,.flag(let value)),(.buttonJoltGuard,.flag(let value)), (.dropJoltGuard,.flag(let value)), (.resumeHUDSelection,.flag(let value)), (.directScrolling,.flag(let value)), (.scrollBrake,.flag(let value)):settingsFacts.controlFlags[setting]=value
        default: fatalError("validation let a wrong type through")
        }
    }
    var trials: [String] = []
    func applyForSession(_ setting: WandSetting, _ value: WandSettingValue) throws {
        if let path = setting.trailLook, case .number(let look) = value {
            if let failure { throw failure }
            settingsFacts.trailMix[keyPath: path] = look
            trials.append(setting.rawValue)
            return
        }
        // Keep the saved power value for reset. The controller overlays
        // temporary effects on that value without persisting them.
        if setting == .wandAnimations || setting == .sensorRate || WandSetting.previews[setting] != nil { trials.append(setting.rawValue);return }
        let savedBefore = saved
        try persistAndApply(setting, value)
        saved = savedBefore
        trials.append(setting.rawValue)
    }
}

func expectError(_ expected: WandSettingError, _ body: () throws -> Void, _ why: String) {
    do { try body(); preconditionFailure(why + ": no error") }
    catch { precondition(error as? WandSettingError == expected, why + ": \(error)") }
}
func text(_ url: URL) -> String { (try? String(contentsOf: url, encoding: .utf8)) ?? "" }
func mode(_ url: URL) -> Int { ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.posixPermissions] as? NSNumber)?.intValue ?? -1 }

// Ethan's current saved values: Sense, V3, Flick to scroll saved on, rotation on,
// nods off, direct pointer, Tap to click on, standard gain.
for value in WandTrailMix.valid {
    precondition(WandTrailMix(rawValue:value).rawValue == value)
}
precondition(WandTrailMix(rawValue:-1) == WandTrailMix() && WandTrailMix(rawValue:4096) == WandTrailMix())
let current = WandSettingsFacts(isSense: true, controlVersion: .sustainedV3, flickScroll: true,
                                orientationCompensation: true, reviewAxisGestures: false, pointerFiltering: false,
                                tapToClick: true, pointerGain: 1.1725, wandGuide: false,
                                connection: .ready(transport: "USB"), touchOnly: true,pointerSmoothing:true)
let owner = FakeOwner(current)
let settings = WandSettingsController(owner: owner)
let checkOwner=FakeOwner(current),checkController=WandSettingsController(owner:checkOwner)
checkOwner.settingsFacts.recalibrationUnavailable="Recording"
checkController.recalibrate()
precondition(checkOwner.recalibrations==0)
checkOwner.settingsFacts.recalibrationUnavailable=nil
checkController.recalibrate()
precondition(checkOwner.recalibrations==1 && checkOwner.saved.isEmpty && checkController.sessionValues.isEmpty)
// This recorder is separate from session trials. — GPT-6.3 Astra
precondition(checkController.state.flag(.batteryHistory) && !WandSetting.batteryHistory.supportsSession)
try checkController.change(.batteryHistory, .flag(false))
try checkController.resetSession()
precondition(!checkController.state.flag(.batteryHistory) && checkOwner.saved == ["batteryHistory"])
do {
    try checkController.change(.batteryHistory, .flag(true), scope: .session)
    preconditionFailure("a session trial changed logging")
} catch { precondition(!checkController.state.flag(.batteryHistory)) }
var scheduled: [() -> Void] = []
settings.schedule = { scheduled.append($0) }
var notified = 0
settings.onChange = { notified += 1 }

// Current values show as saved, never reset.
let state = settings.state
precondition(state.number(.hudAimSensitivity) == 125)
precondition(state.number(.controlVersion) == 3 && state.number(.pointerSensitivity) == 100)
precondition(state.flag(.tapToClick) && state.flag(.flickScroll) && !state.flag(.pointerFiltering))
precondition(state.unavailableReason(.flickScroll) == "Use Control V1.", "V3 ignores Flick to scroll")
precondition(state.unavailableReason(.tapToClick) == nil && state.unavailableReason(.pointerSensitivity) == nil)
let status = state.status
precondition((status["values"] as? [String: Any])?["pointerSensitivity"] as? Int == 100)
precondition((status["unavailable"] as? [String: Any])?.keys.sorted() == (WandSetting.previews.keys.map(\.rawValue)+["appGestures", "automaticCalibration", "controlDrag", "debugBeamDrag", "debugShortcut", "earlyScroll", "elevationGain", "flickScroll", "gyroRotation", "headerDrag", "nativeTripleClick", "notificationDrag", "onPadDoubleClick", "op1Aim", "padFreeDoubleClick", "pointerPlayback", "quietMouseHold", "screenshotCursor", "screenshotPreview", "sensorRate", "singleHoldResize", "upwardAim"]).sorted())
print("PASS: current values and availability")

// Trials have no save; an explicit saved choice wins even if the effective
// value already matches. A fresh process gets its saved defaults. — GPT-6.1 Sol
var legacy=current;legacy.holdingStillDetection=true
let trialOwner = FakeOwner(legacy)
// Keep the unowned test owner alive for the controller's whole lifetime.
let sessionController = WandSettingsController(owner: trialOwner)
try sessionController.change(.pointerSmoothing, .flag(false), scope: .session)
precondition(trialOwner.saved.isEmpty && !sessionController.state.flag(.pointerSmoothing))
precondition(sessionController.state.sessionValues[.pointerSmoothing] == .flag(false))
precondition(sessionController.sessionFlag(.pointerSmoothing, otherwise: true) == false, "reconnect refresh retains the trial")
try sessionController.change(.pointerSmoothing, .flag(false))
precondition(trialOwner.saved == ["pointerSmoothing"] && sessionController.state.sessionValues.isEmpty)
try sessionController.change(.pointerSmoothing, .flag(true), scope: .session)
trialOwner.failure = CocoaError(.fileWriteNoPermission)
do { try sessionController.change(.pointerSmoothing, .flag(false)); preconditionFailure("save must fail") } catch {}
precondition(sessionController.state.sessionValues[.pointerSmoothing] == .flag(true))
let restartedOwner = FakeOwner(current), restarted = WandSettingsController(owner: restartedOwner)
precondition(restarted.state.flag(.pointerSmoothing) && restarted.state.sessionValues.isEmpty)
expectError(.unavailable(.controlVersion, "This setting needs a saved change."), { try sessionController.change(.controlVersion, .number(1), scope: .session) }, "coupled mode is not a trial")
let sessionRequest = Data(#"{"version":1,"id":"0123456789abcdef0123456789abcdef","scope":"session","settings":{"holdingStillDetection":false}}"#.utf8)
precondition(WandSettingsRequest.parse(sessionRequest)?.scope == .session)
precondition(WandSettingsRequest.parse(Data(String(decoding:sessionRequest,as:UTF8.self).replacingOccurrences(of:"session",with:"forever").utf8)) == nil)
sessionController.apply(WandSettingsRequest.parse(sessionRequest)!)
precondition(sessionController.lastRequest?.errors["holdingStillDetection"] != nil, "native apply failure is a receipt error")
trialOwner.failure = nil
precondition(!restarted.state.flag(.pointerOutputInterpolation), "interpolation starts off")
try sessionController.change(.pointerOutputInterpolation, .flag(true), scope: .session)
precondition(sessionController.state.flag(.pointerOutputInterpolation) && !restarted.state.flag(.pointerOutputInterpolation))
try sessionController.change(.pointerOutputInterpolation, .flag(false), scope: .session)
try sessionController.change(.wandGuide, .flag(true), scope: .session)
sessionController.observeSessionFlag(.wandGuide, false)
precondition(sessionController.state.sessionValues[.wandGuide] == .flag(false), "closing the Guide updates its temporary choice")
print("PASS: session trials, save precedence and restart defaults")

// Sensitivity is a whole percentage of the standard gain; 100% is exactly 1.1725.
precondition(WandPointerSensitivity.gain(percent: 100) == 1.1725 && WandPointerSensitivity.percent(gain: 1.1725) == 100)
for percent in stride(from: 50, through: 200, by: 5) {
    precondition(WandPointerSensitivity.percent(gain: WandPointerSensitivity.gain(percent: percent)) == percent, "\(percent)%")
    precondition(WandSenseTuning.pointerGainRange.contains(WandPointerSensitivity.gain(percent: percent)), "\(percent)% in loader range")
}
precondition(WandPointerSensitivity.percent(gain: 1.466) == 125, "the earlier 25% boost reads as 125%")
print("PASS: sensitivity percentages")

// Validation and availability, with the visible wording.
expectError(.invalid(.controlVersion), { try settings.change(.controlVersion, .number(4)) }, "version 4")
expectError(.invalid(.pointerSensitivity), { try settings.change(.pointerSensitivity, .number(201)) }, "201%")
expectError(.invalid(.pointerSensitivity), { try settings.change(.pointerSensitivity, .number(49)) }, "49%")
expectError(.invalid(.tapToClick), { try settings.change(.tapToClick, .number(1)) }, "number for a flag")
expectError(.unavailable(.flickScroll, "Use Control V1."), { try settings.change(.flickScroll, .flag(false)) }, "flick in V3")
precondition(WandSettingError.invalid(.pointerSensitivity).message == "Use a whole number from 50 to 200.")
precondition(WandSettingError.invalid(.controlVersion).message == "Use 1, 2 or 3.")
let puck = WandSettingsState(facts: WandSettingsFacts(isSense: false, controlVersion: .scrollV2, flickScroll: false,
    orientationCompensation: true, reviewAxisGestures: false, pointerFiltering: false, tapToClick: false,
    pointerGain: 1.1725, wandGuide: false, connection: .searching, touchOnly: nil))
for setting in [WandSetting.pointerSensitivity, .pointerFiltering, .tapToClick] {
    precondition(puck.unavailableReason(setting) == "Needs a Sense wand.", setting.rawValue)
}
// Agent Flow's fire works with no Wand, so only the choices that shape it open up.
var fireFacts = puck.facts
fireFacts.recordingFire = true
let fire = WandSettingsState(facts: fireFacts)
precondition(puck.unavailableReason(.wandAnimations) == nil && puck.sessionUnavailableReason(.wandAnimations) == nil)
for setting in [WandSetting.trailMix, .trailLength, .cinematicSpells, .bedtimeTrail, .recordingPreview] {
    precondition(puck.unavailableReason(setting) == "Needs a Sense wand.", setting.rawValue)
    precondition(puck.sessionUnavailableReason(setting) != nil, setting.rawValue)
    precondition(fire.unavailableReason(setting) == nil, setting.rawValue)
}
precondition(fire.sessionUnavailableReason(.wandAnimations) == nil && fire.sessionUnavailableReason(.cinematicSpells) == nil)
for setting in [WandSetting.pointerSensitivity, .natureTrail, .trailTransitions, .recordingBrightness, .hudColours] {
    precondition(fire.unavailableReason(setting) == "Needs a Sense wand.", setting.rawValue)
}
precondition(owner.saved.isEmpty, "refused changes save nothing")
print("PASS: validation and availability")

// Unchanged values save nothing; a real change saves once and notifies once, later.
try settings.change(.tapToClick, .flag(true))
precondition(owner.saved.isEmpty && scheduled.isEmpty)
try settings.change(.pointerSensitivity, .number(105))
precondition(owner.saved == ["pointerSensitivity"] && owner.settingsFacts.pointerGain == 1.231125)
settings.stateMayHaveChanged()
precondition(scheduled.count == 1 && notified == 0, "coalesced and never synchronous")
scheduled.removeFirst()()
precondition(notified == 1)
settings.stateMayHaveChanged()
precondition(scheduled.isEmpty && notified == 1, "unchanged status schedules no UI turn or notification")
print("PASS: unchanged values and notifications")

// A failed save keeps the last working value and says why.
owner.failure = CocoaError(.fileWriteNoPermission)
do { try settings.change(.reviewAxisGestures, .flag(true)); preconditionFailure("save failure hidden") }
catch let error as WandSettingError {
    guard case .saveFailed(.reviewAxisGestures, _) = error else { preconditionFailure("\(error)") }
    precondition(error.message.hasPrefix("Couldn’t save. "))
}
precondition(!settings.state.flag(.reviewAxisGestures))
owner.failure = nil
print("PASS: save failures")

// Agent values are strict JSON types.
let guideValue = try WandSettingsState.parse(.wandGuide, json: true)
let percentValue = try WandSettingsState.parse(.pointerSensitivity, json: NSNumber(value: 110))
precondition(guideValue == .flag(true) && percentValue == .number(110))
for (setting, json) in [(WandSetting.wandGuide, NSNumber(value: 1) as Any), (.wandGuide, "true"),
                        (.pointerSensitivity, NSNumber(value: 100.5)), (.pointerSensitivity, true), (.controlVersion, "2")] {
    expectError(.invalid(setting), { _ = try WandSettingsState.parse(setting, json: json) }, "\(setting.rawValue) \(json)")
}
print("PASS: strict agent values")

// Requests: one exact shape; known settings in catalogue order, unknown last.
let id = String(repeating: "a1", count: 16)
func request(_ text: String) -> WandSettingsRequest? { WandSettingsRequest.parse(Data(text.utf8)) }
let ordered = request(#"{"version":1,"id":"\#(id)","settings":{"zeta":1,"wandGuide":true,"alpha":2,"controlVersion":1}}"#)
precondition(ordered?.settings.map(\.key) == ["controlVersion", "wandGuide", "alpha", "zeta"])
for bad in [#"{"version":2,"id":"\#(id)","settings":{"wandGuide":true}}"#,
            #"{"version":true,"id":"\#(id)","settings":{"wandGuide":true}}"#,
            #"{"version":1,"id":"\#(id.uppercased())","settings":{"wandGuide":true}}"#,
            #"{"version":1,"id":"abc","settings":{"wandGuide":true}}"#,
            #"{"version":1,"id":"\#(id)","settings":{}}"#,
            #"{"version":1,"id":"\#(id)","settings":{"wandGuide":true},"run":"x"}"#,
            #"{"version":1,"id":"\#(id)","settings":{"label":""#+String(repeating: "x", count: 1100)+#""}}"#] {
    precondition(request(bad) == nil, bad.prefix(60) + "…")
}
print("PASS: request shape")

// Each key succeeds or fails alone; V1 applies first, so Flick to scroll becomes available.
owner.saved = []
if let ordered = request(#"{"version":1,"id":"\#(id)","settings":{"flickScroll":false,"controlVersion":1,"pointerSensitivity":300,"bogus":true}}"#) {
    settings.apply(ordered)
} else { preconditionFailure("valid request refused") }
let result = settings.lastRequest
precondition(result?.id == id && result?.applied == ["controlVersion", "flickScroll"], "\(String(describing: result))")
precondition(result?.errors == ["pointerSensitivity": "Use a whole number from 50 to 200.", "bogus": "Unknown setting."])
precondition(owner.saved == ["controlVersion", "flickScroll"] && settings.state.number(.pointerSensitivity) == 105)
precondition(settings.state.unavailableReason(.tapToClick) == "Use Control V2 or V3.")
print("PASS: request results")

// Taking a request: private regular files only, always consumed, links never followed.
let requestPath = folder.appendingPathComponent(WandSettingsRequest.fileName).path
let body = Data(#"{"version":1,"id":"\#(id)","settings":{"wandGuide":true}}"#.utf8)
func place(_ mode: Int) throws {
    try body.write(to: URL(fileURLWithPath: requestPath))
    try FileManager.default.setAttributes([.posixPermissions: mode], ofItemAtPath: requestPath)
}
try place(0o600)
precondition(WandSettingsRequest.take(at: requestPath)?.settings.map(\.key) == ["wandGuide"])
precondition(!FileManager.default.fileExists(atPath: requestPath), "consumed")
try place(0o644)
precondition(WandSettingsRequest.take(at: requestPath) == nil && !FileManager.default.fileExists(atPath: requestPath), "shared file refused")
let target = folder.appendingPathComponent("target.request")
try body.write(to: target)
try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: target.path)
try FileManager.default.createSymbolicLink(atPath: requestPath, withDestinationPath: target.path)
precondition(WandSettingsRequest.take(at: requestPath) == nil, "link refused")
precondition((try? FileManager.default.destinationOfSymbolicLink(atPath: requestPath)) == nil, "link removed")
precondition(FileManager.default.fileExists(atPath: target.path), "link target untouched")
precondition(WandSettingsRequest.take(at: requestPath) == nil, "nothing pending")
print("PASS: request files")

// device.json: only the gain changes; the board, axes, retired inversion and private fields stay.
let device = folder.appendingPathComponent("device.json")
let deviceValue: [String: Any] = ["profile": "sense", "name": "", "note": "kept",
    "sense": ["id": "0123456789abcdef", "axes": ["-y", "+x", "+z"], "pointerGain": 1.1725, "hasVerticalInversion": true]]
try JSONSerialization.data(withJSONObject: deviceValue).write(to: device)
try WandDeviceConfiguration.savePointerGain(WandPointerSensitivity.gain(percent: 110), to: device)
let savedDevice = try JSONSerialization.jsonObject(with: Data(contentsOf: device)) as? [String: Any]
let savedSense = savedDevice?["sense"] as? [String: Any]
precondition(savedSense?["pointerGain"] as? Double == 1.28975 && savedSense?["hasVerticalInversion"] as? Bool == true)
precondition(savedSense?["id"] as? String == "0123456789abcdef" && savedSense?["axes"] as? [String] == ["-y", "+x", "+z"])
precondition(savedDevice?["note"] as? String == "kept")
precondition(mode(device) == 0o600)
let reloaded = WandDeviceConfiguration.load(from: device)
precondition(reloaded.sensePointerGain == 1.28975 && !reloaded.hasVerticalInversion, "vertical direction stays fixed")
for (name, original) in [("puck", #"{"profile":"puck","name":"Puck.js"}"#), ("corrupt", "{not json"),
                         ("damaged-sense", #"{"profile":"sense","sense":"damaged"}"#)] {
    let file = folder.appendingPathComponent(name + ".json")
    try Data(original.utf8).write(to: file)
    do { try WandDeviceConfiguration.savePointerGain(1.2, to: file); preconditionFailure(name + " rewritten") } catch {}
    precondition(text(file) == original, name + " unchanged")
}
do { try WandDeviceConfiguration.savePointerGain(5, to: device); preconditionFailure("out-of-range gain saved") } catch {}
print("PASS: device.json gain")

// feature-flags.json: other flags survive; a damaged file is refused, never replaced.
let flags = folder.appendingPathComponent("feature-flags.json")
let options = WandUserOptions(url: flags)
try Data(#"{"controlVersion":3,"flickScroll":true,"future":"kept"}"#.utf8).write(to: flags)
try options.set("reviewAxisGestures", true)
let savedFlags = try JSONSerialization.jsonObject(with: Data(contentsOf: flags)) as? [String: Any]
precondition(savedFlags?["future"] as? String == "kept" && savedFlags?["controlVersion"] as? Int == 3 && options.enabled("reviewAxisGestures"))
try Data("{damaged".utf8).write(to: flags)
do { try options.set("flickScroll", false); preconditionFailure("damaged flags replaced") } catch {}
precondition(text(flags) == "{damaged")
print("PASS: feature flags")

// experiment.json: Tap to click keeps the 416 Hz request and hidden panel, even
// before the receiver's first housekeeping tick has read the file.
let experimentURL = folder.appendingPathComponent("experiment.json")
try Data(#"{"version":1,"visible":false,"label":"Tap to click","sensorHz":416,"manualClick":true}"#.utf8).write(to: experimentURL)
let experiment = WandExperiment(url: experimentURL)
var experimentChanges = 0
experiment.onChange = { experimentChanges += 1 }
try experiment.setManualClick(false)
let savedExperiment = try JSONSerialization.jsonObject(with: Data(contentsOf: experimentURL)) as? [String: Any]
precondition(savedExperiment?["sensorHz"] as? Int == 416 && savedExperiment?["visible"] as? Bool == false)
precondition(savedExperiment?["label"] as? String == "Tap to click" && savedExperiment?["manualClick"] as? Bool == false)
precondition(!experiment.manualClick && experimentChanges == 1)
try Data("{damaged".utf8).write(to: experimentURL)
do { try experiment.setManualClick(true); preconditionFailure("damaged experiment replaced") } catch {}
precondition(text(experimentURL) == "{damaged" && !experiment.manualClick)
try FileManager.default.removeItem(at: experimentURL)
try experiment.setManualClick(true)
let created = try JSONSerialization.jsonObject(with: Data(contentsOf: experimentURL)) as? [String: Any]
precondition(created?["visible"] as? Bool == false && created?["sensorHz"] == nil && experiment.manualClick)
precondition(mode(experimentURL) == 0o600)
print("PASS: experiment Tap to click")

// The latest compiled defaults are independent of a user's saved/session values.
for key in [WandSetting.hudBackgrounds,.finePageScroll,.smoothHUDSelection,.slowAimRecovery,.nativeScrollCurve,.parkedHUDTouch,.hudColours,.resumeHUDSelection,.directScrolling,.pointerDuringHUD,.pointerFiltering,.pointerSmoothing,.pointerCatchup,.pointerPlayback,.pointerOutputInterpolation,.heldScrollSmoothing,.swapBottomKeys,.rainbowScreenshot,.screenshotCursor] {precondition(state.defaults[key.rawValue] as? Bool == false)}
precondition(state.defaults[WandSetting.smoothPageScroll.rawValue] as? Bool == false)
for key in [WandSetting.nearestHUDSelection,.wandAnimations,.calmHUDScenes,.earlyScroll,.movableHUD, .writingScreenshots, .heldShortcuts, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .scrollBrake,.holdingStillDetection,.scrollDirectionLock,.pageRamp,.touchLight,.layeredRecording,.automaticCalibration,.singleHoldResize,.nativeTripleClick,.gyroRotation,.upwardAim,.headerDrag,.controlDrag,.debugBeamDrag,.elevationGain,.debugShortcut,.appGestures,.onPadDoubleClick,.padFreeDoubleClick,.touchToMove,.fractionalPointer] {precondition(state.defaults[key.rawValue] as? Bool == true)}
precondition(state.defaults["landingAim"] as? Bool == false)
for trial in ["cinematicSpells", "natureTrail", "trailTransitions", "reviewOutline", "recordingEight", "zonePlay", "outerLevels"] { precondition(state.defaults[trial] as? Bool == true) }
precondition(state.defaults["longGapProtection"] as? Bool == false)
precondition(state.defaults["notificationDrag"] as? Bool == true && state.defaults["reverseBannerDrag"] == nil)
do {
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    precondition(!control.state.flag(.calibrationNotice) && control.state.flag(.automaticCalibration))
    try control.change(.calibrationNotice,.flag(true),scope:.saved)
    let saved = owner.settingsFacts
    try control.change(.calibrationNotice,.flag(false),scope:.session)
    precondition(!control.state.flag(.calibrationNotice) && control.state.flag(.automaticCalibration))
    let restored = FakeOwner(saved)
    precondition(owner.saved == ["calibrationNotice"] && WandSettingsController(owner:restored).state.flag(.calibrationNotice))
}
for key in [WandSetting.swapBottomKeys,.verticalInversion,.touchRecenter,.touchLight,.layeredRecording,.hudRightClick,.automaticCalibration,.singleHoldResize,.nativeTripleClick,.op1Aim,.screenshotTripleClick,.nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll,.finePageScroll,.pointerPlayback,.rainbowScreenshot,.gyroRotation,.upwardAim,.headerDrag,.controlDrag,.notificationDrag,.debugBeamDrag,.earlyScroll,.elevationGain,.debugShortcut,.appGestures,.onPadDoubleClick,.padFreeDoubleClick,.screenshotCursor,.screenshotPreview,.circleScreenshot,.movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .reviewOutline, .editorHistory, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch,.pointerDuringHUD,.sustainedScroll,.fractionalPointer,.longGapProtection,.buttonJoltGuard,.dropJoltGuard,.resumeHUDSelection,.directScrolling,.scrollBrake] {
 let owner=FakeOwner(current),control=WandSettingsController(owner:owner)
 for choice in [true,false,true] {try control.change(key,.flag(choice),scope:.session);precondition(control.state.flag(key)==choice)}
 precondition(owner.saved.isEmpty)
}
do {
 let owner=FakeOwner(current),control=WandSettingsController(owner:owner)
 let lock=control.state.flag(.scrollDirectionLock)
 try control.change(.smoothPageScroll,.flag(true),scope:.session)
 precondition(!control.state.flag(.nativeScrollCurve) && control.state.flag(.smoothPageScroll))
 try control.change(.nativeScrollCurve,.flag(true),scope:.session)
 precondition(control.state.flag(.nativeScrollCurve) && !control.state.flag(.smoothPageScroll))
 try control.change(.nativeScrollCurve,.flag(false),scope:.session)
 precondition(!control.state.flag(.nativeScrollCurve) && !control.state.flag(.smoothPageScroll))
 precondition(control.state.flag(.scrollDirectionLock)==lock && owner.saved.isEmpty)
}
do {
 let owner=FakeOwner(current), control=WandSettingsController(owner:owner)
 let still=control.state.flag(.holdingStillDetection)
 for choice in [WandSetting.freeAimCorrections,.slowAimRecovery,.freeAimCorrections] {
    try control.change(choice,.flag(true),scope:.session)
    precondition(control.state.flag(choice) && control.state.flag(.freeAimCorrections) != control.state.flag(.slowAimRecovery))
    precondition(control.state.flag(.holdingStillDetection)==still && owner.saved.isEmpty)
 }
}
let rateOwner=FakeOwner(current)
rateOwner.settingsFacts.sensorRateBaseline=416
rateOwner.settingsFacts.canSetSensorRate=true
let rateControl=WandSettingsController(owner:rateOwner)
precondition(rateControl.state.number(.sensorRate)==416)
for hz in [104,208,416,208] {
 try rateControl.change(.sensorRate,.number(hz),scope:.session)
 precondition(rateControl.state.number(.sensorRate)==hz && rateOwner.saved.isEmpty)
}
precondition((rateControl.state.status["resetValues"] as? [String:Int])==["sensorRate":416])
try rateControl.resetSession()
precondition(rateControl.state.resetValues.isEmpty)
precondition(rateControl.state.number(.sensorRate)==416 && rateControl.sessionValues.isEmpty)
for bad in [0,105,169,833,6660] {
 expectError(.invalid(.sensorRate),{try rateControl.change(.sensorRate,.number(bad),scope:.session)},"unsupported sensor rate")
}
expectError(.unavailable(.sensorRate,"Use the session buttons in Debug."),{try rateControl.change(.sensorRate,.number(104))},"rate changes stay temporary")
rateOwner.settingsFacts.canSetSensorRate=false
precondition(rateControl.state.sessionUnavailableReason(.sensorRate) != nil)
// All version menus share the native overlay. Replaying a stale choice
// as a saved setting or switching the owner must never downgrade Latest.
precondition(WandSetting.previews[.upwardAimVersion]?.labels.count==4)
let versionData = try JSONSerialization.data(withJSONObject: WandSetting.previewMenus)
let menus = try JSONSerialization.jsonObject(with: versionData) as! [String:[String:Any]]
precondition(menus["upwardAim"]?["restores"] as? [String:Int] == ["4":2])
precondition(menus["betterDoubleTap"]?["restores"] == nil, "a partial return is not the same behaviour")
let later = WandSetting.Preview(.upwardAim, ["A","B","C","D","E","F"], restores: [4:2,6:1])
precondition(later.menu(key:.upwardAimVersion)["restores"] as? [String:Int] == ["4":2,"6":1])
precondition(WandSetting.previews[.hudTapVersion]?.owner == .hudRightClick && WandSetting.previews[.hudTapVersion]?.labels == ["Switch apps instead of right-click","Right-click at the pointer"])
precondition(WandSetting.hudTransitions.defaultFlag && WandSetting.pauseHUDOnTouch.defaultFlag && WandSetting.pauseReviewOnTouch.defaultFlag && WandSetting.editorHistory.defaultFlag)
precondition(WandSetting.previews[.touchTapVersion]?.labels.count==7)
precondition(WandSetting.previews[.notificationVersion]?.owner == .notificationDrag &&
             WandSetting.previews[.notificationVersion]?.labels.suffix(2) == ["Drag with one press", "Return the pointer after dragging"])
precondition(WandSetting.previews[.pageRampVersion]?.owner == .pageRamp && WandSetting.previews[.pageRampVersion]?.labels.count==2)
precondition(WandSetting.previews[.earlyScrollVersion]?.owner == .earlyScroll && WandSetting.previews[.earlyScrollVersion]?.labels.count==4)
for (key,menu) in WandSetting.previews {
    let exported = menus[menu.owner.rawValue]!
    precondition(exported["key"] as? String == key.rawValue && exported["labels"] as? [String] == menu.labels)
    let history = exported["restores"] as? [String:Int] ?? [:]
    precondition(history.count == menu.restores.count && menu.restores.allSatisfy { history[String($0.key)] == $0.value })
    let fixture=FakeOwner(current),trial=WandSettingsController(owner:fixture)
    let normal=trial.state.value(menu.owner)
    precondition(menu.labels.count>=2 && trial.state.number(key)==0 && trial.state.defaults[key.rawValue] as? Int==0)
    precondition(trial.state.sessionUnavailableReason(key)==nil)
    precondition((try? trial.change(key,.number(1),scope:.saved))==nil)
    for v in 1..<menu.labels.count {
        try trial.change(key,.number(v),scope:.session)
        precondition(trial.state.value(menu.owner)==normal && trial.state.number(key)==v)
        precondition(trial.state.resetValues[key] == .number(0))
        try trial.change(menu.owner,.flag(!trial.state.flag(menu.owner)),scope:.session)
        precondition(trial.state.number(key)==v)
        try trial.change(key,.number(0),scope:.session)
        precondition(trial.sessionValues[key]==nil && trial.state.value(menu.owner) != normal)
        try trial.change(key,.number(v),scope:.session)
        let fresh=WandSettingsController(owner:fixture)
        precondition(fresh.state.number(key)==0)
        fixture.settingsFacts=current // Restore the saved snapshot in this inert owner.
        try trial.resetSession()
        precondition(trial.sessionValues.isEmpty && trial.state.value(menu.owner)==normal && trial.state.number(key)==0)
    }
    precondition(fixture.saved.isEmpty)
    for v in [-1,menu.labels.count,999] {
        expectError(.invalid(key),{try trial.change(key,.number(v),scope:.session)},"stale or future revision")
    }
    expectError(.invalid(key),{try trial.change(key,.flag(true),scope:.session)},"flags are not revisions")
}
let debugOwner=FakeOwner(current),debug=WandSettingsController(owner:debugOwner)
try debug.change(.maximumPointerStepMilliseconds,.number(10),scope:.session)
precondition(debug.state.number(.maximumPointerStepMilliseconds)==10 && debugOwner.saved.isEmpty)
expectError(.invalid(.maximumPointerStepMilliseconds),{try debug.change(.maximumPointerStepMilliseconds,.number(51),scope:.session)},"accepted input bounds")
debugOwner.settingsFacts.pointerFiltering=true
try debug.change(.pointerSmoothing,.flag(false),scope:.session)
precondition(!debug.state.flag(.pointerSmoothing) && debug.state.unavailableReason(.pointerSmoothing) != nil,"inactive mode retains selectable choice")
debugOwner.settingsFacts.roleButtonHeld=true
expectError(.unavailable(.swapBottomKeys,"Release both bottom keys first."),{try debug.change(.swapBottomKeys,.flag(true),scope:.session)},"role change cannot move a held action")
print("PASS: all debug choices, compiled defaults, inactive session trials and integration bounds")

var menuTitle = WandConnectionMenuTitle()
precondition(menuTitle.update(ready:true,paused:false) == "Connected")
precondition(menuTitle.update(ready:true,paused:false,saveFailed:true) == "Couldn’t save option")
precondition(menuTitle.update(ready:true,paused:false) == nil)
precondition(menuTitle.update(ready:true,paused:false,saveFailed:false) == "Connected")
precondition(menuTitle.update(ready:true,paused:false) == nil)
_ = menuTitle.update(ready:true,paused:false,saveFailed:true)
precondition(menuTitle.update(ready:true,paused:true) == "Connected · Wand actions paused")
precondition(menuTitle.update(ready:false,paused:true) == "Connecting…")

// Bedtime only changes the light. Compare a new install, a session preview,
// a persistent opt-out and reset without altering any part of the user's mix.
do {
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    precondition(WandSetting.agentFlowCircling.defaultFlag && control.state.flag(.agentFlowCircling))
    precondition(WandSetting.recordingPreview.defaultFlag && control.state.flag(.recordingPreview))
    precondition(WandSetting.bedtimeTrail.defaultFlag && control.state.flag(.bedtimeTrail))
    let original = control.state
    try control.change(.bedtimeTrail,.flag(false),scope:.session)
    precondition(!control.state.flag(.bedtimeTrail) && owner.saved.isEmpty)
    owner.settingsFacts = current  // The fake has no settings file to reload.
    try control.resetSession()
    precondition(control.state.flag(.bedtimeTrail) && control.sessionValues.isEmpty && owner.resetCalled)
    try control.change(.bedtimeTrail,.flag(false),scope:.saved)
    let restored = FakeOwner(owner.settingsFacts), saved = WandSettingsController(owner:restored)
    precondition(!saved.state.flag(.bedtimeTrail))
    for setting in [WandSetting.trailMix,.trailLength,.wandAnimations,.recordingBrightness,.pointerSensitivity] {
        precondition(saved.state.value(setting) == original.value(setting))
    }
    precondition(owner.saved == ["bedtimeTrail"])
}
// A saved light change cannot disturb the motion or session controls.
do {
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    precondition(!control.state.flag(.spellStats))
    let original = control.state.value(.wandAnimations)
    try control.change(.spellStats,.flag(true),scope:.saved)
    precondition(control.state.flag(.spellStats) && control.state.value(.wandAnimations) == original)
    let saved = owner.settingsFacts
    try control.change(.spellStats,.flag(false),scope:.session)
    precondition(!control.state.flag(.spellStats))
    let restored = FakeOwner(saved)
    precondition(owner.saved == ["spellStats"] && WandSettingsController(owner:restored).state.flag(.spellStats))
}
// Both Debug views and Settings observe one saved switch. A temporary
// ivy choice must not leak into the next launch when saving pictures.
do {
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    try control.change(.natureTrail,.flag(false),scope:.session)
    try control.change(.wandAnimations,.flag(true),scope:.session)
    let prior = control.state
    precondition(!control.state.flag(.hudBackgrounds))
    for enabled in [true,false] {
        try control.change(.hudBackgrounds,.flag(enabled))
        precondition(control.state.flag(.hudBackgrounds) == enabled)
        precondition(!control.state.flag(.natureTrail) && control.state.flag(.wandAnimations))
        precondition(control.state.flag(.calmHUDScenes) == prior.flag(.calmHUDScenes))
        let restored = FakeOwner(owner.settingsFacts)
        precondition(WandSettingsController(owner:restored).state.flag(.hudBackgrounds) == enabled)
    }
    precondition(owner.saved == ["hudBackgrounds","hudBackgrounds"])
}
// Saved master + independent session settings must not undo each other.
do {
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    let flags: [WandSetting] = [.bedtimeTrail, .smoothHUDSelection, .natureTrail, .spellStats, .agentFlowCircling]
    for (index,flag) in flags.enumerated() {
        try control.change(flag,.flag(index % 2 == 1),scope:.session)
    }
    try control.change(.trailLength,.number(130))
    let baseline = control.state
    try control.change(.wandAnimations,.flag(false))
    precondition(!control.state.flag(.wandAnimations))
    let restart = FakeOwner(owner.settingsFacts), fresh = WandSettingsController(owner:restart)
    precondition(!fresh.state.flag(.wandAnimations))
    try control.change(.wandAnimations,.flag(true),scope:.session)
    precondition(control.state.flag(.wandAnimations))
    try control.change(.wandAnimations,.flag(false))
    try control.change(.wandAnimations,.flag(true))
    for k in WandSetting.allCases where k != .wandAnimations {
        precondition(control.state.value(k)==baseline.value(k), k.rawValue)
    }
    var empty = current
    empty.isSense = false
    empty.recordingFire = false
    let emptyOwner = FakeOwner(empty), offline = WandSettingsController(owner:emptyOwner)
    try offline.change(.wandAnimations,.flag(false))
    precondition(!offline.state.flag(.wandAnimations))
}

// Test the real, keyed mailbox protocol. A user's selected look can be
// different in each mode, even while Power Mode or the trail is paused.
do {
    let keys: [WandSetting] = [.mouseTrailLook, .recordingTrailLook, .hudTrailLook]
    let choices = WandTrailMix.choices
    let ids = choices.compactMap { $0["id"] }
    precondition(Set(ids).count == choices.count && choices.allSatisfy { $0["name"]?.isEmpty == false })
    precondition(WandTrailMix.lookID(1) == "electricity" && WandTrailMix.lookID(2) == "fire")
    precondition(WandTrailMix.lookID(3) == "nature" && WandTrailMix.lookID(11) == "shoal")
    precondition(WandTrailMix.lookID(12) == "viaduct" && WandTrailMix.lookID(13) == "binary")
    precondition(WandTrailMix.lookID(14) == "quicksilver" && WandTrailMix.lookID(15) == "eddy")
    precondition(WandTrailMix.lookID(16) == "anemone" && WandTrailMix.lookID(17) == "bubble")
    let file = WandUserOptions(url: folder.appendingPathComponent("looks.json"))
    try file.set("hudBackgrounds", true) // explicit choice before the default changed
    let owner = FakeOwner(current), control = WandSettingsController(owner:owner)
    owner.trailOptions = file
    owner.settingsFacts.controlFlags[.hudBackgrounds] = file.enabled("hudBackgrounds")
    let initial = control.state
    precondition(initial.flag(.hudBackgrounds) && initial.defaults["hudBackgrounds"] as? Bool == false)
    precondition(initial.status["trailLooks"] as? [[String:String]] == choices)
    precondition(initial.status["trailTarget"] as? String == "mouseTrailLook")
    var target = WandTrailMix()
    precondition(target.trailTarget((hud:true,recording:true)) == .hudTrailLook)
    precondition(target.trailTarget((hud:true,recording:false)) == .hudTrailLook)
    precondition(target.trailTarget((hud:false,recording:true)) == .recordingTrailLook)
    precondition(target.trailTarget((hud:false,recording:false)) == .mouseTrailLook)
    target.hud = 0
    precondition(target.trailTarget((hud:true,recording:true)) == .recordingTrailLook)
    precondition(target.trailTarget((hud:true,recording:false)) == .mouseTrailLook)
    target.recording = 0
    precondition(target.trailTarget((hud:true,recording:true)) == .mouseTrailLook)
    var updates: [() -> Void] = []
    control.schedule = { updates.append($0) }
    var refreshed = 0
    control.onChangeForTrail = { refreshed += 1 }
    owner.settingsFacts.trailTarget = .hudTrailLook
    control.stateMayHaveChanged()
    precondition(initial.signature != control.state.signature)
    precondition(control.state.status["trailTarget"] as? String == "hudTrailLook")
    try control.change(.wandAnimations,.flag(false),scope:.session)
    try control.change(.natureTrail,.flag(false),scope:.session)
    let otherTrials = control.sessionValues
    for (i,key) in keys.enumerated() {
        precondition(initial.number(key) == 0 && initial.defaults[key.rawValue] as? Int == 0)
        for look in 0...choices.count {
            try control.change(key, .number(look), scope:.session)
            precondition(control.state.number(key) == look && file.read()[key.rawValue] == nil)
            if look != 0 { precondition(control.state.resetValues[key] == .number(0)) }
        }
        try control.change(key, .number(i + 1))
        precondition(control.state.sessionValues[key] == nil && file.read()[key.rawValue] as? Int == i + 1)
        for invalid in [-1,choices.count + 1,Int.max,Int.min] {
            expectError(.invalid(key), { try control.change(key,.number(invalid)) }, "invalid look")
        }
        expectError(.invalid(key), { try control.change(key,.flag(true),scope:.session) }, "look is numeric")
    }
    precondition(updates.count == 1 && refreshed == 0)
    updates.removeFirst()()
    precondition(refreshed == 1 && file.enabled("hudBackgrounds"))

    func attempt(_ key: String, _ raw: String, _ scope: String = "session", succeeds: Bool) {
        let body = #"{"version":1,"id":"\#(id)","scope":"\#(scope)","settings":{"\#(key)":\#(raw)}}"#
        control.apply(request(body)!)
        let receipt = control.lastRequest!
        precondition(receipt.id == id && receipt.applied == (succeeds ? [key] : []))
        precondition((receipt.errors[key] == nil) == succeeds)
    }
    attempt("mouseTrailLook","0",succeeds:true)
    attempt("recordingTrailLook","5",succeeds:true)
    attempt("hudTrailLook","6",succeeds:true)
    attempt("hudTrailLook","7",succeeds:true)
    let resets = control.state.status["resetValues"] as! [String:Any]
    precondition(resets["hudTrailLook"] as? Int == 3 && resets["mouseTrailLook"] as? Int == 1)
    // Reconnection reapplies the native overlay. A new process loads only saved choices.
    var reconnect = WandTrailMix(), fresh = WandTrailMix()
    reconnect.configureLooks(from: file.read(), settings: control)
    fresh.configureLooks(from: file.read(), settings: WandSettingsController(owner:owner))
    precondition(reconnect.mouseLook == 0 && reconnect.recordingLook == 5 && reconnect.hudLook == 7)
    precondition(fresh.mouseLook == 1 && fresh.recordingLook == 2 && fresh.hudLook == 3)
    reconnect.applyPreset(7)
    precondition(reconnect.rawValue == 7 && reconnect.hudLook == 7 && reconnect.recordingLook == 5)
    for bad in [true, NSNull(), "2", 1.5, -1, choices.count+1] as [Any] {
        fresh.configureLooks(from: ["hudTrailLook":bad],settings:WandSettingsController(owner:owner))
        precondition(fresh.hudLook == 0 && fresh.mouseLook == 0 && fresh.recordingLook == 0)
    }
    for bad in ["true",#""4""#,"-1","1.5",String(choices.count+1)] {
        attempt("hudTrailLook",bad,succeeds:false)
    }
    attempt("hudTrailLook","null","saved",succeeds:false)
    attempt("pointerTrail","null",succeeds:false)
    attempt("otherTrailLook","null",succeeds:false)
    // A save failure in the real file owner must keep this trial, all the
    // other choices and the original file intact.
    let broken = WandUserOptions(url: folder.appendingPathComponent("broken-looks.json"))
    try Data("{".utf8).write(to: broken.url)
    owner.trailOptions = broken
    attempt("hudTrailLook","7","saved",succeeds:false)
    precondition(text(broken.url) == "{" && file.read()["hudTrailLook"] as? Int == 3)
    owner.trailOptions = file
    owner.failure = CocoaError(.fileWriteNoPermission)
    attempt("hudTrailLook","null",succeeds:false)
    precondition(control.state.number(.hudTrailLook) == 7 && control.state.resetValues[.hudTrailLook] == .number(3))
    owner.failure = nil
    // V22 is still selectable, with its original brush and no custom look.
    try control.change(.pointerTrailVersion,.number(22),scope:.session)
    precondition(control.state.unavailableReason(.hudTrailLook) != nil)
    attempt("hudTrailLook","2",succeeds:false)
    attempt("mouseTrailLook","2","saved",succeeds:false)
    attempt("hudTrailLook","null",succeeds:true)
    precondition(control.state.number(.hudTrailLook) == 3 && control.state.sessionValues[.hudTrailLook] == nil)
    precondition(control.state.number(.recordingTrailLook) == 5 && control.state.number(.mouseTrailLook) == 0)
    try control.change(.pointerTrailVersion,.number(0),scope:.session)
    attempt("recordingTrailLook","5","saved",succeeds:true) // keep the current trial on restart
    attempt("mouseTrailLook","null",succeeds:true)
    precondition(control.state.number(.mouseTrailLook) == 1 && file.read()["recordingTrailLook"] as? Int == 5)
    precondition(control.sessionValues == otherTrials && file.enabled("hudBackgrounds"))
    precondition(puck.unavailableReason(.recordingTrailLook) != nil && fire.unavailableReason(.recordingTrailLook) == nil)
    precondition(fire.unavailableReason(.mouseTrailLook) != nil && fire.unavailableReason(.hudTrailLook) != nil)
    print("PASS: per-mode trail looks, single-mode restore and restart")
}
let mixOwner=FakeOwner(current),mixControl=WandSettingsController(owner:mixOwner)
precondition(mixControl.state.number(.trailMix)==WandTrailMix().rawValue)
precondition(mixControl.state.number(.trailLength)==100)
for length in [50,100,200,130] { try mixControl.change(.trailLength,.number(length)) }
for length in [49,201] {
    expectError(.invalid(.trailLength),{try mixControl.change(.trailLength,.number(length))},"invalid length")
}
for bits in [0,7,4095,2730] {
 try mixControl.change(.trailMix,.number(bits))
 precondition(mixControl.state.number(.trailMix)==bits && mixControl.state.number(.trailLength)==130)
}
for bits in [-1,4096] {
 expectError(.invalid(.trailMix),{try mixControl.change(.trailMix,.number(bits))},"invalid mix")
}
let lightOwner=FakeOwner(current), lightControl=WandSettingsController(owner:lightOwner)
precondition(lightControl.state.number(.recordingBrightness)==WandRecordingLight.defaultPeak)
precondition(lightControl.state.defaults["recordingBrightness"] as? Int == WandRecordingLight.defaultPeak)
for n in [WandRecordingLight.range.lowerBound,100,40] {
 try lightControl.change(.recordingBrightness,.number(n))
 precondition(lightControl.state.number(.recordingBrightness)==n)
}
for n in [0,101] {
 expectError(.invalid(.recordingBrightness),{try lightControl.change(.recordingBrightness,.number(n))},"invalid brightness")
}
precondition(lightOwner.saved == Array(repeating:"recordingBrightness",count:3))
precondition(lightControl.state.number(.pointerSensitivity)==state.number(.pointerSensitivity))

precondition(lightControl.state.number(.screenshotLineColor)==WandLineColour.cyan.rawValue)
for colour in WandLineColour.allCases {
 try lightControl.change(.screenshotLineColor,.number(colour.rawValue))
 precondition(lightControl.state.number(.screenshotLineColor)==colour.rawValue)
}
expectError(.invalid(.screenshotLineColor),{try lightControl.change(.screenshotLineColor,.number(0xff0000))},"red belongs to voice")
try lightControl.change(.rainbowScreenshot,.flag(true))
precondition(lightControl.state.flag(.rainbowScreenshot))

// Power Mode (Magic Trail) replaces the two previous switches. Preserve
// effective Off at upgrade, then let a single write turn everything on.
do {
    let file = folder.appendingPathComponent("power.json")
    let prefs = WandUserOptions(url: file)
    let master = WandSetting.wandAnimations.rawValue
    precondition(master == "wandAnimations" && WandSetting(rawValue: "pointerTrail") == nil)
    precondition(WandSetting.previews[.pointerTrailVersion]?.owner == .wandAnimations)
    for oldPower:Bool? in [nil, false, true] {
        for oldTrail:Bool? in [nil, false, true] {
            let visible = (oldPower ?? true) && (oldTrail ?? true)
            var saved: [String:Any] = ["hudBackgrounds":true, "natureTrail":false, "trailLength":160, "unknown":"keep"]
            saved[master] = oldPower
            saved["pointerTrail"] = oldTrail
            let data = try JSONSerialization.data(withJSONObject:saved)
            try data.write(to:file)
            let read = prefs.read()
            precondition((read[master] as? Bool ?? true) == visible && read["pointerTrail"] == nil)
            precondition((try? Data(contentsOf:file)) == data)
            try prefs.set(master,!visible)
            let fresh = WandUserOptions(url:file).read()
            precondition(fresh[master] as? Bool == !visible && fresh["pointerTrail"] == nil)
            precondition(fresh["trailLength"] as? Int == 160 && fresh["unknown"] as? String == "keep")
            precondition(fresh["hudBackgrounds"] as? Bool == true && fresh["natureTrail"] as? Bool == false)
            let disk = try JSONSerialization.jsonObject(with:Data(contentsOf:file)) as! [String:Any]
            precondition(disk["pointerTrail"] == nil && disk[master] as? Bool == !visible)
            let host = FakeOwner(current)
            host.settingsFacts.controlFlags[.wandAnimations] = visible
            let ctl = WandSettingsController(owner:host)
            func submit(_ fields:[String:Any], session:Bool=false) throws {
                let body:[String:Any] = ["id":String(repeating:"a",count:32), "version":1, "scope":session ? "session":"saved", "settings":fields]
                let request = WandSettingsRequest.parse(try JSONSerialization.data(withJSONObject:body))!
                ctl.apply(request)
                precondition(ctl.lastRequest?.errors.isEmpty == true && Set(ctl.lastRequest!.applied) == Set(fields.keys))
            }
            try submit(["pointerTrail":!visible],session:true)
            precondition(ctl.state.sessionValues == [.wandAnimations:.flag(!visible)] && host.saved.isEmpty)
            try submit([master:!visible])
            precondition(ctl.state.sessionValues.isEmpty && ctl.state.flag(.wandAnimations) == !visible)
            try submit([master:oldPower ?? true,"pointerTrail":oldTrail ?? true])
            precondition(ctl.state.flag(.wandAnimations) == visible && host.saved == [master,master])
            try submit(["pointerTrail":!visible])
            precondition(ctl.state.flag(.wandAnimations) == !visible && host.saved.last == master)
            let before = ctl.state
            ctl.apply(.init(id: String(repeating:"b",count:32), settings: [("pointerTrail", "invalid"),(master,visible)]))
            precondition(ctl.lastRequest?.errors.count == 2 && ctl.lastRequest?.applied == [] && ctl.state == before)
            try submit([master:visible],session:true)
            try ctl.resetSession()
            precondition(ctl.state.flag(.wandAnimations) == !visible)
        }
    }
    print("PASS: combined power migration and legacy request receipts")
}
