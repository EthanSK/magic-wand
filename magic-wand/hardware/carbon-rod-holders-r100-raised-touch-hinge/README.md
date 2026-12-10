# R100 raised touch paddle

R100 moves the DFRobot hinge and gold touch area 10.6 mm toward the upper key row. A small extension carries the relocated hinge, and the gold area now sits between the two rows. The front of the paddle still reaches the fixed OP1 switch. Its two existing board posts retain the board separately. The small rounded underside rest gives the left index fingertip a place to land opposite the battery. [Assembly guide](../carbon-rod-holders/assembly/?version=r100&component=keys)

Fit the slide-in stop from the right with the paddle lowered. Pull it out before opening the paddle for service. In CAD, the stop clears the full press and limits upward movement to about 1.3 mm at the centre of the gold face when the bar lifts against the tops of its slots. The relieved fin corners let the touch board's two-post bar use its original straight insertion and spring fit. The longer lever to the fixed switch needs about 29% more thumb force at the pad centre than R95 predicts. Actual click feel, wire slack and grip comfort still need a fitted trial.

Three rounded shields cover the solder joints at the two right sockets and the upper left. The lower-left socket was already recessed. The shields extend 2.3 mm locally from the original side. The modeled soldered insertion routes have about 0.30 mm clearance at their tightest points. Actual solder and insulation dimensions are unmeasured. The rounded upper finger-guard surfaces stay as they were, with seams moved toward the sheltered faces in the print.

`design100.py` generates the carrier, paddle, stop and release mesh. `check100.py` checks the nominal assembly and motion, and `guide100.py` builds the viewer from those exports. The print plate includes the three changed parts, one standard pin, a pin clip and spare, the two-post bar and both touch-board clips. Reuse the rounded lower and short connector-end OP1 posts. The tower and supports are print aids.

## Print plate

The [A1 mini retry plate](exports/print-retry/R100-Retry-Two-Paddle-Tabs-A1-mini-PETG-print-only.3mf) uses red PETG at 245°C and a textured PEI plate at 60°C. Studio estimated 3 hours 21 minutes and 25.81 g. The standing carrier preserves the hinge-bore orientation used on R95. Its removable supports hold the raised starts with a 0.20 mm gap. The two paddle windows use short paths anchored at both ends. The file includes the checked native slice.

The first R100 trial stopped on layer 6 after raised filament accumulated inside the paddle's outline. The outer adhesion panel stayed on the bed. The initiating event was hidden in the camera view. The dinner pause preceded the buildup, but the recording does not establish a cause. The [first plate](exports/print-plate/R100-Raised-Touch-Hinge-Key-Holder-A1-mini-PETG-print-only.3mf) is retained for comparison.

The retry adds a 0.20 mm tall breakaway tab at each long paddle tip. Both tabs are about 3 mm wide in the first-layer toolpaths and absent on layer 2. This anchors the free tips to the existing pad through accessible cut points outside the hinge. The nine functional meshes and placements match the first trial. The checked initial and reopened slices are recorded in [retry qualification](exports/print-retry/qualification.json). Adhesion and release still need a physical trial.

To rebuild the native plate, run `print-prep/run_native.py` inside the project's geometry-job workflow. Supply the `--hardware` directory, `exports/models` as `--models`, and a fresh scratch `--out`. Run `--stage primary` followed by `--stage reopened` to compare the assembled project with the saved slice. The support geometry and guard seam settings are generated from the same assembly-frame exports.
