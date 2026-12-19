import Foundation

for number in [17,18,20,21,27] { precondition(WandSenseSpeechButtons.bottomRightPin(firmwareNumber:number) == .d6) }
precondition(WandSenseSpeechButtons.bottomRightPin(firmwareNumber:19) == .d5)

func report(_ high: Bool, _ count: UInt32) -> String { "in D0=1:0 D4=0:0 D6=\(high ? 1 : 0):\(count) D7=0:0 D9=1:0 D2=1:0" }
var key = WandSenseSpeechButtons(hasBottomRightKey:true)
precondition(key.observe(report(false,7),at:0).isEmpty)
precondition(key.observe(report(false,7),at:0.1).isEmpty)
precondition(key.observe(report(true,8),at:0.2).isEmpty, "a held startup key must release first")
precondition(key.observe(report(false,9),at:0.3) == [true])
precondition(key.observe(report(false,9),at:0.4).isEmpty, "heartbeat is not another press")
precondition(key.observe(report(true,10),at:0.5) == [false])
precondition(key.observe(report(true,12),at:0.6) == [true,false], "one coalesced short tap")
precondition(key.observe(report(true,14),at:1).isEmpty, "no stale tap replay")
precondition(key.observe(report(true,18),at:1.1).isEmpty, "multiple missed taps are not replayed")
precondition(key.observe("in D6=0:19 D6=0:19",at:1.2).isEmpty)
precondition(key.observe("in D6=2:19",at:1.2).isEmpty)
precondition(key.observe("in D6=0:no",at:1.2).isEmpty)
precondition(key.observe(report(false,17),at:1.2).isEmpty, "old counter rejected")
precondition(key.observe(report(false,20),at:1.2).isEmpty, "invalid counter parity rejected")
precondition(key.observe(report(false,19),at:1.2) == [true])
precondition(!key.hasWireSpeech)
precondition(key.wire(down:true).isEmpty, "D9 must not trigger current D6 layout")
precondition(key.observe(report(true,20),at:1.3) == [false], "D9 cannot hold D6's action")
precondition(key.wire(down:false).isEmpty)
precondition(key.wire(down:true).isEmpty)
precondition(key.observe(report(false,21),at:1.4) == [true])
precondition(key.wire(down:false).isEmpty)
precondition(key.observe(report(true,22),at:1.5) == [false])
var legacy = WandSenseSpeechButtons()
precondition(legacy.observe(report(true,0),at:0).isEmpty)
precondition(legacy.observe(report(false,1),at:0.1).isEmpty, "older firmware D6 may be a resting contact")
precondition(legacy.wire(down:true) == [true] && legacy.wire(down:false) == [false])
var wrap = WandSenseSpeechButtons(hasBottomRightKey:true)
precondition(wrap.observe(report(true,UInt32.max),at:0).isEmpty)
precondition(wrap.observe(report(false,0),at:0.1) == [true])
precondition(wrap.observe(report(true,1),at:0.2) == [false])
print("PASS: D6 baseline, short taps, holds, coalesced taps, stale/invalid reports, wrap and D6-only ownership")

// The real transport builds the established Agent Flow action; its socket seam
// intercepts every packet. This fixture never starts or stops a recording.
let transport = WandControlTransport()
var packets = [[String:Any]]()
transport.deliver = { packet,_,_ in packets.append(packet); return true }
var mapped = WandSenseSpeechButtons(hasBottomRightKey:true)
_ = mapped.observe(report(true,0),at:0)
for edge in mapped.observe(report(false,1),at:0.1) { precondition(transport.speech(down:edge)) }
for edge in mapped.observe(report(true,2),at:0.2) { precondition(transport.speech(down:edge)) }
precondition(packets.map{$0["phase"] as! String} == ["down","up"])
precondition(packets.allSatisfy{$0["action"] as? String == "primaryRecordingMouse" && $0["source"] as? String == "wand"})
transport.suspended = true
for edge in mapped.observe(report(false,3),at:0.3) { precondition(!transport.speech(down:edge)) }
precondition(packets.count == 2, "debug pause cannot contact Agent Flow")
print("PASS: existing Agent Flow down/up command and suspended transport, without real input")

// The new soldering assignment uses D5; old D6 reports cannot impersonate it.
var moved = WandSenseSpeechButtons(hasBottomRightKey:true,bottomRightPin:.d5)
func movedReport(_ high:Bool,_ count:UInt32)->String {report(high,count).replacingOccurrences(of:"D6=",with:"D5=")}
precondition(moved.observe(report(true,0),at:0).isEmpty)
precondition(moved.observe(report(false,1),at:0.1).isEmpty)
precondition(moved.observe(movedReport(true,0),at:0.2).isEmpty)
precondition(moved.observe(movedReport(false,1),at:0.3) == [true])
precondition(moved.wire(down:true).isEmpty)
precondition(moved.observe(movedReport(true,2),at:0.4).isEmpty)
precondition(moved.wire(down:false) == [false])
precondition(moved.observe(movedReport(true,4),at:0.5) == [true,false])
print("PASS: D5 assignment, D6 isolation and unchanged shared speech ownership")

// A single source routes the complete role, before JavaScript controls.
for firmware in [17,18,19,20,25,27] {
 var roles=WandSenseRoleRouter(firmware:firmware,swapped:true)
 precondition(roles.speechPin == "D2" && roles.hudPin == (firmware == 19 ? "D5":"D6"))
 precondition(roles.frame(0) == 0)
 precondition(roles.frame(WandSenseButtons.speechButton) == 0, "D9 is not Agent Flow")
 precondition(roles.frame(WandSenseButtons.hudButton) == WandSenseButtons.speechButton, "D2 is Agent Flow")
 _=roles.frame(0)
 let pin=roles.hudPin!
 precondition(roles.observe("in \(pin)=1:0",at:1).isEmpty)
 precondition(roles.observe("in \(pin)=0:1",at:1.1) == [WandSenseButtons.hudButton])
 precondition(roles.frame(WandSenseButtons.mouseButton) == 3, "HUD and mouse remain independent")
 precondition(roles.observe("in \(pin)=1:2",at:1.2) == [1])
}
var old=WandSenseRoleRouter(firmware:16)
precondition(old.frame(7) == 7, "legacy three-button controls stay unchanged")
print("PASS: canonical role swap, legacy D5 electrical identity, D9 exclusion and independent mouse")

// The current app shortcut has its own counter, including in a swapped layout.
for swapped in [false,true] {
 var r=WandSenseRoleRouter(firmware:27,swapped:swapped)
 precondition(!r.appHUDPress("in D8=0:1",at:0))
 precondition(!r.appHUDPress("in D8=1:2",at:0.01))
 precondition(r.appHUDPress("in D8=0:3",at:0.02))
 precondition(!r.appHUDPress("in D8=0:3",at:0.03))
 precondition(!r.appHUDPress("in D8=1:4",at:0.04))
 precondition(r.appHUDPress("in D8=1:6",at:0.05))
 precondition(!r.appHUDPress("in D8=1:8",at:8))
 precondition(!r.appHUDPress("in D8=0:9 D8=0:9",at:8.01))
 _=r.frame(WandSenseButtons.mouseButton)
 precondition(!r.appHUDPress("in D8=0:9",at:8.02))
 _=r.frame(0)
 precondition(!r.appHUDPress("in D8=1:10",at:8.03))
}
var originalLayout=WandSenseRoleRouter(firmware:14)
precondition(!originalLayout.appHUDPress("in D8=1:0",at:0))
precondition(!originalLayout.appHUDPress("in D8=0:1",at:0.01))

// The new loom moves all six signals. Verify both bottom-key assignments
// without dispatching a recording or invoking a real screenshot.
for number in [28,100] {
 for swapped in [false,true] {
    var r=WandSenseRoleRouter(firmware:number,swapped:swapped)
    precondition(r.speechPin == (swapped ? "D7":"D9") && r.hudPin == (swapped ? "D9":"D7"))
    precondition(r.frame(1)==1 && !r.circleDown)
    precondition(r.frame(4)==0 && r.circleDown)
    precondition(r.frame(2)==(swapped ? 4:2) && !r.circleDown)
    precondition(r.frame(0)==0)
    let idle="in D2=0:0 D0=0:0 D8=1:0 D6=1:0 D7=1:0 D9=1:0 t0=0"
    precondition(r.observe(idle,at:0).isEmpty && !r.appHUDPress(idle,at:0))
    let app=idle.replacingOccurrences(of:"D6=1:0",with:"D6=0:1")
    precondition(r.observe(app,at:0.1).isEmpty && r.appHUDPress(app,at:0.1))
    precondition(!r.appHUDPress(app,at:0.11))
    precondition(r.observe("in D9=0:1",at:0.2)==[swapped ? 2:4])
    precondition(r.observe("in D9=1:2",at:0.3)==[0])
 }
}
var pad=WandPointerInputPolicy()
pad.requiresTouch=true
precondition(pad.observe("in D4=1:1 t4=9",at:0) && pad.allowsPointer(at:0))
pad.touchPin=WandSenseControlRoles.directTouch
precondition(!pad.allowsPointer(at:0) && !pad.observe("in D4=1:2 t4=10",at:0.1))
precondition(pad.observe("in D0=0:0 D2=1:1 t0=52",at:0.2) && !pad.allowsPointer(at:0.2))
precondition(pad.observe("in D0=1:1 D2=0:2 t0=78",at:0.3) && pad.allowsPointer(at:0.3))
precondition(pad.touchEdgeTime == 0.026)
precondition(pad.observe("in D0=0:2 D2=0:2 t0=118",at:0.4) && !pad.allowsPointer(at:0.4))
