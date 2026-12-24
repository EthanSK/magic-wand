"""Repack the two native projects without changing the installed Wand."""
from copy import deepcopy
from pathlib import Path
import os
import sys

import numpy as np
import plate129 as keys
import plate131 as grips
from kit111 import unpack, write, save_frame, pair, metaval, reslice, PROFILE
from design121 import read, sha

PLATE = grips.PLATE.parent / 'combined'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R131-Braced-Grips-and-R129-Two-Keys-A1-mini-PETG-print-only.3mf'
# XY shifts from each source, with the three ledge grips in the middle row.
# Small parts remain on individual pads clear of the larger brims.
SHIFT = {
    'Long_Hinge_Holder': (15, -73), 'Touch_Paddle': (41, 0),
    'DFR_Post_Bar': (81, -37), 'Hinge_Pin': (132, 59),
    'OP1_Rounded_End_Post': (146, -67), 'OP1_Connector_End_Post': (126, -46),
    'Lift_Stop_Bar': (-5, -14), 'Cell_Stop': (-26, 16),
    'Pin_Clip': (62, 78), 'Pin_Clip_Spare': (-21, 78),
    'DFR_Clip_Left': (-6, 32), 'DFR_Clip_Right': (24, 10),
    'Grip_short': (-4, -5), 'Grip_shelf': (-10, -5), 'Grip_thick': (-14, -5),
    'Grip_split': (-1, 1), 'Grip_comb': (-7, 1), 'Grip_grooves': (-15, -10)
}
SOURCES = (keys.PLATE/'layout.3mf', grips.LAYOUT)


def compose():
    PLATE.mkdir(exist_ok=True)
    data, mesh, opts, bands = unpack(SOURCES[0])
    other, second, config, ranges = unpack(SOURCES[1])
    assert data[PROFILE] == other[PROFILE]
    plate = opts.find('plate')
    pair.put(plate, 'plater_name', 'R131 braced grips + R129 two keys')
    frame = dict(names=[], parts={}, layouts={})
    for layout in SOURCES:
        origin = read(layout.with_suffix('.frame.json'))
        assert sha(layout) == origin['layout_sha256']
        frame['layouts'][layout.parents[1].parent.name] = sha(layout)
        for name, part in origin['parts'].items():
            original = (layout.parent/part['source']).resolve()
            assert sha(original) == part['source_sha256']
            part['source'] = os.path.relpath(original, PLATE)
            frame['parts'][name] = part
            frame['names'].append(name)
    assert len(frame['names']) == len(SHIFT) == 18 and set(frame['names']) == set(SHIFT)
    # R129's oval contact needs a 0.14 mm layer followed by 0.26 mm.
    # Studio needs the same two heights on every object for Smooth timelapse.
    pitch = [r for r in bands[0] if .8 <= float(r.get('min_z')) < 1.2]
    assert len(pitch) == 2
    for obj, band in zip(config.findall('object'), ranges, strict=True):
        opts.insert(len(bands), obj)
        band.set('id',str(len(bands)+1))
        assert len(band) == 1 and len(band[0]) == 1 and band[0][0].get('opt_key') == 'layer_height'
        band[:] = deepcopy(pitch)
        bands.append(band)
    plate.extend(config.findall('plate/model_instance'))
    mesh.find('{*}resources').extend(second.find('{*}resources'))
    objects = mesh.find('{*}resources')
    assert len({obj.get('id') for obj in objects}) == len(objects)
    build = mesh.find('{*}build')
    build.extend(second.find('{*}build'))
    for item, obj, name in zip(build, opts.findall('object'), frame['names'], strict=True):
        assert item.get('objectid') == obj.get('id') and metaval(obj,'name') == name
        transform = np.fromstring(item.get('transform'), sep=' ')
        transform[9:11] += SHIFT[name]
        item.set('transform',' '.join(map(str,transform)))
        basis = 'pad_to_machine' if name == 'Hinge_Pin' else 'assembly_to_machine'
        matrix = frame['parts'][name][basis]
        for axis,delta in enumerate(SHIFT[name]):
            matrix[axis][3] += delta
    write(PLATE,data,mesh,opts,bands,frame)
    save_frame(LAYOUT,frame)
    grips.checks.NAMES = frame['names']
    grips.checks.check_layout(LAYOUT)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    initial = reslice(LAYOUT,work/'primary')
    reslice(initial,work/'reopened')
