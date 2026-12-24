// The Sense runs the canonical Puck program on the Mac: same base, bridge and
// power policy, fed by real Sense pins and readings. Simulated clock; no hardware.
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), crypto = require("node:crypto");
const { read } = require("./harness.cjs");

const voicePulse = JSON.parse(read("wand.json")).senseLightFeedback.voicePulse;
const voicePeak = Math.round(voicePulse.peakPercent * 255 / 100) / 255;

function createSense({ zero, options } = {}) {
  let now = 100, next = 0;
  const timers = new Map(), lines = [], lights = [], imu = [], logs = [];
  let sleeps = 0, api;
  const native = {
    now: () => now,
    schedule: (id, ms, repeat) => timers.set(id, { at: now + ms / 1000, every: repeat ? ms / 1000 : 0 }),
    cancel: (id) => timers.delete(id),
    text: (t) => lines.push(t), light: (r, g, b) => lights.push([r, g, b]), imu: (m) => imu.push(m),
    sleep: () => sleeps++, log: (t) => logs.push(t),
  };
  const ctx = vm.createContext({ __native: native });
  vm.runInContext(read("docs/sim/espruino.js"), ctx);
  vm.runInContext(read("device/sense/wand-sense-host.js"), ctx);
  api = vm.runInContext("WandSenseHost.create(globalThis, __native)", ctx);
  const bridge = read("device/generated/wand-mode-bridge.compact.js");
  const runtime = read("device/generated/wand-runtime-version.txt").trim();
  const revision = crypto.createHash("sha256").update(bridge).digest("hex");
  const ok = api.boot(read("device/wand-mouse-prototype.js"), bridge, read("device/generated/wand-power-policy.compact.js"), zero || "", runtime, revision, options);
  function advance(seconds) {
    const end = now + seconds;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end + 1e-9).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, t] = due; now = t.at;
      if (t.every) t.at += t.every; else timers.delete(id);
      api.fire(id);
    }
    now = end;
  }
  // One frame every 1/104 s, as the Sense firmware streams it.
  function frames(count, mask, gyro = [0, 0, 0], acc = [0, 0, 8192]) {
    for (let i = 0; i < count; i++) { advance(1 / 104); api.deliver(now, mask, acc, gyro); }
  }
  return { api, ctx, ok, lines, lights, imu, logs, runtime, revision, advance, frames, timers, get sleeps() { return sleeps; }, get now() { return now; } };
}

test("boots the complete canonical program and passes the receiver's own handshake", () => {
  const s = createSense({ zero: '{"x":10,"y":-20,"z":5}' });
  assert.equal(s.ok, true, s.logs.join("\n"));
  assert.deepEqual(s.logs, []);
  assert.equal(s.ctx.wandMotionReady, true);
  assert.equal(s.ctx.CONFIG.ySign, 1, "Sense vertical direction matches the verified mounting");
  assert.equal(s.ctx.WAND_POWER_POLICY_VERSION, 4);
  assert.equal(s.ctx.WAND_BRIDGE_REVISION, s.revision);
  assert.deepEqual(JSON.parse(JSON.stringify(s.ctx.bias)), { x: 10, y: -20, z: 5 }, "per-device zero restored before connect");
  // Only the connect handler's ordinary state lines, as after a real Puck connection; never a ready marker.
  assert(s.lines.every((l) => /^(@FOLLOW |WAND_LIGHT_STATE )/.test(l)), s.lines.join("\n"));
  // Exactly the receiver's handshake text, through the console accumulator.
  s.api.repl("\u0003\u0003\n\u0010global.WAND_UPDATING=true;if(typeof loadingLight==='function')loadingLight();");
  s.api.repl(`if(global.WAND_RUNTIME_VERSION==="${s.runtime}"){if(!global.wandBridgeOriginalSend)global.wandBridgeOriginalSend=mouse.send;mouse.send=function(x,y,b,cb){Bluetooth.println("@WAND "+x+","+y+","+b);if(cb)cb();};if(!connected)onConnect();print("WAND_BRIDGE_READY");}else print("WAND_NEEDS_CONFIG");`);
  assert(s.lines.includes("WAND_BRIDGE_READY"));
  s.api.repl(`E.setFlags({pretokenise:1});global.wandDoubleClickSeconds=0.3;if(global.WAND_BRIDGE_REVISION==='${s.revision}'&&global.wandMotionReady!==false)print('WAND_MODE_ROUTING_READY');else print('WAND_PATCH_NEEDED');`);
  assert(s.lines.includes("WAND_MODE_ROUTING_READY"));
  s.api.repl("if(global.WAND_POWER_POLICY_VERSION===4&&typeof global.wandEnterDeepStandby==='function'&&global.wandPowerWatches&&global.wandPowerWatches.length===3)print('WAND_POWER_POLICY_READY');else print('WAND_POWER_POLICY_NEEDED');");
  assert(s.lines.includes("WAND_POWER_POLICY_READY"));
  s.api.repl("global.wandShot=0;global.wandRawPointer=true;global.wandRawBias=undefined;global.wandRawActive=false;global.WAND_UPDATING=false;setHUDOpen(false);updateLights();");
  assert.deepEqual(s.lights.at(-1), [0, 0, 0], "idle is dark");
});

test("native held scrolling receives the initial stroke before the hold deadline", () => {
  for (const hostScroll of [false, true]) {
    const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
    s.api.repl(`setMouseFollow(true);global.wandHostHeldScroll=${hostScroll};`);
    s.frames(35, 0);
    s.lines.length = 0;
    s.frames(20, 1, [0, 0, 4000]); // initial 192 ms stroke, before the 220 ms hold timer
    const raw = s.lines.filter(l => l.startsWith("@RAW "));
    assert.equal(raw.length > 0, hostScroll, "only native V2/V3 needs early held samples");
    assert.equal(s.ctx.moveGestureMode, "pointer", "no early gesture classification");
    assert(!s.lines.some(l => /^@WAND .*,1$/.test(l)), "early motion never emits a click");
  }
});

test("multi-line console input runs only when complete", () => {
  const s = createSense();
  s.api.repl("global.wandTestValue=(function(){");
  assert.equal(s.ctx.wandTestValue, undefined);
  s.api.repl("return 7;");
  s.api.repl("})();");
  assert.equal(s.ctx.wandTestValue, 7);
  s.api.repl("global.wandTestValue=(function(){\u0003");
  s.api.repl("global.wandTestValue=8;");
  assert.equal(s.ctx.wandTestValue, 8, "Ctrl-C discards partial input");
});

test("Sense buttons drive the canonical lanes and motion uses the real reading time", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;updateLights();");
  s.frames(3, 0);
  s.lines.length = 0;
  s.frames(1, 1); // The mouse button down
  assert(s.lines.includes("@BOTTOM 1"));
  assert.equal(s.ctx.moveLatched, false, "down warms sensing without enabling follow");
  assert(!s.lines.includes("@FOLLOW 1"), "entry waits for the physical release frame");
  assert.equal(s.imu.at(-1), 2, "gyro requested at the accepted 104 Hz");
  s.frames(2, 1);
  s.frames(1, 0); // short tap: follow latches without a click
  assert(s.lines.includes("@BOTTOM 0"));
  assert.equal(s.ctx.moveLatched, true);
  assert(!s.lines.some((l) => /^@WAND .*,1$/.test(l)), "tap never clicks");
  s.lines.length = 0;
  s.advance(0.2);
  s.frames(20, 0, [0, 0, -134 * 30]);
  const raw = s.lines.filter((l) => l.startsWith("@RAW "));
  assert(raw.length >= 15, s.lines.join("\n"));
  const dt = raw.slice(2).map((l) => Number(l.slice(5).split(",")[0]));
  assert(dt.every((v) => Math.abs(v - 9615) < 50), "dt comes from reading times: " + dt.join(","));
  assert(s.lines.some((l) => l.startsWith("@ZERO ")));
  // The HUD button and the speech button reach their own lanes.
  s.lines.length = 0;
  s.frames(12, 2); s.frames(1, 0);
  assert(s.lines.includes("@MIDDLE 1") && s.lines.includes("@MIDDLE 0"));
  s.frames(1, 4); s.frames(1, 0);
  assert(s.lines.includes("@STT 1") && s.lines.includes("@STT 0"));
});

test("desk accelerometer sensing uses real gravity at the requested low rate", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(false);");
  s.advance(1.2);
  assert.equal(s.imu.at(-1), 1, "accelerometer-only desk sensing");
  s.lines.length = 0;
  for (let i = 0; i < 30; i++) { s.advance(0.08); s.api.deliver(s.now, 0, [100, -200, 8100], null); }
  const imu = s.lines.filter((l) => l.startsWith("@IMU "));
  assert(imu.length >= 3 && imu.length <= 5, imu.join("\n"));
  assert(imu[0].startsWith("@IMU 100,-200,8100,0,0,0,0"), imu[0]);
});

test("all three buttons start the canonical warning, then ask the firmware for button-wake sleep", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;updateLights();");
  s.frames(1, 1); s.frames(1, 3); s.frames(1, 7);
  s.advance(0.05);
  assert.deepEqual(s.lights.at(-1), [1, 1, 1], "first flash");
  s.advance(0.4);
  assert.equal(s.sleeps, 1);
  assert(s.lines.includes("WAND_POWER_STANDBY_ENTERED"));
  const before = s.lines.length;
  s.frames(1, 0);
  assert(!s.lines.slice(before).some((l) => /^@(STT|MIDDLE|BOTTOM|WAND)/.test(l)), "the chord release fires no action");
});

test("Sense mode lights brighten only for their own held button, preserving priority and warnings", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(true);");
  assert.deepEqual(s.lights.at(-1), [0, 0, .35], "mouse follow stays visible while released");
  s.frames(35, 1);
  assert.deepEqual(s.lights.at(-1), [0, 0, 1], "mouse button brightens blue");
  s.frames(1, 0);
  assert.deepEqual(s.lights.at(-1), [0, 0, .35], "quiet release restores dim blue");

  s.api.repl("setHUDOpen(true);");
  assert.deepEqual(s.lights.at(-1), [0, .35, 0], "open HUD stays dim green");
  s.frames(1, 1);
  assert.deepEqual(s.lights.at(-1), [0, .35, 0], "mouse button does not brighten a HUD-owned light");
  s.frames(1, 0); s.frames(1, 2);
  assert.deepEqual(s.lights.at(-1), [0, 1, 0], "HUD button brightens green");
  s.frames(1, 0);
  assert.deepEqual(s.lights.at(-1), [0, .35, 0]);

  s.api.repl("setHUDOpen(false);setMouseFollow(false);setWandRecording(true);");
  assert.deepEqual(s.lights.at(-1), [voicePeak, 0, 0]);
  s.frames(1, 1); s.frames(1, 0); s.frames(1, 4);
  assert.deepEqual(s.lights.at(-1), [voicePeak, 0, 0], "presses cannot override the voice brightness");
  s.frames(1, 0);
  assert.deepEqual(s.lights.at(-1), [voicePeak, 0, 0]);
  s.api.repl("setWandRecording(false);global.wandAppMode=true;global.wandReviewFiles=true;updateLights();");
  assert.deepEqual(s.lights.at(-1), [.35, 0, .35], "review keeps its magenta hue while released");
  s.frames(1, 1); assert.deepEqual(s.lights.at(-1), [.35, 0, .35]);
  s.frames(1, 0); s.frames(1, 2); assert.deepEqual(s.lights.at(-1), [1, 0, 1]);
  s.frames(1, 0);
  s.api.repl("global.wandAppMode=false;global.wandCircleScrolling=true;updateLights();");
  assert.deepEqual(s.lights.at(-1), [0, .35, .35], "scroll keeps its cyan hue while released");
  s.frames(1, 1); assert.deepEqual(s.lights.at(-1), [0, 1, 1]);
  s.frames(1, 0);
  s.api.repl("global.wandCircleScrolling=false;");

  s.api.repl("setWandRecording(false);setHUDOpen(true);global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1), [.45, .45, .45], "loading owns its original pulse levels");
  s.api.repl("global.WAND_UPDATING=false;updateLights();global.wandEnterDeepStandby();");
  assert.deepEqual(s.lights.at(-1), [1, 1, 1], "sleep warning remains full white even over a dim HUD mode");
  s.advance(.5);
  assert.deepEqual(s.lights.at(-1), [0, 0, 0], "sleep remains dark");
});

test("the explicit LED-only demo is bounded, cancels for input or priority states, and restores status", () => {
  const make = () => {
    const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
    s.api.repl("global.WAND_UPDATING=false;setHUDOpen(true);");
    return s;
  };
  const s = make(), before = s.lines.length;
  assert.equal(s.api.lightDemo(true), true);
  assert.equal(s.api.lightDemo(true), false, "a second request cannot extend the demonstration");
  assert.deepEqual(s.lights.at(-1), [1, 0, 0]);
  s.advance(1.1); assert.deepEqual(s.lights.at(-1), [0, 1, 0]);
  s.advance(1); assert.deepEqual(s.lights.at(-1), [0, 0, 1]);
  s.advance(1.5);
  assert(s.lights.at(-1).every(v => v > .15 && v < 1), "white ramp demonstrates real fractional output");
  s.advance(4.5);
  assert.deepEqual(s.lights.at(-1), [0, .35, 0], "the current canonical HUD light is restored");
  assert(s.logs.includes("LIGHT_DEMO_FINISHED"));
  assert(s.ctx.hudOpen && !s.ctx.moveLatched);
  assert(!s.lines.slice(before).some(l => /^@(STT|MIDDLE|BOTTOM|WAND)/.test(l)), "light proof never emits controls");

  for (const change of ["setWandRecording(true);", "global.WAND_UPDATING=true;loadingLight();", "global.wandEnterDeepStandby();"]) {
    const t = make(); assert(t.api.lightDemo(true));
    t.api.repl(change); t.advance(.06);
    assert(t.logs.includes("LIGHT_DEMO_CANCELLED"), change);
    if (change.includes("UPDATING")) assert(!t.api.lightDemo(true), "updates cannot start a new demo");
    t.api.lightDemo(false);
  }
  const pressed = make(); assert(pressed.api.lightDemo(true)); pressed.frames(1, 2);
  assert(pressed.logs.includes("LIGHT_DEMO_CANCELLED"));
  assert.deepEqual(pressed.lights.at(-1), [0, 1, 0]);
  const idle = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  idle.api.repl("global.WAND_UPDATING=false;updateLights();");
  assert(idle.api.lightDemo(true), "the demo also works from ordinary idle");
  idle.api.lightDemo(false); assert.deepEqual(idle.lights.at(-1), [0, 0, 0]);
  assert(idle.api.lightDemo(true)); idle.api.teardown();
  const count=idle.lights.length; idle.advance(9); assert.equal(idle.lights.length,count, "teardown kills the demo timer");
});

test("a sent-click pulse dips blue but cannot hide an active recording", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(true);");
  assert.deepEqual(s.lights.at(-1), [0, 0, .35]);
  const before = s.lines.length;
  assert(s.api.clickLight());
  assert.deepEqual(s.lights.at(-1), [0, 0, .025]);
  s.advance(.05); assert(s.api.clickLight()); s.advance(.05);
  assert.deepEqual(s.lights.at(-1), [0, 0, .025], "a second click extends the dip");
  s.advance(.05);
  assert.deepEqual(s.lights.at(-1), [0, 0, .35]);
  assert(s.api.clickLight());
  s.api.repl("setWandRecording(true);");
  assert.deepEqual(s.lights.at(-1), [voicePeak, 0, 0]);
  assert(!s.api.clickLight());
  s.advance(.2);
  assert(s.lights.at(-1)[0] > 0 && s.lights.at(-1)[2] === 0);
  assert(s.ctx.wandRecording && s.ctx.moveLatched, "the pulse never changes modes");
  assert(!s.lines.slice(before).some(l=>/^@(WAND|BOTTOM|MIDDLE|STT) /.test(l)), "feedback never generates input");
  s.api.repl("setWandRecording(false);");
  assert(s.api.clickLight());
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert(!s.api.clickLight(), "updating takes priority over a click pulse");
  s.advance(.1);assert.notDeepEqual(s.lights.at(-1), [0, 0, .25]);
  s.api.repl("global.WAND_UPDATING=false;updateLights();");
  assert(s.api.clickLight());s.api.teardown();
  const count=s.lights.length;s.advance(.2);assert.equal(s.lights.length,count);
});

test("teardown stops every timer and output", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  s.api.teardown();
  const count = s.lights.length;
  s.advance(5);
  s.api.deliver(s.now, 1, [0, 0, 8192], [0, 0, 0]);
  s.api.repl("print('late')");
  assert.equal(s.lights.length, count);
  assert(!s.lines.includes("late"));
});

test("Sense pointer gain changes only the pointer gain reported to the receiver", () => {
  const plain = createSense({ zero: '{"x":0,"y":0,"z":0}' }), faster = createSense({ zero: '{"x":0,"y":0,"z":0}', options: { pointerGain: 1.1725 } });
  for (const s of [plain, faster]) {
    s.api.repl("global.WAND_UPDATING=false;setMouseFollow(true);");
    s.advance(0.2); s.frames(5, 0, [0, 0, -1340]);
  }
  const zero = (s) => JSON.parse(s.lines.find((l) => l.startsWith("@ZERO ")).slice(6));
  const a = zero(plain), b = zero(faster);
  assert(Math.abs(b[2] / a[2] - 1.1725) < 1e-9, `gain ${a[2]} -> ${b[2]}`);
  assert.deepEqual(b.slice(3), a.slice(3), "vertical gain, speed curve, held gain, slack and signs unchanged");
  assert.equal(b[12], 1, "Sense vertical direction kept");
  assert.equal(faster.ctx.CONFIG.deadZone, plain.ctx.CONFIG.deadZone, "HUD dead zone unchanged");
  const ignored = createSense({ options: { pointerGain: 40 } });
  assert.equal(ignored.ctx.CONFIG.gain, plain.ctx.CONFIG.gain, "out-of-range gain ignored");
});

// A live maintenance bridge update must keep the requested Sense sensitivity.
test("Sense tuning survives repeated bridge replacement without multiplying twice", () => {
  const s = createSense({zero: '{"x":0,"y":0,"z":0}', options: {pointerGain: 1.1725}});
  const gain = s.ctx.CONFIG.gain;
  for (let i=0;i<2;i++) {
    s.api.device.loadFragments(read("device/generated/wand-mode-bridge.compact.js"));
    s.api.configurePointer(1.1725);
    assert.equal(s.ctx.CONFIG.gain, gain);
    assert.equal(s.ctx.CONFIG.ySign, 1);
  }
});

// Settings applies a ratio to the current gain, then the next frame supplies
// the refreshed native configuration without reconnecting. — GPT-6.1 Sol
test("live sensitivity ratios restore standard gain without changing axes or other tuning", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}', options: { pointerGain: 1.1725 } });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(true);");
  s.advance(0.2);
  s.frames(5, 0, [0, 0, -1340]);
  const zero = () => JSON.parse(s.lines.filter(l => l.startsWith("@ZERO ")).at(-1).slice(6));
  const original = zero();
  let applied = 1.1725;
  for (const gain of [1.231125, 2.345, 0.58625, 1.1725]) {
    s.lines.length = 0;
    s.api.configurePointer(gain / applied); applied = gain;
    s.frames(1, 0, [0, 0, -1340]);
    const current = zero();
    assert(Math.abs(current[2] / original[2] - gain / 1.1725) < 1e-6);
    assert.deepEqual(current.slice(3), original.slice(3));
    assert.equal(s.ctx.CONFIG.ySign, 1);
  }
});

test("only the matching mouse press can shorten a Sense button guard", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}', options: { hasTouchFollow:true, hasNativeMouseDrag:true } });
  const edge = mask => { s.advance(0.1); s.api.deliver(s.now, mask, null, null); return s.now; };
  const first = edge(1);
  assert.equal(s.ctx.wandSettleUntil, first + 0.05);
  const release = edge(0);
  s.api.shortenDragPressGuard(first);
  assert.equal(s.ctx.wandSettleUntil, release + 0.07);
  const second = edge(1);
  s.api.shortenDragPressGuard(first);
  assert.equal(s.ctx.wandSettleUntil, second + 0.05, "ignore a stale press");
  s.ctx.wandMotionReadyAt = second + 0.2;
  s.api.shortenDragPressGuard(second);
  const guardMs = JSON.parse(read("wand.json")).tuning.secondDragPressGuardMs;
  assert.equal(s.ctx.wandSettleUntil, second + guardMs / 1000);
  assert.equal(s.ctx.wandMotionReadyAt, second + 0.2);
  edge(0);
  for (const other of [2, 4]) {
    const chord = edge(other | 1);
    s.api.shortenDragPressGuard(chord);
    assert.equal(s.ctx.wandSettleUntil, chord + 0.05);
    edge(other);
    const simultaneousRelease = edge(1);
    s.api.shortenDragPressGuard(simultaneousRelease);
    assert.equal(s.ctx.wandSettleUntil, simultaneousRelease + 0.07);
    edge(0);
  }
});

test("debug pause holds full-rate sensing for the dashboard without changing the program's own rate", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(false);");
  s.advance(1.2);
  assert.equal(s.imu.at(-1), 1, "desk accelerometer only before the pause");
  s.api.holdSensor(true);
  assert.equal(s.imu.at(-1), 2, "board streams gyro and accelerometer while paused");
  assert.equal(s.api.state().rate, 1.6, "program still asks for desk sensing");
  s.lines.length = 0;
  for (let i = 0; i < 52; i++) { s.advance(1 / 104); s.api.deliver(s.now, 0, [0, 0, 8192], [0, 0, 1340]); }
  assert(!s.lines.some((l) => l.startsWith("@RAW ")), "held readings never become pointer input");
  const count = s.imu.length; s.api.holdSensor(true); assert.equal(s.imu.length, count, "no duplicate sensor command");
  s.api.holdSensor(false);
  assert.equal(s.imu.at(-1), 1, "resume returns the board to the program's rate");
});

// A delayed Bluetooth release keeps its physical duration even if the Mac's
// hold timer ran first. It must not trap the user in mouse follow.
test("a short physical release wins over an early host hold timer", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}'});
  s.api.repl("moveLatched=true;");
  s.frames(1,1); const down=s.now;
  s.advance(0.24);
  assert.equal(s.ctx.moveGestureMode,"clutch");
  s.api.deliver(down+0.20,0,null,null);
  assert.equal(s.ctx.moveLatched,false,"the 200 ms physical tap exits mouse follow");
});

// A HUD that closes while the HUD button is still held (a double click's second press)
// must still report the release edge, or the Mac swallows the next hold and
// keeps the HUD button "held" (2026-10-29).
test("closing the HUD during a held HUD button still reports its release", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}'});
  s.frames(1,2); s.advance(0.15);
  s.api.repl("setHUDOpen(true);"); s.api.repl("setHUDOpen(false);");
  const before=s.lines.length;
  s.frames(1,0); s.advance(0.05);
  assert.ok(s.lines.slice(before).some(l=>l.includes("@MIDDLE 0")),"release reaches the Mac: "+s.lines.slice(before).join("|"));
});

// Real bundled boot plus physical edges: touch owns follow across taps, quiet
// holds, a touch change during a hold, and the native held-scroll lane.
test("touch-controlled Sense clicks never choose follow", () => {
  for (const manual of [false, true]) {
    const s = createSense({ zero: '{"x":0,"y":0,"z":0}', options: { hasTouchFollow: true } });
    assert(s.ok);
    assert.equal(s.ctx.wandHasTouchFollow, true);
    s.api.repl('mouse.send=function(x,y,b,cb){Bluetooth.println("@WAND "+x+","+y+","+b);if(cb)cb();};');
    s.api.repl(`global.WAND_UPDATING=false;global.wandHostHeldScroll=true;global.wandManualClickExperiment=${manual};`);
    for (const followed of [false, true]) {
      s.api.repl(`setMouseFollow(${followed});`);
      s.frames(40, 0); s.lines.length = 0;
      s.frames(6, 1); s.frames(1, 0); s.frames(40, 0);
      assert.equal(s.ctx.moveLatched, followed, "a short click cannot toggle follow");
      assert(!s.lines.some(l => /^@WAND .*,1$/.test(l)), "the native click is not duplicated");
      assert(!s.lines.some(l => l.startsWith("@FOLLOW ")), "no click-driven follow edge");
      s.frames(40, 0); s.lines.length = 0;
      s.frames(40, 1); s.frames(1, 0); s.frames(40, 0);
      assert.equal(s.ctx.moveLatched, followed, "a quiet hold cannot toggle follow");
      assert(!s.lines.some(l => l.startsWith("@FOLLOW ")), "no hold-driven follow edge");
    }
    for (const touchedAfter of [false, true]) {
      s.api.repl(`setMouseFollow(${!touchedAfter});`);
      s.frames(40, 0); s.frames(30, 1);
      s.api.repl(`setMouseFollow(${touchedAfter});`);
      s.frames(1, 0); s.frames(40, 0);
      assert.equal(s.ctx.moveLatched, touchedAfter, "touch during a hold wins over the earlier button state");
    }
  }
});


test("touch profile survives bridge reload and V1 sends ordinary clicks without entering follow", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}', options: { hasTouchFollow: true } });
  s.api.repl('mouse.send=function(x,y,b,cb){Bluetooth.println("@WAND "+x+","+y+","+b);if(cb)cb();};global.WAND_UPDATING=false;global.wandHostHeldScroll=false;');
  s.frames(40, 0);s.lines.length=0;s.frames(6, 1);s.frames(1, 0);s.frames(40, 0);
  assert.equal(s.ctx.moveLatched, false);
  assert(s.lines.some(l => /^@WAND .*,1$/.test(l)), "V1 emits its own click packet");
  s.api.device.loadFragments(read("device/generated/wand-mode-bridge.compact.js"));
  assert.equal(s.ctx.wandHasTouchFollow, true, "runtime bridge replacement keeps the host's touch policy");
});


test("normal native drag trial emits no legacy release click or follow choice", () => {
 const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true,hasNativeMouseDrag:true}});
 s.api.repl('mouse.send=function(x,y,b,cb){Bluetooth.println("@WAND "+x+","+y+","+b);if(cb)cb();};global.WAND_UPDATING=false;global.wandHostHeldScroll=false;');
 s.frames(40,0);s.lines.length=0;s.frames(6,1);s.frames(1,0);s.frames(40,0);
 assert(!s.lines.some(l=>/^@WAND .*,1$/.test(l)),"native edges own the click even before the host-held flag arrives");
 assert.equal(s.ctx.moveLatched,false,"release cannot enable follow");
});

test("Sense pad contact and the physical switch have independent, steady lights", () => {
  const s = createSense({zero:'{"x":0,"y":0,"z":0}', options:{hasTouchFollow:true,hasNativeMouseDrag:true}});
  const palette = JSON.parse(read("wand.json")).senseLightFeedback.touchLight;
  const current = () => s.lights.at(-1).map(c => Math.round(c * 255));
  assert.equal(new Set(Object.values(palette).map(String)).size, 3);
  s.api.repl("global.wandManualClickExperiment=true;setMouseFollow(false);");
  s.api.holdSensor(true); // Diagnostics pause: no follow or sent-click needed.
  s.api.touchLight(true,false);
  assert.deepEqual(current(),[0,0,0]);
  const before=s.lines.length;
  s.api.touchLight(true,true);
  assert.deepEqual(current(),palette.touch);
  // Ethan: "cyan while I'm touching and then dark blue when I'm pressing".
  const [touchRed,touchGreen,touchBlue]=current();
  assert(touchRed===0 && touchBlue>touchGreen && touchGreen>touchBlue*.7,"cyan for a touch");
  const count = s.lights.length;
  s.frames(200,0);
  assert.equal(s.lights.length,count,"no repeated writes during a steady contact");
  assert(!s.lines.slice(before).some(l=>/^@(BOTTOM|MIDDLE|STT) /.test(l)));
  for(let i=0;i<3;i++) {
    s.frames(1,1);
    assert.deepEqual(current(),palette.touchAndPress);
    const [red,green,blue]=current();
    assert(red===0 && green===0 && blue>100 && blue<touchBlue,"dark blue for a press on the pad, never off");
    s.frames(34,1);
    assert.deepEqual(current(),palette.touchAndPress,"stays on past the board's brief wake flash");
    s.frames(1,0);
    assert.equal(s.api.clickLight(),false,"late click acknowledgement cannot hide contact");
    assert.deepEqual(current(),palette.touch);
    s.advance(.2);
    assert.deepEqual(current(),palette.touch);
  }
  s.frames(1,1);s.api.touchLight(true,false);
  assert.deepEqual(current(),palette.press,"lift while switch held");
  s.api.touchLight(true,true);assert.deepEqual(current(),palette.touchAndPress);
  s.frames(1,0);s.api.touchLight(true,false);
  assert.deepEqual(current(),[0,0,0]);
  s.api.repl("setMouseFollow(true);");
  s.api.touchLight(true,true);assert.deepEqual(current(),palette.touch);
  s.api.touchLight(false,true);assert.deepEqual(s.lights.at(-1),[0,0,.35]);
  assert(s.api.clickLight(),"off restores sent-click acknowledgement");
  s.api.touchLight(true,true);s.advance(.2);assert.deepEqual(current(),palette.touch);
  const legacy=createSense({zero:'{"x":0,"y":0,"z":0}'});
  legacy.api.repl("setMouseFollow(true);");legacy.api.touchLight(true,true);
  assert.deepEqual(legacy.lights.at(-1),[0,0,.35]);
});

test("Sense touch light yields to modes, warning phases, demos and teardown", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}', options:{hasTouchFollow:true}});
  s.api.layeredRecording(false); // Compare with the original crossfade.
  s.api.repl("setMouseFollow(true);");
  s.api.touchLight(true,true);
  const touch=s.lights.at(-1);
  for(const [on,off,rgb] of [
    ["setWandRecording(true)","setWandRecording(false)",[voicePeak,0,0]],
    ["setHUDOpen(true)","setHUDOpen(false)",[0,.35,0]],
    ["scrollHeld=true","scrollHeld=false",[0,.35,.35]],
    ["calibrationLit=true","calibrationLit=false",[.45,.45,.45]],
    ["global.wandDeskSleeping=true","global.wandDeskSleeping=false",[0,0,0]]
  ]){
    s.api.repl(on+";updateLights();");
    assert.deepEqual(s.lights.at(-1),rgb,on);
    s.api.touchLight(true,false);s.api.touchLight(true,true);
    assert.deepEqual(s.lights.at(-1),rgb);
    s.api.repl(off+";updateLights();");
    assert.deepEqual(s.lights.at(-1),touch,off);
  }
  assert(s.api.lightDemo(true));assert.deepEqual(s.lights.at(-1),[1,0,0]);
  s.api.touchLight(true,false);
  assert(s.logs.includes("LIGHT_DEMO_CANCELLED"));
  s.api.touchLight(true,true);
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.notDeepEqual(s.lights.at(-1),touch);
  s.api.teardown();const n=s.lights.length;s.api.touchLight(true,false);s.advance(4);
  assert.equal(s.lights.length,n);
});

test("Sense red follows actual voice recording, never an unconfirmed speech key", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
  s.api.layeredRecording(false); // Compare with the original crossfade.
  s.api.repl("setMouseFollow(true);"); s.api.touchLight(true,true);
  const touch=s.lights.at(-1);
  s.frames(10,4);
  assert.deepEqual(s.lights.at(-1),touch);
  s.api.repl("setWandRecording(true);");
  assert.deepEqual(s.lights.at(-1),[voicePeak,0,0]);
  s.frames(1,0);
  s.api.repl("setHUDOpen(true);");
  s.advance(.4);
  const duringHUD=s.lights.at(-1);
  assert(duringHUD[0]>duringHUD[2] && duringHUD[0]<voicePeak && !duringHUD[1] && duringHUD[2]>0,"mostly red, with blue from the touch");
  s.api.repl("setHUDOpen(false);");
  assert.deepEqual(s.lights.at(-1),duringHUD,"the HUD cannot interrupt or restart the recording pulse");
  s.frames(3,4);
  s.api.repl("setWandRecording(false);");
  assert.deepEqual(s.lights.at(-1),touch,"stop restores current contact even with the speech key held");
  s.frames(2,0); s.advance(.3);
  assert.deepEqual(s.lights.at(-1),touch);
});

test("Voice brightness scales a bounded red fade independently of motion and stops cleanly", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}'});
  s.api.repl("setMouseFollow(true);");
  const cycle=voicePulse.cycleMs/1000;
  const activeTimers=()=>[...s.timers.values()].filter(timer=>timer.every===voicePulse.stepMs/1000).length;
  const initial=activeTimers();
  const first=s.lights.length;
  s.api.repl("setWandRecording(true);");
  assert(!s.api.lightDemo(true));
  assert.equal(activeTimers(), initial+1);
  s.frames(1,0);
  s.api.repl("setWandRecording(true);");
  s.advance(cycle/2);
  const down=s.lights.slice(first);
  assert(down.length>10 && down.every(([r,g,b],i)=>r>0 && !g && !b && (!i||r<down[i-1][0])));
  assert(Math.abs(down.at(-1)[0]-voicePeak*voicePulse.floorRatio)<.005);
  const low=down.at(-1);
  s.advance(cycle/2);
  const up=s.lights.slice(first+down.length);
  assert(up.length>10 && up.every(([r,g,b],i)=>r>0 && !g && !b && r>(up[i-1]??low)[0]));
  assert.equal(s.lights.at(-1)[0],voicePeak);
  assert(s.lights.length-first<=voicePulse.cycleMs/voicePulse.stepMs+1);
  for(const value of [0,1,65.5,101,NaN])s.api.recordingBrightness(value);
  assert.equal(s.lights.at(-1)[0],voicePeak);
  s.api.recordingBrightness(100);
  assert.equal(s.lights.at(-1)[0],1);
  s.api.recordingBrightness(voicePulse.minimumPercent);
  s.advance(cycle/2);
  assert(s.lights.at(-1)[0]>0 && s.lights.at(-1)[0]<voicePulse.minimumPercent/100);
  s.api.repl("setWandRecording(false);");
  assert.equal(activeTimers(),initial);
  assert.deepEqual(s.lights.at(-1),[0,0,.35]);
  const n=s.lights.length; s.advance(.3); assert.equal(s.lights.length,n);
  s.api.repl("setWandRecording(true);global.WAND_UPDATING=true;updateLights();");
  assert.equal(activeTimers(),initial);
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45]);
  s.api.repl("global.WAND_UPDATING=false;updateLights();");
  s.api.teardown();const end=s.lights.length;s.advance(.5);
  assert.equal(s.lights.length,end);
});

test("Touching while recording fades between red and blue on the one existing light clock", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
  s.api.layeredRecording(false); // Compare with the original crossfade.
  s.api.repl("setMouseFollow(true);");s.api.touchLight(true,false);
  const cycle=voicePulse.cycleMs/1000, tick=voicePulse.stepMs/1000;
  const ticking=()=>[...s.timers.values()].filter(timer=>timer.every===tick).length;
  const idleTimers=ticking();
  s.api.repl("setWandRecording(true);");
  s.advance(cycle*.4);
  assert(s.lights.at(-1)[0]>0 && !s.lights.at(-1)[2],"untouched recording stays a red pulse");
  const before=s.lights.at(-1), at=s.lights.length;
  s.api.touchLight(true,true);
  assert.deepEqual(s.lights.at(-1),before,"a touch never snaps the light");
  s.advance(cycle*2);
  const touched=s.lights.slice(at);
  assert.equal(ticking(),idleTimers+1,"no second light timer");
  assert(touched.length<=2*voicePulse.cycleMs/voicePulse.stepMs+1);
  const steady=touched.slice(6);
  assert(steady.every(([r,g,b])=>!g && Math.abs(r+b-voicePeak)<.01),"steady total level, never off");
  assert(steady.filter(([r,,b])=>r>b).length>steady.length*.55,"mostly red");
  assert(steady.some(([r,,b])=>b>voicePeak*.95) && steady.some(([r])=>r>voicePeak*.95),"reaches both colours");
  const smooth=(list)=>list.every((v,i)=>!i || v.every((c,k)=>Math.abs(c-list[i-1][k])<=voicePeak*.3));
  assert(smooth([before,...touched]),"no strobe or jump while touching");
  const lift=s.lights.length, last=s.lights.at(-1);
  s.api.touchLight(true,false);
  assert.deepEqual(s.lights.at(-1),last,"a lift never snaps the light");
  s.advance(.4);
  assert(smooth([last,...s.lights.slice(lift)]));
  assert(s.lights.at(-1)[0]>0 && !s.lights.at(-1)[2],"lifting returns to the red pulse");
  s.api.touchLight(true,true);s.api.repl("setWandRecording(false);");
  assert.equal(ticking(),idleTimers);
  s.api.teardown();
});

test("Calibrated corner lights persist while held and release to the current touch or mode", () => {
  const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
  s.api.layeredRecording(false); // Compare with the original crossfade.
  const {cornerLight, touchLight}=JSON.parse(read("wand.json")).senseLightFeedback;
  const current=()=>s.lights.at(-1).map(c=>Math.round(c*255));
  assert.equal(new Set([...Object.values(cornerLight),...Object.values(touchLight)].map(String)).size,7);
  s.api.touchLight(true,true);
  for(const [position,rgb] of Object.entries(cornerLight)){
    s.api.cornerLight(position);
    assert.deepEqual(current(),rgb);
    const count=s.lights.length;
    s.frames(30,position==="bottom-left"?2:position==="bottom-right"?4:0);
    assert.deepEqual(current(),rgb);
    assert.equal(count,s.lights.length);
    s.api.cornerLight("");s.frames(2,0);
    s.api.repl("setHUDOpen(false);");
    assert.deepEqual(current(),touchLight.touch);
  }
  s.api.cornerLight("bottom-right");
  s.api.repl("setWandRecording(true);");
  assert.deepEqual(s.lights.at(-1),[voicePeak,0,0]);
  s.api.repl("setWandRecording(false);");
  assert.deepEqual(current(),cornerLight["bottom-right"]);
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.notDeepEqual(current(),cornerLight["bottom-right"]);
});

test("screenshot ink follows colour and yields to a recording and update",()=>{
  const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
  const rgb=()=>s.lights.at(-1).map(c=>Math.round(c*255));
  s.api.touchLight(true,true);s.api.cornerLight("top-left");
  s.api.drawingLight(0xffff);assert.deepEqual(rgb(),[0,255,255]);
  s.api.drawingLight(0xff0080);assert.deepEqual(rgb(),[255,0,128]);
  s.api.cornerLight("");s.api.touchLight(false,true);
  s.api.repl("setWandRecording(true)");s.advance(.17);
  assert(rgb()[0]>0 && !rgb()[1] && !rgb()[2]);
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45]);
  s.api.drawingLight(-1);s.api.teardown();
});

test("Sense acknowledges quick corner taps and returns to current state without replay",()=>{
  const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
  s.api.layeredRecording(false); // Compare with the original crossfade.
  const {cornerLight,touchLight}=JSON.parse(read("wand.json")).senseLightFeedback;
  const rgb=()=>s.lights.at(-1).map(c=>Math.round(c*255));
  s.api.touchLight(true,true);
  s.api.cornerLight("top-left");s.api.cornerLight("");s.advance(.08);
  assert.deepEqual(rgb(),cornerLight["top-left"]);
  s.api.cornerLight("top-right");s.api.cornerLight("");s.advance(.08);
  assert.deepEqual(rgb(),cornerLight["top-right"]);
  s.advance(.06);assert.deepEqual(rgb(),touchLight.touch);
  s.api.recordingBrightness(10);s.api.repl("setWandRecording(true)");
  s.api.cornerLight("bottom-right");assert.deepEqual(rgb(),[26,26,26]);
  s.advance(.13);assert(rgb()[0]>0 && rgb()[0]<=26 && !rgb()[1] && !rgb()[2]);
  s.api.cornerLight("");s.api.cornerLight("bottom-left");
  assert.deepEqual(rgb(),[0,24,0]);s.api.cornerLight("");
  s.frames(1,1);assert.deepEqual(rgb(),touchLight.touchAndPress.map(channel=>Math.round(channel*.1)));
  s.frames(1,0);s.advance(.15);assert(rgb()[0]>rgb()[2] && !rgb()[1],"back to the mostly red recording light");
  s.api.cornerLight("bottom-left");s.api.cornerLight("");
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45]);
  s.api.teardown();const n=s.lights.length;s.advance(.5);assert.equal(s.lights.length,n);
});

test("Recording red keeps its own pulse while touch, clicks and keys add their colours", () => {
  const {touchLight,cornerLight}=JSON.parse(read("wand.json")).senseLightFeedback;
  const make=()=>{
    const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true,hasNativeMouseDrag:true}});
    s.api.repl("setMouseFollow(true);");s.api.touchLight(true,false);
    return s;
  };
  // The same clock, with and without anything else going on.
  const busy=make(), quiet=make();
  const rgb=()=>busy.lights.at(-1).map(c=>Math.round(c*255));
  const ticking=s=>[...s.timers.values()].filter(t=>t.every===voicePulse.stepMs/1000).length;
  const sameRed=()=>assert.equal(busy.lights.at(-1)[0],quiet.lights.at(-1)[0],"nothing changes the recording red");
  const step=(mask,count)=>{busy.frames(count,mask);quiet.frames(count,0);sameRed();};
  const adds=(colour,share,why)=>[1,2].forEach(i=>
    assert(Math.abs(rgb()[i]-colour[i]*share*voicePulse.peakPercent/100)<=1,`${why}: ${rgb()}`));
  const touching=why=>adds(touchLight.touch,.35,why), clicking=why=>adds(touchLight.touchAndPress,1,why);
  const alone=why=>assert.deepEqual(rgb().slice(1),[0,0],why);

  const first=busy.lights.length;
  for(const s of [busy,quiet])s.api.repl("setWandRecording(true);");
  sameRed();alone("recording starts red");
  busy.api.touchLight(true,true);sameRed();touching("a touch shows at once");
  step(0,20);touching("and stays steady");
  step(1,1);clicking("press");
  step(1,60);clicking("a hold stays blue");
  step(0,1);touching("release");
  step(1,5);step(0,2);clicking("a quick click lasts long enough to see");
  step(0,1);touching("with a gap before the next one");
  step(1,1);clicking("second click");
  step(0,10);touching("released again");
  busy.api.deliver(busy.now,1,[0,0,8192],[0,0,0]);busy.api.deliver(busy.now,0,[0,0,8192],[0,0,0]);
  sameRed();clicking("a tap inside one report still shows");
  step(0,8);touching("then clears");
  step(1,1);busy.api.touchLight(true,false);sameRed();clicking("lifting during a press keeps the click");
  step(0,10);alone("back to recording");
  for(const [position,colour] of Object.entries(cornerLight)){
    busy.api.cornerLight(position);sameRed();adds(colour,1,position);
    step(0,13);alone("a held key only shows briefly");
    busy.api.cornerLight("");
  }
  busy.api.repl("setHUDOpen(true);");step(0,20);alone("the HUD leaves recording alone");
  busy.api.repl("setHUDOpen(false);");

  assert.equal(ticking(busy),ticking(quiet),"one light clock");
  assert(busy.lights.every((v,i)=>!i||v.join()!==busy.lights[i-1].join()),"no duplicate writes");
  assert(busy.lights.slice(first).every(v=>v[0]>0&&v.every(c=>c<=voicePeak)),"never off, never over the limit");
  busy.api.touchLight(true,true);
  for(const s of [busy,quiet])s.api.recordingBrightness(voicePulse.minimumPercent);
  step(0,10);
  assert(rgb().every(c=>c>0&&c<=Math.round(255*voicePulse.minimumPercent/100)),"the limit covers every colour");
  for(const s of [busy,quiet])s.api.repl("setWandRecording(false);");
  assert.deepEqual(rgb(),touchLight.touch,"the usual touch colour returns");
  busy.api.teardown();quiet.api.teardown();
});

test("Turning layered recording off restores the old fade without restarting it", () => {
  const make=()=>{
    const s=createSense({zero:'{"x":0,"y":0,"z":0}',options:{hasTouchFollow:true}});
    s.api.repl("setMouseFollow(true);");s.api.touchLight(true,true);
    return s;
  };
  const s=make(), old=make(), quiet=make();
  old.api.layeredRecording(false);quiet.api.touchLight(true,false);
  const all=[s,old,quiet];
  all.forEach(x=>{x.api.repl("setWandRecording(true);");x.advance(.73);});
  s.api.layeredRecording(false);
  assert.deepEqual(s.lights.at(-1),old.lights.at(-1));
  all.forEach(x=>x.advance(.6));
  assert.deepEqual(s.lights.at(-1),old.lights.at(-1));
  s.api.layeredRecording(true);
  assert.equal(s.lights.at(-1)[0],quiet.lights.at(-1)[0],"the pulse never restarts");
  s.api.cornerLight("top-right");
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45],"updates still win");
  s.api.teardown();const n=s.lights.length;
  s.api.layeredRecording(false);s.advance(.5);
  assert.equal(s.lights.length,n);
});
