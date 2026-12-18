"""Verify the saved handoff against the current files without a printer."""
from plate108 import PLATE, PRIOR, OUT, CLIP, KIT, NAMES, H
from guide108 import digest
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
import json


def read(path):
    return json.loads(path.read_bytes())


def verify(out, donor, names):
    guide=read(out/'assembly-guide.json')
    entries=read(H/'carbon-rod-holders/assembly/catalog.json')['versions']
    entry,=[v for v in entries if v['id']==guide['revision'].lower()]
    assert (H/'carbon-rod-holders/assembly'/entry['guide']).resolve()==out/'assembly-guide.json'
    assert not guide['physical_fit_verified']
    assert guide['sources']['parent_guide_sha256']==digest(donor)
    for name,expected in guide['sources']['meshes_sha256'].items():
        assert digest(out/name)==expected,name
    assert sorted(sum(guide['print_components'].values(),[]))==sorted(names)
    plate=out/'plate'
    frame=read(plate/'layout.frame.json')
    assert frame['layout_sha256']==digest(plate/'layout.3mf')
    assert frame['kit_sha256']==digest(KIT)
    assert frame['names']==names
    for source in frame['parts'].values():
        assert digest(plate/source['source'])==source['source_sha256']
    bundle=read(plate/'print-only.json')
    archive=plate/bundle['file']
    assert bundle['sha256']==digest(archive) and bundle['parts']==sorted(names)
    assert bundle['reviewed_reports_sha256']=={'checks.json':digest(plate/'checks.json')}
    report=read(plate/'checks.json')
    assert report['frame']==frame and not report['physical_fit_verified']
    with ZipFile(archive) as z:
        assert z.testzip() is None
        objects=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert all(o.get('skipped')=='false' for o in objects)
        assert sorted(o.get('name') for o in objects)==sorted(names)
        assert report['primary']['gcode_sha256']==bundle['gcode_sha256']==sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
        assert report['primary']['archive']==bundle['source_sha256']
    for s in ['primary','reopened']:
        assert sorted(report[s]['parts'])==sorted(names)
    print(guide['revision'],len(names),'parts, assembly, two slices and package verified')
    return report


if __name__=='__main__':
    manifest=read(OUT/'manifest108.json')
    assert manifest['sha256']==digest(CLIP)
    fit=read(OUT/'clip108.json')
    for name in ('design108.py','check108.py'):
        assert fit['files'][name]==digest(OUT.parent/name)
    assert fit['files'][CLIP.name]==digest(CLIP)
    assert not fit['physical_fit_verified']
    assert fit['clips']['r108']['spring']['pull_to_remove_n']>fit['clips']['r82']['spring']['pull_to_remove_n']
    verify(OUT,PRIOR/'assembly-guide.json',NAMES)
