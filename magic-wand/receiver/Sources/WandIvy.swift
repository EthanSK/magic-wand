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
    private let capacity = 48
    private var shoots = [CALayer]()
    private var visible = 0
    private var anchor: CGPoint?
    private var anchorLength: CGFloat = 0
    private var lastTime: Double?
    private var shown = false

    init(directory: URL? = nil) {
        atlas = directory.map { Self.read($0.appendingPathComponent("Ivy.png")) } ?? Self.shared
        for stem in [bark, tendril] {
            stem.fillColor = nil
            stem.lineCap = .round
            stem.lineJoin = .round
            garden.addSublayer(stem)
        }
        bark.strokeColor = CGColor(srgbRed: 0.104, green: 0.227, blue: 0.041, alpha: 0.90)
        bark.lineWidth = 2.35
        tendril.strokeColor = CGColor(srgbRed: 0.78, green: 0.89, blue: 0.32, alpha: 0.91)
        tendril.lineWidth = 1.02
    }

    func clear() {
        guard shown else { return }
        garden.isHidden = true
        bark.path = nil
        tendril.path = nil
        while visible > 0 { visible -= 1; shoots[visible].isHidden = true }
        anchor = nil
        anchorLength = 0
        lastTime = nil
        shown = false
    }

    private func sprout(_ i: Int, at point: CGPoint, angle: CGFloat, width: CGFloat, amount: CGFloat) {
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
        let pose = CGAffineTransform(a: -v, b: u, c: u, d: v, tx: 0, ty: 0)
        if leaf.affineTransform() != pose { leaf.setAffineTransform(pose) }
        let alpha = Float(min(1, 1.8 * amount))
        if leaf.opacity != alpha { leaf.opacity = alpha }
        if leaf.isHidden { leaf.isHidden = false }
    }

    /// Oldest to newest, in the same coordinates as the coloured ribbons.
    /// Corners come from the trail's existing turn detector. The caller already
    /// disables implicit animations in its transaction for each painted frame.
    func show(points: [CGPoint], turn: [CGPoint], time: Double, below: CALayer, scale: CGFloat) {
        guard atlas != nil, let world = below.superlayer, points.count > 1,
              let head = points.last, time.isFinite else { clear(); return }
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
        guard length > 6 else { clear(); return }
        anchorLength = origin ?? length
        anchor = head
        lastTime = time
        if garden.superlayer !== world { world.insertSublayer(garden, below: below) }
        if !shown { garden.isHidden = false; shown = true }
        if bark.contentsScale != scale { bark.contentsScale = scale; tendril.contentsScale = scale }
        let oldCount = visible
        visible = 0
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
                stem.addLine(to: CGPoint(x: x + nx*twist, y: y + ny*twist))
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
            walked += size
        }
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
        if visible < oldCount {
            for i in visible..<oldCount { shoots[i].isHidden = true }
        }
        bark.path = stem
        tendril.path = thread
    }
}
