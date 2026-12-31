import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('five physical switches wake a parked Sense before command routing, including completed pulses',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-physical-wake-'));
 const root=new URL('../receiver/Sources/',import.meta.url).pathname;
 const extract=(file,from,to)=>{
   const src=readFileSync(root+file,'utf8'),start=src.indexOf(from),end=src.indexOf(to,start);
   assert(start>=0 && end>start);return src.slice(start,end);
 };
 const code=`import Foundation
${extract('WandSenseProtocol.swift','enum WandSenseControlRoles','// END GENERATED SENSE CONTROL ROLES')}
${extract('WandPointerControl.swift','struct WandDeskSleep','final class WandReviewGesture')}
struct Info {var update=Update();struct Update {var firmwareNumber=27}}
func log(_ args:Any...){}
final class Harness {
 struct Link {func send(_ cmd:String) {}}
 var senseLink:Link?
 struct Layout {
  let mouse="D4"
  func checkInputs()->[(pin:String,label:String,rest:Int)] {
    [("D4","Mouse",0),("D10","Touch",0),("D1","Left",1),("D0","Right",1)]
  }
 }
 struct Router {var layout:Layout?, firmware=0}
 var senseRoleRouter=Router()
 ${extract('WandReceiverActions.swift','    var flexibleWiring:Bool','    private var setupPauseReason')}
 var senseInfo:Info?=Info(),deskSleep=WandDeskSleep(),standbyResume:Bool?
 var senseLatestInput:(text:String,time:Double)?,buttonCheck=WandButtonCheck()
 struct Recorder {var isRecording=false}
 var recording=Recorder()
 enum Stage {case refresh}
 var wiringStage:Stage?,wiringSaveID:String?
 func beginWiringChallenge(_ id:String){preconditionFailure("Not saving")}
 var deskInputsAtRest=false,checksCancelled=0
 struct Rest {var parked=false}
 var restDetection=Rest(),parkedInterrupt:Bool?
 func cancelDeskCalibration(whileParked:Bool){checksCancelled+=1;parkedInterrupt=whileParked}
 var commands=[String]()
 func queue(_ js:String){commands.append(js)}
 func restoreAfterButtonCheck(){}
 func status(){}
 ${extract('WandReceiverActions.swift','    func physicalSwitchActivity','    func finishButtonCheck')}
 func park(){
  restDetection.parked=true
  for i in 0...301 {_=deskSleep.sample(parked:true,buttons:false,now:Double(i))}
  precondition(deskSleep.sleeping)
 }
}
for pin in ["D0","D2","D6","D8","D9","D4","D7","D5"] {
 let h=Harness()
 h.observeButtonCheck("in "+pin+"=1:2",at:0);h.park()
 h.observeButtonCheck("in "+pin+"=1:2",at:302)
 precondition(h.deskSleep.sleeping && h.commands.isEmpty)
 h.observeButtonCheck("in "+pin+"=1:4",at:303)
 let physical = !(["D4","D7","D5"].contains(pin))
 precondition(h.deskSleep.sleeping != physical)
 h.observeButtonCheck("in "+pin+"=0:5",at:304)
 precondition(h.commands.count==(physical ? 1:0))
 precondition(!h.deskInputsAtRest && h.checksCancelled>0 && h.parkedInterrupt==true)
 h.restDetection.parked=false
 h.observeButtonCheck("in "+pin+"=1:6",at:305)
 precondition(h.parkedInterrupt==false)
}
for pin in ["D0","D1","D4","D10","D7"] {
 let rig=Harness();rig.senseInfo?.update.firmwareNumber=31
 rig.senseRoleRouter.firmware=31
 let idle="in D4=0:0 D10=0:0 D1=1:0 D0=1:0 D7=0:0"
 rig.observeButtonCheck(idle,at:0);precondition(!rig.deskInputsAtRest)
 rig.senseRoleRouter.layout=Harness.Layout()
 rig.observeButtonCheck(idle,at:1);precondition(rig.deskInputsAtRest)
 rig.park()
 let rest=["D0","D1"].contains(pin) ? 1:0
 rig.observeButtonCheck(idle.replacingOccurrences(of:pin+"="+String(rest)+":0",with:pin+"="+String(1-rest)+":1"),at:303)
 precondition(rig.deskSleep.sleeping == (pin=="D10" || pin=="D7"))
 precondition(rig.deskInputsAtRest == (pin=="D7"))
}
// Run the same input gate as calibration and the native button check.
let current="in D2=0:0 D0=0:0 D8=1:0 D6=1:0 D7=1:0 D9=1:0 t0=0"
for input in WandSenseControlRoles.checkInputs(firmware:28) {
 let rig=Harness();rig.senseInfo?.update.firmwareNumber=28
 rig.observeButtonCheck(current,at:0);precondition(rig.deskInputsAtRest)
 rig.park();rig.observeButtonCheck(current,at:302);precondition(rig.deskSleep.sleeping)
 let down=current.replacingOccurrences(of:input.pin+"="+String(input.rest)+":0",with:input.pin+"="+String(1-input.rest)+":1")
 rig.observeButtonCheck(down,at:303)
 precondition(!rig.deskInputsAtRest && rig.deskSleep.sleeping == (input.pin=="D0"))
}
let idle="in D0=1:0 D4=0:0 D6=1:0 D8=1:0 D9=1:0 D2=1:0"
let required=WandSenseControlRoles.checkInputs(firmware:27)
precondition(Set(required.map{$0.pin})==Set(["D0","D2","D4","D6","D8","D9"]))
for suffix in [""," D7=1:0"," D7=0:8"] {
 let rig=Harness()
 rig.observeButtonCheck(idle+suffix,at:0)
 precondition(rig.deskInputsAtRest && rig.checksCancelled==0)
 for input in required {
  let field=input.pin+"="+String(input.rest)+":0"
  for replacement in ["",field+" "+field,input.pin+"=x:0",input.pin+"="+String(1-input.rest)+":1"] {
   rig.observeButtonCheck(idle.replacingOccurrences(of:field,with:replacement)+suffix,at:1)
   precondition(!rig.deskInputsAtRest)
  }
 }
 rig.observeButtonCheck(idle+suffix,at:2)
 precondition(rig.deskInputsAtRest)
}
let legacy=Harness();legacy.senseInfo?.update.firmwareNumber=26
legacy.observeButtonCheck(idle+" D7=1:0",at:0);precondition(!legacy.deskInputsAtRest)
legacy.observeButtonCheck(idle+" D7=0:1",at:1);precondition(legacy.deskInputsAtRest)
let h=Harness();h.park();h.senseInfo?.update.firmwareNumber=19
h.observeButtonCheck("in D6=0:1",at:302);precondition(h.deskSleep.sleeping)
h.observeButtonCheck("in D5=0:1",at:303);precondition(!h.deskSleep.sleeping)
precondition(!WandButtonCheck.wakeActivity("in D6=1:0",previous:"in D6=1:76",switches:["D6"]))
precondition(WandButtonCheck.wakeActivity("in D6=1:0",previous:"in D6=1:4294967294",switches:["D6"]))
`;
 try {
  writeFileSync(join(dir,'main.swift'),code);
  const build=spawnSync('swiftc',[root+'WandActionPause.swift',root+'WandRunLoop.swift',join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
