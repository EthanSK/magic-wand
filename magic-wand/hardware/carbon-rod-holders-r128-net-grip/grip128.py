"""R128: an open net handle for the bare lower end of the rod. Units mm.

One closed sleeve, with no slit and no inner tube. Ten strands wind round it,
five each way, and join wherever they cross. Each end finishes in a solid ring.

The net is also the spring. A closed ring is far too stiff to grip a rod, but
the diamonds can open a little. At two levels the crossings reach inward and
touch the rod. A third set in the middle stands just clear, so a firm squeeze
is carried to the rod before the net can fold.

Every strand climbs steeply and every window closes to a point, so it prints
standing up without support. Print pose: rod axis +Z, standing on z = 0.
Not a claim of fit or strength.

— Claude Opus 5.6
"""
from math import atan, atan2, cos, degrees, hypot, pi, radians, sin
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r123-touch-fit'))
from design123 import M, r110

PART = OUT / 'Lower_Grip-assembly.stl'
LENGTH = 75.4               # a little more room for the hand; a whole number of 0.2 layers
BELOW_KEYS = 2.0            # gap left under the key holder, as before

# ---------------------------------------------------------------- what the hand feels
SHOULDER, SWELL = 7.20, .60 # same gentle barrel as the split grip
DROP, ROUND_OFF = 1.30, 4.0 # each end curves in by this much over this length
BUMP = .35                  # low knuckles, one on every crossing
OUTER_EDGE = .55            # rounding on the edges the fingers touch
INNER_EDGE = .30

# ---------------------------------------------------------------- the net
AROUND = 5                  # strands each way
STEP = 7.8                  # height from one row of crossings to the next
NODES = 4                   # rows of crossings above and below the middle one
STRAND, WALL = 1.50, 1.50   # strand width across its length, and its depth
RING, GABLE = 2.10, .125    # least ring height, and its rise per degree toward the crossings

# ---------------------------------------------------------------- what holds the rod
HOLD = 3.92                 # light contact on an 8 mm rod. Tune this first after a fit test
GUIDE = 4.10                # the middle set normally stays clear
WAISTS = ((-3, HOLD), (0, GUIDE), (3, HOLD))    # row of crossings, radius of its inner face
LAND, SLOPE = 1.20, .90     # half height of each contact, then a ramp the printer can climb

MID = LENGTH / 2.
PITCH = 360. / AROUND
HALF = PITCH / 2.
TURN = HALF / STEP          # degrees of turn per mm of height
MEAN = 6.90                 # radius where the strand width is set
ACROSS = radians(1.) * .5 * cos(atan(radians(TURN) * MEAN))

GRID, TRIM = .30, .004      # sampling step, then how far simplifying may move a surface


def smooth(t):
    t = min(max(t, 0.), 1.)
    return t * t * (3. - 2. * t)


def rounded(p, q, radius):
    """Keep what is inside both, with a round edge where they meet."""
    return max(radius, min(p, q)) - hypot(max(radius - p, 0.), max(radius - q, 0.))


def net(a, r, z):
    """Strands and end rings, seen square on to the surface. Positive is plastic."""
    u = z - MID
    left = (a - TURN * u + HALF) % PITCH - HALF
    right = (a + TURN * u + HALF) % PITCH - HALF
    # Strands narrow only a little toward the rod, so the contacts stay printable.
    scale = ACROSS * (r + MEAN)
    one, two = STRAND / 2. - abs(left) * scale, STRAND / 2. - abs(right) * scale
    # A generous fillet above each crossing, where it forms a window's floor.
    # Hardly any below, where it is a roof and must stay pointed to print cleanly.
    soft = .55 + .40 * sin(2. * pi * u / STEP)
    strands = max(one, two) + max(soft - abs(one - two), 0.) ** 2 / (4. * soft)
    # The rings reach down between the last strands in five points. The end
    # windows then close as gables, not as flat bridges, and no tiny holes remain.
    e = min(z, LENGTH - z)
    ring = .70 * (RING + GABLE * abs(a % PITCH - HALF) - e)
    return max(strands, ring)


def field(x, y, z):
    """Positive inside the plastic, close to millimetres near the surface."""
    r = hypot(x, y)
    if r < 3.4 or r > 8.7:
        return -.5
    a, u, e = degrees(atan2(y, x)), z - MID, min(z, LENGTH - z)
    body = SHOULDER + SWELL * sin(pi * z / LENGTH) ** 2 - DROP * min(max(1. - e / ROUND_OFF, 0.), 1.) ** 3
    # This wave peaks exactly on each crossing. It thickens the joints only.
    knuckle = BUMP * smooth((e - 4.5) / 5.) * cos(radians(AROUND * a)) * cos(pi * u / STEP)
    inner = body - WALL
    for row, crest in WAISTS:
        past = max(abs(u - row * STEP) - LAND, 0.)
        inner = min(inner, crest + SLOPE * (hypot(past, .6) - .6))
    shape = rounded(net(a, r, z), body + knuckle - r, OUTER_EDGE)
    return rounded(shape, r - inner, INNER_EDGE)


def grip():
    """Print pose: standing on its lower end, rod axis straight up."""
    # Build past both ends, then cut them, so the end faces are truly flat.
    shape = M.level_set(field, [-8.6, -8.6, -1., 8.6, 8.6, LENGTH + 1.], GRID).simplify(TRIM)
    shape = shape.trim_by_plane((0., 0., 1.), 0.).trim_by_plane((0., 0., -1.), -LENGTH)
    return r110.on_grid(shape)


def foot():
    """Print aid only: a one-layer outer ring to peel off. The bore stays open."""
    end = SHOULDER - DROP
    return M.cylinder(.20, 14., 14., 96) - M.cylinder(.60, end - .12, end - .12, 96).translate((0, 0, -.2))


def seated(shape, top):
    """Clean printed end toward the keys, so it meets the rod first."""
    return shape.transform([[-1, 0, 0, 0], [0, 0, 1, top - LENGTH], [0, 1, 0, 0]])


def open_share():
    """Share of the whole sleeve you can see straight through, rings included."""
    reach = np.linspace(3.95, 8.05, 14).tolist()
    rays = [(cos(radians(a)), sin(radians(a)), z)
            for a in range(int(PITCH)) for z in np.arange(.25, LENGTH, .5).tolist()]
    return sum(all(field(r * c, r * s, z) < 0. for r in reach) for c, s, z in rays) / len(rays)


def check(part):
    assert len(part.decompose()) == 1
    # The bore counts once, then every window once. A closed or torn window fails.
    windows = AROUND * (2 * NODES + 1)
    assert part.genus() == windows + 1, part.genus()
    lo, hi = part.bounding_box()[2], part.bounding_box()[5]
    assert abs(lo) < 1e-4 and abs(hi - LENGTH) < 1e-4
    mesh = part.to_mesh()
    points, faces = np.asarray(mesh.vert_properties, float)[:, :3], np.asarray(mesh.tri_verts)
    radius, u = np.hypot(points[:, 0], points[:, 1]), points[:, 2] - MID
    assert abs(radius.min() - HOLD) < .012, radius.min()
    # Only the two gripping rows may touch the rod.
    assert np.all(np.abs(np.abs(u[radius < 4.]) - 3. * STEP) < LAND + 1.)
    assert radius[np.abs(u) < STEP].min() > 4.05
    corners = points[faces]
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]) / 2.
    size = np.linalg.norm(normal, axis=1)
    down = (size > 1e-7) & (corners[:, :, 2].max(axis=1) > 1e-3) & (-normal[:, 2] > sin(radians(48.)) * size)
    seen = open_share()
    assert seen > .5, seen
    return dict(length_mm=LENGTH, windows=windows, open_share=round(seen, 3), triangles=len(faces),
                volume_mm3=round(part.volume(), 1), solid_petg_g=round(part.volume() * .00127, 2),
                bore_min_radius_mm=round(float(radius.min()), 4), outside_mm=round(float(radius.max() * 2.), 3),
                roof_leaning_past_48deg_mm2=round(float(-normal[down, 2].sum()), 2), physical_fit_verified=False)


if __name__ == '__main__':
    print(check(grip()))
