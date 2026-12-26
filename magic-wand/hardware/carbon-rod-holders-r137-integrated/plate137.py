"""A one-piece overhead battery holder on the two-key frame. Offline A1 mini layout."""
from pathlib import Path
import os
import sys
import numpy as np
import trimesh
from design137 import OUT, CHANGES, AUTHOR, LABEL
from design136 import sha, read, r108, r110, mf
from plate136 import LAYOUT as SOURCE, RAILS, PADDLE, CARRIER, FIXTURES, PAD, pose, export, variant, rounded
from plate134 import feet, TIES
from kit111 import metaval, pair, unpack, write, save_frame, reslice
from audit108 import checks
import plate135

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R137-Integrated-Rails-and-Touch-Paddle-A1-mini-PETG-print-only.3mf'
CREDIT=AUTHOR.upper()+' R137'
NAMES=[name for name in read(SOURCE.with_suffix('.frame.json'))['names'] if name!=RAILS]


def adhesion(body):
    # Same rear footprint as the fixed-rail revision, with the badge isolated
    # on one scrap pad. Nothing on the grip or rail needs thinning to mark it.
    pads=feet(body)
    pad=pads[1]+rounded(-15.5,31.,15.5,36.6,.8).extrude(.8)
    args=dict(center=(0.,33.8,.8),label=CREDIT,backing_mm=.4,pitch=.65,depth=.4)
    assert variant(pad,build='manufacturer',**args) is pad
    return pads[0],variant(pad,build='development',**args)


def build():
    PLATE.mkdir(parents=True,exist_ok=True)
    data,mesh,cfg,bands=unpack(SOURCE)
    prev=read(SOURCE.with_suffix('.frame.json'))
    assert sha(SOURCE)==prev['layout_sha256'] and prev['names']==NAMES+[RAILS]
    frame=dict(parent_layout_sha256=sha(SOURCE),names=NAMES,
               parts={k:prev['parts'][k] for k in NAMES},
               development=dict(credit=CREDIT,on=['Hinge edge pad',PAD],build='development'))
    root,items=mesh.find('{*}resources'),mesh.find('{*}build')
    plate=cfg.find('plate')
    pair.put(plate,'plater_name',LABEL)
    kept=set()
    for obj,item,inst in zip(cfg.findall('object'),list(items),plate.findall('model_instance'),strict=True):
        name=metaval(obj,'name')
        assert item.get('objectid')==obj.get('id')==metaval(inst,'object_id')
        if name==RAILS:
            cfg.remove(obj)
            items.remove(item)
            plate.remove(inst)
            band=bands.find(f"object[@id='{len(NAMES)+1}']")
            if band is not None:
                bands.remove(band)
            continue
        kept.add(obj.get('id'))
        kept.update(p.get('id') for p in obj.findall('part'))
        entry=frame['parts'][name]
        src=(SOURCE.parent/entry['source']).resolve(strict=True)
        assert sha(src)==entry['source_sha256']
        if name in (CARRIER,PADDLE):
            src=CHANGES['carrier' if name==CARRIER else 'cap']
            mat=np.linalg.inv(pose(item))@entry['assembly_to_machine']
            body=r108.load(src).transform(mat[:3])
            # The 3MF uses single precision bed coordinates. Rebuild at
            # that precision before serialising, including the rotated
            # carrier, so vertices stay joined once Studio reopens it.
            volume=body.volume()
            body=r110.on_grid(r110.on_grid(body))
            assert abs(body.volume()-volume)<.002
            payload=body.to_mesh()
            joined=trimesh.Trimesh(payload.vert_properties[:,:3],payload.tri_verts,process=True)
            assert joined.is_volume and joined.is_watertight,name
            assert abs(body.bounding_box()[2])<.001 and len(body.decompose())==1
            r110.tight(name,body)
            if name==CARRIER:
                for i,pad in enumerate(adhesion(body)):
                    export(root,obj,pad,str(7100+i))
                export(root,obj,body,'1')
            else:
                previous=plate135.CREDIT
                try:
                    plate135.CREDIT=CREDIT
                    pad=plate135.foot(body)
                finally:
                    plate135.CREDIT=previous
                export(root,obj,body,'1201')
                export(root,obj,pad,'1350')
        entry.update(source=os.path.relpath(src,PLATE),source_sha256=sha(src))
    root[:]=[obj for obj in root if obj.get('id') in kept]
    assert len(root)==len(kept) and len(items)==len(NAMES)==8
    path=write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(path,frame)
    checks.NAMES=NAMES
    checks.check_layout(path,FIXTURES)
    return path


if __name__=='__main__':
    work=Path(sys.argv[1])
    reslice(reslice(build(),work/'primary'),work/'reopened')
