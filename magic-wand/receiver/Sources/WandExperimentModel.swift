// Reusable experiment configuration and constant-memory rate counters.
// Receiver input only increments counters; a separate UI tick reads them.
// Statistics never schedule, alter, combine or replay pointer/sensor input.
import Foundation
import CoreFoundation

struct WandExperimentConfiguration: Equatable {
    static let comparisonRates = [104, 208, 416]
    static let rates: Set<Int> = Set(comparisonRates + [833, 1660, 3330, 6660])
    let visible: Bool
    let label: String
    let sensorHz: Int?
    var manualClick = false

    static func parse(_ data: Data) -> Self? {
        guard data.count <= 2048,
              let value = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              Set(value.keys).isSubset(of: ["version", "visible", "label", "sensorHz", "manualClick"]),
              let version = value["version"] as? NSNumber,
              CFGetTypeID(version) != CFBooleanGetTypeID(), version.doubleValue == 1,
              let visibleNumber = value["visible"] as? NSNumber, CFGetTypeID(visibleNumber) == CFBooleanGetTypeID(),
              let visible = value["visible"] as? Bool,
              let label = value["label"] as? String, !label.isEmpty, label.count <= 80,
              !label.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }) else { return nil }
        var hz: Int?
        if let raw = value["sensorHz"] {
            guard let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                  number.doubleValue.isFinite, number.doubleValue == number.doubleValue.rounded(),
                  number.doubleValue >= 104, number.doubleValue <= 6660,
                  rates.contains(number.intValue) else { return nil }
            hz = number.intValue
        }
        var manualClick = false
        if let raw = value["manualClick"] {
            guard let number = raw as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID(),
                  let enabled = raw as? Bool else { return nil }
            manualClick = enabled
        }
        return .init(visible: visible, label: label, sensorHz: hz, manualClick: manualClick)
    }
}

struct WandExperimentRates: Equatable {
    let readings: Double
    let frames: Double
    let pointerEvents: Double
}

struct WandExperimentRateCounter {
    private var since: Double?
    private var readings = 0, frames = 0, pointerEvents = 0

    mutating func reset(now: Double) {
        since = now; readings = 0; frames = 0; pointerEvents = 0
    }
    mutating func frame(readingCount: Int) {
        guard (1...255).contains(readingCount) else { return }
        readings += readingCount; frames += 1
    }
    mutating func postedPointerEvent() { pointerEvents += 1 }
    mutating func measure(now: Double) -> WandExperimentRates? {
        guard now.isFinite else { return nil }
        guard let start = since, now >= start else { reset(now: now); return nil }
        let seconds = now - start
        guard seconds >= 1 else { return nil }
        let value = WandExperimentRates(readings: Double(readings) / seconds,
                                        frames: Double(frames) / seconds,
                                        pointerEvents: Double(pointerEvents) / seconds)
        reset(now: now)
        return value
    }
}

struct WandExperimentRateReply: Equatable {
    let hz: Int
    let mode: Int
    let accepted: Bool

    static func parse(_ event: String) -> Self? {
        let parts = event.split(separator: " ")
        guard parts.count == 4, parts[0] == "rate",
              parts[1].hasPrefix("hz="), let hz = Int(parts[1].dropFirst(3)),
              WandExperimentConfiguration.rates.contains(hz),
              parts[2].hasPrefix("mode="), let mode = Int(parts[2].dropFirst(5)), (0...2).contains(mode),
              parts[3] == "ok=1" || parts[3] == "ok=0" else { return nil }
        return .init(hz: hz, mode: mode, accepted: parts[3] == "ok=1")
    }
}

/// Active Bluetooth time at each confirmed sensor rate. Only uninterrupted
/// pairs of battery readings count toward voltage loss. A rate change, sleep,
/// charging, a stall or missing telemetry breaks the pair. Never sum only
/// downward changes: small upward fluctuations must cancel downward noise.
struct WandRateComparison {
    struct Total: Codable, Equatable {
        var seconds=0.0, compared=0.0, drop=0.0
        var valid: Bool {
            [seconds,compared,drop].allSatisfy(\.isFinite) && seconds>=0 && compared>=0 && compared<=seconds
        }
    }
    typealias Totals = [Int:Total]
    private(set) var totals: Totals = [:]
    private var previous: (time:Double,wall:Double,hz:Int)?
    private var anchor: (time:Double,mV:Int)?
    private var lastBattery: Double?
    var rows: [[String:Any]] {
        WandExperimentConfiguration.comparisonRates.map { hz in
            let t=totals[hz] ?? Total()
            return ["hz":hz,"activeSeconds":Int(t.seconds),"comparedSeconds":Int(t.compared),"dropMV":t.drop]
        }
    }
    static func load(_ file:URL) throws -> Totals {
        guard FileManager.default.fileExists(atPath:file.path) else{return [:]}
        let info=try file.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey,.isSymbolicLinkKey])
        guard info.isRegularFile==true,info.isSymbolicLink != true,(info.fileSize ?? Int.max)<4096 else {throw CocoaError(.fileReadCorruptFile)}
        let result=try JSONDecoder().decode(Totals.self,from:Data(contentsOf:file))
        guard result.allSatisfy({WandExperimentConfiguration.comparisonRates.contains($0.key) && $0.value.valid && $0.value.seconds<1e10 && abs($0.value.drop)<1e10}) else {throw CocoaError(.fileReadCorruptFile)}
        return result
    }
    static func save(_ totals:Totals,to file:URL) throws {
        try JSONEncoder().encode(totals).write(to:file,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
    }
    mutating func restore(_ values:Totals) {interrupt();totals=values}
    mutating func interrupt() {previous=nil;anchor=nil;lastBattery=nil}
    mutating func tick(now:Double,wall:Double,hz:Int?,readings:Double,measured:Double,mV:Int,eligible:Bool) {
        guard eligible,let hz,WandExperimentConfiguration.comparisonRates.contains(hz),
              now.isFinite,wall.isFinite,(0...15).contains(now-measured),(2500...4500).contains(mV),
              (0.65...1.35).contains(readings/Double(hz)) else {interrupt();return}
        defer {previous=(now,wall,hz)}
        guard let prior=previous,prior.hz==hz,(0.1...2.5).contains(now-prior.time),
              abs((wall-prior.wall)-(now-prior.time))<1 else {
            interrupt();lastBattery=measured;return
        }
        totals[hz,default:Total()].seconds+=now-prior.time
        // A fresh pack sample must fall entirely inside this trial.
        guard measured != lastBattery else{return}
        lastBattery=measured
        guard measured>=prior.time-2.5,(3550...4050).contains(mV) else{anchor=nil;return}
        defer {anchor=(measured,mV)}
        if let start=anchor,(6...15).contains(measured-start.time),abs(start.mV-mV)<=75 {
            totals[hz,default:Total()].compared+=measured-start.time
            totals[hz,default:Total()].drop+=Double(start.mV-mV)
        }
    }
}
