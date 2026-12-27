import CoreGraphics
import Foundation

// The blue "wind and tornadoes" and green "nature portal" are drawings on
// the trail's six existing ink paths. One cast has a geography, a prevailing
// wind and a cast of animals. Sample by identity so dropping frames, crossing
// a screen or reducing detail cannot reroll any of them. — GPT-6.3 Astra
private extension WandSpellCanvas {
    func sample(_ index: Int) -> CGFloat {
        // The shared cast sequence advances by a fixed odd increment.
        // Mix the channel separately so advancing a cast cannot just shift it.
        var x = UInt32(truncatingIfNeeded: seed) ^ (UInt32(truncatingIfNeeded: index) &* 0x85ebca6b)
        x = (x ^ (x >> 16)) &* 0x7feb352d
        x = (x ^ (x >> 15)) &* 0x846ca68b
        return CGFloat((x ^ (x >> 16)) >> 8) / 16777216
    }
    var bearing: CGFloat {
        guard let first = thread.first else { return turn * sample(3) }
        return atan2(first.y, first.x) + turn * sample(3)
    }
    var release: CGFloat { intensity * sin(.pi * pow(ending, 0.72)) }
    var detail: CGFloat { min(1.6, max(0.48, minor / 86)) }
    func polar(_ angle: CGFloat, _ radius: CGFloat) -> CGPoint {
        point(cos(angle) * radius, sin(angle) * radius)
    }
    func clear(_ p: CGPoint, radius: CGFloat) -> CGFloat {
        ramp(hypot(pointer.x - p.x, pointer.y - p.y), radius + 7, radius + 25)
    }
}

private let turn = CGFloat.pi * 2
private func ramp(_ x: CGFloat, _ a: CGFloat, _ b: CGFloat) -> CGFloat {
    let u = max(0, min(1, (x - a) / (b - a)))
    return u * u * (3 - 2 * u)
}
private func cycle(_ x: CGFloat) -> CGFloat { x - floor(x) }

private extension CGPoint {
    func offset(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: self.x + x, y: self.y + y) }
    func radial(_ a: CGFloat, _ r: CGFloat) -> CGPoint { offset(r * cos(a), r * sin(a)) }
    func toward(_ p: CGPoint, _ u: CGFloat) -> CGPoint { offset((p.x - x) * u, (p.y - y) * u) }
}

// A small local coordinate system keeps animals anatomically proportioned
// even when the water underneath fits a very narrow ellipse. — GPT-6.3 Astra
private struct Pose {
    let origin: CGPoint
    let x, y: CGFloat
    init(_ at: CGPoint, _ heading: CGFloat, _ scale: CGFloat) {
        origin = at
        x = cos(heading) * scale
        y = sin(heading) * scale
    }
    func at(_ along: CGFloat, _ across: CGFloat) -> CGPoint {
        origin.offset(x * along - y * across, y * along + x * across)
    }
}

private extension CGMutablePath {
    func bead(_ p: CGPoint, _ radius: CGFloat) {
        guard radius > 0.095 else { return }
        addEllipse(in: CGRect(x: p.x - radius, y: p.y - radius, width: 2 * radius, height: 2 * radius))
    }

    // Two quadratic curves wind like Core Graphics ellipses. Bend moves the
    // spine sideways, width is the half-width at its broadest. — GPT-6.3 Astra
    func blade(_ a: CGPoint, _ b: CGPoint, _ width: CGFloat, _ bend: CGFloat = 0) {
        guard width > 0.07 else { return }
        let dx = b.x - a.x, dy = b.y - a.y, k = 2 / max(0.1, hypot(dx, dy))
        let mid = a.toward(b, 0.5)
        move(to: a)
        addQuadCurve(to: b, control: mid.offset(-dy * k * (bend - width), dx * k * (bend - width)))
        addQuadCurve(to: a, control: mid.offset(-dy * k * (bend + width), dx * k * (bend + width)))
        closeSubpath()
    }

    func shard(_ a: CGPoint, _ b: CGPoint, _ width: CGFloat) {
        guard width > 0.07 else { return }
        let dx = b.x - a.x, dy = b.y - a.y, k = width / max(0.1, hypot(dx, dy))
        move(to: a.offset(dy * k, -dx * k))
        addLine(to: b.offset(dy * k * 0.56, -dx * k * 0.56))
        addLine(to: b.offset(-dy * k * 0.56, dx * k * 0.56))
        addLine(to: a.offset(-dy * k, dx * k))
        closeSubpath()
    }
}

enum WandStormSpell {
    static func draw(_ c: WandSpellCanvas) {
        guard c.progress > 0, c.minor > 0, c.ending < 1 else { return }
        let passage = WandSpellPassage(c)
        let p = passage?.opening ?? c.progress, scale = c.detail, strength = c.intensity
        let weather = 1 - (passage?.presence ?? 0)
        if let passage { transform(c, passage) }
        let wind = c.direction * (c.time * (1.3 + c.sample(2)) + p * 0.38 + c.ending * 3)
        let bearing = c.bearing, gust = ramp(p, 0, 1.6) * weather, burst = c.release
        let season = 14 + 6 * c.sample(1)
        let age = cycle(p / season)
        let gather = ramp(age, 0.045, 0.27), lift = ramp(age, 0.60, 0.84)
        let depth = gather * (1 - lift) * (1 - ramp(c.ending, 0.03, 0.68)) * weather
        let eye = ramp(age, 0.49, 0.8) * (1 - ramp(age, 0.88, 1))
        let front = Int(p / season) &* 43
        let funnels = c.simple ? 1 : 1 + Int(2.5 * c.sample(front + 6))
        let count = weather > 0 ? (c.simple ? 5 : 10 + Int(4 * c.sample(9))) : 0

        // The opening squall bends into a horizontal cloud deck. Looking
        // down its throat later reveals a rotating hurricane with a clear eye.
        for i in 0..<count {
            let f = CGFloat(i) / CGFloat(count)
            let a = bearing + wind * (1 - 0.37 * f) + f * 2.4 * turn
            let r = (0.18 + f * 0.59) * (0.4 + 0.6 * gust) + burst * 0.14
            let spread = 0.36 + 0.39 * c.sample(20 + i) + 0.33 * eye
            let head = c.polar(a, r), tail = c.polar(a - c.direction * spread * 2, r * (1 - 0.51 * eye))
            let width = scale * (0.56 + 1.15 * f + 2.7 * eye) * gust * (1 - depth * 0.6)
            let plume = i % 3 == 0 ? c.light : c.heat
            plume.blade(tail, head, width, -c.direction * r * c.minor * spread * spread * 0.52)
            if !c.simple {
                let dust = c.polar(a + 0.23, r + 0.03 * sin(a * 4))
                c.glint.shard(dust, dust.radial(a + wind, scale * (1.3 + 5 * f)), min(0.35 * scale, width * 0.55))
            }
        }
        if depth > 0.005 {
            let drop = ramp(age, 0.19, 0.53)
            for i in 0..<funnels {
                let salt = front + 300 + i * 31
                let slot = CGFloat(i) - CGFloat(funnels - 1) * 0.5
                let x = slot * 0.39 + 0.075 * sin(wind + CGFloat(i))
                let lean = (c.sample(salt + 1) - 0.5) * 0.43
                let size = (i == 0 ? 1 : 0.63 + 0.25 * c.sample(salt + 2)) * depth
                let reach = size * (0.32 + 0.63 * drop) * c.minor
                let mouth = size * c.minor * (0.30 + c.sample(salt + 3) * 0.26) / sqrt(CGFloat(funnels))
                let foot = c.point(x, -0.36 * size).offset(-lean * reach, reach)
                funnel(c, foot: foot, height: reach, mouth: mouth, lean: lean,
                       wind: wind + CGFloat(i), salt: salt, drop: drop)
            }
            if !c.simple {
                for i in 0..<12 {
                    let x = c.sample(80 + i) * 1.02 - 0.51
                    let t = cycle((c.time + c.ending) * (1.2 + c.sample(65 + i)) + c.sample(30 + i))
                    let y = -0.3 + 0.79 * t
                    c.pearl.shard(c.point(x, y), c.point(x - 0.042 * c.direction, y + 0.095),
                                  scale * 0.78 * depth * sin(.pi * t))
                }
            }
        }
        let power = ramp(p, 1.6, 4.2) * (0.5 + 0.5 * strength) * weather
        if power > 0 {
            let beat = c.time * (0.85 + 0.6 * c.sample(4)) + p * 0.13
            let flash = pow(max(0, 1 - cycle(beat) * 2.6), 2)
            let origin = c.point(0, -0.32 * depth)
            let angle = (c.sample(Int(beat) + 103) < 0.5 ? 0.7 : 2.44) + 0.45 * sin(floor(beat))
            bolt(c, origin, c.polar(angle, 0.73), 139 + Int(beat), scale * power * flash * 2.3 * (1 - c.ending))
        }
        if burst > 0.01 {
            // Two return strokes follow the original rim as the funnel
            // unravels. Their forks go dark before the wind dies.
            for i in 0..<2 {
                let a = bearing + CGFloat(i) * (2.25 + c.sample(29))
                let root = c.thread.isEmpty ? c.polar(a, 0.48) : c.map(c.thread[i * c.thread.count / 2])
                let tip = c.polar(a, 0.68 + 0.23 * burst)
                let w = scale * burst * c.clear(tip, radius: 12) * (1 - ramp(c.ending, 0.4, 0.69))
                bolt(c, root.toward(c.point(0, 0), 0.68), tip, 214 + i * 17, w * (i == 0 ? 3 : 1.7))
            }
        }
    }

    private static func transform(_ c: WandSpellCanvas, _ s: WandSpellPassage) {
        let t = c.direction * c.time, eye = s.actor
        let glass = ramp(s.stage, 1.6, 3.1), invert = ramp(s.stage, 3.5, 5)
        s.landscape(c) { bank, key, size in
            let angle = c.bearing + CGFloat(key & 15) * turn / 16
            let sign: CGFloat = key & 16 == 0 ? -1 : 1
            let spin = t * (0.57 + 0.1 * sign) + angle
            let bend = (0.12 + 0.055 * sin(spin)) * sign * size
            let knee = bank.toward(eye, 0.44).radial(spin, bend)
            let weight = size * 0.015
            c.pearl.blade(bank, eye, weight * 2, bend)
            // The warm air currents solidify. Fissures in the old ice
            // become fixed lightning conductors for the migrating eye.
            c.light.shard(bank, knee, weight * glass)
            c.glint.shard(knee, eye, weight * glass * 0.68)
            for i in 0..<(c.simple ? 2 : 3) {
                let a = spin + CGFloat(i) * turn / 3
                let tip = bank.radial(a, 0.115 * size)
                c.heat.blade(bank, tip, weight * 1.4, -weight * sign * 2)
                c.glint.shard(tip, bank, weight * 0.49 * glass)
            }
            // At the far end of the story each grounding island has
            // become an entire storm, complete with its own moving moon.
            let moon = ramp(s.stage, 5.2, 7) * size
            if moon > 1 {
                c.dark.bead(bank, 0.05 * moon)
                c.glint.bead(bank.radial(spin * 3, 0.046 * moon), 0.018 * moon)
            }
        }
        s.perform { form, key, r, act in
            let sign: CGFloat = key & 32 == 0 ? -1 : 1
            let clock = t * sign + turn * c.sample(8000 + key)
            let a = s.heading + 0.33 * sin(clock) + invert * sin(clock * 0.66) * 1.88
            let pose = Pose(eye, a, r)
            let n = c.simple ? 4 : 6 + key % 3
            let crest = sin(.pi * act)
            switch form {
            case 0: // Ice spears growing inwards seal the hurricane eye.
                for i in 0..<n {
                    let b = a + CGFloat(i) * turn / CGFloat(n) + 0.6 * clock
                    let root = eye.radial(b, r * 0.96)
                    let tooth = eye.radial(b + 0.45, r * (0.71 - 0.68 * act))
                    c.pearl.blade(root, eye.radial(b + 1, r), 0.14 * r, -0.06 * r)
                    c.light.shard(root, tooth, r * (0.065 + 0.08 * act))
                    c.glint.shard(root.radial(b + 1.5, 0.072 * r), tooth, 0.019 * r)
                }
            case 1: // A branching strike prises the shell apart.
                for side: CGFloat in [-1, 1] {
                    let gap = side * (0.09 + 0.60 * act)
                    c.heat.blade(pose.at(-0.92, gap), pose.at(0.92, gap), 0.19 * r, side * 0.16 * r)
                    var start = eye
                    for i in 1...4 {
                        let x = side * CGFloat(i) * 0.28
                        let y: CGFloat = i % 2 == 0 ? 0.18 : -0.20
                        let end = pose.at(x, y * side + 0.08 * cos(5 * clock + x))
                        c.light.shard(start, end, r * 0.089)
                        c.glint.shard(start, end, r * 0.034)
                        if i == 2 { c.glint.shard(end, pose.at(x + 0.12, gap), r * 0.024) }
                        start = end
                    }
                }
            case 2: // The loose ice becomes a rotating archipelago.
                for i in 0..<n {
                    let b = a + clock * 0.6 + CGFloat(i) * turn / CGFloat(n)
                    let h = r * (0.38 + 0.52 * act + 0.1 * sin(clock * 2 + b))
                    let island = eye.radial(b, h)
                    let brim = island.radial(b - 1.5, 0.26 * r)
                    let rim = island.radial(b + 1.5, 0.26 * r)
                    c.pearl.blade(brim, rim, r * 0.13)
                    c.heat.shard(island, eye, r * 0.12)
                    c.glint.blade(brim, rim, 0.035 * r, -0.08 * r)
                }
            case 3: // Opposing funnels draw out the islands' undersides.
                for side: CGFloat in [-1, 1] {
                    var prev = eye
                    for i in 1...n {
                        let u = CGFloat(i) / CGFloat(n)
                        let width = 0.07 + u * u * (0.34 + 0.32 * crest)
                        let lean = sin(3 * clock + 4 * u * side) * width * 0.37
                        let x = u * side * (1.08 - act * 0.24)
                        let edge = pose.at(x, lean - width)
                        c.pearl.blade(prev, edge, r * 0.05, -side * r * 0.095)
                        let far = pose.at(x, lean + width)
                        c.light.blade(edge, far, r * 0.064, side * r * 0.068)
                        prev = far
                    }
                }
            case 4: // Two crossing catenaries draw taut into a bridge.
                for side: CGFloat in [-1, 1] {
                    let sag = (1 - act) * side * r * 0.52
                    let a = pose.at(-1.04, 0.2 * side), b = pose.at(1.04, 0.2 * side)
                    c.light.blade(a, b, r * 0.074, sag)
                    for i in 0..<n {
                        let u = CGFloat(i + 1) / CGFloat(n + 1)
                        let x = u * 2 - 1
                        let h = side * (0.2 + 2.08 * (1 - act) * u * (1 - u))
                        c.glint.shard(pose.at(x, h), pose.at(x, 0), r * 0.023)
                    }
                }
            case 5: // Its crossbars articulate into a walking thunderhead.
                c.light.blade(pose.at(-1.08, 0), pose.at(0.84, 0), r * 0.24)
                for i in 0..<4 {
                    let x = CGFloat(i) * 0.38 - 0.63
                    for side: CGFloat in [-1, 1] {
                        let step = sin(6 * clock + 3 * x + side * 1.57)
                        let joint = pose.at(x + 0.23 * step, side * (0.44 + 0.16 * act))
                        let foot = pose.at(x - 0.16 + 0.33 * step, side * (0.92 - 0.08 * step))
                        c.heat.shard(pose.at(x, 0), joint, r * 0.087)
                        c.glint.shard(joint, foot, r * 0.041)
                    }
                }
            case 6: // Lift the legs into translucent sheets of northern light.
                var prior = pose.at(-1, 0)
                for i in 0...n {
                    let x = 2 * CGFloat(i) / CGFloat(n) - 1
                    let y = 0.24 * sin(4 * x + 2.5 * clock)
                    let hem = pose.at(x, y + 0.21)
                    let top = pose.at(x + act * 0.16, y - 0.56 - 0.36 * cos(x * 3 + clock))
                    c.pearl.blade(hem, top, r * 0.18, r * 0.12 * sign)
                    c.light.blade(hem, top, r * 0.032, r * 0.12 * sign)
                    c.glint.shard(prior, hem, 0.027 * r)
                    prior = hem
                }
            default: // Condense the light and let the first drop break.
                let splash = ramp(act, 0.49, 1)
                let tip = pose.at(0, -1.18 * (1 - act))
                c.light.blade(tip, pose.at(0, 0.36), 0.29 * r * (1 - splash))
                c.pearl.bead(eye, 0.37 * r * (1 - splash))
                for i in 0..<n {
                    let b = a + turn * CGFloat(i) / CGFloat(n)
                    let rim = eye.radial(b, r * (0.31 + 0.68 * splash))
                    c.heat.blade(rim, eye.radial(b + 1, r), 0.08 * r * splash, -r * 0.12)
                    c.glint.bead(rim, r * 0.049 * splash)
                }
            }
        }
        s.heart(c)
    }

    // The funnel has one continuous outline. Highlights climb it while
    // its foot skips sideways and collects debris. — GPT-6.3 Astra
    private static func funnel(_ c: WandSpellCanvas, foot: CGPoint, height: CGFloat, mouth: CGFloat,
                               lean: CGFloat, wind: CGFloat, salt: Int, drop: CGFloat) {
        guard height > 2, mouth > 1 else { return }
        let n = c.simple ? 7 : 16, bands = c.simple ? 5 : 11
        func spine(_ h: CGFloat) -> CGPoint {
            let breeze = 0.46 * sin(wind * 0.81 - h * 3) + 0.19 * sin(wind * 1.9 - h * 7 + CGFloat(salt))
            return foot.offset(height * (lean * h * h + breeze * h * (1 - h)), -height * h)
        }
        func half(_ h: CGFloat) -> CGFloat {
            mouth * (0.07 + 0.2 * h + 0.73 * h * h * h) * (1 + 0.09 * sin(h * 13 - wind * 2.4))
        }
        for i in 0...2*n+1 {
            let right = i <= n
            let h = CGFloat(right ? n - i : i - n - 1) / CGFloat(n)
            let radius = half(h), point = spine(h), side: CGFloat = right ? 1 : -1
            for (path, pad) in [(c.night, 1.45 * c.detail), (c.heat, 0)] {
                let edge = point.offset(side * (radius + pad), 0)
                if i == 0 { path.move(to: edge) } else { path.addLine(to: edge) }
            }
        }
        c.night.closeSubpath()
        c.heat.closeSubpath()
        let top = spine(1)
        for j in 0..<(c.simple ? 3 : 7) {
            let a = CGFloat(j) * 2.4 + 0.46 * wind
            let cloud = top.offset(0.73 * mouth * cos(a), -mouth * (0.09 + 0.09 * sin(a)))
            let radius = mouth * (0.23 + 0.1 * c.sample(salt + j + 4))
            c.night.bead(cloud, radius + c.detail)
            c.heat.bead(cloud, radius)
            c.light.blade(cloud.offset(-radius * 0.84, 0), cloud.offset(radius * 0.84, 0),
                          radius * 0.085, -radius * 0.71)
        }
        for i in 0..<bands {
            let h = cycle(CGFloat(i) / CGFloat(bands) + abs(wind) * 0.16)
            let r = half(h) * 0.96, m = spine(h), side = c.direction
            let b = m.offset(side * r * (0.1 + 0.8 * c.sample(salt + i)), 0.12 * r)
            let w = max(0.78, 0.115 * r) * sin(.pi * h)
            c.light.blade(m.offset(-side * r, -0.1 * r), b, w, side * 0.16 * r)
            if i % 3 == 0 { c.glint.blade(m.offset(-side * r * 0.8, 0), m, w * 0.45, side * 0.1 * r) }
        }
        for i in 0..<(c.simple ? 3 : 9) {
            let a = wind * 3 + CGFloat(i) * 2.4
            let r = mouth * (0.32 + c.sample(52 + i) * 0.45)
            let debris = foot.offset(r * cos(a), r * sin(a) * 0.23 - 0.13 * r * sin(3 * a))
            let w = min(2.4, mouth * 0.027) * drop * (0.42 + c.sample(43 + i))
            (i % 3 == 0 ? c.light : c.heat).shard(debris, debris.radial(a * 2, w * 4), w)
        }
    }

    private static func bolt(_ c: WandSpellCanvas, _ a: CGPoint, _ b: CGPoint, _ salt: Int, _ width: CGFloat) {
        guard width > 0.08 else { return }
        var from = a
        let steps = c.simple ? 4 : 8
        let axis = atan2(b.y - a.y, b.x - a.x)
        for j in 1...steps {
            let u = CGFloat(j) / CGFloat(steps)
            let offset = (c.sample(salt + j) - 0.5) * c.minor * 0.17 * (j == steps ? 0 : 1)
            let to = a.toward(b, u).radial(axis + .pi / 2, offset)
            let w = width * (1.2 - u * 0.82)
            c.light.shard(from, to, w * 1.9)
            c.light.bead(from, w * 1.9)
            c.glint.shard(from, to, w)
            c.glint.bead(from, w)
            if !c.simple && j % 3 == 0 {
                let fork = to.radial(axis + (offset > 0 ? 0.89 : -0.89), c.minor * 0.15)
                c.glint.shard(to, fork, w * 0.56)
            }
            from = to
        }
    }
}

enum WandNatureSpell {
    // Two neighbouring habitats share a watercourse. The first sets the
    // shoreline and the second changes the plants and visiting species as
    // the canopy develops. No per-frame random choices. — GPT-6.3 Astra
    private enum Habitat: Int {
        case rainforest, lagoon, marsh, fernGrove

        var visitor: Creature {
            switch self {
            case .rainforest: return .gecko
            case .lagoon: return .dragonfly
            case .marsh: return .frog
            case .fernGrove: return .beetle
            }
        }
    }
    private enum Creature { case beetle, dragonfly, gecko, frog, snake, ants }

    static func draw(_ c: WandSpellCanvas) {
        guard c.progress > 0, c.minor > 0, c.ending < 1 else { return }
        let passage = WandSpellPassage(c)
        let p = passage?.opening ?? c.progress
        let pool = 1 - (passage?.presence ?? 0)
        let primary = Habitat(rawValue: Int(c.sample(10) * 4))!
        let neighbour = Habitat(rawValue: (primary.rawValue + (c.sample(11) < 0.5 ? 1 : 3)) % 4)!
        let water = ramp(p, 0, 1.8)
        let tide = c.direction * (c.time * 0.42 + 0.12 * p + c.ending)
        let season = 13 + 4 * c.sample(15)
        let seasonAge = cycle(p / season)
        let dusk = 0.5 - 0.5 * cos(.pi * p / season)
        let bloom = ramp(p, 3.5, 8.5) * (0.63 + 0.65 * dusk)
        let flood = c.release
        let bearing = c.bearing
        let islands = primary == .lagoon ? 3 : primary == .marsh ? 5 : 4
        let channel = 0.38 + 0.2 * c.sample(12)
        let retreat = 1 - ramp(c.ending, 0.14, 0.98)
        let span = water * (1 + 0.16 * flood) * (0.62 + 0.38 * retreat)
        let size = span * pool, r = span * c.minor
        let center = c.point(0, 0)
        if let passage { transform(c, passage) }
        if pool > 0 {
            spring(c, p, size, tide, season, seasonAge, dusk * pool, bloom, primary, neighbour, islands, channel)
        }
        let visitors = 1 - (passage?.migration ?? 0)
        if !c.display.isEmpty && visitors > 0 {
            for i in 0..<(c.simple ? 2 : 6) {
                let habitat = i.isMultiple(of: 2) ? primary : neighbour
                roam(c, i, habitat, bearing, visitors)
            }
            if !c.simple && p > 4 {
                for i in 0..<4 {
                    border(c, i, i.isMultiple(of: 2) ? primary : neighbour, retreat, visitors)
                }
            }
        }
        if flood > 0.01 {
            // Let the last flower throw a crown of winged seeds. The
            // common overlay owns the exit clock, interruption and opacity.
            for i in 0..<(c.simple ? 6 : 16) {
                let a = bearing + CGFloat(i) * 2.4 + c.direction * c.ending * 1.8
                let target = c.polar(a, 0.2 + c.ending * (0.55 + 0.94 * c.sample(i + 150)))
                let length = (0.05 + 0.13 * c.sample(i + 170)) * c.minor * flood * c.clear(target, radius: 16)
                c.light.blade(target, target.radial(a + 0.32, length), length * 0.16, length * 0.15)
                c.glint.bead(target, length * 0.12)
            }
            flower(c, center, r * 0.36 * flood, tide)
        }
    }

    private static func spring(_ c: WandSpellCanvas, _ p: CGFloat, _ size: CGFloat, _ tide: CGFloat,
                               _ season: CGFloat, _ seasonAge: CGFloat, _ dusk: CGFloat, _ bloom: CGFloat,
                               _ primary: Habitat, _ neighbour: Habitat, _ islands: Int, _ channel: CGFloat) {
        let bearing = c.bearing, r = size * c.minor
        let shore = c.simple ? 16 : 36
        for i in 0..<shore {
            let a = CGFloat(i) * turn / CGFloat(shore)
            let radius = 0.71 + 0.051 * sin(a * 3 + bearing) + 0.038 * cos(a * 5 + tide)
            let bank = c.polar(a, size * radius)
            if i == 0 { c.night.move(to: bank) } else { c.night.addLine(to: bank) }
        }
        c.night.closeSubpath()
        // A spring follows the opening loop's axis. Banks split around
        // it and feeder streams join the whirlpool from opposite shores.
        for j in 0..<(c.simple ? 1 : islands) {
            let angle = bearing + CGFloat(j) * turn / CGFloat(islands) + 0.48
            let source = c.polar(angle, 0.68 * size)
            let mouth = c.polar(angle + c.direction * 1.33, 0.13 * size)
            let width = r * (0.012 + 0.018 * c.sample(117 + j))
            let curve = -c.direction * r * (0.14 + 0.077 * sin(tide + CGFloat(j)))
            c.pearl.blade(source, mouth, width, curve)
            c.dark.blade(source, mouth, width * 0.39, curve + width * 0.19)
            let u = cycle(0.78 * c.time + c.sample(123 + j))
            let tangent = atan2(mouth.y - source.y, mouth.x - source.x) + .pi / 2
            let drop = source.toward(mouth, u).radial(tangent, 4 * u * (1 - u) * curve)
            c.glint.bead(drop, width * 0.32 * sin(u * .pi))
        }
        for i in 0..<(c.simple ? 3 : 7) {
            let wave = cycle(c.time * 0.34 + CGFloat(i) * 0.154 + c.ending * 0.7)
            let angle = bearing + tide + CGFloat(i) * 2.4
            let radius = (0.12 + wave * channel) * size
            let start = c.polar(angle - 0.88, radius), end = c.polar(angle + 0.88, radius)
            let width = (0.012 + 0.029 * c.sample(i + 41)) * r * sin(wave * .pi)
            c.pearl.blade(start, end, width, -radius * c.minor * 0.36)
            c.glint.bead(end, width * 0.42)
        }
        for i in 0..<islands {
            let share = CGFloat(i) / CGFloat(islands)
            let angle = bearing + turn * share + c.sample(61 + i) * 0.54
            let base = c.polar(angle, size * (0.60 + 0.16 * c.sample(67 + i)))
            // Change the habitat one bank at a time. The old fronds fold
            // before new ones unfold, so the pond never jumps to a new map.
            let seasonAtBank = p / season + 0.28 * share
            let localAge = cycle(seasonAtBank)
            let wilt = ramp(localAge, 0, 0.15) * (1 - ramp(localAge, 0.89, 1))
            let growth = ramp(p, 0.6 + share * 2, 2.3 + share * 4) * wilt
            let span = growth * (0.21 + c.sample(i + 71) * 0.14) * r
            let first = i == 0 || c.sample(81 + i) > 0.55 ? primary : neighbour
            let biome = Habitat(rawValue: (first.rawValue + Int(seasonAtBank)) % 4)!
            c.heat.blade(base.radial(angle - 1.4, span), base.radial(angle + 1.4, span), span * 0.42, -0.12 * span)
            let n = c.simple ? 3 : 5
            for k in 0..<n {
                let arc = angle + (CGFloat(k) / CGFloat(n - 1) - 0.5) * 2.86
                let sway = 0.12 * sin(2 * c.time + CGFloat(k + i))
                let length = span * (0.74 + 0.4 * c.sample(93 + k + i * 5))
                leaf(c, base, arc + sway, length, biome, k, detailed: !c.simple && k == 2)
            }
            if !c.simple {
                let angle = angle + tide * 0.26
                flower(c, base.radial(angle, -span * 0.31), span * bloom * 0.36, angle)
            }
        }

        if !c.simple && dusk > 0.18 {
            for i in 0..<14 {
                let a = turn * c.sample(180 + i) + tide * (0.4 + c.sample(201 + i))
                let p = c.polar(a, 0.68 + 0.36 * sin(a * 4 + turn * seasonAge))
                let pulse = 0.56 + 0.44 * sin(c.time * 3 + CGFloat(i) * 2.4)
                let light = c.detail * pulse * ramp(dusk, 0.18, 1) * c.clear(p, radius: 10)
                c.heat.bead(p, 2.83 * light)
                c.glint.bead(p, 1.65 * light)
            }
        }
        // Pond life swims under the canopy before the first creature
        // breaks the rim. Keep a moving creature's path clear of the tip.
        for i in 0..<(c.simple ? 1 : 3) {
            let a = bearing + tide * 1.87 + CGFloat(i) * 0.63
            let orbit = size * (0.17 + CGFloat(i) * 0.062)
            let fish = c.polar(a, orbit)
            let length = 0.14 * r * ramp(p, 1.3, 2.8)
            let tail = fish.radial(a - c.direction * 1.57, length)
            c.light.blade(fish, tail, length * 0.19, length * 0.09)
            let fin = a - c.direction * 1.57 + 0.41 * sin(a * 9)
            c.glint.blade(tail, tail.radial(fin - 0.65, length * 0.44), length * 0.08)
            c.glint.blade(tail, tail.radial(fin + 0.65, length * 0.44), length * 0.08)
        }
    }

    private static func transform(_ c: WandSpellCanvas, _ s: WandSpellPassage) {
        let seed = s.actor, t = c.time * c.direction
        let crystal = ramp(s.stage, 1.8, 3.2), insideOut = ramp(s.stage, 4, 6.6)
        s.landscape(c) { bank, key, size in
            // Each landing diverts the river and plants its own species.
            // As gravity turns, water runs both ways along the same bed.
            let sign: CGFloat = key & 16 == 0 ? -1 : 1
            let a = c.bearing + CGFloat(key & 15) * turn / 16
            let tide = a + t * 0.56
            let curve = sign * size * (0.13 + 0.056 * sin(tide))
            c.pearl.blade(bank, seed, 0.034 * size, curve)
            c.dark.blade(bank, seed, 0.009 * size, curve)
            let bend = atan2(seed.y - bank.y, seed.x - bank.x) + .pi / 2
            let u = cycle(0.67 * t + a)
            let h = 4 * u * (1 - u)
            let drop = bank.toward(seed, u).radial(bend, curve * h)
            c.glint.bead(drop, 0.015 * size * h)
            if insideOut > 0 {
                let twin = bank.toward(seed, 1 - u).radial(bend, curve * h)
                c.light.bead(twin, size * 0.066 * h * insideOut)
                c.dark.bead(twin, size * 0.039 * h * insideOut)
                c.glint.bead(twin, size * 0.018 * h * insideOut)
            }
            let stem = a + 0.22 * sin(tide * 3)
            let species = Habitat(rawValue: (key >> 5) & 3)!
            let span = size * (0.11 + 0.062 * ramp(s.stage, 0, 2))
            leaf(c, bank, stem, span, species, 0, detailed: false)
            leaf(c, bank, stem - 1.25, span * 0.81, species, 1, detailed: false)
            c.glint.shard(bank, bank.radial(stem, span), span * 0.056 * crystal)
            if !c.simple { flower(c, bank, span * 0.35 * (1 - insideOut), tide) }
        }
        s.perform { form, key, r, act in
            let sign: CGFloat = key & 16 == 0 ? -1 : 1
            let clock = t * sign + turn * c.sample(8000 + key)
            let a = s.heading + 0.24 * sin(clock * 1.6) + insideOut * sin(0.49 * clock) * 1.7
            let body = Pose(seed, a, r)
            let n = c.simple ? 4 : 6 + key % 3
            let wave = sin(.pi * act)
            let species = Habitat(rawValue: (key >> 5) & 3)!
            switch form {
            case 0: // A luminous seed carried upstream in a fish's belly.
                let sway = 0.23 * sin(7 * clock)
                let tail = body.at(-0.73, sway)
                c.light.blade(tail, body.at(0.82, 0), 0.28 * r, -sway * 0.24 * r)
                for side: CGFloat in [-1, 1] {
                    let tip = body.at(-1.1, side * 0.44 + sway * 1.6)
                    c.heat.blade(tail, tip, 0.14 * r, 0.12 * r * side)
                    c.heat.blade(body.at(0.26, 0), body.at(-0.29, side * 0.5), r * 0.13)
                    c.dark.bead(body.at(0.54, 0.084 * side), 0.049 * r)
                }
                c.glint.blade(tail, body.at(0.45, 0), 0.025 * r, -0.17 * r)
            case 1: // Fins split into roots. Tips find and drink the river.
                for i in 0..<n {
                    let b = a + turn * CGFloat(i) / CGFloat(n)
                    let span = r * (0.38 + 0.6 * act)
                    let node = seed.radial(b, span * 0.62)
                    let tip = node.radial(b + 0.62 * sin(clock + b), span * 0.49)
                    c.heat.blade(seed, node, 0.082 * r, 0.09 * r)
                    c.light.shard(node, tip, 0.036 * r)
                    c.light.shard(node, node.radial(b - 0.78, 0.34 * span), 0.031 * r)
                    c.glint.bead(tip, 0.052 * r * act)
                }
            case 2: // The tips lift, arch over and knit into a canopy.
                for side: CGFloat in [-1, 1] {
                    let root = body.at(-0.93, 0.46 * side)
                    let tip = body.at(0.85, (1 - act) * side * 0.53)
                    let bend = side * r * (0.33 + 0.25 * wave)
                    c.heat.blade(root, tip, 0.14 * r, bend)
                    c.light.blade(root, tip, 0.049 * r, bend)
                    for i in 1...3 {
                        let u = CGFloat(i) * 0.23
                        let p = root.toward(tip, u).radial(a + .pi / 2, 4 * u * (1 - u) * bend)
                        leaf(c, p, a - side * 1.19, r * 0.55, species, i, detailed: false)
                    }
                    c.glint.blade(root, seed, r * 0.034, side * r * 0.083)
                }
            case 3: // The two banks peel apart into a luna moth's wings.
                let spread = 0.68 + 0.29 * sin(7 * clock)
                for side: CGFloat in [-1, 1] {
                    let tip = body.at(0.65, spread * side * 1.23)
                    let lobe = body.at(-0.77, spread * side)
                    c.heat.blade(body.at(-0.31, 0), tip, 0.37 * r * spread, -side * 0.13 * r)
                    c.light.blade(seed, lobe, r * 0.24 * spread, side * 0.16 * r)
                    c.light.blade(lobe, body.at(-1.22, 0.54 * side), 0.052 * r, -side * 0.12 * r)
                    let spot = seed.toward(tip, 0.68)
                    c.dark.bead(spot, r * 0.11 * spread)
                    c.glint.bead(spot, r * 0.065 * spread)
                    c.glint.blade(body.at(0.49, 0), body.at(0.87, 0.24 * side), r * 0.024)
                }
                c.dark.blade(body.at(-0.65, 0), body.at(0.63, 0), 0.091 * r)
            case 4: // Wingbeats hoist an island with suspended roots.
                c.heat.blade(body.at(-1, 0), body.at(1, 0), 0.24 * r, 0.13 * r)
                c.pearl.blade(body.at(-1, 0), body.at(1, 0), r * 0.19, -0.1 * r)
                for i in 0..<n {
                    let x = CGFloat(i) * 1.48 / CGFloat(n - 1) - 0.74
                    let root = body.at(x, 0)
                    let h = (0.89 - abs(x * 0.72)) * (0.63 + 0.37 * act)
                    let end = body.at(x * 0.58 + 0.12 * sin(2 * clock + x), h)
                    c.heat.blade(root, end, 0.069 * r, 0.05 * r * sign)
                    leaf(c, root, a - 1.57 + x, r * h, species, i, detailed: false)
                    c.glint.bead(end, 0.041 * r)
                }
            case 5: // Water rolls off the roots, hesitates and rains upwards.
                for i in 0..<n {
                    let x = 1.9 * CGFloat(i) / CGFloat(n - 1) - 0.95
                    let phase = clock * 0.59 + c.sample(key + i) * turn
                    let u = cycle(phase)
                    let y = (1.84 * u - 0.92) * (1 - 2 * act)
                    let drop = body.at(x, y)
                    let w = r * sin(.pi * u)
                    c.pearl.blade(body.at(x, -1), body.at(x, 1), 0.051 * w, 0.06 * w)
                    c.light.blade(body.at(x, y + (act - 0.5) * 0.68), drop, 0.075 * w)
                    c.glint.bead(drop, w * 0.063)
                }
            case 6: // River braids fold into a suspended lake.
                for i in 0..<3 {
                    let v = CGFloat(i - 1)
                    let h = 0.68 * v * (1 - act)
                    let p = body.at(-1, h), q = body.at(1, -h)
                    let bend = (0.57 * v + 0.1 * sin(clock * 2 + v)) * r
                    c.pearl.blade(p, q, 0.17 * r, bend)
                    c.light.blade(p, q, 0.037 * r, bend)
                    let u = cycle(clock * 0.49 + 0.26 * v)
                    let crest = p.toward(q, u).radial(a + 1.57, 4 * u * (1 - u) * bend)
                    c.glint.bead(crest, r * 0.056 * sin(.pi * u))
                }
            default: // A miniature garden in a dewdrop. It germinates.
                let drop = r * (0.85 - 0.39 * act)
                c.pearl.bead(seed, drop)
                c.heat.bead(seed, 0.83 * drop)
                c.dark.bead(seed, 0.72 * drop)
                for i in 0..<n {
                    let b = a + 0.42 * clock + CGFloat(i) * turn / CGFloat(n)
                    let bank = seed.radial(b, drop * 0.81)
                    leaf(c, bank, b + 0.21, 0.63 * r * act, species, i, detailed: false)
                    c.glint.blade(bank, seed, drop * 0.053, 0.12 * drop)
                }
                flower(c, seed, r * 0.38 * wave, a)
            }
        }
        s.heart(c)
    }

    private static func leaf(_ c: WandSpellCanvas, _ base: CGPoint, _ a: CGFloat, _ length: CGFloat,
                             _ habitat: Habitat, _ index: Int, detailed: Bool) {
        guard length > 0.8 else { return }
        let green = index.isMultiple(of: 2) ? c.light : c.heat
        let tip = base.radial(a, length)
        switch habitat {
        case .marsh:
            green.blade(base, tip, length * 0.074, length * 0.13)
            if detailed { c.glint.blade(base.toward(tip, 0.73), tip, length * 0.059) }
        case .fernGrove where detailed:
            green.shard(base, tip, length * 0.039)
            for j in 1...4 {
                for side: CGFloat in [-1, 1] {
                    let joint = base.toward(tip, CGFloat(j) * 0.18)
                    let end = joint.radial(a + side * 0.95, length * (0.44 - CGFloat(j) * 0.063))
                    green.blade(joint, end, length * 0.066)
                }
            }
        case .lagoon:
            let pad = base.toward(tip, 0.62)
            green.bead(pad, 0.32 * length)
            c.dark.blade(pad, pad.radial(a, 0.33 * length), 0.048 * length)
        case .rainforest, .fernGrove:
            green.blade(base, tip, length * 0.23, length * 0.066)
            c.dark.blade(base, base.toward(tip, 0.87), length * 0.029, length * 0.052)
        }
        if detailed { c.glint.bead(tip, 0.044 * length) }
    }

    private static func flower(_ c: WandSpellCanvas, _ p: CGPoint, _ r: CGFloat, _ a: CGFloat) {
        guard r > 0.6 else { return }
        for j in 0..<5 {
            c.glint.blade(p, p.radial(a + CGFloat(j) * turn / 5, r), r * 0.205, r * 0.074)
        }
    }

    private static func border(_ c: WandSpellCanvas, _ index: Int, _ habitat: Habitat, _ retreat: CGFloat,
                               _ presence: CGFloat) {
        let order = (index + Int(4 * c.sample(25))) % 4
        let right = order == 1 || order == 2, bottom = order >= 2
        let d = c.display, x: CGFloat = right ? -1 : 1, y: CGFloat = bottom ? -1 : 1
        let corner = CGPoint(x: right ? d.maxX : d.minX, y: bottom ? d.maxY : d.minY)
        let start = 4 + 1.7 * CGFloat(index) + 1.5 * c.sample(30 + index)
        let growth = ramp(c.progress, start, start + 6.8)
        guard growth > 0 else { return }
        let phase = c.sample(36 + index) * turn
        for vertical in [false, true] {
            let edge = vertical ? d.height : d.width
            let long = vertical == (c.sample(44 + index) < 0.5)
            let span = min(edge * 0.35, 255 + 112 * c.sample(48 + index)) * (long ? 1 : 0.58)
            let segments = 9
            let tip = CGFloat(segments) * growth
            func stem(_ t: CGFloat) -> CGPoint {
                let along = t * span
                let inset = 9 + 5.1 * sin(along * 0.058 + phase + 0.3 * c.time)
                return corner.offset(x * (vertical ? inset : along), y * (vertical ? along : inset))
            }
            var last = corner.offset(6 * x, 6 * y)
            for i in 1...segments {
                let open = min(1, tip - CGFloat(i - 1))
                guard open > 0 else { break }
                let t = CGFloat(i) / CGFloat(segments), joint = last.toward(stem(t), open)
                let safe = c.clear(joint, radius: 34)
                let width = safe * (1.9 - t) * min(1, growth * 4) * retreat * presence
                c.night.shard(last, joint, width * 1.6)
                c.heat.shard(last, joint, width)
                if !i.isMultiple(of: 2) {
                    let angle = (vertical ? 0.51 : 1.06) + 0.23 * sin(phase + CGFloat(i) + c.time)
                    let heading = atan2(y * sin(angle), x * cos(angle))
                    let spread = ramp(tip - CGFloat(i), -0.5, 1.8)
                    let drift = (1 - retreat) * (12 + 68 * c.sample(index * 13 + i)) * c.intensity
                    let falling = joint.offset(x * sin(phase + t * 3) * drift * 0.55, drift)
                    let length = spread * c.clear(falling, radius: 41) * (34 + 15 * c.sample(index * 19 + i)) * presence
                    leaf(c, falling, heading + drift * 0.03, length * (1.12 - 0.79 * t) * sqrt(retreat),
                         habitat, i / 2, detailed: i == 3)
                    if i == 7 { flower(c, joint, length * 0.31 * ramp(c.progress, start + 5, start + 8), phase) }
                }
                last = joint
            }
        }
    }

    // Each visitor has its own route out of the pool. Related visitors
    // meet along a common spoke and separate as the flier banks away.
    // The timesteps are analytical, so a skipped frame has no backlog. — GPT-6.3 Astra
    private static func roam(_ c: WandSpellCanvas, _ index: Int, _ habitat: Habitat, _ bearing: CGFloat, _ presence: CGFloat) {
        let start = 1.6 + CGFloat(index) * (1.15 + c.sample(92) * 0.86) + c.sample(205 + index)
        guard c.progress > start else { return }
        let age = (c.progress - start) / (7.9 + 4.1 * c.sample(226 + index))
        let visit = Int(age)
        // The animals already on screen flee as the portal closes. Never
        // introduce a new visitor or grant more laps during this motion.
        let u = min(1, cycle(age) + c.ending * (0.12 + 0.23 * c.intensity))
        let id = 312 + index * 101 + visit * 709
        let animal: Creature
        if index < 2 {
            animal = habitat.visitor
        } else if index == 4 {
            animal = .ants
        } else if index == 5 {
            animal = .snake
        } else if index.isMultiple(of: 2) {
            animal = c.sample(id) < 0.55 ? .dragonfly : .beetle
        } else {
            animal = c.sample(id) < 0.55 ? .gecko : .frog
        }
        let clock = c.time + c.ending * 0.74
        let phase = turn * (clock * 1.46 + c.sample(id + 1))
        let jump = ramp(cycle(u * 6), 0.36, 0.93)
        let hop = animal == .frog ? sin(.pi * jump) : 0
        let pair = CGFloat(index / 2)
        let head = bearing + pair * 2.4 + CGFloat(visit) * 0.74 + (index.isMultiple(of: 2) ? -0.24 : 0.24)
        let curve = c.direction * ((animal == .dragonfly ? 1.9 : 0.65) + 0.74 * c.sample(id + 2))
        let reach = min(0.49 * min(c.display.width, c.display.height), 460) * (0.68 + 0.32 * c.sample(id + 3))
        let travel = c.minor * 0.9 + reach
        let stride = animal == .frog ? (floor(u * 6) + jump) / 6 : u
        func route(_ fraction: CGFloat) -> CGPoint {
            let angle = head + fraction * curve + 0.13 * sin(fraction * 11)
            return c.point(0, 0).radial(angle, travel * fraction + c.minor * 0.17 + hop * 4)
        }
        let angle = head + stride * curve + 0.13 * sin(stride * 11)
        let dist = travel * stride + c.minor * 0.17 + hop * 4
        let at = route(stride)
        let tangent = angle + atan2(dist * (curve + 1.43 * cos(stride * 11)), travel)
        let edge = min(at.x - c.display.minX, c.display.maxX - at.x, at.y - c.display.minY, c.display.maxY - at.y)
        let visible = ramp(u, 0, 0.17) * (1 - ramp(u, 0.83, 1)) * ramp(edge, 13, 40)
        let outside = ramp(dist, c.minor * 0.66, c.minor * 1.46)
        let scale = min(1.22, c.detail) * (1 - outside) + outside * 1.63
        let size = scale * (0.86 + c.sample(id + 6) * 0.3) * visible * c.clear(at, radius: 42) * presence
        guard size > 0.06 else { return }
        let body = Pose(at, tangent, size)
        func limb(_ a: CGPoint, _ b: CGPoint, _ w: CGFloat) {
            c.heat.shard(a, b, (w + 0.84) * size)
            c.light.shard(a, b, w * size)
        }
        switch animal {
        case .snake:
            var last = at
            for j in 1...18 {
                let f = CGFloat(j) / 18
                let distance = max(0, stride - 61 * f * size / travel)
                let swing = 4 * size * sin(phase - 11 * f) * sin(.pi * f)
                let next = route(distance).radial(tangent + .pi / 2, swing)
                let width = (3.1 - 2.8 * f) * c.clear(next, radius: 9)
                if width > 0.04 {
                    limb(last, next, width)
                    c.light.bead(next, width * size)
                    if j.isMultiple(of: 3) { c.dark.bead(next, 0.58 * width * size) }
                }
                last = next
            }
            c.light.bead(at, 3.8 * size)
            for side: CGFloat in [-1, 1] { c.dark.bead(body.at(1, side * 2.1), size) }
        case .ants:
            for j in 0..<6 {
                let v = u - CGFloat(j) * 13 / travel
                guard v > 0 else { break }
                let p = route(v), q = route(v + 0.002)
                let antSize = size * c.clear(p, radius: 10)
                let ant = Pose(p, atan2(q.y - p.y, q.x - p.x), antSize)
                for i in -1...1 {
                    let joint = ant.at(CGFloat(i) * 2, 0)
                    c.dark.bead(joint, antSize * (i == -1 ? 1.7 : 1.24))
                    c.glint.bead(joint, antSize * (i == -1 ? 1.1 : 0.67))
                    for side: CGFloat in [-1, 1] {
                        let toe = CGFloat(i) * 2.4 + side * sin(2 * phase + CGFloat(j))
                        c.dark.shard(joint, ant.at(toe, side * 2.7), 0.43 * antSize)
                    }
                }
            }
        case .dragonfly:
            let flap = 0.52 + 0.42 * sin(clock * 29 + CGFloat(index))
            for side: CGFloat in [-1, 1] {
                for row: CGFloat in [-1, 1] {
                    let end = body.at(2 + row * 6, side * (8 + 10 * flap))
                    let root = body.at(row * 2, 0)
                    c.night.blade(root, end, 3.2 * size, row * size)
                    c.pearl.blade(root, end, 2.5 * size, row * size)
                    c.dark.blade(root, end, 0.38 * size, row * size)
                }
            }
            c.dark.shard(body.at(5, 0), body.at(-17, 0), 2.1 * size)
            for j in 0..<6 { c.glint.bead(body.at(-CGFloat(j) * 2.8, 0), size * 0.79) }
            c.dark.bead(body.at(5, 0), 3.1 * size)
            for side: CGFloat in [-1, 1] { c.glint.bead(body.at(6, side * 1.8), size) }
        case .beetle:
            for side: CGFloat in [-1, 1] {
                for row: CGFloat in [-1, 0, 1] {
                    let step = side * sin(phase + row * .pi)
                    let knee = body.at(row * 6, side * 6)
                    limb(body.at(row * 3, side * 2), knee, 0.94)
                    limb(knee, body.at(row * 7 + step * 2, side * 9), 0.74)
                }
                c.dark.blade(body.at(6, side), body.at(11, side * 4), 0.66 * size, -side * 0.9 * size)
            }
            c.light.bead(body.at(4, 0), 4.8 * size)
            c.light.bead(body.at(-1.6, 0), 7.54 * size)
            c.dark.bead(body.at(4, 0), 3.7 * size)
            c.dark.bead(body.at(-1.6, 0), 6.5 * size)
            for side: CGFloat in [-1, 1] {
                c.glint.blade(body.at(3, side), body.at(-6, side), 1.68 * size, -side * 1.45 * size)
            }
        case .frog, .gecko:
            let frog = animal == .frog
            let length: CGFloat = frog ? 7.6 : 10.8
            let breadth: CGFloat = frog ? 5.8 : 4
            let step = sin(phase)
            if !frog {
                var a = body.at(-5, 0)
                for i in 1...8 {
                    let f = CGFloat(i) / 8
                    let b = body.at(-5 - 21 * f, 5 * f * sin(phase - f * 4))
                    limb(a, b, 2.7 - 2.5 * f)
                    a = b
                }
            }
            for side: CGFloat in [-1, 1] {
                for row: CGFloat in [-1, 1] {
                    let stride = frog ? (row < 0 ? -hop * 9 : 4 * hop) : side * row * step * 3.5
                    let joint = body.at(row * 4, side * 2)
                    let knee = body.at(row * (frog ? 2 : 6), side * 8)
                    let foot = body.at(row * 8 + stride, side * (10 - hop * 4))
                    limb(joint, knee, frog ? 2.9 : 1.95)
                    limb(knee, foot, 1.4)
                    for toe: CGFloat in [-1, 0, 1] {
                        c.dark.shard(foot, foot.radial(tangent + side * 1.57 + toe, 2.5 * size), size * 0.64)
                    }
                }
            }
            c.heat.blade(body.at(-length - 1, 0), body.at(length + 1, 0), (breadth + 1.25) * size)
            c.heat.bead(body.at(length * 0.65, 0), (breadth + 1) * size)
            c.light.blade(body.at(-length, 0), body.at(length, 0), breadth * size)
            c.light.bead(body.at(length * 0.65, 0), breadth * 0.95 * size)
            for side: CGFloat in [-1, 1] {
                c.dark.bead(body.at(length * 0.82, side * 0.65 * breadth), 1.23 * size)
                c.dark.blade(body.at(1, side * 2.4), body.at(-5, side), 0.58 * size)
            }
        }
    }
}

// One traveller changes bodies. Each stop becomes a place on the map, so
// the next few chapters literally grow out of the path already travelled.
// Rebuild those places by identity, with no per-frame history to transfer
// across displays. All story motion is earned by turns of the Wand.
private struct WandSpellPassage {
    let book: WandSpellBook
    let opening, migration, presence, rise, stage, field: CGFloat
    let actor: CGPoint
    let heading, reach: CGFloat

    private static func bank(_ c: WandSpellCanvas, _ id: Int) -> CGPoint {
        let angle = c.bearing + turn * c.sample(3400 + id)
        return c.polar(angle, 0.31 + 0.18 * c.sample(4500 + id))
    }

    init?(_ c: WandSpellCanvas) {
        guard let book = c.book, book.index >= 0 else { return nil }
        self.book = book
        let a = book.age, last = book.index == WandSpellBook.chapters - 1
        // Retire the wide-ranging animals, then fold the whole world into
        // the eye of the opening. Never run the old seasons backwards.
        migration = last ? ramp(a, 0.32, 0.58) : 0
        opening = migration == 1 ? WandSpellBook.returnTo : c.progress
        let home = last ? ramp(a, 0.59, 0.98) : 0
        presence = (book.index == 0 ? ramp(a, 0, 0.24) : 1) * (1 - home)
        field = c.minor * presence * (1 - ramp(c.ending, 0.16, 0.98))
        rise = ramp(a, 0.015, 0.26)
        let previousEra = book.previousEra
        stage = CGFloat(previousEra) + CGFloat(book.era - previousEra) * rise
        let center = c.point(0, 0), id = book.scene.id
        let from = book.index == 0 ? center : Self.bank(c, book.relic(1))
        let to = Self.bank(c, id)
        let u = ramp(a, 0.08, last ? 0.61 : 0.92)
        let side = c.sample(5600 + id) < 0.5 ? c.direction : -c.direction
        let arc = c.bearing + CGFloat(id & 15) * turn / 16
        let fold = ramp(stage, 3, 6) * sin(u * turn) * side
        let bend = c.polar(arc + fold, 0.21 + 0.23 * c.sample(6700 + id))
        let route = from.toward(bend, u).toward(bend.toward(to, u), u)
        actor = route.toward(center, home)
        // Swing on departure and land facing the same way the next form
        // will start, even when the direction of the cast is reversed.
        heading = c.bearing + side * sin(.pi * u) * (0.9 + 0.9 * fold)
        let clear = c.clear(actor, radius: min(32, field * 0.24))
        reach = field * (0.30 + 0.08 * ramp(stage, 0, 2)) * clear
    }

    // Start with a connected sequence, then let material and motion change
    // which body can hatch at each site. The old body folds around the new.
    func perform(_ draw: (Int, Int, CGFloat, CGFloat) -> Void) {
        guard reach > 0.4 else { return }
        func role(_ page: Int, _ id: Int, _ size: CGFloat, _ action: CGFloat) {
            let kind = page < 8 ? page : (id ^ (id >> 4) ^ (id >> 7)) & 7
            draw(kind, id, size, action)
        }
        if book.index > 0, rise < 1 {
            role(book.index - 1, book.relic(1), reach * 0.72 * (1 - rise), 1)
        }
        if rise > 0 {
            let action = ramp(book.age, 0.21, 0.89)
            role(book.index, book.scene.id, reach * rise * (1 - 0.28 * ramp(action, 0.74, 1)), action)
        }
    }

    // Previous landings survive as basins and grounding rods. The newest
    // one is built on arrival, the oldest one is reclaimed as we depart.
    func landscape(_ c: WandSpellCanvas, _ draw: (CGPoint, Int, CGFloat) -> Void) {
        guard field > 0.4 else { return }
        let n = c.simple ? 2 : 4
        let previous = book.index > 0 ? book.relic(1) : book.scene.id
        let sides = c.simple ? 12 : 24
        let age = ramp(book.age, 0.13, 0.87)
        for i in 0..<sides {
            let a = turn * CGFloat(i) / CGFloat(sides)
            let spin = a + c.bearing + c.time * c.direction * 0.19
            let old = sin(spin * CGFloat(2 + previous % 5))
            let new = sin(spin * CGFloat(2 + book.scene.id % 5))
            let r = 0.64 + (old + (new - old) * age) * (0.055 + 0.012 * stage)
            let p = c.polar(a, r * field / c.minor)
            if i == 0 { c.night.move(to: p) } else { c.night.addLine(to: p) }
        }
        c.night.closeSubpath()
        for back in 0...min(n, book.index) {
            let id = back == 0 ? book.scene.id : book.relic(back)
            let size = back == 0 ? ramp(book.age, 0.58, 1) : (back == n ? 1 - age : 1)
            let p = Self.bank(c, id)
            let scale = size * field * c.clear(p, radius: 0.09 * field)
            if scale > 0.4 { draw(p, id, scale) }
        }
    }

    func heart(_ c: WandSpellCanvas) {
        let r = reach * (0.11 + 0.026 * sin(4 * c.time))
        c.dark.bead(actor, r * 1.62)
        c.glint.bead(actor, r)
    }
}

// Ethan wants the world to keep unfolding while he draws. Advancing is
// earned by the same turns that build the cast, never by waiting. Keep
// only the two neighbouring configurations in memory, even after hours.
struct WandSpellBook {
    static let chapters = 1024
    static let length: CGFloat = 16
    static let opening: CGFloat = 24
    static let returnTo: CGFloat = 1.5
    static let span = opening + CGFloat(chapters) * length - returnTo

    // Each chapter has a formation, a law of motion and an encounter. A
    // permutation visits every combination once per world, without a list.
    struct Scene {
        let id: Int
        var formation: Int { id & 15 }
        var motion: Int { (id >> 4) & 7 }
        var encounter: Int { id >> 7 }
    }
    let index: Int
    let scene, next: Scene
    let age, handoff, weight, openingLap: CGFloat
    let lap, progress: CGFloat
    private let order: UInt64
    // Allow the story to change its rules faster at first, then unfold
    // more slowly. No list of past frames or chapters accumulates.
    private static func tier(_ page: Int) -> Int { min(7, Int(log2(Double(max(page,0))/3+1))) }
    var era: Int { Self.tier(index) }
    var previousEra: Int { Self.tier(index-1) }
    func relic(_ back: Int) -> Int { Self.pick(max(0,index-back),order).id }

    private static func pick(_ n: Int, _ key: UInt64) -> Scene {
        // Both odd strides and both xor shifts are permutations of ten
        // bits. The whole cast seed chooses the route, not just its start.
        let a = Int((key >> 10) & 1023) | 1, b = Int((key >> 20) & 1023) | 1
        var v = (n * a + Int(key & 1023)) & 1023
        v ^= v >> 5
        v = (v * b) & 1023
        v ^= (v << 3) & 1023
        return Scene(id:v)
    }
    init(_ progress: CGFloat, seed: Int) {
        self.progress = progress
        let travel = max(0,progress-Self.returnTo)
        let turn = UInt64(floor(travel / Self.span))
        var x = UInt64(truncatingIfNeeded:seed) &+ (turn &+ 1) &* 0x9e3779b97f4a7c15
        x = (x ^ (x >> 30)) &* 0xbf58476d1ce4e5b9
        x = (x ^ (x >> 27)) &* 0x94d049bb133111eb
        order = x ^ (x >> 31)
        lap = progress < Self.returnTo ? progress :
            Self.returnTo + travel.truncatingRemainder(dividingBy: Self.span)
        let page = (lap - Self.opening) / Self.length
        index = max(-1,Int(floor(page)))
        age = index < 0 ? 0 : page - floor(page)
        scene = Self.pick(max(index,0),order)
        next = Self.pick(max(index+1,0),order)
        handoff = index < 0 || index == Self.chapters-1 ? 0 : ramp(age,0.71,1)
        let left = Self.span + Self.returnTo - lap
        weight = ramp(lap,Self.opening,Self.opening+2) * ramp(left,0,2)
        // The final world turns back into the same young star that will
        // carry the next opening. Neither composition goes through blank.
        openingLap = left < 3 ? Self.returnTo : min(lap,Self.opening - 0.01)
    }

    // Two descriptions, never a table of rendered frames. Metal uses the
    // same gesture phase, order and handoff as all the vector drawings.
    // Remember the light of three recent worlds. Their shape and
    // colours come from the same deterministic order as the main scene.
    var history: SIMD4<Float> {
        let x = Float(min(1,age / 0.20)), smooth = x*x*(3-2*x)
        let depth = Float(previousEra) + Float(era-previousEra)*smooth
        return SIMD4(depth,Float(relic(1)),Float(relic(2)),Float(relic(3)))
    }
    var uniforms: SIMD4<Float> { SIMD4(Float(scene.id),index == Self.chapters-1 ? -1 : Float(next.id),Float(age),Float(weight)) }

    func draw(_ c: WandSpellCanvas, mode: Mode) {
        guard weight > 0, c.ending < 1 else { return }
        let center = c.point(0,0)
        let n = c.simple ? 8 : 16
        let t = c.time * c.direction
        let fade = weight * (1 - ramp(c.ending,0.25,1))
        let base = fade * c.detail * (0.78 + 0.34*c.intensity)
        // A single, persistent school of points migrates between habitats.
        // Even the first frame of each new chapter inherits the positions,
        // energy and velocity of the closing tableau.
        func place(_ s: Scene, _ i: Int, _ t: CGFloat) -> CGPoint {
            let fraction = CGFloat((i*7)%16)/16
            let k = CGFloat(2 + s.formation % 5)
            let phi = turn * fraction + c.bearing
            let beat = 0.37*t + 0.27*CGFloat(s.encounter) + phi
            let a = phi + t * (0.26 + 0.033 * k)
            let r: CGFloat, b: CGFloat
            switch s.motion {
            case 0: r = 0.13 + 0.53*fraction; b = a + k * phi
            case 1: r = 0.45 + 0.21*sin(k*beat); b = a
            case 2: r = 0.13 + 0.52*abs(cos(k*phi*0.5 + 0.23*t)); b = a+0.3*sin(beat)
            case 3: r = 0.48 + 0.14*cos(3*beat); b = phi + 0.72*sin(k*beat)*fraction
            case 4: r = 0.34 + 0.3*sin(beat*2); b = a+2.2*cos(beat*2)
            case 5: r = 0.32 + 0.26*abs(sin(3*beat)); b = a+sin(0.45*t + phi*k)
            case 6: r = 0.22 + 0.16*CGFloat(i%3) + 0.084*sin(k*beat); b = a + (i%2 == 0 ? 0.53 : -0.53)*t
            default: r = 0.33 + 0.28*cos(beat); b = a + k*r*2.8
            }
            let f = CGFloat(s.formation)
            let tilt = 0.31*f, depth = 0.45 + 0.5*abs(cos(tilt*1.7))
            let x = cos(b)*r, y = sin(b)*r*depth + 0.055*sin(k*b+beat)
            return c.point(x*cos(tilt)-y*sin(tilt),x*sin(tilt)+y*cos(tilt))
        }
        func site(_ i: Int,_ t: CGFloat) -> CGPoint {
            let p = place(scene,i,t)
            return handoff > 0 ? p.toward(place(next,i,t),handoff) : p
        }
        // Gather, contact, exchange and release. The cargo changes hands
        // at the crest. Scales and branching do not grow the layer count.
        let growth = sin(.pi*age), exchange = ramp(age,0.22,0.62)*(1-ramp(age,0.62,0.95))
        let reach = c.minor * (0.027 + 0.048*growth) * base
        for i in 0..<n {
            let p = site(i,t), q = site(i,t-0.11*c.direction)
            let a = atan2(p.y-q.y,p.x-q.x)
            let w = base * c.clear(p,radius:3) * (0.79+0.35*sin(t*2+CGFloat(i)))
            guard w > 0.02 else { continue }
            let size = min(17,reach)*(0.78+0.34*c.sample(i+2044))
            let path = i%3 == 0 ? c.heat : c.light
            switch mode {
            case .storm:
                path.blade(q,p,1.45*w,-2*growth)
                c.glint.shard(p.radial(a,2*w),q,0.42*w)
            case .nature:
                let flap = 0.6 + 0.39*sin(t*14 + CGFloat(i))
                for side in [-1.0,1.0] as [CGFloat] {
                    path.blade(p,p.radial(a+side*flap*1.72,size),w*1.7,side)
                }
                c.glint.bead(p,0.9*w)
            case .fire:
                c.heat.blade(q,p,w*1.4)
                c.light.bead(p,1.8*w); c.glint.bead(p,w)
            }
            guard growth>0.01 else {continue}
            let s = scene.encounter
            let j = (i+1+scene.formation%6)%16
            let other = site(j,t)
            let lift = w*growth, u = min(1,age*1.74)
            switch (mode,s) {
            case (.nature,0),(.nature,1): // pods open in two waves
                let petal = size*growth
                for k in 0..<(3+s) {
                    let b = a + CGFloat(k)*turn/CGFloat(3+s)
                    c.heat.blade(p,p.radial(b,petal),lift*1.3)
                }
                c.glint.bead(p.radial(a+t*0.3,petal*1.8),lift)
            case (.nature,2),(.nature,3): // stems knit into a canopy
                c.dark.blade(p,other,1.2*lift,-size)
                c.light.blade(p,p.toward(other,u),0.7*lift,size)
                c.heat.bead(p.toward(other,u),lift*2.4)
            case (.nature,4),(.nature,5): // crossing ripples and reeds
                if i%3 == 0 {
                    for k in 0...4 {
                        let b = a+CGFloat(k)*1.26
                        c.pearl.blade(p.radial(b,size),p.radial(b+1.25,size),0.6*lift,2*growth)
                    }
                }
                c.heat.shard(p,p.radial(a+CGFloat(s),size*1.3),lift)
            case (.nature,_): // pollen follows the travelling flock
                for k in 1...3 {
                    let b = CGFloat(k)
                    c.heat.bead(p.radial(a+3+sin(beat(i,b,t)),size*b),lift*(1.8-0.4*b))
                }
            case (.storm,0),(.storm,1): // arc front
                let knee = p.toward(other,0.51).radial(a+1.3,9*sin(CGFloat(i)+floor(t*8))*growth)
                c.light.shard(p,knee,lift); c.glint.shard(knee,other,0.8*lift)
            case (.storm,2),(.storm,3): // hail sheds a second core
                c.pearl.shard(p,p.radial(a+2.5,size*2),lift)
                c.glint.bead(p.toward(center,exchange*0.68),lift*1.6)
            case (.storm,4),(.storm,5): // double vortex
                let eye = c.polar(t*0.6+(i%2==0 ? .pi : 0),0.26)
                path.blade(p,eye,0.76*lift,size*1.6)
            case (.storm,_): // aurora
                c.pearl.blade(p,p.radial(-1.57+0.22*sin(t),size*2),lift*1.8,2)
                c.glint.blade(p,other,0.48*lift,size)
            case (.fire,0),(.fire,1):
                c.heat.blade(p,other,lift*0.95,size); c.glint.bead(p.toward(other,u),lift*2)
            case (.fire,2),(.fire,3):
                c.dark.bead(p,size*growth); c.heat.blade(p,q,lift*1.5,5)
            case (.fire,4),(.fire,5):
                path.shard(p,p.radial(a,size*2),lift*1.4); c.glint.shard(p,center,lift*0.63)
            default:
                c.pearl.blade(p,p.toward(center,exchange),lift*1.4,-size*2)
                c.heat.bead(p,size*growth*0.49)
            }
        }
    }
    enum Mode { case storm, nature, fire }
    private func beat(_ i:Int, _ k:CGFloat, _ t:CGFloat) -> CGFloat { t + CGFloat(i)*2.1+k*1.2 }
}
