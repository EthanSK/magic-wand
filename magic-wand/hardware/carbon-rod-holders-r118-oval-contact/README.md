# R118 · Key holder, touch paddle and fittings

[Assemble the switch and hinge](../carbon-rod-holders/assembly/?version=r118&component=keys&view=pin_hinge) ·
[Turn the holder over](../carbon-rod-holders/assembly/?version=r118&component=keys&view=finger_rest)

The [assembly](exports/assembly-guide.json) and [plate](exports/plate/layout.3mf)
use the same two changed solids. The XIAO assembly stays on the complete
rod for context. It is excluded from this plate.

## What changed

- The broad press surface in R103 became a small contact in R104 and a
  thinner crest in R105. R117 had a continuous tip in the files, but the
  physical oval was reported missing. For R118 a wide oval backs the
  working tip. Its shoulder finishes above the switch case. Retain the
  narrower nose over the moving button and the existing free height.
  Keep this oval when clearing the paddle. The two outside braces alone
  cannot operate the button.
- The finger rest leaves the fork level for 3.15 mm before a gradual
  rise to the fixed inner battery rail. Keep the battery spring free.
  Remove the temporary print supports before fitting the wired sockets.
- The raised stop below the rounded end of the OP1 board is trimmed to
  10.02 mm in the board frame, below the nominal 10.20 mm seat. The lower
  plug now has the same tapered entry and 0.09 mm nominal radial gap as
  the upper one. Leave the three solder clearances, pin centres, plug
  heads and mounting height unchanged. Align each flat before inserting.
  Never use the solder joints to wedge the board in place.

## Plate and physical checks

One carrier, one paddle, one two-post bar, both OP1 plugs, one slide
stop, one axle, two axle clips (one spare) and two touch-board clips.
Separate the compact pads after cooling. Keep the spring strips below
the plug seats intact. Compare the [two slices](exports/plate/interfaces.json),
[arm and battery clearance](exports/inspection.json), [spring and seat
measurements](exports/installed.json) and [press motion](exports/fit.json).
The regular PETG profile keeps the reduced local speeds on small details.
The tower, fixtures, support and brim are disposable.

Check the actual button shape against the [reference switch](../carbon-rod-holders-r117-braced-carrier/#paddle-and-op1).
Check for an unbroken raised centre on the underside of the paddle and
free return after pressing each corner with the slide installed. The
smallest modelled gap on a tilted full press is sensitive to print
variation. Neither printed adhesion nor the fit of a different board
outline can be established by the model.

## Rebuild and check

Use the [R117 environment](../carbon-rod-holders-r117-braced-carrier/#rebuild)
with this directory first on the module path. Run each command under the
geometry budget. JOB is an absolute output directory outside the checkout.
These checks do not send commands to the printer.

1. Run `design118.py` and `check118.py` for the solids, assembly and motion.
2. Run `release118.py compose JOB` for the plate and both native exports.
3. Run `paths118.py JOB`, `release118.py audit JOB` and `joints118.py JOB`.
   Review both previews, contact, oval, arm, support and base images.
4. Run `verify118.py JOB` to build the print-only archive and
   [receipt](exports/plate/print-only.json). Run `verify118.py register`
   to select this guide in Wand Assembly. Check the default, the
   underside and the press motion in the viewer.
