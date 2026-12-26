"""R137. Two keys on the long hinge, battery rails grown into the holder. Fitted mm.

+Y points to the hinge, +Z to the thumb, -Y is the click end. The holder prints
on its hinge face, so -Y is up in the print.

R136 carried the battery on a loose saddle. Its thin roofs and front walls
collapsed, and its feet would not enter their slots. Here the rails, the lift
stop and the outer hinge eyes are one piece with the holder.

Fixed rails lie over the paddle, so it cannot drop straight in. It goes down just
ahead of its place, then slides back and down under the rails.
About one degree of yaw lets the click end follow the sides of the mouse
switch while the ends of the hinge barrel stay between full bearing faces. The hinge pin then locks it. The battery goes in last.

The pin, its clip, the post bar, the board and its caps are R136's, unchanged.

Opus 5.6 geometry with GPT-6.3 Astra revisions. Physical fit remains untested.
"""
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
import design136 as before
from design136 import (NEW as PRIOR, Scene, box, mf, M, C, PAIR, two, solid, r108, r110,
                       BED, SOLE, REAR, END)
from design111 import PIVOT
from design112 import slab
from design119 import axes
from access137 import connector_relief

OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
CHANGES = dict(carrier=OUT/'key-carrier.stl', cap=OUT/'Touch_Paddle-assembly.stl',
               holder=OUT/'XIAO_Rod_Holder-assembly.stl')
LABEL = 'R137 · Two keys and fixed battery rails'
AUTHOR = 'Opus 5.6'

# The battery slot. Its inside is R136's, because that slide felt right.
FRONT, BACK, ROOF = 28.80, 41.10, BED+4.32
UNDER, TOP = BED-1.6, ROOF+1.6        # shelf and roof, four printed lines each (R136's roof was 1.0)
FACE = 28.05                          # front of the rails, almost four layers ahead of the pack (R136 had two)
EDGE = 13.55                          # outer faces, level with the hinge eyes so a fingertip still finds the pin

# The lift stop, seen from the side. Y+Z is constant along its 45 degree face.
LIP, HEEL = 28.33, 29.48              # front edge of the stop, back of the paddle's heel below it
SLOPE = LIP+SOLE
RUN = .23                             # gap square to the stop with the paddle at rest
ENTRY = .25                           # gap between the heel and the rails on the way down
SWING = .19                           # left heel moves back a little as the paddle turns
FORE = HEEL-FACE+ENTRY+SWING
RISE = FORE-SWING
PIN_ROOM = .15                        # radial gap to each of the two flats, checked in the slice

# Preserve full-depth ribs on the deck and the two finger-arm roots.
RIM, RIB, PITCH = 1.30, 1.60, 11.


def inward():
    """Hold the ends of the hinge between the cheeks as the paddle finds the switch."""
    basis, centre, _ = axes(Scene(PRIOR, 'pin_hinge').at('switch'))
    sway = basis[0, 1]/basis[1, 1]/(PIVOT[0]-centre[1])
    def pose(t,lift=0.):
        a=-FORE*t*sway
        c,s=np.cos(a),np.sin(a)
        return np.array([[c,-s,0.,s*PIVOT[0]], [s,c,0.,(1-c)*PIVOT[0]-FORE*t],[0.,0.,1.,RISE*t+lift]])
    return pose

def fitting_path(height=18.):
    pose=inward()
    return [pose(1.,z) for z in np.linspace(height,0.,37)]+[pose(t) for t in np.linspace(1.,0.,25)]

def entry():
    def drum(r, reach):
        return M.cylinder(2*reach, r, r, 96).rotate((0, 90, 0)).translate((-reach, *PIVOT))
    cuts=[]
    for r,reach in ((3.3,7.04),(3.,8.6)):
        seat,top=drum(r+.15,reach+.12),drum(r+.36,reach+.20).translate((0,-FORE,RISE))
        cuts += [M.batch_hull([seat, top]), M.batch_hull([top, top.translate((0, 0, 14.))])]
    cuts.append(PAIR(two.side([(33.4, 12.7), (36.95, 16.25), (33.4, 16.25)], 7.2, 11.33)))
    return M.batch_boolean(cuts,mf.OpType.Add)

# ---------------------------------------------------------------- paddle
def paddle(part):
    """Board seat, guides and press oval are R136's. Only the back end changes."""
    # The lift loops have gone, so the beams need not stay wide. Take off the loop stubs and
    # everything that would meet the rails on the way down.
    part -= PAIR(box((7.02, HEEL, 15.95), (11.6, 43., 19.7)) + box((7.02, HEEL, 12.), (11.6, 34., 19.7))
                 + box((7.02, 25.85, 12.), (11.2, HEEL+.1, 15.30)))
    # Each side rail ends in a heel under the stop and steps in to an arm of the same section, which
    # passes between the rails. The step starts behind the board, clear of parts soldered under it.
    plan = C([[(8.7, 25.7), (10.6, 25.7), (10.6, HEEL), (7.02, HEEL), (7.02, 31.2), (4.95, 31.2),
               (4.95, 28.35), (5.55, 27.75), (8., 27.75), (8.7, 27.05)]])
    plan = plan.offset(-.4).offset(.8, circular_segments=32).offset(-.4, circular_segments=32)
    # Stay above Z 15 over the barrel. The pin's bore is just below.
    arm = M.batch_hull([box((4.95, 28.5, 15.30), (7.02, 29.6, 19.30)), box((4.66, 36., 15.), (6.8, 37.6, 19.30))])
    # The heel's top leans with the stop. That also lets it print face down without a support.
    k = SLOPE-RUN*2**.5
    bevel = two.side([(k-19.30, 19.30), (30.6, k-30.6), (30.6, 19.35), (k-19.35, 19.35)], 7.03, 11.3)
    # Limit upward and forward movement together. A short flat on the low
    # rear of the bore opposes the flat in the fixed eyes. Leave the clip clear.
    m=PIVOT[0]-PIVOT[1]+(1.5+PIN_ROOM)*2**.5
    flat=M.cylinder(13.6,1.9,1.9,80).rotate((0,90,0)).translate((-6.8,*PIVOT))
    flat^=two.side([(36.8,36.8-m),(41.,36.8-m),(41.,41.-m)],-6.8,6.8)
    flat-=box((-1.3,30.,5.),(1.3,45.,20.))
    spare=box((2.4,34.,8.),(4.4,42.,12.1))
    return part+PAIR(slab(plan, 15.30, 19.30)+arm)+flat-PAIR(bevel+spare)


# ---------------------------------------------------------------- battery rails and lift stop
def strip(y0, y1):
    return C.square((28., y1-y0)).translate((-14., y0))


def rails(cap, step):
    """Two rigid ends for the battery. The middle stays open for the paddle, plug and wires."""
    # Front bar, rear bar and a 3 mm spine joining them outside. Both bars step in at 45 degrees,
    # so they carry the pack's corners and still print without support.
    land = C([[(7.5, FACE), (EDGE, FACE), (EDGE, REAR), (7.5, REAR), (7.5, 39.4), (10.5, 36.4), (10.5, 32.95), (7.5, 29.95)]])
    land += land.mirror((1., 0.))
    full = slab(land, 17., 27.)
    # The shelf. Under its front bar it deepens to over 3 mm, and the leaning front of that keel is
    # the lift stop. Its back also leans at 45 degrees for the print.
    body = full ^ two.side([(LIP, SOLE), (30.5, SLOPE-30.5), (31.5, SLOPE-30.5), (31.5+UNDER-SLOPE+30.5, UNDER), (REAR, UNDER),
                            (REAR, BED+.01), (FACE, BED+.01), (LIP, BED-.27)], -14., 14.)
    body += full ^ two.side([(FACE, ROOF-.05), (REAR, ROOF-.05), (REAR, TOP-.4), (REAR-.4, TOP), (FACE+.4, TOP), (FACE, TOP-.4)], -14., 14.)
    # Walls ahead of and behind the pack. The front one is the only bridge, 4.3 mm from shelf to roof.
    body += slab(land ^ strip(FACE-.05, FRONT), BED-.03, ROOF+.05) + slab(land ^ strip(BACK, REAR+.05), UNDER, TOP-.4)
    # Closed end on the left, with a window that comes to a point as it prints.
    body += (box((-EDGE, FACE, UNDER), (END, REAR, TOP-.4))
             - two.side([(39., 21.6), (39., 24.), (33.5, 24.), (32.3, 22.8), (33.5, 21.6)], -14., -11.5))
    # Full-height posts at the front corners, outside the touch board. They tie roof, wall and shelf
    # together at the free edge, which is where the loose rails gave way.
    body += PAIR(two.side([(28.9, 19.2), (28.9, TOP), (27.7, TOP), (27.3, TOP-.4), (27.3, 20.8)], 11.65, EDGE))

    # The pack slides in from the right. The mouth flares on all four sides.
    def mouth(x, d):
        return box((x-.01, FRONT-d, BED-d), (x+.01, BACK+.45*d, ROOF+d))
    room = box((END, FRONT, BED), (15., BACK, ROOF)) + M.batch_hull([mouth(EDGE-.64, 0.), mouth(EDGE+.02, .64)])
    # The paddle's own outline, where it comes down between the rails.
    shadow = (cap ^ box((-13., 24., 9.), (13., 43., 19.4))).transform(step).project().offset(ENTRY-.02, circular_segments=32)
    body -= room+slab(shadow, 16.9, 30.)
    return body-ease(body)


def ease(body):
    # Round every free edge the pouch slides over. The walls and the flared mouth are left alone.
    rest = C.square((60., 60.), True).translate((0., 35.)) - C.square((24.5, 12.1)).translate((-12., 28.9))
    cuts = []
    for z, out in ((BED, -1.), (ROOF, 1.)):
        land = body.slice(z+out*.05)
        for inset, grow in ((.15, .40), (.35, .22), (.60, .10)):
            lo, hi = sorted((z-out*.02, z+out*grow))
            cuts.append(slab(land-(land+rest).offset(-inset), lo, hi))
    return M.batch_boolean(cuts, mf.OpType.Add)


def eyes(cap):
    """The flat inner face of each eye takes sideways load from the barrel end."""
    face=(cap^box((0.,35.2,10.),(11.,40.6,14.8))).bounding_box()[3]+.20
    side=two.side([(37.1,9.),(REAR,9.),(REAR,16.2),(36.9,16.2),(34.2,13.5),(34.2,11.9)],face,EDGE)
    side+=two.side([(35.1,13.),(36.6,14.7),(31.7,19.6),(28.5,19.6)],11.25,EDGE)
    side+=box((8.6,40.85,15.7),(EDGE,REAR,19.2))
    lo,hi=face-.1,EDGE+.8
    bore=M.cylinder(hi-lo,1.83,1.83,80).rotate((0,90,0)).translate((lo,*PIVOT))
    bore+=two.side([(35.40,12.70),(37.9,10.90),(37.9,14.50)],lo,hi)
    k=PIVOT[1]-PIVOT[0]+(1.5+PIN_ROOM)*2**.5
    bore-=two.side([(35.,35.+k),(38.8,38.8+k),(35.,38.8+k)],lo-.1,hi+.1)
    return PAIR(side-bore)

# ---------------------------------------------------------------- the rest of the holder
def frame():
    # R136's holder before its loose-rail slots, landings and small diamonds. The old lift-bar ears
    # come off to the same faces as there.
    body = before.hinge_frame(Scene(before.BASE, 'pin_hinge').at('carrier'))
    body -= PAIR(box((10.71, 25.01, 11.11), (15., 32.94, 18.)) + box((11.32, 25.8, 10.84), (15., 43., 18.))
                 + box((11.32, 33.16, 9.24), (15., 43., 12.)))
    # Fill R104's three small diamonds as well. The ribs between them were under a millimetre wide.
    # openings() takes more out of the same strip and leaves wider ribs.
    spot = C([[(-1.55, 0.), (0., -1.55), (1.55, 0.), (0., 1.55)]])
    spots = C.batch_boolean([spot.translate(at) for at in ((-8.75, 7.65), (-8.75, 11.95), (-6.6, 9.8))], mf.OpType.Add)
    body += r110.on_grid(slab(spots, 7.27, 11.12))
    return before.funnel(body-before.relief()[0])


def leftovers():
    # Cut-off roots still stood out under the deck as thin lines. Right: the tie to the old upper key
    # and the top of the old fingertip pad. Left: the old battery rail. Shave them level with the deck.
    # What is left of the tie backs the finger guard's root and now ends in a ramp. It grows as the print climbs towards -Y.
    # The other slope left an isolated strand on layer 208.
    # Old lift-stop roots that run beyond the two diagonal braces.
    old_ears=PAIR(slab(C([[(13.71,20.49),(16.2,18.),(16.2,25.2),(13.71,25.2)]]),7.2,11.2))
    under = 7.2695
    return (old_ears + two.side([(-.75, 6.2), (12.9, 6.2), (12.9, under), (1.1, under)], 11.2, 13.6)
            + box((-11.01, 9.2, 6.2), (-6.05, 19.31, under)) + PAIR(box((6.05, 24.99, 6.2), (14.4, 42.1, under))))


def matched(body):
    """Make the left side the true mirror of the right where a finger rests: the whole index arm
    with its root, and the rounded click-end edge below the key. The key seat stays as it is."""
    zone = M.batch_boolean([box((-31.5, 7.5, -8.), (-6.05, 25.35, 6.40)),
                            box((-14.4, 17.5, 6.39), (-11., 24.99, 7.25)),
                            box((-11.01, 19.3, 6.39), (-6.05, 24.99, 9.30)),
                            box((-36., -22., -8.), (-13.2, -7.2, 22.))], mf.OpType.Add)
    return (body-zone)+(body.mirror((1., 0., 0.)) ^ zone)


def cells(spare, rib=RIB):
    """Find the offset that opens the most area between the diagonal ribs."""
    def cut(u,v):
        bars=[C.square((120.,rib),True).rotate(a).translate((0.,float(d)+shift))
              for a,shift in ((45.,u),(-45.,v)) for d in PITCH*np.arange(-6,7)]
        left=(spare-C.batch_boolean(bars,mf.OpType.Add)).offset(-.55).offset(.55,circular_segments=32)
        return [p for p in left.decompose() if p.area()>3.]
    shifts=[float(s) for s in np.linspace(0.,PITCH,8,endpoint=False)]
    return max((cut(u,v) for u in shifts for v in shifts),key=lambda c:sum(p.area() for p in c))

def key_windows():
    """Two small openings in each plain backplate, away from the socket.
    Keep a continuous load path under the centre of each switch and the
    outside walls that carry the guard. Close each window diagonally."""
    square=C.square((1.92,1.92),True).rotate(45.)
    cell=square.offset(-.23).offset(.23,circular_segments=24)
    pair=cell.translate((18.93,-4.02))+cell.translate((23.32,-4.02))
    return PAIR(slab(pair,8.08,10.15))


def openings(body):
    """Keep solid material at the OP1 and rod seats. Only pocket the
    old stop-bar deck from the top to leave a floor above the rear ring."""
    def plain(lo):
        flat=body.slice(lo)
        for z in np.arange(lo+.3,11.08,.3):
            flat=flat^body.slice(float(z))
        return flat.offset(-RIM)
    below,above=[(body^box((-16.,-12.,lo),(16.,34.,hi))).project() for lo,hi in ((-8.,7.1),(11.3,30.))]
    deck=(plain(7.42)-(below+above).offset(.9))^C.square((24.,24.)).translate((-12.,-6.1))
    bar=(plain(8.35)-above.offset(.9))^C.square((13.4,8.)).translate((-6.7,25.2))
    cuts=[slab(p,7.,11.4) for p in cells(deck)]+[slab(p,8.2,11.4) for p in cells(bar)]
    return M.batch_boolean(cuts+[key_windows()],mf.OpType.Add)

def carrier(cap, step):
    body = connector_relief(matched(frame()-entry()-leftovers()))
    return (body-openings(body))+rails(cap, step)+eyes(cap)


# ---------------------------------------------------------------- output
# The USB panel has enough uninterrupted material for a pair of openings.
# Their axes follow the layers of the existing XIAO body. Keep the split
# around the rod, spring seats and the little load-bearing ears intact.
WINDOW_X, WINDOW_Z, WINDOW_R = 7.48, 7.87, 1.20


def xiao():
    old = Scene(PRIOR, 'xiao')
    source = PRIOR.parent/old.mod['actors']['holder']['file']
    opening = M.cylinder(3.2, WINDOW_R, WINDOW_R, 72).rotate((-90., 0., 0.))
    return r108.load(source)-PAIR(opening.translate((WINDOW_X, 20.8, WINDOW_Z)))


def make():
    """Keep the fitted coordinates. The XIAO holder is outside the keys print."""
    cap = paddle(r108.load(before.CHANGES['cap']))
    return dict(carrier=carrier(cap, inward()(1.)), cap=cap, holder=xiao())


def export():
    OUT.mkdir(parents=True, exist_ok=True)
    made = {name: solid(shape) for name, shape in make().items()}
    for name, body in made.items():
        print(name, body.bounding_box(), body.volume(), flush=True)
        assert len(body.decompose()) == 1, (name, [(p.volume(), p.bounding_box()) for p in body.decompose()])
        r110.tight(name, body)
    # The paddle must reach its seat past the finished holder, not just past the rails.
    for move in fitting_path():
        assert (made['cap'].transform(move) ^ made['carrier']).volume() < 1e-3, move
    for name, body in made.items():
        # Export can round non-collinear vertices onto an existing seam. Recheck
        # connectedness after loading the exact STL as the slicer will see it.
        path = CHANGES[name]
        r108.save(path, body)
        recovered = r108.load(path)
        scraps = [x for x in recovered.decompose() if abs(x.volume()) < 1e-8]
        if scraps:
            assert all(max(np.subtract(x.bounding_box()[3:], x.bounding_box()[:3])) < .3 for x in scraps)
            r108.save(path, solid(recovered))
        assert len(r108.load(path).decompose()) == 1


if __name__ == '__main__':
    export()
