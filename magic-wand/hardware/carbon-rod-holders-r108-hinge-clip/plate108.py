"""One set of the small 'slotty things'. Source every mate from its actual kit."""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile
import os
from copy import deepcopy
import json
import sys

BASE = Path(__file__).resolve().parent
OUT = BASE / 'exports'
PLATE = OUT / 'plate'
H = BASE.parent
PRIOR = H / 'carbon-rod-holders-r107-wire-keeper/exports'
KIT = H / 'carbon-rod-holders-r105-touch-clearance/exports/print/layout.3mf'
CLIP = OUT / 'Pin_Clip-assembly.stl'
CLIPS = ('Pin_Clip', 'Pin_Clip_Spare','Pin_Clip_3')
KEEPER = 'XIAO_Near_Keeper'
NAMES = ['Lift_Stop_Bar','Hinge_Pin','DFR_Post_Bar','DFR_Clip_Left','DFR_Clip_Right',
         KEEPER,'OP1_Rounded_End_Post','OP1_Connector_End_Post']
LAYERS = 'Metadata/layer_config_ranges.xml'
MODEL, OPTIONS, PROFILE = '3D/3dmodel.model','Metadata/model_settings.config','Metadata/project_settings.config'
sys.path.extend(str(d) for d in sorted(H.glob('carbon-rod-holders-r*')))


PINS = ['Hinge_Pin_2','Hinge_Pin_3']
NAMES = NAMES + PINS
LABEL = 'R108-Hinge-Pins-and-Spares-A1-mini-PETG-print-only.3mf'


def build_plate(target, names, title, replacements, donor, copies):
    """Reuse the tested print frames and process of each unchanged part."""
    import numpy as np
    from plate107 import read, save, digest, embed
    from native_layout53 import value, resource, load_solid, backed_panel
    from inventory100 import metaval
    target.mkdir(parents=True, exist_ok=True)
    with ZipFile(KIT) as kit:
        data = {p:kit.read(p) for p in kit.namelist()}
    xml, opts, ranges = [ET.fromstring(data[p]) for p in (MODEL,OPTIONS,LAYERS)]
    ns = xml.tag.split('}')[0]+'}'
    ET.register_namespace('',ns[1:-1])
    build, resources = [xml.find(ns+k) for k in ('build','resources')]
    plate = opts.find('plate')
    value(plate,'plater_name',title)
    # Retain the existing tip supports, detachable pads and independent post brims.
    removed = set()
    order = {}
    frames = {}
    manifest = read(PRIOR/'manifest107.json')
    keeper = PRIOR/manifest['files']['print_pose']
    for i, obj in enumerate(opts.findall('object'), 1):
        ident, name = obj.get('id'), metaval(obj,'name')
        if name not in names:
            removed.update([ident,*(p.get('id') for p in obj.findall('part'))])
            opts.remove(obj)
            continue
        order[i] = name
        if name not in (*CLIPS, KEEPER) and name not in replacements:
            continue
        item = build.find(f"{ns}item[@objectid='{ident}']")
        move = np.eye(4)
        move[:3] = np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
        source = replacements.get(name, CLIP if name in CLIPS else keeper)
        shape = load_solid(source)
        assert len([p for p in shape.decompose() if abs(p.volume())>1e-5]) == 1
        if name in CLIPS:
            # Lay the fork on its broad face. Snap loads stay in the XY roads.
            # One peel joint on the outside of the crown, away from the jaws.
            pose = np.eye(4)
            pose[:3,:3] = np.eye(3)[[1,2,0]]
            pose[2,3] = -shape.bounding_box()[0]
            body = shape.transform(pose[:3])
            panel = read(H/'carbon-rod-holders-r82-click-retainer/exports/layout.frame.json')['parts']['Pin_Clip']['adhesion_panel']
            body = backed_panel(body,panel)
            ref = source
        elif name in replacements:
            pose = np.eye(4)
            if name == 'Touch_Paddle':
                pose[0,0] = pose[2,2] = -1
            pose[2,3] = -shape.transform(pose[:3]).bounding_box()[2]
            body = shape.transform(pose[:3])
            ref = source
        else:
            body = shape
            pose = np.linalg.inv(np.array(manifest['frames']['print_to_assembly']))
            ref = PRIOR/manifest['files']['assembly']
        assert abs(body.bounding_box()[2]) < .001
        part, = obj.findall("part[@subtype='normal_part']")
        mesh_id = part.get('id')
        resources.remove(resources.find(f"{ns}object[@id='{mesh_id}']"))
        resource(resources,lambda tag: ns+tag,mesh_id,name,body)
        resources.insert(0,resources[-1])
        del resources[-1]
        frames[name] = dict(source=os.path.relpath(ref,target),source_sha256=digest(ref),
                            assembly_to_machine=(move@pose).tolist())
    # A few hinges now. Duplicate the entire pocket and peel base, with a
    # distinct object ID for each pin so a single failure can be identified.
    original=next(obj for obj in opts.findall('object') if metaval(obj,'name')==donor)
    original_id,mesh_id=original.get('id'),original.find('part').get('id')
    for i,(name,dx,dy) in enumerate(copies,1):
        key = str(920+i*2)
        child = str(int(key)-1)
        def clone(root,query):
            el = deepcopy(root.find(query))
            root.append(el)
            return el
        mesh = clone(resources,ns+f"object[@id='{mesh_id}']")
        mesh.set('id',child)
        mesh.set('name',name)
        parent = clone(resources,ns+f"object[@id='{original_id}']")
        parent.set('id',key)
        parent.set('name',name)
        parent.find(ns+'components')[0].set('objectid',child)
        obj=deepcopy(original)
        opts.insert(list(opts).index(plate),obj)
        obj.set('id',key)
        value(obj,'name',name)
        part=obj.find('part')
        part.set('id',child)
        value(part,'name',name)
        inst=deepcopy(next(x for x in plate.findall("model_instance") if metaval(x,'object_id')==original_id))
        for field in ('object_id','identify_id'):
            value(inst,field,key)
        plate.append(inst)
        item=clone(build,ns+f"item[@objectid='{original_id}']")
        item.set('objectid',key)
        trans=item.get('transform').split()
        trans[9]=str(float(trans[9])+dx)
        trans[10]=str(float(trans[10])+dy)
        if donor in frames:
            frames[name]=deepcopy(frames[donor])
            frames[name]['assembly_to_machine'][0][3]+=dx
            frames[name]['assembly_to_machine'][1][3]+=dy
        item.set('transform',' '.join(trans))
    assert list(order.values())+[n for n,*_ in copies] == names
    for root,key in [(build,'objectid'),(resources,'id'),(opts.find('assemble'),'object_id')]:
        if root is not None:
            for elem in list(root):
                if elem.get(key) in removed:
                    root.remove(elem)
    for inst in plate.findall('model_instance'):
        if metaval(inst,'object_id') in removed:
            plate.remove(inst)
    # Studio uses one-based object order, not mesh IDs, for local speeds.
    for layer in list(ranges):
        ordinal = int(layer.get('id'))
        if ordinal not in order:
            ranges.remove(layer)
        else:
            layer.set('id',str(1+names.index(order[ordinal])))
    if donor in CLIPS:
        for name,*_ in copies:
            new=deepcopy(next(layer for layer in ranges if int(layer.get('id'))==1+names.index(donor)))
            new.set('id',str(1+names.index(name)))
            ranges.append(new)
    assert [names[int(layer.get('id'))-1] for layer in ranges]==[name for name in names if name in (*CLIPS,KEEPER)]
    profile = json.loads(data[PROFILE])
    if any(clip in names for clip in CLIPS):
        # Fixed line widths leave small channels across the clip bridge on
        # layers 1-5. Measure the actual variable-width fill in sections108.
        profile['wall_generator']='arachne'
    profile['prime_tower_brim_width'] = '6'  # R100 short spares tower
    data[PROFILE] = json.dumps(profile,indent=2).encode()
    for path,root in ((MODEL,xml),(OPTIONS,opts),(LAYERS,ranges)):
        data[path]=ET.tostring(root,encoding='utf-8',xml_declaration=True)
    target = target/'layout.3mf'
    with ZipFile(target,'w',ZIP_DEFLATED) as out:
        for path,content in data.items():
            out.writestr(path,content)
    save(target.with_suffix('.frame.json'),dict(parts=frames,kit_sha256=digest(KIT),names=names))
    embed(target)


if __name__ == '__main__':
    build_plate(PLATE,NAMES,'R108 three hinge pins and spares',{},'Hinge_Pin',
                [(name,0,19.*i) for i,name in enumerate(PINS,1)])
