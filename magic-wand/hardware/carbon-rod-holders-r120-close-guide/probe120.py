"""Author's motion check of the exported R120 paddle: side play, lift, press face and service swing.

Geometry on nominal solids.  The angles come from the assembled guide, not from a fitted part.
"""
from design120 import *
from check103 import gap, overlap
from offaxis111 import spindle, tilt

LIFT_LOW, LIFT_HIGH = [row['catch_deg'] for row in read(prior.HERE / 'exports/fit.json')['hinge']['limits']]
FULL = 1.1111                   # the guide's full click, 0.809 mm at the button


def turned(shape, pivot, degrees):
    """Positive presses the click end down."""
    a = np.radians(float(degrees))
    c, s = np.cos(a), np.sin(a)
    y, z = pivot
    return shape.transform([[1., 0., 0., 0.], [0., c, -s, y*(1.-c)+z*s], [0., s, c, z*(1.-c)-y*s]])


def split(part, switch):
    """What stands beside the switch case, left and right of it, in world coordinates."""
    basis, centre, _ = axes(switch)
    to = np.c_[np.eye(3), [centre[0], centre[1], 0.]]
    to[:2, :2] = basis
    slab = [box((s*4.4-2.0, -4.6, 11.), (s*4.4+2.0, 4.2, 17.9)).transform(to) for s in (-1., 1.)]
    return [part ^ s for s in slab]


def play(part, switch, pivot, degrees, others):
    """Sideways room at the button, swinging about the middle of the pin until something meets."""
    posed = turned(part, pivot, degrees)
    axis, reach, out = np.array([0., *pivot]), pivot[0] + 3.819, []
    for side in (-1., 1.):
        def meets(angle):
            moved = posed.transform(tilt(axis, 0., side*angle))
            return [n for n, s in dict(others, switch=switch).items() if overlap(moved, s) > 1e-5]
        lo, hi = 0., 2.6
        for _ in range(11):
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if meets(mid) else (mid, hi)
        out.append((round(float(np.radians(lo)) * reach, 3), meets(hi)[:2]))
    return out


sc = Scene(NEW, 'pin_hinge')
switch, pivot, new = sc.at('switch'), spindle(sc), sc.at('cap')
fixed = {n: sc.at(n) for n in ('carrier', 'board', 'rounded_locator', 'connector_locator', 'op1_wire', 'op1_tails', 'op1_barrels', 'sockets', 'plug', 'housing', 'terminals')}
left, right = split(new, switch)
report = dict(paddle=sha(PADDLE), physical_fit_verified=False, lift_with_the_slide_in_deg=[LIFT_LOW, LIFT_HIGH], stations=[])
for degrees in (FULL, .55, 0., -1., -2., -3., -4., -LIFT_LOW, -LIFT_HIGH, -8., -12., -20., -30.):
    pair = [turned(s, pivot, degrees) for s in (left, right)]
    low = [float(s.bounding_box()[2]) for s in pair]
    row = dict(press_deg=degrees, left_right_gap_mm=[gap(s, switch) for s in pair], still_beside_case_mm=round(17.5 - max(low), 2),
               guides_to_other_parts_mm=min((gap(pair[0] + pair[1], s), n) for n, s in fixed.items()), paddle_inside_switch_mm3=round(overlap(turned(new, pivot, degrees), switch), 6))
    report['stations'].append(row)
    print(row, flush=True)

report['side_play_at_the_button_mm'] = {}
for rev in (95, 118, 119, 120):
    view = Scene(next(H.glob(f'carbon-rod-holders-r{rev}-*/exports/assembly-guide.json')), 'pin_hinge')
    part, pin, near = view.at('cap'), spindle(view), {'carrier': view.at('carrier')}
    row = {str(d): play(part, view.at('switch'), pin, d, near) for d in ((FULL, .55, 0., -1.5, -3., -4.5) if rev > 111 else (0.,))}
    report['side_play_at_the_button_mm']['R%d' % rev] = row
    print('side play R%d' % rev, row, flush=True)


def press_face(part, printed=False):
    """Only what presses the button, without the guides.  Printed: the same thing in real layers, touch side down."""
    top = part.transform(np.linalg.inv(local)[:3]) ^ box((-2.95, -4.40, 17.90), (2.95, 8.30, 19.10))
    if printed:
        layer = lambda at, low, high: top.slice(at).extrude(high - low).translate((0, 0, low))
        top = layer(18.43, 18.36, 18.50) + layer(18.60, 18.50, 18.70) + layer(18.80, 18.70, ROOF)
    return post.b.to_world(top)


def meets_case(part, view, roll):
    """How far the button still stands out of its case when the press face first touches the case."""
    pin, plunger = spindle(view), view.at('plunger')
    column = plunger.project().extrude(25.)
    shell = view.at('switch') - column
    x, y = np.mean(np.reshape(plunger.bounding_box(), (2, 3)), axis=0)[:2]
    pose = lambda a: turned(part, pin, a).transform(tilt(np.array([x, y, 17.5]), roll, 0.))
    lo, hi = 0., 2.
    for _ in range(14):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if gap(pose(mid), shell) > .0002 else (lo, mid)
    return round(float((pose(lo) ^ column).bounding_box()[2]) - 17.5, 3)


local = np.eye(4)
local[:3] = post.b.board_matrix()
report['button_still_out_when_the_face_meets_the_case_mm'] = {}
for rev in (95, 103, 118, 119, 120):
    view = Scene(next(H.glob(f'carbon-rod-holders-r{rev}-*/exports/assembly-guide.json')), 'pin_hinge')
    assert np.allclose(view.at('switch').bounding_box(), switch.bounding_box(), atol=.002)
    row = {name: {str(roll): meets_case(press_face(view.at('cap'), printed), view, roll) for roll in (-.35, 0., .35)}
           for name, printed in (('drawn', False), ('layered', True)) if rev > 111 or not printed}
    report['button_still_out_when_the_face_meets_the_case_mm']['R%d' % rev] = row
    print('face meets case R%d' % rev, row, flush=True)
face = new.transform(np.linalg.inv(local)[:3])
# What the slicer sees, print layers counted from the touch side at 19.30.
for z in (18.80, 18.60, 18.43, 17.0, 14.0, 13.2, 12.9):
    print('layer at', z, [(np.round(s.bounds(), 2).tolist(), round(s.area(), 2)) for s in (face ^ box((-5.6, -3., 12.), (5.6, 6.6, 18.95))).slice(z).decompose()])
(OUT / 'author-motion.json').write_text(json.dumps(report, indent=1) + '\n')
