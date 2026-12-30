import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const source=name=>fileURLToPath(new URL('../receiver/Sources/'+name+'.swift',import.meta.url));

// Execute the receiver's real eligibility, sensor hold and delivery calls.
// No live transport, calibration file or mouse event is used.
test('A new board can finish its first measurement during pause or an idle HUD, without overriding either',()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-first-'));
 try {
  const notice=readFileSync(source('main'),'utf8').match(/^        if isSense, deskCalibration\.acknowledge[^]*?^        }/m);
  assert(notice,'use the actual post-save decision');
  const sense=readFileSync(source('WandReceiverSense'),'utf8');
  const learning=readFileSync(source('WandReceiverActions'),'utf8').match(/^    var learningWiring:Bool .*$/m);
  assert(learning,'use the receiver’s real wiring check');
  const start=sense.indexOf('    var usesDeskCalibration:Bool');
  const end=sense.indexOf('\n}',start);assert(start>=0 && end>start);
  const main=join(dir,'main.swift'),out=join(dir,'first');
  writeFileSync(main,`
import Foundation
func log(_ args:Any...){}
final class Virtual {
 var holds=[Bool](), commands=[String]()
 func holdSensor(_ on:Bool){holds.append(on)}
 func send(_ message:String){commands.append(message)}
}
struct Activity {var layout:String?;var active=false,paused=false,isRecording=false,busy=false,ownsPointer=false
 var setup:String?,learning:String?
 var mouseButtonHeld=false,hasHeldControls=false,circleDown=false,parked=false,deepSleeping=false
 var hasReplacementKeys=true
}
struct Update {var flow=Activity(),preparation=Activity()}
struct Orientation {var senseZero:SIMD3<Double>?}
struct Filter {var orientation=Orientation()}
enum Flag {case automaticCalibration}
final class Receiver {
 var flexibleWiring=false,ready=true,restoring=false,isSense=true,deskInputsAtRest=true,hudSession=false,hudButtonHeld=false,scrollActive=false
 var buttonCheck=Activity(),actionPause=Activity(),recording=Activity(),senseRoleRouter=Activity(),heldScroll=Activity()
 var pointerRouter=Activity(),restDetection=Activity(),deskSleep=Activity(),screenshot=Activity(),senseUpdate=Update()
 var selectedReviewMode:String?,deskCalibrationTimer:Timer?,senseVirtual:Virtual?=Virtual()
 var deskCalibration=WandDeskCalibration(),motionFilter=Filter(),pointerInputPolicy=WandPointerInputPolicy()
 var debugControlFlags:[Flag:Bool]=[.automaticCalibration:true]
 ${learning[0]}
 func status(){}
 init(){
   pointerInputPolicy.requiresTouch=true
   pointerInputPolicy.touchPin="D0"
   pointerInputPolicy.observe("in D0=0:0",at:0)
 }
 func read(_ i:Int,buttons:Bool=false){
   let time=Double(i)/100
   checkDeskCalibration(at:time,time:time,accel:[0,0,8192],gyro:[140,38,53],samples:2,buttons:buttons)
 }
${sense.slice(start,end)}
}
do {
 let r=Receiver()
 r.flexibleWiring=true
 precondition(r.motionNotice?.contains("Set up buttons")==true)
 r.buttonCheck.active=true
 precondition(r.motionNotice?.contains("Finish the button check")==true)
 r.buttonCheck.learning="pins"
 precondition(r.motionNotice?.contains("Finish button setup")==true)
 r.buttonCheck.learning=nil;r.buttonCheck.setup="buttons"
 precondition(r.motionNotice?.contains("Finish button setup")==true)
}
do {
 let r=Receiver(),raw=SIMD3<Double>(140,38,53)
 r.motionFilter.orientation.senseZero=raw
 r.recalibrateDesk(at:0)
 precondition(!r.deskCalibration.sampling,"never force while aiming")
 r.restDetection.parked=true;r.recalibrateDesk(at:0);r.recalibrateDesk(at:0)
 precondition(r.deskCalibration.sampling && r.senseVirtual!.holds==[true] && r.senseVirtual!.commands.isEmpty)
 for i in 1...300 {r.read(i)}
 precondition(!r.deskCalibration.sampling && r.senseVirtual!.commands.count==1)
 enum Flag {case calibrationNotice}
 struct Feedback {
    var count=0
    mutating func showCalibration(){count+=1}
 }
 for enabled in [false,true] {
    var deskCalibration=WandDeskCalibration(), calibrationFeedback=Feedback()
    let isSense=true,debugControlFlags:[Flag:Bool]=[.calibrationNotice:enabled]
    func report(_ deskCalibrationSaved:Bool) {
        let previous=type(of:raw).zero
${notice[0]}
    }
    report(true)
    precondition(calibrationFeedback.count==0,"restore stays quiet")
    deskCalibration.expect(raw);report(false)
    precondition(calibrationFeedback.count==0,"failed save stays quiet")
    deskCalibration.expect(raw);report(true);report(true)
    precondition(calibrationFeedback.count==(enabled ? 1:0))
    precondition(!deskCalibration.acknowledge(raw,previous:.zero,saved:true),"always consumes result")
 }
 var a=WandDeskCalibration()
 precondition(!a.acknowledge(raw,previous:nil,saved:true),"boot restore")
 a.expect(raw);precondition(!a.acknowledge(raw,previous:raw,saved:true) && a.result=="Calibration unchanged")
 a.expect(raw);precondition(!a.acknowledge(raw,previous:nil,saved:false))
 a.expect(raw);a.cancel();precondition(!a.acknowledge(raw,previous:nil,saved:true))
 a.expect(raw);precondition(!a.acknowledge(.zero,previous:nil,saved:true))
 a.expect(raw);precondition(a.acknowledge(raw,previous:.zero,saved:true))
 precondition(!a.acknowledge(raw,previous:.zero,saved:true),"duplicate restore")
}
for pause in [true,false] {for menu in [true,false] {
 let r=Receiver(),v=r.senseVirtual!
 r.actionPause.paused=pause;r.hudSession=menu
 precondition(r.motionNotice != nil)
 for i in 0...415 {r.read(i)}
 precondition(v.commands.count==1 && v.commands[0].hasPrefix("global.restoreWandCalibration("))
 precondition(v.holds == [true,pause] && r.actionPause.paused==pause && r.hudSession==menu)
 r.motionFilter.orientation.senseZero=SIMD3(140,38,53)
 precondition(!r.waitingForFirstCalibration() && r.motionNotice==nil)
 r.restDetection.parked=true;r.deskCalibration.cancel()
 r.read(416)
 precondition(r.deskCalibration.sampling == (!pause && !menu))
 r.cancelDeskCalibration()
}}
for mode in ["pad","key","stale","recording","update","checking","review","screenshot","held","optout","offdesk","drag","noMotion"] {
 let r=Receiver()
 r.actionPause.paused=true
 switch mode {
 case "pad": r.pointerInputPolicy.observe("in D0=1:1",at:0)
 case "key": r.deskInputsAtRest=false
 case "recording": r.recording.isRecording=true
 case "checking": r.buttonCheck.active=true
 case "update": r.senseUpdate.flow.busy=true
 case "review": r.selectedReviewMode="files"
 case "screenshot": r.screenshot.ownsPointer=true
 case "held": r.hudButtonHeld=true
 case "drag": r.pointerRouter.mouseButtonHeld=true
 case "optout": r.debugControlFlags[.automaticCalibration]=false;precondition(r.motionNotice==nil)
 case "offdesk": r.senseRoleRouter.hasHeldControls=true
 case "noMotion": r.ready=false;precondition(r.motionNotice==nil)
 default:break
 }
 r.recalibrateDesk(at:mode=="stale" ? 20:0)
 for i in 0...410 {r.read(i+(mode=="stale" ? 2000:0))}
 precondition(r.senseVirtual!.holds.isEmpty && r.senseVirtual!.commands.isEmpty,mode)
}
let r=Receiver()
r.actionPause.paused=true
for i in 0...300 {r.read(i)}
r.read(301,buttons:true)
precondition(!r.deskCalibration.sampling && r.senseVirtual!.commands.isEmpty)
r.actionPause.paused=false
for i in 302...702 {r.read(i)}
precondition(r.senseVirtual!.commands.count==1)
`);
  execFileSync('swiftc',[...['WandDeskCalibration','WandCalibration','WandSenseProtocol','WandSenseUpdate','WandRunLoop','WandPointerInputPolicy'].map(source),main,'-o',out]);execFileSync(out);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('Automatic desk calibration needs fresh three-axis evidence, with bounded sensor power and no aiming samples',()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-zero-'));
 try {
  const main=join(dir,'main.swift'),out=join(dir,'zero');
  writeFileSync(main,`
import Foundation
typealias V=SIMD3<Double>
let old=V(3.97,1.40,1.85),actual=V(3.94,1.43,1.81)
var test=WandDeskCalibration()
func run(_ mode:String, hz:Int=120)->[V] {
    test=WandDeskCalibration()
    var results=[V]()
    for i in 0...hz*9 {
        let t=Double(i)/Double(hz)
        let noise=sin(2*Double.pi*5*t)
        var g=actual+V(repeating:noise*0.03),a=V(0,0,1)
        if mode=="wobble" {g.y+=0.45*noise}
        if mode=="turn" {g.z+=0.7}
        if mode=="tilt" {a.x+=t*0.012}
        if mode=="change" && t>1.46 {g.x+=0.15}
        let value=test.observe(now:t,time:mode=="late" ? t-1:t,eligible:mode != "touch" && !(mode=="interrupt" && t>=2),
          parked:mode != "air" && mode != "first",gravity:a,rate:mode=="missing" || (mode=="gap" && t>1 && t<2) ? nil:g,
          samples:2,previous:mode=="first" ? nil:old)
        if let value {results.append(value)}
    }
    return results
}
for rate in [26,104,208,416] {
    for kind in ["steady","first"] {
        let result=run(kind,hz:rate)
        precondition(result.count==1 && test.phase=="checked" && !test.sampling)
        let e=result[0]-actual
        precondition((e*e).max()<0.00001)
    }
}
for kind in ["wobble","turn","tilt","change","late","touch","air","missing","gap","interrupt"] {
    precondition(run(kind).isEmpty && !test.sampling,kind)
}
_ = run("steady")
test.interrupt(parked:true)
precondition(test.phase=="checked" && !test.sampling)
test.interrupt(parked:false)
precondition(test.phase=="waiting")
func attempt(_ t:Double){
 _=test.observe(now:t,time:t,eligible:true,parked:true,gravity:V(0,0,1),rate:old,samples:2,previous:old)
}
attempt(10);precondition(test.sampling)
test.timeout(at:12);test.interrupt(parked:true);attempt(23);precondition(!test.sampling)
attempt(24);precondition(test.sampling);test.timeout(at:25);attempt(38);precondition(!test.sampling)
attempt(49);precondition(test.sampling)
test.cancel()
precondition(!test.sampling && test.phase=="waiting")
`);
  execFileSync('swiftc',[source('WandDeskCalibration'),main,'-o',out]);execFileSync(out);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
test('Dock keeps the receiver available across close, reopen, minimise and quiet login',()=>{
 const app=readFileSync(source('WandReceiverApplication'),'utf8'),main=readFileSync(source('main'),'utf8');
 assert.match(main,/application.setActivationPolicy\(\.regular\)/);
 assert.doesNotMatch(app,/setActivationPolicy\(\.accessory/);
 assert.match(app,/if !CommandLine.arguments.contains\("--background"\)/);
 assert.match(app,/applicationShouldHandleReopen/);assert.match(app,/applicationDidBecomeActive/);
 assert.match(app,/deminiaturize/);assert.match(app,/applicationShouldTerminateAfterLastWindowClosed[^\n]+false/);
});
