# R105 · Complete Magic Wand fit trial

[Compare the press in section](exports/sections.png) · [Assembly guide](exports/assembly-guide.json) · [Checked plate](exports/print/qualification.json)

## What to try on the assembled wand

Fit the short OP1 post at the white connector and the long one at the rounded end. Lower the board squarely onto both. The posts snap into the carrier, but the board relies on its fit around those posts. With the paddle open, check whether the board can lift by itself. The old side spring, ramp, hook and flex slot are gone. The guide leaves 0.30 mm beside the board and 0.12 mm under that edge. The main seat stays at 10.20 mm.

Press high on the pad, in the centre and on the lower lip. Check return at all three positions. Insert the lift stop from the right and repeat. Any added resistance from the slide, sticking or lift of the PCB needs investigation. The hinge sets the motion. The bar should catch an upward pull after an estimated 1.20–1.85 mm of centre lift. It should never clamp a normal click. A press near the hinge has less leverage even with no rubbing.

[The sliced board edge](exports/op1-side.png) shows the old hook in orange between two dark grooves. Its edge reached 0.30 mm over the nominal board outline. In R105, the same area has a flat guide. At 0.20 mm above the seat, the [sampled clearances](exports/edge-result.json) range from 0.275 to 0.350 mm. These figures use nominal bead widths at a grid pitch of 0.025 mm.

## Changes and checks

The earlier fitted R103 paddle jammed with its slide fitted. The location of the actual rub is unknown. These figures are estimates from sliced line widths at full press, before real-world variation or any loose strands.

| Space at full press | R103 | R104 | R105 |
| --- | ---: | ---: | ---: |
| Under the moving loops | 0.48 mm | 0.78 mm | 1.05 mm or more |
| Above the bar inside the moving loops | 0.30 mm | 0.70 mm | 0.70 mm |
| Between the white connector and bar | 0.28 mm | 0.68 mm | 0.68 mm |

The carrier pockets are 0.30 mm deeper and move back 0.20 mm on the inside and at both ends. The outside wall still supports the guide. The bar and nominal 1.30 mm loop sills retain the R104 profile. Both slices have six continuous sill layers in each loop. A lateral trial shift of 0.25 mm still leaves 0.37 mm in the CAD model.

The tip is the ridge under the moving paddle. It bears on the 2.90 × 1.20 mm switch button. Widening the contact towards the adjacent case reduces clearance. The rounded ridge now compensates for the hinge arc. The earlier 83% result compared the volume intersected by a shallow probe, which does not predict click force or reliability.

The [motion check](exports/motion.json) covers 17 angles at nine offsets up to ±0.20 mm across and ±0.15 mm along. Minimum clearance to the fixed case at the sampled angles improves from 0.035 mm to 0.145 mm. One initial gap reaches 0.013 mm, beyond the old 0.010 mm contact probe. Solving for actual first contact at the full 0.809 mm button stroke puts every offset within 1.000° of hinge rotation. The clearance is still at least 0.134 mm at 1.011°. These trials do not establish a manufacturing tolerance.

The upper surface covers the leads and joins the sides of the holder. Four pockets leave 0.93 mm of deck, a 1.20 mm central rib and an uninterrupted strip beneath the bar. [The three existing diamonds](exports/windows.json) have 2.73 mm of clear diagonal and at least 0.85 mm of connecting material in the sampled sections. The pockets remove 248.8 mm³ of solid geometry. The restored plain board seat and extra wall paths offset that saving. [Matched fixture-free estimates](exports/material.json) put the carrier, paddle and bar together at 14.3213 g versus 14.3166 g for R104. Treat them as equal in weight. Neither figure is a scale reading.

## One plate, 13 pieces

- Key carrier, touch paddle and lift-stop bar.
- Hinge pin, its clip and a spare clip.
- Touch board post bar and both small clips.
- OP1 rounded-end post from R93 and shorter connector-end post from R96.
- XIAO holder from R102 and its R101 keeper.

[Editable Studio layout](exports/print/layout.3mf) · [Print-only archive](exports/print/R105-Complete-Magic-Wand-A1-mini-PETG-print-only.3mf) · [File and part identities](exports/print/print-only.json)

The single A1 mini plate uses textured PEI, a 0.4 mm nozzle, gold PETG at 245/60 °C and 0.20 mm layers. The estimate for the entire job is 30.39 g including the disposable stabilizer, supports, brims and timelapse tower. After release, cut the thin stabilizer connections before removing the brace. Keep force off the hinge and both loops. Check for plastic left in the guide slots. Adhesion, release, board retention and press feel need physical checks.

## Reproducing the checks

Use the project CAD environment and the R104 Studio setup. Run one geometry process at a time with the R105, R104, R103, R102, R100 and R100 print-prep directories on the Python path. Use an empty external build directory. No script below operates the printer.

1. Run `design105.py`, then `motion105.py`, `guide105.py` and `sections105.py`. The guide registers R105 after R104 and will not replace a newer current version. The design report describes only the geometry stage.
2. Run `kit105.py "$BUILD" --slice`. This generates and slices the single plate, then reopens and slices again.
3. Run `audit105.py`, `stroke105.py` and `joints105.py` with each of `"$BUILD"` and `"$BUILD/reopened"` as the sole argument. Review the native plate previews and the flagged bridge runs. The fixture check covers layers around the ties, release, braces and upper bridge. A closed seam on one lower tie spans two ends of the same perimeter. The line-centre separation at closure is 0.061 mm or less at a minimum width of 0.441 mm in these slices.
4. Run `windows105.py "$BUILD"`, `weight105.py "$BUILD"` and `release105.py "$BUILD"`. The print-only package retains the reviewed G-code byte for byte.
5. Run `seat105.py` on the saved R104 and R105 print-only programs. Run `python3 verify105.py` to validate the saved release, mesh sources, assembly animation, contacts, plate membership, hashes and both slice reports.
