"""Final check of the exact solids, assembly, CAD clearance and both native runs."""
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from hashlib import sha256
import subprocess
from design117 import *
from release117 import PLATE,NAMES,KIT,checks,save
from verify111 import key_digest

NEW=OUT/'assembly-guide.json'


def inputs():
    info=read(OUT/'design117.json')
    guide=read(NEW)
    assert guide['sources']['parent_guide_sha256']==sha(GUIDE)
    assert not guide['physical_fit_verified'] and guide['revision']=='R117'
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
    assert read(OUT/'installed.json')['keeper']['guide']==sha(NEW)
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)


def package(work):
    inputs()
    proof=read(PLATE/'measured.json')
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
        run=proof[k]
        assert run['archive']==fixture[k]['archive']==bridges[k]['archive']==interfaces[k]['archive']==rail['slices'][k]['archive']==sha(folder/'Complete.gcode.3mf')
        assert run['archive']==joints[k]['archive'] and len(joints[k]['sections'])==13
        assert set(run['parts'])==set(NAMES)
        assert len(fixture[k]['layers'])==6 and set(fixture[k]['layers'].values())=={'both connected'}
        assert bridges[k]['roof']['kinds']==['Bridge'] and bridges[k]['support']['actual_unfilled_gap_mm']>=.19
        assert run['tower_layers']==304 and min(run['full_width_gaps'].values())>1.
        assert run['tower']['minimum_other_part_gap_first_two_layers_mm']>2
        assert all(not p['floating'] and p['second_layer_join_mm2']>3 for p in run['parts'].values())
        assert interfaces[k]['features']['switch']['worst_case_mm']>.15
        assert len(interfaces[k]['seating'])==4 and len(interfaces[k]['socket_collars'])==8
        run['preview']={s:sha(folder/s) for s in ['plate_1.png','top_1.png','contact.png','left-fork.png','return.png','foot-1.png','foot-76.png']}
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
        register_assembly(NEW,'r117',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'design117.json')['guide']==sha(NEW)
    else:
        package(Path(sys.argv[1]))
