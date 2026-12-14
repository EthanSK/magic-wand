"""Bind the two checked carrier slices and the unchanged R105 parts. No Send."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import sys
from zipfile import ZipFile

from audit103 import package
from plate104 import write_json
from review106 import OUT, PRIOR, HERE, sha
from verify106 import check_high_walls, read


def inspect(folder, layout):
    path = folder / 'OP1-hinge.gcode.3mf'
    native = read(path.with_suffix('.native.json'))
    part, = native['plates']
    assert native['return_code'] == 0 and not part['warning_message']
    result = read(folder / 'assessed.json')
    rod = read(folder / 'rod.json')
    ties = read(folder / 'ties.json')
    cross = read(folder / 'cross.json')
    peel = read(folder / 'peel.json')
    runs = read(folder / 'load-paths.json')
    roof = read(folder / 'roof.json')
    tower = rod['tower']
    source = sha(path)
    assert source == native['archive_sha256'] == result['machine']['project_sha256']
    assert source == result['windows']['source'] == runs['archive_sha256'] == tower['archive_sha256']
    assert ties['source_layout'] == sha(layout)
    with ZipFile(path) as z:
        code = z.read('Metadata/plate_1.gcode')
        assert sha256(code).hexdigest() == ties['gcode_sha256'] == rod['gcode_sha256']
        check_high_walls(code)
        assert b'; FEATURE: Bridge' in code.split(b'; Z_HEIGHT:')[182]
    # The right side still has normal perimeter paths. Only the short
    # loop at the centre of the left roof needed a different sequence.
    assert roof['source'] == source and roof['centre_paths'] == ['Bridge']
    for name in ('socket_3', 'switch_3', 'switch_4'):
        hit = roof['checks'][name]
        assert hit['sections'] > 0 and hit['overlap_mm2'] == 0
    assert roof['checks']['socket_4']['outside_layer']
    assert len(tower['root_joints']) == 14 and tower['minimum_other_part_gap_first_two_layers_mm'] > 3
    assert all(j['continuous_to_bed_mm2'] > 0 and not j['unbacked_islands'] for j in tower['root_joints'])
    assert rod['brim_inside_rod_layers'] == [1] and rod['support_clearance_mm'] > 0
    assert set(cross) == {'1', '2', '96', '97', '98', '99'}
    assert all(len(pair) == 2 and all(x['count'] >= 2 and x['longest_mm'] > 1.5
                                      for x in pair) for pair in cross.values())
    ends = ties['layers']
    for n in ('1', '2'):
        assert ends[n]['connected_from_carrier_deck'] > 1800
        assert min(ends[n]['tie_widths_at_y_7']) >= .8 and all(ends[n]['both_pad_interiors_reached'])
    for n in range(96, 100):
        assert all(ends[str(n)]['reaches_outboard_tip_' + side] for side in ('negative', 'positive'))
    assert peel['actual_unfilled_gap_mm'] == .2 and peel['all_riser_layers_present']
    assert not peel['riser_unsupported_components']
    assert not peel['intervening_deposit_directly_between_fixture_and_its_overhang_mm2']
    assert peel['all_fixture_min_radial_rod_clearance_mm'] > 0
    assert peel['all_fixture_min_pouch_rectangle_clearance_mm'] > 0
    carrier = runs['parts']['Key_Carrier']
    assert carrier['layers'] == 265 and not carrier['completely_unsupported_starts']
    spans = carrier['runs_requiring_review']
    assert spans and all(s['two_anchors'] for s in spans), [s for s in spans if not s['two_anchors']]
    assert not any(245 <= span['layer'] <= 265 for span in spans)
    result.update(high_guard_layers_checked=[245, 265], rod=rod, roof=roof, peel=peel, connections=ends, crossings=cross, warnings=[],
                  time_s=part['total_predication'], spans_reviewed=len(spans),
                  one_ended_runs=[], longest_trace=max(spans, key=lambda s: s['mm']))
    return result


def finish(root):
    frame = read(root / 'layout.frame.json')
    layout = root / 'layout.3mf'
    shape = read(root / 'shape.json')
    fit = read(OUT / 'fit.json')
    assert sha(layout) == frame['layout_sha256'] == shape['geometry_sha256']
    assert frame['review_sha256'] == fit['review_layout_sha256']
    assert frame['parts']['Key_Carrier']['source_sha256'] == fit['carrier_sha256'] == sha(OUT / 'key-carrier.stl')
    sweep = shape['continuous_20mm_sweep_after_cut']
    assert shape['unintended_carrier_intersection_mm3'] == sweep['carrier_overlap_mm3'] == sweep['riser_overlap_mm3'] == 0
    slices = {name: inspect(folder, layout) for name, folder in (('primary', root), ('reopened', root/'reopened'))}
    folder = OUT / 'print'
    folder.mkdir(exist_ok=True)
    report = folder / 'qualification.json'
    data = dict(revision='R106', inventory=['Key_Carrier'], physical_fit_verified=False,
                part=frame['parts']['Key_Carrier'], layout_sha256=sha(layout),
                fit_report_sha256=sha(OUT/'fit.json'), release_after_cut=sweep,
                reused_kit_gcode_sha256=read(PRIOR/'print/print-only.json')['gcode_sha256'],
                sources={f.name: sha(f) for f in HERE.glob('*.py') if f.name != 'verify106.py'},
                slices=slices)
    write_json(report, data)
    copyfile(layout, folder / 'layout.3mf')
    package(root/'OP1-hinge.gcode.3mf', folder/'R106-Push-Fit-Key-Carrier-A1-mini-PETG-print-only.3mf',
            {'Key_Carrier'}, (report,))


if __name__ == '__main__':
    finish(Path(sys.argv[1]))
