// Inert experiment configuration and native checkbox-action checks; no window or live input.
import Cocoa
let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: folder) }
let url=folder.appendingPathComponent("experiment.json")
func config(_ rate:Int) throws {
 try JSONSerialization.data(withJSONObject:["version":1,"visible":false,"label":"Refresh rate","sensorHz":rate]).write(to:url,options:.atomic)
}
let experiment=WandExperiment(url:url)
var sent:[String]=[]
func tick(_ t:Double,_ allowed:Bool=true) { experiment.tick(now:t,maySend:allowed,send:{sent.append($0)}) }
try config(6660)
experiment.connection(hz:104,supportsRateControl:false,now:0)
tick(1);precondition(sent.isEmpty,"legacy firmware never receives a new command")
experiment.connection(hz:104,supportsRateControl:true,now:1)
tick(2,false);precondition(sent.isEmpty,"firmware updates gate rate control")
tick(3);precondition(sent==["R6660"])
precondition(experiment.status["sensorHz"] as? Int==104,"requested rate is not readback")
experiment.reply("rate hz=6660 mode=2 ok=1")
tick(4);precondition(sent.count==1 && experiment.status["sensorHz"] as? Int==6660)
experiment.received(readings:3);experiment.received(readings:2);experiment.postedPointerEvent()
tick(5)
precondition(experiment.status["readingsPerSecond"] as? Double==5)
precondition(experiment.status["reportsPerSecond"] as? Double==2)
precondition(experiment.status["pointerEventsPerSecond"] as? Double==1)
try config(104);tick(6);precondition(sent.last=="R104","revert uses the same verified command")
experiment.reply("rate hz=6660 mode=2 ok=0");tick(20)
precondition(sent.count==2 && experiment.status["rejected"] as? Bool==true)
experiment.disconnected(now:21);tick(22);precondition(sent.count==2)
experiment.connection(hz:104,supportsRateControl:true,now:23);tick(24)
precondition(sent.count==2,"baseline reconnect needs no rate command")
try config(833);tick(25);tick(26);tick(27);tick(29);tick(31)
precondition(sent.suffix(3)==["R833","R833","R833"] && sent.count==5,"missing ACKs have bounded retries")
precondition(WandExperimentConfiguration.parse(Data(#"{"version":true,"visible":false,"label":"x"}"#.utf8))==nil)
precondition(WandExperimentConfiguration.parse(Data(#"{"version":1,"visible":1,"label":"x"}"#.utf8))==nil)
print("PASS: reversible rate control, readback, bounded retry and independent counters; no window or input")

// Click-mode requests preserve the already settled416Hz setting. The panel and
// status distinguish the requested mode from the native mode applied at idle.
var changed=0;experiment.onChange={changed+=1}
try JSONSerialization.data(withJSONObject:["version":1,"visible":false,"label":"Tap to click","sensorHz":416,"manualClick":true]).write(to:url,options:.atomic)
experiment.connection(hz:416,supportsRateControl:true,now:32);let sentBefore=sent.count;tick(33)
precondition(experiment.manualClick && changed==1 && sent.count==sentBefore,"click experiment never changes416Hz")
precondition(experiment.status["manualClickDesired"] as? Bool==true && experiment.status["manualClickApplied"] as? Bool==false,"requested mode stays pending until native input is idle")
experiment.setManualClickSupport(true,reason:"Use Control V2 or V3 for Tap to click")
experiment.setAppliedManualClick(true)
precondition(experiment.status["manualClick"] as? Bool==true,"active status reflects actual native mode")
try JSONSerialization.data(withJSONObject:["version":1,"visible":false,"label":"Tap to click","sensorHz":416,"manualClick":false]).write(to:url,options:.atomic);tick(34)
precondition(!experiment.manualClick && changed==2 && sent.count==sentBefore)
precondition(WandExperimentConfiguration.parse(Data(#"{"version":1,"visible":false,"label":"x","manualClick":1}"#.utf8))==nil)
print("PASS: manual click desired/applied state is reversible and preserves416Hz")

// Send the real Cocoa checkbox action to the real production target. Keeping the
// private configuration invisible makes this a window-free test, never a click
// on Ethan's live panel or a change to his settings.
let application=NSApplication.shared;_=application.setActivationPolicy(.prohibited)
let checkbox=NSButton(checkboxWithTitle:"Enable experiment",target:experiment,action:NSSelectorFromString("toggleManualClick:"))
checkbox.state = .off;checkbox.performClick(nil)
precondition(experiment.manualClick && changed==3,"the actual checkbox action enables the requested experiment")
var stored=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as? [String:Any]
precondition(stored?["manualClick"] as? Bool==true && stored?["sensorHz"] as? Int==416,"checkbox persists only click mode and preserves416Hz")
checkbox.performClick(nil)
precondition(!experiment.manualClick && changed==4,"the actual checkbox action disables the request")
stored=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as? [String:Any]
precondition(stored?["manualClick"] as? Bool==false && stored?["sensorHz"] as? Int==416)
print("PASS: actual native checkbox action persists reversible mode without window or input")

// The panel's animated background: one finite motif per state, untouched by a
// repeated housekeeping render, and still under Reduce Motion.
let look=WandExperimentBackdrop()
let lookSize=CGSize(width:570,height:184)
for state in [WandExperimentBackdrop.State.tapping,.automatic,.changing,.offline] {
 look.show(state,size:lookSize,scale:2,reduceMotion:false)
 let rings=look.rings
 precondition(look.state==state && look.layer.masksToBounds && !rings.isEmpty)
 for ring in rings {
  let keys=ring.animationKeys() ?? []
  precondition(!keys.isEmpty && ring.contentsScale==2)
  for key in keys {
   let motion=ring.animation(forKey:key)!
   precondition(motion.repeatCount==WandExperimentBackdrop.beats && motion.duration<=6)
  }
 }
 look.show(state,size:lookSize,scale:2,reduceMotion:false)
 precondition(zip(rings,look.rings).allSatisfy{$0===$1},"the same state never rebuilds or restarts")
 // The user can switch Reduce Motion on while this panel is open.
 look.show(state,size:lookSize,scale:2,reduceMotion:true)
 precondition(look.rings.allSatisfy{$0.animationKeys()==nil && $0.opacity>0})
 look.stop()
}
print("PASS: experiment background is finite, stable and still under Reduce Motion")

// Real controller requests stay separate from firmware confirmation.
let compareURL=folder.appendingPathComponent("compare.json")
let sourceData=try JSONSerialization.data(withJSONObject:["version":1,"visible":false,"label":"Existing settings","manualClick":true,"sensorHz":416])
try sourceData.write(to:compareURL)
let trial=WandExperiment(url:compareURL)
trial.connection(hz:416,supportsRateControl:true,now:0)
var requests=[String]()
func poll(_ t:Double,_ ok:Bool=true){trial.tick(now:t,maySend:ok,send:{requests.append($0)})}
poll(1);trial.setRateTrial(208);poll(2,false);precondition(requests.isEmpty)
poll(3);precondition(requests==["R208"] && trial.status["sensorHz"] as? Int==416)
trial.reply("rate hz=208 mode=2 ok=1");poll(4)
precondition(trial.status["rateState"] as? String=="confirmed" && trial.status["sensorHz"] as? Int==208)
trial.setRateTrial(104);poll(5);trial.setRateTrial(nil)
trial.reply("rate hz=104 mode=2 ok=1");poll(6)
precondition(requests==["R208","R104","R416"])
trial.reply("rate hz=416 mode=2 ok=1");poll(7)
trial.setRateTrial(169);poll(8);precondition(requests.count==3 && trial.manualClick)
trial.setRateTrial(104);poll(9);trial.reply("rate hz=416 mode=2 ok=0");poll(12)
precondition(requests.count==4 && trial.status["rateState"] as? String=="rejected")
trial.disconnected(now:13);poll(14)
trial.connection(hz:416,supportsRateControl:true,now:15);poll(16)
precondition(requests.count==5 && requests.last=="R104")
trial.setRateTrial(nil);trial.reply("rate hz=104 mode=2 ok=1");poll(17)
let finalData=try Data(contentsOf:compareURL)
precondition(requests.last=="R416" && sourceData==finalData)
var history=WandRateComparison()
func sample(_ t:Int,_ hz:Int,_ mv:Int,_ allowed:Bool=true,readings:Int?=nil) {
 history.tick(now:Double(t),wall:Double(100+t),hz:hz,readings:Double(readings ?? hz),measured:Double(t/10*10),mV:mv,eligible:allowed)
}
for t in 0...39 {sample(t,416,[3803,3800,3796,3799][t/10])}
precondition(history.totals[416]?.seconds==39 && history.totals[416]?.compared==20 && history.totals[416]?.drop==1,"voltage can rebound")
for t in 40...49 {sample(t,208,3750)}
sample(50,208,3749,false)
for t in 51...60 {sample(t,208,3748)}
sample(61,208,3748,readings:2)
sample(70,208,3747)
sample(800,208,3400)
precondition(history.totals[208]?.compared==0 && history.totals[208]?.seconds==18,"no mixed-rate, paused, stale or sleeping time")
for t in 801...830 {sample(t,104,3390)}
precondition(history.totals[104]?.seconds==29 && history.totals[104]?.compared==0,"empty-pack voltage excluded from comparison")
history.interrupt()
let file=folder.appendingPathComponent("totals.json")
try WandRateComparison.save(history.totals,to:file)
var restored=WandRateComparison()
restored.restore(try WandRateComparison.load(file))
precondition(restored.totals==history.totals && restored.rows.count==3)
try Data("invalid".utf8).write(to:file)
precondition((try? WandRateComparison.load(file))==nil)
print("PASS: session rates, reset, firmware acknowledgement and comparable battery time")
