import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('recording session changes cannot inherit an old recording; native identity reads are cached',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-recording-owner-'));
 try{
  writeFileSync(join(dir,'main.swift'),`import Foundation
let center=NotificationCenter()
var owner:String?="session-one"
let state=WandRecordingState(center:center,cache:URL(fileURLWithPath:CommandLine.arguments[1]),session:{owner})
state.start();precondition(!state.isRecording)
center.post(name:Notification.Name(WandRecordingState.started),object:nil);precondition(state.isRecording)
owner="session-two";state.refresh();precondition(!state.isRecording)
center.post(name:Notification.Name(WandRecordingState.started),object:nil);precondition(state.isRecording)
center.post(name:Notification.Name(WandRecordingState.stopped[0]),object:nil);precondition(!state.isRecording)
owner=nil;state.refresh()
center.post(name:Notification.Name(WandRecordingState.started),object:nil);precondition(!state.isRecording)
let initial=WandRecordingState.agentFlowSession()
let start=ProcessInfo.processInfo.systemUptime
for _ in 0..<1000 {precondition(WandRecordingState.agentFlowSession()==initial)}
precondition(ProcessInfo.processInfo.systemUptime-start<0.1,"cached session queries must not call Launch Services repeatedly")
print("PASS")`);
  const source=new URL('../receiver/Sources/WandRecordingState.swift',import.meta.url).pathname;
  const built=spawnSync('swiftc',[new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url).pathname,source,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  const result=spawnSync(join(dir,'check'),[join(dir,'state.json')],{encoding:'utf8',timeout:15000});assert.equal(result.status,0,result.stderr+result.stdout);assert.match(result.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
