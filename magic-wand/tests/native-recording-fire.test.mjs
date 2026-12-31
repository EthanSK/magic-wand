// Agent Flow's switch for the recording fire. No Wand, window or real notification is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

const source = name => new URL('../receiver/Sources/' + name, import.meta.url);

test('the fire follows Agent Flow, repairs a lost message and goes out when Agent Flow ends', {skip: process.platform !== 'darwin'}, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wand-recording-fire-'));
  try {
    writeFileSync(join(dir, 'main.swift'), `import Foundation
let center = NotificationCenter()
var clock = 100.0, known: Set<pid_t> = [41, 42], sent: [[AnyHashable: Any]] = [], changes = 0
var watched: [pid_t: () -> Void] = [:], released: [pid_t] = [], endsAtOnce = false
let fire = WandRecordingFire(center: center,
    send: { note in
        precondition(note.name == WandRecordingFire.reply && note.object == nil)
        // The whole message. Nothing about the recording, the Wand or this Mac goes with it.
        precondition(Set(note.userInfo!.keys) == ["version", "pid", "status", "asks"])
        precondition(note.userInfo!["version"] as? Int == 1 && note.userInfo!["pid"] as? Int == Int(getpid()))
        sent.append(note.userInfo!)
    },
    isAgentFlow: { known.contains($0) },
    watch: { pid, ended in
        watched[pid] = ended
        if endsAtOnce { ended() }
        return { released.append(pid); watched[pid] = nil }
    },
    now: { clock })
fire.onChange = { changes += 1 }
func tell(_ enabled: Any, _ capturing: Any, pid: Any = 41, version: Any = 1, asks: Any = false) {
    center.post(name: WandRecordingFire.request, object: nil,
                userInfo: ["version": version, "pid": pid, "enabled": enabled, "capturing": capturing, "asks": asks])
}
func last(_ status: String, _ asks: Bool) -> Bool {
    sent.last?["status"] as? String == status && sent.last?["asks"] as? Bool == asks
}

// Nothing is heard before the start, and the start asks once.
tell(true, true)
precondition(!fire.enabled && changes == 0 && sent.isEmpty)
fire.start(status: .ready); fire.start(status: .ready)
precondition(sent.count == 1 && last("ready", true))

// While the switch is off, nothing is watched and nothing more is sent.
tell(false, false); tell(false, true)
fire.refresh(recording: true); fire.report(.paused); fire.report(.ready)
precondition(!fire.enabled && !fire.capturing && changes == 0 && sent.count == 1 && watched.isEmpty)

// Only a complete message from Agent Flow counts.
tell(true, true, pid: 7); tell(true, true, version: 2); tell(true, true, version: true)
tell(1, true); tell(true, 1); tell("true", true); tell(true, true, pid: "41"); tell(true, true, pid: 41.5)
tell(true, true, pid: true); tell(true, true, pid: 0); tell(true, true, pid: Double.nan); tell(true, true, asks: 0)
center.post(name: WandRecordingFire.request, object: nil)
center.post(name: WandRecordingFire.request, object: nil, userInfo: ["version": 1, "pid": 41, "enabled": true])
precondition(!fire.enabled && changes == 0 && sent.count == 1)

// The microphone starts, pauses, carries on and stops. A repeat changes nothing.
tell(true, false); precondition(fire.enabled && !fire.burning && changes == 1)
tell(true, true); tell(true, true); precondition(fire.burning && changes == 2)
tell(true, false); precondition(!fire.burning && changes == 3)
tell(true, true); precondition(fire.burning && changes == 4)
precondition(watched.count == 1 && released.isEmpty, "one watch for one process")

// A question gets one answer, which asks nothing back, so two apps can't talk in circles.
let asked = sent.count
tell(true, true, asks: true); precondition(sent.count == asked + 1 && last("ready", false))
tell(true, true); precondition(sent.count == asked + 1)

// A changed setting is told once.
fire.report(.ready); precondition(sent.count == asked + 1)
fire.report(.trailOff); fire.report(.trailOff); precondition(sent.count == asked + 2 && last("trailOff", false))
fire.report(.fireOff); precondition(last("fireOff", false))
fire.report(.ready); precondition(last("ready", false))

// During a recording, the five-second check asks again. One lost answer is allowed.
var before = sent.count
clock += 5; fire.refresh(recording: true); precondition(sent.count == before + 1 && last("ready", true) && fire.burning)
clock += 5; fire.refresh(recording: false); precondition(sent.count == before + 2 && fire.burning)
clock += 5; fire.refresh(recording: false); precondition(!fire.burning && fire.enabled && changes == 5, "a stop was lost")
tell(true, true); precondition(fire.burning && changes == 6, "a late answer lights it again")
tell(true, false); precondition(changes == 7)
before = sent.count
clock += 60; fire.refresh(recording: false); precondition(sent.count == before, "no messages while nobody records")
fire.refresh(recording: true); precondition(sent.count == before + 1, "a start was lost")
tell(true, true); precondition(fire.burning)

// Agent Flow updates. The old process ending can't put out the new one's fire.
let old = watched[41]!
tell(true, true, pid: 42); precondition(released == [41] && watched.count == 1 && fire.burning)
old(); precondition(fire.burning)
let count = changes
watched[42]!(); precondition(!fire.enabled && !fire.capturing && changes == count + 1, "a quit or crash")

// It can end while the watch is being set up.
endsAtOnce = true
tell(true, true, pid: 41); precondition(!fire.enabled && !fire.burning && watched.isEmpty)
endsAtOnce = false

// Turning the switch off, and quitting the Receiver, both let go of the process.
tell(true, true); precondition(fire.burning)
tell(false, false); precondition(!fire.enabled && watched.isEmpty)
tell(true, true); fire.stop(); precondition(!fire.enabled && !fire.burning && watched.isEmpty)
before = sent.count
tell(true, true, asks: true); precondition(!fire.enabled && sent.count == before)

// The real watch, on a real process.
let child = Process()
child.executableURL = URL(fileURLWithPath: "/bin/sleep"); child.arguments = ["30"]
try child.run()
var ended = 0
let cancel = WandRecordingFire.watchExit(child.processIdentifier) { ended += 1 }
RunLoop.main.run(until: Date().addingTimeInterval(0.05)); precondition(ended == 0)
child.terminate()
let limit = Date().addingTimeInterval(5)
while ended == 0 && Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
precondition(ended == 1)
cancel()
print("PASS")
`);
    const built = spawnSync('swiftc', [source('WandRunLoop.swift').pathname, source('WandRecordingFire.swift').pathname,
      join(dir, 'main.swift'), '-o', join(dir, 'check')], {encoding: 'utf8'});
    assert.equal(built.status, 0, built.stderr);
    const result = spawnSync(join(dir, 'check'), [], {encoding: 'utf8', timeout: 20000});
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /PASS/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('the opt-in stays apart from the Wand, its lights and other apps', () => {
  const main = readFileSync(source('main.swift'), 'utf8'), fire = readFileSync(source('WandRecordingFire.swift'), 'utf8');
  const between = (from, to) => {
    const start = main.indexOf(from), end = main.indexOf(to, start);
    assert.ok(start >= 0 && end > start, from);
    return main.slice(start, end);
  };
  // A Wand is not required, and the switch never lets a Wand skip its own checks.
  const desktop = between('private var desktopFire: Bool {', '/// What Agent Flow');
  assert.match(desktop, /recordingFire\.burning/);
  assert.match(desktop, /!actionPause\.paused && !screenshotActive && !screenshot\.ownsPointer/);
  assert.doesNotMatch(desktop, /isSense|ready|deskSleep|restoring/);
  assert.match(between('private var trailAllowed: Bool {', '}'), /isSense && ready && !restoring && !actionPause\.paused/);
  assert.doesNotMatch(between('private var trailAllowed: Bool {', '}'), /recordingFire/);
  // With the switch off, the fire reads the same recording state as before.
  const mode = between('var liveTrailMode:', 'private func refreshTrailPresence');
  assert.match(mode, /recordingFire\.enabled \? recordingFire\.capturing : recording\.isRecording/);
  assert.match(main, /let real = liveTrailMode\s+let lit = look\.map \{ \$0 == \.fire \} \?\? real\.recording/);
  assert.match(main, /recording:lit,/);
  assert.match(main, /previewing:look != nil/);
  // The light, the dashboard and the update rules keep the older one.
  assert.match(main, /"recording":recording\.isRecording/);
  // It stops with the Receiver, and it has no timer, window, event tap or input of its own.
  assert.match(between('    func stop() {', 'exitReceiver()'), /recordingFire\.stop\(\)/);
  assert.doesNotMatch(fire, /Timer|CGEvent|NSEvent|NSPanel|URLSession|AXUI/);
});
