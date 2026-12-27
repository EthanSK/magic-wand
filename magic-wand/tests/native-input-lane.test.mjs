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
 // The real Swift-to-JavaScript light adapter must distinguish contact
 // from a switch press even when the host isn't following the pointer.
 let lamp=WandVirtualPuck(sources:sources,clock:{t})!
 var rgb:[[Int]]=[]
 lamp.onLight={r,g,b in rgb.append([r,g,b].map { Int(($0 * 255).rounded()) })}
 precondition(lamp.boot(sources,zero:#"{"x":0,"y":0,"z":0}"#,runtime:"fixture",revision:"fixture",hasTouchFollow:true,hasNativeMouseDrag:true))
 lamp.send("global.wandManualClickExperiment=true;setMouseFollow(false);")
 lamp.holdSensor(true)
 let manifest=try! JSONSerialization.jsonObject(with:Data(text("wand.json").utf8)) as! [String:Any]
 let feedback=manifest["senseLightFeedback"] as! [String:Any]
 let palette=feedback["touchLight"] as! [String:[Int]]
 // Drive the light clock independently of the IMU, with AppKit still blocked.
 func settle() {
  t+=0.10
  RunLoop.current.run(until:Date(timeIntervalSinceNow:0.06))
 }
 lamp.touchLightEnabled=true
 lamp.showTouch(true)
 precondition(rgb.last![2]>0 && rgb.last![2]<palette["touch"]![2])
 settle()
 precondition(rgb.last==palette["touch"])
 let writes=rgb.count
 for _ in 0..<100 { lamp.showTouch(true) }
 precondition(rgb.count==writes)
 lamp.deliver(time:t,mask:1,accel:nil,gyro:nil)
 settle()
 precondition(rgb.last==palette["press"])
 lamp.showTouch(false)
 precondition(rgb.last==palette["press"])
 lamp.showTouch(true)
 lamp.deliver(time:t+0.05,mask:0,accel:nil,gyro:nil)
 lamp.clickLight()
 settle()
 precondition(rgb.last==palette["touch"])
 lamp.touchLightEnabled=false
 lamp.showTouch(true)
 settle()
 precondition(rgb.last==[0,0,0])
 lamp.setRecordingBrightness(40)
 lamp.send("setWandRecording(true);")
 settle()
 precondition((98...102).contains(rgb.last![0]) && rgb.last![1...].allSatisfy{$0==0})
 // Only the existing virtual light timer can write. Exercise actual
 // JavaScriptCore argument conversion as well as the deterministic host.
 lamp.setLayeredRecording(true)
 lamp.setPulseRate(voice:true,rate:0.07)
 let beforeLevel=rgb.count
 lamp.setRecordingLevel(0)
 precondition(rgb.count==beforeLevel)
 for _ in 0..<3 { lamp.setRecordingLevel(0); settle() }
 precondition((10...38).contains(rgb.last![0]))
 for _ in 0..<2 { lamp.setRecordingLevel(1); settle() }
 precondition((80...102).contains(rgb.last![0]))
 lamp.send("setWandRecording(false);")
 settle()
 precondition(rgb.last==[0,0,0])
 lamp.teardown()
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
