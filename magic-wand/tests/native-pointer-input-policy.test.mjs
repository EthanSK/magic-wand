// Inert Swift tests for Sense pointer ownership, dashboard delivery and touch. — GPT-6.3 Astra
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
test('touch gates pointer output, expires safely and only inverts vertical movement',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-touch-'));
 try{
  writeFileSync(join(dir,'main.swift'),`import Foundation
var policy=WandPointerInputPolicy()
precondition(policy.delta(x:3,y:4,at:0)!.y==4) // Other devices retain their existing path.
policy.requiresTouch=true;policy.hasVerticalInversion=true
precondition(policy.delta(x:3,y:4,at:0)==nil)
precondition(!policy.observe("in D40=1:0",at:0))
precondition(!policy.observe("in D4=1:0 D4=0:1",at:0))
precondition(policy.observe("in D0=1:0 D4=1:4 D7=0:0",at:1))
let delta=policy.delta(x:3,y:4,at:1)!
precondition(delta.x==3 && delta.y == -4)
precondition(policy.delta(x:3,y:4,at:13.6)==nil)
precondition(policy.observe("in D4=0:5",at:14))
precondition(policy.delta(x:500,y:500,at:14)==nil)
precondition(policy.observe("in D4=1:6",at:15))
precondition(policy.delta(x:1,y:2,at:15)!.x==1) // No stored motion comes back.
policy.resetTouch();precondition(policy.delta(x:3,y:4,at:15)==nil)
// Screen-relative kick, not a raw gyro axis. No waiting or buffered distance.
var bumps=WandPointerInputPolicy()
bumps.jolts.enabled=true
bumps.observe("in D4=0:1",at:91)
precondition(!bumps.jolts.armed)
bumps.observe("in D4=1:2",at:92)
precondition(!bumps.jolts.allows(x:0,y:2,at:92.001))
precondition(bumps.jolts.allows(x:0,y:-1,at:92.002))
bumps.observe("in D4=0:3",at:93)
bumps.observe("in D4=0:3",at:93.06)
precondition(!bumps.jolts.allows(x:1,y:-3,at:93.071))
precondition(bumps.jolts.allows(x:0,y:-1,at:93.089))
precondition(bumps.jolts.ignored==2)
// A single large kick on either side is still a kick. Direction, not
// distance, tapers the existing burst. No extension on repeated samples.
for sign in [-1,1] {
    for (x,y,allowed) in [(0,-80,false),(1,-6,false),(2,-7,false),(3,-4,false),
                           (1,-1,true),(1,1,true),(2,0,true)] {
        bumps.jolts.edge(pressing:false,at:94)
        precondition(bumps.jolts.allows(x:x*sign,y:y,at:94.01)==allowed)
    }
    bumps.jolts.edge(pressing:false,at:94)
    for (dt,accepted) in [(0.0,false),(0.009,false),(0.010,true)] {
        precondition(bumps.jolts.allows(x:sign,y:-2,at:94.01+dt)==accepted)
    }
    for pressing in [false,true] {
        bumps.jolts.edge(pressing:pressing,at:94)
        for (dt,accepted) in [(0.0,false),(0.015,false),(0.017,true)] {
            precondition(bumps.jolts.allows(x:0,y:pressing ? 80 : -80,at:94.01+dt)==accepted)
        }
    }
}
for inverted in [true,false] {
    bumps.hasVerticalInversion=inverted
    bumps.jolts.edge(pressing:false,at:94)
    let step=bumps.delta(x:0,y:inverted ? 2 : -2,at:94)!
    precondition(!bumps.jolts.allows(x:step.x,y:step.y,at:94.11))
    precondition(bumps.jolts.allows(x:0,y:-2,at:94.121))
    bumps.jolts.edge(pressing:false,at:95)
    precondition(bumps.jolts.allows(x:2,y:-1,at:95.001))
    bumps.jolts.edge(pressing:false,at:96)
    precondition(!bumps.jolts.allows(x:0,y:-12,at:96.004))
}
bumps.jolts.edge(pressing:true,at:97)
precondition(bumps.jolts.allows(x:0,y:2,at:97.036))
bumps.jolts.edge(pressing:false,at:98)
bumps.jolts.enabled=false
precondition(bumps.jolts.allows(x:0,y:-2,at:98.001))
print("PASS")`);
  const source=fileURLToPath(new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url));
  const built=spawnSync('swiftc',[source,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('dashboard serialization cannot block pointer delivery and has a bounded packet backlog',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-observer-'));
 try{
  const source=readFileSync(new URL('../receiver/Sources/WandReceiverSense.swift',import.meta.url),'utf8');
  const start=source.indexOf('final class WandSenseDashboardTap');
  assert(start>=0);
  const tap=source.slice(start,source.indexOf('\n}',start)+2);
  writeFileSync(join(dir,'main.swift'),`import Foundation
import Darwin
${tap}
extension WandSenseDashboardTap {
 func holdWorker(_ gate:DispatchSemaphore) {delivery.async {gate.wait()}}
 func flush(_ done:DispatchSemaphore) {delivery.async {done.signal()}}
}
let path=CommandLine.arguments[1]
let fd=socket(AF_UNIX,SOCK_DGRAM,0)
precondition(fd>=0)
var address=sockaddr_un();address.sun_family=sa_family_t(AF_UNIX)
let bytes=Array(path.utf8)+[UInt8(0)]
withUnsafeMutableBytes(of:&address.sun_path){$0.copyBytes(from:bytes)}
let result=withUnsafePointer(to:&address){p in p.withMemoryRebound(to:sockaddr.self,capacity:1){bind(fd,$0,socklen_t(MemoryLayout<sockaddr_un>.size))}}
precondition(result==0);precondition(chmod(path,0o600)==0)
_ = fcntl(fd,F_SETFL,O_NONBLOCK)
let tap=WandSenseDashboardTap(path:path), gate=DispatchSemaphore(value:0), done=DispatchSemaphore(value:0)
tap.holdWorker(gate)
let start=ProcessInfo.processInfo.systemUptime
var constructed=0
for i in 0..<10000 {tap.packet {constructed+=1;return ["sequence":i]}}
precondition(constructed==0,"packet dictionaries must not be built on input")
precondition(ProcessInfo.processInfo.systemUptime-start<1,"pointer caller must not wait for observer")
tap.status(["status":"after packets"])
gate.signal();tap.flush(done)
precondition(done.wait(timeout:.now()+2) == .success)
precondition(constructed==8,"only admitted observer packets may be built")
var values:[[String:Any]]=[]
while true {
 var buffer=[UInt8](repeating:0,count:4096)
 let n=recv(fd,&buffer,buffer.count,0)
 if n<0 {break}
 values.append(try! JSONSerialization.jsonObject(with:Data(buffer.prefix(n))) as! [String:Any])
}
precondition(values.count==9,"eight pending packets and a preserved status")
for i in 0..<8 {precondition(values[i]["sequence"] as? Int == i)}
precondition(values.last?["status"] as? String == "after packets")
close(fd);unlink(path)
print("PASS")`);
  const built=spawnSync('swiftc',[join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  // A long temporary directory can exceed macOS's socket path limit. Keep the
  // socket private to this fixture. Found and fixed by GPT-6.3 Astra.
  const run=spawnSync(join(dir,'check'),['socket'],{cwd:dir,encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('the real Sense touch lifecycle starts, releases and rearms without replay',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-touch-lifecycle-'));
 try{
  const source=readFileSync(new URL('../receiver/Sources/WandReceiverSense.swift',import.meta.url),'utf8');
  const a=source.indexOf('    func refreshSenseTouchFollowing()');let b=source.indexOf('{',a)+1,depth=1;
  while(depth){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++;}
  writeFileSync(join(dir,'main.swift'),`import Foundation
func log(_ items:Any...){}
struct Pause {var paused=false}
final class Lamp {var on=false;func showTouch(_ on:Bool){self.on=on}}
struct Router {mutating func interrupt()->Int{0}}
struct Motion {mutating func reset(){}}
struct Stream {var suspensions=0;mutating func suspend(){suspensions+=1}}
struct Shot {var ownsPointer=false,isTracing=false}
struct Dwell {var following=false;mutating func follow(_ active:Bool){following=active}}
final class Rig {
 var senseVirtual:Lamp?=Lamp()
 var handwriting:Bool?
 var navStream=Stream(),moveStream=Stream(),legacyHUDStream=Stream()
 var pointerInputPolicy=WandPointerInputPolicy(),appliedSenseTouch:Bool?
 var hudSession=false,hudButtonHeld=false
 var ready=true,restoring=false,actionPause=Pause(),pointerRouter=Router(),motionFilter=Motion(),screenshot=Shot(),dwell=Dwell()
 var rawLastArrival=1.0,rawLastSample=1.0,invalidations=0,commands:[String]=[]
 func invalidatePointerMotion(padContactChanged:Bool=false){precondition(padContactChanged);invalidations+=1}
 func performPointer(_ value:Int){}
 func queue(_ value:String){commands.append(value)}
 func status(){}
 ${source.slice(a,b)}
}
let rig=Rig();rig.pointerInputPolicy.requiresTouch=true
rig.refreshSenseTouchFollowing();precondition(!rig.dwell.following && rig.commands.last=="setMouseFollow(false);")
_ = rig.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
rig.refreshSenseTouchFollowing();precondition(rig.dwell.following && rig.commands.last=="setMouseFollow(true);")
let count=rig.commands.count;rig.refreshSenseTouchFollowing();precondition(rig.commands.count==count)
_ = rig.pointerInputPolicy.observe("in D4=0:2",at:ProcessInfo.processInfo.systemUptime)
rig.refreshSenseTouchFollowing();precondition(!rig.dwell.following && rig.commands.last=="setMouseFollow(false);")
precondition(rig.rawLastArrival==0 && rig.rawLastSample==0 && rig.invalidations==3)
precondition(rig.navStream.suspensions==2 && rig.moveStream.suspensions==2 && rig.legacyHUDStream.suspensions==2,"lifting the pad also suspends all HUD motion baselines")
let shortcut=Rig()
shortcut.hudSession=true
shortcut.hudButtonHeld=true
shortcut.pointerInputPolicy.requiresTouch=true
shortcut.pointerInputPolicy.steeringCurrentApp=true
for count in 1...4 {
 _ = shortcut.pointerInputPolicy.observe("in D4=\\(count % 2):\\(count)",at:ProcessInfo.processInfo.systemUptime)
 shortcut.refreshSenseTouchFollowing()
}
precondition(shortcut.invalidations==4 && !shortcut.dwell.following)
precondition(shortcut.navStream.suspensions==0 && shortcut.moveStream.suspensions==0 && shortcut.legacyHUDStream.suspensions==0,"Current app stays steerable through pad changes until both buttons lift")
shortcut.pointerInputPolicy.steeringCurrentApp=false
_ = shortcut.pointerInputPolicy.observe("in D4=1:5",at:ProcessInfo.processInfo.systemUptime)
shortcut.refreshSenseTouchFollowing()
_ = shortcut.pointerInputPolicy.observe("in D4=0:6",at:ProcessInfo.processInfo.systemUptime)
shortcut.refreshSenseTouchFollowing()
precondition(shortcut.navStream.suspensions==1 && shortcut.moveStream.suspensions==1 && shortcut.legacyHUDStream.suspensions==1,"ordinary held HUD regains its pad pause")
let pen=Rig()
pen.pointerInputPolicy.requiresTouch=true
pen.handwriting=true
_ = pen.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
pen.refreshSenseTouchFollowing()
precondition(pen.commands.isEmpty && pen.invalidations==0,"aiming the pen must leave the system pointer alone")
let tracing=Rig()
tracing.pointerInputPolicy.requiresTouch=true
tracing.screenshot=Shot(ownsPointer:true,isTracing:true)
_ = tracing.pointerInputPolicy.observe("in D4=1:1",at:ProcessInfo.processInfo.systemUptime)
tracing.refreshSenseTouchFollowing()
precondition(tracing.commands.isEmpty && tracing.invalidations==0,"touch cannot steal a circle in progress")
tracing.screenshot=Shot()
tracing.appliedSenseTouch=nil
tracing.refreshSenseTouchFollowing()
precondition(tracing.dwell.following && tracing.commands.last=="setMouseFollow(true);","release restores actual touch")
rig.actionPause.paused=true
_ = rig.pointerInputPolicy.observe("in D4=1:3",at:ProcessInfo.processInfo.systemUptime)
rig.refreshSenseTouchFollowing();precondition(!rig.dwell.following)
precondition(rig.senseVirtual?.on==true,"pausing Mac actions leaves physical contact visible")
rig.actionPause.paused=false;rig.refreshSenseTouchFollowing();precondition(rig.dwell.following)
rig.pointerInputPolicy.resetTouch();rig.refreshSenseTouchFollowing();precondition(!rig.dwell.following)
precondition(rig.senseVirtual?.on==false)
rig.pointerInputPolicy.touchGateEnabled=false
rig.pointerInputPolicy.touchPin="D0"
_ = rig.pointerInputPolicy.observe("in D0=1:24 t0=1",at:ProcessInfo.processInfo.systemUptime-14)
rig.refreshSenseTouchFollowing()
precondition(rig.dwell.following && rig.senseVirtual?.on==false,"free follow never fabricates or retains expired contact")
_ = rig.pointerInputPolicy.observe("in D0=1:24 t0=1",at:ProcessInfo.processInfo.systemUptime)
rig.refreshSenseTouchFollowing()
precondition(rig.senseVirtual?.on==true && rig.dwell.following)
_ = rig.pointerInputPolicy.observe("in D0=0:25 t0=2",at:ProcessInfo.processInfo.systemUptime)
rig.refreshSenseTouchFollowing()
precondition(rig.senseVirtual?.on==false && rig.dwell.following)
print("PASS")`);
  const policy=fileURLToPath(new URL('../receiver/Sources/WandPointerInputPolicy.swift',import.meta.url));
  const built=spawnSync('swiftc',[policy,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('wire-side-up Sense ignores the retired saved inversion and preserves gain, axes and touch gating',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-mounting-'));
 try {
  writeFileSync(join(dir,'device.json'),JSON.stringify({profile:'sense',sense:{hasVerticalInversion:true,pointerGain:1.1725,axes:['-y','+x','+z']}}));
  writeFileSync(join(dir,'main.swift'),`import Foundation
func log(_ values:Any...) {}
let settings=WandDeviceConfiguration.load(from:URL(fileURLWithPath:CommandLine.arguments[1]))
precondition(settings.profile == .sense && !settings.hasVerticalInversion)
precondition(settings.sensePointerGain == 1.1725)
precondition(settings.senseAxes == WandSenseAxes(text:["-y","+x","+z"])!)
var policy=WandPointerInputPolicy()
policy.requiresTouch=true;policy.hasVerticalInversion=settings.hasVerticalInversion
precondition(policy.delta(x:3,y:4,at:1)==nil)
precondition(policy.observe("in D4=1:1",at:1))
let delta=policy.delta(x:3,y:4,at:1)!
precondition(delta.x==3 && delta.y==4)
precondition(policy.observe("in D4=0:2",at:2))
precondition(policy.delta(x:3,y:4,at:2)==nil)
print("PASS")`);
  const sources=['WandDeviceConfiguration.swift','WandSenseProtocol.swift','WandSenseUpdate.swift','WandRunLoop.swift','WandCalibration.swift','WandPointerInputPolicy.swift'].map(name=>fileURLToPath(new URL('../receiver/Sources/'+name,import.meta.url)));
  const built=spawnSync('swiftc',[...sources,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[join(dir,'device.json')],{encoding:'utf8'});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
