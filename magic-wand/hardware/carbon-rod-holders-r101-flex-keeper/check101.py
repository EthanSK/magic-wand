"""R101 keeper checks: the exported keeper against the unchanged R99 holder, the board and the
R83 keeper it replaces. Run after design101.py; prints a summary and writes
exports/keeper101.json.

Everything here is geometry on nominal solids, with the tongue and the two rails bent as
drawn (point-load cantilevers, as R22 and R25 draw the tongue). Forces and strains are
arithmetic from those sizes and an assumed stiffness for printed PETG. None of it is a slice,
a measurement of Ethan's keeper or wires, or a test of a printed part. — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True           # no __pycache__ beside the sources

import numpy as np

import design101 as d

r84, r83, r25, h, h17, h19, latch = d.r84, d.r83, d.r25, d.h, d.h17, d.h19, d.latch
E_ASSUMED_MPA = 2000.                    # printed PETG along its layers: an assumption for the arithmetic, not a measurement
FRICTION_ASSUMED = 0.3                   # PETG on PETG, likewise assumed
TRAVEL = latch.route()                   # 12 mm: where the keeper starts its slide
TOOTH_Z0, FULL = latch.TOOTH_Z0, latch.FULL       # 9.80; 0.40: the drawn lift at the tooth's root-side edge at blend 1
TOOTH_ARM = latch.TOOTH_X[0] - latch.ROOT_X       # 5.1: root to the tooth's root-side edge
note = lambda *a: print(*a, flush=True)
rnd = lambda v, n=3: None if v is None else round(float(v), n)
lift_at = lambda x, blend: blend * latch.DELTA_A * float(latch._shape(np.array([x - latch.ROOT_X]))[0])


def least_blend(mesh, wall, move, which, other=None):
    """Smallest drawn blend of the tongue (or of the rails) at which the keeper, moved by `move`, is clear of `wall`.
    None if even the full drawn bend does not clear it."""
    other = other or {}

    def hits(blend):
        return h.vol(wall ^ d.posed(mesh, move=move, **{**other, which: blend})) > 1e-5
    if not hits(0.):
        return 0.
    if hits(1.):
        return None
    lo, hi = 0., 1.
    for _ in range(11):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if hits(mid) else (lo, mid)
    return hi


def slide(mesh, body, ridge, walls, board, play, rails=True):
    """The whole way in, the catch, the deliberate release and the way out, as R25 checks its keeper, with the bends
    found on this geometry: at every pose the tongue and the rails are bent only as far as the holder makes them."""
    margin = lambda b: None if b is None else (0. if b == 0. else min(1., b + .02))
    dys = sorted(set(np.round(np.r_[np.linspace(-TRAVEL, 0., 81), np.linspace(-3.6, 0., 37), [-d.PLAY - .001, -d.PLAY + .001, -r25.FREE_PULL_MM - .001, -r25.FREE_PULL_MM + .001]], 6)))
    rows, worst, stuck = [], dict(holder=0., board=0.), []
    for dy in dys:
        move = (0., float(dy), 0.)
        rail = margin(least_blend(mesh, walls, move, 'rail')) if rails else 0.
        tongue = margin(least_blend(mesh, ridge, move, 'tongue', dict(rail=rail or 0.)))
        if rail is None or tongue is None:
            stuck.append(float(dy))
            continue
        there = d.posed(mesh, tongue, rail, move)
        worst['holder'] = max(worst['holder'], h.vol(body ^ there))
        worst['board'] = max(worst['board'], h.vol(board ^ there))
        rows.append((float(dy), tongue, rail))
    bent = [r for r in rows if r[1] > 0]
    sprung = [r for r in rows if r[2] > 0]
    seat_rail = rows[-1][2]
    # Deliberate release: come back to just short of the stop, lift the tongue by its nail tab, slide out lifted, let go.
    start = -play + .01
    out, at_stop = dict(pull_to_stop=0., lift=0., remove=0., relax=0.), 0.
    for dy in np.linspace(0., start, 9):
        # A tooth drawn on its layer plane is 0.03 mm below the stop's root: its rear corner rides the slope behind the stop for the last of the pull.
        at_stop = margin(least_blend(mesh, ridge, (0., float(dy), 0.), 'tongue', dict(rail=seat_rail))) or 0.
        out['pull_to_stop'] = max(out['pull_to_stop'], h.vol(body ^ d.posed(mesh, at_stop, seat_rail, (0., float(dy), 0.))))
    for a in np.linspace(at_stop, 1., 11):
        out['lift'] = max(out['lift'], h.vol(body ^ d.posed(mesh, float(a), seat_rail, (0., start, 0.))))
    for dy in np.linspace(start, -TRAVEL, 61):
        move = (0., float(dy), 0.)
        rail = margin(least_blend(mesh, walls, move, 'rail')) if rails else 0.
        out['remove'] = max(out['remove'], h.vol(body ^ d.posed(mesh, 1., rail or 0., move)))
    for a in np.linspace(1., 0., 11):
        out['relax'] = max(out['relax'], h.vol(body ^ d.posed(mesh, float(a), 0., (0., -TRAVEL, 0.))))
    return dict(
        poses=len(rows), cannot_pass_at_dy_mm=stuck, worst_overlap_mm3={k: rnd(v, 6) for k, v in worst.items()},
        tongue=dict(first_lifted_at_dy_mm=rnd(bent[0][0]) if bent else None, most_blend=rnd(max(r[1] for r in bent)) if bent else 0., most_at_dy_mm=rnd(max(bent, key=lambda r: r[1])[0]) if bent else None,
                    most_lift_at_tooth_root_side_edge_mm=rnd(max(r[1] for r in bent) * FULL) if bent else 0., last_lifted_at_dy_mm=rnd(bent[-1][0]) if bent else None,
                    relaxed_from_dy_mm=rnd(next(r[0] for r in rows if r[0] > bent[-1][0])) if bent else None),
        rails=dict(first_bent_at_dy_mm=rnd(sprung[0][0]) if sprung else None, seated_blend=rnd(seat_rail), seated_crown_moved_in_mm=rnd(seat_rail * d.RAIL_FULL)),
        release_overlap_mm3={k: rnd(v, 6) for k, v in out.items()}, release_starts_at_dy_mm=rnd(start), tongue_blend_riding_the_slope_at_the_stop=rnd(at_stop))


def captures(lift, flex, tooth_z, land_z=None):
    """How much of each catch face is below the holder's crest when the whole keeper sits `lift` high in its grooves and
    the tongue is bent up by drawn blend `flex`. The face holds if this is above zero (and no more than the stop is tall)."""
    face = d.CREST_Z - d.STOP_ROOT_Z
    shallow = d.CREST_Z - (tooth_z + lift + flex * FULL)
    land = -1. if land_z is None else d.CREST_Z - (land_z + lift + lift_at(d.LAND_X[0], flex))
    return dict(shallow_face_mm=rnd(min(max(shallow, 0.), face)), land_mm=None if land_z is None else rnd(min(max(land, 0.), face)))


def main():
    made = json.loads((d.OUT / 'manifest101.json').read_text())
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    files = {k: d.OUT / v for k, v in made['files'].items()}
    failed = []
    new, old, body = h.h22.read(files['assembly']), h.h22.read(d.R83_KEEPER), d.holder()
    # R83's keeper as a 0.2 mm slice that samples each layer at its middle makes it: the tooth 2.2 mm from the bed face, not 2.15.
    old_printed = old + h.box(*latch.TOOTH_X, *latch.TOOTH_Y, d.TOOTH_Z, TOOTH_Z0 + .05)
    new_mesh, old_mesh, old_printed_mesh = h.mesh(new), h.mesh(old), h.mesh(old_printed)
    board = h19.board_outline()
    comps = {name: h17.component_box(name) for name in h17.XO['components']}
    ridge = body ^ h.box(-3., 3., -3.2, 1.2, 8.0, 10.6)                                   # the catch: ramp, crest, stop and the slope behind it
    walls = body ^ (h.box(12.9, 14.7, d.MOUTH_Y - .1, .2, 10.2, 12.2) + h.box(-14.7, -12.9, d.MOUTH_Y - .1, .2, 10.2, 12.2))      # the two groove back walls
    report = dict(revision='R101', part=d.KEEPER, physical_fit_verified=False, sliced=False,
                  inputs=dict(r83_keeper_sha256=digest(d.R83_KEEPER), r99_holder_sha256=digest(d.R99_HOLDER), as_measured=digest(d.R83_KEEPER) == d.R83_KEEPER_SHA and digest(d.R99_HOLDER) == d.R99_HOLDER_SHA),
                  outputs={k: dict(file=v.name, sha256=digest(v)) for k, v in files.items()}, frames=made['frames'],
                  source_sha256={name: digest(d.HERE / name) for name in ('design101.py', 'check101.py')})
    if not report['inputs']['as_measured'] or report['source_sha256']['design101.py'] != made['source_sha256']['design101.py']:
        failed.append('the inputs or the source are not the ones the export was made from')

    # 1. One solid, changed only where meant.
    tooth_zone = h.box(-1.7, 1.7, -.6, .85, 9.4, latch.TG['thin_from_z_mm'] + .001)
    ear_zone = r83._both(h.box(d.SLIT_IN - d.NOSE_EASE - .05, d.CROWN_OUT + .05, -8.1, -.35, 8.7, 12.0))
    crowns = r83._both(h.box(d.EAR_OUT - .01, d.CROWN_OUT + .01, d.CROWN_TRAIL_Y - .05, d.CROWN_LEAD_Y + .05, d.PLATE[0] - .01, d.PLATE[1] + .01))
    land = h.box(latch.TOOTH_X[0] - .01, latch.TOOTH_X[1] + .01, d.TOOTH_BACK - .01, latch.TOOTH_Y[1] + .01, d.LAND_Z - .01, TOOTH_Z0 + .06)      # the tooth's last 0.05 mm and the land
    zones = tooth_zone + ear_zone
    added, removed = new - old, old - new
    stray = [dict(mm3=rnd(abs(float(piece.volume())), 5), box_mm=[rnd(v, 2) for v in piece.bounding_box()]) for piece in ((added - zones) + (removed - zones)).decompose() if abs(piece.volume()) > 2e-4]
    ear_plan = [[round(float(q), 2) for q in point] for ring in new.slice(11.5).to_polygons() for point in np.asarray(ring) if point[0] > 10.4]
    kept = dict(corner_paws=r83._both(h.box(6.5, 9.5, -1.4, 3.1, 10., 12.)), tongue_and_nail_tab=h.box(-6.7, 1.7, -1., 2.5, latch.TG['thin_from_z_mm'] + .001, 12.),
                strap_between_its_ends=h.box(-d.STRAP_END + .05, d.STRAP_END - .05, -8.1, -5.1, 8.7, 10.349), rigid_part_of_each_ear=r83._both(h.box(10.5, d.SLIT_IN - d.NOSE_EASE - .06, -5., -.4, 10., 12.)))
    sky = h.box(-r83.OPEN_HALF, r83.OPEN_HALF, -9., r83.OPEN_TO_Y, r83.STRAP_Z[1] + .001, 40.)
    band = h.box(*r83.BAND_OPEN_X, *r83.BAND_OPEN_Y, 0., 30.)
    report['solid'] = dict(
        pieces=len(new.decompose()), box_mm=[rnd(v) for v in new.bounding_box()], r83_box_mm=[rnd(v) for v in old.bounding_box()], volume_mm3=rnd(new.volume(), 2), r83_volume_mm3=rnd(old.volume(), 2),
        added_mm3=rnd(h.vol(added), 3), removed_mm3=rnd(h.vol(removed), 3), changed_outside_the_tooth_and_ear_zones_mm3=rnd(h.vol(added - zones) + h.vol(removed - zones), 6),
        changed_outside_those_zones_where=stray, added_outside_the_two_crowns_and_the_tooth_mm3=rnd(h.vol(added - crowns - land), 6), right_ear_plan_at_z_11p5=ear_plan,
        unchanged_mm3={k: rnd(h.vol((new ^ box) - (old ^ box)) + h.vol((old ^ box) - (new ^ box)), 6) for k, box in kept.items()},
        above_the_wires_mm3=rnd(h.vol(new ^ sky), 6), open_right_band_mm3=rnd(h.vol(new ^ band), 6),
        plate_z_mm=list(d.PLATE), ear_under_the_roof_mm=dict(rigid_part=[d.GROOVE['lip_inner_x_mm'], d.SLIT_IN], rail=[d.SLIT_OUT, d.EAR_OUT]),
        gaps_in_the_groove_mm=dict(below=rnd(d.PLATE[0] - d.GROOVE['floor_z_mm']), above=rnd(d.GROOVE['ceiling_z_mm'] - d.PLATE[1]), rail_to_wall_away_from_the_crown=rnd(d.GROOVE['back_x_mm'] - d.EAR_OUT),
                                   nose_to_closed_end=rnd(d.GROOVE['closed_end_y_mm'] + .5, 2), all='as R83'))
    s = report['solid']
    note('solid', s)
    if s['pieces'] != 1 or s['changed_outside_the_tooth_and_ear_zones_mm3'] > .01 or s['added_outside_the_two_crowns_and_the_tooth_mm3'] > 1e-4 or max(s['unchanged_mm3'].values()) > 1e-4 or s['above_the_wires_mm3'] or s['open_right_band_mm3']:
        failed.append('the keeper changed somewhere it was not meant to')

    # 2. The slide in, the catch, release and the slide out; R83 by the same sums beside it, as drawn and as it is taken to print.
    way = dict(r101=slide(new_mesh, body, ridge, walls, board, d.PLAY), r83_as_drawn=slide(old_mesh, body, ridge, walls, board, r25.FREE_PULL_MM, rails=False),
               r83_as_printed_at_0p2_layers=slide(old_printed_mesh, body, ridge, walls, board, r25.FREE_PULL_MM, rails=False))
    report['slide'] = way
    for name, row in way.items():
        note('slide', name, row)
    w = way['r101']
    if w['cannot_pass_at_dy_mm'] or max(w['worst_overlap_mm3'].values()) > .002 or max(w['release_overlap_mm3'].values()) > .002:
        failed.append('the keeper does not pass in, latch, release and pass out with the drawn bends')
    if w['tongue']['most_blend'] > way['r83_as_printed_at_0p2_layers']['tongue']['most_blend'] + .01:
        failed.append('the tongue has to bend more than R83\'s printed tooth makes it to pass the crest')

    # 3. Seated.
    floor = lambda y: d.STOP_ROOT_Z - (y - d.STOP_Y) * (d.STOP_ROOT_Z - r25.PATCH_FLOOR_Z) / (r25.ROOT_END_Y - d.STOP_Y)      # the holder's slope behind the stop, Y -0.64 to 0.20
    seat_rail = w['rails']['seated_blend']
    seated = d.posed(new_mesh, 0., seat_rail)
    floats = [(dx, dy, dz) for dx in (-r83.FLOAT['side'], 0., r83.FLOAT['side']) for dy in (-.10, 0., .345) for dz in (0., r83.FLOAT['lift'])]     # R84's board pocket: 0.10 back, 0.345 forward
    report['seated'] = dict(
        rails_bent_in_at_the_crown_mm=w['rails']['seated_crown_moved_in_mm'], into_the_holder_mm3=rnd(h.vol(body ^ seated), 6), to_the_holder_mm=rnd(seated.min_gap(body, 2.), 3),
        r83_to_the_holder_mm=rnd(old.min_gap(body, 2.), 3), unbent_crowns_into_the_groove_walls_mm3=rnd(h.vol(body ^ new), 4),
        into_the_board_mm3=rnd(max(h.vol(board.translate(f) ^ seated) for f in floats), 6), board_positions=len(floats), into_board_components_mm3=rnd(max(h.vol(seated ^ c) for c in comps.values()), 6),
        to_the_board_mm=dict(r101=rnd(seated.min_gap(board, 3.), 3), r83=rnd(old.min_gap(board, 3.), 3)), paw_over_the_board_mm=rnd(d.PLATE[0] - r83.BOARD_TOP, 2),
        slit_left_beside_the_bent_rail_mm=rnd(d.SLIT_W - seat_rail * d.RAIL_FULL * float(d._beam(np.array([d.RAIL_TIP_Y - d.RAIL_ROOT_Y]), d.RAIL_ARM)[0]), 3),
        tooth_rear_corner_to_the_floor_mm=dict(r101=rnd(d.TOOTH_Z - floor(d.TOOTH_BACK)), r83_as_drawn=rnd(TOOTH_Z0 - floor(latch.TOOTH_Y[0])), r83_as_printed_at_0p2_layers=rnd(d.TOOTH_Z - floor(latch.TOOTH_Y[0]))),
        under_the_land='nothing: it lies in front of the ridge\'s end at Y 0.20', keeper_sitting_low_in_its_grooves_into_the_holder_mm3=rnd(h.vol(body ^ d.posed(new_mesh, 0., seat_rail, (0., 0., -.10))), 6),
        keeper_sitting_high_in_its_grooves_into_the_holder_mm3=rnd(h.vol(body ^ d.posed(new_mesh, 0., seat_rail, (0., 0., .199))), 6))
    q = report['seated']
    note('seated', q)
    if max(q['into_the_holder_mm3'], q['into_the_board_mm3'], q['into_board_components_mm3'], q['keeper_sitting_high_in_its_grooves_into_the_holder_mm3']) > .002:
        failed.append('the seated keeper overlaps the holder, the board or a component')
    if q['to_the_board_mm']['r101'] < q['to_the_board_mm']['r83'] - 1e-3:
        failed.append('the keeper is nearer the board than R83')

    # 4. The catch. A straight pull, with the whole keeper sitting higher and higher in its grooves (0.20 is all the grooves allow)
    #    and the tongue bent up a little against it. A face holds while some of it is below the crest.
    lifts, flexes = (0., .10, .20, .26, .31, .40, .51, .55), (0., .10, .20)
    kinds = dict(r101=(d.TOOTH_Z, d.LAND_Z, new_mesh, seat_rail), r83_as_drawn=(TOOTH_Z0, None, old_mesh, 0.), r83_as_printed_at_0p2_layers=(d.TOOTH_Z, None, old_printed_mesh, 0.))
    table = []
    for lift in lifts:
        row = dict(keeper_lifted_mm=lift, within_the_grooves=lift <= .2001)
        for name, (tooth_z, land_z, mesh, rail) in kinds.items():
            # The second stop as geometry: the tongue bent just enough for the shallow face to slip, the keeper pulled 0.10 mm past where the land meets the stop.
            slip = min(1., max(0., d.CREST_Z - tooth_z - lift) / FULL + .01)
            row[name] = dict({f'tongue_blend_{flex:.2f}': captures(lift, flex, tooth_z, land_z) for flex in flexes},
                             into_the_stop_0p10_past_the_land_after_the_shallow_face_slips_mm3=rnd(h.vol(ridge ^ d.posed(mesh, slip, rail, (0., -d.LAND_PLAY - .10, lift))), 4))
        table.append(row)
    held = lambda name, flex: max((r['keeper_lifted_mm'] for r in table if max(v or 0. for v in r[name][f'tongue_blend_{flex:.2f}'].values()) > 0.), default=None)
    short = {}
    for dy in (-.60, -.50, -d.PLAY - .01, -d.PLAY + .01, -.30, -r25.FREE_PULL_MM - .01, -r25.FREE_PULL_MM + .01, -.10, 0.):
        short[f'{dy:+.2f}'] = {name: rnd(least_blend(mesh, ridge, (0., dy, 0.), 'tongue', dict(rail=rail))) for name, (_, _, mesh, rail) in kinds.items()}
    slipped = (d.CREST_Z - d.TOOTH_Z) / FULL                # ears at their drawn height, tongue alone pushed up until the shallow face is level with the crest
    report['catch'] = dict(
        holder_stop=dict(face_y_mm=d.STOP_Y, crest_z_mm=d.CREST_Z, root_z_mm=d.STOP_ROOT_Z, face_height_mm=rnd(d.CREST_Z - d.STOP_ROOT_Z), unchanged=True),
        tooth=dict(rear_face_y_mm=dict(r101=d.TOOTH_BACK, r83=latch.TOOTH_Y[0]), underside_z_mm=dict(r101=d.TOOTH_Z, r83_as_drawn=TOOTH_Z0, r83_as_printed_at_0p2_layers=d.TOOTH_Z),
                   below_the_crest_mm=dict(r101=rnd(d.CREST_Z - d.TOOTH_Z), r83_as_drawn=rnd(d.CREST_Z - TOOTH_Z0), r83_as_printed_at_0p2_layers=rnd(d.CREST_Z - d.TOOTH_Z)),
                   below_the_stop_root_mm=rnd(d.STOP_ROOT_Z - d.TOOTH_Z), drops_this_far_before_home_mm=dict(r101=rnd(d.PLAY), r83=rnd(r25.FREE_PULL_MM)),
                   can_come_back_before_the_stop_mm=dict(r101=rnd(d.PLAY), r83=rnd(r25.FREE_PULL_MM)), length_y_mm=dict(r101=rnd(latch.TOOTH_Y[1] - d.TOOTH_BACK), r83=rnd(latch.TOOTH_Y[1] - latch.TOOTH_Y[0])),
                   layers_from_the_bed_face=dict(tooth=rnd((d.PLATE[1] - d.TOOTH_Z) / d.LAYER, 2), land=rnd((d.PLATE[1] - d.LAND_Z) / d.LAYER, 2), r83_as_drawn=rnd((d.PLATE[1] - TOOTH_Z0) / d.LAYER, 2))),
        land=dict(x_mm=list(d.LAND_X), y_mm=list(d.LAND_Y), underside_z_mm=d.LAND_Z, below_the_crest_mm=rnd(d.CREST_Z - d.LAND_Z), meets_the_stop_this_far_back_mm=rnd(d.LAND_PLAY),
                  bent_tongue_is_higher_here_than_at_the_tooth_edge_by_mm=rnd(lift_at(d.LAND_X[0], w['tongue']['most_blend']) - w['tongue']['most_blend'] * FULL)),
        straight_pull_blocked_mm3=dict(r101=rnd(h.vol(body ^ d.posed(new_mesh, 0., seat_rail, (0., -d.PLAY - .14, 0.))), 4), r83_as_drawn=rnd(h.vol(body ^ old.translate((0., -r25.FREE_PULL_MM - .14, 0.))), 4)),
        mm_of_face_below_the_crest=table,
        highest_lift_still_held_mm=dict(note='of the lifts tried: ' + ', '.join(f'{v:.2f}' for v in lifts) + '; the grooves allow 0.20', **{f'tongue_blend_{flex:.2f}': {name: held(name, flex) for name in kinds} for flex in flexes}),
        tongue_blend_needed_when_held_short_of_home={'by_dy_mm': short, 'reading': '0 means the tooth has dropped and the tongue is relaxed; above 0 it is still held up on the crest'},
        what_the_land_does_not_do=dict(case='the ears stay at their drawn height and only the tongue is pushed up until the shallow face is level with the crest',
                                       land_left_below_the_crest_mm=captures(0., slipped, d.TOOTH_Z, d.LAND_Z)['land_mm'], reading='the land is lifted with the tongue. It answers a keeper sitting high, not a tongue held up'))
    c = report['catch']
    note('catch', {k: v for k, v in c.items() if k not in ('mm_of_face_below_the_crest',)})
    for row in table:
        note('   lifted', row['keeper_lifted_mm'], {name: (row[name]['tongue_blend_0.00'], row[name]['into_the_stop_0p10_past_the_land_after_the_shallow_face_slips_mm3']) for name in kinds})
    at_top = next(r for r in table if r['keeper_lifted_mm'] == .20)['r101']
    if c['straight_pull_blocked_mm3']['r101'] < .08 or at_top['tongue_blend_0.00']['land_mm'] < .2 or at_top['into_the_stop_0p10_past_the_land_after_the_shallow_face_slips_mm3'] < .005:
        failed.append('the catch does not hold a straight pull with the keeper at the top of its grooves')
    # Just dropped, the tooth's rear corner still sits on the slope behind the stop (0.03 mm of it); by 0.30 mm before home the tongue is flat.
    if short[f'{-d.PLAY + .01:+.2f}']['r101'] > .10 or short['-0.30']['r101'] != 0. or short['-0.50']['r101'] in (0., None) or short['-0.50']['r101'] < .5:
        failed.append('the tooth does not drop where it is drawn to')

    # 5. The rails: sizes, and arithmetic on them.
    inertia = (d.PLATE[1] - d.PLATE[0]) * d.RAIL_W ** 3 / 12
    stiff = 3 * E_ASSUMED_MPA * inertia / d.RAIL_ARM ** 3
    strain = lambda bend: 3 * bend * d.RAIL_W / (2 * d.RAIL_ARM ** 2)
    preload = d.CROWN_OUT - d.GROOVE['back_x_mm']
    side = d.GROOVE['back_x_mm'] - d.EAR_OUT
    cases = dict(as_drawn=preload, parts_0p10_looser=max(0., preload - .10), parts_0p15_tighter=preload + .15, keeper_pushed_hard_to_one_side=preload + side)
    tongue_strain = lambda blend: 3 * blend * latch.DELTA_A * latch.TONGUE_T / (2 * latch.A ** 2)
    report['rails'] = dict(
        rail_mm=dict(wide=d.RAIL_W, deep=rnd(d.PLATE[1] - d.PLATE[0], 2), root_y=d.RAIL_ROOT_Y, tip_y=d.RAIL_TIP_Y, root_to_crown=rnd(d.RAIL_ARM, 2), slit=d.SLIT_W, slit_ends_y=rnd(d.SLIT_END_Y - d.SLIT_W / 2, 2),
                     root_block_behind_the_slit=rnd(d.SLIT_END_Y - d.SLIT_W / 2 - r83.STRAP_Y[0], 2)),
        crown_mm=dict(top_x=d.CROWN_OUT, groove_wall_x=d.GROOVE['back_x_mm'], preload=rnd(preload), flat_top_y=list(d.CROWN_Y), front_slope_deg=rnd(np.degrees(np.arctan2(d.CROWN_OUT - d.EAR_OUT, d.CROWN_LEAD_Y - d.CROWN_Y[1])), 1),
                      rear_slope_deg=rnd(np.degrees(np.arctan2(d.CROWN_OUT - d.EAR_OUT, d.CROWN_Y[0] - d.CROWN_TRAIL_Y)), 1), bed_face_relief=d.BED_RELIEF, in_the_groove_from_the_mouth=rnd(d.CROWN_Y[0] - d.MOUTH_Y, 2)),
        begins_to_press_this_far_before_home_mm=rnd(-w['rails']['first_bent_at_dy_mm']) if w['rails']['first_bent_at_dy_mm'] is not None else None,
        ears_enter_the_roofed_grooves_before_home_mm=rnd(-.5 - d.MOUTH_Y, 2), tooth_first_meets_the_ramp_before_home_mm=rnd(-w['tongue']['first_lifted_at_dy_mm']),
        arithmetic=dict(assumed=dict(stiffness_mpa=E_ASSUMED_MPA, friction=FRICTION_ASSUMED, model='point-load cantilever, as the tongue is drawn'), rail_stiffness_n_per_mm=rnd(stiff, 2),
                        cases={k: dict(bent_in_mm=rnd(v), push_per_rail_n=rnd(stiff * v, 2), friction_both_rails_n=rnd(2 * FRICTION_ASSUMED * stiff * v, 2), root_strain_percent=rnd(100 * strain(v), 2)) for k, v in cases.items()},
                        keeper_weight_n=rnd(float(new.volume()) / 1000 * 1.27 * 9.81 / 1000, 4),
                        tongue_root_strain_percent=dict(passing_the_crest={name: rnd(100 * tongue_strain(row['tongue']['most_blend']), 2) for name, row in way.items()}, lifted_by_the_nail_tab=rnd(100 * tongue_strain(1.), 2))),
        not_known='the real stiffness of the printed PETG, how much preload is left after it has sat bent (PETG relaxes), friction on these surfaces, and wear')
    note('rails', report['rails'])
    if report['rails']['arithmetic']['cases']['keeper_pushed_hard_to_one_side']['root_strain_percent'] > 2.0 or q['slit_left_beside_the_bent_rail_mm'] < .3:
        failed.append('a rail is asked to bend too far')

    # 6. Wires and print. Nothing is added outside the two grooves and the tooth, so every lane R83 left open is as open; two of its own gauges, again.
    g = r83.GAUGE_LEAD
    lead = d.mf.Manifold.cylinder(g['y'][1] - g['y'][0], g['diameter'] / 2, g['diameter'] / 2, 32).rotate((-90, 0, 0)).translate((g['x'], g['y'][0], g['z']))
    way_in = lambda mesh, rail: max(h.vol(lead ^ d.posed(mesh, 1., rail, (0., float(dy), 0.))) for dy in np.linspace(-TRAVEL, 0., 49))
    sleeve = r84._sleeve(True).translate((0., r84.LOOM_SEAT_DY, 0.))                        # Astra's joined lower loom on its lowered route, in this file's frame
    printed = r83._print_islands(new, np.linalg.inv(np.asarray(made['frames']['print_to_assembly'])))
    printed_old = r83._print_islands(old, np.linalg.inv(np.asarray(made['frames']['print_to_assembly'])))
    report['wires_and_print'] = dict(
        added_material='two crowns inside the grooves (X beyond 13.0) and the land under the tongue (0.2 mm deeper over 1.05 x 0.45 mm); nowhere else',
        r83_gauge_lead_met_on_the_way_in_mm3=dict(r101=rnd(way_in(new_mesh, seat_rail), 6), r83=rnd(way_in(old_mesh, 0.), 6)),
        lower_loom_sleeve_to_the_seated_keeper_mm=dict(r101=rnd(sleeve.min_gap(seated, 5.), 3), r83=rnd(sleeve.min_gap(old, 5.), 3)),
        land_sweeps='the strip X 0.45 to 1.50, Z 9.55 to 9.75, under the tongue from behind the holder to the catch: 0.2 mm below where the tooth runs',
        wire_touching_edges='none new: the strap\'s chamfered edges, the paws and the tongue are R83\'s; the rails and slits are in the ears, outside both paws',
        printed=dict(pose='top face on the bed, as R25 and R83', height_mm=rnd(made['record']['print_height_mm'], 2), layer_assumed_mm=.2, **printed, r83_printed_over_air=printed_old['printed_over_air'],
                     tooth_and_land_from_the_bed_mm=dict(tooth=rnd(d.PLATE[1] - d.TOOTH_Z, 2), land=rnd(d.PLATE[1] - d.LAND_Z, 2), r83_tooth_as_drawn=rnd(d.PLATE[1] - TOOTH_Z0, 2),
                                                         note='both on 0.2 mm layer planes from the bed face: 11 and 12 layers. Astra\'s slice decides'),
                     smallest_features_mm=dict(rail=d.RAIL_W, slit=d.SLIT_W, land=[rnd(d.LAND_X[1] - d.LAND_X[0], 2), rnd(d.LAND_Y[1] - d.LAND_Y[0], 2)], root_block=rnd(d.SLIT_END_Y - d.SLIT_W / 2 - r83.STRAP_Y[0], 2))))
    p = report['wires_and_print']
    note('wires and print', p)
    if p['r83_gauge_lead_met_on_the_way_in_mm3']['r101'] > 1e-6 or p['lower_loom_sleeve_to_the_seated_keeper_mm']['r101'] < p['lower_loom_sleeve_to_the_seated_keeper_mm']['r83'] - 1e-3 or printed['islands_starting_on_nothing']:
        failed.append('a wire gauge is met, or the keeper does not print as R83 does')

    report['not_known'] = ['what bends on Ethan\'s printed keeper, and where his wires touch it', 'the printed keeper\'s real tooth height and the holder\'s real stop face (both fall between 0.2 mm layers)',
                           'rail preload, friction and how they last', 'latch and release force', 'fit of the crowns in the printed grooves']
    report['failed'], report['passes'] = failed, not failed
    (d.OUT / 'keeper101.json').write_text(json.dumps(report, indent=1) + '\n')
    note('FAILED' if failed else 'passed', failed)
    return report


if __name__ == '__main__':
    sys.exit(0 if main()['passes'] else 1)
