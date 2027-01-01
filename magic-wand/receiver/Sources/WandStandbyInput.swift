import Foundation

/// Ethan wants one Wand in control. A spare's first complete button press
/// only selects it. None of these reports are ever replayed to the pointer,
/// speech, HUD or the selected Wand's gesture recognisers.
struct WandStandbyInput {
    private typealias Input = (pin:String, label:String, rest:Int)
    private let firmware:Int
    private let wired:Bool
    private var usbPowered:Bool
    var sleepCommand:String {WandSensePower.standby(manual:manualSleep,firmware:firmware)}
    private var inputs:[Input] = []
    private var touch:String
    private var sleepKeys:Set<String> = []
    private var map:String?
    private var previous:[String:UInt32]?
    private var held:Set<String> = []
    private var press:(pin:String, at:Double)?
    private var clock:(seq:UInt32, us:UInt32, at:Double)?
    private var lastReport:Double?
    private(set) var lastFrame:Double
    private(set) var heartbeat:Double
    private(set) var idleSince:Double
    private(set) var manualSleep=false
    private(set) var invalid=false
    var pressing:Bool { !held.isEmpty }
    var armed:Bool { press != nil }

    init?(_ info:WandSenseInfo, now:Double, wired:Bool=false) {
        // Never infer an electrode or a switch polarity from a quiet input.
        guard let fw=info.update.firmwareNumber,
              (WandSenseControlRoles.directFirmware...WandSensePower.vbusFirmware).contains(fw),
              info.update.pendingTarget==nil, info.update.result=="none" else{return nil}
        firmware=fw; self.wired=wired; usbPowered=wired
        touch=WandSenseControlRoles.directTouch
        idleSince=now; lastFrame=now; heartbeat=now
        if fw < WandSenseControlRoles.flexibleFirmware {
            inputs=WandSenseControlRoles.checkInputs(firmware:fw)
            // The pre-layout offline chord uses the three original wire channels.
            sleepKeys=Set([WandSenseControlRoles.directMouse,
                           WandSenseControlRoles.pin("hud",firmware:fw),
                           WandSenseControlRoles.pin("circleScreenshot",firmware:fw)].compactMap{$0})
        }
    }

    mutating func disarm() { press=nil }
    mutating func heartbeatSent(at now:Double) {heartbeat=now}

    // A host session stops firmware's five-minute offline timer. Keep its
    // deadline here, separately from the active Wand's connected desk timer.
    // Touch, telemetry and other Wands never extend this deadline.
    func shouldSleep(at now:Double)->Bool {
        !invalid && !pressing && (manualSleep || (!usbPowered && now-idleSince >= 300))
    }
    func stale(at now:Double)->Bool {
        now < lastFrame || now-lastFrame > WandSenseLink.staleSeconds ||
            now-(lastReport ?? idleSince) > (lastReport == nil ? WandSenseLink.identifySeconds : 12)
    }

    /// Only a clean down and up on one physical key, bracketed by current
    /// counter reports, can change ownership. A touch may accompany a click.
    mutating func receive(_ line:WandSenseLine, at now:Double, available:Bool)->Bool {
        if !available {disarm()}
        guard !invalid, !stale(at:now) else{invalid=true; return false}
        if let supplied=WandSensePower.supplied(line,firmware:firmware,wired:wired) {
            if supplied != usbPowered {usbPowered=supplied;idleSince=now}
            return false
        }
        switch line {
        case .frame(let f):
            if let prior=clock {
                let elapsed=Double(f.micros &- prior.us)/1_000_000
                guard f.seq == prior.seq &+ 1, elapsed>0,
                      abs(elapsed-(now-prior.at)) < WandSenseLink.staleSeconds else {
                    invalid=true; return false
                }
            }
            clock=(f.seq,f.micros,now);lastFrame=now
        case .event(let report) where report.hasPrefix("map "):
            let value=String(report.dropFirst(4))
            guard firmware>=WandSenseControlRoles.flexibleFirmware,
                  let layout=WandSenseKeyLayout(firmware:firmware,code:value),
                  map == nil || value == map else{invalid=true;return false}
            map=value; inputs=layout.checkInputs();touch=layout.touch
            sleepKeys=Set([layout.mouse, layout.positions["bottom-left"],layout.positions["bottom-right"]].compactMap{$0})
        case .event(let report) where report.hasPrefix("in "):
            guard !inputs.isEmpty else{return false}
            let fields=report.split(separator:" ")
            var current=[String:UInt32](), down=Set<String>(), changed=[String]()
            var clean=true
            for input in inputs {
                guard let (value,count)=WandButtonCheck.reading(fields,pin:input.pin) else {
                    invalid=true;return false
                }
                if input.pin==touch {continue}
                current[input.pin]=count
                if value != input.rest {down.insert(input.pin)}
                if let old=previous?[input.pin] {
                    let delta=count &- old
                    if delta>0 {changed.append(input.pin)}
                    if delta != (held.contains(input.pin) != down.contains(input.pin) ? 1 : 0) {clean=false}
                }
            }
            defer {previous=current;held=down;lastReport=now}
            if !changed.isEmpty {idleSince=now}
            if sleepKeys.count==3 && sleepKeys.isSubset(of:down) {manualSleep=true}
            guard previous != nil, clean, available, let clock, now>=clock.at,
                  now-clock.at <= WandSenseLink.staleSeconds, !manualSleep else {
                disarm();return false
            }
            if changed.isEmpty {return false}
            let pending=press
            disarm()
            guard changed.count==1,let key=changed.first else{return false}
            if held.isEmpty, down == [key] {
                press=(key,now)
            } else if down.isEmpty,held == [key],let pending, pending.pin==key {
                return now>=pending.at && now-pending.at < WandSenseLink.identifySeconds
            }
        default: break
        }
        return false
    }
}
