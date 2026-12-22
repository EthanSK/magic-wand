# R119 · Guided touch paddle

[See the hinge and click in Wand Assembly](../carbon-rod-holders/assembly/?version=r119&component=keys&view=pin_hinge)

The plate contains **one DFRobot touchpad holder**. Transfer the board, clips,
post bar, hinge, pin clip and slide from [R118](../carbon-rod-holders-r118-oval-contact/).
The carrier, OP1 and both locating plugs stay in place. Remove the slide
before lifting the paddle.

## Side play and return

Two short guides follow the long sides of the diagonal mouse switch. The
ends flare out to ease entry. The narrowest side gap in the reference
assembly drops from 2.25 to 0.54 mm. The guide faces stop sideways motion
against the fixed switch body. Keep both ends clear for the hinge arc.
The oval, button height, pivot and slot openings are unchanged. The added
solid volume is 71.77 mm³.

- [Guide check](exports/guide-check.json) compares six left and right limits
  with R118. At rest the first contact changes from the carrier at 1.87°
  to a guide at about 0.77° in either direction. This measures rotation
  about the hinge centre. It does not predict all movement at the thumb.
- [Travel check](exports/fit.json) tests tilted and shifted presses.
  The two additional near-limit sweeps use the same 0.809 mm of travel.
  The modelled clearance between the press tip and the fixed case can fall
  to 0.027 mm. These checks cannot establish real friction, release force
  or the fit of a different switch.
- [Print checks](exports/plate/checks.json) cover both native slices,
  the guide surfaces, oval fill, hinge and post holes, slide clearance,
  support, brim, camera tower and printer routines.

After cooling, separate the brim and remove support under the hinge.
Keep the oval and both short guides. Check the paddle sits freely before
adding the slide. Fit the slide and check the centre and each corner,
then press and release while nudging lightly left and right. If it drags,
compare with the slide out and inspect for strands or bright rub marks
on the inside faces. Stop if the paddle fails to return.

## Rebuild and check

Use the [R118 environment](../carbon-rod-holders-r118-oval-contact/#rebuild-and-check)
with this directory first on the module path. Run each script under the
project geometry budget. JOB is an absolute working directory outside
the checkout. These steps do not operate a printer.

1. Run `design119.py`, then `check119.py` for the assembly and motion tests.
2. Run `release119.py JOB` for the [editable plate](exports/plate/layout.3mf)
   and two independent Studio slices, then `audit119.py JOB`.
3. Inspect both native previews, the first-layer contact, the oval and the
   sections through the guide and axle. Use `verify119.py JOB` for the
   print-only file and [digest check](exports/plate/print-only.json).
4. Run `check119.py --verify-only --register` when selecting this revision
   as current in Wand Assembly. Inspect the underside as the paddle moves
   over the holder and the fitted press and release.
