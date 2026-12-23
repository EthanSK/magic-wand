"""Offline A1 mini PETG layout. Retain the actual donor fixtures and per-layer profiles."""
from copy import deepcopy
from pathlib import Path
import os
import sys
import numpy as np
from xml.etree import ElementTree as ET
from guide129 import PARTS,OUT,LABEL
from design129 import FILES,PRIOR,r108,box
from design125 import H,read,sha
from plate126 import SOURCE,add_modifiers
from plate111 import from_solid
from kit111 import pair,metaval,unpack,write,save_frame,reslice

PLATE = OUT/'plate'
NAMES = list(PARTS)
KIT = 'R129-Long-Hinge-Two-Keys-A1-mini-PETG-print-only.3mf'


def compose():
    PLATE.mkdir(exist_ok=True)
    data,mesh,cfg,bands = unpack(SOURCE)
    frame = frame_for(SOURCE)
    plate = cfg.find('plate')
    pair.put(plate,'plater_name',LABEL)
    objects = mesh.find('{*}resources')
    build = mesh.find('{*}build')
    owner = cfg.find('object')
    parent = objects.find("{*}object[@id='2']")
    # The new rear face replaces the old four-key feet and rail supports.
    # Keep the carrier's native speed ranges and the original socket settings.
    for part in list(owner.findall('part')):
        key = part.get('id')
        if key=='1':
            continue
        owner.remove(part)
        objects.remove(objects.find("{*}object[@id='%s']"%key))
        components = parent.find('{*}components')
        components.remove(components.find("{*}component[@objectid='%s']"%key))
    for k,v in dict(brim_width='10',brim_object_gap='0',brim_type='outer_only',
                    wall_generator='arachne',enable_support='1',support_type='normal(manual)').items():
        pair.put(owner,k,v)
    # Key_Carrier denotes the old four-key assembly with separate support
    # solids. The long two-key carrier uses a connected brim and open props.
    pair.put(owner,'name',NAMES[0])
    pair.put(owner.find("part[@id='1']"),'name',NAMES[0])
    frame['parts'] = {NAMES[0]:frame['parts'].pop('Key_Carrier'),**frame['parts']}
    entry = frame['parts'][NAMES[0]]
    matrix = np.array(entry['assembly_to_machine'])
    shape = r108.load(OUT/FILES['carrier'])
    level = shape.bounding_box()[4]
    assert abs(level-matrix[2,3])<.002
    export(objects,owner,shape.transform(np.c_[matrix[:3,:3],[0.,0.,level]]),'1')
    entry.update(source='../'+FILES['carrier'],source_sha256=sha(OUT/FILES['carrier']))
    supports(level,objects,parent,owner)
    # Each donor has the same object ids in the parent R118 layout. Bring
    # along the bar and cap ties and the paddle's contact support, intact.
    transplant(H/'carbon-rod-holders-r123-touch-fit/exports/plate/layout.3mf',
               {'Touch_Paddle':(119.,23.65)},mesh,cfg,bands,frame)
    transplant(PRIOR.parent/'plate/layout.3mf',
               {'DFR_Post_Bar':(75.,139.61),'DFR_Clip_Left':(158.,129.),
                'DFR_Clip_Right':(145.,151.)},mesh,cfg,bands,frame)
    # The back of the battery adds depth to the bed footprint. Move
    # the front row down the plate to keep the brims individually peelable.
    for name,axis,delta in [('Pin_Clip_Spare',0,82.),('Lift_Stop_Bar',1,-5.)]:
        key = cfg.findall('object')[NAMES.index(name)].get('id')
        item = build.find("{*}item[@objectid='%s']"%key)
        xyz = np.fromstring(item.get('transform'),sep=' ')
        xyz[9+axis] += delta
        item.set('transform',' '.join(map(str,xyz)))
        frame['parts'][name]['assembly_to_machine'][axis][3] += delta
    stop(objects,cfg,build,bands,frame)
    assert [metaval(q,'name') for q in cfg.findall('object')]==NAMES==list(frame['parts'])
    assert len(build)==len(bands)==len(NAMES)
    frame['names'] = NAMES
    path = write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(path,frame)
    return path


def frame_for(path):
    frame = read(path.with_suffix('.frame.json'))
    assert sha(path)==frame['layout_sha256']
    for v in frame['parts'].values():
        origin = (path.parent/v['source']).resolve()
        assert sha(origin)==v['source_sha256']
        v['source'] = os.path.relpath(origin,PLATE)
    return frame


def supports(top,objects,parent,obj):
    # Open outside edges only. The rod, pouch, slide, bearing and both
    # key openings must be clear in the toolpaths, including the reopen.
    pads = {'Left return':box((-24,-2.45,top-21.),(-7.,2.1,top-10.)),
            'Right return':box((12.,-1.0,top-20.),(26.,5.9,top-10.)),
            'Left shoulder':box((-31.,8.10,top-18.1),(-15.7,11.1,top-9.1)),
            'Right shoulder':box((17.5,8.10,top-18.1),(31.,11.1,top-9.1))}
    add_modifiers(objects,parent,obj,pads,2000,'support_enforcer')


def transplant(source,locations,mesh,cfg,bands,frame):
    _,donor,options,ranges = unpack(source)
    parts = frame_for(source)['parts']
    targets = mesh.find('{*}resources')
    for i,obj in enumerate(options.findall('object')):
        name = metaval(obj,'name')
        if name not in locations:
            continue
        key = obj.get('id')
        current = cfg.find("object[@id='%s']"%key)
        assert metaval(current,'name')==name
        index = list(cfg).index(current)
        cfg[index] = obj
        for child in [key,*(p.get('id') for p in obj.findall('part'))]:
            path = "{*}object[@id='%s']"%child
            targets[list(targets).index(targets.find(path))] = donor.find('{*}resources/'+path)
        band = deepcopy(ranges.find("object[@id='%d']"%(i+1)))
        band.set('id',str(index+1))
        bands[list(bands).index(bands.find("object[@id='%d']"%(index+1)))] = band
        path = "{*}build/{*}item[@objectid='%s']"%key
        xyz = np.fromstring(donor.find(path).get('transform'),sep=' ').reshape(4,3)
        fitted = np.array(parts[name]['assembly_to_machine'])
        fitted[:2,3] += np.array(locations[name])-xyz[3,:2]
        xyz[3,:2] = locations[name]
        mesh.find(path).set('transform',' '.join(map(str,xyz.flatten())))
        frame['parts'][name] = dict(parts[name],assembly_to_machine=fitted.tolist())


def export(objects,obj,shape,key):
    node = objects.find("{*}object[@id='%s']"%key)
    from_solid(node,shape,node.tag.split('}')[0]+'}')
    stat = obj.find("part[@id='%s']/mesh_stat"%key)
    if stat is not None:
        stat.set('face_count',str(shape.num_tri()))


def stop(objects,cfg,build,bands,frame):
    # One more loose fitting, printed on its broad head.
    name = 'Cell_Stop'
    template = cfg.find("object[@id='1207']")
    obj = deepcopy(template)
    obj.set('id','2101')
    pair.put(obj,'name',name)
    pair.put(obj,'brim_width','4')
    part = obj.find('part')
    pair.put(part,'name',name)
    part.set('id','2100')
    for old,key in [('1206','2100'),('1207','2101')]:
        node = deepcopy(objects.find("{*}object[@id='%s']"%old))
        node.set('id',key)
        if key=='2101':
            node.find('{*}components/{*}component').set('objectid','2100')
        objects.append(node)
    shape = r108.load(OUT/FILES['gate'])
    matrix = np.eye(4)
    matrix[:3,3] = [137.,14.,-shape.bounding_box()[2]]
    export(objects,obj,shape.translate((0,0,matrix[2,3])),'2100')
    item = deepcopy(build.find("{*}item[@objectid='1207']"))
    item.set('objectid','2101')
    item.set('transform','1 0 0 0 1 0 0 0 1 137 14 0')
    cfg.insert(len(build),obj)
    build.append(item)
    instance = ET.SubElement(cfg.find('plate'),'model_instance')
    for field,value in [('object_id','2101'),('instance_id','0'),('identify_id','2101')]:
        ET.SubElement(instance,'metadata',key=field,value=value)
    band = deepcopy(bands.find("object[@id='4']"))
    band.set('id',str(len(build)))
    bands.append(band)
    frame['parts'][name] = dict(assembly_to_machine=matrix.tolist(),source='../'+FILES['gate'],
                                source_sha256=sha(OUT/FILES['gate']))


if __name__=='__main__':
    work = Path(sys.argv[1])
    primary = reslice(compose(),work/'primary')
    reslice(primary,work/'reopened')
