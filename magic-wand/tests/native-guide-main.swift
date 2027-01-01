import AppKit
setbuf(stdout, nil)
// The instruction panel's logic without opening a window: generated content,
// Sense labels, placement, agent requests and the saved close choice.
let generated = URL(fileURLWithPath: CommandLine.arguments[1])
let data = try! Data(contentsOf: generated)
for onPad in [false,true] {
    for offPad in [false,true] {
        let guide = WandGuideContent.parse(data, sense:true, touch:true, contextual:true,
                                          onPadDouble:onPad, offPadDouble:offPad)!
        let names = guide.sections[1].rows.compactMap { $0.first }
        precondition(names.contains("Double-click on the pad") == onPad)
        precondition(names.contains("Double-click off the pad") == offPad)
    }
}
let sense = WandGuideContent.parse(data, sense: true)!, puck = WandGuideContent.parse(data, sense: false)!
let headings = sense.sections.map(\.heading)
precondition(headings[0] == "Bottom left · HUD button · Agentic Mouse HUD" && headings[1] == "Button 2 · centre · Mouse button · Mouse"
             && headings[2] == "Bottom right · Speech button · Speech to text", "physical Sense buttons, not finger names: \(headings)")
precondition(puck.sections[0].heading == "HUD button · Agentic Mouse HUD", "the Puck uses the same button names")
let all = sense.sections.flatMap(\.rows).map { $0.joined(separator: " ") }.joined(separator: "\n")
for needle in ["aim at a single action", "let go in the centre first", "Double-click to close", "select it (dots)", "hold the HUD button and move to adjust", "release to capture", "Triple tap", "screenshot", "Stage files", "dictation", "mouse follow", "After 10 minutes, the lights flash twice", "All three buttons", "Recording"] {
    precondition(all.lowercased().contains(needle.lowercased()), "the guide covers \(needle)")
}
precondition(!all.contains("hold Middle again") && !all.contains("hold the HUD button again"), "the superseded next-hold flow is gone")
// Superseded 2026-10-29/30: unheld dotted adjustment and stop-to-capture screenshots.
for retired in ["click Middle to finish", "then stop to capture", "stopping after movement ends the selection"] {
    precondition(!all.contains(retired), "retired guide wording is gone: \(retired)")
}
precondition(all.contains("hold the mouse button and move to select the area"), "screenshots are held and released like a mouse button")
print("PASS: generated content with Sense button positions")

// Top-right of the visible display, clear of the centred HUD and bottom-centre Agent Flow.
for visible in [CGRect(x: 0, y: 0, width: 1440, height: 875), CGRect(x: 0, y: 25, width: 1280, height: 775), CGRect(x: -1920, y: 0, width: 1920, height: 1055)] {
    let frame = WandGuidePlacement.frame(visible: visible, contentHeight: 2000)
    precondition(visible.contains(frame), "inside the display: \(frame) in \(visible)")
    precondition(frame.minX > visible.midX + visible.width * 0.12, "clear of the centred HUD: \(frame)")
    precondition(abs(frame.maxY - (visible.maxY - max(16, visible.height * 0.1))) < 0.01 && abs(frame.maxX - (visible.maxX - max(16, visible.width * 0.1))) < 0.01, "top right")
    let short = WandGuidePlacement.frame(visible: visible, contentHeight: 300)
    precondition(short.height == 300 && short.minY > visible.minY + visible.height * 0.5, "a short guide stays high, away from Agent Flow")
}
print("PASS: placement")

// Agent requests: strict shape only.
let id = String(repeating: "a", count: 32)
precondition(WandGuideRequest.parse(Data(#"{"version":1,"visible":true,"id":"\#(id)"}"#.utf8)) == .init(visible: true, id: id))
for bad in [#"{"version":1,"visible":1,"id":"\#(id)"}"#, #"{"version":2,"visible":true,"id":"\#(id)"}"#,
            #"{"version":1,"visible":true,"id":"short"}"#, #"{"version":1,"visible":true,"id":"\#(id)","x":1}"#] {
    precondition(WandGuideRequest.parse(Data(bad.utf8)) == nil, bad)
}
let folder = FileManager.default.temporaryDirectory.appendingPathComponent("wand-guide-\(getpid())")
try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: folder) }
let requestPath = folder.appendingPathComponent(WandGuideRequest.fileName).path
FileManager.default.createFile(atPath: requestPath, contents: Data(#"{"version":1,"visible":true,"id":"\#(id)"}"#.utf8), attributes: [.posixPermissions: 0o644])
precondition(WandGuideRequest.take(at: requestPath) == nil && !FileManager.default.fileExists(atPath: requestPath), "a shared-permission request is refused and consumed")
FileManager.default.createFile(atPath: requestPath, contents: Data(#"{"version":1,"visible":false,"id":"\#(id)"}"#.utf8), attributes: [.posixPermissions: 0o600])
precondition(WandGuideRequest.take(at: requestPath)?.visible == false, "a private request is read once")
print("PASS: agent requests")

// Visibility: the close button is remembered; reconnecting or relaunching never reopens it.
final class Fake: WandGuidePresenting {
    var onUserClose: (() -> Void)?
    var shown = 0, dismissed = 0
    func present(_ content: WandGuideContent) { shown += 1 }
    func dismiss() { dismissed += 1 }
}
let preference = folder.appendingPathComponent("guide.json")
let fake = Fake(), controller = WandGuideController(preference: preference, presenter: fake, content: { sense })
controller.restore()
precondition(!controller.visible && fake.shown == 0, "never shown without a choice or a request")
controller.apply(.init(visible: true, id: id))
precondition(controller.visible && fake.shown == 1 && controller.lastRequest == id && controller.savedVisible, "an agent can show it")
var changes = 0
controller.onChange = { changes += 1 }
controller.refreshVisibleContent()
precondition(changes == 0 && fake.shown == 2 && controller.savedVisible)
fake.onUserClose?()
controller.refreshVisibleContent()
precondition(changes == 1 && fake.shown == 2)
precondition(!controller.visible && !controller.savedVisible, "the close button hides it and is remembered")
let relaunch = Fake(), again = WandGuideController(preference: preference, presenter: relaunch, content: { sense })
again.restore()
precondition(relaunch.shown == 0, "after a manual close it does not reopen on launch or reconnect")
again.set(true)
let third = Fake(), reopened = WandGuideController(preference: preference, presenter: third, content: { sense })
reopened.restore()
precondition(third.shown == 1, "left open, it is back after a restart")
reopened.apply(.init(visible: false, id: id))
precondition(!reopened.visible && third.dismissed == 1 && !reopened.savedVisible, "an agent can hide it")
let empty = Fake(), missing = WandGuideController(preference: folder.appendingPathComponent("other.json"), presenter: empty, content: { nil })
missing.set(true)
precondition(!missing.visible && empty.shown == 0, "no content, no empty panel")
print("PASS: visibility and saved choice")

// Settings must keep the panel and choice unchanged when saving fails. — GPT-6.1 Sol
let failedPresenter = Fake()
let failed = WandGuideController(preference: folder.appendingPathComponent("missing/guide.json"),
                                 presenter: failedPresenter, content: { sense })
do { try failed.setPersisted(true); preconditionFailure("failed save was hidden") } catch {}
precondition(!failed.visible && failedPresenter.shown == 0)
let old = try Data(contentsOf: preference)
try Data("{damaged".utf8).write(to: preference)
do { try reopened.setPersisted(true); preconditionFailure("damaged guide replaced") } catch {}
precondition(!reopened.visible && third.shown == 1)
let damagedGuide = try String(contentsOf: preference, encoding: .utf8)
precondition(damagedGuide == "{damaged")
try old.write(to: preference)
print("PASS: guide save failures preserve the working state")

// Temporary dashboard toggles, including the native close button, never save.
let savedBytes = try Data(contentsOf: preference)
precondition(controller.setForSession(true) && controller.visible)
let checkedBytes1 = try Data(contentsOf: preference)
precondition(checkedBytes1 == savedBytes)
fake.onUserClose?()
precondition(!controller.visible)
let checkedBytes2 = try Data(contentsOf: preference)
precondition(checkedBytes2 == savedBytes)
precondition(controller.setForSession(false))
try controller.setPersisted(true)
fake.onUserClose?()
precondition(!controller.savedVisible, "a later explicit saved choice restores normal close persistence")
print("PASS: session Guide and close leave saved bytes unchanged")

let swapped=WandGuideContent.parse(data,sense:true,swapped:true)!
precondition(swapped.sections[0].heading.hasPrefix("Bottom right · HUD button") && swapped.sections[2].heading.hasPrefix("Bottom left · Speech button"))
let legacy=WandGuideContent.parse(data,sense:true,hasReplacementKeys:false)!
precondition(legacy.sections[0].heading.hasPrefix("Button 1 · left"))
print("PASS: complete normal/swapped role labels and legacy guide")

for swap in [false,true] {
    let guide=WandGuideContent.parse(data,sense:true,swapped:swap,circle:true)!
    precondition(guide.sections.contains{$0.heading=="Top right · Current app"})
    precondition(!legacy.sections.contains{$0.heading.contains("Top right")} && !puck.sections.contains{$0.heading.contains("Top right")})
    precondition(guide.sections.contains{$0.heading=="Top left · Draw to screenshot"})
    precondition(guide.sections.first{$0.heading=="Top right · Current app"}!.rows.joined().joined().contains("press the mouse button and bottom left in either order. Keep either button down to aim. Release both to choose."))
    precondition(guide.sections.first{$0.heading=="Top left · Draw to screenshot"}!.rows.joined().joined().contains("press the mouse button and bottom right in either order. Keep either button down to draw. Release both to capture."))
    for original in [sense,puck,WandGuideContent.parse(data,sense:true,hasReplacementKeys:false,circle:true)!] {
        precondition(!original.sections.contains{$0.heading.contains("Draw to screenshot")})
    }
}
