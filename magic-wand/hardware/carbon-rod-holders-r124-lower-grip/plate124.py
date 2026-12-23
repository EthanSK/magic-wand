"""Lay out one lower grip, using the regular gold PETG profile. — GPT-6.3 Astra"""
from pathlib import Path
import sys

import numpy as np

import design124 as model
from grip124 import foot, r110
from audit108 import checks
from design121 import read, sha, r108
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid

PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
SOURCE = model.GUIDE.parent / 'plate/layout.3mf'
KIT = 'R124-Lower-Grip-A1-mini-PETG-print-only.3mf'
BRIM = 0
DONOR = 'DFR_Post_Bar'


def compose():
    PLATE.mkdir(exist_ok=True)
    assert read(SOURCE.with_suffix('.frame.json'))['layout_sha256'] == sha(SOURCE)
    data, mesh, settings, bands = unpack(SOURCE)
    build, resources = mesh.find('{*}build'), mesh.find('{*}resources')
    plate = settings.find('plate')
    pair.put(plate, 'plater_name', model.LABEL)
    # Preserve the support-free object's normal PETG motion. The old tip's
    # variable layer ranges and its sacrificial carrier have no place here.
    bands.clear()
    obj, = [o for o in settings.findall('object') if metaval(o,'name') == DONOR]
    part, = obj.findall('part')
    root = obj.get('id')
    keep = (root, part.get('id'))
    for parent, children, identify in [
        (settings, settings.findall('object'), lambda x: x.get('id')),
        (resources, list(resources), lambda x: x.get('id')),
        (build, list(build), lambda x: x.get('objectid')),
        (plate, plate.findall('model_instance'), lambda x: metaval(x,'object_id')),
        (settings.find('assemble'), settings.findall('assemble/assemble_item'), lambda x: x.get('object_id'))
    ]:
        for child in children:
            if identify(child) not in keep:
                parent.remove(child)
    name, = model.NAMES
    for node in [obj, part]:
        pair.put(node, 'name', name)
    pair.put(obj, 'brim_type', 'no_brim')
    pair.put(obj, 'brim_width', str(BRIM))
    pair.put(obj, 'brim_object_gap', '0')
    pair.put(obj,'wall_loops','3')
    assert metaval(obj,'enable_support') == '0'
    item, = build
    matrix = np.eye(4)
    matrix[:2,3] = [90., 76.]
    item.set('transform', ' '.join(map(str,matrix[:3].T.flatten())))
    local = np.array(read(model.OUT/'fit.json')['assembly_to_upright'])
    shape = r108.load(model.GRIP).transform(local[:3])
    assert abs(shape.bounding_box()[2]) < .001
    # The single outer collar stays out of the bore. It is only in the
    # print project and comes off before the sleeve slides onto the rod.
    shape = r110.on_grid(shape + foot())
    r110.tight('grip with collar', shape)
    assert len(shape.decompose()) == 1
    node = resources.find("{*}object[@id='%s']" % part.get('id'))
    from_solid(node, shape, mesh.tag.split('}')[0]+'}')
    frame = dict(names=model.NAMES, parts={name:dict(
        assembly_to_machine=(matrix@local).tolist(),source='../'+model.GRIP.name,
        source_sha256=sha(model.GRIP))})
    write(PLATE, data, mesh, settings, bands, frame)
    save_frame(LAYOUT,frame)
    checks.NAMES = model.NAMES
    checks.check_layout(LAYOUT)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    first = reslice(LAYOUT,work/'primary')
    reslice(first,work/'reopened')
