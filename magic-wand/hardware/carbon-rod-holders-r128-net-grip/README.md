# R128 netted grip

The [lower grip](../carbon-rod-holders/assembly/?version=r128&component=grip)
slides onto the free end of the 8 mm rod. It keeps the
[two-key DFRobot assembly](../carbon-rod-holders-r127-direct-dfrobot/)
and the gap below the finger guard. The extra length extends down the rod.

## Fit

Two closed rings join ten rounded strands. The crossings form low bumps
on the outside. On the inside, two rows of five crossings reach in to
hold the rod. The diamonds around them can flex. The middle row stands
slightly clear to limit how far the net can bend in a firm grip. There
is no lining or lengthwise slot.

The [single-part print](exports/plate/R128-Net-Grip-A1-mini-PETG-print-only.3mf)
stands upright on a thin removable ring. The X-shaped tower is a
print aid. Once the plate cools, flex it to release the part. Trim the
ring flush at the outside and clear any strings inside the sleeve.

Start with the clean end that faced up on the plate. Keep wires outside.
Slide the grip up by hand, leaving a gap below the finger guard. Stop if
it binds. Check for twisting and slipping, then check that the grip still
slides off. The [design](grip128.py) allows 0.08 mm of spring movement
per side on the nominal rod. Actual effort, comfort, wear and strength
need a physical trial. Increase `HOLD` for an easier fit or decrease it
for more grip, then check both slices again.

## Checks and rebuild

- The [assembly checks](exports/fit.json) compare movement in the
  grip and [full Wand](../carbon-rod-holders/assembly/?version=r128&component=whole).
  They also compare every other part's final position with R127.
- The [print checks](exports/plate/checks.json) unwrap the actual
  extrusion paths around the rod. They count the clear windows including
  the ones across the unwrap seam, check the contact areas, and look for
  unsupported starts or thin joins throughout both slices.
- The [weight comparison](exports/mass.json) uses two additional bare
  slices with the same material settings. Compare `model_g` for the
  carried grips. The print file also uses material for the tower and ring.

Use the [R124 build setup](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with this revision first on the module path and all intervening revisions
available. Run one script at a time under the project geometry budget.
JOB is a fresh absolute scratch path outside the checkout.

1. Run `design128.py` to generate the grip, guide and fit checks.
2. Run `plate128.py JOB` for the [layout](exports/plate/layout.3mf)
   and two native slices. Run `audit128.py JOB` and `mass128.py`.
3. Review both previews, cross sections and unwrapped nets, then run
   `audit128.py JOB --package` and check the [archive hash](exports/plate/print-only.json).
4. When publishing as the latest revision, run `design128.py --register`.
   Check playback and the seated grip in both assembly views.

These scripts do not operate a printer.
