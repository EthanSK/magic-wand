"""R108 pin clip: what the exported clip measures, beside the R82 clip it replaces. Run after
design108.py; writes exports/clip108.json. Both clips are read back from their STL files and put
through the same measurements, so every R108 figure has its R82 figure next to it.

1. Section: how much plastic is left in the middle, over the slit or slots, and at the narrowest neck.
2. Catch: travel before the mouth holds the pin's waist, travel before the middle stops it, and how
   far each leg has to spring for the waist to pass.
3. Spring: a flat plane-stress grid model (0.02 mm squares) of each outline, opened by equal and
   opposite forces where the waist bears on the mouth. It gives the stiffness of the legs, where the
   outline strains most and by how much, and with a friction figure the push to fit and pull to remove.
   A second case pulls the clip off by its long grip end alone, the way a nail takes it out.
   The plastic's stiffness and friction are ASSUMED (below): forces scale with them, strains for a
   given opening do not. A sharp inside corner has no finite strain in such a model, so strains are
   also given averaged over 0.1 mm squares.
4. Installed: the clip in the holder beside the R105 paddle, R106 holder, the pin and the hardware
   meshes of the assembly guide: at rest, turned with the paddle through its travel, rocked as far
   as the paddle's slot lets it, pushed past home, and along the way in from behind.

Nothing here is a slice, a print or a claim of physical fit or strength.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design108 as n

mf = n.mf
ROUND = mf.JoinType.Round
HARDWARE = n.HERE.parent
PADDLE = HARDWARE / 'carbon-rod-holders-r105-touch-clearance' / 'exports' / 'models' / 'Touch_Paddle-assembly.stl'
CARRIER = HARDWARE / 'carbon-rod-holders-r106-socket-fit' / 'exports' / 'key-carrier.stl'
E, NU, MU = 2000., .38, .30      # ASSUMED for printed PETG: stiffness in MPa, Poisson's ratio, PETG on PETG friction
GRID, PATCH = .02, 5             # the model's squares, and the 5 x 5 squares (0.1 mm) strains are averaged over
R = n.WAIST_R
POSE = [[1, 0, 0, 0], [0, 0, 1, 26.63], [0, -1, 0, 53.]]         # clip file to holder: (x, z + 26.63, 53 - y)
PIN = (42.9, 12.7)               # the pin's line in the holder: Y, Z
TRAVEL = (-3.2, 1.05)            # the paddle's turn, degrees: lifted to its stop bar, and a little past a full click (1.011)
RIDERS = ('sensor', 'electrode', 'flat_electrode', 'connector', 'gravity_plug', 'sensor_lead', 'post_bar', 'clip_left', 'clip_right')   # these turn with the paddle
FIXED = ('switch', 'plunger', 'board', 'housing', 'plug', 'connector_locator', 'rounded_locator')


def profile(shape):
    """The clip's outline at mid thickness about the pin axis: (y across, z along, tips at -z)."""
    flat = shape.transform([[0, 1, 0, -n.AXIS], [0, 0, 1, -n.PIN_Z], [1, 0, 0, 0]])
    sec = flat.slice(0.)
    assert abs(sec.area() * n.T - shape.volume()) < .02, 'the clip is not one flat outline'
    assert len(sec.to_polygons()) == 1
    return sec


def runs(sec, at, along):
    """Plastic met along the line y = at (along 'z') or z = at (along 'y'): [(from, to)]."""
    e, k = 1e-3, 1 if along == 'z' else 0
    strip = mf.CrossSection.square((2 * e, 30.)).translate((at - e, -15.)) if k else mf.CrossSection.square((30., 2 * e)).translate((-15., at - e))
    return sorted((float(np.asarray(r)[:, k].min()), float(np.asarray(r)[:, k].max())) for r in (sec ^ strip).to_polygons())


def section_numbers(sec):
    middle = runs(sec, 0., 'z')[-1]
    over = [(y, runs(sec, y, 'z')[-1]) for y in np.arange(-1., 1.0001, .01)]
    least = min(over, key=lambda t: t[1][1] - t[1][0])
    legs = []
    for z in np.arange(-2.5, 4., .05):
        found = runs(sec, z, 'y')
        if len(found) < 2 or found[-1][0] <= 0 or found[0][1] >= 0:
            continue                             # above the slit or slots the two sides are one piece
        legs.append((float(z), found[-1][1] - found[-1][0], found[0][1] - found[0][0]))
    free = [row for row in legs if row[0] > 0]   # beside and above the pin, where a leg bends
    whole = lambda t: len(sec.offset(-t / 2, ROUND, 2., 32).to_polygons()) == 1
    hi = next(float(t) for t in np.arange(.02, 3., .02) if not whole(float(t)))      # thinnest place anywhere: shave the outline until it first parts
    lo = hi - .02
    for _ in range(6):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if whole(mid) else (lo, mid)
    return dict(middle_depth=round(middle[1] - middle[0], 3), middle_from_z=round(middle[0], 3), top_z=round(middle[1], 3),
                least_depth_over_the_cut=round(least[1][1] - least[1][0], 3), least_depth_at_y=round(float(least[0]), 2),
                thinnest_anywhere=round(lo, 3), legs_free_to_z=round(legs[-1][0] + .05, 2),
                leg_width_beside_the_pin=round(min(free, key=lambda r: abs(r[0]))[1], 3), leg_width_least_above_the_pin=round(min(min(r[1], r[2]) for r in free), 3),
                leg_width_at_its_root=round(min(legs[-8][1], legs[-8][2]), 3))


def outline_points(sec, step=.002):
    out = []
    for ring in sec.to_polygons():
        ring = np.asarray(ring)
        for a, c in zip(ring, np.roll(ring, -1, 0)):
            count = max(1, int(np.ceil(np.linalg.norm(c - a) / step)))
            out.append(a + (c - a) * np.linspace(0, 1, count, endpoint=False)[:, None])
    return np.concatenate(out)


def catch(sec):
    """The waist (a circle of radius R) drawn through the clip along its length. d is how far the
    waist is from home toward the tips; opening is how far one leg has to spring out to let it be there."""
    pts = outline_points(sec)
    leg = pts[(pts[:, 0] > .4) & (pts[:, 0] < 1.3) & (pts[:, 1] < .6)]
    d = np.arange(-.2, 3.7, .004)
    dz = leg[None, :, 1] + d[:, None]
    val = np.where(np.abs(dz) < R, np.sqrt(np.maximum(R * R - dz * dz, 0)) - leg[None, :, 0], -9.)
    at = val.argmax(1)
    opening = np.maximum(val.max(1), 0)
    slope = np.gradient(opening, d)
    held = opening > 1e-4
    # Force along the clip for each newton per mm of leg stiffness, both legs, with friction on the slope the waist climbs.
    out = np.where(held & (d > 0), 2 * opening * (slope + MU) / (1 - slope * MU), 0)
    into = np.where(held & (d > 0), 2 * opening * (-slope + MU) / (1 + slope * MU), 0)
    roof = pts[(np.abs(pts[:, 0]) < R - 1e-6) & (pts[:, 1] > .3)]
    point = lambda i: [round(float(v), 3) for v in leg[at[i]]]
    first = int(np.argmax(held & (d > 0)))
    return dict(mouth=round(2 * float(leg[leg[:, 1] < 0, 0].min()), 3), slot_beside_the_waist=round(2 * float(leg[np.abs(leg[:, 1]) < .1, 0].min()), 3),
                travel_before_the_mouth_holds=round(float(d[first]), 3), travel_before_the_middle_stops=round(float((roof[:, 1] - np.sqrt(R * R - roof[:, 0] ** 2)).min()), 3),
                leg_opening_to_pass=round(float(opening.max()), 3), bears_at=dict(pulling_off=point(out.argmax()), widest=point(opening.argmax()), pushing_on=point(into.argmax())),
                pull_off_mm=round(float(out.max()), 4), push_on_mm=round(float(into.max()), 4),
                work_to_pull_off_mm2=round(float(np.maximum(out, 0).sum() * (d[1] - d[0])), 4))


def inside(ring, pts):
    out = np.zeros(len(pts), bool)
    for (y0, z0), (y1, z1) in zip(ring, np.roll(ring, -1, 0)):
        if z0 != z1:
            out ^= ((z0 > pts[:, 1]) != (z1 > pts[:, 1])) & (pts[:, 0] < y0 + (pts[:, 1] - z0) * (y1 - y0) / (z1 - z0))
    return out


def window(field):
    """Sum of each square's PATCH x PATCH neighbourhood."""
    p = PATCH // 2
    total = np.pad(field, ((p + 1, p), (p + 1, p))).cumsum(0).cumsum(1)
    return total[PATCH:, PATCH:] - total[:-PATCH, PATCH:] - total[PATCH:, :-PATCH] + total[:-PATCH, :-PATCH]


def grid_model(sec, h=GRID):
    """The outline as squares of side h, numbered row by row along the clip so each row of corners only touches the next."""
    ring = np.asarray(sec.to_polygons()[0])
    (y0, z0), (y1, z1) = ring.min(0), ring.max(0)
    ny, nz = int(round((y1 - y0) / h)), int(round((z1 - z0) / h))
    centres = np.stack(np.meshgrid(y0 + (np.arange(ny) + .5) * h, z0 + (np.arange(nz) + .5) * h, indexing='ij'), -1)
    mask = inside(ring, centres.reshape(-1, 2)).reshape(ny, nz)
    seen = np.zeros_like(mask)
    seen[tuple(np.argwhere(mask)[0])] = True
    while True:                                  # the squares must be one piece, joined edge to edge
        grow = seen.copy()
        grow[1:] |= seen[:-1]
        grow[:-1] |= seen[1:]
        grow[:, 1:] |= seen[:, :-1]
        grow[:, :-1] |= seen[:, 1:]
        grow &= mask
        if grow.sum() == seen.sum():
            break
        seen = grow
    assert seen.sum() == mask.sum(), 'the squares are not one piece'
    i, j = np.nonzero(mask)
    node = lambda a, c: c * (ny + 1) + a
    conn = np.stack([node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)], 1)
    used, inverse = np.unique(conn, return_inverse=True)
    conn = inverse.reshape(-1, 4)
    nodes = np.stack([y0 + (used % (ny + 1)) * h, z0 + (used // (ny + 1)) * h], 1)
    start = 2 * np.searchsorted(used // (ny + 1), np.arange(nz + 2))
    dofs = np.stack([2 * conn, 2 * conn + 1], 2).reshape(-1, 8)
    # One square's stiffness (four corners, plane stress, n.T thick); the same for every square.
    law = E / (1 - NU * NU) * np.array([[1, NU, 0], [NU, 1, 0], [0, 0, (1 - NU) / 2]])
    ke, g = np.zeros((8, 8)), 1 / np.sqrt(3)
    for xi in (-g, g):
        for eta in (-g, g):
            dy, dz = .5 * np.array([-(1 - eta), 1 - eta, 1 + eta, -(1 + eta)]), .5 * np.array([-(1 - xi), -(1 + xi), 1 + xi, 1 - xi])
            b = np.zeros((3, 8))
            b[0, 0::2], b[1, 1::2], b[2, 0::2], b[2, 1::2] = dy, dz, dz, dy
            ke += b.T @ law @ b * .25 * n.T
    rows, cols, vals = np.repeat(dofs, 8, 1).ravel(), np.tile(dofs, (1, 8)).ravel(), np.tile(ke.ravel(), len(conn))
    br, bc = np.searchsorted(start, rows, 'right') - 1, np.searchsorted(start, cols, 'right') - 1
    parts = []
    for step in (0, 1):                          # terms within a row of corners, and from a row to the next
        pick = np.flatnonzero(bc - br == step)
        pick = pick[np.argsort(br[pick], kind='stable')]
        parts.append((rows[pick] - start[br[pick]], cols[pick] - start[bc[pick]], vals[pick], np.searchsorted(br[pick], np.arange(nz + 2))))
    return dict(h=h, mask=mask, cells=(i, j), centres=centres[i, j], nodes=nodes, dofs=dofs, start=start, parts=parts)


def solve(model, fixed, force):
    """Exact row-by-row elimination (block tridiagonal); numpy only. fixed: held freedoms; force: one column per case."""
    start = model['start']
    rows, size = len(start) - 1, np.diff(start)
    fixed = np.asarray(fixed)
    fb = np.searchsorted(start, fixed, 'right') - 1
    fl = fixed - start[fb]

    def block(step, j):
        lr, lc, v, cut = model['parts'][step]
        a, c = cut[j], cut[j + 1]
        return np.bincount(lr[a:c] * size[j + step] + lc[a:c], weights=v[a:c], minlength=size[j] * size[j + step]).reshape(size[j], size[j + step])

    def diag(j):
        a, held = block(0, j), fl[fb == j]
        a[held, :], a[:, held] = 0, 0
        a[held, held] = 1
        return a

    f = force.copy()
    f[fixed] = 0
    s, xs, ys = diag(0), [], []
    for j in range(rows):
        rhs = f[start[j]:start[j + 1]]
        if j == rows - 1:
            ys.append(np.linalg.solve(s, rhs))
            break
        link = block(1, j)
        link[fl[fb == j], :], link[:, fl[fb == j + 1]] = 0, 0
        both = np.linalg.solve(s, np.hstack([link, rhs]))
        xs.append(both[:, :size[j + 1]])
        ys.append(both[:, size[j + 1]:])
        s = diag(j + 1) - link.T @ xs[-1]
        f[start[j + 1]:start[j + 2]] -= link.T @ ys[-1]
    moved = np.zeros(force.shape)
    moved[start[rows - 1]:] = ys[-1]
    for j in range(rows - 2, -1, -1):
        moved[start[j]:start[j + 1]] = ys[j] - xs[j] @ moved[start[j + 1]:start[j + 2]]
    return moved


def strains(model, moved, away_from):
    """Largest stretch in the outline for the movement given: raw per square, and averaged over 0.1 mm."""
    u, h, mask, (i, j), at = moved[model['dofs']], model['h'], model['mask'], model['cells'], model['centres']
    parts = [(-u[:, 0] + u[:, 2] + u[:, 4] - u[:, 6]) / (2 * h), (-u[:, 1] - u[:, 3] + u[:, 5] + u[:, 7]) / (2 * h),
             (-u[:, 0] - u[:, 2] + u[:, 4] + u[:, 6] - u[:, 1] + u[:, 3] + u[:, 5] - u[:, 7]) / (2 * h)]
    stretch = lambda a, c, s: (a + c) / 2 + np.sqrt(((a - c) / 2) ** 2 + (s / 2) ** 2)
    share = np.maximum(window(mask.astype(float)), 1e-9)
    even = []
    for part in parts:
        field = np.zeros(mask.shape)
        field[i, j] = part
        even.append((window(field) / share)[i, j])
    keep = np.all([np.linalg.norm(at - np.asarray(p), axis=1) > .3 for p in away_from], 0)
    middle = keep & (np.abs(at[:, 0]) <= .6) & (at[:, 1] > R)
    out = {}
    for name, field in (('raw', stretch(*parts)), ('averaged', stretch(*even))):
        for where, choice in (('anywhere', keep), ('in_the_middle', middle)):
            best = np.flatnonzero(choice)[field[choice].argmax()]
            out[f'{name}_{where}'] = (float(field[best]), [round(float(v), 2) for v in at[best]])
    return out


def spring(sec, held, h=GRID):
    model = grid_model(sec, h)
    nodes = model['nodes']
    patch = lambda p, r=.07: np.flatnonzero(np.linalg.norm(nodes - np.asarray(p), axis=1) < r)
    nearest = lambda p: int(np.linalg.norm(nodes - np.asarray(p), axis=1).argmin())
    middle = runs(sec, 0., 'z')[-1]
    top, low = nearest((0., middle[1])), nearest((0., middle[0]))
    cases = list(held['bears_at'].items())
    force = np.zeros((2 * len(nodes), len(cases)))
    grips = []
    for c, (_, (y, z)) in enumerate(cases):
        right, left = patch((y, z)), patch((-y, z))
        assert len(right) > 2 and len(left) > 2
        force[2 * right, c], force[2 * left, c] = 1 / len(right), -1 / len(left)
        grips.append((right, left))
    # Held only against drifting: the forces balance each other.
    moved = solve(model, [2 * top, 2 * top + 1, 2 * low], force)
    out = dict(squares=int(len(model['cells'][0])))
    for c, (name, (y, z)) in enumerate(cases):
        right, left = grips[c]
        give = (moved[2 * right, c].mean() - moved[2 * left, c].mean()) / 2          # mm each leg opens per newton
        out[name] = dict(stiffness=1 / give, strain={key: (value / give, where) for key, (value, where) in strains(model, moved[:, c], [(y, z), (-y, z)]).items()})
    if h == GRID:
        # Taking it off by the long grip end alone: a nail under that end, the waist holding both mouth corners back.
        (y, z), shoulder = held['bears_at']['pulling_off'], runs(sec, 2.7, 'z')[-1][0]
        right, left, nail = patch((y, z)), patch((-y, z)), patch((2.7, shoulder), .12)
        force = np.zeros((2 * len(nodes), 1))
        force[2 * nail + 1, 0] = 1 / len(nail)
        moved = solve(model, np.concatenate([2 * right, 2 * right + 1, 2 * left + 1]), force)
        out['one_ended_pull'] = dict(strain=strains(model, moved[:, 0], [(y, z), (-y, z), (2.7, shoulder)]))
    return out


def mechanics(shape):
    sec = profile(shape)
    held = catch(sec)
    spr = spring(sec, held)
    coarse = spring(sec, held, 2 * GRID)
    pct = lambda pair, scale: dict(percent=round(100 * pair[0] * scale, 2), at_yz=pair[1])
    opening = held['leg_opening_to_pass']
    pull, push = spr['pulling_off']['stiffness'] * held['pull_off_mm'], spr['pushing_on']['stiffness'] * held['push_on_mm']
    return sec, dict(
        section_mm=section_numbers(sec), catch_mm=held,
        spring=dict(leg_stiffness_n_per_mm=round(spr['widest']['stiffness'], 2), on_the_coarser_grid=round(coarse['widest']['stiffness'], 2), squares=spr['squares'],
                    strain_for_each_0p1_mm_a_leg_opens={k: pct(v, .1) for k, v in spr['widest']['strain'].items()},
                    strain_as_the_waist_passes={k: pct(v, opening) for k, v in spr['widest']['strain'].items()},
                    pull_to_remove_n=round(pull, 2), push_to_fit_n=round(push, 2), work_to_remove_mj=round(spr['pulling_off']['stiffness'] * held['work_to_pull_off_mm2'], 3),
                    one_ended_pull_strain_per_newton={k: pct(v, 1.) for k, v in spr['one_ended_pull']['strain'].items()},
                    one_ended_pull_strain_at_the_pull_to_remove={k: pct(v, pull) for k, v in spr['one_ended_pull']['strain'].items()}))


def installed(new, old, travel):
    """The clips in the holder. travel: {name: (travel before the mouth holds, travel before the middle stops)}."""
    from check103 import actor, hinge, rest, solid, d
    turn = d.base.rotate                                           # about the pin's line; a positive turn is a press
    box = lambda x0, x1, y0, y1, z0, z1: mf.Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))
    gap = lambda a, c: round(float(a.min_gap(c, 5.)), 4)
    cut = lambda a, c: round(float((a ^ c).volume()), 6)
    place = lambda s: s.transform(POSE)
    near = box(-8, 8, 33, 60, 2, 24)
    paddle, carrier, pin = solid(PADDLE) ^ near, solid(CARRIER) ^ near, actor('hinge_pin')
    riders, fixed, missing = {}, {}, []
    for group, names in ((riders, RIDERS), (fixed, FIXED)):
        for name in names:
            try:
                group[name] = actor(name)
            except Exception:
                missing.append(name)
    guide_clip = actor('pin_clip')
    waist = (pin ^ box(-.74, .74, 0, 80, 0, 40)).bounding_box()
    out = dict(pose_is_the_guides=bool(abs(cut(guide_clip, place(old)) - old.volume()) < .02 and abs(guide_clip.volume() - old.volume()) < .02),
               pin_waist=dict(radius=round(float(waist[4] - waist[1]) / 4 + float(waist[5] - waist[2]) / 4, 3), centre_yz=[round(float(waist[1] + waist[4]) / 2, 3), round(float(waist[2] + waist[5]) / 2, 3)],
                              clip_end_play_each_side=round(.75 - n.T / 2, 3), slot_in_paddle_each_side=round(1. - n.T / 2, 3)),
               hardware_meshes=dict(turning_with_the_paddle=sorted(riders), fixed=sorted(fixed), not_closed_or_absent=sorted(missing)), clips={})
    for name, shape in (('r82', old), ('r108', new)):
        clip = place(shape)
        back, past = travel[name]
        row = dict(box=[round(float(v), 3) for v in clip.bounding_box()])
        row['seated'] = dict(into_pin_mm3=cut(clip, pin), into_paddle_mm3=cut(clip, paddle), into_holder_mm3=cut(clip, carrier), to_pin=gap(clip, pin), to_paddle=gap(clip, paddle), to_holder=gap(clip, carrier),
                             to_hardware={k: gap(clip, v) for k, v in {**riders, **fixed}.items() if gap(clip, v) < 4.9})
        # Rock: the clip turns freely on the round waist until a leg meets the paddle's slot (or something riding on the paddle).
        mates = [paddle] + list(riders.values())
        rock = {}
        for label, sign in (('with_a_press', 1.), ('with_a_lift', -1.)):
            hit = lambda a: any(cut(turn(clip, sign * a), m) > 1e-5 for m in mates)
            first = next((a for a in np.arange(1., 61., 1.) if hit(float(a))), None)
            if first is None:
                rock[label] = 60.
                continue
            lo, hi = float(first) - 1, float(first)
            for _ in range(8):
                mid = (lo + hi) / 2
                lo, hi = (lo, mid) if hit(mid) else (mid, hi)
            rock[label] = round(lo, 2)
        row['rock_in_the_paddle_slot_deg'] = rock
        row['rocked_to_riding_hardware'] = {k: min(gap(turn(clip, float(a)), v) for a in np.linspace(-rock['with_a_lift'], rock['with_a_press'], 9)) for k, v in riders.items() if gap(clip, v) < 4.9}
        # Against everything that does not turn: every angle the clip can reach over the paddle's travel, rocked either way.
        angles = np.arange(np.floor(TRAVEL[0] - rock['with_a_lift']), np.ceil(TRAVEL[1] + rock['with_a_press']) + .5, 1.)
        still = dict(holder=carrier, **fixed)
        row['over_travel_and_rock'] = dict(angles_deg=[float(angles[0]), float(angles[-1])], into_mm3={k: max(cut(turn(clip, float(a)), v) for a in angles) for k, v in still.items()},
                                           least_gap={k: min(gap(turn(clip, float(a)), v) for a in angles) for k, v in still.items()})
        # How far the clip itself could turn before it met the holder (the paddle's slot stops it long before, above).
        meets = lambda sign: next((float(a) for a in np.arange(1., 91., 1.) if cut(turn(clip, sign * float(a)), carrier) > 1e-5), 90.)
        row['would_meet_the_holder_at_deg'] = dict(with_a_press=meets(1.), with_a_lift=meets(-1.))
        # Pushed in as far as the middle allows, and drawn back as far as the mouth allows.
        deep, drawn = clip.translate((0, -past, 0)), clip.translate((0, back, 0))
        row['pushed_past_home'] = dict(by=past, into_pin_mm3=cut(deep.translate((0, .002, 0)), pin), into_paddle_mm3=cut(deep, paddle), into_holder_mm3=cut(deep, carrier), to_paddle=gap(deep, paddle), to_holder=gap(deep, carrier))
        row['drawn_back'] = dict(by=back, grip_stands_out_of_the_rear_face=round(float(drawn.bounding_box()[4]) - 47.05, 3))
        # The way in: straight in from behind, 11 mm.
        others = dict(paddle=paddle, holder=carrier, **riders, **fixed)
        path = [clip.translate((0, float(s), 0)) for s in np.arange(.25, 11.01, .25)]
        row['way_in'] = dict(into_mm3=max(cut(p, v) for p in path for v in others.values()), least_gap={k: g for k, g in ((k, min(gap(p, v) for p in path)) for k, v in others.items()) if g < 4.9})
        out['clips'][name] = row
    extra = place(new - old)
    lumps = [p for p in extra.decompose() if p.volume() > .005]
    out['plastic_r108_has_where_r82_had_none'] = dict(mm3=round(float(extra.volume()), 3), boxes=[[round(float(v), 2) for v in p.bounding_box()] for p in lumps],
                                                      least_gap={k: g for k, g in ((k, min([gap(p, v) for p in lumps] or [5.])) for k, v in dict(paddle=paddle, holder=carrier, **riders, **fixed).items()) if g < 4.9})
    out['plastic_r82_had_that_r108_has_not_mm3'] = round(float(place(old - new).volume()), 3)
    return out


def main():
    new, old = n.load(n.OUT / n.CLIP), n.load(n.R82_CLIP)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    made = json.loads((n.OUT / 'manifest108.json').read_text())
    assert made['sha256'] == digest(n.OUT / n.CLIP) and made['source_sha256']['design108.py'] == digest(n.HERE / 'design108.py'), 'run design108.py first'
    report = dict(revision='R108', part='Pin_Clip', physical_fit_verified=False, sliced=False,
                  assumed=dict(stiffness_mpa=E, poisson=NU, friction=MU, note='forces scale with the stiffness and rise with the friction; strains for a given opening do not depend on either'),
                  files={n.CLIP: digest(n.OUT / n.CLIP), 'r82/' + n.CLIP: digest(n.R82_CLIP), 'design108.py': digest(n.HERE / 'design108.py'), 'check108.py': digest(n.HERE / 'check108.py')}, clips={})
    report['model_test'] = beam_test()
    print('beam', report['model_test'], flush=True)
    for name, shape in (('r82', old), ('r108', new)):
        _, report['clips'][name] = mechanics(shape)
        print(name, json.dumps(report['clips'][name]), flush=True)
    travel = {k: (v['catch_mm']['travel_before_the_mouth_holds'], v['catch_mm']['travel_before_the_middle_stops']) for k, v in report['clips'].items()}
    report['installed'] = installed(new, old, travel)
    print('installed', json.dumps(report['installed']), flush=True)
    box_new, box_old = np.array(new.bounding_box()), np.array(old.bounding_box())
    report['inside_the_r82_box'] = bool(np.all(box_new[:3] >= box_old[:3] - 1e-4) and np.all(box_new[3:] <= box_old[3:] + 1e-4))
    report['printing'] = dict(n.PRINT, footprint_mm=[round(float(box_new[4] - box_new[1]), 2), round(float(box_new[5] - box_new[2]), 2)], height_mm=n.T, overhangs='none: one outline straight up',
                              narrowest_plastic_mm=min(report['clips']['r108']['section_mm']['thinnest_anywhere'], 2 * n.BOSS), narrowest_gap_mm=round(n.SEAT_HALF - n.BOSS, 3))
    report['passed'] = judge(report)
    (n.OUT / 'clip108.json').write_text(json.dumps(report, indent=1) + '\n')
    assert all(report['passed'].values()), [k for k, v in report['passed'].items() if not v]
    return report


def beam_test():
    """The grid model against a plain beam: 1 x 5 mm, held along one end, pushed sideways at the other."""
    sec = mf.CrossSection.square((1., 5.))
    model = grid_model(sec)
    nodes = model['nodes']
    foot, head = np.flatnonzero(nodes[:, 1] < 1e-6), np.flatnonzero(nodes[:, 1] > 5 - 1e-6)
    force = np.zeros((2 * len(nodes), 1))
    force[2 * head, 0] = 1 / len(head)
    moved = solve(model, np.concatenate([2 * foot, 2 * foot + 1]), force)
    book = 5 ** 3 / (3 * E * n.T / 12) + 1.2 * 5 * 2 * (1 + NU) / (E * n.T)     # bending and shear, by the book
    return dict(model_mm_per_n=round(float(moved[2 * head, 0].mean()), 5), book_mm_per_n=round(book, 5))


def judge(report):
    """What R108 was asked to do, read off the measurements. Every line must hold."""
    old, new = report['clips']['r82'], report['clips']['r108']
    was, now = report['installed']['clips']['r82'], report['installed']['clips']['r108']
    strain = lambda clip, key, case='strain_as_the_waist_passes': clip['spring'][case][key]['percent']
    no_nearer = lambda a, c: all(a[k] >= c[k] - .005 for k in c if k in a) and set(c) <= set(a) | {k for k in c if c[k] >= 4.9}
    return {line: bool(holds) for line, holds in lines(report, old, new, was, now, strain, no_nearer).items()}


def lines(report, old, new, was, now, strain, no_nearer):
    return {
        'the model agrees with a plain beam within 3 per cent': abs(report['model_test']['model_mm_per_n'] / report['model_test']['book_mm_per_n'] - 1) < .03,
        'inside the R82 clip\'s box': report['inside_the_r82_box'],
        'fills the same box in the holder as R82': now['box'] == was['box'],
        'middle at least three times as deep': new['section_mm']['middle_depth'] >= 3 * old['section_mm']['middle_depth'],
        'thinnest place at least twice as thick': new['section_mm']['thinnest_anywhere'] >= 2 * old['section_mm']['thinnest_anywhere'],
        'less stretch anywhere as the waist passes, though the legs open further': strain(new, 'raw_anywhere') < .7 * strain(old, 'raw_anywhere') and strain(new, 'averaged_anywhere') < strain(old, 'averaged_anywhere'),
        'the middle stretches less than the legs': strain(new, 'averaged_in_the_middle') < strain(new, 'averaged_anywhere'),
        'stretch as the waist passes under 2 per cent': strain(new, 'raw_anywhere') < 2.,
        'a one-ended pull stretches the middle less for the same pull': strain(new, 'raw_in_the_middle', 'one_ended_pull_strain_per_newton') < .5 * strain(old, 'raw_in_the_middle', 'one_ended_pull_strain_per_newton'),
        'holds harder than R82 and still comes off by hand': old['spring']['pull_to_remove_n'] < new['spring']['pull_to_remove_n'] < 5. and new['spring']['push_to_fit_n'] < 5.,
        'held closer to home both ways, without squeezing the waist': .02 < new['catch_mm']['travel_before_the_mouth_holds'] < old['catch_mm']['travel_before_the_mouth_holds']
                                                                      and .05 < new['catch_mm']['travel_before_the_middle_stops'] < old['catch_mm']['travel_before_the_middle_stops'],
        'same slot beside the waist': new['catch_mm']['slot_beside_the_waist'] == old['catch_mm']['slot_beside_the_waist'],
        'seated in nothing': max(now['seated'][k] for k in ('into_pin_mm3', 'into_paddle_mm3', 'into_holder_mm3')) == 0,
        'seated no nearer anything than R82': now['seated']['to_paddle'] >= was['seated']['to_paddle'] - .005 and now['seated']['to_holder'] >= was['seated']['to_holder'] - .005
                                              and now['seated']['to_pin'] >= was['seated']['to_pin'] - .005 and no_nearer(now['seated']['to_hardware'], was['seated']['to_hardware']),
        'rocks no further in the paddle\'s slot': all(now['rock_in_the_paddle_slot_deg'][k] <= was['rock_in_the_paddle_slot_deg'][k] + .25 for k in was['rock_in_the_paddle_slot_deg']),
        'rocked no nearer the plug, lead and board parts': no_nearer(now['rocked_to_riding_hardware'], was['rocked_to_riding_hardware']),
        'clear of everything fixed over the paddle\'s travel and rock': max(now['over_travel_and_rock']['into_mm3'].values()) == 0 and no_nearer(now['over_travel_and_rock']['least_gap'], was['over_travel_and_rock']['least_gap']),
        'pushed past home it meets only the pin': max(now['pushed_past_home'][k] for k in ('into_pin_mm3', 'into_paddle_mm3', 'into_holder_mm3')) == 0,
        'the way in is clear and no tighter': now['way_in']['into_mm3'] == 0 and no_nearer(now['way_in']['least_gap'], was['way_in']['least_gap']),
    }


if __name__ == '__main__':
    done = main()
    print(json.dumps(done['passed'], indent=1), flush=True)
    print('R108 pin clip checks passed', flush=True)
