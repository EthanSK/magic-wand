import Foundation

// Test doubles only. This executable compiles the actual link/updater source
// against these types; it never creates a CoreBluetooth manager or opens USB.
protocol CBPeripheralDelegate: AnyObject {}
protocol CBCentralManagerDelegate: AnyObject {}
struct CBUUID: Hashable { let text: String; init(string: String) { text = string.uppercased() } }
enum CBManagerState { case poweredOn, poweredOff }
enum CBPeripheralState { case connected, disconnected }
enum CBCharacteristicWriteType { case withResponse, withoutResponse }
struct CBCharacteristicProperties: OptionSet {
    let rawValue: Int
    static let writeWithoutResponse = Self(rawValue: 1)
}
let CBAdvertisementDataLocalNameKey = "name", CBAdvertisementDataManufacturerDataKey = "manufacturer"
final class CBCharacteristic {
    let uuid: CBUUID
    var value: Data?, isNotifying = true
    var properties: CBCharacteristicProperties = [.writeWithoutResponse]
    init(_ uuid: CBUUID) { self.uuid = uuid }
}
final class CBService {
    let uuid: CBUUID
    var characteristics: [CBCharacteristic]?
    init(_ uuid: CBUUID, _ chars: [CBCharacteristic]) { self.uuid = uuid; characteristics = chars }
}
final class CBPeripheral: NSObject {
    let identifier = UUID()
    let name: String? = "Magic Wand Sense"
    weak var delegate: CBPeripheralDelegate?
    var state = CBPeripheralState.connected, canSendWriteWithoutResponse = true
    var maximumPacketBytes = 20
    func maximumWriteValueLength(for type: CBCharacteristicWriteType) -> Int { maximumPacketBytes }
    var services: [CBService]?
    var writes: [(Data, CBCharacteristicWriteType)] = [], serviceRequests: [[CBUUID]?] = []
    func discoverServices(_ values: [CBUUID]?) { serviceRequests.append(values) }
    func discoverCharacteristics(_ values: [CBUUID]?, for service: CBService) {}
    func setNotifyValue(_ value: Bool, for characteristic: CBCharacteristic) {}
    func writeValue(_ data: Data, for characteristic: CBCharacteristic, type: CBCharacteristicWriteType) { writes.append((data, type)) }
}
final class CBCentralManager {
    static var latest: CBCentralManager?
    weak var delegate: CBCentralManagerDelegate?
    var state = CBManagerState.poweredOn
    var known: [CBPeripheral] = [], connects = 0, cancels = 0
    init(delegate: CBCentralManagerDelegate?, queue: DispatchQueue?) { self.delegate = delegate; Self.latest = self }
    func retrievePeripherals(withIdentifiers values: [UUID]) -> [CBPeripheral] { known.filter { values.contains($0.identifier) } }
    func scanForPeripherals(withServices values: [CBUUID]?) {}
    func stopScan() {}
    func connect(_ peripheral: CBPeripheral) { connects += 1 }
    func cancelPeripheralConnection(_ peripheral: CBPeripheral) { cancels += 1 }
}
enum TestRunLoop {
    static var timers: [(Double, Timer)] = []
    static func commonTimer(interval: TimeInterval, repeats: Bool = true, _ body: @escaping (Timer) -> Void) -> Timer {
        let timer = Timer(timeInterval: interval, repeats: repeats, block: body)
        timers.append((interval, timer)); return timer
    }
}
enum TestHardware { static var usbPolls = 0; static var allUSBPorts: [String] = []; static var runningUSBPorts: [String] = [] }

func package(size: Int = 100) -> WandSenseDFUPackage {
    var image = Data("WANDIMG1;xiao-nrf52840-sense;7\u{0}".utf8)
    image.append(Data(repeating: 1, count: size - image.count))
    let crc = WandSenseDFUPackage.crc16(image)
    let dat = Data([0x52, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 1, 0, 0x23, 1, UInt8(crc & 255), UInt8(crc >> 8)])
    return try! .make(image: image, initPacket: dat, manifestFields: ["device_type": 82, "firmware_crc16": Int(crc), "softdevice_req": [291]])
}

func connectedLink() -> (WandSenseLink, CBCentralManager, CBPeripheral) {
    let link = WandSenseLink(); link.pinnedID = "1a2b3c4d5e6f7081"; link.start()
    let central = CBCentralManager.latest!, peripheral = CBPeripheral(); central.known = [peripheral]
    link.centralManager(central, didDiscover: peripheral, advertisementData: [CBAdvertisementDataLocalNameKey: WandSenseLink.name], rssi: 0)
    link.centralManager(central, didConnect: peripheral)
    let rx = CBCharacteristic(WandSenseLink.uartRX), tx = CBCharacteristic(WandSenseLink.uartTX)
    let service = CBService(WandSenseLink.uart, [rx, tx]); peripheral.services = [service]
    link.peripheral(peripheral, didDiscoverServices: nil)
    link.peripheral(peripheral, didDiscoverCharacteristicsFor: service, error: nil)
    let identity: [String: Any] = ["protocol": "wand-sense-1", "firmware": "wand-sense-6", "id": "1a2b3c4d5e6f7081", "imu": true, "gyroDpsPerLsb": 0.0175, "accelGPerLsb": 0.000122]
    tx.value = Data("\nI".utf8) + (try! JSONSerialization.data(withJSONObject: identity)) + Data("\n".utf8)
    link.peripheral(peripheral, didUpdateValueFor: tx, error: nil)
    precondition(link.active == .bluetooth)
    return (link, central, peripheral)
}
// A pipe stands in for the already-owned descriptor. The real link must send
// the firmware20 UF2 command; a serial1200-baud operation would fail on a pipe.
// No hardware connection is opened. — GPT-6.1 Sol
var pipeFDs=[Int32](repeating:0,count:2)
precondition(pipe(&pipeFDs)==0)
let usbLink=WandSenseLink()
let usbIdentity="{\"protocol\":\"wand-sense-1\",\"firmware\":\"wand-sense-20\",\"id\":\"1a2b3c4d5e6f7081\",\"imu\":true,\"gyroDpsPerLsb\":0.0175,\"accelGPerLsb\":0.000122,\"firmwareNumber\":20}"
WandInputLane.shared.sync{usbLink.attachUSBForTest(pipeFDs[1],identity:WandSenseInfo.parse(usbIdentity)!)}
precondition(usbLink.enterUSBBootloader())
var usbCommand=[UInt8](repeating:0,count:4)
precondition(read(pipeFDs[0],&usbCommand,4)==4 && usbCommand==Array("UF2\n".utf8))
WandInputLane.shared.sync{usbLink.detachUSBForTest()}
close(pipeFDs[0]);close(pipeFDs[1])
precondition(!usbLink.enterUSBBootloader())
print("PASS: firmware20 USB drive entry uses the existing descriptor and actual UF2 command")
// Run the production supervision path against the existing update flow. Flash
// preparation may outlast the normal0.75s telemetry deadline, but authorization
// timeout/failure must immediately restore ordinary supervision. — GPT-6.1 Sol
let (authLink,authCentral,_) = connectedLink()
var authorization=WandSenseUpdateFlow()
_ = authorization.begin(boardID:"1a2b3c4d5e6f7081",target:7)
_ = authorization.reply(.challenge(String(repeating:"a",count:32))){_ in "test"}
authLink.hasUpdateAuthorizationInProgress={authorization.state == .authorizing}
WandInputLane.shared.sync{authLink.pollWithTelemetryAgeForTest(1)}
precondition(authLink.active == .bluetooth && authCentral.cancels == 0,"do not abort an authorized flash preparation using the ordinary telemetry deadline")
_ = authorization.timedOut()
WandInputLane.shared.sync{authLink.pollWithTelemetryAgeForTest(1)}
precondition(authLink.active == nil && authCentral.cancels == 1,"the existing update deadline restores normal disconnect supervision")
let (ordinaryLink,ordinaryCentral,_) = connectedLink()
WandInputLane.shared.sync{ordinaryLink.pollWithTelemetryAgeForTest(1)}
precondition(ordinaryLink.active == nil && ordinaryCentral.cancels == 1,"ordinary stale detection is unchanged")
print("PASS: real supervision retains authorization and the existing timeout restores ordinary stale detection")
// A queued Bluetooth identity must not steal an accepted USB session.
let (priorityLink, priorityCentral, priorityPeripheral) = connectedLink()
let priorityIdentity = "I{\"protocol\":\"wand-sense-1\",\"firmware\":\"wand-sense-15\",\"id\":\"1a2b3c4d5e6f7081\",\"imu\":true,\"gyroDpsPerLsb\":0.0175,\"accelGPerLsb\":0.000122}"
var priorityReady: [WandSenseLink.Transport] = []
priorityLink.onReady = { _, transport in priorityReady.append(transport) }
priorityLink.handle(priorityIdentity, from: .usb)
precondition(priorityLink.active == .usb)
let readyAfterUSB = priorityReady.count
priorityLink.handle(priorityIdentity, from: .bluetooth)
precondition(priorityLink.active == .usb, "late Bluetooth identity stole live USB")
precondition(priorityReady.count == readyAfterUSB, "late Bluetooth identity restarted the receiver session")
precondition(priorityCentral.cancels > 0, "USB acceptance must close the competing Bluetooth session")
priorityLink.centralManager(priorityCentral, didDisconnectPeripheral: priorityPeripheral, error: nil)
precondition(priorityLink.active == .usb, "old Bluetooth disconnect cleared the USB session")
print("PASS: USB priority survives late Bluetooth identity and disconnect")

let hardwareLink = WandSenseLink()
TestHardware.allUSBPorts = ["test-bootloader"]
hardwareLink.publishHardware()
precondition(hardwareLink.hardwareStatus["usb"] as? String == "bootloader")
precondition(hardwareLink.hardwareStatus["firmware"] as? String == "")
TestHardware.runningUSBPorts = ["test-firmware"]
TestHardware.allUSBPorts = TestHardware.runningUSBPorts
hardwareLink.publishHardware()
precondition(hardwareLink.hardwareStatus["usb"] as? String == "firmware")
precondition(hardwareLink.hardwareStatus["firmware"] as? String == "", "USB enumeration is not firmware identification")
TestHardware.allUSBPorts = [];TestHardware.runningUSBPorts = []
print("PASS: passive USB detection distinguishes bootloader and firmware identity")

let (hardwareBLE, hardwareCentral, hardwarePeripheral) = connectedLink()
hardwareBLE.publishHardware()
precondition(hardwareBLE.hardwareStatus["bluetooth"] as? String == "connected")
precondition(hardwareBLE.hardwareStatus["firmware"] as? String == "wand-sense-6")
hardwareBLE.centralManager(hardwareCentral, didDisconnectPeripheral: hardwarePeripheral, error: nil)
hardwareBLE.publishHardware()
precondition(hardwareBLE.hardwareStatus["bluetooth"] as? String == "disconnected")
precondition(hardwareBLE.hardwareStatus["firmware"] as? String == "")

let (waitingLink, _, _) = connectedLink()
let neverHandsOver = waitingLink.prepareUpdate(package())!
var handoffError: String?
neverHandsOver.onFinish = { handoffError = $0; waitingLink.finishUpdate() }
let polls = TestHardware.usbPolls
TestRunLoop.timers.last { $0.0 == 0.1 }!.1.fire()
precondition(TestHardware.usbPolls == polls, "normal USB supervision must wait while updater owns the link")
TestRunLoop.timers.last { $0.0 == 10 }!.1.fire()
precondition(handoffError?.contains("hand over") == true && waitingLink.updater == nil, "GO without disconnect has a bounded failure")

let (link, central, peripheral) = connectedLink()
let transfer = link.prepareUpdate(package())!
var completed = false, transferError: String?
transfer.onFinish = { completed = true; transferError = $0; link.finishUpdate() }
link.centralManager(central, didDisconnectPeripheral: peripheral, error: nil)
precondition(peripheral.delegate === transfer, "the exact peripheral changes owner after disconnect")
let connectionsDuringUpdate = central.connects
link.centralManager(central, didDiscover: CBPeripheral(), advertisementData: [CBAdvertisementDataLocalNameKey: WandSenseLink.name], rssi: 0)
precondition(central.connects == connectionsDuringUpdate, "queued ordinary advertisements cannot steal updater ownership")
link.centralManager(central, didConnect: peripheral)
precondition(peripheral.serviceRequests.last! == [WandSenseLegacyDFU.service])
let control = CBCharacteristic(WandSenseLegacyDFU.control), packet = CBCharacteristic(WandSenseLegacyDFU.packet)
let dfuService = CBService(WandSenseLegacyDFU.service, [control, packet]); peripheral.services = [dfuService]
transfer.peripheral(peripheral, didDiscoverServices: nil)
transfer.peripheral(peripheral, didDiscoverCharacteristicsFor: dfuService, error: nil)
transfer.peripheral(peripheral, didUpdateNotificationStateFor: control, error: nil)
func ack() { transfer.peripheral(peripheral, didWriteValueFor: control, error: nil) }
func response(_ procedure: UInt8) { control.value = Data([16, procedure, 1]); transfer.peripheral(peripheral, didUpdateValueFor: control, error: nil) }
ack(); response(1); ack(); ack(); response(2); ack(); ack()
// One 20-byte packet per receipt, even if CoreBluetooth can queue more.
// Each receipt earns exactly one next packet; host availability alone does not.
func packetCount() -> Int { peripheral.writes.filter { $0.1 == .withoutResponse && $0.0.count == 20 }.count }
precondition(packetCount() == 1)
transfer.peripheralIsReady(toSendWriteWithoutResponse: peripheral)
precondition(packetCount() == 1, "availability must not bypass a device receipt")
for count in stride(from: 20, through: 80, by: 20) {
    control.value = Data([17, UInt8(count), 0, 0, 0])
    transfer.peripheral(peripheral, didUpdateValueFor: control, error: nil)
    precondition(packetCount() == count / 20 + 1)
}
response(3); ack(); response(4)
precondition(peripheral.writes.last?.0 == WandSenseLegacyDFU.activate, "actual transfer runner sends Activate only after validation")
transfer.peripheral(peripheral, didWriteValueFor: control, error: NSError(domain: "test", code: 1))
precondition(completed && transferError?.contains("activation") == true, "activation write failure cannot report transfer success")
link.centralManager(central, didDisconnectPeripheral: peripheral, error: nil)
precondition(transferError?.contains("activation") == true && link.updater == nil)
print("PASS: real updater/link orchestration against fake Bluetooth bounds handoff, excludes USB, routes exact peripheral and handles activation failure")

// Late callbacks belong to a finished transfer and must never activate a board.
let latePeripheral = CBPeripheral(), lateCentral = CBCentralManager(delegate:nil,queue:nil)
lateCentral.known = [latePeripheral]
let late = WandSenseDFUTransfer(central:lateCentral,peripheralID:latePeripheral.identifier,package:package())
precondition(late.transferBudgetSeconds >= 240, "small images retain the existing timeout")
late.start()
late.didConnect(latePeripheral)
let lateControl = CBCharacteristic(WandSenseLegacyDFU.control), latePacket = CBCharacteristic(WandSenseLegacyDFU.packet)
let lateService = CBService(WandSenseLegacyDFU.service,[lateControl,latePacket]); latePeripheral.services=[lateService]
late.peripheral(latePeripheral,didDiscoverServices:nil)
late.peripheral(latePeripheral,didDiscoverCharacteristicsFor:lateService,error:nil)
late.peripheral(latePeripheral,didUpdateNotificationStateFor:lateControl,error:nil)
func lateAck(){late.peripheral(latePeripheral,didWriteValueFor:lateControl,error:nil)}
func lateResponse(_ bytes:[UInt8]){lateControl.value=Data(bytes);late.peripheral(latePeripheral,didUpdateValueFor:lateControl,error:nil)}
lateAck();lateResponse([16,1,1]);lateAck();lateAck();lateResponse([16,2,1]);lateAck();lateAck()
for n in stride(from:20,through:80,by:20){lateResponse([17,UInt8(n),0,0,0])}
lateResponse([16,3,1]);lateAck()
late.finish("cancelled before validation response")
let beforeLateResponse=latePeripheral.writes.count
let beforeLateTimers=TestRunLoop.timers.count
lateResponse([16,4,1])
late.peripheral(latePeripheral,didUpdateNotificationStateFor:lateControl,error:nil)
precondition(latePeripheral.writes.count==beforeLateResponse,"cancelled transfer sent Activate from a late validation response")
precondition(TestRunLoop.timers.count==beforeLateTimers,"late notification callback restarted a finished update timer")
print("PASS: cancelled transfers ignore late validation callbacks")

// Real transport selection uses the accepted board version and negotiated
// link length, while Mac write availability earns no extra packet. — GPT-6.1 Sol
let largePeripheral = CBPeripheral(), largeCentral = CBCentralManager(delegate:nil,queue:nil)
largePeripheral.maximumPacketBytes = 244; largeCentral.known = [largePeripheral]
let largeTransfer = WandSenseDFUTransfer(central:largeCentral,peripheralID:largePeripheral.identifier,
                                      package:package(size:1_000),bootloader:"0.11.0")
var largeFailure:String?
largeTransfer.onFinish={largeFailure=$0}
largeTransfer.start(); largeTransfer.didConnect(largePeripheral)
let largeControl=CBCharacteristic(WandSenseLegacyDFU.control),largePacket=CBCharacteristic(WandSenseLegacyDFU.packet)
let largeService=CBService(WandSenseLegacyDFU.service,[largeControl,largePacket]);largePeripheral.services=[largeService]
largeTransfer.peripheral(largePeripheral,didDiscoverServices:nil)
largeTransfer.peripheral(largePeripheral,didDiscoverCharacteristicsFor:largeService,error:nil)
largeTransfer.peripheral(largePeripheral,didUpdateNotificationStateFor:largeControl,error:nil)
func largeAck(){largeTransfer.peripheral(largePeripheral,didWriteValueFor:largeControl,error:nil)}
func largeResponse(_ bytes:[UInt8]){largeControl.value=Data(bytes);largeTransfer.peripheral(largePeripheral,didUpdateValueFor:largeControl,error:nil)}
largeAck();largeResponse([16,1,1]);largeAck();largeAck();largeResponse([16,2,1]);largeAck()
largePeripheral.canSendWriteWithoutResponse=false;largeAck()
func largePacketCount()->Int {largePeripheral.writes.filter{$0.0.count==244 && $0.1 == .withoutResponse}.count}
precondition(largePacketCount()==0,"negotiated packets must wait for CoreBluetooth credit")
largePeripheral.canSendWriteWithoutResponse=true
largeTransfer.peripheralIsReady(toSendWriteWithoutResponse:largePeripheral)
precondition(largePacketCount()==1)
largeTransfer.peripheralIsReady(toSendWriteWithoutResponse:largePeripheral)
precondition(largePacketCount()==1,"availability cannot bypass one receipt per large packet")
largeResponse([17,244,0,0,0]);precondition(largePacketCount()==2)
largeTransfer.didDisconnect(largePeripheral,error:nil)
largeTransfer.didConnect(largePeripheral)
largePeripheral.maximumPacketBytes=20
largeTransfer.peripheral(largePeripheral,didDiscoverServices:nil)
largeTransfer.peripheral(largePeripheral,didDiscoverCharacteristicsFor:largeService,error:nil)
let beforeSmallReconnect=largePeripheral.writes.count
largeTransfer.peripheral(largePeripheral,didUpdateNotificationStateFor:largeControl,error:nil)
precondition(largeFailure?.contains("packet size")==true && largePeripheral.writes.count==beforeSmallReconnect,
             "a smaller reconnect must fail before query, erase or oversized write")
print("PASS: large-packet transport respects negotiated length, backpressure and reconnect boundaries")

// A link drop during data transfer must reconnect the exact same peripheral.
let recoverP = CBPeripheral(), recoverC = CBCentralManager(delegate:nil,queue:nil)
recoverC.known=[recoverP]
let recover = WandSenseDFUTransfer(central:recoverC,peripheralID:recoverP.identifier,package:package())
var recoverFinished=false
recover.onFinish={_ in recoverFinished=true}
recover.start()
recover.didConnect(recoverP)
let recoverControl=CBCharacteristic(WandSenseLegacyDFU.control), recoverPacket=CBCharacteristic(WandSenseLegacyDFU.packet)
let recoverService=CBService(WandSenseLegacyDFU.service,[recoverControl,recoverPacket]);recoverP.services=[recoverService]
recover.peripheral(recoverP,didDiscoverServices:nil)
recover.peripheral(recoverP,didDiscoverCharacteristicsFor:recoverService,error:nil)
recover.peripheral(recoverP,didUpdateNotificationStateFor:recoverControl,error:nil)
func recoverAck(){recover.peripheral(recoverP,didWriteValueFor:recoverControl,error:nil)}
func recoverResponse(_ bytes:[UInt8]){recoverControl.value=Data(bytes);recover.peripheral(recoverP,didUpdateValueFor:recoverControl,error:nil)}
recoverAck();recoverResponse([16,1,1]);recoverAck();recoverAck();recoverResponse([16,2,1]);recoverAck();recoverAck()
recoverResponse([17,20,0,0,0]) // one acknowledged packet, one possibly in flight
let connectionsBeforeDrop=recoverC.connects
recover.didDisconnect(recoverP)
precondition(!recoverFinished && recoverC.connects==connectionsBeforeDrop+1,"transient link drop abandoned a resumable update")
// A queued receipt/write callback from the old connection cannot get ahead of
// the new byte-count query, even when CoreBluetooth reuses its peripheral.
recoverResponse([17,40,0,0,0]);recoverAck()
let startWritesBeforeResume=recoverP.writes.filter{$0.0==Data([1,4])}.count
recover.didConnect(recoverP)
recover.peripheral(recoverP,didDiscoverServices:nil)
recover.peripheral(recoverP,didDiscoverCharacteristicsFor:recoverService,error:nil)
recover.peripheral(recoverP,didUpdateNotificationStateFor:recoverControl,error:nil)
precondition(recoverP.writes.last?.0==Data([7]),"resumption queries received bytes instead of erasing")
recoverAck()
recoverResponse([16,7,1,40,0,0,0]) // SDK11's opcode7 response includes status before the byte count.
recoverAck();recoverAck()
precondition(recoverP.writes.filter{$0.0==Data([1,4])}.count==startWritesBeforeResume,"resumption must not send Start again")
for n in [60,80]{recoverResponse([17,UInt8(n),0,0,0])}
recoverResponse([16,3,1]);recoverAck();recoverResponse([16,4,1])
precondition(recoverP.writes.last?.0==WandSenseLegacyDFU.activate,"resumed image validates before activation")
recover.didDisconnect(recoverP)
precondition(recoverFinished,"activation disconnect completes the resumed transfer")
print("PASS: data-transfer reconnect queries its exact offset and finishes without erasing or replaying confirmed bytes")

func makeStreamingTransfer() -> (WandSenseDFUTransfer,CBCentralManager,CBPeripheral,CBService,CBCharacteristic) {
 let p=CBPeripheral(),c=CBCentralManager(delegate:nil,queue:nil);c.known=[p]
 let t=WandSenseDFUTransfer(central:c,peripheralID:p.identifier,package:package());t.start();t.didConnect(p)
 let control=CBCharacteristic(WandSenseLegacyDFU.control),packet=CBCharacteristic(WandSenseLegacyDFU.packet)
 let service=CBService(WandSenseLegacyDFU.service,[control,packet]);p.services=[service]
 t.peripheral(p,didDiscoverServices:nil);t.peripheral(p,didDiscoverCharacteristicsFor:service,error:nil);t.peripheral(p,didUpdateNotificationStateFor:control,error:nil)
 func ack(){t.peripheral(p,didWriteValueFor:control,error:nil)}
 func note(_ b:[UInt8]){control.value=Data(b);t.peripheral(p,didUpdateValueFor:control,error:nil)}
 ack();note([16,1,1]);ack();ack();note([16,2,1]);ack();ack();note([17,20,0,0,0])
 return (t,c,p,service,control)
}
let (boundedTransfer,boundedCentral,boundedPeripheral,boundedService,boundedControl)=makeStreamingTransfer()
var boundedFailure:String?
boundedTransfer.onFinish={boundedFailure=$0}
let originalBudget=boundedTransfer.transferBudgetSeconds
for attempt in 1...2 {
 let before=boundedCentral.connects
 boundedTransfer.didDisconnect(CBPeripheral())
 precondition(boundedCentral.connects==before,"another peripheral must not trigger a retry")
 boundedTransfer.didDisconnect(boundedPeripheral)
 precondition(boundedCentral.connects==before+1)
 boundedTransfer.didConnect(boundedPeripheral)
 boundedTransfer.peripheral(boundedPeripheral,didDiscoverServices:nil)
 boundedTransfer.peripheral(boundedPeripheral,didDiscoverCharacteristicsFor:boundedService,error:nil)
 boundedTransfer.peripheral(boundedPeripheral,didUpdateNotificationStateFor:boundedControl,error:nil)
 precondition(TestRunLoop.timers.last!.0<=originalBudget,"reconnect must not renew the overall deadline")
 boundedTransfer.peripheral(boundedPeripheral,didWriteValueFor:boundedControl,error:nil)
 boundedControl.value=Data([16,7,1,20,0,0,0]);boundedTransfer.peripheral(boundedPeripheral,didUpdateValueFor:boundedControl,error:nil)
 boundedTransfer.peripheral(boundedPeripheral,didWriteValueFor:boundedControl,error:nil)
 boundedTransfer.peripheral(boundedPeripheral,didWriteValueFor:boundedControl,error:nil)
 precondition(boundedFailure==nil,"allowed reconnect failed at attempt \(attempt)")
}
let beforeLimit=boundedCentral.connects
boundedTransfer.didDisconnect(boundedPeripheral)
precondition(boundedFailure != nil && boundedCentral.connects==beforeLimit,"reconnects must be bounded")
print("PASS: retries preserve the deadline, ignore other devices and stop at the finite limit")

// A duplicate subscription callback cannot send Start or reset the timer/state.
do {
 let (t,_,p,_,control)=makeStreamingTransfer();var failure:String?
 t.onFinish={failure=$0};let count=p.writes.count
 t.peripheral(p,didUpdateNotificationStateFor:control,error:nil)
 precondition(p.writes.count==count && failure==nil)
 t.finish("test complete")
}
// Once a new link exists, another disconnect is genuine even before its query.
do {
 let (t,c,p,_,_)=makeStreamingTransfer();var done=false;t.onFinish={_ in done=true}
 t.didDisconnect(p);let first=c.connects;t.didConnect(p);t.didDisconnect(p)
 precondition(!done && c.connects==first+1,"a resumed connection's drop must retry")
 t.didDisconnect(p);precondition(c.connects==first+1,"old duplicate must not spend a retry")
 t.finish("test complete")
}
do {
 let (t,c,p,_,_)=makeStreamingTransfer();var done=false;t.onFinish={_ in done=true}
 t.didDisconnect(p);let first=c.connects;t.didFailToConnect(p)
 precondition(!done && c.connects==first+1,"a failed reconnect gets the remaining bounded attempt")
 t.didFailToConnect(p);precondition(done,"failed reconnects do not loop forever")
}
// Radio changes need no synthetic per-peripheral disconnect to be handled.
do {
 let (t,c,p,service,control)=makeStreamingTransfer();var done=false;t.onFinish={_ in done=true}
 let initial=c.connects;t.radioChanged(available:false);t.didDisconnect(p);t.didFailToConnect(p);t.didConnect(p)
 let writes=p.writes.count
 t.peripheral(p,didDiscoverServices:NSError(domain:"old connection",code:1))
 t.peripheral(p,didDiscoverCharacteristicsFor:service,error:nil)
 t.peripheral(p,didUpdateNotificationStateFor:control,error:nil)
 precondition(!done && p.writes.count==writes,"old discovery callbacks cannot bypass the radio wait")
 precondition(!done && c.connects==initial)
 t.radioChanged(available:true);precondition(!done && c.connects==initial+1)
 t.finish("test complete")
}
// Lost receipts and a one-packet buffer rejection query, never blindly replay.
for rejected in [false,true] {
 let (t,_,p,_,control)=makeStreamingTransfer();var done=false;t.onFinish={_ in done=true}
 if rejected {control.value=Data([16,3,6]);t.peripheral(p,didUpdateValueFor:control,error:nil)}
 else {TestRunLoop.timers.last!.1.fire()}
 precondition(p.writes.last?.0==Data([7]),"stalled/rejected packet needs a byte-count query")
 t.peripheral(p,didWriteValueFor:control,error:nil)
 // A late normal receipt does not answer the explicit query.
 control.value=Data([17,40,0,0,0]);t.peripheral(p,didUpdateValueFor:control,error:nil)
 precondition(!done && p.writes.last?.0==Data([7]))
 control.value=Data([16,7,1,40,0,0,0]);t.peripheral(p,didUpdateValueFor:control,error:nil)
 t.peripheral(p,didWriteValueFor:control,error:nil);t.peripheral(p,didWriteValueFor:control,error:nil)
 precondition(!done && p.writes.filter{$0.0==Data([1,4])}.count==1)
 t.finish("test complete")
}
// An activation disconnect can mean the new app is already booting. The caller
// still verifies its exact version; an unrelated write error remains a failure.
do {
 let (t,_,p,_,control)=makeStreamingTransfer();var result:String??
 t.onFinish={result=$0}
 for n in [40,60,80] {control.value=Data([17,UInt8(n),0,0,0]);t.peripheral(p,didUpdateValueFor:control,error:nil)}
 control.value=Data([16,3,1]);t.peripheral(p,didUpdateValueFor:control,error:nil)
 t.peripheral(p,didWriteValueFor:control,error:nil)
 control.value=Data([16,4,1]);t.peripheral(p,didUpdateValueFor:control,error:nil)
 precondition(p.writes.last?.0==WandSenseLegacyDFU.activate)
 t.peripheral(p,didWriteValueFor:control,error:NSError(domain:"CBErrorDomain",code:7))
 precondition(result != nil && result! == nil,"activation reboot is pending verification, not certain failure")
}
print("PASS: repeated setup, resumed-link loss, connection failure, radio loss, receipt loss and activation races are bounded")

// An invented roster. All ports and Bluetooth callbacks here are fixtures.
do {
    let old="1a2b3c4d5e6f7081",new="ba9876543210abcd"
    let file=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer {try? FileManager.default.removeItem(at:file)}
    try JSONSerialization.data(withJSONObject:["schemaVersion":1,"id":old]).write(to:file)
    var roster=WandSenseRoster.load(file)!
    precondition(roster.id==old && roster.preferred==nil)
    roster.names=[old:"Original",new:"Two keys"]; roster.preferred=new
    try roster.save(file)
    roster=WandSenseRoster.load(file)!
    for pair in [[new,old],[old,new]] {
        precondition(WandSenseRoster.initial(wired:pair,remembered:roster,fixed:nil,unresolved:false)==new)
        precondition(WandSenseRoster.initial(wired:pair,remembered:roster,fixed:old,unresolved:false)==old)
        precondition(WandSenseRoster.initial(wired:pair,remembered:roster,fixed:nil,unresolved:true)==nil)
    }
    precondition(WandSenseRoster.initial(wired:[new,new],remembered:roster,fixed:nil,unresolved:false)==nil)
    let alt=priorityIdentity.replacingOccurrences(of:old,with:new)
    let pick=WandSenseLink()
    pick.roster=roster;pick.start()
    pick.attachFixtures([old],boot:true)
    precondition(pick.pinnedID==old)
    pick.handle(priorityIdentity,from:.bluetooth)
    let initial=pick.choices
    pick.attachFixtures([new,old])
    precondition(pick.info?.id==old && pick.choices.count==2 && initial != pick.choices)
    pick.canChangeTransport={false}
    precondition(!pick.choose(new))
    pick.updating={true};pick.canChangeTransport={true}
    precondition(!pick.choose(new))
    pick.updating={false}
    var lost=0,received=0
    pick.onLost={_,_ in lost+=1};pick.onLine={_,_ in received+=1}
    precondition(pick.choose(new))
    precondition(lost==1 && pick.active==nil && pick.pinnedID==new)
    pick.handle(priorityIdentity,from:.bluetooth)
    pick.handle("Ein D0=1:0",from:.bluetooth)
    precondition(received==0 && pick.active==nil)
    pick.handle(alt,from:.usb)
    precondition(pick.info?.id==new && pick.active == .usb && !pick.switching)
    pick.handle("Ein D0=1:0",from:.usb)
    precondition(received==1)
    pick.drop("removed")
    pick.attachFixtures([old]);pick.handle(priorityIdentity,from:.usb)
    precondition(pick.active==nil && pick.pinnedID==new)
    pick.attachFixtures([old,new]);pick.handle(alt,from:.usb)
    precondition(pick.active == .usb && pick.choose(old))
    pick.expireSwitch()
    precondition(pick.switchFailed && pick.pinnedID==new && pick.roster==roster)
    print("PASS: saved default, both USB orders, active radio, stale rows, busy, update, handoff, loss and recovery")
}

// Two invented enrolled radios and one cable-only name. Every peripheral,
// advertisement, key answer and reply here is a fixture.
do {
    let first="1a2b3c4d5e6f7081",second="ba9876543210abcd",cable="0123456789abcdef",unnamed="feedfacefeedface"
    func advert(_ id:String) -> [String:Any] {
        var bytes:[UInt8]=[0xFF,0xFF],rest=Substring(id)
        while !rest.isEmpty { bytes.append(UInt8(rest.prefix(2),radix:16)!); rest=rest.dropFirst(2) }
        return [CBAdvertisementDataLocalNameKey:WandSenseLink.name,CBAdvertisementDataManufacturerDataKey:Data(bytes)]
    }
    func reply(_ id:String) -> Data { Data(("\n"+priorityIdentity.replacingOccurrences(of:first,with:id)+"\n").utf8) }
    // Bring one fixture peripheral up to its notification subscription.
    func attach(_ link:WandSenseLink,_ central:CBCentralManager,_ p:CBPeripheral) -> CBCharacteristic {
        link.centralManager(central,didConnect:p)
        let rx=CBCharacteristic(WandSenseLink.uartRX),tx=CBCharacteristic(WandSenseLink.uartTX)
        let service=CBService(WandSenseLink.uart,[rx,tx]);p.services=[service]
        link.peripheral(p,didDiscoverServices:nil)
        link.peripheral(p,didDiscoverCharacteristicsFor:service,error:nil)
        link.peripheral(p,didUpdateNotificationStateFor:tx,error:nil)
        return tx
    }
    func say(_ link:WandSenseLink,_ p:CBPeripheral,_ tx:CBCharacteristic,_ data:Data) {
        tx.value=data;link.peripheral(p,didUpdateValueFor:tx,error:nil)
    }
    func tick(_ link:WandSenseLink) { WandInputLane.shared.sync{link.pollWithTelemetryAgeForTest(0)} }
    let telemetry=Data("Ein D0=1:0\n".utf8)

    // Physical ownership is a full button cycle. The timing and levels in
    // these fixtures come from protocol 1 and 2, never from a live device.
    func spare(_ id:String,_ firmware:Int)->String {
        "I"+usbIdentity.replacingOccurrences(of:first,with:id)
            .replacingOccurrences(of:"-20",with:"-"+String(firmware))
            .replacingOccurrences(of:":20}",with:":"+String(firmware)+"}")
            .replacingOccurrences(of:"sense-1\"",with:firmware>=31 ? "sense-2\"":"sense-1\"")
    }
    func frame(_ sequence:Int,_ us:Int)->String {"S\(sequence),\(us),0,0,0,0,0,0,0,0,0,0,0"}
    func report(_ code:String,_ counts:[Int:Int])->String {
        let pins=code.map{Int(String($0)) ?? -1}
        return "Ein "+(0...10).filter{code != "409768" || $0 != 2}.map{ pin->String in
            let count=counts[pin] ?? 0
            let level=(pins.prefix(2).contains(pin) ? 0:1) ^ (count%2)
            return "D\(pin)=\(level):\(count)"
        }.joined(separator:" ")
    }
    for (fw,code) in [(28,"207986"),(29,"209768"),(30,"209768"),(31,"2749--"),(31,"209768"),(32,"409768"),(33,"409768")] {
        guard case .info(let id)=WandSenseLine.parse(spare(first,fw)) else{fatalError("identity")}
        let key=Int(String(code.first!))!,touch=Int(String(code.dropFirst().first!))!
        var monitor=WandStandbyInput(id,now:0)!
        @discardableResult func input(_ raw:String,_ now:Double=0.01,_ allow:Bool=true)->Bool {
            monitor.receive(WandSenseLine.parse(raw)!,at:now,available:allow)
        }
        if fw>=31 {precondition(!input("Emap "+code))}
        precondition(!input(frame(0,50)))
        precondition(!input(report(code,[key:1]))) // already held when connected
        precondition(!input(report(code,[key:2])))
        precondition(!input(report(code,[key:2,touch:1])))
        precondition(!input(report(code,[key:3,touch:1]),0.02,false))
        precondition(!input(report(code,[key:4])))
        precondition(!input(report(code,[key:5])) && monitor.armed)
        precondition(!input(report(code,[key:6]),0.03,false))
        precondition(!input(report(code,[key:8]),0.04)) // dropped down
        precondition(!input(report(code,[key:9]),0.05))
        precondition(input(report(code,[key:10]),0.06))
        precondition(!input(report(code,[key:10]),0.07))
        precondition(!input(report(code,[key:11]),0.08))
        let side=Int(String(Array(code)[2]))!
        precondition(!input(report(code,[key:11,side:1]),0.09))
        precondition(!input(report(code,[key:12,side:2]),0.10))
        precondition(!monitor.invalid && !monitor.pressing && !monitor.armed)
        precondition(!input(report(code,[key:12,side:3]),0.11))
        precondition(input(report(code,[key:12,side:4]),0.12))
        precondition(!monitor.shouldSleep(at:300.11) && monitor.shouldSleep(at:300.13))
        if fw==33 {
            precondition(!input("Evbus 1",0.122) && !monitor.shouldSleep(at:900))
            precondition(!input("Evbus 0",0.125))
            precondition(!monitor.shouldSleep(at:300.124) && monitor.shouldSleep(at:300.126))
            var wired=WandStandbyInput(id,now:0,wired:true)!
            _=wired.receive(WandSenseLine.parse("Evbus 0")!,at:0.1,available:true)
            precondition(!wired.shouldSleep(at:1200))
            precondition(WandSensePower.standby(manual:true,firmware:fw)=="ZM")
        }
        precondition(!input(report(code,[key:13,side:4]),0.13))
        precondition(!input(report(code,[key:14,side:4]),1.2) && monitor.invalid)
        monitor=WandStandbyInput(id,now:0)!
        if fw>=31 {input("Emap "+code)}
        input(frame(1,50));input(report(code,[:]))
        input(frame(3,51));precondition(monitor.invalid)
        monitor=WandStandbyInput(id,now:0)!
        if fw>=31 {input("Emap "+code)}
        input(frame(1,50));input(report(code,[:]))
        // Firmware 28–30 checks the two left buttons. From 31 the
        // saved layout supplies the two bottom ones.
        let tri=[key:1,side:1,Int(String(Array(code)[fw<31 ? 4:3]))!:1]
        if fw==33 {input("Evbus 1",0.1)}
        precondition(!input(report(code,tri),0.12))
        precondition(monitor.manualSleep && !monitor.shouldSleep(at:301))
        precondition(!input(report(code,tri.mapValues{$0+1}),0.16))
        precondition(monitor.shouldSleep(at:0.16))
    }
    let time=Date(timeIntervalSince1970:1_000_000)
    let original=WandSenseBattery(3666,charging:false,measured:time)!
    let secondBattery=WandSenseBattery(3630,charging:true,measured:time.addingTimeInterval(70))!
    precondition(original.label(live:true,now:time)=="≈43%")
    precondition(original.label(live:false,now:time.addingTimeInterval(8))=="Last ≈43% · 8s ago")
    precondition(original.label(live:true,now:time.addingTimeInterval(66))=="Last ≈43% · 1m ago")
    precondition(secondBattery.label(live:true,now:time.addingTimeInterval(71))=="≈39% · charging")
    precondition(WandSenseBattery(0,charging:false)==nil)
    precondition(WandSensePower.supplied(.battery(millivolts:3960,charging:true),firmware:32,wired:false)==true)
    precondition(WandSensePower.supplied(.battery(millivolts:4200,charging:false),firmware:33,wired:false)==nil)
    print("PASS: standby button cycles, held wake, missing edges, overlap, timeouts and D4 active-low mapping")
    do {
        let link=WandSenseLink(), a=CBPeripheral(), b=CBPeripheral()
        var allowed=true, enabled=true, released=false, messages=[String](), activeLines=0
        var devices=WandSenseRoster(id:second)
        devices.names=[first:"Spare",second:"Active"];devices.preferred=second
        // Restart during an update with the saved Bluetooth Wand asleep
        // and only the charging spare on USB. No listeners may run yet.
        for automatic in [true,false] {
            let boot=WandSenseLink()
            boot.roster=devices
            boot.automaticChoice={automatic}
            boot.autoEnabled={false}
            boot.canTakeOver={false}
            boot.start()
            boot.attachFixtures([first],boot:true)
            let selected=automatic ? second : first
            precondition(boot.pinnedID==selected && !boot.switching)
            boot.autoEnabled={automatic}
            boot.attachFixtures([first])
            precondition(boot.pinnedID==selected && !boot.switching)
            boot.end()
        }
        precondition(WandSenseRoster.initial(wired:[first],remembered:devices,fixed:nil,unresolved:false,automatic:true)==second)
        precondition(WandSenseRoster.initial(wired:[first],remembered:devices,fixed:nil,unresolved:false,automatic:false)==first)
        precondition(WandSenseRoster.initial(wired:[first],remembered:devices,fixed:first,unresolved:false,automatic:true)==first)
        precondition(WandSenseRoster.initial(wired:[first,second],remembered:devices,fixed:nil,unresolved:false,automatic:true)==second)
        link.roster=devices;link.hasRadioKey={_ in true}
        link.autoEnabled={enabled};link.canTakeOver={allowed};link.canChangeTransport={true}
        link.automaticReady={released};link.switched={messages.append($0)}
        link.onLine={_,_ in activeLines+=1}
        link.start()
        let manager=CBCentralManager.latest!
        link.centralManager(manager,didDiscover:a,advertisementData:advert(first),rssi:0)
        link.centralManager(manager,didDiscover:b,advertisementData:advert(second),rssi:0)
        let tx=attach(link,manager,b)
        say(link,b,tx,reply(second))
        say(link,b,tx,Data("\nV3630,0\n".utf8))
        precondition(link.currentBattery?.percent==39 && activeLines==1)
        activeLines=0
        tick(link)
        let aux=attach(link,manager,a)
        func send(_ line:String){say(link,a,aux,Data(("\n"+line+"\n").utf8))}
        let code="409768"
        send(spare(first,32));tick(link);send(spare(first,32))
        precondition(a.writes.contains{$0.0==Data("\nH\nL000000\n".utf8)})
        send("Emap "+code);send("Eno 4 2");send(frame(1,100))
        send("V3666,0")
        precondition(link.batteryLabel(first)=="≈43%" && link.currentBattery?.percent==39)
        send(report(code,[:]))
        allowed=false;send(report(code,[4:1]));allowed=true;send(report(code,[4:2]))
        send(report(code,[4:3]));link.selectedInput(at:ProcessInfo.processInfo.systemUptime)
        send(report(code,[4:4]))
        send(report(code,[4:5]));allowed=false;tick(link);allowed=true;send(report(code,[4:6]))
        precondition(link.pinnedID==second && messages.isEmpty && activeLines==0)
        send(report(code,[4:7]));send(report(code,[4:8]))
        precondition(link.pinnedID==first && link.switching && link.info==nil && activeLines==0)
        precondition(a.writes.last?.0==Data("\nX\n".utf8))
        send(report(code,[4:9]));tick(link)
        precondition(messages.isEmpty && activeLines==0 && link.active==nil)
        link.handle(spare(first,32),from:.bluetooth);tick(link)
        precondition(messages.isEmpty && link.info?.id==first)
        // The first minute after a handover can have no battery packet.
        // Keep the old sample labelled, never install it as a current one.
        precondition(link.currentBattery==nil && link.batteryLabel(first).hasPrefix("Last ≈43%"))
        precondition(link.batteryLabel(second).hasPrefix("Last ≈39%"))
        link.handle("V3656,1",from:.bluetooth)
        precondition(link.currentBattery?.millivolts==3656 && link.batteryLabel(first)=="≈42% · charging")
        released=true;tick(link);tick(link)
        precondition(messages==["Spare"] && link.roster?.preferred==second && link.roster?.id==second)
        enabled=false;tick(link);link.end()
        print("PASS: an idle automatic switch consumes one press and confirms only a ready target")
    }

    var roster=WandSenseRoster(id:second)
    roster.names=[first:"Four buttons",second:"Two keys",cable:"Cable only"]
    let link=WandSenseLink()
    link.roster=roster
    link.hasRadioKey={ $0==first || $0==second || $0==unnamed }
    var ready=[String](),lines=0,lost=0,arrivals=0,batches=0
    link.onReady={info,_ in ready.append(info.id)}
    link.onLine={_,_ in lines+=1}
    link.onLost={_,_ in lost+=1}
    link.onArrival={_,_ in arrivals+=1}
    link.onBatchBegin={batches+=1}
    link.start()
    let central=CBCentralManager.latest!
    precondition(link.pinnedID==second)
    precondition(link.radioEligible(first) && link.radioEligible(second),"an enrolled Wand with its own key keeps its radio")
    precondition(!link.radioEligible(cable) && !link.radioEligible(unnamed),"a cable-only name or a key without a name opens no radio")
    precondition(!link.choose(cable) && !link.choose(unnamed),"a cable-only Wand needs its cable")

    let one=CBPeripheral(),two=CBPeripheral()
    link.centralManager(central,didDiscover:CBPeripheral(),advertisementData:advert(unnamed),rssi:0)
    link.centralManager(central,didDiscover:one,advertisementData:advert(first),rssi:0)
    precondition(central.connects==0,"another Wand's advertisement never becomes the selected connection")
    tick(link)
    precondition(central.connects==1 && link.standbyIDs.isEmpty,"an enrolled Wand seen nearby is connected quietly and unverified until it answers")
    link.centralManager(central,didDiscover:two,advertisementData:advert(second),rssi:0)
    precondition(central.connects==2)
    let twoTX=attach(link,central,two)
    say(link,two,twoTX,reply(second))
    precondition(link.active == .bluetooth && link.info?.id==second && ready==[second])

    let oneTX=attach(link,central,one)
    precondition(one.writes.count==1 && one.writes.last?.0==Data("\n?\n".utf8) && link.standbyIDs.isEmpty,
                 "a standby Wand is asked only who it is")
    let quiet=[arrivals,batches,lines]
    say(link,one,oneTX,reply(first))
    precondition(link.standbyIDs==[first],"its matching identity reply verifies a standby Wand")
    say(link,one,oneTX,telemetry)
    tick(link)
    precondition(quiet==[arrivals,batches,lines] && ready==[second] && link.info?.id==second && link.active == .bluetooth,
                 "standby bytes never reach the session, its timing or its input")
    precondition(one.writes.count==1,"a verified standby Wand gets no heartbeat or command")
    say(link,two,twoTX,telemetry)
    precondition(lines==1,"the selected Wand's own telemetry still arrives")

    link.centralManager(central,didDisconnectPeripheral:two,error:nil)
    precondition(lost==1 && link.active==nil && link.pinnedID==second && link.standbyIDs==[first],
                 "losing the selected Wand never moves input to a standby Wand")
    say(link,one,oneTX,reply(first));say(link,one,oneTX,telemetry)
    precondition(link.active==nil && ready==[second] && lines==1)

    let held=central.cancels
    precondition(link.choose(first) && link.pinnedID==first && link.standbyIDs.isEmpty && central.cancels==held+1,
                 "choosing a standby Wand releases it for a fresh selected connection")
    say(link,one,oneTX,reply(first))
    precondition(link.active==nil,"a released standby connection cannot start the session")
    tick(link)
    link.centralManager(central,didDiscover:one,advertisementData:advert(first),rssi:0)
    let oneAgain=attach(link,central,one)
    say(link,one,oneAgain,reply(first))
    precondition(link.active == .bluetooth && link.info?.id==first && !link.switching && ready==[second,first])

    var connects=central.connects
    tick(link)
    precondition(central.connects==connects+1,"the previous Wand is awaited where it was verified, without a new search")
    var twoStandby=attach(link,central,two)
    say(link,two,twoStandby,reply(second))
    precondition(link.standbyIDs==[second] && link.info?.id==first)

    let beforeUpdate=central.cancels
    precondition(link.prepareUpdate(package()) != nil && link.standbyIDs.isEmpty && central.cancels==beforeUpdate+1,
                 "an update has the radio to itself")
    link.finishUpdate()
    connects=central.connects
    tick(link)
    precondition(central.connects==connects+1)
    twoStandby=attach(link,central,two)
    say(link,two,twoStandby,reply(second))
    precondition(link.standbyIDs==[second])

    let beforeWrong=central.cancels
    say(link,two,twoStandby,reply(cable))
    precondition(link.standbyIDs.isEmpty && central.cancels==beforeWrong+1 && link.info?.id==first && link.active == .bluetooth,
                 "a standby link answering as another board is released")
    connects=central.connects
    tick(link)
    precondition(central.connects==connects,"and is not tried again from a place that proved wrong")

    // Cycling Bluetooth drops the ordinary retry timer. A fresh advertisement
    // at the rejected address must still not start another connection.
    central.state = .poweredOff
    link.centralManagerDidUpdateState(central)
    central.state = .poweredOn
    link.centralManagerDidUpdateState(central)
    tick(link)
    link.centralManager(central,didDiscover:two,advertisementData:advert(second),rssi:0)
    tick(link)
    precondition(central.connects==connects && link.standbyIDs.isEmpty)
    let genuine=CBPeripheral()
    link.centralManager(central,didDiscover:genuine,advertisementData:advert(second),rssi:0)
    tick(link)
    precondition(central.connects==connects+1,"reject the wrong place, not the enrolled Wand")
    let genuineTX=attach(link,central,genuine)
    say(link,genuine,genuineTX,reply(second))
    precondition(link.standbyIDs==[second] && link.active==nil && link.pinnedID==first)

    let (fixed,fixedCentral,_)=connectedLink()
    fixed.roster=roster;fixed.hasRadioKey={_ in true}
    fixed.centralManager(fixedCentral,didDiscover:CBPeripheral(),advertisementData:advert(second),rssi:0)
    tick(fixed)
    precondition(fixedCentral.connects==1 && fixed.standbyIDs.isEmpty && !fixed.radioEligible(cable) && !fixed.choose(second),
                 "a fixed override keeps one radio and one Wand")
    var discovery=WandSenseLink.Discovery()
    precondition(!discovery.poll(at:0,eligible:false))
    precondition(discovery.poll(at:1,eligible:true) && discovery.poll(at:3,eligible:true))
    precondition(!discovery.poll(at:4,eligible:true) && !discovery.poll(at:15,eligible:true))
    precondition(discovery.poll(at:16,eligible:true) && !discovery.poll(at:17,eligible:false))
    // Cold Receiver, selected Wand already live, then the other wakes.
    // Repeat reversed and after a restart with no remembered sightings.
    for bootID in [first,second,second,first] {
        let later=bootID==first ? second : first
        let live=WandSenseLink()
        var pair=WandSenseRoster(id:bootID)
        pair.names=[first:"First",second:"Second"]
        live.roster=pair;live.hasRadioKey={_ in true}
        var delivered=0
        live.onLine={_,_ in delivered+=1}
        live.start()
        let central=CBCentralManager.latest!
        let primary=CBPeripheral(),late=CBPeripheral()
        live.centralManager(central,didDiscover:primary,advertisementData:advert(bootID),rssi:0)
        let primaryTX=attach(live,central,primary)
        say(live,primary,primaryTX,reply(bootID))
        precondition(live.info?.id==bootID && central.connects==1)
        live.canChangeTransport={false}
        tick(live)
        live.centralManager(central,didDiscover:late,advertisementData:advert(later),rssi:0)
        tick(live)
        precondition(central.connects==1 && live.info?.id==bootID)
        live.canChangeTransport={true}
        tick(live)
        live.centralManager(central,didDiscover:late,advertisementData:advert(later),rssi:0)
        tick(live)
        precondition(central.connects==2,"discover a later wake while the other radio stays active")
        let lateTX=attach(live,central,late)
        say(live,late,lateTX,reply(later))
        precondition(live.standbyIDs==[later] && live.info?.id==bootID)
        say(live,late,lateTX,telemetry)
        precondition(delivered==0)
        say(live,primary,primaryTX,telemetry)
        precondition(delivered==1)
    }
    print("PASS: enrolled radios stand by verified and silent, a choice starts fresh, loss never moves input")
}
