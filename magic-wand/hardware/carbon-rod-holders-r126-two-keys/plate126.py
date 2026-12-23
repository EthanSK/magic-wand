"""Prepare an offline Grove kit from the gold A1 mini setup. Never sends a job."""
import os
import sys
from pathlib import Path
import numpy as np
from design126 import H, OUT, PRIOR, Scene, FILES, r108, sha, box, read
from kit111 import unpack, write, save_frame, reslice, metaval, pair
from plate111 import from_solid, backed_panel
from plate106 import add_modifiers

PLATE = OUT/'plate'
LAYOUT = PLATE/'layout.3mf'
SOURCE = H/'carbon-rod-holders-r118-oval-contact/exports/plate/layout.3mf'
KIT = 'R126-Two-Keys-Grove-A1-mini-PETG-print-only.3mf'
# Base on the rear face of the battery sleeve. All three small pins
# stand on their broad heads. The upper face of the shoe is the print bed.
UP = [[1,0,0],[0,0,1],[0,-1,0]]
DOWN = [[-1,0,0],[0,1,0],[0,0,-1]]
ORDER = [
    ('Two_Key_Holder','carrier',90,103,UP),
    ('Grove_Shoe','cap',102,42,DOWN),
    ('Grove_Pin_A','guide_front',36,111,DOWN),
    ('OP1_Rounded_End_Post','rounded_locator',45,149,DOWN),
    ('OP1_Connector_End_Post','connector_locator',80,149,DOWN),
    ('Cell_Stop','gate',155,130,DOWN),
    ('Grove_Pin_B','guide_front',139,63,DOWN),
    ('Grove_Pin_Spare','guide_front',152,97,DOWN),
]
NAMES = [row[0] for row in ORDER]


def compose():
    return layout(PLATE,ORDER,'R126 two keys and Grove direct click',fittings)


def layout(folder,parts,title,modifiers=None,source=None,panels=None):
    folder.mkdir(parents=True,exist_ok=True)
    assert sha(SOURCE)==read(SOURCE.with_suffix('.frame.json'))['layout_sha256']
    data,mesh,config,bands=unpack(SOURCE)
    build,resources=mesh.find('{*}build'),mesh.find('{*}resources')
    plate=config.find('plate')
    pair.put(plate,'plater_name',title)
    keep=set()
    frame=dict(names=[r[0] for r in parts],parts={})
    standard={v.get('key'):v.get('value') for v in config.find('object').findall('metadata')
              if v.get('key') not in ('name','extruder')}
    for i,obj in enumerate(config.findall('object')):
        if i>=len(parts):
            config.remove(obj)
            continue
        name,key,x,y,orientation=parts[i]
        root=obj.get('id')
        pair.put(obj,'name',name)
        item=build.find("{*}item[@objectid='%s']"%root)
        parent=resources.find("{*}object[@id='%s']"%root)
        components=parent.find('{*}components')
        part=obj.find("part[@subtype='normal_part']")
        pair.put(part,'name',name)
        for other in list(obj.findall('part')):
            if other!=part:
                obj.remove(other)
                components.remove(components.find("{*}component[@objectid='%s']"%other.get('id')))
        keep.update([root,part.get('id')])
        src=source[key] if source else (OUT/FILES[key] if key in FILES else
             PRIOR.parent/Scene(PRIOR,'pin_hinge').mod['actors'][key]['file'])
        src=src.resolve()
        orient=np.eye(4)
        orient[:3,:3]=orientation
        body=r108.load(src).transform(orient[:3])
        orient[2,3]=-body.bounding_box()[2]
        body=body.translate((0,0,orient[2,3]))
        if panels and name in panels:
            body=backed_panel(body,panels[name])
        loc=np.eye(4)
        loc[:2,3]=[x,y]
        item.set('transform',' '.join(map(str,loc[:3].T.ravel())))
        node=resources.find("{*}object[@id='%s']"%part.get('id'))
        from_solid(node,body,mesh.tag.split('}')[0]+'}')
        if part.find('mesh_stat') is not None:
            part.find('mesh_stat').set('face_count',str(body.num_tri()))
        if modifiers:
            modifiers(name,orient[2,3],resources,parent,obj)
        else:
            # For weighing only, give every model the carrier's line widths,
            # wall count and infill. Strip inherited per-slot speed overrides.
            for v in list(obj.findall('metadata')):
                if v.get('key') not in ('name','extruder'):
                    obj.remove(v)
            for k,value in standard.items():
                pair.put(obj,k,value)
            pair.put(obj,'enable_support','1')
            pair.put(obj,'support_type','normal(auto)')
            pair.put(obj,'brim_type','no_brim')
        keep.update(p.get('id') for p in obj.findall('part'))
        frame['parts'][name]=dict(source=os.path.relpath(src,folder),source_sha256=sha(src),
                                  assembly_to_machine=(loc@orient).tolist())
        if panels and name in panels:
            frame['parts'][name]['adhesion_panel']=panels[name]
    for parent,children,attr in [(resources,list(resources),'id'),(build,list(build),'objectid'),
                                  (plate,plate.findall('model_instance'),'object_id'),
                                  (config.find('assemble'),config.findall('assemble/assemble_item'),'object_id')]:
        for elem in children:
            if (metaval(elem,attr) if parent is plate else elem.get(attr)) not in keep:
                parent.remove(elem)
    for band in list(bands):
        if int(band.get('id'))>len(parts):
            bands.remove(band)
        else:
            # Flat 0.2 mm layers, keeping the slow first passes from R118.
            for height in list(band):
                if float(height.get('max_z'))>.61:
                    band.remove(height)
    assert len(build)==len(bands)==len(parts)
    project=write(folder,data,mesh,config,bands,frame)
    if modifiers:
        save_frame(project,frame)
    return project


def fittings(name,top,resources,parent,obj):
    i=NAMES.index(name)
    pair.put(obj,'brim_type','outer_only')
    pair.put(obj,'brim_object_gap','0')
    pair.put(obj,'brim_width','10' if i==0 else ('5' if i in [1,3,4] else '3'))
    pair.put(obj,'enable_support','1' if i in (0,4) else '0')
    if i==0:
        # Open from the underside. Keep the tube, the cell tunnel,
        # both socket wells and the mouse plug free of support.
        regions={'Left finger':box((-26,-2.4,top-19.5),(-7,1.5,top-10.6)),
                 'Right finger':box((12,-.8,top-21.0),(28.5,5.9,top-10.)),
                 'Left shoulder':box((-33.6,8.35,top-18.8),(-15.7,11.5,top-9.1)),
                 'Right shoulder':box((16.8,8.35,top-18.8),(32.8,11.5,top-9.1)),
                 'Front guide':box((-10.3,11.,top+3.9),(-6.1,18.2,top+6.1))}
        add_modifiers(resources,parent,obj,regions,2000,'support_enforcer')
    if i==4:
        pair.put(obj,'support_type','normal(manual)')
        add_modifiers(resources,parent,obj,{'OP1 flange':box((-7.5,3.65,6.24),(-1,10.,6.85))},2100,'support_enforcer')



if __name__=='__main__':
    compose()
    job=Path(sys.argv[1])
    primary=reslice(LAYOUT,job/'primary')
    reslice(primary,job/'reopened')
