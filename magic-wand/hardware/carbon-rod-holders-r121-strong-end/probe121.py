"""Author's check of the exported R121 paddle: the touch end's load path, and the oval's reach through the click.

Geometry on nominal solids.  Nothing here measures a printed part, a real switch or a breaking force.
"""
from design121 import *
from check103 import gap, overlap
from check115 import key_stroke, openings
from offaxis111 import spindle, tilt

# The published drawing the switch model follows (Omron D2FC, see the R53 notes): heights above its base.
FREE_MAX, CLICK, CLICK_TOLERANCE, BODY = 7.35, 6.90, .20, 6.50
FULL = 1.1111                   # the guide's full stroke, 0.809 mm at the button
LIFT_LOW, LIFT_HIGH = [row['catch_deg'] for row in read(prior.OUT / 'fit.json')['hinge']['limits']]
SLACK = .22                     # hinge running room by design (R111), taken as a shift of the pin either way
RIDES = ('sensor', 'connector', 'clip_left', 'clip_right', 'post_bar', 'gravity_plug', 'sensor_lead', 'electrode')
FIXED = ('carrier', 'board', 'switch', 'rounded_locator', 'connector_locator', 'op1_wire', 'op1_tails', 'op1_barrels', 'sockets', 'plug', 'housing', 'terminals', 'paddle_stop', 'hinge_pin', 'pin_clip')

sc = Scene(NEW, 'pin_hinge')
new, old = sc.at('cap'), Scene(GUIDE, 'pin_hinge').at('cap')
switch, plunger, pivot = sc.at('switch'), sc.at('plunger'), spindle(sc)
fixed = {n: sc.at(n) for n in FIXED}
report = dict(paddle=sha(PADDLE), previous_paddle=sha(prior.PADDLE), physical_fit_verified=False)


def turned(shape, degrees, slip=(0., 0.)):
    """Positive presses the click end down.  Slip moves the hinge line within its running room."""
    a = np.radians(float(degrees))
    c, s = np.cos(a), np.sin(a)
    y, z = pivot
    return shape.transform([[1., 0., 0., 0.], [0., c, -s, y*(1.-c)+z*s+slip[0]], [0., s, c, z*(1.-c)-y*s+slip[1]]])


# ---------------------------------------------------------------- 1. only the touch end's frame has changed
added = new - old
lumps = [p for p in added.decompose() if p.volume() > 1e-3]
print('added', round(added.volume(), 2), 'removed', round((old - new).volume(), 6), [np.round(p.bounding_box(), 2).tolist() for p in lumps], flush=True)
assert (old - new).volume() < .01
basis, centre, half = axes(switch)
frame = np.c_[np.eye(3), [centre[0], centre[1], 0.]]
frame[:2, :2] = basis
work = box((-half - 2.2, -6.4, 12.), (half + 2.2, 6.4, 18.88)).transform(frame)      # the case, both guides and the oval
assert (added ^ work).volume() < 1e-6
report['changed'] = dict(added_mm3=round(added.volume(), 3), removed_mm3=round((old - new).volume(), 6), oval_and_guides_unchanged=True)


# ---------------------------------------------------------------- 2. sections across the paddle, each side on its own
def across(part, y):
    return part.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]]).slice(-float(y))


def props(section):
    """Area, second moment about the section's own middle, and bending modulus."""
    a = m = i = 0.
    for p in section.to_polygons():
        x, z, x2, z2 = p[:, 0], p[:, 1], np.roll(p[:, 0], -1), np.roll(p[:, 1], -1)
        c = x * z2 - x2 * z
        a, m, i = a + c.sum() / 2, m + ((z + z2) * c).sum() / 6, i + ((z * z + z * z2 + z2 * z2) * c).sum() / 12
    b = section.bounds()
    mid = m / a
    i -= m * m / a
    return float(a), float(i), float(i / max(b[3] - mid, mid - b[1]))


def side(part, y, sign, reach):
    s = across(part, y)
    lo, hi = sorted((sign * reach, sign * 11.))
    return props(s ^ type(s).square((hi - lo, 14.)).translate((lo, 7.)))


ys = np.round(np.arange(-7.2, 14.01, .1), 2)
report['sections'] = {}
for label, reach in (('whole side', .0), ('edge strip from |x| 7', 7.)):
    for sign, name in ((-1, 'left'), (1, 'right')):
        rows = {}
        for rev, part in (('R120', old), ('R121', new)):
            v = np.array([side(part, y, sign, reach) for y in ys])
            zone = (ys > -1.) & (ys < 14.)
            k = int(np.argmin(np.where(zone, v[:, 2], 9e9)))
            rows[rev] = dict(weakest_y=float(ys[k]), area_mm2=round(float(v[k, 0]), 2), second_moment_mm4=round(float(v[k, 1]), 2), modulus_mm3=round(float(v[k, 2]), 3),
                             at_the_old_gap={'y_%.1f' % y: [round(float(q), 2) for q in v[int(np.argmin(abs(ys - y)))]] for y in (7.0, 7.8, 8.6, 9.2, 10.)})
        report['sections'][f'{name}, {label}'] = rows
        print(name, label, rows, flush=True)
gapped = [report['sections'][f'{n}, whole side'] for n in ('left', 'right')]
assert min(r['R121']['modulus_mm3'] / r['R120']['modulus_mm3'] for r in gapped) > 4.

# The same paddle all the way back to the hinge, to see where its weakest place has gone.
far = np.round(np.arange(-1., 34., .25), 2)
for sign, name in ((-1, 'left'), (1, 'right')):
    v = np.array([side(new, y, sign, 0.) for y in far])
    k = int(np.argmin(v[:, 2]))
    row = dict(y=float(far[k]), area_mm2=round(float(v[k, 0]), 2), modulus_mm3=round(float(v[k, 2]), 3), r120_there_mm3=round(side(old, far[k], sign, 0.)[2], 3))
    report['sections'][name + ', weakest anywhere from the touch end to the hinge'] = row
    print(name, 'weakest anywhere', row, flush=True)

# ---------------------------------------------------------------- 3. does the oval work the button?
base, case_top, free_top = switch.bounding_box()[2], switch.bounding_box()[5], plunger.bounding_box()[5]
assert abs(case_top - base - BODY) < .002 and abs(free_top - base - FREE_MAX) < .002
local = np.eye(4)
local[:3] = post.b.board_matrix()
column = plunger.project().extrude(25.)
shell = switch - column
middle = np.mean(np.reshape(plunger.bounding_box(), (2, 3)), axis=0)


def press_face(part):
    """The oval without the guides, in the layers it prints in: the last one ends at 18.36."""
    top = part.transform(np.linalg.inv(local)[:3]) ^ box((-2.95, -4.40, 17.90), (2.95, 8.30, 19.10))
    layer = lambda at, low, high: top.slice(at).extrude(high - low).translate((0, 0, low))
    return post.b.to_world(layer(18.43, 18.36, 18.50) + layer(18.60, 18.50, 18.70) + layer(18.80, 18.70, prior.ROOF))


def solve(test, lo, hi):
    for _ in range(15):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if test(mid) else (lo, mid)
    return lo


assert overlap(new, plunger) < 1e-4 and gap(new, plunger) < .002        # touching at the free height, no preload
face = press_face(new)
touch = (turned(new, .05) ^ plunger).project().area()
report['reach'] = dict(rest_gap_mm=gap(new, plunger), rest_overlap_mm3=overlap(new, plunger), button_top_mm2=round(plunger.project().area(), 3), pressed_by_the_oval_after_0_04_mm_mm2=round(touch, 3), printed_face_rest_gap_mm=gap(face, plunger), cases=[])
worst = 0.
for roll in (-.35, 0., .35):
    for slip in ((0., 0.), (SLACK, 0.), (-SLACK, 0.), (0., SLACK), (0., -SLACK)):
        pose = lambda a: turned(face, a, slip).transform(tilt(np.array([middle[0], middle[1], case_top]), roll, 0.))
        height = lambda a: float((pose(a) ^ column).bounding_box()[2]) - case_top       # how far the button still stands out
        stop = solve(lambda a: gap(pose(a), shell) > .0002, 0., 2.)
        row = dict(roll_deg=roll, hinge_shift_yz=slip, button_out_when_the_face_meets_the_case_mm=round(height(stop), 3))
        for name, h in (('early', CLICK + CLICK_TOLERANCE), ('typical', CLICK), ('late', CLICK - CLICK_TOLERANCE)):
            a = solve(lambda q: height(q) > h - BODY, -1.5, 2.)
            row[name + '_click'] = dict(press_deg=round(a, 3), button_out_mm=round(h - BODY, 2), face_to_case_mm=gap(pose(a), shell))
        worst = max(worst, height(stop))
        report['reach']['cases'].append(row)
        print(row, flush=True)
report['reach'].update(worst_button_out_at_case_contact_mm=round(worst, 3), spare_after_the_latest_drawn_click_mm=round(CLICK - CLICK_TOLERANCE - BODY - worst, 3),
                       basis='Drawing of a comparable switch, not the fitted OP1 switch')
assert CLICK - CLICK_TOLERANCE - BODY - worst > .12
print({k: v for k, v in report['reach'].items() if k != 'cases'}, flush=True)
flush = solve(lambda q: float((turned(face, q) ^ column).bounding_box()[2]) > case_top, 0., 2.)
report['reach']['nothing_else_stops_it'] = {'angle_with_the_button_flush_deg': round(flush, 3)}
for n, s in fixed.items():
    if n != 'switch':
        report['reach']['nothing_else_stops_it'][n] = [gap(turned(old, flush), s), gap(turned(new, flush), s)]
print('others at flush: R120, R121', report['reach']['nothing_else_stops_it'], flush=True)

# ---------------------------------------------------------------- 4. the added plastic's own clearances
report['added_clearance'] = []
for degrees in (flush, FULL, 0., -LIFT_LOW, -LIFT_HIGH, -15., -30., -60., -90.):
    lump = turned(added, degrees)
    row = dict(press_deg=round(float(degrees), 3), nearest=sorted((gap(lump, s), n) for n, s in fixed.items())[:3])
    assert max(overlap(lump, s) for s in fixed.values()) < 1e-6 and row['nearest'][0][0] > .3, row
    report['added_clearance'].append(row)
    print(row, flush=True)
report['added_to_the_parts_it_carries'] = {n: [gap(added, sc.at(n)), overlap(added, sc.at(n))] for n in RIDES if n in sc.mod['actors']}
print('carried', report['added_to_the_parts_it_carries'], flush=True)
report['keys'] = dict(R120=key_stroke(GUIDE), R121=key_stroke(NEW))
print('keys', {r: {k: v['paddle_mm'] for k, v in d.items()} for r, d in report['keys'].items()}, flush=True)
report['slide_openings_unchanged'] = openings(GUIDE) == openings(NEW)
assert report['slide_openings_unchanged']

# ---------------------------------------------------------------- 5. built touch side down, nothing starts in the air
tops = [19.30, 19.10, 18.90, 18.70, 18.50, 18.36, 18.10] + [round(17.90 - .2 * k, 2) for k in range(13)]
loose, below = 0., None
for hi, lo in zip(tops, tops[1:]):
    here, was = new.slice((hi + lo) / 2), old.slice((hi + lo) / 2)
    if below is not None:
        fresh = (here - was).offset(-.02).offset(.02)
        loose = max(loose, (fresh - below.offset(.10)).area())
    below = here
report['print'] = dict(largest_unsupported_new_area_in_a_layer_mm2=round(loose, 4), first_layer_mm2=[round(old.slice(19.2).area(), 1), round(new.slice(19.2).area(), 1)])
print('print', report['print'], flush=True)
assert loose < .05

# Plan of the touch end near the bottom of the rails: # is R120, + is new.
for z in (18.3, 16.4, 15.4):
    a, b = old.slice(z), new.slice(z)
    print('plan at', z)
    for y in np.arange(-1.75, 12.3, .5):
        row = ''
        for x in np.arange(-10.75, 10.8, .25):
            dot = type(a).square((.02, .02)).translate((x, y))
            row += '#' if (a ^ dot).area() > 0 else '+' if (b ^ dot).area() > 0 else '.'
        print('%6.2f ' % y + row)
(OUT / 'author-motion.json').write_text(json.dumps(report, indent=1) + '\n')
