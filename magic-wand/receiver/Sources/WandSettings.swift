import Foundation
import Darwin

// Wand Receiver's everyday settings: one catalogue, one validator and one set of
// actions shared by the Settings window, the menu-bar Options menu and agent
// requests. Each value keeps its existing private owner (feature-flags.json,
// experiment.json, device.json, guide.json); nothing here is a second store.
// Diagnostics, mounting axes and vertical direction stay out:
// Ethan's adopted wire-side-up direction is a fixed receiver rule, not a choice,
// and touch-only following is the current Sense rule, not an opt-out. — Claude Opus 5.5

/// All six controls travel through Settings in one save, including a preset.
/// Two bits per channel, 0 off, 1 subtle, 2 standard, 3 strong. Keep this
/// order stable. Neither the picker nor the renderer owns a second preset.
struct WandTrailMix: Equatable {
    var movement = 2, drag = 2, scroll = 2, recording = 2, puff = 2, hud = 2
    // Ethan wants the length independent of the six preset controls.
    // Keep the packed value unchanged so old mixes and previews still work.
    static let lengthRange = 50...200
    var length = 100
    // Ethan wants to try a look on the moving Wand, independently in each
    // mode. A zero follows that mode's artwork. Changing a six-channel
    // preset or previewing an older renderer must leave these choices alone.
    var mouseLook = 0, recordingLook = 0, hudLook = 0
    var customLooks = false
    // V23 already lets Ethan choose a trail independently of the HUD border.
    static func offersLooks(_ version: Int) -> Bool { version == 0 || version >= 23 }
    var soil = false, followsWheel = false, scrollSprites = false
    // Receiver options and the selected version stay outside the six preset channels.
    var touchGlint = false, roaming = false, openSky = false, dragCue = false
    var expandedOrbit = false, modeCasting = false

    // Keep the six scenes when comparing earlier trails. V20 also keeps
    // the drag brackets and quieter waves Ethan uses while underlining.
    static func usesScrollSprites(_ version: Int) -> Bool { version == 0 || version >= 25 }

    mutating func configureRoamingTrail(version: Int) {
        soil = version == 0 || version >= 24
        followsWheel = soil
        scrollSprites = Self.usesScrollSprites(version)
        roaming = version == 0 || version >= 19
        dragCue = version == 0 || version >= 20
        expandedOrbit = version == 0 || version >= 21
        modeCasting = version == 0 || version >= 22
    }

    // Ethan wants the same spell to keep unfolding as long as he keeps
    // moving. Earlier Cinematic spells retain their own art and timing.
    var recordingEight = false
    private(set) var evolvingSpells = false
    private(set) var interactiveSpells = false
    private(set) var flowingSpells = false
    mutating func configureSpells(version: Int, enabled: Bool) {
        cinematicSpells = enabled
        living = freshTrail && version != 1
        changingWorlds = touchFlame && (version == 0 || version >= 3)
        wildlife = changingWorlds && (version == 0 || version >= 4)
        openSky = roaming && (version == 0 || version >= 4)
        evolvingSpells = enabled && openSky && modeCasting && customLooks && (version == 0 || version >= 5)
        interactiveSpells = evolvingSpells && (version == 0 || version >= 6)
        flowingSpells = interactiveSpells && (version == 0 || version >= 7)
    }

    // Ethan wants the illustrated universe behind the HUD even without ivy.
    // The active material controls the gesture, never the recording indicator.
    func usesParticles(hud: Bool) -> Bool { openSky && !(modeCasting && hud) }

    var fallingIvy = false, prominences = false, wildlife = false, keepChapter = false
    var loopCasting = false, wildCasting = false, touchFlame = false, changingWorlds = false
    var elementScroll = false, windFlame = false, freshTrail = false, living = false
    var cinematicSpells = false, natureTrail = false, trailTransitions = false
    var persistence: CGFloat { CGFloat(length) / 100 }
    static let valid = 0...0xfff
    var rawValue: Int {
        [movement, drag, scroll, recording, puff, hud].enumerated().reduce(0) {
            $0 | (min(3, max(0, $1.element)) << (2 * $1.offset))
        }
    }
}
extension WandTrailMix {
    init(rawValue bits: Int) {
        self.init()
        applyPreset(bits)
    }

    mutating func applyPreset(_ bits: Int) {
        guard Self.valid.contains(bits) else { return }
        movement = bits & 3
        drag = (bits >> 2) & 3
        scroll = (bits >> 4) & 3
        recording = (bits >> 6) & 3
        puff = (bits >> 8) & 3
        hud = (bits >> 10) & 3
    }

    // Saved choices are 1-based positions. Append new designs at the end.
    // The live renderer, native sampler and browser all use this same order.
    static let choices = [
        ["id":"electricity", "name":"Electricity"],
        ["id":"fire", "name":"Recording fire"],
        ["id":"nature", "name":"Realivy"]
    ] + LabLook.allCases.map { ["id": $0.rawValue, "name": $0.name] }
    static func lookID(_ value: Int) -> String? {
        guard value > 0, value <= choices.count else { return nil }
        return choices[value - 1]["id"]
    }

    enum LabLook: String, CaseIterable {
        case mica, sounding, crease, taut, lattice, caustic, clockwork, shoal
        case viaduct, binary, quicksilver
        case eddy, anemone, bubble
        var name: String {
            switch self {
            case .mica: return "Mica"
            case .sounding: return "Sounding Lines"
            case .crease: return "Crease"
            case .taut: return "Taut"
            case .lattice: return "Crystal Lattice"
            case .caustic: return "Prism Caustic"
            case .clockwork: return "Clockwork"
            case .shoal: return "Shoal"
            case .viaduct: return "Viaduct"
            case .binary: return "Twin Stars"
            case .quicksilver: return "Quicksilver"
            case .eddy: return "Eddies"
            case .anemone: return "Anemone"
            case .bubble: return "Bubble Wand"
            }
        }
    }
}

/// One everyday setting. The raw value is the stable name used in status.json
/// and in agent requests. Declaration order is application order: a control
/// version change settles before the choices whose availability depends on it.
/// — Claude Opus 5.5
// A saved colour remains selected when Rainbow is tried for one session.
// The overlay and the Wand light take the same RGB value at press time.
enum WandLineColour:Int,CaseIterable {
    case cyan=0x00FFFF, blue=0x3898FF, violet=0xA677FF, pink=0xFF54B7, white=0xFFFFFF
    var name:String {String(describing:self).capitalized}
}

enum WandSetting: String, CaseIterable {
    /// feature-flags.json `controlVersion` (1, 2 or 3). — Claude Opus 5.5
    case controlVersion
    /// Sense pointer gain as a whole percentage of the standard 1.1725
    /// (device.json `sense.pointerGain`). Ethan asked for the earlier 25% boost
    /// (1.466) to be undone, so his saved 1.1725 shows as exactly 100%. — Claude Opus 5.5
    case pointerSensitivity, hudAimSensitivity
    // HUD steering uses angles. The desktop pointer keeps its own saved gain.
    static let standardHUDAim = 125
    /// Peak of the red voice pulse, in percent. Other lights keep their brightness.
    case recordingBrightness, screenshotLineColor, trailMix, trailLength
    case mouseTrailLook, recordingTrailLook, hudTrailLook
    /// The experiment owner's `manualClick` (experiment.json): tap the mouse
    /// button to click instead of the automatic stop-to-click. — Claude Opus 5.5
    case tapToClick
    /// feature-flags.json `sensePointer: "tuned"`; Sense only, direct by default. — Claude Opus 5.5
    case pointerFiltering
    /// Independent direct-Sense processing trials. — GPT-6.1 Sol
    case pointerSmoothing, holdingStillDetection, gyroRotation, upwardAim, headerDrag, controlDrag, notificationDrag, debugBeamDrag, earlyScroll, elevationGain, debugShortcut, appGestures, onPadDoubleClick, padFreeDoubleClick, screenshotCursor, screenshotPreview, touchToAimHUD
    /// Net output for overdue steps already delivered together; no added wait. — GPT-6.1 Sol
    case pointerCatchup, pointerPlayback
    /// Ethan's approved, default-off output trial: up to3ms intentional delay. — GPT-6.1 Sol
    case pointerOutputInterpolation
    /// Independent development trials requested in the dashboard. — GPT-6.1 Sol
    case touchToMove, nativeDragging, heldScrolling, pointerAcceleration, heldScrollSmoothing, quietMouseHold
    /// feature-flags.json `flickScroll`; only Control V1 uses it. — Claude Opus 5.5
    case flickScroll
    /// feature-flags.json `orientationCompensation` ("Rotation-independent controls"). — Claude Opus 5.5
    case orientationCompensation
    /// feature-flags.json `reviewAxisGestures`: the disabled-by-default nod/shake review experiment. — Claude Opus 5.5
    case reviewAxisGestures
    /// The Wand Guide panel's saved visibility (guide.json). — Claude Opus 5.5
    case wandGuide
    /// Independent debug comparisons, with the existing behavior as their default.
    case swapBottomKeys, verticalInversion, touchRecenter, touchLight, layeredRecording, hudRightClick, automaticCalibration, singleHoldResize, op1Aim, nativeTripleClick, screenshotTripleClick, nativeScrollCurve, scrollDirectionLock, pageRamp, smoothPageScroll, finePageScroll, circleScreenshot, rainbowScreenshot, movableHUD, writingScreenshots, smoothHUDSelection, nearestHUDSelection, wandAnimations, pauseHUDOnTouch, pauseReviewOnTouch, editorHistory, autoSwitchWands, hudTransitions, hudBackgrounds, calmHUDScenes, heldShortcuts, landingAim, reviewOutline, recordingEight, zonePlay, outerLevels, cinematicSpells, bedtimeTrail, recordingPreview, agentFlowCircling, calibrationNotice, spellStats, natureTrail, trailTransitions, writingDoubleClickExit, writingHistory, localInkReader, recordingLevel, speechUnavailable, freeAimCorrections, slowAimRecovery, customHUDAim, keepFollowUpsOpen, activityPulses, updateRoom, betterDoubleTap, relativeScrollBrake, clickAtPress, hudColours, parkedHUDTouch, pointerDuringHUD, sustainedScroll, fractionalPointer, longGapProtection, buttonJoltGuard, dropJoltGuard, resumeHUDSelection, directScrolling, scrollBrake
    case maximumPointerStepMilliseconds
    // Pausing the log survives updates and Reset overrides. — GPT-6.3 Astra
    case batteryHistory
    /// Ethan's session-only refresh rate comparison. The experiment owns
    /// the baseline and firmware readback. This never edits experiment.json.
    case sensorRate
    // One native list feeds the Debug menus, session validation and
    // reset help. Zero always follows Latest. A historical choice names
    // a concrete behaviour, never a build, a date or an old saved value.
    // This overlay is process-local and cannot be written to preferences.
    // — GPT-6.3 Astra
    case stillnessVersion, freeAimVersion, filteringVersion, upwardAimVersion, releaseVersion, earlyScrollVersion, pageRampVersion, nativeCurveVersion, clickVersion, brakeVersion, relativeBrakeVersion, autoClickVersion, smoothPageVersion, resizeVersion, notificationVersion, finePageVersion, controlDragVersion, shortcutVersion, activityVersion, touchLightVersion, rainbowVersion, circlingVersion, touchTapVersion, hudTapVersion, padClickVersion, pointerTrailVersion, cinematicVersion
    // Ethan wants a shipped rollback to keep its own number, even once
    // it leaves Latest. Zero is a selection, never a version in this history.
    struct Preview {
        let owner: WandSetting
        let labels: [String]
        let restores: [Int: Int]

        init(_ owner: WandSetting, _ labels: [String], restores: [Int: Int] = [:]) {
            precondition(restores.allSatisfy { version, source in
                source > 0 && source < version && version <= labels.count
            })
            self.owner = owner
            self.labels = labels
            self.restores = restores
        }

        func menu(key: WandSetting) -> [String: Any] {
            var result: [String: Any] = ["key": key.rawValue, "labels": labels]
            if !restores.isEmpty {
                result["restores"] = Dictionary(uniqueKeysWithValues: restores.map { (String($0.key), $0.value) })
            }
            return result
        }
    }

    static let previews: [WandSetting: Preview] = [
        .stillnessVersion: .init(.holdingStillDetection, ["Straight restart", "Reject wandering", "Follow slow movement", "Start through wobble", "Follow uneven curves", "Keep tiny steps along your aim"]),
        .freeAimVersion: .init(.freeAimCorrections, ["Small corrections", "Follow a slow turn", "Count small movements", "Keep slow movement going"]),
        .filteringVersion: .init(.pointerFiltering, ["Original pointer filter", "Reduce sideways shake"]),
        .upwardAimVersion: .init(.upwardAim, ["Track shaft twist", "Keep screen right in 3D", "Aim past straight up", "Use the earlier aim after pickup"], restores: [4: 2]),
        .releaseVersion: .init(.dropJoltGuard, ["Straight lift, 8 pt limit", "Angled lift, 8 pt limit", "Angled lift, no distance limit"]),
        .earlyScrollVersion: .init(.earlyScroll, ["Strong flick only", "Slow strokes and short repeats", "Start sooner on a clear rising stroke", "Start at the speed of your tilt"]),
        .pageRampVersion: .init(.pageRamp, ["Small steps from the start", "Normal wheel steps on a fresh flick"]),
        .nativeCurveVersion: .init(.nativeScrollCurve, ["Ease boosts only", "Ease boosts and slow down"]),
        .padClickVersion: .init(.onPadDoubleClick, ["Drag from the first point", "Allow a small jolt on the second press", "Let a sudden jump settle for up to 20 ms"]),
        .hudTapVersion: .init(.hudRightClick, ["Switch apps instead of right-click", "Right-click at the pointer"]),
        .touchTapVersion: .init(.betterDoubleTap, ["Tap timing only", "Ignore moving touches", "Allow a small tap wobble", "Check both taps together", "Allow a larger tap jolt", "Check for a deliberate sweep", "Keep moving on two sideways sweeps"]),
        .clickVersion: .init(.buttonJoltGuard, ["200 ms, drag immediately", "300 ms, larger drag", "300 ms, fine drag", "200 ms, fine drag"]),
        .brakeVersion: .init(.scrollBrake, ["Fast scrolls only", "Allow shorter returns", "Reverse above 45°/s", "Follow return speed"]),
        .relativeBrakeVersion: .init(.relativeScrollBrake, ["Original turn through zero", "Turn sooner through zero", "Reverse sooner as you speed up", "Brake first or flick again", "Always brake on the first return", "Turn after fine control", "Easier second flick after slowing", "Reverse only at a crawl", "Flick away from the page edge"]),
        .autoClickVersion: .init(.tapToClick, ["Fixed pause", "Recognise a brisk stop", "Check settled aim"]),
        .smoothPageVersion: .init(.smoothPageScroll, ["Page pixels", "Earlier wheel handoff", "Keep swipe navigation"]),
        .resizeVersion: .init(.singleHoldResize, ["Accessibility API only", "Resize arrow and Accessibility API"]),
        .notificationVersion: .init(.notificationDrag, ["Drag the banner", "Drag with reversed pointer", "Swipe in place", "Short flick in the old direction", "Short flick in the opposite direction", "Drag with one press", "Return the pointer after dragging"]),
        .finePageVersion: .init(.finePageScroll, ["Full first line", "Fine first step"]),
        .controlDragVersion: .init(.controlDrag, ["Control at the pointer", "Check the whole slider track"]),
        .shortcutVersion: .init(.heldShortcuts, ["While the mouse is held", "Mouse first within 80 ms", "Until scrolling or dragging starts", "Hold either button until both are up"]),
        .activityVersion: .init(.activityPulses, ["Scroll and voice pulses", "Movement, HUD and voice level", "Dim red in quiet moments", "Gradual blue light", "Dim blue and pulse on selection"]),
        .touchLightVersion: .init(.touchLight, ["Blue touch", "Green touch", "Cyan touch", "Dim and bright blue"]),
        .cinematicVersion: .init(.cinematicSpells, ["The first universe", "Beyond the white room", "Changing worlds", "Safari at sunset", "Electric tesseract and folding flames", "Folding shapes and casting through drags", "Flowing lightning and living flames"]),
        .pointerTrailVersion: .init(.wandAnimations, ["Single streak", "Streams and bursts of light", "Anchored trails and recording embers", "Circles, lava and scroll limits", "Expanding circle trails", "Lift for flames", "Elemental trails", "Highlight selections", "Circle spells", "Double and triple clicks", "Figure eights and longer spells", "Fire bends with movement", "Forked lightning and a smaller flame", "Clear circles and wild spells", "A spark on touch", "Solar flares on turns", "Loop spells and forked lightning", "A glint on touch", "Spells across screens", "Drag start and calmer blue waves", "Echo Bells and Snapline Sling", "Circle in the HUD and change direction elsewhere", "Choose a trail for each mode", "Earth around the HUD vine", "Scroll with neon drops, fireballs and flowers"]),
        .circlingVersion: .init(.agentFlowCircling, ["Two and a half loops", "First clear loop", "Circles and repeated sweeps", "Whole subject"]),
        .rainbowVersion: .init(.rainbowScreenshot, ["Colour by point count", "Colour by distance"]),
    ]
    static let previewMenus: [String: Any] = Dictionary(uniqueKeysWithValues: previews.map { key, preview in
        (preview.owner.rawValue, preview.menu(key: key))
    })

    /// Compiled defaults. The Receiver also saves Power Mode and HUD backgrounds
    /// when requested from Debug. Other feature switches are session trials.
    var defaultFlag: Bool {
        switch self {
        // Ethan prefers a plain HUD. Only inherit this when no one has
        // already chosen backgrounds. Power Mode and ivy stay independent.
        case .hudBackgrounds: return false
        // The original HUD palette is the default. The colour trial only affects the menu.
        // Ethan prefers immediate boosts. The opposite-direction brake
        // works independently and remains available without this curve.
        // A slow start can lead into a fine correction in a different direction.
        // Only add back missed travel if the user opts in. Keep stillness separate.
        // Ethan dislikes the jump from a full first line to tiny steps.
        // V2 fixes the start, but Fine scroll steps stays opt-in for now.
        case .finePageScroll: return false
        // Ethan wants new trials on. The stats display is opt-in on other Macs.
        // Keep the deliberate Off choices for missed motion and the HUD animation.
        // Ethan prefers ordinary slowdown. Keep the trial available in Main.
        case .landingAim, .slowAimRecovery, .smoothHUDSelection, .calibrationNotice, .spellStats: return false
        case .nativeScrollCurve, .hudColours, .parkedHUDTouch, .resumeHUDSelection, .longGapProtection, .directScrolling, .pointerDuringHUD, .op1Aim, .swapBottomKeys, .verticalInversion, .pointerFiltering, .pointerSmoothing, .pointerCatchup, .pointerPlayback,
             .pointerOutputInterpolation, .heldScrollSmoothing, .rainbowScreenshot, .screenshotCursor, .smoothPageScroll, .flickScroll,
             .orientationCompensation, .reviewAxisGestures, .wandGuide, .quietMouseHold: return false
        default: return true
        }
    }

    /// Only independent, immediately applicable flags have session switches.
    /// Each trial restores its existing saved owner on reset. — GPT-6.1 Sol
    var supportsSession: Bool {
        if Self.previews[self] != nil || trailLook != nil {return true}
        switch self {
        case .swapBottomKeys, .verticalInversion, .touchRecenter, .touchLight, .layeredRecording, .hudRightClick, .automaticCalibration, .singleHoldResize, .op1Aim, .nativeTripleClick, .screenshotTripleClick, .pointerPlayback, .nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll, .finePageScroll, .circleScreenshot, .rainbowScreenshot, .gyroRotation, .upwardAim, .headerDrag, .controlDrag, .notificationDrag, .debugBeamDrag, .earlyScroll, .elevationGain, .debugShortcut, .appGestures, .onPadDoubleClick, .padFreeDoubleClick, .screenshotCursor, .screenshotPreview, .movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch, .pointerDuringHUD, .sustainedScroll, .fractionalPointer, .longGapProtection, .buttonJoltGuard, .dropJoltGuard, .resumeHUDSelection, .directScrolling, .scrollBrake, .maximumPointerStepMilliseconds, .sensorRate,
             .touchToMove, .nativeDragging, .heldScrolling, .pointerAcceleration, .heldScrollSmoothing, .quietMouseHold, .tapToClick,
             .pointerSmoothing, .pointerCatchup, .pointerOutputInterpolation, .holdingStillDetection, .touchToAimHUD, .pointerFiltering,
             .flickScroll, .orientationCompensation, .reviewAxisGestures, .wandGuide: return true
        default: return false
        }
    }

    var trailLook: WritableKeyPath<WandTrailMix, Int>? {
        switch self {
        case .mouseTrailLook: return \.mouseLook
        case .recordingTrailLook: return \.recordingLook
        case .hudTrailLook: return \.hudLook
        default: return nil
        }
    }
}

extension WandTrailMix {
    // The sampler targets the actual mode, even while Agent Flow previews
    // another look. A muted channel leaves the next visible brush in charge.
    func trailTarget(_ mode: (hud: Bool, recording: Bool)) -> WandSetting {
        if mode.hud && hud > 0 { return .hudTrailLook }
        if mode.recording && recording > 0 { return .recordingTrailLook }
        return .mouseTrailLook
    }

    mutating func configureLooks(from saved: [String: Any], settings: WandSettingsController) {
        for key in [WandSetting.mouseTrailLook, .recordingTrailLook, .hudTrailLook] {
            guard let path = key.trailLook else { continue }
            let raw = saved[key.rawValue].flatMap { try? WandSettingsState.parse(key, json: $0) }
            let choice: Int
            if case .number(let value) = raw { choice = value }
            else { choice = 0 }
            self[keyPath: path] = settings.sessionNumber(key, otherwise: choice)
        }
    }
}

/// A validated setting value. Flags are on/off choices; numbers are whole
/// values with a per-setting range. — Claude Opus 5.5
enum WandSettingValue: Equatable {
    case flag(Bool)
    case number(Int)

    var json: Any {
        switch self {
        case .flag(let enabled): return enabled
        case .number(let number): return number
        }
    }
}

/// The receiver's in-memory facts behind every setting. They come from each
/// owner's already-loaded state, never from disk, because status() also runs
/// on the input path. — Claude Opus 5.5
/// A display-only snapshot. Commands refer to this exact list, not to saved
/// positions, serial ports, device IDs or another window's selection.
struct WandPicker: Equatable, Encodable {
    struct Option: Equatable, Encodable {
        let token:String, name:String, link:String
        let active:Bool, selected:Bool, preferred:Bool, available:Bool, connected:Bool, known:Bool
        var emoji = "", state = "", battery = ""
        var displayName:String { emoji.isEmpty ? name : emoji+" "+name }
        var label:String { [displayName,battery,link,state,preferred ? "Default" : ""].filter{!$0.isEmpty}.joined(separator:" · ") }
    }
    // Ethan wants to recognise the same Wand in Settings and Debug. Resolve
    // collisions in stable roster order, even while the other Wand is asleep.
    // A temporary USB visitor never changes the remembered Wands' symbols.
    static func symbols(known:Set<String>,visible:Set<String>) -> [String:String] {
        guard visible.count>1 else{return [:]}
        let palette=["🌙","🐉","🌲","🔥","🌊","🦊","🪐","🦋","🍄","🌵","🐳","🦉","⚡","🐘","🌻","💎"]
        var marks=[String:String](), used=Set<String>()
        for id in known.sorted()+visible.subtracting(known).sorted() {
            let offset=Int((UInt64(id,radix:16) ?? 0) % UInt64(palette.count))
            var mark=palette[offset]
            for i in 0..<palette.count where used.contains(mark) {
                mark=palette[(offset+i+1)%palette.count]
            }
            if used.contains(mark) { mark += " "+String(marks.count+1) }
            used.insert(mark);marks[id]=mark
        }
        return marks
    }
    static func currentReport(_ time:Double?,now:Double) -> Bool {
        guard let time else{return false}
        return (0...12).contains(now-time)
    }
    var options:[Option]=[]
    var locked=false, blocked=false
    var note=""
    var current:String? { options.first(where:{$0.active})?.displayName }
}

struct WandSettingsFacts: Equatable {
    var isSense: Bool
    var controlVersion: WandControlVersion
    /// The saved choice. Control V2/V3 ignore it, so it is shown but disabled there. — Claude Opus 5.5
    var flickScroll: Bool
    var orientationCompensation: Bool
    var reviewAxisGestures: Bool
    var pointerFiltering: Bool
    /// The requested mode. A live hold keeps the previous mode until release;
    /// the experiment's status reports the applied one separately. — Claude Opus 5.5
    var tapToClick: Bool
    var pointerGain: Double
    var wandGuide: Bool
    var connection: WandSettingsConnection
    /// nil until a connected Sense reports its firmware. Firmware 17 and later
    /// follow only while a finger is on the touch pad. — Claude Opus 5.5
    var touchOnly: Bool?
    var pointerSmoothing = WandSetting.pointerSmoothing.defaultFlag
    var holdingStillDetection = WandSetting.holdingStillDetection.defaultFlag
    var touchToAimHUD = true
    var pointerCatchup = WandSetting.pointerCatchup.defaultFlag
    var pointerOutputInterpolation = false
    var touchToMove = true, nativeDragging = true, heldScrolling = true
    var pointerAcceleration = true, heldScrollSmoothing = WandSetting.heldScrollSmoothing.defaultFlag, quietMouseHold = false
    var controlFlags: [WandSetting:Bool] = [:]
    var trailMix = WandTrailMix()
    var trailTarget: WandSetting = .mouseTrailLook
    var screenshotLineColor = WandLineColour.cyan.rawValue
    var hudAimSensitivity = WandSetting.standardHUDAim
    var recordingBrightness = WandRecordingLight.defaultPeak
    var maximumPointerStepMilliseconds = 25
    var batteryHistory = WandSetting.batteryHistory.defaultFlag
    var sensorRateBaseline = 104
    var canSetSensorRate = false
    var roleButtonHeld = false
    var mouseHoldActive = false
    var calibrationSummary: String? = nil
    var recalibrationUnavailable: String? = nil
    var picker=WandPicker()
    /// Agent Flow's switch for showing the recording fire at the Mac's own pointer.
    var recordingFire = false
}

enum WandSettingsConnection: Equatable {
    case ready(transport: String?)
    case starting
    case searching
}

/// Current values, availability and validation for every setting, derived
/// from one facts snapshot so the window, menu, status and agents agree.
/// — Claude Opus 5.5
struct WandSettingsState: Equatable {
    let facts: WandSettingsFacts
    var sessionValues: [WandSetting: WandSettingValue] = [:]
    var resetValues: [WandSetting: WandSettingValue] = [:]

    func value(_ setting: WandSetting) -> WandSettingValue {
        if let selected=sessionValues[setting] {return selected}
        switch setting {
        case .swapBottomKeys, .verticalInversion, .touchRecenter, .touchLight, .layeredRecording, .hudRightClick, .automaticCalibration, .singleHoldResize, .op1Aim, .nativeTripleClick, .screenshotTripleClick, .pointerPlayback, .nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll, .finePageScroll, .circleScreenshot, .rainbowScreenshot, .gyroRotation, .upwardAim, .headerDrag, .controlDrag, .notificationDrag, .debugBeamDrag, .earlyScroll, .elevationGain, .debugShortcut, .appGestures, .onPadDoubleClick, .padFreeDoubleClick, .screenshotCursor, .screenshotPreview, .movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch, .pointerDuringHUD, .sustainedScroll, .fractionalPointer, .longGapProtection, .buttonJoltGuard, .dropJoltGuard, .resumeHUDSelection, .directScrolling, .scrollBrake: return .flag(facts.controlFlags[setting] ?? setting.defaultFlag)
        case .batteryHistory: return .flag(facts.batteryHistory)
        case .stillnessVersion, .freeAimVersion, .filteringVersion, .upwardAimVersion, .releaseVersion, .earlyScrollVersion, .pageRampVersion, .nativeCurveVersion, .clickVersion, .brakeVersion, .relativeBrakeVersion, .autoClickVersion, .smoothPageVersion, .resizeVersion, .notificationVersion, .finePageVersion, .controlDragVersion, .shortcutVersion, .activityVersion, .touchLightVersion, .rainbowVersion, .circlingVersion, .touchTapVersion, .hudTapVersion, .padClickVersion, .pointerTrailVersion, .cinematicVersion: return .number(0)
        case .sensorRate: return .number(facts.sensorRateBaseline)
        case .maximumPointerStepMilliseconds: return .number(facts.maximumPointerStepMilliseconds)
        case .touchToMove: return .flag(facts.touchToMove)
        case .nativeDragging: return .flag(facts.nativeDragging)
        case .heldScrolling: return .flag(facts.heldScrolling)
        case .pointerAcceleration: return .flag(facts.pointerAcceleration)
        case .heldScrollSmoothing: return .flag(facts.heldScrollSmoothing)
        case .quietMouseHold: return .flag(facts.quietMouseHold)
        case .controlVersion: return .number(facts.controlVersion.rawValue)
        case .trailMix: return .number(facts.trailMix.rawValue)
        case .trailLength: return .number(facts.trailMix.length)
        case .mouseTrailLook: return .number(facts.trailMix.mouseLook)
        case .recordingTrailLook: return .number(facts.trailMix.recordingLook)
        case .hudTrailLook: return .number(facts.trailMix.hudLook)
        case .screenshotLineColor: return .number(facts.screenshotLineColor)
        case .hudAimSensitivity: return .number(facts.hudAimSensitivity)
        case .recordingBrightness: return .number(facts.recordingBrightness)
        case .pointerSensitivity: return .number(WandPointerSensitivity.percent(gain: facts.pointerGain))
        case .tapToClick: return .flag(facts.tapToClick)
        case .pointerFiltering: return .flag(facts.pointerFiltering)
        case .pointerSmoothing: return .flag(facts.pointerSmoothing)
        case .pointerCatchup: return .flag(facts.pointerCatchup)
        case .pointerOutputInterpolation: return .flag(facts.pointerOutputInterpolation)
        case .holdingStillDetection: return .flag(facts.holdingStillDetection)
        case .touchToAimHUD: return .flag(facts.touchToAimHUD)
        case .flickScroll: return .flag(facts.flickScroll)
        case .orientationCompensation: return .flag(facts.orientationCompensation)
        case .reviewAxisGestures: return .flag(facts.reviewAxisGestures)
        case .wandGuide: return .flag(facts.wandGuide)
        }
    }

    func flag(_ setting: WandSetting) -> Bool {
        if case .flag(let enabled) = value(setting) { return enabled }
        return false
    }

    func number(_ setting: WandSetting) -> Int {
        if case .number(let number) = value(setting) { return number }
        return 0
    }

    /// Agent Flow can show the recording fire with no Wand at all, so the choices that
    /// shape that fire can't ask for one. Every other trail choice still does. — Claude Opus 5.6
    private static let fireSettings: Set<WandSetting> = [.trailMix, .trailLength, .recordingTrailLook, .cinematicSpells, .bedtimeTrail, .recordingPreview]
    private func worksWithoutWand(_ setting: WandSetting) -> Bool {
        setting == .wandAnimations || (facts.recordingFire && Self.fireSettings.contains(setting))
    }

    /// Why a setting can't change right now, in words shown under its control.
    /// nil means it can. These choices keep their saved value while unavailable. — Claude Opus 5.5
    func unavailableReason(_ setting: WandSetting) -> String? {
        if setting.trailLook != nil && !WandTrailMix.offersLooks(number(.pointerTrailVersion)) {
            return "Choose Latest in Power Mode (Magic Trail) to set a trail for this mode."
        }
        if worksWithoutWand(setting) { return nil }
        switch setting {
        case .stillnessVersion, .freeAimVersion, .filteringVersion, .upwardAimVersion, .releaseVersion, .earlyScrollVersion, .pageRampVersion, .nativeCurveVersion, .clickVersion, .brakeVersion, .relativeBrakeVersion, .autoClickVersion, .smoothPageVersion, .resizeVersion, .notificationVersion, .finePageVersion, .controlDragVersion, .shortcutVersion, .activityVersion, .touchLightVersion, .rainbowVersion, .circlingVersion, .touchTapVersion, .hudTapVersion, .padClickVersion, .pointerTrailVersion, .cinematicVersion: return "Use the version menu in Debug."
        case .sensorRate: return "Use the session buttons in Debug."
        case .mouseTrailLook, .recordingTrailLook, .hudTrailLook:
            return facts.isSense ? nil : "Needs a Sense wand."
        case .swapBottomKeys:
            if facts.roleButtonHeld { return "Release both bottom keys first." }
            return facts.isSense && facts.touchOnly == true ? nil : "Needs a touch-pad Sense wand."
        case .automaticCalibration, .singleHoldResize, .op1Aim, .nativeTripleClick, .pointerPlayback, .gyroRotation, .upwardAim, .headerDrag, .controlDrag, .notificationDrag, .debugBeamDrag, .earlyScroll, .elevationGain, .debugShortcut, .appGestures, .onPadDoubleClick, .padFreeDoubleClick, .screenshotCursor, .screenshotPreview:
            return "Use the session switch in Debug."
        case .circleScreenshot, .finePageScroll, .touchLight, .layeredRecording, .screenshotLineColor, .rainbowScreenshot:
            return facts.isSense && facts.touchOnly == true ? nil : "Needs a touch-pad Sense wand."
        case .trailMix, .trailLength, .batteryHistory, .verticalInversion, .touchRecenter, .hudRightClick, .screenshotTripleClick, .movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch, .pointerDuringHUD, .sustainedScroll, .fractionalPointer, .longGapProtection, .buttonJoltGuard, .maximumPointerStepMilliseconds:
            return facts.isSense ? nil : "Needs a Sense wand."
        case .dropJoltGuard, .resumeHUDSelection, .directScrolling, .scrollBrake, .touchToMove, .nativeDragging, .heldScrolling, .nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll:
            if facts.mouseHoldActive { return "Release the mouse button first." }
            return facts.isSense && facts.touchOnly == true ? nil : "Needs a touch-pad Sense wand."
        case .pointerAcceleration:
            if !facts.isSense { return "Needs a Sense wand." }
            return facts.pointerFiltering ? "Use the direct pointer path." : nil
        case .heldScrollSmoothing:
            return facts.controlVersion == .sustainedV3 ? nil : "Use Control V3."
        case .quietMouseHold:
            return facts.touchOnly == true ? "Touch release owns stopping on this wand." : nil
        case .hudAimSensitivity, .recordingBrightness, .pointerSensitivity, .pointerFiltering, .touchToAimHUD, .pointerCatchup:
            return facts.isSense ? nil : "Needs a Sense wand."
        case .pointerSmoothing, .pointerOutputInterpolation, .holdingStillDetection:
            if !facts.isSense { return "Needs a Sense wand." }
            return facts.pointerFiltering ? "Use the direct pointer path." : nil
        case .tapToClick:
            // The native tap owner exists only for Sense in Control V2/V3
            // (refreshManualClickExperiment); V1 and the Puck keep automatic clicks.
            if !facts.isSense { return "Needs a Sense wand." }
            return facts.controlVersion.usesHeldScroll ? nil : "Use Control V2 or V3."
        case .flickScroll:
            return facts.controlVersion == .pointerV1 ? nil : "Use Control V1."
        case .controlVersion, .orientationCompensation, .reviewAxisGestures, .wandGuide:
            return nil
        }
    }

    /// Inactive choices can still be selected for comparison. Their effective
    /// mode stays explicitly inactive until its owning path is active.
    func sessionUnavailableReason(_ setting: WandSetting) -> String? {
        if setting.trailLook != nil { return unavailableReason(setting) }
        if let preview=WandSetting.previews[setting] {
            if facts.mouseHoldActive || facts.roleButtonHeld {return "Release the buttons first."}
            return sessionUnavailableReason(preview.owner)
        }
        if !setting.supportsSession {return "This setting needs a saved change."}
        if facts.mouseHoldActive && [.headerDrag,.controlDrag,.notificationDrag,.debugBeamDrag,.earlyScroll,.touchToMove,.nativeDragging,.singleHoldResize,.op1Aim,.heldScrolling,.directScrolling,.scrollBrake,.nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll].contains(setting) {return "Release the mouse button first."}
        if setting == .sensorRate {
            guard facts.isSense && facts.canSetSensorRate else {return "Connect a Sense wand with rate control."}
            if facts.mouseHoldActive || facts.roleButtonHeld {return "Release the buttons first."}
        }
        if (setting == .touchLight || setting == .layeredRecording || setting == .automaticCalibration || setting == .singleHoldResize || setting == .op1Aim) && facts.touchOnly != true {return "Needs a touch-pad Sense wand."}
        if [.pageRamp,.pauseHUDOnTouch,.pauseReviewOnTouch,.editorHistory].contains(setting) && facts.touchOnly != true {return "Needs a touch-pad Sense wand."}
        if setting == .swapBottomKeys && facts.roleButtonHeld {return "Release both bottom keys first."}
        if !facts.isSense && !worksWithoutWand(setting) && ![.flickScroll,.orientationCompensation,.reviewAxisGestures,.wandGuide].contains(setting) {return "Needs a Sense wand."}
        return nil
    }

    /// Check a value against the setting's type, range and availability. — Claude Opus 5.5
    func validate(_ setting: WandSetting, _ value: WandSettingValue, session: Bool = false) throws {
        if let reason = session ? sessionUnavailableReason(setting):unavailableReason(setting) { throw WandSettingError.unavailable(setting, reason) }
        if let preview=WandSetting.previews[setting] {
            guard session,case .number(let v)=value,preview.labels.indices.contains(v) else{throw WandSettingError.invalid(setting)}
            return
        }
        switch (setting, value) {
        case (.sensorRate, .number(let rate)):
            guard WandExperimentConfiguration.comparisonRates.contains(rate) else {throw WandSettingError.invalid(setting)}
        case (.maximumPointerStepMilliseconds, .number(let milliseconds)):
            guard (1...50).contains(milliseconds) else {throw WandSettingError.invalid(setting)}
        case (.controlVersion, .number(let version)):
            guard WandControlVersion(rawValue: version) != nil else { throw WandSettingError.invalid(setting) }
        case (.trailLength, .number(let length)):
            guard WandTrailMix.lengthRange.contains(length) else {throw WandSettingError.invalid(setting)}
        case (.trailMix, .number(let bits)):
            guard WandTrailMix.valid.contains(bits) else {throw WandSettingError.invalid(setting)}
        case (.mouseTrailLook, .number(let look)), (.recordingTrailLook, .number(let look)), (.hudTrailLook, .number(let look)):
            guard look == 0 || WandTrailMix.lookID(look) != nil else { throw WandSettingError.invalid(setting) }
        case (.screenshotLineColor, .number(let rgb)):
            guard WandLineColour(rawValue:rgb) != nil else {throw WandSettingError.invalid(setting)}
        case (.recordingBrightness, .number(let percent)):
            guard WandRecordingLight.range.contains(percent) else { throw WandSettingError.invalid(setting) }
        case (.hudAimSensitivity, .number(let percent)), (.pointerSensitivity, .number(let percent)):
            guard WandPointerSensitivity.percentRange.contains(percent) else { throw WandSettingError.invalid(setting) }
        case (.batteryHistory, .flag), (.swapBottomKeys, .flag), (.verticalInversion, .flag), (.touchRecenter, .flag), (.touchLight, .flag), (.layeredRecording, .flag), (.hudRightClick, .flag), (.automaticCalibration, .flag), (.singleHoldResize, .flag), (.op1Aim, .flag), (.nativeTripleClick, .flag), (.screenshotTripleClick, .flag), (.pointerPlayback, .flag), (.nativeScrollCurve, .flag),(.scrollDirectionLock, .flag), (.pageRamp, .flag), (.smoothPageScroll, .flag), (.finePageScroll, .flag), (.circleScreenshot, .flag), (.rainbowScreenshot, .flag), (.gyroRotation, .flag), (.upwardAim, .flag), (.headerDrag, .flag), (.controlDrag, .flag), (.notificationDrag, .flag),  (.debugBeamDrag, .flag), (.earlyScroll, .flag), (.elevationGain, .flag), (.debugShortcut, .flag), (.appGestures, .flag), (.onPadDoubleClick, .flag), (.padFreeDoubleClick, .flag), (.screenshotCursor, .flag), (.screenshotPreview, .flag), (.movableHUD,.flag), (.writingScreenshots,.flag), (.smoothHUDSelection,.flag), (.nearestHUDSelection,.flag), (.wandAnimations,.flag), (.pauseHUDOnTouch,.flag), (.pauseReviewOnTouch,.flag), (.editorHistory,.flag), (.autoSwitchWands,.flag), (.hudTransitions,.flag), (.hudBackgrounds,.flag), (.calmHUDScenes,.flag), (.heldShortcuts,.flag), (.landingAim,.flag), (.reviewOutline,.flag), (.recordingEight,.flag), (.zonePlay,.flag), (.outerLevels,.flag), (.cinematicSpells,.flag), (.bedtimeTrail,.flag),(.recordingPreview,.flag),(.agentFlowCircling,.flag), (.calibrationNotice,.flag), (.spellStats,.flag), (.natureTrail,.flag), (.trailTransitions,.flag), (.writingDoubleClickExit,.flag), (.writingHistory,.flag), (.localInkReader,.flag), (.recordingLevel,.flag), (.speechUnavailable,.flag), (.freeAimCorrections,.flag), (.slowAimRecovery,.flag), (.customHUDAim, .flag), (.keepFollowUpsOpen, .flag), (.activityPulses, .flag), (.updateRoom, .flag), (.betterDoubleTap, .flag), (.relativeScrollBrake, .flag), (.clickAtPress, .flag), (.hudColours, .flag), (.parkedHUDTouch, .flag), (.pointerDuringHUD, .flag), (.sustainedScroll, .flag), (.fractionalPointer, .flag), (.longGapProtection, .flag), (.buttonJoltGuard, .flag), (.dropJoltGuard, .flag), (.resumeHUDSelection, .flag), (.directScrolling, .flag), (.scrollBrake, .flag),
             (.touchToMove, .flag), (.nativeDragging, .flag), (.heldScrolling, .flag), (.pointerAcceleration, .flag), (.heldScrollSmoothing, .flag), (.quietMouseHold, .flag),
             (.pointerSmoothing, .flag), (.pointerCatchup, .flag), (.pointerOutputInterpolation, .flag), (.holdingStillDetection, .flag), (.touchToAimHUD, .flag),
             (.tapToClick, .flag), (.pointerFiltering, .flag), (.flickScroll, .flag),
             (.orientationCompensation, .flag), (.reviewAxisGestures, .flag), (.wandGuide, .flag):
            break
        default:
            throw WandSettingError.invalid(setting)
        }
    }

    /// An agent's JSON value for a setting: booleans must be real JSON
    /// booleans and numbers whole JSON numbers, never strings or 0/1 flags. — Claude Opus 5.5
    static func parse(_ setting: WandSetting, json: Any) throws -> WandSettingValue {
        guard let number = json as? NSNumber else { throw WandSettingError.invalid(setting) }
        let isBoolean = CFGetTypeID(number) == CFBooleanGetTypeID()
        switch setting {
        case .mouseTrailLook, .recordingTrailLook, .hudTrailLook:
            guard !isBoolean, let look = Int(exactly: number), look == 0 || WandTrailMix.lookID(look) != nil else {
                throw WandSettingError.invalid(setting)
            }
            return .number(look)
        case .controlVersion, .hudAimSensitivity, .pointerSensitivity, .recordingBrightness, .trailMix, .trailLength, .screenshotLineColor, .maximumPointerStepMilliseconds, .sensorRate, .stillnessVersion, .freeAimVersion, .filteringVersion, .upwardAimVersion, .releaseVersion, .earlyScrollVersion, .pageRampVersion, .nativeCurveVersion, .clickVersion, .brakeVersion, .relativeBrakeVersion, .autoClickVersion, .smoothPageVersion, .resizeVersion, .notificationVersion, .finePageVersion, .controlDragVersion, .shortcutVersion, .activityVersion, .touchLightVersion, .rainbowVersion, .circlingVersion, .touchTapVersion, .hudTapVersion, .padClickVersion, .pointerTrailVersion, .cinematicVersion:
            guard !isBoolean, number.doubleValue.isFinite, number.doubleValue == number.doubleValue.rounded(),
                  abs(number.doubleValue) <= 1000 else { throw WandSettingError.invalid(setting) }
            return .number(number.intValue)
        case .swapBottomKeys, .verticalInversion, .touchRecenter, .touchLight, .layeredRecording, .hudRightClick, .automaticCalibration, .singleHoldResize, .op1Aim, .nativeTripleClick, .screenshotTripleClick, .pointerPlayback, .nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll, .finePageScroll, .circleScreenshot, .rainbowScreenshot, .gyroRotation, .upwardAim, .headerDrag, .controlDrag, .notificationDrag, .debugBeamDrag, .earlyScroll, .elevationGain, .debugShortcut, .appGestures, .onPadDoubleClick, .padFreeDoubleClick, .screenshotCursor, .screenshotPreview, .movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch, .pointerDuringHUD, .sustainedScroll, .fractionalPointer, .longGapProtection, .buttonJoltGuard, .dropJoltGuard, .resumeHUDSelection, .directScrolling, .scrollBrake,
             .batteryHistory, .touchToMove, .nativeDragging, .heldScrolling, .pointerAcceleration, .heldScrollSmoothing, .quietMouseHold,
             .pointerSmoothing, .pointerCatchup, .pointerOutputInterpolation, .holdingStillDetection, .touchToAimHUD,
             .tapToClick, .pointerFiltering, .flickScroll, .orientationCompensation, .reviewAxisGestures, .wandGuide:
            guard isBoolean else { throw WandSettingError.invalid(setting) }
            return .flag(number.boolValue)
        }
    }

    /// status.json's `settings`: every value plus the reason for each unavailable one. — Claude Opus 5.5
    var status: [String: Any] {
        var values: [String: Any] = [:], unavailable: [String: Any] = [:]
        for setting in WandSetting.allCases {
            values[setting.rawValue] = value(setting).json
            if let reason = unavailableReason(setting) { unavailable[setting.rawValue] = reason }
        }
        return ["previews":WandSetting.previewMenus,"sensorRates": WandExperimentConfiguration.comparisonRates, "values": values, "unavailable": unavailable, "defaults": defaults,
                "trailLooks": WandTrailMix.choices, "trailTarget": facts.trailTarget.rawValue,
                "sessionSupported": WandSetting.allCases.filter(\.supportsSession).map(\.rawValue),
                "sessionSelectable": WandSetting.allCases.filter {$0.supportsSession && sessionUnavailableReason($0)==nil}.map(\.rawValue),
                "resetValues": Dictionary(uniqueKeysWithValues: resetValues.compactMap { key,value -> (String,Any)? in
                    sessionValues[key] == nil ? nil:(key.rawValue,value.json)
                }),
                "sessionOnly": WandSetting.allCases.filter { sessionValues[$0] != nil }.map(\.rawValue)]
    }

    /// App defaults are separate from live session values and saved overrides. — GPT-6.1 Sol
    var defaults: [String:Any] {
        var result:[String:Any]=[:]
        for setting in WandSetting.allCases {
            let value:Any
            switch setting {
            case .controlVersion: value=1
            case .hudAimSensitivity: value=WandSetting.standardHUDAim
            case .pointerSensitivity: value=100
            case .trailMix: value=WandTrailMix().rawValue
            case .trailLength: value=WandTrailMix().length
            case .mouseTrailLook, .recordingTrailLook, .hudTrailLook: value=0
            case .screenshotLineColor: value=WandLineColour.cyan.rawValue
            case .recordingBrightness: value=WandRecordingLight.defaultPeak
            case .stillnessVersion, .freeAimVersion, .filteringVersion, .upwardAimVersion, .releaseVersion, .earlyScrollVersion, .pageRampVersion, .nativeCurveVersion, .clickVersion, .brakeVersion, .relativeBrakeVersion, .autoClickVersion, .smoothPageVersion, .resizeVersion, .notificationVersion, .finePageVersion, .controlDragVersion, .shortcutVersion, .activityVersion, .touchLightVersion, .rainbowVersion, .circlingVersion, .touchTapVersion, .hudTapVersion, .padClickVersion, .pointerTrailVersion, .cinematicVersion: value=0
            case .sensorRate: value=facts.sensorRateBaseline
            case .maximumPointerStepMilliseconds: value=25
            case .tapToClick: value=facts.isSense && facts.touchOnly != nil
            default: value=setting.defaultFlag
            }
            result[setting.rawValue]=value
        }
        return result
    }

    /// A compact change key for status.json's write-once-per-change guard. — Claude Opus 5.5
    var signature: String {
        WandSetting.allCases.map { "\(value($0))\(unavailableReason($0) ?? "")" }.joined(separator: "|")
            + "|\(facts.trailTarget.rawValue)|\(facts.picker)|\(facts.calibrationSummary ?? "")|\(facts.connection)|\(facts.touchOnly.map(String.init) ?? "")|\(WandSetting.allCases.filter { sessionValues[$0] != nil }.map(\.rawValue))"
    }
}

/// The receiver side of every setting: its current facts and the one
/// persist-and-apply action per setting. WandReceiverSettings.swift implements
/// it; tests substitute a fake. — Claude Opus 5.5
protocol WandSettingsOwner: AnyObject {
    var settingsFacts: WandSettingsFacts { get }
    func chooseWand(_ command:String) -> Bool
    func recalibrateDesk(at now:Double)
    /// Save through the setting's existing owner, then apply it to the running
    /// receiver. Throw without changing anything when saving fails, so the
    /// last working value stays in place. — Claude Opus 5.5
    func persistAndApply(_ setting: WandSetting, _ value: WandSettingValue) throws
    /// Apply a supported flag from the controller's memory-only overlay. — GPT-6.1 Sol
    func restoreSavedSettings() throws
    func applyForSession(_ setting: WandSetting, _ value: WandSettingValue) throws
}

extension WandSettingsOwner { func chooseWand(_ command:String) -> Bool { false } }

enum WandSettingsScope: String { case saved, session }

/// The single entry point for changing settings. The Settings window, the
/// menu-bar menu and agent requests all call `change`, so they share
/// validation, saving, application and error reporting. — Claude Opus 5.5
final class WandSettingsController {
    private unowned let owner: WandSettingsOwner
    /// The last agent request applied, echoed in status.json as `settingsRequest`. — Claude Opus 5.5
    private(set) var lastRequest: WandSettingsRequestResult?
    /// Called after any change, including ones made outside the window (menu,
    /// agent, heartbeat file refresh, connection). Never called synchronously
    /// from the input path: notifications are coalesced onto a later main turn. — Claude Opus 5.5
    var onChange: (() -> Void)?
    /// The same news for the first-setup card. The Settings window owns `onChange`
    /// and can open while the card is up. Set and called on the main thread.
    var onChangeForCard: (() -> Void)?
    /// Keep the open sampler in sync when the live mode or a browser choice changes.
    var onChangeForTrail: (() -> Void)?
    /// Test seam for that later turn. — Claude Opus 5.5
    var schedule: (@escaping () -> Void) -> Void = { DispatchQueue.main.async(execute: $0) }
    private var published: WandSettingsState?
    private let notificationLock = NSLock()
    private var notificationScheduled = false
    /// Receiver-process lifetime only; reconnecting does not erase a trial and
    /// restarting cannot persist it. The controller owns this sole overlay. — GPT-6.1 Sol
    // Factory defaults can differ from the saved choices. Keep the value
    // displaced by the first trial, even when another session edit replaces
    // that trial. This is only a preview. Reset still uses each saved owner.
    private var displaced:[WandSetting:WandSettingValue]=[:]
    private(set) var sessionValues: [WandSetting: WandSettingValue] = [:]

    init(owner: WandSettingsOwner) { self.owner = owner }

    func chooseWand(_ command:String) -> Bool {
        WandInputLane.shared.sync { self.owner.chooseWand(command) }
    }

    func recalibrate() {
        WandInputLane.shared.sync {
            guard self.owner.settingsFacts.recalibrationUnavailable == nil else{return}
            self.owner.recalibrateDesk(at:ProcessInfo.processInfo.systemUptime)
            self.stateMayHaveChanged()
        }
    }

    var state: WandSettingsState { WandInputLane.shared.sync { WandSettingsState(facts: self.owner.settingsFacts, sessionValues: self.sessionValues, resetValues:self.displaced) } }

    func sessionFlag(_ setting: WandSetting, otherwise saved: Bool) -> Bool {
        if case .flag(let value) = sessionValues[setting] { return value }
        return saved
    }
    func sessionNumber(_ setting: WandSetting, otherwise saved: Int) -> Int {
        if case .number(let value) = sessionValues[setting] {return value}
        return saved
    }
    /// Closing a temporarily opened Guide updates the same session overlay,
    /// without turning a close into a saved preference change. — GPT-6.1 Sol
    func observeSessionFlag(_ setting: WandSetting, _ value: Bool) {
        guard sessionValues[setting] != nil else { return }
        sessionValues[setting] = .flag(value);stateMayHaveChanged()
    }

    /// Validate, save and apply one setting. An unchanged value saves nothing. — Claude Opus 5.5
    func change(_ setting: WandSetting, _ value: WandSettingValue, scope: WandSettingsScope = .saved) throws {
        if !WandInputLane.shared.isCurrent { return try WandInputLane.shared.syncThrowing { try self.change(setting, value, scope: scope) } }
        let current = state
        try current.validate(setting, value, session:scope == .session)
        if scope == .session && !setting.supportsSession { throw WandSettingError.unavailable(setting, "This setting needs a saved change.") }
        let previous = sessionValues[setting]
        guard current.value(setting) != value || (scope == .saved && previous != nil) else { return }
        // Ethan wants one speed curve at a time. The old Smooth scrolling
        // trial and the V3 boost are alternative paths. Change both choices
        // before the one session refresh. Direction lock and step size stay
        // independent. Leave saved values and unrelated experiments alone.
        // Likewise, compare immediate corrections with recovering missed
        // travel. A new direction must not also repay the old one.
        let alternative:WandSetting?
        switch setting {
        case .nativeScrollCurve: alternative = .smoothPageScroll
        case .smoothPageScroll: alternative = .nativeScrollCurve
        case .freeAimCorrections: alternative = .slowAimRecovery
        case .slowAimRecovery: alternative = .freeAimCorrections
        default: alternative = nil
        }
        let previousDisplaced=displaced
        let previousAlternative=alternative.flatMap { sessionValues[$0] }
        if scope == .session, value == .flag(true), let alternative, current.flag(alternative) {
            try current.validate(alternative,.flag(false),session:true)
            if previousAlternative == nil {displaced[alternative]=current.value(alternative)}
            sessionValues[alternative] = .flag(false)
        }
        if scope == .saved {displaced[setting]=nil}
        else if previous == nil {displaced[setting]=current.value(setting)}
        let latest=WandSetting.previews[setting] != nil && value == .number(0)
        if latest {displaced[setting]=nil}
        sessionValues[setting] = scope == .session && !latest ? value : nil
        do {
            if scope == .session { try owner.applyForSession(setting, value) }
            else { try owner.persistAndApply(setting, value) }
        } catch {
            displaced=previousDisplaced
            sessionValues[setting] = previous
            if let alternative {sessionValues[alternative]=previousAlternative}
            if let error = error as? WandSettingError { throw error }
            throw WandSettingError.saveFailed(setting, error.localizedDescription)
        }
        stateMayHaveChanged()
    }

    /// Ethan wants to undo one temporary trail without giving up the other
    /// modes or session comparisons. Zero is itself a valid temporary choice.
    func restoreTrailLook(_ setting: WandSetting) throws {
        if !WandInputLane.shared.isCurrent {
            return try WandInputLane.shared.syncThrowing { try self.restoreTrailLook(setting) }
        }
        guard setting.trailLook != nil else { throw WandSettingError.invalid(setting) }
        guard let previous = sessionValues[setting], let saved = displaced[setting] else { return }
        sessionValues[setting] = nil
        displaced[setting] = nil
        do { try owner.applyForSession(setting, saved) }
        catch {
            sessionValues[setting] = previous
            displaced[setting] = saved
            throw error
        }
        stateMayHaveChanged()
    }

    /// Clear temporary trials together, then reload their normal saved owners. — GPT-6.1 Sol
    func resetSession() throws {
        guard !owner.settingsFacts.mouseHoldActive else { throw WandSettingError.unavailable(.nativeDragging,"Release the mouse button first.") }
        let previous=sessionValues
        sessionValues=[:]
        do {try owner.restoreSavedSettings();displaced.removeAll()}
        catch {sessionValues=previous;try? owner.restoreSavedSettings();throw error}
        stateMayHaveChanged()
    }

    /// Apply an agent request in catalogue order. Each key succeeds or fails on
    /// its own; failures leave that setting's last working value unchanged. — Claude Opus 5.5
    func apply(_ request: WandSettingsRequest) {
        if !WandInputLane.shared.isCurrent { return WandInputLane.shared.sync { self.apply(request) } }
        if request.resetSession {
            do {try resetSession();lastRequest = .init(id:request.id,applied:["resetSession"],errors:[:])}
            catch {lastRequest = .init(id:request.id,applied:[],errors:["resetSession":(error as? WandSettingError)?.message ?? "Could not reset session."])}
            stateMayHaveChanged();return
        }
        var applied: [String] = [], errors: [String: String] = [:]
        // Older callers can still send pointerTrail and check their own
        // receipt. Never create a second trial or let conflicting old and
        // new keys change the effect twice in one request.
        let power = WandSetting.wandAnimations
        let powerKeys = request.settings.filter { $0.key == power.rawValue || $0.key == WandUserOptions.retiredTrailKey }
        for entry in request.settings {
            let key = entry.key == WandUserOptions.retiredTrailKey ? power.rawValue : entry.key
            guard let setting = WandSetting(rawValue: key) else { errors[entry.key] = "Unknown setting."; continue }
            let names = setting == power ? powerKeys.map(\.key) : [entry.key]
            guard entry.key == names.first else { continue }
            do {
                if names.count > 1 {
                    let values = try powerKeys.map { try WandSettingsState.parse(power, json: $0.value) }
                    try change(power, .flag(values.allSatisfy { $0 == .flag(true) }), scope: request.scope)
                } else if request.scope == .session, setting.trailLook != nil, entry.value is NSNull {
                    try restoreTrailLook(setting)
                } else {
                    try change(setting, try WandSettingsState.parse(setting, json: entry.value), scope: request.scope)
                }
                applied.append(contentsOf: names)
            } catch let error as WandSettingError {
                for name in names { errors[name] = error.message }
            } catch {
                for name in names { errors[name] = error.localizedDescription }
            }
        }
        lastRequest = .init(id: request.id, applied: applied, errors: errors)
        stateMayHaveChanged()
    }

    /// The receiver calls this whenever its status changes. Observers hear
    /// about it once, on a later main-queue turn, and only for a real change. — Claude Opus 5.5
    func stateMayHaveChanged() {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.async { self.stateMayHaveChanged() }; return }
        let now = state
        guard now != published else { return }
        published = now
        notificationLock.lock()
        guard !notificationScheduled else { notificationLock.unlock(); return }
        notificationScheduled = true
        notificationLock.unlock()
        schedule { [weak self] in
            guard let self else { return }
            self.notificationLock.lock(); self.notificationScheduled = false; self.notificationLock.unlock()
            self.onChange?()
            self.onChangeForCard?()
            self.onChangeForTrail?()
        }
    }
}

/// Why a change was refused, worded for the line under the control or an
/// agent's request result. — Claude Opus 5.5
enum WandSettingError: Error, Equatable {
    case invalid(WandSetting)
    case unavailable(WandSetting, String)
    case saveFailed(WandSetting, String)

    var message: String {
        switch self {
        case .invalid(let setting):
            switch setting {
            case .stillnessVersion, .freeAimVersion, .filteringVersion, .upwardAimVersion, .releaseVersion, .earlyScrollVersion, .pageRampVersion, .nativeCurveVersion, .clickVersion, .brakeVersion, .relativeBrakeVersion, .autoClickVersion, .smoothPageVersion, .resizeVersion, .notificationVersion, .finePageVersion, .controlDragVersion, .shortcutVersion, .activityVersion, .touchLightVersion, .rainbowVersion, .circlingVersion, .touchTapVersion, .hudTapVersion, .padClickVersion, .pointerTrailVersion, .cinematicVersion: return "Choose a listed version or Latest."
            case .controlVersion: return "Use 1, 2 or 3."
            case .sensorRate: return "Choose one of the listed sensor rates."
            case .maximumPointerStepMilliseconds: return "Use a whole number from 1 to 50 ms."
            case .trailLength: return "Choose a trail length from 50% to 200%."
            case .trailMix: return "Choose a trail preset or adjust the effects in Settings."
            case .mouseTrailLook, .recordingTrailLook, .hudTrailLook: return "Choose a trail from the list."
            case .screenshotLineColor: return "Choose a screenshot line colour from Settings."
            case .recordingBrightness:
                return "Choose a brightness from \(WandRecordingLight.range.lowerBound)% to \(WandRecordingLight.range.upperBound)%."
            case .hudAimSensitivity, .pointerSensitivity:
                return "Use a whole number from \(WandPointerSensitivity.percentRange.lowerBound) to \(WandPointerSensitivity.percentRange.upperBound)."
            case .swapBottomKeys, .verticalInversion, .touchRecenter, .touchLight, .layeredRecording, .hudRightClick, .automaticCalibration, .singleHoldResize, .op1Aim, .nativeTripleClick, .screenshotTripleClick, .pointerPlayback, .nativeScrollCurve,.scrollDirectionLock,.pageRamp,.smoothPageScroll, .finePageScroll, .circleScreenshot, .rainbowScreenshot, .gyroRotation, .upwardAim, .headerDrag, .controlDrag, .notificationDrag, .debugBeamDrag, .earlyScroll, .elevationGain, .debugShortcut, .appGestures, .onPadDoubleClick, .padFreeDoubleClick, .screenshotCursor, .screenshotPreview, .movableHUD, .writingScreenshots, .smoothHUDSelection, .nearestHUDSelection, .wandAnimations, .pauseHUDOnTouch, .pauseReviewOnTouch, .editorHistory, .autoSwitchWands, .hudTransitions, .hudBackgrounds, .calmHUDScenes, .heldShortcuts, .landingAim, .reviewOutline, .recordingEight, .zonePlay, .outerLevels, .cinematicSpells, .bedtimeTrail, .recordingPreview, .agentFlowCircling, .calibrationNotice, .spellStats, .natureTrail, .trailTransitions, .writingDoubleClickExit, .writingHistory, .localInkReader, .recordingLevel, .speechUnavailable, .freeAimCorrections, .slowAimRecovery, .customHUDAim, .keepFollowUpsOpen, .activityPulses, .updateRoom, .betterDoubleTap, .relativeScrollBrake, .clickAtPress, .hudColours, .parkedHUDTouch, .pointerDuringHUD, .sustainedScroll, .fractionalPointer, .longGapProtection, .buttonJoltGuard, .dropJoltGuard, .resumeHUDSelection, .directScrolling, .scrollBrake,
             .batteryHistory, .touchToMove, .nativeDragging, .heldScrolling, .pointerAcceleration, .heldScrollSmoothing, .quietMouseHold,
             .pointerSmoothing, .pointerCatchup, .pointerOutputInterpolation, .holdingStillDetection, .touchToAimHUD,
                 .tapToClick, .pointerFiltering, .flickScroll, .orientationCompensation, .reviewAxisGestures, .wandGuide:
                return "Use true or false."
            }
        case .unavailable(_, let reason): return reason
        case .saveFailed(_, let detail): return "Couldn’t save. " + detail
        }
    }
}

/// An agent's settings change: a private, same-user file in the receiver's
/// support folder, the same mechanism as the guide and debug-pause requests.
/// `{"version":1,"id":"<32 lowercase hex>","settings":{"pointerSensitivity":105}}`,
/// written atomically with 0600 permissions. It carries values only, never code.
/// status.json reports `settingsRequest` with the applied keys and any errors.
/// — Claude Opus 5.5
struct WandSettingsRequest {
    static let fileName = "settings.request"
    static let byteLimit = 1024
    let id: String
    /// Known settings in catalogue order, then unknown keys (reported as errors). — Claude Opus 5.5
    let settings: [(key: String, value: Any)]
    var scope: WandSettingsScope = .saved
    var resetSession = false

    static func parse(_ data: Data) -> WandSettingsRequest? {
        guard data.count <= byteLimit, let value = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              Set(value.keys).isSubset(of: ["version", "id", "settings", "scope", "resetSession"]), let version = value["version"] as? NSNumber,
              CFGetTypeID(version) != CFBooleanGetTypeID(), version == 1,
              let id = value["id"] as? String, id.count == 32, id.allSatisfy({ $0.isHexDigit && !$0.isUppercase }),
              value["scope"] == nil || (value["scope"] as? String).flatMap(WandSettingsScope.init(rawValue:)) != nil else { return nil }
        if value["resetSession"] != nil {
            guard let reset=value["resetSession"] as? NSNumber,CFGetTypeID(reset)==CFBooleanGetTypeID(),reset.boolValue,
                  value["scope"] as? String == "session",value["settings"] == nil else{return nil}
            return .init(id:id,settings:[],scope:.session,resetSession:true)
        }
        guard let settings=value["settings"] as? [String:Any],!settings.isEmpty,settings.count<=32 else{return nil}
        let known = WandSetting.allCases.compactMap { setting in settings[setting.rawValue].map { (key: setting.rawValue, value: $0) } }
        let unknown = settings.filter { WandSetting(rawValue: $0.key) == nil }.sorted { $0.key < $1.key }.map { (key: $0.key, value: $0.value) }
        return .init(id: id, settings: known + unknown, scope: (value["scope"] as? String).flatMap(WandSettingsScope.init(rawValue:)) ?? .saved)
    }

    /// Read and remove one pending request. Links, shared permissions and
    /// oversized files are refused; any file found is consumed. — Claude Opus 5.5
    static func take(at path: String) -> WandSettingsRequest? {
        let fd = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard fd >= 0 else { if errno == ELOOP { unlink(path) }; return nil }
        defer { close(fd) }
        unlink(path)
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_uid == geteuid(), info.st_mode & S_IFMT == S_IFREG,
              info.st_mode & 0o077 == 0, info.st_size > 0, info.st_size <= byteLimit else { return nil }
        var bytes = [UInt8](repeating: 0, count: Int(info.st_size))
        guard read(fd, &bytes, bytes.count) == bytes.count else { return nil }
        return parse(Data(bytes))
    }
}

struct WandSettingsRequestResult: Equatable {
    let id: String
    let applied: [String]
    let errors: [String: String]
    var status: [String: Any] { ["id": id, "applied": applied, "errors": errors] }
}

/// Sensitivity is shown and requested as a whole percentage of the standard
/// Sense gain, the way Ethan described changes ("the earlier 25% boost"). 100% is
/// exactly WandSenseTuning.defaultPointerGain. The editable range is narrower
/// than the loader's 0.25–4.0 safety range; a saved value outside it is shown
/// as it is and kept until changed. — Claude Opus 5.5
enum WandPointerSensitivity {
    static let percentRange = 50...200

    static func percent(gain: Double) -> Int {
        guard gain.isFinite else { return 100 }
        return Int((gain / WandSenseTuning.defaultPointerGain * 100).rounded())
    }

    /// Rounded to six places so 100% saves exactly 1.1725. — Claude Opus 5.5
    static func gain(percent: Int) -> Double {
        (WandSenseTuning.defaultPointerGain * Double(percent) / 100 * 1_000_000).rounded() / 1_000_000
    }
}

// The menu error used to bypass the title cache, so even a successful
// retry could leave it stuck. Retain it through routine status refreshes
// until a retry or connection change. Found and fixed by GPT-6.3 Astra.
struct WandConnectionMenuTitle {
    private var connection: String?
    private var displayed: String?

    mutating func update(ready:Bool, paused:Bool, saveFailed:Bool? = nil) -> String? {
        let next = ready ? (paused ? "Connected · Wand actions paused" : "Connected") : "Connecting…"
        guard connection != next || saveFailed != nil else { return nil }
        connection = next
        let title = saveFailed == true ? "Couldn’t save option" : next
        guard displayed != title else { return nil }
        displayed = title
        return title
    }
}
