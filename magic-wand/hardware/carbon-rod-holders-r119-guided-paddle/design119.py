"""R119: control the paddle's lateral travel while it is closed. Units mm."""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
H = HERE.parent
sys.path.insert(0, str(H / 'carbon-rod-holders-r118-oval-contact'))
import design118 as prior
from design118 import M, Scene, solid, r108, r110, derive, sha, read, register_assembly
GUIDE = prior.NEW
NEW = OUT / 'assembly-guide.json'
PADDLE = OUT / prior.FILES['cap']
LABEL = 'R119 · Guided touch paddle'
NAMES = ['Touch_Paddle']
GAP = .54


def axes(switch):
    """Use the long faces of the installed mouse switch, which sits diagonally."""
    section, = switch.slice(16.6).to_polygons()
    hull = switch.project().hull()
    pts, = hull.to_polygons()
    edges = np.roll(pts, -1, axis=0) - pts
    length = np.linalg.norm(edges, axis=1)
    y = edges[np.argmax(length)] / length.max()
    if y[1] < 0:
        y = -y
    basis = np.column_stack(([y[1],-y[0]],y))
    xy = section @ basis
    lo, hi = xy.min(axis=0), xy.max(axis=0)
    assert np.allclose(hi-lo, [5.8,12.8], atol=.002), hi-lo
    centre = basis @ ((lo+hi)/2)
    return basis, centre, float((hi-lo)[0]/2)


def lands(switch):
    # "The thing going around the mouse switch rectangle": limit left/right
    # wander on just the straight sides. Leave both ends open for the pivot.
    # The short faces can't reach either OP1 plug. The flared entrance and
    # round ends release as the paddle opens. Keep the button island untouched.
    basis, centre, half = axes(switch)
    def strip(z, inset):
        inner, outer = half+GAP+inset, half+prior.design115.BAY+.47
        pins = [M.cylinder(.04,.38,.38,32).translate((x,y,z))
                for x in (inner+.38,outer-.38) for y in (-2.95,2.55)]
        return M.batch_hull(pins)
    positive = M.batch_hull([strip(15.32,.52),strip(15.93,0),strip(18.89,0)])
    mirror = positive.mirror((1,0,0))
    transform = np.c_[np.eye(3),[centre[0],centre[1],0.]]
    transform[:2,:2] = basis
    return (positive+mirror).transform(transform)


def build():
    OUT.mkdir(exist_ok=True)
    sc = Scene(GUIDE, 'pin_hinge')
    old = sc.at('cap')
    add = lands(sc.at('switch'))
    print('Joint volumes', [(old ^ obj).volume() for obj in add.decompose()], flush=True)
    new = solid(old + add)
    assert len(new.decompose()) == 1
    r110.tight('cap',new)
    r108.save(PADDLE,new)
    doc = derive(GUIDE, OUT, 'R119', {'cap':PADDLE}, {'keys':NAMES})
    status = doc['modules']['pin_hinge']['status']
    for name,view in doc['modules'].items():
        if name!='xiao' and view.get('status') == status:
            view['status'] = LABEL
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    proof = dict(guide=sha(NEW),paddle=sha(PADDLE),previous_mm3=old.volume(),
                 volume_mm3=new.volume(),added_mm3=new.volume()-old.volume(),
                 physical_fit_verified=False)
    print(proof,flush=True)
    (OUT/'design119.json').write_text(json.dumps(proof,indent=2)+'\n')


if __name__ == '__main__':
    build()
