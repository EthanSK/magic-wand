# Verified lessons

## 2027-01-02 — Check scroll feedback against the posted event

A tick of one unit can mean one pixel or one wheel line. In an offscreen
Core Graphics check, these returned 1 and 10 points respectively. Read
the final event after its axis and unit conversions. Keep the app’s line
mapping in the scroll owner. A constructed event can have a zero timestamp,
so measure time at dispatch. Check every signed step across unit changes
and between frames, including a reversal and the first tick after release.

## 2027-01-01 — Check the spell separately from the selection

A drag can draw the right selection while clearing the spell beneath it.
Replay the press, still hold, drag, button release and pad lift independently.
Check both the cast seed and the visible frame through idle ticks. Check a
lift between frames too. Use the same checks with recording on and off.

## 2027-01-01 — Keep the chosen Wand through a paused restart

An update paused actions while the preferred Bluetooth Wand slept.
The Receiver treated the suspended listener as a change of preference
and selected the only plugged-in Wand. Both the new app and the
restored app did this. Check the saved choice at startup independently
of permission to listen for presses. Exercise a charging spare, the
preferred Wand asleep and actions paused together. Check the selected
device and the first fresh input after resuming.

## 2027-01-01 — Match the return paths before treating a line as a spell

A narrow eight and a wobbly underline can have the same overall
straightness. Check whether the return stroke changes sides between
the two ends. Repeated fast passes also had a separate route through
the old line spell. Test both routes and both ways into the old lobe
pairing code. The circle path could call the particle shower without
any saved trace if only the first way was disabled.

Replay a 224 ms lift, 179 ms back in contact and another 372 ms lift,
then continue at a clipped corner. Check the same seed and advancing
story on moving frames. A pointer can stop posting at an edge while
the hand is moving. Keep visual recovery separate from pointer and
capture ownership. Synthetic times establish coverage, not intent.

## 2027-01-01 — Check effective Power Mode during upgrades

Two saved switches could leave Power Mode on with no trail. The old
effective state was the intersection of both switches. Test all four
combinations and installs with only one choice. Check temporary overrides
separately from disk, then toggle once from either Debug surface and
reopen Settings. A legacy request needs its original receipt key, even
though the catalogue has only one owner. Keep trail version numbers and
per-mode styles separate from the switch.

## 2027-01-01 — Verify review delivery at both ends

Opening a URL successfully only confirms the launch request. In a replay,
losing a single step or heartbeat left Better Git waiting while Receiver
kept counting steps. The old logs could reproduce the timing but could
not identify a particular lost message. Check both apps before blaming
touch pause. Keep that pause alive with heartbeats and resume on fresh motion.

Choose the transport once per selection using the running extension host.
A mixed installation still needs the older links. On the ordered stream
verify the peer, preserve short writes at the byte boundary and count
receipts separately from Git completion. Test both directions, mode changes,
a burst larger than the old reorder limit, focus loss and a missing peer.
A broken selection must never be replayed or confirmed from later motion.

## 2027-01-01 — Test a rollback and a manual preview separately

Pointing upwards V4 uses the same aiming path as V2. Its menu value is
still 0 (Latest), while a manual V2 preview has value 2. The Debug bridge
filters the native catalogue, so a field can exist in native status yet
never reach a menu. Check the Receiver, the filtered status, both menu
sizes and Reset. Append a newer version in the fixture to catch labels
that disappear when the rollback stops being Latest.

## 2027-01-01 — Finish a banner drag before returning the pointer

The native left button goes up near the start of finishMouseButtonHold.
Keep the actual up at the drag endpoint. Only then can the same event queue
take the pointer back to the original press, with zero relative movement.
Include the last catch-up step and late reports of the endpoint in tests.
A different mouse can cross an earlier Wand position. Its observed input
must cancel the return even when the coordinates look familiar.

## 2027-01-01 — Check a fresh flick and a second push separately

The same held speed can mean two different things. In Codex and Chrome a fresh 25 lines/s flick in Receiver 359 produced nine precise pixels on the first tick. An ordinary wheel step is one line. Check the event unit as well as the first callback time, then brake, push again, release and repeat. The return flag clears on a boost, so the page needs its own memory of this hold. A gentle first step should count only when delivered. The hand can pass through low speeds before a flick qualifies.

## 2026-12-31 — Compare the first delivered scroll step

A steady 60 lines/s in a held-page replay paid for the first line and up to 50 ms of qualification together. That emitted four wheel lines followed by one. The same tilt below the 50 lines/s handover already used one ordinary 20 ms step in Codex and Chrome. Check the actual events on both sides, late first ticks and diagonals. Measure first dispatch and retained speed independently. Keep the old step available in Start scrolling sooner V3.

## 2026-12-31 — Check which Receiver owns the pause

A press between the last two handover checks can cancel an update while the original process is still alive. A recovery check that required a changed process ID left the original owner paused. Exercise both the same-process and replacement paths, including immediate resume on a late physical press.

## 2026-12-31 — Check the visible editor before offering history

A five-letter word gave a 37-point native text input in a 780-point editor. The hit can also be a direct text child. Verify the visible lines area, focus and window at press and release. A missing scroll bar cannot prove that text fits. A long line off screen still counts. Keep the normal horizontal scroll path and decline history when the editor or width is uncertain.

## 2026-12-31 — Follow the whole Current app shortcut

A thumb can already be resting on the pad when the two buttons open Current app. Keep aiming through both press orders and either partial release. Check both the motion gate and the separate lift path that resets the stream. During an ordinary pause, suppress movement but keep renewing the existing hold from real reports. The companion expires a silent hold after a second.

## 2026-12-31 — Test sideways reach under a tap jolt

A vertical bounce can hide steady horizontal travel when the whole contact is judged by the shape of its path. Replay each component in screen coordinates after a rolled grip. Combine the same knock with a sideways reach on just one touch, both touches and neither. Count the movement before clipping or softening it, including a report hidden by the landing guard. A recorded contact duration does not establish how the hand moved.

## 2026-12-31 — Keep the highlight through a change of grip

Touching the pad between consecutive navigation reports can hide an entire wrist movement. Suspend the angular stream at the contact edge and consume its next absolute position as a fresh baseline. Keep the accumulated aim, the review transaction and its heartbeat. A touch during text selection must clear the partial circle as well as the next step.

A gravity reading cannot distinguish a 145° pitch from a rolled grip at 35°. A stale over-the-top reference survived reacquisition and reversed both pointer axes throughout a two-second replay. The ordinary gesture axes stayed correct. Check the actual pointer after a gap as well as uninterrupted swings. A good resting gyro zero does not verify heading.

Keep double-click from closed as right-click. For the optional switch-by-count trial, count taps before sending any modifier. Separate Command-Tab pairs can switch between the same two apps. Send one native switch sequence for a completed burst and release Command in that sequence.

## 2026-12-31 — Verify a real page end and replay the full contact

An enabled AppKit scroll bar can expose a zero-to-one value without explicit limits. Check its identity, range, direction and freshness across readings. A stalled wheel or missing scroll bar cannot establish that the page has reached an end. At a crawl, test several seconds of delivered distance in both directions and then verify zero output at rest.

A short tap can travel farther than 40 points. Replay both contacts with asymmetric impulses and compare the delivered pointer movement with the underlying travel used for recognition. Include repeated lift-and-carry movements.

## 2026-12-31 — Turn past straight up and replay both light taps

Check the direction of an actual turn around room vertical as well as
a fixed sensor input. The same turn has opposite transverse readings
either side of straight up. A carried direction can also be lost after a
larger overshoot. Test through the return at several wrist angles.

Two good tap timings do not prove two still contacts. Replay both
with accepted pointer steps, including a diagonal knock and a deliberate
return along the same line. Check the switch edges between touch reports.

## 2026-12-31 — Check the time covered by the first reading after contact

A fresh reading can describe an interval that started with the thumb off
the pad. Resetting the motion filter alone still applied the entire interval
in a replay. Compare the first step with a reference that covers only time
since contact, including after repeated lifts and delayed delivery. Use
aligned sample time and host uptime for this comparison. Board tap stamps
are relative. A merged gyro average cannot identify the individual samples
on each side of contact.

## 2026-12-30 — Verify a second flick during fine speed adjustments

A fixed half-speed dip missed a clear second push after slowing down.
Test a 60°/s start, braking at 20°/s for 300 ms, easing to 11°/s for
100 ms, then a 45°/s push. Repeat with a 30 ms pause and a rising push.
Check delivered steps in both directions. Use the page speed before the
push to tell when control has settled. A lone bump must not count.

## 2026-12-30 — Test a hard brake after a slow start

A single move back can be several times faster than the first stroke.
On Latest, stop at zero and discard any remaining travel. Check the
direction of the wheel steps after the hand slows and pushes again.
A brief dip, a noisy tail or a long steady brake must not turn the page.
Compare both directions with V4, which allowed a hard return to reverse.

## 2026-12-30 — Test a rough circle after a sharp turn

A hook on the way into a circle can count as the first turn of a spell.
Replay the approach and the circle together, then make sure deliberate
changes of direction can still start a spell. When adding scenes, compare
the old sequence with fixed seeds. Adding a case to the scene list can
change which scene an earlier version picks for the same movement.

## 2026-12-29 — Test the return stroke at the scroll wheel

A return at about the same speed can mean stop. Check both signs at
the wheel boundary, including a short overshoot and jitter around
zero. Compare a second deliberate flick after braking with a single
fast return. Keep the earlier response available in the previous
versions and repeat the same traces with relative braking disabled.

## 2026-12-29 — Circle two separate subjects before testing a roaming spell

A clockwise circle around one subject and an anticlockwise circle
around another can look like one irregular gesture. Check each
circuit around its own centre. Replay both directions at several
speeds with smooth and uneven circles, then confirm deliberate
irregular sweeps still work at slow speeds and across screens.

## 2026-12-29 — Keep temporary controls when a saved preference changes

Debug and Settings use the same saved Power Mode preference. Check both
directions with a temporary trail choice in force. Give the saved
setting a narrow bridge route that accepts only its own boolean.
Test the ordinary temporary switch route separately. With motion off,
also check screenshot recognition, open previews and an idle HUD.

## 2026-12-29 — Match the appearance packet to the installed HUD

A Receiver can update before its companion. Test the same scene with
both versions. Leave the new field out for an older listener and say
which build supports it. When the listener changes, send the current
choice again. Check the earlier ivy setting and the rest of the packet
stay identical while close-ups change.

## 2026-12-29 — Two taps on a touched pad

With a thumb on the pad, the second press can start a native drag with
a click count of one. Show the drag brackets at the accepted press,
even while still. Reserve paired arcs for a real double click. Check
the native counts at event delivery and replay both results through
the drawing code. A drawing helper alone cannot prove which one ran.

## 2026-12-29 — Follow a cast across display edges

Test a circle before a cast and again during one. The same path can
highlight a subject first and keep a spell alive later. Move a single
cast across screens with different origins and scales. Check the same
seed, the moving light and the figures in the corner. A test that
extracts the Swift drawing code also needs its new effect sources.

## 2026-12-29 — Verify the whole screenshot, including the far edge

A recogniser can accept the right gesture and still crop the subject.
Replay the same uneven outline at several report rates. Check both
edges of the accepted rectangle, including negative screen coordinates.
A completed, larger loop may extend the crop. An exit stroke or a pause
must never enlarge it. Test small targets separately from a long line.

## 2026-12-29 — Check the real tab buttons under a window header

Codex can report a window-sized AXEmptyGroup over the tabs. The banner's
AXTabGroup may be only two points across even when each AXTabButton has
a full frame. Check the button under the pointer and the plain title bar
beside it. Test a single hold for scrolling and a tap followed by a drag
for reordering separately. A tab inside the page cannot establish a hit
on the window's tab row.

## 2026-12-29 — Separate pad contact from pointer travel

The pad can report the same touch for many frames. Check the first
press after a confirmed lift, a held pad, a late frame and a click at
the same spot. Only a fresh contact should add the glint. For Agent Flow
screenshots, replay the actual posted pointer path with the HUD open.
Changing a control without moving the pointer must leave no trace in
the next sweep. A single out-and-back is too little evidence.

## 2026-12-29 — Check the whole return stroke

Two taps on a touched pad can each carry click count one. Test the
receiving HUD panel as well as the posted events. Deliver movement both
before and after the window check. A short return in a back-and-forth
sweep shortens the following leg too. Replay both legs through the actual
brush, then stop and start again. At high input rates compare the story's
progress over time as well as its first visible frame. Several small
reports can contribute to a single brush sample.

## 2026-12-29 — Follow one spell through short changes of shape

A one-minute trace with a broad crossing kept activating the spell, but
it restarted twice when 240 input samples per second fed a 120 Hz display.
The recognition timeout was shorter than the existing scene grace. Check
one persistent seed and nondecreasing progress on the whole trace, then
verify that a real stop still clears the scene. A maximum alone hid the reset.

## 2026-12-29 — Check the colour channels on sharp turns

The four cool bands and three fire bands have separate paths. Use the
frame’s tube for a numbered fire band so the hot core, outline and fringe
reach the correct layers. Replay a fast reversal past the turn, then a
switch to the HUD. A straight motion test never visits this branch.

## 2026-12-29 — Custom drag targets

Use the direct Accessibility hit. A parent can contain a button, a scroll view
and a drag area. Reading a marker from the parent could give all three the same
behaviour. Check the marker with the existing role request so unmarked pages
need no extra round trip. When an overlay sits above a marked header, use
the actual AppKit click recipient again during the final check. A transparent
Wand trail or window manager can cover the screen in the window list and
still let the click through. Compare the direct AX hit with a read-only
AppKit point test in the installed target, including a background window.
For an isolated contextual hold test include
`docs/sim/espruino.js` as well as the device sources and Receiver.

## 2026-12-29 — Keep trail previews isolated from spell recognition

Use the same light geometry in a separate clipped layer tree. Omitting the
world artwork alone still lets the older charge detector run. Exercise the
actual sampler with repeated loops and verify there is no charge, portal or
input owner, including while different looks are selected mid-stroke.

Render the same instant at both ends of a chapter handoff. Tiny differences
in displacement at the endpoints can flicker even with the same camera.
Use an envelope that evaluates to exactly zero at each end. Measure GPU
work, submission and presentation separately. A layer commit is not proof
that a frame reached a screen.

Check the macOS SDK before the native suite. The handwriting API used by
the app needs the macOS 27 SDK, even for a test that never opens a panel.

## 2026-12-29 — Measure the input and the picture separately

Check posting time and the device clock before attributing delayed motion to
a HUD or display transition. Keep counters free of pointer coordinates. Replay
a first cast in wall time too. An accelerated replay can outrun a cold shader
compile and show only the fallback. Measure line spells and check the space
inside presentation circles as well as the brightest scene.

A visual recording indicator is not permission to take a screenshot. Authorise
each automatic crop at the live microphone session, recheck at delivery and
exclude both apps' overlay windows. Mark a manual ScreenCaptureKit save before
publishing the file so Agent Flow can distinguish a silent shot from a native one.

## 2026-12-28 — Distinguish connection from control

A saved default, a live radio link and the Wand allowed to send input
can differ. Derive the badges from one Receiver state and never let a
standby connection deliver input, layout, update or battery reports to
the active session. Check a held control on both sides of a handover.

A touch report alone cannot transfer the pointer from a recording mouse
to the Wand. Replay alternating pad states while the mouse continues, as
well as actual ownership changes, to detect intermittent gaps in the trail.

## 2026-12-28 — Keep completed setup available while recording

A setup can finish within the allowed time and still expire before Save
is available. Restart the timer on progress and protect completed work
through recording. Check the same board, firmware, session and released
inputs again before saving. A review draft has no action or save authority.
The board's authenticated readback is the source of the active layout.

## 2026-12-28 — Dragging a window above a scrolling page

A SwiftUI window can report a scroll area for a press above that area's
frame. Verify the native title bar against the same window and close button.
Reuse the original hit on the worker. Two competing requests missed presses
in a busy app. Keep real scroll hits and reject stale answers after release,
a window change or the start of scrolling.

## 2026-12-28 — Movement of the recording flame

The velocity of the last stroke stays nonzero at rest. Drive the attached
flame from the pointer positions already sampled for each picture. Keep
the base, edges, glow and embers together when reusing idle frames.
A change of owner or a pointer warp starts with still air.

## 2026-12-28 — Bedtime and Magic Trail

Use the shared schedule’s dated interval. The switch for muting speech is
independent. Apply the light level to the trail layer when a pane appears
or a setting changes. The spell readout sits outside the dimmed layer.
Check the first stroke after changing presets and after crossing displays.

## 2026-12-27 — Short scroll attempts and fine corrections

- Compare three independent signals when a short hold misses a scroll. A hit on an Accessibility scroll area can qualify for early scrolling. A missing or stale answer still permits ordinary scrolling. Wheel events posted to macOS cannot establish whether the app moved its content. Keep any second page lookup within the first deadline and require the same process and the same active hold.
- Compare signed travel on a tiny curve after a clear start with the same motion from rest. The start and continuation thresholds have different jobs. Check true stops and balanced noise as well as admitted samples, since a subpixel reading can be accepted without moving a whole point.
- An apparently valid one-word read can omit later words on the same page. Use a pause and a clear gap in the ink together. Test late dots, multiple scales and partial results. Keep a partial preview out of the Submit path.

## 2026-12-27 — Recording fire at the Mac pointer

Agent Flow’s playback notifications span a microphone pause. Use the separate
recording fire messages for the optional pointer effect. Test starting the
Receiver mid-recording, microphone pause and resume, a lost stop and a sender
exit. A stationary mouse needs a frame before its first movement. In the
offscreen replay, check that stop leaves no timer or pointer reads. Keep a
Wand-only run too, including thumb contact and switching back to a mouse.

## 2026-12-27 — Crossing a figure eight

The second lobe can turn away from the first centre for longer than the
rest timeout. Keep the charge while the path is bending, without paying
for that distance as another loop. Compare a slow aiming path against
fast circles that change to eights, then back again. Check both senses.
A successful GPU render alone misses the final Core Animation layers.
Keep the atmosphere behind the moving highlights when Metal warms up
after a vector frame, and keep the first screen through seam wobble.

## 2026-12-27 — Hold either button first

The short speech timer decides when to send an unpaired recording press.
Using it as the mouse-first cutoff broke slow screenshots and Current app.
Test a held mouse at 300 ms, 500 ms and several seconds, and check both
release orders, an intervening release, cancellation and a real drag or
wheel event. Crossing the scroll hold threshold alone is not a scroll.

## 2026-12-27 — Check which app owns the foreground during menu tests

A native menu test in a nonactivating panel brought its helper to the
foreground. Agent Flow temporarily stopped accepting its recording shortcut.
A background-only helper with activation prohibited and an independent
foreground check kept the same foreground app through both menu passes.
Opening the film dialog can also start playback before a play event handler
mutes it. Verify the test media has no audio stream before opening the page.

## 2026-12-27 — Check the recipient before changing a banner swipe

Notification Centre can put one banner in a transparent window covering a
whole display. A window list alone then picks it even over the page beneath.
Check the receiving window number and require an actual alert subrole at
the press. A failed hit can otherwise look like a swipe in the wrong direction
because ordinary navigation takes over. Compare the horizontal pixel values
on the final native events, including a turn back through the starting point.
The emitted event cannot prove the banner was dismissed.

## 2026-12-27 — Test the same frame on both sides of a display seam

A second open overlay can rasterise the entire scene twice. Use the extent of
the deposited light to decide which displays still need it. Share one rendered
image between panes and reject late work when the cast ends. Measure frame
preparation and presentation separately from event posting. Offscreen timing
does not measure the delay someone feels at the pointer.

## 2026-12-27 — Check a cold reader and the word on screen

A synthetic word can pass with a warm Vision reader even though the first
real attempt times out. A CPU preference did not prevent the framework
from spending over 30 seconds compiling. Start preparation off the input
and UI threads with a synthetic shape. Time recognition separately and
keep the original strokes and first vote when trying another view of joined
letters. Verify the word in the preview before claiming recognition.
A status message once hid a successful result.

Ethan renamed the three grip buttons on 30 October 2026: Bottom is now the mouse button,
Middle the HUD button and Top the speech button. Lessons below keep the names used when they
were recorded.

## 2026-12-19 — Check idle levels before changing the wiring profile

Firmware 27 treats low D0 and D2 as pressed. Both measured low at rest
on the direct-wired replacement. The firmware checks physical switches
before accepting a wireless update, even when the Mac has paused actions.
Installing firmware 28 over USB resolved that mismatch. Check the new
rest levels and update readiness on the same board after reconnecting.

An OP1 press report gives the Mac a sampling point. Only a separate
earlier rest-contact edge can show movement before that report. D7 on
the direct-wired profile is a HUD key. Never count its transitions as
evidence of a third OP1 wire. In the Debug view, test both reading the
setting and posting a change. A letters-only validator rejected the
digit in op1Aim even though the receiver handled it correctly.

A second assembly can use the same firmware and the same six pins with
both corner pairs reversed. Compare counter increments against the labelled
press order, keeping the touch level separate while the switch moves. Use
the quiet interval after the last release to exclude later contacts. On
a calibrated receiver, check that replaying a corner in both the frame
and the pin report produces just one action. Keep the default wiring for
other boards. A pin level can stay high during desk rest, so check the
actual touch reading independently of motion. — 2026-12-23

## A menu left open can still break ordinary clicks

In Receiver 308, checking only whether the HUD was visible sent an ordinary press through the legacy single-click path. An off-pad triple click produced counts 1, 1, 1. The same replay produces 1, 2, 3 when the native mouse owns a passive menu. Keep the press, release and duplicate legacy events on the same ownership decision. The contextual hold and screenshot tests replay these paths without posting to the desktop.

## Calibration and movement in Debug

The desktop pointer subtracts the saved gyro offset in mounted axes. The
illustration integrates the raw board axes. Send the matching offset with
each sample in board coordinates so a change of mount or calibration cannot
reinterpret older frames. Keep the chart raw. Interrupting a desk check and
picking up the wand are different events. Preserve the retry timer and any
completed check while it remains parked.

Check the delivered steps during a second flick. Whole wheel lines and
precise pixels round differently, even at the same requested speed. For
pointer smoothing, let the remaining small movements finish when the hand
speeds up. Clearing the average mid-window loses distance.

## Shallow OP1 guide and the touchpad click

The [R105 trial](hardware/carbon-rod-holders-r105-touch-clearance/)
distinguishes two different fits. The post snaps into the carrier. Its
exposed end locates the OP1 board by friction after the side hook is gone.
Check board lift with the paddle open separately from clicking with the
bar in and out. An overlap percentage from a fixed-depth probe does not
predict press force. Solve for hinge angle at full button stroke and check
the fixed casing throughout travel, including small assembly offsets.

The four recessed bays removed 248.8 mm³ in CAD, but the cleaner seat
and extra perimeter paths left the estimated fitted weight unchanged.
Compare matched slices before claiming a saving. Count both ends of a
closed perimeter when its seam lies inside a breakaway tie. Verify their
line-width overlap and continuity into both pads before accepting it.

For a small press tip, check the filled centre and the overlap from the
paddle floor through each deposited layer. Separate end traces can pass
a width-only test. [R118](hardware/carbon-rod-holders-r118-oval-contact/)
checks the centre, the switch case and the button separately. Keep the
post bearings distinct from the clearances around the soldered pins.

For the [R119 paddle](hardware/carbon-rod-holders-r119-guided-paddle/)
test rotation in both directions at rest, mid-stroke and full press.
A guide touching the side of the switch at the limit is intentional.
Check the location of that contact, then run the whole press just inside
each limit. Removing the centred clearance would risk dragging on every
press. Keep physical return tests separate from the CAD result.

For the [R120 holder](hardware/carbon-rod-holders-r120-close-guide/),
compare sideways travel both seated and lifted with the slide fitted.
A short guide can leave the switch before the stop catches. Check the
printed oval against the button and fixed case separately. The broad
face becomes flat across a layer, which can reduce the remaining margin
at full stroke. Only a fitted test can establish click force and return.

On the [R121 holder](hardware/carbon-rod-holders-r121-strong-end/),
following a rail across the entire joint in the sliced layers exposed a
thin neck between two deep sections. Measure the narrowest section of
each join without its disposable brim. For switch clearance, include the
width of each deposited line and the real limits of the housing. An
infinite plane at the case height also catches harmless overhangs.

For a touch board that points past six o’clock, compare the board edges
and the line through its mounting holes with **both key rows**. Check the
board on the posts, the post bar in the cradle and the cradle on its
hinge separately. The R121 assembly can represent a visibly skewed face
with a straight paddle. Turning the complete paddle about the hinge
midpoint instead reaches the switch guide after about a quarter degree
in the centred model. Check seating before changing the OP1 angle.
A photograph of the top cannot establish the hidden contact.

For [R123](hardware/carbon-rod-holders-r123-touch-fit/), check three
movements separately. A thumb lifting the paddle closes the gap below
the slide. Raising the lower wall by one layer reduces this lift while
leaving room above the slide for the press. Sliding of the touch board
can come from the post corners inside the board holes and from the
crosspiece moving in its seat. Measure both after slicing. The posts lie
on their sides so the step corners, including the first layer, govern
the fit. A plain diameter check on the round hole misses those corners.

For the [R124 lower grip](hardware/carbon-rod-holders-r124-lower-grip/),
the open approach is from below the keys. Reuse the component's slide
along the stock tube in the complete assembly. Bringing every part in
from the same end would take the grip through the installed controls.
Check the closest point along the entire slide and the final positions
of the other parts. In the slice, check the narrow slot above the
removable ring and both sets of contact ribs separately from the bore.

For the [R125 flat touch caps](hardware/carbon-rod-holders-r125-board-clips/),
check the post and its cap as a pair. Keeping the neck unchanged did
not guarantee that earlier clips stayed on the fitted board. Compare
straight withdrawal with the tilted release path and check for the seat
tooth in the last layers of both caps. Check the width of each inward
step in the cap channel against the printed line width. On a mixed plate,
give the tall grip and small pieces the same layer schedule so the tower
can follow them, then recheck the grip ribs and both post shoulders.

For a [closed net grip](hardware/carbon-rod-holders-r128-net-grip/),
leave both end rings clear of the rod. Check the individual contact
points in the printed paths. Unwrap the bead widths around the full
circumference and join the two edges of the map before counting windows.
Check each strand against the previous layer. A large total overlap can
hide one missing branch. Compare grips without their disposable bases or
towers when estimating the weight carried in the hand.

With [one-sided finger rests](hardware/carbon-rod-holders-r130-finger-grip/),
count the diamonds on the sleeve separately from the visible gaps.
A diagonal rest can divide the view through one opening. For a finger fit
check, keep the space behind its tip open in the side projection and
check the route out as well as the seated position. At a rounded toe
compare the first extrusion with the section halfway through that layer.

For the [grip trials](hardware/carbon-rod-holders-r131-grip-trials/), one
connected solid could still reopen with four faces meeting at an edge.
Check the end of each rest where it joins the net. Blending that root
and adjusting its depth cleared the bad edges. Reopen each exported STL
and check the version with its removable ring as well.

On the first six-grip print, one tall sleeve fell sideways with what
looked like its round foot still attached. The initiating event was
out of view. Check bed contact separately from the joint to the body.
D and E have no low shelf to brace the sleeve. Their revised rings
spread along the moving bed and stiffen the outside while keeping a
one-layer tear seam. Count every bead in the print check, then check
the sleeve alone so the disposable layers cannot hide a weak joint.

On the [combined plate](hardware/carbon-rod-holders-r131-grip-trials/#printing-the-two-key-holder-with-all-six-grips),
the two-key carrier rotated under the head and flipped with its brim
attached around layer 166. The printer stopped later at layer 200.
The camera cannot separate the first loss of adhesion from a possible
nozzle catch. Check both the base and the edges being printed at the
first movement. Here the new key ledges began on layer 165, with the
previous supports ending at 161. A wider brim alone left only about
354 mm² of overlap at layer two. The two pads give about 2,027 mm².
Verify each removable tie in both layers and the support interface under
both edges. These slice checks cannot establish physical adhesion.

## Recognising the XIAO holder on the first layer

The first [complete R105 plate](hardware/carbon-rod-holders-r105-touch-clearance/exports/print/)
was cancelled at 6% on a suspected tangle. The parked view matched the
planned unfinished print. At the 261 minutes remaining marker, the XIAO
holder has two broad hollow side outlines, two pads filling behind them
and an open C-shaped rod ring toward the camera. Those loops are part of
the toolpath. The small irregularity by the USB end remained uncertain.

Compare the current progress range against the deposited paths up to
that point, including the order in which pads fill. Register successive
views to a fixed point on the moving bed. The ring following bed motion,
or a strand first seen after parking, cannot establish a detachment.
Check for displacement relative to the plate or growing loose material
outside the planned paths before treating an ambiguous view as a failure.

## Shared slide and switch clearances on the touch paddle

The fitted R103 paddle could not click with the slide installed. Even
without the slide it felt heavier. A 0.25 mm lateral shift left only
0.02 mm at the loop pocket in CAD. The old sliced tip could reach the
fixed switch case as well. The exact physical contact is unknown.

Check the guides at both limits, the loop pockets, white plug and the
actual button separately over the hinge arc. A centred animation misses
off-axis rubbing. Compare presses with and without the slide on the same
assembly. The [R104 checks](hardware/carbon-rod-holders-r104-clean-carrier/)
record a narrow residual margin and still need a physical trial.

The [R112 checks](hardware/carbon-rod-holders-r112-smooth-click/) on
19 December 2026 found two unsupported starts despite a warning-free slice.
The outer guard return rose above its starting hub, and the diagonal switch
cut left a 0.13 mm taper below the lip. Making the return tangent to the
hub and rounding the two supports back from the switch removed both
starts. Inspect whole bead widths through the loop openings and check
the underside in thin sections. Small remnants can share the roof with
the main body and still hang down beside the switch. Printed clearance
and return force remain untested.

The [R113 underside review](hardware/carbon-rod-holders-r113-matched-guard/)
on 19 December 2026 showed why changing one branch did not restore the
full rest. R77 had moved both ends of the battery-side eye for a straight
upper socket approach. Use the original three curves together. With the
holder flipped over and the hinge up, the lower right socket travels out
from the empty rod channel. The upper socket can pass the full loop by
starting nearer the hinge before the pack goes in. Check the whole solder
allowance during those slides. Distinguish the side spring's intentional
contact from interference at the front of the battery.

The [R114 finger rest](hardware/carbon-rod-holders-r114-rail-rest/)
on 19 December 2026 separates two landmarks in Back view. The battery
starts at 12.15 mm along the holder and the guide starts at 20.40 mm.
Using the pouch end as the limit left the return visibly short. Follow
the return to the fixed inner lip and check the sliding pack separately,
including the surface facing the cell. Keep temporary support accessible
from the open side. A clear model still needs a trial with the wrapped cell.

On 23 December 2026, checking the [R118 carrier](hardware/carbon-rod-holders-r118-oval-contact/exports/inspection.json)
in the [R121 assembly](hardware/carbon-rod-holders-r121-strong-end/exports/assembly-guide.json)
showed why socket 3 is fiddly to fit. A straight push on the upper right
socket from underneath hits the finger guard. Clear the temporary supports.
Start 2.8 mm towards the hinge and 1 mm outboard, pass the arm, then
line up the socket for the final press. In 155 sampled positions the
socket with its solder allowance cleared the arm by as little as 0.12 mm.
Check room for tweezers separately. The model excludes their jaws.

For weight comparisons use identical fixture-free scratch slices and count
only fitted plastic. Extra perimeters can take back some of the material
removed by holes. Three deck diamonds saved an estimated 0.041 g here.

On 27 December 2026 the fitted R137 paddle stayed low under the fixed
rails. Its CAD gap was 0.23 mm, but the enclosing edges of the two sets
of printed lines left only 0.067 mm. Check the *pair* of faces in assembly
coordinates. The parts print on different axes, so both line width and
layer height matter. The [R139 comparison](hardware/carbon-rod-holders-r139-free-return/exports/tolerance.json)
leaves 0.250 mm at the tighter stop before accounting for hinge movement.
Pitch changes with the hinge height if the switch stays put. Side loading
can also take up the guide clearance. Test return and lift separately on
the fitted parts.

That R137 plate also passed a check which expected both mouse-board posts
to be missing. The assembly still showed them. Count by installed role
and check the labelled wall paths in the selected file. The
[complete kit test](../.agents/skills/magic-wand-print-design/tests/test_key_kit.py)
rejects that exact eight-piece plate as a complete key holder.

A connected layer can still start a long contour over air. Check where
the first tracks under a split ring or an open deck actually land. Include
their width, the vertical release gap and the direction the support has
to come out. In the [R139 comparison](hardware/carbon-rod-holders-r139-free-return/exports/supported/backing.json)
the first rod arc had no direct backing. A split extension on the waste
pad backed every sampled centre on that arc in both slices. A physical
peel test is still needed.

For the [R140 net mount](hardware/carbon-rod-holders-r140-net-mount/),
shortening the handle pattern changed the resistance to opening the pads.
Compare both contact rows under the same rod diameter. Check twist from
an outer key separately from how easily the sleeve slides on. Inspect
the first courses below the deck across the full width as well as in
the sleeve. A cropped path can hide the support at its other end.
When checking the underside catches, sweep the entire plug through
the released opening. Its round neck can catch the middle of a D-flat
even if the keyed shaft and fully seated plug fit.

On the [R141 braced paddle](hardware/carbon-rod-holders-r141-braced-hinge/),
the visible thumb face prints against a removable pad. Check both
elbows and the step into the pin barrel in two bending directions.
A wall count halfway along the arm misses those joins. Check the first
lines above the release gap separately from the last surface layers.
On both native slices the arm face starts on layer 5 above the layer 3
pad. The clear layer between them allows removal. A path over that gap
can sag even when its entire footprint has backing below.

For an [R142-style tube plug](hardware/carbon-rod-holders-r142-round-plug/),
check the very first ring at the flat seat. A layer can be connected through
the centre while the outside line has no plastic underneath. On the original
slice the first ring began outside the preceding stem perimeter. Two local
0.78 mm lines at the normal layer height gave at least 0.11 mm of overlap
around the first ring in both test slices. Verify the full circle, the spring
openings and the peel layer again on the combined plate. The model cannot
establish actual grip inside an unmeasured tube.

## Tiny corrections across a shake and the real cursor in a drawn selection

In the 243 direct path, the quiet gate compared net travel to total travel
in two dimensions. A small straight correction could disappear with the
wobble on the other axis. On a four-second synthetic 416 Hz slow horizontal
stroke plus 6 Hz vertical shake, unrestricted output moved 21 steps across
and travelled 95 vertically. The strict gate kept 12 across. Steady aim kept
21 across and travelled 2 vertically. This is simulated travel, not a hand test.
Check unequal half-cycles too. Shrinking the spatial margin cannot discard an
existing offset or release it on its own. A small intentional reversal can
look like a shake. Keep the choice reversible.

A fast sample must bypass the trial without clearing its bounded offset.
Clearing it discarded half a correction on each pass. Ten vertical sine
waves separated by horizontal bursts accumulated 17 counts and 100 waves
accumulated 163. Retaining the offset kept both endpoints within two counts.
Test both signs and axes at, below and above the quiet-speed boundary.

The top-left key starts at the pointer. Drawing changes a virtual point.
Let ScreenCaptureKit include the real pointer only by request, separately
from excluding the drawing windows. The stroke bounds may clip the pointer.
Keep the choice with the shot so later switches cannot change queued saves.

## Preserve fine travel and keep normal motion immediate

Average signed subpixel travel before rounding. Changing the smoothing weight
all at once produced a velocity spike on synthetic reversals. Ease the weight
on small motion and bypass the window on the first normal sample. Check
cumulative travel after the window clears as well as peak and RMS movement.
A straight axis must keep responding while the other axis shakes.

## Let a clear page flick earn an earlier first line

Rotating the 4° sideways rule into the page axis also accepted a simulated
180 ms tap moving at 60°/s after the 50 ms press guard. For contextual V3
scroll areas, 8° of nearly straight travel across several samples still earns
the fast start. A speed floor missed slow, straight strokes. At 180 ms, allow
the sustained recognizer's ordinary distance threshold with at least 100 ms
of aligned motion and 94% vertical travel.
Consume the tap on the first wheel tick. A release before that tick, an
uncertain target or a reversal must not turn into a speculative page step.
The synthetic 120°/s case starts at 120 ms instead of 220 ms. A real click
with the same motion as a flick is still ambiguous.

## Keep screenshot input separate from its visual feedback

A released trace once had to close a loop. An open stroke silently returned
empty bounds. The busy flag also stayed set for the entire feedback fade.
Compute extrema before decimating the paint points, accept open strokes,
and serialize screen reads separately from accepting presses and drawing.
Ordering the panels out before a capture can leave ink in the saved pixels.
Exclude the overlays from the capture itself and fade the live view once.
A release log alone does not establish that a file was written.

Starting the fade at release can leave a blank gap before the save finishes.
Freeze the original line until its own result is presented. Match by capture
identity because two strokes can have identical bounds. Test a delayed save,
a second queued result and a new live stroke together. For offscreen layer
tests inspect the scheduled fades inside the transaction. Unattached layers
can lose animations when the transaction commits.

## Keep Git context local to an isolated test checkout

Some full-suite tests initialize and commit in throwaway repositories. Never
export a shared GIT_DIR or GIT_WORK_TREE to that suite. An isolated checkout
needs its own Git directory and access to historical objects for assembly checks.

## Sense standby needs the physical switches, including report-only keys

Firmware 26 used the three legacy channels for System OFF. D6 and D8
appeared on the debug page yet could never wake the board. D7 was the
normally closed rest contact on that loom. Wake eligibility must
come from the mechanical switches independently of assigned Mac commands.

Set up the nRF52840 wake inputs before the radio goodbye. An entire short
press can fit in the shutdown interval. Clear stale switch latches before
arming, then check for a fresh one before entering System OFF. A reconnect
is a new baseline and cannot replay button changes from startup. Test the
fitted map, a completed pulse and a press spanning boot separately. The
inert tests cannot establish radio reconnect time or physical acceptance.

## Distinguish rod rotation, keeper engagement and paddle lift

Fitted observation and CAD check — 2026-12-12. Only the XIAO holder turned around
the carbon rod. Its split rings provide that grip. The sliding keeper retains the
board inside the holder. At the other end, the separate paddle stop limits lift.
Identify which interface moved before tightening anything.

Fitted observation — 2026-12-17. The old centre catch engaged poorly, but
the slack insulated leads routed under the clip helped press it against
its grooves. [R107](hardware/carbon-rod-holders-r107-wire-keeper/) uses that
contact plus spring sides. There is no positive lock. Check that it still
holds after repeated removal, without pinching insulation or pulling on
solder joints. Example wire routes certify neither spring force nor fit.

Fitted observation — 2026-12-23. The two keeper tips could bear on solder
above the XIAO. The reinforced holder already has two removable lock pegs.
[R122](hardware/carbon-rod-holders-r122-edge-stop/) keeps those pegs and
moves the stop faces down to the bare PCB end. Check both ends through the
whole slide with the actual wiring slack. The joint envelopes used in CAD
cannot certify a hand-soldered board. For a short keeper, verify the tower
through the declared final layer and check that no layer is missing.

Fitted observation — 2026-12-28. The material around a small XIAO keeper
plug was hard to remove. The R141 plate used an outer brim on the plugs
with supports off. The exact sample is uncertain. The [XIAO kit](hardware/carbon-rod-holders/print-kits/)
keeps the T intact and puts one first-layer tie at its wide end. Check
that the pad and head are separate on layer two and clear tapered faces on every copy.
The slice alone cannot establish how cleanly the tie peels off.

Self-improved — 2026-12-30. The [R146 combined plate](hardware/carbon-rod-holders-r146-wire-clips/)
puts a tall mount on two bed contacts. A 0.1 mm raster showed one connected
foot even when the nominal first-layer beads had daylight between them.
Check the actual paths against both contacts and leave the slot between
them clear. Also read the extrusion speeds in the final program. Studio's
partial overhang settings allowed 50 mm/s on some walls despite a slower
wall setting. The R146 check covers both the initial and reopened slices.

Self-improved — 2026-12-30. A combined plate can include a broad stable
mount and a separate ball sleeve with no brim. The first R146 sleeve
released from its 11 mm flat while the mount stayed upright. Check the
ball separately, including rim contact, width, clearance and how it peels
off. Inspect the exported infill paths as well. Studio read one requested
pattern as cubic. Removing the crossing alone reduced the smallest layer
join through the shoulder, even when the neck itself stayed strong. The
[wide-base check](hardware/carbon-rod-holders-r146-wire-clips/audit146.py)
checks both the shoulder and the neck. The second physical trial still
failed. The sleeve rocked with its entire 682 mm² rim before falling over.
The recording does not establish the first force. Separate a repeatedly
unstable part from the rest of a recovery plate. A wider single layer
alone does not show that a top-heavy part will stay upright.

Wire comparison — 2026-12-18. Keep the standard stranded 30 AWG silicone
leads for this build. Two wires of the same gauge can have different
insulation diameters and behave differently under the strap. The proposed
saving used an average from a mixed, untrimmed batch. No lighter set was
fitted or weighed. If revisited, compare the same trimmed signal runs
and check clip retention and joint strain. The private Magic Wand parts
inventory links the component audit and alternatives.

Self-improved — 2026-12-19. Check the two upright posts on the touch-board bar
through the entire insertion, including the heads. The R110 paths put each old
spring tip about 0.27 mm into the wall of the printed hole during entry, even
though its shaft cleared once seated. The repeated breakage during fitting does
not establish a fracture site or a filament defect. Review that path separately
from the two OP1 board locators, the hinge axle and the sliding lift stop.
Measure click travel against the fixed switch case with the button aperture
accounted for. Keep a separate check on the surrounding plastic, including
sideways and angled presses. An assembled view alone cannot establish return
force or exclude a catch on a physical part.

In the [R102 grip trial](hardware/carbon-rod-holders-r102-rod-grip/), a small radial
adjustment on a tapered entry inverted a narrow triangle in the first candidate.
Matching bounding boxes and a closed mesh missed it. Compare the direction of
each changed face with the original and check the actual wall paths after slicing.
The disposable first-layer brim on the key carrier crosses the extended rod axis.
Check that separately from the opening that remains after removal.

## Contextual first holds must preserve the explicit second-press drag

Self-improved — 2026-12-11. A touch-profile branch that cancelled the existing physical-time
tap recognizer removed tap-then-hold dragging over scrollable content, even though contextual
scrolling worked. Feed the recognizer on both edges and give the second press immediate native
drag ownership without a target probe. A proved no-scroll target is different from failed or
late Accessibility detection; only the former adds a first-hold drag fallback. Inert native
regressions and deliberate old-code mutations cover these distinctions. Real app coverage and
physical feel remain separate from those fixtures.

## The OP1 connector-end post can block the paddle before it clicks

On the printed R95 key holder, the moving DFRobot cover hit the upper OP1 through-board
post before the switch clicked. Removing that post alone restored a clean click with the
rest of the assembly fitted. The nominal CAD sweep of the original parts showed clearance
and missed the real interference. Keep that physical comparison as the diagnosis. Check
the revised post through the whole press using the same carrier and paddle, then confirm
the shorter post seats and the click still works on the printed assembly.

## An app open must reach the running receiver

Self-improved — 2026-12-02. The menu-bar receiver had no application delegate or reopen handler, so opening its installed
bundle again could not reveal a monitor. Keep background login separate from an explicit app
open: `--background` starts reception quietly, while ordinary open and reopen show the existing
Sense dashboard in a native window. Closing that window must keep the receiver process and its
hardware connection alive. The dashboard observes the receiver's feed instead of opening the
board itself; a second observer must refuse to replace a live socket and may reclaim a stale
one. Native open, close and reopen were checked with the same running receiver process on
2 December 2026. No wand was connected during that check, so live sensor acceptance remains
separate.

Self-improved — 2026-12-10. The window now defaults to native Settings and keeps that
dashboard in Diagnostics. The window, Options menu and MCP settings requests share
`WandSettingsController`; each setting keeps its existing private file owner. Save before
applying a change, refuse damaged files, and retain the last working value on failure.
Installed UI checks changed and restored all eight choices, and close/reopen retained the
same receiver. The MCP adapter confirmed a native receipt and restored the Guide choice.
These checks establish settings application and persistence, not physical pointer feel or
real speech-key acceptance. Keep those hardware checks separate.

## Receiver replacement needs a maintained transaction, not a copied receipt

Self-improved — 2026-12-02. The public Receiver command only builds/signs; prior private
installations used inline renames and a retained recovery-app path. Those completed commands
are historical evidence, not a maintained installer. The future private installation entry point is
the `ReceiverReplacement` interface documented by the development skill. Its filesystem fixtures
cover interrupted rename/cleanup boundaries, restoration, live ownership and foreign files;
they do not establish installed-runtime acceptance. Shared staging policy stays in Development
Workflow rather than being copied into this project. Keep notification, Agent Flow's authoritative
idle gate, exact Receiver shutdown/startup and installed review with the private caller.

## A resting switch contact on a button pin blocks wireless updates

### Firmware-17 bottom-right speech key

The labelled replacement-holder test identifies bottom-right as D6, but firmware 17
publishes that pin only in its debounced input reports. The three ordinary wire
channels still carry D0 mouse, D9 speech and D2 HUD. A receiver-side D6 speech
input must join the existing Agent Flow down/up lane, preserve D9, and merge
their held states so one key cannot release the other. Enable this assignment
only for the verified firmware-17 profile: earlier looms use D6 for other roles,
including a resting contact. Start from a fresh input baseline, consume a key
held on reconnect until release, and never replay stale or multiple missed taps.

Native fixtures verify these boundaries and intercept the real transport's
packets without contacting Agent Flow. They establish the command mapping, not
physical activation. This receiver-only assignment does not make D6 a firmware
wake key; the existing firmware controls still own waking from deep standby.

### Earlier resting-contact update refusal

Firmware 13 refused the R58 wireless update as busy before any transfer started. Its mouse
button was D8, and the R58 centre click's resting contact connects D8 to GND whenever the click
is not pressed, so the firmware saw the mouse button held down continuously. The update checks
run in a fixed order: key, transport, challenge, signature, version, layout, size, battery and
held buttons last. The receiver log showed the challenge succeeded and the refusal came at
authorization, so the held-button check failed and every earlier check passed. The same held
state stopped the wand sleeping. The dashboard's action pause does not affect this: it only
stops the Mac acting on presses, while the firmware reads its own pins. Firmware 14 reads the
click's press contact (D6) as the mouse button and only reports D8, so a resting contact no longer
counts as held. Pressing D6, D9 or D10 still blocks an update, as intended. A loose, unfitted key
lead can cause the same refusal: the D9 speech channel briefly followed the resting contact.
Before a wireless update, check that every control pin reads released at rest; firmware 14's
input event lines show each pin. There is no dry run of the held-button check, because the
version check comes first and only a real signed higher-version update reaches it. Verified on
23 November 2026 over USB; a wireless update from firmware 14 has not been tried yet.

## Sense builds need a sketch path without spaces

arduino-cli reported a misleading "No such file or directory" for the part of the sketch path
after a space. Keep the sketch source in a path without spaces; build output can go elsewhere.
An unchanged firmware 13 source rebuilt from a different toolchain location differed from the
installed image by 40 bytes, all in the embedded LittleFS assert path string. Compare the two
images' strings before treating a size or hash mismatch as a source change. Verified on
23 November 2026.

## Temporary gestures must preserve newer recording choices

A triple-click starts by remembering mouse follow before its first tap. If recording
starts or stops before the third tap, blindly restoring that remembered snapshot
undoes the newer recording pause or resume. Advance the pending snapshot through the
same recording transition, including its pre-tap follow state and desk-rest memory.
The receiver-method regression covers both transitions between taps; ordinary
recording, HUD and pickup tests still pass. Screenshot ownership also uses its own
instance of the existing dwell detector so previously accumulated travel cannot end
a fresh selection immediately. These checks establish simulated state transitions,
not physical screenshot acceptance. Verified 25 October 2026.

## Rear-pivot DFRobot bracket

R31 moves the joint near the connector end by reversing the flexible arms.
Keep the fixed holes and arm tabs on the same axis and test the whole
pinch, lowering, release and click sequence. Changing arm direction also
changes the printable orientation. Front-down printing needed narrow
diagonal ribs beneath the floor and arm-root crossbars, plus a sloped
underside on the post heads. Check the actual deposited layers again.
A larger finger lever arm also increases the switch lever arm when its
position stays fixed. Compare both distances before claiming an easier
click.

## DFR0030 V2 board mounts

The Pi Hut receipt identifies DFR0030. The vendor text lists 22 × 30 mm
but its front and back photos and a distributor sheet support a longer
V2 board. R30 uses a 22 × 35 mm envelope and a 15–16 mm pitch range
inferred from the photos. Check the entire through-hole fit across the
range with the nominal 3 mm holes. Use the same complete bracket mesh
and flex poses in the full assembly and the hinge detail. Keep both
entries adjacent when registering the new default revision.

## Snap hinges: the flexing part owns the bend

Ethan corrected R28's snap hinge (2026-11-11): its animation bent the key
holder's pins, while he wanted the touch tray's own side arms to bend so
their end tabs slot into holes in fixed supports on the holder. Decide which
part flexes and which stays rigid before modelling, and keep that the same in
the CAD, the checks and the guide. R29 bends only the tray arm vertices, with
one function used for the squeezed check solid and the viewer's morph mesh.
Check the pinched insertion, the release into the holes, a straight lift
without pinching and the full click from that one source. A crossfade between
unrelated meshes, or a carrier morph, does not show the real joint. These are
CAD checks; arm flex and fatigue still need a printed trial.

## Tapered printed prototypes need profile-specific joints

The tapered profile reverses the twist-lock's male/female placement so its long parts
can stand on their wider ends for printing. It retains the cam clearances but is a
separate matching set, not interchangeable with earlier grips. Keep this explicit in
the profile and render its opposite insertion/turn direction; a shared slider must
not assume every physical joint turns the same way. Shape checks cover the seam
radius, two rib starts, shelf mirroring and continuous wire path. A full-width top
platform also needs surface probes on the exported left, centre and right zones;
a symmetric bounding box alone does not prove a common flat top. Physical fit and
upright-printed strength remain separate checks. Compare spiral cost by slicing the
same dimensions with the ribs disabled, using identical settings, rather than
assuming the decoration makes a large difference.

For Ethan's printed wand, "like DNA" and "criss-cross" mean two ribs winding in
opposite directions and meeting at crossings, not two same-direction helix starts.
Check measured rib angles and crossing sections. Compare surfaces immediately
beside mating faces; extra distance behind a face includes normal helix travel.
The generator's failure result must include profile-specific geometry checks.
When the strands have different pitches (Ethan's "one goes faster than the other"),
derive crossing test heights from their relative angular rates. Equal-pitch test
heights no longer identify crossings. Verify actual mesh crests both apart and at
the crossings; different pitch values in JSON alone do not verify the printed pattern.
Skip the twist-lock's air gap in decorative spiral travel. With tight pitches,
advancing the helix across that empty gap visibly offsets its crests at the two
faces. Compensate the shaft phase for the gap while leaving the joint geometry
unchanged; verify the actual face sections still align.
The spiral mug handle composes the existing full-hand loop with the same tapered grip
and spigot, rather than reusing the legacy mug's incompatible socket. Compare the
actual joint solids and wire route. For two complete wands on one plate, count two
lower shafts, two upper shafts and two XIAO holders as well as the two handles.

## The public sources reproduce the installed wand exactly

The runtime version is `wand-` plus the first 12 hex digits of the SHA-256 of the device program
from its `// Adjust only` line; the bridge revision is the SHA-256 of the compacted bridge. With the
original statement splitter and compactor, the imported sources reproduced the private upload
commands, runtime, boot image and bridge byte for byte (16 October 2026). Keep those algorithms in
`scripts/device_build.py` unchanged unless the receiver changes with them: the receiver compares
both identifiers on every connection. `tests/manifest.test.mjs` recomputes them.

The bridge statement compactor drops comment-only lines, so keep its `//` comments on separate lines: an inline comment survives joining and hides the rest of that generated statement. Exercise both readable and compacted input. The short-lived centre-held/left-press click (removed 2026-10-30) exhausted the saved Puck image's existing size margin; joining adjacent declarations and statements with all other Terser compression and name mangling disabled kept the image inside the unchanged calibration/storage budget. Preserve callback-discovery markers and verify the complete saved startup after changing that syntax packing.

## Running Espruino code outside the Puck

The bridge patches the live device with `Function.replaceWith` and finds its targets through
`E.internal.watches`, `Puck['#onaccel']` and `NRF['#onconnect']`, matching callbacks by their source
text. A host must expose those lookups and give every top-level device function a forwarder whose
`replaceWith` swaps the target and whose `toString` returns the target’s source. Replacing a global
name is not enough: the pin watch still holds the old function. The test sets a stale global
`onMoveButton` to prove the bridge patches the watched callback.

Values created inside a Node `vm` context have that context’s prototypes, so
`assert.deepStrictEqual` rejects an equal array from it; copy with `Array.from` first.

The bridge keeps the gyro on for one second after a gesture. A test that expects the sensor off
must advance past that grace; the base program alone switches it off immediately.

## Aim to gyro in the demo

The page only posts the visitor’s aim while it changes. Deriving a rate from a long-stale sample
spreads the next movement back across the pause and loses most of it. The worker anchors the
previous aim just before each new one after a pause, then averages the rate over 50 ms.

## Three.js versions

The three@0.186.1 npm package has no `build/*.min.js`, and the GitHub `r186` tag has none either.
three@0.185.1 includes them, and its files are byte-identical to the copies Agentic Mouse vendors,
so the site pins 0.185.1.

## Website presentation must retain the control-version boundary

The home-page demo runs Control V1, while the illustrated tutorials show V2 and the
current receiver offers later controls. A visual redesign must keep those limits
beside each surface, even when longer status and control notes move into disclosures.
Build the headline, controls, light legend and version notes from their canonical
manifests; do not maintain a second hand-edited set in the HTML. The demo's light
legend uses the same displayed light state as the wand illustration. Desktop and
phone checks verified that feedback, disclosures, guide search and video playback;
they do not establish physical wand behavior. Verified 27 October 2026.

## Hidden recording indicator

An explicit flex display overrides the browser’s default hidden-attribute style. The recording
chip needs its own `[hidden] { display: none; }` rule, like the HUD and fallback wand. Check the
rendered idle state as well as the hidden property: the simulation can be correct while the
recording light is still drawn.

## Held pointer precision

For legacy held-precision profiles, apply held sensitivity to the existing pointer scale before fractional counts are accumulated.
Scaling integer reports instead drops small movements. The pointer path runs after the HUD and
scroll branches, so a held Bottom gain leaves their angular navigation and wheel gains alone.
The gesture tests compare both pointer axes across temporary entry, clutch and real dragging at
fine, medium, fast and reverse speeds; released-button follow retains its original gain.

Receiver230 deliberately bypasses that legacy LOW gain for the current touch-pad Sense mouse. Ethan wants native dragging to use the exact same gain, speed curve, smoothing and stillness processing as normal aiming. Preserve the physical held bit for button, scroll and gesture ownership; select precision independently at the pointer-input policy. A real handleRaw fixture compares600 identical signed/rest samples during aiming and second-press native dragging on both pointer paths; older profiles still retain one-third held sensitivity.

## HIGH and LOW pointer gestures

HIGH is released-button follow; LOW is a plain Bottom hold for one-third-speed positioning,
not a left-button drag. LOW release clicks at the endpoint. If HIGH preceded the hold, suppress
pointer motion for 300 ms, then continue HIGH. From off, LOW release returns to off. The
pause is a pointer-path deadline rather than a resume timer, so it cannot reopen a mode after
the user switches to the HUD or exits. Tap-then-hold remains the distinct real drag; dropping resumes prior HIGH after the same pause.

## Loading a larger motion callback

Replacing the motion callback in one statement ran the actual Puck out of memory while both
old and new bodies existed. First replace its body with a tiny function retaining the
`var g=a.gyro` discovery marker, then load the tested replacement. Function.replaceWith keeps
the callback object and scope, including calibration. A separate pure angular-slack helper
also keeps the largest statement small. The final staged upload completed without OUT OF MEMORY;
an idle device health query after the upload returned no error flags. A ready marker alone
had appeared after earlier partial failures, so verify the actual callback marker and settings.

## Angular tolerance and residual drift

The pointer uses radial displacement tolerance instead of stacking another rate dead zone.
Re-centre quiet rates even when the anchor is at the circle edge; otherwise leftover bias can
keep pushing after a deliberate sweep. Tests cover drift from rest and after motion, fine
aim, both sensitivity modes, diagonals, curves and the 300 ms release pause. This is
simulated-noise coverage; Ethan confirmed the noise rejection feels good on 16 October 2026; this does not establish an optimal hand-noise threshold.

The release pause was shortened from one second to 300 ms after physical feedback that the wait felt too long. Preserve the accepted angular tolerance and gain curve while tuning only this pause. Actual dragging releases the native left button, then restores prior HIGH after the same pause; it must not send an extra endpoint click.

## Bound event targets to real displays

Clamp both the current event location and its proposed target to actual CGDisplayBounds before
posting relative motion. Sending an unbounded target can leave invisible excess beyond an edge,
so reversing feels stuck. Clamp to the nearest real display rectangle rather than a union bounding
box, which includes gaps between staggered monitors. Native tests cover repeated outward motion,
immediate reversal, negative coordinates, gaps and recovery of an old offscreen location.

## Preserve tap entry and held entry separately

Middle's opening press is delayed 80 ms on the device to allow the scroll chord. The receiver
therefore measures the 220 ms physical hold against the remaining 140 ms. A short entry release
leaves the HUD latched; a held entry parks navigation, presses and releases the selected card,
then resumes navigation. Clear the pending entry when a chord begins. Existing open-HUD holds
still operate the card instead of navigating. Native routing and demo pipeline tests cover both.

## Held circles and release-jolt buffering

Rough loops belong only to a plain Bottom LOW hold. HIGH, real left-button dragging, HUD navigation
and the two-button scroll chord are excluded. Direction-of-travel turning recognises ovals and radius
drift without requiring exact closure. Two-count heading segments, 0.6 net-turn consistency and a
1.5-radian corner limit passed independent rough and integer-quantised traces in both directions;
these are tested starting values, not physical optimums. Two low-turn windows avoid flickering on
an oval's flatter side; a sustained straight run still exits promptly.

LOW pointing became immediate in receiver 1.2.24 after Ethan rejected the earlier 90 ms
release-jolt buffer. He explicitly approved restoring it only for held LOW aiming in 1.2.26; waiting for stillness before a click does not require delaying visible
motion. The installed receiver now uses that held-only 90 ms buffer. HIGH and real dragging remain immediate. The ordered UART Bottom-up
edge precedes its synchronous endpoint click; consume that pair after a recognised scrolling hold,
then disarm on the next physical press. Carry a locally clamped point through a native drain batch
because posted CGEvents need not update the system cursor synchronously.

## HIGH dwell and desk inference

HIGH clicks once after meaningful travel and 200 ms after confirmed rest. Entry, continued
stillness and small sub-threshold motion never re-arm the click. Reset on every control, recording
or mode edge. A short Bottom tap now exits HIGH without clicking.

The shorter rest interval changes only click timing, not motion filtering. Preserve the
bounded intent lease so ongoing subpixel movement cannot click early; quiet heartbeats
must not postpone a confirmed stop. Native and browser tests cover the 200 ms boundary,
resumed movement, no repeat at rest, and no click on mode entry or exit.

The Puck's raw accelerometer divisor is 8192 per g; gyro is 134 per degree/second. On the desk,
Puck.accelOn(1.6) disables the gyro. Cap active IMU telemetry at 10 Hz while keeping the accepted
104 Hz pointer request. Learn a rest pose only while idle; confirm pickup over multiple samples;
require return/contact followed by quiet accelerometer variation and gyro rate before set-down.
Require three further quiet seconds before sending one ordinary Top tap during Agent Flow
recording, and cancel on pickup or any control. A still supported hand remains an unavoidable
ambiguity without a contact sensor. These checks are simulated evidence, not physical acceptance.

## Reuse app-specific staging transactions

Keep app identity and HUD ownership in Agentic Mouse. The receiver learns `vsCode` from its same-user context lease and adapts Bottom’s vertical angular travel to existing Better Git review requests. Do not fabricate Corsair input, change physical mouse mappings or maintain a second staging algorithm. Green identifies app review; purple identifies file staging; both yield to the scroll chord.

VS Code URI delivery can reorder callbacks. Tag every gesture with a fresh identifier and ordered sequence; buffer gaps before finishing, retire completed identifiers, and cancel on lost focus or a missing heartbeat. Four native Mini cases exercised changes/files in both directions, deliberately delivered finish before a missing heartbeat, checked the exact Git index and verified Undo. The signed Agentic Mouse and Marketplace Better Git installs were verified separately from physical gesture acceptance.

## Reconnect must re-enable idle pickup sensing

Disconnect turns the sensor off while retaining a valid calibration. On reconnect, `sleepGyro` must explicitly restore the 1.6 Hz accelerometer even when `gyroAwake` is already false. Returning early in that state leaves automatic pickup blind until the first button press. Device tests cover readable and fragmented bridges, reconnect, retained bias and the idle sensor rate. The correction was applied through the current UART owner without another reconnect.

## Slow intentional movement and dwell

Keep a short directional-evidence window separate from the radial pointer tolerance. The previous 350 ms recentering erased a steady 0.5 degree/s turn indefinitely. The new bounded scalar window passes that trace at both 35 and 104 Hz while retaining the existing 0.3-degree/s-per-axis drift test. This threshold cannot identify arbitrarily slow movement separately from sensor bias.

Use the existing IMU heartbeat for the moving/resting hint. Quiet heartbeats must not keep resetting the dwell timer: only the moving-to-rest transition starts the rest delay. A missed heartbeat expires rather than suppressing clicks forever. Keep the accepted pointer gains unchanged. The LOW release-jolt buffer was disabled in 1.2.24, then restored with explicit held-only approval in 1.2.26.

Free the old motion callback before allocating replacement filter code. Adding helpers before releasing that body exhausted the physical Puck's memory even though host tests passed. Keep the filter state to five scalar values and use the existing telemetry message. A successful ready marker alone does not prove a complete upload; read back the actual filter and motion callback and inspect fresh error flags.

## A partial live patch must not look ready

A successful final print is not proof that every preceding REPL statement installed: FIFO_FULL
and OUT OF MEMORY can leave the motion callback at its temporary no-op while button watches
still respond. Load the complete compact bridge through the receiver's statement loader instead
of a multi-kilobyte ad-hoc maintenance command. Retain the previous bundle and bridge for recovery.
Validate the callback's expected motion marker and reject a later ready marker after an actual
interpreter failure. Keep orange until validated completion; do not use a five-second timer.

On the 24 October cold-start recovery, the expected runtime identifier was present while
the registered button and motion callback lookups returned no match. Forcing the base runtime
upload over that partial state restored a button callback, but the subsequent motion patch
hit OUT OF MEMORY and an EOF parse error. Runtime identity alone is therefore insufficient
startup health evidence. Inspect actual registered callbacks and retain the earlier
console-recovery path before choosing another full upload.

A later saved-program reload was followed by the Puck becoming unreachable over Bluetooth.
The receiver restart and reload request were logged, but device reboot completion was not
observed. Local scans saw other devices, not this Puck; a second Mac's scan lacked permission
and was not negative radio evidence. The cause of the missing callbacks and later radio loss
was not established; neither proves the repository refactor caused it. Preserve this distinction
and the saved program. A lit LED proves power, not a working radio or ready motion program.

At 208 Hz, test helpers that simulate a duration must derive their sample count from the selected
rate. A hard-coded 104 sample count halves simulated elapsed time and falsely fails the unchanged
300 ms release pause. Retain fixed-rate traces separately to compare outputs at equal times.


## Keep HID limits out of UART movement

The HID mouse fallback needs its byte-sized 127-count cap; the UART text protocol does not.
The accumulator, pump and native parser must agree on the wider bound, or fast sweeps are
silently discarded. Keep exact filter-state equivalence tests below the old cap and separate
wide-travel tests above it, including display clamping and invalid-packet rejection.

Do not call dt/(tau+dt) equivalent to 1-exp(-dt/tau): it changes filter response and can add lag.
Private scalar state, cached lookups and gating an already rate-limited telemetry helper retain
the original equations; changing those equations needs separate validation and delay approval.

## Move expensive pointing math off the interpreter

The 104 Hz chip setting did not imply 104 completed callbacks: the previous live
run delivered 960 callbacks over 41.216 seconds (about 23.3/s). Cached lookups alone
did not resolve the rough physical feel. Native `@RAW` handling therefore keeps
the accepted exponential filter, directional evidence, slack and gains while the
Puck sends calibrated-axis configuration and raw samples. Retain the fallback
filter for other hosts; do not enable raw mode until the receiver is ready.

Keep a single clamped cursor point across all lines in one Bluetooth delivery.
Consecutive CGEvent posts need not be reflected in a fresh cursor query immediately;
re-querying between frames can overwrite travel from the same delivery. Reset that
point at the next delivery so physical mouse movement remains respected.

Ethan reversed the held-only 90 ms experiment again: LOW now defaults to zero
buffer, with a click at release and the existing 300 ms post-click pause intact.
Do not re-enable a movement buffer from an earlier approval.

The statement compactor splits on top-level semicolons, not on closing braces.
Put an explicit semicolon after a conditional block that frees old functions
before a following replacement function literal. Otherwise both remain one REPL
statement: Espruino must allocate the replacement before executing the free,
which can produce OUT OF MEMORY or an EOF parse error. The native upload test
checks that freeing and replacement occupy different generated statements.

Native pointing delivered about 49–51 samples per second in repeated five-second
active windows, versus the prior 23.3/s. Ethan confirmed it felt much smoother.
A brief 208 Hz trial stayed around the same delivered rate; retain 104 Hz rather
than spending power on a higher setting that does not improve actual throughput.
Reset the connection deadline when a new load starts so recovery gets its full
time budget instead of inheriting an almost-expired connection attempt.

## Experimental wrist-roll compensation

Native mouse pointing can opt into `orientationCompensation` in the receiver's
local `feature-flags.json`. Absence or false preserves the original fixed axes.
Refresh the flag outside the raw-motion path; gravity observations reuse the
existing 10 Hz IMU telemetry, without adding packets or a pointer buffer.

For the current mount (shaft along sensor Y, neutral face-up along Z), normalize
gravity's X/Z projection and rotate the bias-corrected angular rates before the
existing filter and gain. This preserves the screen's vertical gain and LOW gain.
Horizontal heading projects onto the shaft-perpendicular axes with a cosine
loss as the tip rises. Correct by length(gravity)/length(projected gravity),
capped at 2x, before the nonlinear speed curve; correcting final pixels leaves
the acceleration curve using the wrong speed. Vertical 1.4x and held 1/3 gains
remain screen-space values applied afterward. The expanded test covers 1,296
roll/elevation/speed/direction/held combinations, nonzero bias, flag-off equivalence,
stationary input, invalid acceleration and the near-vertical fallback. It does
not prove physical acceptance or arbitrary three-dimensional tracking. Retain
the last usable basis during obvious acceleration shocks or when the shaft is
nearly vertical. Pointer, HUD navigation, held card operations, review and chord scrolling
share this basis. UART navigation and scrolling contain cumulative angular coordinates:
transform each new increment, not the entire historical total, or changing wrist angle
rotates old travel and jumps the selection. Undo transport signs and horizontal scroll
boost before projection, then restore those screen-space settings afterward.

## Closing a wand HUD is a session boundary

A hidden panel must not retain navigation, an app-specific mode, a delayed card click or
a held action. Use one complete close path for Middle double-click, pointer takeover,
context loss and navigation timeout. The old timeout dismissed the panel but retained
the receiver session, while the old double-click path entered app-specific mode.
Reject positive context heartbeats after explicit close until a fresh Middle press:
a queued heartbeat is not permission to reopen the HUD. Native tests compile the actual
receiver methods against inert transports and verify complete close, late-input rejection,
delayed-click cancellation and deliberate reopening. The reported extra Codex window
has not been reproduced by those synthetic tests; its exact trigger remains unproven.

## Detect rest at the sleeping sensor rate

The physical resting wand reported about 1.055 g and several milli-g of variation.
The old fixed 0.97–1.03 g gate and 0.004 g anchor tolerance rejected those readings.
Allow the measured sensor bias and compare pickup magnitude with the learned rest
magnitude. Quiet evidence still requires low rotation and a stable anchor.

Use four observations spanning 1.8 seconds for rest confirmation, including at
1.6 Hz. Eighteen observations took over ten seconds in low-power mode. Persist
only the confirmed gravity reference; re-evaluate current state and timestamps
after reconnect. Manual mouse activation must rearm return-to-reference detection.
Learning an idle reference during recording does not itself stop the recording.

## Confirm rest from a window, at any placement angle

The active gyro stream adds accelerometer noise that did not appear at the slow
idle rate: a still device produced isolated changes above the old 0.012 g anchor
threshold and gyro samples above 0.3 degrees per second. Do not reset all quiet
evidence for one such reading. Judge scatter, sustained drift and RMS rotation
over an elapsed-time window. A new desk angle need not match a saved gravity
vector or include a detectable impact. Regression fixtures include actual
stationary active-rate samples. This classification window never buffers pointer
movement. An IMU alone cannot distinguish a perfectly supported hand from a desk.

## Keep pointer-ordering hypotheses separate from physical symptoms

A source-level asynchronous-position race and a synthetic passing regression are
not proof of the cause of a reported stop/restart jump. A persistent posted-point
reconciliation experiment passed its pure tests but Ethan reported worse feel,
so it was reverted. A subsequent live trace showed occasional stale position
reads across closely spaced notifications, but the observed automatic clicks
stayed at the current position. Do not claim those reads caused the reported
symptom, or re-enable that experiment as an accepted fix. Retain the working
receiver until a new physical reproduction supports a narrower change.


## Retain a held scroll through a pause

Once LOW circular scrolling is recognized, pause expiry and straight-motion
heuristics must not return the same held gesture to pointer movement. Forget
stale headings on pause so resuming cannot invent a large turn, but retain the
scroll latch until release or explicit mode cancellation. Native and simulation
regressions cover the pause, long straight motion, release and suppressed endpoint
click. Pin wheel-event locations for both circle and chord gestures to their
captured target. Physical feel remains a separate acceptance check.

Bottom double-tap recentering is recognized only on a short second release;
a held second press remains the existing drag. Recenter the pointer on the main
display without changing sensor calibration, and reset dwell evidence so the
warp cannot cause an automatic click.


## Pace code uploads after the GATT acknowledgement

A GATT write acknowledgement does not mean Espruino has parsed the received
JavaScript. The device reported FIFO_FULL during a bridge upload, followed by
undefined local variables in partially received functions. The receive stream also carried XOFF/XON control bytes. Honor XOFF by pausing
queued writes until XON; a fixed delay alone is insufficient while a function
is parsed. Pace write chunks by 10 ms while the receiver is not ready. Retain immediate dispatch after it
is ready; this delay applies to installation, not pointer samples or gestures.
Recover through the existing Bluetooth owner and preserve a successful sensor
zero. Source tests cannot reproduce the device's UART input capacity.

Distinguish receiver replacement from a complete saved-device update when
reporting installation time. The maintenance sender uses acknowledged
writes and additional pacing, so a whole saved module takes much longer than a
Mac app swap. Prepare builds and verification inputs before stopping the receiver;
do not rewrite device code for receiver-only changes. Removing pacing or increasing
payloads is an unverified transport change, not a free speedup: preserve flow control,
complete saved code, calibration and readback verification. Measure the interrupted
interval separately from build/test time.

The receiver and saved-program console now share `WandUART` packet sizing.
Bound packets by both CoreBluetooth write limits and the Puck.js 2v27 UART's
50-byte value capacity (MTU 53 minus three bytes). The acknowledged limit alone
can report 512 bytes because it includes long writes; it does not establish
that the UART supports a 512-byte value. Keep acknowledged writes, XOFF/XON,
and the existing installation pacing. On the installed receiver, the negotiated
single-packet limit was 50 bytes and a 1,024-byte read-only challenge returned
the expected length and CRC32. All four saved program checksums were unchanged.
This verifies packet integrity on that connection, not full-install time savings.


## First-flick scrolling is an explicit option

Classify the shared, rotation-corrected angular rates, before pointer sensitivity or pixel rounding.
A sharp upward cue with enough angular travel arms one slow downward return; the return posts
positive native wheel lines (scroll up). Do not wait for repeated cycles. While capturing the
gesture, keep the pointer at the original target and suppress the HIGH dwell click. Cancel on
button input, HUD entry, pointer exit, option-off, sideways movement or an excessive return speed.
This is a gesture classifier, not a movement buffer; ordinary pointing remains unchanged with
it off. A single brief spike or slow pointing alone must not start scrolling.

The Options menu and file refresh must share one flag store and preserve unrelated keys.
Recording uses steady red only when no higher-priority mode is active. Mouse mode stays blue.
Clear a legacy recording blink timer when replacing the bridge; do not recreate it.


## Control V2 preserves short taps and separates explicit dragging

Control versions are distinct from hardware prototypes. V1 retains the prior exact source tag
and local installed snapshot; V2 changes Bottom holds while keeping its short taps. The
existing 220 ms tap/hold cutoff separates these paths. Never let the firmware's legacy hold
click or drag reports leak into the native V2 path. A raw zero-button frame between release
and the queued firmware click must not clear suppression; wait for that click's down/up.

The original V2 used Accessibility to choose between scroll and native drag. Ethan
replaced that behavior on 19 October: a plain hold must always scroll, including over
text or controls that do not expose a scroll area. Remove the hit-test fallback;
its negative result could turn intended scrolling into unwanted text selection.
Capture only the pointer position for wheel delivery and keep it fixed until release.

The existing double-tap recognizer identifies a second press within 300 ms. A second
press held beyond the existing 220 ms cutoff selects native dragging; a short second
release still recentres. Keep that intent separate from the text or window below the
pointer. Physical-up reconciliation and the telemetry watchdog must release either
path. Native handler tests cover a plain hold, a tap-then-hold drag, release, and a
later plain hold returning to scroll. No new pointer buffering is involved.


Control V2 hold scrolling uses positive angular Y for native wheel lines, so page content
follows the wand like touch dragging. Keep this sign local to V2; V1, wheel chords and
physical-mouse scroll settings retain their existing direction.


## End held input from physical state, not only its release edge

The V2 host previously depended on one `@BOTTOM 0` edge and put its teardown behind
current app/chord conditions. A missed edge could leave host-held scrolling or dragging
active even when raw samples reported the physical button up. End a hold unconditionally
on its release edge, and reconcile against physical bits in raw motion and the existing
IMU heartbeat. Discard a recovered release sample before movement and clear the target.
Renew a held-input lease only from actual button samples; if they disappear, release the
native drag and stop scrolling. Late telemetry alone must not start the hold again.
Tests drop the explicit release and exercise the actual raw handler, plus native drag
teardown and lease expiry. This proves the failure path, not the original physical cause.


## Bottom double tap is a global pointer escape

Recognise physical Bottom double taps before app-specific, HUD, scrolling or native-button
gates. Mode cleanup between the two taps must not erase the recogniser. A short second
release closes the full HUD and review session, cancels scrolling and native drags, clears
held pointer state, centres on the main display and explicitly enables mouse follow on
both host and device. Discard queued old click reports until the next physical Bottom
press. Keep long second presses as holds. Connection resets still clear the recogniser.


## Continue vertical scrolling with either circle direction

Control V2 recognises a bend in rotation-corrected angular movement after a vertical
start. Map the first U-turn winding to the meaningful starting vertical direction.
Later consistent opposite winding reverses scrolling without releasing; choosing the
initial U-turn side alone must not reverse it. As soon as the initial direction is known,
integrate two-axis angular distance with that sign before and after recognition,
so sideways arcs scroll and the returning half of a loop does not reverse the page.
A pause retains continuation only for the same physical hold. Release, mode cancellation
and lost button telemetry clear it through the existing held-input lifecycle.
Use angular rates before pointer sensitivity, ignore still-hand noise and retain the
captured wheel target. Native traces cover both starts and windings, uneven speed,
sideways arcs, pauses, release and deliberate winding reversals. Physical feel remains unverified.

For winding changes, ignore tangent cusps and require at least three opposite heading
segments accumulating 30 degrees. Matching-direction segments clear the reversal
evidence; stale evidence expires. This is shape evidence, not a pointer or wheel buffer.
Tests cover repeated reversals, both initial sides and vertical directions, uneven
speed, oval shapes and alternating wobbles.

A flat-bottomed or paused U reproduced a wrong-way wheel event before full circle
recognition: the candidate path still used signed vertical movement. Never pass that
returning-leg sign through after acquiring the starting direction. The same arc-length
gain now spans candidate and confirmed states; constant-speed bins verify no gain step.
The old implementation fails the paused/flat U regression, and the corrected one passes.


## Finish page scrolling in mouse follow

A physical release ending a qualified scroll hold or the two-button page-scroll chord
explicitly enables mouse follow on both host and device. Keep the current pointer
position; do not reuse the global recenter action. Reset dwell evidence and clear the
legacy release pause so returning to pointing cannot immediately click.
Short taps, native drag releases and watchdog cancellation are different exits. They
must not acquire this activation just because they share a cleanup function. Pass the
resume intent explicitly on physical release; a lost-telemetry timeout only stops input.
Native lifecycle and device-to-simulator tests cover initially-on and initially-off states.

## Reuse review sessions from wand-only home cards

Keep the two extra review cards out of physical mouse cell enumeration and decoding. Render and navigate the same extended middle row only when VS Code is frontmost. The HUD publishes the selected held review mode; the receiver retains ownership of angular conversion, shared circular continuation and ordered Better Git requests. A physical Middle release finishes immediately; hidden HUD, stale navigation or lost app context cancels. Do not introduce another hold delay after Middle is already qualified. One seven-degree step reuses one review ratchet.

## Automatic table rest can stop active dictation

The native receiver previously sent a synthetic Top press after a quiet table-rest interval. Receiver traces proved AUTO_RECORDING_STOP_REQUEST immediately preceded recording stopping while Agent Flow retained the same PID. Do not diagnose that as an app restart. Rest detection now owns pointer power only and ignores samples while the explicit HUD session is open; intentional Top input remains the speech route. Do not use an idle gap between dictated messages as permission for an installation.


## UART source echo is not a runtime response

A cancelled partial REPL command can restore echo. Searching an echoed handshake for
`WAND_NEEDS_CONFIG` triggered an unnecessary full upload and exhausted device memory.
Reapply quiet input after clearing the command, match standalone response markers, and
reject a ready marker after an actual upload error. Tests execute the receiver's actual
marker handler against echoed source, duplicate markers and a failed load. Keep base
runtime failures separate from bridge failures, and preserve calibration when reusing
an unchanged runtime. A small verified light-function replacement can avoid reloading
the entire bridge during a receiver update.

## Review tap identity and visible selection

Each activation needs a new transport identity after a completed navigation gesture.
Reusing navigation's completed ID made the HUD deduplicate a real selection tap. Test
the actual transport method, not a stand-in generator. Keep selected Review and Stage
cards bright and retain their non-activating badge when the main HUD is visible or
hidden. Anchor that badge above the recorder's actual floating window when available;
exclude the normal Agent Flow Dashboard from placement and leave room when hidden.
Rendered SwiftUI checks do not establish physical wand acceptance.


## Independent pointer, review and speech lanes

Review changes is Ethan's “eyes mode”; Stage files is his “bang mode” / “!” whole-file selection. Keep those searchable names beside the adapter, not as a new implementation of Better Git. Review selection hides the main HUD while preserving the selected-mode heartbeat. Circle input is separate from Bottom's scroll recognizer: screen-clockwise produces next ratchets, anticlockwise previous, only with VS Code frontmost and Bottom released. Idle selected sessions send existing keepalive packets rather than silently expiring after a pause. Middle exits and finishes the existing Better Git selection; Bottom/recenter and speech do not clear it. Missing context or app focus stops review input.

Developer patches must queue complete statements individually with quiet-console prefixes and installation pacing. One unpaced multiline UART command can lose parser bytes even when a later ready marker prints. Verify both the registered button callback and the sensor callback after a patch; a matching source hash alone is insufficient proof of intact callbacks.

## Review selection needs explicit finish classification

Middle used to finish the Better Git selection on its first button-down, so a double click could not own the finish action. The receiver now keeps the existing transaction open while classifying that Middle gesture: one click cancels and exits; a double click sends the existing finish request, stages the set and exits. Pause only review navigation during this classification; Bottom pointing and Top dictation are independent. Clear the pending button state and review stream on reconnect so a stale release cannot finish a later selection.

A published or installed extension version is not proof of live activation. The real VS Code Running Extensions view showed Better Git 1.2.129 while 1.2.130 was installed, explaining the missing Eyes indicator. Check the running version after the supported update action. The wand reuses Better Git's selection, hunk navigation and exact Undo; its own input adapter must permit a new collection direction after backtracking to a single endpoint.

Seven final native Mini tests passed together, along with 156 non-GUI Better Git tests and 70 wand checks. Better Git 1.2.131 passed its Marketplace publisher/public Gallery/archive verification and was installed from Gallery. The Extensions view’s Restart Extensions action activated 1.2.131, confirmed in Running Extensions and the new activation log; a prior Developer: Restart Extension Host had retained the older selected version. Receiver 1.2.61 reconnected with the existing bridge unchanged. Wait for the authoritative Agent Flow idle acknowledgement before either restart; Agent Flow itself stayed running. Physical gesture acceptance remains separate.

## Committing a set keeps its selected review mode

Middle long-press stages through the existing Better Git finish request, then arms a
fresh transaction in the same selected mode. Keep the button latch through release,
even after the timer fires, so held movement cannot change either working set. A short
Middle tap cancels and exits without staging. The badge says `(hold to commit set)`.
A delayed timer is handled by the same once-only classifier on release. Receiver tests
cover frozen input, one finish, no held-motion replay and cancellation.

A quick mostly-vertical nudge after rest produces one next/previous ratchet when it
settles for 120 ms. Circle recognition takes precedence, so its opening arc never
becomes an extra nudge. Circle pauses reset that path before a new nudge; holding
Middle resets and suppresses both through the same navigation gate. This gesture
classification does not buffer pointer motion. Tests cover both directions, repeated
rest, noise, diagonals and a nudge after circling.

## App-specific pages retain their navigation owner

The app-mode context callback formerly sent another `navigate` command after entry
had already resumed navigation. Its new identity competed with the live navigation
hold, so Agentic Mouse correctly failed closed; the receiver then logged `context
ended` and dismissed the new submenu. The callback now updates context only. Keep the
entry/release path as the one owner of navigation startup, as for the other submenus.
An actual-callback regression test checks the unchanged navigation-command count.

## Horizontal and vertical circle continuation share one recognizer

The first deliberate Bottom-held stroke selects the dominant screen axis and direction. Keep that axis fixed until release; both axes then share arc-length gain, first-U direction retention and confirmed winding reversal. Accumulate acquisition travel once, and send wheel steps only on the chosen native wheel axis. Transposing the input trajectory must produce identical step counts, including pauses, reversal and stop-on-release. Tests also run actual raw receiver input through the native axis router.

## Micro circles without changing pointer gain

The review router discarded each sub-0.04-degree NAV delta, and its circle detector
dropped sub-0.015-degree segments instead of accumulating them. Preserve those
small increments until they form a heading sample; opposite jitter cancels. Review
ratchets retain the seven-degree distance scale for normal circles, with a bounded
turn contribution for tiny loops. Require travel on both axes and reject tiny local
curvature so a preceding real circle cannot amplify stationary wobble.

Held V2 scrolling keeps its quiet-rate guard and line gain while reducing the
heading segment, acquisition travel and minimum geometric extent. Synthetic tests
cover 0.15-degree review loops, 0.1-degree held loops, both directions, normal-size
ratchet equivalence, quantised input, straight creep and post-circle jitter. These
are input traces, not a measurement of the smallest reliable physical hand motion.
The device calibration, pointer filter, gains and motion-delay settings stay unchanged.

## Small review flicks follow their first lobe

Testing only the endpoint displacement rejected short up/down flicks that returned
towards the starting position. The review adapter now remembers the first qualified
vertical lobe, with a 0.3-degree threshold instead of 1.5 degrees. It still waits for
the existing 120 ms quiet endpoint, emits one step, then resets so the next flick
can go either way. Track maximum horizontal excursion to reject diagonal motion.
An actual circle ratchet suppresses the flick fallback; a weak curved candidate
which never emitted a circle step must not swallow an otherwise vertical flick.
Tests reproduce missed return strokes before the fix and exercise alternating
flick directions, curved flicks, circles, noise and the existing review lifecycle.
These are synthetic gesture checks; physical feel still needs acceptance.

## Keep the nod/shake review option independent

The optional review classifier accepts an outward-and-return motion on one screen
axis: either initial vertical direction means next, either horizontal direction
means previous. It preserves the selected option across gesture resets and checks
repeated gestures, slow input, noise, diagonals and circles separately. Its default
is false; installation must not change the user's existing feature-flags file.
Only review navigation uses this classifier. It does not alter mouse, HUD or speech.
The existing firmware navigation noise gate still applies; synthetic slow input
tests do not establish arbitrary slow physical-motion recognition.

## Review nods and shakes count each corner

The optional axis mode no longer waits for the movement to return mostly to its
starting point. After at least 0.3 degrees of travel, a confirmed 0.06-degree
reversal emits one step and starts tracking the opposite stroke. Continuing a
nod or shake therefore counts every corner rather than waiting for a neutral
reset. Tiny reversals do not repeat steps, and lateral movement around a rounded
turn rejects a circle. Quiet periods reset acquisition; the four-second bound
applies only before an axis is acquired, not to continuous review. Tests cover
long slow runs, both axes and starting directions, early reversal, noise and
circle rejection. Physical comfort remains a separate check.

## Tutorial freshness includes the animation

Narration text and control fingerprints are not enough to validate a video: a change to tap
timing can leave the same words while teaching a different gesture. Check the storyboard hash
as well as final media hashes. Derive scene timing from measured audio, but use short real-time
offsets for button patterns such as tap-then-hold.

## A running receiver may be outside its LaunchAgent

Restarting a LaunchAgent does not terminate a manually launched process holding the singleton
lock. Inspect the exact running receiver and launchd state. If the authorised restart needs to
replace an outside owner, recheck Agent Flow idle and terminate only that verified process;
then verify the new connected receiver and unchanged independent app processes.

## Review loops include sharp diamond and square corners

Ethan returned to clockwise-next and anticlockwise-previous, with the nod/shake
experiment disabled. The default review router no longer adds straight up/down
flick steps after a pause. A small polygon can place all its heading change in
one short sample: treating only that sample length as its turn radius rejected
valid diamond corners. Use the preceding straight edge as bounded supporting
travel for a sharp corner, while keeping the existing local guard for smooth
noise. Quantised circles, diamond loops in both directions and stationary noise
after real movement are separate regression cases. These synthetic traces do not
establish physical acceptance or prove the original asymmetric double-step cause.

## Review steps are quarter-turns, not travel distance

Ethan's north-to-east, east-to-north and north-to-west examples specify one step
per rough quarter-turn. The older review detector still accumulated path length
with a seven-degree quota, so radius affected the number of jumps. Default review
now accumulates signed heading change, with a 90-degree quota and 20-degree
endpoint tolerance. The first partial turn can qualify without a complete loop;
subsequent continuous quarter-turns retain the angular remainder. A meaningful
reverse clears the previous direction's remainder; a straight about-face resets
acquisition instead of inventing a clockwise/anticlockwise step.

Retain the independent geometry/noise guards, prevent unqualified motion from
banking a backlog, and count at most one step per report. Verify exact counts,
not just nonzero output: smooth and rough north/east/west arcs, subdivided sharp
corners, immediate reversal, multiple radii/speeds, four steps per loop, and
post-motion jitter are all covered. The nod/shake experiment remains available
but disabled. These are synthetic input checks; physical acceptance is separate.

## Ordinary pointer clicks are not the wand's double-tap gesture

Mouse events created with a nil source can inherit current modifier flags. The
receiver also used nearby click timing to grow the OS click count, even though
Bottom's double-tap is already consumed as a recenter gesture by the wand router.
Emit ordinary pointer button down/up as explicit modifier-free single clicks.
This applies to direct clicks, dwell clicks and native drag endpoints; it does not
change Middle's controls or the device's double-tap classification. Tests construct
the actual native events without posting input and verify type, button, flags,
position and repeated single-click count. The intermittent Codex new-window
symptom stopped before this change; its exact triggering state was not captured,
so do not describe either possible path as a confirmed physical root cause.

On the touch wand, the pad owns centring. With Screenshot triple-click off,
the third physical mouse click on the same spot carries native click count 3
on both edges. Keep the immediate second press at count 1 for character-level
selection drags. A contextual tap sends down and up together on release, so
use physical timestamps for grouping. Counting all posted events would also
group dwell clicks, screenshot drags and releases after lost input. The
virtual Sense test covers the physical sequence and the event test checks
what AppKit receives without posting any input.


## Desk sleep reuses confirmed rest, without closing the HUD

The original Receiver requested LED-off sleep after 60 seconds of fresh,
continuously parked observations. This looked like sleep after a short break
even though the radio stayed on. Receiver 351 gave both sleep states one
five-minute deadline. Receiver 364 extends this to ten minutes while connected.
Keep the board’s independent offline timer at five minutes. Parking the pointer
and letting the gyro rest happen earlier. Defer radio shutdown while recording,
in the HUD, during review or during an update. Ending recording does not restart
the timer. Log the connected deadline with the rest event so a newer monitor
does not apply a new deadline to an old recording.

In connected desk sleep, gyro and HUD-report timer stop; 1.6 Hz accelerometer pickup sensing
continues. Pickup or a physical grip switch clears sleep, restoring the current
mode's light and the HUD report timer without resetting its angular origin.
Recording, explicit HUD visibility and selected review state are not sleep-owned.
The native HUD watchdog must tolerate suspended NAV heartbeats during desk sleep.
A telemetry gap restarts the pre-sleep interval rather than proving desk rest.

A fixed 2.15-second rest window had a blind band: at 0.56-second sample intervals,
four samples span only 1.68 seconds and the fifth loses the oldest sample before
reaching the required 1.8-second span. Keep the shortest window that actually spans
1.8 seconds with at least four samples. Native regression cases cover 0.1–0.9-second
intervals, and the installed receiver confirmed desk rest after this correction.

## Review corner diagnosis needs point history

The old classifier accumulated packet headings with tolerance boosts. Noisy isolated
synthetic quarters could disappear even when the noiseless version passed. The new
spatial detector measures coherent strokes and turning, distinguishes straight
about-faces from curved reversals, and retains learned noise across gesture resets.
Keep reversible quarter, rough square/diamond, sparse/slow and device-model tests.
Very small paths near the noise floor can still miss; synthetic success is not
physical acceptance or a measured precision claim.

Review traces are opt-in, local and bounded. Capture delivered NAV points before and
after orientation correction, eligibility, decisions and queued requests; replay
with the canonical Swift implementation. Queuing a Better Git command does not
prove it executed. Live enabling, learned noise and rotated prefixes limit exact
replay comparisons. Never publish private captures or treat synthetic traces as the
user's recorded motion. See diagnostics/README.md for capture and replay controls.

## Held scroll continuation needs fresh button ownership

Control V3 owns wheel velocity in a separate pure controller; the old V2 circle
recognizer remains available but is never called for V3. Capture a deliberate
straight stroke's speed before deceleration, retain it while the hand rests,
and replace it after a new coherent stroke, including an opposite direction.
Synthetic minimum-jerk strokes reproduced early-speed capture, tremor relatching,
recoil reversal and cross-axis leakage in the first controller. Measure a coherent
stroke, retain its peak averaged rate through deceleration, reject small recent
recoil and snap near-cardinal strokes to their axis. Use device intervals for rate
measurement and receiver time for transport gaps. The wheel-only rate average has
a 40 ms time constant; it does not buffer pointer movement.
A bounded wheel timer emits at the captured pointer anchor and cannot replay a
large delayed backlog. The existing physical-up reconciliation and button-sample
lease own cancellation; timer activity must never renew that lease. Native tests
exercise all directions, diagonals, reversal, quiet hands, release and telemetry
loss, including the actual receiver timer. This is synthetic verification, not
physical acceptance. Preserve explicitly labelled V2 tutorials against their
immutable control snapshot instead of claiming their footage demonstrates V3.

## A held HUD action owns pointer movement temporarily

Mouse follow and Middle's HUD navigation are independent, but the held card action
must not also move the system pointer. Ethan's "switch app button" is Middle
operating the selected Switch App card. Gate the common native pointer-posting
method for HUD entry holds and existing-card presses, including the period before
the hold qualifies. Keep angular navigation and card press/release delivery intact.
Return the unchanged pointer position rather than retaining movement for release.
An open, unheld HUD and independent review commit holds retain ordinary pointing;
cancellation clears the existing ownership flags. Native tests execute the real
handlers with inert mouse events, covering held sweeps, both horizontal directions,
release, context cancellation and review independence. Physical feel remains a
separate user check; the regression adds no pointer buffer or intentional delay.

## A recording pause preserves the mouse lane

Ethan's “stops moving the mouse ... afterwards it continues” means suppressing
pointer delivery during Agent Flow recording, not toggling its latched follow
state. Reuse the existing recording observer. Drop queued movement, reset the
motion filter and rebase the delivery point on both recording edges; never replay
speech-time travel on resume. Disable HIGH dwell scheduling and its timer callback
while recording so suppressed movement cannot create automatic clicks. The actual
receiver callback and event emitter are exercised with inert transports, including
prior-follow on/off and the existing held HUD guard. This does not prove physical
recording acceptance.


## Recording pause is a state change, not a permanent filter

Ethan wants recording to switch mouse follow off once, then allow explicit Bottom input
to turn it back on while dictation continues. A recording-state guard in the shared
movement emitter prevented that manual override. Use a separate pause state, clear it
on manual Bottom input, and keep the recording observer responsible only for its
one-time transition. Remember the prior follow state only until manual input overrides
it. Automatic desk pickup must not defeat that recording pause. Native inert tests
exercise start, manual override, explicit off, end restoration and queued-motion reset.

## Radial drawing and selection share a layout

The wand wheel uses one centre/ring ordering for navigation and drawing. Keep
angular and centre-return hysteresis in the navigator; do not overlay a radial
picture on the old grid hit map. Cache label geometry and measured typography
per layout/title set, not on every pointer update. Inspect crowded and odd-count
wheels as well as the default layout.

Keep the focus outline as one animatable shape across the centre and ring, rather
than changing view identity and fading it. Test very small steps at both ends of
the morph as well as coarse intermediate frames: a full inward pull just below
the ring endpoint produced a visible 14-point jump. Ease the pull itself with
the morph. For readable radial labels, measure whole lines against the wedge at
each height and cache the resulting plan; rectangular fitting alone made long
labels shrink the whole wheel. Keep a cold-plan timing check alongside renders.

## Contextual holds must settle before input

A Bottom hold starts an off-thread, bounded Accessibility hit test. Only a
positive draggable target may select native drag before the existing hold
decision. Unknown or late results settle on scrolling; a token invalidates
results after release or a newer gesture. Preserve explicit tap-then-hold drag.
Inert receiver tests cover scroll targets, drag targets, unknown targets, delayed
answers and release. Synthetic success does not establish feel on every app.

## Rest must remember the user's mouse choice

A pickup event must not unconditionally turn mouse follow on. Remember follow
at confirmed rest, clear that remembered choice on explicit Bottom input, and
let the recording-start pause take precedence. If recording ends while the wand
is still resting, defer restoration until pickup. Keep HUD and recording state
out of rest ownership. Native tests cover prior ON/OFF and intervening choices.

## A visible HUD owns its placement until it closes

The wand presenters previously polled Agent Flow window bounds every 250 ms and moved their panels whenever those bounds changed. Startup/transient recorder windows could therefore move an active target. Capture recorder clearance once per visible HUD lifetime, share the placement helper with the review indicator, and refresh on reopening or display reconfiguration. This is a visual anchoring policy; it adds no pointer buffering. Synthetic regressions cover large/compact/disappearing recorder frames while an anchor remains active. A live Agent Flow start was not forced during ongoing dictation.

## Tilt only where it earns readable space

A wedge-aligned title should remain upright and use a gentle exact card angle.
Prefer flat text when the tilted result is not both 1.5 pt and 10% larger; tall
slanted paragraphs remain flat. Measure each final rotated text box against the
actual wedge and keep the normal physical-mouse grid untouched. Cache the final
plan so pointer-focus updates do not redo the typography search.

## Component source and published assets have separate roots

The monorepo keeps Wand source under `magic-wand/` and the published site under root `docs/`. Use `scripts/paths.py` for those roots; resolve tutorial source records against the component and rendered `docs/` records against the repository. Run root `npm run check` to include all components and the repository-wide privacy scan. Moving files must leave device/receiver bytes and rendered media unchanged.

Private output guards must cover the repository root, not just the component root. The replay report path check resolves paths before writing and permits only external locations or the explicitly ignored root/component `work/` folders; its regression test includes another component and the published site.

Component checks are narrower than the monorepo gate: the root check command runs repository-wide privacy scanning before all components. Setup docs and error hints must name the working directory explicitly after source moves. Shared privacy scanning prunes dependency and generated-build directories; component syntax checks examine owned source rather than installed Python packages.

## Automatic calibration and deeper standby (2026-10-24)

The base connection callback clears its calibration while starting a new measurement. A known runtime or ready marker alone therefore does not establish usable motion after reconnection. The receiver now stores validated calibration offsets per physical device and conditionally restores them after its normal ready handshake. Never publish those private per-device records. Corrupt, mismatched or out-of-range records are rejected.

Deep standby is a small separately loaded power policy so it does not replace the working base program or motion bridge. After five minutes of confirmed rest, the receiver requests radio/sensor/light shutdown only when no button, scroll, recording or explicit HUD/review is active. Retained GPIO watches wake advertising on any custom grip press. The first press wakes the device while disconnected; it must not emit a speech or pointer action. A reconnect restores the recorded pointer choice and calibration. Ordinary disconnected indication goes dark after one minute.

The installed policy loaded successfully alongside the existing bridge, with calibration intact. Synthetic checks covered all three wake buttons, radio/sensor/light shutdown, retained offsets, duplicate loading and disconnected timeout. A subsequent receiver stop/start retained the accepted offsets and resumed real movement reports. Physical five-minute sleep and button wake remain unverified. Do not describe reference power figures as measured battery life.

An in-source version guard does not make retransmission safe: the Puck still parses the entire incoming body before skipping it, and a warm runtime can have much less free RAM. A second full power-policy transmission exhausted memory. Check the version and callable entry point with a short, separate command first; request the full policy only when it is absent. Receiver 1.2.82 passed this real reconnect path with the existing policy reused and no reload error. The regression test exercises both installed and missing-policy responses.

## Complete saved startup (2026-10-24)

The previous device had a compressed interpreter snapshot and two old boot images consuming nearly all its storage. Its current base image matched the generated source, but the bridge and power additions only lived in RAM. After backing up every saved byte, the checked installation removed the old snapshot and obsolete image in a reset interpreter, kept the verified base, and wrote the complete bridge, power policy and self-contained startup. A final compaction happened before loading flash-backed functions. The immutable code is packed before the writable calibration record so routine calibration replacement does not move running code.

Every saved payload was checked by length and checksum. A clean saved-program boot was inspected before the receiver was started: the full image marker, current bridge, power policy and valid calibration were already present. Receiver 1.2.83 then connected without uploading a runtime or bridge. This verifies the saved startup path; it does not claim a repeated physical battery removal or measured battery life.

The HID module is included in the saved startup, so no old interpreter snapshot or online module fetch is required. The build uses pinned Terser with compression and name mangling disabled; ASCII output preserves the byte offsets used by Storage writes. The complete payload and its manifest are reproducible from the readable sources, not maintained as another source copy.

## Passive Switch App navigation has no held-input timeout

Ethan calls the armed Switch App outline “dotted”. Unheld movement may navigate
away from it without operating an action; a later Middle hold still operates
the armed app switcher. This passive session must not inherit either end’s
held-input watchdog, because a quiet pause or desk sleep is not dismissal.
Bottom-held scrolling or dragging parks passive navigation; restarting from
a fresh origin avoids replaying that movement into the HUD. The native and
receiver regressions cover pauses, the next real hold and Bottom isolation.
Installation and physical acceptance are tracked separately from source tests.

## Local task ledgers are not public source

Per-chat outstanding-item ledgers live in the Git-ignored root `.outstanding-items/`
directory and may contain private workspace references. The repository privacy scanner
excludes only that root directory; equally named folders inside components remain scanned.
A synthetic boundary test verifies both cases, and the ledgers must never be staged.

## Switch App uses the shared HIGH mouse calculation

Held Switch App used unscaled angular travel while the pointer used speed-adaptive
sensitivity. The receiver now exposes unrounded HIGH output from the same sample,
before Bottom's LOW multiplier. A cumulative optional mouseX field is consumed only
by the native held Switch App branch. Existing angular navigation and other wheels
remain independent; legacy packets still work. The native tracker rebases when the
metric changes, preventing a discontinuity from becoming an app switch.

HUD-only motion must still produce raw samples when mouse follow is off. A dedicated
flag lets the receiver calculate shared sensitivity and then return before posting
any pointer event. Tests exercise both that boundary and unchanged normal/LOW math.

During full saved-program maintenance, stop the live handlers before verification:
an existing handler error can otherwise abort a readback. Use the built-in CRC32
checked against the host implementation rather than a long interpreted hash loop.
Wait for the receiver process to exit after launchctl acknowledges its removal.
Saved startup, bridge and power files are verified before restarting the receiver.

## Printed wand slicing: model geometry is not a print verdict

The first loop-wand meshes pass solid, collision and joint checks, but Bambu Studio 2.8.2 still
flags pin floating regions and rail/socket cantilevers. Inspect the real slice and enable
removable support where needed; the face-angle summary alone does not establish a support-free
print. Test the mating coupons before claiming printed fit.

Bambu CLI profiles must be fully resolved rather than raw bundled files with `inherits`.
Resolve `include` templates too: the A1 mini's startup, shutdown, layer-change,
timelapse and filament-change commands are separate included profiles. Omitting
them left a generic 205 C startup in an archive whose PETG metadata said 255 C,
with no executable command to raise it. The R19 physical attempt was stopped
after malformed first-layer deposits; that observation does not isolate every
contributor to the failed layer. `project19.py` now resolves those templates and
rejects a sliced archive unless the official machine macros match, the actual
first-object temperature and final unconditional waits match the material/plate, later object
temperatures remain correct, and the end sequence switches both heaters off.
The regression reproduces the misleading-metadata case independently of a real
printer, including an early or AMS-only 255 C wait followed by a final 205 C wait
and a non-waiting 255 C target. Digital acceptance still does not establish physical adhesion or fit.
Self-improved — 2026-11-09; evidence: the R19 builder, command audit and
`carbon-rod-holders-r19-lightweight/test_project19.py` regression.
When packaging a local 3MF with altered process values, register those keys in the process
slot of `different_settings_to_system`. Otherwise Studio can load the named system preset
and discard the values even though the original CLI slice used them. Verify by opening and
saving through Studio, then reading back the actual settings. This caught supports changing
from enabled to disabled; the corrected round trip retained supports and the brim.
The same override registration applies to infill: a CLI slice stored 20%, but Studio
resolved the named Extra Draft base preset to 15% on opening. Register layer height,
walls and infill alongside support/brim values, compare the saved Studio copy with
the prepared configuration, and keep the generator's required-key check.
Check the actual CLI-exported sliced archive as well as the layout: export can
discard that registration after the layout was correct. Restore registered keys
without changing the sliced values, bind the resulting archive hash, and keep
CLI reopening distinct from a real Studio open/save check.


## A released Bottom must not leave an orphaned native drag

The V2/V3 receiver handled physical-up recovery only while its held-scroll state
was active. After teardown, a stray legacy button-down packet could reach the
ordinary pointer router, leave the native left button down, and evade later
physical-up recovery. The native handler regression reproduces that state; it
is not proof that it caused a particular user-reported incident.

In V2/V3, the native hold owns dragging; late firmware button-down frames cannot
start it. Physical-up recovery releases a native left button even after the hold
was cleared, and ending a hold clears its dragging flag. Keep short-tap mode
changes, explicit tap-then-hold dragging, contextual target selection, and Middle
HUD/Top speech independent. Native regressions exercise missing releases, late
packets, repeat teardown and later holds; real-device acceptance is separate.


## Screenshot selection is an explicit drag target

The receiver receives the native screenshot-active state but previously routed
Bottom through the ordinary contextual scroll/drag probe. A screenshot overlay
is not an ordinary scroll target. While screenshot selection is active, Bottom
parks the HUD, skips that probe and posts native left-down immediately; raw
motion draws the rectangle and physical release posts left-up. Normal holds
retain their existing classification cutoff. The native contextual-hold test
failed before this change and passes afterward; actual capture still needs a
physical check.


## Cancel the device button before clearing its drag state

The motion bridge's `setMouseFollow` replacement cleared the `dragging` flag
without queuing a button-up. After a mode or recording change, the later physical
release no longer entered the drag branch and `sentButtons` could remain one.
Emit the up before clearing the gesture. Tests exercise both follow values with
readable and statement-split saved bridges and verify later frames stay released.
V1 also releases orphaned native downs on a physical-up sample after its release
edge, while leaving a real held drag alone during switch debounce.

Receiver battery reads use existing built-in APIs through the existing BLE owner;
they do not require a second connection or a volatile firmware helper. Preserve
sample age and describe the Puck's CR2032 estimate separately from runtime.


## Wand input in the printed-model viewer

The receiver classifies a browser web area as scrolling, so a plain Bottom hold
reaches the 3D preview as wheel events. Mapping every wheel event to camera
distance made intended model manipulation zoom instead. The viewer now uses
one Turn/Move/Zoom controller for drag, wheel and keyboard input, with Turn as
the default and deliberate zoom controls. Only the canvas captures scrolling.
A normal hold still scrolls. For a held third click, the viewer needs left
button down before the user moves. Waiting for the first motion can outlast
the viewer’s click window. Preview the existing native click sequence at the
press and verify both the directly hit canvas and the exact assembly page in
the existing hold probe. A neighbouring control or another page keeps its
normal behaviour. Release, cancellation or a late answer cannot start a drag.

A macOS WebKit check on R144 exposed the canvas as an image inside a group
and web area. The same target resolved to scroll on a first hold and drag on
a third press. A nearby button stayed a scroll target. The native hold test
checks movement and the matching release without sending system input.
These checks do not establish physical Wand feel.

Reset framing uses the actual model bounds and viewport aspect ratio; a fixed
distance clipped the long shafts in a tall Codex panel. Tests project all box
corners in wide and narrow viewports, and browser checks cover both XIAO handles,
legacy Puck models, modes, joint controls and a narrow layout. Physical wand
comfort and multitouch remain separate from those browser checks.


## Native movement needs relative distance as well as position

The receiver created mouse-move and drag events with an absolute destination
but left their delta fields at zero. A passive session event tap observed
153 receiver movement events with zero deltas while physical-mouse movement
reported nonzero deltas. Preserve both the destination and the actual clamped
movement in mouseEventDeltaX and mouseEventDeltaY. The native constructor test
checks move, left/right drag, display-edge movement and no movement. Live
notification dismissal still requires a physical check.

A notification banner is a native drag target inside a scroll container. Its
Accessibility subrole must take precedence over that ancestor when choosing
Bottom hold behaviour. Send ordinary mouse events; do not turn a drag into a
separate Close action. Explicit tap-then-hold and screenshot selection retain
their existing paths.


## Manual power chord and sleep warning (2026-10-24)

The all-three-grip power chord is consumed before the actual registered Bottom,
Middle and Top handlers. Latch it until every button is released. Any single grip button
wakes either manual or automatic standby; consume that wake press without
triggering its ordinary mouse, HUD or recording action. Consume
that first automatic-wake press until release too, otherwise a three-button wake
can immediately turn the wand off again. Regression checks cover both sequences.

A centre-held/left-press click chord (2026-10-30) was removed the same day.
Ethan: “I don't want to do that because it's too hard.” It also clicked before a
third press could complete this all-three standby chord. Do not reintroduce a
two-button click chord; the wanted manual click is a double HUD (left/Middle) click.

All three LEDs blink on/off twice at 100 ms per phase before deep standby. A grip
press cancels an automatic warning; an intentional manual power-off chord is not
cancelled by its own held buttons. The complete saved image was verified by length
and checksum, loaded from a clean interpreter with calibration, and reconnected
without code upload. Physical button feel still needs user acceptance. The prior
five-minute rest, disconnect and button-wake cycle was observed before this change.

Persist the base through the same syntax-only minifier as the other saved parts;
its readable source remains canonical. The cold-boot test restores line breaks
before top-level declarations only for the simulator's replacement-function shim.
No pointer timing or sensor rates changed.


## Review-mode double-click and native request identity (2026-10-26)

Middle clicks in Review changes and Stage files are separate from the normal HUD
click handler. A first short release waits at most 300 ms (explicitly approved)
for a second press. Only a second short release toggles; holding either press
for 500 ms still stages the selection once and stays in the selected mode. Ignore
duplicate releases, cancel superseded timers, and keep pointer movement immediate.

Agentic Mouse owns the selected review mode and acknowledges it through its
existing selection context. Each toggleReview request needs a fresh transport
identity: reusing the previous persistent identity makes later toggles look like
duplicates to the native receiver. Tests exercise alternating modes, native
acknowledgements, duplicate edges, late timers, and a held second press. These
checks do not establish physical button acceptance.


## Review mode changes preserve the live selection (2026-10-26)

Review changes and Stage files share Better Git's existing selection. Do not end
and begin the wand transaction just to toggle its mode: cancellation discards
the membership, while finishing stages it. Send a `mode` packet with the same
transaction ID and the next sequence. If no navigation has created a transaction
yet, send `begin` then `mode`, without a `step`; this includes the current file
without moving to another one. Better Git 1.2.135 adds this protocol.

Reset only the review-circle geometry across a mode switch, keeping the NAV
stream, heartbeat and tracking intact. The existing hold-to-commit ends the same
selection normally. Tests cover both directions, first-motion-free switching,
packet identity, cancel, and one final commit.

## Hollow print geometry still needs sliced-path checks (2026-10-26)

The lightweight Print V3 grip passed solid and wire-route tests, but its first tree-support slice routed support branches through the hollow grip and button cable space despite internal support-contact blockers. Checking only blocker presence did not protect the finished route. Per-object normal supports from the build plate eliminated those internal paths and the unsupported-region warnings in the final P1S PETG slice. The recorded 0.5 mm-step path scan covers the grip, shafts, battery reference, button outlets, board, solder and USB clearances; it does not prove printed fit or strength. Keep the support type in the portable 3MF recipe and inspect the sliced extrusion paths after geometry/support changes. Compare actual slicer mass under matching material/layer/wall/infill settings: a percentage reduction in solid CAD volume overstates the gain against a sparsely filled old model.


## Preserve visible print identity while hollowing (2026-10-26)

The V3 candidate removed the original helix and used narrow spans between wider joint collars. That failed the requested lighter-wand revision even though its mechanisms passed geometry checks. V4 restores the two counter-wound 90/72 mm ridges and continuously decreasing shaft core, with thicker annular joint anchors inside the silhouette. Verify actual rib material, sample the shaft-radius profile, and compare assembled original/new views before delivery. These checks establish geometry, not printed strength.

A complete V4 project contains both handed grips as build instances, plus one shared set of other parts, matching V2's contents. A right-hand STL beside a left-only 3MF does not satisfy that requirement. Verify the opened archive's build list. The project-specific print-design skill and component instructions retain this explicit user correction.


## Check triangle output after coincident Boolean seams (2026-10-26)

Raising the V6 side-button pair left the right grip as one valid Manifold body, but the extracted triangle soup contained unpaired edges at coincident Boolean seams. A 0.00001 mm simplification before grip mesh extraction restored closed exported surfaces without changing fit dimensions; all thirteen non-grip meshes remained byte-identical to V5. Keep actual triangle watertightness and edge-count checks, rather than accepting Manifold status alone. Do not move a requested feature or enlarge its clearance just to hide an export seam. This establishes the generated geometry, not printed strength.


## Handed ventilation and complete-wand mass budgets (2026-10-26)

The V7 button angles mirror for handed grips, while the established crossed helix does not. Recompute ventilation angles against each grip's actual button keepouts and the common rib geometry; simply mirroring the left hole positions can cut the right-hand helix. Check that holes connect through the skin, leave continuous ribs and roots, and remain clear in the actual sliced extrusion paths.

A target for a complete wand includes the board, battery, bought switches/sockets/keycaps, wires and insulation. V7's matched PETG slice estimates 75.688 g for printed parts, leaving 4.312 g for unweighed hardware at an 80 g target or 24.312 g at a 100 g ceiling. Do not describe the print-only estimate or waste-inclusive filament use as a verified all-up weight. Local hollowing/clearance tests and sliced mass do not establish PETG strength or a weighed result.


## Hollowing can expose previously supported board-pocket lips (2026-10-26)

The first hollow V7 head remained a single watertight body, yet its upright PETG slice flagged floating regions at the upper board-pocket lips. Narrow sloped struts removed the sampled layer islands. Enabling normal support cleared the slicer warning but routed support through the cable and USB passages despite contact blockers. The finished V7 retains the hollow V6 shell and original support strategy, with narrow sloped struts for the upper board-pocket lips; slimming and ventilation remain in the handle and shafts. A warning-free slice alone is insufficient: keep the layer-island guard and inspect the actual extrusion paths through all functional clearances. These checks do not establish physical strength.


## Ventilation follows skin contact; assess the whole grip layout (2026-10-26)

V7's loop bores crossed its broad X faces rather than its inner contact edge, and its 20 mm loop uplift placed the loop too high relative to the controls. V8 uses each loop station's inward normal in the YZ plane for outside-to-contact passages, rear grip outlets near the fingers, and separate outside intakes. The viewer's arrows and amber contact markers distinguish the functional direction from decorative perforation. Solid probes verify the four loop passages in both hands; this is not a cooling measurement.

The revised loop removes the 20 mm uplift and uses an upper arm rising toward the index-finger attachment. All buttons shift up 10 mm while retaining their 4/26 mm vertical spacing and original side/radial placement. Judge the assembled loop, fingers and control relationship together; checking button coordinates alone did not establish the intended fit. PETG comfort and reach remain physical acceptance tests.

A port-mouth support blocker did not prevent a normal-support column descending through the lowest outside opening: the first two slices each contained 13 sampled support points in that passage per hand. Blocking the support landing-source regions above the ports removed those points in the third slice, with all protected paths clear and no object warnings. Keep side support available around these narrow shadows. Inspect actual sliced extrusion; a contact blocker is not a guarantee that the space below it stays empty. This is slicer evidence, not a physical print result.

## Upper reach is not a request to change orientation; detachable open frame (2026-10-26)

The user rejected V8's sloping-arm interpretation. Their correction refers to how far the high/thumb region projects from the wand, with a tucked lower return, while retaining the loop plane and button angles. V9's centreline reaches approximately 49 mm in the high region versus 39 mm in the lower region; its plane remains YZ and button coordinates remain unchanged. The preceding V8 interpretation is superseded by this correction.

V9 separates the universal finger loop from both handed stems. Two captured dovetails retain it radially, an integrated side tongue blocks lifting, and a geometric 1.8 mm tongue-deflection envelope clears the 22 mm release slide without touching the bought cap envelopes. Buttons, battery and wiring stay in the stem. These checks establish CAD clearance/capture, not PETG release force, durability or physical acceptance; use the new loop-mount coupon first.

The requested large diamond framing replaces the small shaft/grip flute apertures. Designated open bands have 3 mm strips with 2 mm inward depth, retain the original raised crossed helix and remove about 57–64% of their unwrapped surface area. Keep solid local joint, battery, control and loop-mount regions. Whole-wand surface openness, structural loading and cooling are different quantities; do not imply this band-area fraction is a measured weight reduction or verified strength.

A whole-plate sampled-path check previously projected a neck probe at z 352.5–374.8 mm into the sliding cover, whose physical lower extent is 376.25 mm. After rearranging the plate, that imaginary region hit a neighbouring part's walls/brim. Clip the neck probe to each part's actual axial extent rather than attributing neighbouring extrusion to nonexistent cover material. Preserve all actual board, USB, wire, frame, loop and new mount-slide probes; the final V9 checks found no extrusion in those protected passages.

## Open braid rejected: preserve the solid spiral and supporting tube (2026-10-26)

The user rejected the V9 open diamond frame, despite its manifold and clearance checks. The request is to retain the original continuous body and raised spiral, then lighten it with separate holes/slots; not to use the helix itself as the void pattern or sole load-bearing braid. V9 is archived as a rejected experiment, not the current print recommendation. V10 restores the hollow tube's continuous 1 mm skin around separate narrow slots, keeps the complete raised helix strips and three 3.2 mm longitudinal supporting lands, and retains local solid hardware/joint zones. Four elongated loop slots replace the little bores. Geometry checks now sample both the crest and edges of each original spiral strip, the axial lands, and independent slot passages. These checks still do not certify physical PETG strength.

The V10 slot checker initially extended 2 mm beyond the bare tube wall and counted five normal-support samples near radius 15.14 mm against a wall radius near 13.17 mm. Those samples were exterior removable support, not extrusion through the actual slot. Check through the skin and interior with a 0.3 mm exterior allowance; distinguish nearby support from a blocked passage. Narrow support-source shadows reduced total support, while the actual wall, axial lands and complete spiral-strip checks remain intact.

## Broad windows need a coherent supporting shell

The user rejected the sparse V10 slots after rejecting the V9 unsupported-braid interpretation. These corrections require a more open, regular perforation architecture while retaining full decorative spiral strips and independent support. V11 uses broad curved hexagonal cells with four 3 mm wide meridional lands, with 1 mm grip skin and 1.4 mm shaft depth, solid local hardware/joint zones and short cell connections. Its loop opens through the inner contact and broad faces. This is the user's design direction; no physical strength or aesthetic acceptance is implied by the checked candidate.

Nonlinear cylindrical cutter warps need a positive orientation and adequately subdivided faces. A first reversed warp produced negative cutter volumes; a coarse cap then left disconnected interior fragments. Positive-orientation, full-depth refined cutters exported as eighteen closed single-body meshes. Keep actual mesh and disconnected-body checks rather than trusting only the solid-kernel status. Spiral probes also need to respect the existing button/mount clearances: compare against the previous actual part instead of inventing material in a deliberately cut interface.

V11's initial flat-loop slice left first-layer support/brim film inside the broad-face vents even with contact/source blockers. Expanded blockers alone did not eliminate it. Normal manual supports enforced only at the two mounting roots, with no brim on that wide flat loop, cleared all sampled opening interiors; the complete prepared plate still sliced without reported warnings. Keep this per-object setup with the model and check extrusion paths including first-layer adhesion. This is slicer evidence, not a measured print/adhesion or strength result.

## Curved windows and actual reinforcement

The user's V12 refinement asks for slightly smaller handle holes, flowing Art Nouveau curves, smoother thicker connecting rails and the retained silhouette/spiral. V12 has 12.3% less total grip aperture area, smaller curved loop ports, 3.6 mm rails and 1.6/1.8 mm final grip/shaft depths. Reinforcement must survive all later booleans: V11's grip core subtraction trimmed its nominal 1.4 mm rails to the 1 mm skin. Adding V12 rails after hollowing and subtracting hardware clearances separately leaves actual added material; 24 final-solid probes compare old void/new material. This does not establish PETG force or impact strength.

Nonlinear warping of slender curved cutter caps left radial STL edges shared by four faces, despite the solid kernel reporting NoError. Rounding and simplifying the 2D outline alone did not fix it. Native radial loft cutters, assembled from short hull sections, produced closed single bodies; an inner radial keepout preserves the earlier cut depth and joint anchors. Check exported edge incidence, winding and body count as well as kernel status. All eighteen final V12 meshes pass. Keep native cutter protection and full interface checks together.

## Detachable loop seats upward under an upright wand (2026-10-27)

The user corrected V12's top-entry loop mount: the finger loop must slide upward relative to the wand to attach and downward to remove. When the loop is held and the tip points upward, downward wand load moves the loop upward relative to the stem. Closed upper track ends must carry that load even with the release tongue deflected. The latch instead prevents deliberate-release-direction withdrawal. Keep this direction separate from the top-slide button plates and head cover.

Reversing only the receiver creates a downward entry corridor through the wider lower body and can cut the retained spiral. V13 puts the mount sweep outside the maximum body/spiral radius along that corridor and connects the receiver backs to the stem. Check the complete downward slide, outward removal after release, battery cap and bought keycaps in both hands, plus radial capture, the upper hard stop with latch released and downward capture with latch engaged. The small mount coupon must include the reversed free-end release tab. These are CAD collision/capture checks, not physical load or fatigue certification.

The first V13 slice left support/transition/interface extrusion in the lower mount entry route. Reversing an open-top track introduces a closed upper roof; normal supports can occupy that new route even when the wider internal bore remains clear. Include a slightly expanded track-shaped blocker through the roof landing source and check all extrusion types in both hands. Keep the roof bridge and the small coupon subject to physical testing.

A track-profile blocker alone left two support-transition samples under the lower stop roof. Exclude the entire closed-stop roof source, not only the dovetail footprint. Twelve other flagged samples were at assembly z 3.4–9.6 mm, below the receiver’s 9.7 mm lower edge: these are exposed removable supports, not an internal track obstruction. Clip the internal-track probe to the actual receiver extent; retain complete model/cap release-motion checks and tell the builder to remove exterior supports before assembly.

## Lift-and-turn loop requires implemented CAD and positive capture (2026-10-27)

The user asked to implement the tightening mechanism, not stop at an explanatory concept. V14 keeps V13's final loop orientation and hollow shape, but adds 22 mm upward entry at a 12-degree clockwise offset, followed by a 12-degree left turn through 0.6 mm of cam rise. The reverse-turn catch is a radial spring; its nominal small tooth overlap is intentional preload, not a rigid-part clearance. Verify rigid solids separately, the seated spring envelope and the fully released spring envelope. Force, fatigue and printed tolerance remain physical tests.

Both handed stems must clear the complete turning and lowering route, bought keycaps and battery cap. Check upper/radial/downward capture with the catch released, reverse-turn capture with it seated, and a separate single-mount coupon. The single coupon has one lower capture surface, so its positive-volume threshold is distinct from the two-mount assembly. Both exported meshes and the prepared print projects remain required.

Rotating the lower receiver envelope initially touched the retained loop skin at its inner cut plane. Flare only the lower neck's outer mouth, keeping the inner dovetail capture and upper catch shoulder intact. Keep the full original helix and all other shared parts unchanged. Verify native cutter volume before booleans: an incorrectly wound flare outline made the cutter invalid and emptied the stem; closed-mesh/body and switch-capture checks caught that failure.

A spring tooth can appear to preload at the nominal pose yet do nothing if the complete rigid handle can float outward farther than its interference. V14 probes both rigid capture and nominal tooth contact through the available radial travel. The final tooth remains in contact through 0.35 mm of free radial float, while rigid capture is reached by 0.4 mm. Seated and released spring envelopes remain separately collision-free. This establishes geometric preload, not actual force or fatigue.

## Detachable handle must leave a normal wand (2026-10-27)

V14’s geometric lock worked but its external receiver housings remained on the bare stem. The user rejected that accessory-off state. A complete design review must include both attached and detached configurations; a working mechanism alone does not satisfy the product’s use without its accessory.

V15 moves the receivers inside the existing stem surface. The removable loop carries the enlarged pegs, roots and release spring. A recessed keyhole route shortens the lift to 4 mm before the retained 12-degree cam turn. Keep the external silhouette, original decorative helix and both hands. The receiver reinforcement must be cut by the existing window voids so it does not obstruct ventilation internally, and checked against the actual original exterior mesh rather than a differently sampled local loft. Keyhole entries locally interrupt the rear axial land; check the reinforced pocket floor separately, while retaining the original raised helix material. These are geometry and manufacturing checks, not physical lock-force or strength verification.

The V15 five changed mount parts use 0.001 mm simplification before canonical 0.0001 mm-grid STL export. Native closed booleans can otherwise leave collapsed seam triangles after coordinate quantisation. Verify the exported watertight meshes and reproduce their hashes from the portable CAD; thirteen shared meshes retain their previous bytes. Direct receiver-versus-original-surface checks prove no protruding mount material; the assembled rear mount region is checked with a 0.01 mm surface envelope to separate numerical surface residuals from actual brackets.

A broad manual support enforcer around the new lower mounting root entered the existing hand-contact vent despite its support blocker. Split the enforcer into the small stud/inner-root region and the lower anchor region, away from the aperture. Inspect support and interface paths through the actual vent, not only the lock and wire channels.

## Borderless switch mounts and actual print orientation (2026-10-27)

V15 retained projecting rectangular pocket surrounds and rotated XY switch plates upright, contrary to the user's intent and the orientation comment. V16 keeps the purchased socket alignment, moves the switch/plate/socket inward 3.4 mm and removes the exterior square perimeter. Two short side arms and lower stops retain the plate. Relief behind the arms is essential: a nominal clip fused to the underlying curved stem cannot flex. Check the deformed clip envelope and the full radial route, along with hard stops and the complete bought keycap stroke. These establish geometry, not PETG clip force or fatigue; a small matching curved coupon is included.

Print the thin plate with its broad front face on the bed and rear feet upwards. Check the actual exported 2.5 mm height and bed-contact triangles. The mesh report's downward-flat area counts ceilings above the bed, so it is not a bed-contact measurement. A whole-assembly scale is also not a general outward tolerance envelope for concave tabs: it translates their inner edges and can report false residuals. Retain the exact control features and expand only the original tube surface for the separate bare-handle attachment check.

- 2026-10-27 — Verified deeper-switch interference: after moving pockets inward, hidden detachable-loop reinforcement was unioned after the switch clearances and filled part of the right thumb socket seat. Subtract control pockets and clip relief from that reinforcement before union, and check every socket and switch in both handed stems. The sliced extrusion check detected ordinary wall paths inside the right socket despite the earlier left-only component check. Geometry and toolpath clearance remain distinct from physical fit.

## Check the attached handle silhouette, not only its mechanism (2026-10-27)

The V16 lower loop left a permanent toe below a separate bridge. V17 removed that toe but replaced it with a rounded U return and a visible gap around the small stud; the user rejected that interpretation too. The current requirement is matching direct inward arms at both ends, broad shoulders seated in recessed wand openings, and substantial captured pegs that lock by an upward lift and short turn. The bare wand must remain usable without projecting mounts. Preserve this explicit correction over the older curved-return interpretation. V18 keeps the 10.4 mm route and the battery cap while reducing the grip core diameter by a further 1.6 mm. Geometry and slicing do not certify strength or comfort.

## Native input can stall independently of the wand transport (2026-10-27)

A live Agentic Mouse sample proved that its main thread was waiting for a
Corsair device-enumeration reply. Both physical mice stopped because the same
thread dispatches their input. This did not establish a wand Bluetooth fault.
Keep potentially blocking vendor requests on the bounded worker recorded in
`integrations/agentic-mouse/icue-hang.patch`, retain C buffers until actual
completion and reject queued requests while the worker is stuck. A responsive
main thread after installation does not prove iCUE reconnection or lighting
recovery; those require separate evidence. Do not change the Puck or receiver
just to publish a native input fix.

## Display roles and window identity are separate checks (2026-10-27)

The Split layout incident retained the saved display identifier; the attended
native probe instead reproduced rejected Chrome windows whose WindowServer and
Accessibility titles differed among identical frames. Resolve the main external
workspace role from live screens, while preserving the runtime display identity
and geometry guards against changed-display writes. For windows, the existing
unique public Accessibility main-window fallback must also handle a nonempty
unmatched title. Never guess between remaining candidates; skip a nonstandard
popover with no matching standard window frame. The native delta is preserved in
`integrations/agentic-mouse/display-role.patch`. Automated and attended native
checks do not establish physical mouse acceptance or authorize changing another
app's saved display layout.


## Lightweight studies must preserve full roots and support landing clearance (2026-10-27)

When thinning a detachable loop, preserve each complete direct seating arm. Clipping the old root at a tangent to the narrower tube left a real detached sliver (about 0.015 mm³); keeping the full root region removed it without discarding material as mesh cleanup. Check actual exported STL components as well as the source solid.

Open shaft variants need their own support strategy. Enabling normal supports with only the old small wire-bore blocker allowed descending support columns into the route. Extend the blocker over the hollow interior's support landing sources and check actual straight and arc extrusion samples, including support features. The lattice-study reports cover seven candidates and both handed stems; slicer clearance does not establish physical print quality or breaking strength. Keep exploratory studies separate from numbered models so a concurrent collaborator's next version cannot overwrite them.


## Open sensor cradles need a different print-support strategy (2026-10-27)

Automatic support in a slim open cradle filled its wire passage upright, and its board slot when laid flat, despite support blockers. The checked lattice-study projects lay the cradle on its back and use manual landing patches on the low back only. Keep the board, USB, wire route and central solder space in the sliced-path checks; do not re-enable automatic head supports without repeating them. The only allowed solder-space samples are removable support feet within 0.4 mm of the build plate, at least 0.5 mm outside the actual local back surface. Record them separately rather than hiding them among clear channels. These are toolpath checks, not a physical retention or spring-flex test.

Comparison viewers must request fresh manifests and estimates and key STL URLs by their recorded hashes. Browser caching otherwise showed old weights alongside new geometry. Offer print links only when the project hash matches its sliced-clearance receipt.

## Continuous lightweight shaft (2026-10-27)

The two upper sections of Two wide spirals fit as one 206 mm print in the checked P1S profile's 250 mm height, allowing openings across the former middle joint. Keep the original grip-side lock and detachable loop; the narrowed tip uses its own matching scaled cradle connector. Check the real sliced wire route and cradle clearances after changing this joint. CAD and sliced paths do not establish physical strength, fit or retention.

Porting that shaft to V19 requires its new grip connector and the unchanged V19 solid loop, cap and controls; V18 and V19 stem joints are not interchangeable. Scaling the tip connector to 85% passed the solid checks but left an empty layer in Bambu's slice. A 90% connector sliced without warnings and retained the checked wire and board routes. This does not prove physical connector strength.

## A sharper tube with a wider tip holder (2026-10-27)

Ethan clarified that the tube should taper more sharply while the XIAO stays at the tip; the holder may be wider than the tube. The sharper study keeps the 10.4 mm design bore and uses a separate sleeve around a 12.4 mm tube tip. Scaling the old connector was not a fundamental limit on taper. A channel assembled from many overlapping small rectangles triggered Bambu's `ZFiller` error; replacing it with a smooth sector removed that diagnostic in isolated and complete slices. A support enforcer under the sleeve also put support into the turn channel, so the checked layout stops that enforcer above the channel and probes its entry and turn path in the actual G-code. Neither slicing nor geometric capture proves physical fit, joint strength or retention.
## Keep ergonomic anchors independent of mechanism convenience (2026-10-27)

V18 removed the lower tail but kept the old elevated locking mounts, raising the visible bottom of the loop and leaving an unwanted gap. The user reiterated that the loop belongs at the butt and controls follow it as a group. Freeze the butt reference and button offsets as design inputs, then fit the mechanism around them. Do not let an older receiver position become an ergonomic requirement. The user also explicitly replaced the thick hollow loop with a slim solid band and requested a 5–10 mm grip reduction. An oval battery zone can preserve cell width while reducing hand-contact depth; distinguish those measured axes from a circular diameter reduction. CAD clearance and slicer mass still do not establish physical comfort or strength.

## Sweep broad rotating locks locally (2026-10-27)

A global convex hull around every pose of a rotating shoulder/head can fill the intended concave sweep and erase a retaining lip or thin the inner pocket floor. In the slimmer V19 trial, insertion remained clear but radial capture was weak and a floor probe entered the overcut. Hull only adjacent half-degree poses, union those local sweeps and test the full route, independent capture stops and actual floor material. Reset inherited mesh face relations before simplifying/exporting Boolean seams. These are geometry checks, not PETG strength measurements.

Bambu retains the `Sparse infill` extrusion-feature label even for an object configured at 100% infill. Identical geometry with a 20% versus 100% loop setting deposited 5.378 versus 7.444 g in the loop, while the feature label remained. Verify the object's setting and actual extrusion evidence; the label alone does not establish density.

## Smooth accessory transitions without changing fitted seats (2026-10-27)

V19's slim band met its wider fitted pads through a separate angular hull. The user requested a slightly wider loop and smooth edges. V20 uses a solid 9 × 4 mm band with 1.4 mm rounded edges and a continuous quintic 23 mm flare into the original seats, replacing the separate bridge. Both handed stems and all sixteen non-loop meshes retain identical STL bytes; only the loop and foot coupon change. Full lift/turn/removal, cap and control clearances still pass. Matched PETG slicing estimates 63.260 g versus V19's 61.305 g printed parts per left wand. Preserve the approved ergonomic anchors and interface geometry during cosmetic blending. These checks establish geometry, compatibility and sliced material, not physical fit, strength or comfort.

## Check loading paths and final combined solids (2026-10-28)

The main Shard lower assembly had a real 6.7 mm diaphragm at Z6.3..13 blocking the cell and sled, despite earlier seated-cell checks passing. It was normal model extrusion, not support. Full insertion checks must start outside the open cap and sweep the complete sled as well as the cell. R2's final exported meshes pass continuous conservative loading sweeps and 161 actual poses per hand. The nominal 20 × 6 × 40 mm cell is still provisional; physical fit and the real lead exit remain separate.

Structural material unioned after the switch cuts partly refilled post/pin clearances. R2 cuts the switch body, post/pin holes, offset socket floor relief and cable corridors from the final union of shell, rails, receivers and all neighbouring seats. Test all six seats and the socket's actual installation route. The purchased socket includes solder tabs: a centred offset-entry/alignment route was required, rather than assuming its nylon body could drop straight in. The bought switch's own clips retain an integral lip; removing the switch leaves the socket serviceable, with no fictitious independent latch.

The prior handle's nominal full route did not show a rigid collision, but its 0.22 mm per-surface fit, thin retaining features and 2.7 mm floating print-band offset were poor manufacturing assumptions. Do not conflate nominal motion with physical assembly. R2 uses broader captured hooks, a real common 9 mm bed plane and a separate indexed keeper. Check the complete loop, whole locked loop+key, hardware, cap and release path on both final exported stems. The cap must be removed during handle travel. Printed fit, force, wear and load capacity are unverified.

Canonical STL rounding exposed coincident Boolean seams in the final grip. A 0.01 mm surface simplification made the exported STL closed with every edge shared twice; then all functional checks were repeated on those exported meshes. Viewer and 3MF normal geometry now derive from those same checked STL triangles. Never validate one mesh and deliver another independently rounded vertex array.

The unchanged open cradle still needs its original back-flat/manual low-back printing supports. Multiple unsupported orientations produced actual floating starts. Keep clearly labelled print-support helpers distinct from functional cut geometry, and inspect actual support extrusion against all working passages. Do not change the established upper silhouette merely to satisfy an invented support-free preference.

A cropped fitting coupon needs its own first-layer check. R2's isolated switch lip had a cantilever, while a short actual grip section printed without floating starts. Its outer brim then crossed the crop-exposed service opening; the upper receiver coupon's brim also entered its open half-bore. Disable brim on those two cropped grip coupons and verify the sliced paths again. Keep full-grip brims separate; “no supports” alone does not establish a clear first-layer opening.

Full loading clearance and no floating starts still do not prove sensible unsupported roofs. A later layer-area review caught a residual 0.6 mm annulus between the cap core ending Z11.4 and general hollowing starting Z12.0. Its crescent roofs could require roughly 22.6 mm bridge chords even though the rectangular cell route was clear. A final radius12.2 cylinder over Z11.3..12.1 joins those cavities with overlap, preserves the actual threaded region, and leaves the lower hook's retaining lands and all motion stops. Review broad unbacked areas rather than treating a warning-free slice as manufacturing acceptance.

## Retina CAD viewers and small openings (2026-10-28)

A Three.js canvas with a device pixel ratio above 1 and `setSize(width, height, false)` can render outside its CSS viewport unless its display width and height are explicitly constrained. In the slim-loop comparison this made models appear cut off even though the labels and data loaded; check the actual rendered screenshot on the target display, not just the DOM.

A clear opening core with zero extrusion samples is meaningful only after confirming that neighbouring paths actually reach that region. The slim-loop study checks nearby path samples as well as intrusions, but those checks and warning-free slicing do not prove a bridged opening will print cleanly or a thin band will resist repeated flexing.

## Frozen native releases and public comment provenance (2026-10-28)

A native release patch can include private historical task identifiers in unchanged or removed comments. Preserve the exact raw patch privately as installation evidence, then derive the public archive by normalizing only the identified comment annotations in both retained before and after sources. Apply the derived patch without fuzz and compare every resulting file with the equivalently normalized frozen source. Keep the raw and public hashes distinct; never change executable code, the signed candidate or later canonical source to sanitize a publication.

An isolated copy on a volume whose name contains spaces exposed existing test helpers that pass `new URL(...).pathname` directly to Swift or Python. That value retains `%20`, so child processes reported missing source files even though the files existed. Use `fileURLToPath` when maintaining those helpers; a failed path lookup is not evidence of a firmware regression. For this publication, the required full gate runs from the canonical project path. Keep raw failed-run evidence separate from the final gate result.


## Sense: compare power deadlines against a current clock reading

The first Sense control installation connected and calibrated, then entered deep sleep while USB was still attached. A grip press brought it back with the System OFF wake reason. The loop captured `now` before commands refreshed `hostAt`; subtracting a newer timestamp from that older unsigned value looked almost 49 days old. Ending that session could similarly refresh `offlineSince` after the captured time and immediately satisfy the five-minute sleep test.

Refresh the clock after command/session transitions and use the bounded `wandElapsed` helper for short deadlines. A future tick counts as zero elapsed time; a real counter wrap still advances normally. The compiled C++ regression checks both the future-tick case and wrap, plus a genuine five-minute timeout. The corrected saved image then reconnected with its per-device calibration restored and sustained real USB pointer reports. A full intentional five-minute sleep/wake cycle and battery-powered Bluetooth remain separate physical acceptance checks.

## Sense: finish framing before callbacks can reset the connection

The native framer is mutable Swift state. Dispatching a rejected identity from inside its mutation could close the connection and reset the same framer recursively. Collect complete lines first, then dispatch them after framing finishes. Ignore callbacks from an earlier Bluetooth peripheral, and bound connection discovery time so a failed fallback cannot remain pending forever. USB command write failures must end the session rather than silently lose a sensor/sleep command or replay partial commands later. Source type-checking and canonical-program tests cover the implementation; arbitrary physical radio failures are not proven by those tests.


## Sense: verify radio startup and reset observer sessions on receiver restart

The radio needs an explicit one-peripheral, one-vendor-UUID service configuration that fits the core’s reserved SoftDevice RAM. The checked configuration uses one vendor UUID, a 2 KiB attribute table and the existing maximum-bandwidth connection profile. Record the return from stack startup, UART service registration and advertising data/start calls; expose those states over the existing USB diagnostic path. After this configuration was installed, USB readback reported stack ready, UART success and advertising active, and the Mac then discovered and received 397 real Bluetooth sensor packets. USB-powered radio testing alone does not prove battery-powered operation or native automatic fallback.

A receiver process restarts its numeric session counter. The dashboard observer must treat a new live boundary as a new local session even when that counter is again 1; otherwise the browser can reject the restarted sequence as old data. A searching boundary clears the mapping too. The regression covers a sequence of 900 followed by a restarted receiver’s sequence 1. The observer remains read-only and never takes hardware ownership.

## Sense: measure the transport before retuning motion (2026-10-29)

A 90-second passive Bluetooth capture of firmware c (dashboard observer, no second owner)
showed host arrival groups roughly every 30 ms. Restricting cadence estimates to adjacent
active frames in one session gave about 18% missing readings and a largest device-time gap
of 112 ms. These are estimates from received timestamps, not a sensor-side loss counter;
arrival groups alone do not establish the negotiated Bluetooth interval. The
Adafruit core's `BANDWIDTH_MAX` allows three queued notifications and `notify()` waits up
to 100 ms for a slot; meanwhile the IMU's data registers were overwritten. Firmware d sends
from its own task and merges unsent readings into the next frame; the receiver replays them
at their times. The same capture showed 286.7 deg/s clipping at the Puck's 245 deg/s
setting. Before d, macOS had not applied the advertised 15 ms preferred interval; d requests
it after connection, as Espruino does. Its effect is unmeasured until d is installed.

The Sense and Puck.js v2 use the same LSM6DS3TR-C. Espruino documents "divide by 134"
(full scale / 32768), but at 245 deg/s one count is 8.75 mdps (114.29 per deg/s). The first
Sense builds converted to 134 per true deg/s, which made the pointer 17% faster than the
Puck and every canonical threshold 15% tighter physically. Convert to Puck counts and put
requested extra sensitivity in an explicit gain, not in the unit conversion.


Keep queued readings within one button/sensor/session epoch. Snapshot button masks and
press counters together with a run, clear obsolete motion at each boundary, and reject an
older failed send after that boundary. One sender owns every BLE UART write, including
identity/battery/link reports, because a split notification can otherwise interleave lines.
Tests cover rejected cross-boundary retries and tuning after repeated maintenance reloads;
these source checks do not establish physical radio performance.

## Sense: the tuned pointer filter hid slow motion and zero error (2026-10-29)

Running the unchanged Puck filter and a direct conversion over two passive firmware-c Bluetooth
captures (restored gain) showed the tuned path passing 85–91% of total travel but only 8–26% of
motion below 2°/s; in 41% of the mixed capture's readings a direct pointer moved and the tuned one did not.
Its 0.2° slack delayed the first count of a steady 2°/s turn to 173 ms and swallowed 0.5–1°/s
entirely. The same filter is what made stop-to-click possible: hand tremor and a 0.2–0.5°/s
zero error kept direct counts flowing in that initial unfiltered path. Tuned stop
detection kept dwell and screenshot settling usable. Receiver 112 tried the posted-count stop
path described below; Ethan rejected its physical feel, so113 keeps the111 tuned stop signal. Both captures also implied about 18% missing sample intervals in firmware c
(not a sensor-side loss counter) and arrived in observed bursts every 30 ms; those transport limits are separate from the filter.

## Sensor motion is not evidence of actual pointer use (2026-10-29)

The observer's short in-memory history and a manually timed capture could contain
unused or sensor-only periods. Keep bounded private rolling readings automatically
while the receiver observer is running. Tag them with actual posted pointer event
and distance counters, follow/pause/recording state and pointer path. Select real-use
analysis intervals only from increasing posted travel in the same session; missing
context, resets and paused intervals establish no use. Never infer use merely from
gyro activity or a follow flag, and never label sensor logs as screen video. Writer
queues and rotation stay outside native input delivery, with explicit loss/error
metadata. Tests use private temporary files and exercise rotation, privacy and
actual-use selection; physical movement acceptance remains separate.

## Wand HUD packets need ordered delivery (2026-10-29)

macOS gives same-user Unix datagram sockets a small receive queue (`net.local.dgram.recvspace`
was 4096 bytes on Ethan's Mac, about 25 HUD packets). The receiver streams HUD motion every 30 ms and
used to ignore refused sends, so a briefly busy Agentic Mouse could silently lose a release's `park`
or `choose`; a lost `park` also left a held aim that later expired and closed the new page. This is a
concrete mechanism for "hold-aim-release on Utility sometimes does nothing", not a proven cause. The
receiver now resends refused state-changing packets unchanged and in order for at most one second
(native handling ignores repeated ids and sequences) and never queues motion; Agentic Mouse ends a live
held aim when its release arrives without the `park`.

## Sense pointer jaggedness has three measured parts (2026-10-29)

Recorded real pointing with firmware c over Bluetooth (about 16,000 follow readings):
- About a third of readings sat at or below the 2 deg/s stop boundary, and the hard on/off
  gate crossed about 5 times a second. A continuous knee keeps the stop without the jumps.
- Readings arrive 2–4 at a time every 30 ms (about 15% estimated missing). Each burst moves the
  pointer at once. Spreading bursts out would need roughly 20–30 ms of delay; only about 8 ms is
  approved, so this needs firmware d's 15 ms connection request, USB, or Ethan's decision.
- Per-reading change during slow pointing was about 5 counts rms, and 8 ms smoothing reduced it
  only to about 5.2: mostly hand tremor, not sensor noise. Removing more needs longer filtering.
Firmware c always sends one reading per frame, so merged-run replay never ran on it. Late
backlog (over 75 ms behind the best delivery) is now dropped from normal pointing, and a
pointer step never covers more than 25 ms. Simulation is not hand-to-screen latency.

## Menus pause default-mode timers; Puck and Sense readings compared (2026-10-29)

- Opening the receiver's menu-bar menu runs AppKit's event-tracking run-loop mode. A
  `Timer.scheduledTimer` stops there, so the Sense heartbeat stopped, the board ended its
  session after its 2 s host timeout (orange, no readings) and the receiver reconnected when
  the menu closed. The Puck has no host heartbeat, so it never showed this. Session-critical
  timers use `WandRunLoop.commonTimer`; the same applies to recording refresh, dwell clicks,
  held-button safety and gesture deadlines. Both repeating and one-shot timers keep their
  existing intervals. Main-queue work and dispatch timers already run. The regression also
  checks that a one-shot deadline fires once during tracking and is not replayed on close.
- An Oct 17 Puck diagnostic trace (receiver 1.2.37, about 26 s, raw readings) and recorded Sense
  pointing (firmware c, about 6 minutes) compared in true deg/s at equal spacing: slow-aim
  jitter 3.8 vs 3.4 deg/s and still noise 0.6 vs 0.8 deg/s. Units and spacing were normalized,
  but the motions, mounting and software versions were not a controlled paired experiment:
  these numbers do not establish equal hardware noise or rule out Mac scheduling. They do
  show different delivery and filtering. Puck notifications usually held one reading, with
  a median 15 ms gap (about 49 readings per second overall), while firmware c usually
  delivers three readings in bursts with a median 30 ms gap. Replaying the same
  Sense readings through the receiver gave 7.3 slow-aim direction reversals per second on the
  direct path versus 4.1 through the Puck's tuned filter, whose 0.2 degree slack hides tremor
  at the cost of slow-speed delay. A smaller slack trades delay for smoothness and needs Ethan's
  approval; it is not implemented.
- Gravity is sampled from one reading every 100 ms. Sense samples taken during a jerk, twist or
  near-vertical pose flipped the orientation basis by more than 30 degrees about every 27 s of
  pointing. Strict Sense acceptance (0.9-1.1 g, away from vertical, rotation at most 45 in
  program units) left 2 of 15 such flips and needs no waiting.
- Five isolated single-reading spikes of 40-170 deg/s occurred in about 37,000 Sense readings,
  none at button edges, with block data update already on. A filter that confirms these
  against both neighbours needs the next reading (lookahead). That extra delay is not
  implemented without approval; these traces alone do not prove data corruption.

## Scrolling returns to mouse follow again (2026-10-29)

The brief follow-off-after-scroll rule was an intentional user reversal, not a sensor or
gesture change. Ethan found that scrolling needs only a small stroke and a hold, so the wand
is not offset afterwards. A released completed scroll enables mouse follow again from either
prior state, with no follow-off confirmation state or frame suppression left behind.

## Held Middle on a wheel card adjusts it (2026-10-29)

Wedge selection used to treat every Middle hold as aiming, so a hold that began on Zoom
slid the outline to neighbouring wedges instead of changing Zoom. The native controller
now asks the coordinator, without pressing, whether the outlined card is a wand-adjustable
wheel (`wandAdjustableControl`), presses it on Middle down and consumes the gesture's later
click or release once it has adjusted. A press with no adjustment still resolves through the
same click/held-release rules, from the press already down, so dual cards never act twice.

## Posted-count stop-to-click experiment, reverted after physical feedback (2026-10-29)

The direct Sense pointer kept stop-to-click on the tuned filter's counts and intent, so the
two disagreed. A replay of recorded use through the real receiver classes, matching 128 of 134
logged clicks, showed both failures Ethan reported: visible stops without a click (the tuned
counts never armed, or kept trickling while the pointer was frozen by the quiet stop) and early
clicks while the pointer still crept or wobbled, which then disarmed the real stop on a small
target. In that replay, using the posted counts clicked every qualifying stop about 200 ms
after it, never during visible motion. Clicks were already plain left down/up events at the current position.


The replay result above did not establish acceptable physical feel. Ethan subsequently
reported that receiver112 was more erratic and explicitly requested the old click behaviour.
Receiver 113 retains 111's tuned counts and intent for stop-to-click; do not restore the
posted-count change merely because its synthetic check passed. New fine aiming is tested
against that retained stop signal, including coherent slow approach followed by one settled
click. Ethan reports113 working well; that is general feedback, not exhaustive gesture coverage.

## Sense: classify short Bottom releases in device time (2026-10-29)

A host hold timer can fire before a short physical release arrives over Bluetooth. Fixing
only the virtual button handler left a second host scroll-release path that could re-enable
mouse follow. Both layers now consult the physical duration: the virtual handler restores
a short tap's pointer classification, and the native held-scroll release rejects a short tap
as a completed scroll. Preserve the physical cutoff; do not hide transport timing by raising it.
Synthetic late-release and long-hold checks pass. Live readback also observed a 179 ms physical
tap leaving follow off. Keep actual button duration separate from arrival delay and genuine
long presses.

## Small-motion tuning needs real-use replay and physical feedback (2026-10-29)

Matching gyro chips do not establish matching host delivery or processed motion. Replay the
current-reading pointer and the retained stop signal together on bounded real-use captures.
Check still-hand creep, back-and-forth wobble and coherent slow approach, not only total
travel. A lower fine-motion floor improved slow response but crept while still; the selected
floor reduced frozen slow motion while posting nothing in the still-hand portion and
retaining all 228 baseline clicks in that recording. Do not generalise those capture metrics
to guaranteed accuracy or end-to-end latency. Keep approved tiny-motion confirmation separate
from normal-movement smoothing, and never replay historical pointer displacement.


## Preserve button edges independently of HUD visibility (2026-10-30)

A HUD close could clear the bridge's held flag before the physical release. The release was then omitted, and the receiver could consume the next gesture's release as belonging to the prior double click, leaving a held state that also blocked pointer motion. HUD visibility must not overwrite physical-held state. Retain the pending edge on the bridge, clear stale double-click ownership at a fresh down, and cover close-while-held followed by release and a new hold in the host regression. The regression passed and the matching receiver was installed. This proves a software failure path; it does not diagnose an electrically unobserved physical press.
## Mechanical previews need correct depth ordering (2026-10-30)

The carbon-rod accessory preview's painter-sorted triangles showed the rod through the board and hid purchased caps behind the frame, despite correct non-intersecting meshes. A per-pixel depth buffer over the actual exported triangles corrected those occlusion artefacts. Keep the preview's visibility evidence separate from the solid collision and sliced-path checks; attractive or opaque-looking reference parts do not prove fit.


## 2026-10-30 — Stale cursor reads between receive batches moved the pointer back

- Evidence: a passive posted-cursor capture showed own mouseMoved events 0.1 ms apart going 2103,746 → 2113,737 → 2134,719, then a +9,−8 move landing at 2112,738: the stale 2103,746 plus that delta. No click was involved. 51 of 222 captured own moves started from such a stale origin, all of them points the receiver had itself just posted.
- Cause: posted CGEvents reach the cursor asynchronously, and each separate `receiveText` batch read `CGEvent(source:nil).location` afresh. The per-batch `deliveryPoint` carry did not cover consecutive batches.
- Guard: `WandPointerOrigin` remembers the receiver's own posted points for 0.25 s. A system cursor equal to one of them is our lag, so motion continues from the latest posted point; any other location (physical mouse, warp, another app) is adopted at once. Recenter keeps its own settle. Only `currentPointerOrigin()` reads the system cursor. No delay, buffer, smoothing or replay. `tests/native-pointer-origin.test.mjs` replays the captured sequence through the real methods and fails with the old origin.
- Separately, the 300 ms stop-to-click repeat was disabled after Ethan requested less extra pointer behaviour. The captured movement-only jump did not establish repeat clicks as its cause.

## 2026-10-30 — Screenshot completion must not restore a hidden HUD

- The receiver parked its HUD for native screenshot capture, but unconditionally restored `hudSession` at capture end even when Agentic Mouse had already hidden it. That invisible session suppressed stop-to-click on every subsequent frame.
- Restore only a HUD whose native context remains active. Reuse the existing freshness check to close an expired, unheld HUD session during ordinary pointer frames as well as at the next Middle press; a missing callback must not require a special gesture to recover.
- Keep a real visible HUD's click suppression. The inert native screenshot regression covers both callback orders, actual pointer frames recovering the stale session, and a visible HUD still blocking clicks. Reverting each fix independently makes the corresponding regression fail.
- Log the click blocker when it changes, rather than printing every sample or attributing a missing generated click to application focus. Keep this diagnostic state distinct from physical-device acceptance.


## 2026-10-30 — Coherent tiny motion can still be unwanted drift

The fine-motion bypass let a directionally consistent, sub-threshold rate bypass the
quiet-stop floor after about 60 ms. A bounded synthetic replay of a broad sweep followed
by a 1.25 +/- 0.15 program-unit rate produced 231 counts during the quiet tail; removing
only the bypass produced zero, with the same first response to normal-speed movement.
Receiver 121 restored that floor while retaining the existing roughly 8 ms causal
smoothing, speed curve, gain, orientation correction, late-reading bound and original
tuned single-shot stop-to-click signal. Rates below the floor are intentionally suppressed,
including deliberate extremely slow aiming. Do not silently restore the bypass from an
older positive slow-motion trace: confirm both stationary behavior and physical aiming.

Regression tests must isolate the quiet tail after smoothing settles. Counting the tail
of an earlier fast stroke as successful fine aiming gives a false positive. Keep math
replay, captured-use replay and fresh physical acceptance separate; a synthetic quiet
trace is not proof that the user's hand was physically still.

A later offline comparison kept fractional pointer counts across quiet-floor
crossings without lowering the floor. It recovered a small amount of narrated
slow movement but also increased output in the still-like part of the same
recording. That was not a clean improvement, so it was not installed. Keeping
the floor unchanged alone does not prove a fractional-motion change is safe;
compare deliberate motion and independently labelled rest before shipping it.


## 2026-10-30 — Held scroll must receive the stroke before the hold deadline

The V3 controller accumulated input from the first held reading, but the raw-mode device callback suppressed the first 220 ms when follow was already on. A quick stroke followed by a still hold could therefore leave the controller with no starting stroke. The captured longer holds did not establish this as their cause; keep the reproduced edge case separate from the original field report. A virtual Sense reproduction produced zero raw reports during 192 ms of movement; controller-only simulations had missed this upstream loss. Enable early raw reporting only for native V2/V3 held scrolling; keep the existing no-output-before-hold rule. Separately, process an active Bottom scroll or drag before rejecting a HUD-only raw flag, so follow-off input is still usable by its owning gesture. Regression tests cover the virtual device boundary, unchanged V1 suppression and the actual native raw routing.

Ethan also changed the intended visible-HUD policy: showing the HUD must not suppress ordinary follow-on clicks. Gate on active HUD operation, not visibility, at both click arming and timer firing; follow-off, held Bottom, recording pause and screenshot ownership remain separate gates. The earlier ghost-HUD fix remains useful recovery, but its visible-HUD click suppression is superseded.

Physical follow-up: Ethan confirmed that normal held scrolling and follow-on clicking with the HUD open both worked on receiver 122. This does not establish every other gesture or the cause of each earlier failed scroll.

## 2026-10-30 — Slow review circles and input floors

Review uses `@NAV`, not the direct mouse lane. The ordinary HUD radial speed floor erased steady rotations below 1.2 degrees/second before the spatial circle classifier received them. Review now keeps its measured calibration noise floor but bypasses that larger HUD floor. This applies only while review tracking is selected; normal HUD navigation, direct-pointer quiet stopping, smoothing and gain retain their own behavior.

When removing a preprocessing floor, retest the complete input path, not only the downstream classifier. Full device-model replay exposed startup tremor being interpreted as an initial turn. Learning lateral noise from opening packets and requiring a complete initial segment fixed those cases. Tests cover slow clockwise/anticlockwise loops, reversals, stationary tremor and ordinary HUD rejection. Below the calibrated noise floor, intent remains indistinguishable from sensor noise; do not promise arbitrary-speed detection.


## 2026-10-30 — Retain the circle scale through a slow stop

Private slow-use replay reproduced the installed classifier's emitted step signs and packet positions. Four steps contradicted the surrounding circular geometry: a redirected pause reset the run with zero previous extent, or a chain of small about-faces retained only its latest tiny extent. A fraction of a degree of wobble could then qualify as a new reverse gesture. Keep the known spatial size across these internal restarts; do not infer a new tiny gesture merely because the old one paused. Better Git receives the resulting direction unchanged, so fix the classifier rather than reversing commands downstream.

Keeping the maximum size forever also blocks a genuinely smaller next circle. A bounded spatial sample can reduce that retained size only when it describes a near-complete, coherent smaller circle above the learned noise floor. In the drastic large-to-small regression, the first loop can establish the smaller size; subsequent loops must count in the correct direction. Clear that sample on accepted steps and mode resets. Do not add pointer buffering, replay, gain changes or a global linear-motion filter for this review-only problem.

Use private labelled raw recordings for observed regressions and publish only synthetic analogues. The pause-wobble fixture covers false reversals, a deliberate opposite circle and small noise loops; the resize fixture covers both directions and multiple radii. Replay agreement is not physical acceptance, and geometry-derived labels are inference rather than a human label for every packet.


## 2026-10-30 — Native scrolling needs a complete gesture lifecycle

Discrete line-wheel events do not carry the scroll phases Chromium uses for
trackpad-style edge navigation. Ordinary held and chord page scrolling now use
precise pixel events with CoreGraphics began/changed/ended/cancelled phases;
semantic HUD wheel commands and physical mice keep their existing paths.
Local AppKit conversion verifies both axes, a fixed gesture anchor and no
synthetic momentum. A process-targeted WindowServer delivery probe also preserved
the precise flag and all four phases at its own windowless AppKit receiver. This does not prove a particular app accepts synthetic
history swipes; that still needs a physical application check.

Cancel before a native drag, action pause, lost telemetry, reset or shutdown.
A physically short tap whose release arrives late must cancel any open native
scroll instead of ending it as an accepted history gesture. The new lifecycle
regression failed before that correction and passed afterward. Keep pointer
filters, sensitivity, click timing and the existing hold controller separate
from the native event transport. Log one begin and one end or cancellation,
never every movement.

The device reports `@BOTTOM 0` before its two-button chord's `@SCROLL E`.
When no held-scroll session is active, Bottom release must leave the chord's
native gesture alone until that end marker. The ordered regression cancels
prematurely before the ownership guard and ends normally after it.


## 2026-10-30 — Restore the scroll choice captured before a temporary hold

A mouse-button press can temporarily turn follow on before a two-button chord begins.
Capturing the state at chord start alone therefore loses an off choice. Capture it
on the first mouse-button down, before the temporary enable; retain that value if
the gesture becomes a chord. Only a completed physical scroll release restores it.
An ordinary tap, drag, cancelled gesture or late short release keeps its own rules.
The release regression exercises both prior choices and both raw/edge arrival orders.
This supersedes the older always-enable release policy, not its historical record.


## 2026-10-30 — A high-speed extension must preserve the whole old curve

The first larger scroll range passed all existing motion profiles but started its
boost at 60 angular units/s, below the old 75-unit cap boundary. Those profiles
peaked below the changed range, so passing them did not establish unchanged
ordinary scrolling. Ethan reported that the normal feel had changed and the
original curve was restored. Compare the full previous speed mapping, including
the old cap plateau, when adding a stronger-stroke extension. Retain physical
feel acceptance separately from the mathematical and motion-profile checks.

## 2026-10-30 — Horizontal native swipes need their own measured gain

Ethan saw the native Back/Forward edge indicator start without completing the
gesture. The held-scroll path used the vertical speed for horizontal output;
the independent chord already had a horizontal multiplier. A horizontal-only
gain now increases deliberate held strokes while fine strokes retain the old
mapping. Fade the gain out before the diagonal boundary so crossing that
boundary does not create a speed discontinuity. Vertical and diagonal output
must match the old path sample for sample, including the high-speed extension.

Test the held controller and native transport together: first output timing,
both directions, reversal, release, lost telemetry, precise event phases and
no added buffering or replay. A larger synthetic event distance does not prove
that a receiving app accepts a history swipe. The app still owns that choice;
real horizontally scrolling content also receives the larger horizontal gain.
Keep physical Back/Forward acceptance separate from these checks.


## 2026-10-31 — A generic app boundary is not a draggable surface

A custom scrolling list may expose `AXList → AXWindow` without an `AXScrollArea`.
The old classifier returned drag at the window boundary, which could consume a
scroll gesture as a mouse drag. Treat generic window/app boundaries as unknown
and keep the scrolling fallback. Only positive draggable roles or the explicit
tap-then-hold gesture select a native drag. Keep bounded app-bundle/role/error
telemetry for diagnosis, without window titles, messages or field values.
The regression harness verifies this fallback; it does not prove which native
or browser WhatsApp surface caused an earlier user report.

## 2026-10-31 — Retain each deliberate same-direction page flick

The old restroke temporarily kept the prior speed but replaced it with the new
stroke's smaller peak as deceleration began. Each qualified same-direction page
stroke now captures its prior speed once and adds its own increment, capped at
the page limit. Do not add an increment per sample or bank resting noise. Tests
cover repeated equal flicks, holding still, tremor, reversal, fresh holds and
release. Horizontal history swipes keep their separate curve and lifecycle.


## Sense wireless updater: keep the handoff and result observable

A successful authorization does not establish that the board entered its bootloader.
Keep a deadline from GO to disconnect, then a separate connection/transfer deadline.
While the updater owns the Bluetooth central, stop ordinary USB discovery and normal
reconnection so a newly booted application cannot claim a second session before the
transfer result is processed. Treat an activation-write error as a failure, even if
a later disconnect arrives. The executable fake-Bluetooth test runs the actual link
and transfer classes through these boundaries; it is not physical radio evidence.

The receiver's status file previously cached only ordinary connection state, so
updater progress and refusals could disappear despite calls to `status()`. Include
the exact serialized update status in that cache key. A restarted receiver also has
no in-memory record of an earlier transfer: permit an explicit board/running/target
matched acknowledgement for either installed or not-installed pending results.
Never initiate a transfer or clear an earlier result merely because a board
reconnects, and retain the failure when acknowledging an unsuccessful attempt.


## 2026-10-31 — Verify transport length and bootloader behavior from real limits

BLEUart.write can report the caller's full length even though the characteristic
notifier clips it to its configured maximum length. Extending identity JSON beyond
that length broke Bluetooth identification while USB still worked. Split control
messages in the existing sender task by the negotiated payload limit, keep each
line contiguous, and test with a fake transport that reproduces the truncation.
USB success does not qualify the Bluetooth identity path.

The bundled Sense bootloader file labelled 0.6.2 contains version 0.6.1. Both
reviewed versions compile single-bank DFU and erase the running app before receiving
its replacement. A conservative half-size image cap is not a backup bank. State
USB recovery requirements explicitly; keep source review, actual board identity,
successful wireless transfer and interruption recovery as separate evidence.

## 2026-10-31 — Prepare firmware packages away from live input

The first wireless request reached its challenge state after a three-second
preparation gap, then the unchanged telemetry watchdog disconnected it before
authorization. The same firmware reconnected; no image transfer had started.
Package decoding and key reads now run outside the main input queue. Completion
rechecks the exact connection generation, board, transport, key confirmation and
fresh battery before authorizing anything. Cancellation keeps the worker slot
occupied until it returns, so reconnects cannot accumulate readers or reuse an
old result. Logs distinguish worker time from return-to-main time.

The next physical attempt prepared in about 12 ms and completed the firmware-7-to-8
wireless update, including Bluetooth reconnection and durable result confirmation.
That proves this tested path; it does not establish which individual operation
caused the earlier gap or prove recovery after an interrupted transfer.

## 2026-10-31 — Early sideways intent must own the short release

Five clean recorded swipes first emitted native scroll events 224–230 ms after
the held packet arrived. The existing 220 ms hold gate, followed by the output
tick, explains that start delay; it does not establish a stop-classifier failure.
The receiver now permits only a clear first horizontal stroke to qualify early,
after the target is resolved to scrolling. Ordinary taps, page scrolling and
dragging retain the original gate, with no new pointer delay.

Early qualification must also consume the press through release. Otherwise a
sub-220 ms swipe can be cancelled as a tap or join exit-click, double-click or
triple-click handling. Clear those recognizers at qualification, suppress the
endpoint click, preserve completed-scroll follow restoration, and reset on the
next hold. Native phase, release, drag, page, tremor and knock regressions passed;
26 short context presses rejected the early path in approximate recorded-input
replay. Missing historical calibration and gravity timing limit that replay;
faster physical Back/Forward and abrupt-stop acceptance remain unverified.

## 2026-10-31 — Page sensitivity must not retune gesture recognition

When the current flick-and-hold behavior feels right and only page sensitivity
needs increasing, scale the page output curve and its cumulative ceiling together.
Keep stroke thresholds, average, reversal/recoil handling and the separately
tuned horizontal history gesture unchanged. Receiver 143 uses 1.3 times page
output and a 1560 lines/second output ceiling. Replay checks compare identical
input histories: every stroke, reversal and added flick occurs at the same time;
horizontal events remain identical. This is synthetic regression evidence;
physical preference for the stronger speed still needs user confirmation.

## 2026-10-31 — Sense light feedback must retain mode ownership

The shared bridge's recording label also covers a physical speech-key
press, even when actions are paused. For the Sense voice pulse, require
the confirmed recording signal too. Test the interval from key-down
until confirmation and a stop while the key is still down. Check the
actual light callback, since a mode log has no brightness samples.
Keep pulse timing independent of incoming gyro reports. — 2026-12-20

On a touch-pad Sense, physical contact, allowed pointer movement and a
click sent to macOS are three different signals. Paused actions still
receive contact. Free follow allows movement even without contact. Use
the existing fresh pad reading and logical switch mask for the light,
and keep the delayed sent-click dip from hiding a held colour. Test both
release orders, disabled feedback and mode changes in the Sense host and
through JavaScriptCore. RGB commands cannot establish the colour seen
through the shell. — 2026-12-19

The canonical program still chooses the mode and RGB hue. Scale only the
Sense adapter's outgoing values for that mode's own physical button; do not
brighten the HUD light when only the mouse button is down. Raw sleep-warning
writes bypass that scaling. The bounded RGB demo changes outgoing light only,
never mode state, and cancels on input or a priority-state change. Its private
request reuses the guide's validated same-user envelope; it accepts no code.
The host regression checks cover dim/bright ownership, warning priority, demo
expiry and teardown. Actual perceived brightness still needs human feedback.

## 2026-10-31 — Keep exit clicks separate from stillness clicks

A short mouse-button exit now stops follow without posting a click or leaving a
delayed click timer. The automatic stillness click remains in its own dwell lane;
centering and screenshot taps retain their original timing. The special quiet
long-hold stop is disabled by default through `quietMouseHold`. The withdrawn early-stop/light experiment was removed rather than carrying
extra dormant device code in the space-constrained saved Puck program.
Focused checks cover the default and opt-in paths, tap repetition, double/triple
shortcuts, real scroll phases and the unchanged stillness click. Installed
readback confirms the flag is off; physical preference remains a separate check.

## 2026-10-31 — Faster clicks need a confirmed stop, not a quiet frame

Keep the normal 200 ms pause for small or slow aiming. The optional fast stop
classifier uses actual cursor travel to recognise a coherent brisk move, then
requires at least two fresh quiet samples (minimum8 ms apart); a lone zero frame, a
radio gap or an overdue timer cannot fast-click. A slow final approach drops
back to the ordinary pause. After scrolling, demand rest and a new pointer
move before using the shortcut, so release motion cannot earn it. Pointer
filtering and delivery are separate and unchanged. Replaying the saved slow
reference produced identical clicks with no accelerated click in the labelled
slow interval; synthetic cases cover the positive fast path and nearby guards.

## 2026-10-31 — A physical release ends historical pointer replay

When classifying a Sense frame, use its own physical button mask. Host-held
state can remain true until the virtual program flushes its release on the
next main-queue turn. Treating a released frame as held replayed a merged
pre-release stroke and bypassed stale-pointer rejection. A released merged
frame now runs once at its last reading; the existing 75 ms stale limit
applies to post-release readings. Held gestures still retain their history.
The synthetic regression reproduces that failure with the real program.
The separate captured post-scroll jump was fresh sensor motion, consistent
with recoil: do not claim this replay correction removes that motion or
add a broad post-scroll movement suppression without its own latency approval.

Ethan subsequently chose to keep pointer movement immediate. The post-scroll
recoil suppression stays off; the real release-frame replay fix remains.
Button-wake reconnected receiver154 over Bluetooth with saved firmware8.

## 2026-10-31 — Fast stop clicks must use the complete motion pipeline

The first fast-stop checks passed only raw movement into the click controller.
In use, the filter's motion-intent heartbeat erased that movement history,
and a final tuned stop count with no visible cursor travel cancelled it too.
Keep the intent veto while the wand moves, but preserve brisk-travel evidence.
Treat a zero-travel stop-guard tail as waiting for confirmed stillness, not a
new slow approach. The live-order regression runs the real filter, its intent
heartbeat and click controller together: it reproduced a221 ms wait before
the fix. Slow final approach and genuinely slow pointing keep the old pause.

## 2026-10-31 — Keep brief stopping tails and feedback separate from movement

A final tiny correction could clear otherwise valid brisk-move evidence.
Keep that evidence through at most60 ms of deceleration; sustained slow
approach still uses the normal200 ms pause. Calculate speed from the sensor
sample duration, not bursty host callback spacing. Two fresh readings with no visible pointer travel confirm the brisk stop,
even if the tuned stop counter or low-speed intent still reports motion.
That exception requires recent brisk travel; precision keeps its intent veto.
An integer zero alone is not quiet: accepted sub-pixel movement must still
protect fine aiming, so use the filter’s unrounded accepted output.
No pointer sample is held or replayed. A sent-click LED
pulse belongs to the Sense output adapter, outside the input decision: it
briefly dips existing blue or substitutes dim blue, then restores live mode.
Update, sleep and teardown cancel that pulse. Firmware8 needs no reflash.

The saved slow-aim reference rejected a permissive briskness threshold: short
accelerations within slow aiming could otherwise earn the shortcut. The final
500-points/second threshold preserves that reference's precision behavior.
After installing receiver156, all253 Wand,17 Control Stones and4 shared checks
passed. Live fast-stop clicks and their blue-light commands were observed;
neither a passing replay nor those commands confirm the user's physical feel.

## 2026-10-31 — Separate sensor gaps from delivery gaps for brisk stops

The ordinary-use trace contains a44 ms host arrival gap during an otherwise
continuous brisk move. The40 ms fast-stop reset discarded that move and forced
the later stop down the ordinary path. Preserve evidence for at most80 ms of
host delivery spacing only when sensor intervals stay finite, positive and at
most20 ms. Still require new quiet arrivals; the pending-click freshness guard
remains40 ms. A real sensor gap, longer host gap, or slow final approach retains
the existing protections. This changes no pointer output or movement timing.

The private Brisk-stop click reference preserves the mixed-result user report,
raw sensor records and replay limits. Its inferred ordinary-use replay gains
three quick decisions without adding clicks; the separately labelled slow-aim
segment earns no fast clicks with either version. This is not a physical success
rate. Receiver157 passed the focused gap regression and full253 Wand,17 Control
Stones and4 shared checks. Installed source/resources and Bluetooth were read
back with saved Sense8; physical reliability remains a user check.

## 2026-10-31 — Temporary sensor capture has persistent deadlines

Rotation limited storage but left both DebugReadings and review-traces recording
indefinitely. Each now uses a saved capture deadline and deletion deadline: ten
minutes to collect feedback, then two hours until raw temporary files expire.
Restarting or reading the dashboard must not renew them. The explicit capture
command starts the same window for both recorders after an installed change.
The existing worker/utility queues enforce expiry, including after sleep; only
their own fixed raw filenames are deleted. Preserve labelled shared references
and independently authorized longer studies outside that cleanup scope.

## 2026-10-31 — Fast sweeps need more settling time than precision moves

Opus's microsecond-time replay of the varied-stop reference showed that the
fast movement was already recognised, but its60 ms settling allowance expired
before many natural75–120 ms stopping tails. Weakening directional coherence
barely helped. Extending every move also accelerated a labelled slow-aim case.
Keep60 ms for ordinary brisk motion; only sweeps averaging at least1500 pointer
counts/second get120 ms. This retains the same8 ms quiet confirmation and
unchanged pointer filtering. The recorded comparison is not physical acceptance.

After an early click, the old stop counter can still emit invisible residual
counts. They previously rearmed a second click without new visible movement.
Require visible travel to rearm after a fast click, while retaining the existing
ordinary precision behavior. A synthetic check reproduces the two-click failure;
the new settling fixture checks one click, visible rearming, slow approaches,
sensor gaps, recoil and the real filter-to-click call order. Per-click STOP_CLICK
telemetry records sweep speed, settling age and fallback reason without a new
per-frame log. Receiver159 passed254 Wand,17 Control Stones and4 shared checks;
the exact installed source/resources/signature were verified while the wand was
away. Reconnection and physical feel remain for the user's return.

## 2026-10-31 — Acknowledge a gesture without claiming navigation completed

The receiver knows when it emits a completed native sideways scroll, but the
destination app still decides between scrolling content and history navigation.
Show Back gesture / Forward gesture at that boundary, never “page loaded”.
Suppress acknowledgement for cancelled, vertical or zero-net gestures. Keep the
fade off the input path, reuse one non-activating click-through panel, and replace
its contents on a new gesture instead of queueing stale messages. The 850 ms
visual lifetime is not an input delay. The native preview verified fade-out,
replacement, readable one-line text and unchanged application focus. Automated
checks verify the event boundaries; physical gesture acceptance is separate.

## 2026-10-31 — Button acknowledgement must not depend on the host

A later connected-but-idle snapshot cannot explain an earlier reported button
press with no light. Separate physical edge detection, transport readiness and
the host's chosen mode colour before attributing the symptom to idle or lag.
An ordinary connected idle state may legitimately be dark; keep that policy.

The Sense now acknowledges debounced physical rising edges locally with a short
white overlay only over a dark base colour, including a consumed wake press.
The base and displayed colour need separate caches so expiry restores darkness
even without another host light command. Existing coloured modes take priority;
standby and updater handoff cancel the overlay to retain their dark phases.
This does not alter button actions, sleep timing or sensor/movement timing.
Source tests cover expiry, held input, wake masking, cancellation and clock wrap;
firmware compilation and physical light acceptance remain distinct checks.
If a press still produces no light, inspect power and the physical button path;
an acknowledgement alone does not prove the host completed the action.

## 2026-10-31 — Wireless receipts do not mean flash completion

The reviewed Sense bootloader has eight HCI receive buffers. A successful packet
receipt notification counts received bytes; buffers are freed later by the flash
completion callback. The old sender's ten-packet burst could exhaust the pool
before its first receipt. A bounded-buffer regression reproduced procedure3,
status6, matching a failed physical transfer. This establishes a source defect,
not proof of the exact internal error on that board; a prior successful wireless
transfer did not cover the slower-flash case.

Use one packet per receipt in production and cap explicit burst sizes below the
pool capacity. Derive a finite whole-transfer timeout from packet count so this
conservative path is not killed by the old burst sender's shorter budget. Log
acknowledged bytes at bounded intervals, not every packet. Receipts, complete
CRC validation, activation, reconnect and durable result confirmation remain
separate stages; a queued write is not progress on the board.

A cancelled transfer also accepted a late validation response and could send
Activate after reporting failure. The real transport fixture reproduced it.
All discovery/notification callbacks now reject a finished transfer or another
peripheral, like the existing write-completion guard. Keep this check at the
transport boundary, not only inside protocol state transitions.

A subsequent physical trial progressed to73,600 bytes, then lost its Bluetooth
connection. Fixing buffer flow control did not establish end-to-end reliability.
The bootloader restarts advertising after an external disconnect and supports
opcode7 to report accepted bytes. Retain the exact peripheral and package during
a bounded reconnect, check that count against acknowledged/sent packet boundaries,
and continue without another Start/erase. Keep the original whole-transfer deadline
and final CRC validation. Reject old-connection callbacks until the new byte-count
query is active; cancellation still wins. Simulated full-image/CRC, lost-receipt,
identity and retry-limit cases cover this path, not physical reconnection success.

## 2026-10-31 — Match the bootloader's explicit byte-count reply

SDK11's opcode7 query returns seven bytes: response opcode16, requested opcode7,
success status1 and a little-endian 32-bit count. Its ordinary packet receipt is
five bytes beginning with opcode17. A resume test that reused the packet-receipt
shape concealed an invalid decoder. Use the actual bootloader wire shape in the
fake peer and reject wrong status, procedure, length and out-of-range counts.
The corrected fixture failed before the decoder change and passed afterward.

## 2026-10-31 — A visible passive HUD still needs fresh pointer input

An unheld open HUD permits normal pointer movement. Treating visibility as HUD
ownership replayed a merged 60-reading run into 60 pointer reports, while the
closed HUD produced one. Use the same held/entry/legacy ownership condition as
pointer posting and the click gate. The inert end-to-end program/filter replay
now produces one report in both cases while held scrolling retains its history.
This demonstrates a jump mechanism, not the cause of an unrecorded live jump.
The same check must use this frame's physical HUD-button bit: the queued host
release has not been handled when a merged release frame chooses its policy.
Held history remains intact, but a released frame cannot replay it as pointing.

## 2026-10-31 — Firmware boundaries must discard partial commands

An overflowing line previously reset its length and allowed its suffix to become
a new command. Partial lines also crossed connection boundaries. Discard through
the delimiter after overflow, clear partial input at session/transport boundaries,
and validate the full length before acting. Inert tests compile the actual command
functions, covering oversized lines, invalid suffixes and reconnects. Key removal
must confirm persistent absence before clearing the live key or reporting success.
Automatic offline standby must use the same cancellable two-flash warning as the
manual sleep gesture; a new button press resets the offline deadline.

## 2026-10-31 — Bound the whole updater lifetime, including reconnect setup

A real second disconnect after reconnect must consume a bounded retry; only a
queued old disconnect before a new link is redundant. Gate discovery, subscription,
readiness and writes on current connection/radio ownership, and bind characteristic
discovery to its current service. Repeated subscription success must be idempotent.
A missing receipt now triggers an explicit byte-count query; a single outstanding
rejected packet can use the same resynchronisation path. Keep count bounds, finite
retry limits, whole-transfer deadline and final CRC verification independent.

CoreBluetooth disconnected-write errors can race a validated Activate. Treat those
specific errors as an unknown outcome and use the existing exact-board/version
verification; do not claim installation from the write alone. Keep genuine write
errors distinct. Prevent ordinary idle sleep during a transfer with a scoped process
activity; end it on success, failure or destruction. Defer ordinary receiver shutdown
while an update is busy and honour it once after terminal reporting.

## 2026-10-31 — Put the native-test worker limit in the command

The full check launched many Swift compilers despite a task-local `node` wrapper:
npm's lifecycle executable path bypassed that wrapper. Several compilations then
competed with the live receiver and the user's other apps. Keep
`--test-concurrency=2` in the actual test and check commands and the documented
direct invocation. Verify the running test child count, not merely the shell's
PATH. This avoids test-induced load; it does not identify the cause of an earlier
unrecorded pointer jump.

## 2026-10-31 — Separate a successful wireless write from recovery proof

Receiver166 completed a real wireless update from firmware9 to firmware11:
149,688 bytes, one packet per receipt, full validation, restart and exact-version
Bluetooth readback. The transfer took about eight minutes; calibration, settings
and the private update key were preserved. This proves that complete transfer,
not physical recovery after forced power loss or a dropped link. Reconnect and
lost-receipt recovery remain covered by the fake-transport tests, not deliberate
hardware fault injection.

## 2026-10-31 — Leave follow off after an actual scroll

Ethan reversed the earlier restoration preference: a completed mouse-button
scroll now leaves follow off until the next mouse-button tap. Keep the decision
at the existing release boundary and capture the actual-scroll flag before the
held controller ends. A quiet hold with no scroll is not this gesture and retains
its prior follow choice. Preserve native dragging, short taps, screenshot selection,
lost-telemetry cleanup and duplicate-release protection.

## 2026-10-31 — No synthetic catch-up and no click-position restore

Normal follow had current-only handling, but native and screenshot drags could
still expand one merged radio report into many historical cursor moves. The
real-program test reproduced 60 moves from one report, and 50 moves from a
stalled drag batch. Apply a merged report once and discard late cursor samples;
never select this policy using only the ordinary-follow flag. Ethan also rejected
historical reconstruction for HUD, scrolling and review, so live input disables
synthetic time expansion in every mode. The old expansion helper is retained
only for the offline regression reference; its default is now current-only.

A stop-to-click sends only down/up at the current pointer origin. That helper
uses the newest posted point when macOS still reports our earlier position;
using the raw older position could itself move a click back. It must never use
a stored stop point, hold anchor or earlier trail point. Tests cover that
invariant. Older recordings suggest physical rebound can occur after a fast
sweep, but that does not prove the cause of a newly reported jump. Do not add
unapproved movement suppression or change precision timing to hide it.

## 2026-10-31 — Capture once after a new installation

An explicit ten-minute diagnostic window was not automatically renewed after
a receiver-only installation. The receiver now records the installed receiver
and successfully verified firmware versions in a private receipt and starts one
window per version change. Keep that receipt independent from capture on/off,
so an ordinary restart or reconnect cannot undo a manual off choice or renew an
expired window. Configuration writes run on the existing diagnostic queue,
outside input processing. Tests cover first install, changed receiver, changed
firmware, repeated reconnects, manual off, time expiry and bounded retention.

## 2026-10-31 — Update work prevents sleep; it cannot wake a powered-off radio

A receiver-only installation can complete while the Sense wand is asleep: it
replaces the Mac app, not the board program. Do not describe that as a remote
wake or firmware recovery. Firmware System OFF has no Bluetooth listener.

Ethan requested a temporary special mode while an agent prepares an update.
The private update-work lease inhibits automatic deep standby, persists across
receiver replacement and expires without a continuing worker. Keep its clock
conversion and file reads off sensor delivery. Clearing or expiring the lease
starts a fresh five-minute standby grace period while preserving dark idle; it
must not reset the light-sleep timer or override the three-button manual shutdown.
Unit checks cover expiry, reset, file safety and darkness. Installed status
confirmed activation and expiry while disconnected; prevention of actual
physical standby still needs an awake device.

## 2026-10-31 — Isolate rapid-click comparisons from other fixes

When comparing a reported move-stop-move regression with the pre-rapid-click
behaviour, disable only the live fast-stop shortcut. The disabled controller
matched the original pre-shortcut click deadlines and actions over10000
deterministic transitions. Keep pointer gain, filtering, position tracking and
other controls unchanged so the physical comparison can answer the question.
A passing comparison does not establish the cause of a live jump.


## 2026-10-31 — Cursor-query lag can look like a click or screen-edge regression

- A passive capture at the HID and annotated session event taps found receiver-posted moves already carrying an old absolute origin. In one case a requested -19 px move started from an own position about 0.31 s old, producing a jump of hundreds of pixels. The event had not been changed by the target app. Sensor recordings alone cannot establish this; compare posted positions and deltas too.
- The old `WandPointerOrigin` discarded each own position after 0.25 s. A later report of that position then looked like another input and cleared the remaining history, causing repeated jumps between histories. Turning off fast-stop clicks did not remove the recorded bug. A second path dropped the pre-warp history at recentering while those moves could still be reported.
- Receiver172 keeps a count-bounded history during continuous own posting (1024 points), expires it after two seconds without an own post, and retains pre-recenter points. Passive local/global NSEvent monitors yield to real external movement, including a physical mouse moving onto the same path. Use `NSEvent.timestamp` with system uptime; raw HID timestamps can be on a different clock. Ignore genuinely older external notifications. Remove monitors during stop.
- This history recognises stale feedback; it never replays sensor samples or emits past pointer positions. Clicks still press/release at the latest current origin, never a saved click target. Do not reintroduce pointer pauses, a click anchor or movement suppression to mask stale-coordinate jumps.
- The real-Swift scenario fixture failed eight old cases and passed 22 candidate cases. A model using captured deltas and several simulated cursor-report delays is additional regression evidence, not a physical acceptance test. Keep the observed query-lag problem separate from unproven explanations for why macOS reported those old positions.


## Withdrawn pointer combining experiment (2026-10-31)

- Ethan withdrew the request to combine available movement deltas after reporting jumps under lag. Receiver177 restores a separate native event for each accepted movement, with sequential clamping and button order. Do not reintroduce delta combining as a lag improvement without revisiting this reported trade-off with him.
- Keep the cursor-origin history: it recognizes late macOS reports and prevents an old coordinate becoming the next starting point. It does not replay positions. Recenter and explicit cancellation still invalidate unsent old motion; click code must never warp or replay a saved target.
- The separate-move fixture covers bursts, direction reversals, display edges, native drag ordering, held HUD suppression and click placement. Passing it verifies software ordering, not the physical feel under arbitrary Mac load.

## A quick click must not consume the ordinary click state (2026-10-31)

- The early path shared the ordinary click reset, clearing pending travel and timing. After a fast sweep and early click, a two-count correction then failed to re-arm the ordinary click: the original algorithm clicked at350 ms, while the quick path produced only its120 ms click.
- Keep the ordinary state and deadline intact when delivering the early opportunity. Suppress its later duplicate only if no real pointer movement followed that early click. Hidden sensor residue does not count as another target.
- Keep the original counters and slow-aim decision unchanged. The corrected disabled-fast path matched the pre-fast algorithm over10000 deterministic state transitions; fixtures cover a real correction retaining its normal click and a stationary target receiving only one click.


## Pointer cancellation invalidates pending work (2026-10-31)

- Recentring formerly warped to the centre and then flushed an older pending move. An inert reproduction emitted centre, old point, centre. Discard unsent motion before the warp and post only the centre afterward.
- Use one cancellation boundary for recenter, changed follow state, recording transitions, debug pause/resume and screenshot ownership changes. Clear pending movement and dwell decisions; preserve native button releases, speech and HUD messages. A screenshot's final drag movement still precedes its release.
- Reject device samples older than that boundary and queued raw lines from the prior receive epoch. This cancels work before it becomes native input; it does not retract events already posted to macOS.
- Keep own-position history: it recognises delayed operating-system feedback and is not movement replay. Do not clear it to implement cancellation. No new movement delay or change to gain, smoothing or ordinary click timing was introduced.
- Source-based inert regression checks cover queued movement, dwell cancellation, retained button/speech messages, fresh movement, screenshot order and recentering. Physical feel remains a separate acceptance check.


## Do not keep scrolling against a clear reverse stroke (2026-10-31)

- A synthetic vertical reversal emitted 59 pixels in the previous direction while the existing stroke classifier qualified the new direction. Page scrolling has no native history-swipe phase, so this occurred before macOS gesture handling.
- Suppress only old-direction page output during a strong opposite input, using the existing stroke speed, end-share and turn-angle bounds. Keep the latched velocity for the established recoil classifier, and advance the tick clock so suppressed output is never replayed.
- The first guard used only the absolute stroke-speed floor; it disturbed the shaky-hand speed regression. Requiring strength relative to the previous stroke passed the complete V3 suite. Sideways native gesture phases and pointer motion are unaffected. Physical reversal feel still requires user verification.

## Physical tap timing and opening HUD actions (2026-10-31)

- A short physical Sense HUD tap can arrive late on the Mac. Measuring only the host's interval can classify it as a hold. Reuse the Sense button-frame clock for HUD timing as for the mouse button, including the existing 80 ms marker delay; retain the Puck fallback and existing thresholds.
- A hard opening tap can move the live outline before release. Agentic Mouse owns the eventual quick Switch App action; choose that action explicitly for an opening tap instead of delaying live aiming to protect the initial card. Genuine hold-to-choose still uses the selected card. The no-delay native fixture and physical-clock cases pass; physical feel remains a separate check.
- A timer-driven recenter must not create a receive-turn cursor origin that outlives its turn. Only update that turn's origin when the turn already owns one; retain the normal cursor-history recenter settling. Test both timer and active receive-turn paths.

## Idle telemetry is not missing gyro data (2026-10-31)

- The Sense can report only acceleration while at rest. Preserve its validity flags instead of plotting zero-filled gyro fields as measurements. Keep the last actual gyro value separately from the current connection state.
- A fresh connection heartbeat must not flash the motion chart's stale overlay on and off. Advance the chart clock normally; only a stale connection shows the overlay. Two seconds of adaptive-range history makes small current movement visible after an earlier large movement, without altering sensor or pointer input.
- Native and dashboard fixtures cover timing, validity flags and held readings. A source-only check does not establish physical sensor quality.

## Retain reset evidence before choosing a recovery policy (2026-11-01)

- Unexpected disconnections followed by fresh device uptime establish a restart, not its cause. Host sensor logging does not issue a device reset; a quiet logging-off comparison alone cannot rule logging in or out. Keep failed exercises as incident evidence, not successful gesture references.
- Capture the nRF52 reset-reason register before clearing it, then send the saved mask with identity. Keep the boot event in the same queued message: a separate event can be dropped when repeated discovery queries fill the four-slot output queue. Bound the complete formatter, including both lines, against the actual512-byte capacity.
- Successful legacy Bluetooth DFU jumps directly into the replacement application. It need not set a processor-reset bit, so a zero mask after that update is expected. A zero mask after an unexplained restart cannot distinguish power-on, brownout or another direct application jump. The chip's reset-pin workaround can also clear some combined flags.
- Firmware12's complete wireless transfer and Bluetooth readback were verified with calibration, settings and the update key preserved. The boot event arrived without raw sensor logging. This adds evidence; it does not prove the cause of the intermittent restart or justify installing an unverified watchdog recovery policy.

## Restore the pre-scroll follow choice (2026-11-01)

- Ethan reversed the leave-follow-off experiment. Use the existing captured follow choice when a genuine released scroll ends: on stays on, off stays off. A newer recording-start pause still wins; do not make restoration an unconditional enable.
- Keep taps, native dragging, quiet-stop's disabled experiment and lost-telemetry cancellation separate from completed scrolling. Test both raw-up-first and edge-first release orders, repeated release reports, tiny accepted strokes and the shared chord/legacy release boundary.
- The release samples must remain consumed, rather than moving or clicking during restoration. The focused native fixtures exercise these cases without sending real input.


## Keep page-wheel transport separate from history swipes (2026-11-01)

- Ethan requested the ordinary page-scroll transport again after finding continuous pixel scrolling laggier. V3 vertical and diagonal output now uses the existing wheel-event builder with line units; pure sideways strokes retain native phases so apps can interpret Back/Forward. The stroke classifier, speed curve, fractional wheel travel, reversal guard and output cadence are unchanged.
- Route by the actual stroke velocity, not the rounded tick: a diagonal stroke can produce a zero vertical tick without becoming a history swipe. The inert native-event fixture covers that boundary, cancelled swipes, release, stale tick limits, anchors and debug pause.
- The earlier pointer-core rollback was already present: movement, cursor-origin lookup and event construction match the pre-combining implementation apart from diagnostics. Keep the later cancellation and recenter safeguards; do not add a new queue or claim another rollback changed runtime behaviour. Physical feel under Mac load remains separate from this source comparison.


## Earlier receiver181: remove upstream fine-motion rejection (2026-11-01)

- The Sense direct-output quiet-speed knee erased deliberate slow movements and the subpixel remainder, even though raw sensor capture and angular gesture input retained them. The old 60 ms directional helper was unused, so its comments did not describe the active pointer path.
- Ethan removed that output suppression. The direct path now applies the existing calibrated/orientation-projected rate, 8 ms causal smoothing, sensitivity curve and bounded step without a drift threshold. Remove unused fine-motion helper state; do not replace it with another hidden gate.
- Preserve click decisions separately: stop counts stay identical to the tuned path, and quietForClick preserves the earlier quiet classification without filtering pointer movement. This prevents changing fast-stop click timing merely because slow motion becomes visible.
- Synthetic tests cover small straight and curved motion, accumulated fractional pixels, unchanged gain/axes/held precision, independent click quietness, no stale replay and the legacy Puck filter. Physical drift/aiming acceptance still needs real use; removal is not proof that every tiny movement is intentional.

## Earlier receiver182–183: post-click-only hold (2026-11-01)

- This post-click-only scope was superseded by the continuous-stillness clarification below. Ethan confirmed the unfloored Sense pointer is precise at tiny speeds; his next correction was visible wobble after a successful click, not failed click detection. Preserve that distinction rather than replacing the tuned click decision or adding another ordinary-aiming cutoff.
- A successful automatic click arms a Sense-only hold. Directionally inconsistent small motion is discarded there; larger motion releases immediately, while coherent tiny straight or curved motion can use the explicitly approved 60 ms recent-evidence window. Only the current movement is emitted on release; no saved target, catch-up or movement sum is applied.
- Reset and held operations clear the hold. The existing pointer-invalidation boundary also clears it for follow changes, cancellation and recentering, so a new pointing session cannot inherit the previous click's hold. This clears only post-click state and fractional output; ordinary smoothing and the separate stale-movement cutoff remain intact. The angular gesture stream, gain, click counts and Puck path are unchanged. The classifier keeps at most 16 vectors and removes old evidence by total window duration, including the first sample: retaining one extra sample could exceed the approved window after a direction reversal.
- Inert regressions cover pre-click fine aiming, random-direction rest, tiny curved restarts, prompt larger restarts, opposite-direction window expiry, no replay, held/reset escape and unchanged Puck behavior. Those checks do not substitute for physical post-click comfort testing.

## Continuous stillness and physical button time (2026-11-01)

- Receiver183 only armed its rest gate after a click, so ordinary balanced low-speed wobble kept moving. A synthetic 0.6/0.5 filter-units/second ellipse reproduced both pre-click motion and early hold release. Keep continuous output-only stillness at the previous quiet threshold; do not throw away raw sensor information upstream. A private four-second inferred rest segment replay fell from116 points of travel to3; its hand-state timing is approximate, not a physical acceptance result.
- Tiny direct-pointer movement could be visible while the tuned click path remained at zero under radial slack. A0.7 filter-units/second target move reproduced seven visible points with no following click. Re-arm only from accepted coherent fine target movement, keep the normal200 ms pause and prevent stationary noise from inventing clicks. Inert tests cover repeated precise targets, fast-then-fine motion and uninterrupted fine aiming.
- Sense button edges need their physical timestamps through the virtual UART handoff. Mac arrival bursts can otherwise turn two distinct taps into a double-click, or stretch a real double-click apart. Start the recenter window at the second physical release, expire obsolete pending actions, and always release the pointer router when consuming a recognized release. Do not hold fresh pointer movement pending recenter.
- An age-rejected gyro sample was delivered as nil, which cleared the virtual raw state and reset stillness/smoothing on its next sample. Natural delivery now accepts each valid report once; explicit reset/cancellation cutoffs still discard prior motion. No synthetic history, delta combining or backlog replay is introduced.
- Native screenshot dragging shares pointer conversion but must bypass the rest gate; screenshot selection is explicitly controlled by mouse-button press/release. The Puck and held precision path keep their existing behaviour.
- These are source, inert runtime and recorded-data checks. They do not prove physical feel, identify radio jitter as the sole cause of jumps, or diagnose a hardware fault.

- Follow-up in receiver186: do not reuse the25 ms cursor-displacement cap as the clock for stillness evidence. A50 ms sensor report counted as25 ms could stretch the approved tiny-restart interval to100 ms. Count full sensor duration for the evidence window and permit a coherent restart before another same-sized interval would exceed60 ms; the cursor cap itself remains unchanged. An inert regression covers report intervals from9.615 ms to50 ms.

## Renewable development reachability (2026-11-01)

The keep-awake lease is an absolute expiry, not a timer that renews itself. The historical one-hour renewal after discussion was retired on 24 December. See BUILDING.md for the current transfer-only policy. The parser rejects unsafe files and expiries beyond an hour; ordinary dark idle, manual standby and independent offline sleep remain. Inert tests cover the exact hour boundary, over-limit rejection, unchanged-expiry refresh and automatic expiry. This does not diagnose an unexpected power loss or wake an already-off radio.


## Sensor continuity is separate from host delivery (receiver 188)

A host processing gap above 250 ms previously reset Sense smoothing, continuous stillness and fractional movement even when physical readings remained continuous. An inert probe using the real input preamble and filter reproduced different output for the same readings after a 400 ms host stall. Carry the already aligned per-line sample time into the raw handler and screenshot path; use it only for continuity. Retain host arrival gaps for delivery diagnostics and the legacy Puck fallback. Genuine sensor gaps and explicit reset flags still reset. This does not establish the cause of every physical jump or solve operating-system output backlog.


## 2026-11-01 — Chained fast clicks and Notification Center holds

A completed fast click must consume travel and eligibility but keep the last real sample timestamp. A full reset discarded the first movement of the next immediately chained stroke: identical 40-count strokes alternated quick and ordinary timing. Mode cancellation still forgets that timestamp, and actual sample gaps still invalidate brisk evidence. Preserve ordinary dwell counters and timing.

On current macOS, a real notification exposed AXNotificationCenterBanner or AXNotificationCenterAlertStack; only testing the older AXNotificationCenterAlert missed it and fell through to its scroll area. Recognise the observed subroles only for the Notification Center owner. Keep widgets, unknown answers, late answers and released holds scroll-safe.

Ethan superseded the older recording-start follow pause: recording transitions now change only recording feedback and status. Preserve current pointer, drag, screenshot and rest ownership through start/stop and deep-standby restoration. Earlier recording-pause lessons describe the previous policy.


### 2026-11-01 — Visible stops, HUD terminal ownership and reversible Sense rate reporting

- Receiver186–190 let accepted sub-pixel fine motion keep renewing the click veto even without a visible pointer step. Receiver191 bounds that extension relative to the last visible step and restores fast-stop quiet evidence for an invisible low-speed tail. Ordinary200ms precision timing, pointer gain/output and Puck behavior are preserved; this is separate from any later repeat-click amendment.
- Native333 handles a terminal already consumed by an actual adjustment before the plain-tap-unlock branch. Otherwise a brief used hold could both adjust and unlock a dotted wedge. An unused tap still unlocks.
- The original Sense's LSM6DS3TR-C supports nominal ODR up to6660Hz, but the installed library's switch ends at1660Hz and falls back to104for unsupported settings. Use verified register readback for experiments and retain the lower range bits. Never label configured sensorODR as native pointer-event throughput.
- Runtime rate changes can be reversed with R104 without flashing. They do not change startup104, gain, power-mode choice, radio setup or updater. Installed short measurements saturated around1400readings/s represented in~230Bluetooth reports/s above1660Hz; do not present6.66kHz as the acquisition or cursor rate.
- Input fixtures extracting postPointerMove/senseLine must supply the passive experiment counter as a no-op collaborator. Do not alter real motion routing to make a fixture compile. Screenshot HIGH parity must use real pointer action routing and ordinary flags0, since screenshot samples may legitimately carry HUD-only flags4.


### 2026-11-01 — Sense settled first click and still repeats (receiver192)

Ethan clarified that a first click should remain prompt even after slowing near the target, tiny nearby targets should rearm promptly, and a completely still pointer should repeat at the earlier300ms interval. The settled shortcut observes the existing direct-path stillness gate for60ms of fresh rest; it never changes pointer output. The existing brisk-stop shortcut and200ms fallback remain. Sense enables repeats on session start and clears that option on teardown; Puck and screenshot settling remain single-shot. A coherent fine restart cancels an old repeat before the first whole pixel, so accepted tiny aiming does not click the old target. Tests at104and240updates/s cover stopped approaches, nearby targets, balanced tremor, slow lines/curves, missing readings, mode cancellation and post-scroll recoil. The original 191 first fix is independent of the later repeating-click amendment.

### 2026-11-01 — Stationary repeats are separate from a new nearby target

Ethan liked Receiver192 initial and nearby-target clicks with the active high-rate experiment, but superseded its300ms uninterrupted-repeat spacing with about one second. Receiver193 changes only the Sense repeat interval to1.0s; settled/brisk/ordinary initial-click decisions and cancellation remain identical. Test a tiny retarget well before the pending stationary deadline to prove that increasing the repeat interval does not make a new target wait. Test late timers with fresh reports separately from missing telemetry: a late timer emits once and schedules from the actual click, while stale input ends the chain. Preserve the exact accepted software/rate combination as a checkpoint without claiming an unmeasured cause.


### 2026-11-01 — Consume the clicked stroke before qualifying another quick target

A quick Sense click left its original travel armed. A few non-coherent settling pixels could then reuse that credit for another settled click, producing rapid double/triple blue acknowledgements. An inert regression reproduced three extra clicks from one original stroke and three sub-threshold tails. Consume the Sense stroke's counters at its actual quick click; only fresh ordinary travel or accepted coherent fine target movement releases the duplicate guard. Keep the ordinary cleanup deadline so invisible settling cannot cancel the one-second repeat chain permanently. An initial candidate that reset the entire state immediately failed that stationary-repeat check at240Hz and was corrected before installation. Pointer output, smoothing, sensitivity and all timing constants stay unchanged. The single-shot/Puck path keeps its existing small-correction rule. Source checks distinguish first/nearby clicks, separate brisk chains, stationary repeats and unqualified tails; physical blink feel remains a separate acceptance check.


### 2026-11-01 — Precision clicks, applied experiment state and native release boundaries

Sense rest must use the same configured precision pause as the ordinary click path. A separate60ms settled shortcut had accelerated slow deliberate approaches to about87ms in an inert trace; the recovered instruction restored the200ms pause even after a long slow move. Only the existing distance/speed-qualified brisk detector earns the fast opportunity. Tiny accepted new targets still arm a precision click, and one-second stationary repeats and the spent-stroke guard remain separate.

Tap to click is an opt-in Sense ControlV2/V3 experiment. The native receiver owns its exactly-once mouse-button click; the bridge only preserves follow and suppresses its old exit action. Gate both pending and newly armed automatic clicks, keep physical-time double/triple recognition, and consume a quiet hold at the existing220ms decision only after actual held samples prove that duration. A delayed short physical release cannot become a quiet hold from Mac time alone. Real scrolls, native drags, screenshot ownership, V1 and Puck keep their existing paths. Requested and applied mode are separate while a hold owns input; display the applied state, explain unsupported controls, and apply a pending request at release.

A genuine horizontal V3 release can occur between20ms wheel ticks. Preserve only that fresh unfinished interval before the native ended event, capped by physical release time; refuse stale, cancelled, vertical, diagonal, V2, chord and already-ended tails. Inert tests cover249/259ms releases and phase order. Navigation feedback acknowledges a sent native gesture, not accepted browser navigation; its diagnostic records native pixels, fixed anchor and the foreground app without pretending the app under the anchor was identified. The input-path badge names the actual macOS-event backend and does not advertise an unavailable virtual mouse as active. Physical click, hold and browser-navigation acceptance remain separate from these source/runtime checks.

Installed review exposed a race before native dragging starts: a quiet-hold timer could consume a positively classified drag target before the next held raw frame. Test that interval explicitly, and restrict quiet-stop to the scrollable/unknown lane. A generic AXWindow is still not positive title-bar evidence; retain the safe fallback and the explicit tap-then-hold drag route.

The first broad run also caught a real Puck payload budget regression from redundant Sense hold-light state. Derive that light state from the existing manual-click flag and follow choice instead of storing another flag and resets. Keep the storage guard unchanged: current generated code is 40,261 bytes, plus 160 bytes of file overhead and a 512-byte calibration reserve, within the 40,960-byte budget. Five older extracted-method fixtures additionally needed explicit disabled-mode bindings and the updated startup command expectation; retain their initial failures separately from the corrected runs.

### 2026-11-01 — Source Choc geometry, load-path joints and slide-on carrier printing

The carbon-rod R4 holders use pinned KiSwitch community STEP models cross-checked against Kailh CPG135001D01/CPG135001S30 drawings. In their PCB top-view axes the pins are at (0, 5.9) and (5, 3.8), the flange underside is Z2.25, and the socket bosses face the switch above its flat back. The inherited hand-modelled reference in R1–R3 used a mirrored pin view and reversed socket support geometry; its passing checks do not establish bought-part fit. Preserve those historical files, and recheck the separate full-wand interfaces before printing rather than silently changing their snapshots. R4 documents source authority, older/newer socket dimensions and a conservative maximum-size sensitivity sweep; this is not manufacturer-certified CAD of a purchased batch.

One manifold body does not establish every intended load path: a front rail missed the outer seats by about 0.05 mm while a weaker rear detour kept the carrier connected. Check positive overlap at intended joints, keep flat flange-bearing lands, and keep a common print face. The corrected carrier adds deck bridges and deep thin webs while retaining the key centres and separate R2 sensor STL. Actual PETG slices need effective process/object support settings and labelled floor enforcers; automatic slicing success alone missed unsupported starts in an earlier candidate. Audit actual model beads, support-backed layer starts and source/export hashes. Historical R4–R12 policy accepted supports in open seats and short through-ring bores as removable. Superseded by the 2026-11-05 printability lesson below: that assumption did not establish removal access or a usable opening, and support intrusion must fail an unobstructed-space check. Physical fit, cap travel and breaking strength remain unverified until the included coupons and carrier are tried.

Ethan later clarified that the carrier must remain adjustable up and down the rod with light friction, with the index finger underneath its width. Codex and Opus selected a removable internal liner in one ring, leaving the remaining bearings free, instead of bonding the carrier to the tube. Four unused hanging outer corner legs and unused left floor spurs were removed; the remaining connected body, positive load-path joints and bought-part clearances were rechecked. Extra curved support and an underside shell are deferred until a real grip trial. Print orientation can collapse seam triangles during STL float32 rounding even when the assembly mesh is manifold: normalise that rounded mesh, bound the volume change and prepare the print project from the exact final normal STL. This does not establish a physical friction force or comfort result.

### 2026-11-02 — Compact carrier spacing must move supporting geometry too

Reducing only the carbon-rod carrier's key centres left fixed deck/web and upper-brace coordinates intruding into bought-part space. R5 derives the deck bridges and webs from the lower pitch, follows the upper row with the rear brace ends, and puts those inner braces below the socket backs. The front battery rail limits the upper keys' inward travel: retain the conservative cell reserve and check every socket against the complete carrier, including the maximum-size sensitivity model. The delivered 18.5 mm lower pitch, 47 mm upper span and 20.5 mm row spacing reduce every pairwise key-centre distance relative to R4; the illustrative cap envelopes retain 1.9 mm minimum separation. These CAD and sliced-clearance checks do not establish real keycap fit or thumb comfort.

The accessory viewer's old vertical limit was deliberate pitch clamping, not a mesh problem. Continuous quaternion orbit also needs a rotated camera-up vector and camera-relative pan; lifting the clamp alone leaves pole flips. Keep the legacy shared input unchanged for other viewers. The accessory controls preserve the inspection camera on visibility/design changes, use a separate Frame action, and package their new shared input/UI modules in every importing revision. Check full turns, restored toggle pixels, toolbar shortcuts and the actual narrow document width: an intrinsic canvas width can overflow a one-column CSS grid unless the viewport can shrink. These viewer changes do not change the print meshes or establish physical fit.

### 2026-11-02 — Compact overall envelopes need assembled collision checks

Keep stock-tube length, cut-tube length and total assembled envelope distinct. The three-key R6 reference reaches 180 mm overall with 174.5 mm of tube and a provisional 5.5 mm wire-end envelope; that last allowance is not a measured cable bend. At the earlier 100 mm cap-edge placement the carrier/battery intersects the tip frame, board and USB reference. Even 90 mm still intersects the printed frame. Moving the cap edge to 85 mm clears the currently modelled parts without changing the three-key pitch or print interfaces. Check the complete exported assembly, not just each printable part. The remaining 2.05 mm frame gap and 6.35 mm connector-body gap do not establish external USB plug clearance or physical grip comfort.

The assembly blueprint composes actual CAD parameters, archived slicer estimates and export hashes. Keep real unknown mass, centre of mass and hand pivot as unknown; a key-cluster edge is not a hand pivot. Source each supplier reference once, identify related variants and keep it separate from measured hardware. Regenerate the mechanics report and figures from those canonical inputs, then use the read-only provenance check to reject stale derivatives. Rotational inertia is a mechanical quantity, not damping or a measured steadiness score; a user-selected length and a conditional objective must not be presented as a universal mathematical optimum.

In the [R144 keyboard layout](hardware/carbon-rod-holders-r144-left-keyboard/), rotating the fitted handheld Wand kept both modules on one side of the joint. A rigidity check alone passed. Check the full mesh extents along the tube and project each mounted module onto the moving rod axis relative to the ball. Check the fitting order too. The sleeve must slide on before the cable clip and XIAO block that end. The reference poses do not establish balance or wiring slack.

Check pointing against the keyboard as well. Project each module from the ball onto the rear-facing axis of the case. The XIAO must be beyond the pivot and both keys on the user’s side. A correct parked layout can still swing backwards. Check the release path separately because the hook opens towards the user.

In [R145](hardware/carbon-rod-holders-r145-easy-swing/) the XIAO end exits the hook directly, keeping the ball seated. Check the motion from the first frame, including release from the hook. A clear path at the final angle can hide lifting the ball out of its seat. The sleeve and clip have their own `keyboard` kit in the same guide. Check the print archive with `key_kit.py check … --scope keyboard`. The leads shown at each module are local stubs. Check the actual end-to-end run and slack separately.

### 2026-11-02 — Spring clips need free arms after the complete frame union

R7 replaces the carbon-rod holders’ closed bearings with nearly closed, end-loaded C clips. A visible slit alone does not make a spring: mirrored battery roots and a nearby end rail still joined the lower arms. The rear variant now routes its roots outside the arms and moves its far clip 3 mm along the tube. Check both an open slit and the absence of extra frame material around the lower curved arms after the final union, for every variant. Removing an old sensor hoop can also detach its replacement; verify positive upper-root connections and one closed exported body.

Keep relaxed interference separate from assembly clearance: R7 has a 7.9 mm relaxed bore for a nominal 8 mm tube, while the rigid frame retains its 8.4 mm corridor. A mathematical 8 mm expansion check does not establish elastic force, fatigue or physical fit. Print the carrier and sensor coupons in the integrated parts’ layer orientation before choosing preload; laying a C flat on the bed tests a different layer direction. Verify the final normal STL and sliced model paths separately from the source geometry.

### 2026-11-02 — Reversible carbon-rod modules need independent retention and axis-based labels

R8 separates the battery from the five-key frame. Reverse the key layout with a 180-degree rotation about its face normal, never a mirror: mirroring would reverse the sourced socket handedness. Name ends by the three-key and two-key rows, since screen above/below changes with the inspection angle. The viewer consumes CAD-generated placement values instead of maintaining a second position formula. Keeping the modules on separate axial intervals preserves clearance throughout a battery roll; it does not establish a collision-free route through an installed key frame or past connected wiring.

Putting the battery clips inside its footprint and removing projecting tape eyes reduces that cradle to 34 mm long and 26.4 mm wide. A 0.25 mm floor rise leaves 0.3 mm over the clip crown. Check free lower arms after the final cross-rib union, and keep tape around the cradle rather than the sliding carbon tube. A removable brim entered the open battery reserve in the first slice; the final no-brim battery object passes the bead and layer-start audit. Softening rear seat posts also enclosed a tiny Boolean seam at a load-rail corner; a bounded 0.02 mm replacement cut removes it while retaining strict one-body and positive-joint checks. The final mesh, bought-part routes and sliced paths are verified separately. Neither those checks nor either model's ergonomic opinion establishes hand comfort, twisting resistance, tape retention or physical sliding force.


### 2026-11-02 — Compact side keys, external leads and a battery end gate

R9 removes the battery-driven inner braces and thumb crossbar and aligns both rows at X ±18.5 mm. The former upper-key free-tip probe now falls inside the continuous three-key rear load rail; distinguish an exposed unused tip from an intentional joint before removing material. The five sourced socket paths, flange lands and connected rail joints remain checked after moving the keys.

A battery cage needs the complete pouch loading path, not only seated clearance. The end gate's guide cuts must be applied after the side-rail union; a rail initially refilled the bottom of the guide and blocked an otherwise clear gate. Keep gate wedge interference on the external guides, outside the pouch reserve, and distinguish an idealized fitted-route check from measured insertion/retention force. R9 keeps an open roof/floor, split far stop and external wire corridor; USB points toward +Y. Exact solder bends, physical retention and sensor-axis calibration after assembly still require real-part acceptance.

### 2026-11-02 — Thumb clearance must include the printed inner edges

Keycap spacing alone overstates usable thumb room: a sourced socket floor and rounded load rail can reach farther inward. R10 derives the side-key spacing from that actual reach, then checks a complete 30 mm rectangular rest region above the rod crown against the final frame and bought references. Population thumb statistics motivate an allowance; neither a male sample mean nor this geometric check establishes individual comfort. Keep the inner area open rather than adding a shelf solely to fill it.

Moving the diagonals outward exposed microscopic enclosed negative-volume seams at replaced post corners. A small rounded floor foot below the socket recess closes them; final one-body, bought-part, loading and slice checks still apply. Define battery-above as positive tube Y independently of key rotation. Turning the cage entry toward the tip keeps the complete cell loading route clear of the keys at the normal gap.


### 2026-11-02 — Keep average-thumb clearance distinct from larger-thumb allowance

R10's 30 mm minimum opening used a 28 mm design thumb plus 1 mm each side.
It was rejected as too spread out. R11 uses the same study's 24.4 mm male
sample mean plus 0.8 mm each side, deriving X +/-23.5 mm side-key centres and
26.4 mm actual centred frame clearance. This restores the earlier R8 side
spacing while retaining the compact R9/R10 frame and above-keys battery.
The allowance is a design choice, not a universal average or personal comfort
measurement. Preserve final frame, socket-route, one-body and slice checks.

Revision-specific preview links kept users on older models. The current
holder viewer now reads a generated revision-and-scene-hash pointer at one
fixed address. Normal scene generation updates it atomically; rebuilding an
older archive does not replace a newer current model. Returning to the tab
checks the pointer without reloading an unchanged inspection camera. Keep
the archived viewers available for deliberate comparisons.

A viewer left open can stay stale without a new focus or visibility event,
especially while its embedded model owns focus. Check the generated pointer
regularly while the page is visible and stop those checks while hidden. An
embedded source-attribute update left the old model painted during testing;
refreshing the same permanent page on a changed revision/hash loaded the new
model correctly. The unchanged-hash check preserves the inspection camera;
checking files never delays input.


### 2026-11-05 — A sliced hole is not clear while support fills it

The R12 carbon-holder checker excluded `Support` feature types from its pass decision. Its committed report therefore passed while recording support in every rod bore, all five switch/socket seats, the battery reserve and PCB space. A later physical blocked-hole report overrides that old readiness claim. The exact printed file, printer settings and removal outcome were not recovered, so support fusion remains a plausible cause rather than a proven physical diagnosis.

Count model, support, interface, transition, brim, raft and explicit CAD-helper beads in every working space and complete loading/removal route. The R13 checker also rejects the preserved R12 archive as a negative control. Keep a disclosed support-obstructed cleanup exception distinct from an unobstructed pass. A blocker only changes contact generation; normal columns and tree branches in local trials still traversed working spaces.

The physical R51 trial exposed a second route to the same failure. Its new hinge and wire checks passed while all four outer switch wells filled with support. Checking the sent toolpaths against the bought switch locations found support, interface and transition paths in every square opening. Carry the original switch and socket checks forward when changing the carrier or its supports. [R51 regression measurements](hardware/carbon-rod-holders-r52-snap-seat/exports/r51-key-well-regression.json)

Changing rod-axis orientation clears circular roofs and puts spring bending in the layer plane, but creates broad partly backed clip/floor starts. An island-only check can miss these. Review actual layer sections and paths, including print-helper starts, contact gaps, bridges and exterior removal access. Ordinary model-body CAD helpers can keep their paths outside bores; their real extrusion and whole-print starts still need checking. Numeric guards, slicer warnings and a successful exit are separate evidence. Exact populated-board underside dimensions, physical PETG sag, helper removal, strength, fatigue, retention and comfort remain trial-dependent.

Credit backing only from actual lower beads directly under the feature, with the measured layer-grid gap. A nearby sideways bead or two empty layers was falsely accepted by the earlier broad search. Scope a close-contact exception to the space below its first face; otherwise another printing aid can restart against the top of that same member. Subtracting a near-identical analytical clip from an exported float32 solid left microscopic films that wrongly erased a support cap after expansion. Broad containing contact regions avoid that numerical classification error without changing the physical clip.

An apparently bed-connected 3D aid can contain a branch that starts in air and only joins later. Bound its per-layer growth and check the actual complete print. Sensor fixed diagonals also start before their C face; backing only the C face left that earlier wide path unsupported. Keep snapshot-specific decisions for every broad overhang and weak point, and require small fit trials plus complete-part trials for actual height/load paths. These checks are reusable process evidence, not physical strength acceptance.

After reorienting a joined part, scan the complete intervening layer sections between each loaded body and its anchors. Chosen rim and joint probes missed the upper keys' 2.76 mm² connection across layers; a thick nearby joint did not bypass it. Fixed outboard rails preserve the bought interfaces while increasing that geometric connection. Check both the whole section and each intended rail using actual printed bead footprints; neither a larger area nor a chosen threshold establishes breaking force or fatigue life.

Previous-layer mesh sections can contain a sliver the slicer never printed. Derive backing from actual previous-layer bead footprints and evaluate new actual extrusion against it. The eight layer-audit regressions include a printed post beside an omitted sliver followed by a bar. Include the maximum socket's full loading route in both reinforcement keepouts and path checks. Bind every project's visual receipts and images, including coupons and standalone full-size trials, to the actual delivered project; a main-project freshness check alone missed an old coupon contact sheet.


### 2026-11-06 — Compact pyramid revisions need effective viewer and neighbour checks

R14 centres two upper keys above three after the outboard pair was rejected for twisting during pressing. A changed layout can put an old exposed-tip probe inside a legitimate neighbour post; check the offending seat itself and separately verify complete-frame hardware and moving-cap routes. Keep independently swept cap envelopes and a stated provisional play allowance distinct from measured bought-cap dimensions or comfort. A full lightweight carrier trial preserves the staggered neighbours, actual row joints and print height that a cropped central coupon omits.

A correct default in scene parameters did not select the UI control: the inherited renderer read the first HTML option. Derive the initial selection from the canonical parameters and inspect the effective generated control. The inherited renderer also still described the superseded wide thumb opening. Bind the effective renderer and HTML to the viewer receipt, not only CAD and JSON, so a display-only correction refreshes the permanent viewer too. Preserve archived revisions; HTTP/source checks are not a manual browser or physical trial.

A count of directly-beneath beads does not measure the covered fraction. R14 measurements found about 35% backing of the left upper initial floor patch and 64% on the right, despite a valid one-empty-layer gap on both. A single chosen section could misleadingly suggest the right floor was fully backed. Record conservative actual-bead area and residual patches across the whole starting face, with an explicit physical sag check; retain gap and sideways-separation checks independently.


## Follow entry belongs to physical release (2026-11-06)

A short mouse-button entry now leaves latched follow off throughout the press
and enables it only on release. Sensor ownership must stay separate: held
precision, scrolling and explicit dragging still need fresh readings while that
follow choice is off. Keep the held pin in motion/sleep eligibility, including
when HUD/review closes, without inventing another follow-on edge. Cancellation
clears the pending entry. Readable and compact bridge fixtures cover the edge
order, Sense raw flags, manual-click mode, held controls and sleep restoration.
The unchanged exit, click and shortcut timing remains in its existing owners.


### 2026-11-06 — Tight joined frames and a recessed print-bed face

Tighter neighbouring key frames can refill a bought interface after individual seats were cleared. Cut the complete switch, nominal/maximum socket and loading-route spaces from the final joined carrier, then recheck every key and all 20 bearing lands. R15's exact geometry and all-bead reports exercise this boundary; cap size/play and physical fitting remain separate.

Recessing the finger-contact front also moves the carrier's print-bed face. Remove obsolete front starters and cut tabs, adapt later floor aids to that new start, and rescan actual gaps and complete printed load paths. R15's centre spine/right-wing replacement avoids the old taper becoming a steep helper overhang. A shallower front and passing section screen do not prove equivalent bending capacity, comfort or fatigue; inspect actual old/new front and side exports and use the complete carrier trial.

The first independent R15 review found that the illustrative rectangular cap had its axes reversed relative to the sourced switch's stem-post axis and supplier underside photo. Correcting that reference changed the spacing trade-off: rows could move closer, but the sideways centres needed to widen under the retained provisional play allowance. Supplier-family dimensions and photo proportions do not verify the bought cap. Measure it mounted, including sideways movement, before printing; do not describe a reference gap as a measured real gap.

Partial backing percentages hid the initial upper-left floor's 5.15 mm free tongue and its long period as a separate printed island. The revised rear spine joins both upper floor fronts before they start; the actual trial retains only the lower outer floor islands. Record unsupported spans, island duration and the real prior-layer plastic as well as area coverage. R15 also moves named helper contacts away from slicing mid-planes and checks their phase explicitly; this reduces boundary sensitivity in the checked 0.2 mm recipe, not uncertainty about other slicers or physical release.

### 2026-11-06 — Bound geometry queries and the whole command lifetime

The trimesh triangle-ray backend builds candidate triangle/ray lists and then expands arrays for those pairs. Point-grid size alone is therefore not a memory bound. Split contains/nearest-point work by both points and triangle candidates, retaining every result and tolerance; prefer equivalent exact sections for planar comparisons. A foreground tool timeout can leave a calculation running in the background, so it is not proof of termination and must not be followed by an overlapping probe.

A detailed socket at 189 sampled loading poses also made a monolithic 3D union exceed the temporary guard during R15 regeneration. An exact per-pose representation avoids materialising that enormous envelope: subtraction distributes over the complete poses, as do layer sections. Preserve every pose, hardware shape, tolerance and label, and independently check every pose against the exported model. That source change exported the complete four-part CAD in about 18 seconds with about 547 MiB measured peak on the worker; this is resource evidence, not print or physical acceptance.

The job runner holds one host-wide lease and cleans up on timeout, cancellation or leftover background descendants. Take a fresh child snapshot after leader exit, retain the lease in the direct child, defer cancellation until its handle is saved, and prevent a second signal interrupting cleanup. Complete-result query batching and the tiny real-library fixture preserve classifications and nearest-point results. Ethan rejected the temporary hard RAM limit and pressure-based refusal; they were removed. Resource prevention belongs in the actual allocation/ownership paths and viewer disposal, not an artificial RAM threshold. The earlier panic's missing PID-to-command stack still prevents a unique causal attribution.

### 2026-11-06 — Numeric loopback startup does not need reverse DNS

A synthetic Mini debug-server test timed out before reporting its listening port. A six-second faulthandler probe showed the main thread in socket.getfqdn, called by HTTPServer.server_bind after the socket bind. The server already uses the fixed numeric loopback address. Reuse TCPServer.server_bind for its socket options and bind, then set server_name/server_port from the bound numeric address rather than blocking on a reverse lookup. The focused suite covers forced DNS failure, real ephemeral binding and the existing read-only/privacy endpoints; all twelve cases passed. This source-tool fix does not start or restart an installed receiver or a paused monitor.


### 2026-11-06 — Two neck tracks do not mean a solid-filled section

A mesh neck around 1.37 mm thick can slice as two 0.42 mm walls with an internal interval around 0.53 mm wide; a count of two tracks does not measure plastic coverage. A median-width envelope can also understate the extent when thin gap-fill and ordinary walls are mixed. For a named questionable layer/ray, use actual feature widths and footprint unions, preserve the full parser state and disclose hollow sections as physical-trial risks. R15's four-ray check used existing exact G-code and native sections; it did not require a dense mesh point grid or a new strength claim.

### 2026-11-08 — Real contact outlines, rotated holes and cooling readback

Self-improved — verified R16 draft review: a rectangular PCB reference credited support and stop engagement inside the official nRF52840 board's rounded corners. The supplied outline is 20.955 × 17.78 mm with approximately 1.905 mm corner radii. Independent outline calculations and actual-bead inspection found lost ledge contact within the available board movement. Conservative boxes are useful clearance reserves, but are not contact proofs. Check the real contact outline, pads and stops throughout the movement permitted by the actual stops; preserve a separate conservative electronics keepout when needed. The plain-board CAD does not establish the fitted Sense underside or header configuration, and this digital discrepancy does not establish the cause of an earlier physical break.

A global print-up teardrop direction can approach a locally rotated lightening window differently. Four R16 key templates retained a 1.2 mm strip while the rotated key had approximately 0.79 mm. Measure every final rotated interface and its surviving printed material rather than copying a template minimum into the report. A local strip width and a whole-layer section answer different questions; neither establishes breaking force or fatigue.

Slowing an opening roof can also change its cooling. In the checked Generic PETG recipe, longer layers exceeded the 30-second cooling threshold: ordinary gap fill received 40 percent part fan while paths tagged as overhangs or bridges received 90 percent. Read actual speed and fan state per affected extrusion feature after a local recipe change. Do not describe all unsupported paths as receiving bridge cooling, or infer absence of physical sag from those commands.

### 2026-11-08 — Separate an upper print failure from its later bed release

Self-improved — the R16 brimmed retry recording showed the battery lattice becoming
ragged while its base was still in place, followed later by the whole holder
moving away while its wide brim remained. A clean part-shaped opening in a brim
does not by itself establish a fractured model joint or the initiating cause.
Check the earlier layers and distinguish brim-to-bed adhesion, part-to-bed
adhesion, the brim/part seam and the part's upper load paths. The exact printer-run
G-code and fracture surface were not recovered, so nozzle contact, curl and the
initial break mechanism remain hypotheses.

R17's checked replacement uses a continuous battery channel and labelled fused
bed-anchor necks outside the working spaces. Its actual-bead audit checks every
neck layer for a continuous connection and the gap everywhere else; it does not
infer attachment from brim width. Keep anchors distinct from functional parts,
provide cutter access on fixed faces and do not load flexible clip arms during
removal. Re-run the exact slice and reload checks after recipe changes: the late
0.6 mm travel-lift change had invalidated the earlier slice receipt even though
the meshes were unchanged. These digital improvements do not prove adhesion,
cleanup, strength or physical fit.

R100 provided a recorded example with the exact slice available. The carrier rocked before it fell while the round brim stayed on the plate. The native first layer contained about 117 mm² of functional carrier and 2,446 mm² of brim alone. The carrier-level brim gap was zero even though the global profile specified 0.10 mm. The revised fixture has continuous roads from the carrier into each of its four cut sites. The recording does not identify the first force, and sliced connections do not establish removal force. [Carrier-only R100 trial](hardware/carbon-rod-holders-r100-raised-touch-hinge/README.md#carrier-only-stability-trial)

The stabilized R100 carrier completed all 329 layers with its visible feet and braces still attached. This is one successful attachment trial, not proof of release force or assembly fit. Fine stringing remained and needs clearing before the hinge, rod and board openings are tested. Preserve the four accessible cut sites and support the shell during release instead of levering on the functional hinge.

The R17 trial completed, but physical cleanup failed: Ethan reported breaking the
XIAO holder while removing its base, and the battery base was also too difficult
to remove. The main anchors used six 2.2 mm wide necks, fused through four 0.2 mm
layers. This establishes an unsuccessful removal design, not a measured break
force or a unique fracture cause. Review removal as a load case: keep narrow,
accessible sacrificial connections on strong fixed faces and check their actual
printed sections. A connected anchor is not automatically a usable anchor.

R18 then completed all 178 layers with no printer error. Ethan reported that both
holders work and neither failed this time, but the assembly feels heavy, especially
at the tip. This supports preserving R18 as the successful print baseline; it does
not prove the solid webs are necessary or establish fatigue/strength margins.
For lightening, compare each holder under matching sliced settings and keep
helper/spacer plastic separate from installed structure. Opening a back panel
must retain connected, printable load paths at both rod rings and the tested
component/retainer interfaces. Catalogue dimensions remain distinct from measured
battery/board fit.

Opening a solid back needs per-member checks, not only a watertight mesh or total
layer area. R19 review found crossbars closer to the solder-pad rows despite a
passing generic board envelope, and retained anchor sites beside newly cut
windows. Check the actual populated pad rows and the fixed material behind each
sacrificial tie after every local cut. Keep solder protrusion unmeasured until a
real assembly establishes it.

Assembly checks must identify the approach end, not just the seated pose. R20's
guard clears the key holder from the open hand end but collides with its rings
from the opposite end. The original 19 mm route covered only the hand-end final
approach; the later 0.25 mm, 60 mm route and dimensioned animation make the end
explicit. A nominal 0.3 mm stop gap is not physical fit proof. Show blocked
approaches without animating through them, and keep unmeasured surrounding
modules and wire routes explicit.

R20's guard also passed a whole-layer area screen while seven separate members
relied on narrow end rims to transfer load. Check the connecting rims and each
root, not the sum of those islands. Likewise, six individually bordered key
windows aligned their cuts through the same eleven layers: inspect material
loss along the print direction as well as the margin around each hole. These
were digital review findings, not observed physical fractures.

A widest inscribed core is not a minimum neck thickness. List narrow ligaments
separately, and do not compare a locally braced member with a whole holder as a
claim about relative whole-body stiffness. Similarly, retaining a ring's bore
and section does not preserve its spring force when its bonded support changes.
These geometric screens do not establish printed strength or fatigue.

The user confirmed that the battery moved vertically inside its holder, rather
than the holder moving on the rod; the awkward projections were the removable
end gate's legs. Preserve the accepted length/width fit and replaceable access.
The inherited 4.9 mm bay leaves at least 0.6 mm over the protected LP402025's
4.3 mm maximum drawing thickness. Removing that play must not require squeezing
the pouch; the actual bought pack thickness remains unmeasured.

An envelope around a solder fillet is not a complete wire-exit check. R17's first
top-bar draft ended its pad-side keepout 2.4 mm above the PCB and put the bar at
2.5 mm, across pads used by the current pin plan. Passing that finite box did not
establish a path for the real wire bend. Check a continuous exit to the external
wire route, the populated-board loading motion and retainer removal with wires
present. Keep actual solder/wire dimensions and unassigned prototype pins
explicitly unknown rather than inferring them from a bare-board STEP.

The final GUI reload silently changed 0.6 mm Normal travel lift to 0.4 mm Auto.
Read effective GUI values and audit its actual re-sliced paths before sending;
a prepared archive's embedded settings alone do not establish the sent recipe.
A GUI save/open transition also left the checked source archive as a model-only
file without G-code. Restoring its exact hash recovered the reviewed source.
Keep the immutable checked archive separate from Studio's editable working
layout, and bind the final exported print paths independently before sending.
This observation does not establish which Studio save path caused the overwrite.

Studio's sliced-file export can omit source meshes and object-instance mapping.
Use the reviewed geometry as an explicit expectation, verify path placements and
map actual object IDs, rather than treating absent meshes as a successful check.

A narrow bed-side relief can make a spring arm disappear on layer one while
later layers still print. The broad-overhang detector missed R17's short 3.5 mm
second-layer retainer bridge. Independent review exposed it; keep that detector
limit and the accepted physical trial condition beside the passing receipt.

### 2026-11-09 — R19 completion, surface quality and ring appearance are separate

Ethan reported that the corrected R19 print completed successfully. He observed
more fine fluff on the XIAO holder than on the battery holder and a comparatively
thin-looking XIAO rod ring, while board fitting was still underway. This establishes
print completion, not full cleanup, retention or strength acceptance. Fine hairs
suggest stringing, but no photograph or filament-moisture measurement established
its cause. Do not encode a hotter recipe as the solution from this description.

The actual CAD uses 2.4 mm bands at both XIAO rod rings; only the near ring adds
the inherited sloping print lead-in skirt. Compare the band separately from that
extension when explaining apparent ring width. The hoop's triangular lightening
openings are also separate from the side grooves used by the removable keeper.

### 2026-11-09 — Assembly playback shares controls, not model instructions

Self-improved — the R19 assembly guide reads the actual exported assembly meshes
and derives its board pivot, tilt and slide from the checked CAD. Share playback
and camera controls across viewers, but keep each model's motion recipe with
that revision. Evaluate the full pose from the selected step and fraction so
backward scrubbing, replay and switching parts cannot accumulate transforms.
Pause and cancel a pending animation frame before replacing the recipe; preserve
the requested slider value before pause redraws its controls. Both transitions
were exercised in the browser alongside an unchanged R16 viewer. Illustrative
electronics and latch motion remain distinct from physical fit and force.

User-corrected — 2026-11-11: Open the assembly paused on step one, including
when changing views. The old seated-on-open flag jumped past the whole recipe.
The shared timeline already starts at zero when it loads a recipe. Keep the
assembled pose available through the explicit Compare cap heights action.

Self-improved — 2026-11-11: Python's standard static server compares file
modification times at whole-second precision, so different script bytes can
look unchanged. A version query on the entry script also leaves relative import
URLs unchanged. Use the local assembly server described in [BUILDING.md](BUILDING.md).
The refresh regression rewrites a shared module at the same URL and timestamp.
An ordinary Chrome reload reused the old module on the standard server and
executed the edited module on the assembly server.

Self-improved — 2026-11-24: A module's own catch cannot report a failed static
import or an exception earlier in its top-level initialization. In that case the
assembly shell can show empty Version and Component menus with no explanation.
Keep the startup error boundary in a small classic script outside the module
graph. Show loading feedback until initialization completes, retain the viewer's
specific errors, and offer a deliberate Reload using the current URL. Tests inject
a missing dependency and an early execution error, then restore the module and
verify recovery with the selected version and component. This fixes the silent
failure and recovery path; it does not establish the underlying reason an
intermittent browser request failed.

Self-improved — 2026-11-27: On macOS, a cold assembly reload could exhaust the
local HTTP server’s five pending connection slots. Some module connections reset
before the handler received them, so its access log showed only successful
requests while the viewer displayed its startup error. The shared server uses
the system listen backlog. The refresh regression opens 32 independent
connections together and reads every response body.

User-requested — 2026-11-14: the assembly server must survive a chat ending.
Use its macOS login-service installer for continuing review; it reads the working
tree and recovers after a process exit. The recovery check terminated the owned
server and verified the same model URL under a new process. This does not keep
a powered-off or sleeping Mac serving pages.

### 2026-11-09 — Timelapse compatibility and exported-solid identity

Self-improved — R20's A1 mini slice raised `not_support_traditional_timelapse`
with Traditional capture and no wipe tower. The installed Studio text requires a
tower for Smooth capture. Smooth with a generated tower removed the warning in
the final slice and after reloading and re-slicing that exact archive. Check the
actual tower footprint, including its own brim, against the bed and every
component/pad, rather than trusting its configured location. The R20 checker
found a roughly 19.2 mm footprint over 39 mm from the holders. Its plastic is
discarded capture material, separate from installed wand mass. Still verify the
send-dialog Timelapse switch and a playable saved video on a real job.

Self-improved — a successful Manifold simplify/export can change a solid near
tangent bore/chamfer faces without reporting an error. R20 guard trials at
4.2–4.3 mm keel-bore radius changed 1–3.5 mm3 on rebuilding; 4.5 mm avoided that
case. Rebuild the final written STL, return it through its real transform and
compare against the source solid. `holder20.export` rejects drift above 0.02 mm3.
Do not generalise the successful radius into a universal tolerance or infer a
physical printing cause from this digital library behaviour.

Self-improved — R23 also exposed seam triangles collapsing on the STL's
float32 coordinate grid, even though the source solid was closed. Check the
written assembly and print meshes separately. R23 normalises on that grid
and rebuilds both files, requiring a closed single solid and less than
0.02 mm³ symmetric difference after mapping back into assembly coordinates.

### 2026-11-10 — Check the material inside narrow printed beams

Self-improved — R22's classic slice left part of the core empty inside thin
guard beams even when the full-section coverage passed. Variable-width walls
on the key holder filled the cores, but their new bead widths intruded at one
upper socket corner. A local tapered relief cleared that insertion path. The
final exact slice covers at least 99.69% of the inset core across 126 free-span
sections, with all audited working spaces clear after pad removal. Check both
member cores and nearby fit clearances when changing wall generators, then
check the reopened slice. These are deposition estimates, with physical
strength and fit still to be tested.

Two short internal shell loops also started over sparse infill gaps despite
having solid CAD below them. Small solid-fill modifiers put plastic directly
under those starts. Review actual backing at partial overhangs, including the
order of the affected extrusion moves. A connected mesh can contain a loose
loop within an otherwise supported layer.

### 2026-11-10 — R22 guard strength in hand

The printer finished R22. Ethan liked the key holder overall but reported
that its underside guard ribs snapped when pressed. He also saw one missing
printed line on one side. He reversed the side while looking underneath, so
inspect both sides. The report does not establish which side was affected or
whether the line was omitted in slicing or lost during printing.

Keep the open finger guard and the Choc insertion routes while strengthening
the ribs and their rounded roots. Check the actual path across each rib on
both sides, including its first few layers and joints. The earlier section
coverage did not establish hand strength. Include upper-row reinforcement
only where the prewired sockets and caps still have room to move.

### 2026-11-10 — Identify R22 retainers by their fitted parts

Ethan reported a missing battery top and trouble fitting it, then said he
might have been looking at the XIAO Sense holder. The comparison photo
showed open end slots and one loose piece whose outline looks like the XIAO
keeper. The exact sent R22 toolpaths contained both battery doors. Physical
deposition and recovery of the doors are still unconfirmed, and the
handling report is inconclusive about battery fit.

After matching the two inserts to their holders, Ethan reported that the
battery insert fit and was the right height. He also reported that the
XIAO board sat well in its cradle and its pin slotted in, but the board
could lift out. The exact print revision and keeper engagement during
the lift-out remain unconfirmed. He liked the USB opening height and
described the side gap as only a little wide. Preserve those proven
mating surfaces and plug access.

His subsequent hands-on check identified the correct R22 keeper. Its two
corner prongs hold the board nicely without wobble, and he explicitly
asked to keep them. He separately reported that the keeper itself slides
out, then said it might work as-is once he understood the tab. Preserve
the successful corner geometry. Show the existing spring tongue, tooth,
holder ridge and complete seating/removal before deciding on a hardware
change. The hardware close-ups show leads in front of this area and do not
establish whether the hidden tooth has engaged. Wires are not structural
keepers. The proposed wider top pads were set aside after this correction.

The exact R22 toolpaths include the core of all five catch-tooth layers.
The assembly viewer's side section shows the tooth riding over the ridge
and dropping behind it. An even pull on the ears lifts the tooth back over
the sloped ridge. This is a releasable catch. CAD checks the motion and
toolpaths check deposition intent. Whether the printed keeper catches
and resists a light pull still needs a hands-on check.

After watching the cutaway, Ethan confirmed the keeper can slide back
over the R22 release ramp too easily for handling. The sample may have
bent during experimentation. He likes the original prongs and wants a
small deliberate lift before removal. R25 makes a separate matched
holder and keeper trial. Its short vertical stop and rounded lift edge
preserve the earlier board position and the keeper's tooth and prongs.
Keep the R22 and R24 assemblies available. Check the near-vertical stop
in actual layers because the holder prints in the slide direction.
The first full-height stop left an unsupported strip in Studio's paths,
and adding side shoulders produced a floating-region warning. A short
vertical face over a gradual root, with a crest long enough for two
fully deposited layers, passed the delivered and reopened slice checks.
The printed grip, fingernail access and spring wear still need a fit trial.

The R83 wired-board trial separates socket clearance from full cable seating.
The complete vendor USB shape cleared the first surround, but the reference
plug body hit it at the board's rear stop. A keeper lead could also clear at
rest and catch its leading band during insertion. Check these complete routes
with board play and distinguish an example harness from measured wiring.
Cutting the front recess removed two old print-pad contacts; moving those
disposable feet onto surviving shoulders restored their connections. The
actual early bridge roads also needed their speed and cooling checked, beyond
the slicer's bridge labels. [R83's checked geometry and print recipe](hardware/carbon-rod-holders-r83-wired-xiao/README.md)
preserve the measurements and remaining physical-fit, sag and release checks.

R84's narrower USB surround required stops on the board's straight rear edge:
corner-only stops could be bypassed by a small legal yaw. Check the stop's
deposited contact at the actual layer planes, not just its CAD outline. A
joined wire sleeve that clears when seated also needs a continuous loading
route with its soldered branches attached and their lengths preserved.
[R84's source and slice checks](hardware/carbon-rod-holders-r84-raised-xiao/README.md)
cover those routes; the actual cable, wire bends and printed fit remain
separate physical checks.

After the XIAO was resoldered, the shared ground splice was a tight squeeze
through the right exit. The D8 lead was found disconnected after seating. D7
was also flagged. A proxy loom that fits through the other exit does not
qualify a rebuilt splice. Check the splice and the individual wires through
the full board and keeper insertion path. Put the retention pressure on the
PCB and leave the wire joints free.

R97's extra clearance was on the CAD rear-right. The user later identified
the opposite outlet for the ground splice and clarified that the Seeed
Studio label faces away from the rod. The PCB pinout identifies the solder
pad, while the physical harness determines which outlet needs relief. Record
the label and USB direction when describing left and right. Compare the
tightest section of the outlet and the keeper's moving path with the actual
splice whenever possible. The [R98 checks](hardware/carbon-rod-holders-r98-xiao-ground-relief/README.md)
use example splice shapes, with real bundle fit still to be checked.

After printing R98, the user pointed to the opening opposite its larger
left outlet. With the label up and USB away, that fix is on the right. The
off-centre keeper latch makes the two outlets asymmetric. On the first R99
model, moving the side-wall relief alone still left the right throat
narrower than the left. Compare actual outlet widths at the same sections,
preserve the keeper's engagement, and check the assembly path after any
change to the support web below the latch. [R99 holder and fit checks](hardware/carbon-rod-holders-r99-xiao-right-ground-relief/README.md)

The [R84 wider-foot trial](hardware/carbon-rod-holders-r84-raised-xiao/wide-base/README.md)
also changed the slicer's straight-fill phase on a small permanent board stop.
Recheck deposited functional sections after changing disposable helpers, even
when the permanent mesh is identical. A local concentric top-fill setting
restored the centre roads without changing the stop's geometry.

The battery slides in from the end, then either battery door presses
straight down into the two slots. The XIAO keeper slides along its holder.
R23 reused the R22 meshes for both holders, both battery doors and the
XIAO keeper, with the same insertion directions. Its battery animation
shows the cell without the optional spacer. Identify the fitted part and
its insertion direction before changing dimensions.

The battery door's central arch is an open wire passage. Its small tab
operates the sprung catch under the lip. The standalone figure-eight is
the separate wire grip, so omitting it can keep both holder latches and
their serviceable wire routes.

Ethan's battery shook out when he tried relying on friction alone. He
parked that idea. Keep the positive door catch and replaceability. The
requested 0.4 mm patterned spacer is a specific optional fit trial,
separate from the established preference to omit ordinary loose spacers
from routine plates. Do not compress a pouch to take up clearance.

### 2026-11-10 — Verify the bought switch board and its whole insertion route

The purchased centre-click kit is Endgame Gear's
[OP1 Universal Switch Set](https://endgamegear.com/products/op1-universal-switch-set),
EGG-SP-U1, sold as PER-EGG-01645. Verify the order before choosing the model.
The published product photos identify the stock board and its plug, but there
is no dimensioned board drawing in the product information. Keep the
photo-derived envelope and the actual fit separate. R23 keeps an accessible
slide-in route and provides different paddle stops for a first unpowered trial.
The [wiring guide](hardware/xiao-wand-dashboard/README.md#op1-centre-click)
owns the contact check and the connection to the existing mouse input.

For the Cirque centre-cap preview, check the connector corners against the
rendered ledge opening. Evenly sampled arcs can bridge the corners of a
rectangular relief. Feed the ribbon through the opening straight, then form
the bend beneath the cap. A seated cable path alone does not establish a
clear insertion path. This is viewer geometry. The connector revision,
printed retention and flex life still need physical verification.

Self-improved — R23's initial Studio tree-support trials passed the slice
warning check, but deposited support in the switch and cap approaches and
at the hinge bore entrance. The seated board bay was clear. Inspect the
entire insertion approach in the actual slice, including narrow pin
entrances and the space needed to remove any support.

The checked R23 slice used six keep-out regions at the cap, hinge and board
approaches. Studio generated no support extrusion there, or elsewhere on
the plate. The reinforced ribs had filled free spans on both sides. At
the right inner rib, the first flagged spot was an edge of a backed outer
wall, with the rib proper starting two layers later. Check the connected
extrusion and preceding layer to distinguish the two. Reopening R23 kept
the settings but produced slightly different toolpaths. Audit those paths
again before assuming the saved layout reproduces the same result.

Self-improved — 2026-11-11: R26's outer-only brim entered the open rod bore
and rear clip gap even though Studio reported no warnings. Its wider key
carrier kept the four earlier pad contact sites. Transform the pads into
the new print frame, check each tie's contact against the new mesh, and
measure the ties and pad gaps in the new slice. The DFRobot paddle needed
separate blockers at the snap bores and keeper approach. The final bead
scan found no support in the working spaces and a 0.879 mm minimum pad
gap away from the ties. Physical removal remains a trial check.

Self-improved — 2026-11-11: The OP1 board's slide rails need a separate
forward stop. R26 adds a removable latch with flat slot faces for forward
loads and hooks below the carrier ears for lift loads. Check both locked
directions and the released motion with the plug attached. The latch lies
flat with about 104 mm² of first-layer plastic. Its initial brim crossed
the plug clearance, so the checked plate prints this latch directly on
the bed.

Self-improved — 2026-11-11: The R26 copper insert preview uses the fixed
hinge to trap a removable carrier tab. Check that the tab stays captured
through the full click stroke, then check that the insert slides free
with the cap off. Model the lead over the same stroke and verify that its
fixed endpoint stays fixed. Fit and touch sensitivity need a physical trial.

Self-improved — 2026-11-11: Check the bought PCB, plug, lead and retainer
against the bottom plane of the three-key row, independently of the cap
outline. In R27 the board slides in from the two-key end with the switch
removed. Check the board and plug through that whole path, then verify the
switch can drop in ahead of the fixed hinge. A clear seated view alone
misses the obstruction from the hinge during insertion.

Self-improved — the first extended CAD investigation did not leave an
editable candidate. Resuming the same author session with the confirmed
kit, a bounded fit trial and an explicit first source deliverable produced
a model that could be checked. Get a saved candidate and an early slice
before investing in detailed mechanical refinement.

Self-improved — 2026-11-11: R32’s OP1 board fits at the prior height with
the connector yawed away from the rod. The board drops into place with the
upper keycaps removed. Attach the plug from below after seating and securing
the board. A fit check on the fully assembled CAD would miss the collision
between the wired board and the upper keycap during insertion. Include the
kit screw heads in the switch loading sweep and check both eyelets across
the photo-derived pitch range. The actual connector and soldered wire
envelopes still need an assembled fit test.

Self-improved — 2026-11-11: For a Bambu floating-region warning with
connected raw mesh sections, check the extrudable sections as well. The
2.9 slicer removes thin paths by eroding each section by half a line
width, dilating it by a full width and intersecting with the original.
It then checks new contours against the two lower sections. R32's thin
strip beside the OP1 opening lost its connection at that step. Extending
the cut through the full strip cleared the warning. Audit the adjacent
key clip space against the resulting beads, because it can still be
intruded by a wall even when Studio has no warnings.

Self-improved — 2026-11-21: In R58, the exact G-code separated a real
unsupported start from other contours flagged by the support check.
The loose seam bead disappeared after a local trim and ramp. The other
witnesses either received no extrusion or were part of a path connected
to the preceding layer. Match the warning to the actual layer and
connected bead footprints before changing a support-free design. R58
also needed 0.25 mm of local socket clearance for the largest fitting
envelope after slicing. [R58 geometry and print checks](hardware/carbon-rod-holders-r58-smooth-click/README.md)

User-requested — 2026-11-11: Keep the version selector as the parent of the
whole printed assembly. Show the related hinge, keeper and spacer under
their owning component. For the first R32 fit keep the reinforced touch
bracket. On a later weight pass, explore openings in the flat crossbar and
low, crosswise finger guards. Preserve the original load paths, switch and
wire clearances, and verify the resulting finger contact in the assembly.

Self-improved — 2026-11-11: In the rear-down key carrier, a rounded branch
can be connected in CAD and still start above the upper switch's tape slot.
In R33, trimming the tip left another unsupported start at the same slot.
Routing the entire outer branch above the slot until it passes the front
of the bay cleared the slicer warning. Inspect a fresh slice after a
change to a branch or its cutouts. Check the bond using connected deposited
paths across the seam over consecutive layers. A fill percentage measured
at the edge of a small Boolean overlap does not measure that load path.

Self-improved — 2026-11-11: The R34 travel stops passed after checking each
stop's printed core and its connection to the carrier separately. Two
early layers of the left taper were partly filled, but the deposited
paths were continuous into the carrier and overlapped the preceding
layers. A longer ramp increased the unfilled area and was reverted.
When a taper fails the core coverage check, locate the missing paths
before adding material. Keep the full-shape layer and connection
checks alongside the core measurement.

Self-improved — 2026-11-12: A first-layer check that totals a part and its
adhesion pads can miss a separate island in that part. R34's key-carrier clip
started as a separate C-shape while all four pads held the deck. The failure
photo showed a tangle at the clip with the deck still visible. R35's first
layers connect the crown to the deck and the touch-bracket feet to each other.
Verify those links on the actual deposited layers, not just on the model.

Self-improved — 2026-11-12: An unbacked perimeter can be followed by a bridge
that only touches that same perimeter. Under the R34 OP1 connector seat, the
first loop at 15.8 mm had no prior-layer or earlier same-layer contact. R35
checks the support under that first loop. Verify the support remains reachable
for removal, and report the finished connector clearance after cleanup.

### 2026-11-12 — Preserve first-layer links when changing a sensor mount

R36’s lower Seeed Grove seat changed the bracket’s print-space origin
while leaving the front of the hinge in the same assembled position.
Remap inherited tear-off pads through both print-to-assembly transforms,
then check each deposited tie. A saved pad at the old coordinates can
touch the model on screen and still miss a printable tie.

A screw pilot and the underside solder relief both cut through R35’s
front crossbar in the first R36 slice. Keep material below both cuts and
check the actual deposited crossbar as far as the cable opening.
The rear screw boss grows from a tapered rib rooted in the existing
floor. The first transverse bridge caused a Bambu cantilever warning.
The revised original and reopened slices passed the deposited-path
checks. Connector fit and screw retention still need a physical trial.

### 2026-11-12 — Set OP1 travel against the fitted switch

The Universal Switch Set includes seven pairs. The Omron 60M specifies
a 6.7–7.1 mm operating position relative to its base and at least 0.20 mm
of overtravel. A fixed stop at 6.92 mm can miss a late switch. A fixed
low stop that closes the late unit can bottom an early one. R37 uses
an adjustable stop from 6.54 to 7.29 mm in CAD. Start short and set the
stop from actual closure and release. The outer feet only limit the
paddle’s absolute movement.

Adding the adjustment boss filled part of the adjacent forward Grove
pilot on the first slice. Reapply the pilot cut after joining the
solids. Verify the full adjustment-screw path from the face to seated
depth as well as the nearby Grove bore against deposited toolpaths.

### 2026-11-13 — Check bed contact and motion in the sliced R37 plate

When enlarging a removable pad, keep its narrow ties and check the deposited
connection on the next layers as well as the first. The initial square-sided
cable-clip pad passed the first-layer test but left a detached patch on layer
two. Extending its ends into the existing pad footprint closed the gap.

Bambu Studio's height slowdown affects ordinary travel as well as extrusion
in the R37 gentle-start slice. Above 21 mm, many inter-part travels inherit
45 mm/s, while some timelapse moves still request a faster feed rate. Check
the actual moves around the transition, including inherited feed rates.
Removing the global slowdown restores normal travel requests. The slice
audit verifies commands, while the printer still needs physical observation.

Self-improved — 2026-12-14. The upright R105 key carrier and its broad pad
rotated away from the rim late in the print. The other pads stayed put. A
review of layers 245–265 found no unsupported starts there. The images show
the displacement but cannot distinguish loss of adhesion from a nozzle snag.
Check the pad against its own rim throughout tall prints, even after an
apparently good first layer. Check the executable motion at the top as well.
In R106, a height override slowed walls but left outer acceleration at
5,000 mm/s². Setting it for the plate changed the actual wall commands to
450 mm/s². Short overhangs also kept their own 50 mm/s setting until adjusted
separately. These are slice checks. Successful adhesion still needs a print.

The official A1 mini startup waits for the ordinary nozzle temperature and
then sets the first-layer temperature. With different values, that final
target change may have no following unconditional wait. Check executable
commands when the two temperatures differ. The Standard retry uses 245 °C
for both, with an unconditional wait verified before the first object.

Opening an editable project in Studio can reset its wipe tower to the
printer's default location. A CLI slice with clear tower placement then
reopened with the tower overlapping the key carrier. Catch this in the GUI
reopen check. A print-only package preserves the audited G-code and its
clear tower position without another edit or slice. Keep the editable source
separate and check a new slice after any edit. Neither passing paths nor
changing temperature establishes the physical cause of stringing.

The 12 mm Smooth timelapse brim on R99 still took too much force to remove.
The 8 mm trial cut connected bed contact by 33% and kept the printed
holder paths and tower footing in the primary slice. Use the
[R99 comparison](hardware/carbon-rod-holders-r99-xiao-right-ground-relief/README.md#smaller-rim-for-the-timelapse-tower)
for similarly sized next towers and check taller ones separately. Compare
primary against primary and reopened against reopened to isolate a setting
change from differences introduced by reopening a native archive.

Per-object height ranges need an explicit layer height in the native
project. The tested three-layer range uses 0–0.6 mm at 0.2 mm layers.
Check support and tower moves separately because their acceleration
can ignore object-height settings. A temporary M201 X/Y cap covers
those paths and is restored at layer four. Verify both the requested
feed and effective acceleration in the emitted G-code.

## Holder fit review and live viewer availability — 2026-11-14

- A successful machine completion and attached bases did not establish that the touch holder survived hand assembly. User-reported root failure overrides using nominal PETG yield strain as a strength pass. Root fillets can shorten the flexible length; update the bending model and visual morph as well as the solid. Keep force/fatigue explicitly unverified.
- The R39 battery door must print with its plain broad face down and tooth upward. Reversing this orientation caused a Bambu floating-cantilever warning; the corrected slice had no warnings. The catch still requires brim cleanup and a physical fit trial.
- When reusing a deposited-path checker for a changed latch, compose the new spring-slit region. The old slit location reported ordinary new door material as intrusion; do not delete the region or waive the hits.
- Local assembly availability now follows the existing launchd RunAtLoad/KeepAlive pattern used by the text and video viewers. Keep the service loopback-only, check exact asset URLs, and verify actual process replacement after termination. Availability depends on the Mac being awake with the user's session running.
- Self-improved — 2026-11-20. A locked Landscape view can produce a narrow canvas even when the outer window is wide. The playback bar responds to its own container width. The resize divider accounts for the toolbar and observes the canvas as well as the stage so the height stays current when playback wraps. Verified the R56 hinge view across the 959/960 CSS-pixel Auto boundary and in a 363 CSS-pixel locked Landscape window. [Assembly viewer](hardware/carbon-rod-holders/assembly/)

- Self-improved — 2026-11-15: When an added reinforcement is unioned into both a frame and a beam, intersecting those already-composed groups counts the reinforcement as its own attachment. Capture beam-to-web and web-to-original-frame interfaces before unioning, retain other load-path joints separately, and audit their actual deposited sections. R40's corrected reopened check left its mechanical meshes unchanged and passed the common guard-tail and frame interfaces at the existing nominal threshold. Shared tail geometry is one outer load path, not three independent bonds. This does not establish physical layer strength.

## DFRobot diagonal trial checks — 2026-11-15

- Self-improved: A connected partial overhang can still be a long one-ended cantilever. R41's two early bracket feet had no floating-island flag, but reached 3.5–3.9 mm beyond actual lower plastic. Two small native bed-only interfaces backed their starting faces at a measured 0.2 mm gap. Keep the complete partial-overhang decisions alongside island checks; this digital defect does not establish the cause of earlier physical spaghetti.
- Self-improved: Normal support blockers remove contact selections, not every traversing column or expanded base. R41's bore-sized blocker still left support in its rod grip. Buffered contact exclusions, removing a redundant rod-ledge enforcer and snug support produced zero actual support hits in the bore and both clip mouths while retaining the key-lip support. Apply the same zero-support gate to precision hinge seats: reachable fragment removal alone does not establish a clean pivot surface. Bind the result to the actual slice rather than promising that a blocker alone keeps holes clear.
- Self-improved: Match native support to Studio's explicit `identify_id` mapping. Multiple supported objects need separate interface, removal and neighbour checks; a carrier-only support callback must not silently absorb bracket support. Reject unknown owners. The R41 fixtures exercise both duplicate IDs and an unaudited support owner.
- Self-improved: Total deposited area does not establish a connected load path. R41 checks one actual bead component across every intersecting pusher/interface layer and separately checks the surviving root fan beside the pin pocket. Preserve true deposited connections outside the witness instead of clipping them away; never fill gaps with nominal CAD. The adversarial fixture has over 90 percent total coverage split between disconnected pieces and must fail.
- Self-improved: A complete plate's audit manifest may compose locally generated and reused parts. Retain that exact composite manifest and its anchors with the print archive, label it separately from the revision's source-export manifest, and check the audit hash against it. R41's root export manifest has six parts while the checked plate has nine; a hash without its matching retained manifest is incomplete evidence.

## Lowered board and print-helper routes — 2026-11-15

- Self-improved: Lowering a bought board can change its loading route relative to a normalised print frame even when the main carrier stays fixed. R42's functional bracket cleared the board, but the full deposited footprint of a temporary first-layer tie entered the loading witness. Moving only the disposable tie 0.4 mm away and extending its fixed-face overlap 0.1 mm cleared the selected initial and reopened paths at the unchanged nominal threshold. Check helpers and their actual bead widths as part of loading routes; a clear CAD solid or bead centre alone is insufficient. The result does not establish physical adhesion or easy tie removal.
- Self-improved: An outer-only native brim can enter a C-shaped rod bore through its open clip mouth. The first R42 battery retry's actual brim paths entered both working spaces, so it was rejected; larger outward CAD pads preserved those openings instead. Check all actual bead types, including brim, rather than assuming an outer-only setting protects an open bore. More bed contact and joined ties do not establish the cause of a previous toppling failure or prove physical strength.
- Self-improved: Studio emits `OBJECT_ID` comments without the multi-object start/stop markers when a native plate contains one component. Bind that ID to the actual slice metadata and reset support/model ownership before tower moves; never infer ownership by proximity. R42's `single42.py` adapts only comments in memory, proves executable-command identity and rejects foreign/missing owners. Removing other objects also changed some actual bead samples despite identical carrier meshes/settings, so the single job received its own initial and reopened route, material and removable-support checks rather than borrowing the grouped job's pass.
- Self-improved: Raising switch seats also moves bought sockets, solder routes and every animation pose. Compose the added platforms with the fixed frame instead of raising a legacy global height that also owns guard roots. Measure the complete new mounting collar from the live seat height and require nonempty material; a probe above the real collar can otherwise pass an empty comparison. R43 compares each entire collar with the translated bought-interface baseline and checks pre-union platform-to-frame bonds separately.
- Self-improved: Scaled socket cutters plus straight-axis translated copies can leave microscopic corner fins. R43's actual slice expanded a 0.055 mm fin into outer-wall beads inside one maximum socket and its insertion route. A local underside relief removed that non-interface remnant while preserving the collar and bond. Probe every key's complete functional spaces early, then retain the full initial and reopened audits at unchanged thresholds. A passing CAD collision check alone does not establish printed clearance or physical fit.


## 2026-11-15 — joined middle finger rests and actual wall settings

- Ethan asked for connected middle branches where the finger actually rests, rather than only outer returns, and slightly lower keys. R44 preserves that request beside its owning CAD and lowers only the four outer Choc seats by 0.30 mm from R43. Bought OP1, hinge, stop and rod positions stay fixed.
- Self-improved: Audit both whole additions and their pre-union load-path bonds. R44's join-only coverage passed while its complete right rest failed at 0.8838. Narrow member-shaped native selectors fixed that section without filling a large enclosing box. Later complete checks still caught inherited R1/R2 roots; an early new-feature check is not the complete delivery gate.
- Self-improved: Verify the effective process setting, not a modifier label. R44's global variable-width wall process, with the same strict actual-path gate, restored R1/R2 coverage from 0.7039/0.7373 to 0.9396/0.9209. Comparing both earlier archives ruled out the member-shaped selectors as the measured cause. This is a verified repair, not proof of the precise slicer mechanism or any previous physical failure's cause.
- Self-improved: A diagonal board can still have a plug corner close to a round rod. Check the true closest geometry and assembled unit scale. R44 separates the fixed housing (2.565 mm) from the lower fitted plug (0.3135 mm) and distinguishes the 0.900 mm minimum barrel gap from larger gaps elsewhere. Those envelopes remain photo-derived; correct model scale does not establish actual bought-part dimensions.
- Self-improved: The R44 physical trial was rejected because support occupied the switch openings. The exact delivered G-code contains support and support-interface paths in all four outer switch volumes; the carrier's object-level `normal(auto)`/`snug` support overrides the disabled global setting. The earlier report recorded these as requiring cleanup while still passing its delivery gate. A route for 0.8 mm support fragments does not prove that a dense support body can practically be broken out of a delicate holder. Treat those spaces as obstructed, preserve the overhang and strength gates, and require a usable support-free opening or separately demonstrated practical cleanup before a ready-file claim. This is a preparation/acceptance failure; the photograph alone does not measure support bonding or establish every physical cause.
- Evidence: carbon-rod-holders-r44-middle-finger-rest/REVIEW.md and its hash-bound initial/reopened path audits, reference-check.json, selected archive, source drivers and PHYSICAL-TRIAL.md. The machine cycle completed with the carrier standing; the physical result was rejected. Fit, strength and comfort remain unverified.

## Print-direction geometry and actual roof backing — 2026-11-16

- Self-improved: The inherited R20/R22 guard runners are generated as 0.2 mm steps on a particular standing print grid (`holder22.py:guard_layers`). Rotating that already-stepped solid is not equivalent to rebuilding a continuous beam for a new orientation. The intact 220-degree R45 trial deposited 18 unsupported outer-rail starts plus one left guard start; the double-floor seam was at a different assembly height and could not explain those starts. Check actual feature ownership and coordinates before modifying an unrelated seam or reusing an archived candidate's supposed pass.
- Self-improved: Zero floating carrier islands does not clear broad connected roofs. Keep direct backing inside each native extrusion move, its endpoints, prior grounded moves and continuous unsupported detours separate. Total move length can overstate an unsupported flight, while a long curved path between close anchors cannot be treated as a short straight tensioned bridge. The R45 flat trials passed carrier starts while their detailed roof paths remained rejected.
- Self-improved: Check disposable helpers' actual rooted beads independently of their connected CAD. Clipping one helper around another exposed sub-nozzle columns that printed as repeated unrooted dots. When pruning disconnected helper meshes, verify that every needed contact remains: retaining only the largest connected piece dropped a separate bed-rooted R45 web prop. Inventory and check the real pieces individually, including their bed feet and removal past stationary neighbours. Complete solid withdrawal and guarded actual-bead withdrawal are separate checks; adaptively splitting full-volume slabs preserves coverage, whereas checking only midpoint sections can miss material. A cleared removal path still does not measure PETG release force or physical adhesion.
- Self-improved: A deliberately redesigned reinforcement needs an explicit replacement comparison, not a cropped original reference or a broad weaker gate. Keep every original loss and below-threshold slab visible; compare independent pre-union attachments and realised connected sections at the same physical stations. Returned R41 ribs already contain the shared web, so subtract that web and restore the saved original intersection before using a rib as an independent joint reference. When joining native bead slabs for a section calculation, float32 layer-height errors can create false disconnections. Restore the commanded decimal planes only after bounding the correction and verifying the actual layer lattice; never change bead widths to manufacture continuity. Section comparisons do not establish physical strength or fatigue.
- Self-improved: Studio can rewrite part `matrix` metadata on reopening while preserving the actual 3MF build/component placement. Compare process settings separately, then independently compare every modifier's transformed world vertices and topology; do not infer a shifted modifier from metadata alone or ignore a real placement change. The R45 re-slice changed its toolpaths, so its own complete path audit remained necessary even though the modifier placements matched.
- Self-improved — 2026-11-16: A new CAD brace can overlap a deck while ordinary native infill leaves the actual bond sparse. In R46, two local solid/four-wall selectors restored the left landing from 65.6 percent to 99.14 percent deposited coverage and the sampled right-brace section from 2.13 to 3.61 mm² without changing the hardware interfaces. Check the complete members and their separate pre-union joints after reopening and re-slicing; sampled section coverage does not establish breaking force or an exhaustive minimum. Evidence: R46's initial and final candidate audits, reopening checks and hash-bound trial review.
- Self-improved — 2026-11-17: Unchanged joint geometry and slicer settings do not preserve a joint's deposition when a nearby opening moves. Moving the OP1 pocket in R47 changed formerly solid-filled left guard interiors into sparse fill; the three rod-side joint minima fell from about 96 percent to 85 percent. Explicit solid selectors over the complete joint bounds plus 0.6 mm restored the reopened native minima to 95.02–97.20 percent. Keep the original unshrunk witnesses and compare local native material rather than total part mass. Evidence: R47 `plate47.py`, `audit47.py` and the initial/selected native audits. Physical breaking force remains unmeasured.
- Self-improved — 2026-11-17: A successful print and a clear simulated extraction path can still produce a support that breaks the holder during cleanup. On the [R47 physical trial](hardware/carbon-rod-holders-r47-bottom-click/PHYSICAL-TRIAL.md), one half released and the opposite half caught. Measure the total coupled contact of each independently grippable piece, the largest patch, room to grip the exposed end, and which permanent ribs take the removal load. Use the complete plate’s actual XY placement when measuring deposited support contact. A digital reduction in contact area predicts a change in removal effort; the printed trial decides whether it helped.
- Self-improved — 2026-11-17: For opposing snap arms, test insertion one tab first and translate the bracket as far sideways as its guides allow. R47’s nominal pin-to-hole depth missed a real failure to reach the second ear. Check the printed free-arm spacing, installed preload, engagement on the far side, squeeze clearance and extraction. Evaluate the fitted connector and lead together when locating the adjacent wiring opening.
- Self-improved — 2026-11-17: When a switch moves, follow the underside of its pocket until every new layer has plastic beneath it. R48 reused an R47 bevel that ended at 27.4 mm print height. At 27.6 mm the native slicer printed two complete loops, 2.17 and 4.91 mm long, over an almost empty preceding section. A connected mesh and a clear switch opening both passed. Compare the actual extrusion order on either side of the bevel’s end, including the reopened complete-plate slice. See the [R48 holder](hardware/carbon-rod-holders-r48-edge-click/README.md).
- Self-improved — 2026-11-17. Two Bambu solid-fill modifiers can leave a weak seam inside a continuous finger-rest rib. In the rejected R48 trial, the rib was full-size in CAD and each side looked solid in a single-layer preview. At both modifier boundaries the extrusion paths stopped on the same planes through successive layers, isolating a 2.02 mm section. Check that actual strands cross the boundaries in the reopened print file and that the rib connects to the deck even after discounting the outer edge of each bead. [R48 design and checks](hardware/carbon-rod-holders-r48-edge-click/README.md)
- Self-improved — 2026-11-18. On the first R48 print, the DFRobot bracket tipped at layer 128. A native outer brim touched its PCB loading sweep on layer one. Large outward extensions to the existing pads left that sweep clear, and native beads still joined both original ties at both pad layers. Measure the added bed contact and check the loading sweep together, especially beside slots open to the perimeter. The original tip's cause and the retry's physical adhesion remain unverified. [R48 wide-pad retry](hardware/carbon-rod-holders-r48-edge-click/README.md#wide-pad-print-retry)
- Self-improved — 2026-11-18. Separate first-layer footprints can still block each other's removal. An R49 draft kept the rear shelf and the key carrier's tear-off tabs apart on the bed, but the enlarged tab pad crossed the shelf's sideways withdrawal path at the first layer. Allocate the pad that stays in place first, then reserve its entire withdrawal shadow before widening the shelf foot. Recheck the deposited widths after slicing. In the same draft series, large relief windows in support ribs also left isolated native beads even though the CAD rib was connected. Check actual lower-layer backing at the window edges before keeping a cut.
- Self-improved — 2026-11-18. When large irregular pads fit around one another, their bounding rectangles can overlap without any plastic touching. The R49 clip audit initially counted pieces of neighboring bases as disconnected clip walls. Measure separation between actual bead footprints, and use the native object ID for each functional piece's connectivity. Keep complete loading sweeps checked separately. The DFRobot's PCB sweep still caught actual first-layer material, so its widened pad was trimmed at that opening.

- A full rod animation can come apart at the joins even when each component plays correctly on its own. R51 brought 33 key parts into view at once and changed the camera on the same frame. Check the visible parts, their positions, wire shapes and camera bounds on both sides of every step, then scrub the first few increments in the actual viewer. [R51 playback checks](hardware/carbon-rod-holders-r51-guided-hinge/verify_viewer51.mjs)
- On both R52 battery runs, the onboard timelapse showed the whole cradle leaving its original footprint well before the web of strands became obvious in later stills. On the second run the part had moved by frame 17, before the long tray-floor bridges at layer 33. Use the first movement in the printer recording to distinguish bed release from a later unsupported extrusion. Measure the first-layer contact physically connected to the part separately from any removable insert. [R52 battery recordings and footprint measurements](hardware/carbon-rod-holders-r52-snap-seat/exports/print-recovery/README.md)

- Self-improved — 2026-11-20. R53's key holder detached late while the removable pad and timelapse tower stayed on the sheet. The native estimate measured 1.4 mm² of joint across two effectively one-layer ties. Inspect the printed load path from tall holders into their removable bases, including ties on multiple sides. R54 uses six braced fins with 24.57 mm² of deposited contact across 12 layers and exposed cutter access. Native key-cap and lead checks caught temporary plastic in the first two drafts. Check those routes before sending a stronger base. The disturbance that triggered the R53 break remains unknown. [R54 reinforced base](hardware/carbon-rod-holders-r54-reinforced-base/README.md)

- Self-improved — 2026-11-20. R54 held for all 257 layers, but the panel was hard to remove around the hinge. Two fins attached directly to the hinge cheeks, inside a narrow ring of panel. R55 opens a bay to the panel edge and moves those fins to the accessible rear rim. The native seam estimate went from 7.85 to 0.15 mm² in the bay while the full joint remained about 25 mm² over 12 layers. Check locally where the panel must release as well as its total contact. Actual R55 release force still needs a physical print. [R55 panel and tray map](hardware/carbon-rod-holders-r55-easy-release/README.md)

- Self-improved — 2026-11-20. The oversized R55 pads under the tiny hinge pieces used about 3,000 mm² each. R56 keeps small parts on separate pads sized to their footprint and print orientation. The 12 × 12 mm pads for the 3.6 × 4 mm clips retain their open mouths and one removable rear tab, with 106–109 mm² of connected first layer. Keep separate thresholds for small pads and tall holders, and verify the contact on both layers. Keep tower-root and holder attachment checks independent of compact accessory bases. [R56 plate](hardware/carbon-rod-holders-r56-small-pads/README.md)

- Self-improved — 2026-11-21. R56's slide-in cap and flush board seat were too sensitive to the actual print. The board sat high enough to hide the clip necks. R57 uses a separate pin in three support-free bores, lifts the necks by 1.2 mm and opens the deck below the connector pin tails. Check a real sliced passage, the full sideways opening with the relevant upper key removed, and the retainer's axial capture separately. For unchanged outer keys, compare any tiny solid overlap against the previous carrier and check every loading envelope for added material. The exact inherited socket-envelope overlap was 0.0012 mm³ in both revisions. [R57 mechanical checks](hardware/carbon-rod-holders-r57-pin-hinge/exports/mechanical-fit.json)

- Self-improved — 2026-11-21. The six-point bead grid used for base release can cross two nearby walls of the permanent holder. In R58 it measured 0.37 mm² in the open hinge bay, but no witness in that area could reach the actual disposable base. Retain the raw grid measurement and confirm that the outside of each regional witness is near the generated base at that exact layer. [Regional base seam check](hardware/carbon-rod-holders-r54-reinforced-base/joint54.py)

- Self-improved — 2026-11-22. In the R58 fit test, the click improved, the paddle wobbled less and the board clips held when the DFRobot board was fully seated. The user could flex the exposed side of the integrated battery tray, had trouble getting behind both lower key sockets, and reported broken plastic getting into the click path. A clear CAD path for the backer alone did not establish that fingers could reach and brace the socket. Check the whole prewired loading and backing operation, and inspect the moving click space after checking the load-bearing clip and rail sections. The precise fracture location and cause of the slightly misshapen left hole were not established. [R58 design and fit-trial checks](hardware/carbon-rod-holders-r58-smooth-click/README.md)

- Self-improved — 2026-11-22. For a finger guard, measure the slope where the finger first meets each root in the holder’s lengthwise side view. Rounding both ends left R61’s bottom entry steeper than its top entry. R62 also checks a continuous core inside the exported guard after the switch openings are cut. At the upper-right latch, a folded STL face survived a CAD subtraction and produced an outer wall in the clip route. Check the empty interior in the reloaded mesh and the actual extrusions through the slot. [R62 source and measurements](hardware/carbon-rod-holders-r62-compact-guard/README.md)

- Self-improved — 2026-11-23. Gauge an assembled pin hinge with one straight axis shared by the stationary cheeks and the moving barrel. Include the approach from outside. A pin can clear each bore separately and still fail to pass through all three. For a rod that slides through the carrier, count permanent walls as well as supports throughout its length. R62 inherited a 7.8 mm grip for the 8 mm rod. At the limiting station the exported mesh measured 7.80 mm and the conservative deposited opening measured 7.56 mm. The 3 mm hinge pin had a conservative 2.87 mm common opening. Both real insertions failed. The amount of physical sag remains unknown.

- Self-improved — 2026-11-24. When opening a route for a wired PCB, test both the empty insertion path and the plastic that bears the load after insertion. R64 passed its clearance and total seat-area checks while leaving almost all of its OP1 support on one side. Section the sliced plastic on each side and under the point the user presses. A removable seat also needs bearings that transfer this load into the fixed holder. [OP1 seat regression](hardware/carbon-rod-holders-r65-op1-seat/README.md)

- Self-improved — 2026-11-24. A tapered seat inside a thin printed wall can end in a knife edge that slices differently from one export to the next. R63, R64 and R65 sliced the rear rod socket cleanly. With unchanged CAD in that area, R66's native slice still started a 0.15 mm² outer-wall fragment at layer 9 where the wall was about 0.13 mm thick, with nothing beneath it. A backing added outside the wall removed the start in a native re-slice. Thicken such walls from outside, clear of the functional surface. Check that the seat taper, the split and every insertion and push-in pose are unchanged; the first backing reached the collet in its tightening stroke and was moved 0.19 mm out. [R66 socket backing](hardware/carbon-rod-holders-r66-three-hole-op1/README.md)

- Self-improved — 2026-11-24. Do not prove that two exported carriers match from boolean differences of the two meshes. Where their faces coincide, manifold returned negative volumes, and clamping them to zero reported R66 as identical to R64 outside the edited zones when it was not. Cut each mesh by the region separately, compare sections, or measure surface distance both ways. Expect a union to reorder triangles and retriangulate flat faces elsewhere in the mesh, and expect file bytes to depend on the geometry the process built before. [R66 checks](hardware/carbon-rod-holders-r66-three-hole-op1/checks66.py)

- Self-improved — 2026-11-24. When a member is replaced by cutting the old one away in a box, check the remainder for free-ended pieces. R60 removed the R33 guard ribs only outboard of |X| 9.3. The ribs' inner ends stayed as three strips hanging from the front rod saddle, carried nothing and were copied unchanged through R66 until the user saw them. Search a box beside the cut and flag any piece that touches only the wall it hangs from. R67's `checks67.saddle` does this.

- Self-improved — 2026-11-24. Do not assign an unlocated slicer warning to a nearby overhang from correlation alone. Restoring the R68 battery rail removed R66/R67's layer-49 lip start, but the same floating-regions notice remained in both native slices. The actual deposited paths, their support and the warning's unknown trigger are separate evidence. [R68 independent review](hardware/carbon-rod-holders-r68-pre-taper-battery-rail/exports/print-mechanisms/review.json)

- Self-improved — 2026-11-25. Compare a new fit-regression check with the physically failed revision; a passing nominal check cannot override fitted feedback. R68's retainer, plug route and rod grip all passed their CAD gates, but the user reported problems with all three: the retainer towers left 0.3 mm at full stroke for one nominal pose, the plug was checked on one fixed line for a photo-estimated size, and the rod gate asked only for a clear bore. R69's checks put the R68 parts through the same probes first (a far-end press with the hinge lifted, rolled and shifted; the largest plug that passes; the bore against the last holder that gripped) and report the failed revision beside the candidate. Geometric margin and nominal contact remain separate from printed force and comfort. [R69 checks](hardware/carbon-rod-holders-r69-snug-rod-clean-op1/checks69.py)

- Self-improved — 2026-11-25. Adding plastic back from an older export leaves near-coincident faces, and the float32 STL then fails to close. In R69, re-adding exactly the cut shape gave dozens of zero-volume slivers and an open mesh. What worked: replace a whole box with the older export's box so the seam lies on shared planes inside solid plastic, keep new slabs 0.01 mm inside the faces they meet, and let a restored piece reach 0.02 mm into the wall it joins. Test each change on its own with the project's closed-mesh saver before combining them. [R69 holder](hardware/carbon-rod-holders-r69-snug-rod-clean-op1/design69.py)

- Self-improved — 2026-11-25. Check both sides for free-ended remnants, even when they are not exact mirror images. R67 removed the left rib roots beside the front rod saddle and left the right-hand piece because it shared little volume with a mirror image. That piece (33 mm³, touching only the saddle face) stood beside the nominal white-plug route in R68; its role in the physical struggle was not isolated. Test each side for free ends directly instead of comparing it with the other side's mirror.

- Self-improved — 2026-11-26. Preserve the print-layer phase when shortening a standing holder: R70's first rear-face position introduced five unsupported key-roof starts; a 0.15 mm datum correction restored the fitted R69 layer phase and removed those starts without enlarging the key openings. Tiny CAD rib tips can also disappear in the deposited contour. Check the actual enclosing footprint: R70 needed printable flat crests and an upright post-bar pose to retain its nominal 3 mm grip target. Layer direction, real hole pitch and insertion force still need physical trials. [R70 source and native checks](hardware/carbon-rod-holders-r70-short-holder/README.md)

- Self-improved — 2026-11-26. A base-attachment comparison must cover the whole tie height in both revisions. The inherited 12-layer window omitted R70's taller deck ties; a caller-selected 25-layer window measured both fitted and trial attachments with the same method, while default old-revision results stayed identical. For guides, compose the whole grouped assembly in a test: removing a collet actor and its steps but retaining a whole-rod `afterSlide` reference broke every grouped view despite passing guide-schema validation. [R70 checks](tests/assembly-r70.test.mjs)

- Self-improved — 2026-11-29. Check a sliding retainer with the paddle in the position described to the assembler and account for the retainer's own sideways play. The R80/R81 guide pictured the paddle at rest but told the assembler to press it. The full-press insertion crossed the slider in 14 of 25 positions. Leaving the paddle at rest cleared the slide. R82's native paths also passed the pictured post-assembly centre and corner presses. [Retainer repair and measurements](hardware/carbon-rod-holders-r82-click-retainer/README.md)

- Self-improved — 2026-12-01. Check the centre hinge clip through the paddle’s opening stroke as well as its click. In the R85 assembly the rear slot in the paddle reached the stationary clip at roughly 15° of lift. A clip following the paddle also needed clearance in the fixed holder. R86 checks the dressed paddle, the clip rotating around the pin groove, and a four-degree lag in the clip’s motion against the fixed stock. The animation uses that same pivot. [OP1 carrier motion checks](hardware/carbon-rod-holders-r86-sliderless-op1/motion86.py)

- Self-improved — 2026-12-02. Keep bought-part geometry, visual materials and clearance envelopes distinct. The R88 OP1 guide reused a large white R48 clearance envelope as the visible connector and drew the board and both kinds of electrical contacts in placeholder colours. It also kept the physical fit gauge behind the board, making the red plastic look like part of the board through the mounting eyes. Verify both faces against the exact kit and provide an unobstructed component view. An image of the exact kit can establish appearance and relative positions, but a different stock variant or a perspective image cannot certify a mounting fit. [R89 corrected reference](hardware/carbon-rod-holders-r89-op1-reference/README.md) · [R87 physical fit evidence](hardware/carbon-rod-holders-r87-friction-op1/fit-feedback.md) · [Exact kit](https://endgamegear.com/products/op1-universal-switch-set)

- Self-improved — 2026-12-02. Rectifying both faces from the same vendor image improves the trace, but cannot corroborate the sold board’s dimensions independently. R89’s wrong connector-end setback was inherited unchanged from R87. Two fitted-board photos supported shortening the outline beyond the hole, with no comparable shift relative to the switch. Preserve a nearby datum and check the end separately before moving mounting geometry or rescaling socket pitch. [R90 specimen comparison and limits](hardware/carbon-rod-holders-r90-op1-specimen/README.md)

- User-reported — 2026-12-02. R88's fourth peg fits the actual OP1 board nicely. Reuse its whole shallow profile as the baseline: nominal 4.70 mm diameter, 0.40 mm straight bearing face and 0.20 mm chamfered lead. Its reconstructed sliced diameters were 4.698–4.700 mm on the first bearing layer and 4.694–4.696 mm on the second. These are toolpath results, not measurements of the finished peg or the PCB hole. [R88 slice and station checks](hardware/carbon-rod-holders-r88-op1-fit-trial/exports/plate-review.json)
- User-requested — 2026-12-02. Put that fitting profile at both OP1 mounting holes in the key holder. The second hole's diameter and the real distance between the holes were not established by the single-peg trial. Check both pegs together and keep the revised, photo-based connector outline separate from those mating dimensions. Print three slightly larger sizing options separately from the holder bosses so the next fit decision comes from the actual board. [Board outline and photograph limits](hardware/carbon-rod-holders-r90-op1-specimen/README.md)
- Self-improved — 2026-12-02. Match a fit gauge’s deposited envelope when printing the same feature in another orientation. R91's first end-up holder slice needed 4.889 and 4.890 mm round apertures over the nominally 4.70 mm pegs. The accepted flat R88 peg reached only 4.700 mm. The high corners of end-up layer steps caused the difference. R91 corrects only the build direction, checks the full bead outline, and relieves the connector-facing corner of the upper peg for the approach. Two tight locating points also restrict pitch more than a single gauge peg. The slice and insertion check qualify the proposed design, while physical load, both holes and click feel remain separate fit evidence.

- Self-improved — 2026-12-02. Compare actual layer-two and layer-three feed speeds even when the program uses low acceleration for the first layers. The initial R91 print showed a raised loop on layer two and displaced filament and a flat piece during layer three. Its large pads matched the previously successful R85 contact areas, while its carrier fill still reached 134.6 mm/s before layer four. The retry reduces early nozzle drag while retaining the removable ties and all working dimensions. The camera shows the sequence and the detachment, but the first point of adhesion failure remains unknown. [R91 adhesion retry](hardware/carbon-rod-holders-r91-dual-op1/adhesion-retry/README.md)
  The retry completed with all nine print positions still on the plate. The slower slice is a tested option for this plate layout. The nozzle and plate had also been cleared and the firmware updated, so the successful run does not identify which change prevented detachment.

- User-reported — 2026-12-03. A raised line on one side of the printed R91 lower OP1 locating post prevented the board from seating. The R91 solid had no oversized ridge in section, and its nominal bead model did not predict the physical obstruction. The actual slice started three outer-wall paths on one side of the affected post. A seam ridge is plausible, and the failed surface was not measured. R92 keeps the R88 4.70 mm fit target, prints the longer posts upright and places the starts in a recessed face. Check the whole post through all bearing layers, including the actual extrusion starts and their distance inside the round fit surface. Verify the fitted paddle clearance and both mounting holes separately. [R92 geometry and slice evidence](hardware/carbon-rod-holders-r92-tall-op1/README.md)

- User-reported — 2026-12-03. R92's removable OP1 locators work as a mechanism. Ethan preferred the working short connector-end profile at both ends. The tall locator tipped after layer 51 and before the layer-60 photograph. R93 duplicates the 4.70 mm × 3.00 mm short profile, including the hidden snap features, for the unchanged R92 pockets. The checked slices preserve the bearing size and hidden fit dimensions. The cleanup removed the two old slider hooks from the paddle and the remaining right rail footprint from the carrier. The separate thin strand snapped off the old carrier could not be identified. R92 had modelled breakaway ties and no generated support paths. [R93 fit and source checks](hardware/carbon-rod-holders-r93-op1-cleanup/README.md)

- Self-improved — 2026-12-04. The wall above the upper OP1 receiver is bounded by the journal on one side and the white plug throat on the other. Translating both sides by the same amount gives no extra wall. R94 moves the five board openings together by 0.20 mm and gives the throat only the relief needed for the plug. The measured main strip grew from 0.46 to 0.56 mm, with 0.145 mm nominal plug clearance. Check the same cross-sections in actual deposited paths and preserve the mating board pitch. The single-object A1 mini slice omits the multi-object exclusion comments, so its tie audit measures all actual nearby beads, after checking the tower is separate. [R94 geometry and slice evidence](hardware/carbon-rod-holders-r94-op1-mount-shift/README.md)

- Self-improved — 2026-12-04. The connector-facing rim of the upper OP1 receiver and the recessed journal ledge are at different heights. The R94 shift thickened the ledge 0.84 mm below the board seat. At the seat surface the open arc still meets the plug cutout, and the lower plug gap shrank from 0.245 mm to 0.145 mm. Measure the user-marked edge at its own height before moving the mounting group. The smooth PCB locating posts locate the board sideways. Their underside snap springs secure the posts to the carrier. Vertical board retention must be assessed at the board itself. [R95 seat and clearance review](hardware/carbon-rod-holders-r95-op1-seat/README.md)


### USB identity must not yield to a queued Bluetooth identity

A receiver log alternated accepted USB and Bluetooth sessions while the USB port remained present. The identity handler accepted either transport and could promote a late Bluetooth discovery reply over active USB; subsequent host commands then selected that link on the board. Keep accepted USB primary, ignore a competing Bluetooth identity and close pending Bluetooth when USB takes over. A native fixture reproduces the late identity and disconnect sequence without hardware. Preserve the user's debug pause across the receiver replacement, before any board callback can emit actions.

Source regression success does not verify physical USB handover or explain every wireless timeout. The board's raw input counters reset only in setup; counter resets across a reconnect warrant checking board restarts and actual power handling rather than labelling every timeout as a radio or receiver defect.

The private installer's codesign requirement must begin with `=` when supplied inline to `-R`; otherwise codesign treats it as a filename. Validate the same native signature policy rather than bypassing it with a permissive test callback.


## Touch follow and observer work stay outside pointer delivery

The replacement Sense build reports the DFRobot touch state as D4 in input events. Gate actual cursor posting as well as follow-mode entry: otherwise another mode transition can resume movement without a finger on the pad. Unknown or expired touch data must not permit movement. Discard pending pointer state on touch boundaries; never replay the movement accumulated while untouched. Preserve the independently held scrolling and release paths.

For the adopted wire-side-up Sense mounting, Receiver 208 ignores the retired saved vertical-inversion key and keeps the host's vertical direction. A saved true value otherwise survived the physical flip and still reversed vertical output. Test loading that legacy value through the real configuration parser, preserving gain, axes, horizontal output and touch gating. Installed effective policy is separate evidence from the user's physical direction check.

The direct pointer path still has an 8 ms rate average even when the main Pointer filtering option is off. Receiver 209's temporary comparison bypasses only that average at direct pointer integration. Preserve the smoothed rates used for click/stillness and held-scroll/HUD evidence, and leave the tuned path unchanged. Paired synthetic samples verify immediate pointer reversal, no averaging tail and an exact flag-on revert; those checks do not establish improved physical accuracy.

A native sample of the lagging receiver showed dashboard JSON serialization on the CoreBluetooth/main input path before motion delivery. Move best-effort observer serialization to its own bounded queue; do not solve observer load by buffering, smoothing or replaying pointer input. Burst timing and average report rates are different evidence from end-to-end latency. Inert tests validate bounded observer work and touch gating; the contribution to physical pointer lag remains an installed-runtime check.


## Observer arrival time is not pointer arrival time

After moving dashboard serialization to an asynchronous queue, a gap in the dashboard cannot by itself locate a mouse stall. Compare the native pointer-input arrival timing and the Mac main-queue delay separately. A short timing probe can establish host scheduling delay without buffering or changing pointer delivery. Keep confirmed delivery gaps, candidate causes and the user's perceived lag distinct until a matched active-use trial establishes the cause.


## Recording identity must not repeatedly query Launch Services on the input thread

A native stall sample reached synchronous Launch Services calls through the regular recording-state refresh: enumerating running applications and asking each for its bundle URL. Cache the validated Agent Flow process/launch identity and use NSWorkspace launch/termination notifications to update it. Preserve the exact installation-path validation and recording-session boundary; a recording notification may refresh a missing identity once to handle launch-notification ordering. This removes the repeated lookup without sending any recording command or changing the pointer pipeline. Measure the installed result before attributing all lag to this one path.


## Exclude own pointer posts before AppKit observation

A native profile of choppy Sense pointing spent most sampled main-thread time in AppKit pulling mouse notifications from WindowServer. The global mouse monitor observes the receiver's own posted motion before rejecting it by process ID. A listen-only Core Graphics observer on a separate run loop can reject those own posts before main-thread delivery while retaining the existing NSEvent timestamp and external-pointer handover logic. Keep its event mask to movement/dragging, return every event unchanged, and preserve the prior AppKit path if existing permission does not allow the listener. Creation, enabled-listener readback and actual pointer smoothness are separate checks; do not equate a successful build with a latency result.


## Live version labels identify running code, not the source target

Read the running Receiver bundle version and build from its own status, firmware from accepted board packets, and bootloader/updater from the existing receiver identity report. Mark retained firmware as last seen after a disconnect. The desired version in the repository is not evidence that it is installed. Keep the compact version row near the live controls without expanding input details.

Receiver 260 icon check (2026-12-14). The signed bundle contained the fitted Wand, but both `NSWorkspace` and `NSRunningApplication` still returned the previous artwork. The outer bundle retained its old modification time. Updating that timestamp and refreshing Launch Services registration for just the installed app with `lsregister -f` made both return the new art at six sizes from 16 to 256 pixels. The signature still verified. This tested the two steps together and did not require restarting the Dock.

The read-only dashboard can be a separately running observer which the app reuses. Updating the app bundle does not update that observer's loaded code or served assets. Verify the actual listening process and asset bytes, and update the existing private observer through its normal workflow without creating another hardware connection or enabling recording.

Native diagnostic status is written only when its contents change. Its `updatedAt` marks the last change, not a heartbeat; an unchanged flag must not become unknown just because the wand rests. Verify the exact running receiver process and expire a browser's failed or stalled state requests instead. Keep absent fields unknown. Bridge and display fixtures plus installed browser checks cover this distinction; they do not establish physical pointer feel. — GPT-6.1 Sol, 2026-12-10

## Native input isolation includes the updater and control notifications

Keep mutable input, JavaScript and their timers on the same native run loop, including the DFU peripheral delegate after it takes ownership of the existing Bluetooth manager. A dispatch callback thread has no running run loop for a Foundation timer. Test real timer expiry with the input owner active and the UI thread blocked; an inert fake timer does not check that ownership. Keep AppKit and process-lifecycle metadata queries on main, passing cached values to input without synchronously waiting for main.

Dispatch sources own their file descriptors until their cancellation handlers run. Close a USB or context descriptor there and reject read callbacks for an older descriptor, rather than closing it immediately after cancel. Diagnostic publication may coalesce independently, but its timestamp must describe the captured observation, not a later disk write. The input event stream keeps its original order and timing.

Bluetooth fairness must preserve touch, D6, identity and update messages before motion, including controls behind telemetry in the existing FIFO. Place the periodic input heartbeat before battery/link telemetry so ordinary telemetry can yield. Reserve control priority before queue admission, undo failed admission, and keep FreeRTOS queue calls outside critical sections. These source and fixture checks do not establish physical latency or user acceptance. — GPT-6.1 Sol; Gemini 4 Neon review, 2026-12-10

## Firmware update capacity includes the bootloader and its entry mode

The legacy 0.6.1 DFU packet attribute is limited to 20 bytes even with a larger negotiated Bluetooth MTU. The official XIAO Sense 0.11.0 attribute permits 244 bytes. Select the smaller reviewed attribute and actual CoreBluetooth write length before Start/erase, retain that size on resume, and reject a smaller reconnect capacity before writing. Keep the existing one-packet receipt policy: a receipt does not establish that asynchronous flash work has finished. Firmware must also recognize the reviewed bootloader; changing the Mac alone is insufficient.

The existing Arduino core's 1200-baud reset enters serial-only DFU, not the USB drive used by the official bootloader UF2 package. Use its actual `enterUf2Dfu()` for automatic drive entry from a keyed USB session, through the receiver's existing descriptor. Verify the mounted board separately. A drive can disappear before the file-copy call completes; do not replay an uncertain upload. Read stored application blocks and exact running versions instead. Firmware 20's complete application bytes and the installed 0.11.0 version were checked on hardware, with D6 wiring and saved settings retained. Larger wireless packet negotiation, transfer time and physical pointer acceptance remain unmeasured. — GPT-6.1 Sol, 2026-12-10


### 2026-12-10 — Touch follow and mouse-button follow choices cannot both own movement

With current Sense touch hardware, the older manual-click experiment could stop following after a quiet mouse-button hold while the pad stayed touched. The touch handler cached the unchanged pad state, so it did not immediately reapply follow. The JavaScript button release also retained older entry/exit and pre-hold follow choices.

Receiver213 passes the existing firmware-derived touch policy into the bundled control program before boot. Touch-controlled mouse taps click without entering or exiting follow; quiet holds cannot stop it; scroll release uses the current, fresh pad reading. Non-touch Sense and Puck keep their previous controls. The brief button jolt guards and independent scroll/drag classification remain. Test the real bundled boot and native release methods, including touch changes during holds and clicks from follow-off; checking only the UI option or one of the two owners misses this conflict. Native/shared-program checks do not establish physical acceptance.

## Touch pauses need to consume cumulative HUD input (2026-12-10)

The HUD receives cumulative angular positions. Dropping untouching packets at the output alone leaves their travel in the next delta, so touching again can jump the selection. Advance the raw baseline while retaining the displayed accumulation; consume a fresh baseline after touch resumes. Apply the same touch policy to Switch App's separate horizontal counts, and keep HUD button opening, qualification and release/choose available without touch. Independent review controls retain their own policy. The native HUD and touch-lifecycle fixtures exercise regripping, re-entry without catch-up and finger-off release; they do not establish physical acceptance.

A native mouse hold also keeps its press-time owner through release. Opening a HUD during that hold must not turn its release into a legacy endpoint click. Keep physical edges and raw movement as its one owner, preserve startup/shutdown and lost-telemetry release guards, and prevent the bundled program from adding a second click. The contextual-hold fixture exercises the real UART trial branch, raw handling and release with inert native output; older contextual profiles stay covered separately.

## Update authorization and bootloader entry are separate maintenance boundaries (2026-12-10)

The first actual0.11.0 wireless trial reached authorization but the ordinary0.75-second telemetry supervisor cancelled the link before GO was observed. Keep only Bluetooth authorization under the existing bounded update-flow deadline; do not widen ordinary stale-input detection. The real supervision fixture covers both restored timeout enforcement and unchanged ordinary disconnects. A lost authorization reply cannot establish that the application is still running.

After Receiver221, a second trial observed GO and the normal handoff, then timed out connecting to the updater. Neither trial sent DFU Start or application bytes. No wireless throughput or packet-size result follows from those attempts. Reconcile the observed failed pending target through the existing native protocol before submitting a different request; do not replay an uncertain request.

Bootloader0.11.0 protects its settings pages before entering the application. Its flash permissions persist across a soft jump; Nordic documents reset as the clearing boundary, and upstream issue399 reports a related post-Start OTA regression. That report is not proof of the cause of this earlier connection failure. Firmware22 used the existing core `enterOTADfu()` reset (GPREGRET0xA8) only for reviewed0.11.0, but its subsequent wireless trial still failed before DFU Start. Reset alone did not fix the connection.

The actual official0.11.0 release image puts its peer CRC before its60-byte peer data. Copied BLEDfu code assumed the opposite layout; the bootloader rejected that record and changed its Bluetooth address. Verify the actual release, not the order of two source declarations or a synthetic layout probe. Firmware24 uses the documented SDK11 SVC0 setter so the bootloader owns placement and CRC, then the core OTA reset clears flash protection. Disable the SoftDevice, mask and clear both implemented nRF52840 external IRQ banks, route the vectors and clear FPCA while retaining the current stack before that SDK handler. Its basic-PSP-frame assumption matters on this FreeRTOS/FPU core. Service failure resets to the intact application; older0.6.1/0.6.2 keep their prior path.

Full firmware24 application readback matched all568 reviewed UF2 payload blocks. A real firmware24-to25 wireless update then connected, negotiated244-byte packets, validated the145,296-byte image and returned ready on exact firmware25:62.5seconds transfer,71.4seconds total. The earlier144,776-byte firmware18 update took461seconds at20bytes per packet. Settings, keys, D6 and the adopted mounting correction were preserved. Thirteen focused cases cover the actual handoff, alternate service layouts and failure recovery; those fixtures do not replace this hardware evidence or establish physical pointer acceptance. — GPT-6.1 Sol


## Optional output pacing must keep its original expiry (2026-12-10)

An approved interpolation trial needs a deadline for the original unfinished movement, not a deadline restarted by every new sample. Receiver 222 keeps one known endpoint, a 2 ms ramp and a 3 ms expiry, and discards late or cancelled movement. Fresh deltas arriving across receive turns add once to that endpoint. Native button edges use the actual posted point and cancel the unfinished target. Keep the default-off path immediate and separate, and run no interpolation timer at rest. Inert production-method replays cover these cases; installed dashboard toggles and unchanged saved-file hashes establish switching, not physical smoothness or end-to-end latency. — GPT-6.1 Sol


## Verify the served browser dependency graph (2026-12-11)

Packaging a generated module is insufficient when the loopback observer serves
only an explicit route list. A missing role-map route prevented the dashboard
module from starting, leaving static fallback controls visible. Follow the actual
browser import graph through the observer HTTP handler in a disposable test,
then load and operate the installed page. Preserve keyed card nodes across live
updates so the browser retains focus and scroll anchors. A pin-layout fallback
is not a verified firmware version and must not appear as one in the version row.

Cold-start installation while the wand sleeps must preserve settings without
claiming physical readiness. Restore session choices through the same native
controller, distinguish selected from effective state, and explicitly suppress
a new diagnostic capture when that recording was not authorized. Rollback to an
older receiver must restore its known capture receipt too: newer opt-out fields
cannot affect code which predates them. Inert tests cover rollback/capture and
asleep acceptance; actual native readback proves installed settings, not gestures.


## The debug endpoint belongs to receiver lifetime (2026-12-11)

An on-demand observer started only when the native Diagnostics pane opened. A
browser tab could therefore show connection refused while the same receiver
process kept accepting the wand. Starting that pane brought the endpoint back;
this was not evidence of a receiver crash. Ethan now requires the debug view
available throughout reception and Diagnostics opening Chrome. The app owns one
read-only observer from background startup, recovers its exit and checks reused
server health off the input lane. Window closure must not stop it; Quit must.
A startup readiness boundary prevents health checks from terminating an
interpreter before it binds HTTP. Disposable real-HTTP peers verify headless
startup, slow startup, one owner, owned/reused observer recovery, stop and
foreign-port preservation. Installation and the actual Chrome action are separate
checks; these fixtures never connect to a sensor or start recording.

Observer stdout callbacks must check the same Process identity as termination callbacks before changing startup readiness. A queued notification from a replaced child must not clear its successor's startup guard. Receiver231 adds this ownership check; the real-HTTP lifecycle fixtures still pass.

### Slow held-scroll intent is distance, not a minimum speed

The V3 tracker rejected movement below2.5degrees/s and required a6degrees/s peak, so coherent slow travel could never start scrolling. Preserve signed travel through quiet/zero readings and qualify the existing distance, with stricter slow net/path agreement to reject stationary wander. Keep recoil, single-knock, tap/hold, release and telemetry guards, the speed curve and independent pointer stillness unchanged. Inert production-controller profiles cover slow rates/cadences, tremor, reversal, fresh holds and existing ordinary/fast gestures; physical scrolling comfort remains a separate acceptance check. Found and fixed by GPT-6.1 Sol,2026-12-11.

A scroll classification must also produce output. A short coherent vertical stroke between the gentle and ordinary travel thresholds could scroll a confirmed page but emit no wheel input after an unknown AX result: both small-stroke eligibility checks required a confirmed page. After the existing hold deadline, permit the same measured small stroke on the unknown scroll fallback. Keep early flicks and short-repeat releases confirmed-page-only; preserve Early scroll recognition Off and its original strong-flick preview. Do not infer successful output from a scroll-finished log alone. Paired controller profiles cover output, signs, cadences, noise, release and stale input; isolated AppKit and SwiftUI views verify native event reception and scroll-offset changes. These checks do not identify the cause of every historical failed gesture or establish physical Wand acceptance. Found and fixed by GPT-6.1 Sol, 2026-12-28.

### A settings deadline still has to inspect its final receipt

A directory event can be missed while the native confirmation is already readable. Run the same process/request-identity check on the deadline read instead of unconditionally returning unknown. Keep a missing receipt or changed receiver owner unknown and never repeat the action. Inert regressions cover a known final receipt without a notification, missing receipts and owner changes; they do not establish the cause of a prior dashboard or physical pointer symptom. Found and fixed by GPT-6.1 Sol,2026-12-11.

### Check the time to first motion separately from drag sensitivity

The native drag already uses normal aiming gain. Tests starting at @RAW missed the earlier switch guard, which discarded the start of a short drag. Feed the same timed frames through the Sense host and the native tap recogniser. At 416 Hz the first accepted sample moves from frame 21 to frame 5 after the second press in Receiver 233, while release still takes 30 frames. A quick tap spans both edges and cannot measure drag onset. The shorter guard can pass a physical switch jolt during a double-click. That trade-off still needs a physical trial. Found and fixed by GPT-6.3 Astra, 2026-12-12.

## Selection after a touchpad recenter (2026-12-12)

A touchpad double tap set the stale-button guard. The legacy mouse press
cleared it, but the native press skipped that recogniser. A second hold
could therefore send both button edges while every held movement was
discarded. Clear the guard on a fresh admitted native press. Exercise
recentring, a stale frame, tap, second hold, motion and release through
the real frame router. Counting button edges or stubbing the frame handler
misses this failure. Keep the gain, target probe and scroll rules independent.

The same test must separate the time on the board from the time on the Mac.
A 370 ms gap between touches arrived as 280 ms in a replay, enough to
trigger an unintended recenter. Firmware 26 stamps the debounced D4 edge.
Use elapsed board time for tap spacing and local arrival for touch expiry.
A missing transition breaks the gesture. Exercise both clock and event
counter rollover, duplicate reports, delayed delivery and older firmware.

For a short first click, attenuate small pointer steps only between release
and the next press within the existing 300 ms window. A held drag needs its
full gain. Replays cover the window and the second hold. The Bluetooth
update from 25 to 26 returned ready on build 236 and a real touch produced
both timestamps. Neither check measures screen latency or how a double
click feels. Found and fixed by GPT-6.3 Astra, 2026-12-12.

## Distinguishing delayed input from intentional gaps

Receiver 237 adds one-second input timing summaries. Compare transport callback
gaps, time waiting for the input lane, relative sample age, frame work and actual
event-post cost separately. A gap between pointer posts can include stationary
time, a lifted finger or a deliberate click guard. The startup queue probe expires
after one minute. A quiet probe later in a session cannot rule out a stall.
Do not infer end-to-end visible latency from a single interval.

With Fine scroll steps, a slow V3 start paid a whole wheel line before
switching to pixels. The same input at 2°/s produced a line at 360 ms and
a pixel at 380 ms. Just over ten lines/s the whole-line fallback could
also separate steps by almost 100 ms. Smooth scrolling uses precise pixels
throughout a page gesture. Exclude decision time from the first tick and
retain fractions in line units. Keep native swipes and the old path separate.
The inert page fixture checks both directions, first output, rates, reversals
and release. Applications may scale precise events differently. These are
receiver timings, not measured display latency.

### Match the native event as well as the held speed (2026-12-13)

Receiver 248 kept the controller curve but sent precise pixels even for fast
page flicks. At 60 degrees/s the 247 fixture started with eight wheel lines
and 248 started with 15 precise pixels. Compare the first AppKit delta, unit,
cadence and held total on identical readings. The inert harness does not
measure how far a particular app scrolls. Receiver 249 retains pixel steps
below one line per normal wheel interval and uses the old wheel above it.
An abrupt second flick after zeros could also fail its own rise test. Keep
the rest evidence, qualify the stroke, then ease only the additional speed.
Check reversal, single knocks, release and repeated flicks independently.
Chromium's macOS wheel builder applies 40 pixels per Cocoa tick but reads
precise pixel events directly. The original 10-point convention alone would
create a fourfold change in these hosts. Use the hold's existing target
identity for Chrome and Codex and check the projected rate on both sides
of the handoff. Actual page movement still depends on the app.

### Compare both ways out of a slow scroll (2026-12-31)

On the ordinary held path in Receiver 352, easing below 10 lines per second
after braking used precise events, even with Fine scroll steps off. A small
forward push cleared that brake state and resumed wheel events at only 8.48
lines per second. In Codex and Chrome the conversion changed from about 10
to 40 pixels per line. Check both the brake and the renewed push using the
native events, including release just before the first timer tick. The window
owner can still be known when the page role lookup fails. Keep the existing
recognition timing in that case and test the output units separately. An
unknown window must never inherit the previous hold's scale.

### Compare sideways and vertical scrolling through native output (2026-12-13)

A separate sideways history gesture used a larger gain, finished at rest
and sent native swipe phases. Changing the gain alone leaves different
start, continued motion, restroke and release behaviour. With Smooth
scrolling on, both components now use one page calculation. The tests
rotate the same readings through 90 degrees and compare timestamps,
AppKit deltas, phases, held speed and the next tap. Keep the original
history gesture available when the switch is off. A matching event is
not proof that an app supports horizontal scrolling.

## Screenshot pickup and speech during the HUD (2026-12-12)

A successful circle save only proved the PNG existed. The recording watcher
rejected the original image even after renaming it. It accepted the same save
path with the macOS screenshot marker and the embedded Screenshot comment,
including a copy with the file attributes stripped. Publish a finished image
once in the configured folder. Keep the recording window, deduplication and
prompt assembly with the watcher. Never paste over the focused input.

When a Stop appears missing, compare the speech pin's edge counter with the
receiver's down and up events, then the recording app's decisions. HUD events
alone are not speech presses. Replaying a speech cycle with the HUD visible
and with the HUD key held produced one down and one up in each case. This
does not establish that a particular physical switch closed or that a live
recording attached an image. Found and verified by GPT-6.3 Astra.

## Shared vertices and the two underside slide slots

On the R103 touch paddle, writing the separate vertices of each STL triangle
directly into the 3MF produced a warning-free slice with missing walls.
The same geometry with shared vertex indices gave five consecutive layers on
both slot bridges in the first and reopened slices. Verify a closed indexed
mesh before export and check plastic under both ends of each bridge. The tip
of a triangular catch also lost most of its reach in the toolpaths. A short
flat preserved 0.11 mm beyond the guides on both sides. These observations
concern the [R103 slices](hardware/carbon-rod-holders-r103-flush-paddle/README.md).
They do not identify why the earlier physical slot broke.

## 2026-12-13 — Sense rotation and slow pointer drift

With the original gravity-only calculation a small sideways force at each
reversal can pass the length and rotation checks. In the inert 416 Hz replay
(two readings per report, 84 readings per cycle, 100 degrees/s peak, 0.01 g
sideways), three cycles ended 46 points high. Reversing the force reversed
the result. The per-report gyro path ended level with acceleration on or off.
Use device microseconds, all three calibrated axes in physical units and one
update per accepted report. Repeated button edges are not sensor readings.

Keep slow drift separate. In a 10-second replay, two extra yaw counts above
zero produced five points of leftward travel on both 243 and 244. Balanced
wobble alone ended level. Steady aim deliberately lets consistent slow travel
through. That replay does not establish the cause of a particular hand motion.

## A quiet touch wand may have its gyro off

The normal parked stream can contain just gravity. The dashboard encodes
missing gyro axes as zeros, so use the optional gyro in the accepted Sense
frame, never the dashboard numbers. A bounded sensor hold can request real
measurements without changing the virtual pointer's rate or waking the HUD.
Cancel on contact or lost continuity. The first calibration cannot wait for
the ordinary desk detector because its IMU reports already require a zero.
Keep the calibration key scoped to the board, axes and units. — GPT-6.3 Astra

On a fresh board, touch and key reports can arrive before the first zero.
The same missing gyro movement then affects the cursor, screenshot stroke
and HUD navigation. An unheld HUD and an action pause used to exclude the
very reading needed to steer out of that state. Test initial calibration
separately from later corrections, keep physical contact and recording
guards, and check that resuming preserves any active sensor hold. The
receiver's motion gate supplies the explanation in both views. A missing
HUD must also expire without a pointer event. — 2026-12-19

A two-wire OP1 leaves its unused normally closed input pulled high. Requiring
that pin to read low prevents the first automatic correction even when all
controls are idle. Generate the required button checks from the same profile
as the contact display. Verify open, closed and absent optional readings, and
reject missing or active required inputs independently. These are replay checks,
not a physical fit or cursor accuracy test.

### Sleeping dashboard animation and quick presses

A down, drag and up can all land before the next display frame. Keep both
the press position for picking and the final travel for momentum. A fresh
press must bypass the idle frame limit. Test it just after a paint as well
as from sleep. Pause the animation clock offscreen without resetting the
header height, otherwise scrolling changes the layout under the user.
The Diagnostics fixtures cover these cases without input from a Wand.
— GPT-6.3 Astra

### Handwriting needs a visible client

On macOS 27, a background-only PencilKit probe returned blank even for known
good strokes. Showing a nonactivating writing panel let the same client read
the drawing without taking keyboard focus. Keep the panel visible through
recognition. Preserve even single-point strokes, normalise a whole line once
and reject earlier results after a new stroke, undo, clear or cancellation.
Synthetic lettering checks the pipeline. Real Wand accuracy needs labelled
physical strokes. — 2026-12-16

Test the speech button separately from the recording flag. Draw to Text
could refuse entry during dictation, or open and then lose the draft when
the physical speech press arrived before the recording state changed.
Allow speech through while the pen owns the mouse switch. Replay both
press orders and a speech tap mid-stroke. Check that the same draft
survives, speech gets both edges and no click reaches the desktop.
The visible panel recognised six simulated strokes as “hello” and submitted
only to the original test field. — GPT-6.3 Astra, 2026-12-24

### Check the actual launch context and the rendered paths

A visible writing panel alone need not be enough. On macOS 27, a direct
launch of the same test app returned 90 blank readings while launching it
through Launch Services in the background returned 90 nonblank readings.
Test the installed launch route. A layout service error before recognition
says nothing about penmanship. Save completed strokes before waiting for a
reader and guard late results by draft revision. — 2026-12-27

When several petals or polygons share a filled path, wind them in the same
direction as CGPath.addEllipse. With the default nonzero fill, opposite
windings can cancel at overlaps and cut holes in the artwork. The elemental
spell fixture checks both shapes. Check offscreen frames through turns and
release as well as the numbers feeding the renderer. — 2026-12-27

## Distinguish switch levels from button actions

A switch can have two connected signal leads even if an older firmware profile reports
only one. Compare both raw levels and edge counters during the same presses before
choosing a contact. Opposite levels at rest and during a full press do not establish
simultaneous edges during travel. Firmware 32 preserves the logical mouse bit when
using a verified normally open contact. Use its separate contact record for the
electrical level. A disconnected input has no observed value.

A spare connection must never feed the pointer. Verify its identity and layout, start
from a fresh released baseline, and require the same key to go down and up while the
active Wand is idle. When a host listens for button reports, it replaces the offline
sleep timer. Check the spare's own deadline and the correct sleep chord for its firmware.
