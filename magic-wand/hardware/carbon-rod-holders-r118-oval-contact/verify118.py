"""Final check of the exact solids, assembly, CAD clearance and both native runs."""
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from hashlib import sha256
import json
import subprocess
from design118 import *
from release118 import PLATE,NAMES,KIT,checks,save
from verify111 import key_digest




def inputs():
    info=read(OUT/'design118.json')
    guide=read(NEW)
    assert guide['sources']['parent_guide_sha256']==sha(GUIDE)
    assert not guide['physical_fit_verified'] and guide['revision']=='R118'
    assert info['guide']==sha(NEW)
    for f,digest in guide['sources']['meshes_sha256'].items():
        assert sha(OUT/f)==digest
    for k,f in FILES.items():
        assert sha(OUT/f)==info['parts'][k]['sha256']==guide['sources']['meshes_sha256'][f]
    for module in guide['modules'].values():
        for k,a in module['actors'].items():
            if k in FILES and 'file' in a:
                assert a['file']==FILES[k]
    assert set(sum(guide['print_components'].values(),[]))==set(NAMES)
    signature=key_digest(guide)
    assert signature==read(OUT/'fit.json')['key_modules_sha256']==read(OUT/'yaw.json')['key_modules_sha256']
    assert read(OUT/'installed.json')['guide']==sha(NEW)
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)


def motion_settings(path,profile_keys=None):
    """The regular R116 project owns the reference, including local speed bands."""
    def motion(key):
        return 'speed' in key or 'acceleration' in key
    with ZipFile(path) as z:
        build=ET.fromstring(z.read('3D/3dmodel.model')).findall('{*}build/{*}item')
        settings=json.loads(z.read('Metadata/project_settings.config'))
        models=ET.fromstring(z.read('Metadata/model_settings.config'))
        bands=ET.fromstring(z.read('Metadata/layer_config_ranges.xml'))
    # Studio adds unrelated defaults and wraps single settings in lists.
    keys=profile_keys if profile_keys is not None else [k for k in settings if motion(k)]
    data={'profile':{k:(settings[k] if isinstance(settings[k],list) else [settings[k]])
                     for k in keys}}
    # Height ranges use build order, which changes when spare parts are omitted.
    # Studio may also reorder metadata entries when reopening the first slice.
    by_id={obj.get('id'):obj for obj in models.findall('object')}
    for i,item in enumerate(build,1):
        obj=by_id[item.get('objectid')]
        name=obj.find("metadata[@key='name']").get('value')
        if name not in NAMES:
            continue
        overrides={m.get('key'):m.get('value') for m in obj.findall('metadata')
                   if motion(m.get('key',''))}
        ranges=[]
        for band in bands.findall(f"object[@id='{i}']/range"):
            values={v.get('opt_key'):v.text for v in band if motion(v.get('opt_key'))}
            if values:
                ranges.append((float(band.get('min_z')),float(band.get('max_z')),values))
        assert name not in data
        data[name]=(overrides,ranges)
    assert set(data)=={'profile',*NAMES}
    return data


def package(work):
    inputs()
    baseline=DONOR/'plate/layout.3mf'
    normal=motion_settings(baseline)
    assert motion_settings(PLATE/'layout.3mf')==normal, 'Unexpected plate speed override'
    proof=read(PLATE/'measured.json')
    proof['normal_motion_reference_sha256']=sha(baseline)
    frames=read(PLATE/'layout.frame.json')
    assert frames==proof['frame']
    paths=[PLATE/(f+'.json') for f in ('fixture','bridges','interfaces')]
    fixture,bridges,interfaces=map(read,paths)
    paths.append(PLATE/'joints.json')
    joints=read(paths[-1])
    assert fixture['layout']==bridges['layout']==frames['layout_sha256']==sha(PLATE/'layout.3mf')
    assert min(fixture['release']['joints_mm3'])>0 and fixture['release']['withdrawal_20mm_overlap_mm3']==[0,0]
    proof['guide_sha256']=sha(NEW)
    proof['physical_adhesion_verified']=False
    rail=read(OUT/'inspection.json')
    assert rail['guide']==sha(NEW)
    for k in ('primary','reopened'):
        folder=work/k
        native=motion_settings(folder/'Complete.gcode.3mf',normal['profile'])
        assert native==normal, f'Unexpected speed in {k}'
        run=proof[k]
        assert run['archive']==fixture[k]['archive']==bridges[k]['archive']==interfaces[k]['archive']==rail['slices'][k]['archive']==sha(folder/'Complete.gcode.3mf')
        assert run['archive']==joints[k]['archive'] and len(joints[k]['sections'])==9
        assert len(run['parts'])==11 and set(run['parts'])==set(NAMES)
        assert all(layer['centre_filled'] and layer['islands']==1 for layer in interfaces[k]['contact_layers'])
        assert all(side['min_projected_gap_mm']>.2 for side in interfaces[k]['features']['passages'].values())
        assert all(q['diameter_difference_mm']>.01 for q in interfaces[k]['journals'].values())
        assert len(fixture[k]['layers'])==6 and set(fixture[k]['layers'].values())=={'both connected'}
        assert bridges[k]['roof']['kinds']==['Bridge'] and bridges[k]['support']['actual_unfilled_gap_mm']>=.19
        assert run['tower_layers']==304 and min(run['full_width_gaps'].values())>1.
        assert run['tower']['minimum_other_part_gap_first_two_layers_mm']>2
        assert all(not p['floating'] and p['second_layer_join_mm2']>3 for p in run['parts'].values())
        assert interfaces[k]['features']['switch']['worst_case_mm']>.15
        assert len(interfaces[k]['journals'])==2 and len(interfaces[k]['socket_collars'])==8
        run['preview']={s:sha(folder/s) for s in ['oval.png','plate_1.png','top_1.png','contact.png','left-fork.png','return.png','foot-1.png','foot-76.png']}
    save(PLATE/'checks.json',proof)
    reports=paths+[PLATE/'checks.json',OUT/'installed.json',OUT/'inspection.json',OUT/'fit.json',OUT/'yaw.json']
    file=checks.package(work/'primary'/'Complete.gcode.3mf',PLATE/KIT,set(NAMES),reports)
    result=read(PLATE/'print-only.json')
    assert result['reviewed_reports_sha256']=={path.name:sha(path) for path in reports}
    assert result['parts']==sorted(NAMES) and result['sha256']==sha(file)
    assert result['source_sha256']==proof['primary']['archive'] and result['gcode_bytes_unchanged']
    with ZipFile(file) as f:
        assert f.testzip() is None
        objects=ET.fromstring(f.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(e.get('name') for e in objects)==sorted(NAMES)
        assert all(e.get('skipped')=='false' for e in objects)
        assert sha256(f.read('Metadata/plate_1.gcode')).hexdigest()==result['gcode_sha256']==proof['primary']['gcode_sha256']
    print('Print package checked',result['sha256'])


if __name__=='__main__':
    if sys.argv[1]=='register':
        inputs()
        register_assembly(NEW,'r118',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'design118.json')['guide']==sha(NEW)
    else:
        package(Path(sys.argv[1]))
