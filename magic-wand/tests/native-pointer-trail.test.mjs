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
 const controller=readFileSync(new URL('../receiver/Sources/main.swift',import.meta.url),'utf8');
 assert.doesNotMatch(file+controller,/AXUIElementCreateSystemWide\(/);
 assert.match(controller,/WandProbeWindow.inspect\(at:point,on:holdTargetQueue/);
 const settings=readFileSync(new URL('../receiver/Sources/WandSettings.swift',import.meta.url),'utf8');
 assert.match(controller,/mix\.configureRoamingTrail\(version: preview\)/);
 assert.match(file,/orbitEffects\.draw\([^\n]*expanded:mix\.expandedOrbit,evolving:mix\.evolvingSpells,forms:mix\.interactiveSpells,flowing:mix\.flowingSpells\)/);
 const spellArt=['WandSpellForms','WandOrbitEffects','WandCosmos','WandIvy','WandTrailLab','WandTrailTester'].map(name=>readFileSync(new URL('../receiver/Sources/'+name+'.swift',import.meta.url),'utf8')).join('\n');
 const worlds=readFileSync(new URL('../receiver/Sources/WandElementalSpells.swift',import.meta.url),'utf8');
 const capture=readFileSync(new URL('../receiver/Sources/WandCircling.swift',import.meta.url),'utf8');
 const loops=capture.match(/^struct WandRoughLoops \{[\s\S]*?^\}/m);
 assert.ok(loops);
 const wheel=readFileSync(new URL('../receiver/Sources/WandPointerControl.swift',import.meta.url),'utf8');
 const renderer=wheel.slice(wheel.indexOf('struct WandScrollOutput {'),wheel.indexOf('// Visuals listen to posted input.'))+loops[0]+'\n'+settings.slice(settings.indexOf('struct WandTrailMix'),settings.indexOf('/// One everyday setting.'))+file.slice(start)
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
${spellArt}
${worlds}
extension WandPointerTrail {
    // Inert factory. Never post an event or read the real pointer in this replay.
    func scroll(at p:CGPoint,x:Double,y:Double) {
        let e=CGEvent(scrollWheelEvent2Source:nil,units:.pixel,wheelCount:2,wheel1:Int32(y),wheel2:Int32(x),wheel3:0)!
        e.location=p
        if let out=WandScrollOutput([e],postedAt:replayTime) { scroll(out) }
    }
    static func checkWheel() {
        func tick(_ y:Int32,_ point:Bool,_ t: Double) -> WandScrollOutput {
            let e=CGEvent(scrollWheelEvent2Source:nil,units:point ? .pixel:.line,wheelCount:2,wheel1:y,wheel2:0,wheel3:0)!
            return WandScrollOutput([e],postedAt:t)!
        }
        var slow=ScrollMeter(), faster=ScrollMeter(), exact=ScrollMeter()
        for i in 0...20 {
            let now=Double(i)*0.02
            let precise=slow.add(tick(1,true,now)), lines=faster.add(tick(1,false,now))
            let pixels=exact.add(tick(10,true,now))
            precondition(lines.speed == 10*precise.speed && lines.speed==pixels.speed)
            if i>=5 { precondition(precise.speed==50 && lines.speed==500) }
        }
        let back=faster.add(tick(-1,true,0.41))
        precondition(back.turned && back.speed==10)
        precondition(faster.add(tick(-3,true,2)).speed == 30)
        var dense=ScrollMeter()
        for _ in 0..<100 { _=dense.add(tick(1,true,0)) }
        precondition(dense.add(tick(1,true,0)).speed==1010)
    }
}
WandPointerTrail.checkWheel()


extension WandPaintedLight {
    static func testCloseSpray() {
        let p = CGPoint(x: 240, y: 320)
        func spray(_ close: Bool) -> WandPaintedLight {
            let light = WandPaintedLight(charged: true, expanding: true, jet: true, elemental: true, closeSpray: close)
            light.seed = 19191
            return light
        }
        for way in [CGVector(dx:0,dy:1), CGVector(dx:0,dy:-1), CGVector(dx:1,dy:0), CGVector(dx:-1,dy:0)] {
            let old = spray(false), now = spray(true), edge = spray(true)
            old.scroll(p, way: way, strength: 1)
            now.scroll(p, way: way, strength: 1)
            edge.scroll(p, way: way, strength: 1, travelling: false)
            precondition(edge.motes.isEmpty && edge.fronts.count == 1)
            precondition(now.motes.count >= 2 && now.motes.count == old.motes.count && now.fronts.count == old.fronts.count)
            func lane(_ m: Mote) -> CGFloat { (m.p.y-p.y)*way.dx - (m.p.x-p.x)*way.dy }
            precondition(old.motes.contains { abs(lane($0)) > 15 })
            for (a,b) in zip(now.motes,old.motes) {
                let at = (a.p.x-p.x)*way.dx + (a.p.y-p.y)*way.dy
                precondition(a.kind == .drop && a.band < 2 && (-4...0).contains(at))
                precondition((12...15).contains(abs(lane(a))))
                precondition((a.v.dy*way.dx - a.v.dx*way.dy)*lane(a) > 0)
                precondition(abs(hypot(a.v.dx,a.v.dy) - hypot(b.v.dx,b.v.dy)) < 0.001)
            }
            let before = now.motes.map(lane)
            now.advance(0.05)
            for (m,start) in zip(now.motes,before) { precondition(abs(lane(m)) > abs(start)) }
        }
        let fire = spray(true)
        fire.status(recording: true, touching: false, at: p, emitting: true)
        for _ in 0..<10 { fire.advance(1.0/60) }
        var f = fire.frame()
        precondition((4...6).contains { !f.tube($0).body.isEmpty }, "thumb-up fire is present")
        let root = CALayer(), ink = WandLightStreams.Ink(root)
        f.tube(0).body.addRect(CGRect(x: 1, y: 1, width: 2, height: 2))
        f.fireOpacity = 0.37
        ink.show(f, scale: 2)
        let active = root.sublayers!.compactMap { $0 as? CAShapeLayer }.filter { $0.path != nil }
        precondition(active.contains { $0.opacity == 0.37 } && active.contains { $0.opacity == 1 })
        f.fireOpacity = 1
        ink.show(f, scale: 2)
        precondition(active.allSatisfy { $0.opacity == 1 }, "same cached plume can brighten")
    }
}
extension WandPointerTrail {
    func testRecordingPulse() {
        configure(allowed: true, recording: true, touching: false, mix: .init())
        recordingLight(red: 25, peakPercent: 65, enabled: true)
        let low = fireOpacity(at: replayTime)
        precondition(!awake && !posted && timer == nil, "light alone never animates a different pointer")
        if !selection { precondition(low == 1); return }
        precondition(low > 0.32 && low < 0.35 && fireOpacity(at: replayTime + 0.61) == 1)
        recordingLight(red: 26, peakPercent: 10, enabled: true)
        precondition(fireOpacity(at: replayTime) == 1)
        recordingLight(red: 4, peakPercent: 10, enabled: true)
        precondition(abs(fireOpacity(at: replayTime)-low) < 0.01)
        recordingLight(red: 4, peakPercent: 10, enabled: false)
        precondition(fireOpacity(at: replayTime) == 1)
        recordingLight(red: 25, peakPercent: 65, enabled: true)
        configure(allowed: true, recording: false, touching: false, mix: .init())
        precondition(redLight == nil && fireOpacity(at: replayTime) == 1)
        reset()
    }
}
WandPaintedLight.testCloseSpray()
WandPointerTrail(jet: true, elemental: true, selection: true).testRecordingPulse()
WandPointerTrail(jet: true, elemental: true).testRecordingPulse()

extension WandPointerTrail {
    func testElementChanges() {
        var levels = WandTrailMix()
        let p = CGPoint(x: 110,y: 220)
        func update(_ mic:Bool,_ menu:Bool=false) {
            configure(allowed:true,recording:mic,touching:true,mix:levels,hud:menu)
            replayTime += 0.012
            if !awake && posted {wake()} else if awake {tick()}
        }
        update(false); click(at:p); update(true); update(false)
        precondition(transfer == nil)
        levels.trailTransitions=true
        update(false); click(at:p); update(false); update(true)
        precondition(sparkAt != nil && transfer == nil)
        update(false)
        precondition(transfer?.from == .fire && transfer?.to == .electricity && transfer?.at == p)
        update(false,true); precondition(transfer?.to == .nature)
        update(true,true); precondition(transfer?.to == .nature && sparkAt == nil)
        update(true); precondition(transfer?.to == .fire && sparkAt == nil)
        scroll(at:p,x:0,y:6); update(true); precondition(transfer?.to == .water)
        mousePressed(); update(true); precondition(transfer?.from == .water && transfer?.to == .fire)
        externalPointer(at: replayTime); update(false)
        precondition(transfer == nil && previousElement == nil)
        reset()
    }
    func testSelection() {
        let p = CGPoint(x: 182, y: 216), q = CGPoint(x: 183, y: 216)
        func configureDrag(_ drag: Int = 2, hot: Bool = false, hud: Bool = false) {
            var mix = WandTrailMix()
            mix.drag = drag
            configure(allowed: true, recording: hot, touching: true, mix: mix, hud: hud)
        }
        func frame(_ dt: Double = 1.0/120) {
            replayTime += dt
            if !awake && posted { wake() } else if awake { tick() }
        }
        configureDrag()
        click(at: p); click(at: p); frame()
        precondition(selecting == nil && selectionMarks.isEmpty, "a second click alone is not a selection")
        move(to: p, dragging: true); frame()
        precondition(selecting == nil, "ordinary drags keep their original style")
        move(to: p, dragging: true, selectionOrigin: p); frame()
        precondition(selecting == nil)
        reset()
        configureDrag()
        move(to: q, dragging: true, selectionOrigin: p)
        if !selection {
            precondition(selecting == nil && !posted)
            return
        }
        precondition(posted && selecting?.tip == q)
        frame()
        let mark = selectionPath(selecting, now: replayTime, level: 2)!
        precondition(!mark.contains(q) && mark.boundingBox.minY < q.y - 15 && mark.boundingBox.maxY > q.y + 15)
        frame(0.33)
        precondition(!blank && timer != nil, "keep a paused selection visible")
        endSelection(); frame()
        precondition(selecting == nil && selectionMarks.isEmpty && blank)
        for _ in 0..<15 { frame() }
        precondition(timer == nil)
        for (hot, menu) in [(false,false), (false,true), (true,false), (true,true)] {
            configureDrag(hot: hot, hud: menu)
            var start = p
            for _ in 0..<42 {
                let tip = CGPoint(x: start.x + 11, y: p.y)
                move(to: tip, dragging: true, selectionOrigin: start)
                frame()
                start = tip
            }
            var f = streams.frame(head: head)
            let band = hot ? 4 : menu ? 3 : 0
            precondition(!f.tube(band).body.isEmpty, "keep the base trail")
            f.selection = selectionPath(selecting, now: replayTime, level: 2)
            precondition(f.extent.contains(start) && !f.selection!.contains(start))
            precondition(selectionMarks.count > 1 && selectionMarks.count <= 10)
            let root = CALayer(), ink = WandLightStreams.Ink(root)
            ink.show(f, scale: 2)
            let layer = root.sublayers!.last as! CAShapeLayer
            precondition(layer.path != nil && layer.contentsScale == 2)
            f.selection = nil
            ink.show(f, scale: 2)
            precondition(layer.path == nil, "same cached frame must release the marker")
            externalPointer(at: replayTime); frame()
            precondition(timer == nil && selecting == nil && selectionMarks.isEmpty)
        }
        reset()
        configureDrag(0)
        move(to: q, dragging: true, selectionOrigin: p)
        precondition(selecting == nil && !posted)
        configureDrag()
        move(to: p, dragging: true, selectionOrigin: q); frame()
        for _ in 0..<110 { frame() }
        precondition(timer == nil && selectionMarks.isEmpty)
        move(to: q, dragging: true, selectionOrigin: p); frame()
        precondition(!selectionMarks.isEmpty && awake)
        reset()
        precondition(selecting == nil && selectionMarks.isEmpty && timer == nil)
    }
}
let priorSelection = WandPointerTrail(jet: true, elemental: true)
let currentSelection = WandPointerTrail(jet: true, elemental: true, selection: true)
priorSelection.testSelection()
currentSelection.testSelection()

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
extension WandPaintedLight {
    static func testScrollElements() {
        let p = CGPoint(x:140,y:180)
        for size: CGFloat in [1,2,3] {
            let rim = WandPointerTrail.CursorRim(outline: [CGPoint(x:-2*size,y:-2*size),CGPoint(x:11*size,y:6*size),CGPoint(x:6*size,y:17*size)])
            for way in [CGVector(dx:0,dy:1),CGVector(dx:0,dy:-1),CGVector(dx:1,dy:0),CGVector(dx:-1,dy:0),CGVector(dx:0.6,dy:-0.8),CGVector(dx:-0.6,dy:0.8)] {
                for style: WandTrailElement in [.nature,.fire,.electricity] {
                    var lastSpeed: CGFloat = 0
                    for strength: CGFloat in [0.04,1] {
                        let b = WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
                        b.seed = 1923
                        b.scroll(p,way:way,strength:strength,style:style,rim:rim)
                        let tip = rim.exit(way)
                        precondition((2...4).contains(b.motes.count))
                        for m in b.motes {
                            let dx = m.p.x-p.x-tip.x, dy = m.p.y-p.y-tip.y
                            precondition(abs(dx*way.dy-dy*way.dx)<4 && dx*way.dx+dy*way.dy >= -0.001)
                            precondition(m.v.dx*way.dx + m.v.dy*way.dy > 0)
                            precondition(m.kind == (style == .fire ? .coal : style == .nature ? .sprig : .current))
                        }
                        let v = b.motes[0].v, speed = hypot(v.dx,v.dy)
                        precondition(speed > lastSpeed)
                        lastSpeed = speed
                        b.advance(0.025)
                        let f = b.frame()
                        if style == .fire { precondition(!f.fire[0].isEmpty && !f.fire[2].isEmpty && f.bands[0].isEmpty && f.bands[1].isEmpty) }
                        if style == .nature { precondition(!f.bands[3].isEmpty && f.bands[0].isEmpty && f.bands[1].isEmpty) }
                        if style == .electricity { precondition(!f.bands[0].isEmpty || !f.bands[1].isEmpty) }
                        for _ in 0..<70 { b.advance(0.01) }
                        precondition(b.empty)
                        b.scroll(p,way:way,strength:1,travelling:false,style:style,rim:rim)
                        precondition(b.motes.isEmpty && b.fronts.count == 1)
                        precondition(b.fronts[0].band == (style == .fire ? 5 : style == .nature ? 3 : 1))
                    }
                }
            }
        }
    }
}
WandPaintedLight.testScrollElements()

extension WandPaintedLight {
    static func testScrollFlights() {
        let p = CGPoint(x:-310, y:850)
        func brush(_ version:Int) -> WandPaintedLight {
            let b = WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
            b.mix.configureRoamingTrail(version:version)
            b.mix.elementScroll = true
            b.seed = 1923
            return b
        }
        let modes: [WandTrailElement] = [.electricity,.fire,.nature]
        let ready = brush(0)
        precondition(WandTrailElement.pointer(recording:true,hud:true,mix:ready.mix) == .fire)
        precondition(WandTrailElement.pointer(recording:false,hud:true,mix:ready.mix) == .nature)
        precondition(WandTrailElement.pointer(recording:false,hud:false,mix:ready.mix) == .electricity)
        for mode in modes {
            let faces = WandScrollSprites.frames(mode)
            precondition(faces.count == 8 && faces[0] === WandScrollSprites.frames(mode)[0])
            for way in [CGVector(dx:-1,dy:0),CGVector(dx:0,dy:1),CGVector(dx:0.6,dy:-0.8)] {
                var last: CGFloat = 0
                for speed: CGFloat in [10,80,120,350,799,800,1600] {
                    let before = brush(24), after = brush(0)
                    for b in [before,after] {
                        b.scroll(p,way:way,strength:speed/(speed+960),style:mode,pointsPerSecond:speed)
                    }
                    let shots = after.flights.filter { !$0.isWave }
                    precondition(before.flights.isEmpty && after.motes.isEmpty && shots.count == before.motes.count)
                    precondition(after.flights.count == shots.count + before.fronts.count && !shots.isEmpty)
                    precondition(after.seed == before.seed)
                    for (shot,mote) in zip(shots,before.motes) {
                        precondition(shot.origin == mote.p && shot.diameter == 3.2*mote.size && shot.element == mode)
                        precondition(abs(shot.reach-speed*(1-exp(-2.2*mote.span))/2.2)<0.00001)
                        precondition(shot.direction.dx*way.dx+shot.direction.dy*way.dy >= cos(CGFloat(0.22))-0.00001)
                        precondition(shot.sourceSpeed == speed && shot.extent.contains(shot.destination))
                        if speed<=120 { precondition(shot.duration == 2.1*mote.span) }
                        if speed>=800 { precondition(shot.duration == mote.span) }
                    }
                    let pace = shots[0].reach/shots[0].duration
                    precondition(pace > last)
                    last = pace
                    let serial = after.frame().serial
                    after.advance(0.008)
                    precondition(after.frame().serial == serial)
                    after.scroll(p,way:CGVector(dx:-way.dx,dy:-way.dy),strength:0.9,style:mode,pointsPerSecond:1000)
                    precondition(after.flights.allSatisfy { $0.direction.dx*way.dx + $0.direction.dy*way.dy < 0 })
                    after.scroll(p,way:way,strength:0.9,travelling:false,style:mode,pointsPerSecond:1000)
                    precondition(after.flights.isEmpty)
                    after.advance(1)
                    precondition(after.empty)
                }
            }
        }
        // Detached layers only. Reuse slots even when output, mode and direction
        // change in one frame. A retired flight must never show on a new panel.
        let world = CALayer(), ink = WandLightStreams.Ink(world)
        let initial = world.sublayers?.count ?? 0
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for i in 0..<160 {
            ready.advance(0.005)
            ready.scroll(p,way:CGVector(dx:1,dy:0),strength:0.96,style:modes[i%3],pointsPerSecond:i%2 == 0 ? 350 : 1600)
            let frame = ready.frame()
            precondition(frame.flights.count <= WandScrollFlight.limit)
            precondition(frame.flights.filter { $0.isWave }.count <= 3)
            precondition(Set(frame.flights.map { $0.slot }).count == frame.flights.count)
            ink.show(frame,scale:2)
        }
        let layers = world.sublayers ?? []
        precondition(layers.count <= initial + WandScrollFlight.limit)
        let groups = layers.compactMap { $0.animation(forKey:"flight") as? CAAnimationGroup }
        precondition(groups.count == ready.flights.count && groups.allSatisfy { $0.duration > 0 })
        let all = Set(ready.flights.map { $0.element.rawValue })
        precondition(all.count == modes.count)
        ink.clear()
        CATransaction.commit()
        precondition(layers.allSatisfy { $0.animation(forKey:"flight") == nil })
        ready.mix.configureRoamingTrail(version:24)
        ready.advance(0.01)
        precondition(ready.empty)
    }
}
WandPaintedLight.testScrollFlights()

extension WandPointerTrail {
    func testModeAtEmission() {
        var mix = WandTrailMix()
        mix.elementScroll = true
        for (mic,menu,expected) in [(true,true,WandTrailElement.nature),(true,false,.fire),(false,true,.nature),(false,false,.electricity)] {
            configure(allowed:true,recording:mic,touching:true,mix:mix,hud:menu)
            replayTime += 0.1
            scroll(at:.zero,x:-3,y:4)
            guard case let .scroll(_,way,_,_,style,_)? = inbox.last else {fatalError()}
            precondition(style == expected && way.dx == -0.6 && way.dy == 0.8)
        }
        mousePressed()
        reset()
    }
}
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).testModeAtEmission()
do {
    var m = WandSpellMeter()
    let title = WandSpellMeter.renderer(.fire,requested:true,photo:true,failed:false)
    precondition(title == "Fire · Metal")
    precondition(WandSpellMeter.renderer(.nature,requested:true,photo:true,failed:false)=="Nature · Metal")
    precondition(WandSpellMeter.renderer(.electricity,requested:true,photo:true,failed:false)=="Storm · Metal")
    precondition(WandSpellMeter.renderer(.electricity,requested:false,photo:false,failed:false)=="Storm · Core Animation")
    precondition(WandSpellMeter.renderer(.fire,requested:true,photo:false,failed:true).contains("fallback"))
    precondition(WandSpellMeter.renderer(.nature,requested:true,photo:false,failed:false).contains("Nature"))
    var value = m.sample(now:0,cast:1,progress:0,renderer:title,picture:1,gpu:nil,skipped:0)
    precondition(!value.rate.contains("fps"))
    for i in 1...60 {
        m.prepared(0.001)
        value = m.sample(now:Double(i)/120,cast:1,progress:2,renderer:title,picture:1+UInt(i/2),gpu:2.5,skipped:i==2 ? 3 : 0)
    }
    precondition(value.rate.contains("120 fps") && value.timing.contains("Metal 60 fps"))
    precondition(value.timing.contains("1.00 ms") && value.timing.contains("GPU 2.50 ms"))
    precondition(value.late.contains("Skips 3") && value.rate.contains("no late frames") && !value.rough)
    let slower=m.sample(now:1.1,cast:1,progress:3,renderer:title,picture:31,gpu:nil,skipped:0)
    precondition(slower.rate.contains("1 late") && slower.rough && !slower.timing.contains("GPU"))
    let other=m.sample(now:1.2,cast:2,progress:1,renderer:"Storm",picture:31,gpu:nil,skipped:0)
    precondition(other.rate.contains("fps") && !other.history.isEmpty)
    precondition(m.rest(at:1.25)?.ended == true)
    precondition(m.rest(at:1.25+WandSpellMeter.hold) == nil && !m.active)
    m.clear(); precondition(!m.active)
    let parent = CALayer(), badge = WandSpellBadge(), screen = CGRect(x:-1280,y:-200,width:1280,height:720)
    for scale:CGFloat in [1,2] {
        badge.show(value,in:parent,screen:screen,pointer:CGPoint(x:-610,y:0),scale:scale)
        guard let layers=parent.sublayers, layers.count==1,let rows=layers[0].sublayers as? [CATextLayer] else {fatalError()}
        precondition(rows.count==5 && rows[0].contentsScale==scale && layers[0].frame.minX>600)
        badge.show(value,in:parent,screen:screen,pointer:CGPoint(x:-90,y:-123),scale:scale)
        precondition(layers[0].frame.minX<100)
        badge.show(value,in:parent,screen:screen,pointer:CGPoint(x:-1180,y:-123),scale:scale)
        badge.remove()
        precondition(parent.sublayers?.isEmpty != false)
    }
}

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
extension WandPointerTrail {
    func testLift() {
        let p=CGPoint(x:480,y:220)
        func frame(_ n:Int=1) {
            for _ in 0..<n {
                replayTime+=1.0/120
                if !awake && posted {wake()} else if awake {tick()}
            }
        }
        func pad(_ down:Bool, recording:Bool=true, valid:Double=12.5, allowed:Bool=true) {
            configure(allowed:allowed, recording:recording, touching:down, mix:.init(),
                      liftedUntil: down ? 0 : replayTime+valid)
        }
        pad(false);frame(12)
        precondition(!awake && timer == nil && !posted,"a mic alone has no pointer")
        pad(true); move(to:p,dragging:false); frame(150)
        precondition(!burning && !awake)
        pad(false,valid:0); frame()
        precondition(!posted && !awake,"unknown pad contact")
        pad(false); frame(140)
        precondition(awake && burning && head==p && !streams.empty)
        var paints=0
        for _ in 0..<120 {
            let before=clock
            frame();if clock != before {paints+=1}
        }
        precondition(paints==30,"idle jet updates at 30 Hz")
        pad(true); frame();precondition(!burning && onPad)
        frame(220);precondition(!awake && streams.empty && timer==nil)
        pad(false);frame(8);precondition(burning)
        pad(false,recording:false);frame();precondition(!burning)
        frame(220);precondition(!awake && timer==nil)
        pad(false,valid:0.08);frame(3);precondition(burning)
        frame(240);precondition(!awake && !burning,"stale touch reading")
        pad(false);frame(12); externalPointer(at:replayTime);frame()
        precondition(!awake && !burning && streams.empty && wandPoint==nil)
        pad(true);pad(false);frame(30)
        precondition(!awake && !posted,"a pad edge cannot reclaim another mouse")
        click(at:p);frame();precondition(burning)
        externalPointer(at:replayTime);frame()
        scroll(at:p,x:0,y:12);frame();precondition(burning)
        pad(false,allowed:false);frame()
        pad(false);frame(240);precondition(!awake && wandPoint==nil)
        pad(true);move(to:p,dragging:false);pad(false);externalPointer(at:replayTime);frame()
        precondition(!awake && timer==nil && !posted,"handover before wake")
        reduced=true;click(at:p);frame();precondition(!awake && !burning)
        reduced=false;reset()
    }
}
WandPointerTrail(jet:true).testLift()
// Agent Flow's switch lends the fire to the Mac's own pointer. The replay moves
// that pointer itself, and no Wand is there until one is said to be.
extension WandPointerTrail {
    func testDesktopFire() {
        var mouse = CGPoint(x: 320, y: 260), reads = 0
        mouseLocation = { [unowned self] in
            reads += 1
            return CGPoint(x: mouse.x, y: self.displayTop - mouse.y)
        }
        func frame(_ n: Int = 1) {
            for _ in 0..<n {
                replayTime += 1.0/120
                if !awake && posted { wake() } else if awake { tick() }
            }
        }
        func agentFlow(_ mic: Bool, wand: Bool = false, thumb: Bool = false, mix: WandTrailMix = .init()) {
            configure(allowed: wand, recording: mic, touching: thumb, mix: mix, desktop: mic)
        }
        // The queued clean-up needs a main loop, so run it by hand.
        func out(_ why: String) {
            clear()
            precondition(!awake && timer == nil && !burning && streams.empty, why)
            let before = reads
            frame(60); precondition(!awake && !posted && reads == before, why + ", then reads nothing")
        }
        // A recording with the switch off is the Wand's business alone.
        configure(allowed: false, recording: true, touching: false, mix: .init())
        frame(12); precondition(!awake && !posted && reads == 0)
        configure(allowed: true, recording: true, touching: false, mix: .init())
        frame(12); precondition(!awake && !posted && reads == 0)
        configure(allowed: true, recording: true, touching: true, mix: .init())
        move(to: CGPoint(x: 90, y: 90), dragging: false); frame()
        configure(allowed: true, recording: true, touching: false, mix: .init(), liftedUntil: replayTime + 12)
        frame(); precondition(awake)
        externalPointer(at: replayTime); frame()
        precondition(!awake && streams.empty && reads == 0, "an ordinary mouse still clears the Wand's light")
        reset(); clear()

        // Still pointer, no touch, no Wand.
        agentFlow(false); frame(12); precondition(!awake && !posted && reads == 0)
        agentFlow(true); frame()
        precondition(awake && burning && !onPad && head == mouse && reads == 1)
        if stories { precondition(sparkAt?.p == mouse, "it catches where the pointer is") }
        frame(100); precondition(burning && head == mouse && !streams.empty && sparkAt == nil)
        var paints = 0
        for _ in 0..<120 {
            let before = clock
            frame(); if clock != before { paints += 1; precondition(resting) }
        }
        precondition(paints == 30, "a still fire paints 30 times a second")

        // It keeps up with the pointer, and crosses to another screen without a line between.
        resting = true; externalPointer(at: replayTime); precondition(!resting, "movement wakes it at once")
        for _ in 0..<40 {
            mouse.x += 12; externalPointer(at: replayTime); frame()
            precondition(burning && head == mouse && !clearOnFrame)
        }
        precondition(painting, "a quick movement leaves a trail")
        mouse = CGPoint(x: -2600, y: 90); frame()
        precondition(head == mouse && !painting && burning)

        // Pause and stop put it out. Carrying on lights it at the new place.
        agentFlow(false); out("paused")
        mouse = CGPoint(x: 500, y: 300)
        agentFlow(true); frame(); precondition(burning && head == mouse)

        // A second live trail must not draw over the tester while recording.
        Self.sampleBounds = CGRect(x: mouse.x-70, y: mouse.y-50, width: 140, height: 100)
        for _ in 0..<8 { mouse.x += 3; frame(); precondition(!burning && streams.empty && resting) }
        Self.sampleBounds = .null
        frame(4); precondition(burning && head == mouse)
        // Magic Trail's own settings still decide.
        var quiet = WandTrailMix(); quiet.recording = 0
        agentFlow(true, mix: quiet); frame(); out("recording effect off")
        agentFlow(true); frame(3); precondition(burning && head == mouse, "and back on during the same recording")
        var still = WandTrailMix(); still.movement = 0
        agentFlow(true, mix: still); frame(2)
        for _ in 0..<20 { mouse.x += 14; frame(); precondition(burning && head == mouse && !painting) }
        agentFlow(true); frame(3)

        // A screenshot, a pause of the Wand's actions and the switch itself all arrive like this.
        configure(allowed: false, recording: true, touching: false, mix: .init()); out("not allowed to draw")
        reduced = true; agentFlow(true); frame(3)
        precondition(!awake && !burning && timer == nil && streams.empty, "Reduce Motion")
        reduced = false; reducedMotion = false; reset(); clear()
    }
    // One fire. The newest input has it.
    func testDesktopHandover() {
        var mouse = CGPoint(x: 320, y: 260)
        mouseLocation = { [unowned self] in CGPoint(x: mouse.x, y: self.displayTop - mouse.y) }
        func frame(_ n: Int = 1) {
            for _ in 0..<n {
                replayTime += 1.0/120
                if !awake && posted { wake() } else if awake { tick() }
            }
        }
        func thumb(_ down: Bool, wand: Bool = true) {
            configure(allowed: wand, recording: true, touching: down, mix: .init(),
                      liftedUntil: down ? 0 : replayTime + 12, desktop: true)
        }
        thumb(false); frame(12); precondition(burning && head == mouse)
        for i in 0..<42 {
            mouse.x += 5; externalPointer(at: replayTime)
            thumb(i % 2 == 0); frame()
            if i > 1 {
                precondition(painting && burning && followsMac && head == mouse, "a touch without Wand motion never breaks the mouse stroke")
            }
        }
        thumb(true); frame(); precondition(burning && head == mouse, "a resting thumb hasn't moved anything")
        mouse.x += 6; move(to: mouse, dragging: false); frame()
        precondition(!burning && onPad && !followsMac, "the Wand aims, so its jet closes")
        for _ in 0..<30 { mouse.x += 12; move(to: mouse, dragging: false); frame() }
        precondition(awake && painting && !burning)
        thumb(false); frame(); precondition(burning && !onPad && head == mouse)
        frame(4); mouse.y += 5; move(to: mouse, dragging: false)
        precondition(inbox.isEmpty, "one movement is drawn once")
        frame(); precondition(burning && head == mouse)
        thumb(true); mouse.x += 6; move(to: mouse, dragging: false); frame(); precondition(!burning)
        frame(600); precondition(!awake && timer == nil, "nothing left to draw while the thumb rests")
        mouse = CGPoint(x: 80, y: 500); externalPointer(at: replayTime); frame()
        precondition(awake && burning && !onPad && head == mouse && wandPoint == nil, "the mouse takes it back")
        // The Wand goes to sleep during the recording. The fire doesn't notice.
        move(to: mouse, dragging: false); frame()
        thumb(false, wand: false); frame(); precondition(burning && head == mouse && lastInput == nil && !clearOnFrame)
        reset(); clear(); precondition(!awake && timer == nil && !desktop)
    }
}
WandPointerTrail(jet:true, elemental:true, selection:true, stories:true).testDesktopFire()
WandPointerTrail(jet:true, elemental:true, selection:true, stories:true).testDesktopHandover()
WandPointerTrail(jet:true).testDesktopFire()
WandPointerTrail(jet:true).testDesktopHandover()
extension WandPaintedLight {
    static func testSmallFlame(_ hz:Int,_ desktop:Bool) {
        let dt = 1 / CGFloat(hz)
        for direction in [CGVector(dx:1,dy:0), CGVector(dx:-1,dy:0), CGVector(dx:0,dy:1),
                          CGVector(dx:0,dy:-1), CGVector(dx:0.6,dy:-0.8)] {
            let flame = WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
            flame.mix.elementScroll=true; flame.mix.windFlame=true; flame.mix.freshTrail=true
            var p=CGPoint(x:410,y:400)
            func draw(_ speed:CGFloat,mac:Bool) {
                p.x += dt*direction.dx*speed; p.y += dt*direction.dy*speed
                flame.status(recording:true,touching:false,at:p,desktop:mac)
                flame.advance(dt)
                precondition(flame.nozzle==p)
            }
            for _ in 0..<hz {draw(42,mac:desktop)}
            let quiet=flame.draft.curve!
            let low=quiet.point(quiet.foot)
            precondition(low==CGPoint(x:p.x+7,y:p.y+17) && quiet.tip.dy < -0.99)
            precondition(quiet.height*quiet.length<22)
            for _ in 0..<hz {draw(1650,mac:desktop)}
            let hot=flame.draft.curve!
            precondition(hot.tip.dx*direction.dx + hot.tip.dy*direction.dy < -0.975)
            let end=hot.point(CGPoint(x:hot.foot.x,y:hot.foot.y-hot.height))
            precondition(hypot(end.x-p.x,end.y-p.y)>3)
            if direction.dy<0 {precondition(end.y>p.y+20)}
            draw(-1650,mac:desktop)
            let lag=flame.draft.curve!.tip
            precondition(lag.dx*direction.dx+lag.dy*direction.dy < -0.7)
            for _ in 0..<hz {draw(0,mac:desktop)}
            precondition(flame.draft.curve!.tip.dy < -0.99)
            p.x += 2000;draw(0,mac:desktop)
            precondition(flame.draft.curve!.tip.dy < -0.99)
            draw(1200,mac:!desktop)
            precondition(flame.draft.lower == .zero)
            flame.status(recording:false,touching:false,at:p)
            for _ in 0..<(3*hz) {flame.advance(dt)}
            precondition(flame.empty)
        }
    }
    // Check the live, attached flame separately from fire left on a trail.
    static func testWind(_ hz: Int, _ desktop: Bool) {
        let dt = 1/CGFloat(hz)
        func lit(_ latest: Bool) -> WandPaintedLight {
            let light = WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
            light.mix.elementScroll = true
            light.mix.windFlame = latest
            return light
        }
        func advance(_ light: WandPaintedLight, _ p: CGPoint, mac: Bool) {
            light.status(recording:true,touching:false,at:p,desktop:mac)
            light.advance(dt)
            precondition(light.nozzle == p)
        }
        for speed: CGFloat in [300,900,2000] {
            for sign: CGFloat in [-1,1] {
                let light=lit(true), prior=lit(false)
                var p=CGPoint(x:80,y:400), serial=0
                for _ in 0..<hz/2 {
                    p.x += dt*speed*sign
                    advance(light,p,mac:desktop); advance(prior,p,mac:desktop)
                    let picture=light.frame()
                    precondition(picture.serial != serial && !picture.keepsEdge && !picture.keepsHalo)
                    serial = picture.serial
                    precondition(prior.draft.curve == nil)
                }
                let curve=light.draft.curve!, foot=CGPoint(x:p.x+1,y:p.y-8)
                let tip=curve.point(CGPoint(x:foot.x,y:foot.y-46))
                precondition(curve.point(foot)==foot && (tip.x-foot.x)*sign < -21 && tip.y < foot.y-15)
                let box=light.frame().tube(6).body.boundingBoxOfPath
                precondition(box.maxY < p.y-5 && (box.midX-foot.x)*sign < -4)
                p.x -= dt*speed*sign; advance(light,p,mac:desktop)
                precondition(light.draft.upper.dx*sign > 0)
                for _ in 0..<hz/4 {p.x -= dt*speed*sign; advance(light,p,mac:desktop)}
                precondition(light.draft.curve!.tip.dx*sign > 0)
                for _ in 0..<hz {advance(light,p,mac:desktop)}
                precondition(light.draft.curve==nil && !light.draft.moved)
                for _ in 0..<hz/3 {p.y += dt*speed*sign; advance(light,p,mac:desktop)}
                let upright=light.draft.curve!
                precondition((upright.length-1)*sign > 0.04 && upright.tip.dy < -0.99)
                p.x += 6; advance(light,p,mac:!desktop)
                precondition(light.draft.curve==nil)
                p.x -= 980; advance(light,p,mac:!desktop)
                precondition(light.draft.curve==nil && light.draft.lower == .zero)
                light.status(recording:true,touching:true,at:p)
                for _ in 0..<hz/5 {light.advance(dt)}
                precondition(!light.emitting && light.draft.last==nil && light.thrust==0)
                light.status(recording:false,touching:false,at:p)
                for _ in 0..<(2*hz) {light.advance(dt)}
                precondition(light.empty)
            }
        }
    }
    func testLiftAndAim(_ hz:Int) {
        let p=CGPoint(x:700,y:180),dt=1/CGFloat(hz)
        status(recording:true,touching:true,at:p)
        for _ in 0..<hz {advance(dt)}
        precondition(empty && !emitting && thrust==0)
        for i in 0...40 {
            advance(dt)
            move(CGPoint(x:100+i*15,y:180),strength:1,broke:i==0,dragging:false)
        }
        let trail=frame()
        precondition(!beads.isEmpty && beads.allSatisfy{$0.mood == .fire})
        for i in 0..<4 {precondition(trail.tube(i).body.isEmpty)}
        status(recording:true,touching:false,at:p)
        var lit=false
        for _ in 0..<hz/5 { advance(dt);lit = lit || !flames.isEmpty }
        precondition(lit && emitting && thrust>0.7 && nozzle==p)
        for _ in 0..<hz*2 {advance(dt)}
        let fire=frame()
        precondition(beads.isEmpty && !fire.extent.isNull && !fire.tube(6).body.isEmpty)
        precondition(motes.allSatisfy{$0.band>=4 && $0.p.y<p.y})
        status(recording:true,touching:true,at:p)
        precondition(!emitting)
        for _ in 0...hz/16 {advance(dt)}
        precondition(thrust==0)
        for _ in 0..<hz {advance(dt)}
        precondition(empty)
    }
    // Assess the actual lap and emitted strokes. Equal energy should light
    // a much smaller space on a tight spiral than on a broad one.
    func testStorm(_ hand:CGFloat,hot:Bool,x:CGFloat,y:CGFloat,rotation:CGFloat) {
        let center=CGPoint(x:-430,y:245)
        status(recording:hot,touching:true,at:center,emitting:false)
        let c=cos(rotation),s=sin(rotation)
        var first:CGFloat=0, peak:CGFloat=0, far:CGFloat=0
        var bursts=0, bursting=false, seeds=Set<Int>()
        for i in 0...576 {
            let a=hand * CGFloat(i) * .pi / 24
            let u=x*cos(a),v=y*sin(a)
            let p=CGPoint(x:center.x+u*c-v*s,y:center.y+u*s+v*c)
            advance(1.0/120)
            move(p,strength:0.72,broke:i==0,dragging:false)
            let big=echoes.contains{$0.big}
            if big && !bursting {bursts+=1}
            bursting=big
            if i==96 {first=storm}
            peak=max(peak,storm)
            if i%12==0 {
                _=frame()
                precondition(arcs.count<=12 && echoes.count<=3 && lap.count<=160)
                for z in arcs {
                    precondition((z.band>3)==hot)
                    seeds.insert(z.seed)
                    let dx=z.b.x-center.x,dy=z.b.y-center.y
                    let across=(dx*c+dy*s)/x,along=(dy*c-dx*s)/y
                    precondition(hypot(across,along)<1.6,"outward leap escaped drawn oval")
                    far=max(far,abs(across))
                }
            }
        }
        precondition(first<0.2 && peak>0.65 && bursts>=2 && seeds.count>=8 && far>0.78)
        precondition(abs(footprint.major-x)<3 && abs(footprint.minor-y)<3)
        precondition(hypot(eye.x-center.x,eye.y-center.y)<3)
        let size=footprint.major
        move(CGPoint(x:6600,y:1),strength:1,broke:false,dragging:false)
        precondition(spell==0 && footprint.major==size,"one stray point cannot enlarge the loop")
        move(center,strength:0,broke:true,dragging:false)
        for _ in 0..<360 {advance(1.0/120)}
        precondition(empty && spell==0 && lap.isEmpty)
    }
    func testCooling() {
        for i in 0...42 {
            advance(1.0/120)
            move(CGPoint(x:100+i*13,y:180),strength:1,broke:i==0,dragging:false)
        }
        _=frame()
        let fixed=beads.map{$0.p},first=glints
        advance(0.04);_=frame()
        precondition(!first.isEmpty && first.contains{$0>0.05} && glints != first)
        precondition(Array(fixed.suffix(beads.count))==beads.map{$0.p},"shimmer must not move the path")
        for _ in 0..<240 {advance(1.0/120)}
        precondition(empty)
    }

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
    func testSparseSquare() {
        // At three turns a second a 60 Hz stream can cut all four corners.
        for i in 0...200 {
            let a=CGFloat(i)*CGFloat.pi/10
            let x=cos(a), y=sin(a), r=40/max(abs(x),abs(y))
            advance(1.0/60)
            move(CGPoint(x:r*x,y:r*y),strength:0.7,broke:i==0,dragging:false)
            precondition(storm==0 && spell==0)
        }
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
            guard case let .scroll(_,_,_,travelling,_,_)?=inbox.last else {fatalError()}
            return travelling
        }
        // With a fake top edge, time advances only after the real worker returns.
        precondition(sendWheel(5,0.1))
        precondition(!sendWheel(5,0.04))
        precondition(sendWheel(-5,0.04))
        precondition(sendWheel(5,0.04))
        mousePressed()
        precondition(sendWheel(5,0.05))
        precondition(!sendWheel(5,0.05))
        reset()
    }
    func testMissingRange() {
        configure(allowed:true,recording:false,touching:true,mix:.init())
        let origin=CGPoint(x:280,y:90)
        func lines(_ dx:Double,_ dy:Double,_ time:Double,_ point:CGPoint?=nil)->Bool {
            replayTime+=time
            scroll(at:point ?? origin,x:dx,y:dy)
            wheelQueue.sync {}
            guard case let .scroll(_,_,_,travelling,_,_)?=inbox.last else {fatalError()}
            return travelling
        }
        precondition(lines(-8,0,0.5))
        precondition(!lines(-8,0,0.04))
        precondition(lines(8,0,0.04),"horizontal reversal")
        precondition(lines(0,8,0.15))
        precondition(!lines(0,8,0.04))
        precondition(lines(0,8,0.04,CGPoint(x:290,y:90)),"target changed")
        precondition(lines(0,8,0.15))
        precondition(lines(0,8,0.04),"no range must not hide the lines")
        mousePressed()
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
    func testLateMoves() {
        interval=1.0/120
        func moveAt(_ x:Int,_ y:Int=0,_ drag:Bool=false)->Event {
            .move(CGPoint(x:x,y:y),velocity:CGVector(dx:100,dy:0),strength:1,broke:false,dragging:drag)
        }
        let run:[Event]=[moveAt(0),moveAt(2),moveAt(4),moveAt(6),moveAt(6,5),moveAt(6,3),
                         .impact(.zero,.electricity),moveAt(1),moveAt(2,0,true)]
        precondition(trimLateMoves(run,age:0.004).count==run.count)
        let after=trimLateMoves(run,age:0.035)
        precondition(after.count==7)
        guard case .impact=after[4],case let .move(p,_,_,_,true)=after.last else {fatalError()}
        precondition(p.x==2)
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
for hz in [60,120] {
    WandPaintedLight(charged:true,expanding:true,jet:true).testLiftAndAim(hz)
    for mac in [false,true] { WandPaintedLight.testWind(hz,mac); WandPaintedLight.testSmallFlame(hz,mac) }
}
WandPaintedLight(charged:true,expanding:true,jet:true).testCooling()
WandPaintedLight(charged:true,expanding:true,jet:true).testOtherPaths()
WandPaintedLight(charged:true,expanding:true,jet:true).testSparseSquare()
for sign:CGFloat in [-1,1] {
    for hot in [false,true] {
        for (major,minor,tilt) in [(25,25,0.0),(175,175,0.0),(160,54,-0.73)] {
            WandPaintedLight(charged:true,expanding:true,jet:true).testStorm(sign,hot:hot,
                x:CGFloat(major),y:CGFloat(minor),rotation:tilt)
        }
    }
}
WandPaintedLight(charged:true,expanding:true).testEdge()
WandPaintedLight(charged:true,expanding:true).testBurst()
WandPaintedLight(charged:true).testBurst()
WandPaintedLight(charged:true).testEdge()
WandPaintedLight(charged:true).testFire()
for (value,up,down) in [(0.0,true,false),(1.0,false,true),(0.42,false,false),(-1.0,false,false),(Double.nan,false,false)] {
    let bar=WandScrollRange(minimum:0,maximum:1,value:value)
    precondition(bar.blocked(positive:true)==up && bar.blocked(positive:false)==down)
}
// An app can report just its normalized bar value, or a full range.
// Missing information never makes a target look blocked by itself.
let top:[AnyObject]=[NSNumber(value:0),NSNull(),NSNull()]
// Settings under the transparent, full-screen Magic Trail must never
// receive a worker AX hit. Test negative origin and changing z-order.
do {
 let p=CGPoint(x:-801,y:231), mine=getpid(), remote=mine+1
 func window(_ pid:pid_t, _ level:Int32=0, alpha:Double=1)->[String:Any] {
    [kCGWindowOwnerPID as String:pid,kCGWindowLayer as String:Int(level),
     kCGWindowAlpha as String:alpha,kCGWindowBounds as String:CGRect(x:-900,y:100,width:600,height:700).dictionaryRepresentation]
 }
 let overlay=window(mine,CGWindowLevelForKey(.statusWindow)), settings=window(mine), browser=window(remote)
 let local=WandProbeWindow.near(p,rows:[overlay,settings,browser])
 precondition(WandProbeWindow.owner(at:p,windows:local)==mine)
 precondition(WandProbeWindow.external(at:p,windows:local)==nil)
 let other=WandProbeWindow.near(p,rows:[overlay,window(mine,alpha:0),browser,settings])
 precondition(WandProbeWindow.external(at:p,windows:other)==remote)
 precondition(WandProbeWindow.external(at:p,windows:WandProbeWindow.near(p,rows:nil))==nil)
 precondition(WandProbeWindow.owner(at:.zero,windows:other)==nil)
 // The clear part of Notification Centre's screen-sized surface and
 // click-through overlays have the same bounds as a real hit.
 let top=WandProbeWindow(owner:remote+1,frame:local[0].frame,number:10)
 let center=WandProbeWindow(owner:remote,frame:local[0].frame,number:11)
 let app=WandProbeWindow(owner:mine,frame:local[0].frame,number:12)
 func resolved(_ n:Int)->WandProbeWindow? {
    WandProbeWindow.resolveWindow(n,at:p,in:[top,center,app],center:remote).first
 }
 precondition(resolved(11)?.confirmedNotificationWindow==true && resolved(11)?.owner==remote)
 precondition(resolved(12)?.confirmedNotificationWindow==false && resolved(12)?.owner==mine)
 precondition(resolved(10)?.confirmedNotificationWindow==false && resolved(0)?.owner==top.owner)
 precondition(resolved(99)?.confirmedNotificationWindow==false)
}
precondition(WandScrollRange.reported(top,normalized:false)==nil)
precondition(WandScrollRange.reported(top,normalized:true)!.blocked(positive:true))
let bottom:[AnyObject]=[NSNumber(value:1),NSNull(),NSNull()]
precondition(WandScrollRange.reported(bottom,normalized:true)!.blocked(positive:false))
do {
    let role=kAXScrollBarRole
    precondition(WandScrollRange.pageRange(top,role:role,enabled:true)!.blocked(positive:true))
    precondition(WandScrollRange.pageRange(bottom,role:role,enabled:true)!.blocked(positive:false))
    precondition(WandScrollRange.pageRange(bottom,role:role,enabled:false)==nil)
    precondition(WandScrollRange.pageRange(bottom,role:kAXSliderRole,enabled:true)==nil)
    let a=NSNumber(value:1)
    var error=AXError.cannotComplete
    let failure=AXValueCreate(.axError,&error)!
    error = .attributeUnsupported
    let omitted=AXValueCreate(.axError,&error)!
    precondition(WandScrollRange.pageRange([a,omitted,omitted],role:role,enabled:true)!.blocked(positive:false))
    for row:[AnyObject] in [[a,a,a],[a,NSNull(),a],[a,failure,failure],[a,failure,omitted]] {
        precondition(WandScrollRange.pageRange(row,role:role,enabled:true)==nil)
    }
}
precondition(WandScrollRange.reported([NSNull(),NSNull(),NSNull()],normalized:true)==nil)
precondition(WandScrollRange.reported([NSNumber(value:5),NSNumber(value:0),NSNumber(value:12)],normalized:true)!.blocked(positive:false)==false)
for sign in [1.0,-1.0] {
    var motion=WandScrollRange.Motion()
    for _ in 0..<8 {motion.observe(8);precondition(!motion.stopped)}
    motion.observe(8+sign);motion.observe(8+sign);precondition(!motion.stopped)
    motion.observe(8+sign);precondition(motion.stopped)
    motion.observe(8+sign*1.25);precondition(!motion.stopped)
}
var probes=0
let fakeEdges=WandPointerTrail(readRange:{ _,vertical,_ in
    precondition(vertical);probes+=1
    return WandScrollRange(minimum:0,maximum:1,value:0)
})
fakeEdges.testBoundaries()
precondition(probes==2)
var rangeRequests=0
WandPointerTrail(jet:true,readRange:{ _,vertical,_ in
    rangeRequests+=1
    guard rangeRequests<3 else {return nil}
    return WandScrollRange(minimum:0,maximum:1,value:vertical ? 0:1)
}).testMissingRange()
precondition(rangeRequests==3)
WandPointerTrail().testCrossing()
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).testElementChanges()
let fast=WandPointerTrail()
fast.testBacklog()
WandPointerTrail(jet:true,elemental:true).testLateMoves()
let trailHistory=WandTrailTiming.shared.recent(at:replayTime)
precondition(trailHistory.count<=60 && trailHistory.contains{$0.probes>0})
precondition(WandTrailTiming.shared.recent(at:replayTime+65).isEmpty)
extension WandPaintedLight {
    static func testNewClicks() {
        let point = CGPoint(x: 420, y: 250)
        for kind: WandTrailElement in [.electricity, .nature, .water, .fire] {
            for version in [false, true] {
                let brush = WandPaintedLight(charged: true, expanding: true, jet: true, elemental: true, closeSpray: version)
                brush.seed = 572
                brush.status(recording: kind == .fire, touching: true, at: point, hud: kind == .nature)
                for _ in 0..<4 { brush.click(point, kind: kind); brush.advance(0.026) }
                precondition(brush.strikes.count == 3 && brush.strikes.allSatisfy { $0.element == kind })
                for _ in 0..<6 {
                    let f = brush.frame()
                    precondition(!f.extent.isNull)
                    for i in 0...6 { precondition(!f.tube(i).body.contains(point)) }
                    switch kind {
                    case .electricity: precondition(!f.bands[1].isEmpty && !f.white.isEmpty)
                    case .fire: precondition(f.fire.allSatisfy { !$0.isEmpty })
                    case .nature: precondition(!f.bands[3].isEmpty && !f.white.isEmpty)
                    case .water: precondition(!f.bands[0].isEmpty && !f.bands[1].isEmpty)
                    }
                    brush.advance(0.034)
                }
                brush.advance(1)
                precondition(brush.empty && brush.frame().extent.isNull)
            }
        }
    }
    static func testElements() {
        let origin = CGPoint(x: 330, y: 180)
        func brush(current: Bool = false) -> WandPaintedLight {
            let brush = WandPaintedLight(charged: true, expanding: true, jet: true, elemental: true, closeSpray: current, stories: current)
            brush.seed = 572; brush.texture = 20; brush.crestAt = 280
            return brush
        }
        for kind: WandTrailElement in [.electricity, .fire, .nature, .water] {
            let b = brush()
            b.status(recording: kind == .fire, touching: true, at: origin, hud: kind == .nature)
            // A motion burst must not eat a quick click, even at the strike cap.
            for _ in 0..<3 { b.burst(origin, power: 0.9, zeal: 1, heading: 0, click: false) }
            for _ in 0..<4 {
                b.click(origin, kind: kind == .water ? .water : nil)
                precondition(b.strikes.count == 3 && b.strikes.last?.element == kind)
                b.advance(0.05)
            }
            precondition(b.strikes.allSatisfy { $0.element == kind })
            let single = brush()
            single.click(origin, kind: kind)
            single.status(recording: false, touching: true, at: origin)
            single.advance(0.08)
            let f = single.frame()
            precondition(!f.extent.isNull && f.extent.width > 55 && f.green)
            for i in 0...6 { precondition(!f.tube(i).body.contains(origin), "leave the target clear") }
            switch kind {
            case .electricity: precondition(!f.bands[0].isEmpty && !f.bands[1].isEmpty && !f.white.isEmpty && f.bands[0].boundingBoxOfPath.width > 90)
            case .fire: precondition(f.bands.allSatisfy { $0.isEmpty } && f.fire.allSatisfy { !$0.isEmpty } && f.extent.minY < origin.y - 50)
            case .nature: precondition(!f.bands[3].isEmpty && !f.white.isEmpty && f.bands[1].isEmpty)
            case .water: precondition(!f.bands[0].isEmpty && !f.bands[1].isEmpty && f.bands[1].boundingBoxOfPath.width < 60)
            }
            single.advance(1)
            precondition(single.empty && single.frame().extent.isNull)
        }
        // Same seed and age, V9 vs Latest. Guard the inward blue strike,
        // not just its peak intensity or outer bounds.
        let oldBlue = brush(current:true), newBlue = brush(current:true)
        oldBlue.click(origin,kind:.electricity)
        newBlue.click(origin,kind:.electricity,count:1)
        for _ in 0..<28 {
            let a = oldBlue.frame(), b = newBlue.frame()
            precondition(a.extent == b.extent && a.white == b.white)
            for i in 0..<4 {
                precondition(a.bands[i] == b.bands[i] && a.penumbra[i] == b.penumbra[i] && a.corona[i] == b.corona[i])
            }
            oldBlue.advance(0.015)
            newBlue.advance(0.015)
        }
        for kind:WandTrailElement in [.electricity,.fire,.nature] {
            let impacts=brush(current:true)
            var powers:[CGFloat]=[]
            for n in 1...3 {
                impacts.click(origin,kind:kind,count:n)
                precondition(impacts.strikes.count==1 && impacts.strikes.last!.count==n)
                powers.append(impacts.strikes.last!.power)
                for _ in 0..<8 {
                    let frame=impacts.frame()
                    precondition(!frame.extent.isNull)
                    if kind == .fire {
                        // Only the little embers leave the click. Even at full
                        // height the broad plumes stay attached to the strike.
                        let plume = frame.tube(4).body.boundingBoxOfPath
                        precondition(plume.width > 28 && plume.maxY >= origin.y - 21 && plume.minY >= origin.y - 110)
                    }
                    for i in 0...6 { precondition(!frame.tube(i).body.contains(origin)) }
                    impacts.advance(0.015)
                }
            }
            precondition(powers[0] < powers[1] && powers[1]<powers[2])
            if kind != .electricity { precondition(powers[0]*1.6 < powers[1]) }
            impacts.advance(0.39)
            if kind == .fire {
                let f=impacts.frame()
                precondition(!f.heat.isEmpty || !f.fire[0].isEmpty)
                precondition(impacts.strikes.last?.p==origin)
            }
            impacts.advance(1)
            precondition(impacts.empty)
        }
        let times = [50,100,200].map { (length: Int) -> CGFloat in
            let pen=brush()
            pen.mix.length=length
            pen.status(recording:false,touching:true,at:origin,hud:false)
            for i in 0...20 {
                pen.advance(1.0/120)
                pen.move(CGPoint(x:i*18,y:180),strength:0.8,broke:i==0,dragging:false)
            }
            let lifetime=pen.beads.last!.life
            pen.advance(4)
            precondition(pen.empty)
            return lifetime
        }
        precondition(times[0]*2 == times[1] && times[1]*2 == times[2])
        let b = brush()
        b.status(recording: false, touching: true, at: origin, hud: true)
        precondition(b.empty)
        for i in 0...30 {
            b.advance(1.0/120)
            b.move(CGPoint(x: i * 18, y: 180), strength: 0.8, broke: i == 0, dragging: i > 15)
        }
        let frame = b.frame()
        precondition(!frame.bands[3].isEmpty && frame.bands[0].isEmpty && b.motes.contains { $0.kind == .leaf })
        b.status(recording: true, touching: true, at: origin, hud: true)
        b.click(origin)
        precondition(b.strikes.last?.element == .fire)
        b.scroll(origin, way: CGVector(dx: 0, dy: 1), strength: 1, travelling: false)
        precondition(!b.fronts.isEmpty && !b.motes.contains { $0.kind == .drop })
        b.scroll(origin, way: CGVector(dx: 0, dy: -1), strength: 1)
        precondition(b.motes.contains { $0.kind == .drop && $0.v.dy < 0 })
        b.mix.hud = 0
        b.status(recording: false, touching: true, at: origin, hud: true)
        b.click(origin)
        precondition(b.strikes.last?.element == .electricity)
        b.mix.movement = 0
        let oldSeed = b.strikes.last?.seed
        b.click(origin)
        precondition(b.strikes.last?.seed == oldSeed)

        for d in [CGVector(dx: 1, dy: 0), CGVector(dx: -1, dy: 0), CGVector(dx: 0, dy: 1), CGVector(dx: 0, dy: -1)] {
            let b = brush()
            b.status(recording: true, touching: true, at: origin)
            var tip = origin
            for i in 0...80 {
                b.advance(1.0/120)
                tip.x += 19 * d.dx; tip.y += 19 * d.dy
                b.move(tip, strength: 1, broke: i == 0, dragging: false)
                _ = b.frame()
            }
            precondition(b.flames.count >= 2 && b.flames.count <= 14)
            precondition(b.flames.allSatisfy { $0.direction.dx * d.dx + $0.direction.dy * d.dy < -0.9 })
            let lengths = b.flames.map { $0.tall }
            precondition(lengths.max()! > 24 && lengths.max()! - lengths.min()! > 6)
            let prior = b.flames.first!.direction
            for _ in 0..<4 {
                tip.x -= 20 * d.dx; tip.y -= 20 * d.dy
                b.move(tip, strength: 1, broke: false, dragging: false)
            }
            precondition(b.flames.first!.direction == prior)
            b.status(recording: false, touching: false, at: tip)
            for _ in 0..<240 { b.advance(1.0/120) }
            precondition(b.empty)
        }
        let old = WandPaintedLight(charged: true, expanding: true, jet: true)
        old.status(recording: false, touching: true, at: origin, hud: true)
        old.click(origin)
        precondition(old.strikes.last?.element == nil && old.strikes.last?.power == 0.6 && !old.frame().green)
    }
}
WandPaintedLight.testElements()
WandPaintedLight.testNewClicks()
extension WandPointerTrail {
    func testOnPadFeedback(_ latest: Bool) {
        var levels = WandTrailMix()
        levels.dragCue = latest
        let p = CGPoint(x: 130, y: 80)
        configure(allowed:true, recording:false, touching:true, mix:levels)
        click(at:p, count:1, tap:true)
        click(at:p, count:1, tap:false)
        let marks = inbox.compactMap { event -> Int? in
            if case let .impact(_, .electricity, count) = event { return count }
            return nil
        }
        precondition(marks == [1] && selecting == nil)
        precondition((contact?.drag == true) == latest)
        if latest {
            precondition(contact?.p == p)
            var frame = streams.frame(head:p)
            WandPaintedLight.brackets(p, 0.4, levels, in:&frame)
            let path = frame.tube(0).body
            precondition(!path.isEmpty && frame.selection == nil && !path.contains(p))
            for dx:CGFloat in [-11,11] {
                precondition(path.contains(CGPoint(x:p.x+dx, y:p.y)))
            }
            var gone = streams.frame(head:p)
            WandPaintedLight.brackets(p, 1, levels, in:&gone)
            precondition(gone.tube(0).body.isEmpty)
        }
        move(to:CGPoint(x:135,y:80),dragging:true,selectionOrigin:p)
        precondition(selecting != nil)
        endSelection()
        precondition(selecting == nil)
        reset()
    }
}
for latest in [false,true] {
    WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).testOnPadFeedback(latest)
}
extension WandPaintedLight {
    static func testBlueUnderlining() {
        func widths(_ latest:Bool, _ force:CGFloat, _ mode: Mood = .cool) -> Lanes {
            let b = WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
            b.mix.dragCue = latest
            b.seed=572; b.texture=20; b.crestAt=280
            b.status(recording:mode == .fire,touching:true,at:.zero,hud:mode == .vine)
            for i in 0..<12 { b.move(CGPoint(x:14*i,y:0),strength:force,broke:i==0,dragging:mode == .surge) }
            return b.beads.last!.girth
        }
        for force:CGFloat in [0.05,0.7,1] { precondition(widths(false,force)==widths(true,force)) }
        for mode:Mood in [.fire,.vine,.surge] { precondition(widths(false,0.24,mode)==widths(true,0.24,mode)) }
        let old=widths(false,0.11), new=widths(true,0.11)
        precondition(new[0]==old[0] && new[1]==old[1] && old[2]>0 && new[2]==0)
        precondition(widths(true,0.14)[2]>0)
    }
}
WandPaintedLight.testBlueUnderlining()
extension WandPointerTrail {
    func testElementRouting() {
        let p = CGPoint(x: 140, y: 180)
        configure(allowed: true, recording: false, touching: true, mix: .init(), hud: true)
        click(at: p)
        configure(allowed: true, recording: true, touching: true, mix: .init(), hud: true)
        click(at: p)
        scroll(at: p, x: 0, y: 8)
        replayTime += 0.65
        scroll(at: p, x: 0, y: 1)
        mousePressed()
        scroll(at: p, x: 0, y: -8)
        configure(allowed: true, recording: false, touching: true, mix: .init())
        click(at: p)
        let impacts = inbox.compactMap { event -> WandTrailElement? in
            if case let .impact(_, element, _) = event { return element }
            return nil
        }
        precondition(impacts == [.nature, .fire, .water, .water, .electricity])
        externalPointer(at: replayTime)
        precondition(inbox.isEmpty)
        reset()
    }
}
extension WandPointerTrail {
    func testRecordingIvy() {
        var levels=WandTrailMix()
        levels.loopCasting=true; levels.natureTrail=true
        for hud in [false,true] {
            for voice in [false,true] {
                for preview in [false,true] {
                    configure(allowed:true,recording:voice,touching:true,mix:levels,hud:hud,desktop:true,previewing:preview)
                    precondition(recordingIvy == (hud && voice && !preview))
                    precondition(recording == (voice && !hud))
                }
            }
        }
        for key in [\\WandTrailMix.natureTrail,\\WandTrailMix.loopCasting] {
            var without=levels
            without[keyPath:key]=false
            configure(allowed:true,recording:true,touching:true,mix:without,hud:true)
            precondition(!recordingIvy && !recording)
        }
        reset()
    }
    func testIgnition() {
        let p = CGPoint(x:370,y:250)
        func live(_ voice: Bool, _ menu: Bool = false) {
            configure(allowed:true, recording:voice, touching:true, mix:.init(), hud:menu)
        }
        live(false); live(true); precondition(sparkAt == nil) // No Wand ownership
        live(false); move(to:p,dragging:false); live(true)
        precondition(sparkAt?.p == p && recording)
        let started = sparkAt!.start
        replayTime += 0.08; live(true)
        precondition(sparkAt?.start == started)
        live(true,true); precondition(!recording && sparkAt == nil)
        click(at:p)
        guard case .impact(_, .nature, _) = inbox.last else {preconditionFailure("HUD wins over voice")}
        live(true); precondition(recording && sparkAt == nil)
        live(false); live(true); precondition(sparkAt != nil)
        externalPointer(at:replayTime); precondition(sparkAt == nil && wandPoint == nil)
        reset()
    }
}
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).testIgnition()
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).testRecordingIvy()
let elementalTrail = WandPointerTrail(jet: true, elemental: true)
elementalTrail.testElementRouting()

// Use the same time and path for the V6 preview and the new trail.
// Synthetic hands drift across the screen, speed up, wobble and draw uneven loops.
extension WandPaintedLight {
    func testRoughLaps(_ hz: Int, hand: CGFloat, hot: Bool) {
        status(recording:hot,touching:true,at:.zero,emitting:false)
        let dt = 1 / CGFloat(hz)
        var low: CGFloat = 1, widest: CGFloat = 0, tightest: CGFloat = 1000
        for i in 0...6*hz {
            let t = CGFloat(i)*dt
            let a = hand * 2 * CGFloat.pi * (1.95*t + 0.068*sin(t*8))
            let r: CGFloat = (110 + 58*sin(t*2.8)) * (1 + 0.18*sin(3*a) - 0.09*cos(5*a))
            let x: CGFloat = -550 + 85*t + r*cos(a) + 3*sin(21*a)
            let y: CGFloat = 320 + 23*cos(3*t) + 0.74*r*sin(a) + 3*cos(19*a)
            advance(dt)
            move(CGPoint(x:x,y:y),strength:0.72,broke:i==0,dragging:false)
            if t > 2 {
                low = min(low,storm)
                widest = max(widest,footprint.major)
                tightest = min(tightest,footprint.major)
            }
            if i % 12 == 0 { _ = frame() }
            precondition(!streaking && lap.count<=160 && arcs.count<=12 && echoes.count<=3 && motes.count<=64)
        }
        if elemental {
            precondition(low > 0.3 && spell >= 9 && sense == hand)
            precondition(widest > 2*tightest && abs(eye.x + 40) < 120)
        } else { precondition(low == 0, "V6 should reproduce a dropout on this path") }
        for _ in 0..<3*hz { advance(dt) }
        precondition(empty && spell == 0)
    }

    func testLineSpell(_ hz: Int, vertical: Bool, hot: Bool) {
        status(recording:hot,touching:true,at:.zero,emitting:false)
        let dt = 1 / CGFloat(hz)
        var lit = false
        for i in 0...hz*4 {
            let a = 2*CGFloat.pi*CGFloat(i)*dt*2.8
            let x: CGFloat = 170*cos(a), y: CGFloat = 7*sin(2*a)+2*cos(9*a)
            advance(dt)
            move(vertical ? CGPoint(x:y,y:x) : CGPoint(x:x,y:y),strength:1,broke:i==0,dragging:false)
            if i % 8 == 0 { _ = frame() }
            if i < hz/2 || !elemental { precondition(spell==0 && !streaking) }
            if elemental && i > hz*2 {
                precondition(streaking && storm > 0.4 && footprint.major > 150 && footprint.minor < 45)
                precondition(abs(vertical ? footprint.axis.dy : footprint.axis.dx) > 0.97)
                for arc in arcs {
                    lit = true
                    precondition((arc.band>3)==hot)
                    precondition(abs(vertical ? arc.b.x : arc.b.y) < 38)
                }
            }
        }
        precondition(lit==elemental)
        status(recording:false,touching:false,at:.zero,emitting:false)
        precondition(spell==0 && sweep==nil)
        for _ in 0..<3*hz { advance(dt) }
        precondition(empty)
    }

    func testQuietSpells(_ hz: Int) {
        for kind in 0..<7 {
            for i in 0...2*hz {
                let a = CGFloat(i)*CGFloat.pi*4 / CGFloat(hz)
                let x = cos(a), y = sin(a), m = max(abs(x),abs(y))
                let shapes = [CGPoint(x:160*x,y:100*sin(2*a)), CGPoint(x:170*x/m,y:170*y/m),
                              CGPoint(x:160*x,y:120*sin(7*a)), CGPoint(x:10*x,y:10*y),
                              CGPoint(x:43*cos(3*a),y:0), CGPoint(x:0,y:160*cos(0.4*a)),
                              CGPoint(x:i%2==0 ? 160 : -160,y:0)]
                advance(1/CGFloat(hz))
                move(shapes[kind],strength:1,broke:i==0,dragging:false)
                precondition(spell==0 && !streaking && storm==0, "false charge on path " + String(kind))
            }
        }
    }
}
for rate in [60,120,240] {
    for current in [false,true] {
        for hand: CGFloat in [-1,1] {
            WandPaintedLight(charged:true,expanding:true,jet:true,elemental:current)
                .testRoughLaps(rate,hand:hand,hot:hand>0)
            WandPaintedLight(charged:true,expanding:true,jet:true,elemental:current)
                .testLineSpell(rate,vertical:hand<0,hot:hand>0)
        }
    }
    WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true).testQuietSpells(rate)
}

extension WandPaintedLight {
    func testMovingCentre(_ hand: CGFloat, _ speed: CGFloat, _ radius:CGFloat, _ shake: CGFloat) {
        let dt=CGFloat(1.0/120)
        var lowest:CGFloat=1
        for i in 0...720 {
            let t=CGFloat(i)*dt, a = hand * 2 * CGFloat.pi * (2*t + 0.043*sin(6*t))
            let r = radius * (1+shake*sin(3*a))
            let c = -1650 + speed*t
            let p=CGPoint(x:c+r*cos(a),y: 300 + 0.21*speed*t + 0.81*r*sin(a)+radius*0.12*cos(3*t))
            advance(dt)
            move(p,strength:0.8,broke:i==0,dragging:false)
            if i>240 {lowest=min(lowest,storm)}
        }
        precondition(lowest>0.14 && spell>=8 && sense==hand)
        precondition(abs(eye.x-(-1650+speed*6))<radius*1.85)
    }
}
// The centre travels up to a radius and a half per revolution.
// The newest loop can end over five thousand points from the first.
for radius:CGFloat in [55,165,300] {
    for factor:CGFloat in [0.5,1.0,1.5,2.0,2.5,3.0] {
        for hand:CGFloat in [-1,1] {
            WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true)
                .testMovingCentre(hand,radius*factor,radius,0.13)
        }
    }
}
extension WandPaintedLight {
    func testLeafFall(_ enabled: Bool, hz: Int) {
        mix.freshTrail = true; mix.natureTrail = true; mix.fallingIvy = enabled
        let origin = CGPoint(x:125,y:100)
        status(recording:false, touching:true, at:origin, hud:true)
        func stroke(_ x:Int, _ reset:Bool = false) {
            advance(1 / CGFloat(hz))
            move(CGPoint(x:x,y:100),strength:0.8,broke:reset,dragging:false)
        }
        stroke(125,true)
        for i in 0...45 { stroke(125+(i%2)*2) }
        for i in 0...20 { stroke(125+i*16) }
        precondition(!motes.contains { $0.kind == .airborne })
        for i in 1...10 { stroke(445-i*16) }
        let airborne = motes.filter { $0.kind == .airborne }
        guard enabled else { precondition(airborne.isEmpty && !frame().ivyTurns.isEmpty); return }
        precondition(airborne.count == 1 && airborne[0].p.x > 445)
        let first = frame()
        precondition(first.falling.count == 1)
        for _ in 0..<(hz*3/4) { advance(1 / CGFloat(hz)) }
        let later = frame()
        precondition(later.falling.count == 1)
        let leaf = later.falling[0]
        precondition(leaf.phase == first.falling[0].phase && leaf.point.y > first.falling[0].point.y+25)
        precondition(later.extent.contains(leaf.point) && leaf.point.x < 565)
        for _ in 0..<(hz*2) { advance(1 / CGFloat(hz)) }
        precondition(frame().falling.isEmpty)
        for i in 0...600 {
            stroke(285+16*(4-abs(i%8-4)))
            precondition(motes.count <= 64 && motes.filter { $0.kind == .airborne }.count <= 10)
        }
        status(recording:false,touching:true,at:origin,hud:false)
        precondition(frame().falling.isEmpty && !motes.contains { $0.kind == .airborne })
    }
    func testSolarTurn(_ enabled: Bool, recording hot: Bool, desktop mac: Bool = false) {
        mix.freshTrail = true; mix.touchFlame = true; mix.prominences = enabled
        let origin = CGPoint(x:125,y:100)
        status(recording:hot, touching:true, at:origin, desktop:mac)
        func stroke(_ p:CGPoint, _ reset:Bool = false) {
            advance(1/120)
            move(p,strength:0.8,broke:reset,dragging:false)
        }
        stroke(origin,true)
        for i in 0...36 { stroke(CGPoint(x:125+(i%2)*2,y:100)) }
        for i in 0...20 { stroke(CGPoint(x:125+i*16,y:100)) }
        precondition(!motes.contains { $0.kind == .prominence })
        for i in 1...10 { stroke(CGPoint(x:445-i*16,y:100)) }
        precondition(motes.contains { $0.kind == .filament })
        let eruptions = motes.filter { $0.kind == .prominence }
        guard enabled && hot else { precondition(eruptions.isEmpty); return }
        precondition(eruptions.count == 1)
        let arch = eruptions[0]
        precondition(arch.v.dx > 0.99 && arch.p.x == 445)
        let picture = Frame()
        prominence(arch,in:picture)
        precondition(picture.heat.boundingBox.maxX > 469 && picture.heat.boundingBox.minX >= 440)
        for i in 0...360 {
            stroke(CGPoint(x:285+16*(4-abs(i%8-4)),y:100))
            precondition(motes.count <= 64 && motes.filter { $0.kind == .prominence }.count <= 5)
        }
        status(recording:false,touching:true,at:origin,hud:true)
        precondition(!motes.contains { $0.kind == .prominence })
        for _ in 0...160 { advance(1/60) }
        precondition(motes.isEmpty)
    }
    func testCorners() {
        let dt: CGFloat = 1/120
        func step(_ x:CGFloat,_ y:CGFloat) {
            advance(dt)
            move(CGPoint(x:x,y:y),strength:0.06,broke:false,dragging:false)
        }
        for i in 0..<160 { step(CGFloat(i%2)*2,0) }
        for i in 0...110 { step(CGFloat(i),0) }
        precondition(!motes.contains{$0.kind == .filament})
        for _ in 0..<90 { advance(dt) }
        move(.zero,strength:1,broke:true,dragging:false)
        for i in 0...60 { step(CGFloat(i*10),0) }
        precondition(!motes.contains{$0.kind == .filament})
        for _ in 0..<120 { advance(dt) }
        precondition(!motes.contains{$0.kind == .filament})
        move(.zero,strength:1,broke:true,dragging:false)
        var l=false, r=false
        for i in 0...85 {
            step(CGFloat(4-abs(i%8-4))*8,0)
            for f in motes where f.kind == .filament {
                if f.p.x < -11 && f.v.dx < 0 { l=true }
                if f.p.x > 43 && f.v.dx > 0 { r=true }
            }
            precondition(motes.count <= 64 && journey == nil)
        }
        precondition(l && r)
        for sign:CGFloat in [-1,1] {
            for _ in 0..<160 { advance(dt) }
            move(CGPoint(x:60,y:0),strength:1,broke:true,dragging:false)
            var outside=false
            for i in 1...48 {
                let a = sign * CGFloat(i) * 0.15
                step(60*cos(a),60*sin(a))
                outside = outside || motes.contains{$0.kind == .filament && hypot($0.p.x,$0.p.y)>70}
            }
            precondition(outside)
        }
    }
    func testEnding() {
        for length:CGFloat in [0.25,16] {
            for peak:CGFloat in [0.12,1] {
                var world = Journey(fit: SkyFit(footprint),thread:[],seed:1,last:0,mode:.electricity)
                world.progress=1; world.goal=2; world.fade=1
                world.intensity=peak; world.elapsed=length
                journey=world
                for _ in 0..<30 { advance(0.01) }
                if length<1 { precondition((journey?.fade ?? 0)==0) }
                else { precondition(journey!.fade>0.7 && journey!.intensity==peak && journey!.progress==1) }
                for _ in 0..<190 { advance(0.01) }
                precondition(empty)
            }
        }
    }
    func testStory(mode:WandTrailElement, hand:CGFloat, radius:CGFloat) {
        let dt:CGFloat = 1/90, start = CGPoint(x:350,y:240)
        status(recording:mode == .fire,touching:true,at:start,hud:mode == .nature)
        screens = [(CGRect(x:0,y:0,width:1400,height:860),2)]
        var farthest:CGFloat=0, stages=Set<Int>()
        for i in 0...1485 {
            let t=CGFloat(i)*dt, a=hand*2*CGFloat.pi*(1.94*t + 0.032*sin(6*t))
            let r=radius*(1+0.09*sin(3*a)), x=350 + 35*t
            advance(dt)
            let p=CGPoint(x:x+r*cos(a),y:260+0.84*r*sin(a)+18*sin(2*t))
            move(p,strength:0.85,broke:i==0,dragging:false)
            if let sky=journey, i%9==0 {
                precondition(sky.progress+0.001 >= farthest && sky.mode==mode)
                farthest=sky.progress
                let image=frame()
                if let scene=image.sky {
                    let c=scene.canvas
                    precondition(c.thread.count<=16 && image.extent.width.isFinite)
                    precondition(c.intensity>=0 && c.intensity<=1 && c.ending==0)
                    precondition([c.heat,c.light,c.dark,c.glint,c.night,c.pearl].contains{!$0.isEmpty} || c.progress<1)
                    stages.insert(Int(c.progress/2))
                }
            }
        }
        precondition(farthest>24 && stages.count>=12,"journey stalled: \(farthest), \(stages)")
        let before = journey!.progress, strength=journey!.intensity
        status(recording:mode == .fire,touching:false,at:start,emitting:false,hud:mode == .nature)
        for _ in 0..<15 { advance(dt) }
        precondition(journey?.progress==before && journey?.intensity==strength)
        precondition(journey!.ending>0 && journey!.fade>0.25)
        for _ in 0..<300 { advance(dt) }
        precondition(empty && frame().sky==nil)
    }
}
WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true).testCorners()
for hz in [60,120] { for enabled in [false,true] {
    WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true).testLeafFall(enabled,hz:hz)
} }
for (v,fire,mac) in [(false,true,false),(true,false,false),(true,true,false),(true,true,true)] {
    WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true).testSolarTurn(v,recording:fire,desktop:mac)
}
WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true).testEnding()
for (kind,hand,radius):(WandTrailElement,CGFloat,CGFloat) in [(.electricity,1,96),(.nature,-1,140),(.fire,-1,61),(.fire,1,195)] {
    WandPaintedLight(charged:true,expanding:true,jet:true,elemental:true,closeSpray:true,stories:true)
        .testStory(mode:kind,hand:hand,radius:radius)
}

// Ethan wants the story to keep going past the original opening. Exercise
// the same turns through both versions, including the actual canvas handoff. — GPT-6.3 Astra
extension WandPaintedLight {
    static func testStoryVersions(_ mode: WandTrailElement) {
        let start = CGPoint(x: 442, y: 270)
        let dt: CGFloat = 1/60, hand: CGFloat = mode == .nature ? -1 : 1
        func play(_ latest: Bool) -> CGFloat {
            let brush = WandPaintedLight(charged:true, expanding:true, jet:true, elemental:true, closeSpray:true, stories:true)
            brush.mix.elementScroll = latest
            brush.nextSky = 811
            brush.seed = 19191
            brush.screens = [(CGRect(x:0,y:0,width:1400,height:860),2)]
            func pad(_ down: Bool) {
                brush.status(recording:mode == .fire, touching:down, at:start, emitting:false, hud:mode == .nature)
            }
            func tick() {
                replayTime += Double(dt)
                brush.advance(dt)
            }
            func circles(_ turns: Int) {
                for i in 0...(turns * 30) {
                    let a = hand * 2 * CGFloat.pi * CGFloat(i) / 30
                    tick()
                    brush.move(CGPoint(x:350+92*cos(a),y:270+85*sin(a)),strength:0.85,broke:i==0,dragging:false)
                }
            }
            func canvas() -> WandSpellCanvas {
                guard let sky = brush.frame().sky else { preconditionFailure("missing story frame") }
                precondition(sky.mode == mode && (sky.canvas.book != nil) == latest)
                return sky.canvas
            }
            pad(true)
            circles(32)
            let live = canvas()
            precondition(live.progress > WandSpellBook.opening && live.ending == 0)
            if latest {
                precondition(live.book!.weight > 0)
                // Seek a live cast across the final join without replaying
                // hours of input. Only the story wraps, never the gesture. — GPT-6.3 Astra
                let end = WandSpellBook.span + WandSpellBook.returnTo
                brush.journey?.elapsed = end / 2
                for offset: CGFloat in [-0.001, 0.001] {
                    brush.journey?.goal = end + offset
                    brush.journey?.progress = end + offset
                    let c = canvas()
                    precondition(c.seed == live.seed && brush.journey?.progress == end + offset)
                    precondition(c.book!.weight < 0.01 && abs(c.book!.openingLap - WandSpellBook.returnTo) < 0.01)
                    precondition([c.night,c.pearl,c.heat,c.light,c.dark,c.glint].contains { !$0.isEmpty })
                }
            }
            let held = canvas()
            pad(false)
            for _ in 0..<9 { tick() }
            let fading = canvas()
            precondition(fading.progress == held.progress && fading.ending > 0 && fading.seed == held.seed)
            // Even inside the rough-lap grace period a real lift ends the cast.
            pad(true)
            circles(latest ? 3 : 2)
            let fresh = canvas()
            precondition(fresh.seed != live.seed && fresh.progress < WandSpellBook.opening)
            pad(false)
            for _ in 0..<180 { tick() }
            precondition(brush.empty && brush.frame().sky == nil)
            return live.progress
        }
        let latest = play(true), previous = play(false)
        precondition(abs(latest + 2 - previous) < 0.001, "only the first two confirmation turns should differ")
    }
}
for mode: WandTrailElement in [.electricity, .nature, .fire] { WandPaintedLight.testStoryVersions(mode) }

// Starting at a different point in the same sequence still repeats all
// the same encounters in order. Compare neighbours across the entire cycle. — GPT-6.3 Astra
func storySuccessors(seed: Int, cycle: Int) -> [Int:Int] {
    let start = WandSpellBook.opening + CGFloat(cycle) * WandSpellBook.span
    let ids = (0..<WandSpellBook.chapters).map { i in
        WandSpellBook(start + (CGFloat(i)+0.5) * WandSpellBook.length, seed:seed).scene.id
    }
    precondition(Set(ids).count == ids.count)
    var next = [Int:Int]()
    for i in ids.indices { next[ids[i]] = ids[(i+1) % ids.count] }
    return next
}
let firstStory = storySuccessors(seed:811, cycle:0)
precondition(firstStory != storySuccessors(seed:811+1024, cycle:0), "higher seed bits only shifted the story")
precondition(firstStory != storySuccessors(seed:811, cycle:1), "the next cycle only shifted the story")

// Figure eights and the portal, on Latest. The hand is synthetic: one side of the eight is bigger,
// it trembles, drifts over the seam between two displays and never keeps perfect time.
// — Claude Opus 5.6
extension WandPaintedLight {
    static func eightTrail(latest: Bool = true) -> WandPaintedLight {
        let light = WandPaintedLight(charged:true, expanding:true, jet:true, elemental:true, closeSpray:true, stories:true)
        light.mix.elementScroll = latest
        light.seed = 4711
        light.screens = [(CGRect(x:-1440,y:0,width:1440,height:900),2), (CGRect(x:0,y:-90,width:1920,height:1080),1)]
        return light
    }
    static func eight(_ a: CGFloat, _ wide: CGFloat, _ tall: CGFloat, tilt: CGFloat = 0, lopsided: CGFloat = 0, shake: CGFloat = 0) -> CGPoint {
        let s: CGFloat = 1 + lopsided * cos(a)
        let u: CGFloat = wide * s * cos(a) + shake * sin(17 * a)
        let v: CGFloat = tall * s * sin(2 * a) + shake * cos(13 * a)
        return CGPoint(x: u * cos(tilt) - v * sin(tilt), y: u * sin(tilt) + v * cos(tilt))
    }
    func eightStep(_ p: CGPoint, _ dt: CGFloat, start: Bool = false, strength: CGFloat = 0.8) {
        replayTime += Double(dt)
        advance(dt)
        move(p, strength: strength, broke: start, dragging: false)
        precondition(trace.count <= 160 && lap.count <= 160 && motes.count <= 64 && arcs.count <= 12 && echoes.count <= 3)
    }

    /// Thirty eights. The story passes lap 24 without a restart, a jump or a second payment.
    func testInfinity(_ mode: WandTrailElement, hand: CGFloat, tilt: CGFloat) {
        let dt: CGFloat = 1/60, rate: CGFloat = 1.5
        status(recording: mode == .fire, touching: true, at: .zero, hud: mode == .nature)
        var cast: Int?, farthest: CGFloat = 0, last: CGPoint?, drawn = false
        for i in 0...1200 {
            let t = CGFloat(i) * dt, cycles: CGFloat = rate * t + 0.02 * sin(5 * t)
            let q = Self.eight(hand * 2 * CGFloat.pi * cycles, 140, 62, tilt: tilt, lopsided: 0.25, shake: 2)
            let home = CGPoint(x: -150 + 14 * t, y: 330 + 9 * sin(0.7 * t))
            let charge = spell
            eightStep(CGPoint(x: home.x + q.x, y: home.y + q.y), dt, start: i == 0)
            precondition(spell >= charge, "lost charge at \\(t) s in \\(mode)")
            precondition(spell <= cycles + 0.1, "an eight was paid for twice: \\(spell) for \\(cycles)")
            guard let sky = journey else { precondition(t < 2.2, "no story after \\(t) s in \\(mode)"); continue }
            precondition(sky.mode == mode && (cast == nil || cast == sky.seed) && sky.ending == 0)
            precondition(sky.progress >= farthest && sky.progress - farthest <= 2.15 * 0.076)
            cast = sky.seed; farthest = sky.progress
            if t > 3 {
                // The whole shape, not the half he is on or the place where the pen is.
                let middle = CGPoint(x: home.x + 38 * cos(tilt), y: home.y + 38 * sin(tilt)), c = sky.fit.center
                precondition(woven && hypot(c.x - middle.x, c.y - middle.y) < 28, "portal off the eight at \\(t) s: \\(c), \\(middle)")
                let size = sky.fit.xx + sky.fit.yy
                precondition(size > 160 && size < 270, "portal size \\(size)")
                if let last { precondition(hypot(c.x - last.x, c.y - last.y) < 6, "portal jumped at \\(t) s") }
            }
            last = sky.fit.center
            if i % 24 == 0 { drawn = frame().sky != nil || drawn }
        }
        precondition(farthest > 24 && spell > 24 && drawn, "eights stalled: \\(farthest), \\(spell)")
        // Letting go ends it, like any other spell.
        status(recording: mode == .fire, touching: false, at: .zero, emitting: false, hud: mode == .nature)
        precondition(spell == 0 && !woven && trace.isEmpty && journey?.resumable == false)
        for _ in 0..<240 { replayTime += Double(dt); advance(dt) }
        precondition(empty && journey == nil)
    }

    /// Flat, upright, large and round-lobed.
    static func testEightShapes() {
        let shapes: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [(170,36,0,60), (90,45,1.5708,120), (300,165,-0.6,120), (72,72,0.3,60)]
        for (wide, tall, tilt, hz) in shapes {
            for hand: CGFloat in [-1, 1] {
                let light = eightTrail()
                light.status(recording: false, touching: true, at: .zero)
                let dt = 1 / hz
                for i in 0...Int(5 * hz) {
                    let q = eight(hand * 2 * CGFloat.pi * 1.2 * CGFloat(i) * dt, wide, tall, tilt: tilt)
                    light.eightStep(CGPoint(x: q.x + 20, y: q.y + 300), dt, start: i == 0)
                }
                precondition(light.woven && !light.streaking && light.spell >= 4 && light.spell <= 6.6, "\\(wide) by \\(tall): \\(light.spell)")
                precondition(light.journey!.progress > 3)
                guard wide > 1.5 * tall else { continue }
                let f = light.footprint, across = f.axis.dx * sin(tilt) - f.axis.dy * cos(tilt)
                precondition(abs(across) < 0.15 && abs(f.major - wide) < 0.2 * wide && abs(f.minor - tall) < 0.3 * tall,
                             "eight fitted as \\(f.major) by \\(f.minor)")
            }
        }
    }

    /// None of these is an eight, however fast it goes. Nor is an eight drawn as slowly as aiming.
    static func testNotEights() {
        for hz in [60, 120] {
            let dt = 1 / CGFloat(hz)
            for kind in 0..<7 {
                let light = eightTrail()
                light.status(recording: false, touching: true, at: .zero)
                for i in 0...(kind == 6 ? 6 : 2) * hz {
                    let t = CGFloat(i) * dt, a = 4 * CGFloat.pi * t, x = cos(a), y = sin(a), m = max(abs(x), abs(y))
                    let back: CGFloat = 1.3 * x
                    let p: CGPoint
                    switch kind {
                    case 0: p = CGPoint(x: 160 * x, y: 120 * sin(7 * a))
                    case 1: p = CGPoint(x: 170 * x / m, y: 170 * y / m)
                    case 2: p = CGPoint(x: 10 * x, y: 10 * y)
                    case 3: p = CGPoint(x: 43 * cos(3 * a), y: 0)
                    case 4: p = CGPoint(x: 120 * sin(back), y: 80 * sin(2 * back)) // an S, scrubbed there and back
                    case 5: p = CGPoint(x: 400 * t, y: 70 * y)
                    default: p = eight(0.6 * CGFloat.pi * t, 70, 32)
                    }
                    light.eightStep(p, dt, start: i == 0, strength: kind == 6 ? 0.06 : 1)
                    precondition(light.spell == 0 && !light.woven && light.journey == nil, "charged by path \\(kind) at \\(hz) Hz")
                }
            }
        }
        // A straight sweep is still the line spell, though it is really a very thin eight.
        let line = eightTrail(), old = eightTrail(latest: false)
        for light in [line, old] {
            light.status(recording: false, touching: true, at: .zero)
            for i in 0...360 {
                let a = 2 * CGFloat.pi * 2.8 * CGFloat(i) / 120
                light.eightStep(CGPoint(x: 170 * cos(a), y: 7 * sin(2 * a) + 2 * cos(9 * a)), 1/120, start: i == 0, strength: 1)
                precondition(!light.woven)
            }
            precondition(light.streaking && light.journey == nil)
        }
        precondition(line.spell == old.spell)
    }

    /// The version before ignores the same eight. In Latest, leaving it adds nothing, and a new
    /// element starts a new story.
    static func testEightEdges() {
        let dt: CGFloat = 1/120
        func play(_ light: WandPaintedLight, _ seconds: ClosedRange<Int>) {
            for i in seconds.lowerBound*120...seconds.upperBound*120 where i > seconds.lowerBound*120 || i == 0 {
                light.eightStep(eight(4 * CGFloat.pi * CGFloat(i) * dt, 160, 100), dt, start: i == 0, strength: 1)
            }
        }
        let old = eightTrail(latest: false), now = eightTrail()
        for light in [old, now] { light.status(recording: false, touching: true, at: .zero); play(light, 0...3) }
        precondition(old.spell == 0 && old.journey == nil && old.trace.isEmpty && !old.woven)
        precondition(now.spell >= 4 && now.woven && now.journey!.mode == .electricity)
        let cast = now.journey!.seed
        now.status(recording: true, touching: true, at: .zero)
        now.advance(dt)
        precondition(now.journey == nil)
        play(now, 3...5)
        precondition(now.woven && now.journey!.mode == .fire && now.journey!.seed != cast && now.journey!.progress < 5)
        let charge = now.spell
        for i in 1...60 {
            now.eightStep(CGPoint(x: 160 + 9 * CGFloat(i), y: 40 * sin(CGFloat(i) * 0.3)), dt)
            precondition(now.spell <= charge, "charged after the eight")
        }
        now.eightStep(CGPoint(x: 5000, y: 0), dt, start: true)
        precondition(now.spell == 0 && now.trace.isEmpty && now.lobe == nil && now.journey == nil)
    }

    /// Pointing out an item must not open a world. The third rough turn
    /// can still move the centre across a display edge in either direction.
    static func testCircleIntent() {
        for mode: WandTrailElement in [.fire, .nature, .electricity] {
            for hand: CGFloat in [-1, 1] {
                for hz in [60,120] {
                    let light = eightTrail(), per = hz / 2
                    func turn(_ i: Int) {
                        let n = CGFloat(i) / CGFloat(per)
                        let a = hand * 2 * CGFloat.pi * n, r = 90 + 6 * sin(3 * a + n)
                        let q = CGPoint(x: -24 + n * 16 + r * cos(a), y: 310 + 0.9 * r * sin(a) + 3 * sin(5 * a))
                        light.eightStep(q,1 / CGFloat(hz),start:i == 0,strength:1)
                    }
                    light.status(recording: mode == .fire, touching:true, at:.zero, hud:mode == .nature)
                    for i in 0...2 * per { turn(i); precondition(light.journey == nil) }
                    precondition(!light.beads.isEmpty && light.spell > 0)
                    light.status(recording: mode == .fire, touching:false, at:.zero, hud:mode == .nature)
                    precondition(light.spell == 0 && light.journey == nil)
                    light.status(recording: mode == .fire, touching:true, at:.zero, hud:mode == .nature)
                    for i in 0...3 * per {
                        turn(i)
                        if i <= 2 * per { precondition(light.journey == nil) }
                    }
                    precondition(light.journey?.mode == mode && light.spell >= 3, "third circle at \\(hz) Hz: \\(light.spell)")
                }
            }
        }
    }

    /// Circles, then an eight, then circles, in one stroke. The charge never drops.
    static func testCirclesIntoEights() {
        let light = eightTrail(), r: CGFloat = 80
        light.status(recording: false, touching: true, at: .zero)
        var cast: Int?, crossed = false, charge: CGFloat = 0
        // Every loop leaves the origin going up. 1 is the right-hand circle and -1 the left.
        for (n, side) in ([1, 1, 1, -1, 1, -1, 1, 1, 1, 1] as [CGFloat]).enumerated() {
            for i in 0..<60 {
                let a = 2 * CGFloat.pi * CGFloat(i) / 60
                light.eightStep(CGPoint(x: side * r * (1 - cos(a)), y: 300 - r * sin(a)), 1/120, start: n == 0 && i == 0, strength: 1)
                precondition(light.spell >= charge, "charge fell from \\(charge) to \\(light.spell) in loop \\(n)")
                charge = light.spell
                crossed = crossed || light.woven
                if let sky = light.journey { precondition(cast == nil || cast == sky.seed); cast = sky.seed }
            }
        }
        precondition(crossed && !light.woven && charge >= 5 && charge <= 9, "ended at \\(charge)")
    }

    /// How far the portal strays from the real shape, in the version before and in Latest.
    static func portalError(_ kind: Int, latest: Bool) -> (center: CGFloat, size: CGFloat, step: CGFloat) {
        let light = eightTrail(latest: latest), dt: CGFloat = 1/120
        light.status(recording: false, touching: true, at: .zero)
        var worst: (center: CGFloat, size: CGFloat, step: CGFloat) = (0, 0, 0), last: CGPoint?
        for i in 0...720 {
            let t = CGFloat(i) * dt, a = 4 * CGFloat.pi * t
            var c = CGPoint(x: 0, y: 320), rx: CGFloat = 110, ry: CGFloat = 110, tilt: CGFloat = 0
            switch kind {
            case 0: break
            case 1: c.x = -480 + 160 * t; rx = 100; ry = 100
            case 2: rx = 60 + 20 * t; ry = rx
            default: rx = 140; ry = 140 - 12 * t; tilt = 0.3 * t
            }
            let u = rx * cos(a), v = ry * sin(a), k = cos(tilt), s = sin(tilt)
            light.eightStep(CGPoint(x: c.x + u * k - v * s, y: c.y + u * s + v * k), dt, start: i == 0)
            guard t > 3 else { continue }
            guard let fit = light.journey?.fit else { preconditionFailure("no portal for \\(kind)") }
            worst.center = max(worst.center, hypot(fit.center.x - c.x, fit.center.y - c.y))
            let x = fit.xx - (rx * k * k + ry * s * s), y = fit.yy - (rx * s * s + ry * k * k), z = fit.xy - (rx - ry) * k * s
            worst.size = max(worst.size, max(abs(x), abs(y), abs(z)))
            if let last { worst.step = max(worst.step, hypot(fit.center.x - last.x, fit.center.y - last.y)) }
            last = fit.center
        }
        return worst
    }
    static func testPortal() {
        let still = portalError(0, latest: true)
        precondition(still.center < 5 && still.size < 8 && still.step < 1.5, "a steady portal must hold still: \\(still)")
        let drift = portalError(1, latest: true), before = portalError(1, latest: false)
        precondition(drift.center < 32 && drift.center < 0.6 * before.center && drift.size < 16 && drift.step < 6,
                     "drifting circle: \\(drift), before: \\(before)")
        let grown = portalError(2, latest: true)
        precondition(grown.center < 16 && grown.size < 18, "growing circle: \\(grown)")
        let oval = portalError(3, latest: true)
        precondition(oval.center < 16 && oval.size < 28, "changing ellipse: \\(oval)")
    }
}
for (mode, hand, tilt): (WandTrailElement, CGFloat, CGFloat) in [(.electricity, 1, 0), (.nature, -1, 0.5), (.fire, 1, -0.9)] {
    WandPaintedLight.eightTrail().testInfinity(mode, hand: hand, tilt: tilt)
}
WandPaintedLight.testEightShapes()
WandPaintedLight.testNotEights()
WandPaintedLight.testEightEdges()
WandPaintedLight.testCircleIntent()
WandPaintedLight.testCirclesIntoEights()
WandPaintedLight.testPortal()
// A presentation circle must never obscure what the speaker is explaining.
// Exercise the actual brush, its clock and per-mode renderer, including the
// 332 trigger retained in the tests above.
extension WandPaintedLight {
    static func testScatter(_ mode: WandTrailElement, _ hz: Int) {
        let dt = 1 / CGFloat(hz)
        let points: [(CGFloat,CGFloat)] = [
            (-0.78,-0.72),(0.86,0.31),(-0.48,0.65),(0.38,-0.81),(0.57,0.69),(-0.93,-0.42),
            (0.79,-0.64),(-0.12,0.87),(-0.71,-0.77),(0.85,0.41),(-0.44,-0.02),(0.07,-0.85),
            (-0.19,0.89),(0.77,-0.78),(-0.93,-0.17),(0.34,0.53),(0.82,-0.76),(-0.84,0.31),
            (0.57,0.89),(-0.34,-0.69),(-0.68,0.74),(0.93,-0.28),(-0.34,-0.63),(0.27,0.92)]
        for kind in 0...5 {
            let brush = eightTrail()
            brush.mix.wildCasting = true
            brush.status(recording:mode == .fire, touching:true, at:.zero, hud:mode == .nature)
            var first: CGFloat?, duration: CGFloat = 0, farthest: CGFloat = 0
            for i in 0...hz*8 {
                let t = CGFloat(i)*dt, a = CGFloat.pi*t*4
                let p: CGPoint
                switch kind {
                case 0,1:
                    let r = 135 + 7*sin(a*3.1)
                    p = CGPoint(x: 14*t+r*cos(a), y: 300 + (kind == 0 ? r : -r)*0.79*sin(a))
                case 2: p = eight(a,166,67,tilt:0.52,lopsided:0.17,shake:1.5)
                case 3: p = CGPoint(x:150*cos(a),y:300+sin(a*7))
                case 4: p = CGPoint(x:3*sin(a*12),y:3*cos(a*9))
                default:
                    let u = t*7.6+0.13*sin(t*2.6), f = u-floor(u), j = Int(u)
                    let b = points[j % points.count], c = points[(j+1) % points.count]
                    let k = 0.42*f+0.58*f*f*(3-2*f)
                    let x = (b.0+(c.0-b.0)*k)*(285+30*sin(t*1.8))+25*cos(t*3.5)
                    let y = (b.1+(c.1-b.1)*k)*(211+24*cos(t*1.3))+16*sin(t*2.7)
                    p = CGPoint(x:x,y:400+y)
                }
                brush.eightStep(p,dt,start:i==0,strength:1)
                duration = max(duration,brush.scatter.duration)
                precondition(brush.scatter.bends.count <= 24)
                if let sky = brush.journey {
                    if first == nil { first = t }
                    precondition(kind == 5 && t >= Scatter.onset && sky.mode == mode, "false world \\(kind) at \\(t)")
                    farthest = max(farthest,sky.progress)
                }
                if i % hz == 0 { _ = brush.frame() }
            }
            if kind == 5 {
                precondition(first != nil && farthest > 2, "missed wild \\(hz) Hz: \\(duration), progress \\(farthest)")
            } else { precondition(first == nil) }
            brush.status(recording:mode == .fire,touching:false,at:.zero,emitting:false,hud:mode == .nature)
            for _ in 0..<(3*hz) { replayTime += Double(dt); brush.advance(dt) }
            precondition(brush.empty && brush.frame().sky == nil)
        }
    }
}
for hz in [60,120] {
    for mode: WandTrailElement in [.electricity,.nature,.fire] { WandPaintedLight.testScatter(mode, hz) }
}
// A 60-second scribble repeatedly looks like an eight for a few beats.
// The first implementation restarted the universe twice on the 240 Hz replay.
extension WandPaintedLight {
    func keepMoving(_ hz:Int, _ samples:Int, _ mode:WandTrailElement) {
        mix.keepChapter = true; mix.wildCasting = true; mix.elementScroll = true; mix.changingWorlds = true
        mix.freshTrail = true; mix.prominences = true; mix.cinematicSpells = true
        status(recording:mode == .fire,touching:true,at:.zero,hud:mode == .nature)
        let points: [(Double,Double)] = [
            (-0.89,-0.67),(0.93,-0.64),(-0.70,0.85),(0.89,0.87),(0.18,-0.79),
            (-0.43,0.74),(0.86,-0.12),(-0.91,0.12),(0.64,-0.7),(-0.12,0.69)]
        var id:Int?, last=0.0, eight=0
        for i in 0..<hz*60 {
            let dt=1/Double(hz)
            replayTime+=dt;advance(dt)
            for n in 0..<samples {
                let t=(Double(i)+Double(n)/Double(samples))*dt
                let u=t*7.6+0.13*sin(t*2.6), f=u-floor(u), j=Int(u)
                let b=points[j % points.count], c=points[(j+1) % points.count]
                let k=0.42*f+0.58*f*f*(3-2*f)
                let x=(b.0+(c.0-b.0)*k)*(285+30*sin(t*1.8))+25*cos(t*3.5)
                let y=(b.1+(c.1-b.1)*k)*(211+24*cos(t*1.3))+16*sin(t*2.7)
                move(CGPoint(x:860+x,y:570+y),strength:1,broke:i==0 && n==0,dragging:false)
            }
            if woven {eight+=1}
            guard let sky=journey else { precondition(id == nil); continue }
            if id == nil { id=sky.seed }
            precondition(id == sky.seed && sky.progress >= last)
            last=sky.progress
        }
        precondition(eight > hz && last > 90)
        for _ in 0..<(3*hz) { replayTime += 1/Double(hz); advance(1/CGFloat(hz)) }
        precondition(journey == nil && scatter.duration == 0)
    }
}
for (hz,n,mode) in [(60,1,WandTrailElement.nature),(120,2,.fire),(120,1,.electricity)] {
    WandPaintedLight.eightTrail().keepMoving(hz,n,mode)
}

// Changing subjects and reversing the way you circle is still pointing.
// Conversely, drawing an irregular shape slowly is still a spell.
extension WandPaintedLight {
    static func testSubjectSwitches(_ hz: Int) {
        let dt = 1 / CGFloat(hz)
        for rough: CGFloat in [0, 6] {
            let brush = currentTrail(.electricity)
            brush.mix.roaming = true
            let lap: CGFloat = 2.1, gap: CGFloat = 0.10
            for i in 0...Int((3*lap + 2*gap)*CGFloat(hz)) {
                let t = CGFloat(i)*dt
                let leg = min(2, Int(t/(lap+gap)))
                let u = t-CGFloat(leg)*(lap+gap)
                let a = 2*CGFloat.pi*min(1,u/lap)*(leg==1 ? -1 : 1)
                let center = 190*(CGFloat(leg)+max(0,(u-lap)/gap))
                let radius = 52+rough*sin(7*a)
                brush.eightStep(CGPoint(x:center+radius*cos(a), y:radius*sin(a)),dt,start:i==0)
                precondition(brush.journey == nil, "switching subjects should leave them visible")
            }
        }
        let vertices = [CGPoint(x:0,y:0), CGPoint(x:50,y:90), CGPoint(x:70,y:-25),
                        CGPoint(x:-5,y:70), CGPoint(x:102,y:20), CGPoint(x:-15,y:50)]
        for speed: CGFloat in [40,80] {
            let brush = currentTrail(.fire)
            brush.mix.roaming = true
            var stage = 0, u: CGFloat = 0
            for i in 0..<(hz*23) {
                let p = vertices[stage%vertices.count], q = vertices[(stage+1)%vertices.count]
                let length = hypot(q.x-p.x,q.y-p.y)
                let point = CGPoint(x:p.x+(q.x-p.x)*(u/length),y:p.y+(q.y-p.y)*(u/length))
                u += dt*speed
                if u >= length { u -= length; stage += 1 }
                brush.eightStep(point,dt,start:i==0)
                if brush.journey != nil { break }
            }
            precondition(brush.journey != nil, "missed a slow, continuous, irregular cast")
        }
    }
}
for hz in [60,120] { WandPaintedLight.testSubjectSwitches(hz) }

extension WandPaintedLight {
    static func testHookBeforeCircle(_ hz: Int, hook: Bool, hand: CGFloat) {
        let dt = 1 / CGFloat(hz)
        let brush = currentTrail(.electricity)
        brush.mix.roaming = true
        brush.mix.expandedOrbit = true
        let period: CGFloat = 1.5, rough: CGFloat = 9, radius: CGFloat = 60
        func erratic(_ t:CGFloat) -> CGPoint {
            let x=115*cos(6*t)+24*sin(15*t), y=83*sin(9.7*t)+13*cos(17*t)
            return CGPoint(x:x,y:350+y)
        }
        let steps = Int(0.7*CGFloat(hz))
        var base = CGPoint.zero
        for i in 0...steps {
            let t = CGFloat(i)*dt
            base = hook ? CGPoint(x:-500+500*min(1,t/0.55),y:350+60*max(0,(t-0.55)/0.15)) : erratic(t)
            brush.eightStep(base,dt,start:i==0)
        }
        let periodCount = Int((5*period)*CGFloat(hz))
        for i in 1...periodCount {
            let a = CGFloat(i)*dt*CGFloat.pi*2/period*hand
            let r = radius+rough*sin(7*a)+0.6*rough*sin(4*a)
            let p = CGPoint(x:base.x+r*cos(a)-radius, y:base.y+r*sin(a))
            brush.eightStep(p,dt)
            precondition(brush.journey == nil, "a hook before a loose outline must leave its subject visible")
        }
        let p0 = erratic(0)
        for i in 1...hz*8 {
            let p = erratic(CGFloat(i)*dt)
            brush.eightStep(CGPoint(x:p.x+base.x-p0.x, y:p.y+base.y-p0.y),dt)
            if brush.journey != nil { return }
        }
        preconditionFailure("a later erratic flourish should light a spell")
    }
}
for hz in [30, 60, 120, 240] {
    for hook in [true, false] {
        for hand: CGFloat in [1, -1] {
            WandPaintedLight.testHookBeforeCircle(hz, hook: hook, hand: hand)
        }
    }
}

// Lift stops real input. Only fresh turns can pick up an interrupted blue or red cast.
extension WandPaintedLight {
    static func checkGrip(_ hz: Int, recording: Bool, size: CGFloat) {
        let brush = currentTrail(recording ? .fire : .electricity)
        brush.mix.configureRoamingTrail(version:0)
        brush.mix.openSky = true; brush.mix.elementScroll = true; brush.mix.cinematicSpells = true
        brush.mix.touchFlame = true
        let dt = 1 / CGFloat(hz)
        var step = 0
        func shake(_ n: Int, start: Bool = false) {
            for i in 0..<n {
                let t=CGFloat(step)*dt
                let p=CGPoint(x:300+size*(56*cos(6*t)+11*sin(15*t)),y:370+size*(39*sin(9.7*t)+8*cos(17*t)))
                brush.eightStep(p,dt,start:start && i == 0)
                step += 1
            }
        }
        func lift(_ duration: CGFloat) {
            let p=brush.stroke.last!.p, charge=brush.stroke.active
            let progress=brush.journey?.progress
            brush.status(recording:recording,touching:false,at:p,desktop:recording)
            if recording { brush.move(p,strength:0,broke:true,dragging:false) }
            for _ in 0..<Int(duration/dt) {
                replayTime += Double(dt); brush.advance(dt)
                precondition(!brush.scatterActive && brush.scatter.duration == 0)
                precondition(brush.stroke.active <= charge)
                if let progress, let sky=brush.journey { precondition(sky.progress == progress && !sky.running) }
            }
            brush.status(recording:recording,touching:true,at:p)
        }
        shake(hz, start:true)
        let charge=brush.stroke.active
        precondition(charge>0.45 && brush.journey == nil)
        lift(0.30)
        precondition(brush.stroke.active == charge && brush.stroke.grip != nil)
        shake(hz*3, start:true)
        guard let seed=brush.journey?.seed else {fatalError("cast lost during first grip")}
        for duration:CGFloat in [0.03,0.12,0.31] {
            lift(duration)
            shake(1, start:true)
            precondition(!brush.scatterActive && brush.stroke.marks.last?.start == true)
            shake(hz-1)
            precondition(brush.journey?.seed == seed && brush.journey?.running == true && brush.frame().sky != nil,
                         "lost chapter on quick regrip \\(hz) \\(size) \\(duration)")
        }
        lift(0.08)
        // A stationary touch earns nothing. A stopped hand has to start over.
        for _ in 0..<hz { replayTime += Double(dt); brush.advance(dt) }
        precondition(!brush.scatterActive && brush.stroke.active == 0 && brush.stroke.grip == nil)
        shake(hz*3,start:true)
        precondition(brush.journey != nil && brush.journey?.seed != seed)
        lift(0.42)
        precondition(brush.stroke.active == 0 && brush.stroke.grip == nil)
        shake(hz,start:true); lift(0.08)
        brush.click(.zero,count:1)
        precondition(brush.stroke.grip == nil && !brush.scatterActive)
        shake(hz,start:true); lift(0.08)
        brush.status(recording:!recording,touching:true,at:.zero)
        precondition(brush.stroke.grip == nil && !brush.scatterActive)
        brush.status(recording:recording,touching:true,at:.zero)
        shake(hz,start:true); lift(0.08)
        brush.status(recording:recording,touching:false,at:.zero,desktop:recording)
        brush.move(CGPoint(x:55,y:48),strength:0.8,broke:true,dragging:false)
        precondition(brush.stroke.grip == nil && !brush.scatterActive)
        brush.status(recording:recording,touching:true,at:.zero)
        shake(hz,start:true); lift(0.08)
        brush.move(.zero,strength:1,broke:true,dragging:true)
        precondition(brush.stroke.grip == nil && brush.journey == nil)
    }
}
for hz in [30,60,120] {
    for red in [false,true] {
        for size:CGFloat in [0.5,1,3] { WandPaintedLight.checkGrip(hz,recording:red,size:size) }
    }
}


// A cast can outlast many laps of the old eight scenes. The Wand emitted
// two short lifts around one reported stop. Replay the intervals with a
// synthetic hand. Neither device hardware nor a live pointer is needed.
extension WandPaintedLight {
    static func sustainedSky(_ hz:Int, recording:Bool, version:Int) {
        let brush = currentTrail(recording ? .fire : .electricity)
        brush.mix.touchFlame = true
        brush.mix.customLooks = true
        brush.mix.configureRoamingTrail(version:0)
        brush.mix.configureSpells(version:version,enabled:true)
        guard version == 0 || version == 4 else {preconditionFailure()}
        precondition(brush.mix.openSky && brush.mix.wildlife && brush.mix.evolvingSpells == (version==0))
        let dt=CGFloat(1)/CGFloat(hz)
        var phase:CGFloat=0
        func stir(_ count:Int, first:Bool=false) {
            for i in 0..<count {
                let t = phase
                let p = CGPoint(x:132*cos(6*t)+32*sin(15*t),y:370+100*sin(9.7*t)+22*cos(17*t))
                brush.eightStep(p,dt,start:first && i==0)
                phase+=dt
            }
        }
        func gap(_ duration:Double) {
            let start = replayTime
            let pen = brush.stroke.last!.p
            let age = brush.journey?.elapsed
            brush.status(recording:recording,touching:false,at:pen,desktop:recording)
            if recording {brush.move(pen,strength:0,broke:true,dragging:false)}
            while replayTime-start<duration-1e-8 {
                let tick=min(Double(dt),duration-(replayTime-start))
                replayTime+=tick; brush.advance(CGFloat(tick))
                precondition(!brush.scatterActive && brush.castTravel==0)
                if let age, let sky = brush.journey { precondition(sky.elapsed==age && !sky.running) }
            }
            brush.status(recording:recording,touching:true,at:pen)
        }
        stir(hz*4,first:true)
        guard let launch=brush.journey, let opening=brush.frame().sky else {fatalError("Expected a lit sky")}
        precondition(opening.effect != nil)
        gap(0.224)
        stir(Int((0.179*Double(hz)).rounded()),first:true)
        gap(0.372)
        stir(hz*3,first:true)
        guard let resumed=brush.journey else {fatalError("No sky after regrip")}
        precondition((resumed.seed == launch.seed) == (version==0))
        if version==0 {
            precondition(resumed.elapsed > launch.elapsed+2 && resumed.running)
            // A few frames clipped on the same screen edge, then a fresh turn.
            for _ in 0..<hz/5 { replayTime+=Double(dt); brush.advance(dt) }
            stir(hz*2,first:true)
            precondition(brush.journey?.seed == launch.seed)
            // Fresh motion crossing a seam, within the delivery limit.
            let here=brush.stroke.last!.p
            brush.eightStep(CGPoint(x:here.x-430,y:here.y),dt)
            brush.eightStep(here,dt)
            precondition(brush.journey?.seed == launch.seed)
            stir(hz*2)
            let before=brush.journey!.elapsed
            gap(0.115)
            // Contact without motion never advances the story.
            for _ in 0..<hz*3 {replayTime+=Double(dt); brush.advance(dt)}
            precondition(brush.journey==nil && brush.stroke.grip==nil && !brush.stroke.lit)
            stir(hz*4,first:true)
            precondition(brush.journey!.elapsed < before && brush.journey!.seed != launch.seed)
            gap(0.52)
            precondition(brush.stroke.grip==nil && !brush.stroke.lit)
        }
    }
}
for hz in [30,60,120] {
    for recording in [false,true] {
        for version in [0,4] { WandPaintedLight.sustainedSky(hz,recording:recording,version:version) }
    }
}
for enabled in [true,false] {
    for trail in [0]+Array(1...25) {
        for film in [0,1,2,3,4,5,6,7] {
            var trial = WandTrailMix()
            trial.freshTrail = trail == 0 || trail>=13
            trial.touchFlame = trail == 0 || trail>=15
            trial.customLooks = WandTrailMix.offersLooks(trail)
            trial.configureRoamingTrail(version:trail)
            trial.configureSpells(version:film,enabled:enabled)
            precondition(trial.evolvingSpells == (enabled && (film==0 || film>=5) && (trail==0 || trail>=23)))
            precondition(trial.interactiveSpells == (trial.evolvingSpells && (film==0 || film>=6)))
            precondition(trial.flowingSpells == (trial.interactiveSpells && (film==0 || film>=7)))
            precondition(trial.scrollSprites == (trail==0 || trail>=25))
            precondition(trial.soil == (trail==0 || trail>=24) && trial.followsWheel==trial.soil)
            precondition(trial.living == (trial.freshTrail && film != 1))
            precondition(trial.changingWorlds == (trial.touchFlame && [0,3,4,5,6,7].contains(film)))
            precondition(trial.wildlife == (trial.touchFlame && [0,4,5,6,7].contains(film)))
            precondition(trial.usesParticles(hud:false) == (trial.roaming && [0,4,5,6,7].contains(film)))
            if trial.modeCasting { precondition(!trial.usesParticles(hud:true)) }
        }
    }
}


// A second route used to count four fast passes over a line as a spell.
// Exercise both routes through the live brush, including the travelling pen.
extension WandPaintedLight {
    static func realCast(_ mode: WandTrailElement) -> WandPaintedLight {
        let b=currentTrail(mode)
        b.mix.touchFlame=true; b.mix.customLooks=true
        b.mix.configureRoamingTrail(version:0)
        b.mix.configureSpells(version:0,enabled:true)
        return b
    }
    static func guideLine(_ hz:Int, mode:WandTrailElement, period:CGFloat, tilt:CGFloat) {
        let b=realCast(mode), dt=1/CGFloat(hz)
        var visible=false
        for i in 0...Int(4*period/dt) {
            let t=CGFloat(i)*dt, a=2*CGFloat.pi*t/period
            let x:CGFloat=165*cos(a), end=cos(a)*cos(a)
            let y=period>2 ? 20*end*end*end*sin(4*a)+15*t/period : 4*sin(2.7*a)
            b.eightStep(CGPoint(x:x*cos(tilt)-y*sin(tilt),y:400+x*sin(tilt)+y*cos(tilt)),dt,start:i==0)
            precondition(!b.stroke.infinity && !b.stroke.lit && !b.streaking && b.journey == nil)
            precondition(b.scatter.eightTime == 0 && b.scatter.duration == 0)
            visible = visible || b.beads.count > 6
        }
        precondition(visible)
        for i in 0...hz*4 {
            let t=CGFloat(i)*dt
            b.eightStep(CGPoint(x:132*cos(6*t)+32*sin(15*t),y:400+100*sin(9.7*t)+22*cos(17*t)),dt)
        }
        precondition(b.stroke.lit && b.journey != nil)
        let old=b.journey!.seed
        for i in 0...hz*3 {
            let t=CGFloat(i)*dt
            b.eightStep(CGPoint(x:165*cos(t*11),y:400+4*sin(t*7)),dt)
            precondition(b.journey?.seed==old && !b.streaking)
        }
    }
    static func looseEights(_ hz:Int, tilt:CGFloat, period:CGFloat, shape:Int) {
        let b=realCast(.electricity), dt=1/CGFloat(hz)
        // Keep the slow, tiny V6 controls as well as the brisk V7 paths below.
        if period>=2.5 || shape==1 { b.mix.configureSpells(version:6,enabled:true) }
        var id:Int?, last:CGFloat=0
        for i in 0...Int(5*period/dt) {
            let phase=CGFloat(i)*dt/period, a=2*CGFloat.pi*phase*(hz==60 ? -1:1)
            var x=120*cos(a), y=58*sin(2*a)
            switch shape {
            case 1: x *= 0.21; y *= 0.21
            case 2: y *= 0.22
            case 3: x=max(x,-70); y=min(y,44)
            case 4: x+=88*phase; y+=55*phase+14*cos(0.81*a)
            case 5: if phase>1.8 && phase<2.55 { y *= 0.05 }
            case 6: x+=17*sin(4.51*a); y+=11*cos(8.42*a)
            default: break
            }
            b.eightStep(CGPoint(x:x*cos(tilt)-y*sin(tilt),y:400+x*sin(tilt)+y*cos(tilt)),dt,start:i==0)
            if let seed=id {
                precondition(b.journey?.seed==seed && b.stroke.infinity && b.scatter.eightTime>=last)
            } else if b.scatter.eightTime>0 {id=b.journey?.seed}
            last=b.scatter.eightTime
        }
        precondition(id != nil && b.stroke.infinity && last > 0.5 && b.stroke.marks.count<=144)
    }
    static func circleTransfers() {
        for mode:WandTrailElement in [.fire,.electricity] {
            for shift:CGFloat in [0,130] {
                let b=realCast(mode), dt=1/CGFloat(60)
                for i in 0...300 {
                    let n=i/60, a=2*CGFloat.pi*CGFloat(i)*dt*(n.isMultiple(of:2) ? 1:-1)
                    let p=CGPoint(x:105*cos(a)+shift*CGFloat(n),y:390+82*sin(a))
                    b.eightStep(p,dt,start:i==0)
                    precondition(!b.stroke.infinity && !b.woven && b.journey==nil)
                }
            }
        }
    }
    static func cornerAndGrowth() {
        let b=realCast(.electricity), dt=1/CGFloat(60)
        var previous = CGPoint.zero, last=CGFloat(-1), seed:Int?
        for i in 0...1200 {
            let t=CGFloat(i)*dt
            var x=132*cos(6*t)+32*sin(15*t), y=100*sin(9.7*t)+22*cos(17*t)
            if t>=6 && t<12 {x=min(0,x+76);y=max(0,y-30)}
            if t>=13 {x=135*cos(7*t);y=58*sin(14*t)}
            let p=CGPoint(x:x,y:y+370)
            replayTime+=Double(dt);b.advance(dt)
            if p != previous {
                b.move(p,strength:0.8,broke:t-last>0.15,dragging:false)
                previous=p;last=t
            }
            if i==300 {seed=b.journey!.seed}
            if i>300 {precondition(b.journey?.seed==seed && b.frame().sky != nil)}
        }
        precondition(b.stroke.infinity && b.journey!.elapsed>10)
        func span(_ age:CGFloat) -> CGFloat {
            let out=Frame()
            b.drawOutburst(out,energy:1,duration:age,infinity:true)
            let box=(0...3).reduce(CGRect.null){$0.union(out.tube($1).body.boundingBoxOfPath)}
            return max(box.width,box.height)
        }
        let early=span(3), late=span(90)
        precondition(early>0 && late>early && late<3000)
    }
}
for hz in [30,60,120] {
    for mode:WandTrailElement in [.electricity,.fire] {
        WandPaintedLight.guideLine(hz,mode:mode,period:0.52,tilt:0)
        WandPaintedLight.guideLine(hz,mode:mode,period:2.7,tilt:0.46)
    }
    for shape in 0...6 {
        WandPaintedLight.looseEights(hz,tilt:hz==120 ? 1.57:0.82,period:hz==30 ? 2.5:1,shape:shape)
    }
}
WandPaintedLight.looseEights(60,tilt:0,period:5,shape:0)
WandPaintedLight.circleTransfers()
WandPaintedLight.cornerAndGrowth()

// Only Agent Flow needs an eight. Simulate pad, handover and Mac input
// through the actual paint and frame clocks without posting mouse events.
extension WandPaintedLight {
    static func recordingEntry(_ hz:Int, desktop:Bool) {
        let dt=1/CGFloat(hz), b=realCast(.electricity)
        b.mix.recordingEight=true
        func path(_ kind:Int, _ length:Int, start:Bool=true) {
            for i in 0...length {
                let t=CGFloat(i)*dt, a=t*2*CGFloat.pi
                var x=132*cos(6*t)+32*sin(15*t), y=100*sin(9.7*t)+22*cos(17*t)
                switch kind {
                case 1: x=170*cos(a);y=85*sin(a)
                case 2: x=3*cos(a);y=200*sin(18*t)
                case 3: x=112*cos(a);y=54*sin(2*a)+10*sin(5.2*a)
                case 4: x=161*sin(9*t);y=4*cos(15*t)
                case 5: x=130*sin(13*t);y=110*t.truncatingRemainder(dividingBy:3)
                case 6: x=120*sin(a);y=58*sin(2*a)
                case 7: x=120*cos(a)*(1+0.63*cos(a));y=58*sin(2*a)*(1+0.63*cos(a))
                case 8: x=180*sin(a);y=30*sin(4.5*a)+48*cos(5.5*a)
                case 9: x=135*sin(13*t);y=180*sin(2*t)
                default:break
                }
                let tilt:CGFloat=hz==120 ? -1.57 : 0.48
                b.eightStep(CGPoint(x:x*cos(tilt)-y*sin(tilt),y:340+x*sin(tilt)+y*cos(tilt)),dt,start:start && i==0)
            }
        }
        path(0,hz*4)
        precondition(b.stroke.lit && b.journey != nil)
        b.status(recording:true,touching:!desktop,at:.zero,desktop:desktop)
        for kind in [0,1,2,4,5,8,9] {
            path(kind,hz*9)
            precondition(b.emitting && b.recording && !b.stroke.lit && !b.streaking && b.journey==nil,"Unexpected recording spell from path \\(kind) at \\(hz)")
        }
        path(3,hz*3)
        precondition(b.stroke.infinity && b.journey != nil)
        let source=b.journey!.seed
        path(4,2*hz,start:false)
        precondition(b.journey?.seed==source && b.stroke.lit)
        for _ in 0...hz*3 {replayTime+=Double(dt); b.advance(dt)}
        if !desktop {
            path(1,hz*2)
            precondition(b.journey?.seed==source && b.stroke.lit)
            b.status(recording:true,touching:false,at:.zero,desktop:true)
        }
        precondition(!b.stroke.lit && b.stroke.grip==nil && b.recording && b.emitting)
        b.status(recording:true,touching:true,at:.zero)
        path(0,hz*3)
        precondition(!b.stroke.lit && b.journey==nil)
        path(3,hz*3)
        precondition(b.journey != nil && b.journey?.seed != source)
        b.releaseSpell()
        path(0,hz*3)
        precondition(!b.stroke.lit && b.journey==nil)
        b.status(recording:false,touching:true,at:.zero,hud:true)
        path(1,hz*4)
        precondition(b.journey != nil && b.nature)
        b.status(recording:true,touching:true,at:.zero)
        path(1,hz*3)
        precondition(!b.stroke.lit && b.journey==nil)
        for kind in [6,7] {
            b.releaseSpell()
            path(kind,hz+4)
            precondition(b.stroke.lit && b.journey != nil,"Single eight \\(kind) at \\(hz), desktop \\(desktop), lit \\(b.stroke.lit)")
        }
        b.releaseSpell()
        b.mix.recordingEight=false
        path(0,hz*4)
        precondition(b.stroke.lit && b.journey != nil)
    }
}
for hz in [30,60,120] {
    WandPaintedLight.recordingEntry(hz,desktop:false)
    WandPaintedLight.recordingEntry(hz,desktop:true)
}

// One button can become a click, a selection or a scroll. Exercise the
// queue, display ticks and rendered shape independently of pad release.
extension WandLightStreams {
    fileprivate var castForTest: WandPaintedLight { painted! }
}
extension WandPaintedLight {
    fileprivate var castSeed: Int? { journey?.seed }
    fileprivate var castTime: CGFloat { journey?.elapsed ?? -1 }
}
extension WandPointerTrail {
    func pressDuringCast(red: Bool, eight: Bool, version: Int, hz: Int) {
        let dt = 1.0/Double(hz)
        var levels = WandPaintedLight.realCast(red ? .fire : .electricity).mix
        levels.configureSpells(version:version,enabled:true)
        levels.recordingEight=eight
        func contact(_ down: Bool) {
            configure(allowed:true,recording:red,touching:down,mix:levels,desktop:red)
        }
        var pen=CGPoint(x:450,y:360)
        mouseLocation = { [unowned self] in CGPoint(x:pen.x,y:self.displayTop-pen.y) }
        func frame(_ ticks:Int = 1) {
            for _ in 0..<ticks {
                replayTime+=dt
                if !awake && posted { wake() } else if awake { tick() }
            }
        }
        func stroke(_ i: Int, dragging: Bool) {
            let a = CGFloat(Double(i)*dt*6.28)
            let anchor = pen
            if red && !eight {
                let t=CGFloat(Double(i)*dt)
                let x:CGFloat=132*cos(6*t)+32*sin(15*t)
                let y:CGFloat=100*sin(9.7*t)+22*cos(17*t)
                pen = CGPoint(x:450+x,y:360+y)
            } else {
                pen = CGPoint(x:450+140*cos(a),y:360+67*sin(2*a))
            }
            move(to:pen,dragging:dragging,selectionOrigin:dragging ? anchor : nil)
            frame()
        }
        contact(true)
        for i in 0..<hz*4 { stroke(i,dragging:false) }
        func brush() -> WandPaintedLight { streams.castForTest }
        guard let seed = brush().castSeed else { preconditionFailure("Unlit before press, red \\(red), eight \\(eight), version \\(version), hz \\(hz)") }
        func visible(_ why: String) {
            precondition(brush().castSeed == seed && brush().frame().sky != nil,why)
        }
        visible("before press")
        mousePressed()
        if version == 5 {
            stroke(1,dragging:true)
            precondition(brush().castSeed == nil)
            reset()
            return
        }
        frame(2*hz)
        visible("press before drag")
        let stopped = brush().castTime
        frame(hz)
        precondition(brush().castTime == stopped)
        click(at:pen,tap:false)
        for turn in 0..<2 {
            let before = brush().castTime
            for i in 0..<hz {
                stroke(i,dragging:true)
                visible("moving selection")
            }
            precondition(showingSelection && brush().castTime>before)
            frame(hz*2)
            visible("stationary selection")
            endSelection()
            frame(hz*2)
            visible("after mouse up")
            precondition(!showingSelection)
            click(at:pen,count:Int64(turn+1))
            scroll(at:pen,x:0,y:-3)
            frame(hz)
            visible("click and wheel")
            for i in 0..<hz { stroke(i,dragging:false) }
            visible("continued without recasting")
            mousePressed()
        }
        stroke(3,dragging:true)
        contact(false)
        if hz == 120 { contact(true) } // two pad edges between frames
        frame()
        precondition(brush().castSeed == nil && recording == red)
        contact(true)
        for i in 0..<hz*3 { stroke(i,dragging:true) }
        precondition(brush().castSeed == nil && recording == red)
        endSelection()
        reset()
    }
}
for hz in [30,60,120] {
    for red in [true,false] {
        // The figure-eight requirement only changes recording. Keep all
        // three rates for the new path and one rollback replay per entry.
        for eight in (red ? [false,true] : [true]) {
            for v in (hz == 60 ? [0,5] : [0]) {
                WandPointerTrail(jet:true,elemental:true,selection:true,stories:true)
                    .pressDuringCast(red:red,eight:eight,version:v,hz:hz)
            }
        }
    }
}

// The same input reaches the real brush before and after the HUD opens.
// A clear recording oval must not even trigger a background outburst.
extension WandPaintedLight {
    static func checkCasting(_ hz:Int,_ mode:WandTrailElement,loops:Bool,ivy:Bool,recording:Bool,alternate:Bool = false) {
        let brush=currentTrail(mode), green=mode == .nature
        brush.mix.configureRoamingTrail(version:0)
        if alternate {
            brush.mix.customLooks = true
            brush.mix.mouseLook = 4
            brush.mix.recordingLook = 3
            brush.mix.hudLook = 2
        }
        brush.mix.openSky=true;brush.mix.elementScroll=true;brush.mix.cinematicSpells=true
        brush.mix.natureTrail=ivy
        // The overlay resolves recording + HUD to green before calling the brush.
        let lives=true,stories=true,hud=green,mix=brush.mix
        ${file.match(/^        let burning = lives && recording .*$/m)[0].trim()}
        brush.status(recording:burning,touching:true,at:.zero,hud:green)
        let dt=CGFloat(1)/CGFloat(hz)
        var first: CGFloat?
        let shouldCast=green == loops
        for i in 0...hz*6 {
            let t=CGFloat(i)*dt,a=t*2.6*CGFloat.pi
            let u=loops ? (102+4*cos(3*a))*cos(a) : 56*cos(6*t)+11*sin(15*t)
            let v=loops ? 48*sin(a) : 39*sin(9.7*t)+8*cos(17*t)
            let p=CGPoint(x:230+u*0.8-v*0.6,y:360+u*0.6+v*0.8)
            brush.eightStep(p,dt,start:i==0)
            if !shouldCast {
                precondition(brush.journey==nil && brush.scatter.duration==0)
            } else if brush.journey != nil && first==nil {first=t}
        }
        if shouldCast {
            guard let first,first>1.1,let sky=brush.frame().sky else{fatalError("missing cast \\(mode) \\(hz) \\(first ?? -1) \\(brush.circuitLap?.count ?? 0) \\(brush.stroke.lit)")}
            precondition(sky.mode==mode && (sky.effect == nil)==green)
            guard let shape=brush.stroke.fit else{fatalError("missing fit")}
            if green {
                precondition(abs(shape.center.x-230)<12 && abs(shape.center.y-360)<12)
                precondition(abs(shape.major-102)<14 && abs(shape.minor-48)<10)
                precondition(abs(shape.axis.dy)>0.4 && abs(shape.axis.dy)<0.8)
            }
        }
        for _ in 0..<hz {replayTime+=Double(dt);brush.advance(dt)}
        precondition(!brush.scatterActive && brush.scatter.duration==0)
    }
}
for hz in [30,60,120] {
    for loops in [true,false] {
        for (mode,ivy,recording) in [(WandTrailElement.electricity,false,false),(.fire,false,true),
            (.nature,false,true),(.nature,true,false)] {
            WandPaintedLight.checkCasting(hz,mode,loops:loops,ivy:ivy,recording:recording)
            if hz == 60 {
                WandPaintedLight.checkCasting(hz,mode,loops:loops,ivy:ivy,recording:recording,alternate:true)
            }
        }
    }
}

// V19. Repeated circles can highlight a subject, then carry a world
// that was already lit by an irregular stroke, even when its size changes.
extension WandPaintedLight {
    func testRoaming(_ hz:Int, mode:WandTrailElement, scale:CGFloat) {
        mix.configureRoamingTrail(version:21); mix.cinematicSpells = true; mix.openSky = true
        let dt = 1/CGFloat(hz)
        for i in 0...hz*6 {
            let t=CGFloat(i)*dt, a=t*CGFloat.pi*4
            let r=110+6*cos(3*a)+2*sin(9*a)
            eightStep(CGPoint(x:16*t+r*cos(a),y:370+0.61*r*sin(a)),dt,start:i==0)
            precondition(journey == nil, "circling should leave the page clear")
        }
        for _ in 0..<hz {replayTime+=Double(dt); advance(dt)}
        for i in 0...hz*6 {
            let a = CGFloat(i)*dt*CGFloat.pi*2
            let x = 145*cos(a)+10*cos(9*a)
            let y = 350+120*sin(a)+9*sin(8*a)
            eightStep(CGPoint(x:x,y:y),dt,start:i==0)
            precondition(journey == nil, "a rough edge still goes around one subject")
        }
        for _ in 0..<hz {replayTime+=Double(dt);advance(dt)}
        let rate:CGFloat = scale > 1 ? 1.0 : 0.53
        for i in 0...hz*9 {
            let t=CGFloat(i)*dt*rate
            let p=CGPoint(x:115*cos(6*t)+24*sin(15*t),y:350+83*sin(9.7*t)+13*cos(17*t))
            eightStep(p,dt,start:i==0)
        }
        guard let id = journey?.seed else {fatalError("missing roaming cast at \\(hz) Hz, rate \\(rate)")}
        precondition(frame().sky?.effect != nil && journey?.mode == mode)
        for i in 1...hz*6 {
            let lap=CGFloat(i)*dt/0.8, a=2*CGFloat.pi*lap
            let r=90*(1+(scale-1)*min(1,max(0,(lap-3.1)/0.8)))
            eightStep(CGPoint(x:r*cos(a)+12*lap,y:350+r*sin(a)),dt)
            precondition(journey?.seed == id && journey?.running == true, "lost the cast while resizing")
        }
        status(recording:mode == .fire,touching:false,at:.zero,emitting:false,hud:mode == .nature)
        for _ in 0..<hz*3 {replayTime+=Double(dt); advance(dt)}
        precondition(journey == nil && frame().sky == nil)
    }
}
for hz in [60,120] {
    for mode in [WandTrailElement.electricity,.nature,.fire] {
        for factor:CGFloat in [2.35,0.43] {
            WandPaintedLight.currentTrail(mode).testRoaming(hz,mode:mode,scale:factor)
        }
    }
}

// Reading, tracing letters and slow loops use the same geometry as a cast.
// Change speed alone. A single knock at either end cannot supply the pace.
extension WandPaintedLight {
    static func deliberate(_ mode: WandTrailElement, hz: Int, fast: Bool, small: Bool, eight: Bool) {
        let b=realCast(mode), dt=1/CGFloat(hz), side:CGFloat=small ? 33:87
        b.mix.recordingEight=eight
        let rate:CGFloat=fast ? (small ? 2.6:1.28) : (small ? 0.51:0.19)
        let seconds:CGFloat = fast ? 4 : (small ? 8:18)
        func point(_ a: CGFloat) -> CGPoint {
            if mode == .nature { return CGPoint(x:side*cos(a),y:380+side*sin(a)) }
            if mode == .fire && eight { return CGPoint(x:side*cos(a),y:380+side*0.53*sin(2*a)) }
            let x:CGFloat=side*(cos(a)+0.22*sin(2.5*a))
            let y:CGFloat=side*(0.75*sin(1.63*a)+0.15*cos(2.81*a))
            return CGPoint(x:x,y:380+y)
        }
        var drawn = false
        for i in 0...Int(seconds/dt) {
            var p=point(CGFloat(i)*dt*rate*2*CGFloat.pi)
            if !fast && (i==3 || i==Int(seconds/dt)-4) { p.x+=94 }
            b.eightStep(p,dt,start:i==0)
            drawn = drawn || !b.beads.isEmpty
            if !fast { precondition(!b.stroke.lit && b.journey == nil && !b.stroke.infinity,"a slow trace cast") }
        }
        precondition(drawn && (b.journey != nil)==fast,"pace, mode \\(mode), rate \\(rate), small \\(small), hz \\(hz), eight \\(eight)")
        if !fast { return }
        let seed=b.journey?.seed
        for i in 1...hz {
            let a=(seconds*rate+CGFloat(i)*dt*0.11)*2*CGFloat.pi
            b.eightStep(point(a),dt)
            precondition(b.journey?.seed==seed,"slowing ended the spell")
        }
        let f=b.frame()
        precondition(f.sky?.mode==mode)
        if mode == .fire { precondition(f.sky?.effect?.form == false && f.sky?.effect?.name != "Hyperflame") }
        if mode == .electricity { precondition(f.sky?.effect?.form == true) }
        if mode == .nature { precondition(f.sky?.effect == nil) }
        if mode == .electricity {
            b.status(recording:true,touching:true,at:point(0))
            precondition(b.material == .fire && b.journey == nil && !b.stroke.lit)
        }
    }
}
for hz in [30,60,120] {
    for small in [true,false] {
        for fast in [true,false] {
            for mode:WandTrailElement in [.nature,.fire,.electricity] {
                WandPaintedLight.deliberate(mode,hz:hz,fast:fast,small:small,eight:true)
            }
            WandPaintedLight.deliberate(.fire,hz:hz,fast:fast,small:small,eight:false)
        }
    }
}


// The live forming geometry, credit and fade all use the same cast clock.
extension WandOrbitEffects {
    static func compareForms() {
        let display = CGRect(x:-1440,y:-40,width:1440,height:900)
        func ink(_ t: CGFloat) -> WandSpellCanvas {
            WandSpellCanvas(fit:CGAffineTransform(scaleX:125,y:98),minor:98,progress:1,time:t,
                direction:1,seed:42,thread:[],pointer:CGPoint(x:-60,y:20),display:display,ending:0,intensity:1,simple:false)
        }
        let all = WandSpellForms.names
        precondition(Set(all).count == 15)
        for author in ["ChatGPT","Claude","Gemini"] {
            precondition(WandSpellForms.creators.filter { $0 == author }.count == 5)
        }
        var orbit = WandOrbitEffects(), previous = ""
        for _ in 0..<32 {
            orbit.reset()
            let first = orbit.draw(ink(0),mode:.electricity,desktop:display,expanded:true,evolving:true,forms:true)
            precondition(previous != first.name && first.credit(developer:false) == nil)
            precondition(first.credit(developer:true)?.hasSuffix(" · " + first.name) == true)
            precondition(orbit.draw(ink(0),mode:.electricity,desktop:display,expanded:true,evolving:true,forms:true) == first)
            precondition(orbit.order.count == 15 && Set(orbit.order) == Set(all.indices))
            previous = first.name
        }
        let parent = CALayer(), label = WandSpellCredit()
        for i in 0..<15 {
            for part in [0.5,7.7,7.8,8.49] {
                orbit.flow = Double(i)*8.5+part
                let scene = ink(0)
                let badge = orbit.draw(scene,mode:.electricity,desktop:display,expanded:true,evolving:true,forms:true)
                let expected = orbit.order[(i+(part > 7.75 ? 1 : 0)) % 15]
                precondition(badge.name == all[expected] && badge.author == WandSpellForms.creators[expected])
                precondition(!scene.heat.isEmpty && scene.heat.boundingBoxOfPath.width.isFinite)
                let credit = badge.credit(developer:true)!
                label.show(credit,in:parent,screen:display,pointer:CGPoint(x:-112,y:12),scale:2)
                precondition(parent.sublayers?.count == 1 && parent.sublayers?.first === label.card)
                precondition(label.title.string as? String == credit.components(separatedBy:" · ").first)
                precondition(label.subtitle.string as? String == "Mouse spell · "+badge.name)
                precondition(label.card.frame.midX == display.width/2 && label.title.contentsScale == 2)
            }
        }
        var pieces=Set<String>()
        orbit.reset()
        for i in 0..<61 {
            orbit.flow=Double(i)
            let c=ink(0), badge=orbit.draw(c,mode:.fire,desktop:display,expanded:true,evolving:true,forms:true,flowing:true)
            precondition(!badge.form && !all.contains(badge.name) && badge.credit(developer:false)==nil)
            pieces.insert(badge.name)
            label.show(badge.credit(developer:true)!,in:parent,screen:display,pointer:CGPoint(x:-720,y:46),scale:2,mode:.fire)
            precondition(label.title.string as? String == badge.author && label.card.frame.maxY < 220)
            precondition(label.subtitle.string as? String == "Recording spell · "+badge.name)
        }
        precondition(pieces == Set(emberTitles+fireTitles) && pieces.count==6)
        var photo = WandCosmos.Exposure(lap:5,time:2,seed:0.2,turn:1,thread:.zero,size:360)
        precondition(photo.illustratedSpell.author == "GPT-6.3 Astra")
        photo=WandCosmos.Exposure(lap:14,time:4,seed:0.2,turn:1,thread:.zero,size:360)
        precondition(photo.illustratedSpell.author == "Claude Opus 5.6")
        photo.page=1; photo.world.w=1
        precondition(photo.illustratedSpell.author == "GPT-6.3 Astra")
        label.show(photo.illustratedSpell.credit(developer:true)!,in:parent,screen:display,pointer:CGPoint(x:-720,y:799),scale:1,mode:.nature)
        precondition(label.card.frame.minY > 400 && label.subtitle.string as? String == "HUD spell · Changing worlds")
        label.remove()
        precondition(parent.sublayers?.isEmpty != false)
        for red in [true,false] {
            orbit.reset()
            let original = orbit.draw(ink(0),mode:red ? .fire : .electricity,desktop:display,
                                      expanded:true,evolving:true,forms:red)
            precondition(original.credit(developer:true) != nil && original.credit(developer:false) == nil && original.name == (red ? "Hyperflame" : "Tesseract"))
        }
    }
}
WandOrbitEffects.compareForms()

// A sustained cast visits the entire catalogue before beginning a new order.
// Check the actual badge at full weight and both sides of every pass boundary.
do {
    let credits = [
        "Helix jet":"GPT Astra", "Star garden":"GPT Astra",
        "Ion crown":"GPT Astra", "Glass tide":"GPT Astra",
        "Braided Warp Loom":"Gemini Neon", "Tidal Prism Wake":"Gemini Neon",
        "Echo Bells":"Claude Opus", "Snapline Sling":"Claude Fable"
    ]
    // Seed zero through three full passes, including the legacy direction flip.
    let original = ["Helix jet","Braided Warp Loom","Star garden","Tidal Prism Wake","Ion crown","Glass tide"]
    let order = [1,0,5,4,3,2,3,2,1,0,5,4,5,0,1,2,3,4]
    var mix = WandTrailMix()
    for version in [0,19,20,18,0] {
        mix.configureRoamingTrail(version:version)
        precondition(mix.roaming == (version != 18))
        precondition(mix.dragCue == (version == 0 || version == 20))
        precondition(mix.expandedOrbit == (version == 0))
        precondition(mix.modeCasting == (version == 0))
        guard version == 19 || version == 20 else { continue }
        var orbit = WandOrbitEffects()
        for (page, slot) in order.enumerated() {
            let t = CGFloat(page*8 + 3)
            let ink = WandSpellCanvas(fit:.identity,minor:96,progress:t,time:t,direction:1,
                seed:0,thread:[],pointer:CGPoint(x:70,y:40),
                display:CGRect(x:-500,y:-400,width:1000,height:800),ending:0,intensity:0.8,simple:false)
            let badge = orbit.draw(ink,mode:.fire,desktop:ink.display,expanded:mix.expandedOrbit)
            precondition(badge.name == original[slot] && badge.author == credits[badge.name])
        }
    }
    for seed in [0,329,65535] {
        var orbit = WandOrbitEffects()
        var previous = [String]()
        for pass in 0..<4 {
            var names = [String]()
            for slot in 0..<credits.count {
                let t = CGFloat((pass*credits.count + slot)*8 + 3)
                let ink = WandSpellCanvas(fit:.identity,minor:96,progress:t,time:t,direction:1,
                    seed:seed,thread:[],pointer:CGPoint(x:70,y:40),
                    display:CGRect(x:-500,y:-400,width:1000,height:800),ending:0,intensity:0.8,simple:false)
                let badge = orbit.draw(ink,mode:.fire,desktop:ink.display,expanded:mix.expandedOrbit)
                precondition(credits[badge.name] == badge.author)
                names.append(badge.name)
            }
            precondition(Set(names) == Set(credits.keys))
            precondition(names != previous && names.first != previous.last)
            previous = names
        }
    }
}

// V17 and V18 share their rough-loop decision with capture, independent of the mic.
// Replaying the UI clock here never calls the screenshot service.
extension WandPaintedLight {
    static func currentTrail(_ mode: WandTrailElement) -> WandPaintedLight {
        let brush = eightTrail()
        brush.mix.loopCasting = true; brush.mix.wildCasting = true
        brush.mix.natureTrail = true; brush.mix.trailTransitions = true
        brush.mix.keepChapter = true; brush.mix.freshTrail = true
        brush.status(recording:mode == .fire,touching:true,at:.zero,hud:mode == .nature)
        return brush
    }
    func testThirdLap(_ hz: Int, mode: WandTrailElement, hand: CGFloat) {
        let dt = CGFloat(1)/CGFloat(hz)
        var first:CGFloat?, id:Int?
        for i in 0...hz*5 {
            let t=CGFloat(i)*dt, a=hand*CGFloat.pi*4*t
            let r = 124 + 6*cos(a*3) + 2*sin(a*9)
            let p=CGPoint(x:16*t + r*cos(a),y:370 + 0.61*r*sin(a))
            eightStep(p,dt,start:i==0)
            if i < hz*5/4 { precondition(journey == nil) }
            if let world=journey {
                if first == nil { first=t; id=world.seed }
                precondition(world.mode == mode && world.seed == id)
            }
        }
        precondition((first ?? 9) < 1.84 && (journey?.progress ?? 0)>5, "no third-loop cast")
        precondition(frame().sky != nil)
        for _ in 0..<hz/2 {replayTime+=Double(dt);advance(dt)}
        precondition(circuitLap == nil && journey?.running != true)
        for i in 0...hz/2 {
            let a=CGFloat(i)*dt*4*CGFloat.pi
            eightStep(CGPoint(x:640+120*cos(a),y:360+70*sin(a)),dt)
            precondition(journey?.running != true)
        }
        status(recording:mode == .fire,touching:false,at:.zero,emitting:false,hud:mode == .nature)
        precondition(circuitLap == nil)
        for _ in 0..<hz*3 { replayTime+=Double(dt); advance(dt) }
        precondition(journey == nil && motes.isEmpty)
    }
    func testFalseCircuits(_ hz:Int) {
        let dt=CGFloat(1)/CGFloat(hz)
        for style in 0..<3 {
            for i in 0..<hz*6 {
                let t=CGFloat(i)*dt, a=t*10.1
                var p = CGPoint(x:4*cos(a*5),y:3*sin(a*3))
                if style==1 {p=Self.eight(a,165,80,tilt:0.40,lopsided:0.14,shake:1.2)}
                if style==2 {p=CGPoint(x:220*cos(a*1.27),y:163*sin(a*2.37))}
                eightStep(p,dt,start:i==0)
                precondition(journey == nil, "crossing or jitter earned a world")
            }
        }
    }
    func testShortReturn(_ hz:Int) {
        let dt=CGFloat(1)/CGFloat(hz), steps=hz/8
        var far:CGFloat=0, x:CGFloat=0, lit=0
        for leg in 0..<16 {
            let goal:CGFloat = leg == 7 ? 160 : leg.isMultiple(of:2) ? 240 : 0
            let start=x
            for i in 1...steps {
                x=start+(goal-start)*CGFloat(i)/CGFloat(steps)
                eightStep(CGPoint(x:x,y:1.8*sin(x/44)),dt,start:leg==0 && i==1,strength:1)
                if let spark=motes.first(where:{ $0.root != nil }), let base=spark.root {
                    far=max(far,abs(spark.p.x-base.x))
                }
                if streaking {lit+=1}
                precondition(journey == nil)
                if leg>=6 {precondition(streaking, "short return at "+String(hz)+" Hz, leg "+String(leg)+", sample "+String(i))}
            }
        }
        precondition(lit>0 && far>55)
        for _ in 0..<hz { replayTime+=Double(dt);advance(dt) }
        precondition(!streaking && motes.isEmpty)
        for i in 0...hz {
            let a=CGFloat(i)*dt*8*CGFloat.pi
            eightStep(CGPoint(x:145*cos(a),y:0),dt,start:i==0)
        }
        precondition(streaking && journey == nil)
    }
    func testCoast(_ speed:CGFloat, _ lift:Bool) {
        let dt:CGFloat=1/120
        for i in 0...40 { eightStep(CGPoint(x:CGFloat(i)*speed,y:314),dt,start:i==0,strength:1) }
        let target=pen
        if lift { status(recording:false,touching:false,at:target!,emitting:false) }
        for _ in 0..<13 { replayTime+=Double(dt); advance(dt) }
        precondition(pen == target)
        let past=motes.filter { $0.kind == .filament && $0.p.x > target!.x+12 && $0.v.dx>0 }
        precondition(speed > 10 ? past.count == 3 : past.isEmpty)
        for _ in 0..<240 { replayTime+=Double(dt); advance(dt) }
        precondition(motes.isEmpty && momentum == nil)
    }
    func testKindling() {
        for i in 0...40 {eightStep(CGPoint(x:i*9,y:300),1/120,start:i==0)}
        let vine=frame()
        precondition(vine.woody && !vine.ivyPoints.isEmpty)
        kindleIvy=true
        let pair=frame()
        precondition(pair.woody && pair.ivyPoints == vine.ivyPoints && !pair.tube(5).body.isEmpty)
        precondition(material == .nature && !recording)
        kindleIvy=false
        precondition(frame().tube(5).body.isEmpty)

        // A break finishes the sap on both sides. A dried slice can be
        // surrounded by longer-lived slices, so it must not become a bridge.
        func slice(_ x: Int, _ start: Bool = false, mood: Mood = .vine, age: CGFloat = 0) -> Bead {
            Bead(p:CGPoint(x:x,y:100),normal:CGVector(dx:0,dy:1),side:.zero,girth:.zero,
                 mood:mood,start:start,travel:0,life:1,spare:false,lift:.zero,zest:1,age:age)
        }
        gale=0
        let left=[slice(10,true),slice(25)], right=[slice(75),slice(90)]
        for gap in [[slice(50,age:1)], [slice(50,mood:.cool)], [slice(50)], []] {
            hearth=CGPoint(x:50,y:gap.first?.mood == .vine && gap.first?.age == 0 ? 100 : 200)
            beads=left+gap+(gap.isEmpty ? [slice(75,true),slice(90)] : right)
            let output=Frame()
            drawKindling(output)
            let path=output.tube(5).body
            for x in [17,82] { precondition(path.contains(CGPoint(x:CGFloat(x),y:103.2))) }
            precondition(!path.contains(CGPoint(x:50,y:103.2)))
        }
    }
}
for hz in [64,120,240] {
    for mode in [WandTrailElement.electricity,.nature,.fire] {
        WandPaintedLight.currentTrail(mode).testThirdLap(hz, mode:mode, hand:hz==120 ? -1 : 1)
    }
    WandPaintedLight.currentTrail(.electricity).testFalseCircuits(hz)
    WandPaintedLight.currentTrail(.electricity).testShortReturn(hz)
}
for lift in [false,true] {
    for speed:CGFloat in [4,22] { WandPaintedLight.currentTrail(.electricity).testCoast(speed,lift) }
}
WandPaintedLight.currentTrail(.nature).testKindling()

// V15. Contact lights the tiny fire. Only an actual pointer owner can supply
// its root. A wandering Mac mouse does not start a second Wand jet.
extension WandPointerTrail {
    func exerciseTouchFlame(desktop: Bool) {
        var levels = WandTrailMix()
        levels.freshTrail = true; levels.touchFlame = true; levels.windFlame = true
        var mouse = CGPoint(x: 380, y: 280)
        let pen = CGPoint(x: 260, y: 220)
        mouseLocation = { [unowned self] in CGPoint(x: mouse.x, y: self.displayTop - mouse.y) }
        func pad(_ down: Bool, mic: Bool = true, menu: Bool = false, valid: Double = 12.5) {
            configure(allowed: true, recording: mic, touching: down, mix: levels,
                      liftedUntil: down || valid == 0 ? 0 : replayTime + valid,
                      hud: menu, desktop: desktop)
        }
        func frame(_ count: Int = 1) {
            for _ in 0..<count {
                replayTime += 1.0 / 120
                if !awake && posted { wake() } else if awake { tick() }
            }
        }
        pad(false); frame(8)
        if desktop {
            precondition(followsMac && burning && head == mouse)
            for i in 1...12 {
                mouse.x += 4; externalPointer(at:replayTime)
                pad(i.isMultiple(of: 2)); frame()
                precondition(followsMac && burning && head == mouse && !onPad)
            }
        } else {
            precondition(!burning && !awake && !posted, "recording alone never invents a location")
        }
        pad(true); move(to: pen, dragging: false); frame(12)
        precondition(onPad && burning && head == pen && !streams.empty)
        frame(130)
        precondition(awake && onPad && burning && head == pen && !streams.empty, "settled thumb")
        var paints = 0
        for _ in 0..<120 {
            let old = clock; frame()
            if clock != old { paints += 1 }
        }
        precondition((28...32).contains(paints), "resting held flame shares idle cadence")
        click(at:pen, count:2); frame(4)
        precondition(burning && onPad && head == pen)
        for i in 1...24 {
            let p = CGPoint(x: pen.x + CGFloat(i)*4, y: pen.y)
            move(to:p, dragging:false); frame()
            precondition(burning && onPad && head == p && !followsMac)
        }
        mouse = CGPoint(x: pen.x + 96, y: pen.y)
        pad(false); frame(5)
        precondition(burning && !onPad && head == mouse)
        if desktop {
            mouse.x += 20; externalPointer(at:replayTime); frame(8)
            precondition(followsMac && burning && head == mouse)
        } else {
            pad(false,valid:0); frame(240)
            precondition(!awake && !burning && timer == nil, "unknown contact never relights")
            externalPointer(at:replayTime); pad(true); frame(16)
            precondition(!awake && !burning, "contact cannot reclaim a foreign cursor")
        }
        pad(true, menu:true); move(to:pen, dragging:false); frame(8)
        precondition(!burning, "nature owns HUD")
        pad(true, mic:false); frame(240)
        precondition(!awake && !burning && timer == nil)
        reset()
    }
}
for mac in [false,true] {
    WandPointerTrail(jet:true, elemental:true, selection:true, stories:true).exerciseTouchFlame(desktop:mac)
}
extension WandPointerTrail {
    func exerciseBriefTouch() {
        var levels=WandTrailMix()
        levels.touchFlame=true; levels.windFlame=true; levels.freshTrail=true
        let pen=CGPoint(x:220,y:160)
        func update(_ held: Bool, lift: Bool = true, lit: Bool = true) {
            configure(allowed:true,recording:lit,touching:held,mix:levels,liftedUntil:(!held && lift) ? replayTime+12.5:0)
        }
        func step(_ n:Int) {
            for _ in 0..<n {
                replayTime += 1.0/120
                if !awake && posted {wake()} else if awake {tick()}
            }
        }
        update(false,lift:false); step(2)
        update(true); move(to:pen, dragging:false); step(3)
        update(false); precondition(cue == nil && plume(at: replayTime) == nil, "25 ms brush must not earn idle fire")
        step(125); precondition(!awake && !burning)
        update(true); precondition(cue == .touch); step(24)
        update(false); precondition(cue == .lift)
        step(2); update(true); precondition(cue == nil, "short heartbeat gaps are not fresh touches")
        click(at:pen, count:1); update(false)
        precondition(cue == .click && plume(at: replayTime) == pen)
        step(12); precondition(burning)
        update(false,lift:false); step(240)
        precondition(!awake && !burning && timer == nil)
        update(true); step(20); update(false,lit:false); step(240)
        precondition(!awake && !burning && timer == nil && cue == nil)
        reset()
    }
}
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).exerciseBriefTouch()

// Thumb contact is a small, short visual at the live cursor, never a move
// or a click. No position is read on the input lane. V17 keeps its old spark.
extension WandPointerTrail {
    func contactTest() {
        var levels = WandTrailMix()
        levels.touchFlame=true; levels.touchGlint=true; levels.loopCasting=true; levels.natureTrail=true
        var at = CGPoint(x:150,y:150), reads=0
        mouseLocation = { [unowned self] in
            reads += 1; return CGPoint(x:at.x,y:self.displayTop-at.y)
        }
        func line(_ held:Bool, fire:Bool=false, menu:Bool=false, allowed:Bool=true){
            configure(allowed:allowed,recording:fire,touching:held,mix:levels,hud:menu)
        }
        func frame(_ n:Int=1) {
            for _ in 0..<n {
                replayTime+=1.0/120
                if !awake && posted {wake()} else if awake {tick()}
            }
        }
        func rest(){line(false);frame(80);precondition(timer == nil && !awake && contact == nil)}
        line(true);frame();precondition(!posted && !awake && reads==0)
        rest()
        line(true);padDown(at:replayTime);precondition(reads==0)
        frame(10);precondition(contact?.p==at && reads==1 && head==at && !blank)
        precondition(wandPoint == nil && lastInput == nil && selecting == nil)
        frame(80);precondition(reads==1 && contact==nil && !awake && timer==nil)
        line(false);frame(2);line(true);padDown(at:replayTime)
        precondition(contact == nil, "brief gap")
        rest()
        move(to:at,dragging:false);at.x += 90;frame(50)
        line(true,menu:true);padDown(at:replayTime);frame()
        precondition(contact?.p==at && head==at && reads==2)
        click(at:at);precondition(contact == nil)
        rest()
        line(true);padDown(at:replayTime);click(at:at)
        precondition(contact == nil && cue == nil)
        rest()
        line(true);padDown(at:replayTime);externalPointer(at:replayTime);frame()
        precondition(contact == nil && lastInput == nil)
        rest()
        line(true,fire:true);padDown(at:replayTime);frame()
        precondition(contact?.p == at && !blank && !burning)
        rest()
        line(true,fire:true);padDown(at:replayTime);move(to:at,dragging:false);frame()
        precondition(contact == nil && burning && head==at)
        rest()
        line(true,fire:true,menu:true);padDown(at:replayTime);frame()
        precondition(contact?.p==at && !burning && recordingIvy)
        rest()
        levels.touchGlint=false;line(true);padDown(at:replayTime);frame()
        precondition(contact==nil && !awake)
        rest()
        levels.touchGlint=true;line(true,allowed:false);padDown(at:replayTime)
        precondition(contact==nil)
        line(true);padDown(at:replayTime-1);precondition(contact==nil)
        reduced=true;padDown(at:replayTime);frame()
        precondition(contact==nil && !awake)
        reduced=false;reset()

        for mode in [WandTrailElement.electricity,.nature,.fire] {
            for age:CGFloat in [0.08,0.3,0.6,1] {
                var f = WandLightStreams.Frame()
                WandPaintedLight.contact(at,age,mode,levels,ember:mode == .nature,in:&f)
                if age==1 {precondition(f.extent.isNull);continue}
                precondition(!f.extent.isNull && f.extent.maxX < at.x && f.extent.width < 25)
                precondition(f.sky == nil && f.charge == nil && f.selection == nil)
                precondition(f.bands[0].isEmpty == (mode != .electricity))
                precondition(f.bands[3].isEmpty == (mode != .nature))
                precondition(f.fire[0].isEmpty == (mode == .electricity))
            }
        }
    }
}
WandPointerTrail(jet:true,elemental:true,selection:true,stories:true).contactTest()

// V23 live choices. Real input retains its own mode, including a recording
// under the HUD. Shape feedback must survive every change of artwork. — GPT-6.3 Astra
extension WandPaintedLight {
    static func liveChoice(_ mode: WandTrailElement, _ index: Int, voice: Bool = false) {
        let brush = currentTrail(mode), dt = 1 / CGFloat(60)
        brush.mix.configureRoamingTrail(version:0)
        brush.mix.customLooks = true
        brush.mix.mouseLook = mode == .electricity ? index : 0
        brush.mix.recordingLook = mode == .fire ? index : 0
        brush.mix.hudLook = mode == .nature ? index : 0
        brush.kindleIvy = mode == .nature && voice
        let name = WandTrailMix.lookID(index)!
        let native = WandTrailElement(rawValue:name)
        var shown = 0
        for j in 0...36 {
            let p = CGPoint(x:140+CGFloat(j)*11,y:240+48*sin(CGFloat(j)*0.24))
            brush.eightStep(p,dt,start:j==0)
            let f = brush.frame()
            if !f.extent.isNull { shown += 1 }
            precondition(brush.material == mode && brush.recording == (mode == .fire))
            if j > 3, let native {
                let mood: Mood = native == .nature ? .vine : native == .fire ? .fire : .cool
                precondition(brush.mood == mood && (f.ivyPoints.count > 1) == (native == .nature))
            } else if j > 3 {
                precondition(brush.labID == name && brush.labTip != nil && f.serial == 0, name)
            }
        }
        precondition(shown > 28 && brush.journey == nil)
        let whereNow = CGPoint(x:520,y:240)
        brush.click(whereNow,kind:mode,count:2)
        let ink = brush.strikes.last!
        precondition(ink.click && ink.count == 2 && ink.band == (mode == .nature ? 3 : mode == .fire ? 4 : 1))
        brush.move(whereNow,strength:0.8,broke:false,dragging:true)
        precondition(brush.labTip == nil && brush.trail == mode)
        brush.move(CGPoint(x:-1100,y:-200),strength:0,broke:true,dragging:false)
        _ = brush.frame()
        precondition(brush.labTip == nil)
        brush.status(recording:false,touching:false,at:.zero,emitting:false)
        for _ in 0..<150 {
            replayTime += Double(dt); brush.advance(dt); _ = brush.frame()
        }
        precondition(brush.empty && brush.frame().extent.isNull)
    }
    static func waveTiming() {
        let newer = currentTrail(.electricity), prior = currentTrail(.electricity)
        for brush in [newer,prior] {
            brush.mix.configureRoamingTrail(version:22)
            brush.mix.mouseLook = 3
            precondition(brush.trail == .electricity && brush.electricBuild == 1)
            brush.mix.mouseLook = 0
            brush.texture = 0
        }
        newer.mix.customLooks = true
        precondition(newer.electricBuild < 0.4)
        for i in 0...105 {
            replayTime += 1.0/60
            for brush in [newer,prior] {
                brush.advance(1.0/60)
                brush.move(CGPoint(x:14*i,y:50),strength:1,broke:i==0,dragging:false)
            }
            if i == 4 || i == 105 {
                let a = newer.beads.last!, b = prior.beads.last!
                precondition(a.girth[0] > 0 && a.girth[0] == b.girth[0])
                if i == 4 { precondition(a.girth[4] < b.girth[4] && a.zest < b.zest) }
                else { precondition(a.girth[4] == b.girth[4] && a.zest == b.zest) }
            }
        }
        for mode: WandTrailElement in [.fire,.nature] {
            let brush = currentTrail(mode)
            brush.mix.customLooks = true
            precondition(brush.electricBuild == 1 && brush.trail == mode)
        }
    }
    static func switchLiveLooks() {
        let brush = currentTrail(.electricity)
        brush.mix.configureRoamingTrail(version:0)
        brush.mix.customLooks = true
        brush.mix.mouseLook = 4
        brush.mix.recordingLook = 5
        brush.mix.hudLook = 3
        let dt = CGFloat(1)/60
        for i in 0..<30 {
            brush.eightStep(CGPoint(x:i*10,y:150),dt,start:i==0)
            _ = brush.frame()
        }
        let active = brush.stroke.active
        precondition(active > 0 && brush.labTip != nil)
        brush.mix.mouseLook = 6
        precondition(brush.stroke.active == active && brush.labTip == nil)
        precondition(brush.frame().serial != 0) // No playback before a new stroke.
        for i in 30..<46 {
            brush.eightStep(CGPoint(x:i*10,y:150),dt)
            _ = brush.frame()
        }
        precondition(brush.labTip != nil)
        for _ in 0..<75 {
            replayTime += Double(dt); brush.advance(dt); _ = brush.frame()
        }
        precondition(brush.empty && brush.frame().extent.isNull)
        brush.status(recording:true,touching:false,at:.zero,desktop:true)
        precondition(brush.labID == WandTrailMix.lookID(5) && brush.emitting)
        brush.status(recording:false,touching:true,at:.zero,hud:true)
        precondition(brush.trail == .nature && brush.labID == nil)
        brush.mix.movement = 0
        brush.status(recording:false,touching:true,at:.zero)
        brush.move(.zero,strength:0,broke:true,dragging:false)
        brush.move(CGPoint(x:46,y:20),strength:0,broke:false,dragging:false)
        precondition(brush.labTip == nil && brush.frame().serial != 0)
    }
}
WandPaintedLight.waveTiming()
WandPaintedLight.switchLiveLooks()
for index in 1...WandTrailMix.choices.count {
    for mode: WandTrailElement in [.electricity,.fire,.nature] { WandPaintedLight.liveChoice(mode,index) }
    WandPaintedLight.liveChoice(.nature,index,voice:true)
}

// Debug previews have no access to the overlay, recogniser or mic state.
let trial = WandTrailSample()
let keys = WandTrailSample.choices.compactMap{$0["id"]}
precondition(Set(keys).count == keys.count)
for key in keys {
    precondition(WandTrailSample.another(than:key) != key)
    var visible = 0
    for j in 0..<96 {
        let age = Double(j)/60
        var snapshot = WandLightStreams.Frame()
        _ = trial.draw(key,point:CGPoint(x:260+140*sin(age*6),y:130+78*cos(age*7)),at:age+1,in:&snapshot)
        precondition(snapshot.sky == nil && snapshot.charge == nil && snapshot.wildTime == nil)
        if !snapshot.extent.isNull { visible += 1 }
    }
    precondition(visible > 40, key)
    trial.clear()
    var off = WandLightStreams.Frame()
    precondition(!trial.draw(key,point:nil,at:10,in:&off) && off.extent.isNull)
}
let measurements = WandTrailTiming()
measurements.record(queue:0.03,prepare:0.004,gap:0.041,cadence:0.01,idle:false,panels:2,
                    skipped:3,scrolling:false,edge:false,hud:true,recording:true,desktop:false,
                    spell:true,ending:false,gpu:0.71,submit:0.003)
let summary = measurements.recent(at:replayTime).last!
precondition(summary.frames == 1 && summary.gapsOver25ms == 1 && summary.multiDisplay == 1)
if ProcessInfo.processInfo.environment["AGENTIC_WAND_TIMING"] == "1" {
    precondition(summary.detail?.hud == 1 && summary.detail?.recording == 1)
    precondition(summary.detail?.maxGPUms == 0.71 && summary.detail?.maxSubmitMs == 3)
} else { precondition(summary.detail == nil) }
precondition(measurements.recent(at:replayTime+65).isEmpty)
// Play every style without a live cursor or a visible window. An old style
// must leave no strokes in a new one, even mid-sweep.
func replayTrailLab() {
    let ids = WandTrailLab.catalog.compactMap { $0["id"] }
    let names = WandTrailLab.catalog.compactMap { $0["name"] }
    precondition(ids.count >= 8 && ids.count == names.count && ids.count == WandTrailLab.catalog.count)
    precondition(!ids.contains("") && !names.contains("") && Set(ids).count == ids.count && Set(names).count == names.count)
    var lab = WandTrailLab()
    for hz in [30, 60, 120, 240] {
        var at = 0.0
        for id in ids {
            var lit = 0
            for i in 0...hz {
                let t = Double(i) / Double(hz)
                let p = CGPoint(x: 260 + 126 * cos(t * 8), y: 180 + 94 * sin(t * 11))
                var frame = WandLightStreams.Frame()
                let painting = lab.draw(id: id, point: p, at: at, in: &frame)
                let bounds = frame.extent
                precondition(frame.glows.count <= 3)
                if i == 0 { precondition(!painting && bounds.isNull) }
                if !bounds.isNull {
                    precondition(painting && !bounds.isInfinite && bounds.width < 450 && bounds.height < 390)
                    lit += 1
                }
                at += 1 / Double(hz)
            }
            precondition(lit > hz * 3 / 4)
        }
        var f = WandLightStreams.Frame()
        precondition(!lab.draw(id: ids.last!, point: CGPoint(x: 1_200, y: -180), at: at, in: &f))
        precondition(!lab.draw(id: "missing", point: .zero, at: at, in: &f))
        precondition(!lab.draw(id: ids[0], point: .zero, at: .nan, in: &f))
        for tick in 0..<hz * 2 {
            let t = Double(tick) / Double(hz)
            let p = t < 1 ? CGPoint(x: 5 + 360 * t, y: 50) : nil
            var next = WandLightStreams.Frame()
            let lit = lab.draw(id: ids[0], point: p, at: t, in: &next)
            if t > 1.8 { precondition(!lit && next.extent.isNull) }
        }
        lab.reset()
    }
}
replayTrailLab()

`);
   const result=spawnSync('swift',[program],{encoding:'utf8',timeout:90000});
   assert.equal(result.status,0,result.error?.message||result.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
