"""Check actual plastic across the upper-left switch roof with its local print settings."""
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

import numpy as np
import shapely as sh

from check106 import positions, shaped, solid
from paths106 import q
from review106 import OUT, sha
from plate104 import write_json


def inspect(archive, pose, key):
    with ZipFile(archive) as file:
        code = file.read('Metadata/plate_1.gcode').decode()
    # Replay travel including the entry point of this layer. Keep only
    # extrusions that belong to it, without editing the printer file.
    lines = []
    layer = 0
    for line in code.splitlines():
        if line.startswith('; Z_HEIGHT:'):
            layer = round(float(line.split(':')[1]) * 5)
        if layer > 182:
            break
        if layer != 182 and line.startswith(('G0 ', 'G1 ', 'G2 ', 'G3 ')):
            line = re.sub(r' E[-+.\d]+', '', line)
        lines.append(line)
    p, names, _ = q.extrusion_points('\n'.join(lines), .04)
    p = p[np.abs(p[:, 7] - 36.4) < .001]
    p[:, :2] -= pose[:2, 3]
    # This layer runs across both top keys. Include the full socket
    # approach and the corners on both sides of each switch opening.
    p = p[(p[:, 1] > -1) & (p[:, 1] < 16) & (np.abs(p[:, 0]) < 35)]
    region = p[(np.abs(p[:, 0] + 21) < 1.05) & (p[:, 1] > 9.9) & (p[:, 1] < 10.99)]
    kinds = {names[int(i)] for i in region[:, 5]}
    assert len(region) > 30 and kinds == {'Bridge'}, (len(region), kinds)
    plastic = sh.union_all(sh.buffer(sh.points(p[:, :2]), p[:, 3] / 2, quad_segs=6), grid_size=.002)
    result = {}
    for name, step in [('socket_3', 3), ('switch_3', 5), ('socket_4', 3), ('switch_4', 5)]:
        actor = solid(OUT / key['actors'][name]['file'])
        profiles = []
        for location in positions(key, name, step):
            placed = actor.transform(location.tolist()).rotate((-90, 0, 0))
            for height in np.linspace(36.201, 36.399, 5):
                contour = shaped(placed, height - pose[2, 3])
                if not contour.is_empty:
                    profiles.append(contour)
        if not profiles:
            assert name == 'socket_4'
            result[name] = dict(sections=0, outside_layer=True)
            continue
        # Intersect on the same 2 micron grid used to construct the bead
        # envelope. Mixed precision leaves numerical slivers at shared edges.
        area = float(sh.intersection(sh.union_all(profiles), plastic, grid_size=.002).area)
        assert area == 0, (name, area)
        result[name] = dict(sections=len(profiles), overlap_mm2=area)
    return dict(source=sha(archive), layer=182, centre_paths=sorted(kinds), checks=result)


if __name__ == '__main__':
    root = Path(sys.argv[1])
    frame = json.loads((root / 'layout.frame.json').read_text())
    pose = np.array(frame['parts']['Key_Carrier']['assembly_to_machine'])
    key = json.loads((OUT / 'assembly-guide.json').read_text())['modules']['key']
    for folder in (root, root / 'reopened'):
        result = inspect(folder / 'OP1-hinge.gcode.3mf', pose, key)
        write_json(folder / 'roof.json', result)
