"""R105: R104 with a plain OP1 seat, an open-ribbed bridge, a narrower click tip and a little more room
round the paddle's two loops. Frame and keys as R104. Run this file to write exports/key-carrier.stl,
exports/models/Touch_Paddle-assembly.stl, exports/models/Lift_Stop_Bar-assembly.stl and
exports/design105.json. There is no bent-catch copy: the holder no longer has a catch.
Not sliced, printed or fitted.

1. The flat bridge behind the keys. Ethan: "this whole area here, isn't that like just random surface
   for no reason". Four arched windows are sunk into it from the top, two each side of a spine left
   over the rod, in front of and behind the strip the lift-stop bar slides on. Each keeps a 0.93 mm
   floor, so the leads and the battery under the deck stay covered.
2. The click tip. Ethan: "Is there any way of improving it so that's far away". It is a round-nosed
   ridge now, standing centred on the button at a full press. Its lowest strip is R93's own click
   land, so the switch is pressed from the same height.
3. Under and round the two loops. Ethan: "the part that's sticking in where the slot goes through,
   touching the bottom bit. Could have more space around that". The pockets are 0.30 deeper and 0.20
   longer and wider on the three sides that can give it. They are not opened through: their floor is
   what keeps the battery, the leads and a fingertip away from the loops.
4. The OP1 board's seat. Ethan: "is this whole groove bumpiness stuff even doing anything? Because we
   use the cylinders to hold it in place ... Maybe it can have like a slight slot indentation so the
   OP1 like is a bit guided like as it is now, but none of this complex machinery to like hold it
   clipping in place". R91's side finger, its hook, its run-in and the trench it bent in are gone.
   The deck runs flat up to 0.30 mm from the board's left edge, so the board sits in a shallow step.
   The two posts through its holes hold it, as they already located it.
The bar, the ears, the hinge seat, both posts and their sockets, the seat's height and the three
socket holes are R104's. — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design100 as r100
import design103 as r103
import design104 as r104
import click104 as c104

b, mf, r95 = r100.b, r100.mf, r100.r95
HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
MODELS = OUT / 'models'
DECK_TOP, DECK_UNDER, SEAT = r100.DECK_TOP, r100.DECK_UNDER, float(r95.SEAT)      # 11.12, 7.27, 10.20
AXIS, PIN_Z = r100.AXIS, r100.PIN_Z
ROUND = mf.JoinType.Round
PRESS = c104.PRESS

# ------------------------------------------------------------------ 1. the bridge: four arched windows
# In the holder's print (hinge end down) each window's point is its top, two 45 degree slopes, and its floor is an upright skin.
SPINE = 0.60                     # half the rib left over the rod, between the two windows of a pair
RAIL = 6.20                      # each window's outer side: 1.30 of deck is left to the loop's pocket
WINDOW_FLOOR = 8.20              # 0.93 of deck is left under each window
WINDOWS = ((27.00, 24.10), (36.60, 34.60))       # (base, where the 45 degree roof starts) for the pair in front of the bar's strip and the pair behind
#                                  The bar's strip (Y 27.0 to 31.8) stays whole: the bar's forked tip slides on it from ear to ear.
#                                  Behind the rear pair 1.65 is left to the hinge trough. Nothing is cut outside X 7.3, where the hinge cheeks root.
WINDOW_ROUND = 0.40

# ------------------------------------------------------------------ 2. the click tip
TIP_R, TIP_HALF = 0.35, 0.85     # a round nose of this radius, its straight length +-0.85 along the button's long way (the button is 2.90 by 1.20)
TIP_SUNK = 0.05                  # the nose is drawn this far below R93's click land, so its lowest strip is that land itself, 0.36 wide
TIP_AT = (-0.032, 0.085)         # board frame, at rest. A full press carries the tip 0.09 toward the front; it starts that much behind the
#                                  button's middle so it is on the middle when the button is nearly flush with its case
TIP_FOOT = 0.65                  # half width of the ridge where it joins the roof

# ------------------------------------------------------------------ 3. the pockets under the two loops
POCKET = dict(x=(7.50, 10.95), y=(25.60, 33.40), floor=8.00)     # R104: x 7.70, y 25.80 to 33.20, floor 8.30. The outer side stops at the ear

# ------------------------------------------------------------------ 4. the OP1 board's left side
GUIDE = 0.30                     # the deck stops this far from the board's edge: guided, not gripped


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


# ------------------------------------------------------------------ the paddle
def tip(body):
    """What is kept of the roof over the button (assembly frame), measured on R93's land before the roof is lifted."""
    def land(u, v):
        return float((b.to_world(b.box(u - .03, u + .03, v - .03, v + .03, 17.5, 19.6)) ^ body).bounding_box()[2])

    du, dv = TIP_AT
    ends = [(du - TIP_HALF, dv), (du + TIP_HALF, dv)]
    heights = [land(u, v) for u, v in ends]
    assert all(18.34 < h < 18.37 for h in heights), heights
    balls = [mf.Manifold.sphere(TIP_R, 64).translate((u, v, h - TIP_SUNK + TIP_R)) for (u, v), h in zip(ends, heights)]
    foot = b.box(du - TIP_HALF - TIP_FOOT, du + TIP_HALF + TIP_FOOT, dv - TIP_FOOT, dv + TIP_FOOT, 19.15, 19.25)
    return b.to_world(mf.Manifold.batch_hull(balls + [foot])), heights


def paddle():
    body = r100.paddle() - r100._both(b.box(8.55, 10.09, 26.60, 32.19, 9.60, 14.75))      # as R103 and R104
    body = r100._join(r100._join(body, c104.loops()), r103.lip())
    keep, heights = tip(body)
    c104.click_face = lambda: keep                      # R104's roof cut, keeping this instead of R104's flat face
    body = c104.roof_cut(body)
    ends, _ = c104.barrel_cut(body)
    body = c104.keep_largest(body - ends, 'paddle')
    assert body.status() == mf.Error.NoError
    low = (body ^ b.to_world(b.box(-1.6, 1.6, -0.6, 0.8, 17.5, 18.6))).bounding_box()
    return body, dict(land_at_the_two_ends_z=[round(h, 4) for h in heights], lowest_point_z=round(float(low[2]), 4))


# ------------------------------------------------------------------ the holder
def op1_seat(body):
    """Ethan: "none of this complex machinery to like hold it clipping in place". R91's finger, hook and run-in come out,
    and the trench they bent in is filled: flat deck up to GUIDE from the board's left edge, and under that edge a floor
    0.12 below the seat, so the board bears exactly where it did. The posts, their sockets and snaps are not touched."""
    base = r95.base
    left, right = r95.CATCH_A - 1.03, -2.70                                    # the trench's two walls, board frame u
    mouth, root, floor = base.CATCH_HEAD - 1.55, base.CATCH_ROOT, base.CATCH_BOTTOM - 0.73      # -7.55, 6.00, 7.82
    outline = np.asarray(base.specimen.specimen_outline(), float)
    foot = mf.CrossSection([outline])
    assert foot.area() > 100.0
    edge = float(outline[(outline[:, 1] > -8.6) & (outline[:, 1] < 9.4), 0].min())           # the board's straight left edge
    assert abs(edge + 3.20) < 0.02, edge
    wall, low = edge - GUIDE, floor - 0.30
    # The finger, its hook and its run-in: everything standing in the trench, 0.02 clear of its walls and floor.
    body = body - b.to_world(b.box(left + .02, right - .02, mouth + .02, root - .02, floor + .02, 13.0))
    here = r100.stock.frame(body ^ b.box(-16, 4, -16, 10, 5, 14))
    beside, under = r104.section_yz(here, left - 0.35), r104.section_yz(here, right + 0.01)
    # Deck side: full height, rounding over at the front as the deck beside it does, and sloping down at 45 degrees onto
    # the finger's old root (seat height), which stays. In the print that slope is what the deck above it grows from.
    deck = r104.rect(-6.5, root + .30, low, DECK_TOP) + (beside ^ r104.rect(mouth - .60, -6.49, low, DECK_TOP))
    deck = deck ^ mf.CrossSection([[(-20., low - 1), (root + .30, low - 1), (root + .30, SEAT - .30), (root - (DECK_TOP + .5 - SEAT), DECK_TOP + .5), (-20., DECK_TOP + .5)]])
    # Board side: whatever stands just inside the trench's right wall, carried across, and no higher than 0.12 under the
    # board. So the lower post's counterbore and anything else open at that wall stay open.
    shelf = under ^ r104.rect(mouth - .02, root + .30, low, SEAT - 0.12)
    fill = r104.along_x(deck, left - .30, wall + .20) + r104.along_x(shelf, wall + .10, right + .01)
    fill -= mf.Manifold.extrude(foot.offset(GUIDE, ROUND), 3.0).translate((0., 0., SEAT - 0.12))       # the board's own step, GUIDE all round its edge
    # R91's tapered groove in front of the trench, level with the tongue beside it.
    middle = (left + right) / 2
    groove = mf.CrossSection([[(left, mouth + .08), (middle - .04, mouth - 3.6), (middle + .04, mouth - 3.6), (right, mouth + .08)]]) ^ r104.rect(-10., 0., -9.45, mouth + .30)
    fill += mf.Manifold.extrude(groove.offset(0.25, ROUND), 9.18 - low).translate((0., 0., low))
    before = float(body.volume())
    body = r100._join(body, b.to_world(fill))
    added = float(body.volume()) - before
    body = body - b.to_world(b.box(-7.0, -2.40, -12.0, 9.6, DECK_TOP, 12.9))          # the old retainer's film on the deck here, which R104 left for the catch's sake
    return body, dict(filled_mm3=round(added, 2), deck_stops_at_u_mm=round(wall, 3), board_edge_u_mm=round(edge, 3), guide_clearance_mm=GUIDE,
                      under_the_edge_z_mm=round(SEAT - 0.12, 2), seat_z_mm=SEAT)


def windows():
    """The four windows (assembly frame). Each is a flat-based arch with its point toward the keys."""
    mid = (SPINE + RAIL) / 2
    shapes = []
    for base, shoulder in WINDOWS:
        arch = mf.CrossSection([[(SPINE, base), (SPINE, shoulder), (mid, shoulder - (RAIL - SPINE) / 2), (RAIL, shoulder), (RAIL, base)]])
        arch = arch.offset(-WINDOW_ROUND, ROUND).offset(WINDOW_ROUND, ROUND)
        shapes.append(mf.Manifold.extrude(arch, DECK_TOP + 0.5 - WINDOW_FLOOR).translate((0., 0., WINDOW_FLOOR)))
    return r100._both(b.union(shapes))


def holder():
    assert digest(r104.SOURCE) == r104.SOURCE_SHA and c104.DECK_OPENINGS
    clean, _ = r104.clean(b.load(r104.SOURCE))
    c104.POCKET = POCKET
    body, grid = c104.holder(clean)                     # R104's holder: its pockets (now POCKET) and its three deck diamonds
    assert len(grid['best_grid']['at_xy_mm']) == 3, grid
    body, seat = op1_seat(body)
    cut = windows()
    full = float(cut.volume()) - float((cut ^ b.box(-20, 20, 0, 60, DECK_TOP, 20)).volume())
    before = float(body.volume())
    body = body - cut
    removed = before - float(body.volume())
    assert removed > 0.985 * full, (removed, full)      # the bridge was solid where the windows are
    # A side cavity of the old trench (board frame u -6.5 to -5.3, v -4.5 to -1, z 7.3 to 9.55) opened only into the trench,
    # so the fill closes it in. A closed bubble is nothing to keep: it is filled solid, and said so.
    pieces = sorted(body.decompose(), key=lambda s: -abs(s.volume()))
    bubbles = [round(float(s.volume()), 3) for s in pieces[1:] if abs(s.volume()) > 1e-3]
    assert all(-6.0 < v < 0.0 for v in bubbles) and len(bubbles) <= 1, bubbles
    return pieces[0], dict(op1_seat=seat, windows_removed_mm3=round(removed, 1), deck_diamonds_at_xy_mm=grid['best_grid']['at_xy_mm'],
                           closed_cavities_filled_mm3=[-v for v in bubbles], cleaned_r104_mm3=round(float(clean.volume()), 1))


def export():
    MODELS.mkdir(parents=True, exist_ok=True)
    hold, hold_facts = holder()
    pad, pad_facts = paddle()
    stop = c104.bar()
    path = OUT / 'key-carrier.stl'
    r95.save_carrier(path, hold)
    written = {path.name: dict(sha256=digest(path), volume_mm3=round(float(hold.volume()), 2))}
    for name, shape in (('Touch_Paddle', pad), ('Lift_Stop_Bar', stop)):
        dest = MODELS / (name + '-assembly.stl')
        b.save_closed(dest, shape)
        written['models/' + dest.name] = dict(sha256=digest(dest), volume_mm3=round(float(shape.volume()), 2))
    full = lambda s, dx=0.: r100.rotate(s, PRESS + c104.PAST).translate((dx, 0., 0.))
    ribs = pad ^ b.box(-11, 11, c104.LOOP_Y[0] - 0.1, c104.LOOP_Y[1] + 0.1, 8, 15.2)
    here = hold ^ b.box(-15, 15, 22, 36, 6, 16)
    drift = (18.35 - PIN_Z) * np.sin(np.radians(PRESS))
    report = dict(
        revision='R105', physical_fit_verified=False, sliced=False, written=written, no_bent_catch_copy='the holder has no catch',
        holder=dict(hold_facts, pockets=POCKET, floor_left_under_a_pocket_mm=round(POCKET['floor'] - DECK_UNDER, 2),
                    windows=dict(spine_half_mm=SPINE, outer_x_mm=RAIL, floor_z_mm=WINDOW_FLOOR, floor_left_mm=round(WINDOW_FLOOR - DECK_UNDER, 2), base_and_shoulder_y_mm=WINDOWS,
                                 bar_strip_kept_y_mm=[WINDOWS[0][0], WINDOWS[1][1] - (RAIL - SPINE) / 2])),
        paddle=dict(pad_facts, tip=dict(nose_radius_mm=TIP_R, straight_half_length_mm=TIP_HALF, sunk_into_land_mm=TIP_SUNK, at_rest_board_uv_mm=TIP_AT,
                                        flat_strip_width_mm=round(2 * float(np.sqrt(TIP_R ** 2 - (TIP_R - TIP_SUNK) ** 2)), 2), forward_drift_at_full_press_mm=round(float(drift), 3)),
                    everything_else='R104'),
        bar='R104, unchanged',
        local=dict(loops_to_holder_mm=dict(at_rest=c104.near(ribs, here), full_press_and_past=c104.near(full(ribs), here),
                                           and_0p25_sideways=min(c104.near(full(ribs, c104.SIDE), here), c104.near(full(ribs, -c104.SIDE), here))),
                   paddle_into_holder_mm3=dict(at_rest=round(float((pad ^ hold).volume()), 5), full_press_and_past=round(float((full(pad) ^ hold).volume()), 5)),
                   bar_into_holder_mm3=round(float((stop.translate((0., 0., 0.01)) ^ hold).volume()), 5)),
        source_sha256={'design105.py': digest(Path(__file__)), 'click104.py': digest(Path(c104.__file__)), 'design104.py': digest(Path(r104.__file__))})
    (OUT / 'design105.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    for key in ('written', 'holder', 'paddle', 'local'):
        print(key, made[key], flush=True)
