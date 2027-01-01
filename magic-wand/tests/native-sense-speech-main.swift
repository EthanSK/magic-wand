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

// Agent Flow owns the recording. Cancelling a Wand session between two
// taps must not send a stop, a duplicate up, or a cancel for a released key.
do {
    let port=WandControlTransport()
    var phases=[String]()
    port.deliver = { packet,_,_ in
        if packet["action"] as? String == "primaryRecordingMouse" {phases.append(packet["phase"] as! String)}
        return true
    }
    precondition(port.speech(down:true) && port.speechPressed)
    precondition(port.speech(down:false) && !port.speechPressed)
    port.cancel()
    precondition(port.speech(down:false))
    precondition(phases==["down","up"])
    precondition(port.speech(down:true) && port.speech(down:false))
    precondition(phases==["down","up","down","up"])
    precondition(port.speech(down:true))
    port.cancel()
    precondition(!port.speechPressed && phases.suffix(2)==["down","cancel"])
    port.deliver = { _,_,_ in false }
    precondition(!port.speech(down:true) && !port.speechPressed)
}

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
 precondition(r.appHUDSteps("in D8=0:1",at:0).isEmpty)
 precondition(r.appHUDSteps("in D8=1:2",at:0.01).isEmpty)
 precondition(r.appHUDSteps("in D8=0:3",at:0.02)==[2])
 precondition(r.appHUDSteps("in D8=0:3",at:0.03).isEmpty)
 precondition(r.appHUDSteps("in D8=1:4",at:0.04)==[0])
 precondition(r.appHUDSteps("in D8=1:6",at:0.05)==[2,0])
 precondition(r.appHUDSteps("in D8=1:8",at:8).isEmpty)
 precondition(r.appHUDSteps("in D8=0:9 D8=0:9",at:8.01).isEmpty)
 _=r.frame(WandSenseButtons.mouseButton)
 precondition(r.appHUDSteps("in D8=0:9",at:8.02).isEmpty)
 _=r.frame(0)
 precondition(r.appHUDSteps("in D8=1:10",at:8.03).isEmpty)
}
var originalLayout=WandSenseRoleRouter(firmware:14)
precondition(originalLayout.appHUDSteps("in D8=1:0",at:0).isEmpty)
precondition(originalLayout.appHUDSteps("in D8=0:1",at:0.01).isEmpty)

// The new loom moves all six signals. Verify both bottom-key assignments
// without dispatching a recording or invoking a real screenshot.
for number in [28] {
 for swapped in [false,true] {
    var r=WandSenseRoleRouter(firmware:number,swapped:swapped)
    precondition(r.speechPin == (swapped ? "D7":"D9") && r.hudPin == (swapped ? "D9":"D7"))
    precondition(r.frame(1)==1 && !r.circleDown)
    precondition(r.frame(4)==0 && r.circleDown)
    precondition(r.frame(2)==(swapped ? 4:2) && !r.circleDown)
    precondition(r.frame(0)==0)
    let idle="in D2=0:0 D0=0:0 D8=1:0 D6=1:0 D7=1:0 D9=1:0 t0=0"
    precondition(r.observe(idle,at:0).isEmpty && r.appHUDSteps(idle,at:0).isEmpty)
    let app=idle.replacingOccurrences(of:"D6=1:0",with:"D6=0:1")
    precondition(r.observe(app,at:0.1).isEmpty && r.appHUDSteps(app,at:0.1)==[2])
    precondition(r.appHUDSteps(app,at:0.11).isEmpty && r.frame(0)==2 && r.lastHUDWasApp)
    precondition(r.appHUDSteps("in D6=1:2",at:0.12)==[0])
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

// Ethan's six-input check. Both corner pairs were reversed on a board with
// the same firmware. Never replay its original frame aliases. — GPT-6.3 Astra
do {
 let keys=["bottom-left":"D9","top-left":"D6","top-right":"D8","bottom-right":"D7"]
 let layout=WandSenseKeyLayout(firmware:28,positions:keys)!
 let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
 try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
 defer {try? FileManager.default.removeItem(at:root)}
 let device="0123456789abcdef"
 let url=root.appendingPathComponent("key-layout-\(device)-28.json")
 try JSONEncoder().encode(keys).write(to:url)
 precondition(WandSenseKeyLayout.read(in:root,board:device,firmware:28)?.positions==keys)
 precondition(WandSenseKeyLayout.read(in:root,board:"fedcba9876543210",firmware:28)==nil)
 precondition(WandSenseKeyLayout.read(in:root,board:device,firmware:29)==nil)
 precondition(WandSenseKeyLayout(firmware:27,positions:keys)==nil)
 for wrong in ["D9","D0","D2","D1",""] {
    var invalid=keys;invalid["top-left"]=wrong
    precondition(WandSenseKeyLayout(firmware:28,positions:invalid)==nil)
 }
 let labels=Dictionary(uniqueKeysWithValues:layout.checkInputs().map {($0.label,$0.pin)})
 precondition(labels==["Bottom Left":"D9","Top Left":"D6","Top Right":"D8","Bottom Right":"D7","Mouse button":"D2","Touch pad":"D0"])
 for swapped in [false,true] {
    var router=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:layout)
    precondition(router.hudPin==(swapped ? "D7":"D9") && router.speechPin==(swapped ? "D9":"D7"))
    precondition(router.frame(7)==1 && router.frame(6)==0 && !router.circleDown)
    let idle="in D0=0:0 D2=0:0 D9=1:0 D6=1:0 D8=1:0 D7=1:0"
    precondition(router.keySteps(idle,at:1).isEmpty)
    for (position,pin) in keys {
        let down="in \(pin)=0:1"
        let steps=router.keySteps(down,at:1.01)
        precondition(steps.count==1 && steps[0].light==position)
        precondition(steps[0].app==(position=="top-right") && steps[0].circle==(position=="top-left"))
        let expected=pin==router.hudPin || position=="top-right" ? 2 : pin==router.speechPin ? 4:0
        if expected==2 {precondition(router.lastHUDWasApp==(position=="top-right"))}
        precondition(steps[0].mask==expected && router.frame(6)==expected)
        precondition(router.keySteps(down,at:1.011).isEmpty)
        precondition(router.observe(down,at:1.012).isEmpty && router.appHUDSteps(down,at:1.012).isEmpty)
        let up=router.keySteps("in \(pin)=1:2",at:1.02)
        precondition(up.count==1 && up[0].mask==0 && !up[0].app && !up[0].circle && up[0].light.isEmpty)
    }
    precondition(router.keySteps("in D7=1:4",at:1.03).map(\.mask)==[swapped ? 2:4,0])
    precondition(router.keySteps("in D9=1:4",at:8).isEmpty)
    precondition(router.keySteps("in D8=0:3 D9=0:5",at:8.1).first?.app==false)
    var fresh=WandSenseRoleRouter(firmware:28,layout:layout)
    precondition(fresh.keySteps("in D7=0:5",at:0).isEmpty)
    precondition(fresh.keySteps("in D7=1:6",at:0.2).isEmpty && fresh.frame(2)==0)
 }
}

// The mouse must already be down. The two lower keys borrow the opposite
// upper positions and return to normal only after the whole gesture ends.
for swapped in [true,false] {
    for mouseFirstUp in [true,false] {
        for (pin,app) in [("D9",true),("D7",false)] {
            let pins=["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]
            var r=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:WandSenseKeyLayout(firmware:28,positions:pins)!)
            precondition(r.keySteps("in D9=1:0 D7=1:0 D8=1:0 D6=1:0",at:0).isEmpty)
            precondition(r.frame(1,at:0,allowShortcut:true)==1)
            let k=r.keySteps("in \(pin)=0:1",at:0.05)
            precondition(k.count==1 && k[0].cancelMouse && k[0].app==app && k[0].circle != app)
            precondition(k[0].mask == (app ? 2:0) && r.lastHUDWasApp==app)
            precondition(r.frame(7)==k[0].mask && r.keySteps("in \(pin)=0:1",at:0.06).isEmpty)
            if mouseFirstUp {precondition(r.frame(0)==k[0].mask && r.circleDown != app)}
            let up=r.keySteps("in \(pin)=1:2",at:0.08)
            precondition(up.count==1 && up[0].mask==0 && !up[0].circle && !up[0].cancelMouse)
            if !mouseFirstUp {precondition(r.frame(1)==0)}
            precondition(r.frame(0)==0 && !r.mouseClaimed && !r.hasHeldControls)
            let ordinary=r.keySteps("in \(pin)=0:3",at:0.2)[0]
            precondition(!ordinary.cancelMouse && !ordinary.app && !ordinary.circle)
            precondition(ordinary.mask == ((app != swapped) ? 2:4))
            precondition(r.frame(1)==ordinary.mask|1 && !r.mouseClaimed)
        }
    }
}

for swapped in [true,false] {
    let pins=["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]
    func fresh()->WandSenseRoleRouter {
        var r=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:WandSenseKeyLayout(firmware:28,positions:pins)!)
        _=r.keySteps("in D9=1:0 D7=1:0 D8=1:0 D6=1:0",at:0)
        return r
    }
    for (pin,app) in [("D9",true),("D7",false)] {
        for enabled in [true,false] {
            for delay in [0.0,0.079,0.080,0.081,0.23,0.30,0.50,2.75] {
                for version in [0,1,2,3,4] {
                    for committed in [false,true] {
                        for mouseUp in [true,false] {
                            var r=fresh()
                            _=r.frame(1,at:1,allowShortcut:true,heldShortcuts:enabled)
                            _=r.frame(1,at:1+delay,allowShortcut:true,heldShortcuts:enabled)
                            let result=r.keySteps("in \(pin)=0:1",at:1+delay,allowReverse:true,
                                heldMouse:enabled,shortcutVersion:version,committed:committed)
                            let paired = !enabled || version==2 ? delay<=0.08 : version==1 || !committed
                            precondition(result.count==1 && result[0].cancelMouse==paired && r.mouseClaimed==paired)
                            precondition(result[0].app==(app && paired) && result[0].circle==(!app && paired))
                            if !paired {precondition(result[0].mask & 1 == 1)}
                            if mouseUp {_=r.frame(0,at:4)}
                            _=r.keySteps("in \(pin)=1:2",at:4.05)
                            precondition(r.frame(0,at:4.10)==0 && !r.mouseClaimed && !r.hasHeldControls)
                        }
                    }
                }
                for cancel in [true,false] {
                    var r=fresh()
                    _=r.frame(1,at:0,allowShortcut:true,heldShortcuts:true)
                    if cancel {r.cancelPendingShortcut()} else {_=r.frame(0,at:0.01)}
                    let separate=r.keySteps("in \(pin)=0:1",at:1+delay,heldMouse:true)
                    precondition(separate.count==1 && !r.mouseClaimed && !separate[0].cancelMouse)
                }
            }
        }
        for mouseUp in [true,false] {
            var r=fresh()
            let first=r.keySteps("in \(pin)=0:1",at:1,allowReverse:true)
            let stale=r.pendingSpeech
            precondition(first[0].mask == (app != swapped ? 2:0))
            precondition(r.frame(1,at:1.057,allowShortcut:true)==(app ? 2:0))
            precondition(r.mouseClaimed && r.circleDown != app && r.lastHUDWasApp==app)
            if let stale {precondition(r.commitSpeech(stale)==nil)}
            if mouseUp {_=r.frame(0)}
            precondition(r.keySteps("in \(pin)=1:2",at:1.15).map(\.mask)==[0])
            precondition(r.frame(0)==0 && !r.mouseClaimed)
        }
    }
    let pin=swapped ? "D9":"D7"
    for scenario in ["pause","tap","hold","late"] {
        var r=fresh()
        _=r.keySteps("in \(pin)=0:1",at:1,allowReverse:true)
        let token=r.pendingSpeech!
        if scenario=="pause" {r.cancelPendingShortcut();precondition(r.frame(0)==0)}
        if scenario=="late" {precondition(r.frame(1,at:1.09,allowShortcut:true)==1 && !r.mouseClaimed);_=r.frame(0)}
        if scenario=="hold" || scenario=="late" {precondition(r.commitSpeech(token)==4)}
        let up=r.keySteps("in \(pin)=1:2",at:1.2)
        precondition(up.map(\.mask)==(scenario=="tap" ? [4,0]:[0]))
        precondition(r.commitSpeech(token)==nil)
    }
}

// Only a new press in the parked HUD aliases the normal HUD key. The
// dismissal can run before physical release. No phantom click may follow.
do {
 let keys=["bottom-left":"D9","top-left":"D6","top-right":"D8","bottom-right":"D7"]
 let layout=WandSenseKeyLayout(firmware:28,positions:keys)!
 var r=WandSenseRoleRouter(firmware:28,layout:layout)
 let idle="in D0=0:0 D2=0:0 D9=1:0 D6=1:0 D8=1:0 D7=1:0"
 _=r.keySteps(idle,at:1)
 var policy=WandPointerInputPolicy()
 policy.requiresTouch=true
 func press(_ down:Bool)->Int {r.frame(down ? 1:0,parkedHUD:policy.usesStayOpenControls)}
 precondition(press(true)==1 && !r.mouseSteersHUD)
 policy.parkedHUD=true
 precondition(press(true)==1 && press(false)==0)
 policy.touchAfterRelease=false
 precondition(policy.allowsHUDMotion(held:false,requireTouch:false,at:1))
 precondition(press(true)==1 && !r.mouseSteersHUD)
 policy.touchAfterRelease=true
 precondition(press(true)==1 && press(false)==0)
 precondition(!policy.allowsHUDMotion(held:false,requireTouch:false,at:1))
 precondition(press(true)==2 && r.mouseSteersHUD)
 policy.touchAfterRelease=false
 precondition(press(true)==2 && press(false)==0 && !r.hasHeldControls)
 precondition(press(true)==1 && press(false)==0)
 precondition(policy.permitsPointer(hudOpen:true,operating:false,allowHeldPointer:false))
 for _ in 0..<2 {
    precondition(r.frame(1,parkedHUD:true)==2 && r.mouseSteersHUD && !r.mouseClaimed)
    precondition(r.frame(1,parkedHUD:false)==2 && r.frame(0)==0 && !r.hasHeldControls)
 }
 precondition(r.frame(1)==1 && r.frame(0)==0)
 precondition(r.frame(1,at:1.97,allowShortcut:true,parkedHUD:true)==2)
 let step=r.keySteps("in D9=0:1",at:2,allowShortcut:true)
 precondition(step.count==1 && step[0].mask==2 && step[0].app && step[0].cancelMouse)
 precondition(!r.mouseSteersHUD && r.mouseClaimed && r.frame(0)==2)
 precondition(r.keySteps("in D9=1:2",at:3).last?.mask==0)
 precondition(r.frame(1,at:3.97,allowShortcut:true,parkedHUD:true)==2)
 let shot=r.keySteps("in D7=0:1",at:4,allowShortcut:true)
 precondition(shot.last?.circle==true && shot.last?.mask==0)
 precondition(!r.mouseSteersHUD && r.mouseClaimed && r.frame(0)==0)
}

do {
 let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
 try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
 defer {try? FileManager.default.removeItem(at:root)}
 let id="0123456789abcdef", corners=["D6","D7","D8","D9"]
 let both=["bottom-left":"D9","bottom-right":"D7"]
 precondition(WandSenseKeyLayout(firmware:28,positions:both)==nil,"a truncated file must not switch modes")
 for left in corners {for right in corners where right != left {
    let lower=["bottom-left":left,"bottom-right":right]
    let layout=WandSenseKeyLayout(firmware:28,positions:lower,includeTop:false)!
    try layout.save(in:root,board:id)
    let loaded=WandSenseKeyLayout.read(in:root,board:id,firmware:28)!
    precondition(loaded.positions==lower && !loaded.usesTopKeys && loaded.checkInputs().count==4)
    precondition(Set(loaded.checkInputs().map(\.pin))==Set([left,right,"D2","D0"]))
    for swapped in [false,true] {for pin in [left,right] {
        var r=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:loaded)
        _=r.keySteps("in D9=1:0 D7=1:0 D8=1:0 D6=1:0",at:0)
        for unused in corners where unused != left && unused != right {
            precondition(r.keySteps("in \(unused)=0:1",at:0.1).isEmpty)
        }
        _=r.frame(1,at:1,allowShortcut:true)
        let chord=r.keySteps("in \(pin)=0:1",at:1.01)
        precondition(chord.count==1 && r.mouseClaimed && r.circleDown==(pin==right) && r.lastHUDWasApp==(pin==left))
        _=r.keySteps("in \(pin)=1:2",at:1.02)
        precondition(r.frame(0)==0 && !r.mouseClaimed)
    }}
 }}
 let full=WandSenseKeyLayout(firmware:28,positions:both.merging(["top-left":"D6","top-right":"D8"]){a,_ in a})!
 try full.save(in:root,board:id)
 precondition(WandSenseKeyLayout.read(in:root,board:id,firmware:28)?.usesTopKeys==true)
}

// Firmware 29 starts from the physical two-key grip. No personal file or
// manual swap is needed, and a four-key calibration can opt in. — GPT-6.3 Astra
do {
    let fields = "in D9=1:0 D7=1:0 D8=1:0 D6=1:0"
    let pair = ["bottom-left":"D9","bottom-right":"D7"]
    let four = pair.merging(["top-left":"D6","top-right":"D8"]) { a, _ in a }
    precondition(WandSenseRoleRouter(firmware:28).layout == nil)
    precondition(WandSenseRoleRouter(firmware:30).layout?.positions == pair)
    precondition(WandSenseRoleRouter(firmware:31).layout == nil && WandSenseRoleRouter(firmware:100).layout == nil)
    precondition(WandSenseSpeechButtons.bottomRightPin(firmwareNumber:29) == .d7)
    let older = WandSenseKeyLayout(firmware:28,positions:four)!
    precondition(WandSenseRoleRouter(firmware:29,layout:older).layout?.positions == pair)
    for swapped in [false,true] {
        for pin in ["D9","D7"] {
            func freshPair() -> WandSenseRoleRouter {
                var r = WandSenseRoleRouter(firmware:29,swapped:swapped)
                precondition(r.layout?.positions == pair && r.layout?.checkInputs().count == 4)
                _ = r.keySteps(fields,at:0)
                for unused in ["D6","D8"] {
                    precondition(r.keySteps("in \(unused)=0:1",at:0.01).isEmpty)
                }
                precondition(r.frame(6)==0)
                return r
            }
            var normal = freshPair()
            let isLeft = pin == "D9"
            let expected = isLeft != swapped ? 2:4
            precondition(normal.keySteps("in \(pin)=0:1",at:1).map(\.mask) == [expected])
            precondition(normal.frame(4)==expected)
            precondition(normal.keySteps("in \(pin)=1:2",at:1.1).map(\.mask)==[0])
            for mouseFirst in [false,true] {
                var r = freshPair()
                if mouseFirst { _=r.frame(1,at:1,allowShortcut:true) }
                _=r.keySteps("in \(pin)=0:1",at:1.01,allowReverse:true)
                if !mouseFirst { _=r.frame(1,at:1.03,allowShortcut:true) }
                precondition(r.mouseClaimed && r.circleDown != isLeft && r.lastHUDWasApp==isLeft)
                _=r.keySteps("in \(pin)=1:2",at:1.12)
                precondition(r.frame(0)==0 && !r.mouseClaimed)
            }
        }
    }
    let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
    defer {try? FileManager.default.removeItem(at:root)}
    let id="0123456789abcdef"
    try older.save(in:root,board:id)
    precondition(WandSenseKeyLayout.read(in:root,board:id,firmware:29)==nil)
    try WandSenseKeyLayout(firmware:29,positions:four)!.save(in:root,board:id)
    let restored=WandSenseKeyLayout.read(in:root,board:id,firmware:29)
    precondition(restored?.positions == four && restored?.checkInputs().count==6)
    precondition(WandSenseKeyLayout.read(in:root,board:"0123456789abcdee",firmware:29)==nil)
    precondition(WandSenseKeyLayout.read(in:root,board:id,firmware:28)?.positions == four)
    for pin in ["D6","D8"] {
        var r=WandSenseRoleRouter(firmware:29,layout:restored)
        _=r.keySteps(fields,at:0)
        _=r.keySteps("in \(pin)=0:1",at:1)
        precondition(r.circleDown == (pin=="D6") && r.lastHUDWasApp == (pin=="D8"))
    }
}

// Ethan: hold a lower key as long as you like before clicking. Keep the two
// physical shortcuts in place through a swap of the standalone actions.
for swapped in [false,true] {
    for (pin,app) in [("D9",true),("D7",false)] {
        for mouseFirstUp in [false,true] {
            for duration in [0.012,0.081,3.5,73.0] {
                var r=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:WandSenseKeyLayout(firmware:28,positions:["bottom-left":"D9","bottom-right":"D7"],includeTop:false)!)
                _=r.keySteps("in D9=1:0 D7=1:0",at:0)
                let press=r.keySteps("in \(pin)=0:1",at:1,allowReverse:true)
                precondition(press.count==1)
                let token=r.pendingSpeech
                if let token, duration>0.08 {precondition(r.commitSpeech(token)==4)}
                precondition(r.speechDown == ((app == swapped) && duration>0.08))
                precondition(r.frame(1,at:1+duration,allowShortcut:true,heldShortcuts:true)==(app ? 2:0))
                precondition(r.switchedToAppWhileHeld==app && r.mouseClaimed && r.circleDown != app)
                if let token {precondition(r.commitSpeech(token)==nil)}
                if mouseFirstUp {precondition(r.frame(0)==(app ? 2:0))}
                precondition(r.keySteps("in \(pin)=1:2",at:2+duration).map(\.mask)==[!mouseFirstUp && app ? 2:0])
                precondition(r.circleDown == (!mouseFirstUp && !app))
                precondition(r.frame(0)==0 && !r.hasHeldControls)
                precondition(r.frame(1,at:3+duration,allowShortcut:true,heldShortcuts:true)==1)
                precondition(!r.mouseClaimed && r.frame(0)==0)
                _=r.keySteps("in \(pin)=0:3",at:4+duration,allowReverse:true)
                r.cancelPendingShortcut()
                precondition(r.frame(1,at:6+duration,allowShortcut:true,heldShortcuts:true) & 1 == 1 && !r.mouseClaimed)
            }
        }
    }
}
do {
    // In Draw to Text there is no speech timer. Cancel just that down if a
    // mouse press subsequently takes over. Never send an up or a HUD command.
    var r=WandSenseRoleRouter(firmware:28,layout:WandSenseKeyLayout(firmware:28,positions:["bottom-left":"D9","bottom-right":"D7"],includeTop:false)!)
    _=r.keySteps("in D9=1:0 D7=1:0",at:0)
    precondition(r.keySteps("in D7=0:1",at:1,allowShortcut:false,writingSpeechFirst:true).map(\.mask)==[4])
    precondition(r.pendingSpeech==nil && r.speechDown)
    transport.suspended=false;packets=[]
    precondition(transport.speech(down:true))
    precondition(r.frame(1,at:7,allowShortcut:true,heldShortcuts:true)==0 && r.circleDown)
    transport.cancelSpeechPress()
    precondition(transport.speech(down:false))
    precondition(packets.map{$0["phase"] as? String} == ["down","cancel"])
    precondition(packets.allSatisfy{$0["source"] as? String=="wand"})
    transport.cancelSpeechPress()
    precondition(transport.speech(down:true) && transport.speech(down:false))
    precondition(packets.map{$0["phase"] as? String} == ["down","cancel","down","up"])
}

// Edges from a two-key report can precede the next motion frame.
do {
    let idle="in D9=1:0 D7=1:0"
    for swapped in [false,true] {
        func pressed(allowed:Bool=true)->WandSenseRoleRouter {
            var r=WandSenseRoleRouter(firmware:29,swapped:swapped)
            _=r.keySteps(idle,at:0)
            precondition(r.frame(1,at:1,allowShortcut:allowed,heldShortcuts:true)==1,"the mouse press is never held back")
            return r
        }
        for (pin,app) in [("D9",true),("D7",false)] {
            func key(_ r:inout WandSenseRoleRouter,_ edge:String,_ time:Double,extra:String="")->[WandSenseRoleRouter.KeyStep] {
                r.keySteps("in \(pin)=\(edge)"+extra,at:time,allowReverse:true,heldMouse:true)
            }
            // Pressing the key again during the same mouse press does nothing.
            var again=pressed()
            precondition(key(&again,"0:1",1.10)[0].cancelMouse)
            _=key(&again,"1:2",1.15)
            for (edge,time) in [("0:3",1.20),("1:4",1.25)] {
                let step=key(&again,edge,time)
                precondition(step.count==1 && step[0].mask==(app ? 2:0) && !step[0].cancelMouse && !step[0].app && step[0].circle != app)
            }
            precondition(again.frame(0,at:1.3)==0 && !again.hasHeldControls)
            // The next real mouse press gets a fresh window.
            _=again.frame(1,at:2,allowShortcut:true,heldShortcuts:true)
            precondition(key(&again,"0:5",2.3)[0].cancelMouse && again.mouseClaimed)

            // A key already down isn't a second press, even if pressed again.
            var earlier=WandSenseRoleRouter(firmware:29,swapped:swapped)
            _=earlier.keySteps(idle,at:0)
            _=earlier.keySteps("in \(pin)=0:1",at:0.5)
            _=earlier.frame(1,at:1,allowShortcut:true,heldShortcuts:true)
            _=key(&earlier,"1:2",1.1)
            precondition(!key(&earlier,"0:3",1.2)[0].cancelMouse && !earlier.mouseClaimed)

            // A mouse button already let go is a click. Never swallow it.
            var click=pressed()
            precondition(!key(&click,"0:1",1.2,extra:" D2=0:2")[0].cancelMouse && !click.mouseClaimed)
            var holding=pressed()
            precondition(key(&holding,"0:1",1.2,extra:" D2=1:1")[0].cancelMouse)
            var released=pressed()
            _=released.frame(0,at:1.1)
            precondition(!key(&released,"0:1",1.2)[0].cancelMouse && !released.mouseClaimed)

            // One short key tap can arrive as a single report.
            var tap=pressed()
            _=tap.keySteps(idle,at:1.1)
            let both=key(&tap,"1:2",1.2)
            precondition(both.map(\.cancelMouse)==[true,false] && both.map(\.circle)==[!app,!app])
            precondition(both.last?.mask==(app ? 2:0) && tap.frame(0)==0 && !tap.circleDown)

            // Pausing, or a press which began while something else owned it,
            // can't become a shortcut later.
            var paused=pressed()
            paused.cancelPendingShortcut()
            precondition(!key(&paused,"0:1",1.2)[0].cancelMouse && !paused.mouseClaimed)
            var blocked=pressed(allowed:false)
            precondition(!key(&blocked,"0:1",1.2)[0].cancelMouse && !blocked.mouseClaimed)

            // After reconnecting, the first level is never a new press.
            var fresh=WandSenseRoleRouter(firmware:29,swapped:swapped)
            _=fresh.frame(1,at:1,allowShortcut:true,heldShortcuts:true)
            precondition(key(&fresh,"0:5",1.1).isEmpty && !fresh.mouseClaimed)
        }
    }
    print("PASS: mouse-first shortcuts are forgiving, one per press, and never take a finished click")
}
do {
    // In Draw to Text there is no speech timer. Cancel just that down if a
    // mouse press subsequently takes over. Never send an up or a HUD command.
    var r=WandSenseRoleRouter(firmware:28,layout:WandSenseKeyLayout(firmware:28,positions:["bottom-left":"D9","bottom-right":"D7"],includeTop:false)!)
    _=r.keySteps("in D9=1:0 D7=1:0",at:0)
    precondition(r.keySteps("in D7=0:1",at:1,allowShortcut:false,writingSpeechFirst:true).map(\.mask)==[4])
    precondition(r.pendingSpeech==nil && r.speechDown)
    transport.suspended=false;packets=[]
    precondition(transport.speech(down:true))
    precondition(r.frame(1,at:7,allowShortcut:true,heldShortcuts:true)==0 && r.circleDown)
    transport.cancelSpeechPress()
    precondition(transport.speech(down:false))
    precondition(packets.map{$0["phase"] as? String} == ["down","cancel"])
    precondition(packets.allSatisfy{$0["source"] as? String=="wand"})
    transport.cancelSpeechPress()
    precondition(transport.speech(down:true) && transport.speech(down:false))
    precondition(packets.map{$0["phase"] as? String} == ["down","cancel","down","up"])
}

do {
    var unknown=WandSenseRoleRouter(firmware:31)
    precondition(unknown.layout==nil && unknown.hudPin==nil && unknown.speechPin==nil)
    precondition(unknown.frame(7)==0)
    for bits in ["1:0","0:1","1:2"] {
        let input="in D9="+bits+" D7="+bits+" D8="+bits
        precondition(unknown.observe(input,at:1).isEmpty && unknown.appHUDSteps(input,at:1).isEmpty)
    }
    for code in ["------","2a47aa","2a47x-","2a-748","2a47", "2a47811"] {
        precondition(WandSenseKeyLayout(firmware:31,code:code)==nil)
    }
    for code in ["4a73--","a4731-","704a-1","70a412","70a14-","70a1-4"] {
        let layout=WandSenseKeyLayout(firmware:31,code:code)!
        let rest=layout.checkInputs()
        precondition(rest.count==code.filter{$0 != "-"}.count)
        let idle="in "+rest.map{"\($0.pin)=\($0.rest):0"}.joined(separator:" ")
        for swapped in [false,true] {
            var r=WandSenseRoleRouter(firmware:31,swapped:swapped,layout:layout)
            precondition(r.frame(7)==1 && r.frame(0)==0 && r.keySteps(idle,at:0).isEmpty)
            for (position,pin) in layout.positions {
                let down=r.keySteps("in \(pin)=0:1",at:0.1)
                precondition(down.count==1 && down[0].light==position)
                precondition(down[0].mask==(pin==r.hudPin || position=="top-right" ? 2 : pin==r.speechPin ? 4 : 0))
                precondition(r.keySteps("in \(pin)=1:2",at:0.2).last?.mask==0)
            }
            precondition(r.keySteps("in D5=0:1",at:0.3).isEmpty)
        }
        var touch=WandPointerInputPolicy()
        touch.requiresTouch=true;touch.touchPin=layout.touch
        let stamp=" t"+layout.touch.dropFirst()+"=120"
        precondition(touch.observe("in "+layout.touch+"=1:1"+stamp,at:1) && touch.allowsPointer(at:1))
        precondition(touch.observe("in "+layout.touch+"=0:2"+stamp,at:1.1) && !touch.allowsPointer(at:1.1))
    }
}

// Start the Debug hold on the second real lower edge, not the first. A
// shared press owns both releases even if it was too short or lost input.
do {
    let rest="in D3=1:0 D5=1:0 D2=0:0 D6=1:0 D8=1:0"
    let pair="in D3=0:1 D5=0:1 D2=0:0 D6=1:0 D8=1:0"
    func new(_ swapped:Bool=false,_ code:String="2735--")->WandSenseRoleRouter {
        var r=WandSenseRoleRouter(firmware:31,swapped:swapped,layout:WandSenseKeyLayout(firmware:31,code:code)!)
        precondition(r.keySteps(rest,at:0,allowReverse:true,debugShortcut:true).isEmpty)
        return r
    }
    for code in ["2735--","273568"] {
        for swapped in [true,false] {
            for left in [true,false] {
                for liftLeft in [true,false] {
                    var r=new(swapped,code)
                    let one=rest.replacingOccurrences(of:left ? "D3=1:0":"D5=1:0",with:left ? "D3=0:1":"D5=0:1")
                    let first=r.keySteps(one,at:0.01,allowReverse:true,debugShortcut:true)
                    let speech=r.pendingSpeech
                    precondition(first.count==1 && first[0].mask==(swapped==left ? 0:2))
                    let a=r.keySteps(pair,at:0.065,allowReverse:true,debugShortcut:true)
                    precondition(r.holdingDebug && a.count==1 && a[0].mask==0 && !a[0].cancelMouse)
                    precondition(!r.speechDown && !r.mouseClaimed && !r.circleDown && r.pendingSpeech==nil)
                    if let speech {precondition(r.commitSpeech(speech)==nil)}
                    for t in [0.12,0.31,0.51,0.564] {
                        precondition(r.frame(0,at:t,allowShortcut:true)==0)
                        precondition(!r.debugDue(at:t,interval:0.5,enabled:true))
                    }
                    precondition(r.debugDue(at:0.566,interval:0.5,enabled:true))
                    precondition(r.keySteps(pair,at:0.61,allowReverse:true,debugShortcut:true).isEmpty)
                    precondition(!r.debugDue(at:0.67,interval:0.5,enabled:true))
                    let up=pair.replacingOccurrences(of:liftLeft ? "D3=0:1":"D5=0:1",with:liftLeft ? "D3=1:2":"D5=1:2")
                    precondition(r.keySteps(up,at:0.68,allowReverse:true,debugShortcut:true).map(\.mask)==[0])
                    precondition(r.holdingDebug)
                    let released="in D3=1:2 D5=1:2 D2=0:0 D6=1:0 D8=1:0"
                    precondition(r.keySteps(released,at:0.69,allowReverse:true,debugShortcut:true).map(\.mask)==[0])
                    precondition(!r.holdingDebug && !r.hasHeldControls)
                    _=r.keySteps(pair.replacingOccurrences(of:"=0:1",with:"=0:3"),at:0.75,allowReverse:true,debugShortcut:true)
                    precondition(r.holdingDebug)
                }
            }
        }
    }
    for reason in ["short","setup","gap","cancel","disconnect","mouse","top","bad","backwards","counter"] {
        var r=new(false,"273568")
        precondition(r.keySteps(pair,at:0.01,allowReverse:true,debugShortcut:true).map(\.mask)==[0])
        precondition(r.holdingDebug)
        switch reason {
        case "short": _=r.keySteps("in D3=1:2 D5=0:1 D2=0:0 D6=1:0 D8=1:0",at:0.1,allowReverse:true,debugShortcut:true)
        case "cancel":r.cancelPendingShortcut()
        case "mouse":precondition(r.frame(1,at:0.12,allowShortcut:true)==0);_=r.frame(0,at:0.13)
        case "disconnect": r=new()
        case "top": _=r.keySteps("in D3=0:1 D5=0:1 D2=0:0 D6=0:1 D8=1:0",at:0.1,allowReverse:true,debugShortcut:true)
        case "bad":_=r.keySteps("in D3=0:1 D3=0:1 D5=0:1 D2=0:0",at:0.1,allowReverse:true,debugShortcut:true)
        case "counter":_=r.keySteps(pair.replacingOccurrences(of:"D5=0:1",with:"D5=0:3"),at:0.1,allowReverse:true,debugShortcut:true)
        case "backwards":precondition(!r.debugDue(at:0,interval:0.5,enabled:true))
        default:break
        }
        for t in (reason=="gap" ? [0.4,0.52]:[0.2,0.4,0.52]) {
            precondition(!r.debugDue(at:t,interval:0.5,enabled:reason != "setup" || t>0.3),reason)
        }
    }
    var startup=WandSenseRoleRouter(firmware:31,layout:WandSenseKeyLayout(firmware:31,code:"2735--")!)
    precondition(startup.keySteps(pair,at:0,allowReverse:true,debugShortcut:true).isEmpty && !startup.holdingDebug)
    for attempt in ["off","pressed","third","committed","recording","recovered"] {
        var r=new()
        let text=attempt=="pressed" ? pair.replacingOccurrences(of:"D2=0:0",with:"D2=1:1"):pair
        if attempt=="third" {_=r.frame(1,at:0.01,allowShortcut:true)}
        if attempt=="recording" {
            _=r.keySteps("in D3=1:0 D5=0:1 D2=0:0",at:0.01,allowReverse:true,debugShortcut:true)
            precondition(r.commitSpeech(r.pendingSpeech!)==4)
        }
        if attempt=="recovered" {
            _=r.keySteps("in D3=1:2 D5=1:2 D2=0:0",at:0.02,allowReverse:true,debugShortcut:true)
        }
        _=r.keySteps(text,at:0.04,allowReverse:true,committed:attempt=="committed",debugShortcut:attempt != "off")
        precondition(!r.holdingDebug,attempt)
    }
}

// Earlier boards with both calibrated bottom pins still use those pins.
// Ignore overlap after an ordinary button has already taken ownership.
do {
    for swapped in [false,true] {
        let layout=WandSenseKeyLayout(firmware:28,positions:[
            "bottom-left":"D7","bottom-right":"D9","top-left":"D8","top-right":"D6"])!
        let up="in D7=1:0 D9=1:0 D8=1:0 D6=1:0 D2=0:0"
        let pair="in D7=0:1 D9=0:1 D8=1:0 D6=1:0 D2=0:0"
        var r=WandSenseRoleRouter(firmware:28,swapped:swapped,layout:layout)
        _=r.keySteps(up,at:0,allowReverse:true,debugShortcut:true)
        var late=r
        _=late.keySteps(swapped ? "in D9=0:1 D2=0:0":"in D7=0:1 D2=0:0",at:0.01,allowReverse:true,debugShortcut:true)
        _=late.keySteps(pair,at:0.51,allowReverse:true,debugShortcut:true)
        precondition(!late.holdingDebug && late.speechDown)
        precondition(r.keySteps(pair,at:0.02,allowReverse:true,debugShortcut:true).map(\.mask)==[0])
        precondition(r.holdingDebug)
        for i in 1...50 {
            precondition(r.debugDue(at:0.02+Double(i)*0.01,interval:0.5,enabled:true)==(i==50))
        }
    }
}

// The mode starts only once and stays usable through either handoff. Replay
// both physical orders, both endings and contact again on either button.
for code in ["2735--","273568","70a412"] {
    let layout=WandSenseKeyLayout(firmware:31,code:code)!
    let idle="in "+layout.checkInputs().map{"\($0.pin)=\($0.rest):0"}.joined(separator:" ")
    for swapped in [false,true] {
        for app in [false,true] {
            let pin=layout.positions[app ? "bottom-left":"bottom-right"]!
            let other=layout.positions[app ? "bottom-right":"bottom-left"]!
            let active=app ? 2:0
            for middleFirst in [true,false] {
                for middleLast in [true,false] {
                    for prior in [false,true] {
                        var r=WandSenseRoleRouter(firmware:31,swapped:swapped,layout:layout)
                        let version=prior ? 3:0
                        _=r.keySteps(idle,at:0)
                        func mouse(_ down:Bool,_ now:Double)->Int {
                            r.frame(down ? 1:0,at:now,allowShortcut:true,parkedHUD:app,
                                heldShortcuts:true,shortcutVersion:version,reviewing:!app)
                        }
                        func edge(_ key:String,_ n:Int,_ now:Double)->WandSenseRoleRouter.KeyStep {
                            let steps=r.keySteps("in \(key)=\(n%2==1 ? 0:1):\(n)",at:now,allowReverse:true,
                                heldMouse:true,shortcutVersion:version,reviewing:!app,debugShortcut:true)
                            precondition(steps.count==1)
                            return steps[0]
                        }
                        if middleFirst {
                            _=mouse(true,1)
                            let start=edge(pin,1,1.05)
                            precondition(start.cancelMouse && start.app==app && start.mask==active)
                        } else {
                            _=edge(pin,1,1)
                            precondition(mouse(true,1.05)==active)
                        }
                        precondition(r.mouseClaimed && r.lastHUDWasApp==app && r.circleDown != app && r.pendingSpeech==nil)
                        let original = r.gestureRun
                        precondition((original != nil) == app)
                        if prior {
                            let up=edge(pin,2,1.1)
                            precondition(up.mask==0 && !up.circle && mouse(false,1.12)==0)
                            continue
                        }
                        precondition(mouse(false,1.2)==active && r.circleDown != app)
                        precondition(r.gestureRun == nil)
                        precondition(mouse(true,1.3)==active && r.circleDown != app)
                        precondition(app ? (r.gestureRun != nil && r.gestureRun != original) : r.gestureRun == nil)
                        for i in 2...3 {
                            let changed=edge(pin,i,1.3+Double(i)*0.1)
                            precondition(changed.mask==active && changed.circle != app && !changed.cancelMouse && !changed.app)
                            precondition((r.gestureRun != nil) == (app && i == 3))
                        }
                        // A third key must neither take over nor extend this mode.
                        let third=edge(other,1,1.61)
                        precondition(third.mask==active && third.circle != app && !r.holdingDebug && !r.speechDown)
                        if middleLast {
                            let first=edge(pin,4,1.7)
                            precondition(first.mask==active && first.circle != app && mouse(false,1.75)==0)
                        } else {
                            precondition(mouse(false,1.7)==active && r.circleDown != app)
                            let last=edge(pin,4,1.75)
                            precondition(last.mask==0 && !last.circle)
                        }
                        precondition(!r.circleDown && !r.speechDown && r.pendingSpeech==nil && mouse(false,1.8)==0)
                        precondition(edge(other,2,1.9).mask==0 && !r.hasHeldControls)
                        precondition(r.frame(1,at:2)==1 && r.frame(0,at:2.1)==0)
                    }
                }
            }
            // A counted release of both can precede the final mouse frame.
            var r=WandSenseRoleRouter(firmware:31,swapped:swapped,layout:layout)
            _=r.keySteps(idle,at:0)
            _=r.frame(1,at:1,allowShortcut:true,heldShortcuts:true)
            _=r.keySteps("in \(pin)=0:1",at:1.05,heldMouse:true)
            let up=r.keySteps("in \(pin)=1:2 \(layout.mouse)=0:2",at:1.10,heldMouse:true)
            precondition(up.count==1 && up[0].mask==0 && !up[0].circle && r.frame(0)==0 && !r.hasHeldControls)
        }
    }
}
print("PASS: both shortcut release orders, regrips, extra keys, review, parked HUD and previous release rule")
