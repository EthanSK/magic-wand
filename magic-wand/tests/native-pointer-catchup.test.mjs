import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('late transport movement has one net endpoint; fresh input never waits',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-pointer-catchup-'));
 const code=`import Foundation
import CoreGraphics
var c=WandPointerCatchup()
let a=CGPoint(x:100,y:100),b=CGPoint(x:110,y:100),d=CGPoint(x:115,y:104)
precondition(!c.accepts(sampleTime:0,now:1),"no combining outside a transport delivery")
c.begin()
precondition(!c.accepts(sampleTime:0.99,now:1),"fresh input remains immediate")
precondition(!c.accepts(sampleTime:nil,now:1),"an unknown clock is not evidence of lag")
precondition(!c.accepts(sampleTime:2,now:1),"future timestamps are not overdue")
precondition(c.accepts(sampleTime:0.9,now:1))
c.append(from:a,target:b,buttons:0);c.append(from:b,target:d,buttons:0)
let move=c.take()!
precondition(move.from==a && move.target==d && move.count==2 && !c.pending)
// Net zero doesn't cause an excursion and there is no history to replay.
c.append(from:a,target:b,buttons:0);c.append(from:b,target:a,buttons:0)
precondition(c.take()!.target==a)
// Button boundaries flush externally; the next held segment retains drag state.
c.append(from:a,target:b,buttons:1)
precondition(c.take()!.buttons==1)
// Existing input-delivery nesting cannot flush an outer delivery early.
c.begin();precondition(!c.end());precondition(c.end())
c.begin();c.append(from:a,target:b,buttons:0);c.cancel()
precondition(!c.pending && c.targetPoint==nil,"touch/HUD/reset cancellation drops unposted motion")
precondition(c.end())
var play=WandPointerPlayback()
precondition(play.enqueue(from:a,to:b,sample:1,now:1,buttons:0)==[b])
precondition(play.enqueue(from:b,to:a,sample:nil,now:1,buttons:0)==[a])
precondition(play.enqueue(from:a,to:b,sample:2,now:3,buttons:0)==[b])
precondition(play.enqueue(from:b,to:d,sample:2.008,now:3,buttons:0).isEmpty)
precondition(play.enqueue(from:d,to:a,sample:2.016,now:3,buttons:0).isEmpty)
precondition(play.take(at:3.003).isEmpty && play.take(at:3.005)==[d])
precondition(play.take(at:3.01)==[a] && !play.pending)
play.cancel()
var received=[CGPoint](),expected=[CGPoint]()
for i in 0..<1000 {
 let to=i%2==1 ? a:b
 expected.append(to)
 received+=play.enqueue(from:to==a ? b:a,to:to,sample:Double(i)*0.005,now:10,buttons:1)
 precondition((play.nextDue ?? 10)<=10.05)
}
received+=play.take(at:10.051)
precondition(received==expected && !play.pending)
print("PASS: bounded net catch-up, fresh/unknown/future clocks, drag, reversal and cancellation")
`;
 try {
  writeFileSync(join(dir,'main.swift'),code);
  const source=new URL('../receiver/Sources/WandPointerCatchup.swift',import.meta.url).pathname;
  const built=spawnSync('swiftc',['-Onone',source,join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);
  assert.match(run.stdout,/PASS/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
