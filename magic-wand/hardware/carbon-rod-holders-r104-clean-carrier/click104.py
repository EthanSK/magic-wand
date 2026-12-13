"""R104. Give the touch paddle free movement with the slide installed or removed.
Run this file to build the matched carrier, catch animation, touch paddle and slide.
CAD measurements cannot establish the force of the real switch.

R103 jammed when fitted. A possible contributor was the 0.27 mm gap
below the slide at its lowest position. The loop sill prints across an
opening, and any sag there takes up clearance. Hinge end contact, the
switch housing and the tight side pockets are independent risks.

What changes:
1. The two loops under the rails: bottom edge 0.52 under a bar lying on the deck, top edge 0.73 over
   a bar held up against the ears at a full press, thicker bottom, rounder corners.
2. The pockets in the deck for the loops: wider, longer and deeper (0.62 to 0.68 all round, 0.66
   under the loops at a full press).
3. The paddle's roof over the mouse switch: only a small face inside the button touches. Everything
   else over the switch's case is lifted clear, and the hood's inner faces stand further from it.
4. The barrel's two ends: the end collars 0.35 smaller in radius, and the shoulder beside each moved
   in, so neither rides on the holder's cradle. The pin carries the paddle.
5. The bar: R103's own, lying on the deck, 0.4 thinner between the loops, under the touch board's plug.
6. Only the unloaded patch beside the switch accepts a diamond grid.
   Leave both narrow strips supporting the thumb face intact.
The ears, the hinge seat, the pin bores and the posts are not touched.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design100 as r100
import design103 as r103
import design104 as r104

b, mf, r95 = r100.b, r100.mf, r100.r95
OUT = r104.OUT
MODELS = OUT / 'models'
DECK_TOP, DECK_UNDER = r100.DECK_TOP, r100.DECK_UNDER
PIVOT, AXIS, PIN_Z = r100.PIVOT, r100.AXIS, r100.PIN_Z
ROUND = mf.JoinType.Round
PRESS = 0.992                    # a full click, degrees about the pin (Astra's fitted figure)
PAST = 0.184                     # and 0.15 mm more at the switch, for follow-through
SIDE = 0.25                      # the paddle's play along the pin, each way, between the hinge cheeks

# ------------------------------------------------------------------ the bar
# Keep the slide-in lock with deliberate play. The bar rests on the
# deck and can rise 0.28 to the ears' slot roofs (12.60). Between the loops it is thinner on top, under the white plug.
BAR_Y = r100.BAR_Y                                       # 28.20 to 30.60
BAR_LOW = (DECK_TOP, DECK_TOP + 1.20)                    # lying on the deck: 11.12 to 12.32
BAR_RISE = 12.60 - BAR_LOW[1]                            # 0.28
BAR_WAIST, WAIST_X = 0.80, 7.50                          # thickness between the loops, and its half length before the 45 degree ramps

# ------------------------------------------------------------------ the two loops under the rails
# A loop broke in use. Keep a full-width 1.30 mm sill and rounded corners.
LOOP_X = (8.36, 10.33)           # as R103
LOOP_Y = (26.48, 32.52)          # R103's front; 0.20 longer behind, so the web behind the window stays 1.22
SILL = (9.30, 10.60)             # the slot bottom. Its top is 0.52 under the bar: the paddle's free lift there before the bar is met
WINDOW_Y = (27.70, 31.30)        # 0.50 in front of the bar and 0.70 behind
WINDOW_TOP = 13.60               # at a full press, 0.73 over a bar pushed up against the ears
LOOP_TOP = 15.67                 # into the rail, as R103
CORNER = 0.35
FRONT_RELIEF = 9.25              # as R103: the two-post bar still goes straight up past each loop's inner front corner
# ------------------------------------------------------------------ the pockets in the deck
POCKET = dict(x=(7.70, 10.95), y=(25.80, 33.20), floor=8.30)     # 1.03 of deck is left under each
# ------------------------------------------------------------------ the roof over the mouse switch
# Keep the paddle clear of the switch casing. At full press the old
# broad click land kissed the case all round the button. Only a face inside the button is kept.
CASE = (-2.903, 2.903, -4.45, 8.35, 17.50)               # the switch's case in the OP1 board frame (u, v) and its top, from its fitted box
CEILINGS = ((-8.75, -7.90, 18.90), (-7.90, 1.00, 19.10), (1.00, 9.00, 18.80))    # Y from, to, and the roof's underside there. In front of the
#                                  lip and behind it the paddle's top is 19.3 and 19.22, so 0.40 and 0.42 of skin is left; under the lip 1.39 or more
FACE = (1.00, 0.30, 18.35)       # the click face: half length and half width in the board frame, at this height. The button is 2.90 by 1.20, so the
#                                  face stays on it with the paddle 0.25 to either side and the 0.09 it moves forward in a press
FACE_SLOPE = 0.577               # its sides spread this much per mm of height: 60 degrees
HOOD_IN = (3.52, 9.00)           # the hood's inner faces, board frame: |u| and the rear wall's v. They were 3.40 and 8.85 with small nubs and a rounded
#                                  top corner standing further in, 0.28 to 0.36 from the case; now flat, 0.62 and 0.65 from it. The walls keep 1.08 and 1.05
# ------------------------------------------------------------------ the barrel's ends
COLLAR_R = 2.65                  # each end collar: was 3.00, 0.10 over the holder's cradle. The bore (1.81) keeps 0.84 of wall
STEP_BACK = 0.37                 # the barrel's 3.30 shoulder, 0.14 from the cradle's end, starts this much further in; below the pin only, where the cradle is
# ------------------------------------------------------------------ weight
# Keep weight down with regular diamond openings away from load paths.
# Through the plain deck left of the mouse switch, under the paddle: the only stretch of full, plain slab with nothing fixed to
# it above or below. Kept 2 mm from the OP1 catch's flex cut, out of the slit this revision closed, and off the key banks.
# Select the authored lightened variant only for a measurable savings in
# the matched slice with continuous bridges between adjacent openings.
DECK_OPENINGS = True
DECK_FIELD = (-12.40, -2.50, 5.00, 24.30)
DECK_LAND = 0.90                 # plain deck left round every opening, to any edge, rib or pocket
DECK_SIZES = ((2.00, 2.75), (1.75, 2.45), (1.50, 2.15))  # half diagonal and grid pitch tried; the ribs between openings are 1.06, 0.99 and 0.92
SPRING_ZONE = (-9.00, 3.00, -13.0, 12.0)                 # board frame: the catch finger, its two flex cuts and 2 mm beside them


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def keep_largest(shape, what):
    pieces = sorted(shape.decompose(), key=lambda s: -abs(s.volume()))
    assert all(abs(s.volume()) < 1e-3 for s in pieces[1:]), (what, [round(float(s.volume()), 4) for s in pieces[1:6]])
    return pieces[0]


def diamond(cx, cy, half, z0, z1):
    """A square on its corner: in the holder's print (rear face down) its roof is two 45 degree slopes."""
    return b.prism_xy([(cx + half, cy), (cx, cy + half), (cx - half, cy), (cx, cy - half)], z0, z1)


def plain_deck(part):
    """Where the deck is full, plain slab with nothing under it or on it, inside DECK_FIELD and off the kept places (XY outline)."""
    solid = part.slice(DECK_UNDER + 0.06)
    for z in np.arange(DECK_UNDER + 0.30, DECK_TOP - 0.03, 0.25):
        solid = solid ^ part.slice(float(z))
    under = (part.slice(5.0) + part.slice(5.8) + part.slice(6.6) + part.slice(7.1)).offset(0.30, ROUND)
    over = part.slice(DECK_TOP + 0.13) + part.slice(12.0) + part.slice(12.4)
    spring = b.to_world(b.box(*SPRING_ZONE, 0., 1.)).slice(0.5)
    closed_slit = r104.rect(-30., -11.20, -20., 9.60)
    return (solid - under - over - spring - closed_slit) ^ r104.rect(DECK_FIELD[0], DECK_FIELD[1], DECK_FIELD[2], DECK_FIELD[3])


def best_grid(plain):
    """The diagonal grid of diamonds that opens the most of the plain deck: size, origin and centres."""
    room = plain.offset(-DECK_LAND, ROUND)
    best = (0.0, None)
    for half, pitch in DECK_SIZES:
        square = lambda cx, cy: mf.CrossSection([[(cx + half, cy), (cx, cy + half), (cx - half, cy), (cx, cy - half)]])
        for ox in np.arange(DECK_FIELD[0], DECK_FIELD[0] + 2 * pitch - 1e-9, 0.25):
            for oy in np.arange(DECK_FIELD[2], DECK_FIELD[2] + 2 * pitch - 1e-9, 0.25):
                at = [(round(float(ox + m * pitch), 2), round(float(oy + n * pitch), 2)) for m in range(0, 6) for n in range(0, 10) if (m + n) % 2 == 0]
                at = [(cx, cy) for cx, cy in at if cx + half <= DECK_FIELD[1] and cy + half <= DECK_FIELD[3] and (square(cx, cy) - room).area() < 1e-6]
                if len(at) * 2 * half ** 2 > best[0] + 1e-9:
                    best = (len(at) * 2 * half ** 2, dict(half=half, pitch=pitch, origin=[round(float(ox), 2), round(float(oy), 2)], at_xy_mm=[list(c) for c in at]))
    return best[1]


# ------------------------------------------------------------------ the bar
def bar():
    low = r103.bar().translate((0., 0., BAR_LOW[0] - r100.BAR_Z[0]))
    top, waist = BAR_LOW[1], BAR_LOW[0] + BAR_WAIST
    reach = WAIST_X + (top - waist) + 0.2
    notch = mf.CrossSection([[(-WAIST_X, waist), (WAIST_X, waist), (reach, top + 0.2), (-reach, top + 0.2)]])
    return keep_largest(low - r100._along_y(notch, BAR_Y[0] - 1.5, BAR_Y[1] + 1.5), 'bar')


# ------------------------------------------------------------------ the paddle
def loops():
    rib = b.box(*LOOP_X, *LOOP_Y, SILL[0], LOOP_TOP)
    ring = r103.rounded_ring(*WINDOW_Y, SILL[1], WINDOW_TOP, CORNER)
    opening = mf.CrossSection([ring]).extrude(LOOP_X[1] - LOOP_X[0] + 1).transform([[0, 0, 1, LOOP_X[0] - .5], [1, 0, 0, 0], [0, 1, 0, 0]])
    relief = b.box(LOOP_X[0] - .2, FRONT_RELIEF, LOOP_Y[0] - .2, WINDOW_Y[0] + .08, SILL[0] - .2, LOOP_TOP + .2)
    return r100._both(rib - opening - relief)


def click_face():
    """The part of the roof that stays over the button: R93's own click land inside FACE, with 60 degree sides."""
    hl, hw, z = FACE
    at = lambda level: (hl + (level - z) * FACE_SLOPE, hw + (level - z) * FACE_SLOPE)
    (l0, w0), (l1, w1) = at(17.90), at(19.20)
    return b.to_world(mf.Manifold.batch_hull([b.box(-l0, l0, -w0, w0, 17.90, 17.91), b.box(-l1, l1, -w1, w1, 19.20, 19.21)]))


def roof_cut(body):
    """Inside the hood (its inner faces at HOOD_IN, open at the front) everything is taken out up to CEILINGS, but the click face."""
    inside = b.to_world(b.box(-HOOD_IN[0], HOOD_IN[0], CASE[2] - 4.0, HOOD_IN[1], 0., 1.)).slice(0.5)
    cut = b.union([mf.Manifold.extrude(inside ^ r104.rect(-20., 20., y0, y1), top - 12.0).translate((0., 0., 12.0)) for y0, y1, top in CEILINGS])
    return body - (cut - click_face())


def barrel_cut(body):
    """Where each end collar starts is found on the paddle (the barrel is 3.30 in radius inboard of it)."""
    part = body ^ b.box(6.5, 9.0, AXIS - 0.5, AXIS + 0.5, 8.5, 11.5)
    start = None
    for x in np.arange(6.90, 8.30, 0.02):
        col = part ^ b.box(x - .005, x + .005, AXIS - .03, AXIS + .03, 8.5, 11.5)
        if col.volume() > 1e-9 and float(col.bounding_box()[2]) > PIN_Z - 3.15:
            start = float(x)
            break
    assert start and 7.0 < start < 7.9, start
    turn = [[0, 0, 1, 0], [1, 0, 0, AXIS], [0, 1, 0, PIN_Z]]
    ring = lambda outer, x0, x1: (mf.Manifold.cylinder(x1 - x0, outer, outer, 96) - mf.Manifold.cylinder(x1 - x0, COLLAR_R, COLLAR_R, 96)).transform(turn).translate((x0, 0., 0.))
    collar = ring(3.20, start + 0.03, 9.2)
    shoulder = ring(3.80, start - STEP_BACK, start + 0.05) ^ b.box(0., 12., AXIS - 5., AXIS + 5., 0., PIN_Z + 0.90)     # the beams join the barrel above this, and stay joined
    return r100._both(collar + shoulder), start


def paddle():
    body = r100.paddle() - r100._both(b.box(8.55, 10.09, 26.60, 32.19, 9.60, 14.75))      # R100's fins, as R103 takes them off
    body = r100._join(r100._join(body, loops()), r103.lip())
    body = roof_cut(body)
    ends, start = barrel_cut(body)
    body = keep_largest(body - ends, 'paddle')
    assert body.status() == mf.Error.NoError
    return body, dict(collars_start_at_x_mm=round(start, 2))


# ------------------------------------------------------------------ the holder
def holder(clean):
    p = POCKET
    body = clean - r100._both(b.box(*p['x'], *p['y'], p['floor'], DECK_TOP + 3.0))
    part = body ^ b.box(-16., 0., 2., 27., 4., 14.)
    plain = plain_deck(part)
    grid = best_grid(plain)
    for cx, cy in grid['at_xy_mm'] if DECK_OPENINGS else []:
        slab = diamond(cx, cy, grid['half'], DECK_UNDER + 0.03, DECK_TOP - 0.02)
        assert (part ^ slab).volume() > 0.999 * slab.volume(), (cx, cy)                     # full slab all the way through, no hidden cavity
        body = body - diamond(cx, cy, grid['half'], DECK_UNDER - 0.5, DECK_TOP + 0.5)
    would = round(len(grid['at_xy_mm']) * 2 * grid['half'] ** 2 * (DECK_TOP - DECK_UNDER), 1)
    return keep_largest(body, 'holder'), dict(cut=DECK_OPENINGS, best_grid=grid, plain_deck_mm2=round(float(plain.area()), 1), each_mm2=round(2 * grid['half'] ** 2, 2), land_mm=DECK_LAND, would_remove_mm3=would)


# ------------------------------------------------------------------ a few local numbers
def near(a, c):
    return round(float(a.min_gap(c, 6.0)), 3)


def lift_until(paddle_shape, stop):
    lo, hi = 0.0, 8.0
    for _ in range(14):
        mid = (lo + hi) / 2
        if r100.rotate(paddle_shape, -mid).min_gap(stop, 3.0) > 0.005:
            lo = mid
        else:
            hi = mid
    return lo


def numbers(pad, stop, hold):
    arm = float(r100.ARMS['pad_middle'])
    here = hold ^ b.box(-15, 15, 22, 36, 6, 16)
    ribs = pad ^ b.box(-11, 11, LOOP_Y[0] - 0.1, LOOP_Y[1] + 0.1, 8, 15.2)
    full = lambda s, dx=0.: r100.rotate(s, PRESS + PAST).translate((dx, 0., 0.))
    high = stop.translate((0., 0., BAR_RISE))
    u0, u1, v0, v1, top = CASE
    case = b.to_world(b.box(u0, u1, v0, v1, 11., top))
    roof = (pad ^ b.box(-11, 11, -9, 9, 14, 22)) - click_face()                           # everything over the switch but the click face and its sloped sides
    hinge_pad = pad ^ r100._both(b.box(6.0, 8.40, AXIS - 4, AXIS + 4, 8, 12.0))
    hinge_hold = hold ^ r100._both(b.box(6.5, 8.58, AXIS - 5, AXIS + 5, 6, 12.4))
    touch, hard = lift_until(pad, stop), lift_until(pad, high)
    return dict(
        loops_to_holder_mm=dict(at_rest=near(ribs, here), full_press=near(full(ribs), here), full_press_and_0p25_sideways=min(near(full(ribs, SIDE), here), near(full(ribs, -SIDE), here))),
        bar_to_paddle_mm=dict(bar_low_at_rest=near(stop, pad), bar_low_full_press=near(stop, full(pad)), bar_high_full_press=near(high, full(pad)),
                              bar_high_full_press_sideways=min(near(high, full(pad, SIDE)), near(high, full(pad, -SIDE)))),
        bar_to_holder_mm=dict(low=near(stop, hold ^ b.box(-20, 20, 24, 35, 9, 15)), high_overlap_mm3=round(float((high ^ hold).volume()), 5)),
        roof_but_the_click_face_to_switch_case_mm=dict(at_rest=near(roof, case), full_press=near(r100.rotate(roof, PRESS), case), full_press_and_past=near(full(roof), case),
                                                       full_press_and_0p25_sideways=min(near(r100.rotate(roof, PRESS).translate((SIDE, 0., 0.)), case), near(r100.rotate(roof, PRESS).translate((-SIDE, 0., 0.)), case))),
        click_face_inside_the_button_mm=dict(along=round(1.45 - FACE[0], 2), across=round(0.60 - FACE[1], 2)),
        barrel_ends_to_cradle_mm=dict(at_rest=near(hinge_pad, hinge_hold), full_press=near(full(hinge_pad), hinge_hold)),
        free_lift=dict(bar_met_deg=round(touch, 2), bar_met_at_pad_middle_mm=round(arm * np.tan(np.radians(touch)), 2), stopped_deg=round(hard, 2), stopped_at_pad_middle_mm=round(arm * np.tan(np.radians(hard)), 2)),
        paddle_into_holder_mm3=dict(at_rest=round(float((pad ^ hold).volume()), 5), full_press_and_past=round(float((full(pad) ^ hold).volume()), 5)))


def export():
    MODELS.mkdir(parents=True, exist_ok=True)
    assert digest(r104.SOURCE) == r104.SOURCE_SHA
    clean, steps = r104.clean(b.load(r104.SOURCE))
    hold, deck_openings = holder(clean)
    pad, pad_facts = paddle()
    stop = bar()
    old_pad = r103.cradle()
    path = OUT / 'key-carrier.stl'
    r95.save_carrier(path, hold)
    release = r95.catch_release(OUT)
    stl = np.dtype([('normal', '<f4', (3,)), ('v', '<f4', (3, 3)), ('attr', '<u2')])
    read = lambda q: np.frombuffer(Path(q).read_bytes(), stl, offset=84)
    rest, bent = read(path), read(release)
    assert len(rest) == len(bent), 'the bent-catch copy has other triangles'
    move = np.linalg.norm(bent['v'].astype(float) - rest['v'].astype(float), axis=2)
    assert 0.6 < move.max() < 0.7 and (move > 0).sum() > 30, (float(move.max()), int((move > 0).sum()))
    written = {path.name: dict(sha256=digest(path), triangles=int(len(rest))), release.name: dict(sha256=digest(release), triangles=int(len(bent)), corners_moved=int((move > 0).sum()), largest_move_mm=round(float(move.max()), 4))}
    for name, shape in (('Touch_Paddle', pad), ('Lift_Stop_Bar', stop)):
        dest = MODELS / (name + '-assembly.stl')
        b.save_closed(dest, shape)
        written['models/' + dest.name] = dict(sha256=digest(dest), volume_mm3=round(float(shape.volume()), 2), box_mm=[round(float(v), 3) for v in shape.bounding_box()])
    report = dict(
        revision='R104', physical_fit_verified=False, sliced=False, written=written,
        holder=dict(from_the_cleaned_holder_mm3=round(float(clean.volume()), 2), final_mm3=round(float(hold.volume()), 2), pockets=POCKET, slab_left_under_a_pocket_mm=round(POCKET['floor'] - DECK_UNDER, 2),
                    deck_openings=deck_openings, ears='unchanged: slot Z 11.12 to 12.60', hinge_seat='unchanged'),
        paddle=dict(r103_mm3=round(float(old_pad.volume()), 2), r104_mm3=round(float(pad.volume()), 2), loops=dict(x=LOOP_X, y=LOOP_Y, bottom_z=SILL, window_y=WINDOW_Y, window_z=[SILL[1], WINDOW_TOP], corner_mm=CORNER),
                    roof_over_the_switch=dict(underside_by_y=CEILINGS, click_face_half_length_width_z=FACE, case_top_z=CASE[4], hood_inner_faces_u_v=HOOD_IN), collar_radius_mm=COLLAR_R,
                    shoulder_moved_in_mm=STEP_BACK, **pad_facts),
        bar=dict(fitted_pose='lying on the deck, as exported', z_mm=list(BAR_LOW), can_rise_mm=round(BAR_RISE, 2), waist=dict(thick_mm=BAR_WAIST, top_z=BAR_LOW[0] + BAR_WAIST, between_x_mm=[-WAIST_X, WAIST_X]), plan='R103, unchanged'),
        poses=dict(turn_about_yz_mm=[AXIS, PIN_Z], press_deg=PRESS, press_and_past_deg=round(PRESS + PAST, 3), sideways_mm=SIDE, bar_low_z0=BAR_LOW[0], bar_high_z0=round(BAR_LOW[0] + BAR_RISE, 2), lift='a negative turn; see free_lift'),
        numbers=numbers(pad, stop, hold), cleanup_steps=steps, source_sha256={'click104.py': digest(Path(__file__)), 'design104.py': digest(Path(r104.__file__))})
    (OUT / 'click104.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    for key in ('written', 'holder', 'paddle', 'bar', 'numbers'):
        print(key, made[key], flush=True)
