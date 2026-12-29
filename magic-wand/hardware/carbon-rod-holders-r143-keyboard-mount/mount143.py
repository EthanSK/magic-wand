"""R143. Hold the Wand on an Apple keyboard, so both can sit on your lap. mm.

Two printed parts. Nothing here has been printed, fitted or measured on a real
keyboard. Every keyboard number below is an assumption to check first.

Keyboard_Mount   A clip for the rear edge, a split socket and a hook.
Wand_Ball        A sleeve that slides onto the bare tube, with a ball under it.

How it should feel:

* Slide the clip on from behind, over F6 and F7. A long springy tongue grips the
  flat underside. A short lip and three tines rest on the fixed deck. No key
  carries any load, and the charging lead leaves through the opening behind.
* To type, the Wand lies along the back edge with its buttons by the right hand.
  The buttons are the heavy end, so the tail pushes up. The hook holds the tail
  down. That does the holding. The ball is not asked to do it by friction.
* To point, swing the tail out from under the hook. The ball turns freely, so
  your hand carries the Wand and slow aiming should not stick and jump.
* Pull the Wand straight up to use it freehand. The ball stays on the tube.

keyboard_profile.py chooses the side and layout. In R145 the hook opens away from
you, so the XIAO end can leave that way and the keys come towards you.

Clip coordinates: X runs right along the keyboard and is 0 at the gap between F6
and F7. Y runs away from you and is 0 at the keyboard's rear face. Z is up from
its flat underside.

The mount prints on its right-hand side. The tongue, the clip and both jaws then
bend along their printed lines. Everything that starts higher up grows at 45
degrees from what is below it. — Claude Opus 5.6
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
from keyboard_profile import current, original
OUT = current.output
HAND = current.hand
sys.path.insert(0, str(H.parents[1] / '.agents/skills/magic-wand-print-design/scripts'))
from development_mark import variant

AUTHOR, REVISION = current.mark, current.revision
M, C = mf.Manifold, mf.CrossSection
BUILD = 'development'       # 'manufacturer' leaves the credit off both parts

# ---- The keyboard. Published envelope 278.9 x 114.9 x 4.1 to 10.9.
WIDE, DEEP = 278.9, 114.9
FRONT, REAR = 4.1, 10.9     # ASSUMED to be the deck itself. The 10.9 may include the keycaps.
SLOPE = (REAR - FRONT) / DEEP
PITCH, GAP = 19., 2.6       # ASSUMED key spacing, and the gap between caps
LEDGE = 3.0                 # ASSUMED bare deck behind the F keys. Measure this one first.
CAP_R, RISE = 1.8, 1.5      # ASSUMED cap corner radius, and cap height above the deck
CENTRE = 4.75               # the F6 to F7 gap sits this far right of the keyboard's middle
PORT = (-CENTRE, 5.)        # ASSUMED charging port, X and Z, in the middle of the rear face
PLUG = (12.4, 7.)           # ASSUMED moulding on the charging lead

# ---- The clip
HALF = 29.                  # half width. Spreads a sideways push over the rear edge.
WALL, SHY = 3.2, .6         # rear wall, and its clearance to the keyboard
LIP = 2.0 if current.short_fork else 2.3  # depth on the deck, short of the caps
TOP = 14.1                  # upper face of the shelf that carries everything
REACH, LEAF = 48.6, 2.4     # tongue length and thickness
TOUCH = -40.                # where the tongue presses on the underside
BITE = 1.8                  # how far the free tongue sits above that. Its spring takes up
                            # a keyboard up to about 1 mm thinner than assumed.

# ---- The ball joint
BALL = 8.                   # ball radius
NECK = 4.                   # thick enough to take a knock. The socket lets go first.
LIFT = 19.5                 # ball centre to tube centre
CATCH = 28.                 # the jaws close over the ball by this angle above its middle
PRE = .2                    # each free jaw sits this far inside the seated ball
SPRING, RING = 1.5, 9.8     # jaw leg thickness and its inner radius
FACE = 5.                   # half width of a jaw's contact along X
JAW = 7.2                   # half width of a jaw at its tip
PIVOT = np.array([0., 12., TOP + 1. + SPRING + RING])     # ball centre, behind and above the keys

# ---- The hook for the tail
TUBE = 4.                   # the purchased 8 mm tube
HOOK = 4.35                 # inside radius of the hook
STRUT, END = 4.4, -60.      # its thickness, and how far left it reaches
AWAY = current.hook_away    # the mouth faces away from you instead of towards you
# Degrees past the top. The tail dips .5 mm to get out of 28, or 1 mm out of 40.
# On a leaning keyboard the keys want to swing down towards you, which pulls the
# tube at an outward mouth. This lip stops it up to about that lean, before
# counting any friction. — Claude Opus 5.6
BEYOND = 40. if AWAY else 28.
RAIL = PIVOT[2] + LIFT      # tube centre while typing

# ---- An optional rubber band around both jaws, to set how firmly the ball turns
BAND = current.band_ledge
SHELF = np.radians((57.5, 65.5))    # the ledge under the band, on the stiff part of each jaw
PROUD = 1.3                         # how far it stands out

# ---- The sleeve
FREE = 3.92                 # bore radius before fitting. The slit lets it open to the tube.
SLIT = 1.6
LONG = 20.
WAND_Y = -155.              # ball position on the R142 tube, clear of its longest grip

YOUNG, GRIP = 2000., .25    # ASSUMED PETG stiffness (MPa) and friction


def deck(y):
    return REAR + SLOPE * np.asarray(y, float)


def across(shape, x0, x1):
    """Extrude an outline drawn in (Y, Z) along X. — Claude Opus 5.6"""
    return shape.extrude(x1 - x0).transform(np.array([[0., 0., 1., x0], [1., 0., 0., 0.], [0., 1., 0., 0.]]))


def flat(points, z0, z1):
    """Extrude an outline drawn in (X, Y) upwards. — Claude Opus 5.6"""
    shape = C([points])
    if shape.area() < 1e-6:
        shape = C([points[::-1]])
    return shape.extrude(z1 - z0).translate((0., 0., z0))


def corners(solid):
    mesh = solid.to_mesh()
    return np.asarray(mesh.vert_properties)[:, :3].astype(float), np.asarray(mesh.tri_verts)


def remade(points, faces):
    made = M(mf.Mesh(np.array(points, np.float32, order='C'), np.array(faces, np.uint32)))
    assert made.status() == mf.Error.NoError, made.status()
    return made


def tidy(solid, within=.004):
    """The single working piece, on the STL's number grid with no corners sharing a spot. — Claude Opus 5.6"""
    solid = remade(*corners(solid.simplify(within))).simplify(within)
    pieces = [p for p in solid.decompose() if abs(p.volume()) > 1e-3]
    assert len(pieces) == 1, [round(p.volume(), 3) for p in pieces]
    points, _ = corners(pieces[0])
    assert len(np.unique(points.astype(np.float32), axis=0)) == len(points)
    return pieces[0]


def outline(*polygons):
    parts = [C([p]) if C([p]).area() > 1e-6 else C([p[::-1]]) for p in polygons]
    return C.batch_boolean(parts, mf.OpType.Add)


def soften(shape, outer, inner):
    """Round the outside corners, then the inside ones. — Claude Opus 5.6"""
    r = mf.JoinType.Round
    shape = shape.offset(-outer, r, circular_segments=32).offset(outer, r, circular_segments=32)
    return shape.offset(inner, r, circular_segments=32).offset(-inner, r, circular_segments=32)


def strap(stations, bevel=.5):
    """A curved strap from (point, inward normal, thickness, x low, x high) stations.

    Each point is on the outer face. Edges carry a small bevel, for fingers. — Claude Opus 5.6
    """
    rings = []
    for (y, z), (ny, nz), t, a, b in stations:
        c = min(bevel, t / 3., (b - a) / 3.)
        rings.append([(x, y + ny * d, z + nz * d) for x, d in (
            (a + c, 0.), (b - c, 0.), (b, c), (b, t - c), (b - c, t), (a + c, t), (a, t - c), (a, c))])
    return M.batch_boolean([M.hull_points(p + q) for p, q in zip(rings, rings[1:])], mf.OpType.Add)


# The clip's side view: tongue, rear wall and the shelf with its lip. — Claude Opus 5.6
def clip():
    s = -LIP
    tongue = [(SHY + 1., -.4), (-34., -.4), (-36., 0.), (-43., 0.), (-REACH, -2.1), (-REACH, -3.6),
              (-43., -LEAF - .4), (SHY + 1., -LEAF - .4)]
    wall = [(SHY, -LEAF - .4), (SHY + WALL, -LEAF - .4), (SHY + WALL, TOP), (SHY, TOP)]
    shelf = [(s, deck(s)), (SHY + .1, deck(SHY + .1)), (SHY + .1, REAR + .2), (20.75, REAR + .2), (20.75, TOP), (s, TOP)]
    # The gusset behind the wall stiffens the shelf. It ends above the charging plug.
    gusset = [(SHY + WALL - .1, REAR - 1.9), (SHY + WALL + 2.2, REAR + .3), (SHY + WALL - .1, REAR + .3)]
    body = across(soften(outline(tongue, wall, shelf, gusset), .65, .5), -HALF, HALF)

    # Bevel the ends. The right-hand one also hides a squashed first layer.
    for x, d in ((HALF, -1.), (-HALF, 1.)):
        for y0, z0, y1, z1 in ((-60., TOP, 30., TOP), (20.75, 0., 20.75, 30.)):
            cut = np.array([[x, y0, z0], [x + .8 * d, y0, z0], [x, y1, z1], [x + .8 * d, y1, z1]])
            deep = np.array([0., 0., -.8]) if z0 == z1 else np.array([0., -.8, 0.])
            body -= M.hull_points(np.vstack([[x, y0, z0] + deep, [x, y1, z1] + deep, cut]))

    # An opening behind the port, for a charging lead with room to spare. The
    # pointed end is its ceiling during the print.
    low, high = .3, REAR - .8
    # Build the cantilevers in print order. Offset the cut before reflecting
    # the clip so the port stays fixed on the keyboard. — GPT-6.3 Astra
    a, b, mid = HAND * PORT[0] - 8.5, HAND * PORT[0] + 8.5, (low + high) / 2.
    port = C([[(b, low), (b, high), (a, high), (a - (high - low) / 2., mid), (a, low)]])
    port = port if port.area() > 0 else C([[(a, low), (a - (high - low) / 2., mid), (a, high), (b, high), (b, low)]])
    port = port.offset(-1., mf.JoinType.Round, circular_segments=32).offset(1., mf.JoinType.Round, circular_segments=32)
    body -= port.extrude(WALL + 4.).transform(np.array([[1., 0., 0., 0.], [0., 0., -1., SHY + WALL + 3.], [0., 1., 0., 0.]]))

    # Two windows lighten the tongue and leave ribs along the way it bends.
    for right in (25., -3.5):
        y0, y1 = -33., -8.
        house = [(right, y0), (right, y1), (right - 9.5, y1), (right - 22., (y0 + y1) / 2.), (right - 9.5, y0)]
        hole = C([house]) if C([house]).area() > 0 else C([house[::-1]])
        hole = hole.offset(-2., mf.JoinType.Round, circular_segments=32).offset(2., mf.JoinType.Round, circular_segments=32)
        body -= hole.extrude(6.).translate((0., 0., -5.))
    return body


# Three tines around F6 and F7. They lie on the deck between the cap corners and
# show where the clip belongs. They carry little, because no gap is wide enough
# for a strong prong. The right-hand flank slopes, so each one prints unsupported.
# — Claude Opus 5.6
def tines():
    out = []
    for x in (-PITCH, 0., PITCH):
        if current.short_fork:
            # Shorten the lead-in around F6/F7. Hold the printing slope to 1:1
            # and leave the spring and broad seating face intact. — GPT-6.3 Astra
            shape = [(x + 2.36, -LIP + .6), (x - .30, -4.05), (x - .57, -3.91),
                     (x - .57, -3.08), (x - 2.1, -LIP + .6)]
        else:
            shape = [(x + 2.95, -LIP + .6), (x - .5, -5.2), (x - .78, -5.), (x - .78, -3.6), (x - 2.4, -LIP + .6)]
        tine = flat(shape, 9.5, REAR + 2.5)
        below = M.hull_points([(x + dx, y, z) for dx in (-6., 6.) for y, z in
                               ((-9., deck(-9.)), (1., deck(1.)), (-9., 5.), (1., 5.))])
        out.append(tine - below)
    return M.batch_boolean(out, mf.OpType.Add)


TURNS = np.radians(90. + CATCH)          # a jaw runs from the bottom of the ball to here
ROOT = np.arcsin(3. / (RING + SPRING))   # the leg is free above this
LEGS = np.radians((22., 54.))            # window between the two legs of a jaw
PADS = np.radians((57., 90. + CATCH))    # the part that touches the ball
MID = RING + SPRING / 2.


def leg_x(turn):
    """X ranges of a jaw at an angle from its root. It widens towards the root at 45 degrees. — Claude Opus 5.6"""
    right = JAW + MID * (TURNS - turn)
    if not LEGS[0] < turn < LEGS[1]:
        return [(-JAW, right)]
    s, half = MID * (turn - sum(LEGS) / 2.), MID * (LEGS[1] - LEGS[0]) / 2.
    return [(-JAW, -1.9 + abs(s) * half / max(half, 1e-9)), (right - 7.8, right)]


# Two jaws hold the ball from the front and the back. The open sides let the Wand
# tilt along the keyboard, and let each jaw spring apart. — Claude Opus 5.6
def socket():
    y, z = PIVOT[1:]
    parts = [across(outline([(y - 3., TOP - .5), (y + 3., TOP - .5), (y + 3., TOP + 1.6), (y - 3., TOP + 1.6)]), -JAW, HALF)]
    turns = np.unique(np.r_[np.linspace(0., LEGS[0], 9), np.linspace(*LEGS, 13), np.linspace(LEGS[1], TURNS, 23)])
    for side in (-1., 1.):
        def station(t, xs):
            n = np.array([side * np.sin(t), -np.cos(t)])
            return ((y, z) + n * (RING + SPRING), -n, SPRING, *xs)
        for lo, hi, pick in ((0., LEGS[0], 0), (LEGS[0], LEGS[1], 0), (LEGS[0], LEGS[1], 1), (LEGS[1], TURNS, 0)):
            run = [t for t in turns if lo - 1e-9 <= t <= hi + 1e-9]
            inside = [np.clip(t, lo + 1e-6, hi - 1e-6) if lo == LEGS[0] else t for t in run]
            parts.append(strap([station(t, leg_x(i)[pick]) for t, i in zip(run, inside)], .4))
        # The contact follows the ball. Beyond it the face falls away at 45 degrees.
        x = np.linspace(-FACE, FACE, 21)
        r = np.maximum(np.sqrt(BALL**2 - x**2), np.sqrt(BALL**2 - FACE**2) + .06)
        far = FACE + RING + .3 - r[0]
        ring = [(RING + .3, -far), *zip(r, x), (RING + .3, far)]
        ring = C([ring]) if C([ring]).area() > 0 else C([ring[::-1]])
        pad = ring.revolve(144).transform(np.array([[0., 0., 1., 0.], [1., 0., 0., y], [0., 1., 0., z]]))
        a = np.linspace(*PADS, 24)
        sector = [(y, z), *[(y + side * 20. * np.sin(t), z - 20. * np.cos(t)) for t in a]]
        parts.append(pad ^ across(outline(sector), -JAW, 12.))
    if BAND:
        parts += [ledge(side) for side in (-1., 1.)]
    return M.batch_boolean(parts, mf.OpType.Add)


def ledge(side):
    """A rib along the outside of one jaw that stops a rubber band sliding down.

    Ethan wants to adjust the friction. A band squeezes both jaws onto the ball
    just below its middle, so it clears the ball at the open sides. Each extra
    loop makes the joint firmer. The spring legs below stay as they were. The rib
    follows the print upwards and starts with a 45 degree ramp. — Claude Opus 5.6
    """
    y, z = PIVOT[1:]
    low, high = SHELF
    start = leg_x(high)[0][1] - .6      # clear of the jaw's bevelled edge at both angles
    points = []
    # The ramp starts just inside the jaw, so no edge lies exactly on its surface.
    for x, out in ((start, -.1), (start - PROUD - .2, PROUD), (-JAW + .9, PROUD), (-JAW + .5, PROUD - .4)):
        # The upper face is square to the jaw, so the band seats against it.
        for t, r in ((low, RING + .8), (high, RING + .8), (high, RING + SPRING + out), (low + .02, RING + SPRING + out)):
            points.append((x, y + side * r * np.sin(t), z - r * np.cos(t)))
    return M.hull_points(points)


# The hook rises from the shelf like a leaf and curls over the tail. It opens the
# way the tail swings out, so turning the Wand is a sideways swing with no lifting.
# That is towards you in R143. R144 swings the other way but kept this mouth, so
# its Wand has to climb over the top. The tail touches the top while you type.
# — Claude Opus 5.6
def hook():
    y = PIVOT[1] + HOOK
    centre = RAIL + TUBE - HOOK
    path = [((y + STRUT, z), (-1., 0.), STRUT, z - TOP) for z in np.linspace(TOP - 2.5, centre, 15)]
    rise = centre - TOP
    # Five degree steps on the longer curl put a corner exactly where the tube rests.
    for t in np.radians(np.linspace(0., 90. + BEYOND, 27 if AWAY else 25))[1:]:
        thick = STRUT - 1.4 * t / np.radians(90. + BEYOND)
        n = np.array([np.cos(t), np.sin(t)])
        path.append(((PIVOT[1], centre) + n * (HOOK + thick), -n, thick, rise + (HOOK + STRUT / 2.) * t))
    stations = []
    for point, normal, thick, s in path:
        start = -JAW - .8 - max(s, 0.)
        stations.append((point, normal, thick, max(start - 14.5, END), start))
    leaf = strap(stations, .6)
    if AWAY:
        # Ethan wants the keys to swing towards him and the XIAO away. Facing the
        # mouth away from him lets the tube leave in that direction, with the ball
        # still seated. The post then stands over the rear wall, behind the keys.
        # — Claude Opus 5.6
        leaf = leaf.mirror((0., 1., 0.)).translate((0., 2. * PIVOT[1], 0.))
    return leaf


def seated():
    """The mount as it sits on the keyboard with the ball in place. — Claude Opus 5.6"""
    body = clip() + tines() + socket() + hook()
    if HAND < 0:
        body = body.mirror((1., 0., 0.))
    # The credit goes on the underside of the tongue's end, away from every contact and root.
    down = np.array([[1., 0., 0., 0.], [0., -1., 0., 0.], [0., 0., -1., 0.]])
    body = variant(body.transform(down), build=BUILD, label=f'{AUTHOR} {REVISION}',
                   center=(0., 38.2, LEAF + .4), backing_mm=1.8, pitch=1.05, depth=.4).transform(down)
    return tidy(body)


def tongue_lift(y):
    """The free tongue is straight and tilts up from the rear wall, so no face twists. — Claude Opus 5.6"""
    root = SHY + WALL - .65
    return np.clip(root - np.asarray(y, float), 0., None) / (root - TOUCH)


def jaw_bend(count=600):
    """Bend a jaw by a sideways push at its tip. Returns stiffness and a displacement function.

    A curved cantilever, drawn in the YZ plane. Each jaw counts its two legs. The
    pads are much deeper, so they turn without bending. — Claude Opus 5.6
    """
    t = np.linspace(ROOT, TURNS, count)
    at = np.c_[MID * np.sin(t), -MID * np.cos(t)]
    width = np.array([sum(b - a for a, b in leg_x(v)) for v in t])
    inertia = width * SPRING**3 / 12. * np.where(t > PADS[0], 20., 1.)
    lever = at[-1, 1] - at[:, 1]
    turn = lever / (YOUNG * inertia) * MID * (t[1] - t[0])
    tip = (turn * lever).sum()

    def move(p):
        """Displacement at points (outward, up) from the ball centre, per mm at the tip. — Claude Opus 5.6"""
        angle = np.clip(np.arctan2(p[:, 0], -p[:, 1]), 0., np.pi)
        out = np.zeros_like(p)
        for k in range(count):
            on = angle > t[k]
            d = p[on] - at[k]
            out[on] += turn[k] / tip * np.c_[-d[:, 1], d[:, 0]]
        # The tip is above its root. A clockwise rotation pushes it out.
        # Reversed jaw travel found and fixed by GPT-6.3 Astra.
        return -out
    stress = (lever * (SPRING / 2.) / inertia).max() / tip
    return 1. / tip, stress, move


STIFF, STRESS, MOVE = jaw_bend()
SPREAD = PRE + BALL * (1. - np.cos(np.radians(CATCH)))      # jaw travel while the ball passes


def flex(points, tongue=0., jaws=0.):
    """Move seated points: tongue up and jaws apart, both in mm. — Claude Opus 5.6"""
    p = np.array(points, float)
    low = p[:, 2] < .5
    out = p.copy()
    out[low, 2] += tongue * tongue_lift(p[low, 1])
    local = p[:, 1:] - PIVOT[1:]
    # The band ledges ride on the jaws, so they move with them.
    edge = RING + SPRING + (PROUD if BAND else 0.) + .05
    ring = (HAND * p[:, 0] > -JAW - .05) & (p[:, 2] > TOP + .9) & (np.hypot(*local.T) < edge)
    side = np.where(local[ring, 0] < 0., -1., 1.)
    shift = MOVE(np.c_[local[ring, 0] * side, local[ring, 1]]) * jaws
    out[ring, 1] += shift[:, 0] * side
    out[ring, 2] += shift[:, 1]
    return out


# The ball goes under the tube, so the buttons stay on top. A 45 degree foot lets
# it print standing on the ball, with no support on the surface the jaws touch.
# The slit springs open as the tube slides through. Its roof is pointed, so the
# bore stays round where it grips. — Claude Opus 5.6
def wand_ball():
    foot = BALL * np.sqrt(.5)
    # Ball, neck and the flare below the sleeve share one outline.
    up = np.degrees(np.arcsin(NECK / BALL))
    arc = np.radians(np.linspace(-45., 90. - up, 38))
    half = 6.8
    profile = [(0., -foot), (foot - .3, -foot), *[(BALL * np.cos(a), BALL * np.sin(a)) for a in arc[1:]],
               (NECK, 9.6), (NECK + 7.4, 17.), (0., 17.)]
    post = C([profile]).revolve(120)
    flare = M.cube((2. * half, LONG, 60.), True)
    post ^= flare + M.cylinder(24., 12., 12., 64).translate((0., 0., -15.2))
    # A squared sleeve gives fingers something to turn, and room for the credit.
    side = soften(outline([(-half, 9.), (-half, LIFT + 6.9), (half, LIFT + 6.9), (half, 9.)]), 1.6, .1)
    sleeve = side.extrude(LONG).transform(np.array([[1., 0., 0., 0.], [0., 0., -1., LONG / 2.], [0., 1., 0., 0.]]))
    # Its underside opens out from the neck at 45 degrees on all four sides.
    seed = NECK * np.sqrt(.5)
    rise = M.hull_points([(x * r, y * r, z) for x in (-1., 1.) for y in (-1., 1.) for r, z in ((seed, 9.6), (seed + 30., 39.6))])
    body = post + (sleeve ^ rise)

    c, s = FREE * np.sqrt(.5), SLIT / 2.
    peak = 2. * c - s
    bore = C.circle(FREE, 96) + outline([(-c, c), (-s, peak), (-s, 12.), (s, 12.), (s, peak), (c, c)])
    turn = np.array([[1., 0., 0., 0.], [0., 0., -1., 30.], [0., 1., 0., LIFT]])
    body -= bore.extrude(60.).transform(turn)
    for end in (-1., 1.):
        lead = M.cylinder(1.2, FREE + 1., FREE - .2, 96).rotate((90. * end, 0., 0.)).translate((0., end * (LONG / 2. + .02), LIFT))
        body -= lead
    for x, label, pitch in ((-1., original.mark, .68), (1., original.revision, .8)):
        # Turn each cheek to face up, mark it, and turn it back.
        face = np.array([[0., x, 0., 0.], [0., 0., 1., 0.], [x, 0., 0., 0.]])
        back = np.linalg.inv(np.vstack([face, [0., 0., 0., 1.]]))[:3]
        body = variant(body.transform(face), build=BUILD, label=label, center=(0., LIFT + 1.4, half),
                       backing_mm=1.6, pitch=pitch, depth=.4).transform(back)
    return tidy(body, .006)


# Print poses. The mount stands on its right-hand side. — Claude Opus 5.6
# Roll onto the handle side. This keeps the hook above the shelf and the
# port roof self-supporting. Reverse both axes to preserve winding.
PRINT_MOUNT = np.array([[0., HAND, 0., 0.], [0., 0., -1., 0.], [-HAND, 0., 0., HALF]])
PRINT_BALL = np.array([[1., 0., 0., 0.], [0., 1., 0., 0.], [0., 0., 1., BALL * np.sqrt(.5)]])


def on_layers(solid, pose):
    """Settle the height on whole 0.2 mm layers by trimming the far end. — Claude Opus 5.6"""
    up = solid.transform(pose)
    top = np.floor(up.bounding_box()[5] / .2 + 1e-4) * .2
    trimmed = up.trim_by_plane((0., 0., -1.), -float(top))
    back = np.linalg.inv(np.vstack([pose, [0., 0., 0., 1.]]))[:3]
    return tidy(trimmed.transform(back))


def save(path, points, faces):
    """Write, read back, and only keep one closed solid. — Claude Opus 5.6"""
    draft = path.with_name('draft-' + path.name)
    trimesh.Trimesh(points, faces, process=False).export(draft)
    try:
        back = trimesh.load_mesh(draft)
        assert back.is_watertight and back.is_winding_consistent and back.body_count == 1, path.name
        solid = remade(back.vertices, back.faces)
        assert len(solid.decompose()) == 1, path.name
        draft.replace(path)
    finally:
        draft.unlink(missing_ok=True)
    return dict(file=path.name, sha256=sha256(path.read_bytes()).hexdigest(), triangles=len(faces),
                volume_mm3=round(solid.volume(), 1), size_mm=np.round(np.ptp(points, axis=0), 2).tolist())


def snap():
    """Estimated push to seat or free the ball, from the jaw stiffness alone. — Claude Opus 5.6"""
    a = np.radians(CATCH)
    lift = np.linspace(0., BALL * np.sin(a) * .999, 200)
    psi = np.arcsin(np.sin(a) - lift / BALL)
    push = STIFF * (PRE + BALL * (np.cos(psi) - np.cos(a)))
    return float((2. * push * (np.tan(psi) + GRIP) / (1. - GRIP * np.tan(psi))).max())


def estimates():
    """Order-of-magnitude numbers for a first trial. None of them is a test result. — Claude Opus 5.6"""
    width = 2. * HALF - 25.                 # ribs left beside the tongue windows, roughly
    length = -1. - TOUCH
    inertia = width * LEAF**3 / 12.
    grip = 3. * YOUNG * inertia * BITE / length**3
    lever = -WAND_Y                         # ball to the buttons
    hold = .040 * 9.81 * lever              # 40 g, taken as if all of it were at the buttons
    arm = -(END + 5.)
    more = {}
    if AWAY:
        # Weight pushes the tube along the lean and into the curl. The lip still
        # faces it until the lean reaches the wrap. This assumes the key side is
        # the heavy one and leaves out friction.
        more['hook_holds_to_lean_deg'] = BEYOND
    if BAND:
        # Two strands pull on each jaw, for every newton of band tension.
        more['band_adds_N_mm_per_N'] = round(2. * 2. * GRIP * BALL, 1)
    return dict(tongue_grip_N=round(grip, 1), tongue_stress_MPa=round(3. * YOUNG * BITE * LEAF / (2. * length**2), 1),
                jaw_stiffness_N_per_mm=round(STIFF, 1), jaw_peak_stress_MPa=round(STRESS * SPREAD, 1),
                ball_push_or_pull_N=round(snap(), 1), ball_friction_N_mm=round(2. * STIFF * PRE * GRIP * BALL, 1),
                wand_overhang_N_mm=round(hold, 1), hook_load_N=round(hold / arm, 2), **more)


def export():
    OUT.mkdir(exist_ok=True)
    fitted = on_layers(seated(), PRINT_MOUNT)
    points, faces = corners(fitted)
    free = flex(points, BITE, -PRE)
    remade(free, faces)
    ball = on_layers(wand_ball(), PRINT_BALL)
    spot, sides = corners(ball)

    def stand(p, pose):
        return p @ pose[:, :3].T + pose[:, 3]
    parts = dict(
        Keyboard_Mount=dict(printed=save(OUT / 'Keyboard_Mount-print.stl', stand(free, PRINT_MOUNT), faces),
                            assembly=save(OUT / 'Keyboard_Mount-assembly.stl', free, faces),
                            clip_to_print=np.round(PRINT_MOUNT, 6).tolist()),
        Wand_Ball=dict(printed=save(OUT / 'Wand_Ball-print.stl', stand(spot, PRINT_BALL), sides),
                       assembly=save(OUT / 'Wand_Ball-assembly.stl', spot, sides),
                       ball_to_print=np.round(PRINT_BALL, 6).tolist()))
    return parts, points, free, faces


if __name__ == '__main__':
    parts, *_ = export()
    print(json.dumps({k: {n: v for n, v in p.items() if n in ('printed',)} for k, p in parts.items()}, indent=1))
    print(json.dumps(estimates()), 'spread', round(SPREAD, 3), 'pivot', PIVOT, 'tube height', RAIL)
