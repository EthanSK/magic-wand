"""Exchange only the removable sleeve in the qualified upright PETG layout."""
from pathlib import Path
import sys

import numpy as np

import design128 as model
from grip128 import foot
from audit108 import checks
from design121 import read, sha, r108, r110
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid
from plate124 import LAYOUT as SOURCE

PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R128-Net-Grip-A1-mini-PETG-print-only.3mf'


def compose():
    PLATE.mkdir(exist_ok=True)
    frame = read(SOURCE.with_suffix('.frame.json'))
    assert frame.pop('layout_sha256') == sha(SOURCE)
    data, mesh, settings, bands = unpack(SOURCE)
    name, = model.NAMES
    obj, = settings.findall('object')
    part, = obj.findall('part')
    assert frame['names'] == [metaval(obj, 'name')] == [name]
    pair.put(settings.find('plate'), 'plater_name', model.LABEL)
    item, = mesh.find('{*}build')
    machine = np.eye(4)
    machine[:3] = np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
    transform = np.array(read(model.OUT/'fit.json')['assembly_to_upright'])
    body = r108.load(model.GRIP).transform(transform[:3])
    assert abs(body.bounding_box()[2]) < .001
    # The first-layer ring is sacrificial. Keep it out of the fitted assembly.
    upright = r110.on_grid(body + foot())
    r110.tight('grip with ring', upright)
    assert len(upright.decompose()) == 1
    node = mesh.find("{*}resources/{*}object[@id='%s']" % part.get('id'))
    from_solid(node, upright, mesh.tag.split('}')[0]+'}')
    frame['parts'][name].update(assembly_to_machine=(machine@transform).tolist(),
        source='../'+model.GRIP.name,source_sha256=sha(model.GRIP))
    write(PLATE, data, mesh, settings, bands, frame)
    save_frame(LAYOUT,frame)
    checks.NAMES = model.NAMES
    checks.check_layout(LAYOUT)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    first = reslice(LAYOUT, work/'primary')
    reslice(first, work/'reopened')
