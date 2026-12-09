# Magic Wand Dashboard V2

A bench dashboard for the **original XIAO nRF52840 Sense** and three Choc switches. Version `2.0.0` identifies this dashboard; the telemetry protocol remains `wand-v1`. This is a separate diagnostic sketch and dashboard, not the full Puck mouse/HUD/speech firmware. Existing Puck and Control Hand code is unchanged.

## Run after pulling

Requires Python 3.10 or newer. The browser interface uses local files and no external web packages. For automatic USB/Bluetooth reading, prepare a fresh private runtime from the repository root:

```sh
git pull --ff-only
wand_runtime=$(mktemp -d "$HOME/Downloads/magic-wand-dashboard-v2.XXXXXX")
cp -R magic-wand/hardware/xiao-wand-dashboard/. "$wand_runtime/"
python3 -m venv "$wand_runtime/.venv"
"$wand_runtime/.venv/bin/python" -m pip install -r "$wand_runtime/requirements.txt"
"$wand_runtime/.venv/bin/python" -B "$wand_runtime/bridge.py" --hardware
```

Open **http://127.0.0.1:8872/**. Leave that terminal running. Grant the Python reader Bluetooth permission if macOS requests it. Use `--port` to choose another local port. Stop the previous reader before starting a replacement; only one process should own the board. The explicit `--hardware` flag opens the real connections from the private copy. Importing `bridge.py` or running it without that flag does not connect or flash anything.

The board must already run the matching diagnostic sketch below. Plugging in a board with unrelated firmware cannot supply these button readings. The dashboard never uploads firmware automatically.

For the labelled demo or manual browser readers, serve the repository root with `python3 -m http.server 8870 --bind 127.0.0.1` and open `/magic-wand/hardware/xiao-wand-dashboard/` on that server. Browser USB/Bluetooth readers require the corresponding APIs, such as Chrome on macOS, and a device choice after clicking Connect. The automatic local reader also works with an embedded browser because Python owns the hardware connection.

## With the control firmware

Once the board runs the Sense control firmware (`device/sense/`), Wand Receiver is its only
USB/Bluetooth owner. Start the reader with `--receiver` instead of `--hardware`: it observes the
receiver's accepted packets through a same-user datagram socket, opens no hardware connection and
sends nothing back, so it cannot compete for the board or move the pointer. `--hardware` remains
for the diagnostic sketch only; the two modes cannot be combined.

In this mode **Pause wand actions** temporarily stops Wand Receiver's outward actions while readings
continue. The page sends one JSON request to `POST /api/actions` (same origin only); the server writes
a private request file for the receiver and shows only the state the receiver reports in
`status.json`. When Wand Receiver is unavailable the control is disabled. Closing the page doesn't
resume actions; **Resume wand actions** or a receiver restart does. The Data check panel's
**Pointer filtering** row shows the receiver's actual pointer path, so readings are compared knowingly.

### Replacement XIAO loom (firmware 15)

The [replacement wiring record](../../prototypes/sense-rewire-2026-12-06.md#normal-firmware-15) owns the observed contact map and its limits; [replacement-keys.json](replacement-keys.json) owns displayed physical positions and their evidence labels. Firmware 15 shows the physical four-key schematic and a D0–D10 raw list first. The seven reported pins show HIGH/LOW and change counts; D1/D2/D3/D5 remain Not sampled. No additional or reserved GPIO reads are introduced. The R95 physical assignments retain their evidence: the bottom-right position was first inferred, then independently identified with the board out. Its lead subsequently disconnected during seating, so the view preserves the D8 label and explicitly marks in-holder acceptance pending.

The OP1 rest and press contacts are separate from the logical click. The Touchpad indicator follows the driven touch output. Recent OP1 history retains up to 32 contact reports, including both-open travel; a coalesced report leaves exact edge order and timing unknown. The existing ten-second trace remains. Firmware 14 keeps its older map below and firmware 13 keeps the three-switch view.

Raw change counts include both directions after the board's 10 ms debounce filter; they are not press totals. Counters reset when the board restarts, not when the page reloads. Old readings become Unknown rather than implying an open contact. The page does not verify battery wiring or turn a voltage estimate into battery acceptance. Early aim is not installed in firmware 15.

### Top activity and live centre inputs

For firmware 15, the existing Button activity list moves beside the physical diagram, while the same Raw D pins table moves to its former lower card. Their IDs and listeners are reused. Firmware 13/14 retain the legacy arrangement. The centre rows use the same input states as the detailed cards: D4 is active HIGH, and switch contacts are active LOW. Missing/stale input is Unknown.

The display record can name an observed resting contact separately from the firmware contract. After the latest resoldering it shows D7 observed rest and D6 firmware rest independently, alongside D0 press. The preceding D8 rest observation remains historical; D8 is now an unmapped signal. This changes only the diagnostic view. The old four-key assignments are retained as last-verified history; with the current-map flag false, those tiles do not interpret current wire levels as known physical keys. Unmapped key signals remain visible below them. Centre rows show raw levels and change counts. With touch power reported detached, D4 remains a live electrical signal labelled source unverified rather than proof of a touch.

Activity uses the physical name plus pin only for a current verified assignment; otherwise it uses the pin, such as D9 pressed. Direct pin reports replace duplicate logical-channel observations only for pins actually reported. Other legacy channels remain visible. Recent activity (120 rows) and contact history (32 rows) stay bounded in memory across USB/Bluetooth reconnections, with a connection marker and a fresh baseline. Levels, counts and motion state are not carried into the new session. Counter rollback or a changed level with an unchanged counter makes the complete raw report a new baseline. Reader cursor resets request a new baseline rather than replaying earlier changes. Rows are sorted by Mac receipt time; multiple changes in one report are grouped with edge order unknown. Millisecond receipt timestamps are not board-edge timing. A page reload starts a new in-memory history; no recording is enabled by this view.

### R58 key holder (firmware 14)

When packets report firmware 14, the page labels the mouse button D6 and adds an
**R58 key holder** panel: the OP1 centre click's press contact (D6) and resting contact (D8)
shown separately with their combined state, the DFRobot touch output on D4 (high while
touched), the four key positions, and step traces for the last 10 seconds. D0, D1, D4, D6 and
D8 come from the board's `Ein` pin reports; D9 and D10 come from the existing wire channels.
Firmware 13 keeps the original three-switch page. `prototypes/sense-r58.json` is the wiring
record; a test keeps the panel's pins and fitted keys in step with it.

The panel's **Battery** card names the pack from that record's `battery` entry (served at
`/api/r58`, read on each request) and shows the receiver's voltage estimate, the charger flag
and **Runtime: Not measured**. The estimate is Wand Receiver's generic single-cell one, not
calibrated for this pack. A reading over five minutes old, or from a disconnected wand, shows its
age and an unknown charger state. Nothing on the page turns capacity into a runtime; the
[Sense profile](../../device/sense/README.md#r58-battery) describes the unplugged run that would
measure one.

Wand Receiver build 197 logs pin reports but doesn't forward them to the dashboard socket, so
`--receiver` also reads complete `SENSE_EVENT in` lines from the receiver's own log (a same-user
regular file, polled every 20 ms; no other log line reaches the page). `/api/wand` returns them
under `inputs` with their own cursor (`inputs_after`). Times are when this reader saw each
report: they show order, not the switch's own timing. Reports are at least 25 ms apart, so
quicker changes can be merged; the per-pin change counts still record them. The board sends a
report every 10 seconds at rest, so after 12.5 seconds without one the pins show Unknown, never
released. Replace the log reader with a socket message the next time Wand Receiver changes.

Receiver mode saves a ten-minute temporary capture in private `WandReceiver/DebugReadings`
storage (eight rotating files, up to 8 MiB each), then deletes it two hours after capture ends.
The absolute deadlines survive reconnects and restarts; reading the dashboard does not renew them.
An explicit `scripts/review_trace.py capture on` starts a new window for both temporary
recorders. Keep deliberately saved, labelled references outside these temporary directories.
File writing and deadline maintenance run off the receive path;
queue drops and write errors are reported by `/api/wand` under `capture`. `--no-record`
disables this temporary diagnostic history; `--record-dir` chooses its private destination.
It records sensor readings, button states and receiver mode/posted-pointer counters, never
screen video, microphone audio, application titles or text. A moving gyro alone is not proof
of mouse use. From build 105, `measure.py --input <recording-directory> --active-only`
selects intervals where both issued pointer events and actual posted travel increased.
Older captures without those counters cannot establish actual pointer use. Keep the original
recordings when comparing paths; selection changes the analysis, not the saved data.

With the observer running, `python3 -I measure.py --seconds 60` reports cadence, missing readings,
arrival grouping, clipping, the held gravity frame and a gyro scale check from that same read-only
feed. Its arrival times include host scheduling; they are not end-to-end latency.

## What V2 shows

- Independent states for buttons 1, 2 and 3 (left to right): Pressed, Released or Unknown.
- Board press totals since the Sense last restarted in automatic local mode. The activity list starts with the current page/session. Manual browser and demo modes use session-relative counts.
- Acceleration in g including gravity, rotation speed in degrees/s, ten-second histories, and a relative gyro illustration. It drifts; Zero view resets only the illustration, not board calibration.
- Active transport, packet age, receive rate, rejected frames and button activity. A 1.5-second gap or disconnect makes current buttons Unknown and clears current axis values. History remains labelled as old data.
- Save readings exports up to 3,000 accepted packets as JSONL. Cumulative firmware counters preserve brief clicks between received frames.
- A clearly labelled demo with simultaneous buttons, keys 1/2/3 and Pause demo data to exercise stale state. It never connects to hardware.

## Automatic transport selection

The local reader prefers one connected original Sense over Bluetooth. While USB is present, Bluetooth is on standby. After USB removal it looks for exactly one `Magic Wand Sense` advertiser with Nordic UART notifications. The board needs battery power to continue when USB is unplugged. USB reconnection regains priority. This is transport selection; it does not charge the board or turn battery power on.

The local page disables browser device pickers and demo controls so a second browser reader does not compete. Original-Sense bootloader PID `0x0045` and ambiguous devices are not opened. The HTTP API is read-only, bound to loopback, checks Host headers, serves a fixed asset list and excludes device identifiers. Packet receive ages travel with the data so queued samples are not relabelled fresh.

Manual browser mode closes its previous reader when switching sources. It has no automatic fallback, rescan or reconnect. Do not use manual mode at the same time as the local reader.

## Wiring and firmware

| Switch | Sense label | MCU pin | Other contact |
| --- | --- | --- | --- |
| 1 · Left / HUD button | 10 / D10 | P1.15 | GND |
| 2 · Centre / Mouse button | 8 / D8 | P1.13 | GND |
| 3 · Right / Speech button | 9 / D9 | P1.14 | GND |

Use the two metal switch/socket contacts; an ordinary mechanical switch has no polarity. All three share GND. Internal pull-ups make pressed LOW. **No 3V3 wire goes to these switches.** The checked mapping is included in `pin-plan.json`; this dashboard does not depend on another unpublished wiring page.

### OP1 centre click

The [Endgame Gear OP1 Universal Switch Set](https://endgamegear.com/products/op1-universal-switch-set) supplies a socket board and a removable harness. Seat the microswitch in the supplied board. Identify the contacts at the free end of the harness with a meter in continuity mode while the board and harness are disconnected from power.

1. Find the two wires that beep only while the switch is pressed. These are COM and NO.
2. Release the switch. Test each of those wires against the third wire. The one that now beeps is COM. The other is NO.
3. Fit the switch in the holder and repeat the check while the harness is still disconnected. Make sure the pair closes on a press and opens on release.
4. Connect COM to GND and NO to the existing centre input, D8. Insulate the unused wire.

Identify the wires by the meter readings. The connector order and colours on the physical harness are unverified.

### Diagnostic firmware

The sketch is `firmware/wand_diagnostics/wand_diagnostics.ino`, compiled for `Seeeduino:nrf52:xiaonRF52840Sense` with Seeed nRF52 core **1.1.13** and Seeed Arduino LSM6DS3 **2.0.7**. It is not for MG24 or Sense Plus. Use the established private installation workflow for an authorised upload. This repository publishes source and does not install or restart hardware.

The sketch debounces switches for 10 ms and keeps cumulative press counters. USB snapshots are scheduled every 20 ms and Bluetooth snapshots at most every 50 ms when connected. Those are publication targets, not measured transport performance or latency. `imu` is null when no fresh six-axis sample is available; buttons remain valid independently. There is no finger multiplexer, battery reporting, RGB status, sleep, mouse, HUD or dictation code in this sketch.

## Wire format

Each transport carries newline-delimited JSON, including a leading newline for framing recovery:

```json
{"schema":1,"sensor":"wand","seq":1,"ms":20,"buttons":{"thumb":false,"index":false,"middle":false},"presses":{"thumb":0,"index":0,"middle":0},"imu":{"ax":0,"ay":0,"az":1,"gx":0,"gy":0,"gz":0}}
```

The original sketch’s `thumb`, `index`, `middle` keys identify D8, D9, D10 respectively. These legacy wire-channel names do **not** describe fingers: the grip buttons are numbered 1, 2, 3 left to right, so D10 is 1 (left), D8 is 2 (centre) and D9 is 3 (right). The dashboard labels and `pin-plan.json` preserve this distinction without requiring a firmware upload.

`seq`, `ms` and optional `presses` fields are unsigned 32-bit values. Wrapping is accepted; duplicate/out-of-order sequences are rejected. A board reboot needs a new reader session. All three buttons must be explicit booleans. `imu` may be null; otherwise all six axes must be finite numeric values. No device identifier or calibration is exported. Control Hand's `sensor: hand` and Puck packets are rejected rather than reinterpreted.

## Verification

From the repository root:

```sh
node --test magic-wand/tests/xiao-wand-dashboard.test.mjs magic-wand/tests/xiao-local-bridge.test.mjs
npm run check
```

Tests cover framing, invalid packets, short presses, simultaneous buttons, stale data, sequence wrap, USB priority and mock browser transport cleanup. They never connect to hardware.

On 28 October 2026 the sketch compiled using 125,820 bytes of flash and 14,564 bytes of globals. A separate authorised private installation produced real USB and Bluetooth packets containing all three button fields and the built-in IMU. The board press counters increased during testing. Battery-powered Bluetooth was subsequently observed live after the battery was connected. These observations do not establish solder quality, every physical control's acceptance or long-term Bluetooth reliability.

See [Seeed's original XIAO nRF52840 reference](https://wiki.seeedstudio.com/XIAO_BLE/), [Chrome Web Serial](https://developer.chrome.com/docs/capabilities/serial) and [Chrome Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth).


### Hardware detection and firmware connection

Receiver 202 publishes passive hardware observations separately from live telemetry: original Sense USB absent/running/bootloader, the existing CoreBluetooth link state, and the accepted firmware identity. The dashboard never opens a second connection to obtain them. Observations arrive about once a second; after 2.5 seconds without one the hardware labels become Unknown. The last 24 changed observations are retained by the local reader, and the view shows the most recent 12. A bootloader can therefore be detected while application readings remain unavailable. USB detection does not prove all solder joints or sensor wiring.
