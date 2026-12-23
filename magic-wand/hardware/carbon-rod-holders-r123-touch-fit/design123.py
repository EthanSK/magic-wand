"""R123. Keep the fitted click surfaces and trim play in two separate joints."""
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design122 import NEW as GUIDE
from design121 import Scene, box, M, r108, r110, read, sha, derive
from design121 import solid, design115
import numpy as np

OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
LABEL = 'R123 · Touch board fit'
NAMES = ['Touch_Paddle','DFR_Post_Bar']
PADDLE, BAR = [OUT/(name+'-assembly.stl') for name in NAMES]
CHANGES = {'cap':PADDLE, 'post_bar':BAR}

# Sill, locating pads and cross section from the Opus proposal. Use a
# little more seat clearance for fitting by hand, and keep the fitted clips.
from design111 import both, BAR_UNDER, BAR_Z, BOARD_Z, HOLE, LAYER, LEAD, POST_Y, SEAT

mf = design115.mf
CX, CY = HOLE
SILL_RISE = .20            # one printed layer; two would return to the window that pressed on the switch
SEAT_NOW = .09             # room each side of the post bar in the paddle (was .12)
SNUG = 1.45    # printed corners of the posts lie on this radius (was 1.40)
HALF = 1.15                # half width of each post along the bar (was 1.05)


def sill_top(pad):
    return (pad ^ box((8.85, 28.4, 8.), (9.85, 30.4, 12.))).bounding_box()[5]


def shorter_windows(pad):
    """Catch a lifted paddle sooner. Pressing carries the sill away from the
    bar, so this side of the window can close without touching the click."""
    top = sill_top(pad)
    assert abs(top - 10.50) < .01, top
    one = mf.CrossSection.square((2.75, 3.80)).translate((8.0, 27.6))
    plan = pad.slice(top - .05) ^ (one + one.mirror((1., 0.)))
    return pad + r110.on_grid(plan.extrude(SILL_RISE + .05).translate((0, 0, top - .05)))


def closer_seat(pad):
    """Bring the four pads beside the post bar nearer to it. Each pad is copied
    and moved, so it keeps the slope that guides the bar in."""
    for face, way in ((CY + POST_Y[0] - SEAT, 1.), (CY + POST_Y[1] + SEAT, -1.)):
        lo, hi = sorted((face - way * .45, face + way * .02))
        lump = pad ^ both((5.25, lo, 16.55), (6.40, hi, BAR_Z[1]))
        found = lump.bounding_box()[4 if way > 0 else 1]
        assert len(lump.decompose()) == 2 and abs(found - face) < .01, (found, face)
        pad = pad + r110.on_grid(lump.translate((0, way * (SEAT - SEAT_NOW), 0)))
    return pad


def shank_plan(radius):
    """The bar prints lying on its rear face. Draw the section half a layer
    shallow so the printed step corners land on the radius; ease the bed layer."""
    first = POST_Y[1] - LAYER
    reach = lambda y: float(np.sqrt(radius ** 2 - (abs(y) + LAYER / 2) ** 2))
    bed = float(np.sqrt((radius - .06) ** 2 - POST_Y[1] ** 2))
    side = []
    for y in np.linspace(POST_Y[0], POST_Y[1], 121):
        wide = reach(y) if y <= first else reach(first) + (bed - reach(first)) * min((y - first) / (LAYER / 2), 1.)
        side.append((min(HALF, wide), float(y)))
    return mf.CrossSection([side + [(-x, y) for x, y in side[::-1]]])


def closer_bar(old, radius):
    """Thicker only where the posts pass the paddle and the board. They keep
    their depth and still narrow to the same neck, so the clips slide on."""
    lift = lambda s, a, b: s.extrude(b - a).translate((0, 0, a))
    plan, top = shank_plan(radius), BOARD_Z[1]
    cell = mf.CrossSection.square((5., 5.)).translate((CX - 2.5, CY - 2.5))
    neck = (old.slice(22.) ^ cell).translate((-CX, -CY))
    shank = lift(plan, BAR_Z[1] - .5, top - LEAD)
    shank += M.batch_hull([lift(plan, top - LEAD - .01, top - LEAD), lift(neck, top - .01, top)])
    tip = old ^ box((8.30, CY - 2., BAR_Z[0] - .1), (9.40, CY + 2., BAR_Z[1]))
    extra = shank.translate((CX, CY, 0)) + tip.translate((SEAT - SEAT_NOW, 0, 0))
    made = solid(old + r110.on_grid(extra + extra.mirror((1, 0, 0))))
    return made


def make_paddle(old):
    made = solid(closer_seat(shorter_windows(old)))
    assert abs(BAR_UNDER - sill_top(made) - .62) < .01
    return made


def make_posts(old):
    return closer_bar(old, SNUG)


def build():
    OUT.mkdir(exist_ok=True)
    scene = Scene(GUIDE,'pin_hinge')
    stats = {}
    for key, path in CHANGES.items():
        old = scene.at(key)
        new = make_paddle(old) if key=='cap' else make_posts(old)
        assert len(new.decompose())==1
        r110.tight(key,new)
        r108.save(path,new)
        stats[key] = dict(sha256=sha(path),prior_mm3=old.volume(),current_mm3=new.volume(),
                          removed_mm3=(old-new).volume(),added_mm3=(new-old).volume())
    doc = derive(GUIDE,OUT,'R123',CHANGES,{'keys':NAMES})
    for mod in doc['modules'].values():
        if mod.get('status') == read(GUIDE)['modules']['pin_hinge']['status']:
            mod['status'] = LABEL
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    report = dict(guide=sha(NEW),parts=stats,physical_fit_verified=False)
    print(report,flush=True)
    (OUT/'design123.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__ == '__main__':
    build()
