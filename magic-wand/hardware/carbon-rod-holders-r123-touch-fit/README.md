# R123 · DFRobot touch board fit

[Open the axle, stop and click in Wand Assembly](../carbon-rod-holders/assembly/?version=r123&component=keys&view=pin_hinge)

Fit the new paddle and its matching two-post bar. Reuse the two flat
touch board clips, hinge pin, pin clip and slide. The carrier, OP1 hardware,
side guides, switch contact and XIAO assembly keep their earlier fits.

## What changed

On the [previous paddle](../carbon-rod-holders-r121-strong-end/), the
bottom of each opening had 0.82 mm of space below the slide. One extra
printed layer on each sill leaves 0.62 mm. The slide still has 1.78 mm
above it. As the thumb presses down the sill moves away from the slide.
The change limits lift on release without shortening the click stroke.

The two upright posts pass through the board. The bar joining them also
has room to move inside the paddle. They are separate fits.

- The bar now has 0.09 mm on each side at the seat, down from 0.12 mm.
  The sloped entries still guide it in.
- Across the stepped corners the target is 2.90 mm, previously 2.80 mm.
  The mounting holes are nominally 3 mm. The fitted board has not been
  measured. The clip necks and heads keep their earlier shape.
- In the [assembly checks](exports/guide-check.json) the modelled board
  can turn about 0.89° each way on the fixed bar, down from 1.54°.
  This measures rotation about the midpoint between the holes. It does
  not predict the exact feel with wires and clips installed.

## Fitting

Let the plate cool and flex it to release the pieces. Remove the thin
rim and supports from the paddle. The small rectangular frame around
the two-post bar is disposable. Cut the short tie at the middle of the
crosspiece while supporting the bar. Keep the two posts clear of the tool.
The separate timelapse tower is also disposable.

With power disconnected and the paddle off the holder, offer the board
to both posts together to check the fit. Slide the bar up through the
paddle from below, pressing on the crosspiece. Seat the board flat over
both posts and slide the original clips into the necks. Stop if this
requires force. Stringing, a ridge or different hole spacing can make a
nominally clear fit too tight.

Try the centre and corners before and after fitting the slide. Release
between presses. Check that a light press clicks and returns and that
lifting the thumb leaves the board seated. Remove the slide if it makes
the switch drag or stay down. The [clearance sweep](exports/fit.json)
and [sliced paths](exports/plate/checks.json) check the motion. Only a
fitted test can establish force, wear and the remaining movement.

## Rebuild and check

Use the [R121 setup](../carbon-rod-holders-r121-strong-end/#rebuild-and-check)
with this directory and R122 ahead of R121 on the module path. Run
serially under the project geometry budget. JOB is a fresh absolute
scratch directory outside the checkout. These checks send no printer commands.

1. Run `design123.py` and `motion123.py` for the assembly, insertion,
   lift, off-centre presses, return and removal.
2. Run `plate123.py JOB` for the [editable plate](exports/plate/layout.3mf)
   and the primary and reopened native slices. Run `audit123.py JOB`.
3. Inspect both previews, supports, seats, joins, guide and contact
   sections. Run `package123.py JOB` and check the
   [print receipt](exports/plate/print-only.json).
4. Run `motion123.py --register` to set the default assembly. Inspect
   the touch board installation, stop, click and release in the viewer.
