"""Measure all six actual print owners and their supports on the combined native tray."""
from pathlib import Path
from zipfile import ZipFile
import json
import sys

from plate83 import NAMES, OUT, R82, read, write
import audit82
import audit61
import numpy as np

v = audit82.v


def inspect(folder):
    archive,layout=folder/v.ARCHIVE,folder/'layout.3mf'
    frame=read(folder/'layout.frame.json')
    receipt=read(folder/'OP1-hinge.gcode.native.json')
    digest=v.digest(archive)
    assert set(frame['parts'])==set(NAMES) and receipt['return_code']==0
    assert receipt['archive_sha256']==digest and frame['layout_sha256']==v.digest(layout)
    assert all(v.digest(OUT/row['source'])==row['source_sha256'] for row in frame['parts'].values())
    v.audit(archive,layout,folder/'separation-and-machine.json',set(NAMES))
    bases=v.bases(archive);write(folder/'bases.json',bases)
    # Historical key-part minima plus conservative lower bounds on the three
    # smaller donor footprints. Verify each actual layer-two attachment and tower.
    minima={n:audit61.MINIMA[n] for n in ('OP1_Lid_Stop','Pin_Clip','Pin_Clip_Spare')}
    minima.update(XIAO_Rod_Holder=500,XIAO_Near_Keeper=400,Cable_Clip_12_Wire=105)
    v.verify(bases,minimum_base_mm2=minima)
    layers=v.inspect(archive);write(folder/'layers.json',layers)
    assert set(layers['parts'])==set(NAMES) and not layers['native_support_moves']
    # Record actual pads, independent per-object first layers and the complete bridge list
    # before applying the fit checks. Long or partly anchored runs require separate review.
    pad,clips=audit82.loose_parts(folder,OUT)
    previous,old_clips=audit82.loose_parts(R82,R82)
    assert all(len(a['crossings'])==len(b['crossings']) for a,b in zip(pad['layers'],previous['layers']))
    assert abs(pad['section_mm2']-previous['section_mm2'])<.025
    assert all(abs(w-vv)<.035 for k,row in clips.items() for x,ws in row.items() for w,vv in zip(ws,old_clips[k][x]))
    write(folder/'click-pads.json',dict(archive_sha256=digest,pad=pad,clip_sections=clips))
    points,labels=v.read_native(archive)
    # Include the complete three-dimensional projection of every owner and the
    # wipe tower, skirts and brims, including bead radius and half the point spacing.
    reach=points[:,3:4]/2+.06
    low=(points[:,:2]-reach).min(0)
    high=(points[:,:2]+reach).max(0)
    with ZipFile(archive) as package:
        settings=json.loads(package.read('Metadata/project_settings.config'))
    assert settings['printable_area']==['0x0','180x0','180x180','0x180']
    assert not settings['bed_exclude_area']
    edge=dict(left=float(low[0]),front=float(low[1]),right=float(180-high[0]),back=float(180-high[1]))
    write(folder/'bed-edges.json',dict(archive_sha256=digest,all_deposition_edge_lower_bounds_mm=edge))
    assert min(edge.values())>0,edge
    tines=audit82.native_tines(folder,points,OUT)
    write(folder/'click-tines.json',dict(archive_sha256=digest,tines=tines))
    baseline=read(R82/'load-sections.json')['r82']
    for side,row in tines.items():
        assert row['minimum_area_mm2']>=baseline[side]['minimum_area_mm2']-.045
    floats=read(R82/'retainer82.json')['click']['retainer_side_float_in_the_holder_mm']
    result=audit82.check(folder,points,labels,frame['parts'],[-floats['toward_minus_u'],floats['toward_plus_u']])
    write(folder/'click-routes.json',dict(archive_sha256=digest,**result))
    assert all(not row['obstructed_poses'] for rr in result['parts'].values() for row in rr.values())


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
