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
                panel("Pointer", icon: "cursorarrow.motionlines") {
                    sensitivity
                    toggle(.tapToClick, "Tap to click", "Tap the mouse button to click. Off: stop the pointer to click.")
                    toggle(.pointerFiltering, "Pointer filtering",
                           "Puck smoothing, slack and slower speed for small movements. Off uses direct gyro movement.")
                    if model.state.facts.touchOnly == true {
                        // Ethan's firmware-17 rule, not an option: report it, never offer to turn it off.
                        Label("Moves only while your finger is on the touch pad.", systemImage: "hand.point.up.left")
                            .foregroundStyle(.secondary)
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
                        WandSettingDetail(text: "Changes what holding the mouse button does.")
                        WandSettingNotes(reason: nil, error: model.errors[.controlVersion])
                    }
                    toggle(.flickScroll, "Flick to scroll", "In mouse mode, flick up then lower slowly to scroll up. No buttons needed.")
                    toggle(.orientationCompensation, "Rotation-independent",
                           "Keep mouse, HUD and scroll directions upright when you rotate the wand.")
                }
                panel("Review", icon: "arrow.triangle.2.circlepath") {
                    toggle(.reviewAxisGestures, "Nods and shakes",
                           "Up/down goes next; side-to-side goes previous. Replaces review circles and flicks.")
                }
                panel("Help", icon: "questionmark.circle") {
                    toggle(.wandGuide, "Wand Guide", "Show every wand control in a small panel at the top right.")
                }
            }
            .frame(maxWidth: 740)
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
            Label(title, systemImage: icon)
                .font(.system(size: 19, weight: .semibold, design: .serif))
                .foregroundStyle(Color(red: 0.97, green: 0.83, blue: 0.64))
                .accessibilityAddTraits(.isHeader)
            Divider()
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
        .background(Color(red: 0.088, green: 0.138, blue: 0.18), in: RoundedRectangle(cornerRadius: 16))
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
            WandSettingDetail(text: "How far the pointer moves when you turn the wand. Standard is 100%.")
            WandSettingNotes(reason: reason, error: model.errors[.pointerSensitivity])
        }
        .disabled(reason != nil)
    }

    private func toggle(_ setting: WandSetting, _ title: String, _ detail: String) -> some View {
        let reason = model.state.unavailableReason(setting)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).fontWeight(.medium)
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
            .font(.callout)
            .foregroundStyle(.secondary)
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
                .font(.callout)
                .foregroundStyle(.secondary)
        }
        if let error {
            Label(error, systemImage: "exclamationmark.triangle.fill")
                .font(.callout)
                .foregroundStyle(.red)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
