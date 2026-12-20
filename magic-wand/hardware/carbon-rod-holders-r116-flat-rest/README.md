# R116 · Flat finger rest below the battery

Look at the [underside with the hinge up](../carbon-rod-holders/assembly/?version=r116&component=keys&view=finger_rest).
On the right, the arm comes out level with the other rest. It joins the
base beside the three diamond holes, just below the blue pouch. This removes
the 2 mm outward bend in [R115](../carbon-rod-holders-r115-deck-return/).
Only the [key carrier](exports/key-carrier.stl) changes shape.

The [inspection](exports/inspection.json) compares the bend on both sides,
the three holes and the full insertion path of the nominal 27 × 11.8 × 3.9 mm
pack. The spring still bears on the pack. The arm clears it by 0.50 mm in
the model. Check the actual wrapped cell, its leads and the finger surface
before relying on that margin.

## Assembly

Fit the sockets before the rod and battery. Remove the temporary bed supports
from the open side first. Any material under the short guide can slide along
the empty battery channel. Keep the spring intact. Clear strands from the
underside. In the [key animation](../carbon-rod-holders/assembly/?version=r116&component=keys)
the upper socket moves 0.6 mm closer to the base earlier in its approach.
The final push and seated position stay the same. The smallest modelled gap
on the lower socket route is only 0.13 mm. Check the actual solder joints.
Do not force a binding socket.

The shorter arm preserves the R115 touch cradle, two taller slide openings,
flat lower edge and key clearance. See the [press tests](exports/fit.json)
and [twist limits](exports/yaw.json). Test release at the corners on the
physical build. The digital tests cannot establish click feel or comfort.

## Reproducing the checks

Use the [R115 environment](../carbon-rod-holders-r115-deck-return/README.md#reproduce)
with this directory first on the module path. Run each command separately
under the project geometry budget. JOB is an absolute scratch directory.
These tools run offline.

1. Run `design116.py` to rebuild the part and [assembly](exports/assembly-guide.json).
2. Run `check116.py` to compare the motion to the same R114 control.
3. Run `release116.py compose JOB` for the full plate and its reopened slice.
4. Run `inspect116.py JOB` to measure the openings, support release and socket paths.
5. Run `release116.py review JOB` to check and package the 14 pieces.
6. Run `verify116.py` to match the sources, animation, motion and both slices.

The [guard catalogue](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/key-holder/guard.json)
records the finger rest correction under `guard-flat-below-pack`.
