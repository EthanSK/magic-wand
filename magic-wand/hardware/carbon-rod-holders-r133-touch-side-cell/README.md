# R133 · Battery above the touchpad

[Press and release](../carbon-rod-holders/assembly/?version=r133&component=press) ·
[Fit the battery](../carbon-rod-holders/assembly/?version=r133&component=battery) ·
[Build the holder](../carbon-rod-holders/assembly/?version=r133&component=keys) ·
[Compare grips](../carbon-rod-holders/assembly/?version=r133&component=grip)

The [two end pockets](rails133.py) grow from the fixed sides of the
DFRobot hinge. The horizontal pack sits above the wires on the same
face as the touchpad. The middle stays open so the paddle can drop
between the pockets. The pivot and the upper black area used for
mechanical clicks while scrolling stay where they were.

The assembled holder uses the [open clips and switch clearance from R132](../carbon-rod-holders-r132-open-clips/).
The two lower keys, pin and removable lift stop stay in place.
Keep the existing XIAO mount and cable clip.

## Fit and removal

1. Let the bed cool. Separate the two large temporary pads at the thin
   tabs. Support the frame near each cut. Clear the outer supports and
   check the hinge windows and both battery pockets for rough edges.
2. Fit the paddle, pin, pin clip and lift stop first. Check that the
   touch board moves freely. Leave the centre gap for the three leads.
3. First try a smooth, rigid 27 × 11.8 × 3.9 mm blank. Slide it from
   the right and fit the stop from the touchpad side. Check that both
   ends stay seated and the blank clears the wires on press and release.
4. The actual disconnected pack should slide freely. Keep its leads
   clear of the stop and leave slack. Stop if the pocket squeezes the
   pack or a wire, or if an edge catches. Check the click again.
5. Disconnect the battery, lift out its stop and slide the battery out
   before removing the lift stop or swinging the paddle fully open.

The [fit checks](exports/fit.json) use the exported meshes and the motion
shown in the viewer. Actual clearances, battery retention and click feel
still need a physical trial.

## Print and reproduce

The [A1 mini plate](exports/plate/R133-Touch-Side-Battery-Two-Keys-Six-Grips-A1-mini-PETG-print-only.3mf)
contains twelve parts for the two-key holder and six grips. The key kit
includes both open clips, a spare hinge pin clip and the separate battery
stop. The two support pads, tear tabs and timelapse tower come off.

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and include this folder and earlier holder modules on the Python path.
Run these under the project geometry budget with an empty work folder
outside the checkout.

```sh
python3 design133.py
python3 fit133.py
python3 plate133.py "$WORK"
python3 audit133.py "$WORK"
python3 design133.py --register
```

[Assembly](exports/assembly-guide.json) · [Plate](exports/plate/layout.3mf) ·
[Placement](exports/plate/layout.frame.json) · [Checks](exports/plate/checks.json) ·
[Print file hashes](exports/plate/print-only.json)
