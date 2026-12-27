import Foundation
import Darwin

/// Only report a refused user gesture. The receiving app owns anything
/// delivered successfully, including a refusal after accepting a datagram.
enum WandActionBlock: Equatable {
    case paused, accessibility, speechUnavailable, screenshotUnavailable, scrolling, selecting, starting

    var message: String {
        switch self {
        case .paused: return "Wand actions paused. Resume them in Debug."
        case .accessibility: return "Allow Wand Receiver in Accessibility."
        case .speechUnavailable: return "Can’t reach Agent Flow. Check that it’s open."
        case .screenshotUnavailable: return "Can’t reach Agentic Mouse. Check that it’s open."
        case .scrolling: return "Stop scrolling, then try the screenshot again."
        case .selecting: return "Finish the current screenshot first."
        case .starting: return "Wand not ready. Try again when connected."
        }
    }
}

struct WandActionNotices {
    private var last: (reason: WandActionBlock, time: Double)?

    mutating func admit(_ reason: WandActionBlock, now: Double) -> Bool {
        if let last, last.reason == reason, now - last.time < 4 { return false }
        last = (reason, now)
        return true
    }
}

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
    var setupButtons:String?
    var wandChoice:String?

    static func parse(_ data: Data) -> WandActionPauseRequest? {
        guard data.count <= 256, let value = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              value.count == 3, let version = value["version"] as? NSNumber, !isBoolean(version), version == 1,
              let id = value["id"] as? String, id.count == 32, id.allSatisfy({ $0.isHexDigit && !$0.isUppercase }) else { return nil }
        if let command=value["wandChoice"] as? String,
           command.range(of:"^(use|prefer|clear)\\.[0-9a-f]{32}\\z",options:.regularExpression) != nil {
            return .init(paused:false,id:id,wandChoice:command)
        }
        if let mode=value["setupButtons"] as? String,["three","five","save"].contains(mode) {
            return .init(paused:true,id:id,setupButtons:mode)
        }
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
    struct Input:Equatable {let pin:String,label:String;let rest:Int}
    private struct Progress {
        let input:Input
        var level:Int?,count:UInt32?,armed=false,sawActive=false,complete=false
    }
    private var rows:[Progress]=[]
    private(set) var active=false,phase="idle",previouslyPaused=false
    private var deadline=0.0
    private(set) var setup:WandButtonSetup?
    mutating func startSetup(_ plan:WandButtonSetup,paused:Bool,now:Double) {
        start(inputs:plan.inputs,paused:paused,now:now)
        setup=plan
    }
    mutating func start(inputs:[Input],paused:Bool,now:Double) {
        setup=nil
        rows=inputs.map {Progress(input:$0)};previouslyPaused=paused
        active=true;phase="active";deadline=now+180
    }
    fileprivate static func reading(_ fields:[Substring],pin:String) -> (Int,UInt32)? {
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
        if setup != nil {
            if tick(now:now) {return true}
            let before=setup
            setup?.observe(event)
            return before != setup
        }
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
    var status:[String:Any] {
        if let setup {
            return ["active":active,"phase":phase,"previouslyPaused":previouslyPaused,"setup":true,
                    "canSave":active && setup.canSave,"instruction":setup.message,
                    "completed":setup.completed,"total":setup.total,"inputs":setup.progress]
        }
        return [
        "active":active,"phase":phase,"previouslyPaused":previouslyPaused,
        "completed":rows.filter(\.complete).count,"total":rows.count,
        "inputs":rows.map {["pin":$0.input.pin,"label":$0.input.label,"complete":$0.complete,
                            "released":$0.level==$0.input.rest] as [String:Any]}]}
}

/// Ethan's three keys are left, centre click and right. The two upper keys
/// are opt-in. Touch is a separate signal even when it overlaps the click.
/// Count physical changes, never infer a wire from a resting level. A preview
/// has no effect on the current layout until Save. — GPT-6.3 Astra
struct WandButtonSetup:Equatable {
    let board:String,firmware:Int,inputs:[WandButtonCheck.Input],mouse:String,touch:String,includeTop:Bool
    private struct Reading:Equatable {let level:Int,count:UInt32}
    private var previous:[String:Reading]=[:]
    private var pressed:String?
    private var touchDown=false,touchChecked=false,waiting=true,retry=false
    private(set) var positions:[String:String]=[:]
    private var order:[String] {["bottom-left","mouse","bottom-right"]+(includeTop ? ["top-left","top-right"]:[])}
    private var labels:[String] {["Bottom left","Mouse button","Bottom right"]+(includeTop ? ["Top left","Top right"]:[])}
    private var step=0
    var total:Int {order.count+1}
    var completed:Int {step+(touchChecked ? 1:0)}
    var canSave:Bool {!waiting && pressed==nil && !touchDown && total==completed}
    var progress:[[String:Any]] {
        var result=[[String:Any]]()
        for i in 0..<step {
            result.append(["label":labels[i],"pin":positions[order[i]] ?? mouse,"complete":true,"released":true])
        }
        if touchChecked {result.append(["label":"Touch pad","pin":touch,"complete":true,"released":!touchDown])}
        return result
    }
    var message:String {
        if waiting || pressed != nil || touchDown && step != 1 {return "Lift your thumb and release all buttons."}
        if canSave {return includeTop ? "Check the five buttons below, then save.":"Check the three buttons below. Saving turns off the two top keys. Both shortcuts still work."}
        if step==order.count {return "Touch the pad lightly, then lift your thumb."}
        let label=labels[step].lowercased()
        return (retry ? "Try again, one button at a time. ":"") + "Press and release the "+label+(step==1 ? ".":" button.")
    }
    init(board:String,firmware:Int,inputs:[WandButtonCheck.Input],mouse:String,touch:String,includeTop:Bool) {
        self.board=board;self.firmware=firmware;self.inputs=inputs;self.mouse=mouse;self.touch=touch;self.includeTop=includeTop
    }
    mutating func observe(_ event:String) {
        let fields=event.split(separator:" ")
        var next=[String:Reading](),changes=[String](),valid=true,atRest=true
        for input in inputs {
            guard let (level,count)=WandButtonCheck.reading(fields,pin:input.pin) else {
                waiting=true;pressed=nil;touchDown=false;previous.removeAll();return
            }
            next[input.pin]=Reading(level:level,count:count)
            if level != input.rest {atRest=false}
            if let old=previous[input.pin] {
                let delta=count &- old.count
                if delta>2 || (delta%2==0) != (level==old.level) {valid=false}
                if delta>0 && input.pin != touch {changes.append(input.pin)}
            }
        }
        defer {previous=next}
        if waiting {waiting = !atRest;return}
        if !valid || changes.count>1 {
            pressed=nil;touchDown=false;waiting = !atRest;retry=true;return
        }
        if let pad=next[touch],let old=previous[touch],pad.count != old.count {
            if pad.level==0 && (touchDown || pad.count &- old.count == 2) {touchChecked=true}
            touchDown=pad.level==1
        }
        guard let pin=changes.first else{return}
        guard step<order.count,(order[step]=="mouse")==(pin==mouse),
              !positions.values.contains(pin),pressed==nil || pressed==pin,
              let level=next[pin]?.level,let rest=inputs.first(where:{$0.pin==pin})?.rest else {
            pressed=nil;waiting = !atRest;retry=true;return
        }
        if level != rest {pressed=pin;return}
        // A full click may be coalesced into one input report.
        guard let current=next[pin],let prior=previous[pin],pressed==pin || (current.count &- prior.count)==2 else{return}
        if pin != mouse {positions[order[step]]=pin}
        step+=1;pressed=nil;retry=false
    }
}
