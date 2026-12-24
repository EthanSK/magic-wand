import Foundation
setbuf(stdout, nil)
// Direct Sense pointer baseline versus the unchanged tuned filter. Pure maths:
// no native input, transport or hardware.
let counts = 1 / 0.00875                       // Puck counts per deg/s (Sense units)
let bias = [289.3, -47.9]                      // pointer-horizontal (Puck z) and vertical (Puck x) zero
let config = [bias[0], bias[1], 86.4 * 1.1725, 1.4, 0.35, 2, 18, 1.0 / 3, 0.2, 0.35, 1, -1, 1]
func filter(_ path: WandPointerPath) -> WandMotionFilter {
    let f = WandMotionFilter(); precondition(f.configure(config)); f.path = path; return f
}
// Direct sample spacing, independent of wall-clock delivery and click resets.
do {
    let f=filter(.direct)
    func step(_ us:Int,_ ordinary:Bool=true) {
        _=f.sample(rawX:500,rawY:100,microseconds:us,held:false,resetState:true,applyStillness:ordinary)
    }
    step(25000);step(25001);step(50000);step(50001);step(41000,false);step(3000)
    precondition(f.gapCounts == ["total":4,"over":2,"limited":2,"lastUs":3000,"longestUs":50000,"lastOverUs":50000,"limitUs":25000])
    f.hasLongGapProtection=false;step(40000);f.hasLongGapProtection=false
    precondition(f.gapCounts["total"]==1 && f.gapCounts["over"]==1 && f.gapCounts["limited"]==0)
    f.maximumPointerStep=0.040;step(40000)
    precondition(f.gapCounts["over"]==0 && f.gapCounts["total"]==1)
    f.path = .tuned;step(50000);precondition(f.gapCounts["total"]==0)
}
/// Constant rates (deg/s) on the two pointer axes for `seconds` at 104 Hz.
func run(_ f: WandMotionFilter, x: Double = 0, y: Double = 0, seconds: Double, held: Bool = false) -> (x: Int, y: Int) {
    var total = (x: 0, y: 0)
    for _ in 0..<Int((seconds * 104).rounded()) {
        let s = f.sample(rawX: Int((bias[0] + x * counts).rounded()), rawY: Int((bias[1] + y * counts).rounded()),
                         microseconds: 9615, held: held, resetState: false)!
        total.x += s.x; total.y += s.y
    }
    return total
}
let perDegree = 86.4 * 1.1725 / 134 * counts   // counts per true degree at full speed = 86.4

// 1. Ethan removed Sense drift rejection: low-speed input reaches movement.
let slowDirect = run(filter(.direct), x: 0.5, seconds: 1), slowTuned = run(filter(.tuned), x: 0.5, seconds: 1)
precondition(slowDirect.x < -10 && slowDirect.y == 0, "slow deliberate movement is no longer discarded: \(slowDirect)")
precondition(slowTuned.x == 0, "the tuned filter swallows the same motion: \(slowTuned)")
print("PASS: slow Sense movement is retained and Puck filtering is unchanged")
let immediate=filter(.direct).sample(rawX:Int(bias[0]+30*counts),rawY:Int(bias[1]),microseconds:9615,held:false,resetState:false)!
precondition(immediate.x != 0,"normal direct movement starts on its first sample")

// 2. Axes and signs match the tuned path; no cross-talk.
for path in [WandPointerPath.tuned, .direct] {
    let h = run(filter(path), x: 50, seconds: 0.3), v = run(filter(path), y: 50, seconds: 0.3)
    precondition(h.x < 0 && h.y == 0 && v.y > 0 && v.x == 0, "\(path): horizontal \(h), vertical \(v)")
}
// 3. Same units and gain where the tuned curve is at full scale. The ~8 ms
// smoothing delays travel but never loses it: include the brief settle.
func settled(_ f: WandMotionFilter, x: Double = 0, y: Double = 0, seconds: Double) -> (x: Int, y: Int) {
    let a = run(f, x: x, y: y, seconds: seconds), b = run(f, seconds: 0.1); return (a.x + b.x, a.y + b.y)
}
let fastDirect = settled(filter(.direct), x: 100, y: 100, seconds: 0.5), fastTuned = settled(filter(.tuned), x: 100, y: 100, seconds: 0.5)
precondition(abs(Double(fastDirect.x) / Double(fastTuned.x) - 1) < 0.03 && abs(Double(fastDirect.y) / Double(fastTuned.y) - 1) < 0.03,
             "shared gain at speed: \(fastDirect) vs \(fastTuned)")
// The existing causal smoothing has a short decaying tail; no future samples.
precondition(abs(Double(fastDirect.x) + 50 * perDegree) < 100 * 0.008 * perDegree && abs(Double(fastDirect.y) - 1.4 * 50 * perDegree) < 1.4 * 100 * 0.008 * perDegree, "86.4 counts/° with the 1.4 vertical gain: \(fastDirect)")
// 4. Held LOW precision keeps its one-third gain.
let heldDirect = run(filter(.direct), x: 20, seconds: 0.5, held: true), freeDirect = run(filter(.direct), x: 20, seconds: 0.5)
precondition(abs(Double(heldDirect.x) * 3 - Double(freeDirect.x)) <= 3, "held \(heldDirect.x) is a third of \(freeDirect.x)")
print("PASS: signs, axes, shared gain, vertical gain and held LOW")

// 5. Rotation-independent controls project both paths identically.
for path in [WandPointerPath.tuned, .direct] {
    let f = filter(path); f.orientationCompensation = true; f.observeGravity(x: 1, y: 0, z: 0) // rolled 90°
    let rolled = run(f, x: 50, seconds: 0.3)
    precondition(rolled.x == 0 && rolled.y != 0, "\(path) rolled 90°: \(rolled)")
}
print("PASS: gravity projection shared")
// 5b. Sense strict gravity: a sample taken mid-jerk, mid-twist or near vertical
// never sets the roll; a clean near-1 g sample still does, at once. The Puck
// (strictGravity off) keeps its original bounds.
func upright(_ f: WandMotionFilter) -> Bool { let m = run(f, x: 50, seconds: 0.2); return m.x != 0 && m.y == 0 }
for strict in [false, true] {
    func make() -> WandMotionFilter { let f = filter(.direct); f.orientationCompensation = true; f.orientation.strictGravity = strict; f.observeGravity(x: 0, y: 0, z: 1); return f }
    let jerk = make(); jerk.observeGravity(x: 1.2, y: 0, z: 0, rotation: 5)
    let twist = make(); twist.observeGravity(x: 1, y: 0, z: 0, rotation: 120)
    let vertical = make(); vertical.observeGravity(x: 0.3, y: 0.954, z: 0, rotation: 5)
    let clean = make(); clean.observeGravity(x: 1, y: 0, z: 0, rotation: 10)
    precondition(upright(jerk) == strict && upright(vertical) == strict, "strict \(strict): 1.2 g and near-vertical samples")
    precondition(upright(twist) == strict, "strict \(strict): a fast-rotation sample")
    precondition(!upright(clean), "strict \(strict): a clean rolled sample is used immediately")
}
print("PASS: Sense gravity ignores jerks, twists and near-vertical samples")

// 6. Nothing is replayed: only the ~8 ms smoothing's own tail after motion
// stops, then nothing; a reset drops the remainder.
let tail = filter(.direct); _ = run(tail, x: 30, seconds: 0.2)
let afterStop = (0..<3).map { _ in tail.sample(rawX: Int(bias[0]), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: false)!.x }
precondition(abs(afterStop.reduce(0, +)) <= Int(30 * 0.008 * perDegree) + 2, "the stop tail is the smoothing delay only: \(afterStop)")
precondition(run(tail, seconds: 0.5) == (0, 0), "after the smoothing settles the direct pointer is still")
let carry = filter(.direct); _ = run(carry, x: 0.08, seconds: 0.1)   // under one count accumulated
let afterGap = carry.sample(rawX: Int(bias[0]), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: true)!
precondition(afterGap.x == 0 && afterGap.y == 0 && run(carry, x: 0.08, seconds: 0.1) == (0, 0), "a reset after a pause or gap carries nothing over")
print("PASS: no tail or replay")

// 6b. Ethan's approved ~8 ms causal smoothing: a 20 deg/s step reaches about
// 70% on its first reading and over 95% within three, with no overshoot.
let stepFilter = filter(.direct)
let response = (0..<6).map { _ in Double(-stepFilter.sample(rawX: Int(bias[0] + 20 * counts), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: false)!.x) }
let full = 20 * 0.009615 * perDegree
precondition(response[0] > 0.55 * full && response[0] < 0.8 * full, "first reading responds at once: \(response[0]) of \(full)")
precondition(response[2] > 0.93 * full && response.allSatisfy { $0 <= full + 1 }, "settles within three readings, no overshoot: \(response)")
// 6c. Low-speed and gentle-curve input is retained, with only the existing
// gain curve, smoothing and pixel rounding. Quiet evidence is click-only.
func steady(_ rate: Double) -> Double { Double(-run(filter(.direct), x: rate, seconds: 1).x) / (rate * perDegree) }
precondition(steady(0.1)>0 && steady(1.5)>0, "no hard low-speed cutoff")
precondition(steady(1.5)<steady(5.5) && steady(5.5)<steady(10) && steady(10)<steady(25), "fine, medium and broad sensitivity curve stays in place")
for rate in [0.1,0.5,1.0,1.5] {
 let f=filter(.direct);var mx=0,my=0
 // Receiver191: invisible coherent readings count as quiet for the brisk-stop
 // click; the dwell's bounded fine continuation prevents a premature click.
 let curveDwell=WandDwellClick(fastStops:true);curveDwell.follow(true)
 for i in 0..<416 {
  let angle=Double(i)/416 * Double.pi/3
  let o=f.sample(rawX:Int((bias[0]+rate*counts*cos(angle)).rounded()),rawY:Int((bias[1]+rate*counts*sin(angle)).rounded()),microseconds:9615,held:false,resetState:false)!
  mx+=o.x;my+=o.y
  let at=10+Double(i)*0.009615
  curveDwell.intent(o.intent,now:at)
  curveDwell.move(dx:o.stopX,dy:o.stopY,now:at,eligible:true,pointerX:o.x,pointerY:o.y,sampleSeconds:0.009615,pointerQuiet:o.quietForClick,fineMove:o.fineMoving)
  precondition(!curveDwell.tick(now:at),"coherent fine motion prevents a premature click: \(rate)")
 }
 precondition(mx<0 && my>0,"gentle low-speed curves reach both axes: \(rate), \(mx), \(my)")
}
// Near-threshold oscillation is not a stationary-hand recording. It must not
// turn its alternating motion into sustained one-way creep.
let oscillation=filter(.direct)
var oscillationNet=0,oscillationTravel=0
for i in 0..<624 {
    let rate=5.0*sin(2*Double.pi*10*Double(i)/104)
    let sample=oscillation.sample(rawX:Int((bias[0]+rate*counts).rounded()),rawY:Int(bias[1]),microseconds:9615,held:false,resetState:false)!
    if i>=104 {oscillationNet+=sample.x;oscillationTravel+=abs(sample.x)}
}
precondition(oscillationTravel>0,"near-threshold oscillation exercises the partial-gain band")
precondition(abs(oscillationNet)<=3,"alternating motion must not accumulate one-way creep: \(oscillationNet)")

// 6d. A long gap is skipped, never caught up: one late reading moves at most 25 ms.
let gapFilter = filter(.direct); _ = run(gapFilter, x: 40, seconds: 0.2)
let late = gapFilter.sample(rawX: Int(bias[0] + 40 * counts), rawY: Int(bias[1]), microseconds: 50000, held: false, resetState: false)!
precondition(Double(abs(late.x)) <= 40 * 0.025 * perDegree + 1, "a 50 ms gap is not replayed: \(late.x)")
precondition(abs(WandMotionFilter.directSmoothing - 0.008) < 1e-9, "the approved smoothing stays about 8 ms")
print("PASS: approved 8 ms smoothing and bounded late step")

// 7. Stop-to-click keeps the tuned stop counts: one click after real travel,
// none from tremor alone and no flood while still.
func dwellClicks(useStopCounts: Bool) -> (clicks: Int, stillCounts: Int, settledCounts:Int) {
    let f = filter(.direct), dwell = WandDwellClick(); dwell.follow(true)
    var now = 100.0, clicks = 0, stillCounts = 0, settledCounts=0
    for i in 0..<(Int(4 * 104)) {
        let moving = i < 31                                  // 0.3 s of a 40°/s sweep
        let tremor = moving ? 40 : 0.2 + 0.7 * sin(Double(i) * 0.9) // still: tremor plus 0.2°/s zero error
        let s = f.sample(rawX: Int((bias[0] + tremor * counts).rounded()), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: false)!
        if !moving { stillCounts += abs(s.x) };if i>52 {settledCounts+=abs(s.x)+abs(s.y)}
        dwell.intent(s.intent, now: now)
        dwell.move(dx: useStopCounts ? s.stopX : s.x, dy: useStopCounts ? s.stopY : s.y, now: now, eligible: true)
        if dwell.tick(now: now) { clicks += 1 }
        now += 0.009615
    }
    return (clicks, stillCounts,settledCounts)
}
let stop = dwellClicks(useStopCounts: true), raw = dwellClicks(useStopCounts: false)
precondition(stop.clicks == 1, "exactly one stop-to-click after the sweep: \(stop.clicks)")
precondition(stop.settledCounts == 0,"balanced rest no longer wobbles the visible pointer")
precondition(raw.clicks == 1,"the visually quiet output agrees with a stop while click evidence remains separate")
print("PASS: stop-to-click fires once independently of small pointer motion")

// 7b. Ethan: "another tab will slide in and my mouse will still be over the
// close button but it won't send a click again ... 300 milliseconds". The
// first stop-to-click is the unchanged 111 signal; while the pointer stays
// settled and samples stay fresh it repeats every 300 ms, timed from each
// click, with no catch-up burst. Pure state only: nothing is clicked here.
do {
    func settled(_ d: WandDwellClick, from start: Double) -> Double {
        d.follow(true); var t = start
        for _ in 0..<5 { d.move(dx: 4, dy: 0, now: t, eligible: true); t += 0.01 } // 20 counts of travel
        return t
    }
    func run(_ d: WandDwellClick, until end: Double, from t0: Double, sample: (Double) -> (dx: Int, eligible: Bool)? = { _ in (0, true) }) -> [Double] {
        var t = t0, clicks: [Double] = []
        while t < end {
            if let due = d.nextDue, due <= t, d.tick(now: due) { clicks.append(due) }
            if let s = sample(t) { d.move(dx: s.dx, dy: 0, now: t, eligible: s.eligible) }
            t += 0.0096
        }
        return clicks
    }
    let d = WandDwellClick(repeatInterval: 0.3)
    let start = settled(d, from: 10)
    let clicks = run(d, until: start + 1.2, from: start)
    precondition(clicks.count == 4, "first click then repeats while settled: \(clicks.map { $0 - start })")
    precondition(abs(clicks[0] - (start - 0.01 + 0.2)) < 0.02, "the first click keeps the 111 timing")
    for i in 1..<clicks.count { precondition(abs(clicks[i] - clicks[i - 1] - 0.3) < 0.011, "repeats every 300 ms from the actual click") }

    let moved = WandDwellClick(repeatInterval: 0.3)
    let s2 = settled(moved, from: 20)
    let afterMove = run(moved, until: s2 + 1.2, from: s2) { t in (t > s2 + 0.3 && t < s2 + 0.32) ? (1, true) : (0, true) }
    precondition(afterMove.count == 1, "movement ends the repeats: \(afterMove.count)")

    let hud = WandDwellClick(repeatInterval: 0.3)
    let s3 = settled(hud, from: 30)
    let hidden = run(hud, until: s3 + 1.2, from: s3) { t in (0, t < s3 + 0.3) }
    precondition(hidden.count == 1, "an ineligible sample (HUD, button, scroll) ends the repeats")

    let stale = WandDwellClick(repeatInterval: 0.3)
    let s4 = settled(stale, from: 40)
    let lost = run(stale, until: s4 + 1.2, from: s4) { t in t < s4 + 0.25 ? (0, true) : nil }
    precondition(lost.count == 1 && !stale.repeating, "stale telemetry stops the repeats: \(lost.count)")

    let late = WandDwellClick(repeatInterval: 0.3)
    let s5 = settled(late, from: 50)
    _ = run(late, until: s5 + 0.25, from: s5)
    for t in stride(from: s5 + 0.25, to: s5 + 1.5, by: 0.01) { late.move(dx: 0, dy: 0, now: t, eligible: true) } // timer starved
    precondition(late.tick(now: s5 + 1.5) && !late.tick(now: s5 + 1.5), "a late timer clicks once, never a burst")
    precondition(abs((late.nextDue ?? 0) - (s5 + 1.8)) < 1e-9, "the next repeat is timed from the actual click")

    let intent = WandDwellClick(repeatInterval: 0.3)
    let s6 = settled(intent, from: 60)
    _ = run(intent, until: s6 + 0.25, from: s6)
    intent.intent(true, now: s6 + 0.26)
    precondition(!intent.repeating, "deliberate motion intent ends the repeats")

    let shot = WandDwellClick()
    let s7 = settled(shot, from: 70)
    precondition(run(shot, until: s7 + 1.2, from: s7).count == 1, "screenshot settling never repeats")
    print("PASS: settled stop-to-click repeats every 300 ms and stops on movement, HUD, stale input and intent")
}

// 7a. Aiming above the quiet threshold, then settling: the pointer visibly
// approaches the target, and the old (111) tuned stop signal still clicks once
// after the hand settles, never during the deliberate approach.
do {
    let f = filter(.direct), dwell = WandDwellClick(); dwell.follow(true)
    var now = 100.0, clickTimes: [Double] = [], aimCounts = 0, settledCounts = 0, lastAim = 0.0
    for i in 0..<Int(4 * 104) {
        let phase = i < 31 ? 40.0 : (i < 31 + 156 ? 3.0 : 0.2 + 0.7 * sin(Double(i) * 0.9))
        let s = f.sample(rawX: Int((bias[0] + phase * counts).rounded()), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: false)!
        if i >= 31 && i < 31 + 156 {
            if i >= 31 + 20 { aimCounts += abs(s.x) } // exclude the previous fast stroke's settling tail
            if s.x != 0 { lastAim = now }
        }
        if i > 31 + 156 + 20 { settledCounts += abs(s.x) + abs(s.y) }
        if let due = dwell.nextDue, due <= now, dwell.tick(now: due) { clickTimes.append(due) }
        dwell.intent(s.intent, now: now)
        dwell.move(dx: s.stopX, dy: s.stopY, now: now, eligible: true)
        now += 0.009615
    }
    precondition(aimCounts >= 3, "3-unit aiming above the quiet threshold visibly moves the pointer: \(aimCounts)")
    precondition(settledCounts == 0, "rest after the deliberate approach is visibly still")
    precondition(clickTimes.count == 1, "one stop-to-click for the whole approach: \(clickTimes)")
    precondition(clickTimes[0] > lastAim + 0.15, "the click follows the settle, never the slow approach")
    print("PASS: above-threshold aiming then settling clicks once with the 111 stop signal (last aim \(lastAim - 100), click \(clickTimes[0] - 100))")
}

// 8. The tuned path is unchanged and reports its own counts as stop counts.
let tuned = filter(.tuned)
for _ in 0..<52 {
    let s = tuned.sample(rawX: Int(bias[0] + 10 * counts), rawY: Int(bias[1]), microseconds: 9615, held: false, resetState: false)!
    precondition(s.stopX == s.x && s.stopY == s.y)
}
precondition(WandPointerPath.read(nil, default: .direct) == .direct && WandPointerPath.read("tuned", default: .direct) == .tuned &&
             WandPointerPath.read("smoothed", default: .tuned) == .tuned)
print("PASS: tuned path unchanged; option values parse strictly")

// A click may park the pointer, but cannot put the old speed cutoff back into
// ordinary movement. Exercise the gesture's output, not native mouse events.
let parked=filter(.direct)
parked.holdAfterAutomaticClick()
for i in 0..<208 {
    let noise=[(0.12,0.0),(0.0,-0.12),(-0.12,0.0),(0.0,0.12)][i%4]
    let s=parked.sample(rawX:Int((bias[0]+noise.0*counts).rounded()),rawY:Int((bias[1]+noise.1*counts).rounded()),microseconds:9615,held:false,resetState:false)!
    precondition(s.x==0 && s.y==0 && parked.restingAfterClick,"random directions stay visually still after the click")
}
let firstFast=parked.sample(rawX:Int((bias[0]+20*counts).rounded()),rawY:Int(bias[1].rounded()),microseconds:9615,held:false,resetState:false)!
precondition(!parked.restingAfterClick && firstFast.x != 0,"large movement releases the hold on its first reading")
precondition(abs(firstFast.x)<40,"discarded tremor cannot be replayed into the first move")

for curved in [false,true] {
    let precise=filter(.direct);precise.holdAfterAutomaticClick()
    var releasedAt=0,total=0
    for i in 0..<104 {
        let angle=curved ? Double(i)*0.015:0
        let s=precise.sample(rawX:Int((bias[0]+0.1*cos(angle)*counts).rounded()),rawY:Int((bias[1]+0.1*sin(angle)*counts).rounded()),microseconds:9615,held:false,resetState:false)!
        if !precise.restingAfterClick && releasedAt==0 {releasedAt=i+1}
        total+=abs(s.x)+abs(s.y)
    }
    precondition(releasedAt>0 && Double(releasedAt)*0.009615<=0.060,"tiny straight/curved motion releases within the approved window: \(releasedAt)")
    precondition(total>0,"deliberate fine motion still moves after the post-click hold")
}
let quiet=filter(.direct);quiet.holdAfterAutomaticClick()
precondition(run(quiet,seconds:2)==(0,0) && quiet.restingAfterClick,"saved-zero rounding residue never releases the hold")
let heldRelease=quiet.sample(rawX:Int(bias[0]),rawY:Int(bias[1]),microseconds:9615,held:true,resetState:false)!
precondition(!quiet.restingAfterClick,"a held mouse-button operation is never trapped by post-click rest")
quiet.holdAfterAutomaticClick();quiet.reset();precondition(!quiet.restingAfterClick,"recenter/reconnect reset cancels the rest")
let legacy=filter(.tuned);legacy.holdAfterAutomaticClick()
precondition(!legacy.restingAfterClick,"the Puck is not changed")
var reversal=WandPostClickStillness();reversal.arm()
for _ in 0..<4 {precondition(!reversal.permits(x:-0.1,y:0,seconds:0.009615,fastSpeed:2))}
var restartFrame=0
for i in 1...6 where restartFrame==0 {
    if reversal.permits(x:0.1,y:0,seconds:0.009615,fastSpeed:2) {restartFrame=i}
}
precondition(restartFrame>0,"old opposite movement cannot extend the evidence window past 60 ms")
print("PASS: post-click stillness suppresses tremor, preserves slow curves and never replays movement")

let cancelledRest=filter(.direct);cancelledRest.holdAfterAutomaticClick();cancelledRest.cancelPostClickHold()
precondition(!cancelledRest.restingAfterClick && run(cancelledRest,x:0.1,seconds:1).x != 0,"a new follow or cancel boundary restores ordinary tiny aiming")

// Fine targets must rearm a click without allowing balanced noise to click.
func exercise(_ phases:[(Double,Double,Double)],noise:Bool=false)->[(Double,Bool)] {
 let f=WandMotionFilter();precondition(f.configure([0,0,86.4*1.1725,1.4,0.35,2,18,1.0/3,0.2,0.35,1,-1,1]));f.path = .direct
 let d=WandDwellClick(fastStops:true);d.follow(true)
 var now=10.0,clicks:[(Double,Bool)]=[],n=0
 for (x,y,duration) in phases {
  for _ in 0..<Int(duration*104) {
   let angle=Double(n)*2 * Double.pi/26
   let rx=noise ? 0.6*sin(angle):x, ry=noise ? 0.5*cos(angle):y
   let s=f.sample(rawX:Int((rx*134).rounded()),rawY:Int((ry*134).rounded()),microseconds:9615,held:false,resetState:false)!
   d.intent(s.intent,now:now) // ordinary path without the rest flag (receiver191 call shape)
   d.move(dx:s.stopX,dy:s.stopY,now:now,eligible:true,pointerX:s.x,pointerY:s.y,sampleSeconds:0.009615,pointerQuiet:s.quietForClick,fineMove:s.fineMoving)
   if d.tick(now:now) { clicks.append((now-10,d.lastClickWasFast));f.holdAfterAutomaticClick() }
   now+=0.009615;n+=1
  }
 }
 return clicks
}
let precise=exercise([(0,0,0.3),(0.7,0,0.25),(0,0,0.35),(-0.7,0,0.25),(0,0,0.35)])
print("precise alternating clicks",precise)
precondition(precise.count==2 && precise.allSatisfy{!$0.1})
let stationary=exercise([(0,0,3)],noise:true)
precondition(stationary.isEmpty,"noise must not invent a first click")
let fast=exercise([(0,0,0.3),(50,0,0.25),(0,0,0.3),(0.7,0,0.25),(0,0,0.35)])
print("fast then precise clicks",fast)
precondition(fast.count==2 && fast[0].1 && !fast[1].1)
let continuous=exercise([(0.7,0,2)])
precondition(continuous.isEmpty,"continuous tiny aiming must not click before stopping")
print("PASS: repeated fine targets, no noise clicks, fast then fine, continuous aim")

// Ethan's temporary trial removes only the rate average from direct pointer
// output. The same samples still supply the old click/stillness and HUD rates.
let averaged = filter(.direct), trial = filter(.direct)
trial.hasDirectPointerSmoothing = false
precondition(averaged.hasDirectPointerSmoothing, "other devices keep the previous default")
for (x,y) in [(80.0,60.0),(-80.0,-60.0),(0.0,0.0)] {
    let rx=Int((bias[0]+x*counts).rounded()),ry=Int((bias[1]+y*counts).rounded())
    let a=averaged.sample(rawX:rx,rawY:ry,microseconds:9615,held:true,resetState:false,applyStillness:false)!
    let b=trial.sample(rawX:rx,rawY:ry,microseconds:9615,held:true,resetState:false,applyStillness:false)!
    precondition(a.highX==b.highX && a.highY==b.highY && a.stopX==b.stopX && a.stopY==b.stopY && a.quietForClick==b.quietForClick, "the trial preserves gesture/click evidence")
    if x>0 {precondition(b.x<a.x && b.y>a.y, "the first pointer step has no averaging ramp")}
    if x<0 {precondition(b.x>0 && b.y<0, "pointer reverses on the current sample")}
    if x==0 {precondition(abs(b.x)<=1 && abs(b.y)<=1, "zero input has no smoothing tail")}
}
trial.hasDirectPointerSmoothing=true;trial.reset();averaged.reset()
let restoreA=averaged.sample(rawX:10000,rawY:8000,microseconds:9615,held:true,resetState:false)!
let restoreB=trial.sample(rawX:10000,rawY:8000,microseconds:9615,held:true,resetState:false)!
precondition(restoreA.x==restoreB.x && restoreA.y==restoreB.y, "one flag restores the exact previous output")
let tunedA=filter(.tuned),tunedB=filter(.tuned);tunedB.hasDirectPointerSmoothing=false
let ta=tunedA.sample(rawX:10000,rawY:8000,microseconds:9615,held:true,resetState:false)!
let tb=tunedB.sample(rawX:10000,rawY:8000,microseconds:9615,held:true,resetState:false)!
precondition(ta.x==tb.x && ta.y==tb.y, "tuned/Puck path is unchanged")
print("PASS: direct no-average trial, preserved gestures, exact revert and unchanged tuned path")

// Requested cursor-only comparison: current steps, no smoothing, stillness,
// acceleration, output timer or catch-up. Shared gesture/click evidence stays on.
func comparison(_ fractions:Bool)->WandMotionFilter {
 let f=WandMotionFilter();precondition(f.configure([0,0,134,1,1,2,18,1,0.2,0.35,1,1,1]))
 f.path = .direct;f.hasDirectPointerSmoothing=false;f.hasDirectPointerStillnessRejection=false;f.hasPointerAcceleration=false;f.hasFractionalPointer=fractions;return f
}
func step(_ f:WandMotionFilter,_ raw:Int,_ us:Int=10000)->WandMotionFilter.Result {f.sample(rawX:raw,rawY:0,microseconds:us,held:false,resetState:false)!}
let fractionsOn=comparison(true),fractionsOff=comparison(false)
precondition((0..<4).map{_ in step(fractionsOn,25).x} == [0,0,0,1])
precondition((0..<4).map{_ in step(fractionsOff,25).x} == [0,0,0,0])
for _ in 0..<100 {precondition(step(fractionsOn,1000).x==10 && step(fractionsOff,1000).x==10)}
_ = step(fractionsOn,75);fractionsOn.hasFractionalPointer=false;fractionsOn.hasFractionalPointer=true
precondition(step(fractionsOn,25).x==0,"a toggle cannot release the old fraction")
let varied=comparison(false),reference=comparison(true)
for index in 0..<20000 {
 let raw=(index*31)%2401-1200,us=1000+(index*13)%14000
 let a=step(varied,raw,us),b=step(reference,raw,us)
 precondition(a.x==Int(Double(raw)*Double(us)/1_000_000),"OFF truncates this current step toward zero")
 precondition(a.stopX==b.stopX && a.stopY==b.stopY && a.highX==b.highX,"click and HUD evidence stay unchanged")
 if index%53==0 {varied.hasFractionalPointer=true;varied.hasFractionalPointer=false}
}
for f in [fractionsOn,fractionsOff,varied,reference] {for _ in 0..<10000 {precondition(step(f,0).x==0,"zero input cannot drive a tail")}}
let reverse=comparison(true);_=step(reverse,75);precondition(step(reverse,-50).x==0);precondition(step(reverse,-125).x == -1)
let capped=comparison(true);precondition(step(capped,1000,50000).x==25)
capped.maximumPointerStep=0.01;precondition(step(capped,1000,50000).x==10)
capped.hasLongGapProtection=false;precondition(step(capped,1000,50000).x==50)
precondition(capped.sample(rawX:1000,rawY:0,microseconds:50001,held:false,resetState:false)==nil,"OFF retains accepted-input bound")
print("PASS: fractional comparison, slow/ordinary movement, reversal, zero tail, toggles and variable long-gap cap")

// Pointer filtering on the Sense: steadier sideways, untouched along the line.
do {
    func pair(gain:Double=1000,vertical:Double=1)->(on:WandMotionFilter,off:WandMotionFilter) {
        let on=WandMotionFilter(),off=WandMotionFilter()
        for f in [on,off] {
            precondition(f.configure([0,0,gain,vertical,0.35,2,18,1.0/3,0.2,0.35,1,1,1]))
            f.hasDirectPointerSmoothing=false
        }
        on.hasSenseFiltering=true;off.path = .direct
        return (on,off)
    }
    func send(_ f:WandMotionFilter,_ x:Double,_ y:Double,_ hz:Double)->WandMotionFilter.Result {
        f.sample(rawX:Int((x*134).rounded()),rawY:Int((y*134).rounded()),
                 microseconds:Int((1_000_000/hz).rounded()),held:false,resetState:false)!
    }
    func evidence(_ r:WandMotionFilter.Result)->String {
        "\(r.stopX),\(r.stopY),\(r.highX),\(r.highY),\(r.angularX),\(r.angularY),\(r.intent),\(r.quietForClick),\(r.fineMoving),\(r.resting),\(r.pointerShare)"
    }
    for hz in [104.0,167,208,416] {
        // Slow and fast starts, stops, right-angle turns and reversals.
        let (on,off)=pair()
        var slow=0
        for (x,y) in [(0.3,0.0),(6,0),(30,0),(0,0),(-1.5,0),(0,1.5),(0,-6),(0,0),(30,0),(0,30),(0,-30),(1.5,0)] {
            for _ in 0..<Int(hz/4) {
                let a=send(on,x,y,hz),b=send(off,x,y,hz)
                precondition(a.x==b.x && a.y==b.y,"same reading, same distance: \(x),\(y) at \(hz)")
                precondition(evidence(a)==evidence(b),"HUD, scroll and click evidence match")
                if x==0 && y==0 {precondition(a.x==0 && a.y==0,"a stop has no tail")}
                if x==0.3 {slow+=a.x}
            }
        }
        precondition(slow>0,"slow aim is no longer swallowed")
        for i in 0..<Int(hz) {
            let angle=Double(i)*4*Double.pi/hz
            let a=send(on,40*cos(angle),40*sin(angle),hz),b=send(off,40*cos(angle),40*sin(angle),hz)
            precondition(a.x==b.x && a.y==b.y,"fast curves are untouched")
        }
        // A 10 Hz sideways shake on a steady stroke.
        let shake=pair()
        var position=[0,0],low=[Int.max,Int.max],high=[Int.min,Int.min],forward=[0,0]
        for i in 0..<Int(1.3*hz) {
            let t=Double(i)/hz,y=1.5*sin(20*Double.pi*t)
            let results=[send(shake.on,6,y,hz),send(shake.off,6,y,hz)]
            precondition(evidence(results[0])==evidence(results[1]))
            for side in 0...1 {
                position[side]+=results[side].y;forward[side]+=results[side].x
                if t>=0.3 {low[side]=min(low[side],position[side]);high[side]=max(high[side],position[side])}
            }
        }
        let ratio=Double(high[0]-low[0])/Double(high[1]-low[1])
        print("filtered shake",hz,ratio)
        precondition(ratio>0.82 && ratio<=1.0,"softer, not removed: \(ratio)")
        precondition(abs(Double(forward[0])/Double(forward[1])-1)<0.02,"forward travel is kept")
    }
    // A shallow bend settles within a few pixels and does not keep drifting.
    let bend=pair(gain:101.3,vertical:1.4)
    var difference=0,settled=0
    for i in 0..<260 {
        let angle=i<60 ? 0:Double.pi/12
        difference+=send(bend.off,5*cos(angle),5*sin(angle),208).y-send(bend.on,5*cos(angle),5*sin(angle),208).y
        if i==160 {settled=difference}
    }
    precondition(abs(difference)<=3 && abs(difference-settled)<=1,"shallow bend: \(difference)")
    // It still replaces the six direct controls.
    let standard=pair().on,changed=pair().on
    changed.hasDirectPointerSmoothing=true;changed.hasDirectPointerStillnessRejection=false
    changed.hasPointerAcceleration=false;changed.hasFractionalPointer=false
    changed.hasLongGapProtection=false;changed.maximumPointerStep=0.005
    for i in 0..<400 {
        let y=0.4*sin(Double(i)*0.3),a=send(standard,1,y,104),b=send(changed,1,y,104)
        precondition(a.x==b.x && a.y==b.y && evidence(a)==evidence(b),"direct controls stay replaced")
    }
    standard.holdAfterAutomaticClick()
    precondition(standard.restingAfterClick,"the click hold matches filtering Off")
    var aim=WandAimSteadying()
    for i in 0..<20000 {
        let x=Double((i*37)%401-200)/20,y=Double((i*53)%307-153)/20
        let p=aim.apply(x:x,y:y,seconds:0.005,fade:Double(i%3)/2)
        precondition(hypot(p.x,p.y)<=hypot(x,y)+1e-9 && p.x*x+p.y*y>=0,"never further than the hand, never against it")
    }
    print("PASS: Sense filtering softens sideways shake without trailing, tails or lost slow aim")
}
