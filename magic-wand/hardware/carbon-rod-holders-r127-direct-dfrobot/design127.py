"""R127. The DFRobot board is its own lever. Two keys, no paddle. Millimetres.

Claude Opus 5.6. Trial geometry. Nothing here has been printed or fitted.

The touch board rocks on two shouldered posts and presses the mouse switch
itself. The posts grow out of the battery holder, so the paddle, the post
bar, the hinge pin, its clip and the lift stop all go. The upper pair of
keys goes with them. The lower keys, both finger rests, the OP1 seat and
the front grip on the tube stay exactly where they were in R125.

Axes as R125: tube along Y, +Z to the thumb, -Y the click end. Exports are in
fitted positions. Everything else is reused from R125, see placements().

Printed: the holder stands on the back of the battery holder, +Y down, as
earlier holders did. Layers then run along the arms and posts instead of
across them. Only the 4 mm of each post above its arm hangs clear, and it
needs a small prop from the plate. The button prints oval face up, the cell
stop on its head.
"""
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design125 import (NEW as PRIOR, Scene, M, mf, box, r110, r108, solid,
                       CX, CY, TOP, HEAD, END, NECK, LIP, travel)
from design123 import shank_plan, SNUG
from design120 import OVAL, DATUM, outline, post

OUT = HERE/'exports'
FILES = dict(carrier='key-carrier.stl', button='touch-button.stl', cell_stop='cell-stop.stl')
DROPPED = ('cap', 'post_bar', 'hinge_pin', 'pin_clip', 'paddle_stop', 'switch_3', 'switch_4', 'socket_3', 'socket_4')

# ---------------------------------------------------------------- heights
# The bare board would land on the switch case just before the end of the
# stroke. A small oval under it reaches the button first. Its working face is
# the R120 one, which clicked well.
OVAL_THICK = .60                 # three 0.2 layers
TAPE = .05                       # thin double-sided film, assumed
# The R125 reference has a thin feature below the board. Keep room
# for that surface as well as the film. Check for preload on a dry fit.
def underside():
    obj=Scene(PRIOR,'pin_hinge')
    return round(obj.at('sensor').bounding_box()[2]-obj.at('electrode').bounding_box()[2],4)


SEAT = DATUM+OVAL_THICK+TAPE+underside()
BOARD = 1.60
FACE = SEAT+BOARD
LOWER = FACE-TOP                 # the board and both caps move by this from R125
FLAT = .50                       # half length of the level ridge under each hole
AXIS = CY-FLAT                   # a press rolls on the front edge of that ridge
PRESS, LIFT = 4.5, 3.0           # slopes in degrees before and behind it. LIFT stops a sticky thumb
PLUNGER_Y = -3.82
LEVER = AXIS-PLUNGER_Y

# ---------------------------------------------------------------- battery holder across the tube
SLOT = ((-14.00, 18.35, 6.25), (18.00, 30.65, 10.65))      # room for a 27 x 11.8 x 3.9 pouch
BODY = ((-15.20, 17.12, 5.05), (17.10, 31.85, 11.65))
STOP = (15.20, 25.80)
ROOF = BODY[1][2]
CELL_AT = (-.25, 24.50, 8.45)

EDGE = 9.20                      # the old upper row starts here, with a deep rib on the right
WING = ((30., 8.40), (17.1, 18.10))      # back edge from the key plate to the battery holder


def side(points, x0, x1):
    """A plate drawn looking along X. Points are (Y, Z), counter-clockwise."""
    turn = np.array([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0.]])
    return mf.CrossSection([points]).extrude(x1-x0).transform(turn)


def sheet(points, z, thick=.02):
    return mf.CrossSection([points]).extrude(thick).translate((0, 0, z))


def strut(points, r):
    nodes = [M.sphere(r, 32).translate(p) for p in points]
    return M.batch_boolean([M.batch_hull([a, b]) for a, b in zip(nodes, nodes[1:])], mf.OpType.Add)


def pair(shape):
    return shape+shape.mirror((1, 0, 0))


# ---------------------------------------------------------------- what stays from R125
def lower_row(old):
    """Both lower keys, their finger rests, the OP1 seat and the front grip."""
    kept = old ^ (box((-36, -22, -7), (36, EDGE, 20)) + box((-10.6, 8., -7), (13.32, 19.15, 11.12))
                  + box((-31, 8., -7), (31, 19.1, 6.42)))
    # Behind the keys the deck is now level. A small bead beside the right
    # key ran over that line, clear of the switch board, so it goes too.
    kept -= box((10.9, 8.2, 11.12), (12.69, 9.3, 12.1))
    # The old battery rail ran down here along the index finger. The left
    # rest leaves it at its own level and climbs to the new holder instead.
    kept -= box((-11.7, 12.4, 2.), (-6., 19.3, 6.85)) + box((-10.7, 14.6, -4.), (-6.02, 19.3, 2.1))
    # A stray spike and block from the same rail hung beside the right rest.
    # Carve them off around it, so the surface under the finger is untouched.
    kept -= box((11.0, 12.8, 3.9), (14.3, 17.1, 7.26)) - strut([(17.0, 14.0, 1.92), (13.80, 18.0, 4.58)], 1.48)
    # The back edge of each key plate follows the wing behind it.
    kept -= pair(mf.CrossSection([[WING[1], WING[0], (33., WING[0][1]), (33., 20.), (17.1, 20.)]]).extrude(8.).translate((0, 0, 6.42)))
    # The front grip prints on a taper that grows out of the web over the
    # tube. Keep that taper and web whole, right back to the second grip.
    kept += old ^ box((-5.9, 19.0, -7.), (5.9, 24.5, 5.2))
    return kept+rests()+rear_grip(old)


def rear_grip(old):
    """Same section as before, closer in. The tube still passes both ways."""
    return (old ^ box((-5.65, 28.93, -6), (5.65, 36.5, 8.55))).translate((0, -4.65, 0))


def rests():
    """Lead both index rests into the floor of the battery holder. The left
    one leaves level and climbs at about 45 degrees, for the finger and
    because it has to print without a prop."""
    left = strut([(-8.38, 14.4, -.93), (-8.25, 15.2, -.86), (-8.35, 16.4, -.35), (-8.7, 18.1, 1.1), (-9.2, 20.6, 3.5), (-9.6, 23.0, 5.9)], 1.28)
    return left+strut([(13.55, 18.3, 4.80), (12.95, 19.8, 5.95)], 1.22)


def wings():
    """Carry each key back to the holder, so a hard press does not bend the
    narrow web between the switch board and the key. Stay off the way in for
    the wired sockets and for the pouch. The lower back edge is eased."""
    low = [(10.5, 8.65), (28.50, 8.65), (15.93, 18.1), (10.5, 18.1)]
    full = [(10.5, 8.65), (29.67, 8.65), WING[1], (10.5, 18.1)]
    wing = M.batch_hull([sheet(low, 8.10), sheet(full, 8.80), sheet(full, 11.10)])
    return pair(wing) - box((-34, -12, 6), (34, 8.98, 12))


# ---------------------------------------------------------------- battery holder and arms, one piece
def holder():
    """The cell lies above the tube and under the connector. Its front wall
    is the root of both arms. Nothing here moves or leans on the pouch."""
    (x0, y0, z0), (x1, y1, z1) = BODY
    r, c = 1.15, .55
    front = [(y0+r-r*np.sin(a), z1-r+r*np.cos(a)) for a in np.linspace(0, np.pi/2, 13)]
    front += [(y0+r-r*np.cos(a), z0+r-r*np.sin(a)) for a in np.linspace(0, np.pi/2, 13)]
    sleeve = side(front+[(y1-c, z0), (y1, z0+c), (y1, z1-c), (y1-c, z1)], x0, x1)
    # Ease both ends too, underneath most of all.
    plan = lambda e: [(x0+e, y0-1), (x1-e, y0-1), (x1-e, y1-.5), (x1-e-.5, y1), (x0+e+.5, y1), (x0+e, y1-.5)]
    ends = M.batch_hull([sheet(plan(e), z) for e, z in ((.9, z0-.02), (0., z0+.88), (0., z1-.45), (.45, z1))])
    return sleeve ^ ends


def cell_space():
    """The pouch slides in from the right on a flat bed. The mouth is flared
    so nothing scrapes it on the way."""
    lo, hi = SLOT
    x = BODY[1][0]
    room = lambda at, e: box((at, lo[1]-e, lo[2]-e), (at+.02, hi[1]+e, hi[2]+e))
    return box(lo, hi)+M.batch_hull([room(x-.62, 0.), room(x+.06, .62)])


def arms():
    """Two arms, wide at the foot, with a rail behind each running back over
    the cell. The connector and its plug go between the rails."""
    back = CY+1.80
    slab = lambda x0, x1, y0, y1, z: box((x0, y0, z), (x1, y1, z+.1))
    arm = M.batch_hull([slab(5.90, 10.30, CY-1.75, back, SEAT+.4), slab(5.0, 12.0, CY-2.05, back, ROOF-.25)])
    arm += M.batch_hull([slab(5.0, 12.0, CY-.5, back, ROOF-.25), slab(5.0, 12.0, BODY[0][1]+.15, back, 7.4)])
    # The white OP1 plug comes up past the front of the right arm. Stand back
    # until it is above the deck, then come forward under the board.
    arm -= side([(12., 3.), (16.12, 3.), (16.12, 15.2), (14.6, 16.72), (12., 16.72)], 4., 13.)
    rail = side([(17.4, ROOF-.4), (31.2, ROOF-.4), (31.2, ROOF), (24.45, ROOF+6.75), (24.45, 20.), (17.4, 20.)], 8.50, 10.90)
    # The back of the arm runs into the rail at 45 degrees. That braces it and
    # gives every layer something to stand on.
    foot = lambda x0, x1, z: sheet([(x0, back-.1), (x1, back-.1), (x1, back), (10.9, back+x1-10.9), (10.9, back+8.5-x0),
                                    (8.5, back+8.5-x0), (x0, back)], z, .1)
    brace = M.batch_hull([foot(5.90, 10.95, SEAT+.4), foot(5.0, 12.0, ROOF-.25)])
    # Room for the small parts under the board, inboard of the rails.
    rail += brace-box((0., 19.4, SEAT-1.4), (8.6, 30., 30.))
    # One roof line for both. Level under the hole, falling away in front so
    # the board can dip, and just behind so a lifted board comes to rest
    # along both rails after about a millimetre at the button.
    drop = lambda y, deg, edge: SEAT-abs(y-edge)*np.tan(np.deg2rad(deg))
    sky = side([(8., drop(8., PRESS, AXIS)), (AXIS, SEAT), (CY+FLAT, SEAT), (33., drop(33., LIFT, CY+FLAT)), (33., 30.), (8., 30.)], -2., 24.)
    return pair((arm+rail)-sky)


def board_posts():
    """The posts pass through the board and take the R125 caps. The part in
    the hole follows the R123 section at the seat and slims above it,
    because the hole leans by up to 3 degrees as the board rocks."""
    slab = lambda r, z: shank_plan(r).extrude(.02).translate((0, 0, z))
    low, mid, cut, high = -BOARD-1.2, -1.12, -.63, -.25
    shank = M.batch_hull([slab(SNUG, low), slab(SNUG, mid)]) + M.batch_hull([slab(SNUG, mid), slab(1.39, cut)])
    # From here up the front half is open for the small tooth on the cap.
    shank += M.batch_hull([slab(1.39, cut-.03), slab(1.35, high)]) ^ box((-2, -.50, -2), (2, 2, 1))
    blade = lambda pts, lo, hi: mf.CrossSection([pts+[(-x, y) for x, y in pts[::-1]]]).extrude(hi-lo).translate((0, 0, lo))
    shank += blade([(NECK, -.50), (NECK, .86), (.54, 1.15), (.38, 1.26)], cut-.09, END)
    # Carry the tee forward so the existing flat cap retains its lift
    # stop even after the outside corner is eased.
    shank += blade([(1.29, -.25), (1.29, .41), (1.12, .70), (.82, 1.), (.38, 1.26)], HEAD, END)
    # Keep the proven centres, both inner bearing faces and the R125
    # cap neck. Ease the outside corners only. The rigid pair must also
    # clear the narrower 15 mm pitch suggested by the ruler photograph.
    relief = M.cylinder(12., 1.415, 1.415, 80).translate((7.50, CY, SEAT-3))
    return pair(shank.translate((CX, CY, FACE)) ^ relief)


def carrier(old):
    whole = (lower_row(old)+wings()+holder()+arms()+board_posts())-cell_space()
    # The stop's hole is round with a peak, so it closes without support.
    peak = mf.CrossSection.batch_hull([mf.CrossSection.circle(.97, 48), mf.CrossSection.square((.3, .3), True).translate((0, -1.28))])
    return whole-peak.extrude(12.).translate((*STOP, 3.))


# ---------------------------------------------------------------- two small loose parts
def button():
    """Sticks to the flat underside of the board, over the mouse button. Only
    ever pushed on, never pulled. The thin straight edge lines up with the
    lower edge of the board and the notch with its middle."""
    top = DATUM+OVAL_THICK
    levels = [(DATUM+rise, half, front, rear) for rise, half, front, rear in OVAL]+[(top, 2.50, -2.20, 6.15)]
    oval = post.b.to_world(M.hull_points(np.array([(x, y, z) for z, *s in levels for x, y in outline(*s)])))
    foot = oval.slice(top-.01) ^ mf.CrossSection.square((12, 4)).translate((-6, -7.5))
    edge = mf.CrossSection([[(-4., -7.45), (4., -7.45), (4., -7.0), (-4., -7.0)]])
    tab = mf.CrossSection.batch_hull([foot, edge])-mf.CrossSection([[(-.5, -7.5), (.5, -7.5), (0., -6.95)]])
    return oval+tab.extrude(.20).translate((0, 0, top-.20))


def cell_stop():
    """Drops in beside the leads once the pouch is home. Lifts out by its head."""
    rod = lambda lo, hi, a, b=None: M.cylinder(hi-lo, a, a if b is None else b, 48).translate((*STOP, lo))
    return rod(5.15, 5.55, .60, .92)+rod(5.5, ROOF+.3, .92)+rod(ROOF-.9, ROOF-.1, 1.0)+rod(ROOF+.02, ROOF+1.1, 1.98)+rod(ROOF+1.05, ROOF+1.4, 1.98, 1.65)


# ---------------------------------------------------------------- where everything goes
def turn(deg, axis, pivot):
    a = np.deg2rad(deg)
    i, j = [k for k in range(3) if k != axis]
    m = np.eye(4)
    m[i, i], m[i, j], m[j, i], m[j, j] = np.cos(a), -np.sin(a), np.sin(a), np.cos(a)
    m[:3, 3] = pivot-m[:3, :3]@np.array(pivot, float)
    return m


def press(stroke):
    """Moves the board, its plug, both caps and the button for a stroke at the mouse button."""
    return turn(np.degrees(np.arctan(stroke/LEVER)), 0, (0, AXIS, SEAT))


def lifted(deg=LIFT):
    """A sticky thumb. The board comes to rest along both rails here."""
    return turn(-deg, 0, (0, CY+FLAT, SEAT))


def placements(cell):
    """4x4 moves applied after the fitted R125 pose of each actor. Actors not
    named here keep that pose. `cell` is the battery in its R125 place."""
    down = np.eye(4)
    down[2, 3] = LOWER
    middle = np.array(cell.bounding_box()).reshape(2, 3).mean(0)
    flat = np.eye(4)
    flat[:2, :2] = [[0, 1], [-1, 0]]          # a quarter turn, leads to +X
    flat[:3, 3] = np.array(CELL_AT)-flat[:3, :3]@middle
    return dict({k: down for k in ('sensor', 'electrode', 'flat_electrode', 'connector', 'gravity_plug', 'sensor_lead', 'clip_left', 'clip_right')}, battery=flat)


# ---------------------------------------------------------------- build and check
def build():
    OUT.mkdir(exist_ok=True)
    old = Scene(PRIOR, 'pin_hinge').at('carrier')
    made = {}
    for key, shape in dict(carrier=carrier(old), button=button(), cell_stop=cell_stop()).items():
        item = solid(shape)
        assert len(item.decompose()) == 1 and item.status() == mf.Error.NoError, key
        r110.tight(key, item)
        r108.save(OUT/FILES[key], item)
        print(key, round(item.volume(), 1), 'mm3', np.round(item.bounding_box(), 2).tolist(), flush=True)
        made[key] = r108.load(OUT/FILES[key])
    return old, made


def check(old, made):
    """Reads the saved parts back. Nominal reference parts, no measured play."""
    sc, key = Scene(PRIOR, 'pin_hinge'), Scene(PRIOR, 'key')
    body = made['carrier']
    vol = lambda a, b: max((a ^ b).volume(), 0.)
    gap = lambda a, b: round(a.min_gap(b, 9.), 3)
    moves = placements(key.at('battery', index=len(key.mod['steps'])-1))
    at = lambda k: sc.at(k).transform(moves[k][:3])
    board, plug, caps = at('sensor'), at('connector')+at('gravity_plug'), at('clip_left')+at('clip_right')
    cell = key.at('battery', index=len(key.mod['steps'])-1).transform(moves['battery'][:3])
    case, plunger = sc.at('switch'), sc.at('plunger')

    # Kept parts. Only the plate corners under the wings and the spike went.
    # The R125 mesh carries hairline slits, so look at each differing piece
    # and at sections, rather than at one total.
    for name, zone in dict(keys=box((-36, -22, -8), (36, 8.15, 20)), left_rest=box((-31, 8.35, -8), (-6, 14.1, 6.3)),
                           right_rest=box((14.31, 8.35, -8), (31, 15., 6.3)), front_grip=box((-5.6, 8.4, -6), (5.6, 19.0, 4.7))).items():
        bits = [b for d in (old-body, body-old) for b in (d ^ zone).decompose()]
        worst = max(((abs(b.volume()), np.round(b.bounding_box(), 2).tolist()) for b in bits), default=(0., None))
        plan = max(((old.slice(z) ^ zone.slice(z)) ^ (body.slice(z) ^ zone.slice(z))).area()-(old.slice(z) ^ zone.slice(z)).area() for z in np.arange(-4.5, 12.2, .37))
        flat = max(abs((old.slice(z) ^ zone.slice(z)).area()-(body.slice(z) ^ zone.slice(z)).area()) for z in np.arange(-4.5, 12.2, .37))
        print('unchanged', name, 'largest differing piece', round(worst[0], 3), worst[1], 'worst section', round(max(flat, abs(plan)), 4), 'mm2')
        assert worst[0] < .12 and max(flat, abs(plan)) < .06, name
    grip = box((-5.6, 24.4, -6), (5.6, 31.0, 4.9))
    assert abs((body ^ grip).volume()-(rear_grip(old) ^ grip).volume()) < .5
    tube = M.cylinder(90., 4., 4., 128).rotate((90, 0, 0)).translate((0, 60, 0))
    assert vol(tube, wings()+holder()+arms()+rests()) == 0

    # Press square, then with the thumb at a side and the caps taking up the play.
    lean = np.degrees(np.arcsin((HEAD-LIP)/(CX+10.30)))
    for tilt in (0, -lean, lean):
        first = turn(-tilt, 1, (np.sign(tilt)*10.30, 0, SEAT))
        for s in (0., .2, .4, .6, .809):
            m = (press(s)@first)[:3]
            b, o, c, p = (k.transform(m) for k in (board, made['button'], caps, plug))
            row = dict(board_to_case=gap(b, case), oval_to_case=gap(o, case), plug_to_holder=gap(p, body), plug_to_cell=gap(p, cell))
            print('press', round(tilt, 2), s, round(np.degrees(np.arctan(s/LEVER)), 2), row)
            assert vol(b, body) < .001 and (tilt or vol(c, body) < .001) and min(row.values()) > .015
            assert tilt or (o.min_gap(plunger.translate((0, 0, -s)), 1.) < .02 and vol(o, plunger.translate((0, 0, -s))) < .002)
    bare = lambda extra: turn(np.degrees(np.arctan((TAPE+OVAL_THICK+extra)/LEVER)), 0, (0, AXIS, SEAT))[:3]
    print('without the oval the board meets the case after', next(round(float(s), 2) for s in np.arange(.3, 1., .01) if (board+at("electrode")).transform(bare(s)).min_gap(case, 5) < .005))
    for deg in (1., 2., 2.95):
        m = lifted(deg)[:3]
        assert vol(board.transform(m), body) < .001 and vol(caps.transform(m), body) < .001 and plug.transform(m).min_gap(body, 5) > .4
    assert vol(board.transform(lifted(3.3)[:3]), body) > .05
    print('lift at the button', round((CY+FLAT-PLUNGER_Y)*np.tan(np.deg2rad(LIFT)), 2))

    # Fitting order. The board drops over both posts, then the caps slide on.
    assert max(vol(board.translate((0, 0, z)), body) for z in np.arange(0, 8, .1)) < .001
    assert max(vol(plug.translate((0, 0, z)), body) for z in np.arange(0, 14, .25)) < .001
    for k in ('clip_left', 'clip_right'):
        c = sc.at(k)
        for t in np.linspace(0, 1, 121):
            q = c.transform(travel(t)[:3]).translate((0, 0, LOWER))
            assert max(vol(q, body), vol(q, board)) < .001
        assert vol(c.translate((0, 0, LOWER+.5)), body) > .02 and vol(c.translate((0, -.55, LOWER)), board) > .02
    swing = next(d for d in np.arange(0, 3, .05) if vol(board.translate((0, -CY, 0)).rotate((0, 0, d)).translate((0, CY, 0)), body) > .0005)
    print('board can turn on the posts each way', round(float(swing), 2), 'deg')

    # The pouch never touches plastic, and the stop never touches the pouch.
    wire = sc.at('op1_wire')
    assert max(vol(cell.translate((x, 0, 0)), body+wire) for x in np.arange(0, 45, .5)) < .001
    print('cell to holder', gap(cell, body), 'to stop', gap(cell, made['cell_stop']))
    assert max(vol(made['cell_stop'].translate((0, 0, z)), board+plug) for z in np.arange(0, 20, .5)) < .001

    # The wired OP1 plug from below. It now needs a step forward above the deck.
    lead = sc.part('plug').transform(np.array(sc.mod['steps'][0]['samples'][0]['plug']).reshape(3, 4))
    base = lead.bounding_box()[2]
    route = [(0, z) for z in np.arange(-16, 11.4, .2)]+[(-y, 11.35) for y in np.arange(0, 1.75, .1)]+[(-1.7, z) for z in np.arange(11.35, 26, .2)]
    assert max(vol(lead.translate((0, y, z-base)), body) for y, z in route) < .001
    print('OP1 plug passes the arm at', round(min(lead.translate((0, y, z-base)).min_gap(arms(), 5) for y, z in route[::4]), 2))
    fresh = wings()+(holder()-cell_space())+arms()+board_posts()+rests()
    for mod in ('key', 'pin_hinge', 'dfr'):
        s = Scene(PRIOR, mod)
        for step in s.mod['steps']:
            for f in step['samples'][::2]:
                if 'carrier' not in f:
                    continue
                full = lambda k: np.vstack([np.array(f[k]).reshape(3, 4), [0, 0, 0, 1]])
                for k in ('socket_0', 'socket_2', 'switch_0', 'switch_2', 'board', 'housing', 'rounded_locator', 'connector_locator', 'switch', 'terminals'):
                    if k in f and k in s.mod['actors']:
                        assert vol(s.part(k).transform((np.linalg.inv(full('carrier'))@full(k))[:3]), fresh) < .001, (mod, step['title'], k)
    for x, way in ((-21, 1), (21, -1)):
        cap = box((x-8.3, -8.75, 14.47), (x+8.3, 8.75, 20.97)).translate((way*.6, 0, 0))
        assert cap.min_gap(body, 9) > 1.4 and cap.min_gap(board, 9) > .8

    for z in (12.2, 14, 16, 18, 19.4, 20., 21.5):
        q = body.slice(z) ^ mf.CrossSection.square((12, 40)).translate((4.0, 13.5))
        print('one arm at', z, round(q.area(), 1), 'mm2', np.round(q.bounds(), 2).tolist())
    print('R125 holder, paddle, bar and pins', round(sum(sc.at(k).volume() for k in ('carrier', 'cap', 'post_bar', 'hinge_pin', 'pin_clip', 'paddle_stop')), 0),
          'now', round(sum(k.volume() for k in made.values()), 0), 'mm3')


if __name__ == '__main__':
    check(*build())
