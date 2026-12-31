"""One XIAO set with the fitted and spare pair of lock plugs. No printer controls."""
from design147 import H, GUIDE, OUT, PART, LABEL, read, sha, load, SLIDE, sys, h, LIFT, CREDIT
import os
import numpy as np
from pathlib import Path

sys.path.insert(0,str(H/'carbon-rod-holders/print-kits'))
from peg_tabs import FIXTURES as OLD_FIXTURES, checks, unpack, write, metaval, pair, save_frame, key_kit, pose, reslice
from plate139 import export
from design141 import r110
from plate137 import variant, rounded

PLATE = OUT/'plate'
SOURCE = H/'carbon-rod-holders/print-kits/exports/xiao/layout.3mf'
LAYOUT = PLATE/'layout.3mf'
HOLDER = 'XIAO_Rod_Holder'
CLIP = 'XIAO_Near_Keeper'
PULL = 'REMOVE AFTER PRINT - XIAO keeper peel tab'
FIXTURES = {**OLD_FIXTURES, CLIP:[PULL]}


def compose():
    PLATE.mkdir(exist_ok=True)
    frame=read(SOURCE.with_suffix('.frame.json'))
    assert frame['layout_sha256']==sha(SOURCE)
    names=key_kit.plan(GUIDE,scope='xiao')
    assert names==frame['names'] and names[0]==HOLDER
    data,mesh,cfg,bands=unpack(SOURCE)
    resources=mesh.find('{*}resources')
    pair.put(cfg.find('plate'),'plater_name',LABEL)
    for name,item in frame['parts'].items():
        real=(SOURCE.parent/item['source']).resolve(strict=True)
        assert sha(real)==item['source_sha256']
        if name in (HOLDER,CLIP):
            real=PART if name==HOLDER else SLIDE
            item.pop('print_sha256',None)
            item.update(source_sha256=sha(real),donor_layout_sha256=sha(SOURCE))
        item['source']=os.path.relpath(real,PLATE)
    frame.update(guide=sha(GUIDE),parent_layout_sha256=sha(SOURCE))
    obj=cfg.find('object')
    entry=mesh.find('{*}build')[0]
    assert metaval(obj,'name')==HOLDER and obj.get('id')==entry.get('objectid')
    mat=np.linalg.inv(pose(entry))@frame['parts'][HOLDER]['assembly_to_machine']
    raw=load(PART).transform(mat[:3])
    body=r110.on_grid(r110.on_grid(raw))
    assert abs(body.volume()-raw.volume())<.003 and abs(body.bounding_box()[2])<.001
    r110.tight(HOLDER,body)
    export(resources,obj,body,obj.find('part').get('id'))
    obj=cfg.findall('object')[1]
    entry=mesh.find('{*}build')[1]
    assert metaval(obj,'name')==CLIP and obj.get('id')==entry.get('objectid')
    mat=np.linalg.inv(pose(entry))@frame['parts'][CLIP]['assembly_to_machine']
    clip=load(SLIDE).transform(mat[:3])
    shape=r110.on_grid(r110.on_grid(clip))
    assert abs(shape.volume()-clip.volume())<.003 and abs(shape.bounding_box()[2])<.001
    r110.tight(CLIP,shape)
    export(resources,obj,shape,obj.find('part').get('id'))
    mark=removable(resources,obj,mat)
    frame['development']=dict(credit=CREDIT,on=PULL,identifies=[HOLDER,CLIP],
                              center=mark.tolist(),pitch=.68,depth=.4)
    checks.NAMES=names
    project=write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(project,frame)
    checks.check_layout(project,FIXTURES)
    return project


def removable(resources,obj,mat):
    from copy import deepcopy
    from xml.etree import ElementTree as ET
    # Lower wire lip is inverted. Give it a removable flat bed with one
    # empty layer, projecting out toward the USB side for a clear pull.
    foot=h.box(-4.84,-1.74,-.68,4.1,12.85,15.25)
    base=foot.translate((0,0,-LIFT)).transform(mat[:3])
    c=mat@np.array([0.,6.50,15.25-LIFT,1.])
    pad=rounded(-9.7,-2.72,9.7,2.72,.72).extrude(.8).translate((c[0],c[1],0.))
    args=dict(center=(c[0],c[1],.8),label=CREDIT,backing_mm=.4,pitch=.68,depth=.4)
    assert variant(pad,build='manufacturer',**args) is pad
    base=base+variant(pad,build='development',**args)
    assert len(base.decompose())==1
    root=resources.find("{*}object[@id='%s']"%obj.get('id'))
    key='1471'
    part=ET.SubElement(obj,'part',id=key,subtype='normal_part')
    pair.put(part,'name',PULL)
    node=deepcopy(resources.find("{*}object[@id='%s']"%obj.find('part').get('id')))
    node.set('id',key)
    node.set('name',PULL)
    resources.insert(list(resources).index(root),node)
    export(resources,obj,base,key)
    group=root.find('{*}components')
    ET.SubElement(group,group[0].tag,objectid=key)
    return c[:2]


if __name__=='__main__':
    work=Path(sys.argv[1])
    reslice(reslice(compose(),work/'primary'),work/'reopened')
