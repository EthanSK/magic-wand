"""R142. A round end for the lower tube, so the rod can rest against the body. mm.

Fitted coordinates: the tube's end face is z = 0 and its bore runs along +Z,
towards the keys. The rounded head sits below, at negative z.

Three ideas hold it together.

* The head is what you feel. It is over twice as wide as the tube and curves
  without an edge from its underside to the middle of the end.
* The tube's end face carries the push, on a flat seat. Nothing conical enters
  the bore, so leaning on the rod cannot wedge the thin wall apart.
* Two curved arms stop it falling out. They hug the bore from a solid back and
  close up a little on the way in. They bend along their printed lines. Long
  fingers, or a plain slotted tube, would bend across the layers instead.

The arms join the stem only at its back. A gap separates them from the solid
root, because the root would otherwise hold the ring open and make it press
many times harder. The root widens at 45 degrees, so that gap prints unsupported.

It prints standing on the open end of the stem with the head on top. The skin
side then needs no support and never touches the plate.

The tube is 8 x 7 mm by its listing. This bore has not been measured, and
nothing here has been printed, fitted or worn.

Claude Opus 5.6.
"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
H = HERE.parent
OUT = HERE / 'exports'
NAME = 'Rod_Comfort_Plug'
AUTHOR = 'Opus 5.6'
LABEL = 'R142 · Round end for the lower rod'
M, C = mf.Manifold, mf.CrossSection

STOCK = json.loads((H / 'carbon-rod-holders-r4/parameters.json').read_text())['rod']
TUBE, BORE = STOCK['diameter'] / 2., STOCK['inside_diameter'] / 2.
LAYER, LINE = .2, .42

# ---- the head
WIDE = 9.5              # head radius
KNUCKLE = 4.2           # radius of the turn from the underside to the end
TALL = 13.0             # tube end to the middle of the head, a whole number of layers
SEAT = 3.85             # flat seat radius. It covers most of the 0.5 mm wall and
                        # overhangs the stem by about one printed line.

# ---- the stem. Its solid back is on +X and the opening between the arms on -X.
STEM = 10.6
CORE = 3.30             # plain stem radius, a loose fit even in a tight bore
WALL = .84              # the arms are two printed lines thick, so they stay springs
BACK = 1.5              # solid from here to the +X side, all the way up
POST, POINT = 1.65, 1.10    # a post up the middle. The head stands on it during the print,
                        # and the arms meet it if they are ever squeezed too far. It narrows
                        # at the open end, so a squashed first layer cannot weld it to the arms.
ARMS = 6.8              # the arms run from here to the open end. Taller arms press harder.
GAP = .4                # two clear layers between the arms and the root above them
SLOT = 1.0              # half the opening between the arm ends
TIP, LEAD = 2.90, 1.4   # the open end narrows, to find the bore and to hide the peeled foot
PAD = .12               # how far the pads stand past the listed bore. Change this to
                        # suit a measured tube: half of any difference from 7.0.
ARM_PAD = 142.          # where each arm touches, measured from the middle of the back
FLAT, FADE = 10., 32.   # half angles of a pad: full height, and gone


def smooth(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0., 1.)
    return t * t * (3. - 2. * t)


def pads(angle, z):
    """0 on the plain stem, 1 on the crown of a pad."""
    def near(a):
        return 1. - smooth(FLAT, FADE, np.abs((np.asarray(angle, float) - a + 180.) % 360. - 180.))
    # The back pad is a long low ridge. A sideways knock then lands on the solid root too.
    back = near(0.) * smooth(1.2, 2.6, z)
    arms = np.maximum(near(ARM_PAD), near(-ARM_PAD)) * smooth(ARMS - .2, ARMS + .8, z)
    return np.maximum(back, arms) * (1. - smooth(STEM - 2.2, STEM - .8, z))


def outside(angle, z):
    """Stem radius. The lead at the open end is gentle enough to enter by hand."""
    plain = CORE - (CORE - TIP) * np.clip((np.asarray(z, float) - (STEM - LEAD)) / LEAD, 0., 1.)
    return plain + (BORE + PAD - CORE) * pads(angle, z)


def hollow(x, y, z):
    """Positive in the space inside the arms, before the post. Its corners at the back are rounded."""
    a = outside(np.degrees(np.arctan2(y, x)), z) - WALL - np.hypot(x, y)
    b = BACK - x
    blend = .7
    return np.minimum(a, b) - np.maximum(blend - np.abs(a - b), 0.) ** 2 / (4. * blend)


def solid_at(x, y, z):
    """The stem as a yes or no at any point, for checks that do not need the mesh."""
    r = np.hypot(x, y)
    # From the gap towards the head, the post and back widen at 45 degrees into the full stem.
    grown = np.maximum(ARMS - GAP - z, 0.)
    post = POST - (POST - POINT) * np.clip((z - (STEM - LEAD)) / LEAD, 0., 1.)
    trunk = (r < post + grown) | (x > BACK - grown)
    arms = (z > ARMS) & ~(hollow(x, y, z) > 0.) & ~((x < 0.) & (np.abs(y) < SLOT))
    return (r < outside(np.degrees(np.arctan2(y, x)), z)) & (trunk | arms) & (z < STEM)


def shell(radius, zs, count=180, centre=0.):
    """A solid from a radius that depends on the angle and height, with flat ends."""
    angles = np.arange(count) * 360. / count
    a = np.deg2rad(angles)
    rings = [np.c_[centre + r * np.cos(a), r * np.sin(a), np.full(count, z)] for z in zs for r in [radius(angles, z)]]
    points = np.vstack(rings + [[[centre, 0., zs[0]], [centre, 0., zs[-1]]]])
    here, there = np.arange(count), (np.arange(count) + 1) % count
    faces = []
    for k in range(len(zs) - 1):
        low, high = k * count, (k + 1) * count
        faces += [np.c_[low + here, low + there, high + there], np.c_[low + here, high + there, high + here]]
    end = (len(zs) - 1) * count
    faces += [np.c_[there, here, np.full(count, len(points) - 2)],
              np.c_[end + here, end + there, np.full(count, len(points) - 1)]]
    made = M(mf.Mesh(points.astype(np.float32), np.vstack(faces).astype(np.uint32)))
    assert made.status() == mf.Error.NoError, made.status()
    return made


def profile():
    """Half outline of the head as (radius, depth below the tube end), seat to centre.

    A 45 degree underside for the print, one arc round the side, then a large
    arc across the end. Each meets the next on a shared tangent.
    """
    s = .5 ** .5
    across, deep = WIDE - KNUCKLE, WIDE - SEAT + (2. * s - 1.) * KNUCKLE
    # The end arc is centred on the axis, tangent to the side arc, and reaches TALL.
    gap = TALL - deep
    cap = (across ** 2 + gap ** 2 - KNUCKLE ** 2) / (2. * (gap - KNUCKLE))
    turn = np.arcsin(across / (cap - KNUCKLE))
    side = np.linspace(-np.pi / 4., np.pi / 2. - turn, 40)
    end = np.linspace(turn, 0., 30)[1:]
    pts = [(0., 0.), (SEAT, 0.)]
    pts += [(across + KNUCKLE * np.cos(t), deep + KNUCKLE * np.sin(t)) for t in side]
    pts += [(cap * np.sin(t), TALL - cap + cap * np.cos(t)) for t in end]
    pts[-1] = (0., TALL)
    return np.array(pts), cap


def prism(points):
    """Extrude an outline given in (x, z) right across the stem."""
    return C([points]).extrude(12.).transform(np.array([[1., 0., 0., 0.], [0., 0., -1., 6.], [0., 1., 0., 0.]]))


def stem():
    # Start inside the head, so the two are one piece and not two touching faces.
    body = shell(outside, np.r_[-.6, np.arange(4, round(STEM / .2) + 1) * .2])

    def reach(angle, z, centre=-.5):
        # Find the wall of the hollow along each ray from a point inside it.
        a = np.deg2rad(angle)
        lo, hi = np.zeros(len(a)), np.full(len(a), 5.)
        for _ in range(40):
            mid = (lo + hi) / 2.
            clear = hollow(centre + mid * np.cos(a), mid * np.sin(a), z) > 0.
            lo, hi = np.where(clear, mid, lo), np.where(clear, hi, mid)
        return lo
    space = shell(reach, np.r_[ARMS - .1, np.arange(round(ARMS / .2) + 1, round(STEM / .2) + 2) * .2], centre=-.5)
    opening = prism([(-6., ARMS - .1), (-.5, ARMS - .1), (-.5, STEM + 1.), (-6., STEM + 1.)])
    opening ^= M.cube((12., 2 * SLOT, 40.), True)
    # What stays between the arms and the full root: the back and the post, both
    # widening at 45 degrees towards the head so nothing starts in mid air.
    top, low = ARMS - GAP, ARMS - GAP - 2.4
    gap = M.cylinder(ARMS - low, 5., 5., 64).translate((0., 0., low))
    gap -= prism([(BACK, ARMS + 1.), (BACK, top), (BACK - 3., top - 3.), (6., top - 3.), (6., ARMS + 1.)])
    gap -= M.cylinder(3., POST + 3., POST, 96).translate((0., 0., top - 3.))
    post = M.cylinder(STEM - LEAD - top + .5, POST, POST, 96).translate((0., 0., top - .5))
    post += M.cylinder(LEAD, POST, POINT, 96).translate((0., 0., STEM - LEAD))
    return (body - space - opening - gap) + post


def plug():
    """The clean part in fitted coordinates."""
    pts, _ = profile()
    # Revolve in the print's direction (head up), then turn it over to sit below the tube.
    head = C([[tuple(p) for p in pts]]).revolve(180).rotate((180., 0., 0.))
    # Merge stem facets within a couple of microns, to keep the viewer's file small.
    return head + stem().simplify(.002)


# Print pose: stand it on the open end of the stem.
PRINT = np.array([[1., 0., 0., 0.], [0., -1., 0., 0.], [0., 0., -1., STEM]])
# Seat it on the purchased rod in the Wand Assembly, whose lower end is at Y = -325.
WAND = np.array([[-1., 0., 0., 0.], [0., 0., 1., -325.], [0., 1., 0., 0.]])


def foot():
    """Optional disposable foot in print coordinates. Fuse it before slicing.

    One peel layer joins the narrow tip. The stiffer rim above it stays clear
    of the stem. A notch keeps it from tying the two arm ends together.
    """
    sheet = (C.circle(13., 128) - C.circle(TIP - .25, 96)).extrude(LAYER)
    rim = (C.circle(12.2, 128) - C.circle(5.2, 96)).extrude(3 * LAYER)
    notch = C.square((4.6, 3.2)).translate((-4.6, -1.6)).extrude(2.).translate((0., 0., -.5))
    return sheet + rim - notch


def on_grid(shape):
    """The same solid with its corners on the STL's number grid."""
    mesh = shape.to_mesh()
    out = M(mf.Mesh(np.array(mesh.vert_properties[:, :3], np.float32, order='C'), np.array(mesh.tri_verts, np.uint32)))
    assert out.status() == mf.Error.NoError, out.status()
    return out


def save(path, shape):
    """Write, read back, and only keep a file that is still one closed solid."""
    mesh = shape.to_mesh()
    draft = path.with_name('draft-' + path.name)
    trimesh.Trimesh(np.asarray(mesh.vert_properties)[:, :3], np.asarray(mesh.tri_verts), process=False).export(draft)
    try:
        back = trimesh.load_mesh(draft)
        assert back.is_watertight and back.is_winding_consistent, path.name
        solid = M(mf.Mesh(np.array(back.vertices, np.float32), np.array(back.faces, np.uint32)))
        assert solid.status() == mf.Error.NoError and len(solid.decompose()) == 1, (path.name, solid.status())
        assert abs(solid.volume() - shape.volume()) < 1e-2, (path.name, solid.volume(), shape.volume())
        draft.replace(path)
    finally:
        draft.unlink(missing_ok=True)
    return dict(file=path.name, sha256=sha256(path.read_bytes()).hexdigest(), triangles=len(back.faces))


def export():
    OUT.mkdir(exist_ok=True)
    clean = on_grid(plug())
    upright = on_grid(clean.transform(PRINT))
    files = dict(fitted=save(OUT / f'{NAME}-assembly.stl', clean),
                 print_pose=save(OUT / f'{NAME}-print.stl', upright),
                 foot=save(OUT / f'{NAME}-foot-print.stl', on_grid(foot())))
    return clean, upright, files


if __name__ == '__main__':
    body, _, saved = export()
    print('box', np.round(body.bounding_box(), 3), 'volume', round(body.volume(), 2), 'genus', body.genus(),
          'end arc radius', round(profile()[1], 2), flush=True)
    print(json.dumps(saved, indent=1))
