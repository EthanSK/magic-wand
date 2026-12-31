# Sense diagnostic dashboard learnings — 28 October 2026

The existing Control Hand packets contain motion but no D8/D9/D10 button states. The installed Puck monitor also documents no raw IMU feed. Neither can establish live Sense button states. Keep this diagnostic protocol and sketch separate; reject other device packets instead of inventing released buttons.

A disconnected or silent stream is unknown, not released. Clear live button and axis presentation on disconnect or a 1.5-second gap. Do not integrate gyro motion across the missing interval. Cumulative board press counters can preserve a short press between received snapshots, but no dashboard can display an unreceived hold as current.

Browser device APIs need a user gesture and are not available in every embedded browser. Keep the labelled demo usable without hardware APIs, check capabilities visibly and provide opt-in readers. A successful simulated parser/transport test or sketch compile is not a physical-device test or firmware installation.


## Complete the hardware-to-page path, not only the page

The first dashboard ran in Demo and the diagnostic sketch was only compiled. USB enumeration and opening its port produced no wand packets. After authorised private installation, the vendor uploader reported Device programmed; 195 real USB packets and 66 real Bluetooth packets were received with all three button fields and IMU data. The board's three press counters subsequently increased. That establishes live telemetry, not physical user acceptance of every control. Battery-powered Bluetooth was later observed live after the disconnected battery was reconnected. An absent USB board alone does not establish battery power; check power and actual telemetry before blaming the reader.

A browser can retain the serial port while a separate installer/reader needs it. Release the browser reader and use one owner. The local reader removes device-picker friction and gives USB priority, with Bluetooth used after USB removal. Keep the HTTP dashboard available during work and distinguish waiting, incompatible/no packets, stale and live states.

A single hardware-counter increment must create an activity entry even when both received button states are released; a short click can occur between host polls. An unexpected browser Bluetooth disconnect also needs its own regression: referencing a serial-only error variable there raised an exception despite intentional-close tests passing. Both paths now have targeted tests.

## Keep physical fingers separate from legacy wire names

The first label-only mapping assumed left D8, centre D9, right D10; the later physical check disproved that pin order. On 29 October, Ethan pressed left then centre: the retained dashboard events showed D10 then D8. The physical order is left Middle finger/D10 (HUD), centre Thumb/D8 (mouse), right Index/D9 (speech). He explicitly chose to preserve those working actions. The already-flashed wand-v1 keys still say thumb/index/middle for D8/D9/D10. Preserve wire compatibility and map by pin; changing only a heading or assuming a key names its finger can swap mouse, speech and HUD inputs. The dashboard mapping regression checks the physical order and retained channel keys; actual control acceptance remains a separate hardware check.

## Compare the two OP1 contacts from one source

On firmware 14 the mouse button (D6) arrives twice: in wand-v1 packets (several hundred a second through the dashboard socket) and in pin reports (read from Wand Receiver's log). Their receive times are not comparable, so the R58 panel draws both centre-click contacts from pin reports only. Pin reports merge changes under 25 ms apart and the log has one-second timestamps, so neither gives a precise delay between the contacts. They show the order only when the two changes land in different reports: on 23 November 2026 D8 opened in an earlier report than D6 closed on 78 of 89 presses, and both changed within one report on the other 11. No press showed the reverse order. Measuring the delay needs a per-edge board timestamp in firmware.

## Battery charge, charger flag and runtime are different facts

The Sense sends `V<millivolts>,<charging>` every 10 seconds. Wand Receiver keeps the latest charging bit in `senseFirmwareUpdate.charging`, but samples the voltage into `battery` (with `measuredAt`) at most once a minute through the canonical program. A live "Charging" can therefore be up to a minute newer than the voltage beside it; a stale reading's charging bit is shown as unknown. The percentage is the receiver's generic 3.30–4.15 V straight line, not calibrated for the R58 pack, and it reads high while charging. Pack capacity alone gives no runtime: keep **Runtime: Not measured** until a representative unplugged run is logged (23 November 2026).


## Keep replacement wiring separate from R58 labels

The December replacement loom runs a different pin map from firmware 14. Derive the dashboard profile from received firmware identity and use the [canonical replacement record](../../prototypes/sense-rewire-2026-12-06.md) for observed roles. Do not reuse historical physical key positions for new signal wires. A multi-key demonstration with fewer distinguishable edge groups than named positions is ambiguous; isolated, labelled presses are needed before assigning positions. A constant LOW with zero changes is a raw electrical state, not proof that a key is pressed.

Show raw level changes separately from logical press totals. The former count both contact directions; both reset on a board restart. Preserve an Unknown state on stale data, and mark unreported/reserved pins Not sampled without adding GPIO reads. Both OP1 contacts must be compared from the same pin-report source; coalesced receive rows still do not measure the physical edge gap.


## Keep live activity separate from wiring history

A logical button packet and a raw GPIO report can describe the same physical edge. Let a validated raw report own activity for that pin, preserve other legacy channels, and label unmapped inputs by GPIO rather than a numbered legacy button. Keep receipt-time history bounded across reconnects, but clear current levels and establish a new baseline after a transport, reader or board-counter reset. A level change with no counter increment cannot establish a new edge. Group changes coalesced into one report without implying their internal order.

The physical diagram and detailed input cards must consume the same reported state. Preserve the firmware contract separately from a later observed wire role: a diagnostic display of a new rest contact does not remap firmware. After physical rework, retain an earlier key map as history without lighting its tiles from new wire activity. If sensor power is reported detached, D4 HIGH/LOW remains valid raw telemetry but does not prove a touch or a repaired power connection. See the [current replacement record](../../prototypes/sense-rewire-2026-12-06.md#later-physical-rewiring--current-observations).

## Keep the debug view independent of the connected board

The old 100 ms render loop overwrote the heading on each update. Use one static Magic Wand Debug View title and let firmware choose the pin layout and version labels. Run the same page through the local bridge and standalone demo, including a gap in readings. The bridge marks the HTML element to enable the receiver controls. The installed app serves its own packaged files, so a checkout preview alone cannot verify the live page.

## Verify the observatory separately from readings

The debug page loads the observatory separately, so an unavailable graphics context must leave both the still and the controls usable. Keep the pinned Three.js modules in the same relative location in the repository and Receiver resources. Verify both imports over the loopback observer and check that the canvas actually rendered. Successfully loading the page alone can just mean the poster appeared. After changing the view, run `python3 scripts/render_observatory.py` from the component and visit the one-time local URL to regenerate the shared Settings and reduced-motion JPEG. The exporter never connects to a device.

On 14 December 2026, the higher resolution scene still ran at display cadence in the desktop throw test, but preparing its first frame took longer. Exercise a whole press and release while the still is showing. Start the effect clock on the first frame that can draw it, and discard pending input on hide or scroll. Compare the short and expanded views at the same backing scale, then scroll past the header. A background fixed to the viewport left one of the two mirrored bookcases empty even though both had the same image. — GPT-6.3 Astra

The same day, a local preview failed to import the scene once. In a loopback test with six or twelve concurrent asset requests, the server’s default five pending connections produced resets. With room for 64, all 432 requests succeeded. Exercise the real dashboard import graph in parallel as well as checking the files on disk. — GPT-6.3 Astra

On 14 December 2026, a throw slowed down only after the black hole swallowed a galaxy. Invisible stars and dust still landed at one point. Clip spent points in the vertex shader before the graphics chip has to blend them. In the same 2304 × 1092 Chrome throw, frame gaps above 24 ms fell from 50 to zero and the frame rate rose from 64 to 120 fps. Exercise the whole infall and the tail of the effect when checking this. The first press and an idle view both missed the slowdown. These timings describe one browser test. — GPT-6.3 Astra

## 2026-12-15 · Casting through empty space

Keep the press, physical hold and visible contact separate. Empty space used to
select the nearest body and swallowing the held body transferred the grip to the
hole. Check an uninterrupted press across an arrival, loss and another catch.
Preserve the beam endpoint while it fades on release. Use the same intermediate
camera height for picking, drawing and bounce limits throughout the zoom.

### 15 December 2026 — Manual idle and a moving light source

Keep a requested idle state separate from recent pointer activity. Test hover,
scroll out and back, and a deliberate cast in that order. A still image cannot
verify that the manual choice survived. For visitors, inspect both faces of
thin solar panels as the light moves. Keep ambient occlusion in the Blender
export and cast directional shadows from the current star at runtime.

### 15 December 2026 — Check the ends of an arrival

A visitor approaching in depth can be well beyond the playable volume.
Check its path separately, then enforce the normal limits from the moment
it can be caught. Test the end velocity, a held beam and the disappearing
wake at several frame rates. Keep hull and streaks on the same simulation
clock, including the slower drift between interactions.

### 15 December 2026 — Smooth idle sky

Measure display work in a visible WebKit window. An offscreen renderer
missed much of the CPU cost of presenting a frame on every refresh.
Advance the sky at its own pace and check the compositor transition,
the first press between updates and hidden time separately. Measure the
whole app separately too. Its WebKit helpers also draw the dashboard.

The full Diagnostics page used more CPU than the isolated sky. In a
visible WebKit test with the same offline responses, leaving unchanged
labels alone and choosing the local reader labels only once per update
cut that cost. Test with the controls over the sky. A process called
WebKit.GPU can spend CPU time repainting text and background layers.

## Keep automatic connections separate from connection buttons

In the managed dashboard, the old disabled USB and Bluetooth buttons inherited
the disabled fill even after their padding was removed. That made transport
roles look like unavailable actions. Show the roles as text and reserve the
connection buttons for standalone use. Keep the confirmed pause state visible
beside Resume even when a command fails. Check both states at the actual
Receiver width and with the secondary features expanded.

## 2026-12-23 · Check the sky in motion and at rest

A long-running disc can turn soft even when the first frame looks sharp.
Keep turns within a bounded range when the angular velocity differs by
radius. Sampling shifted copies of the whole sky also duplicated individual
stars. Check a bright star beside the lens during a cast and after it slows.
Changing the live sky alone leaves the old loading image visible on small
screens with reduced motion. Export the matching still with
`scripts/render_observatory.py` and check the native header too.

## 2026-12-24 · Check a crash after pieces start turning

An uneven piece can spin faster after turning even when its angular momentum
stays the same. Check speed after updating its orientation and just after a
second break. The repeated impact test in `../../tests/wreckage.test.mjs`
checks both cases. In WebGL, break a planet and a spacecraft on screen as well.
The header can load without drawing the materials used only for broken faces.

## 2026-12-25 · Travel through the whole tour

Keep the first universe alive while visiting a zone. Compile the incoming
scene while the previous one still responds, then check the destination
again before swapping. Test a fast series of clicks and the return to space
while a module is still loading. Release the discarded scene too.

Visit every destination in both WebKit and Chromium. A reserved shader
word in Glass Storm passed JavaScript checks but stopped the first frame.
One endpoint in The Living Dark rounded just beyond one and invalidated
the whole shelf. The geometry checks in `../../tests/observatory-zones.test.mjs`
exercise every world after a drag. The browser still has to draw them.

## Button activity and delayed reports (2026-12-28)

On a simulated firmware 30 connection, making the key record arrive after the baseline hid the first of 12 changes. Loading contact names must preserve raw levels. Use the bridge report ID to distinguish new changes when estimated receive times tie, and page from the oldest unread report so a background tab can drain its backlog. A first snapshot, counter reset or stale gap still needs a baseline. Neither a missing entry nor a level alone proves a physical fault.

For layout checks, expand Live inputs with a full activity list alongside the map. Verify that a folded list, a long list and a narrow viewport leave the keys directly below their heading. Check the paused toolbar with a multi-Wand selector at a width between 711 and 1,110 CSS pixels. That combination exposed overlapping connection labels which a single-Wand demo missed.

## Check both Debug hosts and both release channels

The browser can receive all live status without a WebKit message handler.
Verify preview playback in an actual browser and verify the reply in the
app. An enabled Power Mode can coexist with Magic Trail off, including a
saved value that differs from the session. Display both effective choices.

A paired shortcut can end on either the physical key report or a mouse
frame. Test the intermediate HUD mask and screenshot ownership, regrips,
and a third button before the final release. Checking only the final
all-up state missed the original early release.
