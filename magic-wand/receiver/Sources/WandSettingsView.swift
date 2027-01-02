import AppKit
import QuartzCore
import SwiftUI

/// The Settings pane's view of WandSettingsController, the one owner of every
/// change. It mirrors the controller's state for SwiftUI, sends each edit back
/// through `change`, and keeps the last error per setting until that setting
/// next saves. A failed save simply re-reads the unchanged state, so a switch
/// springs back to the last working value. — Claude Opus 5.5
final class WandSettingsModel: ObservableObject {
    @Published private(set) var state: WandSettingsState
    @Published private(set) var errors: [WandSetting: String] = [:]
    /// The slider's position. A drag saves once, when released; arrow keys
    /// save each step. Saving per drag frame would rewrite device.json and
    /// reset the native filter dozens of times a second. — Claude Opus 5.5
    @Published var sensitivityDraft: Double {
        didSet { if !sensitivityEditing { commitSensitivity() } }
    }
    private var sensitivityEditing = false
    private let controller: WandSettingsController

    init(controller: WandSettingsController) {
        self.controller = controller
        let state = controller.state
        self.state = state
        sensitivityDraft = Double(state.number(.pointerSensitivity))
        controller.onChange = { [weak self] in self?.reload() }
    }

    @Published private(set) var choiceError: String?
    func chooseWand(_ command: String) {
        let changed = controller.chooseWand(command)
        reload()
        // A recording or update can end while Settings is open. The live
        // note already explains the restriction and goes away with it.
        // Found and fixed by GPT-6.3 Astra.
        if changed || state.facts.picker.restriction(forUse: command.hasPrefix("use.")) != nil {
            choiceError = nil
        } else if command.hasPrefix("use.") {
            choiceError = "Couldn’t switch Wands. Check the connection and try again."
        } else {
            choiceError = "Couldn’t save the default Wand. Try again."
        }
    }

    func set(_ setting: WandSetting, _ value: WandSettingValue) {
        do {
            try controller.change(setting, value)
            errors[setting] = nil
        } catch {
            let message = (error as? WandSettingError)?.message ?? error.localizedDescription
            errors[setting] = message
            NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested,
                                 userInfo: [.announcement: message, .priority: NSAccessibilityPriorityLevel.high.rawValue])
        }
        reload()
    }

    func recalibrate() {
        controller.recalibrate()
        reload()
    }

    func reload() {
        state = controller.state
        let saved = Double(state.number(.pointerSensitivity))
        if !sensitivityEditing && sensitivityDraft != saved { sensitivityDraft = saved }
    }

    func flag(_ setting: WandSetting) -> Binding<Bool> {
        Binding(get: { self.state.flag(setting) }, set: { self.set(setting, .flag($0)) })
    }

    var controlVersion: Binding<Int> {
        Binding(get: { self.state.number(.controlVersion) }, set: { self.set(.controlVersion, .number($0)) })
    }

    func sensitivityEditingChanged(_ editing: Bool) {
        sensitivityEditing = editing
        if !editing { commitSensitivity() }
    }

    // Switching panes or folding Pointer can remove the slider before its
    // drag ends. Discard that unfinished edit and accept new changes again.
    // — GPT-6.3 Astra
    func cancelSensitivityEdit() {
        guard sensitivityEditing else { return }
        sensitivityDraft = Double(state.number(.pointerSensitivity))
        sensitivityEditing = false
    }

    private func commitSensitivity() {
        let percent = Int(sensitivityDraft.rounded())
        guard state.unavailableReason(.pointerSensitivity) == nil,
              percent != state.number(.pointerSensitivity) else { return }
        set(.pointerSensitivity, .number(percent))
    }
}

// A remembered Wand can be the default while offline. Use Wand also needs
// a safe handover. The Receiver checks that again when applying the choice.
// A sleeping Bluetooth Wand can be available even while it says Offline.
// — GPT-6.3 Astra
extension WandPicker {
    // Only a lock prevents changing the saved default. The picker explains
    // a held control separately from a recording that can continue.
    // — GPT-6.3 Astra
    func restriction(forUse use: Bool) -> String? {
        guard locked || (use && blocked), !note.isEmpty else { return nil }
        return note
    }

    func canUse(_ item: Option) -> Bool {
        !locked && !blocked && item.available && !item.selected
    }

    func canSetDefault(_ item: Option) -> Bool {
        !locked && item.known
    }
}

/// Ethan: "properly like, do like section it off", maybe "an expansion panel kind
/// of style". Each section is a native disclosure group with a line saying how it
/// is set, so the page can be read without opening anything. Pointer and Magic
/// Trail start open, because he couldn't find the trail before.
///
/// Everything here is a saved choice. Trials stay in Debug, and a switch that
/// Debug is trying says so. Labels drop the words their section already supplies
/// (Ethan's nested-label rule). — Claude Opus 5.6
struct WandSettingsView: View {
    private enum Part: CaseIterable { case pointer, trail, hud, buttons, screenshots, lights, integrations, help }

    @ObservedObject var model: WandSettingsModel
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    // Only for this visit. How the page is folded isn't a setting.
    @State private var unfolded: Set<Part> = [.pointer, .trail]

    init(model: WandSettingsModel) { self.model = model }

    private var facts: WandSettingsFacts { model.state.facts }
    private var hasTrail: Bool { facts.isSense || facts.recordingFire }

    var body: some View {
        VStack(spacing: 0) {
            // Keep the current Wand visible, but give it a row of its own.
            // An inset let scrolling text pass behind the badge.
            // Reported by Ethan. Fixed by GPT-6.3 Astra.
            header
            Divider()
            ScrollView {
                VStack(spacing: 14) {
                    power
                    connection
                    pointer
                    // Agent Flow can show the recording fire on a Mac with no Wand.
                    if hasTrail { trail }
                    if facts.isSense { hud }
                    buttons
                    if facts.isSense {
                        screenshots
                        lights
                    }
                    integrations
                    support
                    footer
                }
                .frame(maxWidth: 800)
                .padding(20)
                .frame(maxWidth: .infinity)
            }
            .clipped()
        }
        .transaction { if !model.state.flag(.wandAnimations) { $0.disablesAnimations = true } }
        .tint(Color(red: 0.43, green: 0.78, blue: 0.88))
        .background(LinearGradient(colors: [Color(red: 0.074, green: 0.125, blue: 0.177),
                                            Color(red: 0.035, green: 0.059, blue: 0.086)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing))
        .preferredColorScheme(.dark)
    }

    // MARK: Sections

    private var header: some View {
        HStack(spacing: 10) {
            if facts.picker.options.count > 1 {
                WandCurrentBadge(picker: facts.picker)
            } else {
                Text("Settings").font(.headline).accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 0)
            HStack(spacing: 6) {
                Button("Expand all") { unfolded = Set(Part.allCases) }
                    .help("Show all sections. Your settings stay the same.")
                Button("Collapse all") { unfolded.removeAll() }
                    .help("Close all sections. Your settings stay the same.")
            }
            .fixedSize()
        }
        .frame(maxWidth: 800)
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity)
        .background(Color(red: 0.051, green: 0.090, blue: 0.133))
    }

    // One saved Power Mode switch. Keep the style controls below it
    // available even when no effects are running.
    private var power: some View {
        toggle(.wandAnimations, "Power Mode (Magic Trail)",
               "Show a trail as you move, click and scroll. This also controls spells, recording flames and HUD decoration. The HUD selector and pictures have their own settings.")
        .font(.system(size: 14))
        .padding(18)
        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 16))
    }

    /// Which wand this is, which one to use, and its calibration.
    private var connection: some View {
        VStack(spacing: 12) {
            WandSettingsConnectionRow(facts: facts)
            if !facts.picker.options.isEmpty { WandDeviceChoices(model: model) }
            if facts.isSense {
                toggle(.autoSwitchWands, "Switch Wands automatically",
                       "Release the controls, then press a button on another saved Wand. The first press only switches Wands. Recording continues. Wait for the name before pressing again. Listening uses more battery on the spare.")
            }
            if facts.isSense {
                let reason = facts.recalibrationUnavailable
                HStack(spacing: 12) {
                    WandSettingDetail(text: reason ?? "Leave the Wand on a desk and keep the touchpad clear.")
                    Spacer(minLength: 0)
                    Button("Recalibrate", action: model.recalibrate)
                        .fixedSize()
                        .disabled(reason != nil)
                        .help(reason ?? "Measure the Wand at rest again. Use this if the pointer drifts.")
                }
                .padding(.horizontal, 4)
            }
        }
    }

    private var pointer: some View {
        section(.pointer, "Pointer", icon: "cursorarrow.motionlines",
                summary: "\(Int(model.sensitivityDraft.rounded()))% sensitivity") {
            sensitivity
            if facts.touchOnly == true {
                Label(facts.touchToMove ? WandTouchLightCopy.move : WandTouchLightCopy.off, systemImage: "hand.point.up.left")
                    .foregroundStyle(WandSettingDetail.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            toggle(.pointerFiltering, "Pointer filtering",
                   "Smooths small movements and slows the pointer for fine adjustments. Turn off for direct gyro control.")
            toggle(.orientationCompensation, "Rotation compensation",
                   "Keeps the pointer, HUD and scrolling upright as you roll the Wand.")
        }
    }

    private var trail: some View {
        let name = WandTrailReading(WandTrailMix(rawValue: model.state.number(.trailMix)), base: nil).title
        return section(.trail, "Trail appearance", icon: "sparkles",
                       summary: "\(name) · \(model.state.number(.trailLength))% length") {
            if !model.state.flag(.wandAnimations) {
                WandSettingDetail(text: "Power Mode is off. You can still adjust your trail for later.")
            }
            toggle(.bedtimeTrail, "It’s your bedtime",
                   "Magic Trail starts to dim two hours before the bedtime you set in Agent Flow. It reaches 30% at bedtime and returns to your usual brightness at wake-up. Without a saved bedtime, or with this off, the trail stays as you set it. Your pointer moves just the same.")
            WandTrailRack(model: model)
            if facts.isSense {
                toggle(.spellStats, "Show spell stats",
                       "Show frame rate and timing in the corner while casting. CPU covers the whole Receiver. GPU time covers the Metal spell only.")
            }
        }
    }

    private var hud: some View {
        let custom = model.state.flag(.customHUDAim)
        let version = model.state.number(.pointerTrailVersion)
        let ivy = WandTrailMix.offersLooks(version)
            ? "Grow ivy around the HUD when Power Mode is on. The moving trail stays the same."
            : "Grow ivy around the HUD and along the green trail. Use Magic Trail V10 or later with the HUD trail intensity above Off."
        return section(.hud, "HUD", icon: "circle.grid.3x3",
                       summary: "\(custom ? model.state.number(.hudAimSensitivity) : 100)% sensitivity · Backgrounds \(model.state.flag(.hudBackgrounds) ? "on" : "off")") {
            toggle(.hudTransitions, "HUD transitions",
                   "Open the outer buttons smoothly and lift each button as you aim. Works with Power Mode off. Reduce Motion keeps the HUD still. Requires Agentic Mouse 564 or later.")
            toggle(.hudBackgrounds, "HUD backgrounds",
                   "Show pictures behind the Home buttons even with Power Mode off. Choose close-ups or full scenes in Debug. Separate backgrounds need Agentic Mouse 557 or later.")
            if (contrast == .increased || reduceTransparency) && model.state.flag(.hudBackgrounds) {
                WandSettingNotes(reason: "Home pictures stay hidden while Increase Contrast or Reduce Transparency is on.", error: nil)
            }
            toggle(.natureTrail, "Realivy mode", ivy)
            if contrast == .increased && model.state.flag(.natureTrail) {
                WandSettingNotes(reason: "Increase Contrast hides the ivy around the HUD.", error: nil)
            }
            Divider()
            toggle(.customHUDAim, "Custom sensitivity", "Turn off to go back to 100% without losing your setting.")
            WandSettingSlider(model: model, setting: .hudAimSensitivity, title: "Sensitivity", name: "HUD sensitivity",
                              detail: "Higher means less wrist movement to reach an item. Your pointer, volume and zoom stay the same.",
                              range: WandPointerSensitivity.percentRange, step: 5, standard: WandSetting.standardHUDAim,
                              restriction: custom ? nil : "The HUD uses 100%. Turn on Custom sensitivity to use your saved setting.")
            toggle(.keepFollowUpsOpen, "Stay open after Select All",
                   "Hold to open the HUD and let go on Select All. The curved line means you can choose another item straight away.")
        }
    }

    private var buttons: some View {
        let version: String
        switch facts.controlVersion {
        case .pointerV1: version = "Pointer"
        case .scrollV2: version = "Hold to scroll"
        case .sustainedV3: version = "Hold to continue scrolling"
        }
        let hold = facts.touchOnly == true ? WandTouchLightCopy.version : "Choose what happens when you hold the mouse button."
        let shortcut = model.state.number(.shortcutVersion)
        let release = shortcut == 0 || shortcut >= 4 ? " Keep either button held until you’re done." : ""
        return section(.buttons, "Buttons and gestures", icon: "hand.tap", summary: version) {
            toggle(.tapToClick, "Tap to click", facts.touchOnly == true ? WandTouchLightCopy.click
                   : "Tap the mouse button to click. When off, stopping the pointer clicks automatically.")
            VStack(alignment: .leading, spacing: 6) {
                Picker("Hold behaviour", selection: model.controlVersion) {
                    Text("V1 · Pointer").tag(WandControlVersion.pointerV1.rawValue)
                        .help("Use the pointer without holding the mouse button to scroll.")
                    Text("V2 · Hold to scroll").tag(WandControlVersion.scrollV2.rawValue)
                        .help("Hold the mouse button and move the Wand to scroll.")
                    Text("V3 · Hold to continue scrolling").tag(WandControlVersion.sustainedV3.rawValue)
                        .help("Start scrolling, then keep holding to carry on at the same speed.")
                }
                .pickerStyle(.radioGroup)
                .help(hold)
                WandSettingDetail(text: hold)
                if facts.touchOnly == true, facts.controlVersion.usesHeldScroll, facts.touchToMove, facts.heldScrolling {
                    Text("Scroll without moving the pointer").fontWeight(.semibold)
                    WandSettingDetail(text: WandTouchLightCopy.scrollTip)
                }
                WandSettingNotes(reason: nil, error: model.errors[.controlVersion])
            }
            if facts.touchOnly == true {
                toggle(.pageRamp, "Gradual scrolling in Codex and Chrome", pageRampDetail)
            }
            if facts.isSense {
                toggle(.heldShortcuts, "Hold a button, then click",
                       "Hold the mouse button and press left for Current app or right for a screenshot. Either button can go first.\(release) A scroll or drag already in progress takes priority.")
            }
            toggle(.flickScroll, "Flick to scroll", "In mouse mode, flick up then lower slowly to scroll up. No buttons needed.")
            if facts.isSense {
                toggle(.reviewOutline, "Review circle",
                       "Follow your turns with a faint green ring in Review changes in VS Code. Hidden with Reduce Motion or Nods and shakes.")
            }
            toggle(.reviewAxisGestures, "Nods and shakes for reviews",
                   "Nod for the next change or shake sideways for the previous one. Replaces circles and flicks.")
        }
    }

    private var screenshots: some View {
        let colour = WandSetting.screenshotLineColor
        let rainbow = model.state.flag(.rainbowScreenshot)
        let reason = model.state.unavailableReason(colour) ?? (rainbow ? "Turn off Rainbow line to use one colour." : nil)
        let name = WandLineColour(rawValue: model.state.number(colour))?.name ?? "Cyan"
        return section(.screenshots, "Screenshots", icon: "pencil.tip", summary: rainbow ? "Rainbow line" : "\(name) line") {
            VStack(alignment: .leading, spacing: 6) {
                Picker("Line colour", selection: Binding(get: { model.state.number(colour) },
                                                         set: { model.set(colour, .number($0)) })) {
                    ForEach(WandLineColour.allCases, id: \.rawValue) { choice in
                        Text(choice.name).tag(choice.rawValue).help("Draw the screenshot outline in \(choice.name.lowercased()).")
                    }
                }
                .disabled(reason != nil)
                .accessibilityLabel("Screenshot line colour")
                .help(reason ?? "The colour of the line you draw around a screenshot.")
                WandSettingNotes(reason: reason, error: model.errors[colour])
            }
            toggle(.rainbowScreenshot, "Rainbow line",
                   "Change colour as you draw. Turn off to use your chosen colour. The light follows the tip unless a recording or warning takes priority.")
        }
    }

    private var lights: some View {
        section(.lights, "Lights", icon: "lightbulb", summary: "\(model.state.number(.recordingBrightness))% while you record") {
            WandSettingSlider(model: model, setting: .recordingBrightness, title: "Recording brightness", name: "Recording light brightness",
                              detail: "Sets the brightest red while you record. The light stays dim in silence.",
                              range: WandRecordingLight.range, step: 5, standard: WandRecordingLight.defaultPeak)
            if facts.touchOnly == true {
                toggle(.activityPulses, "Match the light to your speed",
                       "Blue brightens gradually as you move faster and pulses as you scroll. Green responds to the HUD.")
                toggle(.touchLight, WandTouchLightCopy.label, WandTouchLightCopy.note)
            }
        }
    }

    /// The two apps the Wand works with. Each keeps its own settings.
    private var integrations: some View {
        section(.integrations, "Integrations", icon: "app.connected.to.app.below.fill", summary: "Agent Flow and Agentic Mouse") {
            WandIntegrationRow(name: "Agent Flow", detail: "Turns what you say into text when you press the speech button.",
                               path: "/Applications/AgentFlow.app", page: "https://ethansk.github.io/AgentFlow/")
            if facts.touchOnly == true {
                toggle(.recordingLevel, "Light up as you speak",
                       "Agent Flow shares only a volume reading. The red light and flames follow your voice when independent recording lights and Match the light to your speed are on.")
            }
            Divider()
            WandIntegrationRow(name: "Agentic Mouse", detail: "Shows the HUD and carries out the action you choose.",
                               path: "/Applications/AgenticMouse.app", page: "https://ethansk.github.io/agentic-mouse/")
        }
    }

    private var support: some View {
        let kept = model.state.flag(.batteryHistory)
        return section(.help, facts.isSense ? "Battery and help" : "Help", icon: "questionmark.circle",
                       summary: facts.isSense ? (kept ? "Battery history on" : "Battery history paused") : "Wand Guide") {
            if facts.isSense {
                toggle(.batteryHistory, "Keep battery history",
                       "Saves battery readings on this Mac so Debug can show how the Wand has been running. Live readings carry on when this is off.")
            }
            toggle(.wandGuide, "Wand Guide", "Show the Wand controls in a small panel at the top right.")
        }
    }

    /// Ethan keeps saved choices and trials apart, so say which this page is.
    private var footer: some View {
        HStack(spacing: 12) {
            WandSettingDetail(text: "Settings save straight away. In Debug, changes marked for this session last until you reset them or restart the Receiver.")
            Spacer(minLength: 0)
            Button("Open Debug") {
                NSApp.sendAction(#selector(WandReceiverApplication.showDiagnosticsPane), to: nil, from: nil)
            }
            .fixedSize()
            .help("Try other trails and compare earlier versions in Debug.")
        }
        .padding(.horizontal, 4)
        .padding(.top, 4)
    }

    // MARK: Parts

    private func section<Content: View>(_ part: Part, _ title: String, icon: String, summary: String,
                                       @ViewBuilder content: @escaping () -> Content) -> some View {
        let expanded = Binding<Bool>(get: { unfolded.contains(part) }, set: { show in
            if show { _ = unfolded.insert(part) } else { _ = unfolded.remove(part) }
        })
        return DisclosureGroup(isExpanded: expanded) {
            VStack(alignment: .leading, spacing: 16) {
                Divider()
                content()
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(Color(red: 0.93, green: 0.78, blue: 0.58))
                    .frame(width: 26)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 18, weight: .semibold)).accessibilityAddTraits(.isHeader)
                    WandSettingDetail(text: summary)
                }
            }
        }
        .disclosureGroupStyle(WandDisclosureStyle(name: title))
        .frame(maxWidth: .infinity, alignment: .leading)
        .font(.system(size: 14))
        .padding(20)
        .background(Color(red: 0.067, green: 0.106, blue: 0.145), in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(.white.opacity(0.12)).allowsHitTesting(false))
    }

    /// Debug can hold a different value for now. Say so beside the switch, with
    /// the choice it will go back to.
    private func trial(_ setting: WandSetting) -> String? {
        guard model.state.sessionValues[setting] != nil else { return nil }
        guard case .flag(let saved)? = model.state.resetValues[setting] else { return "Debug is trying this for now." }
        return "Debug is trying this for now. Your saved choice is \(saved ? "On" : "Off")."
    }

    private var sensitivity: some View {
        let reason = model.state.unavailableReason(.pointerSensitivity)
        let percent = Int(model.sensitivityDraft.rounded())
        let standard = WandPointerSensitivity.percent(gain: WandSenseTuning.defaultPointerGain)
        return VStack(alignment: .leading, spacing: 6) {
            LabeledContent("Sensitivity") { Text("\(percent)%").monospacedDigit() }.fontWeight(.semibold)
            Slider(value: $model.sensitivityDraft,
                   in: Double(WandPointerSensitivity.percentRange.lowerBound)...Double(WandPointerSensitivity.percentRange.upperBound),
                   step: 5, onEditingChanged: model.sensitivityEditingChanged)
                .labelsHidden()
                .accessibilityLabel("Pointer sensitivity")
                .accessibilityValue("\(percent) percent")
                .wandSliderReset("\(standard)%", help: "Drag to change how far the pointer moves. It saves when you let go.", reason: reason) {
                    model.sensitivityDraft = Double(standard)
                }
                .onDisappear(perform: model.cancelSensitivityEdit)
            WandSettingDetail(text: "Sets how far the pointer moves when you turn the Wand. Double-click to reset to \(standard)%.")
            WandSettingNotes(reason: reason, error: model.errors[.pointerSensitivity])
        }
    }

    private var pageRampDetail: String {
        if facts.controlVersion != .sustainedV3 || !facts.heldScrolling || !model.state.flag(.sustainedScroll) {
            return "Use Hold to continue scrolling in V3 and turn on Keep scrolling while held in Debug."
        }
        if model.state.flag(.directScrolling) { return "Turn off Direct scrolling in Debug to use this." }
        if model.state.flag(.smoothPageScroll) { return "Smooth scrolling already controls the size of each step. Turn it off in Debug to use this." }
        if model.state.flag(.nativeScrollCurve) { return "Turn off Speed up or slow down in the same direction in Debug to use this." }
        if model.state.flag(.finePageScroll) && model.state.number(.finePageVersion) == 1 {
            return "Choose Latest for Fine scroll steps in Debug to use this."
        }
        if model.state.number(.pageRampVersion) == 1 {
            return "V1 starts with small steps even on a moderate flick. Fast flicks use normal wheel steps."
        }
        return "Flick for normal wheel steps. Start gently or slow down for smaller steps that grow as you speed up again."
    }

    private func toggle(_ setting: WandSetting, _ title: String, _ detail: String) -> some View {
        let reason = model.state.unavailableReason(setting)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(setting == .wandAnimations ? .system(size: 18, weight: .semibold) : .system(size: 14, weight: .semibold))
                    WandSettingDetail(text: detail)
                }
                // The switch carries the same title and explanation. Don't
                // have VoiceOver read them twice. — GPT-6.3 Astra
                .accessibilityHidden(true)
                Spacer(minLength: 0)
                Toggle(title, isOn: model.flag(setting))
                    .toggleStyle(.switch)
                    .labelsHidden()
                    .accessibilityLabel(Text(title))
                    .accessibilityHint(Text(reason ?? detail))
                    .help(reason ?? detail)
                    .disabled(reason != nil)
            }
            .help(reason ?? detail)
            WandSettingNotes(reason: reason, error: model.errors[setting], trial: trial(setting))
        }
    }
}

/// The native disclosure group, with the whole heading as its button. macOS only
/// lets you click the small arrow, which is hard to hit with a wand.
/// — Claude Opus 5.6
private struct WandDisclosureStyle: DisclosureGroupStyle {
    let name: String

    func makeBody(configuration: Configuration) -> some View {
        WandDisclosure(configuration: configuration, name: name)
    }
}

private struct WandDisclosure: View {
    let configuration: DisclosureGroupStyleConfiguration
    let name: String
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let expanded = configuration.isExpanded
        VStack(alignment: .leading, spacing: 14) {
            Button {
                withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { configuration.isExpanded.toggle() }
            } label: {
                HStack(spacing: 10) {
                    configuration.label
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(.secondary)
                        .rotationEffect(.degrees(expanded ? 90 : 0))
                        .accessibilityHidden(true)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(expanded ? "Open" : "Closed")
            .help(expanded ? "Close \(name)" : "Open \(name)")
            // Closed content is removed, not hidden, so its preview stops too.
            if expanded { configuration.content }
        }
    }
}

private extension View {
    /// Keep native dragging and arrow keys, with the same reset available
    /// by double-click and as a VoiceOver action. — GPT-6.3 Astra
    func wandSliderReset(_ value: String, help: String, reason: String?, reset: @escaping () -> Void) -> some View {
        let hint = reason ?? "\(help) Double-click to reset to \(value)."
        return self.help(hint)
            .accessibilityHint(Text(hint))
            .accessibilityAction(named: Text("Reset to \(value)"), reset)
            .simultaneousGesture(TapGesture(count: 2).onEnded { reset() })
            .disabled(reason != nil)
    }
}

/// A percentage that saves once, when you let go. Arrow keys save each step.
/// `preview` hears every position on the way, for a picture to follow.
/// — Claude Opus 5.6
private struct WandSettingSlider: View {
    @ObservedObject var model: WandSettingsModel
    let setting: WandSetting
    let title: String, name: String, detail: String
    let range: ClosedRange<Int>, step: Int, standard: Int
    var restriction: String?
    var preview: ((Int?) -> Void)? = nil
    @State private var draft: Double? = nil
    @State private var editing = false

    var body: some View {
        let saved = model.state.number(setting)
        let shown = Int((draft ?? Double(saved)).rounded())
        let reason = model.state.unavailableReason(setting) ?? restriction
        let position = Binding<Double>(get: { draft ?? Double(saved) }, set: { value in
            if editing {
                draft = value
                preview?(Int(value.rounded()))
            } else { save(value) }
        })
        VStack(alignment: .leading, spacing: 6) {
            LabeledContent(title) { Text("\(shown)%").monospacedDigit() }.fontWeight(.semibold)
            Slider(value: position, in: Double(range.lowerBound)...Double(range.upperBound), step: Double(step),
                   onEditingChanged: { active in
                editing = active
                if !active, let draft { save(draft) }
            })
            .labelsHidden()
            .accessibilityLabel(name)
            .accessibilityValue("\(shown) percent")
            .wandSliderReset("\(standard)%", help: detail, reason: reason) { save(Double(standard)) }
            .onDisappear {
                if editing || draft != nil {
                    editing = false
                    draft = nil
                    preview?(nil)
                }
            }
            WandSettingDetail(text: detail)
            WandSettingNotes(reason: reason, error: model.errors[setting])
        }
    }

    private func save(_ value: Double) {
        let next = Int(value.rounded())
        draft = nil
        preview?(nil)
        if restriction == nil, next != model.state.number(setting) { model.set(setting, .number(next)) }
    }
}

/// An app the Wand works with, and if it's open. Read when the section opens and
/// when any app opens or quits, so nothing has to keep checking.
/// — Claude Opus 5.6
private struct WandIntegrationRow: View {
    private enum Status { case missing, closed, running }

    let name: String, detail: String, path: String, page: String
    @State private var status = Status.closed
    @State private var opening = false
    @State private var openError: String?

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(nsImage: NSWorkspace.shared.icon(forFile: path))
                .resizable().frame(width: 32, height: 32).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 8) {
                    Text(name).fontWeight(.semibold)
                    Text(status == .running ? "Open" : status == .closed ? "Not open" : "Not installed")
                        .font(.system(size: 12))
                        .foregroundStyle(status == .running ? Color(red: 0.45, green: 0.86, blue: 0.62) : WandSettingDetail.ink)
                }
                WandSettingDetail(text: detail)
                if let openError {
                    WandSettingNotes(reason: nil, error: openError)
                }
            }
            Spacer(minLength: 0)
            if status == .closed {
                Button(opening ? "Opening…" : "Open", action: open)
                    .disabled(opening)
                    .fixedSize()
                    .help(opening ? "Waiting for \(name) to open." : "Open \(name) so the Wand can use it.")
                    .accessibilityLabel(opening ? "Opening \(name)" : "Open \(name)")
            }
            if let page = URL(string: page) {
                Link("About", destination: page)
                    .accessibilityLabel("About \(name)")
                    .help("Read about \(name) in your browser.")
            }
        }
        .onAppear(perform: refresh)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in refresh() }
        .onReceive(NSWorkspace.shared.notificationCenter.publisher(for: NSWorkspace.didLaunchApplicationNotification)) { _ in refresh() }
        .onReceive(NSWorkspace.shared.notificationCenter.publisher(for: NSWorkspace.didTerminateApplicationNotification)) { _ in refresh() }
    }

    private func refresh() {
        let running = NSWorkspace.shared.runningApplications.contains { !$0.isTerminated && $0.bundleURL?.standardizedFileURL.path == path }
        status = running ? .running : FileManager.default.fileExists(atPath: path) ? .closed : .missing
        if status != .closed { openError = nil }
    }

    private func open() {
        opening = true
        openError = nil
        NSWorkspace.shared.openApplication(at: URL(fileURLWithPath: path), configuration: NSWorkspace.OpenConfiguration()) { _, error in
            DispatchQueue.main.async {
                opening = false
                refresh()
                if error != nil, status == .closed {
                    openError = "Couldn’t open \(name). Try opening it from Applications."
                }
            }
        }
    }
}

/// macOS dims disabled menu items, so sometimes every Wand name was
/// unreadable over the page behind it. Keep statuses and reasons on a solid
/// surface and offer actions only for eligible Wands, even during live changes.
/// Reported by Ethan. Fixed by GPT-6.3 Astra.
private struct WandDeviceChoices: View {
    private enum Purpose: String {
        case use = "Use Wand"
        case preferred = "Default when plugged in"

        var help: String {
            self == .use ? "Choose which Wand moves the pointer now." :
                "Choose which Wand to prefer when several are plugged in."
        }
    }

    @ObservedObject var model: WandSettingsModel
    @State private var open: Purpose?
    private var picker: WandPicker { model.state.facts.picker }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                trigger(.use)
                trigger(.preferred)
            }
            if let preferred = picker.options.first(where: { $0.preferred }) {
                WandSettingDetail(text: "Default with several plugged in · " + preferred.displayName)
            }
            if !picker.note.isEmpty { WandSettingDetail(text: picker.note) }
            WandSettingNotes(reason: nil, error: model.choiceError)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 4)
    }

    private func trigger(_ purpose: Purpose) -> some View {
        let showing = Binding(get: { open == purpose }, set: { presented in
            if presented { open = purpose } else if open == purpose { open = nil }
        })
        let help = picker.restriction(forUse: purpose == .use) ?? purpose.help
        return Button { showing.wrappedValue.toggle() } label: {
            HStack(spacing: 8) {
                Text(purpose.rawValue)
                Image(systemName: "chevron.down").font(.caption).accessibilityHidden(true)
            }
            .fixedSize()
        }
        .help(help)
        .accessibilityValue(showing.wrappedValue ? "Open" : "Closed")
        .popover(isPresented: showing, arrowEdge: .bottom) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(purpose.rawValue).font(.headline).accessibilityAddTraits(.isHeader)
                    // With no eligible Wands the popover had no keyboard
                    // target for Escape. Found and fixed by GPT-6.3 Astra.
                    if !picker.options.contains(where: { purpose == .use ? picker.canUse($0) : picker.canSetDefault($0) }) {
                        Spacer()
                        Button("Close") { open = nil }
                            .controlSize(.small)
                            .keyboardShortcut(.cancelAction)
                            .accessibilityLabel("Close \(purpose.rawValue)")
                            .help("Close this list without making a change.")
                    }
                }
                WandSettingDetail(text: help)
                ViewThatFits(in: .vertical) {
                    options(purpose).fixedSize(horizontal: false, vertical: true)
                    ScrollView { options(purpose) }
                }
                .frame(maxHeight: 300)
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(16)
            .frame(width: 356, alignment: .leading)
            .background(Color(red: 0.067, green: 0.106, blue: 0.145))
            .environment(\.colorScheme, .dark)
        }
    }

    private func options(_ purpose: Purpose) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(picker.options, id: \.token) { item in
                Divider()
                let using = purpose == .use
                let allowed = using ? picker.canUse(item) : picker.canSetDefault(item)
                let action = using ? (item.connected ? "Use" : "Reconnect") : (item.preferred ? "Clear default" : "Set default")
                let help = using ? useHelp(item) : (item.preferred ? "Remove this Wand as the default." : "Prefer this Wand next time several are plugged in.")
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(item.displayName).fontWeight(.semibold)
                            .fixedSize(horizontal: false, vertical: true)
                        WandSettingDetail(text: [item.battery, item.link, item.state, item.preferred ? "Default" : ""]
                            .filter { !$0.isEmpty }.joined(separator: " · "))
                        if using && !item.selected && !item.available {
                            WandSettingDetail(text: help)
                        } else if !using && !item.known {
                            WandSettingDetail(text: "Set up this Wand before making it the default.")
                        }
                    }
                    .accessibilityElement(children: .combine)
                    Spacer(minLength: 0)
                    if allowed {
                        Button(action) {
                            open = nil
                            model.chooseWand((using ? "use." : item.preferred ? "clear." : "prefer.") + item.token)
                        }
                        .fixedSize()
                        .accessibilityLabel("\(action) · \(item.displayName)")
                        .help(help)
                    } else if using ? item.selected : item.preferred {
                        Image(systemName: "checkmark").foregroundStyle(.cyan).accessibilityLabel("Selected")
                    }
                }
            }
        }
    }

    private func useHelp(_ item: WandPicker.Option) -> String {
        if !item.available {
            return item.link == "Offline" ? "Plug this Wand in to use it." : "This Wand can’t be selected right now."
        }
        if item.connected { return "Switch to this Wand now. Your default stays the same." }
        return "Turn on this Wand to reconnect. If it doesn’t connect, the Receiver goes back to your current Wand."
    }
}

/// Ethan: "floating message saying which wand is in use right at the top." It
/// stays put while the page scrolls, and only appears with several Wands.
private struct WandCurrentBadge: View {
    let picker: WandPicker

    private var active: WandPicker.Option? { picker.options.first(where: { $0.active }) }
    private var wand: WandPicker.Option? { active ?? picker.options.first(where: { $0.selected }) }
    private var state: String {
        if let active { return [active.state,active.battery,active.link].filter{!$0.isEmpty}.joined(separator:" · ") }
        return wand == nil ? "Choose one below" : "Waiting to connect"
    }
    private var help: String {
        if let reason = picker.restriction(forUse: true) { return reason }
        if active != nil { return "Only this Wand controls your Mac. Choose another with Use Wand." }
        return wand == nil ? "Choose Use Wand to pick one." : "Waiting for this Wand. Turn it on or plug it in."
    }

    var body: some View {
        if picker.options.count > 1 {
            let name = Text(wand?.displayName ?? "No Wand selected")
                .fontWeight(.semibold).lineLimit(1).truncationMode(.middle)
            let status = Text(state)
                .foregroundStyle(active == nil ? Color(red: 0.97, green: 0.81, blue: 0.57) : Color(red: 0.76, green: 0.82, blue: 0.86))
                .lineLimit(2).fixedSize(horizontal: false, vertical: true)
            // At maximum zoom the connection status squeezed the name
            // down to a few letters. Found and fixed by GPT-6.3 Astra.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { name; status }.fixedSize()
                VStack(alignment: .leading, spacing: 2) { name; status }
            }
            .font(.system(size: 13))
            .accessibilityElement(children: .combine)
            .help([wand?.displayName, state, help].compactMap { $0 }.joined(separator: " · "))
        }
    }
}

/// Which wand these settings are for and if it's connected, so a change made
/// while it's away is understood to apply when it connects. — Claude Opus 5.5
struct WandSettingsConnectionRow: View {
    let facts: WandSettingsFacts

    // Settings uses the still from Debug’s Three.js lair. Decode it once, outside
    // the receiver's input lane. Keep the connection visible without assets.
    private static func artwork(_ file: String) -> NSImage? {
        guard let root = Bundle.main.resourceURL else { return nil }
        return NSImage(contentsOf: root.appendingPathComponent("magic-wand/hardware/xiao-wand-dashboard/" + file))
    }
    private static let backdrop = artwork("observatory.jpg")
    private static let mark = artwork("mark.png")

    var body: some View {
        HStack(spacing: 14) {
            if let mark = Self.mark {
                Image(nsImage: mark).resizable().frame(width: 64, height: 64).accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 5) {
                Text(facts.picker.current ?? (facts.isSense ? "Sense wand" : "Puck wand"))
                    .font(.system(size: 25, weight: .semibold, design: .serif))
                Text(connection).foregroundStyle(.white.opacity(0.94))
                if let calibration = facts.calibrationSummary {
                    Text(calibration).font(.callout).foregroundStyle(Color(red: 1, green: 0.86, blue: 0.67))
                }
            }
            .shadow(color: .black, radius: 3)
        }
        .padding(20)
        .frame(maxWidth: .infinity, minHeight: 136, alignment: .leading)
        .background {
            GeometryReader { size in
                if let backdrop = Self.backdrop {
                    Image(nsImage: backdrop).resizable().scaledToFill()
                        .frame(width: size.size.width * 1.38, height: size.size.height)
                        .overlay(LinearGradient(colors: [Color.black.opacity(0.98), Color.black.opacity(0.8), .clear, .clear],
                                                startPoint: .leading, endPoint: .trailing))
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.14)))
        .accessibilityElement(children: .combine)
    }

    private var connection: String {
        switch facts.connection {
        case .ready(let transport): return transport.map { "Connected over \($0)" } ?? "Connected"
        case .starting: return "Connecting…"
        case .searching: return "Not connected · Changes apply when it connects"
        }
    }
}

/// The short secondary line under a control's title. — Claude Opus 5.5
struct WandSettingDetail: View {
    let text: String
    static let ink = Color(red: 0.76, green: 0.82, blue: 0.86)

    var body: some View {
        Text(text)
            .font(.system(size: 13))
            .lineSpacing(2)
            .foregroundStyle(Self.ink)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Availability and save errors under a control. Errors stay visible until
/// that setting saves successfully; the control already shows the last
/// working value. — Claude Opus 5.5
struct WandSettingNotes: View {
    let reason: String?
    let error: String?
    var trial: String? = nil

    var body: some View {
        if let trial {
            Label(trial, systemImage: "clock.arrow.circlepath")
                .font(.system(size: 13))
                .foregroundStyle(Color(red: 0.93, green: 0.78, blue: 0.58))
                .fixedSize(horizontal: false, vertical: true)
        }
        if let reason {
            Label(reason, systemImage: "info.circle")
                .font(.system(size: 13))
                .foregroundStyle(Color(red: 0.69, green: 0.78, blue: 0.85))
                .fixedSize(horizontal: false, vertical: true)
        }
        if let error {
            Label(error, systemImage: "exclamationmark.triangle.fill")
                .font(.callout)
                .foregroundStyle(Color(red: 1, green: 0.61, blue: 0.67))
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: - Pointer trail

/// The six effects in the order they sit across the preview, so each picture is
/// directly above its own control. — Claude Opus 5.6
private enum WandTrailChannel: Int, CaseIterable, Identifiable {
    case movement, drag, scroll, recording, puff, hud

    static let motion: [WandTrailChannel] = [.movement, .drag, .scroll]
    static let moments: [WandTrailChannel] = [.recording, .puff, .hud]
    var id: Int { rawValue }

    var path: WritableKeyPath<WandTrailMix, Int> {
        switch self {
        case .movement: return \.movement
        case .drag: return \.drag
        case .scroll: return \.scroll
        case .recording: return \.recording
        case .puff: return \.puff
        case .hud: return \.hud
        }
    }
    var title: String {
        switch self {
        case .movement: return "Movement"
        case .drag: return "Dragging"
        case .scroll: return "Scrolling"
        case .recording: return "Recording"
        case .puff: return "App switch"
        case .hud: return "HUD"
        }
    }
    /// When you'd see it, shown under the moving preview.
    var moment: String {
        switch self {
        case .movement: return "As you move the pointer"
        case .drag: return "While you hold and drag"
        case .scroll: return "As you scroll"
        case .recording: return "While Agent Flow records"
        case .puff: return "When you switch apps with the Wand"
        case .hud: return "While the HUD is open"
        }
    }
    var tint: Color {
        switch self {
        case .movement: return Color(trail: 0x00CCFF)
        case .drag: return Color(trail: 0x5B84FF)
        case .scroll: return Color(trail: 0x35DDD0)
        case .recording: return Color(trail: 0xFF5A32)
        case .puff: return Color(trail: 0xFFD9A3)
        case .hud: return Color(trail: 0x28E889) // The real trail turns green here.
        }
    }
}

/// A preset is a motion half and a moments half, tuned to sit well together. Any
/// two halves can be paired, which is how presets combine. Keep every half unique
/// or a pairing can't be named from the saved mix alone. — Claude Opus 5.6
private struct WandTrailPreset: Identifiable {
    let name: String, detail: String
    let mix: WandTrailMix
    var id: String { name }

    static let all: [WandTrailPreset] = [
        WandTrailPreset(name: "Standard", detail: "Balanced for every day", mix: WandTrailMix()),
        WandTrailPreset(name: "Quiet", detail: "A light touch",
                        mix: WandTrailMix(movement: 1, drag: 1, scroll: 1, recording: 1, puff: 1, hud: 1)),
        WandTrailPreset(name: "Comet", detail: "Long, bright sweeps",
                        mix: WandTrailMix(movement: 3, drag: 3, scroll: 2, recording: 2, puff: 1, hud: 1)),
        WandTrailPreset(name: "Ember", detail: "Fire while you record",
                        mix: WandTrailMix(movement: 1, drag: 2, scroll: 1, recording: 3, puff: 1, hud: 1)),
        WandTrailPreset(name: "Fireworks", detail: "Bursts as you switch",
                        mix: WandTrailMix(movement: 2, drag: 2, scroll: 3, recording: 2, puff: 3, hud: 3)),
        WandTrailPreset(name: "Full power", detail: "Everything turned up",
                        mix: WandTrailMix(movement: 3, drag: 3, scroll: 3, recording: 3, puff: 3, hud: 3)),
    ]
    static func matching(_ mix: WandTrailMix, _ channels: [WandTrailChannel]) -> WandTrailPreset? {
        all.first { preset in
            channels.allSatisfy { preset.mix[keyPath: $0.path] == mix[keyPath: $0.path] }
        }
    }
    static func nearest(to mix: WandTrailMix) -> WandTrailPreset {
        func distance(_ preset: WandTrailPreset) -> Int {
            WandTrailChannel.allCases.reduce(0) { $0 + abs(preset.mix[keyPath: $1.path] - mix[keyPath: $1.path]) }
        }
        return all.min(by: { distance($0) < distance($1) }) ?? all[0]
    }
}

/// What the saved mix is called: a preset, two presets combined, or an edited one.
/// Worked out from the mix each time, so there is no second copy to fall out of
/// step when Debug or an agent changes it. — Claude Opus 5.6
private struct WandTrailReading {
    let title: String, note: String?
    let chosen: WandTrailPreset?, edited: WandTrailPreset?
    let motion: WandTrailPreset?, moments: WandTrailPreset?

    init(_ mix: WandTrailMix, base: WandTrailPreset?) {
        let first = WandTrailPreset.matching(mix, WandTrailChannel.motion)
        let second = WandTrailPreset.matching(mix, WandTrailChannel.moments)
        if let exact = WandTrailPreset.all.first(where: { $0.mix == mix }) {
            title = exact.name; note = nil
            chosen = exact; edited = nil; motion = exact; moments = exact
        } else if let first, let second {
            title = "\(first.name) + \(second.name)"; note = "Two presets combined"
            chosen = nil; edited = nil; motion = first; moments = second
        } else {
            let start = base ?? WandTrailPreset.nearest(to: mix)
            let changed = WandTrailChannel.allCases.filter { start.mix[keyPath: $0.path] != mix[keyPath: $0.path] }
            title = "\(start.name) · Edited"
            note = changed.count > 2 ? "\(changed.count) effects changed"
                : "Changed: " + changed.map(\.title).joined(separator: ", ")
            chosen = nil; edited = start; motion = first; moments = second
        }
    }
}

/// One pass of the preview. Only the effects that changed play again, one after
/// another from left to right. The rest hold still. — Claude Opus 5.6
private struct WandTrailRun {
    let id = UUID(), start = Date()
    let channels: [WandTrailChannel]
    let from: WandTrailMix
    static let stagger = 0.13, length = 0.9
    var duration: Double { Self.length + Self.stagger * Double(channels.count) }

    func pose(_ channel: WandTrailChannel, _ mix: WandTrailMix, at date: Date) -> (level: Int, progress: Double) {
        guard let turn = channels.firstIndex(of: channel) else { return (level: mix[keyPath: channel.path], progress: 1) }
        let time = (date.timeIntervalSince(start) - Double(turn) * Self.stagger) / Self.length
        // Until its turn, an effect keeps showing the old level instead of blinking out.
        if time < 0 { return (level: from[keyPath: channel.path], progress: 1) }
        return (level: mix[keyPath: channel.path], progress: min(1, time))
    }
}

/// Ethan: "a balance of ... freedom of customization and guided ... making sure it's
/// always good but ... varying presets that can sort of combine ... Be inspired by
/// VST3 plugins." The presets are the way in. "Adjust each effect" opens one
/// channel strip per effect, and each half of the strip can borrow from another
/// preset. The renderer tunes all four levels, so there is no bad combination.
///
/// Ethan first missed all of this: "you just call it trail settings". So a moving
/// trail comes first, drawn from his own mix and length. The small pictures below
/// it stay still unless they are showing a change. — Claude Opus 5.6
private struct WandTrailRack: View {
    private struct Edit { let base: WandTrailPreset, mix: WandTrailMix }

    @ObservedObject var model: WandSettingsModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    // Which effect the preview shows, and a length still being dragged.
    @State private var scene: WandTrailChannel = .movement
    @State private var liveLength: Int? = nil
    @State private var showsEffects = false
    // For this visit only. The saved mix always comes from the model.
    @State private var previous: WandTrailMix? = nil
    @State private var edit: Edit? = nil
    @State private var run: WandTrailRun? = nil

    private static let levels = ["Off", "Subtle", "Standard", "Strong"]
    private static let quiet = Color(red: 0.76, green: 0.82, blue: 0.86)
    private static let accent = Color(red: 0.43, green: 0.78, blue: 0.88)

    private var mix: WandTrailMix { WandTrailMix(rawValue: model.state.number(.trailMix)) }
    private var reading: WandTrailReading {
        WandTrailReading(mix, base: edit?.mix == mix ? edit?.base : nil)
    }
    private var canAnimate: Bool {
        !reduceMotion && model.state.flag(.wandAnimations)
    }

    var body: some View {
        let version = model.state.number(.pointerTrailVersion)
        let reason = model.state.unavailableReason(.trailMix)
        let now = reading
        VStack(alignment: .leading, spacing: 14) {
            if reason != nil || version == 1 || version == 2 {
                if version == 1 || version == 2 { earlierVersion(version) }
                WandSettingDetail(text: "Saved mix · \(now.title) · \(model.state.number(.trailLength))% length")
            } else {
                if reduceMotion {
                    WandSettingNotes(reason: "Reduce Motion is on. The preview stays still and your mix is saved.", error: nil)
                }
                if model.state.flag(.wandAnimations) { preview }
                presets(now)
                WandSettingSlider(model: model, setting: .trailLength, title: "Trail length", name: "Trail length",
                                  detail: "How long the light stays behind the pointer. Changing presets keeps this length.",
                                  range: WandTrailMix.lengthRange, step: 10, standard: WandTrailMix().length, preview: { liveLength = $0 })
                DisclosureGroup(isExpanded: $showsEffects) {
                    rack(now)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Adjust each effect").fontWeight(.semibold)
                        WandSettingDetail(text: now.note ?? "Set how strong each part is, or mix two presets.")
                    }
                }
                .disclosureGroupStyle(WandDisclosureStyle(name: "the effect controls"))
            }
            WandSettingNotes(reason: reason, error: model.errors[.trailMix])
        }
        .onChange(of: canAnimate) { playing in if !playing { run = nil } }
        .onChange(of: version) { _ in run = nil }
        .onChange(of: showsEffects) { shown in if !shown { run = nil } }
        .onChange(of: mix) { current in
            // Don't undo a newer change made outside this pane.
            // Found and fixed by GPT-6.3 Astra.
            if edit?.mix != current { previous = nil; edit = nil; run = nil }
        }
    }

    // MARK: Preview

    private var preview: some View {
        let level = mix[keyPath: scene.path]
        let length = CGFloat(liveLength ?? model.state.number(.trailLength)) / 100
        let shape = RoundedRectangle(cornerRadius: 12)
        let night = LinearGradient(colors: [Color(red: 0.030, green: 0.052, blue: 0.094), Color(red: 0.010, green: 0.020, blue: 0.036)],
                                   startPoint: .top, endPoint: .bottom)
        return VStack(spacing: 10) {
            WandTrailPreview(channel: scene, level: level, length: length, playing: canAnimate,
                             scrollSprites: WandTrailMix.usesScrollSprites(model.state.number(.pointerTrailVersion)))
                .frame(height: WandTrailPreviewView.space.height)
                .frame(maxWidth: .infinity)
                .background(night)
                .overlay(alignment: .bottom) {
                    HStack {
                        Text(scene.moment).foregroundStyle(Self.quiet)
                        Spacer()
                        Text(Self.levels[level]).fontWeight(.semibold).foregroundStyle(level == 0 ? Self.quiet : scene.tint)
                    }
                    .font(.system(size: 12))
                    .padding(.horizontal, 14)
                    .padding(.bottom, 10)
                    .allowsHitTesting(false)
                }
                .clipShape(shape)
                .overlay(shape.strokeBorder(Color.white.opacity(0.10)).allowsHitTesting(false))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(scene.title) preview")
                .accessibilityValue("\(Self.levels[level]). \(scene.moment).")
            ViewThatFits(in: .horizontal) {
                scenePicker.pickerStyle(.segmented).labelsHidden().fixedSize()
                scenePicker.pickerStyle(.menu)
            }
            .help("Choose which effect to look at. This doesn’t change your trail.")
            WandSettingDetail(text: "This preview shows the strength of each effect. To try a different look on your Wand, open Try a trail in Debug.")
        }
    }

    private var scenePicker: some View {
        Picker("Preview", selection: $scene) {
            ForEach(WandTrailChannel.allCases) { channel in Text(channel.title).tag(channel) }
        }
    }

    // MARK: Changes

    /// Every control ends here, so a preset and a single step are both one save.
    private func apply(_ next: WandTrailMix) {
        let before = mix, was = reading
        guard next != before else { return }
        model.set(.trailMix, .number(next.rawValue))
        guard mix == next else { return } // Not saved. The note below says why.
        previous = before
        edit = Edit(base: was.chosen ?? was.edited ?? WandTrailPreset.nearest(to: before), mix: next)
        let changed = WandTrailChannel.allCases.filter { next[keyPath: $0.path] != before[keyPath: $0.path] }
        // Show what was just changed, unless the preview is already on it.
        if !changed.contains(scene), let first = changed.first { scene = first }
        play(changed, from: before)
    }
    private func undoChange() {
        guard let last = previous, edit?.mix == mix else { return }
        apply(last)
        if mix == last { previous = nil }
    }
    private func play(_ channels: [WandTrailChannel], from old: WandTrailMix) {
        guard canAnimate, showsEffects, !channels.isEmpty else { return }
        let next = WandTrailRun(channels: channels, from: old)
        run = next
        // Ending the run pauses the timeline, so an open window costs nothing.
        DispatchQueue.main.asyncAfter(deadline: .now() + next.duration) {
            if self.run?.id == next.id { self.run = nil }
        }
    }

    // MARK: Presets

    private func presets(_ now: WandTrailReading) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 192), spacing: 8)], spacing: 8) {
            ForEach(WandTrailPreset.all) { preset in chip(preset, now) }
        }
    }

    private func chip(_ preset: WandTrailPreset, _ now: WandTrailReading) -> some View {
        let chosen = now.chosen?.id == preset.id, edited = now.edited?.id == preset.id
        let shape = RoundedRectangle(cornerRadius: 10)
        let edge: Color = chosen || edited ? Self.accent : Color.white.opacity(0.10)
        return Button { apply(preset.mix) } label: {
            HStack(spacing: 10) {
                bars(preset, motion: now.motion?.id == preset.id, moments: now.moments?.id == preset.id)
                VStack(alignment: .leading, spacing: 2) {
                    Text(preset.name).font(.system(size: 13, weight: .semibold))
                    Text(preset.detail).font(.system(size: 12)).foregroundStyle(Self.quiet)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, minHeight: 66, alignment: .leading)
            .background(Color.white.opacity(chosen ? 0.10 : 0.035), in: shape)
            .overlay(shape.strokeBorder(edge, style: StrokeStyle(lineWidth: chosen ? 1.5 : 1, dash: edited ? [4, 3] : [])).allowsHitTesting(false))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .help("Use \(preset.name). \(preset.detail). Your trail length stays the same.")
        .accessibilityAddTraits(chosen ? .isSelected : [])
    }

    /// A preset's six levels at a glance. The half in use is lit, so a combination
    /// shows which two presets it came from. — Claude Opus 5.6
    private func bars(_ preset: WandTrailPreset, motion: Bool, moments: Bool) -> some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(WandTrailChannel.allCases) { channel in
                let lit = WandTrailChannel.motion.contains(channel) ? motion : moments
                Capsule()
                    .fill(channel.tint.opacity(lit ? 1 : 0.42))
                    .frame(width: 3, height: 3 + CGFloat(preset.mix[keyPath: channel.path]) * 5)
                    .padding(.leading, channel == .recording ? 3 : 0)
            }
        }
        .frame(height: 18, alignment: .bottom)
        .accessibilityHidden(true)
    }

    // MARK: Rack

    private func rack(_ now: WandTrailReading) -> some View {
        let shape = RoundedRectangle(cornerRadius: 12)
        return VStack(spacing: 0) {
            HStack(spacing: 8) {
                Text(now.title).font(.system(size: 14, weight: .semibold)).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                if previous != nil && edit?.mix == mix {
                    Button("Undo", action: undoChange).fixedSize().help("Go back to the mix before your last change.")
                }
                Button("Reset to Standard") { apply(WandTrailMix()) }
                    .fixedSize()
                    .disabled(mix == WandTrailMix())
                    .help("Set all six effects to Standard. Your trail length stays the same.")
            }
            .controlSize(.small)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            // Keep each example directly above its slider when the window
            // narrows or the text grows. — GPT-6.3 Astra
            ViewThatFits(in: .horizontal) {
                effects(WandTrailChannel.allCases, now, playLabel: "Play all six effects").frame(minWidth: 594)
                VStack(spacing: 0) {
                    effects(WandTrailChannel.motion, now, playLabel: "Play the motion effects")
                    effects(WandTrailChannel.moments, now, playLabel: "Play the moments effects")
                }
            }
        }
        .background(Color(red: 0.040, green: 0.066, blue: 0.094), in: shape)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color.white.opacity(0.10)).allowsHitTesting(false))
    }

    private func effects(_ channels: [WandTrailChannel], _ now: WandTrailReading, playLabel: String) -> some View {
        VStack(spacing: 0) {
            stage(channels, playLabel: playLabel)
            VStack(spacing: 12) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(channels) { channel in strip(channel) }
                }
                HStack(spacing: 0) {
                    if channels.contains(.movement) { source("Motion", WandTrailChannel.motion, now.motion) }
                    if channels.contains(.recording) { source("Moments", WandTrailChannel.moments, now.moments) }
                }
            }
            .padding(.vertical, 12)
            .overlay {
                if channels.count == WandTrailChannel.allCases.count {
                    Rectangle().fill(Color.white.opacity(0.09)).frame(width: 1).padding(.vertical, 12)
                        .allowsHitTesting(false)
                }
            }
        }
    }

    private func stage(_ channels: [WandTrailChannel], playLabel: String) -> some View {
        let mix = self.mix
        let run = canAnimate && self.run?.channels.contains(where: channels.contains) == true ? self.run : nil
        return Button { play(channels, from: mix) } label: {
            TimelineView(.animation(minimumInterval: 1.0 / 60, paused: run == nil)) { time in
                Canvas { context, size in
                    let width = size.width / CGFloat(channels.count)
                    for (index, channel) in channels.enumerated() {
                        let cell = CGRect(x: width * CGFloat(index), y: 0, width: width, height: size.height)
                        let pose: (level: Int, progress: Double) = run?.pose(channel, mix, at: time.date)
                            ?? (level: mix[keyPath: channel.path], progress: 1)
                        WandTrailStage.draw(context, channel, level: pose.level, progress: pose.progress, in: cell)
                    }
                }
            }
            .frame(height: 118)
            .background(Color(red: 0.016, green: 0.029, blue: 0.046))
            .overlay(alignment: .topTrailing) {
                if canAnimate {
                    Image(systemName: "play.fill").font(.system(size: 9))
                        .foregroundStyle(Color.white.opacity(0.5)).padding(8)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!canAnimate)
        .help(playLabel)
        .accessibilityLabel(playLabel)
        .accessibilityHidden(!canAnimate)
    }

    /// Four stops on a native slider. A drag saves at most once per stop, so the
    /// real trail changes as you compare them. — Claude Opus 5.6
    private func strip(_ channel: WandTrailChannel) -> some View {
        let level = mix[keyPath: channel.path]
        let value = Binding<Double>(get: { Double(mix[keyPath: channel.path]) }, set: { position in
            var next = mix
            next[keyPath: channel.path] = Int(position.rounded())
            apply(next)
        })
        return VStack(spacing: 4) {
            Text(channel.title)
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1).minimumScaleFactor(0.85)
                .accessibilityHidden(true)
            Slider(value: value, in: 0...3, step: 1)
                .labelsHidden()
                .controlSize(.small)
                .tint(channel.tint)
                .accessibilityLabel(channel.title)
                .accessibilityValue(Self.levels[level])
                .wandSliderReset(Self.levels[WandTrailMix()[keyPath: channel.path]],
                                 help: "\(channel.title). \(channel.moment). Choose Off, Subtle, Standard or Strong.", reason: nil) {
                    value.wrappedValue = Double(WandTrailMix()[keyPath: channel.path])
                }
            Text(Self.levels[level])
                .font(.system(size: 12))
                .foregroundStyle(Self.quiet)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 8)
        .frame(maxWidth: .infinity)
    }

    /// Fill one half from any preset and leave the other half alone. — Claude Opus 5.6
    private func source(_ title: String, _ channels: [WandTrailChannel], _ current: WandTrailPreset?) -> some View {
        let choice = Binding<String>(get: { current?.id ?? "" }, set: { id in
            guard let preset = WandTrailPreset.all.first(where: { $0.id == id }) else { return }
            var next = mix
            for channel in channels { next[keyPath: channel.path] = preset.mix[keyPath: channel.path] }
            apply(next)
        })
        return Picker(title, selection: choice) {
            if current == nil { Text("Custom").tag("") }
            ForEach(WandTrailPreset.all) { preset in Text(preset.name).tag(preset.id) }
        }
        .pickerStyle(.menu)
        .controlSize(.small)
        .font(.system(size: 12))
        .fixedSize()
        .accessibilityLabel("\(title) preset")
        .help("Take \(channels.map { $0.title }.joined(separator: ", ")) from one preset and leave the rest alone.")
        .frame(maxWidth: .infinity)
    }

    /// V1 and V2 don't read the mix. Debug owns that choice, so lead back there
    /// instead of adding a second way to change it. — Claude Opus 5.6
    private func earlierVersion(_ version: Int) -> some View {
        let labels = WandSetting.previews[.pointerTrailVersion]?.labels ?? []
        let name = labels.indices.contains(version - 1) ? "“\(labels[version - 1])”" : "an earlier trail"
        return HStack(spacing: 12) {
            Label("You’re trying \(name) from Debug. It doesn’t use these controls. Choose Latest there to go back to your saved mix.",
                  systemImage: "clock.arrow.circlepath")
                .font(.system(size: 13))
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            Button("Open Debug") {
                NSApp.sendAction(#selector(WandReceiverApplication.showDiagnosticsPane), to: nil, from: nil)
            }
            .help("Open Debug, then choose Latest in Power Mode (Magic Trail).")
        }
        .padding(12)
        .background(Color(red: 0.93, green: 0.78, blue: 0.58).opacity(0.10), in: RoundedRectangle(cornerRadius: 10))
    }
}

// MARK: - Moving preview

/// Ethan: "Core animation as well on the settings page ... Have trail animation for
/// trails setting section so it's ... easy, you know what it's talking about."
/// This is a picture of the trail, drawn from the chosen effect, its level and the
/// trail length. It never touches the real renderer or the pointer.
///
/// Core Animation plays it, so the app runs no timer and draws no frames. All
/// movement is taken off as soon as nobody can see it: section closed, scrolled
/// away, window covered or closed, trail off. Reduce Motion shows the same picture
/// standing still. — Claude Opus 5.6
private struct WandTrailPreview: NSViewRepresentable {
    let channel: WandTrailChannel, level: Int, length: CGFloat, playing: Bool, scrollSprites: Bool

    func makeNSView(context: Context) -> WandTrailPreviewView { WandTrailPreviewView(frame: .zero) }
    func updateNSView(_ view: WandTrailPreviewView, context: Context) {
        view.show(WandTrailPreviewView.Look(channel: channel, level: level, length: length, scrollSprites: scrollSprites), playing: playing)
    }
    static func dismantleNSView(_ view: WandTrailPreviewView, coordinator: ()) { view.stop() }
}

private final class WandTrailPreviewView: NSView {
    struct Look: Equatable { let channel: WandTrailChannel, level: Int, length: CGFloat, scrollSprites: Bool }
    /// The scene is drawn at one size, with y going up, and scaled to fit.
    static let space = CGSize(width: 640, height: 172)

    private let stage = CALayer()
    // One clock for the life of the view. Moving a slider changes the light
    // without sending the pointer back to where it started.
    private let epoch = CACurrentMediaTime()
    private var look: Look?, playing = false
    private var drawn: (look: Look, live: Bool, scale: CGFloat)?

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.masksToBounds = true
        stage.bounds = CGRect(origin: .zero, size: Self.space)
        layer?.addSublayer(stage)
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { nil }

    func show(_ look: Look, playing: Bool) {
        self.look = look
        self.playing = playing
        refresh()
    }
    func stop() {
        playing = false
        unwatch()
        refresh()
    }

    // Only a picture. Clicks and scrolling belong to the page.
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func layout() { super.layout(); refresh() }
    override func setFrameSize(_ size: NSSize) { super.setFrameSize(size); needsLayout = true }
    override func viewDidHide() { super.viewDidHide(); refresh() }
    override func viewDidUnhide() { super.viewDidUnhide(); refresh() }
    override func viewDidChangeBackingProperties() { super.viewDidChangeBackingProperties(); refresh() }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        unwatch()
        if let window {
            watch(NSWindow.didChangeOcclusionStateNotification, window)
            if let page = enclosingScrollView?.contentView { watch(NSView.boundsDidChangeNotification, page) }
        }
        needsLayout = true
        refresh()
    }

    // Told by the window and the page, so nothing has to keep checking.
    private static let signals = [NSWindow.didChangeOcclusionStateNotification, NSView.boundsDidChangeNotification]
    @objc private func surroundingsChanged(_ note: Notification) { refresh() }
    private func watch(_ name: Notification.Name, _ object: AnyObject) {
        NotificationCenter.default.addObserver(self, selector: #selector(surroundingsChanged(_:)), name: name, object: object)
    }
    private func unwatch() {
        for name in Self.signals { NotificationCenter.default.removeObserver(self, name: name, object: nil) }
    }

    private var onScreen: Bool {
        guard let window, window.occlusionState.contains(.visible), !isHiddenOrHasHiddenAncestor else { return false }
        return !visibleRect.isEmpty
    }

    private func refresh() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let fit = min(bounds.width / Self.space.width, bounds.height / Self.space.height)
        if fit > 0 {
            stage.position = CGPoint(x: bounds.midX, y: bounds.midY)
            // SwiftUI's own layers count down the page. Ask rather than assume,
            // or the flames would burn downwards.
            stage.setAffineTransform(CGAffineTransform(scaleX: fit, y: stage.contentsAreFlipped() ? -fit : fit))
        }
        guard let look else { return }
        let live = playing && onScreen, scale = window?.backingScaleFactor ?? 2
        if let drawn, drawn.look == look, drawn.live == live, drawn.scale == scale { return }
        drawn = (look: look, live: live, scale: scale)
        stage.sublayers = nil
        WandTrailScene(look: look, live: live, epoch: epoch, scale: scale, stage: stage).draw()
    }
}

/// Builds one picture. Every layer is placed where the still picture wants it.
/// When `live`, a loop that starts from that same place is added on top.
/// — Claude Opus 5.6
private struct WandTrailScene {
    let look: WandTrailPreviewView.Look, live: Bool, epoch: CFTimeInterval, scale: CGFloat
    let stage: CALayer

    // The colours of the real trail, from WandPaintedLight.
    private static let ice = 0x00BCFF, blue = 0x2A5CFF, violet = 0x8A6CFF
    private static let leaf = 0x28E889, forest = 0x16BA73, lime = 0xB4FF7E
    private static let lava = 0xFF2A12, orange = 0xFF7A18, gold = 0xFFD04A, purple = 0xB071FF
    private static let centre = CGPoint(x: 320, y: 96)

    func draw() {
        switch look.channel {
        case .movement: flight([Self.ice, Self.blue, Self.violet], weight: 1)
        case .drag: flight([Self.blue, Self.ice, Self.violet], weight: 1.5, carries: true)
        case .scroll: scroll()
        case .recording: fire()
        case .puff: burst()
        case .hud:
            menu()
            flight([Self.leaf, Self.forest, Self.lime], weight: 1)
        }
    }

    // MARK: Pointer in flight

    /// A figure of eight, cut into equal steps so the pointer keeps an even pace.
    private struct Lap {
        let points: [CGPoint], length: CGFloat

        init(steps: Int) {
            let fine: [CGPoint] = (0...1440).map { i in
                let turn = 2 * CGFloat.pi * CGFloat(i) / 1440
                return CGPoint(x: 320 + 214 * sin(turn), y: 98 + 44 * sin(2 * turn))
            }
            var along: [CGFloat] = [0]
            for i in 1..<fine.count { along.append(along[i - 1] + hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y)) }
            let total = along[along.count - 1]
            var even: [CGPoint] = [], k = 0
            for i in 0..<steps {
                let want = total * CGFloat(i) / CGFloat(steps)
                while along[k + 1] < want { k += 1 }
                let part = (want - along[k]) / max(0.0001, along[k + 1] - along[k])
                even.append(CGPoint(x: fine[k].x + (fine[k + 1].x - fine[k].x) * part, y: fine[k].y + (fine[k + 1].y - fine[k].y) * part))
            }
            points = even
            length = total
        }
        /// `lap` counts laps, so 1.25 is the same place as 0.25.
        func at(_ lap: CGFloat, off: CGFloat = 0) -> CGPoint {
            let n = points.count, place = (lap - floor(lap)) * CGFloat(n)
            let i = Int(place) % n, part = place - floor(place)
            let a = points[i], b = points[(i + 1) % n]
            let dx = b.x - a.x, dy = b.y - a.y, long = max(0.0001, hypot(dx, dy))
            return CGPoint(x: a.x + dx * part - dy / long * off, y: a.y + dy * part + dx / long * off)
        }
    }
    private static let lap = Lap(steps: 160)
    private static let lapTime = 3.8

    /// A pointer drawing the trail behind it. The path is two laps long, so the
    /// light can slide along it and loop without a seam.
    private func flight(_ colours: [Int], weight: CGFloat, carries: Bool = false) {
        let lap = Self.lap, level = look.level
        let start: CGFloat = 0.17 // Where the still picture holds the pointer.
        let reach = min(0.45, 205 * look.length / lap.length)
        let bright: CGFloat = [0, 0.55, 0.8, 1][level], thick = weight * (0.9 + 0.2 * CGFloat(level))

        for strand in 0..<[0, 1, 3, 4][level] {
            // Whole waves per lap, winding opposite ways, so each strand meets its own end.
            let waves = CGFloat(strand % 2 == 0 ? 6 + strand : -(7 + strand))
            let swing: CGFloat = strand == 0 ? 1.5 : 3 + 2.3 * CGFloat(strand)
            let line = CGMutablePath()
            for step in 0...320 {
                let place = start - reach + CGFloat(step) / 160
                let turn = 2 * CGFloat.pi * waves * place + CGFloat(strand) * 1.9
                let p = lap.at(place, off: swing * sin(turn))
                if step == 0 { line.move(to: p) } else { line.addLine(to: p) }
            }
            // The oldest light is thin and faint. Shorter, stronger strokes build up to the pointer.
            let colour = colours[strand % colours.count]
            if strand == 0 {
                stroke(line, colour, width: 9 * thick, alpha: 0.13 * bright, share: 0.8, reach: reach)
                stroke(line, colour, width: 1.6 * thick, alpha: 0.55 * bright, share: 0.66, reach: reach)
            }
            stroke(line, colour, width: thick, alpha: 0.32 * bright, share: 1, reach: reach)
            stroke(line, colour, width: 2 * thick, alpha: 0.9 * bright, share: 0.34, reach: reach)
            if strand == 0 { stroke(line, 0xFFFFFF, width: 0.9 * thick, alpha: 0.85 * bright, share: 0.24, reach: reach) }
        }

        // Sparks light as the pointer passes and drift off the line as they fade.
        let life = min(0.4, 0.1 + 0.13 * look.length)
        for i in 0..<[0, 5, 11, 20][level] {
            let place = noise(i * 3 + 5), side: CGFloat = i % 2 == 0 ? 1 : -1
            let home = lap.at(place, off: side * 4), away = lap.at(place, off: side * (10 + 20 * noise(i * 3 + 6)))
            let gone = start - place, age = gone - floor(gone), part = min(1, age / life)
            let spark = dot(1.1 + 1.3 * noise(i * 3 + 7), colours[i % colours.count])
            spark.position = CGPoint(x: home.x + (away.x - home.x) * part, y: home.y + (away.y - home.y) * part)
            spark.opacity = Float(1 - part)
            stage.addSublayer(spark)
            loop(spark, "opacity", [1, 0, 0], at: [0, Double(life), 1], over: Self.lapTime, phase: Double(age))
            loop(spark, "position", [home, away, away], at: [0, Double(life), 1], over: Self.lapTime, phase: Double(age))
        }

        let rider = CALayer()
        rider.position = lap.at(start)
        if carries { rider.addSublayer(tile(CGRect(x: 7, y: -33, width: 36, height: 25), colours[0], lit: level > 0)) }
        rider.addSublayer(arrow())
        stage.addSublayer(rider)
        let stops: [CGPoint] = (0...160).map { lap.at(start + CGFloat($0) / 160) }
        loop(rider, "position", stops, over: Self.lapTime)
    }

    private func stroke(_ line: CGPath, _ colour: Int, width: CGFloat, alpha: CGFloat, share: CGFloat, reach: CGFloat) {
        let light = shape(line)
        light.fillColor = nil
        light.strokeColor = ink(colour, alpha)
        light.lineWidth = width
        light.lineCap = .round
        light.lineJoin = .round
        let tail = reach * (1 - share) / 2, head = reach / 2
        light.strokeStart = tail
        light.strokeEnd = head
        stage.addSublayer(light)
        loop(light, "strokeStart", [tail, tail + 0.5], over: Self.lapTime)
        loop(light, "strokeEnd", [head, head + 0.5], over: Self.lapTime)
    }

    /// The open HUD, faint behind the green trail.
    private func menu() {
        for i in 0..<5 {
            let x: CGFloat = Self.centre.x + CGFloat(i - 2) * 92 - 27
            stage.addSublayer(tile(CGRect(x: x, y: 71, width: 54, height: 54), Self.leaf, lit: i == 2 && look.level > 0))
        }
    }

    // MARK: Scrolling, recording and switching

    /// Drops of light run with the page, either side of a pointer that stays put.
    private func scroll() {
        let level = look.level, tall = (13 + 6 * CGFloat(level)) * (0.5 + 0.5 * look.length)
        for i in 0..<(2 * [0, 3, 5, 8][level]) {
            let side: CGFloat = i % 2 == 0 ? 1 : -1, lane = CGFloat(i / 2)
            let x = Self.centre.x + side * (24 + 12 * lane + 7 * noise(i + 3)), fan = side * (6 + 10 * noise(i + 9))
            let from = CGPoint(x: x, y: 158), to = CGPoint(x: x + fan, y: 34)
            let phase = noise(i + 21), part = 0.18 + 0.5 * phase
            let period = 0.95 + 0.6 * Double(noise(i + 33))
            if look.scrollSprites {
                // Show the same drops, fireballs and flowers as the live trail.
                // Settings only plays the pictures, with no input or scroll events.
                let modes: [WandTrailElement] = [.electricity, .fire, .nature]
                let faces = WandScrollSprites.frames(modes[(i / 2) % modes.count])
                let drop = CALayer()
                drop.contents = faces.first
                let diameter = 7 + CGFloat(level)
                drop.bounds = CGRect(x:0, y:0, width:diameter*3, height:diameter)
                drop.setAffineTransform(CGAffineTransform(rotationAngle:atan2(to.y-from.y, to.x-from.x)))
                drop.position = CGPoint(x:from.x + (to.x-from.x)*part, y:from.y + (to.y-from.y)*part)
                stage.addSublayer(drop)
                loop(drop, "position", [from,to], over:period, phase:Double(part))
                loop(drop, "opacity", [0,1,1,0], at:[0,0.18,0.7,1], over:period, phase:Double(part))
                if live {
                    let ripple = CAKeyframeAnimation(keyPath:"contents")
                    ripple.values = faces
                    ripple.calculationMode = .discrete
                    ripple.duration = 0.32
                    ripple.beginTime = epoch + Double(phase)
                    ripple.repeatCount = .infinity
                    drop.add(ripple,forKey:"scroll")
                }
                continue
            }
            let drop = CAGradientLayer()
            drop.bounds = CGRect(x: 0, y: 0, width: 2.2 + 0.5 * CGFloat(level), height: tall)
            drop.cornerRadius = drop.bounds.width / 2
            drop.startPoint = CGPoint(x: 0.5, y: 1)
            drop.endPoint = CGPoint(x: 0.5, y: 0)
            let colour = i % 3 == 0 ? Self.blue : Self.ice
            drop.colors = [ink(colour, 0), ink(colour, 0.95)]
            drop.position = CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part)
            stage.addSublayer(drop)
            loop(drop, "position", [from, to], over: period, phase: Double(part))
            loop(drop, "opacity", [0, 1, 1, 0], at: [0, 0.18, 0.7, 1], over: period, phase: Double(part))
        }
        if level > 0 {
            // A soft wave leaves the pointer ahead of the drops.
            let arc = CGMutablePath()
            arc.addArc(center: CGPoint(x: 0, y: 26), radius: 30, startAngle: .pi * 1.22, endAngle: .pi * 1.78, clockwise: false)
            let wave = shape(arc)
            wave.fillColor = nil
            wave.strokeColor = ink(Self.ice, 0.3 + 0.2 * CGFloat(level))
            wave.lineWidth = 2
            wave.lineCap = .round
            wave.position = CGPoint(x: Self.centre.x, y: 62)
            stage.addSublayer(wave)
            loop(wave, "position", [CGPoint(x: Self.centre.x, y: 74), CGPoint(x: Self.centre.x, y: 40)], over: 1.1, phase: 0.35)
            loop(wave, "opacity", [0, 1, 0], over: 1.1, phase: 0.35)
        }
        place(arrow(), at: CGPoint(x: Self.centre.x - 5, y: Self.centre.y + 8))
    }

    /// Flames stand on the pointer while a recording runs, with embers above them.
    private func fire() {
        let level = look.level, root = CGPoint(x: Self.centre.x, y: 60), tall: CGFloat = [0, 38, 62, 88][level]
        if level > 0 {
            let heat = CAGradientLayer()
            heat.type = .radial
            heat.colors = [ink(Self.lava, 0.5), ink(Self.lava, 0.16), ink(Self.lava, 0)]
            heat.startPoint = CGPoint(x: 0.5, y: 0.5)
            heat.endPoint = CGPoint(x: 1, y: 1)
            heat.bounds = CGRect(x: 0, y: 0, width: 120 + 50 * level, height: 90 + 24 * level)
            place(heat, at: CGPoint(x: root.x, y: root.y + tall * 0.3))
            loop(heat, "opacity", [1, 0.72, 0.95, 0.78, 1], over: 1.3)
        }
        for i in 0..<(level == 0 ? 0 : 2 * level + 1) {
            let aside = CGFloat(i - level), fall = 1 - 0.68 * abs(aside) / (CGFloat(level) + 0.6)
            let height = tall * fall * (0.84 + 0.16 * noise(i + 5)), at = CGPoint(x: root.x + aside * 11, y: root.y)
            let period = 0.75 + 0.5 * Double(noise(i + 11)), phase = Double(noise(i + 17))
            flame(at, CGSize(width: 17 + 3 * CGFloat(level), height: height), [Self.orange, Self.lava, Self.lava], period, phase)
            flame(at, CGSize(width: 9 + 2 * CGFloat(level), height: height * 0.56), [Self.gold, Self.orange, Self.orange], period * 0.8, phase)
        }
        for i in 0..<[0, 6, 12, 20][level] {
            let aside = (noise(i + 31) - 0.5) * 2, climb = (40 + 52 * noise(i + 41)) * (0.65 + 0.35 * min(1.6, look.length))
            let from = CGPoint(x: root.x + aside * 22, y: root.y + 14)
            let to = CGPoint(x: root.x + aside * 58, y: min(164, root.y + 14 + climb))
            let part = noise(i + 51), ember = dot(1 + 1.2 * noise(i + 61), i % 3 == 0 ? Self.gold : Self.orange)
            ember.opacity = Float(1 - part)
            place(ember, at: CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part))
            let period = 1.1 + 0.9 * Double(noise(i + 71))
            loop(ember, "position", [from, to], over: period, phase: Double(part))
            loop(ember, "opacity", [0, 1, 0], at: [0, 0.15, 1], over: period, phase: Double(part))
        }
        place(arrow(), at: CGPoint(x: root.x - 5, y: root.y + 5))
    }

    private func flame(_ root: CGPoint, _ size: CGSize, _ colours: [Int], _ period: Double, _ phase: Double) {
        let w = size.width, h = size.height, outline = CGMutablePath()
        outline.move(to: CGPoint(x: w / 2, y: h))
        outline.addQuadCurve(to: CGPoint(x: w * 0.88, y: h * 0.17), control: CGPoint(x: w * 1.02, y: h * 0.44))
        outline.addQuadCurve(to: CGPoint(x: w * 0.12, y: h * 0.17), control: CGPoint(x: w * 0.5, y: -h * 0.12))
        outline.addQuadCurve(to: CGPoint(x: w / 2, y: h), control: CGPoint(x: -w * 0.02, y: h * 0.44))
        let body = CAGradientLayer()
        body.bounds = CGRect(origin: .zero, size: size)
        body.anchorPoint = CGPoint(x: 0.5, y: 0) // It grows from its root.
        body.startPoint = CGPoint(x: 0.5, y: 0)
        body.endPoint = CGPoint(x: 0.5, y: 1)
        body.colors = [ink(colours[0], 0.85), ink(colours[1], 0.6), ink(colours[2], 0.05)]
        let cut = shape(outline)
        cut.fillColor = ink(0xFFFFFF)
        body.mask = cut
        place(body, at: root)
        loop(body, "transform.scale.y", [1, 0.74, 1.1, 0.86, 1], over: period, phase: phase)
        loop(body, "transform.scale.x", [1, 1.1, 0.92, 1.05, 1], over: period, phase: phase)
        loop(body, "transform.rotation.z", [0, 0.07, -0.05, 0.03, 0], over: period * 2, phase: phase)
    }

    /// The app you land on pops, and light flies off it.
    private func burst() {
        let level = look.level, period = 2.3, end = min(0.62, 0.24 + 0.17 * Double(look.length))
        let reach: CGFloat = [0, 40, 54, 68][level]
        if level > 0 {
            let ring = shape(CGPath(ellipseIn: CGRect(x: -reach, y: -reach, width: 2 * reach, height: 2 * reach), transform: nil))
            ring.fillColor = nil
            ring.strokeColor = ink(Self.purple, 0.9)
            ring.lineWidth = 1.6
            ring.opacity = 0.35
            ring.transform = CATransform3DMakeScale(0.8, 0.8, 1)
            place(ring, at: Self.centre)
            loop(ring, "transform.scale", [0.4, 1, 1], at: [0, end * 0.7, 1], over: period, eases: true)
            loop(ring, "opacity", [0.9, 0, 0], at: [0, end * 0.7, 1], over: period)
        }
        for ringOf in 0..<(level == 0 ? 0 : 3) {
            let copies = CAReplicatorLayer(), count = [0, 7, 10, 15][level]
            copies.bounds = CGRect(x: 0, y: 0, width: 200, height: 200)
            copies.instanceCount = count
            copies.instanceTransform = CATransform3DMakeRotation(2 * .pi / CGFloat(count), 0, 0, 1)
            copies.setAffineTransform(CGAffineTransform(rotationAngle: CGFloat(ringOf) * 0.7))
            let near: CGFloat = 124, far = 100 + reach * (0.72 + 0.24 * CGFloat(ringOf))
            let powder = dot(2.1 - 0.4 * CGFloat(ringOf), ringOf == 1 ? Self.gold : Self.purple)
            powder.position = CGPoint(x: near + (far - near) * 0.7, y: 100)
            powder.opacity = 0.8
            copies.addSublayer(powder)
            place(copies, at: Self.centre)
            loop(powder, "position", [CGPoint(x: near, y: 100), CGPoint(x: far, y: 100), CGPoint(x: far, y: 100)],
                 at: [0, end, 1], over: period, eases: true)
            loop(powder, "opacity", [1, 0, 0], at: [0, end, 1], over: period)
        }
        let app = CALayer()
        app.addSublayer(tile(CGRect(x: -24, y: -24, width: 48, height: 48), Self.purple, lit: level > 0))
        place(app, at: Self.centre)
        if level > 0 { loop(app, "transform.scale", [0.86, 1.07, 1, 1], at: [0, 0.07, 0.16, 1], over: period) }
        place(arrow(), at: CGPoint(x: Self.centre.x + 6, y: Self.centre.y - 4))
    }

    // MARK: Pieces

    private func loop(_ layer: CALayer, _ key: String, _ values: [Any], at times: [Double]? = nil,
                      over period: Double, phase: Double = 0, eases: Bool = false) {
        guard live else { return }
        let motion = CAKeyframeAnimation(keyPath: key)
        motion.values = values
        motion.keyTimes = times?.map { NSNumber(value: $0) }
        if eases { motion.timingFunctions = (1..<values.count).map { _ in CAMediaTimingFunction(name: .easeOut) } }
        motion.duration = period
        motion.repeatCount = .infinity
        motion.beginTime = epoch - phase * period
        layer.add(motion, forKey: key)
    }
    private func place(_ layer: CALayer, at point: CGPoint) {
        layer.position = point
        stage.addSublayer(layer)
    }
    /// Zero-sized, so its path is measured from the layer's own position.
    private func shape(_ path: CGPath) -> CAShapeLayer {
        let layer = CAShapeLayer()
        layer.path = path
        layer.contentsScale = scale
        return layer
    }
    private func dot(_ radius: CGFloat, _ colour: Int) -> CALayer {
        let layer = CALayer()
        layer.bounds = CGRect(x: 0, y: 0, width: 2 * radius, height: 2 * radius)
        layer.cornerRadius = radius
        layer.backgroundColor = ink(colour)
        return layer
    }
    private func tile(_ box: CGRect, _ colour: Int, lit: Bool) -> CAShapeLayer {
        let corner = min(box.width, box.height) * 0.28
        let layer = shape(CGPath(roundedRect: box, cornerWidth: corner, cornerHeight: corner, transform: nil))
        layer.fillColor = ink(lit ? colour : 0xFFFFFF, lit ? 0.18 : 0.04)
        layer.strokeColor = ink(lit ? colour : 0xFFFFFF, lit ? 0.85 : 0.18)
        layer.lineWidth = 1.2
        return layer
    }
    private func arrow() -> CAShapeLayer {
        let outline = CGMutablePath()
        outline.addLines(between: [CGPoint(x: 0, y: 0), CGPoint(x: 0, y: -15), CGPoint(x: 3.5, y: -11.8), CGPoint(x: 5.9, y: -17),
                                   CGPoint(x: 8.1, y: -16), CGPoint(x: 5.9, y: -10.9), CGPoint(x: 10.6, y: -10.9)])
        outline.closeSubpath()
        let layer = shape(outline)
        layer.fillColor = ink(0x05080D)
        layer.strokeColor = ink(0xFFFFFF)
        layer.lineWidth = 1.2
        layer.lineJoin = .round
        return layer
    }
    private func ink(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: alpha)
    }
    /// The same scatter every time, so nothing reshuffles while a slider moves.
    private func noise(_ n: Int) -> CGFloat {
        let v = sin(Double(n) * 12.9898) * 43758.5453
        return CGFloat(v - floor(v))
    }
}

/// Six small pictures of what each effect does, from Off to Strong. They use the
/// renderer's own light (WandLightStreams.Ink) and its habit of parting around the
/// pointer tip, but not its code: this is a guide, and the real trail is already
/// under the pointer. `progress` 1 is the resting picture. — Claude Opus 5.6
private enum WandTrailStage {
    private static let ice = Color(trail: 0x00CCFF), blue = Color(trail: 0x3162FF), violet = Color(trail: 0xB071FF)
    private static let gold = Color(trail: 0xFFB95E), cream = Color(trail: 0xFFE3B8), leaf = Color(trail: 0x28E889)
    private static let orange = Color(trail: 0xFF7A24), lava = Color(trail: 0xF02A10)

    private struct Sweep {
        let a: CGPoint, b: CGPoint, bend: CGFloat
        func at(_ t: CGFloat, off: CGFloat = 0) -> CGPoint {
            let dx = b.x - a.x, dy = b.y - a.y
            let long = max(1, hypot(dx, dy))
            let lift = bend * sin(CGFloat.pi * t) + off
            return CGPoint(x: a.x + dx * t - dy / long * lift, y: a.y + dy * t + dx / long * lift)
        }
    }

    static func draw(_ context: GraphicsContext, _ channel: WandTrailChannel, level: Int, progress: Double, in cell: CGRect) {
        var light = context
        light.blendMode = .plusLighter
        let left = 1 - progress
        let u = CGFloat(1 - left * left * left), power = CGFloat(level), lit = level > 0
        let mid = CGPoint(x: cell.midX, y: cell.midY)
        switch channel {
        case .movement:
            let sweep = Sweep(a: CGPoint(x: cell.minX + cell.width * 0.08, y: mid.y + 26),
                              b: CGPoint(x: mid.x + cell.width * 0.24, y: mid.y - 18), bend: 15)
            ribbon(light, sweep, level: level, u: u, colours: [ice, blue, violet], weight: 0.9)
            sparks(light, sweep, count: [0, 0, 5, 11][level], u: u, colours: [ice, violet, gold], seed: 3)
            arrow(context, at: sweep.at(u), lit: lit)
        case .drag:
            // A dragged item, a hot spot where it was pressed and a tighter, heavier stream.
            let sweep = Sweep(a: CGPoint(x: cell.minX + cell.width * 0.14, y: mid.y + 20),
                              b: CGPoint(x: mid.x + cell.width * 0.14, y: mid.y - 18), bend: -9)
            let head = sweep.at(u)
            if lit { bloom(light, at: sweep.a, radius: 12 + 5 * power, colour: blue, alpha: 0.65 * Double(u)) }
            ribbon(light, sweep, level: level, u: u, colours: [blue, violet, ice], weight: 1.35)
            sparks(light, sweep, count: [0, 4, 10, 18][level], u: u, colours: [blue, gold, ice], seed: 101)
            tile(context, CGRect(x: head.x + 3, y: head.y + 6, width: 26, height: 18), blue, lit: lit)
            arrow(context, at: head, lit: lit)
        case .scroll:
            let count = [0, 2, 4, 7][level]
            for side in [CGFloat(-1), CGFloat(1)] {
                for i in 0..<count {
                    let n = i * 3 + (side > 0 ? 41 : 0)
                    let x = mid.x + side * (14 + 13 * noise(n))
                    let row: CGFloat = CGFloat(i) + 0.4 + 0.6 * noise(n + 1)
                    let y: CGFloat = cell.minY + 14 + (cell.height - 34) * (row / CGFloat(count)) * u
                    let uneven: CGFloat = 0.6 + 0.6 * noise(n + 2)
                    let long: CGFloat = (9 + 8 * power) * uneven * u
                    dart(light, from: CGPoint(x: x, y: max(cell.minY + 2, y - long)), to: CGPoint(x: x, y: y),
                         width: 1.2 + 0.4 * power, colour: side < 0 ? ice : blue)
                }
            }
            arrow(context, at: CGPoint(x: mid.x - 4, y: mid.y - 7), lit: lit)
        case .recording:
            fire(light, base: CGPoint(x: mid.x, y: cell.maxY - 26), level: level, u: u)
            arrow(context, at: CGPoint(x: mid.x - 4, y: cell.maxY - 32), lit: lit)
        case .puff:
            let reaches: [CGFloat] = [0, 17, 27, 38]
            let reach = reaches[level] * u
            if lit {
                bloom(light, at: mid, radius: 8 + reach * 0.8, colour: cream, alpha: 0.4)
                light.stroke(Path(ellipseIn: square(mid, 6 + reach)), with: .color(ice.opacity(0.3)), lineWidth: 1.2)
            }
            for i in 0..<[0, 11, 20, 32][level] {
                let angle: CGFloat = CGFloat(i) * 2.39996
                let far: CGFloat = 9 + reach * (0.35 + 0.75 * noise(i + 7))
                let x: CGFloat = mid.x + far * cos(angle), y: CGFloat = mid.y + far * sin(angle)
                dot(light, at: CGPoint(x: x, y: y),
                    radius: 0.9 + 1.4 * noise(i + 29), colour: i % 3 == 0 ? ice : cream,
                    alpha: Double(1 - 0.55 * noise(i + 7)))
            }
            tile(context, square(mid, 10), cream, lit: lit)
        case .hud:
            // Powder shaken off the item just reached, still carrying the way you came.
            let old = CGRect(x: mid.x - 40, y: mid.y - 8.5, width: 17, height: 17)
            let new = CGRect(x: mid.x - 11, y: mid.y - 12, width: 24, height: 24)
            let count = [0, 14, 30, 52][level]
            for i in 0..<count {
                let angle = noise(i + 11) * 2 * CGFloat.pi
                let far: CGFloat = 13 + (3 + 4 * power) * noise(i + 23) * u
                let carry: CGFloat = 4 * power * noise(i + 37) * u
                let fall: CGFloat = 5 * noise(i + 43) * u
                let x: CGFloat = new.midX + far * cos(angle) + carry
                let y: CGFloat = new.midY + far * sin(angle) + fall
                dot(light, at: CGPoint(x: x, y: y), radius: 0.5 + 0.7 * noise(i + 47), colour: i % 4 == 0 ? .white : leaf,
                    alpha: Double((1 - 0.6 * noise(i + 23)) * u))
            }
            for i in 0..<(count / 3) {
                let x = old.maxX + (new.minX - old.maxX) * noise(i + 61)
                dot(light, at: CGPoint(x: x, y: mid.y + (noise(i + 67) - 0.5) * 11), radius: 0.7, colour: leaf, alpha: 0.6 * Double(u))
            }
            tile(context, old, leaf, lit: false)
            tile(context, new, leaf, lit: lit)
        }
    }

    /// Counter-winding strands around a hot core, as in the real stream.
    private static func ribbon(_ c: GraphicsContext, _ sweep: Sweep, level: Int, u: CGFloat, colours: [Color], weight: CGFloat) {
        guard level > 0, u > 0.03 else { return }
        let head = sweep.at(u), brightness: [Double] = [0, 0.5, 0.8, 1]
        for j in 0..<(level * 2) {
            let f = CGFloat(j), way: CGFloat = j < 4 ? 1 : -1
            let reach: CGFloat = j == 0 ? 1.6 : 3 + 2.5 * f
            var line = Path()
            for i in 0...40 {
                let t = u * CGFloat(i) / 40
                let fan = min(1, (u - t) * 3)
                let angle = way * t * (8 + 0.9 * f) + f * 2.4
                let p = sweep.at(t, off: fan * reach * sin(angle))
                if i == 0 { line.move(to: p) } else { line.addLine(to: p) }
            }
            let width = weight * (j == 0 ? 1.5 : 1) * (0.8 + 0.2 * CGFloat(level))
            let colour = colours[j % colours.count], bright = brightness[level]
            let passes: [(size: CGFloat, colour: Color, alpha: Double)] = [
                (6, colour, 0.10), (2.6, colour, 0.26), (1, colour, 0.9), (0.45, Color.white, j % 2 == 0 ? 0.9 : 0)]
            for pass in passes {
                // It fades before the tip, so the thing you're pointing at stays clear.
                let full = pass.colour.opacity(pass.alpha * bright), none = pass.colour.opacity(0)
                let glow = Gradient(stops: [Gradient.Stop(color: none, location: 0), Gradient.Stop(color: full, location: 0.6),
                                            Gradient.Stop(color: full, location: 0.84), Gradient.Stop(color: none, location: 1)])
                c.stroke(line, with: .linearGradient(glow, startPoint: sweep.a, endPoint: head),
                         style: StrokeStyle(lineWidth: width * pass.size, lineCap: .round, lineJoin: .round))
            }
        }
    }

    private static func sparks(_ c: GraphicsContext, _ sweep: Sweep, count: Int, u: CGFloat, colours: [Color], seed: Int) {
        for i in 0..<count {
            let t = 0.12 + 0.76 * noise(seed + i)
            guard t < u else { continue }
            let side: CGFloat = i % 2 == 0 ? 1 : -1
            let flown: CGFloat = min(1, (u - t) * 2.4)
            let out: CGFloat = side * (8 + 17 * noise(seed + i + 40)) * flown
            dart(c, from: sweep.at(t - 0.05, off: out * 0.68), to: sweep.at(t, off: out),
                 width: 0.8 + 0.7 * noise(seed + i + 80), colour: colours[i % colours.count])
        }
    }

    private static func fire(_ c: GraphicsContext, base: CGPoint, level: Int, u: CGFloat) {
        guard level > 0 else { return }
        let power = CGFloat(level), heights: [CGFloat] = [0, 20, 36, 54]
        let tall = heights[level], tongues = 2 * level + 1, half = CGFloat(level)
        bloom(c, at: CGPoint(x: base.x, y: base.y - 10), radius: 20 + 9 * power, colour: lava, alpha: 0.55 * Double(u))
        for i in 0..<tongues {
            let k = CGFloat(i) - half
            let taper: CGFloat = 1 - 0.72 * abs(k) / (half + 0.6)
            let uneven: CGFloat = 0.7 + 0.3 * noise(i + 5)
            let height = tall * taper * uneven * u
            let root = CGPoint(x: base.x + k * 5.5, y: base.y), lean = (noise(i + 17) - 0.5) * 9
            flame(c, root, width: 9 + 2 * power, height: height, lean: lean, hot: orange, cool: lava)
            flame(c, root, width: 4 + power, height: height * 0.5, lean: lean * 0.4, hot: gold, cool: orange)
        }
        for i in 0..<[0, 5, 12, 22][level] {
            let rise = noise(i + 31) * u
            let drift: CGFloat = (noise(i + 53) - 0.5) * (18 + 34 * rise)
            let climb: CGFloat = 10 + rise * (tall + 20)
            dot(c, at: CGPoint(x: base.x + drift, y: base.y - climb), radius: 0.7 + noise(i + 71),
                colour: i % 3 == 0 ? gold : orange, alpha: Double(1 - 0.7 * rise))
        }
    }

    private static func flame(_ c: GraphicsContext, _ root: CGPoint, width: CGFloat, height: CGFloat, lean: CGFloat, hot: Color, cool: Color) {
        guard height > 1 else { return }
        let tip = CGPoint(x: root.x + lean, y: root.y - height), half = width / 2
        let start = CGPoint(x: root.x - half, y: root.y), end = CGPoint(x: root.x + half, y: root.y)
        var shape = Path()
        shape.move(to: start)
        shape.addQuadCurve(to: tip, control: CGPoint(x: root.x - half * 1.1, y: root.y - height * 0.55))
        shape.addQuadCurve(to: end, control: CGPoint(x: root.x + half * 1.1, y: root.y - height * 0.45))
        shape.addQuadCurve(to: start, control: CGPoint(x: root.x, y: root.y + width * 0.4))
        let heat = Gradient(colors: [hot.opacity(0.45), cool.opacity(0.4), cool.opacity(0)])
        c.fill(shape, with: .linearGradient(heat, startPoint: root, endPoint: tip))
    }

    private static func dart(_ c: GraphicsContext, from a: CGPoint, to b: CGPoint, width: CGFloat, colour: Color) {
        var line = Path()
        line.move(to: a); line.addLine(to: b)
        let passes: [(size: CGFloat, colour: Color, alpha: Double)] = [(3.2, colour, 0.18), (1, colour, 0.95), (0.4, Color.white, 0.8)]
        for pass in passes {
            let glow = Gradient(colors: [pass.colour.opacity(0), pass.colour.opacity(pass.alpha)])
            c.stroke(line, with: .linearGradient(glow, startPoint: a, endPoint: b),
                     style: StrokeStyle(lineWidth: width * pass.size, lineCap: .round))
        }
    }

    private static func bloom(_ c: GraphicsContext, at p: CGPoint, radius: CGFloat, colour: Color, alpha: Double) {
        let glow = Gradient(colors: [colour.opacity(alpha), colour.opacity(alpha * 0.35), colour.opacity(0)])
        c.fill(Path(ellipseIn: square(p, radius)), with: .radialGradient(glow, center: p, startRadius: 0, endRadius: radius))
    }

    private static func dot(_ c: GraphicsContext, at p: CGPoint, radius: CGFloat, colour: Color, alpha: Double) {
        c.fill(Path(ellipseIn: square(p, radius * 2.6)), with: .color(colour.opacity(alpha * 0.18)))
        c.fill(Path(ellipseIn: square(p, radius)), with: .color(colour.opacity(alpha)))
    }

    private static func tile(_ c: GraphicsContext, _ box: CGRect, _ colour: Color, lit: Bool) {
        let shape = Path(roundedRect: box, cornerRadius: min(box.width, box.height) * 0.28)
        c.fill(shape, with: .color(colour.opacity(lit ? 0.16 : 0.05)))
        c.stroke(shape, with: .color(lit ? colour.opacity(0.85) : Color.white.opacity(0.22)), lineWidth: 1)
    }

    private static func arrow(_ c: GraphicsContext, at tip: CGPoint, lit: Bool) {
        var shape = Path()
        shape.addLines([CGPoint(x: 0, y: 0), CGPoint(x: 0, y: 12), CGPoint(x: 2.8, y: 9.4), CGPoint(x: 4.7, y: 13.6),
                        CGPoint(x: 6.5, y: 12.8), CGPoint(x: 4.7, y: 8.7), CGPoint(x: 8.5, y: 8.7)])
        shape.closeSubpath()
        let placed = shape.offsetBy(dx: tip.x, dy: tip.y), alpha: Double = lit ? 1 : 0.4
        c.fill(placed, with: .color(Color.black.opacity(alpha)))
        c.stroke(placed, with: .color(Color.white.opacity(alpha)), lineWidth: 1)
    }

    private static func square(_ p: CGPoint, _ half: CGFloat) -> CGRect {
        CGRect(x: p.x - half, y: p.y - half, width: half * 2, height: half * 2)
    }
    /// The same scatter every time, so the resting picture never reshuffles.
    private static func noise(_ n: Int) -> CGFloat {
        let v = sin(Double(n) * 12.9898) * 43758.5453
        return CGFloat(v - floor(v))
    }
}

private extension Color {
    init(trail hex: Int) {
        self.init(red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255)
    }
}
