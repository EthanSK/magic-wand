// Compare paths rather than colour samples so a recolour alone cannot
// pass for a new habitat or storm. Display origins may be negative. — GPT-6.3 Astra
private let screen = CGRect(x: -1280, y: -96, width: 1280, height: 800)
private let origin = CGPoint(x: screen.midX, y: screen.midY)
private let opening: [CGPoint] = (0..<16).map { i in
    let angle = CGFloat(i) * .pi / 8
    return CGPoint(x: 0.55 * cos(angle), y: 0.48 * sin(angle) + 0.05 * sin(3 * angle))
}

private struct Drawing {
    let paths: [CGMutablePath]
    let extent: CGRect
    let elements: Int
    init(_ green: Bool, _ seed: Int, _ laps: CGFloat, time: CGFloat = 7, hand: CGFloat = 1,
         radius: CGFloat = 104, display: CGRect = screen, ending: CGFloat = 0, energy: CGFloat = 0.8,
         pointer: CGPoint = origin.offset(129, 0), loop: [CGPoint] = opening) {
        let fit = CGAffineTransform(a: radius * 1.21, b: 0.12 * radius, c: 0.12 * radius,
                                    d: radius, tx: origin.x, ty: origin.y)
        let c = WandSpellCanvas(fit: fit, minor: radius, progress: laps, time: time, direction: hand,
                                seed: seed, thread: loop, pointer: pointer, display: display,
                                ending: ending, intensity: energy, simple: radius < 40)
        if green { WandNatureSpell.draw(c) } else { WandStormSpell.draw(c) }
        paths = [c.night, c.pearl, c.heat, c.light, c.dark, c.glint]
        var count = 0, bounds = CGRect.null
        for path in paths where !path.isEmpty {
            path.applyWithBlock { _ in count += 1 }
            bounds = bounds.union(path.boundingBoxOfPath)
        }
        precondition(count < 5000, "the drawing grew without a bound")
        precondition(bounds.isNull || (bounds.width.isFinite && bounds.height.isFinite))
        extent = bounds
        elements = count
    }
    func matches(_ other: Drawing) -> Bool {
        zip(paths, other.paths).allSatisfy { $0 == $1 }
    }
}

// The cloud deck, beetle wings and their highlights overlap other
// paths of the same colour. Opposing windings would cut out clear holes. — GPT-6.3 Astra
for blade in [true, false] {
    let ink = CGMutablePath(), a = CGPoint(x: -5, y: 0), b = CGPoint(x: 5, y: 0)
    ink.bead(.zero, 2)
    if blade { ink.blade(a, b, 3) } else { ink.shard(a, b, 3) }
    precondition(ink.contains(.zero))
}

for green in [false, true] {
    precondition(Drawing(green, 4, 0).elements == 0)
    let first = Drawing(green, 31, 7)
    precondition(first.elements > 30 && !first.matches(Drawing(green, 31, 2)))
    precondition(!first.matches(Drawing(green, 31, 7, time: 7.1)))
    precondition(!first.matches(Drawing(green, 31, 7, hand: -1)))
    precondition(!first.matches(Drawing(green, 31, 7, loop: Array(opening.dropFirst()))))
    var previous = first
    var shapes = Set<Int>()
    for seed in 32...95 {
        let next = Drawing(green, seed, 7)
        precondition(!next.matches(previous))
        shapes.insert(next.elements)
        previous = next
    }
    precondition(shapes.count >= 4, "cast variations should change the shapes")
    precondition(first.matches(Drawing(green, 31, 7)), "skipping frames changed the cast")
    for laps: CGFloat in [1, 6, 20, 83, 5000] {
        for strength: CGFloat in [0.08, 0.99] {
            let end = Drawing(green, 33, laps, ending: 0.41, energy: strength)
            precondition(end.elements > 0 && !end.matches(Drawing(green, 33, laps)))
            precondition(Drawing(green, 33, laps, ending: 1, energy: strength).elements == 0)
        }
        let small = Drawing(green, 275, laps, radius: 27, display: .zero, loop: [])
        precondition(small.elements > 0 && small.extent.width < 125)
        let normal = Drawing(green, 33, laps)
        precondition(screen.insetBy(dx: -12, dy: -12).contains(normal.extent))
    }
    let quiet = Drawing(green, 31, 7, ending: 0.38, energy: 0.06)
    let intense = Drawing(green, 31, 7, ending: 0.38, energy: 0.99)
    precondition(!quiet.matches(intense))
    let mature = Drawing(green, 31, 22)
    if green {
        precondition(mature.extent.width > screen.width * 0.94)
        precondition(Drawing(true, 31, 22, display: .zero).extent.width < 300)
        let corner = CGPoint(x: screen.minX + 40, y: screen.minY + 8)
        precondition(!mature.matches(Drawing(true, 31, 22, pointer: corner)))
    } else {
        precondition(mature.extent.width < 325)
    }
}
print("replayed both spell journeys")
