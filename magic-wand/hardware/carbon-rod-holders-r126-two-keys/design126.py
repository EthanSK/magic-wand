"""R126. Two lower Chocs, direct Grove press and a transverse battery. Millimetres."""
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design125 import NEW as PRIOR, Scene, M, mf, box, r110, r108, solid, read, sha
from design120 import oval
from kit111 import save

OUT = HERE/'exports'
GUIDE = OUT/'assembly-guide.json'
GROVE = H/'carbon-rod-holders-r36-grove-touch/exports/guide'
# The bottom corner is bare PCB. The socket goes behind and left of
# the OP1, leaving the thumb a short slide down from the electrode.
C = np.sqrt(.5)
X,Y,Z = -1.6*C,1.6*C,19.95
EYES = [(X+C*i,Y+C*i) for i in (-10,10)]
SHIFT = {0:-3.55,2:1.35}
BOSS = 18.12
HEAD = Z + 1.6 + .18
CLOSE = .60
SLOT = ((-13.85,18.35,8.85),(17.2,30.65,13.25))
TRACK = (15.05,25.8,11.05)
FILES = dict(carrier='key-carrier.stl',cap='direct-shoe.stl',connector_locator='rear-post.stl',
             guide_front='guide-pin.stl',gate='cell-stop.stl',sensor_lead='lead-envelope.stl')
MOUNT = np.eye(4)
MOUNT[:2,:2] = [[C,C],[-C,C]]
MOUNT[:3,3] = X-.8*C,Y-.8*C,Z-19.35


def build():
    OUT.mkdir(exist_ok=True)
    old = Scene(PRIOR,'pin_hinge')
    made = dict(carrier=holder(old.at('carrier')),cap=shoe(old.at('switch')),
                connector_locator=rear(old.at('connector_locator')),guide_front=pin(),
                gate=gate(),sensor_lead=lead())
    for key,part in made.items():
        item = solid(part)
        path = OUT/FILES[key]
        pieces = [(round(v.volume(),4),np.round(v.bounding_box(),2)) for v in item.decompose()]
        print(key, round(item.volume(),3),pieces[:6],flush=True)
        assert len(pieces)==1 and item.status()==mf.Error.NoError
        r110.tight(key,item)
        r108.save(path,item)


def holder(old):
    # Preserve the lower socket seats, OP1 and both finger forks. The old
    # battery rail and second row are no longer the return for the two arms.
    face = box((-36,-22,-7),(36,9.53,20))
    middle = box((-10.6,8.,-7),(13.32,19.15,11.4))
    forks = box((-31,8.,-7),(31,19.1,6.75))
    front = old ^ (face+middle+forks)
    # The previous inner rail left a short wall along the index finger.
    front -= box((-11.7,12.4,2.),(-6.,19.3,6.85))
    # Leave a smooth route under the Grove socket for the mated lead.
    socket = box((-9.06,-5.53,8.45),(-3.08,5.53,20.)).rotate((0,0,-45)).translate((X,Y,0))
    lead_hole = M.batch_hull([cylinder(xy,-4,11.,1.90) for xy in [(-5.6,5.25),(-7.6,3.5)]])
    front -= socket + lead_hole
    front += tower(EYES[0],9.63)
    # Carry both wings back to the rod below the free sweep of the cap.
    # The relief at the right keeps the OP1 plug and the cable removable.
    shoulder = rounded([(10.5,8.65),(32.5,8.65),(32.5,9.42),(15.,19.2),(10.5,19.2)],1.09,8.40,11.47)
    bridge = (shoulder + shoulder.mirror((1,0,0)))
    # Keep the lower socket's side approach clear even with solder on the tabs.
    bridge -= box((-34,-12,6),(34,8.98,12))
    beam = box((-15.1,16.95,6.78),(13.38,25.65,8.79))
    # Return the finger guards into the new shoulders, not into the cell.
    left = strut([(-8.25,16.5,-.93),(-9.,18.4,2.5),(-10.5,18.45,7.8)],1.32)
    right = strut([(13.45,17.7,4.45),(12.55,19.,7.94)],1.35)
    # Reuse the second gripping ring at its original section, closer to
    # the front ring. The full tube must still slide in from either end.
    ring = (old ^ box((-5.65,28.93,-6),(5.65,36.5,8.55))).translate((0,-4.65,0))
    left_guard = front+left+right
    # Extend a narrow web between the OP1 and each Choc. Split at both
    # ends first, so the complete lower wells and fork roots move rigidly.
    for i,side in [(0,-1),(2,1)]:
        mid,core=left_guard.split_by_plane((side,0,0),10.45)
        wing,strip=mid.split_by_plane((side,0,0),11.82)
        def widen(p):
            v=np.array(p)
            v[:,0]+=SHIFT[i]*np.clip((side*v[:,0]-10.45)/1.37,0.,1.)
            return v
        left_guard = core+strip.warp_batch(widen)+wing.translate((SHIFT[i],0,0))
    # Carry the through-bore into the underlying cross beam too. Otherwise
    # its near edge puts a solid shelf across the bottom of the pin path.
    # Leave an open-bottom channel over the entire seated OP1 lead.
    # The plug drops through before the lead is folded against the beam.
    channel=box((5.7,16.50,5.85),(10.88,31.90,7.55))
    return (left_guard+bridge+beam+ring+cradle())-box(*SLOT)-side_bore(TRACK[:2],6.,15.,1.00)-channel


def cradle():
    # Side-load horizontally above the tube. The side walls take loads,
    # leaving the flexible pouch and protection board clear of the plug.
    lo,hi=SLOT
    base=box((-15.1,17.12,7.35),(16.65,31.85,14.5))
    # Two cross straps over the cell. Keep the bed below the pouch continuous.
    base-=box((-8.6,18.26,12.5),(8.6,30.74,15.))
    base-=box((-16,20.8,9.55),(-12,28.15,12.55))
    base-=box(lo,hi)
    # The lead end stays open. The stop slides into two cheeks beside the
    # centre exit instead of squeezing the pouch for friction.
    # Break the exposed corners at both ends of the transverse sleeve.
    outline = rounded([(-15.1,17.12),(16.65,17.12),(16.65,31.85),(-15.1,31.85)],1.3,7.1,14.8)
    base = base ^ outline
    return base


def shoe(switch):
    # Press the electrode itself. The broad underside carries the PCB either
    # side of the plunger, keeping pressure off solder and the Grove header.
    floor=Z-1.10
    web=rounded([(-10.,-6.15),(-1.35,-13.15),(9.35,-2.6),
                  (7.80,8.4),(5.5,10.0),(-10.,-4.95)],.76,floor,Z)
    web+=rounded([(-5.,-7.5),(4.,-7.3),(7.4,3.15),(5.,4.7),(-3.2,-2.6)],.83,floor,Z)
    for xy in EYES:
        web+=cylinder(xy,floor,Z,2.19)
        web-=cylinder(xy,17.,21.,1.31)
    # The R120 oval owns the shape and free height above the Huano plunger.
    # A short skirt guides the stroke without a sliding fit on the PCB.
    case=switch.project()
    skirt=(case.offset(1.42)-case.offset(.31)).extrude(4.1).translate((0,0,14.92))
    skirt=skirt ^ box((-4.23,-7.62,14.),(7.49,4.9,19.2))
    for xy in EYES:
        skirt-=cylinder(xy,13.,20.,2.34)
    relief=box((-12.,-11.,10.),(-5.08,11.,21.)).rotate((0,0,-45)).translate((X,Y,0))
    socket=box((-9.15,-5.55,10.),(-3.04,5.55,21.)).rotate((0,0,-45)).translate((X,Y,0))
    return (web+oval()+skirt)-socket-relief


def rear(post):
    # Carry the rear guide on the existing removable connector-end OP1 post.
    # The lower keyed journal and the PCB shoulder are untouched.
    # The three protruding solder tails rise past the shoulder.
    relief = box((3.25,9.12,11.),(8.,11.7,13.15))
    return post+(tower(EYES[1],11.25)-relief)


def tower(xy,bottom):
    cut = (side_bore(xy,BOSS-4.,BOSS+.1,.91) if xy==EYES[0]
           else cylinder(xy,BOSS-4.,BOSS+.1,.89))
    return cylinder(xy,bottom,BOSS,1.98)-cut


def side_bore(xy,lo,hi,r):
    # The carrier prints on its rear edge. Ease the horizontal roof so
    # the last bridge doesn't flatten the shaft opening.
    x,y=xy
    return M.batch_hull([cylinder(xy,lo,hi,r),box((x-.34,y-r-.23,lo),(x+.34,y,hi))])


def pin():
    # Heads limit lift. The narrower smooth section leaves the PCB holes
    # free. Only the lower land has a light push fit in the stationary post.
    c=EYES[0]
    return (cylinder(c,BOSS-4.,BOSS-.45,.92)+cylinder(c,BOSS-.5,HEAD+.1,.85)
            +cylinder(c,HEAD,HEAD+1.2,1.94))


def gate():
    c=TRACK[:2]
    return (cylinder(c,7.52,14.6,.94)+cylinder(c,13.30,14.49,1.)
            +cylinder(c,14.5,15.75,1.98))


def lead():
    # Slack envelope for the four Grove conductors only. The free tail
    # leaves below the socket beside the rod, away from the battery.
    return strut([(-5.62,5.25,9.8),(-6.55,4.35,7.5),(-7.6,3.5,5.8),
                  (-7.6,3.5,-2.5)],1.25)


def cylinder(xy,lo,hi,r):
    return M.cylinder(hi-lo,r,r,48).translate((*xy,lo))


def strut(points,r):
    nodes=[M.sphere(r,32).translate(p) for p in points]
    return M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])],mf.OpType.Add)


def rounded(points,r,lo,hi):
    return mf.CrossSection([points]).offset(-r).offset(r,circular_segments=40).extrude(hi-lo).translate((0,0,lo))


if __name__=='__main__':
    build()
