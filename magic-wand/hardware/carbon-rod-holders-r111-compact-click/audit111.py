"""Qualify both complete slices using the current assembly and actual extrusions."""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from kit111 import read, PLATE, NAMES, HOLDER, PEGS, LABEL, OUT, digest, save
from audit108 import check, checks
import paths110
import paths106
import sections111
from plate110 import changes


def interfaces(path, frame):
    with ZipFile(path) as archive:
        xml=ET.fromstring(archive.read('Metadata/slice_info.config'))
        raw=archive.read('Metadata/plate_1.gcode').decode()
    ids={o.get('name'):int(o.get('identify_id')) for o in xml.findall('plate/object')}
    assert set(ids)==set(NAMES) and len(set(ids.values()))==len(NAMES)
    parts=frame['parts']
    transform=np.array(parts['Key_Carrier']['assembly_to_machine'],float)
    transform[1,3]+=changes()[0]
    rows,roles,v=paths106.read(raw,transform)
    assert '; wall_generator = arachne' in raw
    collars=paths106.analyse(rows[rows[:,6]==ids['Key_Carrier']],roles)
    assert len(collars)==8
    for label,rib in collars.items():
        assert -.12<rib['minimum_radial_gap_mm']<0 and rib['layers_close_to_collar']>=2,(label,rib)
        assert all(-.12<gap<0 for gap in rib['gap_per_rib_mm'].values()),(label,rib)
    test=sections111.check(v,roles,frame,{n:n for n in NAMES},ids)
    slots={n:sections111.peg_passage(n,v[v[:,6]==ids[n]],roles,parts[n]) for n in [HOLDER,*PEGS]}
    # Re-use the R110 hinge clip sections with the actual two clip names.
    fittings={}
    for name in ('Pin_Clip','Pin_Clip_Spare'):
        layers=paths110.clip_section(v,parts[name])
        assert len(layers)==6
        for section in layers:
            assert abs(section['mouth']-paths110.MOUTH*2)<.075 and 1.86<section['seat']<2.02
            assert section['min_leg']>.76 and min(section['slot'],section['middle'])>.5
            assert section['bridge_fraction']>.98 and section['continuous_rows']>=14
        fittings[name]=layers
    bar=parts['Lift_Stop_Bar']['assembly_to_machine']
    x,y=v[:,0]-bar[0][3],v[:,1]-bar[1][3]-29.4
    for side in (-1,1):
        body=(v[:,6]==ids['Lift_Stop_Bar'])&(abs(y)<1.)
        for field,lo,hi,start in [('land',11.25,12.85,1),('relief',8.36,10.33,1+round(paths110.RELIEF/.2))]:
            layers=np.unique(np.rint(v[body&(x*side>lo)&(x*side<hi),7]*5).astype(int)).tolist()
            assert layers==list(range(start,7)),(side,field,layers)
            fittings[f'{side}_{field}']=layers
        over=(abs(y)<1.12)&(x*side+v[:,3]/2>8.36)&(x*side-v[:,3]/2<10.33)
        assert not np.any(over&(v[:,7]<.25))
    wedges={}
    for peg in PEGS:
        size=slots[peg]
        for side,slot in slots[HOLDER].items():
            assert slot['clear_x_mm']>size['width_mm'],slots
            wedges[peg+'_'+side]=sections111.seating(
                v[v[:,6]==ids[HOLDER]],v[v[:,6]==ids[peg]],roles,parts[HOLDER],parts[peg],int(side))
    return dict(socket_collars=collars,features=test,lock_sections=slots,
                seating=wedges,fittings=fittings)



def audit(folder):
    first,second=[folder/name/'Complete.gcode.3mf' for name in ('primary','reopened')]
    result=check(PLATE,NAMES,first,second)
    result['guide_sha256']=digest(OUT/'assembly-guide.json')
    for label,path in [('primary',first),('reopened',second)]:
        result[label].update(interfaces(path,result['frame']))
    report=PLATE/'checks.json'
    save(report,result)
    fixture=PLATE/'fixture.json'
    proof=read(fixture)
    assert proof['layout']==result['frame']['layout_sha256']
    assert all(proof[k]['archive']==result[k]['archive'] for k in ('primary','reopened'))
    checks.package(first,PLATE/LABEL,set(NAMES),[report,fixture])


if __name__=='__main__':
    audit(Path(sys.argv[1]))
