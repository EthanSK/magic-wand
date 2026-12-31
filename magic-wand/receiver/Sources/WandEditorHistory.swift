// Verify the focused VS Code editor under a held press. WandReceiver checks
// this off the input lane. The extension must separately confirm the text fits.
import AppKit
import ApplicationServices

struct WandEditorHistory {
    let owner: Int32
    let window: Int
    let anchor: CGPoint

    struct Layout: Equatable {
        let viewportWidth: Int
        let lineHeight: Int
    }
    struct Part<Node> {
        let role: String
        let subrole: String
        let classes: Set<String>
        let frame: CGRect
        let parent: Node?
    }
    struct Match<Node> {
        let editor: Node
        let focus: Node
        let viewport: Node
        let frame: CGRect
        let inputFrame: CGRect
        let layout: Layout
    }

    // Do not walk from nested scroll areas to a surrounding editor. Actual
    // editors have a native edit context, clipping container and code group.
    // A diff pane is also a code group, but is NOT a standalone editor.
    func match<Node>(hit: Node, focus: Node, same: (Node,Node) -> Bool,
                     read: (Node) -> Part<Node>?, children: (Node) -> [Node]?) -> Match<Node>? {
        guard let input=read(focus), input.role=="AXTextArea", input.classes.contains("native-edit-context"),
              let clipNode=input.parent, let clip=read(clipNode), clip.role=="AXGroup",
              clip.classes.contains("overflow-guard"),
              let editorNode=clip.parent, let editor=read(editorNode), editor.role=="AXGroup",
              editor.subrole=="AXCodeStyleGroup", editor.classes.isSuperset(of:["monaco-editor","focused"]),
              !editor.classes.contains(where:{$0.contains("diff-editor") || $0.contains("embedded")}),
              let instance=editor.parent, let pane=read(instance), pane.role=="AXGroup",
              pane.classes.contains("editor-instance"), !pane.classes.contains("side-by-side-editor-container"),
              !pane.classes.contains(where:{$0.contains("diff") || $0.contains("notebook")}),
              let contents=children(clipNode) else { return nil }
        var viewport: (node:Node, rect:CGRect)?
        for node in contents {
            if same(node,focus) { continue }
            guard let part=read(node) else { return nil }
            if part.role=="AXGroup" && part.classes.isSuperset(of:["lines-content","monaco-editor-background"]) {
                guard viewport == nil else { return nil }
                viewport=(node,part.frame)
            } else if part.frame.contains(anchor) { return nil }
        }
        // The same word can be reported as the focused input or as its
        // direct static text. Never climb past a control to claim a swipe.
        func onText() -> Bool {
            guard input.frame.contains(anchor) else { return false }
            if same(hit,focus) { return true }
            guard let text=read(hit), text.role=="AXStaticText", text.frame.contains(anchor),
                  let parent=text.parent else { return false }
            return same(parent,focus)
        }
        guard let canvas=viewport, same(hit,canvas.node) || onText(),
              editor.frame.contains(anchor), clip.frame.contains(anchor), pane.frame.contains(anchor),
              canvas.rect.insetBy(dx:2,dy:2).contains(anchor),
              input.frame.width.isFinite, canvas.rect.width.isFinite, input.frame.height.isFinite,
              (6...160).contains(input.frame.height), (1...65_535).contains(input.frame.width),
              (1...65_535).contains(canvas.rect.width), input.frame.intersects(canvas.rect),
              abs(input.frame.minX-canvas.rect.minX)<=1 else { return nil }
        // Monaco's 16M-point lines-content layer reports a CLIPPED AXFrame.
        // Never treat it as scrollWidth or a missing bar as "no scroll".
        // Only supply a conservative available width for the final host check.
        // native-edit-context can be just the width of a five-letter word.
        // The visible lines area is the viewport, even on a short line.
        let width=Int(canvas.rect.width.rounded(.down))
        let height=Int(input.frame.height.rounded(.up))
        return Match(editor:editorNode,focus:focus,viewport:canvas.node,
                     frame:canvas.rect,inputFrame:input.frame,
                     layout:Layout(viewportWidth:width,lineHeight:height))
    }

    typealias Evidence = Match<AXUIElement>
    // Same physical editor, not just another Code window or replaced tab.
    static func sameEditor(_ first: Evidence, _ last: Evidence) -> Bool {
        first.layout == last.layout && first.frame==last.frame && first.inputFrame==last.inputFrame &&
        CFEqual(first.editor,last.editor) &&
        CFEqual(first.focus,last.focus) && CFEqual(first.viewport,last.viewport)
    }
    static let worker=DispatchQueue(label:"wand.editor-hit",qos:.userInitiated)
    func inspect(_ receive: @escaping (Evidence) -> Void) {
        let deadline=ProcessInfo.processInfo.systemUptime+0.060
        WandProbeWindow.inspect(at:anchor,on:Self.worker,tracks:true) { windows in
            guard !Thread.isMainThread, owner>0, owner != getpid(),
                  let candidate=windows.first(where:{$0.frame.contains(anchor)}),
                  candidate.owner==owner, candidate.number==window, !candidate.aboveDesktopApp,
                  let app=NSRunningApplication(processIdentifier:owner), app.bundleIdentifier=="com.microsoft.VSCode",
                  app.isActive, ProcessInfo.processInfo.systemUptime<deadline,
                  let match=verify(in:candidate.frame,until:deadline), app.isActive,
                  ProcessInfo.processInfo.systemUptime<=deadline else { return }
            WandInputLane.shared.async {
                guard ProcessInfo.processInfo.systemUptime<=deadline else{return}
                receive(match)
            }
        }
    }

    private func verify(in bounds: CGRect, until deadline: Double) -> Evidence? {
        let application=AXUIElementCreateApplication(owner)
        func prepare(_ node: AXUIElement) -> Bool {
            let remaining=deadline-ProcessInfo.processInfo.systemUptime
            var pid: pid_t=0
            return remaining>0 && AXUIElementGetPid(node,&pid) == .success && pid==owner &&
                AXUIElementSetMessagingTimeout(node,Float(min(0.010,remaining))) == .success
        }
        func element(_ value: Any) -> AXUIElement? {
            guard CFGetTypeID(value as CFTypeRef)==AXUIElementGetTypeID() else{return nil}
            return (value as! AXUIElement)
        }
        func frame(_ value: Any) -> CGRect? {
            var rect=CGRect.zero
            guard CFGetTypeID(value as CFTypeRef)==AXValueGetTypeID(),
                  AXValueGetValue(value as! AXValue,.cgRect,&rect),
                  !rect.isNull,!rect.isInfinite, rect.origin.x.isFinite,rect.origin.y.isFinite,
                  rect.size.width.isFinite,rect.size.height.isFinite else{return nil}
            return rect
        }
        // AX reports unsupported attributes as a per-value error. A timeout
        // or any actual scroll bar vetoes the request regardless of position.
        func noReportedBar(_ value: Any) -> Bool {
            if CFGetTypeID(value as CFTypeRef)==CFNullGetTypeID() {return true}
            var error=AXError.failure
            guard CFGetTypeID(value as CFTypeRef)==AXValueGetTypeID(),
                  AXValueGetValue(value as! AXValue,.axError,&error) else{return false}
            return error == .attributeUnsupported || error == .noValue
        }
        func fields(_ node: AXUIElement, _ keys: [String]) -> [Any]? {
            var reply: CFArray?
            guard prepare(node), AXUIElementCopyMultipleAttributeValues(node,keys as CFArray,[],&reply) == .success,
                  let row=reply as? [Any], row.count==keys.count else{return nil}
            return row
        }
        guard let active=fields(application,[kAXFocusedUIElementAttribute,kAXFocusedWindowAttribute]),
              let focus=element(active[0]), let window=element(active[1]),
              let row=fields(window,["AXFrame",kAXRoleAttribute]), row[1] as? String=="AXWindow",
              let front=frame(row[0]), abs(front.minX-bounds.minX)<=1, abs(front.minY-bounds.minY)<=1,
              abs(front.width-bounds.width)<=1, abs(front.height-bounds.height)<=1 else{return nil}
        var hit: AXUIElement?
        guard prepare(application),
              AXUIElementCopyElementAtPosition(application,Float(anchor.x),Float(anchor.y),&hit) == .success,
              let hit, prepare(hit) else {return nil}
        return match(hit:hit,focus:focus,same:{CFEqual($0,$1)},read:{ node in
            guard let r=fields(node,[kAXRoleAttribute,kAXSubroleAttribute,"AXDOMClassList","AXFrame",
                                  kAXParentAttribute,kAXWindowAttribute,kAXHorizontalScrollBarAttribute]),
                  let role=r[0] as? String,let rect=frame(r[3]),let parent=element(r[4]),
                  let container=element(r[5]),CFEqual(container,window),noReportedBar(r[6]) else{return nil}
            return Part(role:role,subrole:r[1] as? String ?? "",classes:Set(r[2] as? [String] ?? []),
                        frame:rect,parent:parent)
        },children:{ node in
            var reply: CFArray?
            guard prepare(node),AXUIElementCopyAttributeValues(node,kAXChildrenAttribute as CFString,0,13,&reply) == .success,
                  let result=reply as? [AXUIElement], result.count<=12 else{return nil}
            return result
        })
    }
}
