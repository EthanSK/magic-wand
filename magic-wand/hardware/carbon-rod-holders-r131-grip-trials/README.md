# R131 grip trials

[Watch the fingers wrap](../carbon-rod-holders/assembly/?version=r131&component=grip).
Choose a grip under **Hand position** to see where to put the three fingers.
Use **Fit on rod** to see the slide and half-turn, or inspect a grip
[on the whole Wand](../carbon-rod-holders/assembly/?version=r131&component=whole).
[The previous grip](../carbon-rod-holders/assembly/?version=r130&component=grip&view=hold-original)
has a space for the little finger and a shared space for the next two.

## Printing all six

Use the [plate with braced feet](exports/plate/R131-Grip-Trials-A1-mini-PETG-print-only.3mf)
for the A1 mini with a 0.4 mm nozzle, PETG and textured PEI. Look for the two
oval feet at the back. The [first plate](https://github.com/EthanSK/magic-wand/tree/cbb56f0c96e09f67db67c542b53ee1db5bb45d3a/magic-wand/hardware/carbon-rod-holders-r131-grip-trials)
had round feet. One grip fell during that run. The exact cause is unknown.

The extra layers stiffen the throwaway section on D and E. Only the
first layer joins it to the grip. The clearance above the seam and the
contact area come from the [sliced paths](exports/plate/checks.json).
Physical adhesion and removal still need a trial.

## Printing the two-key holder with all six grips

The [combined plate](exports/combined/R131-Twin-Pads-Grips-R129-Two-Keys-A1-mini-PETG-print-only.3mf)
reuses all twelve parts from the [two-key kit](../carbon-rod-holders-r129-long-hinge/)
and all six grips with the two larger oval feet. It uses the same physical
parts shown in the [two-key click](../carbon-rod-holders/assembly/?version=r129&component=press)
and [grip animations](../carbon-rod-holders/assembly/?version=r131&component=grip).

With the tower at the front left, the key carrier and paddle sit to its
right. The rows of grips run A to C and D to F. The hinge pin, post bar,
two pin clips, two flat caps and OP1 posts sit along the right and rear.
The lift stop lies between the tower and grip A. The battery stop sits
behind the paddle, to the left of the two OP1 posts. Keep one pin clip
as a spare. Reuse the existing XIAO holder and cable clip.

On the [first combined plate](https://github.com/EthanSK/magic-wand/tree/b5f81b7c52075da84a24c9ae0f3937d197f8a7ef/magic-wand/hardware/carbon-rod-holders-r131-grip-trials),
the carrier lifted with its single-layer brim. This layout turns the
carrier 90° so its broad base runs along the travel of the bed. Two
removable pads spread the load. The outer brim only needs to bridge
the edges of the pads. The connected first layer covers about 2,605 mm²
excluding supports, up from 1,619 mm². The second layer overlaps about
2,027 mm², up from 357 mm². The support now reaches layer 163 under both
lower key ledges, leaving a release gap before the step at layer 165.
Watch the first layer and the holder edges around layers 150–175.
The revised plate adds about 1 g of PETG and eight minutes. Adhesion
and removal still need a physical trial.

Once cool, flex the sheet to release the pads as a unit. Trim the thin
brim and cut the six short tabs from below. Four face the battery edge
and two face the hinge. Hold the base while removing supports, keeping
force off the hinge and finger rests.

Run [combined131.py](combined131.py) with a new job directory through the
same geometry guard as the standalone plate. Then run
[check_combined131.py](check_combined131.py) on that directory. It checks
the [editable layout](exports/combined/layout.3mf), both slices and
[toolpaths](exports/combined/checks.json) before packaging the first
slice. The touch paddle needs a thinner layer followed by a thicker one
at its contact tip. The combined plate shares those heights across all
parts and keeps each part's original speeds.

## How to tell them apart

With the timelapse tower at the front left and the rests pointing right,
the row nearer the tower is A, B, C from left to right. The back row is D, E, F.
The letters are on the viewer menu, so no extra plastic is needed for labels.

- [A](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-a) is the shortest. Hook the little finger underneath the ledge.
- [B](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-b) has a single wide ledge for all three fingers together.
- [C](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-c) has the same ledge on a wider handle. Compare B and C to isolate how tightly the hand curls.
- [D](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-d) has one raised rest under the middle finger. The lower end is open.
- [E](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-e) has two raised rests and the widest spacing.
- [F](../carbon-rod-holders/assembly/?version=r131&component=grip&view=hold-f) has shallow bumps that nestle between fingers.

After cooling, release each grip at its foot and trim the one-layer seam
flush, especially on A. Fit one grip at a time with its clean end towards
the keys. Stop if the sleeve binds. Keep the wires outside. Turn the rests
toward the fingers and the smooth side toward the palm.

With a relaxed hand, check reach to the buttons, sideways pressure, normal
scrolling and letting go. Look for a grip that stays put in use but still turns
by hand. Check again after several removals. The moving hand illustrates a
possible hold. The oval clearance gauges, physical comfort and turning force
are separate checks. The two-key carrier and high hinge remain unchanged.

### What the checks cover

The [slice report](exports/plate/checks.json) checks the route off each rest.
A ratio of 1 clears a 16 × 22 mm oval. D and E are the closest fits. Their
rounded tips just graze that gauge in the conservative toolpath check.
All six clear a 15.8 × 21.7 mm oval. These sizes describe a test shape.
They cannot predict finger size, comfort or how easily the sleeve turns.

The narrow final beads on D, E and F close rounded surfaces. The check
compares two layers underneath each patch and the layer above it. A
patch that carries more material above still needs a structural core.

## Rebuild

Use [the R124 environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with this folder first on the module path and earlier revisions available.
Run each step separately under the geometry budget.

1. Run `design131.py` to build the [six grips](grip131.py), check access and export
   the [assembly](exports/assembly-guide.json) and [fit results](exports/fit.json).
2. Run `plate131.py WORK` to generate the [plate](exports/plate/layout.3mf)
   and produce both native slices in a fresh private working directory.
3. Run `audit131.py WORK` and review the [path checks](exports/plate/checks.json)
   and the corresponding images in both passes. Only then run
   `audit131.py WORK --package` to preserve the exact reviewed G-code.
4. To select this release in the viewer, run `design131.py --register` while
   the previous release or this one is current.
