// Magic Wand Sense: the complete saved control firmware for the ORIGINAL Seeed
// XIAO nRF52840 Sense (not MG24, not Sense Plus). Not Puck firmware.
// Board Seeeduino:nrf52:xiaonRF52840Sense, core 1.1.13; Seeed Arduino LSM6DS3 2.0.7.
//
// The board reports buttons and motion and obeys light, sensor and sleep
// commands. Ethan's gestures run in the one canonical Puck program, hosted by
// Wand Receiver on the Mac (receiver/Sources/WandVirtualPuck.swift). Nothing is
// uploaded on connection; this sketch is the whole device program.
//
// Firmware 29 uses the two lower keys, mouse and touch by default. The
// optional upper inputs remain pulled high for four-key setup. Use the
// generated wiring below. Earlier builds had different labels. — GPT-6.3 Astra
// Historical wiring (physical presses checked 2026-10-29): Button 1 left D10 = middle
// finger = Middle (HUD/review); Button 2 centre D8 = thumb = Bottom (mouse);
// Button 3 right D9 = index finger = Top (speech). Each
// switch goes to GND; internal pull-ups, pressed = LOW. Wire channel order is
// D8, D9, D10 (the dashboard's legacy keys thumb, index, middle; not fingers).
//
// R58 key holder (firmware 14, wiring as Ethan reported it 2026-11-23; only the
// presses observed in that day's bench test are physically checked):
//   D0 upper-left key, D9 upper-right key, D10 lower-left key, D1 lower-right
//   key, all to shared GND; DFRobot DFR0030 digital touch output on D4 (sensor
//   powered from 3V3/GND); the OP1 board's centre click, press contact on D6 and
//   resting contact on D8, both to GND. The 2026-11-23 bench test showed D8
//   closed at rest and opening on every press; which switch model is fitted is
//   not established. D2 is blocked; D3 and D5 are used by other parts.
//   D6 is the mouse button: wire channel 0 (legacy name "D8", key thumb) now
//   reads D6, so the R58 centre click drives the normal mouse-button behaviour.
//   D8 is no longer a control. It is closed to GND at rest, so keeping it as the
//   mouse button would hold the button down, block sleep and refuse every
//   wireless update as busy. Earlier Sense wiring with the mouse button on D8 is
//   firmware 13 (source at commit ade6f38); set MOUSE_BUTTON_PIN back to D8 for it.
//   D9 and D10 keep their speech and HUD meanings. D0, D1, D4, D6 and D8 are also
//   reported on "Ein" event lines (below), so each soldered input can be checked
//   over Bluetooth without changing the receiver.
//
// Replacement loom (firmware 15, 6 December 2026): D0 is OP1 press, D6
// resting diagnostic, D4 touch, four keys D7/D8/D9/D10. D9/D10 keep existing
// speech/HUD channels; D7/D8 are reported without new actions until mapped.
// Previous loom (27): D0 mouse, D9/D8 top keys, D2/D6 bottom keys.
// All five switches wake. D7 is OP1 rest and D4 is touch. Earlier wiring
// above is historical. Button actions and swapping still live on the Mac.
//
// Protocol "wand-sense-1" over USB serial and Nordic UART, newline framed:
//   board: I{identity}  S seq,us,buttons,pD8,pD9,pD10,imuFlags,ax,ay,az,gx,gy,gz,count,firstUs
//          V millivolts,charging   E event
//          Firmware 15: Ein D0=l:n D4=l:n D6=l:n D7=l:n D8=l:n D9=l:n D10=l:n
//          Firmware 17 uses D2 in place of D10 for the bottom-left key.
//            l (1 = HIGH, 0 = LOW) and n level changes since boot, per pin. Sent on
//            a change and with the 10 s link report. The installed receiver logs E
//            lines as SENSE_EVENT and needs no change. The S frame is unchanged:
//            receivers before firmware 14 reject a mask above 7 or extra fields.
//   host:  ? identity  H heartbeat  Lrrggbb light  M0/M1/M2 sensor  Z automatic sleep  ZM manual sleep  X end
//          XU end because the receiver is restarting: cycle the loading colours until the next host
//          UC update challenge  UA<version>,<size>,<crc16>,<hmac> authorized handoff  UV confirm update
//          UR<running>,<target> acknowledge one failed update (explicit host request)
//          R104/R208/R416/R833/R1660/R3330/R6660 rate experiment; R? readback
//          K<key hex> / KX provision or remove the update key (USB only)
//   board: U C <nonce> | U GO | U NO <reason> | U V ok | U KEY saved/removed
// Readings are raw LSM6DS3TR-C counts (gyro 500 dps, accel 4 g). Each is sent
// as soon as the link can take a frame; readings that arrive while the radio is
// busy are merged into that next frame (count > 1), never held back or dropped.
// No smoothing is added here.
#include <Adafruit_TinyUSB.h>
#include <bluefruit.h>
#include <LSM6DS3.h>
#include <Wire.h>
#include <FreeRTOS.h>
#include <task.h>
#include <queue.h>
#include "nrf_gpio.h"
#include "nrf_sdm.h"          // SD_FWID_GET / SD_SIZE_GET, as the core's utilities.c
#include "nrf52/nrf_mbr.h"   // MBR_SIZE
#include "wand_time.h"
#include "WandSampleRate.h"
#include "wand_merge.h"
#include "wand_light.h"
#include "wand_update.h"
#include "wand_wiring.h"
#include "wand_usb_output.h"
#include "wand_ble_output.h"
#include <Adafruit_LittleFS.h>
#include <InternalFileSystem.h>
using namespace Adafruit_LittleFS_Namespace;

// Numeric firmware versions from 6 on; earlier images used dated letters
// (the previous one was wand-sense-20261029e). Wireless updates only move up.
// 15: replacement loom, D0 mouse; D0/D4/D6/D7/D8/D9/D10 raw reports.
// 17: bottom-left/HUD input moves D10 to D2; D10 is no longer sampled.
// 18: interleave ordinary Bluetooth telemetry and motion; keep 17's inputs.
// 19: separately prepared D5 loom; its snapshot remains in Git.
// 20: bootloader0.11.0 updater compatibility, retaining the fitted D6 loom. — GPT-6.1 Sol
// 22: use the core OTA reset for0.11.0; keep its flash protection out of DFU.
// 24: use its peer-data service instead of assuming the old RAM/CRC order.
// The separately prepared firmware-16 early-aim experiment is not included.
static const char FIRMWARE[] = "wand-sense-33";
static const uint32_t FIRMWARE_NUMBER = 33;
// The image's own statement of its board and number. The receiver refuses a
// package without exactly one, or for another board or number. Change the
// number with FIRMWARE_NUMBER.
static const char WAND_IMAGE_MARKER[] = "WANDIMG1;xiao-nrf52840-sense;33";
static const uint32_t DEBOUNCE_MS = 10;            // Same as the checked diagnostic sketch.
static const uint32_t HOST_TIMEOUT_MS = 2000;      // Host heartbeat is every 500 ms.
static const uint32_t HEARTBEAT_FRAME_MS = 250;    // Liveness while the sensor is quiet.
static const uint32_t OFFLINE_DARK_MS = 60000UL;   // Puck power policy: dark after a minute offline,
static const uint32_t OFFLINE_SLEEP_MS = 300000UL; // button-wake sleep after five minutes offline.
static const uint8_t ORANGE[3] = {255, 80, 0};     // Receiver WandSenseLight.orange.

LSM6DS3 imu(I2C_MODE, 0x6A);
BLEUart uart;
static bool imuReady = false, bleReady = false, advReady = false, advDataReady = false;
static uint32_t uartStatus = 0xffffffffUL, lastAdvRetry = 0;
static uint8_t activeXL = 0, activeG = 0;
static uint16_t activeRateHz = 104; // Baseline survives reboot; an explicit host experiment selects another rate.
static uint8_t imuMode = 0xff;                     // 0 off, 1 accelerometer ~1.6 Hz, 2 both at activeRateHz
static uint8_t lowRateCount = 0;
static TaskHandle_t loopTask = nullptr;
static volatile uint32_t readyMicros = 0;
static uint32_t linkConnectedAt = 0;
static uint8_t intervalRequests = 0;

enum Transport : uint8_t { NONE = 0, USB_LINK = 1, BLE_LINK = 2 };
static Transport session = NONE;
static uint32_t hostAt = 0, offlineSince = 0, lastFrameAt = 0, lastBatteryAt = 0, sequence = 0;
static bool stateDirty = false, sleepRequested = false, localDark = false;
static bool manualSleepRequested = false;
static bool usbPowered = false, reportPower = true;
static uint32_t powerCheckedAt = 0;
static bool bootSweep = false; // Cold start only. Never restarts after losing the connection.
static bool loadingBlink = false;                 // Offline after XU: the receiver is restarting; cycle the loading colours.
static uint32_t loadingSince = 0;
static uint32_t notReadySince = 0; // LED phase only: never used for input, link or power deadlines.
static uint8_t chordPhase = 0;                     // 1: manual chord warning; 2: cancellable offline warning.
static uint32_t chordAt = 0;
static bool wokeFromOff = false;
// The Arduino core saves RESETREAS before clearing it. Keep every bit for the
// reported dark/no-reconnect incident; zero cannot distinguish power-on from
// brownout. This is diagnostic only: no new reset, sleep or input behavior.
static uint32_t bootResetReason = 0;
static char usbLine[112], bleLine[112]; // Update authorizations are about 80 characters.
static uint8_t usbLength = 0, bleLength = 0;
static bool usbDiscardLine = false, bleDiscardLine = false;
static uint32_t commandBleGeneration = 0;
static uint8_t light[3] = {0, 0, 0};
static uint8_t shownLight[3] = {0, 0, 0};
static bool shownLightKnown = false;
static WandButtonLightFeedback buttonLightFeedback;
static uint32_t batteryMv = 0;
static bool charging = false;
static const uint8_t CHARGE_STATUS = 23;           // Original Sense: active-low charger status, P0.17.

// ---------- Wireless update state (see wand_update.h) ----------
static const char UPDATE_KEY_FILE[] = "/wand-update.key";       // 32 bytes, written over USB only.
static const char UPDATE_PENDING_FILE[] = "/wand-update.pending"; // 4 bytes: the version handed over.
// Reviewed: Adafruit nRF52 bootloader 0.6.1/0.6.2 single-bank source reserves 40 KB of
// application data on the nRF52840 and enters BLE DFU from GPREGRET 0xB1.
static const uint32_t REVIEWED_BOOTLOADER_RESERVED = 10 * 4096;
static bool updateKeyPresent = false, updateFsReady = false;
static uint8_t updateKey[WAND_UPDATE_KEY_BYTES];
static bool nonceValid = false;
static char nonceHex[WAND_UPDATE_NONCE_BYTES * 2 + 1];
static uint32_t nonceAt = 0;
static uint32_t updateTarget = 0;
static WandUpdateResult updateResult = WAND_UPDATE_RESULT_NONE;
static bool verifyBlink = false;                   // Offline after an installed update, until a host confirms.
static uint32_t verifySince = 0;

// Disconnect the input buffer, pull resistor and sense circuit. A released
// normally closed contact otherwise draws current through the pull-up even
// in System OFF. Never drive either side of Ethan's centre switch.
static void disconnectContact(uint8_t pin) { nrf_gpio_cfg_default(g_ADigitalPinMap[pin]); }
// BEGIN GENERATED SENSE WIRING
// Generated by control_roles_build.py. Original Sense only.
static const bool MOUSE_ACTIVE_HIGH = true;
#define WAND_PROBES {D0, "D0"}, {D1, "D1"}, {D2, "D2"}, {D3, "D3"}, {D4, "D4"}, {D5, "D5"}, {D6, "D6"}, {D7, "D7"}, {D8, "D8"}, {D9, "D9"}, {D10, "D10"}
// END GENERATED SENSE WIRING
static WandWiring savedWiring, wiring;
// The second click wire is an opt-in on one verified board. Never assume
// that an unassigned high pin is connected or that D4 is always the mouse.
static uint8_t matePin=WandWiring::none, retiredPin=WandWiring::none;
static bool learning=false, mapDirty=false;
static uint8_t learningTouch=WandWiring::none;
static bool activeHigh(uint8_t pin) {
  return pin == wiring.pins[WandWiring::Mouse] && retiredPin==WandWiring::none && MOUSE_ACTIVE_HIGH;
}
struct Button {
  uint8_t pin; bool raw, pressed, masked; uint32_t changedAt, presses;
  void begin(uint32_t now) {
    raw=pressed=masked=false; presses=0;
    if (pin==WandWiring::none) return;
    pinMode(pin, INPUT_PULLUP);
    raw = digitalRead(pin) == (activeHigh(pin) ? HIGH : LOW); pressed = raw; changedAt = now; presses = 0;
    masked = raw; // Held at power-on or wake: reported released until let go.
  }
  bool update(uint32_t now) {
    if (pin==WandWiring::none) return false;
    const bool v = digitalRead(pin) == (activeHigh(pin) ? HIGH : LOW);
    if (v != raw) { raw = v; changedAt = now; }
    if (raw == pressed || wandElapsed(now, changedAt) < DEBOUNCE_MS) return false;
    pressed = raw;
    if (!pressed) { const bool wasMasked = masked; masked = false; return !wasMasked; }
    if (!masked) ++presses;
    return !masked;
  }
  bool down() const { return pressed && !masked; }
};
// Stable wire order: mouse, top left, bottom left. The receiver maps roles.
static Button buttons[3];

// The two right keys use input reports. The touch timestamp is the onset
// of the accepted transition, independent of Bluetooth delivery time.
struct InputProbe {
  uint8_t pin; const char* label; bool level, raw; uint32_t changedAt, changes, edgeAt;
  void begin(uint32_t now) { raw = level = digitalRead(pin) == HIGH; changedAt = edgeAt = now; changes = 0; }
  bool update(uint32_t now) {
    const bool v = digitalRead(pin) == HIGH;
    if (v != raw) { raw = v; changedAt = now; }
    if (raw == level || wandElapsed(now, changedAt) < DEBOUNCE_MS) return false;
    level = raw; edgeAt = changedAt; ++changes; return true;
  }
};
static InputProbe probes[] = {WAND_PROBES};
// Ethan wants both physical contacts in Button activity, even when only
// one controls the mouse. A visible diagnostics panel renews this short
// request. It never arms a wake pin or changes the logical button mask.
static bool watchingRest = false, restSampled = false;
static uint32_t restRequestedAt = 0;
static bool probesDirty = false;        // A report is owed: a level changed or a session or 10 s tick began.
static uint32_t lastProbeReportAt = 0;
static const uint32_t PROBE_REPORT_MIN_MS = 25; // Bounds event traffic; counts keep every change.
static void stopRestProbe() {
  if (restSampled) probesDirty = true; // remove it from the next complete report
  watchingRest = restSampled = false;
}
static void watchRest(uint32_t now) {
  if (learning || retiredPin == WandWiring::none) return;
  watchingRest = true;
  restRequestedAt = now;
}
static void beginRestSample(uint32_t now) {
  if (!watchingRest) return;
  if (wandElapsed(now, restRequestedAt) >= 3000) { stopRestProbe(); return; }
  // The weak pull settles while reading the other switches. No wait,
  // no driven output and no standing current between passes of the loop.
  pinMode(retiredPin, INPUT_PULLUP);
}
static void finishRestSample(uint32_t now) {
  if (!watchingRest) return;
  for (auto &p : probes) if (p.pin == retiredPin) {
    if (!restSampled) { p.begin(now); restSampled = probesDirty = true; }
    else if (p.update(now)) probesDirty = true;
    break;
  }
  disconnectContact(retiredPin);
}
// First learn the actively driven pad with weak pull-downs. Then pull
// up switch contacts (including the normally closed OP1). Never drive a pad.
static void beginProbes(uint32_t now) {
  stopRestProbe();
  const uint8_t touch=learning ? learningTouch : wiring.pins[WandWiring::Touch];
  for (auto &p : probes) {
    if (p.pin==retiredPin) { disconnectContact(p.pin); continue; }
    pinMode(p.pin, (touch==p.pin || (learning && touch==WandWiring::none)) ? INPUT_PULLDOWN : INPUT_PULLUP);
  }
  buttons[0].pin=wiring.pins[WandWiring::Mouse];
  buttons[1].pin=wiring.pins[WandWiring::UpperLeft];
  buttons[2].pin=wiring.pins[WandWiring::Left];
  for (auto &b : buttons) b.begin(now);
  for (auto &p : probes) if (p.pin!=retiredPin) p.begin(now);
  mapDirty=probesDirty=stateDirty=true;
  chordPhase=0; sleepRequested=false;
}
static uint8_t buttonMask() { uint8_t m = 0; for (int i = 0; i < 3; ++i) if (buttons[i].down()) m |= 1 << i; return m; }
// Ethan wants one short click of ANY button to wake the wand. These two
// extra bits are local only. The touchpad must never keep the board awake.
static uint8_t extraWakeBit(uint8_t pin) { return pin == wiring.pins[WandWiring::Right] ? 8 : pin == wiring.pins[WandWiring::UpperRight] ? 16 : 0; }
static bool wakePin(uint8_t pin) {
  // With no saved map the next change can wake setup, never a desktop action.
  return !wiring.configured() || wiring.wakes(pin);
}
static bool anyPhysical() {
  for (auto &b : buttons) if (b.pressed || b.raw) return true;
  for (const auto &p : probes) if (extraWakeBit(p.pin) && (!p.level || !p.raw)) return true;
  return false;
}
static uint8_t physicalButtonMask() {
  uint8_t m = 0;
  for (int i = 0; i < 3; ++i) if (buttons[i].pressed) m |= 1 << i;
  for (const auto &p : probes) if (!p.level) m |= extraWakeBit(p.pin);
  return m;
}

static void wakeLoop() { BaseType_t woken = pdFALSE; if (loopTask) vTaskNotifyGiveFromISR(loopTask, &woken); portYIELD_FROM_ISR(woken); }
static void onIMUReady() { readyMicros = micros(); wakeLoop(); }

// ---------- Status light (active-low RGB) ----------
static void ledChannel(uint8_t pin, uint8_t value) {
  if (value == 0) {
    // Fully off releases the PWM channel so a dark wand runs no PWM clock.
    for (int i = 0; i < HWPWM_MODULE_NUM; ++i) if (HwPWMx[i]->checkPin(pin)) HwPWMx[i]->removePin(pin);
    pinMode(pin, OUTPUT); digitalWrite(pin, HIGH);
  } else analogWrite(pin, 255 - value);
}
static void refreshLight(uint32_t now) {
  const WandRgb output = buttonLightFeedback.apply({light[0], light[1], light[2]}, now);
  if (shownLightKnown && shownLight[0] == output.r && shownLight[1] == output.g && shownLight[2] == output.b) return;
  shownLight[0] = output.r; shownLight[1] = output.g; shownLight[2] = output.b; shownLightKnown = true;
  ledChannel(LED_RED, output.r); ledChannel(LED_GREEN, output.g); ledChannel(LED_BLUE, output.b);
}
static void setLight(uint8_t r, uint8_t g, uint8_t b) {
  light[0] = r; light[1] = g; light[2] = b;
  refreshLight(millis());
}

static void clearMerged();
// ---------- Sensor ----------
static void setIMUMode(uint8_t mode) {
  if (!imuReady || mode == imuMode) return;
  imuMode = mode; lowRateCount = 0; clearMerged(); // Never mix two sensor modes in one run.
  // Data-ready on INT1: gyro in mode 2, accelerometer in mode 1.
  imu.writeRegister(0x0D, mode == 2 ? 0x02 : mode == 1 ? 0x01 : 0x00);
  imu.writeRegister(0x11, mode == 2 ? activeG : 0x00);                               // CTRL2_G
  imu.writeRegister(0x10, mode == 2 ? activeXL : mode == 1 ? uint8_t((activeXL & 0x0F) | 0x10) : 0x00); // CTRL1_XL, 12.5 Hz when low
}

// ---------- Output ----------
// Only wandtx calls BLEUart.write. It explicitly splits complete lines into ATT
// packets: notify() otherwise silently truncates at the characteristic limit.
// Status producers never interleave bytes or block IMU sampling.
static TaskHandle_t senderTask = nullptr;
struct Outbound { uint16_t length, connection; uint32_t generation; bool beforeMotion; char text[512]; };
static QueueHandle_t outbound = nullptr;
static uint8_t controlsWaiting = 0; // Queued controls plus an in-flight admission reservation; counter changes are critical.
static bool takeBluetoothStatus(Outbound &message); // Keep Arduino's generated prototype after the type.
static volatile uint32_t bleGeneration = 0;
static WandUsbOutput usbOutput;
struct BleOutputLink {
  uint16_t connection;
  uint32_t generation;
  bool valid() const {
    return generation == bleGeneration && Bluefruit.connected() &&
      connection == Bluefruit.connHandle() && uart.notifyEnabled(connection);
  }
  uint16_t mtu() const {
    BLEConnection *link = Bluefruit.Connection(connection);
    return link ? link->getMtu() : 0;
  }
  uint32_t now() const { return millis(); }
  size_t write(const uint8_t *data, size_t length) { return uart.write(connection, data, length); }
};
static bool writeBle(const char *text, size_t length, uint16_t connection, uint32_t generation) {
  if (xTaskGetCurrentTaskHandle() != senderTask) return false;
  BleOutputLink link{connection, generation};
  return WandBleOutput::write(link, (const uint8_t *)text, length);
}
static bool writeTo(Transport t, const char *text, int n) {
  if (n <= 0) return false;
  if (t == USB_LINK) {
    return usbOutput.write(Serial, text, size_t(n));
  }
  if (t == BLE_LINK) {
    if (!Bluefruit.connected() || !uart.notifyEnabled()) return false;
    if (xTaskGetCurrentTaskHandle() != senderTask) {
      if (!outbound || n > 512) return false;
      Outbound message{}; message.length = uint16_t(n);
      message.connection = Bluefruit.connHandle(); message.generation = bleGeneration;
      memcpy(message.text, text, size_t(n));
      // Only known telemetry may yield to motion. Identity, touch/D6 reports,
      // rate acknowledgements and update replies preserve their earlier order.
      // Found and fixed during primary review by GPT-6.1 Sol.
      message.beforeMotion = !(n >= 2 && text[0] == '\n' && text[1] == 'V') &&
          !(n >= 7 && memcmp(text, "\nElink ", 7) == 0) &&
          !(n >= 7 && memcmp(text, "\nEvbus ", 7) == 0) &&
          !(n >= 8 && memcmp(text, "\nEradio ", 8) == 0);
      // Reserve control priority before publishing into FreeRTOS's queue:
      // admission may wake the sender before xQueueSend returns. Roll back a
      // failed reservation. Queue APIs stay outside our critical sections.
      taskENTER_CRITICAL();
      if (message.beforeMotion) ++controlsWaiting;
      taskEXIT_CRITICAL();
      const bool admitted = xQueueSend(outbound, &message, 0) == pdTRUE;
      if (!admitted && message.beforeMotion) {
        taskENTER_CRITICAL(); --controlsWaiting; taskEXIT_CRITICAL();
      }
      if (!admitted) return false;
      if (senderTask) xTaskNotifyGive(senderTask);
      return true;
    }
    return writeBle(text, size_t(n), Bluefruit.connHandle(), bleGeneration);
  }
  return false;
}
// ---------- Readings waiting for the link ----------
// Measured 2026-10-29 over Bluetooth: macOS ran a 30 ms connection interval and
// the core's three-notification queue (BANDWIDTH_MAX) filled; notify() then
// blocked for up to 100 ms while the IMU overwrote its newest readings, so
// active-stream device-time gaps reached 112 ms (loss is estimated, not measured). Now the Bluetooth
// sender runs in its own task. Readings join one merged slot; a free link sends
// a single reading at once, a busy one sends the whole run (mean rate, count,
// first time) the moment it frees. The newest reading is always included, so
// no intentional waiting is added. Button/session boundaries discard old motion.
typedef WandMerged Merged;
static Merged merged = {};
static uint32_t inputEpoch = 0;
static uint8_t frameButtons = 0;
static uint32_t framePresses[3] = {};
static volatile bool frameWanted = false;          // Button change or heartbeat due.
static uint32_t mergedFrames = 0, mergedReadings = 0;
static void clearMerged() {
  taskENTER_CRITICAL();
  merged = Merged{}; merged.epoch = ++inputEpoch;
  frameButtons = buttonMask();
  for (int i = 0; i < 3; ++i) framePresses[i] = buttons[i].presses;
  taskEXIT_CRITICAL();
}
static void addReading(uint32_t us, const int16_t *v, bool hasGyro) {
  taskENTER_CRITICAL(); wandMergeAdd(merged, us, v, v + 3, hasGyro); taskEXIT_CRITICAL();
}
// A frame that could not be sent goes back in front of anything newer.
static void restoreMerged(const WandMerged &old) {
  taskENTER_CRITICAL(); wandMergeRestore(merged, old); taskEXIT_CRITICAL();
}
static bool sendPending(Transport t) {
  if (session != t || t == NONE) return false;
  taskENTER_CRITICAL();
  const Merged run = merged; merged = Merged{}; merged.epoch = inputEpoch;
  const uint8_t mask = frameButtons;
  const uint32_t presses[3] = {framePresses[0], framePresses[1], framePresses[2]};
  const bool wanted = frameWanted; frameWanted = false;
  taskEXIT_CRITICAL();
  if (!run.count && !wanted) return true;
  const int16_t mean[3] = {wandMergeMean(run, 0), wandMergeMean(run, 1), wandMergeMean(run, 2)};
  const uint32_t us = run.count ? run.last : micros();
  char frame[160];
  const int n = snprintf(frame, sizeof(frame), "\nS%lu,%lu,%u,%lu,%lu,%lu,%u,%d,%d,%d,%d,%d,%d,%u,%lu\n",
    (unsigned long)(sequence + 1), (unsigned long)us, mask,
    (unsigned long)presses[0], (unsigned long)presses[1], (unsigned long)presses[2],
    (run.count && run.hasAccel ? 1 : 0) | (run.count && run.hasGyro ? 2 : 0),
    run.count ? run.accel[0] : 0, run.count ? run.accel[1] : 0, run.count ? run.accel[2] : 0, mean[0], mean[1], mean[2],
    run.count ? run.count : 1, (unsigned long)(run.count ? run.first : us));
  if (!writeTo(t, frame, n)) {
    restoreMerged(run);
    if (wanted) frameWanted = true;
    return false;
  }
  taskENTER_CRITICAL(); ++sequence; taskEXIT_CRITICAL();
  lastFrameAt = millis();
  if (run.count > 1) { ++mergedFrames; mergedReadings += run.count; }
  return true;
}
// Pop through one owner so pending control accounting cannot become detached
// from the existing four-slot FIFO. No second queue or motion buffer is added.
static bool takeBluetoothStatus(Outbound &message) {
  const bool taken = outbound && xQueueReceive(outbound, &message, 0) == pdTRUE;
  taskENTER_CRITICAL();
  if (taken && message.beforeMotion) --controlsWaiting;
  taskEXIT_CRITICAL();
  return taken;
}
// Preserve FIFO through every queued control report, including touch and D6
// edges behind telemetry. Otherwise interleave ready motion with one ordinary
// battery/link/radio message. Whole-message framing remains unchanged.
// Suggested by Gemini 4 Neon; implemented by GPT-6.1 Sol. — GPT-6.1 Sol
static bool sendBluetoothTurn() {
  Outbound message;
  const bool hasStatus = outbound && uxQueueMessagesWaiting(outbound) != 0;
  taskENTER_CRITICAL();
  const bool hasControl = controlsWaiting != 0;
  taskEXIT_CRITICAL();
  if (hasStatus && hasControl && takeBluetoothStatus(message)) {
    writeBle(message.text, message.length, message.connection, message.generation);
    return true;
  }
  taskENTER_CRITICAL();
  const bool hasMotion = session == BLE_LINK && (merged.count || frameWanted);
  taskEXIT_CRITICAL();
  if (hasMotion && !sendPending(BLE_LINK)) {
    vTaskDelay(pdMS_TO_TICKS(2)); // Existing failed-write backoff, not a motion wait.
    return false;
  }
  if (hasStatus && takeBluetoothStatus(message)) {
    writeBle(message.text, message.length, message.connection, message.generation);
    return true;
  }
  return hasMotion;
}

// Bluetooth only: notify() may wait for the radio here, never in the sampling loop.
static void senderLoop(void *) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
    while (sendBluetoothTurn()) {}
  }
}
static void wakeSender() { if (senderTask) xTaskNotifyGive(senderTask); }

// ---------- Wireless updates ----------
static void boardIdText(char out[17]) {
  snprintf(out, 17, "%08lx%08lx", (unsigned long)NRF_FICR->DEVICEID[1], (unsigned long)NRF_FICR->DEVICEID[0]);
}
static uint32_t codeStart() { return SD_SIZE_GET(MBR_SIZE); }
static uint32_t bootloaderStart() { return NRF_UICR->NRFFW[0]; }
// Legacy function name: conservative application cap, not a second bank.
// Only the reviewed versions and the original Sense s140 7.3.0 layout qualify.
static uint32_t bankedLimit() {
  if (!wandReviewedBootloader(bootloaderVersion) || codeStart() != 0x27000 ||
      bootloaderStart() != 0xF4000 || SD_FWID_GET(MBR_SIZE) != 0x0123) return 0;
  return wandBankedLimit(codeStart(), bootloaderStart(), REVIEWED_BOOTLOADER_RESERVED);
}
static bool readFile(const char *path, uint8_t *out, size_t n) {
  if (!updateFsReady) return false;
  File f(InternalFS);
  if (!f.open(path, FILE_O_READ)) return false;
  const bool ok = f.size() == n && f.read(out, n) == int(n);
  f.close(); return ok;
}
static bool writeFile(const char *path, const uint8_t *data, size_t n) {
  if (!updateFsReady) return false;
  InternalFS.remove(path);
  File f(InternalFS);
  if (!f.open(path, FILE_O_WRITE)) return false;
  const bool ok = f.write(data, n) == n;
  f.close(); return ok;
}
static void loadUpdateState() {
  updateFsReady = InternalFS.begin();
  updateKeyPresent = readFile(UPDATE_KEY_FILE, updateKey, sizeof(updateKey));
  uint8_t pending[4] = {};
  const bool hasPending = readFile(UPDATE_PENDING_FILE, pending, sizeof(pending));
  const uint32_t expected = uint32_t(pending[0]) << 24 | uint32_t(pending[1]) << 16 | uint32_t(pending[2]) << 8 | pending[3];
  updateTarget = hasPending ? expected : 0;
  updateResult = wandUpdateResult(hasPending, expected, FIRMWARE_NUMBER);
  verifyBlink = updateResult == WAND_UPDATE_RESULT_INSTALLED; verifySince = millis();
}
static void sendUpdate(Transport t, const char *text) {
  char line[96];
  // snprintf returns the required length even when the reply was truncated.
  const int n = snprintf(line, sizeof(line), "\nU %s\n", text);
  if (n > 0 && n < int(sizeof(line))) writeTo(t, line, n);
}

// Keep the boot event in the same queued message as identity. A second queued
// event could be lost when repeated discovery queries fill the four-slot queue.
// Queries are rare; repeating the same boot facts is safe and avoids retries.
static void sendIdentity(Transport t) {
  char text[512], loader[16];
  wandBootloaderText(bootloaderVersion, loader);
  const int n = snprintf(text, sizeof(text),
    "\nI{\"protocol\":\"wand-sense-2\",\"firmware\":\"%s\",\"id\":\"%08lx%08lx\",\"imu\":%s,\"gyroDpsPerLsb\":0.0175,\"accelGPerLsb\":0.000122,\"odr\":%u,\"rateControl\":true,\"merge\":true,\"wake\":%s,"
    "\"resetReason\":%lu,\"firmwareNumber\":%lu,\"bootloader\":\"%s\",\"softDevice\":%lu,\"codeStart\":%lu,\"bootloaderStart\":%lu,\"updater\":%u,\"updateKey\":%s,\"update\":\"%s\",\"updateTarget\":%lu}\n"
    "Eboot reset=%lu off=%u software=%u watchdog=%u lockup=%u pin=%u vbus=%u\n",
    FIRMWARE, (unsigned long)NRF_FICR->DEVICEID[1], (unsigned long)NRF_FICR->DEVICEID[0], imuReady ? "true" : "false", unsigned(activeRateHz), wokeFromOff ? "true" : "false",
    (unsigned long)bootResetReason, (unsigned long)FIRMWARE_NUMBER, loader, (unsigned long)SD_FWID_GET(MBR_SIZE), (unsigned long)codeStart(), (unsigned long)bootloaderStart(),
    unsigned(WAND_UPDATE_PROTOCOL), updateKeyPresent ? "true" : "false", wandUpdateResultName(updateResult), (unsigned long)updateTarget,
    (unsigned long)bootResetReason, unsigned((bootResetReason & POWER_RESETREAS_OFF_Msk) != 0),
    unsigned((bootResetReason & POWER_RESETREAS_SREQ_Msk) != 0), unsigned((bootResetReason & POWER_RESETREAS_DOG_Msk) != 0),
    unsigned((bootResetReason & POWER_RESETREAS_LOCKUP_Msk) != 0), unsigned((bootResetReason & POWER_RESETREAS_RESETPIN_Msk) != 0),
    unsigned((bootResetReason & POWER_RESETREAS_VBUS_Msk) != 0));
  if (n > 0 && n < int(sizeof(text))) writeTo(t, text, n);
  char radio[120];
  const int count = snprintf(radio, sizeof(radio), "\nEradio init=%u uart=%lu data=%u advertising=%u connected=%u\n", bleReady, (unsigned long)uartStatus, advDataReady, bleReady && Bluefruit.Advertising.isRunning(), bleReady && Bluefruit.connected());
  writeTo(t, radio, count);
}
static void readBattery() {
  uint32_t total = 0;
  for (int i = 0; i < 8; ++i) total += analogRead(PIN_VBAT);
  // Original Sense's 1 MOhm / 510 kOhm divider and the 3.0 V reference.
  batteryMv = uint32_t((total / 8.0f) * (3000.0f / 4096.0f) * (1510.0f / 510.0f));
  charging = digitalRead(CHARGE_STATUS) == LOW;
}
static void sendBattery() {
  char text[32];
  writeTo(session, text, snprintf(text, sizeof(text), "\nV%lu,%u\n", (unsigned long)batteryMv, charging ? 1 : 0));
}
// The board owns the one saved physical layout. A missing or invalid record
// means diagnostics only. USB and radio use exactly the same readback.
static const char wiringPath[]="/wiring1";
// Keep the 31 layout readable for rollback. An optional contact selection
// only applies to the exact original layout against which it was tested.
static const char contactPath[]="/click1";
static bool contactFits(const char *code) {
  char current[7];
  savedWiring.encode(current);
  uint8_t pin=WandWiring::decode(code[6]);
  return savedWiring.configured() && !memcmp(code,current,6) &&
         pin!=WandWiring::none && !memchr(current,code[6],6);
}
static bool saveContact(const char *code) {
  const char temp[]="/click1.tmp";
  uint8_t data[8], check[8];
  memcpy(data,code,7); data[7]=uint8_t(~data[6]);
  if (!writeFile(temp,data,sizeof(data)) || !readFile(temp,check,sizeof(check)) ||
      memcmp(data,check,sizeof(data)) || !InternalFS.rename(temp,contactPath)) return false;
  matePin=WandWiring::decode(code[6]);
  return true;
}
static char wiringNonce[33]={};
static uint32_t wiringAt=0;
static void restoreWiring() {
  wiringNonce[0]=0;
  learning=false; learningTouch=WandWiring::none; wiring=savedWiring;
  retiredPin=WandWiring::none;
  if (matePin!=WandWiring::none && wiring.configured()) {
    retiredPin=wiring.pins[WandWiring::Mouse];
    wiring.pins[WandWiring::Mouse]=matePin;
  }
  clearMerged(); beginProbes(millis());
}
static void loadWiring() {
  uint8_t data[6];
  if (readFile(wiringPath,data,sizeof(data))) savedWiring.parse((char*)data,sizeof(data));
  uint8_t choice[8];
  matePin=WandWiring::none;
  if (readFile(contactPath,choice,sizeof(choice)) && choice[7]==uint8_t(~choice[6]) &&
      contactFits((const char*)choice)) matePin=WandWiring::decode(choice[6]);
  restoreWiring();
}
static void sendWiring() {
  char code[7],reply[32];
  wiring.encode(code);
  if (learning) snprintf(code,sizeof(code),"learn%c",WandWiring::digit(learningTouch));
  int n=retiredPin==WandWiring::none ? snprintf(reply,sizeof(reply),"\nEmap %s\n",code) :
    snprintf(reply,sizeof(reply),"\nEmap %s\nEno %u %u\n",code,unsigned(matePin),unsigned(retiredPin));
  if (writeTo(session,reply,n)) mapDirty=false;
}
static bool canSaveWiring(const WandWiring &candidate) {
  uint16_t levels=0;
  for (const auto &p:probes) {
    if (p.raw!=p.level || bool(digitalRead(p.pin))!=p.level) return false;
    if (p.level) levels |= 1u<<p.pin;
  }
  return learning && candidate.pins[WandWiring::Touch]==learningTouch && candidate.released(levels);
}
// Reuse the provisioned per-board key, but never a firmware-update challenge
// or message. No challenge text or tag is logged to the activity feed.
static bool authorizeWiring(const char *line,uint8_t length,Transport from) {
  if (from==USB_LINK) return length==8;
  if (length!=72 || !updateKeyPresent || !wiringNonce[0] || wandElapsed(millis(),wiringAt)>10000) return false;
  char board[17],message[96]; boardIdText(board);
  int n=snprintf(message,sizeof(message),"wand-map-1|%s|%s|%.6s",board,wiringNonce,line+2);
  wiringNonce[0]=0;
  uint8_t expected[32],tag[32];
  if (!wandHexDecode(line+8,64,tag,sizeof(tag))) return false;
  wandHmacSha256(updateKey,sizeof(updateKey),(const uint8_t*)message,n,expected);
  return wandEqualConstantTime(expected,tag,sizeof(tag));
}
static void wiringCommand(const char *line,uint8_t length,Transport from) {
  if (length==2 && line[1]=='?') { mapDirty=probesDirty=true; return; }
  if (length==2 && line[1]=='R') { restoreWiring(); return; }
  // Bench only, after verifying paired presses. No radio or auto-detection.
  // WN- restores the original switch, even if the new contact is faulty.
  if (from==USB_LINK && !learning && length>=3 && line[1]=='N') {
    if (length==3 && line[2]=='-' && saveContact("-------")) {restoreWiring();return;}
    if (length==9 && retiredPin==WandWiring::none && contactFits(line+2)) {
      const uint8_t pin=WandWiring::decode(line[8]);
      uint16_t levels=0;
      for (const auto &p:probes) {
        if (p.raw!=p.level || bool(digitalRead(p.pin))!=p.level) return;
        if (p.level) levels |= 1u<<p.pin;
      }
      if (!anyPhysical() && savedWiring.released(levels) && (levels & (1u<<pin)) &&
          saveContact(line+2)) {restoreWiring();return;}
    }
    const char denied[]="\nEno refused\n"; writeTo(from,denied,sizeof(denied)-1); return;
  }
  if (length==2 && line[1]=='L') {
    retiredPin=WandWiring::none;
    learning=true; learningTouch=WandWiring::none; wiring=WandWiring{};
    wiringNonce[0]=0; clearMerged(); beginProbes(millis()); return;
  }
  if (!learning) return;
  if (length==3 && line[1]=='T' && WandWiring::decode(line[2])!=WandWiring::none) {
    learningTouch=WandWiring::decode(line[2]); beginProbes(millis()); return;
  }
  if (length==2 && line[1]=='C' && from==BLE_LINK && updateKeyPresent) {
    uint8_t bytes[16];
    if (sd_rand_application_vector_get(bytes,sizeof(bytes))==NRF_SUCCESS) {
      wandHexEncode(bytes,sizeof(bytes),wiringNonce); wiringAt=millis();
      char reply[48]; int n=snprintf(reply,sizeof(reply),"\nEwire %s\n",wiringNonce);
      writeTo(from,reply,n); return;
    }
  }
  if (length>=8 && line[1]=='S' && authorizeWiring(line,length,from)) {
    WandWiring candidate;
    uint8_t check[6];
    const char temp[]="/wiring1.tmp";
    if (candidate.parse(line+2,6) && canSaveWiring(candidate) &&
        writeFile(temp,(const uint8_t*)line+2,6) && readFile(temp,check,6) && !memcmp(check,line+2,6) &&
        canSaveWiring(candidate) && (matePin==WandWiring::none || saveContact("-------")) &&
        InternalFS.rename(temp,wiringPath)) {
      savedWiring=candidate; restoreWiring(); return;
    }
  }
  const char failed[]="\nEmap failed\n"; writeTo(from,failed,sizeof(failed)-1);
}

// What macOS actually negotiated, for the receiver log (interval in 1.25 ms units).
static void sendLink() {
  BLEConnection *c = Bluefruit.connected() ? Bluefruit.Connection(Bluefruit.connHandle()) : nullptr;
  if (!c) return;
  char text[120];
  writeTo(session, text, snprintf(text, sizeof(text), "\nElink interval=%u latency=%u mtu=%u phy=%u merged=%lu/%lu\n",
    c->getConnectionInterval(), c->getSlaveLatency(), c->getMtu(), c->getPHY(), (unsigned long)mergedFrames, (unsigned long)mergedReadings));
}
// R58 input report (firmware 14). Called from the loop on every pass; it sends
// at most one line per PROBE_REPORT_MIN_MS and only while a session exists.
// Over Bluetooth it shares the four-slot status queue with identity, battery,
// link and U update replies, so it waits while fewer than two slots are free
// rather than crowd out an update reply. A deferred or lost line costs
// nothing durable: the next line carries the current levels and the change
// counts, and the 10 s tick repeats it, so a missing line is not evidence of a
// bad joint. The "in" prefix keeps it away from the receiver's "rate" replies.
static void sendProbes(uint32_t now) {
  if (mapDirty || !probesDirty || session == NONE || wandElapsed(now, lastProbeReportAt) < PROBE_REPORT_MIN_MS) return;
  if (session == BLE_LINK && (!outbound || uxQueueSpacesAvailable(outbound) < 2)) return;
  char text[240];
  int n = snprintf(text, sizeof(text), "\nEin");
  uint32_t touchAt = 0;
  for (const auto &p : probes) {
    if (p.pin==retiredPin && !restSampled) continue;
    if (n <= 0 || n >= int(sizeof(text))) return;
    // Protocol 2 always reports mouse-down as 1. Eno identifies the reversed
    // raw level to diagnostics. Setup continues to measure real levels.
    const bool level=retiredPin!=WandWiring::none && p.pin==matePin ? !p.level : p.level;
    n += snprintf(text + n, sizeof(text) - n, " %s=%u:%lu", p.label, unsigned(level), (unsigned long)p.changes);
    if (p.pin == wiring.pins[WandWiring::Touch]) touchAt = p.edgeAt;
  }
  if (n <= 0 || n >= int(sizeof(text))) return;
  if (wiring.configured()) n += snprintf(text + n, sizeof(text) - n, " t%u=%lu", unsigned(wiring.pins[WandWiring::Touch]), (unsigned long)touchAt);
  if (n > 0 && n < int(sizeof(text)) - 1) { text[n++] = '\n'; text[n] = 0; } else return;
  if (n > 0 && n < int(sizeof(text)) && writeTo(session, text, n)) { probesDirty = false; lastProbeReportAt = now; }
}

// ---------- Power ----------
// Ethan: "It shouldn't be going to sleep while plugged in." A full cell
// stops charging and a power-only lead never opens Serial. VBUS works for
// both, including a spare with no session and a Wand controlled over BLE.
static bool hasUSBPower() {
  if (!bleReady) return (NRF_POWER->USBREGSTATUS & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
  uint32_t status = 0;
  // Use the SoftDevice's POWER access while it owns the peripheral.
  return sd_power_usbregstatus_get(&status) != NRF_SUCCESS ||
         (status & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
}
static void observeUSBPower(uint32_t now) {
  // The offline LED can still go dark. Only unplugging starts a new
  // offline sleep deadline. Recheck before the warning and before entry.
  if (reportPower || sleepRequested || chordPhase == 2 ||
      (session == NONE && !usbPowered && wandElapsed(now, offlineSince) >= OFFLINE_SLEEP_MS) ||
      wandElapsed(now, powerCheckedAt) >= 100) {
    powerCheckedAt = now;
    const bool powered = hasUSBPower();
    if (powered != usbPowered) {
      usbPowered = powered;
      reportPower = true;
      if (!powered) offlineSince = now;
      if (chordPhase == 2) { chordPhase = 0; setLight(0, 0, 0); }
      if (!manualSleepRequested) sleepRequested = false;
    }
    if (powered && !manualSleepRequested) sleepRequested = false;
    if (session != NONE && reportPower) {
      const char *line = powered ? "\nEvbus 1\n" : "\nEvbus 0\n";
      if (writeTo(session, line, strlen(line))) reportPower = false;
    } else if (session == NONE) reportPower = false;
  }
}
// Arm before the radio goodbye and IMU shutdown. A whole short click can
// fit inside that interval. Keep the nRF52840 latch for each switch so a
// release during shutdown still takes the normal boot path, without a tap.
static void armWakePins() {
  for (const auto &p : probes) {
    const uint32_t gpio = g_ADigitalPinMap[p.pin];
    if (!wakePin(p.pin)) { nrf_gpio_cfg_default(gpio); continue; }
    nrf_gpio_pin_latch_clear(gpio);
    nrf_gpio_cfg_sense_input(gpio, NRF_GPIO_PIN_PULLUP, (wiring.configured() ? activeHigh(p.pin) : !p.level) ? NRF_GPIO_PIN_SENSE_HIGH : NRF_GPIO_PIN_SENSE_LOW);
  }
}
static bool pressedDuringShutdown() {
  for (const auto &p : probes)
    if (wakePin(p.pin) && nrf_gpio_pin_latch_get(g_ADigitalPinMap[p.pin])) return true;
  return false;
}
static void powerOff() {
  // Button-wake standby: radio, sensor and lights off; any grip button wakes.
  buttonLightFeedback.cancel();
  setLight(0, 0, 0);
  armWakePins();
  if (imuReady) { imu.writeRegister(0x0D, 0); imu.writeRegister(0x11, 0); imu.writeRegister(0x10, 0); }
  detachInterrupt(digitalPinToInterrupt(PIN_LSM6DS3TR_C_INT1));
#ifdef PIN_LSM6DS3TR_C_POWER
  digitalWrite(PIN_LSM6DS3TR_C_POWER, LOW);
#endif
  if (session != NONE) { const char bye[] = "\nE off\n"; writeTo(session, bye, sizeof(bye) - 1); delay(20); }
  if (senderTask) vTaskSuspend(senderTask);
  Bluefruit.Advertising.stop();
  // USB can arrive during the final 20 ms after we stopped the IMU.
  // At that point restart normally, just as a late grip press does.
  const bool manual = sleepRequested ? manualSleepRequested : chordPhase == 1;
  if (pressedDuringShutdown() || (!manual && hasUSBPower())) NVIC_SystemReset();
  sd_power_system_off();
  NRF_POWER->SYSTEMOFF = 1; // SoftDevice absent fallback.
  while (true) {}
}

// restarting: the host sent XU (receiver update restart), so the loading colours cycle.
static void endSession(bool restarting) {
  if (session == NONE) return;
  stopRestProbe();
  if (learning) restoreWiring();
  nonceValid = false; // A challenge belongs to the session that asked for it.
  usbLength = bleLength = 0; usbDiscardLine = bleDiscardLine = false;
  session = NONE; offlineSince = millis(); localDark = false; chordPhase = 0;
  sleepRequested = manualSleepRequested = false;
  bootSweep = false;
  loadingBlink = restarting; loadingSince = offlineSince; notReadySince = offlineSince;
  setIMUMode(0); clearMerged(); frameWanted = false;
  const WandRgb colour = restarting ? WAND_LOADING_COLOURS[0] : WAND_NOT_READY_WHITE;
  setLight(colour.r, colour.g, colour.b); // XU keeps its colour cycle; ordinary disconnection is neutral white.
}

extern "C" void bootloader_util_app_start(uint32_t start_addr);
// Nordic's documented bootloader service owns its peer-record placement and
// CRC. The official0.11.0 image puts the CRC before the data, unlike the old
// BLEDfu copy below. SVC0 must be routed to that bootloader before calling it.
// Actual release-image addresses and SDK11 API verified by GPT-6.1 Sol.
SVCALL(0, uint32_t, wandSetBootloaderPeerData(const void *peer));
// Extraction of existing library code: Bluefruit52Lib BLEDfu.cpp's START_DFU
// handoff (core 1.1.13), reached here only after wandAuthorizeUpdate() passes
// instead of from an open GATT control point. Unchanged: it leaves the peer
// address and CCCD state at the bootloader's agreed RAM address so the
// bootloader keeps this board's address (no +1) for the reconnect, sets
// GPREGRET 0xB1, disables the SoftDevice and jumps to the bootloader on the
// original0.6.x versions. Reviewed0.11.0 instead uses the core OTA reset.
static uint16_t peerCrc16(const uint8_t *data, uint8_t length) {
  uint16_t crc = 0xFFFF;
  while (length--) { uint8_t x = crc >> 8 ^ *data++; x ^= x >> 4; crc = (crc << 8) ^ uint16_t(x << 12) ^ uint16_t(x << 5) ^ uint16_t(x); }
  return crc;
}
static const char *enterUpdater(uint32_t version) {
  const uint16_t handle = Bluefruit.connHandle();
  BLEConnection *conn = Bluefruit.Connection(handle);
  if (!conn) return "handoff";
  if (!wandSaveUpdateRecord(version,
      [](const uint8_t *data, size_t n) { return writeFile(UPDATE_PENDING_FILE, data, n); },
      [](uint8_t *data, size_t n) { return readFile(UPDATE_PENDING_FILE, data, n); })) {
    return "storage";
  }
  updateTarget = version;
  sendUpdate(session, "GO");
  delay(30); // Let GO leave only after durable pending-version readback.

  // Firmware family: three fast magenta flashes. This deliberate 600 ms wait
  // happens only on this authorized exit, never during ordinary input.
  buttonLightFeedback.cancel();
  for (uint8_t step = 0; step < WAND_HANDOFF_STEPS; ++step) {
    const WandRgb c = wandHandoffColour(step); setLight(c.r, c.g, c.b); delay(WAND_HANDOFF_STEP_MS);
  }
  setLight(WAND_FIRMWARE_MAGENTA.r, WAND_FIRMWARE_MAGENTA.g, WAND_FIRMWARE_MAGENTA.b);
  typedef struct { ble_gap_addr_t addr; ble_gap_irk_t irk; ble_gap_enc_key_t enc_key; uint8_t sys_attr[8]; uint16_t crc16; } peer_data_t;
  static_assert(offsetof(peer_data_t, crc16) == 60, "bootloader peer data layout");
  const bool hasBootloaderPeerService = bootloaderVersion == 0x000B00UL;
  peer_data_t peerCopy = {};
  peer_data_t *peer = hasBootloaderPeerService ? &peerCopy : (peer_data_t *)(0x20007F80UL);
  memset(peer, 0, sizeof(*peer));
  uint16_t sysattrLength = sizeof(peer->sys_attr);
  sd_ble_gatts_sys_attr_get(handle, peer->sys_attr, &sysattrLength, BLE_GATTS_SYS_ATTR_FLAG_SYS_SRVCS);
  peer->addr = conn->getPeerAddr();
  if (conn->secured()) {
    bond_keys_t keys;
    if (conn->loadBondKey(&keys)) { peer->addr = keys.peer_id.id_addr_info; peer->irk = keys.peer_id.id_info; peer->enc_key = keys.own_enc; }
  }
  if (!hasBootloaderPeerService) peer->crc16 = peerCrc16((uint8_t *)peer, offsetof(peer_data_t, crc16));
  // The reviewed0.11.0 bootloader protects its settings pages until a real
  // reset. A soft jump retains that protection. Use the core's established
  // OTA reset (0xA8). Let its SDK service store the peer data and CRC in its
  // own NOINIT layout first, preserving the same Bluetooth address. External
  // interrupts are masked while vectors belong to the bootloader; SVC remains
  // available. Older0.6.1/0.6.2 keep their proven path. — GPT-6.1 Sol
  if (hasBootloaderPeerService) {
    if (sd_softdevice_disable() != NRF_SUCCESS) return "handoff";
    NVIC->ICER[0] = 0xFFFFFFFF; NVIC->ICPR[0] = 0xFFFFFFFF;
    // The nRF52840 has external IRQs in both banks. The generic core's
    // register-array count is not the chip's implemented bank count.
    NVIC->ICER[1] = 0xFFFFFFFF; NVIC->ICPR[1] = 0xFFFFFFFF;
    uint32_t peerResult = sd_softdevice_vector_table_base_set(NRF_UICR->NRFFW[0]);
    if (peerResult == NRF_SUCCESS) {
#if defined(__FPU_PRESENT) && __FPU_PRESENT == 1
      // SDK11's SVC handler recognises a basic PSP exception frame. This is
      // a reset-only exit: discard the old floating-point context, retaining
      // SPSEL so the current C stack and peerCopy remain valid for the call.
      __set_CONTROL(__get_CONTROL() & ~CONTROL_FPCA_Msk);
      __ISB();
#endif
      peerResult = wandSetBootloaderPeerData(peer);
    }
    if (peerResult != NRF_SUCCESS) {
      // No image transfer has started. A normal reset restores the intact
      // application if the service cannot prepare the handoff.
      NRF_POWER->GPREGRET = 0;
      NVIC_SystemReset();
      return "handoff";
    }
    enterOTADfu();
    return "handoff"; // The reset must not return.
  }
  Bluefruit.Advertising.restartOnDisconnect(false);
  conn->disconnect();
  sd_power_gpregret_clr(0, 0xFF);
  if (sd_power_gpregret_set(0, 0xB1) != NRF_SUCCESS) return "handoff";
  if (sd_softdevice_disable() != NRF_SUCCESS) return "handoff";
  NVIC->ICER[0] = 0xFFFFFFFF; NVIC->ICPR[0] = 0xFFFFFFFF;
#if defined(__NRF_NVIC_ISER_COUNT) && __NRF_NVIC_ISER_COUNT == 2
  NVIC->ICER[1] = 0xFFFFFFFF; NVIC->ICPR[1] = 0xFFFFFFFF;
#endif
  if (sd_softdevice_vector_table_base_set(NRF_UICR->NRFFW[0]) != NRF_SUCCESS) return "handoff";
  __set_CONTROL(0); // Switch to MSP, required with FreeRTOS.
  bootloader_util_app_start(NRF_UICR->NRFFW[0]);
  return "handoff";
}

// U: update challenge, authorization and post-update acknowledgement.
// K: provision or remove the update key, accepted only over USB.
static void updateCommand(const char *line, uint8_t length, Transport from) {
  if (length == 3 && memcmp(line, "UF2", 3) == 0) {
    // USB maintenance uses the core's actual MSC/UF2 reset, not1200baud's
    // serial-only reset. Bluetooth cannot expose this recovery mode.
    // Found and fixed by GPT-6.1 Sol.
    if (from != USB_LINK) { sendUpdate(from, "NO transport"); return; }
    if (!updateKeyPresent) { sendUpdate(from, "NO no-key"); return; }
    enterUf2Dfu(); return;
  }
  if (line[0] == 'K') {
    if (from != USB_LINK) { sendUpdate(from, "NO transport"); return; }
    if (length == 2 && line[1] == 'X') {
      // As with clearing an update result, acknowledge only a durable removal.
      // Otherwise the old key would silently return after the next power cycle.
      if (!updateFsReady || (InternalFS.exists(UPDATE_KEY_FILE) && !InternalFS.remove(UPDATE_KEY_FILE)) ||
          InternalFS.exists(UPDATE_KEY_FILE)) { sendUpdate(from, "NO storage"); return; }
      updateKeyPresent = false; memset(updateKey, 0, sizeof(updateKey)); nonceValid = false;
      sendUpdate(from, "KEY removed"); return;
    }
    uint8_t key[WAND_UPDATE_KEY_BYTES];
    if (!wandHexDecode(line + 1, length - 1, key, sizeof(key))) { sendUpdate(from, "NO format"); return; }
    uint8_t saved[WAND_UPDATE_KEY_BYTES] = {};
    if (!writeFile(UPDATE_KEY_FILE, key, sizeof(key)) || !readFile(UPDATE_KEY_FILE, saved, sizeof(saved)) ||
        !wandEqualConstantTime(key, saved, sizeof(key))) {
      updateKeyPresent = false; memset(updateKey, 0, sizeof(updateKey)); nonceValid = false;
      sendUpdate(from, "NO storage"); return;
    }
    memcpy(updateKey, key, sizeof(key)); updateKeyPresent = true; nonceValid = false;
    sendUpdate(from, "KEY saved"); return;
  }
  if (length == 2 && line[1] == 'C') {
    if (!updateKeyPresent) { sendUpdate(from, "NO no-key"); return; }
    uint8_t nonce[WAND_UPDATE_NONCE_BYTES], available = 0;
    for (int i = 0; i < 20 && available < sizeof(nonce); ++i) { sd_rand_application_bytes_available_get(&available); if (available < sizeof(nonce)) delay(1); }
    if (available < sizeof(nonce) || sd_rand_application_vector_get(nonce, sizeof(nonce)) != NRF_SUCCESS) { sendUpdate(from, "NO busy"); return; }
    wandHexEncode(nonce, sizeof(nonce), nonceHex); nonceValid = true; nonceAt = millis();
    char reply[48]; snprintf(reply, sizeof(reply), "C %s", nonceHex); sendUpdate(from, reply); return;
  }
  if ((length == 2 && line[1] == 'V') || (length > 2 && line[1] == 'R')) {
    // UV confirms a successful boot. UR<running>,<target> explicitly
    // acknowledges a failed attempt; a stale request cannot clear a new one.
    if (line[1] == 'V') {
      if (updateResult != WAND_UPDATE_RESULT_INSTALLED) { sendUpdate(from, "NO result"); return; }
    } else {
      if (!wandAcknowledgeFailedResult(line, length, FIRMWARE_NUMBER, updateTarget, updateResult)) {
        sendUpdate(from, "NO result"); return;
      }
    }
    if (!updateFsReady) { sendUpdate(from, "NO storage"); return; }
    if (!wandClearUpdateRecord([] { InternalFS.remove(UPDATE_PENDING_FILE); },
                               [] { return InternalFS.exists(UPDATE_PENDING_FILE); })) {
      sendUpdate(from, "NO storage"); return;
    }
    updateResult = WAND_UPDATE_RESULT_NONE; updateTarget = 0; verifyBlink = false;
    sendUpdate(from, "V ok"); return;
  }
  WandUpdateRequest request;
  if (!wandParseUpdateRequest(line, length, request)) { sendUpdate(from, "NO format"); return; }
  char board[17]; boardIdText(board);
  const WandUpdateContext context = {updateKeyPresent, updateKey, from == BLE_LINK, nonceValid, nonceHex, nonceAt, millis(), board,
                                     FIRMWARE_NUMBER, bankedLimit(), uint16_t(batteryMv > 0xffff ? 0xffff : batteryMv), charging, learning || !wiring.configured() || anyPhysical()};
  const WandUpdateRefusal result = wandAuthorizeUpdate(request, context);
  nonceValid = false; // Single use, success or not.
  if (result != WAND_UPDATE_OK) { char reply[32]; snprintf(reply, sizeof(reply), "NO %s", wandUpdateRefusalName(result)); sendUpdate(from, reply); return; }
  // Normally this never returns; a failed save must leave the current app running.
  const char *failure = enterUpdater(request.version);
  char reply[32]; snprintf(reply, sizeof(reply), "NO %s", failure); sendUpdate(from, reply);
}

// Change only output-data-rate bits, preserving range, axes, calibration and
// filter selection. This direct-register path covers the data sheet's 3.33 and
// 6.66 kHz settings, which Seeed LSM6DS3 2.0.7's settings switch omits.
static bool configureSampleRate(const WandSampleRate &rate) {
  if (!imuReady) return false;
  uint8_t control6 = 0, control7 = 0;
  if (imu.readRegister(&control6, 0x15) != IMU_SUCCESS || imu.readRegister(&control7, 0x16) != IMU_SUCCESS) return false;
  // High-performance mode is required above 208 Hz (ST tables 55, 66, 70).
  if (rate.hz > 208 && ((control6 & 0x10) || (control7 & 0x80))) return false;
  const uint8_t oldXL = activeXL, oldG = activeG, mode = imuMode;
  activeXL = uint8_t((activeXL & 0x0f) | rate.odrBits);
  activeG = uint8_t((activeG & 0x0f) | rate.odrBits);
  imuMode = 0xff; setIMUMode(mode);
  uint8_t actualXL = 0, actualG = 0;
  const uint8_t expectedXL = mode == 2 ? activeXL : mode == 1 ? uint8_t((activeXL & 0x0f) | 0x10) : 0;
  const uint8_t expectedG = mode == 2 ? activeG : 0;
  const bool valid = imu.readRegister(&actualXL, 0x10) == IMU_SUCCESS &&
    imu.readRegister(&actualG, 0x11) == IMU_SUCCESS && actualXL == expectedXL && actualG == expectedG;
  if (valid) { activeRateHz = rate.hz; return true; }
  activeXL = oldXL; activeG = oldG; imuMode = 0xff; setIMUMode(mode);
  return false;
}
static void sampleRateReport(Transport from, bool accepted) {
  char text[96];
  const int n = snprintf(text, sizeof(text), "\nErate hz=%u mode=%u ok=%u\n", unsigned(activeRateHz), unsigned(imuMode), unsigned(accepted));
  if (n > 0 && n < int(sizeof(text))) writeTo(from, text, n);
}

static int hexValue(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
static void command(const char *line, uint8_t length, Transport from) {
  if (!length) return;
  const char c = line[0];
  if (c == '?') { if (length == 1) { sendIdentity(from); if (session == from) sendBattery(); } return; }
  if (c == 'W') {
    if (session != from) return;
    if (length == 2 && line[1] == 'D') watchRest(millis());
    else wiringCommand(line,length,from);
    return;
  }
  if (c == 'R') {
    // Only the already selected link may change the experiment. Queries never
    // restart a session, wake the sensor or change its current power mode.
    if (session != from) return;
    if (length == 2 && line[1] == '?') { sampleRateReport(from, true); return; }
    WandSampleRate rate{};
    if (!wandSampleRateCommand(line, length, rate)) return;
    sampleRateReport(from, configureSampleRate(rate));
    return;
  }
  if (c == 'X') { if ((length == 1 || wandEndRestarting(line, length)) && session == from) endSession(wandEndRestarting(line, length)); return; }
  if (c == 'U' || c == 'K') { if (session == from) updateCommand(line, length, from); return; }
  // A deliberate chord may sleep on USB. Never let a new sender claim
  // the session with a sleep command, or carry a request across sessions.
  if (c == 'Z') {
    if (session != from || (length != 1 && !(length == 2 && line[1] == 'M'))) return;
    manualSleepRequested = length == 2;
    sleepRequested = true;
    return;
  }
  if (c != 'H' && c != 'L' && c != 'M') return;
  // Reject a malformed whole command before it can establish or refresh a session.
  if (c == 'H' && length != 1) return;
  if (c == 'L') { if (length != 7) return; for (uint8_t i = 1; i < 7; ++i) if (hexValue(line[i]) < 0) return; }
  if (c == 'M' && (length != 2 || line[1] < '0' || line[1] > '2')) return;
  if (session != from) {
    wiringNonce[0]=0;
    // A new host session: current state only, never queued edges or old motion.
    stopRestProbe();
    bootSweep = false;
    if (learning) restoreWiring();
    mapDirty=true;
    reportPower = true; sleepRequested = manualSleepRequested = false;
    session = from; clearMerged(); stateDirty = true; chordPhase = 0; localDark = false; loadingBlink = false; verifyBlink = false;
    lastBatteryAt = millis() - 10000; // Report the battery at once.
    probesDirty = true;               // And each replacement-loom input level (firmware 15).

  }
  hostAt = millis();
  if (c == 'L' && length == 7) {
    int v[6]; for (int i = 0; i < 6; ++i) { v[i] = hexValue(line[i + 1]); if (v[i] < 0) return; }
    setLight(v[0] * 16 + v[1], v[2] * 16 + v[3], v[4] * 16 + v[5]);
  } else if (c == 'M' && length == 2 && line[1] >= '0' && line[1] <= '2') setIMUMode(line[1] - '0');
}
static void receiveCommandByte(int c, char *line, uint8_t &length, bool &discard, Transport from) {
  if (c == '\n' || c == '\r') {
    if (!discard) command(line, length, from);
    length = 0; discard = false;
  } else if (!discard) {
    if (length < sizeof(usbLine) - 1) line[length++] = char(c);
    else { length = 0; discard = true; } // Never execute the tail of an oversized command.
  }
}
static void readCommands() {
  if (!Serial) { usbLength = 0; usbDiscardLine = false; }
  if (commandBleGeneration != bleGeneration || !Bluefruit.connected()) {
    bleLength = 0; bleDiscardLine = false; uart.flush();
    commandBleGeneration = bleGeneration; // No partial input crosses a BLE connection.
  }
  while (Serial.available()) {
    const int c = Serial.read();
    if (Serial) receiveCommandByte(c, usbLine, usbLength, usbDiscardLine, USB_LINK);
  }
  while (uart.available()) {
    const int c = uart.read();
    receiveCommandByte(c, bleLine, bleLength, bleDiscardLine, BLE_LINK);
  }
}

static void connectCallback(uint16_t handle) {
  ++bleGeneration; // A previous link's queued status never enters the next link.
  BLEConnection *connection = Bluefruit.Connection(handle);
  if (!connection) return;
  connection->requestPHY();
  connection->requestDataLengthUpdate();
  connection->requestMtuExchange(WandBleOutput::maxMtu);
  // The 15 ms interval itself is requested from the loop once these finish.
  linkConnectedAt = millis(); intervalRequests = 0;
}

void setup() {
  // The core saves and clears RESETREAS during start-up; informational only.
  bootResetReason = readResetReason();
  wokeFromOff = (bootResetReason & POWER_RESETREAS_OFF_Msk) != 0;
  loopTask = xTaskGetCurrentTaskHandle();
  Serial.begin(115200);
  const uint32_t now = millis();
  // loadWiring configures inputs once the board's saved roles are known.
  pinMode(VBAT_ENABLE, OUTPUT);
  digitalWrite(VBAT_ENABLE, LOW); // Keep P0.14 low whenever a battery may be fitted.
  pinMode(CHARGE_STATUS, INPUT_PULLUP);
  analogReference(AR_INTERNAL_3_0);
  analogReadResolution(12);
  notReadySince = now;

  // 500 deg/s: measured fast sweeps clipped at the Puck's 245 deg/s setting
  // (286.7 deg/s full scale). The host still converts to Puck counts.
  imu.settings.gyroRange = 500;
  imu.settings.accelRange = 4;      // The Puck's own 4 g scale.
  imu.settings.accelBandWidth = 50; // The Puck's 50 Hz accelerometer anti-alias filter (Espruino jswrap_puck.c).
  imu.settings.gyroSampleRate = 104;
  imu.settings.accelSampleRate = 104;
  imuReady = imu.begin() == 0;
  if (imuReady) {
    Wire1.setClock(400000); // The built-in IMU is on Wire1; shorter reads, no added wait.
    imu.readRegister(&activeXL, 0x10);
    imu.readRegister(&activeG, 0x11);
    uint8_t control3 = 0;
    if (imu.readRegister(&control3, 0x12) == IMU_SUCCESS) imu.writeRegister(0x12, control3 | 0x40); // Block data update.
    pinMode(PIN_LSM6DS3TR_C_INT1, INPUT);
    attachInterrupt(digitalPinToInterrupt(PIN_LSM6DS3TR_C_INT1), onIMUReady, RISING);
    setIMUMode(0);
  }

  outbound = xQueueCreate(4, sizeof(Outbound));
  Bluefruit.autoConnLed(false);
  // One UART service, one peripheral: reserve only the vendor UUID and GATT
  // table it uses, leaving room for the 247-byte MTU in the core's fixed RAM.
  Bluefruit.configUuid128Count(1);
  Bluefruit.configAttrTableSize(2048);
  Bluefruit.configPrphBandwidth(BANDWIDTH_MAX);
  bleReady = Bluefruit.begin(1, 0);
  Bluefruit.setName("Magic Wand Sense");
  Bluefruit.Periph.setConnInterval(12, 12); // 15 ms, as the Puck requested.
  Bluefruit.Periph.setConnectCallback(connectCallback);
  uartStatus = uart.begin();
  Bluefruit.Advertising.clearData(); Bluefruit.ScanResponse.clearData();
  advDataReady = Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  advDataReady = Bluefruit.Advertising.addService(uart) && advDataReady;
  advDataReady = Bluefruit.ScanResponse.addName() && advDataReady;
  // Board identity for the receiver's selected-board check: test company 0xFFFF + 8-byte ID.
  uint8_t identity[10] = {0xFF, 0xFF};
  const uint32_t id[2] = {NRF_FICR->DEVICEID[1], NRF_FICR->DEVICEID[0]};
  for (int i = 0; i < 8; ++i) identity[2 + i] = uint8_t(id[i / 4] >> (24 - 8 * (i % 4)));
  advDataReady = Bluefruit.ScanResponse.addManufacturerData(identity, sizeof(identity)) && advDataReady;
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32, 244);
  advReady = bleReady && uartStatus == 0 && advDataReady && Bluefruit.Advertising.start(0);
  xTaskCreate(senderLoop, "wandtx", 1024, nullptr, TASK_PRIO_LOW, &senderTask);
  offlineSince = millis();
  readBattery(); lastBatteryAt = millis();
  loadUpdateState(); // After Bluefruit.begin(), which also uses the internal file system.
  loadWiring();
  bootSweep = !wokeFromOff && !verifyBlink;
  notReadySince = millis();
  const WandRgb first = verifyBlink ? WAND_FIRMWARE_MAGENTA :
    (bootSweep ? wandBootColour(notReadySince, notReadySince) : WAND_NOT_READY_WHITE);
  setLight(first.r, first.g, first.b);
  (void)*(volatile const char *)WAND_IMAGE_MARKER; // Keep the marker in the linked image.
}

void loop() {
  // Wake on sensor data-ready or within 5 ms for buttons and commands.
  ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(5));
  uint32_t now = millis();
  bool buttonChanged = false;
  beginRestSample(now);
  for (auto &b : buttons) if (b.update(now)) buttonChanged = true;
  // Offline key edges also reset idle. Live probe changes never clear queued motion.
  for (auto &p : probes) if (p.pin!=retiredPin && p.update(now)) {
    probesDirty = true;
    if (session == NONE && (extraWakeBit(p.pin) || !wiring.configured())) stateDirty = true;
  }
  finishRestSample(now);
  // Independent of the transport and of wake-press action suppression. No wait
  // for Bluetooth or host processing, and no extra motion/input timers.
  if (buttonLightFeedback.observe(physicalButtonMask(), now)) refreshLight(now);
  if (buttonChanged) {
    // Ethan: dragging/scrolling only while held. Never replay a previous
    // control's queued motion with the new button state, including failed sends.
    clearMerged(); stateDirty = true;
  }
  usbOutput.drain(Serial); // Also finish initial identity before any host session exists.
  readCommands();
  if (mapDirty && session!=NONE) sendWiring();
  if (bleReady && uartStatus == 0 && advDataReady && !Bluefruit.connected() && !Bluefruit.Advertising.isRunning() && wandElapsed(millis(), lastAdvRetry) >= 1000) {
    lastAdvRetry = millis(); advReady = Bluefruit.Advertising.start(0);
  }
  // Commands refresh hostAt using millis(). Compare only against a later
  // reading; unsigned subtraction from an earlier tick looks five weeks old.
  now = millis();

  if (session != NONE) {
    const bool linkUp = session == USB_LINK ? bool(Serial) : (Bluefruit.connected() && uart.notifyEnabled());
    if (!linkUp || wandElapsed(now, hostAt) > HOST_TIMEOUT_MS) endSession(false);
  }

  // endSession() above can also advance offlineSince by a tick.
  now = millis();
  bool sent = false; // A new reading joined the merged slot this pass.
  if (imuReady && imuMode && session != NONE) {
    uint8_t status = 0;
    if (imu.readRegister(&status, 0x1E) == IMU_SUCCESS && (status & (imuMode == 2 ? 0x02 : 0x01))) {
      uint8_t raw[12];
      uint32_t us = readyMicros;
      if (uint32_t(micros() - us) > 20000) us = micros();
      if (imu.readRegisterRegion(raw, 0x22, 12) == IMU_SUCCESS) {
        int16_t v[6];
        for (int i = 0; i < 6; ++i) v[i] = int16_t(raw[2 * i] | (raw[2 * i + 1] << 8));
        // Desk sensing reports every eighth 12.5 Hz reading (~1.6 Hz), like Puck.accelOn(1.6).
        const bool publish = imuMode == 2 || (lowRateCount++ % 8) == 0;
        if (publish) { addReading(us, v, imuMode == 2); sent = true; }
      }
    }
  }
  if (session != NONE && (stateDirty || (!sent && wandElapsed(now, lastFrameAt) >= HEARTBEAT_FRAME_MS))) { stateDirty = false; frameWanted = true; }
  if (session == USB_LINK) sendPending(USB_LINK);      // USB writes never block (availableForWrite).
  else if (session == BLE_LINK && (sent || frameWanted)) wakeSender();
  // Ask macOS for the Puck's 15 ms interval after connection set-up settles.
  if (Bluefruit.connected() && intervalRequests < 3 && wandElapsed(now, linkConnectedAt) >= 1500u + 5000u * intervalRequests) {
    BLEConnection *c = Bluefruit.Connection(Bluefruit.connHandle());
    if (c && c->getConnectionInterval() > 12) c->requestConnectionParameter(12);
    ++intervalRequests;
  }
  if (wandElapsed(now, lastBatteryAt) >= 10000) {
    lastBatteryAt = now; readBattery();
    if (session != NONE) {
      // The periodic input heartbeat precedes ordinary telemetry so it does
      // not force battery/link messages to drain ahead of ready motion.
      probesDirty = true; sendProbes(now); sendBattery(); sendLink(); reportPower = true;
      mapDirty=true;
    }
  }
  sendProbes(now); // Firmware 14: deferred while the status queue is busy.

  observeUSBPower(now);
  if (session == NONE) {
    // The Puck power policy's offline behaviour, kept on the board itself.
    // Any grip edge re-arms the offline timers and shows the disconnected light again.
    if (stateDirty) { stateDirty = false; offlineSince = now; if (chordPhase == 2) chordPhase = 0; if (localDark && !chordPhase) { localDark = false; notReadySince = now; setLight(WAND_NOT_READY_WHITE.r, WAND_NOT_READY_WHITE.g, WAND_NOT_READY_WHITE.b); } }
    if (!chordPhase && (physicalButtonMask() & 13) == 13) { chordPhase = 1; chordAt = now; loadingBlink = false; verifyBlink = false; bootSweep = false; }
    if (!usbPowered && !chordPhase && wandElapsed(now, offlineSince) >= OFFLINE_SLEEP_MS && !anyPhysical()) {
      chordPhase = 2; chordAt = now; loadingBlink = false; verifyBlink = false;
    }
    if (chordPhase) {
      // All three: flash every colour twice (100 ms steps), then sleep once released.
      const uint8_t step = uint8_t((now - chordAt) / 100);
      if (step < 4) { const uint8_t v = step & 1 ? 0 : 255; setLight(v, v, v); }
    } else if (!localDark && wandElapsed(now, offlineSince) >= OFFLINE_DARK_MS && !anyPhysical()) { localDark = true; loadingBlink = false; verifyBlink = false; setLight(0, 0, 0); }
    else if (verifyBlink) {
      // Firmware family: slow magenta until the receiver confirms the new version.
      const WandRgb colour = wandVerifyColour(now, verifySince);
      setLight(colour.r, colour.g, colour.b);
    } else if (loadingBlink) {
      // Loop-paced (it wakes at least every 5 ms): no timer, no wait, no session.
      // setLight() writes the LED only when the colour changes (every 250 ms).
      const WandRgb colour = wandLoadingColour(now, loadingSince);
      setLight(colour.r, colour.g, colour.b);
    } else if (bootSweep && !localDark) {
      const WandRgb colour = wandBootColour(now, notReadySince);
      setLight(colour.r, colour.g, colour.b);
      if (wandElapsed(now, notReadySince) >= WAND_BOOT_SWEEP_MS) {
        bootSweep = false; notReadySince = now;
      }
    } else if (!localDark) {
      // Neutral not-ready indication: plain X, lost link or host timeout.
      // The one-minute dark timer is independent of the battery-only sleep timer.
      const WandRgb colour = wandNotReadyColour(now, notReadySince);
      setLight(colour.r, colour.g, colour.b);
    }
  }
  const bool localSleep = session == NONE && chordPhase && wandElapsed(now, chordAt) >= 400;
  // Sleep waits for every grip button to be released so a held chord cannot wake it at once.
  if ((sleepRequested || localSleep) && !learning && !anyPhysical()) powerOff();
}
