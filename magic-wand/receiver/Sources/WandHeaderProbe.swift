// Identify native title bars using the original pointer lookup.
// A native drag uses the original mouse events. No app-specific frame guesses.
// Found and fixed by GPT-6.3 Astra.
import AppKit
import ApplicationServices

/// Ethan's “single click and drop” means the first hold, even on an inactive
/// window. SwiftUI can report the scroll area below an empty header and busy
/// apps can miss the first lookup. Check the exact press off the input lane
/// while the usual tap decision is still open. — GPT-6.3 Astra
struct WandHeaderProbe {
    let candidate: WandProbeWindow
    let deadline: Double

    static func candidate(at point: CGPoint, windows: [WandProbeWindow], deadline: Double) -> Self? {
        guard !Thread.isMainThread, let front = windows.first(where: { $0.frame.contains(point) }),
              front.owner != getpid(), !front.aboveDesktopApp, front.number != nil,
              point.y - front.frame.minY < WandTitleBarHit.maximumHeight,
              !WandResizeEdge.contains(point, window: front.frame),
              ProcessInfo.processInfo.systemUptime < deadline else { return nil }
        return Self(candidate: front, deadline: deadline)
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

    func matches(_ hit: AXUIElement, at point: CGPoint, role firstRole: inout String?) -> Bool {
        func inTime(_ item: AXUIElement) -> Bool {
            let left = deadline - ProcessInfo.processInfo.systemUptime
            return left > 0 && AXUIElementSetMessagingTimeout(item, Float(left)) == .success
        }
        func attributes(_ item: AXUIElement, _ names: [String]) -> [Any]? {
            var result: CFArray?
            guard inTime(item), AXUIElementCopyMultipleAttributeValues(item, names as CFArray, [], &result) == .success,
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
        var pid: pid_t = 0
        guard let info = attributes(hit, bounds + [kAXRoleAttribute, kAXWindowAttribute]),
              let role = info[2] as? String else { return false }
        firstRole = role
        guard Self.accepts(role: role, hit: rect(info) ?? .zero, at: point) else { return false }
        let target: AXUIElement
        if role == "AXWindow" { target = hit }
        else {
            guard CFGetTypeID(info[3] as CFTypeRef) == AXUIElementGetTypeID() else { return false }
            target = info[3] as! AXUIElement
        }
        guard AXUIElementGetPid(target, &pid) == .success, pid == candidate.owner,
              let win = attributes(target, bounds + [kAXCloseButtonAttribute, "AXFullScreen"]),
              let frame = rect(win), WandResizeEdge.matches(candidate.frame, frame: frame),
              win[3] as? Bool == false, CFGetTypeID(win[2] as CFTypeRef) == AXUIElementGetTypeID(),
              let button = attributes(win[2] as! AXUIElement, bounds), let close = rect(button),
              WandTitleBarHit.contains(point, window: frame, closeButton: close),
              let front = WandProbeWindow.near(point).first(where: { $0.frame.contains(point) }) else { return false }
        return front.number == candidate.number && front.owner == candidate.owner &&
            front.frame == candidate.frame && ProcessInfo.processInfo.systemUptime < deadline
    }
}
