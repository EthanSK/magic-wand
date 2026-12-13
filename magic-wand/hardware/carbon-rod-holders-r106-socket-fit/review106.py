"""Build the socket trial's review layout and assembly. No send or printer access."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
from xml.etree import ElementTree as ET
import json
import os
import sys

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
ROOT = HERE.parent
PRIOR = ROOT / 'carbon-rod-holders-r105-touch-clearance/exports'
LABEL = 'R106 · Push-fit key sockets'
CATALOG = ROOT / 'carbon-rod-holders/assembly/catalog.json'


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def guide():
    """The downward switch insertion and upward socket seating are distinct motions."""
    source = PRIOR / 'assembly-guide.json'
    doc = json.loads(source.read_text())
    assert doc['revision'] == 'R105'
    hashes = {}
    for view in doc['modules'].values():
        for actor in view['actors'].values():
            for prop in ('file','morphFile'):
                if prop not in actor:
                    continue
                ref = actor[prop]
                old = (PRIOR / ref).resolve(strict=True)
                assert sha(old) == doc['sources']['meshes_sha256'][ref]
                mesh = OUT / old.name if old == PRIOR / 'key-carrier.stl' else old
                actor[prop] = os.path.relpath(mesh, OUT)
                hashes[actor[prop]] = sha(mesh)
        if view.get('status','').startswith('R105 ·'):
            view['status'] = LABEL
    assert hashes['key-carrier.stl'] == sha(OUT/'key-carrier.stl')
    doc.update(revision='R106', physical_fit_verified=False)
    doc['sources'] = dict(r105_guide_sha256=sha(source), meshes_sha256=dict(sorted(hashes.items())))
    (OUT/'assembly-guide.json').write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')


def register():
    entry = dict(id='r106', label=LABEL, guide=os.path.relpath(OUT/'assembly-guide.json', CATALOG.parent), groupKeys=True)
    text = CATALOG.read_text()
    catalog = json.loads(text)
    if any(v['id']=='r106' for v in catalog['versions']):
        assert entry in catalog['versions']
        return
    assert catalog['current'] == 'r105'
    addition = json.dumps(entry, indent=2, ensure_ascii=False).replace('\n','\n    ')
    result = text.replace('"current": "r105"', '"current": "r106"',1)
    result = result.replace('"versions": [','"versions": [\n    '+addition+',',1)
    assert json.loads(result) == {**catalog, 'current':'r106','versions':[entry, *catalog['versions']]}
    CATALOG.write_text(result)


def layout(folder):
    import plate104
    plate104.OUT = OUT
    folder.mkdir(parents=True,exist_ok=True)
    plate104.key_layout(folder)
    src = folder/'layout.3mf'
    frame = json.loads((folder/'layout.frame.json').read_text())
    row = frame['parts']['Key_Carrier']
    assert frame['layout_sha256']==sha(src) and row['source_sha256']==sha(OUT/'key-carrier.stl')
    row['source_relative_to']='R106 exports'
    with ZipFile(src) as archive:
        files = {k:archive.read(k) for k in archive.namelist()}
    key = plate104.pair.OPTIONS
    settings = ET.fromstring(files[key])
    plate104.pair.put(settings.find('plate'),'plater_name',LABEL)
    files[key]=ET.tostring(settings,encoding='utf-8',xml_declaration=True)
    with ZipFile(src,'w',ZIP_DEFLATED) as archive:
        for k,v in files.items():
            archive.writestr(k,v)
    frame['layout_sha256'] = sha(src)
    plate104.write_json(folder/'layout.frame.json',frame)
    # Inspect the same PETG paths without asking Studio for an app-rendered
    # thumbnail. The review G-code stays out of the printable releases.
    from subprocess import run
    run([sys.executable, next(ROOT.glob('carbon-rod-holders-r45-*/slice45.py')),
         src, folder/'review.gcode'],check=True)


if __name__=='__main__':
    if sys.argv[1:] == ['--register']:
        result=json.loads((OUT/'fit.json').read_text())
        assert result['carrier_sha256']==sha(OUT/'key-carrier.stl')
        assert result['guide_sha256']==sha(OUT/'assembly-guide.json')
        register()
    else:
        guide()
        layout(Path(sys.argv[1]).resolve())
