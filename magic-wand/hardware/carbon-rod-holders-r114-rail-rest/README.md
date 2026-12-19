# R114 · Finger rest up to the battery rail

Open [Keys in Wand Assembly](../carbon-rod-holders/assembly/?version=r114&component=keys).
Choose Back with the hinge at the top. At step 24 follow the two loops
on the right up to the long inner guide. At step 25 the battery slides
behind the curve. Step 26 shows the seated pack.

The end of the pouch is 8.25 mm ahead of the rail. The
[R113 finger rest](../carbon-rod-holders-r113-matched-guard/) turned into the deck
there. This version takes the return around the outside of the pouch and
joins the fixed front lip of the inner rail. The side spring, short outer
rail, underside socket routes and touch mechanism retain their previous
positions. Only the [key carrier](exports/key-carrier.stl) changes.

## Kit and fitting

The [14 parts](exports/plate/print-only.json) include the key carrier,
touch paddle, two-post bar, pair of touch clips, two OP1 locating posts,
paddle stop, hinge pin, pin clip and spare, XIAO holder and two cross pegs.
Reuse the [existing wire strap](../carbon-rod-holders-r107-wire-keeper/).
Support, foot ties and timelapse tower are disposable.

Remove the split rod support and clear the finger rest before fitting
anything. Inspect both rounded branches, the rail junction and the inside
of the entire battery channel. Support the joint while removing the
temporary material. Keep tools away from the flexible side catch.
Free the disposable support near the inside of the arm. Nudge it towards
the outer keys, then lift it out through the open back. Both slices have
three layers where the curved edge screens a straight pull. The sampled
path clears with a 0.3 to 0.4 mm outward shift. Break up the support in
place if needed. Never lever it against the thin rail or the cell.

## What the geometry checks cover

The arm clears the moving pack by 0.51 mm over 25 positions. Only the
existing side spring enters the nominal battery outline. Both slices
retain at least 2.64 mm² of common printed area between successive layers
across the turn and joint. There are 234 wired lower socket positions and
155 upper ones, with no permanent material in either approach. The upper
approach requires support removal. The 525 off-centre touchpad positions
and six twist checks use the same moving parts as R113.

Fit the wired sockets off the rod with the battery out. Start the lower
socket beside the empty rod channel and slide it outwards under the
finger rest. Bring the upper socket in from the hinge side. Press both
straight into their seats. Check wires and solder stay clear. Check the
empty passage first, then slide the disconnected battery in from the
open end. Withdraw it the same way. Stop if the wrapper catches or bears
against the arm. Check click return at the centre and both edges.

## Reproduce and check

Follow the [R111 setup](../carbon-rod-holders-r111-compact-click/README.md#reproducing-the-trial)
with R114, R113 and R112 first on the module path. Run each job separately
under the geometry budget. JOB is one absolute work directory outside
the repository for the two offline Studio slices.

1. Run `design114.py` then `check114.py` to rebuild and check
   [assembly motion](exports/fit.json) and [side travel](exports/yaw.json).
2. Run `release114.py compose JOB` and `release114.py review JOB` for the
   [layout](exports/plate/layout.3mf), [slice checks](exports/plate/checks.json),
   [bridges](exports/plate/bridges.json), [foot ties](exports/plate/fixture.json)
   and [clearances](exports/plate/clearances.json).
3. Run `inspect114.py JOB` to check the battery passage and the wired socket
   routes against both slices. See [inspection](exports/inspection.json).
4. Run `verify114.py` to compare the catalog, guide, source meshes,
   motion and actual machine file. The tools do not control a printer.

The assembly uses the modelled battery envelope and a solder allowance.
Wrapper thickness, individual wire bends, deflection under a finger,
click feel and removal still need a fitted trial.
