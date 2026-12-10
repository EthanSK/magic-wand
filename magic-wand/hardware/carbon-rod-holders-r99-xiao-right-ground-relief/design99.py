"""XIAO holder with the enlarged shared-ground exit on the right (+X, USB away).

The physical R98 print identified the required side. Build from R97 to restore
the left side and change only the right arm. The wires' actual insulated size
is unmeasured. Run this file to generate the two holder STLs. — GPT-6.2 Astra
"""
from hashlib import sha256
import json
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r98-xiao-ground-relief"))
import design98 as r98

r97, HOLDER = r98.r97, r98.HOLDER
BASE = r98.BASE
MIRROR = (1., 0., 0.)


def clear_latch_foot(shape, donor):
    """Rebalance the web below the keeper; the latch and catches stay fixed. — GPT-6.2 Astra"""
    # Its old foot was eccentric toward the +X wire outlet. Keep the original
    # YZ load path and move its middle toward the rod centre. The left contour
    # follows the existing battery loom's swept envelope. The right contour
    # leaves the thicker ground splice beside it. Above Z10.5 the geometry is
    # entirely original, including the 0.8 mm web entering the latch block.
    # Z, left wall X, right wall X (mm).
    sections = [(6.48, .70, 2.30), (6.85, .15, 2.10), (7.20, -.46, 1.40),
                (7.68, -.85, .65), (8.18, -.76, .60), (8.48, -.38, .88),
                (8.68, -.06, 1.14), (8.87, .28, 1.44), (9.10, .55, 1.64),
                (9.36, .70, 1.78), (9.58, .70, 1.79), (9.85, .69, 1.78),
                (10.05, .65, 1.72), (10.30, .61, 1.55), (10.50, .70, 1.50)]
    section_yz = donor.transform([[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 0]]).slice(1.1)
    seed = section_yz.extrude(5.).transform([[0, 0, 1, -2.5], [1, 0, 0, 0], [0, 1, 0, 0]])
    wall = [(lo, z) for z, lo, hi in sections]
    wall += [(hi, z) for z, lo, hi in reversed(sections)]
    keep = r97.r83._along_y(mf.CrossSection([np.asarray(wall[::-1])]), -5.1, 6.1)
    edge = [(hi, z) for z, lo, hi in sections]
    edge += [(2.35, sections[-1][0]), (2.35, sections[0][0])]
    cut = r97.r83._along_y(mf.CrossSection([np.asarray(edge[::-1])]), -5.1, 6.1)
    return (shape - cut) + (seed ^ keep)


def holder():
    """Relieve the rear-right arm around the existing, asymmetric keeper fin. — GPT-6.2 Astra"""
    assert sha256(BASE.read_bytes()).hexdigest() == r98.BASE_SHA
    donor = r97.h.h22.read(BASE)

    # Ethan: "the bigger gap ... needs to be on the other side". Keep the
    # ground branching room next to the board's +X GND pad. The latch's foot
    # takes more of this side, so bow the right web farther out than R98's
    # left web and taper it toward the print bed over a longer distance.
    inside = [(z, x, 1.73 * travel) for z, x, travel in r98.INSIDE]
    outside = [(z, x, 1.59 * travel) for z, x, travel in r98.OUTSIDE]
    stations = ((-1.60, .97), (-1.32, 1.), (1.35, 1.), (1.70, .965),
                (2.35, .82), (4.38, .10), (4.86, 0.))
    # Work in the original arm tool's frame. Limit the opening to X >= 2.35
    # on the finished part. The central web has its own bounded profile.
    opening = r98.loft_side(((-4.10, .97), *stations, (5.02, 0.)), inside, -2.35)
    shoulder = r98.loft_side(stations, outside, -10.82)
    arm_slope = mf.CrossSection([np.array([[-6., 6.], [2.65, 6.],
                                           [7.65, 11.], [-6., 11.]])])
    limit = arm_slope.extrude(5.).transform([[0, 0, 1, -15.], [1, 0, 0, 0], [0, 1, 0, 0]])
    # R98's tested lower backing follows the actual right donor strut. Mirror
    # local manufacturing tools only; keeper, board seats and USB end are fixed.
    backing = r98.lower_arm_backing(donor.mirror(MIRROR))
    addition = (backing + (shoulder ^ limit)).mirror(MIRROR)
    shape = clear_latch_foot((donor + addition) - opening.mirror(MIRROR), donor).simplify(.0001)
    assert np.allclose(shape.bounding_box(), donor.bounding_box(), atol=.0002, rtol=0)
    assert shape.status() == mf.Error.NoError and len(shape.decompose()) == 1
    return shape


def export(out=OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    return r97.h.h22.export_new(HOLDER, holder(), out)


if __name__ == "__main__":
    print(json.dumps(export(), indent=2))
