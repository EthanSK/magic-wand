// Runs the canonical Sense JavaScript and its timer with the main UI thread
// blocked. Captures text only; no native input or hardware. — GPT-6.1 Sol
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

test('canonical input and timers progress without the AppKit run loop',{skip:process.platform!=='darwin'},()=>{
 const directory=mkdtempSync(join(tmpdir(),'wand-input-lane-'));
 try {
  writeFileSync(join(directory,'main.swift'),String.raw`
import Foundation
setbuf(stdout,nil)
print("fixture started")
let root=URL(fileURLWithPath:CommandLine.arguments[1])
func text(_ file:String)->String {try! String(contentsOf:root.appendingPathComponent(file),encoding:.utf8)}
let sources=WandVirtualPuck.Sources(shim:text("../docs/sim/espruino.js"),host:text("device/sense/wand-sense-host.js"),
 base:text("device/wand-mouse-prototype.js"),bridge:text("device/generated/wand-mode-bridge.compact.js"),power:text("device/generated/wand-power-policy.compact.js"))
let lane=WandInputLane.shared
lane.start()
print("input owner started")
let done=DispatchSemaphore(value:0)
var rows:[String]=[]
var program:WandVirtualPuck?
lane.sync {
 print("input owns callback",Thread.isMainThread,lane.isCurrent,Thread.current.name ?? "none")
 precondition(!Thread.isMainThread&&lane.isCurrent)
 var t=ProcessInfo.processInfo.systemUptime
 let puck=WandVirtualPuck(sources:sources,clock:{t})!
 print("program created")
 program=puck
 puck.onTimedText={ [weak puck] text,times in
  precondition(lane.isCurrent && !Thread.isMainThread)
  print("output",text.count,times.count)
  let lines=text.split(separator:"\n").map(String.init)
  precondition(text.split(separator:"\n",omittingEmptySubsequences:false).count-1==times.count)
  rows.append(contentsOf:lines)
  if lines.contains("worker-timer") {puck?.teardown();program=nil;done.signal()}
 }
 print("booting")
 precondition(puck.boot(sources,zero:#"{"x":0,"y":0,"z":0}"#,runtime:"fixture",revision:"fixture"))
 puck.send("global.WAND_UPDATING=false;global.wandShot=0;global.wandRawPointer=true;global.wandRawBias=undefined;global.wandRawActive=false;setMouseFollow(true);setHUDOpen(false);")
 for _ in 0..<20 {
  t+=1.0/104
  puck.deliver(time:t,mask:0,accel:[0,0,8192],gyro:[0,0,-4020])
 }
 precondition(rows.contains{$0.hasPrefix("@RAW ")},"canonical motion is delivered before main can run")
 print("movement verified")
 puck.send("setTimeout(function(){print('worker-timer');},5);")
}
// Deliberately do not pump RunLoop.main while the worker timer fires.
print("waiting for input timer")
precondition(done.wait(timeout:.now()+3) == .success,"input timers must not depend on UI")
precondition(lane.sync {rows.contains("worker-timer")})
var order:[Int]=[]
for i in 0..<100 {lane.async {order.append(i)}}
lane.sync {precondition(order==Array(0..<100),"one serial owner preserves control order")}
print("PASS")
`);
  const sources=['WandRunLoop.swift','WandVirtualPuck.swift'].map(name=>fileURLToPath(new URL('../receiver/Sources/'+name,import.meta.url)));
  const binary=join(directory,'check');
  const build=spawnSync('swiftc',['-O',...sources,join(directory,'main.swift'),'-o',binary],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(binary,[fileURLToPath(new URL('..',import.meta.url))],{encoding:'utf8',timeout:15000});
  assert.equal(run.status,0,JSON.stringify({stdout:run.stdout,stderr:run.stderr,signal:run.signal,error:run.error}));assert.match(run.stdout,/PASS/);
 } finally {rmSync(directory,{recursive:true,force:true});}
});
