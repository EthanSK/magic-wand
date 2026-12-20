"""R115. Access from below, clear key travel above. All distances in mm."""
from pathlib import Path
import sys
import json
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
sys.path.insert(0, str(HERE.parent/'carbon-rod-holders-r114-rail-rest'))
from design114 import OUT as PRIOR, M, mf, box, solid, r108, r110, derive, sha, read, guard
from design113 import PRIOR as DECK, route
from design112 import slab, round_box, ROUND, Scene
from design111 import BAY, BAY_TOP, WINDOW_TOP, both

GUIDE = PRIOR/'assembly-guide.json'
LABEL = 'R115 · Open key access and clear key travel'
WALL_UNDER = 15.30
WALL_WIDTH = 1.06
SILL_DROP, HEADROOM = .40, .20


def arm():
    # Underside view with the hinge up. "Up then left" means +Y then +X.
    # First roll over the end of the cell within the existing finger hub.
    # Keep the elbow high, leaving the approach above the three holes open.
    paths = [
        [(-20.4,10.2,.88),(-19.1,10.2,.88),(-19.,10.25,-1.12),(-18.75,11.40,-1.12)],
        [(-18.75,11.40,-1.12),(-17.68,16.32,-1.12),(-14.0,17.24,-1.12),(-8.6,17.90,-1.12)],
    ]
    t = np.linspace(0,1,19)[:,None]
    bezier = np.hstack(((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3))
    ball = M.sphere(1.,32)
    nodes = [ball.scale((1.32,)*3).translate(p)
             for p in np.vstack((bezier@paths[0], (bezier@paths[1])[1:]))]
    # Turn down *between* the rod clip and battery, not into either rail.
    # Widen in Y as the section narrows in X. Blend onto the deck after
    # clearing the back of the pouch, leaving the rail free to flex.
    for x,y,z,rx,ry,rz in [
        (-7.35,18.02,-1.10,1.17,1.37,1.29),
        (-6.57,18.07,-.86,1.00,1.43,1.18),
        (-6.14,18.10,-.24,.91,1.48,.95),
        (-6.10,18.10,.67,.90,1.48,.90),
        (-6.10,18.10,4.65,.90,1.48,.90),
        (-6.13,18.10,5.65,.94,1.49,.88),
        (-6.42,18.10,6.82,1.20,1.54,.85),
        (-6.55,18.10,7.82,1.42,1.62,.82)]:
        nodes.append(ball.scale((rx,ry,rz)).translate((x,y,z)))
    return M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])],mf.OpType.Add)


def carrier(return_arm=None):
    # R112 added two sloping cheeks. Restore the actual pre-guide deck,
    # including the cutouts underneath their roots, without shifting a key.
    zone = both((10.68,-3.85,10.82),(12.38,6.42,16.75))
    original = r108.load(DECK.parent.parent/'carbon-rod-holders-r111-compact-click/exports/key-carrier.stl')
    deck = (r108.load(DECK/'key-carrier.stl')-zone) + (original ^ zone)
    return guard(deck,arm() if return_arm is None else return_arm)


def paddle(old, switch, board):
    # Keep the existing actuator island exactly. Remove
    # the runners under the paddle, including both tails beyond the switch.
    hood = old - box((-11.2,-10.,11.),(11.2,9.25,17.70))
    # Without the cheeks, allow the original hinge's full sideways arc.
    # Use the R111 sweep relief. Only the rectangle around the mouse switch
    # descends 1.10 mm further. The OP1 post heads remain independently seated.
    outline = switch.project()
    room = outline.offset(BAY,ROUND,2.,64)
    hood -= slab(room-outline,12.,BAY_TOP)
    # No lip. End the floor at the actual DFRobot board edge, underneath
    # both corners. The sensor itself sets the touch height and sits on
    # the original plane. Keep the switch button island within the floor.
    front = board.bounding_box()[1]
    plan = round_box(-11.,11.,front,11.,.84)
    hood -= box((-12.,-12.,10.),(12.,front+1.,23.)) - slab(plan,9.,24.)
    land = round_box(-10.55,10.55,front+.18,7.54,1.02)
    wall = (outline.offset(BAY+WALL_WIDTH,ROUND,2.,64)-room) ^ land
    wall = wall.offset(-.43,ROUND,2.,48).offset(.43,ROUND,2.,48)
    return open_windows(hood + slab(wall,WALL_UNDER,18.02))


def open_windows(hood):
    # "Taller holes" are the two windows *on the DFRobot*, not the
    # touch-board post holes. Drop the whole sill and retain its roots.
    # Join at a straight section through the two side walls of each eye.
    join = 11.55
    lower = both((8.,25.65,8.25),(10.75,33.30,join))
    webs = (hood ^ lower).slice(join-.02)
    assert len(webs.decompose())==4
    hood = (hood-lower) + (hood ^ lower).translate((0,0,-SILL_DROP))
    hood += slab(webs,join-SILL_DROP-.02,join+.02)
    return hood - both((8.,27.72,13.50),(10.75,31.28,WINDOW_TOP+HEADROOM))


def assembly(changes):
    data = read(GUIDE)
    doc = derive(GUIDE,OUT,'R115',changes,data['print_components'])
    for view in doc['modules'].values():
        if view.get('status')==data['modules']['pin_hinge']['status']:
            view['status']=LABEL
        for step in view['steps']:
            if step['title']=='Press and release the touch pad':
                step['caption']=('Press the centre of the gold pad, then try both lower corners. '
                                 'The paddle should pivot freely. If it feels stiffer with the bar in, slide it back out.')
    # Approach the upper socket around the outside of the longer arm.
    # Only the approach changes. Keep its placement and final press.
    steps = doc['modules']['key']['steps']
    steps[3]['caption'] = ('Start the battery-side socket just outside the curve of the finger rest. '
                           'Slide it in behind the rest, line up both sockets and press them into the plate.')
    route(steps,3,'socket_3',[(0,(-25.,20.75,-1.8)),(9,(-25.,20.75,5.2)),
                              (12,(-22.,20.75,6.8)),(18,(-22.,17.95,6.8)),(20,(-22.,17.95,7.92))])
    return doc


def build():
    sc = Scene(GUIDE,'pin_hinge')
    changes, info = {}, {}
    for name,obj in [('carrier',carrier()), ('cap',paddle(sc.at('cap'),sc.at('switch'),sc.at('sensor')))]:
        body = solid(obj)
        r110.tight(name,body)
        assert len(body.decompose())==1, [(s.volume(),s.bounding_box()) for s in body.decompose()]
        filename = Path(sc.mod['actors'][name]['file']).name
        path = (OUT if name=='carrier' else OUT/'models')/filename
        path.parent.mkdir(parents=True,exist_ok=True)
        r108.save(path,body)
        changes[name] = path
        info[name] = dict(before_mm3=round(sc.at(name).volume(),3),
                          after_mm3=round(body.volume(),3), sha256=sha(path))
        print(name,info[name],flush=True)
    guide = OUT/'assembly-guide.json'
    guide.write_text(json.dumps(assembly(changes),separators=(',',':'),allow_nan=False)+'\n')
    report = dict(parts=info,guide=sha(guide),physical_fit_verified=False)
    (OUT/'design115.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
