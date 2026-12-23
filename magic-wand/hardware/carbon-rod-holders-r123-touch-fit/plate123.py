"""Set the two touch parts on the R118 plate with its matched speed ranges."""
import json
import sys
from pathlib import Path
import numpy as np
import design123 as model
from design121 import read, sha, r108
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid, backed_panel
from audit108 import checks

SOURCE = model.H / 'carbon-rod-holders-r118-oval-contact/exports/plate/layout.3mf'
PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R123-DFRobot-Touch-Fit-A1-mini-PETG-print-only.3mf'
BRIM = '5'


def compose():
    PLATE.mkdir(exist_ok=True)
    before = read(SOURCE.with_suffix('.frame.json'))
    assert before['layout_sha256'] == sha(SOURCE)
    data, mesh, settings, bands = unpack(SOURCE)
    build, resources = mesh.find('{*}build'), mesh.find('{*}resources')
    plate = settings.find('plate')
    pair.put(plate, 'plater_name', model.LABEL)
    frame = dict(names=model.NAMES, parts={})
    keep, order = set(), {}
    for obj in settings.findall('object'):
        name = metaval(obj, 'name')
        if name not in model.NAMES:
            settings.remove(obj)
            continue
        root = obj.get('id')
        keep.update([root, *(p.get('id') for p in obj.findall('part'))])
        item = build.find("{*}item[@objectid='%s']" % root)
        order[str(list(build).index(item)+1)] = str(len(order)+1)
        part, = obj.findall("part[@subtype='normal_part']")
        entry = before['parts'][name]
        matrix = np.eye(4)
        matrix[:3] = np.fromstring(item.get('transform'), sep=' ').reshape(4,3).T
        on_plate = np.linalg.inv(matrix) @ entry['assembly_to_machine']
        source = model.OUT / (name + '-assembly.stl')
        body = r108.load(source).transform(on_plate[:3])
        assert abs(body.bounding_box()[2]) < .001
        if name == 'Touch_Paddle':
            # Keep the R121 support enforcer, contact oval up, peelable rim.
            assert len(obj.findall("part[@subtype='support_enforcer']")) == 1
            pair.put(obj, 'brim_width', BRIM)
            matrix[:2, 3] = [90., 69.]
        else:
            assert name == 'DFR_Post_Bar'
            # Posts lie along the continuous lines. Only the bar gets a tie.
            body = backed_panel(body, entry['adhesion_panel'])
            matrix[:2,3] = [138., 72.]
        item.set('transform', ' '.join(map(str,matrix[:3].T.flatten())))
        node = resources.find("{*}object[@id='%s']" % part.get('id'))
        from_solid(node, body, mesh.tag.split('}')[0]+'}')
        stat = part.find('mesh_stat')
        if stat is not None:
            stat.set('face_count', str(body.num_tri()))
        entry.update(assembly_to_machine=(matrix@on_plate).tolist(),
                     source='../'+source.name, source_sha256=sha(source))
        frame['parts'][name] = entry
    for parent, children, key in [
        (resources, list(resources), lambda t: t.get('id')),
        (build, list(build), lambda t: t.get('objectid')),
        (plate, plate.findall('model_instance'), lambda t: metaval(t,'object_id')),
        (settings.find('assemble'), settings.findall('assemble/assemble_item'), lambda t: t.get('object_id'))]:
        for child in children:
            if key(child) not in keep:
                parent.remove(child)
    for band in list(bands):
        if band.get('id') not in order:
            bands.remove(band)
        else:
            band.set('id', order[band.get('id')])
    assert list(frame['parts']) == model.NAMES and len(bands) == len(build) == len(model.NAMES)
    write(PLATE, data, mesh, settings, bands, frame)
    save_frame(LAYOUT,frame)
    checks.NAMES = model.NAMES
    checks.check_layout(LAYOUT)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    first = reslice(LAYOUT,work/'primary')
    reslice(first,work/'reopened')
