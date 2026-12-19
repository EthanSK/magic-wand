"""Inspect the split rod support and upper socket bridge on the compact carrier."""
import json
import os
from pathlib import Path
import subprocess
import sys
import numpy as np
from zipfile import ZipFile

from kit111 import PLATE, OUT, H, OLD, save, read, digest
from plate110 import changes
from check106 import positions, shaped, solid
import paths106
import shapely as sh


def roof(archive, pose, layer):
    """The R106 bridge moves down the plate by the measured change in hinge position."""
    with ZipFile(archive) as z:
        raw=z.read('Metadata/plate_1.gcode').decode()
    # Use the current installed switch poses, and this layer's entire bead envelope.
    steps=read(OUT/'assembly-guide.json')['modules']['key']
    p,names,_=paths106.q.extrusion_points(raw,.04)
    z0=round(.2*layer,3)
    p=p[(abs(p[:,7]-z0)<.001)&(p[:,6]==2)].copy()
    p[:,:2]-=pose[:2,3]
    rise=changes()[0]
    middle=p[(abs(p[:,0]+21)<1.05)&(p[:,1]>9.9+rise)&(p[:,1]<10.99+rise)]
    kinds=sorted({names[int(i)] for i in middle[:,5]})
    print('Bridge',layer,len(middle),kinds,flush=True)
    assert len(middle)>30 and kinds==['Bridge']
    plastic=sh.union_all(sh.buffer(sh.points(p[:,:2]),p[:,3]/2,quad_segs=6),grid_size=.002)
    areas={}
    for tag,stage in [('socket_3',3),('switch_3',5),('socket_4',3),('switch_4',5)]:
        part=solid(OUT/steps['actors'][tag]['file'])
        profiles=[]
        for loc in positions(steps,tag,stage):
            placed=part.transform(loc.tolist()).rotate((-90,0,0))
            for height in np.linspace(z0-.199,z0-.001,5):
                contour=shaped(placed,height-pose[2,3])
                if not contour.is_empty:
                    profiles.append(contour)
        if not profiles:
            assert tag=='socket_4'
            continue
        area=float(sh.intersection(plastic,sh.union_all(profiles),grid_size=.002).area)
        assert area==0,(tag,area)
        areas[tag]=dict(sections=len(profiles),area_mm2=area)
    return dict(layer=layer,kinds=kinds,checks=areas)


def check(folder):
    frame=read(PLATE/'layout.frame.json')
    old=read(OLD/'layout.frame.json')
    pose=np.asarray(frame['parts']['Key_Carrier']['assembly_to_machine'])
    previous=old['raised_rear']
    delta=previous['new_y_mm']-pose[2,3]
    assert abs(delta-5)<.001
    frame.update(raised_rear=dict(previous,new_y_mm=float(pose[2,3])),
                 print_only_supports=[a for a in old['print_only_supports'] if a.startswith('External split rod-rim')])
    temp=Path(os.environ['AGENT_SCRATCH_DIR'])
    save(temp/'ring.json',frame)
    result={'layout':digest(PLATE/'layout.3mf')}
    for label in ('primary','reopened'):
        archive=folder/label/'Complete.gcode.3mf'
        output=temp/(label+'.json')
        subprocess.run([sys.executable,next(H.glob('*-r105-*/fixtures105/riser.py')),
                        '--frame',temp/'ring.json','--archive',archive,'--hardware',H,'--out',output],check=True)
        peel=read(output)
        assert peel['all_riser_layers_present'] and not peel['riser_unsupported_components'],peel
        assert peel['actual_unfilled_gap_mm']>=.19 and peel['ring_outline_directly_above_split_support_mm2']>0
        assert peel['intervening_deposit_directly_between_fixture_and_its_overhang_mm2']==0,peel
        result[label]=dict(archive=digest(archive),support=peel,roof=roof(archive,pose,182-round(delta*5)))
    save(PLATE/'bridges.json',result)


if __name__=='__main__':
    check(Path(sys.argv[1]))
