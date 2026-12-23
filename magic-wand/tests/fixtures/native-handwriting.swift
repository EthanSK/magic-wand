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
