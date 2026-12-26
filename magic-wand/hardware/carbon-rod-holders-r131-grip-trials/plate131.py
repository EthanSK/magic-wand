"""Build one plate of alternative lower grips, each in its own breakaway ring."""
from copy import deepcopy
from pathlib import Path
import sys

import numpy as np

from design121 import sha, read, r108, r110
from kit111 import unpack, write, save_frame, reslice, pair, metaval
from plate111 import from_solid
from plate130 import LAYOUT as SOURCE, checks
import design131 as trial

PLATE = trial.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R131-Grip-Trials-A1-mini-PETG-print-only.3mf'


def compose(*, model=trial, dest=PLATE, profile=None, prepare=None, locations=None, first_id=1310):
    # The QA fixture can use new sleeves without editing a prior release.
    dest.mkdir(exist_ok=True, parents=True)
    layout=dest/'layout.3mf'
    fit = read(model.OUT / 'fit.json')
    assert fit['guide'] == sha(model.NEW)
    assert sha(SOURCE) == read(SOURCE.with_suffix('.frame.json'))['layout_sha256']
    data, mesh, settings, bands = unpack(SOURCE)
    if profile is not None:
        from kit111 import PROFILE
        data[PROFILE]=profile
    plate = settings.find('plate')
    resources = mesh.find('{*}resources')
    build = mesh.find('{*}build')
    original = settings.find('object')
    assert metaval(original, 'name') == 'Lower_Grip'
    item = build.find("{*}item[@objectid='%s']" % original.get('id'))
    instance = next(i for i in plate.findall('model_instance') if metaval(i, 'object_id') == original.get('id'))
    root = resources.find("{*}object[@id='%s']" % original.get('id'))
    skin = resources.find("{*}object[@id='%s']" % original.find('part').get('id'))
    # Only the old cap needed variable layers. With no cap the net gets a
    # regular 0.2 mm pitch, including its one-layer peel ring.
    for node, tag in [(settings,'object'), (plate,'model_instance'), (resources,'{*}object'),
                      (build,'{*}item'), (settings.find('assemble'),'assemble_item'), (bands,'object')]:
        for child in node.findall(tag):
            node.remove(child)
    pair.put(plate, 'plater_name', model.LABEL + ' with braced feet')
    # Keep an explicit pitch so both native projects retain the range file.
    from xml.etree import ElementTree as ET
    names = list(fit['grips'])
    assert 5 <= len(names) <= 6
    frame = dict(names=names, parts={})
    occupied = []
    for i, (name, spec) in enumerate(fit['grips'].items()):
        assembly = model.OUT / spec['file']
        assert sha(assembly) == spec['sha256']
        transform = np.array(spec['upright'])
        body = r108.load(assembly).transform(transform[:3])
        # Float32 assembly Y can land a few millionths above the build
        # plane after conversion back to print Z. Snap both ends exactly.
        def snap_ends(v):
            x,y,z=v
            return (x,y,0. if abs(z)<.00002 else spec['length_mm'] if abs(z-spec['length_mm'])<.00002 else z)
        body=body.warp(snap_ends)
        upright = r110.on_grid(prepare(name,body) if prepare else body + model.foot(name))
        print(name,[(p.num_tri(),p.volume()) for p in upright.decompose()],flush=True)
        r110.tight(name, upright)
        assert len(upright.decompose()) == 1
        assert abs(upright.bounding_box()[2]) < .001
        # Leave the front left square to the timelapse tower. The rests point
        # right so they brace the sleeves without shading neighbours on X.
        x, y = locations[i] if locations else ((24., 79., 134.)[i % 3], (99., 144.)[i // 3])
        low, high = np.array(upright.bounding_box()).reshape(2,3)[:,:2] + [x,y]
        assert min(low)>3 and max(high)<177 and low[1]>77, (name,low,high)
        for a, b in occupied:
            assert max(np.maximum(a-high,low-b)) > 4., (name,low,high)
        occupied.append((low,high))
        solid_id, root_id = str(first_id+2*i), str(first_id+1+2*i)
        obj, pos, inst = map(deepcopy, (original,item,instance))
        obj.set('id',root_id)
        pair.put(obj,'name',name)
        part, = obj.findall('part')
        part.set('id',solid_id)
        pair.put(part,'name',name)
        if (stat:=part.find('mesh_stat')) is not None:
            stat.set('face_count',str(upright.num_tri()))
        settings.insert(i,obj)
        ranges=ET.SubElement(bands,"object",id=str(i+1))
        pitch=ET.SubElement(ranges,"range",min_z="0.8",max_z="1.2")
        ET.SubElement(pitch,"option",opt_key="layer_height").text="0.2"
        node, group = deepcopy(skin), deepcopy(root)
        node.set('id',solid_id)
        group.set('id',root_id)
        group.find('{*}components/{*}component').set('objectid',solid_id)
        for entry in (node,group):
            if entry.get('name'):
                entry.set('name',name)
        from_solid(node,upright,mesh.tag.split('}')[0]+'}')
        resources.extend((node,group))
        pos.set('objectid',root_id)
        placement = np.eye(4)
        placement[:2,3] = [x,y]
        pos.set('transform',' '.join(map(str,placement[:3].T.flatten())))
        build.append(pos)
        for key in ('object_id','identify_id'):
            pair.put(inst,key,root_id)
        plate.append(inst)
        frame['parts'][name] = dict(assembly_to_machine=(placement@transform).tolist(),
                                    source=spec['file'] if prepare else '../'+spec['file'],source_sha256=spec['sha256'])
    write(dest,data,mesh,settings,bands,frame)
    save_frame(layout,frame)
    checks.NAMES=names
    checks.check_layout(layout)
    return layout


if __name__=='__main__':
    folder = Path(sys.argv[1])
    compose()
    primary = reslice(LAYOUT,folder/'primary')
    reslice(primary,folder/'reopened')
