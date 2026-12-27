import AppKit
import PencilKit
import Vision
import CoreML

/// Keep the last few Draw to Text attempts so an unreadable word can be
/// reproduced. No screen coordinates, target app, keyboard text or clipboard.
/// Only the completed word's latest revision occupies a slot. — GPT-6.3 Astra
final class WandWritingHistory: @unchecked Sendable {
    struct Attempt: Codable {
        let id: UUID
        let date: Date
        let ink: [[[Float]]]
        let result: String?
    }
    private let path: URL
    private let queue = DispatchQueue(label: "wand.writing.history", qos: .utility)
    private let lock = NSLock()
    private var generation: UUID?
    private var fallback = false
    var useSecondReader: Bool { lock.withLock { fallback } }
    private var configured = false
    private var expiry: DispatchWorkItem?
    private let lifetime = 24.0 * 3600
    init(folder: URL) { path = folder.appendingPathComponent("attempts.plist") }
    var ticket: UUID? { lock.withLock { generation } }
    func configure(_ enabled: Bool, secondReader: Bool = false) {
        if #available(macOS 27, *), secondReader { WandInkReader.prepare() }
        lock.withLock {
            fallback = secondReader
            guard !configured || enabled != (generation != nil) else { return }
            configured = true
            generation = enabled ? UUID() : nil
            queue.async { self.update(clear: !enabled) }
        }
    }
    func save(_ strokes: [WandWritingPad.Stroke], result: String?, id: UUID, ticket: UUID?) {
        guard let ticket, let first = strokes.first?.first else { return }
        queue.async {
            guard ticket == self.ticket else { return }
            let ink = strokes.map { line in line.map {
                [Float($0.point.x - first.point.x), Float($0.point.y - first.point.y), Float($0.time - first.time)]
            }}
            self.update(Attempt(id: id, date: Date(), ink: ink, result: result.map {String($0.prefix(1024))}))
        }
    }
    private func update(_ attempt: Attempt? = nil, clear: Bool = false) {
        expiry?.cancel()
        expiry = nil
        let fm = FileManager.default
        if clear { try? fm.removeItem(at: path); return }
        let old = (try? PropertyListDecoder().decode([Attempt].self, from: Data(contentsOf: path))) ?? []
        let now = Date()
        var words = old.filter { $0.date <= now && now.timeIntervalSince($0.date) < lifetime && $0.id != attempt?.id }
        if let attempt { words.append(attempt) }
        if words.count > 5 { words.removeFirst(words.count - 5) }
        guard let oldest = words.first else { try? fm.removeItem(at: path); return }
        let cleanup = DispatchWorkItem { [weak self] in self?.update() }
        expiry = cleanup
        queue.asyncAfter(deadline: .now() + max(1, lifetime + oldest.date.timeIntervalSinceNow), execute: cleanup)
        guard attempt != nil || old.count != words.count else { return }
        do {
            var folder = path.deletingLastPathComponent()
            try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path)
            var attributes = URLResourceValues()
            attributes.isExcludedFromBackup = true
            try folder.setResourceValues(attributes)
            try PropertyListEncoder().encode(words).write(to: path, options: .atomic)
            try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: path.path)
        } catch {
            // A failed private write must never delay, cancel or submit a word.
            try? fm.removeItem(at: path)
        }
    }
}

/// PencilKit sometimes returns an empty result when the handwriting service
/// fails. Give Vision a second, local look at just the ink on white paper.
/// This is never a screenshot or a crop of what the user was writing over.
enum WandInkReader {
    // One picture gave Vision one chance. Writing in the air wobbles, slopes
    // and leans, and a small change to the picture can turn a blank into a
    // word. So draw the same ink a few ways and see which reading keeps coming
    // back. The first is the ink exactly as drawn, so tidying up that spoils a
    // word can still be outvoted. — Claude Opus 5.6
    private struct Look {
        let passes: Int, level: Bool, upright: Bool, weight: CGFloat, margin: CGFloat
        var cursive = false
    }
    private static let looks = [
        Look(passes: 0, level: false, upright: false, weight: 1, margin: 50),
        Look(passes: 12, level: true, upright: true, weight: 0.75, margin: 70),
        Look(passes: 12, level: false, upright: false, weight: 0.6, margin: 90),
        Look(passes: 30, level: true, upright: false, weight: 1, margin: 50),
        Look(passes: 4, level: true, upright: true, weight: 1.25, margin: 90)
    ]
    private static let joinedLooks = [
        Look(passes: 4, level: false, upright: false, weight: 1, margin: 64, cursive: true),
        Look(passes: 12, level: false, upright: false, weight: 0.75, margin: 64, cursive: true)
    ]
    private struct Vote { let key: String; var text: String, best: Float, support: Float }
    // A weak answer seen once is a guess, so leave it out. Stop early once two
    // pictures agree strongly. They share the same ink, so that is support for
    // a suggestion, never proof. Ethan still sees it before anything is typed.
    private static let enough: Float = 0.5, settled: Float = 1.5
    private static let patience = 5.0
    private static let lane = DispatchQueue(label: "wand.ink.reader", qos: .userInitiated)

    // Vision can compile a model for 30–55 seconds even after accepting CPU
    // selection. Start once in the background when enabled. Exercise the same
    // request with synthetic marks, never the user's ink or on-screen content.
    private static let startup: DispatchGroup = {
        let group = DispatchGroup()
        lane.async(group: group) {
            autoreleasepool {
                let marks = (0..<5).map { n -> [CGPoint] in
                    let x = CGFloat(n * 60)
                    return [CGPoint(x: x, y: 10), CGPoint(x: x + 22, y: 90), CGPoint(x: x + 50, y: 0)]
                }
                if let image = picture(marks, weight: 0.08, margin: 50) { recognize(image) }
            }
        }
        return group
    }()
    static func prepare() { _ = startup }

    typealias Stroke = WandWritingPad.Stroke

    // A page can be read as just its first word. A pause is ambiguous
    // (think of dotting an i). Require clear space between bodies of ink
    // as well. Measure the gap in letter heights, independent of zoom.
    static func groups(_ strokes: [Stroke]) -> [[Stroke]] {
        guard strokes.count > 1 else { return strokes.isEmpty ? [] : [strokes] }
        let bounds = strokes.map { stroke in
            stroke.reduce(CGRect.null) { rect, sample in
                let p = sample.point
                guard abs(p.x) < 1e6 && abs(p.y) < 1e6 else { return rect }
                return rect.union(CGRect(origin: p, size: .zero))
            }
        }
        let heights = bounds.filter { !$0.isNull && $0.height > 0 }.map(\.height).sorted()
        guard heights.count > 1 else { return [strokes] }
        let height = heights[heights.count * 2 / 3]
        var result = [[Stroke]](), boxes = [CGRect]()
        var lastTime: Double?
        for (stroke, box) in zip(strokes, bounds) {
            guard let first = stroke.first, let last = stroke.last, !box.isNull else { continue }
            let body = box.height >= 0.3 * height
            if !body, let index = boxes.lastIndex(where: {
                !$0.isNull && $0.insetBy(dx: -0.22 * height, dy: -0.85 * height).intersects(box)
            }) {
                // A dot or cross added late belongs to the word beneath it.
                result[index].append(stroke)
                if index == boxes.count - 1 { lastTime = last.time }
                continue
            }
            var split = false
            if body, let previous = boxes.last, !previous.isNull, let then = lastTime,
               first.time - then >= 1.0 {
                let right = box.minX - previous.maxX
                let vertical = max(box.minY - previous.maxY, previous.minY - box.maxY)
                split = right > 0.45 * height || vertical > 0.32 * height
            }
            if result.isEmpty || split { result.append([]); boxes.append(.null) }
            let i = result.count - 1
            result[i].append(stroke)
            if body { boxes[i] = boxes[i].union(box) }
            lastTime = last.time
        }
        return result
    }

    struct Page {
        let text: String?
        var fallback = false
        var incomplete: String? = nil
    }

    // Keep writing order. Never let a missing word turn a partial reading
    // into text the user can submit. Give the whole page one final chance.
    static func page(_ strokes: [Stroke], primary: String?,
                     recognize: ([Stroke]) -> String?) -> Page {
        let pieces = groups(strokes)
        func covers(_ value: String?) -> Bool {
            guard let value else { return false }
            return value.split(whereSeparator: { $0.isWhitespace }).count >= max(1, pieces.count)
        }
        if covers(primary) { return Page(text: primary) }
        if pieces.count < 2 { return Page(text: recognize(strokes), fallback: true) }
        let parts = pieces.map { group in
            recognize(group)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        }
        if !parts.contains("") { return Page(text: parts.joined(separator: " "), fallback: true) }
        let whole = recognize(strokes)
        if covers(whole) { return Page(text: whole, fallback: true) }
        let preview = parts.allSatisfy(\.isEmpty) ? nil : parts.map { $0.isEmpty ? "…" : $0 }.joined(separator: " ")
        return Page(text: nil, fallback: true, incomplete: preview)
    }

    /// Wait off the input and main threads. Give recognition its own budget
    /// after startup, so a first stroke still gets all its views.
    static func readPage(_ strokes: [Stroke], primary: String?, weight: CGFloat = 0.08) -> Page {
        var deadline: DispatchTime?
        return page(strokes, primary: primary) { group in
            if deadline == nil {
                guard startup.wait(timeout: .now() + 75) == .success else {
                    deadline = .now()
                    return nil
                }
                deadline = .now() + patience
            }
            guard let deadline, DispatchTime.now() < deadline, !Task.isCancelled else { return nil }
            return readGroup(group, weight: weight, before: deadline)
        }
    }

    static func read(_ strokes: [Stroke], weight: CGFloat = 0.08) -> String? {
        readPage(strokes, primary: nil, weight: weight).text
    }

    private static func readGroup(_ strokes: [Stroke], weight: CGFloat, before deadline: DispatchTime) -> String? {
        // A broken point would crash the bitmap size below. Drop it, keep the rest.
        let drawn = strokes.map { stroke in
            stroke.map(\.point).filter { abs($0.x) < 1e6 && abs($0.y) < 1e6 }
        }.filter { !$0.isEmpty }
        guard let whole = measure(drawn) else { return nil }
        var length: CGFloat = 0
        for line in drawn {
            for (a, b) in zip(line, line.dropFirst()) { length += hypot(b.x - a.x, b.y - a.y) }
        }
        let step = max(whole.size / 60, length / 12000)
        let even = drawn.map { spaced($0, step: step) }
        var views = looks
        let joined = even.count == 1 ? cursiveAlternative(even[0]) : nil
        // Keep the original vote. A second strong vote from the very same
        // outline must not end the search before the alternative has a turn.
        if joined != nil { views.insert(contentsOf: joinedLooks, at: 1) }
        var votes: [Vote] = []
        for look in views {
            if Task.isCancelled || DispatchTime.now() >= deadline { break }
            var lines: [[CGPoint]]
            if look.cursive, let joined {
                lines = [smoothed(joined, passes: look.passes)]
            } else {
                lines = look.passes == 0 ? drawn : even.map { smoothed($0, passes: look.passes) }
            }
            if look.level {
                let k = slope(lines)
                lines = lines.map { $0.map { CGPoint(x: $0.x, y: $0.y - k * $0.x) } }
            }
            if look.upright {
                let k = lean(lines)
                lines = lines.map { $0.map { CGPoint(x: $0.x - k * $0.y, y: $0.y) } }
            }
            guard let image = picture(lines, weight: weight * look.weight, margin: look.margin) else { continue }
            var seen = Set<String>()
            for (text, confidence) in suggestions(image, before: deadline) {
                // Count Hello and hello together, once per picture. Only
                // English was asked for, so another alphabet is a misread.
                let key = text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
                guard !key.isEmpty, text.unicodeScalars.allSatisfy({ !$0.properties.isAlphabetic || $0.value < 0x250 }),
                      seen.insert(key).inserted else { continue }
                if let i = votes.firstIndex(where: { $0.key == key }) {
                    votes[i].support += confidence
                    if confidence > votes[i].best { votes[i].best = confidence; votes[i].text = text }
                } else {
                    votes.append(Vote(key: key, text: text, best: confidence, support: confidence))
                }
            }
            if votes.contains(where: { $0.support >= settled }) { break }
        }
        guard let best = votes.max(by: { $0.support < $1.support }), best.support >= enough else { return nil }
        return best.text
    }

    private static func recognize(_ image: CGImage, using request: VNRecognizeTextRequest = VNRecognizeTextRequest()) {
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["en-US"]
        request.usesLanguageCorrection = true
        if #available(macOS 14, *), let devices = try? request.supportedComputeStageDevices {
            for (stage, choices) in devices {
                for device in choices {
                    if case .cpu = device {
                        request.setComputeDevice(device, for: stage)
                        break
                    }
                }
            }
        }
        _ = try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    }

    private static func suggestions(_ image: CGImage, before deadline: DispatchTime) -> [(text: String, confidence: Float)] {
        let request = VNRecognizeTextRequest()
        let job = DispatchWorkItem { recognize(image, using: request) }
        lane.async(execute: job)
        guard job.wait(timeout: deadline) == .success else {
            job.cancel() // Only drops one that hasn't started.
            return []
        }
        let found = request.results ?? []
        if found.count == 1 {
            // Its second and third choices count for less, but they can match
            // another picture's first.
            return found[0].topCandidates(3).enumerated().map { (text: $1.string, confidence: $1.confidence / Float($0 + 1)) }
        }
        let parts = found.compactMap { $0.topCandidates(1).first }
        return [(text: parts.map(\.string).joined(separator: " "), confidence: parts.map(\.confidence).min() ?? 0)]
    }

    /// `size` is about one line of writing. A stray dot or a word stepping down
    /// the screen makes the whole page taller, and must not shrink the letters.
    private static func measure(_ lines: [[CGPoint]]) -> (origin: CGPoint, width: CGFloat, height: CGFloat, size: CGFloat)? {
        var lo = CGPoint(x: CGFloat.infinity, y: CGFloat.infinity), hi = CGPoint(x: -CGFloat.infinity, y: -CGFloat.infinity)
        var largest: CGFloat = 0
        for line in lines {
            guard var a = line.first else { continue }
            var b = a
            for p in line {
                a.x = min(a.x, p.x); a.y = min(a.y, p.y)
                b.x = max(b.x, p.x); b.y = max(b.y, p.y)
            }
            lo.x = min(lo.x, a.x); lo.y = min(lo.y, a.y)
            hi.x = max(hi.x, b.x); hi.y = max(hi.y, b.y)
            largest = max(largest, b.x - a.x, b.y - a.y)
        }
        let width = hi.x - lo.x, height = hi.y - lo.y
        guard max(width, height) >= 1 else { return nil }
        var size = height
        if largest > WandWritingButtons.dotReach { size = min(size, largest * 1.5) }
        return (lo, width, height, max(size, width / 40, 1))
    }

    /// Give joined-up writing a second interpretation without changing the ink.
    /// A fast downstroke can overshoot the rest of the line. A finishing flick
    /// after a closed loop can look like a whole extra stroke. Work in units of
    /// letter height on evenly spaced points, regardless of screen or sample rate.
    static func cursiveAlternative(_ points: [CGPoint]) -> [CGPoint]? {
        guard let box = measure([points]), box.width > box.height, box.height > 0 else { return nil }
        let h = box.height, left = box.origin.x
        // Find the bottom turns. Ignore small reversals within a stroke.
        var bottoms: [Int] = []
        var turn = 0, descending = true
        for i in points.indices.dropFirst() {
            let dy = points[i].y - points[turn].y
            if descending ? dy > 0 : dy < 0 { turn = i }
            else if abs(dy) > h * 0.12 {
                if descending { bottoms.append(turn) }
                descending.toggle()
                turn = i
            }
        }
        guard bottoms.count >= 4, let first = bottoms.first else { return nil }
        let levels = bottoms.dropFirst().map { points[$0].y }.sorted()
        let base = levels[levels.count / 2]
        let aligned = bottoms.filter { abs(points[$0].y - base) < h * 0.08 }
        guard aligned.count >= 3, let start = aligned.first, let end = aligned.last,
              points[end].x - points[start].x > box.width * 0.45,
              points[first].x - left < h * 0.16, points[0].y < base - h * 0.45,
              points[first].y - base > h * 0.18,
              let up = (first..<start).first(where: { points[$0].y <= base }),
              points[up].x - left < h * 0.22 else { return nil }
        var copy = points
        for i in 0..<up { copy[i].y = min(copy[i].y, base) }

        // Only consider an upturned exit to the right of a completed loop.
        // Compare the two sides above the loop's bottom, not the bottom itself.
        let bottom = aligned[aligned.count - 2]
        let before = aligned[aligned.count - 3]
        let tip = points[points.count - 1]
        guard tip.y < base - h * 0.12, tip.x > points[bottom].x + h * 0.2,
              end - bottom > 3 else { return copy }
        let entry = points[before..<bottom].suffix(80).filter {
            $0.y < base - h * 0.18 && $0.x > points[bottom].x + h * 0.06
        }
        guard !entry.isEmpty else { return copy }
        for i in (bottom+1)..<end {
            let p = points[i]
            guard p.y < base - h * 0.18, tip.x > p.x + h * 0.1,
                  entry.contains(where: { hypot(p.x - $0.x, p.y - $0.y) < h * 0.06 }) else { continue }
            return Array(copy[...i])
        }
        return copy
    }

    /// Evenly spaced points. Report times aren't used, so a late or bunched
    /// reading can't change the smoothing.
    private static func spaced(_ line: [CGPoint], step: CGFloat) -> [CGPoint] {
        guard var last = line.first else { return [] }
        var out = [last], carried: CGFloat = 0
        for p in line.dropFirst() {
            var gap = hypot(p.x - last.x, p.y - last.y)
            while carried + gap >= step {
                let t = (step - carried) / gap
                last = CGPoint(x: last.x + (p.x - last.x) * t, y: last.y + (p.y - last.y) * t)
                out.append(last)
                gap = hypot(p.x - last.x, p.y - last.y)
                carried = 0
            }
            carried += gap
            last = p
        }
        if let end = line.last, out.last != end { out.append(end) }
        return out
    }

    private static func smoothed(_ line: [CGPoint], passes: Int) -> [CGPoint] {
        guard line.count > 2 else { return line }
        var out = line
        for _ in 0..<passes {
            var before = out[0]
            for i in 1..<out.count - 1 {
                let here = out[i], after = out[i + 1]
                out[i] = CGPoint(x: (before.x + 2 * here.x + after.x) / 4, y: (before.y + 2 * here.y + after.y) / 4)
                before = here
            }
        }
        return out
    }

    /// How far the line of writing climbs or drops. Ink collects in the fewest
    /// rows when a line is level. A letter or two has no line to follow.
    private static func slope(_ lines: [[CGPoint]]) -> CGFloat {
        guard let box = measure(lines), box.width > box.size else { return 0 }
        let all = Array(lines.joined())
        let some = stride(from: 0, to: all.count, by: max(1, all.count / 1500)).map { all[$0] }
        func sharpness(_ k: CGFloat) -> Int {
            var rows: [Int: Int] = [:]
            for p in some {
                rows[Int(((p.y - k * p.x) * 16 / box.size).rounded(.down)), default: 0] += 1
            }
            return rows.values.reduce(0) { $0 + $1 * $1 }
        }
        var best: CGFloat = 0, top = sharpness(0)
        for i in 1...12 {
            for k in [CGFloat(i) * 0.05, CGFloat(i) * -0.05] {
                let score = sharpness(k)
                if score > top { top = score; best = k }
            }
        }
        return best
    }

    /// Downstrokes carry the slant of joined writing.
    private static func lean(_ lines: [[CGPoint]]) -> CGFloat {
        var across: CGFloat = 0, down: CGFloat = 0
        for line in lines {
            for (a, b) in zip(line, line.dropFirst()) where b.y - a.y > abs(b.x - a.x) * 0.5 {
                across += b.x - a.x; down += b.y - a.y
            }
        }
        return down > 0 ? max(-0.7, min(0.7, across / down)) : 0
    }

    private static func picture(_ lines: [[CGPoint]], weight: CGFloat, margin: CGFloat) -> CGImage? {
        guard let box = measure(lines) else { return nil }
        let scale = min(120 / box.size, 1800 / max(1, box.width), 600 / max(1, box.height))
        let width = Int(ceil(box.width * scale + margin * 2)), height = Int(ceil(box.height * scale + margin * 2))
        guard let page = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                                   space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return nil }
        page.setFillColor(gray: 1, alpha: 1)
        page.fill(CGRect(x: 0, y: 0, width: width, height: height))
        page.setStrokeColor(gray: 0, alpha: 1)
        page.setLineWidth(max(2, box.size * scale * weight))
        page.setLineCap(.round); page.setLineJoin(.round)
        func point(_ p: CGPoint) -> CGPoint {
            CGPoint(x: margin + (p.x - box.origin.x) * scale, y: CGFloat(height) - margin - (p.y - box.origin.y) * scale)
        }
        for line in lines {
            guard let start = line.first.map(point) else { continue }
            page.move(to: start)
            page.addLine(to: CGPoint(x: start.x + 0.01, y: start.y)) // So a dot still shows.
            for p in line.dropFirst() { page.addLine(to: point(p)) }
            page.strokePath()
        }
        return page.makeImage()
    }
}


/// Ethan's "both left buttons". Start from a real all-up frame, never a
/// reconstructed press. A chord owns both releases, in either order. No timer
/// competes with a quick dot, screenshot or HUD press. — GPT-6.3 Astra
struct WandWritingButtons {
    enum Action: Equatable { case pass, consume, open, down, up, undo, submit, lift, discardStroke, lower }
    private var previous = 0
    private var armed = false
    private(set) var draining = false
    private(set) var drawing = false
    private var fromHUD = false
    private var penDownAt: Double?
    // Ethan: "exit draw mode with a double click of the HUD button".
    // Never hold back the pen to decide. A HUD tap can move the pen a long
    // way. Use the cadence of two quick presses, not dot size, in that case.
    private var hudDownAt: Double?
    private struct HUDTap {
        let down: Double, up: Double, moved: Bool
    }
    private var hudTap: HUDTap?
    private var hudTravel = CGPoint.zero
    private var leftDot = false

    mutating func cancelExit() {
        hudDownAt = nil
        hudTap = nil
    }

    mutating func noteMotion(_ x: Double, _ y: Double) {
        // In a two-key chord session the HUD key is Undo. Pen motion
        // between the keys carries no information about this shortcut.
        guard fromHUD, hudDownAt != nil, !leftDot else { return }
        hudTravel.x += x
        hudTravel.y += y
        leftDot = hypot(hudTravel.x, hudTravel.y) > Self.dotReach
    }

    mutating func exitOnDoubleClick(down: Bool, at now: Double, tapLimit: Double,
                                    interval: @autoclosure () -> Double) -> Bool {
        if down, previous == 0 {
            if let last = hudTap, now < last.up || now - last.up > interval() { hudTap = nil }
            hudDownAt = now
            hudTravel = .zero
            leftDot = false
        } else if !down, previous == 2, let start = hudDownAt {
            hudDownAt = nil
            guard now >= start, now - start < tapLimit else { cancelExit(); return false }
            if let first = hudTap {
                // Dots keep the full system double-click window. If a
                // press drew a line, require a tight pair of taps. Do not
                // let a pause between two genuine strokes close the page.
                let quickPair = first.up - first.down < 0.15 && now - start < 0.15 &&
                    start - first.up <= 0.18 && now - first.down <= 0.36
                if (!first.moved && !leftDot) || quickPair { cancelExit(); return true }
            }
            hudTap = HUDTap(down: start, up: now, moved: leftDot)
        }
        return false
    }

    static let dotReach: CGFloat = 24
    private(set) var lifted = false
    var allowsScreenshot: Bool { armed && !draining }
    // The mouse starts writing immediately. Only the same press can turn
    // into a shortcut. A speech press later in a word stays dictation.
    func canPair(at now: Double, overlap: Double) -> Bool {
        guard drawing else { return true }
        guard let start = penDownAt, now >= start else {return false}
        return now <= start + overlap
    }

    /// Only a fresh press starts one. `chord` means the router has already
    /// taken the mouse button for the shortcut. The top-left key on its own
    /// needs the pen up. In a session opened by both left keys, it is the pen.
    func startsScreenshot(top: Bool, chord: Bool) -> Bool {
        top && previous & 1 == 0 && allowsScreenshot && (chord || (fromHUD && !drawing))
    }

    /// Everything held now belongs to the screenshot. The pen needs all of it
    /// up first, so no release can draw, click or insert.
    mutating func lift() {
        cancelExit()
        drawing = false
        draining = true
        lifted = true
    }
    /// True once, when the pencil can come back.
    mutating func lower() -> Bool {
        guard lifted, !draining else { return false }
        lifted = false
        return true
    }

    mutating func beginFromHUD() {
        // The HUD has already consumed the opening press and release.
        self = WandWritingButtons()
        fromHUD = true
    }

    mutating func cancel() {
        cancelExit()
        fromHUD = false
        drawing = false
        draining = previous != 0
        armed = false
        lifted = false
    }

    mutating func route(top: Bool, bottom: Bool, synthetic: Bool, eligible: Bool, open: Bool, mouse: Bool = false, now: Double? = nil) -> Action {
        if synthetic { return open || draining ? .consume : .pass }
        let keys = (top ? 1 : 0) | (bottom ? 2 : 0) | ((open || draining) && mouse ? 4 : 0)
        defer { previous = keys }
        if keys == 0 { armed = eligible || open }
        if draining {
            if keys == 0 { draining = false }
            return .consume
        }
        if !open && !eligible { armed = false; return .pass }
        // Keep the old pen key. Overlapping it with the switch must still
        // produce exactly one stroke. Neither release can click underneath.
        if open && (fromHUD || mouse || previous & 4 != 0) {
            let pen = mouse || (fromHUD ? bottom : top)
            if pen && !drawing { penDownAt = mouse ? now : nil; drawing = true; return .down }
            if !pen && drawing { drawing = false; return .up }
            return .consume
        }
        if keys == 3 && armed && previous != 3 {
            draining = true
            drawing = false
            return open ? .submit : .open
        }
        guard open else { return .pass }
        if keys == 1 && previous != 1 { drawing = true; return .down }
        if drawing && !top { drawing = false; return .up }
        if previous == 2 && keys == 0 { return .undo }
        return .consume
    }
}

struct WandWritingPad {
    struct Sample {
        let point: CGPoint
        let time: Double
    }
    typealias Stroke = [Sample]
    static let size = CGSize(width: 832, height: 292)
    static let origin = CGPoint(x: 96, y: 148)
    var tip = origin
    private(set) var canvas = size
    mutating func place(in size: CGSize, at start: CGPoint) {
        canvas = size
        tip = start
        move(0,0,0)
    }
    private(set) var attempt = UUID()
    private(set) var strokes: [Stroke] = []
    private(set) var current: Stroke = []
    private(set) var revision = 0
    private(set) var preview = ""
    // An incomplete reading is for display only. It must never be accepted
    // as part of the draft by Space, New line or Submit.
    private(set) var partial: String?
    private(set) var limitReached = false
    private var count = 0
    // Only a lifted pen may leave the paper for the buttons below it.
    // Reaching the bottom of a stroke must never submit the word.
    var overPaper: Bool { tip.y < canvas.height }
    mutating func move(_ dx: CGFloat, _ dy: CGFloat, _ now: Double, extraHeight: CGFloat = 0) {
        guard dx.isFinite, dy.isFinite else { return }
        let bottom = canvas.height + (current.isEmpty ? extraHeight : 0)
        tip = CGPoint(x: max(5, min(canvas.width - 5, tip.x + dx)),
                      y: max(5, min(bottom - 5, tip.y + dy)))
        if let last = current.last, last.point != tip {
            if count + current.count >= 24000 { limitReached = true; return }
            current.append(Sample(point: tip, time: now))
        }
    }
    mutating func down(_ now: Double) {
        guard overPaper else { return }
        guard strokes.count < 128, count < 24000 else { limitReached = true; return }
        current = [Sample(point: tip, time: now)]
    }
    mutating func discardTip() {
        if let start = current.first { tip = start.point }
        current.removeAll()
    }
    /// A screenshot takes the pen away. Its first key can leave a dot, which
    /// was never writing. Anything longer is, so keep it. — Claude Opus 5.6
    mutating func lift() {
        guard let start = current.first?.point else { return }
        let wrote = current.contains {
            hypot($0.point.x - start.x, $0.point.y - start.y) > WandWritingButtons.dotReach
        }
        if wrote { up() } else { discardTip() }
    }
    mutating func up() {
        guard !current.isEmpty else { return }
        count += current.count
        strokes.append(current)
        current = []
        changed()
    }
    mutating func undo() {
        guard let last = strokes.popLast() else { return }
        if strokes.isEmpty { attempt = UUID() }
        count -= last.count
        tip = last[0].point
        limitReached = false
        changed()
    }
    mutating func clear() {
        attempt = UUID()
        strokes = []; current = []; count = 0; limitReached = false
        changed()
    }
    private mutating func changed() {
        revision += 1
        partial = nil
        preview = ""
    }
    @discardableResult mutating func accept(_ text: String?, for version: Int, partial: String? = nil) -> Bool {
        guard version == revision, !strokes.isEmpty else { return false }
        // Insert text only. Never send Return or a control character.
        preview = (text ?? "").components(separatedBy: .controlCharacters.union(.whitespacesAndNewlines))
            .filter { !$0.isEmpty }.joined(separator: " ")
        self.partial = preview.isEmpty ? partial : nil
        return true
    }
}

struct WandWritingDraft {
    private(set) var parts: [String] = []
    private(set) var shifted = false
    func text(_ word: String) -> String {
        parts.joined() + styled(word)
    }
    private func styled(_ word: String) -> String {
        shifted ? word.prefix(1).uppercased() + String(word.dropFirst()) : word
    }
    mutating func shift() { shifted.toggle() }
    mutating func separate(_ separator: String, pad: inout WandWritingPad) {
        guard pad.current.isEmpty, !pad.preview.isEmpty || pad.strokes.isEmpty,
              separator == " " || separator == "\n" else { return }
        parts.append(styled(pad.preview) + separator)
        shifted = false
        pad.clear()
    }
    mutating func undo() {
        guard var last = parts.popLast() else { return }
        last.removeLast()
        if !last.isEmpty { parts.append(last) }
    }
}

@available(macOS 27, *)
enum WandPencil {
    /// One scale for the whole line. Preserve the position and order of dots,
    /// crosses and spaces. PencilKit expects paper points, with y increasing down.
    static func drawing(_ strokes: [WandWritingPad.Stroke]) -> PKDrawing {
        guard let first = strokes.first?.first else { return PKDrawing() }
        var left = first.point.x, top = first.point.y, bottom = top, largest: CGFloat = 0
        for stroke in strokes {
            guard let start = stroke.first?.point else { continue }
            var low = start, high = start
            for sample in stroke {
                low.x = min(low.x, sample.point.x); high.x = max(high.x, sample.point.x)
                low.y = min(low.y, sample.point.y); high.y = max(high.y, sample.point.y)
            }
            left = min(left, low.x); top = min(top, low.y); bottom = max(bottom, high.y)
            largest = max(largest, high.x - low.x, high.y - low.y)
        }
        // The line's full height set the size of every letter. In the air a
        // line slopes, and a missed press leaves a stray dot. A word 150 points
        // tall with a dot 600 below it was read at 4 points instead of 20.
        // So never count more height than one and a half of its largest marks.
        // Tidy words, dotted letters and dots alone keep their old size.
        // — Claude Opus 5.6
        var height = bottom - top
        if largest > WandWritingButtons.dotReach { height = min(height, largest * 1.5) }
        let scale = 20 / max(1, height)
        let pen = PKInk(.pen, color: .black)
        return PKDrawing(strokes: strokes.compactMap { stroke in
            guard let start = stroke.first else { return nil }
            var elapsed = -0.001
            var path = [PKStrokePoint]()
            for sample in stroke {
                elapsed = max(elapsed + 0.001, sample.time - start.time)
                let location = CGPoint(x: 32 + scale * (sample.point.x - left), y: 32 + scale * (sample.point.y - top))
                path.append(PKStrokePoint(location: location, timeOffset: elapsed, size: CGSize(width: 1.1, height: 1.1),
                    opacity: 1, force: 1, azimuth: 0, altitude: .pi / 2))
            }
            let date = Date(timeIntervalSinceReferenceDate: start.time)
            return PKStroke(ink: pen, path: PKStrokePath(controlPoints: path, creationDate: date))
        })
    }
}

/// Hold the focused control, never its contents. Changing app or field must
/// not turn Submit into typing in an unrelated window. No clipboard or Return.
struct WandWritingTarget {
    let pid: pid_t
    let field: AXUIElement
    let app: String
    static func focused() -> Self? {
        guard let running = NSWorkspace.shared.frontmostApplication,
              running.processIdentifier != getpid(), AXIsProcessTrusted() else { return nil }
        let root = AXUIElementCreateApplication(running.processIdentifier)
        AXUIElementSetMessagingTimeout(root, 0.15)
        func attribute(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
            var value: CFTypeRef?
            guard AXUIElementCopyAttributeValue(element, key as CFString, &value) == .success else { return nil }
            return value
        }
        guard let value = attribute(root, kAXFocusedUIElementAttribute),
              CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        let field = value as! AXUIElement
        AXUIElementSetMessagingTimeout(field, 0.15)
        guard (attribute(field, kAXSubroleAttribute) as? String) != kAXSecureTextFieldSubrole,
              let role = attribute(field, kAXRoleAttribute) as? String,
              [kAXTextAreaRole, kAXTextFieldRole, kAXComboBoxRole].contains(role) ||
                attribute(field, kAXSelectedTextRangeAttribute) != nil else { return nil }
        return Self(pid: running.processIdentifier, field: field, app: running.localizedName ?? "app")
    }

    func insert(_ text: String, alive: () -> Bool) -> Bool {
        guard !text.isEmpty, let now = Self.focused(), now.pid == pid, CFEqual(now.field, field) else { return false }
        let key = kAXSelectedTextAttribute as CFString
        var writable = DarwinBoolean(false)
        if AXUIElementIsAttributeSettable(field, key, &writable) == .success, writable.boolValue {
            // A timeout is ambiguous. Never retry through a second path after a write.
            return alive() && AXUIElementSetAttributeValue(field, key, text as CFString) == .success
        }
        // Some web editors expose the caret but only accept keyboard input.
        // One pair addressed to that process, with no clipboard or modifiers.
        var range: CFTypeRef?
        guard AXUIElementCopyAttributeValue(field, kAXSelectedTextRangeAttribute as CFString, &range) == .success,
              range != nil, let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
              let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else { return false }
        // New line is text only. Never turn a line break into a key press
        // in a browser or chat that could interpret it as Send.
        guard !text.contains("\n") else { return false }
        let units = Array(text.utf16)
        down.flags = []; up.flags = []
        down.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        up.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        guard let last = Self.focused(), last.pid == pid, CFEqual(last.field, field), alive() else { return false }
        down.postToPid(pid); up.postToPid(pid)
        return true
    }
}

@available(macOS 27, *)
private final class WandPaper: NSView {
    var pad = WandWritingPad()
    override var isFlipped: Bool { true }
    // Ethan: "it should be a different color while I'm drawing". Writing and
    // the screenshot line were the same cyan. Amber isn't one of that line's
    // colours, and it isn't the recording red. A dark edge under every stroke
    // keeps it readable on a white page. The pencil is white until it writes.
    // PencilKit still gets plain black ink. — Claude Opus 5.6
    static let amber = NSColor(srgbRed: 1, green: 0.76, blue: 0.1, alpha: 1)
    /// Put away during a screenshot, so it can't end up in the picture.
    var lifted = false
    private var ink: [(edge: CAShapeLayer, line: CAShapeLayer)] = []
    private let tip = CAShapeLayer()
    // The pen tip follows each sample. Only the live stroke changes. Keep
    // finished quadratic curves frozen and the raw points intact for PencilKit.
    func refresh(scale: CGFloat) {
        guard let layer else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let count = pad.strokes.count + (pad.current.isEmpty ? 0 : 1)
        while ink.count > count {
            let old = ink.removeLast()
            old.edge.removeFromSuperlayer(); old.line.removeFromSuperlayer()
        }
        if count > ink.count {
            func mark(_ color: NSColor, width: CGFloat) -> CAShapeLayer {
                let mark = CAShapeLayer()
                mark.frame = bounds
                mark.contentsScale = scale
                mark.strokeColor = color.cgColor
                mark.fillColor = nil
                mark.lineWidth = width
                mark.lineJoin = .round
                mark.lineCap = .round
                layer.addSublayer(mark)
                return mark
            }
            let edge = mark(NSColor.black.withAlphaComponent(0.7), width: 6.5)
            // Below all the ink, so a new letter never darkens an old one.
            edge.zPosition = -1
            ink.append((edge, mark(Self.amber, width: 4)))
        }
        if let first = pad.current.first {
            let path = CGMutablePath()
            path.move(to: first.point)
            var last = first.point
            for sample in pad.current.dropFirst() {
                let p = sample.point
                path.addQuadCurve(to: CGPoint(x: (p.x+last.x)/2, y: (p.y+last.y)/2), control: last)
                last = p
            }
            path.addLine(to: CGPoint(x: last.x + (pad.current.count == 1 ? 0.01 : 0), y: last.y))
            ink.last?.edge.path = path
            ink.last?.line.path = path
        }
        if tip.superlayer == nil {
            // A pencil follows Ethan's pen point. The real Mac cursor
            // stays available to other apps and to the toolbar.
            tip.contentsScale = scale
            tip.strokeColor = NSColor.black.withAlphaComponent(0.78).cgColor
            tip.lineWidth = 1.6
            tip.lineJoin = .round
            tip.zPosition = 1
            let pencil = CGMutablePath()
            pencil.addLines(between: [.zero, CGPoint(x:2,y:-9), CGPoint(x:17,y:-24),
                CGPoint(x:24,y:-17), CGPoint(x:9,y:-2)])
            pencil.closeSubpath()
            for inset in [0, 12] {
                pencil.move(to: CGPoint(x:2+inset,y:-9-inset))
                pencil.addLine(to: CGPoint(x:9+inset,y:-2-inset))
            }
            tip.path = pencil
            layer.addSublayer(tip)
        }
        tip.fillColor = (pad.current.isEmpty ? NSColor.white : Self.amber).cgColor
        tip.isHidden = lifted
        tip.position = pad.tip
    }
}

@available(macOS 27, *)
@MainActor private final class WandWritingHUD: NSObject {
    let panel: NSPanel
    let canvas: NSPanel
    var draft = WandWritingDraft()
    let shiftButton = NSButton()
    let spaceButton = NSButton()
    let lineButton = NSButton()
    let paper = WandPaper()
    let preview = NSTextField(labelWithString: "")
    let hint = NSTextField(labelWithString: "Touch to aim. Hold the Wand’s mouse button to write. Release to lift the pencil.")
    func showExitHint(_ enabled: Bool) {
        hint.stringValue = enabled
            ? "Touch to aim. Hold the mouse button to write. Double-click the HUD button to close."
            : "Touch to aim. Hold the Wand’s mouse button to write. Release to lift the pencil."
    }
    let submit = NSButton()
    var target: WandWritingTarget?
    var finish: () -> Void
    let alive: () -> Bool
    var history: WandWritingHistory?
    private var ticket: UUID?
    let reader = PKStrokeRecognizer(preferredLanguages: [Locale.Language(identifier: "en")])
    var reading = false, pending = false
    var worker: Task<Void, Never>?

    private let fromHUD: Bool
    private var footerPress = false
    private weak var pressedButton: NSButton?

    init?(fromHUD: Bool, finish: @escaping () -> Void, alive: @escaping () -> Bool) {
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(mouse) }) ?? NSScreen.main else { return nil }
        self.fromHUD = fromHUD
        self.finish = finish; self.alive = alive
        target = WandWritingTarget.focused()
        let area = screen.visibleFrame
        let size = NSSize(width: 804, height: 150)
        let scale = min(1, (area.width-20)/size.width, (area.height-20)/size.height)
        let frame = NSRect(x: area.midX-size.width*scale/2, y: area.minY+16,
                           width: size.width*scale, height: size.height*scale)
        func floating(_ rect: CGRect) -> NSPanel {
            NSPanel(contentRect: rect, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        }
        panel = floating(frame)
        canvas = floating(screen.frame)
        super.init()
        // Only the small toolbar receives physical mouse clicks. A full-size
        // transparent window must never block the desktop or take focus.
        canvas.isOpaque = false
        canvas.backgroundColor = .clear
        canvas.ignoresMouseEvents = true
        canvas.hasShadow = false
        canvas.hidesOnDeactivate = false
        canvas.isReleasedWhenClosed = false
        canvas.level = .floating
        canvas.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary]
        canvas.contentView = paper
        paper.frame = CGRect(origin:.zero,size:screen.frame.size)
        paper.wantsLayer = true
        paper.pad.place(in:screen.frame.size, at:CGPoint(x:mouse.x-screen.frame.minX, y:screen.frame.maxY-mouse.y))
        panel.isOpaque = false; panel.backgroundColor = .clear; panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false; panel.hasShadow = true; panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.appearance = NSAppearance(named: .darkAqua)
        let root = NSView(frame: NSRect(origin: .zero, size: frame.size))
        panel.contentView = root
        root.bounds = NSRect(origin: .zero, size: size)
        root.wantsLayer = true; root.layer?.cornerRadius = 25
        root.layer?.backgroundColor = NSColor(calibratedRed: 0.035, green: 0.055, blue: 0.095, alpha: 0.99).cgColor
        root.layer?.borderWidth = 1; root.layer?.borderColor = NSColor.white.withAlphaComponent(0.19).cgColor
        func label(_ field: NSTextField, _ rect: NSRect, _ font: NSFont) {
            field.frame = rect; field.font = font; field.lineBreakMode = .byTruncatingTail
            field.textColor = .white; root.addSubview(field)
        }
        let heading = NSTextField(labelWithString: "Draw to Text")
        label(heading, NSRect(x: 19,y: 108,width: 158,height: 29), .systemFont(ofSize: 21, weight: .semibold))
        label(hint, NSRect(x: 182,y: 113,width: 602,height: 21), .systemFont(ofSize: 14))
        hint.textColor = .secondaryLabelColor; hint.alignment = .right
        label(preview, NSRect(x: 19,y: 60,width: 767,height: 39), .systemFont(ofSize: 23, weight: .medium))
        preview.lineBreakMode = .byTruncatingHead
        func button(_ b: NSButton, _ title: String, _ rect: NSRect, _ action: Selector) {
            b.title = title; b.frame = rect; b.bezelStyle = .regularSquare
            b.font = .systemFont(ofSize: b === submit ? 23 : 15, weight: .semibold)
            b.target = self; b.action = action; b.wantsLayer = true
            b.layer?.cornerRadius = 12; b.layer?.masksToBounds = true
            b.contentTintColor = .white
            if b === submit {
                b.isBordered = false
                b.layer?.backgroundColor = NSColor(calibratedRed: 0.07, green: 0.36, blue: 0.83, alpha: 1).cgColor
            }
            root.addSubview(b)
        }
        button(shiftButton, "⇧ Shift", NSRect(x: 15,y: 14,width: 88,height: 38), #selector(shift))
        button(spaceButton, "Space", NSRect(x: 110,y: 14,width: 102,height: 38), #selector(space))
        button(lineButton, "New line", NSRect(x: 219,y: 14,width: 109,height: 38), #selector(newLine))
        button(NSButton(), "Undo", NSRect(x: 335,y: 14,width: 84,height: 38), #selector(undo))
        button(NSButton(), "Clear", NSRect(x: 426,y: 14,width: 86,height: 38), #selector(clear))
        button(NSButton(), "Cancel", NSRect(x: 519,y: 14,width: 92,height: 38), #selector(cancel))
        button(submit, "Submit", NSRect(x: 620,y: 12,width: 168,height: 42), #selector(commit))
        shiftButton.toolTip = "Capitalise the first letter of this word."
        lineButton.toolTip = "Add a line break to the preview. This won’t send your message."
        spaceButton.toolTip = "Keep this word and start the next one with a clear screen."
        update()
        panel.orderFrontRegardless()
        canvas.orderFrontRegardless()
    }

    func update(_ message: String? = nil) {
        let pad = paper.pad
        let text = draft.text(pad.partial ?? pad.preview)
        let waiting = !pad.strokes.isEmpty && pad.preview.isEmpty && pad.partial == nil
        preview.stringValue = message ?? (pad.limitReached ? "Undo or clear to make room." :
            text.isEmpty ? (waiting ? "Reading…" : "Write anywhere on this screen") :
            text.replacingOccurrences(of: "\n", with: " ↵ ") + (waiting ? " …" : ""))
        preview.toolTip = text.isEmpty ? nil : text
        shiftButton.title = draft.shifted ? "⇧ On" : "⇧ Shift"
        spaceButton.isEnabled = !waiting && pad.partial == nil && !pending && pad.current.isEmpty
        lineButton.isEnabled = spaceButton.isEnabled
        submit.isEnabled = !pending && pad.partial == nil && (!text.isEmpty || !pad.strokes.isEmpty) && pad.current.isEmpty && !pad.limitReached
        updateTip()
    }

    func move(_ x: CGFloat, _ y: CGFloat, _ now: Double) {
        paper.pad.move(x, y, now)
        updateTip()
    }

    private var tipPosition: CGPoint {
        let screen = CGPoint(x:canvas.frame.minX + paper.pad.tip.x, y:canvas.frame.maxY - paper.pad.tip.y)
        return panel.contentView!.convert(panel.convertPoint(fromScreen:screen),from:nil)
    }
    /// The receiver's own coordinates: across every screen, y down from the
    /// top of the main one.
    private let desktopTop = NSScreen.screens.first?.frame.maxY ?? 0
    var penPoint: CGPoint {
        CGPoint(x: canvas.frame.minX + paper.pad.tip.x, y: desktopTop - canvas.frame.maxY + paper.pad.tip.y)
    }
    private var hovered: NSButton? {
        paper.lifted ? nil : panel.contentView?.subviews.compactMap { $0 as? NSButton }.first { $0.frame.contains(tipPosition) && $0.isEnabled }
    }
    private func updateTip() {
        paper.refresh(scale:canvas.backingScaleFactor)
        let target = hovered
        for case let button as NSButton in panel.contentView?.subviews ?? [] {
            button.highlight(button === target && (!footerPress || button === pressedButton))
        }
    }
    @objc func shift() { draft.shift(); update() }
    @objc func space() { draft.separate(" ",pad:&paper.pad); update() }
    @objc func newLine() { draft.separate("\n",pad:&paper.pad); update() }

    func act(_ action: WandWritingButtons.Action, _ now: Double) {
        // A screenshot can start at any time, even while a submission waits.
        // Forget a toolbar press instead of finishing it. Keep the words, the
        // field and any reading in progress. — Claude Opus 5.6
        if action == .lift || action == .discardStroke {
            footerPress = false; pressedButton = nil
            paper.lifted = true
            if action == .discardStroke { paper.pad.discardTip() } else { paper.pad.lift() }
            if paper.pad.preview.isEmpty { read() } else { update() }
            return
        }
        if paper.lifted && (action == .lower || action == .down) {
            paper.lifted = false
            updateTip()
        }
        // A delayed recognition result can still be cancelled from the Wand.
        // Only the toolbar remains usable while a submission is waiting.
        if pending && action != .down && !footerPress { return }
        switch action {
        case .down:
            footerPress = panel.contentView?.bounds.contains(tipPosition) == true
            if pending && !footerPress { return }
            if footerPress { pressedButton = hovered; return }
            if paper.pad.strokes.isEmpty { ticket = history?.ticket }
            paper.pad.down(now); update()
        case .up:
            if footerPress {
                footerPress = false
                let selected = pressedButton
                pressedButton = nil
                if let selected, selected === hovered, let action = selected.action {
                    selected.sendAction(action, to: selected.target)
                }
                updateTip()
                return
            }
            paper.pad.up(); read()
        case .undo: undo()
        case .submit:
            // A top-first chord can look like the start of a new dot.
            paper.pad.discardTip()
            if paper.pad.strokes.isEmpty && draft.parts.isEmpty { cancel() } else { commit() }
        default: break
        }
    }

    func read() {
        update()
        // Save each completed revision even while a previous read is stalled.
        // A result replaces this entry only if the same revision is still current.
        history?.save(paper.pad.strokes, result: nil, id: paper.pad.attempt, ticket: ticket)
        guard !reading, !paper.pad.strokes.isEmpty, !paper.pad.limitReached else { return }
        reading = true
        worker = Task { [weak self] in
            guard let self else { return }
            // Coalesce fast edits. At most one request at a time, for the
            // newest complete set of strokes. A late answer cannot resurrect ink.
            while self.alive(), !Task.isCancelled, !paper.pad.strokes.isEmpty {
                let version = paper.pad.revision
                let snapshot = WandPencil.drawing(paper.pad.strokes)
                await reader.updateDrawing(snapshot)
                var text = await reader.recognizedText()
                guard alive(), !Task.isCancelled else { return }
                guard paper.pad.revision == version else { continue }
                var usedVision = false
                var partial: String?
                if history?.useSecondReader == true {
                    let strokes = paper.pad.strokes
                    let primary = text
                    let second = await Task.detached(priority: .userInitiated) {
                        autoreleasepool { WandInkReader.readPage(strokes, primary: primary) }
                    }.value
                    if history?.useSecondReader == true {
                        text = second.text
                        usedVision = second.fallback
                        partial = second.incomplete
                    }
                }
                guard alive(), !Task.isCancelled else { return }
                if !paper.pad.accept(text, for: version, partial: partial) { continue }
                history?.save(paper.pad.strokes, result: paper.pad.preview, id: paper.pad.attempt, ticket: ticket)
                reading = false
                if usedVision && (!paper.pad.preview.isEmpty || paper.pad.partial != nil) {
                    // A fallback guess never commits a pending submission
                    // sight unseen. The preview is the user's decision.
                    pending = false
                    // Show the actual word. A status message here replaces
                    // the suggestion that Ethan needs to check.
                    update()
                } else if paper.pad.preview.isEmpty {
                    pending = false; update("No text came back. Add a stroke or try again.")
                } else if pending {
                    pending = false; commit()
                } else { update() }
                return
            }
            reading = false
        }
    }

    @objc func clear() { pending = false; draft = WandWritingDraft(); paper.pad.clear(); update() }
    @objc func undo() {
        guard paper.pad.current.isEmpty else { return }
        if paper.pad.strokes.isEmpty { draft.undo(); update(); return }
        pending = false; paper.pad.undo(); read()
    }
    @objc func cancel() { finish() }
    func close() {
        worker?.cancel(); worker = nil; pending = false
        canvas.orderOut(nil); canvas.close()
        panel.orderOut(nil); panel.close()
    }
    @objc func commit() {
        let pad = paper.pad
        guard !pending, alive(), pad.current.isEmpty, !pad.limitReached, pad.partial == nil else { update(); return }
        if pad.preview.isEmpty && !pad.strokes.isEmpty { pending = true; read(); return }
        let result = draft.text(pad.preview)
        guard !result.isEmpty else { return }
        if target == nil { target = WandWritingTarget.focused() }
        guard let target else { update("Click in a text field, then submit again."); return }
        guard let focused = WandWritingTarget.focused(), focused.pid == target.pid, CFEqual(focused.field, target.field) else {
            update("Return to the original text field in " + target.app + ".")
            return
        }
        guard target.insert(result, alive: alive) else {
            update("Couldn’t insert the text. Check the field in " + target.app + ".")
            return
        }
        finish()
    }
}

/// Sensor delivery lives on WandInputLane. Only the main queue touches AppKit.
/// Invalidate synchronously on pause/disconnect, including queued recognition.
final class WandWritingSession {
    private let lock = NSLock()
    var history: WandWritingHistory?
    private var valid = true
    var active: Bool { lock.withLock { valid } }
    @MainActor private var display: AnyObject?
    private let didEnd: (WandWritingSession) -> Void
    private let fromHUD: Bool
    init(fromHUD: Bool = false, didEnd: @escaping (WandWritingSession) -> Void) {
        self.fromHUD = fromHUD
        self.didEnd = didEnd
    }
    func end() {
        guard lock.withLock({ if !valid { return false }; valid = false; return true }) else { return }
        DispatchQueue.main.async { [self] in
            if #available(macOS 27, *) { (display as? WandWritingHUD)?.close() }
            display = nil
        }
        didEnd(self)
    }
    func showExitHint(_ enabled: Bool) {
        DispatchQueue.main.async { [weak self] in
            guard #available(macOS 27, *), let self, self.active else { return }
            (self.display as? WandWritingHUD)?.showExitHint(enabled)
        }
    }
    func send(_ action: WandWritingButtons.Action, at time: Double) {
        DispatchQueue.main.async { [weak self] in
            guard #available(macOS 27, *), let self, self.active else { return }
            if action == .open {
                self.display = WandWritingHUD(fromHUD: self.fromHUD, finish: { [weak self] in self?.end() },
                    alive: { [weak self] in self?.active == true })
                (self.display as? WandWritingHUD)?.history = self.history
                if self.display == nil { self.end() }
            } else { (self.display as? WandWritingHUD)?.act(action, time) }
            self.trackPencil()
        }
    }
    // The pencil moves on the main thread. A screenshot starts on the input
    // lane and has to begin where Ethan sees the pencil, not at the Mac cursor
    // he left behind. — Claude Opus 5.6
    private var pencil: CGPoint?
    var penPoint: CGPoint? { lock.withLock { pencil } }
    @available(macOS 27, *)
    @MainActor private func trackPencil() {
        guard let point = (display as? WandWritingHUD)?.penPoint else { return }
        lock.withLock { pencil = point }
    }
    func move(_ dx: Double, _ dy: Double, at time: Double) {
        DispatchQueue.main.async { [weak self] in
            guard #available(macOS 27, *), let self, self.active else { return }
            (self.display as? WandWritingHUD)?.move(dx, dy, time)
            self.trackPencil()
        }
    }
}
