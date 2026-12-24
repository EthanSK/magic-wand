// Runs inert pointer-math and click-isolation regressions; never sends live input.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Bare check executable in a temporary directory: pointer maths only, no native input.
test("native screenshot movement bypasses continuous stillness", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "wand-pointer-path-"));
  try {
    copyFileSync(fileURLToPath(new URL("native-sense-stillness-main.swift", import.meta.url)), join(dir, "main.swift"));
    const source = fileURLToPath(new URL("../receiver/Sources/WandPointerControl.swift", import.meta.url));
    const built = spawnSync("swiftc", ["-O", source, join(dir, "main.swift"), "-o", join(dir, "check")], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(join(dir, "check"), [], { encoding: "utf8", timeout: 30000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /native screenshot input bypasses rest/);
    assert.match(run.stdout, /slow aimless wander stays quieter/);
    assert.match(run.stdout, /no freeze once moving/);
    assert.match(run.stdout, /winding aim, quick reversals/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

