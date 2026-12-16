# Building Magic Wand

This is the `magic-wand/` component of the controller monorepo. Run the commands in this guide from this folder:

```sh
cd magic-wand  # From the repository root
```

The published site stays in `../docs/`; root `npm run check` checks every component.

For the local 3D assembly viewer on macOS, run `python3 scripts/serve_assembly.py --install`
once and open the URL it prints. The login service restarts a stopped server and survives
the command or chat ending. It is available while the Mac is awake and logged in.
Use `npm run serve:assembly` for a temporary foreground server on other systems.
After an edit, reload the same URL normally. The server rereads the viewer page, scripts,
styles and JSON on each request, including scripts imported from other folders.
Run `node --test tests/assembly-refresh.test.mjs` to check the reload response when a script
changes but keeps its old modification timestamp.

This is a source-only project. There’s no packaged, signed or notarised receiver, and no release.
These steps describe the parts in this repository; they haven’t been rehearsed end to end on a
second wand.

## What you need

- A [Puck.js](https://www.espruino.com/Puck.js) v2.1 running Espruino.
- Three momentary push buttons, wire, and a tube or handle. Ethan’s wand is a roughly 50 cm carbon-fibre tube with the Puck at the tip and the buttons on the grip.
- A Mac with macOS 13 or later and the Xcode command line tools (`swiftc`, `codesign`).
  Build the receiver with the macOS 27 SDK or later. Its handwriting feature uses PencilKit on macOS 27 or later.
- Python 3.10+ and Node.js 22+ for the build and tests.
- Optional, for the HUD button and the speech button: [Agentic Mouse](https://ethansk.github.io/agentic-mouse/) and [Agent Flow](https://ethansk.github.io/AgentFlow/) builds with wand support. Neither is published yet, so with public builds only pointing, clicking, dragging and scrolling work.

## 1. Wire the buttons

| Button | Puck pin | Role |
| --- | --- | --- |
| The speech button | `D30` | Speech to text |
| The HUD button | `D2` | Agentic Mouse HUD |
| The mouse button | `D1` | Mouse |

Connect the other side of each button to `GND`. The device code turns on the Puck’s internal
pull-ups, so a press reads low and no resistors are needed. If you mount the Puck differently,
check the gyro axes in `CONFIG` at the top of the device code: the wand maps the gyro’s z axis to
sideways movement and its x axis to up and down.

## 2. Install the complete saved device program

From the repository root, run `npm ci`, then from this component run
`python3 scripts/build.py`. The pinned minifier removes formatting without
changing variable names or compressing behavior.

`device/generated/persistent/manifest.json` maps each payload to its Puck Storage
filename and records its byte count and checksums. Install the whole set:

| Payload | Puck Storage name |
| --- | --- |
| `base.js` | `wand.boot.v4` |
| `bridge.js` | `wand.bridge.p1` |
| `power.js` | `wand.power.p1` |
| `startup.js` | `.bootcde` |

Use the documented Espruino `Storage.write(name, data, offset, size)` API with
bounded chunks. Inventory and back up an existing device before reclaiming old
images. Read back and verify every payload; activate `.bootcde` only with its
dependencies present. Flash compaction can move running function bodies, so do
it in a maintenance session with the old program stopped, before the clean boot.
Do not call `save()` over these flash-backed sources.

The startup contains the HID module, initializes the base and complete motion
bridge, loads the power policy and restores the device's `wand.zero` calibration
record. It does not depend on an old `.varimg` interpreter snapshot. The private
installer has been exercised on Ethan's wand; this is still not a packaged
installer for another owner's device.

Disconnect the programming console before starting the receiver. Verify a clean
saved-program restart and then a normal receiver connection without code upload.
Calibration is private device data, not a public firmware payload: an existing
wand keeps its accepted values, and a new wand learns its own stationary zero.

## 3. Build the receiver

```sh
zsh scripts/build_receiver.sh
```

This checks the generated files, compiles `receiver/Sources/*.swift`, adds the upload commands and
the compacted bridge from `device/generated/`, and ad-hoc signs `build.noindex/Wand Receiver.app` for your
Mac. It includes the Magic Wand icon from `receiver/AppIcon.icns`.

The checked-in icons are ready to use. To change the framing, lights or finishes, edit
`scripts/render_icon.py`. The scene reads the same assembled mesh as Diagnostics. From
this directory, rebuild the artwork with Blender 5.3 and Pillow, then refresh the site:

```sh
node scripts/debug_assembly.mjs --check
blender -b --factory-startup --python-exit-code 1 -P scripts/render_icon.py
python3 scripts/make_images.py
python3 scripts/build.py
```

To inspect the scene, append `-- studio.blend` to the Blender command with an unused
filename. That file is a generated preview. Keep changes in the script so the camera and
materials can be rebuilt from the current assembly.

This command does not install or replace an app. For the agent-maintained private Receiver
installation, use the [private installer interface](../.agents/skills/magic-wand-dev/references/receiver-installation.md),
which links the canonical shared staging policy and preserves the Receiver's runtime guards.
Do not reuse old inline swap commands or retained rollback paths as installation starters.

The bundle identifier is `com.ethansk.wand-receiver`. If you already run an installed copy, change
`CFBundleIdentifier` in `receiver/Info.plist` and the `codesign` identifiers in the script for your
build, so macOS doesn’t confuse the two apps or their permissions.

## 4. Point it at your Puck

Create `~/Library/Application Support/WandReceiver/device.json`:

```json
{ "name": "Puck.js xxxx" }
```

Use the name your Puck advertises (the Espruino Web IDE’s device list shows it). You can add
`"identifier"` with the Puck’s CoreBluetooth UUID later; it only lets reconnects skip scanning.
`device.json` is ignored by Git.

## 5. Run it

1. Open `build.noindex/Wand Receiver.app` once. Its window opens on **Settings**:
   pointer sensitivity, click style, control version, filtering, rotation, review gestures and
   the Wand Guide. Changes save automatically through their existing private configuration
   owners and apply to the running receiver. Unavailable choices explain which profile or
   control version they need. **Diagnostics** opens the existing Sense dashboard with connection
   state, button activity, motion readings and packet statistics. Opening the app again or
   choosing the menu-bar **Magic Wand** name/version row brings this same window forward.
   Closing it leaves reception running; **Quit Wand Receiver** in the app menu stops it.
2. Allow Bluetooth when asked, and turn on Accessibility for Wand Receiver in System Settings →
   Privacy & Security. Starting it with `--request-permissions` shows the Accessibility prompt.
   It only connects once Accessibility is on, because it posts pointer, click and wheel events.
3. On each connection it compares the Puck’s runtime version with `wand-runtime-version.txt`.
   If they differ it uploads `wand-commands.json` (orange while updating), then sends the bridge
   one statement at a time.
4. To start it at login, add it to Login Items or a LaunchAgent. Pass `--background` in a LaunchAgent
   to start reception without opening the window. Ethan’s install uses a LaunchAgent.

Use **Settings…** (⌘,) for settings, and **View → Settings / Diagnostics** (⌘1 / ⌘2) to
switch panes. Sense sensitivity is shown relative to its standard gain: 100% keeps the
existing 1.1725 gain. Firmware 17 and later follows the pointer only while the touch pad
is held; settings describe this rule without offering an opt-out. Changing click style
during a held gesture takes effect after release.

The Diagnostics pane bundles the existing dashboard and observes the receiver's accepted feed; it never
opens a second USB or Bluetooth connection. It needs Python 3.10+ at one of the standard Homebrew
or Apple developer-tools paths. It starts the local observer only when Diagnostics is first opened,
without automatically saving sensor readings, and reuses an already running local dashboard.
Opening Settings alone does not start a dashboard process.

### Agent access to Settings

`npm run mcp:build --workspace magic-wand` builds the local stdio MCP adapter in
`magic-wand/build.noindex/agent-control/settings.mjs` (from the repository root).
Configure an MCP client to run that file with Node 22 or later. It targets the current
user's already running `~/Applications/Wand Receiver.app`; it never launches the app
or opens another hardware connection. Run the build again after changing its source.

Read `settings_guide` and `settings_read` first. Supported setting names, current
values and availability come from the native Settings controller. `settings_change`
sends a private bounded request to that same controller, with results in a native
receipt. `settings_receipt` checks an uncertain outcome; never repeat an unknown
request automatically. Changes apply per key, so a batch can have both successes
and errors. The adapter uses directory events rather than periodic status polling.

| Surface | Agent coverage |
| --- | --- |
| All eight Settings choices | Native read, validation, save/apply and receipts |
| Current build, connection, permissions and fixed pointer rules | Bounded native read |
| Guide/instructions | MCP startup instructions, guide tool and resource |
| Window navigation, full diagnostics and maintenance actions | Outside this settings adapter |

Client configuration and native protocol checks are separate: after adding the server,
an already open agent chat may need its client's normal tool refresh before these tools
appear. A configured server alone does not establish that connection.

Logs and status are in `~/Library/Application Support/WandReceiver/` (`receiver.log`,
`status.json`). Quitting with `SIGTERM` or `SIGINT` restores the Puck’s original Bluetooth mouse
sender before the receiver exits.

The HUD button talks to Agentic Mouse and the speech button to Agent Flow over same-user local sockets. The receiver only
accepts HUD context from `/Applications/AgenticMouse.app` and follows recording state for
`/Applications/AgentFlow.app`.

## 6. Change the controls

Edit `device/wand-mode-bridge.js`, update `wand.json`, then run:

```sh
python3 scripts/build.py
node --test --test-concurrency=2 tests/*.test.*
```

A rebuilt receiver sends a changed bridge on its next connection, because the bridge’s SHA-256 no
longer matches the Puck’s. A running receiver can also take a bridge without reconnecting: write
`// WAND_BRIDGE_UPDATE`, a newline and the contents of `device/generated/wand-mode-bridge.compact.js`
to `~/Library/Application Support/WandReceiver/maintenance.js` with mode `600`, then send the
receiver `SIGUSR1`. It caches that bridge for the same runtime and receiver build, so raise
`CFBundleVersion` in `receiver/Info.plist` when you rebuild; otherwise the cached bridge keeps
winning over the bundled one.

Changing the device program below its `// Adjust only` line changes the runtime version, so the
receiver re-uploads the whole runtime on the next connection.

## Checks

```sh
python3 scripts/build.py --check
python3 scripts/vendor.py --check
python3 scripts/check.py           # website checks only
node --test --test-concurrency=2 tests/*.test.*
npm --prefix .. run check          # repository-wide checks, including privacy
```

`tests/` runs the real device code and bridge through the website’s Espruino shim with a simulated
clock. These tests don’t replace trying the wand: physical feel, light colours and Bluetooth timing
only show up on the hardware.

Keep the explicit two-file concurrency limit: several native fixtures compile Swift. Running every
file at once can make the same Mac that receives the wand unresponsive. The package scripts carry
the limit themselves so npm's executable-path changes cannot bypass a shell wrapper.

## XIAO nRF52840 Sense wand

The Sense is a separate profile; the Puck steps above are unchanged. Install
`device/sense/wand_sense/wand_sense.ino` on the original XIAO nRF52840 Sense through the
private installation workflow, then set `{"profile": "sense"}` in `device.json`. The receiver
runs the canonical Puck program on the Mac for it, so every control and option above applies.
See [device/sense/README.md](device/sense/README.md) for wiring, protocol, axes and checks.

## Experimental wrist-roll compensation

The native receiver defaults to the original fixed mouse axes. To try gravity-based
wrist-roll compensation, add `"orientationCompensation": true` to
`~/Library/Application Support/WandReceiver/feature-flags.json`. Preserve any other
keys in that file. The receiver reloads it every five seconds; set the value to
`false` to return to the original mapping without reinstalling.

This changes native mouse pointing only. It reuses existing gravity telemetry,
rotates angular rates before the existing filter and sensitivity, and adds no
pointer buffer. It also corrects horizontal heading sensitivity as the tip rises,
before the nonlinear speed curve; correction is capped at 2x near vertical.
The chosen vertical multiplier and one-third held gain still apply afterward. HUD and chord scrolling retain their device-side mapping. This is
not absolute 3D position tracking; near a vertical shaft or during obvious
acceleration shocks it retains the last usable rotation estimate. Physical feel
still needs testing with the actual grip.


### Optional quiet long-hold stop

`quietMouseHold` is off by default in `feature-flags.json`. A normal tap exits
follow without clicking; automatic stillness clicking remains enabled. Enabling
this flag restores the earlier quiet long-hold stop on release.

### Sense wireless application updater

The host updater needs one complete, updater-capable USB installation first. It updates
only the application, using an application-only Nordic/Adafruit legacy DFU package
for the original XIAO nRF52840 Sense. It does not replace the bootloader or SoftDevice.
The firmware-7-to-8 wireless transfer has been verified on the original Sense with
bootloader 0.6.1, including restart, Bluetooth reconnection and result confirmation.
Interruption recovery remains unverified; USB recovery is still required when the
bootloader cannot return to the application. This is not a promise that USB will
never be needed again.

Firmware 8 pulses white every 275 ms while starting or waiting for a receiver,
then uses the connected mode colour. The existing one-minute offline dark timeout
still applies. Receiver-update colour cycling, magenta firmware handoff/verification
and the shorter two-flash sleep cue remain separate.

The existing receiver watches its private support directory for
`firmware-update.request`. The installation workflow first checks Agent Flow is idle,
warns about the interruption, and validates the selected board/package. It then
writes an owner-only (0600) request atomically:

```json
{"version":1,"id":"<32 lowercase hex>","package":"<absolute unpacked package directory>","sha256":"<64 lowercase hex image hash>","firmware":7,"firstTrial":true,"acceptUSBRecovery":true}
```

The package must contain `manifest.json` and its named `.bin` and `.dat` files.
Preflight checks the exact image hash and embedded board/version marker, reviewed
bootloader 0.6.1, 0.6.2 or 0.11.0, the exact original Sense SoftDevice/memory layout,
conservative application-size cap, key, battery and Bluetooth connection.
`firstTrial` allows an explicitly requested trial of a source-reviewed bootloader;
it does not mean that hardware was already proven. Independently,
`acceptUSBRecovery` must be explicitly true: these bootloaders use single-bank
updates and erase the running application before receiving its replacement.
An interrupted or invalid transfer can leave no runnable application. Resetting
cannot restore those overwritten bytes; recovery then requires the checked
application ZIP over the existing USB bootloader. The default is false, including
older requests that omit this field. The application updater does not change the
bootloader. The installed bootloader survives ordinary firmware updates. A separate
bootloader replacement uses the official USB workflow and its own risk approval.

Firmware 24 and later use bootloader 0.11.0's documented SDK peer-data service
before the core OTA reset. The service owns the peer record and CRC layout;
the reset clears flash protection retained across a soft jump. Earlier application
versions need this correction installed over USB once. Bootloader 0.6.1/0.6.2 keep
their existing handoff.

Receiver 220 supports up to 244 bytes per update packet with reviewed bootloader
0.11.0, bounded by the actual negotiated Bluetooth write length. The older
0.6.1/0.6.2 bootloaders retain their 20-byte limit. One packet per receipt remains
the default. A real firmware-24-to-25 Bluetooth update on Receiver 221 negotiated
244-byte packets for a 145,296-byte application: transfer took 62.5 seconds and
the complete update through confirmed reconnection took 71.4 seconds. The earlier
20-byte firmware-18 update took 461 seconds for 144,776 bytes. These are two
observed updates, not a controlled radio benchmark or a guaranteed future time.

Read `senseFirmwareUpdate` in `status.json` for the result. A request is consumed
once and never replayed across receiver restarts. Reconnecting cannot start an update.
If a previous attempt left a pending result, a separate owner-only
`firmware-update-reconcile.request` acknowledges only that exact observed result:

```json
{"version":1,"id":"<32 lowercase hex>","boardID":"<16 lowercase hex>","running":6,"target":7}
```

`running` and `target` must match the connected identity and pending target. Different
numbers acknowledge `not-installed` while preserving the failure; equal numbers
acknowledge `installed`, including after a receiver restart. The host waits for the
board's acknowledgement before clearing its pending status. Another normal update
request is required for a retry. Both request types are removed at receiver startup.

Source checks (no device connection or native input):

```sh
npm run check
swiftc -typecheck magic-wand/receiver/Sources/*.swift
```

Run those commands at the repository root. The test wildcard includes the updater
protocol, persistence and fake-Bluetooth transport tests; no additional package
script or installed application is needed.

## Temporary update work

The private installation workflow can keep an already awake wand reachable while
preparing changes. Atomically write a same-user mode-0600 `update-work.json` in
Wand Receiver’s Application Support directory. Its only fields are `version: 1`
and `expiresAt`: a Unix timestamp no more than one hour ahead. Renew it to one hour from
each wand development change or feature discussion, and periodically during
active work. Leave the remaining hour when a reply or installation finishes;
write zero only for an explicit end/cancel, not ordinary completion. The receiver reports
the applied `updateWork.active` and `updateWork.expiresAt` in `status.json`.

The lease survives receiver replacement, keeps normal dark idle and all input
unchanged, and prevents automatic deep standby. Expiry or explicit end starts a
fresh five-minute deep-standby grace period. The three-button manual shutdown
still wins. This cannot remotely wake a radio that was already powered off.
The physical Sense board retains its independent five-minute offline shutdown
if the Mac disappears; the lease is not a promise to stay awake out of range.


### Reversible Sense rate experiments

Firmware13 and receiver191 support a reusable persistent bottom-left experiment label. The receiver reads a private `experiment.json` in its existing WandReceiver application-support directory, without restarting or creating a second Bluetooth connection:

```json
{"version":1,"visible":true,"label":"Refresh rate","sensorHz":6660}
```

Write the file atomically with owner-only permissions. Accepted rates are104,208,416,833,1660,3330 and6660Hz. The receiver sends a rate command only on supported firmware, confirms the firmware's readback, and limits unacknowledged retries. The label separately shows configured sensorHz, received readings/s (including the board's existing merged count), received reports/s and posted pointer events/s. An idle wand naturally reports no pointer events. It remains visible across app restarts until `visible` is set to false. Hiding the label does not itself revert an active experiment: set `sensorHz` to104 to revert. A board reboot starts at104Hz before the receiver reapplies an explicit saved experiment.

This is an experiment, not a guaranteed end-to-end6660Hz mouse. The existing400kHz sensor bus cannot read every conversion at the highest ODR, and Bluetooth can represent multiple readings in one report. The panel counts what actually arrives; it does not queue or synthesize extra pointer positions.
