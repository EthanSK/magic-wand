import Foundation
import Darwin

/// Ethan's debug pause: "temporarily turn off how it's sending things just so I
/// can debug it without it actually affecting doing real stuff." While paused the
/// receiver keeps reading the wand (dashboard telemetry, lights, power, calibration,
/// desk sleep) but sends no pointer, click, drag, scroll, dwell click, HUD, review,
/// screenshot, recentre or dictation action. An ongoing recording is never stopped.
/// Saved across receiver updates; status.json reports the actual running state.
struct WandActionPause {
    static let preferenceKey = "wandActionsPaused"
    static func saved(in defaults: UserDefaults = .standard) -> Bool { defaults.bool(forKey: preferenceKey) }
    static func save(_ paused: Bool, in defaults: UserDefaults = .standard) { defaults.set(paused, forKey: preferenceKey) }
    /// One lane per custom button. Previously the cases were bottom, middle and top.
    enum Lane: CaseIterable { case mouseButton, hudButton, speechButton }
    private(set) var paused = false
    private(set) var since: Date?
    /// The last dashboard request this receiver applied, echoed in status.json
    /// so the dashboard confirms the receiver's state instead of assuming it.
    private(set) var lastRequest: String?
    private var settling: Set<Lane> = []

    @discardableResult mutating func pause(at date: Date = Date()) -> Bool {
        guard !paused else { return false }
        paused = true; since = date; settling = []
        return true
    }
    @discardableResult mutating func resume() -> Bool {
        guard paused else { return false }
        paused = false; since = nil; settling = Set(Lane.allCases)
        return true
    }
    mutating func acknowledge(_ request: String) { lastRequest = request }

    /// One reported button edge. Nothing acts while paused. After resume, the
    /// first edge of each lane decides: a press is fresh input; a release ends a
    /// press from the paused interval and is swallowed, so it is never replayed.
    mutating func admit(_ lane: Lane, down: Bool) -> Bool {
        guard !paused else { return false }
        guard settling.remove(lane) != nil else { return true }
        return down
    }
}

/// The dashboard's private request: a same-user file in the receiver's own
/// support directory, written atomically by the read-only dashboard server.
/// One fixed action per request. The page can never supply notification text.
struct WandActionPauseRequest: Equatable {
    static let fileName = "actions-pause.request"
    let paused: Bool
    let id: String
    var checking: Bool? = nil
    var testNotification=false

    static func parse(_ data: Data) -> WandActionPauseRequest? {
        guard data.count <= 256, let value = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              value.count == 3, let version = value["version"] as? NSNumber, !isBoolean(version), version == 1,
              let id = value["id"] as? String, id.count == 32, id.allSatisfy({ $0.isHexDigit && !$0.isUppercase }) else { return nil }
        if let test=value["testNotification"] as? NSNumber,isBoolean(test),test.boolValue {
            return .init(paused:false,id:id,testNotification:true)
        }
        if let checking=value["checking"] as? NSNumber,isBoolean(checking),value["paused"]==nil {
            return .init(paused:true,id:id,checking:checking.boolValue)
        }
        guard let paused=value["paused"] as? NSNumber,isBoolean(paused),value["checking"]==nil else{return nil}
        return .init(paused: paused.boolValue, id: id)
    }

    /// Read and remove one pending request. Only a private, same-user regular
    /// file is accepted; links, shared permissions and oversized files are not.
    /// Returns nil when there is no request; any file found is consumed.
    static func take(at path: String) -> WandActionPauseRequest? {
        let fd = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard fd >= 0 else { if errno == ELOOP { unlink(path) }; return nil }
        defer { close(fd) }
        unlink(path)
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_uid == geteuid(), info.st_mode & S_IFMT == S_IFREG,
              info.st_mode & 0o077 == 0, info.st_size > 0, info.st_size <= 256 else { return nil }
        var bytes = [UInt8](repeating: 0, count: Int(info.st_size))
        guard read(fd, &bytes, bytes.count) == bytes.count else { return nil }
        return parse(Data(bytes))
    }

    private static func isBoolean(_ number: NSNumber) -> Bool { CFGetTypeID(number) == CFBooleanGetTypeID() }
}

/// A bounded, action-free check of the fitted controls from existing pin reports.
/// A held starting level needs release, then a fresh full cycle. No input is
/// injected, no recording is created, and completion waits for every control up.
struct WandButtonCheck {
    struct Input {let pin:String,label:String;let rest:Int}
    private struct Progress {
        let input:Input
        var level:Int?,count:UInt32?,armed=false,sawActive=false,complete=false
    }
    private var rows:[Progress]=[]
    private(set) var active=false,phase="idle",previouslyPaused=false
    private var deadline=0.0
    mutating func start(inputs:[Input],paused:Bool,now:Double) {
        rows=inputs.map {Progress(input:$0)};previouslyPaused=paused
        active=true;phase="active";deadline=now+180
    }
    private static func reading(_ fields:[Substring],pin:String) -> (Int,UInt32)? {
        let matches=fields.filter {$0.hasPrefix(pin+"=")}
        guard matches.count==1 else{return nil}
        let parts=matches[0].dropFirst(pin.count+1).split(separator:":",omittingEmptySubsequences:false)
        guard parts.count==2,let level=Int(parts[0]),(0...1).contains(level),let count=UInt32(parts[1]) else{return nil}
        return (level,count)
    }

    // Only the profile decides which contacts must be present. Every required
    // reading still has to be unique, valid and idle before desk calibration.
    static func allAtRest(_ event:String,inputs:[(pin:String,label:String,rest:Int)]) -> Bool {
        let fields=event.split(separator:" ")
        return fields.first=="in" && !inputs.isEmpty && inputs.allSatisfy {reading(fields,pin:$0.pin)?.0==$0.rest}
    }

    // A short click may start and finish between the 1.6 Hz desk readings.
    // Count a complete pulse even in a single report. This never outputs a key.
    static func wakeActivity(_ event:String,previous:String?,switches:[String],activeHigh:String?=nil)->Bool {
        guard event.hasPrefix("in ") else{return false}
        let fields=event.dropFirst(3).split(separator:" ")
        let prior=previous?.dropFirst(3).split(separator:" ") ?? []
        for pin in switches {
            guard let (level,count)=reading(fields,pin:pin) else{continue}
            if level == (pin == activeHigh ? 1 : 0) {return true} // Held heartbeat also keeps the rest clock clear.
            guard let (before,old)=reading(prior,pin:pin) else{continue}
            let delta=count &- old
            if delta>0 && delta<0x8000_0000 && (delta%2==0)==(before==level) {return true}
        }
        return false
    }
    @discardableResult mutating func observe(_ event:String,now:Double) -> Bool {
        guard active,event.hasPrefix("in ") else{return false}
        let before=statusKey
        let fields=event.dropFirst(3).split(separator:" ")
        for index in rows.indices {
            let pin=rows[index].input.pin
            guard let (level,count)=Self.reading(fields,pin:pin) else{continue}
            var row=rows[index]
            guard let previous=row.level,let previousCount=row.count else {
                row.level=level;row.count=count;row.armed=level==row.input.rest;rows[index]=row;continue
            }
            let delta=count &- previousCount
            guard delta<0x8000_0000,(delta%2==0)==(level==previous) else{continue}
            row.level=level;row.count=count
            if !row.armed {if level==row.input.rest {row.armed=true}}
            else if delta>0 {
                if level != row.input.rest {row.sawActive=true}
                else if row.sawActive || (delta>=2 && previous==row.input.rest) {row.complete=true;row.sawActive=false}
            }
            rows[index]=row
        }
        if rows.allSatisfy({$0.complete && $0.level==$0.input.rest}) {finish("complete")}
        if now>=deadline && active {finish("timedOut")}
        return statusKey != before
    }
    mutating func tick(now:Double)->Bool {guard active,now>=deadline else{return false};finish("timedOut");return true}
    mutating func finish(_ reason:String) {active=false;phase=reason}
    private var statusKey:String {rows.map {"\($0.level ?? -1):\($0.complete)"}.joined(separator:",")+phase}
    var status:[String:Any] {[
        "active":active,"phase":phase,"previouslyPaused":previouslyPaused,
        "completed":rows.filter(\.complete).count,"total":rows.count,
        "inputs":rows.map {["pin":$0.input.pin,"label":$0.input.label,"complete":$0.complete,
                            "released":$0.level==$0.input.rest] as [String:Any]}]}
}
