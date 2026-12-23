"""R130: the open net handle with two finger rests along one side. Units mm.

The sleeve is R128's net, a little longer. The palm side stays plain. The low
rest is a stop under the little finger and prints flat on the bed. The upper
rest climbs outward and parts the little finger from the ring finger. The
middle and ring fingers share the open space above it, so the hand stays close
to its natural spread. Both spaces widen outward and nothing closes into a loop.

Print pose: rod axis +Z, standing on z = 0, rests toward +X.
Not a claim of fit or strength.

— Claude Opus 5.6
"""
from importlib.util import module_from_spec, spec_from_file_location
from math import atan, atan2, cos, degrees, hypot, pi, radians, sin
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
PART = OUT / 'Lower_Grip-assembly.stl'

# A private copy of the R128 module. Its sizes can change here while the
# plain net grip keeps its own.
_spec = spec_from_file_location('net_for_r130', HERE.parent / 'carbon-rod-holders-r128-net-grip/grip128.py')
base = module_from_spec(_spec)
_spec.loader.exec_module(base)
M, r110 = base.M, base.r110

# ---------------------------------------------------------------- the sleeve
STEP, NODES = 7.2, 5        # two more rows of crossings than R128, slightly closer
MID = NODES * STEP + 6.5
LENGTH = 2. * MID           # 85.0, a whole number of 0.2 layers
BELOW_KEYS = base.BELOW_KEYS
AROUND, PITCH, HALF, LAND, HOLD = base.AROUND, base.PITCH, base.HALF, base.LAND, base.HOLD
PHASE = 0.                  # a gripping contact points along +X; the rest follow every PITCH degrees
WINDOWS = AROUND * (2 * NODES + 1) - 1      # one diamond is filled behind the upper rest

base.STEP, base.NODES, base.MID, base.LENGTH = STEP, NODES, MID, LENGTH
base.TURN = HALF / STEP
base.ACROSS = radians(1.) * .5 * cos(atan(radians(base.TURN) * base.MEAN))
# With an odd number of rows the end crossings swap places with the end
# windows. Turn the ring's gables over so they still close those windows.
base.RING, base.GABLE = base.RING + HALF * base.GABLE, -base.GABLE
# Two gripping rows as before. Two clear rows between them stop a squeeze or a
# push on the upper rest from folding the net.
base.WAISTS = ((-3, HOLD), (-1, base.GUIDE), (1, base.GUIDE), (3, HOLD))

# ---------------------------------------------------------------- the rests
SKIN, BACK = 7.60, 5.80     # sleeve surface the rests grow from, and how deep their roots go
WIDE = 5.50                 # half width: a broad, blunt pad for the finger
FLARE, BLEND = .80, 5.0     # extra depth at the root, and how soon it fades
CELL = MID - 2. * STEP      # middle of the filled diamond that carries the upper rest
# Height at the sleeve, climb, half thickness, tip distance from the rod axis,
# and where the root starts. The low rest is cut flat by the bed. The upper one
# climbs at just over 45 degrees, so each layer rests on the one below.
LOWER = (2.80, 0., 3.80, 30., 3.6)
UPPER = (CELL, .95, 3.00, 28., 5.7)
CEILING = CELL + UPPER[1] * (UPPER[3] - SKIN - UPPER[2]) + UPPER[2]     # top of the upper tip


def shelf(p, q, z, rest):
    """A rounded paddle: p outward from the rod, q across the finger rest."""
    height, climb, half, tip, inside = rest
    c = 1. / hypot(1., climb)
    s = climb * c
    along, off = (p - SKIN) * c + (z - height) * s, (z - height) * c - (p - SKIN) * s
    end = (tip - SKIN - half) / c - (WIDE - half)
    half += FLARE * max(1. - max(p - SKIN, 0.) / BLEND, 0.) ** 2
    flat = WIDE - half
    # Rounded across, over the edges and around the tip. No corner to press on.
    return min(half - hypot(off, max(hypot(q, max(along - end, 0.)) - flat, 0.)), p - inside)


def rests(x, y, z):
    r, a = hypot(x, y), degrees(atan2(y, x))
    # Fill one whole diamond behind the upper rest. It starts on a crossing and
    # widens along two strands, so it needs no support, and it spreads the load
    # to all four corners.
    fill = 4. * (1. - abs(a) / HALF - abs(z - CELL) / STEP) + 1.
    skin = base.SHOULDER + base.SWELL * sin(pi * z / LENGTH) ** 2
    plate = base.rounded(fill, skin - r, base.OUTER_EDGE)
    return min(max(plate, shelf(x, y, z, LOWER), shelf(x, y, z, UPPER)), r - BACK)


def field(x, y, z):
    """Positive inside the plastic. The net is turned to put a crossing behind the rests."""
    sleeve = base.field(-x, -y, z)
    if x < 3.2 or z > CEILING + 1.4:
        return sleeve
    return max(sleeve, rests(x, y, z))


def grip():
    """Print pose: standing on its lower end, rod axis straight up."""
    shape = M.level_set(field, [-8.6, -8.6, -1., 31., 8.6, LENGTH + 1.], base.GRID).simplify(base.TRIM)
    shape = shape.trim_by_plane((0., 0., 1.), 0.).trim_by_plane((0., 0., -1.), -LENGTH)
    # The implicit blend at the upper root can enclose sub-bead air
    # pockets. Fill only enclosed voids. Never discard a detached solid.
    skins = sorted(r110.on_grid(shape).decompose(), key=lambda s: -s.volume())
    assert all(-.002 < skin.volume() < 0. for skin in skins[1:])
    assert sum(-skin.volume() for skin in skins[1:]) < .003
    return skins[0]


def foot():
    """R128's one-layer peel-off ring. The low rest adds its own flat footprint."""
    return base.foot()


def seated(shape, top):
    """Clean printed end toward the keys, so it meets the rod first."""
    return base.seated(shape, top)


def finger(depth, breadth, x, z):
    """A straight finger lying across the grip, oval in section."""
    return M.cylinder(40., 1., 1., 96, True).scale((depth / 2., breadth / 2., 1.)).rotate((90., 0., 0.)).translate((x, 0., z))


def check_fingers(part):
    # A 24 mm round gauge goes straight into the lower space from the front.
    little = M.batch_hull([finger(24., 24., x, 18.65) for x in (20.05, 60.)])
    # Two 22 x 16 mm ovals share the upper space, below the key holder.
    ring, middle = finger(16., 22., 16.2, 53.90), finger(16., 22., 16.2, 75.95)
    assert middle.bounding_box()[5] <= LENGTH + BELOW_KEYS
    for name, shape in dict(little=little, ring=ring, middle=middle).items():
        assert (part ^ shape).volume() < .01, name


def check(part):
    assert len(part.decompose()) == 1
    assert part.genus() == WINDOWS + 1, part.genus()
    box = part.bounding_box()
    assert abs(box[2]) < 1e-4 and abs(box[5] - LENGTH) < 1e-4
    assert abs(box[3] - LOWER[3]) < .05 and box[0] > -8.4      # full reach, plain palm side
    mesh = part.to_mesh()
    points, faces = np.asarray(mesh.vert_properties, float)[:, :3], np.asarray(mesh.tri_verts)
    radius, u = np.hypot(points[:, 0], points[:, 1]), points[:, 2] - MID
    assert abs(radius.min() - HOLD) < .012, radius.min()
    assert np.all(np.abs(np.abs(u[radius < 4.]) - 3. * STEP) < LAND + 1.)
    assert radius[np.abs(u) < 2. * STEP].min() > 4.05
    check_fingers(part)
    corners = points[faces]
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]) / 2.
    size = np.linalg.norm(normal, axis=1)
    down = (size > 1e-7) & (corners[:, :, 2].max(axis=1) > 1e-3) & (-normal[:, 2] > sin(radians(48.)) * size)
    return dict(length_mm=LENGTH, windows=WINDOWS, triangles=len(faces), box_mm=np.round(box, 3).tolist(),
                volume_mm3=round(part.volume(), 1), solid_petg_g=round(part.volume() * .00127, 2),
                bore_min_radius_mm=round(float(radius.min()), 4),
                underside_past_48deg_mm2=round(float(-normal[down, 2].sum()), 2), physical_fit_verified=False)


if __name__ == '__main__':
    print(check(grip()))
