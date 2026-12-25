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
 const renderer=file.slice(start)
   .replaceAll('ProcessInfo.processInfo.systemUptime','replayTime')
   .replace('extension WandPointerTrail: WandPointerFeedback {}','')
   .replace('if !panel.isVisible { panel.orderFrontRegardless() }','precondition(!panel.isVisible)')
   .replace('NSWorkspace.shared.accessibilityDisplayShouldReduceMotion','reduced');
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
for original in [true,false] {WandPointerTrail(single:original).replay()}
`);
   const result=spawnSync('swift',[program],{encoding:'utf8',timeout:90000});
   assert.equal(result.status,0,result.error?.message||result.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
