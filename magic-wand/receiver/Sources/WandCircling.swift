import Foundation
import CoreGraphics
import Darwin
import Security
import ImageIO

/// Ethan's “way easier” circles. Every turn counts for spells, even if
/// Agent Flow already has a screenshot of this subject. No fitted radius,
/// synthetic closing stroke or dependence on display scale.
struct WandRoughLoops {
    static let breakInterval = 0.32
    struct Sample {
        let p: CGPoint, time: Double
    }
    struct Lap {
        let box: CGRect, sign: CGFloat, start: Double, end: Double, count: Int
        func follows(_ next: CGRect) -> Bool {
            let w = max(box.width,next.width), h = max(box.height,next.height)
            return min(box.width,next.width) >= w*0.5 && min(box.height,next.height) >= h*0.5
                && abs(box.midX-next.midX) < 0.46*w && abs(box.midY-next.midY) < 0.46*h
        }
    }
    private var path: [Sample] = []
    private var lastCheck = -Double.infinity
    private var previous: Lap?

    // Measure turns inside the proposed box. A shallow oval around a word
    // should take no more effort than a round outline around a button.
    private func winding(_ points: ArraySlice<Sample>, in box: CGRect) -> CGFloat? {
        guard let head = points.first, let tail = points.last else { return nil }
        let sx = 2/box.width, sy = 2/box.height
        func local(_ p: CGPoint) -> CGPoint {
            CGPoint(x:(p.x-box.midX)*sx,y:(p.y-box.midY)*sy)
        }
        let a = local(head.p), b = local(tail.p)
        var prior = a, angle: CGFloat = 0, travel: CGFloat = 0, area: CGFloat = 0
        var beginning: CGPoint?, ending: CGPoint?
        var length: CGFloat = 0, cx: CGFloat = 0, cy: CGFloat = 0
        var xx: CGFloat = 0, xy: CGFloat = 0, yy: CGFloat = 0
        for sample in points.dropFirst() {
            let q = local(sample.p)
            guard q.x*q.x+q.y*q.y >= 0.085 else { return nil }
            if beginning == nil && hypot(q.x-a.x,q.y-a.y) > 0.44 { beginning = q }
            if hypot(q.x-b.x,q.y-b.y) > 0.44 { ending = q }
            let step = hypot(q.x-prior.x,q.y-prior.y)
            if sample.time != tail.time && step < 0.105 { continue }
            let cross = prior.x*q.y-prior.y*q.x
            let turn = atan2(cross,prior.x*q.x+prior.y*q.y)
            guard abs(turn) < 1.51 else { return nil }
            angle += turn
            travel += abs(turn)
            length += step
            guard length < 9.3, travel < 9.55 else { return nil }
            area += cross
            cx += (prior.x+q.x)*cross
            cy += (prior.y+q.y)*cross
            let weight = abs(cross)
            xx += weight*(prior.x*prior.x+q.x*q.x)
            yy += weight*(prior.y*prior.y+q.y*q.y)
            xy += weight*(prior.x*prior.y+q.x*q.y)
            prior = q
        }
        // Count one nearly complete turn early. Subsequent laps must do
        // almost the whole trip so the missing arc doesn't add up to a lap.
        let closing = b.x*a.y-b.y*a.x
        area += closing
        guard abs(angle) >= (previous == nil ? 5.85 : 6.13), abs(angle) <= 6.76,
              abs(angle) >= travel*0.71, abs(area) > 2.28, let first = beginning, let last = ending else { return nil }

        // A lobe of an eight also winds once. Its centre of area is offset
        // towards the bulb and its ends cross instead of joining smoothly.
        // Compare in the rim's own axes, so a tilted oval still qualifies.
        func dot(_ x: CGFloat, _ y: CGFloat, _ u: CGFloat, _ v: CGFloat) -> CGFloat {
            yy*x*u - xy*(x*v+y*u) + xx*y*v
        }
        cx += (b.x+a.x)*closing
        cy += (b.y+a.y)*closing
        let determinant = xx*yy-xy*xy
        guard dot(cx,cy,cx,cy) < 0.16*0.16*9*abs(area)*determinant else { return nil }
        let ax = first.x-a.x, ay = first.y-a.y, bx = b.x-last.x, by = b.y-last.y
        let alignment = dot(ax,ay,bx,by)
        let magnitude = sqrt(dot(ax,ay,ax,ay)*dot(bx,by,bx,by))
        // A square can join at a sharp corner while filling most of the box.
        guard abs(area) > 6.85 || alignment > (previous == nil ? 0.72 : 0.55)*magnitude else { return nil }
        // Check that this is one continuous rim. A figure eight cuts
        // through the centre at its crossing, even when a wobble briefly
        // aligns the two ends. Use the oval's axes so tilt doesn't matter.
        if previous == nil, abs(area) < 6.85 {
            let scale = determinant / abs(area-closing)
            var error: CGFloat = 0
            for point in points {
                let q = local(point.p)
                let radius = dot(q.x,q.y,q.x,q.y)
                error += abs(radius-scale)
            }
            let firstRadius = dot(a.x,a.y,a.x,a.y), lastRadius = dot(b.x,b.y,b.x,b.y)
            let crossing = min(firstRadius,lastRadius) < 0.5*scale || max(firstRadius,lastRadius) > 1.7*scale
            if error > (crossing ? 0.18 : 0.27)*CGFloat(points.count)*scale { return nil }
        }
        return angle.sign == .minus ? -1 : 1
    }

    mutating func move(_ p: CGPoint, at now: Double) -> Lap? {
        guard p.x.isFinite, p.y.isFinite, now.isFinite else { self = Self(); return nil }
        if let last = path.last {
            let dt = now-last.time, d = hypot(last.p.x-p.x,last.p.y-p.y)
            if dt < 0 || dt > Self.breakInterval || d > 380 { self = Self() }
            else if dt < 0.008 || d < 2.5 { return nil }
        }
        path.append(Sample(p:p,time:now))
        if now-path[0].time > 3.2 || path.count > 400 {
            path.removeFirst(min(8,path.count-1))
            previous = nil
        }
        guard path.count >= 10, now-lastCheck >= 0.015 else { return nil }
        lastCheck = now
        var box = CGRect(origin:p,size:.zero)
        for i in path.indices.reversed() {
            let a = path[i]
            box = box.union(CGRect(origin:a.p,size:.zero))
            guard path.count-i >= 10, now-a.time >= 0.22, box.width >= 24, box.height >= 24,
                  hypot((a.p.x-p.x)/box.width,(a.p.y-p.y)/box.height) <= 0.29,
                  let sign = winding(path[i...],in:box) else { continue }
            // A preceding lobe swept in the opposite direction is evidence
            // of a figure eight, even when the crossing itself wobbled.
            if i > 6 {
                var priorArea: CGFloat = 0
                let since = a.time - 1.1*(now-a.time)
                for j in stride(from:i-1,through:0,by:-1) {
                    if path[j].time < since { break }
                    let l = path[j].p, k = path[j+1].p
                    priorArea += (l.x-a.p.x)*(k.y-a.p.y)-(l.y-a.p.y)*(k.x-a.p.x)
                }
                if sign*priorArea < -box.width*box.height*0.44 { continue }
            }
            var count = 1
            if let prev = previous, prev.sign == sign, prev.follows(box),
               a.time-prev.end < min(0.45,0.42*(now-a.time)) { count = prev.count+1 }
            let result = Lap(box:box,sign:sign,start:a.time,end:now,count:count)
            path.removeAll(keepingCapacity:true)
            path.append(Sample(p:p,time:now))
            previous = result
            return result
        }
        return nil
    }
}

/// Ethan also points out a line by moving "back and forth" along it.
/// Screenshot recognition only. The spell engine still sees ordinary loops.
/// Use actual turns in screen coordinates, so a tilted underline works too.
private struct WandLineSweeps {
    typealias Sample = WandRoughLoops.Sample
    typealias Lap = WandRoughLoops.Lap
    private var path: [Sample] = [], ends = [0], peak = 0
    private var previous: Lap?

    mutating func move(_ p: CGPoint, at now: Double) -> Lap? {
        guard p.x.isFinite, p.y.isFinite, now.isFinite else { self = Self(); return nil }
        if let old = path.last {
            let dt = now-old.time, d = hypot(p.x-old.p.x,p.y-old.p.y)
            if dt < 0 || dt > WandRoughLoops.breakInterval || d > 380 || path.count >= 640 {
                self = Self()
            } else if dt < 0.008 || d < 2.5 { return nil }
        }
        path.append(Sample(p:p,time:now))
        let start = ends.last!, a = path[start].p, b = path[peak].p
        let x = b.x-a.x, y = b.y-a.y, span = hypot(x,y)
        if hypot(p.x-a.x,p.y-a.y) >= span { peak = path.count-1; return nil }
        // A small hook is not a change of direction. Wait until the hand
        // actually heads back, with no hold or timer on click or movement.
        guard span >= 20, (b.x-p.x)*x+(b.y-p.y)*y >= span*min(24,max(10,span*0.15)) else { return nil }
        ends.append(peak)
        peak = path.count-1
        guard ends.count == 4 else { return nil }
        defer {
            ends.removeFirst()
            let offset = ends[0]
            path.removeFirst(offset)
            for i in ends.indices { ends[i] -= offset }
            peak -= offset
        }
        // Three passes with consistent endpoints, speed and rhythm.
        // A single pass and a plain out-and-back cannot qualify.
        let lo = path[ends[0]], hi = path[ends[1]]
        let dx = hi.p.x-lo.p.x, dy = hi.p.y-lo.p.y, width = hypot(dx,dy)
        guard width >= 44, now-lo.time < 5 else { return nil }
        let ux = dx/width, uy = dy/width
        var rect = CGRect(origin:lo.p,size:.zero)
        var slow = 0.0, fast = Double.infinity
        for i in 0..<3 {
            let range = ends[i]...ends[i+1]
            let left = path[range.lowerBound], right = path[range.upperBound]
            let dt = right.time-left.time
            fast = min(fast,dt); slow = max(slow,dt)
            guard dt >= 0.105, slow < 2.15*fast, range.count >= 5 else { return nil }
            let ex = right.p.x-left.p.x, ey = right.p.y-left.p.y
            let reach = hypot(ex,ey), sign: CGFloat = i==1 ? -1:1
            let turn = right.p, goal = i==1 ? lo.p : hi.p
            guard reach >= 44, (ex*ux+ey*uy)*sign >= width*0.68, reach <= 1.34*width,
                  abs((turn.x-goal.x)*uy-(turn.y-goal.y)*ux) <= min(18,0.12*width+1),
                  hypot(turn.x-goal.x,turn.y-goal.y) < 0.27*width else { return nil }
            var last: CGFloat = 0, back: CGFloat = 0
            var low: CGFloat = 0, high: CGFloat = 0, l: CGFloat = 0, h: CGFloat = 0
            for point in path[range] {
                rect = rect.union(CGRect(origin:point.p,size:.zero))
                let rx = point.p.x-left.p.x, ry = point.p.y-left.p.y
                let along = (rx*ex+ry*ey)/reach, side = (rx*ey-ry*ex)/reach
                guard abs(side) <= min(20,0.077*width+2.5) else { return nil }
                back += max(0,last-along); last = along
                if along < reach*0.5 { low += side; l += 1 } else { high += side; h += 1 }
            }
            // A shallow eight has opposite curls within a pass. A small
            // swirl around a line stays mostly to one side of each pass.
            guard back < reach*0.16, l>0, h>0 else { return nil }
            if low*high < 0, min(abs(low/l),abs(high/h)) > 2.5 { return nil }
        }
        let box = rect.insetBy(dx:-15*abs(uy),dy:-15*abs(ux))
        let prior = previous.flatMap { $0.follows(box) && now-$0.end < 1.55 ? $0 : nil }
        let lap = Lap(box:box,sign:1,start:max(prior?.end ?? lo.time,lo.time),
                      end:now,count:(prior?.count ?? 0)+1)
        previous = lap
        return lap
    }
}

struct WandSubjectLoops {
    typealias Sample = WandRoughLoops.Sample
    struct Region {
        let box: CGRect, start: Double, end: Double
        var replacing: Double? = nil
    }
    private var loops = WandRoughLoops()
    private var legacy: DeliberateLoops?
    // Ethan sometimes starts small, then widens the same gesture to
    // include the whole answer. Wait for real follow-through, and extend
    // only with another completed outline. A trip to the next subject,
    // an isolated point and an open tail must never enlarge a screenshot.
    private struct Bounds {
        var pending: WandRoughLoops.Lap?
        var last: Sample?
        var offeredAt = -Double.infinity
        var confirmedAt = -Double.infinity
        var expanded = CGRect.null

        mutating func observe(_ p: CGPoint, _ now: Double) -> Bool {
            defer { last = Sample(p:p,time:now) }
            guard let last else { return false }
            if now < last.time || now-last.time > WandRoughLoops.breakInterval ||
                hypot(p.x-last.p.x,p.y-last.p.y) > 380 {
                pending = nil
                return true
            }
            return false
        }

        // The first return can be a curl inside a stroke. For a small
        // target ask for a second lap. For a normal target a short arc is
        // enough. No timer capturing after a stop, cancellation or lift.
        mutating func continued(_ p: CGPoint, _ now: Double) -> WandRoughLoops.Lap? {
            guard let lap = pending else { return nil }
            let box = lap.box
            guard now-lap.end <= min(0.7,max(0.24,lap.end-lap.start)),
                  box.insetBy(dx:-box.width*0.11,dy:-box.height*0.11).contains(p) else {
                pending = nil
                return nil
            }
            guard box.width*box.height >= 4400, max(box.width,box.height) >= 80,
                  now-lap.end >= 0.065 else { return nil }
            let u = (p.x-box.midX)/box.width, v = (p.y-box.midY)/box.height
            let r = hypot(u,v)
            guard r >= 0.175, r < 0.82 else { pending = nil; return nil }
            let x = (edge.x-box.midX)/box.width, y = (edge.y-box.midY)/box.height
            let angle = atan2(x*v-y*u,x*u+y*v)*lap.sign
            guard angle >= 0.96, angle < 2.7 else { return nil }
            pending = nil
            return lap
        }
        var edge = CGPoint.zero

        // Preserve Agent Flow's recording and replacement checks. Old
        // versions only compared the latest lap with the saved crop and
        // lost the far edge when the next lap changed aspect or shifted.
        mutating func enlarged(_ box: CGRect, from old: CGRect) -> CGRect? {
            let total = old.width*old.height
            let candidate = old.union(box)
            let intersection = old.intersection(box)
            let covered = intersection.width*intersection.height
            let area = box.width*box.height
            guard !intersection.isNull, covered >= 0.58*min(total,area),
                  area > 1.10*total || box.width > old.width*1.16 || box.height > old.height*1.16,
                  candidate.width*candidate.height <= 1.24*(area+total-covered) else { return nil }
            // Don't grow the capture by following a series of translations.
            // Both axes must still be explained by the same observed loops.
            let union = expanded.union(candidate)
            guard union.width <= max(old.width,box.width)*1.36,
                  union.height <= max(old.height,box.height)*1.36 else { return nil }
            expanded = union
            return union.width*union.height >= total*1.35 ? union : nil
        }
    }
    private var bounds: Bounds?
    private var line: WandLineSweeps?
    private var subject: (frame: CGRect, first: Double, continuous: Bool)?

    init(version: Int = 0) {
        if version == 1 { legacy = DeliberateLoops() }
        if version == 0 || version == 3 { line = WandLineSweeps() }
        if version == 0 { bounds = Bounds() }
    }
    mutating func confirmed(_ region: Region) {
        if legacy != nil { legacy?.confirmed(region); return }
        guard let active = subject, region.replacing == active.first, active.continuous else { return }
        if let b = bounds, region.end <= b.confirmedAt { return }
        bounds?.confirmedAt = region.end
        bounds?.expanded = .null
        subject?.frame = region.box
    }
    mutating func skipped(_ region: Region) {
        // A different subject can be circled while the first image is
        // still transferring. No queue or replay. Only a fresh complete
        // loop may offer this never-submitted subject again.
        if region.replacing == nil && subject?.first == region.end { subject = nil }
    }
    mutating func move(_ p: CGPoint, at now: Double) -> Region? {
        if legacy != nil { return legacy?.move(p,at:now) }
        if bounds?.observe(p,now) == true { subject?.continuous = false }
        let lap: WandRoughLoops.Lap
        var firstReturn = false
        if let closed = loops.move(p,at:now) {
            if line != nil { line = WandLineSweeps() }
            bounds?.pending = nil
            lap = closed
            firstReturn = closed.count == 1
        } else if let sweep = line?.move(p,at:now) {
            bounds?.pending = nil
            lap = sweep
        } else if let round = bounds?.continued(p,now) { lap = round }
        else { return nil }
        let frame = lap.box.insetBy(dx:-5,dy:-5).integral
        if let active = subject {
            let old = active.frame, overlap = old.intersection(frame)
            let former = old.width*old.height, area = frame.width*frame.height
            let covered = overlap.isNull ? 0 : overlap.width*overlap.height
            if bounds != nil, covered >= min(former,area)*0.58 {
                if active.continuous, let bigger = bounds?.enlarged(frame,from:old),
                   let b = bounds, now-b.offeredAt >= 0.35 {
                    let start = max(lap.start,active.first,b.confirmedAt)
                    guard start < now else { return nil }
                    bounds?.offeredAt = now
                    return Region(box:bigger,start:start,end:now,replacing:active.first)
                }
                return nil
            }
            if bounds == nil, lap.count > 1 {
                // Keep matching the last confirmed crop. A failed revision
                // does not become the baseline for the next larger lap.
                if active.continuous, covered >= 0.90*former, area >= 1.35*former {
                    return Region(box:frame,start:lap.start,end:now,replacing:active.first)
                }
                return nil
            }
            // Starting again in the same place should neither duplicate a
            // screenshot nor revise one from before a stop or reversal.
            if covered >= min(former,area)*0.60 {
                subject?.continuous = false
                return nil
            }
        }
        if bounds != nil, firstReturn {
            bounds?.pending = lap
            bounds?.edge = p
            return nil
        }
        if bounds != nil { bounds = Bounds(last:Sample(p:p,time:now),offeredAt:now) }
        subject = (frame,now,true)
        return Region(box:frame,start:lap.start,end:now)
    }
}

// V1 retains its original two matching turns and final half turn, including
// the original square and same-gesture expansion tests.
private struct DeliberateLoops {
    typealias Sample = WandSubjectLoops.Sample
    typealias Region = WandSubjectLoops.Region
    private struct Lap {
        let box: CGRect, sign: CGFloat, start: Double
        func matches(_ next: CGRect) -> Bool {
            let w = box.width, h = box.height
            return (0.65...1.5).contains(next.width/w) && (0.65...1.5).contains(next.height/h)
                && abs(box.midX-next.midX) < 0.26*w && abs(box.midY-next.midY) < 0.26*h
        }
    }
    private var path: [Sample] = []
    private var laps: [Lap] = []
    private var lastCheck = -1.0
    private var subject: (frame: CGRect, sign: CGFloat, first: Double)?
    mutating func confirmed(_ region: Region) {
        guard var current = subject, region.replacing == current.first else { return }
        current.frame = region.box
        subject = current
    }

    private func covers(_ old: CGRect, with next: CGRect) -> Bool {
        let common = old.intersection(next)
        return !common.isNull && common.width * common.height >= old.width * old.height * 0.90
    }
    private func winding(_ points: ArraySlice<Sample>, in box: CGRect) -> CGFloat? {
        guard box.width >= 24, box.height >= 24, points.count >= 10 else { return nil }
        var previous: CGPoint?, net: CGFloat = 0, length: CGFloat = 0
        for sample in points {
            let v = CGPoint(x:(sample.p.x-box.midX)*2/box.width, y:(sample.p.y-box.midY)*2/box.height)
            guard (0.42...1.66).contains(hypot(v.x,v.y)) else { return nil }
            if let a = previous {
                let turn = atan2(a.x*v.y-a.y*v.x,a.x*v.x+a.y*v.y)
                guard abs(turn) < 1.24 else { return nil }
                net += turn; length += abs(turn)
            }
            previous = v
        }
        return abs(net) > length*0.83 ? net : nil
    }
    mutating func move(_ p: CGPoint, at now: Double) -> Region? {
        if let last = path.last {
            let dt = now-last.time, d = hypot(last.p.x-p.x,last.p.y-p.y)
            if dt < 0 || dt > 0.32 || d > 380 { self = Self() }
            else if dt < 0.008 || d < 2.5 { return nil }
        }
        path.append(Sample(p:p,time:now))
        if now-path[0].time > 2.6 || path.count > 340 {
            path.removeFirst(min(8,path.count-1)); laps.removeAll()
        }
        guard path.count >= 10, now-lastCheck >= 0.022 else { return nil }
        lastCheck = now
        if laps.count == 2, let first = laps.first,
           let t = winding(path[...],in:laps[1].box), first.sign*t >= .pi {
            let a = first.box, b = laps[1].box
            let mean = CGRect(x:(a.minX+b.minX)/2,y:(a.minY+b.minY)/2,
                              width:(a.width+b.width)/2,height:(a.height+b.height)/2)
            let answer = Region(box:mean.insetBy(dx:-5,dy:-5).integral,start:first.start,end:now)
            self = Self()
            subject = (answer.box,first.sign,now)
            path = [Sample(p:p,time:now)]
            return answer
        }
        // An approach to a subject need not itself be part of the first lap.
        var box = CGRect(origin:p,size:.zero)
        for i in path.indices.reversed() {
            let a = path[i]
            box = box.union(CGRect(origin:a.p,size:.zero))
            guard now-a.time >= 0.29, box.width >= 24, box.height >= 24,
                  hypot((a.p.x-p.x)/box.width,(a.p.y-p.y)/box.height) <= 0.082,
                  let angle = winding(path[i...],in:box),
                  abs(angle) >= 2*CGFloat.pi-0.19 && abs(angle) < 2*CGFloat.pi+0.28 else { continue }
            let lap = Lap(box:box,sign:angle.sign == .minus ? -1 : 1,start:a.time)
            // Keep following the outline after the initial two and a half
            // loops. One complete larger lap qualifies. Grow relative to the
            // last *accepted* crop, so failed transfers can be tried again.
            if let active = subject {
                let frame = box.insetBy(dx:-5,dy:-5).integral
                let old = active.frame
                if active.sign == lap.sign && i <= 8 && covers(old,with:frame) {
                    path = [Sample(p:p,time:now)]
                    if frame.width * frame.height >= old.width * old.height * 1.35 {
                        return Region(box:frame,start:a.time,end:now,replacing:active.first)
                    }
                    return nil
                }
                if active.sign == lap.sign && lap.matches(old) {
                    path = [Sample(p:p,time:now)]
                    return nil
                }
                subject = nil
            }
            if let previous = laps.last, (!previous.matches(box) || previous.sign != lap.sign
                    || i > 8 || laps.count > 1) { laps.removeAll() }
            laps.append(lap)
            path = [Sample(p:p,time:now)]
            break
        }
        return nil
    }
}

/// Validate the opposite end of this connected local stream, before sending any
/// request or image. A process name or a PID from a notification is insufficient.
private func signedPeer(_ fd: Int32, bundle: String) -> pid_t? {
    var uid = uid_t(), gid = gid_t(), token = audit_token_t()
    var size = socklen_t(MemoryLayout.size(ofValue: token))
    guard getpeereid(fd,&uid,&gid) == 0, uid == geteuid(),
          getsockopt(fd,SOL_LOCAL,LOCAL_PEERTOKEN,&token,&size) == 0,
          size == MemoryLayout.size(ofValue:token) else { return nil }
    let bytes = withUnsafeBytes(of:token) { Data($0) }
    let none = SecCSFlags(rawValue:0)
    var own: SecCode?, installed: SecStaticCode?, info: CFDictionary?, peer: SecCode?, requirement: SecRequirement?
    guard SecCodeCopySelf(none,&own) == errSecSuccess, let own,
          SecCodeCopyStaticCode(own,none,&installed) == errSecSuccess, let installed,
          SecCodeCopySigningInformation(installed,SecCSFlags(rawValue:kSecCSSigningInformation),&info) == errSecSuccess,
          let team = (info as? [String:Any])?[kSecCodeInfoTeamIdentifier as String] as? String,
          !team.isEmpty, team.allSatisfy({$0.isLetter || $0.isNumber}),
          SecCodeCopyGuestWithAttributes(nil,[kSecGuestAttributeAudit:bytes] as CFDictionary,none,&peer) == errSecSuccess,
          let peer else { return nil }
    let rule = "anchor apple generic and identifier \"\(bundle)\" and certificate leaf[subject.OU] = \"\(team)\" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists"
    var pid: pid_t = 0; size = socklen_t(MemoryLayout<pid_t>.size)
    guard SecRequirementCreateWithString(rule as CFString,none,&requirement) == errSecSuccess, let requirement,
          SecCodeCheckValidity(peer,none,requirement) == errSecSuccess,
          getsockopt(fd,SOL_LOCAL,LOCAL_PEERPID,&pid,&size) == 0, pid > 0 else { return nil }
    return pid
}

private func prepareCircleChannel(_ fd: Int32) -> Bool {
    var yes: Int32 = 1, limit = timeval(tv_sec:3,tv_usec:0)
    let width = socklen_t(MemoryLayout.size(ofValue:limit))
    return fcntl(fd,F_SETFD,FD_CLOEXEC) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&yes,4) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&limit,width) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&limit,width) == 0
}

/// A fresh, single-use connection per gesture. Only the live Agent Flow
/// session can admit a crop. No files here and no watched-folder fallback.
private enum CircleDelivery {
    static func transfer(_ region: WandSubjectLoops.Region, deadline: WandShotDeadline) async -> Bool {
        guard #available(macOS 15.2,*), CGPreflightScreenCaptureAccess(),
              region.box.width * region.box.height < 16_000_000 else { return false }
        let fd = socket(AF_UNIX,SOCK_STREAM,0)
        guard fd >= 0 else { return false }
        defer { close(fd) }
        let path = FileManager.default.temporaryDirectory.appendingPathComponent("af-circling-v1.sock").path
        var addr = sockaddr_un()
        guard prepareCircleChannel(fd), path.utf8.count < MemoryLayout.size(ofValue:addr.sun_path) else { return false }
        addr.sun_family = sa_family_t(AF_UNIX)
        addr.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        withUnsafeMutableBytes(of:&addr.sun_path) { $0.copyBytes(from:Array(path.utf8)+[0]) }
        let connected = withUnsafePointer(to:&addr) { ptr in
            ptr.withMemoryRebound(to:sockaddr.self,capacity:1) { Darwin.connect(fd,$0,socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard connected == 0, let pid = signedPeer(fd,bundle:"com.ethansk.VoiceInkPlusPlus") else { return false }
        let box = region.box
        // A revision has a tagged, longer header. A legacy reader rejects
        // it before authorising any pixels. Initial shots remain compatible.
        let fields = [region.start,region.end,box.minX,box.minY,box.width,box.height]
        let values = region.replacing.map { [-2.0,$0] + fields } ?? fields
        func write(_ data: Data) -> Bool {
            data.withUnsafeBytes { bytes in
                guard let base = bytes.baseAddress else { return false }
                var offset = 0
                while offset < bytes.count && deadline.active {
                    let n = send(fd,base.advanced(by:offset),bytes.count-offset,0)
                    guard n > 0 else { return false }
                    offset += n
                }
                return offset == bytes.count
            }
        }
        var answer: UInt8 = 0
        guard write(values.withUnsafeBytes {Data($0)}), recv(fd,&answer,1,0) == 1, answer == 1 else { return false }
        let valid = {
            var byte: UInt8 = 0
            return deadline.active && recv(fd,&byte,1,MSG_PEEK | MSG_DONTWAIT) < 0 && errno == EAGAIN
        }
        guard valid(), let image = try? await WandScreenRegion.image(box,excluding:[],showsCursor:false,
            deadline:deadline,recordingPeer:pid,stillRecording:valid), valid() else { return false }
        let data = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else { return false }
        CGImageDestinationAddImage(destination,image,nil)
        guard CGImageDestinationFinalize(destination), data.length <= 32*1024*1024, valid() else { return false }
        var size = UInt32(data.length).bigEndian
        return write(withUnsafeBytes(of:&size) { Data($0) }) && write(data as Data)
            && recv(fd,&answer,1,0) == 1 && answer == 2
    }
}

final class WandCircling {
    // Called on the input lane. A single drain consumes a bounded batch, never
    // a queue of recognition or screenshot jobs behind the actual pointer.
    private let worker = DispatchQueue(label:"wand.circling",qos:.userInitiated)
    private let lock = NSLock()
    private var epoch: UInt = 0, draining = false
    private var pending: [WandSubjectLoops.Sample] = []
    private var live: WandShotDeadline?
    private var active = false, version = 0
    private var detector = WandSubjectLoops(), generation: UInt = 0
    func configure(enabled: Bool, version: Int) {
        // The input lane owns active and cancels any old half gesture
        // before the worker can see samples for a different version.
        guard version != self.version || (!enabled && active) else { return }
        active = false
        lock.lock()
        self.version = version
        epoch &+= 1; pending.removeAll(keepingCapacity:true)
        let shot = live; lock.unlock()
        _ = shot?.close(false)
    }
    // Only the input lane reads this. V1 and V2 retain the original
    // exclusion for all HUD sessions, including ordinary pointer travel.
    var acceptsHUDPointer: Bool { version == 0 || version == 3 }
    func cancel() { configure(enabled:false,version:version) }
    func post(_ p:CGPoint, at time:Double) {
        active = true
        lock.lock()
        if pending.count >= 128 { pending.removeAll(keepingCapacity:true); epoch &+= 1 }
        pending.append(.init(p:p,time:time))
        let wake = !draining
        draining = true; lock.unlock()
        if wake { worker.async { self.drain() } }
    }
    private func drain() {
        while true {
            lock.lock()
            if pending.isEmpty { draining = false; lock.unlock(); return }
            let points = pending, stamp = epoch, selected = version; pending = []; lock.unlock()
            if generation != stamp { detector = .init(version:selected); generation = stamp }
            for point in points {
                guard let region = detector.move(point.p,at:point.time) else { continue }
                let deadline = WandShotDeadline()
                lock.lock()
                let take = stamp == epoch && live == nil
                if take { live = deadline }
                lock.unlock()
                guard take else { detector.skipped(region); continue }
                Task.detached(priority:.userInitiated) {
                    let ok = await CircleDelivery.transfer(region,deadline:deadline)
                    self.finish(deadline,region:region,stamp:stamp,accepted:ok)
                }
                worker.asyncAfter(deadline:.now()+3) { self.finish(deadline,region:region,stamp:stamp,accepted:false) }
            }
        }
    }
    private func finish(_ shot:WandShotDeadline,region:WandSubjectLoops.Region,stamp:UInt,accepted:Bool) {
        lock.lock()
        guard live === shot else { lock.unlock(); return }
        let delivered = shot.close(accepted) && epoch == stamp
        live = nil
        lock.unlock()
        guard delivered else { return }
        worker.async {
            if self.generation == stamp { self.detector.confirmed(region) }
        }
        DispatchQueue.main.async {
            self.lock.lock()
            let current = self.epoch == stamp
            self.lock.unlock()
            if current { WandCircleFeedback.show(rect:region.box) }
        }
    }
}
