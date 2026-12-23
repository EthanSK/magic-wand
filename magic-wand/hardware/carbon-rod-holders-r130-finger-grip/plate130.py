"""One new grip and exactly one R125 flat cap. No printer control."""
from pathlib import Path
import sys
import os

import numpy as np
import design130 as model
from design130 import SLEEVE, CAP, NAMES
from grip130 import foot
from audit108 import checks
from design121 import read, sha, r108, r110
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid
from plate125 import LAYOUT as SOURCE

PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R130-Finger-Grip-and-Flat-Cap-A1-mini-PETG-print-only.3mf'


def compose():
    PLATE.mkdir(exist_ok=True)
    donor = read(SOURCE.with_suffix('.frame.json'))
    assert donor['layout_sha256'] == sha(SOURCE)
    data, mesh, settings, bands = unpack(SOURCE)
    build, resources = mesh.find('{*}build'), mesh.find('{*}resources')
    plate = settings.find('plate')
    pair.put(plate,'plater_name',model.LABEL+' and one flat cap')
    frame = dict(names=NAMES,parts={})
    keep, order = set(), {}
    for obj in settings.findall('object'):
        name = metaval(obj,'name')
        if name not in NAMES:
            settings.remove(obj)
            continue
        root = obj.get('id')
        keep.update([root, *(p.get('id') for p in obj.findall('part'))])
        item = build.find("{*}item[@objectid='%s']" % root)
        order[str(list(build).index(item)+1)] = str(len(order)+1)
        part, = obj.findall('part')
        entry = donor['parts'][name]
        if name == CAP:
            # Both caps are the same part. Keep the tested face-down print,
            # tiny pad and single tie. No duplicate mesh or new cap design.
            ref = (SOURCE.parent/entry['source']).resolve(strict=True)
            guide = read(model.NEW)['modules']['dfr']
            assert ref == (model.OUT/guide['actors']['clip_left']['file']).resolve()
            assert sha(ref)==entry['source_sha256']
            entry['source'] = os.path.relpath(ref,PLATE)
        else:
            assert name==SLEEVE
            machine = np.eye(4)
            machine[:3] = np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
            transform = np.array(read(model.OUT/'fit.json')['assembly_to_upright'])
            body = r108.load(model.GRIP).transform(transform[:3])
            assert abs(body.bounding_box()[2]) < .001
            upright = r110.on_grid(body + foot())
            r110.tight('grip with ring', upright)
            assert len(upright.decompose())==1
            node = resources.find("{*}object[@id='%s']" % part.get('id'))
            from_solid(node, upright, mesh.tag.split('}')[0]+'}')
            stat = part.find('mesh_stat')
            if stat is not None:
                stat.set('face_count', str(upright.num_tri()))
            entry.update(assembly_to_machine=(machine@transform).tolist(),
                         source='../'+model.GRIP.name,source_sha256=sha(model.GRIP))
        frame['parts'][name] = entry
    for parent, children, key in [
        (resources, list(resources), lambda t: t.get('id')),
        (build, list(build), lambda t: t.get('objectid')),
        (plate, plate.findall('model_instance'), lambda t: metaval(t,'object_id')),
        (settings.find('assemble'),settings.findall('assemble/assemble_item'),lambda t:t.get('object_id'))]:
        for child in children:
            if key(child) not in keep:
                parent.remove(child)
    # The cap's two finer layers run across both objects with the timelapse tower.
    for band in list(bands):
        if band.get('id') not in order:
            bands.remove(band)
        else:
            band.set('id',order[band.get('id')])
    assert list(frame['parts'])==NAMES and len(bands)==len(build)==len(NAMES)
    write(PLATE,data,mesh,settings,bands,frame)
    save_frame(LAYOUT,frame)
    checks.NAMES=NAMES
    checks.check_layout(LAYOUT)


if __name__=='__main__':
    work=Path(sys.argv[1])
    compose()
    first=reslice(LAYOUT,work/'primary')
    reslice(first,work/'reopened')
