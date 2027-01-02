// Inert held-input replays, synthetic editor trees and intercepted datagrams.
// No live application, Accessibility query, event injection or socket.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const sources = fileURLToPath(new URL('../receiver/Sources/', import.meta.url));
test('only the original contextual Code press can request a checked cursor-history move', () => {
  const source=readFileSync(join(sources,'main.swift'),'utf8');
  assert.match(source,/if applied, contextual, !drags, !self\.recenterGesture\.isSecondPress,[\s\S]{0,400}probe\.bundleIdentifier == "com\.microsoft\.VSCode"[\s\S]{0,300}heldScroll\.considerEditor/);
  assert.match(source,/heldTargetToken==boundary, !self\.heldScroll\.active,[\s\S]{0,160}sameEditor\(first,last\)/);
  assert.match(source,/finishNativeScroll\(cancelled:!released[^\n]+\n\s+WandPointerEffects\.sink\?\.endScrollFeedback\(\)\n\s+heldScroll\.finishEditorPress\(accepted:released && completedScroll && !scrollActive/);
  assert.match(source,/onCompletedHorizontal = \{[^\n]+\n\s+self\?\.heldScroll\.editorStrokeEnded/);
});

test('a single deliberate horizontal hold offers history only on release, without consuming native scroll', {skip:process.platform!=='darwin'}, () => {
  const source=readFileSync(join(sources,'main.swift'),'utf8');
  const callback=source.slice(source.indexOf('    private var allowsEditorHistory:'),
    source.indexOf('    let commands: [String]')).replaceAll('WandEditorHistory','InertTarget');
  const navigation=readFileSync(join(sources,'WandNavigationFeedback.swift'),'utf8');
  const direction=navigation.slice(navigation.indexOf('enum WandNavigationDirection:'),navigation.indexOf('enum WandNavigationPulse'));
  const gesture=source.slice(source.indexOf('struct WandNativeScrollGesture {'),
    source.indexOf('    private static func event(x:Int32')).replaceAll('CGEvent','InertEvent').replaceAll('CGScrollPhase','InertPhase');
  const code=`import Foundation
struct WandProbeWindow {
    var owner:Int32; var number:Int?; var frame:CGRect; var aboveDesktopApp:Bool
    static func inspect(at:CGPoint,on:DispatchQueue,tracks:Bool,_ body:@escaping ([WandProbeWindow])->Void) {
        fatalError("tests must never probe a live app")
    }
}
func expect(_ success: Bool, _ message:String, _ line:Int=#line) {
    if !success {print("line",line,message); exit(1)}
}
let anchor=CGPoint(x:280,y:150)
let area=CGRect(x:50,y:50,width:950,height:500)
let clip=CGRect(x:100,y:50,width:870,height:500)
let caret=CGRect(x:100,y:120,width:840,height:24)
let target=WandEditorHistory(owner:42,window:77,anchor:anchor)
typealias Part=WandEditorHistory.Part<Int>
func part(_ role:String,_ cls:Set<String>,_ rect:CGRect,_ parent:Int, _ subrole:String="") -> Part {
    Part(role:role,subrole:subrole,classes:cls,frame:rect,parent:parent)
}
let nodes=[
  1:part("AXTextArea",["native-edit-context"],caret,2),
  2:part("AXGroup",["overflow-guard"],area,3),
  3:part("AXGroup",["monaco-editor","focused"],area,4,"AXCodeStyleGroup"),
  4:part("AXGroup",["editor-instance"],area,5),
  6:part("AXGroup",["lines-content","monaco-editor-background"],clip,2)
]
func match(_ changes:[Int:Part]=[:], hit:Int=6, focus:Int=1,
           children:[Int]=[1,6],at:CGPoint=anchor)->WandEditorHistory.Layout? {
    WandEditorHistory(owner:42,window:77,anchor:at).match(hit:hit,focus:focus,same:==,
      read:{changes[$0] ?? nodes[$0]},children:{$0==2 ? children:nil})?.layout
}
expect(match() == .init(viewportWidth:870,lineHeight:24),"available width, never the underlying document width")
let tiny=CGRect(x:100,y:120,width:37,height:18)
let short=part("AXTextArea",["native-edit-context"],tiny,2)
let line=CGRect(x:100,y:121,width:37,height:16)
let canvas=part("AXGroup",["lines-content","monaco-editor-background"],CGRect(x:100,y:50,width:780,height:680),2)
let glyph=CGPoint(x:119,y:130)
let word=part("AXStaticText",[],line,1)
expect(match([1:short,6:canvas,7:word],hit:7,at:glyph) == .init(viewportWidth:780,lineHeight:18),"text child and visible viewport")
expect(match([1:short,6:canvas],hit:6) == .init(viewportWidth:780,lineHeight:18),"blank space on short line")
expect(match([1:short,7:word],hit:7)==nil,"point outside text")
expect(match([1:short,7:part("AXStaticText",[],line,2)],hit:7,at:glyph)==nil,"another text node")
expect(match([1:short,7:part("AXButton",[],line,1)],hit:7,at:glyph)==nil,"button inside input")
expect(match([1:short,7:part("AXStaticText",[],line,8),8:word],hit:7,at:glyph)==nil,"do not climb")
expect(match([1:part("AXTextArea",["native-edit-context"],tiny.offsetBy(dx:-6,dy:0),2)])==nil,"horizontal scroll offset remains native")
expect(match(hit:1,at:CGPoint(x:120,y:130)) != nil,"on focused row")
expect(match(hit:1)==nil && match(hit:7)==nil && match(focus:6)==nil,"unrelated control or invalid focus")
expect(match(at:CGPoint(x:55,y:150))==nil && match(at:CGPoint(x:130,y:549))==nil,"gutter or edge")
expect(match([3:part("AXGroup",["monaco-editor","focused","modified-in-monaco-diff-editor"],area,4,"AXCodeStyleGroup")])==nil,"diff pane")
expect(match([4:part("AXGroup",["editor-instance","notebook"],area,5)])==nil,"nested editor")
expect(match([4:part("AXGroup",["editor-instance","side-by-side-editor-container"],area,5)])==nil,"split pane")
expect(match([3:part("AXGroup",["monaco-editor"],area,4,"AXCodeStyleGroup")])==nil,"another split")
expect(match([7:part("AXButton",[],area,2)],children:[1,6,7])==nil,"overlapping control")
expect(match(children:[1])==nil && match(children:[1,6,6])==nil,"missing or ambiguous canvas")
expect(match([1:part("AXTextArea",["native-edit-context"],area,2)])==nil,"unknown font or wrapping geometry")

let c=WandControlTransport(agenticPath:"inert",speechPath:"unused")
var packets=[[String:Any]](), succeeds=true
c.monotonicNow={1}
c.deliver={ message,path,limit in
    guard message["command"] as? String=="agentic_mouse_wand_history" else {return true}
    let data=try! JSONSerialization.data(withJSONObject:message)
    expect(path=="inert" && limit==256 && data.count<=limit,"same-user datagram")
    let packet=try! JSONSerialization.jsonObject(with:data) as! [String:Any]
    expect(Set(packet.keys)==["command","version","id","pid","windowNumber","sentAt","viewportWidth","lineHeight","direction"],"strict wire contract")
    expect(packet["version"] as? Int==1 && packet["windowNumber"] as? Int==77 && packet["pid"] as? Int==42,"identity")
    expect(packet["viewportWidth"] as? Int==840 && packet["lineHeight"] as? Int==24,"dimensions")
    let id=packet["id"] as? String
    expect(UUID(uuidString:id ?? "")?.uuidString==id && id != nil,"canonical UUID")
    expect(abs((packet["sentAt"] as! Int64)-Int64(Date().timeIntervalSince1970*1000))<1_000,"fresh timestamp")
    packets.append(packet)
    return succeeds
}
func send(_ time:Double=1,width:Int=840,height:Int=24)->Bool {
    c.editorHistory(id:UUID(),back:false,pid:42,window:77,viewportWidth:width,lineHeight:height,completedAt:time)
}
c.hudApplicationChanged(build:564)
expect(!send(),"older Mouse")
c.hudApplicationChanged(build:565)
c.suspended=true
expect(!send(),"paused")
c.suspended=false
expect(!send(0.7) && !send(1.1) && !send(width:0) && !send(height:1) && packets.isEmpty,"invalid or stale")
succeeds=false
expect(!send() && packets.count==1,"failed sends have no retries")
succeeds=true
packets.removeAll()
let h=WandHeldScroll()
let key=UUID()
var allow=true
h.onEditorPress={ id,point,owner,window in
    expect(id==key && owner==42 && window==77 && point==anchor,"original press")
    h.confirmEditor(allow ? key:UUID()) { delta,when in
        c.monotonicNow={when}
        expect(c.editorHistory(id:id,back:delta>0,pid:owner,window:window,viewportWidth:840,lineHeight:24,completedAt:when),"fresh")
    }
}
func hold(_ x:Double,y:Double=0,mode:String="")->[Int32] {
    packets.removeAll()
    h.editorHistoryEnabled=mode != "off"
    allow=mode != "late"
    h.begin(now:0,sustain:true,resolving:true,hasExplicitMouseScroll:mode=="explicit",hasContextualMouseHold:true)
    expect(h.setTarget(scrollable:true,now:0.01,confirmedPage:true,bundleIdentifier:"com.microsoft.VSCode",pageOwner:42),"normal page")
    h.considerEditor(key,point:anchor,owner:42,window:77)
    var output=[Int32]()
    for i in 30...46 {
        let t=Double(i)*0.01
        h.confirmHeld(now:t)
        _=h.sample(x:x,y:y,dt:0.01,now:t)
        output.append(h.continuation(now:t).x)
    }
    let delta=output.reduce(Int64(0)){$0+Int64($1)}
    h.editorStrokeEnded(delta:mode=="wrong" ? -delta:delta,point:mode=="moved" ? .zero:anchor)
    expect(packets.isEmpty,"no navigation while held")
    if mode=="toggle" { h.editorHistoryEnabled=false;h.editorHistoryEnabled=true }
    if mode=="second" { h.editorStrokeEnded(delta:delta,point:anchor) }
    if mode=="reset" {h.reset()}
    h.finishEditorPress(accepted:mode != "cancelled",now:mode=="stale" ? 2:0.47)
    h.finishEditorPress(accepted:true,now:0.48)
    return output
}
for sign in [-1.0,1.0] {
    let native=hold(80*sign,mode:"off")
    expect(packets.isEmpty && native.contains(where:{$0 != 0}),"disabled keeps native events")
    let actual=hold(80*sign)
    expect(actual==native && packets.count==1,"one move after release, unchanged wheels")
    expect(packets[0]["direction"] as? String == (sign>0 ? "back":"forward"),"native sign")
    for mode in ["explicit","cancelled","late","second","toggle","wrong","moved","stale","reset"] {
        _=hold(80*sign,mode:mode)
        expect(packets.isEmpty,mode)
    }
}
for (x,y) in [(0.0,80.0),(80,50),(12,0),(0,0)] {
    _=hold(x,y:y)
    expect(packets.isEmpty,"page, diagonal, small motion or stillness")
}
// Replay the Receiver's actual asynchronous completion handling with
// controlled first/last AX replies, no windows and an intercepted sink.
${direction}
enum InertPhase { case began,changed,ended,cancelled }
struct InertEvent {}
${gesture}
    private static func event(x:Int32,y:Int32,phase:InertPhase,at point:CGPoint,scale:Int64=pointsPerLine)->InertEvent? { InertEvent() }
}
struct InertTarget {
    let owner:Int32, window:Int, anchor:CGPoint
    struct Match { let id:Int; let layout=WandEditorHistory.Layout(viewportWidth:840,lineHeight:24) }
    static var pending: ((Match)->Void)?
    func inspect(_ receive:@escaping (Match)->Void) {
        precondition(Self.pending==nil)
        Self.pending=receive
    }
    static func reply(_ id:Int) {
        let deliver=pending
        pending=nil
        deliver?(Match(id:id))
    }
    static func sameEditor(_ a:Match,_ b:Match)->Bool {a.id==b.id}
}
final class Harness {
    let heldScroll=WandHeldScroll(), controls=WandControlTransport(agenticPath:"inert",speechPath:"unused")
    struct State {var draining=false,isActive=false,paused=false,ownsPointer=false,isHeld=false}
    var review=State(),actionPause=State(),context=State(),screenshot=State(),writingButtons=State()
    var heldTargetToken=UUID(),ready=true,restoring=false,hudSession=false,hudButtonHeld=false
    var selectedReviewMode:String?,wandShortcutMode:String?,handwriting:String?,scrollActive=false,screenshotActive=false
    init(){
        controls.deliver=c.deliver
        controls.hudApplicationChanged(build:565)
        controls.monotonicNow={0.47}
        heldScroll.editorHistoryEnabled=true
        configureEditorHistory()
    }
${callback}
}
for mode in ["same","pause","HUD","review","change","blocked","boundary","laterPress","replaced","late","off","mixed","banner","cancel","turn","earlyEnd"] {
    packets.removeAll()
    let r=Harness(), hold=r.heldScroll
    hold.begin(now:0,sustain:true,resolving:true,hasContextualMouseHold:true)
    _=hold.setTarget(scrollable:true,now:0.01,confirmedPage:true,bundleIdentifier:"com.microsoft.VSCode",pageOwner:42)
    if mode=="blocked" {r.hudButtonHeld=true}
    hold.considerEditor(r.heldTargetToken,point:anchor,owner:42,window:77)
    if mode != "late" {InertTarget.reply(1)}
    var gesture=WandNativeScrollGesture()
    gesture.onCompletedHorizontal={delta,point in hold.editorStrokeEnded(delta:delta,point:point)}
    for i in 30...46 {
        let t=Double(i)*0.01
        hold.confirmHeld(now:t)
        _=hold.sample(x:mode=="turn" && i>37 ? 140:-80,y:0,dt:0.01,now:t)
        let x=hold.continuation(now:t).x
        _=gesture.update(x:x,y:mode=="mixed" ? 1:0,at:anchor,banner:mode=="banner")
    }
    if mode=="earlyEnd" { _=gesture.finish(cancelled:false) }
    expect(packets.isEmpty,"never send before physical release")
    r.heldTargetToken=UUID()
    _=gesture.finish(cancelled:mode=="cancel")
    hold.finishEditorPress(accepted:true,now:0.47)
    _=hold.end(now:0.47)
    switch mode {
    case "pause":r.actionPause.paused=true
    case "HUD":r.context.isActive=true
    case "review":r.selectedReviewMode="review"
    case "change":r.heldTargetToken=UUID()
    case "boundary":hold.cancelEditorHistory()
    case "laterPress":hold.begin(now:0.48)
    case "off":hold.editorHistoryEnabled=false;hold.editorHistoryEnabled=true
    default:break
    }
    InertTarget.reply(mode=="replaced" ? 2:1)
    let accepted=mode=="same" || mode=="earlyEnd"
    expect(packets.count==(accepted ? 1:0),mode)
    if accepted {expect(packets[0]["direction"] as? String=="forward","navigation sign")}
    expect(InertTarget.pending==nil,"late probes cannot re-arm")
}
print("inert editor history passed")
`;
  const temp=mkdtempSync(join(tmpdir(),'editor-history-'));
  try {
    const script=join(temp,'main.swift'), binary=join(temp,'replay');
    writeFileSync(script,code);
    const names=['WandPointerControl','WandEditorHistory','WandControlTransport','WandRunLoop'];
    const result=spawnSync('swiftc',[...names.map(name=>join(sources,name+'.swift')),script,'-o',binary],{encoding:'utf8',timeout:90000});
    assert.equal(result.status,0,result.stderr);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:10000});
    assert.equal(run.status,0,run.stdout+run.stderr);
    assert.match(run.stdout,/inert editor history passed/);
  } finally {
    rmSync(temp,{recursive:true,force:true});
  }
});
