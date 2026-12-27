import Foundation
import PencilKit

@main enum HandwritingCheck {
    static func checkRecentAttempts() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: dir) }
        let url = dir.appendingPathComponent("attempts.plist")
        let history = WandWritingHistory(folder: dir)
        typealias Attempt = WandWritingHistory.Attempt
        func saved() -> [Attempt] {
            (try? PropertyListDecoder().decode([Attempt].self, from: Data(contentsOf: url))) ?? []
        }
        func until(_ ok: () -> Bool) {
            let limit = Date().addingTimeInterval(5)
            while !ok() { precondition(Date() < limit); Thread.sleep(forTimeInterval: 0.01) }
        }
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        let expired = Attempt(id: UUID(), date: Date(timeIntervalSinceNow: -87000), ink: [], result: nil)
        try PropertyListEncoder().encode([expired]).write(to: url)
        history.configure(true)
        until { !fm.fileExists(atPath: url.path) }
        let ids = (0...5).map { _ in UUID() }
        let ink: WandWritingPad.Stroke = [.init(point: CGPoint(x: 100, y: 200), time: 120)]
        let ticket = history.ticket
        for id in ids { history.save([ink], result: nil, id: id, ticket: ticket) }
        history.save([ink,ink], result: nil, id: ids[5], ticket: ticket)
        until { saved().last?.ink.count == 2 }
        precondition(saved().map { $0.id } == Array(ids.suffix(5)) && saved().last?.result == nil)
        precondition(saved()[4].ink.first?.first == [0,0,0])
        history.save([ink,ink], result: "hello", id: ids[5], ticket: ticket)
        until { saved().last?.result == "hello" }
        let attributes = try fm.attributesOfItem(atPath: url.path)
        precondition(saved().count == 5 && attributes[.posixPermissions] as? Int == 0o600)
        history.configure(false)
        until { !fm.fileExists(atPath: url.path) }
        history.configure(true)
        history.save([ink], result: "late", id: ids[0], ticket: ticket)
        history.save([ink], result: "", id: ids[1], ticket: history.ticket)
        until { saved().last?.result == "" }
        precondition(saved().count == 1)
        history.configure(false)
        until { !fm.fileExists(atPath: url.path) }
    }
    // Synthetic arches with an overshoot at the left edge and a loop followed
    // by a rising flourish. No saved handwriting or system OCR in this fixture.
    static func checkJoinedInk() {
        let path = [(0,0),(1,110),(6,55),(24,25),(37,75),(55,18),(76,76),
                    (100,35),(80,48),(83,74),(91,72),(93,58),(103,37),(119,66),(122,77),(141,38)]
        for scale in [0.5, 2.0, 10.0] {
            let points = path.map { CGPoint(x: Double($0.0) * scale - 40, y: Double($0.1) * scale + 90) }
            let cleaned = WandInkReader.cursiveAlternative(points)!
            precondition(cleaned.count == 13 && cleaned.last == points[12])
            precondition(cleaned[1].y == points[6].y && cleaned[2] == points[2])
            var ordinary = points
            ordinary[1].y = ordinary[6].y
            precondition(WandInkReader.cursiveAlternative(ordinary) == nil)
            var open = points
            open[7].x = open[8].x
            precondition(WandInkReader.cursiveAlternative(open)?.last == open.last)
        }
        precondition(WandInkReader.cursiveAlternative([]) == nil)
    }

    static func checkWordOrder() {
        typealias Stroke = WandWritingPad.Stroke
        for scale: CGFloat in [0.25, 0.6, 1, 2, 5] {
            func stroke(_ t: Double, _ x: CGFloat, _ y: CGFloat = 0, width: CGFloat = 160) -> Stroke {
                [CGPoint(x:x,y:y), CGPoint(x:x+40,y:y+80), CGPoint(x:x+width,y:y)].enumerated().map {
                    .init(point: CGPoint(x: $1.x * scale, y: $1.y * scale), time: t+Double($0)*0.1)
                }
            }
            let a = stroke(0,0), b = stroke(1.8,260)
            let dot = [WandWritingPad.Sample(point: CGPoint(x: 300*scale,y: -10*scale), time: 4)]
            let two = [a,b,dot]
            let groups = WandInkReader.groups(two)
            precondition(groups.map(\.count) == [1,2])
            precondition(WandInkReader.groups([a,stroke(5,172)]).count == 1) // pause within a word
            precondition(WandInkReader.groups([a,stroke(0.4,260)]).count == 1)
            precondition(WandInkReader.groups([a,stroke(3,0,140)]).count == 2)
            precondition(WandInkReader.groups([a,dot]).count == 1)
            let late = [WandWritingPad.Sample(point: .zero, time: 7)]
            precondition(WandInkReader.groups(two+[late]).map(\.count) == [2,2])
            let page = WandInkReader.page(two, primary: "first") { group in
                group.count == 1 ? "first" : "second"
            }
            precondition(page.text == "first second" && page.fallback)
            let repeatWord = WandInkReader.page(two, primary: nil) { _ in "same" }
            precondition(repeatWord.text == "same same")
            let complete = WandInkReader.page(two, primary: "two words") { _ in fatalError("unnecessary backup") }
            precondition(complete.text == "two words" && !complete.fallback)
            let partial = WandInkReader.page(two, primary: "first") { group in group.count == 2 ? nil : "first" }
            precondition(partial.text == nil && partial.incomplete == "first …")
            let recovered = WandInkReader.page(two, primary: nil) { group in group.count == 3 ? "two words" : nil }
            precondition(recovered.text == "two words")
            var pad = WandWritingPad(), draft = WandWritingDraft()
            pad.down(0); pad.up()
            let revision = pad.revision
            precondition(pad.accept(nil, for:revision, partial:partial.incomplete))
            draft.separate(" ",pad:&pad)
            precondition(pad.preview.isEmpty && draft.parts.isEmpty && !pad.strokes.isEmpty)
            pad.clear()
            precondition(pad.partial == nil && !pad.accept("late", for:revision))
        }
    }

    static func main() throws {
        checkJoinedInk()
        checkWordOrder()
        try checkRecentAttempts()
        for first in [0, 1, 2] {
            for last in [0, 1, 2] {
                var keys = WandWritingButtons()
                var open = false
                func edge(_ mask: Int, synthetic: Bool = false, eligible: Bool = true) -> WandWritingButtons.Action {
                    keys.route(top: mask & 1 != 0, bottom: mask & 2 != 0, synthetic: synthetic, eligible: eligible, open: open)
                }
                precondition(edge(3) == .pass) // no startup chord
                precondition(edge(0) == .pass)
                precondition(edge(3, synthetic: true) == .pass)
                precondition(edge(first) == .pass)
                precondition(edge(3) == .open)
                open = true
                precondition(edge(3) == .consume && edge(last) == .consume && edge(0) == .consume)
                precondition(edge(1) == .down && edge(1) == .consume && keys.drawing)
                precondition(edge(0) == .up && !keys.drawing)
                precondition(edge(1) == .down && edge(0) == .up) // two dots
                precondition(edge(2) == .consume && edge(0) == .undo)
                precondition(edge(3, synthetic: true) == .consume)
                precondition(edge(first) == (first == 1 ? .down : .consume))
                precondition(edge(3) == .submit && !keys.drawing)
                keys.cancel()
                open = false
                precondition(edge(last) == .consume)
                precondition(edge(0) == (last == 0 ? .pass : .consume))
                precondition(edge(1) == .pass && edge(0) == .pass && edge(2) == .pass && edge(0) == .pass)
                precondition(edge(3, eligible: false) == .pass && edge(3) == .pass)
            }
        }
        var pad = WandWritingPad()
        pad.down(1); pad.move(0,100,1.2); pad.up()
        let old = pad.revision
        pad.move(0,-130,1.3); pad.down(1.4); pad.up()
        precondition(pad.strokes.map(\.count) == [2,1])
        precondition(!pad.accept("l", for: old))
        precondition(pad.accept("i\r\nsee\t", for: pad.revision) && pad.preview == "i see")
        if #available(macOS 27, *) {
            let d = WandPencil.drawing(pad.strokes)
            precondition(d.strokes.count == 2 && d.strokes[1].path.count == 1)
            precondition(abs(d.strokes[0].path[1].location.y - d.strokes[1].path[0].location.y - 20) < 0.01)
        }
        let origin = pad.tip
        pad.down(2); pad.move(17,4,2.1); pad.discardTip()
        precondition(pad.tip == origin && pad.strokes.count == 2 && pad.preview == "i see")
        pad.undo()
        precondition(pad.strokes.count == 1 && pad.preview.isEmpty)
        pad.clear()
        precondition(!pad.accept("old", for: old) && pad.strokes.isEmpty && pad.preview.isEmpty)
        pad.move(-800,1000,3)
        precondition(pad.tip.x == 5 && pad.tip.y == WandWritingPad.size.height-5)
        var hud = WandWritingButtons()
        hud.beginFromHUD()
        func key(_ held: Bool, synthetic: Bool = false) -> WandWritingButtons.Action {
            hud.route(top: false, bottom: held, synthetic: synthetic, eligible: true, open: true)
        }
        precondition(key(false) == .consume && key(true, synthetic: true) == .consume)
        for _ in 0..<3 {
            precondition(key(true) == .down && key(true) == .consume)
            precondition(key(false) == .up && key(false) == .consume)
        }
        precondition(key(true) == .down)
        hud.cancel()
        precondition(hud.draining && key(false) == .consume && !hud.draining)
        pad.down(4); pad.move(20, 400, 4.5, extraHeight: 128)
        precondition(pad.overPaper)
        pad.up(); pad.move(10, 400, 5, extraHeight: 128)
        precondition(!pad.overPaper)
        pad.down(5.1); pad.up()
        precondition(pad.strokes.count == 1 && pad.current.isEmpty)
        // The same physical mouse press writes in either entry mode. A
        // second overlapping key must neither split a stroke nor click below.
        for fromMenu in [true,false] {
            var pen = WandWritingButtons()
            if fromMenu { pen.beginFromHUD() }
            func route(_ mouse: Bool, key: Bool = false) -> WandWritingButtons.Action {
                pen.route(top: key && !fromMenu, bottom: key && fromMenu,
                          synthetic: false, eligible:true, open:true, mouse:mouse)
            }
            precondition(route(true) == .down && pen.drawing)
            precondition(route(true,key:true) == .consume)
            precondition(route(false,key:true) == .consume)
            precondition(route(false) == .up && !pen.drawing)
            precondition(route(true) == .down)
            pen.cancel()
            precondition(pen.draining && route(false) == .consume && !pen.draining)
        }
        var page = WandWritingPad(), draft = WandWritingDraft()
        page.place(in:CGSize(width:2560,height:1440),at:CGPoint(x:1730,y:1100))
        page.down(6);page.move(125,-220,6.1);page.up()
        let firstWord = page.revision
        precondition(page.tip == CGPoint(x:1855,y:880) && page.strokes[0].count==2)
        precondition(page.accept("hello",for:page.revision))
        draft.shift(); draft.separate(" ",pad:&page)
        precondition(!page.accept("stale",for:firstWord) && page.strokes.isEmpty)
        page.down(7);page.up()
        draft.separate(" ",pad:&page)
        precondition(page.strokes.count==1)
        precondition(page.accept("world!",for:page.revision))
        draft.separate("\n",pad:&page)
        precondition(draft.text("1 + 2") == "Hello world!\n1 + 2")
        draft.undo()
        precondition(draft.text("") == "Hello world!")
        print("handwriting passed")
    }
}
