import Foundation

/// Ethan's bottom-right key is D6 in firmware 17/18; the adopted next layout
/// moves it to D5 in firmware 19 to keep its joint clear of the clip. Firmware20
/// is the updater-compatibility build for the still-fitted D6 loom. — GPT-6.1 Sol
/// Firmware 28 moves bottom right to D9. The top-left channel stays independent.
/// Older layouts retain their existing wire speech channel. — GPT-6.1 Sol
struct WandSenseSpeechButtons {
    enum Pin: String { case d5 = "D5", d6 = "D6", d7 = "D7", d9 = "D9" }
    let bottomRightPin: Pin
    var hasBottomRightKey = false
    var hasWireSpeech: Bool { !hasBottomRightKey || bottomRightPin == .d5 }
    private var wireDown = false, extraDown = false, outputDown = false
    private var level: Bool?, changes: UInt32?, receivedAt: Double?
    private var masked = true

    init(hasBottomRightKey: Bool = false, bottomRightPin: Pin = .d6) {
        self.hasBottomRightKey = hasBottomRightKey
        self.bottomRightPin = bottomRightPin
    }

    static func bottomRightPin(firmwareNumber: Int) -> Pin {
        // Select the reported right-hand switch from the same wiring map as the HUD.
        WandSenseControlRoles.reportedKeyPin(firmware:firmwareNumber).flatMap(Pin.init(rawValue:)) ?? .d6
    }

    mutating func wire(down: Bool) -> [Bool] {
        guard hasWireSpeech else { return [] }
        wireDown = down
        return update()
    }

    mutating func observe(_ event: String, at now: Double) -> [Bool] {
        guard hasBottomRightKey else{return []}
        return observePin(bottomRightPin.rawValue, event, at:now)
    }

    // The right keys have separate switch counters. Each instance tracks its own
    // baseline, masked startup press and short pulses on the same report.
    mutating func observePin(_ pin:String, _ event:String, at now:Double) -> [Bool] {
        guard event.hasPrefix("in "), now.isFinite,
              receivedAt.map({ now >= $0 }) ?? true else { return [] }
        let fields = event.dropFirst(3).split(separator: " ").filter { $0.hasPrefix(pin + "=") }
        guard fields.count == 1 else { return [] }
        let parts = fields[0].dropFirst(pin.count+1).split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[0] == "0" || parts[0] == "1", let count = UInt32(parts[1]) else { return [] }
        let high = parts[0] == "1"
        guard let previousLevel = level, let previousCount = changes else {
            level = high; changes = count; receivedAt = now; masked = !high
            return [] // Startup/reconnect levels are never a new press.
        }
        let delta = count &- previousCount
        guard delta < 0x8000_0000, (delta % 2 == 0) == (high == previousLevel) else { return [] }
        let live = receivedAt.map { now - $0 <= WandSenseSession.liveGap } ?? false
        level = high; changes = count; receivedAt = now
        if masked {
            if high { masked = false }
            return []
        }
        // Like the ordinary wire channels, recover at most one fully observed
        // short pulse during continuous delivery. Never replay a stale backlog.
        if delta == 2, high, previousLevel, live {
            extraDown = true
            let press = update()
            extraDown = false
            return press + update()
        }
        extraDown = !high
        return update()
    }

    private mutating func update() -> [Bool] {
        let down = wireDown || extraDown
        guard down != outputDown else { return [] }
        outputDown = down
        return [down]
    }
}

/// One private calibration per physical board and firmware. Only the corner
/// switches are interchangeable. OP1 and touch have different electrical roles.
/// Reject incomplete, duplicated or foreign contacts as a unit. — GPT-6.3 Astra
struct WandSenseKeyLayout {
    let positions: [String:String]
    let firmware: Int
    var mouse = WandSenseControlRoles.directMouse
    var touch = WandSenseControlRoles.directTouch

    // The board's saved six slots are the only physical assignment on flexible
    // Wands. Never overlay a guessed factory pair or a legacy Mac preset.
    init?(firmware:Int, code:String) {
        let digits=Array("0123456789a")
        let bytes=Array(code)
        guard firmware>=WandSenseControlRoles.flexibleFirmware,bytes.count==6 else{return nil}
        let assigned=bytes.filter{$0 != "-"}
        guard Set(assigned).count==assigned.count,assigned.allSatisfy(digits.contains),
              !bytes.prefix(4).contains("-") else{return nil}
        let pins=bytes.map{ c in digits.firstIndex(of:c).map{"D"+String($0)} }
        self.firmware=firmware
        mouse=pins[0]!;touch=pins[1]!
        var keys=["bottom-left":pins[2]!,"bottom-right":pins[3]!]
        keys["top-left"]=pins[4];keys["top-right"]=pins[5]
        positions=keys
    }
    static let lower:Set<String>=["bottom-left","bottom-right"]
    // The new grip already works in this orientation with Swap off.
    // Use the same key routing as a calibrated pair, without saving a
    // calibration or enabling the optional top shortcuts. — GPT-6.3 Astra
    static func factoryLayout(firmware: Int) -> Self? {
        guard firmware >= WandSenseControlRoles.twoKeyFirmware else { return nil }
        var pins: [String:String] = [:]
        for (role, position) in WandSenseControlRoles.rolePositions where lower.contains(position) {
            pins[position] = WandSenseControlRoles.pin(role, firmware: firmware)
        }
        return Self(firmware: firmware, positions: pins, includeTop: false)
    }
    var usesTopKeys:Bool {Set(positions.keys) != Self.lower}
    init?(firmware: Int, positions: [String:String], includeTop:Bool=true) {
        let allowed=Set(WandSenseControlRoles.rolePositions.keys.compactMap {
            WandSenseControlRoles.pin($0,firmware:firmware)
        })
        guard firmware >= WandSenseControlRoles.directFirmware,firmware < WandSenseControlRoles.flexibleFirmware,
              Set(positions.keys) == (includeTop ? Set(WandSenseControlRoles.rolePositions.values):Self.lower),
              Set(positions.values).count==positions.count,
              Set(positions.values).isSubset(of:allowed) else {return nil}
        self.firmware=firmware
        self.positions=positions
    }
    private static func file(in support:URL,board:String,firmware:Int)->URL? {
        guard firmware >= WandSenseControlRoles.directFirmware,firmware < WandSenseControlRoles.flexibleFirmware,board.count==16,board.allSatisfy({$0.isHexDigit}) else {return nil}
        return support.appendingPathComponent("key-layout-\(board)-\(firmware).json")
    }
    static func read(in support:URL, board:String, firmware:Int) -> Self? {
        guard let url=file(in:support,board:board,firmware:firmware),
              let data=try? Data(contentsOf:url),data.count<=1024,
              var pins=try? JSONDecoder().decode([String:String].self,from:data) else {return nil}
        // A truncated four-key file is never permission to disable two keys.
        let mode=pins.removeValue(forKey:"layout")
        guard mode==nil || mode=="three" else{return nil}
        return Self(firmware:firmware,positions:pins,includeTop:mode==nil)
    }
    func save(in support:URL,board:String) throws {
        guard let url=Self.file(in:support,board:board,firmware:firmware) else{throw CocoaError(.fileWriteInvalidFileName)}
        var pins=positions
        if !usesTopKeys {pins["layout"]="three"}
        try JSONEncoder().encode(pins).write(to:url,options:.atomic)
    }
    func pin(_ role:String) -> String? {
        WandSenseControlRoles.rolePositions[role].flatMap {positions[$0]}
    }
    func checkInputs() -> [(pin:String,label:String,rest:Int)] {
        let replacement=Dictionary(uniqueKeysWithValues:WandSenseControlRoles.rolePositions.keys.compactMap { role -> (String,String)? in
            guard let original=WandSenseControlRoles.pin(role,firmware:firmware),let actual=pin(role) else{return nil}
            return (original,actual)
        })
        return WandSenseControlRoles.checkInputs(firmware:firmware).compactMap { input in
            if input.pin == WandSenseControlRoles.directTouch {return (touch,input.label,input.rest)}
            if input.pin == WandSenseControlRoles.directMouse {return (mouse,input.label,input.rest)}
            guard let actual=replacement[input.pin] else{return nil}
            return (actual,input.label,input.rest)
        }
    }
}

/// Ethan's optional full role swap (2026-12-11), OFF by default.
/// The firmware's three historical channels remain electrical identities. Map
/// them once, before the canonical virtual controls, so every HUD gesture and
/// light follows the same role. The top-left wire channel never triggers speech.
struct WandSenseRoleRouter {
    let firmware: Int
    var hasSwappedControls = false
    private var sourceMask = 0, reportedDown = false
    private var appKey = WandSenseSpeechButtons()
    private var reportedKey: WandSenseSpeechButtons
    private(set) var eventTime: Double?
    var hasReplacementKeys: Bool {firmware >= WandSenseControlRoles.minimumFirmware}
    private(set) var layout: WandSenseKeyLayout?
    private var edges = [String:WandSenseSpeechButtons]()
    // Both HUD keys use one logical press. Remember the opening page through
    // release, since a quick tap can deliver both @MIDDLE edges together.
    private var appDown=false
    private(set) var lastHUDWasApp=false
    private var held = Set<String>()
    // The two-key layout accepts either order. Touch alone still aims.
    // Function over aesthetics: never hide a brief Home flash by holding
    // back the HUD. Warn modders what would feel slower and require explicit
    // acknowledgement before adding a wait. Speech is the one approved
    // exception: Agent Flow starts on down and cannot undo that with cancel.
    static let shortcutOverlap = 0.080
    private var reverseStart:Double?
    // Ethan's "two thing click" can be slow in either order. The 80 ms
    // speech deferral is NOT a deadline for adding a key to a held mouse.
    // Remember only genuine presses. A cancellation invalidates the overlap.
    private var mouseStart:Double?
    // Ethan: a real lower key held first can still change jobs "no matter
    // how long it lasted". The speech timer controls only when down is sent.
    // Keep the page choice through the virtual HUD up, including mouse-up first.
    private(set) var switchedToAppWhileHeld=false
    var speechDown:Bool {mask & WandSenseButtons.speechButton != 0}
    private(set) var pendingSpeech:UUID?
    private var suppressSpeech=false
    // Ethan's "hold the left and the right button" means the physical lower
    // pair, even after swapping solo actions. A quick overlap takes ownership
    // before Agent Flow receives a press. Never borrow an active recording.
    private static let debugKeys:Set<String>=["hud","speech"]
    private struct DebugHold {
        let start:Double
        var latest:Double
        let counters:[String:UInt32]
        var pending=true
    }
    private var debugHold:DebugHold?
    private var debugFirst:Double?
    var holdingDebug:Bool {debugHold != nil}
    private mutating func drainDebug() {
        debugHold?.pending=false
        if held.isEmpty && sourceMask==0 {debugHold=nil}
    }
    // Use the accepted live input stream as the clock. No extra timer, no
    // queued opening after a disconnect, and no delay on any solo key.
    mutating func debugDue(at now:Double, interval:Double, enabled:Bool) -> Bool {
        guard var hold=debugHold,hold.pending else{return false}
        guard enabled,now>=hold.latest,now-hold.latest<=WandSenseSession.liveGap,
              held==Self.debugKeys,sourceMask==0 else {drainDebug();return false}
        hold.latest=now
        let due=now>=hold.start+interval
        hold.pending = !due
        debugHold=hold
        return due
    }
    // A counted probe report is authoritative for all three physical
    // switches here. D2 can be down before its first motion frame arrives.
    private func debugPair(_ text:String,layout:WandSenseKeyLayout) -> [String:UInt32]? {
        let fields=text.split(separator:" ")
        var counters=[String:UInt32]()
        func read(_ pin:String,_ level:Int)->Bool {
            let prefix=pin+"="+String(level)+":"
            let matches=fields.filter{$0.hasPrefix(pin+"=")}
            guard matches.count==1,let field=matches.first,field.hasPrefix(prefix),
                  let count=UInt32(field.dropFirst(prefix.count)) else{return false}
            counters[pin]=count
            return true
        }
        guard read(layout.mouse,0) else{return nil}
        for (position,pin) in layout.positions {
            guard read(pin,WandSenseKeyLayout.lower.contains(position) ? 0:1) else{return nil}
        }
        return counters
    }
    private(set) var mouseClaimed = false
    // In a menu left open after a hold, "the mouse switch is the HUD
    // button". Route the *whole* press through the existing HUD path. A
    // double-click dismisses on its second down, before the real release.
    // A change of page must never turn that release into a mouse click.
    private(set) var mouseSteersHUD=false
    // A virtual HUD bit can stay high across several physical regrips.
    // Start a new stroke on each real overlap, even if no motion packet
    // was sent between a release and the next press.
    private(set) var gestureRun: Int?
    private var gestureSerial = 0
    private mutating func trackGesturePair(mouseDown: Bool) {
        guard mouseDown, mouseClaimed, shortcutKey == "hud", held == ["hud"] else {
            gestureRun = nil
            return
        }
        if gestureRun == nil {
            gestureSerial = gestureSerial >= Int(Int32.max) ? 1 : gestureSerial + 1
            gestureRun = gestureSerial
        }
    }

    private var shortcutKey: String?
    // Capture the release rule when the pair wins. A settings change or
    // a third button must never take the action away from this pair.
    private var holdEither=false

    private mutating func claimShortcut(_ key:String?,enabled:Bool,version:Int) {
        mouseClaimed=true
        shortcutKey=key
        holdEither=enabled && (version==0 || version>=4)
        mouseStart=nil
        reverseStart=nil
        pendingSpeech=nil
        mouseSteersHUD=false
    }

    // Ethan wants the screenshot or Current app to stay usable with either
    // button held. The last release can come from either report channel.
    // After that, drain any unrelated buttons without invoking them.
    private mutating func releaseShortcut(mouseDown:Bool) {
        guard mouseClaimed else{return}
        if let key=shortcutKey,!held.contains(key),!(holdEither && mouseDown) {
            shortcutKey=nil
            appDown=false
        }
        if !mouseDown && sourceMask == 0 && held.isEmpty {
            mouseClaimed=false
            holdEither=false
        }
    }
    private var lightOrder = [String]()
    private var needsWiring:Bool {firmware>=WandSenseControlRoles.flexibleFirmware && layout==nil}
    var hudPin: String? {needsWiring ? nil : layout?.pin(hasSwappedControls ? "speech":"hud") ?? WandSenseControlRoles.pin("hud",firmware:firmware,swapped:hasSwappedControls)}
    var speechPin: String? {needsWiring ? nil : layout?.pin(hasSwappedControls ? "hud":"speech") ?? WandSenseControlRoles.pin("speech",firmware:firmware,swapped:hasSwappedControls)}
    var circleDown:Bool {
        if holdingDebug {return false}
        if mouseClaimed {return shortcutKey == "speech"}
        if layout != nil {return held.contains("circleScreenshot")}
        guard hasReplacementKeys else{return false}
        let pin=WandSenseControlRoles.pin("circleScreenshot",firmware:firmware)
        return sourceMask & WandSenseButtons.sourceBit(pin:pin,firmware:firmware) != 0
    }
    var hasHeldControls: Bool {holdingDebug || mouseSteersHUD || mouseClaimed || appDown || !held.isEmpty || sourceMask & WandSenseButtons.hudButton != 0 || reportedDown}
    init(firmware: Int = 0, swapped: Bool = false, layout:WandSenseKeyLayout? = nil) {
        self.layout = layout?.firmware == firmware ? layout : WandSenseKeyLayout.factoryLayout(firmware: firmware)
        self.firmware=firmware
        hasSwappedControls=swapped
        let pin=WandSenseControlRoles.reportedKeyPin(firmware:firmware)
        reportedKey=WandSenseSpeechButtons(hasBottomRightKey:pin != nil,
            bottomRightPin:WandSenseSpeechButtons.bottomRightPin(firmwareNumber:firmware))
    }
    private var mask: Int {
        if holdingDebug {return 0}
        if mouseClaimed {return shortcutKey == "hud" ? WandSenseButtons.hudButton : 0}
        if mouseSteersHUD {return WandSenseButtons.hudButton}
        guard hasReplacementKeys else{return sourceMask}
        func down(_ pin:String?) -> Bool {
            let source=WandSenseButtons.sourceBit(pin:pin,firmware:firmware)
            return source == 0 ? reportedDown:sourceMask & source != 0
        }
        let hud=layout == nil ? down(hudPin) : held.contains(hasSwappedControls ? "speech":"hud")
        let speech=layout == nil ? down(speechPin) : (!suppressSpeech && pendingSpeech == nil && held.contains(hasSwappedControls ? "hud":"speech"))
        return sourceMask & WandSenseButtons.mouseButton |
            (speech ? WandSenseButtons.speechButton:0) | ((hud || appDown) ? WandSenseButtons.hudButton:0)
    }
    // One token per real down. Releases, pause, session replacement and a
    // winning shortcut make stale timer callbacks harmless.
    mutating func commitSpeech(_ token:UUID) -> Int? {
        guard pendingSpeech == token else {return nil}
        pendingSpeech=nil
        return mask
    }
    mutating func cancelPendingShortcut() {
        debugFirst=nil;drainDebug()
        reverseStart=nil;mouseStart=nil
        if pendingSpeech != nil {suppressSpeech=true;pendingSpeech=nil}
    }
    mutating func frame(_ legacyMask: Int, at now:Double?=nil, allowShortcut:Bool=false, parkedHUD:Bool=false, heldShortcuts:Bool=false, shortcutVersion:Int=0, reviewing:Bool=false) -> Int {
        // Calibrated corners have one edge source. Never deliver the old two
        // framed corner aliases as well. The click keeps its frame timing. — GPT-6.3 Astra
        guard !needsWiring else{return 0}
        let old=mask
        let rising = sourceMask & WandSenseButtons.mouseButton == 0 && legacyMask & WandSenseButtons.mouseButton != 0
        if rising {debugFirst=nil}
        if holdingDebug {
            sourceMask=legacyMask & WandSenseButtons.mouseButton
            if sourceMask != 0 || held.isEmpty {drainDebug()}
            return 0
        }
        if rising {mouseStart=allowShortcut && !mouseClaimed ? now:nil}
        if legacyMask & WandSenseButtons.mouseButton == 0 {mouseStart=nil}
        if rising, let start=reverseStart {
            reverseStart=nil
            if let now, allowShortcut, now>=start, (heldShortcuts || now-start<=Self.shortcutOverlap),
               held.count==1, let key=held.first, !mouseClaimed, !reviewing || key=="speech" {
                claimShortcut(key,enabled:heldShortcuts,version:shortcutVersion)
                appDown=key=="hud";lastHUDWasApp=appDown
                switchedToAppWhileHeld=appDown && heldShortcuts
            }
        }
        sourceMask = layout == nil ? legacyMask : (legacyMask & WandSenseButtons.mouseButton)
        if sourceMask & WandSenseButtons.mouseButton == 0 {mouseSteersHUD=false}
        else if rising && parkedHUD && hasReplacementKeys && old==0 && held.isEmpty && !mouseClaimed &&
                    sourceMask == WandSenseButtons.mouseButton {mouseSteersHUD=true}
        releaseShortcut(mouseDown:sourceMask & WandSenseButtons.mouseButton != 0)
        trackGesturePair(mouseDown:sourceMask & WandSenseButtons.mouseButton != 0)
        noteHUD(from:old)
        return mask
    }
    private mutating func noteHUD(from old:Int){
        if old & WandSenseButtons.hudButton == 0 && mask & WandSenseButtons.hudButton != 0 {
            lastHUDWasApp=appDown
            // Swapping standalone keys can create a fresh virtual HUD edge
            // during a held shortcut. Only another normal press resets it.
            if !mouseClaimed {switchedToAppWhileHeld=false}
        }
    }

    struct KeyStep {
        let mask:Int, circle:Bool, app:Bool, light:String
        let cancelMouse: Bool
    }
    // Use the existing debounced, counted input reports. Combine simultaneous
    // changes before testing a chord. Recover at most one complete short tap
    // within the existing live window. No timer or queued playback. — GPT-6.3 Astra
    mutating func keySteps(_ text:String,at now:Double,allowShortcut:Bool=true,allowReverse:Bool=false, writingPair:Bool=false, writingSpeechFirst:Bool=false, heldMouse:Bool=false, shortcutVersion:Int=0, committed:Bool=false, reviewing:Bool=false, debugShortcut:Bool=false) -> [KeyStep] {
        guard let layout,text.hasPrefix("in ") else{return []}
        var changes = [String:[Bool]]()
        for (role,position) in WandSenseControlRoles.rolePositions {
            guard let pin=layout.positions[position] else {continue}
            let values=edges[role,default:WandSenseSpeechButtons()].observePin(pin,text,at:now)
            if !values.isEmpty {changes[role]=values}
        }
        let lower=Self.debugKeys
        let count=changes.values.map { $0.count }.max() ?? 0
        // A missed release and re-press can leave the same level with a
        // changed counter. It is not a continuous hold.
        if let current=debugHold,current.pending,
           debugPair(text,layout:layout) != current.counters {drainDebug()}
        if count>0 && !holdingDebug {
            let first=debugFirst
            debugFirst=nil
            if debugShortcut,allowShortcut,allowReverse,!writingPair,!writingSpeechFirst,
               !mouseClaimed,!mouseSteersHUD,!appDown,sourceMask==0,!committed,
               count==1,changes.values.allSatisfy({$0==[true]}),
               lower.isSuperset(of:changes.keys) {
                let pair=held.union(changes.keys)
                if pair==lower,!speechDown,
                   held.isEmpty || first.map({now >= $0 && now-$0 <= Self.shortcutOverlap})==true,
                   let counts=debugPair(text,layout:layout) {
                    debugHold=DebugHold(start:now,latest:now,counters:counts)
                    pendingSpeech=nil;reverseStart=nil;mouseStart=nil
                } else if held.isEmpty && pair.count==1 {debugFirst=now}
            }
        }
        var result=[KeyStep]()
        for i in 0..<count {
            if let token=pendingSpeech, let down=commitSpeech(token) {
                // A quick tap acts on release, without waiting out the window.
                result.append(KeyStep(mask:down,circle:false,app:false,light:lightOrder.last.flatMap{WandSenseControlRoles.rolePositions[$0]} ?? "",cancelMouse:false))
            }
            reverseStart=nil
            let old=mask,appWasDown=held.contains("appHUD"),wasEmpty=held.isEmpty
            let wasClaimed=mouseClaimed
            for (role,values) in changes where i<values.count {
                if values[i] {held.insert(role)} else {held.remove(role)}
            }
            eventTime=now
            if holdingDebug {
                // Even an interrupted or already-used hold drains both keys.
                // Neither release can become a tap, app switch or dictation.
                if held != lower || count != 1 {drainDebug()}
                lightOrder.removeAll()
                result.append(KeyStep(mask:0,circle:false,app:false,light:"",cancelMouse:false))
                continue
            }
            let speechKey=hasSwappedControls ? "hud":"speech"
            if !held.contains(speechKey) {suppressSpeech=false}
            // A fresh isolated lower key can become a shortcut. Physical
            // positions stay fixed if the standalone roles have been swapped.
            // In Draw to Text the two switches may arrive together in an
            // input report before the motion frame. Use the physical click
            // level in this report only. Never synthesize an ordinary down.
            let sameReport = writingPair && firmware >= WandSenseControlRoles.directFirmware &&
                held == ["speech"] && text.split(separator:" ").contains { field in
                    let prefix = layout.mouse + "=1:"
                    return field.hasPrefix(prefix) && UInt32(field.dropFirst(prefix.count)) != nil
                }
            let mouseDown = sameReport || sourceMask & WandSenseButtons.mouseButton != 0
            // Ethan wants just mouse + physical right during Better Git review.
            // The left key still controls the current review set. A dedicated
            // top key, a second corner or a swapped solo role is not this chord.
            let mayPair = allowShortcut && (!reviewing || held == ["speech"])
            if mayPair && allowReverse && wasEmpty && !mouseDown && !mouseClaimed &&
                held.count==1 && (held.contains("hud") || held.contains("speech")) {
                reverseStart=now
                if held.contains(speechKey) {pendingSpeech=UUID()}
            }
            // Writing has NO speech wait. Only a real right key with
            // the pen up can later turn into a screenshot.
            if writingSpeechFirst && wasEmpty && !mouseDown && !mouseClaimed && held == ["speech"] {
                reverseStart=now
            }
            // V1 used the whole overlap. V2 made both mouse-first actions
            // race speech's timer. Latest restores slow overlap until a real
            // wheel event or drag has taken ownership. No wait for a chord.
            let paired = mouseStart.map { start in
                guard now >= start else { return false }
                if shortcutVersion == 1 && heldMouse { return true }
                if shortcutVersion == 2 || !heldMouse { return now <= start + Self.shortcutOverlap }
                // A release reported on the key channel can arrive ahead
                // of the matching motion frame. Respect the finished click.
                return !committed && !text.split(separator:" ").contains {
                    $0.hasPrefix(layout.mouse + "=0:")
                }
            } ?? false
            if (shortcutVersion == 0 || shortcutVersion >= 3) && heldMouse {mouseStart=nil}
            if !mouseClaimed && wasEmpty && mouseDown && (paired || writingPair) &&
                (held.contains("hud") || held.contains("speech")) && mayPair {
                claimShortcut(held.count == 1 ? held.first : nil,enabled:heldMouse,version:shortcutVersion)
                switchedToAppWhileHeld=false
                // A parked mouse can already be holding the virtual HUD
                // button, so this change need not produce a new HUD edge.
                lastHUDWasApp=shortcutKey=="hud"
            }
            // A combined release or a handoff to the mouse may arrive
            // before the matching motion frame. Only trust a complete,
            // unambiguous counted level on this report.
            var stillDown=mouseDown
            if holdEither,let key=shortcutKey,!held.contains(key),
               firmware >= WandSenseControlRoles.directFirmware {
                let fields=text.split(separator:" ").filter{$0.hasPrefix(layout.mouse+"=")}
                if fields.count==1,let field=fields.first {
                    let parts=field.dropFirst(layout.mouse.count+1).split(separator:":",omittingEmptySubsequences:false)
                    if parts.count==2,UInt32(parts[1]) != nil,parts[0]=="0" || parts[0]=="1" {
                        stillDown=parts[0]=="1"
                    }
                }
            }
            releaseShortcut(mouseDown:stillDown)
            trackGesturePair(mouseDown:stillDown)
            let app:Bool
            if mouseClaimed {
                app=shortcutKey == "hud" && !appDown
                appDown=shortcutKey == "hud"
            } else {
                app = !appWasDown && held == ["appHUD"] && mask == 0
                appDown=app || (appDown && held.contains("appHUD"))
            }
            noteHUD(from:old)
            // Show the newest corner during overlap and return to the one
            // still held. Within one report the order is unknown, so break
            // ties deterministically without changing any action.
            lightOrder.removeAll{!held.contains($0)}
            lightOrder.append(contentsOf:held.subtracting(lightOrder).sorted())
            let light=lightOrder.last.flatMap{WandSenseControlRoles.rolePositions[$0]} ?? ""
            result.append(KeyStep(mask:mask,circle:circleDown,app:app,light:light,cancelMouse:mouseClaimed && !wasClaimed))
        }
        return result
    }
    mutating func appHUDSteps(_ text:String, at now:Double) -> [Int] {
        guard !needsWiring,layout == nil,let pin=WandSenseControlRoles.pin("appHUD",firmware:firmware) else{return []}
        let changes=appKey.observePin(pin,text,at:now)
        var steps=[Int]()
        for down in changes {
            let old=mask
            appDown=down && sourceMask==0 && !reportedDown
            noteHUD(from:old)
            if old != mask {eventTime=now;steps.append(mask)}
        }
        return steps
    }
    mutating func observe(_ text: String, at now: Double) -> [Int] {
        guard !needsWiring,layout == nil,hasReplacementKeys else{return []}
        return reportedKey.observe(text,at:now).map {down in
            let old=mask;reportedDown=down;eventTime=now;noteHUD(from:old);return mask
        }
    }
}
