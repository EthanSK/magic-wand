# R112 · Curved key holder and guided touchpad

Open [Keys in Wand Assembly](../carbon-rod-holders/assembly/?version=r112&component=keys).
The final step shows the touchpad press and release. The [R111 assembly](../carbon-rod-holders/assembly/?version=r111&component=keys) remains available for comparison.

Use this carrier and paddle together. The 5 mm shorter hinge position, two-post
touch board bar, OP1 board locating posts, pin, retainer, lift stop, battery
position and [XIAO keeper and pegs](../carbon-rod-holders/assembly/?version=r112&component=xiao)
follow [R111](../carbon-rod-holders-r111-compact-click/README.md). The 14-piece
trial includes a spare pin clip. No physical fit has been established.

## What changed

- The battery-side shoulder follows the opposite curve above the short rail.
  The opposite fingertip rest has a rounded underside. The lead still uses
  its own channel. The shorter loop next to the socket has one new outer
  return between its existing ends. Both guard branches stay clear of the
  socket entry path in the model.
- The lower lip runs to the two corners of the 22 mm board. Its depth grew
  from 1.10 to 2.20 mm. The crest remains level with the touch face. This
  adds thumb support while preserving the low position of the electrode.
  The two rounded supports underneath end before the diagonal switch.
- The switch surround returns to 0.62 mm nominal clearance. Guides on
  the holder run alongside reinforced runners on the moving paddle, with
  0.40 mm nominal clearance per side. These surfaces limit twist away from
  the switch. Check both centre and off-centre clicks and free return.
- Each moving loop has a 3.45 × 7.80 mm opening through the deck. The
  rail under the battery stays intact. Keep the battery and wiring out of
  the openings. The removable bar still limits upward travel.

## Inspection

Check the [design dimensions](exports/design112.json), [motion](exports/fit.json)
and [first contacts during twisting](exports/yaw.json). The guide and plate
reference the same exported carrier and paddle. The button and switch
outline are models. Printed clearance, drag, force, comfort, support removal
and fatigue need a physical trial. Stop if the paddle binds or a lead snags.

Cut the two low and two side ties before removing the carrier foot.
Remove the split support and rim at the rod opening. Free the small parts
by their pads. Inspect the open slots, both guards, the runners and the lip
for strings. Keep the continuous lower edge and guide faces intact.

## Reproduce the checks

Use the [R111 setup](../carbon-rod-holders-r111-compact-click/README.md#reproducing-the-trial)
with this directory first on the Python path. Run geometry jobs serially
under the project guard, with fresh scratch space per job. JOB is a fresh
absolute directory outside the repository.

1. Run `design112.py` and `check112.py` for the fitted meshes and guide.
2. Run `release112.py compose JOB` to build the [editable plate](exports/plate/layout.3mf),
   slice it in Studio and reopen the first archive for an independent slice.
3. Run `sections112.py JOB` for the [printed guide, lip, loop and guard sections](exports/plate/clearances.json).
   Run `release112.py review JOB` for the [breakaway fixture](exports/plate/fixture.json),
   [support and bridge](exports/plate/bridges.json), [complete plate checks](exports/plate/checks.json)
   and [offline package](exports/plate/print-only.json).
4. Run `verify112.py` to check the guide, animation, source hashes, parts
   and plate reports against the exported files.
