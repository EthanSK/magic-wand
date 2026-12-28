import Foundation
import Darwin
setbuf(stdout, nil)
// Made-up reports in a temporary directory. No Receiver, radio, input or saved
// layout. Each case is a log Receiver 330 could really have left behind.

let board="123456789abcdef0", owner="Test Wand"
let stamps=ISO8601DateFormatter()
let base=Date(timeIntervalSince1970:Date().timeIntervalSince1970.rounded(.down)-900)
let roles=[6,3,8,0] // Touch pad, mouse button, bottom left, bottom right.

struct Evidence {
    var lines:[String]=[]
    var levels=Array(repeating:0,count:11),counts=Array(repeating:0,count:11)
    var text:String {lines.joined(separator:"\n")+"\n"}
    mutating func add(_ at:Double,_ message:String) {
        lines.append(stamps.string(from:base.addingTimeInterval(at))+" "+message)
    }
    mutating func report(_ at:Double) {
        var row="SENSE_EVENT in"
        for pin in 0...10 {row+=" D\(pin)=\(levels[pin]):\(counts[pin])"}
        add(at,row)
    }
    mutating func connect(_ at:Double,_ link:String="Bluetooth wand-sense-31") {
        add(at,"SENSE_CONNECTED "+link+" program complete knownZero false")
    }
    mutating func press(_ pin:Int,_ at:Double) {counts[pin]+=2;report(at)}
    mutating func begin(_ at:Double) {
        add(at,"BUTTON_CHECK started")
        levels=Array(repeating:0,count:11);counts=levels
        report(at)
    }
    // The board resets its counters and pulls every other input up.
    mutating func pullUp() {
        levels=Array(repeating:1,count:11);levels[6]=0;levels[3]=0
        counts=Array(repeating:0,count:11)
    }
    mutating func learn(_ at:Double) {
        begin(at);press(6,at+23)
        pullUp();report(at+24)
        press(3,at+66);press(8,at+83)
    }
    mutating func expire(_ at:Double,recording:Bool=true) {
        if recording {add(at+141,"RECORDING_STATE true")}
        press(0,at+160)
        add(at+180,"BUTTON_CHECK timedOut")
    }
    mutating func lose(_ at:Double) {learn(at);expire(at)}
    // A retry with only baseline heartbeats, never a touch.
    mutating func emptyRetry(_ at:Double) {
        begin(at);report(at+10);report(at+20)
        add(at+180,"BUTTON_CHECK timedOut")
    }
}

func recover(_ log:Evidence,roster:Double = -60)->[Int]? {
    let found=WandLostSetup.recover(lines:log.text,board:board,rosterSince:base.addingTimeInterval(roster),now:Date())
    // A draft is never ready to save. The real board must supply its own rest.
    if let found {precondition(found.board==board && found.draft.code==nil && !found.draft.ready)}
    return found?.draft.pins
}

var lost=Evidence()
lost.connect(0);lost.lose(10)
precondition(recover(lost)==roles)

var log=lost
log.add(195,"RECORDING_STATE false");log.emptyRetry(200)
precondition(recover(log)==roles,"an empty retry keeps the draft")
log.add(385,"SENSE_DISCONNECTED Bluetooth Bluetooth disconnected")
precondition(recover(log)==roles,"a sleeping Wand keeps the draft")
log.connect(390)
precondition(recover(log)==roles,"the same Wand can reconnect")
log.emptyRetry(400)
precondition(recover(log)==roles,"an empty retry after a reconnect keeps the draft")
for ending in ["cancelled","saved","saveFailed","pauseChanged"] {
    var ended=lost
    ended.begin(200);ended.add(210,"BUTTON_CHECK "+ending)
    precondition(recover(ended)==nil,ending)
}
log=lost;log.begin(200);log.press(6,210);log.add(380,"BUTTON_CHECK timedOut")
precondition(recover(log)==nil,"physical progress supersedes the draft")
print("PASS: sleep, reconnect and empty retries keep a complete setup")

for link in ["USB wand-sense-31","Bluetooth wand-sense-30","Bluetooth wand-sense-310"] {
    log=lost;log.connect(200,link)
    precondition(recover(log)==nil,link)
}
for boundary in ["STARTED 123 ACCESSIBILITY true","DIAGNOSTIC_LINES_DROPPED 2"] {
    log=lost;log.add(200,boundary)
    precondition(recover(log)==nil,boundary)
    log=Evidence();log.connect(0);log.learn(10);log.add(100,boundary);log.expire(10)
    precondition(recover(log)==nil,"gap inside the setup")
}
precondition(recover(lost,roster:5)==nil,"the roster changed after connecting")
log=lost;log.connect(210)
precondition(recover(log,roster:205)==nil,"a later trusted link can't vouch for an earlier one")
log=Evidence();log.connect(0);log.learn(10)
log.add(100,"SENSE_DISCONNECTED Bluetooth telemetry stopped");log.connect(110);log.expire(10)
precondition(recover(log)==nil,"two sessions never make one setup")
print("PASS: other links, restarts and gaps are refused")

log=Evidence();log.add(-5,"RECORDING_STATE true");log.connect(0);log.learn(10);log.expire(10,recording:false)
precondition(recover(log)==roles,"dictation can start before the Wand connects")
log=Evidence();log.connect(0);log.learn(10);log.expire(10,recording:false)
precondition(recover(log)==nil,"recording did not block this Save")
log=Evidence();log.add(-5,"RECORDING_STATE true");log.add(-3,"STARTED 123 ACCESSIBILITY true")
log.connect(0);log.learn(10);log.expire(10,recording:false)
precondition(recover(log)==nil,"recording is unknown after a restart")
print("PASS: recording is tracked independently of the link")

// The switch from pull-down to pull-up takes a radio round trip.
log=Evidence();log.connect(0);log.begin(10)
log.press(6,33);log.press(6,33)
log.pullUp();log.levels[6]=1;log.counts[6]=1;log.report(34)
log.levels[6]=0;log.counts[6]=2;log.report(35)
log.press(3,76);log.press(8,93);log.expire(10)
precondition(recover(log)==roles,"late touch reports don't end the setup")

var held=Evidence()
held.connect(0);held.begin(10);held.press(6,33)
held.pullUp();held.levels[8]=0;held.report(34)
held.levels[8]=1;held.counts[8]=1;held.report(35)
held.press(3,76);held.press(8,93);held.expire(10)
precondition(recover(held)==nil,"a key held during the switch has no rest level")
held.lose(200)
precondition(recover(held)==roles,"an unusable attempt doesn't hide a later complete one")

log=Evidence();log.connect(0);log.learn(10);log.press(0,160);log.press(5,165)
log.add(170,"RECORDING_STATE true");log.add(190,"BUTTON_CHECK timedOut")
precondition(recover(log)==nil,"a fifth key means top keys were expected")
log=Evidence();log.connect(0);log.learn(10);log.press(0,160);log.press(8,165)
log.add(170,"RECORDING_STATE true");log.report(180);log.add(190,"BUTTON_CHECK timedOut")
precondition(recover(log)==roles,"trying a learned key again is fine")
log=Evidence();log.connect(0);log.learn(10);log.press(0,160)
log.levels[8]=0;log.counts[8]+=1;log.report(165)
log.add(170,"RECORDING_STATE true");log.add(190,"BUTTON_CHECK timedOut")
precondition(recover(log)==nil,"a key was still held when setup ended")
print("PASS: only whole, released, four-role evidence makes a draft")

// The files Receiver 330 leaves behind, read once before the next status.
let dir=FileManager.default.temporaryDirectory.appendingPathComponent("wand-lost-setup-\(getpid())")
try! FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
defer {try? FileManager.default.removeItem(at:dir)}
func put(_ data:Data,_ file:String) {
    let url=dir.appendingPathComponent(file)
    try! data.write(to:url)
    try! FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
}
func attempt(_ total:Int)->[String:Any] {
    ["active":false,"phase":"timedOut","setup":true,"completed":0,"total":total]
}
func picker(_ name:String,locked:Bool=false)->[String:Any] {
    let row:[String:Any]=["name":name,"selected":true,"preferred":true]
    return ["locked":locked,"options":[row]]
}
func load(_ edit:(inout [String:Any])->Void={_ in})->[Int]? {
    let wiring:[String:String]=[:]
    var status:[String:Any]=["versions":["build":"330"],"buttonCheck":attempt(4),
                             "wiring":wiring,"wandSelection":picker(owner)]
    edit(&status)
    put(try! JSONSerialization.data(withJSONObject:status),"status.json")
    let before=try! FileManager.default.contentsOfDirectory(atPath:dir.path).sorted()
    let found=WandLostSetup.load(in:dir)
    precondition(try! FileManager.default.contentsOfDirectory(atPath:dir.path).sorted()==before,"nothing is saved")
    return found?.draft.pins
}
let device=dir.appendingPathComponent("sense-device.json")
try! WandSenseRoster(id:board,names:[board:owner],preferred:board).save(device)
try! FileManager.default.setAttributes([.modificationDate:base.addingTimeInterval(-60)],ofItemAtPath:device.path)
put(Data(lost.text.utf8),"receiver.log")
precondition(load()==roles)
precondition(load({$0["wiring"]=nil})==roles,"330 omits wiring while the Wand is asleep")
precondition(load({$0["wiring"]=["mouse":"D3"]})==nil,"a saved layout is never replaced")
precondition(load({$0["wiring"]="unknown"})==nil)
precondition(load({$0["buttonCheck"]=attempt(5)})==nil,"top keys are not a four-role setup")
precondition(load({$0["versions"]=["build":"331"]})==nil,"only Receiver 330 lost setups this way")
precondition(load({$0["wandSelection"]=picker(owner,locked:true)})==nil)
precondition(load({$0["wandSelection"]=picker("Another Wand")})==nil)
let half=lost.lines.count/2
put(Data((lost.lines.prefix(half).joined(separator:"\n")+"\n").utf8),"receiver.previous.log")
put(Data((lost.lines.dropFirst(half).joined(separator:"\n")+"\n").utf8),"receiver.log")
precondition(load()==roles,"log rotation can split one setup")
try! FileManager.default.removeItem(at:dir.appendingPathComponent("receiver.previous.log"))
precondition(load()==nil,"half a setup is not evidence")
print("PASS: lost setup returns as a draft for the same Wand and writes nothing")
