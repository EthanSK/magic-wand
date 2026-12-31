// Exercise the receiver's real button state and PencilKit drawing without a
// live input owner, keyboard output or a window. — GPT-6.3 Astra
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const local=path=>fileURLToPath(new URL(path,import.meta.url));
function runInk(check){
  const dir=mkdtempSync(join(tmpdir(),'wand-ink-'));
  try {
    // PencilKit assigns a document replica ID using the bundle identifier.
    // Use a disposable test identity, distinct from the installed receiver.
    const bundle=join(dir,'TestInk.app','Contents');
    mkdirSync(join(bundle,'MacOS'),{recursive:true});
    writeFileSync(join(bundle,'Info.plist'),'<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.wand.ink-test</string><key>CFBundleExecutable</key><string>TestInk</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>');
    const binary=join(bundle,'MacOS','TestInk');
    const build=spawnSync('swiftc',['-parse-as-library',local('../receiver/Sources/WandWriting.swift'),
      check(dir),'-o',binary],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const result=spawnSync(binary,[],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/handwriting passed/);
  } finally {rmSync(dir,{recursive:true,force:true});}
}

test('handwriting keeps dots, waits for both releases and rejects stale text', {skip:process.platform!=='darwin'},()=>{
  runInk(()=>local('fixtures/native-handwriting.swift'));
});

// A screenshot must not cost Ethan a letter or leave a dot behind. A stray
// mark must not shrink the word PencilKit has to read. — Claude Opus 5.6
test('a screenshot drops only its own dot and a stray mark keeps the letters readable', {skip:process.platform!=='darwin'},()=>{
  runInk(dir=>{
    const file=join(dir,'check.swift');
    writeFileSync(file,`import Foundation
import PencilKit
@main enum LiftCheck {
    static func main() {
        var pad = WandWritingPad()
        pad.place(in: CGSize(width: 2560, height: 1440), at: CGPoint(x: 400, y: 400))
        pad.down(1); pad.move(0, 150, 1.2); pad.up()
        let shown = pad.revision, tip = pad.tip
        precondition(pad.accept("l", for: shown))
        pad.down(2); pad.move(12, 9, 2.05); pad.lift()
        precondition(pad.tip == tip && pad.strokes.count == 1 && pad.current.isEmpty)
        precondition(pad.revision == shown && pad.preview == "l")
        pad.lift()
        precondition(pad.strokes.count == 1 && pad.revision == shown)
        pad.down(2.6); pad.move(92, 39, 2.64); pad.discardTip()
        precondition(pad.strokes.count == 1 && pad.tip == tip && pad.preview == "l")
        pad.down(3); pad.move(60, 10, 3.1); pad.lift()
        precondition(pad.strokes.count == 2 && pad.current.isEmpty && pad.preview.isEmpty)
        if #available(macOS 27, *) {
            func stroke(_ points: [CGPoint]) -> WandWritingPad.Stroke {
                points.map { WandWritingPad.Sample(point: $0, time: Double($0.y) / 100) }
            }
            func height(_ strokes: [WandWritingPad.Stroke]) -> CGFloat {
                let path = WandPencil.drawing(strokes).strokes[0].path
                return path[1].location.y - path[0].location.y
            }
            let letter = stroke([CGPoint(x: 100, y: 100), CGPoint(x: 100, y: 250)])
            let next = stroke([CGPoint(x: 180, y: 100), CGPoint(x: 180, y: 250)])
            precondition(abs(height([letter, next]) - 20) < 0.01)
            // Before the fix this letter reached PencilKit 4 points tall.
            let missed = stroke([CGPoint(x: 700, y: 850)])
            precondition(height([letter, missed]) > 13)
            let colon = WandPencil.drawing([stroke([CGPoint(x: 100, y: 100)]), stroke([CGPoint(x: 100, y: 160)])]).strokes
            precondition(abs(colon[1].path[0].location.y - colon[0].path[0].location.y - 20) < 0.01)
        }
        print("handwriting passed")
    }
}
`);
    return file;
  });
});

// Cover the crossover the pen-only fixture cannot see. Use the real HUD
// entry and raw mask methods, substituting only the panel and I/O.
test('Draw to text owns the physical mouse switch during dictation', {skip:process.platform!=='darwin'},async()=>{
  const {readFileSync}=await import('node:fs');
  const source=name=>readFileSync(new URL('../receiver/Sources/'+name+'.swift',import.meta.url),'utf8');
  const sense=source('WandReceiverSense'),writing=source('WandWriting');
  const dir=mkdtempSync(join(tmpdir(),'wand-writing-entry-'));
  try {
    const main=join(dir,'main.swift'),exe=join(dir,'entry');
    const methods=sense.slice(sense.indexOf('    var writingSupported:'),sense.indexOf('\n}',sense.indexOf('    func writingMask(')));
    assert.match(methods,/func writeFromHUD/);
    writeFileSync(main,`import Foundation
import CoreGraphics
${writing.slice(writing.indexOf('struct WandWritingButtons'),writing.indexOf('\n}',writing.indexOf('struct WandWritingButtons'))+2)}
enum WandSenseButtons { static let mouseButton = 1, hudButton = 2, speechButton = 4 }
class WandWritingSession {
    func showExitHint(_ enabled:Bool) {}
    var history: Int?
    var actions=[WandWritingButtons.Action]()
    var penPoint:CGPoint?
    init(fromHUD: Bool,didEnd:(WandWritingSession)->Void){precondition(fromHUD)}
    func send(_ action:WandWritingButtons.Action, at:Double){actions.append(action)}
}
struct WandInputLane {static let shared=Self();func async(_ block:()->Void){block()}}
struct Outputs {func cancel(){};func follow(_ b:Bool){}}
class Rig {
    let writingHistory = 0
    var ready=true, restoring=false, hudSession=true, acceptHUDContext=true, hudButtonHeld=false
    var screenshotActive=false, scrollActive=false, buttons=0, selectedReviewMode:String?
    var handwriting:WandWritingSession?, writingButtons=WandWritingButtons()
    var hudButtonLastRelease=0.0, hudButtonTap:Timer?, hudButtonClosedTap=false, dwellTimer:Timer?
    var recording=Recording(),actionPause=Pause(),pointerInputPolicy=Touch(),heldScroll=Scroll(),pointerRouter=Router()
    struct Recording {var isRecording=true}
    struct Pause {var paused=false}
    struct Touch {var requiresTouch=true}
    struct Scroll {var active=false}
    struct Router {var mouseButtonHeld=false}
    var screenshot=(isTracing:false,ownsPointer:false)
    var senseRoleRouter=(hasReplacementKeys:true,hasSwappedControls:false,hasHeldControls:false,circleDown:false,mouseClaimed:false)
    let touchRecenter=Outputs(), dwell=Outputs()
    // Screenshots stay off here. The next test covers them.
    let hudHoldSeconds = 0.14, hudDoubleClickInterval = 0.3
    enum Flag {case circleScreenshot,writingScreenshots,writingDoubleClickExit,heldShortcuts}
    var debugControlFlags=[Flag:Bool]()
    func startTrace(at:CGPoint,now:Double){fatalError()}
    func circleKey(wasDown:Bool,down:Bool,other:Int,at:Double){fatalError()}
    func currentPointerOrigin()->CGPoint {.zero}
    func log(_ items:Any...) {}
    func stopWriting(){handwriting=nil;writingButtons.cancel()}
    func endScreenshot(reason:String,contextActive:Bool){fatalError()}
    func closeHUD(reason:String,notifyNative:Bool){precondition(!notifyNative);hudSession=false}
    func takeScreenshotPointer(follow:String){}
    func status(){}
${methods}
}
if #available(macOS 27, *) {
    // A double click exits without inserting, reopening the HUD or passing
    // a press to the desktop. A hold, stroke, screenshot or mouse press breaks it.
    for kind in ["double","voice","disabled","held","far","stroke","second stroke","other","synthetic","repeat","held second"] {
        let rig=Rig()
        rig.debugControlFlags[.writingDoubleClickExit] = kind != "disabled"
        rig.writeFromHUD()
        let pen=rig.handwriting!
        let speech = kind == "voice" ? 4 : 0
        func press(_ bits:Int,_ t:Double,_ synthetic:Bool=false) {
            let mapped = rig.writingMask(bits | speech,synthetic:synthetic,at:t)
            precondition(mapped==speech,kind)
        }
        press(0,0)
        press(2,1)
        precondition(pen.actions == [.open,.down])
        if kind == "repeat" { press(2,1.01) }
        if kind == "stroke" { rig.writingButtons.noteMotion(50,5);rig.writingButtons.noteMotion(-50,-5) }
        press(0,kind == "held" ? 1.29 : 1.06)
        precondition(rig.handwriting === pen && pen.actions == [.open,.down,.up])
        if kind == "other" {press(1,1.11);press(0,1.13)}
        if kind == "synthetic" {press(2,1.12,true);press(0,1.14,true)}
        let t = kind == "far" ? 1.5 : 1.32
        press(2,t)
        if kind == "second stroke" {rig.writingButtons.noteMotion(0,-40)}
        press(0,t+(kind == "held second" ? 0.24 : 0.06))
        let exited=["voice","double","repeat"].contains(kind)
        precondition((rig.handwriting == nil) == exited,kind)
        precondition(!rig.writingButtons.draining && !rig.writingButtons.drawing,kind)
        precondition(!pen.actions.contains(.submit) && !rig.hudSession,kind)
        if exited {
            precondition(rig.writingMask(1,synthetic:false,at:2)==nil)
        }
    }
    for voice in [true,false] {
        let rig=Rig()
        rig.recording.isRecording=voice
        rig.writeFromHUD()
        precondition(!rig.hudSession && rig.recording.isRecording==voice)
        let pen=rig.handwriting!
        // The button arrives before Agent Flow reports recording. Press it
        // both between strokes and with the mouse switch held. — GPT-6.3 Astra
        let speech=WandSenseButtons.speechButton
        let mouse=WandSenseButtons.mouseButton
        precondition(rig.writingMask(speech,synthetic:false,at:0.1)==speech)
        precondition(rig.writingMask(0,synthetic:false,at:0.2)==0)
        precondition(rig.handwriting === pen && pen.actions == [.open])
        precondition(rig.writingMask(1,synthetic:false,at:1)==0 && rig.writingButtons.drawing)
        precondition(rig.writingMask(mouse | speech,synthetic:false,at:1.1)==speech)
        rig.recording.isRecording.toggle()
        precondition(rig.writingMask(1,synthetic:false,at:2)==0)
        precondition(rig.writingMask(0,synthetic:false,at:3)==0 && !rig.writingButtons.drawing)
        precondition(rig.writingMask(mouse,synthetic:false,at:3.1)==0)
        precondition(rig.writingMask(speech,synthetic:false,at:3.2)==speech)
        precondition(rig.writingMask(0,synthetic:false,at:3.3)==0)
        precondition(rig.handwriting === pen && pen.actions == [.open,.down,.up,.down,.up])
        rig.actionPause.paused=true
        _=rig.writingMask(0,synthetic:false,at:4)
        precondition(rig.handwriting==nil)
    }
    for block in 0...6 {
        let r=Rig()
        switch block {
        case 0: r.screenshot.ownsPointer=true
        case 1: r.actionPause.paused=true
        case 2: r.hudButtonHeld=true
        case 3: r.senseRoleRouter.hasHeldControls=true
        case 4: r.acceptHUDContext=false
        case 5: r.selectedReviewMode="files"
        default: r.heldScroll.active=true
        }
        r.writeFromHUD()
        precondition(r.handwriting==nil)
    }
}
print("entry checked")`);
    const build=spawnSync('swiftc',[main,'-o',exe],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const result=spawnSync(exe,[],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/entry checked/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

// Ethan: "while I'm in draw to text, I should still be able to do screenshots".
// Use the real key router, writing state and mask methods. Only the page, the
// screenshot line and the native input are stand-ins. — Claude Opus 5.6
test('Draw to text stays open for the usual screenshot keys', {skip:process.platform!=='darwin'},async()=>{
  const {readFileSync}=await import('node:fs');
  const source=name=>readFileSync(new URL('../receiver/Sources/'+name+'.swift',import.meta.url),'utf8');
  const sense=source('WandReceiverSense'),writing=source('WandWriting'),wire=source('WandSenseProtocol');
  const cut=(text,from,to)=>{
    const start=text.indexOf(from);assert(start>=0,from);
    const end=text.indexOf(to,start);assert(end>start,to);
    return text.slice(start,end);
  };
  const type=(text,name)=>cut(text,name,'\n}')+'\n}\n';
  const methods=cut(sense,'    func writingChord(','    /// On the normal touch layout')+
    sense.slice(sense.indexOf('    var writingSupported:'),sense.indexOf('\n}',sense.indexOf('    func writingMask(')));
  const dir=mkdtempSync(join(tmpdir(),'wand-writing-shot-'));
  try {
    const main=join(dir,'main.swift'),exe=join(dir,'shot');
    writeFileSync(main,`import Foundation
import CoreGraphics
${type(wire,'enum WandSenseButtons {')}
${type(wire,'enum WandSenseControlRoles {')}
enum WandSenseSession { static let liveGap = 0.25 }
${type(writing,'struct WandWritingButtons {')}
class WandWritingSession {
    func showExitHint(_ enabled:Bool) {}
    var history: Int?
    var actions=[WandWritingButtons.Action]()
    var penPoint:CGPoint?=CGPoint(x:640,y:360)
    init(fromHUD:Bool,didEnd:(WandWritingSession)->Void){}
    func send(_ action:WandWritingButtons.Action,at:Double){actions.append(action)}
}
struct WandInputLane {static let shared=Self();func async(_ block:()->Void){block()}}
struct Outputs {func cancel(){};func follow(_ b:Bool){}}
class Rig {
    let writingHistory = 0
    var ready=true, restoring=false, hudSession=true, acceptHUDContext=true, hudButtonHeld=false
    var screenshotActive=false, scrollActive=false, buttons=0, selectedReviewMode:String?
    var handwriting:WandWritingSession?, writingButtons=WandWritingButtons()
    var hudButtonLastRelease=0.0, hudButtonTap:Timer?, hudButtonClosedTap=false, dwellTimer:Timer?
    var actionPause=Pause(),pointerInputPolicy=Touch(),heldScroll=Scroll(),pointerRouter=Router()
    struct Pause {var paused=false}
    struct Touch {var requiresTouch=true}
    struct Scroll {var active=false}
    struct Router {var mouseButtonHeld=false}
    let hudHoldSeconds = 0.14, hudDoubleClickInterval = 0.3
    enum Flag {case circleScreenshot,writingScreenshots,writingDoubleClickExit,heldShortcuts}
    var debugControlFlags=[Flag:Bool]()
    var screenshot=(isTracing:false,ownsPointer:false)
    var senseRoleRouter=WandSenseRoleRouter(firmware:29)
    let touchRecenter=Outputs(), dwell=Outputs()
    var started=[CGPoint](),captured=0,cancelled=0
    func startTrace(at point:CGPoint,now:Double){started.append(point);screenshot=(true,true)}
    func circleKey(wasDown:Bool,down:Bool,other:Int,at now:Double) {
        if down && other==0 {return}
        if other==0 {captured+=1} else {cancelled+=1}
        screenshot=(false,false)
    }
    func currentPointerOrigin()->CGPoint {fatalError("the pencil knows where it is")}
    func log(_ items:Any...) {}
    func stopWriting(){handwriting=nil;writingButtons.cancel()}
    func endScreenshot(reason:String,contextActive:Bool){fatalError()}
    func closeHUD(reason:String,notifyNative:Bool){hudSession=false}
    func takeScreenshotPointer(follow:String){}
    func status(){}
    // The same calls senseLine makes for a frame and for a key report.
    @discardableResult func mouse(_ down:Bool,_ now:Double)->Int? {
        let mapped=senseRoleRouter.frame(down ? 1:0,at:now,allowShortcut:heldShortcuts && writingMayShoot && !writingButtons.drawing,heldShortcuts:heldShortcuts)
        return writingMask(mapped,synthetic:false,at:now)
    }
    private var up=[String:Bool](),count=[String:Int]()
    func keys(_ held:Set<String>,_ now:Double,paired:Bool=false)->[Int?] {
        var text="in"
        for pin in ["D6","D7","D8","D9"] {
            let high = !held.contains(pin)
            if let before=up[pin],before != high {count[pin,default:0]+=1}
            up[pin]=high
            text+=" "+pin+"="+(high ? "1":"0")+":"+String(count[pin,default:0])
        }
        if paired {text += " D2=1:21"}
        let allow=writingChord(text,at:now)
        let steps=senseRoleRouter.keySteps(text,at:now,allowShortcut:allow,allowReverse:false,writingPair:allow,writingSpeechFirst:heldShortcuts && writingMayShoot && !writingButtons.drawing && !allow,heldMouse:heldShortcuts)
        return steps.map {writingMask($0.mask,synthetic:false,at:now,top:$0.circle)}
    }
${methods}
}
func opened(layout:WandSenseKeyLayout?=nil,flag:Bool=true)->(Rig,WandWritingSession) {
    let rig=Rig()
    rig.senseRoleRouter=WandSenseRoleRouter(firmware:29,layout:layout)
    rig.debugControlFlags=[.circleScreenshot:true,.writingScreenshots:flag]
    rig.writeFromHUD()
    _=rig.keys([],0)
    rig.mouse(false,0.01)
    return (rig,rig.handwriting!)
}
let speech="D7",menu="D9",topLeft="D6"
if #available(macOS 27, *) {
    // Real counted reports from the HUD button in both entry modes. A
    // moving hand can leave one small dot and one very long slash. The
    // shortcut is the two fast button presses, not the shape of the ink.
    for fromHUD in [true, false] {
      for motions in [[0,0], [510,110], [9,140], [120,55], [380,0]] {
        let rig=Rig()
        let corners=WandSenseKeyLayout(firmware:29,positions:["top-left":"D6","top-right":"D8","bottom-left":"D9","bottom-right":"D7"])!
        rig.senseRoleRouter=WandSenseRoleRouter(firmware:29,layout:fromHUD ? nil : corners)
        rig.debugControlFlags=[.circleScreenshot:true,.writingScreenshots:true,.writingDoubleClickExit:true]
        if fromHUD { rig.writeFromHUD() } else { rig.hudSession=false }
        _=rig.keys([],0)
        rig.mouse(false,0.01)
        if !fromHUD {
            _=rig.keys([menu,topLeft],0.05)
            _=rig.keys([],0.15)
        }
        let pen=rig.handwriting!
        precondition(rig.keys([menu],1)==[0])
        rig.writingButtons.noteMotion(Double(motions[0]),0)
        precondition(rig.keys([],1.08)==[0])
        precondition(rig.handwriting === pen)
        precondition(rig.keys([menu],1.18)==[0])
        rig.writingButtons.noteMotion(0,-Double(motions[1]))
        precondition(rig.keys([],1.25)==[0])
        precondition(rig.handwriting==nil && !rig.writingButtons.draining && rig.started.isEmpty)
        precondition(!pen.actions.contains(.submit))
        precondition(rig.keys([],1.31).allSatisfy { $0 == nil || $0 == 0 })
      }
    }
    for (duration, pause) in [(0.19,0.05), (0.08,0.24), (0.6,0.08)] {
        let (rig,pen) = opened()
        rig.debugControlFlags[.writingDoubleClickExit] = true
        for t in [1.0, 1.0 + duration + pause] {
            _ = rig.keys([menu],t)
            rig.writingButtons.noteMotion(80,25)
            rig.writingButtons.noteMotion(-80,-25)
            _ = rig.keys([],t+duration)
        }
        precondition(rig.handwriting === pen && pen.actions == [.open,.down,.up,.down,.up])
    }
    // Mouse button first, then either key up first. The dot goes, the page
    // stays, and the next press writes again.
    for mouseUpFirst in [false,true] {
        let (rig,pen)=opened()
        precondition(rig.mouse(true,1)==0 && pen.actions==[.open,.down])
        precondition(rig.keys([speech],1.05)==[0])
        precondition(pen.actions==[.open,.down,.discardStroke] && rig.started==[CGPoint(x:640,y:360)])
        precondition(rig.mouse(true,1.3)==0 && rig.captured==0 && !rig.writingButtons.lower())
        if mouseUpFirst {
            rig.mouse(false,1.4)
            precondition(rig.captured==0)
            _=rig.keys([],1.5)
        } else {
            _=rig.keys([],1.4)
            precondition(rig.captured==1)
            rig.mouse(true,1.45);rig.mouse(false,1.5)
        }
        precondition(rig.captured==1 && rig.cancelled==0 && rig.started.count==1)
        precondition(rig.handwriting === pen && pen.actions==[.open,.down,.discardStroke])
        precondition(rig.writingButtons.lower() && !rig.writingButtons.lower())
        precondition(rig.mouse(true,2)==0 && pen.actions.last == .down)
        rig.mouse(false,2.1)
        precondition(pen.actions.last == .up)
    }
    do { // Both buttons on one report even before the separate mouse frame.
        let (rig,pen)=opened()
        precondition(rig.keys([speech],1,paired:true)==[0])
        precondition(rig.started.count==1 && rig.senseRoleRouter.pendingSpeech==nil)
        rig.mouse(true,1.01);rig.mouse(false,1.3)
        _=rig.keys([],1.4)
        precondition(rig.captured==1 && rig.handwriting === pen)
    }
    for mouseFirstUp in [true,false] {
        let (rig,pen)=opened()
        rig.debugControlFlags[.heldShortcuts]=true
        precondition(rig.keys([speech],1)==[4] && rig.senseRoleRouter.pendingSpeech==nil)
        rig.mouse(true,6)
        precondition(rig.started.count==1 && !rig.writingButtons.drawing)
        if mouseFirstUp {rig.mouse(false,6.5)}
        _=rig.keys([],7)
        if !mouseFirstUp {
            precondition(rig.captured==0 && rig.senseRoleRouter.circleDown)
            rig.mouse(false,7.5)
        }
        precondition(rig.handwriting === pen && pen.actions==[.open,.lift] && rig.captured==1 && rig.cancelled==0)
    }
    do { // Speech alone must never wait for a second key.
        let (rig,pen)=opened()
        precondition(rig.keys([speech],1)==[4] && rig.senseRoleRouter.pendingSpeech==nil)
        precondition(rig.keys([],1.4)==[0])
        precondition(rig.keys([speech],2)==[4] && rig.keys([],2.03)==[0])
        precondition(pen.actions==[.open] && rig.started.isEmpty)
    }
    do { // Speech during a real stroke starts at once and never cuts it
        let (rig,pen)=opened()
        rig.mouse(true,1)
        precondition(rig.keys([speech],1.1)==[4] && rig.writingButtons.drawing)
        precondition(rig.keys([],1.2)==[0])
        rig.mouse(false,1.3)
        precondition(pen.actions==[.open,.down,.up] && rig.started.isEmpty)
    }
    do { // The menu key is still a second pen
        let (rig,pen)=opened()
        rig.mouse(true,1)
        precondition(rig.keys([menu],1.05)==[0])
        rig.mouse(false,1.1)
        precondition(rig.writingButtons.drawing)
        _=rig.keys([],1.2)
        precondition(pen.actions==[.open,.down,.up] && rig.started.isEmpty)
    }
    do { // Top left alone, but never in the middle of a stroke
        let corners=WandSenseKeyLayout(firmware:29,positions:["top-left":"D6","top-right":"D8","bottom-left":"D9","bottom-right":"D7"])!
        let (rig,pen)=opened(layout:corners)
        precondition(rig.keys([topLeft],1)==[0] && rig.started.count==1)
        _=rig.keys([],1.3)
        precondition(rig.captured==1)
        rig.mouse(true,2)
        _=rig.keys([topLeft],2.1)
        rig.mouse(false,2.2);rig.mouse(false,2.25)
        _=rig.keys([],2.3)
        precondition(rig.started.count==1 && pen.actions==[.open,.lift,.down,.up])
    }
    do { // macOS's own selector gets the real button, then gives it back
        let (rig,pen)=opened()
        rig.mouse(true,1);rig.mouse(false,1.1)
        rig.screenshotActive=true;rig.screenshot=(false,true);rig.liftPen(at:1.2)
        precondition(rig.mouse(false,1.25)==0 && rig.mouse(true,1.3)==1 && rig.mouse(false,1.4)==0)
        precondition(rig.mouse(true,1.5)==1)
        rig.screenshotActive=false;rig.screenshot=(false,false);rig.liftPen(at:1.6)
        rig.pointerRouter.mouseButtonHeld=true
        precondition(rig.mouse(true,1.65)==0 && rig.handwriting === pen)
        rig.pointerRouter.mouseButtonHeld=false
        rig.mouse(false,1.7)
        precondition(pen.actions==[.open,.down,.up,.lift,.lift])
        rig.mouse(true,1.8)
        precondition(pen.actions.last == .down)
    }
    do { // Pausing in the middle of a screenshot still closes the page
        let (rig,_)=opened()
        rig.mouse(true,1);_=rig.keys([speech],1.05)
        precondition(rig.screenshot.isTracing)
        rig.actionPause.paused=true
        rig.mouse(true,1.2)
        precondition(rig.handwriting==nil)
    }
    do { // Off, the keys do what they did before
        let (rig,pen)=opened(flag:false)
        rig.mouse(true,1)
        precondition(rig.keys([speech],1.1)==[4])
        precondition(rig.started.isEmpty && pen.actions==[.open,.down])
    }
}
print("shots checked")`);
    const build=spawnSync('swiftc',[main,local('../receiver/Sources/WandSenseSpeechButtons.swift'),'-o',exe],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const result=spawnSync(exe,[],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/shots checked/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
