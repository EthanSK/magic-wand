# Feature flags

For developers, read and follow [Magic Wand feature flags](../../../.agents/skills/magic-wand-feature-flags/SKILL.md) before adding or revising a control. That skill owns defaults, placement, versions, help and release checks. This guide explains how the controls work.

The main cards include pointer and drag controls, the current scrolling curve
and features that can delay movement. Use ? for an explanation or click
a chart to see the input up close. The switch controls On and Off. A version menu compares earlier
behaviours without changing that switch. Latest is always the starting
point. A preview lasts across a page reload or Wand reconnect. Choose
Latest, reset overrides or restart the Receiver to finish comparing.
When you preview an earlier brake, it controls reversals until you switch
the brake back to Latest. Your separate gradual reversal choice is kept.
Open More Feature Flags to search by name or effect.
Show descriptions expands their explanations without changing any settings.
Every card has a native-owned session switch, its selected value and compiled app
default. Hover for the behavior and the effect of ON on its processing path.
A longer calculation is not a measured latency result.

Session selections remain editable while the receiver is running and the wand
is asleep. They show Inactive until the wand connects; no live physical effect
is claimed while disconnected.

Session changes use the same controller as native Settings and MCP. They survive
reconnection, but receiver restart or Reset session overrides restores the saved
settings. Inactive choices can be selected; their displayed inactive state says
that the current path bypasses them. A held mouse or role button must be released
before changing that ownership. Permanent changes remain agent-mediated: there is
no global Save Defaults control or dashboard Git writer.

Pointer filtering, pointer smoothing, output interpolation, catch-up and
scroll-speed smoothing default OFF. Touch to move and Holding still detection
default ON.

In Orientation, hover over the gold Gyro offset arrow or focus it to see the
signed rates in board axes. The arrow points along the offset subtracted from
the raw gyro readings. Its length is normalised. Zero view resets only the
illustration. The chart and the calibration stay unchanged.

**Power Mode (Magic Trail)** starts on. You can change it during first
setup, at the top of Settings or in Debug. The same switch controls the
trail, spells, click and scroll effects, recording flames and HUD decoration.
If either of the old switches was off, effects stay off until you turn them on.
Your trail styles and mix stay saved. Use **Try a trail** to choose a look
for each mode or **Trail appearance** in Settings to adjust the strength.

**HUD transitions** lets the selected item lift and the outer buttons open
smoothly, even with Power Mode off. Turn off HUD transitions or use Reduce
Motion for immediate changes. Smooth HUD selection is a separate option.

**Touch to pause HUD aim** keeps the highlight where it is while you adjust
your grip. Lift your thumb to continue. When you open Current app with the
mouse and left buttons, you can aim with your thumb on or off the pad
until you release both buttons. Touch to aim takes priority when on.
**Back and forward in VS Code** lets you hold the mouse button and swipe
sideways over text in the active editor. Release to go back or forward one
location. Use Agentic Mouse 565 or later and the updated VS Code extension.
Wide text keeps sideways scrolling at both ends. If the Wand cannot confirm a
single editor with short lines, it keeps scrolling. This includes split and
diff views, terminals and reviews. Turn this trial off to scroll everywhere.

**Review circle** draws a thin green circle at the edge of VS Code in
Review changes. The tip follows your turn in either direction. Stop to
let it fade. Pausing the review clears it. Reduce Motion and Nods and
shakes for reviews hide it. Stage files keeps its usual view.

**Pause review circles on touch** lets you point and select text in Review
changes and Stage files. After lifting your thumb, start a fresh circle.

**HUD double-click to right-click** opens a shortcut menu when the HUD
starts closed. One tap switches apps. Double-clicking an open HUD closes it.
With Agentic Mouse 564 or later, choosing V1 temporarily replaces right-click
with switching back one app per tap. It counts for 250–300 ms after the
last tap. Choose Latest or restart the Receiver to return to right-click.

**HUD backgrounds** starts off. It saves the same choice in Settings, the Debug window and
the browser. With Agentic Mouse 557 or later, the pictures on Home work
with Realivy mode and Magic Trail off. Use **HUD close-ups** to change the
crop. On older builds, Realivy still controls the pictures and the ivy together.

**Double-click on the pad V2** allows up to 3 points of movement on the
second press. Release in under 220 ms for a double-click. Move farther to
drag from where you pressed. A tiny, quick drag can count as a double-click.
V1 starts a drag on the first point. Off sends the second press straight away.

**Hold a button, then click V4** keeps Current app and screenshot selection
open as long as you hold either button in the pair. Release both to finish.
V3 ends the shortcut when the side button comes up.

When a release brings back a complete earlier behaviour, it has its own
version. **Latest · V4 (restores V2)** means the Receiver ships V2 aiming
again. **V2 this session** means you picked V2 yourself. Selecting Latest
clears just that preview. On and Off stay as you set them.

**Pointing upwards V4** restores V2 aiming after a report of reversed
movement on pickup. It follows the handle near the ceiling. Pointing past
straight up can reverse movement. V3 tries to follow you past vertical,
but the pointer can stay reversed after pickup. V1 follows handle twist.

**Better double tap detection V7** centres the pointer when you lift your
thumb after two quick touches. Move right twice or left twice to keep moving
instead. Each touch needs a clear sideways sweep in the same direction.
A knock, one sweep or a change of direction still counts as a double tap.
Each touch and the gap can take up to 300 ms. V7 leaves pointer speed alone.

V6 checks both touches for a deliberate
sweep, even after moving quickly. A sharp up or down jolt can count on
either tap. A steady sideways reach still counts as a sweep, even during a
jolt. If one touch is unclear, the other needs to be a clear tap.
With touch jolt protection on, the pointer can move up to 30 points less
at the start of a fast second movement after a knock. V5 looks for a quick
turn during a tap of up to 170 ms and can miss a large jolt. V4 checks
both taps together but rejects movement past 40 points.
The 300 ms limits for each touch and the gap stay the same. Moving the
pointer still works immediately. V3 lets a tap wobble up to eight points
if it springs at least halfway back. Each touch is checked separately.
Quick sweeps with a lift in between still move the pointer. V2 allows
four points of total movement per touch. V1 only checks the timing.

**Match the light to your speed V5** dims blue when it shares the light
with red or green. With Agentic Mouse 560 or later, green pulses briefly
when you move to another HUD item. Choosing an item gives a longer pulse.
V4 keeps the earlier brightness and feedback.

**Figure eight to cast while recording** starts on at the top of Main
(Pinned) under Experimental. With Power Mode and Cinematic spells on
Latest, the flame follows straight away. Trace a loose figure eight at
any angle, then move freely. Lift your thumb to end the spell and keep
recording. Turn this off to start recording spells with free movement.
Mouse and HUD spells keep their own gestures.

**More to do in the Debug sky** starts on. Click or drag in each scene
and see how it responds. Turn this off to keep the earlier interactions.
**Beyond the white room** still controls access to the extra stages.

**Cinematic spells V7** lets you read along a line or slowly trace a word
without casting. Start with a brisk movement. Change direction several
times in mouse mode, draw a figure eight while recording or circle twice
with the HUD open. Once you cast you can slow down. The blue trail opens
into one flowing arc behind the maths spells. The recording flame passes
between six living spells. The HUD keeps the illustrated journey.
A development launch with AGENTIC_WAND_TIMING=1 shows the current spell
and its creator above the trail, even with Show spell stats off.

**Cinematic spells V6** keeps a mouse or recording spell visible while you
click, drag, hold still or scroll. Release the button and keep moving to
carry on from the same point. Lift your thumb to finish. V5 ends the spell
when you drag or scroll.

Both versions use the latest Power Mode trail. Keep changing direction
to cast. In V6, fine branches of lightning spread behind the pointer.
Each cast starts on a different one of 15 shapes, including the rotating
four-dimensional cube. A development launch with AGENTIC_WAND_TIMING=1
also shows who made the shape. V5 uses the cube and wider spikes.
During recording, draw a figure eight to make the flame fold into new
shapes. If your thumb slips while waving without a click, touch the pad again within half a second
and keep shaking to carry on.
Lifting still stops the pointer immediately. V4 keeps the earlier eight scenes
and the shorter time to return. With the HUD open, both use the illustrated
journey through space.

**Magic Trail V25** sends neon drops along the page. Fireballs take
their place while recording, and little flowers trail leaves in the HUD.
Slow scrolling gives them more time to cover the same distance. A fast
flick keeps its pace. V24 keeps the previous shapes and timing.

**Magic Trail V24** lets specks of earth fall from the green vine in
HUD mode. Scroll and the trail follows the direction and speed of the
wheel events sent to the app. V23 keeps the brown stem and earlier speed.

**Magic Trail V23** builds the blue waves more gradually. The HUD now
uses Realivy along the path even with the border off. Change the border
with **Realivy mode** and the moving style in **Try a trail**. Clicks,
drags, scrolling, turns and spells still follow the mode you are using.
V22 links the moving leaves to the border.

**Magic Trail V22** follows the size and tilt of your movements. With
Cinematic spells on Latest, circle twice in the HUD for the illustrated
journey through space. You can leave Realivy off. With the HUD closed,
keep changing direction to cast a particle spell. Circling a subject
while recording leaves it clear. If your thumb slips while shaking, touch the
pad again within 0.36 seconds and keep shaking to pick up where you left
off. The pointer stops as soon as you lift. Time off the pad earns nothing.

**Magic Trail V21** adds Echo Bells and Snapline Sling. Choose V21 to
cast by changing direction in all three modes.
A sharp turn followed by a rough circle is less likely to start a spell
while you point something out. Once the spell starts, keep moving to see
all eight scenes. The order changes on each pass. The extra scenes work
with the blue pointer, recording fire and the green HUD trail.

V20 keeps six scenes, the earlier response to rough circles, drag brackets
and quieter blue waves. V19 keeps those six scenes with the earlier blue
waves and no brackets. These choices leave screenshot gestures unchanged.

**Magic Trail** keeps the recording flame at the foot of the pointer so
you can read nearby text. It bends away from fast movement in any direction.
Touch the Wand pad to aim. The fresh end of the blue trail crackles briefly.
Choose V12 for the taller flame and earlier lightning, or V11 for upright fire.

**Magic Trail V18** adds a glint beside the pointer when your thumb lands
on the pad. Look for a flick of leaves with the HUD open or a spark while
recording. Touch alone never clicks. V17 keeps the earlier touch response.

**Magic Trail V17** starts a spell on the third loop around the same spot.
The first two loops keep the middle clear. Keep circling to build the spell.
Stop to start over. This works with the microphone on or off. The blue
trail has longer waves, forks at sharp turns and spills forward at a stop.
With **Realivy mode** on, watch the leaves sway around the HUD. Fire lights
the ivy trail when the HUD is open during recording.

**Magic Trail V16** keeps circles clear and uses quick changes of direction
to cast spells. It adds a loop of fire at sharp turns during recording.
In Realivy mode a loose leaf sails past a sharp turn and flutters down, even after the vine fades.
A brief figure eight during a spell keeps your place in the story.
V15 keeps sparks alone and the earlier timing. Both keep the small flame while you aim.

**Cinematic spells V4** adds an African sunset to the nature spell. Keep
circling with the HUD open to bring the elephants to the river.
V3 keeps the forest before the changing worlds. Choose Magic Trail Latest,
V16 or V15 for these worlds.
The trail stays visible while the next picture loads or if Metal is unavailable.

**Agent Flow circling** starts on in Main. During a live microphone recording,
circle a subject once with the Wand. Rough ovals and squares count. You
can also sweep back and forth twice along a line in any direction. Both work
with the HUD open when the pointer moves. Moving a control or scrolling
won’t take a screenshot. V2 keeps circles alone outside the HUD. A green outline and
“Screenshot taken” confirm it. One full larger loop around the same subject
updates that attachment with Agent Flow 687 or later. A pause ends the gesture.
The screenshot buttons still work separately. Allow Screen Recording for
Wand Receiver. Automatic captures need both updated apps. V1 waits for
about two and a half matching loops. Changing this version leaves the
spell gesture alone and turning off Magic Trail still lets you take a screenshot.

**Move the Wand HUD** lets you press a card and drag straight away with
the Wand or mouse. Each screen remembers its own position. Double-click
without moving to reset the HUD on that screen when you release.

**Preview trails in Agent Flow** starts on in Main. With Magic Trail and the
recording fire enabled, choose the bolt, flame or leaf while dictating. Click
the same choice again for Auto. Only the appearance changes.

**Magic Trail** adds light along the edges of a figure eight.
V13 keeps the earlier
circle trigger. V14 hides the steady flame on contact. Latest lets you aim
with the small flame and sparks once as you touch the pad. With **Cinematic
spells** and Magic Trail on Latest, circle in the HUD to move through different worlds.
V2 keeps the earlier skies. **Spell stats** includes lines and the buildup.

**Try a trail** at the top of Debug View uses the native renderer in the
Mac app. The preview can’t cast, change your settings or take a screenshot.
Choose **Previous**, **Next** or **Random** in either view. The browser
plays samples drawn by the Mac renderer. Open Debug in the app to draw
freehand. Both previews need Power Mode, even if Magic Trail is off.

Choose Mouse, Recording or HUD. **Set for session** tries that look with
your pointer until you restore the saved choice or restart the Receiver.
**Save** keeps it for that mode. The other two modes stay as they were.
Turn on Magic Trail and select Latest to see your choice on the pointer.

**Drag notifications** uses a single press and a short sideways drag.
Latest briefly hides the pointer during the drag and returns it to the press
point on release. Using another mouse, switching apps or changing the display
layout cancels the return. V6 leaves the pointer where you let go. V5 sends a
swipe in place, which Notification Centre can ignore.

**It’s your bedtime** is a Visual trial in Main and a saved switch in Settings
under Magic Trail. It starts on. The trail gradually dims over the two hours
before your bedtime in Agent Flow Settings. At bedtime it reaches 30% of
your usual level and stays there until wake-up. The brighter parts of a
stroke can still overlap. Turning it off or removing the schedule restores
the usual light. Muting speech is independent. The pointer and the lights
on the Wand stay the same.

**Gyro rotation** defaults ON for Sense and needs Rotation compensation.
It uses each calibrated motion report to follow wrist rotation. When rotation
is slow and the measured force is close to gravity, the receiver corrects
the estimate gradually. The pointer never waits for this correction.
Turn Gyro rotation off to compare the previous gravity-only calculation.
Pointing straight up or down leaves no reliable gravity reference for roll.
Neither setting changes pointer acceleration or how the pointer stops at screen edges.

**Click where I pressed** remembers the spot under the pointer when you
press the mouse switch. Release to click there. A scroll, drag or shortcut
still gets the whole gesture. Turn it off to use the release position.
**Keep clicks steady** is separate. It helps you hit the same target again.
**Mouse click accuracy** measures the distance from press to posted click.
With press targeting on, a reading of zero can simply mean both points matched.

**Holding still detection** keeps the pointer in place when your hand moves
back and forth around one spot. A clear stroke starts movement again.
Turn it off to let small movements through. Pointer filtering uses a
separate path.

**Show cursor in Wand screenshots** is off by default. It asks macOS to
include the real cursor inside the area drawn with the top-left button.
The pointer starts at the first point, so the edge can crop it. The line
and confirmation stay out of the file. Each stroke keeps the switch
value from when it started. Other screenshot tools keep their own settings.

Explicit saved and session choices remain distinct from these app
defaults. The existing private settings owners are retained; no defaults JSON
migration was added.

The independent direct-pointer comparisons include speed response, small-motion
rejection, fractional movement and long-gap protection. Fractional movement ON
carries less than one unit per axis; OFF truncates each direct cursor step toward
zero and loses tiny motion. Changing the setting clears its cursor remainder and
leaves gesture/click evidence and wheel fractions unchanged. Long-gap protection
ON caps integration at 25 ms by default, adjustable from 1 to 50 ms. OFF removes this
cap but retains the accepted 1–50 ms input bound. It does not drop old packets.

Keep clicks steady protects each tap for 200 ms, including the 70 ms release
guard. The ordinary 50 ms press guard shortens to 10 ms for a selection
drag. During a repeat press, a clear drag can move sooner than 200 ms.
With the button released, even a flick stays put. Switching this off
bypasses the press, release and tap guards. Touch double-tap centering, HUD double
right-click, triple-click screenshot, pointer during held HUD, sustained scroll,
vertical inversion, flick/review/guide and quiet-hold choices are also exposed.
Inactive modes retain a selected choice instead of an inert switch.

The default current Sense roles remain bottom-left HUD and bottom-right Agent
Flow. Swap bottom keys is an optional OFF-default comparison. It moves the entire
HUD role and Agent Flow role together; D9 sends no Agent Flow command. Roles come
from wand.json and physical identities from replacement-keys.json, composed by
scripts/control_roles_build.py for native and dashboard consumers. Firmware19
retains its historical bottom-rightD5 identity; current firmware25 remainsD6.
No firmware flash or electrical rewiring is required.

V3 first hold scrolls a real scroll area and drags a proven non-scroll target,
including a native window title bar. A tap followed by a second held press is an
explicit selection drag. A sustained scroll continues while still and held;
release stops. The separate V1 flick gesture stays inactive inV3.

Check buttons temporarily pauses outward wand commands and observes the existing
pin reports. Fresh full cycles for four fitted keys, both OP1 contacts and touch
complete the check once all controls are released. Completion, Cancel, disconnect
or the three-minute timeout restores the prior pause. A test pause is not saved,
so a receiver restart restores the normal saved pause. No diagnostic recording is
started, and an ongoing Agent Flow recording is not stopped.

The loopback observer accepts only bounded same-origin requests, shares the MCP
mailbox lock for trials, waits for native receipts and never retries an unknown
result. It opens no hardware. Sensor Hz, received motion reports per second and
posted pointer events per second remain separate. Smoothing does not increase any
of these rates. Ordinary direct output posts macOS mouse events without pacing;
the optional 3 ms interpolation trial is a separate OFF-default path.

**Speed up or slow down in the same direction** starts on. The first flick is unchanged. Another
flick adds speed over 80 ms. Pause your hand and move slowly in the same
direction to slow down. The app decides whether a sideways swipe scrolls
or navigates. The older **(Bad) Smooth scrolling** trial starts off in More.
It used to take over sideways swipes. Try it for vertical page movement.

**Mouse click accuracy** is off in More. The **Debug** badge means the
switch measures something without changing how the Wand responds. Turn
it on to see how far the pointer moved during each click. **Experimental**
marks a trial and can appear alongside Debug.

An outline keeps a card’s graph live. Only the switch changes the setting.
If a temporary choice differs from the default, the card highlights
**On this session** or **Off this session** next to the default.

**Ease back to slow down** works separately. Flick down and keep holding.
Ease back up a little, right away or after a pause. The page keeps going
down. Move farther back to keep slowing down. Hold still to keep that speed.
With **Reverse gradually or quickly** on Latest, you have more room to
slow down below 2.5 lines a second. At the top or bottom, flick back once
if the app confirms the page has stopped there. If it cannot tell, or the
page is still moving, your first move back slows or stops the page.
Keep holding. Before you flick again, the page must already be stopped
or barely moving, at most four scroll lines per second. Then ease off and
give it a fresh flick to reverse. V8 needs the brake even at the ends and
has less room at a crawl. V7 allows a turn after a smaller slowdown.
V6 takes a firmer second flick. V5 needs a clearer dip or a longer pause.
Choose V4 to reverse in one much faster flick or with a steady return
through a stop. V3 reverses as you approach the speed of your first stroke.
With that option off, a firm flick up reverses this scroll. Let go to start a new one.
Direct scrolling follows your hand instead and bypasses both speed controls.

**Show “Wand calibrated”** is off by default in Debug. Turn it on to see
when Automatic calibration saves a new reading. Restoring the last reading
stays quiet. Hiding the confirmation leaves calibration and warnings on.

Turning **Smooth scrolling** off restores the following **Fine scroll steps**
behaviour. **Fine scroll steps** starts off in Main. **Draw to screenshot** starts on.
On a confirmed scroll area, a steady vertical stroke can qualify early even
at low speed. Latest starts a slow vertical hold with a single pixel and keeps the steps small
at up to ten lines per second. V1 keeps the first full wheel line. Apps can interpret wheel and pixel events
differently. The setting leaves sideways gestures and drag recognition alone.
After Back or Forward, lift your finger to reposition the wand.

Hold the top-left key, draw any shape and release to save a PNG in the
Mac's screenshot folder. The rectangle uses the whole stroke, including open
ends. Its width and height must each reach 18 screen points. The cyan line
stays visible until its result appears, then fades in place. Green confirms
a saved screenshot. An orange crossed box means capture or saving failed.
You can draw the next selection while the previous one saves.
**Rainbow screenshot line** changes the colour only. The
shortcut uses macOS 15.2 or later and needs screen recording permission.


**Single hold to resize** starts on. When a first hold normally scrolls,
a recognised resize handle or resizable window edge starts a native drag.
Turn this off to skip resize detection for that hold. A tap followed by
a held second press still drags. Title bars and ordinary scroll areas keep
their usual behaviour. If held scrolling is off, a normal press already drags.

**Native triple-click** starts on. Three quick clicks in the same spot let the
app handle the third click as a triple-click. Off sends ordinary clicks.
The first two clicks and second-press drag work the same either way. If
Screenshot triple-click is on, it takes priority. Changing either switch
starts a new click sequence.

**Catch up late movement** and **Play back late movement** start off.
The first combines overdue steps in the same delivery into one move. Playback
spaces accepted late pointer steps at double speed, including reversals.
It takes priority over combining and output smoothing. The receiver drains the
queue in order at 64 steps or before scheduling more than 50 ms ahead. A
change of pointer owner or a release cancels pending steps. Neither mode
recovers sensor readings already merged on the wand.

During a firmware update the connection pill follows the receiver's updater,
including acknowledged transfer progress, restart, verification and failure.

## Automatic calibration

Leave the touch wand on the desk with the keys and pad released. The receiver
checks the gyro for a few seconds. It remembers the resting rate on each axis
for that wand and mounting orientation. A new wand needs its own reading.
The card shows when the check is running and whether the result was saved.
Turning this off for the session keeps the existing calibration. Reset returns
to automatic checks. The orientation picture still uses raw gyro readings.

## Sensor rate

Choose 104, 208 or 416 Hz for the current session. The selected button
shows the request. **Wand** shows the last confirmed rate. Reset restores
the previous configured rate. Hold and release the mouse as usual to resize
on a recognised handle. A custom divider exposed only as page content may
still need a tap followed by a held second press.

Battery comparison stores totals locally by wand and firmware. It counts
active Bluetooth time, with pauses, desk sleep, charging, updates and sampling
gaps excluded. Voltage drop includes rebounds and only uses consecutive
readings within the same rate and the 3.55–4.05 V band. Allow at least 30
minutes per rate for a rough comparison. The battery indicator is estimated
from voltage. This comparison cannot measure capacity or isolate sensor power.
