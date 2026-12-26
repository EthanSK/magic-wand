import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('passive observer ignores own movement and never delivers after stop',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-observer-'));
 const source=new URL('../receiver/Sources/WandPointerObservation.swift',import.meta.url).pathname;
 const text=readFileSync(source,'utf8');assert.match(text,/options:\.listenOnly/);assert.doesNotMatch(text,/\.post\(/);
 try{
  writeFileSync(join(dir,'main.swift'),`import Foundation
import CoreGraphics
var seen:[CGPoint]=[]
let listener=WandPointerObservation(ownerPID:99){seen.append($0.location)}
let event=CGEvent(mouseEventSource:nil,mouseType:.mouseMoved,mouseCursorPosition:CGPoint(x:12,y:34),mouseButton:.left)!
event.setIntegerValueField(.eventSourceUnixProcessID,value:99)
let inputs:[CGEventType]=[.mouseMoved,.leftMouseDown,.rightMouseDown,.otherMouseDown,.scrollWheel,.leftMouseDragged]
for type in inputs { listener.receive(type,event) }
RunLoop.main.run(until:Date().addingTimeInterval(0.02));precondition(seen.isEmpty)
event.setIntegerValueField(.eventSourceUnixProcessID,value:0)
listener.receive(.keyDown,event)
for type in inputs { listener.receive(type,event) }
RunLoop.main.run(until:Date().addingTimeInterval(0.02));precondition(seen==Array(repeating:CGPoint(x:12,y:34),count:inputs.count))
seen.removeAll()
listener.receive(.mouseMoved,event);listener.stop()
RunLoop.main.run(until:Date().addingTimeInterval(0.02));precondition(seen.isEmpty)
listener.receive(.mouseMoved,event)
RunLoop.main.run(until:Date().addingTimeInterval(0.02));precondition(seen.isEmpty)
print("PASS")`);
  const built=spawnSync('swiftc',[new URL('../receiver/Sources/WandRunLoop.swift',import.meta.url).pathname,source,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8',timeout:10000});assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
