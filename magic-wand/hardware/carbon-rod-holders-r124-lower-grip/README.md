# R124 lower grip

The [grip](../carbon-rod-holders/assembly/?version=r124&component=grip)
slides on from the free end below the keys. It adds a rounded surface
for the fingers that curl around the tube. The bumps are shallow so
either hand can choose where to rest. The key holder, touchpad and
electronics from [R123](../carbon-rod-holders-r123-touch-fit/) stay in place.

## Fit and removal

Print the [single grip](exports/plate/R124-Lower-Grip-A1-mini-PETG-print-only.3mf)
upright on the matching A1 mini setup. The X-shaped tower and the thin
ring at the bottom of the grip are print aids. Let the plate cool. Flex
the plate to release the part, then trim the ring flush at the outside.
Check that the slot is open end to end and the bore is clean.

Start with the smooth end that was away from the bed. Slide it up the
free end of the 8 mm tube with the slot away from the fingertips. Keep
wires outside and leave a gap below the finger guard. Stop if it binds.
Check for a comfortable grip without twisting or slipping, then try the
keys and touchpad. To remove it, slide it back down the same way.

## What was checked

[The design](grip124.py) uses three internal ribs with short contact
areas near each end. The long slot lets the sleeve flex. The [assembly
check](exports/fit.json) compares the approach in the separate and
complete views and measures clearance to the other fitted parts.
The [sliced layers](exports/plate/checks.json) show the slot, rib
clearance, joins and removable ring. The [mass estimate](exports/design124.json)
covers the sleeve alone. Fit on a particular tube, hand comfort and
how well it holds over time still need physical checks.

## Rebuild and check

Use the [R123 setup](../carbon-rod-holders-r123-touch-fit/#rebuild-and-check)
with this directory first on the module path. Run serially under the
project geometry budget. JOB is a fresh absolute scratch directory
outside the checkout. None of these commands operates the printer.

1. Run `design124.py` to build the part and check both assembly views.
2. Run `plate124.py JOB` to create the [editable layout](exports/plate/layout.3mf)
   and the original and reopened slices, then run `audit124.py JOB`.
3. Inspect both previews and the sections through the grip and its foot.
   Run `audit124.py JOB --package` and verify the [print receipt](exports/plate/print-only.json).
4. Run `design124.py --register` to select R124 and check the slide and
   final position in both views in Wand Assembly.
