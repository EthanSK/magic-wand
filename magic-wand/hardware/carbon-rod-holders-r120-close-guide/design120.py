"""R120: the long oval back under the touch paddle, and guides that stay on the switch. Units mm.

One part, the touch paddle.  Everything it fits to is R119's.

1. The press face.  Up to R103 the paddle pressed the mouse switch with a long
   oval running the same way as the switch, about 4 by 8 mm.  R104 cut it down
   to a narrow nose lying across the switch, and R117 and R118 kept it that way
   round.  The long oval is back, turned as it was and covering the whole
   button, so no printed edge ever lies on the button's top.  Two things differ
   from the old one.  It dipped 0.09 towards the hinge, which left 0.02 over the
   fixed case at a full press with today's hinge; now it rises slightly instead.
   And its front end is rounded up, because that end travels furthest.
2. The guides.  R119's stood 0.54 off the switch and were only that close over
   the top 1.6 mm of it.  A thumb that sticks lifts the click end by 3 to 4 mm
   before the slide catches it, so they let go just when they were needed.
   These stand 0.16 off and reach 2.5 mm lower, so they are still beside the
   switch at the top of that lift.

The slide's openings, hinge, board seat and touch height are not changed: more
hold is taken from depth, never by pulling the paddle down onto the button.

Not sliced, printed or fitted.  The fitted switch was never measured; 5.8 by
12.8 is its nominal size.

— Claude Opus 5.6
"""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
H = HERE.parent
sys.path.insert(0, str(H / 'carbon-rod-holders-r119-guided-paddle'))
import design119 as prior
from design119 import M, Scene, solid, r108, r110, derive, sha, read, register_assembly, axes
from design118 import box, design115, old as design117

post = design117.post
GUIDE = prior.NEW
NEW = OUT / 'assembly-guide.json'
PADDLE = OUT / prior.PADDLE.name
LABEL = 'R120 · Long oval and close guides'
NAMES = ['Touch_Paddle']

# ---------------------------------------------------------------- guides, in the switch's own frame
GAP = .16                       # each side, at the middle of each guide
CROWN = .08                     # the guide's ends stand this much further off, so a switch sitting slightly turned cannot wedge
ARC = .11                       # extra room low on the right guide only: see lands()
ENTRY = (12.85, 13.50, .55)     # lowest point, where the close face starts, and how wide the entry flares
CLOSE_TO = 17.40                # just under the top of the switch case with the paddle at rest
ENDS = (-2.95, -.20, 2.55)      # along the switch: both ends of the case stay open, as R119
PIN = .38

# ---------------------------------------------------------------- press oval, in the OP1 board's frame
DATUM = 18.35                   # the button's free height: the oval just meets it, no preload
ROOF = 18.90
# How far the oval has curved away from DATUM, its half width across the
# switch, and its front and rear ends along it.  The button is 2.90 by 1.20
# about zero.  Everything down to 0.05 prints as one flat layer.
OVAL = ((0., .50, -.12, .30), (.0125, 1.25, -.59, 2.70), (.025, 1.55, -.86, 3.90), (.05, 1.82, -1.25, 5.10), (.09, 1.96, -1.52, 5.45), (.15, 2.08, -1.76, 5.70))
FOOT = (18.96, 2.50, -2.20, 6.15)


def lands(switch, *, gap=GAP):
    """The two guides.  Hug the long sides of the mouse switch, almost
    touching, and still be there when a sticky thumb lifts the paddle."""
    basis, centre, half = axes(switch)
    near, far = half + gap, half + design115.BAY + .47      # far lies inside the hood's outer wall
    pin = lambda x, y, z: M.cylinder(.04, PIN, PIN, 32).translate((x, y, z))

    def guide(arc):
        inner = [(ENTRY[0], ENTRY[2]), (ENTRY[1], arc), (CLOSE_TO, 0.), (18.89, 0.)]
        outer = [(ENTRY[0], 4.56), (ENTRY[1], 4.84), (15.30, far), (18.89, far)]
        pins = [pin(near + inset + bow + PIN, y, z) for z, inset in inner for y, bow in zip(ENDS, (CROWN, 0., CROWN))]
        pins += [pin(x - PIN, y, z) for z, x in outer for y in ENDS]
        return M.batch_hull(pins)
    # The switch sits at 20 degrees to the paddle.  As the paddle lifts it also
    # swings back a little, and seen along the switch that is a drift to the
    # left, up to 0.1 by the time the lower part of the guide is all that is
    # left beside the case.  Give the right guide that much there, so the gap
    # stays the same on the way up instead of closing.
    transform = np.c_[np.eye(3), [centre[0], centre[1], 0.]]
    transform[:2, :2] = basis
    return (guide(ARC) + guide(0.).mirror((1, 0, 0))).transform(transform)


def outline(half, front, rear):
    """A long oval: fully round towards the hinge, blunter at the button so its corners stay covered."""
    points = []
    for end, corner, turn in ((rear, half * .98, 1.), (front, min(half * .66, (rear - front) * .45), -1.)):
        corner = min(corner, (rear - front) * .5)
        for a in np.linspace(0., np.pi, 41):
            side = half - corner
            points.append((np.cos(a) * corner * turn + side * np.sign(np.round(np.cos(a), 9)) * turn, end + turn * corner * (np.sin(a) - 1.)))
    return points


def oval():
    """The press face.  Curved so that it rolls on the button as the paddle
    tips, and kept off the fixed case around the button at a full press."""
    levels = [(DATUM + rise, half, front, rear) for rise, half, front, rear in OVAL] + [FOOT]
    cloud = np.array([(x, y, z) for z, *size in levels for x, y in outline(*size)])
    return post.b.to_world(M.hull_points(cloud))


def paddle(source, switch, *, gap=GAP):
    # Start from the paddle as it was before R119's guides, take the crosswise
    # nose off back to the flat roof, then add the oval and the new guides.
    nose = box((-2.90, -6.30, 17.90), (3.70, -1.30, ROOF))
    return solid(source - nose + oval() + lands(switch,gap=gap))


def build():
    OUT.mkdir(exist_ok=True)
    sc = Scene(GUIDE, 'pin_hinge')
    before = sc.at('cap')
    source = Scene(prior.GUIDE, 'pin_hinge').at('cap')
    new = paddle(source, sc.at('switch'))
    pieces = new.decompose()
    assert len(pieces) == 1, [(p.volume(), p.bounding_box()) for p in pieces]
    assert np.allclose(new.bounding_box(), before.bounding_box(), atol=.002), (new.bounding_box(), before.bounding_box())
    r110.tight('cap', new)
    r108.save(PADDLE, new)
    doc = derive(GUIDE, OUT, 'R120', {'cap': PADDLE}, {'keys': NAMES})
    status = doc['modules']['pin_hinge']['status']
    for name, view in doc['modules'].items():
        if name != 'xiao' and view.get('status') == status:
            view['status'] = LABEL
    NEW.write_text(json.dumps(doc, separators=(',', ':'), allow_nan=False) + '\n')
    proof = dict(guide=sha(NEW), paddle=sha(PADDLE), previous_mm3=before.volume(), volume_mm3=new.volume(), added_mm3=new.volume() - before.volume(),
                 guides=dict(gap_each_side_mm=GAP, ends_further_off_mm=CROWN, extra_low_on_the_right_mm=ARC, lowest_z=ENTRY[0], close_face_z=[ENTRY[1], CLOSE_TO], r119_gap_mm=prior.GAP),
                 oval=dict(datum_z=DATUM, printed_contact_layer_mm=[round(2 * OVAL[3][1], 2), round(OVAL[3][3] - OVAL[3][2], 2)], long_axis='along the switch, as up to R103'),
                 physical_fit_verified=False)
    print(proof, flush=True)
    (OUT / 'design120.json').write_text(json.dumps(proof, indent=2) + '\n')


if __name__ == '__main__':
    build()
