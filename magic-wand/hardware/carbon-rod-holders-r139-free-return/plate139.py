"""Compose the complete fitted Wand on one plate. Offline only. GPT-6.3 Astra."""
from copy import deepcopy
import os
from pathlib import Path
import sys

import numpy as np

from design139 import (H,OUT,NEW,CHANGES,PEGS,LABEL,CABLE,HOLDER,KEEPER,original,
                       read,sha,r108,r110)
from plate137 import (LAYOUT as SOURCE, TIES, CARRIER, PADDLE, PAD, FIXTURES as GUIDES,
                      pose, export, checks, plate135)
from plate136 import add_item
from kit111 import pair,metaval,unpack,write,save_frame,reslice
from guide129 import PARTS
sys.path.insert(0,str(H.parents[1]/'.agents/skills/magic-wand-print-design/scripts'))
import key_kit

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R139-Complete-Wand-Free-Return-A1-mini-PETG-print-only.3mf'
CREDIT='GPT 6.3 R139'
SCOPE=key_kit.ARCHIVED_WAND
NAMES=key_kit.plan(NEW,scope=SCOPE)
FIXTURES={**GUIDES,CABLE:['REMOVE AFTER PRINT - Cable_Clip_12_Wire tear-off pads']}
# Keep the proven orientation, painted regions, tear-off pads and pin allowance.
# All XY changes below are translations of the complete groups.
FITTINGS={
    **{name:(133,0.,0.) for name in key_kit.LOCATORS.values()},
    HOLDER:(117,-110.,80.), KEEPER:(122,25.,-125.),
    PEGS[0]:(111,42.,-104.), PEGS[1]:(111,36.,-104.),
    CABLE:(84,34.,35.),
}


def source(revision):
    """Find each archived native layout by the unique revision. GPT-6.3 Astra."""
    [base]=H.glob(f'carbon-rod-holders-r{revision}-*')
    return base/('complete-kit/exports' if revision==84 else 'exports/plate')/'layout.3mf'


def actor(name):
    """Resolve the fitted model behind each native object. GPT-6.3 Astra."""
    if name in PARTS:
        return original(PARTS[name])
    if name==CABLE:
        return original('clip','cable')
    return original({HOLDER:'holder',KEEPER:'keeper',PEGS[0]:'lock_left',PEGS[1]:'lock_right'}[name],'xiao')


def binding(name,path):
    """Verify installed and viewer identities, including the cleaned R22 clip. GPT-6.3 Astra."""
    if name==CABLE:
        cleaned=read(H/'carbon-rod-holders-r51-guided-hinge/exports/reused-parts.json')['parts'][name]
        assert cleaned['volume_change_mm3']==0 and sha(actor(name))==cleaned['clean_reference_sha256']
        assert sha(path)==cleaned['assembly_mesh_sha256']
    else:
        model=CHANGES['cap'] if name==PADDLE else actor(name)
        assert sha(path)==sha(model),(name,path,model)


def jobs():
    """Reuse object records only. No donor controls what to print. GPT-6.3 Astra."""
    for revision in [137,*dict.fromkeys(v[0] for v in FITTINGS.values())]:
        archive=source(revision)
        frame=read(archive.with_suffix('.frame.json'))
        assert sha(archive)==frame['layout_sha256']
        data,mesh,cfg,ranges=unpack(archive)
        resources=mesh.find('{*}resources')
        for index,obj in enumerate(cfg.findall('object'),1):
            name=metaval(obj,'name')
            donor,dx,dy=FITTINGS.get(name,(137,0.,0.))
            if name not in NAMES or revision!=donor:
                continue
            row=frame['parts'][name]
            path=(archive.parent/row['source']).resolve(strict=True)
            assert sha(path)==row['source_sha256']
            root=obj.get('id')
            item=mesh.find("{*}build/{*}item[@objectid='%s']"%root)
            keys=[part.get('id') for part in obj.findall('part')]+[root]
            nodes=[resources.find("{*}object[@id='%s']"%key) for key in keys]
            shift=np.eye(4)
            shift[:2,3]=dx,dy
            placement=shift@pose(item)
            item.set('transform',' '.join(map(str,placement[:3].T.ravel())))
            matrix=shift@np.array(row['assembly_to_machine'])
            row['assembly_to_machine']=matrix.tolist()
            if name in (PADDLE,HOLDER):
                path=CHANGES['cap'] if name==PADDLE else actor(name)
                shape=r108.load(path).transform((np.linalg.inv(placement)@matrix)[:3])
                volume=shape.volume()
                shape=r110.on_grid(r110.on_grid(shape))
                assert abs(shape.volume()-volume)<.003 and abs(shape.bounding_box()[2])<.001
                assert len(shape.decompose())==1
                r110.tight(name,shape)
                export(resources,obj,shape,keys[0])
                if name==PADDLE:
                    previous=plate135.CREDIT
                    try:
                        plate135.CREDIT=CREDIT
                        export(resources,obj,plate135.foot(shape),'1350')
                    finally:
                        plate135.CREDIT=previous
            binding(name,path)
            row.update(source=os.path.relpath(path,PLATE),source_sha256=sha(path),donor_layout_sha256=sha(archive))
            speed=ranges.find(f"object[@id='{index}']") if revision==137 else None
            yield name,(row,item,obj,nodes,speed)


def night(obj):
    """Retain the 15 mm/s first layer and slow walls on the overnight kit. GPT-6.3 Astra."""
    for key,limit in [('outer_wall',23),('inner_wall',33),('internal_solid_infill',40),
                      ('sparse_infill',45),('bridge',15),('top_surface',25),('gap_infill',30)]:
        setting=key+'_speed'
        prior=obj.find(f"metadata[@key='{setting}']")
        value=min(int(float(prior.get('value'))),limit) if prior is not None else limit
        pair.put(obj,setting,str(value))


def build():
    """Build one complete, quantity-checked development plate. GPT-6.3 Astra."""
    PLATE.mkdir(exist_ok=True,parents=True)
    data,mesh,cfg,bands=unpack(SOURCE)
    plate=cfg.find('plate')
    pair.put(plate,'plater_name',LABEL)
    resources,items=mesh.find('{*}resources'),mesh.find('{*}build')
    resources[:]=[]
    items[:]=[]
    for obj in cfg.findall('object'):
        cfg.remove(obj)
    for instance in plate.findall('model_instance'):
        plate.remove(instance)
    regular=deepcopy(bands.find("object[@id='2']"))
    bands[:]=[]
    frame=dict(parent_layout_sha256=sha(SOURCE),guide=sha(NEW),names=NAMES,parts={},
               development=dict(credit=CREDIT,on=PAD,carrier=read(SOURCE.with_suffix('.frame.json'))['development']['credit']))
    inputs=list(jobs())
    key_kit.same(NAMES,[name for name,_ in inputs],'matched native sources')
    selection=dict(inputs)
    for index,name in enumerate(NAMES,1):
        row,item,obj,nodes,speed=selection[name]
        night(obj)
        resources.extend(nodes)
        add_item(cfg,items,item,obj)
        band=speed if speed is not None else deepcopy(regular)
        band.set('id',str(index))
        bands.append(band)
        frame['parts'][name]=row
    assert len({n.get('id') for n in resources})==len(resources)
    path=write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(path,frame)
    checks.NAMES=NAMES
    checks.check_layout(path,FIXTURES)
    return path


if __name__=='__main__':
    work=Path(sys.argv[1])
    reslice(reslice(build(),work/'primary'),work/'reopened')
