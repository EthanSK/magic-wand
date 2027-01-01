// Compile the Settings core and exercise its real file owners with disposable
// configurations; never touch hardware or the installed app. — GPT-6.1 Sol
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Builds the Settings core with its three file owners; no window, hardware or input.
test("settings catalogue, validation, agent requests and saving owners", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "wand-settings-"));
  try {
    copyFileSync(fileURLToPath(new URL("fixtures/native-settings-main.swift", import.meta.url)), join(dir, "main.swift"));
    const sources = ["WandSettings", "WandPointerControl", "WandSenseProtocol", "WandSenseUpdate", "WandRunLoop", "WandCalibration",
      "WandDeviceConfiguration", "WandExperiment", "WandExperimentModel"]
      .map((name) => fileURLToPath(new URL(`../receiver/Sources/${name}.swift`, import.meta.url)));
    const built = spawnSync("swiftc", ["-Onone", ...sources, join(dir, "main.swift"), "-o", join(dir, "check")], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(join(dir, "check"), [], { encoding: "utf8", timeout: 30000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    for (const part of ["current values", "validation", "request results", "request files", "device.json gain", "feature flags", "experiment Tap to click", "combined power migration"]) {
      assert.match(run.stdout, new RegExp(`PASS: ${part}`));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The window, menu and agent paths must all go through the one settings action.
test("every settings entry point uses the shared controller", () => {
  const read = (name) => readFileSync(new URL(`../receiver/Sources/${name}`, import.meta.url), "utf8");
  const receiver = read("WandReceiverSettings.swift");
  assert.match(receiver, /try settings\.change\(setting, value\)/);
  assert.match(receiver, /settings\.apply\(request\)/);
  assert.match(read("WandSettingsView.swift"), /try controller\.change\(setting, value\)/);
  assert.match(read("WandReceiverGuide.swift"), /changeSetting\(\.wandGuide/);
  for (const name of ["WandSettingsView.swift", "WandReceiverSettings.swift", "WandSettings.swift", "WandReceiverApplication.swift"]) {
    assert.doesNotMatch(read(name), /"[^"\n]*\bwhether\b[^"\n]*"/i, `${name} UI text avoids "whether"`);
  }
});

test("Settings and Diagnostics share a text size and reserve Command-0 for reset", () => {
  const app = readFileSync(new URL("../receiver/Sources/WandReceiverApplication.swift", import.meta.url), "utf8");
  assert.match(app, /WandSettingsView\(model: model\)\s*\.windowZoom\(/);
  assert.match(app, /WindowZoom\.change\(item\.tag\)\s*diagnostics\?\.refreshZoom\(\)/);
  assert.match(app, /page\.refreshZoom\(\)\s*view = page/);
  assert.match(app, /browser\.pageZoom = CGFloat\(WindowZoom\.bounded\(percent\)\) \/ 100/);
  assert.match(app, /\("Actual Size","0",0\)/);
  assert.match(app, /show\.keyEquivalentModifierMask = \[\.command, \.control\]/);
});

test("a fresh Debug hold brings the existing Receiver window to Diagnostics",()=>{
  const source=name=>readFileSync(new URL("../receiver/Sources/"+name+".swift",import.meta.url),"utf8");
  const main=source("main"),app=source("WandReceiverApplication");
  const route=main.slice(main.indexOf("func openDebugFromButtons"),main.indexOf("@objc func showReceiverWindow"));
  assert.match(route,/DispatchQueue\.main\.async/);
  assert.match(route,/systemUptime-now<=WandSenseSession\.liveGap/);
  assert.match(route,/receiverApplication\.showDiagnosticsPane\(\)/);
  assert.match(app,/func showDiagnosticsPane\(\) \{ show\(pane: \.diagnostics\) \}/);
  assert.match(app,/let window = window \?\? makeWindow\(\)\s*self\.window = window\s*currentPane = pane/);
  assert.match(app,/windowForPane\(pane\)\s*if window\.isMiniaturized \{ window\.deminiaturize\(nil\) \}\s*window\.makeKeyAndOrderFront/);
});
