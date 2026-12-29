"""A reference Apple keyboard for the viewer. Never print these. mm.

Only the outer envelope is published. The rows, gaps, ledge, port and lead are
drawn to look right and to give the mount something to clear. They share the
assumptions in mount143.py and its clip coordinates. — Claude Opus 5.6
"""
import manifold3d as mf
import numpy as np

import mount143 as model
from development_mark import _letters

M, C = mf.Manifold, mf.CrossSection
ROUND = mf.JoinType.Round

# Key rows from the front, in key widths. Every row is 14.5 wide. — Claude Opus 5.6
ROWS = (
    (('', 1), ('', 1), ('', 1), ('', 1.25), ('', 5), ('', 1.25), ('', 1)),
    (('', 2.25), *((c, 1) for c in 'ZXCVBNM'), ('', 1), ('', 1), ('', 1), ('', 2.25)),
    (('', 1.75), *((c, 1) for c in 'ASDFGHJKL'), ('', 1), ('', 1), ('', 1.75)),
    (('', 1.5), *((c, 1) for c in 'QWERTYUIOP'), ('', 1), ('', 1), ('', 1)),
    (('', 1), *((c, 1) for c in '1234567890'), ('', 1), ('', 1), ('', 1.5)),
    (('', 1.5), *((f'F{i}', 1) for i in range(1, 13)), ('', 1)),
)
LEFT = -model.CENTRE - 7.25 * model.PITCH
CAP = model.PITCH - model.GAP


def slab(x0, y0, x1, y1, r, layers):
    """A rounded block from (height, inset) layers. — Claude Opus 5.6"""
    parts = []
    for z, inset in layers:
        a, b = (x1 - x0) / 2. - r, (y1 - y0) / 2. - r
        ring = C([[(-a, -b), (a, -b), (a, b), (-a, b)]]).offset(r - inset, ROUND, circular_segments=20)
        parts += [(x + (x0 + x1) / 2., y + (y0 + y1) / 2., z) for x, y in ring.to_polygons()[0]]
    return M.hull_points(parts)


def on_deck(shape):
    """Lay a flat shape on the sloping deck. — Claude Opus 5.6"""
    return shape.transform(np.array([[1., 0., 0., 0.], [0., 1., 0., 0.], [0., model.SLOPE, 1., model.REAR]]))


def keys():
    """Every cap with its name and footprint, (x0, y0, x1, y1). — Claude Opus 5.6"""
    out = []
    front = -model.DEEP + model.LEDGE
    for row, names in enumerate(ROWS):
        y0 = front + row * model.PITCH
        y1 = y0 + CAP if row < 5 else -model.LEDGE
        at = 0.
        for name, wide in names:
            x0 = LEFT + at * model.PITCH + model.GAP / 2.
            out.append((name, (x0, y0, x0 + wide * model.PITCH - model.GAP, y1)))
            at += wide
        if row == 0:
            half = (CAP - .9) / 2.
            for k, low in ((0, True), (1, True), (1, False), (2, True)):
                x0 = LEFT + (at + k) * model.PITCH + model.GAP / 2.
                out.append(('', (x0, y0 if low else y1 - half, x0 + CAP, y0 + half if low else y1)))
    return out


def case():
    x = model.WIDE / 2.
    body = slab(-x - model.CENTRE, -model.DEEP, x - model.CENTRE, 0., 7.,
                ((0., .9), (.8, 0.), (30., 0.)))
    top = M.hull_points([(a, b, z) for a in (-300., 300.) for b in (-300., 300.) for z in (model.deck(b), 60.)])
    body -= top
    port = slab(model.PORT[0] - 4.6, 0., model.PORT[0] + 4.6, 3.4, 1.5, ((-1., 0.), (7., 0.)))
    return body - port.transform(np.array([[1., 0., 0., 0.], [0., 0., -1., 0.], [0., 1., 0., model.PORT[1] - 1.7]]))


def caps():
    """The two caps beside the mount, then all the others, then the printed names. — Claude Opus 5.6"""
    near, rest, names = [], [], []
    for name, (x0, y0, x1, y1) in keys():
        cap = on_deck(slab(x0, y0, x1, y1, model.CAP_R, ((-.4, 0.), (model.RISE - .35, 0.), (model.RISE, .35))))
        (near if name in ('F6', 'F7') else rest).append(cap)
        if name:
            small = name[0] == 'F' and len(name) > 1
            mark = _letters(name, .42 if small else .62).extrude(.12)
            names.append(on_deck(mark.translate(((x0 + x1) / 2., y0 + 3.2 if small else (y0 + y1) / 2., model.RISE - .02))))
    return [M.batch_boolean(group, mf.OpType.Add) for group in (near, rest, names)]


def lead():
    """A charging lead in the assumed port. Its moulding is the space the clip leaves. — Claude Opus 5.6"""
    x, z = model.PORT
    w, h = model.PLUG
    behind = np.array([[1., 0., 0., x], [0., 0., 1., 0.], [0., -1., 0., z]])
    shape = slab(-w / 2., -h / 2., w / 2., h / 2., 2.6, ((1.2, .5), (1.8, 0.), (19., 0.), (20.5, .8)))
    shape += slab(-4.1, -1.2, 4.1, 1.2, 1.1, ((-6., .1), (2., 0.)))
    # The cable trails away to the left. Local coordinates are right, down and back.
    t = np.linspace(0., 1., 25)
    path = np.c_[-60. * t**2.2, 2.5 * t**2, 20. + 48. * t]
    beads = [M.sphere(1.6, 16).translate(tuple(p)) for p in path]
    shape += M.batch_boolean([M.batch_hull([a, b]) for a, b in zip(beads, beads[1:])], mf.OpType.Add)
    return shape.transform(behind)


def fork_clearance(mount):
    """Sensitivity check, not a measured keyboard. — GPT-6.3 Astra"""
    trials = []
    # F5 through F8 bound all three prongs. Extend the broad lower part of
    # each cap through 1.2 mm of travel, enclosing every intermediate pose.
    for ledge, gap, pitch, radius in ((3., 2.6, 19., 1.8), (2.8, 2.4, 19.1, 1.5),
                                      (2.6, 2.4, 19., 1.5), (2.5, 2.3, 19., 1.5),
                                      (2.4, 2.2, 19., 1.5), (2.3, 2.4, 19., 1.5)):
        width = (pitch - gap) / 2.
        travel = ((-1.6, 0.), (model.RISE - .35, 0.), (model.RISE, .35))
        row = [on_deck(slab(x - width, -16.9, x + width, -ledge, radius, travel))
               for x in pitch * np.array([-1.5, -.5, .5, 1.5])]
        caps = mf.Manifold.batch_boolean(row, mf.OpType.Add)
        for dx in np.linspace(-.3, .3, 7):
            clearance = mount.min_gap(caps.translate((dx, 0., 0.)), 2.)
            assert clearance > .2, (ledge, gap, pitch, dx, clearance)
            trials.append(clearance)
    return dict(configurations=len(trials), minimum_gap_mm=round(min(trials), 3))
