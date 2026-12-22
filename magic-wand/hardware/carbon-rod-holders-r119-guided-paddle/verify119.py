"""Package only the measured G-code for the guided paddle on the A1 mini."""
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from hashlib import sha256
from design119 import *
from release119 import PLATE, NAMES, LAYOUT, KIT, checks
from verify111 import key_digest
import verify118


def package(work):
    doc=read(NEW)
    digest=sha(NEW)
    proof=read(PLATE/'checks.json')
    assert doc['revision']=='R119' and read(OUT/'design119.json')['guide']==digest
    assert read(OUT/'guide-check.json')['guide']==digest
    assert key_digest(doc)==read(OUT/'fit.json')['key_modules_sha256']==read(OUT/'yaw.json')['key_modules_sha256']
    assert sha(PADDLE)==proof['model']==read(OUT/'design119.json')['paddle']
    for f,h in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/f)==h
    assert sum(doc['print_components'].values(),[])==NAMES==['Touch_Paddle']
    frame=read(LAYOUT.with_suffix('.frame.json'))
    assert sha(LAYOUT)==proof['layout']==frame['layout_sha256']
    assert frame['parts'][NAMES[0]]['source_sha256']==sha(PADDLE)
    verify118.NAMES=NAMES
    checks.NAMES=NAMES
    normal=verify118.motion_settings(GUIDE.parent/'plate/layout.3mf')
    assert verify118.motion_settings(LAYOUT)==normal
    for k in ('primary','reopened'):
        folder=work/k
        path=folder/'Complete.gcode.3mf'
        assert verify118.motion_settings(path,normal['profile'])==normal
        run=proof[k]
        assert sha(path)==run['archive']==run['machine']['archive_sha256']==run['native']['archive_sha256']
        assert run['machine']['machine']['passed'] and run['machine']['parts']==NAMES
        assert len(run['oval'])==4 and all(x['centre_filled'] and x['islands']==1 for x in run['oval'])
        assert not run['footprint']['floating'] and min(r[2] for r in run['guide']['guide_rows'])>.5
        assert all(sha(folder/name)==h for name,h in run['views'].items())
    reports=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json')]+[OUT/(f+'.json') for f in ('fit','yaw','guide-check','design119')]
    file=checks.package(work/'primary'/'Complete.gcode.3mf',PLATE/KIT,set(NAMES),reports)
    result=read(PLATE/'print-only.json')
    assert result['reviewed_reports_sha256']=={path.name:sha(path) for path in reports}
    assert result['parts']==NAMES and result['sha256']==sha(file)
    assert result['source_sha256']==proof['primary']['archive'] and result['gcode_bytes_unchanged']
    with ZipFile(file) as f:
        assert f.testzip() is None
        objects=ET.fromstring(f.read('Metadata/slice_info.config')).findall('plate/object')
        assert [e.get('name') for e in objects]==NAMES and objects[0].get('skipped')=='false'
        assert sha256(f.read('Metadata/plate_1.gcode')).hexdigest()==result['gcode_sha256']==proof['primary']['gcode']
    print('One paddle verified',result['sha256'])


if __name__=='__main__':
    package(Path(sys.argv[1]))
