import Foundation
import IOKit
import IOKit.serial
import CoreBluetooth
import Darwin

/// The saved ID remains the radio fallback. A preferred USB Wand is a separate
/// startup choice. Trying another Wand never rewrites either preference.
struct WandSenseRoster: Codable, Equatable {
    var schemaVersion = 2
    var id: String
    var names: [String:String]?
    var preferred: String?

    static func valid(_ id:String) -> Bool {
        id.utf8.count == 16 && id.allSatisfy { $0.isASCII && $0.isHexDigit }
    }
    static func load(_ url:URL) -> Self? {
        guard let data=try? Data(contentsOf:url),data.count <= 65536,
              var saved=try? JSONDecoder().decode(Self.self,from:data),
              [1,2].contains(saved.schemaVersion),valid(saved.id) else { return nil }
        saved.id=saved.id.lowercased()
        saved.names=saved.labels
        if let target=saved.preferred,!saved.labels.keys.contains(target) { saved.preferred=nil }
        return saved
    }
    var labels:[String:String] {
        var result=(names ?? [:]).filter { Self.valid($0.key) && !$0.value.isEmpty && $0.value.count <= 40 }
        if result[id] == nil { result[id]="Original Wand" }
        return result
    }
    func save(_ url:URL) throws {
        var disk=self
        disk.schemaVersion=2; disk.names=labels
        try JSONEncoder().encode(disk).write(to:url,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
    }
    // A port, enumeration order and the firmware revision are never identity.
    // An unrecognised second device requires a choice, even on the same cable.
    static func initial(wired:[String], remembered:Self?, fixed:String?, unresolved:Bool,
                        automatic:Bool=false) -> String? {
        if let fixed { return fixed }
        guard !unresolved else { return nil }
        if wired.isEmpty { return remembered?.id }
        if wired.count == 1,let only=wired.first {
            // A spare may be charging while Receiver restarts. If the saved
            // radio Wand is also the user's explicit default, the cable
            // alone must not take control. The spare can ask with a press.
            if automatic,let saved=remembered,saved.preferred==saved.id,
               saved.labels[only] != nil {return saved.id}
            return remembered == nil || remembered?.labels[only] != nil ? only : remembered?.id
        }
        guard let preferred=remembered?.preferred,wired.filter({$0 == preferred}).count == 1 else {return nil}
        return preferred
    }
}

/// The one owner of the Sense board's connections: USB first, Bluetooth only
/// as fallback, and only for the explicitly selected board (its identity is
/// checked on both transports). Control Hand / Control Stones and other
/// Nordic UART devices are never opened: they neither advertise the Sense
/// name nor answer the wand-sense-1 identity.
///
/// Enrolled Wands stay on separate connections. Only a verified, released
/// spare can request selection, and only while the selected Wand is idle.
final class WandSenseLink: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    enum Transport: String { case usb = "USB", bluetooth = "Bluetooth" }
    static let vendor = 0x2886, product = 0x8045 // Original Sense running firmware; bootloader 0x0045 is never opened.
    static let name = "Magic Wand Sense"
    static let uart = CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
    static let uartTX = CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E")
    static let uartRX = CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
    static let staleSeconds = 0.75, heartbeatSeconds = 0.5, identifySeconds = 3.0

    var onReady: ((WandSenseInfo, Transport) -> Void)?
    var onLine: ((WandSenseLine, Double) -> Void)?
    /// Bound already-arrived lines; no scheduling or additional input wait. — GPT-6.1 Sol
    var onArrival:((Double,Double)->Void)?
    var onDelivered:((Double)->Void)?
    var onScan:((Double)->Void)?
    var onBatchBegin: (() -> Void)?
    var onBatchEnd: (() -> Void)?
    var onLost: ((Transport, String) -> Void)?
    var onPin: ((String) -> Void)?
    var onHardware: (([String: Any]) -> Void)?
    private(set) var hardwareStatus: [String: Any] = [:]
    private var hardwareAt = -10.0
    var onLog: ((String) -> Void)?
    /// Pending-version flash work can pause application telemetry while the
    /// existing update flow awaits GO. Its existing authorization deadline
    /// owns that maintenance interval; ordinary input keeps its stale cutoff.
    /// Observed and fixed by GPT-6.1 Sol during the first0.11.0 wireless trial.
    var hasUpdateAuthorizationInProgress: (() -> Bool)?
    /// The selected board. USB pairing (a physical, explicit choice) sets it
    /// when none is configured; Bluetooth never connects without it.
    var pinnedID: String?
    var roster: WandSenseRoster?
    var fixedID: String?
    var canChangeTransport: (() -> Bool)?
    var updating: (() -> Bool)?
    var onChoices: (() -> Void)?
    /// True only when this Mac already holds that board's own key. A name
    /// learned over a cable alone never opens a radio.
    var hasRadioKey: ((String) -> Bool)?
    // One capability per row, rotated whenever the list, target or session
    // changes. Neither Settings nor the local page gets a chip ID to submit.
    private(set) var choices:[String:String]=[:]
    private(set) var unavailablePorts=0
    private(set) var wired:[String]=[]
    private(set) var switching=false
    private(set) var switchFailed=false
    private var previousID:String?, switchDeadline=0.0
    private var deciding=true, decisionStarted:Double?
    private var inspected:[String:(entry:UInt64,id:String)]=[:]
    private var retry:[String:Double]=[:]
    private var openedPath:String?
    private var inspection:(path:String,entry:UInt64,handle:Int32,until:Double)?
    private var probeFramer=WandSenseFramer()
    private var nextProbeQuery=0.0
    private var inventory:[String:UInt64]=[:]
    private var lastList:[String]=[]
    private var idleForSwitch=false
    private(set) var active: Transport?
    private(set) var info: WandSenseInfo?
    private var started = false, tick: Timer?
    private var lastLineAt = 0.0, heartbeatAt = 0.0
    // USB
    private var fd: Int32 = -1, usbSource: DispatchSourceRead?, usbFramer = WandSenseFramer()
    private var usbOpenedAt = 0.0, usbIdentifyAt = 0.0, usbRetryAfter = 0.0, usbScanAt = 0.0
    // Bluetooth
    private var central: CBCentralManager?, peripheral: CBPeripheral?, rx: CBCharacteristic?
    private var bleFramer = WandSenseFramer(), bleStartedAt = 0.0, bleIdentifyAt = 0.0, scanning = false
    private var ignoredPeripherals: Set<UUID> = []
    // Standby connections never feed the selected input session.
    private final class Standby {
        let id: String, peripheral: CBPeripheral
        var rx: CBCharacteristic?, framer = WandSenseFramer()
        var verified = false, connectedAt: Double?, askedAt = 0.0
        init(_ id: String, _ peripheral: CBPeripheral) { self.id = id; self.peripheral = peripheral }
    }
    private var standby: [String: Standby] = [:]
    /// Where an enrolled Wand was last seen in this run. Never saved, and
    /// never proof of identity: only the board's own reply is.
    private var sightings: [String: CBPeripheral] = [:]
    private var standbyWanted: Set<String> = [], standbyRetry: [String: Double] = [:], standbyOpen = false
    private var radioKeys: [String: (known: Bool, until: Double)] = [:]
    private var seekingPrimary = false
    /// Places that answered as a different board. Not tried as standby again
    /// until the next selection, however they advertise.
    private var refusedStandby: Set<UUID> = []
    private var discovery = Discovery()
    struct Discovery {
        private var next=0.0, until=0.0
        mutating func poll(at now:Double,eligible:Bool) -> Bool {
            guard eligible else {until=0;return false}
            if now>=next {until=now+3;next=now+15}
            return now<until
        }
    }
    /// An authorized wireless update owns the central from the board's handoff
    /// until the transfer ends; ordinary scanning and reconnecting wait.
    private(set) var updater: WandSenseDFUTransfer?
    private var updaterStarted = false
    private var updaterHandoffTimer: Timer?

    private var now: Double { ProcessInfo.processInfo.systemUptime }
    var usbPresent: Bool { fd >= 0 }

    func start() {
        guard !started else { return }
        if fixedID == nil && roster == nil { fixedID=pinnedID }
        started = true
        if central == nil { central = CBCentralManager(delegate: self, queue: WandInputLane.shared.bluetoothCallbacks) }
        // Heartbeat and supervision keep running while a menu is open (WandRunLoop).
        tick = WandRunLoop.commonTimer(interval: 0.1) { [weak self] _ in self?.poll() }
        poll()
    }

    /// End the host session cleanly: the firmware returns to its own light
    /// and power policy at once instead of after its timeout.
    func end(restarting: Bool = false) {
        send(WandSenseCommand.ending(restarting: restarting))
        endInspection()
        closeStandbys()
        started = false; tick?.invalidate(); tick = nil
        // Give the final BLE command a bounded chance to leave before teardown.
        // This only runs while quitting; it never delays pointer movement.
        WandInputLane.shared.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            guard let self else { return }
            self.closeUSB(); self.closeBluetooth()
            self.active = nil; self.info = nil
        }
    }

    /// The receiver gave up on this session (for example its ready deadline):
    /// close the transport so the next identity starts a fresh session.
    func drop(_ reason: String) { if let active { fail(active, reason: reason) } }

    /// Firmware20 can enter its USB drive through the core's UF2 reset. Older
    /// firmware's1200-baud fallback enters serial-only DFU, not a drive. Both
    /// use this link's exclusive descriptor, never a second connection.
    /// The caller must separately verify the mounted board and installed result;
    /// requesting reset is not proof of either. — GPT-6.1 Sol
    func enterUSBBootloader() -> Bool {
        if !WandInputLane.shared.isCurrent { return WandInputLane.shared.sync { self.enterUSBBootloader() } }
        guard active == .usb, fd >= 0, updater == nil, info != nil else { return false }
        if (info?.update.firmwareNumber ?? 0) >= 20 {
            let command = Data("UF2\n".utf8)
            let sent = command.withUnsafeBytes { write(fd, $0.baseAddress, command.count) }
            return sent == command.count
        }
        guard Self.touchUSBBootloader(fd) else { return false }
        fail(.usb, reason: "USB bootloader requested")
        return true
    }

    private static func touchUSBBootloader(_ handle: Int32) -> Bool {
        var settings = termios()
        guard tcgetattr(handle, &settings) == 0,
              cfsetspeed(&settings, speed_t(B1200)) == 0,
              tcsetattr(handle, TCSANOW, &settings) == 0 else { return false }
        let TIOCCDTR: UInt = 0x2000_7478
        // The board's CDC callback enters DFU when DTR falls at1200baud.
        // A failed ioctl can race that reset: never retry without readback.
        _ = ioctl(handle, TIOCCDTR)
        return true
    }

    func send(_ command: String) {
        guard let active else { return }
        let data = Data((command + "\n").utf8)
        switch active {
        case .usb: writeUSB(data)
        case .bluetooth:
            guard let peripheral, let rx, peripheral.state == .connected else { return }
            peripheral.writeValue(data, for: rx, type: rx.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse)
        }
    }

    // MARK: Supervision

    private func poll() {
        guard started else { return }
        pollPorts=nil
        defer {pollPorts=nil}
        let hardwareNow = now
        if hardwareNow - hardwareAt >= 1 { hardwareAt = hardwareNow; publishHardware() }
        // The transfer owns this central until its callback finishes. In
        // particular, USB discovery must not create a second application
        // session before Activate and post-update verification have completed.
        guard updater == nil else { return }
        let t = now
        let authorizing = active == .bluetooth && hasUpdateAuthorizationInProgress?() == true
        if let active, t - lastLineAt > Self.staleSeconds, !authorizing { fail(active, reason: "telemetry stopped") }
        if active != nil, t - heartbeatAt >= Self.heartbeatSeconds { heartbeatAt = t; send(WandSenseCommand.heartbeat) }
        let locked = updating?() == true
        if locked {
            endInspection()
            stopListening()
        } else {
            readInspection()
            if switching && t >= switchDeadline { restorePrevious() }
        }
        if active != .usb {
            if fd < 0, t >= usbRetryAfter, t - usbScanAt >= 1 { usbScanAt = t; openUSBIfPresent() }
            if fd >= 0, t - usbOpenedAt > Self.identifySeconds {
                onLog?("SENSE_USB_NO_IDENTITY"); closeUSB(); usbRetryAfter = t + 5
            } else if fd >= 0, t - usbIdentifyAt >= 0.5 { usbIdentifyAt = t; writeUSB(Data("\n?\n".utf8)) }
        }
        if active != .bluetooth, let peripheral, peripheral.state == .connected, rx != nil {
            if t - bleStartedAt > Self.identifySeconds + 2 { onLog?("SENSE_BLUETOOTH_NO_IDENTITY"); closeBluetooth() }
            else if t - bleIdentifyAt >= 0.5 { bleIdentifyAt = t; writeBluetooth("?") }
        }
        if active != .bluetooth, peripheral != nil, t - bleStartedAt > 10 {
            onLog?("SENSE_BLUETOOTH_CONNECT_TIMEOUT"); closeBluetooth()
        }
        maintainStandby(t, locked: locked)
        maintainListeners(at:t)
        updateScan()
    }

    private func fail(_ transport: Transport, reason: String) {
        switch transport { case .usb: closeUSB(); usbRetryAfter = now + 0.5; case .bluetooth: closeBluetooth() }
        guard active == transport else { return }
        if info?.id==automaticTarget {automaticTarget=nil}
        selectedInput(at:now)
        active = nil; info = nil
        radioKeys.removeAll() // A lost session looks again at which keys this Mac holds.
        refreshChoices()
        onLost?(transport, reason)
    }

    private func handle(_ raw: String, from transport: Transport) {
        guard let line = WandSenseLine.parse(raw) else { return }
        let arrival = now
        if case .info(let identity) = line {
            guard active != transport else {
                if identity.id != info?.id { fail(transport, reason: "different board") }
                return
            }
            guard pinnedID != nil || transport == .usb else { closeBluetooth(); return }
            if pinnedID == nil { closeUSB();return }
            guard identity.id == pinnedID else {
                if transport == .usb,let path=openedPath {inspected.removeValue(forKey:path)}
                onLog?("SENSE_OTHER_BOARD_IGNORED " + transport.rawValue)
                if transport == .usb { closeUSB(); usbRetryAfter = now + 10 }
                else {
                    // Its own reply says which enrolled Wand this is: remember
                    // where it answered so it can stand by without a search.
                    if let p = peripheral { ignoredPeripherals.insert(p.identifier); noteSighting(identity.id, p) }
                    closeBluetooth()
                }
                return
            }
            // Ethan's wired bench connection stays primary. A queued Bluetooth
            // identity is discovery data, not permission to move the host session.
            if transport == .bluetooth, active == .usb { closeBluetooth(); return }
            if transport == .usb {
                // The other transport may have become busy since the scan.
                if active == .bluetooth && canChangeTransport?() == false { closeUSB(); return }
                if active == .bluetooth { fail(.bluetooth, reason: "USB preferred") }
                else { closeBluetooth() } // Also cancel an unfinished fallback connection.
            }
            if transport == .usb && roster?.labels[identity.id] == nil && fixedID == nil { onPin?(identity.id) }
            active = transport; info = identity; lastLineAt = arrival; heartbeatAt = 0
            selectedBattery=nil
            deciding=false; switching=false; switchFailed=false; previousID=nil
            if transport == .bluetooth, let peripheral { noteSighting(identity.id, peripheral) }
            onReady?(identity, transport)
            refreshChoices()
            return
        }
        guard active == transport else { return }
        lastLineAt = arrival
        if case .battery(let mv,let charging)=line,let id=info?.id {
            selectedBattery=WandSenseBattery(mv,charging:charging)
            if let selectedBattery {batteries[id]=selectedBattery}
        }
        onLine?(line, arrival)
    }

    // Passive OS observations. Never open a bootloader or create a second radio owner.
    private var pollPorts:(running:[String],all:[String])?
    private func portsForPoll()->(running:[String],all:[String]) {
        if let pollPorts {return pollPorts}
        let began=now
        var entries=[String:UInt64]()
        let found=Self.sensePorts {entries[$0]=$1}
        inventory=entries
        onScan?(now-began)
        pollPorts=found
        return found
    }
    private func publishHardware() {
        pollPorts=nil
        let (running,all)=portsForPoll()
        if updater == nil && updating?() != true { discover(running) }
        else { endInspection() }
        let usb = all.count > 1 ? "multiple" : all.isEmpty ? "absent" : running.isEmpty ? "bootloader" : "firmware"
        let bluetooth: String
        if updater != nil { bluetooth = "updating" }
        else if central?.state == .poweredOff { bluetooth = "off" }
        else if peripheral?.state == .connected { bluetooth = "connected" }
        else if peripheral != nil { bluetooth = "connecting" }
        else { bluetooth = scanning && seekingPrimary ? "searching" : "disconnected" } // The selected Wand only.
        let value = ["usb": usb, "bluetooth": bluetooth,
                     "firmware": info?.firmware ?? "", "transport": active?.rawValue ?? ""]
        guard !NSDictionary(dictionary: hardwareStatus).isEqual(to: value) else { return }
        hardwareStatus = value
        onHardware?(hardwareStatus)
    }

    // MARK: USB

    /// Running original Sense firmware ports by USB vendor/product, never by name alone.
    static func sensePorts(attach: ((String,UInt64) -> Void)? = nil) -> (running:[String],all:[String]) {
        guard let matching = IOServiceMatching(kIOSerialBSDServiceValue) else { return ([],[]) }
        var iterator: io_iterator_t = 0
        guard IOServiceGetMatchingServices(kIOMainPortDefault, matching, &iterator) == KERN_SUCCESS else { return ([],[]) }
        defer { IOObjectRelease(iterator) }
        var running=[String](),all=[String]()
        while true {
            let service = IOIteratorNext(iterator)
            guard service != 0 else { break }
            defer { IOObjectRelease(service) }
            guard let path = IORegistryEntryCreateCFProperty(service, kIOCalloutDeviceKey as CFString, kCFAllocatorDefault, 0)?
                .takeRetainedValue() as? String else { continue }
            let options = IOOptionBits(kIORegistryIterateRecursively | kIORegistryIterateParents)
            let vendor = IORegistryEntrySearchCFProperty(service, kIOServicePlane, "idVendor" as CFString, kCFAllocatorDefault, options) as? Int
            let product = IORegistryEntrySearchCFProperty(service, kIOServicePlane, "idProduct" as CFString, kCFAllocatorDefault, options) as? Int
            guard vendor==Self.vendor else{continue}
            if product==Self.product {
                var entry:UInt64=0
                if IORegistryEntryGetRegistryEntryID(service,&entry)==KERN_SUCCESS { attach?(path,entry) }
                running.append(path);all.append(path)
            }
            else if product==0x0045 {all.append(path)}
        }
        return (running,all)
    }

    private func refreshChoices() {
        let ids=Set(wired + Array(roster?.labels.keys ?? [:].keys) + [pinnedID,info?.id].compactMap{$0})
        let stamp=ids.sorted()+["|"]+wired.sorted()+[pinnedID ?? "",info?.id ?? "",roster?.preferred ?? "",
            active?.rawValue ?? "",String(unavailablePorts),String(switching),String(switchFailed)]
        guard lastList != stamp else {return}
        lastList=stamp
        choices=Dictionary(uniqueKeysWithValues:ids.map {($0,UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased())})
        onChoices?()
    }

    /// May this board be reached over Bluetooth? The saved fallback and a
    /// fixed override keep their original meaning. Any other Wand needs both
    /// its saved name and its own key already on this Mac; a fixed override
    /// admits no one else.
    func radioEligible(_ id:String) -> Bool {
        if id == fixedID || id == roster?.id { return true }
        guard fixedID == nil, roster?.labels[id] != nil else { return false }
        // The key lookup reads a file: ask rarely, never on every poll.
        let t=now
        if let hit=radioKeys[id], t < hit.until { return hit.known }
        let known=hasRadioKey?(id) == true
        radioKeys[id]=(known,t+(known ? 300 : 30))
        return known
    }
    /// Verified by its own reply and connected right now, without control.
    var standbyIDs:Set<String> {
        Set(standby.values.filter { $0.verified && $0.peripheral.state == .connected }.map(\.id))
    }

    /// Selection is session-only. A Wand with a verified radio can be tried
    /// again even when unplugged. A missing target never adopts a stranger.
    @discardableResult func choose(_ id:String) -> Bool {
        guard started, !switching, fixedID == nil, updater == nil, updating?() != true,
              canChangeTransport?() != false, id != pinnedID,
              wired.filter({$0==id}).count == 1 || (radioEligible(id) && !wired.contains(id)) else { return false }
        previousID=pinnedID; switching=true; switchFailed=false; switchDeadline=now+12
        retarget(id)
        return true
    }
    private func restorePrevious() {
        switching=false; switchFailed=true
        let previous=previousID;previousID=nil
        retarget(previous)
    }
    private func retarget(_ target:String?) {
        automaticTarget=nil
        stopListening()
        deciding=false
        if let active {send(WandSenseCommand.ending(restarting:false));fail(active,reason:"Wand selection")}
        closeUSB();closeBluetooth();ignoredPeripherals.removeAll();refusedStandby.removeAll()
        // A fresh start: the chosen Wand's standby connection is released and
        // it is found, connected and identified again as the selected one.
        if let target { dropStandby(target) }
        pinnedID=target;usbRetryAfter=0;usbScanAt=0
        refreshChoices()
    }
    func saved(_ roster:WandSenseRoster) {
        self.roster=roster
        radioKeys.removeAll()
        refreshChoices()
    }

    /// Identify only running Sense ports. No second input stream, heartbeat,
    /// pairing, update or motion commands. Cache only for this IORegistry
    /// attachment. A new occupant of the same path must prove its own ID.
    private func discover(_ ports:[String]) {
        inspected=inspected.filter {inventory[$0.key] == $0.value.entry}
        retry=retry.filter {inventory[$0.key] != nil}
        if let probe=inspection, inventory[probe.path] != probe.entry {endInspection()}
        if inspection == nil,let path=ports.first(where:{
            $0 != openedPath && inspected[$0] == nil && inventory[$0] != nil && (retry[$0] ?? 0)<=now
        }),let entry=inventory[path] {
            if let handle=exclusivePort(path) {
                probeFramer.reset();nextProbeQuery=0
                inspection=(path,entry,handle,now+Self.identifySeconds)
            } else {retry[path]=now+5}
        }
        wired=ports.compactMap {inspected[$0]?.id}
        unavailablePorts=ports.count-wired.count
        // The very first USB attach may happen long after the app opens.
        // With two attached, wait for an explicit choice if there is no default.
        if pinnedID==nil && info==nil && !switching && !deciding && ports.count==1 && !wired.isEmpty && !switchFailed {
            deciding=true
        }
        let idle=canChangeTransport?() ?? true
        if idleForSwitch != idle {idleForSwitch=idle;onChoices?()}
        if deciding {
            if decisionStarted == nil { decisionStarted=now }
            let unresolved=unavailablePorts>0
            // Give every attachment a chance to identify before accepting
            // Bluetooth. Never resolve a partial list by its arrival order.
            if !unresolved || fixedID != nil || now-(decisionStarted ?? now)>4+Double(ports.count) {
                // Ethan keeps the spare plugged in to charge. An update pauses
                // input, but that pause must not give the spare control.
                pinnedID=WandSenseRoster.initial(wired:wired,remembered:roster,fixed:fixedID,unresolved:unresolved,
                                                  automatic:automaticChoice?()==true)
                if unresolved && pinnedID == nil { pinnedID=roster?.id }
                deciding=false
            }
        }
        refreshChoices()
    }
    private func endInspection() {
        if let probe=inspection {close(probe.handle)}
        inspection=nil;probeFramer.reset()
    }
    private func readInspection() {
        guard let probe=inspection else{return}
        if now >= probe.until {
            retry[probe.path]=now+8;endInspection();return
        }
        if now >= nextProbeQuery {
            nextProbeQuery=now+0.5
            _=Data("\n?\n".utf8).withUnsafeBytes {write(probe.handle,$0.baseAddress,3)}
        }
        var bytes=[UInt8](repeating:0,count:4096)
        let n=read(probe.handle,&bytes,bytes.count)
        guard n>0 else{return}
        var found:String?
        bytes.withUnsafeBytes { raw in
            probeFramer.feed(UnsafeRawBufferPointer(rebasing:raw[0..<n])) { line in
                if line.first=="I",case .info(let identity)=WandSenseLine.parse(line) {found=identity.id}
            }
        }
        if let id=found {
            inspected[probe.path]=(probe.entry,id)
            endInspection()
            hardwareAt = -10
        }
    }

    private func exclusivePort(_ path:String) -> Int32? {
        let handle = open(path, O_RDWR | O_NOCTTY | O_NONBLOCK)
        guard handle >= 0 else { return nil }
        // One owner: exclusive tty plus the same advisory lock other readers use.
        let TIOCEXCL: UInt = 0x2000_740D, TIOCSDTR: UInt = 0x2000_7479
        guard flock(handle, LOCK_EX | LOCK_NB) == 0, ioctl(handle, TIOCEXCL) == 0 else {
            close(handle); onLog?("SENSE_USB_BUSY"); return nil
        }
        var settings = termios()
        guard tcgetattr(handle,&settings)==0 else {close(handle);return nil}
        do {
            cfmakeraw(&settings)
            settings.c_cflag |= tcflag_t(CLOCAL | CREAD)
            cfsetspeed(&settings, speed_t(B115200)) // Never 1200: that baud requests the bootloader.
            guard tcsetattr(handle,TCSANOW,&settings)==0 else {close(handle);return nil}
        }
        _ = ioctl(handle, TIOCSDTR)
        return handle
    }

    private func openUSBIfPresent() {
        guard !deciding, let id=pinnedID,
              active != .bluetooth || canChangeTransport?() != false else {return}
        let ports=portsForPoll().running.filter {path in
            guard let item=inspected[path],inventory[path]==item.entry else{return false}
            return item.id==id
        }
        guard ports.count==1,let path=ports.first else{return}
        guard let handle=exclusivePort(path) else {
            inspected.removeValue(forKey:path);retry[path]=now+3;return
        }
        openedPath=path
        fd = handle; usbFramer.reset(); usbOpenedAt = now; usbIdentifyAt = 0
        let source = DispatchSource.makeReadSource(fileDescriptor: handle, queue: WandInputLane.shared.bluetoothCallbacks)
        source.setEventHandler { [weak self] in
            let arrival=ProcessInfo.processInfo.systemUptime
            WandInputLane.shared.sync {
                guard let self else{return}
                self.timedDelivery(arrival) {self.readUSB(expectedFD:handle)}
            }
        }
        source.setCancelHandler { flock(handle, LOCK_UN); close(handle) }
        source.resume(); usbSource = source
        onLog?("SENSE_USB_OPENED")
    }

    private func readUSB(expectedFD: Int32) {
        guard fd == expectedFD, fd >= 0 else { return }
        var buffer = [UInt8](repeating: 0, count: 4096)
        let n = read(fd, &buffer, buffer.count)
        if n > 0 {
            // A rejected identity can close/reset the framer. Finish its mutation
            // before dispatching lines, avoiding overlapping Swift access.
            var lines: [String] = []
            buffer.withUnsafeBytes { bytes in
                usbFramer.feed(UnsafeRawBufferPointer(rebasing: bytes[0..<n])) { lines.append($0) }
            }
            onBatchBegin?(); defer { onBatchEnd?() }
            for line in lines { guard fd >= 0 else { break }; handle(line, from: .usb) }
        } else if n == 0 || (errno != EAGAIN && errno != EINTR) {
            fail(.usb, reason: "USB removed")
        }
    }

    private func writeUSB(_ data: Data) {
        guard fd >= 0 else { return }
        let written = data.withUnsafeBytes { write(fd, $0.baseAddress, data.count) }
        if written != data.count {
            // Never silently lose a sensor/sleep command or replay a partial
            // command later. Drop this session; reconnect restores current state.
            let expectedFD = fd
            WandInputLane.shared.async { [weak self] in
                guard let self, self.fd == expectedFD else { return }
                self.fail(.usb, reason: "USB command write failed")
            }
        }
    }

    private func closeUSB() {
        let source = usbSource
        openedPath=nil
        usbSource = nil; fd = -1; usbFramer.reset()
        // Dispatch closes only after its outstanding read callback has left.
        // Found by Gemini 4 Neon; fixed by GPT-6.1 Sol.
        source?.cancel()
    }

    // MARK: Bluetooth fallback

    // Being recognised over a cable does not authorise pairing over
    // Bluetooth. Only the original radio identity, an explicit pin, or a
    // named Wand whose own key this Mac already holds can.
    private var radioSelected:Bool {
        guard let id=pinnedID else{return false}
        return radioEligible(id)
    }

    private func updateScan() {
        guard let central, central.state == .poweredOn else { return }
        let primary = started && !deciding && fd < 0 && active == nil && peripheral == nil && radioSelected && updater == nil
        // Ethan can wake the Original long after selecting the Two-key.
        // Keep the current radio in session. A bounded idle scan discovers
        // late arrivals in either order. No work with just one enrolled Wand.
        let missing = standbyWanted.contains { sightings[$0] == nil }
        let canLook = !primary && started && standbyOpen && updater == nil && !switching && missing &&
            (peripheral == nil || active == .bluetooth) && (active == nil || canChangeTransport?() != false)
        let others = discovery.poll(at:now,eligible:canLook)
        let want = primary || others
        // One log line per search for the selected Wand. The repeating
        // standby windows stay out of the saved log.
        if primary && !(scanning && seekingPrimary) { onLog?("SENSE_SCANNING") }
        seekingPrimary = primary
        if want && !scanning { scanning = true; central.scanForPeripherals(withServices: [Self.uart]) }
        else if !want && scanning { scanning = false; central.stopScan() }
    }


    // Only a new sample on this connection can be current. The other
    // readings may still be useful in Use Wand, with their original age.
    private var batteries=[String:WandSenseBattery]()
    private var selectedBattery:WandSenseBattery?
    var currentBattery:WandSenseBattery? {active == nil || info == nil ? nil : selectedBattery}
    func batteryLabel(_ id:String,now:Date=Date())->String {
        guard let reading=batteries[id] else{return "Battery unknown"}
        let live=info?.id==id ? currentBattery != nil : listeners[id]?.receivedBattery==true
        return reading.label(live:live,now:now)
    }

    // MARK: Automatic selection

    // Both firmwares suppress input reports outside a live host session.
    // Keep these connections out of the selected Wand's transport, program,
    // diagnostics, pointer and battery history. No sensor requests.
    private final class Listener {
        let id:String, path:String?, fd:Int32, entry:UInt64, opened:Double
        var source:DispatchSourceRead?
        var framer=WandSenseFramer()
        var input:WandStandbyInput?
        var receivedBattery=false
        init(_ id:String, at:Double, path:String?=nil, handle:Int32 = -1, entry:UInt64=0) {
            self.id=id; self.path=path; self.fd=handle; self.entry=entry; opened=at
        }
    }
    private var listeners=[String:Listener]()
    private var listenAfter=[String:Double]()
    private var automaticTarget:String?
    private var lastSelectedInput = -Double.infinity
    var recentInputWindow=0.0
    var automaticChoice:(()->Bool)?
    var autoEnabled:(()->Bool)?
    var canTakeOver:(()->Bool)?
    var automaticReady:(()->Bool)?
    var switched:((String)->Void)?

    func selectedInput(at time:Double) {
        lastSelectedInput=time
        guard !listeners.isEmpty else{return}
        for l in listeners.values where l.input?.armed==true {l.input?.disarm()}
    }

    private func listeningAllowed(_ id:String)->Bool {
        started && !deciding && pinnedID != nil && pinnedID != id && info?.id != id &&
        fixedID == nil && !switching && updater==nil && updating?() != true &&
        roster?.labels[id] != nil && autoEnabled?()==true
    }

    private func available(_ id:String, at time:Double)->Bool {
        guard listeningAllowed(id), automaticTarget==nil, time-lastSelectedInput>=recentInputWindow,
              canTakeOver?()==true, canChangeTransport?()==true else{return false}
        if active != nil {return time-lastLineAt <= Self.staleSeconds}
        return fd<0 && peripheral==nil
    }

    @discardableResult private func sendSpare(_ command:String, to listener:Listener)->Bool {
        let data=Data(("\n"+command+"\n").utf8)
        if listener.fd>=0 {
            return data.withUnsafeBytes {write(listener.fd,$0.baseAddress,data.count)}==data.count
        }
        guard let link=standby[listener.id],link.verified,let channel=link.rx,
              link.peripheral.state == .connected else{return false}
        let fast=channel.properties.contains(.writeWithoutResponse)
        if fast && !link.peripheral.canSendWriteWithoutResponse {return false}
        link.peripheral.writeValue(data,for:channel,type:fast ? .withoutResponse : .withResponse)
        return true
    }

    private func stopListener(_ id:String, retry:Double=0, sleep:Bool=false) {
        guard let l=listeners.removeValue(forKey:id) else{return}
        if let input=l.input {
            sendSpare(sleep ? input.sleepCommand : WandSenseCommand.end,to:l)
        }
        l.source?.cancel()
        if retry>0 {listenAfter[id]=now+retry}
    }

    private func stopListening() {
        for id in Array(listeners.keys) {stopListener(id)}
    }

    private func arm(_ l:Listener, info:WandSenseInfo, at time:Double) {
        guard info.id==l.id, listeningAllowed(info.id),let monitor=WandStandbyInput(info,now:time,wired:l.path != nil)
        else {stopListener(l.id,retry:30);return}
        l.input=monitor
        // H stops the offline blink. Explicitly darken the last white frame
        // rather than leave it lit for the whole listening period.
        if !sendSpare("H\nL000000",to:l) {stopListener(l.id,retry:5)}
    }

    private func inspectSpare(_ l:Listener, lines:[String], at time:Double) {
        guard listeners[l.id] === l else{return}
        guard listeningAllowed(l.id) else{stopListener(l.id);return}
        var requested=false
        for raw in lines {
            guard let line=WandSenseLine.parse(raw) else{continue}
            if case .info(let identity)=line {
                guard identity.id==l.id else{
                    if let p=l.path {inspected.removeValue(forKey:p)}
                    stopListener(l.id,retry:5);return
                }
                if l.input==nil {arm(l,info:identity,at:time)}
                continue
            }
            guard l.input != nil else{continue}
            if case .battery(let mv,let charging)=line {
                let reading=WandSenseBattery(mv,charging:charging)
                l.receivedBattery=reading != nil
                if let reading {batteries[l.id]=reading}
                onChoices?()
            }
            // Only a physical report can make a request. Do not inspect
            // the Mac's interaction state for every background frame.
            let clear:Bool
            if case .event(let text)=line, text.hasPrefix("in ") {
                clear=available(l.id,at:time)
            } else {clear=true}
            if l.input?.receive(line,at:time,available:clear)==true {requested=true}
            if l.input?.invalid==true {
                // Never create a heartbeat loop on an unconfigured board.
                // Let it finish setup or sleep without a host.
                if case .event(let event)=line,event.hasPrefix("map ") {
                    stopListener(l.id,retry:310)
                } else {stopListener(l.id,retry:5)}
                return
            }
            if l.input?.pressing==true {
                if listeners.values.contains(where:{$0 !== l && $0.input?.pressing==true}) {
                    for item in listeners.values {item.input?.disarm()}
                }
            }
        }
        guard requested, l.input?.pressing==false, now-time<=Self.staleSeconds, available(l.id,at:now),
              listeners.values.allSatisfy({$0.input?.pressing != true}) else{return}
        if let path=l.path {
            // A replaced occupant of the same callout path has no claim.
            pollPorts=nil
            guard portsForPoll().running.contains(path),inventory[path]==l.entry else{
                stopListener(l.id);return
            }
        }
        // Use the manual selection transaction, including its identity,
        // release, calibration, rollback and session-only guarantees.
        if choose(l.id) {automaticTarget=l.id;onLog?("SENSE_AUTO_SELECT")}
    }

    private func openListener(_ id:String,path:String,entry:UInt64,at t:Double) {
        guard let handle=exclusivePort(path) else{listenAfter[id]=t+5;return}
        let l=Listener(id,at:t,path:path,handle:handle,entry:entry)
        let source=DispatchSource.makeReadSource(fileDescriptor:handle,queue:WandInputLane.shared.bluetoothCallbacks)
        listeners[id]=l;l.source=source
        source.setCancelHandler {flock(handle,LOCK_UN);close(handle)}
        source.setEventHandler { [weak self, weak l] in
            let arrival=ProcessInfo.processInfo.systemUptime
            WandInputLane.shared.sync {
                guard let self,let l,self.listeners[id] === l else{return}
                var bytes=[UInt8](repeating:0,count:4096)
                let n=read(handle,&bytes,bytes.count)
                if n>0 {
                    var batch=[String]()
                    bytes.withUnsafeBytes { raw in
                        l.framer.feed(UnsafeRawBufferPointer(rebasing:raw[0..<n])) {batch.append($0)}
                    }
                    self.inspectSpare(l,lines:batch,at:arrival)
                } else if n==0 || (errno != EAGAIN && errno != EINTR) {self.stopListener(id,retry:2)}
            }
        }
        source.resume()
        if !sendSpare(WandSenseCommand.identify,to:l) {stopListener(id,retry:5)}
    }

    private func maintainListeners(at t:Double) {
        if let target=automaticTarget,info?.id==target,active != nil,
           automaticReady?()==true,let name=roster?.labels[target] {
            automaticTarget=nil;onLog?("SENSE_AUTO_SELECTED");switched?(name)
        }
        for l in Array(listeners.values) {
            guard listeningAllowed(l.id) else{stopListener(l.id);continue}
            if let path=l.path {
                guard inventory[path]==l.entry, wired.filter({$0==l.id}).count==1 else{stopListener(l.id);continue}
            } else if standby[l.id]?.verified != true || wired.contains(l.id) {stopListener(l.id);continue}
            guard let watch=l.input else{
                if t-l.opened > Self.identifySeconds {stopListener(l.id,retry:5)}
                continue
            }
            if watch.stale(at:t) {stopListener(l.id,retry:5);continue}
            if watch.shouldSleep(at:t) {stopListener(l.id,retry:3,sleep:true);continue}
            if watch.armed && !available(l.id,at:t) {l.input?.disarm()}
            if t-watch.heartbeat >= Self.heartbeatSeconds {
                if sendSpare(WandSenseCommand.heartbeat,to:l) {l.input?.heartbeatSent(at:t)}
                else {stopListener(l.id,retry:5)}
            }
        }
        guard autoEnabled?()==true,let roster else{return}
        for id in roster.labels.keys where listeners[id]==nil && listeningAllowed(id) && t >= (listenAfter[id] ?? 0) {
            if wired.contains(id) {
                let ports=inspected.filter{$0.value.id==id && inventory[$0.key]==$0.value.entry}
                guard ports.count==1,let item=ports.first,item.key != openedPath else{continue}
                openListener(id,path:item.key,entry:item.value.entry,at:t)
            } else if let link=standby[id],link.verified,link.peripheral.state == .connected {
                let l=Listener(id,at:t)
                listeners[id]=l
                askStandby(link)
            }
        }
    }

    // MARK: Standby

    /// The other enrolled Wands this Mac may hold a quiet connection to. A
    /// fixed override, an unresolved start or a transfer keeps one radio.
    /// The selected Wand and anything on a cable are never candidates.
    private func standbyCandidates() -> Set<String> {
        guard started, fixedID == nil, !deciding, updater == nil, central?.state == .poweredOn,
              let roster else { return [] }
        return Set(roster.labels.keys.filter {
            $0 != pinnedID && $0 != info?.id && !wired.contains($0) && radioEligible($0)
        })
    }

    private func maintainStandby(_ t:Double, locked:Bool) {
        standbyWanted = standbyCandidates()
        standbyOpen = !locked
        var changed = false
        for id in Array(standby.keys) where !standbyWanted.contains(id) { changed = dropStandby(id) || changed }
        for link in Array(standby.values) where !link.verified {
            // A pending connection waits for the Wand to wake, without a
            // deadline. Once connected it must say who it is promptly.
            guard let since=link.connectedAt else { continue }
            if t - since > Self.identifySeconds + 2 { onLog?("SENSE_STANDBY_NO_IDENTITY"); dropStandby(link.id, retry: t + 30) }
            else if t - link.askedAt >= 0.5 { link.askedAt = t; askStandby(link) }
        }
        if changed { onChoices?() }
        // The selected Wand comes first: nothing new starts while it is being
        // switched, connected or updated. Only a place already seen is tried.
        guard standbyOpen, !switching, peripheral == nil || active == .bluetooth,
              !standbyWanted.isEmpty, active == nil || canChangeTransport?() != false,
              let central else { return }
        for id in standbyWanted where standby[id] == nil {
            guard let p=sightings[id], p !== peripheral, (standbyRetry[id] ?? 0) <= t else { continue }
            standby[id] = Standby(id, p)
            p.delegate = self
            central.connect(p)
        }
    }

    private func standbyLink(_ p:CBPeripheral) -> Standby? {
        standby.isEmpty ? nil : standby.values.first { $0.peripheral === p }
    }

    /// Returns true when a verified standby went away, so the caller can
    /// republish the rows. Row capabilities are deliberately not rotated.
    @discardableResult private func dropStandby(_ id:String, retry:Double? = nil) -> Bool {
        if listeners[id]?.path==nil {stopListener(id)}
        guard let link=standby.removeValue(forKey:id) else { return false }
        central?.cancelPeripheralConnection(link.peripheral)
        if let retry { standbyRetry[id] = retry }
        return link.verified
    }

    private func closeStandbys() {
        stopListening()
        for id in Array(standby.keys) { dropStandby(id) }
        standbyWanted = []; standbyOpen = false
    }

    /// Until identity is confirmed only this query is permitted. It
    /// starts no host session, so the board keeps its own light and sleep.
    private func askStandby(_ link:Standby) {
        guard let rx=link.rx, link.peripheral.state == .connected else { return }
        link.peripheral.writeValue(Data("\n?\n".utf8), for: rx,
                                   type: rx.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse)
    }

    private func noteSighting(_ id:String, _ p:CBPeripheral) {
        guard fixedID == nil, !refusedStandby.contains(p.identifier), radioEligible(id), sightings[id] !== p else { return }
        sightings = sightings.filter { $0.value !== p }
        sightings[id] = p
        // An unanswered attempt at an older place gives way to the new one.
        if let link=standby[id], link.peripheral !== p, !link.verified { dropStandby(id) }
    }

    /// Standby bytes end here. Even when switching is enabled nothing reaches
    /// the session, its timing, its stale clock or the input path.
    private func receiveStandby(_ p:CBPeripheral, _ c:CBCharacteristic, _ error:Error?) -> Bool {
        guard let link=standbyLink(p) else { return false }
        guard error == nil, let value=c.value else {
            stopListener(link.id,retry:5);return true
        }
        var ids:[String] = [], records:[String]=[]
        link.framer.feed(value) { line in
            records.append(line)
            if line.first == "I", case .info(let identity)=WandSenseLine.parse(line) { ids.append(identity.id) }
        }
        if ids.contains(where: { $0 != link.id }) {
            // Not the Wand it was taken for: release it and forget the place.
            onLog?("SENSE_STANDBY_OTHER_BOARD")
            sightings = sightings.filter { $0.value !== p }
            ignoredPeripherals.insert(p.identifier); refusedStandby.insert(p.identifier)
            if dropStandby(link.id, retry: now + 30) { onChoices?() }
        } else if let l=listeners[link.id],l.path==nil {
            inspectSpare(l,lines:records,at:now)
        } else if !ids.isEmpty && !link.verified {
            link.verified = true
            onLog?("SENSE_STANDBY_READY"); onChoices?()
        }
        return true
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManagerDidUpdateState(c) }; return }
        scanning = false
        var standbyEnded = false
        if c.state != .poweredOn {
            // Peripheral objects do not outlive the radio: forget, never cancel.
            standbyEnded = standby.values.contains { $0.verified }
            for l in Array(listeners.values) where l.path==nil {stopListener(l.id)}
            standby.removeAll(); sightings.removeAll(); standbyRetry.removeAll(); standbyWanted = []; discovery=Discovery()
        }
        if updaterStarted, let updater {
            updater.radioChanged(available: c.state == .poweredOn)
            return
        }
        if c.state != .poweredOn { if active == .bluetooth { fail(.bluetooth, reason: "Bluetooth off") }; peripheral = nil; rx = nil }
        updateScan()
        if standbyEnded { onChoices?() }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDiscover:p, advertisementData:advertisementData, rssi:rssi) }; return }
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        // Scan-response identity (test company 0xFFFF + 8-byte board ID) lets
        // another Sense be skipped before connecting; the identity reply decides.
        var advertised: String?
        if let data = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data, data.count == 10,
           data[data.startIndex] == 0xFF, data[data.startIndex + 1] == 0xFF {
            advertised = data.dropFirst(2).map({ String(format: "%02x", $0) }).joined()
        }
        // Remember where an enrolled Wand advertises. This connects nothing.
        if started, scanning, updater == nil, name == Self.name, let advertised { noteSighting(advertised, p) }
        guard started, scanning, !deciding, radioSelected, active == nil, updater == nil, name == Self.name, !ignoredPeripherals.contains(p.identifier), peripheral == nil, fd < 0, standbyLink(p) == nil else { return }
        if let advertised, advertised != pinnedID { ignoredPeripherals.insert(p.identifier); return }
        // Without that identity, a place already known as another Wand is skipped too.
        if advertised == nil, let known = sightings.first(where: { $0.value === p })?.key, known != pinnedID { return }
        scanning = false; c.stopScan()
        peripheral = p; p.delegate = self; bleFramer.reset(); bleStartedAt = now; bleIdentifyAt = 0
        c.connect(p); onLog?("SENSE_BLUETOOTH_CONNECTING")
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didConnect:p) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didConnect(p); return }
        if let link = standbyLink(p) { link.connectedAt = now; link.askedAt = 0; p.discoverServices([Self.uart]); return }
        guard p === peripheral else { c.cancelPeripheralConnection(p); return }
        p.discoverServices([Self.uart])
    }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didFailToConnect:p, error:error) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didFailToConnect(p); return }
        if let link = standbyLink(p) { standby.removeValue(forKey: link.id); standbyRetry[link.id] = now + 5; return }
        guard p === peripheral else { return }
        peripheral = nil; rx = nil
    }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDisconnectPeripheral:p, error:error) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didDisconnect(p, error: error); return }
        // A standby Wand slept or left. The session and the selection stay
        // exactly as they are; it is awaited again where it was last seen.
        if let link = standbyLink(p) {
            stopListener(link.id,retry:2)
            standby.removeValue(forKey: link.id); standbyRetry[link.id] = now + 2
            if link.verified { onLog?("SENSE_STANDBY_LOST"); onChoices?() }
            return
        }
        guard p === peripheral else { return }
        peripheral = nil; rx = nil; bleFramer.reset()
        if active == .bluetooth { automaticTarget=nil;selectedInput(at:now); active = nil; info = nil; onLost?(.bluetooth, "Bluetooth disconnected") }
        // The board has handed over: reach its updater at the same identity.
        if let updater, !updaterStarted {
            updaterHandoffTimer?.invalidate(); updaterHandoffTimer = nil
            updaterStarted = true; updater.start()
        }
    }

    /// After the board's "U GO": prepare the transfer to the same Bluetooth
    /// identity. Nil unless this exact board is connected over Bluetooth.
    func prepareUpdate(_ package: WandSenseDFUPackage) -> WandSenseDFUTransfer? {
        guard updater == nil, active == .bluetooth, let central, let peripheral, peripheral.state == .connected else { return nil }
        let transfer = WandSenseDFUTransfer(central: central, peripheralID: peripheral.identifier, package: package,
                                           bootloader: info?.update.bootloader)
        updater = transfer; updaterStarted = false
        closeStandbys() // The transfer has the radio to itself.
        // GO is only permission to hand over. A board that never disconnects
        // must not leave the receiver permanently busy without a timer.
        updaterHandoffTimer = WandRunLoop.commonTimer(interval: 10, repeats: false) { [weak self, weak transfer] _ in
            guard let self, let transfer, self.updater === transfer, !self.updaterStarted else { return }
            transfer.finish("the wand did not hand over after authorizing the update")
        }
        return transfer
    }
    /// The transfer ended, either way: resume ordinary scanning for the wand.
    func finishUpdate() {
        updaterHandoffTimer?.invalidate(); updaterHandoffTimer = nil
        updater = nil; updaterStarted = false; updateScan()
    }
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didDiscoverServices:error) }; return }
        if let link = standbyLink(p) {
            guard error == nil, let s = p.services?.first(where: { $0.uuid == Self.uart }) else { dropStandby(link.id, retry: now + 30); return }
            p.discoverCharacteristics([Self.uartTX, Self.uartRX], for: s)
            return
        }
        guard p === peripheral else { return }
        guard error == nil, let s = p.services?.first(where: { $0.uuid == Self.uart }) else { closeBluetooth(); return }
        p.discoverCharacteristics([Self.uartTX, Self.uartRX], for: s)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didDiscoverCharacteristicsFor:s, error:error) }; return }
        if let link = standbyLink(p) {
            guard error == nil else { dropStandby(link.id, retry: now + 30); return }
            for c in s.characteristics ?? [] {
                if c.uuid == Self.uartRX { link.rx = c }
                if c.uuid == Self.uartTX { p.setNotifyValue(true, for: c) }
            }
            return
        }
        guard p === peripheral else { return }
        guard error == nil else { closeBluetooth(); return }
        for c in s.characteristics ?? [] {
            if c.uuid == Self.uartRX { rx = c }
            if c.uuid == Self.uartTX { p.setNotifyValue(true, for: c) }
        }
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didUpdateNotificationStateFor:c, error:error) }; return }
        if let link = standbyLink(p) {
            guard error == nil, c.isNotifying else { dropStandby(link.id, retry: now + 30); return }
            link.askedAt = now; askStandby(link)
            return
        }
        guard p === peripheral else { return }
        guard error == nil, c.isNotifying else { closeBluetooth(); return }
        bleIdentifyAt = now; writeBluetooth("?")
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        let arrival=now
        WandInputLane.shared.sync {
            // A standby Wand's bytes never enter the session or its timing.
            if !self.standby.isEmpty, self.receiveStandby(p,c,error) { return }
            self.timedDelivery(arrival) {self.receiveBLE(p,c,error)}
        }
    }

    private func timedDelivery(_ arrival:Double,_ body:()->Void) {
        let started=now
        onArrival?(arrival,started)
        autoreleasepool {body()}
        onDelivered?(now-started)
    }
    private func receiveBLE(_ p:CBPeripheral,_ c:CBCharacteristic,_ error:Error?) {
        guard p === peripheral, error == nil, let value = c.value else { return }
        var lines: [String] = []
        bleFramer.feed(value) { lines.append($0) }
        onBatchBegin?(); defer { onBatchEnd?() }
        for line in lines { guard p === peripheral else { break }; handle(line, from: .bluetooth) }
    }

    private func writeBluetooth(_ command: String) {
        guard let peripheral, let rx, peripheral.state == .connected else { return }
        peripheral.writeValue(Data(("\n" + command + "\n").utf8), for: rx,
                              type: rx.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse)
    }

    private func closeBluetooth() {
        if let peripheral { central?.cancelPeripheralConnection(peripheral) }
        peripheral = nil; rx = nil; bleFramer.reset()
    }
}
