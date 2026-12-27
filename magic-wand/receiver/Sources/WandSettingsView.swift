import AppKit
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

    @Published var choiceFailed=false
    func chooseWand(_ command:String) {
        choiceFailed = !controller.chooseWand(command)
        reload()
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

    private func commitSensitivity() {
        let percent = Int(sensitivityDraft.rounded())
        guard state.unavailableReason(.pointerSensitivity) == nil,
              percent != state.number(.pointerSensitivity) else { return }
        set(.pointerSensitivity, .number(percent))
    }
}

/// Ethan's dark observatory settings use native controls. Each control shows
/// what it does in a short visible line, and why it's unavailable when it is,
/// so no tooltips are needed. Labels drop the words their section already
/// supplies (Ethan's nested-label rule). — Claude Opus 5.5
struct WandSettingsView: View {
    @ObservedObject var model: WandSettingsModel

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                WandSettingsConnectionRow(facts: model.state.facts)
                let picker=model.state.facts.picker
                if !picker.options.isEmpty {
                    VStack(alignment:.leading, spacing:6) {
                        HStack {
                            Menu("Use Wand") {
                                ForEach(picker.options,id: \.token) { item in
                                    Button(item.label) { model.chooseWand("use."+item.token) }
                                        .disabled(picker.blocked || !item.available || item.selected)
                                }
                            }.disabled(picker.locked)
                            Menu("Default when plugged in") {
                                ForEach(picker.options,id: \.token) { item in
                                    Button((item.preferred ? "✓ " : "") + item.name) {
                                        model.chooseWand((item.preferred ? "clear." : "prefer.")+item.token)
                                    }.disabled(!item.known).help(item.preferred ? "Click again to clear the default." : "Prefer this Wand next time several are plugged in.")
                                }
                            }.disabled(picker.locked)
                        }
                        if let preferred=picker.options.first(where:{$0.preferred}) {
                            Text("Default with several plugged in · "+preferred.name)
                        }
                        if !picker.note.isEmpty {Text(picker.note).foregroundStyle(.secondary)}
                        if model.choiceFailed {Text("Couldn’t change Wands. Check the connection and try again.").foregroundStyle(.orange)}
                    }.font(.callout)
                }
                if model.state.facts.isSense {
                    HStack(spacing: 12) {
                        let reason = model.state.facts.recalibrationUnavailable
                        Text(reason ?? "Leave the wand on a desk and keep the touchpad clear.")
                            .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        Button("Recalibrate", action: model.recalibrate).disabled(reason != nil)
                    }
                    .padding(.horizontal, 4)
                }
                panel("Pointer", icon: "cursorarrow.motionlines") {
                    sensitivity
                    toggle(.tapToClick, "Tap to click", model.state.facts.touchOnly == true ? WandTouchLightCopy.click : "Tap the mouse button to click. When off, stopping the pointer clicks automatically.")
                    toggle(.pointerFiltering, "Pointer filtering",
                           "Smooths small movements and slows the pointer for fine adjustments. Turn off for direct gyro control.")
                    if model.state.facts.touchOnly == true {
                        Label(model.state.facts.touchToMove ? WandTouchLightCopy.move : WandTouchLightCopy.off, systemImage: "hand.point.up.left")
                            .foregroundStyle(.secondary)
                        toggle(.activityPulses, "Match the light to your speed", "Blue brightens as you move and pulses as you scroll. Green responds to the HUD.")
                        toggle(.recordingLevel, "Light up as you speak", "Agent Flow shares only a volume reading. The red light and flames follow your voice when independent recording lights and Match the light to your speed are on.")
                        toggle(.touchLight, WandTouchLightCopy.label, WandTouchLightCopy.note)
                            .help(WandTouchLightCopy.note)
                    }
                }
                if model.state.facts.isSense {
                    panel("Magic Trail", icon: "sparkles") {
                        toggle(.pointerTrail, "Show trail",
                               "Move the Wand to leave a trail of light. While recording, lift your thumb for flames and touch the pad to aim. Your mouse or trackpad clears the trail.")
                        if model.state.flag(.pointerTrail) { WandTrailRack(model: model) }
                    }
                    panel("Wand menu", icon: "circle.grid.3x3") {
                        let key = WandSetting.hudAimSensitivity
                        let reason = model.state.unavailableReason(key)
                        let speed = model.state.number(key)
                        toggle(.heldShortcuts, "Hold a button, then click", "Hold the left button and click for Current app. Hold the right and click for a screenshot. An active recording keeps running.")
                        toggle(.customHUDAim, "Custom HUD sensitivity", "Turn off to go back to 100% without losing your setting.")
                        Stepper(value: Binding(get: { model.state.number(key) }, set: { model.set(key, .number($0)) }),
                                in: WandPointerSensitivity.percentRange, step: 5) {
                            LabeledContent("HUD sensitivity") { Text("\(speed)%").monospacedDigit() }
                        }
                        .disabled(reason != nil || !model.state.flag(.customHUDAim))
                        .accessibilityValue("\(speed) percent")
                        .help("Raise HUD sensitivity to reach a card with less wrist movement.")
                        WandSettingDetail(text: "Higher means less wrist movement to reach an item. Your pointer, volume and zoom stay the same.")
                        WandSettingNotes(reason: reason, error: model.errors[key])
                        toggle(.keepFollowUpsOpen, "Stay open after Select All", "Hold to open the HUD and let go on Select All. The curved line means you can choose another item straight away.")
                    }
                    panel("Screenshots", icon: "pencil.tip") {
                        let colour = WandSetting.screenshotLineColor
                        let reason = model.state.unavailableReason(colour)
                        Picker("Line colour", selection: Binding(get: { model.state.number(colour) },
                                                               set: { model.set(colour, .number($0)) })) {
                            ForEach(WandLineColour.allCases, id: \.rawValue) { choice in
                                Text(choice.name).tag(choice.rawValue)
                            }
                        }
                        .disabled(reason != nil || model.state.flag(.rainbowScreenshot))
                        WandSettingNotes(reason: reason, error: model.errors[colour])
                        toggle(.rainbowScreenshot, "Rainbow line",
                               "Change colour as you draw. Turn off to use your chosen colour. The light follows the tip unless a recording or warning takes priority.")
                    }
                    panel("Voice recording", icon: "mic") {
                        let key = WandSetting.recordingBrightness
                        let peak = model.state.number(key)
                        let reason = model.state.unavailableReason(key)
                        Stepper(value: Binding(get: { model.state.number(key) }, set: { model.set(key, .number($0)) }),
                                in: WandRecordingLight.range, step: 5) {
                            LabeledContent("Light brightness") { Text("\(peak)%").monospacedDigit() }
                        }
                        .disabled(reason != nil)
                        .accessibilityLabel("Recording light brightness")
                        .help("Set the brightest red the Wand can show while you record.")
                        .accessibilityValue("\(peak) percent")
                        WandSettingDetail(text: "Sets the brightest red while you record. The light stays dim in silence.")
                        WandSettingNotes(reason: reason, error: model.errors[key])
                    }
                }
                panel("Controls", icon: "switch.2") {
                    VStack(alignment: .leading, spacing: 6) {
                        Picker("Version", selection: model.controlVersion) {
                            Text("V1 · Pointer").tag(WandControlVersion.pointerV1.rawValue)
                            Text("V2 · Hold to scroll").tag(WandControlVersion.scrollV2.rawValue)
                            Text("V3 · Hold to continue scrolling").tag(WandControlVersion.sustainedV3.rawValue)
                        }
                        .pickerStyle(.radioGroup)
                        .help(model.state.facts.touchOnly == true ? WandTouchLightCopy.version : "Choose what happens when you hold the mouse button.")
                        WandSettingDetail(text: model.state.facts.touchOnly == true ? WandTouchLightCopy.version : "Choose what happens when you hold the mouse button.")
                        if model.state.facts.touchOnly == true, model.state.facts.controlVersion.usesHeldScroll,
                           model.state.facts.touchToMove, model.state.facts.heldScrolling {
                            Text("Scroll without moving the pointer").font(.headline)
                            WandSettingDetail(text:WandTouchLightCopy.scrollTip)
                        }
                        WandSettingNotes(reason: nil, error: model.errors[.controlVersion])
                    }
                    toggle(.flickScroll, "Flick to scroll", "In mouse mode, flick up then lower slowly to scroll up. No buttons needed.")
                    toggle(.orientationCompensation, "Rotation compensation",
                           "Keeps the pointer, HUD and scrolling upright as you roll the wand.")
                }
                panel("Review", icon: "arrow.triangle.2.circlepath") {
                    toggle(.reviewAxisGestures, "Nods and shakes",
                           "Nod for the next change or shake sideways for the previous one. Replaces circles and flicks.")
                }
                panel("Help", icon: "questionmark.circle") {
                    toggle(.wandGuide, "Wand Guide", "Show every wand control in a small panel at the top right.")
                }
            }
            .frame(maxWidth: 800)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .tint(Color(red: 0.43, green: 0.78, blue: 0.88))
        .background(LinearGradient(colors: [Color(red: 0.074, green: 0.125, blue: 0.177),
                                            Color(red: 0.035, green: 0.059, blue: 0.086)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing))
        .preferredColorScheme(.dark)
    }

    private func panel<Content: View>(_ title: LocalizedStringKey, icon: String,
                                     @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Label {
                Text(title)
            } icon: {
                Image(systemName: icon).foregroundStyle(Color(red: 0.93, green: 0.78, blue: 0.58))
            }
            .font(.system(size: 18, weight: .semibold))
            .accessibilityAddTraits(.isHeader)
            Divider()
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .font(.system(size: 14))
        .padding(20)
        .background(Color(red: 0.067, green: 0.106, blue: 0.145), in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(.white.opacity(0.12)))
    }

    private var sensitivity: some View {
        let reason = model.state.unavailableReason(.pointerSensitivity)
        let percent = Int(model.sensitivityDraft.rounded())
        return VStack(alignment: .leading, spacing: 6) {
            LabeledContent("Sensitivity") { Text("\(percent)%").monospacedDigit() }
            Slider(value: $model.sensitivityDraft,
                   in: Double(WandPointerSensitivity.percentRange.lowerBound)...Double(WandPointerSensitivity.percentRange.upperBound),
                   step: 5, onEditingChanged: model.sensitivityEditingChanged)
                .labelsHidden()
                .accessibilityLabel("Pointer sensitivity")
                .accessibilityValue("\(percent) percent")
            WandSettingDetail(text: "Sets how far the pointer moves when you turn the wand. Standard is 100%.")
            WandSettingNotes(reason: reason, error: model.errors[.pointerSensitivity])
        }
        .disabled(reason != nil)
    }

    private func toggle(_ setting: WandSetting, _ title: String, _ detail: String) -> some View {
        let reason = model.state.unavailableReason(setting)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).fontWeight(.semibold)
                    WandSettingDetail(text: detail)
                }
                Spacer(minLength: 0)
                Toggle(title, isOn: model.flag(setting))
                    .toggleStyle(.switch)
                    .labelsHidden()
                    .accessibilityHint(Text(detail))
                    .help(detail)
                    .disabled(reason != nil)
            }
            WandSettingNotes(reason: reason, error: model.errors[setting])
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

    var body: some View {
        Text(text)
            .font(.system(size: 13))
            .lineSpacing(2)
            .foregroundStyle(Color(red: 0.76, green: 0.82, blue: 0.86))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Availability and save errors under a control. Errors stay visible until
/// that setting saves successfully; the control already shows the last
/// working value. — Claude Opus 5.5
struct WandSettingNotes: View {
    let reason: String?
    let error: String?

    var body: some View {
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
        case .hud: return "Wand menu"
        }
    }
    var tint: Color {
        switch self {
        case .movement: return Color(trail: 0x00CCFF)
        case .drag: return Color(trail: 0x5B84FF)
        case .scroll: return Color(trail: 0x35DDD0)
        case .recording: return Color(trail: 0xFF5A32)
        case .puff: return Color(trail: 0xFFD9A3)
        case .hud: return Color(trail: 0xB071FF)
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
/// VST3 plugins." The presets are the way in. Below them is one channel strip per
/// effect, and each half of the strip can borrow from another preset. The renderer
/// tunes all four levels, so there is no bad combination to land on.
///
/// The preview is still unless it is showing a change or was clicked. — Claude Opus 5.6
private struct WandTrailRack: View {
    private struct Edit { let base: WandTrailPreset, mix: WandTrailMix }

    @ObservedObject var model: WandSettingsModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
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

    var body: some View {
        let version = model.state.number(.pointerTrailVersion)
        let reason = model.state.unavailableReason(.trailMix)
        let locked = reason != nil || version == 1 || version == 2
        let now = reading
        VStack(alignment: .leading, spacing: 12) {
            if version == 1 || version == 2 { earlierVersion(version) }
            if reduceMotion {
                WandSettingNotes(reason: "Reduce Motion is on, so the trail is hidden. Your mix is ready for when you turn it off.", error: nil)
            }
            VStack(spacing: 12) {
                presets(now)
                Stepper(value: Binding(
                    get: { model.state.number(.trailLength) },
                    set: { model.set(.trailLength, .number($0)) }
                ), in: WandTrailMix.lengthRange, step: 10) {
                    HStack {
                        Text("Trail length")
                        Spacer()
                        Text("\(model.state.number(.trailLength))%").monospacedDigit()
                    }
                }
                .help("How long the light stays behind the pointer. Changing presets keeps this length.")
                .accessibilityLabel("Trail length")
                .accessibilityValue("\(model.state.number(.trailLength))%")
                rack(now)
            }
            .disabled(locked)
            .opacity(locked ? 0.55 : 1)
            WandSettingNotes(reason: reason, error: model.errors[.trailMix] ?? model.errors[.trailLength])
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
        play(WandTrailChannel.allCases.filter { next[keyPath: $0.path] != before[keyPath: $0.path] }, from: before)
    }
    private func undoChange() {
        guard let last = previous else { return }
        apply(last)
        if mix == last { previous = nil }
    }
    private func play(_ channels: [WandTrailChannel], from old: WandTrailMix) {
        guard !reduceMotion, !channels.isEmpty else { return }
        let next = WandTrailRun(channels: channels, from: old)
        run = next
        // Ending the run pauses the timeline, so an open window costs nothing.
        DispatchQueue.main.asyncAfter(deadline: .now() + next.duration) {
            if self.run?.id == next.id { self.run = nil }
        }
    }

    // MARK: Presets

    private func presets(_ now: WandTrailReading) -> some View {
        Grid(horizontalSpacing: 8, verticalSpacing: 8) {
            ForEach([0, 3], id: \.self) { first in
                GridRow {
                    ForEach(WandTrailPreset.all.dropFirst(first).prefix(3)) { preset in chip(preset, now) }
                }
            }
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
                        .lineLimit(2).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .background(Color.white.opacity(chosen ? 0.10 : 0.035), in: shape)
            .overlay(shape.strokeBorder(edge, style: StrokeStyle(lineWidth: chosen ? 1.5 : 1, dash: edited ? [4, 3] : [])))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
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
                Text(now.title).font(.system(size: 14, weight: .semibold)).lineLimit(1).layoutPriority(1)
                if let note = now.note {
                    Text(note).font(.system(size: 12)).foregroundStyle(Self.quiet).lineLimit(1)
                }
                Spacer(minLength: 8)
                if previous != nil { Button("Undo", action: undoChange).fixedSize() }
                Button("Reset to Standard") { apply(WandTrailMix()) }
                    .fixedSize()
                    .disabled(mix == WandTrailMix())
            }
            .controlSize(.small)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            stage
            VStack(spacing: 12) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(WandTrailChannel.allCases) { channel in strip(channel) }
                }
                HStack(spacing: 0) {
                    source("Motion", WandTrailChannel.motion, now.motion)
                    source("Moments", WandTrailChannel.moments, now.moments)
                }
            }
            .padding(.vertical, 12)
            .overlay {
                Rectangle().fill(Color.white.opacity(0.09)).frame(width: 1).padding(.vertical, 12)
                    .allowsHitTesting(false)
            }
        }
        .background(Color(red: 0.040, green: 0.066, blue: 0.094), in: shape)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color.white.opacity(0.10)))
    }

    private var stage: some View {
        let mix = self.mix, run = self.run
        return Button { play(WandTrailChannel.allCases, from: mix) } label: {
            TimelineView(.animation(minimumInterval: 1.0 / 60, paused: run == nil)) { time in
                Canvas { context, size in
                    let width = size.width / CGFloat(WandTrailChannel.allCases.count)
                    for channel in WandTrailChannel.allCases {
                        let cell = CGRect(x: width * CGFloat(channel.rawValue), y: 0, width: width, height: size.height)
                        let pose: (level: Int, progress: Double) = run?.pose(channel, mix, at: time.date)
                            ?? (level: mix[keyPath: channel.path], progress: 1)
                        WandTrailStage.draw(context, channel, level: pose.level, progress: pose.progress, in: cell)
                    }
                }
            }
            .frame(height: 118)
            .background(Color(red: 0.016, green: 0.029, blue: 0.046))
            .overlay(alignment: .topTrailing) {
                if !reduceMotion {
                    Image(systemName: "play.fill").font(.system(size: 9))
                        .foregroundStyle(Color.white.opacity(0.5)).padding(8)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .allowsHitTesting(!reduceMotion)
        .accessibilityLabel("Play preview")
        .accessibilityHidden(reduceMotion)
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
            Text(Self.levels[level])
                .font(.system(size: 12))
                .foregroundStyle(level == 0 ? Self.quiet.opacity(0.6) : Self.quiet)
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
        }
        .padding(12)
        .background(Color(red: 0.93, green: 0.78, blue: 0.58).opacity(0.10), in: RoundedRectangle(cornerRadius: 10))
    }
}

/// Six small pictures of what each effect does, from Off to Strong. They use the
/// renderer's own light (WandLightStreams.Ink) and its habit of parting around the
/// pointer tip, but not its code: this is a guide, and the real trail is already
/// under the pointer. `progress` 1 is the resting picture. — Claude Opus 5.6
private enum WandTrailStage {
    private static let ice = Color(trail: 0x00CCFF), blue = Color(trail: 0x3162FF), violet = Color(trail: 0xB071FF)
    private static let gold = Color(trail: 0xFFB95E), cream = Color(trail: 0xFFE3B8)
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
                dot(light, at: CGPoint(x: x, y: y), radius: 0.5 + 0.7 * noise(i + 47), colour: i % 4 == 0 ? .white : violet,
                    alpha: Double((1 - 0.6 * noise(i + 23)) * u))
            }
            for i in 0..<(count / 3) {
                let x = old.maxX + (new.minX - old.maxX) * noise(i + 61)
                dot(light, at: CGPoint(x: x, y: mid.y + (noise(i + 67) - 0.5) * 11), radius: 0.7, colour: violet, alpha: 0.6 * Double(u))
            }
            tile(context, old, violet, lit: false)
            tile(context, new, violet, lit: lit)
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
