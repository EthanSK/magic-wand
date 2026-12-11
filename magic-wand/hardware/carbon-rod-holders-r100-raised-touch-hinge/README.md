# R100 raised touch paddle

R100 moves the DFRobot hinge and gold touch area 10.6 mm toward the upper key row. A small extension carries the relocated hinge, and the gold area now sits between the two rows. The front of the paddle still reaches the fixed OP1 switch. Its two existing board posts retain the board separately. The small rounded underside rest gives the left index fingertip a place to land opposite the battery. [Assembly guide](../carbon-rod-holders/assembly/?version=r100&component=keys)

Fit the slide-in stop from the right with the paddle lowered. Pull it out before opening the paddle for service. In CAD, the stop clears the full press and limits upward movement to about 1.3 mm at the centre of the gold face when the bar lifts against the tops of its slots. The relieved fin corners let the touch board's two-post bar use its original straight insertion and spring fit. The longer lever to the fixed switch needs about 29% more thumb force at the pad centre than R95 predicts. Actual click feel, wire slack and grip comfort still need a fitted trial.

Three rounded shields cover the solder joints at the two right sockets and the upper left. The lower-left socket was already recessed. The shields extend 2.3 mm locally from the original side. The modeled soldered insertion routes have about 0.30 mm clearance at their tightest points. Actual solder and insulation dimensions are unmeasured. The rounded upper finger-guard surfaces stay as they were, with seams moved toward the sheltered faces in the print.

`design100.py` generates the carrier, paddle, stop and release mesh. `check100.py` checks the nominal assembly and motion, and `guide100.py` builds the viewer from those exports. The print plate includes the three changed parts, one standard pin, a pin clip and spare, the two-post bar and both touch-board clips. Reuse the rounded lower and short connector-end OP1 posts. The tower and supports are print aids.

## Print plate

The [A1 mini retry plate](exports/print-retry/R100-Retry-Two-Paddle-Tabs-A1-mini-PETG-print-only.3mf) uses red PETG at 245°C and a textured PEI plate at 60°C. Studio estimated 3 hours 21 minutes and 25.81 g. The standing carrier preserves the hinge-bore orientation used on R95. Its removable supports hold the raised starts with a 0.20 mm gap. The two paddle windows use short paths anchored at both ends. The file includes the checked native slice.

The first R100 trial stopped on layer 6 after raised filament accumulated inside the paddle's outline. The outer adhesion panel stayed on the bed. The initiating event was hidden in the camera view. The dinner pause preceded the buildup, but the recording does not establish a cause. The [first plate](exports/print-plate/R100-Raised-Touch-Hinge-Key-Holder-A1-mini-PETG-print-only.3mf) is retained for comparison.

The retry adds a 0.20 mm tall breakaway tab at each long paddle tip. Both tabs are about 3 mm wide in the first-layer toolpaths and absent on layer 2. This anchors the free tips to the existing pad through accessible cut points outside the hinge. The nine functional meshes and placements match the first trial. The checked initial and reopened slices are recorded in [retry qualification](exports/print-retry/qualification.json). The retry printed the paddle and small fittings, but the carrier tipped during the taller portion of the run and loose filament accumulated in its place. Camera images show it standing on layer 177 and lying horizontally by layer 183. The run was canceled at layer 201 with both heater targets off. The initial failure interface and the condition of the completed smaller pieces remain unverified. The two-paddle-tab plate is retained for comparison. The carrier-only trial below addresses the rocking seen in the recording.

To rebuild the native plate, run `print-prep/run_native.py` inside the project's geometry-job workflow. Supply the `--hardware` directory, `exports/models` as `--models`, and a fresh scratch `--out`. Run `--stage primary` followed by `--stage reopened` to compare the assembled project with the saved slice. The support geometry and guard seam settings are generated from the same assembly-frame exports.


### Carrier-only stability trial

The recording showed the standing carrier rocking while the broad red brim stayed on the plate. In that slice, about 92% of the first-layer footprint was brim alone. The carrier itself deposited about 117 mm² on the bed. The toolhead obscured the point where movement began.

The [stabilized carrier plate](exports/print-carrier-stabilized/R100-Carrier-Only-Stabilized-A1-mini-PETG-print-only.3mf) prints one functional carrier. Two thin tabs connect its deck to a two-layer foot. Opposing braces connect the foot to the solid shell sides 19 mm above the bed. The original rod and bay supports retain their 0.20 mm release gap. The eight smaller pieces from the prior run can be reused after inspection.

Both the primary slice and a reopened slice showed continuous extrusion through all four connections. Excluding the native brim and separate supports, the carrier connects to 1,883 mm² on the first layer and 1,864 mm² on the second. The file uses the checked primary G-code. Studio estimated 3 hours 27 minutes and 22.66 g of PETG. [Slice qualification](exports/print-carrier-stabilized/qualification.json)

The carrier-only trial completed all 329 layers on 11 December 2026. Camera checkpoints showed the carrier upright with its feet and braces attached through the finish, including the earlier failure height. Terminal status reported completion without a fault and both heater targets off. Fine hair-like stringing remained around the carrier. This establishes attachment through one complete trial; support release, strength, cleaned openings and assembly fit remain unverified.

**Removal.** Let the plate cool and flex it under the broad feet. Support the shell while cutting the narrow neck on each side. From the former plate side, cut the two thin tabs where the fork meets the underside of the deck. The fixture can then move straight toward the former plate. The model clears that 20 mm withdrawal throughout the movement.

To rebuild this variant, add `--stabilized-carrier-only` to both stages of the native build command above. The carrier uses the same original mesh, seam painting and orientation. The variant adds its disposable fixture in print preparation and leaves the nine-part build available.

### Eight matching companions

The [accessory plate](exports/print-accessories/R100-Eight-Hinge-and-Slide-Accessories-A1-mini-PETG-print-only.3mf) supplies the raised touch paddle, slide-in lift stop, one standard hinge pin, its retaining clip and spare, the DFRobot two-post bar and both touch-board clips. It completes the separately printed carrier without printing that carrier again. Reuse the existing rounded lower and short connector-end OP1 plugs. The [editable project](exports/print-accessories/R100-Eight-Hinge-and-Slide-Accessories-editable.3mf) retains the original meshes, placements and object settings; [qualification](exports/print-accessories/qualification.json) binds both native slices and their checks to the delivered archive.

The raised board already leaves about 10.48 mm of moving plastic exposed below its lower edge, toward the lower keys. This existing press surface sits about 1.76 mm below the gold touch face and still operates the OP1 switch. It provides the requested lower click area without adding a new lip or changing the carrier, hinge or stop. Thumb reach, comfort and assembled click feel still require a fitted trial.

The eight-part slice has 49 layers, a 9.8 mm maximum height, a 53 minute 41 second estimate and 5.77 g of PETG. The primary and reopened G-code match. The audit found no unsupported extrusion starts or generated support paths; the paddle's four short bridges are anchored at both ends. On this shorter plate the camera tower uses a 6 mm rim and has 831 mm² of connected first-layer contact, compared with 2,369 mm² for the taller nine-part retry's tower. Its second layer and fourteen root connections remain backed by deposited material. Easier physical removal is not yet established.

Let the plate cool and flex it under each pad. Support the paddle while cutting its two exposed, one-layer tip tabs. Separate the small fittings from their own pads without pulling on the hinge or spring tines. These instructions apply to this accessory plate; the carrier's brace-cutting instructions above apply only to its separate fixture.

To rebuild, add `--accessories-only` to both native build stages. This option and `--stabilized-carrier-only` are mutually exclusive. The selection preserves the paddle's layer-specific bridge settings while removing the carrier. Run `print-prep/check_accessories100.py --help` for the comparison and packaging inputs.
