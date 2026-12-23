"""R125. Flat touch-board caps. Local axes centred on a hole at the board face, mm."""
from pathlib import Path
import json, sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design124 import NEW as GUIDE, GRIP
from design123 import CX, CY, BOARD_Z, r110, r108, mf, M, box, solid, Scene, read, sha, derive
from design121 import register_assembly

OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
LABEL = 'R125 · Flat touch caps'
CLIPS = ('clip_left','clip_right')
NAMES = ['DFR_Post_Bar','DFR_Clip_Left','DFR_Clip_Right','Lower_Grip']
CHANGES = dict(zip(('post_bar', *CLIPS), [OUT/(n+'-assembly.stl') for n in NAMES[:3]]))
TOP = BOARD_Z[1]
HEIGHT, CEILING, LIP = 3.20, 2.60, 1.40
HEAD, END, NECK, SLOT = 1.72, 2.44, .79, .94
PIVOT, TILT, DROP = 1.22, 12., .40
CENTRE = np.array([CX, CY, TOP])


def posts(prior):
    """Keep the R123 roots, cradle fit and lower hole lands. Relieve only
    the last part of each land for a short tooth on the underside of the cap."""
    cut = -.63
    base = prior ^ box((-24.,0.,0.),(24.,40., TOP+cut))
    land = prior.slice(TOP+cut) ^ mf.CrossSection.square((4.,4.)).translate((CX-2,CY-2))
    # Flat bed on the +Y side. The sides taper back from the first layer.
    def blade(points, lo, hi):
        return mf.CrossSection([points+[(-x,y) for x,y in points[::-1]]]).extrude(hi-lo).translate((0,0,lo))
    stem = blade([(NECK,-.50),(NECK,.86),(.54,1.15),(.38,1.26)],cut-.09,END)
    # The shoulders bear on both sides of the slot. No bending through the PCB.
    head = blade([(1.29,.06),(1.29,.41),(1.12,.70),(.82,1.),(.38,1.26)],HEAD,END)
    # Extend the slotted face into the upper land. Keep the existing base
    # until the last 0.63, including the long in-plane filaments at its roots.
    land = land.translate((-CX,-CY))
    shoulder = land.extrude(.43).translate((0,0,cut-.05))
    shoulder = shoulder ^ box((-2.,-.50,-1.),(2.,2.,1.))
    tip = (stem+shoulder+head).translate(CENTRE)
    return solid(base+r110.on_grid(tip+tip.mirror((1,0,0))))


def flat_cap():
    """Print thumb face down. An open channel slides under the T. Rock
    the back down to put its tooth between the post and the hole rim."""
    radius = .52
    plan = (mf.CrossSection.square((4.6-2*radius, PIVOT+2.6-2*radius))
            .translate((-2.3+radius,-2.6+radius)).offset(radius,circular_segments=40))
    block = plan.extrude(HEIGHT)
    channel = box((-1.45,-1.18,LIP),(1.45,3.,CEILING))
    # Divide the inward step into two printable shelves. A single 0.51 mm
    # ledge would put a whole 0.42 mm perimeter out over the empty channel.
    channel += box((-1.14,-1.12,LIP-.20),(1.14,3.,LIP+.05))
    slot = box((-SLOT,-.73,-.1),(SLOT,3.,LIP+.01))
    # Clearance for the tilt at the blind end of the neck slot.
    relief = M.batch_hull([box((-SLOT,-.74,.01),(SLOT,1.,.10)),
                           box((-SLOT,-1.09,1.36),(SLOT,1.,1.42))])
    tooth = box((-.45,-1.28,-DROP),(.45,-.74,.12))
    return r110.on_grid((block-channel-slot-relief)+tooth)


def pose(y, angle, lift=0.):
    """Pose of a cap relative to the face of the touch board."""
    a = np.deg2rad(-angle)
    c,s = np.cos(a),np.sin(a)
    mat = np.eye(4)
    mat[1:3,1:3] = [[c,-s],[s,c]]
    pivot = CENTRE+[0,PIVOT,0]
    mat[:3,3] = pivot-mat[:3,:3]@pivot+[0,y,lift]
    return mat


def travel(t):
    # Both ways use the same path. Show the shallow rocking movement at
    # human speed, then seat the tooth with the open side facing the hinge.
    if t < .72:
        return pose(-8*(1-t/.72),TILT,.015)
    q = (1-t)/.28
    return pose(0,TILT*q,.015*q)


def animate(doc):
    for key,mod in doc['modules'].items():
        if 'clip_left' not in mod['actors']:
            continue
        mod['status']=LABEL
        for side,actor in zip(('left','right'),CLIPS):
            mod['actors'][actor]['label']='Flat touch cap, '+side
        for i,remove in [(11,False),(24,True)]:
            if len(mod["steps"]) <= i:
                assert remove
                continue
            step = mod["steps"][i]
            assert 'clip' in step['title'].lower()
            if remove:
                step.update(title='Lift the backs and slide off the caps',
                    caption='Support the bar. Lift each closed end just enough to free the small tooth, then slide the cap away from the hinge.')
            else:
                step.update(title='Slide on the flat caps',
                    caption='Point the open side towards the hinge. Slide under each head with the back raised a little, then lower the back into the board hole. Stop if it binds.')
            samples = step['samples']
            base = samples[0 if remove else -1]
            for k in CLIPS:
                mount = np.eye(4)
                mount[:3] = np.array(base[k]).reshape(3,4)
                for t,s in zip(np.linspace(0,1,len(samples)),samples):
                    m = mount.copy()
                    m[:3,3] -= [0,1.32,0]
                    m = m @ travel(1-t if remove else t)
                    m[:3,3] += m[:3,:3]@[0,1.32,0]
                    s[k] = m[:3].round(9).ravel().tolist()
            step['duration']=3.0


def build():
    OUT.mkdir(exist_ok=True)
    scene = Scene(GUIDE,'pin_hinge')
    old = scene.at('post_bar')
    made = posts(old)
    parts = {'post_bar':made}
    piece = flat_cap()
    for sign,key in zip((-1,1),CLIPS):
        parts[key] = piece.translate((sign*CX,CY-1.32,TOP))
    for key,body in parts.items():
        assert len(body.decompose())==1
        r110.tight(key,body)
        r108.save(CHANGES[key],body)
    doc = derive(GUIDE, OUT, 'R125', CHANGES, {'keys':NAMES[:3],'grip':NAMES[3:]})
    animate(doc)
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    print('Guide',sha(NEW))
    print('Parts',[(k,x.bounding_box(),x.volume()) for k,x in parts.items()])


if __name__=='__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide']==sha(NEW)
        register_assembly(NEW,'r125',LABEL,make_current=True,group_keys=True)
    else:
        build()
