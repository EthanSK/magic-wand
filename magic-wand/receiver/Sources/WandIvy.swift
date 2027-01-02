import Foundation
import CoreGraphics
import ImageIO
import QuartzCore

/// The Realivy-inspired vine follows the HUD trail's deposited Quartz points.
/// The renderer owns time, mode changes and clearing. No timer or extra input tap.
final class WandIvy {
    private static func read(_ url: URL?) -> CGImage? {
        guard let url, let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0,
                    [kCGImageSourceShouldCacheImmediately: true] as CFDictionary),
              image.width == 3 * image.height else { return nil }
        return image
    }
    private static let shared = read(Bundle.main.url(forResource: "Ivy", withExtension: "png", subdirectory: "SpellArt")
                                     ?? Bundle.main.url(forResource: "Ivy", withExtension: "png"))
    private let atlas: CGImage?
    private let garden = CALayer()
    private let bark = CAShapeLayer(), tendril = CAShapeLayer()
    private var woody = false
    private let green = CGColor(srgbRed: 0.104, green: 0.227, blue: 0.041, alpha: 0.90)
    private let chestnut = CGColor(srgbRed: 0.46, green: 0.25, blue: 0.105, alpha: 0.97)
    private let capacity = 48
    private var shoots = [CALayer]()
    private var visible = 0
    private var anchor: CGPoint?
    private var anchorLength: CGFloat = 0
    private var lastTime: Double?
    private var shown = false
    private var earth: Soil?      // made the first time a style asks for it

    init(directory: URL? = nil) {
        atlas = directory.map { Self.read($0.appendingPathComponent("Ivy.png")) } ?? Self.shared
        for stem in [bark, tendril] {
            stem.fillColor = nil
            stem.lineCap = .round
            stem.lineJoin = .round
            garden.addSublayer(stem)
        }
        bark.strokeColor = green
        bark.lineWidth = 2.35
        tendril.strokeColor = CGColor(srgbRed: 0.78, green: 0.89, blue: 0.32, alpha: 0.91)
        tendril.lineWidth = 1.02
    }

    func clear() {
        guard shown else { return }
        garden.isHidden = true
        clearStem()
        while visible > 0 { visible -= 1; shoots[visible].isHidden = true }
        shown = false
    }

    private func clearStem() {
        bark.path = nil
        tendril.path = nil
        anchor = nil
        anchorLength = 0
        lastTime = nil
        earth?.clear()
    }

    struct Airborne {
        let point: CGPoint
        let age, span, phase, size: CGFloat
    }

    private func sprout(_ i: Int, at point: CGPoint, angle: CGFloat, width: CGFloat, amount: CGFloat,
                        fold: CGFloat = 1, opacity: Float = 1) {
        guard visible < capacity, amount > 0.025 else { return }
        if visible == shoots.count {
            let sprite = CALayer()
            sprite.contents = atlas
            sprite.bounds = CGRect(x: 0, y: 0, width: 1, height: 1)
            sprite.minificationFilter = .trilinear
            garden.addSublayer(sprite)
            shoots.append(sprite)
        }
        let leaf = shoots[visible]
        visible += 1
        let box = CGRect(x: CGFloat(i)/3, y: 0, width: 1.0/3, height: 1)
        if leaf.contentsRect != box {
            leaf.contentsRect = box
            // The panel flips its parent to Quartz Y-down. Reflect the bitmap
            // locally about the petiole so the vein always meets the stem.
            leaf.anchorPoint = CGPoint(x: 0.5, y: i == 2 ? 0.5 : 0.2)
        }
        if leaf.position != point { leaf.position = point }
        let extent = width * amount
        let u = cos(angle) * extent, v = sin(angle) * extent
        let pose = CGAffineTransform(a: -v * fold, b: u * fold, c: u, d: v, tx: 0, ty: 0)
        if leaf.affineTransform() != pose { leaf.setAffineTransform(pose) }
        let alpha = Float(min(1, 1.8 * amount)) * opacity
        if leaf.opacity != alpha { leaf.opacity = alpha }
        if leaf.isHidden { leaf.isHidden = false }
    }

    /// Oldest to newest, in the same coordinates as the coloured ribbons.
    /// Corners come from the trail's existing turn detector. The caller already
    /// disables implicit animations in its transaction for each painted frame.
    func show(points: [CGPoint], turn: [CGPoint], time: Double, below: CALayer, scale: CGFloat,
              falling: [Airborne] = [], woody: Bool = false, soil: Bool = false) {
        guard atlas != nil, let world = below.superlayer, time.isFinite,
              points.count > 1 || !falling.isEmpty else { clear(); return }
        if garden.superlayer !== world { world.insertSublayer(garden, below: below) }
        // Ethan: "little like particles of mud, like earth". Soil replaces the
        // brown streak, so the living green stem comes back underneath it.
        let earthen = woody && soil, streak = woody && !soil
        if self.woody != streak {
            self.woody = streak
            bark.strokeColor = streak ? chestnut : green
            bark.lineWidth = streak ? 3.3 : 2.35
        }
        if !earthen { earth?.clear() }
        if !shown { garden.isHidden = false; shown = true }
        if bark.contentsScale != scale { bark.contentsScale = scale; tendril.contentsScale = scale }
        let oldCount = visible
        visible = 0
        // Ethan likes the turn shedding ivy. Keep the same leaf and stem root
        // as it banks, even after the vine has gone. No extra animation clock.
        for f in falling {
            let bank = f.phase + f.age * (5.4 + 0.42 * f.phase)
            let pitch = 0.38 + 0.62 * abs(cos(bank))
            let angle = f.phase + 0.68 * sin(bank) + 1.55 * f.age
            let fade = min(1, max(0, (1 - f.age / f.span) * 3.5))
            sprout(f.phase > .pi ? 1 : 0, at: f.point, angle: angle,
                   width: f.size, amount: min(1, f.age * 24), fold: pitch, opacity: Float(fade * fade * (3 - 2 * fade)))
        }
        defer {
            if visible < oldCount {
                for i in visible..<oldCount { shoots[i].isHidden = true }
            }
        }
        guard points.count > 1, let head = points.last else { clearStem(); return }
        let first = max(0, points.count - 160)
        let end = points.count - 1
        var length: CGFloat = 0
        var start = end
        var origin: CGFloat?
        // Work from the tip backwards. Keep a shared knot's distance as the
        // oldest samples expire, so existing leaves don't slide up the vine.
        let continued = lastTime.map { time >= $0 && time - $0 < 0.3 } ?? false
        for i in stride(from: end, through: first, by: -1) {
            let p = points[i]
            guard p.x.isFinite, p.y.isFinite else { clear(); return }
            if i < end {
                let q = points[i+1]
                let step = hypot(p.x - q.x, p.y - q.y)
                if step > 200 || length + step > 720 { break }
                length += step
            }
            if continued && origin == nil && p == anchor { origin = anchorLength + length }
            start = i
        }
        guard length > 6 else { clearStem(); return }
        let formerLength = anchorLength, formerTime = lastTime
        anchorLength = origin ?? length
        var ground: Soil?
        if earthen {
            let bed = earth ?? Soil(in: garden, below: bark)
            earth = bed
            ground = bed
            var speed: CGFloat = 0
            if origin != nil, let formerTime {
                speed = (anchorLength-formerLength)/CGFloat(max(1.0/240,time-formerTime))
            } else {
                bed.clear()      // a new stroke, a jump or a long pause
            }
            bed.begin(time: time, tail: anchorLength-length, reach: anchorLength, speed: speed, scale: scale)
        }
        anchor = head
        lastTime = time
        let stem = CGMutablePath(), thread = CGMutablePath()
        stem.move(to: points[start])
        thread.move(to: points[start])
        var walked = anchorLength - length
        let spacing: CGFloat = 19
        var node = Int(floor(walked/spacing)) + 1
        for i in (start+1)...end {
            let a = points[i-1], b = points[i]
            let dx = b.x - a.x, dy = b.y - a.y
            let size = hypot(dx,dy)
            if size < 0.001 { continue }
            let nx = -dy/size, ny = dx/size
            let count = min(18, Int(ceil(size/7)))
            for sample in 1...count {
                let t = CGFloat(sample)/CGFloat(count)
                let twist = sin((walked + size*t)*0.226)*1.07
                let x = a.x + dx*t, y = a.y + dy*t
                // Ethan wants a streak of real wood in the shaft. Let it
                // twist just outside the green core, opposite the hot sap,
                // tapering back into the vine before the aiming tip.
                let u = walked + size*t
                let grain = streak ? min(1,(anchorLength-u)/25) * (2.7 + 0.65*sin(u*0.047)) : 0
                stem.addLine(to: CGPoint(x: x + nx*(twist-grain), y: y + ny*(twist-grain)))
                thread.addLine(to: CGPoint(x: x - nx*twist, y: y - ny*twist))
            }
            while CGFloat(node)*spacing <= walked+size {
                let arc = CGFloat(node)*spacing
                let offset = (arc-walked)/size
                let p = CGPoint(x: a.x + dx*offset, y: a.y + dy*offset)
                let behind = anchorLength - arc
                let growth = min(1, (behind-9)/23, (length-behind)/20)
                let side: CGFloat = node.isMultiple(of: 2) ? 1 : -1
                let young = node % 3 == 1
                let heading = atan2(dy,dx) + side*(1.86+0.35*sin(CGFloat(node)*4.2))
                let width: CGFloat = (young ? 14 : 22) + 2*cos(CGFloat(node)*2.6)
                sprout(young ? 1 : 0, at: p, angle: heading, width: width, amount: growth)
                node += 1
            }
            ground?.scatter(from: a, along: walked, tx: dx/size, ty: dy/size, size: size)
            walked += size
        }
        ground?.draw(head: head)
        // Extra shoots flare from a fast change of direction. Leave the area
        // around the live pointer clear even on a tight return through a corner.
        for pivot in turn.suffix(4) {
            guard pivot.x.isFinite, pivot.y.isFinite else { continue }
            let travel = hypot(pivot.x - head.x, pivot.y - head.y)
            guard travel > 18 else { continue }
            let angle = (pivot.x * 0.73 + pivot.y * 0.19).truncatingRemainder(dividingBy: .pi*2)
            let amount = min(1, (travel-18)/24)
            sprout(0, at: pivot, angle: angle, width: 26, amount: amount)
            sprout(1, at: pivot, angle: angle+1.93, width: 18, amount: amount)
        }
        bark.path = stem
        tendril.path = thread
    }

    /// Crumbs of earth the vine pulls up as it grows, by Claude Opus. Ethan:
    /// "that should have been little like particles of mud, like earth".
    ///
    /// A clump belongs to a fixed distance along the stem and remembers only
    /// where and when it came up. Its grains follow from its number, so nothing
    /// crawls or reshuffles. Everything is batched into four paths under the stem.
    private final class Soil {
        private struct Clump {
            let slot, count: Int
            let arc: CGFloat
            let origin: CGPoint
            let tx, ty, side, carry: CGFloat
            let born: Double
        }

        private let shade = CAShapeLayer(), loam = CAShapeLayer()
        private let clay = CAShapeLayer(), glint = CAShapeLayer()
        private var clumps = [Clump]()
        private var active = false
        private var salt: UInt32 = 0x51f15e
        private var slot = 0
        private var due: CGFloat = 0
        private var fresh = true
        private var time = 0.0
        private var tail: CGFloat = 0, reach: CGFloat = 0, carry: CGFloat = 0
        private let spacing: CGFloat = 19       // one gap between two leaves

        init(in garden: CALayer, below stem: CALayer) {
            clumps.reserveCapacity(40)
            shade.fillColor = CGColor(srgbRed: 0.145, green: 0.082, blue: 0.043, alpha: 0.70)
            loam.fillColor = CGColor(srgbRed: 0.375, green: 0.240, blue: 0.142, alpha: 0.97)
            clay.fillColor = CGColor(srgbRed: 0.535, green: 0.352, blue: 0.208, alpha: 0.96)
            glint.fillColor = CGColor(srgbRed: 0.770, green: 0.590, blue: 0.390, alpha: 0.86)
            for layer in [shade, loam, clay, glint] { garden.insertSublayer(layer, below: stem) }
        }

        func clear() {
            guard active else { return }
            active = false
            clumps.removeAll(keepingCapacity: true)
            shade.path = nil; loam.path = nil; clay.path = nil; glint.path = nil
            salt = salt &+ 0x6d2b79f5           // the next stroke gets other ground
        }

        private static func mix(_ n: Int, _ salt: UInt32) -> UInt32 {
            var x = UInt32(truncatingIfNeeded: n) &* 0x9e3779b9 &+ salt
            x ^= x >> 16
            x &*= 0x7feb352d
            x ^= x >> 15
            x &*= 0x846ca68b
            return x ^ (x >> 16)
        }
        private static func part(_ h: UInt32, _ shift: UInt32) -> CGFloat {
            CGFloat((h >> shift) & 255)/255
        }
        // Just past a leaf's stalk, where that leaf leans away from the gap.
        private func distance(_ n: Int) -> CGFloat {
            (CGFloat(n) + 0.32 + 0.28*Self.part(Self.mix(n &* 8, salt), 0))*spacing
        }

        func begin(time: Double, tail: CGFloat, reach: CGFloat, speed: CGFloat, scale: CGFloat) {
            self.time = time; self.tail = tail; self.reach = reach
            carry = min(9, max(0, speed)*0.011)
            fresh = !active
            if fresh { active = true; slot = max(0, Int(floor(tail/spacing))); due = distance(slot) }
            while due <= tail { slot += 1; due = distance(slot) }
            if shade.contentsScale != scale {
                for layer in [shade, loam, clay, glint] { layer.contentsScale = scale }
            }
        }

        /// Lay any clump whose place falls on this piece of stem, once the
        /// growing tip is clear of it.
        func scatter(from a: CGPoint, along walked: CGFloat, tx: CGFloat, ty: CGFloat, size: CGFloat) {
            while due <= walked+size && due <= reach-12 {
                let h = Self.mix(slot &* 8, salt)
                // About a third of the gaps stay bare.
                if Self.part(h, 8) > 0.34 && clumps.count < 40 {
                    let d = due-walked
                    // When soil joins a vine that's already there, it has
                    // mostly settled. It doesn't all burst out at once.
                    let past = fresh ? Double(min(1.6, (reach-due)/480)) : 0
                    clumps.append(Clump(slot: slot, count: 1+Int(Self.part(h, 16)*3.99), arc: due,
                                        origin: CGPoint(x: a.x+tx*d, y: a.y+ty*d), tx: tx, ty: ty,
                                        side: slot.isMultiple(of: 2) ? 1 : -1, carry: carry, born: time-past))
                }
                slot += 1
                due = distance(slot)
            }
        }

        func draw(head: CGPoint) {
            let end = tail
            clumps.removeAll { $0.arc <= end }
            guard !clumps.isEmpty else {
                shade.path = nil; loam.path = nil; clay.path = nil; glint.path = nil
                return
            }
            let dark = CGMutablePath(), body = CGMutablePath()
            let warm = CGMutablePath(), light = CGMutablePath()
            for clump in clumps {
                // Goes with the vine at one end and stays off the tip at the other.
                let hold = min(1, (clump.arc-tail)/26, (reach-clump.arc-10)/14)
                guard hold > 0 else { continue }
                let held = hold*hold*(3-2*hold)
                for j in 0..<clump.count {
                    let h = Self.mix(clump.slot &* 8 &+ j &+ 1, salt)
                    let k = Self.mix(Int(h), salt)
                    let age = CGFloat(time-clump.born) - 0.09*Self.part(h, 0)
                    guard age > 0 else { continue }
                    let kind = Self.part(h, 8), heft = Self.part(h, 16)
                    let clod = j == 0 && kind < 0.42
                    let speck = !clod && j > 0 && kind > 0.38
                    var r: CGFloat = 1.1+0.75*heft
                    if clod { r = 2.2+1.1*heft } else if speck { r = 0.5+0.45*heft }

                    // Thrown on by the stroke, slowed by the air, then it drops.
                    let slow = 1-exp(-6.5*age)
                    let loose = Self.part(k, 0) > (clod ? 0.8 : 0.55)
                    let place = Self.part(k, 8)-0.5, push = 0.35+0.65*Self.part(k, 16)
                    let along: CGFloat = 8*place + clump.carry*push*slow
                    let way = speck && Self.part(k, 24) > 0.78 ? -clump.side : clump.side
                    let spread = Self.part(h, 24)
                    let out: CGFloat = way*(2.6 + 6.4*spread*slow)
                    let q = 2.1*age, sink = q*q/(1+q*q)
                    let fall = (loose ? 8+9*heft : 1.5)*sink
                    let x = clump.origin.x + clump.tx*along - clump.ty*out
                    let y = clump.origin.y + clump.ty*along + clump.tx*out + fall

                    r *= held*min(1, 11*age)
                    if loose {
                        let left = 1-min(1, max(0, (age-0.75)/0.6))
                        r *= left*left*(3-2*left)
                    }
                    let dx = x-head.x, dy = y-head.y
                    if abs(dx) < 24 && abs(dy) < 24 { r *= min(1, max(0, (hypot(dx,dy)-14)/9)) }
                    guard r > 0.28 else { continue }

                    let spin = 6.283*Self.part(k, 24) + 2.4*(Self.part(k, 16)-0.5)*slow
                    let c = cos(spin), s = sin(spin)
                    let form = Int(h & 3)
                    if speck {
                        WandEarth.add(1+form, to: h & 4 == 0 ? body : warm, x: x, y: y, radius: r, c: c, s: s)
                        continue
                    }
                    // Lit from the upper left, whichever way it has rolled.
                    WandEarth.add(form, to: dark, x: x+0.24*r, y: y+0.38*r, radius: 1.1*r, c: c, s: s)
                    WandEarth.add(form, to: clod || h & 4 == 0 ? body : warm, x: x, y: y, radius: r, c: c, s: s)
                    if clod {
                        // A paler lump still stuck to it breaks up the outline.
                        WandEarth.add(form+1, to: warm, x: x-0.30*r, y: y-0.20*r, radius: 0.60*r, c: -s, s: c)
                    }
                    if r > 0.8 {
                        WandEarth.add(3, to: light, x: x-0.34*r, y: y-0.42*r, radius: 0.27*r, c: c, s: s)
                    }
                }
            }
            shade.path = dark; loam.path = body; clay.path = warm; glint.path = light
        }
    }
}

/// Five broken outlines, shared by both vines. All wind the same way, so
/// overlapping grains join up instead of cutting holes in each other.
private enum WandEarth {
    private static let rings: [[(CGFloat, CGFloat)]] = [
        [(1.02,0.08),(0.52,0.71),(-0.10,0.86),(-0.83,0.49),(-0.92,-0.22),(-0.28,-0.60),(0.41,-0.93)],
        [(0.94,-0.18),(0.80,0.52),(0.24,0.40),(0.02,0.93),(-0.66,0.70),(-1.04,0.02),(-0.55,-0.74),(0.33,-0.80)],
        [(1.10,0.20),(0.10,0.75),(-0.90,0.35),(-0.70,-0.60),(0.50,-0.70)],
        [(1.00,-0.10),(0.35,0.55),(-0.80,0.50),(-1.05,-0.15),(-0.10,-0.62)],
        [(0.75,0.35),(0.20,1.00),(-0.60,0.62),(-0.78,-0.30),(-0.05,-0.95),(0.85,-0.50)]
    ]
    private static let forms: [[CGPoint]] = rings.map { ring in ring.map { CGPoint(x: $0.0, y: $0.1) } }

    static func add(_ form: Int, to path: CGMutablePath, x: CGFloat, y: CGFloat,
                    radius: CGFloat, c: CGFloat, s: CGFloat) {
        let u = c*radius, v = s*radius
        var open = false
        for p in forms[form] {
            let q = CGPoint(x: x + p.x*u - p.y*v, y: y + p.x*v + p.y*u)
            if open { path.addLine(to: q) } else { path.move(to: q); open = true }
        }
        path.closeSubpath()
    }
}

/// The circle Ethan draws while reviewing changes, by Claude Opus. "a thin,
/// subtle, elegant green line", "maybe with some small leaves trailing", "like
/// little bits of mud".
///
/// It draws in a 112-point square, y down. The caller owns progress, timing and
/// placement. The bright end lays a trail and, when it turns back, takes that
/// trail up again before starting the other way. Leaves and crumbs have fixed
/// places on the ring. They show as the trail passes and go when it leaves.
final class WandReviewVine {
    let layer = CALayer()

    private let ring = CAShapeLayer(), trail = CAShapeLayer(), lead = CAShapeLayer()
    private let foliage = CAShapeLayer(), crumbs = CAShapeLayer()
    private let centre: CGFloat = 56, radius: CGFloat = 37
    private let longest: CGFloat = 2.3
    private var last: CGFloat?
    private var way: CGFloat = 1
    private var tail: CGFloat = 0       // radians behind the tip, signed by direction
    private var pixels: CGFloat = 0

    // Uneven on purpose. Each leaf has an angle, a size and a side of the ring.
    private static let leaves: [(at: CGFloat, size: CGFloat, side: CGFloat)] = [
        (0.35,7.0,1), (1.66,5.6,-1), (2.80,6.6,1), (4.19,5.4,-1), (5.27,7.2,1)
    ]
    private static let specks: [(at: CGFloat, size: CGFloat, off: CGFloat)] = [
        (0.05,0.75,-3.1), (0.82,1.15,2.9), (0.97,0.65,4.6), (2.13,0.95,-3.4), (2.41,0.60,2.7),
        (3.34,1.20,-2.9), (3.52,0.70,-4.8), (4.70,0.90,3.3), (5.72,1.05,-3.2), (5.90,0.60,-4.9)
    ]

    init() {
        layer.frame = CGRect(x: 0, y: 0, width: 112, height: 112)
        layer.isHidden = true
        layer.allowsGroupOpacity = false      // fade the five lines directly
        ring.path = CGPath(ellipseIn: CGRect(x: centre-radius, y: centre-radius,
                                             width: 2*radius, height: 2*radius), transform: nil)
        ring.fillColor = nil
        ring.lineWidth = 0.75
        ring.strokeColor = CGColor(srgbRed: 0.36, green: 0.58, blue: 0.28, alpha: 0.30)
        crumbs.fillColor = CGColor(srgbRed: 0.52, green: 0.35, blue: 0.21, alpha: 0.85)
        foliage.fillColor = CGColor(srgbRed: 0.31, green: 0.54, blue: 0.20, alpha: 0.84)
        trail.fillColor = CGColor(srgbRed: 0.34, green: 0.58, blue: 0.25, alpha: 0.66)
        lead.fillColor = CGColor(srgbRed: 0.37, green: 0.71, blue: 0.24, alpha: 0.95)
        for part in [ring, crumbs, foliage, trail, lead] { layer.addSublayer(part) }
    }

    func clear() {
        last = nil
        guard !layer.isHidden else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer.isHidden = true
        for part in [crumbs, foliage, trail, lead] { part.path = nil }
        CATransaction.commit()
    }

    func show(angle: CGFloat, direction: Int, amount: CGFloat, scale: CGFloat) {
        guard angle.isFinite, amount.isFinite, amount > 0.01 else { clear(); return }
        if direction != 0 { way = direction < 0 ? -1 : 1 }
        let full = 2*CGFloat.pi
        let tip = angle.remainder(dividingBy: full)
        if let last {
            let step = (tip-last).remainder(dividingBy: full)
            if step == 0 && pixels == scale {
                // Only fading. The five paths are already right.
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                layer.opacity = Float(min(1, amount))
                CATransaction.commit()
                return
            }
            if tail*way >= 0 {
                tail = way*min(longest, max(0, abs(tail)+way*step))
            } else {
                // Turned back. Take up the old trail quickly, so the new
                // direction is clear within a small part of a turn.
                tail += way*4*abs(step)
                if tail*way > longest { tail = way*longest }
            }
        } else {
            tail = way*1.1                   // enough to read on the first frame
        }
        last = tip

        let side: CGFloat = tail < 0 ? -1 : 1, length = abs(tail)
        let behind = CGMutablePath(), front = CGMutablePath()
        taper(behind, tip: tip, side: side, length: length, width: 0.95)
        taper(front, tip: tip, side: side, length: min(length, 0.85), width: 1.5)

        let green = CGMutablePath(), brown = CGMutablePath()
        for leaf in Self.leaves {
            let grown = leaf.size*growth(leaf.at, tip, side, length)
            guard grown > 0.6 else { continue }
            // Leans back along the trail, like ivy on a stem growing forwards.
            let root = place(leaf.at, radius)
            let facing: CGFloat = leaf.side < 0 ? leaf.at + CGFloat.pi : leaf.at
            let lean: CGFloat = facing - side*leaf.side*0.75
            let u = cos(lean)*grown, v = sin(lean)*grown
            func at(_ along: CGFloat, _ across: CGFloat) -> CGPoint {
                CGPoint(x: root.x+u*along-v*across, y: root.y+v*along+u*across)
            }
            green.move(to: root)
            green.addCurve(to: at(1,0), control1: at(0.20,0.46), control2: at(0.66,0.34))
            green.addCurve(to: root, control1: at(0.60,-0.26), control2: at(0.24,-0.40))
            green.closeSubpath()
        }
        for (i, speck) in Self.specks.enumerated() {
            let r = speck.size*growth(speck.at, tip, side, length)
            guard r > 0.22 else { continue }
            let p = place(speck.at, radius+speck.off)
            WandEarth.add(i % 5, to: brown, x: p.x, y: p.y, radius: r, c: cos(speck.at), s: sin(speck.at))
        }

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if scale.isFinite, scale > 0, pixels != scale {
            pixels = scale
            layer.contentsScale = scale
            for part in [ring, crumbs, foliage, trail, lead] { part.contentsScale = scale }
        }
        trail.path = behind
        lead.path = front
        foliage.path = green
        crumbs.path = brown
        layer.opacity = Float(min(1, amount))
        layer.isHidden = false
        CATransaction.commit()
    }

    private func place(_ angle: CGFloat, _ r: CGFloat) -> CGPoint {
        CGPoint(x: centre+r*cos(angle), y: centre+r*sin(angle))
    }

    // Nothing right beside the tip, and nothing beyond the end of the trail.
    private func growth(_ at: CGFloat, _ tip: CGFloat, _ side: CGFloat, _ length: CGFloat) -> CGFloat {
        var lag = (side*(tip-at)).truncatingRemainder(dividingBy: 2*CGFloat.pi)
        if lag < 0 { lag += 2*CGFloat.pi }
        let g = min(1, (lag-0.26)/0.40, (length-lag)/0.50)
        return g > 0 ? g*g*(3-2*g) : 0
    }

    // Full width at the tip, down to nothing at the far end. The round nose is
    // part of the same outline, so neither direction can cut a hole in it.
    private func taper(_ path: CGMutablePath, tip: CGFloat, side: CGFloat, length given: CGFloat, width: CGFloat) {
        let length = max(0.05, given)        // a bead while it turns round
        let steps = 20
        for i in 0...steps {
            let u = CGFloat(i)/CGFloat(steps)
            let p = place(tip-side*length*u, radius+width*(1-u))
            if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
        }
        for i in stride(from: steps-1, through: 0, by: -1) {
            let u = CGFloat(i)/CGFloat(steps)
            path.addLine(to: place(tip-side*length*u, radius-width*(1-u)))
        }
        for i in 1...5 {
            let a = CGFloat(i)*CGFloat.pi/6
            path.addLine(to: place(tip+side*width*sin(a)/radius, radius-width*cos(a)))
        }
        path.closeSubpath()
    }
}
