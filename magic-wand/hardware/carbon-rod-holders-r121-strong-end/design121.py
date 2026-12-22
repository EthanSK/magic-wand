"""R121: the side rails carried on into the filled touch end. Units mm.

One part, the touch paddle.  It is R120's with plastic added, nothing removed.

R120 broke while it was being taken off the plate, where the filled rectangle
at the touch end meets the two side rails.  The rails are 4 mm deep and the
rectangle has a 4 mm deep frame under its middle, but the two never met.  For
1.25 mm at the join only two strips of skin were left, 2 mm wide and 1.6 deep.
It dates from R115, which cleared the old runners away from under this end and
cut a little too far back.  The rectangle is also most of what sticks to the
plate, so freeing the part put nearly the whole pull through those two strips.

1. The rails now run on at their full depth, past the gap and along both edges
   of the rectangle, and then taper away.  No sudden step for a crack to use.
2. A web on each side ties the rail to the frame round the mouse switch, so the
   load goes into the deep part of the rectangle and not only its skin.
3. The two inside corners, square before, are rounded.

The press oval, both close guides, the hinge, the slide's openings, the board's
seat and the open lower corners are R120's own surfaces.  The oval is not made
longer.  At the model's maximum free height it meets the button. Extra
length could keep the switch pressed.

The section checks describe the shape. They do not measure breaking force.

— Claude Opus 5.6
"""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
H = HERE.parent
sys.path.insert(0, str(H / 'carbon-rod-holders-r120-close-guide'))
import design120 as prior
from design120 import M, Scene, solid, r108, r110, derive, sha, read, register_assembly, axes, box, design115, post

GUIDE = prior.NEW
NEW = OUT / 'assembly-guide.json'
PADDLE = OUT / prior.PADDLE.name
LABEL = 'R121 · Stronger touch end'
NAMES = prior.NAMES

FULL_TO = 4.60                  # the rail keeps its full depth to here, where the switch frame meets it on the right
FADE_TO = -.60                  # and has tapered into the underside of the rectangle by here
CORNER = 3.20                   # radius of the inside corners
WEB = 1.30                      # thickness of the left web; the right one is a solid triangle
LAP = .35                       # how far each addition runs into plastic that is already there


def measure(old):
    """Where R120's own rail and rectangle end.  Read off the mesh, so the additions land flush on them."""
    rail = (old ^ box((8.0, 11.0, 13.0), (11.0, 13.0, 20.0))).bounding_box()
    skin = (old ^ box((-7.5, 5.0, 13.0), (-5.0, 12.0, 20.0))).bounding_box()      # clear of the switch frame and the R117 ramps
    ends = (old ^ box((8.8, 8.4, 13.0), (10.4, 13.0, 17.4))).bounding_box()
    found = dict(inner=rail[0], outer=rail[3], under=rail[2], top=rail[5], edge=skin[4], skin_under=skin[2], rail_from=ends[1])
    assert abs(found['skin_under'] - 17.70) < .01 and abs(found['under'] - 15.30) < .01 and abs(found['top'] - 19.30) < .01, found
    return found


def upright(points, low, high):
    """A plan outline, anticlockwise, stood up between two heights."""
    return prior.design117.mf.CrossSection([points]).extrude(high - low).translate((0, 0, low))


def additions(old):
    at = measure(old)
    # Seen from the side.  Full depth past the gap, then an easy S into the
    # skin, so the stiffness fades out where the frame has taken over.
    fade = [(FULL_TO + (FADE_TO - FULL_TO) * t, at['under'] + (at['skin_under'] + .06 - at['under']) * t * t * (3. - 2. * t)) for t in np.linspace(0., 1., 25)]
    side = [(at['rail_from'] + LAP, at['under']), (at['rail_from'] + LAP, at['skin_under'] + LAP), (FADE_TO, at['skin_under'] + LAP)] + fade[::-1]
    # The outline is drawn along Y and Z, then laid out across X.
    rail = prior.design117.mf.CrossSection([side]).extrude(at['outer'] - at['inner']).transform([[0, 0, 1, at['inner']], [1, 0, 0, 0], [0, 1, 0, 0]])

    # A round inside corner through the full height of the rail.  It starts on
    # the plate like the rest of the face, so it needs no support.  It stays in
    # the corner, clear of anything under the middle of the touch board.
    base, wall = at['edge'], at['inner']
    arc = [(wall - CORNER + CORNER * np.cos(a), base + CORNER - CORNER * np.sin(a)) for a in np.linspace(0., np.pi / 2, 33)]
    corner = upright(([(wall - CORNER, base - LAP), (wall + LAP, base - LAP), (wall + LAP, base + CORNER)] + arc), at['under'], at['top'])
    parts = [rail, rail.mirror((1, 0, 0)), corner, corner.mirror((1, 0, 0))]

    # The switch frame sits at 20 degrees.  On the right it nearly touches the
    # rail, and a small triangle closes the notch.  On the left it is 6 mm
    # away, and a straight web along the rectangle's edge reaches it.  Both
    # stop inside the frame's wall, short of the room round the switch.
    high = at['skin_under'] + LAP
    parts.append(upright([(4.90, 6.62), (wall + LAP, 4.72), (wall + LAP, base - .05), (4.90, base - .05)], at['under'], high))
    parts.append(upright([(-wall - LAP, base - .05 - WEB), (-1.75, base - .05 - WEB), (-1.75, base - .05), (-wall - LAP, base - .05)], at['under'], high))
    return M.batch_boolean(parts, prior.design117.mf.OpType.Add)


def paddle(old, switch):
    # The room round the mouse switch stays exactly as it was.
    room = switch.project().offset(design115.BAY, design115.ROUND, 2., 64).extrude(prior.ROOF - .02)
    extra = additions(old)
    assert (extra ^ room).volume() < 1e-6, (extra ^ room).bounding_box()
    return solid(old + extra)


def build():
    OUT.mkdir(exist_ok=True)
    sc = Scene(GUIDE, 'pin_hinge')
    old = sc.at('cap')
    print({k: round(float(v), 4) for k, v in measure(old).items()}, flush=True)
    new = paddle(old, sc.at('switch'))
    pieces = new.decompose()
    assert len(pieces) == 1, [(p.volume(), p.bounding_box()) for p in pieces]
    assert np.allclose(new.bounding_box(), old.bounding_box(), atol=.002), (new.bounding_box(), old.bounding_box())
    assert (old - new).volume() < .01, (old - new).volume()
    r110.tight('cap', new)
    r108.save(PADDLE, new)
    doc = derive(GUIDE, OUT, 'R121', {'cap': PADDLE}, {'keys': NAMES})
    status = doc['modules']['pin_hinge']['status']
    for name, view in doc['modules'].items():
        if name != 'xiao' and view.get('status') == status:
            view['status'] = LABEL
    NEW.write_text(json.dumps(doc, separators=(',', ':'), allow_nan=False) + '\n')
    proof = dict(guide=sha(NEW), paddle=sha(PADDLE), previous_paddle=sha(prior.PADDLE), previous_mm3=old.volume(), volume_mm3=new.volume(), added_mm3=new.volume() - old.volume(),
                 removed_mm3=(old - new).volume(), rail_full_depth_to_y=FULL_TO, rail_fades_out_at_y=FADE_TO, inside_corner_radius_mm=CORNER, physical_fit_verified=False)
    print(proof, flush=True)
    (OUT / 'design121.json').write_text(json.dumps(proof, indent=2) + '\n')


if __name__ == '__main__':
    build()
