import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Bare check executable in a temporary directory: no Receiver, radio, input or saved layout.
test("a setup lost by Receiver 330 returns only as a draft from the same Wand's own reports", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "wand-lost-setup-"));
  try {
    const source = (name) => fileURLToPath(new URL(`../receiver/Sources/${name}`, import.meta.url));
    copyFileSync(fileURLToPath(new URL("native-lost-setup-main.swift", import.meta.url)), join(dir, "main.swift"));
    const roster = readFileSync(source("WandSenseLink.swift"), "utf8").match(/struct WandSenseRoster:[\s\S]*?\n}/)[0];
    writeFileSync(join(dir, "Roster.swift"), "import Foundation\n" + roster);
    const built = spawnSync("swiftc", [source("WandActionPause.swift"), source("WandLostSetup.swift"), join(dir, "Roster.swift"),
      join(dir, "main.swift"), "-o", join(dir, "check")], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(join(dir, "check"), [], { encoding: "utf8", timeout: 30000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /writes nothing/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
