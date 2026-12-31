import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";

// No native applications, device access, ports, input events or preferences.
test("a Wand’s badge and input ownership survive connection changes independently of its default", {skip: process.platform !== "darwin"}, () => {
  const dir=mkdtempSync(join(tmpdir(),"wand-picker-"));
  const source=name=>readFileSync(new URL("../receiver/Sources/"+name+".swift",import.meta.url),"utf8");
  const picker=source("WandSettings").match(/struct WandPicker:[\s\S]*?\n}/)[0];
  const roster=source("WandSenseLink").match(/struct WandSenseRoster:[\s\S]*?\n}/)[0];
  const sense=source("WandReceiverSense");
  const choices=sense.slice(sense.indexOf("    private var switchRestriction:"),sense.indexOf("    private func saveRoster("));
  const fixture=readFileSync(new URL("./fixtures/wand-picker.swift",import.meta.url),"utf8");
  try {
    const path=join(dir,"main.swift");
    writeFileSync(path, ["import Foundation",picker,roster,fixture.replace("// Receiver methods",choices)].join("\n"));
    const build=spawnSync("swiftc",[path,"-o",join(dir,"check")],{encoding:"utf8"});
    assert.equal(build.status,0,build.stderr);
    const run=spawnSync(join(dir,"check"),[],{encoding:"utf8",timeout:15000});
    assert.equal(run.status,0,run.stderr+run.stdout);
    assert.match(run.stdout,/PASS/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
