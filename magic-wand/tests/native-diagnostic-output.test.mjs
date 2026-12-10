// Exercises the real diagnostic writer with a blocked sink, rotation and status
// replacement in a disposable directory. Never starts an app. — GPT-6.1 Sol
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('slow diagnostic output is bounded and never waits on the pointer caller',{skip:process.platform!=='darwin'},()=>{
 const directory=mkdtempSync(join(tmpdir(),'wand-diagnostic-output-'));
 try {
  const source=readFileSync(new URL('../receiver/Sources/WandDiagnosticOutput.swift',import.meta.url),'utf8');
  writeFileSync(join(directory,'main.swift'),source+`
// Same-file access supplies a slow worker without touching live diagnostics.
extension WandDiagnosticOutput {
 func holdWorker(_ started: DispatchSemaphore, _ gate: DispatchSemaphore) {
  queue.async {started.signal();gate.wait()}
 }
}
let directory=URL(fileURLWithPath:CommandLine.arguments[1])
let writer=WandDiagnosticOutput(directory:directory,maximumLines:3,maximumFileBytes:1024)
let started=DispatchSemaphore(value:0),gate=DispatchSemaphore(value:0)
writer.holdWorker(started,gate)
precondition(started.wait(timeout:.now()+2) == .success)
let before=ProcessInfo.processInfo.systemUptime
for i in 0..<10000 {writer.record("event "+String(i),at:Date(timeIntervalSince1970:0))}
for i in 0..<100 {writer.publish(["version":i,"touch":["required":true],"settingsRequest":["id":"latest"]],at:Date(timeIntervalSince1970:0))}
precondition(ProcessInfo.processInfo.systemUptime-before<1,"input must not wait for disk")
gate.signal();writer.flush()
let log=try! String(contentsOf:directory.appendingPathComponent("receiver.log"),encoding:.utf8)
precondition(log.contains("DIAGNOSTIC_LINES_DROPPED 9997"))
precondition(log.contains("1970-01-01T00:00:00Z event 0") && log.contains("event 2"),log)
precondition(!log.contains("event 3"))
let status=try! JSONSerialization.jsonObject(with:Data(contentsOf:directory.appendingPathComponent("status.json"))) as! [String:Any]
precondition(status["version"] as? Int == 99 && status["updatedAt"] as? String == "1970-01-01T00:00:00Z")
precondition((status["settingsRequest"] as? [String:String])?["id"] == "latest")
for i in 0..<30 {writer.record("rotation "+String(i)+" "+String(repeating:"x",count:100));writer.flush()}
for name in ["receiver.log","receiver.previous.log"] {
 let data=try! Data(contentsOf:directory.appendingPathComponent(name))
 precondition(data.count<=1024 && data.last==10,"rotation preserves complete bounded lines")
}
precondition(try! FileManager.default.contentsOfDirectory(atPath:directory.path).filter{$0.hasSuffix(".log")}.count == 2)
print("PASS")
`);
  const binary=join(directory,'check');
  const built=spawnSync('swiftc',[join(directory,'main.swift'),'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[directory],{encoding:'utf8',timeout:10000});
  assert.equal(run.status,0,run.stdout+run.stderr);assert.match(run.stdout,/PASS/);
 } finally {rmSync(directory,{recursive:true,force:true});}
});
