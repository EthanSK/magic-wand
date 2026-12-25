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
                        toggle(.touchLight, WandTouchLightCopy.label, WandTouchLightCopy.note)
                            .help(WandTouchLightCopy.note)
                    }
                }
                if model.state.facts.isSense {
                    panel("Wand menu", icon: "circle.grid.3x3") {
                        let key = WandSetting.hudAimSensitivity
                        let reason = model.state.unavailableReason(key)
                        let speed = model.state.number(key)
                        toggle(.customHUDAim, "Custom HUD sensitivity", "Turn off to go back to 100% without losing your setting.")
                        Stepper(value: Binding(get: { model.state.number(key) }, set: { model.set(key, .number($0)) }),
                                in: WandPointerSensitivity.percentRange, step: 5) {
                            LabeledContent("HUD sensitivity") { Text("\(speed)%").monospacedDigit() }
                        }
                        .disabled(reason != nil || !model.state.flag(.customHUDAim))
                        .accessibilityValue("\(speed) percent")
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
                        .accessibilityValue("\(peak) percent")
                        WandSettingDetail(text: "Sets how bright the red pulse gets while Agent Flow records your voice. The light stays on between pulses.")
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
                Text(facts.isSense ? "Sense wand" : "Puck wand")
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
