"""Replace only two clips and the moving paddle on the braced mixed layout."""
import os
from pathlib import Path
import sys
import numpy as np
from design132 import OUT, CHANGES, LABEL, r108, r110, read, sha
from combined131 import LAYOUT as SOURCE, FIXTURES
from kit111 import metaval, pair, unpack, write, save_frame, reslice
from plate111 import from_solid, backed_panel
from audit108 import checks
from guide129 import PARTS

PLATE = OUT/'plate'
LAYOUT = PLATE/'layout.3mf'
KIT = 'R132-Open-Clips-Two-Keys-Six-Grips-A1-mini-PETG-print-only.3mf'


def build():
    PLATE.mkdir(parents=True,exist_ok=True)
    data,mesh,settings,bands = unpack(SOURCE)
    frame = read(SOURCE.with_suffix('.frame.json'))
    frame['parent_layout_sha256'] = sha(SOURCE)
    assert frame['layout_sha256'] == sha(SOURCE)
    pair.put(settings.find('plate'),'plater_name',LABEL)
    objects,build = mesh.find('{*}resources'),mesh.find('{*}build')
    changed = set()
    for obj in settings.findall('object'):
        name = metaval(obj,'name')
        entry = frame['parts'][name]
        src = (SOURCE.parent/entry['source']).resolve()
        assert sha(src) == entry['source_sha256']
        actor = PARTS.get(name)
        if actor in CHANGES:
            changed.add(actor)
            src = CHANGES[actor]
            part, = obj.findall("part[@subtype='normal_part']")
            node = objects.find("{*}object[@id='%s']" % part.get('id'))
            item = build.find("{*}item[@objectid='%s']" % obj.get('id'))
            xyz = np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
            place = np.vstack((xyz,[0,0,0,1]))
            basis = np.linalg.inv(place) @ entry['assembly_to_machine']
            shape = r108.load(src)
            if actor.startswith('clip_'):
                # Face down. Keep the tear tab on the closed end, clear both jaws.
                basis[2,3] = shape.bounding_box()[5]
                entry['adhesion_panel']['clip_mouth'] = [0,-1]
            body = shape.transform(basis[:3])
            if 'adhesion_panel' in entry:
                body = backed_panel(body,entry['adhesion_panel'])
            assert abs(body.bounding_box()[2])<.001 and len(body.decompose())==1
            r110.tight(name,body)
            from_solid(node,body,mesh.tag.split('}')[0]+'}')
            stat = part.find('mesh_stat')
            if stat is not None:
                stat.set('face_count',str(body.num_tri()))
            entry.update(assembly_to_machine=(place@basis).tolist(),source_sha256=sha(src))
        entry['source'] = os.path.relpath(src,PLATE)
    assert changed == set(CHANGES)
    path = write(PLATE,data,mesh,settings,bands,frame)
    save_frame(path,frame)
    checks.NAMES = frame['names']
    checks.check_layout(path,FIXTURES)


if __name__ == '__main__':
    build()
    work = Path(sys.argv[1])
    primary = reslice(LAYOUT,work/'primary')
    reslice(primary,work/'reopened')
