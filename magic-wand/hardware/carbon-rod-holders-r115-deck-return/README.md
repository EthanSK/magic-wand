# R115 · Open key access and clear key travel

Open [the underside](../carbon-rod-holders/assembly/?version=r115&component=keys&view=finger_rest)
with the hinge up. On the right, the finger rest rises before it turns
left. It meets the base above the three small holes. The battery guide
and the spring remain independent of the arm.

Only the [key carrier](exports/key-carrier.stl) and
[DFRobot paddle](exports/models/Touch_Paddle-assembly.stl) change from
[R114](../carbon-rod-holders-r114-rail-rest/). The switch, its two OP1
locators, hinge, lift-stop bar, touch posts and clips retain their positions.
The complete plate remains a local review candidate. No printed fit is claimed.

## What to check in the assembly

- [Full key assembly](../carbon-rod-holders/assembly/?version=r115&component=keys),
  steps 20 to 23. Keep the rod and pouch out. With the underside facing
  you, start the lower right socket beside the empty rod channel. Slide
  it between the rest and the deck. Start the upper socket outside the
  curve, then move in towards its seat. The upper socket starts 3 mm
  farther out than before so its contacts clear the arm on the way in.
- Steps 25 and 26 show the battery and keycaps. The old sloping stops
  limited how far the touch paddle could twist. An inward-leaning key
  could hit one. Both stops and their matching runners are gone. The
  short surround at the mouse switch reaches 1.10 mm farther down.
- At step 27 the cradle ends at the board. The active face stays level
  with the estimated key rims. There is no thumb ledge below the corners.
  Both lift-stop windows are 3.60 mm tall, up from 3.00 mm. Dropping
  each entire sill 0.40 mm and raising the roof 0.20 mm preserves the
  1.60 mm lower wall. The nominal gap beneath the bar is now 0.82 mm
  at rest. The bar can still stop the pad lifting.

## Fit limits

The [motion check](exports/fit.json) took the switch through 0.809 mm
at 21 positions and 25 combinations of shift and tilt. The [twist check](exports/yaw.json)
found the carrier first at rest, halfway and fully pressed, in both
directions. The remaining case gap at the extreme full-press twist is
only about 0.04 mm. This is a model bound. A real print could still rub.
Check return with and without the bar and at both corners before use.

The lower key test swept a rectangular cap 3.5 mm down, both centred and
with an assumed 0.6 mm inward offset and 3° lean. The tilted test reproduced
contact with the old guides and left at least 1.35 mm to the new paddle.
The test is deliberately conservative. The actual key travel, cap play,
solder size and printed shape have not been measured on a new build.

## Slice and cleanup

On the 0.4 mm A1 mini plate, layers five and six use 0.14 mm and
0.26 mm respectively across all parts and the tower. This places the
click tip at 0.94 mm and returns to the normal grid at 1.20 mm. In both
slices the computed tip error stays below 0.011 mm. This is a toolpath
comparison, not the accuracy of the physical printer.

The [arm and socket inspection](exports/inspection.json) found at least
0.62 mm clearance to the battery and 1.22 mm to the rod. The narrowest
of 173 root sections measured 4.16 mm². The lower and upper socket paths
passed 234 and 167 sampled positions respectively, with nominal local
clearances of just 0.13 and 0.20 mm. Check for burrs before fitting.

The lower path is open in both slices. Temporary material crosses the
upper socket path. Once cool, separate the exterior support and peel it
diagonally away from the deck towards the outside of the guard. Avoid
levering against the arm or the battery rail. A straight pull would snag.
The 0.1 mm section model checks the local support only. The largest distance
from a new line centre to backing is 0.94 mm at the elbow on layer 114.
No separate floating island appeared. Check the curve for sag and remove
any loose strands. The actual release and socket fit still need a physical test.

## Reproduce

Use the [R111 environment](../carbon-rod-holders-r111-compact-click/README.md#reproducing-the-trial)
with R115 through R112 first on the module path. Run these separately
under the project geometry budget. Use one absolute working directory
outside the repository for JOB. None of these tools controls the printer.

1. Run `design115.py` to generate both parts and the [assembly](exports/assembly-guide.json).
2. Run `check115.py` for the insertion, switch stroke, side travel and removal checks.
3. Run `release115.py compose JOB` and `release115.py review JOB` for the
   [layout](exports/plate/layout.3mf), [support fixtures](exports/plate/fixture.json),
   [bridge check](exports/plate/bridges.json) and [two native slices](exports/plate/checks.json).
4. Run `inspect115.py JOB` for the [socket and arm checks](exports/inspection.json).
5. Run `verify115.py` to match the catalog, motion and printed paths to the
   [14-piece kit](exports/plate/print-only.json). As in R114, retain the existing XIAO wire strap.
