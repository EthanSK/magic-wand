// Run with node --test magic-wand/tests/native-settings-accessibility.test.mjs.
// Drive the real Settings bindings and device choices without launching an app,
// opening a window, connecting a Wand or touching any user files. — GPT-6.3 Astra
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("native Settings reflects live trials, saves independently and respects input restrictions",
  { skip: process.platform !== "darwin" }, () => {
    const directory = mkdtempSync(join(tmpdir(), "wand-settings-bindings-"));
    try {
      const main = join(directory, "main.swift"), check = join(directory, "check");
      const sources = ["WandSettingsView", "WandSettings", "WandPointerControl", "WandSenseProtocol",
        "WandSenseUpdate", "WandRunLoop", "WandCalibration", "WandDeviceConfiguration",
        "WandExperiment", "WandExperimentModel"]
        .map(name => fileURLToPath(new URL(`../receiver/Sources/${name}.swift`, import.meta.url)));
      // The preview shares the live artwork. Compile the real image cache
      // without bringing the input controller or its windows into this test.
      const overlay = readFileSync(new URL("../receiver/Sources/WandCircleOverlay.swift", import.meta.url), "utf8");
      const part = (begin, end = "\n}") => {
        const first = overlay.indexOf(begin), last = overlay.indexOf(end, first);
        assert(first >= 0 && last > first);
        return overlay.slice(first, last) + "\n}\n";
      };
      const scroll = part("enum WandTrailElement:") + part("enum WandScrollArt {") +
        part("final class WandScrollSprites {", "    private struct Slot {");
      writeFileSync(main, fixture + scroll + String.raw`
for mode: WandTrailElement in [.electricity, .fire, .nature] {
    precondition(WandScrollSprites.frames(mode).count == 8)
}
`);
      // Catch newer SwiftUI APIs that would compile locally but break the
      // minimum macOS version supported by the shipping Receiver.
      const info = fileURLToPath(new URL("../receiver/Info.plist", import.meta.url));
      const minimum = spawnSync("/usr/bin/plutil", ["-extract", "LSMinimumSystemVersion", "raw", "-o", "-", info],
        { encoding: "utf8" });
      assert.equal(minimum.status, 0, minimum.stderr);
      const target = (process.arch === "arm64" ? "arm64" : "x86_64") + "-apple-macosx" + minimum.stdout.trim();
      const build = spawnSync("swiftc", ["-target", target, "-Onone", ...sources, main, "-o", check],
        { encoding: "utf8", timeout: 120000 });
      assert.equal(build.status, 0, build.stderr);
      const run = spawnSync(check, [join(directory, "options.json")], { encoding: "utf8", timeout: 15000 });
      assert.equal(run.status, 0, run.stderr + run.stdout);
      assert.equal(run.stdout.trim(), "PASS");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

const fixture = String.raw`
import AppKit
import SwiftUI

func log(_ values: Any...) {}
final class WandReceiverApplication: NSObject {
    @objc func showDiagnosticsPane() { preconditionFailure("No app actions") }
}

// Only the Receiver is replaced. Each new owner reads the prior saved values
// back through WandUserOptions. Trials live in the real controller. — GPT-6.3 Astra
final class Owner: WandSettingsOwner {
    let options = WandUserOptions(url: URL(fileURLWithPath: CommandLine.arguments[1]))
    var settingsFacts = WandSettingsFacts(isSense: true, controlVersion: .sustainedV3, flickScroll: false,
        orientationCompensation: true, reviewAxisGestures: false, pointerFiltering: false, tapToClick: true,
        pointerGain: WandPointerSensitivity.gain(percent: 100), wandGuide: false,
        connection: .ready(transport: "USB"), touchOnly: true)
    var changes: [WandSetting] = []
    var calibrations = 0
    var canSwitch = false
    func chooseWand(_ command: String) -> Bool { canSwitch }
    init() {
        for (name, value) in options.read() {
            if let key = WandSetting(rawValue: name), let enabled = value as? Bool {
                settingsFacts.controlFlags[key] = enabled
            }
        }
    }
    func persistAndApply(_ key: WandSetting, _ value: WandSettingValue) throws {
        switch (key, value) {
        case (.pointerSensitivity, .number(let percent)):
            settingsFacts.pointerGain = WandPointerSensitivity.gain(percent: percent)
        case (.controlVersion, .number(let version)):
            settingsFacts.controlVersion = WandControlVersion(rawValue: version)!
        case (_, .flag(let enabled)):
            try options.set(key.rawValue, enabled)
            settingsFacts.controlFlags[key] = enabled
        default: preconditionFailure("Unexpected save")
        }
        changes.append(key)
    }
    func applyForSession(_ key: WandSetting, _ value: WandSettingValue) {}
    func restoreSavedSettings() {}
    func recalibrateDesk(at now: Double) { calibrations += 1 }
}

let owner = Owner(), controller = WandSettingsController(owner: owner)
let model = WandSettingsModel(controller: controller)
var updates: [() -> Void] = []
controller.schedule = { updates.append($0) }
var samplerUpdates = 0, setupUpdates = 0
controller.onChangeForTrail = { samplerUpdates += 1 }
controller.onChangeForCard = { setupUpdates += 1 }
let power = model.flag(.wandAnimations)
let pictures = model.flag(.hudBackgrounds), ivy = model.flag(.natureTrail)
precondition(power.wrappedValue && !pictures.wrappedValue)

// Ethan wants one switch to quiet everything without forgetting which effects
// he chose or silently saving a temporary comparison from the other pane.
try controller.change(.wandAnimations, .flag(false), scope: .session)
try controller.change(.natureTrail, .flag(false), scope: .session)
precondition(updates.count == 1)
updates.removeFirst()()
precondition(samplerUpdates == 1 && setupUpdates == 1)
precondition(!power.wrappedValue && !ivy.wrappedValue && owner.changes.isEmpty && model.state.resetValues[.wandAnimations] == .flag(true))
pictures.wrappedValue = true
power.wrappedValue = false
let quiet = Owner(), quietSettings = WandSettingsModel(controller: WandSettingsController(owner: quiet))
precondition(!quietSettings.flag(.wandAnimations).wrappedValue)
precondition(quietSettings.flag(.hudBackgrounds).wrappedValue)
precondition(quietSettings.flag(.natureTrail).wrappedValue)
power.wrappedValue = true
precondition(power.wrappedValue && !ivy.wrappedValue && pictures.wrappedValue)
precondition(owner.changes == [.hudBackgrounds, .wandAnimations, .wandAnimations])
precondition(model.state.sessionValues[.wandAnimations] == nil && !ivy.wrappedValue)
precondition(owner.options.read()[WandSetting.natureTrail.rawValue] == nil)
let restarted = Owner(), reopened = WandSettingsModel(controller: WandSettingsController(owner: restarted))
precondition(reopened.flag(.hudBackgrounds).wrappedValue)
precondition(reopened.flag(.wandAnimations).wrappedValue)
precondition(reopened.state.sessionValues.isEmpty)

// Keep a drag draft across an asynchronous refresh. A keyboard step needs
// no drag-end signal, and a change from another pane must not echo as a save.
let saves = owner.changes.count
model.sensitivityEditingChanged(true)
model.sensitivityDraft = 115
model.sensitivityDraft = 120
updates.removeFirst()()
precondition(model.sensitivityDraft == 120 && owner.changes.count == saves)
model.sensitivityEditingChanged(false)
precondition(model.state.number(.pointerSensitivity) == 120 && owner.changes.count == saves + 1)
model.sensitivityDraft = 125
precondition(model.state.number(.pointerSensitivity) == 125 && owner.changes.count == saves + 2)
try controller.change(.pointerSensitivity, .number(100))
updates.removeFirst()()
precondition(model.sensitivityDraft == 100 && owner.changes.count == saves + 3)

// Switching panes mid-drag abandons only the unfinished edit. Keep a
// newer saved value and allow arrow keys to work again on return.
model.sensitivityEditingChanged(true)
model.sensitivityDraft = 145
try controller.change(.pointerSensitivity, .number(105))
updates.removeFirst()()
precondition(model.sensitivityDraft == 145 && owner.changes.count == saves + 4)
model.cancelSensitivityEdit()
precondition(model.sensitivityDraft == 105 && owner.changes.count == saves + 4)
model.sensitivityDraft = 110
precondition(model.state.number(.pointerSensitivity) == 110 && owner.changes.count == saves + 5)

model.controlVersion.wrappedValue = WandControlVersion.pointerV1.rawValue
precondition(model.state.unavailableReason(.tapToClick) != nil && model.state.unavailableReason(.flickScroll) == nil)
model.controlVersion.wrappedValue = WandControlVersion.sustainedV3.rawValue
precondition(model.state.unavailableReason(.tapToClick) == nil && model.state.unavailableReason(.flickScroll) != nil)
// Recording can begin after a button became available. Re-check at action time.
owner.settingsFacts.recalibrationUnavailable = "Recording"
model.recalibrate()
precondition(owner.calibrations == 0)
owner.settingsFacts.recalibrationUnavailable = nil
model.recalibrate()
precondition(owner.calibrations == 1)

// The two choices in Settings operate on different things. Being offline
// can rule out switching now without ruling out a default for next time.
let current = WandPicker.Option(token: "a", name: "First", link: "USB",
    active: true, selected: true, preferred: false, available: true, connected: true, known: true)
let offline = WandPicker.Option(token: "b", name: "Second", link: "Offline",
    active: false, selected: false, preferred: true, available: false, connected: false, known: true)
let sleeping = WandPicker.Option(token: "c", name: "Third", link: "Bluetooth",
    active: false, selected: false, preferred: false, available: true, connected: false, known: true)
let visitor = WandPicker.Option(token: "d", name: "Fourth", link: "USB",
    active: false, selected: false, preferred: false, available: true, connected: true, known: false)
var picker = WandPicker(options: [current, offline, sleeping, visitor])
precondition(!picker.canUse(current) && picker.canSetDefault(current))
precondition(!picker.canUse(offline) && picker.canSetDefault(offline))
precondition(picker.canUse(sleeping) && picker.canSetDefault(sleeping))
precondition(picker.canUse(visitor) && !picker.canSetDefault(visitor))
picker.locked = true
precondition(!picker.options.contains(where: picker.canUse))
precondition(!picker.options.contains(where: picker.canSetDefault))
picker.locked = false
picker.blocked = true
precondition(!picker.options.contains(where: picker.canUse) && picker.canSetDefault(offline))
picker.note = "Recording"
owner.settingsFacts.picker = picker
// Only switching is blocked. A failed default edit still needs a real
// error, while the transient handover restriction has one live owner.
model.chooseWand("prefer.c")
precondition(model.choiceError != nil)
model.chooseWand("use.c")
precondition(model.state.facts.picker.note == picker.note && model.choiceError == nil)
picker.blocked = false
picker.note = ""
owner.settingsFacts.picker = picker
model.reload()
precondition(model.state.facts.picker.canUse(sleeping) && model.choiceError == nil)
model.chooseWand("use.c")
precondition(model.choiceError != nil)
owner.canSwitch = true
model.chooseWand("use.c")
precondition(model.choiceError == nil)
print("PASS")
`;
