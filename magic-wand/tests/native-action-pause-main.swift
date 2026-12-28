import Foundation
import Darwin
setbuf(stdout, nil)
// Pure checks for the debug pause: no native input, sockets or hardware.

var notices = WandActionNotices()
precondition(notices.admit(.paused, now:0))
precondition(!notices.admit(.paused, now:3.9))
precondition(notices.admit(.accessibility, now:3.9))
precondition(notices.admit(.accessibility, now:8))
precondition(WandActionBlock.speechUnavailable.message.contains("Agent Flow"))
precondition(WandActionBlock.screenshotUnavailable.message.contains("Agentic Mouse"))

var p = WandActionPause()
precondition(p.admit(.mouseButton, down: true) && p.admit(.mouseButton, down: false), "ordinary edges act before any pause")
precondition(p.pause() && !p.pause(), "pause is idempotent")
for lane in WandActionPause.Lane.allCases {
    precondition(!p.admit(lane, down: true) && !p.admit(lane, down: false), "nothing acts while paused")
}
precondition(p.resume() && !p.resume())
// The mouse button was pressed during the pause and is released after resume: swallowed.
precondition(!p.admit(.mouseButton, down: false), "release of a paused-interval press is never replayed")
precondition(p.admit(.mouseButton, down: true) && p.admit(.mouseButton, down: false), "the next press is fresh")
// The HUD button was up at resume: its first press is fresh input.
precondition(p.admit(.hudButton, down: true) && p.admit(.hudButton, down: false))
// The speech button pressed and released entirely during the pause: no edge reaches it; next press fresh.
precondition(p.admit(.speechButton, down: true))
precondition(p.since == nil && !p.paused)
p.pause(at: Date(timeIntervalSince1970: 100)); precondition(p.since == Date(timeIntervalSince1970: 100))
p.acknowledge("0123456789abcdef0123456789abcdef"); precondition(p.lastRequest == "0123456789abcdef0123456789abcdef")
print("PASS: pause blocks every lane; resume admits only fresh presses")

let id = "0123456789abcdef0123456789abcdef"
func data(_ s: String) -> Data { Data(s.utf8) }
precondition(WandActionPauseRequest.parse(data(#"{"version":1,"paused":true,"id":"\#(id)"}"#)) == .init(paused: true, id: id))
precondition(WandActionPauseRequest.parse(data(#"{"version":1,"paused":false,"id":"\#(id)"}"#))?.paused == false)
for bad in [#"{"version":1,"paused":1,"id":"\#(id)"}"#, #"{"version":true,"paused":true,"id":"\#(id)"}"#,
            #"{"version":2,"paused":true,"id":"\#(id)"}"#, #"{"version":1.5,"paused":true,"id":"\#(id)"}"#, #"{"version":1,"paused":true,"id":"short"}"#,
            #"{"version":1,"paused":true,"id":"\#(id.uppercased())"}"#, #"{"version":1,"paused":true}"#,
            #"{"version":1,"paused":true,"id":"\#(id)","code":"print(1)"}"#, "[]", "not json",
            #"{"version":1,"paused":true,"id":"\#(id)","pad":"\#(String(repeating: "x", count: 300))"}"#] {
    precondition(WandActionPauseRequest.parse(data(bad)) == nil, "rejected: \(bad.prefix(60))")
}
print("PASS: request shape is exact; no code or extra fields")

let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wand-pause-\(getpid())")
try! FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: dir) }
let path = dir.appendingPathComponent(WandActionPauseRequest.fileName).path
func write(_ text: String, mode: mode_t) {
    unlink(path)
    let fd = open(path, O_WRONLY | O_CREAT | O_EXCL, mode); precondition(fd >= 0)
    _ = text.withCString { write(fd, $0, strlen($0)) }; close(fd); chmod(path, mode)
}
precondition(WandActionPauseRequest.take(at: path) == nil, "no file, no request")
write(#"{"version":1,"paused":true,"id":"\#(id)"}"#, mode: 0o600)
precondition(WandActionPauseRequest.take(at: path)?.paused == true && access(path, F_OK) != 0, "private request applied once and removed")
write(#"{"version":1,"paused":true,"id":"\#(id)"}"#, mode: 0o644)
precondition(WandActionPauseRequest.take(at: path) == nil && access(path, F_OK) != 0, "shared-permission request rejected and removed")
let target = dir.appendingPathComponent("elsewhere").path
FileManager.default.createFile(atPath: target, contents: data(#"{"version":1,"paused":true,"id":"\#(id)"}"#), attributes: [.posixPermissions: 0o600])
symlink(target, path)
precondition(WandActionPauseRequest.take(at: path) == nil && access(path, F_OK) != 0 && access(target, F_OK) == 0, "linked request rejected; target untouched")
print("PASS: only a private same-user request file is consumed")

let transport = WandControlTransport(agenticPath: dir.appendingPathComponent("absent-agentic.sock").path,
                                     speechPath: dir.appendingPathComponent("absent-speech.sock").path)
transport.suspended = true
precondition(!transport.speech(down: true) && !transport.speech(down: false) && !transport.screenshotStart(), "paused: no dictation or screenshot command is attempted")
transport.persistent("navigate"); transport.persistent("activate"); transport.persistent("exitReview"); transport.persistent("toggleReview")
precondition(!transport.beginHUD() && !transport.updateHUD(x: 1, y: 1))
precondition(transport.refused == 9, "every outward command refused: \(transport.refused)")
transport.persistent("dismiss"); transport.persistent("park"); transport.cancel()
precondition(transport.refused == 9, "closing the wand's own HUD is not refused; cancel never touches dictation")
transport.suspended = false
_ = transport.speech(down: true)
precondition(transport.refused == 9, "resumed transport sends again")
print("PASS: suspended transport refuses dictation and screenshot commands")

// The install boundary must retain a deliberately paused receiver. Use an
// isolated defaults domain so this fixture cannot change the installed app.
let pauseSuiteName = "wand-pause-fixture-" + UUID().uuidString
let pauseDefaults = UserDefaults(suiteName: pauseSuiteName)!
defer { pauseDefaults.removePersistentDomain(forName: pauseSuiteName) }
precondition(!WandActionPause.saved(in: pauseDefaults))
WandActionPause.save(true, in: pauseDefaults)
precondition(WandActionPause.saved(in: UserDefaults(suiteName: pauseSuiteName)!))
WandActionPause.save(false, in: pauseDefaults)
precondition(!WandActionPause.saved(in: pauseDefaults))

// Button-check progress consumes reports only; no command transport is involved.
var check=WandButtonCheck()
let inputs=[WandButtonCheck.Input(pin:"D6",label:"Key",rest:1),WandButtonCheck.Input(pin:"D4",label:"Touch",rest:0)]
check.start(inputs:inputs,paused:false,now:0)
_=check.observe("in D6=0:5 D4=0:0",now:0.1) // Starts held: release isn't a checked tap.
_=check.observe("in D6=1:6 D4=0:0",now:0.2)
precondition(check.status["completed"] as? Int == 0)
_=check.observe("in D6=0:7 D4=1:1",now:0.3)
_=check.observe("in D6=1:8 D4=1:1",now:0.4)
precondition(check.active && check.status["completed"] as? Int == 1)
_=check.observe("in D6=0:9 D4=0:2",now:0.5)
precondition(check.active,"all seen but one is still held")
_=check.observe("in D6=1:10 D4=0:2",now:0.6)
precondition(!check.active && check.phase=="complete" && !check.previouslyPaused)
check.start(inputs:inputs,paused:true,now:1)
_=check.observe("in D6=1:0 D4=0:0",now:1.1)
_=check.observe("in D6=1:2 D4=0:2",now:1.2)
precondition(!check.active && check.phase=="complete" && check.previouslyPaused,"coalesced full pulses retain prior pause")
check.start(inputs:inputs,paused:false,now:2)
precondition(check.tick(now:182) && check.phase=="timedOut")
let checkRequest=Data(#"{"version":1,"checking":true,"id":"0123456789abcdef0123456789abcdef"}"#.utf8)
precondition(WandActionPauseRequest.parse(checkRequest)?.checking==true)
print("PASS: paused button check, startup hold masking, all-up completion and timeout")

let bannerRequest=Data(#"{"version":1,"testNotification":true,"id":"0123456789abcdef0123456789abcdef"}"#.utf8)
precondition(WandActionPauseRequest.parse(bannerRequest)?.testNotification==true)
for input in ["1","false","true,\"paused\":false"] {
    precondition(WandActionPauseRequest.parse(Data(String(decoding:bannerRequest,as:UTF8.self).replacingOccurrences(of:"true",with:input).utf8))==nil)
}

// A click may overlap touch, including a complete tap between two readings.
// No corner is guessed, saved or repeated on behalf of a missing report.
for top in [false,true] {
 let buttons=["D9","D7","D8","D6","D2","D0"]
 let all=buttons.map {WandButtonCheck.Input(pin:$0,label:$0,rest:["D0","D2"].contains($0) ? 0:1)}
 let plan=WandButtonSetup(board:"0123456789abcdef",firmware:28,inputs:all,mouse:"D2",touch:"D0",includeTop:top)
 var c=WandButtonCheck(),counts=[String:Int]()
 func sample(_ changes:[String:Int]) {
    for (key,delta) in changes {counts[key,default:0]+=delta}
    let report=all.map { input -> String in
        let n=counts[input.pin,default:0]
        return "\(input.pin)=\(input.rest ^ (n % 2)):\(n)"
    }.joined(separator:" ")
    c.observe("in "+report,now:1)
 }
 c.startSetup(plan,paused:top,now:0)
 sample(["D7":1]);sample(["D7":1])
 precondition(c.setup?.completed==0)
 sample(["D9":2,"D6":2]);sample(["D9":4])
 precondition(c.setup?.completed==0)
 sample(["D9":2]);sample(["D0":1]);sample(["D2":2]);sample(["D0":1])
 sample(["D9":2])
 precondition(c.setup?.completed==3 && c.setup?.canSave==false)
 sample(["D7":1]);sample(["D7":1])
 if top {
    precondition(c.setup?.canSave==false)
    sample(["D6":2]);sample(["D8":2])
 }
 let expected=top ? ["bottom-left":"D9","bottom-right":"D7","top-left":"D6","top-right":"D8"]:["bottom-left":"D9","bottom-right":"D7"]
 precondition(c.setup?.canSave==true && c.active && c.setup?.positions==expected && c.previouslyPaused==top)
 sample(["D7":1]);precondition(c.setup?.canSave==false)
 sample(["D7":1]);precondition(c.setup?.canSave==true)
 precondition(c.tick(now:181) && !c.active && c.phase=="timedOut")
 c.startSetup(plan,paused:top,now:0);sample([:]);sample(["D7":2]);c.finish("cancelled")
 precondition(!c.active && c.phase=="cancelled")
 c.start(inputs:all,paused:false,now:0);precondition(c.setup==nil)
}
for mode in ["three","five","left","right","save","recover","two","reset",""] {
 let request=try JSONSerialization.data(withJSONObject:["version":1,"id":String(repeating:"a",count:32),"setupButtons":mode])
 precondition((WandActionPauseRequest.parse(request)?.setupButtons==mode)==["three","five","left","right","save","recover"].contains(mode))
}

// Learn every control on every D pin, including D4 and D10. Never use a
// saved position as an answer. OP1 can overlap the touch that precedes it.
for upper in [[],["Top left"],["Top right"],["Top left","Top right"]] as [[String]] {
    for offset in 0...10 {
        var l=WandPinLearning(upper:upper)
        let pins=(0..<l.order.count).map{(offset+$0*3)%11}
        var levels=Array(repeating:0,count:11),counts=levels
        func report()->String {
            var result="in"
            for i in 0...10 {result+=" D\(i)=\(levels[i]):\(counts[i])"}
            return result
        }
        func edge(_ i:Int){levels[i]^=1;counts[i]+=1}
        func submit(){let s=report();l.observe(s)}
        submit();precondition(!l.ready)
        l.acknowledge("learn-");submit()
        edge(2);edge(3);submit();edge(2);edge(3);submit()
        precondition(l.pins.isEmpty)
        edge(pins[0]);submit();precondition(l.pins.isEmpty)
        edge(pins[0]);submit()
        precondition(l.touchCommand=="WT"+String(WandPinLearning.digits[pins[0]]))
        levels=Array(repeating:1,count:11);levels[pins[1]]=0;levels[pins[0]]=0;counts=Array(repeating:0,count:11)
        submit();precondition(!l.ready)
        l.acknowledge(l.expected);submit()
        edge(pins[0]);edge(pins[1]);submit();edge(pins[1]);submit();edge(pins[0]);submit()
        for i in pins.dropFirst(2){counts[i]+=2;submit()}
        precondition(l.pins==pins)
        let slots=[1,0,2,3]+(upper==["Top right"] ? [-1,4] : [4,5])
        let code=String(slots.map{i in pins.indices.contains(i) ? WandPinLearning.digits[pins[i]] : "-"})
        precondition(l.code==code)
        edge(pins[0]);submit();precondition(l.code==nil);edge(pins[0]);submit();precondition(l.code==code)
        l.observe("in D0=1:0");precondition(!l.ready && l.code==nil)
    }
}

// A completed check survives a long recording. A new instance can only
// review complete physical evidence. No recording stop implies consent.
do {
    let base=Date(timeIntervalSince1970:1800000000)
    let iso=ISO8601DateFormatter()
    var reports:[String]=[]
    func log(_ seconds:Double,_ line:String) {
        reports.append(iso.string(from:base.addingTimeInterval(seconds))+" "+line)
    }
    let board="123456789abcdef0"
    var levels=Array(repeating:0,count:11),counts=levels
    func sample(_ time:Double)->String {
        let row="in "+(0...10).map{"D\($0)=\(levels[$0]):\(counts[$0])"}.joined(separator:" ")
        log(time,"SENSE_EVENT "+row);return row
    }
    log(0,"SENSE_CONNECTED Bluetooth wand-sense-31 program complete")
    log(1,"BUTTON_CHECK started")
    _=sample(1)
    counts[6]=2;_=sample(24)
    levels=Array(repeating:1,count:11);levels[6]=0;levels[3]=0
    counts=Array(repeating:0,count:11)
    _=sample(25)
    counts[3]=2;_=sample(67)
    counts[8]=2;_=sample(84)
    log(142,"RECORDING_STATE true")
    counts[0]=2;let released=sample(161)
    log(181,"BUTTON_CHECK timedOut")
    log(188,"RECORDING_STATE false")
    let evidence=reports.joined(separator:"\n")
    func recover(_ text:String,_ age:Double=200)->WandLostSetup? {
        WandLostSetup.recover(lines:text,board:board,rosterSince:base.addingTimeInterval(-1),now:base.addingTimeInterval(age))
    }
    let proof=recover(evidence)!
    precondition(proof.board==board && proof.draft.pins==[6,3,8,0])
    precondition(proof.draft.sentCode==nil)
    precondition(!proof.draft.ready && proof.draft.code==nil)
    precondition(recover(evidence,20000)==nil)
    for corrupted in [
        evidence.replacingOccurrences(of:"STATE true",with:"STATE false"),
        evidence.replacingOccurrences(of:"Bluetooth",with:"USB"),
        evidence.replacingOccurrences(of:"D0=1:2",with:"D0=1:0"),
        evidence.replacingOccurrences(of:"BUTTON_CHECK timedOut",with:"BUTTON_CHECK cancelled"),
        evidence.replacingOccurrences(of:"RECORDING_STATE true",with:"SENSE_DISCONNECTED Bluetooth"),
        evidence.replacingOccurrences(of:"D4=1:0",with:"D5=1:0")
    ] {precondition(recover(corrupted)==nil)}
    var check=WandButtonCheck()
    check.startLearning(proof.draft,paused:true,now:0)
    check.learning?.acknowledge("learn6")
    check.observe(released.replacingOccurrences(of:"D3=0",with:"D3=1"),now:0.5,recording:true)
    precondition(check.learning?.code==nil)
    check.observe(released,now:1,recording:true)
    precondition(check.learning?.released(released)==true)
    precondition(check.learning?.released(released.replacingOccurrences(of:"D3=0",with:"D3=1"))==false)
    precondition(!check.tick(now:234,recording:true))
    precondition(check.learning?.code=="3680--")
    var attempt=check.learning!
    precondition(!attempt.sent("3680--"))
    attempt.beginSave()
    precondition(!attempt.sent("6380--") && attempt.sentCode==nil)
    precondition(attempt.sent("3680--"))
    attempt.acknowledge(attempt.expected)
    attempt.retrySave()
    precondition(attempt.sentCode=="3680--" && !attempt.saving)
    precondition(attempt.pendingReview()?.sentCode==nil)
    // A board can save successfully but reconnect before it sends its map.
    // A fresh read can finish the request without reusing a single input.
    var interrupted=check
    interrupted.learning=attempt
    interrupted.expectReadback(board:"first",firmware:31,session:3,request:"save",previous:"start",now:1)
    interrupted.finish("disconnected")
    var back=interrupted
    back.reconnect(board:"first",firmware:31,session:4,now:3)
    precondition(back.observeReadback(board:"first",firmware:31,session:4,code:"3680--",previous:"start",now:3)=="save")
    precondition(back.phase=="saved" && !back.active && back.previouslyPaused)
    precondition(back.observeReadback(board:"first",firmware:31,session:4,code:"3680--",previous:"start",now:4)==nil)
    for (id,fw,seq,now) in [("other",31,4,4.0),("first",32,4,4.0),("first",31,5,4.0),("first",31,4,12.0)] {
        var other=interrupted
        other.reconnect(board:id,firmware:fw,session:seq,now:now)
        precondition(other.phase=="idle" && other.learning==nil)
        precondition(other.observeReadback(board:"first",firmware:31,session:4,code:"3680--",previous:"start",now:4)==nil)
    }
    var mismatch=interrupted
    precondition(mismatch.observeReadback(board:"first",firmware:31,session:4,code:"------",previous:"start",now:4)==nil)
    precondition(mismatch.phase=="saveFailed")
    var superseded=interrupted
    precondition(superseded.observeReadback(board:"first",firmware:31,session:4,code:"3680--",previous:"new",now:4)==nil)
    precondition(superseded.phase=="saved")
    var cancelled=interrupted
    cancelled.start(inputs:[],paused:false,now:3)
    precondition(cancelled.observeReadback(board:"first",firmware:31,session:4,code:"3680--",previous:"start",now:4)==nil && cancelled.active)
    precondition(!check.tick(now:550,recording:false))
    precondition(check.active && check.previouslyPaused && !check.tick(now:729))
    precondition(check.tick(now:730))
    check.startLearning(WandPinLearning(upper:[]),paused:false,now:0)
    precondition(check.tick(now:180,recording:true))
    print("PASS: incomplete expiry, interrupted setup recovery, fresh release, recording and prior pause")
}

// Ethan's thumb rests on the pad while he dictates. Every role is learned,
// so the clock waits for the recording. Save still needs the real release.
do {
    var check=WandButtonCheck()
    var levels=Array(repeating:0,count:11),counts=levels
    func report(_ now:Double,recording:Bool=false) {
        let row="in "+(0...10).map{"D\($0)=\(levels[$0]):\(counts[$0])"}.joined(separator:" ")
        check.observe(row,now:now,recording:recording)
    }
    check.startLearning(WandPinLearning(upper:[]),paused:false,now:0)
    check.learning?.acknowledge("learn-")
    report(1)
    counts[6]=2;report(2)
    precondition(check.learning?.touchCommand=="WT6")
    levels=Array(repeating:1,count:11);levels[6]=0;levels[3]=0
    counts=Array(repeating:0,count:11)
    check.learning?.acknowledge("learn6")
    report(3)
    counts[3]=2;report(4)
    counts[8]=2;report(5)
    levels[6]=1;counts[6]=1;report(6,recording:true)
    counts[0]=2;report(7,recording:true)
    precondition(check.learning?.pins==[6,3,8,0] && check.learning?.code==nil)
    precondition(check.status["canSave"] as? Bool == false,"a resting thumb still blocks Save")
    precondition(!check.tick(now:400,recording:true) && check.active,"learned roles wait for the recording")
    precondition(!check.tick(now:500,recording:false))
    levels[6]=0;counts[6]=2;report(501)
    precondition(check.learning?.code=="3680--" && check.status["canSave"] as? Bool == true)
    precondition(!check.tick(now:679) && check.tick(now:680) && check.phase=="timedOut")

    // One learned role is not a setup. Recording never keeps a partial one.
    check.startLearning(WandPinLearning(upper:[]),paused:false,now:0)
    check.learning?.acknowledge("learn-")
    levels=Array(repeating:0,count:11);counts=levels
    report(1);counts[6]=2;report(2)
    precondition(check.learning?.pins==[6] && check.tick(now:182,recording:true))

    // A refused Save is not idleness. Only setup earns the full window again.
    check.startLearning(WandPinLearning(upper:[]),paused:false,now:0)
    check.renewForSave(now:179)
    precondition(!check.tick(now:358) && check.tick(now:359))
    check.renewForSave(now:400)
    precondition(!check.active && !check.tick(now:1000),"a finished setup is never revived")
    check.start(inputs:inputs,paused:false,now:0)
    check.renewForSave(now:179)
    precondition(check.tick(now:180),"an ordinary button check keeps its own clock")
    print("PASS: learned roles outlast a recording with the thumb down; a refused Save keeps its window")
}
