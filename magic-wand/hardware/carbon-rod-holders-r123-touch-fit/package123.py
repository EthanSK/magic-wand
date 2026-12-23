"""Bind both qualified native runs to the installed assembly and printer file."""
import sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
from plate123 import model,PLATE,LAYOUT,KIT,SOURCE,checks
from design121 import read,sha
from verify111 import key_digest
import verify118


def package(work):
    proof = read(PLATE/'checks.json')
    doc = read(model.NEW)
    assert doc['revision']=='R123' and read(model.OUT/'design123.json')['guide']==sha(model.NEW)
    assert sum(doc['print_components'].values(),[])==model.NAMES==['Touch_Paddle','DFR_Post_Bar']
    assert key_digest(doc)==read(model.OUT/'fit.json')['key_modules_sha256']==read(model.OUT/'yaw.json')['key_modules_sha256']
    measured = read(model.OUT/'guide-check.json')
    assert measured['guide']==sha(model.NEW) and measured['mesh']==sha(model.PADDLE)
    for path,h in doc['sources']['meshes_sha256'].items():
        assert sha(model.OUT/path)==h
    frame = read(LAYOUT.with_suffix('.frame.json'))
    assert sha(LAYOUT)==proof['layout']==frame['layout_sha256']
    for actor,path in model.CHANGES.items():
        name = path.name.split('-assembly')[0]
        assert frame['parts'][name]['source_sha256']==proof['sources'][actor]==sha(path)
    checks.NAMES = verify118.NAMES = model.NAMES
    reference = verify118.motion_settings(SOURCE)
    assert verify118.motion_settings(LAYOUT)==reference
    for key in ['primary','reopened']:
        folder = work/key
        path = folder/'Complete.gcode.3mf'
        run = proof[key]
        assert verify118.motion_settings(path,reference['profile'])==reference
        assert sha(path)==run['archive']==run['machine']['archive_sha256']==run['native']['archive_sha256']
        assert run['machine']['machine']['passed'] and sorted(run['machine']['parts'])==sorted(model.NAMES)
        assert len(run['oval'])==4 and all(x['centre_filled'] and x['bond_ratio']>.88 for x in run['oval'])
        assert not any(p['floating'] for p in run['footprint'].values())
        assert min(r[2] for r in run['guide']['guide_rows'])>.07
        assert run['guide']['switch']['worst_case_mm']>0 and run['reach']['available_press_mm']>.77
        assert min(run['reach']['margin_past_6_70_and_6_60_mm'])>.025
        assert all(sha(folder/name)==h for name,h in run['views'].items())
    reports = [PLATE/'checks.json',LAYOUT.with_suffix('.frame.json')]+[
        model.OUT/(f+'.json') for f in ('fit','yaw','guide-check','design123')]
    file = checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(model.NAMES),reports)
    result = read(PLATE/'print-only.json')
    assert result['reviewed_reports_sha256']=={path.name:sha(path) for path in reports}
    assert result['parts']==sorted(model.NAMES) and result['sha256']==sha(file)
    assert result['source_sha256']==proof['primary']['archive'] and result['gcode_bytes_unchanged']
    with ZipFile(file) as z:
        assert z.testzip() is None
        objects = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(e.get('name') for e in objects)==sorted(model.NAMES)
        assert all(e.get('skipped')=='false' for e in objects)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==result['gcode_sha256']==proof['primary']['gcode']
    print('Verified',file.name,result['sha256'])


if __name__ == '__main__':
    package(Path(sys.argv[1]))
