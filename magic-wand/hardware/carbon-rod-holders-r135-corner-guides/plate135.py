"""A single face-down paddle with a removable seating pad. Offline only."""
from copy import deepcopy
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
import numpy as np
from design135 import OUT,H,RISE,LABEL,AUTHOR,CHANGES,read,sha,r108,rounded
from design125 import box
from kit111 import pair,unpack,write,save_frame,reslice,PROFILE
from plate129 import export
from audit108 import checks
sys.path.insert(0,str(H.parents[1]/'.agents/skills/magic-wand-print-design/scripts'))
from development_mark import variant

SOURCE=H/'carbon-rod-holders-r121-strong-end/exports/plate/layout.3mf'
PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R135-Corner-Guides-A1-mini-PETG-print-only.3mf'
NAME='Touch_Paddle'
PAD='Remove after printing - touch board seat pad'
FIXTURES={NAME:[PAD]}
CREDIT=AUTHOR+' '+LABEL.split()[0]
CENTRE=(0.,-12.5,.8)
PITCH=.65


def foot(body, *, credit=None):
    """Support the seat between the four guides. The marked pull tab peels away. — GPT-6.3 Astra"""
    top=RISE-.2
    face=body.slice(RISE+.06).offset(.52,circular_segments=32)
    # Open the guide pockets to the outside. A closed offset leaves tiny
    # PETG slivers outside the guides that detach as the pad peels away.
    side=rounded(10.66,18.90,15.,22.02,.18)
    corner=rounded(9.45,26.21,15.,28.40,.18)
    edge=side+corner
    keepout=edge+edge.mirror((1,0))
    pad=(face-keepout).extrude(top)
    tab=rounded(-15.5,-15.3,15.5,-9.7,.8).extrude(CENTRE[2])
    pad+=tab
    for x in [-5.,5.]:
        pad+=box((x-1.,-10.,0.),(x+1.,-5.,top))
    print('Pad',pad.volume(),[(p.volume(),p.bounding_box()) for p in pad.decompose()],flush=True)
    assert len(pad.decompose())==1 and pad.min_gap(body,.5)>.18
    args=dict(label=CREDIT if credit is None else credit,center=CENTRE,backing_mm=.4,pitch=PITCH,depth=.4)
    assert variant(pad,build='manufacturer',**args) is pad
    return variant(pad,build='development',**args)


def compose():
    PLATE.mkdir(exist_ok=True)
    data,mesh,cfg,bands=unpack(SOURCE)
    frame=read(SOURCE.with_suffix('.frame.json'))
    assert frame['layout_sha256']==sha(SOURCE)
    frame['parent_layout_sha256']=sha(SOURCE)
    frame['development']={'part':NAME,'credit':CREDIT,'on':PAD}
    row=frame['parts'][NAME]
    src=CHANGES['cap']
    row.update(source='../'+src.name,source_sha256=sha(src))
    mat=np.array(row['assembly_to_machine'])
    mat[2,3]=r108.load(src).bounding_box()[5]
    row['assembly_to_machine']=mat.tolist()
    item,=mesh.find('{*}build')
    place=np.eye(4)
    place[:3]=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
    body=r108.load(src).transform((np.linalg.inv(place)@mat)[:3])
    pad=foot(body)
    # Preserve the contact profile and support enforcer at their original
    # distance from the paddle, now lifted by the guide height.
    for band in bands.findall('object/range'):
        for key in ('min_z','max_z'):
            band.set(key,str(round(float(band.get(key))+RISE,4)))
    objects=mesh.find('{*}resources')
    obj,=cfg.findall('object')
    shell=objects.find("{*}object[@id='1201']")
    pad_mesh=deepcopy(shell)
    pad_mesh.set('name',PAD)
    pad_mesh.set('id','1350')
    objects.insert(1,pad_mesh)
    ET.SubElement(objects.find("{*}object[@id='1203']/{*}components"),
                  shell.tag.split('}')[0]+'}component',objectid='1350')
    pair.put(ET.SubElement(obj,'part',id='1350',subtype='normal_part'),'name',PAD)
    export(objects,obj,body,'1201')
    export(objects,obj,pad,'1350')
    for v in objects.findall("{*}object[@id='1202']/{*}mesh/{*}vertices/{*}vertex"):
        v.set('z',str(float(v.get('z'))+RISE))
    pair.put(cfg.find('plate'),'plater_name',LABEL)
    pair.put(obj,'brim_width','3')
    profile=json.loads(data[PROFILE])
    profile['prime_tower_brim_width']='2'
    changes=set(profile['different_settings_to_system'][0].split(';'))
    profile['different_settings_to_system'][0]=';'.join(sorted(changes|{'prime_tower_brim_width'}))
    data[PROFILE]=json.dumps(profile,indent=2).encode()
    write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(LAYOUT,frame)
    checks.NAMES=[NAME]
    checks.check_layout(LAYOUT,FIXTURES)
    return LAYOUT


if __name__=='__main__':
    work=Path(sys.argv[1])
    reslice(reslice(compose(),work/'primary'),work/'reopened')
