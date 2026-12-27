# R134 · Lower battery rails

This archived plate omitted both OP1 board plugs. For a new build use
the [complete holder kit check](../../../.agents/skills/magic-wand-print-design/SKILL.md#complete-key-holder-plates).

[Fit the battery](../carbon-rod-holders/assembly/?version=r134&component=battery) ·
[Press and release](../carbon-rod-holders/assembly/?version=r134&component=press) ·
[Build the holder](../carbon-rod-holders/assembly/?version=r134&component=keys)

The two-key holder keeps the high hinge and the black strip above the
touch pad clear for scrolling. The [shorter pockets](rails134.py) sit on
the fixed frame, 1.2 mm closer to the rod than [R133](../carbon-rod-holders-r133-touch-side-cell/).
The closed end comes in 1.9 mm and the entrance comes in 3.5 mm. The
rail section stays the same. The pack slides out to the right. There
is no separate battery pin.

## Check the fit

1. Let the plate cool. Support the frame close to each cut as you free
   the six thin tabs from the two broad pads. Clear the supports, hinge
   openings and pocket edges. Remove the small parts from their frames.
2. Reuse the matching paddle, lift stop and switch board posts. Fit
   the hinge and touch board before inserting the pack. Check that
   pressing the black strip and releasing it feels free.
3. Try a smooth, rigid blank the size of the actual pack. The [fit check](exports/fit.json)
   tests lengths from 22 to 27 mm in 1 mm steps at 11.8 × 3.9 mm. The
   viewer uses the longest blank. The tests check support at both ends
   and clearance through the press. They cannot establish friction.
4. Slide the disconnected pack in from the right. Keep the leads slack
   at that end. Stop if an edge catches, the pouch is squeezed or the
   moving paddle touches a wire. Check that the pouch stays seated
   before using the wand. Disconnect and remove it before opening the hinge.

## Print and reproduce

The [A1 mini PETG plate](exports/plate/R134-Lower-Battery-Rails-A1-mini-PETG-print-only.3mf)
has the carrier, hinge pin, two pin clips including a spare, touch board
post bar and two open clips. The pads, tabs and timelapse tower come off.

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check).
Put this folder and the earlier holder modules on the Python path.
Use the project geometry budget and a fresh work directory outside
the checkout for both slice passes.

```sh
python3 design134.py
python3 fit134.py
python3 plate134.py "$WORK"
python3 audit134.py "$WORK"
python3 design134.py --register
```

[Assembly](exports/assembly-guide.json) · [Plate](exports/plate/layout.3mf) ·
[Placement](exports/plate/layout.frame.json) · [Checks](exports/plate/checks.json) ·
[Print file hashes](exports/plate/print-only.json)
