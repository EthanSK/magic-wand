"""Bind R114 to its real assembly, inspected slices and 14-part package."""
import subprocess
from design114 import OUT, GUIDE, LABEL, sha, read, assembly
import verify112
from verify111 import CATALOG


def check():
    guide=OUT/'assembly-guide.json'
    doc=read(guide)
    carrier=OUT/'key-carrier.stl'
    assert doc==assembly(carrier) and not doc['physical_fit_verified']
    model=read(OUT/'design114.json')
    assert model['guide']==sha(guide) and not model['physical_fit_verified']
    assert model['parts']['carrier']['sha256']==sha(carrier)
    old=read(GUIDE)
    assert doc['sources']['parent_guide_sha256']==sha(GUIDE)
    assert doc['print_components']==old['print_components']
    for name,module in doc['modules'].items():
        prior=old['modules'][name]
        assert module['steps']==prior['steps']
        for actor,item in module['actors'].items():
            if 'file' in item:
                expected=carrier if actor=='carrier' else GUIDE.parent/prior['actors'][actor]['file']
                assert sha(OUT/item['file'])==sha(expected)
    entry,=[v for v in read(CATALOG)['versions'] if v['id']=='r114']
    assert (CATALOG.parent/entry['guide']).resolve()==guide
    assert entry['label']==LABEL and entry['groupKeys']
    subprocess.run(['node',verify112.PRIOR/'view111.mjs',guide],check=True)
    verify112.reports(OUT,doc,read(GUIDE.parent.parent.parent/'carbon-rod-holders-r112-smooth-click/exports/design112.json'))
    test=read(OUT/'inspection.json')
    assert test['guide']==sha(guide) and not test['physical_fit_verified']
    shape=test['geometry']
    assert shape['battery_min_mm']>.40 and shape['battery_poses']>=25
    assert shape['rail_sections']>=100 and shape['rail_joint_mm2']>2.4
    a,b=shape['eyes']
    assert a==b and a['width_mm']>12 and len(a['holes_mm2'])==2
    assert shape['mirror_difference_to_branch_mm3']<.01
    proof=read(OUT/'plate/checks.json')
    for label in ('primary','reopened'):
        run=test['slices'][label]
        assert run['archive']==proof[label]['archive']
        for name in ('socket_0','socket_3'):
            assert test['paths'][name]['poses']>100
            assert test['paths'][name]['lower_carrier_gap_mm']>.05
            assert run['checks'][name]['solid_hits']==0
    print('R114 assembly, rail reach, slide paths and complete print package checked.')


if __name__=='__main__':
    check()
