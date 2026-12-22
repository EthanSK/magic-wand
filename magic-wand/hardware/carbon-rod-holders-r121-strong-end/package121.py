"""Bind the measured primary G-code to the R121 assembly and both reviews."""
from pathlib import Path
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
from plate121 import model,recipe,ref,PLATE,LAYOUT,KIT
from design119 import read,sha
from verify111 import key_digest
import verify118


def package(work):
    proof=read(PLATE/'checks.json')
    doc=read(model.NEW)
    assert read(model.OUT/'author-motion.json')['paddle'] == sha(model.PADDLE)
    assert read(model.OUT/'design121.json')['guide'] == sha(model.NEW)
    checks=recipe.checks
    assert doc['revision']=='R121'
    assert sum(doc['print_components'].values(),[])==model.NAMES==['Touch_Paddle']
    assert key_digest(doc)==read(model.OUT/'fit.json')['key_modules_sha256']==read(model.OUT/'yaw.json')['key_modules_sha256']
    measured=read(model.OUT/'guide-check.json')
    assert measured['guide']==sha(model.NEW) and measured['mesh']==sha(model.PADDLE)==proof['model']
    for path,h in doc['sources']['meshes_sha256'].items():
        assert sha(model.OUT/path)==h
    frame=read(LAYOUT.with_suffix('.frame.json'))
    assert sha(LAYOUT)==proof['layout']==frame['layout_sha256']
    assert frame['parts']['Touch_Paddle']['source_sha256']==proof['model']
    checks.NAMES=verify118.NAMES=model.NAMES
    reference=verify118.motion_settings(ref.OUT/'plate/layout.3mf')
    assert verify118.motion_settings(LAYOUT)==reference
    assert proof['r120']['gcode'] == read(ref.OUT/'plate/print-only.json')['gcode_sha256']
    for key in ('primary','reopened'):
        folder=work/key
        path=folder/'Complete.gcode.3mf'
        run=proof[key]
        assert verify118.motion_settings(path,reference['profile'])==reference
        assert sha(path)==run['archive']==run['machine']['archive_sha256']==run['native']['archive_sha256']
        assert run['machine']['machine']['passed'] and run['machine']['parts']==model.NAMES
        assert len(run['oval'])==4 and all(x['centre_filled'] and x['bond_ratio']>.88 for x in run['oval'])
        assert not run['footprint']['floating'] and min(r[2] for r in run['guide']['guide_rows'])>.07
        assert run['guide']['switch']['worst_case_mm']>0
        assert run['reach']['available_press_mm'] > .77
        assert min(run['reach']['margin_past_6_70_and_6_60_mm']) > .025
        for side, row in run['rails'].items():
            assert row['min_section_mm2'] > proof['r120']['rails'][side]['min_section_mm2'] * 1.35
        assert all(sha(folder/name)==h for name,h in run['views'].items())
    reports=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json')]+[model.OUT/(f+'.json') for f in ('fit','yaw','guide-check','design121','author-motion')]
    file=checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(model.NAMES),reports)
    result=read(PLATE/'print-only.json')
    assert result['reviewed_reports_sha256']=={path.name:sha(path) for path in reports}
    assert result['parts']==model.NAMES and result['sha256']==sha(file)
    assert result['source_sha256']==proof['primary']['archive'] and result['gcode_bytes_unchanged']
    with ZipFile(file) as f:
        assert f.testzip() is None
        objects=ET.fromstring(f.read('Metadata/slice_info.config')).findall('plate/object')
        assert [e.get('name') for e in objects]==model.NAMES and objects[0].get('skipped')=='false'
        assert sha256(f.read('Metadata/plate_1.gcode')).hexdigest()==result['gcode_sha256']==proof['primary']['gcode']
    print('Verified',file.name,result['sha256'])


if __name__=='__main__':
    package(Path(sys.argv[1]))
