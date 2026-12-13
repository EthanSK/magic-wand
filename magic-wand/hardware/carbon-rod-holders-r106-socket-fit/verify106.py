"""Recheck the saved R106 socket trial without the CAD runtime or printer."""
import json
from review106 import CATALOG, HERE, OUT, PRIOR, sha


def read(path):
    return json.loads(path.read_text())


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
    print('R106 verified. Carrier and matching guide, four socket paths, 24 grip sites. Physical fit pending.')


if __name__ == '__main__':
    verify()
