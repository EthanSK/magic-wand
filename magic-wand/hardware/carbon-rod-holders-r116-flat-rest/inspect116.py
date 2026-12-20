"""R116. Compare both rests, the intended seat and each actual loading channel."""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from design116 import OUT, GUIDE, Scene, arm, read, box, sha
from inspect115 import key_sections, ORIGIN, SIZE, bench, routes, jaws, paths106
from check103 import overlap

NEW=OUT/'assembly-guide.json'
PLATE=OUT/'plate'


def shape(key):
    deck=key.part('carrier')
    old=Scene(GUIDE,'key').part('carrier')
    pack=key.at('battery',6)
    result=jaws(key,box((-30.,.1,-3.),(-5.15,20.395,5.02)))
    pack_bounds=np.reshape(pack.bounding_box(),(2,3))
    result['pack_mm']=np.round(np.diff(pack_bounds,axis=0)[0],4).tolist()
    result['pack_start_mm']=round(pack_bounds[0,1],4)
    # Same contact height, independent of the curve used to make the STL.
    zone=box((-21.90,8.88,-4.),(-10.5,12.,4.85))
    good=deck.mirror((1.,0.,0.))
    for label,obj in [('R115',old),('opposite',good),('new',deck)]:
        region=obj ^ zone
        result[label+'_outer_mm']=round(region.bounding_box()[2],5)
        profile=[]
        for x in np.arange(-20.4,-12.01,.2):
            local=obj ^ box((x-.02,9.,-4.),(x+.02,12.,6.))
            # The old bends finish before the new root. Keep empty
            # sections distinct from a surface at zero height.
            profile.append(None if local.is_empty() else round(local.bounding_box()[2],4))
        result[label+'_profile']=profile
    # Measure the whole working neck and all three diamond through-holes.
    root=deck ^ box((-13.35,8.91,1.15),(-10.49,11.76,8.52))
    areas=[root.slice(z).area() for z in np.arange(1.25,8.5,.05)]
    diamonds=box((-10.45,5.97,7.3),(-5.02,13.61,10.42))
    before,after=old^diamonds,deck^diamonds
    result.update(root_sections=len(areas),root_mm2=round(min(areas),4),
        diamond_change_mm3=round((before-after).volume()+(after-before).volume(),6),
        arm_end_mm=round(arm().bounding_box()[4],4),
        rod_gap_mm=round(arm().min_gap(Scene(NEW,'pin_hinge').part('rod'),12.),4))
    print('Measurements',result,flush=True)
    return result


def printed(path,masks):
    record,frame,helpers,a,levels=key_sections(path,PLATE)
    surface,hidden,walls={},{},{}
    access=[]
    shots=[]
    znear=[]
    for k in np.unique(levels):
        p=a[levels==k]
        y=frame[2,3]-p[0,7]+p[0,4]/2
        helper=np.isin(p[:,5],helpers)
        blue=paths106.footprint(p[helper],ORIGIN,SIZE)
        solid=paths106.footprint(p[~helper],ORIGIN,SIZE)
        walls[int(k)]=solid
        if 149<=k<=156:
            surface[int(k)]=(p,helper)
        if 11.7<y<36.5:
            region=np.zeros(SIZE,bool)
            region[67:164,151:269]=blue[67:164,151:269]
            if region.any():
                access.append(int(k))
                under=region & np.maximum.accumulate(solid,axis=0)
                if under.any():
                    hidden[int(k)]=under
        if 8.8<y<12.:
            rest=p[(~helper)&(p[:,0]>-21.75)&(p[:,0]<-10.50)&(p[:,1]<4.7)]
            if len(rest):
                znear.append([int(k),round(float(min(rest[:,1]-rest[:,3]/2)),4)])
        for name,rows in masks.items():
            space=rows[round(y*10)-1:round(y*10)+1].any(0)
            entry=record.setdefault(name,dict(layers=0,solid_hits=0,support_hits=0))
            entry['layers']+=int(space.any())
            entry['solid_hits']+=int((solid&space).sum())
            entry['support_hits']+=int((blue&space).sum())
        if k in (56,80,102,115,125,135,146,149,150,151,152,153,154,155,156,157,158,159,160,161,162,164,167,170):
            shot=np.zeros((*SIZE,3),np.uint8)
            shot[solid]=[238,171,77]
            shot[blue]=[66,180,255]
            shots.append(shot[::-1])
    Image.fromarray(np.vstack([np.hstack(shots[i:i+4]) for i in range(0,len(shots),4)])).save(path.parent/'rest.png')
    # Clear the exposed support, then slide anything shadowed by the
    # short rail down the vacant pack lane as in the R113 assembly.
    travel=(max(hidden)-min(hidden)+1) if hidden else 0
    blocked=[]
    for source,piece in hidden.items():
        for i in range(1,travel+1):
            if (piece & walls[source-i]).any():
                blocked.append([source,i])
                break
        else:
            if (piece & np.maximum.accumulate(walls[source-travel],axis=0)).any():
                blocked.append([source,travel])
    record['support']=dict(layers=len(access),hidden_layers=list(hidden),travel_mm=round(.2*travel,2),blocked=blocked)
    record['outer_mm']=min(v for _,v in znear)
    record['arm_start']=bench.backing(surface)
    pairs=[]
    for k in range(153,164):
        shared=walls[k] & walls[k+1]
        pairs.append([k,round(float(shared[88:162,239:265].sum())*.01,3)])
    record['stem_overlaps_mm2']=pairs
    print(path.parent.name,record,flush=True)
    return dict(archive=sha(path),checks=record)


def run(work):
    sk=Scene(NEW,'key')
    record=dict(guide=sha(NEW),physical_fit_verified=False,geometry=shape(sk),paths={})
    masks={}
    original=bench.ORIGIN,bench.SIZE
    try:
        bench.ORIGIN,bench.SIZE=ORIGIN,SIZE
        for name,wire,samples,data in routes(sk,NEW):
            record['paths'][name]=data
            masks[name]=bench.sweep(wire,samples)
        record['slices']={k:printed(work/k/'Complete.gcode.3mf',masks) for k in ('primary','reopened')}
    finally:
        bench.ORIGIN,bench.SIZE=original
    (OUT/'inspection.json').write_text(json.dumps(record,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    run(Path(sys.argv[1]))
