import AppKit
setbuf(stdout, nil)
_ = NSApplication.shared
// The first-setup card without opening a window.
let files = FileManager.default
let root = files.temporaryDirectory.appendingPathComponent("wand-power-\(getpid())")
defer { try? files.removeItem(at: root) }
var made = 0

func folder(_ names: [String] = []) -> URL {
    made += 1
    let url = root.appendingPathComponent("\(made)")
    try! files.createDirectory(at: url, withIntermediateDirectories: true)
    for name in names { try! Data("{}".utf8).write(to: url.appendingPathComponent(name)) }
    return url
}
func pending(_ url: URL, hasChoice: Bool = false) -> Bool {
    WandPowerIntroduction(in: url, hasChoice: hasChoice).pending
}

// Opening the app before there is a Wand doesn't use up the first setup.
let fresh = folder(["receiver.log", "status.json", "device.json", "receiver.lock", "recording-state.json"])
precondition(pending(fresh), "a new user")
let mode = try! files.attributesOfItem(atPath: fresh.appendingPathComponent(WandPowerIntroduction.fileName).path)[.posixPermissions] as! NSNumber
precondition(mode.intValue == 0o600, "a private marker")
// Quit halfway: the Wand has connected, but setup isn't finished.
try! Data("{}".utf8).write(to: fresh.appendingPathComponent("sense-device.json"))
precondition(pending(fresh), "setup continues after a relaunch")
let first = WandPowerIntroduction(in: fresh, hasChoice: false)
precondition(first.claim() && !pending(fresh), "never offered twice")

// Anything an earlier connection left behind means an existing setup, for good.
for name in ["sense-device.json", "battery-history.json", "calibrations", "active-bridge.json", "desk-reference.json",
             "desk-reference-sense-0000000000000000.json", "key-layout-0000000000000000-30.json", "rate-totals-0000000000000000-30.json"] {
    let existing = folder([name])
    precondition(!pending(existing), "an update stays quiet: \(name)")
    try! files.removeItem(at: existing.appendingPathComponent(name))
    precondition(!pending(existing), "and stays quiet later: \(name)")
}
let chosen = folder()
precondition(!pending(chosen, hasChoice: true) && !pending(chosen), "a saved Power Mode choice needs no introduction")
let later = folder()
precondition(pending(later) && !pending(later, hasChoice: true) && !pending(later), "nor does one saved during setup")
precondition(!pending(root.appendingPathComponent("missing")), "an unreadable folder is unknown, not new")
let odd = folder()
try! Data("something else".utf8).write(to: odd.appendingPathComponent(WandPowerIntroduction.fileName))
precondition(!pending(odd), "an unknown marker stays quiet")
print("PASS: first setup only")

let offer = WandPowerIntroduction(in: folder(), hasChoice: false)
precondition(offer.begin() && !offer.begin(), "one at a time")
offer.finish(settled: false)
precondition(offer.pending && offer.begin(), "no room yet, so try later")
offer.finish(settled: true)
precondition(!offer.pending && !offer.begin())
let gone = folder(), unsaved = WandPowerIntroduction(in: gone, hasChoice: false)
try! files.removeItem(at: gone)
precondition(!unsaved.claim(), "an unsaved marker is reported, so the card stays away")
print("PASS: one offer")

let laptop = CGRect(x: 0, y: 0, width: 1440, height: 875), large = CGRect(x: -2560, y: 0, width: 2560, height: 1415)
let window = CGRect(x: 80, y: 77, width: 1280, height: 720)
let corner = WandPowerPlacement.frame(visible: laptop, avoiding: [])!
precondition(laptop.contains(corner) && corner.maxX == 1424 && corner.maxY == 859, "top right")
precondition(WandPowerPlacement.frame(visible: laptop, avoiding: [window]) == nil, "waits instead of covering the setup window")
precondition(WandPowerPlacement.frame(visible: large, avoiding: [window.offsetBy(dx: -2000, dy: 270)]) != nil, "a large display has room")
let guide = CGRect(x: 956, y: 487, width: 340, height: 300)
let beside = WandPowerPlacement.frame(visible: laptop, avoiding: [guide])!
precondition(!beside.intersects(guide) && laptop.contains(beside), "clear of the Wand Guide")
precondition(WandPowerPlacement.frame(visible: CGRect(x: 0, y: 0, width: 300, height: 300), avoiding: []) == nil)
print("PASS: placement")

// The card shows the state in use, whatever was asked for.
var effective = true, failure: String?, asked: [Bool] = [], closed = 0, motion = false
let card = WandPowerCard(isOn: { effective }, change: { on in
    asked.append(on)
    if failure == nil { effective = on }
    return failure
}, close: { closed += 1 }, allowsMotion: { motion })
precondition(card.titleText == "Power Mode (Magic Trail) on" && card.toggle.isOn && card.art.isLit)
func checkPowerHeading() {
    let field = card.subviews.compactMap { $0 as? NSTextField }.first { $0.stringValue == card.titleText }!
    precondition(field.intrinsicContentSize.width <= field.frame.width, "The complete Power Mode name and state fit")
    precondition(field.frame.maxX <= card.toggle.frame.minX, "Keep the switch clear")
}
checkPowerHeading()
precondition(asked.isEmpty, "showing the card changes nothing")
card.toggle.press()
checkPowerHeading()
precondition(asked == [false] && card.titleText == "Power Mode (Magic Trail) off" && !card.toggle.isOn && !card.art.isLit)
precondition(card.toggle.accessibilityPerformPress() && asked == [false, true] && card.toggle.isOn, "usable while off")
failure = "Couldn’t save."
card.toggle.press()
precondition(card.toggle.isOn && card.titleText == "Power Mode (Magic Trail) on" && card.noteText == failure, "a failed save springs back")
card.refresh()
precondition(card.noteText == failure, "unrelated news keeps the error")
effective = false
card.refresh()
precondition(!card.toggle.isOn && card.noteText == "You can change this in Settings.", "a change made elsewhere shows here")
failure = nil
precondition(closed == 0, "using the switch never closes the card")
print("PASS: switch and errors")

card.toggle.press()
precondition(card.art.isLit && !card.art.isMoving, "Reduce Motion gets the finished picture")
card.toggle.press()
motion = true
card.toggle.press()
precondition(card.art.isLit && card.art.isMoving, "turning on draws the trail once")
card.toggle.press()
precondition(!card.art.isLit && !card.art.isMoving, "nothing moves while off")
print("PASS: motion")
