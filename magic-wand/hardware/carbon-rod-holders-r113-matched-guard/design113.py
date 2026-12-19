"""R113. Keep the R112 click and deck. Match both finger rests and fit the socket from inside."""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
sys.path.insert(0, str(HERE.parent/'carbon-rod-holders-r112-smooth-click'))
from design112 import OUT as PRIOR, M, mf, box, solid, r108, r110, derive, sha, read

GUIDE = PRIOR/'assembly-guide.json'
LABEL = 'R113 · Matching finger rests'
MIRROR = (1.,0.,0.)


def guard(c, return_arm=None):
    # In the upside-down view the battery side is on the right. Replace
    # the short eye entirely, including the old early bend and its foot.
    sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r76-matched-finger-rest'))
    import design76 as reference
    # Undo the shift in the existing mirrored R62 curves. Take the fork
    # directly from the good side, including the entire lower hub. Cutting
    # through the middle of that hub would leave a small step where the
    # round fork is thicker than the three tracks.
    eye = reference.crown().translate((0.,reference.EYE_SHIFT,0.))
    fork = box((-31.,-.125,-2.),(-12.75,7.50,3.875))
    replace = box((-31.,-.125,-2.),(-12.75,11.875,3.875))
    stem = box((-21.,6.625,-2.),(-10.96,17.5,7.20))
    foot = box((-14.85,10.8,7.18),(-11.875,15.375,8.32))
    body = c - (replace + stem + foot)
    base = c.mirror(MIRROR) ^ fork
    if return_arm is not None:
        return body + base + (eye - fork) + return_arm
    # Carry the arm across first, then ease down beside the empty rod
    # channel. Keep the full radius until it meets the deck. The pack end
    # must clear the entire bend, including the skin on the back of the arm.
    # Preserve the other arm's reach and side profile, including the
    # landing. Only the length along the rod is limited by the battery.
    curve = np.asarray(reference.prior.r71.r62.TOP_PATH[::-1])*[-1.,1.,1.]
    curve[:,1] = np.linspace(curve[0,1],10.40,len(curve))
    t = np.linspace(0.,1.,33)[:,None]
    line = np.hstack(((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3)) @ curve
    ball = M.sphere(1.32,24)
    nodes = [ball.translate(p) for p in line]
    arm = M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])],mf.OpType.Add)
    return body + base + (eye - fork) + arm


def route(steps, stage, name, waypoints):
    frames = steps[stage]['samples']
    # Retain the existing final axial press and seated position, including
    # the socket's orientation. Until its step, hold it clear of the guard.
    knots, coords = zip(*waypoints)
    assert knots[0]==0 and knots[-1]<len(frames)
    assert np.allclose(coords[-1],frames[knots[-1]][name][3::4])
    for row in steps[:stage]:
        for frame in row['samples']:
            frame[name][3::4] = coords[0]
    for j in range(knots[-1]):
        frames[j][name][3::4] = [float(np.interp(j,knots,v)) for v in zip(*coords)]


def fitting(key):
    steps = key['steps']
    key['note'] = ('Fit the four wired sockets with the holder upside down and off the rod. '
                   'Start at the bottom right, beside the rod channel. Fit the switches and caps, '
                   'then slide in the battery. Keep solder and tape inside the shield and wires flat against the plate.')
    steps[1].update(title='Slide In the Bottom Right Socket',
                    caption='With the holder upside down, start beside the rod channel. Slide the socket out towards the battery side, between the finger rest and the plate. Line it up and press it into place.')
    steps[2].update(title='Slide In the Bottom Left Socket',
                    caption='Slide the other socket in from the outside edge, about 2 mm below its seat. Keep the wires clear and press the socket straight into the plate.')
    steps[3]['caption'] = ('Start the battery-side socket just past the finger rest towards the hinge. '
                           'Move it over the rest, then line up both sockets and press them into the plate.')
    # Approach from the empty centre. Rise a little after passing the inner
    # edge of the deck, before crossing the rounded front rail.
    route(steps,1,'socket_0',[(0,(-9,.18,-1.8)),(13,(-9,.18,6.94)),
                             (32,(-17.65,.18,6.94)),(39,(-21,.18,7.35)),
                             (42,(-21,0,7.70)),(45,(-21,0,8.12))])
    # The upper sockets wait below both rests. Approach the battery side
    # from the empty bay before fitting the pack, then centre above the eye.
    route(steps,3,'socket_3',[(0,(-22,20.75,-1.8)),(12,(-22,20.75,6.80)),
                             (18,(-22,17.95,6.80)),(20,(-22,17.95,7.92))])
    route(steps,3,'socket_4',[(0,(22,17.95,-1.8)),(8,(22,17.95,5.52))])


def bench(modules):
    # The sockets slide across the rod channel on the bench. The complete
    # wand sequence installs this holder on the real tube afterwards.
    fitting(modules['key'])
    for name in ('dfr','key'):
        view = modules[name]
        assert view['stagedActors']
        for step in view['steps']:
            for frame in step['samples']:
                frame.pop('rod',None)


def assembly(path):
    data = read(GUIDE)
    doc = derive(GUIDE,OUT,'R113',{'carrier':path},data['print_components'])
    for view in doc['modules'].values():
        if view.get('status')==data['modules']['pin_hinge']['status']:
            view['status']=LABEL
    bench(doc['modules'])
    return doc


def build():
    OUT.mkdir(exist_ok=True)
    old = r108.load(PRIOR/'key-carrier.stl')
    body = solid(guard(old))
    r110.tight('carrier',body)
    assert len(body.decompose())==1
    path = OUT/'key-carrier.stl'
    r108.save(path,body)
    doc = assembly(path)
    guide = OUT/'assembly-guide.json'
    guide.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    details = dict(before_mm3=round(old.volume(),3),after_mm3=round(body.volume(),3),sha256=sha(path))
    report = dict(parts=dict(carrier=details),guide=sha(guide),physical_fit_verified=False)
    (OUT/'design113.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
