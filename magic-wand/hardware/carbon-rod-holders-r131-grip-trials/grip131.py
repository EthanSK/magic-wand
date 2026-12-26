"""R131: six deliberately different finger grips to compare by hand. Units mm.

All six share R128's round open net, its light contact on the 8 mm rod and a
plain palm side. They differ in where the fingers go and what parts them.

Print pose: rod axis +Z, standing on z = 0, rests toward +X. The end at
z = length goes toward the keys. Not a claim of fit or strength.

— Claude Opus 5.6
"""
from importlib.util import module_from_spec, spec_from_file_location
from math import atan, atan2, cos, degrees, hypot, pi, radians, sin
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
SOURCE = HERE.parent / 'carbon-rod-holders-r130-finger-grip/grip130.py'
BELOW_KEYS = 2.0
CLIMB = .95                 # rests above the bed rise just over 45 degrees, as on R130
CORE = 4.5                  # inside this radius the rod contact is never altered


def join(a,b):
    width = .58
    return max(a,b) + max(0.,width-abs(a-b))**2/(4*width)


class Grip:
    """One option. Heights are measured up from the bed.

    fingers: name -> (x, z, depth, breadth, way out). The way out is the height
    at which that finger clears every rest and can leave straight forward.
    flat: a rest lying on the bed. risers: (row, half thickness, tip distance),
    with rows of crossings counted up from the lowest one.
    """

    def __init__(self, key, label, step, nodes, fingers, flat=None, risers=(), end=6.5, wide=5.5, grow=1.):
        # Each option gets its own copy of R130, and R130 its own copy of R128.
        spec = spec_from_file_location('r130_for_' + key, SOURCE)
        g = self.r130 = module_from_spec(spec)
        spec.loader.exec_module(g)
        b = self.net = g.base
        self.key, self.label, self.fingers, self.flat, self.grow = key, label, fingers, flat, grow
        self.step, self.nodes, self.mid = step, nodes, nodes * step + end
        self.length = round(2. * self.mid, 3)
        low = b.RING + g.HALF * b.GABLE         # R128's least ring height
        b.STEP, b.NODES, b.MID, b.LENGTH = step, nodes, self.mid, self.length
        b.TURN = g.HALF / step
        b.ACROSS = radians(1.) * .5 * cos(atan(radians(b.TURN) * b.MEAN))
        # A thicker sleeve is the same net stretched outward from the contacts.
        # Slopes and wall are reduced first, so they come out printable.
        g.SKIN, g.BACK = (CORE + (r - CORE) * grow for r in (g.SKIN, g.BACK))
        g.WIDE = wide
        if grow > 1.:
            b.GRID = .28   # keep the widened end ring watertight on the STL grid
            b.WALL, b.STRAND, b.SLOPE, b.DROP, b.BUMP = 1.00, 1.35, b.SLOPE / grow, .75, .25
        # The ring gables must peak behind the end crossings, or the end
        # windows would close as flat bridges.
        rise = (end + .1 - low) / g.HALF * g.SKIN / 7.60
        b.RING, b.GABLE = (low + g.HALF * rise, -rise) if nodes % 2 else (low, rise)
        # Turn the net until a whole diamond sits behind each climbing rest.
        turned = (nodes + (risers[0][0] + 1 if risers else 0)) % 2
        self.side = -1. if turned else 1.
        self.hold = 3 if nodes > 3 else 2
        guides = (-1, 1) if self.hold == 3 and grow == 1. else (0,)
        b.WAISTS = tuple((k, b.HOLD) for k in (-self.hold, self.hold)) + tuple((k, b.GUIDE) for k in guides)
        self.phase = (g.HALF * self.hold + 180. * turned) % g.PITCH     # angle of one gripping contact
        self.windows = g.AROUND * (2 * nodes + 1) - len(risers)
        self.cells = [end + row * step for row, _, _ in risers]
        # Broader roots meet the lower crossings on the long-pitch comb.
        self.comb = key == 'comb'
        self.root_margin = 1. if self.comb else 1.3
        self.shelves = [(z, CLIMB, half, tip, 5.7 if self.comb else 6.35) for z, (_, half, tip) in zip(self.cells, risers)]
        self.shelves += [flat] if flat else []
        self.reach = max(s[3] for s in self.shelves)
        tops = [h + c * (tip - g.SKIN - half) + half for h, c, half, tip, _ in self.shelves]
        self.ceiling = max(tops + [z + 1.25 * step for z in self.cells]) + 1.

    def field(self, x, y, z):
        """Positive inside the plastic."""
        g, b, r = self.r130, self.net, hypot(x, y)
        k = self.side
        if self.grow > 1. and r > CORE:
            k *= (CORE + (r - CORE) / self.grow) / r
        solid = b.field(k * x, k * y, z)
        if x < 2. or z > self.ceiling:
            return solid
        added = [g.shelf(x, y, z, s) for s in self.shelves]
        for cell in self.cells:
            # A filled diamond carries each climbing rest. It starts on a
            # crossing and widens along two strands, so it needs no support.
            fill = 4. * (1. - abs(degrees(atan2(y, x))) / g.HALF - abs(z - cell) / self.step) + self.root_margin
            skin = b.SHOULDER + b.SWELL * sin(pi * z / self.length) ** 2
            added.append(b.rounded(fill, skin - r, b.OUTER_EDGE))
        if not self.cells:
            return max(solid, min(max(added), r - g.BACK))
        # Blend all three surfaces where the diamond, rest and two strands
        # meet. Sharp tangencies there can collapse to a four-face STL edge.
        root = added[0]
        for surface in added[1:]:
            root = join(root, surface)
        return join(solid, min(root, r - g.BACK))

    def grip(self):
        """Print pose: standing on its lower end, rod axis straight up."""
        g, b = self.r130, self.net
        side = CORE + (8.6 - CORE) * self.grow
        deep = max(side, g.WIDE + .6)
        shape = g.M.level_set(self.field, [-side, -deep, -1., self.reach + 1., deep, self.length + 1.], b.GRID)
        shape = shape.simplify(b.TRIM).trim_by_plane((0., 0., 1.), 0.).trim_by_plane((0., 0., -1.), -self.length)
        # As on R130, fill only tiny enclosed air pockets. Never drop loose plastic.
        skins = sorted(g.r110.on_grid(shape).decompose(), key=lambda s: -s.volume())
        assert all(-.01 < s.volume() < 0. for s in skins[1:]), [s.volume() for s in skins[1:]]
        return skins[0]

    def foot(self):
        """Keep the peel seam thin even where the removable ring needs bracing."""
        ring, M = self.net.foot(), self.r130.M
        if self.flat:
            return ring
        # D and E stand on the sleeve alone. Extend the disposable foot
        # along the moving bed. Keep its join to the grip one layer thick.
        def oval(x, y, height, inside):
            skin = M.cylinder(height, x, x, 128).scale((1., y / x, 1.))
            bore = M.cylinder(height + .4, inside, inside, 96)
            return skin - bore.translate((0, 0, -.2))

        return (ring + oval(17., 25., .2, 11.) + oval(14.5, 19., .4, 7.7)
                + oval(12., 15., .6, 7.7))

    def seated(self, shape, top):
        """Assembly pose. A finger at height z sits at Y = top - length + z."""
        return self.net.seated(shape, top)

    def way_out(self, name):
        """Finger centre (x, z) from seated to free: along the rest, then straight forward."""
        x, z, _, _, out = self.fingers[name]
        return [(x, z)] + ([(x + (out - z) / CLIMB, out)] if out > z else []) + [(48., out)]

    def check(self, part):
        g, b = self.r130, self.net
        assert len(part.decompose()) == 1
        assert part.genus() == self.windows + 1, (self.key, part.genus())
        box = part.bounding_box()
        assert abs(box[2]) < 1e-4 and abs(box[5] - self.length) < 1e-4
        assert abs(box[3] - self.reach) < .06 and box[0] > -(CORE + (8.4 - CORE) * self.grow)
        mesh = part.to_mesh()
        points, faces = np.asarray(mesh.vert_properties, float)[:, :3], np.asarray(mesh.tri_verts)
        radius, u = np.hypot(points[:, 0], points[:, 1]), points[:, 2] - self.mid
        assert abs(radius.min() - b.HOLD) < .012, radius.min()
        assert np.all(np.abs(np.abs(u[radius < 4.]) - self.hold * self.step) < b.LAND + 1.)
        assert radius[np.abs(u) < (self.hold - 1) * self.step].min() > 4.05
        # Every finger must sit clear, then leave without passing through a rest
        # or the key holder. This is what rules out a trap.
        for name, (_, _, depth, breadth, out) in self.fingers.items():
            assert out + breadth / 2. <= self.length + BELOW_KEYS + .01, (self.key, name)
            path = self.way_out(name)
            for here, there in zip(path, path[1:]):
                sweep = g.M.batch_hull([g.finger(depth, breadth, *p) for p in (here, there)])
                rub = (part ^ sweep).volume()
                assert rub < .05, (self.key, name, rub)
        corners = points[faces]
        normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]) / 2.
        size = np.linalg.norm(normal, axis=1)
        down = (size > 1e-7) & (corners[:, :, 2].max(axis=1) > 1e-3) & (-normal[:, 2] > sin(radians(48.)) * size)
        return dict(option=self.key, length_mm=self.length, windows=self.windows, triangles=len(faces),
                    box_mm=np.round(box, 3).tolist(), volume_mm3=round(part.volume(), 1),
                    bore_min_radius_mm=round(float(radius.min()), 4),
                    underside_past_48deg_mm2=round(float(-normal[down, 2].sum()), 2), physical_fit_verified=False)


def trio(x, little, ring, middle, /, **outs):
    """Three 22 x 16 mm ovals. By default each leaves straight forward."""
    seats = dict(little=little, ring=ring, middle=middle)
    return {n: (x, z, 16., 22., outs.get(n, z)) for n, z in seats.items()}


STOP = (2.80, 0., 3.80, 30., 3.6)       # R130's flat rest: height, climb, half thickness, tip, root
BROAD = (2.80, 0., 3.80, 32., 2.4)
STUB = (2.40, 0., 3.80, 16., 3.6)

_short = trio(16.2, 0., 17.70, 39.80)
_short['little'] = (12.1, -11.10, 16., 22., -11.10)     # on the bare rod, under the sleeve

GRIPS = {g.key: g for g in (
    # Little finger tucks under the bottom edge. Two fingers on a short sleeve.
    Grip('short', 'Short, little finger underneath', 6.2, 3, _short, flat=STOP),
    # Nothing between the fingers, just a broad ledge below all three.
    Grip('shelf', 'Three together on a ledge', 7.3, 4, trio(16.2, 17.70, 39.75, 61.80), flat=BROAD, wide=7.),
    # The same ledge and length on a much fatter handle: only the girth changes.
    Grip('thick', 'Thick handle on a ledge', 7.3, 4, trio(18.5, 17.70, 39.75, 61.80),
         flat=(2.80, 0., 3.80, 32., 4.6), wide=7., grow=1. / .6),
    # One rest under the middle finger. Ring and little share an open bottom.
    Grip('split', 'Middle finger apart', 8.0, 4, trio(16.2, 6.75, 28.80, 64.55, middle=67.30), risers=((4, 3.2, 26.),)),
    # A rest in both gaps, so each finger has its own space. The widest spread.
    # The upper one is shorter to let the middle finger out below the keys.
    Grip('comb', 'A space for each finger', 8.5, 4, trio(16.2, 8.25, 42.17, 76.00, ring=47.70),
         risers=((1, 2.5, 28.), (5, 2.5, 22.)), end=8.5),
    # Low knobs that sit in the hollows between fingers at a near natural spread.
    Grip('grooves', 'Low finger grooves', 6.7, 5, trio(16.2, 17.10, 44.30, 70.95),
         flat=STUB, wide=4.0, risers=((3, 2.5, 15.), (7, 2.5, 15.))),
)}


if __name__ == '__main__':
    for option in GRIPS.values():
        print(option.check(option.grip()), flush=True)

CUES = dict(short='Hook your little finger underneath the bottom ledge, against the rod.',
            shelf='Rest all three fingers together on the wide ledge.',
            thick='Rest all three fingers on the ledge and see how the wider grip feels.',
            split='Rest your middle finger above the ridge and keep the other two together below it.',
            comb='Place one finger in each space. Let the tip of your little finger curl under the lower rest.',
            grooves='Nestle the two low bumps between your fingers.')

TRIALS = {'Grip_'+key: g for key,g in GRIPS.items()}


def options():
    for letter,(name,g) in zip('ABCDEF',TRIALS.items(),strict=True):
        part=g.grip()
        print(g.check(part),flush=True)
        yield name,part,g.length,dict(id=letter.lower(),label=f'{letter} · {g.label}',cue=CUES[g.key],
                                     seats=[list(g.fingers[k][:2]) for k in ('little','ring','middle')])


def foot(name):
    return TRIALS[name].foot()
