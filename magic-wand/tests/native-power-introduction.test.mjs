import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const read = (name) => readFileSync(new URL(`../receiver/Sources/${name}.swift`, import.meta.url), "utf8");

// Builds the card and its marker with temporary folders. No window is opened.
test("first-setup Power Mode card, marker, placement and switch", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "wand-power-"));
  try {
    copyFileSync(fileURLToPath(new URL("native-power-introduction-main.swift", import.meta.url)), join(dir, "main.swift"));
    const source = fileURLToPath(new URL("../receiver/Sources/WandPowerIntroduction.swift", import.meta.url));
    const built = spawnSync("swiftc", ["-Onone", source, join(dir, "main.swift"), "-o", join(dir, "check")], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(join(dir, "check"), [], { encoding: "utf8", timeout: 30000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    for (const part of ["first setup only", "one offer", "placement", "switch and errors", "motion"]) {
      assert.match(run.stdout, new RegExp(`PASS: ${part}`));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the card uses the shared setting and waits for a finished setup", () => {
  const settings = read("WandReceiverSettings"), main = read("main");
  const glue = settings.slice(settings.indexOf("The first-setup card"));
  assert.match(glue, /settings\.state\.flag\(\.wandAnimations\)/);
  assert.match(glue, /try settings\.change\(\.wandAnimations, \.flag\(on\)\)/);
  assert.doesNotMatch(glue, /scope:|options\.set|commonTimer|asyncAfter/, "saved scope, one owner, no timer");
  for (const need of ["waitingForFirstCalibration()", "waitingForRelease", "buttonCheck.active", "recording.isRecording",
    "selectionLocked", "senseRoleRouter.layout != nil"]) assert.ok(glue.includes(need), need);
  assert.ok(glue.indexOf("powerIntroduction.claim()") < glue.indexOf("WandPowerPanel("), "saved before it is shown");
  // The earlier-setup check runs before anything can connect.
  assert.ok(main.indexOf("powerIntroduction = WandPowerIntroduction(") < main.indexOf("super.init()"));
  assert.match(read("WandSettings"), /self\.onChange\?\(\)\s*self\.onChangeForCard\?\(\)/);
});

test("the card never takes focus and its words stay plain", () => {
  const card = read("WandPowerIntroduction");
  assert.match(card, /\.nonactivatingPanel/);
  assert.match(card, /canBecomeKey: Bool \{ false \}/);
  assert.match(card, /canBecomeMain: Bool \{ false \}/);
  assert.doesNotMatch(card, /makeKey|\.activate\(|Timer|repeatCount/);
  const copy = card.slice(card.indexOf("enum WandPowerCopy"), card.indexOf("/// Decides who"));
  for (const [, words] of copy.matchAll(/"([^"]*)"/g)) assert.doesNotMatch(words, /[:—]|\bwhether\b/i, words);
});
