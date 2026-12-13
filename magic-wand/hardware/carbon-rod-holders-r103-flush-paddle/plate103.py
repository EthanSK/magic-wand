"""R103: native two-object project. No printer commands. Run under the geometry lease."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
import trimesh

HERE=Path(__file__).resolve().parent
H=HERE.parent
BASE=H/'carbon-rod-holders-r100-raised-touch-hinge'
sys.path.insert(0,str(BASE/'print-prep'))
from inventory100 import inventory,native_plate,metaval
OUT=HERE/'exports'
MODEL='3D/3dmodel.model'
PROFILE='Metadata/project_settings.config'
OPTIONS='Metadata/model_settings.config'
LAYERS='Metadata/layer_config_ranges.xml'
NAMES=('Touch_Paddle','Lift_Stop_Bar')
TITLE='R103 flush touch paddle and lift stop'
SLICE=next(H.glob('*-r45-*/slice45.py'))
PROJECT='R103-Flush-Paddle-and-Stop'
PRINT=OUT/'print'
# Y rotation preserves winding. Nothing on the hinge is a print-bed anchor.
POSES={'Touch_Paddle':[[-1,0,0,107],[0,1,0,53],[0,0,-1,20.97]],
       'Lift_Stop_Bar':[[1,0,0,106],[0,1,0,94],[0,0,1,-11.30]]}


def put(owner,key,value):
    m=owner.find(f"metadata[@key='{key}']")
    if m is None:
        m=ET.Element('metadata',key=key)
        owner.insert(len(owner.findall('metadata')),m)
    m.set('value',str(value))


def replace(mesh,body,ns):
    mesh.clear()
    v=ET.SubElement(mesh,ns+'vertices')
    t=ET.SubElement(mesh,ns+'triangles')
    for x,y,z in body.vertices:
        ET.SubElement(v,ns+'vertex',x=f'{x:.9g}',y=f'{y:.9g}',z=f'{z:.9g}')
    for a,b,c in body.faces:
        ET.SubElement(t,ns+'triangle',v1=str(a),v2=str(b),v3=str(c))


def layout(path):
    src=next((BASE/'exports/print-accessories').glob('*-editable.3mf'))
    with ZipFile(src) as z:
        files={k:z.read(k) for k in z.namelist()}
    m,c,l=[ET.fromstring(files[k]) for k in (MODEL,OPTIONS,LAYERS)]
    s=json.loads(files[PROFILE])
    ns=m.tag.partition('}')[0]+'}'
    ET.register_namespace('',ns[1:-1])
    resources=m.find(ns+'resources')
    build=m.find(ns+'build')
    plate=c.find('plate')
    owners={metaval(o,'name'):o for o in c.findall('object')}
    wanted=[owners[k].get('id') for k in NAMES]
    assert [i.get('objectid') for i in build][:2]==wanted
    keep=set(wanted+[owners[k].find('part').get('id') for k in NAMES])
    for group,nodes,attr in [(resources,list(resources),'id'),(build,list(build),'objectid'),(c,c.findall('object'),'id')]:
        for o in nodes:
            if o.get(attr) not in keep: group.remove(o)
    for it in plate.findall('model_instance'):
        if metaval(it,'object_id') not in wanted: plate.remove(it)
    put(plate,'plater_name',TITLE)
    # Use a continuous 0.20 mm layer height so the sill bridges can be
    # inspected in the deposited layer sequence. No legacy component modifiers.
    del files[LAYERS]
    for i,name in enumerate(NAMES):
        owner=owners[name]
        part=owner.find('part')
        obj=resources.find(f"{ns}object[@id='{part.get('id')}']")
        tf=np.array(POSES[name],float)
        # STL duplicates the three vertices of every facet. A 3MF mesh needs
        # shared indices at the seams or a slice can silently drop whole walls.
        body=trimesh.load_mesh(OUT/'models'/(name+'-assembly.stl'),process=True)
        assert body.is_volume and body.is_watertight
        original_volume=body.volume
        body.vertices=body.vertices@tf[:,:3].T+[0,0,tf[2,3]]
        assert abs(body.bounds[0][2])<.001
        body.vertices[np.abs(body.vertices[:,2])<1e-5,2]=0
        assert body.is_volume and abs(body.volume-original_volume)<.001
        replace(obj.find(ns+'mesh'),body,ns)
        build[i].set('transform',f'1 0 0 0 1 0 0 0 1 {tf[0,3]} {tf[1,3]} 0')
        for k,v in dict(wall_loops=5,brim_type='outer_only',brim_width=4 if i==0 else 3,
                        brim_object_gap=0,outer_wall_speed=22,inner_wall_speed=30,
                        bridge_speed=15).items(): put(owner,k,v)
    # The raised lip is face down. Enforce support only under the original
    # flat seat, far below the windows, post holes and slider. No material
    # in the pin bore. Remove the support from the exposed flat side.
    touch=owners[NAMES[0]]
    support=trimesh.creation.box(extents=[22,53,0.66])
    support.apply_translation([0,17.5,1.72])
    mask=ET.Element(ns+'object',id='701',type='model',name='Seat support')
    replace(ET.SubElement(mask,ns+'mesh'),support,ns)
    resources.insert(0,mask)
    compound=resources.find(f"{ns}object[@id='{wanted[0]}']")
    ET.SubElement(compound.find(ns+'components'),ns+'component',objectid='701')
    put(ET.SubElement(touch,'part',id='701',subtype='support_enforcer'),'name','Seat support')
    for k,v in dict(enable_support='1',support_type='normal(manual)',support_style='snug',
                    support_on_build_plate_only='1',support_top_z_distance='0.2',
                    support_object_xy_distance='0.4', support_interface_spacing='0.32',
                    support_interface_top_layers='3',support_base_pattern_spacing='1.6',
                    raft_first_layer_expansion='0').items():
        put(touch,k,v)
        s[k]=v
    s['prime_tower_brim_width']='6'
    s['filament_colour']=['#AF7933']
    inventory(m,c,s,NAMES)
    for k,root in [(MODEL,m),(OPTIONS,c)]:
        files[k]=ET.tostring(root,encoding='utf-8',xml_declaration=True)
    files[PROFILE]=json.dumps(s,indent=2).encode()
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        for n,v in files.items():z.writestr(n,v)


def main():
    target=Path(os.environ['AGENT_SCRATCH_DIR'])/'plate103'
    target.mkdir()
    PRINT.mkdir(exist_ok=True)
    project=target/(PROJECT+'-editable.3mf')
    layout(project)
    for pass_name in ['primary','reopened']:
        folder=target/pass_name
        folder.mkdir()
        out=folder/(PROJECT+'-A1-mini-PETG.gcode.3mf')
        subprocess.run([sys.executable,SLICE,project,out],
                       env={**os.environ,'AGENT_SCRATCH_DIR':str(folder)},check=True)
        with ZipFile(out) as z:
            native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),NAMES)
        receipt=json.loads(out.with_suffix('.native.json').read_text())
        log=(folder/'native/slice.log').read_text()
        if receipt['plates'][0]['warning_message'] or 'got warnings:' in log:
            raise RuntimeError([line for line in log.splitlines() if 'warning' in line.lower()][-8:])
        if pass_name=='primary':
            shutil.copy2(project,PRINT/project.name)
            shutil.copy2(out,PRINT/out.name)
        else:
            from audit103 import verify
            verify(PRINT/project.name, out)
        project=out


if __name__=='__main__':
    main()
