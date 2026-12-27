# R138 · Three or four finger rests

These six sleeves share the [R137 carrier, paddle and fixed battery rails](../carbon-rod-holders-r137-integrated/README.md). Fit one sleeve at a time. The bottom rest turns **up towards the keys** by about 44° at its outer end. Its rounded nose reaches 20.4 mm beyond the nominal sleeve surface. The fourth rest is a short upper locator. Each matched pair keeps the other three rests in place.

| Sleeve length | Three rests | Four rests |
| --- | --- | --- |
| 85 mm | [3 × 85](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-3x85) | [4 × 85](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-4x85) |
| 97 mm | [3 × 97](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-3x97) | [4 × 97](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-4x97) |
| 109 mm | [3 × 109](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-3x109) | [4 × 109](../carbon-rod-holders/assembly/?version=r138&component=grip&view=hold-4x109) |

The [R131 grips](../carbon-rod-holders-r131-grip-trials/README.md) have different lengths. The reference is E, the 85 mm two-rest comb with one space for each finger. The two longer sizes add 12 mm and 24 mm. All six use the same 8 mm carbon rod, full diamond net and light internal contacts. Their finger side can turn towards either hand.

## Fit and comparison

Read the size on the removable foot before peeling it off. Release the cooled part at the base. Support the sleeve while trimming any residual film flush with the rounded underside. The finished grip is free of lettering. For a loose piece, count the rests and measure the sleeve length.

Slide it up the lower end of the rod, with the upturned rest below the little finger. Keep cables outside. Stop if it binds. Turn the smooth side towards the palm. Try opposite lengths and rest counts first when available. As the set fills out, hold one feature constant to isolate the effect of the other. Check the reach to the keys and black press area, letting go, finger pressure underneath, and whether the sleeve turns unintentionally during use. Recheck the thin sections and contact after repeated fitting.

## Verification

[Assembly checks](exports/fit.json) cover all six meshes, the fit path and retention of the R137 motion. The hand is illustrative. [Native slice checks](exports/checks.json) cover the original and reopened layers. Every test includes the 16 × 22 mm finger clearance gauge along the withdrawal route, the rod contacts, net crossings, minimum connected area between layers, upturned nose and breakaway foot. The trial results are geometric. Comfort, friction, repeated load, strength after removal and print quality still require physical assessment.

## Repeatable preparation

Use the repository's normal CAD environment and geometry budget. Invoke the following scripts beside this file. Keep slicer work in a fresh external directory.

1. [grip138.py](grip138.py) defines the shape and trial matrix. [design138.py](design138.py) generates the clean meshes, poses and assembly report. Its separate `--register` action updates the main catalogue while this revision is current.
2. Run [plate138.py](plate138.py), [audit138.py](audit138.py) and [qualify138.py](qualify138.py) in order, each with the same scratch directory argument. The result is an [editable qualification fixture](exports/qualification.3mf) and a derived [parts manifest](exports/stock.json). The fixture contains no machine program. **Never run a plate just for these extras.**
3. In normal plate preparation, use only genuinely spare space on an already requested, compatible print. Leave the main job untouched if an extra might delay or affect it. The manifest identifies tested shapes and settings. The printing workflow owns the pending counts and observed results.
4. For the [complete R139 kit](../carbon-rod-holders-r139-free-return/README.md) reference combination, [combined138.py](combined138.py) takes a new candidate directory with an append-only `layout.3mf` and the path to its placement offer. Add `--slice` for a fresh native pair. It rejects incomplete kits and empty offers before slicing, then checks all 15 original parts, supports, actual tower and translated grips, and writes `combination.json`. Package the first checked pass with the usual print-only exporter only if both passes qualify.
5. On a different main plate, retain its own normal checks. With each native archive, call `appended_sections(offer, archive, names)` and store the returned grip checks under that pass's `sections`. Call `compare_sections(work, report)` before packaging. Keep the two layouts, both passes, preview checks, time and material limits and exact file identity together. A preparation test leaves all physical counts unchanged.

The regular job takes priority. The direct paths in the assembly and both native validation passes are independent of later placement. Recheck the combination after placing any sleeve. Verify the removable feet, printed labels and the new camera tower size against the whole plate.
