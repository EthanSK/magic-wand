import Foundation
func log(_ values: Any...) {}
// A visible, hung WebKit page can outlive its last successful load. — GPT-6.3 Astra
var health = WandPageHealth()
guard case .probe(let old) = health.check(visible:true) else { fatalError() }
precondition(health.check(visible:true) == .wait)
for _ in 0..<10 { precondition(health.check(visible:false) == .wait) }
precondition(health.check(visible:true) == .wait)
precondition(health.check(visible:true) == .replace)
guard case .probe(let next) = health.check(visible:true) else { fatalError() }
health.replied(old)
for _ in 0..<10 { precondition(health.check(visible:true) == .wait) }
health.replied(next)
guard case .probe(let good) = health.check(visible:true) else { fatalError() }
health.replied(good)
guard case .probe = health.check(visible:true) else { fatalError() }
precondition(health.check(visible:true) == .wait)
precondition(health.check(visible:true) == .replace)
health.reset()
guard case .probe = health.check(visible:true) else { fatalError() }
let python = CommandLine.arguments[1], script = CommandLine.arguments[2], receipt = CommandLine.arguments[5]
let port = Int(CommandLine.arguments[3])!, otherPort = Int(CommandLine.arguments[4])!
func process(_ port: Int, mode: String = "valid") -> Process {
    let value = Process(); value.executableURL = URL(fileURLWithPath: python)
    value.arguments = ["-u", script, String(port), mode, receipt]
    value.standardError = FileHandle.nullDevice
    return value
}
func wait(_ label: String, _ predicate: () -> Bool) {
    let deadline = Date().addingTimeInterval(6)
    while !predicate() && Date() < deadline {
        _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.01))
    }
    precondition(predicate(), label)
}
func spin(_ seconds: Double) {
    RunLoop.main.run(until: Date().addingTimeInterval(seconds))
}
let url = URL(string: "http://127.0.0.1:\(port)/")!
var owned: [Process] = [], firstEvents: [String] = []
let owner = WandReceiverDashboard(url: url, checkInterval: 0.1, makeProcess: {
    let p = process(port, mode: "slow"); owned.append(p); return p
}, report: { firstEvents.append($0) })
owner.start()
wait("headless receiver startup must serve the view") { firstEvents.contains("RECEIVER_DASHBOARD_READY") }
for _ in 0..<5 { owner.start() }
spin(0.15); precondition(owned.count == 1, "one owner after repeated starts")
var callback = false
owner.whenReady { callback = true }
precondition(callback)
var rechecked = false
owner.whenReady(recheck: true) { rechecked = true }
precondition(!rechecked, "the Diagnostics window must wait for the new probe")
wait("verify the existing reader before navigation") { rechecked }
owned[0].terminate()
wait("a lost observer must restart without opening Diagnostics") {
    owned.count == 2 && firstEvents.filter { $0 == "RECEIVER_DASHBOARD_READY" }.count == 2
}
precondition(owned[0].processIdentifier != owned[1].processIdentifier)
var reused: [Process] = [], reusedEvents: [String] = []
let second = WandReceiverDashboard(url: url, checkInterval: 0.1, makeProcess: {
    let p = process(port); reused.append(p); return p
}, report: { reusedEvents.append($0) })
second.start()
wait("reuse existing endpoint") { reusedEvents.contains("RECEIVER_DASHBOARD_READY") }
precondition(reused.isEmpty, "do not create a competing reader")
owner.stop()
wait("recover a reused observer after its owner disappears") {
    reused.count == 1 && reusedEvents.filter { $0 == "RECEIVER_DASHBOARD_READY" }.count == 2
}
second.stop()
wait("stop owned observer") { reused.allSatisfy { !$0.isRunning } }
spin(0.25); precondition(reused.count == 1, "Quit must not restart the reader")

let foreign = process(otherPort, mode: "foreign"), foreignOutput = Pipe()
foreign.standardOutput = foreignOutput
try! foreign.run()
precondition(!foreignOutput.fileHandleForReading.availableData.isEmpty)
var foreignLaunches = 0, foreignEvents: [String] = []
let refused = WandReceiverDashboard(url: URL(string: "http://127.0.0.1:\(otherPort)/")!,
    checkInterval: 0.1, makeProcess: {
        foreignLaunches += 1; return process(otherPort)
    }, report: { foreignEvents.append($0) })
refused.start()
var didOpen = false
refused.whenReady(recheck: true) { didOpen = true }
wait("reject unrelated service") { foreignEvents.contains("RECEIVER_DASHBOARD_UNEXPECTED_RESPONSE") }
precondition(!didOpen, "never open a foreign page inside the receiver")
refused.stop()
precondition(foreignLaunches == 0 && foreign.isRunning, "preserve a foreign server")
foreign.terminate()
print("PASS: startup without UI, one observer, exit recovery, reused-service recovery, stop and foreign-port preservation")
