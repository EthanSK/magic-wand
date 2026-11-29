"""Check how much of each distinct USB surround and root is actually laid down."""
import numpy as np
from design83 import h,r25,HOLDER,OUT
from beads82 import deposited_layers
from openings53 import paths
import slice22


def layers(archive,pose):
    current=h.h22.read(OUT/f'{HOLDER}-assembly.stl').transform(pose[:3])
    previous=h.h22.read(r25.OUT/f'{HOLDER}-assembly.stl').transform(pose[:3])
    added=current-previous
    kept=current^previous
    assert not added.is_empty()
    last=int(np.ceil((added.bounding_box()[5]+.2)/.2))
    # Limit to the changed front of the housing even if an isolated numerical
    # face elsewhere was retained by a general solid difference.
    layer_cloud=deposited_layers(archive,min(last,16))[HOLDER]
    rows=[]
    for n,pts in enumerate(layer_cloud,1):
        z=round(.2*n-.1,4)
        window=added.slice(z)
        sections=[c for c in window.decompose() if c.area()>.05]
        if not sections:continue
        xy=pts[:,:2]
        bounds=window.bounds()
        nearby=(xy[:,0]>=bounds[0]-.6)&(xy[:,0]<=bounds[2]+.6)&(xy[:,1]>=bounds[1]-.6)&(xy[:,1]<=bounds[3]+.6)
        roads=slice22.START.bead_footprints(paths,xy[nearby],pts[nearby,3])
        old=kept.slice(z)
        roots=window^old.offset(.35)
        row=dict(layer=n,z_middle_mm=z,new_material_area_mm2=round(window.area(),4),
                 rendered_new_material_mm2=round((window^roads).area(),4),
                 attachment_band_mm2=round(roots.area(),4),printed_attachment_band_mm2=round((roots^roads).area(),4),
                 components=[])
        for shape in sections:
            row['components'].append(dict(area_mm2=round(shape.area(),4),bounds_xy_mm=list(shape.bounds()),
                bead_coverage_fraction=round((shape^roads).area()/shape.area(),4),
                attached_to_permanent_body_band_mm2=round((shape^roots^roads).area(),4)))
        row['individual_side_strips']={}
        for side in (-1,1):
            x0,x1=sorted((side*6.80,side*7.35))
            target=h.box(x0,x1,22.79,23.41,7.70,13.60).transform(pose[:3]).slice(z)
            if target.is_empty():continue
            row['individual_side_strips'][str(side)]=dict(nominal_width_mm=.55,
                design_area_mm2=round(target.area(),4),bead_coverage_fraction=round((target^roads).area()/target.area(),4))
        rows.append(row)
    assert rows and all(item['components'] for item in rows)
    return rows
