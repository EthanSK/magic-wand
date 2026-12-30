"""One R146 overnight job. Build and slice offline. This script cannot send."""
import os
from copy import deepcopy
from pathlib import Path
from xml.etree import ElementTree as ET
import sys
import numpy as np

from clips146 import H, OUT, NEW, PART, PRIOR, DONOR, CREDIT, r108, r110
from guide146 import read, sha
from plate139 import (unpack, write, save_frame, metaval, pair, pose, reslice, key_kit, night,
                      CARRIER, PADDLE, export, checks)
import plate140
from plate141 import LAYOUT as CORE, PADDLE_CREDIT
from plate140 import TIES, MARK, PITCH

KEYBOARD = PRIOR.parent/'plate/layout.3mf'
SCOPE = 'keys+keyboard'
# Keep the first run's files at their original paths for the printer receipt.
# Generate only the corrected combined plate for future prints.
PLATE = OUT/'wide-base'
LAYOUT = PLATE/'layout.3mf'
KIT = 'R146-Key-Wires-and-Keyboard-Wide-Base-A1-mini-PETG-print-only.3mf'
LABEL = 'R146 Wide base key wires and keyboard'
BALL_BRIM_MM = 9.5
NAMES = key_kit.plan(NEW,scope=SCOPE)
FIXTURES = plate140.FIXTURES
# Only translation on the bed. No scaling, tilting, reorientation or
# displacement of the timelapse tower. Preserve R141's adhesive pads.
SHIFTS = {PADDLE:(13.,0.), 'Keyboard_Mount':(-35.,0.), 'Wand_Ball':(27.,-82.)}


def populate(source, wanted, target, frame):
    data, model, cfg, bands = unpack(source)
    manifest = read(source.with_suffix('.frame.json'))
    assert manifest['layout_sha256'] == sha(source)
    assert manifest['names'][:len(wanted)]==wanted
    output, body, spec, levels = target
    assert output['Metadata/project_settings.config']==data['Metadata/project_settings.config']
    resources = body.find('{*}resources')
    plate = spec.find('plate')
    for i,(obj,inst,item,band) in enumerate(zip(cfg.findall('object'),cfg.findall('plate/model_instance'),
                                               model.find('{*}build'),bands,strict=True)):
        name = metaval(obj, 'name')
        if name not in wanted:
            continue
        uid = obj.get('id')
        assert uid == metaval(inst,'object_id') == item.get('objectid') and name == wanted[i]
        for n in [*obj.findall('part'), obj]:
            resources.append(model.find("{*}resources/{*}object[@id='%s']" % n.get('id')))
        spec.insert(len(spec.findall('object')),obj)
        plate.append(inst)
        body.find('{*}build').append(item)
        band.set('id',str(len(levels)+1))
        # The keyboard alone used 0.20 throughout. The purge tower needs
        # every object to share the two release layers of the key fixtures.
        if source==KEYBOARD:
            schedule=[b for b in levels[0] if b.findtext('option[@opt_key="layer_height"]')!='0.2']
            assert [b.findtext('option[@opt_key="layer_height"]') for b in schedule]==['0.14','0.26']
            band.extend(deepcopy(schedule))
        levels.append(band)
        row = manifest['parts'][name]
        src = (source.parent/row['source']).resolve(strict=True)
        assert sha(src)==row['source_sha256']
        shift=np.eye(4)
        shift[:2,3]=SHIFTS.get(name,(0.,0.))
        dst = shift@pose(item)
        item.set('transform', ' '.join(map(str,dst[:3].T.ravel())))
        field='assembly_to_machine' if 'assembly_to_machine' in row else 'print_to_machine'
        row[field] = (shift@row[field]).tolist()
        if name==CARRIER:
            assert src==DONOR.resolve()
            src=PART
            raw = r108.load(PART).transform((np.linalg.inv(dst)@row[field])[:3])
            exact = r110.on_grid(r110.on_grid(raw))
            assert abs(raw.volume()-exact.volume())<.003 and abs(exact.bounding_box()[2])<.001
            assert len(exact.decompose())==1
            r110.tight(CARRIER, exact)
            # Reuse the development-only sacrificial tag. No mark in the fitted solid.
            prior_credit=plate140.CREDIT
            try:
                plate140.CREDIT=CREDIT
                pads=plate140.pads(exact)
            finally:
                plate140.CREDIT=prior_credit
            for key,shape in zip(('1','7100','7101'),(exact,*pads),strict=True):
                export(resources,obj,shape,key)
            pair.put(obj,'overhang_4_4_speed','9')
            pair.put(obj,'overhang_totally_speed','9')
        if name in ('Keyboard_Mount', 'Wand_Ball'):
            # Join the mount's two feet on layer one. The ball released from
            # its 11 mm flat, so centre its own wider brim between the edge
            # and the carrier. Leave the fitted sphere and the socket intact.
            width = BALL_BRIM_MM if name == 'Wand_Ball' else 3.6
            pair.put(obj, 'brim_type', 'outer_only')
            pair.put(obj, 'brim_width', str(width))
            pair.put(obj, 'brim_object_gap', '0')
        if name == 'Wand_Ball':
            # The original grid put both diagonals through the same spot
            # on each narrowing layer. Alternate them over successive layers.
            pair.put(obj, 'sparse_infill_pattern', 'zig-zag')
            # Use a denser, slower core only through the narrowing shoulder
            # and neck. Extra walls improved the middle but reduced overlap
            # below it. Retain the three existing walls and the sleeve flex.
            core=ET.SubElement(band,'range',min_z='8.4',max_z='18.6')
            for field,value in [('layer_height','0.2'),('wall_loops','3'),
                                ('sparse_infill_density','35%'),('sparse_infill_speed','25')]:
                ET.SubElement(core,'option',opt_key=field).text=value
        night(obj)
        # Studio's partial-overhang bands can override even a slower
        # exterior wall. Keep the small tangs and upper hook below the
        # outer wall limit on this overnight job, including sloping walls.
        pair.put(obj, 'overhang_2_4_speed', '22')
        pair.put(obj, 'overhang_3_4_speed', '15')
        row.update(source=os.path.relpath(src,PLATE),source_sha256=sha(src),
                   donor_layout_sha256=manifest['layout_sha256'])
        frame['parts'][name]=row


def build():
    assert sha(NEW)==read(OUT/'fit.json')['guide']
    assert sha(KEYBOARD)=='59a8ad0efa6fee3c98ca1f6948f107307889f5ea28864dfe37697bbd9d3a5cb4'
    PLATE.mkdir(exist_ok=True)
    core=read(CORE.with_suffix('.frame.json'))
    target=unpack(CORE)
    data,mesh,spec,bands=target
    for node in (mesh.find('{*}resources'),mesh.find('{*}build'),spec.find('assemble'),bands):
        node[:]=[]
    for obj in spec.findall('object'):
        spec.remove(obj)
    plate=spec.find('plate')
    for inst in plate.findall('model_instance'):
        plate.remove(inst)
    pair.put(plate, 'plater_name', LABEL)
    frame = dict(names=NAMES,parts={},guide=sha(NEW),parent_layout_sha256=sha(CORE),
                 keyboard_layout_sha256=sha(KEYBOARD),
                 development={**core['development'],'carrier':CREDIT})
    populate(CORE,key_kit.plan(NEW,scope='keys'),target,frame)
    populate(KEYBOARD,key_kit.plan(NEW,scope='keyboard'),target,frame)
    resources=mesh.find('{*}resources')
    assert len(resources)==len({node.get('id') for node in resources})
    assert list(frame['parts'])==NAMES and len(NAMES)==12
    dst=write(PLATE,*target,frame)
    save_frame(dst,frame)
    checks.NAMES=NAMES
    checks.check_layout(dst,FIXTURES)
    print('Placed',NAMES,sha(dst))
    return dst


if __name__=='__main__':
    folder=Path(sys.argv[1])
    project=build()
    reslice(reslice(project,folder/'primary'),folder/'reopened')
