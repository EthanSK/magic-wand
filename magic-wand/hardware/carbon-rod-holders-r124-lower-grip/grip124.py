"""R124: a rounded, slightly thicker handle for the bare lower end of the rod. Units mm.

One new part. It slides up from the bottom of the rod and stops just short of
the key holder. Nothing already fitted moves or changes.

The outside is one long gentle barrel with low, staggered bumps. There are no
finger hollows, because nobody has measured where these fingers sit. The wall is
the same thickness everywhere and follows the bumps, so it stays light. Inside,
three ribs hold the rod. A narrow slot lets the sleeve spring open on the rod,
and closing a hand round it presses the ribs on harder.

Assembly frame: the rod runs along Y through X = Z = 0, with +Z toward the thumb.
The slot faces +Z, away from the fingertips. Not a claim of fit or strength.

— Claude Opus 5.6
"""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r123-touch-fit'))
import manifold3d as mf
from design123 import NEW as GUIDE, Scene, M, r108, r110, box, sha

PART = OUT / 'Lower_Grip-assembly.stl'
LENGTH = 66.0               # room for three fingers plus the rounded ends
BELOW_KEYS = 2.0            # gap left under the key holder

# ---------------------------------------------------------------- what the hand feels
SHOULDER, SWELL = 7.20, .60 # radius near the ends, and how much fuller the middle is
DROP, ROUND_OFF = 1.30, 4.0 # each end curves in by this much over this length
BUMP = .40                  # bumps rise and dip this far: easy to feel, nothing to catch
AROUND, ALONG = 6, 9.0      # bumps round the handle, and their spacing along it

# ---------------------------------------------------------------- what holds the rod
WALL = 1.28                 # three printed lines
SLOT = 6.6                  # half the slot, in degrees: about 1.6 mm wide before it goes on the rod
RIBS = (50., 180., 310.)    # degrees from the slot: one at the back, one near each lip
RIB_FLAT, RIB_FOOT = 6., 13.
# Radius of the rib crests, by distance from the nearer end. A funnel, a loose
# guide, then a 6 mm land at 3.88: the relaxed size of the key holder's own ring.
# The middle stands clear, but close enough to stop a squeeze pinching the slot.
CREST = ((0., 4.50), (1.8, 4.05), (5.4, 4.05), (7.2, 3.88), (13.2, 3.88), (15., 4.05), (33., 4.05))

CORE = 6.0                  # the flat pattern is drawn on this radius, then shaped
LEVELS = 110


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t * t * (3. - 2. * t)


def from_end(h):
    return np.minimum(h, LENGTH - h)


def outside(a, h):
    """Radius of the outer skin at an angle from the slot and a height."""
    e = from_end(h)
    body = SHOULDER + SWELL * np.sin(np.pi * h / LENGTH) ** 2 - DROP * np.clip(1. - e / ROUND_OFF, 0., 1.) ** 3
    # The bumps fade away before the slot and the ends, so every edge stays plain.
    fade = smooth((np.minimum(a, 360. - a) - 16.) / 22.) * smooth((e - 4.) / 6.)
    return body + BUMP * fade * np.cos(np.radians(AROUND * a)) * np.cos(2. * np.pi * (h - LENGTH / 2.) / ALONG)


def pattern():
    """The open ring in plan: round lips at the slot, and ribs that flow into the wall."""
    half, mid = WALL / 2., CORE + WALL / 2.
    edge = SLOT + np.degrees(half / mid)
    lip = np.radians(np.linspace(0., 180., 11))[1:-1]
    depth = lambda a: sum(float(smooth((RIB_FOOT - abs(a - k)) / (RIB_FOOT - RIB_FLAT))) for k in RIBS)
    plain = [a for a in np.linspace(edge, 360. - edge, 88) if min(abs(a - k) for k in RIBS) > RIB_FOOT + 1.5]
    inner = np.sort(np.concatenate([plain] + [k + np.linspace(-RIB_FOOT, RIB_FOOT, 19) for k in RIBS]))
    ring = [(CORE + WALL, a) for a in np.linspace(edge, 360. - edge, 116)]
    ring += [(mid + half * np.cos(f), 360. - edge + np.degrees(half * np.sin(f) / mid)) for f in lip]
    ring += [(CORE - depth(a), a) for a in inner[::-1]]
    ring += [(mid - half * np.cos(f), edge - np.degrees(half * np.sin(f) / mid)) for f in lip]
    return mf.CrossSection([[(float(r * np.cos(np.radians(a + 90.))), float(r * np.sin(np.radians(a + 90.)))) for r, a in ring]])


def shaped(points):
    """Carry the straight pattern onto the finished surface."""
    x, y, z = np.asarray(points, float).T
    r, a = np.hypot(x, y), np.mod(np.degrees(np.arctan2(y, x)) - 90., 360.)
    t = z / LENGTH
    h = LENGTH * (t - .6 * np.sin(2. * np.pi * t) / (2. * np.pi))     # finer steps where the ends curve
    skin = outside(a, h) - WALL
    crest = np.interp(from_end(h), *zip(*CREST))
    new = np.where(r < CORE, skin + (crest - skin) * np.clip(CORE - r, 0., 1.), skin + r - CORE)
    way = np.radians(a + 90.)
    return np.column_stack([new * np.cos(way), new * np.sin(way), h])


def grip():
    """Print pose: standing on its lower end, rod axis straight up."""
    return r110.on_grid(pattern().extrude(LENGTH, LEVELS - 1).warp_batch(shaped))


def foot():
    """Print aid only. An ordinary brim would run through the slot and into the
    bore. This one-layer ring holds the outside and leaves the bore open."""
    end = SHOULDER - DROP
    return M.cylinder(.20, 14., 14., 96) - M.cylinder(.60, end - .12, end - .12, 96).translate((0, 0, -.2))


def seated(shape, top):
    """Clean printed end toward the keys, so it meets the rod first."""
    return shape.transform([[-1, 0, 0, 0], [0, 0, 1, top - LENGTH], [0, 1, 0, 0]])


def check(part, fitted, scene):
    assert len(part.decompose()) == 1
    mesh = part.to_mesh()
    points, faces = np.asarray(mesh.vert_properties, float)[:, :3], np.asarray(mesh.tri_verts)
    assert abs(np.hypot(points[:, 0], points[:, 1]).min() - 3.88) < .005
    middle = part ^ box((-12., -12., 17.), (12., 12., LENGTH - 17.))
    assert (middle ^ M.cylinder(LENGTH, 4., 4., 96)).volume() < 1e-4
    # Nothing may lean out further than PETG prints without support.
    corners = points[faces]
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    size = np.linalg.norm(normal, axis=1)
    use = (size > 1e-7) & (corners[:, :, 2].max(axis=1) > 1e-4)
    lean = float(np.degrees(np.arcsin(np.clip((-normal[use, 2] / size[use]).max(), 0., 1.))))
    assert lean < 48., lean
    # The grip approaches only along Y from below. The interval between
    # bounding planes proves this much separation throughout its travel.
    near = {n: round(float(scene.at(n).bounding_box()[1] - fitted.bounding_box()[4]), 3)
            for n in ('carrier', 'cap', 'board', 'switch', 'plug', 'op1_wire', 'rounded_locator')}
    assert min(near.values()) > 1.5, near
    return dict(steepest_overhang_deg=round(lean, 2), gap_lower_bounds_mm=near)


def build():
    OUT.mkdir(exist_ok=True)
    scene = Scene(GUIDE, 'pin_hinge')
    top = float(np.floor((scene.at('carrier').bounding_box()[1] - BELOW_KEYS) * 10.) / 10.)
    part = grip()
    fitted = r110.on_grid(seated(part, top))
    facts = check(part, fitted, scene)
    r110.tight('grip', fitted)
    r108.save(PART, fitted)
    report = dict(part=sha(PART), y_mm=[top - LENGTH, top], box_mm=np.round(fitted.bounding_box(), 3).tolist(),
                  volume_mm3=round(part.volume(), 1), solid_petg_g=round(part.volume() * .00127, 2),
                  assembly_to_print=[[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, LENGTH - top]], **facts, physical_fit_verified=False)
    print(report, flush=True)
    (OUT / 'design124.json').write_text(json.dumps(report, indent=2) + '\n')
    return part, fitted


if __name__ == '__main__':
    build()
