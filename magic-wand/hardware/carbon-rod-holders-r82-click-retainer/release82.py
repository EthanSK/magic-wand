"""Publish only the exact original and reopened toolpaths that passed the repair checks."""
from hashlib import sha256
from shutil import copyfile
from zipfile import ZipFile

from plate82 import OUT, PRINT, parts
import release61

import verify59 as v
REPORTS = ('layers.json','bases.json','separation-and-machine.json','fit.json','breakaway.json',
           'load-sections.json','clip-sections.json','new-spans.json','OP1-hinge.gcode.native.json')


def release(primary, reopened):
    inventory = {row['name'] for row in parts()}
    reviewed, checked = [], {}
    layout_digest = v.digest(primary/'layout.3mf')
    guide_digest = v.digest(OUT/'assembly-guide.json')
    for name, folder, prefix in [('primary',primary,''),('reopened',reopened,'reopened-')]:
        checksum, warnings = release61.checked(folder,layout_digest,parts,reports=())
        native = v.read(folder/'OP1-hinge.gcode.native.json')
        assert not warnings
        assert native['reopened_sliced_archive'] == (name=='reopened')
        assert native['slice_input_sha256'] == (layout_digest if name=='primary' else checked['primary'])
        checked[name] = checksum
        for item in REPORTS:
            report = v.read(folder/item)
            if item not in ('OP1-hinge.gcode.native.json',):
                assert report['archive_sha256'] == checksum, item
            if item=='fit.json':
                assert report['assembly_guide_sha256'] == guide_digest
            path = OUT/(prefix+item)
            copyfile(folder/item,path)
            reviewed.append(path)
    for item in ('layout.3mf','layout.frame.json',v.ARCHIVE):
        copyfile(primary/item,OUT/item)
    assembly = OUT/'assembly-fit.json'
    assert v.read(assembly)['assembly_guide_sha256']==guide_digest
    design = OUT/'retainer82.json'
    measured = v.read(design)
    assert measured['passes'] and all(v.digest(OUT/path)==digest for path,digest in measured['written'].items())
    diagram = OUT/'paddle-foot.png'
    assert diagram.is_file() and diagram.stat().st_size>1000
    reviewed.extend((assembly,design))
    with ZipFile(primary/v.ARCHIVE) as a, ZipFile(reopened/v.ARCHIVE) as z:
        instructions = a.read('Metadata/plate_1.gcode')
        assert instructions==z.read('Metadata/plate_1.gcode')
    review = OUT/'review.json'
    v.write(review,dict(revision='R82',inventory=sorted(inventory),slices=checked,
                        native_gcode_sha256=sha256(instructions).hexdigest(),
                        key_and_corner_checks_sha256=v.digest(assembly),source_meshes_sha256={row['name']:v.digest(row['source']) for row in parts()},
                        assembly_guide_sha256=guide_digest,physical_fit_verified=False))
    with ZipFile(OUT/v.ARCHIVE) as native:
        (OUT/'tray.png').write_bytes(native.read('Metadata/top_1.png'))
    release61.package(OUT/v.ARCHIVE,OUT/PRINT,inventory,[*reviewed,review])
