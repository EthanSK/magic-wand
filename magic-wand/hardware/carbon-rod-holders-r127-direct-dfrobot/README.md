# R127 · Two lower keys and a rocking DFRobot

[Try the fitted click](../carbon-rod-holders/assembly/?version=r127&component=press) ·
[Fit the keys](../carbon-rod-holders/assembly/?version=r127&component=keys) ·
[Check the rod](../carbon-rod-holders/assembly/?version=r127&component=whole)

The [R125 four-key version](../carbon-rod-holders-r125-board-clips/) and
[R126 diagonal Grove trial](../carbon-rod-holders-r126-two-keys/) remain selectable.
These are fit trials. No physical fit or switch feel is implied by the animation.

## How it clicks

The two shoulders on the battery sleeve carry the board. The board rocks on the
front of those shoulders. The two flat caps move slightly with it, under the
stationary heads. The mouse switch returns it. A small oval under the board
contacts the button. The long paddle, post bar, hinge pin, pin clip and separate
lift stop are gone. The backs of the arms limit upward travel.

- **two-key-board-pivot, two-key-direct-click.** Direct contact with the bare PCB
  puts the reference board against the switch case after about 0.65 mm on these
  shoulders. The 0.60 mm pad allows the full nominal stroke. Its case clearance is
  0.45 mm at 0.40 mm and 0.24 mm at 0.60 mm. The margin at 0.809 mm is just
  0.024 mm. Treat that last position as a limit check. Do not force this travel.
- **two-key-pivot.** The ideal thumb force is the button force times the distance
  from the pivot to the button divided by the distance from pivot to thumb. All
  distances in the table are in mm, perpendicular to the pivot. Friction, lead
  stiffness, flex and switch variation are unknown.

| Pivot | To button | To centre | Force at centre | To upper gold area | Force there |
| --- | ---: | ---: | ---: | ---: | ---: |
| R125 hinge | 41.72 | 38.21 | 1.09× | 31.90 | 1.31× |
| Rear PCB edge, hypothetical | 31.37 | 27.86 | 1.13× | 21.55 | 1.46× |
| R127 shoulders | 19.97 | 16.46 | 1.21× | 10.15 | 1.97× |

Press over the button for the easiest click. All three give 1× at that spot.
The upper sample is at Y +6, close to the gold edge. At Y +15, above the gold,
the new lever has only 1.15 mm left. Avoid pushing there. If clicking high is
important, the longer hinge has an advantage.

## Fit and removal

- **two-key-lower-row, two-key-reach.** Both lower keys retain their positions.
  The reference touch area has a 2.95 mm gap to each cap at the centre.
  Keep the finger rests clear. The carrier is 50.70 mm along the rod, down
  from 60.90 mm. Its sleeve extends 4.30 mm beyond the board. The rod stays full length.
- With the cell out, thread the white OP1 plug on its side. Once above the deck
  shift towards the button, lift past the arm and turn. Fit the OP1, curve its lead
  underneath the sleeve, then fit the two OP1 posts and switch. The
  [motion checks](exports/fit.json) include the flexible lead and both wired
  socket paths. A real harness still needs slack and clearance at the bends.
- **Dry fit before adhesive.** Lower both board holes together. Confirm the plug
  clears the arms. The [DFR0030 reference](../carbon-rod-holders-r30-dfrobot-hole-mount/)
  assumes a 35 × 22 × 1.6 mm board. The pitch is 15.5 mm. Relief on the
  outer edges accommodates a possible 15.0 mm pitch in CAD. For assumed 3.0 mm
  holes the smallest radial margin on cap insertion at 15.0 mm pitch is only
  0.014 mm. Test both holes, then the loose caps. Stop at resistance.
- The component-side electrode projects 0.07 mm below the modelled PCB. A
  9.2 × 12.3 × 2 mm space between it and the socket was checked for parts.
  Verify solder, components and the actual board against it. Align the oval
  tab's notch with the centre of the lower board edge. Allow 0.05 mm for film
  on its flat face. Check for free return with no pressure at rest before bonding.
- Put the cap openings towards the lead. Slide each under its head and lower
  the tooth into the hole. Try the centre and both sides. To remove a cap,
  support the arm, lift the tooth slightly and slide back towards the button.
  Remove the board before servicing the OP1. Follow the plug route in reverse.
- **two-key-battery.** The stationary sleeve braces both arms below the connector.
  The cell therefore stays off the rocking board and the moving cap teeth.
  Insert the disconnected 27 × 11.8 × 3.9 mm pouch from the right after checking
  return. Leave its leads to the side of the stop. Nominal side and height
  clearance is 0.25 mm per face. Check the real lead end and wrap. Never force
  the pouch. Lift out the stop before sliding the cell back out.
- **two-key-keep-strength.** The ribbed arms have about 53 mm² at their roots.
  The narrowest exposed post neck is about 2.6 mm². Layers run along the posts.
  Support the roots while fitting caps. Grip, retention, heat, fatigue and
  snap strength need a physical trial. The XIAO holder, keeper, cable clip,
  finger contact surfaces and lower grip stay as before. The existing clip
  illustration shows its full wire capacity. No new wiring layout is specified.

## Plate and checks

[Editable plate](exports/plate/layout.3mf) · [Path checks](exports/plate/checks.json) ·
[Offline package record](exports/plate/print-only.json)

The kit contains the holder, both OP1 locators, two R125 caps, the oval pad
and a cell stop. The carrier stands on its rear face. After cooling, peel
the brim out of the rod openings. Clip the open supports beneath the two
wings and finger returns from outside. Brace each return and cut the feet
before removing the support. The Choc wells, rod, battery slot, stop hole,
OP1 plug path and cap slots must stay clear.

Cut the two columns behind the posts from the back with the board out.
Support the roots while trimming any marks. Avoid levering on the heads.
Cut the single frame tie on each loose cap and trim it flush. Preserve the
two tooth layers and the three roof layers. Remove the brim from the stop
at its head. Keep the three-layer oval flat. Brims, supports, frames and
tower are waste. Support removal and first-layer adhesion are untested.

Run design127.py, guide127.py, fit127.py and the sibling view126.mjs with this
revision's guide path. Register with guide127.py --register --current only when
this is the latest checked version. Use the repository's guarded CAD runtime
and earlier rod modules. In fresh scratch run plate127.py with an output
directory, then audit127.py with that directory. The audit checks both the
native slice and a reopened slice. No job is sent.

For carried mass, run the sibling mass126.py for the [R125 and Grove reference
plates](../carbon-rod-holders-r126-two-keys/exports/mass.json), then plate127.py
with a separate scratch path and --mass for the [R127 parts](exports/mass.json).
The comparison uses the same PETG settings for every fitted part and excludes
supports, disposable ties, tower and brims. Include the stop and oval even though
they are small. Electronics, keys, adhesive and lead differences are separate.
