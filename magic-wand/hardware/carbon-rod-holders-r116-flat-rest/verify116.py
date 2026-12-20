"""Match the R116 assembly, R115 interfaces, motion report and both slices."""
from pathlib import Path
import subprocess
from design116 import OUT, HERE, GUIDE, LABEL, sha, read, assembly
import verify111 as kit
import verify115 as baseline

NEW = OUT/'assembly-guide.json'


def sources():
    old, doc = read(GUIDE), read(NEW)
    part = OUT/'key-carrier.stl'
    meta = read(OUT/'design116.json')
    assert doc == assembly(part) and doc['revision'] == 'R116'
    assert doc['sources']['parent_guide_sha256'] == sha(GUIDE)
    assert doc['print_components'] == old['print_components']
    assert meta['guide'] == sha(NEW) and meta['parts']['carrier']['sha256'] == sha(part)
    assert not meta['physical_fit_verified'] and not doc['physical_fit_verified']
    hashes = {}
    moved = []
    for name, view in doc['modules'].items():
        prior = old['modules'][name]
        for key, item in view['actors'].items():
            for field in ('file','morphFile'):
                if field not in item:
                    continue
                path = OUT/item[field]
                expected = part if key == 'carrier' and field == 'file' else GUIDE.parent/prior['actors'][key][field]
                assert path.resolve() == expected.resolve(), (name,key)
                if item[field] not in hashes:
                    hashes[item[field]] = sha(path)
        for i, (step, before) in enumerate(zip(view['steps'],prior['steps'],strict=True)):
            for j, (a,b) in enumerate(zip(step['samples'],before['samples'],strict=True)):
                if a != b:
                    assert name == 'key' and i == 3
                    assert a.keys() == b.keys() and [k for k in a if a[k] != b[k]] == ['socket_3']
                    moved.append(j)
    assert moved == list(range(10,20)) and hashes == doc['sources']['meshes_sha256']
    catalog = read(kit.CATALOG)
    entry, = [v for v in catalog['versions'] if v['id'] == 'r116']
    assert (kit.CATALOG.parent/entry['guide']).resolve() == NEW
    assert entry['label'] == LABEL and entry['groupKeys']
    subprocess.run(['node',HERE.parent/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)
    return kit.key_digest(doc)


def machine():
    kit.OUT, kit.GUIDE = OUT, NEW
    kit.verify_release()
    result = read(OUT/'inspection.json')
    assert result['guide'] == sha(NEW) and not result['physical_fit_verified']
    geo = result['geometry']
    assert geo['pack_mm'] == [11.8,27.,3.9] and geo['battery_poses'] >= 25
    assert geo['battery_min_mm'] > .45 and geo['contact_outside_spring_mm3'] < .0001
    assert geo['arm_end_mm'] < geo['pack_start_mm'] - .45 and geo['rod_gap_mm'] > 7.
    assert geo['diamond_change_mm3'] < .0001 and geo['root_sections'] >= 140 and geo['root_mm2'] > 1.5
    assert geo['eyes'][0] == geo['eyes'][1] and geo['mirror_difference_to_branch_mm3'] < .001
    assert abs(geo['new_outer_mm']-geo['opposite_outer_mm']) < .01
    assert geo['new_outer_mm']-geo['R115_outer_mm'] > 1.99
    curve = geo['new_profile']
    assert all(b >= a-.001 for a,b in zip(curve,curve[1:]))
    proof = read(OUT/'plate/checks.json')
    for label in ('primary','reopened'):
        run = result['slices'][label]
        assert run['archive'] == proof[label]['archive']
        checks = run['checks']
        for name in ('socket_0','socket_3'):
            assert result['paths'][name]['poses'] > 150 and result['paths'][name]['lower_carrier_gap_mm'] > .1
            assert checks[name]['layers'] >= 34 and not checks[name]['solid_hits']
        assert not checks['socket_0']['support_hits'] and not checks['support']['blocked']
        assert abs(checks['outer_mm']-geo['new_outer_mm']) < .03
        assert max(x['farthest_centre_mm'] for x in checks['arm_start'].values()) < .35
        assert min(v for k,v in checks['stem_overlaps_mm2']) > 5.
        assert checks['early_z_mm'] == [.2,.4,.6,.8,.94,1.2,1.4]
        assert max(map(abs,proof[label]['features']['switch']['reach_error_mm'])) < .02
        assert checks['seat_top_mm'] < 12.5 and checks['wall_layers'] >= 11
        assert len(checks['windows']) == len(checks['through_slots']) == 2
        for slot in checks['through_slots']:
            assert min(slot['wall_layers']) >= 30 and not slot['blocked'] and slot['side_gap_mm'] > .30
        for side in checks['windows']:
            assert side['opening_mm'] >= 3.4 and side['lower_wall_mm'] >= 1.5
            assert side['under_bar_mm'] > .65 and side['over_bar_mm'] > 1.5
            assert not side['support_points']


if __name__ == '__main__':
    identity = sources()
    machine()
    baseline.OUT = OUT
    baseline.motion(identity)
    print('R116 carrier, battery, wiring, click motion and both reviewed plate slices verified.')
