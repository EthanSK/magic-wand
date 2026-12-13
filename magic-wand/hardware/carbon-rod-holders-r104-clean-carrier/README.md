# R104 · Key holder and touch paddle fit trial

Use the [key carrier](exports/print-keys/) and the [paddle and slide-in bar](exports/print-pair/) together. The longer loops need the deeper pockets in this carrier. Each folder has an editable layout, a checked print-only archive and its review. Keep the existing hinge pin and clips, OP1 locating plugs, touch board mounting strip and its clips, XIAO holder and rod. The OP1 plugs hold the board. The slide limits upward movement of the paddle.

## What changed

- [Sections through the key and bar](exports/sections.png) compare the fitted R103 design with R104. The copied key seat took a rounded outer edge into the middle of the deck in R77. This left a through slit about 0.45 mm wide beside the lower-left key. The new surface closes that slit while keeping room over the socket tab. The old rail stubs, shallow tracks, ridge, wedge, fin and two unused OP1 pads are gone.
- Keep the catch flex slots and the three shields over exposed solder joints. The diagonal web braces the end of the connector shelf in [R92](../carbon-rod-holders-r92-tall-op1/design92.py). R95 inherited it through R93. The small step by the upper-right key and a covered passage under the upper-left bank have uncertain uses. Both remain intact.
- Both paddle windows grow from 2.20 to 3.00 mm tall. Rounded 1.30 mm lower walls surround the bar. The removable bar stays 1.20 mm thick in the loops and drops to 0.80 mm below the connector. The carrier retains 1.03 mm of floor below each pocket. The underside of the flush lip clears the switch body around a smaller contact face. The hinge shoulders have more room to turn.
- [Material sections](exports/panels.png) show the changes. Three 3 mm diamonds open the unloaded deck. In both slices, the narrowest sampled connection between adjacent openings was 0.85 mm. The other long strips carry thumb pressure or support the switches, guards, rod, battery, latch and hinge. Two sample sections of the XIAO holder were 73–74% open inside their convex outlines. The entire thin USB face would account for at most 0.083 g of solid PETG. Keep it intact.

## Evidence and limits

| At full press, estimated from sliced paths | R103 | R104 |
| --- | ---: | ---: |
| Space above the bar inside either window | 0.30 mm | 0.70 mm |
| Space below the white connector | 0.28 mm | 0.68 mm |
| Space below the moving loops | 0.48 mm | 0.78 mm |

The fitted R103 paddle locked with the bar in. Its loops could come within 0.02 mm of the pocket walls after a 0.25 mm sideways shift. With the bar removed the paddle also felt harder to press. The [old tip paths](exports/button.json) could extend about 0.10 mm into the modelled switch case. Neither observation establishes the exact rubbing point on the physical part.

R104 has 0.37 mm left under the same sideways loop test. The hinge guides the press. The bar stays still and catches a lift of about 1.20–1.85 mm at the centre, depending on its position in the guides. The [motion check](exports/motion.json) covers 17 press angles and nine positions per angle, up to 0.20 mm across and 0.15 mm lengthwise. At each position the tip reaches the moving button within 0.01 mm. The smallest simulated clearance to the fixed switch housing is only 0.035 mm. The [insertion study](exports/insertion.json) also tests low seating and a separate small overtravel. These offsets are trials, not measured print tolerances.

A comparison of overlap volume at a 0.025 mm probe depth gave 83.1% of the old tip value, below the initial 85% comparison target. This number depends on the chosen depth and the tip shape. It does not measure force. Keep that result alongside the direct engagement check. Pressing high, closer to the hinge, still needs about 24% more ideal force than pressing in the middle. Printed friction and real switch travel remain unknown.

[Matched slices](exports/material.json) estimate 14.5112 g before and 14.3166 g after, a reduction of 0.1946 g (1.34%) across these three parts. This excludes disposable print aids and the rest of the wand. The [diamond comparison](exports/grid-comparison.json) isolates 0.04063 g of that saving. Mass uses positive XY extrusion and the profile density of 1.27 g/cm³. The comparison removes the two sacrificial carrier fixtures in scratch copies only. Never print those scratch layouts.

## Physical check still needed

Remove disposable supports, loose strands and brim without pulling on the loops or hinge. Keep the two OP1 plugs installed. First compare the top, centre and lip with the bar out. Check free return after each press. Close the paddle, slide the fork through from the right and repeat. Reject any extra force or sticking with the bar in. Check that a lifting finger catches the stop after a little free travel and that neither loop bends or whitens. Remove the bar before swinging the paddle open.

## Reproducing the checks

Run the project geometry environment with the same slicer and profiles as R102 and R103, one job at a time. Use an empty external build directory. The assembly meshes omit the disposable supports. The stored plates target A1 mini, 0.4 mm nozzle, textured PEI, PETG, 0.20 mm layers.

1. Run `design104.py` for the cleanup report. Its two cleaned-only meshes are intermediates. Run `click104.py` for the actual matched solids, then `guide104.py`, `motion104.py`, `insert104.py`, `fit104.py`, `faces104.py` and `sections104.py`.
2. Run `plate104.py keys "$BUILD"` and `plate104.py pair "$BUILD"`. Each slices, reopens and slices again. Run `audit104.py`, `paths104.py`, `windows104.py` and `button104.py` with the same build directory argument. Use the R102 rod and R100 stabilizer checks for the carrier, including seams, ties, release, support and machine commands. Compare the recorded [carrier](exports/print-keys/qualification.json) and [pair](exports/print-pair/qualification.json) reports.
3. Run `mass104.py` against the qualified layouts. To isolate the grid, compare the two authored deck variants at the same placement with the same seam masks and the same fixture-free procedure. Keep the cut version for the release.
4. Run `python3 verify104.py` for the saved guide and both plate receipts. The source-build records describe the geometry stage. The separate qualification records cover the later native slices. Neither records a physical trial.
