// Two known identities with a symbol collision. Connection order must not matter.
let a="aaaaaaaaaaaaaaaa", b="bbbbbbbbbbbbbbba", c="ccccccccccccccca"
final class Link {
    struct Identity {var id:String}
    enum Route:String {case bluetooth="Bluetooth",usb="USB"}
    var choices=[a:"a"], wired=[String](), standbyIDs=Set<String>()
    var roster:WandSenseRoster?=WandSenseRoster(id:a,names:[a:"Older"],preferred:a)
    var info:Identity?=Identity(id:a), pinnedID:String?=a, fixedID:String?
    var active:Route? = .bluetooth
    var switching=false, switchFailed=false, unavailablePorts=0
    var calls=[String]()
    var levels=[a:"43%", b:"39%"]
    func batteryLabel(_ id:String)->String {levels[id] ?? "Battery unknown"}
    func radioEligible(_ id:String)->Bool {id==a || id==b}
    func choose(_ id:String)->Bool {calls.append(id);return true}
}
struct State {var sampling=false,isRecording=false,ownsPointer=false,mouseButtonHeld=false,hasHeldControls=false;var active=false, learning:Bool?, layout:Bool?=true}
final class Test {
    enum Flag {case autoSwitchWands}
    struct Update {var busy=false;func active(at:Double)->Bool {busy}}
    struct Controls {
        var speechPressed=false, isActive=false, isHeld=false, draining=false
    }
    var debugControlFlags:[Flag:Bool]=[.autoSwitchWands:true], updateWork=Update()
    var controls=Controls(), context=Controls(), review=Controls(), writingButtons=Controls()
    var buttons=0,learningWiring=false,scrollActive=false,hiddenReviewPending=false,hiddenReviewOperating=false
    var selectedReviewMode:Bool?,wandShortcutMode:Bool?,op1Aim:Bool?
    var hudButtonTap:Timer?, pendingRecenter:Timer?
    var permitsTakeover:Bool {acceptsOtherWand}
    var senseLink:Link?=Link()
    var isSense=true,selectionLocked=false,canSwitchWand=true,flexibleWiring=false,waitingForRelease=false
    struct Pause {var paused=false}
    var actionPause=Pause(),ready=true,restoring=false
    var senseTransport:Bool?=true,handwriting:Bool?
    var hudSession=false,hudButtonHeld=false,screenshotActive=false
    var deskCalibration=State(),recording=State(),screenshot=State(),heldScroll=State(),pointerRouter=State()
    var buttonCheck=State(),senseRoleRouter=State()
    func saveRoster(_ value:WandSenseRoster)->Bool {senseLink?.roster=value;return true}
    // Receiver methods
}
extension State {
    var holdingDebug:Bool {false}
    var pendingSpeech:Bool? {nil}
}
let t=Test(), link=t.senseLink!
precondition(t.wandPicker.options.count==1 && t.wandPicker.current=="Older")
link.roster=WandSenseRoster(id:b,names:[b:"Newer",a:"Older"],preferred:b)
link.choices[b]="b"
func item(_ token:String)->WandPicker.Option {t.wandPicker.options.first{$0.token==token}!}
let older=item("a").emoji,newer=item("b").emoji
precondition(item("a").state=="In use")
precondition(t.permitsTakeover && item("a").battery=="43%" && item("b").battery=="39%")
t.waitingForRelease=true
precondition(item("a").state=="Release to start" && !t.permitsTakeover)
t.flexibleWiring=true;t.senseRoleRouter.layout=nil
precondition(item("a").state=="Needs setup" && !item("a").label.contains("In use"))
t.actionPause.paused=true
precondition(item("a").state=="Paused")
t.buttonCheck.active=true;t.buttonCheck.learning=true
precondition(item("a").state=="Setting up" && t.wandPicker.note.contains("setup"))
t.buttonCheck.learning=nil
precondition(t.wandPicker.note.contains("checking"))
t.buttonCheck.active=false
t.recording.isRecording=true
precondition(!t.wandPicker.note.contains("recording"))
t.controls.speechPressed=true
precondition(t.wandPicker.note.contains("recording"))
t.controls.speechPressed=false
t.recording.isRecording=false
t.hudSession=true
precondition(t.wandPicker.note.contains("HUD"))
t.hudSession=false
t.deskCalibration.sampling=true
precondition(t.wandPicker.note.contains("calibration"))
t.deskCalibration.sampling=false
t.screenshot.ownsPointer=true
precondition(t.wandPicker.note.contains("screenshot"))
t.screenshot.ownsPointer=false
t.senseTransport=nil
precondition(!t.wandPicker.note.contains("Connected."))
t.senseTransport=true
t.actionPause.paused=false;t.waitingForRelease=false;t.flexibleWiring=false;t.buttonCheck=State()
t.senseRoleRouter=State()
precondition(!older.isEmpty && !newer.isEmpty && older != newer)
precondition(item("b").available && !item("b").connected && item("b").preferred && !item("b").active)
precondition(item("a").connected && item("a").active && !item("a").preferred)
link.standbyIDs=[b]
precondition(item("b").connected && item("b").link=="Bluetooth" && !item("b").active)
link.wired=[b]
precondition(item("b").link=="USB" && t.wandPicker.options.count==2)
link.wired=[b,b]
precondition(!item("b").available && item("b").battery=="Battery unknown")
link.wired=[c];link.choices=[b:"b",a:"a",c:"c"]
precondition(item("a").emoji==older && item("b").emoji==newer && ![older,newer].contains(item("c").emoji))
t.selectionLocked=true
precondition(!t.chooseWand("use.b"))
t.selectionLocked=false;t.canSwitchWand=false
precondition(!t.chooseWand("use.b") && link.calls.isEmpty)
t.canSwitchWand=true
precondition(!t.chooseWand("use.expired") && t.chooseWand("use.b"))
precondition(link.calls==[b] && link.roster?.preferred==b)
link.info=nil;link.active=nil;link.standbyIDs=[];link.pinnedID=b
precondition(t.wandPicker.current==nil && item("b").selected && !item("b").active)
link.info=Link.Identity(id:b);link.active = .bluetooth
link.levels[b]=nil
precondition(item("b").battery=="Battery unknown" && item("a").battery=="43%")
precondition(t.wandPicker.current==newer+" Newer" && !item("a").active && item("a").available)
precondition(t.chooseWand("prefer.a") && item("a").preferred && item("b").active && link.calls==[b])
precondition(WandPicker.currentReport(1,now:5) && WandPicker.currentReport(1,now:11))
precondition(!WandPicker.currentReport(nil,now:11) && !WandPicker.currentReport(1,now:14))
precondition(!WandPicker.currentReport(1,now:0))
print("PASS")
