"""R107 keeper checks: the exported keeper against the unchanged R102 holder, the board, and gauge leads
under the strap. Run after design107.py; prints a summary and writes exports/keeper107.json.

Everything here is geometry on nominal solids, with the two rails bent as R101 draws them. Forces are
arithmetic from those sizes and an assumed stiffness. None of it is a slice, a measurement of Ethan's
wires or a test of a printed part. — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design107 as d

r101, h, mf, r83 = d.r101, d.h, d.mf, d.r83
r84, h17, h19 = r101.r84, r101.h17, r101.h19
E_ASSUMED_MPA, FRICTION_ASSUMED, PETG_G_PER_MM3 = 2000., 0.3, 1.27e-3       # assumptions for the arithmetic, not measurements
TRAVEL = 12.0                            # where the keeper starts its slide, as R22 to R101
rnd = lambda v, n=3: None if v is None else round(float(v), n)
note = lambda *a: print(*a, flush=True)


def rail_blend(mesh, body, move):
    """Smallest drawn bend of the two rails at which the keeper, moved by `move`, is clear of the holder. None if no bend clears it."""
    hits = lambda blend: h.vol(body ^ r101.posed(mesh, 0., blend, move)) > 1e-5
    if not hits(0.):
        return 0.
    if hits(1.):
        return None
    lo, hi = 0., 1.
    for _ in range(11):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if hits(mid) else (lo, mid)
    return min(1., hi + .02)


def first_contact(test, lo, hi, steps=16):
    """The least value between lo (clear) and hi (not clear) at which `test` first reports contact."""
    assert not test(lo) and test(hi), 'the search does not bracket a contact'
    for _ in range(steps):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if test(mid) else (mid, hi)
    return hi


def leads(count, diameter, top_z, y=(-7.5, -1.3)):
    """A flat row of straight gauge leads under the strap, side by side on the centre line, their tops at top_z."""
    xs = (np.arange(count) - (count - 1) / 2) * diameter
    one = mf.Manifold.cylinder(y[1] - y[0], diameter / 2, diameter / 2, 32).rotate((-90., 0., 0.)).translate((0., y[0], top_z - diameter / 2))
    return h.union([one.translate((float(x), 0., 0.)) for x in xs])


def main():
    made = json.loads((d.OUT / 'manifest107.json').read_text())
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    files = {k: d.OUT / v for k, v in made['files'].items()}
    failed = []
    new, old, body = h.h22.read(files['assembly']), h.h22.read(d.R101_KEEPER), d.holder()
    mesh = h.mesh(new)
    board = h19.board_outline()
    comps = {name: h17.component_box(name) for name in h17.XO['components']}
    near = body ^ h.box(-16, 16, -6, 5, 5, 15)
    overlap = lambda a, b: h.vol(a ^ b)

    # ---------------------------------------------------------------- the shape itself
    box = [rnd(v) for v in new.bounding_box()]
    ear_zone = h.box(d.EAR_FROM + .05, 14, -9, 4, d.PLATE[0], 12.5)
    ear_zone += ear_zone.mirror((1, 0, 0))
    paw_tips = h.box(6.85, 9.5, d.TIP_FROM, 3.2, 10., 12.5)
    paw_tips += paw_tips.mirror((1, 0, 0))
    differs = lambda zone: rnd(h.vol((new ^ zone) - (old ^ zone)) + h.vol((old ^ zone) - (new ^ zone)), 4)
    strap = new ^ h.box(-d.CHEEK, d.CHEEK, d.STRAP_Y[0] - .1, d.STRAP_Y[1] + .1, 9., 12.5)
    solid = dict(pieces=len(new.decompose()), box_mm=box, volume_mm3=rnd(new.volume(), 2), r101_volume_mm3=rnd(old.volume(), 2), grams_at_1p27=rnd(new.volume() * PETG_G_PER_MM3, 3),
                 r101_grams_at_1p27=rnd(old.volume() * PETG_G_PER_MM3, 3), ears_differ_from_r101_mm3=differs(ear_zone), paw_tips_differ_from_r101_mm3=differs(paw_tips),
                 strap=dict(y_mm=[rnd(v) for v in d.STRAP_Y], broad_mm=rnd(d.STRAP_Y[1] - d.STRAP_Y[0]), thick_over_the_wires_mm=rnd(d.PLATE[1] - d.UNDER), underside_z_mm=rnd(d.UNDER),
                            lowest_point_z_mm=rnd(strap.bounding_box()[2]), level_width_mm=2 * d.CHANNEL_HALF, between_the_sides_mm=2 * d.CHEEK,
                            front_edge_rounded_mm=list(d.LEAD_FRONT), rear_edge_rounded_mm=list(d.LEAD_REAR)),
                 nothing_below_the_plate_but_the_blocks=bool(h.vol(new ^ h.box(-10.15, 10.15, -9, 4, 0, d.PLATE[0] - .01)) < 1e-6),
                 catch='none: no tongue, tooth, land or nail tab', low_rear_strap='gone')
    if solid['pieces'] != 1 or solid['ears_differ_from_r101_mm3'] > .01 or solid['paw_tips_differ_from_r101_mm3'] > .01 or not solid['nothing_below_the_plate_but_the_blocks']:
        failed.append('the keeper is not one piece, or the ears or paw tips are not R101\'s')

    # ---------------------------------------------------------------- the whole way in and out
    dys = sorted(set(np.round(np.r_[np.linspace(-TRAVEL, 0., 81), np.linspace(-5.2, 0., 53)], 6)))
    rows, stuck, worst = [], [], dict(holder=0., board=0.)
    for dy in dys:
        move = (0., float(dy), 0.)
        blend = rail_blend(mesh, near, move)
        if blend is None:
            stuck.append(float(dy))
            continue
        there = r101.posed(mesh, 0., blend, move)
        worst['holder'], worst['board'] = max(worst['holder'], overlap(body, there)), max(worst['board'], overlap(board, there))
        rows.append((float(dy), blend))
    sprung = [r for r in rows if r[1] > 0]
    seat_blend = rows[-1][1]
    seated = r101.posed(mesh, 0., seat_blend, (0., 0., 0.))
    slide = dict(poses=len(rows), cannot_pass_at_dy_mm=stuck, worst_overlap_mm3={k: rnd(v, 6) for k, v in worst.items()},
                 rails=dict(first_bent_at_dy_mm=rnd(sprung[0][0]) if sprung else None, seated_blend=rnd(seat_blend), seated_crown_moved_in_mm=rnd(seat_blend * r101.RAIL_FULL)),
                 ears_enter_the_grooves_before_home_mm=rnd(d.HOLDER_NEAR_Y - (-0.5)), way_out='the same path backward: nothing has to be lifted or unlatched')
    if stuck or max(worst.values()) > 2e-4 or not sprung:
        failed.append('the keeper does not slide the whole way in clear of the holder and board, or the rails never press')

    # ---------------------------------------------------------------- where it stops, and how square
    pushed = lambda dy, dz=0., dx=0.: r101.posed(mesh, 0., seat_blend, (float(dx), float(dy), float(dz)))
    stop_at = first_contact(lambda dy: overlap(near, pushed(dy)) > 1e-6, 0., .6)
    blocks = d.blocks()
    met = near ^ pushed(stop_at + .10)
    by_blocks = overlap(met, blocks.translate((0., stop_at + .10, 0.)))
    sides = [rnd(h.vol((near ^ pushed(stop_at + .10)) ^ h.box(*x, -9, 4, 0, 20)), 5) for x in ((0, 20), (-20, 0))]
    nose = lambda dy: float((pushed(dy) ^ h.box(10.4, 11.6, -1.2, 0., 10., 12.5)).min_gap(near ^ h.box(9.9, 13.3, -.31, .2, 10.2, 12.2), 2.))
    stop = dict(meets_the_holder_at_dy_mm=rnd(stop_at), by='the two blocks under the ear roots, on the holder\'s near face', pushed_0p10_further_into_the_holder_mm3=rnd(h.vol(met), 4),
                of_which_the_blocks_mm3=rnd(by_blocks, 4), right_and_left_mm3=sides, ear_nose_to_the_groove_end_mm=dict(drawn_seat=rnd(nose(0.)), at_the_stop=rnd(nose(stop_at - .002))),
                block_face_on_the_holder_mm2_each=rnd((d.BLOCK_X[1] - d.BLOCK_X[0]) * (r101.GROOVE['floor_z_mm'] - d.BLOCK_Z), 2))
    if not .03 <= stop_at <= .07 or by_blocks < .9 * h.vol(met) or abs(sides[0] - sides[1]) > 1e-3 or stop['ear_nose_to_the_groove_end_mm']['at_the_stop'] < .10:
        failed.append('the stop is not the two blocks, square, 0.05 past the seat with the ear noses clear')
    up = first_contact(lambda dz: overlap(near, pushed(0., dz)) > 1e-6, 0., .6)
    down = first_contact(lambda dz: overlap(near, pushed(0., -dz)) > 1e-6, 0., .6)
    side = first_contact(lambda dx: rail_blend(mesh, near, (float(dx), 0., 0.)) is None, 0., .8)
    pivot = np.array([0., -2.75, (d.PLATE[0] + d.PLATE[1]) / 2 + .05])        # the middle of the ears in the grooves, at the middle of their up and down play

    def tipped(deg, dy=0.):
        return seated.translate(tuple(-pivot)).rotate((float(deg), 0., 0.)).translate(tuple(pivot + (0., dy, .05)))
    nose_up = first_contact(lambda a: overlap(near, tipped(a)) > 1e-6, 0., 8.)
    nose_down = first_contact(lambda a: overlap(near, tipped(-a)) > 1e-6, 0., 8.)
    play = dict(up_to_the_groove_roofs_mm=rnd(up), down_to_the_groove_floors_mm=rnd(down), sideways_until_a_rail_is_fully_bent_mm=rnd(side),
                tips_front_up_until_it_binds_deg=rnd(nose_up, 2), tips_front_down_until_it_binds_deg=rnd(nose_down, 2),
                pressed_up_by_the_wires=dict(into_the_holder_mm3=rnd(overlap(body, pushed(0., up - .005)), 6), paw_over_the_board_mm=rnd(.30 + up - .005), strap_underside_over_the_board_top_mm=rnd(d.UNDER - d.BOARD_TOP + up - .005)))
    if not .18 <= up <= .22 or not .08 <= down <= .12 or play['pressed_up_by_the_wires']['into_the_holder_mm3'] > 1e-5:
        failed.append('the keeper\'s play in the grooves is not R101\'s 0.20 up and 0.10 down')

    # ---------------------------------------------------------------- the board and what is on it
    floats = [(dx, dy, dz) for dx in (-.31, 0., .31) for dy in (-.10, .12, .345) for dz in (0., .30)]
    poses = dict(drawn=seated, at_the_stop=pushed(stop_at - .002), pressed_up=pushed(0., up - .005))
    onto = dict(into_the_board_mm3=rnd(max(overlap(board.translate(f), k) for f in floats for name, k in poses.items() if not (name == 'pressed_up' and f[2] > 0)), 6),
                into_board_parts_mm3=rnd(max(overlap(c, k) for c in comps.values() for k in poses.values()), 6), board_positions=len(floats),
                to_the_board_mm=rnd(seated.min_gap(board, 3.)), strap_to_the_board_end_mm=dict(drawn=rnd(1.30 - d.STRAP_Y[1]), board_hard_back_and_keeper_at_the_stop=rnd(1.30 - .10 - d.STRAP_Y[1] - stop_at)),
                to_parts_mm={name: rnd(seated.min_gap(c, 6.)) for name, c in comps.items() if name in ('shield', 'antenna', 'pdm_microphone')},
                paw_tip_to_the_first_pad_zone_mm=dict(drawn=rnd(min(y - w for _, y, w in h17.pad_rows()) - d.PAW_Y[1]), at_the_stop=rnd(min(y - w for _, y, w in h17.pad_rows()) - d.PAW_Y[1] - stop_at)),
                over_the_shield='nothing: the strap ends 2.6 mm behind the board and only the two corner paws are over it, as before')
    if onto['into_the_board_mm3'] > 2e-4 or onto['into_board_parts_mm3'] > 1e-6 or onto['paw_tip_to_the_first_pad_zone_mm']['at_the_stop'] < .2:
        failed.append('the keeper meets the board, a part on it, or a pad zone')

    # ---------------------------------------------------------------- the wires under the strap
    ramp = near ^ h.box(-2.3, 2.3, -5., d.STRAP_Y[1] + .01, 6., 11.)
    under = float(strap.min_gap(ramp, 4.))
    wires = dict(
        passage=dict(height_over_the_board_top_mm=rnd(d.UNDER - d.BOARD_TOP), level_width_mm=2 * d.CHANNEL_HALF, strap_to_the_holder_ramp_on_the_centre_line_mm=rnd(under),
                     nothing_else_of_the_holder_under_the_strap=bool(h.vol((near ^ h.box(-9.9, 9.9, -5., d.STRAP_Y[1], 9.5, 11.)) - h.box(-2.3, 2.3, -6, 0, 0, 20)) < 1e-6),
                     run_down_from_the_board_end_mm=rnd(1.30 - d.STRAP_Y[1])),
        gauges={})
    for name, count, dia in (('nine_1p0_mm_leads', 9, 1.0), ('nine_0p8_mm_leads', 9, 0.8)):
        row = leads(count, dia, d.UNDER)
        high = leads(count, dia, d.UNDER + .30)
        way_in = max(overlap(row, r101.posed(mesh, 0., 0., (0., float(dy), 0.))) for dy in np.linspace(-TRAVEL, 0., 49))
        wires['gauges'][name] = dict(row_wide_mm=rnd(count * dia), room_each_side_on_the_level_part_mm=rnd(d.CHANNEL_HALF - count * dia / 2), tops_at_the_underside_into_the_keeper_on_the_way_in_mm3=rnd(way_in, 6),
                                     into_the_holder_mm3=rnd(overlap(row, body), 6), lying_on_the_board_top_is_pressed_down_mm=rnd(max(0., d.BOARD_TOP + dia - d.UNDER)),
                                     standing_0p30_higher_into_the_seated_strap_mm3=rnd(overlap(high, seated), 3),
                                     standing_0p30_higher_met_by_the_rounded_front_edge=bool(d.UNDER + .30 < d.UNDER + d.LEAD_FRONT[1]))
        if way_in > 1e-5 or overlap(row, body) > 1e-5 or count * dia > 2 * d.CHANNEL_HALF:
            failed.append(f'{name} do not pass under the strap in one row')
    g = r83.GAUGE_LEAD
    old_gauge = mf.Manifold.cylinder(g['y'][1] - g['y'][0], g['diameter'] / 2, g['diameter'] / 2, 32).rotate((-90., 0., 0.)).translate((g['x'], g['y'][0], g['z']))
    sleeve = r84._sleeve(True).translate((0., r84.LOOM_SEAT_DY, 0.))
    wires.update(
        fit_limits=dict(one_row='nine leads up to 1.3 mm across fit side by side on the level part (11.8 mm)', a_lead_this_far_over_the_board_top_is_ridden_over_mm=rnd(d.UNDER + d.LEAD_FRONT[1] - d.BOARD_TOP),
                        higher_than_that='meets the strap\'s 0.3 mm front face and has to be held down by hand while the keeper goes in',
                        stacked='two layers of leads do not fit over the centre ramp (1.09 mm there); beside it they can lie lower, the space under the strap is open',
                        not_known='how stiff the leads are, how high they stand off the pads, and so the push; a splice or a sleeve under the strap is not allowed for'),
        r83_return_lead_gauge=dict(at_mm=dict(x=g['x'], z=g['z'], diameter=g['diameter']), into_the_seated_keeper_mm3=rnd(overlap(old_gauge, seated), 4),
                                   reading='this lead was drawn 1.5 mm over the board, where R83 left the keeper open; R107\'s strap crosses there on purpose, so such a lead now goes under it'),
        battery_pair_below=dict(r84_lower_sleeve_to_the_seated_keeper_mm=rnd(sleeve.min_gap(seated, 6.)), r101_mm=rnd(sleeve.min_gap(old, 6.)), reading='the low strap they passed under is gone; nothing of the keeper is below the plate between the ears'),
        arithmetic=dict(assumed=dict(stiffness_mpa=E_ASSUMED_MPA, friction=FRICTION_ASSUMED, model='strap as a beam built in at both sides, load at mid span'),
                        strap_gives_mm_per_newton=rnd((2 * d.CHEEK) ** 3 / (192 * E_ASSUMED_MPA * (d.STRAP_Y[1] - d.STRAP_Y[0]) * (d.PLATE[1] - d.UNDER) ** 3 / 12), 4),
                        strap_stress_mpa_per_newton=rnd((2 * d.CHEEK) / 8 * 6 / ((d.STRAP_Y[1] - d.STRAP_Y[0]) * (d.PLATE[1] - d.UNDER) ** 2), 2),
                        hold_from_the_groove_roofs_n_per_newton_of_push=FRICTION_ASSUMED, hold_from_the_rails_as_r101_n=0.31))
    if under < 1.0 or not wires['passage']['nothing_else_of_the_holder_under_the_strap']:
        failed.append('something of the holder is closer than 1.0 mm under the strap')

    # ---------------------------------------------------------------- printing
    printed = r83._print_islands(new, np.linalg.inv(np.asarray(made['frames']['print_to_assembly'])))
    layers = (d.PLATE[1] - np.array([d.UNDER, d.PLATE[0], d.BLOCK_Z])) / d.LAYER
    printing = dict(pose='top face on the bed, as R25, R83 and R101', height_mm=rnd(made['record']['print_height_mm']), layer_assumed_mm=d.LAYER, **printed,
                    layers_from_the_bed_face=dict(strap_over_the_wires=rnd(layers[0], 2), plate=rnd(layers[1], 2), blocks=rnd(layers[2], 2)),
                    smallest_features_mm=dict(rail=r101.RAIL_W, slit=r101.SLIT_W, block=[rnd(d.BLOCK_X[1] - d.BLOCK_X[0]), rnd(d.GRIP_Y[1] - d.GRIP_Y[0])], strap_edge_at_its_front_face=rnd(d.PLATE[1] - d.UNDER - d.LEAD_FRONT[1])),
                    supports='none meant: everything stands on the bed face or on plastic below it; R101\'s 12.5 mm bridge (the low strap) is gone')
    if printed['islands_starting_on_nothing'] or printed['printed_over_air'] or any(abs(v - round(v)) > 1e-3 for v in layers):
        failed.append('something starts in the air in the print, or a level is off the 0.2 mm layers')

    report = dict(revision='R107', part=d.KEEPER, physical_fit_verified=False, sliced=False,
                  inputs=dict(r101_keeper_sha256=d.R101_KEEPER_SHA, r102_holder_sha256=digest(d.R102_HOLDER)),
                  outputs={k: dict(file=v.name, sha256=digest(v)) for k, v in files.items()}, frames=made['frames'],
                  source_sha256={name: digest(d.HERE / name) for name in ('design107.py', 'check107.py')},
                  solid=solid, slide=slide, stop=stop, play=play, board=onto, wires=wires, printing=printing,
                  not_known=['how hard Ethan\'s nine leads push up, and how that lasts', 'friction of the printed ears on the printed groove roofs', 'rail preload after it has sat bent',
                             'which keeper (R83 or R101) Ethan\'s experience is from', 'printed fit of the blocks on the holder\'s near face'],
                  failed=failed, passes=not failed)
    (d.OUT / 'keeper107.json').write_text(json.dumps(report, indent=1) + '\n')
    for key in ('solid', 'slide', 'stop', 'play', 'board', 'printing'):
        note(key, report[key])
    note('wires', {k: v for k, v in wires.items() if k != 'fit_limits'})
    note('FAILED' if failed else 'passed', failed)
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
