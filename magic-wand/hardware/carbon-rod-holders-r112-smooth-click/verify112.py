"""Bind both complete slices, the existing assembly web app and the motion checks."""
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent
PRIOR=HERE.parent/'carbon-rod-holders-r111-compact-click'
sys.path.insert(0,str(PRIOR))
import verify111 as prev
from verify111 import CATALOG, read, sha, key_digest

OUT=HERE/'exports'
GUIDE=OUT/'assembly-guide.json'
PLATE=OUT/'plate'


def check():
    doc=read(GUIDE)
    model=read(OUT/'design112.json')
    assert doc['revision']=='R112' and not doc['physical_fit_verified']
    assert model['guide']==sha(GUIDE) and not model['physical_fit_verified']
    entry,=[v for v in read(CATALOG)['versions'] if v['id']=='r112']
    assert (CATALOG.parent/entry['guide']).resolve()==GUIDE
    assert entry['label']==doc['modules']['pin_hinge']['status']
    old=PRIOR/'exports/assembly-guide.json'
    assert doc['sources']['parent_guide_sha256']==sha(old)
    paths={a[k] for view in doc['modules'].values() for a in view['actors'].values()
           for k in ('file','morphFile') if k in a}
    assert doc['sources']['meshes_sha256']=={p:sha(OUT/p) for p in paths}
    original=read(old)
    assert original['print_components']==doc['print_components']
    for name,view in doc['modules'].items():
        source=original['modules'][name]
        assert view['steps']==source['steps']
        for actor,item in view['actors'].items():
            if 'file' not in item:
                assert item==source['actors'][actor]
                continue
            if actor in model['parts']:
                assert sha(OUT/item['file'])==model['parts'][actor]['sha256']
            else:
                assert sha(OUT/item['file'])==sha(old.parent/source['actors'][actor]['file'])
    subprocess.run(['node',PRIOR/'view111.mjs',GUIDE],check=True)
    reports(OUT,doc,model)


def reports(out,doc,model):
    plate=out/'plate'
    fit=read(out/'fit.json')
    swing=read(out/'yaw.json')
    assert key_digest(doc)==fit['key_modules_sha256']==swing['key_modules_sha256']
    assert not fit['physical_fit_verified'] and not swing['physical_fit_verified']
    assert not fit['hinge']['peak_overlaps_mm3']
    assert fit['off_axis']['poses']>=525 and fit['off_axis']['full_travel_mm']>.80
    assert fit['off_axis']['minima']['case']>0 and fit['off_axis']['minima']['rim']>.1
    assert fit['local']['slot_obstruction_mm3']==0
    assert fit['local']['guide_travel_gap_mm']>=model['guide_each_side_mm']-.005
    assert fit['local']['minimum_skirt_section_mm2']>1.
    assert fit['off_axis']['minima']['contact']>0
    assert max(abs(v) for v in fit['height']['estimated_steps_mm'])<.2
    assert fit['paths']['touch_posts']['cap']['peak_mm3']<.001
    assert fit['paths']['touch_board']['post_bar']['peak_mm3']<.001
    assert len(fit['service'])==2 and len(fit['paths_mm3'])==9
    # The actuator must have room for a full normal click. For excessive
    # twisting the holder is the intended first stop on both sides.
    assert set(swing['contacts'])=={a+'_'+b for a in ('rest','middle','click') for b in ('left','right')}
    for item in swing['contacts'].values():
        assert item['first']=='carrier' and .30<item['limits_deg']['carrier']<.75
        assert item['gaps_mm']['switch']>0
    audit=read(plate/'checks.json')
    clearances=read(plate/'clearances.json')
    assert set(clearances)=={'primary','reopened'}
    for name,record in clearances.items():
        assert record['archive']==audit[name]['archive']
        for side in ('-1','1'):
            row=record['checks'][side]
            assert min(row['slot_wall_layers'])>=30
            assert row['loop_clearance_mm']>.3 and .24<row['guide_clearance_mm']<.52
        assert record['checks']['lip']['minimum_depth_mm']>model['lip_depth_mm']-.32
    prev.OUT=out
    prev.GUIDE=out/'assembly-guide.json'
    prev.verify_release()


if __name__=='__main__':
    check()
