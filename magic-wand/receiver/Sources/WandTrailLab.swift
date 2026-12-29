import Foundation
import CoreGraphics

/// Ethan's “little test trail thing”. The header and native sampler use the
/// same catalogue. Nothing in here reads a real pointer or sets a preference.
/// Feed a point in the preview's coordinate space each frame, nil on exit.
/// Give every visible preview its own sampler; reset on hide or discontinuity.
struct WandTrailLab {
    private enum Look: String, CaseIterable {
        case mica
        case sounding
        case crease
        case taut
        case lattice
        case caustic
        case clockwork
        case shoal
        var name: String {
            switch self {
            case .mica: return "Mica"
            case .sounding: return "Sounding Lines"
            case .crease: return "Crease"
            case .taut: return "Taut"
            case .lattice: return "Crystal Lattice"
            case .caustic: return "Prism Caustic"
            case .clockwork: return "Clockwork"
            case .shoal: return "Shoal"
            }
        }
    }
    static let catalog = Look.allCases.map { ["id": $0.rawValue, "name": $0.name] }

    private struct Knot {
        let p: CGPoint, dx: CGFloat, dy: CGFloat, born: Double
        let speed: CGFloat, turn: CGFloat, id: Int
    }
    private struct Sample {
        let p: CGPoint, dx: CGFloat, dy: CGFloat
        let age: CGFloat, speed: CGFloat, turn: CGFloat, alpha: CGFloat
        let id: Int
        func at(_ along: CGFloat, _ across: CGFloat) -> CGPoint {
            CGPoint(x: p.x + dx * along - dy * across, y: p.y + dy * along + dx * across)
        }
    }

    private var look: Look?
    private var knots: [Knot] = []
    private var samples: [Sample] = []
    private var last: CGPoint?
    private var stamp = 0.0, origin = 0.0
    private var remainder: CGFloat = 0, speed: CGFloat = 0
    private var sequence = 0

    mutating func reset() {
        last = nil; look = nil; stamp = 0; origin = 0
        knots.removeAll(keepingCapacity: true)
        samples.removeAll(keepingCapacity: true)
        remainder = 0; speed = 0; sequence = 0
    }

    // One knot per seven points of actual travel, independent of display rate.
    // Retain the heading and speed at emission. A turn should never drag the
    // preceding stroke around with it. A jump starts a new path.
    private mutating func ingest(_ p: CGPoint, _ t: Double) {
        defer { last = p }
        guard let a = last else { remainder = 0; speed = 0; return }
        let x = p.x - a.x, y = p.y - a.y, d = hypot(x, y)
        guard d < 260 else { reset(); origin = t; return }
        let dt = max(0.001, t - stamp)
        speed += (min(1, d / (1100 * dt)) - speed) * (1 - exp(-dt * 24))
        guard d > 0.0001 else { return }
        let dx = x/d, dy = y/d
        var s = 7 - remainder
        while s <= d {
            let pos = CGPoint(x: a.x + dx * s, y: a.y + dy * s)
            let previous = knots.last
            let dot = (previous?.dx ?? dx) * dx + (previous?.dy ?? dy) * dy
            let cross = (previous?.dx ?? dx) * dy - (previous?.dy ?? dy) * dx
            let turn = min(1, max(0, (1 - dot) * 1.8)) * (cross < 0 ? -1 : 1)
            let birth = stamp + (t - stamp) * Double(s/d)
            knots.append(.init(p: pos, dx: dx, dy: dy, born: birth, speed: speed,
                               turn: turn, id: sequence))
            sequence &+= 1
            s += 7
        }
        remainder = max(0, min(7, d - (s - 7)))
        if knots.count > 56 { knots.removeFirst(knots.count - 56) }
    }

    /// Return true while there is still paint to age. Draw into a fresh
    /// frame or one already carrying the native brush, before presenting it.
    @discardableResult
    mutating func draw(id: String, point: CGPoint?, at time: Double,
                       in frame: inout WandLightStreams.Frame) -> Bool {
        guard let choice = Look(rawValue: id), time.isFinite else { reset(); return false }
        if choice != look || time < stamp || time - stamp > 0.25 {
            reset()
            origin = time
        }
        knots.removeAll { time - $0.born >= 0.70 }
        if let point, point.x.isFinite, point.y.isFinite, abs(point.x) < 1e6, abs(point.y) < 1e6 {
            if last == nil { knots.removeAll(keepingCapacity: true) }
            ingest(point, time)
        } else if last != nil { last = nil; speed = 0; remainder = 0 }
        look = choice
        stamp = time
        guard !knots.isEmpty else { return false }
        samples.removeAll(keepingCapacity: true)
        for k in knots {
            let age = max(0, min(1, CGFloat((time - k.born) / 0.70)))
            let clearance = last.map { hypot($0.x - k.p.x, $0.y - k.p.y) } ?? 30
            let alpha = (1 - age) * min(1, max(0, (clearance - 9) / 12))
            samples.append(.init(p:k.p, dx:k.dx, dy:k.dy, age:age, speed:k.speed,
                                 turn:k.turn, alpha:alpha, id:k.id))
        }
        let t = CGFloat(time - origin)
        // The preview uses the current palette. Its otherwise amber fourth
        // band is green, just as it is on the live HUD.
        frame.green = true
        frame.serial = 0
        frame.keepsEdge = false
        switch choice {
        case .mica: Self.mica(samples, t, &frame)
        case .sounding: Self.sounding(samples, t, &frame)
        case .crease: Self.crease(samples, t, &frame)
        case .taut: Self.taut(samples, t, &frame)
        case .lattice: Self.lattice(samples, t, &frame)
        case .caustic: Self.caustic(samples, t, &frame)
        case .clockwork: Self.clockwork(samples, t, &frame)
        case .shoal: Self.shoal(samples, t, &frame)
        }
        return true
    }

    // The standard Frame batches by colour. Winding matches addEllipse, so
    // crossings add light rather than punching transparent slits through it.
    private static func face(_ points: [CGPoint], _ band: Int, _ frame: WandLightStreams.Frame) {
        guard let start = points.first, var prev = points.last, points.count > 2 else { return }
        var twice: CGFloat = 0
        for p in points { twice += prev.x * p.y - prev.y * p.x; prev = p }
        let body = frame.tube(band).body
        body.move(to: start)
        if twice < 0 {
            for i in stride(from: points.count-1, to: 0, by: -1) { body.addLine(to: points[i]) }
        } else {
            for i in 1..<points.count { body.addLine(to: points[i]) }
        }
        body.closeSubpath()
    }

    private static func line(_ a: CGPoint, _ b: CGPoint, _ radius: CGFloat, _ band: Int,
                             _ frame: WandLightStreams.Frame, core: Bool = false) {
        let x = b.x - a.x, y = b.y - a.y, d = hypot(x, y)
        guard d > 0.01, radius > 0.03 else { return }
        let nx = y * radius / d, ny = -x * radius / d
        func blade(_ path: CGMutablePath, _ m: CGFloat) {
            let dx = nx * m, dy = ny * m
            path.move(to: CGPoint(x:a.x+dx, y:a.y+dy))
            path.addLine(to: CGPoint(x:b.x+dx*0.55, y:b.y+dy*0.55))
            path.addLine(to: CGPoint(x:b.x-dx*0.55, y:b.y-dy*0.55))
            path.addLine(to: CGPoint(x:a.x-dx, y:a.y-dy))
            path.closeSubpath()
        }
        let tube = frame.tube(band)
        blade(tube.edge, 2.5); blade(tube.body, 1)
        if core { blade(tube.core, 0.38) }
    }

    private static func dot(_ p: CGPoint, _ radius: CGFloat, _ band: Int, _ frame: WandLightStreams.Frame) {
        guard radius > 0.05 else { return }
        let tube = frame.tube(band)
        tube.body.addEllipse(in: CGRect(x:p.x-radius, y:p.y-radius, width:2*radius, height:2*radius))
        let r = radius*2.3
        tube.edge.addEllipse(in: CGRect(x:p.x-r, y:p.y-r, width:2*r, height:2*r))
    }
}

private extension WandTrailLab {
    // A moving cut in mica leaves little tilting mirrors. When the
    // engraver changes direction, the chips carry on past that corner.
    private static func mica(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        for s in samples where s.alpha > 0.05 {
            let angle = CGFloat(s.id) * 2.39996
            let turn = abs(s.turn)
            let e = s.speed * (1 - s.age)
            let spin = sin(angle + s.age * 9)
            let projection = 1 - exp(-6 * s.age)
            let kick = (turn > 0.12 ? (s.turn < 0 ? 1 : -1) : cos(angle)) * (3 + 10 * e + 16 * turn)
            let x = projection * (11 * turn + 3 * spin)
            let y = projection * kick + s.age * 8
            let r = s.alpha * (2.8 + 2.8 * e + 2.4 * turn)
            let l = s.at(x-r, y), f = s.at(x + 1.15 * r, y + r * 0.11)
            let h = r * (0.23 + 0.77 * abs(spin))
            face([l, s.at(x-r*0.3, y-h), f], spin > 0 ? 1 : 2, frame)
            face([l, s.at(x+r*0.3, y+0.65*h), f], spin > 0 ? 0 : 5, frame)
            if abs(spin) < 0.3 || turn > 0.5 {
                line(l, f, 0.65 * s.alpha, 6, frame, core: true)
                if frame.glows.count < 3 && s.id.isMultiple(of: 3) {
                    frame.glows.append((s.at(x, y), r * 4.1, s.alpha * 0.64, 6))
                }
            }
        }
    }

    // Sounding lines. Each wavefront travels across the wake rather than
    // along its centre. The inside of a bend gathers into a sharp cusp.
    private static func sounding(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        for s in samples where s.id.isMultiple(of: 2) && s.alpha > 0.05 {
            let phase = CGFloat(s.id) * 0.22 - time * 5.8
            let beat = sin(phase) * cos(phase * 0.44)
            let length = s.alpha * (5 + 17 * s.speed + 4 * beat)
            let ridge = s.at((3 + 4 * s.speed) * s.alpha, length * (0.62 * beat + 0.36 * s.turn))
            for side: CGFloat in [-1, 1] {
                let toe = s.at(-3 * s.alpha, length * side)
                let knee = s.at(-s.alpha, length * (0.68 * side + 0.12 * beat))
                let band = side * beat > 0 ? 3 : 0
                line(ridge, knee, 0.9 * s.alpha, band, frame, core: side * beat > 0.3)
                line(knee, toe, 0.53 * s.alpha, 1, frame)
            }
            if abs(beat) > 0.58 { dot(ridge, 1.25 * s.alpha, 6, frame) }
        }
    }
}

private extension WandTrailLab {
    // Crease: one continuous folded plane. A two-faced ribbon (cyan left, violet right)
    // banks onto one face at corners. Face choice is local to each knot, so no run flips
    // colour when an old fold expires. Each edge stays anchored to a seven-point knot.
    // A pause gathers it shut like a fan. Keep both sides joined even in slow motion.
    private static func crease(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        let rest: CGFloat = max(0, ((samples.last?.age ?? 0) - 0.12) / 0.88)
        let edge: (Sample, CGFloat, CGFloat) -> CGPoint = { s, lean, side in
            let flip: CGFloat = ((s.id >> 1) & 1) == 0 ? 1 : -1
            let wave: CGFloat = 1 + 0.1 * sin(time * 2.6 + CGFloat(s.id) * 0.55)
            let half: CGFloat = (3 + 6 * s.speed) * s.alpha * (1 - 0.6 * rest) * wave
            let bank: CGFloat = max(0.12, 1 + side * 0.88 * lean)
            return s.at(0, flip * 3 * rest * s.alpha + side * half * bank)
        }
        var newer: (s: Sample, bend: CGFloat)? = nil
        for s in samples.reversed() {
            guard s.alpha >= 0.05 else { newer = nil; continue }
            let bend = s.turn
            let mid: CGPoint = edge(s, bend, 0)
            if let n = newer {
                let far: CGPoint = edge(n.s, n.bend, 0)
                face([mid, edge(s, bend, 1), edge(n.s, n.bend, 1), far], 0, frame)
                face([mid, far, edge(n.s, n.bend, -1), edge(s, bend, -1)], 2, frame)
            }
            let fold: CGFloat = abs(bend)
            if fold > 0.4 && s.id.isMultiple(of: 2) {
                let band: Int = bend > 0 ? 0 : 2
                line(edge(s, bend, 1), edge(s, bend, -1), (0.4 + fold) * s.alpha, 1, frame, core: true)
                if frame.glows.count < 3 { frame.glows.append((mid, 16 * fold * s.alpha, 0.4 * fold * s.alpha, band)) }
            }
            newer = (s, bend)
        }
    }

    // Taut: a gold stitched thread. Stitch length follows speed and corners tie amber knots.
    // On a pause it pulls straight only between adjacent pins (a corner or every sixth knot
    // id), so no chord spans more than 42pt or cuts toward the pointer, then hums and fades.
    // The 0.12 age dead zone stops slow movement twitching. About 55 stitches plus knots.
    private static func taut(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        let rest: CGFloat = samples.last?.age ?? 0
        let pull: CGFloat = min(1, max(0, (rest - 0.12) * 4))
        let ring: CGFloat = 2.4 * pull * (1 - rest) * sin(time * 38)
        var start: Int = -1
        for i in samples.indices {
            let s = samples[i]
            guard s.alpha >= 0.05 else { start = -1; continue }
            guard start >= 0 else { start = i; continue }
            let last: Bool = i == samples.count - 1 || samples[i + 1].alpha < 0.05
            let knot: CGFloat = abs(s.turn)
            guard knot >= 0.4 || s.id % 6 == 0 || i - start >= 6 || last else { continue }
            let a = samples[start]
            var from: CGPoint = a.p
            for j in (start + 1)...i {
                let m = samples[j]
                let t: CGFloat = CGFloat(j - start) / CGFloat(i - start)
                let hum: CGPoint = m.at(0, ring * sin(t * .pi) * m.alpha)
                let to = CGPoint(x: hum.x + (a.p.x + (s.p.x - a.p.x) * t - m.p.x) * pull,
                                 y: hum.y + (a.p.y + (s.p.y - a.p.y) * t - m.p.y) * pull)
                let f: CGFloat = min(1, 0.4 + 0.6 * m.speed + pull)
                let tip = CGPoint(x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f)
                line(from, tip, 1.2 * m.alpha, 6, frame, core: pull > 0.6)
                from = to
            }
            if knot >= 0.4 {
                dot(s.p, (1.5 + 2 * knot) * s.alpha, 5, frame)
                if pull > 0.2, frame.glows.count < 3 { frame.glows.append((s.p, 12 * s.alpha, 0.35 * pull * s.alpha, 6)) }
            } else if pull > 0.1 {
                dot(s.p, 1.3 * pull * s.alpha, 6, frame)
            }
            start = i
        }
    }
}

private extension WandTrailLab {
    // Shards lock into place from alternating sides. The heading quantizes
    // only the crystals, never the path or actual pointer.
    private static func lattice(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        guard samples.count >= 2 else { return }
        let hex: CGFloat = CGFloat.pi / 3.0
        var fractures: Int = 0
        for i in 1..<samples.count {
            let a: Sample = samples[i - 1], b: Sample = samples[i]
            let dx: CGFloat = b.p.x - a.p.x, dy: CGFloat = b.p.y - a.p.y
            guard b.id == a.id + 1, a.alpha >= 0.05, b.alpha >= 0.05, dx * dx + dy * dy > 0.01 else { continue }
            let al: CGFloat = min(a.alpha, b.alpha), tm: CGFloat = abs(b.turn)
            let q: CGFloat = (atan2(dy, dx) / hex).rounded() * hex
            let ux: CGFloat = cos(q), uy: CGFloat = sin(q), vx: CGFloat = cos(q + hex), vy: CGFloat = sin(q + hex)
            line(a.p, b.p, (0.9 + 1.1 * b.speed) * al, tm > 0.42 ? 6 : (b.speed > 0.55 ? 0 : 1), frame, core: tm > 0.35 || b.speed > 0.65)
            if (b.id & 1) == 0 {
                let s: CGFloat = ((b.id >> 1) & 1) == 0 ? 1.0 : -1.0
                let dr: CGFloat = max(0.0, 1.0 - b.age * 4.0) * (4.0 + 9.0 * b.speed) * b.alpha * s
                let len: CGFloat = (7.0 + 5.0 * b.speed) * b.alpha, wid: CGFloat = (6.5 + 3.5 * tm) * b.alpha * s
                let p0 = CGPoint(x: b.p.x + vx * dr, y: b.p.y + vy * dr)
                face([p0, CGPoint(x: p0.x - ux * len, y: p0.y - uy * len), CGPoint(x: p0.x + vx * wid, y: p0.y + vy * wid)], tm > 0.45 ? 5 : (s > 0.0 ? 0 : 1), frame)
            }
            if tm > 0.36 && fractures < 10 {
                let r: CGFloat = (6.5 + 9.0 * tm) * b.alpha * (b.turn >= 0.0 ? 1.0 : -1.0)
                let tip = CGPoint(x: b.p.x + vx * r, y: b.p.y + vy * r)
                line(b.p, tip, (0.7 + 0.7 * tm) * b.alpha, 6, frame, core: true)
                dot(tip, (1.1 + 0.9 * tm) * b.alpha, 0, frame)
                if fractures < 2 { frame.glows.append((tip, 14.0 * b.alpha, 0.45 * b.alpha, 6)) }
                fractures += 1
            }
        }
        if let h: Sample = samples.last(where: { $0.alpha >= 0.08 }), h.speed < 0.22, frame.glows.count < 3 {
            let c: CGFloat = (1.0 - h.speed / 0.22) * h.alpha, r: CGFloat = 11.0 * c * (0.9 + 0.1 * sin(time * 4.0))
            face([h.at(-r, 0.0), h.at(-r * 0.5, r * 0.866), h.at(-r * 0.5, -r * 0.866)], 0, frame)
            dot(h.at(-r, 0.0), 1.6 * c, 6, frame)
            frame.glows.append((h.at(-r, 0.0), 15.0 * c, 0.45 * c, 0))
        }
    }

    // A single white beam disperses at bends. As the turn ages, the rays
    // settle into one line well before reaching the end of the trail.
    private static func caustic(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        guard samples.count >= 2 else { return }
        var glows: Int = 0
        // The turn is proportional to 1 - cos(angle). Take its square root
        // so a gentle continuous bow already throws a little spectrum.
        var angle: CGFloat = 0, spread: CGFloat = 0
        for i in 1..<samples.count {
            let a: Sample = samples[i - 1], b: Sample = samples[i]
            guard b.id == a.id + 1, a.alpha >= 0.05, b.alpha >= 0.05 else {
                angle = 0; spread = 0
                continue
            }
            let al = min(a.alpha, b.alpha)
            let turn = sqrt(abs(b.turn)) * (b.turn < 0 ? -1 : 1)
            angle = min(1, max(-1, angle * 0.68 + turn * 1.6))
            let da = spread
            let db = angle * (0.45 + 0.55 * b.speed) * 17 * b.alpha * b.alpha
            spread = db
            let sp: CGFloat = max(abs(da), abs(db))
            if sp < 1.4 {
                line(a.p, b.p, (1.05 + 0.7 * b.speed) * al, 0, frame, core: true)
            } else {
                let split: CGFloat = min(1.0, (sp - 1.4) / 7.5), rw: CGFloat = (0.65 + 0.9 * split) * al
                line(a.at(0.0, da), b.at(0.0, db), rw, split > 0.55 ? 4 : 5, frame, core: false)
                line(a.at(0.0, -da * 0.85), b.at(0.0, -db * 0.85), rw, split > 0.55 ? 2 : 0, frame, core: false)
                if split < 0.65 && b.id.isMultiple(of: 2) {
                    line(a.at(0.0, da * 0.18), b.at(0.0, db * 0.18), (1.05 + 0.7 * b.speed) * (1.0 - 0.55 * split) * al, 6, frame, core: true)
                } else if split >= 0.65 && b.id.isMultiple(of: 2) {
                    line(a.at(0.0, da * 0.22), b.at(0.0, -db * 0.18), 0.72 * al, (b.id & 2) == 0 ? 6 : 3, frame, core: true)
                }
                if split > 0.82 && glows < 2 && frame.glows.count < 3 && (abs(b.id) % 5) == 0 {
                    frame.glows.append((b.at(0.0, db * 0.4), 16.0 * al, 0.42 * al, 5))
                    glows += 1
                }
            }
        }
        if let h: Sample = samples.last(where: { $0.alpha >= 0.08 }), h.speed < 0.20, frame.glows.count < 3 {
            let c: CGFloat = (1.0 - h.speed / 0.20) * h.alpha
            let r: CGFloat = (11.0 - 4.0 * c) * h.alpha, w: CGFloat = 5.5 * c * (0.9 + 0.1 * cos(time * 5.0))
            line(h.at(-r, -w), h.at(-r - w * 0.5, 0.0), 0.9 * c, 0, frame, core: true)
            line(h.at(-r, w), h.at(-r - w * 0.5, 0.0), 0.9 * c, 6, frame, core: true)
            frame.glows.append((h.at(-r * 0.6, 0.0), 15.0 * c, 0.48 * c, 0))
        }
    }
}

private extension WandTrailLab {
    /// Clockwork. Wheels mesh along the stroke and step one tooth at a time, each a moment after
    /// the wheel before it. A sharp corner knocks its wheel loose, and it drops out spinning.
    /// Slow aiming leaves only small ones. — Claude Opus 5.6
    private static func clockwork(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        guard let tip: CGPoint = samples.last?.p else { return }
        // At walking speed a 35 pt gear pitch can outlast the entire
        // stroke. Keep its axle pins visible between the large gears.
        for s in samples where s.alpha >= 0.05 && s.speed < 0.22 {
            let r = 1.5 * s.alpha * (1 - s.speed / 0.22)
            dot(s.p, r, s.id.isMultiple(of: 2) ? 5 : 6, frame)
        }
        var glows: Int = 0
        for (i, s) in samples.enumerated() where s.id % 5 == 0 && s.alpha >= 0.05 {
            let k: Int = (s.id / 5) & 3, big: Bool = k % 2 == 0, teeth: Int = big ? 9 : 6
            let pitch: CGFloat = 2 * CGFloat.pi / CGFloat(teeth), way: CGFloat = big ? 1 : -1
            // Each wheel answers for the corners between it and the next one.
            let ahead: ArraySlice<Sample> = samples[i...min(samples.count - 1, i + 4)]
            let hit: Sample = ahead.max(by: { abs($0.turn) < abs($1.turn) }) ?? s
            let loose: CGFloat = min(1, max(0, (abs(hit.turn) - 0.4) / 0.3))
            let c: CGPoint = CGPoint(x: s.p.x, y: s.p.y + loose * min(18, 40 * hit.age * hit.age))
            let size: CGFloat = min(1, 1.8 * s.alpha) * min(1, 0.4 + 1.5 * s.speed)
            let room: CGFloat = hypot(c.x - tip.x, c.y - tip.y) - 12
            let outer: CGFloat = min((big ? 23.5 : 16.5) * size, room)
            guard outer > 2.5 else { continue }
            let beat: CGFloat = 7 * time - 1.5 * s.age, snap: CGFloat = min(1, 2.5 * (beat - floor(beat)))
            let ticks: CGFloat = floor(beat) + snap * snap * (3 - 2 * snap)
            let next: CGPoint = s.at(1, 0)
            let heading: CGFloat = atan2(next.y - s.p.y, next.x - s.p.x)
            // Half a tooth on every second pair, so teeth meet gaps all the way along.
            let mesh: CGFloat = k == 1 || k == 2 ? 0.5 : 0
            let turned: CGFloat = heading + way * (ticks + mesh) * pitch + 9 * loose * hit.age
            func rim(_ angle: CGFloat, _ out: CGFloat) -> CGPoint {
                CGPoint(x: c.x + cos(angle) * out * outer, y: c.y + sin(angle) * out * outer)
            }
            let a: CGFloat = 0.46 * pitch, b: CGFloat = 0.1 * pitch
            for j in 0..<teeth {
                let t: CGFloat = turned + CGFloat(j) * pitch
                face([rim(t - a, 0.55), rim(t - b, 1), rim(t + b, 1), rim(t + a, 0.55)], big ? 6 : 1, frame)
                if big && j % 3 == 0 { line(c, rim(t, 0.6), 0.05 * outer, 5, frame) }
            }
            dot(c, 0.11 * outer, 4, frame)
            if loose > 0.5 && glows < 3 && frame.glows.count < 3 { frame.glows.append((c, outer, 0.5 * s.alpha, 6)); glows += 1 }
        }
    }
    /// Shoal. Small fish keep company with the stroke, packed at speed and loose when he slows.
    /// A corner startles the ones behind it. The fright runs back through them, they burst apart
    /// with a flash of their sides, then close up again. — Claude Opus 5.6
    private static func shoal(_ samples: [Sample], _ time: CGFloat, _ frame: inout WandLightStreams.Frame) {
        guard let tip: CGPoint = samples.last?.p else { return }
        for (i, s) in samples.enumerated() where s.alpha >= 0.05 {
            let n: CGFloat = CGFloat(s.id), depth: CGFloat = 0.754878 * n - floor(0.754878 * n)
            let lane: CGFloat = 2 * (0.618034 * n - floor(0.618034 * n)) - 1, side: CGFloat = lane < 0 ? -1 : 1
            var fright: CGFloat = 0
            for j in 0...6 where i + j < samples.count {
                let corner: Sample = samples[i + j], far: CGFloat = CGFloat(j)
                let since: CGFloat = max(0, corner.age - 0.03 * far) / 0.16
                let start: CGFloat = min(1, 2 * max(0, abs(corner.turn) - 0.25)) * (1 - far / 7)
                fright = max(fright, start * since * exp(1 - since))
            }
            let drift: CGFloat = 3 * time + 1.7 * n, along: CGFloat = 4 * sin(2.3 * time + 2.4 * n)
            let spread: CGFloat = (5 + 13 * (1 - s.speed)) * (0.6 + 0.6 * s.age)
            let swim: CGFloat = (lane + 0.3 * sin(drift)) * spread + 19 * side * fright
            let across: CGFloat = min(31, max(-31, swim))
            let yaw: CGFloat = 0.3 * cos(drift) + 0.8 * side * fright
            let ahead: CGFloat = cos(yaw), out: CGFloat = sin(yaw), home: CGPoint = s.at(along, across)
            let room: CGFloat = (hypot(home.x - tip.x, home.y - tip.y) - 12) / 8.5
            let z: CGFloat = min(min(1, 1.7 * s.alpha) * (0.7 + 0.5 * depth), room)
            guard z > 0.15 else { continue }
            func fish(_ f: CGFloat, _ l: CGFloat) -> CGPoint {
                s.at(along + z * (f * ahead - l * out), across + z * (f * out + l * ahead))
            }
            let flick: CGFloat = (0.8 + 1.4 * s.speed) * sin(17 * time + 2.1 * n)
            let band: Int = depth > 0.5 ? 0 : 2
            face([fish(5.5, 0), fish(1, 1.8), fish(-4, 0), fish(1, -1.8)], band, frame)
            face([fish(-3.2, 0), fish(-7, flick + 1.9), fish(-7, flick - 1.9)], band, frame)
            // Their sides catch the light as they bolt.
            if fright > 0.25 && s.id % 2 == 0 {
                line(fish(-2.5, 0), fish(4, 0), 0.9 * z * fright, 0, frame, core: true)
            }
        }
    }
}
