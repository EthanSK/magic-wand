# R117 · Reinforced carrier, paddle and XIAO holder

[Key assembly](../carbon-rod-holders/assembly/?version=r117&component=keys) ·
[Finger rest from below](../carbon-rod-holders/assembly/?version=r117&component=keys&view=finger_rest) ·
[XIAO holder](../carbon-rod-holders/assembly/?version=r117&component=xiao)

Three parts change from [R116](../carbon-rod-holders-r116-flat-rest/).
Keep the two headed OP1 posts, hinge hardware, slide, touch-board posts,
XIAO strap and its two wedges. The [model volumes](exports/design117.json)
exclude supports and fixtures. The additional 312 mm³ is equivalent to
about 0.40 g at 1.27 g/cm³ for solid material. Actual mass and strength
depend on the print.

## Key carrier

- The battery side of the finger rest rejoins the top of the fixed inner
  guide. Leave the spring free. Clear the temporary supports before seating
  the wired sockets. Start with the rod and pouch out. Follow the approach
  shown in the animation before installing the battery. The opposite arm
  has targeted print support under the bend and fork.
- Two underside ribs spread load between the right pair of keys and into
  the deck. A third runs beside the switch pin holes. The small strips
  under the OP1 plugs bend sideways to retain the posts. Both have tapered
  backing at the root. Leave each moving end free. The connector-end seat
  has 0.09 mm radial and 0.10 mm flat-side nominal clearance in its straight
  section. Align the flat with the seat. The round band still locates the
  board. Check the positive latch and release by hand before adding wires.
- The [arm and socket checks](exports/inspection.json) cover the battery
  approach, insertion with leads and printed support removal. The [installed
  checks](exports/installed.json) include both spring deflections. They
  establish space for movement, without predicting spring life or force.

## Paddle and OP1

Two short triangular webs brace the filled end from below. The underside
oval centres over the white moving button at full stroke. The shoulder
flares behind the contact face. Keep the corner flush and avoid adding
a cap guide that can rub the moving keys.

The [Huano 100M 50–55 gf OP1 pack](https://www.endgamegear.de/en-de/op1-switch-pack-huano-100m-50-55gf-set-of-2/GAMO-1124.html)
has a switch soldered to the board. Fit the button towards the rounded end.
The [switch family listing](https://www.mechanicalkeyboards.co.id/products/detail/huano-transparent-crystal-shell-white-dot-mouse-micro-switch-100m)
gives a 12.8 × 5.8 × 6.5 mm body. The 2.90 × 1.20 mm button outline, 7.35 mm
free height above the body base, installed height and 0.809 mm test stroke
are inherited reference geometry. Confirm the dimensions of the fitted
board and its button before treating the simulation as a fit measurement.
Use the [press sweep](exports/fit.json) and [side limits](exports/yaw.json)
as clearance checks. On the physical assembly check rest, click and return
at both ends and corners with the slide fitted. Stop if it binds or stays
pressed.

## XIAO

The slot shoulders run into the frame with side buttresses. The long edges
and crossbars under the board have local reinforcement. A 2.6 mm slot across
the existing 2.8 mm pull tab would leave just 0.1 mm per side. The wedges
still go behind the strap. Seat the board with the signal wires above and
the battery pair below. Keep slack at the solder joints. Check both wedges
and make sure cable insertion does not push the strap out.

## Print speed

The three-part plate uses the regular [R116](../carbon-rod-holders-r116-flat-rest/)
speeds. The slower retry was a one-off. The paddle keeps its wider brim and
the carrier keeps its local supports. The print check compares the first
layer, each part and each height range with the regular project on both
slices. Check paddle adhesion on the physical print.

## Rebuild

Use the [R115 environment](../carbon-rod-holders-r115-deck-return/README.md#reproduce)
with the R116 and R117 folders first on the module path. Run these scripts
separately under the geometry budget. JOB is a fresh absolute work folder.
The scripts make files only.

1. Run `design117.py` to regenerate the three solids and the assembly guide.
2. Run `check117.py` and `fitted117.py` to test the moving assembly and catches.
3. Run `release117.py compose JOB` to make the layout and both Studio slices.
4. Run `paths117.py JOB`, `joints117.py JOB` and `release117.py audit JOB` for print lines, reusable
   fittings, support clearances, fixture release and machine checks.
5. Inspect both previews and section images. Run `verify117.py JOB` for the
   [print report](exports/plate/checks.json) and print-only package. Run
   `verify117.py register` to update the shared catalogue. Verify the default
   revision and moving parts in the main assembly viewer.
