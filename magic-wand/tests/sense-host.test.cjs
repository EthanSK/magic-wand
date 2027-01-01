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

test("pickup in the longer break starts the gyro on the first touch without a reconnect", () => {
  const s = createSense({ zero: '{"x":0,"y":0,"z":0}' });
  s.api.repl("global.WAND_UPDATING=false;setMouseFollow(true);");
  s.frames(3, 0);
  s.api.repl("setMouseFollow(false);");
  // FW31 reports every eighth reading at 12.5 Hz.
  for (let i = 0; i < 775; i++) {
    s.advance(0.64);
    s.api.deliver(s.now, 0, [0, 0, 8192], null);
  }
  assert.equal(s.imu.at(-1), 1);
  assert.equal(s.sleeps, 0);
  s.lines.length = 0;
  // Same command as the Receiver's touch-follow transition.
  s.api.repl("setMouseFollow(true);");
  assert.equal(s.imu.at(-1), 2, "no wait for the next desk report");
  assert.equal(s.lines.some(l => l.startsWith("@RAW ")), false, "no off-pad travel");
  s.frames(20, 0, [0, 0, -134 * 30]);
  assert(s.lines.some(l => l.startsWith("@RAW ")), "fresh motion after the existing gyro start");
  assert.equal(s.sleeps, 0);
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
  const peak=s.lights.at(-1);
  assert(peak[0]===0 && peak[1]===0 && peak[2]>.8);
  s.frames(1, 1); s.advance(.4);
  const dip=s.lights.at(-1);
  assert(dip[0]===0 && dip[1]===0 && dip[2]>.09 && dip[2]<.2,"scroll pulses blue alone");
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
  assert.equal(s.ctx.wandSettleUntil, second, "no additional wait for a recognised drag");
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

const lights = JSON.parse(read("wand.json")).senseLightFeedback;
const rgb = s => s.lights.at(-1).map(c=>Math.round(c*255));
function padSense(touched=false) {
  const s = createSense({zero:'{"x":0,"y":0,"z":0}', options:{hasTouchFollow:true,hasNativeMouseDrag:true}});
  s.api.repl("global.wandManualClickExperiment=true;setMouseFollow(false);");
  s.api.touchLight(true,touched);
  return s;
}
const clocks = s => [...s.timers.values()].filter(t => [0.016,voicePulse.stepMs/1000].includes(t.every)).length;

test("Sense pad contact and the physical switch have independent, steady lights", () => {
  const s = padSense(), palette = lights.touchLight, before = s.lines.length;
  s.api.holdSensor(true);
  assert.deepEqual(rgb(s),[0,0,0]);
  s.api.touchLight(true,true);
  assert(rgb(s)[2]>0 && rgb(s)[2]<palette.touch[2],"first small step on contact");
  s.advance(.055);
  assert.deepEqual(rgb(s),palette.touch);
  const count=s.lights.length;
  s.frames(200,0);
  assert.equal(s.lights.length,count,"no repeated writes during a steady contact");
  assert(!s.lines.slice(before).some(l=>/^@(BOTTOM|MIDDLE|STT) /.test(l)));
  for(let i=0;i<3;i++) {
    s.frames(8,1);assert.deepEqual(rgb(s),palette.press);
    s.frames(34,1);assert.deepEqual(rgb(s),palette.press,"stays on past the board's brief wake flash");
    s.frames(1,0);
    assert.equal(s.api.clickLight(),false,"late click acknowledgement cannot hide contact");
    s.advance(.1);assert.deepEqual(rgb(s),palette.touch);
  }
  s.api.touchLight(true,false);s.advance(.1);
  s.frames(8,1);assert.deepEqual(rgb(s),palette.press,"same click above the pad");
  s.api.touchLight(true,true);s.api.touchLight(true,false);
  assert.deepEqual(rgb(s),palette.press,"lift while switch held");
  s.frames(1,0);s.advance(.1);assert.deepEqual(rgb(s),[0,0,0]);
  s.api.repl("setMouseFollow(true);");
  s.api.touchLight(true,true);s.advance(.1);assert.deepEqual(rgb(s),palette.touch);
  s.api.touchLight(false,true);s.advance(.1);assert.deepEqual(rgb(s),[0,0,89]);
  assert(s.api.clickLight(),"off restores sent-click acknowledgement");
  s.api.touchLight(true,true);s.advance(.2);assert.deepEqual(rgb(s),palette.touch);
  const legacy=createSense({zero:'{"x":0,"y":0,"z":0}'});
  legacy.api.repl("setMouseFollow(true);"); legacy.api.touchLight(true,true);
  assert.deepEqual(legacy.lights.at(-1),[0,0,.35]);
});

test("The light reverses from the displayed level and stops its clock when idle",()=>{
  const s=padSense(), timers=clocks(s);
  s.api.touchLight(true,true);s.advance(.021);
  const partial=rgb(s)[2];assert(partial>0 && partial<lights.touchLight.touch[2]);
  s.api.touchLight(true,false);assert.equal(rgb(s)[2],partial);
  s.advance(.018);const lower=rgb(s)[2];assert(lower>0 && lower<partial);
  s.api.touchLight(true,true);assert.equal(rgb(s)[2],lower);
  s.advance(.06);assert.deepEqual(rgb(s),lights.touchLight.touch);
  s.api.touchLight(true,false);s.advance(.1);
  assert.equal(clocks(s),timers);assert.deepEqual(rgb(s),[0,0,0]);
  const count=s.lights.length;s.frames(100,0);
  assert.equal(s.lights.length,count);
  for (const hz of [104,167,208,416]) {
    const tap=padSense();
    const start=tap.lights.length;
    tap.api.deliver(tap.now,1);tap.api.deliver(tap.now,0);
    for(let i=0;i<hz;i++) {tap.advance(1/hz);tap.api.deliver(tap.now,0);}
    const levels=tap.lights.slice(start).map(x=>Math.round(x[2]*255));
    assert.equal(Math.max(...levels),lights.touchLight.press[2]);
    assert.equal(levels.at(-1),0);
    assert(levels.length>=7 && levels.length<=11,"rate independent "+hz+" "+levels);
    assert.equal(clocks(tap),timers);
  }
});

test("Sense lights yield immediately to warnings, demos, updates and teardown", () => {
  const s=padSense(true);s.advance(.08);
  for(const [on,off,expected] of [
    ["calibrationLit=true","calibrationLit=false",[.45,.45,.45]],
    ["global.wandDeskSleeping=true","global.wandDeskSleeping=false",[0,0,0]],
    ["global.WAND_UPDATING=true","global.WAND_UPDATING=false",[.45,.45,.45]]
  ]) {
    s.api.repl(on+";updateLights();");
    assert.deepEqual(s.lights.at(-1),expected,on);
    s.api.touchLight(true,false);s.api.touchLight(true,true);
    assert.deepEqual(s.lights.at(-1),expected);
    s.api.repl(off+";updateLights();");s.advance(.1);
    assert.deepEqual(rgb(s),lights.touchLight.touch,off);
  }
  assert(s.api.lightDemo(true));assert.deepEqual(s.lights.at(-1),[1,0,0]);
  s.api.touchLight(true,false);assert(s.logs.includes("LIGHT_DEMO_CANCELLED"));
  s.api.touchLight(true,true);s.api.teardown();const n=s.lights.length;
  s.api.touchLight(true,false);s.advance(4);assert.equal(s.lights.length,n);
});

test("Only confirmed recording pulses. A pending right key stays dim and steady", () => {
  const s=padSense(true);s.frames(12,4);
  const dim=[lights.cornerLight["bottom-right"][0],0,lights.touchLight.touch[2]];
  assert.deepEqual(rgb(s),dim);s.frames(30,4);assert.deepEqual(rgb(s),dim);
  s.api.repl("setWandRecording(true);");s.advance(.10);
  assert(rgb(s)[0]>dim[0] && rgb(s)[2]===dim[2]);
  s.frames(1,0);s.advance(.9);
  assert(rgb(s)[0]>0 && rgb(s)[0]<dim[0]);
  s.api.repl("setWandRecording(false);");s.advance(.12);
  assert.deepEqual(rgb(s),lights.touchLight.touch);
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

test("Lower keys mix independently, and only an open HUD gets bright green", () => {
  const s=padSense(true);
  const {cornerLight, touchLight}=lights;
  assert.equal(new Set([...Object.values(cornerLight),...Object.values(touchLight)].map(String)).size,6);
  s.api.cornerLight("bottom-left");s.frames(9,2);
  const green=cornerLight["bottom-left"][1];
  assert.deepEqual(rgb(s),[0,green/4,touchLight.touch[2]]);
  s.api.repl("setHUDOpen(true);");s.advance(.08);
  assert.deepEqual(rgb(s),[0,green,touchLight.touch[2]]);
  s.api.cornerLight("");s.frames(10,0);
  assert.deepEqual(rgb(s),[0,green,touchLight.touch[2]],"parked menu stays green");
  s.api.touchLight(true,false);s.frames(12,1);
  assert.deepEqual(rgb(s),[0,green,touchLight.press[2]],"off-pad switch still blue");
  s.frames(12,0);assert.deepEqual(rgb(s),[0,green,0]);
  s.api.repl("setHUDOpen(false);");s.advance(.1);assert.deepEqual(rgb(s),[0,0,0]);
  s.api.repl("global.wandAppMode=true;updateLights();");s.advance(.08);
  assert.deepEqual(rgb(s),[0,green,0],"Current app stays green");
  s.api.repl("global.wandAppMode=false;updateLights();");s.advance(.1);
  s.api.cornerLight("bottom-right");s.frames(12,6);
  assert.deepEqual(rgb(s),[cornerLight["bottom-right"][0],green/4,0],"both lower keys");
});

test("Screenshot ink fades to the new colour and yields to recording and update",()=>{
  const s=padSense(true);s.api.cornerLight("top-left");
  s.api.drawingLight(0xffff);s.advance(.11);assert.deepEqual(rgb(s),[0,255,255]);
  s.api.drawingLight(0xff0080);s.advance(.11);assert.deepEqual(rgb(s),[255,0,128]);
  s.api.cornerLight("");s.api.touchLight(false,true);
  s.api.repl("setWandRecording(true)");s.advance(.17);
  assert(rgb(s)[0]>0 && !rgb(s)[1] && !rgb(s)[2]);
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45]);
  s.api.drawingLight(-1);s.api.teardown();
});

test("Optional upper keys still acknowledge quick taps, then restore the latest real state",()=>{
  const s=padSense(true);
  for (const key of ["top-left","top-right"]) {
    s.api.cornerLight(key);s.api.cornerLight("");s.advance(.095);
    assert.deepEqual(rgb(s),lights.cornerLight[key]);
    s.advance(.13);assert.deepEqual(rgb(s),lights.touchLight.touch);
  }
  s.api.cornerLight("bottom-left");s.api.cornerLight("");s.advance(.05);
  assert(rgb(s)[1]>0,"short HUD key shows");
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45]);
  s.api.teardown();const n=s.lights.length;s.advance(.5);assert.equal(s.lights.length,n);
});

test("A fresh slow recording still pulses once per second on the existing light clock", () => {
  function sample(rate, percent) {
    const s=padSense(false);
    s.advance(.1);
    const baseline=clocks(s), red=[];
    s.api.recordingBrightness(percent);
    s.api.repl("setWandRecording(true);");
    for (let i=0;i<40;i++) {
      if (i%5===0 && rate!=null) {
        const before=s.lights.length;
        assert(s.api.pulseRate("voice",rate));
        assert.equal(s.lights.length,before);
      }
      s.advance(.05);
      assert.equal(clocks(s),baseline+1);
      red.push(rgb(s)[0]);
    }
    assert(Math.max(...red)<=Math.round(255*percent/100));
    s.api.repl("setWandRecording(false);");
    s.advance(.15);
    assert.equal(rgb(s)[0],0);
    assert.equal(clocks(s),baseline);
    s.api.teardown();
    return red;
  }
  for (const percent of [10,65,100]) {
    const quiet=sample(.07,percent);
    assert.deepEqual(quiet,sample(1,percent));
    assert(quiet[9]<quiet[19]/3 && quiet[29]<quiet[39]/3);
  }
  assert.deepEqual(sample(0,65),sample(null,65),"zero returns to the old 2s pulse");
  assert.deepEqual(sample(14,65),sample(2.5,65),"fast rates remain capped");
});

test("Only a live layered recording follows loudness, on the existing clock, then returns to its pulse", () => {
  function active(percent) {
    const s=padSense(true);
    s.advance(.1);
    assert(!s.api.recordingLevel(.8));
    s.api.recordingBrightness(percent);
    s.api.repl("setWandRecording(true);setHUDOpen(true);");
    s.api.pulseRate("voice",.07);
    s.advance(.1);
    return s;
  }
  for (const percent of [10,65,100]) {
    const quiet=active(percent), loud=active(percent), fallback=active(percent);
    const max=Math.round(255*percent/100), baseline=clocks(quiet);
    assert(quiet.api.recordingLevel(null), "the native Off switch explicitly clears a prior level");
    for(const bad of [true, NaN, Infinity, -1, 1.01, "1"]) assert(!quiet.api.recordingLevel(bad));
    const seen=[];
    for(let i=0;i<10;i++) {
      for(const s of [quiet,loud,fallback]) {
        const writes=s.lights.length;
        if (s !== fallback) {
          assert(s.api.recordingLevel(.4));
          assert(s.api.recordingLevel(s===loud ? 1:0));
        }
        assert.equal(s.lights.length,writes,"a level never writes directly");
        s.advance(.1);
        assert(s.lights.length-writes<=2,"only existing 50ms light samples");
        assert.equal(clocks(s),baseline);
        assert(rgb(s)[0]>0 && rgb(s)[0]<=max);
        assert.deepEqual(rgb(s).slice(1),rgb(fallback).slice(1));
      }
      if (i>=3) {
        assert(rgb(loud)[0]-rgb(quiet)[0]>=max*.5);
        seen.push(rgb(quiet)[0]);
      }
    }
    assert(Math.max(...seen)>Math.min(...seen),"a quiet voice keeps the outline beat");
    for(const s of [quiet,loud,fallback]) s.advance(.46);
    assert.deepEqual(rgb(quiet),rgb(fallback));
    assert.deepEqual(rgb(loud),rgb(fallback));
    for(const s of [quiet,loud,fallback]) {
      assert(s.api.recordingLevel(.98));
      s.api.layeredRecording(false);
      assert(!s.api.recordingLevel(1));
      s.api.layeredRecording(true);
      if (s===quiet) assert(s.api.recordingLevel(0));
      s.api.pulseRate("voice",0);
      s.advance(.15);
    }
    assert.deepEqual(rgb(quiet),rgb(fallback),"activity switch restores the ordinary pulse");
    assert(quiet.api.recordingLevel(1));
    for (const s of [quiet,loud,fallback]) {
      s.api.repl("setWandRecording(false);");
      assert(!s.api.recordingLevel(.9));
      s.api.repl("setWandRecording(true);");
      s.advance(.22);
    }
    assert.deepEqual(rgb(quiet),rgb(fallback),"a new recording never inherits a level");
    for(const s of [quiet,loud,fallback]) {
      s.api.teardown();
      assert(!s.api.recordingLevel(.5));
    }
  }
});

test("Light tempo follows the page and recording outline without restarting either phase", () => {
  const slow=padSense(false),fast=padSense(false);
  for(const s of [slow,fast]){
    s.advance(.1);
    assert.equal(s.api.pulseRate("voice",1),false);
    assert.equal(s.api.pulseRate("scroll",22),false);
    s.api.repl("setWandRecording(true);global.wandCircleScrolling=true;updateLights();");
    for(const bad of [false, NaN, Infinity, -1, "2"]) assert.equal(s.api.pulseRate("voice",bad),false);
    assert(s.api.pulseRate("voice",1));
    assert(s.api.pulseRate("scroll",s===fast ? 90:5));
    s.advance(.24);
  }
  assert.equal(rgb(slow)[0],rgb(fast)[0]);
  assert(rgb(slow)[2]>rgb(fast)[2]+85,"fast scroll fades sooner");
  const before=fast.lights.length;
  assert(fast.api.pulseRate("scroll",5));
  assert(fast.api.pulseRate("voice",2));
  assert.equal(fast.lights.length,before,"a speed message neither writes nor restarts a pulse");
  for(const s of [slow,fast])s.advance(.38);
  assert(rgb(fast)[0]>rgb(slow)[0]+65,"red follows laps per second");
  for(const s of [slow,fast]){
    s.advance(2.4);
    const first=rgb(s)[0];
    s.advance(1);
    assert(Math.abs(first+rgb(s)[0]-255*voicePulse.peakPercent/100*(1+voicePulse.floorRatio))<4,"stale outline uses the previous 2s cycle");
    s.api.repl("setWandRecording(false);global.wandCircleScrolling=false;updateLights();");
    s.advance(.25);
    assert.deepEqual(rgb(s),[0,0,0]);
    assert(!s.api.pulseRate("voice",2),"late heartbeat never lights red");
    s.api.teardown();
  }
});

test("Red and blue pulses run together without changing the steady HUD or each other's phase", () => {
  const s=padSense(true);s.advance(.1);const baseline=clocks(s);
  s.api.repl("setWandRecording(true);");const start=s.now;
  const phase=()=>{
    const wave=(1+Math.cos(2*Math.PI*(s.now-start)*1000/voicePulse.cycleMs))/2;
    const expected=255*voicePulse.peakPercent/100*(voicePulse.floorRatio+(1-voicePulse.floorRatio)*wave);
    assert(Math.abs(rgb(s)[0]-expected)<13,"recording never restarts: "+rgb(s)+" vs "+expected);
    assert.equal(clocks(s),baseline+1);
  };
  s.advance(.11);phase();assert.equal(rgb(s)[2],60);
  s.api.repl("setHUDOpen(true);");s.frames(11,1);phase();
  assert.deepEqual(rgb(s).slice(1),[240,220]);
  s.api.touchLight(true,false);s.frames(14,0);phase();
  assert.deepEqual(rgb(s).slice(1),[240,0]);
  s.api.repl("global.wandCircleScrolling=true;updateLights();");
  s.advance(.08);phase();const peak=rgb(s)[2];assert(peak>185);
  s.advance(.32);phase();assert(rgb(s)[2]>0 && rgb(s)[2]<50 && rgb(s)[1]===240);
  s.api.repl("setHUDOpen(false);");s.advance(.40);phase();
  assert(!rgb(s)[1] && rgb(s)[2]>185);
  s.api.recordingBrightness(10);s.advance(.15);
  assert(rgb(s)[0]>0 && rgb(s)[0]<=26 && rgb(s)[2]>100);
  s.api.repl("setWandRecording(false);");s.advance(.11);
  assert(!rgb(s)[0] && !rgb(s)[1] && rgb(s)[2]>0);
  s.api.repl("global.wandCircleScrolling=false;updateLights();");s.advance(.14);
  assert.deepEqual(rgb(s),[0,0,0]);assert.equal(clocks(s),baseline);
  assert(s.lights.every((v,i)=>!i||v.join()!==s.lights[i-1].join()),"no duplicate writes");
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
  s.api.layeredRecording(false);all.forEach(x=>x.advance(.12));
  const similar=()=>assert(s.lights.at(-1).every((c,i)=>Math.abs(c-old.lights.at(-1)[i])<.08));
  similar();
  all.forEach(x=>x.advance(.6));
  similar();
  s.api.layeredRecording(true);
  all.forEach(x=>x.advance(.12));
  assert(Math.abs(s.lights.at(-1)[0]-quiet.lights.at(-1)[0])<.08,"the pulse never restarts");
  s.api.cornerLight("top-right");
  s.api.repl("global.WAND_UPDATING=true;updateLights();");
  assert.deepEqual(s.lights.at(-1),[.45,.45,.45],"updates still win");
  s.api.teardown();const n=s.lights.length;
  s.api.layeredRecording(false);s.advance(.5);
  assert.equal(s.lights.length,n);
});

test("Activity light follows pointer pace, settles at rest and leaves a steady quiet recording", () => {
  const s=padSense(true);
  s.api.activityLight(true,true);s.advance(.25);
  const dim=rgb(s)[2];
  assert(dim>0 && dim<lights.touchLight.touch[2]);
  const start=s.lights.length;
  s.advance(.5);
  assert.equal(s.lights.length,start);
  for (const speed of [35,700,2600]) {
    s.api.pointerPace(speed);s.advance(.068);
    const value=rgb(s)[2];
    assert(value>dim && value<lights.touchLight.press[2]);
    s.advance(.22);
    assert.equal(rgb(s)[2],dim);
  }
  s.api.touchLight(true,false);s.advance(.2);s.api.pointerPace(3000);s.advance(.08);
  assert.deepEqual(rgb(s),[0,0,0]);
  s.api.touchLight(true,true);s.advance(.1);
  s.api.repl("setHUDOpen(true);setWandRecording(true);");
  s.advance(.3);
  const quiet=rgb(s);
  assert(quiet[0]>0 && quiet[1]>0 && quiet[2]===dim);
  s.api.hudLight("hover");s.advance(.065);
  const hover=rgb(s)[1];
  assert(hover>quiet[1]);
  s.api.hudLight("choose");s.advance(.07);
  assert(rgb(s)[1]>hover);
  s.advance(.4);
  for (let n=0;n<32;n++) {
    s.api.pulseRate("voice",.07+n/10);
    s.api.recordingLevel(0);s.advance(.1);
    assert.deepEqual(rgb(s),quiet);
  }
  for (let n=0;n<4;n++) {s.api.recordingLevel(1);s.advance(.1)}
  assert.equal(rgb(s)[0],Math.round(255*voicePulse.peakPercent/100));
  s.advance(.55);
  assert.deepEqual(rgb(s),quiet);
  s.advance(.63);assert.deepEqual(rgb(s),quiet);
  s.api.repl("setWandRecording(false);setHUDOpen(false);");
  s.advance(.3);
  assert.deepEqual(rgb(s),[0,0,dim]);assert.equal(clocks(s),0);
  s.api.activityLight(false,false);s.advance(.3);
  assert.deepEqual(rgb(s),lights.touchLight.touch);
  s.api.repl("setWandRecording(true);");s.advance(.1);
  const before=rgb(s)[0];s.advance(.8);
  assert(rgb(s)[0]<before/2,"V1 keeps the old pulse");
});

test("Activity V4 keeps everyday movement dimmer and builds blue over a sustained sweep", () => {
  function light(gradual) {
    const s=padSense(true);
    s.api.activityLight(true,true,true,gradual);
    s.advance(.25);
    return s;
  }
  function sweep(s,speed,period=.04) {
    return Array.from({length:10},()=>{
      s.api.pointerPace(speed);
      s.advance(period);
      assert(clocks(s)<=1);
      return rgb(s)[2];
    });
  }
  const speeds=[100,350,700,1400,2600,5000,9000];
  const compare=speeds.map(speed=>[speed,...[false,true].map(v=>sweep(light(v),speed).at(-1))]);
  console.log("Pointer speed, V3 and V4 blue (0–255)",JSON.stringify(compare));
  for(const [i,[speed,old,now]] of compare.entries()){
    assert(now>33 && now<=old, String(speed));
    if(i)assert(now>compare[i-1][2]);
  }
  assert(compare[2][2]<80 && compare.at(-1)[2]>190);
  for(const period of [.04,.05,.07]) {
    const s=light(true), rest=rgb(s)[2], fast=sweep(s,12000,period);
    assert(fast[0]>rest && fast[0]<75);
    assert(fast[2]>fast[0] && fast[2]<fast.at(-1));
    assert.deepEqual(fast,[...fast].sort((a,b)=>a-b));
    assert(fast.at(-1)<=lights.touchLight.press[2]);
    s.advance(.3);
    assert.equal(rgb(s)[2],rest);
    assert.equal(clocks(s),0);
    assert.equal(sweep(s,12000,period)[0],fast[0]);
    s.api.touchLight(true,false);s.advance(.25);
    assert.deepEqual(rgb(s),[0,0,0]);
    s.api.touchLight(true,true);s.advance(.25);
    assert.equal(sweep(s,12000,period)[0],fast[0]);
    s.api.activityLight(true,true,true,false);s.advance(.25);
    assert.equal(sweep(s,700,period).at(-1),compare[2][1]);
  }
  const states=[false,true].map(v=>{
    const s=light(v);
    s.api.repl("setHUDOpen(true);setWandRecording(true);");
    s.api.hudLight("choose");
    s.api.recordingLevel(.6);
    s.advance(.35);
    return s.lights;
  });
  assert.deepEqual(...states);
});

// The fifth argument is Latest. Leaving it out is the version before it.
function activity(...latest) {
  const s=padSense(true);
  s.api.activityLight(true,true,true,true,...latest);
  s.advance(.25);
  return s;
}
const menuGreen=f=>Math.round(lights.cornerLight["bottom-left"][1]*f);

test("Latest dims the mouse light only beside an open menu or a recording", () => {
  const old=activity(), s=activity(true), both=[old,s];
  const {touch,press}=lights.touchLight, rest=Math.round(touch[2]*.55);
  for(const x of both){
    x.frames(8,1);x.frames(30,0);
    for(let i=0;i<8;i++){x.api.pointerPace(5000);x.advance(.04)}
    x.advance(.3);
  }
  assert.deepEqual(s.lights,old.lights,"the mouse light alone is unchanged");
  const peak=x=>{const n=x.lights.length;x.frames(8,1);x.frames(30,0);return Math.max(...x.lights.slice(n).map(v=>Math.round(v[2]*255)))};
  for(const x of both){x.api.repl("setHUDOpen(true);");x.advance(.3)}
  assert.deepEqual(rgb(old),[0,menuGreen(.53),rest]);
  assert.deepEqual(rgb(s),[0,menuGreen(.53),Math.round(rest/4)]);
  assert.equal(peak(old),press[2]);
  assert.equal(peak(s),Math.round(press[2]/4),"a click still shows, under the green");
  for(const x of both){x.api.repl("setHUDOpen(false);");x.advance(.3)}
  assert.deepEqual(rgb(s),[0,0,rest],"full mouse light returns with the menu closed");
  for(const percent of [10,65,100]){
    for(const x of both){x.api.recordingBrightness(percent);x.api.repl("setWandRecording(true);");x.advance(.5)}
    assert.equal(rgb(s)[2],rgb(s)[0],"a resting finger is no brighter than quiet red");
    assert.equal(rgb(s)[0],rgb(old)[0]);
    // The same click on both also lines up their light clocks for the speech.
    assert.equal(peak(old),press[2]);
    assert(peak(s)>rgb(s)[2],"a click still shows");
    for(let i=0;i<20;i++){
      for(const x of both){x.api.recordingLevel(.5+.5*Math.sin(i));x.advance(.1)}
      assert.equal(rgb(s)[0],rgb(old)[0],"speech keeps its exact red");
    }
    for(const x of both){x.api.repl("setWandRecording(false);");x.advance(.3)}
    assert.deepEqual(rgb(s),rgb(old));
  }
});

test("Latest keeps the scroll pulse's timing in a mix and never jumps when the mix ends", () => {
  const old=activity(), s=activity(true), both=[old,s];
  for(const x of both){x.api.repl("setHUDOpen(true);global.wandCircleScrolling=true;updateLights();");x.advance(.3)}
  const seen=[];
  for(let i=0;i<30;i++){
    for(const x of both)x.advance(.05);
    assert(Math.abs(rgb(s)[2]-rgb(old)[2]/4)<=2,rgb(s)+" "+rgb(old));
    seen.push(rgb(s)[2]);
  }
  assert(Math.max(...seen)>Math.min(...seen)*3,"still a clear pulse");
  const before=rgb(s)[2];
  s.api.repl("setHUDOpen(false);");
  assert(rgb(s)[2]<=before*1.5+1,"it fades up to full strength");
  s.advance(.8);
  assert(Math.max(...s.lights.slice(-20).map(v=>v[2]*255))>100);
});

test("Latest gives one green pulse per highlighted item and one steady glow for a sweep", () => {
  const s=activity(true);
  s.api.repl("setHUDOpen(true);");s.advance(.3);
  const quiet=rgb(s), rest=menuGreen(.53), green=()=>rgb(s)[1];
  assert.equal(quiet[1],rest);
  for(let i=0;i<4;i++){
    s.api.hudLight("selection");s.advance(.065);
    assert.deepEqual(rgb(s),[quiet[0],menuGreen(.85),quiet[2]],"green alone");
    s.advance(.195);
    assert.deepEqual(rgb(s),quiet,"settled before the next item");
  }
  s.advance(.3);
  let settled;
  for(let i=0;i<12;i++){
    if(i===2)settled=s.lights.length;
    s.api.hudLight("selection");s.advance(.12);
    if(i>=1)assert.equal(green(),menuGreen(.70));
  }
  assert.equal(s.lights.length,settled,"a sweep holds one glow without more light commands");
  s.advance(.38);
  assert.deepEqual(rgb(s),quiet);assert.equal(clocks(s),0);
});

test("Latest: a click outranks the selection pulse and nothing is replayed", () => {
  const s=activity(true);
  s.api.repl("setHUDOpen(true);");s.advance(.3);
  const quiet=rgb(s), green=()=>rgb(s)[1];
  s.api.hudLight("selection");s.advance(.03);
  s.api.hudLight("choose");s.advance(.07);
  assert.equal(green(),menuGreen(1));
  s.api.hudLight("selection");s.advance(.05);
  assert.equal(green(),menuGreen(1),"a highlight moved by the click cannot dim it");
  s.advance(.08);s.api.hudLight("release");
  const n=s.lights.length;s.advance(.4);
  const after=s.lights.slice(n).map(v=>v[1]);
  assert(after.every((v,i)=>!i||v<=after[i-1]),"the release is not a second flash");
  assert.deepEqual(rgb(s),quiet);
  s.api.hudLight("selection");
  s.api.repl("setHUDOpen(false);");s.advance(.3);
  const closed=s.lights.length;
  s.api.hudLight("selection");s.advance(.3);
  assert.equal(s.lights.length,closed,"a late item cannot light a closed menu");
  s.api.repl("setHUDOpen(true);");s.advance(.3);
  assert.equal(Math.max(...s.lights.slice(closed).map(v=>Math.round(v[1]*255))),quiet[1]);
  const old=activity();
  old.api.repl("setHUDOpen(true);");old.advance(.3);
  const before=old.lights.length;
  old.api.hudLight("selection");old.advance(.3);
  assert.equal(old.lights.length,before,"earlier versions ignore the new cue");
  old.api.hudLight("hover");old.advance(.065);
  assert.equal(rgb(old)[1],menuGreen(.77));
});

test("Activity V3 lowers quiet red alone, follows the same meter and does not resend a held level", () => {
  for (const peak of [voicePulse.minimumPercent,65,100]) {
    const sent=[];
    for (const latest of [false,true]) {
      const s=padSense(true);
      s.api.recordingBrightness(peak);
      s.api.activityLight(true,true,latest);
      s.api.repl("setHUDOpen(true);setWandRecording(true);");s.advance(.4);
      const quiet=rgb(s), idle=s.lights.length;
      assert.equal(quiet[0],Math.max(1,Math.round(255*peak/100*(latest?voicePulse.quietRatio:voicePulse.floorRatio))));
      for(let i=0;i<30;i++) {s.api.recordingLevel(0);s.advance(.1)}
      assert.equal(s.lights.length,idle);
      for(let i=0;i<50;i++){
        s.api.recordingLevel(.5+.5*Math.sin(i*.73));s.advance(.1);
        assert.deepEqual(rgb(s).slice(1),quiet.slice(1));
      }
      sent.push(s.lights.length-idle);
      for(let i=0;i<6;i++){s.api.recordingLevel(1);s.advance(.1)}
      // At 10%, a smoothly approached 25.5 remains just below the rounding tie.
      assert(Math.abs(rgb(s)[0]-255*peak/100)<=0.5);
      if(peak===65)assert.equal(rgb(s)[0],166);
      s.advance(.7);assert.deepEqual(rgb(s),quiet);
      s.api.repl("setWandRecording(false);");s.advance(.5);
      assert.equal(rgb(s)[0],0);
    }
    assert(sent.every(n=>n<=100));
    if(peak===65)console.log("5 seconds of simulated speech, V2 and V3 light commands",sent);
  }
});
