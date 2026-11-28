"""Build and check the R80 complete key-holder trial with a new disposable carrier base."""
from functools import lru_cache
from os.path import relpath
from pathlib import Path
from shutil import copyfile
from sys import argv, path as import_paths
from zipfile import ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
import_paths.insert(0, str(HERE.parent / 'carbon-rod-holders-r80-board-posts'))
import full80 as previous

v = previous.v
LABELS = previous.previous.LABELS
PRINT_NAME = 'R81-Breakaway-Base-A1-mini-PETG-print-only.3mf'


@lru_cache(maxsize=1)
def parts():
    import design81
    rows = []
    for original in previous.parts():
        row = dict(original)
        if row['name'] == 'Key_Carrier':
            row['panel'] = design81.panel_options(original['panel'])
        row['mesh_reference'] = relpath(row['source'], OUT)
        rows.append(row)
    return rows


def layout(folder):
    import design81
    from plate_preview import embed
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / 'layout.3mf'
    kit = previous.plate80.kit
    kit.printer.write_layout(parts(), target, kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
                             'R81 key holder with breakaway base', panel_builder=design81.panel_builder)
    embed(target)
    frame = v.read(folder / 'layout.frame.json')['parts']
    original = v.read(previous.EXPORTS / 'layout.frame.json')['parts']
    assert set(frame) == set(original) == LABELS
    for name, row in frame.items():
        assert row['source_sha256'] == original[name]['source_sha256'], name
        assert np.allclose(row['assembly_to_machine'], original[name]['assembly_to_machine'], atol=.001), name


def verify_bases(bases, *, minimum_base_mm2):
    # Broad R81 petals can stand independently until their shoulder webs meet
    # the rounded holder. The historical flood-fill starts in just one island.
    # Check all other objects normally, and every individual petal on both
    # base layers in release81, including its actual connection higher up.
    other_parts = {k: row for k,row in bases['parts'].items() if k != 'Key_Carrier'}
    other_minima = {k: value for k,value in minimum_base_mm2.items() if k != 'Key_Carrier'}
    v.verify(dict(bases, parts=other_parts), minimum_base_mm2=other_minima)
    carrier = bases['parts']['Key_Carrier']
    assert carrier['first_layer_total_mm2'] >= minimum_base_mm2.get('Key_Carrier',2849)
    assert carrier['bed_edge_mm'] >= 2


def verify_shoulders(shoulders):
    for name, station in shoulders.items():
        if station['longest_free_mm'] > 1.5 or any(
                not span['bounded_by_laid_beads'] for span in station['spans']):
            raise ValueError(f'Unresolved shoulder-web extrusion at {name}: {station}')


def review_spans(folder, shoulders):
    def refine_contact(name, span, coarse):
        # Refine only this carrier's two layer-three shoulder paths when the
        # exact G-code line bounds match an independently measured, anchored
        # span. All other runs retain the established native bridge check.
        if name == 'Key_Carrier' and span['layer'] == 3:
            for station in shoulders.values():
                for row in station['spans']:
                    if row['lines'] == span['gcode_lines'] and row['bounded_by_laid_beads']:
                        return dict(coarse, coarse_longest_free_mm=coarse['longest_free_mm'],
                                    longest_free_mm=row['length_mm'], sample_step_mm=station['sample_step_mm'])
        return coarse

    spans = previous.review78.inspect(folder, baseline=previous.EXPORTS, refine_contact=refine_contact)
    result = dict(archive_sha256=v.digest(folder/v.ARCHIVE), shoulder_layer_three=shoulders,
                  r80_reference_archive_sha256=v.digest(previous.EXPORTS/v.ARCHIVE), new_anchored_spans=spans)
    v.write(folder/'new-spans.json', result)
    return result


def audit(folder):
    from audit61 import old, b
    import passage80
    from release81 import measure
    measure(folder)
    from shoulder81 import inspect as shoulder_support
    shoulders = shoulder_support(folder)
    verify_shoulders(shoulders)
    print('Longest unbacked shoulder-web runs on layer three (mm):',
          {k: row['longest_free_mm'] for k,row in shoulders.items()}, flush=True)
    frame = v.read(folder / 'layout.frame.json')['parts']
    repair_names = {row['name'] for row in previous.plate80.parts()}
    # The existing R80 checker scans all actual bead types in the full print,
    # with the same expanded retainer window used for the accepted R80 plate.
    retainer = next(row['source'] for row in parts() if row['name'] == 'OP1_Lid_Stop')
    bounds = b.load(retainer).bounding_box()
    window = b.box(*(value for axis in range(3) for value in (bounds[axis]-1, bounds[axis+3]+1)))
    previous.audit80.audit(folder, part_rows=parts, route_windows={'OP1_Lid_Stop': window},
                          verify_bases=verify_bases)
    archive = folder / v.ARCHIVE
    review_spans(folder, shoulders)
    native = v.read(folder / 'OP1-hinge.gcode.native.json')
    assert native['return_code'] == 0 and not native['plates'][0]['warning_message']
    assert 'got warnings:' not in (folder / 'native/slice.log').read_text()
    # Add the permanent holder and pin routes to the four R80 repair pieces.
    points, labels = v.read_native(archive)
    positions = {name: np.asarray(row['assembly_to_machine']) for name, row in frame.items()}
    fits = {name: v.check_routes(routes, positions[name], points, labels)
            for name, routes in previous.previous.routes().items() if name not in repair_names}
    assert set(fits) == {'Key_Carrier'} and len(fits['Key_Carrier']) == 62
    assert all(not route['obstructed_poses'] for routes in fits.values() for route in routes.values()), fits
    probes = ('battery_seated', 'side_leaf_can_flex', 'leaf_is_free_of_floor',
              'pin_go_gauge_through_left_cheek', 'pin_go_gauge_through_right_cheek')
    assert all(fits['Key_Carrier'][key]['nearby_samples'] > 25 for key in probes)
    carrier = positions['Key_Carrier']
    controls = {side: [b.load(old.R58/'exports'/f'Socket_Backer_{side}-assembly.stl').translate((0,0,-3.5))]
                for side in ('Left','Right')}
    collisions = v.check_routes(controls, carrier, points, labels)
    assert all(row['obstructed_poses'] for row in collisions.values())
    v.write(folder/'fit.json', dict(archive_sha256=v.digest(archive), frame_sha256=v.digest(folder/'layout.frame.json'),
            parts=fits, lowered_backer_positive_controls=collisions,
            side_spring_midheight=previous.previous.old.spring_opening(points, carrier)))
    from deposition81 import compare
    compare(folder, points)
    del points
    v.write(folder/'rod.json', v.rod_bore(archive, carrier))
    passage80.report(folder)


def package(primary, reopened):
    import release61
    base_reports = ('OP1-hinge.gcode.native.json', 'fit.json', 'layers.json', 'bases.json',
                    'rod.json', 'separation-and-machine.json', 'release-contacts.json', 'hinge-deposition.json',
                    'new-spans.json')
    extra_reports = ('routes.json', 'post-sections.json', 'spring-gaps.json', 'before-pad-removal.json',
                     'load-sections.json', 'paddle-passage.json', 'motion-context.json')
    layout_hash = v.digest(primary/'layout.3mf')
    studies, reports = {}, []
    for label, folder, prefix in [('primary',primary,''), ('reopened',reopened,'reopened-')]:
        checksum, warnings = release61.checked(folder, layout_hash, parts, reports=base_reports)
        assert not warnings, warnings
        bridge_report = v.read(folder/'new-spans.json')
        assert bridge_report['r80_reference_archive_sha256'] == v.digest(previous.EXPORTS/v.ARCHIVE)
        verify_shoulders(bridge_report['shoulder_layer_three'])
        bridge_report = review_spans(folder, bridge_report['shoulder_layer_three'])
        studies[label] = dict(archive_sha256=checksum, new_anchored_spans=bridge_report['new_anchored_spans'])
        for name in (*base_reports,*extra_reports):
            target = OUT/(prefix+name)
            copyfile(folder/name, target)
            reports.append(target)
    native = v.read(reopened/'OP1-hinge.gcode.native.json')
    assert native['reopened_sliced_archive'] and native['slice_input_sha256'] == studies['primary']['archive_sha256']
    # The complete assembly uses the same eight permanent meshes as R80.
    review = OUT/'review.json'
    v.write(review, dict(revision='R81', layout_sha256=layout_hash, slices=studies,
            inventory=sorted(LABELS), assembly_guide_sha256=v.digest(previous.OUT/'assembly-guide.json'),
            permanent_meshes_sha256={r['name']: v.digest(r['source']) for r in parts()},
            physical_base_release_verified=False))
    for name in ('layout.3mf', 'layout.frame.json', v.ARCHIVE):
        copyfile(primary/name, OUT/name)
    with ZipFile(primary/v.ARCHIVE) as archive:
        (OUT/'tray.png').write_bytes(archive.read('Metadata/top_1.png'))
    from removal_map81 import draw
    draw(primary)
    release61.package(primary/v.ARCHIVE, OUT/PRINT_NAME, LABELS, [*reports, review])


if __name__ == '__main__':
    operation, *args = argv[1:]
    {'layout': layout, 'audit': audit, 'package': package}[operation](*map(Path,args))
