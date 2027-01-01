# R149 · Reinforced finger guards

[See the underside and play the release](../carbon-rod-holders/assembly/?version=r149&component=keys&view=finger_rest).

These two removable guards fit the [R148 key holder](../carbon-rod-holders-r148-detachable-guard/README.md).
Each guard has a rounded brace where the arm meets the large through clip.
Both lower pins, the hook and its spring stay the same. The [CAD sections](exports/fit.json)
measure 12.96 mm² at the narrowest part of that joint, up from 6.99 mm²,
for an estimated 0.11 g extra across the pair. Cross section alone cannot
predict strength across the printed layers.

## Fitting and release

- Let the plate cool. Support the thick joint while peeling the brim and
  trimming the support in small pieces. Clear the split in the tab. Discard
  guards with gaps, cracks or poorly bonded strands.
- Leave the guards off until the black sockets and wiring are in place.
  Align each hook away from the rod. Guide the short feet into the pockets,
  then press directly under the large tab until the hook seats.
- To remove, press the hook towards the rod and pull straight down at the
  joint. Pulling on the far end of the arm puts leverage on the joint.
- Check that both feet stay seated, both keys and the paddle return freely
  and no wires get pinched. Repeated fitting and removal still need a hand
  test. Stop if the arm whitens, bends permanently or starts to split.

## Replacement plate

The [editable plate](exports/plate/layout.3mf) has one group per side and
two separate guards in each group. The [printer file](exports/plate/R149-Two-Guard-Pairs-A1-mini-PETG-print-only.3mf)
prints four guards and a removable timelapse tower. The spring lies parallel
to the plate. Each guard has its own brim and removable grid supports.
The plate name carries the development credit. The spring, seats and rounded
finger surfaces have no flat spare area suitable for a readable engraving.

[Design](design149.py) builds from the two checked R148 meshes and reuses
the R148 holder, fit tests and assembly motion. Run it before [checking
the viewer](verify149.mjs) and registering the version with --register.
[Plate generation](plate149.py) takes an output directory for the two native
Studio passes. [Slice checks](audit149.py) take that directory and the R148
carrier plate directory with its editable layout, frame and checked print
archive. The [results](exports/plate/checks.json) identify the reference
archive and show all four clips against its deposited paths. These checks
cover clearances, layer overlap, supports and bed contact. They cannot
prove actual adhesion or establish why a previous print was defective.
