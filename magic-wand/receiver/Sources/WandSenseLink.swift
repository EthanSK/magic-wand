import Foundation
import IOKit
import IOKit.serial
import CoreBluetooth
import Darwin

/// The one owner of the Sense board's connections: USB first, Bluetooth only
/// as fallback, and only for the explicitly selected board (its identity is
/// checked on both transports). Control Hand / Control Stones and other
/// Nordic UART devices are never opened: they neither advertise the Sense
/// name nor answer the wand-sense-1 identity.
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
    /// An authorized wireless update owns the central from the board's handoff
    /// until the transfer ends; ordinary scanning and reconnecting wait.
    private(set) var updater: WandSenseDFUTransfer?
    private var updaterStarted = false
    private var updaterHandoffTimer: Timer?

    private var now: Double { ProcessInfo.processInfo.systemUptime }
    var usbPresent: Bool { fd >= 0 }

    func start() {
        guard !started else { return }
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
        updateScan()
    }

    private func fail(_ transport: Transport, reason: String) {
        switch transport { case .usb: closeUSB(); usbRetryAfter = now + 0.5; case .bluetooth: closeBluetooth() }
        guard active == transport else { return }
        active = nil; info = nil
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
            if pinnedID == nil { pinnedID = identity.id; onPin?(identity.id) }
            guard identity.id == pinnedID else {
                onLog?("SENSE_OTHER_BOARD_IGNORED " + transport.rawValue)
                if transport == .usb { closeUSB(); usbRetryAfter = now + 10 }
                else { if let p = peripheral { ignoredPeripherals.insert(p.identifier) }; closeBluetooth() }
                return
            }
            // Ethan's wired bench connection stays primary. A queued Bluetooth
            // identity is discovery data, not permission to move the host session.
            if transport == .bluetooth, active == .usb { closeBluetooth(); return }
            if transport == .usb {
                if active == .bluetooth { fail(.bluetooth, reason: "USB preferred") }
                else { closeBluetooth() } // Also cancel an unfinished fallback connection.
            }
            active = transport; info = identity; lastLineAt = arrival; heartbeatAt = 0
            onReady?(identity, transport)
            return
        }
        guard active == transport else { return }
        lastLineAt = arrival
        onLine?(line, arrival)
    }

    // Passive OS observations. Never open a bootloader or create a second radio owner.
    private var pollPorts:(running:[String],all:[String])?
    private func portsForPoll()->(running:[String],all:[String]) {
        if let pollPorts {return pollPorts}
        let began=now
        let found=Self.sensePorts()
        onScan?(now-began)
        pollPorts=found
        return found
    }
    private func publishHardware() {
        pollPorts=nil
        let (running,all)=portsForPoll()
        let usb = all.count > 1 ? "multiple" : all.isEmpty ? "absent" : running.isEmpty ? "bootloader" : "firmware"
        let bluetooth: String
        if updater != nil { bluetooth = "updating" }
        else if central?.state == .poweredOff { bluetooth = "off" }
        else if peripheral?.state == .connected { bluetooth = "connected" }
        else if peripheral != nil { bluetooth = "connecting" }
        else { bluetooth = scanning ? "searching" : "disconnected" }
        let value = ["usb": usb, "bluetooth": bluetooth,
                     "firmware": info?.firmware ?? "", "transport": active?.rawValue ?? ""]
        guard !NSDictionary(dictionary: hardwareStatus).isEqual(to: value) else { return }
        hardwareStatus = value
        onHardware?(hardwareStatus)
    }

    // MARK: USB

    /// Running original Sense firmware ports by USB vendor/product, never by name alone.
    static func sensePorts() -> (running:[String],all:[String]) {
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
            if product==Self.product {running.append(path);all.append(path)}
            else if product==0x0045 {all.append(path)}
        }
        return (running,all)
    }

    private func openUSBIfPresent() {
        let ports = portsForPoll().running
        guard ports.count == 1, let path = ports.first else {
            if ports.count > 1 { onLog?("SENSE_USB_AMBIGUOUS \(ports.count)") }
            return
        }
        let handle = open(path, O_RDWR | O_NOCTTY | O_NONBLOCK)
        guard handle >= 0 else { usbRetryAfter = now + 2; return }
        // One owner: exclusive tty plus the same advisory lock other readers use.
        let TIOCEXCL: UInt = 0x2000_740D, TIOCSDTR: UInt = 0x2000_7479
        guard flock(handle, LOCK_EX | LOCK_NB) == 0, ioctl(handle, TIOCEXCL) == 0 else {
            close(handle); onLog?("SENSE_USB_BUSY"); usbRetryAfter = now + 2; return
        }
        var settings = termios()
        if tcgetattr(handle, &settings) == 0 {
            cfmakeraw(&settings)
            settings.c_cflag |= tcflag_t(CLOCAL | CREAD)
            cfsetspeed(&settings, speed_t(B115200)) // Never 1200: that baud requests the bootloader.
            tcsetattr(handle, TCSANOW, &settings)
        }
        _ = ioctl(handle, TIOCSDTR)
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
        usbSource = nil; fd = -1; usbFramer.reset()
        // Dispatch closes only after its outstanding read callback has left.
        // Found by Gemini 4 Neon; fixed by GPT-6.1 Sol.
        source?.cancel()
    }

    // MARK: Bluetooth fallback

    private func updateScan() {
        guard let central, central.state == .poweredOn else { return }
        let want = started && fd < 0 && active == nil && peripheral == nil && pinnedID != nil && updater == nil
        if want && !scanning { scanning = true; central.scanForPeripherals(withServices: [Self.uart]); onLog?("SENSE_SCANNING") }
        else if !want && scanning { scanning = false; central.stopScan() }
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManagerDidUpdateState(c) }; return }
        scanning = false
        if updaterStarted, let updater {
            updater.radioChanged(available: c.state == .poweredOn)
            return
        }
        if c.state != .poweredOn { if active == .bluetooth { fail(.bluetooth, reason: "Bluetooth off") }; peripheral = nil; rx = nil }
        updateScan()
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDiscover:p, advertisementData:advertisementData, rssi:rssi) }; return }
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        guard updater == nil, name == Self.name, !ignoredPeripherals.contains(p.identifier), peripheral == nil, fd < 0 else { return }
        // Scan-response identity (test company 0xFFFF + 8-byte board ID) lets
        // another Sense be skipped before connecting; the identity reply decides.
        if let data = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data, data.count == 10,
           data[data.startIndex] == 0xFF, data[data.startIndex + 1] == 0xFF, let pinnedID,
           data.dropFirst(2).map({ String(format: "%02x", $0) }).joined() != pinnedID { ignoredPeripherals.insert(p.identifier); return }
        scanning = false; c.stopScan()
        peripheral = p; p.delegate = self; bleFramer.reset(); bleStartedAt = now; bleIdentifyAt = 0
        c.connect(p); onLog?("SENSE_BLUETOOTH_CONNECTING")
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didConnect:p) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didConnect(p); return }
        guard p === peripheral else { c.cancelPeripheralConnection(p); return }
        p.discoverServices([Self.uart])
    }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didFailToConnect:p, error:error) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didFailToConnect(p); return }
        guard p === peripheral else { return }
        peripheral = nil; rx = nil
    }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.centralManager(c, didDisconnectPeripheral:p, error:error) }; return }
        if updaterStarted, let updater, updater.owns(p), p !== peripheral { updater.didDisconnect(p, error: error); return }
        guard p === peripheral else { return }
        peripheral = nil; rx = nil; bleFramer.reset()
        if active == .bluetooth { active = nil; info = nil; onLost?(.bluetooth, "Bluetooth disconnected") }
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
        guard p === peripheral else { return }
        guard error == nil, let s = p.services?.first(where: { $0.uuid == Self.uart }) else { closeBluetooth(); return }
        p.discoverCharacteristics([Self.uartTX, Self.uartRX], for: s)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didDiscoverCharacteristicsFor:s, error:error) }; return }
        guard p === peripheral else { return }
        guard error == nil else { closeBluetooth(); return }
        for c in s.characteristics ?? [] {
            if c.uuid == Self.uartRX { rx = c }
            if c.uuid == Self.uartTX { p.setNotifyValue(true, for: c) }
        }
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        if !WandInputLane.shared.isCurrent { WandInputLane.shared.sync { self.peripheral(p, didUpdateNotificationStateFor:c, error:error) }; return }
        guard p === peripheral else { return }
        guard error == nil, c.isNotifying else { closeBluetooth(); return }
        bleIdentifyAt = now; writeBluetooth("?")
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        let arrival=now
        WandInputLane.shared.sync {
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
