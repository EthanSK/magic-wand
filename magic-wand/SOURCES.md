# Sources and provenance

Ethan renamed the three grip buttons on 30 October 2026: Bottom is now the mouse button,
Middle the HUD button and Top the speech button, and double-clicking the speech button replaces
“Double Top”. Dated entries below keep the names used at the time. The wire edges (`@BOTTOM`,
`@MIDDLE`, `@STT`), receiver log tags (`BOTTOM_HOLD_*`), button ids and saved Puck entry points
(`middlePress`, `wandBottomPress`, `wandBottomRelease`) keep the earlier names for compatibility.

## Where the code came from

The wand was built in one of Ethan’s private working directories, alongside logs, receipts and
installation records. On 16 October 2026 `scripts/import_private.py` copied only the canonical
sources into this repository. `data/import.lock.json` records each file’s original and public
SHA-256; the private directory’s path isn’t recorded.

| Repository file | Origin | Change |
| --- | --- | --- |
| `device/wand-mouse-prototype.js` | Base Puck program | None |
| `device/wand-mode-bridge.js` | The current controls, applied over Bluetooth | None |
| `receiver/Sources/main.swift` | Wand Receiver | Device identity moved to `device.json` (below) |
| `receiver/Sources/WandControlTransport.swift` | HUD and speech sockets | None |
| `receiver/Sources/WandContextListener.swift` | Agentic Mouse HUD context | None |
| `receiver/Sources/WandRecordingState.swift` | Agent Flow recording state | None |
| `receiver/Sources/WandReviewTrace.swift` | Bounded opt-in local review point capture | None |
| `receiver/Sources/WandUART.swift` | Shared receiver and saved-program-console packet sizing | None |
| `receiver/Sources/WandExperimentModel.swift` | Validated experiment configuration, rate readback and constant-memory counters | None |
| `receiver/Sources/WandExperiment.swift` | Persistent non-activating experiment panel and bounded runtime rate requests | None |
| `receiver/Sources/WandPointerControl.swift` | Display bounds, LOW routing, rough loops, HIGH dwell clicks and desk inference | None |
| `receiver/Info.plist` | Receiver bundle 1.2.33 (38) | None |
| `receiver/Sources/WandDeviceConfiguration.swift` | Written for this repository | New |

The installed receiver pinned one Puck’s CoreBluetooth identifier and advertised name. The public
copy has exactly four changes in `main.swift`: it reads both from `device.json`, refuses to connect
until one is set, and matches the name through `WandDeviceConfiguration`. The import script refuses
to write if any other identifier, home-directory path or token pattern would survive.

The private directory also held generated files; this repository regenerates them instead of
copying them:

| Generated file | Built by |
| --- | --- |
| `device/generated/wand-runtime-version.txt` | SHA-256 of the device program below its `// Adjust only` line |
| `device/generated/wand-commands.json` | The device program split into complete statements, for upload |
| `device/generated/wand-runtime.js` | The same program as one command |
| `device/generated/wand-boot.js` | The statements the Puck keeps in storage for boot |
| `device/generated/wand-mode-bridge.compact.js` | The bridge without comments, one statement per line |

`scripts/device_build.py` keeps the original algorithms. From the imported sources it reproduces
the private build byte for byte: runtime `wand-e1ce30d7c407`, commands SHA-256 `33bf21e3…`,
runtime SHA-256 `e25a4de5…`, boot image SHA-256 `b334feb2…` and bridge revision `c6948df5…`.
The bridge revision matches the receiver 1.2.33 (38) bundle, private cache and final live patch readback. The final power-state correction retained calibration and reported no error flags. Earlier large diagnostic queries raised LOW_MEMORY warnings without an observed out-of-memory failure. New gestures still need a physical check.
`tests/manifest.test.mjs` recomputes these identifiers on every run.

The private `wand-status.txt` described receiver 1.2.1 and an older button layout, so it wasn’t used.
Ethan’s interaction contract from the same directory was the reference for the controls in
`wand.json`; the tests compare those controls with the code, not with the contract.

### Tests

`tests/device-modes.test.cjs`, `tests/scroll-chord.test.cjs` and `tests/handshake.test.cjs` are ports
of the wand’s private regression scripts, rewritten to use the website’s Espruino shim. Each device
scenario runs with the readable bridge and with the compacted bridge sent statement by statement,
like the receiver. Older private scripts that tested superseded layouts weren’t ported.

## Left out

- Logs, install receipts, readback dumps, notification and speech payloads, and screenshots.
- Earlier receiver builds, rollback apps, device backups and private console tools.
- Purchase research and baskets for lighter switches. Those switches aren’t fitted, so the site
  doesn’t describe them.
- Agent prompts, transcripts and review notes.
- Copies of Espruino’s C sources that were kept for reference.

## Receiver icon

[The Blender scene](scripts/render_icon.py) uses the fitted R103 assembly from
[Diagnostics](scripts/debug_assembly.mjs). The camera looks along the carbon rod.
The render omits the guide’s example wiring. Colours and lighting are artwork choices.
[The packaging script](scripts/make_images.py) uses that one render for the app,
Settings, Diagnostics, the website and the link preview.

## The demo

`docs/sim/espruino.js` provides just the Espruino APIs the wand uses. It evaluates the unmodified
device program and compacted bridge in a Web Worker, like the Puck’s REPL. Espruino’s
`Function.replaceWith` changes a function in place; the shim gives each top-level device function a
stable forwarder, so the bridge’s replacements reach the same watches, timers and listeners.

| Demo part | Based on |
| --- | --- |
| Device behaviour, lights and timing | The real device program and bridge |
| `docs/sim/receiver.mjs` | A port of `receiver/Sources/main.swift`’s message handling |
| `docs/sim/pointer.mjs` | A port of `WandPointerControl.swift`’s circular-scroll recogniser; native and demo traces are compared on macOS |
| `docs/sim/hud.mjs` | A port of Agentic Mouse’s wand grid navigator, wheel-detent tracker and persistent HUD controller, from Ethan’s local Agentic Mouse build on 16 October 2026 (MIT, not yet published) |
| HUD labels and colours | Agentic Mouse’s published `simulator-data.json`, revision `e5fbb056` (v1.0.182 (188)), via `scripts/sync_hud.py` into `data/agentic-mouse-hud.json` |
| Agent Flow | Its public Primary behaviour: the first press starts, a later press stops on release |

What the demo doesn’t reproduce:

- Gyro readings are derived from the visitor’s aim at about 60 readings a second; the real wand
  requests 104 Hz. The native receiver processed about 50 samples per second in the latest
  active windows. This is sample throughput, not a measurement of end-to-end latency.
- Bluetooth delay, the Puck’s 20 ms switch debounce and its memory limits aren’t simulated.
- The 3D wand turns a quarter as far as the simulated sensor, so its tip stays below the HUD.
- HUD cards only report what they would do; child pages, held keys and app actions aren’t run.
- The Mac’s double-click interval is fixed at Ethan’s 0.8 seconds; a wheel line scrolls 14 points.

## Hardware

The Puck.js v2.1 at the tip of a roughly 50 cm carbon-fibre tube, with three separate wired
momentary buttons on the grip, comes from Ethan’s description of the current wand. The pins come
from the device code. There’s no photo; the website’s schematic and 3D model are illustrations, and
the button spacing and wire route in them are not measured. The flat Puck orientation in the 3D
model follows the device code’s axis mapping.

## Facts on the website

| Statement | Evidence |
| --- | --- |
| Controls and gestures | `device/wand-mode-bridge.js`, `docs/sim/receiver.mjs`, and the pipeline tests |
| Light colours and priority | The bridge’s `updateLights`, checked in `tests/manifest.test.mjs` |
| Gain 86.4, vertical × 1.4, 104 Hz requested, guards and timings | Device program and bridge, checked in tests |
| About 35 Hz processed | A measurement in Ethan’s wand session; not reproduced by these tests |
| Earlier controls physically tested; latest gestures and tuning unconfirmed | Ethan’s confirmations predate the endpoint-click and scroll-tuning changes |
| Newest guard passed device checks; feel unconfirmed | The 16 October 2026 readback; no physical confirmation yet |
| macOS pairing stalled | The wand session’s attempt at native HID bonding |
| Agentic Mouse wand support unpublished | Its wand files weren’t on `EthanSK/agentic-mouse` `main` on 16 October 2026 |
| Agent Flow wand input unpublished | Its public decoder accepted only `corsair` and `razer` sources on 16 October 2026 |

End-to-end latency, accuracy and battery life haven’t been measured, and the site doesn’t claim them.

## Third-party material

| Material | Licence | Notes |
| --- | --- | --- |
| Three.js 0.185.1 (`docs/lib/three-0.185.1/`) | MIT, `LICENSE.txt` | From the npm tarball, checked against its registry SHA-512. 0.186.1 ships no minified builds; 0.185.1’s match the files Agentic Mouse vendors |
| Big Shoulders Display | SIL OFL 1.1 | © 2019 The Big Shoulders Project Authors |
| Atkinson Hyperlegible Next | SIL OFL 1.1 | © 2020–2024 The Atkinson Hyperlegible Next Project Authors |
| Atkinson Hyperlegible Mono | SIL OFL 1.1 | © 2020–2024 The Atkinson Hyperlegible Mono Project Authors |
| Agentic Mouse HUD labels and colours | MIT | Ethan’s project |

`scripts/vendor.py` downloads these at pinned versions and `data/vendor.lock.json` records their
hashes. Fonts are Google Fonts’ Latin WOFF2 subsets.

The device code uses Espruino’s `ble_hid_mouse` module, which the Espruino Web IDE supplies; it
isn’t bundled here. Its Bluetooth advertising follows Espruino’s HID documentation. The UART UUIDs
in the receiver are the public Nordic UART Service. Puck.js and Espruino are made by Pur3 Ltd; this
project isn’t affiliated with them.

## Wand-only Command-Enter

`integrations/agentic-mouse/wand-command-enter.patch` records the four-file incremental change from the earlier local wand integration to the installed Agentic Mouse 1.0.261 (267). It is a recoverable source patch, not a complete Agentic Mouse distribution, and requires that earlier unpublished wand integration. The native handler holds Command across Return down/up and releases it on cancellation. The card is labelled `⌘↩ Steer` only for the wand; Corsair and Razer retain Enter. Focused tests and the full Agentic Mouse gate passed before signed installation; actual Steer acceptance remains unconfirmed. `wand.json` applies that card title over the unchanged published shared-mouse snapshot when generating the demo.

## App-specific review

`integrations/agentic-mouse/wand-app-review.patch` records the incremental source changes used by signed Agentic Mouse 1.0.262 (268). It depends on the earlier unpublished wand integration and is not a complete distribution. The receiver asks Agentic Mouse to enter the actual frontmost app’s controls, then consumes its same-user app context. In VS Code, Bottom sends source-isolated, ordered review requests to Better Git 1.2.127 over its registered URI handler; it reuses the existing staging transaction, Undo and file-range logic. Better Git is published on the Marketplace and its `codex/wand-review` source branch; the Agentic Mouse changes remain unpublished.

The main-HUD browser snapshot does not implement app-specific pages or the VS Code staging transport. Its double tap dismisses that snapshot; the installed receiver’s double tap enters the current app’s controls, and a second double tap leaves them. Native regression checks cover both modes and directions against real Git-index state. Physical wand acceptance of this integration is still pending.

## Horizontal app switching

`integrations/agentic-mouse/wand-horizontal-switcher.patch` preserves the incremental change installed in signed Agentic Mouse 1.0.263 (269). While holding the Switch App card, horizontal wand movement selects the next or previous app using the existing Command-Tab lifecycle; release chooses it. The patch includes focused control and modifier-lifecycle tests, and the complete native check passed before installation. The installed app’s signature, input readiness, command-socket ownership and unchanged mouse configuration were verified. Physical acceptance of horizontal selection remains pending. This patch depends on the earlier local wand integration and is not a standalone Agentic Mouse distribution.

## Sensor-rate and update readiness

Receiver 1.2.33 (38) retains 104 Hz after a 208 Hz trial felt more jumpy to Ethan, and keeps
1.6 Hz accelerometer-only idle sensing. The motion calculation uses private scalar state and cached references while keeping the accepted integration,
angular tolerance, gain and ordinary button-aware sender. Host tests compare exact reports with
the preceding calculation at 20, 35, 104 and 208 delivered samples per second. These comparisons
do not measure end-to-end latency or establish a delivered rate of 208 updates per second.

The update light is orange. An incomplete motion callback also holds orange; neither a timeout
nor a later ready marker is sufficient to clear a failed bridge load. The receiver rejects a
ready marker after an actual interpreter failure during that load. Recording remains red, mouse
mode blue, and a lost Bluetooth connection retains its dim-orange indication.

## Approved held-aim release-flick buffer

After clarifying that the old buffer never affected released-button HIGH, Ethan explicitly
approved restoring 90 ms for held LOW precision aiming on 17 October 2026. The Mac holds only
those pointer deltas and discards the final queued deltas on Bottom release, so the endpoint
click stays at the last shown position. Released HIGH, real left-button dragging and HUD input
bypass this queue. This changes the receiver and its browser model; the Puck bridge is unchanged.

## Wide UART motion and unchanged filtering

The Puck's original HID path clamps each axis to 127 counts. Applying that same limit to the
UART receiver discarded fast travel, especially at low delivered rates. The bridge and native
receiver now accept up to 4095 counts per axis for UART, while the HID fallback stays at 127.
Physical display bounds still clamp the final target. Tests exercise large UART travel, the
bounded HID fallback, and receiver rejection of out-of-range packets.

The exponential 2–8 ms filter, radial slack and intentional-motion thresholds are unchanged.
The implementation holds intent state in private scalars and skips the telemetry helper call
between its existing deadlines. These reduce repeated interpreter work without adding a queue
or changing filter coefficients. End-to-end smoothness still needs physical confirmation.

For the update indicator, Ethan identified the earlier nominal-white setting as the orange he
actually saw on this hardware. Updating therefore requests 0.45 on each LED channel; the public
display swatch describes the perceived orange, not a calibrated RGB measurement. No five-second
completion timeout is used. Failed loads remain visibly updating and may be repaired through the
same private maintenance channel while connected.

### Native pointing calculation

The native receiver opts into `@RAW dtMicroseconds,x,y,flags`. Raw axes are signed
16-bit gyro readings; `@ZERO` supplies their calibration offsets and 11 existing
tuning values. Flag 1 identifies a held Bottom button; flag 2 resets filter state
at a new active segment. Unknown/invalid samples are rejected. No future sample
is required. The Puck still owns button semantics, HUD angles and chord scrolling.
Other receivers keep the previous `@WAND` filtered fallback unless they opt in.

A cross-language test compares 2,400 samples against the actual Puck calculation,
including fast travel, quiet motion, intentional slow motion and one-third held
gain. A Swift test checks reset and invalid-input handling. The native receiver
records aggregate arrival timing once per five active seconds, not every sample.

Held LOW aiming is immediate again at Ethan's request. The optional 90 ms
buffer implementation remains disabled; enabling it requires fresh confirmation.

Ethan confirmed the native pointing felt much smoother on 17 October. Several active
windows delivered 244–254 samples over about five seconds. A brief 208 Hz trial
did not increase the received rate; 104 Hz remains selected.

## Wand VS Code home shortcuts

`integrations/agentic-mouse/wand-vscode-review-shortcuts.patch` preserves the incremental addition installed in signed Agentic Mouse 1.0.267 (273). It depends on the earlier local wand integration; apply this zero-context patch with `git apply --unidiff-zero`. The wand home HUD adds Review changes and Stage files immediately after Switch App only with VS Code frontmost; physical mouse grids remain unchanged. A held Middle publishes a short-lived review context. Wand Receiver 1.2.54 reuses its existing straight-to-circle scroll geometry and ordered Better Git review transport; release finishes and lost context cancels. Native input and rendered-layout checks passed. Physical gesture acceptance remains pending.

### Persistent wand review modes

`integrations/agentic-mouse/wand-persistent-review.patch` applies after the existing
wand VS Code review shortcut patch, using `git apply --unidiff-zero`. It retains
selected review mode independently of the visible HUD, adds the bottom-center
reminder and removes the healthy-hold duration limit. Receiver source preserves
the HUD through screenshot pointer use and never stops dictation on table rest.
Source tests pass; current local installation status is recorded in `wand.json`.

Better Git VS Code 1.2.130 enables its existing Eyes preview mode for wand change review; file staging uses its normal file mode. The focused real URI tests passed against Git-index changes and Undo. Marketplace validation and local Gallery installation were verified. VS Code’s extension host was restarted through its supported command and fresh Better Git activation was verified; physical wand acceptance remains pending.

The incremental `integrations/agentic-mouse/wand-bottom-placement.patch` preserves the native HUD layout installed in Agentic Mouse 1.0.275 (281). The main wand presenters and review reminder share bottom-centre placement above the actual visible Agent Flow recorder panels on each applicable display. WindowServer provides geometry; no recording command is sent for layout. Recorder geometry is polled only while the main HUD is visible, and unchanged geometry does not remeasure animated selection. This patch depends on the earlier unpublished wand integration. Clean native checks passed; installed visual overlap awaits normal unlocked-session input.

## Recording pauses pointer delivery

Receiver 1.2.77 observes Agent Flow's existing distributed recording notifications.
During recording the common pointer emitter drops motion and HIGH automatic clicks
are suspended. The latched follow choice stays intact; stop resets transient motion
and click state before fresh pointer movement resumes. No recording shortcut or
Agent Flow lifecycle change is used. Native inert-transport tests pass; physical
acceptance remains pending.

## Radial HUD, contextual holds and wake restoration

`integrations/agentic-mouse/wand-radial-controls.patch` records the incremental
change from the previously installed local integration to signed Agentic Mouse
1.0.276 (282). One shared radial layout places Switch App in the centre and
orders the other available actions clockwise. Native navigation, drawing and
liquid feedback use that layout; physical mouse grids are unchanged. It remains
a patch against the earlier unpublished wand integration, not a standalone
Agentic Mouse distribution. The browser simulator still shows its labelled older
grid interaction.

Wand Receiver 1.2.79 (84) restores contextual Bottom holds: a confirmed scrolling
surface scrolls; a draggable target drags. An unknown or late Accessibility
answer stays on the scrolling path, and a finished hold cannot accept a late
answer. The probe runs off the motion thread within the existing hold decision.
Sleep remembers the prior mouse-follow choice; manual choices and the one-time
recording pause take precedence. This adds no pointer buffer.

The complete native check passed, including the radial navigation and render
tests. The receiver's 18 native tests passed without skips against the candidate
sources. Both installed binaries, versions and preserved settings were checked;
the running radial HUD was visually inspected. Physical scroll/drag feel and
wake behaviour still need user acceptance.

## Held radial selection and larger labels

`integrations/agentic-mouse/wand-held-radial-ux.patch` applies after
`wand-radial-controls.patch` and records Agentic Mouse 1.0.277 (283).
Wand Receiver 1.2.80 (85) opens selection while Middle is held and uses the
outlined card on release. Completed actions hide the HUD; submenus and
adjustable cards remain for another hold. A quick tap from closed switches
app once; a held selection of Switch App retains its horizontal chooser.
The independent review lane, Bottom controls and Top dictation are preserved.
The home Enter card sends ordinary Enter again.

Titles fit whole lines to their wedge and use larger mixed-case text within
the same wheel. The focus has one continuously morphing outline, with a
continuity regression for the return to centre. Native and receiver tests
passed; installed visual checks confirmed the labels and submenu lifecycle.
Physical gesture feel and animation perception still need user acceptance.
The browser simulator remains the explicitly labelled older grid demo.

## Larger angled labels and stable placement

`integrations/agentic-mouse/wand-readable-anchored-hud.patch` applies after
`wand-held-radial-ux.patch` and records Agentic Mouse 1.0.278 (284). It raises readable title sizes and uses an upright
card-aligned tilt only when that permits materially larger text. Crowded titles
still fit whole words inside their own wedge; the wheel size and controls are
unchanged. The shared text planner is cached and timing-tested.

Each visible wand HUD now retains the recorder clearance it captured when it
opened. Agent Flow startup cannot move an active target up and down; reopening
refreshes the clearance. Both native presenters and the small review indicator
share this policy. Agent Flow itself is not changed or restarted.

## Passive Switch App navigation and held qualification

`integrations/agentic-mouse/wand-passive-switch-app.patch` records the native
addition installed in Agentic Mouse 1.0.281 (287). It applies after the earlier
local wand integration and adds passive hover only for the armed Switch App
card. Wand Receiver 1.2.84 (89) starts that passive stream between holds,
without a held-input timeout, and isolates Bottom scrolling from the outline.
Its existing hold threshold also sends one qualification signal while Middle
remains held, so the dotted outline appears before release. Qualification
changes presentation only; release still arms the card and the next hold
operates it. Both installed binaries and preserved settings were checked after
separate capture-idle gates. Native and receiver regressions pass; physical
acceptance remains pending.
## Shared HIGH sensitivity for Switch App

`integrations/agentic-mouse/wand-high-sensitivity.patch` applies after
`wand-passive-switch-app.patch` and records the native addition installed in
Agentic Mouse 1.0.282 (288). Wand Receiver 1.2.86 (91) sends the cumulative,
unrounded HIGH pointer calculation as optional `mouseX` motion metadata.
Only a held Switch App card consumes it. The existing seven-degree tracker
uses the reference gain of 86.4 counts per degree, preserving its full-speed
spacing while inheriting the mouse's fine-motion response. Other cards retain
angular input; metric transitions rebase rather than replaying a jump.

The saved `full-20261024c` program also emits explicitly marked HUD-only raw
samples when mouse follow is off. The receiver uses these for sensitivity and
returns before posting any mouse event. The complete base, bridge, power and
startup artifacts reproduce the saved payloads; their lengths and native CRC32
checksums were verified on the device, followed by a clean saved-program start
before the receiver reconnected. Calibration was retained. The redundant terminal
return in the affected Bottom handler is removed in this saved bridge.
Physical sensitivity preference, a real battery removal and the full five-minute
sleep/wake cycle still need user acceptance.

## Shared click and hold cues

`integrations/agentic-mouse/wand-gesture-language.patch` preserves the incremental
change from the local Agentic Mouse 1.0.282 (288) baseline to installed 1.0.283
(289), after `wand-high-sensitivity.patch`. Apply with `git apply --unidiff-zero`
against that baseline; it does not apply to the older public Agentic Mouse main
branch and is not a standalone distribution. Its SHA-256 is
`a370776fe1288857a5f3a0a734fc786e48d379c08a543fc96b774248b52a4edd`.
The published patch omits unchanged context, including a private historical
chat reference; its 22 resulting source files match the checked local patch.

Typed gesture metadata supplies action labels and held wheel/wand adjustment
cues to both grid and radial presenters. Copy/Paste names Space explicitly;
source-specific titles keep mouse and wand capabilities distinct. The patch
also includes the matching exporter, preview wording and tests. It was applied
to the retained pre-change source and all 22 resulting files matched the native
checkout. The installed build passed 1,058 native tests with two existing skips,
16 showcase tests and native rendered-layout checks; browser interaction and
physical wand acceptance remain unverified. The shared demo snapshot still
tracks the published Agentic Mouse site, which has not deployed this change.


## Bounded iCUE requests

`integrations/agentic-mouse/icue-hang.patch` preserves the five-file incremental
change from local Agentic Mouse 1.0.289 (295) to installed 1.0.290 (296). Apply
it after `wand-centre-500ms.patch` and the preceding local integration patches.
It is not a complete Agentic Mouse distribution and does not apply directly to
the older public Agentic Mouse main branch. Its SHA-256 is
`75eb77225e509f03e8857cd14a0a1bf53bba453b7450c08ab1ed0234769f103d`.

A live process sample found mouse input blocked by a vendor device-enumeration
request on the main thread. All iCUE requests now use one worker, with a 200 ms
caller timeout and no backlog while an earlier request remains busy. Each
operation retains its own buffers until it really completes; failed connection
and subscription attempts invalidate their callback generations. This timeout
is a bound on the vendor request, not a pointer movement buffer.

The patch reproduced all five installed-source files from the retained baseline.
The native suite reported 1,122 tests, four skips and no failures. The installed
Developer ID signature and executable matched the release receipt; protected
configuration and SDK hashes were unchanged. A subsequent process sample showed
a responsive main thread. The iCUE service initially still timed out; separate
recovery found an orphaned local SDK socket. After verifying it had no owner and
refused connections, the native owner preserved that socket and relaunched iCUE.
The same Agentic Mouse process then connected, subscribed to events, found the
lighting target and received real Corsair Utility and HUD show/hide button events.
The original vendor stall trigger and physical lighting appearance remain unverified.
The 500 ms qualified Switch App dwell, receiver and saved Puck program are unchanged.

## Split layout follows the current main external display

`integrations/agentic-mouse/display-role.patch` preserves the five-file incremental
change from local Agentic Mouse 1.0.290 (296) to installed 1.0.291 (297). Apply it
after `icue-hang.patch` and the preceding local integration patches. It is not a
complete distribution and does not apply directly to the older public Agentic
Mouse main branch. Its SHA-256 is
`708b15e2a0b3062b0ab6b560875181617a9a221ac665ea945ca02c153fe1aea0`.

Split Chrome / VS Code resolves the main external workspace display afresh on each
request. If the built-in display is primary, only a sole external display is
accepted. Saved display names, identifiers and dimensions no longer select the
target. Runtime identity and geometry still cancel a transaction if its display
changes. A unique public Accessibility main-window identity can resolve same-frame
Chrome windows whose WindowServer and Accessibility titles differ; ambiguous
windows remain rejected, and unmatched nonstandard popovers are skipped.

The patch reproduced all five native source files from the retained baseline. The
installed Developer ID signature and executable matched the release receipt. The
native suite reported 1,123 tests, four skips and no failures; the 12-case attended
probe included four layout swaps and exact restoration of both original frames.
At that release, physical mouse acceptance was unverified, so Split retained its
reported-broken indicator. The monitor audit found no other persisted monitor selector in Agentic
Mouse. Stay's saved layouts, Better Git, Wand Receiver and the saved Puck program
were not changed by this delta.

## Split physical acceptance and status indicator

Ethan confirmed that Split Chrome / VS Code works after installed 1.0.291 (297).
`integrations/agentic-mouse/split-accepted.patch` preserves the three-file
increment from that release to installed 1.0.292 (298), after `display-role.patch`.
It removes only the reported-broken HUD indicator, updates its focused assertion
and advances the app version. Split behavior and mouse mappings are unchanged.
Its SHA-256 is
`75b5eb5806f5a9167c9c0fe7399d6d742f994c54ae602875c220cfc790460a7c`.

All three resulting files matched the native checkout after applying the patch to
the retained 297 baseline. The installed Developer ID signature and executable
matched the release receipt, and the focused status assertion passed. The prior
1,123-test gate and attended layout probes apply to the unchanged Split behavior;
they were not rerun for this indicator-only delta. This is an incremental source
patch, not a complete Agentic Mouse distribution.

## Reasoning shares Model Bar's composer focus

`integrations/agentic-mouse/reasoning-bar.patch` preserves the exact six-file
increment from local Agentic Mouse 1.0.292 (298) to installed 1.0.293 (299).
Apply it after `split-accepted.patch` and the preceding integration patches.
It is not a complete distribution and does not apply directly to the older
public Agentic Mouse main branch. Its SHA-256 is
`edc869cbe4e922f66bb627262439f17916bcfa2bfd8da68fd929ce548d879284`.

Speed and reasoning both use the existing nonactivating Model Bar URL relay.
Reasoning now requires Model Bar 1.2.57's `reasoning-up`, `reasoning-down` and
`reasoning-cancel` actions, which use its existing `ReasoningSwitcher.change`
and `SpeedInputFocus` path. Agentic Mouse retains the physical control mapping,
direction and detent handling; it no longer sends the reasoning keyboard
shortcuts directly. Session and Accessibility checks gate dispatch, while
release and teardown cancel admitted pending reasoning requests.

The frozen patch applied to all six retained 298 source files without fuzz.
The installed Developer ID signature and executable matched the 299 release
receipt. The final focused executor suite passed 21 tests with no failures.
The broader native suite passed 1,124 tests with four skips and no failures
before the final cancellation wiring; it was not rerun after that wiring.
Actual Codex acceptance and physical mouse gesture acceptance remain unverified.
The receiver, saved Puck program, physical mouse positions and polarity are
unchanged by this delta. Later native work is not part of this frozen release.

## Background staging holds across application changes

`integrations/agentic-mouse/background-stage.patch` preserves a public derivative of the
frozen 14-file increment from Agentic Mouse 1.0.293 (299) to installed 1.0.294 (300).
Apply it after `reasoning-bar.patch` and the preceding integration patches.
The public archive SHA-256 is
`a321a603b2c12e896972d3d8bcb178e53e3a3a8baa40054cbe2d00672dbf4144`.

The original frozen patch and its hash remain private installation evidence.
The public derivative removes only historical `(Codex task: UUID)` annotations
inside Python and Swift comments; executable code is unchanged. Normalize those
annotations in the retained baseline comments before applying this archive;
that step is idempotent for an already sanitized public baseline. All 14
resulting files match the frozen native source with that same normalization.

Physical staging holds retain the original Code window and review when another
application comes forward. Default Karabiner and selected VS Code mode share
Better Git background-hold protocol 1, introduced in 1.2.136; that protocol
must be active before the generated physical-mouse rules are installed.
Physical release owns Finish and the adjacent Undo input owns Cancel. Lock,
sleep, disconnect and explicit teardown abandon the hold without staging or
Undo. Existing wheel classification and its 300 ms idle cutoff remain in place.
The private connection is bounded and same-user; an unavailable or ambiguous
endpoint cannot fall back to keyboard input in another application.
The independent Magic Wand transport is unchanged.

All 14 frozen files applied to their retained baseline without fuzz. The three
known changed-file seams from the preceding published 299 patch match that
baseline exactly. The frozen candidate logs report 1,138 native cases with four
skips and no failures, 12 final protocol/socket cases, 31 generator cases and 23
installation fixtures. The installed Developer ID signature and executable
matched the 300 release receipt, and the native owner verified the active
Better Git 1.2.136 background-hold protocol. Ordinary input activation and
physical mouse gesture acceptance remain unverified; these automated checks
do not establish either. This is an
incremental archive, not a complete distribution.


## New Codex chat in the wand home ring

Agentic Mouse 1.0.305 (311) replaces the wand home Screenshot card with
New Codex chat at the same ring position and removes the duplicate outer card.
Zoom retains its third-layer geometry and reach. Physical mouse layouts and
the receiver's native screenshot triple-click are unchanged. The full source
is published in [the Agentic Mouse repository](https://github.com/EthanSK/agentic-mouse/commit/d3ad5e5).

The installed Developer ID signature, source digest and settings matched the
reviewed candidate. The current native suite passed 1,190 cases with four
optional cases skipped, and the home and Zoom renders were inspected. These
checks do not establish physical chat creation or screenshot acceptance.


## Native page-scroll gestures

Wand Receiver 1.2.122 (127) sends precise pixel scroll events for the held-centre
and two-button page-scroll paths, with native begin/change/end/cancel phases.
It preserves the existing scroll controller and leaves semantic HUD wheel
commands and physical mice unchanged. The receiving application decides how
to consume scrolling and edge navigation; the receiver does not guess a
horizontal container or send a Back shortcut.

[CoreGraphics exposes the scroll phase field](https://developer.apple.com/documentation/coregraphics/cgeventfield/scrollwheeleventscrollphase).
[Chromium's native history handler](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/renderer_host/chrome_render_widget_host_view_mac_history_swiper.mm)
uses phases and the renderer's scroll-consumption result. Local event tests
and process-targeted WindowServer delivery preserve the phases and precise
deltas. These checks do not establish Chrome or Codex history acceptance.

Release, lost telemetry, pause, native drag takeover and shutdown close each
open gesture. A delayed physical tap cancels rather than accepting a swipe,
and Bottom release leaves a two-button chord open for its own ordered end
marker. The installed binary, settings and resources match the reviewed build;
the board firmware was not flashed.


## Sense runtime rate experiment (firmware13 / receiver191)

The LSM6DS3TR-C is configured through verified ODR register nibbles:104,208,416,833,1660,3330 or6660Hz. The startup default stays104Hz. The stock library's setter stops at1660Hz, so the experimental command writes only the ODR nibble directly and verifies both register readbacks. The500deg/s and4g ranges, power-mode choice, gain, BLE configuration and updater are preserved. Above208Hz, a non-high-performance mode is refused rather than silently changing its other filtering bits. A failed write restores the old configuration.

Configured frequency is not delivery frequency. Short installed Bluetooth measurements represented about106readings/s at104Hz,421at416Hz and1400–1420at1660–6660Hz, carried in about210–245reports/s at higher rates. The400kHz sensor bus and radio path do not acquire/transmit every6.66kHz conversion. These were brief inert-action measurements, not prolonged stability or pointer feel acceptance. Pointer event counts measure actual posted motion events and depend on movement; they are not display refresh rate.

The experiment label shows confirmed readback and measured counters separately. It never invents samples, expands history, combines host pointer deltas or changes pointer sensitivity. Runtime R104 reverts the rate. Firmware13 does not make the experimental rate a new default.

## Diagnostics sky and Wand

The observatory uses the [Roman image of Abell 3128](https://science.nasa.gov/asset/roman/abell-3128/)
([7159 × 3322 JPEG](https://assets.science.nasa.gov/content/dam/science/missions/rst/releases/2026/12/STScI-01M8YEM6DKGDVYNZAXYC0F3DBX.jpg/jcr:content/renditions/25.jpg)).
Image by NASA, Caltech/IPAC and STScI. Processing by Robert Hurt, Alyssa Pagan,
Joseph DePasquale, Dario Fadda, Vihang Mehta and Maxime Rizzo.
The lens, galaxies, moving stars and planets are artistic additions.

The optional Deep Space recoveries are original procedural models in
[`rocket.mjs`](hardware/xiao-wand-dashboard/rocket.mjs). The Falcon 9 stage
deploys its four landing legs. The Super Heavy stage comes to rest on the
tower arms. The proportions, flight paths and timing are adapted to the small
moving worlds. References include the [Falcon User’s Guide](https://www.spacex.com/assets/media/falcon-users-guide-2025-05-09.pdf)
and [Starship Flight 5](https://www.spacex.com/launches/starship-flight-5/).

Three historical pictures appear in the rotating slide mounts. The dashboard
ships the following files locally, with no remote requests at runtime.

| Image | Source and credit |
| --- | --- |
| `rocket-laika.jpg` | [Poșta Română stamp commemorating Laika](https://commons.wikimedia.org/wiki/File:Posta_Romana_-_1959_-_Laika_120_B.jpg), 10 December 1957. Colectivul Dumitrana, scanned by Neozoon. The 811 × 505 revision by SyntaxTerror is listed as public domain on Wikimedia Commons. [NASA’s history of Sputnik 2](https://www.nasa.gov/history/60-years-ago-the-first-animal-in-orbit/) describes the flight. |
| `rocket-earthrise.jpg` | NASA Johnson Space Center, [Earth above the lunar horizon](https://images.nasa.gov/details/as08-14-2383), Apollo 8, 24 December 1968, AS08-14-2383, 640 × 640 rendition. |
| `rocket-soyuz.jpg` | NASA Johnson Space Center, [Soyuz seen from Apollo](https://images.nasa.gov/details/ast-01-056), Apollo–Soyuz Test Project, 18 July 1975, AST-01-056, 640 × 635 rendition. |

The photographs follow [NASA’s guidance on images and media](https://www.nasa.gov/nasa-brand-center/images-and-media/).
The slide mounts, projection artwork and luminous creatures are original.
The 4D to 6D forms project hypercubes. The later dimensions are artistic
interpretations.

Earth uses NASA Goddard’s [Blue Marble](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/)
by Reto Stöckli and Robert Simmon for the
[daytime surface](https://assets.science.nasa.gov/content/dam/science/esd/eo/content-feature/bluemarble/images/land_shallow_topo_2048.jpg)
and [clouds](https://assets.science.nasa.gov/content/dam/science/esd/eo/content-feature/bluemarble/images/cloud_combined_2048.jpg).
The city lights use NASA Earth Observatory’s
[Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)
([2016 map](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg)).

The furniture uses Rob Tuytel’s [Fine Grained Wood](https://polyhaven.com/a/fine_grained_wood)
colour map and [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02)
OpenGL normal and roughness maps (1K JPEGs from Poly Haven, [CC0](https://polyhaven.com/license)).
The observatory, animated instruments, lamps and bookcases are original work.

The editable sources for the telescope, armillary sphere and lantern are in
`scripts/observatory/`. From this component, run
`blender --background --factory-startup --python-exit-code 1 --python scripts/observatory/build.py`
(tested in Blender 5.3.1) to export the meshes, contact shadows and motion curves
to `furnishings.bin`. Append `-- --check` to compare with the existing export,
or `-- --projects DIRECTORY` to open the resulting models as separate editable
Blender projects. Make permanent changes in the Python sources.

For the nineteen passing objects, use the same Blender command with
`scripts/observatory/encounters.py` in place of `scripts/observatory/build.py`.
It builds the ISS (`station.py`), research vehicles (`science.py`), transport
and expedition ships (`expedition.py`), fictional craft (`visitors.py`) and
orbital structures, solar sail and asteroid (`outposts.py`). The models are
visual interpretations. Keep geometry and material edits in these Blender
scripts. Append `-- --check` to check the named meshes and sky occlusion
in `visitors.bin`. The live renderer adds the moving sun and shadow map.

Run `node scripts/debug_assembly.mjs` in this component to regenerate the two views’
shared mesh from the fitted R103 assembly guide and its original printed parts.
Run `python3 scripts/render_observatory.py` and again with `--pose`, opening each
printed loopback URL in a WebGL 2 browser to regenerate the stills.
