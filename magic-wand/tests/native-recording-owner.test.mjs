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
var seen:[Double]=[]
state.onOutlineSpeed={seen.append($0)}
func report(_ speed:Any) { center.post(name:Notification.Name(WandRecordingState.outlineSpeed),object:nil,userInfo:["lapsPerSecond": speed]) }
var levels:[Double]=[]
state.onLevel={levels.append($0)}
func level(_ value:Any) { center.post(name:Notification.Name(WandRecordingState.meterLevel),object:nil,userInfo:["level":value]) }
state.start();level(0.3);precondition(levels.isEmpty);report(1.0);precondition(!state.isRecording && seen.isEmpty)
center.post(name:Notification.Name(WandRecordingState.started),object:nil);precondition(state.isRecording)
level(true);level(-1);level(Double.nan);level(1.5);level("0.2");level(0.0);level(0.65);level(1)
precondition(levels == [0,0.65,1])
report(true);report("1");report(-1);report(Double.infinity);report(Double.nan)
report(1.25);precondition(seen == [1.25])
owner="session-two";level(0.7);precondition(levels.count==3);report(1.2);precondition(seen == [1.25]);state.refresh();precondition(!state.isRecording)
center.post(name:Notification.Name(WandRecordingState.started),object:nil);precondition(state.isRecording)
center.post(name:Notification.Name(WandRecordingState.stopped[0]),object:nil);precondition(!state.isRecording)
level(0.2);precondition(levels.count==3);report(1);precondition(seen == [1.25]);owner=nil;state.refresh()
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
