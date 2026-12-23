import Foundation
import PencilKit

@main enum HandwritingCheck {
    static func main() {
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
        print("handwriting passed")
    }
}
