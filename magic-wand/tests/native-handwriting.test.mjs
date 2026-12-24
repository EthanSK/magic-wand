// Exercise the receiver's real button state and PencilKit drawing without a
// live input owner, keyboard output or a window. — GPT-6.3 Astra
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

test('handwriting keeps dots, waits for both releases and rejects stale text', {skip:process.platform!=='darwin'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'wand-ink-'));
  const local=path=>fileURLToPath(new URL(path,import.meta.url));
  try {
    // PencilKit assigns a document replica ID using the bundle identifier.
    // Use a disposable test identity, distinct from the installed receiver.
    const bundle=join(dir,'TestInk.app','Contents');
    mkdirSync(join(bundle,'MacOS'),{recursive:true});
    writeFileSync(join(bundle,'Info.plist'),'<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.wand.ink-test</string><key>CFBundleExecutable</key><string>TestInk</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>');
    const binary=join(bundle,'MacOS','TestInk');
    const build=spawnSync('swiftc',['-parse-as-library',local('../receiver/Sources/WandWriting.swift'),
      local('fixtures/native-handwriting.swift'),'-o',binary],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const result=spawnSync(binary,[],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/handwriting passed/);
  } finally {rmSync(dir,{recursive:true,force:true});}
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
${writing.slice(writing.indexOf('struct WandWritingButtons'),writing.indexOf('\n}',writing.indexOf('struct WandWritingButtons'))+2)}
enum WandSenseButtons { static let mouseButton = 1, hudButton = 2, speechButton = 4 }
class WandWritingSession {
    var actions=[WandWritingButtons.Action]()
    init(fromHUD: Bool,didEnd:(WandWritingSession)->Void){precondition(fromHUD)}
    func send(_ action:WandWritingButtons.Action, at:Double){actions.append(action)}
}
struct WandInputLane {static let shared=Self();func async(_ block:()->Void){block()}}
struct Outputs {func cancel(){};func follow(_ b:Bool){}}
class Rig {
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
    var senseRoleRouter=(hasReplacementKeys:true,hasSwappedControls:false,hasHeldControls:false,circleDown:false)
    let touchRecenter=Outputs(), dwell=Outputs()
    func log(_ items:Any...) {}
    func stopWriting(){handwriting=nil;writingButtons.cancel()}
    func endScreenshot(reason:String,contextActive:Bool){fatalError()}
    func closeHUD(reason:String,notifyNative:Bool){precondition(!notifyNative);hudSession=false}
    func takeScreenshotPointer(follow:String){}
    func status(){}
${methods}
}
if #available(macOS 27, *) {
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
