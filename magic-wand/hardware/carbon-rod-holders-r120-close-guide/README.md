# R120 · Long oval and close guides

[Open the hinge and click in Wand Assembly](../carbon-rod-holders/assembly/?version=r120&component=keys&view=pin_hinge)

One replacement DFRobot touchpad holder. Keep the carrier, OP1, both short
locators, touch board, post bar, clips, slide and hinge hardware from the
[R118 assembly](../carbon-rod-holders-r118-oval-contact/).

## Fit on the older OP1

The single oval runs along the switch as it did in R103 and earlier. Its
curved surface follows the present hinge arc. It meets the button at the
same rest height as R119. Retain the shorter OP1 plug and the current
tall slide openings. The slide limits lift and the pin carries the pivot.

The [guide faces](design120.py) closely follow the long sides of the
nominal 5.8 mm wide switch. They flare out at entry. The ends stay open.
Depth keeps the sides engaged while the paddle tips up with a thumb.
Zero clearance would risk a stuck switch after printing or fitting.

* [Model checks](exports/guide-check.json) compare the same carrier with
  each holder, measure both slide eyes, check the nearby keys and follow
  both guides to the highest retained position.
* [Sideways travel](exports/yaw.json) records which surface touches first
  with left and right twist at rest, mid-click and full click. Rotation
  about the pin centre is one contribution to felt play.
* [Fit and service](exports/fit.json) include a tilted press, a shifted
  press, the fixed switch case, release, board plugs, wires and assembly.
* [Print checks](exports/plate/checks.json) use bead positions from both
  native slices to check the oval, guide depth and openings.

## What the checks predict

* [Author measurements](exports/author-motion.json) estimate rotation at
  the button to about 0.18 mm each way from centre at rest. R119 allowed
  0.56 mm each way. The axle itself can still shift. The new guides keep
  some overlap with the case at the highest tested retained lift, with
  less than one layer of overlap on one side at that extreme.
* The last layer of the oval measures about 3.85 by 6.80 mm in the two
  slices. At the full modelled 0.809 mm stroke the nominal clearance
  above the fixed case drops to 0.018 mm. Print variation can consume
  that margin. Try a light normal click before testing edge pressure.
* Studio estimates 3.50 g including the disposable base and camera tower,
  versus 3.40 g for R119 with the same profile. The estimated increase
  in deposited material on the paddle itself is about 0.10 g.

## Fitted trial

Remove the slide before lifting. With the old OP1 seated flat and the
short plug fitted, lower the new holder onto the switch without forcing
it. Press high and low, then repeat with the slide in place. Check that
the button releases immediately from both sides and after a slight lift.
If it drags, stop and inspect the guides, case and plug for rubbing.
The actual switch width, printed shrinkage, click force and return still
need a physical test.

## Rebuild and check

Use the [R119 environment](../carbon-rod-holders-r119-guided-paddle/#rebuild-and-check)
with this directory first on the module path. Run these serially under
the project geometry budget. JOB is an absolute folder outside the checkout.
None of these scripts operates a printer.

1. Build with `design120.py`. Run `probe120.py` and `motion120.py`.
2. Run `plate120.py JOB` for the [editable plate](exports/plate/layout.3mf)
   and two native slices. Run `audit120.py JOB`.
3. Inspect both previews, first-layer contact, oval stack and two sections.
   Run `package120.py JOB` for the [reviewed file receipt](exports/plate/print-only.json).
4. Use `motion120.py --register` to make R120 current in Wand Assembly.
   Check lowering onto the switch, the installed slide, click and return.
