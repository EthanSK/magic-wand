"""Open the opposite, rear-left XIAO wire exit for the shared insulated ground splice.

X is across the label-up board, +Y is toward USB and +Z is away from the rod.
The board's GND pad is on +X. The fitted exit is identified by the user's
comparison to R97. The splice size and physical crossover are unmeasured.
Run this file to export the holder in assembly coordinates and its R84 print pose.
"""
from hashlib import sha256
import json
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
R97 = HERE.parent / "carbon-rod-holders-r97-xiao-wire-relief"
sys.path.insert(0, str(R97))
import design97 as r97

HOLDER = r97.HOLDER
BASE = R97 / "exports" / f"{HOLDER}-assembly.stl"
BASE_SHA = "c4a482d7194b1193496ba285f680e253720039a8b6111940497fd84648311de6"

# Ethan wants the shared ground to turn through the other exit without squeezing
# it or pulling on its solder joints. Below the seat, ease the raised lip on the
# sloping arm and bow its outer web away from the splice. Leave the centre latch,
# rod rings, upper rail, rear stop and whole right-hand relief in their old places.
# Each (Z, X, additional outward travel at the rear) describes an XZ contour.
# The new floor fades into the old root. Small changes in slope on the return
# to the rail avoid a hard corner beside the cable. All dimensions are mm. — GPT-6.2 Astra
INSIDE = (
    (6.21, -3.85, 0.), (6.24, -5.65, 0.), (6.32, -7.10, 0.),
    (6.47, -8.30, 0.), (6.66, -9.15, 0.), (6.88, -9.80, .12),
    (7.15, -10.27, .26), (7.41, -10.50, .57),
    (7.77, -10.50, .96), (8.12, -10.50, 1.18),
    (8.37, -10.50, 1.25), (9.24, -10.50, 1.25),
    (9.52, -10.50, 1.13), (9.91, -10.50, .67),
    (10.27, -10.50, .19), (10.45, -10.50, 0.),
)
# Back up the moved wall continuously. Its outside blends into the original
# root and rail; toward +Y the buttress also tapers back onto the original arm. — GPT-6.2 Astra
OUTSIDE = (
    (6.62, -11.36, 0.), (6.72, -11.88, .04), (6.88, -11.90, .32),
    (7.15, -11.90, .69), (7.41, -11.90, 1.03), (7.77, -11.90, 1.39),
    (8.12, -11.90, 1.58), (8.37, -11.90, 1.63), (9.24, -11.90, 1.63),
    (9.52, -11.90, 1.52), (9.91, -11.90, 1.10), (10.27, -11.90, .53),
    (10.45, -11.90, .19), (10.50, -11.90, 0.),
)


def loft_side(stations, contour, back_x):
    """Ruled panels along Y. A fixed diagonal per quad keeps the blends repeatable. — GPT-6.2 Astra"""
    first_z, last_z = contour[0][0], contour[-1][0]
    rings = []
    for y, amount in stations:
        outline = [(back_x, y, first_z)]
        outline += [(x - travel * amount, y, z) for z, x, travel in contour]
        outline.append((back_x, y, last_z))
        rings.append(outline[::-1])
    size = len(rings[0])
    # Each end is a Z-monotone strip. Tessellate the concave cap in its own plane.
    end_xy = np.asarray([(x, z) for x, _, z in rings[0]])
    caps = np.asarray(mf.triangulate([end_xy]), dtype=int)
    faces = [tuple(triangle) for triangle in caps]
    end = (len(rings) - 1) * size
    # The far end's contour can differ, so triangulate it independently.
    end_xy = np.asarray([(x, z) for x, _, z in rings[-1]])
    faces += [tuple(end + triangle[::-1]) for triangle in mf.triangulate([end_xy])]
    for ring in range(len(rings) - 1):
        for i in range(size):
            a, b = ring * size + i, ring * size + (i + 1) % size
            faces.extend(((a, a + size, b + size), (a, b + size, b)))
    vertices = np.asarray(rings, dtype=np.float32).reshape(-1, 3)
    shell = mf.Manifold(mf.Mesh(vertices, np.asarray(faces, dtype=np.uint32)))
    assert shell.status() == mf.Error.NoError and shell.volume() > 0
    return shell


def lower_arm_backing(donor):
    """Support the relieved arm from below without intruding into the splice passage.

    The near arm's underside rises 0.175 mm per mm toward the outside. Its first
    relieved slice left a 0.4 mm feather edge: the slicer started one isolated
    extrusion. Take the footprint just inside that sloping face, then extend
    the face downward locally. The original diagonal plan edges still guide
    each new road outward from the preceding layer. The rod and deck stay clear.

    Found and fixed by GPT-6.2 Astra. — GPT-6.2 Astra
    """
    slope, intercept = .175, 4.636
    backing = .62
    flatten = [[1, 0, 0, 0], [0, 1, 0, 0], [slope, 0, 1, -intercept]]
    unflatten = [[1, 0, 0, 0], [0, 1, 0, 0], [-slope, 0, 1, intercept]]
    # Use the actual R97 arm section, including the V between its branches.
    # Stock 0.08 mm inside the inclined face closes the junction to R97.
    inside = .08
    footprint = donor.transform(flatten).slice(inside)
    footprint ^= mf.CrossSection.square((6.2, 8.1)).translate((-11.45, -4.0))
    slab = footprint.extrude(backing + inside).translate((0, 0, -backing))
    bevel = mf.CrossSection([np.array([[-11.45, inside], [-10.62, -backing],
                                       [-6.12, -backing], [-5.25, inside]])])
    tapered = r97.r83._along_y(bevel, -4.1, 4.2)
    return (slab ^ tapered).transform(unflatten)


def holder():
    """Change only the near-left arm, using the exact prior printed mesh as donor. — GPT-6.2 Astra"""
    assert sha256(BASE.read_bytes()).hexdigest() == BASE_SHA
    donor = r97.h.h22.read(BASE)
    # Include clearance out through the free rear end. On the bed-facing side,
    # reach the undisturbed arm before the next arm begins at Y6.
    opening = loft_side(((-4.10, .91), (-1.60, .91), (-1.35, 1.), (1.45, 1.),
                         (1.80, .96), (3.55, .12), (3.96, 0.), (4.20, 0.)),
                        INSIDE, -1.57)
    buttress = loft_side(((-1.60, .91), (-1.35, 1.), (1.45, 1.), (1.80, .96),
                          (3.55, .12), (3.96, 0.)), OUTSIDE, -10.82)
    # The front edge of the sloping arm runs at Y = Z - 3.35. Keep its
    # printable slope and clip the extra shoulder to that same footprint.
    clip_yz = mf.CrossSection([np.array([[-6., 6.], [2.65, 6.],
                                          [7.65, 11.], [-6., 11.]])])
    limit = clip_yz.extrude(5.).transform([[0, 0, 1, -15.], [1, 0, 0, 0], [0, 1, 0, 0]])
    shape = ((donor + lower_arm_backing(donor) + (buttress ^ limit)) - opening).simplify(.0001)
    assert np.allclose(shape.bounding_box(), donor.bounding_box(), atol=.0002, rtol=0)
    assert shape.status() == mf.Error.NoError and len(shape.decompose()) == 1
    return shape


def export(out=OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    return r97.h.h22.export_new(HOLDER, holder(), out)


if __name__ == "__main__":
    print(json.dumps(export(), indent=2))
