// A synthetic clock and an isolated directory exercise the same writer as
// the Receiver. No app or sensor is started. — GPT-6.3 Astra
import Foundation

let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
defer { try? FileManager.default.removeItem(at: folder) }
let path = folder.appendingPathComponent("battery-history.json")
let a = String(repeating: "a", count: 16), b = String(repeating: "b", count: 16)
let log = WandBatteryHistory(directory: folder, enabled: true)
struct Archive: Decodable {
    let selected: String
    let boards: [String: [WandBatteryHistory.Entry]]
}
func read(_ writer: WandBatteryHistory) throws -> Archive {
    writer.flush()
    return try JSONDecoder().decode(Archive.self, from: Data(contentsOf: path))
}
func send(_ time: Double, _ mode: WandBatteryHistory.Mode = .active, _ mv: Int = 3900,
          _ expiry: Double = 0, _ usb: Bool = false, _ charging: Bool = false,
          to writer: WandBatteryHistory = log) {
    writer.sample(millivolts: mv, percent: mv == 3900 ? 71 : 65, charging: charging,
                  transport: usb ? "USB" : "Bluetooth", mode: mode, awakeUntil: expiry, at: time)
}
log.connect(board: a, wake: false, at: 0)
for t in stride(from: 1, through: 321, by: 10) { send(Double(t)) }
let periodic = try read(log)
precondition(periodic.boards[a]?.map(\.time) == [0, 1, 301])
let permissions = try FileManager.default.attributesOfItem(atPath: path.path)[.posixPermissions] as? Int
precondition(permissions == 0o600)
send(331, .resting, 3900, 350)
send(341, .deskSleep, 3900, 350)
send(351, .deskSleep)
send(361, .deskSleep)
log.disconnect(standby: true, at: 366)
log.disconnect(at: 367)
log.connect(board: a, wake: true, at: 19000)
send(19005, .active, 3850)
send(19015, .active, 3850)
send(19120, .active, 3850)
send(19130, .active, 3850, 0, true, true)
send(19140, .active, 3850, 0, true, false)
log.setEnabled(false, at: 19142)
let paused = try read(log)
let rows = paused.boards[a]!
precondition(rows.filter { $0.kind == .sample }.map(\.time) ==
             [1, 301, 321, 331, 341, 351, 361, 19005, 19015, 19120, 19130, 19140])
precondition(rows.filter { $0.awakeUntil != nil }.map(\.time) == [331, 341])
precondition(rows.filter { $0.kind != .sample }.map(\.kind) == [.connected,.standby,.connected,.gap,.paused])
let previous = try Data(contentsOf: path)
send(19155)
log.disconnect(at: 19156)
log.flush()
let restarted = WandBatteryHistory(directory: folder, enabled: false)
restarted.connect(board: a, wake: true, at: 19500)
send(19510, to: restarted)
restarted.connect(board: b, wake: false, at: 19520)
restarted.flush()
precondition(restarted.status["otherBoard"] as? Bool == true)
let pausedBytes = try Data(contentsOf: path)
precondition(pausedBytes == previous)
restarted.connect(board: a, wake: true, at: 19600)
restarted.setEnabled(true, at: 19601)
send(19610, to: restarted)
restarted.disconnect(at: 19611)
restarted.connect(board: b, wake: false, at: 19620)
send(19630, to: restarted)
restarted.disconnect(standby: true, at: 19631)
send(19640, to: restarted)
let after = try read(restarted)
precondition(after.selected == b && restarted.status["otherBoard"] as? Bool == false)
precondition(after.boards[b]?.map(\.kind) == [.connected,.sample,.standby,.gap,.sample])
precondition(after.boards[a]?.suffix(3).map(\.kind) == [.resumed,.sample,.offline])
print(String(decoding: try JSONEncoder().encode(after.boards[a]!), as: UTF8.self))
send(300000, to: restarted)
let trimmed = try read(restarted)
precondition(trimmed.boards[a] == nil && trimmed.boards[b]?.map(\.time) == [300000, 300000])
try FileManager.default.removeItem(at: path)
try FileManager.default.createSymbolicLink(at: path, withDestinationURL: folder)
let unsafe = WandBatteryHistory(directory: folder, enabled: true)
unsafe.connect(board: a, wake: true)
unsafe.flush()
precondition(unsafe.status["storageProblem"] as? Bool == true)
