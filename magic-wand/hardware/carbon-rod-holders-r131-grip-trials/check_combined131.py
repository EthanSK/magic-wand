"""Verify both native passes of the mixed R129/R131 plate and the sent bytes."""
from hashlib import sha256
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from combined131 import PLATE, LAYOUT, KIT, SOURCES, keys, grips
from audit108 import checks, check
import audit129
import audit131
from paths118 import program, material
from design121 import read, sha
from kit111 import save
import verify118


def verify(work):
    frame = read(LAYOUT.with_suffix('.frame.json'))
    names = keys.NAMES + audit131.NAMES
    assert frame['names'] == names and len(names) == 18
    reference, guides = {}, {}
    for source, parts in zip(SOURCES, (keys.NAMES, audit131.NAMES), strict=True):
        root = source.parent.parent
        guide = root/'assembly-guide.json'
        guides[root.parent.name] = sha(guide)
        assert read(root/'fit.json')['guide'] == sha(guide)
        assert sorted(sum(read(guide)['print_components'].values(), [])) == sorted(parts)
        assert sha(source) == frame['layouts'][root.parent.name]
        verify118.NAMES = parts
        settings = verify118.motion_settings(source)
        if reference:
            assert settings['profile'] == reference['profile']
        reference.update(settings)
    verify118.NAMES = names
    assert verify118.motion_settings(LAYOUT) == reference
    stages = [work/phase/'Complete.gcode.3mf' for phase in ('primary','reopened')]
    for file in stages:
        assert verify118.motion_settings(file,reference['profile']) == reference
    cache = work/'combined-evidence.json'
    if not cache.is_file():
        save(cache,check(PLATE,names,*stages))
    report = read(cache)
    assert report['frame'] == frame and frame['layout_sha256'] == sha(LAYOUT)
    report['guides'] = guides
    parts = frame['parts']
    specs = read(grips.PLATE.parent/'fit.json')['grips']
    for file in stages:
        folder = file.parent
        record = report[folder.name]
        raw, ids = program(file)
        assert set(ids) == set(names) and sha(file) == record['archive']
        assert sha256(raw.encode()).hexdigest() == record['gcode_sha256']
        record['machine'] = read(folder/'machine.json')
        assert record['machine']['machine']['passed'] and record['machine']['archive_sha256'] == sha(file)
        assert set(record['machine']['parts']) == set(names)
        v,roles,_ = checks.q.extrusion_points(raw,.06)
        audit129.work = folder
        record['holder'] = audit129.sections(v,roles,ids,parts)
        print(folder.name, 'key kit checked',flush=True)
        record['grips'] = {}
        for name,g in audit131.TRIALS.items():
            rows = material(v,roles,ids[name])
            assert len(rows) == np.count_nonzero((v[:,6]==ids[name]) & (v[:,5]!=roles.index('Prime tower')))
            centre = np.array(parts[name]['assembly_to_machine'])[:2,3]
            assert parts[name]['source_sha256'] == specs[name]['sha256']
            record['grips'][name] = audit131.verify_grip(g,rows,centre,folder/name,specs[name])
        del v
        record['views'] = {f.relative_to(folder).as_posix():sha(f) for f in sorted(folder.rglob('*.png'))}
    for name in audit131.NAMES:
        a,b = (np.loadtxt(f.parent/name/'sections.csv',delimiter=',') for f in stages)
        delta = np.max(np.abs(a-b),axis=0)
        assert np.all(delta <= [0,.02,.02,.2,.2,.003]), (name,delta)
        report.setdefault('reopened_difference',{})[name] = delta.round(4).tolist()
    save(PLATE/'checks.json', report)
    files = [PLATE/'checks.json', LAYOUT.with_suffix('.frame.json')]
    out = checks.package(stages[0],PLATE/KIT,set(names),files)
    receipt = read(PLATE/'print-only.json')
    assert receipt['sha256']==sha(out)
    assert receipt['reviewed_reports_sha256']=={f.name:sha(f) for f in files}
    with ZipFile(out) as z:
        assert z.testzip() is None
        objs = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs) == sorted(names)
        assert all(o.get('skipped') == 'false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode_sha256']
    print('Checked',len(names),sha(out),flush=True)


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
