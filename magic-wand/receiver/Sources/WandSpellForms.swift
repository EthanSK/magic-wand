import Foundation

/// Ethan wants to compare the actual authors of the shapes he casts. Keep each credit
/// tied to its own group rather than relying on the order of a second list in Debug.
/// The caller owns time, choice of opening shape, projection, fades and the trailing forks.
enum WandSpellForms {
    static let names: [String] = chatNames + claudeNames + geminiNames
    static let creators: [String] = Array(repeating: "ChatGPT", count: chatNames.count)
        + Array(repeating: "Claude", count: claudeNames.count)
        + Array(repeating: "Gemini", count: geminiNames.count)

    static func draw(_ id: Int, time: Double, phase: Double,
                     emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        guard names.indices.contains(id), time.isFinite, phase.isFinite else { return }
        if id < chatNames.count {
            chat(id, time, phase, emit)
        } else if id < chatNames.count + claudeNames.count {
            claude(id - chatNames.count, time, phase, emit)
        } else {
            gemini(id - chatNames.count - claudeNames.count, time, phase, emit)
        }
    }
}

/// ChatGPT. Make the mathematical motion legible on a small moving trail.
/// The lines fold into one another rather than erupting at the pointer.
extension WandSpellForms {
    static let chatNames = ["Hopf Links", "Catalan Wing", "Orbit Garden", "Paper Iris", "Trefoil Ribbon"]

    static func chat(_ id: Int, _ time: Double, _ phase: Double,
                     _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        typealias V = SIMD3<Double>
        let tau = 2 * Double.pi
        let t = time, p = phase

        switch id {
        case 0:
            // Hopf fibres are great circles in four dimensions. Twist their common
            // three-sphere through the observer's space and project it from outside.
            let yaw = 0.44 * t + p
            let cy = cos(yaw), sy = sin(yaw)
            let tilt = 0.8 * cos(0.72 * t + p)
            let ct = cos(tilt), st = sin(tilt)
            for j in 0..<7 {
                let az = tau * Double(j) / 7 + 0.51 * t
                let lat = 0.82 + 0.25 * sin(az + 0.81 * t + p)
                let h = cos(lat), k = sin(lat)
                func point(_ i: Int) -> V {
                    let u = tau * Double(i) / 36
                    let x = h * cos(u), y = h * sin(u)
                    let z = k * cos(u + az), w = k * sin(u + az)
                    let q = x * sy + w * cy
                    let scale = 0.82 / (1.31 - q)
                    return V(x * cy - w * sy, y * ct - z * st, y * st + z * ct) * scale
                }
                var from = point(0)
                for i in 1...36 {
                    let to = point(i)
                    emit(from, to, 0.63 + 0.23 * cos(az - t + Double(i) * tau / 36))
                    from = to
                }
            }
        case 1:
            // A Catalan surface has a cusp down the centre. Give the two wings
            // opposite twists so the mesh curls through itself and unrolls again.
            let flex = 0.67 * sin(0.77 * t + p)
            let span = 1.22 + 0.24 * cos(1.07 * t + p)
            func wing(_ a: Double, _ b: Double) -> V {
                let u = Double.pi * a
                let v = b * span
                let c = cosh(v)
                let x = 0.285 * (u - sin(u) * c)
                let y = -0.34 * cos(u) * c
                let z = -1.22 * sin(u / 2) * sinh(v / 2)
                let roll = u * flex + 0.57 * t + p
                let cr = cos(roll), sr = sin(roll)
                let r = y * cr - z * sr, s = y * sr + z * cr
                return V(0.92 * x - 0.39 * s, r, 0.39 * x + 0.92 * s) * 0.84
            }
            for j in -3...3 {
                let b = Double(j) / 3
                var from = wing(-1, b)
                for i in 1...24 {
                    let to = wing(Double(i) / 12 - 1, b)
                    emit(from, to, j == 0 || abs(j) == 3 ? 0.93 : 0.53)
                    from = to
                }
            }
            for j in -6...6 where j != 0 {
                let a = Double(j) / 6
                var from = wing(a, -1)
                for i in 1...8 {
                    let to = wing(a, Double(i) / 4 - 1)
                    emit(from, to, abs(j) == 6 ? 0.76 : 0.35)
                    from = to
                }
            }
        case 2:
            // Rolling circles write a seven-petal hypotrochoid. Each petal
            // lifts one of the small moving elliptical gears out of plane.
            let turn = 0.14 * t + p
            let arc = 0.95 * t + p
            let r = 0.32 + 0.08 * cos(arc)
            func rose(_ u: Double) -> V {
                let v = 6 * u - arc
                return V(0.56 * cos(u) + r * cos(v), 0.56 * sin(u) - r * sin(v),
                         0.23 * sin(3 * u + arc))
            }
            var prev = rose(0)
            for i in 1...98 {
                let u = tau * Double(i) / 98
                let next = rose(u)
                emit(prev, next, 0.82 + 0.16 * cos(7 * u - arc))
                prev = next
            }
            for j in 0..<7 {
                let u = turn + Double(j) * tau / 7
                let center = rose(u)
                let axis = V(cos(u), sin(u), 0)
                let other = V(-sin(u), cos(u), 0)
                let roll = 0.92 * t + 2 * u
                let v = other * cos(roll) + V(0, 0, sin(roll))
                func gear(_ i: Int) -> V {
                    let a = tau * Double(i) / 20
                    return center + axis * (0.14 * cos(a)) + v * (0.22 * sin(a))
                }
                var a = gear(0)
                for i in 1...20 {
                    let b = gear(i)
                    emit(a, b, 0.54 + 0.18 * sin(roll))
                    a = b
                }
                emit(center - 0.22 * v, center + 0.22 * v, 0.38)
            }
        case 3:
            // Folded blades close over a central opening. Neighbouring creases
            // lift at different times like a travelling wave around a paper iris.
            let cycle = 1.06 * t + p
            for j in 0..<8 {
                let a = Double(j) * tau / 8
                let base = a + 0.21 * t + p
                let rise = sin(cycle + a)
                let hole = 0.25 + 0.16 * cos(cycle)
                let turn = 1.29 + 0.43 * sin(cycle)
                func crease(_ i: Int, _ side: Double) -> V {
                    let u = Double(i) / 8, f = sin(Double.pi * u)
                    let radial = hole + (0.94 - hole) * u
                    let ang = base + turn * u + 0.28 * side * f
                    let z = 0.34 * rise * (1 - 2 * u)
                    let fold = f * (0.14 + 0.26 * cos(cycle + a)) * (1 - abs(side))
                    return V(radial * cos(ang), radial * sin(ang), z + fold)
                }
                var left = crease(0, 0), spine = left, right = left
                for i in 1...8 {
                    let l = crease(i, -1), m = crease(i, 0), r = crease(i, 1)
                    emit(left, l, 0.50)
                    emit(spine, m, 0.80 + 0.15 * rise)
                    emit(right, r, 0.50)
                    if i % 2 == 1 {
                        emit(l, m, 0.36)
                        emit(m, r, 0.36)
                    }
                    left = l; spine = m; right = r
                }
            }
        default:
            // A half-twisted double edge closes on the opposite side of a trefoil.
            // Each strand changes place with its neighbour through the knot.
            let pulse = 0.86 * t + p
            let angle = 0.83 * sin(0.59 * t + p)
            let ca = cos(angle), sa = sin(angle)
            func strand(_ i: Int) -> (V, V, V) {
                let u = tau * Double(i) / 84
                let v = 3 * u + pulse
                let theta = 2 * u + 0.48 * sin(v)
                let axis = V(cos(theta), sin(theta) * ca, sin(theta) * sa)
                let up = V(0, -sa, ca)
                let r = 0.60 + (0.22 + 0.09 * cos(pulse)) * cos(v)
                let center = r * axis + up * (0.32 * sin(v))
                let roll = 2.5 * u - 1.22 * t + p
                let normal = axis * (0.105 * cos(roll)) + up * (0.105 * sin(roll))
                return (center - normal, center, center + normal)
            }
            var prev = strand(0)
            for i in 1...84 {
                let next = strand(i)
                emit(prev.0, next.0, 0.85)
                emit(prev.1, next.1, 0.38)
                emit(prev.2, next.2, 0.85)
                if i.isMultiple(of: 2) { emit(next.0, next.2, 0.44) }
                prev = next
            }
        }
    }
}

/// Claude.
extension WandSpellForms {
    static let claudeNames = ["Tesseract Infold", "Golden Six-Cube", "Permutation Engine",
                              "Infinity Inverted", "Endless Simplex"]

    static func claude(_ id:Int, _ time:Double, _ phase:Double, _ emit:(SIMD3<Double>,SIMD3<Double>,Double)->Void) {
        switch id {
        case 0: claudeTesseract(time, phase, emit)
        case 1: claudeSixCube(time, phase, emit)
        case 2: claudePermutations(time, phase, emit)
        case 3: claudeInfinity(time, phase, emit)
        default: claudeSimplex(time, phase, emit)
        }
    }

    // MARK: Shared 4D helpers

    static func claudeTurn(_ p: inout SIMD4<Double>, _ i: Int, _ j: Int, _ c: Double, _ s: Double) {
        let a: Double = p[i]
        let b: Double = p[j]
        p[i] = c * a - s * b
        p[j] = s * a + c * b
    }

    // For points inside the unit 4-ball the result stays within
    // size / sqrt(distance² - 1), so every form below is bounded.
    static func claudeView(_ p: SIMD4<Double>, _ distance: Double, _ size: Double) -> SIMD3<Double> {
        let k: Double = size / max(0.2, distance - p.w)
        return SIMD3<Double>(p.x * k, p.y * k, p.z * k)
    }

    static func claudeEase(_ x: Double) -> Double {
        let t: Double = min(1.0, max(0.0, x))
        return t * t * (3.0 - 2.0 * t)
    }

    // MARK: 0. Tesseract Infold, 32 edges x 8 = 256 segments

    // The cube within a cube turns through the fourth dimension. Mid-form, the
    // turn varies across the solid, so its edges curl inwards, then straighten.
    static func claudeTesseract(_ time: Double, _ phase: Double,
                                _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        let spin: Double = 0.6 * time + phase
        let swell: Double = sin(0.37 * time)
        let fold: Double = swell * swell
        let lean: Double = 0.35 * sin(0.41 * time + phase)
        let cl: Double = cos(lean)
        let sl: Double = sin(lean)

        func place(_ corner: SIMD4<Double>) -> SIMD4<Double> {
            var p = corner
            let a: Double = spin + 2.3 * fold * p.x
            claudeTurn(&p, 2, 3, cos(a), sin(a))
            let b: Double = 1.5 * fold * p.z
            claudeTurn(&p, 1, 3, cos(b), sin(b))
            claudeTurn(&p, 0, 3, cl, sl)
            return p
        }

        for axis in 0..<4 {
            for corner in 0..<16 where corner & (1 << axis) == 0 {
                var p = SIMD4<Double>(repeating: -0.5)
                for k in 0..<4 where corner & (1 << k) != 0 { p[k] = 0.5 }
                var last = place(p)
                var from = claudeView(last, 1.9, 1.6)
                for step in 1...8 {
                    p[axis] = Double(step) * 0.125 - 0.5
                    let next = place(p)
                    let to = claudeView(next, 1.9, 1.6)
                    let depth: Double = 0.25 * (last.w + next.w) + 0.5
                    emit(from, to, 0.34 + 0.6 * depth)
                    last = next
                    from = to
                }
            }
        }
    }

    // MARK: 1. Golden Six-Cube, 192 segments

    // Six dimensions fall into three along the axes of an icosahedron. Each
    // axis also has a golden-ratio twin in the hidden space. Sliding between
    // twins, one axis after another, folds the shell through its own inside.
    static func claudeSixCube(_ time: Double, _ phase: Double,
                              _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        let n: Double = 0.5257311121
        let g: Double = 0.8506508084
        let seen: [SIMD3<Double>] = [
            SIMD3<Double>(0, n, g), SIMD3<Double>(0, n, -g),
            SIMD3<Double>(n, g, 0), SIMD3<Double>(n, -g, 0),
            SIMD3<Double>(g, 0, n), SIMD3<Double>(-g, 0, n)
        ]
        let hidden: [SIMD3<Double>] = [
            SIMD3<Double>(0, g, -n), SIMD3<Double>(0, g, n),
            SIMD3<Double>(g, -n, 0), SIMD3<Double>(g, n, 0),
            SIMD3<Double>(-n, 0, g), SIMD3<Double>(n, 0, g)
        ]

        var axes = [SIMD3<Double>]()
        axes.reserveCapacity(6)
        let base: Double = 0.36 * time + phase
        for i in 0..<6 {
            let beat: Double = 0.8 * time + phase + 1.0471975512 * Double(i)
            let a: Double = base + 0.42 * sin(beat)
            let u: SIMD3<Double> = seen[i] * cos(a)
            let v: SIMD3<Double> = hidden[i] * sin(a)
            axes.append((u + v) * 0.58)
        }

        // Each corner adds one axis to a corner that is already placed.
        var start = SIMD3<Double>(repeating: 0)
        for axis in axes { start -= axis * 0.5 }
        var corners = [SIMD3<Double>](repeating: start, count: 64)
        for mask in 1..<64 {
            let bit = mask.trailingZeroBitCount
            corners[mask] = corners[mask & (mask - 1)] + axes[bit]
        }

        // A slow crest of light climbs from one corner to its opposite.
        for bit in 0..<6 {
            for mask in 0..<64 where mask & (1 << bit) == 0 {
                let level = Double(mask.nonzeroBitCount)
                let crest: Double = 0.5 + 0.5 * cos(1.05 * level - 1.5 * time)
                emit(corners[mask], corners[mask | (1 << bit)], 0.34 + 0.56 * crest)
            }
        }
    }

    // MARK: 2. Permutation Engine, 240 segments

    // Where each of five values sits, for all 120 orderings.
    static let claudePermutationTable: [Int] = {
        var table = [Int]()
        table.reserveCapacity(600)
        for n in 0..<120 {
            var left = [0, 1, 2, 3, 4]
            var rest = n
            while !left.isEmpty {
                let pick = rest % left.count
                rest /= left.count
                table.append(left.remove(at: pick))
            }
        }
        return table
    }()

    // Every ordering of five numbers is a corner in 4D, and every edge swaps
    // two neighbouring values. As the gaps between values close and open in
    // turn, whole families of cells collapse and blossom into new polytopes.
    static func claudePermutations(_ time: Double, _ phase: Double,
                                   _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        var gaps = SIMD4<Double>(repeating: 0)
        for k in 0..<4 {
            let beat: Double = 0.68 * time + phase + 1.5707963268 * Double(k)
            let open: Double = 0.5 + 0.5 * cos(beat)
            gaps[k] = 0.04 + open * open
        }
        var values = [Double](repeating: 0, count: 5)
        var mean: Double = 0
        for k in 0..<4 {
            values[k + 1] = values[k] + gaps[k]
            mean += values[k + 1] * 0.2
        }
        var square: Double = 0
        for k in 0..<5 {
            values[k] -= mean
            square += values[k] * values[k]
        }
        let unit: Double = 1.0 / sqrt(square)

        // Five balanced directions in 4D, turned once and then reused.
        let r2: Double = 1.0 / sqrt(2.0)
        let r6: Double = 1.0 / sqrt(6.0)
        let r12: Double = 1.0 / sqrt(12.0)
        let r20: Double = 1.0 / sqrt(20.0)
        var axes: [SIMD4<Double>] = [
            SIMD4<Double>(r2, r6, r12, r20),
            SIMD4<Double>(-r2, r6, r12, r20),
            SIMD4<Double>(0, -2.0 * r6, r12, r20),
            SIMD4<Double>(0, 0, -3.0 * r12, r20),
            SIMD4<Double>(0, 0, 0, -4.0 * r20)
        ]
        let a: Double = 0.44 * time + phase
        let b: Double = 0.31 * time + 0.5 * phase
        let ca: Double = cos(a), sa: Double = sin(a)
        let cb: Double = cos(b), sb: Double = sin(b)
        for i in 0..<5 {
            claudeTurn(&axes[i], 0, 3, ca, sa)
            claudeTurn(&axes[i], 1, 2, cb, sb)
            claudeTurn(&axes[i], 2, 3, cb, sb)
        }

        let table = claudePermutationTable
        for n in 0..<120 {
            let row = 5 * n
            var p = SIMD4<Double>(repeating: 0)
            for v in 0..<5 { p += axes[table[row + v]] * (values[v] * unit) }
            let from = claudeView(p, 1.8, 1.45)
            for k in 0..<4 {
                let i = table[row + k]
                let j = table[row + k + 1]
                guard i < j else { continue } // Draw each swap once.
                let way: SIMD4<Double> = axes[i] - axes[j]
                let q: SIMD4<Double> = p + way * (gaps[k] * unit)
                let depth: Double = 0.78 + 0.1 * (p.w + q.w)
                let light: Double = (0.24 + 0.68 * gaps[k]) * depth
                emit(from, claudeView(q, 1.8, 1.45), min(1.0, max(0.0, light)))
            }
        }
    }

    // MARK: 3. Infinity Inverted, 15 lines x 20 = 300 segments

    // Fifteen endless straight lines of a cubic lattice, wrapped onto a sphere
    // in 4D. Each closes into a circle through one shared point: infinity.
    // Turning that sphere pulls infinity through the middle of the lattice.
    static func claudeInfinity(_ time: Double, _ phase: Double,
                               _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        let a: Double = 0.5 * time + phase
        let b: Double = 0.34 * time + 0.7
        let ca: Double = cos(a), sa: Double = sin(a)
        let cb: Double = cos(b), sb: Double = sin(b)
        let gap: Double = 0.8 + 0.2 * sin(0.7 * time + phase)
        let slideA: Double = 0.34 * sin(0.62 * time)
        let slideB: Double = 0.34 * sin(0.47 * time + phase)

        for axis in 0..<3 {
            let second = (axis + 1) % 3
            let third = (axis + 2) % 3
            for line in 0..<5 {
                var u: Double = slideA
                var v: Double = slideB
                if line == 1 { u += gap }
                if line == 2 { u -= gap }
                if line == 3 { v += gap }
                if line == 4 { v -= gap }
                let away: Double = u * u + v * v

                var from = SIMD3<Double>(repeating: 0)
                var lastPole: Double = 0
                for step in 0...20 {
                    // Equal angles cover the whole line, including infinity.
                    let angle: Double = Double.pi * (Double(step) * 0.05 - 0.5)
                    let c: Double = cos(angle)
                    let s: Double = sin(angle)
                    let cc: Double = c * c
                    let ss: Double = s * s
                    let inverse: Double = 1.0 / (cc * (1.0 + away) + ss)
                    var p = SIMD4<Double>(repeating: 0)
                    p[axis] = 2.0 * s * c * inverse
                    p[second] = 2.0 * u * cc * inverse
                    p[third] = 2.0 * v * cc * inverse
                    p.w = (ss + cc * (away - 1.0)) * inverse
                    let pole: Double = 0.5 + 0.5 * p.w
                    claudeTurn(&p, 2, 3, ca, sa)
                    claudeTurn(&p, 0, 3, cb, sb)
                    let to = claudeView(p, 1.42, 1.0)
                    if step > 0 {
                        // Dim the meeting point so it never clots into a blob.
                        let near: Double = 0.5 * (pole + lastPole)
                        let fade: Double = near * near * near
                        let lead: Double = line == 0 ? 0.94 : 0.76
                        emit(from, to, max(0.0, min(1.0, lead - 0.54 * fade)))
                    }
                    from = to
                    lastPole = pole
                }
            }
        }
    }

    // MARK: 4. Endless Simplex, 6 shells x 10 edges x 5 = 300 segments

    // The simplest 4D solid holds an upside-down copy of itself, and so on
    // without end. Shells rise from the centre in turn. The twist depends only
    // on distance from the centre, so each shell flows through the same vortex.
    static func claudeSimplex(_ time: Double, _ phase: Double,
                              _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void) {
        let h: Double = 0.5590169944
        let corners: [SIMD4<Double>] = [
            SIMD4<Double>(h, h, h, -0.25), SIMD4<Double>(h, -h, -h, -0.25),
            SIMD4<Double>(-h, h, -h, -0.25), SIMD4<Double>(-h, -h, h, -0.25),
            SIMD4<Double>(0, 0, 0, 1)
        ]
        let coil: Double = 1.25 + 0.55 * sin(0.5 * time + phase)
        let tilt: Double = 0.27 * time + phase
        let ct: Double = cos(tilt)
        let st: Double = sin(tilt)

        func place(_ point: SIMD4<Double>) -> SIMD3<Double> {
            var p = point
            let square: Double = p.x * p.x + p.y * p.y + p.z * p.z + p.w * p.w
            let angle: Double = 0.55 * time + coil * log(square.squareRoot() + 0.08)
            let c: Double = cos(angle)
            let s: Double = sin(angle)
            // Equal turns in two separate planes move every point at once.
            claudeTurn(&p, 0, 3, c, s)
            claudeTurn(&p, 1, 2, c, s)
            claudeTurn(&p, 2, 3, ct, st)
            return claudeView(p, 1.6, 1.62)
        }

        for shell in 0..<6 {
            let travel: Double = 0.085 * time + phase / (2.0 * Double.pi) + Double(shell) / 6.0
            let life: Double = travel - floor(travel)
            let flip: Double = shell % 2 == 0 ? 1.0 : -1.0
            let scale: Double = flip * exp(-2.1 * (1.0 - life))
            // A shell is dark at both ends, where it returns to the centre.
            let glow: Double = claudeEase(life / 0.28) * claudeEase((1.0 - life) / 0.18)
            for i in 0..<4 {
                for j in (i + 1)..<5 {
                    let a: SIMD4<Double> = corners[i] * scale
                    let way: SIMD4<Double> = (corners[j] - corners[i]) * scale
                    var from = place(a)
                    for step in 1...5 {
                        let to = place(a + way * (Double(step) * 0.2))
                        let middle: Double = abs(Double(step) - 3.0) * 0.5
                        emit(from, to, glow * (0.66 + 0.28 * middle))
                        from = to
                    }
                }
            }
        }
    }
}

/// Gemini.
extension WandSpellForms {
    static let geminiNames = [
        "Boy's Surface",
        "Flux Reconnection",
        "Hyperbolic Coral",
        "Optical Caustic",
        "Calabi-Yau Fold"
    ]

    static func gemini(
        _ id: Int,
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        switch id {
        case 0: geminiBoySurface(time, phase, emit)
        case 1: geminiFluxReconnection(time, phase, emit)
        case 2: geminiHyperbolicCoral(time, phase, emit)
        case 3: geminiOpticalCaustic(time, phase, emit)
        default: geminiCalabiYau(time, phase, emit)
        }
    }

    private static func geminiClamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double {
        min(hi, max(lo, v))
    }

    private static func geminiBound(_ p: SIMD3<Double>) -> SIMD3<Double> {
        // Compress only the far end of an excursion, smoothly in every direction.
        let r2 = (p * p).sum()
        guard r2 > 1.44 else { return p }
        let r = sqrt(r2)
        return p * ((1.2 + 0.23 * tanh((r - 1.2) / 0.23)) / r)
    }

    private static func geminiTrig(
        _ rx: Double,
        _ ry: Double,
        _ rz: Double
    ) -> (Double, Double, Double, Double, Double, Double) {
        (cos(rx), sin(rx), cos(ry), sin(ry), cos(rz), sin(rz))
    }

    private static func geminiRotate(
        _ p: SIMD3<Double>,
        _ t: (Double, Double, Double, Double, Double, Double)
    ) -> SIMD3<Double> {
        let y1 = p.y * t.0 - p.z * t.1
        let z1 = p.y * t.1 + p.z * t.0
        let x2 = p.x * t.2 + z1 * t.3
        let z2 = -p.x * t.3 + z1 * t.2
        let x3 = x2 * t.4 - y1 * t.5
        let y3 = x2 * t.5 + y1 * t.4
        return SIMD3<Double>(x3, y3, z2)
    }

    // 0: Boy's Surface (234 segments) — Apery homotopy morphing between Roman cross-cap and Boy's immersion.
    private static func geminiBoyPoint(
        _ u: Double,
        _ v: Double,
        _ alpha: Double
    ) -> (SIMD3<Double>, Double) {
        let rt2 = 1.4142135623730951
        let cu = cos(u)
        let c2u = cu * cu
        let s2u = sin(2.0 * u)
        let cv = cos(v)
        let sv = sin(v)
        let c2v = cos(2.0 * v)
        let s2v = sin(2.0 * v)
        let s3v = sin(3.0 * v)
        let den = 2.0 - alpha * rt2 * s3v * s2u
        let inv = 0.54 / den
        let x = (rt2 * c2u * c2v + cv * s2u) * inv
        let y = (rt2 * c2u * s2v - sv * s2u) * inv
        let z = (3.0 * c2u) * inv - 0.459
        let caustic = geminiClamp((1.35 / den - 0.52) * 0.92, 0.0, 1.0)
        return (SIMD3<Double>(x, y, z), caustic)
    }

    private static func geminiBoySurface(
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        let alpha = 0.56 + 0.36 * sin(0.62 * time + 0.7 * phase)
        let rot = geminiTrig(
            0.55 + 0.32 * sin(0.37 * time + phase),
            0.29 * time + phase,
            0.24 * cos(0.43 * time - 0.5 * phase)
        )

        // 9 meridian ribbons streaming through the triple self-intersection (9 * 18 = 162 segments).
        let meridians = 9
        let mSteps = 18
        for i in 0..<meridians {
            let fi = Double(i)
            let vBase = fi * (Double.pi / Double(meridians)) + 0.24 * time + 0.5 * phase
            var prev = SIMD3<Double>.zero
            var prevC = 0.0
            for k in 0...mSteps {
                let frac = Double(k) / Double(mSteps)
                let u = (-0.48 + 0.96 * frac) * Double.pi
                let v = vBase + 0.22 * sin(2.0 * u - 1.15 * time + fi * 0.7)
                let (raw, c) = geminiBoyPoint(u, v, alpha)
                let pt = geminiBound(geminiRotate(raw, rot))
                if k > 0 {
                    let wave = 0.5 + 0.5 * sin(frac * 6.2831853 - 2.4 * time + fi * 0.9)
                    let lum = geminiClamp(0.22 + 0.48 * (0.5 * (prevC + c)) + 0.30 * wave, 0.14, 1.0)
                    emit(prev, pt, lum)
                }
                prev = pt
                prevC = c
            }
        }

        // 3 breathing closed double-cover latitude loops across all three lobes (3 * 24 = 72 segments).
        let rings = 3
        let rSteps = 24
        for j in 0..<rings {
            let fj = Double(j)
            let uRing = -0.30 + 0.34 * fj + 0.14 * sin(0.85 * time + fj * 2.1 + phase)
            var prev = SIMD3<Double>.zero
            var prevC = 0.0
            for k in 0...rSteps {
                let frac = Double(k) / Double(rSteps)
                let v = frac * (2.0 * Double.pi) + 0.18 * time
                let (raw, c) = geminiBoyPoint(uRing, v, alpha)
                let pt = geminiBound(geminiRotate(raw, rot))
                if k > 0 {
                    let pulse = 0.5 + 0.5 * cos(frac * 18.849556 - 2.1 * time + fj)
                    let lum = geminiClamp(0.32 + 0.46 * (0.5 * (prevC + c)) + 0.22 * pulse, 0.20, 1.0)
                    emit(prev, pt, lum)
                }
                prev = pt
                prevC = c
            }
        }
    }

    // 1: Flux Reconnection (220 segments) — RK2 streamlines of two precessing 3D magnetic dipoles.
    private static func geminiDipoleField(
        _ p: SIMD3<Double>,
        _ p1: SIMD3<Double>,
        _ m1: SIMD3<Double>,
        _ p2: SIMD3<Double>,
        _ m2: SIMD3<Double>,
        _ swirlZ: Double
    ) -> (SIMD3<Double>, Double) {
        let d1 = p - p1
        let r1sq = d1.x * d1.x + d1.y * d1.y + d1.z * d1.z + 0.055
        let inv1 = 1.0 / (r1sq * r1sq * sqrt(r1sq))
        let dot1 = d1.x * m1.x + d1.y * m1.y + d1.z * m1.z
        let b1 = (d1 * (3.0 * dot1) - m1 * r1sq) * inv1

        let d2 = p - p2
        let r2sq = d2.x * d2.x + d2.y * d2.y + d2.z * d2.z + 0.055
        let inv2 = 1.0 / (r2sq * r2sq * sqrt(r2sq))
        let dot2 = d2.x * m2.x + d2.y * m2.y + d2.z * m2.z
        let b2 = (d2 * (3.0 * dot2) - m2 * r2sq) * inv2

        let twist = SIMD3<Double>(-p.y * 0.14, p.x * 0.14, swirlZ * 0.06)
        let b = b1 + b2 + twist
        let mag = sqrt(b.x * b.x + b.y * b.y + b.z * b.z + 1e-6)
        // Relax a field line near cancellation. Normalising a tiny residual
        // to unit magnitude whips its tip across the whole shape in one frame.
        let floor = 1.7 * (inv1 * r1sq + inv2 * r2sq)
        let softened = sqrt(mag * mag + floor * floor + 2.7 * 2.7)
        return (b / softened, mag)
    }

    private static func geminiFluxReconnection(
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        let sep = 0.42 + 0.13 * sin(0.74 * time + phase)
        let orb = 0.38 * time + phase
        let p1 = SIMD3<Double>(sep * cos(orb), sep * sin(orb), 0.16 * sin(0.61 * time + phase))
        let p2 = SIMD3<Double>(
            -p1.x + 0.06 * cos(0.87 * time),
            -p1.y,
            -p1.z - 0.05 * sin(0.53 * time)
        )

        let a1 = 0.86 * time + phase
        let a2 = -0.64 * time + 1.35 * phase + Double.pi
        let t1 = 0.42 * time
        let t2 = 0.51 * time + 0.8
        let m1 = SIMD3<Double>(sin(a1) * cos(t1), cos(a1), sin(a1) * sin(t1))
        let m2 = SIMD3<Double>(sin(a2) * cos(t2), cos(a2), sin(a2) * sin(t2))
        let swirlZ = sin(0.47 * time + phase)

        let rot = geminiTrig(
            0.38 * sin(0.31 * time + phase),
            0.22 * time + 0.7 * phase,
            0.25 * cos(0.29 * time)
        )

        // 10 flux ropes seeded around the moving X-point separator (10 * (11 + 11) = 220 segments).
        let lines = 10
        let halfSteps = 11
        let ds = 0.078
        for i in 0..<lines {
            let fi = Double(i)
            let ang = fi * (2.0 * Double.pi / Double(lines)) + 0.35 * time + phase
            let rad = 0.40 + 0.14 * sin(fi * 1.9 + 0.52 * time)
            let zOff = 0.19 * cos(fi * 1.3 - 0.44 * time + phase)
            let seed = SIMD3<Double>(rad * cos(ang), rad * sin(ang), zOff)

            for dirIdx in 0..<2 {
                let sgn = dirIdx == 0 ? 1.0 : -1.0
                var cur = seed
                var curOut = geminiBound(geminiRotate(cur * 1.15, rot))
                for s in 0..<halfSteps {
                    let (v1, mag1) = geminiDipoleField(cur, p1, m1, p2, m2, swirlZ)
                    let mid = cur + v1 * (0.5 * ds * sgn)
                    let (v2, mag2) = geminiDipoleField(mid, p1, m1, p2, m2, swirlZ)
                    let nxt = cur + v2 * (ds * sgn)
                    let nxtOut = geminiBound(geminiRotate(nxt * 1.15, rot))

                    let u = Double(s + 1) / Double(halfSteps)
                    let tipFade = 1.0 - 0.72 * u * u
                    let fieldGlow = geminiClamp(0.22 * sqrt(0.5 * (mag1 + mag2)), 0.0, 0.55)
                    let pulse = 0.5 + 0.5 * sin(Double(s) * 0.65 - 3.1 * time * sgn + fi)
                    let lum = geminiClamp((0.26 + fieldGlow + 0.26 * pulse) * tipFade, 0.18, 1.0)
                    emit(curOut, nxtOut, lum)

                    cur = nxt
                    curOut = nxtOut
                }
            }
        }
    }

    // 2: Hyperbolic Coral (208 segments) — Negative-curvature multi-harmonic saddle buckling and curl.
    private static func geminiCoralPoint(
        _ r: Double,
        _ theta: Double,
        _ time: Double,
        _ phase: Double
    ) -> (SIMD3<Double>, Double) {
        let w3 = cos(3.0 * theta - 1.15 * time + phase)
        let w5 = cos(5.0 * theta + 1.48 * time - 0.7 * phase)
        let w7 = cos(7.0 * theta - 2.05 * time + 1.3 * phase)
        let r2 = r * r
        let r3 = r2 * r
        let r4 = r2 * r2
        let rad = r * (0.86 + 0.13 * w3 + 0.08 * r * w5)
        let x0 = rad * cos(theta)
        let y0 = rad * sin(theta)
        let z0 = 0.34 * r2 * w3 + 0.25 * r3 * w5 + 0.13 * r4 * w7

        // Peristaltic bending folds opposite ruffled edges smoothly toward each other.
        let fold = 0.56 * sin(0.68 * time + 0.4 * phase)
        let bendA = fold * y0
        let cb = cos(bendA)
        let sb = sin(bendA)
        let bx = x0 * cb - z0 * sb
        let bz = x0 * sb + z0 * cb
        let by = y0 * (1.0 - 0.11 * abs(fold) * y0 * y0)

        let crest = geminiClamp(0.25 + 0.45 * r + 0.30 * abs(0.6 * w3 + 0.4 * w5), 0.15, 1.0)
        return (SIMD3<Double>(bx, by, bz), crest)
    }

    private static func geminiHyperbolicCoral(
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        let rot = geminiTrig(
            0.78 + 0.35 * cos(0.41 * time + phase),
            0.26 * time + phase,
            0.34 * sin(0.33 * time - 0.6 * phase)
        )

        // 4 concentric undulating hyperbolic rim contours (4 * 40 = 160 segments).
        let rings = 4
        let steps = 40
        for j in 0..<rings {
            let r = 0.30 + 0.23 * Double(j)
            var prev = SIMD3<Double>.zero
            var prevC = 0.0
            for k in 0...steps {
                let frac = Double(k) / Double(steps)
                let theta = frac * (2.0 * Double.pi)
                let (raw, c) = geminiCoralPoint(r, theta, time, phase)
                let pt = geminiBound(geminiRotate(raw, rot))
                if k > 0 {
                    let shimmer = 0.5 + 0.5 * sin(theta * 3.0 - 2.3 * time + Double(j))
                    let lum = geminiClamp(0.55 * (prevC + c) * 0.5 + 0.38 * shimmer, 0.16, 1.0)
                    emit(prev, pt, lum)
                }
                prev = pt
                prevC = c
            }
        }

        // 16 spiral geodesic cartilage ribs linking inner collar to outer ruffle (16 * 3 = 48 segments).
        let ribs = 16
        for i in 0..<ribs {
            let base = Double(i) * (2.0 * Double.pi / Double(ribs))
            var prev = SIMD3<Double>.zero
            var prevC = 0.0
            for j in 0..<rings {
                let r = 0.30 + 0.23 * Double(j)
                let theta = base + 0.42 * r * sin(0.75 * time + 2.0 * base + phase)
                let (raw, c) = geminiCoralPoint(r, theta, time, phase)
                let pt = geminiBound(geminiRotate(raw, rot))
                if j > 0 {
                    let lum = geminiClamp(0.18 + 0.58 * (0.5 * (prevC + c)), 0.15, 0.92)
                    emit(prev, pt, lum)
                }
                prev = pt
                prevC = c
            }
        }
    }

    // 3: Optical Caustic (228 segments) — 3D elliptic umbilic and astigmatic ray-inversion envelope.
    private static func geminiOpticalCaustic(
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        let a = 0.46 * sin(0.72 * time + phase)
        let b = 0.38 * cos(0.54 * time - 0.6 * phase)
        let c = 0.42 * sin(0.41 * time + 1.1 * phase)
        let focusZ = 0.22 * sin(0.63 * time + 0.5 * phase)

        let rot = geminiTrig(
            0.62 + 0.34 * sin(0.35 * time + phase),
            0.31 * time + phase,
            0.28 * cos(0.29 * time - 0.4 * phase)
        )

        // 48 converging/inverting optical rays across two coaxial wavefront rings (48 * 4 = 192 segments).
        let raySegs = 4
        for ring in 0..<2 {
            let count = ring == 0 ? 28 : 20
            let r0 = ring == 0 ? 0.64 : 0.40
            let thOff = ring == 0 ? 0.0 : (Double.pi / Double(count)) + 0.22 * time
            for i in 0..<count {
                let th = Double(i) * (2.0 * Double.pi / Double(count)) + thOff
                let x0 = r0 * cos(th)
                let y0 = r0 * sin(th)
                let ax = a * (x0 * x0 - y0 * y0) + b * x0 - c * y0
                let ay = -2.0 * a * x0 * y0 - b * y0 + c * x0

                var prev = SIMD3<Double>.zero
                var prevU = 0.0
                for k in 0...raySegs {
                    let s = -1.0 + 2.0 * Double(k) / Double(raySegs)
                    let u = s - focusZ
                    let aberr = 0.58 + 0.22 * u * u
                    let raw = SIMD3<Double>(-u * x0 + ax * aberr, -u * y0 + ay * aberr, 0.82 * s)
                    let pt = geminiBound(geminiRotate(raw * 0.84, rot))
                    if k > 0 {
                        let uMid = 0.5 * (prevU + u)
                        let focalHeat = exp(-3.4 * uMid * uMid)
                        let shimmer = 0.5 + 0.5 * cos(3.0 * th - 2.2 * time + Double(ring))
                        let ringWeight = ring == 0 ? 0.85 : 1.0
                        let lum = geminiClamp((0.16 + 0.68 * focalHeat + 0.18 * shimmer) * ringWeight, 0.23, 1.0)
                        emit(prev, pt, lum)
                    }
                    prev = pt
                    prevU = u
                }
            }
        }

        // Blazing 3-cusp focal waist envelope at the moving caustic plane (36 segments).
        let waistSegs = 36
        let rW = 0.64
        var prevW = SIMD3<Double>.zero
        for k in 0...waistSegs {
            let th = Double(k) * (2.0 * Double.pi / Double(waistSegs))
            let x0 = rW * cos(th)
            let y0 = rW * sin(th)
            let wx = (a * (x0 * x0 - y0 * y0) + b * x0 - c * y0) * 0.58
            let wy = (-2.0 * a * x0 * y0 - b * y0 + c * x0) * 0.58
            let raw = SIMD3<Double>(wx, wy, 0.82 * focusZ)
            let pt = geminiBound(geminiRotate(raw * 0.84, rot))
            if k > 0 {
                let pulse = 0.5 + 0.5 * sin(3.0 * th + 3.0 * time)
                let lum = geminiClamp(0.68 + 0.32 * pulse, 0.55, 1.0)
                emit(prevW, pt, lum)
            }
            prevW = pt
        }
    }

    // 4: Calabi-Yau Fold (300 segments) — 4D-to-3D projection of complex Fermat quintic z1^5 + z2^5 = 1.
    private static func geminiCalabiPoint(
        _ a: Double,
        _ b: Double,
        _ k1: Int,
        _ k2: Int,
        _ c1: Double,
        _ s1: Double,
        _ c2: Double,
        _ s2: Double,
        _ cb: Double,
        _ sb: Double
    ) -> (SIMD3<Double>, Double) {
        let ep = exp(b)
        let em = exp(-b)
        let ch = 0.5 * (ep + em)
        let sh = 0.5 * (ep - em)
        let ca = cos(a)
        let sa = sin(a)

        let cr = ca * ch
        let ci = -sa * sh
        let sr = sa * ch
        let si = ca * sh

        let r1sq = cr * cr + ci * ci
        let r2sq = sr * sr + si * si
        let m1 = r1sq > 1e-12 ? exp(0.2 * log(r1sq)) : 0.0
        let m2 = r2sq > 1e-12 ? exp(0.2 * log(r2sq)) : 0.0
        let stepAng = 2.0 * Double.pi / 5.0
        let ang1 = 0.4 * atan2(ci, cr) + Double(k1) * stepAng
        let ang2 = 0.4 * atan2(si, sr) + Double(k2) * stepAng

        let u1 = m1 * cos(ang1)
        let v1 = m1 * sin(ang1)
        let u2 = m2 * cos(ang2)
        let v2 = m2 * sin(ang2)

        // Double 4D rotation plus phase slice projection through the hidden fourth axis.
        let ru1 = u1 * c1 - u2 * s1
        let ru2 = u1 * s1 + u2 * c1
        let rv1 = v1 * c2 - v2 * s2
        let rv2 = v1 * s2 + v2 * c2
        let z3 = ru2 * cb - rv2 * sb
        let w4 = ru2 * sb + rv2 * cb

        let den = 2.75 - 0.56 * w4
        let sc = 1.59 / den
        return (SIMD3<Double>(ru1 * sc, rv1 * sc, z3 * sc), w4)
    }

    private static func geminiCalabiYau(
        _ time: Double,
        _ phase: Double,
        _ emit: (SIMD3<Double>, SIMD3<Double>, Double) -> Void
    ) {
        let rot1 = 0.44 * time + phase
        let rot2 = -0.31 * time + 0.7 * phase
        let beta = 0.52 * time - 0.5 * phase
        let c1 = cos(rot1); let s1 = sin(rot1)
        let c2 = cos(rot2); let s2 = sin(rot2)
        let cb = cos(beta); let sb = sin(beta)

        let view = geminiTrig(
            0.46 * sin(0.27 * time + phase),
            0.21 * time + 0.4 * phase,
            0.32 * cos(0.34 * time)
        )

        // 25 complex quintic sheets, each emitting an a-arch and orthogonal b-flare (25 * 12 = 300 segments).
        let segs = 6
        let aLo = 0.0
        let aSpan = 0.50 * Double.pi - aLo
        for k1 in 0..<5 {
            for k2 in 0..<5 {
                let sheetPhase = 0.42 * Double(k1 - k2)
                let bSlice = 0.44 * sin(0.58 * time + phase + sheetPhase)
                var prevA = SIMD3<Double>.zero
                var prevWA = 0.0
                for j in 0...segs {
                    let frac = Double(j) / Double(segs)
                    // Join each sheet to its neighbours at the two branch points,
                    // and join the cross-rib to the arch at its exact midpoint.
                    let a = aLo + aSpan * (0.5 - 0.5 * cos(Double.pi * frac))
                    let bend = bSlice * sin(Double.pi * frac)
                    let (raw, w4) = geminiCalabiPoint(a, bend, k1, k2, c1, s1, c2, s2, cb, sb)
                    let pt = geminiBound(geminiRotate(raw, view))
                    if j > 0 {
                        let depth = geminiClamp(0.45 + 0.34 * (0.5 * (prevWA + w4)), 0.15, 0.95)
                        let pulse = 0.5 + 0.5 * sin(frac * 3.14159265 + 1.8 * time + Double(k1 + k2))
                        let lum = geminiClamp(0.75 * depth + 0.25 * pulse, 0.15, 1.0)
                        emit(prevA, pt, lum)
                    }
                    prevA = pt
                    prevWA = w4
                }

                let aSlice = 0.25 * Double.pi
                var prevB = SIMD3<Double>.zero
                var prevWB = 0.0
                for j in 0...segs {
                    let frac = Double(j) / Double(segs)
                    let b = (frac - 0.5) * 1.56 + bSlice * sin(Double.pi * frac)
                    let (raw, w4) = geminiCalabiPoint(aSlice, b, k1, k2, c1, s1, c2, s2, cb, sb)
                    let pt = geminiBound(geminiRotate(raw, view))
                    if j > 0 {
                        let depth = geminiClamp(0.42 + 0.34 * (0.5 * (prevWB + w4)), 0.14, 0.92)
                        let lum = geminiClamp(depth, 0.24, 0.94)
                        emit(prevB, pt, lum)
                    }
                    prevB = pt
                    prevWB = w4
                }
            }
        }
    }
}
