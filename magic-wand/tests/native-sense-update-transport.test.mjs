import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Replace only the OS boundary in a disposable test copy. The production link
// and transfer methods themselves run against fake CoreBluetooth objects.
test('Sense update transport runs on fake Bluetooth without accessing hardware', {skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-update-transport-'));
 try {
  const source=(name)=>fileURLToPath(new URL(`../receiver/Sources/${name}`,import.meta.url));
  let link=readFileSync(source('WandSenseLink.swift'),'utf8').replace('import CoreBluetooth\n','');
  const start=link.indexOf('    private func openUSBIfPresent() {');
  assert(start>=0);let end=start+link.slice(start).indexOf('{')+1,depth=1;
  for(;end<link.length&&depth;end++){if(link[end]==='{')depth++;if(link[end]==='}')depth--;}
  assert.equal(depth,0);
  link=link.slice(0,start)+'    private func openUSBIfPresent() { TestHardware.usbPolls += 1 }'+link.slice(end);
  // Expose the existing parser only in this test copy to inject a late transport reply.
  link=link.replace('private func handle(', 'func handle(');
  const portsStart=link.indexOf('    static func sensePorts(');
  assert(portsStart>=0);let portsEnd=portsStart+link.slice(portsStart).indexOf('{')+1,portsDepth=1;
  for(;portsEnd<link.length&&portsDepth;portsEnd++){if(link[portsEnd]==='{')portsDepth++;if(link[portsEnd]==='}')portsDepth--;}
  link=link.slice(0,portsStart)+'    static func sensePorts(attach: ((String,UInt64) -> Void)? = nil) -> (running:[String],all:[String]) { (TestHardware.runningUSBPorts,TestHardware.allUSBPorts) }'+link.slice(portsEnd);
  link=link.replace('private func publishHardware(', 'func publishHardware(');
  // Preserve the fixture's explicit fake supervision clock while compiling the
  // real input owner used by delegate and preparation handoffs.
  link+='\nextension WandSenseLink { func attachUSBForTest(_ handle:Int32,identity:WandSenseInfo) {fd=handle;active = .usb;info=identity}\nfunc detachUSBForTest(){fd = -1;active=nil;info=nil}\nfunc pollWithTelemetryAgeForTest(_ age:Double){lastLineAt=now-age;poll()} }\n';
  link+=`
extension WandSenseLink {
 func attachFixtures(_ ids:[String],boot:Bool=false) {
   if boot {deciding=true}
   inventory=[:];inspected=[:];let paths=ids.indices.map{"fake-"+String($0)}
   for i in ids.indices {inventory[paths[i]]=UInt64(i);inspected[paths[i]]=(UInt64(i),ids[i])}
   discover(paths)
 }
 func expireSwitch(){restorePrevious()}
}
`;
  writeFileSync(join(dir,'WandSenseLink.swift'),link.replaceAll('WandRunLoop','TestRunLoop'));
  writeFileSync(join(dir,'WandSenseUpdate.swift'),readFileSync(source('WandSenseUpdate.swift'),'utf8').replace('import CoreBluetooth\n','').replaceAll('WandRunLoop','TestRunLoop'));
  writeFileSync(join(dir,'main.swift'),readFileSync(new URL('native-sense-update-transport-main.swift',import.meta.url)));
  const built=spawnSync('swiftc',['-O',source('WandRunLoop.swift'),source('WandSenseProtocol.swift'),source('WandStandbyInput.swift'),source('WandSenseSpeechButtons.swift'),source('WandActionPause.swift'),source('WandCalibration.swift'),join(dir,'WandSenseUpdate.swift'),join(dir,'WandSenseLink.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const ran=spawnSync(join(dir,'check'),[],{encoding:'utf8',timeout:30000});
  assert.equal(ran.status,0,ran.stderr+ran.stdout);
  assert.match(ran.stdout,/PASS: real updater\/link orchestration/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
