"""Repack the two native projects without changing the installed Wand."""
from copy import deepcopy
from pathlib import Path
import os
import sys

import manifold3d as mf
import numpy as np
import plate129 as keys
import plate131 as grips
from kit111 import unpack, write, save_frame, pair, metaval, reslice, PROFILE
from design121 import read, sha

PLATE = grips.PLATE.parent / 'combined'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R131-Twin-Pads-Grips-R129-Two-Keys-A1-mini-PETG-print-only.3mf'
CARRIER = 'Long_Hinge_Holder'
BRIM_MM = 2.5
FIXTURES = {CARRIER: ('Cell edge pad', 'Hinge edge pad')}
TIES = ([(x, 3., -13., -11.1) for x in (-12., -5., 5., 12.)] +
        [(x, 2.6, 14.7, 17.) for x in (-9.4, 9.4)])
# XY shifts from each source, with the three ledge grips in the middle row.
# Small parts remain on individual pads clear of the larger brims.
SHIFT = {
    CARRIER: (12, -64.7), 'Touch_Paddle': (41, 0),
    'DFR_Post_Bar': (81, -37), 'Hinge_Pin': (132, 59),
    'OP1_Rounded_End_Post': (146, -67), 'OP1_Connector_End_Post': (126, -46),
    'Lift_Stop_Bar': (-66, 0.25), 'Cell_Stop': (-8.5, 24.6),
    'Pin_Clip': (62, 78), 'Pin_Clip_Spare': (-21, 78),
    'DFR_Clip_Left': (-6, 32), 'DFR_Clip_Right': (24, 10),
    'Grip_short': (-4, -2.5), 'Grip_shelf': (-10, -2.5), 'Grip_thick': (-14, -2.5),
    'Grip_split': (-1, 1), 'Grip_comb': (-7, 1), 'Grip_grooves': (-15, -10)
}
SOURCES = (keys.PLATE/'layout.3mf', grips.LAYOUT)


def brace_carrier(resources, obj, frame):
    """Keep the holder stable without making its hinge or battery edge thicker."""
    pose = np.asarray(frame['assembly_to_machine'])
    unplaced = keys.r108.load((PLATE / frame['source']).resolve())
    body = unplaced.transform(np.c_[pose[:3,:3], [0., 0., pose[2,3]]])
    assert abs(body.bounding_box()[2]) < .001
    # Two skids spread the load without filling the middle or blocking
    # the bed starts of the open, removable supports. Leave a cutting
    # slot between each skid and the permanent faces around the six ties.
    def skid(low, high):
        span = 32.
        r = 3.
        core = mf.CrossSection.square((span*2-2*r,high-low-2*r))
        return core.translate((-span+r,low+r)).offset(r,circular_segments=48).extrude(.4)
    pads = skid(-27.4,-12.65) + skid(16.55,28.)
    for x, width, a, b in TIES:
        pads += keys.box((x-width/2,a,0.), (x+width/2,b,.4))
    # Keep the existing carrier mesh intact in its original coordinate system.
    # Studio merges the tabs into the carrier inside this same printed object.
    group = resources.find("{*}object[@id='%s']"%obj.get('id'))
    skids = sorted(pads.decompose(), key=lambda part: part.bounding_box()[1])
    assert len(skids) == 2 and all((body ^ part).volume() > .4 for part in skids)
    keys.add_modifiers(resources,group,obj,dict(zip(
        FIXTURES[CARRIER],skids,strict=True)),7100,'normal_part')
    # Layer 165 steps out at each lower key. Give the exposed ledges
    # backing on the outside only. Keep the columns away from the slide
    # at |X| < 13.4 all the way down, including the wider support base.
    shoulders = {
        'Left key edge': keys.box((-30.,10.9,32.3),(-15.7,12.5,33.35)),
        'Right key edge': keys.box((15.7,10.9,32.3),(30.,12.5,33.35))}
    keys.add_modifiers(resources,group,obj,shoulders,7200,'support_enforcer')


def compose():
    PLATE.mkdir(exist_ok=True)
    data, mesh, opts, bands = unpack(SOURCES[0])
    other, second, config, ranges = unpack(SOURCES[1])
    assert data[PROFILE] == other[PROFILE]
    plate = opts.find('plate')
    pair.put(plate, 'plater_name', 'R131 twin carrier pads + six grips')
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
        basis = 'pad_to_machine' if name == 'Hinge_Pin' else 'assembly_to_machine'
        matrix = frame['parts'][name][basis]
        for axis,delta in enumerate(SHIFT[name]):
            matrix[axis][3] += delta
        if name == CARRIER:
            # Turn the complete two-key holder and the support regions
            # together. The long side of the foot now follows bed travel.
            assert metaval(obj,'brim_type') == 'outer_only' and float(metaval(obj,'brim_object_gap')) == 0
            pair.put(obj, 'brim_width', str(BRIM_MM))
            brace_carrier(objects, obj, frame['parts'][name])
            pair.put(obj, 'support_remove_small_overhang', '0')
            turn = np.array([[0., -1., 0.], [1., 0., 0.], [0., 0., 1.]])
            assert np.allclose(transform[9:11], np.asarray(matrix)[:2,3])
            transform[:9] = (transform[:9].reshape(3,3) @ turn.T).ravel()
            local = np.asarray(matrix)
            local[:3,:3] = turn @ local[:3,:3]
            frame['parts'][name][basis] = local.tolist()
        item.set('transform',' '.join(map(str,transform)))
    write(PLATE,data,mesh,opts,bands,frame)
    save_frame(LAYOUT,frame)
    grips.checks.NAMES = frame['names']
    grips.checks.check_layout(LAYOUT, FIXTURES)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    initial = reslice(LAYOUT,work/'primary')
    reslice(initial,work/'reopened')
