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
        switchedApp();frame();precondition(!streams.empty)
        drain();precondition(timer==nil)
        mode(false,true);frame()
        for _ in 0..<220 {frame()}
        precondition(awake && !streams.empty && burning && !onPad)
        mode(true,true);frame(4);precondition(onPad && burning)
        mode(false,false);drain()
        precondition(timer==nil && !awake && streams.empty)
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
WandPointerTrail().anchoredReplay()
extension WandPaintedLight {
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
    WandPaintedLight(charged:true).testCircles(sign:sign,jitter:false)
    WandPaintedLight(charged:true).testCircles(sign:sign,jitter:true)
}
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
