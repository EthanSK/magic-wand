// Receiver-side pointer, press, native drag and sustained scroll decisions.
import Foundation
import CoreFoundation
import CoreGraphics

/// Discard outward excess at the actual display edge so reversal responds at once.
/// A union bounding box is insufficient: it includes gaps between staggered screens.
enum WandPointerBounds {
    static func clamp(_ point:CGPoint,to displays:[CGRect])->CGPoint {
        guard point.x.isFinite,point.y.isFinite else{return displays.first?.origin ?? .zero}
        let valid=displays.filter{!$0.isEmpty && !$0.isNull && !$0.isInfinite}
        guard !valid.isEmpty else{return point}
        var closest=point,best=CGFloat.infinity
        for rect in valid {
            let candidate=CGPoint(x:max(rect.minX,min(rect.maxX-1,point.x)),y:max(rect.minY,min(rect.maxY-1,point.y)))
            let dx=candidate.x-point.x,dy=candidate.y-point.y,distance=dx*dx+dy*dy
            if distance<best {closest=candidate;best=distance}
        }
        return closest
    }
}

/// Recognise a rough, intentional loop from LOW pointer deltas and turn it into
/// native wheel lines (no trackpad emulation).
///
/// Shape is judged only from how the direction of motion turns. The device's
/// pointer gain changes with speed, but it scales both axes of a sample equally,
/// so headings survive it while closure, circularity and bounding-box fits do not.
/// No closure, fixed centre or circle fit is required: ovals, spirals, radius
/// drift and uneven speed are fine. Corners, reversals, S-curves and noise are not
/// consistent same-direction turning, so ordinary aiming does not qualify.
/// Candidate motion is never consumed; only an established circle consumes it.
final class WandCircularScroll {
    struct Result:Equatable { let consumesPointer:Bool; let lines:Int32 }
    /// Starting values for LOW counts at the device's ~35 Hz pointer rate, not
    /// measured optima. Lengths are pointer counts after undoing `verticalRatio`.
    struct Tuning {
        /// The device's vertical pointer ratio, undone so loops are judged in angle space.
        var verticalRatio=1.4
        /// Travel per heading sample. Smooths one-count integer quantisation.
        var segment=2.0
        /// Consistent same-direction turning that recognises a loop (5 rad ≈ 0.8 turn).
        var recogniseTurn=5.0
        /// Net turning / total turning. Rejects S-curves, zig-zags and noise.
        var consistency=0.6
        /// A bigger direction change between samples is a corner or reversal, not a loop.
        var maxTurn=1.5
        /// The smallest loop: travel inside the window and extent on both axes.
        var minPath=45.0, minExtent=10.0
        /// Loops may be ovals up to 4:1.
        var minAspect=0.25
        /// Turning older than `window` seconds is forgotten; a loop takes at least `minDuration`.
        var window=2.0, minDuration=0.2
        /// Forget a paused heading; an established scroll stays latched until release.
        var idleEnd=0.35
        /// Wheel lines per full loop, the recognition kick and the per-update cap.
        var linesPerTurn=8.0, kick:Int32=2, maxLinesPerUpdate=6
        init(){}
    }
    private struct Segment { let turn:Double; let length:Double; let t:Double; let x:Double; let y:Double }
    let tuning:Tuning
    private var segments:[Segment]=[]
    private var signedTurn=0.0,absoluteTurn=0.0,path=0.0
    private var accX=0.0,accY=0.0,posX=0.0,posY=0.0,lastTime=0.0
    private var heading:Double?
    private var remainder=0.0,loopLength=0.0,windowPath=0.0,windowTurn=0.0,windowSigned=0.0
    private(set) var active=false
    /// Accepted heading change for this sample; zero for jitter or a cusp.
    private(set) var latestTurn=0.0

    init(tuning:Tuning=Tuning()){self.tuning=tuning}

    func reset(){
        segments.removeAll(keepingCapacity:true);signedTurn=0;absoluteTurn=0;path=0
        accX=0;accY=0;posX=0;posY=0;lastTime=0;heading=nil
        remainder=0;loopLength=0;windowPath=0;windowTurn=0;windowSigned=0;active=false;latestTurn=0
    }
    /// Forget candidate motion or a stale heading, never the held scroll latch.
    /// Resuming after a pause must not invent a turn between unrelated headings.
    @discardableResult
    func expire(now:Double)->Bool {
        guard lastTime>0,now-lastTime>tuning.idleEnd else{return false}
        if active {heading=nil;accX=0;accY=0;remainder=0;lastTime=0}
        else {reset()}
        return false
    }
    func update(dx:Double,dy:Double,now:Double,eligible:Bool)->Result {
        latestTurn=0
        let none=Result(consumesPointer:false,lines:0)
        guard eligible,dx.isFinite,dy.isFinite,now.isFinite else{reset();return none}
        expire(now:now)
        guard dx != 0 || dy != 0 else{return .init(consumesPointer:active,lines:0)}
        let vy=dy/tuning.verticalRatio
        lastTime=now;accX+=dx;accY+=vy;posX+=dx;posY+=vy
        let length=hypot(accX,accY)
        guard length>=tuning.segment else{return .init(consumesPointer:active,lines:0)}
        let direction=atan2(accY,accX);accX=0;accY=0
        let turn=heading.map{Self.wrap(direction-$0)} ?? 0
        heading=direction
        latestTurn=abs(turn)<=tuning.maxTurn ? turn:0
        return active ? scroll(turn:turn,length:length) : candidate(turn:turn,length:length,now:now)
    }
    private func candidate(turn:Double,length:Double,now:Double)->Result {
        let none=Result(consumesPointer:false,lines:0)
        let corner=abs(turn)>tuning.maxTurn
        if corner {segments.removeAll(keepingCapacity:true);signedTurn=0;absoluteTurn=0;path=0}
        let kept=corner ? 0 : turn
        segments.append(.init(turn:kept,length:length,t:now,x:posX,y:posY))
        signedTurn+=kept;absoluteTurn+=abs(kept);path+=length
        while let first=segments.first,now-first.t>tuning.window {
            segments.removeFirst();signedTurn-=first.turn;absoluteTurn-=abs(first.turn);path-=first.length
        }
        if segments.isEmpty {signedTurn=0;absoluteTurn=0;path=0}
        guard segments.count>=6,abs(signedTurn)>=tuning.recogniseTurn,absoluteTurn>0,
              abs(signedTurn)/absoluteTurn>=tuning.consistency,path>=tuning.minPath,
              now-segments[0].t>=tuning.minDuration else{return none}
        var minX=Double.infinity,maxX = -Double.infinity,minY=Double.infinity,maxY = -Double.infinity
        for segment in segments {
            minX=min(minX,segment.x);maxX=max(maxX,segment.x);minY=min(minY,segment.y);maxY=max(maxY,segment.y)
        }
        let w=maxX-minX,h=maxY-minY
        guard w>=tuning.minExtent,h>=tuning.minExtent,min(w,h)/max(w,h)>=tuning.minAspect else{return none}
        let clockwise=signedTurn>0
        loopLength=max(24,min(6000,path*2*Double.pi/abs(signedTurn)))
        segments.removeAll(keepingCapacity:true);signedTurn=0;absoluteTurn=0;path=0
        remainder=0;windowPath=0;windowTurn=0;windowSigned=0;active=true
        // Screen y points down, so positive turning is clockwise: clockwise scrolls down.
        return .init(consumesPointer:true,lines:clockwise ? -tuning.kick : tuning.kick)
    }
    private func scroll(turn:Double,length:Double)->Result {
        // A cusp (circling direction reversed) contributes no burst; the turning
        // that follows simply winds the scroll the other way.
        let kept=abs(turn)>tuning.maxTurn ? 0 : turn
        windowPath+=length;windowTurn+=abs(kept);windowSigned+=kept
        if windowPath>=max(tuning.segment*3,loopLength*0.3) {
            if abs(windowSigned)>0.5 {
                loopLength=max(24,min(6000,0.7*loopLength+0.3*windowPath*2*Double.pi/abs(windowSigned)))
            }
            windowPath=0;windowTurn=0;windowSigned=0
        }
        remainder+=kept
        let perLine=2*Double.pi/tuning.linesPerTurn
        let steps=max(-tuning.maxLinesPerUpdate,min(tuning.maxLinesPerUpdate,Int((remainder/perLine).rounded(.towardZero))))
        remainder-=Double(steps)*perLine
        return .init(consumesPointer:true,lines:Int32(-steps))
    }
    private static func wrap(_ angle:Double)->Double {
        var value=angle
        while value>Double.pi {value-=2*Double.pi}
        while value < -Double.pi {value+=2*Double.pi}
        return value
    }
}

/// Pure routing of the device's `@BOTTOM` edges and `@WAND x,y,buttons` frames.
/// The receiver performs the returned actions in order and owns only CGEvent posting.
///
/// LOW is a plain mouse-button hold with no native button down (precision aiming, not a
/// drag). LOW motion is delayed by the explicitly approved `lowDelay`: the device reports
/// the release edge in the same ordered UART stream as motion, so stiff-switch
/// movement in the last instant before release is discarded unseen and the release
/// click lands where the pointer is already shown. HIGH follow and real dragging
/// stay immediate. Loop scrolling is recognised only during LOW. A hold in which a
/// loop was recognised is consumed by scrolling: the endpoint click that the device
/// emits right after that `@BOTTOM 0` (same callback, so before any later frame) is
/// dropped. The drop is disarmed by the next mouse button press, so it can never swallow
/// a later real click. It is decided by stream order, never by a timeout.
final class WandPointerRouter {
    enum Action:Equatable { case move(dx:Int,dy:Int), scroll(lines:Int32), circleLight(Bool) }
    struct Frame:Equatable { let buttons:Int; let actions:[Action] }
    /// Ethan returned held LOW aiming to immediate movement. Do not enable
    /// a buffer again without fresh explicit confirmation.
    let lowDelay:Double
    /// Bounds memory if the drain timer is starved; the oldest motion is then shown, not lost.
    let maxPending:Int
    let circle:WandCircularScroll
    private(set) var mouseButtonHeld=false // Previously bottomHeld.
    private(set) var holdConsumed=false
    private(set) var dropNextClick=false
    private var droppingClick=false
    private var pending:[(due:Double,dx:Int,dy:Int)]=[]
    private var lit=false

    init(lowDelay:Double=0,maxPending:Int=48,circle:WandCircularScroll=WandCircularScroll()) {
        self.lowDelay=max(0,lowDelay);self.maxPending=max(1,maxPending);self.circle=circle
    }
    var nextDue:Double? {pending.first?.due}
    var pendingCount:Int {pending.count}

    /// The device prints a mouse-button edge before the release click it emits for
    /// that edge. Previously bottom(down:); the wire edge is still `@BOTTOM`.
    func mouseButton(down:Bool)->[Action] {
        pending.removeAll(keepingCapacity:true)
        if down {dropNextClick=false;droppingClick=false}
        else {dropNextClick=mouseButtonHeld && holdConsumed}
        holdConsumed=false;mouseButtonHeld=down
        return endCircle()
    }
    /// One device pointer frame. `hud` excludes HUD navigation from LOW handling.
    func frame(dx:Int,dy:Int,buttons:Int,hud:Bool,now:Double)->Frame {
        var bits=buttons
        if dropNextClick || droppingClick {
            if bits & 1 != 0 {dropNextClick=false;droppingClick=true;bits &= ~1}
            else if droppingClick {droppingClick=false}
        }
        var actions:[Action]=[]
        let low=mouseButtonHeld && bits==0 && !hud
        if !low {actions+=endCircle()}
        // A button change lands where the pointer is already shown.
        if bits != 0 {pending.removeAll(keepingCapacity:true)}
        guard dx != 0 || dy != 0 else{return .init(buttons:bits,actions:actions)}
        guard low else{actions.append(.move(dx:dx,dy:dy));return .init(buttons:bits,actions:actions)}
        let wasActive=circle.active
        let result=circle.update(dx:Double(dx),dy:Double(dy),now:now,eligible:true)
        if circle.active && !wasActive {pending.removeAll(keepingCapacity:true);holdConsumed=true}
        if circle.active != lit {lit=circle.active;actions.append(.circleLight(lit))}
        if result.consumesPointer {
            if result.lines != 0 {actions.append(.scroll(lines:result.lines))}
            return .init(buttons:bits,actions:actions)
        }
        if lowDelay == 0 {
            actions.append(.move(dx:dx,dy:dy))
            return .init(buttons:bits,actions:actions)
        }
        actions+=drain(now:now)
        pending.append((due:now+lowDelay,dx:dx,dy:dy))
        while pending.count>maxPending {
            let oldest=pending.removeFirst();actions.append(.move(dx:oldest.dx,dy:oldest.dy))
        }
        return .init(buttons:bits,actions:actions)
    }
    /// Delayed LOW motion now due, in arrival order.
    func drain(now:Double)->[Action] {
        var actions:[Action]=[]
        while let first=pending.first,first.due<=now {
            pending.removeFirst();actions.append(.move(dx:first.dx,dy:first.dy))
        }
        return actions
    }
    /// Periodic: show due motion and forget stale headings, retaining a held scroll.
    func tick(now:Double)->[Action] {
        var actions=drain(now:now)
        circle.expire(now:now)
        if lit && !circle.active {lit=false;actions.append(.circleLight(false))}
        return actions
    }
    /// Another control took over (scroll chord, HUD, speech): drop unshown LOW
    /// motion and any circle. A hold already consumed by scrolling stays consumed.
    func interrupt()->[Action] {pending.removeAll(keepingCapacity:true);return endCircle()}
    /// Disconnect or shutdown: forget everything.
    func cancelAll()->[Action] {
        pending.removeAll(keepingCapacity:true)
        mouseButtonHeld=false;holdConsumed=false;dropNextClick=false;droppingClick=false
        return endCircle()
    }
    private func endCircle()->[Action] {
        circle.reset()
        guard lit else{return []}
        lit=false;return [.circleLight(false)]
    }
}

/// Click sooner only after a coherent, brisk pointer move and fresh evidence
/// that it stopped. Ethan: a larger move should click as soon as it stops;
/// slow precision work keeps its existing pause. This never delays motion.
struct WandFastStopClick {
    static let window=0.12, distance=40.0, speed=500.0, finalSpeed=500.0
    static let quietDuration=0.008, maximumGap=0.04, maximumTail=0.08, slowTail=0.06
    static let maximumDeliveryGap=0.08, maximumContinuousSample=0.02
    /// Recorded fast sweeps need75–120 ms to settle. Extending every move
    /// also accelerated a labelled slow-aim example; only this faster class
    /// gets the longer allowance. No pointer output or delay changes here.
    static let fastSweepSpeed=1500.0, fastSweepTail=0.12
    private var sweepSpeed=0.0, missReason="not qualified"
    private var tail:Double {sweepSpeed>=Self.fastSweepSpeed ? Self.fastSweepTail:Self.slowTail}
    private var samples:[(time:Double,dt:Double,x:Double,y:Double)]=[]
    private var lastAt:Double?,lastMotion=0.0,lastBrisk=0.0,quietAt:Double?,quietCount=0,eligible=false
    private(set) var due:Double?
    private var needsRest=false
    /// A completed click consumes its travel, never the previous real sample's
    /// timing. Dropping that timing also dropped the first movement of Ethan's
    /// next brisk stroke, so a quick chain alternated fast and ordinary clicks.
    /// Mode changes still use the full reset; no old travel or position survives.
    mutating func reset(keepingSampleTime:Bool=false){let sampleAt=lastAt;self=Self();if keepingSampleTime {lastAt=sampleAt}}
    mutating func requireRest(){reset();needsRest=true}
    /// After a scroll release, until a quiet hand is confirmed.
    var awaitingRest:Bool {needsRest}
    mutating func sample(stopped:Bool,x:Int,y:Int,now:Double,sampleSeconds:Double?=nil,pointerQuiet:Bool?=nil){
        guard now.isFinite else{reset();return}
        let dt=lastAt.map{now-$0};lastAt=now
        // A short host-delivery gap need not be a sensor gap: Bluetooth may
        // deliver continuous 104 Hz readings together. Preserve the brisk
        // evidence only when sensor time confirms continuity. Still require
        // fresh quiet arrivals afterwards; this never waits or replays motion.
        let continuous=sampleSeconds.map{$0.isFinite && $0>0 && $0<=Self.maximumContinuousSample} ?? false
        guard let dt,dt>0,dt<=Self.maximumGap || (continuous && dt<=Self.maximumDeliveryGap) else{
            samples=[];quietAt=nil;quietCount=0;eligible=false;due=nil;missReason="sample gap";return
        }
        // Radio notifications can deliver adjacent readings in one burst.
        // Judge speed from sensor time, while freshness and a confirmed stop
        // still use real arrival time. Neither path buffers pointer movement.
        let motionDt=sampleSeconds.flatMap { $0.isFinite && $0>0 && $0<=0.05 ? $0:nil } ?? dt
        if needsRest {
            if stopped && x==0 && y==0 {
                if quietAt==nil {quietAt=now;quietCount=1}else{quietCount+=1}
                if quietCount>=2,now-(quietAt ?? now)>=Self.quietDuration {needsRest=false;quietAt=nil;quietCount=0}
            }else{quietAt=nil;quietCount=0}
            return
        }
        if x==0 && y==0 {
            // Ethan's brisk-stop exception uses the pointer he can see. The
            // ordinary precision path still follows the tuned stop guard;
            // hidden residual counts cannot postpone this recent brisk stop.
            // Ethan (2026-11-01): "when I move the pointer and then stop it ...
            // the fast click thing doesn't even happen as much". A coherent
            // sub-pixel reading with no visible step is quiet here, as before
            // receiver186; a visible step (the branch below) is still motion,
            // and only the brief tail after a brisk sweep is eligible.
            guard pointerQuiet ?? stopped else {
                quietAt=nil;quietCount=0;due=nil
                if eligible {missReason="not fully quiet"}
                if eligible && now-lastBrisk>tail {eligible=false;missReason="settling window elapsed"}
                return
            }
            guard eligible,now-lastMotion<=tail+Self.maximumTail-Self.slowTail else{quietAt=nil;quietCount=0;due=nil;return}
            if quietAt==nil {quietAt=now;quietCount=1}else{quietCount+=1}
            if due==nil,quietCount>=2,now-(quietAt ?? now)>=Self.quietDuration {due=now}
            return
        }
        due=nil;quietAt=nil;quietCount=0;lastMotion=now
        samples.append((now,motionDt,Double(x),Double(y)))
        samples.removeAll{now-$0.time>Self.window}
        let path=samples.reduce(0){$0+hypot($1.x,$1.y)}
        let elapsed=samples.reduce(0){$0+$1.dt}
        let net=hypot(samples.reduce(0){$0+$1.x},samples.reduce(0){$0+$1.y})
        let brisk=path>=Self.distance && elapsed>0 && path/elapsed>=Self.speed &&
            net>=path*0.8 && hypot(Double(x),Double(y))/motionDt>=Self.finalSpeed
        if brisk {
            if !eligible {sweepSpeed=0}
            eligible=true;lastBrisk=now;sweepSpeed=max(sweepSpeed,path/elapsed);missReason="still moving"
        }
        // A brief deceleration/settling tail is part of the same brisk stop.
        // Sustained slow aiming still clears the shortcut and uses200 ms.
        else if eligible && now-lastBrisk>tail {eligible=false;missReason="settling window elapsed"}
    }
    /// One diagnostic per sent click, never per sensor frame. This makes a
    /// fallback distinguishable from a lost click without continuous logging.
    func report(now:Double)->String? {
        guard sweepSpeed>=Self.speed,lastBrisk>0,now-lastBrisk<2 else{return nil}
        return String(format:"sweep=%.0f settleMs=%.0f motionAgeMs=%.0f reason=%@",sweepSpeed,(now-lastBrisk)*1000,(now-lastMotion)*1000,due == nil ? missReason:"confirmed")
    }
}

/// HIGH clicks once after travel then a pause, or an eligible clear fast stop.
/// Entry and remaining still never click; mode changes require fresh movement.
final class WandDwellClick {
    let pause:Double
    let travel:Double
    /// Ethan (2026-10-29): after a stop-to-click, "another tab will slide in
    /// and my mouse will still be over the close button but it won't send a
    /// click again ... do it maybe every interval ... 300 milliseconds".
    /// While the pointer stays settled after the first click,
    /// click again every `repeatInterval`. Any movement, intent, ineligible
    /// sample, button or mode change, or stale telemetry ends the repeats.
    /// Nil (screenshot settling, the Puck) never repeats. Ethan (2026-11-01):
    /// "if I haven't moved at all, then it should repeat the click after, well,
    /// the current rate" — the Sense session enables `senseRepeatInterval`.
    /// Ethan later the same day changed only the stationary spacing: "When the
    /// pointer is still, it should send clicks every like one second or so ...
    /// But if it hasn't moved, it shouldn't repeatedly do clicks. It should be
    /// quite a long delay actually". A first click and a small nearby re-target
    /// keep their own brisk or 200 ms precision paths, which ignore this
    /// interval. Each repeat still needs a fresh reading, fires once even if its
    /// timer is late, and any visible step or accepted fine motion cancels it.
    var repeatInterval:Double?
    static let senseRepeatInterval=1.0
    /// Ethan's recovered correction (2026-11-01): when "moving the mouse slowly
    /// and not quickly" it "shouldn't do like the really fast click on stop
    /// detection". Sense rest must observe the same precision pause, rather
    /// than bypass it after60 ms. Only the existing distance/speed-qualified
    /// brisk detector earns the quick opportunity. Pointer output never waits.
    private var settleHold:Double {pause}
    private let supportsFastStops:Bool
    // Only the stopping decision changes. Playback of old input and stale
    // auto-clicks remain forbidden. The caller must reschedule dwell after a change.
    var autoClickVersion=0 {
        didSet {
            guard oldValue != autoClickVersion else{return}
            reset()
            fastStop=supportsFastStops && autoClickVersion != 1 ? WandFastStopClick():nil
        }
    }
    private var fastStop:WandFastStopClick?
    private(set) var lastClickWasFast=false
    private(set) var lastClickWasSettled=false
    private(set) var lastClickWasRepeat=false
    private(set) var lastClickDiagnostic:String?
    private var restSince:Double?,settledDue:Double?,settleEligible=false,lastClickAt = -Double.infinity
    /// A quick click may replace the ordinary click only while the pointer stays
    /// at that same target. It must not erase the ordinary movement/timing state:
    /// Ethan's small correction after a rapid stop still needs its normal click.
    private var fastClickAwaitingMovement=false
    /// Repeats need live samples: a gap longer than this stops them.
    static let freshness=0.1
    private(set) var following=false
    private var x=0.0,y=0.0,fineX=0.0,fineY=0.0,lastMotion=0.0,inhibitedUntil=0.0,intentUntil=0.0
    private(set) var armed=false
    private(set) var repeatDue:Double?
    private var lastSeen = -Double.infinity
    /// The newest visible pointer step. Equal to the stop counts on the tuned
    /// and Puck paths, so their timing is unchanged.
    private var lastVisible = -Double.infinity
    init(pause:Double=0.2,travel:Double=12,repeatInterval:Double?=nil,fastStops:Bool=false){self.pause=pause;self.travel=travel;self.repeatInterval=repeatInterval;supportsFastStops=fastStops;fastStop=fastStops ? WandFastStopClick():nil}
    var nextDue:Double? {
        guard following else{return nil}
        if armed {return max(min(max(lastMotion+pause,intentUntil),fastStop?.due ?? .infinity,settledDue ?? .infinity),inhibitedUntil)}
        return repeatDue
    }
    var repeating:Bool {repeatDue != nil}
    func reset(keepingFastSampleTime:Bool=false){x=0;y=0;fineX=0;fineY=0;lastVisible = -Double.infinity;armed=false;lastMotion=0;intentUntil=0;repeatDue=nil;fastStop?.reset(keepingSampleTime:keepingFastSampleTime);lastClickWasFast=false;lastClickWasSettled=false;lastClickWasRepeat=false;lastClickDiagnostic=nil;fastClickAwaitingMovement=false;restSince=nil;settledDue=nil;settleEligible=false;lastClickAt = -.infinity}
    func follow(_ on:Bool){if following != on {reset()};following=on}
    /// A scroll release may contain wrist recoil. Keep the old click pause
    /// until a quiet hand and a new pointer move establish a fresh gesture.
    /// The settled shortcut follows the same rule.
    func requireFreshFastGesture(){fastStop?.requireRest();settleEligible=false;settledDue=nil}
    func inhibit(until:Double){reset();inhibitedUntil=max(inhibitedUntil,until)}
    /// The device sees sub-pixel motion before integer cursor counts exist.
    /// A bounded heartbeat lease prevents both premature clicks and stuck state.
    func intent(_ moving:Bool,now:Double){
        guard following else{return}
        // This signal vetoes a click while motion continues; it must not erase
        // the cursor travel that qualifies Ethan's faster click when it stops.
        // Slow final approach, pauses and stale samples remain classified by
        // fastStop.sample, using actual motion in the same live call order.
        if moving {intentUntil=now+0.6;lastMotion=now;repeatDue=nil}
        else if intentUntil>0 {intentUntil=0;lastMotion=now}
    }
    /// `resting`: the direct Sense stillness gate is holding this reading at rest
    /// (WandMotionFilter.Result.resting). Tuned and Puck callers never supply it.
    func move(dx:Int,dy:Int,now:Double,eligible:Bool,pointerX:Int?=nil,pointerY:Int?=nil,sampleSeconds:Double?=nil,pointerQuiet:Bool?=nil,fineMove:Bool=false,resting:Bool=false){
        guard following,eligible,now>=inhibitedUntil else{reset();return}
        fastStop?.sample(stopped:dx==0 && dy==0,x:pointerX ?? dx,y:pointerY ?? dy,now:now,sampleSeconds:sampleSeconds,pointerQuiet:pointerQuiet)
        lastSeen=now
        let visibleX=Double(pointerX ?? dx),visibleY=Double(pointerY ?? dy)
        let visibleStep=visibleX != 0 || visibleY != 0
        // The 200 ms precision pause starts when the pointer Ethan can see
        // stops. On the direct path, a visible step can come with zero tuned
        // stop counts (radial slack); without this the click could fire while
        // the pointer was still visibly moving. Arming is unchanged.
        if visibleStep {if repeatInterval==nil {fastClickAwaitingMovement=false};lastVisible=now;lastMotion=now;repeatDue=nil}
        // Only the direct Sense path supplies fineMove, after its noise/intent
        // decision. A real one-pixel target change can arm another ordinary
        // click; raw tremor and the legacy Puck do not lower the12-count gate.
        // Ethan (2026-11-01): "if I've moved the wand just a little bit, it
        // should kick again sooner. It waits too long." Receiver186 let every
        // coherent sub-pixel reading restart the pause, even with no visible
        // step; after real stops these flicker on and off, so replayed use
        // waited up to 1.2 s and some stops never clicked. Invisible fine
        // motion may extend the pause only within one pause interval of the
        // last visible step, so continuous slow aiming (about 3 px/s or more)
        // still never clicks mid-aim. No motion is delayed, buffered or replayed.
        if fineMove {
            // A deliberate tiny restart ends the old target's repeats before
            // its first whole pixel. This never changes or delays pointer output.
            repeatDue=nil
            fineX+=visibleX;fineY+=visibleY
            if visibleStep && hypot(fineX,fineY)>=1 {armed=true;fastClickAwaitingMovement=false}
            else if now-lastVisible<=pause {lastMotion=now}
        }
        if dx != 0 || dy != 0 {
            repeatDue=nil
            // The established ordinary click path keeps its original counters.
            // Quick-stop recognition observes it; it never consumes this state.
            x+=Double(dx);y+=Double(dy);lastMotion=now
            if hypot(x,y)>=travel {armed=true;if repeatInterval != nil {fastClickAwaitingMovement=false}}
        }
        // Settled stop: new visible movement toward an armed target (the first
        // click of a batch, or a tiny nearby re-target) may click once the
        // pointer is observed at rest for `settleHold`. Each confirmation comes
        // from a fresh reading; silence never confirms it, and one target gets
        // one quick click (the slower stationary repeats handle staying still).
        if visibleStep && armed && !fastClickAwaitingMovement && !(fastStop?.awaitingRest ?? false) {settleEligible=true}
        if autoClickVersion != 1 && autoClickVersion != 2 && resting && !visibleStep && dx==0 && dy==0 {
            if restSince==nil {restSince=now}
            if settledDue==nil,armed,settleEligible,!fastClickAwaitingMovement,now-(restSince ?? now)>=settleHold {settledDue=now}
        } else {restSince=nil;settledDue=nil}
    }
    func tick(now:Double)->Bool {
        guard let due=nextDue,now>=due else{return false}
        if !armed {
            // A repeat: only on a fresh, still settled pointer, never a burst.
            guard now-lastSeen<=Self.freshness, let interval=repeatInterval else{reset();return false}
            repeatDue=now+interval;lastClickAt=now
            lastClickWasFast=false;lastClickWasSettled=false;lastClickWasRepeat=true;lastClickDiagnostic=nil
            return true
        }
        let ordinaryDue=lastMotion+pause
        let fast=(fastStop?.due).map{$0<ordinaryDue} ?? false
        let settled = !fast && (settledDue.map{$0<ordinaryDue && $0<=now} ?? false)
        // An overdue quick decision cannot click later at a stale position.
        if fast || settled,now-lastSeen>WandFastStopClick.maximumGap {fastStop?.reset();settledDue=nil;restSince=nil;return false}
        let diagnostic=fastStop?.report(now:now)
        if fast || settled {
            // An additional early opportunity, not a replacement state machine.
            // Keep the original normal-click deadline and travel. A small real
            // correction can still receive exactly the ordinary click it would
            // have received with quick clicking disabled.
            fastStop?.reset(keepingSampleTime:true);settledDue=nil;fastClickAwaitingMovement=true
            if repeatInterval != nil {
                // Sense: the clicked stroke's travel is spent. A few unqualified
                // settling pixels must not spend it again (Ethan's rapid double/
                // triple blue blink). Fresh ordinary travel or coherent tiny
                // movement re-arms through the unchanged gates above. Keep the
                // ordinary cleanup deadline: it absorbs invisible settling and
                // schedules the one-second repeat, without emitting a duplicate.
                x=0;y=0;fineX=0;fineY=0;settleEligible=false;restSince=nil
            }
            lastClickWasFast=fast;lastClickWasSettled=settled;lastClickWasRepeat=false;lastClickDiagnostic=diagnostic;lastClickAt=now
            return true
        }
        // If nothing visibly moved after the quick click, that target already
        // received its click. Consume only this duplicate at the original
        // deadline; hidden sensor residue must not click the target twice.
        // Repeats are timed from the actual quick click, never sooner.
        let alreadyClicked=fastClickAwaitingMovement,quickAt=lastClickAt
        reset(keepingFastSampleTime:true);lastClickWasFast=false;lastClickDiagnostic=diagnostic
        if !alreadyClicked {lastClickAt=now}
        if let interval=repeatInterval {repeatDue=alreadyClicked ? max(now,quickAt+interval):now+interval}
        return !alreadyClicked
    }
}

/// Conservative IMU inference, not a touch sensor. Remember a quiet desk pose,
/// confirm pickup over multiple readings, then require a return/contact followed
/// by sustained very low acceleration variation and gyro rate before put-down.
/// A still hand away from the learned desk pose must not stop dictation.
final class WandRestDetection {
    enum Event:Equatable {case probe,pickedUp,settling,putDown}
    private let cache:URL?
    private var rest:[Double]?,previous:[Double]?,quiet:[Double]?
    private var quietSince=0.0,quietCount=0,pickupCount=0
    private var quietWindow:[(a:[Double],gyro:Double,time:Double)]=[]
    private var contactUntil=0.0,lastTime=0.0,away=false,settling=false
    private(set) var parked=false
    private(set) var deskQuietSince:Double?
    var hasReference:Bool {rest != nil}

    init(cache:URL?=nil){
        self.cache=cache
        if let cache,let attributes=try? FileManager.default.attributesOfItem(atPath:cache.path),
           attributes[.type] as? FileAttributeType == .typeRegular,
           (attributes[.size] as? NSNumber)?.intValue ?? 513 <= 512,
           let data=try? Data(contentsOf:cache),let pose=try? JSONDecoder().decode([Double].self,from:data),
           pose.count==3,pose.allSatisfy({$0.isFinite}),abs(sqrt(pose.reduce(0){$0+$1*$1})-1)<0.15 {rest=pose}
    }
    /// Keep only the confirmed gravity reference across a receiver reconnect.
    /// Timestamps and current held/parked state must always be learned afresh.
    func reset(keepingReference:Bool=false){
        if !keepingReference {rest=nil}
        previous=nil;quiet=nil;quietCount=0;quietWindow.removeAll();pickupCount=0;contactUntil=0;lastTime=0;away=false;settling=false;parked=false;deskQuietSince=nil
    }
    func pointerActivated(){
        parked=false;away=rest != nil;quiet=nil;quietCount=0;quietWindow.removeAll();deskQuietSince=nil
    }
    func pointerStopped(){quiet=nil;quietCount=0;quietWindow.removeAll();settling=false}
    private func remember(_ pose:[Double]){
        rest=pose
        if let cache,let data=try? JSONEncoder().encode(pose){
            try? data.write(to:cache,options:.atomic)
            try? FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:cache.path)
        }
    }
    private func distance(_ a:[Double],_ b:[Double])->Double {sqrt(zip(a,b).reduce(0){$0+pow($1.0-$1.1,2)})}
    /// Four observations spanning 1.8 seconds work at both 10 Hz and the
    /// sleeping accelerometer's 1.6 Hz. Never require 18 low-rate observations.
    private func isQuiet(_ a:[Double],gyro:Double,magnitude:Double,now:Double)->Bool {
        guard gyro<1.5,abs(magnitude-1)<0.15 else {quietWindow.removeAll();return false}
        quietWindow.append((a,gyro,now))
        // Keep the shortest window spanning 1.8 s (at least four samples).
        // A fixed 2.15 s cutoff has a blind band: at 0.56 s intervals four
        // samples span only 1.68 s, but five span 2.24 s and lose the first.
        while quietWindow.count>4 && now-quietWindow[1].time>=1.8 {quietWindow.removeFirst()}
        if quietWindow.count>256 {quietWindow.removeFirst(quietWindow.count-256)}
        guard quietWindow.count>=4,let first=quietWindow.first,now-first.time>=1.8 else{return false}
        let n=Double(quietWindow.count)
        let mean=(0..<3).map{axis in quietWindow.reduce(0){$0+$1.a[axis]}/n}
        let scatter=sqrt(quietWindow.reduce(0){$0+pow(distance($1.a,mean),2)}/n)
        let rotation=sqrt(quietWindow.reduce(0){$0+$1.gyro*$1.gyro}/n)
        let midTime=quietWindow.reduce(0){$0+$1.time}/n
        let timeVariance=quietWindow.reduce(0){$0+pow($1.time-midTime,2)}
        guard timeVariance>0 else{return false}
        let slope=(0..<3).map{axis in quietWindow.reduce(0){$0+($1.time-midTime)*($1.a[axis]-mean[axis])}/timeVariance}
        // Compare a window's spread and sustained drift, not every sample with
        // one anchor: the live stationary 104 Hz sensor has isolated 0.03 g noise.
        return scatter<0.025 && rotation<0.45 && sqrt(slope.reduce(0){$0+$1*$1})<0.008
    }
    func update(x:Double,y:Double,z:Double,gyro:Double,now:Double,buttons:Bool,idle:Bool)->[Event] {
        let a=[x,y,z],magnitude=sqrt(x*x+y*y+z*z)
        guard a.allSatisfy({$0.isFinite}),gyro.isFinite,now.isFinite,(0.05...4).contains(magnitude) else{quiet=nil;quietCount=0;quietWindow.removeAll();deskQuietSince=nil;return []}
        if lastTime>0 && (now<=lastTime || now-lastTime>2){quiet=nil;quietCount=0;quietWindow.removeAll();pickupCount=0}
        lastTime=now
        let jerk=previous.map{distance(a,$0)} ?? 0;previous=a
        if buttons {quiet=nil;quietCount=0;quietWindow.removeAll();pickupCount=0;deskQuietSince=nil;return []}
        if parked,let pose=rest {
            if jerk>=0.012 || gyro>=0.3 {deskQuietSince=nil}
            else if deskQuietSince==nil {deskQuietSince=now}
            if distance(a,pose)>0.06 || jerk>0.08 || gyro>1.2 || abs(magnitude-sqrt(pose.reduce(0){$0+$1*$1}))>0.06 {
                pickupCount+=1
                if pickupCount==1 {return [.probe]}
                parked=false;deskQuietSince=nil;away=true;quiet=nil;quietCount=0;quietWindow.removeAll();pickupCount=0
                return [.pickedUp]
            }
            pickupCount=0;return []
        }
        // An explicitly inactive pointer may learn its current stable resting
        // orientation, including a new table position. This does not stop audio.
        if idle {
            if isQuiet(a,gyro:gyro,magnitude:magnitude,now:now){
                remember(a);parked=true;deskQuietSince=now;away=false;settling=false;quiet=nil;quietCount=0
            }
            return []
        }
        // A desk placement need not return to the last gravity angle or make
        // an impact. Confirm physical stillness at the new angle instead.
        // IMU-only detection cannot distinguish a perfectly supported hand.
        var events:[Event]=[]
        if isQuiet(a,gyro:gyro,magnitude:magnitude,now:now) {
            remember(a);parked=true;deskQuietSince=now;away=false;settling=false;quiet=nil;quietCount=0;contactUntil=0
            events.append(.putDown)
        }
        return events
    }
}

/// Ethan wants to put the Wand down for a few minutes and just pick it up.
/// Only count confirmed, connected rest. The gyro can park sooner, protected
/// sessions defer radio shutdown and the board owns its separate offline timer.
struct WandDeskSleep {
    static let seconds = 600.0
    private(set) var sleeping = false
    private(set) var deepSleeping = false
    private var restSince:Double?,lastSeen:Double?
    private var updateWorkUntil:Double?
    private var deepNotBefore = -Double.infinity
    private(set) var usbPowered = false
    /// The normal rest detector and calibration keep running. Only suppress
    /// the automatic sleep timers, and start fresh on battery.
    mutating func setUSBPower(_ present:Bool) {
        guard present != usbPowered else{return}
        usbPowered=present
        reset()
    }
    /// Ethan: keep the wand reachable while an agent is preparing an update.
    /// Only automatic deep sleep is inhibited; dark idle and manual off remain.
    /// This is a monotonic deadline, converted from the private wall-clock lease.
    mutating func keepAwakeForUpdate(until:Double?,now:Double) {
        updateWorkUntil=until;deepSleeping=false
        // Ending work starts a fresh deep-sleep grace period without turning
        // the idle LED back on or disturbing the learned rest position.
        deepNotBefore=(until ?? now)+Self.seconds
    }
    mutating func reset(){sleeping=false;deepSleeping=false;restSince=nil;lastSeen=nil}
    /// Reuse the existing confirmed parked/pickup state. Isolated sensor noise
    /// must not postpone sleep forever. A telemetry gap cannot prove rest.
    mutating func sample(parked:Bool,buttons:Bool,now:Double)->Bool? {
        guard now.isFinite else{return nil}
        if let until=updateWorkUntil,now>=until {updateWorkUntil=nil}
        let was=sleeping
        if let last=lastSeen,now<=last || now-last>2 {restSince=nil}
        lastSeen=now
        if usbPowered || buttons || !parked {sleeping=false;deepSleeping=false;restSince=nil}
        else {
            if restSince==nil {restSince=now}
            if let since=restSince {
                sleeping=now-since>=Self.seconds
                deepSleeping=sleeping && updateWorkUntil==nil && now>=deepNotBefore
            }
        }
        return was==sleeping ? nil:sleeping
    }
}

/// Gesture adapter only. Better Git owns file membership, Git changes and Undo.
final class WandReviewGesture {
    struct Request {let phase:String,id:String,seq:Int,direction:String,mode:String}
    private(set) var files=false
    private var held=false,started=0.0,lastTap = -100.0,lastInput=0.0,lastPulse=0.0
    private var y=0.0,lastY=0.0,travel=0.0,seq=0,id:String?,direction="next"
    var mode:String {files ? "files":"changes"}
    func owns(_ selection:String)->Bool { id == selection }
    var isHeld:Bool {held}
    func button(down:Bool,now:Double)->[Request] {
        if down {
            guard !held else{return []};held=true;started=now;lastInput=now;travel=0;y=0;lastY=0;return []
        }
        guard held else{return []};held=false
        if id != nil {lastTap = -100;return finish("finish")}
        if now-started<0.22 {
            if now-lastTap<=0.45 {files.toggle();lastTap = -100}else{lastTap=now}
        }else{lastTap = -100}
        return []
    }
    func motion(y absolute:Double,now:Double)->[Request] {
        guard held,absolute.isFinite else{return []}
        // The receiver rebases the absolute NAV value at physical press.
        let delta=absolute-lastY;lastY=absolute;lastInput=now
        guard now-started>=0.22 else{return []}
        y+=delta;travel+=abs(delta)
        var result:[Request]=[],budget=6
        while abs(y)>=7 && budget>0 {
            let step=y>0 ? "next":"previous";y += y>0 ? -7:7;budget-=1
            if id==nil {id=UUID().uuidString;seq=0;direction=step;lastPulse=now;result.append(request("begin",direction:direction))}
            result.append(request("step",direction:step))
        }
        return result
    }
    // The HUD adapter supplies real wheel-sized steps; Better Git still owns staging.
    func beginDetents(mode:String,now:Double) {
        _=cancel();files=mode=="files";held=true;started=now;lastInput=now
    }
    func detents(_ count:Int32,now:Double)->[Request] {
        guard held else{return []};lastInput=now
        guard count != 0 else{return []}
        let step=count>0 ? "next":"previous"
        var result:[Request]=[]
        if id==nil {id=UUID().uuidString;seq=0;direction=step;lastPulse=now;result.append(request("begin",direction:step))}
        for _ in 0..<min(12,abs(Int(count))) {result.append(request("step",direction:step))}
        return result
    }
    /// Ethan's Review/Stage toggle keeps one selection (formerly set). A live Better Git
    /// transaction only switches mode (same ID, next sequence) and adds the
    /// file being viewed; it is never finished, cancelled or begun again.
    /// Without one, begin it in the current mode and then switch, so
    /// the viewed file joins even before any ratchet. No step is sent.
    func changeMode(_ target:String,now:Double)->[Request] {
        guard target=="changes" || target=="files" else{return []}
        let next=target=="files"
        guard next != files else{return []}
        guard held else{files=next;return []}
        var result:[Request]=[]
        if id==nil {id=UUID().uuidString;seq=0;lastPulse=now;result.append(request("begin",direction:direction))}
        files=next;lastInput=now
        result.append(request("mode",direction:direction))
        return result
    }
    func endDetents(commit:Bool)->[Request] {held=false;lastTap = -100;return finish(commit ? "finish":"cancel")}
    func tick(now:Double)->[Request] {
        guard held,id != nil else{return []}
        if now-lastInput>0.9 {held=false;return finish("cancel")}
        if now-lastPulse>=1 {lastPulse=now;return [request("heartbeat",direction:direction)]}
        return []
    }
    func cancel()->[Request] {held=false;lastTap = -100;return finish("cancel")}
    private func request(_ phase:String,direction:String)->Request {seq+=1;return .init(phase:phase,id:id!,seq:seq,direction:direction,mode:mode)}
    private func finish(_ phase:String)->[Request] {guard id != nil else{return []};let r=request(phase,direction:direction);id=nil;return [r]}
}


/// The same pointing calculation used by the Puck, run on the Mac without
/// queueing or look-ahead. Device sample time controls integration; arrival
/// time is used only to reject stale state after a transport gap.
/// One gravity basis for pointer, HUD, review and scrolling angular deltas.
/// Transform increments before accumulating them: rotating an old total would jump.
final class WandOrientation {
    var enabled=false
    // Ethan: follow wrist rotation at the rate the wand reports it. Keep the
    // original gravity-only projection available for comparison. — GPT-6.3 Astra
    var hasGyroRotation=false {
        didSet { if oldValue != hasGyroRotation { tracker = WandGyroRotation() } }
    }
    // Ethan reported reversed aim after picking up the Wand. The old over-the-top
    // reference can survive a gap when the grip changes but gravity looks similar.
    // Latest uses V2 directly. V3 is only available as an explicit comparison.
    private var triesOverheadCorrection:Bool { upwardAimVersion == 3 }
    var upwardAimVersion=0 {
        didSet { if oldValue != upwardAimVersion { tracker.clearElevationComparison() } }
    }
    var hasUpwardAim=false {
        didSet { if oldValue != hasUpwardAim && upwardAimVersion==1 {tracker.clearElevationComparison()} }
    }
    // Ethan can compare the existing high-angle speed boost separately
    // from the choice of up and right. The direction estimate stays live.
    var hasElevationGain=true
    var steadyReading:Bool? {hasGyroRotation && senseZero != nil ? tracker.steadyReading:nil}
    var senseZero:SIMD3<Double>? {
        didSet { if oldValue != senseZero { tracker = WandGyroRotation() } }
    }
    // Reuse the actual mounted reference for the illustration, including
    // its quiet-reading rules. Never ask the chart to calibrate a device.
    var displayUp:SIMD3<Double>? {hasGyroRotation && senseZero != nil ? tracker.referenceUp:nil}
    private var tracker = WandGyroRotation()
    func observeSense(micros:UInt32, firstMicros:UInt32?=nil, acceleration:SIMD3<Double>, degreesPerSecond:SIMD3<Double>) {
        guard strictGravity,hasGyroRotation,senseZero != nil else{return}
        tracker.update(micros:micros,firstMicros:firstMicros,acceleration:acceleration,degreesPerSecond:degreesPerSecond,
                       legacyElevation:upwardAimVersion==1,upwardAim:hasUpwardAim,
                       throughTop:hasUpwardAim && triesOverheadCorrection)
    }
    /// Sense only: the program samples gravity from one reading every 100 ms,
    /// so one sample taken during a hand jerk or twist set a wrong roll until
    /// the next. Recorded Sense pointing (firmware c, ~400 s following) had 15
    /// transient basis flips over 30 degrees, from linear acceleration of
    /// 0.83-1.24 g, a twist and a near-vertical roll. This accepts only near-1 g
    /// samples, away from vertical, without fast rotation: 2 flips remained
    /// and 74% of samples were still used. Each sample is judged at once;
    /// nothing waits. The Puck keeps its original bounds.
    var strictGravity=false
    static let strictLength=0.9...1.1,strictAcross=0.4,strictRotation=45.0
    private var rollCos=1.0,rollSin=0.0,yawScale=1.0
    /// `rotation`: the same reading's rotation rate (program units, 134 per deg/s).
    func observeGravity(x:Double,y:Double,z:Double,rotation:Double=0) {
        guard x.isFinite,y.isFinite,z.isFinite,rotation.isFinite else{return}
        let length=sqrt(x*x+y*y+z*z),across=hypot(x,z)
        // Linear acceleration is not gravity. Ignore obvious shocks and retain
        // the last usable basis near vertical, where roll cannot be determined.
        guard (0.75...1.25).contains(length),across>=0.25 else{return}
        if strictGravity {
            guard Self.strictLength.contains(length),across>=Self.strictAcross,rotation<=Self.strictRotation else{return}
        }
        rollCos=z/across;rollSin=x/across
        // Heading speed loses cos(elevation) when projected onto the two
        // axes perpendicular to the shaft. Undo that before the speed curve.
        // Cap at 2x (60 degrees); heading is ill-conditioned near vertical.
        yawScale=min(2,length/across)
    }
    func project(x:Double,y:Double,pointer:Bool=false)->(x:Double,y:Double) {
        guard enabled else{return (x,y)}
        if strictGravity,hasGyroRotation,senseZero != nil {
            return tracker.project(x:x,y:y,upwardAim:hasUpwardAim,elevationGain:hasElevationGain,
                                   pointer:pointer && triesOverheadCorrection)
        }
        return ((x*rollCos+y*rollSin)*(hasElevationGain ? yawScale:1),y*rollCos-x*rollSin)
    }
}

/// Estimate which way is up in the rotating sensor frame. This updates the
/// projection only. It never queues or smooths pointer movement. — GPT-6.3 Astra
private struct WandGyroRotation {
    private var last:UInt32?
    private var up:SIMD3<Double>?
    var referenceUp:SIMD3<Double>? {needsReference ? nil:up}
    private var quiet=0.0,needsReference=true
    private var rollCos=1.0,rollSin=0.0,yawScale=1.0
    // Ethan: use the last reliable direction when aiming at the ceiling.
    // Deliberately upward only. A symmetric downward rule stopped the
    // reversal past vertical but shifted a normal 85° downward aim by 27°
    // with just 0.07 g of sideways acceleration in replay. Do not mirror
    // these tests with abs(y). Keep the ordinary roll response below.
    // Carry screen-right in the same body frame as gravity. Switching the
    // comparison on and off only selects the result. — GPT-6.3 Astra
    private var right:SIMD3<Double>?
    private var projected:(c:Double,s:Double)?
    private var returnError:Double?
    private var carriedRoll:Double?
    // Ethan flicks past straight up and then aims normally. Gravity on
    // the far side looks like a half roll. Keep the tracked right vector
    // for the pointer through the return, even where V2 lets it go. HUD,
    // review and scrolling continue using their current axes. — GPT-6.3 Astra
    private var overTop:SIMD3<Double>?
    private var pointerBasis:(c:Double,s:Double,horizontal:Double)?
    mutating func clearElevationComparison() {
        carriedRoll=nil;right=nil;projected=nil;returnError=nil
        overTop=nil;pointerBasis=nil
    }
    private(set) var steadyReading:Bool?
    private func magnitude(_ v:SIMD3<Double>)->Double {sqrt((v*v).sum())}
    private func cross(_ a:SIMD3<Double>,_ b:SIMD3<Double>)->SIMD3<Double> {
        SIMD3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x)
    }

    mutating func update(micros:UInt32,firstMicros:UInt32?,acceleration a:SIMD3<Double>,degreesPerSecond rate:SIMD3<Double>,legacyElevation:Bool=false,upwardAim:Bool=false,throughTop:Bool=false) {
        pointerBasis=nil
        if !throughTop {overTop=nil}
        let speed=magnitude(rate),length=magnitude(a)
        guard speed.isFinite,length.isFinite else{return}
        defer { last=micros }
        guard let last else{return}
        let elapsed=micros &- last
        guard elapsed>0 else{return}
        // Board micros wraps. Never integrate across sleep or a missing block.
        // Track subsequent turns from the old basis until a fresh reference.
        // The mean of a merged report covers firstMicros...micros. Accept
        // a continuous run, but never integrate time asleep or a reversed stamp.
        let continuous=firstMicros.map { ($0 &- last)<=50_000 && (micros &- $0)<=elapsed } ?? false
        guard elapsed<=50_000 || (continuous && elapsed<=250_000) else {
            quiet=0;needsReference=true;steadyReading=nil
            if legacyElevation {clearElevationComparison()}
            return
        }
        let previous=projected ?? (c:rollCos,s:rollSin)
        let priorUp=up
        let dt=Double(elapsed)*1e-6
        if let v=up,speed>0 {
            // In body coordinates the world turns opposite to the sensor.
            let axis=rate/speed,angle=speed*dt*Double.pi/180
            let sine=sin(angle),versine=1-cos(angle)
            func turn(_ d:SIMD3<Double>)->SIMD3<Double>{
                let tangent=cross(d,axis)
                return d+tangent*sine+cross(tangent,axis)*versine
            }
            up=turn(v)
            if let held=overTop {overTop=turn(held)}
            if let basis=right {right=turn(basis)}
            else if !legacyElevation,!needsReference,let u=up,u.y>0.8660254037844386 {
                right=turn(SIMD3(previous.c,0,-previous.s))
            }
        }
        // A sideways shove can look almost exactly 1 g, especially when
        // reversing. Require sustained low rotation as well as plausible force.
        steadyReading = speed<12 && (0.96...1.04).contains(length)
        quiet = steadyReading==true ? quiet+min(dt,0.01) : 0
        let acquiring = up == nil || needsReference
        if quiet>=0.04 {
            let measured=a/length
            if let v=up,!needsReference {
                let corrected=v+(measured-v)*(1-exp(-dt/0.45))
                up=corrected/magnitude(corrected)
            } else {up=measured;needsReference=false}
        }
        guard let v=up else{return}
        let across=hypot(v.x,v.z)
        yawScale=1/max(0.5,across)
        // A shaft pointing straight up has no gravity-defined roll. Keep
        // the last direction inside that cone rather than amplify noise.
        if across>=0.12 {rollCos=v.z/across;rollSin=v.x/across}
        // V1 carried shaft twist alone, fading into gravity from 75° to 60°.
        // Share valid sensor timing, the gravity estimate and sideways gain.
        if legacyElevation {
            guard upwardAim, v.y>0, across<0.5, !needsReference else {
                if carriedRoll != nil { clearElevationComparison() }
                return
            }
            let gravityRoll=atan2(rollSin,rollCos)
            let angle=acquiring ? gravityRoll : (carriedRoll.map { $0-rate.y*dt*Double.pi/180 } ?? gravityRoll)
            carriedRoll=angle
            // Fade between gravity and the carried angle from 60° to about 75°.
            // Unwrap the angle through ±π while returning through the blend.
            let fraction=max(0,(across-0.26)/0.24)
            var heading=angle
            if fraction>0 {
                let prior=returnError ?? 0
                let error=prior+(gravityRoll-angle-prior).remainder(dividingBy:2*Double.pi)
                returnError=error
                heading+=error*fraction*fraction*(3-2*fraction)
            } else { returnError=nil }
            projected=(cos(heading),sin(heading))
            return
        }
        // Re-establish gravity after sleep, but do not infer a half turn
        // from the sign of a tiny gravity projection beyond vertical.
        if acquiring && !needsReference {
            if let priorUp,magnitude(v-priorUp)>0.25 {overTop=nil}
            if v.y>0.8660254037844386 {
                let seed = priorUp == nil ? (c:1.0,s:0.0) : previous
                right=SIMD3(seed.c,0,-seed.s)
            } else {right=nil;projected=nil;returnError=nil}
        }
        // A missed report does not reverse a known crossing. Keep using the
        // last reliable frame while waiting for quiet gravity. Never infer a
        // new crossing from an interval with missing motion.
        if throughTop && (!needsReference || overTop != nil) { carryPointer(up:v,rate:rate) }
        guard let basis=right else{return}
        let horizontal=hypot(basis.x,basis.z)
        guard horizontal>0.01 else{return}
        let angle=atan2(-basis.z,basis.x)
        // A sideways sweep can lower the tip briefly. Hold the reference
        // through 55°, then ease back by elevation (no timer) to 40°.
        if !needsReference && v.y<=0.6427876096865394 {
            right=nil;projected=nil;returnError=nil;return
        }
        let weight=needsReference ? 0 : max(0,min(1,(0.8191520442889918-v.y)/(0.8191520442889918-0.6427876096865394)))
        if weight>0 {
            let prior=returnError ?? 0
            let error=prior+(atan2(rollSin,rollCos)-angle-prior).remainder(dividingBy:2*Double.pi)
            returnError=error
            let target=angle+error*weight*weight*(3-2*weight)
            projected=(cos(target),sin(target))
        } else {
            returnError=nil
            projected=(basis.x/horizontal,-basis.z/horizontal)
        }
    }

    private mutating func carryPointer(up v:SIMD3<Double>,rate:SIMD3<Double>) {
        guard let basis=overTop ?? right else{return}
        let length=hypot(basis.x,basis.z)
        guard length>0.01 else{return}
        var c=basis.x/length,s = -basis.z/length
        // Signed distance from the top in the *carried* frame, so twisting
        // the wrist is not mistaken for pitching the tip past vertical.
        let side=v.z*c+v.x*s
        guard v.y>0 else{overTop=nil;return}
        guard overTop != nil || side<0 else{return}
        // A deep overshoot can leave V2 with the opposite right vector.
        // Return to gravity itself, on the near side of the same 55°–40°
        // range. Don't read the other vector halfway through its turn.
        if side>=0 && v.y<=0.8191520442889918 {
            guard v.y>0.6427876096865394 else{overTop=nil;return}
            let t=(0.8191520442889918-v.y)/(0.8191520442889918-0.6427876096865394)
            let heading=atan2(s,c)+atan2(rollSin*c-rollCos*s,rollCos*c+rollSin*s)*t*t*(3-2*t)
            c=cos(heading);s=sin(heading)
        }
        overTop=basis
        // A turn about room-up changes sign on the transverse sensor past
        // the top. Its shaft component still points the original way. Check
        // the ratio against gravity before correcting that turn. A sideways
        // sweep or a twist alone must not acquire a new movement component.
        var factor=1.0
        let across=rate.z*c+rate.x*s
        if side<0 && rate.y*across<0 {
            let a=abs(rate.y*side),b=abs(across*v.y)
            let match=min(a,b)/max(a,b)
            let weight=max(0,min(1,(match-0.22)/0.48))
            factor-=2*weight*weight*(3-2*weight)
        }
        pointerBasis=(c,s,factor)
    }
    func project(x:Double,y:Double,upwardAim:Bool,elevationGain:Bool,pointer:Bool=false)->(x:Double,y:Double) {
        if pointer,upwardAim,let b=pointerBasis {
            return ((x*b.c+y*b.s)*b.horizontal*(elevationGain ? yawScale:1),y*b.c-x*b.s)
        }
        let (c,s)=(upwardAim ? projected:nil) ?? (rollCos,rollSin)
        return ((x*c+y*s)*(elevationGain ? yawScale:1),y*c-x*s)
    }
}

struct WandAngularStream {
    private var lastX=0.0,lastY=0.0
    private var acceptsMotion=true
    private(set) var x=0.0,y=0.0
    mutating func reset(){lastX=0;lastY=0;x=0;y=0;acceptsMotion=true}
    // Ethan: lift the touch pad to reposition without moving the HUD selection.
    // Preserve its position and consume a fresh baseline on re-entry. — GPT-6.1 Sol
    mutating func suspend(){acceptsMotion=false}
    mutating func update(x rawX:Double,y rawY:Double,using filter:WandMotionFilter,horizontalGain:Double=1,allowsMotion:Bool=true)->(x:Double,y:Double) {
        if allowsMotion && acceptsMotion {
            let step=filter.projectSigned(x:(rawX-lastX)/horizontalGain,y:rawY-lastY)
            x+=step.x*horizontalGain;y+=step.y
        }
        lastX=rawX;lastY=rawY;acceptsMotion=allowsMotion
        return (x,y)
    }
}

/// Ordinary pointer conversion. `tuned` is the unchanged Puck filter: adaptive
/// 2–8 ms smoothing, 150 ms directional mean with a 250 ms intent gate, 0.2°
/// slack with recentring, and the slow-motion sensitivity curve. `direct` is
/// Ethan's Sense baseline (2026-10-29: "get rid of all the weird, hacky potential
/// noise rejection ... start off like scratch ... just the expected route"):
/// calibrated, orientation-projected gyro rate × time × the same gain, vertical
/// gain and explicit held LOW gain, keeping the subpixel remainder. Its only
/// additions are the ones measured or approved since: Ethan's approved ~8 ms
/// causal smoothing (temporarily bypassed for Sense pointer output) and a bounded step (see
/// `WandMotionFilter.directSmoothing`). Nothing is buffered, replayed or
/// predicted. Ethan removed early Sense drift/tiny-motion rejection, then
/// asked to restore the same stillness sensitivity at pointer output. Raw
/// angular input remains available to every gesture before that decision.
/// Both paths are measured in the same units.
enum WandPointerPath: String {
    case tuned, direct
    static func read(_ value: Any?, default fallback: WandPointerPath) -> WandPointerPath {
        (value as? String).flatMap(WandPointerPath.init(rawValue:)) ?? fallback
    }
}

/// Formerly post-click-only stillness. Ethan clarified that balanced hand
/// wobble must stay still before a click too, at the previous quiet sensitivity.
/// Keep all raw input for gestures; classify only pointer output using a
/// bounded 60 ms recent direction window. The short stop hold fits that bound
/// at 104 Hz; larger movement releases immediately. A short memory of turns
/// only decides how sure to be about a slow start. Never emit stored vectors,
/// sum them into a cursor jump or replay them on release. The one exception
/// Ethan approved is WandSlowAimRecovery, which has its own switch.
struct WandPostClickStillness {
    private(set) var active=false
    private(set) var coherentMotion=false
    private(set) var coherentDirection=false
    private(set) var continuingAim=false
    private(set) var aimDirection=(x:0.0,y:0.0)
    private var projectedAxis:(x:Double,y:Double)?
    // Ethan wants the full signed step along the aim line, even when a
    // larger sideways wobble masks it. Only suppress a component that
    // keeps cancelling. A real turn, including a diagonal, must pass.
    func aimedStep(x:Double,y:Double)->(Double,Double) {
        guard let axis=projectedAxis else{return (x,y)}
        let along=x*axis.x+y*axis.y
        return (axis.x*along,axis.y*along)
    }
    private func lineEvidence()->(progress:Bool,shake:Bool) {
        guard samples.count>=3,duration>0 else{return (false,false)}
        var a=0.0,b=0.0,travel=0.0,lateral=0.0,width=0.0,left=duration/2
        // One bend can cancel the previous sideways component once. Protect
        // corners and straight exits by requiring a wobble to come back again.
        var side=0,crossings=0
        for pt in samples where pt.dt>0 {
            let dx=pt.x*aimDirection.x+pt.y*aimDirection.y
            let dy=pt.y*aimDirection.x-pt.x*aimDirection.y
            if abs(dy)>1e-12 {
                let next=dy>0 ? 1:-1
                if side != 0 && side != next {crossings+=1}
                side=next
            }
            let fraction=min(1,max(0,left/pt.dt))
            a+=dx*fraction;b+=dx*(1-fraction);left-=pt.dt
            travel+=abs(dx);lateral+=dy;width+=abs(dy)
        }
        // Consistency, never a minimum speed. A balanced oscillation must
        // lose admission even if a fractional step survived the last turn.
        return (min(a,b)>0 && a+b>=0.35*travel,crossings>=2 && abs(lateral)<=0.40*width)
    }
    private var samples:[(x:Double,y:Double,dt:Double)]=[]
    private var duration=0.0
    private var quietFor=0.0
    // Ethan: "if I'm not like going in any specific direction, then our
    // confidence is lower ... it should be holding it still more likely."
    // A slow wander looks straight for 60 ms, so also remember how far the
    // hand went between its recent changes of direction. — Claude Opus 5.6
    private var clock=0.0
    private var heading:(x:Double,y:Double)?
    private var place=(x:0.0,y:0.0)
    private var strokeDistance=0.0
    private var previousRate:(x:Double,y:Double)?
    private var turns:[(at:Double,distance:Double,x:Double,y:Double)]=[]
    /// The same three turns in a second that need clearer evidence below.
    var wandering:Bool {turns.count>=3}
    /// A click does not steady the hand, so it keeps the wander memory.
    mutating func arm(){projectedAxis=nil;active=true;coherentMotion=false;coherentDirection=false;continuingAim=false;aimDirection=(0,0);quietFor=0;samples.removeAll(keepingCapacity:true);duration=0}
    mutating func reset(){arm();active=false;forgetWander()}
    private mutating func forgetWander(){clock=0;previousRate=nil;heading=nil;place=(0,0);strokeDistance=0;turns.removeAll(keepingCapacity:true)}
    /// `clear` is false only while the hand keeps changing direction. Three
    /// turns within a second count as wandering; an overshoot and its correction
    /// do not. Moving further than the recent wander, or keeping one direction
    /// steadily over the same short window, is clear again. `returned`: it is back where it was two
    /// strokes ago, so even a movement under way is going nowhere.
    private mutating func readIntention(x:Double,y:Double,dt:Double,sum:(x:Double,y:Double),net:Double,fastSpeed:Double)->(clear:Bool,returned:Bool) {
        // A quick move is always deliberate and starts afresh.
        if hypot(x,y)>=2*max(0.01,fastSpeed) {forgetWander();return (true,false)}
        defer {previousRate=(x,y)}
        clock+=dt;place.x+=x*dt;place.y+=y*dt
        while let first=turns.first, turns.count>64 || clock-first.at>1 {turns.removeFirst()}
        if net>=0.0005 {
            let now=(x:sum.x/net,y:sum.y/net)
            // About 40 degrees away from where this stroke began is a turn.
            if let old=heading, old.x*now.x+old.y*now.y<0.766 {
                turns.append((at:clock,distance:strokeDistance,x:place.x,y:place.y));heading=nil
            }
            let along=heading ?? now
            if heading==nil {heading=now;strokeDistance=0}
            strokeDistance+=max(0,(x*along.x+y*along.y)*dt)
        }
        guard turns.count>=3 else{return (true,false)}
        let wander=turns.reduce(0.0){max($0,$1.distance)}
        let returned=turns.dropLast(2).contains{hypot(place.x-$0.x,place.y-$0.y)<=wander*0.6}
        // A real slow correction can begin in the middle of a wobble.
        // Use only the existing window. A steady velocity counts at any
        // speed, even before the pointer leaves the recent wobble area.
        let span=max(duration,0.000001)
        let ax=sum.x/span,ay=sum.y/span
        var deviation=0.0
        for sample in samples {
            deviation+=hypot(sample.x-ax*sample.dt,sample.y-ay*sample.dt)
        }
        // A lone 30–50 ms reading cannot establish a steady speed by
        // itself. Compare its rate to the preceding report in that case.
        if samples.count<2,let last=previousRate {
            deviation=hypot(x-last.x,y-last.y)*dt
        }
        let steady=net>0 && deviation<=0.03*net
        return (steady || strokeDistance>wander*1.25,returned)
    }
    // Ethan can aim slowly left even while his thumb wobbles up and down.
    // Look along the recent direction rather than requiring the whole path
    // to be 98% straight. Both halves must independently make progress;
    // this path can only admit an existing reading, never invent a step.
    private func advancingHalves(net:Double,x:Double,y:Double)->Bool {
        var left=duration*0.5,a=0.0,b=0.0,side=0,crossings=0
        for point in samples where point.dt>0 {
            if left>0 {
                let weight=min(1,left/point.dt)
                a+=point.x*weight;b+=point.y*weight;left-=point.dt
            }
            let across=x*point.y-y*point.x
            if abs(across)>0.05*net*net*point.dt/duration {
                let next=across<0 ? -1:1
                if side != 0 && next != side {crossings+=1}
                side=next
            }
        }
        let first=(a*x+b*y)/net
        // Side-to-side shake can tip each half a different way, even as
        // both still make forward progress. A smooth arc crosses only once.
        return min(first,net-first)>=net*0.12 &&
            (crossings>=2 || a*(x-a)+b*(y-b)>=0.8*hypot(a,b)*hypot(x-a,y-b))
    }
    private func advances(net:Double,x:Double,y:Double,travel:Double,wander:Bool)->Bool {
        guard duration>=0.04, samples.count>=4, net>=max(0.0005,0.76*travel) else{return false}
        let ux=x/net,uy=y/net,mean=net/duration
        var seconds=0.0,first=0.0,backward=0.0,deviation=0.0
        var side=0, crossings=0
        for sample in samples {
            let along=ux*sample.x+uy*sample.y
            let across=ux*sample.y-uy*sample.x
            if abs(across)>0.05*mean*sample.dt {
                let next=across<0 ? -1:1
                if side != 0 && next != side {crossings+=1}
                side=next
            }
            if seconds<duration/2 {first+=along*min(1,(duration/2-seconds)/sample.dt)}
            seconds+=sample.dt
            backward+=max(0,-along)
            deviation+=abs(along-mean*sample.dt)
        }
        // Coming out of repeated returns to the centre needs stronger
        // evidence. Reject an arc or a ramp back through the same point.
        return crossings>=2 && min(first,net-first)>=0.27*net && backward<=0.05*net &&
            deviation<=(wander ? 0.10:0.42)*net
    }
    mutating func permits(x:Double,y:Double,seconds:Double,fastSpeed:Double,version:Int=0)->Bool {
        // V5 freezes build 304. Only latest (0 or unknown) opts into later refinements.
        let revision=(1...5).contains(version) ? version:6
        // Evidence uses the report's full elapsed time, even when pointer
        // displacement is capped separately. Counting a50ms report as25ms
        // would make the approved60ms tiny-restart window take100ms.
        let dt=min(0.050,max(0,seconds))
        quietFor+=dt
        samples.append((x*dt,y*dt,dt));duration+=dt
        // At 416 Hz the old 16 samples expired before the 40 ms test.
        // Evict complete old reports as before so a change of direction
        // never waits for a partial old sample to roll out of the window.
        while samples.count>1 && (samples.count>64 || duration>0.060) {
            duration-=samples.removeFirst().dt
        }
        var sx=0.0,sy=0.0,travel=0.0
        for point in samples {sx+=point.x;sy+=point.y;travel+=hypot(point.x,point.y)}
        let net=hypot(sx,sy)
        // A tiny subpixel distance floor ignores rounding residue at the saved
        // zero. Consistent slow movement and gentle curves pass; reversals in
        // random tremor cancel. This also recognises rest before the first click.
        let coherent=net>=0.0005 && net>=travel*0.98
        // Wandering needs clearer direction to START. An aim that is getting
        // somewhere keeps its confidence, so it does not freeze part-way.
        let intention=revision==1 ? (clear:true,returned:false):readIntention(x:x,y:y,dt:dt,sum:(sx,sy),net:net,fastSpeed:fastSpeed)
        let directed=intention.clear || (continuingAim && !intention.returned)
        coherentDirection=coherent && directed
        coherentMotion=coherentDirection && duration>=0.040
        // Ethan liked the original stop. Require the same 98% straight
        // start but allow small wiggles AFTER it, for the pointer only.
        // The click classifier keeps its own stricter evidence. No waiting
        // for future samples or replay of motion discarded at rest.
        let drift = revision>=4 && !coherentMotion && !intention.returned &&
            advances(net:net,x:sx,y:sy,travel:travel,wander:!directed)
        let started = (coherentMotion || drift) && (!active || quietFor>=0.040)
        // Ethan: "if I'm moving it slowly to the left ... continuously".
        // Remember only the direction of a confident stroke. Even at low
        // speed, give the next tiny step its full signed distance while the
        // same 60 ms of travel still makes clear progress along that line.
        // This cannot start movement. Never extrapolate, wait, or replay.
        let along=sx*aimDirection.x+sy*aimDirection.y
        // Once aim is established, distance already covered matters more
        // than perfectly even speed. A slow curve and cross-axis jitter
        // both fail the startup test. Keep the actual signed steps as long
        // as net travel still advances, with no look-ahead, synthetic tail,
        // direction lock or replay of earlier suppressed movement.
        // Net distance alone also looks convincing on a short piece of a
        // circular tremor. Require the first and second half to carry the
        // hand in roughly the same direction. This lets a slow, uneven aim
        // curve naturally but re-arms rest when the hand begins looping.
        let progressing = revision>=5 && !intention.returned && net>=0.0005 &&
            (net>=travel*0.62 || (along>=travel*0.33 && along>=net*0.60)) &&
            advancingHalves(net:net,x:sx,y:sy)
        let headingOK=revision>=2 && along>=travel*(revision<4 ? 0.78:0.72) && along>=net*0.90
        let line=revision==6 && continuingAim && !intention.returned ? lineEvidence():(progress:false,shake:false)
        let followsLine=line.progress && along>0 && (line.shake || along>=0.8*net)
        projectedAxis = followsLine && line.shake && hypot(x,y)<max(0.01,fastSpeed) ? aimDirection:nil
        let following=continuingAim && (followsLine || progressing || ((directed || drift) && net>=0.0005 &&
            (net>=travel*0.94 || headingOK)))
        // Crossing the quiet speed is still the same stroke. One side of a
        // wobble can look straight for a moment. Let those readings steer
        // only the confidence check over its existing 60 ms window. Output
        // always uses the current motion, with no wait or extra distance.
        continuingAim=(started || following) && (revision>=3 || hypot(x,y)<max(0.01,fastSpeed))
        if revision<3 {
            if continuingAim && (started || net>=travel*0.94) {aimDirection=(sx/net,sy/net)}
        } else if started && !following {
            aimDirection=(sx/net,sy/net)
        } else if following && projectedAxis==nil && net>0 && net>=travel*(revision<5 ? 0.94:0.62) {
            let share=1-exp(-dt/0.060)
            let ax=aimDirection.x+share*(sx/net-aimDirection.x)
            let ay=aimDirection.y+share*(sy/net-aimDirection.y)
            let size=hypot(ax,ay)
            if size>0 {aimDirection=(ax/size,ay/size)}
        }
        if !continuingAim {aimDirection=(0,0)}
        // Keep the original quiet-speed value, not a new global low-speed
        // cutoff. Coherent tiny motion passes; low-speed direction scatter
        // becomes a rest even before the first click. Only past readings are
        // classified here; no pointer positions are saved or replayed.
        if hypot(x,y)>=max(0.01,fastSpeed) {active=false;return true}
        if active && quietFor<0.040 && quietFor+dt<=0.060 {coherentMotion=false;return false}
        if coherent && directed {active=false;return true}
        if duration>=0.040 || active {
            if !active {quietFor=0}
            active=true;coherentMotion=false;return false
        }
        return true
    }
}

/// Ethan wants Pointer filtering to feel very subtle. Follow the line of
/// movement, damping small deviations across it. A real turn starts a fresh
/// line immediately. Shorter response than the old 2–8 ms Puck filter at
/// every speed. No dead zone, buffer or later replay of a discarded step.
/// Direction model by Claude Opus 5.6. Sense timing by GPT-6.3 Astra.
struct WandAimSteadying {
    static let seconds=0.006
    /// cos 20° and cos 45°: full steadying within the first, none past the second.
    static let sameLine=0.94,turn=0.707
    private var line:(x:Double,y:Double)?
    mutating func reset(){line=nil}
    /// `fade` is 0 for slow movement and 1 for fast, which needs no help.
    mutating func apply(x:Double,y:Double,seconds:Double,fade:Double)->(x:Double,y:Double) {
        let speed=hypot(x,y)
        guard speed>0 else{line=nil;return (x,y)}
        let now=(x:x/speed,y:y/speed)
        guard let old=line else{line=now;return (x,y)}
        let agreement=now.x*old.x+now.y*old.y
        guard agreement>Self.turn else{line=now;return (x,y)}
        let share=1-exp(-seconds/(Self.seconds-0.005*fade))
        let ax=old.x+share*(now.x-old.x),ay=old.y+share*(now.y-old.y),size=hypot(ax,ay)
        let next=(x:ax/size,y:ay/size)
        line=next
        let u=min(1,(agreement-Self.turn)/(Self.sameLine-Self.turn))
        let strength=u*u*(3-2*u)*(1-fade),along=x*next.x+y*next.y
        return (x+strength*(next.x*along-x),y+strength*(next.y*along-y))
    }
}

/// Ethan, on slow aiming: "catch up what was missed in that direction in
/// hindsight now that we know it's confident ... they were probably trying to
/// move it before". Holding still detection hides the first moments of a slow
/// start. Once it is sure of the direction, give that small distance back.
/// It never arrives as a jump: each real step forward grows by up to half
/// until the distance is repaid. If the hand stops or turns, or a quarter of a
/// second passes, the rest is forgotten. Nothing is ever sent on its own.
/// — Claude Opus 5.6
struct WandSlowAimRecovery {
    /// Seconds. Only movement hidden this recently belongs to this start.
    static let memory=0.12
    /// Seconds after the start in which the distance may still be repaid.
    static let repayment=0.25
    /// Filter units a second. Slower than this is drift, the same floor the
    /// tuned path uses for intent. Drift is neither repaid nor sped up.
    static let aiming=0.45
    /// cos 40° and tan 40°, the turn that ends a stroke in the stillness check.
    static let sameWay=0.766,sideways=0.84
    /// The most a step can grow by, and the most one start can repay in points.
    static let boost=0.5,limit=8.0
    private var recent:[(x:Double,y:Double,rateX:Double,rateY:Double,seconds:Double,hidden:Bool)]=[]
    private var span=0.0
    private var line:(x:Double,y:Double)?
    private var owed=0.0,age=0.0
    mutating func reset(){recent.removeAll(keepingCapacity:true);span=0;line=nil;owed=0;age=0}
    /// A slow reading before the direction is certain. `x` and `y` are its
    /// step in points, before the vertical gain and the axis signs. A step the
    /// pointer already took only shows that the movement was unbroken.
    mutating func remember(x:Double,y:Double,rateX:Double,rateY:Double,seconds:Double,hidden:Bool) {
        if line != nil {reset()}
        recent.append((x:x,y:y,rateX:rateX,rateY:rateY,seconds:seconds,hidden:hidden));span+=seconds
        while span>Self.memory,!recent.isEmpty {span-=recent.removeFirst().seconds}
    }
    /// Work back from the start while the hand was already going this way.
    /// Sideways wobble cancels and is never repaid. If the hidden movement was
    /// really heading somewhere else, there is nothing to give back.
    private mutating func begin(_ aim:(x:Double,y:Double)) {
        var ahead=0.0,across=0.0
        for step in recent.reversed() {
            guard step.rateX*aim.x+step.rateY*aim.y>=Self.aiming else{break}
            guard step.hidden else{continue}
            ahead+=step.x*aim.x+step.y*aim.y
            across+=step.y*aim.x-step.x*aim.y
        }
        reset()
        line=aim
        if ahead>0 && abs(across)<=Self.sideways*ahead {owed=min(Self.limit,ahead)}
    }
    /// The extra distance for a step the pointer is taking now, in the same
    /// units as that step. Zero unless the hand is really moving this way.
    mutating func extra(x:Double,y:Double,rateX:Double,rateY:Double,seconds:Double,aim:(x:Double,y:Double))->(x:Double,y:Double) {
        if line==nil {begin(aim)}
        guard let way=line,owed>0 else{return (0,0)}
        age+=seconds
        let ahead=rateX*way.x+rateY*way.y
        guard age<=Self.repayment,ahead>0,aim.x*way.x+aim.y*way.y>=Self.sameWay else{owed=0;return (0,0)}
        guard ahead>=Self.aiming,ahead>=Self.sameWay*hypot(rateX,rateY) else{return (0,0)}
        let amount=min(owed,Self.boost*max(0,x*way.x+y*way.y))
        owed-=amount
        return (way.x*amount,way.y*amount)
    }
}

/// Ethan: "not in only the same direction we first started moving in ... I can
/// move it around slowly, like up, down ... without like abrupt angle changes
/// ... Because that indicates intention". So judge the path, not one direction.
/// A circle, an S or a U keeps flowing however far it bends. Two things are
/// not aiming: doubling back three times in about a second, and spinning round
/// faster than a hand draws a slow curve. A small shake on top of a real
/// movement is neither, because it never undoes much of the progress.
/// This only describes the shape. It holds no pointer distance.
/// — Claude Opus 5.6
struct WandAimPath {
    /// Radians a second. A one second circle is 6.3 and a tremor loop over 9.
    private static let spin=7.5
    // The way the path is going now. It bends with the movement, and stays put
    // while the hand moves against it, so doubling back can be measured.
    private var way:(x:Double,y:Double)?
    private var forward=0.0,back=0.0,reach=0.0,clock=0.0
    private var turns:[(at:Double,distance:Double)]=[]
    // The averaged movement, how far it has turned, and how much there was.
    private var slowX=0.0,slowY=0.0,swing=0.0,weight=0.0
    var aimless:Bool {turns.count>=3 || abs(swing)>Self.spin*weight}
    // A tiny stroke can turn around to correct an overshoot. Two returns
    // within this window look like a slow sway. — GPT-6.3 Astra
    var repeatedReturn:Bool {turns.count>=2}
    mutating func reset() {
        way=nil;forward=0;back=0;reach=0;clock=0;turns.removeAll(keepingCapacity:true)
        slowX=0;slowY=0;swing=0;weight=0
    }
    mutating func observe(x:Double,y:Double,seconds:Double,quick:Bool) {
        // A quick move is always deliberate and starts afresh.
        if quick {reset();return}
        clock+=seconds
        while let first=turns.first,clock-first.at>1.1 {turns.removeFirst()}
        // Shake swings the average both ways and cancels. A loop keeps going.
        let keep=exp(-seconds/0.06),fade=exp(-seconds/0.25)
        let nextX=slowX*keep+x*seconds,nextY=slowY*keep+y*seconds,size=hypot(nextX,nextY)
        let bend=size>0 ? (slowX*nextY-slowY*nextX)/size:0
        swing=swing*fade+bend;weight=weight*fade+size*seconds
        slowX=nextX;slowY=nextY
        forward*=exp(-seconds/0.3)
        let speed=hypot(x,y)
        guard speed>0 else{return}
        let now=(x:x/speed,y:y/speed)
        guard let old=way else{way=now;return}
        let along=(x*old.x+y*old.y)*seconds
        // The first sample can be vertical noise while the next stroke is
        // horizontal. A perpendicular step has no forward or backward share.
        // Align with a sustained new axis rather than staying blind to it.
        if abs(along)<0.12*speed*seconds, size>0.00055,
           abs(nextX*old.x+nextY*old.y)<0.45*size {
            way=(nextX/size,nextY/size);back=0;forward=size;reach=size
            return
        }
        if along>0 {
            forward+=along;back=max(0,back-along);reach=max(reach,forward)
            let share=1-exp(-seconds/0.08)
            let ax=old.x+share*(now.x-old.x),ay=old.y+share*(now.y-old.y),length=hypot(ax,ay)
            if length>0 {way=(ax/length,ay/length)}
        } else {back-=along}
        if back>=max(0.001,0.35*forward) {
            turns.append((at:clock,distance:reach))
            forward=back;reach=back;back=0;way=now
        } else if !turns.isEmpty,forward>1.5*turns.reduce(0.0,{max($0,$1.distance)}) {
            // It has gone well beyond the shake, so it is getting somewhere.
            turns.removeAll(keepingCapacity:true)
        }
    }
}

/// Ethan wants distance to count even at a crawl. Keep signed travel over
/// roughly the current 60 ms of aim so the direction can bend. A lone bump
/// or a shake must never buy the next step. This only recognises movement,
/// it never contributes distance to pointer output. — GPT-6.3 Astra
private struct WandFineTravel {
    private var dx=0.0,dy=0.0,path=0.0,peak=0.0
    mutating func advances(x:Double,y:Double,seconds:Double,minimum:Double)->Bool {
        let length=hypot(x,y)*seconds
        guard length>0 else {self=Self();return false}
        if dx*x+dy*y<0 {self=Self()}
        let fade=exp(-seconds/0.060)
        dx=fade*dx+x*seconds;dy=fade*dy+y*seconds
        path=fade*path+length;peak=max(fade*peak,length)
        let net=hypot(dx,dy)
        return net>=minimum && net>=0.92*path && peak<=0.28*net
    }
}

/// Ethan wants it "harder to stop" when fine aiming. Opening and keeping
/// the gate open are different decisions. Work only with amounts of motion
/// and noise, never the angle to an earlier heading. The short averages
/// measure evidence only. No filtered or withheld movement is sent later.
/// — GPT-6.3 Astra
private struct WandFineMotion {
    private var moving=false, quiet=0.0, noise=0.0
    private var previous:(x:Double,y:Double)?
    private var energy=0.0, peak=0.0, samples=0
    private var recentX=0.0, recentY=0.0, travel=0.0, restless=0.0

    mutating func admits(x:Double,y:Double,seconds dt:Double,
                         fast:Double,confident:Bool,shaking:Bool)->Bool {
        let speed=hypot(x,y)
        // Neighbouring readings that cancel are evidence of noise. Do not
        // let a single bump count as two observations on its way back to rest.
        let prior=previous
        previous=(x,y)
        let signal=prior.map { min(speed,hypot(x+$0.x,y+$0.y)*0.5) } ?? 0
        let keep=exp(-dt/0.025),amount=signal*dt
        energy=energy*keep+amount
        peak=max(peak*keep,amount)
        samples=signal>0 ? min(samples+1,4):0
        // Keep a scalar measure of how much a sustained tremor cancels
        // itself. A momentary reversal while lining up a target is fine.
        let stronger=signal>max(0.005,2*travel/0.08)
        let fade=exp(-dt/0.08)
        recentX=recentX*fade+x*dt;recentY=recentY*fade+y*dt
        travel=travel*fade+speed*dt
        let balanced=hypot(recentX,recentY)<0.42*travel
        restless=balanced ? min(0.16,restless+dt) : max(0,restless-0.5*dt)
        if stronger {restless=0}
        let enter=max(0.005,2.2*noise)
        let continuing=signal>=max(0.002,0.33*enter) && restless<0.090
        if confident || speed>=fast*2 {
            moving=true;quiet=0;restless=0
        } else if moving {
            quiet=continuing ? 0:quiet+dt
            if quiet>=0.037 || restless>=0.090 || shaking {
                moving=false;energy=0;peak=0;samples=0
            }
        } else {
            if signal<enter || restless>=0.090 {
                noise+=(min(0.035,signal)-noise)*(1-exp(-dt/0.18))
            }
            // A sudden, brisk oscillation can outrun the quiet threshold.
            // Check the rate of change at take-off, never a desired bearing.
            let jump=prior.map{hypot(x-$0.x,y-$0.y)} ?? speed
            let settled=jump<=max(0.0001,speed*dt*14)
            if settled && signal>=enter && samples>=2 && energy>=0.000115 &&
               peak<=0.64*energy && !shaking && restless<0.045 {
                moving=true;quiet=0
            }
        }
        return moving && (speed<fast || confident)
    }
}

/// Ethan tried slow aim recovery and wanted it off, with "another feature flag
/// that actually is what I want". So this never gives distance back later. It
/// lets the real current step through when the hand is clearly aiming, sooner
/// than holding still detection can be sure of it:
/// - A turn straight after slow aiming keeps moving while the new direction
///   settles, so easing back onto a target doesn't stick for 60 ms.
/// - A small movement that stands out from the hand's own recent shake starts
///   after about 25 ms.
/// It only answers yes or no for this reading. It stores no pointer distance,
/// steers nothing and waits for nothing. Clicks and rest keep their own
/// evidence. `admits` is V1: three turns of 40 degrees in a second count as a
/// wander, and it steps aside, even partway round a slow curve. `follows` is
/// the path check from V2. V3 also counts tiny coherent travel.
/// — Claude Opus 5.6; GPT-6.3 Astra
struct WandFreeAim {
    /// Seconds of movement that must agree before it counts as a new aim.
    private static let glance=0.023
    /// The longest a turn may continue on the strength of the aim before it.
    private static let carry=0.06
    /// Filter units a second. Slower starts wait for the usual evidence.
    private static let aiming=0.25
    // A fine adjustment may be only a single point. Test its direction
    // against recent shake before the last fraction of the point is lost.
    private static let finePace=0.035
    private var recent:[(x:Double,y:Double,seconds:Double,aimed:Bool)]=[]
    private var span=0.0
    // Mean squared speed of the hand while it is not aiming. It learns only
    // from readings that have left `recent`, so a start can't hide itself.
    private var shake=0.0,watched=0.0
    private var aimedFor=0.0,trust=0.0
    private var leading=false,netX=0.0,netY=0.0,path=0.0
    // Latest only: the shape of the path, the usual speed of this aim, how long
    // it has led without the stillness check, and a curve at a brisker speed.
    private var shape=WandAimPath()
    private var travel=WandFineTravel()
    private var motion=WandFineMotion()
    mutating func moving(x:Double,y:Double,seconds:Double,fastSpeed:Double,confident:Bool)->Bool {
        let fast=max(0.01,fastSpeed)
        shape.observe(x:x,y:y,seconds:seconds,quick:hypot(x,y)>=2*fast)
        return motion.admits(x:x,y:y,seconds:seconds,fast:fast,confident:confident,shaking:shape.aimless)
    }
    private var aimPace=0.0,leadFor=0.0,cruising=false
    mutating func reset() {
        recent.removeAll(keepingCapacity:true);span=0;shake=0;watched=0
        aimedFor=0;trust=0;leading=false;netX=0;netY=0;path=0
        shape.reset();motion=WandFineMotion();aimPace=0;leadFor=0;cruising=false;travel=WandFineTravel()
    }
    private mutating func learn(_ speed:Double,seconds:Double) {
        watched+=seconds
        shake+=(speed*speed-shake)*max(1-exp(-seconds/0.25),seconds/watched)
    }
    /// The last few readings, if they agree on a direction and are still going
    /// that way. One reading can't supply most of it: a knock is not an aim.
    private func freshRun(x:Double,y:Double)->(x:Double,y:Double,path:Double,pace:Double)? {
        guard recent.count>=3,span>=Self.glance else{return nil}
        var sx=0.0,sy=0.0,travel=0.0,largest=0.0
        for step in recent {
            let length=hypot(step.x,step.y)
            sx+=step.x;sy+=step.y;travel+=length;largest=max(largest,length)
        }
        let net=hypot(sx,sy)
        guard net>=0.8*travel,largest<=0.55*travel,x*sx+y*sy>=0.5*net*net/span else{return nil}
        return (sx,sy,travel,net/span)
    }
    private mutating func watch(x:Double,y:Double,speed:Double,seconds:Double,aimed:Bool) {
        recent.append((x:x*seconds,y:y*seconds,seconds:seconds,aimed:aimed));span+=seconds
        while recent.count>3 && span-recent[0].seconds>=Self.glance {
            let old=recent.removeFirst();span-=old.seconds
            if !old.aimed {learn(hypot(old.x,old.y)/old.seconds,seconds:old.seconds)}
        }
        let fade=exp(-seconds/0.06)
        netX=netX*fade+x*seconds;netY=netY*fade+y*seconds;path=path*fade+speed*seconds
    }
    /// A small circular tremor can also outrun a quiet hand.
    /// Demand a straight start for early entry only. Once aiming
    /// is clear, a turn need not follow that line. — GPT-6.3 Astra
    private func standsOut(_ run:(x:Double,y:Double,path:Double,pace:Double),times:Double)->Bool {
        watched>=0.15 && run.pace>=times*shake.squareRoot() &&
            recent.allSatisfy {
                let along=$0.x*run.x+$0.y*run.y
                // Within about ten degrees either way. This distinguishes
                // a straight start from the first arc of a small tremor.
                return along >= 0.2*run.pace*run.path*$0.seconds &&
                    abs($0.x*run.y-$0.y*run.x) <= 0.176*along
            }
    }
    private mutating func earn(speed:Double,seconds:Double) {
        // A brief moment of confidence earns only a brief turn.
        aimedFor=min(2*Self.carry,aimedFor+seconds);trust=0.5*aimedFor
        aimPace+=(speed-aimPace)*(1-exp(-seconds/0.15))
    }
    /// Latest. `confident` comes from the stillness check for the same reading.
    /// This can only add to its answer, and only this reading's own step.
    mutating func follows(x:Double,y:Double,seconds:Double,fastSpeed:Double,confident:Bool,
                          slowStep:(x:Double,y:Double)?=nil)->Bool {
        guard seconds>0 else{return false}
        let limit=max(0.01,fastSpeed)
        let speed=hypot(x,y),fast=speed>=limit
        shape.observe(x:x,y:y,seconds:seconds,quick:speed>=2*limit)
        let aimless=shape.aimless,aimed=confident && !aimless
        // Use the actual steps. A single spike leaves a smooth tail that
        // could otherwise appear to be several independent contributions.
        let progressing:Bool
        if let step=slowStep,hypot(step.x,step.y)<Self.finePace {
            progressing=travel.advances(x:step.x,y:step.y,seconds:seconds,minimum:0.00028) && !aimless && !shape.repeatedReturn
        } else {travel=WandFineTravel();progressing=false}
        watch(x:x,y:y,speed:speed,seconds:seconds,aimed:aimed || fast)
        // How much of the last 60 ms or so went the same way, bends included.
        let onward=path>0 ? hypot(netX,netY)/path:0
        if fast {
            // Just above the quiet speed a curve could still fade to nothing
            // when the stillness check let go. Keep a movement that is already
            // under way. Recoil runs against it, so it earns nothing here.
            cruising=(aimed || cruising || leading) && !aimless && onward>=0.8
            aimPace+=(speed-aimPace)*(1-exp(-seconds/0.15))
            aimedFor=0;leading=false;trust=cruising ? 0.5*Self.carry:0
            return cruising
        }
        cruising=false
        if aimed {
            earn(speed:speed,seconds:seconds);leading=false
            return true
        }
        if aimless {trust=0;leading=false}
        let carried=trust>0
        trust=max(0,trust-seconds)
        if trust==0 {aimedFor=0}
        if leading {
            // Shake cancels itself out and a stopped hand fades away.
            leading=onward>=0.6 && path>=0.3*max(Self.finePace,aimPace)*0.06
            leadFor+=seconds
            // Longer than one swing of a tremor, so it has earned a turn too.
            // A hand coming to rest earns nothing more.
            if leading && leadFor>=0.08 && onward>=0.8 && speed>=0.4*aimPace {
                earn(speed:speed,seconds:seconds)
            }
        } else if let run=freshRun(x:x,y:y) {
            // Carry on at anything like the speed of this aim. What is left of
            // the hand after it stops is slower than that.
            let bends=carried && run.pace>=max(Self.finePace,0.4*aimPace)
            let starts=run.pace>=Self.aiming && standsOut(run,times:3)
            let tiny = !aimless && run.pace>=Self.finePace && run.pace<Self.aiming && standsOut(run,times:1.4)
            if bends || starts || tiny {
                leading=true;leadFor=0;netX=run.x;netY=run.y;path=run.path
                // The shake before a clear start says nothing about its path.
                // A small return can be one half of a tremor. Keep the
                // previous turns until this stroke has outgrown them.
                if starts && !bends {shape.reset()}
            }
        }
        return leading || carried || progressing
    }
    /// V1. `confident` and `wandering` come from the stillness check for the
    /// same reading. This can only add to its answer.
    mutating func admits(x:Double,y:Double,seconds:Double,fastSpeed:Double,confident:Bool,wandering:Bool)->Bool {
        guard seconds>0 else{return false}
        let speed=hypot(x,y),fast=speed>=max(0.01,fastSpeed)
        let aimed=confident && !wandering
        watch(x:x,y:y,speed:speed,seconds:seconds,aimed:aimed || fast)
        // A quick move already passes, and its recoil hasn't earned a turn.
        if fast || wandering {aimedFor=0;trust=0;leading=false;return false}
        if aimed {
            // A brief moment of confidence earns only a brief turn.
            aimedFor=min(2*Self.carry,aimedFor+seconds);trust=0.5*aimedFor;leading=false
            return true
        }
        let carried=trust>0
        trust=max(0,trust-seconds)
        if trust==0 {aimedFor=0}
        if leading {
            // Shake cancels itself out and a stopped hand fades away.
            leading=hypot(netX,netY)>=0.5*path && path>=0.3*Self.aiming*0.06
        } else if let run=freshRun(x:x,y:y),run.pace>=Self.aiming {
            if carried || standsOut(run,times:2.5) {
                leading=true;netX=run.x;netY=run.y;path=run.path
            }
        }
        return leading || carried
    }
}

/// Ethan: "Drop it more aggressively ... Because starting movement is fine.
/// There's no accuracy. But stopping a movement is probably pointer related."
/// So a quick movement that is now slowing down gives up its extra speed sooner
/// than the Speed response would on its own, by half at the most. It answers
/// with a share of this reading's own step. There is no wait, no tail and
/// nothing to replay. What it must leave alone:
/// - Setting off, speeding up and any steady speed. The share is exactly 1
///   until the hand is well below the speed it recently carried.
/// - Broad travel. Full speed stays full. The share eases in below it, so the
///   gain never steps.
/// - Slow aiming and small corrections. Only a real sweep counts. A knock is
///   too short to matter and a shake cancels itself out.
/// - Picking up again. Speeding up gives the usual speed back straight away.
/// It reads speed alone, so every direction feels the same.
/// — Claude Opus 5.6
struct WandLandingAim {
    /// The most it can take away from the Speed response.
    static let depth=0.5
    /// Seconds. How long a sweep still counts as the one now landing. Crawling
    /// on towards something is back at its usual speed soon after.
    static let memory=0.5
    /// Seconds of movement that must agree before it counts as a sweep.
    static let carry=0.1
    /// Filter units a second. Speeding up again by this much, or by half again
    /// from a faster low, ends the landing.
    static let pickUp=2.0
    private var meanX=0.0,meanY=0.0,peak=0.0,low=0.0
    mutating func reset(){meanX=0;meanY=0;peak=0;low=0}
    private static func ease(_ value:Double)->Double {
        let u=max(0,min(1,value))
        return u*u*(3-2*u)
    }
    /// `blend` is where the Speed response already sits, 0 slow to 1 broad.
    /// `broad` is the speed at which it reaches full.
    mutating func share(x:Double,y:Double,seconds:Double,blend:Double,broad:Double,
                        currentX:Double,currentY:Double)->Double {
        // A tiny correction after stopping or turning across the target is a
        // fresh start. The slower evidence vector can still point straight on
        // for several reports. Leave already accepted fractions alone.
        let along=currentX*meanX+currentY*meanY
        if (currentX==0 && currentY==0) || (along<=0 && (meanX != 0 || meanY != 0)) {
            reset()
            return 1
        }
        let speed=hypot(x,y),follow=1-exp(-seconds/Self.carry)
        meanX+=follow*(x-meanX);meanY+=follow*(y-meanY)
        let carried=hypot(meanX,meanY)
        peak=max(carried,peak*exp(-seconds/Self.memory))
        guard speed<peak,broad>0 else{low=speed;return 1}
        low=min(low,speed)
        let climb=(speed-low)/max(Self.pickUp,0.5*low)
        guard climb<1 else{
            // A new movement. The old sweep must not make it feel heavy.
            if carried>speed {meanX*=speed/carried;meanY*=speed/carried}
            peak=min(carried,speed);low=speed
            return 1
        }
        let slowed=Self.ease((1-speed/peak-0.2)/0.4)
        let sweep=Self.ease((peak/broad-0.45)/0.65)
        return 1-Self.depth*slowed*sweep*(1-Self.ease(climb))*(1-Self.ease(blend))
    }
}

/// Ethan's repeat-click protection is optional. The switch can start a
/// selection and still be a short second tap. Claim the click immediately,
/// but ignore hand bumps until the tap ends or the hand moves far enough.
/// Real scrolls and independently recognised drags never enter this path.
struct WandTapGuard:Equatable {
    // Ethan wants the pointer back after 200 ms. The remaining 100 ms
    // still count towards a double or triple click if the aim stays put.
    static func afterRelease(version:Int) -> Double {
        version == 2 || version == 3 ? WandTripleClick.window : 0.20
    }
    let anchor:Double
    let repeating:Bool
    struct Displacement {
        private var anchor:Double?,dx=0.0,dy=0.0,largest=0.0,escaped=false
        // A second press can be the start of a very small selection. Look
        // for continuous progress, including when it starts after a bump.
        // No timer, no speed escape and no replay of the protected travel.
        private var runX=0.0,runY=0.0,path=0.0,peak=0.0
        private var precise=WandFineTravel()
        mutating func forgetFineTravel() {precise=WandFineTravel()}
        private mutating func fineDrag(_ a:Double,_ b:Double,seconds:Double,distanceAim:Bool)->Bool {
            let step=hypot(a,b)
            if step>0.10 || a*runX+b*runY < 0 {
                runX=0;runY=0;path=0;peak=0
            }
            // Only below the pace at which 0.18 degrees could be reached
            // before a tap ends. The faster click and drag rules stay intact.
            if distanceAim && step*WandTripleClick.tapSeconds<0.18*seconds {
                if precise.advances(x:a/seconds,y:b/seconds,seconds:seconds,minimum:0.0008) {return true}
            } else {forgetFineTravel()}
            // One abrupt kick must not count as a head start.
            guard step<=0.10 else{return false}
            runX+=a;runY+=b;path+=step;peak=max(peak,step)
            let net=hypot(runX,runY)
            return net>=0.18 && net>=path*0.86 && peak<=net*0.26
        }
        mutating func blocks(_ state:WandTapGuard?,x:Double,y:Double,dt:Double,version:Int=0,distanceAim:Bool=false)->Bool {
            guard let state else { self=Self();return false }
            if anchor != state.anchor {self=Self();anchor=state.anchor}
            if escaped {return false}
            // Net angular travel, not speed or total path length. Alternating
            // shake cancels. One spike alone cannot supply the whole distance.
            let a=x*dt,b=y*dt
            dx+=a;dy+=b;largest=max(largest,hypot(a,b))
            let reach=hypot(dx,dy)
            // The release-bump test can span just over seven degrees.
            // A press already owns selection, so a smaller reach is enough.
            let distance=state.repeating ? 2.4:8.0
            if version==1 {return true}
            escaped=(version != 2 && state.repeating && fineDrag(a,b,seconds:dt,distanceAim:distanceAim)) ||
                (reach>=distance && reach-largest>=distance*0.5)
            return !escaped
        }
    }
}

final class WandMotionFilter {
    // Ethan's Switch App sensitivity means normal mouse HIGH, even while
    // The HUD button is held. Share the unrounded calculation; the mouse button alone owns LOW.
    // stopX/stopY: the tuned filter's counts, used only to decide stop-to-click
    // (dwell) and screenshot settling, so a direct pointer cannot disable or
    // flood those clicks with tremor- or bias-level counts. Equal to x/y when tuned.
    /// `resting`: the direct path's continuous stillness gate held this reading
    /// (balanced wobble or the post-click hold). Click evidence only.
    struct Result {let x:Int,y:Int;let intent:Bool;let angularX:Double,angularY:Double;let highX:Double;var stopX=0,stopY=0;var highY=0.0;var quietForClick=false;var fineMoving=false;var resting=false;var pointerShare=1.0}
    var path:WandPointerPath = .tuned { didSet { if path != oldValue { resetGapCounts() } } }
    // Ethan's temporary no-smoothing comparison affects pointer output only.
    // Keep click/stillness evidence and held-scroll/HUD rates on their existing path.
    var hasButtonJoltGuard = true
    var hasDirectPointerSmoothing = true
    var hasPointerAcceleration = true
    /// ON retains sub-unit cursor travel; OFF truncates each current step.
    /// Switching cannot release a remainder from the previous choice.
    var hasFractionalPointer = true {
        didSet {if oldValue != hasFractionalPointer {directX=0;directY=0}}
    }
    var hasLongGapProtection = true { didSet { if oldValue != hasLongGapProtection { resetGapCounts() } } }
    var maximumPointerStep = WandMotionFilter.directMaxStep { didSet { if oldValue != maximumPointerStep { resetGapCounts() } } }

    // Ethan's “how often is it triggering?” Count at the actual limit, never
    // from Bluetooth arrival spacing or the Debug refresh rate. These are
    // input intervals, not promises that a cursor event reached the screen.
    private var intervals=0,overLimit=0,lastOver=0,largest=0,lastInterval=0
    func resetGapCounts() { intervals=0;overLimit=0;lastOver=0;largest=0;lastInterval=0 }
    var gapCounts:[String:Int] {
        ["total":intervals,"over":overLimit,"limited":hasLongGapProtection ? overLimit:0,
         "longestUs":largest,"lastOverUs":lastOver,"lastUs":lastInterval,
         "limitUs":Int((maximumPointerStep*1_000_000).rounded())]
    }
    // Reversible output-only trial: keep stillness evidence for gestures/clicks.
    // Written by GPT-6.1 Sol.
    var hasDirectPointerStillnessRejection = true
    private var directX=0.0,directY=0.0,smoothX=0.0,smoothY=0.0
    private var postClickStillness=WandPostClickStillness()
    var restingAfterClick:Bool {postClickStillness.active}
    var hasSenseFiltering=false
    // Keep one owner for the active filter. Changing the version cannot release a stored step.
    var filteringVersion=0 {didSet {if oldValue != filteringVersion {reset()}}}
    var stillnessVersion=0 {didSet {if oldValue != stillnessVersion {reset()}}}
    private var steadying=WandAimSteadying()
    /// Needs Holding still detection on its latest version. Switching it
    /// forgets everything, so neither choice can release an old step.
    var hasSlowAimRecovery=false {didSet {if oldValue != hasSlowAimRecovery {reset()}}}
    private var slowAim=WandSlowAimRecovery()
    /// Small corrections in any direction: the real current step, never pulled
    /// onto the earlier aim line. Needs Holding still detection on its latest
    /// version, and slow aim recovery off. Switching it forgets everything.
    var hasFreeAimCorrections=false {didSet {if oldValue != hasFreeAimCorrections {reset()}}}
    /// V1 follows the first heading, V2 follows the curve and V3 also
    /// recognises short precise travel at very low speed. — GPT-6.3 Astra
    var freeAimVersion=4 {didSet {if oldValue != freeAimVersion {reset()}}}
    private var freeCorrections=WandFreeAim()
    /// Drops the Speed response sooner while a quick movement slows down. It
    /// only touches the free Sense pointer, and does nothing with Speed response
    /// off. No distance is stored, so switching it needs no full reset.
    var hasLandingAim=false {didSet {if oldValue != hasLandingAim {landing.reset()}}}
    private var landing=WandLandingAim()
    // Keep smoothing's blocked contribution out of future pointer steps.
    // The shared signal still feeds HUD movement and click evidence.
    private var tapTravel=WandTapGuard.Displacement()
    var clickVersion=0 {didSet{if oldValue != clickVersion {tapTravel = .init()}}}
    private var blockedX=0.0,blockedY=0.0
    func holdAfterAutomaticClick(){
        guard path == .direct || hasSenseFiltering else{return}
        postClickStillness.arm();slowAim.reset();freeCorrections.reset();landing.reset();directX=0;directY=0
    }
    func cancelPostClickHold(){
        // A touch, recentre or shortcut boundary counts even while moving.
        slowAim.reset();freeCorrections.reset();landing.reset()
        guard postClickStillness.active else{return}
        postClickStillness.reset();directX=0;directY=0
    }
    /// Seconds. Ethan approved "about 8 ms of pointer smoothing delay to reduce
    /// jagged movement" (2026-10-29, "Make it as good as possible"): a causal
    /// exponential average of the calibrated rate in device time. It reduces
    /// per-reading sensor noise only; it is not the Puck's 150 ms intent filter.
    static let directSmoothing=0.008
    /// One reading moves at most this much device time. A longer gap (lost
    /// readings, a radio stall, a dropped stale reading) is skipped, never
    /// caught up from the next reading's rate. One missing reading still fits.
    static let directMaxStep=0.025
    private var values:[Double] = []
    private var fx=0.0,fy=0.0,ix=0.0,iy=0.0,meanSpeed=0.0,intentTime=0.0
    private var slackX=0.0,slackY=0.0,fractionX=0.0,fractionY=0.0
    let orientation=WandOrientation()
    var orientationCompensation:Bool {
        get {orientation.enabled}
        set {orientation.enabled=newValue}
    }
    func observeGravity(x:Double,y:Double,z:Double,rotation:Double=0){orientation.observeGravity(x:x,y:y,z:z,rotation:rotation)}
    func projectSigned(x:Double,y:Double)->(x:Double,y:Double) {
        let sx=configured ? values[11] : -1,sy=configured ? values[12] : -1
        let result=orientation.project(x:x/sx,y:y/sy)
        return (result.x*sx,result.y*sy)
    }
    var configured:Bool {values.count==13}
    /// The gain the native pointer actually accepted from the running program,
    /// for settings readback without touching input processing. — GPT-6.1 Sol
    var configuredPointerGain:Double? {configured ? values[2] : nil}
    func configure(_ v:[Double])->Bool {
        guard v.count==13,v.allSatisfy({$0.isFinite}),abs(v[0])<=32768,abs(v[1])<=32768,
              (0...1000).contains(v[2]),(0.1...10).contains(v[3]),(0...1).contains(v[4]),
              v[5]>=0,v[6]>v[5],(0...1).contains(v[7]),v[8]>=0,v[9]>0,v[10]>=0,
              abs(v[11])==1,abs(v[12])==1 else{return false}
        values=v;reset();return true
    }
    func reset(){steadying.reset();slowAim.reset();freeCorrections.reset();landing.reset();tapTravel.forgetFineTravel();blockedX=0;blockedY=0;fx=0;fy=0;ix=0;iy=0;meanSpeed=0;intentTime=0;slackX=0;slackY=0;fractionX=0;fractionY=0;directX=0;directY=0;smoothX=0;smoothY=0;postClickStillness.reset()}
    /// `freeAim`: nothing but the bare pointer owns this reading. Pass false for
    /// a mouse button, scroll, flick, open HUD or lifted thumb. It only affects
    /// slow aim recovery, free aim corrections and landing aim, which this
    /// filter cannot rule out by itself.
    func sample(rawX:Int,rawY:Int,microseconds:Int,held:Bool,resetState:Bool,applyStillness:Bool=true,tapGuard:WandTapGuard?=nil,freeAim:Bool=true,pointerAim:Bool=false)->Result? {
        guard configured,(-65535...65535).contains(rawX),(-65535...65535).contains(rawY),
              (1...50000).contains(microseconds) else{return nil}
        if resetState {reset()}
        let v=values,dt=Double(microseconds)/1_000_000
        let bodyX=(Double(rawX)-v[0])/134,bodyY=(Double(rawY)-v[1])/134
        let projected=orientation.project(x:bodyX,y:bodyY,pointer:pointerAim)
        let x=projected.x,y=projected.y
        let speed=sqrt(x*x+y*y),blend=max(0,min(1,(speed-v[5])/(v[6]-v[5])))
        let alpha=1-exp(-dt/(0.008-0.006*blend))
        fx+=alpha*(x-fx);fy+=alpha*(y-fy)
        if slackX==0 && slackY==0 {ix=0;iy=0;meanSpeed=0;intentTime=0}
        let a=1-exp(-dt/0.15)
        ix+=a*(fx-ix);iy+=a*(fy-iy);meanSpeed+=a*(speed-meanSpeed)
        let mean=sqrt(ix*ix+iy*iy)
        intentTime=mean>0.45 && mean>meanSpeed*0.8 ? min(0.3,intentTime+dt) : max(0,intentTime-dt*3)
        let active=speed>0.45 && intentTime>=0.25
        slackX+=fx*dt;slackY+=fy*dt
        var magnitude=sqrt(slackX*slackX+slackY*slackY),stepX=0.0,stepY=0.0
        if !active && (magnitude<=v[8] || speed<=v[10]) {
            let decay=exp(-dt/v[9]);slackX*=decay;slackY*=decay;magnitude*=decay
        }
        if magnitude>v[8] {
            let excess=(magnitude-v[8])/magnitude
            stepX=slackX*excess;stepY=slackY*excess;slackX-=stepX;slackY-=stepY
        }
        var scale=v[4]+(1-v[4])*blend*blend*(3-2*blend)
        let highX=stepX*v[2]*scale*v[11]
        if held {scale*=v[7]}
        fractionX+=stepX*v[2]*scale*v[11];fractionY+=stepY*v[2]*v[3]*scale*v[12]
        let countX=Int(fractionX.rounded(.towardZero)),countY=Int(fractionY.rounded(.towardZero))
        fractionX-=Double(countX);fractionY-=Double(countY)
        let tunedX=max(-4095,min(4095,countX)),tunedY=max(-4095,min(4095,countY))
        let tunedHighY=stepY*v[2]*v[3]*(v[4]+(1-v[4])*blend*blend*(3-2*blend))*v[12]
        // Keep stop, wheel and HUD measurements independent of click protection.
        let distanceAim=hasFreeAimCorrections && !hasSlowAimRecovery && freeAimVersion != 1 && freeAimVersion != 2
        let fineSelection=distanceAim && path == .direct && !held && !applyStillness && !freeAim &&
            hasDirectPointerStillnessRejection && stillnessVersion==0 && (clickVersion==0 || clickVersion==3) && dt<=Self.directMaxStep
        let clickHeld=tapTravel.blocks(hasButtonJoltGuard ? tapGuard:nil,x:x,y:y,dt:dt,version:clickVersion,distanceAim:fineSelection)
        let filtering=path == .tuned && hasSenseFiltering && filteringVersion != 1
        guard path == .direct || filtering else {
            return .init(x:clickHeld ? 0:tunedX,y:clickHeld ? 0:tunedY,intent:active,angularX:x*v[11],angularY:y*v[12],highX:highX,stopX:tunedX,stopY:tunedY,
                         highY:tunedHighY,quietForClick:highX==0 && tunedHighY==0)
        }
        // Direct: the same calibrated, projected rate (x, y), gain, vertical gain
        // and held choice as above, applied to every reading as it arrives.
        let gain=v[2]*(held ? v[7] : 1)
        let smoothing=1-exp(-dt/Self.directSmoothing)
        smoothX+=smoothing*(x-smoothX);smoothY+=smoothing*(y-smoothY)
        if clickHeld {
            blockedX=smoothX;blockedY=smoothY
        } else if blockedX != 0 || blockedY != 0 {
            blockedX*=1-smoothing;blockedY*=1-smoothing
            if abs(blockedX)+abs(blockedY)<1e-10 {blockedX=0;blockedY=0}
        }
        var pointerX=hasDirectPointerSmoothing && !filtering ? smoothX-blockedX:x
        var pointerY=hasDirectPointerSmoothing && !filtering ? smoothY-blockedY:y
        let rejectsWobble=hasDirectPointerStillnessRejection || filtering
        // Ethan: keep the new fine input, but stop balanced hand wobble using
        // the same quiet sensitivity as before. Raw angular/gesture values are
        // untouched; only the visible pointer goes through this decision.
        let smoothSpeed=sqrt(smoothX*smoothX+smoothY*smoothY)
        // Restore the original speed-based sensitivity curve, not its radial
        // slack or drift decay: fine aiming is precise, broad travel is fast.
        let response=hasPointerAcceleration || filtering ? v[4]+(1-v[4])*blend*blend*(3-2*blend):1
        let used=filtering ? min(dt,Self.directMaxStep):hasLongGapProtection ? min(dt,maximumPointerStep):dt
        if applyStillness {
            intervals+=1;lastInterval=microseconds
            largest=max(largest,microseconds)
            if dt>maximumPointerStep {overLimit+=1;lastOver=microseconds}
        }
        let step=used*response
        // Landing aim slows the visible free pointer only. `step` stays as it
        // was for the HUD, which reads highX. A drag, scroll, screenshot, HUD
        // or tap owns its own reading, so none of them can inherit a landing.
        let lands=hasLandingAim && hasPointerAcceleration && path == .direct && applyStillness && !held && freeAim &&
            tapGuard==nil && blockedX==0 && blockedY==0
        if !lands {landing.reset()}
        let aimStep=lands ? step*landing.share(x:smoothX,y:smoothY,seconds:dt,blend:blend,broad:v[6],
                                                currentX:x,currentY:y):step
        if held || !applyStillness {postClickStillness.reset()}
        let permitted=held || !applyStillness || postClickStillness.permits(x:smoothX,y:smoothY,seconds:dt,fastSpeed:v[5],version:stillnessVersion)
        let fineMoving=permitted && postClickStillness.coherentMotion && smoothSpeed<=v[5] && smoothSpeed>0.01
        // Brisk-stop quietness: below the quiet speed, a reading counts as quiet
        // for the fast click; WandFastStopClick still treats every visible
        // pointer step as motion. Receiver186 also marked coherent sub-pixel
        // readings with no visible step as not quiet. Replayed receiver190 use
        // (2026-11-01, 46/46 logged clicks reproduced) showed those invisible
        // readings cancelling stops Ethan could see, e.g. a confirmed fast stop
        // 1 ms before the next reading in the same Bluetooth batch. Ordinary
        // fine aiming is protected separately in WandDwellClick.
        let quietForClick = !permitted || smoothSpeed<=v[5] || v[2]==0
        // Outside a coherent intentional stroke, retain the old 2-to-4-unit
        // quiet knee instead of passing a one-frame noise spike at full gain.
        let knee=max(0,min(1,(smoothSpeed-v[5])/max(0.01,v[5])))
        let aiming = applyStillness && !held && postClickStillness.continuingAim
        let latestStillness=hasDirectPointerStillnessRejection && stillnessVersion==0 && applyStillness && !held
        // Free aim corrections can only admit this reading's own step. Turning
        // them off, or any other owner of the reading, leaves `aiming` alone.
        let corrects=hasFreeAimCorrections && !hasSlowAimRecovery && latestStillness && !filtering && rejectsWobble && freeAim &&
            tapGuard==nil && blockedX==0 && blockedY==0
        var continuing=aiming
        if corrects && dt<=Self.directMaxStep {
            let admitted:Bool
            if freeAimVersion==4 || freeAimVersion==0 {
                admitted=freeCorrections.moving(x:x,y:y,seconds:dt,fastSpeed:v[5],confident:aiming)
            } else if freeAimVersion==1 {
                admitted=freeCorrections.admits(x:smoothX,y:smoothY,seconds:dt,fastSpeed:v[5],
                    confident:aiming,wandering:postClickStillness.wandering)
            } else {
                admitted=freeCorrections.follows(x:smoothX,y:smoothY,seconds:dt,fastSpeed:v[5],confident:aiming,
                    slowStep:distanceAim ? (x,y):nil)
            }
            continuing=aiming || admitted
        } else {freeCorrections.reset()}
        let noiseScale = !rejectsWobble || held || !applyStillness || postClickStillness.coherentDirection || continuing ? 1:knee*knee*(3-2*knee)
        // Direct page travel uses the same evidence of rest as aiming,
        // before pointer acceleration, fractional rounding or screen scaling.
        let share = !rejectsWobble || permitted || continuing ? noiseScale:0
        // One owner for stillness. A rejected wobble never builds up into
        // a delayed jump. Turning this off passes the whole signed step.
        if !clickHeld && (!rejectsWobble || permitted || continuing) {
            if filtering && applyStillness && !held {
                let steadied=steadying.apply(x:x,y:y,seconds:dt,fade:blend*blend*(3-2*blend))
                pointerX=steadied.x;pointerY=steadied.y
            } else {steadying.reset()}
            // The aim line hides a small correction across it, because a wobble
            // over the top looks the same for 60 ms. With corrections on, keep
            // the whole step. A balanced wobble adds up to nothing by itself.
            if continuing && !filtering && rejectsWobble && !corrects {
                (pointerX,pointerY)=postClickStillness.aimedStep(x:pointerX,y:pointerY)
            }
            directX+=pointerX*aimStep*gain*v[11]*noiseScale
            directY+=pointerY*aimStep*gain*v[3]*v[12]*noiseScale
        } else {
            // Discard resting motion; no catch-up when the hand starts again,
            // apart from the small forward part of a slow start below.
            directX=0;directY=0;steadying.reset()
        }
        // Slow aim recovery adds to a step the pointer is already taking. It
        // cannot start one, and scroll, HUD and click evidence never see it.
        // Whole-step output loses slow travel to rounding, not to stillness.
        let unguarded=freeAim && tapGuard==nil && blockedX==0 && blockedY==0 && (hasFractionalPointer || filtering)
        let slowAiming=smoothSpeed<v[5] && dt<=Self.directMaxStep
        let hiddenJolt=share==0 && speed>=v[5]
        if !hasSlowAimRecovery || !latestStillness || !unguarded || !slowAiming || hiddenJolt {
            slowAim.reset()
        } else if continuing {
            let more=slowAim.extra(x:pointerX*aimStep*gain,y:pointerY*aimStep*gain,rateX:smoothX,rateY:smoothY,
                seconds:dt,aim:postClickStillness.aimDirection)
            directX+=more.x*v[11];directY+=more.y*v[3]*v[12]
        } else {
            slowAim.remember(x:pointerX*aimStep*gain,y:pointerY*aimStep*gain,rateX:smoothX,rateY:smoothY,
                seconds:dt,hidden:share==0)
        }
        let directCountX=Int(directX.rounded(.towardZero)),directCountY=Int(directY.rounded(.towardZero))
        directX-=Double(directCountX);directY-=Double(directCountY)
        if !hasFractionalPointer && !filtering {directX=0;directY=0}
        if applyStillness && !held && directCountX==0 && directCountY==0 {
            WandInputTiming.shared.aim(still:rejectsWobble && share==0 && (x != 0 || y != 0),
                tap:clickHeld,subpixel:share>0 && step*gain != 0 && (pointerX != 0 || pointerY != 0))
        }
        return .init(x:max(-4095,min(4095,directCountX)),y:max(-4095,min(4095,directCountY)),intent:active,
                     angularX:x*v[11],angularY:y*v[12],highX:smoothX*step*v[2]*v[11],stopX:permitted ? tunedX:0,stopY:permitted ? tunedY:0,
                     highY:smoothY*step*v[2]*v[3]*v[12],quietForClick:quietForClick,fineMoving:fineMoving,resting:!permitted,pointerShare:share)
    }

}


/// Where the wand's next pointer event starts.
///
/// Posted CGEvents reach the cursor asynchronously, so `CGEvent(source:nil)`
/// can still report a point the wand already moved away from. Separate rapid
/// `receiveText` batches each read it afresh: on 2026-10-30 a batch 0.1 ms
/// after two moves read the pre-move origin (2103,746) again and its +9,-8
/// move landed at 2112,738, 22 px back ("it's jumping back to its original
/// position"). The receiver remembers the points it just posted (and the
/// origin they started from). When the system reports one of those, that is
/// only our own lag: continue from the latest posted point. Anything else (a
/// physical mouse, a warp, another app) is adopted at once. After a recenter
/// warp, the centre wins until macOS reports it or `settle` passes
/// (2026-10-29: "It came to the center and then it jumped back").
/// Nothing is delayed, buffered or replayed; it only chooses the origin.
///
/// 2026-10-31, receiver 171 ("it's jumping around", "if I stop moving it to
/// click, then that's when it happens"): a passive capture at both the HID and
/// session taps showed the jump already inside the receiver's own posted
/// events. macOS kept reporting the wand's own earlier positions for up to
/// 0.37 s, although the events themselves were delivered within about 0.1 s.
/// The old rule forgot own points after 0.25 s, so that late report looked like
/// another mouse: e.g. a requested -19 px move started from 2095,551 (posted
/// 0.31 s earlier) while the cursor was at 1438,534, a 657 px jump. Forgetting
/// the trail then made the next late reports "foreign" too, so the cursor
/// flicked between the two histories. After a stop-to-click the late report was
/// the click spot itself, so the pointer went "back to the known position".
/// A recenter also wiped the trail while pre-warp moves were still queued.
///
/// Rules. Keep them; do not shorten this into an age limit again:
/// - Own posted points are remembered while the wand keeps posting, bounded
///   by count, not by age. They are forgotten after `idle` seconds without
///   any own post, or as soon as another input moves the mouse.
/// - A system position equal to any remembered own point is only macOS lag:
///   continue from the newest own point. Never from that late position, an
///   older own point or a remembered click target.
/// - Any other position (physical mouse, another app's warp) is adopted at once.
/// - A recenter keeps the pre-warp own points: moves queued before the warp
///   may still be reported after it, and they are lag, not a new position.
/// - Real mouse or trackpad movement seen by the receiver's passive monitor
///   (`externalMovement`) ends ownership immediately, so moving the physical
///   mouse back across the wand's recent path is never mistaken for lag.
struct WandPointerOrigin {
    /// Without any own post for this long, macOS has caught up: trust it again.
    /// The worst measured report lag was 0.37 s. Bookkeeping only; nothing waits.
    static let idle=2.0
    /// Former name of the forgetting time, kept for existing callers and tests.
    static var horizon:Double {idle}
    static let settle=0.5
    static let tolerance:CGFloat=1
    /// About 10 s of continuous 104 Hz posting; bounds memory and each search.
    static let maximumTrail=1024
    private var trail:[(point:CGPoint,time:Double)]=[]
    private var forcedUntil = -Double.infinity
    /// The last point the wand posted, while it is still remembered.
    var latest:CGPoint? {trail.last?.point}
    /// Remembered own points (bounded by `maximumTrail`).
    var count:Int {trail.count}
    private static func near(_ a:CGPoint,_ b:CGPoint)->Bool {abs(a.x-b.x)<=tolerance && abs(a.y-b.y)<=tolerance}
    private mutating func forgetIfIdle(now:Double) {
        if let last=trail.last, now-last.time>Self.idle {trail.removeAll()}
    }
    /// A recenter warp: the centre is the origin until macOS reports it. Earlier
    /// own points stay remembered, because moves posted before the warp can be
    /// reported after it.
    mutating func begin(at center:CGPoint,now:Double){
        forgetIfIdle(now:now)
        trail.append((center,now));forcedUntil=now+Self.settle
        if trail.count>Self.maximumTrail {trail.removeFirst(trail.count-Self.maximumTrail)}
    }
    /// The point the next pointer event starts from, and where stop-to-click
    /// presses: the system cursor if something else put it there, otherwise
    /// the newest point the wand itself posted. Never an older own point.
    mutating func origin(system:CGPoint,now:Double)->CGPoint {
        if now<=forcedUntil, let centre=trail.last {
            if Self.near(system,centre.point) {forcedUntil = -.infinity}
            return centre.point
        }
        forgetIfIdle(now:now)
        // Newest first: a lagging report is usually recent.
        guard let latest=trail.last, trail.reversed().contains(where:{Self.near($0.point,system)}) else {
            trail.removeAll()
            return system
        }
        return latest.point
    }
    /// One posted move, from where it started to where it put the pointer.
    mutating func moved(from start:CGPoint,to end:CGPoint,now:Double) {
        if !(trail.last.map {Self.near($0.point,start)} ?? false) {trail.append((start,now))}
        trail.append((end,now))
        if trail.count>Self.maximumTrail {trail.removeFirst(trail.count-Self.maximumTrail)}
    }
    /// Another source (physical mouse or trackpad, another app) moved the
    /// cursor at `time`, in seconds since startup like `now`. The wand no
    /// longer owns the cursor, even if that input lands exactly on one of its
    /// earlier points. A late notification of input older than the wand's
    /// newest move is ignored: that move was already posted after it. A
    /// timestamp that is not plausibly on this clock counts as new input.
    /// Returns true when it ended a remembered wand trail (for a bounded log).
    @discardableResult
    mutating func externalMovement(at time:Double,now:Double)->Bool {
        if let last=trail.last, time.isFinite, abs(now-time)<=Self.idle, time<last.time {return false}
        let owned = !trail.isEmpty
        cancel()
        return owned
    }
    mutating func cancel(){trail.removeAll();forcedUntil = -.infinity}
}

/// The single eligibility rule for stop-to-click, named so a no-click report
/// says which state blocks it. Nil means clicks may arm.
enum WandClickGate {
    static func blocker(recordingPaused:Bool,mouseButtonHeld:Bool,buttons:Int,hudSession:Bool,hudShown:Bool,scrollActive:Bool,hudOperating:Bool=false)->String? {
        if recordingPaused {return "recording"}
        // Legacy status.json/log value for the mouse button (formerly Bottom);
        // kept so existing readers and recorded logs still match.
        if mouseButtonHeld {return "bottom held"}
        if buttons != 0 {return "button down"}
        // Ethan: follow-on clicking is independent of an open HUD. Suppress
        // clicks only while the HUD button is actually operating its selected card.
        if hudSession && hudOperating {return "hud operating"}
        if scrollActive {return "scroll"}
        return nil
    }
}

/// Legacy controls: short second release recenters; a held second press drags.
/// Touch-controlled native clicks reuse the timing to choose second-hold scroll;
/// their pointer recenter belongs to the touch pad instead.
final class WandRecenterGesture {
    private var pressedAt:Double?,lastRelease:Double?,second=false
    // Ethan lifts and regrips to carry the pointer across screens. Count
    // accepted travel, even backtracking or pushing against a display edge.
    // Read the full stroke before any tap-specific reduction. Never wait for lift to post movement.
    var ignoreMovingTouches=false {
        didSet { if oldValue != ignoreMovingTouches { cancel() } }
    }
    private var travel=0.0
    // Ethan: a tap "jolts" and the mouse "kind of like comes back", but "it's
    // not clean". Latest only. This judges the finished touch and never the
    // pointer, which has already moved.
    var allowTapRebound=false {
        didSet { if oldValue != allowTapRebound { cancel() } }
    }
    /// One touch, measured from where it landed. A knock is a single small
    /// trip out that has at least half undone itself by the lift. Position
    /// decides, not speed, so 104 and 416 Hz reports agree. Requested travel
    /// counts in full even when a display edge would clip it.
    private struct Jolt {
        /// Farthest a knock may push the pointer from the landing, in points.
        static let reach=8.0
        /// Moving for over half of the longest tap is a drag. A pause between
        /// the knock down and the spring back at the lift is not movement.
        static let movingSeconds=0.15,pause=0.06
        private var x=0.0,y=0.0,path=0.0
        /// Farthest distance so far, and the nearest one since then.
        private var far=0.0,near=0.0
        private var moving=0.0,lastStep:Double?
        /// False once this touch can no longer end as a tap.
        mutating func add(dx:Double,dy:Double,at now:Double?)->Bool {
            let step=hypot(dx,dy)
            guard step>0 else{return true}
            if let now {
                if let lastStep,now>lastStep,now-lastStep<=Self.pause {moving+=now-lastStep}
                lastStep=max(now,lastStep ?? now)
            }
            // Use the closest point along the step. One coarse report that
            // crosses the landing then reads the same as many fine ones.
            let along=min(1,max(0,-(x*dx+y*dy)/(step*step)))
            near=min(near,hypot(x+along*dx,y+along*dy))
            x+=dx;y+=dy;path+=step
            let out=hypot(x,y)
            // Heading out again after coming back is a second stroke, not a
            // small wobble or overshoot of the first one.
            let single=min(out,far)-near<=max(1.5,far/2)
            if out>far {far=out;near=out}
            return single && out<=Self.reach
        }
        /// V2's four points of any movement still pass. Two full round trips
        /// are always longer than 3.5 times the reach they achieved.
        var isTap:Bool {
            path<=4 || (hypot(x,y)<=far/2 && path<=3.5*far && moving<=Self.movingSeconds)
        }
    }
    private var jolt=Jolt()
    // Ethan's light taps can jolt in several directions. A
    // regrip carries the pointer instead, whether he sweeps fast or slowly.
    // Compare the shape of both contacts. V3 is unchanged while this is off.
    var recognizesTapPair=false {
        didSet { if oldValue != recognizesTapPair { cancel() } }
    }
    var acceptsLargerKnocks=false {
        didSet {if oldValue != acceptsLargerKnocks {cancel()}}
    }
    // Only the existing local timing opt-in installs a listener. A reason
    // at lift explains a miss without saving pointer positions or paths.
    var rejectedTap:((String)->Void)?
    /// One contact in a few running totals. Travel is summed in 20 ms slices,
    /// so report rate, whole-point rounding and fine jitter barely affect it.
    private struct Contact {
        private static let slice=0.02
        private(set) var x=0.0,y=0.0,path=0.0
        private var far=0.0,squares=0.0,peakX=0.0,peakY=0.0
        private var firstAt:Double?,lastAt:Double?,peakAt=0.0
        private var softening=false,remainderX=0.0,remainderY=0.0
        private var xx=0.0,yy=0.0,xy=0.0,travel=0.0
        private var sliceX=0.0,sliceY=0.0,sliceAt:Double?,timed=true
        private mutating func closeSlice() {
            let step=hypot(sliceX,sliceY)
            path+=step;squares+=step*step
            sliceX=0;sliceY=0
        }
        mutating func add(dx:Double,dy:Double,at now:Double?) {
            guard dx != 0 || dy != 0 else{return}
            if let now,now.isFinite {
                if let began=sliceAt {
                    if now-began>=Self.slice {
                        closeSlice()
                        sliceAt=began+((now-began)/Self.slice).rounded(.down)*Self.slice
                    }
                } else {sliceAt=now;firstAt=now}
                if let lastAt,now<lastAt {timed=false}
                lastAt=now
            } else {timed=false}
            let length=hypot(dx,dy)
            xx+=dx*dx/length;yy+=dy*dy/length;xy+=dx*dy/length
            travel+=length
            x+=dx;y+=dy;sliceX+=dx;sliceY+=dy
            let reach=hypot(x,y)
            if reach>far {
                far=reach;peakX=x;peakY=y
                peakAt=(lastAt ?? 0)-(firstAt ?? 0)
            }
        }

        private var straight:Bool {hypot(xx-yy,2*xy) >= 0.982*travel}
        private var returns:Bool {hypot(x,y)<=0.80*travel}
        private var sharp:Bool {far>=9 && peakAt<=0.055 && !straight && returns}
        // A second landing can reproduce the first knock. Soften just the
        // quick, matching impulse, on arrival. Never hold a step for a later
        // decision. Leave the first contact and a clean sweep alone.
        mutating func step(dx:Int,dy:Int,age:Double,after first:Contact)->(Int,Int) {
            guard timed,age>=0,age<=0.075,first.sharp,travel<=210 else{return (dx,dy)}
            if !softening {
                let repeatKick=age<=0.038 && far>=10 && far>=age*600 &&
                    x*first.peakX+y*first.peakY>0.80*far*first.far
                guard repeatKick || sharp else{return (dx,dy)}
                softening=true
            }
            let ax=0.36*Double(dx)+remainderX,ay=0.36*Double(dy)+remainderY
            let ix=ax.rounded(),iy=ay.rounded()
            remainderX=ax-ix;remainderY=ay-iy
            return (Int(ix),Int(iy))
        }
        /// Call once, at the lift. `clean` is V3's verdict and always counts.
        /// Longer or untimed contacts have only that. A short one may also be
        /// a larger knock, but never a steady stroke.
        mutating func rejection(clean:Bool,seconds:Double,larger:Bool)->String? {
            closeSlice()
            if clean {return nil}
            guard timed,seconds<=0.17 else{return "moving"}
            if larger,far>8,far<=140,travel<=330,!straight,let firstAt,let lastAt {
                // A much larger tip movement can still be a short tap. Demand
                // evidence of a knock within this contact, not just cancellation
                // between two contacts moving in opposite directions.
                let brief=lastAt-firstAt<=0.064
                let concentrated=squares*seconds>=1.6*Self.slice*path*path
                let shaken=travel>1.65*far && hypot(x,y)<0.52*travel
                if (sharp && (brief || concentrated || shaken)) ||
                    (shaken && concentrated && peakAt<=0.095) {return nil}
            }
            guard far<=40 else{return "reach"}
            // A fast out-and-back, even within a single slice, can end at
            // zero. Look at the axes of the original steps before summing.
            // A clean reversal still follows one line. — GPT-6.3 Astra
            if straight && (far>8 || travel>=3.5*far) {return "sweep"}
            // Even speed for the whole contact scores 1, and a smooth stroke
            // stays under 1.5. A knock packs its travel into a few slices.
            let burst=squares*seconds/Self.slice,even=path*path
            let net=hypot(x,y)
            if net<=0.6*path {
                // It came back or wandered. Two tidy legs at an even pace are
                // a deliberate trip out and back, if there was time for one.
                return burst<1.6*even && seconds>0.11 && path<=2.5*far ? "return":nil
            }
            // It hardly came back. Only a small, sudden shove is a knock.
            guard net<=12 && net<travel*0.94 && burst>=2.4*even else{return "travel"}
            return nil
        }
        /// Regrips add up in one direction. Knocks leave little behind for
        /// all their movement. Two V3 taps can never exceed the 8 points.
        func pairs(with first:Contact,larger:Bool)->Bool {
            let carried=hypot(x+first.x,y+first.y)
            if carried<=max(8,0.5*(path+first.path)) {return true}
            guard larger,sharp || first.sharp else{return false}
            // A very noisy knock can disappear inside a 20 ms slice.
            // Compare it with the full path, but reject two forward carries.
            return carried<=0.55*(travel+first.travel) &&
                (x*first.x+y*first.y<=0 || hypot(x,y)<=0.6*travel || hypot(first.x,first.y)<=0.6*first.travel)
        }
    }
    // Ethan: "the Jolt detection is getting in the way. So go back to the very
    // original when it actually always happened on double tap, except for when
    // it detects horizontal motion that's intentional in the same direction
    // both times". Timing alone decides. Only two clear matching sweeps stop a
    // recenter, and anything unclear recenters. V7 only. — Claude Opus 5.6
    var requiresMatchingSweeps=false {
        didSet {if oldValue != requiresMatchingSweeps {cancel()}}
    }
    /// One light touch. Forgotten at the lift, except which way it swept.
    private struct Sweep {
        /// Where each reading reached, measured from the landing.
        private var points:[(at:Double,x:Double,y:Double)]=[],ordered=true
        mutating func add(dx:Double,dy:Double,at now:Double?) {
            guard let now,now.isFinite,now>=(points.last?.at ?? now),points.count<256 else{ordered=false;return}
            let x=(points.last?.x ?? 0)+dx,y=(points.last?.y ?? 0)+dy
            // The same time means the same reading. A late batch without its
            // own times becomes one jump, which is never a sweep.
            if now==points.last?.at {points.removeLast()}
            points.append((at:now,x:x,y:y))
        }
        /// -1 left, 1 right, or 0 unless it was clearly a sideways sweep.
        func way(held:Double)->Int {
            guard ordered,points.count>=5,let end=points.last else{return 0}
            let net=abs(end.x),sign=end.x<0 ? -1.0:1.0
            var path=0.0,before=0.0,top=0.0,bottom=0.0,burst=0.0,head=0
            var begin:Double?,finish:Double?
            for point in points {
                let progress=sign*point.x
                path+=abs(point.x-before);before=point.x
                top=min(top,point.y);bottom=max(bottom,point.y)
                if begin==nil,progress>=0.1*net {begin=point.at}
                if finish==nil,progress>=0.9*net {finish=point.at}
                while point.at-points[head].at>=0.015 {head+=1}
                burst=max(burst,progress-(head>0 ? sign*points[head-1].x:0))
            }
            // Far enough, mostly sideways and one way, with no sudden jump.
            guard net>=12,net>=1.5*(bottom-top),net>=0.7*path,burst<=0.5*net,
                  let from=begin,let to=finish else{return 0}
            // A hand keeps going for much of the touch. A knock is over sooner.
            return to-from>=max(0.035,0.35*held) ? Int(sign):0
        }
    }
    private var sweep=Sweep(),lastWay=0
    // Ethan: "the jolt is very big", but "when we're moving it, it's pretty
    // clear we're going in a direction". Latest asks where each touch went,
    // before the landing guard or a display edge hides part of it. A big knock
    // is still a tap. V1 to V5 never use anything below. — Claude Opus 5.6
    var judgesDirection=false {
        didSet {if oldValue != judgesDirection {cancel()}}
    }
    /// One whole touch, in slices of about 10 ms of the Wand's own time. Report
    /// rate, whole-point rounding and late batches then barely affect it.
    private struct WholeTouch {
        /// A doubtful touch needs a clear tap beside it. Travel ends the pair.
        enum Verdict:Equatable {case tap,doubtful,travel(String)}
        private struct Slice {
            /// `side` and `tall` are the sideways and up-and-down parts of `path`.
            var x=0.0,y=0.0,path=0.0,side=0.0,tall=0.0,seconds=0.0,rested=false
            /// After a rest, the next reading still moved within one report.
            var span:Double {min(0.0125,max(0.009,seconds))}
            var speed:Double {path/span}
        }
        /// Usual time between readings. Only times the first step of a touch.
        static let report=0.0096
        private var slices:[Slice]=[],open=Slice()
        private var x=0.0,y=0.0,path=0.0,steps=0,crowded=0
        private var beganAt:Double?,lastAt:Double?,shortest=0.03
        /// Farthest point, time since the first step, time since the previous
        /// one, and whether the newest step went farther out than any before.
        private(set) var far=0.0,age=0.0,gap=WholeTouch.report,outward=false
        /// Readings are milliseconds apart. Closer ones carry delivery times,
        /// which would make any stroke look sudden.
        var timed:Bool {crowded==0 || crowded*4<steps}

        mutating func add(dx:Double,dy:Double,at now:Double?) {
            // Already longer than any tap: stop measuring an ordinary stroke.
            guard dx != 0 || dy != 0,slices.count<48 else{return}
            let length=hypot(dx,dy)
            x+=dx;y+=dy;path+=length;steps+=1
            let reach=hypot(x,y)
            outward=reach>=far
            far=max(far,reach)
            if let now,now.isFinite {
                if let previous=lastAt {
                    if now-previous<0.001 {crowded+=1}
                    gap=min(0.03,max(0,now-previous))
                } else {beganAt=now}
                lastAt=now
                age=now-(beganAt ?? now)+Self.report
            } else {crowded+=1}
            if steps>1 {
                if steps==2 {open.seconds=min(Self.report,gap)}
                // Nothing for nearly two reports is a rest between movements.
                shortest=min(shortest,gap)
                let rested=gap>=max(0.0125,1.8*shortest)
                if open.seconds>=0.009 || rested {slices.append(open);open=Slice()}
                open.seconds+=gap
                if rested {open.rested=true}
            }
            open.x+=dx;open.y+=dy;open.path+=length
            open.side+=abs(dx);open.tall+=abs(dy)
        }
        /// Called once, at the lift. `held` is the board's own touch duration.
        func verdict(held:Double)->Verdict {
            // A resting thumb and its tremor.
            guard far>3.5 else{return .tap}
            let net=hypot(x,y)
            guard timed else {
                // Without trustworthy times nothing can be called sudden.
                let small=far<=8 && net<=far/2 && path<=3.5*far
                return small ? Verdict.tap:Verdict.travel("untimed")
            }
            var parts=slices
            if open.path>0 {
                parts.append(open)
                if open.seconds==0 {parts[parts.count-1].seconds=Self.report}
            }
            // Ethan: a tap "usually jolts upwards", but it's "the side motion
            // that I'm trying to rapidly segment together". Read each axis
            // alone first, so a big knock one way can't hide a carry the other.
            var sure=true
            for part in [kept(parts,sideways:true),returnedSideways(parts),kept(parts,sideways:false)] {
                if case .travel=part {return part}
                if part == .doubtful {sure=false}
            }
            let whole=shape(parts,net:net,held:held)
            return whole == .tap && !sure ? Verdict.doubtful:whole
        }
        private func shape(_ parts:[Slice],net:Double,held:Double)->Verdict {
            let peak=parts.reduce(0.0){max($0,$1.speed)}
            // Time spent moving, without rests or the tremor around a knock.
            let busy=parts.reduce(0.0){$0+($1.speed>=0.15*peak ? $1.seconds:0)}
            let side=parts.reduce(0.0){$0+$1.side},tall=parts.reduce(0.0){$0+$1.tall}
            let upright=side<=0.5*tall
            if net>4.5,let result=carry(parts,net:net,peak:peak,busy:busy,held:held,upright:upright) {return result}
            // A vertical knock reaches its farthest point sooner than a hand can
            // deliberately turn round. Its spring back may be slow or unfinished.
            var clock=0.0,height=0.0,top=0.0,apex=0.0
            for part in parts {
                clock+=part.seconds;height+=part.y
                if abs(height)>top {top=abs(height);apex=clock}
            }
            let kick=upright && apex<=0.05 && peak>=600

            var lineX=0.0,lineY=0.0,length=0.0
            for part in parts {
                let step=hypot(part.x,part.y)
                guard step>0 else{continue}
                length+=step
                lineX+=(part.x*part.x-part.y*part.y)/step
                lineY+=2*part.x*part.y/step
            }
            if net>max(3.5,0.5*max(length,path/1.42)) {
                // Most of it was kept. Only a knock cut short by the lift is
                // that quick. Anything longer is an overshooting stroke.
                guard busy<=0.085 else{return .travel("travel")}
                return kick ? Verdict.tap:Verdict.doubtful
            }
            let quick=busy<=0.11 || burst(parts)>=0.6*path
            // It came back by another route, which a drag rarely does.
            guard hypot(lineX,lineY)>=0.97*length else{return quick ? Verdict.tap:Verdict.doubtful}
            if far<=8 && busy<=0.11 {return .tap}
            // Out and back along one line can be a drag that changed its mind.
            // A knock turns round quickly and slows as it does. A hand going out
            // and back keeps an even pace or needs longer for each way.
            let pace=rhythm(parts)
            let springs=busy<=0.03 || (pace.leg<=(kick ? 0.09:0.06) && pace.spring>=1.11)
            guard quick,springs else{return .travel("return")}
            return peak>=(upright ? 600:1500) ? Verdict.tap:Verdict.doubtful
        }
        /// Progress along one direction, measured from the point farthest behind
        /// the finish. A landing bump then a real pull still reads as the pull.
        private struct Advance {
            var net=0.0,low=0.0,rise=0.0,progress=0.0,path=0.0
            /// Time from a tenth of the way until nine tenths was first reached,
            /// and until it stayed reached.
            var first=0.0,last=0.0
            /// Longest continuous push. Landing and lifting can each give one.
            var push=0.0
        }
        private func advance(_ parts:[Slice],_ ux:Double,_ uy:Double)->Advance? {
            var result=Advance(net:x*ux+y*uy)
            var height=0.0,start=0
            for (index,part) in parts.enumerated() {
                height+=part.x*ux+part.y*uy
                if height<result.low {result.low=height;start=index+1}
            }
            guard start<parts.count else{return nil}
            let rest=parts[start...]
            result.rise=result.net-result.low
            var best=0.0
            for part in rest {
                let step=part.x*ux+part.y*uy
                result.progress+=abs(step);result.path+=part.path
                best=max(best,step/part.span)
            }
            var clock=0.0,push=0.0,from:Double?,first:Double?,last:Double?
            height=0
            for part in rest {
                let step=part.x*ux+part.y*uy
                height+=step;clock+=part.seconds
                if from==nil,height>=0.1*result.rise {from=clock}
                if height<0.9*result.rise {last=nil}
                else {
                    if first==nil {first=clock}
                    if last==nil {last=clock}
                }
                if step<0.15*best*part.span {push=0}
                else {push=part.rested ? Self.report:push+part.seconds}
                result.push=max(result.push,push)
            }
            result.first=(first ?? clock)-(from ?? 0)
            result.last=(last ?? clock)-(from ?? 0)
            return result
        }
        /// Real travel keeps going one way along the line it finally took.
        private func carry(_ parts:[Slice],net:Double,peak:Double,busy:Double,held:Double,upright:Bool)->Verdict? {
            // A stroke may overshoot a little. The second test uses the whole
            // path: a knock that loops round and ends to one side only looks
            // direct along that one line.
            guard let go=advance(parts,x/net,y/net),
                  go.rise>=0.75*go.progress,go.rise>=0.6*go.path else{return nil}
            guard -go.low<=0.25*net else {
                return net>=0.35*go.rise && go.push>=0.05 ? Verdict.travel("pull"):nil
            }
            let rested=busy<=0.4*held,sudden=go.first<0.03
            // The lift stops the pointer before an upward kick can spring back.
            // Allow that only for a hard, brief kick in a mostly resting touch.
            if upright && rested && peak>=1000 && net<=90 && (sudden || go.push<0.04) {
                return net<=45 ? Verdict.tap:Verdict.doubtful
            }
            // One sudden shove inside a resting touch may still be a tap,
            // but never a large one: "only big motion" is a stroke.
            let shove=sudden && (net<=12 || (net<=45 && rested))
            return shove ? Verdict.doubtful:Verdict.travel("travel")
        }
        /// Movement one axis made and kept, whatever the other axis did.
        /// Sideways needs less proof, because that is how Ethan carries the
        /// pointer. Up and down needs one long push, which no jolt has.
        private func kept(_ parts:[Slice],sideways:Bool)->Verdict {
            let along=sideways ? x:y,way=along<0 ? -1.0:1.0
            let across=parts.reduce(0.0){$0+(sideways ? $1.tall:$1.side)}
            // A big knock leaks a little into the other axis. Only movement
            // beyond that is certain. A smaller carry leaves the touch doubtful,
            // so two quick regrips in a row can still never recentre.
            let certain=abs(along)>=0.1*across
            guard abs(along)>(certain ? 4.5:6),
                  let go=advance(parts,sideways ? way:0,sideways ? 0:way),
                  go.net>=0.6*go.rise,-go.low<=0.25*go.net || go.push>=0.05 else{return .tap}
            guard sideways else {
                let steady=certain && go.push>=0.05 && go.last>=0.05 && go.rise>=0.75*go.progress
                return steady ? Verdict.travel("pull"):Verdict.tap
            }
            if go.last>=0.035,go.rise>=0.45*go.progress {
                return certain ? Verdict.travel("side"):Verdict.doubtful
            }
            guard certain,go.rise>=0.75*go.progress else{return .tap}
            return go.net>45 && go.rise>=0.85*go.progress ? Verdict.travel("side"):Verdict.doubtful
        }
        /// Sideways out and back at a hand's even pace, even during a knock.
        private func returnedSideways(_ parts:[Slice])->Verdict {
            var seconds=0.0,path=0.0,place=0.0,left=0.0,right=0.0
            var height=0.0,top=0.0,bottom=0.0
            for part in parts {
                seconds+=part.seconds;path+=part.side
                place+=part.x;left=min(left,place);right=max(right,place)
                height+=part.y;top=min(top,height);bottom=max(bottom,height)
            }
            let wide=right-left
            // One real trip, long enough to have a pace. Tremor and the slight
            // lean of a vertical knock are neither.
            guard seconds>=0.05,wide>=9,wide>=0.25*(bottom-top),
                  path<=2.6*wide,abs(x)<=0.5*path else{return .tap}
            let pace=rhythm(parts.map{Slice(x:$0.x,path:$0.side,seconds:$0.seconds,rested:$0.rested)})
            if pace.spring<1.11 {return .travel("return")}
            return pace.leg>0.07 ? Verdict.doubtful:Verdict.tap
        }
        /// Most movement inside any 80 ms. A long touch can hold a short knock.
        private func burst(_ parts:[Slice])->Double {
            var head=0,moved=0.0,seconds=0.0,most=0.0
            for part in parts {
                moved+=part.path;seconds+=part.seconds
                while seconds>0.08 {
                    moved-=parts[head].path;seconds-=parts[head].seconds;head+=1
                }
                most=max(most,moved)
            }
            return most
        }
        /// The longest time spent going one way, and how uneven the pace was.
        /// A steady pace scores 1. A knock slows as it turns, so it scores more.
        private func rhythm(_ parts:[Slice])->(leg:Double,spring:Double) {
            let peak=parts.reduce(0.0){max($0,$1.speed)}
            var seconds=0.0,moved=0.0,energy=0.0,leg=0.0,longest=0.0,before=Slice()
            for part in parts {
                seconds+=part.seconds;moved+=part.path
                energy+=part.path*part.path/max(0.001,part.seconds)
                if part.speed<0.15*peak {leg=0;before=Slice();continue}
                if part.rested || part.x*before.x+part.y*before.y<0 {leg=0}
                leg+=min(0.0125,part.seconds)
                longest=max(longest,leg);before=part
            }
            return (leg:longest,spring:moved>0 ? energy*seconds/(moved*moved):0)
        }
    }
    private var touch=WholeTouch(),firstIsClear=false,firstWasKnock=false
    /// What the hand did minus what the pointer showed, in whole points. The
    /// spring back cancels it, so both halves of a knock disappear together.
    /// It is never replayed, and the next touch starts without it.
    private var hiddenX=0,hiddenY=0,hiddenAge=0.0,springing=false
    private var landing:(arrival:Double,sample:Double)?
    private func clearWholeTouch() {
        touch=WholeTouch();landing=nil
        hiddenX=0;hiddenY=0;hiddenAge=0;springing=false
    }
    /// The landing guard lasts 16 ms of real movement. A late batch arrives all
    /// at once, so follow the Wand's spacing from the first reading's arrival.
    func landingTime(sample:Double,arrival:Double)->Double {
        guard judgesDirection,pressedAt != nil,sample>0,sample.isFinite else{return arrival}
        guard let start=landing else{landing=(arrival,sample);return arrival}
        let passed=sample-start.sample
        return passed>=0 && passed<=0.3 ? start.arrival+passed:arrival
    }
    /// The landing guard kept this step off the screen.
    func withheld(dx:Int,dy:Int) {
        guard judgesDirection,pressedAt != nil else{return}
        hiddenX+=dx;hiddenY+=dy;hiddenAge=touch.age
    }
    private static func cancelOut(_ step:Int,_ hidden:inout Int)->Int {
        guard step.signum()*hidden.signum()<0 else{return step}
        let paid=step.signum()*min(abs(step),abs(hidden))
        hidden+=paid
        return step-paid
    }
    /// The first touch keeps its normal speed. After a real knock, the start of
    /// the second loses only what is faster than careful aiming, 30 points at
    /// most. Slow movement always passes, so this can never become a dead zone.
    private func settledStep(dx:Int,dy:Int)->(Int,Int) {
        guard pressedAt != nil,touch.timed,touch.age<=0.085 else{return (dx,dy)}
        let length=hypot(Double(dx),Double(dy)),seconds=min(0.0125,max(0.0024,touch.gap))
        let fast=length>=600*seconds,along=dx*hiddenX+dy*hiddenY
        if along<0 {
            guard fast,touch.age-hiddenAge<=0.035 else{return (dx,dy)}
            hiddenAge=touch.age;springing=true
            let shownX=Self.cancelOut(dx,&hiddenX)
            let shownY=Self.cancelOut(dy,&hiddenY)
            return (shownX,shownY)
        }
        if along>0 && fast {hiddenAge=touch.age}
        // Never soften only the way back from a knock that was fully shown.
        guard second,firstWasKnock,!springing,touch.outward,touch.age<=0.04 else{return (dx,dy)}
        let room=30-hypot(Double(hiddenX),Double(hiddenY))
        let extra=min(length-400*seconds,room)
        guard extra>0.5 else{return (dx,dy)}
        let cutX=Int((Double(dx)*extra/length).rounded())
        let cutY=Int((Double(dy)*extra/length).rounded())
        hiddenX+=cutX;hiddenY+=cutY;hiddenAge=touch.age
        return (dx-cutX,dy-cutY)
    }
    private var contact=Contact(),firstContact:Contact?
    /// V3 ends a touch at its first bad step. A pair waits for the lift, so
    /// one noisy reading only costs the clean verdict.
    private var clean=true
    /// `now` is optional and only spaces one step from the next. It is never
    /// compared with a touch edge. Prefer the motion reading's own time, since
    /// a late batch shares one arrival time. Without it only distance decides.
    func acceptedTravel(dx:Int,dy:Int,at now:Double?=nil) {
        guard ignoreMovingTouches, pressedAt != nil else { return }
        if requiresMatchingSweeps {
            // Evidence only. Movement can never cancel a tap here.
            sweep.add(dx:Double(dx),dy:Double(dy),at:now)
            return
        }
        if judgesDirection {
            touch.add(dx:Double(dx),dy:Double(dy),at:now)
            return
        }
        if allowTapRebound && recognizesTapPair {
            if !jolt.add(dx:Double(dx),dy:Double(dy),at:now) { clean=false }
            contact.add(dx:Double(dx),dy:Double(dy),at:now)
            return
        }
        if allowTapRebound {
            if !jolt.add(dx:Double(dx),dy:Double(dy),at:now) { cancel() }
            return
        }
        travel += hypot(Double(dx),Double(dy))
        if travel > 4 { cancel() }
    }
    func tapStep(dx:Int,dy:Int,age:Double)->(Int,Int) {
        if judgesDirection {return settledStep(dx:dx,dy:dy)}
        guard acceptsLargerKnocks,recognizesTapPair,isSecondPress,let firstContact else{return (dx,dy)}
        return contact.step(dx:dx,dy:dy,age:age,after:firstContact)
    }
    /// Ethan's "double click with the second one held" is a deliberate drag.
    /// A short second release still belongs to the existing recenter gesture.
    var isSecondPress:Bool {pressedAt != nil && second}
    // One physical-time window for the first release and second press. — GPT-6.3 Astra
    func awaitingSecondPress(at now:Double)->Bool {
        guard pressedAt == nil, let lastRelease else {return false}
        return now>=lastRelease && now<=lastRelease+0.3
    }
    // Keep the release time separate from recenter and native click counts.
    // A normal double tap consumes lastRelease. The third tap still needs protection.
    private var tapAt:Double?
    // Sensor time ignores delivery stalls. A lift of the touch pad is
    // independent of the switch, so it cannot end protection between clicks.
    func tapGuard(at now:Double,dragging:Bool,version:Int=0)->WandTapGuard? {
        if version==1 && dragging {return nil}
        guard let tapAt,now>=tapAt else{return nil}
        if let press=pressedAt {
            guard press>=tapAt,press<=tapAt+WandTripleClick.window,
                  now>=press,now<press+(version==1 ? 0.20:WandTripleClick.tapSeconds) else{return nil}
            return WandTapGuard(anchor:press,repeating:true)
        }
        return !dragging && now<tapAt+WandTapGuard.afterRelease(version:version) ? WandTapGuard(anchor:tapAt,repeating:false):nil
    }
    func cancel(){
        pressedAt=nil;lastRelease=nil;tapAt=nil;second=false
        travel=0;jolt=Jolt();contact=Contact();firstContact=nil;clean=true
        firstIsClear=false;firstWasKnock=false;clearWholeTouch()
        sweep=Sweep();lastWay=0
    }
    // A touch can linger while a thumb lifts. Count it at release, never
    // wait for the full allowance. The real switch keeps its drag boundary.
    func edge(down:Bool,now:Double,eligible:Bool=true,touchOnly:Bool=false)->Bool {
        guard eligible else{cancel();return false}
        if down {
            guard pressedAt==nil else{return false}
            travel=0;jolt=Jolt();contact=Contact();clean=true
            if judgesDirection {clearWholeTouch()}
            sweep=Sweep()
            second=awaitingSecondPress(at:now)
            if !second {firstContact=nil}
            pressedAt=now;return false
        }
        guard let start=pressedAt else{return false}
        pressedAt=nil
        guard now>=start && (touchOnly ? now<=start+0.3+1e-9 : now-start<0.22) else{lastRelease=nil;tapAt=nil;second=false;firstContact=nil;return false}
        if ignoreMovingTouches && requiresMatchingSweeps {
            // A physical press always counts as unclear, so it keeps plain timing.
            let way=touchOnly ? sweep.way(held:now-start):0
            sweep=Sweep()
            if second && way != 0 && way==lastWay {
                // Start the wait again from this sweep. A longer run of regrips
                // then compares each one with the one before it.
                rejectedTap?("regrip");second=false
            }
            lastWay=way
        } else if ignoreMovingTouches && judgesDirection {
            let verdict=touch.verdict(held:now-start)
            if case .travel(let reason)=verdict {
                rejectedTap?(reason);cancel();return false
            }
            let clear=verdict == .tap,proven=clear || firstIsClear
            // A doubtful touch may be a regrip. Never soften the stroke after it.
            firstIsClear=clear;firstWasKnock=clear && touch.far>=9
            if second && !proven {
                // Two doubtful touches prove nothing. The newer one may still
                // be the first tap of a pair, so it starts the wait again.
                rejectedTap?("doubtful");second=false
            }
        } else if ignoreMovingTouches && allowTapRebound {
            if recognizesTapPair {
                if let reason=contact.rejection(clean:clean && jolt.isTap,seconds:now-start,larger:acceptsLargerKnocks) {
                    rejectedTap?(reason);cancel();return false
                }
                if let firstContact,!contact.pairs(with:firstContact,larger:acceptsLargerKnocks) {
                    rejectedTap?("carried");cancel();return false
                }
                firstContact=second ? nil:contact
            } else if !jolt.isTap {cancel();return false}
        }
        tapAt=now
        if second {lastRelease=nil;second=false;return true}
        lastRelease=now;return false
    }
}

/// Shared timing for Ethan's mouse-button triple-click and screenshot shortcut.
/// A click is the existing
/// short press (under 220 ms) and each further press follows the previous
/// release within the double click's 300 ms window. A held press is never a
/// click, so tap-then-hold remains the explicit drag. A gap under 30 ms is
/// switch bounce and starts a fresh run instead. The third press is recognised
/// on its down edge; the caller consumes its release. Nothing here moves,
/// buffers or delays the pointer.
struct WandTripleClick {
    enum Event {case none,first,third}
    static let window=0.3,tapSeconds=0.22,bounceSeconds=0.03
    private var clicks=0
    private var pressedAt:Double?,lastRelease:Double?
    mutating func cancel(){clicks=0;pressedAt=nil;lastRelease=nil}
    // Ethan wants the aim to stay still between the second and third clicks.
    // Only real short taps count. Don't extend the recenter/second-drag state.
    /// `.first` marks the press that starts a possible run, before any of its
    /// side effects; `.third` is the shortcut itself.
    mutating func edge(down:Bool,now:Double)->Event {
        if down {
            guard pressedAt==nil else{return .none}
            let gap=lastRelease.map{now-$0} ?? -1
            let continues=gap>=Self.bounceSeconds && gap<=Self.window
            if continues && clicks==2 {cancel();return .third}
            pressedAt=now
            if continues {return .none}
            clicks=0;lastRelease=nil;return .first
        }
        guard let start=pressedAt else{return .none}
        pressedAt=nil
        let held=now-start
        if held>=0 && held<Self.tapSeconds {clicks+=1;lastRelease=now}
        else {clicks=0;lastRelease=nil}
        return .none
    }
}

/// Ethan's normal triple-click belongs to the receiving app. Keep the first
/// tap and the original precision drag anchor. Only the
/// third real left click gets count 3. Found and fixed by GPT-6.3 Astra.
struct WandNativeClicks {
    private var taps=WandTripleClick()
    private var press:Double?,release:Double?,anchor:CGPoint?
    private var travelAtPress=0.0
    private var inEdge=false,posted=false
    private var pairCount:Int64=1
    private var liftedRun=false,liftedEdge=false,allowsThird=true

    // Ethan's “second click on release” applies only to a real on-pad repeat.
    // Count physical presses once, even when the app gets the down later.
    // A logical hold protects the cursor and modifiers exactly as before.
    struct PadPress {
        let point:CGPoint
        let time:Double
        var deadline:Double {time + WandTripleClick.tapSeconds}
        // Accepted screen travel not yet posted. It lives and dies with
        // this one unposted press, so no later press can inherit it.
        fileprivate var joltX=0,joltY=0
        fileprivate var checkedJump=false
        fileprivate(set) var settleAt:Double?
    }
    var onPadDoubleClick=false {
        didSet {if oldValue != onPadDoubleClick {cancel()}}
    }
    private var touchedEdge=false
    private(set) var pending:PadPress?

    // Ethan: a small jolt on click two can select just a letter. Measure
    // displacement from the press, not path length. A dip and return cancel,
    // consistent steps add up, and an intentional curve can leave in any
    // direction. Never undo a drag once it has started.
    static let pressJoltPoints=3.0
    var guardPressJolt=false {
        didSet {if oldValue != guardPressJolt {discardPadTravel()}}
    }
    var settlePressJump=false {
        didSet {if oldValue != settlePressJump {discardPadTravel()}}
    }
    mutating func discardPadTravel() {
        pending?.joltX=0;pending?.joltY=0;pending?.settleAt=nil
    }
    // Ethan approved at most 20 ms for ONE abrupt 4–8 point jump on
    // click two. The original tap deadline always wins. A continued
    // stroke gets every point, but a returning jolt never posts a drag.
    static let jumpSeconds=0.020
    func settledPadTravel(press time:Double,until:Double)->(dx:Int,dy:Int)? {
        guard let held=pending,press==time,held.time==time,held.settleAt==until,
              posted,release==nil else{return nil}
        return (held.joltX,held.joltY)
    }
    // A quick release or the existing deadline settles a held jolt as a
    // stationary press. Count every new step after the deadline, even if the
    // hold timer runs late. V1 always accepts the first step.
    mutating func padTravel(dx:Int,dy:Int,at now:Double)->(dx:Int,dy:Int)? {
        guard guardPressJolt,var held=pending,now<held.deadline else{return (dx,dy)}
        let oldX=held.joltX,oldY=held.joltY
        held.joltX+=dx;held.joltY+=dy
        let distance=hypot(Double(held.joltX),Double(held.joltY))
        defer {pending=held}
        if distance<=Self.pressJoltPoints {
            held.settleAt=nil
            return nil
        }
        if settlePressJump && distance<=8 {
            let along=Double(oldX)*Double(dx)+Double(oldY)*Double(dy)
            if let until=held.settleAt {
                // A deflection back toward the press can still settle.
                // A second outward report, including a curve, confirms drag.
                if now<until && along<0 {return nil}
            } else if !held.checkedJump && distance>=4 &&
                        (4...8).contains(hypot(Double(dx),Double(dy))) && along<=0 {
                held.checkedJump=true
                held.settleAt=min(held.deadline,now+Self.jumpSeconds)
                return nil
            }
        }
        held.settleAt=nil
        return (held.joltX,held.joltY)
    }

    // A cancelled press keeps its unposted marker until the matching logical
    // up. A disconnect or shortcut must never invent either half of a click.
    mutating func commitPadPress(releasing:Bool,at point:CGPoint,allowed:Bool)->Int64? {
        guard let held=pending else{return nil}
        defer {if releasing {pending=nil}}
        guard allowed,held.time==press,held.point==point,posted,
              !releasing || (inEdge && release != nil) else {cancel();return nil}
        if releasing, let release,release>=held.time,release<held.deadline {
            pairCount=2
        }
        return pairCount
    }

    // A failed down must also suppress any later drag and matching up.
    // On stationary release the pair has already been consumed above.
    mutating func padDownPosted() {pending=nil}

    mutating func cancel() {
        // A native down already delivered must still get a matching up.
        taps.cancel();liftedRun=false;press=nil;release=nil;anchor=nil;inEdge=false;posted=false
    }

    // Preview the same tap sequence without consuming click three while the
    // viewer hit is checked. A different point, release or cancellation wins.
    func thirdPress(at point:CGPoint)->Bool {
        guard allowsThird, !posted, let press, release==nil, let anchor,
              hypot(point.x-anchor.x,point.y-anchor.y)<=4 else{return false}
        var preview=taps
        return preview.edge(down:true,now:press) == .third
    }
    mutating func resumeThirdPress(at point:CGPoint)->Bool {
        guard !inEdge,thirdPress(at:point) else{return false}
        inEdge=true
        return true
    }

    /// A contextual tap posts both events on release. A selection drag posts
    /// down on press. Use the physical clock in either case. — GPT-6.3 Astra
    mutating func beginEdge(down:Bool,now:Double,travel:Double,padLifted:Bool=false,triple:Bool=true,padTouched:Bool=false) {
        touchedEdge=padTouched
        liftedEdge=padLifted
        allowsThird=triple
        if down {
            if press != nil {cancel()}
            press=now;travelAtPress=travel;posted=false
        } else {
            guard press != nil else {cancel();return}
            release=now
            if travel-travelAtPress>4 {cancel();return}
        }
        inEdge=true
    }
    mutating func endEdge() {
        inEdge=false
        guard release != nil else{return}
        if !posted {cancel()} // A scroll or suppressed click breaks the run.
        press=nil;release=nil
    }
    mutating func count(down:Bool,at point:CGPoint,canWait:Bool=false)->Int64 {
        if down {pairCount=1}
        guard inEdge,let press else{cancel();return pairCount}
        // Reuse the receiver's four-point tolerance across the whole run.
        if let anchor,hypot(point.x-anchor.x,point.y-anchor.y)>4 {taps.cancel()}
        if down {
            switch taps.edge(down:true,now:press) {
            case .first: anchor=point;liftedRun=liftedEdge
            case .third: pairCount=allowsThird ? 3 : 1;anchor=nil;liftedRun=false
            case .none:
                if liftedRun && liftedEdge {pairCount=2}
                else if onPadDoubleClick && canWait && touchedEdge && release==nil {
                    pending=PadPress(point:point,time:press)
                }
            }
            posted=true
        } else if let release,posted {
            liftedRun = liftedRun && liftedEdge
            _=taps.edge(down:false,now:release)
        } else {cancel()}
        return pairCount
    }
}

/// Ethan's screenshot mode: "the mouse should move around, even if I wasn't in
/// mouse mode ... you click the bottom button once ... that starts the hold ...
/// when you stop moving it ... that's when we end the drag of the screenshot".
/// Pure ownership state for the receiver. It owns the pointer and the mouse button only
/// while Agentic Mouse's native selection is active, or while a triple-click
/// start waits for it, and never changes the ordinary mouse-follow choice.
///
/// `settle` is a separately owned WandDwellClick: the same stop-to-click
/// algorithm and timing (0.2 s pause after 12 counts of travel), so ending the
/// selection adds no new delay, and the ordinary dwell, which may already be
/// armed, can never end it. A latched drag ends exactly once: by `settle`, by a
/// fresh mouse button press, or by any cancellation (`end`). Physical release of the
/// latching tap never ends it.
/// Ethan (2026-10-30): "triple click enters like normal screenshot mode and
/// it just like enters native macOS screenshot mode and then I just click and
/// hold the mouse button to drag and drop the area naturally". While macOS's
/// own selector is up, the wand aims the pointer (even with mouse follow off)
/// and the wand's mouse button is the native mouse button: down presses, held motion drags, up lets go
/// and macOS captures. Nothing is pressed, finished or repeated automatically.
final class WandScreenshotGesture {
    private(set) var trace:WandCircleTrace?
    var isTracing:Bool {trace != nil}
    func beginTrace(_ path:WandCircleTrace,now:Double) {
        guard phase == .idle,trace == nil else{return}
        trace=path;since=now;lastTelemetry=now
    }
    enum Phase {case idle,pending,aiming,dragging,done}
    /// Previously Bottom.
    enum MouseButton {case pass,consumed,press,release}
    /// Agentic Mouse must report its native selection this soon after a
    /// triple-click request; the wand's motion telemetry must keep arriving.
    static let startSeconds=2.0,telemetrySeconds=0.8
    private(set) var phase:Phase = .idle
    private(set) var shortcut=false
    /// The mouse button is physically down inside screenshot mode, waiting for the
    /// selector before it presses.
    private(set) var pressHeld=false
    /// The press that entered screenshot mode (the triple-click's third, or
    /// one held as the selection started). Its release is never an ordinary
    /// mouse-button edge, even after the mode has ended.
    private(set) var consumeRelease=false
    private(set) var since=0.0,lastTelemetry=0.0
    var ownsPointer:Bool {isTracing || phase == .pending || phase == .aiming || phase == .dragging}
    var dragging:Bool {phase == .dragging}
    /// Triple-click: the native selection was requested. The third press is
    /// consumed; a fresh press drags.
    func requestShortcut(now:Double)->Bool {
        guard phase == .idle else{return false}
        phase = .pending;shortcut=true;pressHeld=false;consumeRelease=true;since=now;lastTelemetry=now
        return true
    }
    /// Agentic Mouse reports an active native selection. Its repeated heartbeat
    /// never resets progress; a spent (`done`) selection is never re-entered.
    /// True when this call hands the pointer to screenshot aiming.
    func contextActive(now:Double,pressed:Bool)->Bool {
        guard !isTracing else{return false}
        switch phase {
        case .idle:
            phase = .aiming;shortcut=false;pressHeld=false;consumeRelease=consumeRelease || pressed
        case .pending:
            phase = .aiming
        default: return false
        }
        since=now;lastTelemetry=now;return true
    }
    func telemetry(now:Double){if ownsPointer {lastTelemetry=now}}
    /// Why screenshot mode must return the pointer now, if it must.
    func expired(now:Double)->String? {
        if phase == .pending && now-since>Self.startSeconds {return "native start timed out"}
        if ownsPointer && now-lastTelemetry>Self.telemetrySeconds {return "telemetry lost"}
        return nil
    }
    /// The release of a consumed triple-click press that could not start.
    func holdRelease(){consumeRelease=true}
    /// One mouse-button edge. Down asks to press (once the selector shows); up
    /// lets go of a drag. Everything else in screenshot mode is consumed.
    /// Previously bottom(down:).
    func mouseButton(down:Bool)->MouseButton {
        guard ownsPointer else {
            if !down && consumeRelease {consumeRelease=false;return .consumed}
            if down {consumeRelease=false}
            return .pass
        }
        if down {
            consumeRelease=false
            guard phase != .dragging else{return .consumed}
            pressHeld=true;return .press
        }
        if consumeRelease {consumeRelease=false;pressHeld=false;return .consumed}
        pressHeld=false
        return phase == .dragging ? .release : .consumed
    }
    /// macOS shows the selector and the mouse button is down: the receiver presses at the shown pointer.
    func latch(now:Double)->Bool {
        guard phase == .aiming,pressHeld else{return false}
        phase = .dragging;since=now
        return true
    }
    /// Return the pointer. True when a native button-down must be lifted.
    /// While the native selection is still active the mode is spent (`done`).
    @discardableResult
    func end(contextActive:Bool,forgetPress:Bool=false)->Bool {
        trace?.finish(capture:false)
        trace=nil
        let wasDragging=phase == .dragging
        // A press still down when the mode ends: its release stays consumed.
        if wasDragging || pressHeld {consumeRelease=true}
        phase = contextActive && phase != .idle ? .done : .idle
        shortcut=false;pressHeld=false
        if forgetPress {consumeRelease=false}
        return wasDragging
    }
}

/// A fast upward cue followed by its slow return scrolls up in released-button
/// HIGH mode. No sample buffer: only the recognised gesture owns the pointer.
final class WandFlickScroll {
    struct Result {let consumesPointer:Bool;let lines:Int32}
    private enum Phase {case idle, flick, armed, scrolling}
    private var phase:Phase = .idle
    private var start=0.0,lastMotion=0.0,travel=0.0,fraction=0.0
    var active:Bool {phase != .idle}
    func reset(){phase = .idle;start=0;lastMotion=0;travel=0;fraction=0}
    func sample(x:Double,y:Double,dt:Double,now:Double,eligible:Bool)->Result {
        let none=Result(consumesPointer:false,lines:0)
        guard eligible,x.isFinite,y.isFinite,dt>0,dt<=0.05,now.isFinite else{reset();return none}
        let upward=y < -55 && abs(y)>abs(x)*1.5
        if upward {
            if phase != .flick {phase = .flick;start=now;travel=0;fraction=0}
            travel += -y*dt;lastMotion=now
            return .init(consumesPointer:true,lines:0)
        }
        guard phase != .idle else{return none}
        if abs(x)>max(15,abs(y)*1.5) || y>55 {reset();return none}
        if phase == .flick {
            if y < -12 && now-start<=0.35 {travel += -y*dt;lastMotion=now;return .init(consumesPointer:true,lines:0)}
            guard travel>=3,now-start<=0.35 else{reset();return none}
            phase = .armed;lastMotion=now
        }
        if y>=1.5 && y<=40 {
            // Begin on the first deliberate return sample, without waiting for
            // enough fractional travel to fill the first native wheel line.
            if phase != .scrolling {fraction=1}
            phase = .scrolling;lastMotion=now
            fraction += y*dt*1.6
            let lines=Int32(min(12,fraction.rounded(.towardZero)))
            fraction -= Double(lines)
            return .init(consumesPointer:true,lines:lines)
        }
        let timeout=phase == .armed ? 0.6 : 0.25
        if now-lastMotion>timeout {reset();return none}
        return .init(consumesPointer:true,lines:0)
    }
}

/// The menu and file watcher use this same store. Unrelated flags survive edits.
final class WandUserOptions {
    let url:URL
    init(url:URL){self.url=url}
    // Ethan calls the whole effect “Power Mode (Magic Trail)”. Until 365
    // both switches had to be on. Preserve a saved Off on either, including
    // installs with just the original trail key. Only write on an actual save.
    static let retiredTrailKey = "pointerTrail"
    private static let powerKey = "wandAnimations"
    private static func unified(_ saved:[String:Any]) -> [String:Any] {
        var values = saved
        if let trail = values.removeValue(forKey: retiredTrailKey) as? Bool {
            values[powerKey] = trail && (values[powerKey] as? Bool ?? true)
        }
        return values
    }

    func read()->[String:Any] {
        guard let data=try? Data(contentsOf:url),data.count<4096,
              let value=try? JSONSerialization.jsonObject(with:data) as? [String:Any] else{return [:]}
        return Self.unified(value)
    }
    func enabled(_ key:String)->Bool {(read()[key] as? Bool)==true}
    func set(_ key:String,_ enabled:Bool)throws {try setValue(key,enabled)}
    /// Reads stay forgiving (a damaged file means defaults), but a write never
    /// replaces an existing file it can't parse: that would silently drop
    /// Ethan's other saved flags. The error reaches the Settings window instead.
    /// — Claude Opus 5.5
    func setValue(_ key:String,_ setting:Any)throws {
        var value:[String:Any]=[:]
        if FileManager.default.fileExists(atPath:url.path) {
            let data=try Data(contentsOf:url)
            guard data.count<4096,let saved=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any] else{
                throw CocoaError(.fileReadCorruptFile,userInfo:[NSFilePathErrorKey:url.path])
            }
            value=Self.unified(saved)
        }
        value[key == Self.retiredTrailKey ? Self.powerKey : key]=setting
        let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys])
        try data.write(to:url,options:.atomic)
    }
}

/// Control schemes are independent of the hardware prototype. Unknown persisted
/// values fall back to V1 so an older installation retains its known behavior.
enum WandControlVersion:Int {
    case pointerV1=1,scrollV2=2,sustainedV3=3
    var usesHeldScroll:Bool {self != .pointerV1}
    static func read(_ value:Any?)->WandControlVersion {
        guard let n=value as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),let v=WandControlVersion(rawValue:n.intValue),n.doubleValue==Double(n.intValue) else{return .pointerV1}
        return v
    }
}

/// Ethan's "drag up or down or left or right ... if I keep it held down ... it
/// keeps scrolling ... ideally at the same speed as the initial drag ... until I
/// let go". Page strokes on either axis keep their speed while
/// the hand rests; another deliberate stroke changes it. Same-direction page
/// flicks add speed. With Smooth scrolling off, sideways swipes end with the
/// stroke, so the app can accept Back/Forward without waiting for button release.
/// Tremor, slow drift, end-of-stroke recoil, follow-through and one-reading knocks
/// are not new strokes. No circle classifier runs.
///
/// This sets wheel velocity only. The pointer stays at its anchor; nothing here
/// delays, buffers or replays pointer motion. The 40 ms average shapes only how
/// quickly the wheel speed follows the hand during a stroke.
final class WandSustainedScroll {
    // V1 still eases repeat acceleration. V2 also accepts a slower repeat after rest.
    var nativeCurveVersion=0 {
        didSet { if oldValue != nativeCurveVersion {quietPage=0;gentleCandidate=false} }
    }
    struct Tuning {
        /// Seconds: exponential average of the angular rate, for wheel speed only.
        var smoothing=0.04
        /// Averaged degrees per second below which the hand is resting.
        var restSpeed=2.5
        /// Degrees per second used for brisk reversal/recoil evidence. Slow
        /// held strokes qualify by coherent distance, without a minimum speed. — GPT-6.1 Sol
        var strokeSpeed=6.0
        /// Degrees of straight travel for the first stroke, then for any stroke
        /// that changes an established velocity.
        var firstTravel=0.6,changeTravel=0.8
        /// Ethan wants even a slow start to move promptly. On a confirmed page a
        /// straight stroke on either axis can earn a pixel with less travel than a line.
        var smoothStartTravel=0.2
        /// Ethan: "I feel like the scroll doesn't trigger slow enough speeds.
        /// It should." With the direction lock on, a slow, very straight first
        /// stroke up or down on a confirmed page starts after half the usual
        /// distance. It must be faster than a resting hand's drift, and it only
        /// counts just after the 220 ms tap decision, so it can't take the
        /// first stroke away from a quick sideways swipe or a tap. The usual
        /// distance still works before then, so nothing starts later.
        var slowStartTravel=0.3,slowStartSpeed=1.0,slowStartHold=0.23
        /// Up or down travel, or time spent scrolling up or down, that makes
        /// the direction certain. A twitch smaller than both can still turn
        /// into a deliberate sideways swipe.
        var lockTravel=2.0,lockSeconds=0.5
        var minimumSeconds=0.03
        /// Net travel / path length: wobble goes back and forth.
        var straightness=0.6
        /// Without a speed floor, slow travel must be more consistently straight
        /// so a resting hand's wandering/tremor cannot choose a scroll direction. — GPT-6.1 Sol
        var slowStraightness=0.9
        /// cos(60 degrees): turning further from a stroke's direction ends it.
        var turnCosine=0.5
        /// A stroke ends when its averaged rate falls below this share of its peak.
        var endShare=0.35
        /// A same-direction restroke takes its own speed after passing its peak.
        var settleShare=0.7
        /// A same-direction restroke must rise to this multiple of its starting
        /// rate, so a stroke's decaying or creeping tail never lowers its speed.
        var riseFactor=2.5
        /// A direction change starting this soon after a stroke ends is probably
        /// recoil: it needs this share of that stroke's travel, within a bound.
        var recoilSeconds=0.4,recoilShare=0.55,recoilMaxTravel=3.0
        /// tan(30 degrees): a stroke closer than this to an axis scrolls only that axis.
        var axisSnap=0.577
        /// Output directions this close keep the established direction.
        var sameDirectionCosine=0.9
        /// Averaged motion within this cosine of the scroll direction is its tail.
        var forwardCosine=0.7
        /// Receiver seconds without readings that end the current measurement.
        var gapSeconds=0.25
        /// Base speed mapping: min(ordinaryMaxRate, stroke speed x lines per
        /// degree). Page fine control scales its low end below the plateau.
        var ordinaryMaxRate=120.0
        /// Ethan found page scrolling too fast at low speed after the wheel
        /// transport change. Ease small page strokes in at half gain, reaching
        /// the original mapping by its plateau. Horizontal history gestures
        /// retain their independently tested curve; this adds no input delay.
        var pageLowSpeedGain=0.5
        /// Ethan, 2026-10-31: "sensitivity at low scroll speed or maybe overall
        /// can still be faster". Increase the earlier 1.3 gain to 1.7, including each added flick
        /// and the ceiling, without changing stroke recognition or sideways
        /// history gestures. The gentle low-speed curve keeps the same shape.
        var pageSensitivity=1.7
        /// Ethan, 2026-10-30: "the highest isn't fast enough ... it should be
        /// like much faster if you want to do like a huge scroll", then "I just
        /// wanted to add like extra sensitivity at the faster speeds. Did you
        /// have to change like the normal behavior?" Only strokes faster than
        /// highSpeedFrom (degrees per second) exceed the original mapping. The
        /// extra rate starts flat and grows with the square of the excess,
        /// reaching maxRate at highSpeedFull.
        var highSpeedFrom=120.0,highSpeedFull=240.0
        /// Page (vertical and diagonal) wheel lines per second at highSpeedFull.
        /// Ethan, 2026-10-30: the maximum page scroll was still "not enough",
        /// with no change asked to the normal range: 600 became 1200. Everything up
        /// to highSpeedFrom, including the 120 plateau, is unchanged.
        var maxRate=1200.0
        /// The extension top under the horizontal gain, kept at the validated
        /// Receiver 135 value so sideways swipes keep exactly that strength.
        var horizontalCurveMaxRate=600.0
        /// Ethan, 2026-10-30, on the native Back/Forward edge peek: "it's just
        /// not sensitive enough when doing those trackpad swipes". A stroke that
        /// scrolls only horizontally gets up to this multiple of the vertical
        /// rate above, never beyond horizontalMaxRate, and never below the page
        /// rate. Vertical and diagonal strokes keep the page curve exactly. It scales velocity only: same timing,
        /// no buffer, no catch-up. The receiving app still decides scroll or history.
        /// After the 2.5x build worked in Chrome but needed "extreme swipe radii",
        /// Ethan asked for "maybe five times" more: 12.5, and a ceiling five times
        /// the shared maxRate, so stronger strokes are not clamped back to 600.
        var horizontalGain=12.5
        /// Horizontal-only wheel lines per second (30,000 points per second).
        /// Separate from the page maxRate for vertical and diagonal.
        var horizontalMaxRate=3000.0
        /// Degrees per second: the extra horizontal rate eases in (smoothstep)
        /// from none at horizontalGainFrom to all of it at horizontalGainFull, so
        /// fine horizontal strokes keep the ordinary mapping.
        var horizontalGainFrom=8.0,horizontalGainFull=30.0
        /// tan(20 degrees): a stroke this close to level gets all of it. It fades
        /// to none at the axisSnap boundary, where diagonal scrolling begins, so
        /// the rate is continuous across that boundary.
        var horizontalGainLevelSlope=0.364
    }
    /// Counts for the opt-in per-hold diagnostic line. No positions or coordinates.
    struct Summary:Equatable {
        var strokes=0,directionChanges=0,speedChanges=0,ignoredRecoils=0
        /// Sideways movements the direction lock kept away from the page.
        var ignoredSideways=0
        var peakRate=0.0
    }
    /// Native sideways swipes end at the measured stroke's end, while the
    /// physical button can stay held for another distinct swipe.
    enum HorizontalBoundary {case ended,cancelled}
    private var horizontalBoundary:HorizontalBoundary?
    func takeHorizontalBoundary()->HorizontalBoundary? {defer{horizontalBoundary=nil};return horizontalBoundary}
    private(set) var velocityX=0.0,velocityY=0.0
    private(set) var summary=Summary()
    let tuning:Tuning
    static let pagePixelsPerLine=10.0
    static let smoothInterval=0.01
    // Ethan liked the fast wheel response before the pixel trial. Below one
    // whole notch per normal tick it leaves gaps, so keep the finer steps there.
    static let wheelInterval=0.02
    // Ease each extra flick into its new speed across several wheel ticks.
    // Starting, changing direction and releasing never wait for this.
    static let extraFlickSeconds=0.090
    // Ethan's native scroll curve softens extra page flicks and lets a
    // fresh gentle stroke slow the page without reversing direction. Keep
    // the first stroke, vertical wheel, diagonal vector, swipe phases and
    // cancellation unchanged. No delayed input or timer. — GPT-6.3 Astra
    static let nativeRiseSeconds=0.080
    static func nativeRiseShare(_ elapsed:Double)->Double {
        let u=min(1,max(0,elapsed/nativeRiseSeconds))
        return u*(1.5-0.5*u)
    }
    static let fineRate=10.0
    // Chromium's WebMouseWheelEventBuilder uses point deltas for precise
    // input but kScrollbarPixelsPerCocoaTick for a line. The existing target
    // probe identifies these hosts without extra work on the input thread.
    static let chromiumPixelsPerLine=40.0
    // Historical vertical output units only. Keep horizontal swipe phases,
    // cancellation and the independent brake and direction decisions.
    var smoothPageVersion=0
    var hasChromiumWheel=false
    private func pixelScale(rate:Double)->Double {
        guard hasChromiumWheel else{return Self.pagePixelsPerLine}
        // Keep Ethan's slow feel. Match the native wheel progressively, so
        // an extra flick doesn't land on a fourfold jump at the handoff.
        let u=min(1,max(0,(rate-Self.fineRate)/(1/Self.wheelInterval-Self.fineRate)))
        return Self.pagePixelsPerLine+(Self.chromiumPixelsPerLine-Self.pagePixelsPerLine)*u*u*(3-2*u)
    }
    // Ethan, on Codex and Chrome: "do the precise pixel movements, like a bit
    // of more of a ramp up before the normal scrolling takes over ... less of
    // a jump of speed". Precise steps are 10 px a line, but those apps draw a
    // wheel line as 40 px, so passing 10 lines/s was a fourfold jump. Stay in
    // pixels until a normal tick is a whole wheel line, growing 10 to 40 px on
    // the way. V1 uses this curve for every stroke. — Claude Opus 5.6
    var hasPageRamp=false
    var pageRampVersion=0

    // Ethan: "if I start scrolling with a flick ... normal scroll events".
    // A new hold starts on the wheel unless it's a crawl. Ease into the
    // pixel curve over the first halving of actual page speed. A tiny brake
    // mustn't change 40 px/line to 10 at once. Keep the blend on a boost,
    // unlike preciseReturn, which ends when a new stroke takes over.
    private var rampProgress=0.0
    private func notePageBrake(from speed:Double,to next:Double) {
        guard hasPageRamp,hasChromiumWheel,pageRampVersion != 1,
              hasPaidFirstLine,rampProgress<1,next<speed else{return}
        // Above the handover both curves already agree. Measure slowing
        // by ratio so neither report rate nor time spent still matters.
        if speed>=1/Self.wheelInterval || next<=speed/2 {rampProgress=1}
        else {rampProgress=min(1,rampProgress+log2(speed/next))}
    }
    /// Pixels per line while the ramp owns this step. Nil leaves the old units.
    var pageRampScale:Double? {
        guard hasPageRamp,hasChromiumWheel,velocityX==0,velocityY != 0,
              abs(velocityY)<1/Self.wheelInterval else{return nil}
        let rate=abs(velocityY)
        if pageRampVersion==1 || rampProgress>=1 {return pixelScale(rate:rate)}
        if rampProgress==0 {return rate<=Self.fineRate+1e-9 ? Self.pagePixelsPerLine:nil}
        let blend=rampProgress*rampProgress*(3-2*rampProgress)
        return Self.chromiumPixelsPerLine+(pixelScale(rate:rate)-Self.chromiumPixelsPerLine)*blend
    }
    // Scale of the last ramp step (nil after a wheel step), and whole-line
    // travel in pixels that the wheel had not sent when the ramp took over.
    private var rampScale:Double?,rampDebt=0.0
    /// Keep unsent travel at the distance it had when it was earned. A leftover
    /// part of a pixel stays that size as the scale grows. Up to a line left by
    /// the wheel is set aside, so it can't land as one jump during a brake.
    private func carryRamp(to next:Double?) {
        guard hasPageRamp,hasChromiumWheel else{return}
        // A stop, turn or sideways swipe owes nothing to the old movement.
        if velocityX != 0 || abs(velocityY)<1e-9 || rampDebt*velocityY<0 {rampDebt=0}
        if let last=rampScale {
            let pixels=fractionY*last
            if let next {fractionY=pixels/next}
            else {fractionY=(pixels+rampDebt)/Self.chromiumPixelsPerLine;rampDebt=0}
        } else if next != nil {
            rampDebt=fractionY*Self.chromiumPixelsPerLine;fractionY=0
        }
        rampScale=next
    }
    var hasScrollBrake=false
    var hasRelativeBrake=false
    var hasNativeScrollCurve=false
    /// Ethan: "when I'm scrolling up and down, it sometimes does back and
    /// forth ... Because I think I just like moved the one to the side a bit
    /// ... it like locks onto a direction once it's like really like
    /// recognized that you're actually scrolling in a direction."
    ///
    /// Once up or down is certain, this hold stays on up and down. A stroke
    /// that moves more sideways than up or down is ignored and the page keeps
    /// its speed, so it can never open Back or Forward. A leaning stroke counts
    /// for its up or down part. Only a fresh hold unlocks it. A hold that
    /// starts sideways or diagonally behaves as before, and nothing here waits:
    /// the lock is decided from strokes that are already scrolling.
    /// — Claude Opus 5.6
    var hasScrollDirectionLock=false
    private(set) var directionLocked=false
    private var verticalTravel=0.0,verticalSeconds=0.0
    // A stroke between 30 and 45 degrees off vertical, reduced by the lock to
    // the same up or down speed it would have had as a diagonal.
    private var leaning=false
    var hasSmoothPageScroll=false
    var hasConfirmedPage=false
    // A short, straight page stroke can be over before the hold matures.
    // Remember evidence alone, never a queue of movement to replay. A bump,
    // diagonal, reversal or telemetry break must not pay for the next stroke.
    private struct SmallPage {
        var y=0.0,path=0.0,largest=0.0,seconds=0.0,peak=0.0,quiet=0.0
        var samples=0
        mutating func observe(x:Double,y dy:Double,dt:Double,minimum:Double) {
            if hypot(x,dy)<minimum {
                quiet+=dt
                if quiet>0.18 {self=SmallPage()}
                return
            }
            if quiet>0.03 || dy*y<0 {self=SmallPage()}
            guard abs(dy)>=minimum,abs(x)<=abs(dy)*0.55 else{self=SmallPage();return}
            let distance=hypot(x,dy)*dt
            quiet=0;samples+=1;seconds+=dt;y+=dy*dt;path+=distance
            peak=max(peak,abs(dy));largest=max(largest,distance)
        }
        func clear(_ travel:Double)->Bool {
            samples>=5 && seconds>=0.055-1e-9 && abs(y)>=travel &&
                abs(y)>=WandEarlyScrollIntent.axisShare*path &&
                largest<=WandEarlyScrollIntent.maximumStepShare*path
        }
    }
    private var smallPage=SmallPage()
    private(set) var usedSmallPage=false
    // Keep the usual first line, gain and continuation. No additional
    // speed mode: this only recovers the first, previously missed stroke.
    func acceptSmallPage(afterHold:Bool=false) {
        guard !hasSmoothPageScroll,(hasConfirmedPage || afterHold),hasScrollDirectionLock,
              summary.strokes==0,smallPage.clear(tuning.slowStartTravel) else{return}
        usedSmallPage=true;establishingReference=true
        moving=false;stroking=true;directionX=0;directionY=smallPage.y<0 ? -1:1
        strokeX=0;strokeY=smallPage.y;peak=smallPage.peak;leaning=false
        outputX=0;outputY=directionY;initialY=directionY;summary.strokes=1
        apply()
        if smallPage.quiet>0 {finishStroke(cancelled:false)}
    }
    func repeatsPage(sign:Double)->Bool {
        guard smallPage.clear(tuning.slowStartTravel),sign*smallPage.y>0,
              velocityX==0,summary.strokes<=1,smallPage.quiet<=0.08 else{return false}
        return velocityY==0 || sign*velocityY>0
    }
    private(set) var sentPixels=false
    private var lastPageSpeed=0.0
    var lightSpeed:Double { lastPageSpeed>0 ? lastPageSpeed : hypot(velocityX,velocityY) }
    private var rise:(from:Double,elapsed:Double)?
    private var stillSeconds=0.0,quietPage=0.0
    private var gentleCandidate=false
    // Ethan tried braking on a ~26 line/s page. A quiet turn or a short,
    // steady return could reverse it. During ONE hold, remember the page
    // direction even at rest. Earlier versions could turn in a single
    // stroke. Latest reserves the entire first return for speed control.
    // The brake uses raw vertical hand travel, independent of the speed
    // curve, so it still works when averaging lags behind the hand. — GPT-6.3 Astra
    private(set) var canBrake=false
    private(set) var isBraking=false
    private static let gentleLimit=30.0
    private static let reversalThreshold=32.0
    // A deliberate turn used to have to stay above 45°/s on *every*
    // reading, even after the normal stroke checks passed. Ethan wants
    // the old quick turn back without letting a long brake reverse a page.
    // Keep steady returns through 32°/s on the braking side. Once braking, require
    // a fresh burst compared to the hand, never to the shrinking page speed.
    // V1–V3 turned as the hand matched or approached the original speed.
    // Page speed is not that reference: a long brake can nearly stop a page.
    // Only the first accepted stroke in a direction (including its rising
    // peak) sets the reference. Quiet, braking and boosts do not replace it.
    private(set) var referenceSpeed=0.0
    private var establishingReference=false
    private var returnPace=0.0
    // Ethan heard about two wheel steps a second just before the page
    // stalled. Use the existing pixel transport only for the low-speed
    // portion of this return. Keep its residual in lines across unit changes.
    private(set) var preciseReturn=false
    private var buildingReverse=false
    // V1 is the original 303–305 transition. Only the last part of
    // a continued gentle return changes. Keep the original speed on
    // the far side of zero and the ordinary first step. — GPT-6.3 Astra
    var brakeVersion=0
    private var shortBrake:Bool {brakeVersion==1 || brakeVersion==2}
    private var brakeQuiet=0.0,returnLimit=0.0,returnDuration=0.0
    var relativeBrakeVersion=0 {
        didSet {if oldValue != relativeBrakeVersion {forgetPageEnd()}}
    }
    private var dipSeconds=0.0,reverseDebt=0.0
    private static let creepSpeed=4.0
    private static let creepSlope=creepSpeed*log(2.0)/halfSpeedDegrees
    private var fastReturn=false
    private static let halfSpeedDegrees=1.6
    private var returnTravel=0.0,returnPeakStep=0.0,returnAllowance=0.0
    private var flickTravel=0.0,flickPeakStep=0.0
    // Ethan: "If I start accelerating and I surpass, I don't know, the initial
    // scroll speed, it should start scrolling the other direction a bit sooner."
    // A return that is clearly speeding up towards the first stroke's speed is
    // already a turn. A steady return, however long, still only brakes. This
    // reads past readings alone: no timer, and it never holds a reading back.
    // V1 and V2 keep waiting for the full matching flick. — Claude Opus 5.6
    // Ethan: the first counterstroke may be as fast as the original hand
    // movement even when he only wants to brake. V4 allows a much faster
    // return to turn immediately. V5 always needs a second flick, even
    // after a slow start. Releasing starts a new gesture. — GPT-6.3 Astra
    private var brakeFirst:Bool {hasRelativeBrake && !shortBrake && brakeVersion != 3 && !(1...3).contains(relativeBrakeVersion)}
    private var needsSecondFlick:Bool {brakeFirst && relativeBrakeVersion != 4}
    // Ethan: "if I've already slowed it down and it's going much slower and
    // then I flick it in the other direction, it doesn't change direction at
    // all." V5 needed the hand to drop to half its strongest pace for 45 ms
    // first. V6 also accepts a clear surge after sustained control
    // that really slowed the page, with no dip needed. — Claude Opus 5.6
    private var turnsAfterControl:Bool {needsSecondFlick && relativeBrakeVersion != 5}
    // V7: Ethan wants an easier second flick, but only AFTER the page
    // actually slowed. Keep the old rule available without a timing change.
    private var easierSecondFlick:Bool {turnsAfterControl && relativeBrakeVersion != 6}
    // Ethan only wants a new flick to turn if the scroll was already
    // creeping. Use the brake's existing four lines/sec, before any pixel
    // conversion. A third of a fast scroll can still be much too fast.
    private var needsCrawl:Bool {easierSecondFlick && relativeBrakeVersion != 7}
    private var fineBrake:Bool {needsCrawl && relativeBrakeVersion != 8}
    // Page speed the last accepted stroke set, before any braking.
    private var brakeStart=0.0
    private var counterstroke=Counterstroke()
    // Ethan wants the next flick to leave the bottom (or top) even when
    // the held speed is high. Only a real bar can establish that the page
    // has already stopped. Keep the speed, output and V8 brake intact.
    typealias EdgeReader = (CGPoint,Int32,Bool,@escaping (UInt?,Double)->Void)->Void
    var readPageEdge:EdgeReader?
    private var pageOwner:Int32?
    private var edgeEpoch:UInt=0, edgeBusy=false, nextEdgeCheck=0.0
    private var edgePoint:CGPoint?, edgeSign=0
    private struct EndOfPage {
        var bar:UInt?, confirmedAt = -Double.infinity
        var readings=0, quiet=0.0
        var stroke=false, pulse=Counterstroke()
        mutating func observe(_ id:UInt?,at time:Double) {
            // Read only after a real wheel event, never on a tap.
            // A new target, a bounce or a growing page starts over.
            if bar != id || time-confirmedAt>0.24 || id==nil {
                readings=0;stroke=false;pulse=Counterstroke()
            }
            bar=id
            if id != nil {readings=min(3,readings+1);confirmedAt=time}
        }
        mutating func move(x:Double,y:Double,dt:Double,now:Double,back:Bool,rest:Double)->Bool {
            let settled=quiet>=0.055
            let fresh=readings==3 && now>=confirmedAt && now-confirmedAt<=0.20
            if hypot(x,y)<rest {
                quiet=min(0.1,quiet+dt);stroke=false;pulse=Counterstroke()
                return false
            }
            quiet=0
            // Establish permission only on a new stroke, using evidence
            // already present before it began. Never replay a late reply.
            guard fresh,back,abs(x)<=abs(y) else{stroke=false;pulse=Counterstroke();return false}
            if settled {stroke=true}
            if stroke {pulse.edgeFlick(abs(y),dt:dt)}
            return settled
        }
    }
    private var edge=EndOfPage()
    private var atPageEnd:Bool {edge.stroke && edge.pulse.qualifies(tuning)}
    private var checksPageEnd:Bool {
        fineBrake && hasScrollBrake && canBrake &&
            hasConfirmedPage && pageOwner != nil && readPageEdge != nil
    }
    private func forgetPageEnd() {
        edgeEpoch &+= 1;edge=EndOfPage();edgeSign=0;edgePoint=nil
    }
    func bindPage(_ owner:Int32?) {
        forgetPageEnd()
        pageOwner=owner
    }
    func postedWheel(x:Int32,y:Int32,at point:CGPoint,now:Double) {
        guard checksPageEnd,x==0,y != 0,
              velocityX==0,Double(y)*velocityY>0,point.x.isFinite,point.y.isFinite else {
            if edgeSign != 0 {forgetPageEnd()}
            return
        }
        let sign=y>0 ? 1 : -1
        if edgeSign != sign || edgePoint != point {
            forgetPageEnd();edgeSign=sign;edgePoint=point
        }
        checkPageEnd(now)
    }
    private func checkPageEnd(_ now:Double) {
        guard !edgeBusy,now>=nextEdgeCheck,checksPageEnd,let pageOwner,let readPageEdge,
              let point=edgePoint,velocityX==0,Double(edgeSign)*velocityY>0 else{return}
        edgeBusy=true;nextEdgeCheck=now+0.10
        let epoch=edgeEpoch
        readPageEdge(point,pageOwner,edgeSign>0) { [weak self] bar,received in
            guard let self else{return}
            self.edgeBusy=false
            guard epoch==self.edgeEpoch,self.checksPageEnd else{return}
            let fresh=received>=now && received-now<=0.06
            self.edge.observe(fresh ? bar:nil,at:now)
        }
    }

    private struct Counterstroke {
        private var last=0.0,pace=0.0,steady=0.0,softer=0.0
        private var low=0.0,valley=0.0,paid=false
        private var pulseSeconds=0.0,travel=0.0,largest=0.0
        private(set) var pulsePeak=0.0
        private(set) var renewed=false
        private(set) var canCross=false
        private var level=0.0,control=0.0,controlled=false
        private var recent=0.0,settled=0.0,controlPace=0.0,easingFor=0.0
        // Separate a renewed flick from a continuous acceleration, a one-frame
        // dent, or the tail of the first brake. Anchor to the old pace before
        // spending this reading. A flick never supplies its own qualification.
        private mutating func afterBraking(_ rate:Double,dt:Double,share:Double)->Double {
            // Keep the previous steady pace through a dent in one push. If
            // the gentler pace lasts, use that for a new flick. This protects
            // a single hard return even when it has already stopped the page.
            let reference=max(recent,controlPace)
            let threshold=controlled ? max(8,1.4*reference,reference+5):Double.infinity
            if rate>=threshold {return threshold}
            let prior=recent
            let supported=max(min(last,rate),min(prior,max(last,rate)))
            recent+=(supported-recent)*(1-exp(-dt/0.05))
            if paid && rate>=1 && abs(rate-prior)<=max(0.8,0.16*prior) {
                settled+=dt
                if settled>=0.10 && share<=1.0/3 {
                    controlled=true
                    controlPace=recent
                }
            } else {settled=0}
            if controlled {
                easingFor = rate<controlPace*0.8 ? easingFor+dt:0
                if easingFor>=0.08 {controlPace=recent;easingFor=0}
            }
            return threshold
        }
        /// The hand has finished one brake, so a new push is not its recoil.
        var separated:Bool {renewed || controlled}
        func qualifies(_ tuning:Tuning)->Bool {
            pulsePeak>0 && pulseSeconds+1e-9>=tuning.minimumSeconds && travel>=tuning.changeTravel &&
                travel-largest>=0.5*tuning.changeTravel
        }
        // For V5 a fast brake can use up the entire scroll. Nothing left
        // over from it should count towards the next flick. Judge the new
        // rise against recent hand motion even after slow fine adjustments,
        // independent of the starting speed or remaining page speed. — GPT-6.3 Astra
        // `pageShare` is what is left of the page's speed. V5 passes nil.
        mutating func secondFlick(_ rate:Double,dt:Double,braking:Bool,pageShare:Double?,easier:Bool,canTurn:Bool)->Bool {
            defer {last=rate}
            if braking {paid=true}
            let supported=min(rate,last)
            if !renewed {
                pace=max(pace,supported)
                // Ignore the short recoil that can follow the opening flick.
                if pace>0 && rate>pace*0.5 {steady+=dt}
                // Latest requires a real lull, or the settled speed control
                // above. A brief halfway dip is still part of one brake.
                let lull=easier ? min(8,pace*0.28):pace*0.5
                if paid && steady>=0.045 && pace>0 && rate<=lull {
                    low+=dt
                    // A single deep dip cannot lower the whole valley.
                    let floor=max(last,rate)
                    valley=low<=dt ? floor:min(valley,floor)
                    if low>=0.045 && (!easier || (pageShare ?? 1)<0.99) {
                        renewed=true
                        renewedThreshold=max(8,min(14,1.2*pace))
                    }
                } else {low=0}
            }
            if renewed {valley=min(valley,max(rate,last))}
            var threshold=renewed ? max(renewedThreshold,2*valley,valley+6):Double.infinity
            if let pageShare {
                if easier {
                    threshold=renewed ? max(8,1.5*valley,valley+5):Double.infinity
                    threshold=min(threshold,afterBraking(rate,dt:dt,share:pageShare))
                } else {threshold=min(threshold,surgeThreshold(rate,dt:dt,pageShare:pageShare))}
            }
            if !canTurn {
                // Keep the braking history, but spend neither a prior lull
                // nor a surge that itself takes us down to a crawl. Both
                // routes must earn fresh evidence at the slower speed.
                renewed=false;low=0;controlled=false;settled=0;controlPace=0;easingFor=0
                countPulse(false,rate:rate,dt:dt)
                return false
            }
            let starting=rate>=threshold && pulseSeconds==0
            countPulse(rate>=threshold,rate:rate,dt:dt)
            return starting
        }
        /// The pace that counts as a new push after sustained control. Infinite
        /// until the hand has held a settled pace and the page is down to a
        /// third of its speed. A quick first brake or ramp outruns its own
        /// recent pace, so it earns no control time. A steady hard brake can
        /// earn it, but its own pace is then what a new push has to beat.
        private mutating func surgeThreshold(_ rate:Double,dt:Double,pageShare:Double)->Double {
            // Never below V5's strictest pace after a pause.
            let threshold=controlled ? max(14,1.75*level,level+10):Double.infinity
            // The push being judged must not raise the pace it is judged against.
            if rate>=threshold {return threshold}
            // Two readings must agree before the recent pace moves, so a lone
            // spike or dip is ignored. It falls more slowly than it rises: a
            // short dent or fading tail cannot make the same pace look new.
            let supported=min(last,rate),ceiling=max(last,rate)
            if supported>level {
                // A renewed push can build over several frames. After fine
                // control, let its leading edge outrun the reference pace.
                level+=(supported-level)*(1-exp(-dt/(controlled ? 0.24:0.08)))
            }
            else if ceiling<level {level+=(ceiling-level)*(1-exp(-dt/0.15))}
            if rate>=1 && rate<=1.35*level {
                control+=dt
                // Judge the page here, before a push. The push's own braking
                // must not supply the slowdown that lets it turn.
                if control>=0.12 && pageShare<=1.0/3 {controlled=true}
            }
            return threshold
        }
        mutating func edgeFlick(_ rate:Double,dt:Double) {
            countPulse(rate>=8,rate:rate,dt:dt)
            last=rate
        }
        private mutating func countPulse(_ active:Bool,rate:Double,dt:Double) {
            if active {
                if pulseSeconds>0 {pulsePeak=max(pulsePeak,min(last,rate))}
                let step=rate*dt
                pulseSeconds+=dt;travel+=step;largest=max(largest,step)
            } else {
                pulseSeconds=0;travel=0;largest=0;pulsePeak=0
            }
        }
        // V4 keeps its original fast turn, easing and expiry rules. — GPT-6.3 Astra
        mutating func observe(_ rate:Double,dt:Double,reference:Double,braking:Bool) {
            if braking {paid=true}
            defer {last=rate}
            var target=reference+min(60,max(6,0.5*reference))
            if pace>0 && rate<=0.5*pace {
                valley=low==0 ? rate:min(valley,rate)
                low+=dt
                if low>0.45 {self=Counterstroke();return}
            } else {
                if low>=0.045 {pace=0;steady=0;paid=false;softer=0}
                low=0
            }
            if !renewed && paid && steady>=0.08 && low>=0.045 {
                renewed=true
                // Compare with the return as well. Repeated gentle taps of
                // the same strength should not look like a deliberate turn.
                renewedThreshold=max(6,min(0.55*reference,30),1.7*valley,valley+5,min(0.7*reference,1.45*pace))
                renewedLife=0.4
            }
            if renewed {
                renewedLife-=dt
                if renewedLife<=0 {renewed=false}
                else {target=min(target,renewedThreshold)}
            }
            countPulse(rate>=target,rate:rate,dt:dt)
            // Keep paying the brake as usual. A brief fast dab can spend
            // all of it. Crossing zero gently requires continued effort,
            // never a fading tail, a pause or banked distance from the dab.
            if rate>=1 && low==0 {
                let supported=min(last,rate)
                // A gentler, steady push can still cross. A decaying flick
                // cannot carry its earlier peak or its surplus past zero.
                softer = rate<0.70*pace ? softer+dt:0
                if softer>=0.06 || (pace>0 && supported>2*pace) {
                    steady=0;pace=0;softer=0
                }
                pace=max(pace,supported)
                steady+=dt
            }
            canCross=steady>=0.20 && rate>=0.70*pace
        }
        private var renewedThreshold=0.0,renewedLife=0.0
    }
    private var turnsSooner:Bool {!brakeFirst && hasRelativeBrake && !(1...2).contains(relativeBrakeVersion) && brakeVersion != 3}
    private struct Climb {
        private var rate=0.0,pace=0.0,low=0.0,jump=0.0,seconds=0.0,reference=0.0
        private var near=0.0,largest=0.0,nearSeconds=0.0
        private(set) var travel=0.0
        mutating func observe(rate next:Double,step:Double,dt:Double,reference target:Double) {
            // Falling away ends the climb, including straight after a knock.
            guard rate>0,next>=0.7*rate else {
                self=Climb();rate=next;pace=next;low=next;travel=step
                return
            }
            // Only a recent rise counts. A return that levelled off is steady.
            let fade=exp(-dt/0.2)
            jump=max(jump*fade,next-rate)
            low=min(next,next-(next-low)*fade)
            pace+=(next-pace)*(1-exp(-dt/0.03))
            rate=next;reference=target;seconds+=dt;travel+=step
            // Close to the first stroke's speed, and at this rate of climb
            // about to reach it. Once it is faster, that is enough.
            let soon=max(next,next+1.5*(next-pace))
            if target>0,next>=0.75*target,soon>=target {
                near+=step;largest=max(largest,step);nearSeconds+=dt
            } else {near=0;largest=0;nearSeconds=0}
        }
        /// A knock gets there in one leap, or is over within 17 ms. A real
        /// climb is spread over several readings and keeps covering distance.
        func isClear(travel needed:Double,over minimum:Double)->Bool {
            guard seconds>=minimum,nearSeconds>=0.017,near-largest>=needed else{return false}
            let rise=rate-low
            return rise>=0.25*reference && jump<=0.5*rise
        }
    }
    private var climb=Climb(),turnReference=0.0
    private var reverseFlick:Bool {
        if brakeFirst {return counterstroke.qualifies(tuning) || atPageEnd}
        // Don't let a single bad sample on a long, gentle return count as
        // a flick. The normal stroke still has to clear its recoil check.
        if flickTravel>=tuning.changeTravel && flickTravel-flickPeakStep>=0.5*tuning.changeTravel {return true}
        return climb.isClear(travel:0.25*tuning.changeTravel,over:tuning.minimumSeconds)
    }
    /// The page has already eased through zero, and the hand is now asking for
    /// a normal scroll that way. Carry on as an ordinary stroke from the speed
    /// it has, with no first-line step and no travel paid twice.
    private func quickenTurn(y:Double,dt:Double) {
        let travel=max(climb.travel,flickTravel)-abs(y)*dt
        buildingReverse=false;moving=false;stroking=true;leaning=false
        directionX=0;directionY=velocityY<0 ? -1:1
        outputX=0;outputY=directionY
        strokeX=0;strokeY=directionY*max(0,travel);peak=max(0,rateY*directionY)
        base=abs(velocityY);settling=true;keepOutput=false;establishingReference=true
        if (hasNativeScrollCurve || hasSmoothPageScroll) && lastPageSpeed>0 {rise=(lastPageSpeed,0)}
        // Still the same return, so it counts as a new speed, not a new stroke.
        summary.speedChanges+=1
        apply()
    }
    private func clearReturn(keepGesture:Bool=false) {
        if !keepGesture {counterstroke=Counterstroke()}
        returnDuration=0;dipSeconds=0;reverseDebt=0;isBraking=false;returnTravel=0;returnPeakStep=0;flickTravel=0;flickPeakStep=0
        returnPace=0;fastReturn=false;climb=Climb()
    }
    private func endBrake() {
        brakeQuiet=0;preciseReturn=false;buildingReverse=false;turnReference=0
        canBrake=false;referenceSpeed=0;brakeStart=0;establishingReference=false;clearReturn()
    }
    private func observeReturn(x:Double,y:Double,dt:Double) {
        guard canBrake else{return}
        let rate=abs(y)
        // Receiver 292 and 295 compared the return only after the
        // ordinary recoil test. Selecting those versions explicitly
        // restores that boundary. Current gestures never use this gate.
        if shortBrake {
            if brakeVersion==2 && y*velocityY<0 && rate>=1 && rate<=returnLimit && abs(x)<=tuning.axisSnap*rate {
                returnTravel+=rate*dt;returnDuration+=dt;returnPeakStep=max(returnPeakStep,rate*dt)
            } else {returnTravel=0;returnDuration=0;returnPeakStep=0}
            if hypot(x,y)<1 {
                brakeQuiet+=dt
                if brakeQuiet+1e-9 >= (brakeVersion==1 ? tuning.minimumSeconds:0.085) {
                    if isBraking {moving=false}
                    endBrake()
                }
            } else {brakeQuiet=0}
            return
        }
        let quicker=hasRelativeBrake && relativeBrakeVersion != 1
        if brakeFirst {
            let back=buildingReverse ? y*velocityY>0:y*velocityY<0
            // Small corrections on either side of rest can separate
            // strokes. A committed boost starts a fresh brake in apply().
            // On Latest, slow sideways drift during fine control is the same:
            // it must not erase the control that came before it.
            let easing=needsSecondFlick && rate<tuning.strokeSpeed &&
                (turnsAfterControl ? abs(x)<tuning.strokeSpeed : !back && abs(x)<tuning.restSpeed)
            if (back && abs(x)<=(directionLocked ? rate:tuning.axisSnap*rate)) || hypot(x,y)<tuning.restSpeed || easing {
                if needsSecondFlick {
                    let share:Double?=turnsAfterControl ? (brakeStart>0 ? abs(velocityY)/brakeStart:1):nil
                    let canTurn = !needsCrawl || abs(velocityY) <= Self.creepSpeed
                    if counterstroke.secondFlick(back ? rate:0,dt:dt,braking:isBraking,pageShare:share,
                                                easier:easierSecondFlick,canTurn:canTurn) {moving=false}
                } else {
                    let newPush=counterstroke.renewed
                    counterstroke.observe(back ? rate:0,dt:dt,reference:buildingReverse ? turnReference:referenceSpeed,braking:isBraking)
                    if counterstroke.renewed && !newPush {moving=false}
                }
            } else {counterstroke=Counterstroke()}
        }
        if quicker && (buildingReverse || returnTravel>0) {
            // One soft reading used to re-charge the full recoil distance.
            // Retain only evidence across a brief dip. Contrary travel costs
            // the same distance on return. Noise cannot ratchet across zero.
            let signed=buildingReverse ? y*velocityY : -y*velocityY
            if rate<1 || (signed<=0 && rate<min(referenceSpeed,4)) {
                climb=Climb()
                dipSeconds+=dt
                if dipSeconds<=0.04 {
                    if signed<=0 {reverseDebt+=rate*dt}
                    return
                }
            } else {dipSeconds=0}
        }
        let paid=min(rate*dt,reverseDebt)
        reverseDebt-=paid
        if buildingReverse {
            // Only actual continued travel grows the newly reversed speed.
            // A stop keeps the speed reached. A fresh stroke uses normal
            // recognition, with no stored distance or movement to replay.
            if y*velocityY>0,rate>=1,abs(x)<=(directionLocked ? rate:tuning.axisSnap*rate) {
                let prior=abs(velocityY)
                let next=min(linesPerSecond(peak:rate),prior+Self.creepSlope*(rate*dt-paid))
                velocityY=copysign(max(prior,next),velocityY)
                referenceSpeed=max(referenceSpeed,rate)
                summary.peakRate=max(summary.peakRate,abs(velocityY))
                if turnsSooner {
                    // Judge against the stroke this return set out to reverse,
                    // never the small speed at which the page crossed zero.
                    let step=rate*dt-paid
                    climb.observe(rate:rate,step:step,dt:dt,reference:turnReference)
                    if turnReference>0 && rate+1e-8>=turnReference {
                        flickTravel+=step;flickPeakStep=max(flickPeakStep,step)
                    } else {flickTravel=0;flickPeakStep=0}
                }
                return
            }
            buildingReverse=false;climb=Climb();flickTravel=0;flickPeakStep=0
        }
        guard y*velocityY<0,rate>=1,abs(x)<=(directionLocked ? rate : tuning.axisSnap*rate)
            else {clearReturn(keepGesture:brakeFirst);return}
        let step=rate*dt-paid
        // The brake below still sees every reading until the turn is clear.
        if turnsSooner {climb.observe(rate:rate,step:step,dt:dt,reference:referenceSpeed)}
        // Compare against recent samples only. The very first reading of
        // a flick counts and a modest dip no longer discards its travel.
        let attack = !isBraking || rate>=max(Self.reversalThreshold,1.5*returnPace)
        returnPace += (rate-returnPace)*(1-exp(-dt/0.06))
        let burst = fastReturn ? rate>=0.8*Self.reversalThreshold : rate>Self.reversalThreshold && attack
        let matching = rate+1e-8 >= referenceSpeed && referenceSpeed>0
        if !brakeFirst && (brakeVersion==3 ? rate>=45 : (hasRelativeBrake ? matching : burst)) {
            fastReturn=true
            flickTravel+=step;flickPeakStep=max(flickPeakStep,step)
            return
        }
        fastReturn=false
        flickTravel=0;flickPeakStep=0
        let previous=returnTravel
        returnTravel+=step;returnPeakStep=max(returnPeakStep,step)
        // Spend only travel beyond a small dead zone. Discount the natural
        // kick immediately after a large flick, once per return. A small
        // correction later in the same hold has no such kick to clear.
        if previous==0 {
            let recent=stroking || clock-endedAt<=0.085
            let travel=stroking ? abs(strokeY):endedTravel
            returnAllowance=recent ? min(1.25,max(0.4,travel*0.1)):0.4
        }
        guard returnTravel>returnAllowance,returnPeakStep<=WandEarlyScrollIntent.maximumStepShare*returnTravel else{return}
        if !isBraking {summary.speedChanges+=1}
        isBraking=true
        let velocity=abs(velocityY)
        let current=rise != nil && lastPageSpeed>0 ? min(velocity,lastPageSpeed):velocity
        let floor=min(current,linesPerSecond(peak:1))
        let distance=min(step,returnTravel-returnAllowance)
        var next=max(floor,current*exp2(-distance/Self.halfSpeedDegrees))
        if hasRelativeBrake {
            // An exponential alone approaches zero forever. Continue along
            // its tangent at walking pace. Consume only this sample's travel
            // beyond the join, so the transition is independent of sample rate.
            let knee=quicker ? 2*Self.creepSpeed:Self.creepSpeed
            let beforeKnee=current>knee ? Self.halfSpeedDegrees*log2(current/knee):0
            if distance>beforeKnee {
                let slope=knee*log(2.0)/Self.halfSpeedDegrees
                next=min(knee,current)-slope*(distance-beforeKnee)
                let fineKnee=2.5
                if fineBrake && next<fineKnee {
                    // Ethan wants more thumb travel between a very slow page
                    // and a stop. Continue with the same slope at 2.5 lines/s,
                    // then slow the cube root of speed by the distance left.
                    // This gives repeatable fine control at any report rate.
                    let start=min(current,fineKnee)
                    let remaining=(start-next)/slope
                    let root=max(0,cbrt(start)-remaining*slope/(3*cbrt(fineKnee*fineKnee)))
                    // Below half a pixel a second, park and clear any debt.
                    next=root*root*root
                    if next<0.05 {next=0}
                }
                if next<0 {next*=Self.creepSlope/slope}
                // Only older versions can coast through zero. On Latest,
                // a new flick turns in track(), never from brake travel.
                if next<=0 && brakeFirst && (needsSecondFlick || !counterstroke.canCross) {
                    fractionY=0;initialY=0;rampDebt=0
                    next=0
                }
                if next < 0 {
                    // No first-line kick on this continuous change. Start
                    // close to zero and never send leftover forward pixels.
                    buildingReverse=true
                    outputY = -outputY
                    fractionY=0;initialY=0;rampDebt=0;moving=false;stroking=false
                    establishingReference=false;turnReference=referenceSpeed;referenceSpeed=rate
                    summary.directionChanges+=1
                    // The hand may still be speeding up as the page turns.
                    let rising=climb
                    clearReturn()
                    climb=rising
                }
                // Retain the last sign exactly at zero so no residual can
                // re-arm the normal first-stroke impulse on the next tick.
                if next==0 {next=1e-12}
            }
            preciseReturn=true
        }
        notePageBrake(from:current,to:next)
        velocityY=velocityY<0 ? -next:next
        rise=nil
    }
    private var fractionX=0.0,fractionY=0.0,lastTick=0.0
    // The initial credit is one output unit: a pixel for page output, one line
    // for the existing default/horizontal path. It must not become a page jump.
    private var initialX=0.0,initialY=0.0
    // Averaged angular rate, device-sample clock and last receiver arrival.
    var hasSmoothing=true
    private var rateX=0.0,rateY=0.0,averaging=false,clock=0.0,lastArrival:Double?
    private var latestInputX=0.0,latestInputY=0.0
    // Candidate movement since it last started, restarted or turned.
    private var moving=false,moveX=0.0,moveY=0.0,movePath=0.0,moveTime=0.0
    private var movePeak=0.0,moveFloor=0.0,moveStart=0.0,moveLargestStep=0.0,moveCountedRecoil=false,moveCountedSideways=false
    // The committed stroke while the hand is still making it.
    private var stroking=false,settling=false,keepOutput=false
    private var directionX=0.0,directionY=0.0,outputX=0.0,outputY=0.0
    private var strokeX=0.0,strokeY=0.0,peak=0.0,base=0.0
    // The most recent finished stroke, for recoil rejection.
    private var endedAt = -Double.infinity,endedTravel=0.0
    private let linesPerDegree:Double
    init(linesPerDegree:Double=1.6,tuning:Tuning=Tuning()){self.linesPerDegree=linesPerDegree;self.tuning=tuning}
    var started:Bool {velocityX != 0 || velocityY != 0}
    // Ethan wants exactly the same held scrolling on both axes. Only the
    // previous profile treats horizontal motion as a Back/Forward gesture.
    var nativeSwipe:Bool {velocityX != 0 && velocityY == 0}
    var horizontalStrokeActive:Bool {stroking && nativeSwipe}
    // Reuse the measured pre-gain stroke. Native wheel gain can turn a
    // short wrist twitch into hundreds of pixels. A page, a diagonal or
    // a reversal must never double as cursor history. The four-degree
    // travel matches the existing early horizontal intent threshold.
    func editorSwipe(matches delta: Int64) -> Bool {
        nativeSwipe && summary.strokes == 1 && summary.directionChanges == 0 &&
        abs(strokeX) >= 4 && abs(strokeY) <= abs(strokeX) * tuning.horizontalGainLevelSlope &&
        delta != 0 && (strokeX > 0) == (delta > 0)
    }
    func reset(now:Double=0){
        bindPage(nil)
        smallPage=SmallPage();usedSmallPage=false;rampScale=nil;rampDebt=0;rampProgress=0
        velocityX=0;velocityY=0;summary=Summary();fractionX=0;fractionY=0;initialX=0;initialY=0;lastTick=now;horizontalBoundary=nil
        lastPageSpeed=0;rise=nil;sentPixels=false;stillSeconds=0;quietPage=0;gentleCandidate=false;endBrake();hasChromiumWheel=false
        rateX=0;rateY=0;latestInputX=0;latestInputY=0;averaging=false;clock=0;lastArrival=nil
        moving=false;stroking=false;settling=false;keepOutput=false;strokeX=0;strokeY=0;peak=0;base=0
        directionX=0;directionY=0;outputX=0;outputY=0
        moveX=0;moveY=0;movePath=0;moveTime=0;moveFloor=0;movePeak=0;moveStart=0;moveLargestStep=0
        moveCountedRecoil=false;moveCountedSideways=false;returnAllowance=0;returnLimit=0
        directionLocked=false;verticalTravel=0;verticalSeconds=0;leaning=false
        endedAt = -Double.infinity;endedTravel=0
    }
    /// One held reading: screen-corrected angular rate in degrees per second, its
    /// device interval, and optionally the receiver arrival time for gap detection.
    func sample(x:Double,y:Double,dt:Double,now:Double?=nil){
        guard x.isFinite,y.isFinite,dt>0,dt<=0.05 else{return}
        if let now,now.isFinite {
            // Readings missing in transit: do not join motion across the gap.
            if let last=lastArrival,now-last>tuning.gapSeconds {interrupt()}
            lastArrival=now
        }
        if hasScrollDirectionLock && !hasSmoothPageScroll && summary.strokes<=1 {
            smallPage.observe(x:x,y:y,dt:dt,minimum:tuning.slowStartSpeed)
        }
        if edgeSign != 0 {
            if let now,checksPageEnd,Double(edgeSign)*velocityY>0 {
                let back=y*velocityY<0 && !stroking && clock-endedAt>0.085
                if edge.move(x:x,y:y,dt:dt,now:now,back:back,rest:tuning.restSpeed) {moving=false}
            } else {forgetPageEnd()}
        }
        observeReturn(x:x,y:y,dt:dt)
        latestInputX=x;latestInputY=y
        clock+=dt
        defer {settleDirection(dt:dt)}
        if averaging && hasSmoothing {let a=1-exp(-dt/tuning.smoothing);rateX+=a*(x-rateX);rateY+=a*(y-rateY)}
        else {rateX=x;rateY=y;averaging=true}
        let speed=hypot(rateX,rateY)
        if buildingReverse {
            guard reverseFlick else{return}
            quickenTurn(y:y,dt:dt)
        }
        if stroking {
            continueStroke(x:x,y:y,dt:dt,speed:speed)
            if stroking {return}
        }
        track(x:x,y:y,dt:dt,speed:speed)
    }
    private func interrupt(){
        forgetPageEnd()
        smallPage=SmallPage()
        buildingReverse=false
        if stroking {finishStroke(cancelled:true)}
        moving=false;averaging=false;stillSeconds=0;quietPage=0;gentleCandidate=false;clearReturn()
    }
    /// Lock after this reading's strokes have been judged. Travel recognises a
    /// real stroke at once. Time covers a gentle one whose page is already
    /// moving while Ethan reads. Any other direction starts the evidence again.
    private func settleDirection(dt:Double){
        guard hasScrollDirectionLock,!directionLocked else{return}
        guard velocityX==0,velocityY != 0 else{verticalTravel=0;verticalSeconds=0;return}
        verticalSeconds+=dt
        directionLocked=verticalTravel+(stroking ? abs(strokeY):0)>=tuning.lockTravel || verticalSeconds>=tuning.lockSeconds
    }
    private func continueStroke(x:Double,y:Double,dt:Double,speed:Double){
        strokeX+=x*dt;strokeY+=y*dt
        var along=rateX*directionX+rateY*directionY
        if along>=peak {
            // Still accelerating: the growing stroke refines a direction that its
            // first fraction of a degree, or slow drift, may have skewed.
            let distance=hypot(strokeX,strokeY)
            // A locked stroke that bends sideways keeps its last direction. The
            // turn test below then ends it, and the page keeps its speed.
            if distance>0,!lockedAway(strokeX,strokeY) {
                directionX=strokeX/distance;directionY=strokeY/distance
                along=rateX*directionX+rateY*directionY
                if !keepOutput {
                    let output=steered(directionX,directionY)
                    if output.x==0 {fractionX=0;initialX=0}
                    if output.y==0 {fractionY=0;initialY=0}
                    outputX=output.x;outputY=output.y;leaning=output.leaning
                }
            }
            peak=max(peak,along);apply()
        }
        let turned=speed>tuning.restSpeed && along<tuning.turnCosine*speed
        if along<max(tuning.restSpeed,tuning.endShare*peak) || turned {
            // Use the existing stroke-end test, with no additional timer or delay.
            // The average decelerates before it crosses zero on a reversal.
            // Classify that boundary from the real incoming direction, using
            // the existing stroke-speed/turn thresholds, so reversal cancels.
            let incomingSpeed=hypot(x,y)
            let incomingTurn=incomingSpeed>=tuning.strokeSpeed && x*directionX+y*directionY<tuning.turnCosine*incomingSpeed
            finishStroke(cancelled:turned || incomingTurn);return
        }
        if settling && along<tuning.settleShare*peak {settling=false;apply()}
    }
    private func finishStroke(cancelled:Bool=false){
        stroking=false;endedAt=clock;endedTravel=max(0,strokeX*directionX+strokeY*directionY)
        verticalTravel+=abs(strokeY)
        if settling {settling=false;apply()}
        if nativeSwipe {
            horizontalBoundary=cancelled ? .cancelled:.ended
            fractionX=0;fractionY=0;initialX=0;initialY=0;rampDebt=0;rampScale=nil
        }
    }
    /// Wheel lines per second for a stroke's representative speed. Continuous
    /// and rising; it sets velocity only, so it adds no delay or catch-up.
    func linesPerSecond(peak:Double)->Double {
        let rate=curve(peak:peak,top:tuning.maxRate)
        let full=linesPerDegree>0 ? tuning.ordinaryMaxRate/linesPerDegree : 0
        let u=full>0 ? min(1,max(0,peak/full)):1
        let gentle=min(1,max(0,tuning.pageLowSpeedGain))
        return rate*(gentle+(1-gentle)*u*u*(3-2*u))*tuning.pageSensitivity
    }
    /// Base mapping before the page-only fine-control adjustment.
    private func curve(peak:Double,top:Double)->Double {
        let ordinary=min(tuning.ordinaryMaxRate,max(0,peak)*linesPerDegree)
        guard peak>tuning.highSpeedFrom,tuning.highSpeedFull>tuning.highSpeedFrom,top>ordinary else{return ordinary}
        let excess=min(1,(peak-tuning.highSpeedFrom)/(tuning.highSpeedFull-tuning.highSpeedFrom))
        return ordinary+(top-ordinary)*excess*excess
    }
    /// Wheel lines per second for a stroke whose output is horizontal only.
    /// `slope` is |vertical/horizontal| of the stroke itself. Never below the
    /// page rate for the same speed (so it is continuous with diagonal output at
    /// the snap boundary) and never above horizontalMaxRate (unless the page
    /// rate is); non-decreasing in speed, so it changes no timing and adds no catch-up.
    func horizontalLinesPerSecond(peak:Double,slope:Double=0)->Double {
        // Horizontal tuning retains the pre-page-adjustment floor.
        let page=curve(peak:peak,top:tuning.maxRate)
        guard peak.isFinite,!slope.isNaN,tuning.horizontalGain>1 else{return page}
        let ordinary=curve(peak:peak,top:tuning.horizontalCurveMaxRate)
        let span=tuning.horizontalGainFull-tuning.horizontalGainFrom
        let rise=span>0 ? min(1,max(0,(peak-tuning.horizontalGainFrom)/span)) : (peak>=tuning.horizontalGainFull ? 1:0)
        let edge=tuning.axisSnap-tuning.horizontalGainLevelSlope
        let level=edge>0 ? min(1,max(0,(tuning.axisSnap-abs(slope))/edge)) : (abs(slope)<tuning.axisSnap ? 1:0)
        let gain=1+(tuning.horizontalGain-1)*rise*rise*(3-2*rise)*level
        return max(page,ordinary,min(max(ordinary,tuning.horizontalMaxRate),ordinary*gain))
    }
    private func apply(){
        // Smooth scrolling changes page feel only. A sideways stroke always
        // belongs to the app, including over a scroll boundary. — GPT-6.3 Astra
        let horizontal = outputY==0 && outputX != 0
        let rate=horizontal ? horizontalLinesPerSecond(peak:peak,slope:directionX != 0 ? abs(directionY/directionX) : .infinity) :
            linesPerSecond(peak:peak)*(leaning ? abs(directionY):1)
        // Ethan's same-direction flick adds to the held page speed and keeps
        // that increment after its decelerating tail. `base` is captured once
        // per qualified stroke, never once per sample, so noise cannot pump it.
        // Sideways history gestures keep their existing replace-speed semantics.
        let magnitude:Double
        if !horizontal && keepOutput {
            magnitude=min(tuning.maxRate*tuning.pageSensitivity,base+rate)
        } else {
            magnitude=settling ? max(base,rate):rate
        }
        if nativeSwipe && !horizontal {horizontalBoundary = .cancelled}
        velocityX=outputX*magnitude;velocityY=outputY*magnitude
        preciseReturn=false;buildingReverse=false
        canBrake=hasScrollBrake && velocityX==0 && velocityY != 0
        if shortBrake {
            brakeQuiet=0
            returnLimit=brakeVersion==1 ? Self.gentleLimit:min(Self.gentleLimit,max(peak,16)*0.8)
            canBrake=canBrake && magnitude>=linesPerSecond(peak:brakeVersion==1 ? 45:16)
        }
        if canBrake && establishingReference {referenceSpeed=peak}
        if !canBrake {referenceSpeed=0}
        brakeStart=canBrake ? abs(velocityY):0
        clearReturn()
        summary.peakRate=max(summary.peakRate,magnitude)
    }
    private func track(x:Double,y:Double,dt:Double,speed:Double){
        // Ethan: "if they're going really slowly" the scroll should simply be
        // slower. Accumulate the existing straight-travel evidence below the
        // old 2.5/6 deg/s gates too; balanced wobble still fails straightness.
        // No extra timer, input average or pointer-stillness change is needed.
        // Found and fixed by GPT-6.1 Sol.
        // After a real stop, the next flick can reach full speed in the
        // first report. Dropping every zero made that peak its own starting
        // speed, so it could never clear the rise test. Keep the ordinary
        // travel, straightness and knock checks for the new flick.
        // A slowing flick is still the same flick. Arm only after a break
        // in motion, then use the existing travel and straightness checks.
        // The page keeps moving at its held speed while the hand is still.
        let page=nativeCurveVersion != 1 && hasNativeScrollCurve && !hasSmoothPageScroll && velocityX==0 && velocityY != 0
        let raw=hypot(x,y)
        // A resting hand still trembles. Use the same rest speed that
        // ends the first stroke, so light wobble needn't prevent a new,
        // slower same-direction stroke. Never count the first flick's tail.
        let fresh=page && quietPage>=tuning.minimumSeconds && raw>=tuning.restSpeed
        quietPage=page && raw<tuning.restSpeed ? min(1,quietPage+dt):0
        if fresh {moving=false}
        if hasSmoothPageScroll && velocityY != 0 && speed==0 {stillSeconds+=dt}
        guard speed>0 else{return}
        let velocity=hypot(velocityX,velocityY)
        let forward=velocity>0 && rateX*velocityX+rateY*velocityY>=tuning.forwardCosine*speed*velocity
        let fromRest=forward && stillSeconds>=tuning.minimumSeconds && speed>=tuning.strokeSpeed
        stillSeconds=0
        if fromRest {moving=false}
        if moving {
            let distance=hypot(moveX,moveY)
            let turned=distance>0.1 && rateX*moveX+rateY*moveY<tuning.turnCosine*speed*distance
            // Brisk follow-through restarts at a new low, so a decaying tail
            // cannot set a new speed. A slow candidate instead keeps its travel
            // through small rate fluctuations; coherence rejects wandering.
            // Found and fixed by GPT-6.1 Sol.
            if turned || (speed<moveFloor && forward && movePeak>=tuning.strokeSpeed) {moving=false}
        }
        if !moving {
            gentleCandidate=fresh && forward
            moving=true;moveX=0;moveY=0;movePath=0;moveTime=0;movePeak=0
            moveFloor=fromRest ? tuning.restSpeed:speed;moveStart=clock;moveLargestStep=0;moveCountedRecoil=false;moveCountedSideways=false
        }
        let step=hypot(x,y)*dt
        moveX+=x*dt;moveY+=y*dt;movePath+=step;moveTime+=dt;moveLargestStep=max(moveLargestStep,step)
        let distance=hypot(moveX,moveY)
        guard distance>0 else{return}
        movePeak=max(movePeak,(rateX*moveX+rateY*moveY)/distance)
        let straightness=movePeak<tuning.strokeSpeed ? tuning.slowStraightness:tuning.straightness
        guard moveTime>=tuning.minimumSeconds,distance>=straightness*movePath else{return}
        let unitX=moveX/distance,unitY=moveY/distance
        if lockedAway(moveX,moveY) {
            // Forget the sideways travel as it goes, or it would drag the next
            // up or down flick off its line.
            if distance>=tuning.changeTravel {
                if !moveCountedSideways {moveCountedSideways=true;summary.ignoredSideways+=1}
                // A brisk one is spent like any other stroke. The hand curling
                // back at its end must not speed up or reverse the page, so it
                // gets the same recoil and follow-through checks as before.
                if movePeak>=tuning.strokeSpeed {
                    endedTravel=(clock-endedAt<=tuning.recoilSeconds ? endedTravel:0)+distance;endedAt=clock
                    gentleCandidate=false
                    if speed<movePeak {moveFloor=speed}
                }
                moveX=0;moveY=0;movePath=0;moveTime=0;movePeak=0;moveLargestStep=0;moveStart=clock
            }
            return
        }
        let output=steered(unitX,unitY)
        let same=velocity>0 && (output.x*velocityX+output.y*velocityY)/velocity>=tuning.sameDirectionCosine
        // A controlled second stroke can replace a faster held rate. A
        // brisk second flick continues to add speed. Ignore a single knock.
        let slower=gentleCandidate && page && same && output.x==0 && movePeak<=Self.gentleLimit &&
            linesPerSecond(peak:movePeak)<velocity*0.85
        if slower {
            guard moveTime>=WandEarlyScrollIntent.alignedSeconds,
                  abs(moveY)>=WandEarlyScrollIntent.axisShare*movePath,
                  moveLargestStep<=WandEarlyScrollIntent.maximumStepShare*movePath else{return}
        } else if same && movePeak<tuning.riseFactor*moveFloor && !(gentleCandidate && movePeak>Self.gentleLimit) {return}
        var required=velocity>0 ? tuning.changeTravel : tuning.firstTravel
        if (hasSmoothPageScroll || hasScrollDirectionLock) && hasConfirmedPage && velocity==0 && output.x==0 &&
            movePeak<tuning.strokeSpeed && moveTime>=WandEarlyScrollIntent.alignedSeconds &&
            max(abs(moveX),abs(moveY))>=WandEarlyScrollIntent.axisShare*movePath &&
            moveLargestStep<=WandEarlyScrollIntent.maximumStepShare*movePath {
            if hasSmoothPageScroll {required=min(required,tuning.smoothStartTravel)}
            else if clock>=tuning.slowStartHold && movePeak>=tuning.slowStartSpeed {required=min(required,tuning.slowStartTravel)}
        }
        let change=velocity>0 && !same
        let directTurn=change && brakeFirst && canBrake && output.x==0 && output.y*velocityY<0
        if change && !(directTurn && (counterstroke.separated || atPageEnd)) && moveStart-endedAt<=tuning.recoilSeconds {
            required=max(required,min(tuning.recoilMaxTravel,tuning.recoilShare*endedTravel))
        }
        // A pause is not a flick. The gentle path crosses zero in
        // observeReturn without triggering a separate stroke impulse.
        let legacyBrake=shortBrake && canBrake && change && output.x==0 && moveY*velocityY<0 &&
            movePeak<=returnLimit && abs(moveY)>=tuning.slowStraightness*movePath
        if legacyBrake && brakeVersion==2 && returnDuration>=0.06 && returnTravel>=1.4 &&
            returnPeakStep<=WandEarlyScrollIntent.maximumStepShare*returnTravel {required=min(required,tuning.changeTravel)}
        if !shortBrake && canBrake && output.y*velocityY<0 && (output.x != 0 || !reverseFlick) {return}
        // One reading cannot supply most of a stroke: a knock is not a drag.
        guard distance>=required,distance-moveLargestStep>=0.5*required else{
            if change && distance>=tuning.changeTravel && !moveCountedRecoil {moveCountedRecoil=true;summary.ignoredRecoils+=1}
            return
        }
        if legacyBrake {
            if y*velocityY<0 && abs(y)>=1 {
                if !isBraking {summary.speedChanges+=1}
                isBraking=true
                let current=rise != nil && lastPageSpeed>0 ? min(velocity,lastPageSpeed):velocity
                let next=max(min(current,linesPerSecond(peak:1)),current*exp2(-abs(y)*dt/4))
                notePageBrake(from:current,to:next)
                velocityY=copysign(next,velocityY);rise=nil
            }
            return
        }
        if directTurn {movePeak=min(movePeak,max(counterstroke.pulsePeak,edge.pulse.pulsePeak))}
        if edgeSign != 0 {forgetPageEnd()}
        establishingReference = velocity==0 || output.y*velocityY<=0
        moving=false;stroking=true;directionX=unitX;directionY=unitY;strokeX=moveX;strokeY=moveY;peak=movePeak
        leaning=output.leaning
        summary.strokes+=1
        if slower {
            // Replace speed once. Do not pay a second first-step impulse or
            // reset fractional travel. There is no queued motion to replay.
            base=0;settling=false;keepOutput=true;rise=nil;summary.speedChanges+=1
        } else if same {
            // Same direction: snapshot speed once; page flicks add to it without a dip.
            outputX=velocityX/velocity;outputY=velocityY/velocity;base=velocity;settling=true;keepOutput=true
            // Ethan wants an extra flick to accelerate quickly into one held
            // speed. Only ease the output. Never multiply the target per frame.
            if (hasNativeScrollCurve || hasSmoothPageScroll) && !nativeSwipe && lastPageSpeed>0 {
                rise=(lastPageSpeed,0)
            }
            summary.speedChanges+=1
        } else {
            rise=nil;lastPageSpeed=0;sentPixels=false
            if velocity>0 {summary.directionChanges+=1}
            outputX=output.x;outputY=output.y;base=0;settling=false;keepOutput=false
            // A new direction never inherits fractional travel from the old one;
            // the travel already made pays for its first line at the next tick.
            fractionX=0;fractionY=0;initialX=output.x;initialY=output.y;rampDebt=0;rampScale=nil
        }
        apply()
    }
    private func snapped(_ x:Double,_ y:Double)->(x:Double,y:Double){
        if abs(x)<abs(y)*tuning.axisSnap {return (0,y<0 ? -1:1)}
        if abs(y)<abs(x)*tuning.axisSnap {return (x<0 ? -1:1,0)}
        return (x,y)
    }
    /// The lock's one question: did the hand move more sideways than up or
    /// down? Always false while the lock is off or not yet certain.
    private func lockedAway(_ x:Double,_ y:Double)->Bool {directionLocked && abs(x)>abs(y)}
    /// The scroll direction a stroke asks for. The lock turns what would have
    /// been a diagonal into its up or down part and changes nothing else.
    private func steered(_ x:Double,_ y:Double)->(x:Double,y:Double,leaning:Bool){
        let output=snapped(x,y)
        guard directionLocked,output.x != 0,output.y != 0 else{return (output.x,output.y,false)}
        return (0,output.y<0 ? -1:1,true)
    }
    /// The opt-in diagnostic line: counts and wheel rates only, never positions.
    func report(seconds:Double,ended:String)->String {
        let rate=hypot(velocityX,velocityY)
        let axis=rate==0 ? "none" : velocityX==0 ? "vertical" : velocityY==0 ? "horizontal" : "diagonal"
        return "ms=\(Int((seconds*1000).rounded())) end=\(ended) strokes=\(summary.strokes) directionChanges=\(summary.directionChanges) speedChanges=\(summary.speedChanges) ignoredRecoils=\(summary.ignoredRecoils) peakLinesPerSecond=\(Int(summary.peakRate.rounded())) finalLinesPerSecond=\(Int(rate.rounded())) axis=\(axis)"
    }
    /// A release can fall between the existing20ms wheel ticks. Deliver only
    /// that unfinished horizontal interval; a late release never catches up old
    /// output. Page scrolling, cancellation and the pointer do not use this path.
    var hasPaidFirstLine:Bool {initialY==0}
    func finishHorizontalTick(now:Double)->(x:Int32,y:Int32) {
        guard horizontalStrokeActive,now.isFinite,now>=lastTick,
              now-lastTick<=0.0200001 else{return (0,0)}
        return tick(now:now)
    }
    // Direct has already delivered this page movement. Keep the swipe
    // clock current without carrying page speed into the next sideways stroke.
    func skipOutput(now:Double) {
        guard now.isFinite,now>=lastTick else{return}
        lastTick=now;fractionX=0;fractionY=0;initialX=0;initialY=0;rampDebt=0;rampScale=nil
    }
    func tick(now:Double,pageUnitsPerLine:Double=1,fineStart:Bool=false,paceFirstLine:Bool=false)->(x:Int32,y:Int32){
        guard now.isFinite,now>=lastTick,pageUnitsPerLine.isFinite,pageUnitsPerLine>=1,pageUnitsPerLine<=1024 else{return (0,0)}
        // A crawl can take a second between pixels. Keep the evidence
        // fresh during a held crawl at an end without inventing wheel steps.
        if edgeSign != 0 && abs(velocityY)<=Self.creepSpeed && abs(velocityY)>1e-8 {checkPageEnd(now)}
        let smoothPage=hasSmoothPageScroll && velocityY != 0
        let elapsed=now-lastTick
        let startingPage=smoothPage && (initialX != 0 || initialY != 0)
        // Run a fast wheel on its original clock, even though slow starts and
        // reversals can use every callback. Allow for timer jitter and never
        // defer the first tick of a new direction.
        // Rounding a short rise to wheel lines can turn it into two flat
        // steps and one big jump. Use precise deltas for the rise on both
        // axes. The normal fast wheel clock resumes at the new held speed.
        let pixelTrial=smoothPage && smoothPageVersion==1
        let canUseWheel=smoothPageVersion==2 ? !(sentPixels && rise != nil):rise == nil
        let wheel=smoothPage && !pixelTrial && canUseWheel && max(abs(velocityX),abs(velocityY))*Self.wheelInterval>=1
        if wheel && !startingPage && lastPageSpeed>0 &&
            elapsed<Self.wheelInterval-Self.smoothInterval/2 {return (0,0)}
        lastTick=now
        // Page movement can continue at rest. A sideways swipe always ends
        // when the hand stops, even if the button stays down.
        if nativeSwipe && !stroking {return (0,0)}
        // Fractions stay in line units even when changing the output unit.
        // Ethan: reversing page scroll should not "jump a tiny bit" in the old
        // direction first. Keep the existing stroke/recoil classifier, but do
        // not output the old velocity against a clear opposite hand movement.
        // lastTick was advanced above: this skipped output is never caught up.
        // Sideways native history gestures retain their own phase lifecycle.
        let inputSpeed=hypot(latestInputX,latestInputY),speed=hypot(velocityX,velocityY)
        let gentleReturn=canBrake && (shortBrake ? abs(latestInputY)<=returnLimit:!fastReturn) &&
            abs(latestInputX)<=(!shortBrake && directionLocked ? 1:tuning.axisSnap)*abs(latestInputY)
        if !gentleReturn && (smoothPage || velocityY != 0) && inputSpeed>=max(tuning.strokeSpeed,peak*tuning.endShare) &&
            latestInputX*velocityX+latestInputY*velocityY < -tuning.turnCosine*inputSpeed*speed {return (0,0)}
        var gain=1.0
        let nativePage=hasNativeScrollCurve && !hasSmoothPageScroll && velocityY != 0
        if (smoothPage || nativePage), var ramp=rise {
            let duration=nativePage ? Self.nativeRiseSeconds:Self.extraFlickSeconds
            ramp.elapsed=min(duration,ramp.elapsed+elapsed)
            let u=ramp.elapsed/duration
            let fraction=nativePage ? Self.nativeRiseShare(ramp.elapsed):u*u*(3-2*u)
            gain=fraction+(1-fraction)*min(1,ramp.from/speed)
            rise=fraction<1 ? ramp:nil
        }
        let vx=velocityX*gain,vy=velocityY*gain
        lastPageSpeed=(smoothPage || nativePage) ? speed*gain:0
        let dominant=max(abs(vx),abs(vy))
        sentPixels=smoothPage && !wheel
        let ramp=pageRampScale
        carryRamp(to:ramp)
        let scale=ramp ?? (pixelTrial ? Self.pagePixelsPerLine:smoothPage ? (sentPixels ? pixelScale(rate:dominant):1) : (velocityY == 0 ? 1:pageUnitsPerLine))
        // Keep the original fast flick's bounded first wheel step. A reversal
        // only pays for its new direction, never for time spent turning.
        var dt=min(0.05,elapsed)
        // Ethan: “on the first scroll it jumps and then it goes slow”.
        // The initial signed unit already pays for the movement that qualified
        // this slow stroke. Send one pixel now, without also charging for the
        // time spent getting here. Later ticks use the original speed.
        if fineStart && initialY != 0 {dt=0}
        if smoothPage && !startingPage {dt=min(elapsed,sentPixels ? 2*Self.smoothInterval:1.5*Self.wheelInterval)}
        if startingPage && summary.strokes>1 {
            dt=0
            initialX=vx/dominant;initialY=vy/dominant
        }
        if startingPage && sentPixels {
            dt=0
            // Start at one pixel for slow input and at most one normal step
            // for a fast flick. Keep both axes together for diagonal movement.
            initialX=velocityX*scale*Self.smoothInterval
            initialY=velocityY*scale*Self.smoothInterval
            let largest=max(abs(initialX),abs(initialY))
            if largest>0 && largest<1 {initialX/=largest;initialY/=largest}
        }
        // Ethan: "it like goes fast then goes slow ... when we start scrolling".
        // Waiting for a page or a hold could charge up to 50 ms of wheel
        // movement on top of the first line. Pay for one normal step instead,
        // both axes together. Keep fractional travel, never the time spent
        // deciding. A short stroke still moves at least one unit immediately.
        // Found and fixed by GPT-6.3 Astra.
        if paceFirstLine && initialY != 0 && vy != 0 && scale == 1 {
            let step=max(1,dominant*Self.wheelInterval)
            dt=0
            initialX=(vx/dominant)*step
            initialY=(vy/dominant)*step
        }
        if ramp != nil && initialY != 0 {
            // Only commit a crawl when we actually pay the first pixel.
            // A rising flick can pass through slow speeds before the tick.
            if rampProgress==0 {rampProgress=1}
            // Start or turn with one ordinary step at this speed, at least a
            // pixel so it still moves at once. Never add the time spent
            // deciding, or it jumps and then goes slow. — Claude Opus 5.6
            dt=0
            initialY=copysign(max(1,abs(vy)*scale*Self.wheelInterval),vy)
        }
        fractionX+=vx*dt;fractionY+=vy*dt
        if ramp != nil && rampDebt != 0 {
            // Return the wheel's leftover within the page's own movement, at
            // most a quarter extra per step. Nothing new waits behind it.
            let paid=copysign(min(abs(rampDebt),abs(vy*dt*scale)*0.25),rampDebt)
            rampDebt-=paid;fractionY+=paid/scale
        }
        let unitsX=fractionX*scale+initialX,unitsY=fractionY*scale+initialY
        let x=Int32(unitsX.rounded(.towardZero)),y=Int32(unitsY.rounded(.towardZero))
        fractionX=(unitsX-Double(x))/scale;fractionY=(unitsY-Double(y))/scale
        initialX=0;initialY=0
        return(x,y)
    }
}

/// Ethan's "intentional flick": speed alone can be a switch knock or a
/// moving tap. Measure the first stroke while the normal tap clock runs.
struct WandEarlyScrollIntent {
    static let alignedSeconds=0.100,axisShare=0.94,maximumStepShare=0.35
    private(set) var horizontal=false
    private var x=0.0,y=0.0,path=0.0,largest=0.0,strongX=0,strongY=0,alignedSamples=0
    private var alignedTime=0.0,lastAlong=0.0
    // Ethan feels the wait before a page starts. A hand smoothly building
    // speed gives us evidence sooner than a short, constant moving tap.
    // Compare two parts of the same uninterrupted stroke. These counters
    // never retain readings, apply gain, or authorise a later reversal.
    private var risingTime=0.0, leadTravel=0.0, laterTravel=0.0
    private mutating func observeRise(x:Double,y:Double,dt:Double) {
        if abs(y)<2.5 || abs(x)>abs(y)*0.30 || y*lastAlong<0 {
            risingTime=0;leadTravel=0;laterTravel=0
            return
        }
        let first=min(dt,max(0,0.030-risingTime))
        risingTime+=dt
        leadTravel+=abs(y)*first
        laterTravel+=abs(y)*(dt-first)
    }
    private var building:Bool {
        guard risingTime>=0.065, alignedSamples>=6,
              abs(y)>=0.6, abs(y)>=path*0.975, largest<=path*0.24 else{return false}
        let initial=leadTravel/0.030, recent=laterTravel/(risingTime-0.030)
        return recent>=max(initial*1.30,initial+2) && abs(lastAlong)>=recent*0.80
    }


    mutating func sample(x dx:Double,y dy:Double,dt:Double,canSwipe:Bool) {
        guard !horizontal,dx.isFinite,dy.isFinite,dt>0,dt<=0.05 else{return}
        observeRise(x:dx,y:dy,dt:dt)
        let step=hypot(dx,dy)*dt
        x+=dx*dt;y+=dy*dt;path+=step;largest=max(largest,step)
        if abs(dx)>=40 {strongX+=1}
        if abs(dy)>=40 {strongY+=1}
        if abs(dy)>abs(dx) {
            if dy*lastAlong<0 {alignedTime=0;alignedSamples=0}
            alignedSamples+=1;alignedTime+=dt;lastAlong=dy
        } else if step>0 {
            alignedTime=0;alignedSamples=0
        }
        horizontal=canSwipe && abs(x)>=4 && abs(y)<abs(x)*0.577 &&
            abs(x)>=path*0.85 && strongX>=4 && largest<=path*0.35
    }

    /// Ethan wants certainty in the direction, even on a slow stroke.
    /// Enough travel can settle it immediately. Otherwise let a very straight
    /// stroke qualify once clear of the moving-tap example. The sustained
    /// recognizer still requires real distance before it sets velocity.
    /// Never delay an existing tick or change wheel speed. — GPT-6.3 Astra
    func allowsPageFlick(velocity:Double,held:Double=0,slowStart:Bool=false,version:Int=0)->Bool {
        if version==1 {
            return !horizontal && velocity*y>0 && abs(y)>=8 && abs(y)>=path*0.90 &&
                strongY>=4 && largest<=path*0.35
        }
        let travel=y
        guard !horizontal,velocity*travel>0,velocity*lastAlong>0,alignedSamples>=4,
              largest<=path*Self.maximumStepShare else{return false}
        if abs(travel)>=8 && abs(travel)>=path*0.90 {return true}
        if version != 2 && building {return true}
        return (slowStart || held>=0.180) && alignedTime>=Self.alignedSeconds && abs(travel)>=path*Self.axisShare
    }
}

/// V2 changes only a mouse button hold. Short taps are still interpreted by the
/// existing device callback; a used/long hold must never emit its old end click.
final class WandHeldScroll {
    // The original mouse-down position is already the scroll/drag anchor.
    // Snapshot this choice once so changing a trial mid-gesture is harmless.
    var clickAtPress=false
    private(set) var targetsPress=false
    var hasFinePageScroll=false
    var finePageVersion=0
    private var startsFine=false
    // Ethan's "Direct" compares hand travel with the existing flick speeds.
    // Keep the same press, target and axis decisions. Only the page's source
    // of movement changes. macOS receives pixel deltas, never raw gyroscope
    // data. A sideways swipe still belongs to the app. — GPT-6.3 Astra
    var hasDirectScrolling=false
    private var directPage=false
    private var directRate=0.0
    // Use the current page rate including a speed ramp and brake. Direct
    // mode has no sustained tail, so an idle hand should give a slow pulse.
    var lightSpeed:Double {directPage ? abs(directRate):sustained.lightSpeed}
    var requestedVerticalRate:Double {directPage && active ? directRate:sustained.velocityY}
    private var directPixels=0.0,directPixelsX=0.0
    // Close to the pointer's fine speed. A constant gain keeps a return
    // stroke the same length even when the two speeds differ.
    static let directPixelsPerDegree=48.0
    private func clearDirectPage() {
        directPixels=0;directPixelsX=0;directRate=0
    }
    func hasDirectStep(now:Double)->Bool {
        directPage && active && scrollable && sustained.velocityY != 0 &&
            (earlyVertical || qualified(now:now)) && max(abs(directPixels),abs(directPixelsX))>=1
    }
    // Capture the trial for the whole press. A switch during a gesture must
    // never reinterpret accumulated wheel lines as pixels or change its clock.
    var hasScrollBrake=false
    var hasRelativeBrake=false
    var hasNativeScrollCurve=false
    /// Set before each hold, like the curve. `begin` copies it into the
    /// scroll, so turning it on or off never changes a hold in progress.
    var hasScrollDirectionLock=false
    var hasSmoothPageScroll=false
    var timerInterval:Double {sustained.hasSmoothPageScroll ? WandSustainedScroll.smoothInterval:WandSustainedScroll.wheelInterval}
    private(set) var lastStepWasFine=false
    /// Grow small steps smoothly after slowing down in Codex and Chrome.
    /// Independent of Fine. Set before each hold; `begin` alone captures it.
    var hasPageRamp=false
    var pageRampVersion=0
    // At 10 lines/s or below a whole-line wheel can pause for 100 ms or more.
    // V1 kept the first line. Latest uses pixels from the first vertical step.
    // Sideways swipes, diagonals and the large wheel keep their existing units.
    static let fineUnitsPerLine=WandSustainedScroll.pagePixelsPerLine
    private var fineVerticalStep:Bool {
        !sustained.hasSmoothPageScroll && sustained.velocityX==0 &&
            abs(sustained.velocityY)>0 && abs(sustained.velocityY)<=WandSustainedScroll.fineRate &&
            (startsFine || ((hasFinePageScroll || sustained.preciseReturn) && sustained.hasPaidFirstLine))
    }
    // Capture the owner at press time; opening a HUD later must not turn a
    // native release into an endpoint click. Written by GPT-6.1 Sol.
    private(set) var hasNativeMouseDrag=false
    // Only V3–5 use an anchored wheel swipe instead of moving the pointer.
    // Include the first qualified contextual sample before startDrag posts down.
    func ownsPointerDrag(now:Double)->Bool {
        active && !bannerSwipe && (hasNativeMouseDrag || dragging ||
            (!scrollable && !resolving && qualified(now:now)))
    }
    // Ethan's current touch profile: tap, then hold the second press to scroll.
    // Keep this press-time owner through release and HUD changes. — GPT-6.1 Sol
    private(set) var hasExplicitMouseScroll=false
    /// Ethan restored single-hold target detection for the touch wand. This
    /// press keeps that owner even if the HUD opens before release. — GPT-6.1 Sol
    private(set) var hasContextualMouseHold=false
    /// Continuous signed travel from the shared V2 direction classifier.
    private(set) var directionalTravel=0.0
    var latestTurn:Double {circle.latestTurn}
    private(set) var active=false
    // These are choices for a fresh hold. A probe that loses the token can
    // never retarget a live gesture. Banner ownership is fixed until release.
    var resizeVersion=0
    var usesResizeCursor:Bool {resizeVersion != 1}
    var notificationVersion=0
    private enum BannerMotion { case drag, reversedDrag, original, shortV4, short, fastDrag, returningDrag }
    private var bannerMotion: BannerMotion?
    var reversesBanner:Bool {bannerMotion == .reversedDrag}
    var bannerSwipe:Bool {bannerMotion == .original || bannerMotion == .shortV4 || bannerMotion == .short}
    var fastBannerDrag:Bool {bannerMotion == .fastDrag || bannerMotion == .returningDrag}

    // Ethan wants to dismiss a notification without having to bring the
    // pointer back. V7 keeps the real V6 drag. Only a posted down, actual
    // sideways travel and a matching up can return to this press.
    enum BannerPointer { case hide, restore(from:CGPoint,to:CGPoint), show }
    var onBannerPointer:((BannerPointer)->Void)?
    private var bannerInterrupted=false
    private var bannerDown:CGPoint?
    private var bannerEndpoint:CGPoint?
    private var bannerUp=false
    var lostBannerPointer:Bool {bannerMotion == .returningDrag && bannerInterrupted}

    func bannerButton(down:Bool,at point:CGPoint,posted:Bool) {
        guard bannerMotion == .returningDrag,!bannerInterrupted else{return}
        guard posted,active,dragging,hasContextualMouseHold,!hasNativeMouseDrag,!bannerUp else {
            interruptBanner();return
        }
        if down && bannerDown == nil {bannerDown=point}
        else if !down && bannerEndpoint == point {bannerUp=true}
        else {interruptBanner()}
    }

    func bannerMovement(from start:CGPoint,to end:CGPoint) {
        guard bannerMotion == .returningDrag,!bannerInterrupted else{return}
        guard !bannerUp,(bannerEndpoint ?? bannerDown)==start else{interruptBanner();return}
        guard end != start else{return}
        if bannerEndpoint == nil {onBannerPointer?(.hide)}
        bannerEndpoint=end
    }

    // A handover before the async hit test returns also belongs to this hold.
    func interruptBanner(at time:Double?=nil) {
        guard active, time.map({$0 >= started}) ?? true else{return}
        bannerInterrupted=true
        if bannerEndpoint != nil {onBannerPointer?(.show)}
        bannerDown=nil;bannerEndpoint=nil;bannerUp=false
    }

    func finishBanner(at anchor:CGPoint?,released:Bool) {
        guard bannerMotion == .returningDrag else{return}
        if released,bannerUp,let anchor,anchor==bannerDown,let end=bannerEndpoint,end != anchor {
            onBannerPointer?(.restore(from:end,to:anchor))
        }
        interruptBanner()
    }
    private var bannerTravel:Int64=0
    func claimBanner() {
        guard !dragging else{return}
        switch notificationVersion {
        case 1: bannerMotion = .drag
        case 2: bannerMotion = .reversedDrag
        case 3: bannerMotion = .original
        case 4: bannerMotion = .shortV4
        case 5: bannerMotion = .short
        case 0,7: bannerMotion = .returningDrag
        default: bannerMotion = .fastDrag
        }
        bannerTravel=0
    }
    // Ethan's “normal little flick” on a confirmed notification. Keep the
    // first four points one-to-one for a small wobble, then send three swipe
    // pixels per point. Measure from the anchor so backing up unwinds exactly
    // the same distance, even with tiny samples at a high report rate.
    private func shortFlickPixels(_ step:Int64)->Int64 {
        func pixels(_ x:Int64)->Int64 {
            let fine=min(4,max(-4,x))
            return fine + 3*(x-fine)
        }
        let before=bannerTravel
        bannerTravel+=step
        return pixels(bannerTravel)-pixels(before)
    }
    // Only the historical trackpad versions use wheel2. V5 sends positive
    // wheel2 for positive dx. Never flip shared horizontal navigation.
    func bannerSwipePixels(dx:Int)->Int32 {
        guard bannerSwipe,dragging else{return 0}
        let step=Int64(Int32(clamping:dx))
        guard bannerMotion != .original else{return Int32(clamping:-step)}
        let change=shortFlickPixels(step)
        return Int32(clamping:bannerMotion == .shortV4 ? -change : change)
    }
    // Ethan's single press must drag the banner in the same direction as a
    // tap-then-hold. Notification Centre can ignore a wheel swipe entirely.
    func dragStep(dx:Int,dy:Int)->(x:Int,y:Int) {
        guard fastBannerDrag else{return (reversesBanner ? -dx:dx,dy)}
        guard dragging else{return (0,0)}
        return (Int(shortFlickPixels(Int64(Int32(clamping:dx)))),0)
    }
    private(set) var dragging=false
    private(set) var scrollable=true
    private(set) var circular=false
    private(set) var horizontal=false
    private(set) var sustaining=false
    /// Disabled by default: Ethan prefers a plain tap to exit without clicking.
    var quietStopEnabled=false
    let sustained:WandSustainedScroll
    private var scrollDirection=0.0,directionTravel=0.0,directionTravelX=0.0,sampleTime=0.0
    private var winding=0.0,windingToScroll=0.0,reverseTurn=0.0,reverseAt=0.0
    private var reverseSegments=0
    private let circle:WandCircularScroll
    private var started=0.0,confirmed=0.0,fraction=0.0,moved=false,dropClick=false,droppingClick=false
    private var earlyIntent=WandEarlyScrollIntent()
    // A clear first stroke can beat the hold deadline. Turning this off
    // leaves the regular classifier, velocity curve and native events alone.
    // Compare recognition time with the normal hold deadline, never with an
    // assumed first frame in the app. Keep the last real win across releases.
    private(set) var lastEarlyStart:[String:Int]?
    func recordEarlyStart(now:Double){
        let actual=Int(elapsed(now:now)*1000),normal=Int(holdSeconds*1000)
        guard actual>=0,actual<normal,hasEarlyScroll else{return}
        lastEarlyStart=["ms":actual,"beforeHold":normal-actual,"vertical":earlyVertical ? 1:0]
    }
    var hasEarlyRecognition=true
    var earlyScrollVersion=0
    private var activeEarlyScrollVersion=0
    private var hasPageTarget=false
    // Ethan's "back and forth drag" is one physical press, not a wheel
    // tick. The native end can precede the button release. Remember only
    // its signed distance, never hold or replay the user's scroll events.
    var editorHistoryEnabled = false {
        didSet { if oldValue && !editorHistoryEnabled { cancelEditorHistory() } }
    }
    private(set) var editorBoundary: UInt64=0
    private var canOfferEditorHistory=false
    func cancelEditorHistory() {
        editorBoundary &+= 1
        canOfferEditorHistory=false
        editorPress=nil
    }
    var onEditorPress: ((UUID, CGPoint, Int32, Int) -> Void)?
    private var onEditorRelease: ((Int64, Double) -> Void)?
    func confirmEditor(_ id: UUID, onRelease: @escaping (Int64,Double) -> Void) {
        guard let press=editorPress, press.id==id, press.delta==0, editorHistoryEnabled,
              active,!dragging,scrollable,onEditorRelease==nil else{return}
        onEditorRelease=onRelease
    }
    private var editorPress: (id: UUID, point: CGPoint, delta: Int64)? {
        didSet { if editorPress == nil { onEditorRelease=nil } }
    }
    func considerEditor(_ id: UUID, point: CGPoint, owner: Int32, window: Int) {
        guard editorHistoryEnabled, canOfferEditorHistory, active, sustaining, hasContextualMouseHold, scrollable,
              !resolving, !hasExplicitMouseScroll, !hasNativeMouseDrag, !dragging,
              !bannerSwipe, !hasEarlyScroll, wheelTicks == 0, owner > 0, window > 0,
              editorPress == nil, let onEditorPress else { return }
        editorPress = (id,point,0)
        onEditorPress(id,point,owner,window)
    }
    func editorStrokeEnded(delta: Int64, point: CGPoint) {
        guard let press = editorPress else { return }
        guard press.point == point, press.delta == 0, sustained.editorSwipe(matches:delta) else {
            editorPress = nil
            return
        }
        editorPress?.delta = delta
    }
    func finishEditorPress(accepted: Bool, now: Double) {
        guard let press = editorPress else { return }
        let send = onEditorRelease
        editorPress = nil
        guard accepted, editorHistoryEnabled, active, sustaining, !stale(now:now),
              hasContextualMouseHold, scrollable, !dragging, !bannerSwipe, !earlyVertical,
              sustained.editorSwipe(matches:press.delta) else { return }
        send?(press.delta,now)
    }
    private var lastPage:(time:Double,sign:Double)?
    private var recentPageSign=0.0
    private(set) var wheelTicks=0
    private var heldPageEligible:Bool {
        active && sustaining && hasContextualMouseHold && scrollable &&
            !dragging && !resolving && !directPage && !sustained.hasSmoothPageScroll &&
            sustained.hasScrollDirectionLock
    }
    private var shortPageEligible:Bool {heldPageEligible && hasPageTarget}
    private var allowsUnknownSmallPageAfterHold:Bool {hasEarlyRecognition && activeEarlyScrollVersion != 1}

    // A recognised page scroll must not arm tap-then-hold drag. In a series
    // of little scrolls a 165 ms stroke can finish before the 180 ms check.
    // Only claim that release after a recent actual page tick in the same
    // direction. A neutral tap still clicks and its next press still drags.
    func finishPage(now:Double,duration:Double?)->Int32 {
        defer {
            if shortPageEligible && moved && sustained.velocityX==0 && sustained.velocityY != 0 && !stale(now:now) {
                // Only the sign helps recognise another very short scroll.
                // Never let the last press set the next press’s speed.
                lastPage=(now,sustained.velocityY>0 ? 1:-1)
            }
        }
        guard heldPageEligible,!moved,!hasEarlyScroll,!stale(now:now),now>=started else{return 0}
        let held=duration ?? elapsed(now:now)
        let repeating=hasPageTarget && hasEarlyRecognition && activeEarlyScrollVersion != 1 && held>=0.12 && held<holdSeconds &&
            sustained.repeatsPage(sign:recentPageSign)
        let heldPage=held>=holdSeconds && qualified(now:now) && (hasPageTarget || allowsUnknownSmallPageAfterHold)
        guard repeating || heldPage else{return 0}
        sustained.acceptSmallPage(afterHold:heldPage && allowsUnknownSmallPageAfterHold)
        // A release may land between qualification and the first wheel tick.
        // Pay only the missing initial line. Never flush an existing scroll,
        // a horizontal gesture, a direct trial, or an interrupted hold.
        guard sustained.summary.strokes==1,sustained.velocityX==0,
              sustained.velocityY != 0,!sustained.hasPaidFirstLine else{return 0}
        earlyVertical=repeating;moved=true;wheelTicks+=1
        // A short press can finish just before the first timer tick. A
        // single missing step uses the same units as the timer.
        lastStepWasFine=sustained.pageRampScale != nil || fineVerticalStep
        return sustained.velocityY<0 ? -1:1
    }
    private(set) var earlyVertical=false
    var earlyHorizontal:Bool {earlyIntent.horizontal}
    var hasEarlyScroll:Bool {earlyIntent.horizontal || earlyVertical}
    /// A qualified movement, not merely elapsed hold time. Even a tiny V3 stroke
    /// counts before its fractional wheel output reaches a whole pixel.
    var hasScrollGesture:Bool {moved || earlyHorizontal || (sustaining ? sustained.summary.strokes > 0 : scrollDirection != 0)}
    // Reuse the existing mouse button tap/hold cutoff; do not add a movement buffer.
    let holdSeconds:Double
    private let linesPerDegree:Double
    init(linesPerDegree:Double=1.6,holdSeconds:Double=0.22,sustainedTuning:WandSustainedScroll.Tuning=WandSustainedScroll.Tuning()){
        self.holdSeconds=holdSeconds;self.linesPerDegree=linesPerDegree
        self.sustained=WandSustainedScroll(linesPerDegree:linesPerDegree,tuning:sustainedTuning)
        var tuning=WandCircularScroll.Tuning()
        // Angular degrees, before sensitivity. Recognise the bend while the
        // wand still travels in its original vertical direction.
        tuning.verticalRatio=1;tuning.segment=0.012
        tuning.recogniseTurn=Double.pi/3;tuning.consistency=0.65
        tuning.minPath=0.18;tuning.minExtent=0.05;tuning.minAspect=0.1
        tuning.minDuration=0.06;tuning.window=1.0;tuning.idleEnd=0.35
        circle=WandCircularScroll(tuning:tuning)
    }
    func reset(){
        interruptBanner()
        bannerInterrupted=false
        cancelEditorHistory()
        panelGrip=nil
        lastPage=nil;recentPageSign=0;wheelTicks=0
        directPage=false;clearDirectPage();earlyVertical=false;hasPageTarget=false;lastStepWasFine=false;hasContextualMouseHold=false;hasNativeMouseDrag=false;hasExplicitMouseScroll=false;earlyIntent=WandEarlyScrollIntent();directionalTravel=0;sustained.reset();sustaining=false;active=false;dragging=false;bannerMotion=nil;bannerTravel=0;resolving=false;circular=false;horizontal=false;scrollDirection=0;directionTravel=0;directionTravelX=0;sampleTime=0;winding=0;windingToScroll=0;reverseTurn=0;reverseAt=0;reverseSegments=0;circle.reset();fraction=0;moved=false;dropClick=false;droppingClick=false}
    func begin(now:Double,scrollable:Bool=true,sustain:Bool=false,resolving:Bool=false,hasNativeMouseDrag:Bool=false,hasExplicitMouseScroll:Bool=false,hasContextualMouseHold:Bool=false){
        let previous=lastPage
        reset()
        canOfferEditorHistory=editorHistoryEnabled && hasContextualMouseHold
        if let previous,now>=previous.time,now-previous.time<=0.55 {recentPageSign=previous.sign}
        targetsPress=clickAtPress && hasContextualMouseHold && !hasNativeMouseDrag && !hasExplicitMouseScroll
        self.hasContextualMouseHold=hasContextualMouseHold;self.hasNativeMouseDrag=hasNativeMouseDrag
        activeEarlyScrollVersion=earlyScrollVersion
        startsFine=hasFinePageScroll && finePageVersion != 1
        self.hasExplicitMouseScroll=hasExplicitMouseScroll;active=true;started=now;confirmed=now
        self.scrollable=scrollable;self.resolving=resolving && scrollable;sustaining=sustain
        sustained.reset(now:now)
        directPage = hasDirectScrolling && sustain && scrollable
        sustained.hasSmoothPageScroll=hasSmoothPageScroll && sustain && scrollable && !directPage
        // An explicit trial of the old setting takes precedence for this hold.
        // Keep stroke recognition identical for sideways swipes. Direct
        // never uses the enhanced page speed produced by this detector.
        sustained.hasRelativeBrake=hasRelativeBrake && !(1...3).contains(sustained.brakeVersion)
        sustained.hasScrollBrake=hasScrollBrake && sustain && scrollable && !directPage && !hasSmoothPageScroll
        sustained.hasNativeScrollCurve=hasNativeScrollCurve && !hasSmoothPageScroll && sustain && scrollable
        // Smooth, Direct, the native curve and an explicitly chosen Fine V1
        // keep their own units, so each trial still shows what it did before.
        // — Claude Opus 5.6
        sustained.pageRampVersion=pageRampVersion
        sustained.hasPageRamp=hasPageRamp && hasContextualMouseHold && sustain && scrollable && !directPage &&
            !sustained.hasSmoothPageScroll && !sustained.hasNativeScrollCurve &&
            !(hasFinePageScroll && finePageVersion==1)
        // Every V3 page hold can lock, with either scrolling feel.
        sustained.hasScrollDirectionLock=hasScrollDirectionLock && sustain && scrollable
        sustained.hasConfirmedPage=hasExplicitMouseScroll
    }
    // A lease is renewed only by actual button samples, never by a timer.
    // Stop rather than keep a native drag or scroll alive after telemetry loss.
    /// Only a second flick within ONE press earns a speed boost. If a
    /// release was lost in transit, restart the established page, preserving
    /// its target. Never send a click, a synthetic up or another hold delay.
    func restartPageAfterLostRelease(now:Double)->Bool {
        guard active,sustaining,scrollable,!resolving,!dragging,!directPage,
              moved,sustained.velocityY != 0,!sustained.nativeSwipe else{return false}
        let chrome=sustained.hasChromiumWheel
        sustained.reset(now:now)
        sustained.hasChromiumWheel=chrome
        fraction=0;wheelTicks=0;recentPageSign=0;lastPage=nil;lastStepWasFine=false
        return true
    }
    func confirmHeld(now:Double){if active {confirmed=now}}
    func stale(now:Double)->Bool {active && now-confirmed>0.8}
    /// Ethan's smart hold: the pointer target decides scroll or native drag.
    /// While the bounded probe is outstanding the hold behaves as a scroll
    /// (the safe fallback) and can never start a drag. A reply only applies
    /// before the existing tap/hold decision, so a late, cancelled or unknown
    /// answer never flips a hold that is already acting.
    private(set) var resolving=false
    // Ethan can start pulling a movable HUD card while AppKit is still
    // identifying the window. Track only where the grab is now relative
    // to the press. A missed hit, lift or cancelled press owns no motion.
    private struct PanelGrip {
        var confirmed=false
        var window:Int?
        var x=0,y=0
    }
    private var panelGrip:PanelGrip?
    var probingPanel:Bool {panelGrip != nil && !dragging}
    var confirmedPanel:Bool {panelGrip?.confirmed == true}
    var panelWindow:Int? {panelGrip?.window}
    var retiredPanel:Bool {confirmedPanel && panelWindow==nil}
    func beginPanelProbe() {
        guard active,resolving,!dragging else{return}
        panelGrip=PanelGrip()
    }
    func missPanel() {panelGrip=nil}
    func retirePanel() {panelGrip?.window=nil}
    func panelStep(dx:Int,dy:Int,allowed:Bool)->(x:Int,y:Int)? {
        guard active,var grip=panelGrip,!dragging else{return nil}
        grip.x=allowed ? grip.x+dx:0
        grip.y=allowed ? grip.y+dy:0
        panelGrip=grip
        // Match the existing click tolerance. A still press is a tap, not
        // a speculative mouse down while a shortcut can still own it.
        guard grip.confirmed,hypot(Double(grip.x),Double(grip.y))>4 else{return nil}
        return (grip.x,grip.y)
    }
    @discardableResult
    func setTarget(scrollable:Bool,now:Double,confirmedPage:Bool=false,bundleIdentifier:String?=nil,pageOwner:Int32?=nil,resizeCursor:Bool=false,wandPanel:Bool=false,panelWindow:Int?=nil)->Bool {
        // AXGroup can win the race with the exact window hit. Promote only
        // this pending grab, never a committed scroll, banner or other drag.
        let panel=wandPanel && !hasEarlyScroll && bannerMotion==nil && !confirmedPanel &&
            (resolving || self.scrollable || probingPanel)
        let confirmedNativeDrag = !scrollable && (panel || (resizeCursor && hasContextualMouseHold && (resolving || self.scrollable)))
        guard active,((resizeCursor || wandPanel) ? confirmedNativeDrag : resolving),!dragging,!moved,!qualified(now:now) else{return false}
        if wandPanel {
            if panelGrip==nil {panelGrip=PanelGrip()}
            panelGrip?.confirmed=true
            panelGrip?.window=panelWindow
        }
        // An unknown target keeps ordinary scrolling, never a speculative flick.
        hasPageTarget=hasContextualMouseHold && scrollable && confirmedPage
        sustained.hasConfirmedPage=hasPageTarget
        sustained.bindPage(hasPageTarget ? pageOwner:nil)
        sustained.hasChromiumWheel=scrollable && (sustained.hasSmoothPageScroll || sustained.hasPageRamp) &&
            (bundleIdentifier=="com.google.Chrome" || bundleIdentifier=="com.openai.codex")
        resolving=false;self.scrollable=scrollable;return true
    }
    /// The original call shape, with the same safety: only an outstanding
    /// probe at the very start of a hold can be answered.
    @discardableResult
    func setTarget(scrollable:Bool)->Bool {setTarget(scrollable:scrollable,now:started)}
    /// At the tap/hold decision an unanswered probe settles on scrolling.
    func settleTarget(now:Double){if resolving && qualified(now:now) {resolving=false}}
    func qualified(now:Double)->Bool {active && now-started>=holdSeconds}
    func elapsed(now:Double)->Double {now-started}
    func startDrag(now:Double,immediate:Bool=false)->Bool {
        guard active,!scrollable,!resolving,!dragging,(immediate || qualified(now:now)) else{return false}
        dragging=true;return true
    }
    @discardableResult
    func end(now:Double)->Bool {
        guard active else{return false}
        interruptBanner()
        editorPress=nil
        panelGrip=nil
        hasContextualMouseHold=false;hasNativeMouseDrag=false;hasExplicitMouseScroll=false;active=false;dragging=false;bannerMotion=nil;bannerTravel=0;sustained.reset();dropClick=moved || hasEarlyScroll || now-started>=holdSeconds
        fraction=0;circle.reset();circular=false;return dropClick
    }
    func sample(x:Double=0,y:Double,dt:Double,now:Double?=nil,share:Double=1)->Int32 {
        directionalTravel=0
        guard active,scrollable,x.isFinite,y.isFinite,dt>0,dt<=0.05 else{return 0}
        // V3 measures a stroke from its first held reading, including the readings
        // before the 220 ms tap/hold decision. Only continuation() emits wheel
        // lines. Clear flicks can qualify early without shortening the tap
        // window for ordinary input, uncertain targets or diagonal strokes.
        if sustaining {
            sustained.sample(x:x,y:y,dt:dt,now:now)
            if directPage {
                // Until the page opens, keep only the newest reading, so the
                // tap window is never paid back as a jump.
                let opened=earlyVertical || (now.map{qualified(now:$0)} ?? true)
                if !opened || sustained.velocityY==0 {clearDirectPage()}
                if sustained.velocityY != 0 && (opened || hasEarlyRecognition) {
                    let scale=max(0,min(share,1))*Self.directPixelsPerDegree
                    directPixels += y*dt*scale
                    directPixelsX = sustained.velocityX==0 ? 0:directPixelsX+x*dt*scale
                    directRate = y*scale/WandSustainedScroll.pagePixelsPerLine
                }
            }
            if hasEarlyRecognition,let now, !qualified(now:now), !earlyVertical {
                earlyIntent.sample(x:x,y:y,dt:dt,canSwipe:!resolving && !dragging &&
                    sustained.horizontalStrokeActive && sustained.summary.strokes == 1)
            }
            return 0
        }
        guard now.map({qualified(now:$0)}) ?? true else{return 0}
        sampleTime=now ?? sampleTime+dt
        // Ethan's "micro circles": smaller geometry below retains the same
        // quiet-rate guard, wheel gain and pointer tuning.
        guard hypot(x,y)>1 else{circle.expire(now:sampleTime);reverseTurn=0;reverseSegments=0;return 0}
        let dx=x*dt,dy=y*dt
        var travel=hypot(dx,dy)
        // Ethan's left/right start is the horizontal equivalent of up/down.
        // The first deliberate stroke chooses one axis for the entire hold;
        // sideways portions of its later circle must not switch scroll axes.
        // The first U-turn maps its winding to that direction; subsequent
        // consistent opposite winding reverses it without releasing.
        if scrollDirection==0 {
            directionTravelX+=dx;directionTravel+=dy
            if hypot(directionTravelX,directionTravel)>=0.12 {
                horizontal=abs(directionTravelX)>abs(directionTravel)
                let initialTravel=horizontal ? directionTravelX:directionTravel
                scrollDirection=initialTravel>0 ? 1:-1
                // Include the acquisition stroke once, on its chosen axis.
                directionalTravel=scrollDirection*hypot(directionTravelX,directionTravel)
                fraction=directionalTravel*linesPerDegree
                travel = 0
            }
        }
        let result=circle.update(dx:dx,dy:dy,now:sampleTime,eligible:scrollDirection != 0)
        if result.consumesPointer && !circular {
            circular=true
            winding=result.lines<0 ? 1:-1
            windingToScroll=scrollDirection*winding
        } else if circular {
            let turn=circle.latestTurn
            if turn*winding < -0.005 {
                if sampleTime-reverseAt>0.25 {reverseTurn=0;reverseSegments=0}
                reverseAt=sampleTime;reverseTurn+=abs(turn);reverseSegments+=1
                if reverseTurn>=Double.pi/6 && reverseSegments>=3 {
                    winding = -winding;scrollDirection=windingToScroll*winding
                    fraction=0;reverseTurn=0;reverseSegments=0
                }
            } else if turn*winding>0.005 {
                reverseTurn=0;reverseSegments=0
            }
        }
        // As soon as the starting direction is known, every part of the U
        // continues it. Use the same distance/gain before and after recognition;
        // the returning leg must never leak an opposite signed vertical delta.
        // Only established circular winding can subsequently reverse direction.
        // No output before axis acquisition; keep that small initial travel
        // so choosing an axis neither loses distance nor leaks onto the other.
        if scrollDirection != 0 {
            directionalTravel += scrollDirection*travel
            fraction += scrollDirection*travel*linesPerDegree
        }
        let lines=Int32(max(-12,min(12,fraction.rounded(.towardZero))))
        fraction -= Double(lines)
        if lines != 0 {moved=true}
        return lines
    }
    func continuation(now:Double,pageUnitsPerLine:Double=1)->(x:Int32,y:Int32){
        guard active,sustaining,scrollable,!stale(now:now) else{return(0,0)}
        // Before the hold deadline, a flick opens only its own axis.
        // A horizontal swipe never authorizes an early page step.
        let beforeHold = !qualified(now:now)
        // Ethan's unknown-target fallback is still scrolling after the normal
        // hold. An AX miss must not discard the same deliberate small stroke
        // that a known page accepts. Early flicks and short repeats still need
        // positive page evidence; the original trial keeps its old threshold.
        // Found and fixed by GPT-6.1 Sol.
        if !beforeHold && heldPageEligible && !moved && (hasPageTarget || allowsUnknownSmallPageAfterHold) {
            sustained.acceptSmallPage(afterHold:allowsUnknownSmallPageAfterHold)
        }
        if beforeHold {
            guard hasEarlyRecognition else{return (0,0)}
            let sideways=earlyIntent.horizontal && sustained.nativeSwipe
            let velocity=sustained.velocityY
            let slowStart=sustained.hasSmoothPageScroll &&
                abs(velocity)<sustained.linesPerSecond(peak:sustained.tuning.strokeSpeed)
            let page=hasPageTarget && sustained.velocityX==0 && sustained.summary.strokes==1 &&
                (earlyVertical ||
                 earlyIntent.allowsPageFlick(velocity:velocity,held:now-started,slowStart:slowStart,
                    version:heldPageEligible || activeEarlyScrollVersion==1 ? activeEarlyScrollVersion:2))
            guard sideways || page else{clearDirectPage();return(0,0)}
        }
        if directPage && sustained.velocityY != 0 {
            sustained.skipOutput(now:now)
            guard directPixels.isFinite,directPixelsX.isFinite else{clearDirectPage();return(0,0)}
            let wholeX=directPixelsX.rounded(.towardZero),wholeY=directPixels.rounded(.towardZero)
            directPixelsX -= wholeX;directPixels -= wholeY
            let x=Int32(max(-32767,min(32767,wholeX))),y=Int32(max(-32767,min(32767,wholeY)))
            if x != 0 || y != 0 {
                moved=true;wheelTicks+=1;lastStepWasFine=true
                if beforeHold {earlyVertical=true}
            }
            return (x,y)
        }
        // `tick` applies the ramp's own scale. Here it only marks the step as
        // pixels, so the event is never posted as that many wheel lines.
        let fine=sustained.pageRampScale != nil || fineVerticalStep
        let paceFirst = !moved && hasEarlyRecognition && activeEarlyScrollVersion==0 &&
            hasContextualMouseHold && !sustained.hasSmoothPageScroll &&
            !(hasFinePageScroll && finePageVersion==1 && abs(sustained.velocityY)<=WandSustainedScroll.fineRate)
        let result=sustained.tick(now:now,pageUnitsPerLine:fine ? Self.fineUnitsPerLine:pageUnitsPerLine,
                                  fineStart:fine && startsFine,paceFirstLine:paceFirst)
        lastStepWasFine=fine || sustained.sentPixels
        // A release before the first wheel tick must still be a click.
        if beforeHold && !earlyIntent.horizontal && result.y != 0 {earlyVertical=true}
        if result.x != 0 || result.y != 0 {moved=true;wheelTicks+=1}
        return result
    }
    func consumes(buttons:Int)->Bool {
        if active {return true}
        // Device reports an endpoint click as ordered down/up frames after
        // mouse-button release. Keep dropping it until its up, never the next physical tap.
        if dropClick && buttons & 1 != 0 {dropClick=false;droppingClick=true;return true}
        if droppingClick {
            if buttons & 1 == 0 {droppingClick=false}
            return true
        }
        return false
    }
}


/// What a plain mouse button hold should do with the target under the pointer,
/// judged from the Accessibility roles of the hit element and its ancestors
/// (nearest first). Restored from the earlier contextual hold, with safer
/// failure handling: only a positive answer can produce a native drag.
///
/// Ethan, 2026-12-11: "single click and hold to do scroll. Unless there's no
/// scroll at all, in which case it will just default naturally to the click and
/// drag." `noScroll` is that positive "no scroll at all" evidence: a concrete
/// element whose ancestors reach the window/app boundary with no scroll area,
/// web document or list-like container between them. It is not the same as
/// `unknown` (hit-test failure, timeout, broken chain or a bare window), which
/// keeps the safe scrolling fallback so doubt never becomes a surprise drag.
/// Only the current touch wand's contextual hold turns `noScroll` into a
/// native drag; older profiles keep scrolling there. Written by Claude Opus 5.5.
enum WandHoldTarget:String,Equatable {
    case scroll,drag,noScroll,unknown
    /// Explicitly draggable controls and notification subroles win inside a scroll area.
    static let notificationSubroles:Set<String>=["AXNotificationCenterAlert","AXNotificationCenterBanner","AXNotificationCenterAlertStack"]
    static let resizeRoles:Set<String>=["AXSplitter","AXGrowArea","AXHandle"]
    static let controlRoles:Set<String>=["AXScrollBar","AXValueIndicator","AXSlider"]
    static let draggableRoles=controlRoles.union(notificationSubroles).union(resizeRoles)
    /// Verified macOS banners use Banner/AlertStack, not only the older Alert.
    /// Scope the subrole to Notification Center: widgets and its empty scrolling
    /// background still scroll; an unrelated app cannot opt itself into dragging.
    static func notificationRole(bundleIdentifier:String,role:String,subrole:String)->String? {
        guard bundleIdentifier=="com.apple.notificationcenterui",role=="AXGroup",notificationSubroles.contains(subrole) else{return nil}
        return subrole
    }
    /// A real scrolling surface: native scroll views and web documents.
    static let scrollRoles:Set<String>=["AXScrollArea","AXWebArea"]
    /// A window/app boundary ends the search. On its own it proves nothing;
    /// reached from a concrete element it proves there is no scroll (`noScroll`).
    /// Custom message lists can expose AXList -> AXWindow with no AXScrollArea.
    /// Keep their ordinary hold scrolling; tap-then-hold still drags deliberately.
    static let surfaceRoles:Set<String>=["AXWindow","AXSheet","AXDrawer","AXApplication","AXMenuBar"]
    /// Lists, tables and outlines often scroll without exposing AXScrollArea
    /// (the 2026-10-31 custom message list). Seeing one keeps the scroll fallback.
    static let collectionRoles:Set<String>=["AXList","AXTable","AXOutline","AXBrowser","AXGrid","AXRow","AXCell","AXColumn"]
    /// Layout wrappers say nothing about the content under the pointer. A web
    /// view whose page is not yet exposed can look like AXGroup -> AXWindow;
    /// that chain alone must stay unknown, so page scrolling keeps working.
    static let genericRoles:Set<String>=["AXGroup","AXSplitGroup","AXLayoutArea","AXLayoutItem","AXUnknown","AXMatte"]
    static func ends(at role:String)->Bool {
        draggableRoles.contains(role) || scrollRoles.contains(role) || surfaceRoles.contains(role)
    }
    static func classify(roles:[String],singleHoldResize:Bool=true,controlDrag:Bool=true)->WandHoldTarget {
        var collection=false,content=false
        for role in roles {
            // A disabled resize handle must not turn into an ordinary
            // no-scroll target and thereby start the same drag anyway.
            if !singleHoldResize && resizeRoles.contains(role) {return .unknown}
            if !controlDrag && controlRoles.contains(role) {continue}
            if draggableRoles.contains(role) {return .drag}
            if scrollRoles.contains(role) {return .scroll}
            // Reaching the window from a concrete element proves there is no
            // scroll surface under it. A hit on the window itself, a list-like
            // container or only layout wrappers proves nothing.
            if surfaceRoles.contains(role) {return content && !collection ? .noScroll : .unknown}
            if collectionRoles.contains(role) {collection=true}
            else if !genericRoles.contains(role) {content=true}
        }
        // Empty, broken or timed-out chains prove nothing. Keep scrolling:
        // an unknown answer must never select text or move a window.
        return .unknown
    }
    /// The touch wand's contextual first hold drags a draggable control or a
    /// target proven to have no scroll at all; other profiles drag only the former.
    func startsNativeDrag(contextual:Bool)->Bool {self == .drag || (contextual && self == .noScroll)}
}

/// Compare the resize arrow alone with the independent Accessibility answer.
/// Only the input lane writes these counters. Matching a known cursor (identity)
/// skips image comparison. A copied arrow (image) or non-match (other) uses it.
/// No cursor image, position, app name or press identifier is kept here.
final class WandResizeObservation: @unchecked Sendable {
    private let start=ProcessInfo.processInfo.systemUptime
    var cursor:String?,target:String?
    var applied=false,targetApplied=false
    var cursorTime=0,targetTime=0,cursorCost=0
    private var counted=false
    func micros()->Int {Int((ProcessInfo.processInfo.systemUptime-start)*1_000_000)}
    func count(in totals:inout [String:Int])->String? {
        guard let cursor,let target,!counted else{return nil}
        counted=true
        let key=cursor+"."+target+(applied ? ".applied":".unused")
        totals[key,default:0]+=1
        // Keep actual read time separate from queueing and from the time
        // the press target was chosen. A cursor can win after an early
        // 'scroll' decision but never after a gesture has started.
        func duration(_ name:String,_ us:Int,_ sums:inout [String:Int]){
            sums[name+".count",default:0]+=1
            sums[name+".totalUs",default:0]+=us
            sums[name+".maxUs"]=max(us,sums[name+".maxUs"] ?? 0)
        }
        duration("read."+cursor,cursorCost,&totals)
        duration("cursor."+cursor,cursorTime,&totals)
        duration("accessibility."+target,targetTime,&totals)
        let winner=applied ? "cursor":targetApplied ? "target":"neither"
        if applied || targetApplied {
            duration("decision."+winner,applied ? cursorTime:targetTime,&totals)
        } else {totals["decision.neither.count",default:0]+=1}
        // Shadow comparison only. No change to list scrolling or native
        // drags. An AX-only resize would be lost by dropping that check.
        let arrow=cursor=="identity" || cursor=="image"
        let handle=target=="edge" || target=="resize"
        let comparison=arrow ? (handle ? "both":"arrowOnly"):(handle ? "accessibilityOnly":"neither")
        totals["resize."+comparison,default:0]+=1
        return key+"="+String(totals[key] ?? 0)+" winner="+winner
    }
}

/// One bounded Accessibility probe, deliberately excluding titles, values and text.
/// The role chain and owner let a failed hold be attributed without recording chats.
struct WandHoldTargetProbe {
    // Ethan wants the unusual one-press exceptions individually visible.
    // Snapshot them at the press. A change can never redirect an active drag.
    struct Options {
        var header=true,controls=true,notifications=true,beam=true,swipeBanners=false
        var wholeTrack=false
        var viewerThird=false
        var checksTracks:Bool {controls && wholeTrack}
    }
    // Ethan: "the actual slider bar area, not the handle". A media player
    // can expose the track as a sibling of a generic hit target. Only a
    // real slider or scroll bar containing the original press can claim it.
    // Never infer a track from a progress display, artwork or its aspect.
    static func track<Node>(at point:CGPoint,root:Node,limit:Int=36,
                            frame:(Node)->CGRect?,role:(Node)->String?,enabled:(Node)->Bool?,
                            children:(Node,Int)->[Node],withinBudget:()->Bool)->String? {
        var remaining=limit
        func visit(_ item:Node,_ depth:Int)->String? {
            guard remaining>0,depth<32,withinBudget() else{return nil}
            remaining-=1
            guard let rect=frame(item),!rect.isEmpty,rect.contains(point),
                  let name=role(item),withinBudget() else{return nil}
            if name=="AXSlider" || name=="AXScrollBar" {
                return enabled(item) != false && withinBudget() ? name:nil
            }
            guard remaining>0, WandHoldTarget.genericRoles.contains(name) ||
                  ["AXWindow","AXSheet","AXWebArea","AXScrollArea","AXSplitGroup"].contains(name)
            else{return nil}
            for next in children(item,remaining).prefix(remaining) {
                if let found=visit(next,depth+1){return found}
                if remaining<=0 || !withinBudget(){break}
            }
            return nil
        }
        return visit(root,0)
    }
    var options=Options()
    var roles:[String]=[]
    // The owner of the original hit, never a guess from the frontmost
    // application. Keep it transient and out of the diagnostic record.
    var recipient:Int32?
    var bundleIdentifier:String="unknown"
    var stop:String="unavailable"
    var error:Int=0
    var milliseconds:Int=0
    var nativeTitleBar=false
    // The Debug sky is a drag surface within an otherwise scrollable page.
    // A missing marker, unknown origin or late response keeps ordinary scrolling.
    static let beamButtonID="wand-debug-observatory-beam"
    static func isDebugDragControl(_ id:String?) -> Bool {
        guard let id else{return false}
        // The page owns the matching IDs. Check the exact local origin as
        // well. A button label, generic web role or cursor isn't enough.
        return id == beamButtonID || id.hasPrefix("wand-debug-reorder-") && id.count>19
    }
    var retryDebugHit:Bool {
        guard options.beam,!debugBeam,!nativeResizeEdge,!nativeTitleBar,
              milliseconds<130,roles.isEmpty || roles.first=="AXButton" else{return false}
        return ["budget","role-error","hit-error","parent-error"].contains(stop) ||
            (stop=="boundary" && roles.last=="AXWebArea" && milliseconds>=45)
    }
    // A busy web view sometimes answers only the second lookup. This
    // can confirm early scrolling; it must never turn a miss into a drag.
    var retryPageHit: Bool {
        guard recipient != nil, bundleIdentifier != "com.apple.notificationcenterui",
              target == .unknown, milliseconds < 56 else { return false }
        return stop == "hit-error" || stop == "role-error" || stop == "parent-error"
    }
    func confirmsPage(on retry: Self) -> Bool {
        retryPageHit && recipient == retry.recipient && retry.stop == "boundary" &&
        retry.target == .scroll && !retry.debugBeam &&
        retry.roles.last.map(WandHoldTarget.scrollRoles.contains) == true &&
        (bundleIdentifier == "unknown" || bundleIdentifier == retry.bundleIdentifier)
    }
    static func isDebugBeamPage(_ url:URL?,dashboard:URL) -> Bool {
        guard let url,url.scheme==dashboard.scheme,url.port==dashboard.port,url.user==nil,url.password==nil,
              url.host==dashboard.host || url.host=="localhost" else{return false}
        return ["","/","/index.html"].contains(url.path)
    }
    // Ethan: "triple click and then hold on the third click" to pan.
    // Only our canvas inside the Wand assembly viewer owns this hold.
    static func isAssemblyPage(_ url:URL?)->Bool {
        guard let url,url.user==nil,url.password==nil else{return false}
        let path=url.path
        func matches(_ base:String)->Bool {
            path==base || path==base+"/" || path==base+"/index.html"
        }
        if url.scheme=="https",url.host=="ethansk.github.io",url.port==nil || url.port==443 {
            return matches("/magic-wand/assembly")
        }
        guard url.scheme=="http",url.port==8849,["localhost","127.0.0.1"].contains(url.host ?? "") else{return false}
        return matches("/magic-wand/hardware/carbon-rod-holders/assembly") || matches("/docs/assembly")
    }
    var debugBeam=false
    var viewerCanvas=false
    var viewerDrag:Bool {
        options.viewerThird && viewerCanvas && stop=="boundary" && roles.last=="AXWebArea"
    }
    var nativeResizeEdge=false
    var singleHoldResize=true
    /// "No scroll at all" also requires that traversal actually stopped at
    /// that boundary; a budget, depth or attribute failure stays unknown.
    var target:WandHoldTarget {
        if viewerDrag {return .drag}
        if options.header && stop == "codex-tabs" && bundleIdentifier == "com.openai.codex" {return .scroll}
        if options.beam && debugBeam && stop=="web-hit" {return .noScroll}
        if options.beam && debugBeam && stop=="boundary" && roles.first=="AXButton" && roles.last=="AXWebArea" {return .noScroll}
        if (options.header && nativeTitleBar) || (singleHoldResize && nativeResizeEdge) {return .drag}
        if let role=roles.last {
            if !options.controls && WandHoldTarget.controlRoles.contains(role) {return .unknown}
            if !options.notifications && WandHoldTarget.notificationSubroles.contains(role) {return .unknown}
        }
        let target=WandHoldTarget.classify(roles:roles,singleHoldResize:singleHoldResize,controlDrag:options.controls)
        return target == .noScroll && stop != "boundary" ? .unknown : target
    }
    var diagnostic:String {
        let chain=roles.prefix(32).map{String($0.prefix(48))}.joined(separator:">")
        return "app=\(bundleIdentifier.prefix(128)) roles=\(chain) stop=\(stop) error=\(error) ms=\(milliseconds) titleBar=\(nativeTitleBar) resizeEdge=\(nativeResizeEdge) beam=\(debugBeam)"
    }
}

/// Ethan wants a single hold on resize arrows. Require a native window
/// boundary, a settable size and a very narrow frame hit. Never infer a
/// divider from an arbitrary thin AXGroup in a page.
enum WandResizeEdge {
    struct Window {
        let owner: Int32
        let frame: CGRect
    }

    // A page behind an outside edge can win the Accessibility hit test.
    // Stop at the first covering window, even if it isn't resizable. Never
    // look through it for a more convenient edge. — GPT-6.3 Astra
    static func frontEdge<S: Sequence>(_ point: CGPoint, windows: S) -> Window? where S.Element == Window {
        for window in windows {
            if contains(point, window: window.frame) { return window }
            if window.frame.contains(point) { return nil }
        }
        return nil
    }

    static func matches(_ candidate: CGRect, frame: CGRect) -> Bool {
        abs(candidate.minX-frame.minX) <= 1 && abs(candidate.maxX-frame.maxX) <= 1 &&
        abs(candidate.minY-frame.minY) <= 1 && abs(candidate.maxY-frame.maxY) <= 1
    }

    static func contains(_ point:CGPoint,window:CGRect)->Bool {
        guard [window.origin.x,window.origin.y,window.width,window.height,point.x,point.y].allSatisfy(\.isFinite),
              window.width>6,window.height>6 else{return false}
        let dx=min(point.x-window.minX,window.maxX-point.x)
        let dy=min(point.y-window.minY,window.maxY-point.y)
        return dx >= -3 && dy >= -3 && min(dx,dy)<=3
    }
}

/// Native traffic-light geometry identifies an otherwise role-less title bar.
/// A generic window or custom list alone must still keep scrolling. — GPT-6.1 Sol
enum WandTitleBarHit {
    static let maximumHeight:CGFloat = 64
    static func contains(_ point:CGPoint,window:CGRect,closeButton:CGRect)->Bool {
        guard !window.isEmpty,!closeButton.isEmpty,
              [point.x,point.y,window.minX,window.minY,window.width,window.height,
               closeButton.minX,closeButton.minY,closeButton.width,closeButton.height].allSatisfy(\.isFinite),
              window.contains(point),window.contains(closeButton),closeButton.height<=32 else{return false}
        let inset=closeButton.minY-window.minY
        guard inset>=0,inset<=24 else{return false}
        let bottom=min(window.minY+maximumHeight,closeButton.maxY+inset)
        return point.y<bottom
    }
}

/// Ethan: waking from rest must "return to the state it was on before
/// sleeping". Remember the mouse-follow choice when the wand comes to rest
/// and restore exactly that on pickup, instead of always entering mouse mode.
/// A manual mouse button choice made meanwhile wins, and the recording pause keeps
/// pointing off until recording or a manual choice ends it.
struct WandRestFollowMemory {
    private(set) var remembered:Bool?
    /// The wand has just come to rest; `following` is the choice it had.
    mutating func cameToRest(following:Bool) {remembered=following}
    /// A deliberate mouse button choice replaces whatever rest remembered.
    mutating func manualChoice() {remembered=nil}
    /// Recording starts while resting: report the choice rest is hiding so
    /// recording can resume it later, and stop rest from also restoring it.
    mutating func handOverToRecording()->Bool {defer{remembered=nil};return remembered==true}
    /// Recording ended while the wand still rests: restore on pickup instead
    /// of starting mouse mode on the desk.
    mutating func restoreOnPickup() {remembered=true}
    /// Pickup: whether to switch mouse follow back on. Always forgets.
    mutating func pickedUp(recordingPaused:Bool)->Bool {
        defer{remembered=nil}
        return !recordingPaused && remembered==true
    }
    mutating func reset() {remembered=nil}
}

/// The HUD button in an active review: tap cancels; a long press stages the working selection.
/// Ethan now calls this the "selection"; former "bucket" / "commit set"
/// mean Better Git's pending staging selection,
/// not a Git commit. Formerly a double-click action. Pointer motion is unbuffered.
struct WandReviewExitGesture {
    // The HUD button in Ethan's selected Review changes / Stage files set. A 0.5 s
    // hold stages and stays. One short click waits out the double-click
    // window (at most 0.3 s) and then exits; a second short press inside it
    // asks Agentic Mouse to toggle the set instead. That second press can
    // still be held to stage: its down alone never toggles.
    enum Release { case none, wait, toggle, commit }
    static let holdSeconds = 0.5
    static let doubleClickSeconds = 0.3
    /// Review navigation waits this long, at most, for the toggle's acknowledgement.
    static let toggleAcknowledgementSeconds = 1.0
    private var pressedAt: Double?
    private var committed = false
    private var secondPress = false
    private var toggledAt: Double?
    /// When one short click exits unless a second press arrives first.
    private(set) var tapDeadline: Double?
    /// The HUD button is down.
    var pending: Bool { pressedAt != nil }
    /// One short click is waiting for a possible second press.
    var awaitingSecond: Bool { tapDeadline != nil }
    func toggling(now: Double) -> Bool {
        guard let toggledAt else { return false }
        return now >= toggledAt && now - toggledAt < Self.toggleAcknowledgementSeconds
    }
    mutating func down(now: Double) {
        guard pressedAt == nil else { return }
        secondPress = tapDeadline.map { now <= $0 } ?? false
        tapDeadline = nil
        pressedAt = now; committed = false
    }
    mutating func commitIfHeld(now: Double) -> Bool {
        guard let pressedAt, !committed, now - pressedAt >= Self.holdSeconds else { return false }
        committed = true; return true
    }
    mutating func up(now: Double, window: Double = WandReviewExitGesture.doubleClickSeconds) -> Release {
        guard let pressedAt else { return .none }
        let second = secondPress, held = committed
        self.pressedAt = nil; committed = false; secondPress = false
        if held { return .none }
        if now - pressedAt >= Self.holdSeconds { return .commit }
        if second { return .toggle }
        tapDeadline = now + max(0, min(Self.doubleClickSeconds, window))
        return .wait
    }
    /// A waiting tap whose window has passed (its timer ran late) ends now.
    mutating func expiredTap(now: Double) -> Bool {
        guard pressedAt == nil, let tapDeadline, now > tapDeadline else { return false }
        self.tapDeadline = nil; return true
    }
    /// The tap timer for `deadline`; a superseded timer finds another or none.
    mutating func tapTimedOut(deadline: Double) -> Bool {
        guard pressedAt == nil, tapDeadline == deadline else { return false }
        tapDeadline = nil; return true
    }
    mutating func cancelTap() -> Bool {
        guard tapDeadline != nil else { return false }
        tapDeadline = nil; return true
    }
    mutating func toggleRequested(now: Double) { toggledAt = now }
    /// Agentic Mouse's change from one set to the other answers our own recent
    /// toggle; presses made since then belong to the new set.
    mutating func acknowledgeToggle(from: String?, to: String?, now: Double) -> Bool {
        guard toggling(now: now), let from, let to, from != to else { return false }
        toggledAt = nil; return true
    }
    mutating func reset() { pressedAt = nil; committed = false; secondPress = false; tapDeadline = nil; toggledAt = nil }
}

/// Ethan's "eyes mode" = Review changes; "bang mode" / "!" = Stage files.
/// Turns rough clockwise/anticlockwise loops, squares, diamonds and single
/// corners into review ratchets. Better Git owns preview and staging.
/// Screen coordinates: positive Y points down, so positive turning is clockwise
/// (next) and negative is anticlockwise (previous).
///
/// Clean 2026-10-19 redesign. Ethan: "each corner of the square... one revolution
/// does four jumps evenly spread" and "if I just wanted to flick in a clockwise
/// direction... it would just do one jump". North->east is next; east->north,
/// including the same arc straight back, is previous; north->west is previous.
/// The former detector summed signed per-packet headings with tolerance boosts,
/// so turnarounds, tremor and slow motion became missed flicks and random
/// back-and-forth. Here:
/// - Headings come only from spatial segments sized to the gesture itself, so
///   speed, Bluetooth bunching and packet count do not change them.
/// - A run counts the unwrapped turn of its travel direction from its opening
///   stroke. Wobble cancels instead of accumulating. The first step needs a rough
///   quarter (45 degrees); each further step a full quarter, so a loop gives four
///   evenly spaced steps at any radius, and turning back by a quarter from the
///   furthest point reached gives one opposite step.
/// - A sharp about-face (a large turn within a short, size-relative path) is a
///   straight reversal, never winding: it starts a fresh run, so a curved arc
///   traced back afterwards counts as its own opposite quarter.
/// - A step also needs sideways travel into the turn, by a fraction of the
///   gesture's size. Tremor or a turnaround hook turns the heading without it.
///   A sharp turn is held until its outgoing stroke leaves the short path in
///   which it could still become an about-face (or the wand settles).
/// - Floors rise with hand noise learned from the packets themselves, so a steady
///   hand keeps tiny gestures and a shaky one cannot invent turns.
/// - A pause does not reset anything by time alone. When movement resumes, a
///   consistent direction continues the run (very slow motion), and a new
///   direction starts a fresh run from the pause point (a separate gesture).
/// Nothing here moves or buffers the pointer.
struct WandReviewCircle {
    enum Event:String {case none,start,segment,pending,cancelled,cusp,resumed,step,settled,rest,gap,jump,invalid}
    struct Snapshot {
        let event:Event,active:Bool,turn:Double,effective:Double,scale:Double,segment:Double
        let pending:Int,direction:Int,runSteps:Int,credit:Double,sideways:Double
        // Read-only diagnostics. `credit` is retired (no return allowance) and always 0.
        let noise:Double,paused:Bool,jitter:Double,wobble:Double
    }
    // Turning of the path's travel direction, in degrees.
    static let firstTurnDegrees = 45.0     // a rough quarter-turn earns a run's first step
    static let quarterTurnDegrees = 90.0   // each further step, and turning back to an opposite step
    static let cuspTurnDegrees = 115.0     // this much turning within a short path is an about-face
    static let straightDegrees = 10.0      // a segment this far off the opening chord ends the opening stroke
    static let continueDegrees = 45.0      // after a pause, a direction within this continues the run
    static let cancelBackDegrees = 20.0    // falling this far back below a threshold cancels it
    static let sharpDegrees = 40.0         // a turn this sharp at one junction may still become an about-face
    // Geometry: degrees of wand angle, or fractions of the gesture's own size.
    static let segmentFraction = 0.12, minimumSegment = 0.03, maximumSegment = 1.0, partialSegment = 0.5
    static let referenceSegments = 2.0     // opening-stroke chord length, in segments, for the reference
    static let reliableNoise = 6.0         // an opening chord shorter than this many noise widths is unreliable
    static let cuspNoise = 4.0             // a partial segment must be this many noise widths to show an about-face
    static let confirmFraction = 0.3       // sideways travel into a turn
    static let cuspFraction = 0.4          // the short path, as a fraction of the gesture's size, of an about-face
    static let settleFraction = 0.15       // smaller sideways travel accepted once the wand settles
    static let strongFraction = 0.6        // sideways travel that confirms even a sharp turn at once
    static let stepPathFraction = 0.5      // path between steps, as a fraction of the gesture's size
    static let minimumSideways = 0.05, minimumPath = 0.1, restTravel = 0.05
    // Learned hand noise raises these floors: packets while still, and sideways
    // scatter of moving packets (the firmware dead zone hides tremor at rest but
    // passes it during motion). A steady hand keeps small gestures; a shaky one
    // cannot invent turns.
    static let noiseSegment = 3.5, noiseTravel = 2.5, wobbleWeight = 1.5, noiseCeiling = 0.4
    // Pause classification only, in seconds; nothing waits on a timer and no
    // minimum speed is imposed. A corner with a short sideways leg is accepted
    // once the wand settles; a longer pause marks where a new gesture may begin.
    static let settleSeconds = 0.12, restSeconds = 0.35, gapSeconds = 1.0
    // Tremor is a fast wobble: only closely spaced packets can show it. Widely
    // spaced packets (slow sparse input) show shape, never noise.
    static let tremorSpan = 0.1

    private(set) var event = Event.none
    private(set) var active = false
    private var x=0.0,y=0.0,lastTime:Double?
    private var jitter=0.0,wobble=0.0,jitterCount=0.0,wobbleCount=0.0
    private var progressX=0.0,progressY=0.0,lastProgress:Double?
    private var settled=false,paused=false,pauseX=0.0,pauseY=0.0
    // Spatial segments: heading is measured only between points a segment apart.
    private var anchorX=0.0,anchorY=0.0,heading:Double?,path=0.0
    // The two previous moving packets, for the sideways-scatter noise estimate.
    private var priorX=0.0,priorY=0.0,olderX=0.0,olderY=0.0,olderTime=0.0,priorTime=0.0,moving=0
    private var lastDX=0.0,lastDY=0.0,lastPacket:Double?
    // The furthest point along the current heading since the last segment:
    // where an about-face actually turned round.
    private var extremeX=0.0,extremeY=0.0,extremeReach=0.0
    // One run, between about-faces and redirected pauses. `turn` is the unwrapped
    // heading change since the run's first segment; `reference` is the direction
    // of its opening stroke.
    private var turn=0.0,firstHeading=0.0,reference=0.0,referenceChord=0.0,referenceLocked=false
    private var window:[(path:Double,turn:Double)]=[]
    private var runX=0.0,runY=0.0,runSteps=0
    // The gesture's size: the furthest distance from where the current step window
    // began (run start or last step). Rotation-invariant, unlike a bounding box.
    private var windowX=0.0,windowY=0.0,spread=0.0,previousExtent=0.0,stepPath=0.0
    private var direction=0.0,next=0.0,peak=0.0,peakX=0.0,peakY=0.0,peakHeading=0.0
    private var refX=0.0,refY=0.0,refHeading=0.0
    private var pendingSign=0.0,pendingThreshold=0.0,pendingX=0.0,pendingY=0.0,pendingHeading=0.0,pendingPartial=false
    private var pendingSharp=false,armX=0.0,armY=0.0,armSideways=0.0,recentTurn=0.0

    // Bounded spatial evidence, cleared on an accepted step or mode reset.
    private var smallLoop:[(x:Double,y:Double)]=[]
    private var smallerCurve:[(x:Double,y:Double)]=[]
    var isCircling: Bool { direction != 0 }
    /// Keeps the learned noise floors; everything about the gesture starts afresh.
    mutating func reset(){let learned=(jitter,wobble,jitterCount,wobbleCount);self=Self();(jitter,wobble,jitterCount,wobbleCount)=learned}
    /// Replay only: start from noise floors recorded in a trace snapshot.
    mutating func restoreNoise(jitter learnedJitter:Double,wobble learnedWobble:Double) {
        guard learnedJitter.isFinite,learnedWobble.isFinite else{return}
        jitter=max(0,min(0.1,learnedJitter));wobble=max(0,min(0.1,learnedWobble));jitterCount=20;wobbleCount=20
    }

    private static func radians(_ degrees:Double)->Double {degrees*Double.pi/180}
    private static func wrap(_ angle:Double)->Double {
        var value=angle
        while value>Double.pi {value-=2*Double.pi}
        while value < -Double.pi {value+=2*Double.pi}
        return value
    }
    /// Persistent tremor raises a noise estimate within a few packets; one shape
    /// corner among sparse packets barely moves it.
    private static func robust(_ value:Double,_ estimate:Double)->Double {min(value,estimate*3+0.01,0.1)}
    private var extent:Double {spread}
    private var scale:Double {max(extent,previousExtent*0.5)}
    private var noise:Double {max(jitter,wobble*Self.wobbleWeight)}
    private func floor(_ base:Double,_ factor:Double,_ level:Double)->Double {min(Self.noiseCeiling,max(base,level*factor))}
    private var segmentLength:Double {max(floor(Self.minimumSegment,Self.noiseSegment,noise),min(Self.maximumSegment,scale*Self.segmentFraction))}
    /// The short path within which a large turn is an about-face rather than winding.
    private var cuspReach:Double {max(Self.cuspFraction*scale,segmentLength)}
    /// An opening chord a few noise widths long (or locked) can anchor a turn.
    // An unfiltered opening needs a full segment, not a half-segment of tremor.
    private var referenceReliable:Bool {referenceLocked || referenceChord>=max(segmentLength,Self.reliableNoise*noise)}
    /// Turn measured from the run's opening stroke.
    private func effective(_ raw:Double)->Double {raw-Self.wrap(reference-firstHeading)}
    private var sideways:Double {
        guard pendingSign != 0 else{return 0}
        return pendingSign*(-(x-pendingX)*sin(pendingHeading)+(y-pendingY)*cos(pendingHeading))
    }
    var snapshot:Snapshot {
        let degrees=180/Double.pi
        return Snapshot(event:event,active:active,turn:turn*degrees,effective:effective(turn)*degrees,scale:scale,segment:segmentLength,
                        pending:Int(pendingSign),direction:Int(direction),runSteps:runSteps,credit:0,sideways:sideways,
                        noise:noise,paused:paused,jitter:jitter,wobble:wobble)
    }
    private mutating func note(_ next:Event) {
        let rank:[Event:Int]=[.none:0,.segment:1,.start:2,.resumed:2,.pending:3,.cancelled:4,.cusp:5,.rest:6,.gap:6,.step:7,.settled:7,.jump:8,.invalid:8]
        if rank[next,default:0]>=rank[event,default:0] {event=next}
    }

    // MARK: Packets and pauses

    mutating func sample(dx:Double,dy:Double,now:Double)->Int32 {
        event = .none
        guard dx.isFinite,dy.isFinite,now.isFinite else{reset();event = .invalid;return 0}
        guard hypot(dx,dy)<30 else{reset();event = .jump;return 0}
        // A transport gap, or no progress for restSeconds, is a pause at the last
        // position before this packet; this packet's movement then decides how
        // the run resumes.
        if active,!paused {
            if let lastTime,now-lastTime>Self.gapSeconds {pause();note(.gap)}
            else if let lastProgress,now-lastProgress>=Self.restSeconds {pause();note(.rest)}
        }
        lastTime=now;x+=dx;y+=dy
        // The first packet after construction or reset only sets the baseline: it
        // may carry a stale NAV total, and nothing about the hand is known yet.
        if lastProgress==nil {progressX=x;progressY=y;lastProgress=now}
        // Sideways scatter of each moving packet from the chord joining its
        // neighbours: tremor counts, acceleration along the path does not.
        // Review now receives slow motion before the HUD speed floor. Learn
        // sideways noise from the opening packets too, before an apparent
        // first turn can be mistaken for an intentional loop.
        if !settled,dx != 0 || dy != 0 {
            if moving>=2 && now-olderTime<=Self.tremorSpan {
                let cx=x-olderX,cy=y-olderY,chord=hypot(cx,cy)
                if chord>1e-6 {wobbleCount=min(wobbleCount+1,20);wobble+=(Self.robust(abs(cx*(priorY-olderY)-cy*(priorX-olderX))/chord,wobble)-wobble)/wobbleCount}
            }
            olderX=priorX;olderY=priorY;olderTime=priorTime;priorX=x;priorY=y;priorTime=now;moving+=1
        }
        var output:Int32=0
        let travel=floor(Self.restTravel,Self.noiseTravel,noise)
        if hypot(x-progressX,y-progressY)>=travel {
            if !active {active=true;note(.start);startRun(x:progressX,y:progressY,previous:0)}
            progressX=x;progressY=y;lastProgress=now;settled=false
        } else if let lastProgress,now-lastProgress>=Self.settleSeconds {
            // Jitter is the packet-to-packet change while not progressing: random
            // tremor has it, steady very slow motion does not, so slow deliberate
            // movement never raises the floors. Zero packets count as quiet.
            if let lastPacket,now-lastPacket<=Self.tremorSpan/2 {jitterCount=min(jitterCount+1,20);jitter+=(Self.robust(hypot(dx-lastDX,dy-lastDY)/2,jitter)-jitter)/jitterCount}
            if active {
                // Only a corner armed by a completed segment may be accepted on settling.
                if pendingSign != 0 && !pendingPartial {output+=confirm(onSettle:true,value:nil)}
                settled=true;moving=0
            }
        }
        lastDX=dx;lastDY=dy;lastPacket=now
        guard active else{return output}
        return output+advance()
    }
    /// Remember where the wand stopped. Nothing is reset until movement resumes.
    private mutating func pause() {paused=true;pauseX=x;pauseY=y}
    /// Movement after a pause: a consistent direction continues the run (slow
    /// continuous motion); a new direction is a separate gesture from the pause point.
    private mutating func resume(direction resumed:Double) {
        paused=false
        guard let current=heading,abs(Self.wrap(resumed-current))>Self.radians(Self.continueDegrees) else{return}
        startRun(x:pauseX,y:pauseY,previous:knownSize);note(.resumed)
    }
    /// The gesture size a restarted run keeps. Ethan wants the known circle to be
    /// the frame of reference that blocks noise. Slow circles pause at their slow
    /// points and wobble at a near-stop; restarting from zero (after a pause) or
    /// from a tremor-sized about-face let the size the step rules scale by shrink
    /// to hundredths of a degree, so ~0.2° of wobble stepped "previous" in the
    /// middle of slow clockwise circles (2026-10-30 slow reference). A restart now
    /// keeps the size, exactly as an ordinary step already does (half of it, via
    /// `scale`); each later step re-learns it from the new gesture.
    private var knownSize:Double {max(extent,previousExtent)}
    /// A run starts at a point with no heading yet; its first segment sets it.
    private mutating func startRun(x startX:Double,y startY:Double,previous:Double) {
        anchorX=startX;anchorY=startY;heading=nil;extremeX=startX;extremeY=startY;extremeReach=0
        turn=0;firstHeading=0;reference=0;referenceChord=0;referenceLocked=false;window=[]
        runX=startX;runY=startY;runSteps=0
        direction=0;next=0;peak=0;pendingSign=0;pendingPartial=false;stepPath=0
        previousExtent=previous;windowX=startX;windowY=startY;spread=hypot(x-startX,y-startY)
    }

    /// Keep pause wobble from redefining the circle, while allowing a genuine
    /// smaller circle to replace it. Near-full winding, radial fit and noise
    /// clearance must agree; no minimum speed or timed wait is introduced.
    /// A dramatic size reduction may use its first loop to establish the new size.
    private mutating func relearnSmallerCurve()->Bool {
        guard previousExtent>0 else{return false}
        let spacing=floor(Self.minimumSegment,Self.noiseSegment,noise)
        if let p=smallerCurve.last, hypot(x-p.x,y-p.y)<spacing {return false}
        smallerCurve.append((x,y));if smallerCurve.count>96 {smallerCurve.removeFirst()}
        guard smallerCurve.count>=8 else{return false}
        let a=smallerCurve[0],b=smallerCurve[smallerCurve.count/3],c=smallerCurve[2*smallerCurve.count/3]
        let bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y
        let determinant=2*(bx*cy-by*cx)
        guard abs(determinant)>1e-6 else{return false}
        let bb=bx*bx+by*by,cc=cx*cx+cy*cy
        let ux=(bb*cy-cc*by)/determinant,uy=(bx*cc-cx*bb)/determinant
        let radius=hypot(ux,uy)
        guard radius.isFinite,radius>=max(Self.minimumPath*2,10*noise),2*radius<previousExtent*0.8 else{return false}
        let ox=a.x+ux,oy=a.y+uy
        var turn=0.0,absolute=0.0,last:Double?
        for p in smallerCurve {
            guard abs(hypot(p.x-ox,p.y-oy)-radius)<=0.15*radius else{return false}
            let angle=atan2(p.y-oy,p.x-ox)
            if let prior=last {let d=Self.wrap(angle-prior);turn+=d;absolute+=abs(d)}
            last=angle
        }
        guard abs(turn)>=Self.radians(300),abs(turn)>=0.98*absolute else{return false}
        previousExtent=min(previousExtent,2*radius);smallerCurve.removeAll(keepingCapacity:true)
        return true
    }

    // After a large stroke, a tiny review loop cannot earn even its first
    // step. The ordinary 96-sample window can also run out before a slow
    // loop closes. Keep a distance-spaced, bounded view of just these loops.
    // This only relearns size. Direction and step decisions stay in advance.
    private mutating func relearnCompactLoop()->Bool {
        let minimum=max(Self.minimumPath*2,10*noise)
        let limit=previousExtent*Self.confirmFraction*0.5
        guard limit>2*minimum else{return false}
        let spacing=max(floor(Self.minimumSegment,Self.noiseSegment,noise),limit/30)
        if let p=smallLoop.last,hypot(x-p.x,y-p.y)<spacing {return false}
        smallLoop.append((x,y))
        if smallLoop.count>96 {smallLoop.removeFirst()}
        guard smallLoop.count>=16 else{return false}
        var lo=(x:x,y:y),hi=lo
        for p in smallLoop {
            lo.x=min(lo.x,p.x);lo.y=min(lo.y,p.y)
            hi.x=max(hi.x,p.x);hi.y=max(hi.y,p.y)
        }
        let rx=(hi.x-lo.x)/2,ry=(hi.y-lo.y)/2,r=max(rx,ry)
        guard 2*r<limit,min(rx,ry)>=max(minimum,r/2) else{return false}
        var last:Double?,turn=0.0,total=0.0
        for p in smallLoop {
            let u=(p.x-lo.x)/rx-1,v=(p.y-lo.y)/ry-1
            guard abs(hypot(u,v)-1)<=0.15 else{return false}
            let a=atan2(v,u)
            if let last {let d=Self.wrap(a-last);turn+=d;total+=abs(d)}
            last=a
        }
        guard abs(turn)>=Self.radians(338),abs(turn)>=0.98*total else{return false}
        previousExtent=2*r
        smallerCurve.removeAll(keepingCapacity:true)
        return true
    }

    // MARK: Segments and turning

    private mutating func advance()->Int32 {
        if paused {
            // Decide only once the new direction is measurable.
            let rx=x-pauseX,ry=y-pauseY
            guard hypot(rx,ry)>=max(Self.partialSegment*segmentLength,Self.noiseTravel*noise) else{return 0}
            resume(direction:atan2(ry,rx))
        }
        var length=segmentLength
        spread=max(spread,hypot(x-windowX,y-windowY))
        if relearnSmallerCurve() || relearnCompactLoop() {length=segmentLength;smallLoop.removeAll(keepingCapacity:true)}
        let ddx=x-anchorX,ddy=y-anchorY,distance=hypot(ddx,ddy),h=atan2(ddy,ddx)
        if let current=heading {
            let reach=ddx*cos(current)+ddy*sin(current)
            if reach>extremeReach {extremeReach=reach;extremeX=x;extremeY=y}
        }
        // A quick flick may be only three or four packets: half a segment can open
        // a run, and stands in for the current heading until a segment completes.
        let partial=distance>=max(Self.partialSegment*length,Self.noiseTravel*noise)
        guard let previous=heading else{
            guard partial else{return 0}
            heading=h;firstHeading=h;reference=h;referenceChord=distance;turn=0;commit(distance:distance)
            window=[(path,0)];refX=runX;refY=runY;refHeading=h
            return 0
        }
        let delta=Self.wrap(h-previous),estimate=turn+delta
        // Turning this sharply within a short, size-relative path is an about-face
        // or a turnaround hook: the stroke reversed. It is never winding; a fresh run
        // starts where the stroke turned round.
        let reach=cuspReach,junction=path
        var sharp=abs(delta)
        for entry in window where junction-entry.path<=reach {sharp=max(sharp,abs(estimate-entry.turn))}
        // A corner is a turn at one junction; a tight arc spreads its turn out.
        recentTurn=abs(delta)
        // A partial segment may reveal an about-face early, but only when it is
        // clearly longer than tremor at a momentary stop.
        if sharp>=Self.radians(Self.cuspTurnDegrees) && (distance>=length || distance>=max(Self.partialSegment*length,Self.cuspNoise*noise)) {
            if pendingSign != 0 {note(.cancelled)}
            let stroke=knownSize
            startRun(x:extremeReach>0 ? extremeX:anchorX,y:extremeReach>0 ? extremeY:anchorY,previous:stroke)
            note(.cusp)
            return advance()
        }
        guard distance>=length else{
            return partial ? count(raw:estimate,heading:h,partial:true) : 0
        }
        window.append((junction,turn))
        while window.count>1,junction-window[0].path>reach {window.removeFirst()}
        heading=h;turn=estimate;commit(distance:distance)
        // Up to two segments of the opening stroke's chord, rather than one short
        // noisy segment, are the run's reference; turning ends the opening stroke.
        // A chord shorter than a few noise widths cannot lock on a turn: under
        // tremor the reference keeps following the opening chord instead.
        if !referenceLocked {
            let chordX=x-runX,chordY=y-runY,chord=hypot(chordX,chordY),chordHeading=atan2(chordY,chordX)
            if referenceReliable && abs(Self.wrap(h-reference))>Self.radians(Self.straightDegrees) {referenceLocked=true}
            else {
                reference=firstHeading+Self.wrap(chordHeading-firstHeading);refHeading=chordHeading;referenceChord=chord
                if chord>=Self.referenceSegments*length {referenceLocked=true}
            }
        }
        return count(raw:turn,heading:h,partial:false)
    }
    private mutating func commit(distance:Double) {
        anchorX=x;anchorY=y;path+=distance;stepPath+=distance
        extremeX=x;extremeY=y;extremeReach=0;note(.segment)
    }

    // MARK: Steps

    private mutating func count(raw:Double,heading now:Double,partial:Bool)->Int32 {
        let value=effective(raw)
        let first=Self.radians(Self.firstTurnDegrees),quarter=Self.radians(Self.quarterTurnDegrees)
        if direction != 0 && (value-peak)*direction>0 {peak=value;peakX=x;peakY=y;peakHeading=now}
        if pendingSign == 0 {
            if direction == 0 {
                // A run whose opening stroke is still tremor-sized has no direction
                // to turn from yet.
                if abs(value)>=first && referenceReliable {arm(value>0 ? 1:-1,threshold:value>0 ? first:-first,x:runX,y:runY,heading:reference)}
            } else if (value-next)*direction>=0 {
                arm(direction,threshold:next,x:refX,y:refY,heading:refHeading)
            } else if (peak-value)*direction>=quarter {
                arm(-direction,threshold:peak-quarter*direction,x:peakX,y:peakY,heading:peakHeading)
            }
            guard pendingSign != 0 else{return 0}
            pendingPartial=partial
        } else if (value-pendingThreshold)*pendingSign < -Self.radians(Self.cancelBackDegrees) {
            pendingSign=0;note(.cancelled);return 0
        } else if !partial {
            pendingPartial=false
        }
        return confirm(onSettle:false,value:value)
    }
    private mutating func arm(_ sign:Double,threshold:Double,x fromX:Double,y fromY:Double,heading h:Double) {
        pendingSign=sign;pendingThreshold=threshold;pendingX=fromX;pendingY=fromY;pendingHeading=h;note(.pending)
        pendingSharp=recentTurn>=Self.radians(Self.sharpDegrees);armX=x;armY=y;armSideways=sideways
    }
    /// A step needs sideways travel into the turn, not just a turned heading.
    private mutating func confirm(onSettle:Bool,value:Double?)->Int32 {
        guard pendingSign != 0 else{return 0}
        let need=max((onSettle ? Self.settleFraction:Self.confirmFraction)*scale,floor(Self.minimumSideways,Self.noiseTravel,noise))
        // Consecutive steps need travel of at least half the gesture's size between
        // them, as every corner of a square or quarter of a loop has.
        guard sideways>=need,stepPath>=max(Self.minimumPath,Self.stepPathFraction*scale) else{return 0}
        // A sharp turn is confirmed once its outgoing stroke has left the short path
        // in which it could still become an about-face, once the wand settles, or
        // when the path had already curved well sideways before it (an arc's last
        // packet). Sideways travel gained after the turn could be a reset stroke.
        if pendingSharp && !onSettle && armSideways<Self.strongFraction*scale && hypot(x-armX,y-armY)<cuspReach {return 0}
        let sign=pendingSign,now=heading ?? 0
        direction=sign;next=pendingThreshold+Self.radians(Self.quarterTurnDegrees)*sign
        peak=value ?? effective(turn);peakX=x;peakY=y;peakHeading=now
        refX=x;refY=y;refHeading=now
        smallerCurve.removeAll(keepingCapacity:true)
        smallLoop.removeAll(keepingCapacity:true)
        runSteps+=1;stepPath=0;previousExtent=extent;windowX=x;windowY=y;spread=0
        pendingSign=0;note(onSettle ? .settled:.step)
        return Int32(sign)
    }
}

/// Ethan's review "circles" include clockwise/anticlockwise diamonds and squares.
/// Straight up/down flicks do not navigate; the optional yes/no experiment is
/// kept separately. This adapter leaves Better Git's selection lifecycle intact.
struct WandReviewNavigation {
    var useAxisGestures = false
    private var axisGesture = WandAxisReviewGesture()
    private var circle = WandReviewCircle()
    // Ethan wants a faint circular outline that shows which way his hand is
    // turning. Observe the same signed arc as the review, never another vote
    // on the direction. A level or straight stroke has no arc to draw.
    struct Turn {
        let degrees: Double
        let direction: Int
        let time: Double
    }
    var onTurn: ((Turn?) -> Void)? {
        willSet { if newValue == nil { clearTurn() } }
    }
    private var lastTurn: Turn?
    private mutating func clearTurn() {
        guard lastTurn != nil else { return }
        lastTurn = nil
        onTurn?(nil)
    }
    /// Starts a fresh gesture; the default classifier keeps its learned hand noise.
    mutating func reset() { axisGesture.reset();circle.reset();clearTurn() }
    mutating func sample(dx:Double,dy:Double,now:Double)->Int32 {
        if useAxisGestures { return axisGesture.sample(dx:dx,dy:dy,now:now) }
        let result = circle.sample(dx:dx,dy:dy,now:now)
        if onTurn != nil { follow(circle.snapshot, now:now) }
        return result
    }
    private mutating func follow(_ arc: WandReviewCircle.Snapshot, now: Double) {
        guard arc.active, !arc.paused, arc.turn.isFinite, now.isFinite else { clearTurn(); return }
        switch arc.event {
        case .gap, .invalid, .jump, .cusp, .resumed, .start, .rest: clearTurn(); return
        default: break
        }
        // Ignore small changes of heading on a straight reach. Once visible
        // it can turn straight back through zero on the very same stroke.
        let delta = arc.turn - (lastTurn?.degrees ?? 0)
        guard abs(delta) >= (lastTurn == nil ? 9 : 0.65) else { return }
        let direction = delta > 0 ? 1 : -1
        if let lastTurn, direction != lastTurn.direction && abs(delta) < 3 { return }
        let turn = Turn(degrees: arc.turn, direction: direction, time: now)
        lastTurn = turn
        onTurn?(turn)
    }
    /// The default classifier's state after the last sample.
    var snapshot: WandReviewCircle.Snapshot { circle.snapshot }
    /// Replay only: seed the default classifier's learned noise from a trace.
    mutating func restoreNoise(jitter:Double,wobble:Double) { circle.restoreNoise(jitter:jitter,wobble:wobble) }
}

/// Ethan's optional "yes/no": an up-and-down nod moves next; a side-to-side
/// shake moves previous. Off by default; replaces only the review gestures.
struct WandAxisReviewGesture {
    static let minimumTravel=0.3, reversalTravel=0.06
    private var x=0.0,y=0.0,extreme=0.0,extremeCross=0.0,strokeStart=0.0,crossStart=0.0,direction=0.0
    private var axis=0
    private var started:Double?,lastMotion:Double?
    mutating func reset(){self=Self()}
    mutating func sample(dx:Double,dy:Double,now:Double)->Int32 {
        guard dx.isFinite,dy.isFinite,now.isFinite else{reset();return 0}
        if let lastMotion,now-lastMotion>0.6 {reset()}
        guard hypot(dx,dy)>=0.003 else{return 0}
        if axis==0,let started,now-started>4 {reset()}
        if started==nil {started=now}
        lastMotion=now;x+=dx;y+=dy
        if axis==0 {
            guard max(abs(x),abs(y))>=Self.minimumTravel else{return 0}
            if abs(y)>=1.6*abs(x) {axis=1;direction=y>0 ? 1:-1}
            else if abs(x)>=1.6*abs(y) {axis=2;direction=x>0 ? 1:-1}
            else{return 0}
            extreme=axis==1 ? y:x;extremeCross=axis==1 ? x:y
        }
        let primary=axis==1 ? y:x,cross=axis==1 ? x:y
        if (primary-extreme)*direction>0 {extreme=primary;extremeCross=cross}
        let travel=abs(extreme-strokeStart)
        // Reject a broad bend rather than mistaking a circle for a yes/no motion.
        if abs(cross-crossStart)>max(0.18,travel*0.65) {reset();return 0}
        // Ethan's "every switching direction" / "corner": use a small confirmed
        // reversal, then track the opposite stroke immediately, without a neutral
        // reset. The travel requirement prevents tremor from adding more ratchets.
        guard travel>=Self.minimumTravel,(extreme-primary)*direction>=Self.reversalTravel else{return 0}
        // A rounded turn keeps travelling sideways; a nod reverses on its axis.
        guard abs(cross-extremeCross)<=0.03+abs(extreme-primary)*0.75 else{reset();return 0}
        let step:Int32=axis==1 ? 1:-1
        strokeStart=extreme;crossStart=cross;direction = -direction;extreme=primary;extremeCross=cross
        return step
    }
}


/// Ethan circles an area with the top-left key. The path is transient. Its
/// bounding rectangle stays exact even when a very long path is simplified.
final class WandCircleTrace {
    private let displays:[CGRect]
    private(set) var points:[CGPoint]
    private(set) var cursor:CGPoint
    private var minimum:CGPoint,maximum:CGPoint
    private var lastPaint = -Double.infinity
    private var completion:((CGRect?,[CGPoint])->Void)?
    // Only the unpainted tail stays on the input lane. A busy UI can
    // skip a paint, never an earlier curve. The extrema stay independent.
    var paint:(([CGPoint],Double,Double)->Bool)?
    var progress:((Double,Double)->Void)?
    private var length=0.0,painted=0.0
    init(origin:CGPoint,displays:[CGRect],finish:@escaping (CGRect?,[CGPoint])->Void) {
        self.displays=displays
        cursor=WandPointerBounds.clamp(origin,to:displays)
        minimum=cursor;maximum=cursor;points=[cursor];completion=finish
    }
    func move(x:Int,y:Int,now:Double) {
        guard completion != nil else{return}
        cursor=WandPointerBounds.clamp(CGPoint(x:cursor.x+CGFloat(x),y:cursor.y+CGFloat(y)),to:displays)
        minimum.x=min(minimum.x,cursor.x);minimum.y=min(minimum.y,cursor.y)
        maximum.x=max(maximum.x,cursor.x);maximum.y=max(maximum.y,cursor.y)
        let last=points.last!
        let distance=hypot(cursor.x-last.x,cursor.y-last.y)
        guard distance>=1.5 else{return}
        length+=distance
        progress?(length,now)
        points.append(cursor)
        if now-lastPaint>=1.0/60 {
            lastPaint=now
            if paint?(points,painted,length)==true {painted=length;points=[cursor]}
        }
    }
    var bounds:CGRect? {
        let w=maximum.x-minimum.x,h=maximum.y-minimum.y
        // Ethan's top-left selection uses the whole stroke, including open
        // squiggles. Only reject a tap or a box too narrow to be deliberate.
        guard w>=18,h>=18 else{return nil}
        return CGRect(origin:minimum,size:CGSize(width:w,height:h)).integral
    }
    func finish(capture:Bool) {
        guard let complete=completion else{return}
        completion=nil;paint=nil;progress=nil
        complete(capture ? bounds:nil,points.last==cursor ? points:points+[cursor])
    }
}


/// Single writer on the receiver input lane. Only counts and elapsed times,
/// without samples, coordinates, application names or a queue of old motions.
final class WandInputTiming {
    static let shared=WandInputTiming()
    struct Window:Codable {
        var second=0,callbacks=0,frames=0,readings=0,raw=0,posts=0
        var gapMS=0.0,queueMS=0.0,batchMS=0.0,relativeAgeMS=0.0,frameMS=0.0,postMS=0.0,scanMS=0.0
        var deviceSpanMS=0.0,sequenceGaps=0,sequencesMissing=0
        var totalPostMS=0.0,postsOver8MS=0,postsOver16MS=0,postsOver50MS=0
        var longestPostGapMS=0.0,touchFrames=0,buttonFrames=0
        var stillnessHeld=0,belowPixel=0,tapHeld=0,otherZero=0,joltDrops=0
        var immediate=0, waitSum=0.0, workSum=0.0, sendSum=0.0, slowestMS=0.0
        var taps=0, pressSum=0.0, recogniseSum=0.0, dispatchSum=0.0
    }
    // Ethan's total is for ONE path, from the Mac callback through the
    // return from CGEvent.post. Never add unrelated worst cases. A timer
    // tick, an old buffered step and a new report are not interchangeable.
    private var delivery:(arrival:Double,started:Double)?
    private var recognised:(held:Double,at:Double)?
    private var bucket=Window(),lastCallback:Double?,lastPost:Double?
    private var lastFrame:(sequence:UInt32,micros:UInt32)?
    private(set) var history=[Window]()
    var publish:(([Window])->Void)?
    func reset() {bucket=Window();lastCallback=nil;lastPost=nil;lastFrame=nil;delivery=nil;recognised=nil;history=[]}
    func received(at arrival:Double,started:Double) {
        let second=Int(started)
        if bucket.callbacks>0 && second != bucket.second {
            history.append(bucket)
            history.removeAll{$0.second<=second-61 || $0.second>=second}
            if second%5==0 || history.count==1 {publish?(history)}
            bucket=Window()
        }
        bucket.second=second;bucket.callbacks+=1
        if let lastCallback {bucket.gapMS=max(bucket.gapMS,1000*(arrival-lastCallback))}
        lastCallback=arrival
        delivery=(arrival,started);recognised=nil
        bucket.queueMS=max(bucket.queueMS,1000*(started-arrival))
    }
    func delivered(seconds:Double) {
        delivery=nil;recognised=nil
        bucket.batchMS=max(bucket.batchMS,1000*seconds)
    }
    func interruptFrameTiming() {lastFrame=nil}
    func frame(sequence:UInt32,micros:UInt32,readings:Int,age:Double,elapsed:Double,touch:Bool,button:Bool) {
        // Count each gap once in the Mac second of its later accepted frame.
        // A sequence gap means unobserved reports, not a count of gyro
        // readings lost. One report can already contain several readings.
        var latest=micros
        if let lastFrame {
            let advance=sequence &- lastFrame.sequence
            if advance>1 && advance<0x8000_0000 {
                bucket.sequenceGaps+=1
                bucket.sequencesMissing+=Int(advance-1)
            }
            // A device tick can wrap, or a sample can slightly predate the
            // last button-only packet. Never double count that overlap.
            let span=micros &- lastFrame.micros
            if span<0x8000_0000 {bucket.deviceSpanMS+=Double(span)/1000}
            else {latest=lastFrame.micros}
        }
        lastFrame=(sequence,latest)
        bucket.frames+=1;bucket.readings+=readings
        bucket.relativeAgeMS=max(bucket.relativeAgeMS,age*1000)
        bucket.frameMS=max(bucket.frameMS,elapsed*1000)
        if touch {bucket.touchFrames+=1}
        if button {bucket.buttonFrames+=1}
    }
    func raw() {bucket.raw+=1}
    // Same one-second buckets as frame delivery. Count a zero at the
    // filter, separate from a later decision not to post it. No positions,
    // raw vectors or dictated words are needed to match timing to speech.
    func aim(still:Bool,tap:Bool,subpixel:Bool) {
        if tap {bucket.tapHeld+=1}
        else if still {bucket.stillnessHeld+=1}
        else if subpixel {bucket.belowPixel+=1}
        else {bucket.otherZero+=1}
    }
    func scan(seconds:Double){bucket.scanMS=max(bucket.scanMS,seconds*1000)}
    // A screen jolt is dropped after the aim filter produced a real step.
    func droppedJolt(){bucket.joltDrops+=1}
    // A physical tap clicks on release. The hand's press duration and
    // the Mac's work on that release are different clocks. Never add an
    // assumed transport time or the hold threshold to either measurement.
    func recognisedTap(duration:Double?,at time:Double) {
        recognised=nil
        // A press recovered from the board counter has duration zero.
        guard let duration,duration.isFinite,duration>0,let d=delivery,
              d.arrival.isFinite,d.arrival<=d.started,d.started<=time else{return}
        recognised=(duration,time)
    }
    func postedTap(at end:Double) {
        defer {recognised=nil}
        guard let tap=recognised,let d=delivery,tap.at<=end,end.isFinite else{return}
        bucket.taps+=1
        bucket.pressSum+=1000*tap.held
        bucket.recogniseSum+=1000*(tap.at-d.arrival)
        bucket.dispatchSum+=1000*(end-tap.at)
    }
    func posted(start:Double,end:Double,immediate:Bool=false) {
        // All pointer posts, including drags. Cumulative thresholds show
        // sustained blocking separately from a single long event. Keep
        // the ordinary pointer's displayed latency on its own path below.
        let ms=(end-start)*1000
        bucket.posts+=1;bucket.postMS=max(bucket.postMS,ms)
        bucket.totalPostMS+=ms
        if ms>8 {
            bucket.postsOver8MS+=1
            if ms>16 {bucket.postsOver16MS+=1}
            if ms>50 {bucket.postsOver50MS+=1}
        }
        if let lastPost {bucket.longestPostGapMS=max(bucket.longestPostGapMS,(end-lastPost)*1000)}
        lastPost=end
        guard immediate,let d=delivery,d.arrival<=d.started,d.started<=start,start<=end,end.isFinite else{return}
        bucket.immediate+=1
        bucket.waitSum+=1000*(d.started-d.arrival)
        bucket.workSum+=1000*(start-d.started)
        bucket.sendSum+=ms
        bucket.slowestMS=max(bucket.slowestMS,1000*(end-d.arrival))
    }
    /// Ten one-second buckets, only when status already needs publishing.
    /// An idle or disconnected Wand has no measurement, not zero latency.
    func delay(at now:Double)->[String:Double]? {
        let second=Int(now)
        var n=0.0,wait=0.0,work=0.0,send=0.0,peak=0.0
        var still=0,tap=0,pixel=0,other=0,jolts=0
        var clicks=0.0,press=0.0,recognise=0.0,dispatch=0.0
        func add(_ b:Window) {
            guard b.second<=second,b.second>second-10 else{return}
            still+=b.stillnessHeld;tap+=b.tapHeld;pixel+=b.belowPixel;other+=b.otherZero
            jolts+=b.joltDrops
            clicks+=Double(b.taps);press+=b.pressSum;recognise+=b.recogniseSum;dispatch+=b.dispatchSum
            n+=Double(b.immediate);wait+=b.waitSum;work+=b.workSum;send+=b.sendSum
            peak=max(peak,b.slowestMS)
        }
        add(bucket)
        for b in history.suffix(9) {add(b)}
        guard n>0 || clicks>0 || still+tap+pixel+other+jolts>0 else{return nil}
        // A reading that produced no pointer event is a count, not a
        // duration. Do not report a made-up zero millisecond latency.
        var result=["events":n,"stillnessHeld":Double(still),"tapHeld":Double(tap),
                    "belowPixel":Double(pixel),"otherZero":Double(other),"joltDrops":Double(jolts)]
        if n>0 {
            result["queue"]=wait/n;result["process"]=work/n
            result["post"]=send/n;result["max"]=peak
        }
        if clicks>0 {
            result["clicks"]=clicks;result["press"]=press/clicks
            result["recognise"]=recognise/clicks;result["dispatch"]=dispatch/clicks
        }
        return result
    }
}

/// One observation of the wheel events that actually went to macOS. No
/// velocity, requested axes or predicted phase comes from the recogniser.
/// Ethan wants the trail to track the final output, including future changes.
struct WandScrollOutput {
    enum Unit { case lines, pixels }
    enum Target { case system, chromium(pointsPerLine: Double) }
    let point: CGPoint
    let postedAt: TimeInterval
    let unit: Unit
    let delta: CGVector
    let travel: CGVector

    init?(_ events: [CoreGraphics.CGEvent], postedAt: TimeInterval, target: Target = .system) {
        guard let first = events.first, postedAt.isFinite else { return nil }
        let precise = first.getIntegerValueField(.scrollWheelEventIsContinuous) != 0
        var raw = CGVector.zero, points = CGVector.zero
        // A diagonal line tick is two posted events. A precise tick is one.
        for event in events {
            guard (event.getIntegerValueField(.scrollWheelEventIsContinuous) != 0) == precise else { return nil }
            let dx = event.getDoubleValueField(.scrollWheelEventPointDeltaAxis2)
            let dy = event.getDoubleValueField(.scrollWheelEventPointDeltaAxis1)
            raw.dx += precise ? dx : event.getDoubleValueField(.scrollWheelEventDeltaAxis2)
            raw.dy += precise ? dy : event.getDoubleValueField(.scrollWheelEventDeltaAxis1)
            points.dx += dx
            points.dy += dy
        }
        // Core Graphics already supplies the point distance, including
        // the actual scale used for a swipe. Only a known Chromium page
        // interprets a line differently. Use the dispatcher's own value.
        if !precise, case let .chromium(scale) = target {
            points = CGVector(dx:raw.dx*scale,dy:raw.dy*scale)
        }
        guard points.dx.isFinite, points.dy.isFinite, points != .zero else { return nil }
        self.point = first.location
        self.postedAt = postedAt
        unit = precise ? .pixels : .lines
        delta = raw
        travel = points
    }
}


// Visuals listen to posted input. A renderer must never decide, delay,
// redirect or synthesize movement. A nil sink costs no timer or work.
protocol WandPointerFeedback: AnyObject {
    func move(to point:CGPoint,dragging:Bool,selectionOrigin:CGPoint?)
    func endSelection()
    func click(at point:CGPoint,count:Int64,tap:Bool)
    func scroll(_ output: WandScrollOutput)
    func endScrollFeedback()
    func mousePressed()
    func reset()
}
/// Time the CPU cost of submitting held-scroll events, separately from the
/// animated feedback. This ends when post returns. It cannot measure when
/// another app handled input or the display refreshed. No coordinates or
/// app names, no blocking a real event to update a statistic. — GPT-6.3 Astra
final class WandScrollTiming {
    static let shared = WandScrollTiming()
    struct Sample: Encodable {
        var second = 0, posts = 0
        var totalPostMs = 0.0, maxPostMs = 0.0
    }
    private let lock = NSLock()
    private var ring = [Sample](repeating:Sample(),count:60)
    func posted(since start: Double) {
        let end = ProcessInfo.processInfo.systemUptime
        guard lock.try() else { return }
        defer { lock.unlock() }
        let second = Int(end), i = second % ring.count
        if ring[i].second != second { ring[i] = Sample(second: second) }
        let cost = (end - start) * 1000
        ring[i].posts += 1
        ring[i].totalPostMs += cost
        ring[i].maxPostMs = max(ring[i].maxPostMs, cost)
    }
    func recent(at now: Double) -> [Sample] {
        lock.lock()
        let values = ring.filter { $0.posts > 0 && Int(now) - $0.second < 60 }
        lock.unlock()
        return values.sorted { $0.second < $1.second }
    }
}
enum WandPointerEffects {
    // Input-lane copy supplied only while the native trail tester has focus.
    static var sampleBounds = CGRect.null
    static func inPreview(_ point: CGPoint) -> Bool { sampleBounds.contains(point) }
    static weak var sink:WandPointerFeedback?
    static func postedScroll(_ events:[CoreGraphics.CGEvent], chromium:Bool = false) {
        guard let sink, let tick = WandScrollOutput(events,postedAt:ProcessInfo.processInfo.systemUptime,
            target:chromium ? .chromium(pointsPerLine:WandSustainedScroll.chromiumPixelsPerLine) : .system) else { return }
        sink.scroll(tick)
    }
}
