/*
 * Sense host for the canonical Puck program ("virtual Puck").
 *
 * The XIAO nRF52840 Sense runs its own complete saved firmware (wand_sense.ino)
 * that only reports buttons and motion and obeys light/sensor/sleep commands.
 * Ethan's gestures stay in the one canonical implementation: the unchanged Puck
 * base program, mode bridge and power policy run here, on the Mac, through the
 * website's Espruino shim (docs/sim/espruino.js). Nothing in this file decides a
 * gesture. It supplies real pins, real gravity and gyro readings, real timers,
 * the status light, sensor power and button-wake standby. The touch profile
 * overrides only the old button-follow choice; shared drag/scroll recognition
 * remains in the canonical bridge and native receiver.
 *
 * Load order in one realm: docs/sim/espruino.js, then this file. The native
 * side supplies `native` with: now(), schedule(id, ms, repeat), cancel(id),
 * text(line), light(r, g, b), imu(mode), sleep(manual), log(text).
 * No gesture timing is buffered: every reading is applied as soon as it arrives.
 */
(function (root) {
  "use strict";

  // Logical control mask, matching the Puck @IMU mask: mouse button 1, HUD button 2,
  // speech button 4.
  var PINS = [["D1", 1], ["D2", 2], ["D30", 4]];
  // RGB from wand.json, converted once to the virtual LED levels.
  // BEGIN GENERATED TOUCH LIGHT
  var TOUCH_LIGHT = {"touch": [0, 0, 60], "press": [0, 0, 220]};
  var CORNER_LIGHT = {"top-left": [255, 45, 140], "top-right": [0, 255, 200], "bottom-left": [0, 240, 0], "bottom-right": [38, 0, 0]};
  var VOICE_PULSE = {"cycleMs": 2000, "stepMs": 50, "floorRatio": 0.15, "quietRatio": 0.024, "peakPercent": 65, "minimumPercent": 10};
  // END GENERATED TOUCH LIGHT
  Object.keys(CORNER_LIGHT).forEach(function (key) {
    CORNER_LIGHT[key] = CORNER_LIGHT[key].map(function (channel) { return channel / 255; });
  });
  Object.keys(TOUCH_LIGHT).forEach(function (key) {
    TOUCH_LIGHT[key] = TOUCH_LIGHT[key].map(function (channel) { return channel / 255; });
  });

  // Immutable comparison colours in historical order. The generated
  // current palette above stays the sole owner of ordinary layered feedback.
  var EARLIER_TOUCH_LIGHTS = [{"touch": [0, 78, 180], "touchAndPress": [0, 235, 121], "press": [103, 0, 224]}, {"touch": [0, 192, 0], "touchAndPress": [0, 201, 244], "press": [103, 0, 224]}, {"touch": [0, 201, 244], "touchAndPress": [0, 0, 170], "press": [28, 0, 170]}];
  EARLIER_TOUCH_LIGHTS.forEach(function (palette) {
    Object.keys(palette).forEach(function (key) {
      palette[key] = palette[key].map(function (channel) { return channel / 255; });
    });
  });

  function create(G, native) {
    var priorTouch;
    var timers = {}, nextTimer = 1, dead = false, booting = true, bootErrors = 0;
    var override; // Device-aligned reading time while one telemetry frame is applied.
    var previousMask = 0, mousePressAt;
    var linkUp = false, imuMode = -1, lastLight = "", lastDelivered = -Infinity;
    var batteryVolts, batteryPercent;
    var lightOwnerPins = { mouse: "D1", scroll: "D1", hud: "D2", app: "D2" };
    var pulseTimer, scrollStarted, scrollBlue, voiceStarted, voicePeak = VOICE_PULSE.peakPercent, voiceLevels, voiceRed = 0, voiceTouch = 0, voiceSampled;
    var lightDemoTimer, lightDemoStarted = 0, lightDemoContext;
    var clickLightTimer, clickBlue = 0;
    var touchLightEnabled = false, padTouched = false, corner = "";
    // Ethan wants every key recognisable, even when a tap fits in one
    // report. Give only the LED a minimum duration. No input or command waits.
    var cue, cueTimer;
    var mouseUntil = 0, hudUntil = 0, speechUntil = 0;
    // A very quick tap should still light the key. These deadlines are for
    // light only. The switch and the motion path never wait for a fade.
    function noteKey(mask) {
      if (!G.wandHasTouchFollow || !feedbackAllowed() || lightDemoTimer !== undefined) return;
      var until = native.now() + .060;
      if ((mask & 1) && touchLightEnabled) mouseUntil = until;
      if (mask & 2) hudUntil = until;
      if ((mask & 4) && !G.wandRecording) speechUntil = until;
    }
    function clearCue() {
      if (cueTimer !== undefined) host.clearTimeout(cueTimer);
      cueTimer = cue = undefined;
    }
    var layered = true;
    function keyCue(rgb, ms) {
      clearCue();
      if (!feedbackAllowed() || lightDemoTimer !== undefined) return;
      cue = rgb;
      cueTimer = host.setTimeout(function () { cueTimer = cue = undefined; sync(); }, ms || 120);
    }
    var drawing;
    function drawingLight(rgb) {
      if (dead) return;
      drawing = rgb < 0 ? undefined : [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
      if (drawing) clearCue();
      sync();
    }
    function cornerLight(position) {
      if (dead || corner === position) return;
      corner = Object.prototype.hasOwnProperty.call(CORNER_LIGHT,position) ? position : "";
      if (corner === "bottom-left") noteKey(2);
      else if (corner === "bottom-right") noteKey(4);
      else if (corner) keyCue(CORNER_LIGHT[corner]);
      sync();
    }

    var host = {
      now: function () { return override !== undefined ? override : native.now(); },
      setTimeout: function (fn, ms) { var id = nextTimer++; timers[id] = { fn: fn, repeat: false }; native.schedule(id, Math.max(0, +ms || 0), false); return id; },
      setInterval: function (fn, ms) { var id = nextTimer++; timers[id] = { fn: fn, repeat: true }; native.schedule(id, Math.max(1, +ms || 0), true); return id; },
      clearTimeout: function (id) { if (timers[id]) { delete timers[id]; native.cancel(id); } },
      clearInterval: function (id) { if (timers[id]) { delete timers[id]; native.cancel(id); } },
      emit: function (events) {
        if (dead) return;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          // The HID mouse path does not exist on the Sense; the receiver's
          // handshake replaces mouse.send with @WAND UART lines before use.
          if (e.type !== "line") continue;
          if (/^Uncaught /.test(e.text)) { if (booting) bootErrors++; native.log(e.text); }
          if (booting) continue; // A boot is not a connection: the receiver hears nothing until its handshake.
          native.text(e.text, host.now());
        }
      },
      onError: function () {},
      afterDispatch: function () { sync(); }
    };
    var device = root.WandEspruino.install(G, host);

    // Real sensor power: Puck.accelOn(1.6) is accelerometer-only, >=12.5 Hz adds the gyro.
    var accelOn = G.Puck.accelOn, accelOff = G.Puck.accelOff;
    G.Puck.accelOn = function (rate) { accelOn(rate); setIMU((rate || 12.5) >= 12.5 ? 2 : 1); };
    G.Puck.accelOff = function () { accelOff(); setIMU(0); };
    // sensorHold: the receiver's debug pause keeps full-rate readings flowing to
    // the dashboard; deliver() still follows the program's own requested rate.
    var sensorHold = false, sentIMU;
    function setIMU(mode) { if (mode !== imuMode) { imuMode = mode; sendIMU(); } }
    function sendIMU() { var m = sensorHold ? 2 : imuMode; if (!dead && m >= 0 && m !== sentIMU) { sentIMU = m; native.imu(m); } }

    // Real link and button-wake standby. NRF.sleep() on the Puck stops the radio;
    // on the Sense it asks the saved firmware for button-wake power-off.
    G.NRF.getSecurityStatus = function () { return { connected: linkUp }; };
    G.NRF.sleep = function () { if (!dead && !booting) native.sleep(!!G.wandPowerManual); };
    G.NRF.wake = function () {};
    G.NRF.getBattery = function () { return batteryVolts; };
    G.E.getBattery = function () { return batteryPercent; };

    function lightContext() {
      return [G.wandLastLightState, !!G.wandRecording, padTouched, G.digitalRead(G.D1), G.digitalRead(G.D2), G.digitalRead(G.D30)].join(":");
    }
    function stopLightDemo(reason) {
      if (lightDemoTimer === undefined) return;
      host.clearInterval(lightDemoTimer); lightDemoTimer = undefined;
      native.log("LIGHT_DEMO_" + reason);
    }
    function feedbackAllowed() {
      return !dead && !booting && linkUp && !G.WAND_UPDATING && G.wandMotionReady !== false &&
        !G.calibrationLit && G.wandLastLightState !== "calibration" && !G.wandDeskSleeping && !G.wandPowerStandby && G.wandPowerWarnPhase === undefined;
    }
    function lightDemoAllowed() {
      return feedbackAllowed() && ["idle", "mouse", "hud", "app", "recording", "scroll"].indexOf(G.wandLastLightState) >= 0;
    }
    function stopClickLight() {
      if (clickLightTimer !== undefined) host.clearTimeout(clickLightTimer);
      clickLightTimer = undefined;
    }
    // Ethan wants voice to pulse in red without ever looking switched off.
    // Sample a single clock on light ticks, never on the motion clock. A late
    // tick jumps to the current phase instead of replaying old brightnesses.
    // The old fade stays available for comparison. Use one phase for both
    // options. Switching the display must not restart the recording pulse.
    // A quiet outline can take fourteen seconds per lap. Keep a recognisable
    // recording beat even then. Zero or a stale feed restores the old cycle.
    // The existing light clock samples both channels. Integrate the old
    // speed before changing it so a mid-fade change never jumps or queues.
    function beat(hz) { return { at: 0, phase: 0, base: hz, hz: hz, until: 0 }; }
    var redBeat = beat(1000 / VOICE_PULSE.cycleMs), blueBeat = beat(1 / 0.8);
    function startBeat(b, now) { b.at = now; b.hz = b.base; b.phase = b.until = 0; }
    function phase(b, now) {
      var dt = Math.max(0, now - b.at), live = Math.max(0, Math.min(now, b.until) - b.at);
      b.phase = (b.phase + live * b.hz + (dt - live) * b.base) % 1;
      b.at = now;
      return b.phase;
    }
    // Keep only the latest loudness, never audio or a stream of readings.
    // Input cannot light the LED or schedule work. The existing light clock
    // samples this target after the recording state has won priority.
    // Ethan: dim at rest, brighter as the actual pointer travels. No
    // position history, and no additional timer or BLE writer. V1 preserves
    // the old outline-driven recording pulse for session comparisons.
    var meter, reactive = false, steadyVoice = false, quietRed = false;
    var pace = 0, paceUntil = 0, menuUntil = 0, menuCue = "", menuNext = 0;
    var gradualBlue = false;
    // Latest only: a mouse light that gives way in a mix, and a green pulse
    // for each newly highlighted item. Absent keeps every earlier version.
    var balanced = false, blueShare = 1, blipUntil = 0, sweepUntil = 0;
    function activityLight(enabled, steady, dimSilence, gradual, mixed) {
      mixed = !!enabled && !!mixed;
      if (dead || (reactive === !!enabled && steadyVoice === !!steady && quietRed === !!dimSilence && gradualBlue === !!gradual && balanced === mixed)) return;
      gradualBlue = !!gradual; balanced = mixed;
      reactive = !!enabled; steadyVoice = !!steady; quietRed = !!dimSilence;
      pace = paceUntil = menuUntil = menuNext = sweepUntil = 0;
      if (voiceStarted !== undefined) sampleVoice();
      sync();
    }
    function pointerPace(speed) {
      if (!reactive || !feedbackAllowed() || !touchLightEnabled || priorTouch ||
          !(padTouched || (previousMask & 1)) || typeof speed !== "number" || !isFinite(speed) || speed <= 0) return;
      // Ethan wants a gradual rise even when the first move is very fast.
      // Keep the 48 steps, immediate first response and existing light clock.
      // Only movement blue gets a speed curve and a limit on how fast it rises.
      var now = native.now();
      if (gradualBlue) {
        var live = now < paceUntil, elapsed = live ? Math.max(0, now - (paceUntil - 0.09)) : 0.04;
        var target = speed / Math.max(speed + 720, Math.hypot(speed, 3500));
        pace = Math.round(48 * Math.min(target, (live ? pace : 0) + elapsed / 0.24)) / 48;
      } else pace = Math.round(48 * speed / (speed + 720)) / 48;
      paceUntil = now + 0.09;
      sync();
    }
    function menuLit() { return G.hudOpen || (G.wandAppMode && !G.wandReviewFiles); }
    // Ethan wants "a little pulse" as he moves between items, "not just when
    // I click things". One new item gives one short green blip. Items under a
    // quarter second apart share a softer glow instead, so a sweep never
    // strobes. A cue shows as it arrives or not at all. None are replayed.
    function hudLight(kind) {
      if (!reactive || !feedbackAllowed()) return;
      var now = native.now(), chosen = kind === "choose" || kind === "activate" || kind === "release";
      if (kind === "selection") {
        // The click owns the light. A highlight it moves is not a new choice.
        if (!balanced || !menuLit() || (menuCue === "choose" && now < menuNext)) return;
        var sweeping = now < sweepUntil;
        if (!sweeping) blipUntil = now + 0.085;
        menuCue = kind;
        menuUntil = sweeping ? now + 0.25 : blipUntil;
        menuNext = sweepUntil = now + 0.25;
        sync();
        return;
      }
      if (!chosen && kind !== "hover" && kind !== "navigate") return;
      if (now < menuNext && (!chosen || menuCue === "choose")) return;
      menuCue = chosen ? "choose" : "hover";
      // A click is the longest and brightest cue. In Latest its press and
      // ordinary release count as one, so it never flashes twice.
      menuUntil = now + (chosen ? (balanced ? 0.18 : 0.14) : 0.085);
      menuNext = now + (chosen && balanced ? 0.26 : 0.18);
      sync();
    }
    function recordingLevel(level) {
      if (level === null) { meter = undefined; return true; }
      if (dead || !layered || !G.wandHasTouchFollow || !G.wandRecording || voiceStarted === undefined ||
          typeof level !== "number" || !isFinite(level) || level < 0 || level > 1) return false;
      if (!meter) meter = {};
      meter.target = level;
      meter.at = native.now();
      return true;
    }
    function pulseRate(channel, speed) {
      if (dead || typeof speed !== "number" || !isFinite(speed) || speed < 0) return false;
      var voice = channel === "voice", now = native.now();
      if (voice ? voiceStarted === undefined : channel !== "scroll" || scrollStarted === undefined) return false;
      // The Receiver sends zero on disabling activity pulses.
      if (voice && speed === 0) meter = undefined;
      var b = voice ? redBeat : blueBeat;
      phase(b, now);
      b.hz = speed === 0 ? b.base : voice ? Math.max(1, Math.min(2.5, speed)) : Math.min(2.5, 0.42 + speed / 55);
      b.until = now + (voice ? 2 : 1);
      return true;
    }
    function sampleVoice() {
      var now = native.now(), wave = (1 + Math.cos(2 * Math.PI * phase(redBeat, now))) / 2;
      var calm = steadyVoice && layered && G.wandHasTouchFollow;
      if (calm) wave = 0;
      if (meter) {
        var age = now - meter.at;
        if (age >= 0.4) meter = undefined;
        else {
          // Follow syllables quickly and let them fade a little more slowly.
          // A stale level fades to a steady, visible recording floor.
          // The older version keeps its small beat in silence.
          if (meter.shown === undefined) meter.shown = wave;
          var change = meter.target - meter.shown;
          meter.shown += change * (1 - Math.exp(-Math.max(0, now - voiceSampled) / (change > 0 ? 0.04 : 0.09)));
          wave += (meter.shown - wave) * (calm ? 1 : 0.84) * Math.min(1, (0.4 - age) / 0.16);
        }
      }
      var ease = Math.max(0, now - voiceSampled) / 0.25;
      voiceTouch = padTouched ? Math.min(1, voiceTouch + ease) : Math.max(0, voiceTouch - ease);
      voiceSampled = now;
      // Ethan wants the change as he speaks to be visible out of the corner
      // of his eye. Keep at least one red step even at the lowest peak.
      var floor = calm && quietRed ? Math.max(100 / (255 * voicePeak), VOICE_PULSE.quietRatio) : VOICE_PULSE.floorRatio;
      var pulse = floor + (1 - floor) * wave, blue = (1 - wave) * (1 - wave);
      voiceRed = capped(pulse);
      voiceLevels = [pulse + voiceTouch * (1 - blue - pulse), 0, voiceTouch * blue].map(capped);
    }
    function capped(level) { return Math.round(255 * voicePeak / 100 * level) / 255; }
    var lastTarget, priorityLight = true, shown = [0, 0, 0], fades = [null, null, null], cadence = 0, lightTick = false;
    function writeLight(levels) {
      var key = levels.join(",");
      if (key === lastLight) return;
      shown = levels; lastLight = key;
      native.light(levels[0], levels[1], levels[2]);
    }
    // One envelope per channel, independent of the motion sample rate.
    // Retarget a fade from the last value actually sent, even on a reversal.
    // A pulse keeps moving under the envelope without resetting its phase.
    // Firmware, warning and standby indications retain immediate priority.
    // Ethan: "never instantly change the brightness". — GPT-6.3 Astra
    function show(levels, ordinary) {
      var pulsing = voiceStarted !== undefined || scrollStarted !== undefined;
      // The legacy .45 loading code means orange to Swift. Do not
      // interpolate that sentinel as grey during the handoff.
      var priority = !ordinary || !G.wandHasTouchFollow, restore = priorityLight;
      priorityLight = priority;
      if (priority || restore) {
        lastTarget = undefined; fades = [null, null, null];
        updatePulseClock(pulsing ? VOICE_PULSE.stepMs : 0);
        writeLight(levels);
        return;
      }
      // IMU reports may arrive at 416 Hz. Only a state change or the
      // light clock itself gets to render an intermediate step.
      var voice = voiceStarted !== undefined, scroll = scrollStarted !== undefined;
      if (!lightTick && lastTarget && levels[0] === lastTarget[0] && levels[1] === lastTarget[1] &&
          levels[2] === lastTarget[2] && voice === lastTarget[3] && scroll === lastTarget[4] &&
          layered === lastTarget[5] && voicePeak === lastTarget[6]) return;
      lastTarget = [levels[0], levels[1], levels[2], voice, scroll, layered, voicePeak];
      var now = native.now(), next = [], moving = false;
      for (var i = 0; i < 3; i++) {
        var value = Math.round(levels[i] * 255) / 255, fade = fades[i];
        var wave = i === 0 && voiceStarted !== undefined ? "voice"+voicePeak :
                   i === 2 && scrollStarted !== undefined ? "scroll" + blueShare :
                   i === 2 && voiceStarted !== undefined && !layered && !cue ? "mix" : "";
        var state = wave || value;
        if (!fade || state !== fade.state) {
          // Take a small first step straight away. Reversals keep the
          // current level. A changing ink colour can keep moving its target.
          var start = shown[i], rise = value > start;
          var continuing = fade && fade.duration && !wave &&
            (value - start) * (fade.from - start) < 0;
          if (continuing && typeof fade.state === "number") fade.state = state;
          else fade = fades[i] = { state:state, from:start, at:now,
            initial:fade && fade.duration ? 0 : .15, duration:rise ? .048 : .080 };
          if (start === value && !wave) fade.duration = 0;
        }
        if (fade.duration) {
          var t = Math.min(1, (now - fade.at + .000001) / fade.duration);
          if (t >= 1) fade.duration = 0;
          else {
            moving = true;
            if (!lightTick && now !== fade.at) { next[i] = shown[i]; continue; }
            t = fade.initial + (1 - fade.initial) * t;
            value = Math.round(255 * (fade.from + (value - fade.from) * t * t * (3 - 2 * t))) / 255;
          }
        }
        next[i] = value;
      }
      var transient = now < paceUntil || now < menuUntil || now < mouseUntil || now < hudUntil || now < speechUntil;
      updatePulseClock(moving || transient ? 16 : pulsing ? VOICE_PULSE.stepMs : 0);
      writeLight(next);
    }
    // One light clock. The centre button pulses blue with scrolling. Starting either channel keeps the other's phase.
    // The HUD stays green even after the opening key is released. — GPT-6.3 Astra
    function sampleScroll() {
      var wave = (1 + Math.cos(2 * Math.PI * phase(blueBeat, native.now()))) / 2;
      scrollBlue = Math.round(255 * (0.12 + 0.74 * wave)) / 255;
    }
    // One RGB package. Left = HUD, centre = mouse, right = Agent Flow.
    // The bridge labels a pending key "hud" or "recording" too. Only the
    // confirmed menu and recording states earn bright green or pulsing red.
    function inputLights(voice, scrolling, fallback) {
      var now = native.now(), left = CORNER_LIGHT["bottom-left"][1];
      var menu = menuLit(), dim = TOUCH_LIGHT.touch[2] * 0.55;
      var pending = (previousMask & 2) || corner === "bottom-left" || now < hudUntil;
      var request = (previousMask & 4) || corner === "bottom-right" || now < speechUntil;
      var click = (previousMask & 1) || now < mouseUntil;
      var green = menu ? left : pending ? left / 4 : 0;
      var red = voice ? voiceRed : request ? CORNER_LIGHT["bottom-right"][0] : 0;
      var blue = scrolling ? scrollBlue : touchLightEnabled ?
        (click ? TOUCH_LIGHT.press[2] : padTouched ? TOUCH_LIGHT.touch[2] : 0) : fallback;
      if (reactive) {
        if (menu) green = left * (now >= menuUntil ? .53 : menuCue === "choose" ? 1 :
          menuCue !== "selection" ? .77 : now < blipUntil ? .85 : .70);
        if (!scrolling && touchLightEnabled && !priorTouch) {
          if (!click && !padTouched) paceUntil = 0;
          else if (now >= mouseUntil)
            blue = dim + (TOUCH_LIGHT.press[2] - dim) * (now < paceUntil ? pace : 0);
        }
      }
      // Ethan: "the blue overpowers the other lights". On its own the mouse
      // light keeps its full range. Beside an open menu it gets a quarter.
      // Beside a recording, a resting finger is only as bright as quiet red,
      // at any recording brightness. Touch, speed, clicks and the scroll pulse
      // share one multiplier, so their contrast and timing stay the same.
      if (balanced && (voice || menu) && !priorTouch && (scrolling || touchLightEnabled)) {
        blueShare = voice ? capped(VOICE_PULSE.quietRatio) / dim : .25;
        blue = Math.round(255 * blue * blueShare) / 255;
      }
      // The optional upper keys retain their own acknowledgements. Drawing
      // owns the tip colour. During voice capture red always keeps its phase.
      var extra = corner.indexOf("top-") === 0 ? CORNER_LIGHT[corner] : cue;
      if (drawing && !voice) return drawing;
      // Older colours needed the whole RGB lamp. Only use them for a
      // solitary touch or press. Other channels always own their feedback.
      if (priorTouch && touchLightEnabled && !drawing && !extra && !voice && !scrolling &&
          !pending && !menu && !request && !corner && (click || padTouched)) {
        return click ? (padTouched ? priorTouch.touchAndPress : priorTouch.press) : priorTouch.touch;
      }
      if (extra && !drawing && !scrolling && !menu) {
        if (!voice) return extra;
        if (cue) { green = Math.max(green, extra[1]); blue = Math.max(blue, extra[2]); }
      }
      return [red, green, blue];
    }
    function layeredRecording(enabled) {
      if (dead || layered === !!enabled) return;
      layered = !!enabled;
      if (meter) { meter = undefined; sampleVoice(); }
      sync();
    }
    function updatePulseClock(ms) {
      if (cadence === ms) return;
      if (pulseTimer !== undefined) host.clearInterval(pulseTimer);
      pulseTimer = undefined; cadence = ms;
      if (!ms) return;
      pulseTimer = host.setInterval(function () {
        if (voiceStarted !== undefined) sampleVoice();
        if (scrollStarted !== undefined) sampleScroll();
        lightTick = true;
        try { sync(); } finally { lightTick = false; }
      }, ms);
    }
    function recordingBrightness(percent) {
      if (dead || !Number.isInteger(percent) || percent < VOICE_PULSE.minimumPercent || percent > 100) return;
      voicePeak = percent;
      if (voiceStarted !== undefined) { sampleVoice(); sync(); }
    }
    // Ethan's sent-click acknowledgement: dip an already-blue mouse light,
    // otherwise briefly show dim blue outside voice recording. Only
    // outgoing RGB changes; the current mode is restored from live state.
    function clickLight() {
      // A sent-click dip after release would hide a finger still on the pad.
      if (G.wandRecording || touchLightEnabled || !lightDemoAllowed() || lightDemoTimer !== undefined) return false;
      stopClickLight();
      clickBlue = G.wandLastLightState === "mouse" ? 0.025 : 0.25;
      clickLightTimer = host.setTimeout(function () { clickLightTimer = undefined; sync(); }, 90);
      sync(); native.log("CLICK_LIGHT"); return true;
    }
    // Ethan's "hovering" means actual pad contact. The receiver has already
    // checked freshness. The existing logical mouse bit supplies the switch,
    // independent of scroll classification, pointer follow and action pause.
    function touchLight(enabled, touched, version) {
      if (dead) return;
      priorTouch = Number.isInteger(version) && version >= 1 && version <= EARLIER_TOUCH_LIGHTS.length ?
        EARLIER_TOUCH_LIGHTS[version - 1] : undefined;
      touchLightEnabled = !!enabled && !!G.wandHasTouchFollow;
      padTouched = touchLightEnabled && !!touched;
      if (touchLightEnabled) stopClickLight();
      else { mouseUntil = 0; if (cue === TOUCH_LIGHT.press) clearCue(); }
      sync();
    }
    // An explicitly requested, bounded hardware demonstration. Only the emitted
    // RGB value changes: canonical mode state, controls and stored firmware do not.
    function lightDemo(on) {
      if (!on) { stopLightDemo("CANCELLED"); sync(); return true; }
      if (G.wandRecording || !lightDemoAllowed() || lightDemoTimer !== undefined) return false;
      lightDemoStarted = native.now(); lightDemoContext = lightContext();
      lightDemoTimer = host.setInterval(sync, 50);
      native.log("LIGHT_DEMO_STARTED"); sync(); return true;
    }
    function sync() {
      if (dead) return;
      blueShare = 1; // inputLights lowers it again for a mix.
      var mode = G.wandLastLightState;
      // The shared Puck bridge also calls an unconfirmed physical speech
      // press "recording". Only the actual Agent Flow signal earns red here.
      var pendingVoice = mode === "recording" && !G.wandRecording;
      if (pendingVoice) mode = G.moveLatched ? "mouse" : "idle";
      // The original mode label may be HUD or scroll during dictation.
      // The real voice signal owns the pulse, even through a HUD transition.
      if (cue && !feedbackAllowed()) clearCue();
      var voice = G.wandRecording && feedbackAllowed();
      var scrolling = mode === "scroll" && feedbackAllowed() && lightDemoTimer === undefined;
      if (scrolling && scrollStarted === undefined) { scrollStarted = native.now(); startBeat(blueBeat, scrollStarted); sampleScroll(); }
      if (!scrolling) scrollStarted = undefined;
      if (!feedbackAllowed()) mouseUntil = hudUntil = speechUntil = paceUntil = menuUntil = sweepUntil = 0;
      if (!G.hudOpen && !G.wandAppMode) menuUntil = menuNext = sweepUntil = 0;
      if (voice) {
        if (voiceStarted === undefined) {
          stopClickLight();
          stopLightDemo("CANCELLED");
          speechUntil = 0; // The real pulse supersedes the request.
          if (!layered) clearCue();
          voiceStarted = voiceSampled = native.now();
          startBeat(redBeat, voiceStarted);
          voiceTouch = 0; // Recording always announces itself in red first.
          sampleVoice();
        }
        var recording = layered && G.wandHasTouchFollow ? inputLights(true, scrolling, 0) :
          !layered && cue ? cue.map(capped) : voiceLevels;
        show(recording, true);
        return;
      }
      if (voiceStarted !== undefined) { voiceStarted = meter = undefined; if (!layered) clearCue(); }
      var levels = [G.LED1.level, G.LED2.level, G.LED3.level].map(function (v) { return Math.max(0, Math.min(1, Number(v) || 0)); });
      if (pendingVoice && feedbackAllowed()) levels = [0, 0, mode === "mouse" ? 1 : 0];
      // Ethan: keep a dim version of the current mode, then brighten it while
      // that mode's own button is held. The canonical bridge still chooses the
      // mode and hue; this Sense output adapter only changes brightness.
      // Power warnings write the LEDs directly and must retain their full flash.
      if (scrolling) levels = [0, 0, scrollBlue];
      var owner = lightOwnerPins[mode];
      if (!scrolling && owner && linkUp && !booting && G.wandPowerWarnPhase === undefined && !G.wandPowerStandby && G.digitalRead(G[owner])) {
        levels = levels.map(function (v) { return v * 0.35; });
      }
      if (lightDemoTimer !== undefined) {
        var elapsed = native.now() - lightDemoStarted;
        if (!lightDemoAllowed() || lightContext() !== lightDemoContext) stopLightDemo("CANCELLED");
        else if (elapsed >= 8) stopLightDemo("FINISHED");
        else if (elapsed < 1) levels = [1, 0, 0];
        else if (elapsed < 2) levels = [0, 1, 0];
        else if (elapsed < 3) levels = [0, 0, 1];
        else {
          var brightness = elapsed < 5 ? .15 + .85 * (elapsed - 3) / 2 : elapsed < 7 ? 1 - .85 * (elapsed - 5) / 2 : .15;
          levels = [brightness, brightness, brightness];
        }
      }
      if (clickLightTimer !== undefined) {
        if (!lightDemoAllowed()) stopClickLight();
        else levels = [0, 0, clickBlue];
      }
      var ordinary = lightDemoTimer === undefined && feedbackAllowed();
      if (ordinary && G.wandHasTouchFollow && !G.wandReviewFiles) {
        levels = inputLights(false, scrolling, mode === "mouse" || clickLightTimer !== undefined ? levels[2] : 0);
      } else if (ordinary) {
        if (drawing) levels = drawing;
        else if (corner && (!scrolling || cue)) levels = CORNER_LIGHT[corner];
        else if (cue && !(previousMask & 1) && !scrolling) levels = cue;
      }
      show(levels, ordinary);
    }

    // Espruino console semantics for the receiver's queue(): Ctrl-C clears pending
    // input, DLE hides echo, and a statement runs once its brackets are complete.
    var pending = "";
    function complete(text) {
      var depth = 0, quote = null, escape = false, line = false, block = false;
      for (var i = 0; i < text.length; i++) {
        var c = text[i], n = text[i + 1];
        if (line) { if (c === "\n") line = false; continue; }
        if (block) { if (c === "*" && n === "/") { block = false; i++; } continue; }
        if (quote) { if (escape) escape = false; else if (c === "\\") escape = true; else if (c === quote) quote = null; continue; }
        if (c === "/" && n === "/") { line = true; i++; continue; }
        if (c === "/" && n === "*") { block = true; i++; continue; }
        if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
        if (c === "{" || c === "(" || c === "[") depth++;
        else if (c === "}" || c === ")" || c === "]") depth--;
      }
      return depth <= 0 && !quote && !block;
    }
    function repl(text) {
      if (dead) return;
      var parts = String(text).split("\n");
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i];
        var cancel = part.lastIndexOf("\u0003");
        if (cancel >= 0) { pending = ""; part = part.slice(cancel + 1); }
        part = part.replace(/\u0010/g, "");
        if (!part.trim() && !pending) continue;
        pending += (pending ? "\n" : "") + part;
        if (complete(pending)) { var code = pending; pending = ""; device.evaluate(code); }
      }
    }

    // Also used after a bridge reload, which resets CONFIG.gain. The caller
    // invokes this once per freshly loaded bridge, never per sensor reading.
    function configurePointer(gain) {
      device.evaluate("CONFIG.ySign=1;global.wandRawBias=undefined;CONFIG.gain*=" + gain + ";");
    }
    function boot(base, bridge, power, zero, runtime, revision, options) {
      var gain = options && isFinite(options.pointerGain) && options.pointerGain >= 0.25 && options.pointerGain <= 4 ? +options.pointerGain : 1;
      device.load(base);
      device.evaluate("global.wandRawPointer=true;global.wandHasTouchFollow=" + (!!(options && options.hasTouchFollow)) + ";");
      // Ethan: the touchpad owns follow; clicks no longer do "stop-state stuff".
      // Keep this Sense-only policy out of the Puck's scarce saved flash. The
      // shared release boundary calls it, with no second gesture classifier.
      // Found and fixed by GPT-6.1 Sol.
      G.mouseUp = G.wandHasTouchFollow ? function () {
        if (G.dragging) { G.dragging = false; G.states.push(0); G.pump(); }
        else if (!(options && options.hasNativeMouseDrag) && !G.wandHostHeldScroll) G.clickTimes(1);
        // A lift or touch during the hold wins. Do not restore old follow or
        // add the former 300 ms follow-resume pause. Native V2/V3 posts clicks.
        G.cancelTapGesture(); G.lastMoveTap = G.getTime();
      } : undefined;
      // The saved Puck boot order: base, bridge, power policy, then the stored zero.
      device.loadFragments(bridge.split("\n").filter(function (l) { return l.indexOf("WAND_MODE_ROUTING_READY") < 0; }).join("\n"));
      // Sense uses independent controls; its legacy80ms chord arbitration is
      // obsolete. Replace the registered callback in its saved scope, without
      // growing or changing the Puck's scarce saved program.
      device.evaluate("onHUDButton.replaceWith(function(){" +
        "if(global.wandPowerInputGuard&&global.wandPowerInputGuard())return;" +
        "if(!digitalRead(HUD_PIN)){hudHeld=true;middlePress();}" +
        "else{if(!hudHeld){updateLights();return;}if(connected)Bluetooth.println('@MIDDLE 0');hudHeld=false;hudReportStarted=false;}" +
        "updateLights();});");
      // Ethan verified horizontal travel, but vertical travel was inverted on
      // this Sense mounting. Apply the shared vertical direction before the
      // receiver's @ZERO configuration: pointer, HUD and scroll stay aligned.
      configurePointer(gain);
      // Ethan's Sense pointer sensitivity (receiver WandSenseTuning): pointer
      // gain only, also before @ZERO. HUD, review and scrolling use angles.

      linkUp = true; // The Sense link already exists; never arm the Puck's offline timers here.
      device.loadFragments(power);
      if (zero) device.evaluate("global.restoreWandCalibration(" + zero + ");");
      var ok = bootErrors === 0 && G.wandMotionReady === true && G.WAND_POWER_POLICY_VERSION === 4 &&
        typeof G.wandEnterDeepStandby === "function" && G.wandPowerWatches && G.wandPowerWatches.length === 3;
      // Never advertise a ready bridge after a failed boot; the receiver then
      // reloads it through its normal checked path or stays unavailable.
      device.evaluate("global.WAND_RUNTIME_VERSION=" + JSON.stringify(runtime) + ";" +
        (ok ? "global.WAND_BRIDGE_REVISION=" + JSON.stringify(revision) + ";" : "") +
        "global.WAND_PERSISTENT_IMAGE='sense-host';global.WAND_UPDATING=false;updateLights();");
      booting = false;
      device.connect(); // Bridge onConnect and power-policy connect handlers, as on a real connection.
      sync();
      return ok;
    }

    // The Receiver already sent mouse-down. End only that press's
    // guard, including when its callback was delivered in a delayed batch.
    // Leave cold start, other keys and release protection untouched.
    function shortenDragPressGuard(time) {
      if (mousePressAt === time && G.wandHasButtonJoltGuard !== false && G.wandSettleUntil > time) {
        G.wandSettleUntil = time;
      }
    }

    // One telemetry frame: button state first (its watches see the same time),
    // then one reading. acc in Puck units (8192 per g), gyro in Puck units (134 per deg/s).
    function deliver(time, mask, acc, gyro) {
      if (dead) return;
      override = time;
      try {
        if (mask !== previousMask) {
          mousePressAt = previousMask === 0 && mask === 1 ? time : undefined;
          noteKey(mask & ~previousMask);
          if (touchLightEnabled && G.wandRecording && !layered && !corner && (mask & 1) && !(previousMask & 1))
            keyCue(TOUCH_LIGHT.press);
          previousMask = mask;
        }
        for (var i = 0; i < PINS.length; i++) device.setPin(PINS[i][0], mask & PINS[i][1] ? 0 : 1);
        // Only bypass the button jolt window. Cold-start readiness
        // and every other motion/control decision retain their own guards.
        if (G.wandHasButtonJoltGuard === false) G.wandSettleUntil = 0;
        if (acc && device.awake) {
          var rate = device.sampleRate || 12.5;
          // Accelerometer-only desk sensing follows the requested low rate.
          if (rate >= 12.5 || time - lastDelivered >= 1 / rate - 0.002) {
            lastDelivered = time;
            var sample = { acc: { x: acc[0], y: acc[1], z: acc[2] } };
            if (rate >= 12.5 && gyro) sample.gyro = { x: gyro[0], y: gyro[1], z: gyro[2] };
            var listeners = G.Puck["#onaccel"];
            listeners = typeof listeners === "function" ? [listeners] : (listeners || []);
            for (var j = 0; j < listeners.length; j++) {
              try { listeners[j](sample); }
              catch (error) { G.print("Uncaught " + (error && error.message ? error.message : String(error))); }
            }
          }
        }
      } finally { override = undefined; sync(); }
    }

    function fire(id) {
      var timer = timers[id];
      if (dead || !timer) return;
      if (!timer.repeat) delete timers[id];
      timer.fn();
    }

    return {
      boot: boot, repl: repl, deliver: deliver, fire: fire, configurePointer: configurePointer, lightDemo: lightDemo, clickLight: clickLight,
      shortenDragPressGuard: shortenDragPressGuard, touchLight: touchLight, cornerLight: cornerLight, drawingLight: drawingLight, recordingBrightness: recordingBrightness, pulseRate: pulseRate,
      activityLight: activityLight, pointerPace: pointerPace, hudLight: hudLight,
      recordingLevel: recordingLevel, layeredRecording: layeredRecording,
      holdSensor: function (on) { sensorHold = !!on; sendIMU(); },
      battery: function (volts, percent) { batteryVolts = volts; batteryPercent = percent; },
      teardown: function () { meter = undefined; clearCue(); updatePulseClock(0); stopClickLight(); stopLightDemo("CANCELLED"); dead = true; timers = {}; },
      state: function () { return { awake: device.awake, rate: device.sampleRate, imu: imuMode, light: lastLight, link: linkUp, ready: G.wandMotionReady === true }; },
      device: device
    };
  }

  root.WandSenseHost = { create: create };
})(typeof self !== "undefined" ? self : globalThis);
