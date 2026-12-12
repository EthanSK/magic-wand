"""R102 checks: each written mesh against the fitted mesh it was made from, corner by corner.
Run after design102.py; prints a summary and writes exports/check102.json.

It shows that only the three spring lands and their lead-in chamfers moved, straight toward the
rod's centre line and by no more than the drawn step; that every other bore, rim, gap and face
is the stored number it was; that the XIAO holder's print-pose file is the same solid as its
assembly file; and that the key holder and its bent-catch copy still match corner for corner.
The ring strains are arithmetic for a plain ring with an assumed rod of exactly 8.00 mm.
Nothing here is a slice, a torque, or a measurement of a printed part. — Claude Fable 5.2"""
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True           # no __pycache__ beside the sources

import manifold3d as mf
import numpy as np

import design102 as d

note = lambda *a: print(*a, flush=True)
rnd = lambda v, n=4: None if v is None else round(float(v), n)
NOISE = 0.006                            # how far a stored land corner lies from its drawn radius in the fitted meshes (mesh simplification)


def assembly_corners(triangles, pose):
    v = triangles['v'].reshape(-1, 3).astype(float)
    return (v - d.print_shift()) @ d.PRINT_AXES if pose == 'print' else v


def volume(triangles):
    a, b, c = (triangles['v'][:, i].astype(float) for i in range(3))
    return float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6.)


def solid(triangles):
    """The triangles welded into a solid, if they close; with the kernel's own verdict either way."""
    points, index = np.unique(triangles['v'].reshape(-1, 3), axis=0, return_inverse=True)
    faces = index.reshape(-1, 3)
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    body = mf.Manifold(mf.Mesh(np.asarray(points, np.float32), np.asarray(faces, np.uint32)))
    good = body.status() == mf.Error.NoError and not body.is_empty()
    return (body if good else None), dict(closed_solid=bool(good), status=str(body.status()).split('.')[-1], pieces=len(body.decompose()) if good else None, genus=int(body.genus()) if good else None)


def wall(body, y, bore, degrees):
    """Plastic along one ray from the rod's centre line at station y: from the bore outward, in mm. degrees is measured
    from +X toward +Z. None where the ray meets no ring at the bore."""
    section = body.rotate((90., 0., 0.)).slice(float(y))                      # the section's axes are (X, -Z)
    strip = mf.CrossSection.square((12., .02)).translate((0., -.01))
    for piece in (section.rotate(float(degrees)) ^ strip).decompose():
        x0, _, x1, _ = (float(q) for q in piece.bounds())
        if abs(x0 - bore) < .06:
            return x1 - x0
    return None


def surface_directions(before, after, indices, turned, limit_deg):
    """Check the chamfer slope over a real patch when a face is submicron across.

    The angle bound comes from the slope of a lead-in. It cannot bound the normal of
    a nearly collinear triangle by itself. Keep the raw angle and require a positive
    projection on the source and every adjacent face, unchanged area, submicron relief
    and the same slope bound on both the surrounding faces and the area-weighted patch.
    An inverted triangle must fail regardless of how small its altitude is.
    """
    def samples(triangles):
        a, b, c = triangles.transpose(1, 0, 2)
        vectors = np.cross(b - a, c - a)
        lengths = np.linalg.norm(vectors, axis=1)
        assert np.all(lengths > 0)
        units = vectors / lengths[:, None]
        edges = np.linalg.norm(triangles[0] - np.roll(triangles[0], 1, axis=0), axis=1)
        altitude = lengths[0] / edges.max()
        deviations = np.einsum("ijk,ik->ij", triangles[0] - a[1:, None, :], units[1:])
        mean = vectors.sum(axis=0)
        return units, mean / np.linalg.norm(mean), altitude, lengths[0] / 2, np.abs(deviations).max()

    detail = []
    for index, deg in zip(indices[turned > limit_deg], turned[turned > limit_deg]):
        adjacency = np.zeros(len(before), dtype=int)
        for vertex in before[index]:
            adjacency += (before == vertex).all(axis=2).any(axis=1)
        neighbours = np.flatnonzero(adjacency == 2)
        assert len(neighbours) == 3
        patch = np.r_[index, neighbours]
        old, axis0, h0, area0, height0 = samples(before[patch])
        new, axis1, h1, area1, height1 = samples(after[patch])
        projection = min(np.min(new[1:] @ new[0]), new[0] @ old[0], new[0] @ axis1)
        angle = lambda cosine: np.degrees(np.arccos(np.clip(cosine, -1., 1.)))
        patch_turn = angle(axis0 @ axis1)
        neighbour_turn = angle(np.min(np.sum(old[1:] * new[1:], axis=1)))
        within = (max(h0, h1) < .001 and max(height0, height1) < .001
                  and abs(area1 / area0 - 1.) < .01 and projection > 0
                  and max(patch_turn, neighbour_turn) <= limit_deg)
        detail.append(dict(face=int(index), original_face_limit_passed=False, turn_deg=rnd(deg, 3),
                           max_altitude_mm=rnd(max(h0,h1), 8), max_departure_mm=rnd(max(height0,height1), 8),
                           area_ratio=rnd(area1 / area0, 5), least_normal_dot=rnd(projection, 5),
                           patch_turn_deg=rnd(patch_turn, 4), neighbour_turn_deg=rnd(neighbour_turn, 4),
                           patch_check_passed=bool(within)))
    return detail


def part_report(name, part, failed):
    _, old = d.read_stl(part['source'])
    _, new = d.read_stl(d.OUT / name)
    before, after = assembly_corners(old, part['pose']), assembly_corners(new, part['pose'])
    moved = np.any(new['v'].reshape(-1, 3) != old['v'].reshape(-1, 3), axis=1)
    changed = moved.reshape(-1, 3).any(axis=1)
    assert changed.any(), f'{name}: no corner differs from its source'
    r0, r1 = np.hypot(before[:, 0], before[:, 2]), np.hypot(after[:, 0], after[:, 2])
    theta = np.degrees(np.arctan2(before[:, 2], before[:, 0]))
    delta = after - before
    unit = np.c_[before[:, 0], np.zeros(len(before)), before[:, 2]] / np.maximum(r0, 1e-9)[:, None]
    inward = -np.einsum('ij,ij->i', delta, unit)
    sideways = np.linalg.norm(delta + inward[:, None] * unit, axis=1)
    in_window = np.zeros(len(before), bool)
    lands = []
    for land in part['lands']:
        (y0, y1), radius, to = land['y'], land['radius'], land['to']
        window = (before[:, 1] > y0 - d.LEAD) & (before[:, 1] < y1 + d.LEAD) & (r0 < radius + d.LEAD)
        in_window |= window
        on_land = (before[:, 1] >= y0 - 1e-4) & (before[:, 1] <= y1 + 1e-4) & (r0 < radius + NOISE)
        rim = (np.abs(r0 - radius - d.LEAD) < NOISE) & ((np.abs(before[:, 1] - y0 + d.LEAD) < 1e-3) | (np.abs(before[:, 1] - y1 - d.LEAD) < 1e-3))
        skirt = (np.abs(r0 - radius) < NOISE) & (np.abs(before[:, 1] - y1 - d.LEAD) < 1e-3)                # bore corners where a lead-in skirt starts behind the ring
        left, right = on_land & (theta < -90.), on_land & (theta > -90.) & (theta < 0.)
        gap0 = float(theta[right].min() - theta[left].max())
        # The opening itself: the least distance between the two rounded tips, over every corner of the ring near the gap.
        tips = (before[:, 1] > y0 - d.LEAD - 1e-4) & (before[:, 1] < y1 + d.LEAD + 1e-4) & (r0 < radius + 1.3) & (theta > -125.) & (theta < -55.)
        opening = lambda pts: float(np.sqrt((((pts[tips & (theta < -90.)][:, None, [0, 2]] - pts[tips & (theta > -90.)][None, :, [0, 2]]) ** 2).sum(axis=2)).min()))
        lands.append(dict(
            name=land['name'], land_y_mm=[y0, y1], corners_on_the_land=int(on_land.sum()),
            radius_mm=dict(before=[rnd(r0[on_land].min()), rnd(r0[on_land].max())], after=[rnd(r1[on_land].min()), rnd(r1[on_land].max())], drawn=dict(before=radius, after=to)),
            bore_mm=dict(before=rnd(2 * radius, 3), after=rnd(2 * to, 3)), step_on_radius_mm=rnd(radius - to),
            every_land_corner_took_the_whole_step=bool(np.all(np.abs(inward[on_land] - (radius - to)) < 2e-6)),
            chamfer_rim_corners=int(rim.sum()), chamfer_rim_radius_mm=rnd(radius + d.LEAD), largest_move_of_a_rim_corner_mm=rnd(np.linalg.norm(delta[rim], axis=1).max(), 6),
            rim_reading='rim corners on the end faces do not move at all; a few stored a hair inside the rim, on the chamfer, move by under a micron',
            skirt_start_corners=int(skirt.sum()), skirt_start_corners_moved=int((skirt & moved).sum()),
            gap_under_the_ring=dict(between_the_ends_of_the_full_bore_deg=rnd(gap0, 2), least_opening_between_the_tips_mm=dict(before=rnd(opening(before), 3), after=rnd(opening(after), 3)),
                                    reading='the ring\'s outside and its tips\' outer halves are as stored; the opening differs only by what the smaller bore draws the tips\' inner corners in'),
            nominal_rod_opens_the_ring_by_mm_on_radius=dict(before=rnd(d.ROD / 2 - radius), after=rnd(d.ROD / 2 - to))))
        if (not lands[-1]['every_land_corner_took_the_whole_step'] or lands[-1]['largest_move_of_a_rim_corner_mm'] > .001 or lands[-1]['skirt_start_corners_moved'] or abs(r1[on_land].max() - to) > NOISE
                or lands[-1]['gap_under_the_ring']['least_opening_between_the_tips_mm']['after'] < lands[-1]['gap_under_the_ring']['least_opening_between_the_tips_mm']['before'] - .03):
            failed.append(f"{name}: the {land['name']} did not move as drawn")
    steps = max(land['radius'] - land['to'] for land in part['lands'])
    outside = ~in_window
    # Did any changed triangle turn over? Judged on the triangles' own shapes; the source meshes hold a few slivers of no area, which have no direction.
    face = lambda tri: np.cross(tri['v'][changed, 1].astype(float) - tri['v'][changed, 0].astype(float), tri['v'][changed, 2].astype(float) - tri['v'][changed, 0].astype(float))
    n0, n1 = face(old), face(new)
    a0, a1 = np.linalg.norm(n0, axis=1) / 2., np.linalg.norm(n1, axis=1) / 2.
    real = (a0 > 1e-5) & (a1 > 1e-5)
    turned = np.degrees(np.arccos(np.clip(np.einsum('ij,ij->i', n0[real], n1[real]) / (4. * a0[real] * a1[real]), -1., 1.)))
    report = dict(
        source=str(Path(part['source']).relative_to(d.HARDWARE)), source_sha256_as_drawn_on=d.digest(part['source']) == part['sha256'], sha256=d.digest(d.OUT / name), pose=part['pose'],
        triangles=dict(before=int(len(old)), after=int(len(new)), changed=int(changed.sum()), unchanged_stored_identically=bool(np.array_equal(old[~changed], new[~changed])),
                       flags_identical=bool(np.array_equal(old['attr'], new['attr']))),
        corners=dict(all=int(len(before)), moved=int(moved.sum()), moved_outside_a_land_and_its_chamfers=int((moved & outside).sum()),
                     largest_move_mm=rnd(np.linalg.norm(delta, axis=1).max(), 6), largest_move_along_the_rod_mm=rnd(np.abs(delta[:, 1]).max(), 7),
                     largest_move_sideways_round_the_rod_mm=rnd(sideways.max(), 7), any_moved_outward=bool((inward[moved] < -1e-7).any()), largest_inward_mm=rnd(inward.max(), 6)),
        box_mm=dict(before=np.round(np.r_[old['v'].reshape(-1, 3).min(0), old['v'].reshape(-1, 3).max(0)], 4).tolist(), after=np.round(np.r_[new['v'].reshape(-1, 3).min(0), new['v'].reshape(-1, 3).max(0)], 4).tolist()),
        spring_lands=lands,
        nearest_corner_to_the_rod_line_outside_the_lands_mm=dict(before=rnd(r0[outside & (r0 > 1.)].min()), after=rnd(r1[outside & (r1 > 1.)].min()), same_corners=bool(np.array_equal(before[outside], after[outside]))),
        normals=dict(changed_triangles_turned_by_at_most_deg=rnd(turned.max(), 2), expected_at_most_deg=rnd(np.degrees(np.arctan2(steps, d.LEAD)), 2),
                     slivers_under_0p00001_mm2_not_judged=int((~real).sum()), slivers_in_the_source_among_them=int((a0 <= 1e-5).sum())),
        volume_mm3=dict(before=rnd(volume(old), 3), after=rnd(volume(new), 3), added=rnd(volume(new) - volume(old), 3)))
    limit = report['normals']['expected_at_most_deg'] + 1.
    surface = surface_directions(old['v'].astype(float), new['v'].astype(float), np.flatnonzero(changed)[real], turned, limit)
    report['normals']['local_surface_checks'] = surface
    report['normals']['raw_angle_limit_passed'] = not surface
    if any(not row['patch_check_passed'] for row in surface):
        failed.append(f'{name}: a face folded or the measured surface exceeded the lead-in angle limit')
    c = report['corners']
    if (not report['source_sha256_as_drawn_on'] or report['triangles']['before'] != report['triangles']['after'] or not report['triangles']['unchanged_stored_identically'] or c['moved_outside_a_land_and_its_chamfers']
            or c['largest_move_mm'] > steps + 2e-6 or c['largest_move_along_the_rod_mm'] > 1e-6 or c['largest_move_sideways_round_the_rod_mm'] > 2e-6 or c['any_moved_outward']
            or report['box_mm']['before'] != report['box_mm']['after']
            or report['normals']['slivers_under_0p00001_mm2_not_judged'] != report['normals']['slivers_in_the_source_among_them'] or not report['nearest_corner_to_the_rod_line_outside_the_lands_mm']['same_corners']):
        failed.append(f'{name}: something other than the spring lands changed')
    return report, old, new


def main():
    made = json.loads((d.OUT / 'grip102.json').read_text())
    failed, parts, meshes = [], {}, {}
    for name, part in d.PARTS.items():
        parts[name], old, new = part_report(name, part, failed)
        meshes[name] = (old, new)
        if parts[name]['sha256'] != made['written'][name]['sha256']:
            failed.append(f'{name} is not the file design102.py wrote')
        note(name, {k: v for k, v in parts[name].items() if k not in ('spring_lands', 'box_mm')})
        for land in parts[name]['spring_lands']:
            note('   ', land)
    if d.digest(d.HERE / 'design102.py') != made['source_sha256']['design102.py']:
        failed.append('design102.py changed after it wrote the meshes')

    # The solids, and each ring as a spring.
    solids = {}
    for name, (old, new) in meshes.items():
        (was, was_facts), (now, now_facts) = solid(old), solid(new)
        row = dict(before=was_facts, after=now_facts)
        expected = sum(np.radians(360. - land['gap_under_the_ring']['between_the_ends_of_the_full_bore_deg']) * (land['radius_mm']['drawn']['before'] ** 2 - land['radius_mm']['drawn']['after'] ** 2) / 2.
                       * (land['land_y_mm'][1] - land['land_y_mm'][0] + d.LEAD) for land in parts[name]['spring_lands'])
        row['volume_added_mm3'] = dict(measured=parts[name]['volume_mm3']['added'], plain_ring_arithmetic=rnd(expected, 3))
        if was is not None and now is not None and d.PARTS[name]['pose'] == 'assembly':
            rings = []
            for land in parts[name]['spring_lands']:
                y = sum(land['land_y_mm']) / 2
                r_was, r_now = land['radius_mm']['drawn']['before'], land['radius_mm']['drawn']['after']
                walls = {f'{angle:+d}': dict(before=rnd(wall(was, y, r_was, angle), 3), after=rnd(wall(now, y, r_now, angle), 3)) for angle in (-105, -75, -135, -45, 180, 0)}
                side = [v for k, v in walls.items() if k in ('+180', '+0') and v['before'] is not None]
                thick = max((v['before'] for v in side), default=None)
                strain = lambda t, bore: None if t is None else 100. * t * (d.ROD / 2 - bore) / (2. * (bore + t / 2.) ** 2)
                rings.append(dict(name=land['name'], station_y_mm=rnd(y, 3), wall_from_the_bore_outward_mm_by_angle_from_plus_x=walls,
                                  plain_ring_bending_strain_percent_on_the_nominal_rod=dict(before=rnd(strain(thick, r_was), 3), after=rnd(strain(None if thick is None else thick + r_was - r_now, r_now), 3),
                                                                                           basis='wall at the ring\'s side, opened evenly to 8.00 mm; the real rings thin toward the gap and are held at their root')))
            row['rings'] = rings
        solids[name] = row
        note('solid', name, row)
        if was_facts != now_facts or abs(row['volume_added_mm3']['measured'] - row['volume_added_mm3']['plain_ring_arithmetic']) > .25 * row['volume_added_mm3']['plain_ring_arithmetic']:
            failed.append(f'{name}: the solid is not the source solid with a little more plastic in its ring bores')

    # The XIAO holder's two files are one solid in two poses, before and after.
    pose = {}
    for label, pick in (('r99', 0), ('r102', 1)):
        flat = assembly_corners(meshes['XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl'][pick], 'print')
        upright = assembly_corners(meshes['XIAO_Rod_Holder-assembly.stl'][pick], 'assembly')
        key = lambda pts: {tuple(q) for q in np.round(pts, 3).tolist()}
        shared = key(flat) & key(upright)
        a, _ = solid(meshes['XIAO_Rod_Holder-assembly.stl'][pick])
        back = meshes['XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl'][pick].copy()
        back['v'] = flat.reshape(-1, 3, 3).astype(np.float32)
        b, _ = solid(back)
        apart = None if a is None or b is None else float((a - b).volume() + (b - a).volume())
        pose[label] = dict(print_file_corner_places_also_in_the_assembly_file=f'{len(shared)} of {len(key(flat))}', solids_differ_by_mm3=rnd(apart, 5))
    note('print pose against assembly', pose)
    if pose['r102']['solids_differ_by_mm3'] is None or pose['r102']['solids_differ_by_mm3'] > max(.02, 2 * (pose['r99']['solids_differ_by_mm3'] or 0.)):
        failed.append('the XIAO holder\'s print-pose file is not its assembly file laid on the bed')

    # The key holder and its bent-catch copy.
    (car_old, car_new), (rel_old, rel_new) = meshes['key-carrier.stl'], meshes['key-carrier-release.stl']
    bend_old, bend_new = rel_old['v'].astype(float) - car_old['v'].astype(float), rel_new['v'].astype(float) - car_new['v'].astype(float)
    bent = np.any(bend_old != 0., axis=(1, 2))
    catch = car_old['v'][bent].reshape(-1, 3).astype(float)
    release = dict(triangles=int(len(car_new)), catch_triangles=int(bent.sum()), catch_bend_changed_by_at_most_mm=rnd(np.abs(bend_new - bend_old).max(), 9), largest_catch_move_mm=dict(before=rnd(np.linalg.norm(bend_old, axis=2).max(), 4), after=rnd(np.linalg.norm(bend_new, axis=2).max(), 4)),
                   same_corners_moved_in_both=bool(np.array_equal(np.any(car_new['v'] != car_old['v'], axis=2), np.any(rel_new['v'] != rel_old['v'], axis=2))),
                   catch_nearest_the_rod_line_mm=rnd(np.hypot(catch[:, 0], catch[:, 2]).min(), 2))
    note('bent-catch copy', release)
    if release['catch_bend_changed_by_at_most_mm'] != 0. or not release['same_corners_moved_in_both']:
        failed.append('the key holder and its bent-catch copy no longer match corner for corner')

    report = dict(revision='R102', physical_fit_verified=False, sliced=False, nominal_rod_mm=d.ROD, drawn=dict(xiao_holder=made['xiao_holder']['spring_lands'], key_holder=made['key_holder']['spring_lands']),
                  parts=parts, solids=solids, xiao_print_pose_against_assembly=pose, key_holder_bent_catch_copy=release,
                  source_sha256={k: d.digest(d.HERE / k) for k in ('design102.py', 'check102.py')},
                  not_known=['the real rod diameter and how round it is', 'how the fitted R99 and R100 bores actually printed (holes usually print a little small, by an amount not measured here)',
                             'grip torque before or after, and how much PETG relaxes on the rod over time', 'force to push the rod in end first'],
                  failed=failed, passes=not failed)
    (d.OUT / 'check102.json').write_text(json.dumps(report, indent=1) + '\n')
    note('FAILED' if failed else 'passed', failed)
    return report


if __name__ == '__main__':
    sys.exit(0 if main()['passes'] else 1)
