"""One offline plate for both holders, removable rails, pin and small fittings."""
from copy import deepcopy
import os
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
import numpy as np
from design136 import (OUT,CHANGES,SADDLE,AUTHOR,LABEL,REAR,box,mf,r108,read,sha)
from kit111 import metaval,pair,unpack,write,save_frame,reslice
from plate129 import export
from plate134 import LAYOUT as SOURCE, TIES as PREVIOUS, NAMES as ACCESSORIES,CARRIER
from plate135 import LAYOUT as GUIDED, variant, NAME as PADDLE, PAD, rounded
from combined131 import FIXTURES as DONOR
from audit108 import checks

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R136-Open-Frame-and-Guided-Paddle-A1-mini-PETG-print-only.3mf'
RAILS='Battery_Rails'
NAMES=[*ACCESSORIES,PADDLE,RAILS]
FIXTURES={**DONOR,PADDLE:[PAD]}
CREDIT=AUTHOR+' '+LABEL.split()[0]
TIES=PREVIOUS[:4]+[(x,2.7,14.10,20.20) for x in (-9.85,9.85)]


def mark(pad,centre):
    args=dict(label=CREDIT,center=centre,backing_mm=.4,pitch=.65,depth=.4)
    assert variant(pad,build='manufacturer',**args) is pad
    return variant(pad,build='development',**args)


def feet(body):
    def pad(a,b):
        strip=mf.CrossSection.square((58.,b-a-6.))
        return strip.translate((-29.,a+3.)).offset(3.,circular_segments=48).extrude(.4)
    back=pad(-16.9,5.8)-mf.Manifold.cylinder(.8,5.25,5.25,64).translate((0.,0.,-.2))
    tabs=back+pad(19.4,33.4)
    for x,w,a,b in TIES:
        strip=box((x-w/2,a,0.),(x+w/2,b,.4))
        print('Tab',x,a,(body^strip).volume(),flush=True)
        assert (body^strip).volume()>.12
        tabs+=strip
    pads=sorted(tabs.decompose(),key=lambda p:p.bounding_box()[1])
    assert len(pads)==2 and all((body^p).volume()>.72 for p in pads)
    badge=rounded(-15.5,23.4,15.5,29.,.8).extrude(.8)
    pads[1]=mark(pads[1]+badge,(0.,26.2,.8))
    return pads


def pose(item):
    m=np.eye(4)
    m[:3]=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
    return m


def move(item,x,y):
    m=pose(item)
    m[:2,3]=x,y
    item.set('transform',' '.join(map(str,m[:3].T.ravel())))
    return m


def pin_with_frame(body):
    # Rebuild the original 1.05 mm open moat and two short breakaway
    # connections at the tapered ends. The waist never touches the pad.
    half=body.bounding_box()[3]
    outside=rounded(-half-5.1,34.3,half+5.1,46.3,1.3)
    inside=rounded(-half-1.05,37.75,half+1.05,42.85,1.54)
    pad=(outside-inside).extrude(.4)
    tab=box((half-.35,39.5,0.),(half+1.4,41.1,.4))
    both=pad+tab+tab.mirror((1,0,0))
    assert len((body+both).decompose())==1
    return body+both


def add_item(opts,build,item,obj):
    opts.insert(len(build),obj)
    build.append(item)
    inst=ET.SubElement(opts.find('plate'),'model_instance')
    for key,val in [('object_id',obj.get('id')),('instance_id','0'),('identify_id',obj.get('id'))]:
        ET.SubElement(inst,'metadata',key=key,value=val)


def add_paddle(root,cfg,build,bands,frame):
    _,g,settings,ranges=unpack(GUIDED)
    item,=g.find('{*}build')
    obj,=settings.findall('object')
    source=read(GUIDED.with_suffix('.frame.json'))
    assert source['layout_sha256']==sha(GUIDED)
    entry=source['parts'][PADDLE]
    place=pose(item)
    basis=np.linalg.inv(place)@entry['assembly_to_machine']
    entry['assembly_to_machine']=(move(item,91.,103.)@basis).tolist()
    src=CHANGES['cap']
    body=r108.load(src).transform(basis[:3])
    pad=body.slice(.86)
    assert pad.area()>0
    # The guide feet and support enforcer retain their positions. Only the
    # paddle and the revision engraved on the tear-off pad have changed.
    from plate135 import foot
    import plate135
    previous=plate135.CREDIT
    try:
        plate135.CREDIT=CREDIT
        pad=foot(body)
    finally:
        plate135.CREDIT=previous
    root.extend(list(g.find('{*}resources')))
    export(root,obj,body,'1201')
    export(root,obj,pad,'1350')
    add_item(cfg,build,item,obj)
    b,=ranges.findall('object')
    b.set('id',str(len(build)))
    bands.append(b)
    entry.update(source='../'+src.name,source_sha256=sha(src))
    frame['parts'][PADDLE]=entry


def add_rails(root,cfg,build,frame):
    obj=deepcopy(cfg.find("object[@id='1205']"))
    obj.set('id','1361')
    pair.put(obj,'name',RAILS)
    pair.put(obj,'brim_type','outer_only')
    pair.put(obj,'brim_width','4')
    pair.put(obj,'brim_object_gap','0.1')
    part=obj.find('part')
    part.set('id','1360')
    pair.put(part,'name',RAILS)
    for a,b in [('1204','1360'),('1205','1361')]:
        node=deepcopy(root.find("{*}object[@id='%s']"%a))
        node.set('id',b)
        if b=='1361':
            node.find('{*}components/{*}component').set('objectid','1360')
        root.append(node)
    item=deepcopy(build.find("{*}item[@objectid='1205']"))
    item.set('objectid','1361')
    # Rear tie first. The two stops grow with the cheeks.
    place=move(item,44.,96.)
    mat=np.array([[1,0,0,0],[0,0,1,-18.5],[0,-1,0,REAR],[0,0,0,1.]])
    body=r108.load(SADDLE).transform(mat[:3])
    export(root,obj,body,'1360')
    add_item(cfg,build,item,obj)
    frame['parts'][RAILS]=dict(source='../'+SADDLE.name,source_sha256=sha(SADDLE),
                              assembly_to_machine=(place@mat).tolist())


def build():
    PLATE.mkdir(exist_ok=True)
    data,mesh,opts,bands=unpack(SOURCE)
    prev=read(SOURCE.with_suffix('.frame.json'))
    assert prev['layout_sha256']==sha(SOURCE)
    frame=dict(parent_layout_sha256=sha(SOURCE),guided_layout_sha256=sha(GUIDED),
               names=NAMES,parts=prev['parts'],development=dict(credit=CREDIT,
               on=['Hinge edge pad',PAD],build='development'))
    root,items=mesh.find('{*}resources'),mesh.find('{*}build')
    pair.put(opts.find('plate'),'plater_name',LABEL)
    for obj,item in zip(opts.findall('object'),items,strict=True):
        name=metaval(obj,'name')
        entry=frame['parts'][name]
        src=(SOURCE.parent/entry['source']).resolve(strict=True)
        assert sha(src)==entry['source_sha256']
        if name==CARRIER:
            src=CHANGES['carrier']
            mat=np.linalg.inv(pose(item))@entry['assembly_to_machine']
            body=r108.load(src).transform(mat[:3])
            for i,pad in enumerate(feet(body)):
                export(root,obj,pad,str(7100+i))
            export(root,obj,body,'1')
        elif name=='Hinge_Pin':
            src=CHANGES['hinge_pin']
            pin=r108.load(src)
            offset=-pin.bounding_box()[2]
            body=pin_with_frame(pin.translate((0,0,offset)))
            export(root,obj,body,'1212')
            mat=move(item,152.,100.7)
            entry.clear()
            entry['pad_to_machine']=mat.tolist()
            mat[2,3]=offset
            entry['assembly_to_machine']=mat.tolist()
        entry.update(source=os.path.relpath(src,PLATE),source_sha256=sha(src))
    add_paddle(root,opts,items,bands,frame)
    add_rails(root,opts,items,frame)
    # A single smooth tower needs the same height schedule on every object.
    # Bring across only height, never the paddle-specific wall overrides.
    sync=bands.find("object[@id='8']")
    for i in range(1,len(items)+1):
        if i==8:
            continue
        section=bands.find("object[@id='%s']"%i)
        if section is None:
            section=ET.SubElement(bands,'object',id=str(i))
        for src in sync:
            if src.findtext("option[@opt_key='layer_height']")=='0.2':
                continue
            band=deepcopy(src)
            band[:]=[o for o in band if o.get('opt_key')=='layer_height']
            section.append(band)
        section[:]=sorted(section,key=lambda r:float(r.get('min_z')))
    bands[:]=sorted(bands,key=lambda b:int(b.get('id')))
    write(PLATE,data,mesh,opts,bands,frame)
    save_frame(LAYOUT,frame)
    checks.NAMES=NAMES
    checks.check_layout(LAYOUT,FIXTURES)
    return LAYOUT


if __name__=='__main__':
    work=Path(sys.argv[1])
    reslice(reslice(build(),work/'primary'),work/'reopened')
