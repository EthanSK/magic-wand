"""The integrated carrier plus its required loose fitting set. No machine commands."""
import json
import os
import sys
from pathlib import Path
import numpy as np
from design134 import OUT, CHANGES, LABEL, r108, r110, read, sha
from design125 import box, mf
from plate133 import LAYOUT as SOURCE, TIES as OLD_TIES
from combined131 import FIXTURES, CARRIER
from kit111 import metaval, pair, unpack, write, save_frame, reslice, PROFILE
from plate129 import export
from audit108 import checks

PLATE = OUT/'plate'
LAYOUT = PLATE/'layout.3mf'
KIT = 'R134-Lower-Battery-Rails-A1-mini-PETG-print-only.3mf'
NAMES = [CARRIER,'DFR_Post_Bar','Hinge_Pin','Pin_Clip','Pin_Clip_Spare','DFR_Clip_Left','DFR_Clip_Right']
TIES = OLD_TIES[:4] + [(x,3.05,25.12,29.5) for x in (-11.5,11.5)]
def feet(body):
    def pad(low,high):
        core=mf.CrossSection.square((58.,high-low-6.))
        return core.translate((-29.,low+3.)).offset(3.,circular_segments=48).extrude(.4)
    # The rear wear pad has an open rod passage, including the brim.
    back=pad(-16.9,5.8)-mf.Manifold.cylinder(.8,5.25,5.25,64).translate((0.,0.,-.2))
    pads=back+pad(29.,38.5)
    for x,w,a,b in TIES:
        strip=box((x-w/2,a,0.),(x+w/2,b,.4))
        print('Tie',x,a,b,(body^strip).volume(),flush=True)
        assert (body^strip).volume()>.14
        pads+=strip
    pair=sorted(pads.decompose(),key=lambda p:p.bounding_box()[1])
    assert len(pair)==2 and all((body^p).volume()>.8 for p in pair)
    return pair


def build():
    PLATE.mkdir(parents=True,exist_ok=True)
    data,mesh,opts,bands=unpack(SOURCE)
    frame=read(SOURCE.with_suffix('.frame.json'))
    assert frame['layout_sha256']==sha(SOURCE)
    frame=dict(parent_layout_sha256=sha(SOURCE),names=NAMES,parts={n:frame['parts'][n] for n in NAMES})
    profile=json.loads(data[PROFILE])
    # The old tower stood higher than the holder to film six tall grips.
    # Keep the framework on this 61 mm job, with a narrower removable rim.
    profile['prime_tower_brim_width']='3'
    changes=set(profile['different_settings_to_system'][0].split(';'))
    profile['different_settings_to_system'][0]=';'.join(sorted(changes|{'prime_tower_brim_width'}))
    data[PROFILE]=json.dumps(profile,indent=2).encode()
    objects,build=mesh.find('{*}resources'),mesh.find('{*}build')
    plate=opts.find('plate')
    pair.put(plate,'plater_name',LABEL)
    orders={int(b.get('id')):b for b in bands}
    bands[:]=[]
    keep=set()
    for i,(obj,item,inst) in enumerate(zip(opts.findall('object'),list(build),plate.findall('model_instance'),strict=True),1):
        name=metaval(obj,'name')
        assert item.get('objectid')==metaval(inst,'object_id')==obj.get('id')
        if name not in NAMES:
            opts.remove(obj)
            build.remove(item)
            plate.remove(inst)
            continue
        keep.add(obj.get('id'))
        keep.update(p.get('id') for p in obj.findall('part'))
        # Special .14/.26 mm pair was for the paddle's contact pad alone.
        b=orders[i]
        b[:]=[r for r in b if not .8<=float(r.get('min_z'))<1.2]
        b.set('id',str(NAMES.index(name)+1))
        if len(b):
            bands.append(b)
        entry=frame['parts'][name]
        src=(SOURCE.parent/entry['source']).resolve()
        assert sha(src)==entry['source_sha256']
        if name==CARRIER:
            src=CHANGES['carrier']
            place=np.eye(4)
            place[:3]=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
            basis=np.linalg.inv(place)@entry['assembly_to_machine']
            body=r108.load(src).transform(basis[:3])
            for index,pad in enumerate(feet(body)):
                export(objects,obj,pad,str(7100+index))
            assert abs(body.bounding_box()[2])<.001 and len(body.decompose())==1
            r110.tight(name,body)
            export(objects,obj,body,'1')
            entry['source_sha256']=sha(src)
        entry['source']=os.path.relpath(src,PLATE)
    objects[:]=[obj for obj in objects if obj.get('id') in keep]
    assert len(objects)==len(keep)
    path=write(PLATE,data,mesh,opts,bands,frame)
    save_frame(path,frame)
    checks.NAMES=NAMES
    checks.check_layout(path,FIXTURES)
    return path


if __name__=='__main__':
    w=Path(sys.argv[1])
    reslice(reslice(build(),w/'primary'),w/'reopened')
