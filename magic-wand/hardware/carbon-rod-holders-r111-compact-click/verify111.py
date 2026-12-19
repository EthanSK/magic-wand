"""Verify that all review results refer to the files used by Wand Assembly."""
import json
import hashlib
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import subprocess
import sys


HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
GUIDE = OUT/'assembly-guide.json'
PARENT = HERE.parent/'carbon-rod-holders-r110-level-keys/exports'
CATALOG = HERE.parent/'carbon-rod-holders/assembly/catalog.json'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text())


def key_digest(doc):
    """Bind the independent key motion checks to all the key poses and meshes.

    The separate USB lock check owns the fitted XIAO sequence. A correction
    to that sequence should not invalidate a checked, identical key model.
    """
    modules={k:v for k,v in doc['modules'].items() if k not in ('xiao','xiao_latch','cable','whole')}
    hashes=doc['sources']['meshes_sha256']
    inputs={a[k]:hashes[a[k]] for m in modules.values() for a in m['actors'].values()
            for k in ('file','morphFile') if k in a}
    payload=json.dumps([modules,inputs],sort_keys=True,separators=(',',':'),allow_nan=False)
    return hashlib.sha256(payload.encode()).hexdigest()


def check_plate(name, expected):
    report = read(OUT/(name+'-slice.json'))
    assert report['physical_fit_verified'] is False
    assert report['native']['return_code']==0 and not any(p['warning_message'] for p in report['native']['plates'])
    assert report['tower_clearance_mm']>2.
    assert set(report['parts'])==set(expected)
    for key,part in report['parts'].items():
        assert part['source_sha256']==sha(OUT/expected[key]), key
        assert not part['floating'] and part['second_layer_join_mm2']>3
    return report


def check_keys(doc):
    model = read(OUT/'design111.json')
    fit = read(OUT/'fit.json')
    assert fit['key_modules_sha256']==key_digest(doc) and fit['physical_fit_verified'] is False
    assert fit['off_axis']['poses']>=525 and fit['off_axis']['full_travel_mm']>.80
    yaw=read(OUT/'yaw.json')
    assert yaw['key_modules_sha256']==key_digest(doc) and yaw['physical_fit_verified'] is False
    assert yaw['probe_limit_deg']>=2.6
    assert set(yaw['contacts'])=={a+'_'+b for a in ('rest','middle','click') for b in ('left','right')}
    for row in yaw['contacts'].values():
        assert row['first']=='carrier' and row['limits_deg']['switch'] is None
        assert row['limits_deg']['carrier']>1.8 and row['plunger_gap_mm']>.03
    assert not fit['hinge']['peak_overlaps_mm3']
    assert min(fit['off_axis']['minima'][k] for k in ('rounded_locator','connector_locator'))>1.5
    assert fit['off_axis']['minima']['case']>0 and fit['off_axis']['minima']['rim']>.1
    assert fit['paths']['touch_posts']['cap']['peak_mm3']<.001
    assert fit['paths']['touch_board']['post_bar']['peak_mm3']<.001
    assert abs(model['old_carrier_end_y']-model['carrier_end_y']-5)<.01
    assert model['touch_board']['lip']['depth']>1 and model['hood']['room_to_switch_case']>=1.
    assert model['battery']['outer_rail_y'][1]<model['battery']['outer_rail_was_to_y']
    assert model['battery']['front_end_to_carrier']>0
    assert fit['paths_mm3']['battery']['maximum']<=read(PARENT/'fit.json')['paths_mm3']['battery']['maximum']+.002
    actor = doc['modules']['pin_hinge']['actors']
    parts = {name:actor[key]['file'] for name,key in [
        ('Key_Carrier','carrier'), ('Touch_Paddle','cap'), ('DFR_Post_Bar','post_bar'),
        ('OP1_Rounded_End_Post','rounded_locator'), ('OP1_Connector_End_Post','connector_locator')]}
    fittings={'Lift_Stop_Bar','Hinge_Pin','Pin_Clip','Pin_Clip_Spare','DFR_Clip_Left','DFR_Clip_Right'}
    assert set(doc['print_components']['keys'])==parts.keys() | fittings
    assert model['sha256']=={'exports/'+path:sha(OUT/path) for path in parts.values()}
    old = read(PARENT/'assembly-guide.json')['modules']['pin_hinge']['actors']
    for tag in ('hinge_pin','pin_clip','paddle_stop','clip_left','clip_right','sensor','board'):
        assert sha(OUT/actor[tag]['file'])==sha(PARENT/old[tag]['file'])
    plate=check_plate('carrier',{'Key_Carrier':parts.pop('Key_Carrier')})
    assert len(plate['socket_collars'])==8 and plate['rod']['minimum_radius_mm']>3.8
    features=check_plate('moving',parts)['features']
    assert features['switch']['worst_case_mm']>.15
    assert set(features['passages'])=={'-1','1'}
    for result in features['passages'].values():
        assert result['min_projected_gap_mm']>.2 and result['min_including_root_mm']>.08
        assert result['board_envelope_diameter_mm']<=model['touch_posts']['in_the_board']['hole_mm']
    assert len(features['heads'])==2
    for item in features['heads'].values():
        assert min(item['span_mm'])>2*model['posts']['board_hole_radius']+.5
        assert item['printed_head_layers']>=3


def check_locks(doc):
    design = read(OUT/'sense111.json')
    for name, digest in design['sha256'].items():
        assert sha(HERE/name) == digest, name
    old = read(PARENT/'assembly-guide.json')['modules']['xiao']['actors']
    items = doc['modules']['xiao']['actors']
    assert doc['print_components']['xiao']==['XIAO_Rod_Holder']+['XIAO_Keeper_Lock_Peg']*2
    for k in ('keeper','board','board_usb_c','top_wiring','battery_wiring'):
        assert sha(OUT/items[k]['file']) == sha(PARENT/old[k]['file'])
    for k in ('holder','keeper','lock_left','lock_right'):
        assert items[k]==doc['modules']['xiao_latch']['actors'][k]
    assert items['lock_left']['file']==items['lock_right']['file']
    for k in ('holder','lock_left'):
        assert design['sha256']['exports/'+items[k]['file']]==sha(OUT/items[k]['file'])
    fit=read(OUT/'lock-fit.json')
    assert fit['guide']==sha(GUIDE) and fit['physical_fit_verified'] is False
    assert max(fit['board_install_overlap_mm3'].values())<.0001
    for action in ('Bring the clip down over the wires','Slide towards the USB port'):
        assert max(row['intersection_mm3'] for row in fit[action].values())<.0001
    for k in ('lock_left','lock_right'):
        assert .1 < fit[k]['travel_before_stop_mm'] < .22
        assert max(row['intersection_mm3'] for row in fit[k]['path'].values())<.0001
        for wire in ('top_wiring','battery_wiring','battery_branch_1','battery_branch_2'):
            assert fit[k]['path'][wire]['min_mm']>2.5
    holder=check_plate('holder',{'XIAO_Rod_Holder':items['holder']['file']})
    peg=check_plate('peg',{'XIAO_Keeper_Lock_Peg':items['lock_left']['file']})['lock_sections']
    assert holder['rod']['minimum_radius_mm']>3.8
    assert set(holder['lock_sections'])=={'-1','1'}
    for slot in holder['lock_sections'].values():
        assert slot['both_rails_layers']>=8 and slot['rear_wall_layers']>=7
        assert slot['clear_x_mm'] > peg['width_mm']
        assert all(peg['thickness_at_z_mm'][z] < width for z,width in slot['opening_at_z_mm'].items())


def check():
    doc=read(GUIDE)
    assert doc['revision']=='R111' and doc['physical_fit_verified'] is False
    entry,=[e for e in read(CATALOG)['versions'] if e['id']=='r111']
    assert (CATALOG.parent/entry['guide']).resolve()==GUIDE
    paths={a[k] for m in doc['modules'].values() for a in m['actors'].values() for k in ('file','morphFile') if k in a}
    assert doc['sources']['parent_guide_sha256']==sha(PARENT/'assembly-guide.json')
    assert doc['sources']['meshes_sha256']=={p:sha(OUT/p) for p in paths}
    check_keys(doc)
    check_locks(doc)
    subprocess.run(['node',HERE/'view111.mjs'],check=True)
    print('Checked reference geometry, animation, motion and disposable offline slices. No physical test.')



def verify_release():
    plate=OUT/'plate'
    proof=read(plate/'checks.json')
    fixture=read(plate/'fixture.json')
    bridges=read(plate/'bridges.json')
    doc=read(GUIDE)
    assert proof['guide_sha256']==sha(GUIDE) and proof['physical_fit_verified'] is False
    manifest=read(plate/'print-only.json')
    archive=plate/manifest['file']
    assert sha(archive)==manifest['sha256'] and manifest['gcode_bytes_unchanged']
    assert manifest['reviewed_reports_sha256']=={name:sha(plate/name) for name in ('checks.json','fixture.json')}
    frame=read(plate/'layout.frame.json')
    assert proof['frame']==frame
    assert fixture['layout']==bridges['layout']==frame['layout_sha256']==sha(plate/'layout.3mf')
    parts=frame['parts']
    names=frame['names']
    assert sorted(names)==sorted(parts)==manifest['parts'] and len(names)==14
    canonical=lambda name: 'XIAO_Keeper_Lock_Peg' if name=='XIAO_Second_Lock_Peg' else name
    assert sorted(map(canonical,names))==sorted(sum(doc['print_components'].values(),[]))
    for name,item in parts.items():
        assert item['source_sha256']==sha(plate/item['source'])
        assert item['source_sha256'] in doc['sources']['meshes_sha256'].values(),name
        if 'donor_layout_sha256' in item:
            assert item['donor_layout_sha256']==sha(PARENT/'plate/layout.3mf')
    assert min(fixture['release']['joints_mm3'])>0
    assert fixture['release']['withdrawal_20mm_overlap_mm3']==[0,0]
    for label in ('primary','reopened'):
        report=proof[label]
        assert set(report['parts'])==set(names)
        assert min(report['full_width_gaps'].values())>1
        assert fixture[label]['archive']==bridges[label]['archive']==report['archive']
        assert len(fixture[label]['layers'])==6 and set(fixture[label]['layers'].values())=={'both connected'}
        assert bridges[label]['support']['actual_unfilled_gap_mm']>=.19
        assert bridges[label]['roof']['kinds']==['Bridge']
        assert all(not p['floating'] and p['second_layer_join_mm2']>3 for p in report['parts'].values())
        features=report['features']
        assert features['switch']['worst_case_mm']>.15 and len(report['socket_collars'])==8
        assert all(i['min_projected_gap_mm']>.2 and i['min_including_root_mm']>.08 and
                   i['board_envelope_diameter_mm']<2.85 for i in features['passages'].values())
        assert len(report['seating'])==4 and all(x['tab_overlap_mm']>1.2 and
                .02<x['tab_gap_mm']<.50 for x in report['seating'].values())
    with ZipFile(archive) as z:
        assert z.testzip() is None
        objects=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert all(o.get('skipped')=='false' for o in objects)
        assert sorted(o.get('name') for o in objects)==sorted(names)
        assert proof['primary']['archive']==manifest['source_sha256']
        assert proof['primary']['gcode_sha256']==manifest['gcode_sha256']==hashlib.sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    print('Verified 14 fitted parts and spares, both complete slices, supports and packaged print paths.')


if __name__=='__main__':
    check()
    if '--release' in sys.argv:
        verify_release()
