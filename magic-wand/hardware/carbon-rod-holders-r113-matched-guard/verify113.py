"""Verify the measured paths belong to the displayed and sliced carrier."""
import subprocess
from design113 import OUT, GUIDE, PRIOR, LABEL, read, sha, assembly
import verify112
from verify111 import CATALOG


def check():
    guide=OUT/'assembly-guide.json'
    doc=read(guide)
    old=read(GUIDE)
    carrier=OUT/'key-carrier.stl'
    # Recompose against R112. No seat, hinge pose, clicked position or other
    # supplied mesh is allowed to change with the new socket approach.
    expected=assembly(carrier)
    assert doc==expected and not doc['physical_fit_verified']
    model=read(OUT/'design113.json')
    assert model['guide']==sha(guide) and not model['physical_fit_verified']
    assert model['parts']['carrier']['sha256']==sha(carrier)
    entry,=[v for v in read(CATALOG)['versions'] if v['id']=='r113']
    assert (CATALOG.parent/entry['guide']).resolve()==guide
    assert entry['label']==LABEL and entry['groupKeys']
    key=doc['modules']['key']
    steps=key['steps']
    for stage,step in enumerate(steps):
        for name in ('socket_0','socket_2','socket_3','socket_4'):
            if stage:
                assert steps[stage-1]['samples'][-1][name]==step['samples'][0][name]
        for frame in step['samples']:
            assert 'rod' not in frame
    seated=old['modules']['key']['steps'][-1]['samples'][-1].copy()
    seated.pop('rod')
    assert steps[-1]['samples'][-1]==seated
    assert steps[1]['samples'][0]['socket_0'][3]>-10 and steps[1]['samples'][-1]['socket_0'][3]==-21
    subprocess.run(['node',verify112.PRIOR/'view111.mjs',guide],check=True)
    verify112.reports(OUT,doc,read(PRIOR/'design112.json'))
    face=read(OUT/'inspection.json')
    assert face['guide']==sha(guide) and not face['physical_fit_verified']
    assert face['geometry']['battery_min_mm']>.40
    a,b=face['geometry']['eyes']
    assert a==b and a['width_mm']>12 and len(a['holes_mm2'])==2
    assert face['geometry']['mirror_difference_to_branch_mm3']<.01
    proof=read(OUT/'plate/checks.json')
    for label in ('primary','reopened'):
        run=face['slices'][label]
        assert run['archive']==proof[label]['archive']
        assert run['checks']['socket_0']['support_hits']==0
        assert run['checks']['support_access']['layers']>80
        assert not run['checks']['support_access']['trapped_layers']
        for name in ('socket_0','socket_3'):
            assert face['paths'][name]['poses']>100
            assert face['paths'][name]['lower_carrier_gap_mm']>.05
            assert run['checks'][name]['solid_hits']==0
    print('Checked the two mirrored rests, inside fitting path and battery end.')


if __name__=='__main__':
    check()
