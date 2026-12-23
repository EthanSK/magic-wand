"""Verify the released one-part R122, including the short timelapse tower."""
import hashlib
from itertools import product
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from design122 import H, OUT, MESH, NEW, PREVIOUS, PARENT, LABEL, LIFT, digest, r101
from lockcheck111 import Fitted
from plate122 import DONOR, LAYOUT, FILE, KEEPER, PLATE, read
from audit107 import GCODE
from tower_check52 import measure, root_joints


def check_guide():
    catalog = H / 'carbon-rod-holders/assembly/catalog.json'
    row, = [v for v in read(catalog)['versions'] if v['id'] == 'r122']
    assert (catalog.parent / row['guide']).resolve(strict=True) == NEW
    assert row['label'] == LABEL
    guide, design, fit = [read(p) for p in (NEW, OUT/'design122.json', OUT/'fit.json')]
    assert digest(NEW) == design['guide'] == fit['guide']
    assert digest(MESH) == design['assembly'] == fit['part']
    assert digest(PARENT) == design['source']
    assert guide['sources']['parent_guide_sha256'] == digest(PREVIOUS)
    assert guide['revision'] == 'R122' and not fit['physical_fit_verified']
    assert sum(guide['print_components'].values(), []) == [KEEPER]
    for name, expected in guide['sources']['meshes_sha256'].items():
        assert digest(OUT / name) == expected, name
    for view in ('xiao', 'xiao_latch'):
        actors = guide['modules'][view]['actors']
        assert actors['keeper']['file'] == MESH.name
        assert 'r117-braced-carrier' in actors['holder']['file']
    assert len(fit['edge']) == 2
    assert all(.19 < stop['travel_mm'] < fit['fixed_stop_mm'] for stop in fit['edge'])
    assert fit['min_gap_mm']['pads'] > 1 and fit['min_gap_mm']['slide_to_pads'] > 1


def check_loaded_stop():
    """Combine adverse offsets even when the fixed seat would limit motion first."""
    keeper = Fitted(NEW).at('keeper')
    board = r101.h17
    joints = (board.wired_board() - board.board_outline()).translate((0, 0, LIFT))
    # PCB and slide approach opposite limits. Include 0.22 mm board travel
    # plus 0.05 mm slide motion, and possible lift on either side.
    offsets = product((-.49, 0., .49), (-.27, -.21, -.05, .15), (-.2, 0., .1, .4))
    gaps = [keeper.min_gap(joints.translate(offset), 5.) for offset in offsets]
    assert min(gaps) > .90
    print('Minimum modelled joint gap in', len(gaps), 'extra positions:', round(min(gaps), 4), 'mm')


def check_plate():
    frame = read(LAYOUT.with_suffix('.frame.json'))
    design = frame['parts'][KEEPER]
    assert digest(LAYOUT) == frame['layout_sha256']
    assert digest(DONOR) == frame['donor_layout_sha256']
    assert digest(MESH) == design['source_sha256'] == digest(PLATE / design['source'])
    assert digest(OUT / (KEEPER + '-SOURCE-REQUIRES-PREPARATION.stl')) == design['print_sha256']
    receipt = read(PLATE / 'print-only.json')
    assert FILE.name == receipt['file'] and digest(FILE) == receipt['sha256']
    assert receipt['parts'] == [KEEPER] and receipt['gcode_bytes_unchanged']
    reports = [PLATE/'checks.json', OUT/'design122.json', OUT/'fit.json']
    assert receipt['reviewed_reports_sha256'] == {r.name:digest(r) for r in reports}
    checks = read(reports[0])
    assert checks['frame'] == frame and checks['footprint_difference'] < .003
    with ZipFile(FILE) as archive:
        assert archive.testzip() is None
        obj, = ET.fromstring(archive.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('name') == KEEPER and obj.get('skipped') == 'false'
        code = archive.read(GCODE)
    assert hashlib.sha256(code).hexdigest() == receipt['gcode_sha256'] == checks['primary']['paths']
    for run in ('primary', 'reopened'):
        data = checks[run]
        assert not data['warnings'] and data['machine']['passed']
        assert data['layers'] == code.count(b'; Z_HEIGHT:') == 13
        sections = data['arm_sections_side_layer_reach_width_inner_tip']
        assert [(x[0], x[1]) for x in sections] == [(s,i) for s in (-1,1) for i in range(1,13)]
        assert sections == checks['primary']['arm_sections_side_layer_reach_width_inner_tip']
    tower = measure(FILE)
    for key, value in tower.items():
        if key != 'archive_sha256':
            assert value == checks['primary']['tower'][key], key
    assert len(tower['root_joints']) == 12
    return code.decode()


def check_tower(text):
    """A short intact tower passes. Lost paths or a truncated slice must fail."""
    import numpy as np
    last = '; CHANGE_LAYER'
    head, sep, tail = text.rpartition(last)
    assert '; FEATURE: Prime tower' in tail
    # Bad inputs must fail on layer consistency before footprint calculation.
    for broken in (head, head + sep + tail.replace('; FEATURE: Prime tower', '; FEATURE: Custom'),
                   text.replace('; max_z_height: 2.60', '; max_z_height: 2.80')):
        try:
            root_joints(broken, np.zeros(2), np.zeros(2), np.zeros((2,2), dtype=bool))
        except AssertionError:
            continue
        raise AssertionError('Incomplete tower accepted')
    old_plate = PREVIOUS.parent / 'plate'
    original = old_plate / read(old_plate / 'print-only.json')['file']
    # The full-height path must still check all fourteen interfaces to 3 mm.
    full = measure(original)['root_joints']
    assert len(full) == 14 and full[-1]['upper_layer_top_mm'] == 3.


if __name__ == '__main__':
    check_guide()
    check_loaded_stop()
    check_tower(check_plate())
    print('Verified R122 slide, both arm paths, two slices, release and tower regressions.')
