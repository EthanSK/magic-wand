"""Build R112 from the seated R111 solids. Run design112.py before the motion and plate checks."""
import json
from pathlib import Path
import numpy as np
from design111 import (DECK_UNDER, ROUND, box, both, along_x,
                       solid, mf, r108, r110)
from verify111 import GUIDE, read, sha
from guide108 import derive
from check110 import Scene

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
LABEL = 'R112 · Curved key holder and guided touchpad'
LIP_DEPTH = 2.20
CASE_GAP = .62
SIDE = 10.40
FREE = .40
LOOP = (7.50, 10.95, 25.60, 33.40)
M = mf.Manifold
CS = mf.CrossSection


def slab(plan: CS, bottom: float, top: float) -> M:
    return plan.extrude(top-bottom).translate((0,0,bottom))


def round_box(x0: float, x1: float, y0: float, y1: float, r: float) -> CS:
    return CS.square((x1-x0-2*r,y1-y0-2*r)).translate((x0+r,y0+r)).offset(r,ROUND,2.,48)


def guard(c: M) -> M:
    # R110 stacked a shortened copy of the entire opposite eye on the smaller
    # two-branch guard. Recover the original, including its curved return to
    # the deck. Only the missing outer branch belongs between the two hubs.
    before = r108.load(r110.CARRIER)
    zone = box((-30.,2.,-2.),(-12.,11.,4.))
    c = (c-zone) + (before ^ zone)
    # Use the short eye's own end points so the prewired socket still passes
    # behind it. Bend back into the hub instead of clipping the loop flat.
    # Tangency at the high hub keeps the first layer of the return
    # connected as the print advances towards the lower fork.
    controls = np.array([[-20.40,7.55,.88],[-26.10,7.55,.88],
                         [-29.90,5.80,.88],[-22.1,4.15,.88]])
    t = np.linspace(0,1,33)[:,None]
    path = np.hstack([(1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3]) @ controls
    balls = [M.sphere(1.26,32).translate(v) for v in path]
    rail = M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(balls,balls[1:])],mf.OpType.Add)
    return c+rail


def shoulders(c: M) -> M:
    # The "gradient on the back" is the old curved wing, not the pack rail.
    # Recover the original skin above the rail without growing the rail or
    # moving the hinge back. Stop outside the pin ears.
    # Mirroring the bare right shoulder avoids the square rail root on
    # the underside of the former battery wing. Right rest starts at X=9.
    skin = box((-35.,26.9375,DECK_UNDER),(-13.625,36.50,11.125))
    c = (c-skin) + (c.mirror((1.,0.,0.)) ^ skin)
    # The bump was the opposite fingertip rest. Keep its broad landing on
    # the rear breakaway fixture. Round the finger face and roll into the
    # underside of the deck, leaving a clear opening beside the pad.
    c -= box((8.95,28.25,3.55),(15.05,36.51,DECK_UNDER))
    end = float(np.float32(36.45018))
    centres = [(x,y,4.95) for x in (10.25,13.75) for y in (29.55,end)]
    root = box((9.,28.30,5.3),(15.,end,7.35))
    pad = M.batch_hull([root]+[M.sphere(1.25,40).translate(v) for v in centres])
    c += pad ^ box((8.,27.,3.),(16.,end,7.36))
    # Both moving eyes pass through the holder. The fixed rail below the
    # battery stays below the cell, out of the deck and the click stroke.
    x0,x1,y0,y1 = LOOP
    c -= both((x0,y0,1.60),(x1,y1,8.15))
    return c


def cheeks() -> M:
    # Guide on the stationary key deck, never on the mouse switch. Parallel
    # faces run beside the paddle, with a rounded lead-in and a self-supporting
    # ramp towards +Y (the print starts at the hinge).
    x = SIDE+FREE
    plan = round_box(x,12.20,-3.65,6.20,.49)
    ramp = CS([[(-4.,10.85),(6.40,10.85),(.78,16.47),(-4.,16.47)]])
    rail = slab(plan,10.90,16.45) ^ along_x(ramp,x-.05,12.4)
    return rail+rail.mirror((1.,0.,0.))


def paddle(old: M, switch: M, edge: float) -> M:
    # Remove the previous lip and all the tiny hanging pieces left where the
    # switch relief crossed the old ribs. Preserve the convex actuator exactly.
    face = round(edge-r110.FENCE_GAP,4)
    front = face-LIP_DEPTH
    p = old-box((-12.,-12.,19.30),(12.,-7.48,22.))
    p -= box((-11.,-11.,11.),(11.,7.625,17.70))
    # Extend the smooth face to both 11 mm board corners with a full foot,
    # so neither tip tapers to a peelable edge. The crest stays level with
    # the touch face. The 0.4 mm switch roof remains at its original height.
    plan = round_box(-11.,11.,front,face,.52)
    r = .70
    nose = [(front+r*(1-np.cos(a)),r110.TOUCH_FACE-r*(1-np.sin(a))) for a in np.linspace(0,np.pi/2,17)]
    profile = CS([[ (front,17.70), (face,17.70), (face,r110.TOUCH_FACE), *nose[::-1] ]])
    lip = slab(plan,17.70,r110.TOUCH_FACE) ^ along_x(profile,-11.1,11.1)
    # Fill back to the snug old skirt. Leave the button, roof and trigger
    # alone. Continuous support on either side of the button stiffens the lip.
    footprint = round_box(-10.6,10.6,front+.18,8.0,1.05)
    room = switch.project().offset(CASE_GAP,ROUND,2.,64)
    # At the forward corner of the diagonal switch a direct subtraction
    # leaves a tapered 0.13 mm strip. End each buttress with a radius
    # before that point. The entire rounded upper lip remains continuous.
    foot = (footprint+plan)-room
    nose_zone = CS.square((24,5.5)).translate((-12.,-11.))
    rounded = foot.offset(-.52,ROUND,2.,48).offset(.52,ROUND,2.,48)
    foot = (foot-nose_zone) + (rounded ^ nose_zone)
    p += slab(foot,17.70,19.10)
    p += lip ^ box((-12.,-11.,18.90),(12.,-7.,22.))
    # Side runners have full-width roots and no thin downward whiskers.
    # At full stroke they stay above the fixed deck. With the lift stop
    # removed they leave the guide entirely as the paddle opens.
    runner = slab(round_box(9.18,SIDE,-4.30,9.20,.53),13.65,17.98)
    p += runner+runner.mirror((1.,0.,0.))
    skirt = (switch.project().offset(CASE_GAP+1.04,ROUND,2.,48)-room) ^ footprint
    skirt = skirt.offset(-.40,ROUND,2.,40).offset(.40,ROUND,2.,40)
    p += slab(skirt,16.40,18.)
    return p


def build() -> None:
    sc = Scene(GUIDE,'pin_hinge')
    c = r108.load(GUIDE.parent/'key-carrier.stl')
    p = sc.at('cap')
    edge = sc.at('sensor').bounding_box()[1]
    data = read(GUIDE)
    actor = data['modules']['pin_hinge']['actors']
    changes = {}
    info = {}
    for name,obj,old in [('cap',paddle(p,sc.at('switch'),edge),p),('carrier',shoulders(guard(c))+cheeks(),c)]:
        obj = solid(obj)
        r110.tight(name,obj)
        assert len(obj.decompose())==1,[(i.volume(),i.bounding_box()) for i in obj.decompose()]
        path = OUT/actor[name]['file']
        path.parent.mkdir(exist_ok=True,parents=True)
        r108.save(path,obj)
        changes[name] = path
        info[name] = dict(before_mm3=round(old.volume(),3),after_mm3=round(obj.volume(),3),sha256=sha(path))
        print(name, info[name], flush=True)
    doc = derive(GUIDE,OUT,'R112',changes,data['print_components'])
    for view in doc['modules'].values():
        if view.get('status')==data['modules']['pin_hinge']['status']:
            view['status']=LABEL
    (OUT/'assembly-guide.json').write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    report = dict(parts=info,guide=sha(OUT/'assembly-guide.json'),lip_depth_mm=LIP_DEPTH,
                  switch_offset_mm=CASE_GAP,guide_each_side_mm=FREE,slot=LOOP,physical_fit_verified=False)
    (OUT/'design112.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
