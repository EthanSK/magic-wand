"""Check the rail joint, battery passage and prewired insertion on both slices."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile

import numpy as np
from PIL import Image
from design114 import OUT, box, read, sha
from inspect113 import Scene, jaws, routes, sweep, paths106, ORIGIN, SIZE

GUIDE=OUT/'assembly-guide.json'
PLATE=OUT/'plate'


def geometry(key):
    region=box((-30.,.1,-3.),(-6.78,20.395,5.02))
    data=jaws(key,region)
    arm=key.part('carrier') ^ box((-22.,9.80,-3.),(-6.78,21.5,2.35))
    # The arm and the leading end of the inner rail must share a continuous
    # section, leaving the battery channel open on the other side of the lip.
    ankle=arm ^ box((-9.8,16.,-3.),(-6.8,21.35,1.))
    slices=ankle.rotate((90,0,0))
    sections=[slices.slice(y) for y in np.arange(16.05,21.32,.05)]
    assert len(ankle.decompose())==1 and min(s.area() for s in sections)>2.4
    data.update(rail_sections=len(sections),rail_joint_mm2=round(min(s.area() for s in sections),4))
    return data


def plate(path,sweeps):
    frame=np.array(read(PLATE/'layout.frame.json')['parts']['Key_Carrier']['assembly_to_machine'])
    with ZipFile(path) as z:
        _,roles,v=paths106.read(z.read('Metadata/plate_1.gcode').decode(),frame)
    x,z,h=(v[:,[0,1,7]]-frame[:3,3]).T
    a=v[(x>-33)&(x<3)&(z>-7)&(z<11)&(h<-.2)&(h>-36.65)].astype(float)
    a[:,:2]-=frame[:2,3]
    helpers=[i for i,n in enumerate(roles) if n.startswith('Support')]
    levels=np.rint(a[:,7]/.2).astype(int)
    record={}
    shots=[]
    gaps=[]
    joints=[]
    backing=[]
    access=[]
    screened=[]
    # First try to lift the whole column out through the back. The last
    # few layers under the curved edge can instead slide towards the outer
    # keys before lifting out. Test the same offset for the whole support.
    slides=set(range(0,31))
    for k in np.unique(levels):
        p=a[levels==k]
        y=frame[2,3]-p[0,7]+p[0,4]/2
        aux=np.isin(p[:,5],helpers)
        blue=paths106.footprint(p[aux],ORIGIN,SIZE)
        model=paths106.footprint(p[~aux],ORIGIN,SIZE)
        for name,rows in sweeps.items():
            corridor=rows[round(y*10)-1:round(y*10)+1].any(0)
            item=record.setdefault(name,dict(layers=0,solid_hits=0,support_hits=0))
            item['layers']+=int(corridor.any())
            item['solid_hits']+=int((model & corridor).sum())
            item['support_hits']+=int((blue & corridor).sum())
        # Check printed bead extents for the new arch alone, up to the rail
        # lip. Count the entire 0.2 mm layer as occupied for the pack end.
        if 12.15<=y+.1 and y<20.4:
            band=p[(~aux)&(p[:,0]>-19.8)&(p[:,0]<-7.4)&(p[:,1]<1.5)]
            if len(band):
                gaps.append(float(1.07-max(band[:,1]+band[:,3]/2)))
        if 11.2<y<20.9:
            face=model[45:91,175:272]
            common=face & last[45:91,175:272]
            joints.append((int(k),round(float(common.sum())*.01,3)))
        if 9.8<y<20.39:
            strip=p[(~aux)&(p[:,0]>-21.)&(p[:,0]<-6.85)&(p[:,1]<2.4)]
            centres=np.rint((strip[:,:2]-ORIGIN)*10).astype(int)
            backed=last|under
            free=centres[~backed[centres[:,1],centres[:,0]]]
            if len(free):
                pts=np.argwhere(backed)[:,::-1]
                dist=max(np.min(np.sum((pts-q)**2,axis=1)) for q in np.unique(free,axis=0))
                backing.append((int(k),round(float(np.sqrt(dist))*.1,3)))
        # Support at the new outside curve must be reachable from the open
        # back face. Mask off other fixtures and the unrelated rod support.
        region=np.zeros_like(blue)
        region[35:110,112:237]=blue[35:110,112:237]
        if 11.4<y<36.5 and region.any():
            z,x=np.nonzero(region)
            shadow=np.maximum.accumulate(model,axis=0)
            valid=set()
            for shift in range(31):
                if model[z,x-shift].any():
                    break
                if not shadow[z,x-shift].any():
                    valid.add(shift)
            slides &= valid
            if 0 not in valid:
                screened.append(int(k))
                print('Straight lift screened',int(k),'clear shifts',sorted(valid)[:3],flush=True)
            access.append(int(k))
        if k in (80,105,108,109,110,113,117,124,132,138,142,144,146,147,148,149,150,151,152,153,154,155,160,170):
            shot=np.zeros((*SIZE,3),np.uint8)
            shot[model]=[238,171,77]
            shot[blue]=[66,180,255]
            shots.append(shot[::-1])
        under=blue if k==min(levels) else previous
        previous=blue
        last=model
    Image.fromarray(np.vstack([np.hstack(shots[i:i+4]) for i in range(0,len(shots),4)])).save(path.parent/'return.png')
    record.update(pouch_layers=len(gaps),pouch_gap_mm=round(min(gaps),4),
        joint_layers=len(joints),minimum_overlap_mm2=min(x[1] for x in joints),
        backing_mm=sorted(backing,key=lambda v:-v[1])[:5],outside_support_layers=len(access),
        straight_lift_screened=screened,clear_outward_shifts_mm=[v/10 for v in sorted(slides)])
    print(path.parent.name,record,flush=True)
    return dict(archive=sha(path),checks=record)


def inspect(work):
    key=Scene(GUIDE,'key')
    report=dict(guide=sha(GUIDE),physical_fit_verified=False,geometry=geometry(key),paths={})
    masks={}
    for name,wire,samples,data in routes(key,GUIDE):
        report['paths'][name]=data
        masks[name]=sweep(wire,samples)
    report['slices']={k:plate(work/k/'Complete.gcode.3mf',masks) for k in ('primary','reopened')}
    for row in report['slices'].values():
        r=row['checks']
        for name in masks:
            assert r[name]['layers']>=34 and not r[name]['solid_hits']
        assert not r['socket_0']['support_hits']
        assert r['pouch_layers']>=40 and r['pouch_gap_mm']>.34
        assert r['joint_layers']>=47 and r['minimum_overlap_mm2']>1.65
        assert r['backing_mm'][0][1]<.52 and r['outside_support_layers']>80
        assert r['clear_outward_shifts_mm'], 'No common withdrawal path for the whole column'
    (OUT/'inspection.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
