"""Check the R111 breakaway pads, lowered side ties and rod opening."""
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import manifold3d as mf
import numpy as np
from PIL import Image, ImageDraw
from kit111 import PLATE, MODEL, read, save, digest
from plate111 import OLD, BRACE_OFFSET
from audit108 import checks
from plate52 import decode


def pad_release(layout, low, high):
    with ZipFile(layout) as archive:
        root=ET.fromstring(archive.read(MODEL))
    carrier,foot,ring=[decode(root.find(f"{{*}}resources/{{*}}object[@id='{i}']")) for i in (1,897,799)]
    # Use the R105 fixture cut windows, shifted down to the actual four upper layers.
    ties=[mf.Manifold.cube((1.08,1,.51)).translate((x-.54,6.75,-.1)) for x in low]
    ties.extend(mf.Manifold.cube((.97,1.12,.84)).translate((x,8.94,high-.02)) for x in (29.35,-30.32))
    hits=[round((foot^tie^carrier).volume(),6) for tie in ties]
    trim=foot-mf.Manifold.batch_boolean(ties,mf.OpType.Add)
    sweep=trim.minkowski_sum(mf.Manifold.cube((.002,.002,20)).translate((-.001,-.001,-20)))
    overlaps=[round((sweep^item).volume(),6) for item in (carrier,ring)]
    print('Fixture joints and withdrawal',hits,overlaps,flush=True)
    assert min(hits)>0 and overlaps==[0,0] and (foot^ring).volume()<.000001
    return dict(joints_mm3=hits,withdrawal_20mm_overlap_mm3=overlaps)


def ties(path, frame, low, levels):
    with ZipFile(path) as archive:
        xml=ET.fromstring(archive.read('Metadata/slice_info.config'))
        name=xml.find("plate/object[@name='Key_Carrier']")
        raw=archive.read('Metadata/plate_1.gcode').decode()
    v,roles,_=checks.q.extrusion_points(raw,.045)
    origin=np.array([-60.,-22.])
    grid=checks.GRID
    dims=tuple(np.ceil(np.array([61.,120.])/grid).astype(int))
    omit=[i for i,k in enumerate(roles) if k.startswith(('Prime tower','Skirt','Support','Brim','Raft'))]
    ticks=np.rint(v[:,7]*5).astype(int)
    keep=(v[:,6]==int(name.get('identify_id')))&np.isin(ticks,levels)&~np.isin(v[:,5],omit)
    points=v[keep].copy()
    points[:,:2]-=np.array(frame['parts']['Key_Carrier']['assembly_to_machine'])[:2,3]
    ticks=ticks[keep]
    def ij(x,y):
        return tuple(map(int,np.rint(([x,y]-origin)/grid)))
    evidence={}
    for level in levels:
        mask=checks.footprint(points[ticks==level],origin,dims)
        img=Image.fromarray(mask.astype(np.uint8)).copy()
        if level in (1,levels[2]):
            img.point(lambda x: x*255).save(path.parent/f'foot-{level}.png')
        if level<=2:
            anchor=ij(8.5,8)
            targets=[ij(x,12) for x in (-40,40)]+[ij(x,7) for x in low]
            assert img.getpixel(anchor)
            ImageDraw.floodfill(img,anchor,2)
            assert all(img.getpixel(a)==2 for a in targets),level
        else:
            for i,side in enumerate((-1,1)):
                anchor=ij(side*28.8,9.5)
                assert img.getpixel(anchor), (side,level)
                ImageDraw.floodfill(img,anchor,2+i)
                assert img.getpixel(ij(side*32,9.5))==2+i,(side,level)
        evidence[str(level)]='both connected'
    return dict(archive=digest(path),layers=evidence)


def audit(folder):
    layout=PLATE/'layout.3mf'
    frame=read(PLATE/'layout.frame.json')
    assert frame['layout_sha256']==digest(layout)
    previous=read(OLD/'layout.frame.json')
    height=lambda doc:doc['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    dz=round(height(previous)-height(frame),3)
    base=previous['stabilizer']
    low=base['low_ties_x']
    start,end=[round(x-dz+BRACE_OFFSET,3) for x in base['high_height_band']]
    levels=[1,2,*range(round(start*5)+1,round(end*5)+1)]
    assert len(levels)==6
    result=dict(layout=digest(layout),release=pad_release(layout,low,start))
    for label in ('primary','reopened'):
        result[label]=ties(folder/label/'Complete.gcode.3mf',frame,low,levels)
    save(PLATE/'fixture.json',result)


if __name__=='__main__':
    audit(Path(sys.argv[1]))
