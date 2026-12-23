"""Use the R123 post frame, two face-down caps and the R124 grip in one job."""
import json
import sys
from pathlib import Path
import numpy as np
import design125 as model
import os
from grip124 import foot, r110
from design121 import read, sha, r108
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid, backed_panel
from audit108 import checks

SOURCE = model.H / 'carbon-rod-holders-r118-oval-contact/exports/plate/layout.3mf'
PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R125-Flat-Caps-and-Grip-A1-mini-PETG-print-only.3mf'
BAR, LEFT, RIGHT, GRIP = model.NAMES
DONOR = 'OP1_Rounded_End_Post'
ORDER = [BAR, GRIP, LEFT, RIGHT]


def compose():
    PLATE.mkdir(exist_ok=True)
    before = read(SOURCE.with_suffix('.frame.json'))
    assert before['layout_sha256'] == sha(SOURCE)
    data, mesh, settings, bands = unpack(SOURCE)
    build, resources = mesh.find('{*}build'), mesh.find('{*}resources')
    plate = settings.find('plate')
    pair.put(plate, 'plater_name', model.LABEL)
    frame = dict(names=ORDER, parts={})
    keep, order = set(), {}
    for obj in settings.findall('object'):
        name = metaval(obj, 'name')
        if name not in [BAR,LEFT,RIGHT,DONOR]:
            settings.remove(obj)
            continue
        root = obj.get('id')
        keep.update([root, *(p.get('id') for p in obj.findall('part'))])
        item = build.find("{*}item[@objectid='%s']" % root)
        order[str(list(build).index(item)+1)] = str(len(order)+1)
        part, = obj.findall("part[@subtype='normal_part']")
        matrix, on_plate = np.eye(4), np.eye(4)
        source = model.OUT / (name + '-assembly.stl')
        if name == DONOR:
            name,source = GRIP, model.GRIP
            on_plate = np.array(read(source.parent/'fit.json')['assembly_to_upright'])
            matrix[:2,3] = [90.,76.]
            body = r110.on_grid(r108.load(source).transform(on_plate[:3])+foot())
            for meta in list(obj.findall('metadata')):
                obj.remove(meta)
            from copy import deepcopy
            other = unpack(source.parent/'plate/layout.3mf')[2].find('object')
            for m in reversed(other.findall('metadata')):
                obj.insert(0,deepcopy(m))
            pair.put(part,'name',name)
        elif name == BAR:
            # The long lines run from the post roots all the way to the heads.
            on_plate[:3,:3]=[[1,0,0],[0,0,1],[0,-1,0]]
            on_plate[2,3]=r108.load(source).bounding_box()[4]
            body = r108.load(source).transform(on_plate[:3])
            matrix[:2,3]=[132.,58.]
        else:
            # A smooth thumb face on the plate, the little seat tooth last.
            on_plate[1,1]=on_plate[2,2]=-1.
            on_plate[:3,3]=[model.CX if name==LEFT else -model.CX,model.CY-1.32,model.TOP+model.HEIGHT]
            matrix[:2,3]=[132.,55. if name==LEFT else 101.]
            body = r108.load(source).transform(on_plate[:3])
            pair.put(obj,'wall_generator','arachne')
        entry = {}
        if name!=GRIP:
            tab = before['parts'][BAR]['adhesion_panel'] if name==BAR else dict(
                size=[13.,13.],ties=[[0,1]],tie_width=1.4)
            body = backed_panel(body,tab)
            entry['adhesion_panel']=tab
        print(name,body.bounding_box(),flush=True)
        r110.tight(name,body)
        assert len(body.decompose())==1 and abs(body.bounding_box()[2])<.001
        item.set('transform', ' '.join(map(str,matrix[:3].T.flatten())))
        node = resources.find("{*}object[@id='%s']" % part.get('id'))
        from_solid(node, body, mesh.tag.split('}')[0]+'}')
        stat = part.find('mesh_stat')
        if stat is not None:
            stat.set('face_count', str(body.num_tri()))
        entry.update(assembly_to_machine=(matrix@on_plate).tolist(),
                     source=os.path.relpath(source,PLATE), source_sha256=sha(source))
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
    # The tower needs a common schedule. R118 varies just two layers
    # at 0.8 to 1.2 mm for the post lands. Retain the same schedule for all.
    template = next(x for x in bands if x.get('id')=='1')
    for band in bands:
        if band.get('id')=='2':
            band[:] = [deepcopy(child) for child in template]
    assert list(frame['parts']) == ORDER and len(bands) == len(build) == len(ORDER)
    write(PLATE, data, mesh, settings, bands, frame)
    save_frame(LAYOUT,frame)
    checks.NAMES = ORDER
    checks.check_layout(LAYOUT)


if __name__ == '__main__':
    work = Path(sys.argv[1])
    compose()
    first = reslice(LAYOUT,work/'primary')
    reslice(first,work/'reopened')
