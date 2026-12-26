// Replay the real AppKit paths with a test clock. Never put a window on the desktop.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

test('fast sweeps, clicks, drag and scroll light up offscreen and leave precision aim clear',{skip:process.platform!=='darwin'},()=>{
 const file=readFileSync(new URL('../receiver/Sources/WandCircleOverlay.swift',import.meta.url),'utf8');
 const start=file.indexOf('/// Ethan: "some kind of liquidy');
 assert.ok(start>=0);
 const settings=readFileSync(new URL('../receiver/Sources/WandSettings.swift',import.meta.url),'utf8');
 const renderer=settings.slice(settings.indexOf('struct WandTrailMix'),settings.indexOf('/// One everyday setting.'))+file.slice(start)
   .replaceAll('ProcessInfo.processInfo.systemUptime','replayTime')
   .replace('extension WandPointerTrail: WandPointerFeedback {}','')
   .replace('if !panel.isVisible { panel.orderFrontRegardless() }','precondition(!panel.isVisible)')
   .replaceAll('NSWorkspace.shared.accessibilityDisplayShouldReduceMotion','reduced');
 assert.doesNotMatch(renderer,/orderFront|makeKey|\.activate\(/);
 const dir=mkdtempSync(join(tmpdir(),'wand-streams-'));
 try {
   const program=join(dir,'main.swift');
   writeFileSync(program,`import AppKit
import QuartzCore
var replayTime = 10.0, reduced = false
${renderer}
extension WandPointerTrail {
    func replay() {
        var point = CGPoint(x:100,y:240)
        func advance(_ dx: CGFloat, _ dy: CGFloat = 0, drag: Bool = false) {
            replayTime += 1.0/120
            point.x += dx; point.y += dy
            move(to:point,dragging:drag)
            if !awake && posted { wake() }
            else if awake { tick() }
        }
        for _ in 0..<48 {advance(0.8)}
        precondition(timer == nil && glass.isEmpty && inbox.isEmpty)
        for _ in 0..<21 {advance(26)}
        precondition(awake && glass.allSatisfy { $0.panel.ignoresMouseEvents && !$0.panel.canBecomeKey && !$0.panel.isVisible })
        if single {
            precondition(streams.empty && !nodes.isEmpty)
        } else {
            let frame = streams.frame(head:point)
            precondition(frame.bands.allSatisfy { !$0.isEmpty } && !frame.white.isEmpty && !frame.blooms.isEmpty)
            precondition(nodes.isEmpty)
            for _ in 0..<10 {advance(-18,7,drag:true)}
            precondition(!streams.frame(head:point).bands[1].isEmpty)
            advance(540)
            precondition(streams.energy == 0)
            reset()
            click(at:point); wake()
            precondition(!streams.frame(head:point).bands[0].isEmpty)
            reset()
            scroll(at:point,x:0,y:-6); wake()
            replayTime += 0.05; tick()
            precondition(streams.frame(head:point).white.boundingBoxOfPath.maxY < point.y)
        }
        for _ in 0..<140 {advance(0.2)}
        precondition(timer == nil && !awake && streams.empty && nodes.isEmpty && glass.allSatisfy { !$0.live })
        for _ in 0..<12 {advance(-22)}
        reset()
        precondition(timer == nil && !awake && streams.empty && inbox.isEmpty)
        reduced = true
        for _ in 0..<10 {advance(22)}
        precondition(timer == nil && !awake && !posted && inbox.isEmpty)
        reduced = false
    }
}
NSApplication.shared.setActivationPolicy(.prohibited)
for original in [true,false] {WandPointerTrail(single:original,travelling:!original).replay()}
extension WandPointerTrail {
    func anchoredReplay() {
        var p=CGPoint(x:420,y:190)
        func frame(_ dx:Double=0,drag:Bool=false) {
            replayTime+=1.0/120
            p.x+=dx
            if dx != 0 {move(to:p,dragging:drag)}
            if !awake && posted {wake()} else if awake {tick()}
        }
        func drain() { for _ in 0..<230 {frame()} }
        func mode(_ pad: Bool, _ rec: Bool, _ mix: WandTrailMix = .init()) {
            configure(allowed:true,recording:rec,touching:pad,mix:mix)
        }
        mode(false,false)
        for _ in 0..<15 {frame(7)}
        precondition(timer==nil && inbox.isEmpty)
        mode(true,false)
        for i in 0..<60 {frame(i%2==0 ? 8 : -8)}
        precondition(streams.energy<0.10,"a local wiggle must not charge a sweep")
        for _ in 0..<15 {frame(0.7)}
        precondition(streams.energy>0 && streams.energy<0.1,"hairline for a slow start")
        let pane=glass.first(where:{$0.live})!
        let origin=pane.frame
        for _ in 0..<15 {frame(19)}
        precondition(streams.energy>0.8 && pane.frame==origin && !pane.panel.isVisible)
        for _ in 0..<22 {frame(-17,drag:true)}
        precondition(streams.energy>0.9 && pane.frame==origin)
        drain()
        precondition(timer==nil && !awake && streams.empty)
        // Keyboard, regular mouse and microphone activity never wake the trail.
        switchedApp(); frame()
        mode(false,true); drain()
        mode(true,true); drain()
        precondition(!awake && !posted && timer == nil && streams.empty)
        frame(4); precondition(onPad && burning && head == p)
        for _ in 0..<20 {frame(8)}
        externalPointer(at:replayTime - 0.01) // late report from the preceding mouse stroke
        precondition(awake && burning)
        externalPointer(at:replayTime); frame()
        precondition(!awake && timer == nil && streams.empty && inbox.isEmpty && !burning)
        for _ in 0..<60 {externalPointer(at:replayTime); frame()}
        precondition(!posted && !awake)
        // Returning to the Wand cannot draw a line across the handover.
        frame(260); precondition(burning && head == p && pace == 0)
        for _ in 0..<21 {move(to:p,dragging:false);frame()}
        precondition(!burning)
        drain(); precondition(!awake && timer == nil && streams.empty)
        click(at:p);frame();precondition(!burning && !streams.empty)
        for _ in 0..<24 {
            externalPointer(at:replayTime)
            frame(6)
            precondition(burning && head == p && pace == 0)
        }
        frame(4); mode(false,true); frame(); precondition(!burning)
        drain()
        mode(true,true)
        move(to:p,dragging:true)
        precondition(posted)
        externalPointer(at:replayTime); frame()
        precondition(timer == nil && !awake && !posted && inbox.isEmpty)
        mode(true,false);frame(5);frame(18);mode(true,true);frame()
        precondition(!burning,"starting a recording cannot relight the last stroke")
        frame(-7,drag:true);precondition(burning)
        mode(true,false); frame();precondition(!burning)
        drain()
        // Clicks, scrolling and HUD actions don't depend on a previous move.
        click(at:p); switchedApp(); switchedApp()
        precondition(inbox.count == 2)
        frame();precondition(head == p && !streams.empty)
        externalPointer(at:replayTime)
        scroll(at:p,x:0,y:30);frame();precondition(!streams.empty)
        externalPointer(at:replayTime);frame();precondition(!awake && streams.empty)
        hudAction();externalPointer(at:replayTime);switchedApp();precondition(!posted)
        hudAction();replayTime+=0.6;switchedApp();precondition(!posted)
        hudAction();switchedApp();frame();precondition(!streams.empty)
        drain();precondition(timer==nil && !awake && streams.empty)
        mode(true,true,WandTrailMix(rawValue:0))
        switchedApp();click(at:p);scroll(at:p,x:0,y:30)
        for _ in 0..<16 {frame(-30,drag:true)}
        precondition(!awake && !posted && inbox.isEmpty)
        mode(true,false)
        reduced=true
        for _ in 0..<16 {frame(-24)}
        precondition(!awake && !posted && inbox.isEmpty && timer==nil)
        reduced=false
    }
}
WandPointerTrail(charged:false).anchoredReplay()
WandPointerTrail(expanding:false).anchoredReplay()
WandPointerTrail().anchoredReplay()
extension WandPaintedLight {
    func testExpansion(_ sign: CGFloat, _ hz: Int, rough: Bool) {
        let steps = hz / 2
        var peaks = [CGFloat](), widths = [Double](), signature = Set<Int>()
        var peak: CGFloat = 0, width: Double = 0
        for i in 0...steps*12 {
            let a = sign * CGFloat(i % steps) * 2 * .pi / CGFloat(steps)
            let radius = rough ? 150 + 9 * sin(3 * a) : 150
            let p = CGPoint(x:410+radius*cos(a),y:320+(rough ? 0.78 : 1)*radius*sin(a))
            advance(1 / CGFloat(hz))
            move(p,strength:1,broke:i==0,dragging:false)
            if i % 4 == 0 { _ = frame() }
            precondition(lap.count <= 160 && motes.count <= 64 && runes.isEmpty)
            guard let b = beads.last else { continue }
            peak = max(peak,hypot(b.lift.dx,b.lift.dy))
            width = max(width,b.girth[0])
            if i % steps == steps/2 { signature.insert(Int(b.side[1]*10000)) }
            if i % steps == 0 {
                peaks.append(peak); widths.append(width); peak = 0; width = 0
            }
        }
        precondition(signature.count >= 11 && spell >= 11)
        precondition(peaks[2] > 12 && peaks[10] > peaks[2]*1.4)
        precondition(widths[10] > widths[0]*1.25)
        precondition(frame().violet)
        for _ in 0..<hz*3 { advance(1 / CGFloat(hz)) }
        precondition(empty && spell == 0 && lap.isEmpty)
    }
    func testLargeLoops() {
        for i in 0...720 {
            let angle = CGFloat(i) * .pi / 120
            advance(1.0/120)
            move(CGPoint(x:700+630*cos(angle),y:700+630*sin(angle)),strength:1,broke:i==0,dragging:false)
        }
        precondition(spell >= 3)
        move(.zero,strength:0,broke:true,dragging:false)
        precondition(might == 0 && lap.isEmpty)
    }
    func testOtherPaths() {
        for i in 0...720 {
            let a = CGFloat(i) * .pi / 30
            let x = cos(a), y = sin(a), extent = max(abs(x),abs(y))
            let shapes = [CGPoint(x:160*x,y:100*sin(2*a)),CGPoint(x:170*x/extent,y:170*y/extent),
                          CGPoint(x:160*x,y:120*sin(7*a)),CGPoint(x:10*x,y:10*y),
                          CGPoint(x:130*sin(a),y:0),CGPoint(x:140*x,y:140*y)]
            let index = i / 120
            if index >= shapes.count { break }
            advance(1.0/120)
            move(shapes[index],strength:1,broke:i%120==0 || (index==5 && i%30==0),dragging:false)
            precondition(spell == 0 && lap.count <= 160 && runes.isEmpty,"charged a non-circle " + String(index) + " sample " + String(i))
        }
    }
    func testCircles(sign:CGFloat, jitter:Bool) {
        for i in 0...720 {
            let angle = sign * CGFloat(i) * .pi / 30
            let radius:CGFloat = jitter ? 10 : 150
            let p=CGPoint(x:410+radius*cos(angle),y:320+radius*sin(angle))
            advance(1.0/120)
            move(p,strength:1,broke:i==0,dragging:false)
            if i%12 == 0 { _ = frame() }
            if i == 360 && !jitter { precondition(spell > 3 && might > 0.25) }
        }
        if jitter { precondition(spell==0 && runes.isEmpty) }
        else { precondition(spell>9 && might>0.8 && !runes.isEmpty) }
        for _ in 0..<600 {advance(1.0/120)}
        precondition(runes.isEmpty && empty)
    }
    func testFire() {
        let p=CGPoint(x:300,y:180)
        status(recording:true,touching:true,at:p)
        for _ in 0..<90 {advance(1.0/120)}
        let fire=frame()
        precondition(!fire.extent.isNull && !motes.isEmpty)
        precondition(motes.allSatisfy{$0.band>=4 && $0.p.y<p.y})
        for i in 0...30 {
            advance(1.0/120)
            move(CGPoint(x:300+i*15,y:180),strength:1,broke:false,dragging:i>16)
        }
        let lava=frame()
        precondition(!beads.isEmpty && beads.allSatisfy{$0.mood == .fire})
        for i in 0..<4 { precondition(lava.tube(i).body.isEmpty,"no blue strands during recording") }
        precondition((4..<7).contains{!lava.tube($0).body.isEmpty})
    }
    func testBurst() {
        advance(1.0/60)
        for i in 0..<24 {
            move(CGPoint(x:i%2==0 ? 30:760,y:300+i),strength:1,broke:false,dragging:false)
        }
        precondition(beads.count > Self.sliceLimit)
        let picture=frame()
        precondition(!picture.extent.isNull && beads.count == Self.sliceLimit && dated == beads.count)
        precondition(beads.last!.p.x>740)
    }
    func testEdge() {
        scroll(.zero,way:CGVector(dx:0,dy:1),strength:0.9,travelling:false)
        precondition(motes.isEmpty && !fronts.isEmpty,"show only waves at a confirmed limit")
        scroll(.zero,way:CGVector(dx:0,dy:-1),strength:0.9)
        precondition(!motes.isEmpty)
    }
}
extension WandPointerTrail {
    func testBoundaries() {
        let p=CGPoint(x:280,y:100)
        configure(allowed:true,recording:false,touching:true,mix:.init())
        func sendWheel(_ y:Double,_ wait:Double) -> Bool {
            replayTime+=wait
            scroll(at:p,x:0,y:y)
            wheelQueue.sync {}
            guard case let .scroll(_,_,_,travelling)?=inbox.last else {fatalError()}
            return travelling
        }
        // With a fake top edge, time advances only after the real worker returns.
        precondition(sendWheel(5,0.1))
        precondition(!sendWheel(5,0.04))
        precondition(sendWheel(-5,0.04))
        precondition(sendWheel(5,0.04))
        endScrollFeedback()
        precondition(sendWheel(5,0.05))
        precondition(!sendWheel(5,0.05))
        reset()
    }
    func testCrossing() {
        let left=CGRect(x:-900,y:0,width:900,height:600), right=CGRect(x:0,y:0,width:900,height:600)
        displays=[(left,2),(right,1)]
        head=CGPoint(x:600,y:210)
        let span=CGRect(x:-100,y:165,width:750,height:100)
        for t in [1.0,2.0,3.0] {settleAnchoredGlass(now:t,paint:span)}
        precondition(glass.filter{$0.live}.count==2 && glass.allSatisfy{!$0.panel.isVisible})
        settleAnchoredGlass(now:4,paint:CGRect(x:440,y:80,width:200,height:130))
        precondition(glass.filter{$0.live}.map{$0.screen} == [right])
        clear()
    }
    func testBacklog() {
        configure(allowed:true,recording:false,touching:true,mix:.init())
        for i in 0...80 {
            replayTime+=0.003
            move(to:CGPoint(x:i%2==0 ? 50:610,y:210),dragging:false)
        }
        guard case let .move(_,_,_,broke,_)? = inbox.last else {fatalError()}
        precondition(!broke && dropped>0 && inbox.count<=24)
        wake() // A lifted brush is sent only to an already awake scene.
        replayTime+=0.003
        move(to:CGPoint(x:1350,y:410),dragging:false)
        guard case let .move(_,_,_,jump,_)? = inbox.last else {fatalError()}
        precondition(jump)
        reset()
    }
}
for sign:CGFloat in [-1,1] {
    for rate in [60,120,240] {
        for uneven in [false,true] {
            WandPaintedLight(charged:true,expanding:true).testExpansion(sign,rate,rough:uneven)
        }
    }
    WandPaintedLight(charged:true).testCircles(sign:sign,jitter:false)
    WandPaintedLight(charged:true).testCircles(sign:sign,jitter:true)
}
WandPaintedLight(charged:true,expanding:true).testLargeLoops()
WandPaintedLight(charged:true,expanding:true).testOtherPaths()
WandPaintedLight(charged:true,expanding:true).testFire()
WandPaintedLight(charged:true,expanding:true).testEdge()
WandPaintedLight(charged:true,expanding:true).testBurst()
WandPaintedLight(charged:true).testBurst()
WandPaintedLight(charged:true).testEdge()
WandPaintedLight(charged:true).testFire()
for (value,up,down) in [(0.0,true,false),(1.0,false,true),(0.42,false,false),(-1.0,false,false),(Double.nan,false,false)] {
    let bar=WandScrollRange(minimum:0,maximum:1,value:value)
    precondition(bar.blocked(positive:true)==up && bar.blocked(positive:false)==down)
}
var probes=0
let fakeEdges=WandPointerTrail(readRange:{ _,vertical,_ in
    precondition(vertical);probes+=1
    return WandScrollRange(minimum:0,maximum:1,value:0)
})
fakeEdges.testBoundaries()
precondition(probes==2)
WandPointerTrail().testCrossing()
let fast=WandPointerTrail()
fast.testBacklog()
let trailHistory=WandTrailTiming.shared.recent(at:replayTime)
precondition(trailHistory.count<=60 && trailHistory.contains{$0.probes>0})
precondition(WandTrailTiming.shared.recent(at:replayTime+65).isEmpty)
`);
   const result=spawnSync('swift',[program],{encoding:'utf8',timeout:90000});
   assert.equal(result.status,0,result.error?.message||result.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
