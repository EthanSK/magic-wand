# R126 · Grove two-key alternative

[Try the fitted click](../carbon-rod-holders/assembly/?version=r126&component=press) or
[see the assembly sequence](../carbon-rod-holders/assembly/?version=r126&component=keys).
The [four-key R125](../carbon-rod-holders-r125-board-clips/) remains available.

This is a fit trial. The bought sensor is a Grove Touch Sensor v1.2.
The PCB, parts and plug here are the earlier [Grove reference](../carbon-rod-holders-r36-grove-touch/).
Confirm hole spacing, protrusions, header and the mated wire bend against the actual board.
The wire model reserves space for a loose tail. It does not show a second plug passing through
the slot. Feed the free end first. Keep solder off the moving contact and leave a slack loop.

## What changed

- **two-key-lower-row, two-key-diagonal, two-key-reach.** The upper pair and their bridges
  are gone. The bottom sockets move out by 3.55 mm on the left and 1.35 mm on the right.
  This keeps both caps clear with 0.6 mm inward lean. The electrode is centred at 45°.
  The nominal gaps to the key edges at its centreline are 10.45 and 8.25 mm. At the mouse
  button line they grow to 11.90 and 9.70 mm. A straight board with unmoved keys would
  give 6.90 mm on each side at the centreline but lose the lower corner and change the
  socket route. Try rolling both ways while touching and again while holding a click.
- **two-key-grove, two-key-direct-click.** Two guides leave the board free to descend
  with the small shoe. The OP1 spring returns both. In the ideal straight press the force
  ratio is one. Pressing off centre can introduce tilt and friction. The model checks a
  0.40 mm click and clearance through 0.60 mm. The [fit report](exports/fit.json) includes
  the bent OP1 lead, not just the vertical entry pose. The old socket collars and Choc
  latch interference remain. The blue tip extends roughly 6.9 mm beyond the electrode.
  A thumb can still overlap the circle or trigger proximity sensing. Test actual hold
  and release separately from switch return. See the [Seeed mode table](https://wiki.seeedstudio.com/Grove-Touch_Sensor/).
- **two-key-battery, two-key-keep-strength.** The 27 × 11.8 × 3.9 mm cell goes in from
  the right with its leads trailing. Keep the leads to one side of the removable stop.
  The cell has 0.25 mm clearance across its width and thickness in CAD. It carries no
  click load. Thick shoulders return the two wings to the tube. The rod, XIAO, cable
  clip and lower grip are reused. The sleeve and finger clearance still need a hand test.

## Plate and cleanup

The [editable layout](exports/plate/layout.3mf) includes the holder, both OP1 posts,
one shoe, two guide pins, one spare guide pin and one battery stop. The lead envelope is
for the viewer only. The [slice report](exports/plate/checks.json) and
[package record](exports/plate/print-only.json) tie the machine checks to the actual paths.

- Separate the flat brim behind the rod openings before sliding on the tube. Peel the open
  columns back from each shoulder and away from the finger loops. Clip them at their feet.
  Brace each loop, especially at its narrower return. Do not lever against the Choc seats.
- Remove the support behind the front guide from above with the board off. Clear the
  connector post flange from its outer side before fitting it. The supports stop clear of
  the two pin bores, both switch wells, the rod, the battery and the OP1 plug passage.
- Trim the pins at their heads. Keep the shanks straight. The shoe prints upside down
  with material through all eight layers at the switch contact. Test each guide without
  the PCB first. Stop if tight. The heads should retain the board without clamping it.
  Remove both pins before lifting the board. Keep the cell out until the switch returns
  freely. Guide friction, pin retention, grip, support removal, heat and fatigue remain
  unverified. No machine job was sent.

## Rebuild and weigh

Use the repository's bounded geometry runner with the earlier rod CAD modules on the
Python path. Run design126.py, guide126.py, fit126.py and node view126.mjs. In separate
fresh scratch directories run plate126.py with an output directory argument, then
audit126.py with that same directory. Run mass126.py with a clean scratch directory.
Registration uses guide126.py --register. Leave the newer main version selected.

The [comparison](exports/mass.json) uses fitted meshes, one per installed part. Both
scratch plates use the same gold PETG profile, wall settings, infill and 0.20 mm layers.
Only positive model extrusion counts. Brims, tower, supports, spares and other disposable
plastic are excluded. R125 includes the R123 paddle, R125 bar and caps, both OP1 posts,
pin, one clip, stop and holder. This variant includes both OP1 posts, holder, two pins,
shoe and stop. Sensor, connector, wire, adhesive and removed-key masses are separate.
