# R82 click retainer and hinge pin clip

This repair fits the assembled R81 key holder. The trial plate contains a replacement sliding retainer, one slightly tighter hinge pin clip and its spare. Reuse the fitted paddle, hinge pin, DFRobot post bar and both touch-board clips. The post thickness that reduced board wobble is unchanged. [Assembly guide](../carbon-rod-holders/assembly/?version=r82&component=keys&view=pin_hinge) · [A1 mini PETG trial plate](exports/R82-Click-Retainer-A1-mini-PETG-print-only.3mf) · [Plate preview](exports/tray.png)

## Fitting the slider

1. Let the build plate cool and flex the removable sheet to free the pad. Hold the **solid bridge across the front of the U**. Peel the pad away from that bridge. If the single thin connection resists, support the bridge and snip the connection. Trim any stub there.
2. Leave the paddle **resting on the mouse switch**. Fit the retainer from the front with its flat face towards the OP1 board, the raised lips towards the paddle, and the two fork ends entering the holder rails first. Push on the broad bridge until the latch seats. For removal, release the latch and slide the retainer out with the paddle resting.
3. With the retainer seated, press and release the middle and both lower corners. Check that each clicks and returns. Gently lift the paddle at either edge to check capture. Install one hinge pin clip in the existing pin's middle groove. Keep the second clip as a spare.

## What the flat feet do

Each foot fits under a lip on the slider. The foot has room to move down during a click. If the paddle lifts, the lip catches the top of the foot. The slider also holds the OP1 switch board in its seat. The board's two mounting holes could secure the board with another mounting design. They provide no lift stop for the paddle. The three holes under the switch serve its electrical socket.

![Section through one paddle foot during a click and at its lift stop](exports/paddle-foot.png)

The earlier guide told the assembler to hold the paddle down. Its pictures showed the paddle at rest. Recreating a full press during insertion put the feet through the slider plate in 14 of 25 positions on both R81 and R82, with about 3.84 mm³ peak interference. At rest, the nominal centreline insertion had 0.55 mm clearance and the new native toolpaths cleared every frame. The revised animation shows the resting-paddle fit followed by independent centre, left and right presses.

An intact **R80 retainer is the exact part supplied with R81**. Earlier retainers vary. For example, the R79 version has a floor below each foot and less room near its ends. Compatibility of an unmarked older part requires identification or a hands-on fit check. The reported fracture location and the source of the mushy click remain unconfirmed.

## What changed

| Feature | R81 | R82 |
| --- | ---: | ---: |
| Nominal side gap between each foot and post | 0.55 mm | 1.00 mm |
| Flat lip extending over each foot, retainer centred | 0.50 mm | 0.25 mm |
| Clearance above each foot at rest | 0.80 mm | 0.80 mm |
| Minimum native section through the two loaded arms | 3.49–3.56 mm² | 4.20–4.21 mm² |
| Actual pad connection, measured 0.35 mm outside the slider | Two side tabs, 1.265 mm² together | One front tab, 0.340 mm² |
| Actual hinge clip mouth across the six printed layers | 1.700–1.701 mm | 1.600–1.601 mm |

The reinforced lips grow outward above the plate. Their sloped entry rises 0.5 mm over 1 mm. The open floor, working board seat, spring latch and hole for the 1.9 mm pin waist are retained. The slider still prints flat. The 29 × 39 mm disposable pad gives the retainer an 854 mm² connected first-layer footprint. Its single attachment is at the broad bridge, away from the two load-bearing arms.

In the CAD author's centred and edge-press examples, the smallest gap to the slider was 0.074 mm on R81 and 0.325 mm on R82. The switch-case stop stayed at 1.31°. On deliberate upward movement, either lip can catch its paddle foot. All eight combinations of sideways shift and roll retained at least one foot.

A separate stress check combined a 0.8° roll at rest, a 0.20 mm leftward hinge shift and a 0.34 mm slider shift in the opposite direction. It left **0.092 mm between the sloped top of the left foot and the underside of its retaining lip**. This pose requires the paddle to pass 0.922 mm³ into the fixed holder and the slider to pass 0.074 mm³ into its seat. The hinge has 0.16 mm of axial clearance per side, and the rigid assembly cannot take that pose. At the same coordinates the old slider and foot overlap by 0.040 mm³. The check measures distances between CAD surfaces. Actual joint play and print variation have yet to be measured.

Four press examples kept the paddle and slider clear of the fixed holder and hinge pin at all 13 sampled positions from rest to the switch-case stop. With the parts centred, the smallest gap was 0.566 mm. With opposite side shifts and a 0.45° roll, the closest example left 0.229 mm on R82 and 0.121 mm on R81. These examples cover specific poses. The native toolpath check allows boundary tolerances of 0.12 mm across a layer and 0.10 mm vertically. Actual printing error, click feel and return at each corner need a physical test. [Press examples](exports/press-examples.json)

## Qualification

The plate uses the A1 mini, 0.4 mm nozzle, PETG, textured PEI and the separate smooth-timelapse tower. The native estimate is **21 min 9 sec and 2.04 g**. Both native slices produced identical G-code. Neither reported a slicer warning, unsupported start or span requiring review. Studio Preview showed the three parts and the separate tower on the expected bed. All 17 archive members in the preview copy matched the delivery file byte for byte. The registered assembly viewer rendered the R82 parts and played the resting-paddle insertion into the press sequence.

- The deposited paths cleared all 25 unique insertion and withdrawal poses, 61 poses from the three illustrated press-and-return cycles, and 117 centred and corner operating poses including side play. The seated waist cleared both printed hinge clips.
- The OP1 board clears the seated retainer and would meet it when lifted by 0.35 mm. The retainer's full slide also cleared the four fitted switches, four sockets and four keycap travel envelopes. The hinge pin and the successful DFRobot posts use the same meshes as R81.
- Both sliced arms had at least 4.19 mm² of deposited section throughout the measured interval. The old side ties are gone. The full perimeter check found a single first-layer neck and no crossing on layers two or three. Actual release force, click feel, clip pull-out force, print variation and durability still require the physical trial. [Motion checks](exports/fit.json) · [Key and lift checks](exports/assembly-fit.json) · [Arm measurements](exports/load-sections.json) · [Pad measurements](exports/breakaway.json) · [Clip measurements](exports/clip-sections.json) · [Checked files](exports/review.json)

## Regeneration

Use the repository's Magic Wand CAD environment, native A1 mini PETG slicer and serial geometry check runner. `design82.py` exports the two changed printable meshes and the CAD measurements. `guide82.py --current` builds and registers the assembly. `plate82.py layout DIRECTORY` builds the trial plate. Reopen the original native sliced archive and slice it once more with the same settings. Run `audit82.py DIRECTORY` against each native slice, then `assembly82.py`, `diagram82.py` and `plate82.py package PRIMARY REOPENED`. The primary and reopened audit directories contain the native archive, native completion receipt, original layout and printed placement records. The checked plate and reports are in `exports/`.

After packaging, run `assembly82.py --press-examples` to reproduce the comparison of both sliders against the fitted carrier and pin.

Claude Fable 5.2 authored the two changed mechanical parts. The slice measurements, assembly animation and independent checks are separate from the physical trial.
