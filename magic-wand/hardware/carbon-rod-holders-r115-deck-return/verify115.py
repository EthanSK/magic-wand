"""Check the R115 review package against the actual assembly and both toolpaths."""
from pathlib import Path
import subprocess
import numpy as np
from design115 import OUT, HERE, GUIDE, LABEL, sha, read, assembly
import verify111 as kit

NEW=OUT/'assembly-guide.json'


def sources():
    old,doc=read(GUIDE),read(NEW)
    meta=read(OUT/'design115.json')
    files={k:OUT/doc['modules']['pin_hinge']['actors'][k]['file'] for k in ('carrier','cap')}
    assert doc==assembly(files) and doc['revision']=='R115'
    assert doc['print_components']==old['print_components']
    assert doc['sources']['parent_guide_sha256']==sha(GUIDE)
    assert not doc['physical_fit_verified'] and not meta['physical_fit_verified']
    assert meta['guide']==sha(NEW)
    for tag,path in files.items():
        assert path.resolve().is_relative_to(OUT) and meta['parts'][tag]['sha256']==sha(path)
    for name,view in doc['modules'].items():
        prior=old['modules'][name]
        for key,item in view['actors'].items():
            for field in ('file','morphFile'):
                if field not in item:
                    continue
                source=GUIDE.parent/prior['actors'][key][field]
                path=OUT/item[field]
                expected=files.get(key,source) if field=='file' else source
                assert path.resolve()==expected.resolve(),(name,key)
        for i,(a,b) in enumerate(zip(view['steps'],prior['steps'],strict=True)):
            assert 'the lip below' not in a.get('caption','')
            if name=='key' and i<=3:
                for j,(pose,original) in enumerate(zip(a['samples'],b['samples'],strict=True)):
                    if i==3 and j>=12:
                        assert np.allclose(pose['socket_3'],original['socket_3'])
                    assert {k:v for k,v in pose.items() if k!='socket_3'}=={
                        k:v for k,v in original.items() if k!='socket_3'}
            else:
                assert a['samples']==b['samples']
    entry,=[v for v in read(kit.CATALOG)['versions'] if v['id']=='r115']
    assert (kit.CATALOG.parent/entry['guide']).resolve()==NEW
    assert entry['label']==LABEL and entry['groupKeys']
    subprocess.run(['node',HERE.parent/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)
    return kit.key_digest(doc)


def motion(identity):
    fit=read(OUT/'fit.json')
    yaw=read(OUT/'yaw.json')
    assert identity==fit['key_modules_sha256']==yaw['key_modules_sha256']
    assert not fit['physical_fit_verified'] and not yaw['physical_fit_verified']
    assert not fit['hinge']['peak_overlaps_mm3']
    assert min(fit['hinge']['minimum_gaps_mm'].values())>0
    assert min(v['cap_to_stop_mm'] for v in fit['hinge']['limits'])>.35
    assert fit['off_axis']['poses']>=525 and fit['off_axis']['full_travel_mm']>.80
    gaps=fit['off_axis']['minima']
    assert min(gaps.values())>0 and gaps['rim']>.1 and min(gaps[k] for k in ('rounded_locator','connector_locator'))>1.5
    assert len(fit['service'])==2 and len(fit['paths_mm3'])==9
    assert fit['paths_mm3']['socket_3']['slide']<.0001
    assert max(abs(v) for v in fit['height']['estimated_steps_mm'])<.2
    assert fit['paths']['touch_posts']['cap']['peak_mm3']<.001
    assert fit['paths']['touch_board']['post_bar']['peak_mm3']<.001
    local=fit['local']
    assert len(local['windows'])==2 and all(r['opening_mm']>=3.59 and r['under_bar_mm']>.8 for r in local['windows'])
    assert len(local['keys'])==4 and all(r['deck_mm']>1.4 and r['paddle_mm']>1. for r in local['keys'].values())
    assert set(yaw['contacts'])=={a+'_'+b for a in ('rest','middle','click') for b in ('left','right')}
    for item in yaw['contacts'].values():
        assert item['first']=='carrier' and item['gaps_mm']['switch']>0


def machine():
    kit.OUT,kit.GUIDE=OUT,NEW
    kit.verify_release()
    result=read(OUT/'inspection.json')
    assert result['guide']==sha(NEW) and not result['physical_fit_verified']
    geo=result['geometry']
    assert geo['battery_min_mm']>.4 and geo['battery_poses']>=25
    assert geo['root_sections']>150 and geo['root_mm2']>2.4
    assert geo['rod_mm']>1. and geo['rail_offset_y_mm']>.5
    assert geo['eyes'][0]==geo['eyes'][1] and len(geo['eyes'][0]['holes_mm2'])==2
    proof=read(OUT/'plate/checks.json')
    for label in ('primary','reopened'):
        run=result['slices'][label]
        assert run['archive']==proof[label]['archive']
        checks=run['checks']
        for name in ('socket_0','socket_3'):
            assert result['paths'][name]['poses']>100 and result['paths'][name]['lower_carrier_gap_mm']>.05
            assert checks[name]['layers']>=34 and not checks[name]['solid_hits']
        assert not checks['socket_0']['support_hits']
        assert checks['pouch_layers']>20 and checks['pouch_gap_mm']>.34
        assert checks['joint_layers']>32 and checks['minimum_overlap_mm2']>1.65
        assert checks['minimum_stem_mm2']>4. and checks['stem_layers']>=6
        assert checks['early_z_mm']==[.2,.4,.6,.8,.94,1.2,1.4]
        assert abs(checks['front_y_mm']+7.4495)<.2
        assert .6 in checks['diagonal_release_dx_per_drop']
        assert checks['outside_support_layers']>100
        assert all(b['min_outward_mm'] is not None for b in checks['separate_support_bands'])
        # Guard against a second edge with the elbow's longer reach.
        # The whole-layer island test is separately required by verify_release.
        assert checks['backing_mm'][0][0]==114 and checks['backing_mm'][0][1]<1.
        assert all(distance<=.52 for _,distance in checks['backing_mm'][1:])
        assert max(map(abs,proof[label]['features']['switch']['reach_error_mm']))<.02
        assert checks['seat_top_mm']<12.5 and checks['wall_layers']>=11
        assert len(checks['windows'])==len(checks['through_slots'])==2
        for slot in checks['through_slots']:
            assert min(slot['wall_layers'])>=30 and not slot['blocked'] and slot['side_gap_mm']>.30
        for side in checks['windows']:
            assert side['opening_mm']>=3.4 and side['lower_wall_mm']>=1.5
            assert side['under_bar_mm']>.65 and side['over_bar_mm']>1.5
            assert not side['support_points']


if __name__=='__main__':
    motion(sources())
    machine()
    print('R115 assembly, key travel, motion limits, wire clearance and complete plate verified.')
