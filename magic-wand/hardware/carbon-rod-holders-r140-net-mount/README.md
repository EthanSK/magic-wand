# R140 · Two keys with a netted rod mount

[Fit the holder](../carbon-rod-holders/assembly/?version=r140&component=keys) ·
[Fit the OP1 plugs](../carbon-rod-holders/assembly/?version=r140&component=keys&view=op1_clips) ·
[Check the parts](exports/plate/kit.json)

[Editable plate](exports/plate/layout.3mf) ·
[A1 mini PETG print file](exports/plate/R140-Net-Mount-Key-Holder-A1-mini-PETG-print-only.3mf)

## What changed

The 25.4 mm sleeve slides over the bare end of the 8 mm rod. The
[R128 handle](../carbon-rod-holders-r128-net-grip/grip128.py) supplies
the diamond pattern. Two rows of five rounded pads at 13.2 mm spacing
grip the tube. A continuous rib with flared shoulders carries presses into
the frame. Both ends are wider than the rod. There is no side opening.

The lower spring under the rounded end of the OP1 board reaches 0.10 mm
farther in. Its nose rests against the neck of the plug, taking up about
0.04 mm at nominal dimensions. The other catch keeps its previous reach.
A small central relief in each D-shaped opening lets the plug neck pass
the flat. The shoulders, side lands, board seats and plugs stay the same.

The [model checks](exports/fit.json) cover both released plugs at 101
positions each, both catches at rest and on release, and 326 horizontal
sections outside the changed areas. The locked high hinge, black press
area, battery rails, R139 free return and rectangular DFRobot clips stay
in place. The sliced stop clearances are 0.250 and 0.255 mm perpendicular
to the faces before hinge play. The [movement check](exports/motion.json)
covers the plug, wires, paddle and off-centre presses. Estimated solid
PETG for the bare carrier grew from 9.57 to 9.71 g.

## What the calculations can tell us

- The CAD pad radius is about 3.95 mm. Digital 7.95 to 8.10 mm gauges
  contact all ten pads. A 7.80 mm gauge misses them all. The actual
  tube, material shrinkage and surface finish can change the fit.
- The [opening model](exports/flex.json) estimates roughly 6% more total
  radial reaction than the reference handle at 8 mm. This comparison
  uses average movement over the centre of each contact and lets the
  rod centre itself. Sliding force and grip still need a physical test.
- The [press model](exports/load.json) isolates the mount by fixing the
  tube contacts against slip and treating the deck as rigid. With a
  1 N press 21 mm off-centre, the two mesh sizes predict 0.011 to
  0.012 mm of movement at an outer key, up from about 0.003 mm on R139.
  At the click switch, R140 predicts about 0.003 mm. These are elastic
  estimates for a uniform solid with an assumed modulus of 2 GPa and
  Poisson ratio of 0.38. They exclude movement of the tube, switch and hand.
- To resist a 1 N outer key press, the grip must oppose 21 N mm of
  torque, equivalent to 5.25 N tangentially at the 4 mm tube radius.
  The friction, print strength and long-term spring force are unknown.
  Check both twisting and local bending on the actual rod.

## Print, remove and fit

The ten pieces are the one-piece carrier with rails, touch paddle,
two-post bar, two touch-board clips, two different OP1 plugs, hinge pin,
hinge clip and one spare hinge clip. Reuse the existing XIAO holder.
The X-shaped timelapse tower, pads, tags and supports are disposable.

The holder prints on end so the sleeve starts as a full ring and the
tube channel stays clear. The [two slice checks](exports/plate/checks.json)
measure about 2,818 mm² of connected first-layer footprint including
the brim. Both passes contain all ten contact pads and 13 open regions
around the sleeve after joining the rib. The deck has removable backing
under the landing at layer 116. The [delivered file](exports/plate/print-only.json)
keeps the audited machine instructions. Development labels on the waste
pads identify the new R140 carrier and the unchanged R139 paddle.

1. After cooling, support the frame while separating the pads at their
   narrow ties. Free the backing from the open sides. Check both mouths,
   the spring arms and all diamond joints for strings or cracks.
2. Check the holder on a clean bare rod before wiring. Slide it on
   straight. Stop if it jams or the strands turn white. Check for play
   and rotation at each outer key. Remove it for socket assembly.
3. Follow the assembly guide. Seat each OP1 plug fully with its flat
   facing the white connector. Check its catch returns under the head.
   Move the catch aside from below before withdrawing the plug.
4. Test the centre, both edges and the black strip above the touch area.
   Check for a free return, a little rise and a definite stop. Fit the
   battery last with its leads clear and repeat. The fixed plastic
   stops carry any lift. Stop if the cell takes load or the click changes.

## Rebuild and verify

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Run from this directory with a fresh
scratch directory for `WORK`. The isolated solver Python needs NumPy
and SciPy. Set `WAND_SOLVER_PYTHON` to that interpreter if it differs
from the CAD interpreter. Check the equivalent exported geometry and
the actual layer paths on each rebuild. Only use `--register` when
publishing this version as current.

```sh
python3 design140.py
python3 fit140.py
python3 load140.py
python3 flex140.py
python3 plate140.py "$WORK"
python3 audit140.py "$WORK"
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check \
  --scope keys --guide exports/assembly-guide.json \
  exports/plate/R140-Net-Mount-Key-Holder-A1-mini-PETG-print-only.3mf
python3 design140.py --register
```
