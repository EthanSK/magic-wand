import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,copyFileSync,readFileSync,writeFileSync} from "node:fs";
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
    assert.match(receiver,/senseRoleRouter\.frame\(rawStep\.mask,at:arrival,allowShortcut:allowReverse,parkedHUD:parked,heldShortcuts:heldShortcuts,shortcutVersion:shortcutVersion,\s*reviewing:selectedReviewMode != nil\)/);
    assert.match(receiver,/senseRoleRouter\.observe\(text,at:arrival\)/);
    const choice=receiver.slice(receiver.indexOf("private var switchRestriction"),receiver.indexOf("private var listenForWands"));
    assert.match(choice,/if controls\.speechPressed/);
    assert.doesNotMatch(choice,/recording\.isRecording/);
    assert.match(receiver,/actionPause\.admit\(\.speechButton,down:down\)/);
    assert.match(receiver,/senseSpeechButtons=WandSenseSpeechButtons\(\)/,"disconnect clears the extra input baseline");
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test("blocked speech explains only a fresh down, with no retry on recovery", {skip:process.platform !== "darwin"}, () => {
  const dir=mkdtempSync(join(tmpdir(),"wand-speech-feedback-"));
  try {
    const source=name=>fileURLToPath(new URL(`../receiver/Sources/${name}`,import.meta.url));
    const receiver=readFileSync(source("WandReceiverSense.swift"),"utf8");
    const start=receiver.indexOf("    func sendSpeechButton(");
    const end=receiver.indexOf("\n}",start);
    assert.ok(start>=0 && end>start);
    const harness=`
import Foundation
final class Transport {
    var sent:[Bool]=[]
    var available=false
    func speech(down:Bool)->Bool { sent.append(down);return available }
}
final class Feedback {
    var messages:[String]=[]
    func showBlockedAction(_ text:String,speech:Bool,at:Double) {
        precondition(speech);messages.append(text)
    }
}
final class Receiver {
    var restoring=false, trusted=true, actionPause=WandActionPause()
    var actionNotices=WandActionNotices()
    let controls=Transport(), actionFeedback=Feedback()
    var debugControlFlags:[WandActionBlock:Bool]=[.speechUnavailable:true]
    func AXIsProcessTrusted()->Bool { trusted }
    func log(_ components:String...) {}
${receiver.slice(start,end)}
}
let r=Receiver()
func press() {r.sendSpeechButton(down:true);r.sendSpeechButton(down:false)}
r.restoring=true;press()
precondition(r.controls.sent.isEmpty && r.actionFeedback.messages.isEmpty)
r.restoring=false;r.trusted=false;press();press()
precondition(r.controls.sent.isEmpty && r.actionFeedback.messages == [WandActionBlock.accessibility.message])
r.trusted=true;r.actionPause.pause();r.sendSpeechButton(down:true)
r.actionPause.resume();r.sendSpeechButton(down:false)
precondition(r.controls.sent.isEmpty && r.actionFeedback.messages.last == WandActionBlock.paused.message)
r.debugControlFlags[.speechUnavailable]=false;press()
precondition(r.actionFeedback.messages.count==2)
r.debugControlFlags[.speechUnavailable]=true;press()
precondition(r.actionFeedback.messages.count==3 && r.actionFeedback.messages.last == WandActionBlock.speechUnavailable.message)
r.controls.available=true
precondition(r.controls.sent == [true,false,true,false])
press()
precondition(r.controls.sent == [true,false,true,false,true,false] && r.actionFeedback.messages.count==3)
`;
    writeFileSync(join(dir,"main.swift"),harness);
    const build=spawnSync("swiftc",[source("WandActionPause.swift"),join(dir,"main.swift"),"-o",join(dir,"check")],{encoding:"utf8"});
    assert.equal(build.status,0,build.stderr);
    const run=spawnSync(join(dir,"check"),[],{encoding:"utf8",timeout:10000});
    assert.equal(run.status,0,run.stdout+run.stderr);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
