# R141 · Two keys, net mount and braced hinge

[Fit the hinge in Wand Assembly](../carbon-rod-holders/assembly/?version=r141&component=keys&view=pin_hinge) ·
[Check all 15 pieces](exports/plate/kit.json) ·
[Editable plate](exports/plate/layout.3mf) ·
[A1 mini PETG print file](exports/plate/R141-Braced-Hinge-Full-Wand-A1-mini-PETG-print-only.3mf)

## What changed

The thin arms between the DFRobot paddle and the hinge broke under a
hand squeeze on a standalone R139 print. The exact crack origin and
force are unknown. Both arms now widen where they enter the hinge.
A short tapered rib under each bend spreads the load into the side rail.
The pin bore and switch contact stay in the same places.

[Sections through both arms and elbows](exports/fit.json) show at least
21% more cross-sectional area and over 17% higher second moments of
area about both tested axes at 22 stations. The extra 86.74 mm³ is
about 0.11 g of solid PETG at 1.27 g/cm³. These calculations describe
the shape. The strength of a printed joint also depends on layer bonding.

The [movement checks](exports/motion.json) give the same press and
release travel as the previous paddle, including off-centre presses.
The smallest model gaps from the added ribs to the sensor plug and
cable at rest are 0.47 and 1.12 mm. The [net mount and plug catches](../carbon-rod-holders-r140-net-mount/)
carry over intact, including the slightly longer lower spring, ten
contacts on the 8 mm rod and both OP1 plugs. The high hinge keeps
the black area above the sensor available for clicks.

## Reading the plate

The [two slice checks](exports/plate/checks.json) cover the integrated
holder, paddle, two-post bar, two rectangular touch-board clips, two
different OP1 plugs, hinge pin and two pin clips (one spare). The
remaining five pieces are the XIAO holder, sliding keeper, two lock
pegs and cable clip. The X-shaped tower, pads, labels and removable
supports are disposable. The R140 and R141 labels on the peel tabs
identify the carrier and paddle respectively.

## Release and fit

The thumb face prints down. The pad ends at layer 3 under each arm.
The empty layer 4 leaves a 0.20 mm gap for removal. Layer 5 starts the
arm face over the wider pad at 8 mm/s. The [slice audit](audit141.py)
checks this overlap on both sides and measures line widths and gaps
through 23 layers at three sections on each side. Slower overhang,
bridge and finish passes aim to reduce loose strands. The physical
surface and removal force still need checking.

1. After cooling, support the hinge barrel and the adjacent rail together.
   Peel the pad away from the part. Avoid bending the hinge arms to lift
   the cradle. Check the bore, both elbows and thumb face for loose
   lines, gaps or whitening before assembly.
2. With power disconnected, try the sleeve on a bare rod. Check for
   rotation and noticeable flex when pressing each outer key. Check
   that both OP1 plugs seat fully and the catches spring back.
3. Fit the paddle and hinge pin. Use one pin clip and keep the other
   as a spare. Press at the centre, both sides and the upper black area.
   Check for full return, slight free rise and then a firm stop.
4. Slide the battery in last and repeat the check. The fixed plastic
   stops take the load. Check both corners are supported and the leads
   remain clear. Stop if anything presses on the cell or binds.

## Rebuild and verify

This archive predates the spare XIAO plugs. For a new holder print use
the [current kit rules](../carbon-rod-holders/print-kits/).

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Start from the checked R140 exports.
Run here with a fresh scratch directory for `WORK`. The last command
is only for publishing R141 as the current revision.

```sh
python3 design141.py
python3 fit141.py
python3 plate141.py "$WORK"
python3 audit141.py "$WORK"
python3 ../../../.agents/skills/magic-wand-print-design/tests/test_key_kit.py KeyKitTests.test_frozen_receipts
python3 design141.py --register
```
