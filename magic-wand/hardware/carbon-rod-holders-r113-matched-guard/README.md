# R113 · Matching finger rests

Open [Keys in Wand Assembly](../carbon-rod-holders/assembly/?version=r113&component=keys).
Choose Back view and look underneath with the hinge at the top. The battery
is on the right. The [R112 assembly](../carbon-rod-holders/assembly/?version=r112&component=keys)
shows the earlier, shallower loop.

## Fitting

- Fit the sockets with the key holder off the rod, before inserting the battery.
  The bottom right socket starts beside the empty rod channel. Slide it 12 mm
  outwards between the guard and deck, line up both collars and press
  straight into the seat. The opposite socket still enters from the outside.
- Start the upper socket on the battery side a little nearer the hinge. Move
  it over the loop before centring it. Keep solder on the terminals and
  check the wires stay flat and free before pressing the switches in.
- Slide the disconnected battery into the guides. The side spring provides
  the grip. Check the wrapped cell and leads clear the curved arm with no
  pressure. Remove the sockets by reversing the fitting order.

Only the [carrier](exports/key-carrier.stl) changes. Both rests use the full
three rails of the original eye and the same lower fork. The battery side
follows a rounded arc to the deck immediately before the pack. The curve uses the
same sideways reach and height as the opposite arm. Only its reach along
the rod changes. Copying the entire opposite arm would put it inside the
pack. The R112 touchpad, guide faces, open slots, hinge and key positions
stay in place.

## Offline review

The [assembly guide](exports/assembly-guide.json) and [editable plate](exports/plate/layout.3mf)
use the same carrier. See [motion](exports/fit.json), [twist](exports/yaw.json),
[guard and socket paths](exports/inspection.json) and [sliced sections](exports/plate/clearances.json).
The solder allowance is a tolerance model. The slide is sampled at 0.1 mm or
closer, up to the final press into the existing friction collars. The two
guide views show the same motion at step 20 of Keys and step 33 of the
complete rod. The battery enters last. Its only intended contact with the
holder in the rigid model is the preloaded spring beside the rail.

Individual wire bends, print shrinkage, grip, strength and click feel
still need a physical trial.

Cut the [foot ties](exports/plate/fixture.json), then remove the split rod
support and clear the rim. Remove the support beneath the new arm from
the open battery bay before fitting any components. It occupies part of
the upper socket approach during printing. Break the support into
sections and lift the exposed pieces out from underneath. Slide the strip
behind the short rail about 7 mm towards the hinge to clear the lip, then
lift it out. Support the arm at its root.
Keep tools off the side spring and the socket seats. Inspect the two loops,
both sides of the battery path and the solder recesses for strings or
remaining support. Check for cracking at the deck and free click return.

[Both slice reports](exports/plate/checks.json) include first-layer contact,
unsupported starts, rod openings, all eight socket collars, touch travel,
post holes, the lift stop, hinge clips and both XIAO pegs. See also the
[bridge and split support review](exports/plate/bridges.json) and
[offline package record](exports/plate/print-only.json). No machine control
is part of this workflow.

### Guard review on both slices

| Area | Sliced evidence | What to check on a trial |
| --- | --- | --- |
| Start of the arm | Layer 153 has 2.92 mm² of interface under a 5.81 mm² strip. On layers 153 and 154 the farthest unbacked centre is within 0.37 mm of printed material. | The interface sits one layer below the strip with up to 0.04 mm² of projected bead-edge overlap on the intervening layer at 0.1 mm resolution. Check for sticking and sag. |
| Finger rest | The outer curve retains at least 2.48 mm through 20 layers. Both lower branches reach separate roots. | Check the rounded junction, layer adhesion and root strength before loading the guard. |
| Socket approach | Both slides clear the permanent extrusion at 0.1 mm sampling. The upper slide crosses support before cleanup. | Remove all support through the empty bay. Check the inner solder joint clears during insertion. |
| Paddle | Both openings stay clear across 32 wall layers on each side. | Press at the centre and both edges. Check travel and return with the stop fitted. |

## Reproduce

Use the [R111 setup](../carbon-rod-holders-r111-compact-click/README.md#reproducing-the-trial)
with R113 and R112 first on the Python path. Run each geometry job serially
under the project guard with fresh scratch space. JOB is a fresh absolute
directory outside the repository for the two offline Studio slices.

1. Run `design113.py`, then `check113.py`.
2. Run `release113.py compose JOB`, then `release113.py review JOB`.
3. Run `inspect113.py JOB` to compare the mirrored tracks, motion and both
   slices. The local layer plots show the part in gold and support in blue.
4. Run `verify113.py` to check the catalog, guide, plate and reference hashes.
