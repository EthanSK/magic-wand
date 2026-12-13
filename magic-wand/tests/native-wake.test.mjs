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
 var senseInfo:Info?=Info(),deskSleep=WandDeskSleep(),standbyResume:Bool?
 var senseLatestInput:(text:String,time:Double)?,buttonCheck=WandButtonCheck()
 var deskInputsAtRest=false,checksCancelled=0
 struct Rest {var parked=false}
 var restDetection=Rest(),parkedInterrupt:Bool?
 func cancelDeskCalibration(whileParked:Bool){checksCancelled+=1;parkedInterrupt=whileParked}
 var commands=[String]()
 func queue(_ js:String){commands.append(js)}
 func restoreAfterButtonCheck(){}
 func status(){}
 ${extract('WandReceiverActions.swift','    func observeButtonCheck','    func finishButtonCheck')}
 func park(){
  restDetection.parked=true
  for i in 0...61 {_=deskSleep.sample(parked:true,buttons:false,now:Double(i))}
  precondition(deskSleep.sleeping)
 }
}
for pin in ["D0","D2","D6","D8","D9","D4","D7","D5"] {
 let h=Harness()
 h.observeButtonCheck("in "+pin+"=1:2",at:0);h.park()
 h.observeButtonCheck("in "+pin+"=1:2",at:62)
 precondition(h.deskSleep.sleeping && h.commands.isEmpty)
 h.observeButtonCheck("in "+pin+"=1:4",at:63)
 let physical = !(["D4","D7","D5"].contains(pin))
 precondition(h.deskSleep.sleeping != physical)
 h.observeButtonCheck("in "+pin+"=0:5",at:64)
 precondition(h.commands.count==(physical ? 1:0))
 precondition(!h.deskInputsAtRest && h.checksCancelled>0 && h.parkedInterrupt==true)
 h.restDetection.parked=false
 h.observeButtonCheck("in "+pin+"=1:6",at:65)
 precondition(h.parkedInterrupt==false)
}
let h=Harness();h.park();h.senseInfo?.update.firmwareNumber=19
h.observeButtonCheck("in D6=0:1",at:62);precondition(h.deskSleep.sleeping)
h.observeButtonCheck("in D5=0:1",at:63);precondition(!h.deskSleep.sleeping)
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
