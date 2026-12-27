import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,copyFileSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

test("Sense roles preserve input baselines and route the complete swapped controls", {skip:process.platform !== "darwin"}, () => {
  const dir=mkdtempSync(join(tmpdir(),"wand-speech-"));
  try {
    const source=name=>fileURLToPath(new URL(`../receiver/Sources/${name}`,import.meta.url));
    copyFileSync(fileURLToPath(new URL("native-sense-speech-main.swift",import.meta.url)),join(dir,"main.swift"));
    const build=spawnSync("swiftc",["-O",...["WandSenseProtocol.swift","WandSenseUpdate.swift","WandRunLoop.swift","WandCalibration.swift","WandSenseSpeechButtons.swift","WandPointerInputPolicy.swift","WandControlTransport.swift"].map(source),join(dir,"main.swift"),"-o",join(dir,"check")],{encoding:"utf8"});
    assert.equal(build.status,0,build.stderr);
    const run=spawnSync(join(dir,"check"),[],{encoding:"utf8",timeout:10000});
    assert.equal(run.status,0,run.stdout+run.stderr);
    const receiver=readFileSync(source("WandReceiverSense.swift"),"utf8");
    assert.match(receiver,/senseRoleRouter=WandSenseRoleRouter\(firmware:firmware,layout:layout\)/);
    assert.match(receiver,/let parked = hudSession && pointerInputPolicy\.usesStayOpenControls && !hudButtonHeld/);
    assert.match(receiver,/senseRoleRouter\.frame\(rawStep\.mask,at:arrival,allowShortcut:allowReverse,parkedHUD:parked,heldShortcuts:heldShortcuts\)/);
    assert.match(receiver,/senseRoleRouter\.observe\(text,at:arrival\)/);
    assert.match(receiver,/actionPause\.admit\(\.speechButton,down:down\)/);
    assert.match(receiver,/senseSpeechButtons=WandSenseSpeechButtons\(\)/,"disconnect clears the extra input baseline");
  } finally {rmSync(dir,{recursive:true,force:true});}
});
