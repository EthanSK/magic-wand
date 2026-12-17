"""Check the published R107 single-strap file, source and assembly without a printer."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
PLATE = OUT / 'plate'
CATALOG = HERE.parent / 'carbon-rod-holders/assembly/catalog.json'


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    part = 'XIAO_Near_Keeper'
    source = read(OUT/'manifest107.json')
    fit = read(OUT/'keeper107.json')
    assert fit['passes'] and not fit['failed']
    for name,value in fit['source_sha256'].items():
        assert sha(HERE/name)==value
    for item in fit['outputs'].values():
        assert sha(OUT/item['file'])==item['sha256']
    frame = read(PLATE/'layout.frame.json')
    placed = frame['parts'][part]
    assert frame['layout_sha256']==sha(PLATE/'layout.3mf')
    assert sha(OUT/source['files']['assembly'])==placed['source_sha256']==sha(PLATE/placed['source'])
    assert sha(OUT/source['files']['print_pose'])==placed['print_sha256']
    receipt = read(PLATE/'print-only.json')
    archive = PLATE/receipt['file']
    assert sha(archive)==receipt['sha256'] and receipt['parts']==[part]
    report = read(PLATE/'checks.json')
    assert receipt['reviewed_reports_sha256']=={'checks.json':sha(PLATE/'checks.json')}
    assert not report['physical_fit_verified'] and report['frame']==frame
    with ZipFile(archive) as z:
        assert z.testzip() is None
        code = z.read('Metadata/plate_1.gcode')
        obj, = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('name')==part and obj.get('skipped')=='false'
        for run in ('primary','reopened'):
            record = report[run]
            assert not record['warnings']
            if run=='primary':
                assert record['paths']==hashlib.sha256(code).hexdigest()
            assert report['footprint_difference']<.003
            assert record['layers']==code.count(b'; Z_HEIGHT:')
    version, = [row for row in read(CATALOG)['versions'] if row['id']=='r107']
    path = (CATALOG.parent / version['guide']).resolve(strict=True)
    assert path==OUT/'assembly-guide.json'
    guide = read(path)
    assert guide['revision']=='R107' and not guide['physical_fit_verified']
    assert sum(guide['print_components'].values(),[])==[part]
    assert guide['sources']['r106_guide_sha256']==sha(HERE.parent/'carbon-rod-holders-r106-socket-fit/exports/assembly-guide.json')
    for name,value in guide['sources']['meshes_sha256'].items():
        assert sha(OUT/name)==value,name
    for view in ('xiao','xiao_latch'):
        actor=guide['modules'][view]['actors']
        assert actor['keeper']['file']==source['files']['assembly']
        assert 'r102-rod-grip' in actor['holder']['file']
    print('R107 guide, source meshes, both slices and one print-only keeper verified.')


if __name__ == '__main__':
    main()
