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
        let p = c.progress, scale = c.detail, strength = c.intensity
        let wind = c.direction * (c.time * (1.3 + c.sample(2)) + p * 0.38 + c.ending * 3)
        let bearing = c.bearing, gust = ramp(p, 0, 1.6), burst = c.release
        let season = 14 + 6 * c.sample(1)
        let age = cycle(p / season)
        let gather = ramp(age, 0.045, 0.27), lift = ramp(age, 0.60, 0.84)
        let depth = gather * (1 - lift) * (1 - ramp(c.ending, 0.03, 0.68))
        let eye = ramp(age, 0.49, 0.8) * (1 - ramp(age, 0.88, 1))
        let front = Int(p / season) &* 43
        let funnels = c.simple ? 1 : 1 + Int(2.5 * c.sample(front + 6))
        let count = c.simple ? 5 : 10 + Int(4 * c.sample(9))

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
        let power = ramp(p, 1.6, 4.2) * (0.5 + 0.5 * strength)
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
        let primary = Habitat(rawValue: Int(c.sample(10) * 4))!
        let neighbour = Habitat(rawValue: (primary.rawValue + (c.sample(11) < 0.5 ? 1 : 3)) % 4)!
        let water = ramp(c.progress, 0, 1.8)
        let tide = c.direction * (c.time * 0.42 + 0.12 * c.progress + c.ending)
        let season = 13 + 4 * c.sample(15)
        let seasonAge = cycle(c.progress / season)
        let dusk = 0.5 - 0.5 * cos(.pi * c.progress / season)
        let bloom = ramp(c.progress, 3.5, 8.5) * (0.63 + 0.65 * dusk)
        let flood = c.release
        let bearing = c.bearing
        let islands = primary == .lagoon ? 3 : primary == .marsh ? 5 : 4
        let channel = 0.38 + 0.2 * c.sample(12)
        let retreat = 1 - ramp(c.ending, 0.14, 0.98)
        let size = water * (1 + 0.16 * flood) * (0.62 + 0.38 * retreat)
        let r = size * c.minor
        let center = c.point(0, 0)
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
            let seasonAtBank = c.progress / season + 0.28 * share
            let localAge = cycle(seasonAtBank)
            let wilt = ramp(localAge, 0, 0.15) * (1 - ramp(localAge, 0.89, 1))
            let growth = ramp(c.progress, 0.6 + share * 2, 2.3 + share * 4) * wilt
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
            let length = 0.14 * r * ramp(c.progress, 1.3, 2.8)
            let tail = fish.radial(a - c.direction * 1.57, length)
            c.light.blade(fish, tail, length * 0.19, length * 0.09)
            let fin = a - c.direction * 1.57 + 0.41 * sin(a * 9)
            c.glint.blade(tail, tail.radial(fin - 0.65, length * 0.44), length * 0.08)
            c.glint.blade(tail, tail.radial(fin + 0.65, length * 0.44), length * 0.08)
        }
        if !c.display.isEmpty {
            for i in 0..<(c.simple ? 2 : 6) {
                let habitat = i.isMultiple(of: 2) ? primary : neighbour
                roam(c, i, habitat, bearing)
            }
            if !c.simple && c.progress > 4 {
                for i in 0..<4 {
                    border(c, i, i.isMultiple(of: 2) ? primary : neighbour, retreat)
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

    private static func border(_ c: WandSpellCanvas, _ index: Int, _ habitat: Habitat, _ retreat: CGFloat) {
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
                let width = safe * (1.9 - t) * min(1, growth * 4) * retreat
                c.night.shard(last, joint, width * 1.6)
                c.heat.shard(last, joint, width)
                if !i.isMultiple(of: 2) {
                    let angle = (vertical ? 0.51 : 1.06) + 0.23 * sin(phase + CGFloat(i) + c.time)
                    let heading = atan2(y * sin(angle), x * cos(angle))
                    let spread = ramp(tip - CGFloat(i), -0.5, 1.8)
                    let drift = (1 - retreat) * (12 + 68 * c.sample(index * 13 + i)) * c.intensity
                    let falling = joint.offset(x * sin(phase + t * 3) * drift * 0.55, drift)
                    let length = spread * c.clear(falling, radius: 41) * (34 + 15 * c.sample(index * 19 + i))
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
    private static func roam(_ c: WandSpellCanvas, _ index: Int, _ habitat: Habitat, _ bearing: CGFloat) {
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
        let size = scale * (0.86 + c.sample(id + 6) * 0.3) * visible * c.clear(at, radius: 42)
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
