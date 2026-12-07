"""R97 XIAO holder: the wires' way out on the right is opened as wide as R84 opened the left.
Nothing that seats the board, holds the keeper or guides the USB plug is changed. Run this file
to write the holder's two STL files into exports/; it calls no slicer, printer or other export.

Ethan, after fitting the resoldered board in the R84 holder: "The hole isn't big enough on the
right side to squeeze all the wires through, at least now. It was just about before ... because
of the massive ground thingy ... the wires need like a bigger thing to go through, more space to
go through ... I can just about squish it in, but not ideal." Of an older holder he likes: it
"fits nicely ... because it pushes it down and then the friction holds it in place."

Which side. Looking down on the board with the USB end away from you, Ethan's right is +X.
Measured by GPT-6.2 Astra on the R84 assembly mesh: under the right rail the near arm goes up
as a full block, X 7.02 to 11.90, so from the latch fin's foot (X 2.30) the way out is 4.72 mm
wide. On the left R84 already carries that arm up only as a 1.40 mm web at its outer edge.

What changes, all of it at the rear-right corner under the rail:
1. The right near arm goes up to the rail only as a 1.40 mm web at its outer edge, X 10.50 to
   11.90, the same three-road web as the left one that printed in R84. The way out on the
   right is then 8.20 mm wide (was 4.72), from the fin's foot to the web.
2. The thin top of that arm, which reached in under the board's rear-right seat, is taken off
   between X 7 and X 10, as R84 did on the left. With the arm gone beneath it, it would be a
   loose 0.4 mm sheet across the wires.
Both are done by R84's own builder, told to treat the right near arm as it treats the left.

What does not change: the board's seats (top at Z 12.10), both rear stops (faces at Y 1.20) and
front pads, the keeper's posts, grooves and tooth, the latch block and its fin (X 0.7 to 1.5,
foot to 2.30), the USB end face, the rod rings, everything at or below Z 7.18, and the left
side's relief. The board is pushed down and held by the same keeper on the same seats: the
friction fit Ethan likes is not loosened. The holder's outside size is the same, so it lies on
the print bed exactly as R84 did and the rear stops' faces fall on the same print layers.

Left alone on purpose (RIGHT_CORNER_AS_LEFT, off): the right seat block's lower inner edge is
not eased and the shelf under the right rear stop keeps its full 1.0 mm. Both sit above Z 11.10,
over the opened way, not in it. Switched on they become the left corner's shapes (a 0.46 mm
ease, a 0.54 mm shelf) for a little more room right under the board's D7 and D8 corner.

Limits. The ground splice and the bundle have not been measured. Astra's box (X 2.65 to 10.15,
Z 7.50 to 10.15, Y -5 to 5) is a stand-in with 0.35 mm to the fin's foot and to the web; it is
not Ethan's wires. The opened window at the near end is X 2.30 to 10.50 and Z 7.20 (the top of
the old arm, kept) to 10.50 (the rail's underside); inboard of X 7.02 it goes on down to the
deck. The right rail's near end now stands on a 1.40 mm web like the left; that has printed and
held on the left, and has not been load-tested on either side. Nothing here has been sliced or
printed. Coordinates as R84: X across the board, +Y toward USB, +Z above the board, mm.
 — Claude Fable 5.2"""
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r84-raised-xiao'))
import design84 as r84  # noqa: E402

r83, r25, h = r84.r83, r84.r25, r84.h
HOLDER = r84.HOLDER
LIFT, SPLIT_Z = r84.LIFT, r84.SPLIT_Z
R84_HOLDER = r84.OUT / f'{HOLDER}-assembly.stl'          # the printed R84 holder: what R97 is measured against, never rewritten
R84_REPORT = r84.OUT / 'raised84.json'                   # R84's own record of that file and of how it lies on the bed

# ------------------------------------------------------------------ the wires' way out on the right
# Ethan: "the wires need like a bigger thing to go through, more space to go through". The right near arm stood in that way as a
# full block. It now goes up as R84's left one does. Measured by GPT-6.2 Astra on the R84 mesh; relieved by Claude Fable 5.2.
NEAR_RIGHT_WEB = r84.NEAR_LEFT_WEB       # 1.40: what is left of the right near arm's continuation, at its outer edge. Three roads, as the left
_left = r84.ARM_TOP_CUT                  # R84's cut on the left, before the lift: X -10 to -7, Y -1.7 to 2.6, Z 7.15 to 7.75
ARM_TOP_CUT = dict(x=(-_left['x'][1], -_left['x'][0]), y=_left['y'], z=(_left['z'][0] + LIFT, _left['z'][1] + LIFT))
#                  the same cut on the right, after the lift: X 7 to 10, Z 10.45 to 11.05. It stops 0.5 mm short of the web, as on the
#                  left, so the web meets the rail through the same small ledge. The shelf under the right rear stop starts at 11.10.
RIGHT_CORNER_AS_LEFT = False             # off: minimum relief. On: the right seat block's lower inner edge is eased 0.46 mm and the shelf
#                  under the right rear stop is thinned from 1.0 to 0.54 mm, exactly as R84 has them on the left. The seat's top, the
#                  stop's face and the board's pocket are the same either way.
# Where plastic may be missing compared with R84 (X0, X1, Y0, Y1, Z0, Z1). Everything outside these must be R84's, to the last corner.
RELIEF_ZONES = [(6.90, 10.60, -1.80, 9.00, SPLIT_Z - .10, ARM_TOP_CUT['z'][1] + .01)]
if RIGHT_CORNER_AS_LEFT:
    RELIEF_ZONES.append((5.90, 7.80, -.80, 3.70, 7.45 + LIFT, 8.26 + LIFT + .01))
GAUGE = (2.65, 10.15, -5.0, 5.0, 7.50, 10.15)            # Astra's stand-in for an unsqueezed bundle on the right. Not a measurement of Ethan's wires


@contextmanager
def right_exit_relieved():
    """While this is open, R84's builder carries the right near arm up as it carries the left: only a
    web at its outer edge. Ethan needs the room that arm took. R84's own arm finder is stood in for
    (and, only with RIGHT_CORNER_AS_LEFT, its right shelf depth); both are put back however the block ends."""
    plain, shelves = r84._pieces, dict(r84.SHELF_UNDER)

    def pieces(body):
        arms, hill, far = plain(body)
        narrowed, found = [], []
        for arm in arms:
            x0, y0, x1, y1 = (float(v) for v in arm.bounds())
            if x0 > 0 and y0 < 0:                        # the right near arm: Astra measured it X 7.02 to 11.90, from Y -1.60
                found.append((round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)))
                arm = arm ^ mf.CrossSection.square((NEAR_RIGHT_WEB, 40.)).translate((x1 - NEAR_RIGHT_WEB, -20.))
                assert arm.area() > 1., 'the right near web is empty'
            narrowed.append(arm)
        assert len(found) == 1, ('expected one right near arm', found)
        NOTES['right_near_arm_section_was_x0_y0_x1_y1_mm'] = found[0]
        return narrowed, hill, far

    r84._pieces = pieces
    if RIGHT_CORNER_AS_LEFT:
        r84.SHELF_UNDER['right'] = r84.SHELF_UNDER['left']
    try:
        yield
    finally:
        r84._pieces = plain
        r84.SHELF_UNDER.clear()
        r84.SHELF_UNDER.update(shelves)


def arm_top_cut():
    """The thin top of the right near arm, under the board's rear-right seat. R84 took the same sheet
    off the left: with the arm gone beneath it, it is a loose 0.4 mm sheet across the wires' way out."""
    c = ARM_TOP_CUT
    return h.box(*c['x'], *c['y'], *c['z'])


def seat_ease():
    """Only with RIGHT_CORNER_AS_LEFT: R84's 45 degree ease on the lower inner edge of the rear seat block,
    mirrored to the right. The seat's top, where the board rests, is not touched."""
    e = r84.SEAT_EASE
    outline = [(7.30 + e, 7.80), (7.30, 7.80 + e), (7.20, 7.80 + e), (7.20, 7.50), (7.30 + e, 7.50)]     # anticlockwise in (X, Z), before the lift
    section = mf.CrossSection([np.array(outline)])
    assert section.area() > .1, 'the seat ease is inside out'
    return r83._along_y(section, -.75, 3.60).translate((0, 0, LIFT))


NOTES = {}


def holder(old=None):
    """The R97 holder in the assembly frame: R84's, built by R84's own functions from the same R25 mesh,
    with the right near arm carried up as a web and its loose top taken off."""
    if old is None:
        old = h.h22.read(r25.OUT / f'{HOLDER}-assembly.stl')
    with right_exit_relieved():
        whole = r84.raised(old) + r84.end_face() + r84.rear_stops() + r84.front_pads()
    whole -= arm_top_cut()
    if RIGHT_CORNER_AS_LEFT:
        whole -= seat_ease()
    whole = whole.simplify(.0001)
    pieces = sorted(whole.decompose(), key=lambda s: -abs(s.volume()))
    assert sum(abs(s.volume()) for s in pieces[1:]) < .01, [round(abs(s.volume()), 4) for s in pieces[1:]]
    return pieces[0]


# ------------------------------------------------------------------ checks an author can run
def _digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def _box(shape):
    return None if shape.is_empty() else [round(float(v), 2) for v in shape.bounding_box()]


def exit_rows(shape, y=-1.0):
    """What stands at X > 0 on the line Y = y, at Astra's three heights: (X from, X to) for each piece."""
    rows = {}
    for z in (7.4, 8.5, 9.6):
        line = shape.slice(z) ^ mf.CrossSection.square((40., .02)).translate((-20., y - .01))
        spans = sorted((round(float(p.bounds()[0]), 2), round(float(p.bounds()[2]), 2)) for p in line.decompose() if p.area() > 1e-5)
        rows[f'z_{z:g}'] = [list(s) for s in spans if s[1] > 0]
    return rows


def relief(new, made=None):
    """R97 against the printed R84 holder: what is gone, where, and that nothing else moved. Light work only;
    the board, keeper, plug and loom checks R84 ran are in inherited()."""
    record = json.loads(R84_REPORT.read_text())['parts'][HOLDER]
    base = h.h22.read(R84_HOLDER)
    gone, added = base - new, new - base
    zones = h.union([h.box(*zone) for zone in RELIEF_ZONES])
    gauge = h.box(*GAUGE)
    up = (0., 0., LIFT)
    board, keeper = r84.h19.board_outline().translate(up), h.h22.read(r84.R83_KEEPER).translate(up)
    was, now = exit_rows(base), exit_rows(new)
    web = now['z_8.5'][-1] if now['z_8.5'] else None
    out = dict(
        baseline=dict(file=f'{R84_HOLDER.parent.parent.name}/exports/{R84_HOLDER.name}', sha256=_digest(R84_HOLDER), is_the_file_r84_recorded=_digest(R84_HOLDER) == record['assembly_stl_sha256']),
        box_mm=_box(new), r84_box_mm=_box(base), volume_mm3=dict(r84=round(float(base.volume()), 2), r97=round(float(new.volume()), 2), less=round(float(base.volume() - new.volume()), 2)),
        taken_from_r84=dict(mm3=round(h.vol(gone), 3), box_mm=_box(gone), outside_the_relief_zones_mm3=round(h.vol(gone - zones), 4), relief_zones=[list(z) for z in RELIEF_ZONES]),
        added_to_r84_mm3=round(h.vol(added), 4),
        right_side_at_y_minus_1=dict(r84=was, r97=now, web_mm=web, exit_width_from_fin_foot_mm=None if web is None else round(web[0] - r84.FIN_FOOT, 2),
                                     r84_exit_width_mm=round(was['z_8.5'][-1][0] - r84.FIN_FOOT, 2) if was['z_8.5'] else None),
        astra_stand_in_bundle=dict(box_mm=list(GAUGE), into_r84_mm3=round(h.vol(gauge ^ base), 3), into_r97_mm3=round(h.vol(gauge ^ new), 4),
                                   to_r97_mm=round(float(gauge.min_gap(new, 2.)), 3) if h.vol(gauge ^ new) < 1e-6 else 0., measured_bundle=False),
        seated=dict(board_into_the_holder_mm3=round(h.vol(new ^ board), 6), r83_keeper_into_the_holder_mm3=round(h.vol(new ^ keeper), 6)),
        right_corner_as_left=RIGHT_CORNER_AS_LEFT, notes=dict(NOTES), physical_fit_verified=False, sliced=False)
    if made is not None:
        to_print = np.linalg.inv(np.asarray(made['print_to_assembly']))
        out['printed'] = dict(pose='front face on the bed, as R84', same_place_on_the_bed_as_r84=bool(np.allclose(made['print_to_assembly'], record['print_to_assembly'], atol=.0002, rtol=0)),
                              print_height_mm=dict(r84=record['print_height_mm'], r97=made['print_height_mm']), **r83._print_islands(new, to_print))
        out['files'] = dict(assembly_stl_sha256=made['assembly_stl_sha256'], print_stl_sha256=made['stl_sha256'], export_drift_mm3=made['export_drift_mm3'])
    return out


def failures(report):
    """What the header promises, read off relief()'s numbers. An empty list is a pass."""
    bad = []
    if not report['baseline']['is_the_file_r84_recorded']:
        bad.append('the R84 holder file is not the one R84 recorded')
    if report['box_mm'] != report['r84_box_mm']:
        bad.append('the outside size changed, so it would not lie on the bed as R84 did')
    if report['added_to_r84_mm3'] > .05:
        bad.append('something was added to R84')
    if report['taken_from_r84']['outside_the_relief_zones_mm3'] > .05:
        bad.append('plastic is missing outside the rear-right corner')
    if not 5. < report['taken_from_r84']['mm3'] < 200.:
        bad.append('the amount taken is not a near arm\'s worth')
    web = report['right_side_at_y_minus_1']['web_mm']
    if web is None or abs(web[1] - web[0] - NEAR_RIGHT_WEB) > .03:
        bad.append('the right near web is not 1.40 mm at mid height')
    if max(report['seated'].values()) > .002:
        bad.append('the seated board or keeper meets the holder')
    printed = report.get('printed')
    if printed is not None and not printed['same_place_on_the_bed_as_r84']:
        bad.append('the print pose is not R84\'s')
    if printed is not None and printed['islands_starting_on_nothing']:
        bad.append('something starts on nothing in the print pose')
    return bad


def inherited(new, made):
    """R84's own heavy checks on the R97 solid: board travel and loading, plug, keeper routes, every legal board
    pose, guided entry and the left loom. Slow. One R84 number is expected to move: lifted_part_changed_anywhere_else
    now also counts the right arm's top, which R97 takes off on purpose."""
    old = h.h22.read(r25.OUT / f'{HOLDER}-assembly.stl')
    c, reg, entry, way = r84.checks(new, old, made), r84.registration(new), r84.guided_entry(new), r84.loom(new)
    bad = []
    travel, best = c['board_travel'], c['loading']['at_best']
    if not (.09 <= travel['back_mm']['r84'] <= .104 and .3 <= travel['forward_mm'] <= .36 and travel['seated_into_the_holder_mm3'] < .002):
        bad.append('board travel')
    if not (best['into_new_material_mm3'] == 0 and min(best['to_rear_stops'], best['to_front_pads_and_face']) >= .09):
        bad.append('loading')
    if not (c['cable']['moulding_into_the_holder_mm3'] == 0 and c['cable']['moulding_to_the_holder_mm'] >= .04):
        bad.append('plug moulding')
    k = c['keeper']
    if not (max(k['path_overlap_mm3'].values()) < .002 and k['straight_pull_is_blocked_mm3'] > .08 and max(k['seated_into_the_holder_mm3'], k['seated_into_the_board_mm3']) < .002):
        bad.append('keeper')
    if c['printed']['islands_starting_on_nothing']:
        bad.append('print islands')
    if not (reg['candidate_one_counterexample']['board_into_the_holder_mm3'] > .001 and reg['reference_moulding_least_gap_mm'] >= .04 and reg['socket_shell_least_gap_mm'] > 0):
        bad.append('registration')
    if not all(row['board_into_the_holder_mm3'] < 1e-4 and row['socket_shell_into_the_holder_mm3'] < 1e-4 and row['board_to_the_rear_stops_mm'] >= .05 for row in entry['rows']):
        bad.append('guided entry')
    route = way['lowered_route']
    if not (route['into_the_holder_mm3'] == 0 and route['to_the_holder_mm'] >= .10 and route['to_the_rod_mm'] >= .5):
        bad.append('left loom')
    return dict(holder=c, registration=reg, guided_entry=entry, loom=way, failed=bad)


# ------------------------------------------------------------------ export
def export(out=OUT):
    """Write XIAO_Rod_Holder-assembly.stl and XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl into out, by the
    same routine and so the same assembly-to-print transform as R84. Nothing else is written or run."""
    out = Path(out)
    source = r25.OUT / f'{HOLDER}-assembly.stl'
    assert _digest(source) == r84.R25_HOLDER_SHA, 'the R25 source mesh changed'
    new = holder(h.h22.read(source))
    was = h.h22.read(R84_HOLDER)
    # The print pose is set from the part's outside size. It must not have moved, or the rear stops' faces leave their print layers.
    assert np.allclose(new.bounding_box(), was.bounding_box(), atol=.0002, rtol=0), (new.bounding_box(), was.bounding_box())
    out.mkdir(parents=True, exist_ok=True)
    made = h.h22.export_new(HOLDER, new, out)
    return h.h22.read(out / f'{HOLDER}-assembly.stl'), made


def main(argv=()):
    new, made = export()
    report = relief(new, made)
    report['failed'] = failures(report)
    if '--inherited-checks' in argv:
        report['inherited_r84_checks'] = inherited(new, made)
        report['failed'] += report['inherited_r84_checks']['failed']
    print(json.dumps(report, indent=1, default=str), flush=True)
    assert not report['failed'], report['failed']
    return report


if __name__ == '__main__':
    main(sys.argv[1:])
