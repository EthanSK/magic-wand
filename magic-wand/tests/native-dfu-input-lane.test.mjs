// Real DFU state/timer on the input owner, fake Bluetooth only. — GPT-6.1 Sol
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

test('DFU peripheral callbacks and their real deadline run on input while main is blocked',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-dfu-input-'));
 try {
  const source=n=>fileURLToPath(new URL('../receiver/Sources/'+n,import.meta.url));
  const fixture=readFileSync(new URL('native-sense-update-transport-main.swift',import.meta.url),'utf8');
  writeFileSync(join(dir,'Bluetooth.swift'),fixture.slice(0,fixture.indexOf('enum TestRunLoop')));
  const code=readFileSync(source('WandSenseUpdate.swift'),'utf8').replace('import CoreBluetooth\n','');
  // The test shortens only the already-created real timer's deadline. It does
  // not replace timer creation/scheduling or call Timer.fire().
  writeFileSync(join(dir,'WandSenseUpdate.swift'),code+'\nextension WandSenseDFUTransfer { func shortenDeadlineForTest() { timer?.fireDate=Date().addingTimeInterval(0.02) } }\n');
  const packageStart=fixture.indexOf('func package()'),packageEnd=fixture.indexOf('\nfunc ',packageStart+5);
  assert(packageStart>=0&&packageEnd>packageStart);
  writeFileSync(join(dir,'main.swift'),'import Foundation\n'+fixture.slice(packageStart,packageEnd)+String.raw`
let lane=WandInputLane.shared
lane.start()
let done=DispatchSemaphore(value:0)
let central=CBCentralManager(delegate:nil,queue:lane.bluetoothCallbacks),peripheral=CBPeripheral()
central.known=[peripheral]
let control=CBCharacteristic(WandSenseLegacyDFU.control),packet=CBCharacteristic(WandSenseLegacyDFU.packet)
let service=CBService(WandSenseLegacyDFU.service,[control,packet]);peripheral.services=[service]
let transfer=lane.sync {WandSenseDFUTransfer(central:central,peripheralID:peripheral.identifier,package:package())}
var started=false
lane.sync {
 transfer.onStarted={
  precondition(lane.isCurrent && !Thread.isMainThread)
  started=true;transfer.shortenDeadlineForTest()
 }
 transfer.onFinish={error in
  precondition(lane.isCurrent && !Thread.isMainThread && started)
  precondition(error=="the transfer took too long",error ?? "no error")
  done.signal()
 }
 transfer.start();transfer.didConnect(peripheral)
}
lane.bluetoothCallbacks.async {
 transfer.peripheral(peripheral,didDiscoverServices:nil)
 transfer.peripheral(peripheral,didDiscoverCharacteristicsFor:service,error:nil)
 transfer.peripheral(peripheral,didUpdateNotificationStateFor:control,error:nil)
 transfer.peripheral(peripheral,didWriteValueFor:control,error:nil)
 transfer.peripheralIsReady(toSendWriteWithoutResponse:peripheral)
}
precondition(done.wait(timeout:.now()+3) == .success,"DFU deadline must run without main or a GCD run loop")
print("PASS: real DFU callbacks and timeout use the input owner")
`);
  const binary=join(dir,'check');
  const build=spawnSync('swiftc',['-O',...['WandRunLoop.swift','WandSenseProtocol.swift','WandCalibration.swift'].map(source),join(dir,'WandSenseUpdate.swift'),join(dir,'Bluetooth.swift'),join(dir,'main.swift'),'-o',binary],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8',timeout:15000});assert.equal(run.status,0,JSON.stringify({stdout:run.stdout,stderr:run.stderr,signal:run.signal,error:run.error}));assert.match(run.stdout,/PASS/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
