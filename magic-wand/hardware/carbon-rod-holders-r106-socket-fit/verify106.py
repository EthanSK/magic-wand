"""Recheck the saved R106 socket trial without the CAD runtime or printer."""
from hashlib import sha256
import json
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from review106 import CATALOG, HERE, OUT, PRIOR, sha


def read(path):
    return json.loads(path.read_text())


def check_high_walls(code):
    """Measure the requested motion at extrusion, excluding travels to the tower."""
    chunks = code.decode().split('; Z_HEIGHT:')
    assert len(chunks) == 330
    speed = accel = None
    wall = None
    observed = {}
    for layer, chunk in enumerate(chunks[1:], 1):
        if layer > 265:
            break
        for line in chunk.splitlines():
            if line.startswith('; FEATURE: '):
                wall = line[11:].strip()
            command = line.partition(';')[0].strip()
            if command.startswith('M204 S'):
                accel = float(command.split()[1][1:])
            if not command.startswith(('G0 ', 'G1 ', 'G2 ', 'G3 ')):
                continue
            feed = re.search(r'\bF([0-9.]+)', command)
            if feed:
                speed = float(feed[1]) / 60
            if layer < 245 or wall not in ('Inner wall', 'Outer wall'):
                continue
            amount = re.search(r'\bE([-0-9.]+)', command)
            if not amount or float(amount[1]) <= 0 or not re.search(r'\b[XY]', command):
                continue
            assert speed and accel
            key = (layer, wall)
            v, a = observed.get(key, (0, 0))
            observed[key] = max(v, speed), max(a, accel)
    # Check the full range around R105's first displaced frame in both
    # programs. Keep this independent of the values shown in the editor.
    for wall, speed, accel in (('Inner wall', 30, 600), ('Outer wall', 23, 450)):
        for layer in range(245, 266):
            v, a = observed[layer, wall]
            assert v <= speed and a <= accel, (layer, wall, v, a)
    return max(v for v, _ in observed.values())


def check_print(fit):
    plate = OUT / 'print'
    receipt = read(plate / 'print-only.json')
    report = plate / 'qualification.json'
    assert receipt['reviewed_reports_sha256'] == {report.name: sha(report)}
    result = read(report)
    assert result['revision'] == 'R106' and not result['physical_fit_verified']
    assert result['inventory'] == receipt['parts'] == ['Key_Carrier']
    assert result['fit_report_sha256'] == sha(OUT / 'fit.json')
    assert result['part']['source_sha256'] == fit['carrier_sha256']
    for name, digest in result['sources'].items():
        assert sha(HERE / name) == digest, name
    previous = read(PRIOR / 'print/print-only.json')
    assert previous['gcode_sha256'] == result['reused_kit_gcode_sha256']
    assert sha(PRIOR / 'print' / previous['file']) == previous['sha256']
    layout = plate / 'layout.3mf'
    assert sha(layout) == result['layout_sha256']
    with ZipFile(layout) as z:
        assert z.testzip() is None
        owner, = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        for key, value in (('brim_type', 'outer_only'), ('brim_width', '5'), ('brim_object_gap', '0')):
            assert owner.find(f"metadata[@key='{key}']").get('value') == value
        mod = owner.find("part[@id='1060']")
        assert mod.get('subtype') == 'modifier_part'
        assert mod.find("metadata[@key='wall_loops']").get('value') == '0'
        assert len(owner.findall("part[@subtype='normal_part']")) == 3
    archive = plate / receipt['file']
    assert receipt['gcode_bytes_unchanged'] and sha(archive) == receipt['sha256']
    samples = result['slices']
    assert set(samples) == {'primary', 'reopened'}
    assert receipt['source_sha256'] == samples['primary']['machine']['project_sha256']
    with ZipFile(archive) as z:
        assert z.testzip() is None
        assert not ET.fromstring(z.read('3D/3dmodel.model')).findall('{*}build/{*}item')
        item, = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert (item.get('name'), item.get('skipped')) == ('Key_Carrier', 'false')
        code = z.read('Metadata/plate_1.gcode')
        assert sha256(code).hexdigest() == receipt['gcode_sha256'] == samples['primary']['rod']['gcode_sha256']
        check_high_walls(code)
    for trial in samples.values():
        machine, roof = trial['machine'], trial['roof']
        assert trial['windows']['source'] == machine['project_sha256'] == roof['source']
        assert machine['passed'] and not trial['warnings']
        assert machine['ending_heater_targets_c'] == [0, 0]
        assert trial['bed']['layers'] == 329 and not trial['bed']['unbacked']
        assert trial['high_guard_layers_checked'] == [245, 265]
        assert trial['spans_reviewed'] > 0 and not trial['one_ended_runs']
        assert roof['centre_paths'] == ['Bridge'] and roof['layer'] == 182
        for part in ('socket_3', 'switch_3', 'switch_4'):
            assert roof['checks'][part]['overlap_mm2'] == 0 and roof['checks'][part]['sections'] > 0
        assert trial['rod']['brim_inside_rod_layers'] == [1]
        assert trial['peel']['actual_unfilled_gap_mm'] == .2
        assert trial['min_support_to_slide_pocket_mm'] > 4
        assert set(trial['collars']) == set(fit['R106']['collars'])
        for key, row in trial['collars'].items():
            assert row['gap_per_rib_mm'].keys() == fit['R106']['collars'][key]['gap_per_rib_mm'].keys()
            assert all(-.12 < v < 0 for v in row['gap_per_rib_mm'].values())
        for side in ('left', 'right'):
            slot = trial['click'][side]
            assert slot['side_gap'] > .45 and slot['floor_gap_pressed'] > 1
            assert slot['moving_roof_gap_pressed'] > .6 and slot['white_plug_gap_pressed'] > .6


def verify():
    fit = read(OUT / 'fit.json')
    design = read(OUT / 'design106.json')
    guide = read(OUT / 'assembly-guide.json')
    assert not fit['release_ready'] and not fit['tested_on_hardware']
    assert design['candidate'] and not design['physical_fit_verified']
    assert design['source_sha256']['design106.py'] == sha(HERE / 'design106.py')
    carrier = 'key-carrier.stl'
    assert fit['base_sha256'] == design['source']['sha256'] == sha(PRIOR / carrier)
    assert fit['carrier_sha256'] == design['written'][carrier]['sha256'] == sha(OUT / carrier)
    assert fit['guide_sha256'] == sha(OUT / 'assembly-guide.json')
    assert guide['revision'] == 'R106' and not guide['physical_fit_verified']
    assert guide['sources']['r105_guide_sha256'] == sha(PRIOR / 'assembly-guide.json')
    for file, digest in guide['sources']['meshes_sha256'].items():
        assert sha(OUT / file) == digest, file
    original = read(PRIOR / 'assembly-guide.json')
    for name, view in guide['modules'].items():
        old = original['modules'][name]
        assert view['steps'] == old['steps']
        assert view['actors'].keys() == old['actors'].keys()
        for key, actor in view['actors'].items():
            for field in ('file', 'morphFile'):
                before = old['actors'][key].get(field)
                if before is None:
                    assert field not in actor
                else:
                    path = OUT / carrier if before == carrier else PRIOR / before
                    assert (OUT / actor[field]).resolve() == path.resolve()
    assert len(design['ribs']) == 24 and all(r['made'] for r in design['ribs'])
    assert fit['local_removals_mm3'] == 0 and 3.29 < fit['volume_change_mm3'] < 3.30
    for index in (0, 2, 3, 4):
        socket = fit['approach'][f'socket_{index}']
        assert socket['terminal_overlap_mm3'] == socket['side_overlap_mm3'] == 0
        assert 0 < socket['seated_overlap_mm3'] < .05
        assert fit['approach'][f'switch_{index}']['max_axial_overlap_mm3'] == 0
        for side, count in enumerate((4, 2)):
            name = f'{index}.{side}'
            assert fit['R105']['collars'][name]['minimum_radial_gap_mm'] > 0
            gaps = fit['R106']['collars'][name]['gap_per_rib_mm']
            assert len(gaps) == count and all(-.12 < gap < 0 for gap in gaps.values())
    assert fit['approach']['battery']['overlap_mm3'] == 0
    assert not fit['R106']['attachment']['unbacked']
    entry, = [item for item in read(CATALOG)['versions'] if item['id'] == 'r106']
    assert (CATALOG.parent / entry['guide']).resolve() == OUT / 'assembly-guide.json'
    check_print(fit)
    print('R106 verified. Carrier only, guide, four socket paths, 24 grip sites, both slices and printer file. Physical fit pending.')


if __name__ == '__main__':
    verify()
