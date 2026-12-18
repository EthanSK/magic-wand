# R110 · Touchpad, finger rests and hinge

[Full key assembly](../carbon-rod-holders/assembly/?version=r110&component=keys&view=dfr)
· [Underside](../carbon-rod-holders/assembly/?version=r110&component=keys&view=finger_rest)
· [Pin, clip and slide](../carbon-rod-holders/assembly/?version=r110&component=keys&view=pin_hinge)

## Fit and assembly

- The four switch banks rise 1.05 mm. This brings the estimated keycap rims level with the touch surface. Lowering the paddle by the same distance would run into the switch. The mounted cap height remains an estimate.
- Each index guard now has an outward branch. The branch on the battery side sits 1.30 mm farther along the rod toward the click end to leave room for the socket. The CAD clearance there is 0.30 mm. Fit the lower socket from the side before fitting the battery. Check the solder and wires can pass.
- The sensor moves 9.58 mm toward the thumb edge. The curved lip is 0.80 mm deep with 0.10 mm to the board. The active surface begins another 0.58 mm in. Allow about 10 mm more slack in the touch lead toward the hinge. Check it through a full press and service opening. The lead in the guide is illustrative.
- Use the separate rounded-end and connector-end OP1 posts from the spares plate. The two shallow clips fit the touch board's post bar. Slide the forked pin clip onto the waist of the hinge pin from behind. This plate includes three matching clips.
- Fit the stop from the right with the two shallow reliefs facing the bottoms of the loops. The hinge is the pivot and the bar limits upward travel. Remove the stop to swing the paddle open. See [R109](../carbon-rod-holders-r109-paddle-lift/README.md) for the clip change.
- Try pressing near both ends before and after sliding the stop in. Check for full return, even gaps and free wiring. Both hinge ends have 0.16 mm side clearance in CAD. The OP1 board does not steer the paddle sideways in this model. The model cannot show the stiffness of a soldered wire, surface roughness or actual release force.

## Combined plate

The plate contains ten pieces. It includes the carrier, paddle, slide stop, pin, three hinge clips, two-post bar and two small touch-board clips. The X-shaped timelapse tower, adhesion pads, braces and support are disposable. Cut the four brace ties before withdrawing the base. Support the body while removing them and avoid pulling on the hinge. Clear both reliefs on the bar.

The carrier stands on its hinge end to preserve the switch openings, rod bore and guards. Its braced foot and reduced reversal speeds follow R106. The short paddle lip is face down with a bonded rim and support under the seat. A small support starts the raised corner on layer 136. Solid lines replace isolated loops in the inner step on layers 169 and 171. The lift stop has no brim, so the first layer stays out of its two reliefs.

## Reproduction and limits

Use the [R105 environment](../carbon-rod-holders-r105-touch-clearance/README.md) with the R106 through R110 Python directories available, newest first. Use the project geometry runner, one job at a time. Use a separate scratch directory for each slice.

1. Build the [geometry](exports/design110.json) with `design110.py`. Run `guide110.py` and `check110.py` to generate the [assembly](exports/assembly-guide.json) and [fit comparisons](exports/fit.json). Register with `guide110.py --register` when creating the version.
2. Run `plate110.py` and slice `exports/plate/layout.3mf` twice from disk using the R45 native slicer helper. Provide both resulting sliced archives in order to `audit110.py` then `fixture110.py`. The [print manifest](exports/plate/print-only.json) identifies the reviewed executable file.
3. Run `verify110.py` to check the saved results against the inputs. The [path checks](exports/plate/checks.json) and [fixture checks](exports/plate/fixture.json) describe the two slices. Check the guide and the actual loaded preview before a trial.

The guide retains the old battery and switch proxies for comparison. Existing contact at the battery guide and the small overlaps at the plastic socket collars remain. The decorative electrode mesh extends slightly below the board. Its area over the roof increases when the sensor moves. The flat touch face and connector clear the roof. Read the switch gap in the stroke report with its stated crest uncertainty. Actual board seating, solder clearance, click effort, retention, durability and comfort need a physical trial.
