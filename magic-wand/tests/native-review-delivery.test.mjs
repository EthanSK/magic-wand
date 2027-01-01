import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createConnection} from 'node:net';
import {randomUUID} from 'node:crypto';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';

// Only the disposable Node parent can receive input. No URLs are opened.
const fixture = String.raw`
import Foundation
import Darwin

let selected = CommandLine.arguments[1]
if selected == "hosts" {
    let peers = WandReviewDelivery.streamHosts(getppid(), directory: URL(fileURLWithPath:CommandLine.arguments[2]))
    print(peers.count)
    exit(0)
}
let gesture = WandReviewGesture()
let done = DispatchSemaphore(value: 0)
let mode = selected == "files" ? "files" : "changes"
let peer = getppid()
let link = WandReviewDelivery(hosts: { _ in selected == "legacy" ? [] : [selected == "wrong" ? getpid() : peer] },
    stillActive: { $0 == peer }, failed: { _, reason, _ in print("blocked", reason); fflush(stdout); done.signal() })
func send(_ messages: [WandReviewGesture.Request], focus: Bool = true) {
    link.submit(messages, app: focus ? peer : 0) { url, result in
        print(url.absoluteString); fflush(stdout); result(selected != "refused")
        if url.path.hasSuffix("/finish") { done.signal() }
    }
}
gesture.beginDetents(mode: mode, now: 0)
send(gesture.detents(1, now: 0))
if selected == "lost" || selected == "wrong" || selected == "refused" || selected == "timeout" {
    // Wait for the transport to signal an abandoned selection.
} else if selected == "inactive" {
    send(gesture.detents(1, now: 0.01), focus: false)
    send(gesture.endDetents(commit: true))
} else {
    // Actual touch pause: a live NAV stream renews the hold but adds no steps.
    for t in 1...3 {
        send(gesture.detents(0, now: Double(t)))
        send(gesture.tick(now: Double(t)))
    }
    for i in 0..<15 { send(gesture.detents(i%2 == 0 ? 10 : -10, now: 3.1)) }
    send(gesture.changeMode(mode == "files" ? "changes" : "files", now: 3.2))
    send(gesture.endDetents(commit: true))
}
if selected == "files" || selected == "changes" {
    precondition(readLine() == "received")
    precondition(done.wait(timeout: .now() + 0.05) == .timedOut)
} else {
    precondition(done.wait(timeout: .now() + 4) == .success)
}
link.interrupt()
`;

test('one ordered review stream through touch, fast changes, release and link failure', {skip:process.platform!=='darwin'}, async () => {
  const dir = mkdtempSync(join(tmpdir(),'review-delivery-'));
  try {
    const main = join(dir,'main.swift'), bin = join(dir,'check');
    writeFileSync(main,fixture);
    const sources = ['WandPointerControl','WandReviewDelivery'].map(name=>new URL('../receiver/Sources/'+name+'.swift',import.meta.url).pathname);
    const built = spawnSync('swiftc',[...sources,main,'-o',bin],{encoding:'utf8'});
    assert.equal(built.status,0,built.stderr);
    // Use the live identities of the two processes in this disposable test.
    const held=spawn('/bin/cat',[],{stdio:['pipe','ignore','ignore']});
    try {
      const started=pid=>execFileSync('/bin/ps',['-p',String(pid),'-o','lstart='],{
        encoding:'utf8',env:{...process.env,TZ:'UTC',LC_ALL:'C'}
      }).trim().replace(/\s+/g,' ');
      const hosts=()=>Number(execFileSync(bin,['hosts',dir],{encoding:'utf8'}));
      const receipt={schemaVersion:1,hostPid:held.pid,codePid:process.pid,hostStartTime:started(held.pid),
        codeStartTime:started(process.pid),capabilities:['wand-review-stream-v2']};
      const write=changes=>{
        const activationId=randomUUID();
        writeFileSync(join(dir,held.pid+'-'+activationId+'.json'),JSON.stringify({...receipt,activationId,...changes}),{mode:0o600});
      };
      write({hostStartTime:'stale'});
      assert.equal(hosts(),0);
      write({});
      assert.equal(hosts(),1);
      write({capabilities:[]});
      assert.equal(hosts(),0,'mixed running versions use the old links');
    } finally { held.stdin.end(); }
    for(const mode of ['changes','files','legacy','inactive','lost','wrong','refused','timeout']) {
      const child = spawn(bin,[mode], {timeout:8000});
      const exit = once(child,'exit');
      const lines = createInterface({input:child.stdout});
      const packets = [], failures = [];
      let err='', opens=0;
      child.stderr.on('data',chunk=>err+=chunk);
      for await (const output of lines) {
        if(output.startsWith('blocked')) { failures.push(output); continue; }
        const url = new URL(output);
        if(mode==='legacy'){ packets.push(url); continue; }
        assert.equal(url.pathname,'/wand-review/connect');
        assert.equal(url.searchParams.get('version'),'2');
        opens++;
        if(['inactive','refused','timeout'].includes(mode)) continue;
        const id=url.searchParams.get('id');
        const socket=createConnection('/tmp/wand-review-'+process.getuid()+'/'+id+'.sock');
        if(mode==='wrong'||mode==='lost'){
          socket.on('error',()=>{});
          socket.once('connect',()=>socket.destroy());
          continue;
        }
        const reader = createInterface({input:socket});
        for await (const line of reader) {
          const frame = new URL(line, url);
          assert.equal(frame.searchParams.get('id'),id);
          packets.push(frame);
          socket.write('+');
        }
        child.stdin.end('received\n');
      }
      const [code,signal]=await exit;
      assert.equal(code,0,mode+' '+signal+' '+err);
      assert.equal(opens,mode==='legacy'?0:1);
      if(['changes','files','legacy'].includes(mode)){
        assert.deepEqual(failures,[]);
        assert.equal(packets.length,157);
        assert.deepEqual(packets.map(p=>Number(p.searchParams.get('seq'))),Array.from({length:157},(_,i)=>i+1));
        assert.deepEqual(packets.slice(0,5).map(p=>p.pathname.split('/').pop()),['begin','step','heartbeat','heartbeat','heartbeat']);
        assert.equal(packets[15].searchParams.get('direction'),'previous');
        assert.equal(packets.at(-2).pathname,'/wand-review/mode');
        assert.equal(packets.at(-1).pathname,'/wand-review/finish');
      } else {
        assert.equal(failures.length,1,mode);
        assert.equal(packets.length,0);
      }
    }
  } finally { rmSync(dir,{force:true,recursive:true}); }
});
