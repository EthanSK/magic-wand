// Identify native title bars using the original pointer lookup.
// A native drag uses the original mouse events. No app-specific frame guesses.
// Found and fixed by GPT-6.3 Astra.
import AppKit
import CoreGraphics
import ApplicationServices

/// Ethan's “single click and drop” means the first hold, even on an inactive
/// window. SwiftUI can report the scroll area below an empty header and busy
/// apps can miss the first lookup. Check the exact press off the input lane
/// while the usual tap decision is still open. — GPT-6.3 Astra
struct WandHeaderProbe {
    // Ethan's “one click and drag header” opt-in. The app identifies the
    // exact element that handles mouseDown, never its parent or visible text.
    static let dragIdentifier = "MagicWand.WindowDrag"
    let candidate: WandProbeWindow
    let deadline: Double
    let nativeStrip: Bool

    static func candidate(at point: CGPoint, windows: [WandProbeWindow], deadline: Double, roleDeadline: Double) -> Self? {
        guard !Thread.isMainThread, let front = windows.first(where: { $0.frame.contains(point) }),
              front.owner != getpid(), front.number != nil,
              !WandResizeEdge.contains(point, window: front.frame) else { return nil }
        let native = !front.aboveDesktopApp && point.y - front.frame.minY < WandTitleBarHit.maximumHeight
        let end = native ? deadline : min(deadline, roleDeadline)
        guard ProcessInfo.processInfo.systemUptime < end else { return nil }
        return Self(candidate: front, deadline: end, nativeStrip: native)
    }

    static func marked(_ identifier: String?, role: String, hit: CGRect, at point: CGPoint) -> Bool {
        identifier == dragIdentifier && !WandHoldTarget.ends(at: role) &&
            !WandHoldTarget.collectionRoles.contains(role) &&
            !hit.isEmpty && [hit.minX, hit.minY, hit.width, hit.height].allSatisfy(\.isFinite) &&
            hit.contains(point)
    }

    // A background window can be drawn slightly smaller than its AX frame.
    // Only a direct opt-in may bridge a centred, inward presentation inset.
    // Never relax edge resize, ordinary title bars or the final window ID check.
    static func sameWindow(_ shown: CGRect, frame: CGRect, marked: Bool) -> Bool {
        if WandResizeEdge.matches(shown, frame: frame) { return true }
        guard marked, !shown.isEmpty, frame.contains(shown),
              abs(shown.midX - frame.midX) <= 0.5,
              abs(shown.midY - frame.midY) <= 0.5 else { return false }
        let dx = frame.width - shown.width, dy = frame.height - shown.height
        return dx > 0 && dy > 0 && dx <= min(12, frame.width * 0.015) &&
            dy <= min(12, frame.height * 0.015)
    }

    static func accepts(role: String, hit: CGRect, at point: CGPoint) -> Bool {
        if role == "AXScrollArea" {
            // A genuine scroll area owns its full frame, including any part
            // extending under a transparent toolbar. Found and fixed by GPT-6.3 Astra.
            return !hit.isEmpty && hit.minY.isFinite && point.y < hit.minY &&
                point.x >= hit.minX && point.x < hit.maxX
        }
        return WandHoldTarget.genericRoles.contains(role) ||
            ["AXWindow", "AXToolbar", "AXHeading", "AXStaticText"].contains(role)
    }

    enum Match { case title, tabs, unresolved }

    // Ethan scrolls the Codex tab row on the first hold and reorders on a
    // tap-then-hold. A full-window AXEmptyGroup can shield the entire row
    // from a direct hit. Read only the same window's banner. Its AXTabGroup
    // can be a two-point proxy, with normal-sized buttons outside its frame.
    struct Part<Node> {
        let role: String, subrole: String
        let frame: CGRect
        let shellTab: Bool
        let children: [Node]
    }

    static func codexHeader<Node>(at point: CGPoint, window: Node,
                                  read: (Node) -> Part<Node>?) -> Match {
        var remaining = 72
        func visit(_ node: Node, depth: Int, banner: Bool) -> Match? {
            guard remaining > 0, depth < 26, let part = read(node) else { return .unresolved }
            remaining -= 1
            let inside = part.frame.contains(point)
            if banner && inside && (part.subrole == "AXTabButton" || part.shellTab) { return .tabs }
            // Skip page content and sidebars, including tabs inside a webpage.
            if part.subrole.hasPrefix("AXLandmark") && part.subrole != "AXLandmarkBanner" { return nil }
            let row = banner || part.subrole == "AXLandmarkBanner"
            guard inside || (row && part.role == "AXTabGroup") else { return nil }
            guard ["AXWindow","AXGroup","AXScrollArea","AXWebArea","AXTabGroup"].contains(part.role) else { return nil }
            for child in part.children {
                if let result = visit(child, depth: depth+1, banner: row) { return result }
            }
            return part.subrole == "AXLandmarkBanner" ? .title : nil
        }
        return visit(window, depth: 0, banner: false) ?? .title
    }

    func match(_ hit: AXUIElement, at point: CGPoint, role firstRole: inout String?,
               bundle: String) -> Match? {
        func attributes(_ item: AXUIElement, _ names: [String], limit: Double = .infinity) -> [Any]? {
            let left = min(limit, deadline - ProcessInfo.processInfo.systemUptime)
            var result: CFArray?
            guard left > 0, AXUIElementSetMessagingTimeout(item, Float(left)) == .success,
                  AXUIElementCopyMultipleAttributeValues(item, names as CFArray, [], &result) == .success,
                  let values = result as? [Any], values.count == names.count else { return nil }
            return values
        }
        func rect(_ values: [Any]) -> CGRect? {
            var origin = CGPoint.zero, size = CGSize.zero
            guard CFGetTypeID(values[0] as CFTypeRef) == AXValueGetTypeID(),
                  CFGetTypeID(values[1] as CFTypeRef) == AXValueGetTypeID(),
                  AXValueGetValue(values[0] as! AXValue, .cgPoint, &origin),
                  AXValueGetValue(values[1] as! AXValue, .cgSize, &size) else { return nil }
            return CGRect(origin: origin, size: size)
        }
        let bounds = [kAXPositionAttribute, kAXSizeAttribute]
        // Outside the title strip, batch the marker with the ordinary first
        // role lookup. No extra round trip for an unmarked page or control.
        let identity = [kAXRoleAttribute, kAXIdentifierAttribute]
        let details = bounds + [kAXWindowAttribute]
        var pid: pid_t = 0
        let values: [Any]?
        if nativeStrip {
            values = attributes(hit, identity + details)
        } else {
            guard let pair = attributes(hit, identity, limit: 0.01) else { return nil }
            firstRole = pair[0] as? String
            guard pair[1] as? String == Self.dragIdentifier,
                  let extra = attributes(hit, details) else { return nil }
            values = pair + extra
        }
        guard let values, let role = values[0] as? String else { return nil }
        firstRole = role
        let info = Array(values.dropFirst(2))
        let area = rect(info) ?? .zero
        let marked = Self.marked(values[1] as? String, role: role, hit: area, at: point)
        guard marked || (nativeStrip && Self.accepts(role: role, hit: area, at: point)) else { return nil }
        let target: AXUIElement
        if role == "AXWindow" { target = hit }
        else {
            guard CFGetTypeID(info[2] as CFTypeRef) == AXUIElementGetTypeID() else { return nil }
            target = info[2] as! AXUIElement
        }
        guard AXUIElementGetPid(target, &pid) == .success, pid == candidate.owner,
              let win = attributes(target, bounds + [kAXCloseButtonAttribute, "AXFullScreen"]),
              let frame = rect(win), Self.sameWindow(candidate.frame, frame: frame, marked: marked),
              win[3] as? Bool == false else { return nil }
        if !marked {
            guard CFGetTypeID(win[2] as CFTypeRef) == AXUIElementGetTypeID(),
                  let button = attributes(win[2] as! AXUIElement, bounds), let close = rect(button),
                  WandTitleBarHit.contains(point, window: frame, closeButton: close) else { return nil }
        }
        // A tab can only rule out a window drag. Always recheck the
        // window after the lookup before allowing a title-bar drag.
        if !marked, bundle == "com.openai.codex" {
            let names = bounds + [kAXRoleAttribute, kAXSubroleAttribute, "AXDOMClassList", kAXChildrenAttribute]
            let region = Self.codexHeader(at: point, window: target) { node in
                guard let v = attributes(node, names), let frame = rect(v), let role = v[2] as? String else { return nil }
                return Part(role: role, subrole: v[3] as? String ?? "", frame: frame,
                            shellTab: (v[4] as? [String])?.contains("@container/app-shell-tab") == true,
                            children: v[5] as? [AXUIElement] ?? [])
            }
            if region != .title { return region }
        }
        // The first lookup resolved transparent surfaces with AppKit. A second
        // unfiltered CG list would reject the same press under a clear overlay.
        // Recheck the click recipient only on that path. Never block the input
        // lane or AppKit, and never extend the original hold deadline.
        let windows = WandProbeWindow.near(point)
        let current = stillUnderPointer(point, in: windows) { number in
            confirmsClick {
                let location = CGPoint(x: point.x, y: CoreGraphics.CGDisplayBounds(CoreGraphics.CGMainDisplayID()).maxY - point.y)
                return NSWindow.windowNumber(at: location, belowWindowWithWindowNumber: 0) == number
            }
        }
        guard current else { return nil }
        return .title
    }

    // A busy window server can take over 20 ms to answer. Wait on the
    // probe worker only, and never past the original press deadline. A
    // different recipient ends the check just as promptly as a match.
    func confirmsClick(_ matches: @escaping @MainActor () -> Bool) -> Bool {
        let remaining = deadline - ProcessInfo.processInfo.systemUptime
        guard !Thread.isMainThread, remaining > 0 else { return false }
        let end = DispatchTime.now() + remaining
        let confirmed = DispatchSemaphore(value: 0)
        let lookup = DispatchGroup()
        DispatchQueue.main.async(group: lookup) {
            guard ProcessInfo.processInfo.systemUptime < deadline else { return }
            if matches() { confirmed.signal() }
        }
        return lookup.wait(timeout: end) == .success &&
            ProcessInfo.processInfo.systemUptime < deadline &&
            confirmed.wait(timeout: .now()) == .success
    }

    func stillUnderPointer(_ point: CGPoint, in windows: [WandProbeWindow],
                           receivesClick: (Int) -> Bool) -> Bool {
        let visible = windows.filter { $0.frame.contains(point) }
        guard ProcessInfo.processInfo.systemUptime < deadline,
              let first = visible.first, let number = candidate.number,
              let same = visible.first(where: { $0.number == number }),
              same.owner == candidate.owner, same.frame == candidate.frame else { return false }
        if first.number == number { return true }
        return first.aboveDesktopApp && receivesClick(number) &&
            ProcessInfo.processInfo.systemUptime < deadline
    }
}
